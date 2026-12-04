import { api as tauriApi } from "./ipc";
import type {
  BranchInfo,
  CommitDetail,
  CommitEntry,
  DiffPayload,
  FileContent,
  FileEntry,
  FileSearchResult,
  FsEntry,
  GitOutput,
  RepoInfo,
  StatusPayload,
} from "./ipc";

type Api = typeof tauriApi;

const repo: RepoInfo = {
  path: "F:/TraeWork/demo-project",
  name: "demo-project",
  branch: "main",
  detached: false,
  upstream: "origin/main",
  ahead: 2,
  behind: 1,
};

const initialStatus: StatusPayload = {
  branch: "main",
  detached: false,
  upstream: "origin/main",
  ahead: 2,
  behind: 1,
  staged: [
    {
      path: "src/components/Button.tsx",
      origPath: null,
      status: "M",
      staged: true,
      conflict: false,
    },
  ],
  unstaged: [
    { path: "src/App.tsx", origPath: null, status: "M", staged: false, conflict: false },
    { path: "src/styles.css", origPath: null, status: "M", staged: false, conflict: false },
    { path: "package.json", origPath: null, status: "M", staged: false, conflict: false },
  ],
  untracked: [
    { path: "src/utils/format.ts", origPath: null, status: "?", staged: false, conflict: false },
    { path: "docs/todo.md", origPath: null, status: "?", staged: false, conflict: false },
  ],
  conflicts: [],
};

let status: StatusPayload = structuredClone(initialStatus);

const branches: BranchInfo[] = [
  { name: "main", isRemote: false, isCurrent: true, upstream: "origin/main" },
  { name: "feature/login", isRemote: false, isCurrent: false, upstream: null },
  { name: "fix/perf", isRemote: false, isCurrent: false, upstream: "origin/fix/perf" },
  { name: "origin/main", isRemote: true, isCurrent: false, upstream: null },
  { name: "origin/develop", isRemote: true, isCurrent: false, upstream: null },
  { name: "origin/feature/login", isRemote: true, isCurrent: false, upstream: null },
  { name: "origin/fix/perf", isRemote: true, isCurrent: false, upstream: null },
];

const DEFAULTS: Record<string, string> = {
  "src/App.tsx": `import { useState } from "react";
import { Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import Login from "./pages/Login";
import "./styles.css";

export default function App() {
  const [user, setUser] = useState<string | null>(null);

  return (
    <Routes>
      <Route path="/" element={<Home user={user} />} />
      <Route path="/login" element={<Login onLogin={setUser} />} />
    </Routes>
  );
}
`,
};

const MOCK_DIFFS: Record<string, { original: string; modified: string }> = {
  "src/App.tsx": {
    original: DEFAULTS["src/App.tsx"],
    modified: `import { useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Settings from "./pages/Settings";
import "./styles.css";

export default function App() {
  const [user, setUser] = useState<string | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  return (
    <Routes>
      <Route path="/" element={<Home user={user} theme={theme} />} />
      <Route path="/login" element={<Login onLogin={setUser} />} />
      <Route path="/settings" element={<Settings theme={theme} onThemeChange={setTheme} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
`,
  },
  "src/components/Button.tsx": {
    original: `type Props = {
  label: string;
  onClick: () => void;
};

export function Button({ label, onClick }: Props) {
  return (
    <button className="btn" onClick={onClick}>
      {label}
    </button>
  );
}
`,
    modified: `type Props = {
  label: string;
  onClick: () => void;
  variant?: "primary" | "ghost";
  disabled?: boolean;
};

export function Button({ label, onClick, variant = "primary", disabled }: Props) {
  return (
    <button
      className={\`btn btn-\${variant}\`}
      onClick={onClick}
      disabled={disabled}
    >
      {label}
    </button>
  );
}
`,
  },
  "src/pages/Settings.tsx": {
    original: "",
    modified: `type Props = {
  theme: "dark" | "light";
  onThemeChange: (theme: "dark" | "light") => void;
};

export default function Settings({ theme, onThemeChange }: Props) {
  return (
    <section className="settings">
      <h2>外观</h2>
      <label>
        <input
          type="radio"
          checked={theme === "dark"}
          onChange={() => onThemeChange("dark")}
        />
        深色主题
      </label>
      <label>
        <input
          type="radio"
          checked={theme === "light"}
          onChange={() => onThemeChange("light")}
        />
        浅色主题
      </label>
    </section>
  );
}
`,
  },
  "src/pages/Login.tsx": {
    original: "",
    modified: `import { useState } from "react";

export default function Login({ onLogin }: { onLogin: (user: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit() {
    if (!name.trim()) {
      setError("请输入用户名");
      return;
    }
    onLogin(name.trim());
  }

  return (
    <form className="login" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      {error && <p className="error">{error}</p>}
      <button type="submit">登录</button>
    </form>
  );
}
`,
  },
  "src/styles.css": {
    original: `.app {
  display: flex;
  background: #1e1f22;
}
`,
    modified: `.app {
  display: flex;
  background: var(--bg);
  color: var(--text);
  min-height: 100vh;
}
`,
  },
};

