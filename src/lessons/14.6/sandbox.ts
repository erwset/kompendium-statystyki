import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { decompositionDelta, type TwoPartTestResult } from '../../stats/shrink';
import {
  AA_RUNS, CAP_DEFAULT, LEVEL_ALPHA, STREAM_AA, WHALE, STREAM_SANDBOX, STREAM_SB_BOOT, addWhale, bootstrapMeanDiff, capThreshold, cappedTest,
  drawPurchases, fullArray, meanTest, twoPart, twoPartP, type Group,
} from './model';
import { HIST_CAPTION, clipNote, decompRange, fmtArppu, fmtArpu, fmtPv, fmtSharePct, partOf, sceneFull } from './scene';

/** Liczba losowań bootstrapu: 400, a przy dziesiątkach tysięcy płacących mniej (przeliczenie ma trwać < 300 ms). */
export const sbBootR = (payers: number): number => Math.max(100, Math.min(400, Math.floor(3e6 / Math.max(1, payers))));
type TestId = 'srednia' | 'ucinana' | 'dwuczesciowy';
const TEST_NAME: Record<TestId, string> = { srednia: 'test t na średniej', ucinana: 'średnia winsoryzowana (test t po ucięciu kwot do progu)', dwuczesciowy: 'model dwuczęściowy' };
interface AaResult { done: number; mean: number; capped: number; two: number; flips: number; whaleIn: 'przed' | 'po' }
export interface SandboxState {
  a: Group; b: Group;
  two: TwoPartTestResult | null;
  boot: { lower: number; upper: number; resamples: number } | null;
  pMean: number; pCap: number; cap: number;
  aa: AaResult | null;
}
const num = (env: Env, id: string): number => Number(env.params[id]);
const testOf = (env: Env): TestId => String(env.params.test) as TestId;
function pFor(test: TestId, a: Group, b: Group, pct: number): number {
  if (test === 'srednia') return meanTest(a, b);
  if (test === 'ucinana') return cappedTest(a, b, pct);
  return twoPartP(twoPart(a, b));
}
const pOf = (s: SandboxState, t: TestId): number => (t === 'srednia' ? s.pMean : t === 'ucinana' ? s.pCap : twoPartP(s.two));

