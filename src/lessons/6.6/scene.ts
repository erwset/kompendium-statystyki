/**
 * Lekcja 6.6 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Dwa tryby jednej sceny płaskiej (kamera ortograficzna), zawsze z tym samym zestawem aktorów:
 *   • stos (kroki 2–4, piaskownica, pułapki, zadania): 100 przedziałów jeden nad drugim jak w 6.5 — trafiony cienki,
 *     chybiony gruby z lampką na końcu bliższym prawdy; szary = metoda odradzana, pomarańczowy = zalecana;
 *     przerywana linia w kolorze osi = prawda;
 *   • pasy (kroki 5–7): cztery poziome pasy (średnia / odsetek / różnica / tempo), każdy z osią i tytułem;
 *     w pasie szary odcinek metody naiwnej nad pomarańczowym odcinkiem metody zalecanej. Bieżący pas jest wyróżniony
 *     (emphasize), wcześniejsze przygasają.
 * Dodatkowo wykres dokładnego pokrycia odsetka (piaskownica, pułapka 2).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, logScale } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, OverlaySpec, SceneSpec } from '../../engine/types';
import { P_GRID_RANGE, type Iv } from './model';

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const sesjiGen = (n: number): string => fmtCountCase(n, 'sesji', 'sesji');
export const sesjach = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
export const przedzialy = (n: number): string => fmtCount(n, 'przedział', 'przedziały', 'przedziałów');
export const awarii = (n: number): string => fmtCount(n, 'awaria', 'awarie', 'awarii');
export const bledow = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
export const godzin = (n: number): string => fmtCount(n, 'godzina', 'godziny', 'godzin');
export const godzinach = (n: number): string => fmtCountCase(n, 'godzinie', 'godzinach');
export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const f3 = (x: number): string => fmtFixed(x, 3);
export const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;
export const lvl = (level: number): string => `${fmtInt(level)}%`;
/** Pierwiastek bez zbędnych zer: „3,16”, „4”. */
export const rootText = (r: number): string => fmtNum(r, 2);
export const zZe = (n: number): string => (n >= 100 && n < 200 ? 'ze' : 'z');
export const ofCount = (k: number, n: number): string => `${fmtInt(k)} ${zZe(n)} ${fmtInt(n)}`;
/** Odsetek w procentach z podaną liczbą miejsc: 1,5 → „1,50%”. */
export const pc = (x: number, d = 2): string => `${fmtFixed(x, d)}%`;
/** Zakres: „od 17,51 do 22,33 ms”. */
export const range = (lo: string, hi: string, unit: string): string => `od ${lo} do ${hi}${unit === '%' ? '%' : ` ${unit}`}`;

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── kamera i układy ─────────────────────────────

export const camOf = (vh: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: vh, viewWidth: 23.4 });
export const CAM_STEPS = camOf(21.6);
export const CAM_SMALL = camOf(17.6);

export interface StackLayout {
  cam: CameraSpec;
  axis: number;
  stack: [number, number];
  truthRow: number;
  counterRow: number;
  /** Wiersze legendy pod osią. */
  legendRows: [number, number];
  x: [number, number];
  left: number;
  edge: number;
  char: number;
}

export const L_STACK: StackLayout = { cam: CAM_STEPS, axis: -4.6, stack: [-4.1, 8.5], truthRow: 10.1, counterRow: 9.3, legendRows: [-7.6, -8.4], x: [-9.5, 9.5], left: -11.4, edge: 11.5, char: 0.25 };
export const L_STACK_SMALL: StackLayout = { cam: CAM_SMALL, axis: -6.3, stack: [-5.85, 6.9], truthRow: 8.25, counterRow: 7.45, legendRows: [-7.6, -8.4], x: [-9.5, 9.5], left: -11.4, edge: 11.5, char: 0.29 };

// ───────────────────────────── budowa obrazu ─────────────────────────────

/** Obraz w budowie: części aktorów o stałych id. */
export interface Pic {
  axes: AxisSpec[];
  bars: BlockItem[];
  dots: BlockItem[];
  lamps: BlockItem[];
  hours: BlockItem[];
  lines: LineSeries[];
  labels: LabelItem[];
  bg: BlockItem[];
}

export const newPic = (): Pic => ({ axes: [], bars: [], dots: [], lamps: [], hours: [], lines: [], labels: [], bg: [] });

/** Wszystkie osie, jakie może mieć scena tej lekcji (stały zestaw aktorów; brakujące — niewidoczne). */
const AXIS_IDS = ['os-stos', 'os-srednia', 'os-odsetek', 'os-czas', 'os-roznica', 'os-tempo', 'os-pokrycie-x', 'os-pokrycie-y'];

