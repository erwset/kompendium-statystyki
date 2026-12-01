/**
 * LEKCJA 5.3 „Prosta próba losowa” — ze zwracaniem i bez, błąd standardowy średniej, poprawka na skończoną
 * populację (specyfikacja: docs/specs/5.3.md).
 *
 * Układ plików: model.ts (stałe, generator populacji, losowania, rachunki), scene.ts (obraz), ten plik (stan,
 * osiem kroków, animacje), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe wyniki losowań: czasy zadań populacji, numery sesji z próby ze zwracaniem i z tasowania,
 * średnie z 1 000 prób każdym sposobem (i z suwaka w kroku 7). Wszystkie liczby w tekstach i wzorach
 * są liczone z tych tablic albo ze stałych z model.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { ease } from '../../engine/anim';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean, sum } from '../../stats/describe';
import {
  FRACTION_MATTERS,
  GAP_TINY,
  MIDDLE_SHARE,
  GUESS_HIT,
  GUESS_NEAR,
  N_SLIDER,
  OTHER_POP,
  POP_N,
  REPS,
  SAMPLE_N,
  STEP_ORDER,
  binOf,
  STREAM_MANY_WITH,
  STREAM_MANY_WITHOUT,
  STREAM_POP,
  STREAM_SRS,
  STREAM_WITH,
  TRUE_MEAN,
  TRUE_SD,
  distinctCount,
  distinctDistribution,
  drawByShuffle,
  drawWithReplacement,
  drawWorkshop,
  expectedDistinct,
  fpc,
  fraction,
  hitCounts,
  middleOf,
  missChance,
  sampleMeans,
  seMean,
  shown,
  spread,
  type StepId,
} from './model';
import { copyBlocks, gridBlocks, histPeak, minF, prob, sesji, srednich, stage, type CopyItem, type StageOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Czas wykonania zadania w każdej z 400 sesji (min). */
  time: Float64Array;
  /** Krok 2: numery sesji w kolejności losowania ze zwracaniem. */
  withIdx: Uint16Array;
  /** Krok 3: pierwsze 100 numerów z przetasowanej listy. */
  srsIdx: Uint16Array;
  /** Średnie z REPS prób po SAMPLE_N: ze zwracaniem i bez. */
  meansWith: Float64Array;
  meansWithout: Float64Array;
  /** Krok 7: liczebność z suwaka i średnie dla niej. Poza krokiem 7 — null. */
  slider: { n: number; up: Float64Array; down: Float64Array } | null;
}

export const PREDICT_REPEATS = '5.3-p-powtorki';

function setup(env: Env): State {
  const { time } = drawWorkshop(POP_N, env.rng(STREAM_POP));
  return {
    phase: 'pytanie',
    time,
    withIdx: drawWithReplacement(POP_N, SAMPLE_N, env.rng(STREAM_WITH)),
    srsIdx: drawByShuffle(POP_N, SAMPLE_N, env.rng(STREAM_SRS)),
    meansWith: sampleMeans(time, SAMPLE_N, REPS, true, env.rng(STREAM_MANY_WITH)),
    meansWithout: sampleMeans(time, SAMPLE_N, REPS, false, env.rng(STREAM_MANY_WITHOUT)),
    slider: null,
  };
}

/** Liczebność próby z suwaka (poza krokiem 7 silnik podaje wartość domyślną). */
function sliderN(env: Env): number {
  const v = env.params.n;
  return typeof v === 'number' && v >= N_SLIDER.min && v <= N_SLIDER.max ? Math.round(v) : SAMPLE_N;
}

const maxOf = (xs: ArrayLike<number>): number => {
  let m = -Infinity;
  for (let i = 0; i < xs.length; i++) m = Math.max(m, xs[i]);
  return m;
};

/** Wartości czasów sesji z próby. */
const valuesOf = (s: State, idx: ArrayLike<number>): number[] => Array.from(idx, (i) => s.time[i]);

/** Liczby z kroku 2: różne sesje i powtórki. */
function withStats(s: State): { distinct: number; repeats: number } {
  const distinct = distinctCount(s.withIdx);
  return { distinct, repeats: SAMPLE_N - distinct };
}

/** Kopie w pasku dla próby (powtórka = sesja była już wcześniej w tej próbie). */
function copiesOf(idx: ArrayLike<number>, count = idx.length, flying = -1, p = 1): CopyItem[] {
  const seen = new Set<number>();
  const out: CopyItem[] = [];
  for (let k = 0; k < count; k++) {
    const i = idx[k];
    out.push({ k, i, repeat: seen.has(i), ...(k === flying ? { p } : {}) });
    seen.add(i);
  }
  return out;
}

/** Średnie bieżącej fazy (krok 7 — z suwaka). */
function meansOf(s: State): { up: Float64Array; down: Float64Array; n: number } {
  return s.slider ? { up: s.slider.up, down: s.slider.down, n: s.slider.n } : { up: s.meansWith, down: s.meansWithout, n: SAMPLE_N };
}

const readOf = (xs: ArrayLike<number>): string => `rozrzut: ${minF(spread(xs).sd, 3)}`;

