/**
 * LEKCJA 6.7 „Jak pewne jest p95 z 200 sesji — a jak p99?” — przedziały dla mediany i percentyli z pozycji w szeregu.
 *
 * Układ plików lekcji:
 *   model.ts   — populacja Areny, próba 200 sesji, maszyna prób, numery granic (dokładne i przybliżone), progi liczebności,
 *   scene.ts   — szereg klocków, pasek wartości, histogram dwumianowy, wykres „wszystkie poniżej”, stos przedziałów,
 *   lesson.ts  — stan, osiem kroków, obraz i animacja kroku 3 (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — statystyka pozycyjna, przedział z pozycji.
 *
 * Stan = faza + surowe losowania (populacja, próba, wyniki maszyny) + miara z przełącznika (krok 5) i liczebność
 * z suwaka (krok 7). Oszacowania, numery granic i granice w ms liczone przy rysowaniu.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, LiveFormula, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import { binomialAtLeast, binomialAtMost } from '../../stats/prob';
import {
  ABOVE_REQ_SHARE,
  AVG_WIDTH,
  AXIS_MS,
  DEFAULT_SEED_6_7,
  MACHINE,
  MEASURES,
  N,
  POP_N,
  P_MAIN,
  P_MED,
  P_TOP,
  REQ_MS,
  STEP_N_VALUES,
  STEP_ORDER,
  TAIL,
  TYPICAL_GAP,
  UPPER_LONGER_SHARE,
  Z,
  allBelow,
  approxRanks,
  arenaDensity,
  arenaQuantile,
  binomRow,
  draws,
  estimateOf,
  histDomain,
  minN,
  population,
  ranksOf,
  roundTo,
  stepNo,
  truthOf,
  valueAt,
  type Draws,
  type Population,
  type StepId,
} from './model';
import { L_STEPS, f2, measureName, truthGen, miejsc, ms, pomiarow, scene, sesjach, sesji, sesjiGen, share, stripDomain, term, type HistLook, type Look, type SeriesLook, type StripLook } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  pop: Population;
  d: Draws;
  /** Miara z przełącznika (percentyl w %), krok 5. */
  measure: number;
  /** Liczebność z suwaka, krok 7. */
  nCurve: number;
}

export const PREDICT_RANGE = '6.7-p-zakres';

