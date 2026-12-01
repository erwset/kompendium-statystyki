/**
 * Scena 14.23. Fazy 0–2: świat (56 dób liczby sesji na godzinę, kreska „dziś”, dopasowania albo prognozy
 * z oceny kroczącej, słupki pomyłki doby). Fazy 3–9: raport oceny — sześć godzin przykładowej doby
 * (prawda, trzy prognozy, odcinki błędów) albo paski pokrycia pasów. Nakładka: tabela miar A / B / C.
 * Kolory: niebieski = prawda, pomarańczowy = wybrana prognoza (pas orangeSoft), neutral = pozostałe.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import {
  COVER, DAYS, DM_DIGITS, EVAL_HOURS, FIT_FROM, HOURS, METHODS, METHOD_NAME, NIGHT_CUT, SIX_FC, SIX_HOURS, SIX_TRUTH,
  absErr6, coverShare, dmZ, mae6Shown, mape6, pctErr6, rel6, type MethodId, type WorldData,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
/** Pułapki i zadania: niższy kadr. */
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 13.5, viewWidth: 20 };

export const fmtMae = (v: number): string => fmtFixed(v, 2);
export const fmtPctPts = (v: number): string => `${fmtFixed(v, 1)}%`;
export const fmtHour = (h: number): string => `${String(h).padStart(2, '0')}:00`;
const colorOf = (m: MethodId, sel: MethodId): Color => (m === sel ? 'orange' : 'neutral');

// ─────────────────────────── świat (fazy 0–2) ───────────────────────────

const XL = -7.6, XR = 10.4, Y0 = -4.2, Y1 = 1.8, E0 = -7.7, E1 = -6.1;
const N_HOURS = DAYS * HOURS;
const xHour = (t: number): number => XL + ((t + 0.5) / N_HOURS) * (XR - XL);
const xDay = (d: number): number => XL + ((d * HOURS) / N_HOURS) * (XR - XL);

export interface WorldView {
  /** Pozycja kreski „dziś” w dobach (28…56). */
  today: number;
  /** Ile dób oceny odsłonięto (0…28, ułamek = dzień w trakcie). */
  revealed: number;
  /** Dopasowania do danych uczących (faza 1). */
  fits: boolean;
  table: OverlaySpec | null;
  caption: string;
  sel: MethodId;
}

const worldCache = new WeakMap<WorldData, { dots: BlockItem[]; vMax: number; eMax: number }>();
function worldStatic(w: WorldData): { dots: BlockItem[]; vMax: number; eMax: number } {
  const hit = worldCache.get(w);
  if (hit) return hit;
  const vMax = Math.max(50, Math.ceil(Math.max(...w.y) / 50) * 50);
  const eMax = Math.max(5, Math.ceil(Math.max(...METHODS.flatMap((m) => w.daily[m])) / 5) * 5);
  const yOf = (v: number): number => Y0 + (Math.min(v, vMax) / vMax) * (Y1 - Y0);
  const dots = w.y.map((v, t): BlockItem => ({ key: t, pos: [xHour(t), yOf(v), 0.1], size: 0.09, color: 'blue', tags: ['prawda'] }));
  const out = { dots, vMax, eMax };
  worldCache.set(w, out);
  return out;
}

