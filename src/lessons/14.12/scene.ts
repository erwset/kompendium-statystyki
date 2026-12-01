/**
 * 14.12 — sceny: po lewej oś „wynik modelu” (klocki 20 graczy albo dwa dzwony), po prawej kwadrat ROC,
 * w krokach 6–8 i w piaskownicy obok kwadrat precyzja–czułość. Tabela pomyłek w rogu.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { normalPdf } from '../../stats/prob';
import { CHURNED, COLUMNS, D_RATE, D_THR, LEAVERS, N0, N1, SCORES, STAYERS, type Bells, type Calls, type Counts, type Curve } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 23, viewWidth: 24 };
export const fr = (x: number): string => fmtFixed(x, D_RATE);
export const ft = (x: number): string => fmtFixed(x, D_THR);

// ── lewy panel ──
const AX_X = -8.5, Y0 = -9, Y1 = 7, COL_L = -7.0, COL_S = -4.8, THR_END = -4.3, BELL_W = 4;
const uY = (u: number): number => Y0 + u * (Y1 - Y0);

// ── kwadraty ──
export interface Box { x0: number; y0: number; size: number }
export const ROC_BIG: Box = { x0: -1.5, y0: -8.6, size: 11 };
export const ROC_SMALL: Box = { x0: -3.2, y0: -8.6, size: 6.6 };
export const PR_BOX: Box = { x0: 4.8, y0: -8.6, size: 6.6 };
const at = (b: Box, x: number, y: number, z = 0.1): Vec3 => [b.x0 + x * b.size, b.y0 + y * b.size, z];

export type Left =
  | { kind: 'blocks' }
  | { kind: 'hist'; leave: readonly number[]; stay: readonly number[] }
  | { kind: 'bells'; bells: Bells; zLo: number; zHi: number };
export const bellsLeft = (bells: Bells): Left => ({ kind: 'bells', bells, zLo: -3.2, zHi: bells.mu + 3.2 * bells.sd });
/** Położenie na osi lewego panelu (0…1) dla wyniku z: w trybie klocków wynik to już szansa 0…1. */
export const uOf = (left: Left, z: number): number => (left.kind === 'bells' ? (z - left.zLo) / (left.zHi - left.zLo) : z);

export interface Extra { key: string; curve: Curve; color: Color; dashed?: boolean }
export interface PlotSpec {
  left: Left;
  /** Próg: położenie 0…1 na osi lewego panelu i podpis. */
  threshold?: { u: number; label: string };
  roc: { box: Box; curve?: Curve; dot?: [number, number]; fill?: boolean; extra?: Extra[]; labels?: LabelItem[] };
  pr?: { curve?: Curve; dot?: [number, number]; base: number };
  pairs?: boolean;
  table?: OverlaySpec;
  caption: string;
}

const leftAxis = (left: Left): ActorSpec => ({
  kind: 'axis', id: 'os-wyniku', from: [AX_X, Y0, 0], to: [AX_X, Y1, 0], tickDir: [-1, 0, 0], title: 'wynik modelu',
  ticks: left.kind !== 'bells' ? [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => ({ t: v, label: fmtNum(v, 1) })) : [{ t: 0 }, { t: 1 }],
});

function playerBlocks(): BlockItem[] {
  return SCORES.map((s, i) => {
    const left = CHURNED[i] === 1;
    return { key: `g${i}`, pos: [left ? COL_L : COL_S, uY(s), 0], size: [0.55, 0.3, 0.2], color: left ? 'orange' : 'blue', tags: [left ? 'odeszli' : 'zostali'],
      info: `gracz ${fmtInt(i + 1)}: wynik ${ft(s)}, ${left ? 'odszedł' : 'został'}` };
  });
}

function bellSeries(left: Extract<Left, { kind: 'bells' }>): LineSeries[] {
  const pts = (mu: number, sd: number): Vec3[] => Array.from({ length: 41 }, (_, k) => {
    const z = left.zLo + ((left.zHi - left.zLo) * k) / 40;
    return [AX_X + 0.15 + BELL_W * (normalPdf(z, mu, sd) / normalPdf(mu, mu, sd)), uY(uOf(left, z)), 0] as Vec3;
  });
  return [
    { key: 'zostajacy', points: pts(0, 1), color: 'blue', width: 3, tags: ['zostali'] },
    { key: 'odchodzacy', points: pts(left.bells.mu, left.bells.sd), color: 'orange', width: 3, tags: ['odeszli'] },
  ];
}

