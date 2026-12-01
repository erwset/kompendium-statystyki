/**
 * Lekcja 4.16 — piaskownica: pięć sposobów zamiany liczby 0–1 na wartość. Stan powstaje w init (scena i odczyty
 * policzone raz); strumienie losowań te same co w krokach, więc przy ustawieniach domyślnych (wykładniczy, 30 s,
 * 2 000 losowań) histogram jest ten z kroku 1.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { Color, Demo, Env, Readout, SceneSpec } from '../../engine/types';
import { aliasPick, boxMuller } from '../../stats/generators';
import { normalPdf } from '../../stats/prob';
import {
  FRAME_MEAN, FRAME_SD, HUMP, MEAN_GAP, NZ, N_GAPS, PARETO_SCALE, S_ALIAS, S_CLOUD, S_REJECT, S_SAND, S_U, S_ZONE, TWO_HUMPS, ZONE_NAMES, ZONE_SHARES,
  SUM_N, SUM_REACH, TAIL_K, acceptShare, aliasColumns, aliasTable, beyond, bellTail, ceilingOk, cumulativeShares, densityMoments, drawSum12, gapOf, moments, paretoOf, runRejection, sumTail, zoneOf,
  type Density,
} from './model';
import { aliasScene, fmtSci, histScene, rejectScene, zoneScene } from './scene';

export const METHODS = ['odwracanie', 'aliasy', 'odrzucanie', 'boxmuller', 'suma12'] as const;
type Method = (typeof METHODS)[number];
const METHOD_LABELS: Record<Method, string> = {
  odwracanie: 'odwracanie dystrybuanty', aliasy: 'metoda aliasów', odrzucanie: 'odrzucanie pod krzywą', boxmuller: 'Box–Muller', suma12: 'suma 12 liczb minus 6',
};
const DISTS = [{ value: 'wykladniczy', label: 'wykładniczy' }, { value: 'pareto', label: 'Pareto' }, { value: 'odcinki', label: 'własne odcinki stref' }];
const DEFAULT_WEIGHTS = ZONE_SHARES.map((w) => Math.round(w * 100));
const CEILING = { min: 0.02, max: 0.2, step: 0.005 };

interface SB { scene: SceneSpec; readouts: Readout[] }
const r = (label: string, text: string, strong = false): Readout => ({ label, text, strong });
const pm = (xs: readonly number[]): [Readout, Readout] => {
  const m = moments(xs);
  return [r('średnia z próby', fmtFixed(m.mean, 2)), r('odchylenie z próby', fmtFixed(m.sd, 2))];
};
const first = (text: string): Readout => r('pierwsze losowanie', text);
const z3 = (z: number): number => Math.round(z * 1000) / 1000;
/** Oczekiwana liczba: od 10 w górę z jednym miejscem, poniżej z dwiema cyframi znaczącymi („0,034”). */
export const expText = (x: number): string => (x <= 0 ? '0' : x >= 10 ? fmtFixed(x, 1) : fmtFixed(x, Math.max(1, 1 - Math.floor(Math.log10(x)))));

function histOf(xs: readonly number[], lo: number, hi: number, bins: number): { counts: number[]; over: number } {
  const counts = new Array<number>(bins).fill(0);
  let over = 0;
  for (const x of xs) {
    if (x >= lo && x < hi) counts[Math.floor(((x - lo) / (hi - lo)) * bins)]++;
    else over++;
  }
  return { counts, over };
}
const overText = (over: number): string | null => (over > 0 ? `poza osią: ${fmtInt(over)}` : null);