// ───────────────────────────── obraz ─────────────────────────────

const POP_TITLE = `Warsztat: ${sesji(POP_N)} z ukończonym zadaniem`;
const BAR_TITLE = `próba: ${fmtInt(SAMPLE_N)} miejsc`;
const popMeanText = (s: State): string => `średnia populacji: ${minF(mean(s.time), 1)}`;

function base(s: State): StageOptions {
  return {
    time: s.time,
    maxTime: maxOf(s.time),
    hits: null,
    glowRepeats: false,
    copies: [],
    hand: null,
    counter: 'pusta',
    up: null,
    down: null,
    peak: 1,
    mark: null,
    popMean: null,
    title: POP_TITLE,
    barTitle: BAR_TITLE,
    caption: '',
  };
}

const distinctLabel = (d: number): string => `różne sesje: ${fmtInt(d)}`;

function srsOptions(s: State): StageOptions {
  return {
    ...base(s),
    hits: hitCounts(s.srsIdx, POP_N),
    copies: copiesOf(s.srsIdx),
    counter: distinctLabel(distinctCount(s.srsIdx)),
    popMean: popMeanText(s),
  };
}

function manyOptions(s: State): StageOptions {
  const m = meansOf(s);
  return {
    ...srsOptions(s),
    up: { values: m.up, count: m.up.length, read: readOf(m.up) },
    down: { values: m.down, count: m.down.length, read: readOf(m.down) },
    peak: histPeak(m.up, m.down),
  };
}

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return stage({ ...base(s), caption: `${sesji(POP_N)} Warsztatu jako niebieskie klocki. Pasek próby jest pusty, wykresy też.` }, TRUE_MEAN);
    case 'populacja':
      return stage({ ...base(s), popMean: popMeanText(s), caption: 'Niebieski klocek = sesja w populacji. Wyższy klocek = dłuższe zadanie.' }, TRUE_MEAN);
    case 'ze-zwracaniem': {
      const { distinct } = withStats(s);
      return stage(
        {
          ...base(s),
          hits: hitCounts(s.withIdx, POP_N),
          glowRepeats: true,
          copies: copiesOf(s.withIdx),
          counter: distinctLabel(distinct),
          popMean: popMeanText(s),
          caption: 'Pomarańczowy klocek = wylosowany. Lampka = sesja wylosowana więcej niż raz: w siatce przy oryginale, w pasku przy kopii, która ją powtarza.',
        },
        TRUE_MEAN,
      );
    }
    case 'bez-zwracania':
      return stage({ ...srsOptions(s), caption: `Nowa próba z przetasowanej listy: ${sesji(SAMPLE_N)}, każda inna, żadnej lampki.` }, TRUE_MEAN);
    case 'jedna': {
      const m = mean(valuesOf(s, s.srsIdx));
      return stage({ ...srsOptions(s), mark: { value: m, text: `ta próba: ${fmtFixed(shown(m, 2), 2)}` }, caption: 'Pomarańczowa kreska: średnia z wylosowanej setki. Przerywana: prawdziwa średnia populacji.' }, TRUE_MEAN);
    }
    case 'tysiac':
    case 'wzor':
    case 'odpowiedz':
      return stage({ ...manyOptions(s), caption: `Każdy słupek zbiera średnie z prób po ${sesji(SAMPLE_N)}: górny wykres ze zwracaniem, dolny bez. Węższy wykres = dokładniejsze oszacowanie.` }, TRUE_MEAN);
    case 'poprawka': {
      const m = meansOf(s);
      const outUp = m.up.length - countInside(m.up);
      const outDown = m.down.length - countInside(m.down);
      const outside = outUp + outDown > 0 ? ` Poza osią: ${fmtInt(outUp)} średnich z górnego i ${fmtInt(outDown)} z dolnego wykresu.` : '';
      return stage(
        {
          ...manyOptions(s),
          counter: `na suwaku: ${sesji(m.n)}`,
          caption: m.n >= POP_N ? `Próba z całej populacji: każda próba bez zwracania daje tę samą średnią, dolny wykres to jedna kreska.${outside}` : `Średnie z prób po ${sesji(m.n)}.${outside}`,
        },
        TRUE_MEAN,
      );
    }
  }
}

function countInside(xs: ArrayLike<number>): number {
  let k = 0;
  for (let i = 0; i < xs.length; i++) if (binOf(xs[i]) >= 0) k++;
  return k;
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 2: ręka losuje 100 razy, kopia leci z siatki do paska; powtórki migają. */
function drawFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const u = t * SAMPLE_N;
  const k = Math.min(SAMPLE_N - 1, Math.floor(u));
  const p = ease((u - k) * 1.4);
  const landed = p >= 1 ? k + 1 : k;
  const blink = Math.floor(t * 40) % 2 === 0;
  const idx = next.withIdx;
  const copies = copiesOf(idx, k + 1, k, p);
  const hits = hitCounts(idx.subarray(0, landed), POP_N);
  const d = distinctCount(idx.subarray(0, landed));
  return stage(
    {
      ...base(next),
      hits,
      glowRepeats: true,
      copies,
      hand: idx[k],
      counter: distinctLabel(d),
      popMean: popMeanText(next),
      blink,
      caption: `Losowanie ${fmtInt(k + 1)} z ${fmtInt(SAMPLE_N)}: ręka bierze jedną sesję z całej puli. Kopia trafia do paska, oryginał zostaje i może wypaść znowu.`,
    },
    TRUE_MEAN,
  );
}

