use serde::Serialize;
use std::fs;
use std::path::Path;

use super::exec::run;

const MAX_PREVIEW_BYTES: usize = 2 * 1024 * 1024;
const SNIFF_BYTES: usize = 8192;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffPayload {
    pub path: String,
    pub original: String,
    pub modified: String,
    pub binary: bool,
    pub truncated: bool,
    pub staged: bool,
}

/// 返回 diff 的两段完整文本，前端交给 Monaco DiffEditor 直接对比
pub fn get_diff(repo: &str, path: &str, staged: bool) -> Result<DiffPayload, String> {
    let (original, modified) = if staged {
        let original = show(repo, &format!("HEAD:{path}"));
        let modified = show(repo, &format!(":{path}"));
        (original, modified)
    } else {
        let original = show(repo, &format!(":{path}"));
        let file = Path::new(repo).join(path.replace('/', std::path::MAIN_SEPARATOR_STR));
        let modified = fs::read(&file).map(normalize_bytes).unwrap_or_default();
        (original, modified)
    };

    Ok(build_payload(path, original, modified, staged))
}

/// 历史提交中某个文件的 diff：父提交内容 vs 本提交内容
pub fn get_commit_diff(
    repo: &str,
    hash: &str,
    parent: Option<&str>,
    path: &str,
    old_path: Option<&str>,
) -> Result<DiffPayload, String> {
    let original = match parent {
        Some(parent) => show(repo, &format!("{}:{}", parent, old_path.unwrap_or(path))),
        None => String::new(),
    };
    let modified = show(repo, &format!("{hash}:{path}"));
    Ok(build_payload(path, original, modified, false))
}

fn build_payload(path: &str, original: String, modified: String, staged: bool) -> DiffPayload {
    let binary = detect_binary(&original) || detect_binary(&modified);
    let truncated = original.len() > MAX_PREVIEW_BYTES || modified.len() > MAX_PREVIEW_BYTES;

    DiffPayload {
        path: path.to_string(),
        original: if binary { String::new() } else { clip(&original) },
        modified: if binary { String::new() } else { clip(&modified) },
        binary,
        truncated,
        staged,
    }
}

/// 读取某个 revision 下的文件内容，失败（如新文件不存在）返回空串
fn show(repo: &str, spec: &str) -> String {
    match run(Some(repo), &["show", spec]) {
        Ok(out) if out.success => out.stdout,
        _ => String::new(),
    }
}

fn normalize_bytes(bytes: Vec<u8>) -> String {
    String::from_utf8_lossy(&bytes).to_string()
}

fn detect_binary(text: &str) -> bool {
    text.chars().take(SNIFF_BYTES).any(|c| c == '\0')
}

fn clip(text: &str) -> String {
    if text.len() <= MAX_PREVIEW_BYTES {
        return text.to_string();
    }
    let mut end = MAX_PREVIEW_BYTES;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_string()
}
