/**
 * Lekcja 2.14 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna). Wykres: oś pozioma „liczba pomiarów” (skala logarytmiczna 10–100 000),
 * oś pionowa „średnia bieżąca / wartość oczekiwana” (0,5–2), żeby oba wskaźniki miały tę samą podziałkę;
 * pas ±10% (`floor`), linia prawdy (`accent`). Linie: niebieskie — czas klatki, pomarańczowe — czas przestoju.
 * Krok 5 przełącza oś pionową na sekundy (skala logarytmiczna), bo średnia ucieka w górę.
 * Pod wykresem (krok 3) — paski „udział największego pomiaru w sumie”.
 * Każdy obraz ma tę samą listę aktorów (stałe id), więc silnik płynnie przechodzi między krokami.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { logAxisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { BAND, N_MAX, N_MIN, POINTS } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const swiatow = (n: number): string => fmtCount(n, 'świat', 'światy', 'światów');
export const pomiarow = (n: number): string => fmtCount(n, 'pomiar', 'pomiary', 'pomiarów');
export const przestojow = (n: number): string => fmtCount(n, 'przestój', 'przestoje', 'przestojów');
export const klatek = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');
export const skokow = (n: number): string => fmtCount(n, 'skok', 'skoki', 'skoków');
/** Sekundy z dokładnie d miejscami: „1,20 s”. */
export const sec = (x: number, d = 2): string => `${fmtFixed(x, d)} s`;
/** Milisekundy z dokładnie d miejscami: „20,63 ms”. */
export const msec = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;
/** „7 z 20”. */
export const ofWorlds = (k: number, n: number): string => `${fmtInt(k)} z ${fmtInt(n)}`;

// ───────────────────────────── układ ─────────────────────────────

export interface Frame {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Wysokość wierszy odczytów nad wykresem (nad górną krawędzią). */
  row1: number;
  row2: number;
}

/** Kroki i piaskownica (ok. 684 × 631 px), pułapki (ok. 667 × 450), zadania (ok. 624 × 470). */
export const CAM_MAIN: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.8, viewWidth: 23.4 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.6, viewWidth: 23.4 };

export const MAIN: Frame = { x0: -7.6, x1: 10.4, y0: -3.0, y1: 7.0, row1: 1.95, row2: 3.0 };
export const TRAP: Frame = { x0: -7.6, x1: 10.4, y0: -4.4, y1: 4.4, row1: 1.95, row2: 3.0 };
export const TASK: Frame = { x0: -7.6, x1: 10.4, y0: -5.2, y1: 4.6, row1: 1.95, row2: 3.0 };

/** Zakres osi stosunku (bieżąca / prawdziwa) i osi sekund (krok 5, piaskownica przy wykładniku ≤ 1). */
export const RATIO_DOMAIN: [number, number] = [0.5, 2];
export const SEC_DOMAIN: [number, number] = [0.01, 1000];
export const RATIO_TICKS = [0.5, 1, 1.5, 2];

// Skale liczone wprost (te same wzory co linearScale / logScale z src/engine/scales.ts) — wołane tysiące razy na klatkę.
const LOG_N0 = Math.log(N_MIN);
const LOG_NSPAN = Math.log(N_MAX) - LOG_N0;
const LOG_S0 = Math.log(SEC_DOMAIN[0]);
const LOG_SSPAN = Math.log(SEC_DOMAIN[1]) - LOG_S0;
export const xOf = (f: Frame, n: number): number => f.x0 + ((Math.log(n) - LOG_N0) / LOG_NSPAN) * (f.x1 - f.x0);
const clampY = (f: Frame, y: number): number => Math.min(f.y1, Math.max(f.y0, y));
/** Wysokość na osi stosunku (przycięta do ramki). */
export const yRatio = (f: Frame, r: number): number => clampY(f, f.y0 + ((r - RATIO_DOMAIN[0]) / (RATIO_DOMAIN[1] - RATIO_DOMAIN[0])) * (f.y1 - f.y0));
/** Wysokość na osi sekund (log, przycięta do ramki). */
export const ySec = (f: Frame, s: number): number => clampY(f, f.y0 + ((Math.log(Math.max(s, 1e-9)) - LOG_S0) / LOG_SSPAN) * (f.y1 - f.y0));

// ───────────────────────────── linie ─────────────────────────────

