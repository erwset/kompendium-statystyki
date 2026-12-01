/**
 * Lekcja 3.9 — pułapki.
 * 1. „p99 policzę ze wzoru dzwonu” — klatki z maszyny Holu, z których 2% to piki 30–60 ms; dzwon o średniej
 *    i odchyleniu z danych nałożony na histogram, dwa znaczniki p99 (z dzwonu i z danych).
 * 2. „Średnia ± 2 odchylenia dla czasu ładowania” — histogram logarytmiczno-normalnych czasów ładowania
 *    (średnia 4 s, odchylenie 3 s) z nałożonym dzwonem i polem dzwonu poniżej zera.
 * Liczby w tekstach — ze wzorów (mieszanka, logarytmiczno-normalny); liczby z losowania — w odczytach.
 */
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { Demo, Readout, Trap } from '../../engine/types';
import { uniformDist } from '../../stats/dist';
import { normalPdf } from '../../stats/prob';
import {
  LOAD,
  LOAD_BELL_OVER,
  LOAD_NEG,
  LOAD_TRUE_OVER,
  LOG_MEDIAN,
  MIX_MEAN,
  MIX_P95,
  MIX_P95_BELL,
  MIX_P99,
  MIX_P99_BELL,
  MIX_SD,
  MU,
  N,
  SD,
  SPIKES,
  STREAM_TRAP_LOAD,
  STREAM_TRAP_SPIKES,
  Z95,
  Z99,
  countAbove,
  dataStats,
  drawInfluences,
  drawLoads,
  frameTimes,
} from './model';
import { BOX_SMALL, SMALL_CAM, SMALL_TOP, barsOf, bellPoints, chartActors, frame, loadChart, pct1 } from './scene';

const T_MU = fmtNum(MU, 1);
const T_SD = fmtNum(SD, 1);
const SHARE = `${fmtInt(100 * SPIKES.share)}%`;
const PIKI = `${fmtInt(SPIKES.lo)}–${fmtInt(SPIKES.hi)} ms`;
const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;
const ms1 = (x: number): string => `${fmtFixed(x, 1)} ms`;

// ───────────────────────────── pułapka 1: piki ─────────────────────────────

interface SpikeState {
  spikes: boolean;
  v: Float64Array;
}
const SPIKE_DOMAIN: [number, number] = [5, 62];
const SPIKE_BIN = 0.5;
const spikeCache = new Map<string, Float64Array>();

