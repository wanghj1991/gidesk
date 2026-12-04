import { open } from "@tauri-apps/plugin-dialog";
import { isMock } from "./api";

/**
 * 功能说明：弹出系统目录选择器，挑选要添加的 Git 仓库目录。
 * 入参：mockPath 浏览器预览模式下直接返回的演示路径（可选）。
 * 出参：选中目录的绝对路径；用户取消或对话框异常时返回 null。
 */
export async function pickRepoDirectory(
  mockPath = "F:/TraeWork/demo-project-2",
): Promise<string | null> {
  if (isMock) return mockPath;
  try {
    const dir = await open({
      directory: true,
      multiple: false,
      title: "选择 Git 仓库目录",
    });
    return typeof dir === "string" ? dir : null;
  } catch {
    return null;
  }
}