export function worldScene(w: WorldData, o: WorldView): SceneSpec {
  const { dots, vMax, eMax } = worldStatic(w);
  const yOf = (v: number): number => Y0 + (Math.max(0, Math.min(v, vMax)) / vMax) * (Y1 - Y0);
  const evalDays = (w.y.length - w.initial) / HOURS, firstDay = w.initial / HOURS;
  const vTicks = Array.from({ length: vMax / 50 + 1 }, (_, i) => ({ t: (i * 50) / vMax, label: fmtInt(i * 50) }));
  const fitSeries: LineSeries[] = o.fits
    ? METHODS.map((m) => ({ key: `fit-${m}`, points: w.fit[m].map((f, i): Vec3 => [xHour(FIT_FROM + i), yOf(f), m === o.sel ? 0.3 : 0.2]), color: colorOf(m, o.sel), width: m === o.sel ? 2 : 1, opacity: m === o.sel ? 1 : 0.7, tags: [`m-${m}`] }))
    : [];
  const dayOpacity = (k: number): number => Math.max(0, Math.min(1, o.revealed - k));
  const fcSeries: LineSeries[] = [];
  const band: LineSeries[] = [];
  for (let k = 0; k < evalDays; k++) {
    const op = dayOpacity(k);
    const pts = (arr: number[], z: number): Vec3[] => Array.from({ length: HOURS }, (_, j): Vec3 => [xHour(w.initial + k * HOURS + j), yOf(arr[k * HOURS + j]), z]);
    for (const m of METHODS) fcSeries.push({ key: `${m}-${k}`, points: pts(w.fc[m], m === o.sel ? 0.3 : 0.2), color: colorOf(m, o.sel), width: m === o.sel ? 2 : 1, opacity: op * (m === o.sel ? 1 : 0.7), tags: [`m-${m}`] });
    band.push({ key: `lo-${k}`, points: pts(w.lo[o.sel], 0.15), color: 'orangeSoft', width: 1.5, opacity: op, tags: ['pas'] });
    band.push({ key: `hi-${k}`, points: pts(w.hi[o.sel], 0.15), color: 'orangeSoft', width: 1.5, opacity: op, tags: ['pas'] });
  }
  const eOf = (v: number): number => (Math.min(v, eMax) / eMax) * (E1 - E0);
  const bars: BlockItem[] = w.daily[o.sel].map((v, k) => {
    const h = eOf(v) * dayOpacity(k);
    return { key: k, pos: [xDay(firstDay + k + 0.5), E0 + h / 2, 0.1], size: [0.22, h, 0.1], color: 'orange', tags: ['blad'], info: `doba ${fmtInt(firstDay + k + 1)}: średnia pomyłka ${fmtMae(v)}` };
  });
  const xToday = xDay(o.today);
  const legend: LabelItem[] = [
    { key: 'l1', pos: [-10.5, 9.3, 0], text: 'niebieskie kropki: liczba sesji w godzinie', anchor: 'left', color: 'blue', tags: ['prawda'] },
    { key: 'l2', pos: [-10.5, 8.5, 0], text: `pomarańczowa linia: ${o.sel} — ${METHOD_NAME[o.sel]}`, anchor: 'left', color: 'orange', tags: [`m-${o.sel}`] },
    { key: 'l3', pos: [-10.5, 7.7, 0], text: 'szare linie: dwie pozostałe prognozy', anchor: 'left', color: 'neutral' },
    { key: 'l4', pos: [-10.5, 6.9, 0], text: o.fits ? 'linie na lewo od „dziś”: dopasowanie do historii' : 'cienkie linie obok pomarańczowej: pas 95%', anchor: 'left', style: 'muted' },
  ];
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'tlo-uczace', center: [(XL + xToday) / 2, (Y0 + Y1) / 2, -0.1], size: [xToday - XL, Y1 - Y0], normal: 'z', color: 'blueSoft', opacity: 0.25, tags: ['uczace'] },
    { kind: 'axis', id: 'os-y', from: [XL, Y0, 0], to: [XL, Y1, 0], ticks: vTicks, tickDir: [-1, 0, 0], title: 'sesje na godzinę' },
    { kind: 'axis', id: 'os-bledu', from: [XL, E0, 0], to: [XL, E1, 0], ticks: [{ t: 0, label: '0' }, { t: 1, label: fmtInt(eMax) }], tickDir: [-1, 0, 0], title: 'pomyłka doby' },
    { kind: 'axis', id: 'os-x', from: [XL, E0, 0], to: [XR, E0, 0], ticks: Array.from({ length: DAYS / 7 + 1 }, (_, i) => ({ t: (i * 7) / DAYS, label: fmtInt(i * 7) })), title: 'doba (kreski co tydzień)' },
    { kind: 'lines', id: 'podstawa', series: [{ key: 'p', points: [[XL, Y0, 0], [XR, Y0, 0]], color: 'grid', width: 1 }] },
    { kind: 'blocks', id: 'prawda', shape: 'sphere', items: dots },
    { kind: 'lines', id: 'dopasowanie', series: fitSeries },
    { kind: 'lines', id: 'pas', series: band },
    { kind: 'lines', id: 'prognozy', series: fcSeries },
    { kind: 'blocks', id: 'bledy', shape: 'box', items: bars },
    { kind: 'lines', id: 'dzis', series: [{ key: 'd', points: [[xToday, Y0, 0.4], [xToday, Y1 + 0.2, 0.4]], color: 'accent', width: 3, tags: ['dzis'] }] },
    { kind: 'labels', id: 'podpisy', items: [...legend, { key: 'dzis', pos: [Math.min(xToday, XR - 0.4), Y1 + 0.6, 0.4], text: 'dziś', color: 'accent', tags: ['dzis'] }] },
  ];
  return { camera: CAM, actors, overlays: o.table ? [o.table] : [], caption: o.caption };
}