const MOCK_FILES: Record<string, string> = {
  "package.json": `{
  "name": "demo-project",
  "private": true,
  "version": "0.3.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "react-router-dom": "^7.1.0"
  },
  "devDependencies": {
    "typescript": "~5.9.0",
    "vite": "^7.0.0"
  }
}
`,
  "README.md": `# demo-project

用于界面预览的示例仓库。

## 开发

\`\`\`bash
npm install
npm run dev
\`\`\`

## 目录结构

- src/          组件与页面
- docs/         设计说明
- public/       静态资源
`,
  "tsconfig.json": `{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noEmit": true
  },
  "include": ["src"]
}
`,
  "vite.config.ts": `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
});
`,
  ".gitignore": `node_modules
dist
*.local
.vite
`,
  ".git/HEAD": "ref: refs/heads/main\n",
  ".git/config": `[core]
\trepositoryformatversion = 0
\tfilemode = false
\tbare = false
[remote "origin"]
\turl = https://example.com/demo-project.git
\tfetch = +refs/heads/*:refs/remotes/origin/*
[branch "main"]
\tremote = origin
\tmerge = refs/heads/main
`,
  "src/App.tsx": DEFAULTS["src/App.tsx"],
  "src/styles.css": MOCK_DIFFS["src/styles.css"].modified,
  "src/components/Button.tsx": MOCK_DIFFS["src/components/Button.tsx"].modified,
  "src/pages/Settings.tsx": MOCK_DIFFS["src/pages/Settings.tsx"].modified,
  "src/pages/Login.tsx": MOCK_DIFFS["src/pages/Login.tsx"].modified,
  "src/pages/Home.tsx": `import { Button } from "../components/Button";

type Props = {
  user: string | null;
  theme: "dark" | "light";
};

export default function Home({ user, theme }: Props) {
  return (
    <main className="home">
      <h1>欢迎{user ? \`，\${user}\` : ""}</h1>
      <p>当前主题：{theme === "dark" ? "深色" : "浅色"}</p>
      <Button label="开始使用" onClick={() => alert("demo")} />
    </main>
  );
}
`,
  "src/utils/format.ts": `export function formatDate(value: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return \`\${value.getFullYear()}-\${pad(value.getMonth() + 1)}-\${pad(value.getDate())}\`;
}
`,
  "docs/todo.md": `# TODO

- [x] 登录页
- [x] 设置页
- [ ] 首页数据看板
- [ ] 单元测试
`,
  "public/logo.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <circle cx="12" cy="12" r="10" fill="#4f8cff" />
  <path d="M8 12l3 3 5-6" stroke="#fff" stroke-width="2" fill="none" />
</svg>
`,
  "node_modules/.package-lock.json": `{ "lockfileVersion": 3, "packages": {} }\n`,
  "node_modules/react/package.json": `{ "name": "react", "version": "19.0.0" }\n`,
};

/** 预览模式下可搜索到的全部文件，直接由文件内容表展开 */
const MOCK_ALL_FILES: FsEntry[] = Object.keys(MOCK_FILES).map((path) => ({
  name: path.split("/").pop() ?? path,
  path,
  isDir: false,
}));

const MOCK_TREE: Record<string, FsEntry[]> = {
  "": [
    { name: ".git", path: ".git", isDir: true },
    { name: "docs", path: "docs", isDir: true },
    { name: "node_modules", path: "node_modules", isDir: true },
    { name: "public", path: "public", isDir: true },
    { name: "src", path: "src", isDir: true },
    { name: ".gitignore", path: ".gitignore", isDir: false },
    { name: "package.json", path: "package.json", isDir: false },
    { name: "README.md", path: "README.md", isDir: false },
    { name: "tsconfig.json", path: "tsconfig.json", isDir: false },
    { name: "vite.config.ts", path: "vite.config.ts", isDir: false },
  ],
  ".git": [
    { name: "refs", path: ".git/refs", isDir: true },
    { name: "config", path: ".git/config", isDir: false },
    { name: "HEAD", path: ".git/HEAD", isDir: false },
    { name: "index", path: ".git/index", isDir: false },
  ],
  ".git/refs": [
    { name: "heads", path: ".git/refs/heads", isDir: true },
    { name: "remotes", path: ".git/refs/remotes", isDir: true },
  ],
  ".git/refs/heads": [{ name: "main", path: ".git/refs/heads/main", isDir: false }],
  ".git/refs/remotes": [
    { name: "origin", path: ".git/refs/remotes/origin", isDir: true },
  ],
  ".git/refs/remotes/origin": [
    { name: "main", path: ".git/refs/remotes/origin/main", isDir: false },
  ],
  docs: [{ name: "todo.md", path: "docs/todo.md", isDir: false }],
  node_modules: [
    { name: "react", path: "node_modules/react", isDir: true },
    { name: ".package-lock.json", path: "node_modules/.package-lock.json", isDir: false },
  ],
  "node_modules/react": [
    { name: "package.json", path: "node_modules/react/package.json", isDir: false },
  ],
  public: [{ name: "logo.svg", path: "public/logo.svg", isDir: false }],
  src: [
    { name: "components", path: "src/components", isDir: true },
    { name: "pages", path: "src/pages", isDir: true },
    { name: "utils", path: "src/utils", isDir: true },
    { name: "App.tsx", path: "src/App.tsx", isDir: false },
    { name: "styles.css", path: "src/styles.css", isDir: false },
  ],
  "src/components": [
    { name: "Button.tsx", path: "src/components/Button.tsx", isDir: false },
  ],
  "src/pages": [
    { name: "Home.tsx", path: "src/pages/Home.tsx", isDir: false },
    { name: "Login.tsx", path: "src/pages/Login.tsx", isDir: false },
    { name: "Settings.tsx", path: "src/pages/Settings.tsx", isDir: false },
  ],
  "src/utils": [{ name: "format.ts", path: "src/utils/format.ts", isDir: false }],
};

function findFile(path: string): FileEntry | undefined {
  return [...status.staged, ...status.unstaged, ...status.untracked].find((f) => f.path === path);
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

const delay = () => new Promise((resolve) => setTimeout(resolve, 120));

const DAY = 86_400;
const now = Math.floor(Date.now() / 1000);

const MOCK_COMMITS: CommitEntry[] = [
  {
    hash: "8c1d9f2e4b6a8c0d1e3f5a7b9c2d4e6f8a0b1c3d",
    parents: ["6e2a4b1c3d5e7f9a0b2c4d6e8f0a1b3c5d7e9f13", "9f3b5d7a1c3e5f7b9d1a3c5e7f9b2d4a6c8e0f21"],
    author: "张三",
    email: "zhangsan@example.com",
    time: now - 3600,
    subject: "merge: 合并登录功能到 main",
    refs: ["main", "origin/main"],
  },
  {
    hash: "6e2a4b1c3d5e7f9a0b2c4d6e8f0a1b3c5d7e9f13",
    parents: ["5b4e6c8a0d2f4b6a8c0e2f4a6c8e0a2c4e6a8f05"],
    author: "张三",
    email: "zhangsan@example.com",
    time: now - 7200,
    subject: "feat: 新增设置页与主题切换",
    refs: [],
  },
  {
    hash: "5b4e6c8a0d2f4b6a8c0e2f4a6c8e0a2c4e6a8f05",
    parents: ["c2d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d09"],
    author: "李四",
    email: "lisi@example.com",
    time: now - 2 * DAY,
    subject: "fix: 修复深色模式下对比度不足",
    refs: [],
  },
  {
    hash: "9f3b5d7a1c3e5f7b9d1a3c5e7f9b2d4a6c8e0f21",
    parents: ["c2d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d09"],
    author: "王五",
    email: "wangwu@example.com",
    time: now - 3 * DAY,
    subject: "feat: 登录页支持表单校验",
    refs: ["feature/login"],
  },
  {
    hash: "c2d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d09",
    parents: ["1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0c"],
    author: "张三",
    email: "zhangsan@example.com",
    time: now - 5 * DAY,
    subject: "feat: 完成首页整体布局",
    refs: [],
  },
  {
    hash: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0c",
    parents: [],
    author: "张三",
    email: "zhangsan@example.com",
    time: now - 9 * DAY,
    subject: "chore: 初始化项目脚手架",
    refs: ["v0.1.0"],
  },
];

const COMMIT_FILES: Record<string, { status: string; path: string; oldPath: string | null }[]> = {
  "8c1d9f2e4b6a8c0d1e3f5a7b9c2d4e6f8a0b1c3d": [
    { status: "A", path: "src/pages/Login.tsx", oldPath: null },
    { status: "M", path: "src/App.tsx", oldPath: null },
  ],
  "6e2a4b1c3d5e7f9a0b2c4d6e8f0a1b3c5d7e9f13": [
    { status: "A", path: "src/pages/Settings.tsx", oldPath: null },
    { status: "M", path: "src/App.tsx", oldPath: null },
  ],
  "5b4e6c8a0d2f4b6a8c0e2f4a6c8e0a2c4e6a8f05": [
    { status: "M", path: "src/styles.css", oldPath: null },
  ],
  "9f3b5d7a1c3e5f7b9d1a3c5e7f9b2d4a6c8e0f21": [
    { status: "A", path: "src/pages/Login.tsx", oldPath: null },
  ],
  "c2d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d09": [
    { status: "M", path: "src/App.tsx", oldPath: null },
    { status: "A", path: "src/components/Button.tsx", oldPath: null },
  ],
  "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0c": [
    { status: "A", path: "package.json", oldPath: null },
    { status: "A", path: "src/App.tsx", oldPath: null },
    { status: "A", path: "src/components/Button.tsx", oldPath: null },
    { status: "A", path: "README.md", oldPath: null },
  ],
};

const COMMIT_BODIES: Record<string, string> = {
  "8c1d9f2e4b6a8c0d1e3f5a7b9c2d4e6f8a0b1c3d":
    "将 feature/login 合入 main，包含登录页与表单校验。\n\nSigned-off-by: 张三 <zhangsan@example.com>",
  "6e2a4b1c3d5e7f9a0b2c4d6e8f0a1b3c5d7e9f13":
    "新增设置页，支持深色/浅色主题切换并持久化。",
  "c2d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d09":
    "首页三栏布局，抽取通用 Button 组件。",
};

function buildCommitDiff(hash: string, path: string, parent: string | null): DiffPayload {
  const pair = MOCK_DIFFS[path];
  const subject = MOCK_COMMITS.find((c) => c.hash === hash)?.subject ?? "变更";
  const original = pair?.original ?? (parent ? `// ${path} 的历史版本\n` : "");
  const modified = pair?.modified ?? `// ${subject}\n// ${path}\n`;
  return {
    path,
    original,
    modified,
    binary: false,
    truncated: false,
    staged: false,
  };
}

