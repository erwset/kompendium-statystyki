// 11.15 — scena płaska: kalendarz wdrożenia (góra), tablica zagrożeń (dół lewo), odczyt precyzji (dół prawo).
import { fmtFixed, fmtNum, fmtSigned } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec } from '../../engine/types';
import { THREATS, THREAT_TABLE, type Design, type Plan, type Result, type Threat, type Verdict } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14.8, viewWidth: 22 };

export const DESIGN_NAME: Record<Design, string> = {
  naraz: 'naraz', wstrzymana: 'wstrzymana', stopniowe: 'stopniowe', schodkowe: 'schodkowe', przelaczanie: 'przełączanie', plan: 'plan',
};
export const THREAT_NAME: Record<Threat, string> = {
  trend: 'trend', rytm: 'rytm tygodnia', sterowniki: 'sterowniki w dniu startu', sklad: 'zmiana składu', nowosc: 'efekt nowości', przeniesienie: 'przeniesienie',
};
const VERDICT: Record<Verdict, { text: string; color: Color }> = {
  usuwa: { text: 'usuwa', color: 'accent' }, nie: { text: 'nie usuwa', color: 'orangeSoft' }, nd: { text: 'nie dotyczy', color: 'neutral' },
};
export const verdictText = (v: Verdict): string => VERDICT[v].text;

const LX = -10.7;                               // lewa krawędź podpisów
// ─── kalendarz ───
export interface CalBox { top: number; bottom: number; gx0: number; gx1: number }
const CAL: CalBox = { top: 9.3, bottom: 2.2, gx0: -6.2, gx1: 10.6 };
export const CAL_SMALL: CalBox = { top: 6.4, bottom: 2.0, gx0: -6.2, gx1: 10.6 };

export function calendarActors(plans: readonly Plan[], box: CalBox = CAL, grow = 1): ActorSpec[] {
  const lanes = plans.flatMap((p, k) => p.lanes.map((l) => ({ ...l, key: `${k}-${l.key}`, aa: p.aa })));
  const T = Math.max(...plans.map((p) => p.days)), cw = (box.gx1 - box.gx0) / T;
  const laneH = Math.min(1, (box.top - box.bottom) / lanes.length), x = (t: number): number => box.gx0 + (t + 0.5) * cw;
  const cells: BlockItem[] = [], back: BlockItem[] = [], labels: LabelItem[] = [];
  const h = laneH * lanes.length, shown = Math.ceil(T * grow - 1e-9);
  for (let t = 5; t < T; t += 7) {
    const w = Math.min(2, T - t);
    back.push({ key: `we${t}`, pos: [box.gx0 + (t + w / 2) * cw, box.top - h / 2, -0.1], size: [w * cw, h + 0.3, 0.05], color: 'grid', opacity: 0.8, tags: ['weekend'] });
  }
  lanes.forEach((l, i) => {
    const y = box.top - (i + 0.5) * laneH;
    labels.push({ key: `pas-${l.key}`, pos: [LX, y, 0], text: l.label, style: 'muted', anchor: 'left', keepLit: true });
    l.cells.forEach((c, t) => {
      if (c === 'none' || t >= shown) return;
      const color: Color = c === 'on' ? 'orange' : c === 'aa' ? 'blueSoft' : 'blue';
      const what = c === 'on' ? 'nowe oświetlenie' : c === 'aa' ? 'test A/A, stare oświetlenie' : 'stare oświetlenie';
      cells.push({ key: `${l.key}-${t}`, pos: [x(t), y, 0], size: [cw * 0.82, laneH * 0.78, 0.1], color, tags: [c === 'on' ? 'nowe' : 'stare'], info: `${l.label}, dzień ${t + 1}: ${what}` });
    });
  });
  const weeks = Math.ceil(T / 7);
  labels.push({ key: 'tyg', pos: [LX, box.top + 0.4, 0], text: 'tydzień:', style: 'muted', anchor: 'left', keepLit: true });
  for (let k = 0; k < weeks; k++) {
    const isAA = plans[0].aa && k === 0;
    labels.push({ key: `t${k}`, pos: [box.gx0 + Math.min(k * 7 + 3.5, (k * 7 + T) / 2) * cw, box.top + 0.4, 0], text: isAA ? 'A/A' : `${k + 1}`, style: 'muted', keepLit: true });
  }
  return [
    { kind: 'blocks', id: 'weekendy', shape: 'box', items: back },
    { kind: 'blocks', id: 'kalendarz', shape: 'box', items: cells },
    { kind: 'labels', id: 'pasy', items: labels },
  ];
}

