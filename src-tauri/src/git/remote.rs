use super::exec::{ensure_ok, run, run_net, GitOutput};

pub fn fetch(repo: &str) -> Result<GitOutput, String> {
    ensure_ok(run_net(Some(repo), &["fetch", "--all", "--prune"])?)
}

fn safe_branch(branch: &str) -> Result<(), String> {
    if branch.is_empty()
        || branch.starts_with('-')
        || branch.contains('\n')
        || branch.contains('\r')
    {
        return Err("非法分支名".to_string());
    }
    Ok(())
}

fn current_branch_name(repo: &str) -> Result<String, String> {
    let out = ensure_ok(run(Some(repo), &["rev-parse", "--abbrev-ref", "HEAD"])?)?;
    let name = out.stdout.trim().to_string();
    if name.is_empty() || name == "HEAD" {
        return Err("当前处于 detached HEAD 状态".to_string());
    }
    Ok(name)
}

fn is_remote_ref(repo: &str, branch: &str) -> bool {
    run(
        Some(repo),
        &["show-ref", "--verify", &format!("refs/remotes/{branch}")],
    )
    .map(|out| out.success)
    .unwrap_or(false)
}

fn upstream_branch(repo: &str, branch: &str) -> Option<String> {
    let spec = format!("{branch}@{{u}}");
    run(Some(repo), &["rev-parse", "--abbrev-ref", spec.as_str()])
        .ok()
        .filter(|out| out.success)
        .map(|out| out.stdout.trim().to_string())
        .filter(|name| !name.is_empty())
}

fn split_remote(remote_ref: &str) -> Option<(String, String)> {
    let (remote, rest) = remote_ref.split_once('/')?;
    if remote.is_empty() || rest.is_empty() {
        return None;
    }
    Some((remote.to_string(), rest.to_string()))
}

/// 功能说明：拉取指定分支，不改变当前工作区。
/// 入参：repo 仓库路径；branch 分支名（本地名或 origin/xxx 形式的远程分支）。
/// 出参：git fetch/pull 的输出。
/// 异常：分支名非法、当前分支 pull 失败、非当前分支无法快进时返回错误。
pub fn pull_branch(repo: &str, branch: &str) -> Result<GitOutput, String> {
    safe_branch(branch)?;
    if is_remote_ref(repo, branch) {
        let (remote, remote_branch) =
            split_remote(branch).ok_or_else(|| format!("无法解析远程分支名：{branch}"))?;
        return ensure_ok(run_net(Some(repo), &["fetch", &remote, &remote_branch])?);
    }

    if matches!(current_branch_name(repo), Ok(current) if current == branch) {
        return ensure_ok(run_net(Some(repo), &["pull", "--ff-only", "--no-edit"])?);
    }

    let upstream = upstream_branch(repo, branch).unwrap_or_else(|| format!("origin/{branch}"));
    let (remote, remote_branch) = split_remote(&upstream)
        .ok_or_else(|| format!("无法解析 {branch} 的上游分支：{upstream}"))?;
    // fetch 到本地同名分支，git 默认只允许快进，不会覆盖本地提交
    let refspec = format!("{remote_branch}:{branch}");
    ensure_ok(run_net(Some(repo), &["fetch", &remote, &refspec])?)
}

/// 功能说明：推送指定本地分支，不要求该分支处于检出状态。
/// 入参：repo 仓库路径；branch 本地分支名。
/// 出参：git push 的输出。
/// 异常：分支名非法、传入远程分支、无上游且 origin 不存在或推送失败时返回错误。
pub fn push_branch(repo: &str, branch: &str) -> Result<GitOutput, String> {
    safe_branch(branch)?;
    if is_remote_ref(repo, branch) {
        return Err("远程分支不能直接推送，请选择对应的本地分支".to_string());
    }

    if let Some(upstream) = upstream_branch(repo, branch) {
        let (remote, remote_branch) = split_remote(&upstream)
            .ok_or_else(|| format!("无法解析 {branch} 的上游分支：{upstream}"))?;
        let refspec = format!("{branch}:{remote_branch}");
        return ensure_ok(run_net(Some(repo), &["push", &remote, &refspec])?);
    }

    ensure_ok(run_net(Some(repo), &["push", "-u", "origin", branch])?)
}

/// 功能说明：删除本地分支，并可选择一并删除远程仓库的同名分支。
/// 入参：repo 仓库路径；branch 本地分支名；remotes 需要同步删除的远程名列表（如 origin）；
///       force 为 true 时使用 git branch -D 强制删除（跳过未合并检查）。
/// 出参：本地与远程删除的合并输出；任一远程删除失败时 success=false，原因在 stderr。
/// 异常：分支名或远程名非法、试图删除当前检出分支、git 进程启动失败时返回错误。
pub fn delete_branch(
    repo: &str,
    branch: &str,
    remotes: &[String],
    force: bool,
) -> Result<GitOutput, String> {
    safe_branch(branch)?;
    for remote in remotes {
        safe_branch(remote)?;
    }
    if matches!(current_branch_name(repo), Ok(current) if current == branch) {
        return Err("不能删除当前检出的分支".to_string());
    }

    // 先删本地，失败时（如分支未合并）不触碰远程，避免出现“远程没了本地还在”的状态
    let flag = if force { "-D" } else { "-d" };
    let mut out = run(Some(repo), &["branch", flag, branch])?;
    if !out.success {
        return Ok(out);
    }

    let refspec = format!("refs/heads/{branch}");
    for remote in remotes {
        match run_net(Some(repo), &["push", remote, "--delete", &refspec]) {
            Ok(result) => {
                out.stdout.push_str(&result.stdout);
                out.stderr.push_str(&result.stderr);
                if !result.success {
                    out.success = false;
                    out.code = result.code;
                }
            }
            Err(e) => {
                out.success = false;
                out.code = -1;
                out.stderr
                    .push_str(&format!("删除远程分支 {remote}/{branch} 失败：{e}\n"));
            }
        }
    }
    Ok(out)
}

/// 功能说明：把指定分支合并到当前检出分支。
/// 入参：repo 仓库路径；branch 被合并的分支名（可为 origin/xxx）。
/// 出参：git merge 的原始输出；冲突时 success=false，由前端提示并刷新状态。
/// 异常：detached HEAD、分支名为空或合并自身时返回错误。
pub fn merge_branch(repo: &str, branch: &str) -> Result<GitOutput, String> {
    safe_branch(branch)?;
    let current = current_branch_name(repo)?;
    if current == branch {
        return Err("不能将当前分支合并到自身".to_string());
    }
    run(Some(repo), &["merge", "--no-edit", branch])
}

pub fn pull(repo: &str) -> Result<GitOutput, String> {
    ensure_ok(run_net(Some(repo), &["pull", "--no-edit"])?)
}

/// 有 upstream 直接 push；没有则自动 push -u origin <branch>
pub fn push(repo: &str) -> Result<GitOutput, String> {
    let upstream = run(
        Some(repo),
        &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    )?;

    if upstream.success {
        return ensure_ok(run_net(Some(repo), &["push"])?);
    }

    let head = ensure_ok(run(Some(repo), &["rev-parse", "--abbrev-ref", "HEAD"])?)?;
    let branch = head.stdout.trim().to_string();
    if branch.is_empty() || branch == "HEAD" {
        return Err("当前处于 detached HEAD 状态，无法自动推送".to_string());
    }
    ensure_ok(run_net(Some(repo), &["push", "-u", "origin", &branch])?)
}
