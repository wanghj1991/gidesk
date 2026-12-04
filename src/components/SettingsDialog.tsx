import { useEffect } from "react";
import { useApp } from "../store";
import { THEMES } from "../lib/theme";

export function SettingsDialog() {
  const { settingsOpen, setSettingsOpen, settings, setTheme } = useApp();

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen, setSettingsOpen]);

  if (!settingsOpen) return null;

  return (
    <div className="modal-backdrop" onMouseDown={() => setSettingsOpen(false)}>
      <div className="settings-dialog" onMouseDown={(event) => event.stopPropagation()}>
        <header className="settings-header">
          <span>设置</span>
          <button
            className="ghost icon"
            title="关闭"
            onClick={() => setSettingsOpen(false)}
          >
            {"\u00d7"}
          </button>
        </header>
        <div className="settings-body">
          <section>
            <h3>外观</h3>
            <div className="theme-grid">
              {THEMES.map((theme) => (
                <button
                  key={theme.id}
                  className={`theme-card${settings.theme === theme.id ? " selected" : ""}`}
                  onClick={() => setTheme(theme.id)}
                >
                  <span className={`theme-preview theme-preview-${theme.id}`} aria-hidden="true">
                    <span className="preview-side" />
                    <span className="preview-main">
                      <span className="preview-line" />
                      <span className="preview-line short" />
                    </span>
                  </span>
                  <span className="theme-name">{theme.name}</span>
                  <span className="muted small">{theme.hint}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
        <footer className="settings-footer">
          <button className="primary" onClick={() => setSettingsOpen(false)}>
            完成
          </button>
        </footer>
      </div>
    </div>
  );
}
