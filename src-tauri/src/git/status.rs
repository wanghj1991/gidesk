use serde::Serialize;
use std::path::Path;

use super::exec::{ensure_ok, run};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub path: String,
    pub orig_path: Option<String>,
    /// M/A/D/R/C/T/U/?
    pub status: String,
    pub staged: bool,
    pub conflict: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusPayload {
    pub branch: String,
    pub detached: bool,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub staged: Vec<FileEntry>,
    pub unstaged: Vec<FileEntry>,
    pub untracked: Vec<FileEntry>,
    pub conflicts: Vec<FileEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoInfo {
    pub path: String,
    pub name: String,
    pub branch: String,
    pub detached: bool,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
}

/// 打开仓库：定位仓库根目录并返回基础信息
pub fn open_repo(path: &str) -> Result<RepoInfo, String> {
    let p = Path::new(path);
    if !p.exists() {
        return Err(format!("路径不存在：{path}"));
    }
    if !p.is_dir() {
        return Err(format!("不是文件夹：{path}"));
    }

    let top = run(Some(path), &["rev-parse", "--show-toplevel"])?;
    if !top.success {
        return Err("该目录不是 Git 仓库（未找到 .git）".to_string());
    }
    let root = normalize_path(top.stdout.trim());
    if root.is_empty() {
        return Err("无法定位仓库根目录".to_string());
    }

    let status = get_status(&root)?;
    let name = Path::new(&root)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| root.clone());

    Ok(RepoInfo {
        path: root,
        name,
        branch: status.branch,
        detached: status.detached,
        upstream: status.upstream,
        ahead: status.ahead,
        behind: status.behind,
    })
}

/// Git for Windows 在部分场景会输出 /f/foo 形式的路径，统一成 F:/foo
fn normalize_path(raw: &str) -> String {
    let bytes = raw.as_bytes();
    if bytes.len() > 2 && bytes[0] == b'/' && bytes[2] == b'/' {
        let drive = (bytes[1] as char).to_ascii_uppercase();
        return format!("{drive}:{}", &raw[2..]);
    }
    raw.to_string()
}

pub fn get_status(repo: &str) -> Result<StatusPayload, String> {
    let out = ensure_ok(run(
        Some(repo),
        &[
            "status",
            "--porcelain=v2",
            "-z",
            "--branch",
            "--untracked-files=normal",
        ],
    )?)?;
    Ok(parse_status(&out.stdout))
}

fn parse_status(raw: &str) -> StatusPayload {
    let mut payload = StatusPayload {
        branch: "HEAD".to_string(),
        detached: false,
        upstream: None,
        ahead: 0,
        behind: 0,
        staged: Vec::new(),
        unstaged: Vec::new(),
        untracked: Vec::new(),
        conflicts: Vec::new(),
    };

    let tokens: Vec<&str> = raw.split('\0').collect();
    let mut i = 0;
    while i < tokens.len() {
        let token = tokens[i];
        i += 1;
        if token.is_empty() {
            continue;
        }
        match token.as_bytes()[0] {
            b'#' => {
                let rest = token[2..].trim_end();
                if let Some(v) = rest.strip_prefix("branch.head ") {
                    if v == "(detached)" {
                        payload.detached = true;
                        payload.branch = "HEAD (detached)".to_string();
                    } else {
                        payload.branch = v.to_string();
                    }
                } else if let Some(v) = rest.strip_prefix("branch.upstream ") {
                    payload.upstream = Some(v.to_string());
                } else if let Some(v) = rest.strip_prefix("branch.ab ") {
                    for part in v.split_whitespace() {
                        if let Some(n) = part.strip_prefix('+') {
                            payload.ahead = n.parse().unwrap_or(0);
                        } else if let Some(n) = part.strip_prefix('-') {
                            payload.behind = n.parse().unwrap_or(0);
                        }
                    }
                }
            }
            b'1' => {
                let parts: Vec<&str> = token.splitn(9, ' ').collect();
                if parts.len() == 9 {
                    push_xy(&mut payload, parts[1], parts[8].to_string(), None);
                }
            }
            b'2' => {
                let parts: Vec<&str> = token.splitn(10, ' ').collect();
                if parts.len() == 10 {
                    let orig = tokens.get(i).map(|s| s.to_string());
                    if orig.is_some() {
                        i += 1;
                    }
                    push_xy(&mut payload, parts[1], parts[9].to_string(), orig);
                }
            }
            b'u' => {
                let parts: Vec<&str> = token.splitn(11, ' ').collect();
                if parts.len() == 11 {
                    payload.conflicts.push(FileEntry {
                        path: parts[10].to_string(),
                        orig_path: None,
                        status: "U".to_string(),
                        staged: false,
                        conflict: true,
                    });
                }
            }
            b'?' => {
                payload.untracked.push(FileEntry {
                    path: token[2..].to_string(),
                    orig_path: None,
                    status: "?".to_string(),
                    staged: false,
                    conflict: false,
                });
            }
            _ => {}
        }
    }

    payload.staged.sort_by(|a, b| a.path.cmp(&b.path));
    payload.unstaged.sort_by(|a, b| a.path.cmp(&b.path));
    payload.untracked.sort_by(|a, b| a.path.cmp(&b.path));
    payload.conflicts.sort_by(|a, b| a.path.cmp(&b.path));
    payload
}

/// XY 中 X 表示暂存区状态，Y 表示工作区状态，'.' 表示无变化
fn push_xy(
    payload: &mut StatusPayload,
    xy: &str,
    path: String,
    orig_path: Option<String>,
) {
    let mut chars = xy.chars();
    let x = chars.next().unwrap_or('.');
    let y = chars.next().unwrap_or('.');
    if x != '.' && x != ' ' {
        payload.staged.push(FileEntry {
            path: path.clone(),
            orig_path: orig_path.clone(),
            status: x.to_string(),
            staged: true,
            conflict: false,
        });
    }
    if y != '.' && y != ' ' {
        payload.unstaged.push(FileEntry {
            path,
            orig_path,
            status: y.to_string(),
            staged: false,
            conflict: false,
        });
    }
}
