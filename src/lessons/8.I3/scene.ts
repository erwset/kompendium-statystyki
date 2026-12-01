/**
 * Lekcja 8.I3 — scena płaska, układ liczony w pikselach obszaru (jak w pixels.ts, 30 px na jednostkę):
 *   lewy panel — krzywe Kaplana–Meiera (kolor = build, linia przerywana = słaby sprzęt), pod nim pasek składu kohort;
 *   prawy panel — „mnożniki”: odcinek przedziału ilorazu na osi logarytmicznej 0,25–4, kropka ilorazu, pionowa linia 1;
 *   pas u dołu — tabela wyników modelu (cecha, współczynnik, iloraz, przedział, p).
 * Pomocniki służą też piaskownicy i pułapkom (inne obszary sceny).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import { axisTicks } from '../../engine/scales';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { BUILD_A, BUILD_B, WINDOW, countOf, stepPoints, subset, type Cohort, type ShownRow, type Survival } from './model';

const PPU = 30;
export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
export interface Frame {
  cam: CameraSpec;
  /** Piksele (od lewej i od góry kadru) → jednostki sceny. */
  X: (px: number) => number;
  Y: (py: number) => number;
}
export function frameOf(area: PixelArea): Frame {
  return { cam: flatCamera(area.W / PPU, 12), X: (px) => -area.W / (2 * PPU) + px / PPU, Y: (py) => area.H / (2 * PPU) - py / PPU };
}
export const STEPS_FRAME = frameOf(SCENE_AREA.kroki);
export const TRAP_FRAME = frameOf(SCENE_AREA.pulapki);

export const KM_RECT: Rect = { x0: 62, x1: 366, y0: 70, y1: 300 };
export const FOREST_RECT: Rect = { x0: 400, x1: 650, y0: 70, y1: 300 };
export const BARS_RECT: Rect = { x0: 14, x1: 440, y0: 382, y1: 456 };

const lerpPx = (r: Rect, t: number): number => r.x0 + t * (r.x1 - r.x0);

// ───────────────────────────── krzywe Kaplana–Meiera ─────────────────────────────
export interface KmCurve {
  key: string;
  pts: Array<[number, number]>;
  color: Color;
  dashed?: boolean;
  opacity?: number;
  tags?: string[];
}
export const kmCurve = (key: string, s: Survival, color: Color, dashed = false, end = WINDOW): KmCurve => ({
  key, pts: stepPoints(s, end), color, dashed, opacity: s.times.length === 0 ? 0 : 1, tags: [key],
});

