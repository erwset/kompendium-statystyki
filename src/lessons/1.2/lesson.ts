/**
 * LEKCJA 1.2 „Mediana i percentyle” — jak długo trwa klatka w najgorszych chwilach.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe, generator czasów klatki z długim ogonem, trzy przepisy na percentyl, powtórzenia,
 *   scene.ts   — wykres słupkowy, linie miar, drabinka interpolacji, chmury powtórzeń, przenikanie obrazów,
 *   lesson.ts  — stan, dziewięć kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + surowe wyniki losowań: 50 pomiarów z generatora (krok 7) i mediany oraz p99 z powtórzeń (krok 8).
 * Kroki 1–6 i 9 liczą wszystko ze stałego zestawu FRAMES.
 */
import { phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, plural, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean, sortedCopy, sum } from '../../stats/describe';
import {
  BAND,
  DEFAULT_SEED_1_2,
  FRAMES,
  K_BEHIND,
  N_BIG,
  N_SMALL,
  ORDER,
  P_HIGH,
  P_MAIN,
  P_MED,
  P_Q1,
  P_Q3,
  P_TOP,
  REPEATS,
  SORTED,
  STEP_ORDER,
  STREAM_ONE,
  STREAM_REPEAT,
  band,
  countAbove,
  drawFrames,
  expectedBehind,
  frameTruth,
  neededCount,
  readInterp,
  readMedian,
  repeatStudy,
  stepNo,
  type Clouds,
  type Reading,
  type StepId,
} from './model';
import {
  STEPS_VIEW,
  Y_MAX,
  axes,
  bandFormulas,
  barItems,
  cachedView,
  chartOf,
  cloudsScene,
  crossfade,
  ladder,
  markActors,
  ms,
  ord,
  pName,
  pomiarow,
  pomiarowLoc,
  titleLabel,
  yMaxFor,
  type BarSpec,
  type Chart,
  type Mark,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Krok 7: 50 pomiarów z generatora, w kolejności zapisu. */
  sample: Float64Array;
  /** Krok 8: powtórzenia po 50 i po 1000 pomiarów (mediana i p99 z każdego). Wcześniej — null. */
  clouds: { small: Clouds; big: Clouds } | null;
  /** Krok 8: którą liczbę pomiarów pokazuje scena. */
  shownN: number;
}

/** Id parametru-przełącznika z kroku 8. */
export const PARAM_N = 'pomiary';
export const PREDICT_P90 = '1.2-p-p90';
export const PREDICT_P99 = '1.2-p-p99';

const N = FRAMES.length;
const MEAN = mean(FRAMES);
const SUM = sum(FRAMES);
const MED = readMedian(SORTED);
const R90 = readInterp(SORTED, P_MAIN);
const R25 = readInterp(SORTED, P_Q1);
const R75 = readInterp(SORTED, P_Q3);
const R95 = readInterp(SORTED, P_HIGH);
const MIN = SORTED[0];
const MAX = SORTED[N - 1];

function setup(env: Env): State {
  return { phase: 'pytanie', sample: drawFrames(env.rng(STREAM_ONE), N_SMALL), clouds: null, shownN: N_SMALL };
}

function shownNOf(env: Env): number {
  return String(env.params[PARAM_N]) === String(N_BIG) ? N_BIG : N_SMALL;
}

const sampleSorted = (s: State): Float64Array => sortedCopy(s.sample);
const cloudsOf = (s: State): Clouds | null => (s.clouds ? (s.shownN === N_BIG ? s.clouds.big : s.clouds.small) : null);
const krok = (id: StepId): string => fmtInt(stepNo(id));

// ───────────────────────────── obraz ─────────────────────────────

const V = STEPS_VIEW;
const CHART20: Chart = chartOf(V.frame, N, Y_MAX);
const X_LOG = 'numer pomiaru w kolejności zapisu';
const X_RANK = 'miejsce w szeregu';
const TITLE20 = `${pomiarow(N)} czasu klatki z jednej minuty w Arenie`;

/** Słupki stałego zestawu: w kolejności zapisu albo w szeregu; pomarańczowe — większe od `above`. */
function frameBars(order: 'zapis' | 'szereg', above: number | null): BarSpec[] {
  const rankOf = new Array<number>(N);
  ORDER.forEach((i, k) => (rankOf[i] = k + 1));
  return FRAMES.map((v, i) => {
    const rank = rankOf[i];
    const orange = above !== null && v > above;
    return {
      key: `z${i}`,
      place: order === 'zapis' ? i + 1 : rank,
      value: v,
      color: orange ? 'orange' : 'blue',
      tags: ['pomiary', `m${rank}`, orange ? 'za' : 'przed'],
      info: `pomiar ${fmtInt(i + 1)} w kolejności zapisu: ${ms(v)}; miejsce ${fmtInt(rank)} w szeregu`,
    };
  });
}

function sampleBars(sorted: Float64Array, above: number): BarSpec[] {
  return Array.from(sorted, (v, k) => ({
    key: `g${k}`,
    place: k + 1,
    value: v,
    color: v > above ? 'orange' : 'blue',
    tags: ['pomiary', `m${k + 1}`, v > above ? 'za' : 'przed'],
    info: `miejsce ${fmtInt(k + 1)} w szeregu: ${ms(v, 1)}`,
  }));
}

