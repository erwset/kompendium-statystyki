/**
 * Lekcja 6.14 — piaskownica: liczebność 5–1 000 (skala log), pokrycie populacji 80/90/95/99%, ufność 90/95/99%,
 * strony (jednostronnie — górna / dwustronnie), dane (czas klatki mocnego sprzętu / cała Arena — wszystkie klasy sprzętu /
 * czas ładowania — ogon), metoda tolerancji (z dzwonu / z pozycji). Jedna próba z populacji „nieskończonej”
 * (prawda = kwantyl rozkładu generatora), trzy granice jako flagi; „100 prób” rysuje stos kresek granicy tolerancji
 * i liczy trafienia wszystkich trzech granic, „10 000 prób” — same liczby.
 *
 * Szansa dla NASTĘPNEJ sesji w przedziale predykcji = pokrycie (jak „95%” w kroku 3); przedział ufności i tolerancji
 * mają poziom z suwaka „ufność”. Trafienie: jednostronnie — granica nad prawdziwym percentylem (= pod granicą leży co
 * najmniej „pokrycie” populacji), dwustronnie — między granicami leży co najmniej „pokrycie” populacji.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { tQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { makeEnv } from '../../engine/env';
import { CLASS_MS, COV, DATA_DIST, DATA_KINDS, DEFAULT_SEED_6_14, SESSION_SD, STREAM_SB, STRONG, STRONG_DIST, population, allBelow, drawData, k2Of, kOf, meanSd, minPosN, posRank, posRank2, roundTo, type DataKind } from './model';
import { L_STEPS, f2, f3, ofHundred, pName, scene, sesji, term, type Flag, type StackRow } from './scene';

export const SB_N_VALUES: readonly number[] = [5, 10, 20, 40, 59, 100, 120, 200, 500, 1000];
export const SB_COVS: readonly number[] = [80, 90, 95, 99];
export const SB_LEVELS: readonly number[] = [90, 95, 99];
export const SB_TRIALS = 100;
export const SB_BIG = 10000;

export const DATA_TEXT: Record<DataKind, string> = { mocny: 'czas klatki — mocny sprzęt', arena: 'cała Arena — wszystkie klasy sprzętu', ladowanie: 'czas ładowania — ogon' };
export const UNIT: Record<DataKind, string> = { mocny: 'ms', arena: 'ms', ladowanie: 's' };
const AXIS: Record<DataKind, { domain: [number, number]; tick: number; labelEvery: number; title: string }> = {
  mocny: { domain: [10, 26], tick: 1, labelEvery: 2, title: 'czas klatki sesji (ms)' },
  arena: { domain: [8, 36], tick: 2, labelEvery: 2, title: 'czas klatki sesji (ms)' },
  ladowanie: { domain: [0, 12], tick: 1, labelEvery: 2, title: 'czas ładowania (s)' },
};

type Method = 'dzwon' | 'pozycja';

export interface SbBounds {
  m: number;
  s: number;
  sqrtN: number;
  /** Mnożniki z trzema miejscami. */
  tCi: number;
  tPred: number;
  k: number;
  /** Połowy szerokości (dwustronnie) albo odstępy od średniej (jednostronnie). */
  ciGap: number;
  predRoot: number;
  predGap: number;
  tolGap: number;
  ci: { lo?: number; hi: number };
  pred: { lo?: number; hi: number };
  /** NaN — granicy z pozycji brak (za mało sesji). */
  tol: { lo?: number; hi: number };
  rank: number;
  conf: number;
}

export interface SbHits {
  done: number;
  ci: number;
  pred: number;
  tol: number;
}

export interface SbState {
  kind: DataKind;
  n: number;
  cov: number;
  level: number;
  two: boolean;
  method: Method;
  sample: Float64Array;
  rows: StackRow[] | null;
  hits: SbHits | null;
  big: SbHits | null;
}

const pick = (v: unknown, allowed: readonly number[], d: number): number => (allowed.includes(Number(v)) ? Number(v) : d);

