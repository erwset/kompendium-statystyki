/**
 * Lekcja 2.8 — budowa obrazu. Czyste funkcje: liczby i układy → kawałki SceneSpec.
 *
 * Scena płaska. Układy liczone w pikselach obszaru sceny (podpisy mają stały rozmiar na ekranie):
 * `Frame.at(x, y)` zamienia piksele od lewego górnego rogu na jednostki sceny.
 * Kolory jak w lekcji 7.1: niebieski = „przed”, pomarańczowy = „po”, szary (neutral) = sesja bez etykiety.
 * Zawsze te same aktory o stałych id (klocki, kołki, kulki, drogi, ramki, oś, podpisy) — przejścia nie gubią niczego.
 */
import { fmtInt } from '../../engine/format';
import type { PixelArea } from '../../engine/pixels';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { bitCount } from './model';

/** Piksele na jednostkę sceny przy obszarze nominalnym. */
export const PX = 50;

export interface Frame {
  area: PixelArea;
  cam: CameraSpec;
  /** Jednostki sceny na piksel. */
  u: number;
  /** Punkt sceny z pikseli liczonych od lewego górnego rogu obszaru. */
  at(x: number, y: number): [number, number];
}

export function frameFor(area: PixelArea): Frame {
  return {
    area,
    cam: { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: area.H / PX, viewWidth: area.W / PX },
    u: 1 / PX,
    at: (x, y) => [(x - area.W / 2) / PX, (area.H / 2 - y) / PX],
  };
}

/** Nazwa sesji: „S1”…; numer od 0. */
export const sName = (i: number): string => `S${i + 1}`;
/** Kolor sesji w podziale (maska bitowa „po”). */
export const splitColor = (mask: number, i: number): Color => ((mask >> i) & 1 ? 'orange' : 'blue');
export const splitTag = (mask: number, i: number): string => ((mask >> i) & 1 ? 'po' : 'przed');

// ───────────────────────────── klocki ─────────────────────────────

export interface RowOpts {
  /** Środek pierwszego klocka (px) i odstęp między klockami (px). */
  x0: number;
  y: number;
  pitch: number;
  /** Szerokość i wysokość klocka (px). */
  w: number;
  h: number;
  opacity?: number;
  tags?: string[];
  info?: string;
}

/** Rząd n klocków S1…Sn w stałej kolejności; pomarańczowe — sesje z maski. Klucz klocka: `${key}-${i}`. */
export function rowItems(fr: Frame, key: string, n: number, mask: number, o: RowOpts): BlockItem[] {
  return Array.from({ length: n }, (_, i) => {
    const [x, y] = fr.at(o.x0 + i * o.pitch, o.y);
    return {
      key: `${key}-${i}`,
      pos: [x, y, 0],
      size: [o.w * fr.u, o.h * fr.u, 0.2],
      color: splitColor(mask, i),
      opacity: o.opacity ?? 1,
      tags: [splitTag(mask, i), ...(o.tags ?? [])],
      info: o.info ?? `${sName(i)}: ${splitTag(mask, i)}`,
    };
  });
}

/** Napis „S1, S2 i S5” dla zbioru sesji. */
export const setText = (set: readonly number[]): string => set.map(sName).join(', ');

/** Prostokątna ramka (accent) wokół obszaru w pikselach. */
export function boxSeries(fr: Frame, key: string, x0: number, y0: number, x1: number, y1: number, opacity = 1, color: Color = 'accent'): LineSeries {
  const p = (x: number, y: number): Vec3 => [...fr.at(x, y), 0.3];
  return { key, points: [p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1), p(x0, y0)], color, width: 3, opacity, tags: ['ramka'] };
}

// ───────────────────────────── etykiety ─────────────────────────────

export function label(fr: Frame, key: string, x: number, y: number, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return { key, pos: [...fr.at(x, y), 0.4], text, ...extra };
}

/** Tytuł u góry kadru. */
export const titleLabel = (fr: Frame, text: string): LabelItem => label(fr, 'tytul', fr.area.W / 2, 6, text, { style: 'title', anchor: 'top', keepLit: true });
/** Podpis wyniku u dołu kadru. */
export const bottomLabel = (fr: Frame, text: string, extra: Partial<LabelItem> = {}): LabelItem =>
  label(fr, 'wynik', fr.area.W / 2, fr.area.H - 8, text, { style: 'value', anchor: 'bottom', ...extra });

// ───────────────────────────── układ „20 grup po 6 rzędów” (kroki 2 i 6) ─────────────────────────────

/** Siatka krok 2: 4 kolumny × 5 grup × 6 rzędów po 6 klocków. */
export const GRID = { cols: 4, groups: 5, rows: 6, top: 74, rowPitch: 16, groupGap: 10, pitch: 24, w: 20, h: 12 };

