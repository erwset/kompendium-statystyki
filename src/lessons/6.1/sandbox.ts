/**
 * Lekcja 6.1 — piaskownica: liczebność próby, liczba prób, miara, populacja. Przy ustawieniach domyślnych
 * (Arena, 25 sesji, 1 000 prób, średnia) pokazuje te same sesje i te same próby co kroki: te same strumienie
 * i ta sama kolejka sesji w każdej próbie.
 * Akcja „dolosuj 1 000 prób” dokłada próby porcjami; nowe próby biorą kolejnych potomków tego samego strumienia.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import { mean } from '../../stats/describe';
import {
  AXIS,
  MAX_N,
  MIDDLE,
  N_VALUES,
  POP_BIN,
  POP_N,
  RESULT_BIN,
  SAMPLE_N,
  SHARE_THRESHOLD,
  STREAM_POP,
  STREAM_SAMPLES,
  drawOrderedSamples,
  drawPopulation,
  measureOf,
  middleRange,
  resultsOf,
  sampleValues,
  shown,
  spreadOf,
  type Measure,
  type PopKind,
} from './model';
import { MEASURE_TEXT, UNIT, layersScene, prob, resultsCount, sampleBlocks, sesji, type Domain } from './scene';

export const ADD = 1000;
const CHUNK = 100;
const REPS_VALUES = [100, 1000, 10_000];

export interface SandboxState {
  n: number;
  reps: number;
  measure: Measure;
  kind: PopKind;
  pop: Float64Array;
  hw: Uint8Array;
  /** Numery sesji pierwszej próby (środek sceny). */
  first: Uint16Array;
  /** Wyniki wszystkich prób (dla odsetka — w punktach procentowych). */
  results: Float64Array;
  /** Do ilu prób dolicza akcja (poza akcją = results.length). */
  goal: number;
}

const KIND_TEXT: Record<PopKind, string> = {
  arena: 'Arena (trzy grupy sprzętu)',
  mocny: 'tylko mocny sprzęt',
  dlugosc: 'długość sesji (długi ogon)',
};

/** Oś i koszyki dla populacji. */
export function axisFor(kind: PopKind): { domain: Domain; popBin: number; resultBin: number } {
  return kind === 'dlugosc' ? { domain: [0, 80], popBin: 2, resultBin: 0.5 } : { domain: AXIS, popBin: POP_BIN, resultBin: RESULT_BIN };
}

const isMeasure = (v: unknown): v is Measure => v === 'mean' || v === 'median' || v === 'p90' || v === 'share';
const isKind = (v: unknown): v is PopKind => v === 'arena' || v === 'mocny' || v === 'dlugosc';
const num = (v: unknown, list: readonly number[], fallback: number): number => (typeof v === 'number' && list.includes(v) ? v : fallback);

/** Wyniki prób [skip, skip + count): odsetek w punktach procentowych. */
function drawResults(s: Pick<SandboxState, 'pop' | 'n' | 'measure' | 'kind'>, env: { rng(k?: number): import('../../stats/rng').Rng }, count: number, skip: number): { results: Float64Array; idx: Uint16Array } {
  const idx = drawOrderedSamples(POP_N, MAX_N, count, env.rng(STREAM_SAMPLES), skip);
  const r = resultsOf(s.pop, idx, MAX_N, count, s.n, s.measure, SHARE_THRESHOLD[s.kind]);
  if (s.measure === 'share') for (let i = 0; i < r.length; i++) r[i] *= 100;
  return { results: r, idx };
}

/** Prawdziwa wartość miary w populacji (odsetek w punktach procentowych). */
export function truthValue(s: Pick<SandboxState, 'pop' | 'measure' | 'kind'>): number {
  const v = measureOf(s.pop, s.measure, SHARE_THRESHOLD[s.kind]);
  return s.measure === 'share' ? v * 100 : v;
}

/** Odchylenie „pojedynczej sesji” dla miary: wartości sesji albo (odsetek) wskaźnika 0/1 ×100. */
export function popSpread(s: Pick<SandboxState, 'pop' | 'measure' | 'kind'>): number {
  if (s.measure !== 'share') return spreadOf(s.pop);
  const p = measureOf(s.pop, 'share', SHARE_THRESHOLD[s.kind]);
  return Math.sqrt(p * (1 - p)) * 100;
}