// ─────────────────────────── raport (fazy 3–9) ───────────────────────────

const SX0 = -6.6, SX1 = 10.6, SY0 = -7.4, SY1 = 1.6, S_MAX = 130;
const colX = (i: number): number => -5.4 + i * 2.7;
const OFFSET: Record<MethodId, number> = { A: -0.5, B: 0, C: 0.5 };
const sy = (v: number): number => SY0 + (v / S_MAX) * (SY1 - SY0);
const BX0 = -5.2, BX1 = 9.8, ROW_Y: Record<MethodId, number> = { A: 0.2, B: -2.8, C: -5.8 };

export interface ReportView {
  phase: number;
  sel: MethodId;
  /** 0…1: widoczność panelu sześciu godzin (gaśnie w animacji kroku 8). */
  six: number;
  /** 0…1: wzrost pasków pokrycia. */
  grow: number;
  /** 0…1: widoczność pasków pokrycia. */
  cover: number;
  caption: string;
}

export function reportTable(phase: number): OverlaySpec {
  const row = (header: string, cells: (m: MethodId) => string) => ({ header, cells: METHODS.map((m) => ({ text: cells(m), tag: `m-${m}` })) });
  const rows: Array<ReturnType<typeof row>> = [row('błąd w sesjach (MAE)', (m) => fmtMae(mae6Shown(m)))];
  if (phase >= 4) rows.push(row('błąd procentowy (MAPE)', (m) => fmtPctPts(mape6(m))));
  if (phase >= 5) rows.push(row(`MAPE bez nocy (prawda ≥ ${fmtInt(NIGHT_CUT)})`, (m) => fmtPctPts(mape6(m, true))));
  if (phase >= 6) rows.push(row('względem naiwnej', (m) => fmtFixed(rel6(m), 2)));
  if (phase >= 7) rows.push(row('porównanie z naiwną: z', (m) => (m === 'A' ? '—' : fmtFixed(dmZ(m), DM_DIGITS))));
  if (phase >= 8) rows.push(row('pokrycie pasa 95%', (m) => fmtPctPts(coverShare(m) * 100)));
  return { kind: 'table', id: 'miary', title: 'Raport oceny serwera 4', columns: ['miara', 'A', 'B', 'C'], rows };
}

