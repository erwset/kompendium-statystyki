/**
 * Lekcja 6.14 — pułapki.
 *   1. „Przedział ufności wystarczy do wymagania” — suwak liczebności 40 → 1 000 przy stałej średniej i odchyleniu:
 *      liczniki „poniżej: …% sesji” pod flagą ufności (maleje) i pod flagą tolerancji (zostaje wysoko).
 *   2. „Średnia + k × odchylenie działa dla każdego czasu” — dane: czas ładowania (ogon) albo czas klatki (dzwon),
 *      akcje „100 prób” (stos kresek) i „1 000 prób” (same liczby): granica z dzwonu kontra granica z pozycji.
 */
import { fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { makeEnv } from '../../engine/env';
import {
  CLASS_MS,
  COV,
  DEFAULT_SEED_6_14,
  DATA_DIST,
  FIX_M,
  FIX_S,
  LOAD_ABOVE,
  LOAD_MEDIAN,
  LOAD_POS_ABOVE,
  LOAD_SIGMA,
  N,
  POS_N_VALUES,
  SESSION_SD,
  STRONG,
  STRONG_DIST,
  STREAM_T2,
  boundsOf,
  drawData,
  kOf,
  meanSd,
  minPosN,
  population,
  posRank,
  roundTo,
  shareBelow,
  stepNo,
  type DataKind,
} from './model';
import { DATA_TEXT, UNIT } from './sandbox';
import { L_SMALL, f1, f2, f3, ofHundred, pct0, scene, sesji, sesjach, term, type Flag, type StackRow } from './scene';

// ───────────────────────────── pułapka 1 ─────────────────────────────

export const T1_N_VALUES: readonly number[] = [40, 100, 200, 500, 1000];
export const T1_BIG = 1000;
const T1_P95 = STRONG_DIST.quantile(COV);
const T1_MEAN = CLASS_MS[STRONG];

interface T1State {
  n: number;
}

const t1Below = (bound: number): number => STRONG_DIST.cdf(bound);
/** Granice z próby kroku 1 (40 sesji); krok 2 liczy odsetek pod granicą ufności na sesjach z generatora (ziarno domyślne). */
const T1_STEP_B = boundsOf(FIX_M, FIX_S, N);
const T1_STEP_POP = population(makeEnv(DEFAULT_SEED_6_14, {}));
const T1_POP_SESSIONS = T1_STEP_POP.values.length;
const T1_STEP2_BELOW = shareBelow(T1_STEP_POP, T1_STEP_B.ci);

function t1View(s: T1State): SceneSpec {
  const b = boundsOf(FIX_M, FIX_S, s.n);
  const flags: Flag[] = [
    { kind: 'ci', value: b.ci, text: `ufność: ${f2(b.ci)} ms`, counter: `poniżej: ${pct0(t1Below(b.ci))} sesji`, row: 0 },
    { kind: 'tol', value: b.tol, text: `tolerancja (95% sesji): ${f2(b.tol)} ms`, counter: `poniżej: ${pct0(t1Below(b.tol))} sesji`, row: 1 },
  ];
  return scene(L_SMALL, {
    domain: [10, 26],
    tick: 1,
    labelEvery: 2,
    axisTitle: 'czas klatki sesji (ms)',
    popCurve: (v) => STRONG_DIST.density(v),
    popOpacity: 0.6,
    truth: { value: T1_P95, text: `prawdziwe p95: ${f2(T1_P95)} ms` },
    dots: null,
    flags,
    caption: `Szara krzywa: wszystkie sesje mocnego sprzętu (dzwon o średniej ${fmtInt(T1_MEAN)} ms i odchyleniu ${fmtInt(SESSION_SD)} ms). Pod flagą: jaki odsetek sesji leży poniżej granicy. Próba: średnia ${f1(FIX_M)} ms, odchylenie ${f1(FIX_S)} ms, ${sesji(s.n)}.`,
  });
}

const trap1Demo: Demo<T1State> = {
  params: [{ id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: N, values: [...T1_N_VALUES], scale: 'log', format: (v) => sesji(v) }],
  init: (env: Env) => ({ n: T1_N_VALUES.includes(Number(env.params.n)) ? Number(env.params.n) : N }),
  view: (s) => t1View(s),
  formulas(s): LiveFormula[] {
    const b = boundsOf(FIX_M, FIX_S, s.n);
    const mean = term('średnia', b.m, f1(b.m));
    return [
      { result: term('granica ufności (ms)', b.ci, f2(b.ci), 'flaga-ci'), expr: [mean, '+', term('mnożnik t', b.t, f3(b.t)), '×', term('błąd standardowy', b.se, f3(b.se))] },
      { result: term('granica tolerancji (ms)', b.tol, f2(b.tol), 'flaga-tol'), expr: [mean, '+', term('mnożnik k', b.k, f3(b.k)), '×', term('odchylenie', b.s, f1(b.s))] },
    ];
  },
  readouts(s): Readout[] {
    const b = boundsOf(FIX_M, FIX_S, s.n);
    return [
      { label: 'granica ufności (ms)', text: f2(b.ci), value: b.ci, tag: 'flaga-ci' },
      { label: 'sesji poniżej granicy ufności', text: pct0(t1Below(b.ci)), value: roundTo(t1Below(b.ci), 2), tag: 'flaga-ci', strong: true },
      { label: 'granica tolerancji (ms)', text: f2(b.tol), value: b.tol, tag: 'flaga-tol' },
      { label: 'sesji poniżej granicy tolerancji', text: pct0(t1Below(b.tol)), value: roundTo(t1Below(b.tol), 2), tag: 'flaga-tol', strong: true },
    ];
  },
  intro: `Średnia ${f1(FIX_M)} ms i odchylenie ${f1(FIX_S)} ms zostają stałe, zmienia się tylko liczba sesji. Liczniki pod flagami liczymy na dzwonie o średniej ${fmtInt(T1_MEAN)} ms i odchyleniu ${fmtInt(SESSION_SD)} ms, a nie na ${fmtInt(T1_POP_SESSIONS)} sesjach z kroków — stąd ${pct0(t1Below(T1_STEP_B.ci))} zamiast ${pct0(T1_STEP2_BELOW)} z kroku ${fmtInt(stepNo('srednia'))} (przy ziarnie domyślnym).`,
};

const T1_SMALL = boundsOf(FIX_M, FIX_S, N);
const T1_LARGE = boundsOf(FIX_M, FIX_S, T1_BIG);

// ───────────────────────────── pułapka 2 ─────────────────────────────

export const T2_N_VALUES: readonly number[] = [40, 100, 200];
export const T2_TRIALS = 100;
export const T2_MANY = 1000;
const T2_AXIS: Record<DataKind, { domain: [number, number]; tick: number; title: string }> = {
  mocny: { domain: [10, 26], tick: 1, title: 'czas klatki sesji (ms)' },
  arena: { domain: [8, 36], tick: 2, title: 'czas klatki sesji (ms)' },
  ladowanie: { domain: [0, 12], tick: 1, title: 'czas ładowania (s)' },
};

interface T2Hits {
  done: number;
  bell: number;
  pos: number;
}

interface T2State {
  kind: DataKind;
  n: number;
  sample: Float64Array;
  rows: StackRow[] | null;
  hits: T2Hits | null;
  many: T2Hits | null;
}

const KINDS2: readonly DataKind[] = ['ladowanie', 'mocny'];

export interface T2Bounds {
  m: number;
  s: number;
  k: number;
  bell: number;
  rank: number;
  pos: number;
}

/** Granica z dzwonu (średnia + k × odchylenie) i granica z pozycji (NaN, gdy za mało sesji) dla jednej próby. */
export function t2Bounds(x: Float64Array): T2Bounds {
  const n = x.length;
  const { mean, sd } = meanSd(x);
  const k = kOf(n);
  const r = posRank(n);
  const pos = Number.isNaN(r.rank) ? NaN : Float64Array.from(x).sort()[r.rank - 1];
  return { m: mean, s: sd, k, bell: mean + k * sd, rank: r.rank, pos };
}

const t2Truth = (kind: DataKind): number => DATA_DIST[kind].quantile(COV);
const t2Sample = (kind: DataKind, n: number, rng: Rng): Float64Array => drawData(kind, n, rng);
const t2Text = (kind: DataKind, v: number): string => `${f2(v)} ${UNIT[kind]}`;

function t2View(s: T2State): SceneSpec {
  const ax = T2_AXIS[s.kind];
  const dist = DATA_DIST[s.kind];
  const b = t2Bounds(s.sample);
  const gray = s.kind === 'ladowanie';
  const flags: Flag[] = [
    { kind: 'tol', value: b.bell, text: `z dzwonu: ${t2Text(s.kind, b.bell)}`, counter: `poniżej: ${pct0(dist.cdf(b.bell))} sesji`, gray, row: 1 },
  ];
  if (!Number.isNaN(b.pos)) flags.push({ kind: 'pos', value: b.pos, text: `z pozycji (pomiar nr ${fmtInt(b.rank)}): ${t2Text(s.kind, b.pos)}`, counter: `poniżej: ${pct0(dist.cdf(b.pos))} sesji`, row: 2 });
  const counters = (h: T2Hits): string[] => [
    'nad prawdziwym p95:',
    `z dzwonu: ${ofHundred(h.bell, h.done)}`,
    Number.isNaN(b.rank) ? 'z pozycji: brak (za mało sesji)' : `z pozycji: ${ofHundred(h.pos, h.done)}`,
  ];
  return scene(L_SMALL, {
    domain: ax.domain,
    tick: ax.tick,
    labelEvery: 2,
    axisTitle: ax.title,
    popCurve: (v) => dist.density(v),
    popOpacity: 0.6,
    truth: { value: t2Truth(s.kind), text: `prawdziwe p95: ${t2Text(s.kind, t2Truth(s.kind))}` },
    dots: { values: s.sample, mean: null, lamps: [] },
    flags: s.rows ? [] : flags,
    stack: s.rows && s.hits ? { rows: s.rows, trail: (ax.domain[1] - ax.domain[0]) / 10, gray, counters: counters(s.hits), side: s.kind === 'ladowanie' ? 'right' : 'left' } : null,
    caption: s.rows
      ? `${DATA_TEXT[s.kind]}: ${fmtInt(s.rows.length)} prób po ${sesji(s.n)}; koniec kreski = granica z dzwonu${gray ? ' (szara: metoda nie pasuje do danych)' : ''}. Cienka: nad prawdziwym p95, gruba z lampką: pod nim.`
      : `${DATA_TEXT[s.kind]}: szara krzywa — wszystkie sesje, kropki — próba (${sesji(s.n)}). Szeroka flaga: wzór z dzwonu${gray ? ' (szara: dane mają ogon)' : ''}, półprzezroczysta: granica z pozycji.`,
  });
}

function* t2Run(s: T2State, env: Env, total: number, keepRows: boolean, chunk: number): Generator<T2State, T2State, void> {
  const root = env.rng(STREAM_T2 + (keepRows ? 10 : 20));
  const truth = t2Truth(s.kind);
  const h: T2Hits = { done: 0, bell: 0, pos: 0 };
  const rows: StackRow[] = [];
  const put = (): T2State => (keepRows ? { ...s, rows: rows.slice(), hits: { ...h } } : { ...s, many: { ...h } });
  while (h.done < total) {
    const b = t2Bounds(t2Sample(s.kind, s.n, root.fork()));
    h.done++;
    const hit = b.bell >= truth;
    if (hit) h.bell++;
    if (!Number.isNaN(b.pos) && b.pos >= truth) h.pos++;
    if (keepRows) rows.push({ hi: b.bell, hit });
    if (h.done % chunk === 0 && h.done < total) yield put();
  }
  return put();
}

const MIN59 = minPosN();
const pickN = (v: unknown): number => (T2_N_VALUES.includes(Number(v)) ? Number(v) : N);

const trap2Demo: Demo<T2State> = {
  params: [
    { id: 'dane', label: 'Dane', kind: 'choice', default: 'ladowanie', options: KINDS2.map((k) => ({ value: k, label: DATA_TEXT[k] })) },
    { id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: N, values: [...T2_N_VALUES], format: (v) => sesji(v) },
  ],
  init(env: Env): T2State {
    const kind: DataKind = KINDS2.includes(env.params.dane as DataKind) ? (env.params.dane as DataKind) : 'ladowanie';
    const n = pickN(env.params.n);
    return { kind, n, sample: t2Sample(kind, n, env.rng(STREAM_T2).fork()), rows: null, hits: null, many: null };
  },
  view: (s) => t2View(s),
  readouts(s): Readout[] {
    const b = t2Bounds(s.sample);
    const dist = DATA_DIST[s.kind];
    const u = UNIT[s.kind];
    const out: Readout[] = [
      { label: `prawdziwe p95 (${u})`, text: f2(t2Truth(s.kind)), value: roundTo(t2Truth(s.kind), 2) },
      { label: `granica z dzwonu (${u})`, text: f2(b.bell), value: roundTo(b.bell, 2), tag: 'flaga-tol' },
      { label: 'sesji poniżej granicy z dzwonu', text: pct0(dist.cdf(b.bell)), value: roundTo(dist.cdf(b.bell), 2), strong: true },
    ];
    if (Number.isNaN(b.pos)) out.push({ label: 'granica z pozycji', text: `za mało sesji: potrzeba co najmniej ${fmtInt(MIN59)}`, tag: 'flaga-pos' });
    else out.push({ label: `granica z pozycji (${u})`, text: f2(b.pos), value: roundTo(b.pos, 2), tag: 'flaga-pos' });
    for (const [h, name] of [[s.hits, `${fmtInt(T2_TRIALS)} prób`], [s.many, `${fmtInt(T2_MANY)} prób`]] as const) {
      if (!h) continue;
      out.push({ label: `${name}: granica z dzwonu nad p95`, text: ofHundred(h.bell, h.done), strong: true });
      out.push({ label: `${name}: granica z pozycji nad p95`, text: Number.isNaN(b.rank) ? 'brak' : ofHundred(h.pos, h.done), strong: true });
    }
    if (s.kind === 'ladowanie') out.push({ label: 'zwykle po wielu próbach: granica z dzwonu nad p95', text: `ok. ${fmtPct(LOAD_ABOVE[s.n] ?? 0, 0)}` });
    return out;
  },
  actions: [
    { id: 'sto', label: `${fmtInt(T2_TRIALS)} prób`, run: (s, env) => t2Run({ ...s, many: null }, env, T2_TRIALS, true, 20), progress: (s) => (s.hits ? s.hits.done / T2_TRIALS : 0) },
    { id: 'tysiac', label: `${fmtInt(T2_MANY)} prób`, run: (s, env) => t2Run(s, env, T2_MANY, false, 200), progress: (s) => (s.many ? s.many.done / T2_MANY : 0) },
  ],
  intro: `Dane to czas ładowania mocnego sprzętu (mediana ${fmtInt(LOAD_MEDIAN)} s, długi ogon). Kliknij „${fmtInt(T2_TRIALS)} prób” przy różnej liczbie sesji. Przełącz dane na czas klatki, żeby zobaczyć, że ten sam wzór tam działa.`,
};

const T2_P95 = DATA_DIST.ladowanie.quantile(COV);
const sto = (x: number): number => Math.round(x * 100);

export const traps: Trap[] = [
  {
    id: '6.14-t1',
    title: 'Przedział ufności wystarczy do wymagania',
    claim: `„Średnia ${f1(FIX_M)} ms, przedział ufności sięga do ${f2(T1_SMALL.ci)} ms. Czyli sesje mieszczą się poniżej ${f2(T1_SMALL.ci)} ms.”`,
    body:
      `[[przedział ufności|Przedział ufności]] opisuje **średnią**, a nie pojedyncze sesje. Granica ${f2(T1_SMALL.ci)} ms to górny kraniec zakresu, w którym może leżeć prawdziwa średnia. Same sesje rozsypują się wokół średniej z odchyleniem ${f1(FIX_S)} ms. ` +
      `W populacji o średniej ${fmtInt(T1_MEAN)} ms i takim odchyleniu poniżej ${f2(T1_SMALL.ci)} ms leży tylko ${pct0(t1Below(T1_SMALL.ci))} sesji, a nie 95%.\n\n` +
      `Gdy próba rośnie do ${fmtInt(T1_BIG)} sesji, granica zjeżdża do ${f2(T1_LARGE.ci)} ms, a odsetek sesji pod nią do ${pct0(t1Below(T1_LARGE.ci))}. Sesje się nie zmieniły. Zmalała tylko niepewność średniej ([[błąd standardowy]] ${f3(T1_SMALL.se)} → ${f3(T1_LARGE.se)} ms).\n\n` +
      `Do wymagania „95% sesji poniżej X” potrzebna jest granica tolerancji: ${f2(T1_SMALL.tol)} ms przy ${sesjach(N)} i ${f2(T1_LARGE.tol)} ms przy ${sesjach(T1_BIG)}. Pod nią leży ${pct0(t1Below(T1_SMALL.tol))} i ${pct0(t1Below(T1_LARGE.tol))} sesji.`,
    watch: `Przesuń suwak „Liczba sesji w próbie” z ${fmtInt(N)} do ${fmtInt(T1_BIG)}. Odsetek sesji pod granicą ufności maleje (${pct0(t1Below(T1_SMALL.ci))} → ${pct0(t1Below(T1_LARGE.ci))}), a pod granicą tolerancji spada tylko z ${pct0(t1Below(T1_SMALL.tol))} do ${pct0(t1Below(T1_LARGE.tol))} — wciąż ponad ${pct0(COV)}.`,
    demo: trap1Demo,
    fix: { lessonId: '6.5', text: 'Co obiecuje przedział ufności' },
  },
  {
    id: '6.14-t2',
    title: 'Średnia + k × odchylenie działa dla każdego czasu',
    claim: '„Przepis ze średniej, odchylenia i mnożnika k zadziałał dla czasu klatki, więc wpiszę go też do wymagania „czas ładowania poniżej X dla 95% sesji”.”',
    body:
      `Mnożnik k zakłada, że czasy układają się w dzwon. Czas ładowania ma [[długi ogon]]: mediana ${fmtInt(LOAD_MEDIAN)} s, rozrzut w skali logarytmu ${f1(LOAD_SIGMA)} (lekcja 3.12), prawdziwe p95 to ${f2(T2_P95)} s. Odchylenie z próby zwykle za słabo opisuje taki ogon, więc granica z dzwonu często ląduje pod prawdziwym p95.\n\n` +
      `Zwykle po wielu próbach granica z dzwonu stoi nad prawdziwym p95 w ok. ${fmtInt(sto(LOAD_ABOVE[T2_N_VALUES[0]]))} próbach na 100 przy ${sesjach(T2_N_VALUES[0])}, ${fmtInt(sto(LOAD_ABOVE[T2_N_VALUES[1]]))} przy ${sesjach(T2_N_VALUES[1])} i ${fmtInt(sto(LOAD_ABOVE[T2_N_VALUES[2]]))} przy ${sesjach(T2_N_VALUES[2])}. Im więcej danych, tym gorzej: zapas na niepewność maleje, a błąd kształtu zostaje.\n\n` +
      `Granica z pozycji nie zakłada kształtu. Druga największa ze ${fmtInt(POS_N_VALUES[2])} sesji stoi nad prawdziwym p95 w ok. ${fmtInt(sto(LOAD_POS_ABOVE))} próbach na 100. Potrzebuje jednak co najmniej ${fmtInt(MIN59)} sesji; przy ${sesjach(T2_N_VALUES[0])} jej nie ma.`,
    watch: `Zostaw dane „${DATA_TEXT.ladowanie}”, ustaw „Liczba sesji w próbie” na ${fmtInt(T2_N_VALUES[0])}, ${fmtInt(T2_N_VALUES[1])} i ${fmtInt(T2_N_VALUES[2])} i za każdym razem kliknij „${fmtInt(T2_TRIALS)} prób”. Potem przełącz dane na czas klatki: tam ta sama granica z dzwonu trafia w ok. ${fmtInt(sto(COV))} próbach na 100.`,
    demo: trap2Demo,
    fix: { lessonId: '6.7', text: 'Przedziały dla mediany i percentyli' },
  },
];

