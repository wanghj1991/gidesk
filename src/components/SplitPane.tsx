import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

const STORAGE_PREFIX = "git-desktop:split:";
const DIVIDER = 5;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 从本地存储恢复分栏比例，数据异常时回退到默认值 */
function loadRatio(key: string, initial: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    const value = raw === null ? Number.NaN : Number(raw);
    if (Number.isFinite(value)) return clamp(value, min, max);
  } catch {
    // 本地存储不可用时仅使用默认比例，不影响拖动
  }
  return clamp(initial, min, max);
}

function persistRatio(key: string, value: number): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, String(value));
  } catch {
    // 忽略存储异常
  }
}

interface SplitPaneProps {
  orientation: "horizontal" | "vertical";
  /** 比例持久化键，同一界面内需唯一 */
  storageKey: string;
  /** 第一个面板的初始百分比 */
  initial: number;
  min?: number;
  max?: number;
  className?: string;
  children: [ReactNode, ReactNode];
}

/**
 * 功能说明：可拖动的双面板布局，horizontal 为左右分栏，vertical 为上下分栏。
 * 入参：orientation 分栏方向；storageKey 比例存储键；initial 初始百分比；
 *      min/max 允许范围；children 两个面板。
 * 异常：本地存储不可用时比例只在内存中生效，拖动与双击复位仍然可用。
 */
export function SplitPane({
  orientation,
  storageKey,
  initial,
  min = 10,
  max = 90,
  className,
  children,
}: SplitPaneProps) {
  const [ratio, setRatio] = useState(() => loadRatio(storageKey, initial, min, max));
  const ratioRef = useRef(ratio);
  const rootRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const updateRatio = useCallback((next: number) => {
    ratioRef.current = next;
    setRatio(next);
  }, []);

  useEffect(
    () => () => {
      document.body.classList.remove("split-resize-col", "split-resize-row");
    },
    [],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    document.body.classList.add(
      orientation === "horizontal" ? "split-resize-col" : "split-resize-row",
    );
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current || !rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    const span = orientation === "horizontal" ? rect.width : rect.height;
    if (span <= 0) return;
    const offset =
      orientation === "horizontal" ? event.clientX - rect.left : event.clientY - rect.top;
    updateRatio(clamp(Math.round((offset / span) * 1000) / 10, min, max));
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    document.body.classList.remove("split-resize-col", "split-resize-row");
    persistRatio(storageKey, ratioRef.current);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 5 : 1;
    let delta = 0;
    if (orientation === "horizontal" && event.key === "ArrowLeft") delta = -step;
    if (orientation === "horizontal" && event.key === "ArrowRight") delta = step;
    if (orientation === "vertical" && event.key === "ArrowUp") delta = -step;
    if (orientation === "vertical" && event.key === "ArrowDown") delta = step;
    if (delta === 0) return;
    event.preventDefault();
    const next = clamp(Math.round((ratioRef.current + delta) * 10) / 10, min, max);
    updateRatio(next);
    persistRatio(storageKey, next);
  };

  const reset = () => {
    const next = clamp(initial, min, max);
    updateRatio(next);
    persistRatio(storageKey, next);
  };

  const paneStyle =
    orientation === "horizontal"
      ? { width: `calc(${ratio}% - ${DIVIDER / 2}px)` }
      : { height: `calc(${ratio}% - ${DIVIDER / 2}px)` };

  return (
    <div
      ref={rootRef}
      className={`split-pane ${orientation}${className ? ` ${className}` : ""}`}
    >
      <div className="split-pane-a" style={paneStyle}>
        {children[0]}
      </div>
      <div
        className="split-divider"
        role="separator"
        aria-orientation={orientation === "horizontal" ? "vertical" : "horizontal"}
        tabIndex={0}
        title="拖动调整大小，双击恢复默认"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDoubleClick={reset}
        onKeyDown={onKeyDown}
      />
      <div className="split-pane-b">{children[1]}</div>
    </div>
  );
}