function setup(env: Env): State {
  return { phase: 'pytanie', pop: population(env), d: draws(env), measure: P_MAIN, nCurve: N };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
const lezy = (k: number): string => verbFor(k, 'leży', 'leżą', 'leży');
const wynikow = (k: number): string => fmtCount(k, 'wynik', 'wyniki', 'wyników');

// ───────────────────────────── liczby pokazywane ─────────────────────────────

export interface Shown {
  pct: number;
  truth: number;
  est: ReturnType<typeof estimateOf>;
  lo: number;
  hi: number;
  rLo: number;
  rHi: number;
  coverage: number;
}

/** Oszacowanie, numery granic i granice w ms dla miary pct w próbie stanu. */
export function shownOf(s: State, pct: number): Shown {
  const sorted = s.d.sample.sorted;
  const r = ranksOf(N, pct);
  return { pct, truth: truthOf(s.pop, pct), est: estimateOf(sorted, pct), lo: valueAt(sorted, r.lo), hi: valueAt(sorted, r.hi), rLo: r.lo, rHi: r.hi, coverage: r.coverage };
}

/** Ile sesji próby leży nie wyżej niż prawdziwy percentyl. */
export function belowTruth(s: State, pct: number): number {
  const t = truthOf(s.pop, pct);
  let c = 0;
  for (const v of s.d.sample.sorted) if (v <= t) c++;
  return c;
}

/** Ogony rozkładu dwumianowego poza środkiem [L, U − 1] i środek jako dopełnienie (w %, z jednym miejscem). */
export function tailsOf(pct: number): { left: number; right: number; mid: number } {
  const r = ranksOf(N, pct);
  const left = roundTo(100 * binomialAtMost(r.lo - 1, N, pct / 100), 1);
  const right = Number.isNaN(r.hi) ? 0 : roundTo(100 * binomialAtLeast(r.hi, N, pct / 100), 1);
  return { left, right, mid: roundTo(100 - left - right, 1) };
}

/** Ile wyników maszyny (z pierwszych k) wpadło w środek [L, U − 1] dla p95. */
export function machineInside(d: Draws, k = MACHINE): number {
  const r = ranksOf(N, P_MAIN);
  let c = 0;
  for (let i = 0; i < k; i++) if (d.machine[i] >= r.lo && d.machine[i] <= r.hi - 1) c++;
  return c;
}

/** Liczba z ułamkiem potęgi: pięć miejsc, a poniżej 0,00001 — „< 0,00001”. */
const POW_MIN = 1e-5;
export const powText = (v: number): string => (v >= POW_MIN ? fmtFixed(v, 5) : `< ${fmtFixed(POW_MIN, 5)}`);

const pct1 = (x: number): string => `${fmtFixed(x, 1)}%`;

// ───────────────────────────── obraz ─────────────────────────────

const sortIdx = new WeakMap<Float64Array, Int32Array>();
/** Numery sesji próby w kolejności szeregu (stabilnie). */
function orderOf(raw: Float64Array): Int32Array {
  let o = sortIdx.get(raw);
  if (!o) {
    o = Int32Array.from(raw, (_, i) => i).sort((a, b) => raw[a] - raw[b] || a - b);
    sortIdx.set(raw, o);
  }
  return o;
}

function seriesLook(s: State, sorted: boolean, marks: SeriesLook['marks'], lamps: number[], truthPct: number | null): SeriesLook {
  const raw = s.d.sample.raw;
  const order = orderOf(raw);
  return {
    values: sorted ? s.d.sample.sorted : raw,
    keys: sorted ? order : Int32Array.from(raw, (_, i) => i),
    domain: AXIS_MS,
    axisTitle: sorted ? 'numer pomiaru w szeregu (od najmniejszego)' : 'kolejność losowania',
    marks,
    lamps,
    truth: truthPct === null ? null : { value: truthOf(s.pop, truthPct), text: '' },
  };
}

/** Kreski: dolna granica, miejsce oszacowania, górna granica. */
function boundMarks(sh: Shown, withBounds: boolean): SeriesLook['marks'] {
  const out: SeriesLook['marks'] = [{ rank: sh.est.left, text: fmtInt(sh.est.left), row: 1 }];
  if (withBounds) {
    out.push({ rank: sh.rLo, text: fmtInt(sh.rLo), row: 0 });
    if (!Number.isNaN(sh.rHi)) out.push({ rank: sh.rHi, text: fmtInt(sh.rHi), row: 2 });
  }
  return out;
}

function stripLook(s: State, sh: Shown, withBounds: boolean, withTruth: boolean): StripLook {
  const top = Number.isNaN(sh.hi) ? s.d.sample.sorted[N - 1] : sh.hi;
  const labels: StripLook['labels'] = [{ key: 'oszacowanie', value: sh.est.value, text: `z próby ${f2(sh.est.value)}` }];
  if (withBounds) {
    labels.push({ key: 'dolna', value: sh.lo, text: `dolna ${f2(sh.lo)}` });
    if (!Number.isNaN(sh.hi)) labels.push({ key: 'gorna', value: sh.hi, text: `górna ${f2(sh.hi)}` });
  }
  if (withTruth) labels.push({ key: 'prawda', value: sh.truth, text: `prawda ${f2(sh.truth)}`, color: 'ink' });
  return {
    domain: stripDomain([sh.est.value, sh.truth, ...(withBounds ? [sh.lo, top] : [])]),
    title: `${measureName(sh.pct)} (ms)`,
    est: sh.est.value,
    lo: withBounds ? sh.lo : null,
    hi: withBounds ? (Number.isNaN(sh.hi) ? null : sh.hi) : null,
    truth: withTruth ? sh.truth : null,
    labels,
  };
}

function histLook(pct: number, middle: boolean, machine: Float64Array | null): HistLook {
  const dom = histDomain(pct);
  const r = ranksOf(N, pct);
  const tl = tailsOf(pct);
  const hi = Number.isNaN(r.hi) ? N : r.hi - 1;
  return {
    domain: dom,
    title: `ile z ${fmtInt(N)} sesji leży poniżej ${truthGen(pct)}`,
    pmf: binomRow(N, pct, dom[0], dom[1]),
    middle: middle ? [r.lo, hi] : null,
    machine,
    note: middle ? (Number.isNaN(r.hi) ? `wszystkie ${fmtInt(N)} poniżej: ${pct1(100 * allBelow(pct, N))} szans` : `środek ${fmtInt(r.lo)}–${fmtInt(hi)}: ${pct1(tl.mid)} szans`) : undefined,
  };
}

/** Udziały wyników maszyny (pierwszych k prób) na osi histogramu p95. */
function machineShares(d: Draws, k: number): Float64Array {
  const dom = histDomain(P_MAIN);
  const out = new Float64Array(dom[1] - dom[0] + 1);
  for (let i = 0; i < k; i++) {
    const c = d.machine[i];
    if (c >= dom[0] && c <= dom[1]) out[c - dom[0]] += 1 / k;
  }
  return out;
}

function caption(s: State): string {
  switch (s.phase) {
    case 'pytanie':
      return `Niebieskie słupki: ${sesji(N)} próby w kolejności losowania, wysokość = czas klatki.`;
    case 'szereg':
      return 'Słupki ustawione od najmniejszego. Pionowa kreska: miejsce p95 w szeregu. Z prawej: p95 z próby na powiększonej osi.';
    case 'odwracamy':
      return 'Przerywana linia: prawdziwe p95 Areny. U dołu pomarańczowe słupki: szansa każdej liczby sesji poniżej tej linii.';
    case 'maszyna':
      return `Szare wąskie słupki: wyniki maszyny prób. Zacienione pola: ogony poza środkowymi ${fmtPct(1 - 2 * TAIL)}.`;
    case 'p99':
      return 'p99: dolna granica z lampką, nad największym pomiarem strzałka „?” — górnej granicy brak.';
    case 'ile':
      return `Linia przerywana: p95, ciągła: p99. Szara pozioma: próg ${pct1(100 * TAIL)}. Pionowa kreska: liczebność z suwaka.`;
    default:
      return 'Lampki: pomiary graniczne. Z prawej pomarańczowy odcinek: przedział z pozycji, przerywana kreska: prawda.';
  }
}

function sceneOf(s: State): SceneSpec {
  const ph = s.phase;
  const look = (x: Omit<Look, 'caption'>): SceneSpec => scene(L_STEPS, { ...x, caption: caption(s) });
  const main = shownOf(s, P_MAIN);
  switch (ph) {
    case 'pytanie':
      return look({ series: seriesLook(s, false, [], [], null) });
    case 'szereg':
      return look({ series: seriesLook(s, true, boundMarks(main, false), [], null), strip: stripLook(s, main, false, false) });
    case 'odwracamy':
      return look({ series: seriesLook(s, true, boundMarks(main, false), [], P_MAIN), strip: stripLook(s, main, false, true), hist: histLook(P_MAIN, false, null) });
    case 'maszyna':
      return look({ series: seriesLook(s, true, boundMarks(main, false), [], P_MAIN), strip: stripLook(s, main, false, true), hist: histLook(P_MAIN, true, machineShares(s.d, MACHINE)) });
    case 'mediana': {
      const sh = shownOf(s, s.measure);
      const lamps = [sh.rLo, sh.rHi].filter((k) => !Number.isNaN(k));
      return look({ series: seriesLook(s, true, boundMarks(sh, true), lamps, s.measure), strip: stripLook(s, sh, true, true), hist: histLook(s.measure, true, null) });
    }
    case 'p99': {
      const sh = shownOf(s, P_TOP);
      return look({ series: seriesLook(s, true, boundMarks(sh, true), [sh.rLo], P_TOP), strip: stripLook(s, sh, true, true), hist: histLook(P_TOP, true, null) });
    }
    case 'ile':
      return look({
        series: seriesLook(s, true, [], [], null),
        curve: {
          curves: [
            { pct: P_MAIN, text: `p95: ${share(P_MAIN)} do potęgi n`, dashed: true },
            { pct: P_TOP, text: `p99: ${share(P_TOP)} do potęgi n`, dashed: false },
          ],
          n: s.nCurve,
          threshold: TAIL,
          nDomain: [STEP_N_VALUES[0], STEP_N_VALUES[STEP_N_VALUES.length - 1]],
          marker: sesji(s.nCurve),
        },
      });
    default:
      return look({ series: seriesLook(s, true, boundMarks(main, true), [main.rLo, main.rHi], P_MAIN), strip: stripLook(s, main, true, true), hist: histLook(P_MAIN, true, ph === 'numery' ? machineShares(s.d, MACHINE) : null) });
  }
}

const memo = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let hit = memo.get(s);
  if (!hit) memo.set(s, (hit = sceneOf(s)));
  return hit;
}

