/**
 * Lekcja 6.14 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna), jedna oś pozioma (czas klatki sesji albo czas ładowania) wspólna dla trzech pasów:
 *   • u góry populacja: szare klocki (jeden na sesję, histogram co 0,5 ms) albo szara krzywa rozkładu; przerywana
 *     pionowa linia w kolorze osi = prawdziwy percentyl (z podpisem), opcjonalnie linia wymagania (accent);
 *   • w środku próba: niebieskie kropki ułożone w słupki (wykres kropkowy), krótka niebieska kreska = średnia,
 *     lampki na wybranych pomiarach;
 *   • u dołu flagi granic (pomarańczowe, kształt chorągiewki mówi, która to granica: ufność — wąska, predykcja —
 *     średnia, tolerancja — szeroka; szara = metoda odradzana) z cienką linią w górę do populacji, nazwą, liczbą
 *     i licznikiem „poniżej: …% sesji”; ALBO stos kresek „100 prób” (granica nad prawdą — cienka, pod — gruba z lampką).
 * Id aktorów są stałe we wszystkich obrazach.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, OverlaySpec, SceneSpec } from '../../engine/types';

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const sesjiGen = (n: number): string => fmtCountCase(n, 'sesji', 'sesji');
export const sesjach = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
/** „57 / 100”. */
export const ofHundred = (k: number, n: number): string => `${fmtInt(k)} / ${fmtInt(n)}`;
export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const f3 = (x: number): string => fmtFixed(x, 3);
export const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;
export const pct0 = (x: number): string => fmtPct(x, 0);
export const pct1 = (x: number): string => fmtPct(x, 1);
/** Ułamek z dwoma miejscami: „0,95”. */
export const share2 = (x: number): string => fmtFixed(x, 2);
export const pName = (cov: number): string => `p${fmtNum(cov * 100, 1)}`;

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── układy ─────────────────────────────

export interface Layout {
  cam: CameraSpec;
  /** Oś: zakres x na scenie i wysokość linii osi. */
  x: [number, number];
  axisY: number;
  /** Populacja: podstawa, największa wysokość, wysokość podpisów prawdy i wymagania. */
  popBase: number;
  popH: number;
  topLabelY: number;
  /** Kropki próby: podstawa, odstęp słupków. */
  dotBase: number;
  dot: number;
  /** Wiersze flag (y) i odstęp licznika pod nazwą. */
  rows: number[];
  counterGap: number;
  /** Pas stosu „100 prób”: górna i dolna krawędź. */
  stack: [number, number];
  /** Lewa i prawa krawędź na podpisy liczników. */
  edge: [number, number];
}

const cam = (vh: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: vh, viewWidth: 23.4 });

export const L_STEPS: Layout = {
  cam: cam(21.6), x: [-10.2, 10.2], axisY: 0.85, popBase: 4.4, popH: 5.3, topLabelY: 10.15, dotBase: 1.45, dot: 0.26,
  rows: [-2.45, -4.55, -6.65, -8.75], counterGap: 0.72, stack: [-1.75, -10.1], edge: [-11.3, 11.3],
};
export const L_SMALL: Layout = {
  cam: cam(15.8), x: [-10.2, 10.2], axisY: 0.35, popBase: 2.55, popH: 4.0, topLabelY: 7.25, dotBase: 0.9, dot: 0.24,
  rows: [-2.4, -4.2, -5.95, -5.95], counterGap: 0.68, stack: [-1.35, -7.4], edge: [-11.3, 11.3],
};

// ───────────────────────────── opis obrazu ─────────────────────────────

export type FlagKind = 'ci' | 'pred' | 'tol' | 'pos';
const ROW: Record<FlagKind, number> = { ci: 0, pred: 1, tol: 2, pos: 3 };
const PENNANT: Record<FlagKind, number> = { ci: 0.3, pred: 0.65, tol: 1.15, pos: 1.15 };

export interface Flag {
  kind: FlagKind;
  /** Górna granica (i dolna przy przedziale dwustronnym). */
  value: number;
  lo?: number;
  /** Podpis: „ufność: 16,73 ms”; drugi wiersz: „poniżej: 64% sesji”. */
  text: string;
  counter?: string;
  /** Szara = metoda odradzana. */
  gray?: boolean;
  /** 0…1 — krycie podpisów (np. schowane pod tabelą). */
  labelOpacity?: number;
  /** Wiersz (domyślnie wg rodzaju). */
  row?: number;
}

export interface StackRow {
  hi: number;
  lo?: number;
  hit: boolean;
}

