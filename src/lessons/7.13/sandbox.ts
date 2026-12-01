/**
 * Lekcja 7.13 — piaskownica: dowolne liczby awarii i sesji obu buildów, przekonanie wstępne (płaskie albo z historii)
 * i próg ważności. Ustawienia domyślne to dane z kroków; pary losowań z tego samego strumienia co w krokach.
 */
import { fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  BUILD_AFTER, BUILD_BEFORE, DATA, DRAWS, FLAT, HISTORY_MEAN, HISTORY_WEIGHT, THRESHOLD_PP, adaptiveHist, countAbove, drawPairs, freqTest, priorOf, summarize,
  type Counts, type Draws, type HistSpec, type Prior, type Summary,
} from './model';
import { CURVE_DOM, betaText, bf2, bfValue, curveDomain, histInOf, mainScene, pct1, pkt, rangeText } from './scene';

export const WEIGHT_VALUES = [10, 20, 50, 100, 200, 500, 1000, 2000];
/** Mniejsze dane do ćwiczenia z intro: odsetki 15% i 11%. */
export const SMALL: Counts = { kB: 15, nB: 100, kA: 11, nA: 100 };
const DEFAULT_CHANCE = summarize(FLAT, DATA).chance;
const SMALL_CHANCE = summarize(FLAT, SMALL).chance;