export function reportScene(o: ReportView): SceneSpec {
  const six = o.six, sel = o.sel;
  const errAbs = absErr6(sel), errPct = pctErr6(sel);
  const showPct = o.phase === 4 || o.phase === 5;
  const truthItems: BlockItem[] = SIX_TRUTH.map((t, i) => ({ key: `p${i}`, pos: [colX(i), sy(t), 0.3], size: 0.42, color: 'blue', opacity: six, tags: ['prawda'], info: `${fmtHour(SIX_HOURS[i])}: prawda ${fmtInt(t)} sesji` }));
  const ringItems: BlockItem[] = SIX_TRUTH.map((t, i) => ({ key: `r${i}`, pos: [colX(i), sy(t), 0.2], size: 0.62, color: 'accent', opacity: o.phase <= 5 ? six : 0, tags: ['wybrane'] }));
  const marks: BlockItem[] = METHODS.flatMap((m) => SIX_FC[m].map((f, i): BlockItem => ({
    key: `${m}${i}`, pos: [colX(i) + OFFSET[m], sy(f), m === sel ? 0.35 : 0.25], size: m === sel ? [0.62, 0.13, 0.1] : [0.46, 0.09, 0.1],
    color: colorOf(m, sel), opacity: six, tags: [`m-${m}`], info: `${fmtHour(SIX_HOURS[i])}: prognoza ${m} ${fmtInt(f)}`,
  })));
  const segs: LineSeries[] = SIX_TRUTH.map((t, i) => ({ key: `e${i}`, points: [[colX(i) + OFFSET[sel], sy(t), 0.32], [colX(i) + OFFSET[sel], sy(SIX_FC[sel][i]), 0.32]], color: 'orange', width: 3, opacity: six, tags: ['blad'] }));
  const errLabels: LabelItem[] = SIX_TRUTH.map((t, i) => ({
    key: `b${i}`, pos: [colX(i) + 0.95, sy((t + SIX_FC[sel][i]) / 2) + 0.05, 0.4], anchor: 'left', style: 'value', color: 'orange', opacity: six, tags: ['blad'],
    text: showPct ? fmtPctPts(errPct[i]) : fmtInt(errAbs[i]),
  }));
  const nightCols = SIX_TRUTH.map((t, i) => (t < NIGHT_CUT ? i : -1)).filter((i) => i >= 0);
  const nightRight = colX(Math.max(...nightCols)) + 1.45, nightLeft = SX0 + 0.3;
  const nightOn = o.phase === 5 ? six : 0;
  const legend: LabelItem[] = [
    { key: 'l1', pos: [-10.5, 9.3, 0], text: 'niebieskie kropki: prawda', anchor: 'left', color: 'blue', opacity: six, tags: ['prawda'] },
    { key: 'l2', pos: [-10.5, 8.5, 0], text: `pomarańczowe kreski: ${sel} — ${METHOD_NAME[sel]}`, anchor: 'left', color: 'orange', opacity: six, tags: [`m-${sel}`] },
    { key: 'l3', pos: [-10.5, 7.7, 0], text: 'kreski od lewej: A, B, C', anchor: 'left', color: 'neutral', opacity: six },
    { key: 'l4', pos: [-10.5, 6.9, 0], text: showPct ? 'liczby: błąd procentowy godziny' : 'liczby: błąd w sesjach', anchor: 'left', style: 'muted', opacity: six },
  ];
  const coverItems: BlockItem[] = [];
  const coverLabels: LabelItem[] = [];
  const W = BX1 - BX0;
  for (const m of METHODS) {
    const c = COVER[m], y = ROW_Y[m];
    const parts: Array<[string, number, Color]> = [['w', c.inside, 'blue'], ['d', c.below, 'neutral'], ['g', c.above, 'orangeSoft']];
    let x = BX0;
    for (const [k, n, color] of parts) {
      const wPart = (n / EVAL_HOURS) * W * o.grow;
      coverItems.push({ key: `${m}${k}`, pos: [x + wPart / 2, y, 0.1], size: [wPart, 0.9, 0.1], color, opacity: o.cover, tags: [k === 'w' ? 'w-pasie' : 'poza'], info: `${m}: ${fmtInt(n)} godzin` });
      x += wPart;
    }
    coverLabels.push(
      { key: `n${m}`, pos: [BX0 - 0.3, y, 0.2], text: `${m} — ${METHOD_NAME[m]}`, anchor: 'right', color: colorOf(m, sel), opacity: o.cover, tags: [`m-${m}`] },
      { key: `t${m}`, pos: [BX0, y - 0.95, 0.2], text: `w pasie ${fmtInt(c.inside)} (${fmtPctPts(coverShare(m) * 100)}) · poniżej ${fmtInt(c.below)} · powyżej ${fmtInt(c.above)}`, anchor: 'left', style: 'muted', opacity: o.cover },
    );
  }
  const x95 = BX0 + 0.95 * W;
  coverLabels.push(
    { key: 'p95', pos: [x95, ROW_Y.A + 1.2, 0.3], text: '95%', color: 'accent', opacity: o.cover, tags: ['cel'] },
    { key: 'leg', pos: [-10.5, 9.3, 0], text: `każdy pasek: ${fmtCount(EVAL_HOURS, 'godzina', 'godziny', 'godzin')} oceny`, anchor: 'left', opacity: o.cover },
    { key: 'leg2', pos: [-10.5, 8.5, 0], text: 'niebieskie: w pasie, szare: poniżej, pomarańczowe: powyżej', anchor: 'left', style: 'muted', opacity: o.cover },
  );
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'noc', center: [(nightLeft + nightRight) / 2, (SY0 + SY1) / 2, -0.1], size: [nightRight - nightLeft, SY1 - SY0], normal: 'z', color: 'neutral', opacity: 0.14 * nightOn, tags: ['noc'] },
    { kind: 'axis', id: 'os-sy', from: [SX0, SY0, 0], to: [SX0, SY1, 0], ticks: [0, 30, 60, 90, 120].map((v) => ({ t: v / S_MAX, label: fmtInt(v) })), tickDir: [-1, 0, 0], title: 'sesje na godzinę', opacity: six },
    { kind: 'axis', id: 'os-sx', from: [SX0, SY0, 0], to: [SX1, SY0, 0], ticks: SIX_HOURS.map((h, i) => ({ t: (colX(i) - SX0) / (SX1 - SX0), label: fmtHour(h) })), title: 'godzina przykładowej doby z raportu', opacity: six },
    { kind: 'blocks', id: 'obwodki', shape: 'sphere', items: ringItems },
    { kind: 'blocks', id: 'prawda6', shape: 'sphere', items: truthItems },
    { kind: 'blocks', id: 'prognozy6', shape: 'box', items: marks },
    { kind: 'lines', id: 'odcinki', series: segs },
    { kind: 'labels', id: 'podpisy6', items: [...legend, ...errLabels, { key: 'noc', pos: [(nightLeft + nightRight) / 2, SY1 - 0.4, 0.4], text: `noc: prawda < ${fmtInt(NIGHT_CUT)}`, opacity: nightOn, tags: ['noc'] }] },
    { kind: 'blocks', id: 'pokrycie', shape: 'box', items: coverItems },
    { kind: 'lines', id: 'cel95', series: [{ key: 'c', points: [[x95, ROW_Y.C - 0.7, 0.3], [x95, ROW_Y.A + 0.8, 0.3]], color: 'accent', width: 3, opacity: o.cover, tags: ['cel'] }] },
    { kind: 'labels', id: 'podpisy-pokrycia', items: coverLabels },
  ];
  return { camera: CAM, actors, overlays: [reportTable(o.phase)], caption: o.caption };
}

