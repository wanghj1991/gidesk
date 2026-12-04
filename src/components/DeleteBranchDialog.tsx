import { useEffect, useState } from "react";
import { useApp } from "../store";

export interface RemoteBranchCopy {
  remote: string;
  ref: string;
}

interface Props {
  branch: string;
  copies: RemoteBranchCopy[];
  onClose: () => void;
}

/**
 * 功能说明：删除分支确认弹窗，列出本地分支与远程同名分支供选择，并支持强制删除。
 * 入参：branch 待删除的本地分支名；copies 远程仓库中的同名分支；onClose 关闭回调。
 * 出参：无；确认后调用 store.deleteBranch 并关闭弹窗。
 * 异常：删除失败由全局错误条和输出面板提示，弹窗不阻塞后续操作。
 */
export function DeleteBranchDialog({ branch, copies, onClose }: Props) {
  const { deleteBranch, busy } = useApp();
  const [remotes, setRemotes] = useState<Set<string>>(new Set());
  const [force, setForce] = useState(false);
  const [confirmingForce, setConfirmingForce] = useState(false);

  useEffect(() => {
    setRemotes(new Set());
    setForce(false);
    setConfirmingForce(false);
  }, [branch]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggleRemote = (remote: string) => {
    setRemotes((current) => {
      const next = new Set(current);
      if (next.has(remote)) next.delete(remote);
      else next.add(remote);
      return next;
    });
  };

  const toggleForce = () => {
    setForce((current) => {
      if (current) setConfirmingForce(false);
      return !current;
    });
  };

  const confirm = () => {
    if (busy !== null) return;
    // 强制删除先进入二次确认，避免误点造成未合并提交丢失
    if (force && !confirmingForce) {
      setConfirmingForce(true);
      return;
    }
    void deleteBranch(branch, [...remotes], force);
    onClose();
  };

  const confirmLabel = busy !== null
    ? "删除中…"
    : force
      ? confirmingForce
        ? "确认强制删除"
        : "强制删除分支"
      : "删除分支";

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="settings-dialog delete-branch-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="删除分支"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="settings-header">
          <span>删除分支</span>
          <button className="ghost icon" title="关闭" onClick={onClose}>
            {"\u00d7"}
          </button>
        </header>
        <div className="delete-branch-body">
          <p>
            确定删除本地分支 <code className="mono">{branch}</code> 吗？
          </p>
          <p className="muted small">
            {force
              ? "使用 git branch -D 删除，跳过“是否已合并”检查。"
              : "默认使用 git branch -d 删除，未合并的分支会被拒绝。"}
          </p>
          <label className="delete-force-item">
            <input type="checkbox" checked={force} onChange={toggleForce} />
            <span>强制删除（git branch -D）</span>
          </label>
          {force ? (
            <div className="delete-force-warning">
              强制删除不检查分支是否已合并，未合并的提交可能失去分支引用（可通过
              reflog 找回）。
              {confirmingForce ? " 再次点击“确认强制删除”立即执行。" : ""}
            </div>
          ) : null}
          {copies.length > 0 ? (
            <div className="delete-remote-block">
              <div className="delete-remote-title">
                远程仓库存在同名分支，勾选后一并删除：
              </div>
              <div className="delete-remote-list">
                {copies.map((copy) => (
                  <label key={copy.ref} className="delete-remote-item">
                    <input
                      type="checkbox"
                      checked={remotes.has(copy.remote)}
                      onChange={() => toggleRemote(copy.remote)}
                    />
                    <span className="mono">{copy.ref}</span>
                  </label>
                ))}
              </div>
              <div className="muted small">默认只删除本地分支。</div>
            </div>
          ) : (
            <p className="muted small">远程仓库没有同名分支。</p>
          )}
        </div>
        <footer className="settings-footer">
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button
            className={`danger${force && confirmingForce ? " danger-confirm" : ""}`}
            disabled={busy !== null}
            onClick={confirm}
          >
            {confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
