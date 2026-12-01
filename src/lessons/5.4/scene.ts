/**
 * Lekcja 5.4 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena (płaska, kamera ortograficzna, obszar ok. 684 × 631 px):
 *   góra — okno 300 klatek logu jako cienkie słupki (wysokość = czas klatki); niebieski = klatka w logu,
 *          pomarańczowy = klatka zapisana; nad wykresem „grzebień” — znaczniki zapisanych klatek;
 *          pod spodem miniatura całej minuty (linia) z ramką okna;
 *   dół  — „starty”: rząd kwadratów 1…k, nad każdym słupek ze średnią zapisanych klatek przy tym starcie
 *          (oś 15–29 ms w krokach), przerywana pozioma kreska `ink` = średnia całego logu.
 *   Piaskownica może dołożyć z prawej poziomy histogram średnich z prostych prób losowych (ta sama oś).
 * Zestaw aktorów jest zawsze ten sam (puste, gdy nic nie ma); klucze stałe — przejścia są płynne.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, PlaneSpec, SceneSpec, Vec3 } from '../../engine/types';
import { N_FRAMES, STARTS_AXIS, WINDOW, type StartResult } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const klatek = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');
export const startow = (n: number): string => fmtCount(n, 'start', 'starty', 'startów');
export const probek = (n: number): string => fmtCount(n, 'próbka', 'próbki', 'próbek');
export const skokow = (n: number): string => fmtCount(n, 'skok', 'skoki', 'skoków');
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
/** Milisekundy z d miejscami: „16,4 ms”. */
export const msF = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;

// ───────────────────────────── układ ─────────────────────────────

/** Kamera kroków i piaskownicy (obszar ok. 684 × 631 px). */
export const CAM_MAIN: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
/** Kamera pułapek (ok. 667 × 450 px) i zadań (ok. 624 × 470 px). */
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.8, viewWidth: 23.4 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.6, viewWidth: 23.4 };

/** Poziome granice wykresów (wspólne dla obu części). */
export const X0 = -9.5;
/** Lewa krawędź tytułów. */
export const LEFT = -11.2;
export const X1 = 11.2;

export interface Layout {
  /** Wykres klatek: podstawa, wysokość dla FRAME_MAX ms, znaczniki grzebienia. */
  frameBase: number;
  frameH: number;
  combY: number;
  /** Miniatura: podstawa i wysokość. */
  miniBase: number;
  miniH: number;
  /** Wykres startów: dół i góra osi, rząd kwadratów, podpisy. */
  startBase: number;
  startTop: number;
  rowY: number;
  titleTop: number;
  titleStarts: number;
  bottomText: number;
  /** Prawa krawędź słupków startów (z histogramem z boku — węższa). */
  barsRight: number;
}

/** Układ kroków i piaskownicy. */
export const MAIN: Layout = {
  frameBase: 4.4,
  frameH: 4.8,
  combY: 9.55,
  miniBase: 1.35,
  miniH: 0.75,
  startBase: -7.0,
  startTop: 0.35,
  rowY: -7.55,
  titleTop: 10.25,
  titleStarts: 0.85,
  bottomText: -9.3,
  barsRight: X1,
};

/** Układ pułapek (ok. 667 × 450 px, kamera CAM_TRAP). */
export const TRAP: Layout = {
  frameBase: 3.1,
  frameH: 3.1,
  combY: 6.6,
  miniBase: 0.6,
  miniH: 0.6,
  startBase: -5.3,
  startTop: -0.6,
  rowY: -5.75,
  titleTop: 7.3,
  titleStarts: -0.05,
  bottomText: -7.3,
  barsRight: X1,
};

/** Układ zadań (ok. 624 × 470 px, kamera CAM_TASK). */
export const TASK: Layout = {
  frameBase: 3.6,
  frameH: 3.5,
  combY: 7.45,
  miniBase: 1.0,
  miniH: 0.7,
  startBase: -5.9,
  startTop: -0.3,
  rowY: -6.4,
  titleTop: 8.2,
  titleStarts: 0.3,
  bottomText: -8.1,
  barsRight: X1,
};

/** Czas klatki odpowiadający pełnej wysokości wykresu klatek (ms). */
export const FRAME_MAX = 30;

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });
export { label };

// ───────────────────────────── wykres klatek ─────────────────────────────

/** Środek słupka klatki o pozycji j w oknie (0…WINDOW − 1). */
export const frameX = (j: number, x0 = X0, x1 = X1, w = WINDOW): number => x0 + ((j + 0.5) * (x1 - x0)) / w;

