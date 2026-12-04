import { useEffect, useMemo, useState } from "react";
import { SEARCH_COMMIT_LIMIT, useApp } from "../store";
import { LANE_COLORS, layoutGraph } from "../lib/graph";
import type { CommitEntry } from "../lib/ipc";
import { MonacoDiff } from "./MonacoDiff";
import { SplitPane } from "./SplitPane";
import { BranchPane } from "./BranchPane";

const ROW_H = 28;
const LANE_W = 14;
const GRAPH_PAD = 8;
/** 提交图最大宽度，泳道过多时压缩间距，避免把主题列挤到不可见 */
const MAX_GRAPH_WIDTH = 220;

const STATUS_LABEL: Record<string, string> = {
  A: "新增",
  M: "修改",
  D: "删除",
  R: "重命名",
  C: "复制",
  T: "类型变更",
};

function shortHash(hash: string): string {
  return hash.slice(0, 7);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatDate(time: number): string {
  const date = new Date(time * 1000);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatFullDate(time: number): string {
  return new Date(time * 1000).toLocaleString("zh-CN", { hour12: false });
}

function refKind(ref: string): "local" | "remote" | "tag" {
  if (/^v\d/.test(ref)) return "tag";
  if (/^(origin|upstream)\//.test(ref)) return "remote";
  return "local";
}

/** 拆分文件路径为文件名与所在目录，便于列表优先展示文件名 */
function splitFilePath(path: string): { name: string; dir: string } {
  const index = path.lastIndexOf("/");
  if (index < 0) return { name: path, dir: "" };
  return { name: path.slice(index + 1), dir: path.slice(0, index) };
}

function RefBadges({ refs }: { refs: string[] }) {
  if (refs.length === 0) return null;
  const shown = refs.slice(0, 3);
  return (
    <>
      {shown.map((ref) => (
        <span key={ref} className={`ref-badge ref-${refKind(ref)}`} title={ref}>
          {ref}
        </span>
      ))}
      {refs.length > shown.length && (
        <span className="ref-badge ref-more" title={refs.join(", ")}>
          +{refs.length - shown.length}
        </span>
      )}
    </>
  );
}

function CommitRow({
  commit,
  graphWidth,
  selected,
  onSelect,
}: {
  commit: CommitEntry;
  graphWidth: number;
  selected: boolean;
  onSelect: (hash: string) => void;
}) {
  return (
    <div
      className={`commit-row${selected ? " selected" : ""}`}
      onClick={() => onSelect(commit.hash)}
      title={commit.subject}
    >
      <span className="graph-cell" style={{ width: graphWidth }} />
      <span className="commit-subject">
        <RefBadges refs={commit.refs} />
        <span className="subject-text">{commit.subject}</span>
      </span>
      <span className="commit-author">{commit.author}</span>
      <span className="commit-date">{formatDate(commit.time)}</span>
      <span className="commit-hash">{shortHash(commit.hash)}</span>
    </div>
  );
}

export function LogView() {
  const {
    repo,
    status,
    commits,
    commitsLoading,
    commitsLoadingAll,
    commitsDone,
    commitRef,
    loadCommits,
    loadMoreCommits,
    loadAllCommits,
    selectedCommit,
    selectCommit,
    commitDetail,
    commitDetailLoading,
    commitFile,
    selectCommitFile,
    commitDiff,
    commitDiffLoading,
  } = useApp();
  const [query, setQuery] = useState("");
  const keyword = query.trim();

  useEffect(() => {
    setQuery("");
  }, [repo?.path]);

  // 筛选需要覆盖完整历史：有关键字时自动分页加载更早的提交
  useEffect(() => {
    if (keyword === "" || commitsDone) return;
    const timer = window.setTimeout(() => {
      void loadAllCommits();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [keyword, commitsDone, commitRef, repo?.path, loadAllCommits]);

  const filtered = useMemo(() => {
    const needle = keyword.toLowerCase();
    if (!needle) return commits;
    return commits.filter(
      (commit) =>
        commit.subject.toLowerCase().includes(needle) ||
        commit.author.toLowerCase().includes(needle) ||
        commit.email.toLowerCase().includes(needle) ||
        commit.hash.startsWith(needle),
    );
  }, [commits, keyword]);

  const layout = useMemo(() => layoutGraph(filtered), [filtered]);
  const graphWidth = Math.min(layout.laneCount * LANE_W + GRAPH_PAD * 2, MAX_GRAPH_WIDTH);
  const laneGap =
    layout.laneCount > 1
      ? Math.min(
          LANE_W,
          (graphWidth - GRAPH_PAD * 2 - 8) / (layout.laneCount - 1),
        )
      : 0;
  const laneX = (lane: number) => GRAPH_PAD + 4 + lane * laneGap;
  // 泳道被压缩时同步缩小节点，避免重叠成一整块色带
  const dotRadius = Math.max(1.6, Math.min(3.6, laneGap * 0.55));
  const canvasHeight = filtered.length * ROW_H;

  const scope =
    commitRef === "HEAD"
      ? `当前分支${status ? `：${status.branch}` : ""}`
      : commitRef === "ALL"
        ? "全部分支"
        : commitRef;

  return (
    <div className="log-view">
      <SplitPane
        orientation="horizontal"
        storageKey="log-branches"
        initial={19}
        min={12}
        max={38}
        className="log-branch-split"
      >
        <BranchPane />

        <SplitPane
          orientation="vertical"
          storageKey="log-commits"
          initial={54}
          min={22}
          max={82}
          className="log-main-split"
        >
          <div className="log-commits-pane">
            <div className="log-toolbar">
              <span className="log-scope" title={`当前查看：${scope}`}>
                {scope}
              </span>
              <input
                className="log-filter"
                placeholder="筛选提交（主题 / 作者 / 邮箱 / 哈希）"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <span className="muted small">
                {filtered.length}
                {query ? ` / ${commits.length}` : ""} 个提交
              </span>
              {query && !commitsDone && commitsLoadingAll && (
                <span className="muted small">正在加载更早提交…</span>
              )}
              {query &&
                !commitsDone &&
                !commitsLoadingAll &&
                commits.length >= SEARCH_COMMIT_LIMIT && (
                  <>
                    <span className="muted small">
                      已搜索前 {commits.length} 条
                    </span>
                    <button
                      className="link"
                      onClick={() => void loadAllCommits(commits.length + 5000)}
                    >
                      继续加载
                    </button>
                  </>
                )}
              <button
                className="ghost icon"
                title="刷新提交历史"
                disabled={commitsLoading}
                onClick={() => loadCommits(true)}
              >
                {"\u21bb"}
              </button>
            </div>

            <div className="commit-list">
              <div className="commit-head">
                <span className="graph-cell" style={{ width: graphWidth }} />
                <span className="commit-subject">主题</span>
                <span className="commit-author">作者</span>
                <span className="commit-date">日期</span>
                <span className="commit-hash">哈希</span>
              </div>
              <div className="commit-scroll">
                {commits.length === 0 && commitsLoading && (
                  <div className="panel-empty">正在加载提交历史…</div>
                )}
                {commits.length === 0 && !commitsLoading && (
                  <div className="panel-empty">没有提交记录</div>
                )}
                {query && filtered.length === 0 && commits.length > 0 && (
                  <div className="panel-empty">
                    {commitsLoadingAll ? "正在搜索更早提交…" : "没有匹配的提交"}
                  </div>
                )}
                {filtered.length > 0 && (
                  <div className="commit-canvas" style={{ height: canvasHeight }}>
                    <svg
                      className="commit-graph"
                      width={graphWidth}
                      height={canvasHeight}
                      data-lanes={layout.laneCount}
                      role="img"
                      aria-label={`提交图，${layout.laneCount} 条泳道`}
                    >
                      <title>{`提交图：${layout.laneCount} 条泳道`}</title>
                      {layout.edges.map((edge, index) => {
                        const x1 = laneX(edge.fromLane);
                        const y1 = edge.fromRow * ROW_H + ROW_H / 2;
                        const x2 = laneX(edge.toLane);
                        const y2 = edge.toRow * ROW_H + ROW_H / 2;
                        const d =
                          x1 === x2
                            ? `M${x1},${y1} L${x2},${y2}`
                            : `M${x1},${y1} C${x1},${y1 + ROW_H} ${x2},${y2 - ROW_H} ${x2},${y2}`;
                        return (
                          <path
                            key={index}
                            d={d}
                            stroke={LANE_COLORS[edge.color % LANE_COLORS.length]}
                            strokeWidth={1.6}
                            fill="none"
                            opacity={0.9}
                          />
                        );
                      })}
                      {layout.rows.map((lane, row) => (
                        <circle
                          key={row}
                          cx={laneX(lane)}
                          cy={row * ROW_H + ROW_H / 2}
                          r={dotRadius}
                          fill={LANE_COLORS[lane % LANE_COLORS.length]}
                          stroke="var(--panel-2)"
                          strokeWidth={1.5}
                        />
                      ))}
                    </svg>
                    {filtered.map((commit) => (
                      <CommitRow
                        key={commit.hash}
                        commit={commit}
                        graphWidth={graphWidth}
                        selected={selectedCommit === commit.hash}
                        onSelect={selectCommit}
                      />
                    ))}
                  </div>
                )}
                {!query && !commitsDone && commits.length > 0 && (
                  <div className="commit-more">
                    <button className="link" disabled={commitsLoading} onClick={loadMoreCommits}>
                      {commitsLoading ? "加载中…" : "加载更多"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="commit-details">
            <SplitPane
              orientation="horizontal"
              storageKey="log-detail"
              initial={38}
              min={20}
              max={65}
              className="log-detail-split"
            >
              <div className="commit-info">
                {commitDetailLoading && <div className="panel-empty">正在加载提交信息…</div>}
                {!commitDetailLoading && !commitDetail && (
                  <div className="panel-empty">选择一个提交查看详情</div>
                )}
                {commitDetail && (
                  <>
                    <div className="commit-info-block">
                      <div className="commit-subject-line">{commitDetail.subject}</div>
                      <div className="commit-meta">
                        <span className="mono">{commitDetail.hash.slice(0, 10)}</span>
                        <span>
                          {commitDetail.author} &lt;{commitDetail.email}&gt;
                        </span>
                        <span className="muted">{formatFullDate(commitDetail.time)}</span>
                      </div>
                      {commitDetail.refs.length > 0 && (
                        <div className="commit-refs">
                          <RefBadges refs={commitDetail.refs} />
                        </div>
                      )}
                      {commitDetail.body && (
                        <pre className="commit-message">{commitDetail.body}</pre>
                      )}
                    </div>
                    <div className="commit-files">
                      <div className="commit-files-header">
                        变更文件<span className="muted">（{commitDetail.files.length}）</span>
                      </div>
                      {commitDetail.files.map((file) => {
                        const selected = commitFile?.path === file.path;
                        const { name, dir } = splitFilePath(file.path);
                        const fullPath = file.oldPath
                          ? `${file.oldPath} → ${file.path}`
                          : file.path;
                        return (
                          <div
                            key={file.path}
                            className={`commit-file-row${selected ? " selected" : ""}`}
                            title={fullPath}
                            onClick={() => selectCommitFile(file)}
                          >
                            <span className={`badge badge-${file.status.toLowerCase()}`}>
                              {file.status}
                            </span>
                            <span className="commit-file-name" title={fullPath}>
                              {name}
                            </span>
                            {dir && (
                              <span className="commit-file-dir" title={fullPath}>
                                {dir}
                              </span>
                            )}
                          </div>
                        );
                      })}
                      {commitDetail.files.length === 0 && (
                        <div className="panel-empty small">该提交没有文件变更（可能是空提交）</div>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="commit-diff">
                {commitDiff && (
                  <div className="diff-header">
                    <span className="diff-path">{commitDiff.path}</span>
                    {commitFile && (
                      <span className="pill">
                        {STATUS_LABEL[commitFile.status] ?? commitFile.status}
                      </span>
                    )}
                    {commitDiff.truncated && (
                      <span className="pill warn">文件过大，仅显示前 2MB</span>
                    )}
                  </div>
                )}
                <div className="commit-diff-body">
                  {commitDiff && !commitDiff.binary && (
                    <MonacoDiff
                      original={commitDiff.original}
                      modified={commitDiff.modified}
                      path={commitDiff.path}
                    />
                  )}
                  {(commitDiffLoading || !commitDiff) && (
                    <div className="content-empty overlay">
                      {commitDiffLoading
                        ? "正在读取 diff…"
                        : commitDetail
                          ? "选择文件查看本次提交中的改动"
                          : "选择提交查看详情"}
                    </div>
                  )}
                  {commitDiff?.binary && (
                    <div className="content-empty overlay">二进制文件不支持预览</div>
                  )}
                </div>
              </div>
            </SplitPane>
          </div>
        </SplitPane>
      </SplitPane>
    </div>
  );
}