/** Środek kolumny c i lewy klocek w niej (px). */
export function gridColumn(fr: Frame, c: number): { cx: number; x0: number } {
  const colW = fr.area.W / GRID.cols;
  const cx = colW * (c + 0.5);
  return { cx, x0: cx - 2.5 * GRID.pitch };
}
/** Górny rząd grupy g w kolumnie (px). */
export const groupTop = (g: number): number => GRID.top + g * (GRID.rows * GRID.rowPitch + GRID.groupGap);
/** Położenie grupy numer idx (0…19): kolumna i grupa w kolumnie. */
export const groupAt = (idx: number): { c: number; g: number } => ({ c: Math.floor(idx / GRID.groups), g: idx % GRID.groups });
/** Środek grupy w pionie — tu stoi rząd po zwinięciu (px). */
export const groupMid = (g: number): number => groupTop(g) + ((GRID.rows - 1) / 2) * GRID.rowPitch;

/** Podpisy kolumn S1…S6 nad każdą kolumną siatki. */
export function gridHeaders(fr: Frame, n: number, opacity = 1): LabelItem[] {
  const out: LabelItem[] = [];
  for (let c = 0; c < GRID.cols; c++) {
    const { x0 } = gridColumn(fr, c);
    for (let i = 0; i < n; i++) out.push(label(fr, `h-${c}-${i}`, x0 + i * GRID.pitch, GRID.top - 12, sName(i), { style: 'muted', anchor: 'bottom', keepLit: true, opacity }));
  }
  return out;
}

// ───────────────────────────── układ „wszystkie podziały” (krok 3) ─────────────────────────────

export const SPLITS = { top: 78, rowPitch: 23, pitch: 13, w: 11, h: 9 };
/** Środek kolumny k (liczba sesji „po”) i lewy klocek (px). */
export function splitColumn(fr: Frame, k: number, n: number): { cx: number; x0: number } {
  const colW = fr.area.W / (n + 1);
  const cx = colW * (k + 0.5);
  return { cx, x0: cx - ((n - 1) / 2) * SPLITS.pitch };
}

/** Klocki wszystkich podziałów n sesji: kolumna = liczba sesji „po”. */
export function splitItems(fr: Frame, groups: number[][], n: number, tagOf: (mask: number) => string[] = () => []): BlockItem[] {
  return groups.flatMap((masks, k) => {
    const { x0 } = splitColumn(fr, k, n);
    return masks.flatMap((m, r) => rowItems(fr, `r${m}`, n, m, { x0, y: SPLITS.top + r * SPLITS.rowPitch, pitch: SPLITS.pitch, w: SPLITS.w, h: SPLITS.h, tags: [`kol-${bitCount(m)}`, ...tagOf(m)] }));
  });
}

// ───────────────────────────── trójkąt Pascala ─────────────────────────────

export interface PascalGeo {
  rows: number;
  pitchX: number;
  pitchY: number;
  /** Środek kołka (rząd r = 0…rows−1, pozycja j = 0…r), px. */
  peg(r: number, j: number): [number, number];
  /** Środek wlotu koszyka j = 0…rows (px). */
  bin(j: number): [number, number];
  /** Rozmiar kołka (px). */
  pegSize: number;
}

export function pascalGeo(area: PixelArea, rows: number, o: { top: number; bottom: number; maxX?: number; maxY?: number }): PascalGeo {
  const pitchX = Math.min(o.maxX ?? 80, (area.W - 40) / (rows + 1));
  const pitchY = Math.min(o.maxY ?? 62, (area.H - o.top - o.bottom) / (rows + 0.6));
  const cx = area.W / 2;
  return {
    rows,
    pitchX,
    pitchY,
    peg: (r, j) => [cx + (j - r / 2) * pitchX, o.top + r * pitchY],
    bin: (j) => [cx + (j - rows / 2) * pitchX, o.top + (rows - 0.25) * pitchY],
    pegSize: Math.min(26, pitchX * 0.42, pitchY * 0.55),
  };
}

/** Kołki jako kule (neutral). */
export function pegItems(fr: Frame, g: PascalGeo, opacity = 1): BlockItem[] {
  const out: BlockItem[] = [];
  for (let r = 0; r < g.rows; r++) {
    for (let j = 0; j <= r; j++) {
      const [x, y] = fr.at(...g.peg(r, j));
      out.push({ key: `k-${r}-${j}`, pos: [x, y, -0.1], size: g.pegSize * fr.u, color: 'neutral', opacity: opacity * 0.55, info: `kołek w rzędzie ${r + 1}` });
    }
  }
  return out;
}

/** Ścianki koszyków (pionowe kreski między koszykami) i dno. */
export function binWalls(fr: Frame, g: PascalGeo, depth: number, opacity = 1): LineSeries[] {
  const [, y0] = g.bin(0);
  const out: LineSeries[] = [];
  for (let j = 0; j <= g.rows + 1; j++) {
    const x = g.bin(0)[0] + (j - 0.5) * g.pitchX;
    out.push({ key: `sc-${j}`, points: [[...fr.at(x, y0 - 6), 0], [...fr.at(x, y0 + depth), 0]], color: 'neutral', width: 2, opacity });
  }
  const xl = g.bin(0)[0] - 0.5 * g.pitchX;
  const xr = g.bin(g.rows)[0] + 0.5 * g.pitchX;
  out.push({ key: 'dno', points: [[...fr.at(xl, y0 + depth), 0], [...fr.at(xr, y0 + depth), 0]], color: 'neutral', width: 2, opacity });
  return out;
}