/** Słupki okna: klatki od `from` (numer od 1). `picked(f)` — czy klatka f jest zapisana. */
export function frameBars(values: ArrayLike<number>, from: number, picked: (f: number) => boolean, L: Layout, x0 = X0, x1 = X1, w = WINDOW): BlockItem[] {
  const out: BlockItem[] = [];
  const pitch = (x1 - x0) / w;
  for (let j = 0; j < w; j++) {
    const f = from + j;
    const v = values[f - 1];
    const h = Math.max(0.02, (L.frameH * Math.min(FRAME_MAX, Math.max(0, v))) / FRAME_MAX);
    const on = picked(f);
    out.push({
      key: j,
      pos: [frameX(j, x0, x1, w), L.frameBase + h / 2, 0],
      size: [pitch * 0.82, h, 0.1],
      color: on ? 'orange' : 'blue',
      tags: on ? ['log', 'zapisane'] : ['log'],
      info: `klatka ${fmtInt(f)}: ${msF(v, 1)}${on ? ' — zapisana' : ''}`,
    });
  }
  return out;
}

/** Znaczniki grzebienia nad zapisanymi klatkami okna (najwyżej do klatki `upTo`). */
export function combMarks(from: number, k: number, start: number | null, L: Layout, upTo = Infinity, x0 = X0, x1 = X1, w = WINDOW): BlockItem[] {
  if (start === null) return [];
  const out: BlockItem[] = [];
  const pitch = (x1 - x0) / w;
  for (let f = start; f < from + w; f += k) {
    if (f < from || f > upTo) continue;
    out.push({ key: `z${f - from}`, pos: [frameX(f - from, x0, x1, w), L.combY, 0.2], size: [Math.max(0.07, pitch * 0.9), 0.36, 0.1], color: 'accent', tags: ['grzebien'], info: `zapisana klatka ${fmtInt(f)}` });
  }
  return out;
}

/** Oś pozioma okna: kreski co 50 klatek. */
export function frameAxis(from: number, L: Layout, x0 = X0, x1 = X1, w = WINDOW): AxisSpec {
  const ticks = [];
  for (let f = Math.ceil(from / 50) * 50; f < from + w - 12; f += 50) ticks.push({ t: (f - from + 0.5) / w, label: fmtInt(f) });
  return { kind: 'axis', id: 'os-klatek', from: [x0, L.frameBase, 0], to: [x1, L.frameBase, 0], ticks };
}

/** Oś pionowa wykresu klatek: 0–30 ms. */
export function frameYAxis(L: Layout, x0 = X0): AxisSpec {
  const ticks = [0, 10, 20, 30].map((v) => ({ t: v / FRAME_MAX, label: fmtInt(v) }));
  return { kind: 'axis', id: 'os-ms-klatek', from: [x0 - 0.15, L.frameBase, 0], to: [x0 - 0.15, L.frameBase + L.frameH, 0], ticks, tickDir: [-1, 0, 0] };
}

/** Miniatura całej minuty: najwyższa z każdej pary klatek (1 800 punktów — skoki zostają widoczne). */
export function miniLine(values: ArrayLike<number>, L: Layout, x0 = X0, x1 = X1): LineSeries {
  const pts: Vec3[] = [];
  const n = values.length;
  for (let i = 0; i < n; i += 2) {
    const v = Math.max(values[i], values[Math.min(n - 1, i + 1)]);
    pts.push([x0 + ((i + 1) * (x1 - x0)) / n, L.miniBase + (L.miniH * Math.min(FRAME_MAX, Math.max(0, v))) / FRAME_MAX, 0]);
  }
  return { key: 'miniatura', points: pts, color: 'blue', width: 1, tags: ['log'] };
}

/** Ramka okna na miniaturze. */
export function miniFrame(from: number, L: Layout, x0 = X0, x1 = X1, w = WINDOW, n = N_FRAMES): PlaneSpec {
  const a = x0 + ((from - 1) * (x1 - x0)) / n;
  const b = x0 + ((from - 1 + w) * (x1 - x0)) / n;
  return { kind: 'plane', id: 'okno', center: [(a + b) / 2, L.miniBase + L.miniH / 2, -0.1], size: [b - a, L.miniH + 0.2], normal: 'z', color: 'accent', opacity: 0.18, outline: true, tags: ['okno'] };
}

// ───────────────────────────── wykres startów ─────────────────────────────

