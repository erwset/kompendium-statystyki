/**
 * Lekcja 1.11 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Układ kroków (kamera ortograficzna, ok. 684 × 631 px):
 *   - u góry dwa wykresy punktowe: z lewej wartości (obiekty w kadrze × czas klatki), z prawej rangi
 *     (ranga obiektów × ranga czasu klatki); kulki niebieskie,
 *   - pod nimi tabelka z podpisów (sześć sesji: wartości i rangi) albo licznik par (200 sesji),
 *   - na dole trzy poziome paski korelacji od −1 do 1: Pearson (kolor tekstu), Spearman (niebieski),
 *     Kendall (pomarańczowy z przerywaną kreską przez środek) — wspólne w całej lekcji.
 * Pary sesji (krok 4): odcinek zgodny niebieski, niezgodny pomarańczowy i przerywany.
 */
import { lerp, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Dopełniacz: „z 1 sesji”, „z 200 sesji”. */
export const sesjiGen = (n: number): string => `${fmtInt(n)} sesji`;
/** Miejscownik: „na 1 sesji”, „na 200 sesjach”. */
export const sesjiLoc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'sesji' : 'sesjach'}`;
export const par = (n: number): string => fmtCount(n, 'para', 'pary', 'par');
/** Dopełniacz: „z 15 par”. */
export const parGen = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'pary' : 'par'}`;
/** Korelacja z d miejscami (stała liczba miejsc). */
export const r2 = (v: number): string => fmtFixed(v, 2);
export const r3 = (v: number): string => fmtFixed(v, 3);
export const ms = (v: number, d = 1): string => `${fmtNum(v, d)} ms`;
export const capFirst = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

// ───────────────────────────── kamery ─────────────────────────────

export interface View {
  cam: CameraSpec;
  area: PixelArea;
}

const cam = (viewHeight: number, viewWidth = 22): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight, viewWidth });

/** Kroki i piaskownica: y od −10,15 do 10,15, x od −11 do 11. */
export const STEPS_VIEW: View = { cam: cam(20.3), area: SCENE_AREA.kroki };
/** Pułapki (ok. 667 × 450 px): y od −7,42 do 7,42. */
export const TRAP_VIEW: View = { cam: cam(14.84), area: SCENE_AREA.pulapki };
/** Zadania (ok. 624 × 470 px): y od −8,3 do 8,3. */
export const TASK_VIEW: View = { cam: cam(16.6), area: SCENE_AREA.zadania };

// ───────────────────────────── wykresy ─────────────────────────────

export interface Chart {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  dx: [number, number];
  dy: [number, number];
}

export const sx = (c: Chart, v: number): number => c.x0 + ((v - c.dx[0]) / (c.dx[1] - c.dx[0])) * (c.x1 - c.x0);
export const sy = (c: Chart, v: number): number => c.y0 + ((v - c.dy[0]) / (c.dy[1] - c.dy[0])) * (c.y1 - c.y0);
const clampTo = (v: number, d: [number, number]): number => Math.min(d[1], Math.max(d[0], v));
export const at = (c: Chart, x: number, y: number, z = 0.3): Vec3 => [sx(c, clampTo(x, c.dx)), sy(c, clampTo(y, c.dy)), z];

/** Prostokąty wykresów w krokach (dziedziny ustawia obraz). */
export const LEFT = { x0: -8.2, x1: -1.6, y0: 1.6, y1: 7.6 };
export const RIGHT = { x0: 3.4, x1: 10.0, y0: 1.6, y1: 7.6 };
export const TITLE_Y = 9.45;

/** Najmniejsza „okrągła” liczba nie mniejsza niż v (1; 1,5; 2; 2,5; 3; 4; 5; 6; 8 × 10^k). */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v - 1e-9) return m * p;
  return 10 * p;
}

export function yAxis(c: Chart, id: string, title: string, ticks: AxisSpec['ticks'], opacity = 1): AxisSpec {
  return { kind: 'axis', id, from: [c.x0, c.y0, 0], to: [c.x0, c.y1, 0], ticks, title, tickDir: [-1, 0, 0], grid: { dir: [1, 0, 0], length: c.x1 - c.x0 }, ...(opacity < 1 ? { opacity } : {}) };
}

export function xAxis(c: Chart, id: string, title: string, ticks: AxisSpec['ticks'], opacity = 1): AxisSpec {
  return { kind: 'axis', id, from: [c.x0, c.y0, 0], to: [c.x1, c.y0, 0], ticks, title, ...(opacity < 1 ? { opacity } : {}) };
}

export const numTicks = (d: [number, number], count = 5): AxisSpec['ticks'] => axisTicks(d, count, (v) => fmtNum(v, 1));

