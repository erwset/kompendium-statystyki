/**
 * Lekcja 12.2 — obraz: plan Stacji z góry pod kątem 45° (od południa), nad każdą komórką słupek o wysokości = wartość mapy.
 * Niebieski = czas/obecność, pomarańczowy = zdarzenia albo wkład jednej sesji (część słupka, obwódka), szary = za mało czasu.
 * Każdy obraz ma ten sam komplet aktorów (klocki o zerowej wysokości, obwódki o przezroczystości 0) — przejścia nie migają.
 */
import { niceTicks } from '../../engine/scales';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, Env, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { cellCenter } from '../../stats/spatial';
import { ZONE_IDS, zoneBox } from '../../world';
import { CELL, DOMINANCE, HALF, ZONE_NAMES, eventMaps, hoursOf, planGrid, rateMap, type MapResult, type Mode, type WorldOptions } from './model';

// ───────────────────────────── teksty ─────────────────────────────

/** Udział z jednym miejscem po przecinku: „47,2%”. */
export const pct = (x: number): string => fmtPct(x, 1);
export const probek = (n: number): string => fmtCount(n, 'próbka', 'próbki', 'próbek');
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Tempo na godzinę z jednym miejscem: „30,1 na godzinę” (pełne słowo — bez podwójnej kropki na końcu zdania). */
export const perHour = (x: number): string => `${fmtFixed(x, 1)} na godzinę`;
export const hoursText = (h: number): string => `${fmtFixed(h, 2)} h`;

// ───────────────────────────── kamery ─────────────────────────────

/** Od południa, 45° w dół: Taras i Hol z przodu, Arena w głębi. */
export const CAM_SIDE: CameraSpec = { mode: 'persp', position: [-1, 21, 19], target: [-1, 1.2, -1], fov: 32, viewWidth: 25, orbit: true };
/** Z góry (pionowo): „góra” kadru = Arena (−z). */
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0, 40, 0.01], target: [0, 0, 0], fov: 32, viewWidth: 23, orbit: true };
/** Spłaszczona kamera do pułapek i zadań (płaskie obrazy). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 40, 0.61], target: [0, 0, 0.6], viewHeight: 25, viewWidth: 27 };

export const H_MAX = 6;
const BAR = 0.8;
const STUB = 0.15;
const AXIS_X = -HALF - 0.8;
const AXIS_Z = -HALF;

// ───────────────────────────── opis mapy do narysowania ─────────────────────────────

export type BarKind = 'czas' | 'zdarzenia' | 'tempo';

export interface MapView {
  /** Wartość w każdej komórce siatki (NaN = za mało czasu). */
  values: ArrayLike<number>;
  kind: BarKind;
  /** Część słupka od największej sesji (0…1) — tylko w kroku rozkładu. */
  topPart?: ArrayLike<number> | null;
  /** Udział największej sesji (do obwódki). */
  dominance?: ArrayLike<number> | null;
  axisTitle: string;
  /** Mnożnik wartości do podpisów osi (np. 100 dla procentów). */
  axisScale?: number;
  /** Wysokości jak w tej skali (do klatek animacji); domyślnie maksimum mapy. */
  vmax?: number;
  info?: (c: number) => string;
  /** Bok komórki (m); domyślnie CELL. */
  cell?: number;
}

export function mapMax(values: ArrayLike<number>, cell: number = CELL): number {
  const { zone } = planGrid(cell);
  let m = 0;
  for (let c = 0; c < values.length; c++) if (zone[c] >= 0 && Number.isFinite(values[c]) && values[c] > m) m = values[c];
  return m;
}

/** Wysokości słupków (komórki w strefach) przy skali vmax. */
export function heightsOf(values: ArrayLike<number>, vmax: number): number[] {
  return Array.from(values, (v) => (Number.isFinite(v) && vmax > 0 ? (v / vmax) * H_MAX : 0));
}

function axisActor(title: string, vmax: number, scale: number): ActorSpec {
  const top = vmax * scale;
  const ticks = top > 0 ? niceTicks(0, top, 4).filter((v) => v >= 0 && v <= top * (1 + 1e-9)) : [0];
  const stepV = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
  const d = Math.max(0, Math.min(3, -Math.floor(Math.log10(stepV) + 1e-9)));
  return {
    kind: 'axis',
    id: 'os',
    from: [AXIS_X, 0, AXIS_Z],
    to: [AXIS_X, H_MAX, AXIS_Z],
    ticks: ticks.map((v) => ({ t: top > 0 ? v / top : 0, label: d === 0 ? fmtInt(v) : fmtFixed(v, d) })),
    tickDir: [-1, 0, 0],
    title,
  };
}

