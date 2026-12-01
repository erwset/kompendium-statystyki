/**
 * Lekcja 2.13 — budowa obrazu. Czyste funkcje: tabela liczebności → kawałki SceneSpec.
 *
 * Scena przestrzenna:
 *   - podłoga z siatką 5 × 5: w prawo (oś x) koszyki czasu klatki, w głąb (oś z) liczba awatarów —
 *     0 awatarów z tyłu, 4 z przodu; nad każdym polem kolumna o wysokości proporcjonalnej do liczby klatek
 *     (szansa łączna × JOINT_H); kolumny dłuższe niż 24 ms pomarańczowe, pozostałe niebieskie;
 *   - ściana tylna: brzeg czasu klatki, ściana boczna (z lewej): brzeg liczby awatarów — oba jako stosy
 *     kawałków, po jednym na pole (klucz pola), więc rzut można animować kawałek po kawałku;
 *   - ściana przednia: przekrój nożem — w liczebnościach (podziałka kolumn) albo przeskalowany do sumy 1
 *     (podziałka ścian: WALL_H). Przekrój przeskalowany i brzeg na ścianie mają tę samą podziałkę.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { AVATARS, EDGES, K, MIDS, SLOW_BIN, cellIndex, colSums, rowSums, total, type Dir, type Table } from './model';

// ───────────────────────────── teksty ─────────────────────────────

/** „0 awatarów", „1 awatar", „4 awatary". */
export const avatarsText = (a: number): string => fmtCount(a, 'awatar', 'awatary', 'awatarów');
/** Miejscownik: „przy 0 awatarach", „przy 1 awatarze". */
export const avatarsAt = (a: number): string => `${fmtInt(a)} ${a === 1 ? 'awatarze' : 'awatarach'}`;
/** Dopełniacz: „pod warunkiem 4 awatarów", „1 awatara". */
export const avatarsGen = (a: number): string => `${fmtInt(a)} ${a === 1 ? 'awatara' : 'awatarów'}`;
/** Narzędnik: „klatki z 4 awatarami", „z 1 awatarem". */
export const avatarsWith = (a: number): string => `${fmtInt(a)} ${a === 1 ? 'awatarem' : 'awatarami'}`;
/** Koszyk czasu: „12–16 ms". */
export const binText = (b: number): string => `${fmtInt(EDGES[b])}–${fmtInt(EDGES[b + 1])} ms`;
/** Koszyk bez jednostki — na kreskach osi. */
export const binShort = (b: number): string => `${fmtInt(EDGES[b])}–${fmtInt(EDGES[b + 1])}`;
/** „1 klatka", „3 klatki", „5 klatek". */
export const klatek = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');
/** Szansa z dwoma miejscami: „0,45". */
export const p2 = (x: number): string => fmtFixed(x, 2);
/** Czas w ms z jednym miejscem: „26,4 ms". */
export const ms1 = (x: number): string => `${fmtFixed(x, 1)} ms`;

// ───────────────────────────── geometria ─────────────────────────────

/** Odstęp pól siatki i szerokość kolumny. */
export const PITCH = 1.8;
export const COL_W = 1.3;
/** Pół boku podłogi. */
export const HALF = 4.6;
/** Wysokość kolumny = szansa łączna × JOINT_H (0,12 → 3). */
export const JOINT_H = 25;
/** Wysokość słupka na ścianie i przekroju przeskalowanego = szansa × WALL_H (0,30 → 3). */
export const WALL_H = 10;
/** Najniższa rysowana wysokość (pole puste: cienka płytka zamiast zniknięcia). */
export const MIN_H = 0.03;
export const BACK_Z = -5.6;
export const SIDE_X = -6.4;
export const FRONT_Z = 7.8;
const WALL_T = 0.3;

export const xOf = (b: number): number => (b - (K - 1) / 2) * PITCH;
export const zOf = (a: number): number => (a - (K - 1) / 2) * PITCH;
/** Położenie czasu w ms na osi x (środek koszyka b leży w xOf(b)). */
export const xOfMs = (msValue: number): number => xOf((msValue - MIDS[0]) / (EDGES[1] - EDGES[0]));

export const isSlow = (b: number): boolean => b >= SLOW_BIN;
export const binColor = (b: number): Color => (isSlow(b) ? 'orange' : 'blue');

