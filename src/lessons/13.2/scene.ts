/** Lekcja 13.2 — scena płaska: góra — oś efektu z pasami decyzji, dół — karta planu i „co zrobi ten plan”. */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, plural } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, ColorRole, LabelItem, SceneSpec } from '../../engine/types';
import { AXIS_HI, AXIS_LO, type DecisionId, DECISIONS, LOAD_MARGIN_S, type PlanNumbers, type Probs } from './model';

// Kroki i piaskownica 684 × 631 px; pułapki 667 × 450 px (sama oś); zadania 624 × 470 px (sama oś).
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_TOP: CameraSpec = { mode: 'ortho', position: [0, 3.7, 20], target: [0, 3.7, 0], viewHeight: 14.84, viewWidth: 22 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 3.7, 20], target: [0, 3.7, 0], viewHeight: 16.57, viewWidth: 22 };

const X_LO = -9.5, X_HI = 9.5;
export const xOf = (v: number): number => X_LO + ((v - AXIS_LO) / (AXIS_HI - AXIS_LO)) * (X_HI - X_LO);
const clampV = (v: number): number => Math.min(AXIS_HI, Math.max(AXIS_LO, v));
const Y_AX = 1, BAND_TOP = 6.6, Y_NAME = 7.2, Y_MIDNAME = 8, Y_LINE_TOP = 8.7, Y_LINELABEL = 9.3;

export const DECISION_NAME: Record<DecisionId, string> = { wydajemy: 'wydajemy', 'za-mala': 'za mała', nierozstrz: 'nierozstrzygnięty', brak: 'brak ważnej poprawy' };
const DECISION_SHORT: Record<DecisionId, string> = { wydajemy: 'wydajemy', 'za-mala': 'za mała', nierozstrz: 'nierozstrz.', brak: 'brak' };
export const DECISION_COLOR: Record<DecisionId, ColorRole> = { wydajemy: 'orange', 'za-mala': 'orangeSoft', nierozstrz: 'neutral', brak: 'blue' };
const BAND_OPACITY: Record<DecisionId, number> = { wydajemy: 0.22, 'za-mala': 0.4, nierozstrz: 0.3, brak: 0.18 };

/** Efekt na godzinę ze znakiem: „−0,5/h”. */
export const fmtEffect = (v: number): string => `${Math.abs(v) < 1e-9 ? '0' : fmtSigned(v, 1)}/h`;
export const fmtProb = (p: number): string => fmtPct(p, 1);
export const fmtSe = (v: number): string => fmtFixed(v, 3);
export const fmtWidth = (v: number): string => fmtFixed(v, 3);
export const fmtMde = (v: number): string => fmtFixed(v, 2);
export const fmtThr = (v: number): string => fmtFixed(v, 1);
export const fmtEdge = (v: number): string => fmtFixed(v, 2);
/** Punkty procentowe z odmianą: „±5 punktów procentowych”, „±0,8 punktu procentowego”. */
export const fmtPP = (v: number): string => `${fmtNum(v, 1)} ${plural(Number(fmtNum(v, 1).replace(',', '.')), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')}`;
export const fmtWeeks = (w: number): string => fmtCount(w, 'tydzień', 'tygodnie', 'tygodni');

export interface Segment { key: string; length: number; y: number; text: string; color: ColorRole }
export interface Interval { key: string; lo: number; hi: number; est: number; color: ColorRole; opacity?: number }
export interface TopOpts {
  plan: PlanNumbers;
  /** Postęp rysowania pasów decyzji (0 = brak pasów, 1 = pełne). */
  bands: number;
  threshold: boolean;
  segments?: Segment[];
  intervals?: Interval[];
  /** Podpis przy pojedynczym przedziale (pułapka 3). */
  intervalLabel?: string;
}