export interface SandboxState {
  c: Counts;
  prior: Prior;
  thr: number;
  sum: Summary;
  draws: Draws;
  spec: HistSpec;
  dom: [number, number];
  /** Co zostało po cichu przycięte (liczba awarii nie może przekroczyć liczby sesji). */
  clamped: string[];
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function init(env: Env): SandboxState {
  const p = env.params;
  const clamped: string[] = [];
  const nB = Math.round(num(p.nB, DATA.nB));
  const nA = Math.round(num(p.nA, DATA.nA));
  let kB = Math.round(num(p.kB, DATA.kB));
  let kA = Math.round(num(p.kA, DATA.kA));
  if (kB > nB) { kB = nB; clamped.push(`awarie buildu ${BUILD_BEFORE} przycięte do liczby sesji (${fmtInt(nB)})`); }
  if (kA > nA) { kA = nA; clamped.push(`awarie buildu ${BUILD_AFTER} przycięte do liczby sesji (${fmtInt(nA)})`); }
  const c: Counts = { kB, nB, kA, nA };
  const prior = p.prior === 'historia' ? priorOf(num(p.srednia, HISTORY_MEAN * 100) / 100, num(p.waga, HISTORY_WEIGHT)) : FLAT;
  const thr = Math.max(0, num(p.prog, THRESHOLD_PP));
  const sum = summarize(prior, c, thr);
  const draws = drawPairs(env, sum.postB, sum.postA, DRAWS);
  return { c, prior, thr, sum, draws, spec: adaptiveHist(draws.diff, thr), dom: curveDomain([sum.postB, sum.postA]), clamped };
}

function readouts(s: SandboxState): Readout[] {
  const { sum, c, draws } = s;
  const out: Readout[] = [
    { label: `średnia przekonania o buildzie ${BUILD_BEFORE}`, text: `${pct1(sum.meanB)}, przedział 95%: ${rangeText(sum.ciB)}`, value: sum.meanB, tag: 'przed' },
    { label: `średnia przekonania o buildzie ${BUILD_AFTER}`, text: `${pct1(sum.meanA)}, przedział 95%: ${rangeText(sum.ciA)}`, value: sum.meanA, tag: 'po' },
    { label: 'szansa, że zmiana jest poprawą (rachunek)', text: pct1(sum.chance), value: sum.chance, tag: 'poprawa', strong: true },
    { label: `ta szansa z ${fmtInt(draws.diff.length)} par losowań`, text: pct1(countAbove(draws.diff, 0) / draws.diff.length), value: countAbove(draws.diff, 0) / draws.diff.length, tag: 'poprawa' },
  ];
  if (s.thr > 0) out.push({ label: `szansa, że poprawa przekracza ${pkt(s.thr)} (rachunek)`, text: pct1(sum.chanceAbove), value: sum.chanceAbove, tag: 'powyzej-progu' });
  out.push({ label: 'czynnik Bayesa „różne : takie same”', text: bf2(sum.bf), value: bfValue(sum.bf), tag: 'iloraz', strong: true });
  const t = freqTest(c);
  out.push(
    { label: 'wartość p testu częstościowego, dwustronna', text: t ? fmtP(t.twoSided) : 'brak (zero awarii w obu buildach)', value: t?.twoSided },
    { label: 'wartość p, jednostronna („po” niższe)', text: t ? fmtP(t.oneSided) : 'brak (zero awarii w obu buildach)', value: t?.oneSided },
  );
  if (s.clamped.length) out.push({ label: 'uwaga', text: s.clamped.join('; ') });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'kB', label: `Awarie, build ${BUILD_BEFORE}`, kind: 'slider', default: DATA.kB, min: 0, max: 100, step: 1, format: (v) => fmtInt(v) },
    { id: 'nB', label: `Sesje, build ${BUILD_BEFORE}`, kind: 'slider', default: DATA.nB, min: 50, max: 2000, step: 10, format: (v) => fmtInt(v) },
    { id: 'kA', label: `Awarie, build ${BUILD_AFTER}`, kind: 'slider', default: DATA.kA, min: 0, max: 100, step: 1, format: (v) => fmtInt(v) },
    { id: 'nA', label: `Sesje, build ${BUILD_AFTER}`, kind: 'slider', default: DATA.nA, min: 50, max: 2000, step: 10, format: (v) => fmtInt(v) },
    { id: 'prior', label: 'Przekonanie wstępne', kind: 'choice', default: 'plaskie', options: [{ value: 'plaskie', label: 'płaskie' }, { value: 'historia', label: 'z historii' }] },
    { id: 'srednia', label: 'Średnia przekonania z historii', kind: 'slider', default: HISTORY_MEAN * 100, min: 5, max: 30, step: 1, format: (v) => fmtPct(v / 100) },
    { id: 'waga', label: 'Waga przekonania z historii (sesje)', kind: 'slider', default: HISTORY_WEIGHT, min: WEIGHT_VALUES[0], max: WEIGHT_VALUES[WEIGHT_VALUES.length - 1], values: WEIGHT_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'prog', label: 'Próg ważności', kind: 'slider', default: THRESHOLD_PP, min: 0, max: 5, step: 0.5, format: (v) => (v === 0 ? 'bez progu' : pkt(v)) },
  ],
  init,
  view: (s) =>
    mainScene({
      chart: {
        geo: { y0: 3.2, h: 5.0 }, dom: s.dom ?? CURVE_DOM, prior: s.prior, posts: { before: s.sum.postB, after: s.sum.postA }, grow: 1, counts: s.c,
        priorLabel: `przekonanie wstępne ${betaText(s.prior)}`, title: 'przekonania o odsetku awarii', legend: true,
      },
      hist: histInOf(s.draws, s.spec, s.thr > 0 ? s.thr : null),
      caption: 'U góry: przekonania zaktualizowane. Na dole: różnica odsetków przed − po w parach losowań (pomarańczowe słupki — poprawa).',
    }),
  readouts,
  intro: `Ustawienia domyślne to dane z kroków i przekonanie płaskie. Ustaw awarie ${fmtInt(SMALL.kB)} i ${fmtInt(SMALL.kA)} oraz sesje po ${fmtInt(SMALL.nB)} (odsetki bliskie tym z kroków): szansa poprawy spada z ${pct1(DEFAULT_CHANCE)} do ${pct1(SMALL_CHANCE)}, bo danych jest mniej. Potem przełącz przekonanie na „z historii” i zwiększaj jego wagę: szansa poprawy maleje, bo przekonanie zaktualizowane coraz mniej słucha danych, a coraz bardziej przekonania wstępnego. Wartość p stoi obok tylko do porównania. Średnia i waga działają tylko przy przekonaniu „z historii”.`,
};