/** Ustawienia domyślne obu części: dobrane tak, żeby przychód na gracza się nie zmienił. */
const DEF = { payA: 0.04, payB: 0.05, meanA: 30, meanB: 24 } as const;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'payA', label: 'Odsetek płacących przed', kind: 'slider', default: DEF.payA, min: 0.01, max: 0.2, step: 0.005, format: (v) => fmtPct(v, 1) },
    { id: 'payB', label: 'Odsetek płacących po', kind: 'slider', default: DEF.payB, min: 0.01, max: 0.2, step: 0.005, format: (v) => fmtPct(v, 1) },
    { id: 'meanA', label: 'Średnia na płacącego przed [zł]', kind: 'slider', default: DEF.meanA, min: 5, max: 100, step: 1, format: (v) => `${fmtNum(v)} zł` },
    { id: 'meanB', label: 'Średnia na płacącego po [zł]', kind: 'slider', default: DEF.meanB, min: 5, max: 100, step: 1, format: (v) => `${fmtNum(v)} zł` },
    { id: 'sigma', label: 'σ logarytmu kwot (długość ogona)', kind: 'slider', default: 1.2, min: 0.5, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'n', label: 'Liczba graczy w grupie', kind: 'slider', default: 10_000, min: 1000, max: 100_000, scale: 'log', values: [1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000], format: (v) => fmtInt(v) },
    { id: 'cap', label: 'Percentyl ucięcia', kind: 'slider', default: CAP_DEFAULT, min: 90, max: 100, step: 0.5, format: (v) => `percentyl ${fmtNum(v, 1)}` },
    { id: 'whale', label: `Wieloryb (jedna wpłata ${fmtInt(WHALE)} zł)`, kind: 'choice', default: 'brak', options: [{ value: 'brak', label: 'brak' }, { value: 'przed', label: 'w grupie „przed”' }, { value: 'po', label: 'w grupie „po”' }] },
    { id: 'test', label: 'Test do werdyktu', kind: 'choice', default: 'dwuczesciowy', options: [{ value: 'srednia', label: TEST_NAME.srednia }, { value: 'ucinana', label: TEST_NAME.ucinana }, { value: 'dwuczesciowy', label: TEST_NAME.dwuczesciowy }] },
  ],
  init: (env) => {
    const n = num(env, 'n'), sigma = num(env, 'sigma'), r = env.rng(STREAM_SANDBOX), whale = String(env.params.whale);
    let a = drawPurchases(n, r.fork(), num(env, 'payA'), num(env, 'meanA'), sigma);
    let b = drawPurchases(n, r.fork(), num(env, 'payB'), num(env, 'meanB'), sigma);
    if (whale === 'przed') a = addWhale(a);
    if (whale === 'po') b = addWhale(b);
    const pct = num(env, 'cap');
    return {
      a, b, two: twoPart(a, b), aa: null,
      boot: a.payers.length && b.payers.length ? { ...bootstrapMeanDiff(a, b, env.rng(STREAM_SB_BOOT), sbBootR(a.payers.length + b.payers.length)), resamples: sbBootR(a.payers.length + b.payers.length) } : null,
      pMean: meanTest(a, b), pCap: cappedTest(a, b, pct), cap: capThreshold(a, b, pct),
    };
  },
  view: (s, env) => {
    const t = testOf(env), p = pOf(s, t), parts = [partOf(s.a), partOf(s.b)];
    const verdict = !Number.isFinite(p) ? 'za mało płacących' : p < LEVEL_ALPHA ? 'różnica' : 'brak dowodu różnicy';
    return sceneFull({ a: s.a, b: s.b, scale: [s.a, s.b] }, { a: parts[0], b: parts[1], ...decompRange(parts) },
      `${TEST_NAME[t]}: p = ${fmtPv(p)} (${verdict}). ${HIST_CAPTION}${clipNote([s.a, s.b])}`);
  },
  readouts: (s, env) => {
    const t = testOf(env);
    const part = (g: Group, name: string): Readout[] => {
      const d = g.payers.length >= 2 ? decompositionDelta(fullArray(g)) : null;
      const ci = (lo: number, hi: number, f: (x: number) => string): string => (d ? ` (od ${f(Math.max(0, lo))} do ${f(hi)})` : '');
      return [
        { label: `odsetek płacących ${name}`, text: `${fmtSharePct(partOf(g).share)}${d ? ci(d.share.lower, d.share.upper, fmtSharePct) : ''}`, tag: name === 'przed' ? 'rozbicie-a' : 'rozbicie-b' },
        { label: `średnia na płacącego ${name}`, text: `${Number.isFinite(partOf(g).arppu) ? fmtArppu(partOf(g).arppu) : '—'} zł${d ? ci(d.meanNonZero.lower, d.meanNonZero.upper, fmtArppu) : ''}` },
        { label: `przychód na gracza ${name}`, text: `${fmtArpu(partOf(g).share * (partOf(g).arppu || 0))} zł${d ? ci(d.mean.lower, d.mean.upper, fmtArpu) : ''}` },
      ];
    };
    const pa = partOf(s.a), pb = partOf(s.b);
    const out: Readout[] = [
      ...part(s.a, 'przed'), ...part(s.b, 'po'),
      { label: 'iloraz odsetków (po / przed)', text: fmtFixed(pb.share / pa.share, 2) },
      { label: 'iloraz średnich na płacącego', text: Number.isFinite(pb.arppu / pa.arppu) ? fmtFixed(pb.arppu / pa.arppu, 2) : '—' },
      { label: 'iloraz przychodów na gracza', text: Number.isFinite((pb.share * pb.arppu) / (pa.share * pa.arppu)) ? fmtFixed((pb.share * pb.arppu) / (pa.share * pa.arppu), 2) : '—' },
      { label: 'p: odsetki płacących (część 1)', text: s.two ? fmtPv(s.two.part1.pValue) : '—' },
      { label: 'p: logarytmy kwot (część 2)', text: s.two ? fmtPv(s.two.part2.pValue) : '—' },
      { label: 'p: model dwuczęściowy (2 × mniejsze p)', text: fmtPv(twoPartP(s.two)), strong: t === 'dwuczesciowy' },
      { label: 'p: test t na średniej', text: fmtPv(s.pMean), strong: t === 'srednia' },
      { label: `p: średnia winsoryzowana (próg ${Number.isFinite(s.cap) ? fmtArppu(s.cap) : '—'} zł)`, text: fmtPv(s.pCap), strong: t === 'ucinana' },
      { label: `bootstrap różnicy przychodu na gracza (95%${s.boot ? `, ${fmtInt(s.boot.resamples)} losowań` : ''})`, text: s.boot ? `od ${fmtSigned(s.boot.lower, 2)} do ${fmtSigned(s.boot.upper, 2)} zł` : '—' },
    ];
    if (s.aa) {
      const of = (k: number): string => `${fmtInt(k)} z ${fmtInt(s.aa!.done)}`;
      out.push(
        { label: `A/A: test t na średniej, p < ${fmtNum(LEVEL_ALPHA)}`, text: of(s.aa.mean) },
        { label: `A/A: średnia winsoryzowana, p < ${fmtNum(LEVEL_ALPHA)}`, text: of(s.aa.capped) },
        { label: `A/A: model dwuczęściowy, p < ${fmtNum(LEVEL_ALPHA)}`, text: of(s.aa.two) },
        { label: `A/A: wieloryb w grupie „${s.aa.whaleIn}” zmienia werdykt (${TEST_NAME[t]})`, text: of(s.aa.flips) },
      );
    }
    return out;
  },
  actions: [{
    id: 'aa', label: `${fmtInt(AA_RUNS)} eksperymentów bez zmiany`,
    run: function* (state, env) {
      const n = num(env, 'n'), sigma = num(env, 'sigma'), pay = num(env, 'payA'), mean = num(env, 'meanA'), pct = num(env, 'cap'), t = testOf(env);
      const whaleIn = String(env.params.whale) === 'przed' ? 'przed' : 'po';
      const r = env.rng(STREAM_AA);
      const aa: AaResult = { done: 0, mean: 0, capped: 0, two: 0, flips: 0, whaleIn };
      for (let i = 0; i < AA_RUNS; i++) {
        const a = drawPurchases(n, r.fork(), pay, mean, sigma), b = drawPurchases(n, r.fork(), pay, mean, sigma);
        const pm = meanTest(a, b), pc = cappedTest(a, b, pct), p2 = twoPartP(twoPart(a, b));
        const base = t === 'srednia' ? pm : t === 'ucinana' ? pc : p2;
        const withW = whaleIn === 'przed' ? pFor(t, addWhale(a), b, pct) : pFor(t, a, addWhale(b), pct);
        aa.done++;
        if (pm < LEVEL_ALPHA) aa.mean++;
        if (pc < LEVEL_ALPHA) aa.capped++;
        if (p2 < LEVEL_ALPHA) aa.two++;
        if (Number.isFinite(base) && Number.isFinite(withW) && (base < LEVEL_ALPHA) !== (withW < LEVEL_ALPHA)) aa.flips++;
        if (aa.done % 5 === 0 && aa.done < AA_RUNS) {
          yield { ...state, aa: { ...aa } };
        }
      }
      return { ...state, aa: { ...aa } };
    },
    progress: (s) => (s.aa ? s.aa.done / AA_RUNS : 0),
  }],
  intro: `To **nowe losowanie**, nie dane z kroków: każdy gracz płaci z szansą „odsetek płacących”, a kwota ma długi ogon. Domyślne ustawienia już się znoszą (${fmtPct(DEF.payA)} × ${fmtNum(DEF.meanA)} zł = ${fmtPct(DEF.payB)} × ${fmtNum(DEF.meanB)} zł), ale w jednym losowaniu średnia kwot potrafi odjechać o kilka złotych przez długi ogon — porównaj ją z przedziałem w odczycie i zmień ziarno. Ustaw obie części tak, żeby się znosiły (więcej płacących, mniejsza kwota), i patrz, który test to wykrywa. Włącz wieloryba i porównaj p trzech testów. Akcja „100 eksperymentów bez zmiany” losuje obie grupy z ustawień „przed”: test, który trzyma swój poziom, daje p < 0,05 średnio 5 razy na 100. Sprawdź, który z trzech go trzyma przy długim ogonie i małej liczbie graczy. Ziarno zmienisz w polu „Ziarno” pod sceną.`,
};