export function sbInit(env: Env): SbState {
  const kind: DataKind = DATA_KINDS.includes(env.params.dane as DataKind) ? (env.params.dane as DataKind) : 'mocny';
  const n = pick(env.params.n, SB_N_VALUES, 40);
  return {
    kind,
    n,
    cov: pick(env.params.pokrycie, SB_COVS, 95) / 100,
    level: pick(env.params.ufnosc, SB_LEVELS, 95) / 100,
    two: env.params.strony === 'dwie',
    method: env.params.metoda === 'pozycja' ? 'pozycja' : 'dzwon',
    sample: drawSample(kind, n, env.rng(STREAM_SB).fork()),
    rows: null,
    hits: null,
    big: null,
  };
}

const drawSample = (kind: DataKind, n: number, rng: Rng): Float64Array => drawData(kind, n, rng);

/** Trzy granice z próby (średnia i odchylenie z dwoma miejscami, mnożniki z trzema — jak na ekranie). */
export function sbBounds(x: ArrayLike<number>, cov: number, level: number, two: boolean, method: Method): SbBounds {
  const n = x.length;
  const ms = meanSd(x);
  const m = roundTo(ms.mean, 2);
  const s = roundTo(ms.sd, 2);
  const sqrtN = roundTo(Math.sqrt(n), 3);
  const tCi = roundTo(tQuantile(two ? (1 + level) / 2 : level, n - 1), 3);
  const tPred = roundTo(tQuantile(two ? (1 + cov) / 2 : cov, n - 1), 3);
  const k = roundTo(two ? k2Of(n, cov, level) : kOf(n, cov, level), 3);
  const ciGap = roundTo((tCi * s) / sqrtN, 2);
  const predRoot = roundTo(Math.sqrt(1 + 1 / n), 3);
  const predGap = roundTo(tPred * s * predRoot, 2);
  const tolGap = roundTo(k * s, 2);
  const span = (g: number): { lo?: number; hi: number } => (two ? { lo: roundTo(m - g, 2), hi: roundTo(m + g, 2) } : { hi: roundTo(m + g, 2) });
  let tol = span(tolGap);
  let rank = NaN;
  let conf = NaN;
  if (method === 'pozycja') {
    const sorted = Float64Array.from(x).sort();
    const r = two ? posRank2(n, cov, level) : posRank(n, cov, level);
    rank = r.rank;
    conf = r.conf;
    tol = Number.isNaN(rank) ? { hi: NaN } : two ? { lo: sorted[rank - 1], hi: sorted[n - rank] } : { hi: sorted[rank - 1] };
  }
  return { m, s, sqrtN, tCi, tPred, k, ciGap, predRoot, predGap, tolGap, ci: span(ciGap), pred: span(predGap), tol, rank, conf };
}

/** Czy granica (albo przedział) obejmuje co najmniej „pokrycie” prawdziwej populacji. */
export function covers(kind: DataKind, b: { lo?: number; hi: number }, cov: number): boolean {
  if (Number.isNaN(b.hi)) return false;
  const F = DATA_DIST[kind];
  return F.cdf(b.hi) - (b.lo === undefined ? 0 : F.cdf(b.lo)) >= cov;
}

/** Bez zaokrągleń — do pokazów wielu prób (szybciej, ta sama metoda). */
function trialHit(kind: DataKind, x: Float64Array, cov: number, level: number, two: boolean, method: Method): { ci: boolean; pred: boolean; tol: boolean; row: StackRow } {
  const b = sbBounds(x, cov, level, two, method);
  const tol = covers(kind, b.tol, cov);
  return { ci: covers(kind, b.ci, cov), pred: covers(kind, b.pred, cov), tol, row: { hi: Number.isNaN(b.tol.hi) ? b.m : b.tol.hi, lo: b.tol.lo, hit: tol } };
}

const smallMinN = (cov: number, level: number, two: boolean): number => {
  if (!two) return minPosN(cov, level);
  let n = 2;
  while (Number.isNaN(posRank2(n, cov, level).rank) && n < 5000) n++;
  return n;
};

