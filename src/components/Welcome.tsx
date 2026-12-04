import { useState } from "react";
import { useApp } from "../store";
import { pickRepoDirectory } from "../lib/dialog";

export function Welcome() {
  const { repos, openRepo, busy } = useApp();
  const [picking, setPicking] = useState(false);

  async function pickRepo() {
    setPicking(true);
    try {
      const dir = await pickRepoDirectory("F:/TraeWork/demo-project");
      if (dir) {
        await openRepo(dir);
      }
    } finally {
      setPicking(false);
    }
  }

  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="logo">{"</>"}</div>
        <h1>Git Desktop</h1>
        <p className="muted">轻量、离线的 Git 图形客户端</p>
        <button className="primary" onClick={pickRepo} disabled={picking || busy !== null}>
          {picking ? "正在打开…" : "添加仓库"}
        </button>
        {repos.length > 0 && (
          <div className="recent">
            <div className="recent-title">仓库列表</div>
            {repos.map((p) => (
              <button key={p} className="recent-item" onClick={() => openRepo(p)} title={p}>
                <span className="recent-name">{p.split(/[\\/]/).pop()}</span>
                <span className="muted small">{p}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