/** Zarys histogramu wyników (słupki co 1 / liczba przedziałów, każdy zarys w swojej skali). */
function histSeries(left: Extract<Left, { kind: 'hist' }>): LineSeries[] {
  const pts = (h: readonly number[]): Vec3[] => {
    const top = Math.max(...h, 1e-9), out: Vec3[] = [];
    h.forEach((v, k) => {
      const x = AX_X + 0.15 + BELL_W * (v / top);
      out.push([x, uY(k / h.length), 0], [x, uY((k + 1) / h.length), 0]);
    });
    return out;
  };
  return [
    { key: 'zostajacy', points: pts(left.stay), color: 'blue', width: 3, tags: ['zostali'] },
    { key: 'odchodzacy', points: pts(left.leave), color: 'orange', width: 3, tags: ['odeszli'] },
  ];
}

function pairSeries(): LineSeries[] {
  const out: LineSeries[] = [];
  LEAVERS.forEach((v, i) => STAYERS.forEach((s, j) => {
    const won = v > s;
    out.push({ key: `p${i}-${j}`, points: [[COL_L + 0.3, uY(v), 0.05], [COL_S - 0.3, uY(s), 0.05]], color: won ? 'orange' : 'muted', width: 1, opacity: won ? 0.45 : 0.9, tags: [won ? 'wygrana' : 'przegrana'] });
  }));
  return out;
}

function squareAxes(id: string, b: Box, xTitle: string, yTitle: string): ActorSpec[] {
  const half = [{ t: 0, label: '0' }, { t: 0.5, label: fmtNum(0.5) }, { t: 1, label: '1' }];
  return [
    { kind: 'axis', id: `${id}-x`, from: at(b, 0, 0, 0), to: at(b, 1, 0, 0), ticks: half, tickDir: [0, -1, 0], title: xTitle, grid: { dir: [0, 1, 0], length: b.size } },
    { kind: 'axis', id: `${id}-y`, from: at(b, 0, 0, 0), to: at(b, 0, 1, 0), ticks: [{ t: 0 }, half[1], half[2]], tickDir: [-1, 0, 0], title: yTitle, grid: { dir: [1, 0, 0], length: b.size } },
  ];
}

const poly = (b: Box, xs: readonly number[], ys: readonly number[], z = 0.1): Vec3[] => xs.map((x, k) => at(b, x, ys[k], z));

export function plotScene(p: PlotSpec): SceneSpec {
  const b = p.roc.box;
  const actors: ActorSpec[] = [leftAxis(p.left)];
  if (p.left.kind === 'blocks') actors.push({ kind: 'blocks', id: 'gracze', shape: 'box', items: playerBlocks() });
  else actors.push({ kind: 'lines', id: 'dzwony', series: p.left.kind === 'bells' ? bellSeries(p.left) : histSeries(p.left) });
  actors.push({ kind: 'labels', id: 'kolumny', items: [
    { key: 'l', pos: [COL_L - 0.2, Y1 + 0.25, 0], text: p.left.kind !== 'bells' ? 'odeszli' : 'odchodzą', style: 'muted', color: 'orange' },
    { key: 's', pos: [COL_S + 1, Y1 + 0.25, 0], text: p.left.kind !== 'bells' ? 'zostali' : 'zostają', style: 'muted', color: 'blue' },
  ] });
  if (p.pairs) actors.push({ kind: 'lines', id: 'pary', series: pairSeries() });
  if (p.threshold) {
    const y = uY(p.threshold.u);
    actors.push(
      { kind: 'lines', id: 'prog', series: [{ key: 'p', points: [[AX_X - 0.3, y, 0.15], [THR_END, y, 0.15]], color: 'accent', width: 3, tags: ['prog'] }] },
      { kind: 'labels', id: 'prog-podpis', items: [{ key: 'p', pos: [THR_END - 0.4, p.threshold.u > 0.85 ? y - 0.55 : y + 0.45, 0.15], text: p.threshold.label, style: 'normal', color: 'accent', anchor: 'right', tags: ['prog'] }] },
    );
  }
  actors.push(...squareAxes('roc', b, 'odsetek fałszywych alarmów', 'czułość'));
  actors.push({ kind: 'lines', id: 'przekatna', series: [{ key: 'd', points: [at(b, 0, 0), at(b, 1, 1)], color: 'muted', width: 2, dashed: true, tags: ['przekatna'] }] });
  if (p.roc.fill) {
    const w = 1 / N0;
    actors.push({ kind: 'blocks', id: 'pole', shape: 'box', items: COLUMNS.map((h, k) => {
      const hh = h / N1, c = at(b, (k + 0.5) * w, hh / 2, -0.05);
      return { key: `k${k}`, pos: c, size: [w * b.size, hh * b.size, 0.02], color: 'orangeSoft', opacity: 0.7, tags: ['pole'], info: `kolumna ${fmtInt(k + 1)}: wysokość ${fmtInt(h)} / ${fmtInt(N1)}` };
    }) });
  }
  if (p.roc.extra?.length) actors.push({ kind: 'lines', id: 'roc-inne', series: p.roc.extra.map((e) => ({ key: e.key, points: poly(b, e.curve.fpr, e.curve.tpr, 0.08), color: e.color, width: 2, dashed: e.dashed, tags: [e.key] })) });
  if (p.roc.curve) actors.push({ kind: 'lines', id: 'roc', series: [{ key: 'r', points: poly(b, p.roc.curve.fpr, p.roc.curve.tpr), color: 'orange', width: 3, tags: ['roc'] }] });
  if (p.roc.dot) actors.push({ kind: 'blocks', id: 'roc-punkt', shape: 'sphere', items: [{ key: 'd', pos: at(b, p.roc.dot[0], p.roc.dot[1], 0.2), size: [0.35, 0.35, 0.35], color: 'accent', tags: ['prog'],
    info: `odsetek fałszywych alarmów ${fr(p.roc.dot[0])}, czułość ${fr(p.roc.dot[1])}` }] });
  if (p.roc.labels?.length) actors.push({ kind: 'labels', id: 'roc-podpisy', items: p.roc.labels.map((l) => ({ ...l, pos: at(b, l.pos[0], l.pos[1], 0.2) })) });
  if (p.pr) {
    actors.push(...squareAxes('pr', PR_BOX, 'czułość', 'precyzja'));
    actors.push({ kind: 'lines', id: 'pr-baza', series: [{ key: 'b', points: [at(PR_BOX, 0, p.pr.base), at(PR_BOX, 1, p.pr.base)], color: 'muted', width: 2, dashed: true, tags: ['baza'] }] });
    if (p.pr.curve) actors.push({ kind: 'lines', id: 'pr', series: [{ key: 'r', points: poly(PR_BOX, p.pr.curve.fpr, p.pr.curve.tpr), color: 'orange', width: 3, tags: ['pr'] }] });
    if (p.pr.dot) actors.push({ kind: 'blocks', id: 'pr-punkt', shape: 'sphere', items: [{ key: 'd', pos: at(PR_BOX, p.pr.dot[0], p.pr.dot[1], 0.2), size: [0.35, 0.35, 0.35], color: 'accent', tags: ['prog'],
      info: `czułość ${fr(p.pr.dot[0])}, precyzja ${fr(p.pr.dot[1])}` }] });
  }
  return { camera: CAM, actors, overlays: p.table ? [p.table] : undefined, caption: p.caption };
}

