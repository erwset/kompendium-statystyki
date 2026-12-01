/**
 * Lekcja 6.8 — piaskownica: liczebność próby, liczba losowań B, miara, ze zwracaniem / bez, poziom, ziarno.
 * Przy ustawieniach domyślnych (40 sesji, 10 000 losowań, mediana, ze zwracaniem, 95%) pokazuje tę samą próbę
 * i te same losowania co kroki (te same strumienie i ten sam porządek porcji).
 * Akcje: „jedno losowanie” (powoli, z lampkami na powtórkach), „B losowań” (histogram rośnie porcjami),
 * „100 prób z prawdy” (100 nowych prób z prawdziwego rozkładu, przedział z każdej, licznik trafień).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { mean } from '../../stats/describe';
import {
  ALL_MEASURES,
  B,
  B_VALUES,
  COVER_B,
  COVER_TRIES,
  LEVEL,
  LEVELS,
  N,
  N_VALUES,
  STREAM_BOOT,
  STREAM_SAMPLE,
  STREAM_TRUTH,
  TRUTH,
  bootResults,
  cutRanks,
  drawIndices,
  drawSample,
  measureOf,
  memo,
  percentileInterval,
  shown,
  spreadOf,
  truthMachine,
  type Measure,
} from './model';
import { MEASURE_TEXT, drawBlocks, losowan, mainScene, numText, prob, rozneSesje, sesji, unitFor, unitOf, valText } from './scene';

/** Strumień akcji „100 prób z prawdy”. */
const STREAM_COVER = 4;
/** Ile nowych prób z prawdy na odczyt „prawdziwe odchylenie”. */
const MACHINE_REPS = 1000;
const sampleCache = new Map<string, Float64Array>();
const resultCache = new Map<string, Float64Array>();
const machineCache = new Map<string, number>();

export interface SandboxState {
  n: number;
  b: number;
  measure: Measure;
  replace: boolean;
  level: number;
  sample: Float64Array;
  /** Wyniki wszystkich b losowań. */
  results: Float64Array;
  /** Ile wyników widać z tyłu (akcja „B losowań”). */
  shownCount: number;
  /** Numery sesji pierwszego losowania i ile z nich już stoi na środku (akcja „jedno losowanie”). */
  first: Uint16Array;
  firstShown: number;
  /** Odchylenie wyników maszyny z lekcji 6.1 (nowe próby z prawdziwego rozkładu). */
  machineSd: number;
  /** Akcja „100 prób z prawdy”: ile prób zrobiono i ile przedziałów objęło prawdę. */
  cover: { tries: number; hits: number } | null;
}

const num = (v: unknown, list: readonly number[], fallback: number): number => (typeof v === 'number' && list.includes(v) ? v : fallback);
const isMeasure = (v: unknown): v is Measure => typeof v === 'string' && (ALL_MEASURES as readonly string[]).includes(v);

const truthOf = (m: Measure): number => TRUTH[m];

