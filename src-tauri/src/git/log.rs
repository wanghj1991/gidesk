use serde::Serialize;

use super::diff::{self, DiffPayload};
use super::exec::{ensure_ok, run};

const FIELD_SEP: char = '\u{1f}';
const RECORD_SEP: char = '\u{1e}';
const LOG_FORMAT: &str =
    "--pretty=format:%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%s%x1f%D%x1e";
const DETAIL_FORMAT: &str =
    "--pretty=format:%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%s%x1f%D%x1f%b";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitEntry {
    pub hash: String,
    pub parents: Vec<String>,
    pub author: String,
    pub email: String,
    pub time: i64,
    pub subject: String,
    pub refs: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitFile {
    pub status: String,
    pub path: String,
    pub old_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetail {
    pub hash: String,
    pub parents: Vec<String>,
    pub author: String,
    pub email: String,
    pub time: i64,
    pub subject: String,
    pub body: String,
    pub refs: Vec<String>,
    pub files: Vec<CommitFile>,
}

/// 读取某个分支（或全部分支）的提交列表，按拓扑序返回
pub fn list_commits(
    repo: &str,
    refname: Option<&str>,
    limit: usize,
    skip: usize,
) -> Result<Vec<CommitEntry>, String> {
    let limit = limit.clamp(1, 500);
    let n = format!("-n{limit}");
    let skip_arg = format!("--skip={skip}");
    let mut args: Vec<&str> = vec!["log", "--topo-order", &n, &skip_arg, LOG_FORMAT];
    match refname {
        Some(name) if !name.is_empty() => args.push(name),
        _ => args.push("--all"),
    }
    args.push("--");

    let out = ensure_ok(run(Some(repo), &args)?)?;
    Ok(parse_log(&out.stdout))
}

/// 单个提交的完整信息与变更文件
pub fn commit_detail(repo: &str, hash: &str) -> Result<CommitDetail, String> {
    let out = ensure_ok(run(
        Some(repo),
        &["log", "-1", DETAIL_FORMAT, hash, "--"],
    )?)?;

    let record = out.stdout.trim_end_matches(['\n', '\r']);
    let mut fields = record.splitn(8, FIELD_SEP);
    let full_hash = fields.next().unwrap_or("").to_string();
    if full_hash.is_empty() {
        return Err(format!("未找到提交 {hash}"));
    }
    let parents: Vec<String> = fields
        .next()
        .unwrap_or("")
        .split_whitespace()
        .map(str::to_string)
        .collect();
    let author = fields.next().unwrap_or("").to_string();
    let email = fields.next().unwrap_or("").to_string();
    let time = fields.next().unwrap_or("0").trim().parse().unwrap_or(0);
    let subject = fields.next().unwrap_or("").to_string();
    let refs = parse_refs(fields.next().unwrap_or(""));
    let body = fields.next().unwrap_or("").trim_end().to_string();

    let files = list_files(repo, hash, parents.first())?;

    Ok(CommitDetail {
        hash: full_hash,
        parents,
        author,
        email,
        time,
        subject,
        body,
        refs,
        files,
    })
}

/// 历史提交中单个文件的 diff
pub fn commit_file_diff(
    repo: &str,
    hash: &str,
    parent: Option<&str>,
    path: &str,
    old_path: Option<&str>,
) -> Result<DiffPayload, String> {
    diff::get_commit_diff(repo, hash, parent, path, old_path)
}

fn list_files(repo: &str, hash: &str, parent: Option<&String>) -> Result<Vec<CommitFile>, String> {
    let out = match parent {
        Some(parent) => ensure_ok(run(
            Some(repo),
            &[
                "diff",
                "-z",
                "--name-status",
                "-M",
                parent,
                hash,
                "--",
            ],
        )?)?,
        None => ensure_ok(run(
            Some(repo),
            &[
                "diff-tree",
                "-r",
                "-z",
                "--root",
                "--name-status",
                "-M",
                "--no-commit-id",
                hash,
                "--",
            ],
        )?)?,
    };

    let mut tokens = out.stdout.split('\0').filter(|t| !t.is_empty());
    let mut files = Vec::new();
    while let Some(status) = tokens.next() {
        let code = status.chars().next().unwrap_or('M').to_ascii_uppercase().to_string();
        if code == "R" || code == "C" {
            let old = tokens.next().unwrap_or("").to_string();
            let new = tokens.next().unwrap_or("").to_string();
            if !new.is_empty() {
                files.push(CommitFile {
                    status: code,
                    path: new,
                    old_path: if old.is_empty() { None } else { Some(old) },
                });
            }
        } else {
            let path = tokens.next().unwrap_or("").to_string();
            if !path.is_empty() {
                files.push(CommitFile {
                    status: code,
                    path,
                    old_path: None,
                });
            }
        }
    }
    Ok(files)
}

fn parse_log(stdout: &str) -> Vec<CommitEntry> {
    stdout
        .split(RECORD_SEP)
        .filter_map(|record| {
            let record = record.trim_matches(['\n', '\r']);
            if record.is_empty() {
                return None;
            }
            let mut fields = record.splitn(7, FIELD_SEP);
            let hash = fields.next()?.to_string();
            if hash.is_empty() {
                return None;
            }
            let parents = fields
                .next()
                .unwrap_or("")
                .split_whitespace()
                .map(str::to_string)
                .collect();
            let author = fields.next().unwrap_or("").to_string();
            let email = fields.next().unwrap_or("").to_string();
            let time = fields.next().unwrap_or("0").trim().parse().unwrap_or(0);
            let subject = fields.next().unwrap_or("").to_string();
            let refs = parse_refs(fields.next().unwrap_or(""));
            Some(CommitEntry {
                hash,
                parents,
                author,
                email,
                time,
                subject,
                refs,
            })
        })
        .collect()
}

fn parse_refs(raw: &str) -> Vec<String> {
    raw.split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| {
            s.trim_start_matches("HEAD -> ")
                .trim_start_matches("tag: ")
                .to_string()
        })
        .filter(|s| !s.is_empty())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_log_records() {
        let raw = "aaa111\u{1f}bbb222 ccc333\u{1f}张三\u{1f}zhang@example.com\u{1f}1700000000\u{1f}feat: 登录\u{1f}HEAD -> main, origin/main\u{1e}\nbbb222\u{1f}\u{1f}李四\u{1f}li@example.com\u{1f}1690000000\u{1f}init\u{1f}\u{1e}\n";
        let commits = parse_log(raw);
        assert_eq!(commits.len(), 2);
        assert_eq!(commits[0].hash, "aaa111");
        assert_eq!(commits[0].parents, vec!["bbb222", "ccc333"]);
        assert_eq!(commits[0].subject, "feat: 登录");
        assert_eq!(commits[0].refs, vec!["main", "origin/main"]);
        assert_eq!(commits[1].parents.len(), 0);
        assert_eq!(commits[1].time, 1690000000);
    }

    #[test]
    fn parses_rebase_cherry_pick_state() {
        let raw = "hash\u{1f}parent\u{1f}A\u{1f}a@b.c\u{1f}1\u{1f}subj\u{1f}HEAD -> feature/x, tag: v1.0\u{1e}";
        let commits = parse_log(raw);
        assert_eq!(commits[0].refs, vec!["feature/x", "v1.0"]);
    }
}