// ─── tablica zagrożeń ───
const TH = { title: 1.3, head: 0.4, row0: -0.6, dy: 1.3, col0: -3.1, dx: 3.0 };
export function threatActors(designs: readonly Design[]): ActorSpec[] {
  const blocks: BlockItem[] = [], labels: LabelItem[] = [
    { key: 'tytul', pos: [LX, TH.title, 0], text: 'Co usuwa projekt', style: 'title', anchor: 'left', keepLit: true }];
  THREATS.forEach((th, i) => labels.push({ key: `r-${th}`, pos: [LX, TH.row0 - i * TH.dy, 0], text: THREAT_NAME[th], anchor: 'left', keepLit: true }));
  designs.forEach((d, j) => {
    const cx = TH.col0 + j * TH.dx;
    labels.push({ key: `h-${j}`, pos: [cx, TH.head, 0], text: DESIGN_NAME[d], style: 'muted', keepLit: true });
    THREATS.forEach((th, i) => {
      const v = VERDICT[THREAT_TABLE[d][th]], y = TH.row0 - i * TH.dy;
      blocks.push({ key: `${j}-${th}`, pos: [cx, y, -0.05], size: [2.8, 1.0, 0.05], color: v.color, opacity: 0.85, tags: ['zagrozenia'], info: `${DESIGN_NAME[d]}, ${THREAT_NAME[th]}: ${v.text}` });
      labels.push({ key: `c-${j}-${th}`, pos: [cx, y, 0.1], text: v.text });
    });
  });
  return [{ kind: 'blocks', id: 'zagrozenia', shape: 'box', items: blocks }, { kind: 'labels', id: 'tablica', items: labels }];
}

// ─── odczyt precyzji ───
export interface Row { key: string; name: string; res: Result }
export interface Panel { x0: number; ax0: number; ax1: number; yTop: number; dy: number; axisY: number; above: boolean; legendY: number; legendX?: number }
export const PANEL_STEPS: Panel = { x0: 1.7, ax0: 2.2, ax1: 10.4, yTop: -2.0, dy: 1.2, axisY: -4.4, above: true, legendY: -7.0 };
export const PANEL_WIDE: Panel = { x0: LX, ax0: -3.0, ax1: 10.4, yTop: 8.8, dy: 0.9, axisY: 4.0, above: false, legendY: 1.3, legendX: 10.7 };
export const PANEL_SMALL: Panel = { x0: LX, ax0: -3.0, ax1: 10.4, yTop: 0.9, dy: 0.9, axisY: -1.6, above: false, legendY: -4.4 };
export const AX_MIN = -2, AX_MAX = 0.5;

export const rowText = (name: string, r: Result): string => `${name}: ${fmtSigned(r.est, 2)} ± ${fmtFixed((r.hi - r.lo) / 2, 2)}`;

