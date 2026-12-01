/**
 * Lekcja 3.6 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Dwa „miejsca” w jednej scenie:
 *   - ARENA [3D] w swoich współrzędnych świata (x −4…10, y 0…6, z −10…−4): podłoga, krawędzie, wylot Tunelu,
 *     kulki zdarzeń (niebieskie, średnica 0,25 m), siatka wokseli z cienkich linii, woksele z ≥ 4 zdarzeniami
 *     jako pomarańczowe półprzezroczyste sześciany, puste — ledwie widoczne `muted`;
 *   - PLANSZA (płaska, wysoko nad Stacją, y ≈ 60, kamera ortograficzna wzdłuż osi z): oś czasu kroku 1,
 *     słupki rozkładu Poissona kroku 2, miniatury Aren z góry (kroki 5–7, pułapki, piaskownica).
 * Każdy obraz ma ten sam komplet aktorów (czasem pustych), żeby przejścia nie migały.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { VoxelGrid } from '../../world';
import { voxelBox, voxelIndex } from '../../world';
import { ARENA, ARENA_SIZE, ENTRANCE, GRID, K_HOT, K_TAB, MANY, WINDOW_T, kTable, kTableModel, voxStats, voxelCounts } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const zdarzen = (n: number): string => fmtCount(n, 'zdarzenie', 'zdarzenia', 'zdarzeń');
/** Narzędnik: „z 4 zdarzeniami”. */
export const zdarzeniami = (n: number): string => fmtCountCase(n, 'zdarzeniem', 'zdarzeniami');
export const wokseli = (n: number): string => fmtCount(n, 'woksel', 'woksele', 'wokseli');
export const ukladow = (n: number): string => fmtCount(n, 'układ', 'układy', 'układów');
export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
/** „4,31 s”. */
export const sec = (x: number, d = 2): string => `${fmtFixed(x, d)} s`;
/** Szansa i wskaźnik — stała liczba miejsc. */
export const f2 = (x: number): string => fmtFixed(x, 2);
export const f3 = (x: number): string => fmtFixed(x, 3);
export const f4 = (x: number): string => fmtFixed(x, 4);

export const term = (lbl: string, value: number, text: string, tag?: string): FormulaTerm => ({ label: lbl, value, text, ...(tag ? { tag } : {}) });

export function label(key: string, at: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return { key, pos: at, text, style: 'normal', ...extra };
}

// ───────────────────────────── kamery ─────────────────────────────

const TARGET: Vec3 = [3, 1.6, -7];
/** Widok z ukosa: z przodu, z prawej i z góry. */
export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [12.5, 10.5, 9], target: TARGET, fov: 32, viewWidth: 17.5, orbit: true };
/** Widok z góry; „góra” ekranu to tylna ściana Areny. */
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [3, 25, -7], target: [3, 0, -7], fov: 32, viewWidth: 16.5, orbit: true };

/** Kamera obrócona wokół pionu przez środek Areny o kąt `turn` (pełny obrót = 1). */
export function orbitCamera(turn: number): CameraSpec {
  const a = turn * 2 * Math.PI;
  const dx = CAM_MAIN.position[0] - TARGET[0];
  const dz = CAM_MAIN.position[2] - TARGET[2];
  return { ...CAM_MAIN, position: [TARGET[0] + dx * Math.cos(a) - dz * Math.sin(a), CAM_MAIN.position[1], TARGET[2] + dx * Math.sin(a) + dz * Math.cos(a)] };
}

/** Plansza: środek wysoko nad Stacją, żeby Arena nie wchodziła w kadr. */
export const BY = 60;
export function boardCam(viewHeight: number, viewWidth: number, cx = 0, cy = BY): CameraSpec {
  return { mode: 'ortho', position: [cx, cy, 40], target: [cx, cy, 0], viewHeight, viewWidth, orbit: false };
}

// ───────────────────────────── Arena 3D ─────────────────────────────

function boxEdges(min: Vec3, max: Vec3, key: string, color: LineSeries['color'], width: number, opacity = 1): LineSeries[] {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  const c = (x: number, y: number, z: number): Vec3 => [x, y, z];
  const loops: Vec3[][] = [
    [c(x0, y0, z0), c(x1, y0, z0), c(x1, y0, z1), c(x0, y0, z1), c(x0, y0, z0)],
    [c(x0, y1, z0), c(x1, y1, z0), c(x1, y1, z1), c(x0, y1, z1), c(x0, y1, z0)],
  ];
  const posts: Vec3[][] = [
    [c(x0, y0, z0), c(x0, y1, z0)],
    [c(x1, y0, z0), c(x1, y1, z0)],
    [c(x1, y0, z1), c(x1, y1, z1)],
    [c(x0, y0, z1), c(x0, y1, z1)],
  ];
  return [...loops, ...posts].map((points, k) => ({ key: `${key}${k}`, points, color, width, opacity }));
}