/** Etykiety logiczne pola. */
export function cellTags(a: number, b: number): string[] {
  return [`pole-${a}-${b}`, `kol-${b}`, `wiersz-${a}`, isSlow(b) ? 'wolne' : 'szybkie'];
}

// ───────────────────────────── kamery ─────────────────────────────

const TARGET: Vec3 = [-0.8, 1.0, 1.8];
/** Widok domyślny: z przodu i z góry pod ok. 40°, obrócony o ok. 26° w prawo — widać obie ściany. Odległość 30. */
export const CAM_MAIN: CameraSpec = {
  mode: 'persp',
  position: [TARGET[0] + 10.1, TARGET[1] + 19.3, TARGET[2] + 20.6],
  target: TARGET,
  fov: 30,
  viewWidth: 18.5,
};
/** Z przodu: ściana czasu klatki. */
export const CAM_FRONT: CameraSpec = { mode: 'persp', position: [0.6, 8, 30], target: [0.6, 1.5, 0], fov: 30, viewWidth: 18 };
/** Z boku: ściana awatarów. */
export const CAM_SIDE: CameraSpec = { mode: 'persp', position: [29, 10, 6], target: [-0.5, 1.5, 0.5], fov: 30, viewWidth: 17 };
/** Z góry: mapa liczebności. */
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [-0.5, 34, 0.6], target: [-0.5, 0, 0.5], fov: 30, viewWidth: 17 };

// ───────────────────────────── kolumny na podłodze ─────────────────────────────

export interface FloorLook {
  /** Wysokość kolumny (domyślnie szansa łączna × JOINT_H). */
  height?: (a: number, b: number) => number;
  opacity?: (a: number, b: number) => number;
  glow?: (a: number, b: number) => boolean;
}

/** 25 kolumn „góry". */
export function floorItems(t: Table, look: FloorLook = {}): BlockItem[] {
  const n = total(t);
  const out: BlockItem[] = [];
  for (const a of AVATARS) {
    for (let b = 0; b < K; b++) {
      const v = t[cellIndex(a, b)];
      const h = Math.max(MIN_H, look.height ? look.height(a, b) : n > 0 ? (v / n) * JOINT_H : 0);
      out.push({
        key: `p-${a}-${b}`,
        pos: [xOf(b), h / 2, zOf(a)],
        size: [COL_W, h, COL_W],
        color: binColor(b),
        opacity: look.opacity?.(a, b) ?? 1,
        glow: look.glow?.(a, b) ?? false,
        tags: cellTags(a, b),
        info: `${avatarsText(a)}, ${binText(b)}: ${klatek(v)}`,
      });
    }
  }
  return out;
}

// ───────────────────────────── ściany: brzegi ─────────────────────────────

/** Ściana tylna: dla każdego koszyka stos kawałków (po jednym na liczbę awatarów); wysokość stosu = szansa brzegowa × WALL_H. */
export function backItems(t: Table): BlockItem[] {
  const n = total(t);
  const out: BlockItem[] = [];
  const cols = colSums(t);
  for (let b = 0; b < K; b++) {
    let y = 0;
    for (const a of AVATARS) {
      const h = n > 0 ? (t[cellIndex(a, b)] / n) * WALL_H : 0;
      out.push({
        key: `t-${a}-${b}`,
        pos: [xOf(b), y + h / 2, BACK_Z],
        size: [COL_W, h, WALL_T],
        color: 'neutral',
        tags: [`tyl-${b}`, `pole-${a}-${b}`],
        info: `brzeg czasu klatki, ${binText(b)}: ${klatek(cols[b])}`,
      });
      y += h;
    }
  }
  return out;
}

/** Ściana boczna: dla każdej liczby awatarów stos kawałków (po jednym na koszyk). */
export function sideItems(t: Table): BlockItem[] {
  const n = total(t);
  const out: BlockItem[] = [];
  const rows = rowSums(t);
  for (const a of AVATARS) {
    let y = 0;
    for (let b = 0; b < K; b++) {
      const h = n > 0 ? (t[cellIndex(a, b)] / n) * WALL_H : 0;
      out.push({
        key: `s-${a}-${b}`,
        pos: [SIDE_X, y + h / 2, zOf(a)],
        size: [WALL_T, h, COL_W],
        color: 'neutral',
        tags: [`bok-${a}`, `pole-${a}-${b}`],
        info: `brzeg liczby awatarów, ${avatarsText(a)}: ${klatek(rows[a])}`,
      });
      y += h;
    }
  }
  return out;
}