export function kmActors(f: Frame, id: string, curves: KmCurve[], r: Rect, end: number, title = 'dzień od dołączenia', mark?: number): ActorSpec[] {
  const x = (d: number): number => f.X(lerpPx(r, d / end));
  const y = (s: number): number => f.Y(r.y1 - s * (r.y1 - r.y0));
  const lines: LineSeries[] = curves.map((c) => ({
    key: c.key, points: c.pts.map(([d, v]) => [x(d), y(v), 0.05] as Vec3), color: c.color, width: 3, opacity: c.opacity ?? 1, ...(c.dashed ? { dashed: true } : {}), tags: c.tags ?? [c.key],
  }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${id}-os-x`, from: [x(0), y(0), 0], to: [x(end), y(0), 0], ticks: axisTicks([0, end], 3, fmtInt), title },
    { kind: 'axis', id: `${id}-os-y`, from: [x(0), y(0), 0], to: [x(0), y(1), 0], ticks: [{ t: 0, label: '0%' }, { t: 0.5, label: '50%' }, { t: 1, label: '100%' }], tickDir: [-1, 0, 0] },
    { kind: 'lines', id: `${id}-krzywe`, series: lines },
  ];
  if (mark !== undefined) actors.push({ kind: 'lines', id: `${id}-dzien`, series: [{ key: 'm', points: [[x(mark), y(0), 0.02], [x(mark), y(1), 0.02]], color: 'muted', dashed: true, width: 1 }] });
  return actors;
}
/** Dwie krzywe: kohorty buildów (bez podziału na sprzęt). */
export const twoCurves = (c: Cohort): KmCurve[] => [
  kmCurve('km-a', subset(c, (b) => b === 0), 'blue'),
  kmCurve('km-b', subset(c, (b) => b === 1), 'orange'),
];
/** Cztery krzywe: build (kolor) × sprzęt (przerywana = słaby). */
export const fourCurves = (c: Cohort): KmCurve[] => [
  kmCurve('km-a', subset(c, (b, w) => b === 0 && w === 0), 'blue'),
  kmCurve('km-aw', subset(c, (b, w) => b === 0 && w === 1), 'blue', true),
  kmCurve('km-b', subset(c, (b, w) => b === 1 && w === 0), 'orange'),
  kmCurve('km-bw', subset(c, (b, w) => b === 1 && w === 1), 'orange', true),
];
export const legendLabels = (f: Frame, four: boolean, x0 = 14, y0 = 18): LabelItem[] => [
  { key: 'leg1', pos: [f.X(x0), f.Y(y0), 0], text: `przetrwanie: build ${BUILD_A} niebieski, build ${BUILD_B} pomarańczowy`, style: 'muted', anchor: 'left', keepLit: true },
  { key: 'leg2', pos: [f.X(x0), f.Y(y0 + 20), 0], text: 'linia przerywana — słaby sprzęt', style: 'muted', anchor: 'left', keepLit: true, opacity: four ? 1 : 0 },
];

/** Punkt krzywej (dzień, odsetek) w jednostkach sceny. */
export const kmPos = (f: Frame, d: number, v: number, r: Rect = KM_RECT, end = WINDOW, z = 0.1): Vec3 => [f.X(lerpPx(r, d / end)), f.Y(r.y1 - v * (r.y1 - r.y0)), z];

// ───────────────────────────── skład kohort ─────────────────────────────
export function compositionActors(f: Frame, c: Cohort, r: Rect = BARS_RECT): ActorSpec[] {
  const bx0 = r.x0 + 70;
  const width = 230;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [{ key: 'tytul', pos: [f.X(r.x0), f.Y(r.y0), 0], text: 'słaby sprzęt w kohortach (pełny kolor — słabi gracze)', style: 'muted', anchor: 'left', keepLit: true }];
  ([[0, BUILD_A, 'blue', 'blueSoft'], [1, BUILD_B, 'orange', 'orangeSoft']] as const).forEach(([b, name, strong, soft], i) => {
    const n = countOf(c, (bb) => bb === b);
    const weak = countOf(c, (bb, w) => bb === b && w === 1);
    const share = n > 0 ? weak / n : 0;
    const yy = f.Y(r.y0 + 28 + i * 34);
    const wWeak = (share * width) / PPU;
    const wRest = ((1 - share) * width) / PPU;
    const left = f.X(bx0);
    items.push(
      { key: `s${b}`, pos: [left + wWeak / 2, yy, 0], size: [Math.max(wWeak, 0.001), 0.7, 0.1], color: strong, tags: [`sklad-${b}`], info: `build ${name}: słaby sprzęt ${fmtInt(weak)} z ${fmtInt(n)}` },
      { key: `r${b}`, pos: [left + wWeak + wRest / 2, yy, 0], size: [Math.max(wRest, 0.001), 0.7, 0.1], color: soft, opacity: 0.9, tags: [`sklad-${b}`], info: `build ${name}: pozostali ${fmtInt(n - weak)} z ${fmtInt(n)}` },
    );
    labels.push(
      { key: `n${b}`, pos: [f.X(r.x0), yy, 0], text: `build ${name}`, style: 'title', color: strong, anchor: 'left', keepLit: true },
      { key: `p${b}`, pos: [f.X(bx0 + width + 8), yy, 0], text: `${fmtPct(share)} (${fmtInt(weak)} z ${fmtInt(n)})`, style: 'normal', color: strong, anchor: 'left', tags: [`sklad-${b}`] },
    );
  });
  return [{ kind: 'blocks', id: 'sklad-paski', shape: 'box', items }, { kind: 'labels', id: 'sklad-podpisy', items: labels }];
}

// ───────────────────────────── mnożniki (iloraz ryzyk) ─────────────────────────────
export interface ForestRow {
  key: string;
  label: string;
  hr: number;
  lower: number;
  upper: number;
  /** Kolor kropki: 'accent' (model z dwiema cechami) albo 'muted' (model z jedną cechą). */
  dot: Color;
  segment: Color;
  /** Krycie wiersza 0…1 (wiersz, który pojawi się później, rysujemy od początku z 0). */
  show: number;
  tag: string;
}
export function forestRow(key: string, label: string, h: ShownRow, one: boolean, show: number, tag: string): ForestRow {
  return { key, label, hr: h.hr, lower: h.lower, upper: h.upper, dot: one ? 'muted' : 'accent', segment: one ? 'muted' : 'ink', show, tag };
}
export const HR_DOMAIN: [number, number] = [0.25, 4];
const logT = (v: number): number => Math.min(1, Math.max(0, Math.log(v / HR_DOMAIN[0]) / Math.log(HR_DOMAIN[1] / HR_DOMAIN[0])));
export interface Mark {
  key: string;
  hr: number;
  label: string;
  color: Color;
  /** Wiersz (od 0), przy którym stoi znacznik. */
  row: number;
  /** Odstęp podpisu pod wierszem w pikselach (domyślnie 32). */
  dy?: number;
}

export function forestActors(f: Frame, id: string, rows: ForestRow[], r: Rect = FOREST_RECT, o: { marks?: Mark[]; gap?: number } = {}): ActorSpec[] {
  const x = (v: number): number => f.X(lerpPx(r, logT(v)));
  const gap = o.gap ?? 70;
  const rowY = (i: number): number => r.y0 + 52 + i * gap;
  const segments: LineSeries[] = rows.map((w, i) => ({
    key: w.key, points: [[x(w.lower), f.Y(rowY(i)), 0.05], [x(w.upper), f.Y(rowY(i)), 0.05]] as Vec3[], color: w.segment, width: 4, opacity: w.show, tags: [w.tag],
  }));
  const dots: BlockItem[] = rows.map((w, i) => ({
    key: w.key, pos: [x(w.hr), f.Y(rowY(i)), 0.1], size: 0.34, color: w.dot, opacity: w.show, tags: [w.tag], info: `${w.label}: ${fmtFixed(w.hr, 2)} (${fmtFixed(w.lower, 2)}–${fmtFixed(w.upper, 2)})`,
  }));
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [f.X(r.x0 - 6), f.Y(r.y0 - 28), 0], text: 'mnożniki ryzyka odejścia', style: 'title', anchor: 'left', keepLit: true },
    { key: 'brak', pos: [x(1), f.Y(r.y0 + 6), 0], text: 'brak wpływu', style: 'muted', anchor: 'center', keepLit: true },
    ...rows.map((w, i) => ({ key: `e-${w.key}`, pos: [f.X(r.x0 - 6), f.Y(rowY(i) - 24), 0] as Vec3, text: `${w.label}: ${fmtFixed(w.hr, 2)}`, style: 'normal' as const, anchor: 'left' as const, opacity: w.show, tags: [w.tag] })),
  ];
  const marks = o.marks ?? [];
  const markItems: BlockItem[] = marks.map((m) => ({ key: m.key, pos: [x(m.hr), f.Y(rowY(m.row) + 16), 0.1], size: 0.22, color: m.color, tags: [m.key], info: m.label }));
  marks.forEach((m) => labels.push({ key: `e-${m.key}`, pos: [x(m.hr), f.Y(rowY(m.row) + (m.dy ?? 32)), 0], text: m.label, style: 'muted', anchor: 'center', color: m.color, tags: [m.key] }));
  const ticks = [0.25, 0.5, 1, 2, 4].map((v) => ({ t: logT(v), label: v === 0.25 ? '0,25' : v === 0.5 ? '0,5' : fmtInt(v) }));
  return [
    { kind: 'axis', id: `${id}-os`, from: [f.X(r.x0), f.Y(r.y1), 0], to: [f.X(r.x1), f.Y(r.y1), 0], ticks, title: 'iloraz ryzyk (skala logarytmiczna)' },
    { kind: 'lines', id: `${id}-jeden`, series: [{ key: 'jeden', points: [[x(1), f.Y(r.y1), 0.02], [x(1), f.Y(r.y0 + 16), 0.02]], color: 'ink', dashed: true, width: 1.5 }] },
    { kind: 'lines', id: `${id}-odcinki`, series: segments },
    { kind: 'blocks', id: `${id}-kropki`, shape: 'sphere', items: [...dots, ...markItems] },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

// ───────────────────────────── tabele ─────────────────────────────
export const fitCells = (r: ShownRow, tag: string): Array<{ text: string; tag?: string; strong?: boolean }> => [
  { text: fmtFixed(r.coef, 3), tag: `wsp-${tag}` },
  { text: fmtFixed(r.hr, 2), tag: `hr-${tag}`, strong: true },
  { text: `${fmtFixed(r.lower, 2)}–${fmtFixed(r.upper, 2)}`, tag: `hr-${tag}` },
  { text: fmtP(r.p), tag: `p-${tag}` },
];
export function modelTable(rows: Array<{ header: string; shown: ShownRow; tag: string }>): OverlaySpec {
  return {
    kind: 'table', id: 'tabela-modelu', title: 'Model Coxa — wyniki', placement: 'bottom',
    columns: ['współczynnik', 'iloraz ryzyk', 'przedział 95%', 'p'],
    rows: rows.map((r) => ({ header: r.header, cells: fitCells(r.shown, r.tag) })),
  };
}
export function cohortTable(c: Cohort, s7: [number, number]): OverlaySpec {
  const row = (b: number, name: string, s: number): { header: string; cells: Array<{ text: string }> } => {
    const n = countOf(c, (bb) => bb === b);
    const weak = countOf(c, (bb, w) => bb === b && w === 1);
    return { header: `build ${name}`, cells: [{ text: fmtInt(n) }, { text: fmtPct(weak / n) }, { text: fmtPct(s) }] };
  };
  return {
    kind: 'table', id: 'tabela-kohort', title: 'Porównanie kohort', placement: 'bottom',
    columns: ['graczy', 'słaby sprzęt', 'zostaje po 7 dniach'],
    rows: [row(0, BUILD_A, s7[0]), row(1, BUILD_B, s7[1])],
  };
}

// ───────────────────────────── obraz główny ─────────────────────────────
export interface MainPicture {
  frame?: Frame;
  curves: KmCurve[];
  four: boolean;
  cohort: Cohort;
  rows: ForestRow[];
  marks?: Mark[];
  overlay?: OverlaySpec;
  caption: string;
  emphasize?: string[];
  /** Dodatkowe podpisy i linie na panelu krzywych. */
  extra?: ActorSpec[];
  /** Dzień oznaczony przerywaną kreską. */
  mark?: number;
}
export function mainScene(p: MainPicture): SceneSpec {
  const f = p.frame ?? STEPS_FRAME;
  const actors: ActorSpec[] = [
    ...kmActors(f, 'km', p.curves, KM_RECT, WINDOW, 'dzień od dołączenia', p.mark),
    { kind: 'labels', id: 'km-legenda', items: legendLabels(f, p.four) },
    ...compositionActors(f, p.cohort),
    ...forestActors(f, 'mn', p.rows, FOREST_RECT, { marks: p.marks }),
    ...(p.extra ?? []),
  ];
  return { camera: f.cam, actors, ...(p.overlay ? { overlays: [p.overlay] } : {}), ...(p.emphasize ? { emphasize: p.emphasize } : {}), caption: p.caption };
}