const zoneFloors = (): ActorSpec[] =>
  ZONE_IDS.map((id) => {
    const b = zoneBox(id);
    return { kind: 'plane', id: `podloga-${id}`, center: [(b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2], size: [b.max[0] - b.min[0], b.max[2] - b.min[2]], normal: 'y', color: 'floor', outline: true };
  });

function zoneLabels(): LabelItem[] {
  return ZONE_IDS.map((id, k) => {
    const b = zoneBox(id);
    const x = id === 'tunel' ? 0 : (b.min[0] + b.max[0]) / 2;
    return { key: `n-${id}`, pos: [x, 0, b.max[2] - 0.4] as Vec3, text: ZONE_NAMES[k], style: 'muted' as const, anchor: 'top' as const };
  });
}

const colorOf = (kind: BarKind): Color => (kind === 'czas' ? 'blue' : 'orange');

/** Pełny obraz mapy. `top` — widok z góry (kolor zamiast wysokości). */
export function mapScene(mv: MapView, opts: { top?: boolean; overlays?: OverlaySpec[]; caption: string; heights?: number[]; topHeights?: number[]; extraLabels?: LabelItem[] }): SceneSpec {
  const cell = mv.cell ?? CELL;
  const { grid, zone } = planGrid(cell);
  const vmax = mv.vmax ?? mapMax(mv.values, cell);
  const h = opts.heights ?? heightsOf(mv.values, vmax);
  const bars: BlockItem[] = [];
  const parts: BlockItem[] = [];
  const rings: LineSeries[] = [];
  const top = opts.top ?? false;
  for (let c = 0; c < grid.cellCount; c++) {
    if (zone[c] < 0) continue;
    const [x, z] = cellCenter(grid, c);
    const v = mv.values[c];
    const lacking = !Number.isFinite(v);
    const share = mv.topPart ? Math.max(0, Math.min(1, mv.topPart[c] || 0)) : 0;
    const full = lacking ? STUB : h[c];
    const upper = opts.topHeights ? opts.topHeights[c] : full * share;
    const lower = Math.max(0.001, full - upper);
    const info = mv.info?.(c);
    const color: Color = lacking ? 'muted' : colorOf(mv.kind);
    if (top) {
      const o = lacking ? 0.35 : vmax > 0 ? 0.08 + 0.92 * Math.max(0, h[c] / H_MAX) : 0.08;
      bars.push({ key: `c${c}`, pos: [x, 0.03, z], size: [cell * 0.96, 0.05, cell * 0.96], color, opacity: o, tags: [mv.kind], ...(info ? { info } : {}) });
      parts.push({ key: `t${c}`, pos: [x, 0.06, z], size: [cell * 0.96, 0.001, cell * 0.96], color: 'orange', opacity: 0 });
    } else {
      bars.push({ key: `c${c}`, pos: [x, lower / 2, z], size: [cell * BAR, lower, cell * BAR], color, tags: [mv.kind], ...(info ? { info } : {}) });
      const u = Math.max(0.001, upper);
      parts.push({ key: `t${c}`, pos: [x, lower + u / 2, z], size: [cell * BAR, u, cell * BAR], color: 'orange', opacity: upper > 0.002 ? 1 : 0, tags: ['wklad'] });
    }
    const dom = mv.dominance ? mv.dominance[c] : NaN;
    const y = top ? 0.08 : full + 0.02;
    const r = (cell * (top ? 0.96 : BAR)) / 2 + 0.06;
    rings.push({
      key: `o${c}`,
      points: [[x - r, y, z - r], [x + r, y, z - r], [x + r, y, z + r], [x - r, y, z + r], [x - r, y, z - r]],
      color: 'orange',
      width: 3,
      opacity: Number.isFinite(dom) && dom > DOMINANCE && !lacking ? 1 : 0,
      tags: ['dominacja'],
    });
  }
  const actors: ActorSpec[] = [
    ...zoneFloors(),
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'wklad', shape: 'box', items: parts },
    { kind: 'lines', id: 'obwodka', series: rings },
    { kind: 'labels', id: 'strefy', items: [...zoneLabels(), ...(opts.extraLabels ?? [])] },
  ];
  if (!top) actors.push(axisActor(mv.axisTitle, vmax, mv.axisScale ?? 1));
  return { camera: top ? CAM_TOP : CAM_SIDE, actors, overlays: opts.overlays, caption: opts.caption };
}

/** Płaski obraz mapy (pułapki, zadania): widok z góry kamerą ortograficzną. */
export function flatScene(mv: MapView, caption: string, overlays?: OverlaySpec[]): SceneSpec {
  const s = mapScene(mv, { top: true, caption, overlays });
  return { ...s, camera: CAM_FLAT };
}