function hitsOf(s: SandboxState): Uint16Array {
  const h = new Uint16Array(s.n);
  for (let k = 0; k < s.firstShown; k++) h[s.first[k]]++;
  return h;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczebność próby', kind: 'slider', default: N, values: [...N_VALUES], format: (v) => sesji(v) },
    { id: 'b', label: 'Liczba losowań B', kind: 'slider', default: B, values: [...B_VALUES], scale: 'log', format: (v) => losowan(v) },
    { id: 'measure', label: 'Co liczymy', kind: 'choice', default: 'median', options: ALL_MEASURES.map((m) => ({ value: m, label: MEASURE_TEXT[m].name })) },
    { id: 'replace', label: 'Losowanie ze zwracaniem', kind: 'toggle', default: true, help: 'Wyłączone: losowanie bez zwracania — każda sesja najwyżej raz.' },
    { id: 'level', label: 'Poziom przedziału', kind: 'slider', default: LEVEL, values: [...LEVELS], format: (v) => `${fmtInt(v)}%` },
  ],
  intro: `Ty ustawiasz maszynę bootstrapu. Sprawdź: liczba losowań wygładza histogram z tyłu, ale go nie zwęża; liczebność próby — zwęża. Wyłącz zwracanie i zobacz, co zostaje z rozrzutu. Akcja „${fmtInt(COVER_TRIES)} prób z prawdy” robi to, czego w pracy zrobić się nie da: losuje nowe próby z prawdziwego Tarasu i liczy, ile przedziałów obejmie prawdziwą wartość (po ${losowan(COVER_B)} na próbę).`,
  init(env) {
    const n = num(env.params.n, N_VALUES, N);
    const b = num(env.params.b, B_VALUES, B);
    const measure = isMeasure(env.params.measure) ? env.params.measure : 'median';
    const replace = env.params.replace !== false;
    const level = num(env.params.level, LEVELS, LEVEL);
    const sample = memo(sampleCache, `${env.seed}|${n}`, () => drawSample(n, env.rng(STREAM_SAMPLE)));
    const results = memo(resultCache, `${env.seed}|${n}|${b}|${measure}|${replace}`, () => bootResults(sample, measure, b, env.rng(STREAM_BOOT), replace));
    const first = drawIndices(n, 1, env.rng(STREAM_BOOT), replace);
    const machineSd = memo(machineCache, `${env.seed}|${n}|${measure}`, () => spreadOf(truthMachine(n, measure, MACHINE_REPS, env.rng(STREAM_TRUTH))));
    return { n, b, measure, replace, level, sample, results, shownCount: b, first, firstShown: n, machineSd, cover: null };
  },
  view(s) {
    return sceneWithHits(s, hitsOf(s));
  },
  readouts(s): Readout[] {
    const m = s.measure;
    const u = unitOf(m);
    const iv = percentileInterval(s.results, s.level);
    const sd = spreadOf(s.results);
    const hits = hitsOf(s);
    let distinct = 0;
    for (const h of hits) if (h > 0) distinct++;
    const out: Readout[] = [
      { label: 'różne sesje w pierwszym losowaniu', text: fmtInt(distinct), value: distinct, tag: 'losowanie' },
      { label: `odchylenie wyników (${u})`, text: fmtFixed(sd, 2), value: sd, tag: 'wyniki', strong: true },
      { label: `granice ${fmtInt(s.level)}% (${u})`, text: `od ${numText(m, iv.lo)} do ${numText(m, iv.hi)}`, tag: 'granice', strong: true },
      { label: `prawdziwe odchylenie: maszyna z lekcji 6.1, ${prob(MACHINE_REPS)} (${u})`, text: fmtFixed(s.machineSd, 2), value: s.machineSd, tag: 'maszyna' },
    ];
    if (s.cover) {
      out.push({ label: `przedziały, które objęły prawdę (${valText(m, truthOf(m))})`, text: `${fmtInt(s.cover.hits)} z ${fmtInt(s.cover.tries)}`, tag: 'pokrycie', strong: true });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const m = s.measure;
    const r = cutRanks(s.b, s.level);
    const cut = (100 - s.level) / 200;
    const iv = percentileInterval(s.results, s.level);
    const d = m === 'share' ? 1 : 2;
    const a = shown(iv.lo, d);
    const b = shown(iv.hi, d);
    const out: LiveFormula[] = [
      {
        result: { label: 'miejsce dolnej granicy', value: cut * s.b, text: fmtNum(cut * s.b, 3) },
        expr: [{ label: 'odcinana część z dołu', value: cut, text: fmtFixed(cut, 3) }, '×', { label: 'liczba losowań', value: s.b, text: fmtInt(s.b) }],
      },
      {
        result: { label: 'numer dolnej granicy w szeregu wyników', value: r.lo, text: fmtInt(r.lo), tag: 'granice' },
        expr: ['najbliższa liczba całkowita do', { label: 'miejsce dolnej granicy', value: cut * s.b, text: fmtNum(cut * s.b, 3) }],
        note: 'Gdy iloczyn nie jest całkowity, bierzemy najbliższy numer (połowę w górę, najmniej 1).',
      },
      {
        result: { label: `szerokość przedziału (${m === 'share' ? 'punkty procentowe' : 'min'})`, value: b - a, text: fmtFixed(b - a, d), tag: 'granice' },
        expr: [{ label: 'górna granica', value: b, text: fmtFixed(b, d), tag: 'granice' }, '−', { label: 'dolna granica', value: a, text: fmtFixed(a, d), tag: 'granice' }],
      },
    ];
    if (s.cover && s.cover.tries > 0) {
      out.push({
        result: { label: 'pokrycie', value: s.cover.hits / s.cover.tries, text: fmtPct(s.cover.hits / s.cover.tries), tag: 'pokrycie' },
        expr: [{ label: 'przedziały, które objęły prawdę', value: s.cover.hits, text: fmtInt(s.cover.hits), tag: 'pokrycie' }, '/', { label: 'nowe próby z prawdy', value: s.cover.tries, text: fmtInt(s.cover.tries) }],
        note: `Prawda znana tylko generatorowi: ${valText(m, truthOf(m))}. Obiecane pokrycie: ${fmtInt(s.level)}%.`,
      });
    }
    return out;
  },
  actions: [
    {
      id: 'jedno',
      label: 'jedno losowanie (powoli)',
      *run(start) {
        const stepBy = Math.max(1, Math.round(start.n / 40));
        let s: SandboxState = { ...start, firstShown: 0 };
        while (s.firstShown < start.n) {
          s = { ...s, firstShown: Math.min(start.n, s.firstShown + stepBy) };
          if (s.firstShown < start.n) yield s;
        }
        return s;
      },
      progress: (s) => s.firstShown / s.n,
    },
    {
      id: 'b',
      label: 'B losowań',
      *run(start) {
        const parts = 40;
        let s: SandboxState = { ...start, shownCount: 0 };
        for (let k = 1; k <= parts; k++) {
          s = { ...s, shownCount: Math.min(start.b, Math.ceil((start.b * k * k) / (parts * parts))) };
          if (k < parts) yield s;
        }
        return { ...s, shownCount: start.b };
      },
      progress: (s) => s.shownCount / s.b,
    },
    {
      id: 'prawda',
      label: `${fmtInt(COVER_TRIES)} prób z prawdy`,
      *run(start, env) {
        const parent = env.rng(STREAM_COVER);
        const truth = truthOf(start.measure);
        let s: SandboxState = { ...start, cover: { tries: 0, hits: 0 } };
        for (let k = 0; k < COVER_TRIES; k++) {
          const r = parent.fork();
          const x = drawSample(start.n, r);
          const res = bootResults(x, start.measure, COVER_B, r, start.replace);
          const iv = percentileInterval(res, start.level);
          const hit = iv.lo <= truth && truth <= iv.hi ? 1 : 0;
          s = { ...s, cover: { tries: k + 1, hits: s.cover!.hits + hit } };
          if (k + 1 < COVER_TRIES) yield s;
        }
        return s;
      },
      progress: (s) => (s.cover ? s.cover.tries / COVER_TRIES : 0),
    },
  ],
};

