/**
 * Układ na telefonie i tablecie (docs/PLAN-MOBILNA.md, etap 3) — kontrola stylów bez przeglądarki.
 * Pliki CSS czytane wprost z dysku i rozbierane prostym parserem na reguły z otaczającymi @media.
 *
 * Sprawdza: cele dotyku ≥ 44 px i pola ≥ 16 px na urządzeniach dotykowych, bezpieczne strefy,
 * ramki przewijane w bok dla szerokich elementów, zapas dla przeglądarek bez svh/dvh,
 * brak treści dostępnej tylko po najechaniu myszą i brak zmian dla okien szerszych niż 1180 px.
 * Oraz pomocnik scrollIntoStrip (przewijanie paska zakładek / kropek) na atrapach elementów.
 */
import { describe, expect, it } from 'vitest';
import { scrollIntoStrip, type StripLike } from '../../src/engine/stepsView';

// Vitest nie przetwarza CSS (import ?raw daje pusty napis), a projekt nie ma typów Node —
// stąd node:fs ładowany dynamicznie, z własnym, minimalnym typem (jak w tokens.test.ts).
const fsModule = 'node:fs';
const fs: { readFileSync(path: URL, encoding: 'utf8'): string } = await import(/* @vite-ignore */ fsModule);

/** Pliki stylów powłoki i silnika (pwa.css należy do osobnej części pracy). */
const FILES = ['base.css', 'shell.css', 'scene.css', 'player.css', 'tasks.css', 'tools.css'] as const;
const css: Record<string, string> = Object.fromEntries(FILES.map((f) => [f, fs.readFileSync(new URL(`../../src/styles/${f}`, import.meta.url), 'utf8')]));

interface Rule {
  file: string;
  /** Warunki otaczających @media (od zewnątrz), puste = reguła zawsze aktywna. */
  media: string[];
  selectors: string[];
  decls: Array<[string, string]>;
}

/** Minimalny parser: komentarze precz, zagnieżdżone bloki @media, reguły „selektory { deklaracje }". */
function parse(file: string, text: string): Rule[] {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  let i = 0;
  function block(media: string[]): void {
    while (i < src.length) {
      const open = src.indexOf('{', i);
      const close = src.indexOf('}', i);
      if (close !== -1 && (open === -1 || close < open)) {
        i = close + 1;
        return;
      }
      if (open === -1) return;
      const head = src.slice(i, open).trim();
      i = open + 1;
      if (head.startsWith('@media')) {
        block([...media, head.slice(6).trim()]);
      } else if (head.startsWith('@keyframes') || head.startsWith('@supports')) {
        // klatki animacji pomijamy w całości (zagnieżdżone bloki „from {…} to {…}")
        let depth = 1;
        while (i < src.length && depth > 0) {
          if (src[i] === '{') depth += 1;
          else if (src[i] === '}') depth -= 1;
          i += 1;
        }
      } else {
        const end = src.indexOf('}', i);
        const body = src.slice(i, end);
        i = end + 1;
        const decls = body
          .split(';')
          .map((d) => d.trim())
          .filter((d) => d.includes(':'))
          .map((d): [string, string] => {
            const k = d.indexOf(':');
            return [d.slice(0, k).trim(), d.slice(k + 1).trim()];
          });
        rules.push({ file, media, selectors: head.split(',').map((s) => s.trim().replace(/\s+/g, ' ')), decls });
      }
    }
  }
  block([]);
  return rules;
}

const rules = FILES.flatMap((f) => parse(f, css[f]));
const isCoarse = (r: Rule): boolean => r.media.some((m) => m.includes('pointer: coarse'));