/** Kulki wykresu punktowego. */
export function balls(c: Chart, x: ArrayLike<number>, y: ArrayLike<number>, key: string, color: Color, size: number, info: (i: number) => string, tags: (i: number) => string[] = () => [key]): BlockItem[] {
  return Array.from({ length: x.length }, (_, i) => ({ key: `${key}${i}`, pos: at(c, x[i], y[i]), size, color, tags: tags(i), info: info(i) }));
}

export const titleLabel = (text: string, y = TITLE_Y, opacity = 1): LabelItem => ({ key: 'tytul', pos: [0.4, y, 0], text, style: 'title', keepLit: true, ...(opacity < 1 ? { opacity } : {}) });

// ───────────────────────────── paski korelacji ─────────────────────────────

export type CorrKey = 'pearson' | 'spearman' | 'kendall';
export const CORR_KEYS: readonly CorrKey[] = ['pearson', 'spearman', 'kendall'];
export const CORR_NAME: Record<CorrKey, string> = { pearson: 'Pearson', spearman: 'Spearman', kendall: 'Kendall' };
export const CORR_COLOR: Record<CorrKey, Color> = { pearson: 'ink', spearman: 'blue', kendall: 'orange' };

export interface BarLayout {
  /** Lewy brzeg nazw. */
  nameX: number;
  /** Położenie −1 i +1 na osi x. */
  x0: number;
  x1: number;
  /** Wysokości trzech pasków (Pearson, Spearman, Kendall). */
  ys: [number, number, number];
  h: number;
  /** Oś pod paskami. */
  axisY: number;
}

export const BARS: BarLayout = { nameX: -10.8, x0: -5.0, x1: 7.0, ys: [-5.3, -6.6, -7.9], h: 0.55, axisY: -8.75 };

const barX = (b: BarLayout, v: number): number => lerp(b.x0, b.x1, (clampTo(v, [-1, 1]) + 1) / 2);

export interface BarValue {
  value: number;
  /** Napis wartości (stała liczba miejsc). */
  text: string;
  /** Dopisek do nazwy, np. „ (z rang)”. */
  note?: string;
  /** Krycie tego paska (klatki animacji). */
  opacity?: number;
}

/**
 * Paski korelacji: tor od −1 do 1 (linia), pasek od 0 do wartości, nazwa z lewej, wartość z prawej.
 * Pasek bez wartości nie jest rysowany (ale aktory są zawsze te same).
 */
export function barActors(vals: Partial<Record<CorrKey, BarValue>>, b: BarLayout = BARS, opacity = 1): ActorSpec[] {
  const blocks: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const o = (k: number): { opacity?: number } => (k < 1 ? { opacity: k } : {});
  CORR_KEYS.forEach((key, i) => {
    const y = b.ys[i];
    const v = vals[key];
    lines.push({ key: `tor-${key}`, points: [[b.x0, y, -0.1], [b.x1, y, -0.1]], color: 'grid', width: 1.5, ...o(opacity) });
    if (!v || (v.opacity ?? 1) <= 0) return;
    const ov = o(opacity * (v.opacity ?? 1));
    const zero = barX(b, 0);
    const end = barX(b, v.value);
    const w = Math.max(Math.abs(end - zero), 0.02);
    blocks.push({ key: `pasek-${key}`, pos: [(zero + end) / 2, y, 0], size: [w, b.h, 0.2], color: CORR_COLOR[key], tags: [key], info: `${CORR_NAME[key]}: ${v.text}`, ...ov });
    if (key === 'kendall') lines.push({ key: 'kreska-kendall', points: [[zero, y, 0.3], [zero + Math.sign(end - zero) * w, y, 0.3]], color: 'ink', width: 2, dashed: true, tags: [key], ...ov });
    labels.push(
      { key: `nazwa-${key}`, pos: [b.nameX, y, 0.5], text: `${CORR_NAME[key]}${v.note ?? ''}`, anchor: 'left', color: CORR_COLOR[key], tags: [key], keepLit: true, ...ov },
      { key: `wartosc-${key}`, pos: [b.x1 + 0.2, y, 0.5], text: v.text, anchor: 'left', style: 'value', color: CORR_COLOR[key], tags: [key], ...ov },
    );
  });
  const axis: AxisSpec = {
    kind: 'axis',
    id: 'paski-os',
    from: [b.x0, b.axisY, 0],
    to: [b.x1, b.axisY, 0],
    ticks: [-1, -0.5, 0, 0.5, 1].map((v) => ({ t: (v + 1) / 2, label: fmtNum(v, 1) })),
    grid: { dir: [0, 1, 0], length: b.ys[0] + b.h - b.axisY },
    ...o(opacity),
  };
  return [axis, { kind: 'blocks', id: 'paski', shape: 'box', items: blocks }, { kind: 'lines', id: 'paski-linie', series: lines }, { kind: 'labels', id: 'paski-podpisy', items: labels }];
}

