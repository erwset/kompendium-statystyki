/**
 * Piaskownica 10.1: te same warstwy co w krokach, ale generator ustawiany suwakami.
 * Przy ustawieniach domyślnych dane są identyczne z krokami (ta sama funkcja i strumień).
 */
import { fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, FormulaToken, Readout } from '../../engine/types';
import {
  CFG, CUT_EST, DAILY_AMP, cutShown, DAY_H, T0, T1, NOISE_PHI, NOISE_SD, SLOPE, TRAP_GROWTH, WEEKLY_AMP, decompose, drawSeries, hourOf, inWindow,
  maxTrendError, multiplicativeCounts, multiplicativeRate, r1, spreadEstimated, truthParts, weekdayOf, type Decomp, type Truth,
} from './model';
import { CAM_FRONT, CAM_OBLIQUE, LAYER_COLORS, LAYER_NAMES, Z_LAYERS, layerScene, type CutItem, type LayerLine } from './scene';

export const LOG_SCALE = 50;
export interface SandboxState { y: number[]; truth: Truth | null; rate: number[] | null; mult: boolean; log: boolean; clipped: number; work: number[] }
const P = (env: Env, id: string): number => Number(env.params[id]);
const B = (env: Env, id: string): boolean => Boolean(env.params[id]);

export function sandboxInit(env: Env): SandboxState {
  const mult = B(env, 'mnozy'), log = B(env, 'log');
  const step = P(env, 'skok'), at = P(env, 'dzien') * DAY_H;
  let y: number[], truth: Truth | null = null, rate: number[] | null = null;
  if (mult) {
    y = multiplicativeCounts(env, P(env, 'wzrost'));
    rate = multiplicativeRate(P(env, 'wzrost'));
  } else {
    y = drawSeries(env, { ...CFG, trendPerDay: P(env, 'nachylenie'), weeklyAmplitude: P(env, 'tydzien'), dailyAmplitude: P(env, 'doba'), noiseSd: P(env, 'szum'), noiseAutocorrelation: P(env, 'korelacja'), stepAt: step !== 0 ? at : null, stepSize: step });
    truth = truthParts(P(env, 'nachylenie'), P(env, 'tydzien'), P(env, 'doba'), step !== 0 ? { at, size: step } : null);
  }
  const clipped = log ? y.filter((v) => v < 1).length : 0;
  return { y, truth, rate, mult, log, clipped, work: log ? y.map((v) => Math.log(Math.max(v, 1))) : y };
}

