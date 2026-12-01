/**
 * Lekcja 3.13 — budowa obrazów. Scena płaska (ortho), układ:
 *   góra — „maszyna” (20 użytkowników: słupek aktywności na osi logarytmicznej, pod nim pasek stażu) albo wykres chmur (krok 6),
 *   dół lewy — histogram / punkty „odsetek z aktywnością co najmniej x” / krzywa udziału czołówki / chmura wykładników,
 *   dół prawy — wykres log–log „odsetek z aktywnością co najmniej x”.
 * Kolory: niebieski = użytkownicy, pomarańczowy = najaktywniejszy 1%, `ink` = model, `accent` = mediana i średnia.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, logAxisTicks, logScale, type Scale } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { HIST_BINS, HIST_MAX, MIN, TAU, growthPow, meanPareto, medianPareto, sfPareto, stayOf, topCount } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.5, viewWidth: 22 };

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
export const TOP: Box = { x0: -9, x1: 10.4, y0: 2.4, y1: 8.4 };
export const TOP_CLOUD: Box = { x0: -8, x1: 10.2, y0: 3.4, y1: 8.4 };
export const BL: Box = { x0: -8.2, x1: -0.9, y0: -7.8, y1: -1.4 };
export const BR: Box = { x0: 1.9, x1: 10.4, y0: -7.8, y1: -1.4 };

// ───────────────────────────── pomocniki ─────────────────────────────

export interface Ax {
  domain: [number, number];
  log?: boolean;
}
const scaleOf = (a: Ax, r0: number, r1: number): Scale => (a.log ? logScale(a.domain, [r0, r1]) : linearScale(a.domain, [r0, r1]));
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const pointOf = (v: Vec3 | [number, number], z = 0): Vec3 => [v[0], v[1], z];

/** Przeliczenie wartości danych na położenie w ramce `b` (z przycięciem do ramki). */
export function plotter(b: Box, xa: Ax, ya: Ax): { x(v: number): number; y(v: number): number; at(vx: number, vy: number, z?: number): Vec3 } {
  const sx = scaleOf(xa, b.x0, b.x1);
  const sy = scaleOf(ya, b.y0, b.y1);
  const x = (v: number): number => clamp(sx(v), b.x0, b.x1);
  const y = (v: number): number => clamp(sy(v), b.y0, b.y1);
  return { x, y, at: (vx, vy, z = 0) => [x(vx), y(vy), z] };
}

export interface AxisDef extends Ax {
  fmt: (v: number) => string;
  title: string;
  n?: number;
}
const ticksOf = (a: AxisDef): AxisSpec['ticks'] => (a.log ? logAxisTicks(a.domain, a.n ?? 4, a.fmt) : axisTicks(a.domain, a.n ?? 4, a.fmt));

/** Dwie osie ramki (pozioma i pionowa z siatką). */
export function axes(id: string, b: Box, xa: AxisDef, ya: AxisDef): ActorSpec[] {
  return [
    { kind: 'axis', id: `${id}-x`, from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: ticksOf(xa).map((k) => (k.t > 0.97 && (k.label?.length ?? 0) >= 5 ? { t: k.t } : k)), tickDir: [0, -1, 0], ...(xa.title ? { title: xa.title } : {}) },
    { kind: 'axis', id: `${id}-y`, from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: ticksOf(ya), tickDir: [-1, 0, 0], ...(ya.title ? { title: ya.title } : {}), grid: { dir: [1, 0, 0], length: b.x1 - b.x0 } },
  ];
}

export const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });
export const title = (key: string, x: number, y: number, text: string): LabelItem => label(key, [x, y, 0], text, { style: 'title', anchor: 'left', keepLit: true });
export const legend = (key: string, b: Box, row: number, text: string, color: LabelItem['color']): LabelItem =>
  label(key, [b.x1, b.y1 - 0.3 - row * 0.6, 0], text, { style: 'muted', anchor: 'right', color });
export const labelsActor = (items: LabelItem[]): ActorSpec => ({ kind: 'labels', id: 'podpisy', items });
export const scene = (actors: ActorSpec[], caption: string): SceneSpec => ({ camera: CAM, actors, caption });

