/**
 * LEKCJA 6.1 „Gdyby sampler wylosował inne sesje?” — rozkład wyników z prób (docs/specs/6.1.md).
 *
 * Układ plików: model.ts (stałe, populacja, próby, miary), scene.ts (trzy warstwy w głąb), lesson.ts (stan,
 * kroki, animacje — ten plik), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane: populacja (2 000 czasów klatki i klasy sprzętu) i kolejki numerów sesji
 * dla REPS prób (po MAX_N sesji; próba n sesji = pierwsze n z kolejki). Średnie, mediany, percentyle,
 * odchylenia i podpisy liczone są z tych tablic.
 */
import { phase, mixBlocks } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { BlockItem, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { sum } from '../../stats/describe';
import {
  AXIS,
  BIG_N,
  CLASS_MS,
  MAX_N,
  MIDDLE,
  NEAR_MS,
  N_VALUES,
  PCT,
  POP_BIN,
  POP_N,
  REPS,
  RESULT_BIN,
  SAMPLE_N,
  SHARE_THRESHOLD,
  SLOW,
  STEP_ORDER,
  STREAM_POP,
  STREAM_SAMPLES,
  forkSeeds,
  queuesFromSeeds,
  DEFAULT_SEED_6_1,
  drawPopulation,
  measureOf,
  middleRange,
  resultsOf,
  sampleValues,
  shown,
  spreadOf,
  stepNo,
  type Measure,
  type StepId,
} from './model';
import { MEASURE_TEXT, layersScene, ms, popLayout, prob, przySesjach, resultsCount, sampleBlocks, sesji, zSesji, type LayersOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;
export type StepMeasure = Exclude<Measure, 'share'>;

export interface State {
  phase: Phase;
  pop: Float64Array;
  hw: Uint8Array;
  /** Ziarna REPS prób (potomkowie env.rng(STREAM_SAMPLES)); kolejki sesji liczy z nich idxOf. */
  seeds: Float64Array;
  /** Ile prób już wylosowano (pokazanych z tyłu sceny). */
  drawn: number;
  /** Liczebność próby (suwak w kroku 7, inaczej SAMPLE_N). */
  n: number;
  /** Liczona miara (przełącznik w kroku 8, inaczej średnia). */
  measure: StepMeasure;
}

export const PREDICT_RANGE = '6.1-p-zakres';
export const PREDICT_RATIO = '6.1-p-iloraz';
const THRESHOLD = SHARE_THRESHOLD.arena;

function setup(env: Env): State {
  const p = drawPopulation('arena', env.rng(STREAM_POP));
  const seeds = forkSeeds(env.rng(STREAM_SAMPLES), REPS);
  return { phase: 'pytanie', pop: p.values, hw: p.hw, seeds, drawn: 0, n: SAMPLE_N, measure: 'mean' };
}

// ───────────────────────────── wartości pochodne ─────────────────────────────

const idxCache = new WeakMap<Float64Array, Uint16Array>();

/** REPS kolejek po MAX_N numerów sesji (pamięć podręczna na tablicę ziaren). */
export function idxOf(s: Pick<State, 'seeds'>): Uint16Array {
  let q = idxCache.get(s.seeds);
  if (!q) {
    q = queuesFromSeeds(POP_N, MAX_N, s.seeds);
    idxCache.set(s.seeds, q);
  }
  return q;
}

const resCache = new WeakMap<Float64Array, Map<string, Float64Array>>();

/** Wyniki miary ze wszystkich REPS prób po n sesji (pamięć podręczna na tablicę kolejek). */
export function resultsFor(s: Pick<State, 'pop' | 'seeds'>, n: number, m: Measure): Float64Array {
  let byKey = resCache.get(s.seeds);
  if (!byKey) {
    byKey = new Map();
    resCache.set(s.seeds, byKey);
  }
  const key = `${n}|${m}`;
  let r = byKey.get(key);
  if (!r) {
    r = resultsOf(s.pop, idxOf(s), MAX_N, REPS, n, m, THRESHOLD);
    byKey.set(key, r);
  }
  return r;
}

export const truthOf = (s: Pick<State, 'pop'>, m: Measure = 'mean'): number => measureOf(s.pop, m, THRESHOLD);
export const sampleOf = (s: Pick<State, 'pop' | 'seeds'>, j: number, n: number = SAMPLE_N): Float64Array => sampleValues(s.pop, idxOf(s), MAX_N, j, n);
const numbersOf = (s: Pick<State, 'seeds'>, j: number, n: number): number[] => Array.from(idxOf(s).subarray(j * MAX_N, j * MAX_N + n));

/** Średnia z próby j pokazana z dwoma miejscami — z sumy (jedno miejsce) przez liczebność. */
export function sampleMeanShown(s: Pick<State, 'pop' | 'seeds'>, j: number, n: number = SAMPLE_N): { total: number; mean: number } {
  const total = shown(sum(sampleOf(s, j, n)), 1);
  return { total, mean: total / n };
}

/** Która próba stoi na środkowej osi. */
function currentSample(s: State): number {
  if (s.phase === 'odpowiedz') return 0;
  return s.drawn - 1;
}

const guessOf = (env: Env): [number, number] | null => {
  const v = env.answers[PREDICT_RANGE];
  return Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? [Math.min(v[0], v[1]), Math.max(v[0], v[1])] : null;
};

const after = (s: State, id: StepId): boolean => s.phase !== 'pytanie' && stepNo(s.phase) >= stepNo(id);

// ───────────────────────────── obraz ─────────────────────────────

function measureLabel(prefix: string, v: number): string {
  return `${prefix}: ${ms(v)}`;
}

function options(s: State, env: Env, override: Partial<LayersOptions> = {}): LayersOptions {
  const m = s.measure;
  const mt = MEASURE_TEXT[m];
  const j = currentSample(s);
  const n = s.n;
  const vals = j >= 0 ? sampleOf(s, j, n) : new Float64Array(0);
  const nums = j >= 0 ? numbersOf(s, j, n) : [];
  const res = resultsFor(s, n, m);
  const truthM = truthOf(s, m);
  const sm = j >= 0 ? (m === 'mean' ? sampleMeanShown(s, j, n).mean : measureOf(vals, m, THRESHOLD)) : 0;
  const near = after(s, 'odpowiedz') ? { lo: truthOf(s) - NEAR_MS, hi: truthOf(s) + NEAR_MS } : null;
  const sdPop = spreadOf(s.pop);
  const sdRes = spreadOf(res.subarray(0, s.drawn));
  return {
    kind: 'arena',
    domain: AXIS,
    popBin: POP_BIN,
    resultBin: RESULT_BIN,
    pop: s.pop,
    hw: s.hw,
    popTitle: `populacja: ${sesji(POP_N)} Areny`,
    inSample: new Set(nums),
    sample: j >= 0 ? sampleBlocks(vals, nums, AXIS, 'ms') : [],
    sampleTitle: `próba: ${sesji(n)}`,
    sampleMark: j >= 0 ? { value: sm, text: measureLabel(mt.name, sm) } : null,
    results: { values: res, count: s.drawn, title: s.drawn > 0 ? `${resultsCount(s.drawn, m)} z prób` : 'wyniki z prób: jeszcze brak' },
    truth: after(s, 'arena') ? { value: truthM, text: m === 'mean' ? `średnia całej Areny: ${ms(truthM)}` : `prawda: ${ms(truthM)}`, back: after(s, 'rozklad') } : null,
    guess: after(s, 'tysiac') && s.phase !== 'odpowiedz' ? guessOf(env) : null,
    brackets:
      s.phase === 'szerokosc'
        ? { pop: { center: truthOf(s), half: sdPop, text: `odchylenie sesji: ${ms(sdPop)}` }, res: { center: truthOf(s), half: sdRes, text: `odchylenie średnich: ${ms(sdRes)}` } }
        : null,
    resultMark: s.phase === 'odpowiedz' ? { value: sm, text: `pierwsza próba: ${ms(sm)}` } : null,
    band: near,
    caption: captionOf(s),
    ...override,
  };
}

function captionOf(s: State): string {
  switch (s.phase) {
    case 'pytanie':
    case 'arena':
      return `Z przodu ${sesji(POP_N)} Areny: każdy szary plasterek to jedna sesja nad swoim czasem klatki. Środek i tył sceny czekają na próby.`;
    case 'proba':
      return 'Niebieskie: sesje wylosowane do próby — świecą w populacji i stoją na środkowej osi. Pomarańczowa kreska: ich średnia; z tyłu — ta sama liczba jako klocek.';
    case 'trzy':
      return 'Na środku ostatnia próba. Z tyłu po jednym pomarańczowym klocku na próbę: każdy to średnia innych sesji.';
    case 'tysiac':
    case 'rozklad':
      return `Z tyłu ${resultsCount(s.drawn, 'mean')} z prób. Wszystkie trzy warstwy mają tę samą oś czasu klatki — porównaj szerokość tylnego histogramu z przednim.`;
    case 'szerokosc':
      return 'Klamry: odchylenie standardowe sesji (z przodu) i średnich z prób (z tyłu), obie wokół prawdziwej średniej.';
    case 'liczebnosc':
      return `Każda próba ma ${sesji(s.n)}. Tył sceny: ${resultsCount(s.drawn, 'mean')} takich prób.`;
    case 'miara':
      return `Z każdej próby liczymy: ${MEASURE_TEXT[s.measure].name}. Przerywane kreski: prawdziwa wartość tej miary w całej Arenie.`;
    case 'odpowiedz':
      return `Niebieska kreska z tyłu: wynik pierwszej próby, jeden klocek z rozkładu. Pas: średnie nie dalej niż ${ms(NEAR_MS, 1)} od prawdy.`;
  }
}

function view(s: State, env: Env): SceneSpec {
  return layersScene(options(s, env)).spec;
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 2: wylosowane sesje zapalają się w populacji i przelatują na środkową oś; potem kreska średniej i klocek z tyłu. */
function sampleFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const nums = numbersOf(next, 0, next.n);
  const vals = sampleOf(next, 0, next.n);
  const L = popLayout(next.pop, AXIS, POP_BIN);
  const to = sampleBlocks(vals, nums, AXIS, 'ms');
  const appear = phase(t, 0, 0.2);
  const from: BlockItem[] = to.map((b, k) => ({ ...b, pos: L.pos[nums[k]], size: L.size, opacity: appear }));
  const fly = phase(t, 0.2, 0.8);
  const mark = phase(t, 0.8, 1);
  const o = options(next, env, {
    sample: fly <= 0 ? from : mixBlocks(from, to, fly),
    sampleMark: mark > 0 ? { ...options(next, env).sampleMark!, opacity: mark } : null,
    results: { ...options(next, env).results, count: t >= 0.9 ? 1 : 0, title: t >= 0.9 ? options(next, env).results.title : 'wyniki z prób: jeszcze brak' },
    inSample: appear > 0.3 ? new Set(nums) : new Set(),
    caption: 'Sampler losuje sesje do próby.',
  });
  return layersScene(o).spec;
}

/** Krok 4: liczba prób rośnie — pierwsze SLOW powoli, potem porcjami. */
export function drawnAt(prevDrawn: number, t: number): number {
  const mid = 0.45;
  if (t <= mid) return Math.min(SLOW, prevDrawn + Math.floor(((SLOW - prevDrawn) * t) / mid));
  return Math.min(REPS, SLOW + Math.floor((REPS - SLOW) * ((t - mid) / (1 - mid)) ** 2));
}

function manyFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const drawn = Math.max(prev.drawn, drawnAt(prev.drawn, t));
  const s: State = { ...next, drawn };
  const o = options(s, env, { caption: `Próba ${fmtInt(drawn)} z ${fmtInt(REPS)}: losuj, policz średnią, odłóż klocek.` });
  return layersScene(o).spec;
}

// ───────────────────────────── wzory ─────────────────────────────

const meanFormula = (label: string, total: number, n: number, tagTotal: string, totalLabel: string, nLabel: string): LiveFormula => ({
  result: { label, value: total / n, text: fmtFixed(total / n, 2), tag: tagTotal },
  expr: [{ label: totalLabel, value: total, text: fmtFixed(total, 1), tag: tagTotal }, '/', { label: nLabel, value: n, text: fmtInt(n) }],
});

const rootFormula = (n: number): LiveFormula => ({
  result: { label: 'pierwiastek z liczebności próby', value: Math.sqrt(n), text: fmtNum(Math.sqrt(n), 2) },
  expr: ['pierwiastek z (', { label: 'liczebność próby', value: n, text: fmtInt(n) }, ')'],
});

function ratioFormula(s: State, n: number): LiveFormula {
  const a = shown(spreadOf(s.pop), 2);
  const b = shown(spreadOf(resultsFor(s, n, 'mean')), 2);
  return {
    result: { label: 'ile razy węższy rozrzut średnich', value: a / b, text: fmtFixed(a / b, 1) },
    expr: [{ label: 'odchylenie sesji (ms)', value: a, text: fmtFixed(a, 2), tag: 'odch-pop' }, '/', { label: `odchylenie średnich z prób po ${fmtInt(n)} (ms)`, value: b, text: fmtFixed(b, 2), tag: 'odch-wyn' }],
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

const predictRange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RANGE,
  title: 'gdzie zmieszczą się średnie',
  prompt: `Za chwilę sampler zrobi ${prob(REPS)} po ${sesji(SAMPLE_N)} i z każdej policzy średnią.\n\n**Zaznacz na osi zakres, w którym zmieści się ${fmtInt(MIDDLE)}% z ${fmtInt(REPS)} średnich.** Zakres ma być trafny i możliwie wąski.`,
  input: { type: 'range', min: AXIS[0], max: AXIS[1], step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'Gdzie stoją trzy pomarańczowe klocki z tyłu sceny — przy środku populacji czy na jej brzegach?',
    `Każda średnia to ${sesji(SAMPLE_N)} naraz. Wolne i szybkie sesje w jednej próbie częściowo się równoważą, więc średnie leżą bliżej siebie niż pojedyncze sesje.`,
    'Środek zakresu postaw przy przerywanej kresce prawdy. Szerokość: dużo węższa niż zakres sesji z przodu — kilka razy, a nie o kilka procent.',
  ],
  explanation: `Średnie z prób skupiają się wokół prawdziwej średniej i są dużo węższe niż populacja. Zakres szeroki jak sesje to najczęstsza pomyłka: myli rozrzut pojedynczych sesji z rozrzutem średnich.`,
  reveal(answer, state) {
    const s = state as State;
    const res = resultsFor(s, SAMPLE_N, 'mean');
    const r = middleRange(res);
    const pr = middleRange(s.pop);
    const [lo, hi] = Array.isArray(answer) ? [Math.min(answer[0], answer[1]), Math.max(answer[0], answer[1])] : [Number(answer), Number(answer)];
    let inside = 0;
    for (const v of res) if (v >= lo && v <= hi) inside++;
    const share = inside / res.length;
    const width = hi - lo;
    const tw = r.hi - r.lo;
    const pw = pr.hi - pr.lo;
    const verdict = share >= 0.9 && width <= 1.5 * tw ? 'trafione' : width >= 0.6 * pw || share < 0.5 ? 'daleko' : 'blisko';
    const notes: string[] = [];
    if (width >= 0.6 * pw) notes.push('Zakres jest szeroki jak sesje z przodu — to rozrzut pojedynczych sesji, a nie średnich.');
    else if (width > 1.5 * tw) notes.push(`Zakres obejmuje średnie, ale jest ${krotnie(width / tw)} szerszy, niż trzeba.`);
    else if (share < 0.9) notes.push('Zakres jest za wąski albo przesunięty: część średnich wypada poza niego.');
    return {
      truthText: `${fmtInt(MIDDLE)}% średnich: od ${ms(r.lo)} do ${ms(r.hi)}`,
      verdict,
      comment: `W Twoim zakresie (od ${ms(lo, 1)} do ${ms(hi, 1)}) leży ${fmtPct(share)} z ${fmtInt(res.length)} średnich. Dla porównania ${fmtInt(MIDDLE)}% sesji z populacji zajmuje od ${ms(pr.lo, 1)} do ${ms(pr.hi, 1)}. ${notes.join(' ')}`.trim(),
    };
  },
  samples: { correct: [18.5, 21.5], wrong: [13, 28] },
};

const ratioOf = (s: State, n0: number, n1: number): number => spreadOf(resultsFor(s, n0, 'mean')) / spreadOf(resultsFor(s, n1, 'mean'));

const predictRatio: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RATIO,
  title: 'ile razy węższy',
  prompt: `Przy próbach po ${sesji(SAMPLE_N)} histogram średnich ma pewną szerokość.\n\n**Przy próbach po ${sesji(BIG_N)} histogram będzie ile razy węższy?**`,
  input: { type: 'number', min: 0.5, max: 10, step: 0.1, format: (v) => krotnie(v) },
  hints: [
    'Przypomnij sobie lejek z lekcji 2.1: jak szybko malał rozrzut częstości, gdy przybywało wejść?',
    `${fmtInt(BIG_N)} to ${krotnie(BIG_N / SAMPLE_N)} więcej niż ${fmtInt(SAMPLE_N)}. Rozrzut średnich nie maleje tak szybko, jak przybywa danych.`,
    `Szerokość maleje jak 1 / pierwiastek z liczebności. Pierwiastek z ${fmtInt(SAMPLE_N)} to ${fmtNum(Math.sqrt(SAMPLE_N))}, pierwiastek z ${fmtInt(BIG_N)} to ${fmtNum(Math.sqrt(BIG_N))}; ${fmtNum(Math.sqrt(BIG_N))} / ${fmtNum(Math.sqrt(SAMPLE_N))} = ${fmtNum(Math.sqrt(BIG_N / SAMPLE_N))}.`,
  ],
  explanation: `${krotnie(BIG_N / SAMPLE_N)} więcej sesji daje histogram około ${krotnie(Math.sqrt(BIG_N / SAMPLE_N))} węższy: pierwiastek z ${fmtInt(BIG_N / SAMPLE_N)}. Ta sama reguła co lejek z lekcji 2.1.`,
  reveal(answer, state) {
    const s = state as State;
    const r = ratioOf(s, SAMPLE_N, BIG_N);
    const v = Number(answer);
    const root = Math.sqrt(BIG_N / SAMPLE_N);
    const lin = BIG_N / SAMPLE_N;
    const verdict = Math.abs(v - root) <= 0.25 ? 'trafione' : Math.abs(v - lin) <= 0.25 || Math.abs(v - root) > 0.75 ? 'daleko' : 'blisko';
    const a = spreadOf(resultsFor(s, SAMPLE_N, 'mean'));
    const b = spreadOf(resultsFor(s, BIG_N, 'mean'));
    const linear = Math.abs(v - lin) <= 0.25 ? ` ${krotnie(lin)} to myślenie „liniowe”: tyle razy więcej sesji, tyle razy węższy. Średnia uspokaja się wolniej — jak pierwiastek.` : '';
    return {
      truthText: `około ${krotnie(root)} (w tym losowaniu ${krotnie(r, 2)})`,
      verdict,
      comment: `Odchylenie średnich: przy ${przySesjach(SAMPLE_N)} ${ms(a)}, przy ${przySesjach(BIG_N)} ${ms(b)}. Pierwiastek z ${fmtInt(lin)} to ${fmtNum(root)}.${linear}`,
    };
  },
  samples: { correct: 2, wrong: 4 },
};

// ───────────────────────────── kroki ─────────────────────────────

const krok = (id: StepId): string => fmtInt(stepNo(id));
const nParam = (env: Env): number => {
  const v = env.params.n;
  return typeof v === 'number' && N_VALUES.includes(v) ? v : SAMPLE_N;
};
const measureParam = (env: Env): StepMeasure => {
  const v = env.params.measure;
  return v === 'mean' || v === 'median' || v === 'p90' ? v : 'median';
};

const CLASS_TEXT = (): string => `mocny sprzęt ok. ${fmtNum(CLASS_MS[2])} ms, średni ok. ${fmtNum(CLASS_MS[1])} ms, słaby ok. ${fmtNum(CLASS_MS[0])} ms`;

const steps: Array<Step<State>> = [
  {
    id: 'arena',
    title: 'Cała Arena',
    what: (s) =>
      `Z przodu sceny stoi cała populacja (population, lekcja 5.1): ${sesji(POP_N)} Areny z jednego tygodnia. Każdy szary plasterek to jedna sesja, ustawiona nad swoim czasem klatki (koszyki po ${fmtNum(POP_BIN)} ms). Przerywana kreska to średnia całej Areny: ${ms(truthOf(s))}.`,
    why: () =>
      `To liczba, którą chcemy poznać. Kształt populacji jest nierówny, bo to trzy grupy sprzętu nałożone na siebie (${CLASS_TEXT()}) — najedź na klocek, żeby zobaczyć sprzęt sesji. Całą populację widzi tylko generator. Analityk ma pełny zapis tylko z próby, więc w następnym kroku losujemy próbę i sprawdzamy, jak blisko tej kreski trafi.`,
    formulas: (s) => {
      const total = shown(sum(s.pop), 1);
      return [meanFormula('średnia całej Areny (ms)', total, POP_N, 'populacja', 'suma czasów wszystkich sesji (ms)', 'liczba sesji')];
    },
    apply: (s) => ({ ...s, phase: 'arena' }),
  },
  {
    id: 'proba',
    title: 'Jedna próba',
    what: (s) => {
      const m = sampleMeanShown(s, 0);
      return `Sampler losuje ${sesji(SAMPLE_N)} spośród ${fmtInt(POP_N)}: bez zwracania, każda sesja z tą samą szansą (lekcja 5.3). Wylosowane klocki świecą na niebiesko w populacji i lądują na środkowej osi. Pomarańczowa kreska to ich średnia: ${ms(m.mean)}. Ta sama liczba odkłada się z tyłu sceny jako pierwszy pomarańczowy klocek.`;
    },
    why: (s) => {
      const m = sampleMeanShown(s, 0).mean;
      const d = shown(m, 2) - shown(truthOf(s), 2);
      const miss = Math.abs(d) < 0.005 ? 'W tym losowaniu trafia w prawdę co do setnej milisekundy, ale to szczęście.' : `W tym losowaniu chybia o ${ms(Math.abs(d))} (${d > 0 ? 'w górę' : 'w dół'}).`;
      return `Tyle widzi analityk: jedną próbę i jedną liczbę. Ta średnia to [[oszacowanie]] (estimate) średniej całej Areny. ${miss} W pracy prawdy nie znamy, więc nie wiemy nawet, o ile chybiamy. Następny krok pokazuje, co by było, gdyby sampler wylosował inne sesje.`;
    },
    formulas: (s) => {
      const m = sampleMeanShown(s, 0);
      return [meanFormula('średnia z próby (ms)', m.total, SAMPLE_N, 'proba', `suma czasów ${fmtInt(SAMPLE_N)} sesji z próby (ms)`, 'liczba sesji w próbie')];
    },
    apply: (s) => ({ ...s, phase: 'proba', drawn: 1 }),
    animate: { duration: 4, frame: sampleFrame, lead: `Sampler losuje ${sesji(SAMPLE_N)} spośród ${fmtInt(POP_N)}.` },
  },
  {
    id: 'trzy',
    title: 'Druga i trzecia próba',
    what: (s) => {
      const means = [0, 1, 2].map((j) => ms(sampleMeanShown(s, j).mean));
      return `Losujemy jeszcze ${prob(2)} po ${sesji(SAMPLE_N)}, każdą od nowa z całej Areny. Średnie trzech prób: ${fmtList(means)}. Na środkowej osi stoi trzecia próba, z tyłu — ${resultsCount(3, 'mean')} jako pomarańczowe klocki.`;
    },
    why: (s) => {
      const t = shown(truthOf(s), 2);
      const far = Math.max(...[0, 1, 2].map((j) => Math.abs(shown(sampleMeanShown(s, j).mean, 2) - t)));
      return `Ta sama Arena, ten sam sampler, a wynik za każdym razem inny. Różnica między wynikiem z próby a prawdą, która bierze się tylko z tego, jakie sesje trafiły do próby, to *błąd losowy* (random error, lekcja 5.2). Tu najdalsza z trzech średnich leży ${ms(far)} od prawdy. Z trzech liczb nie da się jeszcze powiedzieć, jak daleko chybiamy zwykle — potrzeba ich dużo więcej.`;
    },
    formulas: (s) => {
      const ms3 = [0, 1, 2].map((j) => shown(sampleMeanShown(s, j).mean, 2));
      const hi = Math.max(...ms3);
      const lo = Math.min(...ms3);
      const m = sampleMeanShown(s, 2);
      return [
        meanFormula('średnia z trzeciej próby (ms)', m.total, SAMPLE_N, 'proba', `suma czasów ${fmtInt(SAMPLE_N)} sesji z trzeciej próby (ms)`, 'liczba sesji w próbie'),
        {
          result: { label: 'rozstęp trzech średnich (ms)', value: hi - lo, text: fmtFixed(hi - lo, 2), tag: 'wyniki' },
          expr: [{ label: 'największa średnia', value: hi, text: fmtFixed(hi, 2), tag: 'wyniki' }, '−', { label: 'najmniejsza średnia', value: lo, text: fmtFixed(lo, 2), tag: 'wyniki' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'trzy', drawn: 3 }),
  },
  {
    id: 'tysiac',
    title: `${fmtInt(REPS)} prób`,
    what: (s, env) => {
      const res = resultsFor(s, SAMPLE_N, 'mean');
      const r = middleRange(res);
      const pr = middleRange(s.pop);
      const unit = layersScene(options(s, env)).unit;
      return `Powtarzamy losowanie, aż z tyłu stoi ${resultsCount(REPS, 'mean')}. Pierwsze ${fmtInt(SLOW)} prób szło powoli, reszta porcjami; jeden klocek oznacza teraz ${fmtCount(unit, 'wynik', 'wyniki', 'wyników')} (podpis nad tylnym histogramem). Środkowe ${fmtInt(MIDDLE)}% średnich leży od ${ms(r.lo)} do ${ms(r.hi)}. Środkowe ${fmtInt(MIDDLE)}% sesji z przodu: od ${ms(pr.lo, 1)} do ${ms(pr.hi, 1)}.`;
    },
    why: (s) => {
      const r = middleRange(resultsFor(s, SAMPLE_N, 'mean'));
      const pr = middleRange(s.pop);
      return `Tak wygląda to, co potrafi sam przypadek losowania: ta sama Arena i ten sam sampler dają średnią gdzieś w tym zakresie. Zakres średnich jest ${krotnie((pr.hi - pr.lo) / (r.hi - r.lo))} węższy niż zakres sesji. W dwóch następnych krokach sprawdzimy, gdzie leży jego środek i od czego zależy szerokość.`;
    },
    formulas: (s) => {
      const r = middleRange(resultsFor(s, SAMPLE_N, 'mean'));
      const hi = shown(r.hi, 2);
      const lo = shown(r.lo, 2);
      return [
        {
          result: { label: `szerokość środkowych ${fmtInt(MIDDLE)}% średnich (ms)`, value: hi - lo, text: fmtFixed(hi - lo, 2), tag: 'wyniki' },
          expr: [{ label: `${fmtNum((100 + MIDDLE) / 2, 1)}. percentyl średnich`, value: hi, text: fmtFixed(hi, 2), tag: 'wyniki' }, '−', { label: `${fmtNum((100 - MIDDLE) / 2, 1)}. percentyl średnich`, value: lo, text: fmtFixed(lo, 2), tag: 'wyniki' }],
        },
      ];
    },
    predict: predictRange,
    apply: (s) => ({ ...s, phase: 'tysiac', drawn: REPS }),
    animate: { duration: 8, frame: manyFrame, lead: `Maszyna powtarza to samo: wylosuj ${sesji(SAMPLE_N)}, policz średnią, odłóż klocek. Najpierw powoli, potem porcjami.` },
  },
  {
    id: 'rozklad',
    title: 'Rozkład z prób',
    what: (s) => {
      const res = resultsFor(s, SAMPLE_N, 'mean');
      return `Histogram z tyłu ma nazwę: [[rozkład z prób]] (sampling distribution) — rozkład liczby policzonej z próby przy powtarzaniu losowania. Tu tą liczbą jest średnia z ${zSesji(SAMPLE_N)}. Przerywana kreska prawdy sięga teraz także na tył sceny. Średnia z ${fmtInt(REPS)} średnich wynosi ${ms(shown(sum(res), 2) / REPS)}, prawdziwa średnia Areny — ${ms(truthOf(s))}.`;
    },
    why: () =>
      `Środek rozkładu z prób trafia w prawdę: średnia z próby nie jest przesunięta w żadną stronę, czyli nie ma [[obciążenie|obciążenia]] (bias, lekcja 5.2). Pojedyncza próba chybia, ale chybienia w górę i w dół się równoważą. Kształt to jeden symetryczny dzwon, choć populacja jest nierówna — dlaczego tak wychodzi, wyjaśni lekcja 6.3. Została trzecia cecha rozkładu: szerokość.`,
    formulas: (s) => {
      const res = resultsFor(s, SAMPLE_N, 'mean');
      const total = shown(sum(res), 2);
      const mm = shown(total / REPS, 2);
      const t = shown(truthOf(s), 2);
      return [
        { result: { label: 'średnia z wyników (ms)', value: total / REPS, text: fmtFixed(total / REPS, 2), tag: 'wyniki' }, expr: [{ label: `suma ${fmtInt(REPS)} średnich (ms)`, value: total, text: fmtFixed(total, 2), tag: 'wyniki' }, '/', { label: 'liczba prób', value: REPS, text: fmtInt(REPS) }] },
        {
          result: { label: 'przesunięcie środka (ms)', value: mm - t, text: fmtFixed(mm - t, 2) },
          expr: [{ label: 'średnia z wyników', value: mm, text: fmtFixed(mm, 2), tag: 'wyniki' }, '−', { label: 'średnia całej Areny', value: t, text: fmtFixed(t, 2), tag: 'prawda' }],
          note: 'Przesunięcie rzędu setnych milisekundy to los tysiąca prób. Przy większej liczbie prób zbliża się do zera.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'rozklad' }),
  },
  {
    id: 'szerokosc',
    title: 'Szerokość',
    what: (s) => {
      const a = shown(spreadOf(s.pop), 2);
      const b = shown(spreadOf(resultsFor(s, SAMPLE_N, 'mean')), 2);
      return `Klamry pokazują [[odchylenie standardowe]] (standard deviation): z przodu — sesji w populacji (${ms(a)}), z tyłu — średnich z prób (${ms(b)}). Dzielimy jedno przez drugie: ${fmtFixed(a / b, 1)}. Obok pierwiastek z liczebności próby: pierwiastek z ${fmtInt(SAMPLE_N)} to ${fmtNum(Math.sqrt(SAMPLE_N))}.`;
    },
    why: () => {
      const root = Math.sqrt(SAMPLE_N);
      // iloraz z REPS prób: środek √n / poprawka bez zwracania, względny rozrzut odchylenia ≈ 1 / pierwiastek z (2 × REPS)
      const center = root / Math.sqrt(1 - SAMPLE_N / POP_N);
      const wob = 2 / Math.sqrt(2 * REPS);
      return `Średnie z prób rozrzucają się około ${krotnie(root)} mniej niż pojedyncze sesje. Iloraz z losowania waha się wokół ${fmtNum(root)}, bo ${fmtInt(REPS)} prób to też tylko próba: przy różnych ziarnach zwykle wypada między ${fmtNum(center * (1 - wob), 1)} a ${fmtNum(center * (1 + wob), 1)}. W średniej wolne i szybkie sesje częściowo się znoszą, więc średnia skacze mniej niż sesja. Tę szerokość nazwiemy i nauczymy się liczyć z jednej próby w lekcji 6.2. Następny krok sprawdza, co się dzieje przy innej liczebności próby.`;
    },
    formulas: (s) => [ratioFormula(s, SAMPLE_N), rootFormula(SAMPLE_N)],
    apply: (s) => ({ ...s, phase: 'szerokosc' }),
  },
  {
    id: 'liczebnosc',
    title: 'Większa i mniejsza próba',
    what: (s) => {
      const b = spreadOf(resultsFor(s, s.n, 'mean'));
      return `Suwakiem pod kartą zmieniasz liczebność próby (${fmtList(N_VALUES.map((v) => fmtInt(v)), 'albo')}). Teraz każda próba ma ${sesji(s.n)}, a z tyłu stoi ${resultsCount(REPS, 'mean')} takich prób. Odchylenie średnich wynosi ${ms(b)}.`;
    },
    why: (s) => {
      const r = ratioOf(s, SAMPLE_N, s.n);
      const cmp =
        s.n === SAMPLE_N
          ? `Przesuń suwak: przy ${przySesjach(BIG_N)} histogram robi się ${krotnie(ratioOf(s, SAMPLE_N, BIG_N))} węższy niż przy ${przySesjach(SAMPLE_N)}.`
          : `Przy ${przySesjach(s.n)} histogram jest ${r >= 1 ? `${krotnie(r)} węższy` : `${krotnie(1 / r)} szerszy`} niż przy ${przySesjach(SAMPLE_N)}; rachunek z pierwiastków daje ${krotnie(Math.sqrt(s.n / SAMPLE_N) >= 1 ? Math.sqrt(s.n / SAMPLE_N) : Math.sqrt(SAMPLE_N / s.n))}.`;
      return `To ta sama reguła co lejek z lekcji 2.1: szerokość maleje jak 1 / pierwiastek z liczebności, więc ${krotnie(BIG_N / SAMPLE_N)} więcej sesji daje histogram ${krotnie(Math.sqrt(BIG_N / SAMPLE_N))} węższy, a nie ${krotnie(BIG_N / SAMPLE_N)}. ${cmp}`;
    },
    formulas: (s) => {
      const fpc = Math.sqrt(1 - s.n / POP_N);
      return [
        { ...ratioFormula(s, s.n), note: `Losowanie bez zwracania (lekcja 5.3) dodatkowo zwęża rozkład: poprawka = pierwiastek z (1 − ${fmtInt(s.n)} / ${fmtInt(POP_N)}) = ${fmtFixed(fpc, 3)}. Przy dużej próbie iloraz wychodzi więc zwykle trochę ponad pierwiastek.` },
        rootFormula(s.n),
      ];
    },
    predict: predictRatio,
    controls: ['n'],
    apply: (s, env) => ({ ...s, phase: 'liczebnosc', n: nParam(env) }),
  },
  {
    id: 'miara',
    title: 'Inna liczba z próby',
    what: (s) => {
      const mt = MEASURE_TEXT[s.measure];
      const sdM = spreadOf(resultsFor(s, SAMPLE_N, s.measure));
      return `Przełącznikiem pod kartą wybierasz, co liczymy z każdej próby ${sesji(SAMPLE_N)}: średnią, [[mediana|medianę]] albo [[percentyl|${fmtInt(PCT)}. percentyl]]. Teraz: ${mt.name}. Przerywane kreski pokazują prawdziwą wartość tej miary w całej Arenie: ${ms(truthOf(s, s.measure))}. Odchylenie wyników z prób: ${ms(sdM)}.`;
    },
    why: (s) => {
      const sdMean = spreadOf(resultsFor(s, SAMPLE_N, 'mean'));
      const res = resultsFor(s, SAMPLE_N, s.measure);
      const sdM = spreadOf(res);
      const center = sum(res) / REPS;
      const t = truthOf(s, s.measure);
      let first: string;
      if (s.measure === 'mean') first = `To ten sam rozkład co w krokach ${krok('rozklad')}–${krok('szerokosc')}. Przełącz na medianę albo ${fmtInt(PCT)}. percentyl.`;
      else {
        const wide = sdM >= sdMean ? `${krotnie(sdM / sdMean)} szerszy niż rozkład średnich (${ms(sdM)} wobec ${ms(sdMean)})` : `${krotnie(sdMean / sdM)} węższy niż rozkład średnich`;
        const off = shown(center, 2) - shown(t, 2);
        const where = Math.abs(off) < 0.1 ? 'a jego środek leży przy prawdziwej wartości' : `a jego środek leży ${ms(Math.abs(off))} ${off < 0 ? 'pod' : 'nad'} prawdziwą wartością (${ms(center)} wobec ${ms(t)}): z ${sesji(SAMPLE_N)} ta miara wychodzi średnio trochę ${off < 0 ? 'za nisko' : 'za wysoko'}`;
        first = `Rozkład wyników jest ${wide}, ${where}.`;
      }
      return `${first} Każda liczba policzona z próby ma swój rozkład z prób. Ten sam przepis — losuj, policz, odłóż klocek — posłuży w lekcji 6.8 do bootstrapu, gdy zamiast populacji będziemy mieć tylko jedną próbę.`;
    },
    formulas: (s) => {
      const res = resultsFor(s, SAMPLE_N, s.measure);
      const total = shown(sum(res), 2);
      const c = shown(total / REPS, 2);
      const t = shown(truthOf(s, s.measure), 2);
      const a = shown(spreadOf(res), 2);
      const b = shown(spreadOf(resultsFor(s, SAMPLE_N, 'mean')), 2);
      const name = MEASURE_TEXT[s.measure].name;
      return [
        {
          result: { label: 'przesunięcie środka (ms)', value: c - t, text: fmtFixed(c - t, 2) },
          expr: [{ label: `średnia z ${fmtInt(REPS)} wyników (${name})`, value: c, text: fmtFixed(c, 2), tag: 'wyniki' }, '−', { label: `prawdziwa wartość w Arenie (${name})`, value: t, text: fmtFixed(t, 2), tag: 'prawda' }],
        },
        {
          result: { label: 'szerokość względem średniej', value: a / b, text: fmtNum(a / b, 2) },
          expr: [{ label: `odchylenie wyników (${name}, ms)`, value: a, text: fmtFixed(a, 2), tag: 'wyniki' }, '/', { label: 'odchylenie średnich (ms)', value: b, text: fmtFixed(b, 2) }],
        },
      ];
    },
    controls: ['measure'],
    apply: (s, env) => ({ ...s, phase: 'miara', n: SAMPLE_N, measure: measureParam(env) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const m = sampleMeanShown(s, 0).mean;
      const sd = spreadOf(resultsFor(s, SAMPLE_N, 'mean'));
      return `Wracamy do pytania. ${ms(m)} z pierwszej próby to jeden klocek z tylnego histogramu — zaznacza go niebieska kreska. Inna próba ${sesji(SAMPLE_N)} dałaby zwykle wynik w odległości ok. ${ms(sd, 1)} od prawdy (tyle wynosi odchylenie średnich), a ${fmtPct(nearShare(s))} średnich leży nie dalej niż ${ms(NEAR_MS, 1)} od niej — to pas na tylnym histogramie.`;
    },
    why: (s) => {
      const sd = spreadOf(resultsFor(s, SAMPLE_N, 'mean'));
      return `Jedna liczba z próby jest warta tyle, ile szerokość jej rozkładu z prób: „${ms(sampleMeanShown(s, 0).mean)}” trzeba czytać razem z „tak liczona średnia z ${sesji(SAMPLE_N)} chybia prawdy zwykle o ok. ${ms(sd, 1)}”. O ile chybiła ta jedna, nie wiemy. W pracy widzimy tylko jeden klocek, a całego histogramu nie zbudujemy, bo próbę mamy jedną. Lekcja 6.2 pokaże, jak policzyć szerokość z jednej próby wzorem, a lekcja 6.8 — symulacją.`;
    },
    formulas: (s) => {
      const m = shown(sampleMeanShown(s, 0).mean, 2);
      const t = shown(truthOf(s), 2);
      const k = nearCount(s);
      return [
        {
          result: { label: 'odległość pierwszej próby od prawdy (ms)', value: m - t, text: fmtFixed(m - t, 2), tag: 'pierwsza' },
          expr: [{ label: 'średnia z pierwszej próby', value: m, text: fmtFixed(m, 2), tag: 'pierwsza' }, '−', { label: 'średnia całej Areny', value: t, text: fmtFixed(t, 2), tag: 'prawda' }],
        },
        {
          result: { label: `odsetek średnich w pasie ±${fmtNum(NEAR_MS, 1)} ms`, value: k / REPS, text: fmtPct(k / REPS), tag: 'pas' },
          expr: [{ label: 'średnie w pasie', value: k, text: fmtInt(k), tag: 'pas' }, '/', { label: 'wszystkie średnie', value: REPS, text: fmtInt(REPS), tag: 'wyniki' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', n: SAMPLE_N, measure: 'mean' }),
  },
];

function nearCount(s: State): number {
  const t = truthOf(s);
  let k = 0;
  for (const v of resultsFor(s, SAMPLE_N, 'mean')) if (Math.abs(v - t) <= NEAR_MS) k++;
  return k;
}
const nearShare = (s: State): number => nearCount(s) / REPS;

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.1: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

export { DEFAULT_SEED_6_1 } from './model';

const lesson: Lesson<State> = {
  id: '6.1',
  title: 'Gdyby sampler wylosował inne sesje?',
  part: 6,
  level: 'rdzeń',
  requires: ['5.3'],
  defaultSeed: DEFAULT_SEED_6_1,
  question: (s) => {
    const m = ms(sampleMeanShown(s, 0).mean);
    return `W tygodniu Arenę odwiedziło **${sesji(POP_N)}**. Pełny zapis czasu klatki mamy tylko z ${fmtInt(SAMPLE_N)} losowych sesji; ich średnia wyszła **${m}**. Gdyby sampler wylosował inne ${sesji(SAMPLE_N)} — jak daleko od ${m} mogłaby wypaść średnia? Ile jest warta jedna taka liczba?`;
  },
  params: [
    { id: 'n', label: 'Liczebność próby', kind: 'slider', default: SAMPLE_N, values: [...N_VALUES], format: (v) => sesji(v), help: 'Ile sesji losuje sampler do każdej próby.' },
    {
      id: 'measure',
      label: 'Co liczymy z próby',
      kind: 'choice',
      default: 'median',
      options: (['mean', 'median', 'p90'] as const).map((m) => ({ value: m, label: MEASURE_TEXT[m].name })),
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export const _test = { drawnAt };
