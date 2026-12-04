mod git;

use git::branch::BranchInfo;
use git::diff::DiffPayload;
use git::exec::{self, ensure_ok, GitOutput};
use git::files::{FileContent, FileSearchResult, FsEntry};
use git::log::{CommitDetail, CommitEntry};
use git::status::{RepoInfo, StatusPayload};

/// 把阻塞的 git 操作放到线程池，避免阻塞 Tauri 主线程
async fn blocking<T, F>(task: F) -> Result<T, String>
where
    F: FnOnce() -> Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    match tauri::async_runtime::spawn_blocking(task).await {
        Ok(result) => result,
        Err(e) => Err(format!("后台任务异常：{e}")),
    }
}

#[tauri::command]
async fn open_repo(path: String) -> Result<RepoInfo, String> {
    blocking(move || git::status::open_repo(&path)).await
}

#[tauri::command]
async fn get_status(repo: String) -> Result<StatusPayload, String> {
    blocking(move || git::status::get_status(&repo)).await
}

#[tauri::command]
async fn get_diff(repo: String, path: String, staged: bool) -> Result<DiffPayload, String> {
    blocking(move || git::diff::get_diff(&repo, &path, staged)).await
}

#[tauri::command]
async fn list_dir(repo: String, dir: Option<String>) -> Result<Vec<FsEntry>, String> {
    blocking(move || git::files::list_dir(&repo, dir.as_deref())).await
}

#[tauri::command]
async fn read_file(repo: String, path: String) -> Result<FileContent, String> {
    blocking(move || git::files::read_file(&repo, &path)).await
}

#[tauri::command]
async fn search_files(repo: String, keyword: String) -> Result<FileSearchResult, String> {
    blocking(move || git::files::search_files(&repo, &keyword)).await
}

#[tauri::command]
async fn stage(repo: String, paths: Vec<String>) -> Result<(), String> {
    blocking(move || {
        if paths.is_empty() {
            return Ok(());
        }
        let mut args: Vec<&str> = vec!["add", "--"];
        args.extend(paths.iter().map(String::as_str));
        ensure_ok(exec::run(Some(&repo), &args)?)?;
        Ok(())
    })
    .await
}

#[tauri::command]
async fn unstage(repo: String, paths: Vec<String>) -> Result<(), String> {
    blocking(move || {
        if paths.is_empty() {
            return Ok(());
        }
        let mut args: Vec<&str> = vec!["restore", "--staged", "--"];
        args.extend(paths.iter().map(String::as_str));
        ensure_ok(exec::run(Some(&repo), &args)?)?;
        Ok(())
    })
    .await
}

#[tauri::command]
async fn stage_all(repo: String) -> Result<(), String> {
    blocking(move || {
        ensure_ok(exec::run(Some(&repo), &["add", "-A"])?)?;
        Ok(())
    })
    .await
}

#[tauri::command]
async fn unstage_all(repo: String) -> Result<(), String> {
    blocking(move || {
        ensure_ok(exec::run(Some(&repo), &["restore", "--staged", "."])?)?;
        Ok(())
    })
    .await
}

#[tauri::command]
async fn commit(repo: String, message: String, amend: bool) -> Result<String, String> {
    blocking(move || {
        if message.trim().is_empty() {
            return Err("提交信息不能为空".to_string());
        }
        let mut args: Vec<&str> = vec!["commit", "-F", "-"];
        if amend {
            args.push("--amend");
        }
        ensure_ok(exec::run_with_stdin(Some(&repo), &args, &message)?)?;
        let sha = exec::run(Some(&repo), &["rev-parse", "--short", "HEAD"])?;
        Ok(sha.stdout.trim().to_string())
    })
    .await
}

#[tauri::command]
async fn list_branches(repo: String) -> Result<Vec<BranchInfo>, String> {
    blocking(move || git::branch::list_branches(&repo)).await
}

#[tauri::command]
async fn checkout_branch(repo: String, branch: String) -> Result<String, String> {
    blocking(move || git::branch::checkout(&repo, &branch)).await
}

#[tauri::command]
async fn fetch(repo: String) -> Result<GitOutput, String> {
    blocking(move || git::remote::fetch(&repo)).await
}

#[tauri::command]
async fn list_commits(
    repo: String,
    refname: Option<String>,
    limit: Option<usize>,
    skip: Option<usize>,
) -> Result<Vec<CommitEntry>, String> {
    blocking(move || {
        git::log::list_commits(
            &repo,
            refname.as_deref(),
            limit.unwrap_or(100),
            skip.unwrap_or(0),
        )
    })
    .await
}

#[tauri::command]
async fn commit_detail(repo: String, hash: String) -> Result<CommitDetail, String> {
    blocking(move || git::log::commit_detail(&repo, &hash)).await
}

#[tauri::command]
async fn get_commit_diff(
    repo: String,
    hash: String,
    parent: Option<String>,
    path: String,
    old_path: Option<String>,
) -> Result<DiffPayload, String> {
    blocking(move || {
        git::log::commit_file_diff(
            &repo,
            &hash,
            parent.as_deref(),
            &path,
            old_path.as_deref(),
        )
    })
    .await
}

#[tauri::command]
async fn pull(repo: String) -> Result<GitOutput, String> {
    blocking(move || git::remote::pull(&repo)).await
}

#[tauri::command]
async fn push(repo: String) -> Result<GitOutput, String> {
    blocking(move || git::remote::push(&repo)).await
}

#[tauri::command]
async fn pull_branch(repo: String, branch: String) -> Result<GitOutput, String> {
    blocking(move || git::remote::pull_branch(&repo, &branch)).await
}

#[tauri::command]
async fn push_branch(repo: String, branch: String) -> Result<GitOutput, String> {
    blocking(move || git::remote::push_branch(&repo, &branch)).await
}

#[tauri::command]
async fn merge_branch(repo: String, branch: String) -> Result<GitOutput, String> {
    blocking(move || git::remote::merge_branch(&repo, &branch)).await
}

#[tauri::command]
async fn delete_branch(
    repo: String,
    branch: String,
    remotes: Vec<String>,
    force: bool,
) -> Result<GitOutput, String> {
    blocking(move || git::remote::delete_branch(&repo, &branch, &remotes, force)).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            open_repo,
            get_status,
            get_diff,
            list_dir,
            read_file,
            search_files,
            stage,
            unstage,
            stage_all,
            unstage_all,
            commit,
            list_branches,
            checkout_branch,
            fetch,
            pull,
            push,
            pull_branch,
            push_branch,
            merge_branch,
            delete_branch,
            list_commits,
            commit_detail,
            get_commit_diff
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
