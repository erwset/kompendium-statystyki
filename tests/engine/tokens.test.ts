/**
 * Kontrast kolorów motywu (WCAG 2.1): tekst ≥ 4,5:1, obramowanie pól ≥ 3:1.
 * Plik CSS czytany wprost z dysku.
 */
import { describe, expect, it } from 'vitest';
// Vitest nie przetwarza CSS (import ?raw daje pusty napis), a projekt nie ma typów Node —
// stąd node:fs ładowany dynamicznie, z własnym, minimalnym typem.
const fsModule = 'node:fs';
const fs: { readFileSync(path: URL, encoding: 'utf8'): string } = await import(/* @vite-ignore */ fsModule);
const tokens = fs.readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');

/** Zmienne z bloku motywu: { '--nazwa': 'wartość' }; var(--x) rozwijane w obrębie tego samego bloku. */
function themeVars(theme: 'light' | 'dark'): Record<string, string> {
  const marker = theme === 'light' ? ":root[data-theme='light'] {" : ":root[data-theme='dark'] {";
  const start = tokens.indexOf(marker);
  expect(start, `blok motywu ${theme}`).toBeGreaterThan(-1);
  const body = tokens.slice(start, tokens.indexOf('}', start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  for (const [k, v] of Object.entries(vars)) {
    const ref = /^var\((--[\w-]+)\)$/.exec(v);
    if (ref) vars[k] = vars[ref[1]];
  }
  return vars;
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('kontrast kolorów motywu', () => {
  for (const theme of ['light', 'dark'] as const) {
    const v = themeVars(theme);

    it(`${theme}: podpisy sceny w kolorach ról (tekst) ≥ 4,5:1 na tle sceny`, () => {
      // rola bez osobnego odcienia dla tekstu (--t-*) używa barwy roli (--c-*), jak robi to labelColor
      for (const role of ['blue', 'orange', 'neutral', 'accent', 'ink']) {
        const color = v[`--t-${role}`] ?? v[`--c-${role}`];
        expect(contrast(color, v['--scene-bg']), `${theme}, ${role} (${color})`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${theme}: werdykt „Jeszcze nie” i „Kusząca myśl” (--err na --err-bg) ≥ 4,5:1`, () => {
      expect(contrast(v['--err'], v['--err-bg'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v['--err'], v['--panel'])).toBeGreaterThanOrEqual(4.5);
    });

    it(`${theme}: obramowanie pól wpisywania ≥ 3:1 do tła panelu`, () => {
      expect(contrast(v['--field-border'], v['--panel'])).toBeGreaterThanOrEqual(3);
    });

    it(`${theme}: przygaszony podpis sceny (.sl-in.is-dim) nadal czytelny — tekst i pomarańczowy ≥ 3:1`, () => {
      const alpha = dimOpacity(theme);
      expect(alpha).toBeLessThan(1); // nadal przygaszony
      for (const role of ['ink', 'orange', 'blue']) {
        const color = v[`--t-${role}`] ?? v[`--c-${role}`];
        const shown = blend(color, v['--scene-bg'], alpha);
        expect(contrast(shown, v['--scene-bg']), `${theme}, ${role} przy kryciu ${alpha}`).toBeGreaterThanOrEqual(3);
      }
    });
  }
});

const sceneCss = fs.readFileSync(new URL('../../src/styles/scene.css', import.meta.url), 'utf8');

/** Krycie przygaszonego podpisu w danym motywie (reguła ogólna i ewentualna osobna dla motywu ciemnego). */
function dimOpacity(theme: 'light' | 'dark'): number {
  const general = /\n\.sl-in\.is-dim\s*\{\s*opacity:\s*([\d.]+)/.exec(sceneCss);
  const dark = /:root\[data-theme='dark'\] \.sl-in\.is-dim\s*\{\s*opacity:\s*([\d.]+)/.exec(sceneCss);
  expect(general, 'reguła .sl-in.is-dim w scene.css').not.toBeNull();
  return Number(theme === 'dark' && dark ? dark[1] : general![1]);
}

/** Kolor tekstu z kryciem `alpha` nałożony na tło. */
function blend(fg: string, bg: string, alpha: number): string {
  const ch = (h: string, i: number): number => parseInt(h.slice(i, i + 2), 16);
  return `#${[1, 3, 5]
    .map((i) => Math.round(ch(fg, i) * alpha + ch(bg, i) * (1 - alpha)).toString(16).padStart(2, '0'))
    .join('')}`;
}
