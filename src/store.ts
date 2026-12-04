import { create } from "zustand";
import { api } from "./lib/api";
import { pickRepoDirectory } from "./lib/dialog";
import {
  errorText,
  type BranchInfo,
  type CommitDetail,
  type CommitEntry,
  type CommitFile,
  type DiffPayload,
  type RepoInfo,
  type StatusPayload,
} from "./lib/ipc";
import { applyTheme, loadSettings, saveSettings, type Theme } from "./lib/theme";

export type View = "changes" | "log" | "files";

const REPOS_KEY = "git-desktop:repos";
const LEGACY_RECENT_KEY = "git-desktop:recent";
const REPO_STATE_KEY = "git-desktop:repo-state";
const REPO_LIMIT = 20;
const COMMIT_PAGE = 100;
/** 搜索历史时每页条数，与 Rust list_commits 的 limit 上限保持一致 */
const SEARCH_COMMIT_PAGE = 500;
/** 自动搜索历史时的加载上限，避免超大仓库一次性拉取过多提交 */
export const SEARCH_COMMIT_LIMIT = 20000;

/** 提交加载序号，切分支或重复重置时丢弃过期响应 */
let commitLoadSeq = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 从 git 输出中提取最适合提示给用户的一行错误 */
function firstGitErrorLine(detail: string): string {
  const lines = detail.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.find((line) => /CONFLICT|error:|fatal:/i.test(line)) ?? lines[0] ?? "";
}

/** 读取仓库列表，兼容旧版“最近打开”存储键 */
function loadRepos(): string[] {
  for (const key of [REPOS_KEY, LEGACY_RECENT_KEY]) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const list = JSON.parse(raw) as unknown;
      if (Array.isArray(list)) {
        return list.filter((item): item is string => typeof item === "string");
      }
    } catch {
      // 本地数据损坏时忽略，回退到空列表
    }
  }
  return [];
}

/** 将仓库置顶写入列表，返回新列表 */
function saveRepos(path: string, current: string[]): string[] {
  const next = [path, ...current.filter((p) => p !== path)].slice(0, REPO_LIMIT);
  localStorage.setItem(REPOS_KEY, JSON.stringify(next));
  return next;
}

function removeRepoPath(path: string, current: string[]): string[] {
  const next = current.filter((p) => p !== path);
  localStorage.setItem(REPOS_KEY, JSON.stringify(next));
  return next;
}

interface RepoViewState {
  view: View;
  commitRef: string;
}

function loadRepoStates(): Record<string, RepoViewState> {
  try {
    const raw = localStorage.getItem(REPO_STATE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, RepoViewState>) : {};
    return map && typeof map === "object" ? map : {};
  } catch {
    return {};
  }
}

/** 记住某个仓库最后停留的页签与日志分支筛选 */
function saveRepoState(path: string, state: RepoViewState): void {
  const states = loadRepoStates();
  states[path] = state;
  localStorage.setItem(REPO_STATE_KEY, JSON.stringify(states));
}

export interface SelectedFile {
  path: string;
  staged: boolean;
}

interface AppState {
  repo: RepoInfo | null;
  status: StatusPayload | null;
  branches: BranchInfo[];
  selectedFile: SelectedFile | null;
  diff: DiffPayload | null;
  diffLoading: boolean;
  checked: Set<string>;
  output: string[];
  busy: string | null;
  busyText: string | null;
  error: string | null;
  repos: string[];
  repoMenuOpen: boolean;

  settings: { theme: Theme };
  settingsOpen: boolean;
  view: View;

  commits: CommitEntry[];
  commitsLoading: boolean;
  commitsLoadingAll: boolean;
  commitsDone: boolean;
  commitRef: string;
  selectedCommit: string | null;
  commitDetail: CommitDetail | null;
  commitDetailLoading: boolean;
  commitFile: CommitFile | null;
  commitDiff: DiffPayload | null;
  commitDiffLoading: boolean;

  init: () => void;
  openRepo: (path: string) => Promise<void>;
  addRepo: () => Promise<void>;
  switchRepo: (path: string) => Promise<void>;
  removeRepo: (path: string) => void;
  setRepoMenuOpen: (open: boolean) => void;
  closeRepo: () => void;
  refresh: () => Promise<void>;
  loadBranches: () => Promise<void>;
  selectFile: (path: string, staged: boolean) => Promise<void>;
  toggleChecked: (path: string) => void;
  setGroupChecked: (paths: string[], checked: boolean) => void;
  stagePath: (path: string, staged: boolean) => Promise<void>;
  stagePaths: (paths: string[]) => Promise<void>;
  unstageAll: () => Promise<void>;
  commit: (message: string, amend: boolean) => Promise<boolean>;
  switchBranch: (name: string) => Promise<void>;
  runRemote: (action: "fetch" | "pull" | "push") => Promise<void>;
  runBranchOp: (action: "pull" | "push" | "merge", branch: string) => Promise<void>;
  deleteBranch: (branch: string, remotes: string[], force: boolean) => Promise<void>;
  appendOutput: (text: string) => void;
  setError: (message: string | null) => void;

