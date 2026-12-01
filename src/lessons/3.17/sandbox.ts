/**
 * Lekcja 3.17 — piaskownica: dowolna mieszanka dwóch (albo trzech) grup sprzętu.
 * Domyślne ustawienia = kroki: te same udziały, środki, odchylenie, ziarno i strumień, więc te same sesje.
 */
import { NO_VALUE, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { normalDist, normalSf } from '../../stats/dist';
import {
  BIN, BUDGET, M_STRONG, M_WEAK, N, SD, W_WEAK, avgQuantile, binGroups, count, dataSplit, drawMix, humps, mixMean, mixPdf, mixQuantile, mixSd, mixSf, type Data, type Mix,
} from './model';
import { SAND_BOX, SAND_CAM, chartActors, mixCurves, niceMax, pct1 } from './scene';

export const MEDIUM_SHARE = 0.3;

export interface SandState {
  data: Data;
  mix: Mix;
  budget: number;
  color: boolean;
  bell: boolean;
  domain: [number, number];
  yMax: number;
  outside: number;
}

/** Mieszanka z ustawień: dwie grupy albo (przełącznik) trzecia, średnia, w połowie między środkami. */
export function sandMix(p: Env['params']): { mix: Mix; shares: number[]; means: number[] } {
  const w = Number(p.udzial) / 100;
  const mw = Number(p.slaby);
  const ms = Number(p.mocny);
  const sd = Number(p.odchylenie);
  if (p.trzecia === true) {
    const shares = [w * (1 - MEDIUM_SHARE), MEDIUM_SHARE, (1 - w) * (1 - MEDIUM_SHARE)];
    const means = [mw, (mw + ms) / 2, ms];
    return { mix: { comps: shares.map((s, k) => ({ w: s, m: means[k] })), sd }, shares, means };
  }
  return { mix: { comps: [{ w, m: mw }, { w: 1 - w, m: ms }], sd }, shares: [w, 0, 1 - w], means: [mw, 0, ms] };
}

function init(env: Env): SandState {
  const { mix, shares, means } = sandMix(env.params);
  const n = Math.round(Number(env.params.n));
  const data = drawMix(env, shares, means, mix.sd, n);
  const budget = Number(env.params.budzet);
  const ms = mix.comps.map((c) => c.m);
  const lo = Math.max(0, Math.min(Math.floor((Math.min(...ms) - 4 * mix.sd) / 2) * 2, Math.floor(budget) - 1));
  const hi = Math.max(Math.ceil((Math.max(...ms) + 4 * mix.sd) / 2) * 2, Math.ceil(budget) + 1);
  const domain: [number, number] = [lo, hi];
  const bins = binGroups(data.values, data.hw, domain, BIN);
  let peak = 0;
  for (let x = lo; x <= hi; x += 0.05) peak = Math.max(peak, n * BIN * mixPdf(mix, x));
  for (let j = 0; j < bins[0].length; j++) peak = Math.max(peak, bins[0][j] + bins[1][j] + bins[2][j]);
  const outside = count(data.values, (v) => v < lo || v >= hi);
  return { data, mix, budget, color: env.params.kolor === true, bell: env.params.dzwon !== false, domain, yMax: niceMax(1.1 * peak), outside };
}

export const sandbox: Demo<SandState> = {
  params: [
    { id: 'udzial', label: 'Udział słabego (%)', kind: 'slider', default: 100 * W_WEAK, min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'slaby', label: 'Środek słabego (ms)', kind: 'slider', default: M_WEAK, min: 10, max: 35, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'mocny', label: 'Środek mocnego (ms)', kind: 'slider', default: M_STRONG, min: 10, max: 35, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'odchylenie', label: 'Odchylenie w grupach (ms)', kind: 'slider', default: SD, min: 0.5, max: 5, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'budzet', label: 'Budżet (ms)', kind: 'slider', default: BUDGET, min: 10, max: 35, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: N, min: 100, max: 10000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'kolor', label: 'Pokoloruj według sprzętu', kind: 'toggle', default: false },
    { id: 'dzwon', label: 'Pokaż dzwon całości', kind: 'toggle', default: true },
    { id: 'trzecia', label: 'Trzecia grupa (średni sprzęt)', kind: 'toggle', default: false },
  ],
  init,
  view: (s) => {
    const right = (s.budget - s.domain[0]) / (s.domain[1] - s.domain[0]) > 0.55;
    return {
      camera: SAND_CAM,
      actors: chartActors({
        id: 'pias', box: SAND_BOX, domain: s.domain, yMax: s.yMax, xStep: 4, xTitle: 'średni czas klatki sesji [ms]', yTitle: 'sesje w koszyku',
        bins: binGroups(s.data.values, s.data.hw, s.domain, BIN), color: s.color, curves: mixCurves(s.mix, s.data.values.length * BIN, { bell: s.bell }),
        markers: [{ key: 'budzet', x: s.budget, color: 'accent', text: `budżet ${fmtNum(s.budget, 1)} ms`, row: 1, anchor: right ? 'right' : 'left', tag: 'budzet' }],
        shadeFrom: s.budget,
      }),
      caption: s.color ? 'Kolory to podgląd prawdy z generatora: w prawdziwej tabeli kolumny ze sprzętem nie ma.' : 'Szare klocki: tabela bez kolumny ze sprzętem. Cienkie krzywe: grupy × wagi, gruba: całość.',
    };
  },
  readouts: (s) => {
    const d = dataSplit(s.data);
    const n = s.data.values.length;
    const m = mixMean(s.mix);
    const sd = mixSd(s.mix);
    const within = s.mix.sd * s.mix.sd;
    const between = sd * sd - within;
    const sf = mixSf(s.mix, s.budget);
    const weakSf = s.mix.comps[0].w * normalSf(s.budget, s.mix.comps[0].m, s.mix.sd);
    const bellSf = normalSf(s.budget, m, sd);
    const above = count(s.data.values, (v) => v > s.budget);
    const share = sf > 1e-9 && s.mix.comps[0].w > 0 ? pct1(weakSf / sf) : NO_VALUE;
    const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;
    const ms1 = (x: number): string => `${fmtFixed(x, 1)} ms`; // średnia i percentyle z jednym miejscem, jak w krokach
    const out: Readout[] = [
      { label: 'średnia: wzór / dane', text: `${ms1(m)} / ${ms1(d.mean)}`, value: m },
      { label: 'odchylenie: wzór / dane', text: `${ms2(sd)} / ${ms2(d.sd)}`, value: sd },
      { label: 'wariancja wewnątrz grup: wzór / dane', text: `${fmtFixed(within, 2)} / ${fmtFixed(d.within, 2)}` },
      { label: 'wariancja między grupami: wzór / dane', text: `${fmtFixed(between, 2)} / ${fmtFixed(d.between, 2)}` },
      { label: `powyżej ${fmtNum(s.budget, 1)} ms: mieszanka / dzwon / dane`, text: `${pct1(sf)} / ${pct1(bellSf)} / ${pct1(above / n)}`, value: 100 * sf, tag: 'budzet', strong: true },
      { label: 'słaby wśród przekraczających (wzór)', text: share },
      { label: 'p95 całości / ważona średnia p95 grup', text: `${ms1(mixQuantile(s.mix, 0.95))} / ${ms1(avgQuantile(s.mix, 0.95))}` },
      { label: 'dzwon całości: p95', text: ms1(normalDist(m, sd).quantile(0.95)) },
      { label: 'liczba garbów krzywej', text: fmtInt(humps(s.mix)) },
    ];
    if (s.outside > 0) out.push({ label: 'sesje poza osią (w tym czasy poniżej 0 ms — granica modelu dzwonu)', text: fmtInt(s.outside) });
    return out;
  },
  intro: `Ustaw udział słabego, oba środki i odchylenie w grupach. Porównaj odsetek powyżej budżetu z mieszanki i z jednego dzwonu, a p95 całości ze średnią p95 grup. Zbliżaj środki do siebie i patrz, przy jakiej różnicy znika drugi garb (odczyt „liczba garbów krzywej”). Przełącznik „Trzecia grupa” dodaje średni sprzęt: ${fmtPct(MEDIUM_SHARE)} sesji, środek w połowie między słabym a mocnym. Ziarno zmienisz polem „Ziarno” pod sceną.`,
};
