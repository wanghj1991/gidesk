import { useEffect, useRef } from "react";
import { useApp } from "../store";
import type { FileEntry } from "../lib/ipc";

type Kind = "staged" | "unstaged" | "untracked" | "conflict";

/**
 * 功能说明：分组级复选框，支持全选、取消全选并展示半选状态。
 * 入参：paths 分组内可勾选的文件路径。
 * 出参：无，勾选结果写入 store.checked。
 * 异常：无。
 */
function GroupCheckbox({ paths }: { paths: string[] }) {
  const { checked, setGroupChecked } = useApp();
  const ref = useRef<HTMLInputElement>(null);
  const selected = paths.filter((path) => checked.has(path)).length;
  const all = paths.length > 0 && selected === paths.length;

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = selected > 0 && !all;
  }, [selected, all]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={all}
      title={all ? "取消选择本组文件" : "选择本组全部文件"}
      onChange={() => setGroupChecked(paths, !all)}
    />
  );
}

/** 功能说明：取路径最后一段作为文件名，优先展示；未追踪目录带尾斜杠时取其目录名。入参：完整路径。出参：文件名。异常：无。 */
function fileNameOf(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  const index = trimmed.lastIndexOf("/");
  return index < 0 ? trimmed : trimmed.slice(index + 1);
}

function FileRow({ entry, kind }: { entry: FileEntry; kind: Kind }) {
  const { selectedFile, selectFile, toggleChecked, checked, stagePath } = useApp();
  const isStaged = kind === "staged";
  const selected = selectedFile?.path === entry.path && selectedFile?.staged === isStaged;
  const checkable = kind === "unstaged" || kind === "untracked";
  const fullPath = entry.origPath ? `${entry.origPath} \u2192 ${entry.path}` : entry.path;

  return (
    <div
      className={`file-row${selected ? " selected" : ""}`}
      onClick={() => selectFile(entry.path, isStaged)}
      title={fullPath}
    >
      {checkable && (
        <input
          type="checkbox"
          checked={checked.has(entry.path)}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleChecked(entry.path)}
        />
      )}
      <span className={`badge badge-${entry.status === "?" ? "q" : entry.status.toLowerCase()}`}>
        {entry.status}
      </span>
      <span className="file-name">{fileNameOf(entry.path)}</span>
      <span className="file-path">{fullPath}</span>
      {kind !== "conflict" && (
        <button
          className="row-action"
          onClick={(e) => {
            e.stopPropagation();
            stagePath(entry.path, isStaged);
          }}
          title={isStaged ? "取消暂存" : "暂存"}
        >
          {isStaged ? "\u2212" : "+"}
        </button>
      )}
    </div>
  );
}

export function ChangesPanel() {
  const { status, unstageAll, stagePaths, busy } = useApp();
  if (!status) return <div className="panel-empty">加载中…</div>;

  const unstagedPaths = status.unstaged.map((file) => file.path);
  const untrackedPaths = status.untracked.map((file) => file.path);
  const total =
    status.staged.length +
    status.unstaged.length +
    status.untracked.length +
    status.conflicts.length;
  if (total === 0) {
    return <div className="panel-empty">工作区干净，没有待提交的改动</div>;
  }

  return (
    <div className="changes">
      {status.conflicts.length > 0 && (
        <section className="group">
          <div className="group-header">
            <span className="group-title conflict-title">冲突（{status.conflicts.length}）</span>
          </div>
          {status.conflicts.map((e) => (
            <FileRow key={e.path} entry={e} kind="conflict" />
          ))}
        </section>
      )}

      {status.staged.length > 0 && (
        <section className="group">
          <div className="group-header">
            <span className="group-title">已暂存（{status.staged.length}）</span>
            <button className="link" disabled={busy !== null} onClick={unstageAll}>
              全部取消
            </button>
          </div>
          {status.staged.map((e) => (
            <FileRow key={e.path} entry={e} kind="staged" />
          ))}
        </section>
      )}

      {status.unstaged.length > 0 && (
        <section className="group">
          <div className="group-header">
            <label className="group-title">
              <GroupCheckbox paths={unstagedPaths} />
              <span>未暂存（{status.unstaged.length}）</span>
            </label>
            <button
              className="link"
              disabled={busy !== null}
              title="暂存本组全部文件"
              onClick={() => void stagePaths(unstagedPaths)}
            >
              全部暂存
            </button>
          </div>
          {status.unstaged.map((e) => (
            <FileRow key={e.path} entry={e} kind="unstaged" />
          ))}
        </section>
      )}

      {status.untracked.length > 0 && (
        <section className="group">
          <div className="group-header">
            <label className="group-title">
              <GroupCheckbox paths={untrackedPaths} />
              <span>未追踪（{status.untracked.length}）</span>
            </label>
            <button
              className="link"
              disabled={busy !== null}
              title="暂存本组全部未追踪文件"
              onClick={() => void stagePaths(untrackedPaths)}
            >
              全部暂存
            </button>
          </div>
          {status.untracked.map((e) => (
            <FileRow key={`untracked:${e.path}`} entry={e} kind="untracked" />
          ))}
        </section>
      )}
    </div>
  );
}