/** Krzywa ROC jako „krzywa” w układzie PR: x = czułość, y = precyzja (pola Curve: fpr → x, tpr → y). */
export function prCurve(roc: Curve, prec: (tpr: number, fpr: number) => number): Curve {
  const x: number[] = [], y: number[] = [];
  roc.tpr.forEach((t, k) => {
    if (t <= 0) return;
    const v = prec(t, roc.fpr[k]);
    if (Number.isFinite(v)) { x.push(t); y.push(v); }
  });
  return { fpr: x, tpr: y };
}

/** Tabela pomyłek 20 graczy przy progu. */
export function countsTable(c: Counts, t: number, auc?: number): OverlaySpec {
  return {
    kind: 'table', id: 'tabela', placement: 'corner', title: auc === undefined ? `Próg ${ft(t)}` : `Próg ${ft(t)} · AUC ${fr(auc)}`,
    columns: ['odeszli', 'zostali'],
    rows: [
      { header: 'wskazani', cells: [{ text: fmtInt(c.tp), tag: 'odeszli' }, { text: fmtInt(c.fp), tag: 'zostali' }] },
      { header: 'pominięci', cells: [{ text: fmtInt(c.fn) }, { text: fmtInt(c.tn) }] },
      { header: 'część wskazanych', cells: [{ text: `czułość ${fr(c.tp / N1)}`, strong: true }, { text: `fałszywe ${fr(c.fp / N0)}`, strong: true }] },
    ],
  };
}

/** Tabela pomyłek na 100 000 graczy przy czułości 0,5. */
export function callsTable(c: Calls, prev: string, auc: number, ap?: number): OverlaySpec {
  return {
    kind: 'table', id: 'tabela', placement: 'corner', title: `${fmtInt(c.leavers + c.stayers)} graczy, odchodzi ${prev}`,
    columns: ['odchodzą', 'zostają'],
    rows: [
      { header: 'telefon', cells: [{ text: fmtInt(c.tp), tag: 'odeszli' }, { text: fmtInt(c.fp), tag: 'zostali' }] },
      { header: 'bez telefonu', cells: [{ text: fmtInt(c.leavers - c.tp) }, { text: fmtInt(c.stayers - c.fp) }] },
      { header: 'precyzja', cells: [{ text: fr(c.precision), strong: true }, { text: '' }] },
      ap === undefined ? { header: 'AUC', cells: [{ text: fr(auc) }, { text: '' }] } : { header: 'AUC · średnia precyzja', cells: [{ text: fr(auc) }, { text: fr(ap) }] },
    ],
  };
}
