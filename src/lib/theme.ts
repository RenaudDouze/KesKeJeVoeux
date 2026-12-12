export type ThemePreference = "system" | "light" | "dark";

const KEY = "kkjv:theme";

export function getThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(KEY);
    // "system" est le repli : toute autre valeur stockée (absente, invalide)
    // y mène aussi, inutile de la tester explicitement.
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(pref: ThemePreference): void {
  if (pref === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", pref);
}

export function setThemePreference(pref: ThemePreference): void {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    // storage unavailable, theme just won't persist across reloads
  }
  applyTheme(pref);
}