/** Krawędzie Areny (przesuniętej o dz) i wylot Tunelu. */
export function arenaLines(dz = 0, key = ''): LineSeries[] {
  const sh = (p: Vec3): Vec3 => [p[0], p[1], p[2] + dz];
  const out = boxEdges(sh(ARENA.min), sh(ARENA.max), `${key}k`, 'grid', 1.5);
  const t = 1;
  const z = ARENA.max[2] + dz;
  out.push({ key: `${key}tunel`, points: [[ENTRANCE[0] - t, 0, z], [ENTRANCE[0] - t, 2, z], [ENTRANCE[0] + t, 2, z], [ENTRANCE[0] + t, 0, z]], color: 'ink', width: 2 });
  return out;
}

export const BALL = 0.25;

/** Kulki zdarzeń. `hotCells` — numery wokseli, których kulki dostają tag 'goracy'. */
export function ballItems(pts: readonly Vec3[], opts: { grid?: VoxelGrid; hotCells?: Set<number>; dz?: number; key?: string; scale?: (i: number) => number } = {}): BlockItem[] {
  const out: BlockItem[] = [];
  const dz = opts.dz ?? 0;
  pts.forEach((p, i) => {
    const k = opts.scale ? opts.scale(i) : 1;
    if (k <= 0) return;
    let hot = false;
    if (opts.hotCells && opts.grid) {
      const box = voxelIndex(opts.grid, p as Vec3);
      hot = box >= 0 && opts.hotCells.has(box);
    }
    out.push({ key: `${opts.key ?? ''}${i}`, pos: [p[0], p[1], p[2] + dz], size: BALL * k, color: 'blue', tags: [hot ? 'goracy' : 'zdarzenia'], info: `zdarzenie ${fmtInt(i + 1)}: (${fmtFixed(p[0], 1)}; ${fmtFixed(p[1], 1)}; ${fmtFixed(p[2], 1)}) m` });
  });
  return out;
}

/** Cienka siatka wokseli: linie wzdłuż trzech osi. */
export function gridLines(grid: VoxelGrid, opacity = 0.55): LineSeries[] {
  const [nx, ny, nz] = grid.dims;
  const o = grid.origin;
  const s = grid.size;
  const out: LineSeries[] = [];
  const push = (key: string, a: Vec3, b: Vec3): void => {
    out.push({ key, points: [a, b], color: 'grid', width: 1, opacity });
  };
  for (let j = 0; j <= ny; j++) for (let k = 0; k <= nz; k++) push(`x${j}-${k}`, [o[0], o[1] + j * s, o[2] + k * s], [o[0] + nx * s, o[1] + j * s, o[2] + k * s]);
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) push(`y${i}-${k}`, [o[0] + i * s, o[1], o[2] + k * s], [o[0] + i * s, o[1] + ny * s, o[2] + k * s]);
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) push(`z${i}-${j}`, [o[0] + i * s, o[1] + j * s, o[2]], [o[0] + i * s, o[1] + j * s, o[2] + nz * s]);
  return out;
}

/** Woksele: z ≥ `hot` zdarzeniami pomarańczowe (krycie 0,25), puste — `muted` ledwie widoczne. */
export function voxelItems(grid: VoxelGrid, counts: ArrayLike<number>, hot: number = K_HOT, onlyHot: number[] | null = null): BlockItem[] {
  const out: BlockItem[] = [];
  const s = grid.size;
  for (let v = 0; v < counts.length; v++) {
    const c = counts[v];
    const isHot = onlyHot ? onlyHot.includes(v) : c >= hot;
    if (!isHot && c !== 0) continue;
    const b = voxelBox(grid, v);
    const center: Vec3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
    out.push({ key: `v${v}`, pos: center, size: isHot ? s * 0.98 : s * 0.96, color: isHot ? 'orange' : 'muted', opacity: isHot ? 0.25 : 0.06, tags: [isHot ? 'goracy' : 'puste'], info: `woksel ${fmtInt(v + 1)}: ${zdarzen(c)}` });
  }
  return out;
}