function inversion(env: Env, n: number, dist: string): SB {
  if (dist === 'odcinki') return zones(env, n, 'odcinki');
  const rng = env.rng(S_U), us = Array.from({ length: n }, () => rng.float());
  if (dist === 'pareto') {
    const shape = Number(env.params.wykladnik), d = paretoOf(shape), xs = us.map((u) => d.quantile(u)), lo = PARETO_SCALE, hi = 60, bins = 25;
    const h = histOf(xs, lo, hi, bins), bw = (hi - lo) / bins, m = moments(xs);
    const meanTrue = d.mean, sdTrue = Math.sqrt(d.variance);
    const marks = [{ x: m.mean, text: `średnia z próby ${fmtFixed(m.mean, 1)} s`, color: 'orange' as const }].filter((q) => q.x >= lo && q.x < hi);
    return {
      scene: histScene({ lo, hi, counts: h.counts, expected: (x) => n * shapeDensity(shape, x) * bw, xTitle: 'przerwa [s]', xTicks: axisTicks([lo, hi], 5, fmtInt), marks, over: overText(h.over), caption: `Pareto: najkrótsza przerwa ${fmtInt(PARETO_SCALE)} s, długi ogon. Linia: gęstość z rachunku.` }),
      readouts: [
        r('losowań', fmtInt(n)), first(`u = ${fmtFixed(us[0], 3)} → ${fmtInt(PARETO_SCALE)} × (1 − ${fmtFixed(us[0], 3)})^(−1 / ${fmtNum(shape, 1)}) = ${fmtFixed(xs[0], 2)} s`),
        r('średnia z próby', `${fmtFixed(m.mean, 2)} s`), r('średnia prawdziwa', Number.isFinite(meanTrue) ? `${fmtFixed(meanTrue, 2)} s` : 'nieskończona'),
        r('odchylenie z próby', `${fmtFixed(m.sd, 2)} s`), r('odchylenie prawdziwe', Number.isFinite(sdTrue) ? `${fmtFixed(sdTrue, 2)} s` : 'nieskończone (przy wykładniku 2 lub mniejszym)', true),
      ],
    };
  }
  const mean = Number(env.params.srednia), xs = us.map((u) => gapOf(u, mean)), hi = mean * 5, bins = 25, h = histOf(xs, 0, hi, bins), bw = hi / bins, m = moments(xs);
  const marks: Array<{ x: number; text: string; color: Color }> = [{ x: mean, text: `średnia prawdziwa ${fmtInt(mean)} s`, color: 'accent' }, { x: m.mean, text: `z próby ${fmtFixed(m.mean, 1)} s`, color: 'orange' }];
  return {
    scene: histScene({
      lo: 0, hi, counts: h.counts, expected: (x) => (n * Math.exp(-x / mean) * bw) / mean, xTitle: 'przerwa [s]', xTicks: axisTicks([0, hi], 5, fmtInt),
      marks: marks.filter((q) => q.x < hi),
      over: overText(h.over), caption: 'Słupki: losowania. Linia: gęstość wykładnicza z rachunku.',
    }),
    readouts: [
      r('losowań', fmtInt(n)), first(`u = ${fmtFixed(us[0], 3)} → −${fmtInt(mean)} × ln(1 − ${fmtFixed(us[0], 3)}) = ${fmtFixed(xs[0], 2)} s`),
      r('średnia z próby', `${fmtFixed(m.mean, 2)} s`), r('średnia prawdziwa', `${fmtInt(mean)} s`), r('odchylenie z próby', `${fmtFixed(m.sd, 2)} s`), r('odchylenie prawdziwe', `${fmtInt(mean)} s`, true),
    ],
  };
}
const shapeDensity = (shape: number, x: number): number => (shape * PARETO_SCALE ** shape) / x ** (shape + 1);

const weightsOf = (env: Env): number[] => DEFAULT_WEIGHTS.map((_, i) => Number(env.params[`w${i}`]));
const normalize = (w: readonly number[]): number[] => {
  const t = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / t);
};
const zoneReadouts = (counts: readonly number[], shares: readonly number[], n: number): Readout[] =>
  counts.map((c, i) => r(ZONE_NAMES[i], `${fmtPct(c / n, 1)} (rachunek ${fmtPct(shares[i], 1)})`));

function zones(env: Env, n: number, kind: 'odcinki' | 'aliasy'): SB {
  const w = normalize(weightsOf(env)), counts = new Array<number>(NZ).fill(0);
  if (kind === 'odcinki') {
    const rng = env.rng(S_ZONE);
    let u0 = 0;
    for (let i = 0; i < n; i++) {
      const u = rng.float();
      if (i === 0) u0 = u;
      counts[zoneOf(u, w)]++;
    }
    const cum = cumulativeShares(w), hit = zoneOf(u0, w);
    return {
      scene: zoneScene({ shares: w, counts, u: u0, caption: 'Odcinki osi mają długości wag. Słupki: losowania. Kreska: ile wypadłoby przy szansach równych odcinkom.' }),
      readouts: [r('losowań', fmtInt(n)), first(`u = ${fmtFixed(u0, 3)} leży w odcinku strefy ${ZONE_NAMES[hit]} (${fmtFixed(hit === 0 ? 0 : cum[hit - 1], 2)}–${fmtFixed(cum[hit], 2)})`), ...zoneReadouts(counts, w, n)],
    };
  }
  const table = aliasTable(w), rng = env.rng(S_ALIAS);
  let a1 = 0, a2 = 0, firstPick = 0;
  for (let i = 0; i < n; i++) {
    const u1 = rng.float(), u2 = rng.float(), z = aliasPick(table, u1, u2);
    if (i === 0) [a1, a2, firstPick] = [u1, u2, z];
    counts[z]++;
  }
  const col = Math.min(NZ - 1, Math.floor(a1 * NZ)), th = table.threshold[col];
  return {
    scene: aliasScene({
      table, columns: aliasColumns(table, w, table.steps.length), showTable: true, example: { column: col, u2: a2 },
      caption: 'Niebieska część kolumny to jej strefa, pomarańczowa to kawałek innej. Kropka: druga liczba z pierwszego losowania.',
    }),
    readouts: [
      r('losowań', fmtInt(n)),
      first(`u₁ = ${fmtFixed(a1, 3)} → kolumna ${ZONE_NAMES[col]}; u₂ = ${fmtFixed(a2, 3)} ${a2 < th ? '<' : '≥'} próg ${fmtFixed(th, 2)} → ${ZONE_NAMES[firstPick]}`),
      ...zoneReadouts(counts, w, n),
    ],
  };
}