/** Krok 5: histogramy rosną — najpierw powoli, potem porcjami. */
/** Części klatek niezależne od t — liczone raz na stan po kroku. */
const manyCache = new WeakMap<State, { opts: StageOptions; peak: number }>();

function manyFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  let c = manyCache.get(next);
  if (!c) {
    const o = srsOptions(next);
    c = { opts: { ...o, gridItems: gridBlocks(o.time, o.maxTime, o.hits, false), copyItems: copyBlocks(o.copies, o.time, o.maxTime) }, peak: histPeak(next.meansWith, next.meansWithout) };
    manyCache.set(next, c);
  }
  const count = Math.max(1, Math.round(REPS * t * t));
  const prog = `${srednich(count)} z ${fmtInt(REPS)}`;
  return stage(
    {
      ...c.opts,
      up: { values: next.meansWith, count, read: prog },
      down: { values: next.meansWithout, count, read: prog },
      peak: c.peak,
      caption: 'Każda próba dokłada jedną średnią do słupka.',
    },
    TRUE_MEAN,
  );
}


// ───────────────────────────── wzory ─────────────────────────────

const sdTerm = { label: 'odchylenie standardowe populacji', value: TRUE_SD, text: fmtFixed(TRUE_SD, 1), tag: 'populacja' };
const rootTerm = (n: number) => ({ label: 'pierwiastek z liczebności próby', value: Math.sqrt(n), text: `√${fmtInt(n)}` });
/** Błąd standardowy ze zwracaniem pokazany z 3 miejscami. */
const seWithShown = (n: number): number => shown(seMean(TRUE_SD, n), 3);

function spreadFormula(xs: ArrayLike<number>, which: 'ze' | 'bez'): LiveFormula {
  const { sumSq } = spread(xs);
  const ss = shown(sumSq, 2);
  const v = shown(Math.sqrt(ss / xs.length), 3);
  const tag = which === 'ze' ? 'hist-ze' : 'hist-bez';
  return {
    result: { label: `rozrzut średnich ${which === 'ze' ? 'ze zwracaniem' : 'bez zwracania'}`, value: v, text: fmtFixed(v, 3), tag },
    expr: [
      'pierwiastek z (',
      { label: 'suma kwadratów odległości średnich od ich średniej', value: ss, text: fmtFixed(ss, 2), tag },
      '/',
      { label: 'liczba prób', value: xs.length, text: fmtInt(xs.length) },
      ')',
    ],
  };
}

function seFormula(n: number): LiveFormula {
  const v = seWithShown(n);
  return {
    result: { label: 'błąd standardowy ze zwracaniem', value: v, text: fmtFixed(v, 3), tag: 'hist-ze' },
    expr: [sdTerm, '/', rootTerm(n)],
  };
}

const fracTerm = (n: number, N: number) => ({ label: 'frakcja próbkowania', value: fraction(n, N), text: fmtNum(fraction(n, N), 4) });

/** Różnica symulacji od wzoru w procentach wzoru (słownie). */
function gapText(simRaw: number, formulaRaw: number): string {
  // obie liczby z tych samych zaokrągleń, które widać na ekranie (trzy miejsca)
  const sim = shown(simRaw, 3);
  const formula = shown(formulaRaw, 3);
  if (formula === 0) return sim < 5e-4 ? 'zgadza się co do cyfry' : `różnica ${fmtFixed(sim, 3)} min`;
  const gap = Math.abs(sim - formula) / formula;
  return gap < GAP_TINY ? `różnica poniżej ${fmtPct(GAP_TINY, 1)}` : `różnica ${fmtPct(gap, 1)} — tyle szumu daje ${prob(REPS)}`;
}

// ───────────────────────────── predykcja (krok 2) ─────────────────────────────

const EXP_REPEATS = SAMPLE_N - expectedDistinct(POP_N, SAMPLE_N);
const REPEATS_RANGE = (() => {
  const [lo, hi] = middleOf(distinctDistribution(POP_N, SAMPLE_N));
  return [SAMPLE_N - hi, SAMPLE_N - lo] as const;
})();
const powtorek = (n: number): string => fmtCount(n, 'powtórka', 'powtórki', 'powtórek');

