/**
 * Lekcja 9.6 — budowa obrazu (scena płaska, kamera ortograficzna).
 * Wykres punktowy: obiekty (setki) × czas klatki; słaby sprzęt `orange`, średni `neutral`, mocny `blue`.
 * Proste grup grube, w kolorach grup; klamra `accent` = różnica przesunięć (krok 3) albo różnica nachyleń (krok 4).
 * Kroki 1–2 i pułapka 1: zamiast osi x kolumny kategorii (sesje jako kulki, średnie jako kreski `ink`).
 * Tabele-nakładki: wiersze danych w kodowaniu 0/1 (lewy róg) i tabela współczynników (prawy róg).
 */
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec } from '../../engine/types';
import { MID, OBJ_MAX, OBJ_MIN, objects, type Data, type TruthLine } from './model';

export const f1 = (x: number): string => fmtFixed(x, 1);
export const f2 = (x: number): string => fmtFixed(x, 2);
export const s2 = (x: number): string => fmtSigned(x, 2);

// ───────────── układ ─────────────

/** Kamera kroków i piaskownicy (obszar 684 × 631 px, ok. 45 px na jednostkę). */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 15.2 };
/** Kamera pułapek (667 × 450) i zadań (624 × 470). */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 14.8 };

export interface Layout { cam: CameraSpec; bot: number; top: number }
/** Kroki: nad wykresem miejsce na dwie tabele (ok. 190 px od góry). */
export const L_STEPS: Layout = { cam: CAM, bot: -5.4, top: 1.8 };
/** Piaskownica: tabela współczynników ma do 6 wierszy. */
export const L_SAND: Layout = { cam: CAM, bot: -5.4, top: 1.2 };
/** Pułapki i zadania: bez tabel. */
export const L_SMALL: Layout = { cam: CAM_SMALL, bot: -3.4, top: 3.6 };

export const AX = -5.3, X_END = 7.2, X_MAX = 9.5;
export const xOf = (setki: number): number => AX + (setki / X_MAX) * (X_END - AX);

export interface Plot { lo: number; hi: number; layout: Layout }
export const yOf = (p: Plot, ms: number): number => p.layout.bot + ((ms - p.lo) / (p.hi - p.lo)) * (p.layout.top - p.layout.bot);
export const plot = (lo: number, hi: number, layout: Layout): Plot => ({ lo, hi, layout });

export const HW_COLOR: Color[] = ['orange', 'neutral', 'blue'];
export const HW_TAG = ['slaby', 'sredni', 'mocny'] as const;
const HW_LABEL = ['słaby', 'średni', 'mocny'];

/** Zakres osi czasu obejmujący dane i podane wartości, zaokrąglony do całości (co najmniej 6 ms szerokości). */
export function domainOf(values: readonly number[], extra: readonly number[] = []): [number, number] {
  const all = [...values, ...extra];
  let lo = Math.floor(Math.min(...all) - 0.5), hi = Math.ceil(Math.max(...all) + 0.5);
  if (hi - lo < 6) { const c = (hi + lo) / 2; lo = Math.floor(c - 3); hi = lo + 6; }
  return [lo, hi];
}

// ───────────── osie ─────────────