export const mockApi: Api = {
  openRepo: async (path) => {
    await delay();
    const target = typeof path === "string" && path.trim() ? path : repo.path;
    const next = clone(repo);
    next.path = target;
    next.name = target.split(/[\\/]/).pop() || target;
    return next;
  },

  getStatus: async () => {
    await delay();
    return clone(status);
  },

  getDiff: async (_repo, path, staged) => {
    await delay();
    const entry = findFile(path);
    const pair = MOCK_DIFFS[path];
    const payload: DiffPayload = {
      path,
      original: pair?.original ?? (entry && entry.status !== "?" ? "// 旧版本内容\n" : ""),
      modified: pair?.modified ?? "// 新版本内容\n",
      binary: false,
      truncated: false,
      staged,
    };
    return payload;
  },

  stage: async (_repo, paths) => {
    await delay();
    for (const path of paths) {
      const unstagedIndex = status.unstaged.findIndex((f) => f.path === path);
      if (unstagedIndex >= 0) {
        const [file] = status.unstaged.splice(unstagedIndex, 1);
        status.staged.push({ ...file, staged: true });
      }
      const untrackedIndex = status.untracked.findIndex((f) => f.path === path);
      if (untrackedIndex >= 0) {
        const [file] = status.untracked.splice(untrackedIndex, 1);
        status.staged.push({ ...file, staged: true, status: "A" });
      }
    }
    status.staged.sort((a, b) => a.path.localeCompare(b.path));
  },

  unstage: async (_repo, paths) => {
    await delay();
    for (const path of paths) {
      const index = status.staged.findIndex((f) => f.path === path);
      if (index >= 0) {
        const [file] = status.staged.splice(index, 1);
        if (file.status === "A") {
          status.untracked.push({ ...file, staged: false, status: "?" });
        } else {
          status.unstaged.push({ ...file, staged: false });
        }
      }
    }
    status.unstaged.sort((a, b) => a.path.localeCompare(b.path));
  },

  stageAll: async () => {
    await delay();
    for (const file of [...status.unstaged]) {
      status.staged.push({ ...file, staged: true });
    }
    for (const file of [...status.untracked]) {
      status.staged.push({ ...file, staged: true, status: "A" });
    }
    status.unstaged = [];
    status.untracked = [];
    status.staged.sort((a, b) => a.path.localeCompare(b.path));
  },

  unstageAll: async () => {
    await delay();
    for (const file of [...status.staged]) {
      if (file.status === "A") {
        status.untracked.push({ ...file, staged: false, status: "?" });
      } else {
        status.unstaged.push({ ...file, staged: false });
      }
    }
    status.staged = [];
    status.unstaged.sort((a, b) => a.path.localeCompare(b.path));
  },

  commit: async (_repo, _message, _amend) => {
    await delay();
    status.staged = [];
    status.ahead += 1;
    return "3f9a1c7";
  },

  listBranches: async () => {
    await delay();
    return clone(branches);
  },

  checkoutBranch: async (_repo, branch) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    status.branch = branch;
    return branch;
  },

  fetch: async () => {
    await delay();
    const out: GitOutput = { success: true, code: 0, stdout: "", stderr: "" };
    return out;
  },

  pull: async () => {
    await delay();
    return { success: true, code: 0, stdout: "Already up to date.", stderr: "" };
  },

  push: async () => {
    await delay();
    return {
      success: true,
      code: 0,
      stdout: "To https://example.com/demo-project.git\n   a1b2c3d..3f9a1c7  main -> main",
      stderr: "",
    };
  },

  pullBranch: async (_repo, branch) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return {
      success: true,
      code: 0,
      stdout: "",
      stderr: `From https://example.com/demo-project.git\n * branch ${branch} -> FETCH_HEAD`,
    };
  },

  pushBranch: async (_repo, branch) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (branches.some((b) => b.isRemote && b.name === branch)) {
      throw new Error("远程分支不能直接推送，请选择对应的本地分支");
    }
    return {
      success: true,
      code: 0,
      stdout: `To https://example.com/demo-project.git\n   3f9a1c7..8c1d9f2  ${branch} -> ${branch}`,
      stderr: "",
    };
  },

  mergeBranch: async (_repo, branch) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    if (branch === status.branch) {
      throw new Error("不能将当前分支合并到自身");
    }
    return {
      success: true,
      code: 0,
      stdout: `Merge made by the 'ort' strategy.\n ${branch} -> ${status.branch}`,
      stderr: "",
    };
  },

  deleteBranch: async (_repo, branch, remotes, _force) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (branch === status.branch) {
      throw new Error("不能删除当前检出的分支");
    }
    const index = branches.findIndex((item) => !item.isRemote && item.name === branch);
    if (index < 0) {
      throw new Error(`未找到本地分支 ${branch}`);
    }
    branches.splice(index, 1);
    for (const remote of remotes) {
      const ref = `${remote}/${branch}`;
      const remoteIndex = branches.findIndex((item) => item.isRemote && item.name === ref);
      if (remoteIndex >= 0) branches.splice(remoteIndex, 1);
    }
    return {
      success: true,
      code: 0,
      stdout: `Deleted branch ${branch} (was 3f9a1c7).\n`,
      stderr: "",
    };
  },

  listDir: async (_repo, dir) => {
    await delay();
    const key = (dir ?? "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const entries = MOCK_TREE[key];
    if (!entries) throw new Error(`无法访问路径 ${dir ?? "仓库根目录"}`);
    return clone(entries);
  },

  readFile: async (_repo, path) => {
    await delay();
    const normalized = path.replace(/\\/g, "/");
    const ext = normalized.split(".").pop()?.toLowerCase() ?? "";
    const binary =
      [".git/index"].includes(normalized) ||
      ["png", "jpg", "jpeg", "gif", "ico", "zip", "exe", "pdf", "woff", "woff2", "ttf"].includes(
        ext,
      );
    const known = MOCK_FILES[normalized];
    if (known === undefined) {
      if (binary) {
        return {
          path: normalized,
          content: "",
          binary: true,
          truncated: false,
          size: 4096,
        } satisfies FileContent;
      }
      throw new Error(`无法访问路径 ${path}`);
    }
    return {
      path: normalized,
      content: known,
      binary: false,
      truncated: false,
      size: new TextEncoder().encode(known).length,
    } satisfies FileContent;
  },

  searchFiles: async (_repo, keyword): Promise<FileSearchResult> => {
    await delay();
    const needle = keyword.trim().toLowerCase();
    if (!needle) return { entries: [], total: 0, truncated: false };
    const matched = MOCK_ALL_FILES.filter((entry) => entry.name.toLowerCase().includes(needle));
    return { entries: clone(matched), total: matched.length, truncated: false };
  },

  listCommits: async (_repo, refname, limit, skip) => {
    await delay();
    const refTips: Record<string, string> = {
      HEAD: MOCK_COMMITS[0].hash,
      main: MOCK_COMMITS[0].hash,
      "feature/login": "9f3b5d7a1c3e5f7b9d1a3c5e7f9b2d4a6c8e0f21",
      "origin/main": MOCK_COMMITS[0].hash,
      "origin/develop": MOCK_COMMITS[0].hash,
    };
    const tip = refname ? refTips[refname] : undefined;
    let list = MOCK_COMMITS;
    if (tip) {
      const byHash = new Map(MOCK_COMMITS.map((c) => [c.hash, c]));
      const seen = new Set<string>();
      const picked: CommitEntry[] = [];
      const stack = [tip];
      while (stack.length > 0) {
        const hash = stack.pop() as string;
        if (seen.has(hash)) continue;
        seen.add(hash);
        const commit = byHash.get(hash);
        if (!commit) continue;
        picked.push(commit);
        stack.push(...commit.parents);
      }
      picked.sort((a, b) => b.time - a.time);
      list = picked;
    }
    return clone(list.slice(skip, skip + limit));
  },

  commitDetail: async (_repo, hash) => {
    await delay();
    const entry = MOCK_COMMITS.find((c) => c.hash === hash);
    if (!entry) throw new Error(`未找到提交 ${hash}`);
    const detail: CommitDetail = {
      ...clone(entry),
      body: COMMIT_BODIES[hash] ?? "",
      files: clone(COMMIT_FILES[hash] ?? []),
    };
    return detail;
  },

  getCommitDiff: async (_repo, hash, parent, path) => {
    await delay();
    return buildCommitDiff(hash, path, parent);
  },
};
