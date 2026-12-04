// One theme for the whole app. The saved choice wins; with none saved the app follows the computer's setting.
// The theme lives on <html data-theme>, so every page (login included) and index.css read the same value.
const STORAGE_KEY = "omni-theme";

export function getInitialTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // storage blocked (private window): fall back to the system setting
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // not saved, the toggle still works for this visit
  }
}