function yAxis(p: Plot): ActorSpec {
  return { kind: 'axis', id: 'os-y', from: [AX, p.layout.bot, 0], to: [AX, p.layout.top, 0], ticks: axisTicks([p.lo, p.hi], 5, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' };
}

/** Oś obiektów 0…9 setek; po wyśrodkowaniu podpisy to „obiekty − 5” (zero przy 500 obiektach). */
function xAxis(p: Plot, centered: boolean): ActorSpec {
  const ticks = Array.from({ length: 10 }, (_, v) => ({ t: v / X_MAX, label: fmtInt(centered ? v - MID : v) }));
  return { kind: 'axis', id: 'os-x', from: [AX, p.layout.bot, 0], to: [X_END, p.layout.bot, 0], ticks, title: centered ? 'obiekty − 5 [setki]' : 'obiekty w kadrze [setki]' };
}

// ───────────── elementy wykresu ─────────────

export function pointsActor(d: Data, p: Plot, opacity = 0.75): ActorSpec {
  return { kind: 'blocks', id: 'punkty', shape: 'sphere', items: d.obj.map((o, i) => ({
    key: `s${i}`, pos: [xOf(o), yOf(p, d.ms[i]), 0], size: 0.2, color: HW_COLOR[d.hw[i]], opacity,
    tags: [HW_TAG[d.hw[i]], ...(i < 4 ? [`sesja-${i + 1}`] : [])],
    info: `sesja ${i + 1}: ${fmtInt(objects(o))} obiektów, ${f1(d.ms[i])} ms, sprzęt ${HW_LABEL[d.hw[i]]}`,
  })) };
}

const at = (p: Plot, setki: number, line: TruthLine): [number, number, number] => [xOf(setki), yOf(p, line.intercept + line.slope * setki), 0.3];

export interface DrawnLine { h: number; line: TruthLine; opacity?: number; dashed?: boolean; color?: Color; width?: number; from?: number; to?: number; key?: string; tags?: string[] }
export function linesActor(p: Plot, lines: readonly DrawnLine[], id = 'proste'): ActorSpec {
  return { kind: 'lines', id, series: lines.map((l) => ({
    key: l.key ?? `p${l.h}`, points: [at(p, l.from ?? OBJ_MIN, l.line), at(p, l.to ?? OBJ_MAX, l.line)], color: l.color ?? HW_COLOR[l.h],
    width: l.width ?? 4, opacity: l.opacity ?? 1, dashed: l.dashed, tags: l.tags ?? [HW_TAG[l.h]],
  })) };
}

/** Klamra pionowa przy `setki` obiektów od `lo` do `hi` ms; kreski końców sięgają w lewo, ku prostym. */
export function bracketSeries(key: string, p: Plot, setki: number, lo: number, hi: number, opacity = 1, tags: string[] = []): LineSeries[] {
  const x = xOf(setki), a = yOf(p, lo), b = yOf(p, hi);
  const mk = (k: string, pts: Array<[number, number, number]>): LineSeries => ({ key: `${key}-${k}`, points: pts, color: 'accent', width: 3, opacity, tags });
  return [mk('v', [[x, a, 0.4], [x, b, 0.4]]), mk('lo', [[x - 0.18, a, 0.4], [x, a, 0.4]]), mk('hi', [[x - 0.18, b, 0.4], [x, b, 0.4]])];
}

export interface Gap { setki: number; lo: number; hi: number; text: string; opacity?: number; tag?: string; note?: string }
/** Klamry różnic (aktor `klamry`) i ich podpisy (aktor `podpisy-klamer`). */
export function gapActors(p: Plot, gaps: readonly Gap[]): ActorSpec[] {
  return [
    { kind: 'lines', id: 'klamry', series: gaps.flatMap((g, i) => bracketSeries(`k${i}`, p, g.setki, g.lo, g.hi, g.opacity ?? 1, g.tag ? [g.tag] : [])) },
    { kind: 'labels', id: 'podpisy-klamer', items: gaps.map((g, i) => ({
      key: `k${i}`, pos: [xOf(g.setki) + 0.15, yOf(p, (g.lo + g.hi) / 2), 0.4], text: g.text, style: 'value', color: 'ink', anchor: 'left', opacity: g.opacity ?? 1, tags: g.tag ? [g.tag] : [],
    })) },
  ];
}

export interface Stairs { weak: TruthLine; strong: TruthLine; opacity: number }
const SA = 5.5, SB = 6.5;
/** Schodki nachylenia: bieg o 100 obiektów i wzrost; wzrost słabego rozbity na część mocnego i różnicę (klamra). */
export function stairsActors(p: Plot, s: Stairs): ActorSpec[] {
  const y = (l: TruthLine, x: number): number => l.intercept + l.slope * x, xb = xOf(SB);
  const run = (k: string, l: TruthLine): LineSeries => ({ key: k, points: [[xOf(SA), yOf(p, y(l, SA)), 0.35], [xb, yOf(p, y(l, SA)), 0.35]], color: 'ink', width: 2, opacity: s.opacity, tags: ['wsp-obiekty'] });
  const rise = (k: string, x: number, from: number, to: number, color: Color, tags: string[]): LineSeries => ({ key: k, points: [[x, yOf(p, from), 0.35], [x, yOf(p, to), 0.35]], color, width: 5, opacity: s.opacity, tags });
  const wa = y(s.weak, SA), wb = y(s.weak, SB), sa = y(s.strong, SA), sb = y(s.strong, SB), part = Math.min(s.strong.slope, wb - wa);
  const series: LineSeries[] = [
    run('bieg-s', s.strong), run('bieg-w', s.weak),
    rise('wzrost-s', xb, sa, sb, 'blue', ['mocny', 'wsp-obiekty']),
    rise('wzrost-w1', xb, wa, wa + part, 'blue', ['mocny', 'wsp-obiekty']),
    rise('wzrost-w2', xb, wa + part, wb, 'orange', ['slaby', 'wsp-inter']),
    ...bracketSeries('roznica', p, SB + 0.3, wa + part, wb, s.opacity, ['wsp-inter']),
  ];
  const mk = (key: string, x: number, mid: number, text: string, color: Color, tags: string[]): LabelItem => ({ key, pos: [x, yOf(p, mid), 0.4], text, style: 'value', color, anchor: 'left', opacity: s.opacity, tags });
  return [
    { kind: 'lines', id: 'schodki', series },
    { kind: 'labels', id: 'podpisy-schodkow', items: [
      mk('s', xb + 0.15, (sa + sb) / 2, s2(s.strong.slope), 'blue', ['mocny', 'wsp-obiekty']),
      mk('r', xOf(SB + 0.3) + 0.15, (wa + part + wb) / 2, `${s2(wb - wa - part)} interakcja`, 'ink', ['wsp-inter']),
    ] },
  ];
}

/** Podpisy grup przy prawych końcach prostych (nad wykresem ich nazwy, w kroku 6 z nachyleniem). */
export function endLabels(p: Plot, lines: readonly DrawnLine[], text: (h: number) => string): ActorSpec {
  return { kind: 'labels', id: 'podpisy-grup', items: lines.map((l) => ({
    key: `g${l.h}`, pos: [xOf(OBJ_MAX) + 0.15, yOf(p, l.line.intercept + l.line.slope * OBJ_MAX), 0.4] as [number, number, number],
    text: text(l.h), style: 'normal' as const, color: HW_COLOR[l.h], anchor: 'left' as const, opacity: l.opacity ?? 1, tags: [HW_TAG[l.h]],
  })) };
}

export interface ChartOpts {
  d?: Data; p: Plot; centered?: boolean; lines?: DrawnLine[]; ext?: DrawnLine[]; gaps?: Gap[]; stairs?: Stairs;
  names?: (h: number) => string; noData?: { text: string; opacity?: number } | null;
  overlays?: OverlaySpec[]; caption?: string; pointOpacity?: number;
}
export function chartScene(o: ChartOpts): SceneSpec {
  const { p } = o, actors: ActorSpec[] = [xAxis(p, !!o.centered), yAxis(p)];
  if (o.d) actors.push(pointsActor(o.d, p, o.pointOpacity));
  if (o.ext?.length) actors.push(linesActor(p, o.ext, 'proste-poza-danymi'));
  if (o.lines?.length) actors.push(linesActor(p, o.lines));
  if (o.gaps?.length) actors.push(...gapActors(p, o.gaps));
  if (o.stairs) actors.push(...stairsActors(p, o.stairs));
  if (o.lines?.length && o.names) actors.push(endLabels(p, o.lines.filter((l) => !l.dashed), o.names));
  if (o.noData) {
    const low = Math.min(...(o.ext ?? o.lines ?? []).map((l) => l.line.intercept));
    actors.push({ kind: 'labels', id: 'brak-danych', items: [{ key: 'nd', pos: [xOf(0.15), yOf(p, Math.max(p.lo + 0.8, low - 2.2)), 0.4], text: o.noData.text, style: 'muted', anchor: 'left', opacity: o.noData.opacity ?? 1 }] });
  }
  return { camera: p.layout.cam, actors, overlays: o.overlays, caption: o.caption };
}

// ───────────── sceny kolumn kategorii (kroki 1–2, pułapka 1) ─────────────

export interface Col { label: string; sub?: string; color: Color; tag: string; values: number[]; mean: number }
export interface ColsOpts {
  p: Plot; means?: boolean; marks?: number[]; markLine?: boolean; overlays?: OverlaySpec[]; caption?: string;
  modelLine?: { from: number; to: number; tags?: string[] } | null; meanLabels?: boolean; lineLabels?: string[];
  /** Dodatkowe tagi kulki `vi` w kolumnie `ci` (np. powiązanie z wierszem tabeli). */
  extraTags?: (ci: number, vi: number) => string[];
}
/** Środki kolumn: dwie kolumny rozstawione szerzej niż trzy. */
export const colCenter = (i: number, n: number): number => AX + (X_END - AX) / 2 + (i - (n - 1) / 2) * (n === 2 ? 6 : 3.9);
const JITTER = [-0.9, -0.3, 0.3, 0.9];

export function columnsScene(cols: readonly Col[], o: ColsOpts): SceneSpec {
  const { p } = o, n = cols.length, bot = p.layout.bot;
  const dots = cols.flatMap((c, ci) => c.values.map((v, i) => ({
    key: `k${ci}-${i}`, pos: [colCenter(ci, n) + JITTER[i % 4] + (i >= 4 ? 0.15 : 0), yOf(p, v), 0] as [number, number, number], size: 0.34, color: c.color, opacity: 0.85, tags: [c.tag, ...(o.extraTags?.(ci, i) ?? [])],
    info: `${c.label}: ${f1(v)} ms`,
  })));
  const actors: ActorSpec[] = [
    yAxis(p),
    { kind: 'axis', id: 'os-x', from: [AX, bot, 0], to: [X_END, bot, 0], ticks: [] },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: dots },
  ];
  if (o.means !== false) {
    actors.push({ kind: 'lines', id: 'srednie', series: cols.map((c, ci) => ({ key: `m${ci}`, points: [[colCenter(ci, n) - 1.3, yOf(p, c.mean), 0.2], [colCenter(ci, n) + 1.3, yOf(p, c.mean), 0.2]] as Array<[number, number, number]>, color: 'ink' as const, width: 3, tags: [c.tag, `srednia-${ci}`] })) });
    if (o.meanLabels !== false) actors.push({ kind: 'labels', id: 'podpisy-srednich', items: cols.map((c, ci) => ({
      key: `m${ci}`, pos: [colCenter(ci, n) + 1.4, yOf(p, c.mean), 0.4] as [number, number, number], text: f1(c.mean), style: 'value' as const, color: 'ink' as const, anchor: 'left' as const, tags: [c.tag, `srednia-${ci}`],
    })) });
  }
  if (o.modelLine) actors.push({ kind: 'lines', id: 'model', series: [{ key: 'm', points: [[colCenter(0, n), yOf(p, o.modelLine.from), 0.3], [colCenter(n - 1, n), yOf(p, o.modelLine.to), 0.3]], color: 'orange', width: 4, tags: o.modelLine.tags ?? ['wsp-build'] }] });
  if (o.marks) {
    actors.push({ kind: 'blocks', id: 'przewidywania', shape: 'box', items: o.marks.map((v, ci) => ({ key: `pw${ci}`, pos: [colCenter(ci, n), yOf(p, v), 0.3] as [number, number, number], size: [0.5, 0.16, 0.16] as [number, number, number], color: 'orange' as const, tags: ['przewidywanie'] })) });
    if (o.markLine) actors.push({ kind: 'lines', id: 'model', series: [{ key: 'm', points: o.marks.map((v, ci) => [colCenter(ci, n), yOf(p, v), 0.25] as [number, number, number]), color: 'orange', width: 3, tags: ['przewidywanie'] }] });
  }
  actors.push({ kind: 'labels', id: 'podpisy-kolumn', items: cols.flatMap((c, ci) => [
    { key: `c${ci}`, pos: [colCenter(ci, n), bot - 0.5, 0] as [number, number, number], text: c.label, style: 'normal' as const, color: 'ink' as const, tags: [c.tag] },
    ...(c.sub ? [{ key: `u${ci}`, pos: [colCenter(ci, n), bot - 1.0, 0] as [number, number, number], text: c.sub, style: 'muted' as const, tags: [c.tag] }] : []),
  ]) });
  if (o.lineLabels) actors.push({ kind: 'labels', id: 'podpisy-przewidywan', items: o.lineLabels.map((t, ci) => ({ key: `l${ci}`, pos: [colCenter(ci, n), o.marks ? yOf(p, o.marks[ci]) + 0.45 : 0, 0.4] as [number, number, number], text: t, style: 'value' as const, color: 'orange' as const, tags: ['przewidywanie'] })) });
  return { camera: p.layout.cam, actors, overlays: o.overlays, caption: o.caption };
}

// ───────────── tabele-nakładki ─────────────

/** Wiersze danych w kodowaniu 0/1: `rows[i]` = komórki wiersza (tekst), nagłówek „sesja i”, tag `sesja-i`. */
export function dataTable(columns: string[], rows: string[][], title = 'Pierwsze 4 sesje'): OverlaySpec {
  return { kind: 'table', id: 'dane', title, columns, placement: 'corner-left',
    rows: rows.map((cells, i) => ({ header: `sesja ${i + 1}`, cells: cells.map((text) => ({ text, tag: `sesja-${i + 1}` })) })) };
}

export interface CoefRow { name: string; cells: string[]; tag?: string; strong?: boolean }
export function coefTable(columns: string[], rows: readonly CoefRow[], title = 'Model'): OverlaySpec {
  return { kind: 'table', id: 'wspolczynniki', title, columns, placement: 'corner',
    rows: rows.map((r) => ({ header: r.name, cells: r.cells.map((text) => ({ text, tag: r.tag, strong: r.strong })) })) };
}