/** Szczyt słupka na ścianie tylnej / bocznej. */
export const backTop = (t: Table, b: number): number => (colSums(t)[b] / Math.max(1, total(t))) * WALL_H;
export const sideTop = (t: Table, a: number): number => (rowSums(t)[a] / Math.max(1, total(t))) * WALL_H;

// ───────────────────────────── ściana przednia: przekrój ─────────────────────────────

export interface FrontSlot {
  /** Środek przekroju w osi x. */
  cx: number;
  pitch: number;
  width: number;
}
/** Jeden przekrój: słupki dokładnie pod koszykami podłogi. */
export const FRONT_ONE: FrontSlot = { cx: 0, pitch: PITCH, width: COL_W };
/** Dwa przekroje obok siebie. */
export const FRONT_LEFT: FrontSlot = { cx: -2.7, pitch: 0.9, width: 0.7 };
export const FRONT_RIGHT: FrontSlot = { cx: 2.7, pitch: 0.9, width: 0.7 };

export const slotX = (slot: FrontSlot, k: number): number => slot.cx + (k - (K - 1) / 2) * slot.pitch;

export interface FrontBars {
  /** Stała część klucza (np. 'a4' — przekrój przy 4 awatarach). */
  key: string;
  /** Wysokości w jednostkach sceny. */
  heights: readonly number[];
  colors: readonly Color[];
  slot: FrontSlot;
  tags: (k: number) => string[];
  info: (k: number) => string;
  opacity?: number;
  /** Uniesienie (animacja). */
  lift?: number;
  /** Położenie w osi z (animacja przelotu z podłogi); domyślnie FRONT_Z. */
  z?: number;
}

export function frontItems(f: FrontBars): BlockItem[] {
  return f.heights.map((hRaw, k) => {
    const h = Math.max(MIN_H, hRaw);
    return {
      key: `f-${f.key}-${k}`,
      pos: [slotX(f.slot, k), (f.lift ?? 0) + h / 2, f.z ?? FRONT_Z],
      size: [f.slot.width, h, f.z === undefined ? WALL_T : COL_W],
      color: f.colors[k],
      opacity: f.opacity ?? 1,
      tags: f.tags(k),
      info: f.info(k),
    };
  });
}

/** Obwódka `accent` wokół przekroju warunkowego (za słupkami). */
export function frameSeries(key: string, slot: FrontSlot, top: number, opacity = 1): LineSeries {
  const x0 = slotX(slot, 0) - slot.width / 2 - 0.2;
  const x1 = slotX(slot, K - 1) + slot.width / 2 + 0.2;
  const y1 = top + 0.3;
  const z = FRONT_Z - 0.3;
  return {
    key: `ramka-${key}`,
    points: [
      [x0, 0, z],
      [x0, y1, z],
      [x1, y1, z],
      [x1, 0, z],
      [x0, 0, z],
    ],
    color: 'accent',
    width: 2.5,
    opacity,
    tags: ['przekroj'],
  };
}

// ───────────────────────────── nóż ─────────────────────────────

export const KNIFE_H = 3.8;

/** Nóż: pionowa płaszczyzna. Wzdłuż awatarów — prostopadła do osi z w położeniu `pos`; wzdłuż czasu — do osi x. */
export function knifeActor(dir: Dir, pos: number, opacity = 0.22): ActorSpec {
  return dir === 'awatary'
    ? { kind: 'plane', id: 'noz', center: [0, KNIFE_H / 2, pos], size: [2 * HALF + 0.8, KNIFE_H], normal: 'z', color: 'accent', opacity, outline: true, tags: ['noz'] }
    : { kind: 'plane', id: 'noz', center: [pos, KNIFE_H / 2, 0], size: [2 * HALF + 0.8, KNIFE_H], normal: 'x', color: 'accent', opacity, outline: true, tags: ['noz'] };
}

// ───────────────────────────── stała część sceny ─────────────────────────────

function gridSeries(): LineSeries[] {
  const out: LineSeries[] = [];
  for (let i = 0; i <= K; i++) {
    const c = -HALF + (i * 2 * HALF) / K;
    out.push({ key: `g-x-${i}`, points: [[c, 0.01, -HALF], [c, 0.01, HALF]], color: 'grid', width: 1 });
    out.push({ key: `g-z-${i}`, points: [[-HALF, 0.01, c], [HALF, 0.01, c]], color: 'grid', width: 1 });
  }
  return out;
}
const GRID = gridSeries();