/** Krok 3: maszyna dokłada próby (szare słupki rosną), na końcu pojawiają się ogony. */
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const k = Math.max(1, Math.round(MACHINE * phase(t, 0, 0.8) ** 2));
  const main = shownOf(next, P_MAIN);
  const h = histLook(P_MAIN, t > 0.85, machineShares(next.d, k));
  return scene(L_STEPS, {
    series: seriesLook(next, true, boundMarks(main, false), [], P_MAIN),
    strip: stripLook(next, main, false, true),
    hist: { ...h, note: t > 0.85 ? h.note : `próby maszyny: ${fmtInt(k)}` },
    caption: caption(next),
  });
}

// ───────────────────────────── wzory ─────────────────────────────

/** Przybliżenie słowne: średnio, liczba pod pierwiastkiem, odchylenie, miejsca granic. */
function approxFormulas(pct: number, withUpper = true): LiveFormula[] {
  const a = approxRanks(N, pct);
  const p = term('ułamek', pct / 100, share(pct));
  const q = term('1 − ułamek', roundTo(1 - pct / 100, 4), share(100 - pct));
  const n = term('liczba sesji', N, fmtInt(N));
  const sd = term('odchylenie', a.sd, f2(a.sd), 'rozklad');
  const z = term('mnożnik', Z, f2(Z));
  const mean = term('średnio poniżej prawdy', a.mean, fmtNum(a.mean, 2), 'rozklad');
  const out: LiveFormula[] = [
    { result: term('średnio poniżej prawdy', a.mean, fmtNum(a.mean, 2), 'rozklad'), expr: [n, '×', p] },
    { result: term('liczba pod pierwiastkiem', a.inner, fmtNum(a.inner, 4)), expr: [n, '×', p, '×', '(', q, ')'] },
    { result: term('odchylenie', a.sd, f2(a.sd), 'rozklad'), expr: ['pierwiastek z', term('liczba pod pierwiastkiem', a.inner, fmtNum(a.inner, 4))] },
    { result: term('miejsce dolnej granicy (przybliżenie)', a.loRaw, f2(a.loRaw), 'granice'), expr: [mean, '−', z, '×', sd] },
  ];
  if (withUpper) out.push({ result: term('miejsce górnej granicy (przybliżenie)', a.hiRaw, f2(a.hiRaw), 'granice'), expr: [mean, '+', z, '×', sd, '+', term('jeden', 1, '1')] });
  return out;
}

function boundFormulas(sh: Shown): LiveFormula[] {
  const out: LiveFormula[] = [{ result: term('dolna granica (ms)', sh.lo, f2(sh.lo), 'granice'), expr: [term(`pomiar nr ${fmtInt(sh.rLo)}`, sh.lo, f2(sh.lo), 'granice')] }];
  if (!Number.isNaN(sh.hi)) out.push({ result: term('górna granica (ms)', sh.hi, f2(sh.hi), 'granice'), expr: [term(`pomiar nr ${fmtInt(sh.rHi)}`, sh.hi, f2(sh.hi), 'granice')] });
  return out;
}

const est2 = (sh: Shown): number => roundTo(sh.est.value, 2);

// ───────────────────────────── predykcja ─────────────────────────────

const R95 = ranksOf(N, P_MAIN);
const A95 = approxRanks(N, P_MAIN);
const MID: [number, number] = [R95.lo, R95.hi - 1];

