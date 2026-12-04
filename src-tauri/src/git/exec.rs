use std::io::{Read, Write};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::time::{Duration, Instant};

/// git 命令执行结果，直接回传给前端用于输出面板展示
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitOutput {
    pub success: bool,
    pub code: i32,
    pub stdout: String,
    pub stderr: String,
}

/// 本地只读命令超时
pub const READ_TIMEOUT: Duration = Duration::from_secs(30);
/// 网络命令（fetch/pull/push）超时
pub const NET_TIMEOUT: Duration = Duration::from_secs(180);

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn base_command(repo: Option<&str>) -> Command {
    let mut cmd = Command::new("git");
    cmd.arg("-c")
        .arg("core.quotepath=false")
        .arg("-c")
        .arg("color.ui=false")
        .arg("--no-pager");
    if let Some(path) = repo {
        cmd.arg("-C").arg(path);
    }
    // 避免在没有终端的子进程中等待账号密码输入而卡死，认证交给 Git Credential Manager
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    cmd.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// 执行 git 子命令并收集输出
pub fn run(repo: Option<&str>, args: &[&str]) -> Result<GitOutput, String> {
    run_full(repo, args, None, READ_TIMEOUT)
}

/// 执行网络类 git 命令（超时更长）
pub fn run_net(repo: Option<&str>, args: &[&str]) -> Result<GitOutput, String> {
    run_full(repo, args, None, NET_TIMEOUT)
}

/// 通过 stdin 传递内容（用于提交信息，规避命令行转义问题）
pub fn run_with_stdin(repo: Option<&str>, args: &[&str], input: &str) -> Result<GitOutput, String> {
    run_full(repo, args, Some(input), READ_TIMEOUT)
}

fn run_full(
    repo: Option<&str>,
    args: &[&str],
    stdin_data: Option<&str>,
    timeout: Duration,
) -> Result<GitOutput, String> {
    let mut cmd = base_command(repo);
    cmd.args(args);
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    if stdin_data.is_some() {
        cmd.stdin(Stdio::piped());
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("无法启动 git 进程：{e}（请确认 Git 已安装并在 PATH 中）"))?;

    if let Some(data) = stdin_data {
        if let Some(mut stdin) = child.stdin.take() {
            let payload = data.as_bytes().to_vec();
            // 单独线程写 stdin，避免与 wait 互相阻塞
            std::thread::spawn(move || {
                let _ = stdin.write_all(&payload);
            });
        }
    }

    let mut stdout_pipe = child.stdout.take().ok_or("无法读取 git 标准输出")?;
    let mut stderr_pipe = child.stderr.take().ok_or("无法读取 git 错误输出")?;
    let out_thread = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stdout_pipe.read_to_end(&mut buf);
        buf
    });
    let err_thread = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stderr_pipe.read_to_end(&mut buf);
        buf
    });

    let status = wait_with_timeout(&mut child, timeout)?;
    let stdout = out_thread.join().unwrap_or_default();
    let stderr = err_thread.join().unwrap_or_default();

    Ok(GitOutput {
        success: status.success(),
        code: status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&stdout).to_string(),
        stderr: String::from_utf8_lossy(&stderr).to_string(),
    })
}

fn wait_with_timeout(child: &mut Child, timeout: Duration) -> Result<ExitStatus, String> {
    let start = Instant::now();
    loop {
        match child.try_wait().map_err(|e| format!("等待 git 进程失败：{e}"))? {
            Some(status) => return Ok(status),
            None => {
                if start.elapsed() >= timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(format!("git 命令执行超时（{} 秒）", timeout.as_secs()));
                }
                std::thread::sleep(Duration::from_millis(40));
            }
        }
    }
}

/// 命令失败时把 stderr（或 stdout）转成可读错误
pub fn ensure_ok(out: GitOutput) -> Result<GitOutput, String> {
    if out.success {
        return Ok(out);
    }
    let message = if out.stderr.trim().is_empty() {
        out.stdout.trim().to_string()
    } else {
        out.stderr.trim().to_string()
    };
    if message.is_empty() {
        Err(format!("git 命令失败（退出码 {}）", out.code))
    } else {
        Err(message)
    }
}