const niceCeil = (v: number): number => {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1e-9)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
};

export const pctAxis = (title: string): AxisDef => ({ domain: [0, 1], fmt: (v) => fmtPct(v), title, n: 5 });

// ───────────────────────────── maszyna (góra) ─────────────────────────────

const M_PITCH = 0.9;
const M_X0 = TOP.x0 + 1.8;
const M_TOPVALUE = 5000;
const M_H = TOP.y1 - TOP.y0;
const heightOf = (act: number): number => clamp((Math.log(act / MIN) / Math.log(M_TOPVALUE / MIN)) * M_H, 0.001, M_H);

/**
 * 20 użytkowników maszyny. `weeks` = ile tygodni minęło (animacja; null = stan końcowy). W animacji aktywność rośnie co tydzień
 * o czynnik GROWTH (skoki), a pasek stażu rośnie razem z nią i zatrzymuje się na pełnym stażu.
 */
export function machineActors(x: ArrayLike<number>, weeks: number | null, top: ReadonlySet<number>): { actors: ActorSpec[]; labels: LabelItem[] } {
  const bars: BlockItem[] = [];
  const stays: BlockItem[] = [];
  const users: BlockItem[] = [];
  let best = 0;
  for (let i = 1; i < x.length; i++) if (x[i] > x[best]) best = i;
  for (let i = 0; i < x.length; i++) {
    const cx = M_X0 + i * M_PITCH;
    const stay = stayOf(x[i]);
    const cur = weeks === null ? stay : Math.min(stay, Math.floor(Math.max(0, weeks)));
    const act = weeks === null ? x[i] : MIN * growthPow(cur);
    const h = heightOf(act);
    bars.push({ key: `a${i}`, pos: [cx, TOP.y0 + h / 2, 0], size: [0.6, h, 0.2], color: top.has(i) ? 'orange' : 'blue', tags: top.has(i) ? ['czolowka'] : ['uzytkownicy'], info: `użytkownik ${i + 1}: staż ${fmtFixed(cur, 1)} tyg., aktywność ${fmtInt(act)}` });
    const w = clamp(cur * 0.028, 0.001, 0.85);
    stays.push({ key: `s${i}`, pos: [cx - 0.425 + w / 2, 1.95, 0], size: [w, 0.22, 0.2], color: 'blueSoft', tags: ['staz'] });
    users.push({ key: `u${i}`, pos: [cx, 1.4, 0], size: [0.5, 0.3, 0.2], color: 'neutral' });
  }
  const actors: ActorSpec[] = [
    ...axes('masz', TOP, { domain: [MIN, M_TOPVALUE], log: true, fmt: fmtInt, title: '', n: 4 }, { domain: [MIN, M_TOPVALUE], log: true, fmt: fmtInt, title: '', n: 4 }).slice(1),
    { kind: 'blocks', id: 'masz-aktywnosc', shape: 'box', items: bars },
    { kind: 'blocks', id: 'masz-staz', shape: 'box', items: stays },
    { kind: 'blocks', id: 'masz-uzytkownicy', shape: 'box', items: users },
  ];
  const labels: LabelItem[] = [label('masz-l1', [TOP.x0 - 1.7, 1.95, 0], 'staż (pasek)', { style: 'muted', anchor: 'left' }), label('masz-l2', [TOP.x0 - 1.7, 1.4, 0], 'użytkownik', { style: 'muted', anchor: 'left' })];
  if (weeks === null || weeks >= 1) {
    const cx = M_X0 + best * M_PITCH;
    const stay = stayOf(x[best]);
    const cur = weeks === null ? stay : Math.min(stay, Math.floor(weeks));
    const act = weeks === null ? x[best] : MIN * growthPow(cur);
    const right = cx > 0;
    labels.push(label('masz-max', [cx + (right ? 0.45 : -0.45), Math.min(TOP.y0 + heightOf(act) + 0.45, 8.65), 0], `${fmtFixed(cur, 1)} tyg. → ${fmtInt(act)}`, { style: 'value', anchor: right ? 'right' : 'left', color: top.has(best) ? 'orange' : 'blue', tags: ['najdluzszy'] }));
  }
  return { actors, labels };
}
export const machineTitle = (n: number): LabelItem => title('masz-tytul', -10.8, 9.65, `Maszyna: ${n} nowych użytkowników (oś pionowa: aktywność, skala logarytmiczna)`);