/** Podpisy liczby zdarzeń nad podświetlonymi wokselami. */
export function hotLabels(grid: VoxelGrid, counts: ArrayLike<number>, hot: number = K_HOT, onlyHot: number[] | null = null): LabelItem[] {
  const out: LabelItem[] = [];
  for (let v = 0; v < counts.length; v++) {
    if (!(onlyHot ? onlyHot.includes(v) : counts[v] >= hot)) continue;
    const b = voxelBox(grid, v);
    out.push(label(`hot${v}`, [(b.min[0] + b.max[0]) / 2, b.max[1] + 0.15, (b.min[2] + b.max[2]) / 2], fmtInt(counts[v]), { style: 'value', color: 'orange', anchor: 'bottom', tags: ['goracy'] }));
  }
  return out;
}

export const entranceLabel = (): LabelItem => label('wejscie', [ENTRANCE[0], 2.25, ARENA.max[2]], 'wejście (wylot Tunelu)', { style: 'muted', anchor: 'bottom' });

/** Tabela „liczba wokseli z k zdarzeniami”: dane i Poisson. */
export function kOverlay(counts: ArrayLike<number>, m: number, title = 'Liczba wokseli z k zdarzeniami'): OverlaySpec {
  const data = kTable(counts);
  const model = kTableModel(counts.length, m);
  const cols = Array.from({ length: K_TAB + 1 }, (_, k) => (k === K_TAB ? `${fmtInt(k)}+` : fmtInt(k)));
  return {
    kind: 'table',
    id: 'histogram',
    title,
    placement: 'bottom',
    columns: ['k', ...cols],
    rows: [
      { header: 'w tym układzie', cells: data.map((n, k) => ({ text: fmtInt(n), tag: k === 0 ? 'puste' : k >= K_HOT ? 'goracy' : undefined, strong: k >= K_HOT && n > 0 })) },
      { header: 'Poisson (oczekiwane)', cells: model.map((x) => ({ text: fmtFixed(x, 1), tag: 'wzor' })) },
    ],
  };
}

// ───────────────────────────── plansza: miniatury z góry ─────────────────────────────

/** Miniatura Areny z góry: lewy dolny róg (ox, oy), skala s; tylna ściana u góry, wejście na dolnej krawędzi. */
export interface Mini {
  key: string;
  ox: number;
  oy: number;
  s: number;
}

export const miniX = (m: Mini, x: number): number => m.ox + (x - ARENA.min[0]) * m.s;
export const miniY = (m: Mini, z: number): number => m.oy + (ARENA.max[2] - z) * m.s;
export const miniW = (m: Mini): number => ARENA_SIZE[0] * m.s;
export const miniH = (m: Mini): number => ARENA_SIZE[2] * m.s;

export function miniFrame(m: Mini): LineSeries[] {
  const x0 = m.ox;
  const y0 = m.oy;
  const x1 = x0 + miniW(m);
  const y1 = y0 + miniH(m);
  const ex = miniX(m, ENTRANCE[0]);
  return [
    { key: `${m.key}ramka`, points: [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, 0]], color: 'grid', width: 1.5 },
    { key: `${m.key}wejscie`, points: [[ex - m.s, y0, 0.05], [ex + m.s, y0, 0.05]], color: 'ink', width: 3 },
  ];
}

export function miniDots(m: Mini, pts: readonly Vec3[], size = 0.2): BlockItem[] {
  return pts.map((p, i) => ({ key: `${m.key}${i}`, pos: [miniX(m, p[0]), miniY(m, p[2]), 0.2] as Vec3, size: Math.max(0.06, size * m.s), color: 'blue' as const, tags: ['zdarzenia'] }));
}

/** Kolumny (w widoku z góry) podanych wokseli: pomarańczowe kwadraty. */
export function miniCells(m: Mini, grid: VoxelGrid, cells: number[], color: BlockItem['color'] = 'orange', opacity = 0.35): BlockItem[] {
  return cells.map((v) => {
    const b = voxelBox(grid, v);
    const cx = miniX(m, (b.min[0] + b.max[0]) / 2);
    const cy = miniY(m, (b.min[2] + b.max[2]) / 2);
    return { key: `${m.key}c${v}`, pos: [cx, cy, 0.1] as Vec3, size: [grid.size * m.s * 0.96, grid.size * m.s * 0.96, 0.05] as Vec3, color, opacity, tags: ['goracy'] };
  });
}

// ───────────────────────────── plansza: oś czasu i słupki ─────────────────────────────

export const TL = { x0: -10, x1: 10, y: BY + 4.2, refY: BY + 7.6, gapY: BY + 5.55 };
export const tx = (t: number): number => TL.x0 + ((TL.x1 - TL.x0) * t) / WINDOW_T;
export const STEP_CAM = boardCam(21.6, 23.4);
export const LEFT = -11.2;
export const TITLE_Y = BY + 10.15;
export const LEGEND_Y = BY + 9.4;

