import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useApp } from "../store";
import type { BranchInfo } from "../lib/ipc";
import { DeleteBranchDialog, type RemoteBranchCopy } from "./DeleteBranchDialog";

interface MenuState {
  x: number;
  y: number;
  branch: BranchInfo;
}

function BranchIcon({ remote }: { remote: boolean }) {
  return (
    <svg
      className={`branch-icon${remote ? " remote" : ""}`}
      viewBox="0 0 14 14"
      width="13"
      height="13"
      aria-hidden="true"
    >
      {remote ? (
        <>
          <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.1" />
          <path
            d="M2 7h10M7 2c2.2 2.6 2.2 7.4 0 10M7 2c-2.2 2.6-2.2 7.4 0 10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
          />
        </>
      ) : (
        <>
          <circle cx="4.2" cy="3.6" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.1" />
          <circle cx="9.8" cy="10.4" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.1" />
          <path
            d="M4.2 5.4v3.2a1.8 1.8 0 0 0 1.8 1.8h2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.1"
          />
        </>
      )}
    </svg>
  );
}

/**
 * 功能说明：提交历史左侧的分支栏，区分本地与远程分支，支持右键拉取、推送、合并。
 * 点击分支后由 commitRef 驱动右侧提交列表刷新；右键会先选中该分支再弹出操作菜单。
 * 异常：操作失败由全局错误条与输出面板提示，冲突时会刷新工作区状态。
 */
