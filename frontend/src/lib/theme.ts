import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark" | "system";
const KEY = "scout-theme";
const listeners = new Set<() => void>();

export function getTheme(): Theme {
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "dark" ? v : "system";
}

export function applyTheme(theme: Theme = getTheme()): void {
  const dark =
    theme === "dark" ||
    (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function setTheme(theme: Theme): void {
  localStorage.setItem(KEY, theme);
  applyTheme(theme);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Components that call this re-render when the theme changes.
export function useThemePreference(): Theme {
  return useSyncExternalStore(subscribe, getTheme);
}
