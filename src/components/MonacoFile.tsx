import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor";
import { languageOf } from "../lib/monaco";

interface Props {
  content: string;
  path: string;
}

/** 只读的 Monaco 文件查看器，用于项目文件页签 */
export function MonacoFile({ content, path }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const model = monaco.editor.createModel(content, languageOf(path));
    const editor = monaco.editor.create(host, {
      model,
      readOnly: true,
      domReadOnly: true,
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 12.5,
      scrollBeyondLastLine: false,
      renderLineHighlight: "none",
      wordWrap: "off",
      overviewRulerBorder: false,
    });

    return () => {
      editor.dispose();
      model.dispose();
    };
  }, [content, path]);

  return <div className="file-editor" ref={hostRef} />;
}