// ───────────────────────────── przenikanie obrazów ─────────────────────────────

export function fadeActor(a: ActorSpec, k: number): ActorSpec {
  switch (a.kind) {
    case 'blocks':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'lines':
      return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * k })) };
    case 'labels':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'axis':
    case 'plane':
      return { ...a, opacity: (a.opacity ?? 1) * k };
  }
}

function mixLines(a: LineSeries[], b: LineSeries[], p: number): LineSeries[] {
  const from = new Map(a.map((s) => [s.key, s]));
  const out: LineSeries[] = [];
  const seen = new Set<string | number>();
  for (const s of b) {
    const f = from.get(s.key);
    seen.add(s.key);
    if (f && f.points.length === s.points.length) out.push({ ...s, points: s.points.map((pt, i) => lerp3(f.points[i], pt, p)), opacity: lerp(f.opacity ?? 1, s.opacity ?? 1, p) });
    else out.push({ ...s, opacity: (s.opacity ?? 1) * p });
  }
  for (const s of a) if (!seen.has(s.key)) out.push({ ...s, opacity: (s.opacity ?? 1) * (1 - p) });
  return out;
}

/** Obraz pośredni: wspólne kulki, podpisy i linie jadą, reszta gaśnie albo się pojawia. Kamera i podpis — z `b`. */
export function crossfade(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const fromMap = new Map(a.actors.map((x) => [x.id, x]));
  const actors: ActorSpec[] = [];
  const seen = new Set<string>();
  for (const y of b.actors) {
    const x = fromMap.get(y.id);
    seen.add(y.id);
    if (!x || x.kind !== y.kind) actors.push(fadeActor(y, y.kind === 'axis' ? Math.max(0, 2 * p - 1) : p));
    else if (x.kind === 'blocks' && y.kind === 'blocks') actors.push({ ...y, items: mixBlocks(x.items, y.items, p) });
    else if (x.kind === 'labels' && y.kind === 'labels') actors.push({ ...y, items: mixLabels(x.items, y.items, p) });
    else if (x.kind === 'lines' && y.kind === 'lines') actors.push({ ...y, series: mixLines(x.series, y.series, p) });
    else if (x.kind === 'axis' && y.kind === 'axis') actors.push(JSON.stringify(x) === JSON.stringify(y) ? y : p < 0.5 ? fadeActor(x, 1 - 2 * p) : fadeActor(y, 2 * p - 1));
    else actors.push(p < 0.5 ? x : y);
  }
  for (const x of a.actors) if (!seen.has(x.id)) actors.push(fadeActor(x, x.kind === 'axis' ? Math.max(0, 1 - 2 * p) : 1 - p));
  return { ...b, actors };
}

/** Pamięć podręczna obrazów (animacje liczą view raz na stan, nie w każdej klatce). */
export function cachedView<S extends object, E>(fn: (s: S, env: E) => SceneSpec): (s: S, env: E) => SceneSpec {
  const memo = new WeakMap<S, { env: E; spec: SceneSpec }>();
  return (s, env) => {
    const hit = memo.get(s);
    if (hit && hit.env === env) return hit.spec;
    const spec = fn(s, env);
    memo.set(s, { env, spec });
    return spec;
  };
}

// ───────────────────────────── wykres par: wartości, rangi, paski ─────────────────────────────

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface PairsLayout {
  cam: CameraSpec;
  left: Box;
  right: Box;
  bars: BarLayout;
  titleY: number;
  counterY: number;
}

export const STEPS_LAYOUT: PairsLayout = { cam: STEPS_VIEW.cam, left: LEFT, right: RIGHT, bars: BARS, titleY: TITLE_Y, counterY: -2.3 };
/** Zadania (y od −8,3 do 8,3). */
export const TASK_LAYOUT: PairsLayout = {
  cam: TASK_VIEW.cam,
  left: { x0: -8.2, x1: -1.6, y0: 1.4, y1: 5.6 },
  right: { x0: 3.4, x1: 10.0, y0: 1.4, y1: 5.6 },
  bars: { nameX: -10.8, x0: -5.0, x1: 7.0, ys: [-1.6, -2.9, -4.2], h: 0.55, axisY: -5.1 },
  titleY: 7.5,
  counterY: -6.6,
};
/** Pułapki (y od −7,42 do 7,42). */
export const TRAP_LAYOUT: PairsLayout = {
  cam: TRAP_VIEW.cam,
  left: { x0: -8.2, x1: -1.6, y0: 0.4, y1: 4.6 },
  right: { x0: 3.4, x1: 10.0, y0: 0.4, y1: 4.6 },
  bars: { nameX: -10.8, x0: -5.0, x1: 7.0, ys: [-2.4, -3.6, -4.8], h: 0.5, axisY: -5.7 },
  titleY: 6.6,
  counterY: -6.9,
};

