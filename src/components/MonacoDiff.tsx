import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import * as monaco from "monaco-editor";
import { languageOf } from "../lib/monaco";

export interface DiffNavigation {
  next: () => void;
  previous: () => void;
}

interface Props {
  original: string;
  modified: string;
  path: string;
  /** 父组件通过该引用调用改动跳转 */
  navRef?: RefObject<DiffNavigation | null>;
  /** 差异计算完成后回传改动块数量 */
  onChangeCount?: (count: number) => void;
}

/** 只读的 Monaco 双栏 diff，供工作区改动与历史提交共用 */
export function MonacoDiff({ original, modified, path, navRef, onChangeCount }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onChangeCountRef = useRef(onChangeCount);
  onChangeCountRef.current = onChangeCount;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const language = languageOf(path);
    const originalModel = monaco.editor.createModel(original, language);
    const modifiedModel = monaco.editor.createModel(modified, language);

    const editor = monaco.editor.createDiffEditor(host, {
      readOnly: true,
      renderSideBySide: true,
      renderSideBySideInlineBreakpoint: 0,
      useInlineViewWhenSpaceIsLimited: false,
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 12.5,
      scrollBeyondLastLine: false,
      renderOverviewRuler: false,
      diffWordWrap: "off",
      ignoreTrimWhitespace: false,
    });
    // 先订阅再设模型，避免差异计算在 setModel 内同步完成时漏掉首次结果
    const diffListener = editor.onDidUpdateDiff(() => {
      onChangeCountRef.current?.(editor.getLineChanges()?.length ?? 0);
    });
    editor.setModel({ original: originalModel, modified: modifiedModel });
    if (navRef) {
      navRef.current = {
        next: () => editor.goToDiff("next"),
        previous: () => editor.goToDiff("previous"),
      };
    }
    editor.layout();

    return () => {
      diffListener.dispose();
      if (navRef) navRef.current = null;
      editor.dispose();
      originalModel.dispose();
      modifiedModel.dispose();
    };
  }, [original, modified, path, navRef]);

  return <div className="diff-host" ref={hostRef} />;
}
