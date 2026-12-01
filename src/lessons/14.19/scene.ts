/**
 * Scena 14.19 (płaska): wykres „różnica B − A w minutach" po dniu od pierwszego kontaktu ze zmianą (albo po dniu kalendarza).
 * Kropki z wąsami 95% (wielkość kropki ~ pierwiastek z liczby aktywnych graczy), pomarańczowa krzywa z linią efektu trwałego,
 * `accent` — prawda, pasy tygodni i (krok 5) okno pomiaru grupy wstrzymanej z osią czasu pod wykresem.
 * Układ: kroki i piaskownica (684 × 631) dostają wysoki wykres BIG, pułapki i zadania (niższa scena) — SMALL.
 */
import { fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { type Analysis, type DayPoint, type Fit, curveAt, shown } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };

export interface Chart { x0: number; x1: number; y0: number; y1: number; xMax: number; xStep: number; yMin: number; yMax: number; yStep: number }
export const BIG: Chart = { x0: -6.8, x1: 9.7, y0: -6.4, y1: 4.8, xMax: 35, xStep: 7, yMin: -1, yMax: 7, yStep: 1 };
export const SMALL: Chart = { ...BIG, y0: -4.6, y1: 4.2 };
export const HOLD: Chart = { ...BIG, y0: -2.2, xMax: 90, xStep: 10 };

const dMin = (c: Chart): number => -c.xMax * 0.04;
export const xOf = (c: Chart, d: number): number => c.x0 + ((d - dMin(c)) / (c.xMax - dMin(c))) * (c.x1 - c.x0);
export const yOf = (c: Chart, v: number): number => c.y0 + ((Math.min(Math.max(v, c.yMin), c.yMax) - c.yMin) / (c.yMax - c.yMin)) * (c.y1 - c.y0);
const P = (x: number, y: number, z = 0.1): Vec3 => [x, y, z];

/** Jeden punkt wykresu: dzień, wartość i końce wąsów. */
export interface DotRow { d: number; y: number; lo: number; hi: number; n: number; g?: number }
export function dotRows(pts: readonly DayPoint[], from: number, to: number): DotRow[] {
  const out: DotRow[] = [];
  for (let d = from; d <= to && d < pts.length; d++) if (Number.isFinite(pts[d].effect)) out.push({ d, y: pts[d].effect, lo: pts[d].lower, hi: pts[d].upper, n: pts[d].n });
  return out;
}
export const maxPlayers = (pts: readonly DayPoint[]): number => pts.reduce((m, p) => Math.max(m, p.n), 1);

export function axisActors(c: Chart, xTitle: string, yTitle = 'różnica B − A [min dziennie]'): ActorSpec[] {
  const xs: AxisTick[] = [], ys: AxisTick[] = [];
  for (let d = 0; d <= c.xMax; d += c.xStep) xs.push({ t: (d - dMin(c)) / (c.xMax - dMin(c)), label: fmtInt(d) });
  for (let v = c.yMin; v <= c.yMax + 1e-9; v += c.yStep) ys.push({ t: (v - c.yMin) / (c.yMax - c.yMin), label: fmtInt(v) });
  return [
    { kind: 'axis', id: 'os-x', from: P(c.x0, c.y0, 0), to: P(c.x1, c.y0, 0), ticks: xs, tickDir: [0, -1, 0], title: xTitle },
    { kind: 'axis', id: 'os-y', from: P(c.x0, c.y0, 0), to: P(c.x0, c.y1, 0), ticks: ys, tickDir: [-1, 0, 0], title: yTitle, grid: { dir: [1, 0, 0], length: c.x1 - c.x0 } },
    { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [P(c.x0, yOf(c, 0), 0.02), P(c.x1, yOf(c, 0), 0.02)], color: 'ink', width: 1.5, opacity: 0.5 }] },
  ];
}