interface ChartOptions {
  chart: Chart;
  bars: BarSpec[];
  xTitle: string;
  marks: Mark[];
  ladders: Reading[];
  title: string;
  caption: string;
}

function chartScene(o: ChartOptions): SceneSpec {
  const m = markActors(o.chart, V, o.marks);
  const lad = o.ladders.map((r, i) => ladder(o.chart, V, r, `drabinka-${i}`));
  return {
    camera: V.cam,
    actors: [
      ...axes(o.chart, o.xTitle),
      { kind: 'blocks', id: 'pomiary', shape: 'box', items: barItems(o.chart, o.bars) },
      { kind: 'lines', id: 'miary', series: m.lines },
      { kind: 'lines', id: 'drabinka', series: lad.flatMap((l) => l.lines) },
      { kind: 'blocks', id: 'drabinka-kropka', shape: 'sphere', items: lad.flatMap((l) => l.dots) },
      { kind: 'labels', id: 'podpisy', items: [titleLabel(o.chart, o.title), ...m.labels, ...lad.flatMap((l) => l.labels)] },
    ],
    caption: o.caption,
  };
}

const medMark = (digits = 2): Mark => ({ key: 'mediana', value: MED.value, label: `mediana ${digits === 2 ? fmtFixed(MED.value, 2) : fmtNum(MED.value, 2)} ms`, tags: ['mediana'] });
const pMark = (p: number, r: Reading, digits?: number): Mark => ({
  key: pName(p),
  value: r.value,
  label: `${pName(p)} = ${digits === undefined ? fmtNum(r.value, 3) : fmtFixed(r.value, digits)} ms`,
  tags: [pName(p)],
});

function cloudScene(s: State, shown = REPEATS, extras = 1): SceneSpec {
  const cl = cloudsOf(s)!;
  return cloudsScene(V, cl, { shown, extras, truthMed: frameTruth(P_MED), truthHigh: frameTruth(cl.p) });
}

