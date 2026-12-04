import { useEffect, useRef } from "react";
import { useApp } from "../store";

function basename(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() || path;
}

export function TopBar() {
  const {
    repo,
    status,
    branches,
    busy,
    switchBranch,
    runRemote,
    refresh,
    closeRepo,
    setSettingsOpen,
    repos,
    repoMenuOpen,
    setRepoMenuOpen,
    addRepo,
    switchRepo,
    removeRepo,
  } = useApp();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!repoMenuOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setRepoMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRepoMenuOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [repoMenuOpen, setRepoMenuOpen]);

  if (!repo || !status) return null;

  const disabled = busy !== null;
  const locals = branches.filter((b) => !b.isRemote);
  const remotes = branches.filter((b) => b.isRemote);

  return (
    <header className="topbar">
      <div className="repo-switcher" ref={menuRef}>
        <button
          className={`repo-button${repoMenuOpen ? " open" : ""}`}
          title="切换仓库"
          onClick={() => setRepoMenuOpen(!repoMenuOpen)}
          disabled={disabled}
        >
          <span className="repo-name">{repo.name}</span>
          <span className="muted small repo-path">{repo.path}</span>
          <span className="repo-caret">{"\u25be"}</span>
        </button>
        {repoMenuOpen && (
          <div className="repo-menu">
            <div className="repo-menu-title">仓库</div>
            {repos.map((p) => (
              <div
                key={p}
                className={`repo-menu-item${p === repo.path ? " active" : ""}`}
                title={p}
                onClick={() => void switchRepo(p)}
              >
                <span className="repo-menu-check">{p === repo.path ? "\u2713" : ""}</span>
                <span className="repo-menu-name">{basename(p)}</span>
                <span className="repo-menu-path">{p}</span>
                <button
                  className="repo-menu-remove"
                  title="从仓库列表移除"
                  onClick={(event) => {
                    event.stopPropagation();
                    removeRepo(p);
                  }}
                >
                  {"\u00d7"}
                </button>
              </div>
            ))}
            {repos.length === 0 && <div className="repo-menu-empty">暂无仓库</div>}
            <div className="repo-menu-sep" />
            <button className="repo-menu-action" onClick={() => void addRepo()}>
              ＋ 添加仓库…
            </button>
            <button className="repo-menu-action" onClick={closeRepo}>
              关闭当前仓库
            </button>
          </div>
        )}
      </div>
      <div className="topbar-actions">
        <select
          className="branch-select"
          value={status.branch}
          disabled={disabled || status.detached}
          onChange={(e) => switchBranch(e.target.value)}
          title="切换分支"
        >
          {status.detached && <option value={status.branch}>{status.branch}</option>}
          <optgroup label="本地分支">
            {locals.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </optgroup>
          {remotes.length > 0 && (
            <optgroup label="远程分支">
              {remotes.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {(status.ahead > 0 || status.behind > 0) && (
          <span className="track-info" title="领先 / 落后上游分支">
            {"\u2191"}
            {status.ahead} {"\u2193"}
            {status.behind}
          </span>
        )}
        <button className="ghost" disabled={disabled} onClick={() => runRemote("fetch")}>
          {busy === "fetch" ? "Fetch…" : "Fetch"}
        </button>
        <button className="ghost" disabled={disabled} onClick={() => runRemote("pull")}>
          {busy === "pull" ? "Pull…" : "Pull"}
        </button>
        <button className="ghost" disabled={disabled} onClick={() => runRemote("push")}>
          {busy === "push" ? "Push…" : "Push"}
        </button>
        <button className="ghost icon" title="刷新状态" disabled={disabled} onClick={() => refresh()}>
          {"\u21bb"}
        </button>
        <button className="ghost icon" title="设置" onClick={() => setSettingsOpen(true)}>
          {"\u2699"}
        </button>
        <button className="ghost icon" title="关闭仓库" onClick={closeRepo}>
          {"\u00d7"}
        </button>
      </div>
    </header>
  );
}
