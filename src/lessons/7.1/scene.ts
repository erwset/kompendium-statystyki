/**
 * Lekcja 7.1 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Układ sceny głównej (kamera przestrzenna):
 *   z przodu (z = 2) — „tablica” z dwoma rzędami klocków-sesji nad wspólną osią czasu klatki:
 *     górny rząd „przed” (niebieski), dolny „po” (pomarańczowy), znaczniki miar i klamra różnicy;
 *   w głębi (z = −3), wyżej — histogram „różnic z tasowań” z osią różnicy; każde tasowanie to klocek
 *     (przy wielu tasowaniach jeden klocek oznacza 10 albo 100 tasowań).
 * Klocek sesji ma zawsze ten sam klucz (`s<numer>`) — przy tasowaniu skacze między rzędami, a jego
 * położenie w poziomie (wartość) się nie zmienia.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, FormulaTerm, FormulaToken, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { WEEKDAY_NAMES, HARDWARE } from '../../world';
import { PERCENTILE, measureOf, pick, type Measure } from './model';

// ───────────────────────────── drobne narzędzia ─────────────────────────────

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;
export const ease = (p: number): number => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
export const lerp3 = (a: Vec3, b: Vec3, p: number): Vec3 => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];

/** Odmiany. */
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const tasowan = (n: number): string => fmtCount(n, 'tasowanie', 'tasowania', 'tasowań');
export const eksperymentow = (n: number): string => fmtCount(n, 'eksperyment', 'eksperymenty', 'eksperymentów');
export const klockow = (n: number): string => fmtCount(n, 'klocek', 'klocki', 'klocków');
/** Dopełniacz: „z 1 tasowania”, „z 10 000 tasowań”. */
export const tasowanGen = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'tasowania' : 'tasowań'}`;
/** Milisekundy: „21,08 ms”. */
export const ms = (x: number, digits = 2): string => `${fmtFixed(x, digits)} ms`;
/** Różnica ze znakiem: „−1,79 ms”, „+0,31 ms”. */
export const msSigned = (x: number, digits = 2): string => `${fmtSigned(x, digits)} ms`;

/** „95. percentyl” — nazwa miary z poziomem z model.ts. */
const P_NAME = `${fmtInt(PERCENTILE)}. percentyl`;

/** Nazwy miar w potrzebnych przypadkach. */
export const MEASURE_TEXT: Record<Measure, { name: string; gen: string; acc: string; plural: string; short: string }> = {
  mean: { name: 'średnia', gen: 'średniej', acc: 'średnią', plural: 'średnich', short: 'średnia' },
  median: { name: 'mediana', gen: 'mediany', acc: 'medianę', plural: 'median', short: 'mediana' },
  p95: { name: P_NAME, gen: `${P_NAME}a`, acc: P_NAME, plural: `${P_NAME}i`, short: `p${PERCENTILE}` },
};

/**
 * Mieszanka dwóch układów klocków w chwili p ∈ [0, 1]: wspólne klucze jadą po prostej,
 * klocki tylko ze „skąd” gasną, tylko z „dokąd” — pojawiają się. (Kopia z lekcji 2.1.)
 */
export function mixBlocks(from: BlockItem[], to: BlockItem[], p: number): BlockItem[] {
  if (p <= 0) return from;
  if (p >= 1) return to;
  const target = new Map<string | number, BlockItem>();
  for (const it of to) target.set(it.key, it);
  const seen = new Set<string | number>();
  const out: BlockItem[] = [];
  const size3 = (s: Vec3 | number): Vec3 => (typeof s === 'number' ? [s, s, s] : s);
  for (const a of from) {
    const b = target.get(a.key);
    if (b) {
      seen.add(a.key);
      out.push({ ...b, pos: lerp3(a.pos, b.pos, p), size: lerp3(size3(a.size), size3(b.size), p), opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, p) });
    } else {
      out.push({ ...a, opacity: (a.opacity ?? 1) * (1 - p) });
    }
  }
  for (const b of to) if (!seen.has(b.key)) out.push({ ...b, opacity: (b.opacity ?? 1) * p });
  return out;
}

/** „a − b” we wzorze; ujemne b w nawiasie, żeby nie pisać „− −1,89”. */
export function minus(a: FormulaTerm, b: FormulaTerm): FormulaToken[] {
  return b.value < 0 ? [a, '−', '(', b, ')'] : [a, '−', b];
}

// ───────────────────────────── tablica z przodu ─────────────────────────────

export interface FrontFrame {
  x0: number;
  x1: number;
  z: number;
  /** Wysokość osi wartości. */
  axisY: number;
  /** Podstawa rzędu „po” i rzędu „przed”. */
  afterBase: number;
  beforeBase: number;
  /** Podstawa „puli” (wszystkie klocki razem, w trakcie tasowania). */
  poolBase: number;
  /** Największa wysokość stosu w rzędzie. */
  stackMax: number;
  /** Bok klocka. */
  block: number;
}

export const FRONT: FrontFrame = { x0: -6.2, x1: 10.2, z: 2, axisY: 0, afterBase: 0.32, beforeBase: 3.55, poolBase: 1.0, stackMax: 1.75, block: 0.34 };

/** Oś wartości: okrągłe granice z zapasem (co 2 ms). */
export function valueDomain(values: ArrayLike<number>): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    lo = Math.min(lo, values[i]);
    hi = Math.max(hi, values[i]);
  }
  const step = hi - lo > 40 ? 10 : hi - lo > 20 ? 4 : 2;
  return [Math.floor((lo - 0.3) / step) * step, Math.ceil((hi + 0.3) / step) * step];
}

export function valueX(frame: FrontFrame, domain: [number, number]): (v: number) => number {
  return linearScale(domain, [frame.x0, frame.x1]);
}

/**
 * Położenia klocków w „wykresie kropkowym”: kolumna = przedział wartości o szerokości klocka,
 * klocki z tej samej kolumny stoją jeden na drugim (w kolejności numerów sesji).
 * `rows[i]` — podstawa rzędu, w którym stoi sesja i. Wysoki stos ściska się do `stackMax`.
 */
export function dotPlot(values: ArrayLike<number>, rows: ArrayLike<number>, frame: FrontFrame, domain: [number, number]): { pos: Vec3[]; size: number } {
  const x = valueX(frame, domain);
  const pitch = frame.block * 1.04;
  const col = (v: number): number => Math.round((x(v) - frame.x0) / pitch);
  const counts = new Map<string, number>();
  let tallest = 1;
  for (let i = 0; i < values.length; i++) {
    const key = `${rows[i]}|${col(values[i])}`;
    const c = (counts.get(key) ?? 0) + 1;
    counts.set(key, c);
    tallest = Math.max(tallest, c);
  }
  const rise = Math.min(pitch, frame.stackMax / tallest);
  const size = Math.min(frame.block, rise / 1.04);
  const rank = new Map<string, number>();
  const pos: Vec3[] = [];
  for (let i = 0; i < values.length; i++) {
    const c = col(values[i]);
    const key = `${rows[i]}|${c}`;
    const r = rank.get(key) ?? 0;
    rank.set(key, r + 1);
    pos.push([x(values[i]), rows[i] + size / 2 + r * rise, frame.z]);
  }
  return { pos, size };
}

export interface SessionInfo {
  hardware?: ArrayLike<number>;
  weekday?: ArrayLike<number>;
}

export interface FrontOptions {
  values: ArrayLike<number>;
  perGroup: number;
  /** Bieżący przydział etykiet (0 = „przed”, 1 = „po”); null = klocki bez kolorów w jednej puli. */
  labels: ArrayLike<number> | null;
  /** Czy etykiety są prawdziwe (podpisy rzędów) czy z tasowania. */
  shuffled?: boolean;
  /** Pokaż znaczniki miary i klamrę różnicy. */
  marks?: boolean;
  measure?: Measure;
  /** Klocki bez kolorów (np. „etykiety nic nie znaczą”). */
  neutral?: boolean;
  /** Etykiety rzędów ze znakiem zapytania (głos sceptyka). */
  doubt?: boolean;
  domain: [number, number];
  frame?: FrontFrame;
  info?: SessionInfo;
  /** Przezroczystość klocków (animacje). */
  opacity?: number;
}

const HW_NAME = (k: number): string => HARDWARE[k]?.name ?? '';

export function sessionInfo(i: number, perGroup: number, v: number, info?: SessionInfo): string {
  const parts = [`sesja ${fmtInt(i + 1)} (${i < perGroup ? 'przed' : 'po'} wdrożeniem): ${ms(v, 1)}`];
  if (info?.hardware) parts.push(`sprzęt ${HW_NAME(info.hardware[i])}`);
  if (info?.weekday) parts.push(WEEKDAY_NAMES[info.weekday[i]]);
  return parts.join(', ');
}

/** Klocki sesji: w rzędach według etykiet albo (labels = null) w jednej puli. */
export function sessionBlocks(o: FrontOptions): BlockItem[] {
  const frame = o.frame ?? FRONT;
  const n = o.values.length;
  const rows = new Float64Array(n);
  for (let i = 0; i < n; i++) rows[i] = o.labels === null ? frame.poolBase : o.labels[i] === 0 ? frame.beforeBase : frame.afterBase;
  const { pos, size } = dotPlot(o.values, rows, frame, o.domain);
  const out: BlockItem[] = [];
  for (let i = 0; i < n; i++) {
    const g = o.labels === null ? -1 : o.labels[i];
    const color: Color = o.neutral || g < 0 ? 'neutral' : g === 0 ? 'blue' : 'orange';
    const tags = ['sesje', g === 0 ? 'grupa-przed' : g === 1 ? 'grupa-po' : 'pula', i < o.perGroup ? 'byla-przed' : 'byla-po'];
    out.push({
      key: `s${i}`,
      pos: pos[i],
      size,
      color,
      opacity: o.opacity,
      tags,
      info: sessionInfo(i, o.perGroup, o.values[i], o.info) + (o.shuffled && g >= 0 ? `; po tasowaniu w grupie „${g === 0 ? 'przed' : 'po'}”` : ''),
    });
  }
  return out;
}

/** Wysokość górnej krawędzi stosu w rzędzie (do ustawienia znaczników). */
const ROW_TOP = (frame: FrontFrame, base: number): number => base + frame.stackMax + 0.05;

export interface FrontMarks {
  lines: LineSeries[];
  labels: LabelItem[];
  /** Pokazana miara „przed”, „po” i różnica (liczby z ekranu). */
  before: number;
  after: number;
}

/**
 * Znaczniki miary w obu rzędach i klamra różnicy między nimi. Podpis klamry stoi za jej końcem przy „przed”,
 * podpis miary „po” — po drugiej stronie kreski „po”: nic na siebie nie wchodzi.
 */
export function frontMarks(o: FrontOptions, shown: { before: number; after: number; diff: number }): FrontMarks {
  const frame = o.frame ?? FRONT;
  const measure = o.measure ?? 'mean';
  const x = valueX(frame, o.domain);
  const xb = x(shown.before);
  const xa = x(shown.after);
  const name = MEASURE_TEXT[measure].short;
  const z = frame.z + 0.3;
  const braceY = (ROW_TOP(frame, frame.afterBase) + frame.beforeBase) / 2 + 0.1;
  const lines: LineSeries[] = [
    { key: 'miara-przed', points: [[xb, frame.beforeBase - 0.12, z], [xb, ROW_TOP(frame, frame.beforeBase), z]], color: 'blue', width: 3, tags: ['miara-przed'] },
    { key: 'miara-po', points: [[xa, frame.afterBase - 0.12, z], [xa, ROW_TOP(frame, frame.afterBase), z]], color: 'orange', width: 3, tags: ['miara-po'] },
    { key: 'klamra', points: [[xb, braceY, z], [xa, braceY, z]], color: 'ink', width: 2.5, tags: ['roznica'] },
    { key: 'klamra-l', points: [[xb, braceY - 0.18, z], [xb, braceY + 0.18, z]], color: 'ink', width: 2.5, tags: ['roznica'] },
    { key: 'klamra-p', points: [[xa, braceY - 0.18, z], [xa, braceY + 0.18, z]], color: 'ink', width: 2.5, tags: ['roznica'] },
  ];
  const right = xa >= xb; // „po” na prawo od „przed”
  // Podpis klamry stoi za jej końcem przy „przed”, a podpis miary „po” — po drugiej stronie kreski „po”: oba leżą
  // prawie na tej samej wysokości, więc po jednej stronie weszłyby na siebie. Gdy „po” jest na lewo od „przed”,
  // a za prawym końcem klamry brakuje miejsca na napis, podpis klamry zostaje po lewej, a podpis „po” idzie w prawo.
  const DIFF_LABEL_WIDTH = 4.4; // szacunek szerokości napisu „różnica −1,80 ms” w jednostkach sceny (ok. 135 px)
  const diffOnRight = !right && xb + 0.25 + DIFF_LABEL_WIDTH <= frame.x1 + 0.6;
  const poRight = right || !diffOnRight;
  const poText = `${name} ${ms(shown.after)}`;
  // Kreska „po” tuż przy prawym końcu osi (np. 95. percentyl): napis w prawo wyszedłby poza kadr, więc cofamy go
  // w lewo o tyle, ile trzeba — ale nie dalej niż do kreski „przed”, za którą stoi podpis klamry.
  const PO_LABEL_WIDTH = poText.length * 0.29 + 0.5; // szacunek szerokości napisu w jednostkach sceny
  const poX = poRight ? Math.max(Math.min(xa + 0.15, frame.x1 + 0.4 - PO_LABEL_WIDTH), Math.min(xa + 0.15, xb)) : xa - 0.15;
  const labels: LabelItem[] = [
    { key: 'miara-przed', pos: [xb, ROW_TOP(frame, frame.beforeBase) + 0.12, z], text: `${name} ${ms(shown.before)}`, style: 'value', color: 'blue', anchor: 'bottom', tags: ['miara-przed'] },
    {
      key: 'miara-po',
      pos: [poX, ROW_TOP(frame, frame.afterBase) + 0.22, z],
      text: poText,
      style: 'value',
      color: 'orange',
      anchor: poRight ? 'left' : 'right',
      tags: ['miara-po'],
    },
    {
      key: 'roznica',
      pos: diffOnRight ? [xb + 0.25, braceY, z] : [Math.min(xa, xb) - 0.25, braceY, z],
      text: `różnica ${msSigned(shown.diff)}`,
      style: 'value',
      anchor: diffOnRight ? 'left' : 'right',
      tags: ['roznica'],
    },
  ];
  return { lines, labels, before: shown.before, after: shown.after };
}

/** Podpisy rzędów i oś wartości. */
export function frontFrameActors(o: FrontOptions, builds: readonly [string, string]): ActorSpec[] {
  const frame = o.frame ?? FRONT;
  const z = frame.z;
  const pooled = o.labels === null;
  const q = o.doubt ? '?' : '';
  const rowText = (g: 0 | 1): string => {
    const base = g === 0 ? `przed${q}` : `po${q}`;
    if (o.shuffled) return `„${base}” losowo`;
    // głos sceptyka bez numeru buildu: „przed? (build 1.4)” wychodził poza lewą krawędź kadru (build zna już poprzedni krok)
    if (o.doubt) return `„${base}”`;
    return `${base} (build ${builds[g]})`;
  };
  // podpisy rzędów tuż przy lewym końcu osi: „przed (build 1.4)” sięga niemal do lewej krawędzi kadru
  const gap = 0.15;
  const labels: LabelItem[] = pooled
    ? [{ key: 'rzad-pula', pos: [frame.x0 - gap, frame.poolBase + 0.5, z], text: 'wszystkie sesje', style: 'title', anchor: 'right', tags: ['pula'] }]
    : [
        { key: 'rzad-przed', pos: [frame.x0 - gap, frame.beforeBase + 0.55, z], text: rowText(0), style: 'title', color: o.neutral ? undefined : 'blue', anchor: 'right', tags: ['grupa-przed'] },
        { key: 'rzad-po', pos: [frame.x0 - gap, frame.afterBase + 0.55, z], text: rowText(1), style: 'title', color: o.neutral ? undefined : 'orange', anchor: 'right', tags: ['grupa-po'] },
      ];
  return [
    {
      kind: 'axis',
      id: 'os-wartosci',
      from: [frame.x0, frame.axisY, z],
      to: [frame.x1, frame.axisY, z],
      ticks: axisTicks(o.domain, 8, (v) => fmtNum(v)),
      title: 'czas klatki w sesji (ms)',
    },
    { kind: 'labels', id: 'rzedy', items: labels },
  ];
}

// ───────────────────────────── histogram różnic z tasowań ─────────────────────────────

export interface HistFrame {
  x0: number;
  x1: number;
  y0: number;
  z: number;
  /** Najwyższy stos (jednostki sceny). */
  maxHeight: number;
  /** Ile klocków najwyżej w stosie. */
  maxStack: number;
}

export const HIST: HistFrame = { x0: -8.2, x1: 8.8, y0: 8.0, z: -3, maxHeight: 6.0, maxStack: 12 };

/** Okrągłe pół-szerokości osi różnicy (ms). */
const HALF_STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50];

/** Pół-szerokość osi: najmniejsza okrągła wartość mieszcząca `need` z zapasem. */
export function niceHalf(need: number): number {
  for (const h of HALF_STEPS) if (h >= need) return h;
  return Math.ceil(need / 10) * 10;
}

export interface Bins {
  /** Szerokość przedziału (ms). Krawędzie leżą w wielokrotnościach w — zero zawsze jest krawędzią. */
  w: number;
  /** Pół-szerokość osi (ms). */
  half: number;
  /** Numer przedziału ±|zaobserwowana| (krawędzie): skrajne są przedziały j < −edge i j ≥ edge; null — granica nie leży na krawędzi. */
  edge: number | null;
}

/**
 * Przedziały histogramu. Gdy się da, szerokość jest tak dobrana, żeby ±|różnica zaobserwowana| były
 * krawędziami — wtedy klocki „co najmniej tak skrajne” to całe przedziały i można je wyróżnić.
 */
export function makeBins(half: number, observed: number | null): Bins {
  const w0 = half / 16;
  if (observed === null || Math.abs(observed) < w0 / 2) return { w: w0, half, edge: null };
  const m = Math.max(1, Math.round(Math.abs(observed) / w0));
  return { w: Math.abs(observed) / m, half, edge: m };
}

/** Ile klocków przypada na jeden klocek histogramu, żeby najwyższy stos miał najwyżej `maxStack` klocków. */
export function histUnit(peak: number, maxStack: number): number {
  for (const u of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) if (peak / u <= maxStack) return u;
  return 10_000;
}

/**
 * Numer przedziału różnicy d. Przedziały są lustrzane względem zera: po prawej [k·w, (k+1)·w),
 * po lewej (−(k+1)·w, −k·w]. Dzięki temu różnica równa dokładnie −|prawdziwa| ląduje w wyróżnionym
 * przedziale, tak jak +|prawdziwa| — a test liczy obie jako „co najmniej tak skrajne” (remisy przy medianie).
 */
export function binIndex(d: number, w: number): number {
  return d >= 0 ? Math.floor(d / w + 1e-9) : -Math.floor(-d / w + 1e-9) - 1;
}

/** Liczebności przedziałów dla pierwszych `count` różnic (klucz = numer przedziału). */
export function binCountsOf(diffs: ArrayLike<number>, count: number, bins: Bins): Map<number, number> {
  const out = new Map<number, number>();
  const n = Math.min(count, diffs.length);
  for (let i = 0; i < n; i++) {
    const j = binIndex(diffs[i], bins.w);
    out.set(j, (out.get(j) ?? 0) + 1);
  }
  return out;
}

export type Tail = 'none' | 'two' | 'left';

export interface HistOptions {
  diffs: ArrayLike<number>;
  /** Ile pierwszych różnic jest już na histogramie. */
  count: number;
  bins: Bins;
  frame?: HistFrame;
  /** Jeden klocek = tyle tasowań (domyślnie dobierane do najwyższego stosu). */
  unit?: number;
  /** Które ogony wyróżnić (wymaga bins.edge). */
  tail?: Tail;
  /** Klocek numer `drop` (od 0) spada z wysokości `fall` (animacja). */
  drop?: { index: number; fall: number; opacity: number };
  /** Prefiks kluczy (żeby dwa histogramy w jednej scenie się nie myliły). */
  prefix?: string;
}

/** Pozycja x środka przedziału j. */
export function binX(frame: HistFrame, bins: Bins, j: number): number {
  return linearScale([-bins.half, bins.half], [frame.x0, frame.x1])((j + 0.5) * bins.w);
}

export function diffX(frame: HistFrame, half: number): (d: number) => number {
  return linearScale([-half, half], [frame.x0, frame.x1]);
}

/** Czy przedział j jest „co najmniej tak skrajny”. */
export function isExtremeBin(j: number, bins: Bins, tail: Tail): boolean {
  if (tail === 'none' || bins.edge === null) return false;
  if (j < -bins.edge) return true;
  return tail === 'two' && j >= bins.edge;
}

/** Klocki histogramu: w każdym przedziale stos pełnych klocków i (gdy trzeba) jeden niższy, niepełny. */
export function histBlocks(o: HistOptions): { items: BlockItem[]; unit: number; cube: number } {
  const frame = o.frame ?? HIST;
  const counts = binCountsOf(o.diffs, o.count, o.bins);
  let peak = 1;
  for (const c of counts.values()) peak = Math.max(peak, c);
  const unit = o.unit ?? histUnit(peak, frame.maxStack);
  const span = frame.x1 - frame.x0;
  const binWidth = (span * o.bins.w) / (2 * o.bins.half);
  const cube = Math.min(binWidth * 0.88, frame.maxHeight / frame.maxStack);
  const pitch = cube * 1.06;
  const items: BlockItem[] = [];
  const prefix = o.prefix ?? 'h';
  const tail = o.tail ?? 'none';
  const highestJ = binIndex(o.bins.half - 1e-9, o.bins.w);
  const lowestJ = -highestJ - 1;
  const clip = (jRaw: number): number => Math.min(highestJ, Math.max(lowestJ, jRaw));
  // różnice spoza osi doliczamy do skrajnego przedziału (na krawędzi) — jeden stos na przedział, nic nie znika
  const merged = new Map<number, number>();
  for (const [jRaw, c] of counts) merged.set(clip(jRaw), (merged.get(clip(jRaw)) ?? 0) + c);
  for (const [j, c] of [...merged.entries()].sort((a, b) => a[0] - b[0])) {
    const x = binX(frame, o.bins, j);
    const extreme = isExtremeBin(j, o.bins, tail);
    const rightSide = tail !== 'none' && o.bins.edge !== null && j >= o.bins.edge;
    const full = Math.floor(c / unit);
    const rest = c - full * unit;
    const color: Color = extreme ? 'accent' : 'neutral';
    const tags = ['tasowania', extreme ? (j < 0 ? 'skrajne-lewe' : 'skrajne-prawe') : 'zwykle'];
    if (extreme) tags.push('skrajne');
    const what = (k: number): string => `${tasowan(k)}: różnica od ${fmtSigned(j * o.bins.w, 2)} do ${fmtSigned((j + 1) * o.bins.w, 2)} ms${extreme ? ' — co najmniej tak skrajna jak prawdziwa' : ''}`;
    for (let k = 0; k < full; k++) {
      items.push({ key: `${prefix}${j}-${k}`, pos: [x, frame.y0 + cube / 2 + k * pitch, frame.z], size: cube, color, opacity: tail === 'left' && rightSide ? 0.4 : 1, tags, info: what(unit) });
    }
    if (rest > 0) {
      const hgt = Math.max(0.06, cube * (rest / unit));
      items.push({
        key: `${prefix}${j}-${full}`,
        pos: [x, frame.y0 + full * pitch + hgt / 2, frame.z],
        size: [cube, hgt, cube],
        color,
        opacity: tail === 'left' && rightSide ? 0.4 : 1,
        tags,
        info: `${what(rest)}${unit > 1 ? ' (niepełny klocek)' : ''}`,
      });
    }
  }
  // spadający klocek (animacja jednego tasowania)
  if (o.drop && unit === 1 && o.drop.index < o.diffs.length) {
    const j = clip(binIndex(o.diffs[o.drop.index], o.bins.w));
    let below = 0;
    for (const [jRaw, c] of binCountsOf(o.diffs, o.drop.index, o.bins)) if (clip(jRaw) === j) below += c;
    const key = `${prefix}${j}-${below}`;
    const at = items.findIndex((it) => it.key === key);
    const item: BlockItem = {
      key,
      pos: [binX(frame, o.bins, j), frame.y0 + cube / 2 + below * pitch + o.drop.fall, frame.z],
      size: cube,
      color: 'neutral',
      opacity: o.drop.opacity,
      tags: ['tasowania', 'nowe'],
      info: `tasowanie ${fmtInt(o.drop.index + 1)}: różnica ${fmtSigned(o.diffs[o.drop.index], 2)} ms`,
    };
    if (at >= 0) items[at] = item;
    else items.push(item);
  }
  return { items, unit, cube };
}

export interface HistDecor {
  /** Linia prawdziwej różnicy (i lustrzanej), krok 6 i dalej. */
  /** `shownMirror` — liczba do podpisu lustra (domyślnie wartość dokładna). */
  /** `towardZero` — podpis linii po stronie bliższej zera (gdy po dalszej stronie zabrakłoby miejsca w kadrze). */
  observed?: { value: number; label: string; mirror: boolean; inside?: boolean; shownMirror?: number; towardZero?: boolean };
  /** Zakres zaznaczony przez użytkownika w predykcji. */
  guess?: [number, number] | null;
  /** Przedział z bootstrapu (krok 9). */
  interval?: { lo: number; hi: number; center: number };
  /** Napis nad histogramem. */
  title: string;
  /** Podpis jednostki klocka. */
  unitText: string;
  /** Podpisy liczby klocków w ogonach. */
  tailText?: { left?: string; right?: string };
  /** Wysokość tytułu i jednostki nad najwyższym stosem (domyślnie 1,45 jednostki sceny). */
  titleLift?: number;
}

/** Tło, oś i ozdobniki histogramu. Id aktorów stałe. */
export function histActors(frame: HistFrame, bins: Bins, blocks: BlockItem[], deco: HistDecor): ActorSpec[] {
  const x = diffX(frame, bins.half);
  const top = frame.y0 + frame.maxHeight;
  const z = frame.z;
  const lines: LineSeries[] = [
    { key: 'zero', points: [[x(0), frame.y0, z + 0.02], [x(0), top + 0.2, z + 0.02]], color: 'grid', width: 1.5, dashed: true },
  ];
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [frame.x0, top + (deco.titleLift ?? 1.45), z], text: deco.title, style: 'title', anchor: 'left' },
    { key: 'jednostka', pos: [frame.x1, top + (deco.titleLift ?? 1.45), z], text: deco.unitText, style: 'muted', anchor: 'right', tags: ['tasowania'] },
  ];
  const planes: ActorSpec[] = [];
  if (deco.guess) {
    const [a, b] = deco.guess;
    const lo = Math.max(-bins.half, Math.min(a, b));
    const hi = Math.min(bins.half, Math.max(a, b));
    if (hi > lo) {
      planes.push({
        kind: 'plane',
        id: 'typ',
        center: [(x(lo) + x(hi)) / 2, frame.y0 + frame.maxHeight / 2, z - 0.4],
        size: [x(hi) - x(lo), frame.maxHeight],
        normal: 'z',
        color: 'highlight',
        opacity: 0.14,
        outline: true,
        tags: ['typ'],
      });
      labels.push({ key: 'typ', pos: [(x(lo) + x(hi)) / 2, top + 0.15, z], text: 'Twój zakres', style: 'muted', anchor: 'bottom', tags: ['typ'] });
    }
  }
  if (deco.observed) {
    const v = deco.observed.value;
    const xv = x(Math.max(-bins.half, Math.min(bins.half, v)));
    lines.push({ key: 'prawdziwa', points: [[xv, frame.y0 - 0.15, z + 0.35], [xv, top + 0.2, z + 0.35]], color: 'accent', width: 3.5, tags: ['obserwowana'] });
    // Podpisy linii stoją nad najwyższym stosem (linie sięgają top + 0.2), żeby przy różnicy blisko zera nie leżały
    // na wysokich klockach. Wyjątek: przedział z bootstrapu zajmuje pas nad histogramem — wtedy podpis zostaje
    // przy górze linii, obok niej.
    const labelY = deco.interval ? top - 0.35 : top + 0.4;
    if (deco.observed.inside) {
      // histogram przy krawędzi kadru: podpis nad linią, odsunięty od brzegów osi i od tytułu (top + 1.45)
      const xl = Math.min(frame.x1 - 2.4, Math.max(frame.x0 + 2.4, xv));
      labels.push({ key: 'prawdziwa', pos: [xl, top + 0.25, z + 0.35], text: deco.observed.label, style: 'value', color: 'accent', anchor: 'bottom', tags: ['obserwowana'] });
    } else {
      // podpis po stronie dalszej od zera, żeby nie wchodził na środek histogramu (chyba że tam brakuje miejsca)
      const left = (v < 0) !== !!deco.observed.towardZero;
      labels.push({ key: 'prawdziwa', pos: [xv + (left ? -0.15 : 0.15), labelY, z + 0.35], text: deco.observed.label, style: 'value', color: 'accent', anchor: left ? 'right' : 'left', tags: ['obserwowana'] });
    }
    if (deco.observed.mirror && !deco.observed.inside) {
      const xm = x(Math.max(-bins.half, Math.min(bins.half, -v)));
      lines.push({ key: 'lustro', points: [[xm, frame.y0 - 0.15, z + 0.35], [xm, top + 0.2, z + 0.35]], color: 'accent', width: 2, dashed: true, tags: ['lustro'] });
      labels.push({ key: 'lustro', pos: [xm + (v < 0 ? 0.15 : -0.15), labelY, z + 0.35], text: `lustro: ${fmtSigned(-(deco.observed.shownMirror ?? v), 2)}`, style: 'muted', color: 'accent', anchor: v < 0 ? 'left' : 'right', tags: ['lustro'] });
    }
  }
  if (deco.tailText) {
    const tailY = frame.y0 + 0.6;
    if (deco.tailText.left) labels.push({ key: 'ogon-l', pos: [frame.x0 + 0.1, tailY + 1.1, z + 0.2], text: deco.tailText.left, style: 'value', color: 'accent', anchor: 'left', tags: ['skrajne-lewe'] });
    if (deco.tailText.right) labels.push({ key: 'ogon-p', pos: [frame.x1 - 0.1, tailY + 1.1, z + 0.2], text: deco.tailText.right, style: 'value', color: 'accent', anchor: 'right', tags: ['skrajne-prawe'] });
  }
  if (deco.interval) {
    const iy = top + 0.6;
    const a = x(Math.max(-bins.half, deco.interval.lo));
    const b = x(Math.min(bins.half, deco.interval.hi));
    lines.push(
      { key: 'przedzial', points: [[a, iy, z + 0.3], [b, iy, z + 0.3]], color: 'ink', width: 5, tags: ['przedzial'] },
      { key: 'przedzial-l', points: [[a, iy - 0.22, z + 0.3], [a, iy + 0.22, z + 0.3]], color: 'ink', width: 2.5, tags: ['przedzial'] },
      { key: 'przedzial-p', points: [[b, iy - 0.22, z + 0.3], [b, iy + 0.22, z + 0.3]], color: 'ink', width: 2.5, tags: ['przedzial'] },
    );
    // krótkie podpisy na końcach odcinka — długi opis nie zmieściłby się obok przy każdym położeniu przedziału
    labels.push(
      { key: 'przedzial-od', pos: [a - 0.2, iy, z + 0.3], text: fmtSigned(deco.interval.lo, 2), style: 'value', anchor: 'right', tags: ['przedzial'] },
      { key: 'przedzial-do', pos: [b + 0.2, iy, z + 0.3], text: fmtSigned(deco.interval.hi, 2), style: 'value', anchor: 'left', tags: ['przedzial'] },
    );
  }
  return [
    { kind: 'plane', id: 'tlo-histogramu', center: [(frame.x0 + frame.x1) / 2, frame.y0 + (frame.maxHeight + 1.6) / 2 - 0.1, z - 0.5], size: [frame.x1 - frame.x0 + 0.6, frame.maxHeight + 1.8], normal: 'z', color: 'floor', opacity: 0.5 },
    ...planes,
    {
      kind: 'axis',
      id: 'os-roznicy',
      from: [frame.x0, frame.y0, z],
      to: [frame.x1, frame.y0, z],
      // liczba kresek z szerokości osi: na wąskim histogramie (piaskownica, pułapki) podpisy „−0,6” i „−0,4” weszłyby na siebie
      ticks: axisTicks([-bins.half, bins.half], Math.max(4, Math.round((frame.x1 - frame.x0) / 2.2)), (v) => fmtSigned(v)),
    },
    { kind: 'blocks', id: 'histogram', shape: 'box', items: blocks },
    { kind: 'lines', id: 'histogram-linie', series: lines },
    { kind: 'labels', id: 'histogram-podpisy', items: [...labels, { key: 'os', pos: [frame.x1 + 0.25, frame.y0, z], text: 'ms', style: 'muted', anchor: 'left' }] },
  ];
}

// ───────────────────────────── 100 eksperymentów ─────────────────────────────

export interface GridFrame {
  x0: number;
  y0: number;
  z: number;
  pitch: number;
}

/** Siatka 10 × 10: eksperyment numer k w wierszu k / 10 (od góry), kolumnie k mod 10. */
export function experimentBlocks(pValues: ArrayLike<number>, total: number, alpha: number, frame: GridFrame, prefix = 'e'): BlockItem[] {
  const out: BlockItem[] = [];
  for (let k = 0; k < total; k++) {
    const row = Math.floor(k / 10);
    const col = k % 10;
    const done = k < pValues.length;
    const hit = done && pValues[k] < alpha;
    out.push({
      key: `${prefix}${k}`,
      pos: [frame.x0 + col * frame.pitch, frame.y0 - row * frame.pitch, frame.z],
      size: frame.pitch * 0.82,
      color: !done ? 'muted' : hit ? 'accent' : 'neutral',
      opacity: done ? 1 : 0.25,
      glow: hit,
      tags: ['eksperymenty', hit ? 'alarm' : 'cisza'],
      info: done ? `eksperyment ${fmtInt(k + 1)}: wartość p = ${fmtFixed(pValues[k], 3)}${hit ? ` (poniżej ${fmtNum(alpha)})` : ''}` : `eksperyment ${fmtInt(k + 1)}: jeszcze nie policzony`,
    });
  }
  return out;
}

// ───────────────────────────── kamery ─────────────────────────────

/** Scena główna: tablica z przodu, histogram w głębi. */
export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [-0.3, 10, 28], target: [-0.3, 6.6, 0], fov: 40, viewWidth: 23.4 };

/** Średnia/mediana/percentyl przydziału etykiet — liczona z wartości przypisanych do grupy. */
export function groupMeasure(values: ArrayLike<number>, labels: ArrayLike<number>, g: 0 | 1, measure: Measure): number {
  return measureOf(pick(values, labels, g), measure);
}