/** Kropki (blocks) i wąsy (lines) jednej serii. `grow` 0…1 — jak duże są kropki i wąsy (animacja kroku 2). */
export function dotActors(c: Chart, rows: readonly DotRow[], o: { nMax: number; color: Color; kind: 'expo' | 'cal'; id: string; whiskers: boolean; grow?: number; opacity?: number }): ActorSpec[] {
  const g = o.grow ?? 1, pre = o.id;
  const items: BlockItem[] = rows.map((r) => ({
    key: `${pre}${r.d}`, pos: P(xOf(c, r.d), yOf(c, r.y), o.kind === 'expo' ? 0.2 : 0.15), size: Math.max(0.001, (o.kind === 'expo' ? Math.max(0.16, 0.62 * Math.sqrt(r.n / o.nMax)) : 0.24) * g * (r.g ?? 1)),
    color: o.color, opacity: o.opacity, tags: [o.kind === 'expo' ? 'dzien' : 'kalendarz'],
    info: `${o.kind === 'expo' ? 'dzień od pierwszego kontaktu' : 'dzień kalendarza'} ${r.d}: ${fmtFixed(r.y, 2)} min, ${fmtInt(r.n)} aktywnych graczy`,
  }));
  const out: ActorSpec[] = [{ kind: 'blocks', id: o.id === 'e' ? 'kropki' : 'kalendarz', shape: 'sphere', items }];
  if (o.whiskers) {
    const series: LineSeries[] = rows.filter((r) => Number.isFinite(r.lo) && Number.isFinite(r.hi)).map((r) => ({
      key: `${pre}${r.d}`, points: [P(xOf(c, r.d), yOf(c, r.y + (r.lo - r.y) * g * (r.g ?? 1)), 0.15), P(xOf(c, r.d), yOf(c, r.y + (r.hi - r.y) * g * (r.g ?? 1)), 0.15)], color: o.color, width: 1.6, opacity: (o.opacity ?? 1) * 0.65,
    }));
    out.push({ kind: 'lines', id: o.id === 'e' ? 'wasy' : 'wasy-kal', series });
  }
  return out;
}