// ───────────────────────────── histogram ─────────────────────────────

export interface HistOpts {
  id: string;
  box: Box;
  x: ArrayLike<number>;
  min: number;
  log: boolean;
  grow: number;
  /** Słupki w całości od tej wartości w górę są pomarańczowe (najaktywniejszy 1%). */
  topFrom: number;
  /** Linie pionowe (mediana, średnia ze wzoru). */
  marks?: Array<{ key: string; value: number; tag: string; dashed?: boolean }>;
}

export interface HistInfo {
  counts: number[];
  over: number;
  domainMax: number;
}

export function histCounts(x: ArrayLike<number>, min: number, log: boolean): HistInfo {
  const bins = log ? 30 : HIST_BINS;
  const counts = new Array<number>(bins).fill(0);
  const domainMax = log ? 1000 * min : (HIST_MAX / MIN) * min;
  let over = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    if (v >= domainMax) {
      over++;
      continue;
    }
    const k = log ? Math.floor((Math.log(v / min) / Math.log(1000)) * bins) : Math.floor((v / domainMax) * bins);
    counts[clamp(k, 0, bins - 1)]++;
  }
  return { counts, over, domainMax };
}

export function histActors(o: HistOpts): { actors: ActorSpec[]; labels: LabelItem[]; info: HistInfo } {
  const info = histCounts(o.x, o.min, o.log);
  const { counts, over, domainMax } = info;
  const bins = counts.length;
  const b = o.box;
  const ymax = niceCeil(Math.max(...counts, 1) * 1.08);
  const H = b.y1 - b.y0;
  const px = plotter(b, o.log ? { domain: [o.min, domainMax], log: true } : { domain: [0, domainMax] }, { domain: [0, ymax] });
  const bw = ((b.x1 - b.x0) / bins) * 0.86;
  const items: BlockItem[] = counts.map((c, j) => {
    const lo = o.log ? o.min * Math.pow(1000, j / bins) : (j * domainMax) / bins;
    const h = c > 0 ? Math.max(0.1, (c / ymax) * H) * o.grow : 0.001;
    const cx = b.x0 + ((j + 0.5) / bins) * (b.x1 - b.x0);
    return { key: `h${j}`, pos: [cx, b.y0 + h / 2, 0], size: [bw, h, 0.2], color: lo >= o.topFrom ? 'orange' : 'blue', tags: lo >= o.topFrom ? ['czolowka'] : ['uzytkownicy'], info: `${fmtInt(c)} użytkowników` };
  });
  const xa: AxisDef = o.log ? { domain: [o.min, domainMax], log: true, fmt: fmtInt, title: 'aktywność (interakcji w tygodniu)' } : { domain: [0, domainMax], fmt: fmtInt, title: 'aktywność (interakcji w tygodniu)' };
  const actors: ActorSpec[] = [...axes(o.id, b, xa, { domain: [0, ymax], fmt: fmtInt, title: 'liczba użytkowników' }), { kind: 'blocks', id: `${o.id}-slupki`, shape: 'box', items }];
  const labels: LabelItem[] = [];
  if (o.marks && o.marks.length > 0) {
    actors.push({
      kind: 'lines',
      id: `${o.id}-znaczniki`,
      series: o.marks.map((m): LineSeries => ({ key: m.key, points: [pointOf([px.x(m.value), b.y0], 0.1), pointOf([px.x(m.value), b.y1], 0.1)], color: 'accent', width: 2.5, dashed: m.dashed, tags: [m.tag] })),
    });
  }
  if (over > 0) labels.push(label(`${o.id}-poza`, [b.x1, b.y1 - 0.3, 0], `${fmtInt(over)} poza wykresem (≥ ${fmtInt(domainMax)})`, { style: 'muted', anchor: 'right' }));
  return { actors, labels, info };
}

// ───────────────────────────── wykres log–log ─────────────────────────────

export interface Series {
  id: string;
  pts: Array<[number, number]>;
  n: number;
  topN: number;
  color: BlockItem['color'];
  /** Ile punktów (od początku listy) już widać, 0…1. */
  reveal: number;
  size?: number;
}