export interface Look {
  domain: [number, number];
  /** Kreski osi co tyle jednostek, podpis co tyle kresek. */
  tick: number;
  labelEvery: number;
  axisTitle: string;
  /** Populacja: wartości sesji (klocki) albo gęstość (krzywa). */
  popValues?: ArrayLike<number> | null;
  popBin?: number;
  popCurve?: ((v: number) => number) | null;
  popOpacity?: number;
  truth?: { value: number; text: string } | null;
  req?: { value: number; text: string } | null;
  /** Próba: wartości w kolejności losowania (klucz = numer), średnia, lampki (numery). */
  dots?: { values: ArrayLike<number>; mean: number | null; lamps: number[] } | null;
  flags?: Flag[];
  stack?: { rows: StackRow[]; trail: number; gray?: boolean; counters: string[]; side?: 'left' | 'right' } | null;
  overlays?: OverlaySpec[];
  caption: string;
  emphasize?: string[];
}

const clampTo = (d: [number, number], v: number): number => Math.min(d[1], Math.max(d[0], v));

/**
 * Pozycje kropek próby: słupki co `L.dot` jednostek osi, w słupku od dołu w kolejności losowania. Gdy słupek nie
 * mieści się pod populacją, kropki w pionie gęstnieją. Zwraca położenia i średnicę kropki.
 */
export function dotPositions(values: ArrayLike<number>, x: (v: number) => number, L: Layout): { pos: Array<[number, number]>; size: number } {
  const counts = new Map<number, number>();
  const bins: Array<[number, number]> = [];
  let tallest = 1;
  for (let i = 0; i < values.length; i++) {
    const b = Math.round(x(values[i]) / L.dot);
    const c = counts.get(b) ?? 0;
    counts.set(b, c + 1);
    tallest = Math.max(tallest, c + 1);
    bins.push([b, c]);
  }
  const room = L.popBase - L.dotBase - 0.25;
  const pitch = Math.min(L.dot, room / tallest);
  return { pos: bins.map(([b, c]) => [b * L.dot, L.dotBase + (c + 0.5) * pitch]), size: Math.min(L.dot * 0.85, Math.max(0.06, pitch * 1.05)) };
}

const popMemo = new WeakMap<object, Map<string, BlockItem[]>>();

/** Klocki populacji: jeden na sesję, kolumny histogramu co `bin` (liczone raz na układ, potem z pamięci podręcznej). */
function buildPop(vals: ArrayLike<number>, bin: number, popOp: number, L: Layout, domain: [number, number], x: (v: number) => number, xc: (v: number) => number): BlockItem[] {
  const out: BlockItem[] = [];
  const cols = new Map<number, number>();
  for (let i = 0; i < vals.length; i++) {
    const b = Math.floor(vals[i] / bin + 1e-9);
    cols.set(b, (cols.get(b) ?? 0) + 1);
  }
  const tallest = Math.max(1, ...cols.values());
  const h = Math.min(0.09, L.popH / tallest);
  const w = Math.abs(x(domain[0] + bin) - x(domain[0])) * 0.86;
  const fill = new Map<number, number>();
  for (let i = 0; i < vals.length; i++) {
    const b = Math.floor(vals[i] / bin + 1e-9);
    const c = fill.get(b) ?? 0;
    fill.set(b, c + 1);
    const cx = xc((b + 0.5) * bin);
    out.push({ key: `p${i}`, pos: [cx, L.popBase + (c + 0.5) * h, -0.1], size: [w, h * 0.82, 0.04], color: 'neutral', opacity: popOp, tags: ['populacja'], info: `sesja populacji: ${fmtFixed(vals[i], 1)}` });
  }
  return out;
}

