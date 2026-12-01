/**
 * Lekcja 8.I2 — kluczowy obraz karty (pasy TOP i MIDDLE; świat bez efektu w pasie BOTTOM rysuje szablon).
 *   Kroki z małym przykładem: TOP — linie życia 8 + 8 graczy i kurtyna dnia (wygaszeni = już nie narażeni);
 *   MIDDLE — krzywe Kaplana–Meiera 8 + 8 albo „waga”: w każdym dniu z odejściem zaobserwowane odejścia 1.5 (pełny słupek)
 *   i oczekiwane (blady słupek), linia `accent` = nadwyżka narastająco.
 *   Kroki z kohortami: TOP — odeszli i urwani (pierwszy krok) albo krzywe KM kohort; MIDDLE — okna obserwacji albo O i E.
 * Pomocnik `kmPanel` służy też piaskownicy, pułapkom i zadaniom.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { BANDS, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { BUILD_A, BUILD_B, DAY, DAYS_SMALL, S_A, S_B, WINDOW_A, WINDOW_B, countEvents, kmAt, lrTable, stepPoints, type Data, type Survival } from './model';

export const COLORS: [Color, Color] = ['blue', 'orange'];
export const SOFT: [Color, Color] = ['blueSoft', 'orangeSoft'];
const SMALL_ROWS = lrTable(S_A, S_B);
export const EVENT_DAYS = SMALL_ROWS.map((r) => r.time);

// ───────────────────────────── krzywe KM ─────────────────────────────

export interface KmCurve {
  key: string;
  s: Survival;
  color: Color;
  opacity?: number;
}
/** Najdłuższa obserwacja grupy (dni). */
export const lastObs = (s: Survival): number => s.times.reduce((m, t) => Math.max(m, t), 0);
/** Odsetek z krzywej w dniu `day` albo „—”, gdy nikt z grupy nie jest obserwowany tak długo (0 narażonych). */
export function survText(s: Survival, day: number, name: string): string {
  if (s.times.some((t) => t >= day)) return fmtPct(kmAt(s, day));
  return `— (${name} obserwowana najwyżej ${fmtFixed(lastObs(s), 1)} dnia)`;
}