export interface LogLogOpts {
  box: Box;
  xMax: number;
  min: number;
  series: Series[];
  /** Wykładnik prostej modelu (null — bez prostej). */
  alpha: number | null;
  /** Tytuł osi pionowej (domyślnie długi, dla ramki w panelu dolnym prawym). */
  yTitle?: string;
  /** Jak daleko sięga prosta modelu, 0…1 (animacja); domyślnie cała. */
  lineGrow?: number;
  /** Linie pionowe: mediana, średnia ze wzoru (pełne) i średnia z danych (przerywana). */
  marks?: Array<{ key: string; value: number; tag: string; dashed?: boolean }>;
}

export const LOGLOG_Y: [number, number] = [1e-4, 1];

export function logLogActors(o: LogLogOpts): ActorSpec[] {
  const b = o.box;
  const px = plotter(b, { domain: [o.min, o.xMax], log: true }, { domain: LOGLOG_Y, log: true });
  const actors: ActorSpec[] = axes('ll', b, { domain: [o.min, o.xMax], log: true, fmt: fmtInt, title: 'aktywność x', n: 4 }, { domain: LOGLOG_Y, log: true, fmt: (v) => fmtNum(v, 4), title: o.yTitle ?? 'odsetek z aktywnością co najmniej x', n: 5 });
  for (const s of o.series) {
    const shown = Math.ceil(s.reveal * s.pts.length - 1e-9);
    const items: BlockItem[] = s.pts.map(([x, f], i) => {
      const top = Math.round(f * s.n) <= s.topN;
      return { key: `${s.id}${i}`, pos: [px.x(x), px.y(f), 0.2], size: s.size ?? 0.15, color: top ? 'orange' : s.color, opacity: i < shown ? 1 : 0, tags: top ? ['czolowka'] : ['uzytkownicy'], ...(i < 60 ? { info: `aktywność ${fmtInt(x)}, odsetek ${fmtNum(f, 4)}` } : {}) };
    });
    actors.push({ kind: 'blocks', id: s.id, shape: 'sphere', items });
  }
  if (o.alpha !== null) {
    const xFull = Math.min(o.xMax, o.min * Math.pow(1 / LOGLOG_Y[0], 1 / o.alpha));
    const xEnd = o.min * Math.pow(xFull / o.min, o.lineGrow ?? 1);
    actors.push({ kind: 'lines', id: 'prosta', series: [{ key: 'm', points: [px.at(o.min, 1, 0.1), px.at(xEnd, sfPareto(xEnd, o.alpha, o.min), 0.1)], color: 'ink', width: 2.5, tags: ['model'] }] });
  }
  if (o.marks && o.marks.length > 0) {
    actors.push({ kind: 'lines', id: 'll-znaczniki', series: o.marks.map((m): LineSeries => ({ key: m.key, points: [pointOf([px.x(m.value), b.y0], 0.1), pointOf([px.x(m.value), b.y1], 0.1)], color: 'accent', width: 2.5, dashed: m.dashed, tags: [m.tag] })) });
  }
  return actors;
}

/** Punkty jednej serii: rangi gęsto, dane z list posortowanych malejąco. */
export const toSeries = (id: string, pts: Array<[number, number]>, n: number, f: number, color: BlockItem['color'], reveal = 1, size?: number): Series => ({ id, pts, n, topN: topCount(n, f), color, reveal, size });

// ───────────────────────────── „staż × wzrost” (krok 3) ─────────────────────────────