export interface PairsSceneOptions {
  /** Kształt U: oś pozioma to odległość kamery. */
  u: boolean;
  ranks: boolean;
  bars: Partial<Record<CorrKey, BarValue>>;
  counter: string | null;
  title: string;
  caption: string;
  /** Indeks sesji wyróżnionej na pomarańczowo (bot). */
  highlight?: number;
}

/** Dwa wykresy (wartości, rangi) i paski korelacji dla par (x, y). Aktory zawsze te same. */
export function pairsScene(L: PairsLayout, x: ArrayLike<number>, y: ArrayLike<number>, o: PairsSceneOptions, rx?: ArrayLike<number>, ry?: ArrayLike<number>): SceneSpec {
  const n = x.length;
  let lo = Infinity;
  let hi = -Infinity;
  let top = 0;
  for (let i = 0; i < n; i++) {
    lo = Math.min(lo, x[i]);
    hi = Math.max(hi, x[i]);
    top = Math.max(top, y[i]);
  }
  const step = o.u ? 5 : 1;
  const left: Chart = { ...L.left, dx: [step * Math.floor(lo / step), Math.max(step * Math.ceil(hi / step), step * Math.floor(lo / step) + step)], dy: [0, niceMax(top)] };
  const right: Chart = { ...L.right, dx: [1, Math.max(2, n)], dy: [1, Math.max(2, n)] };
  const size = n > 300 ? 0.12 : n < 20 ? 0.3 : 0.17;
  const color = (i: number): Color => (i === o.highlight ? 'orange' : 'blue');
  const info = (i: number): string => `sesja ${fmtInt(i + 1)}${i === o.highlight ? ' (bot)' : ''}: ${o.u ? `${fmtNum(x[i], 1)} m` : `${fmtNum(x[i], 2)} tys. obiektów`}, ${fmtNum(y[i], 1)} ms`;
  const leftBalls = Array.from({ length: n }, (_, i): BlockItem => ({ key: `b${i}`, pos: at(left, x[i], y[i]), size, color: color(i), tags: ['sesje'], info: info(i) }));
  const rightBalls: BlockItem[] = [];
  if (o.ranks && rx && ry) for (let i = 0; i < n; i++) rightBalls.push({ key: `q${i}`, pos: at(right, rx[i], ry[i]), size, color: color(i), tags: ['rangi'], info: `${info(i)}; rangi ${fmtNum(rx[i], 1)} i ${fmtNum(ry[i], 1)}` });
  const labels: LabelItem[] = [titleLabel(o.title, L.titleY)];
  if (o.counter) labels.push({ key: 'licznik', pos: [0.4, L.counterY, 0.5], text: o.counter, style: 'muted', keepLit: true });
  return {
    camera: L.cam,
    actors: [
      yAxis(left, 'L-y', 'czas klatki (ms)', numTicks(left.dy, 4)),
      xAxis(left, 'L-x', o.u ? 'odległość kamery (m)' : 'obiekty w kadrze (tys.)', numTicks(left.dx, 5)),
      ...(o.ranks ? [yAxis(right, 'R-y', 'ranga czasu klatki', numTicks(right.dy, 4)), xAxis(right, 'R-x', o.u ? 'ranga odległości' : 'ranga obiektów', numTicks(right.dx, 4))] : []),
      { kind: 'blocks', id: 'kulki-L', shape: 'sphere', items: leftBalls },
      { kind: 'blocks', id: 'kulki-R', shape: 'sphere', items: rightBalls },
      { kind: 'lines', id: 'pary', series: [] },
      { kind: 'labels', id: 'podpisy', items: labels },
      ...barActors(o.bars, L.bars),
    ],
    caption: o.caption,
  };
}

/** Wartości pasków z dopiskami (z wartości / z rang / z par). */
export const CORR_NOTE: Record<CorrKey, string> = { pearson: ' (z wartości)', spearman: ' (z rang)', kendall: ' (z par)' };
export function barValues(c: Partial<Record<CorrKey, number>>, fmt: (v: number) => string, op: Partial<Record<CorrKey, number>> = {}, note: Record<CorrKey, string> = CORR_NOTE): Partial<Record<CorrKey, BarValue>> {
  const out: Partial<Record<CorrKey, BarValue>> = {};
  for (const k of CORR_KEYS) {
    const v = c[k];
    if (v !== undefined) out[k] = { value: v, text: fmt(v), note: note[k], ...(op[k] !== undefined ? { opacity: op[k] } : {}) };
  }
  return out;
}