  setTheme: (theme: Theme) => void;
  setSettingsOpen: (open: boolean) => void;
  setView: (view: View) => void;
  setCommitRef: (refname: string) => void;
  loadCommits: (reset: boolean, pageSize?: number) => Promise<void>;
  loadMoreCommits: () => Promise<void>;
  loadAllCommits: (until?: number) => Promise<void>;
  selectCommit: (hash: string) => Promise<void>;
  selectCommitFile: (file: CommitFile) => Promise<void>;
}

export const useApp = create<AppState>()((set, get) => ({
  repo: null,
  status: null,
  branches: [],
  selectedFile: null,
  diff: null,
  diffLoading: false,
  checked: new Set(),
  output: [],
  busy: null,
  busyText: null,
  error: null,
  repos: [],
  repoMenuOpen: false,

  settings: loadSettings(),
  settingsOpen: false,
  view: "changes",

  commits: [],
  commitsLoading: false,
  commitsLoadingAll: false,
  commitsDone: false,
  commitRef: "HEAD",
  selectedCommit: null,
  commitDetail: null,
  commitDetailLoading: false,
  commitFile: null,
  commitDiff: null,
  commitDiffLoading: false,

  init: () => set({ repos: loadRepos() }),

  appendOutput: (text) => {
    const stamp = new Date().toLocaleTimeString("zh-CN", { hour12: false });
    set((s) => ({ output: [...s.output.slice(-299), `[${stamp}] ${text}`] }));
  },

  setError: (message) => set({ error: message }),

  setTheme: (theme) => {
    applyTheme(theme);
    saveSettings({ theme });
    set({ settings: { theme } });
  },

  setSettingsOpen: (open) => set({ settingsOpen: open }),

  setView: (view) => {
    const repo = get().repo;
    set({ view });
    if (repo) {
      saveRepoState(repo.path, { view, commitRef: get().commitRef });
    }
    if (view === "log" && repo && get().commits.length === 0 && !get().commitsLoading) {
      void get().loadCommits(true);
    }
  },

  openRepo: async (path) => {
    const label = path.split(/[\\/]/).pop() || path;
    set({ busy: "open", busyText: `正在打开 ${label}…`, error: null });
    try {
      const repo = await api.openRepo(path);
      const saved = loadRepoStates()[repo.path];
      const savedView = saved?.view;
      const nextView: View =
        savedView === "log" || savedView === "files" ? savedView : "changes";
      const savedRef = saved?.commitRef ?? "HEAD";
      set({
        repo,
        status: null,
        selectedFile: null,
        diff: null,
        checked: new Set(),
        output: [],
        commits: [],
        commitsLoading: false,
        commitsLoadingAll: false,
        commitsDone: false,
        selectedCommit: null,
        commitDetail: null,
        commitFile: null,
        commitDiff: null,
        view: nextView,
        commitRef: savedRef,
        repos: saveRepos(repo.path, get().repos),
        repoMenuOpen: false,
      });
      get().appendOutput(`已打开仓库：${repo.path}`);
      await get().refresh();
      await get().loadBranches();
      // 记忆的分支可能已被删除，回退到当前分支
      if (
        savedRef !== "HEAD" &&
        savedRef !== "ALL" &&
        !get().branches.some((b) => b.name === savedRef)
      ) {
        set({ commitRef: "HEAD" });
      }
      if (nextView === "log") {
        await get().loadCommits(true);
      }
    } catch (e) {
      set({ error: errorText(e) });
    } finally {
      set({ busy: null, busyText: null });
    }
  },

  addRepo: async () => {
    set({ repoMenuOpen: false });
    const path = await pickRepoDirectory();
    if (path) await get().openRepo(path);
  },

  switchRepo: async (path) => {
    if (get().repo?.path === path) {
      set({ repoMenuOpen: false });
      return;
    }
    await get().openRepo(path);
  },

  removeRepo: (path) => {
    const repos = removeRepoPath(path, get().repos);
    if (get().repo?.path === path) {
      get().closeRepo();
    }
    set({ repos });
  },

  setRepoMenuOpen: (open) => set({ repoMenuOpen: open }),

  closeRepo: () =>
    set({
      repo: null,
      status: null,
      branches: [],
      selectedFile: null,
      diff: null,
      checked: new Set(),
      error: null,
      commits: [],
      commitsLoading: false,
      commitsLoadingAll: false,
      commitsDone: false,
      selectedCommit: null,
      commitDetail: null,
      commitFile: null,
      commitDiff: null,
      repoMenuOpen: false,
    }),

  refresh: async () => {
    const repo = get().repo;
    if (!repo) return;
    try {
      const status = await api.getStatus(repo.path);
      if (get().repo?.path !== repo.path) return;
      set({ status });
      const selected = get().selectedFile;
      if (selected) {
        const all = [
          ...status.staged,
          ...status.unstaged,
          ...status.untracked,
          ...status.conflicts,
        ];
        if (all.some((f) => f.path === selected.path)) {
          await get().selectFile(selected.path, selected.staged);
        } else {
          set({ selectedFile: null, diff: null });
        }
      } else {
        const first =
          status.unstaged[0] ?? status.staged[0] ?? status.untracked[0] ?? status.conflicts[0];
        if (first) {
          await get().selectFile(first.path, first.staged);
        }
      }
    } catch (e) {
      set({ error: errorText(e) });
    }
  },

  loadBranches: async () => {
    const repo = get().repo;
    if (!repo) return;
    try {
      const branches = await api.listBranches(repo.path);
      if (get().repo?.path !== repo.path) return;
      set({ branches });
    } catch (e) {
      get().appendOutput(`读取分支失败：${errorText(e)}`);
    }
  },

  selectFile: async (path, staged) => {
    const repo = get().repo;
    if (!repo) return;
    set({ selectedFile: { path, staged }, diffLoading: true });
    try {
      const diff = await api.getDiff(repo.path, path, staged);
      if (get().repo?.path !== repo.path) return;
      set({ diff, diffLoading: false });
    } catch (e) {
      set({ diff: null, diffLoading: false, error: errorText(e) });
    }
  },

  toggleChecked: (path) =>
    set((s) => {
      const next = new Set(s.checked);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return { checked: next };
    }),

  setGroupChecked: (paths, checked) =>
    set((s) => {
      const next = new Set(s.checked);
      for (const path of paths) {
        if (checked) next.add(path);
        else next.delete(path);
      }
      return { checked: next };
    }),

  stagePath: async (path, staged) => {
    const repo = get().repo;
    if (!repo) return;
    try {
      if (staged) await api.unstage(repo.path, [path]);
      else await api.stage(repo.path, [path]);
      set((s) => {
        const next = new Set(s.checked);
        if (!staged) next.delete(path);
        return { checked: next, selectedFile: null, diff: null };
      });
      await get().refresh();
    } catch (e) {
      set({ error: errorText(e) });
    }
  },

  stagePaths: async (paths) => {
    const repo = get().repo;
    if (!repo || paths.length === 0) return;
    try {
      await api.stage(repo.path, paths);
      set((s) => {
        const next = new Set(s.checked);
        for (const path of paths) next.delete(path);
        return { checked: next, selectedFile: null, diff: null };
      });
      await get().refresh();
    } catch (e) {
      set({ error: errorText(e) });
    }
  },

  unstageAll: async () => {
    const repo = get().repo;
    if (!repo) return;
    try {
      await api.unstageAll(repo.path);
      set({ selectedFile: null, diff: null });
      await get().refresh();
    } catch (e) {
      set({ error: errorText(e) });
    }
  },

  commit: async (message, amend) => {
    const repo = get().repo;
    if (!repo) return false;
    set({ busy: "commit", busyText: "正在提交…", error: null });
    try {
      const checked = [...get().checked];
      if (checked.length > 0) {
        await api.stage(repo.path, checked);
      }
      const sha = await api.commit(repo.path, message, amend);
      get().appendOutput(`提交成功 ${sha}：${message.split("\n")[0]}`);
      set({
        checked: new Set(),
        selectedFile: null,
        diff: null,
        commits: [],
        commitsLoadingAll: false,
        commitsDone: false,
      });
      await get().refresh();
      if (get().view === "log") {
        await get().loadCommits(true);
      }
      return true;
    } catch (e) {
      set({ error: errorText(e) });
      get().appendOutput(`提交失败：${errorText(e)}`);
      return false;
    } finally {
      set({ busy: null, busyText: null });
    }
  },

  switchBranch: async (name) => {
    const repo = get().repo;
    if (!repo) return;
    set({ busy: "switch", busyText: `正在切换到 ${name}…`, error: null });
    try {
      const actual = await api.checkoutBranch(repo.path, name);
      get().appendOutput(`已切换到分支 ${actual}`);
      set({
        selectedFile: null,
        diff: null,
        checked: new Set(),
        commits: [],
        commitsDone: false,
        selectedCommit: null,
        commitDetail: null,
        commitFile: null,
        commitDiff: null,
      });
      await get().refresh();
      await get().loadBranches();
      if (get().view === "log") {
        await get().loadCommits(true);
      }
    } catch (e) {
      set({ error: errorText(e) });
    } finally {
      set({ busy: null, busyText: null });
    }
  },

  runRemote: async (action) => {
    const repo = get().repo;
    if (!repo) return;
    const labels = {
      fetch: "正在获取远端更新…",
      pull: "正在拉取远端更新…",
      push: "正在推送…",
    } as const;
    set({ busy: action, busyText: labels[action], error: null });
    try {
      const out =
        action === "fetch"
          ? await api.fetch(repo.path)
          : action === "pull"
            ? await api.pull(repo.path)
            : await api.push(repo.path);
      const detail = [out.stdout.trim(), out.stderr.trim()].filter(Boolean).join("\n");
      get().appendOutput(`${action} 完成${detail ? `\n${detail}` : ""}`);
      await get().refresh();
      await get().loadBranches();
      if (get().view === "log") {
        await get().loadCommits(true);
      }
    } catch (e) {
      set({ error: errorText(e) });
      get().appendOutput(`${action} 失败：${errorText(e)}`);
    } finally {
      set({ busy: null, busyText: null });
    }
  },

  runBranchOp: async (action, branch) => {
    const repo = get().repo;
    if (!repo) return;
    const current = get().status?.branch ?? "当前分支";
    const labels = {
      pull: `正在拉取 ${branch}…`,
      push: `正在推送 ${branch}…`,
      merge: `正在合并 ${branch} 到 ${current}…`,
    } as const;
    const names = { pull: "拉取", push: "推送", merge: "合并" } as const;
    set({ busy: `branch-${action}`, busyText: labels[action], error: null });
    try {
      const out =
        action === "pull"
          ? await api.pullBranch(repo.path, branch)
          : action === "push"
            ? await api.pushBranch(repo.path, branch)
            : await api.mergeBranch(repo.path, branch);
      const detail = [out.stdout.trim(), out.stderr.trim()].filter(Boolean).join("\n");
      get().appendOutput(`${names[action]} ${branch}${detail ? `\n${detail}` : ""}`);
      if (!out.success) {
        const firstLine = firstGitErrorLine(detail);
        set({
          error: `${names[action]} ${branch} 未成功完成${firstLine ? `：${firstLine}` : ""}`,
        });
      }
      await get().refresh();
      await get().loadBranches();
      if (get().view === "log") {
        await get().loadCommits(true);
      }
    } catch (e) {
      set({ error: errorText(e) });
      get().appendOutput(`${names[action]} ${branch} 失败：${errorText(e)}`);
    } finally {
      set({ busy: null, busyText: null });
    }
  },

  deleteBranch: async (branch, remotes, force) => {
    const repo = get().repo;
    if (!repo) return;
    set({
      busy: "delete-branch",
      busyText: `正在${force ? "强制" : ""}删除分支 ${branch}…`,
      error: null,
    });
    try {
      const out = await api.deleteBranch(repo.path, branch, remotes, force);
      const detail = [out.stdout.trim(), out.stderr.trim()].filter(Boolean).join("\n");
      get().appendOutput(`删除分支 ${branch}${detail ? `\n${detail}` : ""}`);
      if (!out.success) {
        const line = firstGitErrorLine(detail);
        const hint =
          !force && /not fully merged/i.test(detail)
            ? "；如确认不再需要，请在删除弹窗勾选“强制删除”后重试"
            : "";
        set({ error: `删除分支 ${branch} 未成功完成${line ? `：${line}` : ""}${hint}` });
      }
      await get().refresh();
      await get().loadBranches();
      if (get().repo?.path !== repo.path) return;

      // 被删除的分支若正作为日志筛选条件，回退到当前分支
      const ref = get().commitRef;
      if (ref !== "HEAD" && ref !== "ALL" && !get().branches.some((b) => b.name === ref)) {
        set({
          commitRef: "HEAD",
          commits: [],
          commitsDone: false,
          selectedCommit: null,
          commitDetail: null,
          commitFile: null,
          commitDiff: null,
        });
        saveRepoState(repo.path, { view: get().view, commitRef: "HEAD" });
      }
      if (get().view === "log") {
        await get().loadCommits(true);
      }
    } catch (e) {
      set({ error: errorText(e) });
      get().appendOutput(`删除分支 ${branch} 失败：${errorText(e)}`);
    } finally {
      set({ busy: null, busyText: null });
    }
  },

  setCommitRef: (refname) => {
    if (get().commitRef === refname) return;
    set({ commitRef: refname });
    const repo = get().repo;
    if (repo) {
      saveRepoState(repo.path, { view: "log", commitRef: refname });
    }
    void get().loadCommits(true);
  },

  loadCommits: async (reset, pageSize) => {
    const repo = get().repo;
    if (!repo) return;
    if (!reset && get().commitsLoading) return;
    const size = pageSize ?? COMMIT_PAGE;
    const skip = reset ? 0 : get().commits.length;
    const seq = ++commitLoadSeq;
    set({
      commitsLoading: true,
      ...(reset
        ? {
            commits: [],
            commitsDone: false,
            selectedCommit: null,
            commitDetail: null,
            commitFile: null,
            commitDiff: null,
          }
        : {}),
    });
    try {
      const ref = get().commitRef === "ALL" ? null : get().commitRef;
      const page = await api.listCommits(repo.path, ref, size, skip);
      if (seq !== commitLoadSeq || get().repo?.path !== repo.path) return;
      set((s) => ({
        commits: reset ? page : [...s.commits, ...page],
        commitsLoading: false,
        commitsDone: page.length < size,
      }));
      if (reset && page.length > 0) {
        await get().selectCommit(page[0].hash);
      }
    } catch (e) {
      if (seq !== commitLoadSeq || get().repo?.path !== repo.path) return;
      set({ commitsLoading: false, error: errorText(e) });
    }
  },

  loadMoreCommits: async () => {
    if (get().commitsLoading || get().commitsDone) return;
    await get().loadCommits(false);
  },

  /** 持续分页加载更早提交，供筛选时搜索完整历史；默认最多 20000 条 */
  loadAllCommits: async (until) => {
    const repo = get().repo;
    if (!repo || get().commitsLoadingAll) return;
    const limit = until ?? SEARCH_COMMIT_LIMIT;
    if (get().commitsDone || get().commits.length >= limit) return;
    const ref = get().commitRef;
    set({ commitsLoadingAll: true });
    try {
      // 初始页可能仍在请求中，先等它结束再继续追加，避免请求互相打断
      let waited = 0;
      while (get().commitsLoading && waited < 15000) {
        await sleep(120);
        waited += 120;
      }
      while (!get().commitsDone && get().commits.length < limit) {
        if (get().repo?.path !== repo.path || get().commitRef !== ref) break;
        const before = get().commits.length;
        await get().loadCommits(false, SEARCH_COMMIT_PAGE);
        if (get().repo?.path !== repo.path || get().commitRef !== ref) break;
        if (get().commits.length === before) break;
      }
    } finally {
      set({ commitsLoadingAll: false });
    }
  },

  selectCommit: async (hash) => {
    const repo = get().repo;
    if (!repo) return;
    set({
      selectedCommit: hash,
      commitDetailLoading: true,
      commitDetail: null,
      commitFile: null,
      commitDiff: null,
    });
    try {
      const detail = await api.commitDetail(repo.path, hash);
      if (get().repo?.path !== repo.path || get().selectedCommit !== hash) return;
      set({ commitDetail: detail, commitDetailLoading: false });
      const first = detail.files[0];
      if (first) {
        await get().selectCommitFile(first);
      }
    } catch (e) {
      set({ commitDetailLoading: false, error: errorText(e) });
    }
  },

  selectCommitFile: async (file) => {
    const repo = get().repo;
    const detail = get().commitDetail;
    if (!repo || !detail) return;
    set({ commitFile: file, commitDiffLoading: true, commitDiff: null });
    try {
      const diff = await api.getCommitDiff(
        repo.path,
        detail.hash,
        detail.parents[0] ?? null,
        file.path,
        file.oldPath,
      );
      if (get().repo?.path !== repo.path || get().commitFile !== file) return;
      set({ commitDiff: diff, commitDiffLoading: false });
    } catch (e) {
      if (get().repo?.path !== repo.path) return;
      set({ commitDiffLoading: false, error: errorText(e) });
    }
  },
}));