function rejection(env: Env, n: number): SB {
  const d: Density = env.params.krzywa === 'dwa' ? TWO_HUMPS : HUMP, c = Number(env.params.sufit), ok = ceilingOk(c, d);
  const run = runRejection(env.rng(S_REJECT), d, c, n, 1500), exact = acceptShare(d, c), p0 = run.points[0];
  const m = moments(run.samples), t = densityMoments(d);
  return {
    scene: rejectScene({
      d, ceiling: c, points: run.points, accepted: run.samples, total: n, bad: !ok, tries: run.tries,
      caption: ok ? 'Niebieskie punkty są przyjęte, pomarańczowe odrzucone. Pod spodem histogram przyjętych i linia z rachunku.' : 'Sufit przecina krzywą: wierzchołek jest ścięty, więc histogram (pomarańczowy) ma spłaszczony szczyt.',
    }),
    readouts: [
      r('przyjętych', fmtInt(n)), first(`punkt: x = ${fmtFixed(p0.x, 2)} ms, wysokość ${fmtFixed(p0.y, 3)}; krzywa tam ma ${fmtFixed(d.f(p0.x), 3)} → ${p0.accepted ? 'przyjęty' : 'odrzucony'}`),
      r('odsetek przyjętych z próby', fmtPct(run.rate, 1)), r('odsetek z rachunku', fmtPct(exact, 1), true),
      r('średnia z próby', `${fmtFixed(m.mean, 2)} ms`), r('średnia prawdziwa', `${fmtFixed(t.mean, 2)} ms`),
      r('odchylenie z próby', `${fmtFixed(m.sd, 2)} ms`), r('odchylenie prawdziwe', `${fmtFixed(t.sd, 2)} ms`),
      r('sufit', ok ? 'nie niżej niż wierzchołek krzywej' : 'niżej niż wierzchołek: rozkład zniekształcony'),
    ],
  };
}

function bell(env: Env, n: number, sum: boolean): SB {
  const mu = Number(env.params.mu), sd = Number(env.params.sd), zs: number[] = [];
  let pair: [number, number] | null = null, firstSum = 0;
  if (sum) {
    const rng = env.rng(S_SAND);
    for (let i = 0; i < n; i++) {
      const z = drawSum12(rng);
      if (i === 0) firstSum = z;
      zs.push(z);
    }
  } else {
    const rng = env.rng(S_CLOUD);
    while (zs.length < n) {
      const u1 = 1 - rng.float(), u2 = rng.float(), p = boxMuller(u1, u2);
      if (zs.length === 0) pair = [u1, u2];
      zs.push(p[0]);
      if (zs.length < n) zs.push(p[1]);
    }
  }
  const xs = zs.map((z) => mu + sd * z), lo = mu - 4 * sd, hi = mu + 4 * sd, bins = 32, h = histOf(xs, lo, hi, bins), bw = (hi - lo) / bins;
  const k = beyond(zs, TAIL_K), tail = sum ? sumTail(TAIL_K) : bellTail(TAIL_K), kText = fmtCount(TAIL_K, 'odchylenie', 'odchylenia', 'odchyleń');
  const tailRows: Readout[] = [
    r(`dalej niż ${kText}: z próby`, `${fmtCount(k, 'losowanie', 'losowania', 'losowań')} z ${fmtInt(n)}${k > 0 ? ` (${fmtSci(k / n)})` : ''}`),
    r(sum ? 'z rachunku dla sumy 12' : 'z rachunku dla dzwonu', fmtSci(tail), true),
    r('oczekiwana liczba w tej próbie', expText(tail * n)),
  ];
  if (sum) tailRows.push(r('dzwon (rachunek)', `${fmtSci(bellTail(TAIL_K))}, czyli ${krotnie(bellTail(TAIL_K) / tail, 1)} częściej`));
  const [p1, p2] = pm(xs);
  return {
    scene: histScene({
      lo, hi, counts: h.counts, expected: (x) => n * normalPdf(x, mu, sd) * bw, xTitle: 'czas klatki [ms]', xTicks: axisTicks([lo, hi], 5, (v) => fmtNum(v, 1)),
      marks: [{ x: mu, text: `średnia ${fmtNum(mu, 1)} ms`, color: 'accent' }], over: overText(h.over), barColor: sum ? 'orange' : 'blue',
      caption: sum ? 'Suma 12 liczb minus 6, przeskalowana na czas klatki. Linia: dzwon z rachunku.' : 'Box–Muller: dwie liczby normalne z każdej pary. Linia: dzwon z rachunku.',
    }),
    readouts: [
      r('losowań', fmtInt(n)),
      first(sum ? `suma ${fmtInt(SUM_N)} liczb minus ${fmtInt(SUM_REACH)} = ${fmtFixed(z3(firstSum), 3)} → ${fmtNum(mu, 1)} + ${fmtNum(sd, 1)} × ${fmtFixed(z3(firstSum), 3)} = ${fmtFixed(mu + sd * z3(firstSum), 2)} ms`
        : `u₁ = ${fmtFixed((pair as [number, number])[0], 3)}, u₂ = ${fmtFixed((pair as [number, number])[1], 3)} → z₁ = ${fmtFixed(z3(zs[0]), 3)} → ${fmtNum(mu, 1)} + ${fmtNum(sd, 1)} × ${fmtFixed(z3(zs[0]), 3)} = ${fmtFixed(mu + sd * z3(zs[0]), 2)} ms`),
      r('średnia z próby', `${p1.text} ms`), r('średnia prawdziwa', `${fmtNum(mu, 1)} ms`), r('odchylenie z próby', `${p2.text} ms`), r('odchylenie prawdziwe', `${fmtNum(sd, 1)} ms`),
      ...tailRows,
    ],
  };
}

