/**
 * Lekcja 12.3 — obraz. Scena 3D: podłoga Areny z siatką 14 × 6, nad komórką słupek = wartość mapy (niebieski),
 * rękaw = przedział z bootstrapu (blueSoft), płaszczyzna progu (accent). Od kroku 4 druga mapa w głębi:
 * wysokość = dolna granica przedziału („mapa ostrożna”). Pomarańczowy = wkład jednej sesji.
 * Pułapki i zadania: płaski wykres słupków z rękawami (kamera ortograficzna).
 * Każdy obraz 3D ma ten sam komplet aktorów (ukryte mają przezroczystość 0) — przejścia nie migają.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { CELLS, COLS, HOT, ROWS, SPOTS, TYPICAL, X0, Z0, center, type MapStats, type Spot } from './model';

// ───────────────────────────── teksty ─────────────────────────────

/** Udział mapy w procentach z dwoma miejscami: „2,38%”. */
export const pct2 = (share: number): string => `${fmtFixed(share * 100, 2)}%`;
/** Powtarzalność i szanse z dwoma miejscami: „0,63”. */
export const fix2 = (x: number): string => fmtFixed(x, 2);
export const range2 = (lo: number, hi: number): string => `${fmtFixed(lo * 100, 2)}–${pct2(hi)}`;

// ───────────────────────────── kamery ─────────────────────────────

const camAt = (z: number, width: number, top: boolean): CameraSpec =>
  top
    ? { mode: 'persp', position: [1.5, 34, z + 0.01], target: [1.5, 0, z], fov: 35, viewWidth: width, orbit: true }
    : { mode: 'persp', position: [1.5, 1.5 + 30 * Math.sin((35 * Math.PI) / 180), z + 30 * Math.cos((35 * Math.PI) / 180)], target: [1.5, 1.5, z], fov: 35, viewWidth: width, orbit: true };
/** Z ukosa od strony Tunelu (od +z), 35° w dół; `two` — kadr na obie mapy. */
export const cameraOf = (two: boolean, top: boolean): CameraSpec => camAt(two ? -10.8 : -7.2, two ? 20 : 18, top);

// ───────────────────────────── scena 3D ─────────────────────────────

export const H_MAX = 5.4;
/** Głębokość, o jaką przesunięta jest mapa ostrożna (w głąb, od kamery). */
export const DZ = -7.5;
const BAR = 0.56;
const SLEEVE = 0.86;
const ROW_Z = Z0 + ROWS + 1.1;
const ROW_DX = COLS / 40;

/** Górna wartość osi w punktach procentowych (wielokrotność 3, co najmniej 12). */
export const axisTopOf = (shares: readonly number[]): number => Math.max(12, 3 * Math.ceil((Math.max(...shares) * 100) / 3 - 1e-9));

export interface MapScene {
  /** Wysokości słupków mapy wartości (udziały). */
  bars: readonly number[];
  /** Przedział (rękawy) albo null. */
  sleeves?: { lower: readonly number[]; upper: readonly number[] } | null;
  /** Druga mapa (dolne granice) albo null. */
  second?: readonly number[] | null;
  /** Wysokość płaszczyzny progu na pierwszej mapie (null = bez płaszczyzny). */
  plane?: number | null;
  spots: Record<Spot, number>;
  /** Wkład jednej sesji do komórki (pomarańczowy kawałek na szczycie słupka). */
  part?: { cell: number; share: number } | null;
  /** Wysokości klocków-sesji w rzędzie z przodu (jednostki sceny) albo null. */
  row?: readonly number[] | null;
  rowColor?: (s: number) => Color;
  counter?: string;
  /** Górna wartość osi w jednostkach osi; wartość × toAxis = jednostki osi (domyślnie 100: udział → %). */
  axisTop: number;
  toAxis?: number;
  axisTitle?: string;
  top?: boolean;
  caption: string;
  overlays?: OverlaySpec[];
  info?: (c: number) => string;
  /** Mapa ostrożna widoczna (kamera na obie mapy). */
  two?: boolean;
}

function gridLines(dz: number, key: string, opacity: number): LineSeries[] {
  const out: LineSeries[] = [];
  for (let i = 0; i <= COLS; i++) out.push({ key: `${key}x${i}`, points: [[X0 + i, 0.01, Z0 + dz], [X0 + i, 0.01, Z0 + ROWS + dz]], color: 'grid', width: 1, opacity });
  for (let j = 0; j <= ROWS; j++) out.push({ key: `${key}z${j}`, points: [[X0, 0.01, Z0 + j + dz], [X0 + COLS, 0.01, Z0 + j + dz]], color: 'grid', width: 1, opacity });
  return out;
}

