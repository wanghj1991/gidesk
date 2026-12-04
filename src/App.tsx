import { useEffect } from "react";
import * as monaco from "monaco-editor";
import { useApp } from "./store";
import { isMock } from "./lib/api";
import { applyTheme, MONACO_THEME } from "./lib/theme";
import { Welcome } from "./components/Welcome";
import { TopBar } from "./components/TopBar";
import { ChangesPanel } from "./components/ChangesPanel";
import { CommitBox } from "./components/CommitBox";
import { DiffView } from "./components/DiffView";
import { LogView } from "./components/LogView";
import { FileBrowser } from "./components/FileBrowser";
import { SplitPane } from "./components/SplitPane";
import { OutputPanel } from "./components/OutputPanel";
import { SettingsDialog } from "./components/SettingsDialog";
import { BusyOverlay } from "./components/BusyOverlay";

function ErrorBanner() {
  const { error, setError } = useApp();
  if (!error) return null;
  return (
    <div className="error-banner">
      <span>{error}</span>
      <button className="link" onClick={() => setError(null)}>
        关闭
      </button>
    </div>
  );
}

export default function App() {
  const { repo, status, init, refresh, view, setView, settings } = useApp();

  useEffect(() => {
    init();
    if (isMock && new URLSearchParams(window.location.search).has("demo")) {
      void useApp.getState().openRepo("F:/TraeWork/demo-project");
    }
  }, [init]);

  useEffect(() => {
    applyTheme(settings.theme);
    monaco.editor.setTheme(MONACO_THEME[settings.theme]);
  }, [settings.theme]);

  // 窗口重新获得焦点时刷新，覆盖在外部编辑器改文件后的场景
  useEffect(() => {
    if (!repo) return;
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [repo, refresh]);

  if (!repo) {
    return (
      <>
        <Welcome />
        <ErrorBanner />
        <SettingsDialog />
        <BusyOverlay />
      </>
    );
  }

  const changeCount = status
    ? status.staged.length +
      status.unstaged.length +
      status.untracked.length +
      status.conflicts.length
    : 0;

  return (
    <div className="app">
      <TopBar />
      <ErrorBanner />
      {isMock && <div className="mock-banner">预览模式：当前使用模拟数据，仅用于查看界面</div>}
      <div className="view-tabs">
        <button
          className={`view-tab${view === "changes" ? " active" : ""}`}
          onClick={() => setView("changes")}
        >
          本地改动
          {changeCount > 0 && <span className="tab-count">{changeCount}</span>}
        </button>
        <button
          className={`view-tab${view === "log" ? " active" : ""}`}
          onClick={() => setView("log")}
        >
          提交历史
        </button>
        <button
          className={`view-tab${view === "files" ? " active" : ""}`}
          onClick={() => setView("files")}
        >
          项目文件
        </button>
      </div>
      {view === "changes" ? (
        <SplitPane
          orientation="horizontal"
          storageKey="changes-sidebar"
          initial={28}
          min={18}
          max={55}
          className="changes-split"
        >
          <aside className="sidebar">
            <div className="sidebar-scroll">
              <ChangesPanel />
            </div>
            <CommitBox />
          </aside>
          <main className="content">
            <DiffView />
          </main>
        </SplitPane>
      ) : view === "log" ? (
        <LogView />
      ) : (
        <FileBrowser key={repo.path} />
      )}
      <OutputPanel />
      <BusyOverlay />
      <SettingsDialog />
    </div>
  );
}