/** Punkty drogi kulki: start nad kołkiem 0, kolejne kołki, koszyk (px). */
export function pathPoints(g: PascalGeo, bits: readonly number[]): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const [sx, sy] = g.peg(0, 0);
  pts.push([sx, sy - g.pitchY * 0.6]);
  let j = 0;
  for (let r = 0; r < g.rows; r++) {
    pts.push(g.peg(r, j));
    j += bits[r];
  }
  const [bx, by] = g.bin(j);
  pts.push([bx, by + 14]);
  return pts;
}

/** Liczby przy kołkach (rząd r: „r po j”) i pod koszykami (rząd `rows`); koszyk `highlight` pomarańczowy. */
export function pascalNumbers(fr: Frame, g: PascalGeo, depth: number, highlight: number | null, row: (r: number) => number[]): LabelItem[] {
  const out: LabelItem[] = [];
  for (let r = 0; r < g.rows; r++) {
    const vals = row(r);
    for (let j = 0; j <= r; j++) out.push(label(fr, `n-${r}-${j}`, ...g.peg(r, j), fmtInt(vals[j]), { style: 'value', color: 'ink' }));
  }
  const bins = row(g.rows);
  const y = g.bin(0)[1] + depth;
  for (let j = 0; j <= g.rows; j++) {
    out.push(label(fr, `b-${j}`, g.bin(j)[0], y + 4, fmtInt(bins[j]), { style: 'value', anchor: 'top', color: j === highlight ? 'orange' : 'ink', tags: j === highlight ? ['koszyk-k'] : ['koszyk'] }));
  }
  return out;
}

/** Ramka wokół liczby pod koszykiem j. */
export function binBox(fr: Frame, g: PascalGeo, depth: number, j: number, key = 'ramka-koszyk'): LineSeries {
  const [x] = g.bin(j);
  const y = g.bin(0)[1] + depth;
  const half = Math.max(22, g.pitchX * 0.48);
  return boxSeries(fr, key, x - half, y, x + half, y + 30);
}

// ───────────────────────────── lista rzędów (piaskownica, pułapka) ─────────────────────────────

export interface ListLayout {
  /** Odstęp klocków w rzędzie, rozmiar klocka i odstęp rzędów (px). */
  pitch: number;
  w: number;
  h: number;
  rowPitch: number;
  /** Lewy klocek i środek pionowy rzędu numer i (px); rzędy wypełniają kolumny od góry. */
  x0(i: number): number;
  y(i: number): number;
}

/** Układ `count` rzędów po n klocków w prostokącie (px): największe klocki, które się mieszczą. */
export function listLayout(count: number, n: number, box: { x: number; y: number; w: number; h: number }): ListLayout {
  let p = 24;
  let cols = 1;
  let per = 1;
  for (; p > 2; p -= 0.5) {
    const colW = n * p + Math.max(2 * p, 12);
    cols = Math.max(1, Math.floor(box.w / colW));
    per = Math.max(1, Math.floor(box.h / (p * 0.8)));
    if (cols * per >= count) break;
  }
  const colW = n * p + Math.max(2 * p, 12);
  const used = Math.min(cols, Math.ceil(count / per));
  const left = box.x + (box.w - used * colW) / 2 + Math.max(p, 6) + p / 2;
  const rowsInCol = Math.min(per, count);
  const top = box.y + (box.h - rowsInCol * p * 0.8) / 2 + p * 0.4;
  return {
    pitch: p,
    w: p * 0.86,
    h: p * 0.6,
    rowPitch: p * 0.8,
    x0: (i) => left + Math.floor(i / per) * colW,
    y: (i) => top + (i % per) * p * 0.8,
  };
}

// ───────────────────────────── scena ─────────────────────────────

export interface Parts {
  blocks?: BlockItem[];
  pegs?: BlockItem[];
  balls?: BlockItem[];
  paths?: LineSeries[];
  frames?: LineSeries[];
  axis?: AxisSpec;
  labels?: LabelItem[];
  caption: string;
}

/** Oś schowana (gdy obraz jej nie używa) — żeby zestaw aktorów był zawsze ten sam. */
const hiddenAxis = (fr: Frame): AxisSpec => ({ kind: 'axis', id: 'os', from: [...fr.at(100, 560), 0], to: [...fr.at(100, 80), 0], ticks: [], opacity: 0 });

export function scene(fr: Frame, p: Parts): SceneSpec {
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'klocki', shape: 'box', items: p.blocks ?? [] },
    { kind: 'blocks', id: 'kolki', shape: 'sphere', items: p.pegs ?? [] },
    { kind: 'blocks', id: 'kulki', shape: 'sphere', items: p.balls ?? [] },
    { kind: 'lines', id: 'drogi', series: p.paths ?? [] },
    { kind: 'lines', id: 'ramki', series: p.frames ?? [] },
    p.axis ?? hiddenAxis(fr),
    { kind: 'labels', id: 'podpisy', items: p.labels ?? [] },
  ];
  return { camera: fr.cam, actors, caption: p.caption };
}