/** Tabela „miara — A — B — C” z gotowych napisów (fazy 1–2, piaskownica). */
export function methodTable(title: string, rows: Array<{ header: string; cells: Record<MethodId, string> }>): OverlaySpec {
  return { kind: 'table', id: 'miary', title, columns: ['miara', 'A', 'B', 'C'], rows: rows.map((r) => ({ header: r.header, cells: METHODS.map((m) => ({ text: r.cells[m], tag: `m-${m}` })) })) };
}

/** Ostatni tydzień liczby sesji na godzinę (zadanie-predykcja): kropki, godziny z prawdą ≤ progu wyróżnione. */
export function weekScene(y: readonly number[], low: number, caption: string): SceneSpec {
  const n = Math.min(y.length, 7 * HOURS), part = y.slice(y.length - n);
  const vMax = Math.max(10, Math.ceil(Math.max(...part) / 10) * 10);
  const X0 = -6.4, X1 = 9.2, B0 = -4.6, B1 = 4.2;
  const xOf = (i: number): number => X0 + ((i + 0.5) / n) * (X1 - X0);
  const yOf = (v: number): number => B0 + (v / vMax) * (B1 - B0);
  const dots: BlockItem[] = part.map((v, i) => ({ key: i, pos: [xOf(i), yOf(v), 0.1], size: 0.14, color: v <= low ? 'orange' : 'blue', tags: [v <= low ? 'male' : 'prawda'] }));
  return {
    camera: CAM_SMALL,
    actors: [
      { kind: 'axis', id: 'os-y', from: [X0, B0, 0], to: [X0, B1, 0], ticks: [0, 0.5, 1].map((t) => ({ t, label: fmtInt(t * vMax) })), tickDir: [-1, 0, 0], title: 'sesje na godzinę' },
      { kind: 'axis', id: 'os-x', from: [X0, B0, 0], to: [X1, B0, 0], ticks: Array.from({ length: 8 }, (_, d) => ({ t: d / 7, label: fmtInt(d) })), title: 'doba ostatniego tygodnia' },
      { kind: 'blocks', id: 'prawda', shape: 'sphere', items: dots },
      { kind: 'labels', id: 'podpisy', items: [{ key: 'l', pos: [-9.6, 5.6, 0], text: `pomarańczowe: godziny z co najwyżej ${fmtInt(low)} sesjami`, anchor: 'left', color: 'orange', tags: ['male'] }] },
    ],
    caption,
  };
}

// ─────────────────────────── słupki miar (piaskownica, pułapki, zadania) ───────────────────────────

