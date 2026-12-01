/**
 * Lekcja 6.5 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna), jedna oś pozioma u dołu (czas klatki) i pionowa przerywana linia `ink`
 * = prawda. Nad osią, zależnie od trybu:
 *   • jedna próba (kroki 1–2): niebieskie kropki sesji, pomarańczowa kreska średniej, pomarańczowy odcinek
 *     przedziału; w kroku 2 dzwon średnich z prób (szary) z oknem „95% średnich” wokół prawdy;
 *   • stos przedziałów (od kroku 3): każdy tydzień to pomarańczowy odcinek z kropką średniej, najnowszy na górze.
 *     Trafiony: cienki, półprzezroczysty. Chybiony: gruby, pełny, z lampką na końcu bliższym prawdy.
 *     Różnica tylko grubością, kryciem i lampką — nie odcieniem.
 *   • histogram sesji populacji (pułapka 2) i drugie średnie par tygodni (pułapka 3) w tym samym układzie.
 * Dwa układy: L_STEPS (Kroki, Piaskownica: 684×631) i L_SMALL (Pułapki 667×450, Zadania 624×470).
 * Id aktorów są stałe we wszystkich trybach.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LiveFormula, LineSeries, SceneSpec } from '../../engine/types';
import { covers, intervalOf, type Interval, type Weeks } from './model';

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const sesjiGen = (n: number): string => fmtCountCase(n, 'sesji', 'sesji');
export const sesjach = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
export const przedzialy = (n: number): string => fmtCount(n, 'przedział', 'przedziały', 'przedziałów');
export const tygodni = (n: number): string => fmtCount(n, 'tydzień', 'tygodnie', 'tygodni');
export const f2 = (x: number): string => fmtFixed(x, 2);
export const f3 = (x: number): string => fmtFixed(x, 3);
export const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;
/** Poziom ufności: „95%”. */
export const lvl = (level: number): string => `${fmtInt(level)}%`;
/** Pierwiastek z liczebności bez zbędnych zer: „7,07”, „5”. */
export const rootText = (r: number): string => fmtNum(r, 2);
/** „z 20”, ale „ze 100” (ze stu). */
export const zZe = (n: number): string => (n >= 100 && n < 200 ? 'ze' : 'z');
/** „95 ze 100”. */
export const ofCount = (k: number, n: number): string => `${fmtInt(k)} ${zZe(n)} ${fmtInt(n)}`;
/** Przedział: „od 18,86 do 21,00 ms”. */
export const ivRange = (iv: Pick<Interval, 'lo' | 'hi'>, unit = 'ms'): string => `od ${f2(iv.lo)} do ${f2(iv.hi)} ${unit}`;
/** Zapis przedziału w podpisach: „18,86–21,00 ms”. */
export const ivDash = (iv: Pick<Interval, 'lo' | 'hi'>, unit = 'ms'): string => `${f2(iv.lo)}–${f2(iv.hi)} ${unit}`;
/** Rachunek przedziału dla podpowiedzi po najechaniu. */
export const ivInfo = (label: string, iv: Interval, unit = 'ms'): string =>
  `${label}: ${f2(iv.m)} ± ${f2(iv.z)} × ${f2(iv.s)} / ${rootText(iv.root)} = ${f2(iv.m)} ± ${f2(iv.half)}, czyli ${ivDash(iv, unit)}`;

// ───────────────────────────── wzory słowne ─────────────────────────────

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