/** Tabela stref: kolumny = mapy; ostatni wiersz = wkład sesji AFK. */
export function zoneTable(columns: Array<{ title: string; zoneValues: readonly number[]; afk: number; presence?: boolean }>, title = 'Udział strefy w mapie'): OverlaySpec {
  return {
    kind: 'table',
    id: 'strefy',
    title,
    placement: 'corner',
    columns: ['strefa', ...columns.map((c) => c.title)],
    rows: [
      ...ZONE_IDS.map((id, k) => ({ header: ZONE_NAMES[k], cells: columns.map((c) => ({ text: pct(c.zoneValues[k]), ...(id === 'taras' ? { tag: 'taras', strong: true } : {}) })) })),
      { header: 'wkład sesji AFK', cells: columns.map((c) => ({ text: pct(c.afk), tag: 'afk' })) },
    ],
  };
}

export const legendLabel = (text: string): LabelItem => ({ key: 'legenda', pos: [HALF, 0, -HALF - 0.6], text, style: 'muted', anchor: 'right' });

export const numText = (x: number): string => fmtNum(x, 1);

/** „w Arenie”, „na Tarasie” — miejscownik z przyimkiem, w kolejności stref. */
export const ZONE_LOC = ['w Holu', 'w Galerii', 'w Warsztacie', 'na Tarasie', 'w Tunelu', 'w Arenie'];
export const interakcji = (n: number): string => fmtCount(n, 'interakcja', 'interakcje', 'interakcji');

// ───────────────────────────── mapy do narysowania ─────────────────────────────

export const MODE_LABEL: Record<Mode, string> = { suma: 'suma', sesja: 'na sesję', rowno: 'każda sesja tyle samo', obecnosc: 'odsetek sesji' };
export const capLabel = (cap: number): string => (cap > 0 ? `najwyżej ${probek(cap)} z sesji` : 'bez limitu');

const AXIS: Record<Mode, { title: string; scale: number }> = {
  suma: { title: 'próbki w komórce', scale: 1 },
  sesja: { title: 'próbki na sesję', scale: 1 },
  rowno: { title: 'udział czasu [%]', scale: 100 },
  obecnosc: { title: 'odsetek sesji [%]', scale: 100 },
};

function valueText(mode: Mode, v: number): string {
  if (mode === 'suma') return probek(v);
  if (mode === 'sesja') return `${fmtFixed(v, 2)} próbki na sesję`;
  if (mode === 'rowno') return `${fmtFixed(v * 100, 2)}% czasu`;
  return `${pct(v)} sesji`;
}

type Opt = WorldOptions & { cell?: number };

export function timeView(m: MapResult, mode: Mode, withParts = false, cell: number = CELL): MapView {
  const { zone } = planGrid(cell);
  return {
    values: m.values,
    kind: 'czas',
    topPart: withParts ? m.topShare : null,
    dominance: m.topShare,
    axisTitle: AXIS[mode].title,
    axisScale: AXIS[mode].scale,
    cell,
    info: (c) => `${ZONE_NAMES[zone[c]]}: ${valueText(mode, m.values[c])}; największa sesja ${Number.isFinite(m.topShare[c]) ? pct(m.topShare[c]) : 'brak'}`,
  };
}

export function eventView(env: Env, o: Opt = {}): MapView {
  const ev = eventMaps(env, o);
  const cell = o.cell ?? CELL;
  const { zone } = planGrid(cell);
  return { values: ev.events, kind: 'zdarzenia', axisTitle: 'interakcje', cell, info: (c) => `${ZONE_NAMES[zone[c]]}: ${interakcji(ev.events[c])}` };
}

export function rateView(env: Env, prog: number, o: Opt & { withAfk?: boolean } = {}): MapView {
  const ev = eventMaps(env, o);
  const rm = rateMap(ev, prog);
  const cell = o.cell ?? CELL;
  const { zone } = planGrid(cell);
  return {
    values: rm.rate,
    kind: 'tempo',
    axisTitle: 'interakcje na godzinę',
    cell,
    info: (c) => {
      const head = `${ZONE_NAMES[zone[c]]}: ${interakcji(ev.events[c])} w ${fmtFixed(hoursOf(ev.samples[c]) * 60, 1)} min`;
      return Number.isFinite(rm.rate[c]) ? `${head}, czyli ${perHour(rm.rate[c])}` : `${head}, za mało czasu`;
    },
  };
}

/** Liczba komórek w strefach poniżej progu obecności (także bez żadnej obecności). */
export function belowThreshold(env: Env, prog: number, o: Opt & { withAfk?: boolean } = {}): number {
  const rm = rateMap(eventMaps(env, o), prog);
  const { zone } = planGrid(o.cell ?? CELL);
  let k = 0;
  for (let c = 0; c < zone.length; c++) if (zone[c] >= 0 && !Number.isFinite(rm.rate[c])) k++;
  return k;
}