export function panelActors(rows: readonly Row[], truth: number, P: Panel, lines: readonly string[] = [], linesY = 1.3): ActorSpec[] {
  const ax = (v: number): number => P.ax0 + ((Math.min(AX_MAX, Math.max(AX_MIN, v)) - AX_MIN) / (AX_MAX - AX_MIN)) * (P.ax1 - P.ax0);
  const labels: LabelItem[] = [], series: LineSeries[] = [], dots: BlockItem[] = [];
  lines.forEach((t, i) => labels.push({ key: `l${i}`, pos: [P.x0, linesY - i * 0.75, 0], text: t, anchor: 'left' }));
  rows.forEach((r, i) => {
    const y = P.yTop - i * P.dy;
    labels.push({ key: `n-${r.key}`, pos: P.above ? [P.x0, y + 0.45, 0] : [P.x0, y, 0], text: rowText(r.name, r.res), style: 'muted', anchor: 'left', tags: [`p-${r.key}`] });
    series.push({ key: `i-${r.key}`, points: [[ax(r.res.lo), y, 0.1], [ax(r.res.hi), y, 0.1]], color: 'accent', width: 4, tags: [`p-${r.key}`, 'przedzial'] });
    dots.push({ key: `d-${r.key}`, pos: [ax(r.res.est), y, 0.15], size: [0.26, 0.26, 0.26], color: 'accent', tags: [`p-${r.key}`, 'przedzial'], info: `${r.name}: wynik ${fmtSigned(r.res.est, 2)} ms, przedział od ${fmtSigned(r.res.lo, 2)} do ${fmtSigned(r.res.hi, 2)} ms` });
  });
  const y0 = P.axisY, y1 = P.yTop + 0.4;
  series.push({ key: 'zero', points: [[ax(0), y0, 0], [ax(0), y1, 0]], color: 'muted', width: 1 });
  series.push({ key: 'prawda', points: [[ax(truth), y0, 0.05], [ax(truth), y1, 0.05]], color: 'muted', width: 2, dashed: true, tags: ['prawda'] });
  const ticks = [-2, -1.5, -1, -0.5, 0, 0.5].map((v) => ({ t: (v - AX_MIN) / (AX_MAX - AX_MIN), label: v === -1.5 || v === -0.5 ? undefined : fmtNum(v) }));
  const legend = `przerywana: prawda ${fmtSigned(truth, 1)} ms (tylko w symulacji)`;
  const legendItems: LabelItem[] = P.legendX !== undefined
    ? [{ key: 'leg', pos: [P.legendX, P.legendY, 0], text: legend, style: 'muted', anchor: 'right', tags: ['prawda'] }]
    : [{ key: 'leg', pos: [P.x0, P.legendY, 0], text: `przerywana: prawda ${fmtSigned(truth, 1)} ms`, style: 'muted', anchor: 'left', tags: ['prawda'] },
       { key: 'leg2', pos: [P.x0, P.legendY - 0.7, 0], text: '(tylko w symulacji)', style: 'muted', anchor: 'left', tags: ['prawda'] }];
  return [
    { kind: 'axis', id: 'os-efekt', from: [P.ax0, y0, 0], to: [P.ax1, y0, 0], ticks, title: 'efekt [ms]' },
    { kind: 'lines', id: 'przedzialy', series },
    { kind: 'blocks', id: 'wyniki', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'odczyt', items: [...labels, ...legendItems] },
  ];
}

export interface StepScene { plans?: readonly Plan[]; threats?: readonly Design[]; rows: readonly Row[]; lines?: readonly string[]; truth: number; wide?: boolean; caption: string; grow?: number }
export function sceneOf(o: StepScene): SceneSpec {
  const actors: ActorSpec[] = [];
  if (o.plans?.length && !o.wide) actors.push(...calendarActors(o.plans, CAL, o.grow ?? 1));
  if (o.threats?.length) actors.push(...threatActors(o.threats));
  actors.push(...panelActors(o.rows, o.truth, o.wide ? PANEL_WIDE : PANEL_STEPS, o.wide ? [] : o.lines ?? []));
  return { camera: CAM, actors, caption: o.caption };
}

/** Mała scena (pułapki): kalendarz i przedziały pod nim, bez tablicy zagrożeń. */
export function smallSceneOf(plans: readonly Plan[], rows: readonly Row[], truth: number, caption: string): SceneSpec {
  return { camera: CAM_SMALL, actors: [...calendarActors(plans, CAL_SMALL), ...panelActors(rows, truth, PANEL_SMALL)], caption };
}
