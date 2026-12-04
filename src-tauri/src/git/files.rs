use serde::Serialize;
use std::fs;
use std::io::Read;
use std::path::PathBuf;

/// 单个文件内容读取上限，超出后只返回前 2MB
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
/// 判断二进制时检查的字节数
const BINARY_CHECK_BYTES: usize = 8000;
/// 文件名搜索一次最多返回的条目数，超出后只回传前 N 条并标记截断
const SEARCH_LIMIT: usize = 500;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    pub path: String,
    pub content: String,
    pub binary: bool,
    pub truncated: bool,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileSearchResult {
    pub entries: Vec<FsEntry>,
    pub total: usize,
    pub truncated: bool,
}

/// 把仓库内相对路径规范化为以 / 分隔的形式，拒绝 `..`、盘符等越界写法
fn normalize_relative(relative: &str) -> Result<String, String> {
    let mut parts = Vec::new();
    let replaced = relative.replace('\\', "/");
    for part in replaced.split('/') {
        match part {
            "" | "." => {}
            ".." => return Err("非法文件路径：不允许访问仓库之外的内容".to_string()),
            p if p.contains(':') => return Err("非法文件路径".to_string()),
            p => parts.push(p),
        }
    }
    Ok(parts.join("/"))
}

/// 解析仓库内路径并做越界校验。入参 relative 为相对仓库根的路径；出参为规范化后的绝对路径。
fn resolve(repo: &str, relative: &str) -> Result<(PathBuf, PathBuf, String), String> {
    let root = fs::canonicalize(repo).map_err(|e| format!("无法访问仓库目录：{e}"))?;
    let normalized = normalize_relative(relative)?;
    let mut target = root.clone();
    if !normalized.is_empty() {
        for part in normalized.split('/') {
            target.push(part);
        }
    }
    let canonical =
        fs::canonicalize(&target).map_err(|e| format!("无法访问路径 {relative}：{e}"))?;
    if !canonical.starts_with(&root) {
        return Err("非法文件路径：不允许访问仓库之外的内容".to_string());
    }
    Ok((root, canonical, normalized))
}

/// 功能说明：列出仓库内某个目录的直接子项，包含隐藏文件（.git）与被 .gitignore 忽略的文件。
/// 入参：repo 仓库绝对路径；dir 相对目录（None 表示仓库根目录）。
/// 出参：按“目录在前、名称不区分大小写”排序的子项列表。
/// 异常：目录不存在、无权限或路径越界时返回错误。
pub fn list_dir(repo: &str, dir: Option<&str>) -> Result<Vec<FsEntry>, String> {
    let (_, target, base) = resolve(repo, dir.unwrap_or(""))?;
    let meta = fs::metadata(&target).map_err(|e| format!("无法访问目录：{e}"))?;
    if !meta.is_dir() {
        return Err("目标不是目录".to_string());
    }

    let mut entries = Vec::new();
    let reader = fs::read_dir(&target).map_err(|e| format!("读取目录失败：{e}"))?;
    for item in reader.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        let file_type = match item.file_type() {
            Ok(t) => t,
            Err(_) => continue,
        };
        // 符号链接/junction 按文件处理，避免递归死循环
        let is_dir = file_type.is_dir() && !file_type.is_symlink();
        let path = if base.is_empty() {
            name.clone()
        } else {
            format!("{base}/{name}")
        };
        entries.push(FsEntry { name, path, is_dir });
    }
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

/// 功能说明：读取仓库内文件的完整内容（最多 2MB），并识别二进制文件。
/// 入参：repo 仓库绝对路径；path 相对仓库根的文件路径。
/// 出参：内容、是否二进制、是否截断、原始字节大小。
/// 异常：文件不存在、不是普通文件、路径越界或读取失败时返回错误。
pub fn read_file(repo: &str, path: &str) -> Result<FileContent, String> {
    let (_, target, normalized) = resolve(repo, path)?;
    let meta = fs::metadata(&target).map_err(|e| format!("无法访问文件：{e}"))?;
    if !meta.is_file() {
        return Err("目标不是普通文件".to_string());
    }
    let size = meta.len();
    let file = fs::File::open(&target).map_err(|e| format!("无法打开文件：{e}"))?;
    let mut bytes = Vec::new();
    file.take(MAX_FILE_BYTES)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("读取文件失败：{e}"))?;

    let truncated = size > MAX_FILE_BYTES;
    let binary = bytes.iter().take(BINARY_CHECK_BYTES).any(|b| *b == 0);
    let content = if binary {
        String::new()
    } else {
        String::from_utf8_lossy(&bytes).to_string()
    };

    Ok(FileContent {
        path: normalized,
        content,
        binary,
        truncated,
        size,
    })
}

