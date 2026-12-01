/**
 * Lekcja 6.1 — pułapki (sceny płaskie, kamera ortograficzna):
 *   1. „więcej powtórzeń zwęża histogram” — liczba prób wygładza, liczebność próby zwęża,
 *   2. „wyniki z prób opisują sesje” — zakres 95% średnich nałożony na populację mieści mało sesji.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CameraSpec, Demo, LabelItem, LineSeries, Readout, Trap } from '../../engine/types';
import { normalQuantile } from '../../stats/dist';
import { mean } from '../../stats/describe';
import {
  AXIS,
  BIG_N,
  MAX_N,
  MIDDLE,
  POP_BIN,
  POP_N,
  REPS,
  SAMPLE_N,
  SHARE_THRESHOLD,
  STREAM_POP,
  STREAM_SAMPLES,
  THEORY,
  countIn,
  drawOrderedSamples,
  drawPopulation,
  middleRange,
  resultsOf,
  spreadOf,
} from './model';
import { flatAxis, flatHist, prob, sesji, zSesji, type Domain } from './scene';

const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0.6, 0], viewHeight: 11, viewWidth: 21 };
const HX0 = -8.5;
const HX1 = 8.5;

// ───────────────────────────── 1. liczba prób a szerokość ─────────────────────────────

const T1_REPS = [100, 1000, 10_000];
const T1_N = [SAMPLE_N, BIG_N];
const T1_DOMAIN: Domain = [17, 23];
const T1_BIN = 0.1;
/** Strumień pokazu: próby od tego samego samplera co w krokach. */
const STREAM_T1 = 21;

export interface RepsState {
  reps: number;
  n: number;
  means: Float64Array;
  truth: number;
}

const pick = (v: unknown, list: readonly number[], fallback: number): number => (typeof v === 'number' && list.includes(v) ? v : fallback);