/** Linia „urośnięta” do upTo pomiarów z pełnej linii (punkty za upTo powtarzają ostatni widoczny). */
export function grownPoints(full: Vec3[], upTo: number): Vec3[] {
  const out: Vec3[] = new Array(full.length);
  let last = full[0];
  for (let i = 0; i < full.length; i++) {
    if (POINTS[i] <= upTo) last = full[i];
    out[i] = last;
  }
  return out;
}

/**
 * Punkty linii jednego świata: wszystkie punkty POINTS zapisane w linii; punkty za `upTo` powtarzają ostatni
 * widoczny (stała liczba punktów — linie w animacji mieszają się punkt po punkcie).
 */
export function linePoints(f: Frame, L: { run: Float64Array }, y: (v: number) => number, upTo = N_MAX): Vec3[] {
  const out: Vec3[] = [];
  let last: Vec3 | null = null;
  for (let i = 0; i < L.run.length; i++) {
    if (POINTS[i] <= upTo || last === null) last = [xOf(f, POINTS[i]), y(L.run[i]), 0.2];
    out.push(last);
  }
  return out;
}

/** Mieszanka dwóch linii o tej samej liczbie punktów. */
export function mixPoints(a: Vec3[], b: Vec3[], p: number): Vec3[] {
  if (p <= 0) return a;
  if (p >= 1) return b;
  return a.map((q, i) => [q[0] + (b[i][0] - q[0]) * p, q[1] + (b[i][1] - q[1]) * p, q[2]]);
}

export function series(key: string, points: Vec3[], color: Color, opts: { width?: number; opacity?: number; tags?: string[]; dashed?: boolean } = {}): LineSeries {
  return { key, points, color, width: opts.width ?? 1.5, opacity: opts.opacity ?? 0.75, tags: opts.tags, dashed: opts.dashed };
}

/** Pozioma linia na wysokości y przez całą ramkę. */
export function hline(key: string, f: Frame, y: number, color: Color, opts: { width?: number; opacity?: number; dashed?: boolean; tags?: string[] } = {}): LineSeries {
  return {
    key,
    points: [
      [f.x0, y, 0.3],
      [f.x1, y, 0.3],
    ],
    color,
    width: opts.width ?? 2,
    opacity: opts.opacity,
    dashed: opts.dashed,
    tags: opts.tags,
  };
}

export function label(key: string, x: number, y: number, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return { key, pos: [x, y, 0.4], text, style: 'value', ...extra };
}

/** Odczyt w pasie nad wykresem: lewy albo prawy, wiersz 1 albo 2. */
export function bandLabel(f: Frame, key: string, side: 'left' | 'right', row: 1 | 2, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return label(key, side === 'left' ? f.x0 : f.x1, f.y1 + (row === 1 ? f.row1 : f.row2), text, { anchor: side, ...extra });
}

// ───────────────────────────── osie, pas, linia prawdy ─────────────────────────────

export function nAxis(f: Frame): ActorSpec {
  return { kind: 'axis', id: 'os-n', from: [f.x0, f.y0, 0], to: [f.x1, f.y0, 0], ticks: logAxisTicks([N_MIN, N_MAX], 5, fmtInt), title: 'liczba pomiarów (skala logarytmiczna)' };
}

function ratioAxis(f: Frame, title: string, opacity: number): ActorSpec {
  const [lo, hi] = RATIO_DOMAIN;
  return {
    kind: 'axis',
    id: 'os-y',
    from: [f.x0, f.y0, 0],
    to: [f.x0, f.y1, 0],
    ticks: opacity > 0 ? RATIO_TICKS.map((v) => ({ t: (v - lo) / (hi - lo), label: fmtNum(v) })) : [],
    title: opacity > 0 ? title : undefined,
    tickDir: [-1, 0, 0],
    grid: opacity > 0 ? { dir: [1, 0, 0], length: f.x1 - f.x0 } : undefined,
    opacity,
  };
}

function secAxis(f: Frame, title: string, opacity: number): ActorSpec {
  return {
    kind: 'axis',
    id: 'os-s',
    from: [f.x0, f.y0, 0],
    to: [f.x0, f.y1, 0],
    ticks: opacity > 0 ? logAxisTicks(SEC_DOMAIN, 6, (v) => fmtNum(v, 2)) : [],
    title: opacity > 0 ? title : undefined,
    tickDir: [-1, 0, 0],
    grid: opacity > 0 ? { dir: [1, 0, 0], length: f.x1 - f.x0 } : undefined,
    opacity,
  };
}