/** Scena piaskownicy z ułożonymi już słupkami pierwszego losowania (lampki na powtórkach). */
function sceneWithHits(s: SandboxState, hits: Uint16Array): SceneSpec {
  const m = s.measure;
  const iv = percentileInterval(s.results, s.level);
  const est = measureOf(s.sample, m);
  let distinct = 0;
  for (const h of hits) if (h > 0) distinct++;
  const firstVals = Float64Array.from(s.first, (i) => s.sample[i]);
  const drawn = s.firstShown === s.n;
  const all = s.shownCount === s.b;
  return mainScene({
    sample: s.sample,
    sampleTitle: `nasza próba: ${sesji(s.n)}`,
    sampleMedian: { value: est, text: `${MEASURE_TEXT[m].short} próby: ${valText(m, est)}`, back: true },
    draw: {
      hits,
      blocks: drawBlocks(s.sample, hits, { glowRepeats: true }),
      title: drawn ? `losowanie nr 1 (${s.replace ? 'ze zwracaniem' : 'bez zwracania'}): ${rozneSesje(distinct)}` : `losowanie nr 1: ${fmtInt(s.firstShown)} z ${fmtInt(s.n)} numerów`,
      mark: drawn ? { value: measureOf(firstVals, m), text: `${MEASURE_TEXT[m].short} losowania: ${valText(m, measureOf(firstVals, m))}` } : null,
    },
    results: { values: s.results, count: s.shownCount, measure: m, title: `${MEASURE_TEXT[m].plural} z ${fmtInt(s.shownCount)} ${s.shownCount === 1 ? 'losowania' : 'losowań'} (${unitOf(m)})`, unit: unitFor(s.results, m) },
    interval: all ? { lo: iv.lo, hi: iv.hi, text: `${fmtInt(s.level)}%: ${numText(m, iv.lo)}–${valText(m, iv.hi)}` } : null,
    caption: `Z przodu próba ${sesji(s.n)}, na środku pierwsze losowanie (lampki: sesje, które trafiły więcej niż raz), z tyłu wyniki z ${s.shownCount === 1 ? '1 losowania' : `${fmtInt(s.shownCount)} losowań`}. Średnia wyników: ${valText(m, mean(s.results.subarray(0, Math.max(1, s.shownCount))))}.${s.replace ? '' : ' Bez zwracania każde losowanie to te same sesje w innej kolejności.'}`,
  });
}