export function topActors(o: TopOpts): ActorSpec[] {
  const { plan } = o, thr = plan.threshold;
  const ticks = [-2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1].map((v) => ({ t: (v - AXIS_LO) / (AXIS_HI - AXIS_LO), label: Math.abs(v) < 1e-9 ? '0' : fmtSigned(v, 1).replace('+', '') }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-efekt', from: [X_LO, Y_AX, 0], to: [X_HI, Y_AX, 0], ticks, title: 'różnica build 1.7 − build 1.6 [przycięcia na godzinę]' },
  ];
  const lines: { key: string; points: [number, number, number][]; color: ColorRole; width: number; dashed?: boolean; tags: string[] }[] = [
    { key: 'zero', points: [[xOf(0), Y_AX, 0.1], [xOf(0), Y_LINE_TOP, 0.1]], color: 'neutral', width: 2, tags: ['zero'] },
  ];
  const labels: LabelItem[] = [{ key: 'zero', pos: [xOf(0) + 0.15, Y_LINELABEL, 0.3], text: 'bez zmiany', style: 'muted', anchor: 'left', tags: ['zero'] }];
  if (o.threshold) {
    lines.push({ key: 'prog', points: [[xOf(-thr), Y_AX, 0.1], [xOf(-thr), Y_LINE_TOP, 0.1]], color: 'accent', width: 3, tags: ['prog'] });
    labels.push({ key: 'prog', pos: [xOf(-thr) - 0.15, Y_LINELABEL, 0.3], text: 'próg ważności', style: 'normal', color: 'accent', anchor: 'right', tags: ['prog'] });
  }
  if (o.bands > 0) {
    const h = Math.max(0.001, (BAND_TOP - Y_AX) * o.bands), yc = Y_AX + h / 2;
    const parts: { id: DecisionId; from: number; to: number }[] = [{ id: 'wydajemy', from: AXIS_LO, to: plan.a }];
    if (plan.middle) parts.push({ id: plan.middle, from: plan.a, to: plan.b });
    parts.push({ id: 'brak', from: plan.b, to: AXIS_HI });
    actors.push({ kind: 'blocks', id: 'pasy', shape: 'box', items: parts.map((p): BlockItem => ({
      key: p.id === 'wydajemy' || p.id === 'brak' ? p.id : 'srodek', pos: [(xOf(p.from) + xOf(p.to)) / 2, yc, -0.3], size: [Math.max(0.001, xOf(p.to) - xOf(p.from)), h, 0.05],
      color: DECISION_COLOR[p.id], opacity: BAND_OPACITY[p.id], tags: ['pas', p.id],
      info: `${DECISION_NAME[p.id]}: oszacowanie od ${fmtEdge(p.from)} do ${fmtEdge(p.to)}`,
    })) });
    for (const p of parts) {
      const mid = p.id !== 'wydajemy' && p.id !== 'brak';
      labels.push({ key: mid ? 'pas-srodek' : `pas-${p.id}`, pos: [(xOf(p.from) + xOf(p.to)) / 2, mid ? Y_MIDNAME : Y_NAME, 0.3], text: DECISION_NAME[p.id], style: 'normal', color: DECISION_COLOR[p.id], opacity: o.bands, tags: ['pas', p.id] });
    }
  }
  for (const s of o.segments ?? []) {
    lines.push({ key: s.key, points: [[xOf(0), s.y, 0.2], [xOf(-s.length), s.y, 0.2]], color: s.color, width: 4, tags: [s.key] });
    labels.push({ key: s.key, pos: [xOf(-s.length) - 0.25, s.y, 0.3], text: s.text, style: 'value', color: s.color, anchor: 'right', tags: [s.key] });
  }
  const iv = o.intervals ?? [];
  if (iv.length) {
    const y0 = 1.6, step = iv.length > 1 ? Math.min(0.9, 4.6 / (iv.length - 1)) : 0;
    const yOf = (i: number): number => (iv.length === 1 ? 3.6 : y0 + i * step);
    actors.push(
      { kind: 'lines', id: 'przedzialy', series: iv.map((v, i) => ({ key: v.key, points: [[xOf(clampV(v.lo)), yOf(i), 0.25], [xOf(clampV(v.hi)), yOf(i), 0.25]], color: v.color, width: 3, opacity: v.opacity ?? 1, tags: ['przedzial'] })) },
      { kind: 'blocks', id: 'oszacowania', shape: 'sphere', items: iv.map((v, i): BlockItem => ({ key: v.key, pos: [xOf(clampV(v.est)), yOf(i), 0.3], size: [0.22, 0.22, 0.22], color: v.color, opacity: v.opacity ?? 1, tags: ['przedzial'],
        info: `oszacowanie ${fmtFixed(v.est, 2)}, przedział od ${fmtFixed(v.lo, 2)} do ${fmtFixed(v.hi, 2)}` })) },
    );
    if (o.intervalLabel && iv.length === 1) {
      const x = xOf(clampV(iv[0].est));
      labels.push({ key: 'przedzial', pos: [x, 3.6 + 0.6, 0.3], text: o.intervalLabel, style: 'value', color: iv[0].color, anchor: x > 0 ? 'right' : 'left', tags: ['przedzial'] });
    }
  }
  actors.push({ kind: 'lines', id: 'linie', series: lines }, { kind: 'labels', id: 'podpisy-gora', items: labels });
  return actors;
}

/** Czy jakiś przedział wychodzi poza oś (rysowany przycięty). */
export const anyClipped = (iv: readonly Interval[]): boolean => iv.some((v) => v.lo < AXIS_LO || v.hi > AXIS_HI);

// ── karta planu ──
export const FIELD_NAMES = ['pytanie', 'metryka główna', 'jednostka', 'porównanie', 'okno', 'próg i decyzja', 'zabezpieczenie', 'sprawdziany'] as const;
export interface CardOpts { weeks: number; n: number; threshold: number; rule: boolean; extend?: boolean }
export function cardValues(o: CardOpts): string[] {
  return [
    'wydać build 1.7?',
    'przycięcia na godzinę',
    'gracz',
    'grupa wstrzymana, Welch',
    `${fmtWeeks(o.weeks)}, ${fmtInt(o.n)} na grupę`,
    `${fmtThr(o.threshold)}/h${o.rule ? (o.extend === undefined ? ', cztery decyzje' : o.extend ? ', z przedłużeniem' : ', bez przedłużenia') : ''}`,
    `ładowanie ≤ +${fmtNum(LOAD_MARGIN_S)} s`,
    '50/50, A/A, placebo',
  ];
}

const CARD_X = -10.6, CARD_Y0 = -2.55, CARD_DY = 0.93;
/** `values[i] === null` — pole jeszcze puste. */
export function cardActors(values: readonly (string | null)[], current: readonly number[]): ActorSpec[] {
  const items: LabelItem[] = [{ key: 'tytul', pos: [CARD_X, -1.75, 0.3], text: 'plan analizy', style: 'title', anchor: 'left', tags: ['plan'] }];
  values.forEach((v, i) => items.push({ key: `pole${i + 1}`, pos: [CARD_X, CARD_Y0 - i * CARD_DY, 0.3], text: `${i + 1}. ${FIELD_NAMES[i]}: ${v ?? '…'}`,
    style: v === null ? 'muted' : 'normal', anchor: 'left', tags: ['plan', `pole${i + 1}`] }));
  const box = (i: number): [number, number, number][] => {
    const y = CARD_Y0 - i * CARD_DY, x0 = CARD_X - 0.15, x1 = -0.4;
    return [[x0, y - 0.42, 0.2], [x1, y - 0.42, 0.2], [x1, y + 0.42, 0.2], [x0, y + 0.42, 0.2], [x0, y - 0.42, 0.2]];
  };
  return [
    { kind: 'labels', id: 'karta', items },
    { kind: 'lines', id: 'biezace-pole', series: current.map((i) => ({ key: `r${i}`, points: box(i - 1), color: 'accent' as ColorRole, width: 2, tags: ['plan'] })) },
  ];
}

// ── „co zrobi ten plan” ──
const BAR_X0 = 0.4, SLOT = 2.55, BAR_BASE = -8.3, BAR_H = 4.6;
export function barsActors(probs: Probs, title: string, sim?: Probs, simTotal?: number): ActorSpec[] {
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [{ key: 'tytul', pos: [BAR_X0 + 4 * SLOT, -2.2, 0.3], text: title, style: 'title', anchor: 'right', tags: ['szanse'] }];
  DECISIONS.forEach((d, i) => {
    const c = BAR_X0 + (i + 0.5) * SLOT, xf = sim ? c - 0.35 : c, h = Math.max(0.001, probs[d] * BAR_H);
    items.push({ key: `w-${d}`, pos: [xf, BAR_BASE + h / 2, 0], size: [1.1, h, 0.1], color: DECISION_COLOR[d], tags: ['szanse', d], info: `${DECISION_NAME[d]}: ${fmtProb(probs[d])} (ze wzoru)` });
    labels.push(
      { key: `w-${d}`, pos: [xf, BAR_BASE + h + 0.35, 0.3], text: fmtProb(probs[d]), style: 'value', color: DECISION_COLOR[d], tags: ['szanse', d] },
      { key: `n-${d}`, pos: [c, BAR_BASE - 0.5, 0.3], text: DECISION_SHORT[d], style: 'muted', tags: ['szanse', d] },
    );
    if (sim && simTotal) {
      const f = sim[d] / simTotal, hs = Math.max(0.001, f * BAR_H);
      items.push({ key: `s-${d}`, pos: [c + 0.55, BAR_BASE + hs / 2, 0], size: [0.55, hs, 0.1], color: DECISION_COLOR[d], opacity: 0.45, tags: ['symulacja', d], info: `${DECISION_NAME[d]}: ${fmtInt(sim[d])} z ${fmtInt(simTotal)} (symulacja)` });
      labels.push({ key: `s-${d}`, pos: [c, BAR_BASE - 1.2, 0.3], text: `sym. ${fmtPct(f, 0)}`, style: 'muted', tags: ['symulacja', d] });
    }
  });
  return [{ kind: 'blocks', id: 'slupki', shape: 'box', items }, { kind: 'labels', id: 'podpisy-dol', items: labels }];
}

export const barsTitle = (truth: number, weeks: number): string => `co zrobi plan: ${fmtInt(weeks)} tyg., prawda ${fmtEffect(truth)}`;

export const scene = (actors: ActorSpec[], caption: string, camera: CameraSpec = CAM): SceneSpec => ({ camera, actors, caption });