export interface StartsChart {
  results: readonly StartResult[] | null;
  /** Liczba możliwych startów (k); kwadraty rysujemy nawet bez wyników. */
  k: number;
  /** Ile pierwszych słupków pokazać (animacja). */
  count: number;
  /** Bieżący start grzebienia (kwadrat wyróżniony) albo brak. */
  current: number | null;
  domain: [number, number];
}

/** Co który start podpisać, żeby było najwyżej ok. 12 podpisów. */
export function labelEvery(k: number): number {
  for (const m of [1, 2, 5, 10, 20]) if (k / m <= 12) return m;
  return 50;
}

export function startBars(c: StartsChart, L: Layout): { bars: BlockItem[]; squares: BlockItem[]; numbers: LabelItem[] } {
  const pitch = (L.barsRight - X0) / c.k;
  const y = linearScale(c.domain, [L.startBase, L.startTop]);
  const bars: BlockItem[] = [];
  const squares: BlockItem[] = [];
  const numbers: LabelItem[] = [];
  const m = labelEvery(c.k);
  for (let r = 1; r <= c.k; r++) {
    const x = X0 + (r - 0.5) * pitch;
    const res = c.results?.[r - 1];
    if (res && r <= c.count) {
      const top = Math.min(L.startTop, Math.max(L.startBase, y(res.mean)));
      const h = Math.max(0.03, top - L.startBase);
      bars.push({
        key: `s${r}`,
        pos: [x, L.startBase + h / 2, 0],
        size: [pitch * 0.72, h, 0.1],
        color: 'orange',
        tags: ['starty', `start-${r}`],
        info: `start ${fmtInt(r)}: ${probek(res.size)}, w tym ${skokow(res.spikes)}; średnia ${msF(res.mean, 2)} (bez szumu ${msF(res.clean, 2)})`,
      });
    }
    const on = c.current === r;
    const side = Math.min(0.5, pitch * 0.7);
    squares.push({ key: `q${r}`, pos: [x, L.rowY, 0], size: [side, side, 0.1], color: on ? 'accent' : 'neutral', opacity: on ? 1 : 0.55, tags: on ? ['kwadraty', 'biezacy'] : ['kwadraty'], info: `start ${fmtInt(r)}` });
    if (r === 1 || r % m === 0) {
      if (!(r === 1 && m > 1 && m * pitch < 0.9)) numbers.push(label(`n${r}`, [x, L.rowY - 0.6, 0], fmtInt(r), { style: 'muted' }));
    }
  }
  return { bars, squares, numbers };
}

/** Oś pionowa wykresu startów. */
export function startAxis(domain: [number, number], L: Layout, digits = 0): AxisSpec {
  const span = domain[1] - domain[0];
  const ticks = axisTicks(domain, span > 6 ? 8 : 5, (v) => fmtNum(v, digits)).filter((t) => t.t <= 0.93);
  return { kind: 'axis', id: 'os-startow', from: [X0 - 0.15, L.startBase, 0], to: [X0 - 0.15, L.startTop, 0], ticks, tickDir: [-1, 0, 0] };
}

/** Pozioma przerywana kreska prawdy (średnia całego logu) na wykresie startów. */
export function truthLine(value: number, domain: [number, number], L: Layout, right = X1): LineSeries {
  const y = linearScale(domain, [L.startBase, L.startTop])(Math.min(domain[1], Math.max(domain[0], value)));
  return { key: 'prawda', points: [[X0, y, 0.3], [right, y, 0.3]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] };
}

/** Poziomy histogram (z prawej strony wykresu startów): koszyki wzdłuż osi ms, długość = liczba wyników. */
export function sideHist(values: ArrayLike<number> | null, domain: [number, number], L: Layout, x0: number, x1: number, bins = 28): BlockItem[] {
  if (!values || values.length === 0) return [];
  const counts = new Array<number>(bins).fill(0);
  const w = (domain[1] - domain[0]) / bins;
  for (let i = 0; i < values.length; i++) {
    const b = Math.floor((values[i] - domain[0]) / w);
    if (b >= 0 && b < bins) counts[b]++;
  }
  const peak = Math.max(1, ...counts);
  const y = linearScale(domain, [L.startBase, L.startTop]);
  const hh = (L.startTop - L.startBase) / bins;
  return counts.map((c, b) => {
    const len = c > 0 ? Math.max(0.04, ((x1 - x0) * c) / peak) : 0.01;
    return {
      key: `h${b}`,
      pos: [x0 + len / 2, y(domain[0] + (b + 0.5) * w), 0],
      size: [len, hh * 0.85, 0.1],
      color: 'neutral' as Color,
      opacity: c > 0 ? 1 : 0,
      tags: ['losowe'],
      info: `${prob(c)} ze średnią od ${fmtFixed(domain[0] + b * w, 2)} do ${fmtFixed(domain[0] + (b + 1) * w, 2)} ms`,
    };
  });
}