/** Oś pionowa; z góry (`hidden`) niewidoczna, bo wysokość wtedy znika w rzucie. */
function axisActor(top: number, title: string, hidden = false): ActorSpec {
  const ticks = niceTicks(0, top, 4).filter((v) => v >= 0 && v <= top + 1e-9);
  const d = ticks.length > 1 && ticks[1] - ticks[0] < 1 ? 1 : 0;
  return {
    kind: 'axis',
    id: 'os',
    from: [X0 - 1.4, 0, Z0],
    to: [X0 - 1.4, H_MAX, Z0],
    ticks: ticks.map((v) => ({ t: v / top, label: d ? fmtFixed(v, d) : fmtInt(v) })),
    tickDir: [-1, 0, 0],
    title,
    opacity: hidden ? 0 : 1,
  };
}

export function mapScene(m: MapScene): SceneSpec {
  const k = H_MAX / (m.axisTop / (m.toAxis ?? 100));
  const h = (share: number): number => Math.max(0.001, share * k);
  const bars: BlockItem[] = [], sleeves: BlockItem[] = [], second: BlockItem[] = [];
  for (let c = 0; c < CELLS; c++) {
    const [x, z] = center(c);
    const v = h(m.bars[c]);
    const info = m.info?.(c);
    bars.push({ key: `c${c}`, pos: [x, v / 2, z], size: [BAR, v, BAR], color: 'blue', tags: ['mapa'], ...(info ? { info } : {}) });
    const lo = m.sleeves ? h(m.sleeves.lower[c]) : v, hi = m.sleeves ? h(m.sleeves.upper[c]) : v;
    const len = Math.max(0.001, hi - lo);
    sleeves.push({ key: `r${c}`, pos: [x, lo + len / 2, z], size: [SLEEVE, len, SLEEVE], color: 'blueSoft', opacity: m.sleeves ? 0.4 : 0, tags: ['niepewnosc'] });
    const s = m.second ? h(m.second[c]) : 0.001;
    second.push({ key: `d${c}`, pos: [x, s / 2, z + DZ], size: [BAR, s, BAR], color: 'blue', opacity: m.second ? 1 : 0, tags: ['ostrozna'] });
  }
  const pc = m.part ? center(m.part.cell) : center(0);
  const partH = m.part ? Math.max(0.001, m.part.share * k) : 0.001;
  const partTop = m.part ? h(m.bars[m.part.cell]) : 0.001;
  const part: BlockItem = { key: 'p', pos: [pc[0], partTop - partH / 2, pc[1]], size: [BAR + 0.04, partH, BAR + 0.04], color: 'orange', opacity: m.part ? 1 : 0, tags: ['sesja'] };
  const row: BlockItem[] = Array.from({ length: 40 }, (_, s) => {
    const n = m.row ? (m.row[s] ?? 0) : 0;
    const hh = Math.max(0.001, n);
    return { key: `s${s}`, pos: [X0 + ROW_DX * (s + 0.5), hh / 2, ROW_Z], size: [ROW_DX * 0.75, hh, 0.3], color: m.rowColor?.(s) ?? 'blueSoft', opacity: m.row ? (n > 0 ? 1 : 0.25) : 0, tags: ['bootstrap'] };
  });
  // A, B, C, E stoją w stałych, odległych komórkach; D (najjaśniejsza komórka tła) bywa tuż obok jednej z nich
  // (np. obok A przy małej liczbie sesji) — wtedy literę D odsuwamy w bok, żeby nie nachodziła na sąsiada.
  const shiftOf = (sp: Spot): number => {
    if (sp !== 'D') return 0;
    const [x, z] = center(m.spots.D);
    let dx = 0;
    for (const o of SPOTS) {
      if (o === 'D' || m.spots[o] === m.spots.D) continue;
      const [ox, oz] = center(m.spots[o]);
      if (Math.abs(ox - x) > 1.01 || Math.abs(oz - z) > 1.01) continue;
      dx += ox !== x ? Math.sign(x - ox) : 1;
    }
    return dx === 0 ? 0 : Math.sign(dx) * 0.45;
  };
  const letters: LabelItem[] = SPOTS.map((sp) => {
    const c = m.spots[sp], [x0, z] = center(c), x = x0 + shiftOf(sp);
    const y = Math.max(h(m.bars[c]), m.sleeves ? h(m.sleeves.upper[c]) : 0) + 0.45;
    return { key: `l${sp}`, pos: [x, y, z] as Vec3, text: sp, style: 'title' as const, color: 'ink' as const, anchor: 'bottom' as const, tags: [`miejsce-${sp}`] };
  });
  const letters2: LabelItem[] = SPOTS.map((sp) => {
    const c = m.spots[sp], [x0, z] = center(c), x = x0 + shiftOf(sp);
    const y = (m.second ? h(m.second[c]) : 0) + 0.45;
    return { key: `m${sp}`, pos: [x, y, z + DZ] as Vec3, text: sp, style: 'title' as const, color: 'ink' as const, anchor: 'bottom' as const, opacity: m.second ? 1 : 0 };
  });
  const notes: LabelItem[] = [
    { key: 'licznik', pos: [X0, 0, ROW_Z + 0.9], text: m.counter ?? 'licznik powtórzeń', style: 'value', color: 'blue', anchor: 'left', opacity: m.counter ? 1 : 0, tags: ['bootstrap'] },
    { key: 'tytul-2', pos: [X0 + COLS, 0, Z0 + DZ - 0.4], text: 'mapa ostrożna: dolna granica', style: 'muted', anchor: 'right', opacity: m.second ? 1 : 0 },
  ];
  const planeY = m.plane ?? 0;
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [X0 + COLS / 2, 0, Z0 + ROWS / 2], size: [COLS, ROWS], normal: 'y', color: 'floor', outline: true },
    { kind: 'plane', id: 'podloga-2', center: [X0 + COLS / 2, 0, Z0 + ROWS / 2 + DZ], size: [COLS, ROWS], normal: 'y', color: 'floor', opacity: m.second ? 1 : 0, outline: !!m.second },
    { kind: 'lines', id: 'siatka', series: [...gridLines(0, 'a', 0.6), ...gridLines(DZ, 'b', m.second ? 0.6 : 0)] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'rekawy', shape: 'box', items: sleeves },
    { kind: 'blocks', id: 'wklad', shape: 'box', items: [part] },
    { kind: 'blocks', id: 'ostrozna', shape: 'box', items: second },
    { kind: 'blocks', id: 'sesje', shape: 'box', items: row },
    { kind: 'plane', id: 'prog', center: [X0 + COLS / 2, Math.max(0.002, planeY * k), Z0 + ROWS / 2], size: [COLS, ROWS], normal: 'y', color: 'accent', opacity: m.plane == null ? 0 : 0.28, tags: ['prog'] },
    { kind: 'plane', id: 'prog-2', center: [X0 + COLS / 2, TYPICAL * k, Z0 + ROWS / 2 + DZ], size: [COLS, ROWS], normal: 'y', color: 'accent', opacity: m.second ? 0.28 : 0, tags: ['prog'] },
    { kind: 'labels', id: 'litery', items: letters },
    { kind: 'labels', id: 'litery-2', items: letters2 },
    { kind: 'labels', id: 'podpisy', items: notes },
    axisActor(m.axisTop, m.axisTitle ?? 'udział czasu [%]', !!m.top),
  ];
  return { camera: cameraOf(!!m.two, !!m.top), actors, overlays: m.overlays, caption: m.caption };
}