/** Osie na krawędziach podłogi: czas klatki z przodu, awatary z lewej (od przodu do tyłu, tytuł przy tylnym końcu). */
function axisActors(): ActorSpec[] {
  return [
    {
      kind: 'axis',
      id: 'os-czas',
      from: [-HALF, 0, HALF],
      to: [HALF, 0, HALF],
      ticks: Array.from({ length: K }, (_, b) => ({ t: (b + 0.5) / K, label: binShort(b) })),
      tickDir: [0, 0, 1],
    },
    {
      kind: 'axis',
      id: 'os-awatary',
      from: [-HALF, 0, HALF],
      to: [-HALF, 0, -HALF],
      ticks: AVATARS.map((a) => ({ t: 1 - (a + 0.5) / K, label: fmtInt(a) })),
      title: 'awatary w kadrze',
      tickDir: [-1, 0, 0],
    },
  ];
}
const AXES = axisActors();

const WALL_PLANE_H = 3.6;

/**
 * Nazwa osi czasu: przy prawym końcu przedniej krawędzi podłogi. Tytuł osi pośrodku (AxisSpec.title) wchodził
 * na podpisy kresek i na wartości pod przekrojem.
 */
const TIME_NAME: LabelItem = { key: 'nazwa-czas', pos: [HALF + 0.3, 0, HALF + 1], text: 'czas klatki [ms]', style: 'muted', anchor: 'left', keepLit: true };

export interface MainScene {
  floor: BlockItem[];
  back?: BlockItem[];
  side?: BlockItem[];
  front?: BlockItem[];
  lines?: LineSeries[];
  means?: BlockItem[];
  knife?: ActorSpec;
  labels: LabelItem[];
  caption: string;
  camera?: CameraSpec;
  overlays?: OverlaySpec[];
  /** Oś widziana z boku (kreski nachodzą na siebie) — chowamy ją. */
  hideAxis?: Dir;
  /** Bez tytułów osi (widok z boku: tytuł osi awatarów wchodzi na kreski). */
  noAxisTitle?: boolean;
}

/** Cała scena przestrzenna. Zestaw aktorów jest zawsze ten sam (poza nożem), więc przejścia nie migają. */
export function mainScene(o: MainScene): SceneSpec {
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [0, -0.01, 0], size: [2 * HALF, 2 * HALF], normal: 'y', color: 'floor' },
    { kind: 'plane', id: 'tlo-tyl', center: [0, WALL_PLANE_H / 2, BACK_Z - 0.25], size: [2 * HALF, WALL_PLANE_H], normal: 'z', color: 'floor', opacity: 0.45 },
    { kind: 'plane', id: 'tlo-bok', center: [SIDE_X - 0.25, WALL_PLANE_H / 2, 0], size: [2 * HALF, WALL_PLANE_H], normal: 'x', color: 'floor', opacity: 0.45 },
    { kind: 'lines', id: 'linie', series: [...GRID, ...(o.lines ?? [])] },
    ...AXES.filter((a) => a.id !== `os-${o.hideAxis ?? ''}`).map((a) => (o.noAxisTitle && a.kind === 'axis' ? { ...a, title: undefined } : a)),
    { kind: 'blocks', id: 'gora', shape: 'box', items: o.floor },
    { kind: 'blocks', id: 'sciana-tyl', shape: 'box', items: o.back ?? [] },
    { kind: 'blocks', id: 'sciana-bok', shape: 'box', items: o.side ?? [] },
    { kind: 'blocks', id: 'przod', shape: 'box', items: o.front ?? [] },
    { kind: 'blocks', id: 'srednie', shape: 'sphere', items: o.means ?? [] },
    { kind: 'labels', id: 'podpisy', items: o.hideAxis === 'czas' ? o.labels : [TIME_NAME, ...o.labels] },
  ];
  if (o.knife) actors.push(o.knife);
  return { camera: o.camera ?? CAM_MAIN, actors, caption: o.caption, ...(o.overlays ? { overlays: o.overlays } : {}) };
}

// ───────────────────────────── sceny płaskie (pułapki, zadania) ─────────────────────────────

/** Kamera płaska pułapek i zadań. */
export const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 13.4, viewWidth: 22.5 };