const predictRepeats: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_REPEATS,
  title: 'ile nagrań obejrzysz drugi raz',
  prompt: `Losujemy ${fmtInt(SAMPLE_N)} razy jedną sesję z ${fmtInt(POP_N)}, za każdym razem z pełnej puli: wylosowana sesja wraca i może wypaść znowu.\n\n**Ile nagrań obejrzysz drugi raz** (albo trzeci)? Nie licz — wpisz liczbę, którą podpowiada intuicja.`,
  input: { type: 'number', min: 0, max: SAMPLE_N, step: 1, format: (v) => fmtCount(v, 'nagranie', 'nagrania', 'nagrań') },
  hints: [
    'Pomyśl o losowaniu pod koniec: ile sesji jest już w próbie i jak łatwo trafić w którąś z nich?',
    `W połowie losowania w próbie jest już prawie ${fmtInt(SAMPLE_N / 2)} sesji, więc szansa trafienia w sesję już obejrzaną to prawie ${fmtInt(SAMPLE_N / 2)} / ${fmtInt(POP_N)} = ${fmtPct(SAMPLE_N / 2 / POP_N, 1)}. Ta szansa rośnie z każdym losowaniem.`,
    `Sesja nie wypada ani razu, gdy wszystkie ${fmtInt(SAMPLE_N)} losowań ją omija: (${fmtInt(POP_N - 1)}/${fmtInt(POP_N)}) do potęgi ${fmtInt(SAMPLE_N)} = ${fmtFixed(missChance(POP_N, SAMPLE_N), 4)}. Różnych sesji jest więc średnio ${fmtInt(POP_N)} × (1 − ${fmtFixed(missChance(POP_N, SAMPLE_N), 4)}) = ${fmtFixed(POP_N * (1 - shown(missChance(POP_N, SAMPLE_N), 4)), 1)}, a powtórek ${fmtInt(SAMPLE_N)} − ${fmtFixed(POP_N * (1 - shown(missChance(POP_N, SAMPLE_N), 4)), 1)} = ${fmtFixed(SAMPLE_N - POP_N * (1 - shown(missChance(POP_N, SAMPLE_N), 4)), 1)}.`,
  ],
  explanation: 'Powtórki policzyliśmy na scenie: kopie z lampką w pasku. Obok wyniku z tego losowania stoi średnia z rachunku — typ zgodny z którymkolwiek z nich jest trafiony.',
  reveal(answer, state) {
    const s = state as State;
    const g = Math.round(Number(answer));
    const { repeats, distinct } = withStats(s);
    const miss = Math.min(Math.abs(g - repeats), Math.abs(g - EXP_REPEATS));
    const verdict = miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
    const lastChance = (distinctCount(s.withIdx.subarray(0, SAMPLE_N - 1)) / POP_N);
    const range = `W ${fmtPct(MIDDLE_SHARE)} takich losowań wychodzi od ${fmtInt(REPEATS_RANGE[0])} do ${powtorek(REPEATS_RANGE[1])}.`;
    let comment: string;
    if (g <= 1) {
      comment = `To najczęstsza odpowiedź: ${fmtInt(SAMPLE_N)} z ${fmtInt(POP_N)} brzmi jak mało, więc powtórka wydaje się rzadka. Ale szansa powtórki rośnie z każdym losowaniem — przy ostatnim wynosiła ${fmtPct(lastChance)}, bo w próbie było już ${sesji(distinctCount(s.withIdx.subarray(0, SAMPLE_N - 1)))}. ${range}`;
    } else if (verdict === 'trafione') {
      comment = `Dobrze oszacowane. ${range} Każda powtórka to nagranie, które nic nowego nie wnosi.`;
    } else if (g > repeats && g > EXP_REPEATS) {
      comment = `Za dużo. Pula ma ${fmtInt(POP_N)} sesji, a w próbie jest ich najwyżej ${fmtInt(SAMPLE_N)}, więc większość losowań trafia w sesję nową. ${range}`;
    } else {
      comment = `Za mało. Szansa powtórki rośnie z każdym losowaniem — przy ostatnim wynosiła ${fmtPct(lastChance)}. ${range}`;
    }
    return { truthText: `${powtorek(repeats)} (${fmtCount(distinct, 'różna sesja', 'różne sesje', 'różnych sesji')}); z rachunku średnio ${fmtFixed(EXP_REPEATS, 1)}`, verdict, comment };
  },
  samples: { correct: Math.round(EXP_REPEATS), wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────

const fpcTable = (): string =>
  [0.01, FRACTION_MATTERS[0], FRACTION_MATTERS[1], fraction(SAMPLE_N, POP_N), 0.5]
    .map((f) => `${fmtPct(f)} → ${fmtFixed(Math.sqrt(1 - f), 3)}`)
    .join(', ');

const steps: Array<Step<State>> = [
  {
    id: 'populacja',
    title: 'Populacja i cel',
    what: (s) =>
      `Na scenie stoi ${fmtInt(s.time.length)} klocków. Każdy to jedna sesja Warsztatu, która wczoraj ukończyła zadanie; wysokość klocka to czas wykonania zadania. Ten świat jest wygenerowany, więc znamy prawdę: średni czas w całej populacji to ${minF(mean(s.time), 1)}, a [[odchylenie standardowe]] (standard deviation) ${minF(TRUE_SD, 1)}.`,
    why: () =>
      `Prawdziwa średnia to wzorzec: każde oszacowanie z próby porównamy z nią i zobaczymy, o ile się myli. W pracy prawdy nie znasz, więc trzeba umieć policzyć, jak bardzo próba może się mylić. Najpierw jednak — jak w ogóle wybrać ${nagran2(SAMPLE_N)}.`,
    formulas: (s) => {
      const total = sum(s.time);
      return [
        {
          result: { label: 'średnia populacji', value: total / s.time.length, text: fmtFixed(total / s.time.length, 1), tag: 'populacja' },
          expr: [{ label: 'suma czasów wszystkich sesji', value: total, text: fmtInt(Math.round(total)), tag: 'populacja' }, '/', { label: 'liczba sesji', value: s.time.length, text: fmtInt(s.time.length) }],
          note: 'Najedź na składnik wzoru: w scenie podświetlą się klocki, które liczy.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'populacja' }),
  },
  {
    id: 'ze-zwracaniem',
    title: 'Losowanie ze zwracaniem',
    predict: predictRepeats,
    what: (s) => {
      const { repeats, distinct } = withStats(s);
      return `Ręka losuje ${fmtInt(SAMPLE_N)} razy po jednej sesji z całej puli ${fmtInt(POP_N)}. Kopia wylosowanego klocka trafia do paska próby, a oryginał zostaje w siatce i może wypaść znowu. To [[losowanie ze zwracaniem]] (sampling with replacement). Kopii z lampką, czyli powtórek, jest ${fmtInt(repeats)}: w pasku stoi ${fmtCount(distinct, 'różna sesja', 'różne sesje', 'różnych sesji')}.`;
    },
    why: (s) => {
      const { distinct } = withStats(s);
      return `Każda powtórka to nagranie sesji, którą już znasz — nic nowego nie wnosi. Budżet był na ${nagran2(SAMPLE_N)}, a informację dostajesz z ${fmtInt(distinct)} sesji. To nie pech tego losowania: rachunek pod spodem daje średnio ${fmtFixed(EXP_REPEATS, 1)} powtórki. Ten sposób marnuje część budżetu; następny krok usuwa problem.`;
    },
    formulas: (s) => {
      const { repeats, distinct } = withStats(s);
      const miss = shown(missChance(POP_N, SAMPLE_N), 4);
      const exp = shown(POP_N * (1 - miss), 1);
      const none = distinctDistribution(POP_N, SAMPLE_N)[SAMPLE_N];
      return [
        {
          result: { label: 'powtórki w tej próbie', value: repeats, text: fmtInt(repeats), tag: 'powtorka' },
          expr: [{ label: 'losowania', value: SAMPLE_N, text: fmtInt(SAMPLE_N), tag: 'kopie' }, '−', { label: 'różne sesje w próbie', value: distinct, text: fmtInt(distinct), tag: 'w-probie' }],
        },
        {
          result: { label: 'oczekiwana liczba różnych sesji', value: exp, text: fmtFixed(exp, 1) },
          expr: [
            { label: 'liczba sesji', value: POP_N, text: fmtInt(POP_N), tag: 'populacja' },
            '×',
            '(',
            '1',
            '−',
            { label: 'szansa, że sesja nie wypadnie ani razu', value: miss, text: fmtFixed(miss, 4) },
            ')',
          ],
          note: `Szansa, że sesja nie wypadnie ani razu = (${fmtInt(POP_N - 1)}/${fmtInt(POP_N)}) do potęgi ${fmtInt(SAMPLE_N)}: każde z ${losowan2(SAMPLE_N)} musi ją ominąć. Średnio powtórek: ${fmtInt(SAMPLE_N)} − ${fmtFixed(exp, 1)} = ${fmtFixed(SAMPLE_N - exp, 1)}. Szansa, że nie będzie żadnej powtórki: ok. 1 na ${fmtInt(Math.round(1 / none / 10_000) * 10_000)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'ze-zwracaniem' }),
    animate: { duration: 8, frame: drawFrame, lead: `Ręka losuje ${fmtInt(SAMPLE_N)} razy po jednej sesji z pełnej puli. Patrz na lampki.` },
  },
  {
    id: 'bez-zwracania',
    title: 'Losowanie bez zwracania',
    what: (s) =>
      `Zaczynamy od nowa. Tasujemy listę ${fmtInt(POP_N)} numerów sesji jak w lekcji 4.14 (Fisher–Yates) i bierzemy pierwsze ${fmtInt(SAMPLE_N)}. Każda sesja trafia do próby najwyżej raz — to [[losowanie bez zwracania]] (sampling without replacement). W pasku stoi ${fmtCount(distinctCount(s.srsIdx), 'różna sesja', 'różne sesje', 'różnych sesji')}, bez lampek.`,
    why: () =>
      `Po tasowaniu każda sesja ma tę samą szansę trafić do pierwszej setki, a co ważniejsze — każdy zestaw ${sesji(SAMPLE_N)} jest tak samo możliwy. Taka próba to [[prosta próba losowa]] (simple random sample). To wzorzec: wszystkie inne schematy z części 5 porównujemy właśnie z nim. Teraz sprawdzimy, co ta próba mówi o średnim czasie zadania.`,
    formulas: () => [
      {
        result: { label: 'szansa trafienia każdej sesji', value: SAMPLE_N / POP_N, text: fmtNum(SAMPLE_N / POP_N, 4), tag: 'w-probie' },
        expr: [{ label: 'miejsca w próbie', value: SAMPLE_N, text: fmtInt(SAMPLE_N), tag: 'kopie' }, '/', { label: 'liczba sesji', value: POP_N, text: fmtInt(POP_N), tag: 'populacja' }],
      },
    ],
    apply: (s) => ({ ...s, phase: 'bez-zwracania' }),
  },
  {
    id: 'jedna',
    title: 'Jedna próba, jeden wynik',
    what: (s) => {
      const m = shown(mean(valuesOf(s, s.srsIdx)), 2);
      const d = shown(m - TRUE_MEAN, 2);
      const dir = d === 0 ? 'trafia w prawdę co do setnej minuty' : `myli się o ${minF(Math.abs(d), 2)} w ${d > 0 ? 'górę' : 'dół'}`;
      return `Liczymy średni czas zadania w wylosowanej setce: ${minF(m, 2)}. To [[oszacowanie]] (estimate) średniej populacji. Pomarańczowa kreska na dolnym wykresie pokazuje ten wynik, przerywana — prawdę. Ta próba ${dir}.`;
    },
    why: () =>
      `Z jednej próby nie wiadomo, czy trafiła blisko prawdy, czy daleko. Inna setka dałaby inny wynik. Żeby ocenić dokładność, trzeba zobaczyć, jak bardzo wynik skacze między próbami — następny krok powtarza losowanie ${fmtInt(REPS)} razy.`,
    formulas: (s) => {
      const total = shown(sum(valuesOf(s, s.srsIdx)), 2);
      return [
        {
          result: { label: 'średnia z próby', value: total / SAMPLE_N, text: fmtFixed(total / SAMPLE_N, 2), tag: 'srednia-proby' },
          expr: [{ label: 'suma czasów w próbie', value: total, text: fmtFixed(total, 2), tag: 'kopie' }, '/', { label: 'liczebność próby', value: SAMPLE_N, text: fmtInt(SAMPLE_N), tag: 'kopie' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'jedna' }),
  },
  {
    id: 'tysiac',
    title: `${fmtInt(REPS)} prób każdym sposobem`,
    what: (s) =>
      `Powtarzamy losowanie ${fmtInt(REPS)} razy ze zwracaniem i ${fmtInt(REPS)} razy bez zwracania, za każdym razem ${sesji(SAMPLE_N)}. Każda średnia z próby dokłada kawałek do słupka: górny wykres — ze zwracaniem, dolny — bez. Rozrzut średnich mierzymy odchyleniem standardowym: ${minF(spread(s.meansWith).sd, 3)} na górze, ${minF(spread(s.meansWithout).sd, 3)} na dole.`,
    why: (s) => {
      const a = spread(s.meansWith).sd;
      const b = spread(s.meansWithout).sd;
      const cmp = b < a ? `Bez zwracania rozrzut jest mniejszy o ${fmtPct(1 - b / a)}: w każdej próbie jest pełne ${fmtInt(SAMPLE_N)} różnych sesji.` : 'Tym razem oba rozrzuty wyszły podobne — to szum symulacji.';
      return `Rozrzut średnich to miara dokładności, której szukamy: o ile typowo średnia z próby odchyla się od prawdy. Oba sposoby mierzymy tą samą miarą, więc da się je porównać. ${cmp} Ale w pracy masz jedną próbę, nie ${fmtInt(REPS)}. Następny krok daje ten sam rozrzut wzorem.`;
    },
    formulas: (s) => [spreadFormula(s.meansWith, 'ze'), { ...spreadFormula(s.meansWithout, 'bez'), note: 'Dzielimy przez liczbę prób — przy tylu wynikach dzielenie przez liczbę prób minus 1 zmienia dopiero czwarte miejsce po przecinku.' }],
    apply: (s) => ({ ...s, phase: 'tysiac' }),
    animate: { duration: 6, frame: manyFrame, lead: `Losujemy ${fmtInt(REPS)} razy po ${sesji(SAMPLE_N)} każdym sposobem i odkładamy średnie na wykresach.` },
  },
  {
    id: 'wzor',
    title: 'Wzór zamiast symulacji',
    what: (s) =>
      `Ten sam rozrzut da się policzyć bez losowania. [[błąd standardowy|Błąd standardowy]] (standard error) średniej przy losowaniu ze zwracaniem to odchylenie standardowe populacji podzielone przez pierwiastek z liczebności próby. Wychodzi ${minF(seWithShown(SAMPLE_N), 3)}, a górny wykres dał ${minF(spread(s.meansWith).sd, 3)}: ${gapText(spread(s.meansWith).sd, seWithShown(SAMPLE_N))}.`,
    why: (s) =>
      `Wzór robi w jednej linijce to, co symulacja w ${fmtInt(REPS)} próbach — na jednej próbie z pracy też zadziała (skąd pierwiastek — lekcja 6.2). Dolny wykres jest jednak węższy: ${minF(spread(s.meansWithout).sd, 3)} wobec ${minF(seWithShown(SAMPLE_N), 3)}. Wzór czegoś nie uwzględnia — następny krok to naprawia.`,
    formulas: (s) => [{ ...seFormula(SAMPLE_N), note: `Górny wykres: ${minF(spread(s.meansWith).sd, 3)}.` }],
    apply: (s) => ({ ...s, phase: 'wzor' }),
  },
  {
    id: 'poprawka',
    title: 'Poprawka na skończoną populację',
    controls: ['n'],
    what: (s) => {
      const m = meansOf(s);
      const f = fraction(m.n, POP_N);
      const se = shown(seWithShown(m.n) * shown(fpc(m.n, POP_N), 3), 3);
      const sim = spread(m.down).sd;
      const end =
        m.n >= POP_N
          ? `Przy próbie z całej populacji błąd standardowy bez zwracania spada do zera: każda próba to wszystkie ${sesji(POP_N)}, średnia zawsze ${minF(TRUE_MEAN, 1)}.`
          : `Przy ${fmtInt(m.n)} sesjach w próbie (frakcja ${fmtNum(f, 4)}) błąd standardowy bez zwracania wynosi ${minF(se, 3)}, a dolny wykres daje ${minF(sim, 3)}.`;
      return `Losując bez zwracania, zabieramy sesje z puli. [[frakcja próbkowania|Frakcja próbkowania]] (sampling fraction) mówi, jaką część populacji bierzemy: liczebność próby / liczebność populacji. Wzór dostaje mnożnik: pierwiastek z (1 − frakcja). To [[poprawka na skończoną populację]] (finite population correction). ${end} Suwakiem zmieniasz liczebność próby od ${fmtInt(N_SLIDER.min)} do ${fmtInt(N_SLIDER.max)}.`;
    },
    why: () => {
      const cut = 1 - fpc(SAMPLE_N, POP_N);
      return `O sesjach z próby wiemy wszystko; niepewna zostaje tylko reszta populacji. Im większa część populacji jest w próbie, tym mniej zostaje do zgadywania — każda wylosowana sesja „zabiera” niepewność z puli. Przy ${fmtPct(fraction(SAMPLE_N, POP_N))} populacji błąd spada o ${fmtPct(cut)}; przy małym ułamku prawie wcale. Przesuń suwak do ${fmtInt(POP_N)}: dolny wykres zmieni się w kreskę. Teraz można odpowiedzieć na pytanie o kolegę.`;
    },
    formulas: (s) => {
      const n = meansOf(s).n;
      const fp = shown(fpc(n, POP_N), 3);
      const se = seWithShown(n);
      const res = shown(se * fp, 3);
      return [
        {
          result: fracTerm(n, POP_N),
          expr: [{ label: 'liczebność próby', value: n, text: fmtInt(n), tag: 'kopie' }, '/', { label: 'liczebność populacji', value: POP_N, text: fmtInt(POP_N), tag: 'populacja' }],
        },
        { result: { label: 'poprawka', value: fp, text: fmtFixed(fp, 3) }, expr: ['pierwiastek z (', '1', '−', fracTerm(n, POP_N), ')'] },
        {
          result: { label: 'błąd standardowy bez zwracania', value: res, text: fmtFixed(res, 3), tag: 'hist-bez' },
          expr: [{ label: 'błąd standardowy ze zwracaniem', value: se, text: fmtFixed(se, 3), tag: 'hist-ze' }, '×', { label: 'poprawka', value: fp, text: fmtFixed(fp, 3) }],
          note: `Dolny wykres: ${minF(spread(meansOf(s).down).sd, 3)} (${gapText(spread(meansOf(s).down).sd, res)}). Górny wykres: ${minF(spread(meansOf(s).up).sd, 3)}, wzór bez poprawki ${fmtFixed(TRUE_SD, 1)} / √${fmtInt(n)} = ${fmtFixed(se, 3)}.`,
        },
      ];
    },
    apply: (s, env) => {
      const n = sliderN(env);
      if (n === SAMPLE_N) return { ...s, phase: 'poprawka', slider: { n, up: s.meansWith, down: s.meansWithout } };
      return {
        ...s,
        phase: 'poprawka',
        slider: { n, up: sampleMeans(s.time, n, REPS, true, env.rng(STREAM_MANY_WITH)), down: sampleMeans(s.time, n, REPS, false, env.rng(STREAM_MANY_WITHOUT)) },
      };
    },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: () => {
      const a = answerNumbers();
      return `Wracamy do ${nagran2(SAMPLE_N)}. Kolega losuje ${fmtInt(SAMPLE_N)} z ${fmtInt(OTHER_POP)}: frakcja ${fmtNum(fraction(SAMPLE_N, OTHER_POP), 4)}, poprawka ${fmtFixed(a.fOther, 4)} — praktycznie bez zmiany. Zakładamy, że w całym miesiącu czasy rozrzucają się tak jak wczoraj, z tym samym odchyleniem ${minF(TRUE_SD, 1)}. Wtedy jego błąd standardowy: ${minF(a.other, 4)}, Twój: ${minF(a.you, 4)}. Twoje oszacowanie jest dokładniejsze o ${fmtPct(a.gain)}, a nie „${krotnie(fraction(SAMPLE_N, POP_N) / fraction(SAMPLE_N, OTHER_POP), 0)}”, choć Twoja próba to ${fmtPct(fraction(SAMPLE_N, POP_N))} populacji, a jego ${fmtPct(fraction(SAMPLE_N, OTHER_POP), 2)}. I losuj bez zwracania: w Pythonie \`replace=False\`.`;
    },
    why: () =>
      `O dokładności decyduje głównie liczba sesji w próbie. Udział populacji dochodzi do głosu dopiero, gdy jest duży — powyżej ok. ${fmtNum(FRACTION_MATTERS[0] * 100)}–${fmtPct(FRACTION_MATTERS[1])}. Poprawka przy różnych udziałach: ${fpcTable()}. Losowanie ze zwracaniem marnuje nagrania i nie korzysta z poprawki — przy próbie mniejszej niż kilka procent populacji to bez znaczenia, przy ${fmtPct(fraction(SAMPLE_N, POP_N))} już tak.`,
    formulas: () => {
      const a = answerNumbers();
      return [
        {
          result: { label: 'błąd standardowy kolegi', value: a.other, text: fmtFixed(a.other, 4) },
          expr: [{ label: 'błąd standardowy ze zwracaniem', value: a.se, text: fmtFixed(a.se, 3) }, '×', { label: `poprawka kolegi: pierwiastek z (1 − ${fmtInt(SAMPLE_N)} / ${fmtInt(OTHER_POP)})`, value: a.fOther, text: fmtFixed(a.fOther, 4) }],
        },
        {
          result: { label: 'Twój błąd standardowy', value: a.you, text: fmtFixed(a.you, 4), tag: 'hist-bez' },
          expr: [{ label: 'błąd standardowy ze zwracaniem', value: a.se, text: fmtFixed(a.se, 3) }, '×', { label: `Twoja poprawka: pierwiastek z (1 − ${fmtInt(SAMPLE_N)} / ${fmtInt(POP_N)})`, value: a.fYou, text: fmtFixed(a.fYou, 4) }],
        },
        {
          result: { label: 'o ile Twój błąd jest mniejszy (ułamek)', value: a.gain, text: fmtFixed(a.gain, 3) },
          expr: ['1', '−', { label: 'Twój błąd standardowy', value: a.you, text: fmtFixed(a.you, 4) }, '/', { label: 'błąd standardowy kolegi', value: a.other, text: fmtFixed(a.other, 4) }],
          note: `Czyli ok. ${fmtPct(a.gain)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', slider: null }),
  },
];

/** Krok 8: liczby odpowiedzi z pokazanych składników (4 miejsca po przecinku). */
export function answerNumbers(): { se: number; fOther: number; fYou: number; other: number; you: number; gain: number } {
  const se = seWithShown(SAMPLE_N);
  const fOther = shown(fpc(SAMPLE_N, OTHER_POP), 4);
  const fYou = shown(fpc(SAMPLE_N, POP_N), 4);
  const other = shown(se * fOther, 4);
  const you = shown(se * fYou, 4);
  return { se, fOther, fYou, other, you, gain: 1 - you / other };
}

const nagran2 = (n: number): string => fmtCount(n, 'nagranie', 'nagrania', 'nagrań');
const losowan2 = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'losowania' : 'losowań'}`;

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 5.3: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (tests/lessons/5.3.test.ts: „przebieg domyślny”). */
export const DEFAULT_SEED_5_3 = 25;

const lesson: Lesson<State> = {
  id: '5.3',
  title: 'Czy liczy się procent, czy liczba?',
  part: 5,
  level: 'rdzeń',
  requires: ['5.1'],
  defaultSeed: DEFAULT_SEED_5_3,
  question: () =>
    `Wczoraj zadanie w Warsztacie ukończyło **${sesji(POP_N)}**. Masz czas obejrzeć **${nagran2(SAMPLE_N)}** (replay), żeby oszacować średni czas wykonania zadania. Kolega z innego zespołu ogląda ${nagran2(SAMPLE_N)} z **${sesji(OTHER_POP)}** całego miesiąca. Czyje oszacowanie jest dokładniejsze i o ile? I czy losować „ze zwracaniem”, jak robi to domyślnie jego skrypt?`,
  params: [
    {
      id: 'n',
      label: 'Liczebność próby',
      help: `Ile sesji z ${fmtInt(POP_N)} bierzemy do każdej próby. Populacja i liczba prób zostają bez zmian.`,
      kind: 'slider',
      default: SAMPLE_N,
      min: N_SLIDER.min,
      max: N_SLIDER.max,
      step: N_SLIDER.step,
      format: (v) => sesji(v),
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