export interface TimeLook {
  times: number[];
  /** Do której chwili (s) zdarzenia już spadły. */
  until: number;
  /** Najdłuższa przerwa [od, do] albo null (schowana). */
  gap: [number, number] | null;
  gapOpacity?: number;
  opacity?: number;
}

export function timeActors(t: TimeLook | null): { actors: ActorSpec[]; labels: LabelItem[] } {
  const ticks: BlockItem[] = [];
  const ref: BlockItem[] = [];
  const gapLines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const op = t?.opacity ?? 1;
  if (t) {
    for (let k = 0; k < WINDOW_T; k++) ref.push({ key: `r${k}`, pos: [tx(k + 0.5), TL.refY + 0.3, 0], size: [0.06, 0.6, 0.05], color: 'muted', opacity: op, tags: ['rowno'] });
    t.times.forEach((s, i) => {
      if (s > t.until) return;
      const fall = Math.min(1, (t.until - s) / 0.8);
      ticks.push({ key: `t${i}`, pos: [tx(s), TL.y + 0.5 + (1 - fall) * 1.2, 0.1], size: [0.07, 0.9, 0.05], color: 'blue', opacity: op, tags: ['zdarzenia'], info: `zdarzenie ${fmtInt(i + 1)}: ${sec(s)}` });
    });
    labels.push(label('rowno', [TL.x0, TL.refY + 0.95, 0], 'dla porównania: równo co sekundę', { style: 'muted', anchor: 'left', opacity: op }));
    labels.push(label('losowo', [TL.x0, TL.y + 2.55, 0], 'czysty przypadek: średnio 1 na sekundę', { style: 'muted', anchor: 'left', opacity: op }));
    if (t.gap) {
      const go = (t.gapOpacity ?? 1) * op;
      const [a, b] = t.gap;
      const y = TL.gapY;
      gapLines.push({ key: 'przerwa', points: [[tx(a), y - 0.25, 0.2], [tx(a), y, 0.2], [tx(b), y, 0.2], [tx(b), y - 0.25, 0.2]], color: 'accent', width: 3, opacity: go, tags: ['przerwa'] });
      const mid = (tx(a) + tx(b)) / 2;
      const anchor = mid < TL.x0 + 4 ? 'left' : mid > TL.x1 - 4 ? 'right' : 'center';
      const xl = anchor === 'left' ? tx(a) : anchor === 'right' ? tx(b) : mid;
      labels.push(label('przerwa', [xl, y + 0.45, 0], `najdłuższa przerwa ${sec(b - a)}`, { style: 'value', color: 'accent', anchor, opacity: go, tags: ['przerwa'] }));
    }
  }
  const sTicks = Array.from({ length: WINDOW_T / 10 + 1 }, (_, k) => ({ t: k / (WINDOW_T / 10), label: `${fmtInt(k * 10)} s` }));
  const axis: AxisSpec = { kind: 'axis', id: 'os-czasu', from: [TL.x0, TL.y, 0], to: [TL.x1, TL.y, 0], ticks: t ? sTicks : [], opacity: t ? op : 0 };
  return {
    actors: [
      { kind: 'blocks', id: 'czas-rowno', shape: 'box', items: ref },
      { kind: 'blocks', id: 'czas-zdarzenia', shape: 'box', items: ticks },
      { kind: 'lines', id: 'czas-przerwa', series: gapLines },
      axis,
    ],
    labels,
  };
}

/** Słupki rozkładu Poissona liczby zdarzeń w oknie (krok 2): k od lo do hi. */
export const PMF_BOX = { x0: -9.3, x1: 10.4, y0: BY - 8.4, h: 7.2, lo: 30, hi: 90 };