const predictRange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RANGE,
  title: 'Jak bardzo waha się liczba sesji poniżej prawdy',
  prompt: `Maszyna z lekcji 6.1 wylosuje ${fmtInt(MACHINE)} razy po ${sesji(N)} Areny i za każdym razem policzy, ile z nich leży poniżej prawdziwego p95.\n\n**Między jakimi liczbami wypadnie środkowe 95% tych wyników?**`,
  input: { type: 'range', min: histDomain(P_MAIN)[0], max: N, step: 1, format: (v) => sesji(v) },
  hints: [
    `Średnio wynik to ${fmtInt(N)} × ${share(P_MAIN)} = ${fmtInt(A95.mean)}. Pytanie, o ile się waha — spójrz na odchylenie z poprzedniego kroku.`,
    `W dzwonie środkowe 95% leży w odległości ok. ${f2(Z)} odchylenia od średniej, a odchylenie to ${f2(A95.sd)}.`,
    `${fmtInt(A95.mean)} − ${f2(Z)} × ${f2(A95.sd)} = ${f2(A95.loRaw)} i ${fmtInt(A95.mean)} + ${f2(Z)} × ${f2(A95.sd)} = ${f2(A95.hiRaw - 1)}, czyli mniej więcej od ${fmtInt(Math.round(A95.loRaw))} do ${fmtInt(Math.round(A95.hiRaw - 1))}.`,
  ],
  explanation: `Od ${fmtInt(MID[0])} do ${fmtInt(MID[1])}: liczba sesji poniżej prawdy waha się o kilka w każdą stronę wokół ${fmtInt(A95.mean)}.`,
  reveal(answer, state) {
    const s = state as State;
    const [a0, a1] = Array.isArray(answer) ? answer : [Number(answer), Number(answer)];
    const inside = machineInside(s.d);
    const truthText = `${fmtInt(MID[0])}–${fmtInt(MID[1])} ze wzoru; w maszynie ${fmtInt(inside)} z ${fmtInt(MACHINE)} wyników w tym zakresie`;
    const facts = `Ze wzoru środkowe 95% to od ${fmtInt(MID[0])} do ${fmtInt(MID[1])} sesji. W ${fmtInt(MACHINE)} próbach maszyny w tym zakresie ${verbFor(inside, 'wypadł', 'wypadły', 'wypadło')} ${wynikow(inside)}.`;
    const err = Math.max(Math.abs(a0 - MID[0]), Math.abs(a1 - MID[1]));
    if (err <= 2) return { truthText, verdict: 'trafione', comment: `Tak. ${facts}` };
    if (a1 - a0 <= 4)
      return { truthText, verdict: 'daleko', comment: `Liczba sesji poniżej prawdy nie stoi przy ${fmtInt(A95.mean)} — z próby na próbę przesuwa się o kilka w każdą stronę (odchylenie ${f2(A95.sd)}). ${facts}` };
    return { truthText, verdict: err <= 5 ? 'blisko' : 'daleko', comment: `Środkowe 95% leży w odległości ok. ${f2(Z)} odchylenia od ${fmtInt(A95.mean)}. ${facts}` };
  },
  samples: { correct: [MID[0], MID[1]], wrong: [189, 191] },
};

// ───────────────────────────── kroki ─────────────────────────────

const measureOf = (v: unknown): number => (MEASURES.includes(Number(v)) ? Number(v) : P_MED);
const nOf = (v: unknown): number => (STEP_N_VALUES.includes(Number(v)) ? Number(v) : N);
const N1 = 1 + (N - 1) * (P_MAIN / 100);
const D50 = arenaDensity(arenaQuantile(P_MED));
const D95 = arenaDensity(arenaQuantile(P_MAIN));
const MIN95 = minN(P_MAIN);
const MIN99 = minN(P_TOP);
const TEN = 10;