export function BranchPane() {
  const {
    repo,
    status,
    branches,
    commitRef,
    setCommitRef,
    loadBranches,
    busy,
    runBranchOp,
    runRemote,
  } = useApp();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BranchInfo | null>(null);
  const [filter, setFilter] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  const locals = branches.filter((branch) => !branch.isRemote);
  const remotes = branches.filter((branch) => branch.isRemote);
  const current = status?.branch ?? "";
  const blocked = busy !== null;

  const keyword = filter.trim().toLowerCase();
  const matches = (branch: BranchInfo) =>
    keyword === "" || branch.name.toLowerCase().includes(keyword);
  const visibleLocals = locals.filter(matches);
  const visibleRemotes = remotes.filter(matches);
  const searching = keyword !== "";

  // 切换仓库时清空搜索，避免上一仓库的关键字把新分支列表过滤成空
  useEffect(() => {
    setFilter("");
  }, [repo?.path]);

  // 远程仓库中与待删除本地分支同名的分支，供删除弹窗勾选
  const remoteCopies: RemoteBranchCopy[] = deleteTarget
    ? remotes.flatMap((branch) => {
        const index = branch.name.indexOf("/");
        if (index <= 0) return [];
        const remote = branch.name.slice(0, index);
        const name = branch.name.slice(index + 1);
        return name === deleteTarget.name ? [{ remote, ref: branch.name }] : [];
      })
    : [];

  useEffect(() => {
    if (!menu) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    const close = () => setMenu(null);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  const openMenu = (event: ReactMouseEvent, branch: BranchInfo) => {
    event.preventDefault();
    setCommitRef(branch.name);
    const width = 232;
    const height = 204;
    setMenu({
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8)),
      branch,
    });
  };

  const run = (action: "pull" | "push" | "merge") => {
    if (!menu) return;
    const branch = menu.branch.name;
    setMenu(null);
    void runBranchOp(action, branch);
  };

  const requestDelete = () => {
    if (!menu) return;
    const target = menu.branch;
    setMenu(null);
    setDeleteTarget(target);
  };

  const branchRow = (branch: BranchInfo) => {
    const selected = commitRef === branch.name;
    return (
      <div
        key={branch.name}
        className={`branch-row${selected ? " selected" : ""}${branch.isCurrent ? " current" : ""}`}
        title={branch.name}
        onClick={() => setCommitRef(branch.name)}
        onContextMenu={(event) => openMenu(event, branch)}
      >
        <BranchIcon remote={branch.isRemote} />
        <span className="branch-name">{branch.name}</span>
        {branch.isCurrent && (
          <span className="branch-current" title="当前检出分支">
            {"\u2713"}
          </span>
        )}
        {branch.isCurrent && status && (status.ahead > 0 || status.behind > 0) && (
          <span className="branch-sync" title="领先 / 落后上游的提交数">
            {`\u2191${status.ahead} \u2193${status.behind}`}
          </span>
        )}
      </div>
    );
  };

  return (
    <aside className="branch-pane">
      <div className="branch-pane-header">
        <span>分支</span>
        <div className="branch-pane-actions">
          <button
            className="ghost icon"
            title="从远程获取最新分支（git fetch --prune）"
            disabled={blocked}
            onClick={() => void runRemote("fetch")}
          >
            {busy === "fetch" ? "\u22ef" : "\u21e3"}
          </button>
          <button
            className="ghost icon"
            title="重新读取本地分支列表"
            disabled={blocked}
            onClick={() => void loadBranches()}
          >
            {"\u21bb"}
          </button>
        </div>
      </div>
      <div className="branch-search">
        <input
          className="branch-search-input"
          placeholder="搜索分支（本地 / 远程）"
          value={filter}
          spellCheck={false}
          onChange={(event) => setFilter(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setFilter("");
              return;
            }
            if (event.key === "Enter") {
              const first = visibleLocals[0] ?? visibleRemotes[0];
              if (first) setCommitRef(first.name);
            }
          }}
        />
        {filter !== "" && (
          <button
            className="branch-search-clear"
            title="清除搜索"
            onClick={() => setFilter("")}
          >
            {"\u00d7"}
          </button>
        )}
      </div>
      <div className="branch-list">
        {!searching && (
          <>
            <div
              className={`branch-row special${commitRef === "HEAD" ? " selected" : ""}`}
              title="查看当前检出分支的提交历史"
              onClick={() => setCommitRef("HEAD")}
            >
              <span className="branch-head-mark" />
              <span className="branch-name">当前分支</span>
              <span className="branch-sub">{status?.branch ?? ""}</span>
            </div>
            <div
              className={`branch-row special${commitRef === "ALL" ? " selected" : ""}`}
              title="查看全部分支的提交历史"
              onClick={() => setCommitRef("ALL")}
            >
              <span className="branch-all-mark" />
              <span className="branch-name">全部分支</span>
              <span className="branch-sub">{branches.length}</span>
            </div>
          </>
        )}

        {(!searching || visibleLocals.length > 0) && (
          <>
            <div className="branch-group-title">
              本地
              <span className="branch-group-count">
                {searching ? `${visibleLocals.length}/${locals.length}` : locals.length}
              </span>
            </div>
            {locals.length === 0 && <div className="branch-empty muted small">没有本地分支</div>}
            {visibleLocals.map(branchRow)}
          </>
        )}

        {(!searching || visibleRemotes.length > 0) && (
          <>
            <div className="branch-group-title">
              远程
              <span className="branch-group-count">
                {searching ? `${visibleRemotes.length}/${remotes.length}` : remotes.length}
              </span>
            </div>
            {remotes.length === 0 && <div className="branch-empty muted small">没有远程分支</div>}
            {visibleRemotes.map(branchRow)}
          </>
        )}

        {searching && visibleLocals.length === 0 && visibleRemotes.length === 0 && (
          <div className="branch-empty muted small">没有匹配的分支</div>
        )}
      </div>
      <div className="branch-hint muted small">右键分支：拉取 / 推送 / 合并 / 删除</div>

      {menu && (
        <div
          className="branch-menu"
          ref={menuRef}
          style={{ left: menu.x, top: menu.y }}
          role="menu"
        >
          <div className="branch-menu-title">
            <span className="branch-menu-name" title={menu.branch.name}>
              {menu.branch.name}
            </span>
            <span className="branch-menu-kind">{menu.branch.isRemote ? "远程" : "本地"}</span>
          </div>
          <button
            className="branch-menu-item"
            role="menuitem"
            disabled={blocked}
            onClick={() => run("pull")}
          >
            <span>拉取</span>
            <span className="branch-menu-hint">Pull</span>
          </button>
          <button
            className="branch-menu-item"
            role="menuitem"
            disabled={blocked || menu.branch.isRemote}
            title={menu.branch.isRemote ? "远程分支不能直接推送" : undefined}
            onClick={() => run("push")}
          >
            <span>推送</span>
            <span className="branch-menu-hint">Push</span>
          </button>
          <div className="branch-menu-sep" />
          <button
            className="branch-menu-item"
            role="menuitem"
            disabled={blocked || menu.branch.isCurrent || status?.detached}
            title={
              status?.detached
                ? "当前处于 detached HEAD 状态，无法合并"
                : menu.branch.isCurrent
                  ? "不能合并当前分支自身"
                  : undefined
            }
            onClick={() => run("merge")}
          >
            <span>
              合并到{current ? ` ${current}` : "当前分支"}
            </span>
            <span className="branch-menu-hint">Merge</span>
          </button>
          <div className="branch-menu-sep" />
          <button
            className="branch-menu-item danger"
            role="menuitem"
            disabled={blocked || menu.branch.isRemote || menu.branch.isCurrent}
            title={
              menu.branch.isRemote
                ? "远程分支请在删除对应本地分支时一并处理"
                : menu.branch.isCurrent
                  ? "不能删除当前检出的分支"
                  : undefined
            }
            onClick={requestDelete}
          >
            <span>删除分支…</span>
            <span className="branch-menu-hint">Delete</span>
          </button>
        </div>
      )}

      {deleteTarget && (
        <DeleteBranchDialog
          branch={deleteTarget.name}
          copies={remoteCopies}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </aside>
  );
}