const repsDemo: Demo<RepsState> = {
  params: [
    { id: 'reps', label: 'Liczba prób', kind: 'slider', default: 100, values: T1_REPS, scale: 'log', format: (v) => prob(v) },
    { id: 'n', label: 'Liczebność próby', kind: 'slider', default: SAMPLE_N, values: T1_N, format: (v) => sesji(v) },
  ],
  intro: 'Przełącz liczbę prób i patrz na klamrę nad histogramem. Potem zmień liczebność próby.',
  init(env) {
    const reps = pick(env.params.reps, T1_REPS, 100);
    const n = pick(env.params.n, T1_N, SAMPLE_N);
    const pop = drawPopulation('arena', env.rng(STREAM_POP)).values;
    const idx = drawOrderedSamples(POP_N, n, reps, env.rng(STREAM_T1));
    return { reps, n, means: resultsOf(pop, idx, n, reps, n, 'mean', SHARE_THRESHOLD.arena), truth: mean(pop) };
  },
  view(s) {
    const sd = spreadOf(s.means);
    const x = (v: number): number => HX0 + ((v - T1_DOMAIN[0]) / (T1_DOMAIN[1] - T1_DOMAIN[0])) * (HX1 - HX0);
    const y0 = -3.6;
    const top = 2.6;
    const by = top + 0.7;
    const lines: LineSeries[] = [
      { key: 'klamra', points: [[x(s.truth - sd), by, 0.3], [x(s.truth + sd), by, 0.3]], color: 'ink', width: 3, tags: ['odch'] },
      { key: 'klamra-l', points: [[x(s.truth - sd), by - 0.2, 0.3], [x(s.truth - sd), by + 0.2, 0.3]], color: 'ink', width: 2, tags: ['odch'] },
      { key: 'klamra-p', points: [[x(s.truth + sd), by - 0.2, 0.3], [x(s.truth + sd), by + 0.2, 0.3]], color: 'ink', width: 2, tags: ['odch'] },
      { key: 'prawda', points: [[x(s.truth), y0, 0.3], [x(s.truth), top + 0.3, 0.3]], color: 'ink', width: 2, dashed: true },
    ];
    const labels: LabelItem[] = [
      { key: 'odch', pos: [x(s.truth + sd) + 0.25, by, 0.3], text: `odchylenie: ${fmtFixed(sd, 2)} ms`, style: 'value', anchor: 'left', tags: ['odch'] },
      { key: 'tytul', pos: [HX0, top + 1.6, 0], text: `${prob(s.reps)} po ${sesji(s.n)}: średnie`, style: 'title', anchor: 'left' },
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'histogram', shape: 'box', items: flatHist({ id: 'h', values: s.means, domain: T1_DOMAIN, bin: T1_BIN, x0: HX0, x1: HX1, y0, height: top - y0, color: () => 'orange', tag: 'wyniki', info: (c, lo, hi) => `${fmtInt(c)} średnich od ${fmtNum(lo, 1)} do ${fmtNum(hi, 1)} ms` }) },
        flatAxis('os', T1_DOMAIN, HX0, HX1, y0, 'średnia z próby (ms)'),
        { kind: 'lines', id: 'kreski', series: lines },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Histogram ${fmtInt(s.reps)} średnich z prób po ${sesji(s.n)}. Klamra: odchylenie średnich wokół prawdy (przerywana kreska).`,
    };
  },
  readouts(s): Readout[] {
    const sd = spreadOf(s.means);
    return [
      { label: 'odchylenie średnich (ms)', text: fmtFixed(sd, 2), value: sd, tag: 'odch', strong: true },
      { label: 'liczba prób', text: fmtInt(s.reps), value: s.reps },
      { label: 'liczebność jednej próby', text: fmtInt(s.n), value: s.n },
    ];
  },
};

// ───────────────────────────── 2. zakres średnich a sesje ─────────────────────────────

export interface CoverState {
  pop: Float64Array;
  means: Float64Array;
  lo: number;
  hi: number;
}

/** Zakres z rachunku bez losowania (do treści pułapki): prawda ± 1,96 × odchylenie / pierwiastek z n. */
const Z = normalQuantile(0.5 + MIDDLE / 200);
export const CLAIM_RANGE = { lo: THEORY.mean - (Z * THEORY.sd) / Math.sqrt(SAMPLE_N), hi: THEORY.mean + (Z * THEORY.sd) / Math.sqrt(SAMPLE_N) };

const coverDemo: Demo<CoverState> = {
  params: [],
  intro: `Na górze ${fmtInt(REPS)} średnich z prób po ${sesji(SAMPLE_N)} (te same co w krokach), na dole cała Arena. Pas: środkowe ${fmtInt(MIDDLE)}% średnich.`,
  init(env) {
    const pop = drawPopulation('arena', env.rng(STREAM_POP)).values;
    const idx = drawOrderedSamples(POP_N, MAX_N, REPS, env.rng(STREAM_SAMPLES));
    const means = resultsOf(pop, idx, MAX_N, REPS, SAMPLE_N, 'mean', SHARE_THRESHOLD.arena);
    const r = middleRange(means);
    return { pop, means, lo: r.lo, hi: r.hi };
  },
  view(s) {
    const x = (v: number): number => HX0 + ((v - AXIS[0]) / (AXIS[1] - AXIS[0])) * (HX1 - HX0);
    const inBand = (v: number): boolean => v >= s.lo && v <= s.hi;
    const topY = 0.9;
    const botY = -4;
    const share = countIn(s.pop, s.lo, s.hi) / s.pop.length;
    return {
      camera: FLAT,
      actors: [
        { kind: 'plane', id: 'pas', center: [(x(s.lo) + x(s.hi)) / 2, (botY + topY + 3.2) / 2, -0.2], size: [x(s.hi) - x(s.lo), topY + 3.2 - botY], normal: 'z', color: 'accent', opacity: 0.15, outline: true, tags: ['pas'] },
        { kind: 'blocks', id: 'srednie', shape: 'box', items: flatHist({ id: 's', values: s.means, domain: AXIS, bin: POP_BIN / 2, x0: HX0, x1: HX1, y0: topY, height: 2.6, color: () => 'orange', tag: 'wyniki', info: (c, lo, hi) => `${fmtInt(c)} średnich od ${fmtNum(lo, 2)} do ${fmtNum(hi, 2)} ms` }) },
        { kind: 'blocks', id: 'sesje', shape: 'box', items: flatHist({ id: 'p', values: s.pop, domain: AXIS, bin: POP_BIN, x0: HX0, x1: HX1, y0: botY, height: 3.2, color: (c) => (inBand(c) ? 'blue' : 'neutral'), tag: 'populacja', info: (c, lo, hi) => `${fmtInt(c)} sesji od ${fmtNum(lo, 1)} do ${fmtNum(hi, 1)} ms` }) },
        flatAxis('os', AXIS, HX0, HX1, botY, 'czas klatki (ms)'),
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            { key: 'srednie', pos: [HX0, topY + 2.6, 0], text: `${fmtInt(REPS)} średnich z prób`, style: 'title', anchor: 'left', tags: ['wyniki'] },
            { key: 'sesje', pos: [HX0, botY + 3.0, 0], text: `${sesji(POP_N)} Areny`, style: 'title', anchor: 'left', tags: ['populacja'] },
            { key: 'udzial', pos: [x(s.hi) + 0.25, botY + 2.2, 0.3], text: `w pasie: ${fmtPct(share)} sesji`, style: 'value', color: 'accent', anchor: 'left', tags: ['pas'] },
          ],
        },
      ],
      caption: `Pas od ${fmtFixed(s.lo, 2)} do ${fmtFixed(s.hi, 2)} ms obejmuje ${fmtInt(MIDDLE)}% średnich, ale tylko ${fmtPct(share)} sesji. Niebieskie słupki: sesje w pasie.`,
    };
  },
  readouts(s): Readout[] {
    const k = countIn(s.pop, s.lo, s.hi);
    const km = countIn(s.means, s.lo, s.hi);
    return [
      { label: `środkowe ${fmtInt(MIDDLE)}% średnich (ms)`, text: `od ${fmtFixed(s.lo, 2)} do ${fmtFixed(s.hi, 2)}`, tag: 'pas' },
      { label: 'średnie w pasie', text: fmtPct(km / s.means.length), value: km / s.means.length, tag: 'wyniki' },
      { label: 'sesje w pasie', text: fmtPct(k / s.pop.length), value: k / s.pop.length, tag: 'populacja', strong: true },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: '6.1-t1',
    title: 'Więcej powtórzeń nie zwęża histogramu',
    claim: `„Zrobię ${prob(10_000)} zamiast ${fmtInt(1000)}, to wynik będzie dokładniejszy.”`,
    body: `Liczba powtórzeń losowania tylko wygładza histogram średnich: słupki są mniej postrzępione, a odchylenie średnich wychodzi pewniej. Szerokość histogramu zależy od czegoś innego: od tego, ile sesji jest w JEDNEJ próbie. Analityk ma zwykle jedną próbę, więc dokładność jego liczby ustala liczebność tej próby. Symulacja z ${prob(10_000)} opisuje tę dokładność lepiej, ale jej nie poprawia.`,
    watch: `Przełącz liczbę prób ze ${fmtInt(100)} na ${fmtInt(10_000)}: klamra prawie stoi w miejscu, wygładza się tylko histogram. Potem przestaw liczebność z ${fmtInt(SAMPLE_N)} na ${fmtInt(BIG_N)} — klamra kurczy się mniej więcej ${krotnie(Math.sqrt(BIG_N / SAMPLE_N))}.`,
    demo: repsDemo,
    fix: { lessonId: '6.2', text: 'błąd standardowy: szerokość rozkładu z prób policzona z jednej próby' },
  },
  {
    id: '6.1-t2',
    title: 'Rozkład średnich to nie rozkład sesji',
    claim: `„${fmtInt(MIDDLE)}% średnich leży między ${fmtNum(CLAIM_RANGE.lo, 1)} a ${fmtNum(CLAIM_RANGE.hi, 1)} ms, więc ${fmtInt(MIDDLE)}% sesji ma taki czas klatki.”`,
    body: `Zakres ze środka rozkładu z prób mówi, gdzie ląduje ŚREDNIA z ${zSesji(SAMPLE_N)}, a nie gdzie leżą pojedyncze sesje. Sesje rozrzucają się kilka razy szerzej, bo w średniej wolne i szybkie częściowo się znoszą. Kto chce wiedzieć, jaki czas klatki ma typowa sesja albo ${fmtInt(MIDDLE)}% sesji, potrzebuje innego przedziału — dla sesji, nie dla średniej.`,
    watch: 'Porównaj pas z dolnym histogramem: ile sesji naprawdę mieści się w zakresie, w którym leży prawie każda średnia? Odczytaj odsetek pod sceną.',
    demo: coverDemo,
    fix: { lessonId: '6.14', text: 'przedział ufności, predykcji i tolerancji: granica dla średniej a granica dla sesji' },
  },
];