/// 功能说明：按文件名在仓库内递归搜索（大小写不敏感），同时支持用相对路径片段匹配。
/// 入参：repo 仓库绝对路径；keyword 搜索关键字（去首尾空白后为空则返回空结果）。
/// 出参：命中文件列表（文件名命中在前、其后为仅路径命中，组内按路径排序）、命中总数与是否截断。
/// 异常：仓库目录不可访问时返回错误；单个子目录读取失败时跳过该目录，不影响整体搜索。
pub fn search_files(repo: &str, keyword: &str) -> Result<FileSearchResult, String> {
    let root = fs::canonicalize(repo).map_err(|e| format!("无法访问仓库目录：{e}"))?;
    let needle = keyword.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(FileSearchResult {
            entries: Vec::new(),
            total: 0,
            truncated: false,
        });
    }

    let mut name_hits: Vec<FsEntry> = Vec::new();
    let mut path_hits: Vec<FsEntry> = Vec::new();
    let mut total = 0usize;
    let mut stack = vec![root.clone()];

    while let Some(dir) = stack.pop() {
        let reader = match fs::read_dir(&dir) {
            Ok(reader) => reader,
            Err(_) => continue,
        };
        for item in reader.flatten() {
            let file_type = match item.file_type() {
                Ok(t) => t,
                Err(_) => continue,
            };
            let name = item.file_name().to_string_lossy().to_string();
            // 符号链接 junctions 不递归，避免死循环
            if file_type.is_dir() && !file_type.is_symlink() {
                if name != ".git" {
                    stack.push(item.path());
                }
                continue;
            }
            if !file_type.is_file() && !file_type.is_symlink() {
                continue;
            }
            let full = item.path();
            let relative = full
                .strip_prefix(&root)
                .unwrap_or(&full)
                .to_string_lossy()
                .replace('\\', "/");
            if relative.is_empty() {
                continue;
            }
            let matched_name = name.to_lowercase().contains(&needle);
            if !matched_name && !relative.to_lowercase().contains(&needle) {
                continue;
            }
            total += 1;
            if name_hits.len() + path_hits.len() >= SEARCH_LIMIT {
                continue;
            }
            let entry = FsEntry {
                name,
                path: relative,
                is_dir: false,
            };
            if matched_name {
                name_hits.push(entry);
            } else {
                path_hits.push(entry);
            }
        }
    }

    name_hits.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    path_hits.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    let mut entries = name_hits;
    entries.extend(path_hits);
    entries.truncate(SEARCH_LIMIT);
    Ok(FileSearchResult {
        truncated: total > entries.len(),
        total,
        entries,
    })
}

#[cfg(test)]
mod tests {
    use super::{normalize_relative, search_files};
    use std::fs;

    #[test]
    fn searches_files_recursively() {
        let base = std::env::temp_dir().join(format!("gd-search-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("src/components")).unwrap();
        fs::create_dir_all(base.join(".git/objects")).unwrap();
        fs::write(base.join("src/App.tsx"), "x").unwrap();
        fs::write(base.join("src/components/Button.tsx"), "x").unwrap();
        fs::write(base.join("README.md"), "x").unwrap();
        fs::write(base.join(".git/App.config"), "x").unwrap();

        let repo = base.to_str().unwrap();
        let by_name = search_files(repo, "app").unwrap();
        let paths: Vec<&str> = by_name.entries.iter().map(|e| e.path.as_str()).collect();
        assert_eq!(paths, vec!["src/App.tsx"]);
        assert_eq!(by_name.total, 1);

        let by_path = search_files(repo, "components").unwrap();
        let paths: Vec<&str> = by_path.entries.iter().map(|e| e.path.as_str()).collect();
        assert_eq!(paths, vec!["src/components/Button.tsx"]);

        assert_eq!(search_files(repo, "   ").unwrap().total, 0);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn normalizes_separators() {
        assert_eq!(normalize_relative("src\\components\\App.tsx").unwrap(), "src/components/App.tsx");
        assert_eq!(normalize_relative("./src//App.tsx").unwrap(), "src/App.tsx");
    }

    #[test]
    fn rejects_escape_paths() {
        assert!(normalize_relative("../secret.txt").is_err());
        assert!(normalize_relative("src/../../secret.txt").is_err());
        assert!(normalize_relative("C:/Windows/win.ini").is_err());
    }
}