export function finish(cam: CameraSpec, p: Pic, caption: string, extra: { overlays?: OverlaySpec[]; emphasize?: string[] } = {}): SceneSpec {
  const axes = AXIS_IDS.map((id) => p.axes.find((a) => a.id === id) ?? ({ kind: 'axis', id, from: [-1, -20, 0], to: [1, -20, 0], ticks: [], opacity: 0 } as AxisSpec));
  const actors: ActorSpec[] = [
    ...axes,
    { kind: 'blocks', id: 'tlo', shape: 'box', items: p.bg },
    { kind: 'blocks', id: 'godziny', shape: 'box', items: p.hours },
    { kind: 'lines', id: 'linie', series: p.lines },
    { kind: 'blocks', id: 'odcinki', shape: 'box', items: p.bars },
    { kind: 'blocks', id: 'znaczniki', shape: 'sphere', items: p.dots },
    { kind: 'blocks', id: 'lampki', shape: 'sphere', items: p.lamps, glowMinSize: cam.viewHeight! * 0.012 },
    { kind: 'labels', id: 'podpisy', items: p.labels },
  ];
  return { camera: cam, actors, caption, ...(extra.overlays ? { overlays: extra.overlays } : {}), ...(extra.emphasize ? { emphasize: extra.emphasize } : {}) };
}

export function axis(id: string, y: number, x: [number, number], domain: [number, number], fmt: (v: number) => string, count: number, title?: string, opacity = 1): AxisSpec {
  return { kind: 'axis', id, from: [x[0], y, 0], to: [x[1], y, 0], ticks: axisTicks(domain, count, fmt), ...(title ? { title } : {}), ...(opacity !== 1 ? { opacity } : {}) };
}

const clampTo = (d: [number, number], v: number): number => Math.min(Math.max(d[0], d[1]), Math.max(Math.min(d[0], d[1]), v));

/** Podpis obok odcinka [a, b]: z prawej, a gdy się nie mieści — z lewej, a w ostateczności przy prawej krawędzi. */
export function beside(a: number, b: number, text: string, char: number, edge: number, leftEdge = -edge): { x: number; anchor: 'left' | 'right' } {
  const w = text.length * char + 0.45;
  if (b + 0.25 + w <= edge) return { x: b + 0.25, anchor: 'left' };
  if (a - 0.25 - w >= leftEdge) return { x: a - 0.25, anchor: 'right' };
  return { x: edge - 0.05, anchor: 'right' };
}

// ───────────────────────────── stos przedziałów ─────────────────────────────

export interface StackRow {
  key: string;
  iv: Iv;
  /** true — obejmuje prawdę; false — chybia. */
  hit: boolean;
  color: Color;
  info: string;
  /** Drugi, słabszy odcinek pod spodem (krok 3: przedział z 1,96 pod przedziałem z t). */
  ghost?: Iv | null;
  /** Wysokość wiersza (animacja spadania); bez niej — miejsce w stosie. */
  y?: number;
  opacity?: number;
}

export interface StackLook {
  domain: [number, number];
  fmt: (v: number) => string;
  axisTitle: string;
  truth: { value: number; text: string } | null;
  rows: StackRow[];
  total: number;
  counter?: string | null;
  legend?: [string, string] | null;
  /** Zamiast legendy: miejsce na tabelę u dołu. */
  overlays?: OverlaySpec[];
  caption: string;
}

export const rowY = (L: StackLayout, j: number, total: number): number => L.stack[0] + (j + 0.5) * Math.min(0.55, (L.stack[1] - L.stack[0]) / Math.max(1, total));

