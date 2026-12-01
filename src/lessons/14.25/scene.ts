/**
 * 14.25 — budowa scen: wykres lasu (wiersz = build, kwadrat = efekt testu, wąsy = przedział 95%, romby = wyniki połączone,
 * belka = przedział dla następnego testu), słupki wkładów do Q, wykres lejkowy, histogram Q i „pasek” pokrycia przedziałów,
 * tabele i pomocniki zapisu liczb.
 * Kolory: niebieski = wyniki pojedynczych testów (surowe), pomarańczowy = wynik połączony, accent = prawda.
 */
import { phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { binCounts, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { Q_CRIT, Z95, type Analysis, type Coverage, type QSample } from './model';

// ───────────────────────────── zapis liczb (jedna wielkość = jedna liczba miejsc) ─────────────────────────────
export const f1 = (v: number): string => fmtFixed(v, 1);
/** Efekty, końce przedziałów, wagi, wkłady do Q, Q, τ², τ. */
export const f2 = (v: number): string => fmtFixed(v, 2);
/** Efekt testu ze znakiem. */
export const fe = (v: number): string => fmtSigned(v, 2);
export const f3 = (v: number): string => fmtFixed(v, 3);
export const f4 = (v: number): string => fmtFixed(v, 4);
/** Udział wagi w procentach (jedno miejsce). */
export const fw = (pct: number): string => `${fmtFixed(pct, 1)}%`;
/** I² z ułamka. */
export const fI2 = (frac: number): string => fmtPct(frac, 0);
export const range2 = (lo: number, hi: number): string => `${f2(lo)} do ${f2(hi)}`;
export const rangeOrNone = (lo: number, hi: number): string => (Number.isFinite(lo) && Number.isFinite(hi) ? range2(lo, hi) : 'wymaga trzech testów');
export const pQ = (p: number): string => (Number.isFinite(p) ? fmtP(p) : 'brak');

// ───────────────────────────── kadry ─────────────────────────────
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 22 };
/** Ramka wykresu lasu: lewy i prawy brzeg osi (jednostki sceny), zakres osi w minutach, górny rząd i położenie osi. */
export interface Frame { xl: number; xr: number; amin: number; amax: number; top: number; axisY: number }
/** Kroki: tabela w pasie u dołu, wyniki w prawym górnym rogu (ok. 684 × 631 px). */
export const F_STEPS: Frame = { xl: -6.2, xr: 1.6, amin: -2, amax: 4, top: 8.7, axisY: -1 };
/** Piaskownica: cały obszar do dyspozycji. */
export const F_SAND: Frame = { xl: -5.6, xr: 8.6, amin: -4, amax: 6, top: 8.8, axisY: -8 };
/** Pułapki i zadania (niższy obszar). */
export const F_SMALL: Frame = { xl: -5.7, xr: 6.2, amin: -2, amax: 4, top: 5.6, axisY: -4.3 };
export const xOf = (fr: Frame, m: number): number => fr.xl + (Math.min(fr.amax + 0.2, Math.max(fr.amin - 0.2, m)) - fr.amin) * ((fr.xr - fr.xl) / (fr.amax - fr.amin));
const yOf = (fr: Frame, pitch: number, slot: number): number => fr.top - pitch * slot;
/**
 * Układ pionowy dla `n` rzędów i trzech wyników połączonych pod nimi (efekt stały, losowy, belka): wysokość rzędu (najwyżej 1)
 * i położenia wyników (stałe odstępy, żeby podpisy się nie zlewały), a gdy rzędów jest bardzo dużo, co którego podpisać.
 */
export function rowLayout(fr: Frame, n: number): { pitch: number; extraY: [number, number, number]; labelEvery: number } {
  const pitch = Math.min(1, (fr.top - (fr.axisY + 3.9)) / Math.max(1, n - 1)), last = fr.top - pitch * (n - 1);
  return { pitch, extraY: [last - 1.1, last - 2.05, last - 3], labelEvery: Math.max(1, Math.ceil(19.5 / (pitch * 31))) };
}

// ───────────────────────────── las ─────────────────────────────
export interface FRow {
  key: string; slot: number; label: string; effect: number; lo: number; hi: number; size: number; color: Color; opacity?: number;
  truth?: number; info: string; tag?: string; glow?: boolean; showLabel?: boolean;
}
export interface FDiamond { key: string; slot: number; y?: number; label: string; est: number; lo: number; hi: number; color: Color; appear?: number; dashed?: boolean; tag?: string; info: string; valueText?: string }
export interface FBar { slot: number; y?: number; label: string; est: number; lo: number; hi: number; appear?: number; tag?: string; info: string; valueText?: string }
export interface Forest {
  frame: Frame; pitch?: number; rows: FRow[]; diamonds?: FDiamond[]; bar?: FBar; trueMean?: { value: number; label: string };
  actors?: ActorSpec[]; overlays?: OverlaySpec[]; caption: string; fade?: number;
}

export function axisOf(fr: Frame, id: string, title: string, opacity = 1): ActorSpec {
  const ticks: AxisTick[] = Array.from({ length: fr.amax - fr.amin + 1 }, (_, i) => ({ t: i / (fr.amax - fr.amin), label: fmtInt(fr.amin + i) }));
  return { kind: 'axis', id, from: [fr.xl, fr.axisY, 0], to: [fr.xr, fr.axisY, 0], ticks, tickDir: [0, -1, 0], title, opacity };
}

export function forestActors(f: Forest): ActorSpec[] {
  const fr = f.frame, pitch = f.pitch ?? 1, fade = f.fade ?? 1, y = (slot: number): number => yOf(fr, pitch, slot), x = (m: number): number => xOf(fr, m);
  const top = y(0) + 0.6, bottom = fr.axisY;
  const vlines: LineSeries[] = [{ key: 'zero', points: [[x(0), bottom, 0], [x(0), top, 0]], color: 'ink', width: 1.5, dashed: true, opacity: fade }];
  if (f.trueMean) vlines.push({ key: 'prawda', points: [[x(f.trueMean.value), bottom, 0.05], [x(f.trueMean.value), top, 0.05]], color: 'accent', width: 2.5, dashed: true, opacity: fade, tags: ['prawda'] });
  const labels: LabelItem[] = [{ key: 'zero', pos: [x(0), top + 0.25, 0.3], text: 'bez efektu', style: 'muted', opacity: fade }];
  if (f.trueMean) labels.push({ key: 'prawda', pos: [x(f.trueMean.value) + 0.12, fr.axisY + 0.45, 0.3], text: f.trueMean.label, style: 'muted', color: 'accent', anchor: 'left', opacity: fade, tags: ['prawda'] });
  f.rows.forEach((r) => { if (r.showLabel !== false) labels.push({ key: r.key, pos: [fr.xl - 0.4, y(r.slot), 0.3], text: r.label, style: 'normal', anchor: 'right', opacity: (r.opacity ?? 1) * fade }); });
  const dia = f.diamonds ?? [];
  dia.forEach((d) => labels.push({ key: d.key, pos: [fr.xl - 0.4, d.y ?? y(d.slot), 0.3], text: d.label, style: 'normal', anchor: 'right', opacity: (d.appear ?? 1) * fade }));
  dia.filter((d) => d.valueText).forEach((d) => labels.push({ key: `${d.key}-w`, pos: [x(d.hi) + 0.15, d.y ?? y(d.slot), 0.3], text: d.valueText!, style: 'value', color: d.color === 'muted' ? 'muted' : 'orange', anchor: 'left', opacity: (d.appear ?? 1) * fade, tags: d.tag ? [d.tag] : undefined }));
  if (f.bar) labels.push({ key: 'nastepny', pos: [fr.xl - 0.4, f.bar.y ?? y(f.bar.slot), 0.3], text: f.bar.label, style: 'normal', anchor: 'right', opacity: (f.bar.appear ?? 1) * fade });
  if (f.bar?.valueText) labels.push({ key: 'nastepny-w', pos: [x(f.bar.hi) + 0.15, f.bar.y ?? y(f.bar.slot), 0.3], text: f.bar.valueText, style: 'muted', anchor: 'left', opacity: (f.bar.appear ?? 1) * fade, tags: ['przedzial-nastepny'] });
  const half = 0.3 * Math.min(1, pitch + 0.2), sq = f.rows;
  const actors: ActorSpec[] = [
    axisOf(fr, 'os-x', 'dodatkowe minuty gry na gracza w tygodniu', fade),
    { kind: 'lines', id: 'linie', series: vlines },
    { kind: 'lines', id: 'wasy', series: sq.map((r) => ({ key: r.key, points: [[x(r.lo), y(r.slot), 0.1], [x(r.hi), y(r.slot), 0.1]] as Vec3[], color: r.color, width: 2, opacity: 0.8 * (r.opacity ?? 1) * fade, tags: r.tag ? [r.tag] : undefined })) },
    { kind: 'blocks', id: 'kwadraty', shape: 'box', items: sq.map((r): BlockItem => ({ key: r.key, pos: [x(r.effect), y(r.slot), 0.15], size: [r.size, r.size, 0.1], color: r.color, opacity: (r.opacity ?? 1) * fade, glow: r.glow, tags: r.tag ? [r.tag] : undefined, info: r.info })) },
  ];
  const truths = sq.filter((r) => r.truth !== undefined);
  if (truths.length > 0) actors.push({ kind: 'lines', id: 'prawda-testow', series: truths.map((r) => ({ key: r.key, points: [[x(r.truth!), y(r.slot) - half, 0.2], [x(r.truth!), y(r.slot) + half, 0.2]] as Vec3[], color: 'accent' as Color, width: 3, opacity: fade, tags: ['prawda'] })) });
  if (dia.length > 0) {
    actors.push(
      { kind: 'lines', id: 'romby', series: dia.map((d) => {
        const a = d.appear ?? 1, lo = d.est + (d.lo - d.est) * a, hi = d.est + (d.hi - d.est) * a, yy = d.y ?? y(d.slot);
        return { key: d.key, points: [[x(lo), yy, 0.2], [x(d.est), yy + half, 0.2], [x(hi), yy, 0.2], [x(d.est), yy - half, 0.2], [x(lo), yy, 0.2]] as Vec3[], color: d.color, width: 3, dashed: d.dashed, opacity: a * fade, tags: d.tag ? [d.tag] : undefined };
      }) },
      { kind: 'blocks', id: 'romby-srodek', shape: 'sphere', items: dia.map((d): BlockItem => ({ key: d.key, pos: [x(d.est), d.y ?? y(d.slot), 0.25], size: 0.22, color: d.color, opacity: (d.appear ?? 1) * fade, tags: d.tag ? [d.tag] : undefined, info: d.info })) },
    );
  }
  if (f.bar) {
    const b = f.bar, a = b.appear ?? 1, lo = b.est + (b.lo - b.est) * a, hi = b.est + (b.hi - b.est) * a, yy = b.y ?? y(b.slot);
    actors.push({ kind: 'lines', id: 'przedzial', series: [
      { key: 'belka', points: [[x(lo), yy, 0.1], [x(hi), yy, 0.1]], color: 'orangeSoft', width: 9, opacity: fade * Math.max(0.001, a), tags: ['przedzial-nastepny'] },
      { key: 'lewy', points: [[x(lo), yy - half, 0.2], [x(lo), yy + half, 0.2]], color: 'orange', width: 2.5, opacity: fade * a, tags: ['przedzial-nastepny'] },
      { key: 'prawy', points: [[x(hi), yy - half, 0.2], [x(hi), yy + half, 0.2]], color: 'orange', width: 2.5, opacity: fade * a, tags: ['przedzial-nastepny'] },
      { key: 'srodek', points: [[x(b.est), yy - half, 0.2], [x(b.est), yy + half, 0.2]], color: 'orange', width: 2.5, opacity: fade * a, tags: ['przedzial-nastepny'] },
    ] });
  }
  actors.push({ kind: 'labels', id: 'etykiety', items: labels });
  if (f.actors) actors.push(...f.actors);
  return actors;
}
export const forestScene = (f: Forest): SceneSpec => ({ camera: CAM, actors: forestActors(f), overlays: f.overlays, caption: f.caption });

/** Bok kwadratu: równe (mix = 0) albo pole proporcjonalne do wagi (mix = 1). */
export function squareSizes(weights: readonly number[], pitch: number, mix: number): number[] {
  const wmax = Math.max(...weights), cap = Math.min(0.7, pitch * 0.8), flat = Math.min(0.42, cap);
  return weights.map((w) => flat + (Math.max(0.14, cap * Math.sqrt(w / wmax)) - flat) * mix);
}

// ───────────────────────────── słupki wkładów do Q (krok 4) ─────────────────────────────
const QX0 = 2.9, QSCALE = 0.5;
/** Słupki: przy każdym teście jego wkład, w wierszu romb-stały złożona suma i znacznik oczekiwanej sumy. `progress` 0–1, `fade` 0–1. */
export function qActors(fr: Frame, pitch: number, a: Analysis, sumSlot: number, progress: number, fade: number): ActorSpec[] {
  const y = (slot: number): number => yOf(fr, pitch, slot), rows = a.contribs.map((c, i) => ({ c, g: phase(progress, 0.07 * i, 0.07 * i + 0.35) }));
  const segStart = a.contribs.map((_, i) => QX0 + QSCALE * a.contribs.slice(0, i).reduce((s, v) => s + v, 0));
  const segs = a.contribs.map((c, i) => ({ c, g: phase(progress, 0.5 + 0.06 * i, 0.7 + 0.06 * i), x0: segStart[i] }));
  const total = a.q, endX = QX0 + QSCALE * total, markX = QX0 + QSCALE * a.df, tail = phase(progress, 0.8, 1) * fade, sy = y(sumSlot);
  const len = (c: number, g: number): number => Math.max(0.001, c * QSCALE * g);
  return [
    { kind: 'blocks', id: 'wklady', shape: 'box', items: rows.map((r, i): BlockItem => ({ key: `w${i}`, pos: [QX0 + len(r.c, r.g) / 2, y(i), 0.1], size: [len(r.c, r.g), 0.4 * Math.min(1, pitch + 0.2), 0.1], color: 'blue', opacity: fade, info: `wkład do Q: ${f2(r.c)}` })) },
    { kind: 'blocks', id: 'suma', shape: 'box', items: segs.map((s, i): BlockItem => ({ key: `s${i}`, pos: [s.x0 + len(s.c, s.g) / 2, sy, 0.1], size: [len(s.c, s.g), 0.5, 0.1], color: i % 2 === 0 ? 'blue' : 'blueSoft', opacity: fade, info: `suma wkładów do Q, wkład ${i + 1}: ${f2(s.c)}` })) },
    { kind: 'lines', id: 'znacznik', series: [{ key: 'oczekiwane', points: [[markX, sy - 0.55, 0.2], [markX, sy + 0.55, 0.2]], color: 'ink', width: 2, dashed: true, opacity: tail }] },
    { kind: 'labels', id: 'wklady-podpisy', items: [
      { key: 'naglowek', pos: [QX0, fr.top + 0.85, 0.3], text: 'wkład do Q', style: 'title', anchor: 'left', opacity: fade, keepLit: true },
      ...rows.map((r, i): LabelItem => ({ key: `v${i}`, pos: [QX0 + len(r.c, r.g) + 0.15, y(i), 0.3], text: f2(r.c), style: 'muted', anchor: 'left', opacity: fade * phase(r.g, 0.7, 1) })),
      { key: 'q', pos: [endX + 0.15, sy, 0.3], text: `Q = ${f2(total)}`, style: 'value', color: 'blue', anchor: 'left', opacity: tail },
      { key: 'oczekiwane', pos: [markX, sy - 0.95, 0.3], text: `oczekiwane: ${fmtInt(a.df)}`, style: 'muted', opacity: tail },
    ] },
  ];
}

// ───────────────────────────── tabele ─────────────────────────────
export type TableMode = 'dane' | 'wagi' | 'moc' | 'wklady' | 'losowe';
export function testsTable(a: Analysis, labels: readonly string[], mode: TableMode, power?: readonly number[]): OverlaySpec {
  const sig = (i: number): string => (a.sig[i] ? 'istotny' : 'nieistotny');
  const spec: Record<TableMode, { columns: string[]; cell: (i: number) => Array<{ text: string; tag?: string; strong?: boolean }> }> = {
    dane: { columns: ['efekt', 'błąd', 'przedział 95%', 'p'], cell: (i) => [{ text: fe(a.effects[i]), tag: 'testy' }, { text: f2(a.ses[i]) }, { text: range2(a.effects[i] - Z95 * a.ses[i], a.effects[i] + Z95 * a.ses[i]) }, { text: `${fmtP(a.p[i])}`, strong: a.sig[i] }] },
    wagi: { columns: ['efekt', 'błąd', 'waga', 'waga %'], cell: (i) => [{ text: fe(a.effects[i]) }, { text: f2(a.ses[i]) }, { text: f2(a.weights[i]), tag: 'wagi' }, { text: fw(a.weightPct[i]), strong: true }] },
    moc: { columns: ['efekt', 'błąd', 'p', 'moc przy efekcie połączonym'], cell: (i) => [{ text: fe(a.effects[i]) }, { text: f2(a.ses[i]) }, { text: `${fmtP(a.p[i])} (${sig(i)})` }, { text: fmtPct(power![i], 0), strong: true }] },
    wklady: { columns: ['efekt', 'waga', 'efekt − efekt stały', 'wkład do Q'], cell: (i) => [{ text: fe(a.effects[i]) }, { text: f2(a.weights[i]) }, { text: fmtSigned(a.effects[i] - a.fixed.est, 2) }, { text: f2(a.contribs[i]), strong: true, tag: 'wklady' }] },
    losowe: { columns: ['efekt', 'błąd', 'waga stała %', 'waga losowa %'], cell: (i) => [{ text: fe(a.effects[i]) }, { text: f2(a.ses[i]) }, { text: fw(a.weightPct[i]) }, { text: fw(a.rePct[i]), strong: true }] },
  };
  return { kind: 'table', id: 'tabela', placement: 'bottom', columns: spec[mode].columns, rows: labels.map((label, i) => ({ header: label, cells: spec[mode].cell(i) })) };
}

export interface ResultRow { header: string; text: string; strong?: boolean }
export const resultsTable = (rows: ResultRow[], title = 'wyniki połączone'): OverlaySpec => ({
  kind: 'table', id: 'wyniki', placement: 'corner', title, columns: ['wartość'], rows: rows.map((r) => ({ header: r.header, cells: [{ text: r.text, strong: r.strong }] })),
});

// ───────────────────────────── wykres lejkowy ─────────────────────────────
export interface FunnelFrame { x0: number; x1: number; yTop: number; yBot: number; legendY: number }
export const FN_BIG: FunnelFrame = { x0: -6, x1: 7, yTop: 8, yBot: -6.6, legendY: 9.1 };
export const FN_SMALL: FunnelFrame = { x0: -6, x1: 6.5, yTop: 5.4, yBot: -4, legendY: 6.5 };
export interface FunnelPoint { key: string; effect: number; se: number; color: Color; opacity?: number; info: string }
export interface FunnelMark { key: string; value: number; color: Color; dashed?: boolean; text: string; tag: string }
export interface Funnel { frame: FunnelFrame; points: FunnelPoint[]; center: number; marks: FunnelMark[]; caption: string }

export function funnelScene(f: Funnel): SceneSpec {
  const fr = f.frame, seMax = Math.max(...f.points.map((p) => p.se), 0.01) * 1.08;
  const vals = [...f.points.map((p) => p.effect), ...f.marks.map((m) => m.value), f.center - Z95 * seMax, f.center + Z95 * seMax];
  const tk = niceTicks(Math.min(...vals), Math.max(...vals), 6), d0 = tk[0], d1 = tk[tk.length - 1] > tk[0] ? tk[tk.length - 1] : tk[0] + 1;
  const x = (m: number): number => fr.x0 + ((Math.min(d1, Math.max(d0, m)) - d0) / (d1 - d0)) * (fr.x1 - fr.x0);
  const y = (se: number): number => fr.yTop - (se / seMax) * (fr.yTop - fr.yBot);
  const axisY = fr.yBot - 0.8, seTicks = niceTicks(0, seMax, 4), dec = seTicks.length > 1 && seTicks[1] - seTicks[0] < 0.1 ? 2 : 1;
  const mark = (m: FunnelMark): LineSeries => ({ key: m.key, points: [[x(m.value), fr.yBot, 0.05], [x(m.value), fr.yTop, 0.05]], color: m.color, width: 2.5, dashed: m.dashed, tags: [m.tag] });
  const edge = (sign: number): LineSeries => ({ key: sign < 0 ? 'lewa' : 'prawa', points: [[x(f.center), y(0), 0.02], [x(f.center + sign * Z95 * seMax), y(seMax), 0.02]], color: 'ink', width: 1.5, dashed: true, opacity: 0.8 });
  return {
    camera: CAM,
    actors: [
      { kind: 'axis', id: 'os-x', from: [fr.x0, axisY, 0], to: [fr.x1, axisY, 0], ticks: tk.map((v) => ({ t: (v - d0) / (d1 - d0), label: fmtFixed(v, tk.length > 1 && tk[1] - tk[0] < 1 ? (tk[1] - tk[0] < 0.1 ? 2 : 1) : 0) })), tickDir: [0, -1, 0], title: 'efekt testu (dodatkowe minuty)' },
      { kind: 'axis', id: 'os-y', from: [fr.x0 - 0.5, fr.yBot, 0], to: [fr.x0 - 0.5, fr.yTop, 0], ticks: seTicks.map((v) => ({ t: 1 - v / seMax, label: fmtFixed(v, dec) })), tickDir: [-1, 0, 0], title: 'błąd testu (małe testy na dole)' },
      { kind: 'lines', id: 'lejek', series: [edge(-1), edge(1), ...f.marks.map(mark)] },
      { kind: 'blocks', id: 'testy', shape: 'sphere', items: f.points.map((p): BlockItem => ({ key: p.key, pos: [x(p.effect), y(p.se), 0.15], size: 0.3, color: p.color, opacity: p.opacity ?? 1, info: p.info })) },
      { kind: 'labels', id: 'legenda', items: f.marks.map((m, i): LabelItem => ({ key: m.key, pos: [fr.x1, fr.legendY - 0.75 * i, 0.3], text: m.text, style: 'normal', color: m.color === 'accent' ? 'accent' : 'orange', anchor: 'right', tags: [m.tag] })) },
    ],
    caption: f.caption,
  };
}

// ───────────────────────────── histogram Q (zadanie 3) ─────────────────────────────
const HX0 = -6.5, HX1 = 7.5, HY0 = -3.8, HY1 = 4.4, BINS = 30;
export function qHistogram(s: QSample, caption: string): SceneSpec {
  const xmax = Math.max(30, Math.ceil(Math.max(...s.qs, Q_CRIT) / 5) * 5), counts = binCounts(s.qs, { min: 0, max: xmax, bins: BINS }), w = xmax / BINS;
  const ymax = Math.max(8, Math.ceil(Math.max(...counts) / 4) * 4), x = (q: number): number => HX0 + (q / xmax) * (HX1 - HX0), h = (c: number): number => (c / ymax) * (HY1 - HY0);
  const xt = niceTicks(0, xmax, 6), yt = niceTicks(0, ymax, 4), bw = ((HX1 - HX0) / BINS) * 0.9;
  return {
    camera: CAM,
    actors: [
      { kind: 'axis', id: 'os-x', from: [HX0, HY0, 0], to: [HX1, HY0, 0], ticks: xt.map((v) => ({ t: v / xmax, label: fmtInt(v) })), tickDir: [0, -1, 0], title: `Q w jednym archiwum (${fmtInt(s.qs.length)} archiwów po tej samej liczbie testów)` },
      { kind: 'axis', id: 'os-y', from: [HX0 - 0.3, HY0, 0], to: [HX0 - 0.3, HY1, 0], ticks: yt.map((v) => ({ t: v / ymax, label: fmtInt(v) })), tickDir: [-1, 0, 0], title: 'liczba archiwów' },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: counts.map((c, i): BlockItem => ({ key: `b${i}`, pos: [x((i + 0.5) * w), HY0 + h(c) / 2, 0], size: [bw, Math.max(0.001, h(c)), 0.2], color: (i + 0.5) * w >= Q_CRIT ? 'orange' : 'blue', info: `Q od ${f1(i * w)} do ${f1((i + 1) * w)}: ${fmtInt(c)} archiwów` })) },
      { kind: 'lines', id: 'prog', series: [{ key: 'prog', points: [[x(Q_CRIT), HY0, 0.1], [x(Q_CRIT), HY1 + 0.2, 0.1]], color: 'ink', width: 2, dashed: true, tags: ['prog'] }] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'prog', pos: [x(Q_CRIT) + 0.15, HY1 - 0.4, 0.3], text: `próg: Q = ${f2(Q_CRIT)} (p = ${fmtFixed(0.05, 2)})`, style: 'muted', anchor: 'left', tags: ['prog'] },
        { key: 'wynik', pos: [HX1, HY1 - 1.3, 0.3], text: `p < ${fmtFixed(0.05, 2)}: ${fmtInt(s.rejects)} z ${fmtInt(s.qs.length)} (${fmtPct(s.rejects / s.qs.length, 1)})`, style: 'value', color: 'orange', anchor: 'right' },
      ] },
    ],
    caption,
  };
}