/** Pas ±10% wokół prawdy na osi stosunku. */
function bandPlane(f: Frame, opacity: number): ActorSpec {
  const a = yRatio(f, 1 - BAND);
  const b = yRatio(f, 1 + BAND);
  return { kind: 'plane', id: 'pas', center: [(f.x0 + f.x1) / 2, (a + b) / 2, -0.1], size: [f.x1 - f.x0, b - a], normal: 'z', color: 'floor', opacity: 0.9 * opacity, tags: ['pas'] };
}

/** Linia prawdy (stosunek 1) z podpisem po lewej, nad linią. */
export function truthLine(f: Frame, text: string, opacity = 1): { line: LineSeries; label: LabelItem } {
  const y = yRatio(f, 1);
  return {
    line: hline('prawda', f, y, 'accent', { width: 2, opacity, tags: ['prawda'] }),
    label: label('prawda', f.x0 + 0.2, y + 0.45, text, { style: 'muted', anchor: 'left', color: 'accent', opacity, tags: ['prawda'], keepLit: true }),
  };
}

// ───────────────────────────── paski udziału (krok 3) ─────────────────────────────

export interface ShareBar {
  key: string;
  share: number;
  color: Color;
  text: string;
  tag: string;
}

/** Paski pod wykresem: cały pasek = suma wszystkich pomiarów, kolorowy kawałek = największy pomiar. */
export function shareBars(f: Frame, bars: ShareBar[], opacity = 1): { blocks: BlockItem[]; labels: LabelItem[] } {
  const w = f.x1 - f.x0;
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  bars.forEach((b, i) => {
    const y = -6.7 - i * 1.9;
    blocks.push({ key: `tlo-${b.key}`, pos: [f.x0 + w / 2, y, 0], size: [w, 0.5, 0.1], color: 'neutral', opacity: 0.3 * opacity, tags: [b.tag], info: 'suma wszystkich pomiarów' });
    const fw = Math.max(0, Math.min(1, b.share)) * w;
    blocks.push({ key: `udzial-${b.key}`, pos: [f.x0 + fw / 2, y, 0.05], size: [Math.max(fw, 1e-4), 0.5, 0.12], color: b.color, opacity, tags: [b.tag], info: b.text });
    labels.push(label(`udzial-${b.key}`, f.x0, y + 0.72, b.text, { anchor: 'left', color: b.color, opacity, tags: [b.tag] }));
  });
  return { blocks, labels };
}

// ───────────────────────────── cała scena ─────────────────────────────

export interface PlotOptions {
  camera: CameraSpec;
  f: Frame;
  /** Krycie osi stosunku i osi sekund (przenikanie w kroku 5); tytuły osi. */
  ratio: number;
  sec: number;
  ratioTitle: string;
  secTitle?: string;
  /** Krycie pasa ±10%. */
  band: number;
  lines: LineSeries[];
  dots?: BlockItem[];
  bars?: BlockItem[];
  labels: LabelItem[];
  caption: string;
}

/** Stała lista aktorów: te same id w każdym obrazie lekcji. */
export function plotScene(o: PlotOptions): SceneSpec {
  return {
    camera: o.camera,
    actors: [
      bandPlane(o.f, o.band),
      nAxis(o.f),
      ratioAxis(o.f, o.ratioTitle, o.ratio),
      secAxis(o.f, o.secTitle ?? 'średnia bieżąca [s]', o.sec),
      { kind: 'lines', id: 'linie', series: o.lines },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: o.dots ?? [] },
      { kind: 'blocks', id: 'paski', shape: 'box', items: o.bars ?? [] },
      { kind: 'labels', id: 'podpisy', items: o.labels },
    ],
    caption: o.caption,
  };
}

/** Zamienia aktora o danym id (klatki animacji). */
export function replaceActor(spec: SceneSpec, actor: ActorSpec): SceneSpec {
  return { ...spec, actors: spec.actors.map((a) => (a.id === actor.id ? actor : a)) };
}

export function actorOf<K extends ActorSpec['kind']>(spec: SceneSpec, id: string, kind: K): Extract<ActorSpec, { kind: K }> | undefined {
  const a = spec.actors.find((x) => x.id === id);
  return a && a.kind === kind ? (a as Extract<ActorSpec, { kind: K }>) : undefined;
}