/** Rysuje stos do obrazu `p` (bez kończenia). */
export function drawStack(p: Pic, L: StackLayout, look: StackLook): void {
  const d = look.domain;
  const x = linearScale(d, L.x);
  const xc = (v: number): number => x(clampTo(d, v));
  const pitch = Math.min(0.55, (L.stack[1] - L.stack[0]) / Math.max(1, look.total));
  const thin = Math.max(0.025, Math.min(0.07, pitch * 0.45));
  const thick = Math.max(0.05, Math.min(0.16, pitch * 0.95));
  const dotSize = Math.max(0.05, Math.min(0.2, pitch * 1.05));
  look.rows.forEach((r, j) => {
    const y = r.y ?? rowY(L, j, look.total);
    const op = r.opacity ?? 1;
    if (r.ghost) {
      const g0 = xc(r.ghost.lo);
      const g1 = xc(r.ghost.hi);
      p.bg.push({ key: `g${r.key}`, pos: [(g0 + g1) / 2, y, 0.03], size: [Math.max(0.02, g1 - g0), thick * 1.6, 0.03], color: 'neutral', opacity: 0.55 * op, tags: ['naiwny'], info: r.info });
    }
    const a = xc(r.iv.lo);
    const b = xc(r.iv.hi);
    const h = r.hit ? thin : thick;
    p.bars.push({ key: r.key, pos: [(a + b) / 2, y, 0], size: [Math.max(0.02, b - a), h, 0.04], color: r.color, opacity: (r.hit ? 0.5 : 1) * op, tags: ['przedzial'], info: r.info });
    p.dots.push({ key: r.key, pos: [xc(r.iv.est), y, 0.06], size: dotSize, color: r.color, opacity: op, tags: ['oszacowanie'], info: r.info });
    if (!r.hit && look.truth) {
      const end = look.truth.value < r.iv.lo ? a : b;
      p.lamps.push({ key: r.key, pos: [end, y, 0.08], size: Math.max(0.12, dotSize), color: 'orange', glow: true, opacity: op, tags: ['chybia'], info: r.info });
    }
  });
  p.axes.push(axis('os-stos', L.axis, L.x, d, look.fmt, 9, look.axisTitle));
  if (look.truth) {
    const tx = xc(look.truth.value);
    p.lines.push({ key: 'prawda', points: [[tx, L.axis, 0.15], [tx, L.truthRow - 0.45, 0.15]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    const w = look.truth.text.length * L.char;
    const cx = Math.min(L.edge - w / 2, Math.max(-L.edge + w / 2, tx));
    p.labels.push({ key: 'prawda', pos: [cx, L.truthRow, 0.2], text: look.truth.text, anchor: 'center', tags: ['prawda'], keepLit: true });
  }
  if (look.counter) p.labels.push({ key: 'licznik', pos: [L.left, L.counterRow, 0.2], text: look.counter, anchor: 'left', style: 'value', color: 'orange', tags: ['trafienia'], keepLit: true });
  if (look.legend) look.legend.forEach((t, i) => p.labels.push({ key: `legenda${i}`, pos: [L.left, L.legendRows[i], 0.2], text: t, anchor: 'left', style: 'muted', keepLit: true }));
}

export function stackScene(L: StackLayout, look: StackLook): SceneSpec {
  const p = newPic();
  drawStack(p, L, look);
  return finish(L.cam, p, look.caption, look.overlays ? { overlays: look.overlays } : {});
}

// ───────────────────────────── pasy ─────────────────────────────

export const STRIP_X: [number, number] = [-6.4, 10.6];
const STRIP_LEFT = -11.4;
const STRIP_EDGE = 11.55;
const STRIP_CHAR = 0.25;

export interface StripRow {
  key: string;
  label: string;
  iv: Iv;
  color: Color;
  text: string;
  info: string;
  y: number;
}

/** Odcinek z kropką oszacowania, podpisem z lewej (nazwa metody) i z prawej (końce). */
export function drawStripRow(p: Pic, domain: [number, number], r: StripRow, tag: string): void {
  const x = linearScale(domain, STRIP_X);
  const xc = (v: number): number => x(clampTo(domain, v));
  const a = xc(r.iv.lo);
  const b = xc(r.iv.hi);
  p.bars.push({ key: r.key, pos: [(a + b) / 2, r.y, 0], size: [Math.max(0.03, b - a), 0.16, 0.04], color: r.color, tags: [tag], info: r.info });
  p.dots.push({ key: r.key, pos: [xc(r.iv.est), r.y, 0.06], size: 0.24, color: r.color, tags: [tag], info: r.info });
  p.labels.push({ key: `${r.key}-n`, pos: [STRIP_LEFT, r.y, 0.2], text: r.label, anchor: 'left', style: 'muted', tags: [tag] });
  const s = beside(a, b, r.text, STRIP_CHAR, STRIP_EDGE, STRIP_X[0]);
  p.labels.push({ key: `${r.key}-v`, pos: [s.x, r.y, 0.2], text: r.text, anchor: s.anchor, color: r.color === 'neutral' ? 'ink' : r.color, tags: [tag] });
}

export function stripTitle(p: Pic, key: string, y: number, text: string, tag: string): void {
  p.labels.push({ key, pos: [STRIP_LEFT, y, 0.2], text, anchor: 'left', style: 'title', tags: [tag], keepLit: true });
}

/** Pionowa przerywana linia (prawda albo zero) od osi do góry pasa, z podpisem nad nią. */
export function vline(p: Pic, key: string, domain: [number, number], v: number, y0: number, y1: number, tag: string, label?: { text: string; y: number }): void {
  const x = linearScale(domain, STRIP_X)(clampTo(domain, v));
  p.lines.push({ key, points: [[x, y0, 0.15], [x, y1, 0.15]], color: 'ink', width: 2, dashed: true, tags: [tag] });
  if (label) p.labels.push({ key, pos: [x, label.y, 0.2], text: label.text, anchor: 'center', tags: [tag] });
}

/** Rząd 40 kresek godzin z kropkami błędów (pas tempa). */
export function drawHours(p: Pic, hours: number, errors: readonly number[], y: number, tag: string): void {
  const w = (STRIP_X[1] - STRIP_X[0]) / hours;
  for (let h = 0; h < hours; h++) p.hours.push({ key: `h${h}`, pos: [STRIP_X[0] + (h + 0.5) * w, y, 0], size: [w * 0.82, 0.22, 0.03], color: 'muted', tags: [tag], info: `godzina ${fmtInt(h + 1)}` });
  const used = new Map<number, number>();
  errors.forEach((h, i) => {
    const k = used.get(h) ?? 0;
    used.set(h, k + 1);
    p.dots.push({ key: `b${i}`, pos: [STRIP_X[0] + (h + 0.5) * w, y + 0.35 + k * 0.32, 0.06], size: 0.26, color: 'blue', tags: [tag], info: `błąd w godzinie ${fmtInt(h + 1)}` });
  });
}

/** Pas zaznaczający zakres na osi pasa (np. część wspólna dwóch przedziałów). */
export function band(p: Pic, key: string, domain: [number, number], lo: number, hi: number, y0: number, y1: number, tag: string): void {
  const x = linearScale(domain, STRIP_X);
  const a = x(clampTo(domain, lo));
  const b = x(clampTo(domain, hi));
  if (b <= a) return;
  p.bg.push({ key, pos: [(a + b) / 2, (y0 + y1) / 2, -0.03], size: [b - a, y1 - y0, 0.02], color: 'orangeSoft', opacity: 0.45, tags: [tag] });
}

// ───────────────────────────── wykres dokładnego pokrycia ─────────────────────────────

export interface CoverageLook {
  ps: number[];
  wald: number[];
  wilson: number[];
  level: number;
  /** Bieżący prawdziwy odsetek (pionowy znacznik). */
  mark: number;
  /** Prostokąt wykresu: x od–do, y od–do (jednostki sceny). */
  box: [number, number, number, number];
  /** Zakres osi pionowej (ułamki). */
  yDomain: [number, number];
}

const PCT_TICKS = [0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5];

export function drawCoverage(p: Pic, c: CoverageLook): void {
  const [x0, x1, y0, y1] = c.box;
  const xs = logScale(P_GRID_RANGE, [x0, x1]);
  const ys = linearScale(c.yDomain, [y0, y1]);
  const yc = (v: number): number => ys(clampTo(c.yDomain, v));
  const pts = (vals: number[]): Array<[number, number, number]> => c.ps.map((q, i) => [xs(q), yc(vals[i]), 0.1]);
  p.lines.push({ key: 'pokrycie-naiwny', points: pts(c.wald), color: 'neutral', width: 2, tags: ['naiwny'] });
  p.lines.push({ key: 'pokrycie-wilson', points: pts(c.wilson), color: 'orange', width: 2, tags: ['wilson'] });
  p.lines.push({ key: 'poziom', points: [[x0, yc(c.level / 100), 0.05], [x1, yc(c.level / 100), 0.05]], color: 'ink', width: 1.5, dashed: true, tags: ['poziom'] });
  const mx = xs(Math.min(P_GRID_RANGE[1], Math.max(P_GRID_RANGE[0], c.mark)));
  p.lines.push({ key: 'znacznik', points: [[mx, y0, 0.12], [mx, y1, 0.12]], color: 'accent', width: 2, tags: ['znacznik'] });
  const lr = Math.log(P_GRID_RANGE[1] / P_GRID_RANGE[0]);
  p.axes.push({
    kind: 'axis',
    id: 'os-pokrycie-x',
    from: [x0, y0, 0],
    to: [x1, y0, 0],
    ticks: PCT_TICKS.map((v) => ({ t: Math.log(v / P_GRID_RANGE[0]) / lr, label: fmtPct(v, v < 0.01 ? 1 : 0) })),
    title: 'prawdziwy odsetek awarii (skala logarytmiczna)',
  });
  const yt = [0.5, 0.6, 0.7, 0.8, 0.9, 1].filter((v) => v >= c.yDomain[0] - 1e-9 && v <= c.yDomain[1] + 1e-9);
  p.axes.push({ kind: 'axis', id: 'os-pokrycie-y', from: [x0, y0, 0], to: [x0, y1, 0], tickDir: [-1, 0, 0], ticks: yt.map((v) => ({ t: (v - c.yDomain[0]) / (c.yDomain[1] - c.yDomain[0]), label: fmtPct(v) })), title: 'pokrycie' });
}
