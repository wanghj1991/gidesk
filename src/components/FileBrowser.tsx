import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../store";
import { api } from "../lib/api";
import { errorText, type FileContent, type FileSearchResult, type FsEntry } from "../lib/ipc";
import { SplitPane } from "./SplitPane";
import { MonacoFile } from "./MonacoFile";

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

/** 功能说明：取路径的目录部分，用于搜索结果里灰色的路径后缀。入参：仓库内相对路径。出参：目录（根目录文件返回空串）。异常：无。 */
function dirOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

function TreeIcon({ dir }: { dir: boolean }) {
  return (
    <svg
      className={`tree-icon${dir ? " dir" : ""}`}
      viewBox="0 0 14 14"
      width="13"
      height="13"
      aria-hidden="true"
    >
      {dir ? (
        <path
          d="M1.5 3.2h3.6l1.2 1.5h6.2v6.8H1.5z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      ) : (
        <>
          <path
            d="M3 1.5h5l3 3v8H3z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d="M8 1.5v3h3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}

/**
 * 功能说明：项目文件页签，按需加载目录内容并展示完整文件。
 * 目录树包含仓库内所有文件（含 .git 与忽略文件），只在展开时读取，避免全量扫描。
 * 异常：目录或文件读取失败时在对应区域展示错误信息，不影响其他层级浏览。
 */
export function FileBrowser() {
  const { repo } = useApp();
  const [children, setChildren] = useState<Record<string, FsEntry[]>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [treeError, setTreeError] = useState<string | null>(null);
  const [selected, setSelected] = useState<FsEntry | null>(null);
  const [file, setFile] = useState<FileContent | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");
  const [results, setResults] = useState<FileSearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const fileRequest = useRef(0);
  const searchRequest = useRef(0);
  const repoPath = repo?.path ?? "";
  const query = keyword.trim();

  const loadDir = useCallback(
    async (dir: string) => {
      if (!repoPath) return;
      setLoading((prev) => ({ ...prev, [dir]: true }));
      try {
        const entries = await api.listDir(repoPath, dir === "" ? null : dir);
        setChildren((prev) => ({ ...prev, [dir]: entries }));
        setTreeError(null);
      } catch (e) {
        setTreeError(errorText(e));
      } finally {
        setLoading((prev) => ({ ...prev, [dir]: false }));
      }
    },
    [repoPath],
  );

  useEffect(() => {
    setChildren({});
    setExpanded(new Set());
    setSelected(null);
    setFile(null);
    setFileError(null);
    setTreeError(null);
    fileRequest.current += 1;
    void loadDir("");
  }, [loadDir]);

  // 关键字变化 200ms 后发起全仓搜索，序号用于丢弃过期响应（快速输入时只保留最后一次）
  useEffect(() => {
    const seq = searchRequest.current + 1;
    searchRequest.current = seq;
    if (!query || !repoPath) {
      setResults(null);
      setSearchError(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(async () => {
      try {
        const found = await api.searchFiles(repoPath, query);
        if (searchRequest.current !== seq) return;
        setResults(found);
      } catch (e) {
        if (searchRequest.current !== seq) return;
        setResults(null);
        setSearchError(errorText(e));
      } finally {
        if (searchRequest.current === seq) setSearching(false);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query, repoPath]);

  const toggleDir = (entry: FsEntry) => {
    const next = new Set(expanded);
    if (next.has(entry.path)) {
      next.delete(entry.path);
      setExpanded(next);
      return;
    }
    next.add(entry.path);
    setExpanded(next);
    if (!children[entry.path]) void loadDir(entry.path);
  };

  const openFile = async (entry: FsEntry) => {
    if (!repoPath) return;
    const seq = fileRequest.current + 1;
    fileRequest.current = seq;
    setSelected(entry);
    setFileLoading(true);
    setFile(null);
    setFileError(null);
    try {
      const content = await api.readFile(repoPath, entry.path);
      if (fileRequest.current !== seq) return;
      setFile(content);
    } catch (e) {
      if (fileRequest.current !== seq) return;
      setFileError(errorText(e));
    } finally {
      if (fileRequest.current === seq) setFileLoading(false);
    }
  };

  const refresh = () => {
    fileRequest.current += 1;
    setKeyword("");
    setChildren({});
    setExpanded(new Set());
    setTreeError(null);
    setSelected(null);
    setFile(null);
    setFileError(null);
    void loadDir("");
  };

  const renderDir = (dir: string, depth: number): ReactNode => {
    const entries = children[dir];
    if (!entries) {
      if (loading[dir]) {
        return (
          <div className="tree-msg" style={{ paddingLeft: 10 + depth * 14 }}>
            正在读取…
          </div>
        );
      }
      return null;
    }
    if (entries.length === 0) {
      return (
        <div className="tree-msg" style={{ paddingLeft: 10 + depth * 14 }}>
          空目录
        </div>
      );
    }
    return entries.map((entry) => {
      const open = expanded.has(entry.path);
      return (
        <Fragment key={entry.path}>
          <div
            className={`tree-row${selected?.path === entry.path ? " selected" : ""}`}
            style={{ paddingLeft: 8 + depth * 14 }}
            title={entry.path}
            onClick={() => (entry.isDir ? toggleDir(entry) : void openFile(entry))}
          >
            <span className={`tree-caret${entry.isDir ? "" : " leaf"}`}>
              {entry.isDir ? (open ? "\u25be" : "\u25b8") : ""}
            </span>
            <TreeIcon dir={entry.isDir} />
            <span className="tree-name">{entry.name}</span>
          </div>
          {entry.isDir && open && renderDir(entry.path, depth + 1)}
        </Fragment>
      );
    });
  };

  const renderSearch = (): ReactNode => {
    if (searchError) return <div className="tree-error">{searchError}</div>;
    if (!results) return <div className="tree-msg" style={{ paddingLeft: 10 }}>正在搜索…</div>;
    if (results.entries.length === 0) {
      return <div className="tree-msg" style={{ paddingLeft: 10 }}>没有匹配的文件</div>;
    }
    return results.entries.map((entry) => (
      <div
        key={`search:${entry.path}`}
        className={`tree-row search-row${selected?.path === entry.path ? " selected" : ""}`}
        title={entry.path}
        onClick={() => void openFile(entry)}
      >
        <span className="tree-caret leaf" />
        <TreeIcon dir={false} />
        <span className="tree-name">{entry.name}</span>
        <span className="search-row-path">{dirOf(entry.path)}</span>
      </div>
    ));
  };

  const hint =
    query === ""
      ? "包含 .git 与已忽略文件"
      : searching
        ? `正在搜索“${query}”…`
        : results
          ? results.truncated
            ? `找到 ${results.total} 个文件，仅显示前 ${results.entries.length} 个`
            : `找到 ${results.total} 个文件`
          : "按文件名匹配整个仓库";

  return (
    <div className="files-view">
      <SplitPane
        orientation="horizontal"
        storageKey="files-tree"
        initial={24}
        min={13}
        max={45}
        className="files-split"
      >
        <aside className="file-tree-pane">
          <div className="file-tree-header">
            <span>项目文件</span>
            <button className="ghost icon" title="重新读取文件树" onClick={refresh}>
              {"\u21bb"}
            </button>
          </div>
          <div className="branch-search">
            <input
              className="branch-search-input"
              placeholder="按文件名搜索（整个仓库）"
              value={keyword}
              spellCheck={false}
              onChange={(event) => setKeyword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setKeyword("");
                  return;
                }
                if (event.key === "Enter" && !searching) {
                  const first = results?.entries[0];
                  if (first) void openFile(first);
                }
              }}
            />
            {keyword !== "" && (
              <button
                className="branch-search-clear"
                title="清除搜索"
                onClick={() => setKeyword("")}
              >
                {"\u00d7"}
              </button>
            )}
          </div>
          <div className="file-tree-scroll">
            {query === "" ? (
              <>
                {treeError && <div className="tree-error">{treeError}</div>}
                {renderDir("", 0)}
              </>
            ) : (
              renderSearch()
            )}
          </div>
          <div className="file-tree-hint muted small">{hint}</div>
        </aside>

        <main className="file-view">
          {selected ? (
            <div className="file-header">
              <span className="file-path" title={selected.path}>
                {selected.path}
              </span>
              {file && !file.binary && <span className="muted small">{formatSize(file.size)}</span>}
              {file?.truncated && <span className="pill warn">文件过大，仅显示前 2MB</span>}
            </div>
          ) : (
            <div className="file-header">
              <span className="muted small">未选择文件</span>
            </div>
          )}
          <div className="file-body">
            {!selected && (
              <div className="content-empty">在左侧文件树中选择文件查看完整内容</div>
            )}
            {selected && fileLoading && <div className="content-empty">正在读取文件…</div>}
            {selected && !fileLoading && fileError && (
              <div className="content-empty">{fileError}</div>
            )}
            {selected && !fileLoading && file?.binary && (
              <div className="content-empty">
                二进制文件不支持预览
                <span className="muted small">{formatSize(file.size)}</span>
              </div>
            )}
            {selected && !fileLoading && file && !file.binary && !fileError && (
              <MonacoFile content={file.content} path={file.path} />
            )}
          </div>
        </main>
      </SplitPane>
    </div>
  );
}