// ───────────────────────────── pokrycie przedziałów (pułapka 2) ─────────────────────────────
const SX0 = -7.5, SX1 = 7.5, SLIM = 3;
/** Dwa rzędy kropek: położenie prawdziwego efektu nowego buildu względem przedziału (−1 dolny koniec, +1 górny). */
export function coverageScene(c: Coverage, caption: string): SceneSpec {
  const n = c.pi.length, x = (d: number): number => (SX0 + SX1) / 2 + (Math.min(SLIM, Math.max(-SLIM, d)) / SLIM) * ((SX1 - SX0) / 2), lane = (i: number): number => (i % 5) * 0.26;
  const rows = [{ key: 'pi', ds: c.pi, y: 1.6, inside: c.inPi }, { key: 'ci', ds: c.ci, y: -2.2, inside: c.inCi }];
  return {
    camera: CAM,
    actors: [
      { kind: 'axis', id: 'os-x', from: [SX0, -4.2, 0], to: [SX1, -4.2, 0], ticks: [-2, -1, 0, 1, 2].map((v) => ({ t: (v + SLIM) / (2 * SLIM), label: fmtInt(v) })), tickDir: [0, -1, 0], title: 'prawdziwy efekt nowego buildu: −1 dolny koniec, +1 górny koniec przedziału' },
      { kind: 'lines', id: 'granice', series: [-1, 1].map((v) => ({ key: v < 0 ? 'dolny' : 'gorny', points: [[x(v), -3.8, 0], [x(v), 4, 0]] as Vec3[], color: 'ink' as Color, width: 2, dashed: true, tags: ['granica'] })).concat([{ key: 'srodek', points: [[x(0), -3.8, 0], [x(0), 4, 0]] as Vec3[], color: 'grid' as Color, width: 1, dashed: true, tags: ['granica'] }]) },
      ...rows.map((r): ActorSpec => ({ kind: 'blocks', id: `kropki-${r.key}`, shape: 'sphere', items: r.ds.map((d, i): BlockItem => ({ key: `${r.key}${i}`, pos: [x(d), r.y + lane(i), 0.1], size: 0.2, color: Math.abs(d) <= 1 ? 'accent' : 'highlight', opacity: 0.85, tags: [Math.abs(d) <= 1 ? 'w-srodku' : 'poza'], info: `powtórzenie ${i + 1}: położenie ${f2(d)}` })) })),
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'pi', pos: [SX0, 3.4, 0.3], text: `przedział dla następnego testu: w środku ${fmtPct(c.inPi / n, 0)} z ${fmtInt(n)}`, style: 'normal', anchor: 'left' },
        { key: 'ci', pos: [SX0, -0.4, 0.3], text: `przedział efektu: w środku ${fmtPct(c.inCi / n, 0)} z ${fmtInt(n)}`, style: 'normal', anchor: 'left' },
      ] },
    ],
    caption,
  };
}
