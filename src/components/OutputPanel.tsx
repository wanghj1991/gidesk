import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useApp } from "../store";

const HEIGHT_KEY = "git-desktop:output-height";
const DEFAULT_HEIGHT = 220;
const MIN_HEIGHT = 90;
const MAX_HEIGHT = 520;

function clampHeight(value: number): number {
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, value));
}

function loadHeight(): number {
  try {
    const raw = localStorage.getItem(HEIGHT_KEY);
    const value = raw === null ? Number.NaN : Number(raw);
    if (Number.isFinite(value)) return clampHeight(value);
  } catch {
    // 本地存储不可用时使用默认高度
  }
  return DEFAULT_HEIGHT;
}

function saveHeight(value: number): void {
  try {
    localStorage.setItem(HEIGHT_KEY, String(value));
  } catch {
    // 忽略存储异常
  }
}

export function OutputPanel() {
  const { output } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [height, setHeight] = useState(loadHeight);
  const bodyRef = useRef<HTMLDivElement>(null);
  const heightRef = useRef(height);
  const dragging = useRef(false);

  useEffect(() => {
    if (!collapsed && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [output, collapsed]);

  useEffect(
    () => () => {
      document.body.classList.remove("split-resize-row");
    },
    [],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    document.body.classList.add("split-resize-row");
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const next = clampHeight(window.innerHeight - event.clientY);
    heightRef.current = next;
    setHeight(next);
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    document.body.classList.remove("split-resize-row");
    saveHeight(heightRef.current);
  };

  const resetHeight = () => {
    heightRef.current = DEFAULT_HEIGHT;
    setHeight(DEFAULT_HEIGHT);
    saveHeight(DEFAULT_HEIGHT);
  };

  return (
    <footer
      className={`output${collapsed ? " collapsed" : ""}`}
      style={collapsed ? undefined : { height }}
    >
      {!collapsed && (
        <div
          className="output-resizer"
          title="拖动调整输出面板高度，双击恢复默认"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onDoubleClick={resetHeight}
        />
      )}
      <div className="output-header" onClick={() => setCollapsed((c) => !c)}>
        <span>Git 输出</span>
        <span className="muted small">{collapsed ? "展开" : "收起"}</span>
      </div>
      {!collapsed && (
        <div className="output-body" ref={bodyRef}>
          {output.length === 0 ? (
            <div className="muted small">暂无输出</div>
          ) : (
            output.map((line, i) => <pre key={i}>{line}</pre>)
          )}
        </div>
      )}
    </footer>
  );
}