export interface Mini {
  /** Stała część klucza klocków. */
  key: string;
  /** Środek wykresu w osi x i poziom podstawy. */
  cx: number;
  base: number;
  pitch: number;
  width: number;
  heights: readonly number[];
  colors: readonly Color[];
  tags?: (k: number) => string[];
  info?: (k: number) => string;
}

/** Mały histogram pięciu słupków (scena płaska). */
export function miniBars(m: Mini): BlockItem[] {
  return m.heights.map((hRaw, k) => {
    const h = Math.max(MIN_H, hRaw);
    return {
      key: `${m.key}-${k}`,
      pos: [m.cx + (k - (K - 1) / 2) * m.pitch, m.base + h / 2, 0],
      size: [m.width, h, 0.2],
      color: m.colors[k],
      ...(m.tags ? { tags: m.tags(k) } : {}),
      ...(m.info ? { info: m.info(k) } : {}),
    };
  });
}

/** Linia podstawy pod małym histogramem. */
export function miniBase(m: Pick<Mini, 'key' | 'cx' | 'base' | 'pitch' | 'width'>): LineSeries {
  const half = ((K - 1) / 2) * m.pitch + m.width / 2 + 0.15;
  return { key: `${m.key}-podstawa`, points: [[m.cx - half, m.base, 0.05], [m.cx + half, m.base, 0.05]], color: 'ink', width: 1.5 };
}

/** Środek k-tego słupka małego histogramu. */
export const miniX = (m: Pick<Mini, 'cx' | 'pitch'>, k: number): number => m.cx + (k - (K - 1) / 2) * m.pitch;

// ───────────────────────────── podpisy ─────────────────────────────

export function label(key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return { key, pos, text, style: 'value', ...extra };
}

/** Szanse nad słupkami ściany tylnej. */
export function backLabels(t: Table, opacity = 1): LabelItem[] {
  const n = Math.max(1, total(t));
  const cols = colSums(t);
  return Array.from({ length: K }, (_, b) =>
    label(`tyl-${b}`, [xOf(b), backTop(t, b) + 0.35, BACK_Z], p2(cols[b] / n), { style: 'muted', tags: [`tyl-${b}`], opacity }),
  );
}

/** Szanse przy słupkach ściany bocznej. */
export function sideLabels(t: Table, opacity = 1): LabelItem[] {
  const n = Math.max(1, total(t));
  const rows = rowSums(t);
  return AVATARS.map((a) => label(`bok-${a}`, [SIDE_X, sideTop(t, a) + 0.35, zOf(a)], p2(rows[a] / n), { style: 'muted', tags: [`bok-${a}`], opacity }));
}

/** Tytuły ścian. */
export const TITLE_Y = 5.2;
export const backTitle = (opacity = 1): LabelItem => label('tytul-tyl', [0, TITLE_Y, BACK_Z], 'brzeg: czas klatki', { style: 'title', opacity, keepLit: true });
export const sideTitle = (opacity = 1): LabelItem => label('tytul-bok', [SIDE_X, TITLE_Y, zOf(0)], 'brzeg: awatary', { style: 'title', opacity, keepLit: true });

/** Podpis przekroju: z prawej strony ściany przedniej, przy podłodze. */
export const frontTitle = (text: string, opacity = 1): LabelItem =>
  label('przod-tytul', [slotX(FRONT_ONE, K - 1) + COL_W / 2 + 0.3, 0.3, FRONT_Z], text, { style: 'title', anchor: 'left', opacity, keepLit: true, tags: ['przekroj'] });
/** Podpis pod jednym z dwóch przekrojów. */
export const pairTitle = (key: string, slot: FrontSlot, text: string, opacity = 1): LabelItem =>
  label(key, [slot.cx, -0.5, FRONT_Z], text, { style: 'title', anchor: 'top', opacity, keepLit: true, tags: ['przekroj'] });

/** Wartości pod słupkami przekroju (jeden przekrój pod koszykami); pod spodem, bo nad słupkami wchodziłyby na podpisy osi podłogi. */
export function frontValueLabels(key: string, values: readonly number[], heights: readonly number[], slot: FrontSlot, fmt: (v: number) => string, opacity = 1): LabelItem[] {
  void heights;
  return values.map((v, k) => label(`fv-${key}-${k}`, [slotX(slot, k), -0.35, FRONT_Z], fmt(v), { style: 'muted', anchor: 'top', tags: [`przekroj-${k}`], opacity }));
}