const covWord = (s: SbState): string => (s.two ? `obejmuje ${fmtPct(s.cov, 0)} sesji` : `nad prawdziwym ${pName(s.cov)}`);
const fmt = (s: SbState, v: number): string => `${f2(v)} ${UNIT[s.kind]}`;
const span = (s: SbState, b: { lo?: number; hi: number }): string => (b.lo === undefined ? fmt(s, b.hi) : `${f2(b.lo)}–${f2(b.hi)} ${UNIT[s.kind]}`);
const bellData = (k: DataKind): boolean => k === 'mocny';

export function sbScene(s: SbState): SceneSpec {
  const ax = AXIS[s.kind];
  const dist = DATA_DIST[s.kind];
  const b = sbBounds(s.sample, s.cov, s.level, s.two, s.method);
  const flags: Flag[] = [
    { kind: 'ci', value: b.ci.hi, lo: b.ci.lo, text: `ufność: ${span(s, b.ci)}` },
    { kind: 'pred', value: b.pred.hi, lo: b.pred.lo, text: `predykcja: ${span(s, b.pred)}` },
  ];
  const gray = s.method === 'dzwon' && !bellData(s.kind);
  if (!Number.isNaN(b.tol.hi)) flags.push({ kind: 'tol', value: b.tol.hi, lo: b.tol.lo, text: `tolerancja${s.method === 'pozycja' ? ' z pozycji' : ''}: ${span(s, b.tol)}`, gray });
  const truthHi = s.two ? dist.quantile((1 + s.cov) / 2) : dist.quantile(s.cov);
  const counters = (h: SbHits): string[] => [`${covWord(s)}:`, `tolerancja: ${ofHundred(h.tol, h.done)}`, `predykcja: ${ofHundred(h.pred, h.done)}`, `ufność: ${ofHundred(h.ci, h.done)}`];
  return scene(L_STEPS, {
    domain: ax.domain,
    tick: ax.tick,
    labelEvery: ax.labelEvery,
    axisTitle: ax.title,
    popCurve: (v) => dist.density(v),
    popOpacity: 0.6,
    truth: { value: truthHi, text: `prawdziwe ${s.two ? `${pName((1 + s.cov) / 2)}` : pName(s.cov)}: ${fmt(s, truthHi)}` },
    dots: { values: s.sample, mean: b.m, lamps: [] },
    flags: s.rows ? [] : flags,
    stack: s.rows && s.hits ? { rows: s.rows, trail: (ax.domain[1] - ax.domain[0]) / 10, gray, counters: counters(s.hits), side: s.kind === 'ladowanie' ? 'right' : 'left' } : null,
    caption: s.rows
      ? `${DATA_TEXT[s.kind]}: ${fmtInt(s.rows.length)} prób po ${sesji(s.n)}; koniec kreski = granica tolerancji. Gruba z lampką: obejmuje mniej niż ${fmtPct(s.cov, 0)} populacji.`
      : `${DATA_TEXT[s.kind]}: szara krzywa — cała populacja${s.kind === 'arena' ? ' (jeden garb z ogonem w prawo)' : ''}, kropki — próba (${sesji(s.n)}). Flagi: wąska — ufność, średnia — predykcja, szeroka — tolerancja${gray ? ' (szara: wzór z dzwonu na danych, które dzwonem nie są)' : ''}.`,
  });
}

