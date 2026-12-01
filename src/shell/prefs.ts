/**
 * Ustawienia wyglądu zapamiętywane w przeglądarce: motyw jasny/ciemny i „ogranicz animacje".
 * Obowiązują jako atrybuty data-theme i data-motion na <html>; każda zmiana jest rozgłaszana
 * zdarzeniem na window ('themechange', 'motionchange'), żeby scena mogła przemalować kolory.
 */

export type Theme = 'light' | 'dark';
export type Motion = 'full' | 'reduced';

const THEME_KEY = 'kompendium.motyw';
const MOTION_KEY = 'kompendium.animacje';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // magazyn zablokowany — zostają ustawienia systemowe
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // brak zapisu nie jest błędem: ustawienie działa do końca wizyty
  }
}

function systemPrefers(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function getMotion(): Motion {
  return document.documentElement.dataset.motion === 'reduced' ? 'reduced' : 'full';
}

export function setTheme(theme: Theme, remember = true): void {
  document.documentElement.dataset.theme = theme;
  if (remember) write(THEME_KEY, theme);
  window.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
}

export function setMotion(motion: Motion, remember = true): void {
  document.documentElement.dataset.motion = motion;
  if (remember) write(MOTION_KEY, motion);
  window.dispatchEvent(new CustomEvent('motionchange', { detail: motion }));
}

/** Ustawia atrybuty przy starcie: zapamiętany wybór, a gdy go nie ma — preferencje systemu. */
export function initPrefs(): void {
  const theme = read(THEME_KEY);
  const motion = read(MOTION_KEY);
  setTheme(theme === 'dark' || theme === 'light' ? theme : systemPrefers('(prefers-color-scheme: dark)') ? 'dark' : 'light', false);
  setMotion(
    motion === 'reduced' || motion === 'full' ? motion : systemPrefers('(prefers-reduced-motion: reduce)') ? 'reduced' : 'full',
    false,
  );
}

/** Drobne ustawienia powłoki (np. zwinięty spis treści) — zwykłe napisy pod własnym kluczem. */
export function readSetting(key: string): string | null {
  return read(`kompendium.${key}`);
}

export function writeSetting(key: string, value: string): void {
  write(`kompendium.${key}`, value);
}
