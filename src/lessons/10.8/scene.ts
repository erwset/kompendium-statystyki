// Lekcja 10.8 — sceny: kalendarz-oś ze słupkami dni (nadbudowa = dane jeszcze nie w bazie), okna porównania,
// tablica błędów w rogu; wstawka „doba lokalna a doba UTC” (profil dobowy przecięty granicą doby UTC).
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { HOUR_RATE, START_WD, UTC_CUT, WD, WD_LONG, ZONE, wdOf, type DayRange } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 18.5, viewWidth: 20 };
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 13.5, viewWidth: 20 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 20 };
const LAYOUT = { steps: { yb: -4.4, yh: 6, cam: CAM }, flat: { yb: -2.4, yh: 4.8, cam: CAM_FLAT } };
const XL = -6.9, XR = 9.4, Z = 0.1;

/** Sesje na dobę — jedno miejsce po przecinku w całej lekcji; zmiana w procentach — jedno miejsce, ze znakiem. */
export const fmtS = (v: number): string => fmtFixed(v, 1);
export const fmtCh = (q: number): string => (Number.isFinite(q) ? `${fmtSigned(100 * q, 1)}%` : '—');
export const fmtHourOf = (R: number, startWd: number = START_WD): string => `${WD[wdOf(Math.floor(R / 24), startWd)]} ${fmtInt(R % 24)}:00`;

export interface DayBar { happened: number; inBase: number }
export interface WindowMark { range: DayRange; label: string }
export interface CalendarOpts {
  bars: readonly DayBar[];
  /** Pierwszy pokazany dzień (numer na osi modelu) i dzień tygodnia dnia 0 modelu. */
  first?: number;
  startWd: number;
  buildDay: number;
  buildLabel: string;
  /** Chwila odczytu w godzinach od dnia 0 (null — bez kreski „teraz”). */
  now: number | null;
  before?: WindowMark | null;
  after?: WindowMark | null;
  result?: string | null;
  holidayDay?: number | null;
  yMax?: number;
  flat?: boolean;
  table?: OverlaySpec | null;
  caption: string;
}