/** Krzywe Kaplana–Meiera w pasie: oś dni (dół), oś odsetka (lewo), krzywe schodkowe. */
export function kmPanel(id: string, curves: KmCurve[], band: Band, end: number, o: { axisTitle?: string; mark?: number; left?: number } = {}): { actors: ActorSpec[]; x: (d: number) => number; y: (s: number) => number } {
  const left = o.left ?? 1.3;
  const axisY = band.y0 + 0.9;
  const x = linearScale([0, end], [band.x0 + left, band.x1]);
  const y = linearScale([0, 1], [axisY + 0.15, band.y1 - 0.25]);
  const z = (p: [number, number]): Vec3 => [x(p[0]), y(p[1]), 0.05];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${id}-os-x`, from: [x(0), axisY, 0], to: [x(end), axisY, 0], ticks: axisTicks([0, end], 4, fmtInt), title: o.axisTitle ?? 'dni od pierwszej sesji' },
    { kind: 'axis', id: `${id}-os-y`, from: [x(0), y(0), 0], to: [x(0), y(1), 0], ticks: [{ t: 0, label: '0%' }, { t: 0.5, label: '50%' }, { t: 1, label: '100%' }], tickDir: [-1, 0, 0] },
    // Każda krzywa kończy się na najdłuższej obserwacji swojej grupy — dalej jest nieokreślona (0 narażonych).
    { kind: 'lines', id: `${id}-krzywe`, series: curves.map((c) => ({ key: c.key, points: stepPoints(c.s, Math.min(end, lastObs(c.s))).map(z), color: c.color, width: 3, opacity: c.opacity ?? 1, tags: [c.key] })) },
  ];
  if (o.mark !== undefined) actors.push({ kind: 'lines', id: `${id}-dzien`, series: [{ key: 'm', points: [[x(o.mark), axisY, 0.02], [x(o.mark), y(1), 0.02]], color: 'muted', dashed: true, width: 1 }] });
  return { actors, x, y };
}

// ───────────────────────────── mały przykład ─────────────────────────────

export interface SmallView {
  /** Dzień kurtyny (null — bez kurtyny). */
  cut: number | null;
  /** Krzywe KM w pasie MIDDLE (krycie 0…1). */
  km: number;
  /** Ile dni „wagi” widać (0…liczba dni z odejściem, ułamek = słupek w trakcie wzrostu). */
  bars: number;
  /** Krycie linii nadwyżki. */
  excess: number;
}

const top = BANDS.top;
const mid = BANDS.middle;
const LEFT = 1.3;
const xs = linearScale([0, DAYS_SMALL], [top.x0 + LEFT, top.x1]);
const UNIT = 0.75; // jeden gracz w „wadze”

function atRisk(day: number): [number, number] {
  return [S_A.times.filter((t) => t >= day).length, S_B.times.filter((t) => t >= day).length];
}

export function smallScene(v: SmallView): ActorSpec[] {
  const axisY = top.y0 + 0.9;
  const rows = 16;
  const pitch = (top.y1 - 0.45 - (axisY + 0.3)) / (rows + 0.6);
  const series: LineSeries[] = [];
  const balls: BlockItem[] = [];
  const names: LabelItem[] = [];
  [S_A, S_B].forEach((s, g) => {
    s.times.forEach((t, i) => {
      const row = g * 8 + i;
      const yy = top.y1 - 0.45 - (row + (g === 1 ? 0.6 : 0)) * pitch;
      const gone = v.cut !== null && t < v.cut;
      const op = gone ? 0.25 : 1;
      series.push({ key: `z${g}-${i}`, points: [[xs(0), yy, 0], [xs(t), yy, 0]], color: COLORS[g], width: 2, opacity: op, tags: [`grupa${g}`] });
      if (s.events[i] === 1) balls.push({ key: `o${g}-${i}`, pos: [xs(t), yy, 0.05], size: 0.2, color: 'accent', opacity: op, tags: ['odejscie'] });
      else series.push({ key: `u${g}-${i}`, points: [[xs(t), yy - pitch * 0.4, 0], [xs(t), yy + pitch * 0.4, 0]], color: 'ink', width: 2, opacity: op, tags: ['urwanie'] });
    });
    const yMid = top.y1 - 0.45 - (g * 8 + 3.5 + (g === 1 ? 0.6 : 0)) * pitch;
    names.push({ key: `n${g}`, pos: [top.x0, yMid, 0], text: g === 0 ? BUILD_A : BUILD_B, style: 'title', color: COLORS[g], anchor: 'left', keepLit: true });
  });
  const cutX = xs(v.cut ?? 0);
  const [nA, nB] = atRisk(v.cut ?? 0);
  names.push({ key: 'kurtyna', pos: [top.x0 + LEFT, top.y1 - 0.12, 0], text: `dzień ${fmtInt(v.cut ?? 0)}: narażeni ${fmtInt(nA)} + ${fmtInt(nB)}`, style: 'normal', anchor: 'left', opacity: v.cut === null ? 0 : 1 });

  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'male-os', from: [xs(0), axisY, 0], to: [xs(DAYS_SMALL), axisY, 0], ticks: axisTicks([0, DAYS_SMALL], 4, fmtInt), title: 'dni od pierwszej sesji' },
    { kind: 'lines', id: 'male-linie', series },
    { kind: 'blocks', id: 'male-odejscia', shape: 'sphere', items: balls },
    { kind: 'lines', id: 'male-kurtyna', series: [{ key: 'k', points: [[cutX, axisY, 0.1], [cutX, top.y1 - 0.3, 0.1]], color: 'ink', dashed: true, width: 2, opacity: v.cut === null ? 0 : 1 }] },
    { kind: 'labels', id: 'male-podpisy', items: names },
  ];

  // MIDDLE: krzywe KM (krok 2) albo waga (kroki 3–5)
  const km = kmPanel('male-km', [{ key: 'kmA', s: S_A, color: 'blue', opacity: v.km }, { key: 'kmB', s: S_B, color: 'orange', opacity: v.km }], mid, DAYS_SMALL, { left: LEFT, axisTitle: '' });
  const kmActors = km.actors.filter((a) => a.id === 'male-km-krzywe');
  actors.push(...kmActors);
  const base = mid.y0 + 0.35;
  const bars: BlockItem[] = [];
  let cum = 0;
  const pts: Vec3[] = [[xs(0), base, 0.1]];
  SMALL_ROWS.forEach((r, k) => {
    const grow = Math.max(0, Math.min(1, v.bars - k));
    const hO = Math.max(0.001, r.eventsA * UNIT * grow);
    const hE = Math.max(0.001, r.expectedA * UNIT * grow);
    bars.push(
      { key: `wo${k}`, pos: [xs(r.time) - 0.13, base + hO / 2, 0], size: [0.24, hO, 0.1], color: 'blue', opacity: grow > 0 ? 1 : 0, tags: ['zaobserwowane'], info: `dzień ${fmtInt(r.time)}: odeszło z ${BUILD_A} ${fmtInt(r.eventsA)}` },
      { key: `we${k}`, pos: [xs(r.time) + 0.13, base + hE / 2, 0], size: [0.24, hE, 0.1], color: 'blueSoft', opacity: grow > 0 ? 0.9 : 0, tags: ['oczekiwane'], info: `dzień ${fmtInt(r.time)}: oczekiwane ${fmtFixed(r.expectedA, 3)}` },
    );
    cum += r.eventsA - r.expectedA;
    pts.push([xs(r.time), base + cum * UNIT, 0.1]);
  });
  const end = pts[pts.length - 1];
  const showBars = v.bars > 0 ? 1 : 0;
  actors.push(
    { kind: 'blocks', id: 'waga-slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'waga-linie', series: [
      { key: 'baza', points: [[xs(0), base, 0], [xs(DAYS_SMALL), base, 0]], color: 'grid', width: 1, opacity: showBars },
      { key: 'nadwyzka', points: pts, color: 'accent', width: 3, opacity: v.excess, tags: ['nadwyzka'] },
    ] },
    { kind: 'labels', id: 'waga-podpisy', items: [
      { key: 'leg', pos: [top.x0, mid.y1 - 0.1, 0], text: `pełne: odeszli z ${BUILD_A} · blade: oczekiwane`, style: 'muted', anchor: 'left', opacity: showBars },
      { key: 'kmleg', pos: [top.x0, mid.y1 - 0.1, 0], text: `przetrwanie: ${BUILD_A} niebieska, ${BUILD_B} pomarańczowa`, style: 'muted', anchor: 'left', opacity: v.km > 0 && showBars === 0 ? v.km : 0 },
      { key: 'nad', pos: [end[0], end[1] + 0.35, 0.1], text: `nadwyżka ${fmtFixed(cum, 3)}`, style: 'value', color: 'accent', anchor: 'right', opacity: v.excess, tags: ['nadwyzka'] },
    ] },
  );
  return actors;
}

// ───────────────────────────── kohorty ─────────────────────────────

/** Pierwszy krok: odeszli i urwani w obu kohortach (TOP) oraz okna obserwacji (MIDDLE). */
export function cohortIntro(d: Data): ActorSpec[] {
  const groups = [d.a, d.b];
  const w = top.x1 - top.x0 - 0.2;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  groups.forEach((s, g) => {
    const n = s.times.length;
    const dead = countEvents(s);
    const yy = top.y1 - 1.0 - g * 2.1;
    const wd = (dead / n) * w;
    const wc = w - wd;
    items.push(
      { key: `od${g}`, pos: [top.x0 + wd / 2, yy, 0], size: [Math.max(wd, 0.001), 0.7, 0.1], color: COLORS[g], info: `odeszło ${fmtInt(dead)}` },
      { key: `ur${g}`, pos: [top.x0 + wd + wc / 2, yy, 0], size: [Math.max(wc, 0.001), 0.7, 0.1], color: SOFT[g], info: `urwanych ${fmtInt(n - dead)}` },
    );
    labels.push({ key: `t${g}`, pos: [top.x0, yy + 0.65, 0], text: `${g === 0 ? BUILD_A : BUILD_B}: odeszło ${fmtInt(dead)} (${fmtPct(dead / n, 1)}), urwanych ${fmtInt(n - dead)}`, style: 'normal', color: COLORS[g], anchor: 'left', keepLit: true });
  });
  const x = linearScale([0, WINDOW_A], [mid.x0 + 0.2, mid.x1 - 0.2]);
  const axisY = mid.y0 + 0.9;
  const windows: LineSeries[] = [WINDOW_A, WINDOW_B].map((wnd, g) => ({ key: `okno${g}`, points: [[x(0), axisY + 1.6 - g * 0.7, 0], [x(wnd), axisY + 1.6 - g * 0.7, 0]], color: COLORS[g], width: 6 }));
  [WINDOW_A, WINDOW_B].forEach((wnd, g) => labels.push({ key: `w${g}`, pos: [x(0), axisY + 1.6 - g * 0.7 + 0.3, 0], text: `${g === 0 ? BUILD_A : BUILD_B}: okno ${fmtInt(wnd)} dni`, style: 'normal', color: COLORS[g], anchor: 'left' }));
  return [
    { kind: 'blocks', id: 'kohorty-paski', shape: 'box', items },
    { kind: 'axis', id: 'kohorty-os', from: [x(0), axisY, 0], to: [x(WINDOW_A), axisY, 0], ticks: axisTicks([0, WINDOW_A], 4, fmtInt), title: 'dni od premiery buildu' },
    { kind: 'lines', id: 'kohorty-okna', series: windows },
    { kind: 'labels', id: 'kohorty-podpisy', items: labels },
  ];
}

/** Kroki z wynikiem kohort: krzywe KM (TOP) i zaobserwowane kontra oczekiwane w obu grupach (MIDDLE). */
export function cohortResult(d: Data, oe: { oA: number; eA: number; oB: number; eB: number }): ActorSpec[] {
  const km = kmPanel('kohorty-km', [{ key: 'kmA', s: d.a, color: 'blue' }, { key: 'kmB', s: d.b, color: 'orange' }], top, WINDOW_A, { mark: DAY, left: 1.7 });
  const sA = kmAt(d.a, DAY);
  const sB = kmAt(d.b, DAY);
  const labels: LabelItem[] = [
    { key: 'd7', pos: [km.x(DAY) + 0.15, top.y1 - 0.12, 0], text: `dzień ${fmtInt(DAY)}: ${fmtPct(sA)} i ${fmtPct(sB)}`, style: 'normal', anchor: 'left' },
  ];
  const max = Math.max(oe.oA, oe.eA, oe.oB, oe.eB);
  const w = 6;
  const x0 = mid.x0 + 0.9;
  const items: BlockItem[] = [];
  const rows: Array<[number, number]> = [[oe.oA, oe.eA], [oe.oB, oe.eB]];
  rows.forEach(([o, e], g) => {
    const yy = mid.y1 - 0.75 - g * 1.4;
    const lo = (o / max) * w;
    const le = (e / max) * w;
    items.push(
      { key: `o${g}`, pos: [x0 + lo / 2, yy + 0.2, 0], size: [lo, 0.32, 0.1], color: COLORS[g], info: `zaobserwowane ${fmtInt(o)}` },
      { key: `e${g}`, pos: [x0 + le / 2, yy - 0.2, 0], size: [le, 0.32, 0.1], color: SOFT[g], info: `oczekiwane ${fmtFixed(e, 1)}` },
    );
    labels.push(
      { key: `g${g}`, pos: [mid.x0, yy, 0], text: g === 0 ? BUILD_A : BUILD_B, style: 'title', color: COLORS[g], anchor: 'left', keepLit: true },
      { key: `oe${g}`, pos: [x0 + Math.max(lo, le) + 0.2, yy, 0], text: `${fmtInt(o)} / ${fmtFixed(e, 1)}`, style: 'value', color: COLORS[g], anchor: 'left' },
    );
  });
  return [
    ...km.actors,
    { kind: 'blocks', id: 'oe-slupki', shape: 'box', items },
    { kind: 'labels', id: 'kohorty-wynik', items: labels },
  ];
}