/** Wzory przedziału: błąd standardowy, połowa szerokości, końce. */
export function ivFormulas(iv: Interval, n: number, ends = true, unit = 'ms'): LiveFormula[] {
  const out: LiveFormula[] = [
    { result: term(`błąd standardowy (${unit})`, iv.se, f3(iv.se), 'blad'), expr: [term('odchylenie w próbie', iv.s, f2(iv.s), 'sesje'), '/', term(`pierwiastek z ${fmtInt(n)}`, iv.root, rootText(iv.root))] },
    { result: term(`połowa szerokości (${unit})`, iv.half, f2(iv.half), 'przedzial'), expr: [term('mnożnik przedziału', iv.z, f2(iv.z)), '×', term('błąd standardowy', iv.se, f3(iv.se), 'blad')] },
  ];
  if (ends)
    out.push(
      { result: term(`dolny koniec (${unit})`, iv.lo, f2(iv.lo), 'przedzial'), expr: [term('średnia z próby', iv.m, f2(iv.m), 'srednia'), '−', term('połowa szerokości', iv.half, f2(iv.half), 'przedzial')] },
      { result: term(`górny koniec (${unit})`, iv.hi, f2(iv.hi), 'przedzial'), expr: [term('średnia z próby', iv.m, f2(iv.m), 'srednia'), '+', term('połowa szerokości', iv.half, f2(iv.half), 'przedzial')] },
    );
  return out;
}

export function hitFormula(hits: number, count: number): LiveFormula {
  return {
    result: term('odsetek trafień', hits / count, fmtPct(hits / count), 'trafienia'),
    expr: [term('przedziały obejmujące prawdę', hits, fmtInt(hits), 'trafienia'), '/', term('wszystkie przedziały', count, fmtInt(count))],
  };
}

export function avgHalfFormula(sumHalf100: number, count: number, unit = 'ms'): LiveFormula {
  const sum = sumHalf100 / 100;
  return { result: term(`średnia połowa szerokości (${unit})`, sum / count, f3(sum / count), 'przedzial'), expr: [term('suma połówek szerokości', sum, f2(sum), 'przedzial'), '/', term('liczba przedziałów', count, fmtInt(count))] };
}

// ───────────────────────────── układy ─────────────────────────────

export interface Layout {
  cam: CameraSpec;
  axis: number;
  /** Stos przedziałów: dół i góra. */
  stack: [number, number];
  /** Wiersze podpisów u góry: prawda i licznik. */
  truthRow: number;
  counterRow: number;
  /** Lewa krawędź podpisów (x) i granica kadru do mieszczenia podpisów. */
  left: number;
  edge: number;
  /** Szerokość znaku podpisu w jednostkach sceny (przy najwęższym obszarze układu). */
  char: number;
  /** Tryb jednej próby: wiersz odcinka przedziału, wysokość dzwonu. */
  singleRow: number;
  bellH: number;
}

const cam = (vh: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: vh, viewWidth: 23.4 });

export const L_STEPS: Layout = { cam: cam(21.6), axis: -8.3, stack: [-7.8, 8.6], truthRow: 10.1, counterRow: 9.3, left: -11.4, edge: 11.5, char: 0.25, singleRow: 2.4, bellH: 6.2 };
export const L_SMALL: Layout = { cam: cam(17.6), axis: -6.4, stack: [-5.95, 6.9], truthRow: 8.25, counterRow: 7.45, left: -11.4, edge: 11.5, char: 0.29, singleRow: 2.2, bellH: 4.6 };

const X: [number, number] = [-9.5, 9.5];

// ───────────────────────────── opis obrazu ─────────────────────────────

export interface Row {
  key: string;
  lo: number;
  hi: number;
  m: number;
  /** true — obejmuje prawdę; false — chybia; null — nie wiadomo (prawda zakryta). */
  hit: boolean | null;
  info: string;
  tags?: string[];
  /** Wysokość wiersza; bez niej — pozycja w stosie według kolejności. */
  y?: number;
  opacity?: number;
  /** Pułapka 3: średnia drugiego tygodnia (rysowana jako mały romb w kolorze osi). */
  point?: number;
}

