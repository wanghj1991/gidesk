import { useRef, useState } from "react";
import { useApp } from "../store";
import { MonacoDiff } from "./MonacoDiff";
import type { DiffNavigation } from "./MonacoDiff";

export function DiffView() {
  const { diff, selectedFile, diffLoading } = useApp();
  const navRef = useRef<DiffNavigation | null>(null);
  const [diffInfo, setDiffInfo] = useState<{ key: string; count: number } | null>(null);

  // 仅当文件或内容变化时丢弃旧计数；refresh 产生的同内容新对象不再让计数卡在“计算差异…”
  const diffKey = diff
    ? `${diff.path}|${diff.staged}|${diff.original.length}|${diff.modified.length}`
    : null;
  const changeCount = diffInfo && diffInfo.key === diffKey ? diffInfo.count : null;

  let overlay: string | null = null;
  if (diffLoading) overlay = "正在读取 diff…";
  else if (!selectedFile) overlay = "选择一个文件查看改动";
  else if (!diff) overlay = "没有可显示的 diff";
  else if (diff.binary) overlay = "二进制文件不支持预览";

  const canNavigate = changeCount !== null && changeCount > 0;

  return (
    <div className="diff-view">
      {diff && (
        <div className="diff-header">
          <span className="diff-path">{diff.path}</span>
          <span className="pill">{diff.staged ? "已暂存" : "未暂存"}</span>
          {diff.truncated && <span className="pill warn">文件过大，仅显示前 2MB</span>}
          {!diff.binary && (
            <div className="diff-nav">
              <span className="diff-count">
                {changeCount === null
                  ? "计算差异…"
                  : changeCount === 0
                    ? "无差异"
                    : `${changeCount} 处改动`}
              </span>
              <button
                className="ghost icon"
                title="跳到上一处改动"
                disabled={!canNavigate}
                onClick={() => navRef.current?.previous()}
              >
                {"\u2191"}
              </button>
              <button
                className="ghost icon"
                title="跳到下一处改动"
                disabled={!canNavigate}
                onClick={() => navRef.current?.next()}
              >
                {"\u2193"}
              </button>
            </div>
          )}
        </div>
      )}
      <div className="diff-body">
        {diff && !diff.binary && (
          <MonacoDiff
            original={diff.original}
            modified={diff.modified}
            path={diff.path}
            navRef={navRef}
            onChangeCount={(count) => {
              if (diffKey) setDiffInfo({ key: diffKey, count });
            }}
          />
        )}
        {overlay && <div className="content-empty overlay">{overlay}</div>}
      </div>
    </div>
  );
}