// ───────────────────────────── cała scena ─────────────────────────────

export interface StageOptions {
  /** Czasy klatek (z szumem) dla bieżących ustawień. */
  values: ArrayLike<number>;
  /** Pierwsza klatka okna (od 1). */
  from: number;
  /** Krok i start zapisu (start = null — nic nie zapisujemy). */
  k: number;
  start: number | null;
  /** Grzebień i pomarańczowe słupki tylko do tej klatki (animacja). */
  upTo?: number;
  starts: StartsChart | null;
  truth: number;
  title: string;
  startsTitle: string;
  /** Napis pod wykresem startów, z prawej (krótki odczyt). */
  read: string;
  caption: string;
  side?: { values: ArrayLike<number> | null; title: string } | null;
  camera?: CameraSpec;
  /** Gotowe słupki okna (pamięć podręczna klatek animacji). */
  barItems?: BlockItem[];
  /** Gotowa miniatura (pamięć podręczna). */
  mini?: LineSeries;
}

export function stage(o: StageOptions, L: Layout = MAIN): SceneSpec {
  const upTo = o.upTo ?? Infinity;
  const picked = (f: number): boolean => o.start !== null && f >= o.start && f <= upTo && (f - o.start) % o.k === 0;
  const domain = o.starts?.domain ?? STARTS_AXIS;
  const right = o.side ? 6.0 : X1;
  const chart = o.starts ? startBars(o.starts, { ...L, barsRight: right }) : { bars: [], squares: [], numbers: [] };
  const lines: LineSeries[] = [o.mini ?? miniLine(o.values, L)];
  if (o.starts) lines.push(truthLine(o.truth, domain, L, o.side ? X1 : right));
  const labels: LabelItem[] = [
    label('tytul', [LEFT, L.titleTop, 0], o.title, { style: 'title', anchor: 'left', keepLit: true, tags: ['log'] }),
    label('legenda', [X1, L.titleTop, 0], 'pomarańczowe = zapisane', { style: 'muted', anchor: 'right', color: 'orange', tags: ['zapisane'] }),
    label('mini', [X0, L.miniBase + L.miniH + 0.5, 0], `cała minuta: ${klatek(o.values.length)}; ramka = okno powyżej`, { style: 'muted', anchor: 'left', tags: ['okno'] }),
    ...chart.numbers,
  ];
  if (o.starts) {
    labels.push(label('tytul-startow', [LEFT, L.titleStarts, 0], o.startsTitle, { style: 'title', anchor: 'left', keepLit: true, tags: ['starty'] }));
    labels.push(label('legenda-prawdy', [X1, L.titleStarts, 0], `przerywana: cały log, ${msF(o.truth, 2)}`, { style: 'muted', anchor: 'right', tags: ['prawda'] }));
    labels.push(label('podpis-startow', [LEFT, L.bottomText, 0], 'kwadrat = start', { style: 'muted', anchor: 'left', tags: ['kwadraty'] }));
    if (o.read) labels.push(label('odczyt', [X1, L.bottomText, 0], o.read, { anchor: 'right', tags: ['starty'] }));
  }
  if (o.side) labels.push(label('tytul-boku', [X1, L.rowY, 0], o.side.title, { style: 'muted', anchor: 'right', tags: ['losowe'] }));
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'log', shape: 'box', items: o.barItems ?? frameBars(o.values, o.from, picked, L) },
    { kind: 'blocks', id: 'grzebien', shape: 'box', items: combMarks(o.from, o.k, o.start, L, upTo) },
    frameAxis(o.from, L),
    frameYAxis(L),
    miniFrame(o.from, L),
    { kind: 'blocks', id: 'starty', shape: 'box', items: chart.bars },
    { kind: 'blocks', id: 'kwadraty', shape: 'box', items: chart.squares },
    { kind: 'blocks', id: 'losowe', shape: 'box', items: o.side ? sideHist(o.side.values, domain, L, right + 0.5, X1) : [] },
    { ...startAxis(domain, L, domain[1] - domain[0] < 3 ? 1 : 0), opacity: o.starts ? 1 : 0 },
    { kind: 'lines', id: 'kreski', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: o.camera ?? CAM_MAIN, actors, caption: o.caption };
}