export interface Look {
  domain: [number, number];
  axisTitle: string;
  truth: { value: number; text: string; opacity?: number } | null;
  /** Sesje jednej próby (kropki nad osią). */
  dots?: { xs: ArrayLike<number>; opacity?: number } | null;
  /** Histogram sesji populacji (pułapka 2). */
  hist?: { values: ArrayLike<number>; bin: number; maxH: number } | null;
  /** Pas zaznaczający przedział na histogramie (pułapka 2). */
  band?: { lo: number; hi: number } | null;
  rows: Row[];
  /** Liczba wierszy, na którą dzielimy wysokość stosu (stały odstęp w trakcie animacji). */
  total: number;
  /** Tryb jednej próby: kreska średniej i podpisy. */
  single?: { mean: number; meanText: string; ivText: string; opacity?: number } | null;
  /** Krok 2: dzwon średnich z prób wokół prawdy i okno ± połowa; `copy` — kopia okna w drodze do średniej. */
  bell?: { center: number; se: number; half: number; label: string; opacity?: number; copy?: { x: number; y: number; h: number; opacity: number } | null } | null;
  counter?: string | null;
  /** Podpis przy wyróżnionym wierszu. */
  callout?: { key: string; text: string } | null;
  emphasize?: string[];
  caption: string;
}

const clampTo = (d: [number, number], v: number): number => Math.min(d[1], Math.max(d[0], v));

/** Wysokość wiersza j w stosie `total` wierszy (od dołu). */
export function rowY(L: Layout, j: number, total: number): number {
  const pitch = Math.min(0.55, (L.stack[1] - L.stack[0]) / Math.max(1, total));
  return L.stack[0] + (j + 0.5) * pitch;
}
const pitchOf = (L: Layout, total: number): number => Math.min(0.55, (L.stack[1] - L.stack[0]) / Math.max(1, total));

/** Podpis obok odcinka [a, b] (w jednostkach sceny): z prawej, a gdy się nie mieści — z lewej. */
function beside(L: Layout, a: number, b: number, text: string): { x: number; anchor: 'left' | 'right' } {
  const w = text.length * L.char + 0.4;
  if (b + 0.25 + w <= L.edge) return { x: b + 0.25, anchor: 'left' };
  if (a - 0.25 - w >= -L.edge) return { x: a - 0.25, anchor: 'right' };
  return { x: L.edge - 0.05, anchor: 'right' };
}