// ───────────────────────────── tabela pięciu miejsc ─────────────────────────────

export function spotTable(st: MapStats, spots: Record<Spot, number>, opts: { verdict?: boolean; title?: string } = {}): OverlaySpec {
  return {
    kind: 'table',
    id: 'miejsca',
    title: opts.title ?? 'Pięć miejsc',
    placement: 'corner',
    columns: ['miejsce', 'wartość', 'przedział 95%', 'powtarzalność', ...(opts.verdict ? ['werdykt'] : [])],
    rows: SPOTS.map((sp) => {
      const c = spots[sp], sure = st.lower[c] > TYPICAL;
      return {
        header: sp,
        cells: [
          { text: pct2(st.value[c]) },
          { text: range2(st.lower[c], st.upper[c]), tag: 'niepewnosc' },
          { text: fix2(st.rep[c]) },
          ...(opts.verdict ? [{ text: sure ? 'wiarygodne' : 'szum', tag: 'prog', strong: sure }] : []),
        ],
      };
    }),
  };
}

// ───────────────────────────── płaski wykres (pułapki, zadania) ─────────────────────────────

export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 22 };
const FX0 = -7.4, FX1 = 9.6, FY0 = -4.6, FH = 9;

export interface ChartItem {
  key: string;
  name?: string;
  /** Wysokość słupka (udział). */
  value: number;
  lower?: number;
  upper?: number;
  color?: Color;
}

