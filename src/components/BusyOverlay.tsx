import { useApp } from "../store";

export function BusyOverlay() {
  const { busy, busyText } = useApp();
  if (!busy || busy === "commit") return null;

  return (
    <div className="busy-overlay">
      <div className="busy-box">
        <span className="spinner" />
        <span>{busyText ?? "处理中…"}</span>
      </div>
    </div>
  );
}