export function scene(L: Layout, look: Look): SceneSpec {
  const d = look.domain;
  const x = linearScale(d, X);
  const xc = (v: number): number => x(clampTo(d, v));
  const pitch = pitchOf(L, look.total);
  const bars: BlockItem[] = [];
  const dots: BlockItem[] = [];
  const lamps: BlockItem[] = [];
  const points: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const lines: LineSeries[] = [];
  const bg: BlockItem[] = [];
  const sess: BlockItem[] = [];

  // stos przedziałów
  const thin = Math.max(0.025, Math.min(0.07, pitch * 0.45));
  const thick = Math.max(0.05, Math.min(0.16, pitch * 0.95));
  const dotSize = Math.max(0.04, Math.min(0.2, pitch * 1.05));
  look.rows.forEach((r, j) => {
    const y = r.y ?? rowY(L, j, look.total);
    const a = xc(r.lo);
    const b = xc(r.hi);
    const op = r.opacity ?? 1;
    const tags = r.tags ?? [];
    const h = r.hit === false ? thick : r.hit === true ? thin : (thin + thick) / 2;
    const alpha = r.hit === true ? 0.45 : r.hit === false ? 1 : 0.8;
    bars.push({ key: r.key, pos: [(a + b) / 2, y, 0], size: [Math.max(0.02, b - a), h, 0.04], color: 'orange', opacity: alpha * op, tags: ['przedzial', ...tags], info: r.info });
    dots.push({ key: r.key, pos: [xc(r.m), y, 0.06], size: dotSize, color: 'orange', opacity: op, tags: ['srednia', ...tags], info: r.info });
    if (r.hit === false && look.truth) {
      const end = look.truth.value < r.lo ? a : b;
      lamps.push({ key: r.key, pos: [end, y, 0.08], size: Math.max(0.12, dotSize), color: 'orange', glow: true, opacity: op, tags: ['chybia', ...tags], info: r.info });
    }
    if (r.point !== undefined) {
      points.push({ key: r.key, pos: [xc(r.point), y, 0.1], size: [dotSize * 0.9, dotSize * 0.9, 0.04], color: 'ink', opacity: op, tags: ['druga', ...tags], info: `średnia drugiego tygodnia: ${ms(r.point)}` });
    }
  });
  if (look.callout) {
    const idx = look.rows.findIndex((r) => r.key === look.callout!.key);
    if (idx >= 0) {
      const r = look.rows[idx];
      const y = r.y ?? rowY(L, idx, look.total);
      const side = beside(L, xc(r.lo), xc(r.hi), look.callout.text);
      labels.push({ key: 'wybrany', pos: [side.x, y, 0.2], text: look.callout.text, anchor: side.anchor, color: 'orange', tags: ['wybrany'], keepLit: true });
    }
  }

  // jedna próba: kropki sesji, kreska średniej, podpisy
  if (look.dots) {
    const bin = 0.5;
    const used = new Map<number, number>();
    const step = 0.34;
    Array.from(look.dots.xs).forEach((v, i) => {
      const c = Math.round(clampTo(d, v) / bin);
      const k = used.get(c) ?? 0;
      used.set(c, k + 1);
      sess.push({ key: `s${i}`, pos: [x(c * bin), L.axis + 0.3 + k * step, 0.05], size: 0.28, color: 'blue', opacity: look.dots!.opacity ?? 1, tags: ['sesje'], info: `sesja: ${ms(v, 1)}` });
    });
  }
  if (look.single) {
    const s = look.single;
    const op = s.opacity ?? 1;
    const mx = xc(s.mean);
    lines.push({ key: 'srednia', points: [[mx, L.axis, 0.12], [mx, L.singleRow + 0.9, 0.12]], color: 'orange', width: 3, opacity: op, tags: ['srednia'] });
    labels.push({ key: 'srednia', pos: [mx, L.singleRow + 1.45, 0.2], text: s.meanText, color: 'orange', anchor: 'center', tags: ['srednia'], keepLit: true, opacity: op });
    const r = look.rows[0];
    if (r) {
      const side = beside(L, xc(r.lo), xc(r.hi), s.ivText);
      labels.push({ key: 'przedzial', pos: [side.x, L.singleRow, 0.2], text: s.ivText, anchor: side.anchor, color: 'orange', tags: ['przedzial'], keepLit: true, opacity: op });
    }
  }

  // dzwon średnich z prób i okno 95%
  if (look.bell) {
    const b = look.bell;
    const op = b.opacity ?? 1;
    const pts: Array<[number, number, number]> = [];
    const K = 120;
    for (let i = 0; i <= K; i++) {
      const v = d[0] + ((d[1] - d[0]) * i) / K;
      const zz = (v - b.center) / b.se;
      pts.push([x(v), L.axis + L.bellH * Math.exp(-0.5 * zz * zz), 0.02]);
    }
    lines.push({ key: 'dzwon', points: pts, color: 'neutral', width: 2, opacity: op, tags: ['dzwon'] });
    const a0 = xc(b.center - b.half);
    const a1 = xc(b.center + b.half);
    bg.push({ key: 'okno', pos: [(a0 + a1) / 2, L.axis + L.bellH / 2, -0.05], size: [a1 - a0, L.bellH, 0.02], color: 'orangeSoft', opacity: 0.35 * op, tags: ['okno'] });
    labels.push({ key: 'okno', pos: [(a0 + a1) / 2, L.axis + L.bellH + 0.5, 0.2], text: b.label, anchor: 'center', tags: ['okno'], keepLit: true, opacity: op });
    if (b.copy) {
      const w = a1 - a0;
      bg.push({ key: 'kopia', pos: [x(b.copy.x), b.copy.y, -0.04], size: [w, b.copy.h, 0.02], color: 'orangeSoft', opacity: b.copy.opacity, tags: ['okno'] });
    }
  }

  // histogram sesji populacji
  if (look.hist) {
    const hst = look.hist;
    const counts = new Map<number, number>();
    for (let i = 0; i < hst.values.length; i++) {
      const c = Math.floor(clampTo(d, hst.values[i]) / hst.bin);
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    const top = Math.max(1, ...counts.values());
    const w = (x(d[0] + hst.bin) - x(d[0])) * 0.9;
    for (const [c, k] of counts) {
      const h = (k / top) * hst.maxH;
      bg.push({ key: `h${c}`, pos: [x((c + 0.5) * hst.bin), L.axis + h / 2, -0.02], size: [w, h, 0.03], color: 'blue', opacity: 0.85, tags: ['sesje'], info: sesji(k) });
    }
  }
  if (look.band) {
    const a0 = xc(look.band.lo);
    const a1 = xc(look.band.hi);
    const h = (look.hist?.maxH ?? 4) + 0.6;
    bg.push({ key: 'pas', pos: [(a0 + a1) / 2, L.axis + h / 2, 0.01], size: [a1 - a0, h, 0.02], color: 'orangeSoft', opacity: 0.4, tags: ['przedzial'] });
  }

  // prawda i licznik
  if (look.truth) {
    const tx = xc(look.truth.value);
    const op = look.truth.opacity ?? 1;
    lines.push({ key: 'prawda', points: [[tx, L.axis, 0.15], [tx, L.truthRow - 0.45, 0.15]], color: 'ink', width: 2, dashed: true, opacity: op, tags: ['prawda'] });
    const w = look.truth.text.length * L.char;
    const cx = Math.min(L.edge - w / 2, Math.max(-L.edge + w / 2, tx));
    labels.push({ key: 'prawda', pos: [cx, L.truthRow, 0.2], text: look.truth.text, anchor: 'center', tags: ['prawda'], keepLit: true, opacity: op });
  }
  if (look.counter) labels.push({ key: 'licznik', pos: [L.left, L.counterRow, 0.2], text: look.counter, anchor: 'left', style: 'value', color: 'orange', tags: ['trafienia'], keepLit: true });

  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os', from: [X[0], L.axis, 0], to: [X[1], L.axis, 0], ticks: axisTicks(d, d[1] - d[0] > 12 ? 12 : 9, fmtInt), title: look.axisTitle },
    { kind: 'blocks', id: 'tlo', shape: 'box', items: bg },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: sess },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'blocks', id: 'przedzialy', shape: 'box', items: bars },
    { kind: 'blocks', id: 'srednie', shape: 'sphere', items: dots },
    { kind: 'blocks', id: 'lampki', shape: 'sphere', items: lamps, glowMinSize: L.cam.viewHeight! * 0.012 },
    { kind: 'blocks', id: 'drugie', shape: 'box', items: points },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: L.cam, actors, caption: look.caption, ...(look.emphasize ? { emphasize: look.emphasize } : {}) };
}

// ───────────────────────────── wiersze stosu ─────────────────────────────

/** Wiersze stosu: pierwsze `count` tygodni (tydzień 1 na dole), mnożnik z, prawda (null — zakryta). */
export function stackRows(w: Weeks, count: number, z: number, truth: number | null, unit = 'ms', tagsOf?: (k: number) => string[]): Row[] {
  const out: Row[] = [];
  for (let k = 0; k < count; k++) {
    const iv = intervalOf(w, k, z);
    out.push({ key: `w${k}`, lo: iv.lo, hi: iv.hi, m: iv.m, hit: truth === null ? null : covers(iv, truth), info: ivInfo(`tydzień ${fmtInt(k + 1)}`, iv, unit), ...(tagsOf ? { tags: tagsOf(k) } : {}) });
  }
  return out;
}