function sbFormulas(s: SbState): LiveFormula[] {
  const b = sbBounds(s.sample, s.cov, s.level, s.two, s.method);
  const u = UNIT[s.kind];
  const mT = term('średnia', b.m, f2(b.m));
  const sT = term('odchylenie', b.s, f2(b.s));
  const out: LiveFormula[] = [];
  const res = (name: string, gap: number, hi: number, tag: string): ReturnType<typeof term> =>
    s.two ? term(`połowa szerokości: ${name} (${u})`, gap, f2(gap), tag) : term(`górna granica: ${name} (${u})`, hi, f2(hi), tag);
  const head = (): Array<string | ReturnType<typeof term>> => (s.two ? [] : [mT, '+']);
  out.push({ result: res('ufność', b.ciGap, b.ci.hi, 'flaga-ci'), expr: [...head(), term('mnożnik t', b.tCi, f3(b.tCi)), '×', sT, '/', term('pierwiastek z liczebności', b.sqrtN, f3(b.sqrtN))] });
  out.push({ result: res('predykcja', b.predGap, b.pred.hi, 'flaga-pred'), expr: [...head(), term('mnożnik t', b.tPred, f3(b.tPred)), '×', sT, '×', term('pierwiastek z (1 + 1 / liczebność)', b.predRoot, f3(b.predRoot))] });
  if (s.method === 'dzwon') out.push({ result: res('tolerancja', b.tolGap, b.tol.hi, 'flaga-tol'), expr: [...head(), term('mnożnik k', b.k, f3(b.k)), '×', sT] });
  else if (!Number.isNaN(b.rank)) {
    const r = s.two ? s.n - b.rank + 1 : b.rank;
    out.push({ result: term(`górna granica: tolerancja z pozycji (${u})`, b.tol.hi, f2(b.tol.hi), 'flaga-tol'), expr: [term(`pomiar nr ${fmtInt(r)} w szeregu`, b.tol.hi, f2(b.tol.hi))] });
  }
  return out;
}

function sbReadouts(s: SbState): Readout[] {
  const b = sbBounds(s.sample, s.cov, s.level, s.two, s.method);
  const out: Readout[] = [
    { label: 'przedział ufności (średnia)', text: span(s, b.ci), tag: 'flaga-ci' },
    { label: 'przedział predykcji (następna sesja)', text: span(s, b.pred), tag: 'flaga-pred' },
  ];
  if (s.method === 'dzwon') {
    out.push({ label: `przedział tolerancji (${fmtPct(s.cov, 0)} sesji, ufność ${fmtPct(s.level, 0)})`, text: span(s, b.tol), tag: 'flaga-tol', strong: true });
    out.push({ label: s.two ? 'mnożnik k (przybliżenie Howe’a)' : 'mnożnik k', text: f3(b.k), value: b.k });
  } else if (Number.isNaN(b.rank)) {
    const need = smallMinN(s.cov, s.level, s.two);
    out.push({ label: 'tolerancja z pozycji', text: `za mało sesji: potrzeba co najmniej ${fmtInt(need)}`, strong: true });
    if (!s.two) out.push({ label: `największa daje ufność 1 − ${fmtFixed(s.cov, 2)} do potęgi ${fmtInt(s.n)}`, text: fmtPct(1 - allBelow(s.n, s.cov), 1), value: roundTo(1 - allBelow(s.n, s.cov), 3) });
  } else {
    const nr = s.two ? `nr ${fmtInt(b.rank)} i nr ${fmtInt(s.n - b.rank + 1)}` : `nr ${fmtInt(b.rank)}`;
    out.push({ label: `tolerancja z pozycji: pomiar ${nr}`, text: span(s, b.tol), tag: 'flaga-tol', strong: true });
    out.push({ label: `ufność = 1 − szansa, że ${s.two ? 'między granicami' : 'poniżej'} leży za mało pomiarów = 1 − ${fmtNum(roundTo(1 - b.conf, 4), 4)}`, text: fmtPct(b.conf, 1), value: roundTo(b.conf, 3) });
  }
  out.push({ label: s.two ? 'mnożnik t (ufność; predykcja)' : 'mnożnik t (ufność; predykcja)', text: `${f3(b.tCi)}; ${f3(b.tPred)}` });
  for (const [h, name] of [[s.hits, `${fmtInt(SB_TRIALS)} prób`], [s.big, `${fmtInt(SB_BIG)} prób`]] as const) {
    if (!h) continue;
    out.push({ label: `${name}: tolerancja ${covWord(s)}`, text: ofHundred(h.tol, h.done), strong: true });
    out.push({ label: `${name}: predykcja ${covWord(s)}`, text: ofHundred(h.pred, h.done) });
    out.push({ label: `${name}: ufność ${covWord(s)}`, text: ofHundred(h.ci, h.done) });
  }
  return out;
}