export function scene(L: Layout, look: Look): SceneSpec {
  const x = linearScale(look.domain, L.x);
  const xc = (v: number): number => x(clampTo(look.domain, v));
  const popTop = L.popBase + L.popH;
  const pop: BlockItem[] = [];
  const dots: BlockItem[] = [];
  const marks: BlockItem[] = [];
  const lamps: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];

  // ── populacja
  const popOp = look.popOpacity ?? 0.5;
  if (look.popValues) {
    const bin = look.popBin ?? 0.5;
    const key = `${L.popBase}|${L.popH}|${L.x[0]}|${look.domain[0]}|${look.domain[1]}|${bin}|${popOp}`;
    let byKey = popMemo.get(look.popValues);
    if (!byKey) popMemo.set(look.popValues, (byKey = new Map()));
    let cached = byKey.get(key);
    if (!cached) {
      cached = buildPop(look.popValues, bin, popOp, L, look.domain, x, xc);
      byKey.set(key, cached);
    }
    pop.push(...cached);
  }
  if (look.popCurve) {
    const K = 120;
    const ys: number[] = [];
    for (let j = 0; j <= K; j++) ys.push(look.popCurve(look.domain[0] + ((look.domain[1] - look.domain[0]) * j) / K));
    const top = Math.max(...ys);
    lines.push({ key: 'krzywa', points: ys.map((v, j) => [x(look.domain[0] + ((look.domain[1] - look.domain[0]) * j) / K), L.popBase + (v / top) * L.popH, -0.05]), color: 'neutral', width: 2, opacity: Math.min(1, popOp + 0.3), tags: ['populacja'] });
  } else lines.push({ key: 'krzywa', points: [[L.x[0], L.popBase, -0.05], [L.x[0], L.popBase, -0.05]], color: 'neutral', width: 2, opacity: 0, tags: ['populacja'] });
  lines.push({ key: 'podstawa', points: [[L.x[0], L.popBase - 0.02, -0.1], [L.x[1], L.popBase - 0.02, -0.1]], color: 'grid', width: 1, opacity: look.popValues || look.popCurve ? 1 : 0 });

  // ── dolna krawędź linii pionowych
  const flagsBottom = look.stack ? L.stack[1] : L.rows[Math.min(L.rows.length - 1, Math.max(0, ...(look.flags ?? []).map((f) => f.row ?? ROW[f.kind])))] - 0.4;

  // ── prawda i wymaganie
  if (look.truth) {
    const tx = xc(look.truth.value);
    lines.push({ key: 'prawda', points: [[tx, flagsBottom, 0.15], [tx, popTop + 0.2, 0.15]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    labels.push({ key: 'prawda', pos: [tx - 0.12, L.topLabelY, 0.2], text: look.truth.text, anchor: 'right', tags: ['prawda'], keepLit: true });
  }
  if (look.req) {
    const rx = xc(look.req.value);
    lines.push({ key: 'wymaganie', points: [[rx, flagsBottom, 0.14], [rx, popTop + 0.2, 0.14]], color: 'accent', width: 2, tags: ['wymaganie'] });
    labels.push({ key: 'wymaganie', pos: [rx + 0.12, L.topLabelY, 0.2], text: look.req.text, anchor: 'left', color: 'accent', tags: ['wymaganie'], keepLit: true });
  }

  // ── próba
  const d = look.dots;
  if (d) {
    const { pos, size } = dotPositions(d.values, xc, L);
    const lit = new Set(d.lamps);
    for (let i = 0; i < d.values.length; i++) {
      dots.push({ key: `d${i}`, pos: [pos[i][0], pos[i][1], 0], size, color: 'blue', opacity: 0.9, tags: ['proba'], info: `sesja próby nr ${fmtInt(i + 1)}: ${fmtFixed(d.values[i], 2)}` });
      if (lit.has(i)) lamps.push({ key: `d${i}`, pos: [pos[i][0], pos[i][1] + size * 1.1, 0.1], size: L.dot * 0.7, color: 'orange', glow: true, tags: ['lampka'], info: `sesja próby nr ${fmtInt(i + 1)}: ${fmtFixed(d.values[i], 2)}` });
    }
    if (d.mean !== null) {
      const mx = xc(d.mean);
      lines.push({ key: 'srednia', points: [[mx, L.axisY + 0.05, 0.1], [mx, L.dotBase - 0.05, 0.1]], color: 'blue', width: 4, tags: ['srednia'] });
    }
  }
  if (!d || d.mean === null) lines.push({ key: 'srednia', points: [[L.x[0], L.axisY, 0.1], [L.x[0], L.axisY, 0.1]], color: 'blue', width: 4, opacity: 0 });

  // ── flagi
  for (const f of look.flags ?? []) {
    const row = L.rows[f.row ?? ROW[f.kind]];
    const color: Color = f.gray ? 'neutral' : 'orange';
    const hx = xc(f.value);
    const w = PENNANT[f.kind];
    const poles = f.lo === undefined ? [hx] : [xc(f.lo), hx];
    poles.forEach((px, j) => {
      lines.push({ key: `maszt-${f.kind}-${j}`, points: [[px, row - 0.3, 0.05], [px, popTop + 0.1, 0.05]], color, width: 1, opacity: 0.6, tags: [`flaga-${f.kind}`] });
    });
    marks.push({ key: `flaga-${f.kind}`, pos: [hx + w / 2, row + 0.12, 0.08], size: [w, 0.42, 0.04], color, opacity: f.kind === 'pos' ? 0.65 : 1, tags: [`flaga-${f.kind}`] });
    if (f.lo !== undefined) {
      const lx = xc(f.lo);
      marks.push({ key: `pas-${f.kind}`, pos: [(lx + hx) / 2, row - 0.25, 0.06], size: [Math.max(0.02, hx - lx), 0.09, 0.04], color, tags: [`flaga-${f.kind}`] });
    }
    let leftSide = hx > (L.x[0] + L.x[1]) / 2 - 2;
    let lx = leftSide ? hx - 0.18 : hx + w + 0.18;
    if (f.lo !== undefined) {
      // przedział dwustronny: podpis obok szerszej strony, a gdy nigdzie nie ma miejsca — wewnątrz przedziału
      const need = (Math.max(f.text.length * 8.8, (f.counter?.length ?? 0) * 7) + 16) / 27;
      const loX = xc(f.lo);
      if (L.edge[1] - (hx + w + 0.18) >= need) {
        leftSide = false;
        lx = hx + w + 0.18;
      } else if (loX - 0.18 - L.edge[0] >= need) {
        leftSide = true;
        lx = loX - 0.18;
      } else {
        leftSide = true;
        lx = hx - 0.18;
      }
    }
    const anchor = leftSide ? 'right' : 'left';
    const op = f.labelOpacity ?? 1;
    labels.push({ key: `flaga-${f.kind}`, pos: [lx, row + 0.12, 0.2], text: f.text, anchor, color, style: 'value', tags: [`flaga-${f.kind}`], keepLit: true, opacity: op });
    if (f.counter) labels.push({ key: `licznik-${f.kind}`, pos: [lx, row + 0.12 - L.counterGap, 0.2], text: f.counter, anchor, tags: [`flaga-${f.kind}`], keepLit: true, opacity: op });
  }

  // ── stos „100 prób”
  const st = look.stack;
  if (st) {
    const n = Math.max(1, st.rows.length);
    const pitch = (L.stack[0] - L.stack[1]) / 100;
    const color: Color = st.gray ? 'neutral' : 'orange';
    st.rows.forEach((r, j) => {
      const y = L.stack[0] - (j + 0.5) * pitch;
      const a = xc(r.lo ?? r.hi - st.trail);
      const b = xc(r.hi);
      lines.push({ key: `r${j}`, points: [[a, y, 0.05], [b, y, 0.05]], color, width: r.hit ? 1 : 3.5, opacity: r.hit ? 0.5 : 1, tags: [r.hit ? 'nad' : 'pod'] });
      if (!r.hit) lamps.push({ key: `r${j}`, pos: [b, y, 0.1], size: Math.max(0.1, pitch * 1.6), color: 'orange', glow: true, tags: ['pod'] });
    });
    void n;
    const right = st.side === 'right';
    st.counters.forEach((c, i) => {
      labels.push({ key: `stos${i}`, pos: [right ? L.edge[1] : L.edge[0], L.stack[0] - 0.35 - i * 0.75, 0.2], text: c, anchor: right ? 'right' : 'left', style: i === 0 ? 'value' : 'normal', color: i === 0 ? color : undefined, tags: ['stos'], keepLit: true });
    });
  }

  // ── oś
  const ticks: AxisTick[] = [];
  const [d0, d1] = look.domain;
  const nT = Math.round((d1 - d0) / look.tick);
  for (let i = 0; i <= nT; i++) {
    const v = d0 + i * look.tick;
    ticks.push({ t: i / nT, ...(i % look.labelEvery === 0 ? { label: fmtNum(v, 1) } : {}) });
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os', from: [L.x[0], L.axisY, 0], to: [L.x[1], L.axisY, 0], ticks, title: look.axisTitle },
    { kind: 'blocks', id: 'populacja', shape: 'box', items: pop },
    { kind: 'blocks', id: 'proba', shape: 'sphere', items: dots },
    { kind: 'blocks', id: 'flagi', shape: 'box', items: marks },
    { kind: 'blocks', id: 'lampki', shape: 'sphere', items: lamps, glowMinSize: L.cam.viewHeight! * 0.012 },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: L.cam, actors, ...(look.overlays && look.overlays.length ? { overlays: look.overlays } : {}), caption: look.caption, ...(look.emphasize ? { emphasize: look.emphasize } : {}) };
}
