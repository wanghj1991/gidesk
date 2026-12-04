export type Theme = "dark" | "light" | "contrast";

export interface ThemeMeta {
  id: Theme;
  name: string;
  hint: string;
}

export const THEMES: ThemeMeta[] = [
  { id: "dark", name: "深色", hint: "IDEA 深色（默认）" },
  { id: "light", name: "浅色", hint: "IntelliJ 浅色" },
  { id: "contrast", name: "高对比度", hint: "黑底高对比" },
];

export const MONACO_THEME: Record<Theme, string> = {
  dark: "vs-dark",
  light: "vs",
  contrast: "hc-black",
};

export interface Settings {
  theme: Theme;
}

const SETTINGS_KEY = "git-desktop:settings";
const DEFAULT_SETTINGS: Settings = { theme: "dark" };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const theme = THEMES.some((t) => t.id === parsed.theme)
      ? (parsed.theme as Theme)
      : DEFAULT_SETTINGS.theme;
    return { theme };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

export function isLight(theme: Theme): boolean {
  return theme === "light";
}