interface Shown { d: Decomp; trend: number[]; weekly: number[]; daily: number[]; resid: number[] }
const shownCache = new WeakMap<object, Shown>();
/** Warstwy w jednostkach sceny: w skali logarytmu trend wraca do sesji (e do potęgi), rytmy i reszta to logarytm × 50. */
function shownOf(s: SandboxState): Shown {
  const hit = shownCache.get(s.work);
  if (hit) return hit;
  const d = decompose(s.work), k = s.log ? LOG_SCALE : 1;
  const out = {
    d, trend: d.trend.map((v) => (s.log ? Math.exp(v) : v)), weekly: s.work.map((_, t) => k * d.weekly[weekdayOf(t)]),
    daily: s.work.map((_, t) => k * d.daily[hourOf(t)]), resid: d.resid.map((v) => k * v),
  };
  shownCache.set(s.work, out);
  return out;
}
const signed = (label: string, v: number, tag: string): FormulaToken[] => [v < 0 ? '−' : '+', { label, value: Math.abs(v), text: fmtFixed(Math.abs(v), 1), tag }];
const mulText = (v: number): string => `×${fmtFixed(Math.exp(v), 2)}`;
function cutTexts(s: SandboxState, t: number): { y: string; trend: string; daily: string; weekly: string; resid: string; sum: string; sumValue: number | null } {
  const d = shownOf(s).d, ok = inWindow(t);
  if (s.log) {
    return { y: fmtInt(s.y[t]), trend: ok ? fmtFixed(Math.exp(d.trend[t]), 1) : 'brak', daily: mulText(d.daily[hourOf(t)]), weekly: mulText(d.weekly[weekdayOf(t)]), resid: ok ? mulText(d.resid[t]) : 'brak', sum: ok ? 'trend × rytmy × reszta = szereg' : 'na brzegu trendu nie ma', sumValue: null };
  }
  const { y: yy, trend: tr, daily: da, weekly: we, resid: re } = cutShown(s.y, d, t);
  return { y: fmtFixed(yy, 1), trend: ok ? fmtFixed(tr, 1) : 'brak', daily: fmtSigned(da, 1), weekly: fmtSigned(we, 1), resid: ok ? fmtSigned(re, 1) : 'brak', sum: ok ? fmtFixed(r1(tr + da + we + re), 1) : 'na brzegu trendu nie ma', sumValue: ok ? r1(tr + da + we + re) : null };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'nachylenie', label: 'Nachylenie trendu [sesje/h na dzień]', kind: 'slider', default: SLOPE, min: -2, max: 3, step: 0.25, format: (v) => fmtFixed(v, 2) },
    { id: 'tydzien', label: 'Amplituda tygodniowa', kind: 'slider', default: WEEKLY_AMP, min: 0, max: 40, step: 5, format: (v) => fmtInt(v) },
    { id: 'doba', label: 'Amplituda dobowa', kind: 'slider', default: DAILY_AMP, min: 0, max: 80, step: 5, format: (v) => fmtInt(v) },
    { id: 'szum', label: 'Szum (odchylenie)', kind: 'slider', default: NOISE_SD, min: 0, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'korelacja', label: 'Korelacja sąsiednich godzin szumu', kind: 'slider', default: NOISE_PHI, min: 0, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'skok', label: 'Skok po wdrożeniu [sesje/h]', kind: 'slider', default: 0, min: -30, max: 30, step: 5, format: (v) => fmtSigned(v, 0) },
    { id: 'dzien', label: 'Dzień wdrożenia', kind: 'slider', default: 14, min: 7, max: 21, step: 1, format: (v) => fmtInt(v) },
    { id: 'godzina', label: 'Godzina przekroju', kind: 'slider', default: CUT_EST, min: T0, max: T1, step: 1, format: (v) => `${fmtInt(v)} (dzień ${fmtInt(Math.floor(v / DAY_H))}, ${v % DAY_H}:00)` },
    { id: 'prawda', label: 'Pokaż prawdę', kind: 'toggle', default: false },
    { id: 'widok', label: 'Widok', kind: 'choice', default: 'rozlozony', options: [{ value: 'rozlozony', label: 'rozłożony (warstwy w głąb)' }, { value: 'zlozony', label: 'złożony (z przodu, warstwy na sobie)' }] },
    { id: 'mnozy', label: 'Rytm mnoży się z ruchem', kind: 'toggle', default: false },
    { id: 'wzrost', label: 'Wzrost ruchu na dzień (przy mnożeniu)', kind: 'slider', default: TRAP_GROWTH, min: 0, max: 0.05, step: 0.01, format: (v) => fmtPct(v, 0) },
    { id: 'log', label: 'Rozkładaj logarytm', kind: 'toggle', default: false },
  ],
  init: sandboxInit,
  view: (s, env) => {
    const sh = shownOf(s), t = P(env, 'godzina'), c = cutTexts(s, t);
    const lines: LayerLine[] = [
      { key: 'szereg', z: 0, values: s.y, color: 'ink', width: 1.5 },
      { key: 'trend', z: Z_LAYERS[1], values: sh.trend, color: LAYER_COLORS[1], width: 3 },
      { key: 'tygodniowy', z: Z_LAYERS[2], values: sh.weekly, color: LAYER_COLORS[2], width: 3 },
      { key: 'dobowy', z: Z_LAYERS[3], values: sh.daily, color: LAYER_COLORS[3], width: 1.5 },
      { key: 'reszta', z: Z_LAYERS[4], values: sh.resid, color: LAYER_COLORS[4], width: 1.5 },
    ];
    if (B(env, 'prawda')) {
      if (s.truth && !s.log) lines.push(...[s.truth.trend, s.truth.weekly, s.truth.daily].map((v, i): LayerLine => ({ key: `prawda${i}`, z: Z_LAYERS[i + 1], values: v, color: 'muted', dashed: true, width: 1.5 })));
      else lines.push({ key: 'prawda-szereg', z: 0.02, values: s.rate ?? s.truth?.expected ?? [], color: 'muted', dashed: true, width: 1.5 });
    }
    const items: CutItem[] = [{ key: 's', layer: 0, text: c.y }, { key: 't', layer: 1, text: c.trend }, { key: 'w', layer: 2, text: c.weekly }, { key: 'd', layer: 3, text: c.daily }, { key: 'r', layer: 4, text: c.resid }];
    const names = s.log ? ['szereg', 'trend', 'tydzień (log)', 'doba (log)', 'reszta (log)'] : LAYER_NAMES;
    return layerScene({
      frontName: 'szereg', names, lines, cut: { hour: t, items }, camera: env.params.widok === 'zlozony' ? CAM_FRONT : CAM_OBLIQUE,
      caption: s.log ? `Rozkład logarytmu: rytmy i reszta to mnożniki; na płytach logarytm × ${fmtInt(LOG_SCALE)}.` : s.mult ? 'Rytm mnoży się przez rosnący ruch; rozkład dodający zostawia wzór w reszcie.' : 'Liczby na przekroju: składniki w wybranej godzinie.',
    });
  },
  readouts: (s) => {
    const sh = shownOf(s), e = spreadEstimated(sh.d, !s.log), out: Readout[] = [];
    ['rytm dobowy', 'rytm tygodniowy', 'trend', 'reszta'].forEach((n, i) => out.push({ label: `${n}: udział w wariancji`, text: fmtPct(e.shares[i]), strong: i === 0 }));
    if (s.log) out.push({ label: 'trend na dzień', text: `${fmtSigned((Math.exp(sh.d.slope) - 1) * 100, 1)}%` });
    else out.push({ label: 'nachylenie trendu [sesje/h na dzień]', text: fmtFixed(sh.d.slope, 2), value: sh.d.slope });
    if (s.truth && !s.log) out.push({ label: 'największy błąd trendu względem prawdy', text: fmtFixed(maxTrendError(sh.d, s.truth), 1), value: maxTrendError(sh.d, s.truth) });
    else out.push({ label: 'największy błąd trendu', text: 'brak prawdy w tej skali' });
    if (s.clipped > 0) out.push({ label: 'godziny poniżej 1 sesji (do logarytmu przyjęto 1)', text: fmtInt(s.clipped), value: s.clipped });
    return out;
  },
  formulas: (s, env) => {
    const t = P(env, 'godzina'), c = cutTexts(s, t);
    if (s.log || c.sumValue === null) return [];
    const { trend: tr, daily: da, weekly: we, resid: re } = cutShown(s.y, shownOf(s).d, t);
    return [{ result: { label: 'szereg na przekroju', value: c.sumValue, text: c.sum }, expr: [
      { label: 'trend', value: tr, text: c.trend, tag: 'trend' }, ...signed('rytm dobowy', da, 'doba'), ...signed('rytm tygodniowy', we, 'tydzien'), ...signed('reszta', re, 'reszta')] }];
  },
  intro: 'Ustaw generator suwakami i patrz, co wyławia rozkład. Oś po prawej: sesje na godzinę, wspólna dla wszystkich płyt. Przełącznik „Rytm mnoży się z ruchem” zamienia dane na ruch, w którym wieczorny szczyt rośnie razem z poziomem (pozostałe suwaki generatora wtedy nie działają); „Rozkładaj logarytm” rozkłada logarytm szeregu. Pole „Ziarno” pod sceną losuje nowy szum.',
};