const spikeDemo: Demo<SpikeState> = {
  params: [{ id: 'piki', label: `Piki: ${SHARE} klatek po ${PIKI}`, kind: 'toggle', default: true }],
  init(env) {
    const spikes = env.params.piki !== false;
    const key = `${env.seed}|${spikes}`;
    let v = spikeCache.get(key);
    if (!v) {
      const base = frameTimes(drawInfluences(env, STREAM_TRAP_SPIKES));
      const u = uniformDist(0, 1).sampleMany(env.rng(STREAM_TRAP_SPIKES + 1).fork(), 2 * N);
      v = spikes ? base.map((x, i) => (u[2 * i] < SPIKES.share ? SPIKES.lo + (SPIKES.hi - SPIKES.lo) * u[2 * i + 1] : x)) : base;
      if (spikeCache.size > 20) spikeCache.clear();
      spikeCache.set(key, v);
    }
    return { spikes, v };
  },
  view(s) {
    const st = dataStats(s.v);
    const counts: number[] = new Array(Math.round((SPIKE_DOMAIN[1] - SPIKE_DOMAIN[0]) / SPIKE_BIN)).fill(0);
    for (const x of s.v) {
      const b = Math.floor((x - SPIKE_DOMAIN[0]) / SPIKE_BIN);
      if (b >= 0 && b < counts.length) counts[b]++;
    }
    const scale = N * SPIKE_BIN;
    const top = 1.15 * Math.max(...counts, scale * normalPdf(0, 0, st.sd));
    const p99b = st.mean + Z99 * st.sd;
    const ch = chartActors({
      id: 'p1-',
      box: BOX_SMALL,
      visible: true,
      domain: SPIKE_DOMAIN,
      top,
      // Piki są nieliczne (kilka klatek na koszyk), więc niepuste słupki mają minimalną widoczną wysokość.
      bars: barsOf(counts, SPIKE_DOMAIN[0], SPIKE_BIN, (c, a, b) => `${fmtNum(a, 1)}–${fmtNum(b, 1)} ms: ${fmtInt(c)}`).map((b) => ({ ...b, h: b.h > 0 ? Math.max(b.h, 0.015 * top) : 0 })),
      lines: [{ key: 'dzwon', points: bellPoints(SPIKE_DOMAIN, st.mean, st.sd, scale, 300), color: 'muted', width: 2.5, dashed: true, tags: ['dzwon'] }],
      markers: [
        { key: 'p99b', value: p99b, text: `p99 z dzwonu ${fmtFixed(p99b, 1)}`, row: 0, tag: 'p99' },
        { key: 'p99d', value: st.p99, text: `p99 z danych ${fmtFixed(st.p99, 1)}`, row: s.spikes ? 0 : 1, color: 'orange', tag: 'p99' },
      ],
      xTicks: [10, 20, 30, 40, 50, 60],
      xFmt: (x) => fmtInt(x),
      yTicks: niceTicks(0, top, 4),
      yFmt: fmtInt,
      xTitle: 'czas klatki (ms)',
      yTitle: 'klatki',
    });
    const title = s.spikes ? `Hol z pikami: ${SHARE} klatek trwa ${PIKI}` : 'Hol bez pików';
    return frame(SMALL_CAM, ch.actors, ch.labels, title, 'słupki: klatki · przerywana: dzwon o średniej i odchyleniu z danych · kreski: p99', `Dwa znaczniki p99: z przepisu „średnia + ${fmtFixed(Z99, 3)} × odchylenie” i policzony wprost z klatek.`, SMALL_TOP);
  },
  readouts(s): Readout[] {
    const st = dataStats(s.v);
    return [
      { label: 'średnia z danych (ms)', text: fmtFixed(st.mean, 2), value: Math.round(st.mean * 100) / 100 },
      { label: 'odchylenie z danych (ms)', text: fmtFixed(st.sd, 2), value: Math.round(st.sd * 100) / 100 },
      { label: 'p99 z dzwonu (ms)', text: fmtFixed(st.mean + Z99 * st.sd, 1), value: Math.round(10 * (st.mean + Z99 * st.sd)) / 10, tag: 'p99' },
      { label: 'p99 z danych (ms)', text: fmtFixed(st.p99, 1), value: Math.round(10 * st.p99) / 10, tag: 'p99', strong: true },
      { label: 'p95 z dzwonu (ms)', text: fmtFixed(st.mean + Z95 * st.sd, 1), value: Math.round(10 * (st.mean + Z95 * st.sd)) / 10 },
      { label: 'p95 z danych (ms)', text: fmtFixed(st.p95, 1), value: Math.round(10 * st.p95) / 10, strong: true },
    ];
  },
};

// ───────────────────────────── pułapka 2: czas ładowania ─────────────────────────────