const steps: Array<Step<State>> = [
  {
    id: 'szereg',
    title: 'Szereg i oszacowanie',
    what: (s) => {
      const e = shownOf(s, P_MAIN).est;
      return `Ustawiamy ${sesji(N)} próby od najmniejszego czasu klatki do największego. Numer słupka to jego miejsce w szeregu. [[percentyl|Percentyl]] 95 liczymy przepisem z lekcji 1.2: miejsce = 1 + (liczba sesji − 1) × ${share(P_MAIN)} = 1 + ${fmtInt(N - 1)} × ${share(P_MAIN)} = ${fmtNum(N1, 2)}. Wypada tuż za pomiarem nr ${fmtInt(e.left)}, więc p95 = ${f2(e.a)} + ${f2(e.frac)} × (${f2(e.b)} − ${f2(e.a)}) = ${f2(e.value)} ms (pomarańczowa kreska na pasku z prawej).`;
    },
    why: `To punkt wyjścia: jedna liczba z jednej próby. Inne ${sesji(N)} dałyby inne p95. Pytamy, jak daleko od prawdziwego p95 Areny może leżeć ta liczba. Następny krok odwraca pytanie tak, żeby dało się na nie odpowiedzieć bez wiedzy o kształcie danych.`,
    formulas: (s) => {
      const e = shownOf(s, P_MAIN).est;
      return [
        { result: term('miejsce p95 w szeregu', e.place, fmtNum(e.place, 2), 'oszacowanie'), expr: [term('jeden', 1, '1'), '+', '(', term('liczba sesji', N, fmtInt(N)), '−', term('jeden', 1, '1'), ')', '×', term('ułamek', P_MAIN / 100, share(P_MAIN))] },
        {
          result: term('p95 z próby (ms)', e.value, f2(e.value), 'oszacowanie'),
          expr: [term(`pomiar nr ${fmtInt(e.left)}`, e.a, f2(e.a)), '+', term('część drogi', e.frac, f2(e.frac)), '×', '(', term(`pomiar nr ${fmtInt(e.left + 1)}`, e.b, f2(e.b)), '−', term(`pomiar nr ${fmtInt(e.left)}`, e.a, f2(e.a)), ')'],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'szereg' }),
  },
  {
    id: 'odwracamy',
    title: 'Odwracamy pytanie',
    what: (s) => {
      const t = truthOf(s.pop, P_MAIN);
      const b = belowTruth(s, P_MAIN);
      return `Przerywana linia to prawdziwe p95 Areny: ${ms(t, 2)} — znane tylko w świecie z generatora. Zamiast „gdzie leży p95?” pytamy: „ile sesji z próby leży poniżej prawdziwego p95?”. W tej próbie pod linią ${lezy(b)} ${sesji(b)}.\n\nKażda losowa sesja trafia pod linię z szansą ${share(P_MAIN)}, niezależnie od pozostałych. Ta liczba ma więc [[rozkład dwumianowy]] (binomial distribution, lekcja 3.2) dla ${sesjiGen(N)} z szansą ${share(P_MAIN)}: średnio ${fmtInt(N)} × ${share(P_MAIN)} = ${fmtInt(A95.mean)}, odchylenie = pierwiastek z (${fmtInt(N)} × ${share(P_MAIN)} × ${share(100 - P_MAIN)}) = pierwiastek z ${fmtNum(A95.inner, 2)} = ${f2(A95.sd)}. Pomarańczowe słupki u dołu pokazują szansę każdej liczby.`;
    },
    why: 'Liczba sesji poniżej prawdy nie zależy od tego, jak wyglądają czasy klatki: mieszanka trzech klas sprzętu, długi ogon czy dzwon — rozkład jest ten sam. Zależy tylko od liczby sesji i od tego, który percentyl badamy. To jedyna rzecz, którą wiemy bez znajomości populacji, i na niej zbudujemy przedział.',
    formulas: () => approxFormulas(P_MAIN).slice(0, 3),
    apply: (s) => ({ ...s, phase: 'odwracamy' }),
  },
  {
    id: 'maszyna',
    title: 'Jak bardzo waha się ta liczba',
    predict: predictRange,
    what: (s) => {
      const tl = tailsOf(P_MAIN);
      const k = machineInside(s.d);
      return `Maszyna z lekcji 6.1 losuje ${fmtInt(MACHINE)} razy po ${sesji(N)} z populacji i za każdym razem liczy sesje poniżej prawdziwego p95 (szare wąskie słupki obok pomarańczowych). Ze wzoru: mniej niż ${sesji(MID[0])} wypada z szansą ${pct1(tl.left)}, ${fmtInt(MID[1] + 1)} i więcej — z szansą ${pct1(tl.right)} (zacienione ogony). Zostaje środek od ${fmtInt(MID[0])} do ${fmtInt(MID[1])}: 100% − ${pct1(tl.left)} − ${pct1(tl.right)} = ${pct1(tl.mid)}. W maszynie w środku ${verbFor(k, 'wypadł', 'wypadły', 'wypadło')} ${wynikow(k)} z ${fmtInt(MACHINE)}.`;
    },
    why: (s) => {
      const k = machineInside(s.d);
      const more = k / MACHINE > tailsOf(P_MAIN).mid / 100 ? ` Maszyna trzyma się środka nawet trochę częściej niż wzór, bo losuje bez zwracania z tygodnia liczącego tylko ${sesji(POP_N)} — wtedy wynik waha się odrobinę mniej. Wzór daje więc zakres raczej ostrożny.` : '';
      return `Liczba sesji poniżej prawdy waha się wokół ${fmtInt(A95.mean)} o kilka w każdą stronę — to zakres, a nie jedna wartość.${more} Dalej wystarczy wzór, bez losowania. Następny krok zamienia ten zakres na numery pomiarów w szeregu.`;
    },
    formulas: (s) => {
      const tl = tailsOf(P_MAIN);
      const k = machineInside(s.d);
      return [
        { result: term(`szansa środka ${fmtInt(MID[0])}–${fmtInt(MID[1])}`, tl.mid / 100, pct1(tl.mid), 'srodek'), expr: [term('wszystko', 1, '100%'), '−', term('lewy ogon', tl.left / 100, pct1(tl.left), 'ogony'), '−', term('prawy ogon', tl.right / 100, pct1(tl.right), 'ogony')] },
        { result: term('odsetek prób maszyny w środku', k / MACHINE, pct1((100 * k) / MACHINE), 'maszyna'), expr: [term('próby w środku', k, fmtInt(k), 'maszyna'), '/', term('wszystkie próby', MACHINE, fmtInt(MACHINE))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'maszyna' }),
    animate: { duration: 7, lead: `Maszyna losuje kolejne próby po ${sesji(N)} i odkłada, ile sesji leży poniżej prawdziwego p95.`, frame: machineFrame },
  },
  {
    id: 'numery',
    title: 'Z liczby sesji na numery pomiarów',
    what: (s) => {
      const sh = shownOf(s, P_MAIN);
      const same = A95.lo === sh.rLo && A95.hi === sh.rHi;
      return `Jeśli co najmniej ${sesji(sh.rLo)} ${lezy(sh.rLo)} poniżej prawdy, to pomiar nr ${fmtInt(sh.rLo)} jest nie wyższy niż prawda. Jeśli leży ich najwyżej ${fmtInt(sh.rHi - 1)}, to pomiar nr ${fmtInt(sh.rHi)} jest już nad prawdą — stąd „+ 1” przy górnej granicy. Prawdziwe p95 leży więc między ${fmtInt(sh.rLo)}. a ${fmtInt(sh.rHi)}. pomiarem szeregu w ${pct1(tailsOf(P_MAIN).mid)} prób.\n\nPrzybliżenie słowne: miejsce dolnej ≈ ${fmtInt(A95.mean)} − ${f2(Z)} × ${f2(A95.sd)} = ${f2(A95.loRaw)}, czyli ${fmtInt(A95.lo)}; miejsce górnej ≈ ${fmtInt(A95.mean)} + ${f2(Z)} × ${f2(A95.sd)} + 1 = ${f2(A95.hiRaw)}, czyli ${fmtInt(A95.hi)}. ${same ? 'Dokładny rachunek z rozkładu dwumianowego daje te same numery.' : `Dokładny rachunek z rozkładu dwumianowego daje ${fmtInt(sh.rLo)} i ${fmtInt(sh.rHi)}.`} Pomiar nr ${fmtInt(sh.rLo)} to ${ms(sh.lo, 2)}, pomiar nr ${fmtInt(sh.rHi)} — ${ms(sh.hi, 2)} (lampki).\n\nPomiar o danym numerze w szeregu to [[statystyka pozycyjna]] (order statistic). Przedział od pomiaru nr ${fmtInt(sh.rLo)} do pomiaru nr ${fmtInt(sh.rHi)} to [[przedział z pozycji]] (distribution-free quantile interval): ${f2(sh.lo)}–${f2(sh.hi)} ms.`;
    },
    why: (s) => {
      const sh = shownOf(s, P_MAIN);
      const below = roundTo(est2(sh) - sh.lo, 2);
      const above = roundTo(sh.hi - est2(sh), 2);
      const typ = `typowo ok. ${f2(TYPICAL_GAP.below)} i ${f2(TYPICAL_GAP.above)} ms`;
      const here = above > below ? `W tej próbie dolna granica leży ${ms(below, 2)} poniżej oszacowania, a górna ${ms(above, 2)} powyżej (${typ}).` : `W tej próbie dolna granica leży ${ms(below, 2)} poniżej oszacowania, a górna tylko ${ms(above, 2)} powyżej — zwykle jest odwrotnie (${typ}).`;
      return `[[przedział ufności|Przedział]] zbudowaliśmy bez wzoru na błąd standardowy i bez dzwonu, samym liczeniem sesji. ${here} Przedział nie musi być symetryczny (lekcja 6.6). Skąd ta nierówność, pokaże porównanie z medianą.`;
    },
    formulas: (s) => {
      const sh = shownOf(s, P_MAIN);
      const e = term('p95 z próby', est2(sh), f2(est2(sh)), 'oszacowanie');
      return [
        ...approxFormulas(P_MAIN).slice(3),
        ...boundFormulas(sh),
        { result: term('odcinek w dół (ms)', roundTo(est2(sh) - sh.lo, 2), f2(est2(sh) - sh.lo), 'przedzial'), expr: [e, '−', term('dolna granica', sh.lo, f2(sh.lo), 'granice')] },
        { result: term('odcinek w górę (ms)', roundTo(sh.hi - est2(sh), 2), f2(sh.hi - est2(sh)), 'przedzial'), expr: [term('górna granica', sh.hi, f2(sh.hi), 'granice'), '−', e] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'numery' }),
  },
  {
    id: 'mediana',
    title: 'Mediana dla porównania',
    controls: ['miara'],
    what: (s) => {
      const sh = shownOf(s, s.measure);
      const a = approxRanks(N, s.measure);
      const name = measureName(s.measure);
      const head = `Przełącznik pokazuje teraz: ${name}. Poniżej ${truthGen(s.measure)} leży średnio ${fmtInt(N)} × ${share(s.measure)} = ${fmtNum(a.mean, 2)} sesji, odchylenie = pierwiastek z ${fmtNum(a.inner, 2)} = ${f2(a.sd)}. Miejsce dolnej ≈ ${fmtNum(a.mean, 2)} − ${f2(Z)} × ${f2(a.sd)} = ${f2(a.loRaw)}, górnej ≈ ${fmtNum(a.mean, 2)} + ${f2(Z)} × ${f2(a.sd)} + 1 = ${f2(a.hiRaw)}.`;
      const exact = Number.isNaN(sh.rHi)
        ? ` Dokładnie: dolna granica to pomiar nr ${fmtInt(sh.rLo)} (${ms(sh.lo, 2)}), górnej brak — wrócimy do tego w kroku ${krok('p99')}.`
        : ` Dokładnie: pomiary nr ${fmtInt(sh.rLo)} i ${fmtInt(sh.rHi)}, czyli ${f2(sh.lo)}–${f2(sh.hi)} ms (szerokość ${f2(sh.hi - sh.lo)} ms, pokrycie ${pct1(100 * sh.coverage)}).`;
      const m = shownOf(s, P_MED);
      const p = shownOf(s, P_MAIN);
      const wm = roundTo(m.hi - m.lo, 2);
      const wp = roundTo(p.hi - p.lo, 2);
      const usual = wm < wp ? `W milisekundach jest odwrotnie: ${f2(wm)} ms wobec ${f2(wp)} ms.` : `W milisekundach wyszły tu ${f2(wm)} ms wobec ${f2(wp)} ms — w tej próbie odwrotnie niż zwykle.`;
      return `${head}${exact}\n\nPorównanie w tej próbie: przedział mediany sięga od nr ${fmtInt(m.rLo)} do nr ${fmtInt(m.rHi)} (odstęp ${miejsc(m.rHi - m.rLo)} w szeregu), a przedział p95 — od nr ${fmtInt(p.rLo)} do nr ${fmtInt(p.rHi)} (odstęp ${miejsc(p.rHi - p.rLo)}). ${usual} Średnio w wielu próbach: ${f2(AVG_WIDTH[P_MED])} wobec ${f2(AVG_WIDTH[P_MAIN])} ms.`;
    },
    why: `Skąd różnica: przy medianie na 1 ms przypada ok. ${pct1(100 * D50)} sesji Areny, przy p95 tylko ok. ${pct1(100 * D95)} (wysokość krzywej populacji). W ogonie sesje stoją rzadko, więc kilka miejsc w szeregu to dużo milisekund. Z tego samego powodu przedział p95 jest niesymetryczny: nad p95 sesji jest jeszcze mniej niż pod nim, więc odcinek w górę jest dłuższy w ok. ${fmtInt(Math.round(UPPER_LONGER_SHARE * TEN))} próbach na ${fmtInt(TEN)}. Następny krok idzie dalej w ogon, do p99.`,
    formulas: (s) => {
      const sh = shownOf(s, s.measure);
      const f = approxFormulas(s.measure, true).slice(2);
      return Number.isNaN(sh.hi) ? [...f, ...boundFormulas(sh)] : [...f, { result: term('szerokość przedziału (ms)', roundTo(sh.hi - sh.lo, 2), f2(sh.hi - sh.lo), 'przedzial'), expr: [term(`pomiar nr ${fmtInt(sh.rHi)}`, sh.hi, f2(sh.hi), 'granice'), '−', term(`pomiar nr ${fmtInt(sh.rLo)}`, sh.lo, f2(sh.lo), 'granice')] }];
    },
    apply: (s, env) => ({ ...s, phase: 'mediana', measure: measureOf(env.params.miara) }),
  },
  {
    id: 'p99',
    title: 'p99: górnej granicy brak',
    what: (s) => {
      const sh = shownOf(s, P_TOP);
      const a = approxRanks(N, P_TOP);
      const all = allBelow(P_TOP, N);
      return `Teraz p99. Poniżej prawdziwego p99 leży średnio ${fmtInt(N)} × ${share(P_TOP)} = ${fmtNum(a.mean, 2)} sesji, odchylenie = pierwiastek z ${fmtNum(a.inner, 2)} = ${f2(a.sd)}. Miejsce górnej ≈ ${fmtNum(a.mean, 2)} + ${f2(Z)} × ${f2(a.sd)} + 1 = ${f2(a.hiRaw)}, czyli ${fmtInt(a.hi)} — a w próbie jest tylko ${pomiarow(N)}.\n\nRachunek dokładny mówi to samo. Szansa, że WSZYSTKIE ${sesji(N)} leżą poniżej prawdziwego p99, to ${share(P_TOP)} do potęgi ${fmtInt(N)} = ${fmtFixed(all, 3)} (lekcja 2.6). To więcej niż ${pct1(100 * TAIL)} przewidziane na ogon, więc nawet największy pomiar (${ms(s.d.sample.sorted[N - 1], 2)}) nie jest bezpieczną górną granicą. Dolna granica istnieje: pomiar nr ${fmtInt(sh.rLo)} = ${ms(sh.lo, 2)}. p99 z próby: ${ms(sh.est.value, 2)}.`;
    },
    why: (s) => {
      const sh = shownOf(s, P_TOP);
      return `O p99 z ${sesjiGen(N)} wiemy tylko tyle: prawdziwe p99 to co najmniej ok. ${ms(sh.lo, 2)} (strzałka „?” w górę). Oszacowanie ${ms(sh.est.value, 2)} nie ma górnego ograniczenia — prawda może leżeć dowolnie wyżej. Następny krok liczy, ile sesji trzeba, żeby górna granica w ogóle powstała.`;
    },
    formulas: (s) => {
      const all = allBelow(P_TOP, N);
      return [
        ...approxFormulas(P_TOP).filter((_, i) => i !== 3),
        { result: term('szansa: wszystkie poniżej prawdziwego p99', all, fmtFixed(all, 3), 'ogony'), expr: [term('ułamek', P_TOP / 100, share(P_TOP)), 'do potęgi', term('liczba sesji', N, fmtInt(N))] },
        ...boundFormulas(shownOf(s, P_TOP)),
      ];
    },
    apply: (s) => ({ ...s, phase: 'p99', measure: P_TOP }),
  },
  {
    id: 'ile',
    title: 'Ile sesji, żeby górna granica istniała',
    controls: ['n'],
    what: (s) => {
      const n = s.nCurve;
      const v95 = allBelow(P_MAIN, n);
      const v99 = allBelow(P_TOP, n);
      const ok95 = v95 <= TAIL;
      const ok99 = v99 <= TAIL;
      const status = ok99 ? 'Obie górne granice istnieją.' : ok95 ? 'Górna granica p95 istnieje, p99 — jeszcze nie.' : 'Żadna z dwóch górnych granic jeszcze nie istnieje.';
      return `Suwak zmienia liczbę sesji w próbie; teraz ${sesji(n)}. Górna granica istnieje, gdy szansa, że wszystkie sesje leżą poniżej prawdziwego percentyla, spada do ${fmtNum(TAIL, 3)}. Ta szansa to ułamek do potęgi liczby sesji (lekcja 2.6). Przy ${sesjach(n)}: dla p95 ${share(P_MAIN)} do potęgi ${fmtInt(n)} = ${powText(v95)}, dla p99 ${share(P_TOP)} do potęgi ${fmtInt(n)} = ${powText(v99)}. ${status}\n\nProgi: p95 od ${sesjiGen(MIN95)} (${share(P_MAIN)} do potęgi ${fmtInt(MIN95)} = ${powText(allBelow(P_MAIN, MIN95))}, a do potęgi ${fmtInt(MIN95 - 1)} = ${powText(allBelow(P_MAIN, MIN95 - 1))}), p99 od ${sesjiGen(MIN99)} (do potęgi ${fmtInt(MIN99)} = ${powText(allBelow(P_TOP, MIN99))}, do potęgi ${fmtInt(MIN99 - 1)} = ${powText(allBelow(P_TOP, MIN99 - 1))} — jeszcze za dużo).`;
    },
    why: `Reguła planowania: im dalej w ogonie leży percentyl, tym więcej danych trzeba, żeby w ogóle podać przedział — dla p99 ${krotnie(MIN99 / MIN95)} więcej niż dla p95. To dopiero próg istnienia górnej granicy. Żeby przedział był też wąski, potrzeba jeszcze więcej sesji (lekcja 5.20).`,
    formulas: (s) => {
      const n = s.nCurve;
      return [P_MAIN, P_TOP].map((pct) => {
        const v = allBelow(pct, n);
        return { result: term(`szansa: wszystkie poniżej ${truthGen(pct)}`, v, powText(v), 'suwak'), expr: [term('ułamek', pct / 100, share(pct)), 'do potęgi', term('liczba sesji', n, fmtInt(n), 'suwak')] };
      });
    },
    apply: (s, env) => ({ ...s, phase: 'ile', nCurve: nOf(env.params.n) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const sh = shownOf(s, P_MAIN);
      const top = shownOf(s, P_TOP);
      const head = `Zdanie do raportu: „p95 czasu klatki z ${sesjiGen(N)}: ${ms(sh.est.value, 2)}, 95% przedział z pozycji ${f2(sh.lo)}–${f2(sh.hi)} ms”.`;
      const req = `„p95 ≤ ${fmtInt(REQ_MS)} ms”`;
      const verdict =
        sh.hi > REQ_MS && sh.lo <= REQ_MS
          ? `Wymaganie ${req} jest zgodne z danymi, ale nie potwierdzone: górna granica ${ms(sh.hi, 2)} je przekracza, więc prawdziwe p95 może leżeć ponad ${ms(REQ_MS, 0)}.`
          : sh.hi <= REQ_MS
            ? `Wymaganie ${req} jest potwierdzone: nawet górna granica (${ms(sh.hi, 2)}) nie przekracza ${ms(REQ_MS, 0)}.`
            : `Wymaganie ${req} nie jest spełnione: nawet dolna granica (${ms(sh.lo, 2)}) leży ponad ${ms(REQ_MS, 0)}.`;
      return `${head} ${verdict}\n\nO p99 piszemy uczciwie: „co najmniej ${ms(top.lo, 2)}; na pełny przedział potrzeba co najmniej ${sesjiGen(MIN99)}”.`;
    },
    why: `Sama liczba udaje pewność, której ${sesji(N)} nie dają. Przedział mówi, ile z tej pewności zostaje, a przy p99 zostaje tylko dolna granica. W ok. ${fmtPct(ABOVE_REQ_SHARE)} takich prób górna granica p95 przekracza ${ms(REQ_MS, 0)}, więc przy prawdziwym p95 tak blisko wymagania ${sesji(N)} prawie nigdy go nie potwierdzi.`,
    formulas: (s) => boundFormulas(shownOf(s, P_MAIN)),
    apply: (s) => ({ ...s, phase: 'odpowiedz', measure: P_MAIN }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.7: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '6.7',
  title: `Jak pewne jest p95 z ${fmtInt(N)} sesji — a jak p99?`,
  part: 6,
  level: 'rdzeń',
  requires: ['6.5', '1.2'],
  defaultSeed: DEFAULT_SEED_6_7,
  question: (s) => {
    const p95 = shownOf(s, P_MAIN).est.value;
    const p99 = shownOf(s, P_TOP).est.value;
    const verdict = p95 <= REQ_MS ? '„spełnione”' : '„niespełnione”';
    return `Wymaganie wydajności Areny: „95% sesji ma czas klatki nie większy niż ${ms(REQ_MS, 0)}”. Z ${sesjiGen(N)} wylosowanych z tygodnia [[percentyl]] 95 (p95) wyszedł ${ms(p95, 2)}, więc raport mówi ${verdict}. Kierownik chce też p99: wyszło ${ms(p99, 2)}. Jak daleko od prawdy mogą leżeć te dwie liczby? Czy z ${sesjiGen(N)} da się w ogóle uczciwie podać [[przedział ufności]] (confidence interval) dla p99?`;
  },
  params: [
    { id: 'miara', label: 'Miara', kind: 'choice', default: String(P_MED), options: MEASURES.map((m) => ({ value: String(m), label: measureName(m) })) },
    { id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: N, values: [...STEP_N_VALUES], scale: 'log', format: (v) => sesji(v) },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