export function pmfActors(pmf: number[] | null, drawn: number, opacity = 1): { actors: ActorSpec[]; labels: LabelItem[] } {
  const b = PMF_BOX;
  const span = b.hi - b.lo + 1;
  const w = (b.x1 - b.x0) / span;
  const x = (k: number): number => b.x0 + (k - b.lo + 0.5) * w;
  const items: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  let top = 1;
  if (pmf) {
    top = Math.max(...pmf) * 1.15;
    pmf.forEach((p, i) => {
      const k = b.lo + i;
      const h = (b.h * p) / top;
      if (h <= 0.001) return;
      items.push({ key: `p${k}`, pos: [x(k), b.y0 + h / 2, 0], size: [w * 0.7, h, 0.05], color: 'ink', opacity: 0.55 * opacity, tags: ['wzor'], info: `${zdarzen(k)} w minucie: szansa ${f4(p)}` });
    });
    const kk = Math.min(b.hi, Math.max(b.lo, drawn));
    lines.push({ key: 'wylosowane', points: [[x(kk), b.y0, 0.2], [x(kk), b.y0 + b.h + 0.2, 0.2]], color: 'accent', width: 3, opacity, tags: ['liczba'] });
    labels.push(label('wylosowane', [x(kk) + 0.15, b.y0 + b.h + 0.25, 0], `w tym losowaniu: ${fmtInt(drawn)}`, { style: 'value', color: 'accent', anchor: 'left', opacity, tags: ['liczba'] }));
  }
  const ticks = axisTicks([b.lo, b.hi], 7, fmtInt).map((tk) => ({ ...tk, t: (Number(tk.label!.replace(/\s/g, '')) - b.lo + 0.5) / span }));
  return {
    actors: [
      { kind: 'blocks', id: 'poisson-slupki', shape: 'box', items },
      { kind: 'lines', id: 'poisson-znacznik', series: lines },
      { kind: 'axis', id: 'os-n', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: pmf ? ticks : [], title: pmf ? 'liczba zdarzeń w minucie' : undefined, opacity: pmf ? opacity : 0 },
    ],
    labels,
  };
}

// ───────────────────────────── cały obraz ─────────────────────────────

export interface Parts {
  camera: CameraSpec;
  balls?: BlockItem[];
  grid?: LineSeries[];
  voxels?: BlockItem[];
  boardLines?: LineSeries[];
  boardDots?: BlockItem[];
  boardCells?: BlockItem[];
  time?: ReturnType<typeof timeActors>;
  pmf?: ReturnType<typeof pmfActors>;
  labels?: LabelItem[];
  overlays?: OverlaySpec[];
  caption: string;
  emphasize?: string[];
  extraArenaLines?: LineSeries[];
}

/** Komplet aktorów o stałych id. */
export function buildScene(p: Parts): SceneSpec {
  const time = p.time ?? timeActors(null);
  const pmf = p.pmf ?? pmfActors(null, 0);
  return {
    camera: p.camera,
    actors: [
      { kind: 'plane', id: 'podloga', center: [(ARENA.min[0] + ARENA.max[0]) / 2, 0, (ARENA.min[2] + ARENA.max[2]) / 2], size: [ARENA_SIZE[0], ARENA_SIZE[2]], normal: 'y', color: 'floor' },
      { kind: 'lines', id: 'arena', series: [...arenaLines(), ...(p.extraArenaLines ?? [])] },
      { kind: 'lines', id: 'siatka', series: p.grid ?? [] },
      { kind: 'blocks', id: 'woksele', shape: 'box', items: p.voxels ?? [] },
      { kind: 'blocks', id: 'kulki', shape: 'sphere', items: p.balls ?? [] },
      { kind: 'lines', id: 'plansza-ramki', series: p.boardLines ?? [] },
      { kind: 'blocks', id: 'plansza-pola', shape: 'box', items: p.boardCells ?? [] },
      { kind: 'blocks', id: 'plansza-kropki', shape: 'sphere', items: p.boardDots ?? [] },
      ...time.actors,
      ...pmf.actors,
      { kind: 'labels', id: 'podpisy', items: [...time.labels, ...pmf.labels, ...(p.labels ?? [])] },
    ],
    ...(p.overlays ? { overlays: p.overlays } : {}),
    ...(p.emphasize ? { emphasize: p.emphasize } : {}),
    caption: p.caption,
  };
}

// ───────────────────────────── 20 miniatur ─────────────────────────────

export const MANY_MINIS: Mini[] = Array.from({ length: MANY }, (_, i) => ({ key: `m${i}-`, ox: -16 + (i % 4) * 8.2, oy: BY + 8.6 - Math.floor(i / 4) * 4.6, s: 0.5 }));
export const MANY_CAM = boardCam(28.5, 33.5, -0.2, BY + 1.4);

export function manyStats(many: readonly Vec3[][], grid: VoxelGrid = GRID): Array<{ max: number; argmax: number[] }> {
  return many.map((p) => {
    const v = voxStats(voxelCounts(p, grid));
    return { max: v.max, argmax: v.argmax };
  });
}

/** Domyślna siatka kroków. */
export const STEP_GRID = GRID;
export const one = (x: number): string => fmtNum(x, 1);
