/**
 * Lekcja 3.4 — piaskownica: pula N (10–500), sesje z awarią K (0–N), próba n (1–N), losowanie ze zwracaniem
 * albo bez, liczba przeglądów (100–5000), próg „co najmniej k". Przy ustawieniach domyślnych pula i przeglądy
 * są te same co w krokach (strumienie STREAM_POOL i STREAM_REPS).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import {
  K0,
  K_TAIL,
  N0,
  REPS,
  SB,
  STREAM_POOL,
  STREAM_REPS,
  binAtLeast,
  binSd,
  binTotals,
  dataStats,
  drawPool,
  expectedRepeats,
  factor,
  hyperAtLeast,
  hyperSd,
  meanOf,
  n0,
  round,
  runReviews,
} from './model';
import { awariami, awariiD, przegladow, scene, sdFormulas, sesji, term } from './scene';

export interface SandboxState {
  N: number;
  K: number;
  n: number;
  k: number;
  reps: number;
  replace: boolean;
  pool: Uint8Array;
  counts: number[];
  distinct: number[];
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (x: number, lo: number, hi: number): number => Math.round(Math.min(hi, Math.max(lo, x)));

const tailCount = (s: SandboxState): number => s.counts.filter((c) => c >= s.k).length;
const repeats = (s: SandboxState): number => s.distinct.reduce((a, d) => a + (s.n - d), 0) / s.reps;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'N', label: 'Wielkość puli N', kind: 'slider', default: N0, min: SB.nMin, max: SB.nMax, step: 1, format: fmtInt },
    { id: 'K', label: 'Sesje z awarią w puli K (najwyżej N)', kind: 'slider', default: K0, min: 0, max: SB.nMax, step: 1, format: fmtInt },
    { id: 'n', label: 'Wielkość próby n (najwyżej N)', kind: 'slider', default: n0, min: 1, max: SB.nMax, step: 1, format: fmtInt },
    { id: 'zwracanie', label: 'Losowanie ze zwracaniem', kind: 'toggle', default: false },
    { id: 'powtorzenia', label: 'Liczba przeglądów', kind: 'slider', default: REPS, values: SB.repsValues, scale: 'log', format: fmtInt },
    { id: 'k', label: 'Próg „co najmniej k” (najwyżej n)', kind: 'slider', default: K_TAIL, min: 0, max: SB.nMax, step: 1, format: fmtInt },
  ],
  intro: `Pula, próba i sposób losowania pod Twoją kontrolą. Sprawdź trzy rzeczy: czy średnia z danych zgadza się z n × K / N w obu sposobach losowania; jak czynnik części puli zależy od n / N, a nie od samego N; ile sesji powtarza się w próbie, gdy losujesz ze zwracaniem.`,
  init(env) {
    const N = clamp(num(env.params.N, N0), SB.nMin, SB.nMax);
    const K = clamp(num(env.params.K, K0), 0, N);
    const n = clamp(num(env.params.n, n0), 1, N);
    const k = clamp(num(env.params.k, K_TAIL), 0, n);
    const reps = clamp(num(env.params.powtorzenia, REPS), SB.repsValues[0], SB.repsValues[SB.repsValues.length - 1]);
    const replace = env.params.zwracanie === true;
    const pool = drawPool(N, K / N, env.rng(STREAM_POOL));
    const r = runReviews(pool, n, reps, replace, env.rng(STREAM_REPS));
    return { N, K, n, k, reps, replace, pool, counts: r.counts, distinct: r.distinct };
  },
  view(s) {
    const kMax = Math.max(n0, s.n);
    const small = s.N <= N0;
    const share = s.n / s.N;
    return scene({
      pool: small ? s.pool : s.pool.slice(0, N0),
      tray: [],
      poolOpacity: small ? 1 : 0.15,
      poolTitle: small ? 'pula' : `pula: ${sesji(s.N)}`,
      poolReading: `w puli: ${fmtInt(s.K)} z awarią na ${fmtInt(s.N)}`,
      trayTitle: `próba: ${fmtInt(s.n)} z ${fmtInt(s.N)} = ${fmtPct(share, 1)} puli`,
      trayReading: s.replace ? 'losowanie ze zwracaniem' : 'losowanie bez zwracania',
      hist: { N: s.N, K: s.K, n: s.n, kMax, reps: s.reps, totals: binTotals(s.counts, kMax), outlines: 1, legend: true, tailFrom: s.k },
      side: [
        { text: `czynnik części puli: ${fmtFixed(factor(s.N, s.n), 3)}`, tag: 'czynnik' },
        { text: `odchylenie z danych: ${fmtFixed(dataStats(s.counts).sd, 2)}`, tag: 'dane' },
      ],
      caption: `Słupki: ${przegladow(s.reps)} ${s.replace ? 'ze zwracaniem' : 'bez zwracania'}; pomarańczowe — przeglądy z co najmniej ${awariami(s.k)}. Obrysy: ciągły — bez zwracania, przerywany — dwumianowy.${small ? '' : ' Siatka pokazuje tylko fragment puli.'}`,
    });
  },
  readouts(s): Readout[] {
    const st = dataStats(s.counts);
    const x = tailCount(s);
    const out: Readout[] = [
      { label: 'średnia z danych', text: fmtFixed(st.mean, 2), value: st.mean, tag: 'dane', strong: true },
      { label: 'średnia ze wzoru: n × K / N (oba sposoby)', text: fmtFixed(meanOf(s.N, s.K, s.n), 2), value: meanOf(s.N, s.K, s.n), tag: 'srednia' },
      { label: 'odchylenie z danych', text: fmtFixed(st.sd, 2), value: st.sd, tag: 'dane', strong: true },
      { label: 'odchylenie bez zwracania (wzór)', text: fmtFixed(hyperSd(s.N, s.K, s.n), 2), value: hyperSd(s.N, s.K, s.n), tag: 'hiper' },
      { label: 'odchylenie ze zwracaniem (wzór)', text: fmtFixed(binSd(s.N, s.K, s.n), 2), value: binSd(s.N, s.K, s.n), tag: 'dwum' },
      { label: 'czynnik części puli', text: fmtFixed(factor(s.N, s.n), 3), value: factor(s.N, s.n), tag: 'czynnik' },
      { label: `co najmniej ${awariiD(s.k)} w danych`, text: `${fmtInt(x)} z ${fmtInt(s.reps)} (${fmtPct(x / s.reps, 1)})`, tag: 'ogon', strong: true },
      { label: `szansa co najmniej ${awariiD(s.k)} bez zwracania`, text: fmtPct(hyperAtLeast(s.k, s.N, s.K, s.n), 1), value: hyperAtLeast(s.k, s.N, s.K, s.n), tag: 'hiper' },
      { label: `szansa co najmniej ${awariiD(s.k)} ze zwracaniem`, text: fmtPct(binAtLeast(s.k, s.n, s.K / s.N), 1), value: binAtLeast(s.k, s.n, s.K / s.N), tag: 'dwum' },
    ];
    if (s.replace) {
      out.push({ label: 'powtórzone sesje w próbie, średnio z danych', text: fmtNum(repeats(s), 2), value: round(repeats(s), 2) });
      out.push({ label: 'powtórzone sesje w próbie, wzór', text: fmtNum(expectedRepeats(s.N, s.n), 2), value: round(expectedRepeats(s.N, s.n), 2) });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const out = sdFormulas(s.N, s.K, s.n);
    if (s.replace) {
      const hit = round(1 - (1 - 1 / s.N) ** s.n, 4);
      const v = s.n - s.N * hit;
      out.push({
        result: term('powtórzone sesje w próbie, średnio', v, fmtFixed(v, 2)),
        expr: [term('wielkość próby n', s.n, fmtInt(s.n)), '−', term('wielkość puli N', s.N, fmtInt(s.N)), '×', term('część puli wylosowana choć raz', hit, fmtFixed(hit, 4))],
        note: 'Część puli wylosowana choć raz = 1 − (1 − 1 / N) do potęgi n: każda sesja omija wszystkie n losowań z szansą (1 − 1 / N) do potęgi n.',
      });
    }
    return out;
  },
};
