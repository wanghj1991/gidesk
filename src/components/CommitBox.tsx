import { useState } from "react";
import { useApp } from "../store";

export function CommitBox() {
  const { status, checked, commit, busy } = useApp();
  const [message, setMessage] = useState("");
  const [amend, setAmend] = useState(false);

  const total = (status?.staged.length ?? 0) + checked.size;
  const canCommit = total > 0 && message.trim().length > 0 && busy === null;

  async function submit() {
    if (!canCommit) return;
    const ok = await commit(message, amend);
    if (ok) {
      setMessage("");
      setAmend(false);
    }
  }

  return (
    <div className="commit-box">
      <textarea
        placeholder="提交信息（Ctrl+Enter 提交）"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      <div className="commit-actions">
        <label className="amend">
          <input type="checkbox" checked={amend} onChange={(e) => setAmend(e.target.checked)} />
          Amend
        </label>
        <span className="muted small">
          {total > 0 ? `${total} 个文件` : "没有可提交的文件"}
        </span>
        <button className="primary" disabled={!canCommit} onClick={submit}>
          {busy === "commit" ? "提交中…" : "Commit"}
        </button>
      </div>
    </div>
  );
}
