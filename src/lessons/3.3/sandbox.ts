/**
 * Lekcja 3.3 — piaskownica: szansa p, liczba błędów k, liczba testerów (10…5000), budżet sesji (1…300), ziarno.
 * Te same liczby z generatora co w krokach (strumień STREAM_MAIN): przy 500 testerach i k = 1 histogram jest
 * identyczny z histogramem kroku 2. Oś dobiera się sama (koszyki po 1, 2, 4… sesje), żeby zmieścić
 * 97% rozkładu i budżet; reszta trafia do słupka zbiorczego.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import { K0, K_SLIDER, P0, P_SLIDER, Q50, Q90, SB_BUDGET, SB_TESTERS, STREAM_MAIN, cdfTrials, countAtMost, drawTesters, evenBins, meanOf, onGrid, quantileTrials, round, sdOf, totalsOf } from './model';
import { CAM, type Box, type Marker, densityPeak, doBledu, enoughFormula, histActors, meanFormula, pText, sdFormula, sesji, testerow } from './scene';

export interface SandboxState {
  p: number;
  k: number;
  n: number;
  budget: number;
  u: Float64Array;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const BOX: Box = { x0: -8.9, x1: 8.3, y0: -7.6, h: 12, gap: 1.3 };

/** Oś piaskownicy: 50 koszyków po 1, 2, 4… sesje — tyle, żeby zmieścić 97% rozkładu i budżet. */
export function sandboxBins(s: Pick<SandboxState, 'k' | 'p' | 'budget'>) {
  const need = Math.max(quantileTrials(s.k, s.p, 0.97), s.budget);
  let w = 1;
  while (50 * w < need) w *= 2;
  return evenBins(50 * w, w);
}

function view(s: SandboxState): SceneSpec {
  const bins = sandboxBins(s);
  const values = totalsOf(s.u, s.p, s.k);
  const model = { n: s.n, k: s.k, p: s.p };
  const markers: Marker[] = [
    { key: 'mediana', value: quantileTrials(s.k, s.p, Q50), text: `mediana ${fmtInt(quantileTrials(s.k, s.p, Q50))}`, row: 0 },
    { key: 'srednia', value: meanOf(s.k, s.p), text: `średnia ${fmtNum(round(meanOf(s.k, s.p), 1), 1)}`, row: 1 },
    { key: 'q90', value: quantileTrials(s.k, s.p, Q90), text: `${fmtInt(Q90 * 100)}. percentyl ${fmtInt(quantileTrials(s.k, s.p, Q90))}`, row: 2 },
    { key: 'budzet', value: s.budget + 0.5, text: `budżet ${fmtInt(s.budget)}`, row: 3, dashed: true, tag: 'ponad' },
  ];
  const h = histActors({ box: BOX, bins, values, model, top: densityPeak(values, bins, model), markers, budget: s.budget });
  const labels: LabelItem[] = [
    ...h.labels,
    { key: 'tytul', pos: [-10.4, 9.7, 0], text: `${testerow(s.n)}: liczba sesji ${doBledu(s.k)}, p = ${pText(s.p)}`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'legenda', pos: [-10.4, 9.0, 0], text: `klocki: dane; obrys: wzór; koszyk = ${sesji(bins.hi[0])}; pomarańczowe: ponad budżet`, style: 'muted', anchor: 'left' },
  ];
  return {
    camera: CAM,
    actors: [...h.actors.map((a) => (a.kind === 'axis' && a.id === 'os-x' ? { ...a, title: `liczba sesji ${doBledu(s.k)}` } : a)), { kind: 'labels', id: 'podpisy', items: labels }],
    caption: `Klocki: wyniki testerów z tego losowania. Obrys: wzór. Kreski: mediana, średnia i ${fmtInt(Q90 * 100)}. percentyl ze wzoru oraz budżet.`,
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'p', label: 'Szansa błędu w sesji p', kind: 'slider', default: P0, min: P_SLIDER.min, max: P_SLIDER.max, step: P_SLIDER.step, format: (v) => pText(v) },
    { id: 'k', label: 'Liczba błędów do zebrania k', kind: 'slider', default: 1, min: K_SLIDER.min, max: K_SLIDER.max, step: K_SLIDER.step, format: (v) => fmtInt(v) },
    { id: 'n', label: 'Liczba testerów', kind: 'slider', default: SB_TESTERS[5], values: SB_TESTERS, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'budzet', label: 'Budżet sesji', kind: 'slider', default: SB_BUDGET.def, min: SB_BUDGET.min, max: SB_BUDGET.max, step: 1, format: (v) => fmtInt(v) },
  ],
  intro: `Maszyna z kroków: testerzy grają, aż zbiorą k błędów. Sprawdź trzy rzeczy: przy jakim budżecie wystarcza ${fmtPct(Q90)} testerów, gdy k = 1, a przy jakim, gdy k = ${fmtInt(K0)}; jak zmienia się kształt, gdy p rośnie do ${pText(P_SLIDER.max)}; jak blisko obrysu trzyma się histogram przy ${fmtInt(SB_TESTERS[0])} testerach, a jak przy ${fmtInt(SB_TESTERS[SB_TESTERS.length - 1])}.`,
  init(env) {
    const p = onGrid(Math.min(P_SLIDER.max, Math.max(P_SLIDER.min, num(env.params.p, P0))));
    const k = Math.round(Math.min(K_SLIDER.max, Math.max(K_SLIDER.min, num(env.params.k, 1))));
    const n = Math.round(num(env.params.n, SB_TESTERS[5]));
    const budget = Math.round(Math.min(SB_BUDGET.max, Math.max(SB_BUDGET.min, num(env.params.budzet, SB_BUDGET.def))));
    return { p, k, n, budget, u: drawTesters(env, n, STREAM_MAIN) };
  },
  view,
  readouts(s): Readout[] {
    const v = totalsOf(s.u, s.p, s.k);
    const c = countAtMost(v, s.budget);
    const f = cdfTrials(s.k, s.p, s.budget);
    const m = mean(v);
    const sdData = v.length > 1 ? sd(v) : 0;
    return [
      { label: 'budżet wystarczył — w tym losowaniu', text: `${fmtInt(c)} z ${fmtInt(s.n)} (${fmtPct(c / s.n, 1)})`, tag: 'dane', strong: true },
      { label: 'budżet wystarczył — ze wzoru', text: fmtPct(f, 1), value: f, tag: 'model', strong: true },
      { label: 'średnia z danych', text: fmtFixed(m, 1), value: round(m, 1) },
      { label: 'średnia ze wzoru (k / p)', text: fmtFixed(meanOf(s.k, s.p), 1), value: round(meanOf(s.k, s.p), 1), tag: 'srednia' },
      { label: 'odchylenie z danych', text: fmtFixed(sdData, 1), value: round(sdData, 1) },
      { label: 'odchylenie ze wzoru', text: fmtFixed(sdOf(s.k, s.p), 1), value: round(sdOf(s.k, s.p), 1) },
    ];
  },
  formulas(s): LiveFormula[] {
    const out = [meanFormula(s.k, s.p), sdFormula(s.k, s.p)];
    if (s.k === 1) out.push({ ...enoughFormula(s.p, s.budget, 'ponad'), note: 'Tylko dla k = 1: część testerów, którym budżet wystarczy na pierwszy błąd.' });
    return out;
  },
};
