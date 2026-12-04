use serde::Serialize;

use super::exec::{ensure_ok, run};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchInfo {
    pub name: String,
    pub is_remote: bool,
    pub is_current: bool,
    pub upstream: Option<String>,
}

/// 列出本地与远程分支，本地在前
pub fn list_branches(repo: &str) -> Result<Vec<BranchInfo>, String> {
    let out = ensure_ok(run(
        Some(repo),
        &[
            "for-each-ref",
            "--format=%(refname)%09%(refname:short)%09%(upstream:short)%09%(HEAD)",
            "refs/heads",
            "refs/remotes",
        ],
    )?)?;

    let mut locals = Vec::new();
    let mut remotes = Vec::new();
    for line in out.stdout.lines() {
        let mut parts = line.split('\t');
        let full = parts.next().unwrap_or("");
        let short = parts.next().unwrap_or("").to_string();
        let upstream = parts.next().unwrap_or("");
        let head = parts.next().unwrap_or("").trim();
        if short.is_empty() || short.ends_with("/HEAD") {
            continue;
        }
        let is_remote = full.starts_with("refs/remotes/");
        let item = BranchInfo {
            name: short,
            is_remote,
            is_current: head == "*",
            upstream: if upstream.is_empty() {
                None
            } else {
                Some(upstream.to_string())
            },
        };
        if is_remote {
            remotes.push(item);
        } else {
            locals.push(item);
        }
    }
    locals.sort_by(|a, b| a.name.cmp(&b.name));
    remotes.sort_by(|a, b| a.name.cmp(&b.name));
    locals.extend(remotes);
    Ok(locals)
}

/// 切换分支；传入远程分支时自动创建同名本地跟踪分支。返回实际切换到的分支名
pub fn checkout(repo: &str, branch: &str) -> Result<String, String> {
    let remote_ref = format!("refs/remotes/{branch}");
    let is_remote = run(Some(repo), &["show-ref", "--verify", &remote_ref])
        .map(|o| o.success)
        .unwrap_or(false);

    if is_remote {
        let local_name = branch
            .split_once('/')
            .map(|(_, rest)| rest.to_string())
            .unwrap_or_else(|| branch.to_string());
        ensure_ok(run(
            Some(repo),
            &["switch", "-c", &local_name, "--track", branch],
        )?)?;
        return Ok(local_name);
    }

    ensure_ok(run(Some(repo), &["switch", branch])?)?;
    Ok(branch.to_string())
}