export interface BarGroup { title: string; values: Record<MethodId, number>; text: (v: number) => string; max: number }

/** Grupy słupków A / B / C (np. MAPE i błąd względem naiwnej) obok siebie, w niższym kadrze. */
export function barsScene(groups: BarGroup[], sel: MethodId, caption: string, cam: CameraSpec = CAM_SMALL, top = 3.6): SceneSpec {
  const g = groups.length, span = 17 / g, base = -4.6, h = top - base;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  groups.forEach((gr, gi) => {
    const cx = -8.5 + span * (gi + 0.5);
    labels.push({ key: `t${gi}`, pos: [cx, top + 1.1, 0], text: gr.title, style: 'title', keepLit: true });
    METHODS.forEach((m, mi) => {
      const x = cx + (mi - 1) * Math.min(2.2, span / 3.6);
      const v = Math.max(0, gr.values[m]), bh = Math.max(0.001, (Math.min(v, gr.max) / gr.max) * h);
      items.push({ key: `${gi}${m}`, pos: [x, base + bh / 2, 0], size: [Math.min(1.2, span / 5), bh, 0.2], color: colorOf(m, sel), tags: [`m-${m}`], info: `${m}: ${gr.text(v)}` });
      labels.push({ key: `v${gi}${m}`, pos: [x, base + bh + 0.35, 0.2], text: gr.text(gr.values[m]), style: 'value', color: colorOf(m, sel), tags: [`m-${m}`] });
      labels.push({ key: `m${gi}${m}`, pos: [x, base - 0.5, 0.2], text: m, color: colorOf(m, sel), tags: [`m-${m}`] });
    });
  });
  return {
    camera: cam,
    actors: [
      { kind: 'lines', id: 'podstawa', series: [{ key: 'p', points: [[-8.8, base, 0], [8.8, base, 0]], color: 'grid', width: 1 }] },
      { kind: 'blocks', id: 'slupki', shape: 'box', items },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption,
  };
}

/** Paski pokrycia z liczb (w pasie / poniżej / powyżej) — piaskownica i pułapka o pasie. */
export function coverageScene(rows: Record<MethodId, { inside: number; below: number; above: number; n: number }>, sel: MethodId, caption: string, cam: CameraSpec = CAM_SMALL, rowY: Record<MethodId, number> = { A: 3, B: 0, C: -3 }): SceneSpec {
  const X0 = -4.6, X1 = 8.4, W = X1 - X0;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (const m of METHODS) {
    const r = rows[m], y = rowY[m];
    let x = X0;
    for (const [k, n, color] of [['w', r.inside, 'blue'], ['d', r.below, 'neutral'], ['g', r.above, 'orangeSoft']] as Array<[string, number, Color]>) {
      const wp = r.n > 0 ? (n / r.n) * W : 0;
      items.push({ key: `${m}${k}`, pos: [x + wp / 2, y, 0], size: [wp, 0.9, 0.1], color, tags: [k === 'w' ? 'w-pasie' : 'poza'], info: `${m}: ${fmtInt(n)} godzin` });
      x += wp;
    }
    labels.push(
      { key: `n${m}`, pos: [X0 - 0.3, y, 0.2], text: `${m} — ${METHOD_NAME[m]}`, anchor: 'right', color: colorOf(m, sel), tags: [`m-${m}`] },
      { key: `t${m}`, pos: [X0, y - 0.95, 0.2], text: `w pasie ${fmtPctPts(r.n ? (100 * r.inside) / r.n : 0)} · poniżej ${fmtInt(r.below)} · powyżej ${fmtInt(r.above)}`, anchor: 'left', style: 'muted' },
    );
  }
  const x95 = X0 + 0.95 * W, yTop = Math.max(...METHODS.map((m) => rowY[m])), yBot = Math.min(...METHODS.map((m) => rowY[m]));
  labels.push({ key: 'p95', pos: [x95, yTop + 1.05, 0.3], text: '95%', color: 'accent', tags: ['cel'] });
  return {
    camera: cam,
    actors: [
      { kind: 'blocks', id: 'pokrycie', shape: 'box', items },
      { kind: 'lines', id: 'cel95', series: [{ key: 'c', points: [[x95, yBot - 0.6, 0.3], [x95, yTop + 0.65, 0.3]], color: 'accent', width: 3, tags: ['cel'] }] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption,
  };
}