export function chartScene(items: readonly ChartItem[], opts: { top: number; title: string; caption: string; lines?: Array<{ value: number; text: string; dashed?: boolean }>; overlays?: OverlaySpec[] }): SceneSpec {
  const n = items.length, dx = (FX1 - FX0) / n, k = FH / (opts.top / 100);
  const y = (share: number): number => FY0 + Math.min(share * k, FH + 0.3);
  const bars: BlockItem[] = [], sleeves: BlockItem[] = [], names: LabelItem[] = [];
  items.forEach((it, i) => {
    const x = FX0 + dx * (i + 0.5), hb = Math.max(0.001, y(it.value) - FY0);
    bars.push({ key: it.key, pos: [x, FY0 + hb / 2, 0], size: [dx * 0.5, hb, 0.1], color: it.color ?? 'blue', tags: ['mapa'] });
    const has = it.lower !== undefined && it.upper !== undefined;
    const lo = has ? y(it.lower!) : FY0 + hb, hi = has ? y(it.upper!) : FY0 + hb, len = Math.max(0.001, hi - lo);
    sleeves.push({ key: `r-${it.key}`, pos: [x, lo + len / 2, 0.1], size: [dx * 0.8, len, 0.05], color: 'blueSoft', opacity: has ? 0.5 : 0, tags: ['niepewnosc'] });
    if (it.name) names.push({ key: `n-${it.key}`, pos: [x, FY0 - 0.35, 0.2], text: it.name, style: 'title', anchor: 'top' });
  });
  const lines: LineSeries[] = (opts.lines ?? []).map((l, i) => ({ key: `g${i}`, points: [[FX0, y(l.value), 0.3], [FX1, y(l.value), 0.3]], color: 'accent', width: 2, dashed: l.dashed, tags: ['prog'] }));
  const lineLabels: LabelItem[] = (opts.lines ?? []).map((l, i) => ({ key: `gl${i}`, pos: [FX1, y(l.value) + 0.25, 0.3], text: l.text, style: 'value', color: 'accent', anchor: 'right', tags: ['prog'] }));
  const ticks = niceTicks(0, opts.top, 4).filter((v) => v >= 0 && v <= opts.top + 1e-9);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os', from: [FX0 - 0.4, FY0, 0], to: [FX0 - 0.4, FY0 + FH, 0], ticks: ticks.map((v) => ({ t: v / opts.top, label: fmtInt(v) })), tickDir: [-1, 0, 0], title: opts.title },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'blocks', id: 'rekawy', shape: 'box', items: sleeves },
    { kind: 'lines', id: 'progi', series: lines },
    { kind: 'labels', id: 'podpisy', items: [...names, ...lineLabels] },
  ];
  return { camera: CAM_FLAT, actors, overlays: opts.overlays, caption: opts.caption };
}

/** Wykres pięciu miejsc: wartość + rękaw przedziału, linie progu i typowej komórki. */
export function spotChart(st: MapStats, spots: Record<Spot, number>, caption: string, opts: { lowerOnly?: boolean; overlays?: OverlaySpec[] } = {}): SceneSpec {
  const top = axisTopOf(SPOTS.map((sp) => st.upper[spots[sp]]));
  const items: ChartItem[] = SPOTS.map((sp) => {
    const c = spots[sp];
    return opts.lowerOnly ? { key: sp, name: sp, value: st.lower[c] } : { key: sp, name: sp, value: st.value[c], lower: st.lower[c], upper: st.upper[c] };
  });
  return chartScene(items, {
    top,
    title: opts.lowerOnly ? 'dolna granica [%]' : 'udział czasu [%]',
    caption,
    lines: [
      { value: HOT, text: `próg ${pct2(HOT)}` },
      { value: TYPICAL, text: `typowa ${pct2(TYPICAL)}`, dashed: true },
    ],
    overlays: opts.overlays,
  });
}