export function stayLogActors(x: ArrayLike<number>, topN: number, desc: Float64Array): { actors: ActorSpec[]; labels: LabelItem[] } {
  const b = BL;
  const SM = 90;
  const SY = 8;
  const px = plotter(b, { domain: [0, SM] }, { domain: [0, SY] });
  const cut = desc[Math.min(desc.length, topN) - 1];
  const items: BlockItem[] = Array.from(x, (v, i) => ({
    key: `p${i}`,
    pos: [px.x(stayOf(v)), px.y(Math.log(v / MIN)), 0.2],
    size: 0.13,
    color: v >= cut ? 'orange' : 'blue',
    tags: v >= cut ? ['czolowka'] : ['uzytkownicy'],
  }));
  const actors: ActorSpec[] = [
    ...axes('sl', b, { domain: [0, SM], fmt: fmtInt, title: 'staż (tygodnie)' }, { domain: [0, SY], fmt: fmtInt, title: 'ln(aktywność / 20)' }),
    { kind: 'lines', id: 'sl-prosta', series: [{ key: 'm', points: [px.at(0, 0, 0.1), px.at(SY / TAU, SY, 0.1)], color: 'ink', width: 2.5, tags: ['model'] }] },
    { kind: 'blocks', id: 'sl-punkty', shape: 'sphere', items },
  ];
  return { actors, labels: [label('sl-leg', [b.x1, b.y0 + 0.5, 0], `linia: nachylenie ${fmtFixed(TAU, 4)}`, { style: 'muted', anchor: 'right', color: 'ink' })] };
}

// ───────────────────────────── krzywa udziału czołówki ─────────────────────────────

export interface LorenzOpts {
  box: Box;
  /** Udział z danych w punktach f = j / m. */
  data: number[];
  alpha: number;
  /** 0 → krzywa leży na przekątnej, 1 → krzywa z danych (animacja „ustawiamy od najaktywniejszego”). */
  grow: number;
  /** Punkty zaznaczone na krzywej: ułamek → udział z danych. */
  marks: Array<{ f: number; share: number; color: BlockItem['color'] }>;
  /** Chmura powtórzeń: udziały przy ułamku `cloudAt`. */
  cloud?: { at: number; shares: number[] };
  xTitle?: string;
}

export function lorenzActors(o: LorenzOpts): { actors: ActorSpec[]; labels: LabelItem[] } {
  const b = o.box;
  const px = plotter(b, { domain: [0, 1] }, { domain: [0, 1] });
  const m = o.data.length - 1;
  const fs = o.data.map((_, j) => j / m);
  const data: Vec3[] = fs.map((f, j) => px.at(f, f + (o.data[j] - f) * o.grow, 0.15));
  const theory: Vec3[] = fs.map((f) => px.at(f, f === 0 ? 0 : Math.pow(f, 1 - 1 / o.alpha), 0.12));
  const actors: ActorSpec[] = [
    ...axes('lz', b, { ...pctAxis(o.xTitle ?? 'odsetek najaktywniejszych użytkowników'), n: 5 }, { ...pctAxis('udział w interakcjach'), n: 5 }),
    { kind: 'lines', id: 'lz-przekatna', series: [{ key: 'r', points: [px.at(0, 0), px.at(1, 1)], color: 'muted', width: 2, dashed: true }] },
    { kind: 'lines', id: 'lz-wzor', series: [{ key: 'w', points: o.alpha > 1 ? theory : [px.at(0, 0, 0.12), px.at(0, 1, 0.12), px.at(1, 1, 0.12)], color: 'ink', width: 2.5, tags: ['model'] }] },
    { kind: 'lines', id: 'lz-dane', series: [{ key: 'd', points: data, color: 'blue', width: 3.5, tags: ['dane'] }] },
    { kind: 'blocks', id: 'lz-punkty', shape: 'sphere', items: o.marks.map((k) => ({ key: `k${k.f}`, pos: px.at(k.f, k.f + (k.share - k.f) * o.grow, 0.3), size: 0.3, color: k.color, tags: ['czolowka'], info: `${fmtPct(k.f, k.f < 0.1 ? 0 : 0)} najaktywniejszych → ${fmtPct(k.share)}` })) },
  ];
  if (o.cloud) {
    actors.push({ kind: 'blocks', id: 'lz-chmura', shape: 'sphere', items: o.cloud.shares.map((s, i) => ({ key: `c${i}`, pos: px.at(o.cloud!.at, s, 0.25), size: 0.2, color: 'blueSoft', info: `powtórzenie ${i + 1}: ${fmtPct(s, 1)}` })) });
  }
  const labels: LabelItem[] = [
    label('lz-l1', [b.x1, b.y0 + 0.2 * (b.y1 - b.y0) + 0.55, 0], 'dane tej próby', { style: 'muted', anchor: 'right', color: 'blue' }),
    label('lz-l2', [b.x1, b.y0 + 0.2 * (b.y1 - b.y0), 0], `wzór (wykładnik ${fmtFixed(o.alpha, 2)})`, { style: 'muted', anchor: 'right', color: 'ink' }),
    label('lz-l3', [b.x1, b.y0 + 0.2 * (b.y1 - b.y0) - 0.55, 0], 'przekątna: wszyscy po równo', { style: 'muted', anchor: 'right', color: 'muted' }),
  ];
  return { actors, labels };
}