const pomiarowGenText = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'pomiaru' : 'pomiarów'}`;

function viewRaw(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return chartScene({ chart: CHART20, bars: frameBars('zapis', null), xTitle: X_LOG, marks: [], ladders: [], title: TITLE20, caption: 'Słupki w kolejności, w jakiej pomiary trafiły do logu. Wysokość słupka to czas klatki.' });
    case 'zapis':
      return chartScene({
        chart: CHART20,
        bars: frameBars('zapis', null),
        xTitle: X_LOG,
        marks: [{ key: 'srednia', value: MEAN, label: `średnia ${ms(MEAN)}`, color: 'accent', dashed: false, tags: ['srednia'] }],
        ladders: [],
        title: TITLE20,
        caption: 'Słupki w kolejności zapisu. Ciągła pozioma linia to średnia wszystkich pomiarów.',
      });
    case 'szereg':
      return chartScene({ chart: CHART20, bars: frameBars('szereg', null), xTitle: X_RANK, marks: [], ladders: [], title: TITLE20, caption: 'Te same słupki ustawione od najmniejszego do największego. Pod słupkiem: miejsce w szeregu.' });
    case 'mediana':
      return chartScene({
        chart: CHART20,
        bars: frameBars('szereg', MED.value),
        xTitle: X_RANK,
        marks: [medMark(1)],
        ladders: [],
        title: TITLE20,
        caption: 'Przerywana linia: mediana. Pomarańczowe słupki leżą nad nią, niebieskie pod nią.',
      });
    case 'p90':
      return chartScene({
        chart: CHART20,
        bars: frameBars('szereg', R90.value),
        xTitle: X_RANK,
        marks: [pMark(P_MAIN, R90)],
        ladders: [R90],
        title: TITLE20,
        caption: `Drabinka między ${ord(R90.left)} a ${ord(R90.left + 1)} słupkiem: kropka stoi na ${fmtNum(R90.frac, 2)} jej wysokości. Pomarańczowe słupki stoją za ${pName(P_MAIN)}.`,
      });
    case 'kwartyle':
      return chartScene({
        chart: CHART20,
        bars: frameBars('szereg', R75.value),
        xTitle: X_RANK,
        marks: [pMark(P_Q1, R25, 2), medMark(2), pMark(P_Q3, R75, 2)],
        ladders: [],
        title: TITLE20,
        caption: `Trzy przerywane linie: ${pName(P_Q1)}, mediana i ${pName(P_Q3)}. Pomarańczowe słupki stoją za ${pName(P_Q3)}.`,
      });
    case 'p95':
      return chartScene({
        chart: CHART20,
        bars: frameBars('szereg', R95.value),
        xTitle: X_RANK,
        marks: [pMark(P_HIGH, R95)],
        ladders: [R95],
        title: TITLE20,
        caption: `Za ${pName(P_HIGH)} stoi tylko pomarańczowy słupek. Drabinka między dwoma największymi pomiarami.`,
      });
    case 'p99': {
      const sorted = sampleSorted(s);
      const r = readInterp(sorted, P_TOP);
      return chartScene({
        chart: chartOf(V.frame, N_SMALL, yMaxFor(sorted)),
        bars: sampleBars(sorted, r.value),
        xTitle: X_RANK,
        marks: [pMark(P_TOP, r)],
        ladders: [r],
        title: `${pomiarow(N_SMALL)} czasu klatki z generatora, w szeregu`,
        caption: `Za ${pName(P_TOP)} stoi tylko największy pomiar. Drabinka między dwoma ostatnimi słupkami.`,
      });
    }
    case 'powtorki':
      return cloudScene(s);
    case 'odpowiedz':
      return chartScene({
        chart: CHART20,
        bars: frameBars('szereg', R90.value),
        xTitle: X_RANK,
        marks: [medMark(1), pMark(P_MAIN, R90)],
        ladders: [],
        title: TITLE20,
        caption: `Mediana: typowa klatka. ${pName(P_MAIN)}: granica ${fmtInt(100 - P_MAIN)}% najgorszych chwil (pomarańczowe słupki).`,
      });
  }
}

const view = cachedView((s: State, _env: Env) => viewRaw(s));

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, digits = 2, tag?: string): FormulaTerm => ({ label, value, text: fmtNum(value, digits), ...(tag ? { tag } : {}) });
const countTerm = (n: number): FormulaTerm => ({ label: 'liczba pomiarów', value: n, text: fmtInt(n), tag: 'pomiary' });

/** miejsce pXX = 1 + (liczba − 1) × p / 100 */
export function placeFormula(n: number, p: number, r: Reading, label = `miejsce ${pName(p)}`): LiveFormula {
  return {
    result: term(label, r.place),
    expr: ['1', '+', '(', countTerm(n), '−', '1', ')', '×', term('p / 100', p / 100, 2)],
  };
}

/** pXX = wartość z miejsca całkowitego + ułamek miejsca × (następna − ta) */
export function valueFormula(r: Reading, label: string, digits = 1): LiveFormula {
  const lo = term(`${ord(r.left)} pomiar`, r.lo, digits, `m${r.left}`);
  return {
    result: term(label, r.value, 3, 'wynik'),
    expr: [lo, '+', term('ułamek miejsca', r.frac, 2, 'drabinka'), '×', '(', term(`${ord(r.left + 1)} pomiar`, r.hi, digits, `m${r.left + 1}`), '−', lo, ')'],
  };
}

/** pomiary za pXX (z definicji) = liczba × (100 − p) / 100 */
export function behindFormula(n: number, p: number): LiveFormula {
  return {
    result: term(`pomiary za ${pName(p)} z definicji`, expectedBehind(n, p), 2, 'za'),
    expr: [countTerm(n), '×', '(', '100', '−', term('p', p, 0), ')', '/', '100'],
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

const L90 = R90.left;
const P90_OPTIONS = [
  { id: 'przed', text: `pod ${ord(L90 - 1)} słupkiem` },
  { id: 'pod', text: `pod ${ord(L90)} słupkiem` },
  { id: 'miedzy', text: `między ${ord(L90)} a ${ord(L90 + 1)} słupkiem` },
  { id: 'za', text: `pod ${ord(L90 + 1)} słupkiem` },
];
const NAIVE90 = (N * P_MAIN) / 100;

const predictP90: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_P90,
  title: `gdzie stanie ${pName(P_MAIN)}`,
  prompt: `Szukamy czasu klatki, poniżej którego leży ${fmtInt(P_MAIN)}% pomiarów, a powyżej — ${fmtInt(100 - P_MAIN)}% najgorszych chwil.\n\n**Pod którym słupkiem szeregu stanie ten punkt?**`,
  input: { type: 'choice', options: P90_OPTIONS },
  hints: [
    `Nie zakładaj z góry, że punkt trafia dokładnie w któryś słupek. Pierwszy słupek szeregu to 0% drogi, ostatni — 100%.`,
    `Od pierwszego do ostatniego słupka jest ${fmtInt(N - 1)} odstępów, a nie ${fmtInt(N)}. ${fmtInt(P_MAIN)}% drogi to ${fmtNum(((N - 1) * P_MAIN) / 100, 2)} odstępu, licząc od pierwszego słupka.`,
    `miejsce = 1 + (liczba − 1) × p / 100 = 1 + ${fmtInt(N - 1)} × ${fmtNum(P_MAIN / 100, 2)} = ${fmtNum(R90.place, 2)}. To miejsce między ${ord(L90)} a ${ord(L90 + 1)} słupkiem, ${fmtNum(R90.frac, 2)} drogi od ${ord(L90)} słupka.`,
  ],
  explanation: `Miejsce tego punktu liczy się na odstępach między słupkami: pierwszy słupek to 0% drogi, ostatni — 100%. Przy ${pomiarowLoc(N)} odstępów jest ${fmtInt(N - 1)}, więc ${fmtInt(P_MAIN)}% drogi kończy się na miejscu ${fmtNum(R90.place, 2)}.`,
  reveal(answer) {
    const a = String(answer);
    const truthText = `miejsce ${fmtNum(R90.place, 2)}: między ${ord(L90)} a ${ord(L90 + 1)} słupkiem`;
    if (a === 'miedzy') return { truthText, verdict: 'trafione', comment: `Tak. Miejsce ma część ułamkową, więc wynik leży między dwoma pomiarami: ${fmtNum(R90.frac, 2)} drogi od ${ord(L90)} do ${ord(L90 + 1)} słupka.` };
    if (a === 'pod')
      return {
        truthText,
        verdict: 'blisko',
        comment: `Blisko i to najczęstsza odpowiedź: „${fmtInt(P_MAIN)}% z ${fmtInt(N)} to ${fmtNum(NAIVE90, 2)}”. Ale miejsca liczymy od pierwszego słupka, który jest 0% drogi. Odstępów jest ${fmtInt(N - 1)}, więc miejsce = 1 + ${fmtInt(N - 1)} × ${fmtNum(P_MAIN / 100, 2)} = ${fmtNum(R90.place, 2)} — odrobinę za ${ord(L90)} słupkiem.`,
      };
    return {
      truthText,
      verdict: 'daleko',
      comment:
        a === 'za'
          ? `Za daleko w prawo: za ${ord(L90 + 1)} słupkiem ${verbFor(N - L90 - 1, 'został', 'zostały', 'zostało')} ${fmtCount(N - L90 - 1, 'pomiar', 'pomiary', 'pomiarów')}, czyli mniej niż ${fmtInt(100 - P_MAIN)}%. Przepis: miejsce = 1 + ${fmtInt(N - 1)} × ${fmtNum(P_MAIN / 100, 2)} = ${fmtNum(R90.place, 2)}.`
          : `Za daleko w lewo: za ${ord(L90 - 1)} słupkiem ${verbFor(N - L90 + 1, 'stoi', 'stoją', 'stoi')} jeszcze ${fmtCount(N - L90 + 1, 'pomiar', 'pomiary', 'pomiarów')}, a ma zostać ${fmtInt(100 - P_MAIN)}%. Przepis: miejsce = 1 + ${fmtInt(N - 1)} × ${fmtNum(P_MAIN / 100, 2)} = ${fmtNum(R90.place, 2)}.`,
    };
  },
  samples: { correct: 'miedzy', wrong: 'pod' },
};

const TOP_BEHIND = expectedBehind(N_SMALL, P_TOP);
const behindText = (v: number): string => `${fmtNum(v, 1)} ${plural(v, 'pomiar', 'pomiary', 'pomiarów', 'pomiaru')}`;

const predictP99: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_P99,
  title: `ile pomiarów stoi za ${pName(P_TOP)}`,
  prompt: `Bierzemy ${pomiarow(N_SMALL)} z generatora i liczymy ${pName(P_TOP)}. Z definicji powyżej ${pName(P_TOP)} leży ${fmtInt(100 - P_TOP)}% pomiarów.\n\n**Ile pomiarów powinno stać za ${pName(P_TOP)} przy ${pomiarowLoc(N_SMALL)}?** Możesz wpisać ułamek.`,
  input: { type: 'number', min: 0, max: 5, step: 0.5, format: behindText },
  hints: [
    `W kroku ${krok('p95')} za ${pName(P_HIGH)} z ${fmtInt(N)} pomiarów stał ${fmtInt(expectedBehind(N, P_HIGH))} pomiar: ${fmtInt(100 - P_HIGH)}% z ${fmtInt(N)}. Zrób to samo dla ${fmtInt(100 - P_TOP)}% z ${fmtInt(N_SMALL)}.`,
    `pomiary za percentylem = liczba × (100 − p) / 100. Nie zaokrąglaj wyniku do całego pomiaru.`,
    `${fmtInt(N_SMALL)} × (100 − ${fmtInt(P_TOP)}) / 100 = ${fmtNum(TOP_BEHIND, 2)}. To mniej niż jeden pomiar.`,
  ],
  explanation: `Za ${pName(P_TOP)} z ${pomiarowGenText(N_SMALL)} powinno stać ${behindText(TOP_BEHIND)}. Cały pomiar to już ${fmtNum(100 / N_SMALL, 1)}% danych, więc ${pName(P_TOP)} wypada między dwoma największymi pomiarami.`,
  reveal(answer, state) {
    const s = state as State;
    const v = Number(answer);
    const sorted = sampleSorted(s);
    const r = readInterp(sorted, P_TOP);
    const truthText = `${fmtInt(N_SMALL)} × ${fmtInt(100 - P_TOP)} / 100 = ${fmtNum(TOP_BEHIND, 2)} pomiaru`;
    const top = `${ms(r.lo, 1)} i ${ms(r.hi, 1)}`;
    if (Math.abs(v - TOP_BEHIND) < 1e-9)
      return { truthText, verdict: 'trafione', comment: `Tak: mniej niż jeden pomiar. Dlatego ${pName(P_TOP)} leży między dwoma największymi pomiarami (${top}) i tylko od nich zależy.` };
    if (Math.abs(v - 1) < 1e-9)
      return {
        truthText,
        verdict: 'blisko',
        comment: `To najczęstsza odpowiedź: „za percentylem zawsze ktoś stoi”. Na scenie rzeczywiście nad linią stoi jeden pomiar, największy. Ale jeden pomiar z ${fmtInt(N_SMALL)} to ${fmtNum(100 / N_SMALL, 1)}%, a nie ${fmtInt(100 - P_TOP)}%. Definicja wymaga pół pomiaru, więc ${pName(P_TOP)} trzeba szukać między dwoma największymi (${top}).`,
      };
    if (Math.abs(v - TOP_BEHIND) <= 0.5 + 1e-9)
      return { truthText, verdict: 'blisko', comment: `Blisko, ale nie zero: ${fmtInt(100 - P_TOP)}% z ${fmtInt(N_SMALL)} to pół pomiaru. Dlatego ${pName(P_TOP)} leży między dwoma największymi pomiarami (${top}), a nie na największym.` };
    return { truthText, verdict: 'daleko', comment: `Za dużo: ${fmtInt(100 - P_TOP)}% z ${fmtInt(N_SMALL)} to pół pomiaru. Tyle samo, ile w kroku ${krok('p95')}: liczba × (100 − p) / 100.` };
  },
  samples: { correct: TOP_BEHIND, wrong: 1 },
};

// ───────────────────────────── kroki ─────────────────────────────

const BELOW_MEAN = SORTED.filter((v) => v < MEAN).length;
const MEAN_IF_DOUBLE = (SUM + MAX) / N;

/** Najdłuższa seria równych wartości w szeregu: wartość, pierwsze i ostatnie miejsce. */
const RUN = (() => {
  let best = { v: SORTED[0], a: 1, b: 1 };
  let a = 0;
  for (let k = 1; k <= N; k++) {
    if (k === N || SORTED[k] !== SORTED[a]) {
      if (k - a > best.b - best.a + 1) best = { v: SORTED[a], a: a + 1, b: k };
      a = k;
    }
  }
  return best;
})();

const steps: Array<Step<State>> = [
  {
    id: 'zapis',
    title: 'Pomiary w kolejności zapisu',
    what: `Na scenie stoi ${pomiarow(N)} czasu klatki z jednej minuty w Arenie, w kolejności, w jakiej trafiły do logu: pierwszy słupek z lewej to pierwszy pomiar. Wysokość słupka to czas klatki w milisekundach. Ciągła pozioma linia to [[średnia]] (mean) wszystkich pomiarów.`,
    why: `W tej kolejności nic nie widać: długie klatki są rozrzucone po całej minucie. Średnia leży wyżej niż ${fmtCount(BELOW_MEAN, 'słupek', 'słupki', 'słupków')} z ${fmtInt(N)}, bo ciągną ją dwa najwyższe pomiary: ${ms(SORTED[N - 2])} i ${ms(MAX)}. Gracz czuje właśnie takie chwile, ale ze średniej nie da się odczytać, jak często się zdarzają. Żeby to zobaczyć, ustawimy pomiary od najmniejszego.`,
    formulas: () => [
      {
        result: term('średnia', MEAN, 2, 'srednia'),
        expr: [{ label: 'suma wszystkich pomiarów', value: SUM, text: fmtInt(SUM), tag: 'pomiary' }, '/', countTerm(N)],
      },
    ],
    apply: (s) => ({ ...s, phase: 'zapis' }),
  },
  {
    id: 'szereg',
    title: 'Szereg',
    what: `Przestawiamy słupki od najmniejszego do największego. Pod każdym stoi teraz jego miejsce w szeregu: najkrótsza klatka (${ms(MIN)}) ma miejsce ${fmtInt(1)}, najdłuższa (${ms(MAX)}) — miejsce ${fmtInt(N)}. Równe wartości stoją obok siebie, na przykład ${ms(RUN.v)} na miejscach od ${fmtInt(RUN.a)} do ${fmtInt(RUN.b)}.`,
    why: `Wszystkie miary tej lekcji czyta się z miejsca w szeregu, a nie z kolejności zapisu. Pytanie „ile pomiarów jest krótszych od tego?” ma teraz prostą odpowiedź: tyle, ile słupków stoi z lewej. Najpierw znajdziemy środek szeregu.`,
    apply: (s) => ({ ...s, phase: 'szereg' }),
    animate: {
      duration: 3,
      lead: 'Przestawiamy słupki od najmniejszego do największego.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : crossfade(view(prev, env), view(next, env), phaseOf(t, 0, 1))),
    },
  },
  {
    id: 'mediana',
    title: 'Mediana',
    what: `Szukamy środka szeregu. Przy ${pomiarowLoc(N)} wypada on na miejscu ${fmtNum(MED.place, 2)}, ${MED.frac === 0 ? `czyli dokładnie na ${ord(MED.left)} pomiarze: ${ms(MED.value)}.` : `czyli w połowie drogi między ${ord(MED.left)} a ${ord(MED.left + 1)} pomiarem. Bierzemy średnią z tych dwóch: ${ms(MED.value)}.`} To [[mediana]] (median). Pomarańczowe słupki leżą nad przerywaną linią: jest ich ${fmtInt(countAbove(SORTED, MED.value))}, tyle samo co pod nią.`,
    why: `Mediana to „typowa klatka”: połowa pomiarów jest krótsza, połowa dłuższa. Dwa najdłuższe pomiary jej nie ruszają. Gdyby najdłuższa klatka trwała dwa razy dłużej (${ms(2 * MAX)}), mediana dalej wynosiłaby ${ms(MED.value)}, a średnia urosłaby z ${ms(MEAN)} do ${ms(MEAN_IF_DOUBLE)}.\n\nMediana dzieli szereg na pół. Gracz pyta jednak o najgorsze chwile, więc w następnym kroku podzielimy szereg w innym miejscu: tak, żeby z prawej zostało ${fmtInt(100 - P_MAIN)}%.`,
    formulas: () => [
      { result: term('miejsce mediany', MED.place), expr: ['(', countTerm(N), '+', '1', ')', '/', '2'] },
      {
        result: term('mediana', MED.value, 2, 'mediana'),
        expr: ['(', term(`${ord(MED.left)} pomiar`, MED.lo, 1, `m${MED.left}`), '+', term(`${ord(MED.left + 1)} pomiar`, MED.hi, 1, `m${MED.left + 1}`), ')', '/', '2'],
        note: `Pomiarów pod medianą: ${fmtInt(N - countAbove(SORTED, MED.value))}, nad nią: ${fmtInt(countAbove(SORTED, MED.value))}.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'mediana' }),
  },
  {
    id: 'p90',
    title: 'Percentyl',
    predict: predictP90,
    what: `Przepis na miejsce: miejsce = 1 + (liczba − 1) × p / 100 = 1 + ${fmtInt(N - 1)} × ${fmtNum(P_MAIN / 100, 2)} = ${fmtNum(R90.place, 2)}. Część całkowita to ${ord(R90.left)} pomiar (${ms(R90.lo)}). Ułamek ${fmtNum(R90.frac, 2)} mówi, jaką część odstępu do ${ord(R90.left + 1)} pomiaru (${ms(R90.hi)}) dołożyć. Na scenie: drabinka między tymi słupkami i kropka na ${fmtNum(R90.frac, 2)} jej wysokości. Wynik, ${ms(R90.value)}, to ${fmtInt(P_MAIN)}. [[percentyl]] (percentile), w skrócie ${pName(P_MAIN)}.`,
    why: `Przepis działa dla każdego p: pierwszy pomiar to 0% drogi, ostatni 100%, a między nimi jest ${fmtInt(N - 1)} równych odstępów. Dokładanie części odstępu to interpolacja liniowa (linear interpolation). Ten sam punkt zapisany ułamkiem zamiast procentem to [[kwantyl]] (quantile) ${fmtNum(P_MAIN / 100, 2)}. Tak liczą numpy, pandas i BigQuery (\`PERCENTILE_CONT\`).\n\nZa ${pName(P_MAIN)} ${verbFor(countAbove(SORTED, R90.value), 'stoi', 'stoją', 'stoi')} ${pomiarow(countAbove(SORTED, R90.value))}, pomarańczowe: ${fmtInt(100 - P_MAIN)}% z ${fmtInt(N)}. Teraz tym samym przepisem podzielimy szereg na cztery części.`,
    formulas: () => [placeFormula(N, P_MAIN, R90), valueFormula(R90, pName(P_MAIN))],
    apply: (s) => ({ ...s, phase: 'p90' }),
  },
  {
    id: 'kwartyle',
    title: 'Kwartyle',
    what: `Ten sam przepis dla p = ${fmtInt(P_Q1)} i p = ${fmtInt(P_Q3)}. ${pName(P_Q1)}: miejsce ${fmtNum(R25.place, 2)}, czyli ${ms(R25.lo)} + ${fmtNum(R25.frac, 2)} odstępu do ${ms(R25.hi)} = ${ms(R25.value)}. ${pName(P_Q3)}: miejsce ${fmtNum(R75.place, 2)}, czyli ${ms(R75.lo)} + ${fmtNum(R75.frac, 2)} odstępu do ${ms(R75.hi)} = ${ms(R75.value)}. Razem z medianą to trzy [[kwartyl|kwartyle]] (quartiles): pierwszy, drugi (mediana) i trzeci.`,
    why: (() => {
      const parts = [
        SORTED.filter((v) => v < R25.value).length,
        SORTED.filter((v) => v > R25.value && v < MED.value).length,
        SORTED.filter((v) => v > MED.value && v < R75.value).length,
        SORTED.filter((v) => v > R75.value).length,
      ];
      const equal = parts.every((x) => x === parts[0]);
      const left = R25.value - MIN;
      const right = MAX - R75.value;
      return `Trzy linie dzielą szereg na cztery części${equal ? `, w każdej ${pomiarow(parts[0])}` : `: ${parts.map((x) => fmtInt(x)).join(', ')} pomiarów`}. Liczebnie części są równe, ale na osi czasu nie: najkrótsza ćwiartka mieści się w ${ms(left)} (od ${ms(MIN)} do ${pName(P_Q1)}), najdłuższa rozciąga się na ${ms(right)} (od ${pName(P_Q3)} do ${ms(MAX)}). To ślad [[długi ogon|długiego ogona]]: rzadkie, bardzo długie klatki.\n\nZ kwartyli lekcja 1.4 zrobi rozstęp międzykwartylowy, a lekcja 1.6 — wykres pudełkowy. Teraz idziemy w drugą stronę: coraz wyżej, do najgorszych chwil.`;
    })(),
    formulas: () => [placeFormula(N, P_Q1, R25), valueFormula(R25, pName(P_Q1)), placeFormula(N, P_Q3, R75), valueFormula(R75, pName(P_Q3))],
    apply: (s) => ({ ...s, phase: 'kwartyle' }),
  },
  {
    id: 'p95',
    title: 'Wysoki percentyl',
    what: `Teraz ${pName(P_HIGH)}: miejsce ${fmtNum(R95.place, 2)}, czyli ${ms(R95.lo)} + ${fmtNum(R95.frac, 2)} odstępu do ${ms(R95.hi)} = ${ms(R95.value)}. Za nim ${verbFor(countAbove(SORTED, R95.value), 'stoi', 'stoją', 'stoi')} ${pomiarow(countAbove(SORTED, R95.value))}: pomarańczowy słupek ${ms(MAX)}.`,
    why: `Wysoki percentyl opisuje bardzo mało danych. ${pName(P_HIGH)} leży między ${ord(R95.left)} a ${ord(R95.left + 1)} pomiarem i tylko od nich zależy: pozostałe ${fmtCount(N - 2, 'pomiar', 'pomiary', 'pomiarów')} mogłyby być inne (byle nie dłuższe niż ${ms(R95.lo)}), a wynik by się nie zmienił. Im wyższy percentyl, tym mniej pomiarów za nim stoi. W następnym kroku sprawdzimy ${pName(P_TOP)} przy ${pomiarowLoc(N_SMALL)}.`,
    formulas: () => [placeFormula(N, P_HIGH, R95), valueFormula(R95, pName(P_HIGH)), behindFormula(N, P_HIGH)],
    apply: (s) => ({ ...s, phase: 'p95' }),
  },
  {
    id: 'p99',
    title: `${pName(P_TOP)} z ${pomiarowGenText(N_SMALL)}`,
    predict: predictP99,
    what: (s) => {
      const r = readInterp(sampleSorted(s), P_TOP);
      return `Scena przechodzi na ${pomiarow(N_SMALL)} z generatora świata (czas klatki z długim ogonem), już w szeregu. Miejsce ${pName(P_TOP)} = 1 + ${fmtInt(N_SMALL - 1)} × ${fmtNum(P_TOP / 100, 2)} = ${fmtNum(r.place, 2)}, czyli między ${ord(r.left)} a ${ord(r.left + 1)} pomiarem: ${ms(r.lo, 1)} + ${fmtNum(r.frac, 2)} odstępu do ${ms(r.hi, 1)} = ${ms(r.value)}. Z definicji za ${pName(P_TOP)} powinno stać ${behindText(TOP_BEHIND)} — mniej niż jeden.`;
    },
    why: (s) => {
      const sorted = sampleSorted(s);
      const r = readInterp(sorted, P_TOP);
      return `${pName(P_TOP)} z ${pomiarowGenText(N_SMALL)} zależy tylko od dwóch największych: ${ms(r.lo, 1)} i ${ms(r.hi, 1)}. Pozostałe ${fmtCount(N_SMALL - 2, 'pomiar', 'pomiary', 'pomiarów')} mogą się dowolnie zmieniać, byle żaden nie przekroczył ${ms(r.lo, 1)} — wynik się nie zmieni. Od największego pomiaru różni się o ${ms(r.hi - r.value)}. Percentyl, za którym nie stoi ani jeden cały pomiar, to w praktyce maksimum.\n\nCzy taki ${pName(P_TOP)} coś mówi o grze, czy tylko o tym jednym losowaniu? Sprawdzimy to, powtarzając losowanie wiele razy.`;
    },
    formulas: (s) => {
      const r = readInterp(sampleSorted(s), P_TOP);
      return [placeFormula(N_SMALL, P_TOP, r), valueFormula(r, pName(P_TOP)), behindFormula(N_SMALL, P_TOP)];
    },
    apply: (s) => ({ ...s, phase: 'p99' }),
  },
  {
    id: 'powtorki',
    title: `Powtórzmy pomiar ${fmtInt(REPEATS)} razy`,
    controls: [PARAM_N],
    what: (s) => {
      const cl = cloudsOf(s)!;
      const bm = band(cl.medians);
      const bh = band(cl.highs);
      const other = s.clouds!.big;
      const toggle =
        cl.n === N_SMALL
          ? `Przełącznik pod kartą zmienia liczbę pomiarów w jednym losowaniu na ${fmtInt(N_BIG)}.`
          : `Teraz w każdym losowaniu jest ${pomiarow(N_BIG)}: pas ${pName(P_TOP)} zwęża się do ${fmtFixed(band(other.highs).lo, 1)}–${ms(band(other.highs).hi, 1)}.`;
      return `Losujemy ${fmtInt(REPEATS)} razy po ${pomiarow(cl.n)} i z każdego losowania liczymy medianę oraz ${pName(P_TOP)}. Każdy wynik to jedna kropka: z lewej chmura median, z prawej chmura ${pName(P_TOP)}. Kolorowy pas obejmuje środkowe ${fmtInt(BAND)}% kropek, przerywana linia to prawda z generatora. W środkowych ${fmtInt(BAND)}% losowań mediana wypada między ${fmtFixed(bm.lo, 1)} a ${ms(bm.hi, 1)}, a ${pName(P_TOP)} — między ${fmtFixed(bh.lo, 1)} a ${ms(bh.hi, 1)}. ${toggle}`;
    },
    why: (s) => {
      const small = s.clouds!.small;
      const big = s.clouds!.big;
      const need = neededCount(K_BEHIND, P_TOP);
      return `Mediana zależy od środka szeregu, gdzie stoi dużo pomiarów, więc między losowaniami zmienia się mało. ${pName(P_TOP)} zależy od jednego–dwóch największych pomiarów i skacze razem z nimi.\n\nReguła: żeby za pXX stało co najmniej k pomiarów, potrzeba liczba ≥ k × 100 / (100 − XX). Dla ${pName(P_TOP)} i k = ${fmtInt(K_BEHIND)}: ${fmtInt(K_BEHIND)} × 100 / ${fmtInt(100 - P_TOP)} = ${fmtInt(need)} pomiarów. Przy ${pomiarowLoc(N_BIG)} pas ${pName(P_TOP)} ma ${ms(band(big.highs).width, 1)} szerokości, przy ${pomiarowLoc(N_SMALL)} — ${ms(band(small.highs).width, 1)}. Jak opisać taki rozrzut jednym przedziałem, pokaże lekcja 6.7.`;
    },
    formulas: (s) => {
      const need = neededCount(K_BEHIND, P_TOP);
      return [
        ...bandFormulas(cloudsOf(s)!, false),
        {
          result: term('potrzebna liczba pomiarów', need, 0),
          expr: [term('k (pomiary za percentylem)', K_BEHIND, 0), '×', '100', '/', '(', '100', '−', term('XX', P_TOP, 0), ')'],
        },
      ];
    },
    apply: (s, env) => {
      const r = env.rng(STREAM_REPEAT);
      const small = repeatStudy(r, REPEATS, N_SMALL);
      const big = repeatStudy(r, REPEATS, N_BIG);
      return { ...s, phase: 'powtorki', clouds: { small, big }, shownN: shownNOf(env) };
    },
    animate: {
      duration: 4.5,
      lead: (_s, env) => `Powtarzamy losowanie ${pomiarowGenText(shownNOf(env))} ${fmtInt(REPEATS)} razy i z każdego liczymy medianę oraz ${pName(P_TOP)}.`,
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const shown = Math.round(REPEATS * phaseOf(t, 0.15, 0.85));
        return crossfade(view(prev, env), cloudScene(next, shown, phaseOf(t, 0.8, 1)), phaseOf(t, 0, 0.25));
      },
    },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: `Wracamy do ${pomiarowGenText(N)} z Areny. Zwykle klatka trwa ${ms(MED.value)}: to mediana. W ${fmtInt(100 - P_MAIN)}% najgorszych chwil trwa co najmniej ${ms(R90.value)}: to ${pName(P_MAIN)}. Średnia (${ms(MEAN)}) nie odpowiada na żadne z tych pytań: leży wyżej niż typowa klatka i dużo niżej niż najgorsze chwile.`,
    why: (s) => {
      const bh = band(s.clouds!.small.highs);
      return `${pName(P_TOP)} z ${pomiarowGenText(N_SMALL)} to w praktyce największy pomiar: powinno za nim stać pół pomiaru, a w ${fmtInt(BAND)}% losowań wypada gdzieś między ${fmtFixed(bh.lo, 1)} a ${ms(bh.hi, 1)}. W raporcie podawaj go jako „maksimum z ${pomiarowGenText(N_SMALL)}”, nie jako ${pName(P_TOP)}. Uczciwe ${pName(P_TOP)} wymaga około ${fmtInt(neededCount(K_BEHIND, P_TOP))} pomiarów.\n\nJeszcze jedno: różne narzędzia liczą percentyl różnymi przepisami. Pokazuje to pierwsza pułapka.`;
    },
    formulas: () => [{ ...valueFormula(R90, pName(P_MAIN)), note: `Mediana: ${ms(MED.value)}. Za ${pName(P_MAIN)} stoją pomarańczowe słupki: ${fmtInt(countAbove(SORTED, R90.value))} z ${fmtInt(N)}.` }],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.2: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '1.2',
  title: 'Jak długo trwa klatka w najgorszych chwilach?',
  part: 1,
  level: 'rdzeń',
  requires: ['0.1', '1.1'],
  defaultSeed: DEFAULT_SEED_1_2,
  question: `W jednej minucie sesji w Arenie zapisano ${pomiarow(N)} czasu klatki. Średnia wychodzi **${ms(MEAN)}**, ale gracz zgłasza „szarpanie”. Jaki czas klatki gracz ma zwykle, a jaki w ${fmtInt(100 - P_MAIN)}% najgorszych chwil? I czy z ${pomiarowGenText(N_SMALL)} da się uczciwie podać ${pName(P_TOP)}, czyli czas klatki, którego nie przekracza ${fmtInt(P_TOP)}% pomiarów?`,
  params: [
    {
      id: PARAM_N,
      label: 'Pomiarów w jednym losowaniu',
      help: 'Ile pomiarów czasu klatki ma każde z powtórzeń.',
      kind: 'choice',
      default: String(N_SMALL),
      options: [
        { value: String(N_SMALL), label: pomiarow(N_SMALL) },
        { value: String(N_BIG), label: pomiarow(N_BIG) },
      ],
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

/** Do testów: wartości kroków ze stałego zestawu. */
export const STEP_VALUES = { MEAN, MED, R90, R25, R75, R95 };
