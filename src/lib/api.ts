import { api as tauriApi } from "./ipc";
import { mockApi } from "./mock";

const IS_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** 浏览器里直接预览界面时使用模拟数据，Tauri 运行时走真实后端 */
export const api = IS_TAURI ? tauriApi : mockApi;
export const isMock = !IS_TAURI;