function* runTrials(s: SbState, env: Env, total: number, stream: number, keepRows: boolean, chunk: number): Generator<SbState, SbState, void> {
  const root = env.rng(stream);
  const h: SbHits = { done: 0, ci: 0, pred: 0, tol: 0 };
  const rows: StackRow[] = [];
  const put = (): SbState => (keepRows ? { ...s, rows: rows.slice(), hits: { ...h } } : { ...s, big: { ...h } });
  while (h.done < total) {
    const r = trialHit(s.kind, drawSample(s.kind, s.n, root.fork()), s.cov, s.level, s.two, s.method);
    h.done++;
    if (r.ci) h.ci++;
    if (r.pred) h.pred++;
    if (r.tol) h.tol++;
    if (keepRows) rows.push(r.row);
    if (h.done % chunk === 0 && h.done < total) yield put();
  }
  return put();
}

/** Sesje mocnego sprzętu z kroków przy ziarnie domyślnym — do zdania o różnicy prawdziwego p95 we wstępie. */
const STEP_POP = population(makeEnv(DEFAULT_SEED_6_14, {}));

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: 40, values: [...SB_N_VALUES], scale: 'log', format: (v) => sesji(v) },
    { id: 'pokrycie', label: 'Odsetek sesji pod granicą', kind: 'slider', default: 95, values: [...SB_COVS], format: (v) => `${fmtInt(v)}%` },
    { id: 'ufnosc', label: 'Ufność', kind: 'slider', default: 95, values: [...SB_LEVELS], format: (v) => `${fmtInt(v)}%` },
    { id: 'strony', label: 'Strony', kind: 'choice', default: 'jedna', options: [{ value: 'jedna', label: 'jednostronnie — górna' }, { value: 'dwie', label: 'dwustronnie' }] },
    { id: 'dane', label: 'Dane', kind: 'choice', default: 'mocny', options: DATA_KINDS.map((k) => ({ value: k, label: DATA_TEXT[k] })) },
    { id: 'metoda', label: 'Tolerancja', kind: 'choice', default: 'dzwon', options: [{ value: 'dzwon', label: 'z dzwonu (k)' }, { value: 'pozycja', label: 'z pozycji' }] },
  ],
  intro: `Piaskownica losuje nowe próby z dzwonu o średniej ${fmtInt(CLASS_MS[STRONG])} ms i odchyleniu ${fmtInt(SESSION_SD)} ms; jego p95 to ${f2(STRONG_DIST.quantile(COV))} ms, a ${fmtInt(STEP_POP.values.length)} sesji z kroków dało ${f2(STEP_POP.p95)} ms (ziarno domyślne). Trzy granice z jednej próby. „Odsetek sesji pod granicą” to „95%” z wymagania (dla predykcji — szansa następnej sesji), „ufność” — w ilu próbach na 100 metoda ma trafić. Kliknij „${fmtInt(SB_TRIALS)} prób” i sprawdź, która granica trafia tak często, jak obiecuje. Przełącz dane na czas ładowania: wzór z dzwonu zaczyna chybiać, a granica z pozycji nie — o ile sesji jest dość.`,
  init: sbInit,
  view: (s) => sbScene(s),
  formulas: (s) => sbFormulas(s),
  readouts: (s) => sbReadouts(s),
  actions: [
    { id: 'sto', label: `${fmtInt(SB_TRIALS)} prób`, run: (s, env) => runTrials({ ...s, big: null }, env, SB_TRIALS, STREAM_SB + 10, true, 20), progress: (s) => (s.hits ? s.hits.done / SB_TRIALS : 0) },
    { id: 'duzo', label: `${fmtInt(SB_BIG)} prób`, run: (s, env) => runTrials(s, env, SB_BIG, STREAM_SB + 20, false, 500), progress: (s) => (s.big ? s.big.done / SB_BIG : 0) },
  ],
};
