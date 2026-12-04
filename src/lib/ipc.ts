import { invoke } from "@tauri-apps/api/core";

export interface RepoInfo {
  path: string;
  name: string;
  branch: string;
  detached: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
}

export interface FileEntry {
  path: string;
  origPath: string | null;
  status: string;
  staged: boolean;
  conflict: boolean;
}

export interface StatusPayload {
  branch: string;
  detached: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
  staged: FileEntry[];
  unstaged: FileEntry[];
  untracked: FileEntry[];
  conflicts: FileEntry[];
}

export interface DiffPayload {
  path: string;
  original: string;
  modified: string;
  binary: boolean;
  truncated: boolean;
  staged: boolean;
}

export interface GitOutput {
  success: boolean;
  code: number;
  stdout: string;
  stderr: string;
}

export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
}

export interface FileContent {
  path: string;
  content: string;
  binary: boolean;
  truncated: boolean;
  size: number;
}

export interface FileSearchResult {
  entries: FsEntry[];
  total: number;
  truncated: boolean;
}

export interface BranchInfo {
  name: string;
  isRemote: boolean;
  isCurrent: boolean;
  upstream: string | null;
}

export interface CommitEntry {
  hash: string;
  parents: string[];
  author: string;
  email: string;
  time: number;
  subject: string;
  refs: string[];
}

export interface CommitFile {
  status: string;
  path: string;
  oldPath: string | null;
}

export interface CommitDetail {
  hash: string;
  parents: string[];
  author: string;
  email: string;
  time: number;
  subject: string;
  body: string;
  refs: string[];
  files: CommitFile[];
}

export const api = {
  openRepo: (path: string) => invoke<RepoInfo>("open_repo", { path }),
  getStatus: (repo: string) => invoke<StatusPayload>("get_status", { repo }),
  getDiff: (repo: string, path: string, staged: boolean) =>
    invoke<DiffPayload>("get_diff", { repo, path, staged }),
  stage: (repo: string, paths: string[]) => invoke<void>("stage", { repo, paths }),
  unstage: (repo: string, paths: string[]) => invoke<void>("unstage", { repo, paths }),
  stageAll: (repo: string) => invoke<void>("stage_all", { repo }),
  unstageAll: (repo: string) => invoke<void>("unstage_all", { repo }),
  commit: (repo: string, message: string, amend: boolean) =>
    invoke<string>("commit", { repo, message, amend }),
  listBranches: (repo: string) => invoke<BranchInfo[]>("list_branches", { repo }),
  checkoutBranch: (repo: string, branch: string) =>
    invoke<string>("checkout_branch", { repo, branch }),
  fetch: (repo: string) => invoke<GitOutput>("fetch", { repo }),
  pull: (repo: string) => invoke<GitOutput>("pull", { repo }),
  push: (repo: string) => invoke<GitOutput>("push", { repo }),
  pullBranch: (repo: string, branch: string) =>
    invoke<GitOutput>("pull_branch", { repo, branch }),
  pushBranch: (repo: string, branch: string) =>
    invoke<GitOutput>("push_branch", { repo, branch }),
  mergeBranch: (repo: string, branch: string) =>
    invoke<GitOutput>("merge_branch", { repo, branch }),
  deleteBranch: (repo: string, branch: string, remotes: string[], force: boolean) =>
    invoke<GitOutput>("delete_branch", { repo, branch, remotes, force }),
  listDir: (repo: string, dir: string | null) =>
    invoke<FsEntry[]>("list_dir", { repo, dir }),
  readFile: (repo: string, path: string) =>
    invoke<FileContent>("read_file", { repo, path }),
  searchFiles: (repo: string, keyword: string) =>
    invoke<FileSearchResult>("search_files", { repo, keyword }),
  listCommits: (repo: string, refname: string | null, limit: number, skip: number) =>
    invoke<CommitEntry[]>("list_commits", { repo, refname, limit, skip }),
  commitDetail: (repo: string, hash: string) =>
    invoke<CommitDetail>("commit_detail", { repo, hash }),
  getCommitDiff: (
    repo: string,
    hash: string,
    parent: string | null,
    path: string,
    oldPath: string | null,
  ) => invoke<DiffPayload>("get_commit_diff", { repo, hash, parent, path, oldPath }),
};

export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