// ───────────────────────────── chmury powtórzeń (krok 6) ─────────────────────────────

export interface CloudPlot {
  id: string;
  box: Box;
  yAxis: AxisDef;
  sizes: number[];
  /** Wartości każdego powtórzenia, w kolejności; pierwsze powtórzenie — to z pytania i kroków — jest pomarańczowe. */
  values: number[][];
  reveal: number;
  /** Poziom prostej teorii (ink). */
  theory: number;
  theoryText: string;
  medianText: (m: number) => string;
}

const X_USERS: Ax = { domain: [50, 20_000], log: true };
const median = (a: number[]): number => {
  const s = [...a].sort((p, q) => p - q);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
export const medianOf = median;

export function cloudActors(c: CloudPlot): { actors: ActorSpec[]; labels: LabelItem[] } {
  const b = c.box;
  const px = plotter(b, X_USERS, c.yAxis);
  const items: BlockItem[] = [];
  const meds: LineSeries[] = [];
  const labels: LabelItem[] = [];
  c.sizes.forEach((n, si) => {
    const vals = c.values[si];
    const shown = Math.ceil(c.reveal * vals.length - 1e-9);
    vals.forEach((v, k) => {
      const jitter = Math.pow(10, (k - (vals.length - 1) / 2) * 0.018);
      items.push({ key: `${c.id}${si}-${k}`, pos: [px.x(n * jitter), px.y(v), 0.2], size: k === 0 ? 0.26 : 0.2, color: k === 0 ? 'orange' : 'blue', opacity: k < shown ? 1 : 0, tags: k === 0 ? ['czolowka'] : ['uzytkownicy'], info: `${fmtInt(n)} użytkowników, powtórzenie ${k + 1}: ${fmtFixed(v, 2)}` });
    });
    const med = median(vals);
    const half = Math.pow(10, 0.22);
    if (c.reveal >= 1) {
      meds.push({ key: `m${si}`, points: [px.at(n / half, med, 0.15), px.at(n * half, med, 0.15)], color: 'accent', width: 3, tags: ['mediana'] });
      labels.push(label(`${c.id}-m${si}`, [px.x(n), px.y(med) - 0.45, 0], c.medianText(med), { style: 'muted', anchor: 'center', color: 'accent' }));
    }
  });
  const actors: ActorSpec[] = [
    ...axes(c.id, b, { ...X_USERS, fmt: fmtInt, title: 'liczba użytkowników', n: 3 }, c.yAxis),
    { kind: 'lines', id: `${c.id}-teoria`, series: [{ key: 't', points: [px.at(50, c.theory, 0.1), px.at(20_000, c.theory, 0.1)], color: 'ink', width: 2.5, tags: ['model'] }] },
    { kind: 'blocks', id: `${c.id}-punkty`, shape: 'sphere', items },
  ];
  if (meds.length > 0) actors.push({ kind: 'lines', id: `${c.id}-mediany`, series: meds });
  labels.push(label(`${c.id}-teoria`, [b.x1, px.y(c.theory) + 0.4, 0], c.theoryText, { style: 'muted', anchor: 'right', color: 'ink' }));
  return { actors, labels };
}

// ───────────────────────────── znaczniki mediany i średniej ─────────────────────────────

export const theoryMarks = (alpha: number, min: number): Array<{ key: string; value: number; tag: string; dashed?: boolean }> => {
  const marks = [{ key: 'mediana', value: medianPareto(alpha, min), tag: 'mediana' }];
  if (Number.isFinite(meanPareto(alpha, min))) marks.push({ key: 'srednia', value: meanPareto(alpha, min), tag: 'srednia' });
  return marks;
};