/** Największa wartość w px, jaką reguła daje własności (obsługuje 44px, max(16px, 1em), calc(46px + env(...))). */
function pxOf(value: string): number {
  const nums = [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : NaN;
}

/** Wartość własności dla selektora w regułach spełniających warunek (ostatnia wygrywa, jak w kaskadzie). */
function valueFor(selector: string, prop: string, where: (r: Rule) => boolean): string | undefined {
  let out: string | undefined;
  for (const r of rules) {
    if (!where(r) || !r.selectors.includes(selector)) continue;
    for (const [k, v] of r.decls) if (k === prop) out = v;
  }
  return out;
}

describe('dotyk: cele co najmniej 44 px, pola co najmniej 16 px', () => {
  const targets: Array<[string, string]> = [
    ['.btn', 'min-height'],
    ['.btn-small', 'min-height'],
    ['.head-btn', 'min-height'],
    ['.tab', 'min-height'],
    ['.dot', 'height'],
    ['.dot', 'width'],
    ['.side-item', 'min-height'],
    ['.seg-item span', 'min-height'],
    ['.ctl-toggle-label', 'min-height'],
    ['.toc-item', 'min-height'],
    ['.toc-part-head', 'min-height'],
    ['.opt', 'min-height'],
    ['.seed-field', 'min-height'],
    ['.speed-field', 'min-height'],
    ['.dual', 'height'],
    [".ctl-switch", 'height'],
  ];
  it.each(targets)('%s → %s ≥ 44 px (lub ≥ 28 px dla przełącznika) przy @media (pointer: coarse)', (sel, prop) => {
    const selector = sel === '.ctl-switch' ? "input[type='checkbox'].ctl-switch" : sel;
    const v = valueFor(selector, prop, isCoarse);
    expect(v, `${selector} { ${prop} } w bloku pointer: coarse`).toBeDefined();
    expect(pxOf(v!)).toBeGreaterThanOrEqual(sel === '.ctl-switch' ? 28 : 44);
  });

  it('suwak ma pole dotyku 44 px i uchwyt co najmniej 22 px', () => {
    const range = "input[type='range']:not(.dual-input)";
    expect(pxOf(valueFor(range, 'height', isCoarse) ?? '')).toBeGreaterThanOrEqual(44);
    expect(pxOf(valueFor(`${range}::-webkit-slider-thumb`, 'width', isCoarse) ?? '')).toBeGreaterThanOrEqual(22);
    expect(pxOf(valueFor(`${range}::-moz-range-thumb`, 'width', isCoarse) ?? '')).toBeGreaterThanOrEqual(22);
  });

  it.each([".field", "input[type='text']", "input[type='number']", "input[type='search']", 'select', 'textarea'])(
    '%s: czcionka co najmniej 16 px na ekranie dotykowym',
    (sel) => {
      const v = valueFor(sel, 'font-size', isCoarse);
      expect(v, `${sel} { font-size }`).toBeDefined();
      expect(pxOf(v!)).toBeGreaterThanOrEqual(16);
    },
  );

  it('żadna reguła dla dotyku nie zmniejsza czcionki pól poniżej 16 px', () => {
    for (const r of rules.filter(isCoarse)) {
      if (!r.selectors.some((s) => /field|input|select|textarea/.test(s))) continue;
      for (const [k, v] of r.decls) if (k === 'font-size' && v.endsWith('px')) expect(pxOf(v), r.selectors.join(', ')).toBeGreaterThanOrEqual(16);
    }
  });
});

describe('bezpieczne strefy i pasek kroków przy dolnej krawędzi', () => {
  const uses = (sel: string, inset: string): boolean =>
    rules.some((r) => r.selectors.includes(sel) && r.decls.some(([, v]) => v.includes(`env(safe-area-inset-${inset})`)));

  it.each<[string, string]>([
    ['.app-head', 'top'],
    ['.app-head', 'left'],
    ['.app-head', 'right'],
    ['.app-body', 'left'],
    ['.app-body', 'right'],
    ['.steps-bar', 'bottom'],
    ['.toc', 'bottom'],
    ['.page', 'bottom'],
    ['.tab-sciaga', 'bottom'],
    ['.tab-piaskownica', 'bottom'],
  ])('%s odsuwa się od krawędzi: env(safe-area-inset-%s)', (sel, inset) => {
    expect(uses(sel, inset)).toBe(true);
  });

  it('w układzie „stos” pasek kroków jest ostatnim wierszem siatki o wysokości ekranu, a scena zajmuje ok. 40% wysokości', () => {
    const stack = (r: Rule): boolean => r.media.some((m) => m.includes('min-height: 561px'));
    expect(valueFor('.steps', 'height', stack)).toBe('100%');
    expect(valueFor('.steps-bar', 'grid-row', stack)).toBe('3');
    expect(valueFor('.steps-card', 'overflow-y', stack)).toBe('auto');
    const rows = rules.filter((r) => stack(r) && r.selectors.includes('.steps')).flatMap((r) => r.decls.filter(([k]) => k === 'grid-template-rows').map(([, v]) => v));
    expect(rows.some((v) => /\b4[0-5]svh\b/.test(v)), 'wysokość sceny w svh').toBe(true);
  });

  it('telefon poziomo: scena po lewej na całą wysokość, karta po prawej przewijana osobno', () => {
    const land = (r: Rule): boolean => r.media.some((m) => m.includes('orientation: landscape') && m.includes('max-height: 560px'));
    expect(valueFor('.steps-scene', 'grid-row', land)).toBe('1 / -1');
    expect(valueFor('.steps-card', 'grid-column', land)).toBe('2');
    expect(valueFor('.steps-card', 'overflow-y', land)).toBe('auto');
  });
});

describe('szerokie elementy w ramce przewijanej w bok', () => {
  it.each(['.scroll-x', '.katex-display', '.code-pre', '.sym-tex', '.formula', '.stage-overlays'])('%s: overflow-x / overflow = auto', (sel) => {
    const ok = rules.some((r) => r.selectors.includes(sel) && r.decls.some(([k, v]) => (k === 'overflow-x' || k === 'overflow') && v === 'auto'));
    expect(ok).toBe(true);
  });

  it('pasek kropek, zakładki i lista pułapek przewijają się w bok na telefonie', () => {
    for (const sel of ['.steps-bar > .dots', '.tabs', '.side-list']) {
      const ok = rules.some((r) => r.media.length > 0 && r.selectors.includes(sel) && r.decls.some(([k, v]) => k === 'overflow-x' && v === 'auto'));
      expect(ok, sel).toBe(true);
    }
  });

  it('siatki kafelków na stronie startowej nie wymuszają kolumny szerszej niż ekran', () => {
    for (const sel of ['.pilot-list', '.howto']) {
      const v = valueFor(sel, 'grid-template-columns', (r) => r.media.length === 0) ?? '';
      expect(v, sel).toMatch(/minmax\(min\(\d+px, 100%\)/);
    }
  });
});

describe('zgodność ze starszymi przeglądarkami i z komputerem', () => {
  it('każda wartość w svh/dvh/lvh ma tuż przed sobą zapas w vh dla tej samej własności', () => {
    for (const r of rules) {
      r.decls.forEach(([k, v], i) => {
        if (!/\d(s|d|l)vh\b/.test(v)) return;
        const prev = r.decls[i - 1];
        expect(prev?.[0], `${r.file}: ${r.selectors.join(', ')} { ${k} }`).toBe(k);
        expect(prev?.[1]).toMatch(/\dvh\b/);
      });
    }
  });

  it('żadna reguła nie pokazuje treści tylko po najechaniu myszą (:hover nie zmienia display/visibility)', () => {
    for (const r of rules) {
      if (!r.selectors.some((s) => s.includes(':hover'))) continue;
      for (const [k] of r.decls) expect(['display', 'visibility'], `${r.file}: ${r.selectors.join(', ')}`).not.toContain(k);
    }
  });

  it('progi szerokości nie dotykają okien szerszych niż 1180 px (wygląd na komputerze bez zmian)', () => {
    for (const r of rules) {
      for (const m of r.media) {
        for (const q of m.matchAll(/max-width:\s*(\d+)px/g)) expect(Number(q[1]), `${r.file}: @media ${m}`).toBeLessThanOrEqual(1180);
      }
    }
  });

  it('przycisk „⋯” i licznik odtwarzania są ukryte poza zwartym paskiem telefonu', () => {
    expect(valueFor('.bar-more', 'display', (r) => r.media.length === 0)).toBe('none');
    expect(valueFor('.bar-count', 'display', (r) => r.media.length === 0)).toBe('none');
    expect(valueFor('.bar-more', 'display', (r) => r.media.some((m) => m.includes('max-width: 600px')))).toBe('inline-flex');
  });
});

describe('scrollIntoStrip — przewijanie paska w bok', () => {
  /** Atrapa paska: szerokość 300 px od x = 0, treść 1000 px. */
  function strip(scrollLeft = 0): StripLike & { scrollLeft: number } {
    return { scrollLeft, scrollWidth: 1000, clientWidth: 300, getBoundingClientRect: () => ({ left: 0, right: 300 }) };
  }
  const item = (left: number, right: number) => ({ getBoundingClientRect: () => ({ left, right }) });

  it('element widoczny w całości — pasek stoi', () => {
    const s = strip(100);
    scrollIntoStrip(s, item(20, 120));
    expect(s.scrollLeft).toBe(100);
  });

  it('element wystaje w prawo — pasek przesuwa się o brakującą część i zapas', () => {
    const s = strip(0);
    scrollIntoStrip(s, item(250, 340), 8);
    expect(s.scrollLeft).toBe(340 - 300 + 8);
  });

  it('element wystaje w lewo — pasek cofa się', () => {
    const s = strip(200);
    scrollIntoStrip(s, item(-50, 40), 8);
    expect(s.scrollLeft).toBe(200 - 50 - 8);
  });

  it('pasek mieści całą treść — nic nie przewija', () => {
    const s = { ...strip(0), scrollWidth: 300 };
    scrollIntoStrip(s, item(400, 500));
    expect(s.scrollLeft).toBe(0);
  });
});