interface LoadState {
  bell: boolean;
  load: Float64Array;
}
const loadDemo: Demo<LoadState> = {
  params: [{ id: 'dzwon', label: 'Dzwon o tej samej średniej i odchyleniu', kind: 'toggle', default: true }],
  init: (env) => ({ bell: env.params.dzwon !== false, load: drawLoads(env, STREAM_TRAP_LOAD) }),
  view(s) {
    const ch = chartActors(loadChart(s.load, true, BOX_SMALL, s.bell));
    const legend = s.bell ? 'słupki: ładowania · przerywana: dzwon o tej samej średniej i odchyleniu · pomarańczowe: < 0 s' : 'słupki: ładowania (żadne nie trwa krócej niż 0 s)';
    return frame(SMALL_CAM, ch.actors, ch.labels, `Czas ładowania: średnia ${fmtInt(LOAD.mean)} s, odchylenie ${fmtInt(LOAD.sd)} s`, legend, 'Histogram czasów ładowania sceny: garb przesunięty w lewo i długi ogon w prawo.', SMALL_TOP);
  },
  readouts(s): Readout[] {
    const over = countAbove(s.load, LOAD.limit) / LOAD.n;
    let mn = Infinity;
    for (const x of s.load) mn = Math.min(mn, x);
    return [
      { label: 'dzwon: ładowań krótszych niż 0 s', text: pct1(LOAD_NEG), value: Math.round(1000 * LOAD_NEG) / 1000, tag: 'ujemne' },
      { label: 'najkrótsze ładowanie w danych (s)', text: fmtFixed(mn, 2), value: Math.round(100 * mn) / 100 },
      { label: `dzwon: ponad ${fmtInt(LOAD.limit)} s`, text: pct1(LOAD_BELL_OVER), value: Math.round(1000 * LOAD_BELL_OVER) / 1000, tag: 'limit' },
      { label: `dane: ponad ${fmtInt(LOAD.limit)} s`, text: pct1(over), value: Math.round(1000 * over) / 1000, tag: 'limit', strong: true },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'p99-ze-wzoru',
    title: 'p99 ze wzoru dzwonu',
    claim: `„Czas klatki jest normalny, więc p99 policzę ze wzoru: średnia + ${fmtFixed(Z99, 3)} × odchylenie = ${fmtFixed(MIX_MEAN, 2)} + ${fmtFixed(Z99, 3)} × ${fmtFixed(MIX_SD, 2)} = ${ms2(MIX_P99_BELL)}.”`,
    body: `W długim biegu takie klatki mają średnią ${fmtFixed(MIX_MEAN, 2)} ms i odchylenie ${fmtFixed(MIX_SD, 2)} ms (w pokazanych danych prawie tyle samo — odczyty pod sceną): ${fmtInt(100 - 100 * SPIKES.share)}% to zwykły dzwon (średnia ${T_MU} ms, odchylenie ${T_SD} ms), a ${SHARE} to piki ${PIKI}: zbieranie śmieci, kompilacja shaderów. Taki zbiór dzwonem nie jest: to [[mieszanka]] dwóch grup.\n\nPrawdziwy p99 to ok. ${ms1(MIX_P99)}, ${krotnie(MIX_P99 / MIX_P99_BELL)} więcej niż wzór. Dzwon myli się też w drugą stronę: p95 ze wzoru = ${fmtFixed(MIX_MEAN, 2)} + ${fmtFixed(Z95, 3)} × ${fmtFixed(MIX_SD, 2)} = ${ms2(MIX_P95_BELL)}, a naprawdę p95 to ${ms1(MIX_P95)}, bo piki napompowały odchylenie, choć zwykłe klatki siedzą w wąskim garbie.\n\nPrzepis „średnia + wynik z × odchylenie” działa tylko wtedy, gdy kształt jest dzwonem. Przy pikach licz [[percentyl|percentyle]] wprost z danych.`,
    watch: `Porównaj dwa znaczniki p99 i odczyty p95. Wyłącz piki: dzwon nakrywa histogram, a oba znaczniki p99 stają obok siebie.`,
    demo: spikeDemo,
    fix: { lessonId: '3.17', text: 'Mieszanki rozkładów' },
  },
  {
    id: 'ladowanie-2-odchylenia',
    title: 'Średnia ± 2 odchylenia dla czasu ładowania',
    claim: `„95% ładowań mieści się w ${fmtInt(LOAD.mean)} ± ${fmtInt(2 * LOAD.sd)} s, czyli od ${fmtNum(LOAD.mean - 2 * LOAD.sd)} do ${fmtInt(LOAD.mean + 2 * LOAD.sd)} s.”`,
    body: `Dolna granica wyszła ujemna, a czas ładowania nie bywa ujemny. To znak, że kształt nie jest dzwonem: dzwon o średniej ${fmtInt(LOAD.mean)} s i odchyleniu ${fmtInt(LOAD.sd)} s kładzie ${pct1(LOAD_NEG)} ładowań poniżej zera.\n\nPrawdziwy czas ładowania jest dodatni i ma [[długi ogon]] w prawo (logarytmiczno-normalny o medianie ${fmtNum(LOG_MEDIAN, 1)} s, lekcja 3.12). Ponad ${fmtInt(LOAD.limit)} s ładuje się ok. ${pct1(LOAD_TRUE_OVER)}, a nie ${pct1(LOAD_BELL_OVER)}, jak mówi dzwon: prawy brzeg „średnia ± 2 odchylenia” daje udział długich ładowań ${krotnie(LOAD_TRUE_OVER / LOAD_BELL_OVER)} za mały.\n\nDla wielkości dodatnich z długim ogonem licz percentyle z danych albo przejdź na logarytmy.`,
    watch: 'Spójrz na pomarańczowe pole poniżej zera: tyle dzwon przypisuje niemożliwym ładowaniom. Potem porównaj prawy ogon słupków z krzywą i odczyty „ponad 10 s”.',
    demo: loadDemo,
    fix: { lessonId: '3.12', text: 'Rozkład logarytmiczno-normalny' },
  },
];