export function calendarScene(o: CalendarOpts): SceneSpec {
  const L = o.flat ? LAYOUT.flat : LAYOUT.steps, n = o.bars.length, first = o.first ?? 0;
  const dx = (XR - XL - 1.2) / (n - 1), bw = 0.7 * dx, yMax = o.yMax ?? 4000;
  const xOf = (d: number): number => XL + 0.6 + (d - first) * dx;
  const yOf = (v: number): number => L.yb + (Math.min(v, yMax) / yMax) * L.yh;
  const top = L.yb + L.yh;
  const solid: BlockItem[] = [], soft: BlockItem[] = [], outlines: LineSeries[] = [];
  o.bars.forEach((b, i) => {
    const d = first + i, after = d >= o.buildDay, wd = wdOf(d, o.startWd);
    const color: Color = after ? 'orange' : 'blue', tag = after ? 'po' : 'przed';
    const h0 = Math.max(0.001, yOf(b.inBase) - L.yb), h1 = Math.max(0.001, yOf(b.happened) - yOf(b.inBase));
    const info = b.happened <= 0 ? `${WD_LONG[wd]}: jeszcze bez danych` : `${WD_LONG[wd]} (to losowanie): w bazie ${fmtInt(b.inBase)} z ${fmtInt(b.happened)} sesji`;
    solid.push({ key: `d${d}`, pos: [xOf(d), L.yb + h0 / 2, Z], size: [bw, h0, 0.2], color, tags: [tag], info });
    soft.push({ key: `n${d}`, pos: [xOf(d), L.yb + h0 + h1 / 2, Z], size: [bw, h1, 0.2], color: after ? 'orangeSoft' : 'blueSoft', opacity: 0.55, tags: ['spoznione'], info });
    const x0 = xOf(d) - bw / 2, x1 = xOf(d) + bw / 2, y0 = L.yb + h0, y1 = y0 + h1;
    outlines.push({ key: `k${d}`, points: [[x0, y0, Z + 0.11], [x0, y1, Z + 0.11], [x1, y1, Z + 0.11], [x1, y0, Z + 0.11]], color: after ? 'orange' : 'blue', width: 1, dashed: true, opacity: h1 > 0.02 ? 0.9 : 0, tags: ['spoznione'] });
  });
  const ticks = o.bars.map((_, i) => ({ t: (xOf(first + i) - XL) / (XR - XL), label: WD[wdOf(first + i, o.startWd)] }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-dni', from: [XL, L.yb, 0], to: [XR, L.yb, 0], ticks },
    { kind: 'axis', id: 'os-sesje', from: [XL, L.yb, 0], to: [XL, top, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'sesje na dobę' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: solid },
    { kind: 'blocks', id: 'nadbudowa', shape: 'box', items: soft },
    { kind: 'lines', id: 'kontury', series: outlines },
  ];
  const xb = xOf(o.buildDay) - dx / 2, labels: LabelItem[] = [];
  const marks: LineSeries[] = [];
  if (o.buildLabel) {
    marks.push({ key: 'build', points: [[xb, L.yb, Z], [xb, top + 0.4, Z]], color: 'ink', width: 2, tags: ['build'] });
    labels.push({ key: 'build', pos: [xb - 0.1, top + 0.75, Z], text: o.buildLabel, style: 'muted', anchor: 'right', tags: ['build'] });
  }
  if (o.now !== null) {
    const xn = XL + 0.6 + (o.now / 24 - first - 0.5) * dx;
    marks.push({ key: 'teraz', points: [[xn, L.yb, Z], [xn, top + 0.4, Z]], color: 'muted', width: 2, dashed: true, tags: ['teraz'] });
    const flip = xn > XR - 3.4;   // przy prawej krawędzi podpis po lewej stronie kreski
    labels.push({ key: 'teraz', pos: [flip ? xn - 0.1 : xn + 0.1, top + 0.75, Z], text: `teraz: ${fmtHourOf(o.now, o.startWd)}`, style: 'muted', anchor: flip ? 'right' : 'left', tags: ['teraz'] });
  }
  if (marks.length) actors.push({ kind: 'lines', id: 'kreski', series: marks });
  if (o.holidayDay != null && o.holidayDay >= first && o.holidayDay < first + n) {
    labels.push({ key: 'swieto', pos: [xOf(o.holidayDay), top + 0.1, Z], text: 'dzień wolny', style: 'muted', color: 'orange', tags: ['swieto'] });
  }
  const yw = L.yb - 1.5;
  const win = (id: string, w: WindowMark | null | undefined, color: Color, tag: string): void => {
    if (!w) return;
    const a = Math.max(w.range[0], first), b = Math.min(w.range[1], first + n);
    if (b <= a) return;
    const x0 = xOf(a) - dx / 2, x1 = xOf(b - 1) + dx / 2, cx = (x0 + x1) / 2;
    actors.push({ kind: 'plane', id, center: [cx, yw, -0.1], size: [x1 - x0, 0.9], normal: 'z', color, opacity: 0.35, outline: true, tags: [tag] });
    // podpis od strony granicy okien na zewnątrz: „przed” w lewo od końca okna, „po” w prawo od początku
    labels.push({ key: id, pos: [tag === 'po' ? x0 + 0.1 : x1 - 0.1, yw, Z], text: w.label, style: 'value', color: tag === 'po' ? 'orange' : 'blue', anchor: tag === 'po' ? 'left' : 'right', tags: [tag] });
  };
  win('okno-przed', o.before, 'blueSoft', 'przed');
  win('okno-po', o.after, 'orangeSoft', 'po');
  if (o.result) labels.push({ key: 'wynik', pos: [(XL + XR) / 2, yw - 1.15, Z], text: o.result, style: 'value', color: 'accent', tags: ['wynik'] });
  if (labels.length) actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const out: SceneSpec = { camera: L.cam, actors, caption: o.caption };
  if (o.table) out.overlays = [o.table];
  return out;
}

export function errorsTable(rows: Array<{ header: string; value: string; strong?: boolean }>, title = 'Wynik raportu po kolejnych naprawach'): OverlaySpec {
  return { kind: 'table', id: 'tablica', title, placement: 'corner', columns: ['okna porównania', 'zmiana'], rows: rows.map((r) => ({ header: r.header, cells: [{ text: r.value, tag: 'wynik', strong: r.strong }] })) };
}
export function checklistTable(items: readonly string[]): OverlaySpec {
  return { kind: 'table', id: 'tablica', title: 'Lista kontrolna okien porównania', placement: 'corner', columns: ['reguła', ''], rows: items.map((t, i) => ({ header: `${fmtInt(i + 1)}.`, cells: [{ text: t }] })) };
}

// ───────────── doba lokalna a doba UTC ─────────────

/**
 * Profil dobowy graczy z UTC−5: godziny lokalne `fromDay`…, słupki z `rate` (prawda). Prostokąt `accent` = doba,
 * którą liczy baza: lokalna (0:00–24:00 drugiego dnia) albo UTC (od 19:00 lokalnie dnia poprzedniego).
 */
export function zoneScene(o: { fromDay: number; nDays: 1 | 2; utc: boolean; cam?: CameraSpec; caption: string; showBand?: boolean }): SceneSpec {
  const hours = o.nDays * 24, yb = o.nDays === 2 ? -4.4 : -4.2, yh = 6, yMax = 400;
  const dx = (XR - XL - 0.6) / (hours - 1), bw = 0.8 * dx;
  const xOf = (h: number): number => XL + 0.3 + h * dx, yOf = (v: number): number => yb + (Math.min(v, yMax) / yMax) * yh;
  const cut = UTC_CUT;
  const items: BlockItem[] = [];
  for (let h = 0; h < hours; h++) {
    const v = HOUR_RATE[o.fromDay * 24 + h], d = o.fromDay + Math.floor(h / 24), hl = h % 24;
    const nextUtc = o.nDays === 1 ? hl >= cut : h >= cut && h < cut + 24;
    const color: Color = o.nDays === 1 ? (nextUtc ? 'orange' : 'blue') : h < 24 ? 'neutral' : 'blue';
    const hgt = Math.max(0.001, yOf(v) - yb);
    items.push({ key: `h${h}`, pos: [xOf(h), yb + hgt / 2, Z], size: [bw, hgt, 0.2], color, tags: [nextUtc ? 'utc' : 'lokalna'], info: `${WD_LONG[wdOf(d)]}, ${fmtInt(hl)}:00 lokalnie: średnio ${fmtFixed(v, 1)} sesji` });
  }
  const ticks = Array.from({ length: hours / 6 + 1 }, (_, i) => {
    const h = i * 6;
    return { t: Math.min(1, Math.max(0, (0.3 + (h - 0.5) * dx) / (XR - XL))), label: `${fmtInt(h % 24)}:00` };
  });
  const xc = XL + 0.3 + (cut - 0.5) * dx, top = yb + yh;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-godz', from: [XL, yb, 0], to: [XR, yb, 0], ticks, title: 'godzina czasu lokalnego graczy' },
    { kind: 'axis', id: 'os-sesje-h', from: [XL, yb, 0], to: [XL, top, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'sesje na godzinę' },
    { kind: 'blocks', id: 'godziny', shape: 'box', items },
    { kind: 'lines', id: 'granica', series: [{ key: 'g', points: [[xc, yb, Z], [xc, top + 1.4, Z]] as Vec3[], color: 'accent', width: 2, dashed: true, tags: ['utc'] }] },
  ];
  const labels: LabelItem[] = [{ key: 'g', pos: [xc - 0.1, top + 1.7, Z], text: `00:00 UTC = ${fmtInt(cut)}:00 lokalnie (UTC${ZONE < 0 ? '−' : '+'}${fmtInt(Math.abs(ZONE))})`, style: 'muted', color: 'accent', anchor: 'right', tags: ['utc'] }];
  if (o.nDays === 2) {
    labels.push({ key: 'd0', pos: [xOf(5.5), yb + yh - 0.4, Z], text: `${WD_LONG[wdOf(o.fromDay)]} lokalnie`, style: 'title', color: 'neutral' });
    labels.push({ key: 'd1', pos: [xOf(29.5), yb + yh - 0.4, Z], text: `${WD_LONG[wdOf(o.fromDay + 1)]} lokalnie`, style: 'title', color: 'blue' });
    const a = o.utc ? cut : 24, x0 = xOf(a) - dx / 2, x1 = xOf(a + 23) + dx / 2;
    actors.push({ kind: 'plane', id: 'doba', center: [(x0 + x1) / 2, yb + yh / 2, -0.1], size: [x1 - x0, yh], normal: 'z', color: 'accent', opacity: 0.12, outline: true, tags: ['doba'] });
    labels.push({ key: 'doba', pos: [(x0 + x1) / 2, top + 0.9, Z], text: o.utc ? `baza liczy: ${WD_LONG[wdOf(o.fromDay + 1)]} UTC` : `baza liczy: ${WD_LONG[wdOf(o.fromDay + 1)]} lokalny`, style: 'value', color: 'accent', tags: ['doba'] });
  } else if (o.showBand) {
    labels.push({ key: 'nast', pos: [XR - 0.2, yb + yh - 0.4, Z], text: 'następna doba UTC', style: 'title', color: 'orange', anchor: 'right' });
  }
  actors.push({ kind: 'labels', id: 'podpisy-h', items: labels });
  return { camera: o.cam ?? CAM, actors, caption: o.caption };
}