const unitOf = (s: Pick<SandboxState, 'measure' | 'kind'>): string => (s.measure === 'share' ? '%' : UNIT[s.kind]);
const valueText = (s: Pick<SandboxState, 'measure' | 'kind'>, v: number): string => (s.measure === 'share' ? fmtPct(v / 100, 1) : `${fmtFixed(v, 2)} ${UNIT[s.kind]}`);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczebność próby', kind: 'slider', default: SAMPLE_N, values: [...N_VALUES], format: (v) => sesji(v) },
    { id: 'reps', label: 'Liczba prób', kind: 'slider', default: 1000, values: REPS_VALUES, scale: 'log', format: (v) => prob(v) },
    {
      id: 'measure',
      label: 'Co liczymy z próby',
      kind: 'choice',
      default: 'mean',
      options: (['mean', 'median', 'p90', 'share'] as const).map((m) => ({ value: m, label: MEASURE_TEXT[m].name })),
    },
    {
      id: 'kind',
      label: 'Populacja',
      kind: 'choice',
      default: 'arena',
      options: (['arena', 'mocny', 'dlugosc'] as const).map((k) => ({ value: k, label: KIND_TEXT[k] })),
    },
  ],
  intro: `Ty ustawiasz maszynę: ile sesji w próbie, ile prób, co liczymy i z jakiej populacji. Sprawdź: liczba prób wygładza tylny histogram, ale nie zmienia jego szerokości; liczebność próby — zmienia. Przy długości sesji (długi ogon) i małych próbach rozkład średnich jest wyraźnie przekrzywiony — o tym lekcja 6.3. Próg odsetka: ${fmtNum(SHARE_THRESHOLD.arena)} ms dla Areny, ${fmtNum(SHARE_THRESHOLD.mocny)} ms dla mocnego sprzętu, ${fmtNum(SHARE_THRESHOLD.dlugosc)} min dla długości sesji.`,
  init(env) {
    const base = {
      n: num(env.params.n, N_VALUES, SAMPLE_N),
      reps: num(env.params.reps, REPS_VALUES, 1000),
      measure: isMeasure(env.params.measure) ? env.params.measure : 'mean',
      kind: isKind(env.params.kind) ? env.params.kind : 'arena',
    } as const;
    const p = drawPopulation(base.kind, env.rng(STREAM_POP));
    const s0 = { ...base, pop: p.values };
    const d = drawResults(s0, env, base.reps, 0);
    return { ...base, pop: p.values, hw: p.hw, first: d.idx.slice(0, base.n), results: d.results, goal: base.reps };
  },
  view(s) {
    const ax = axisFor(s.kind);
    const share = s.measure === 'share';
    const n = s.results.length;
    const vals = Float64Array.from(s.first, (i) => s.pop[i]);
    const sm = share ? 0 : measureOf(vals, s.measure, SHARE_THRESHOLD[s.kind]);
    const truth = truthValue(s);
    const thr = SHARE_THRESHOLD[s.kind];
    const above = vals.filter((v) => v > thr).length;
    const mt = MEASURE_TEXT[s.measure];
    return layersScene({
      kind: s.kind,
      domain: ax.domain,
      popBin: ax.popBin,
      resultBin: share ? Math.max(2, 100 / s.n) : ax.resultBin,
      ...(share ? { resultDomain: [0, 100] as Domain } : {}),
      pop: s.pop,
      hw: s.hw,
      popTitle: `populacja: ${KIND_TEXT[s.kind]}`,
      inSample: new Set(s.first),
      sample: sampleBlocks(vals, s.first, ax.domain, UNIT[s.kind]),
      sampleTitle: share ? `próba 1: ${sesji(s.n)}, ponad progiem ${fmtInt(above)}` : `próba 1: ${sesji(s.n)}`,
      sampleMark: share ? null : { value: sm, text: `${mt.name}: ${valueText(s, sm)}` },
      results: { values: s.results, count: n, title: `${resultsCount(n, s.measure)} z prób${share ? ' (%)' : ''}` },
      truth: share
        ? { value: thr, text: `próg: ${fmtNum(thr)} ${UNIT[s.kind]}`, back: true, backValue: truth }
        : { value: truth, text: `prawda: ${valueText(s, truth)}`, back: true },
      caption: `Z przodu populacja (szara), na środku pierwsza próba (niebieska), z tyłu ${resultsCount(n, s.measure)} z ${prob(n)} po ${sesji(s.n)}.${s.kind === 'dlugosc' ? ' Sesje dłuższe niż koniec osi stoją w ostatnim koszyku.' : ''}${share ? ' Tylna oś: odsetek sesji ponad progiem w próbie (%).' : ''}`,
    }).spec;
  },
  readouts(s): Readout[] {
    const u = unitOf(s);
    const r = middleRange(s.results, MIDDLE);
    const a = popSpread(s);
    const b = spreadOf(s.results);
    return [
      { label: `prawdziwa wartość w populacji (${u})`, text: fmtFixed(truthValue(s), 2), value: truthValue(s), tag: 'prawda', strong: true },
      { label: `średnia wyników (${u})`, text: fmtFixed(mean(s.results), 2), value: mean(s.results), tag: 'wyniki' },
      { label: `odchylenie wyników (${u})`, text: fmtFixed(b, 2), value: b, tag: 'wyniki', strong: true },
      { label: `środkowe ${fmtInt(MIDDLE)}% wyników (${u})`, text: `od ${fmtFixed(r.lo, 2)} do ${fmtFixed(r.hi, 2)}`, tag: 'wyniki' },
      { label: `odchylenie pojedynczej sesji (${u})`, text: fmtFixed(a, 2), value: a, tag: 'populacja' },
    ];
  },
  formulas(s): LiveFormula[] {
    const a = shown(popSpread(s), 2);
    const b = shown(spreadOf(s.results), 2);
    const u = unitOf(s);
    const out: LiveFormula[] = [
      {
        result: { label: 'pierwiastek z liczebności próby', value: Math.sqrt(s.n), text: fmtNum(Math.sqrt(s.n), 2) },
        expr: ['pierwiastek z (', { label: 'liczebność próby', value: s.n, text: fmtInt(s.n) }, ')'],
      },
    ];
    if (b > 0) {
      out.unshift({
        result: { label: 'ile razy węższy rozrzut wyników', value: a / b, text: fmtFixed(a / b, 1) },
        expr: [{ label: `odchylenie pojedynczej sesji (${u})`, value: a, text: fmtFixed(a, 2), tag: 'populacja' }, '/', { label: `odchylenie wyników (${u})`, value: b, text: fmtFixed(b, 2), tag: 'wyniki' }],
        note:
          s.measure === 'mean' || s.measure === 'share'
            ? 'Dla średniej (i odsetka, który jest średnią z zer i jedynek) iloraz wychodzi blisko pierwiastka z liczebności.'
            : 'Dla mediany i percentyla reguły pierwiastka nie ma w czystej postaci: iloraz bywa wyraźnie mniejszy.',
      });
    }
    return out;
  },
  actions: [
    {
      id: 'dolosuj',
      label: `dolosuj ${prob(ADD)}`,
      *run(start, env) {
        const goal = start.results.length + ADD;
        let s: SandboxState = { ...start, goal };
        while (s.results.length < goal) {
          const add = Math.min(CHUNK, goal - s.results.length);
          const d = drawResults(s, env, add, s.results.length);
          const merged = new Float64Array(s.results.length + add);
          merged.set(s.results);
          merged.set(d.results, s.results.length);
          s = { ...s, results: merged };
          if (s.results.length < goal) yield s;
        }
        return s;
      },
      progress: (s) => (s.goal > 0 ? 1 - (s.goal - s.results.length) / ADD : 1),
    },
  ],
};

/** Do testów: wartości sesji pierwszej próby. */
export const firstValues = (s: SandboxState): Float64Array => sampleValues(s.pop, s.first, s.first.length, 0, s.first.length);