export const sandbox: Demo<SB> = {
  params: [
    { id: 'metoda', label: 'Sposób', kind: 'choice', default: 'odwracanie', options: METHODS.map((m) => ({ value: m, label: METHOD_LABELS[m] })) },
    { id: 'rozklad', label: 'Odwracanie: rozkład', kind: 'choice', default: 'wykladniczy', options: DISTS },
    { id: 'srednia', label: 'Wykładniczy: średnia przerwa [s]', kind: 'slider', default: MEAN_GAP, min: 1, max: 120, step: 1, format: (v) => `${fmtInt(v)} s` },
    { id: 'wykladnik', label: 'Pareto: wykładnik', kind: 'slider', default: 2, min: 1.2, max: 5, step: 0.1, format: (v) => fmtNum(v, 1) },
    ...DEFAULT_WEIGHTS.map((w, i) => ({ id: `w${i}`, label: `Waga strefy ${ZONE_NAMES[i]}`, kind: 'slider' as const, default: w, min: 1, max: 60, step: 1, format: (v: number) => fmtInt(v) })),
    { id: 'krzywa', label: 'Odrzucanie: krzywa', kind: 'choice', default: 'garb', options: [{ value: 'garb', label: 'jeden garb' }, { value: 'dwa', label: 'dwa garby' }] },
    { id: 'sufit', label: 'Odrzucanie: sufit prostokąta [na ms]', kind: 'slider', default: HUMP.peak, ...CEILING, format: (v) => fmtNum(v, 3) },
    { id: 'mu', label: 'Dzwon: średnia czasu klatki [ms]', kind: 'slider', default: FRAME_MEAN, min: 5, max: 30, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'sd', label: 'Dzwon: odchylenie [ms]', kind: 'slider', default: FRAME_SD, min: 0.5, max: 5, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'losowania', label: 'Liczba losowań', kind: 'slider', default: N_GAPS, min: 100, max: 100_000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
  ],
  init: (env): SB => {
    const n = Math.round(Number(env.params.losowania));
    switch (String(env.params.metoda) as Method) {
      case 'aliasy': return zones(env, n, 'aliasy');
      case 'odrzucanie': return rejection(env, n);
      case 'boxmuller': return bell(env, n, false);
      case 'suma12': return bell(env, n, true);
      default: return inversion(env, n, String(env.params.rozklad));
    }
  },
  view: (s) => s.scene,
  readouts: (s) => s.readouts,
  intro: `Wybierz sposób i patrz na histogram z krzywą z rachunku. Przy odwracaniu wybierz rozkład: wykładniczy ze średnią, Pareto z wykładnikiem albo własne odcinki stref (te same wagi co przy aliasach). Odrzucanie ma suwak sufitu; poniżej ${fmtNum(HUMP.peak, 3)} wierzchołek jest ścięty. Box–Muller i suma 12 liczb dzielą suwaki średniej i odchylenia dzwonu; porównaj ich szansę „dalej niż ${fmtCount(TAIL_K, 'odchylenie', 'odchylenia', 'odchyleń')}”. Pole „Ziarno” pod sceną losuje od nowa.`,
};