const curvePoints = (c: Chart, f: Fit, from: number, to: number, k = 40): Vec3[] => Array.from({ length: k }, (_, i) => { const d = from + ((to - from) * i) / (k - 1); return P(xOf(c, d), yOf(c, curveAt(f, d)), 0.12); });
/** Krzywa dopasowana (ciągła w zakresie danych, przerywana dalej) i pozioma linia efektu trwałego. */
export function curveActors(c: Chart, f: Fit): ActorSpec[] {
  const left = Math.max(0, f.days - 1);
  return [
    { kind: 'lines', id: 'krzywa', series: [
      { key: 'dane', points: curvePoints(c, f, 0, left), color: 'orange', width: 3.5, tags: ['krzywa'] },
      { key: 'poza', points: curvePoints(c, f, left, c.xMax), color: 'orange', width: 3, dashed: true, opacity: 0.9, tags: ['krzywa'] }] },
    { kind: 'lines', id: 'trwaly', series: [{ key: 't', points: [P(xOf(c, 0), yOf(c, f.longRun), 0.1), P(xOf(c, c.xMax), yOf(c, f.longRun), 0.1)], color: 'orange', width: 2, dashed: true, tags: ['trwaly'] }] },
    { kind: 'labels', id: 'podpis-trwaly', items: [{ key: 't', pos: P(c.x1, Math.max(yOf(c, f.longRun) + 0.45, c.y0 + 1.3), 0.3), text: `efekt trwały: ${fmtFixed(f.longRun, 2)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['trwaly'] }] },
  ];
}
export const truthActor = (c: Chart, truth: readonly number[]): ActorSpec => ({
  kind: 'lines', id: 'prawda', series: [{ key: 'p', points: truth.map((v, d) => P(xOf(c, d), yOf(c, v), 0.08)), color: 'accent', width: 2.5, tags: ['prawda'] }],
});

export interface Week { range: readonly [number, number]; value: number; label: string; tag: string; lift?: number }
export function weekActors(c: Chart, weeks: readonly Week[], opacity = 1): ActorSpec[] {
  return [
    { kind: 'lines', id: 'tygodnie', series: weeks.map((w) => ({ key: w.tag, points: [P(xOf(c, w.range[0] - 0.4), yOf(c, w.value), 0.3), P(xOf(c, w.range[1] + 0.4), yOf(c, w.value), 0.3)], color: 'orange' as Color, width: 5, opacity, tags: [w.tag] })) },
    { kind: 'labels', id: 'podpisy-tygodni', items: weeks.map((w): LabelItem => ({ key: w.tag, pos: P(xOf(c, (w.range[0] + w.range[1]) / 2 + (w.range[0] === 0 ? 4.4 : 0)), yOf(c, w.value + (w.lift ?? 0)), 0.3), text: w.label, style: 'value', color: 'orange', anchor: w.range[0] === 0 ? 'left' : 'center', tags: [w.tag], opacity })) },
  ];
}

export interface LegendEntry { text: string; color: Color; opacity?: number }
/** Legenda w pasie pod zerem: wpisy jeden za drugim od lewej, wąskie (≈ 30 px na jednostkę sceny). */
export function legendActor(c: Chart, entries: readonly LegendEntry[]): ActorSpec {
  let x = c.x0 + 0.3;
  const items: LabelItem[] = entries.map((e, i) => {
    const it: LabelItem = { key: `l${i}`, pos: P(x, c.y0 + 0.65, 0.3), text: e.text, style: 'muted', color: e.color, anchor: 'left', opacity: e.opacity, keepLit: true };
    x += (e.text.length * 6.6 + 24) / 30.4;
    return it;
  });
  return { kind: 'labels', id: 'legenda', items };
}

export interface TableRow { header: string; value: string; truth?: string; tag: string }
export function tableOverlay(rows: readonly TableRow[], withTruth: boolean, title = 'tydzień po tygodniu'): OverlaySpec {
  return {
    kind: 'table', id: 'podsumowanie', title, columns: withTruth ? ['w tym losowaniu', 'prawda'] : ['w tym losowaniu'],
    rows: rows.map((r) => ({ header: r.header, cells: [{ text: r.value, tag: r.tag, strong: true }, ...(withTruth ? [{ text: r.truth ?? '—' }] : [])] })),
  };
}

export interface PlotOpts {
  chart?: Chart; xTitle: string; analysis: Analysis; caption: string; overlays?: OverlaySpec[];
  expo?: { to: number; whiskers?: boolean; rows?: DotRow[]; grow?: number };
  cal?: { to: number; rows?: DotRow[]; opacity?: number; whiskers?: boolean } | null;
  fit?: Fit | null; truth?: boolean; weeks?: readonly Week[]; weekOpacity?: number; legend?: readonly LegendEntry[]; extra?: ActorSpec[];
  expoColor?: Color;
}
/** Główna scena lekcji; ta sama funkcja rysuje kroki, piaskownicę, pułapki i zadania. */
export function plotScene(o: PlotOpts): SceneSpec {
  const c = o.chart ?? BIG, a = o.analysis, nMax = maxPlayers(a.exposure);
  const actors: ActorSpec[] = [...axisActors(c, o.xTitle)];
  if (o.truth) actors.push(truthActor(c, a.truth));
  if (o.cal) actors.push(...dotActors(c, o.cal.rows ?? dotRows(a.calendar, 0, o.cal.to), { nMax, color: 'neutral', kind: 'cal', id: 'k', whiskers: o.cal.whiskers ?? false, opacity: o.cal.opacity }));
  if (o.expo) actors.push(...dotActors(c, o.expo.rows ?? dotRows(a.exposure, 0, o.expo.to), { nMax, color: o.expoColor ?? 'blue', kind: 'expo', id: 'e', whiskers: o.expo.whiskers ?? true, grow: o.expo.grow }));
  if (o.fit) actors.push(...curveActors(c, o.fit));
  if (o.weeks && o.weeks.length > 0) actors.push(...weekActors(c, o.weeks, o.weekOpacity));
  if (o.legend && o.legend.length > 0) actors.push(legendActor(c, o.legend));
  if (o.extra) actors.push(...o.extra);
  return { camera: CAM, actors, overlays: o.overlays, caption: o.caption };
}

/** Krok 5: wykres do dnia 90 z oknem pomiaru grupy wstrzymanej i osią czasu obu grup pod nim. */
export function holdActors(a: Analysis, deployedText: string, holdText: string): ActorSpec[] {
  const c = HOLD, h = a.hold, xa = xOf(c, 60), xb = xOf(c, 90), xm = (xa + xb) / 2;
  const rowY = [-5.7, -7.0], rows: Array<[string, Color, string]> = [[deployedText, 'orangeSoft', 'wdrozeni'], [holdText, 'blueSoft', 'wstrzymani']];
  const out: ActorSpec[] = [
    { kind: 'plane', id: 'okno', center: P(xm, (c.y0 + c.y1) / 2, -0.05), size: [xb - xa, c.y1 - c.y0], normal: 'z', color: 'blueSoft', opacity: 0.3 },
    ...rows.map(([, color, key], i): ActorSpec => ({ kind: 'plane', id: `pas-${key}`, center: P((xOf(c, 0) + xb) / 2, rowY[i], -0.05), size: [xb - xOf(c, 0), 0.95], normal: 'z', color, opacity: 0.85, outline: true })),
    { kind: 'plane', id: 'okno-czas', center: P(xm, (rowY[0] + rowY[1]) / 2, 0), size: [xb - xa, rowY[0] - rowY[1] + 1.15], normal: 'z', color: 'highlight', opacity: 0.22, outline: true },
    { kind: 'labels', id: 'podpisy-pasow', items: rows.map(([text], i): LabelItem => ({ key: `r${i}`, pos: P(xOf(c, 2), rowY[i], 0.3), text, style: 'normal', anchor: 'left', keepLit: true })) },
  ];
  if (Number.isFinite(h.effect)) {
    out.push(
      { kind: 'lines', id: 'wstrzymana', series: [
        { key: 'srednia', points: [P(xa, yOf(c, h.effect), 0.3), P(xb, yOf(c, h.effect), 0.3)], color: 'blue', width: 5, tags: ['wstrzymana'] },
        { key: 'wasy', points: [P(xm, yOf(c, h.lower), 0.3), P(xm, yOf(c, h.upper), 0.3)], color: 'blue', width: 3, tags: ['wstrzymana'] }] },
      { kind: 'labels', id: 'podpis-wstrzymana', items: [{ key: 'w', pos: P(xm, yOf(c, h.upper) + 0.2, 0.3), text: `pomiar: ${fmtFixed(h.effect, 2)}`, style: 'value', color: 'blue', anchor: 'bottom', tags: ['wstrzymana'] }] });
  }
  return out;
}

// ───────────────────────────── pomocniki tekstów ─────────────────────────────
export const m2 = (x: number): string => fmtFixed(x, 2);
export const rangeText = (r: readonly [number, number]): string => `${r[0]}–${r[1]}`;
export const daysOf = (n: number): string => `${fmtNum(n, 1)} ${plural(n, 'dzień', 'dni', 'dni', 'dnia')}`;
export const intervalText = (lo: number, hi: number): string => (Number.isFinite(lo) && Number.isFinite(hi) ? `od ${m2(lo)} do ${m2(hi)}` : 'bez przedziału (za mało danych)');
/** Szerokość przedziału policzona z POKAZANYCH końców (dwa miejsca). */
export const widthShown = (lo: number, hi: number): number => shown(shown(hi) - shown(lo));

export const XT = 'dzień od pierwszego kontaktu ze zmianą';
export const L_EXPO: LegendEntry = { text: 'niebieskie: dzień ekspozycji', color: 'blue' };
export const L_CAL: LegendEntry = { text: 'szare: dzień kalendarza testu', color: 'neutral' };
export const L_FIT: LegendEntry = { text: 'pomarańczowa: dopasowana krzywa', color: 'orange' };
export const L_TRUTH: LegendEntry = { text: 'prawda', color: 'accent' };
