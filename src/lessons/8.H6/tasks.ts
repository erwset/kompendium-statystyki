/**
 * Lekcja 8.H6 — zadania: trzy stałe (policz ręcznie, znajdź błąd, złam wymienialność sesji), predykcja „48 sesji”, kolejność.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { OrderTask, PredictTask, Task } from '../../engine/types';
import { densityMapComparison } from '../../stats/htest';
import { Rng } from '../../stats/rng';
import {
  ALPHA, DAY, EVENING, EVENING_BEFORE, GAL, LESSON_SEED, N_GROUP, RESAMPLES, STREAM_TASK3, STREAM_TASK4, T3_SHUFFLES, T3_THRESHOLD, T3_VALUES, T3_WORLDS, T4_SESSIONS, T4_SHIFT,
  T4_WORLDS, exact, eveningRates, t4Truth, tvBetween, verdictOf, ZONE_IDS,
} from './model';
import { TASK_BAR_CAM, barChart } from './scene';

// ───────────────────────────── stałe 1: policz ręcznie ─────────────────────────────

export const T1_BEFORE = [[6, 3, 1], [4, 5, 1]];
export const T1_AFTER = [[3, 3, 4], [5, 2, 3]];
const T1_ZONES = ['Hol', 'Galeria', 'Taras'];
const sum3 = (g: number[][]): number[] => [0, 1, 2].map((k) => g[0][k] + g[1][k]);
const T1_SB = sum3(T1_BEFORE);
const T1_SA = sum3(T1_AFTER);
const T1_N = T1_SB.reduce((a, b) => a + b, 0);
const pctOf = (v: number): number => (100 * v) / T1_N;
const T1_ABS = T1_SA.map((v, k) => Math.abs(pctOf(v) - pctOf(T1_SB[k])));
const T1_SUM = T1_ABS.reduce((a, b) => a + b, 0);
const T1_RESULT = densityMapComparison(T1_BEFORE, T1_AFTER, { rng: new Rng(1), resamples: 0 });
const T1_ANSWER = 100 * T1_RESULT.statistic;
/** Wszystkie podziały 4 sesji na 2 i 2: ile daje przesunięty ruch co najmniej taki jak nasz. */
const T1_SPLITS = (() => {
  const all = [...T1_BEFORE, ...T1_AFTER];
  let n = 0;
  let ext = 0;
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
    n++;
    const before = [all[a], all[b]];
    const after = all.filter((_, i) => i !== a && i !== b);
    if (100 * tvBetween(before, after) >= T1_ANSWER - 1e-9) ext++;
  }
  return { n, ext };
})();
const tuple = (r: number[]): string => `(${r.map((v) => fmtInt(v)).join(', ')})`;

const byHand = byHandTask({
  id: '8.H6-z1',
  prompt: `Cztery sesje po ${fmtInt(T1_N / 2)} próbek w strefach ${fmtList(T1_ZONES)}. Przed: ${tuple(T1_BEFORE[0])} i ${tuple(T1_BEFORE[1])}; po: ${tuple(T1_AFTER[0])} i ${tuple(T1_AFTER[1])}. **Policz przesunięty ruch** (w %).`,
  result: T1_RESULT,
  answer: T1_ANSWER,
  digits: 1,
  tolerance: 0.5,
  unit: '%',
  solution: [
    `Przed: ${tuple(T1_SB)} / ${fmtInt(T1_N)} → ${T1_SB.map((v) => fmtInt(pctOf(v))).join(' / ')}%; po: ${tuple(T1_SA)} / ${fmtInt(T1_N)} → ${T1_SA.map((v) => fmtInt(pctOf(v))).join(' / ')}%.`,
    `|różnice|: ${T1_ABS.map((v) => fmtInt(v)).join(' + ')} = ${fmtInt(T1_SUM)} pp.`,
    `przesunięty ruch = połowa sumy |udział po − udział przed| = 0,5 × ${fmtInt(T1_SUM)} = ${fmtInt(T1_ANSWER)}%.`,
  ],
  mistakes: [
    { value: T1_SUM, message: 'To suma |różnic|. Każdy przeniesiony procent policzyłeś dwa razy: raz tam, skąd ubył, raz tam, gdzie przybył — weź połowę.' },
    { value: T1_SUM / 3, message: 'To średnia |różnic| na strefę. Miara to połowa SUMY różnic, a nie ich średnia.' },
  ],
  hints: [
    'Najpierw zamień obie grupy na udziały stref (dodaj próbki obu sesji grupy).',
    `Różnice udziałów (po − przed) w wartościach bezwzględnych: ${fmtList(T1_ABS.map((v) => `${fmtInt(v)} pp`))}.`,
    `${T1_ABS.map((v) => fmtInt(v)).join(' + ')} = ${fmtInt(T1_SUM)}; połowa: 0,5 × ${fmtInt(T1_SUM)} = ${fmtInt(T1_ANSWER)}%.`,
  ],
  explanation: `Podziałów ${fmtInt(T1_BEFORE.length + T1_AFTER.length)} sesji na ${fmtInt(T1_BEFORE.length)} i ${fmtInt(T1_AFTER.length)} jest ${fmtInt(T1_SPLITS.n)}; ${fmtInt(T1_SPLITS.ext)} z nich (nasz i lustrzany) dają co najmniej ${fmtInt(T1_ANSWER)}%, więc p = ${fmtInt(T1_SPLITS.ext)} / ${fmtInt(T1_SPLITS.n)} = ${fmtFixed(T1_SPLITS.ext / T1_SPLITS.n, 2)}. Z czterech sesji nic nie wykażemy, choć mapa „wygląda” inaczej.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E = exact();
const galUnc = E.zoneUnc[GAL] / E.splits;
const galMax = E.zoneMax[GAL] / E.splits;
const findError = findErrorTask({
  id: '8.H6-z2',
  context: 'Notatka analityka po porównaniu map Tarasu przed i po przebudowie:',
  segments: [
    { text: `Tasowałem próbki pozycji między przed i po, wszystkie ${fmtInt(2 * N_GROUP * 60)} sztuk.`, isError: true, why: 'Próbki jednej sesji nie są niezależne — to jeden gracz z jego upodobaniami. Tasować trzeba całe sesje; tasowanie próbek daje fałszywie małe p.' },
    { text: 'Każda sesja ma tyle samo próbek, więc udział z sumy to średnia udziałów sesji.', isError: false, why: 'Prawda: przy równych sesjach suma próbek grupy podzielona przez wszystkie próbki równa się średniej z udziałów sesji.' },
    { text: `Galeria ma p = ${fmtFixed(galUnc, 4)}, więc tam zmiana jest pewna.`, isError: true, why: `To p bez poprawki, a stref testowano sześć. Z poprawką maksimum Galeria ma p = ${fmtFixed(galMax, 4)} — wciąż istotne, ale w raporcie musi stać liczba poprawiona. „Pewna” to też za dużo: p nie jest szansą na zmianę.` },
    { text: 'Próg skupiska 1 pp ustaliłem przed policzeniem mapy.', isError: false, why: 'Dobrze: próg wybrany po obejrzeniu mapy pozwoliłby „dopasować” skupisko do danych.' },
  ],
  correctReasoning: 'Tasujemy całe sesje (jednostka analizy), a dla stref podajemy p z poprawką maksimum z tych samych podziałów.',
  hints: ['Zapytaj, co tu jest niezależną obserwacją.', 'Policz, ile stref testowano naraz.', 'Które p uwzględnia wiele porównań?'],
  explanation: 'Dwa błędy: jednostką tasowania musi być sesja, a p strefy musi być poprawione na sześć porównań.',
});

// ───────────────────────────── stałe 3: złam wymienialność ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.H6-z3',
  title: 'Złam wymienialność sesji',
  prompt: `Build nic nie zmienia, ale wieczorni gracze częściej chodzą do Areny (${fmtInt(EVENING[ZONE_IDS.indexOf('arena')])}% czasu zamiast ${fmtInt(DAY[ZONE_IDS.indexOf('arena')])}%). Przed wdrożeniem wieczorna jest ${fmtPct(EVENING_BEFORE)} sesji; suwak ustawia ten udział po wdrożeniu. **Znajdź najmniejszy udział, przy którym test fałszywie ogłasza przesunięcie ruchu w więcej niż ${fmtPct(T3_THRESHOLD)} światów.**`,
  intro: `Każde ustawienie to ${fmtInt(T3_WORLDS)} światów po ${fmtInt(N_GROUP)} + ${fmtInt(N_GROUP)} sesji na tych samych liczbach losowych; test: tasowanie sesji (${fmtInt(T3_SHUFFLES)} tasowań, alarm przy p ≤ ${fmtPct(ALPHA)}).`,
  param: { id: 'wieczor', label: 'sesje wieczorne po wdrożeniu', values: T3_VALUES, format: (v) => `${fmtInt(v)}%` },
  rates: (env) => eveningRates(env.rng(STREAM_TASK3)),
  threshold: T3_THRESHOLD,
  pick: 'smallest',
  expected: 90,
  worlds: T3_WORLDS,
  rateName: 'fałszywe alarmy',
  hints: [
    `Przy ${fmtPct(EVENING_BEFORE)} skład obu okresów jest ten sam — test myli się w ok. ${fmtPct(ALPHA)} światów.`,
    'Inny skład to inne upodobania: więcej sesji wieczornych po wdrożeniu daje więcej Areny, choć build nic nie zmienił.',
    `Przesuwaj suwak od najmniejszego udziału w górę; odsetek rośnie z udziałem, a próg przekracza dopiero jedno z ustawień między ${fmtInt(T3_VALUES[3])}% a ${fmtInt(T3_VALUES[5])}%.`,
  ],
  explanation: 'Tasowanie zakłada, że sesja „przed” mogłaby być sesją „po”. Gdy po wdrożeniu zmienia się skład sesji (pora dnia, sprzęt), mapy różnią się bez udziału buildu: test słusznie wykrywa różnicę map, ale przypisanie jej buildowi jest błędem. Przed wnioskiem sprawdź skład obu okresów.',
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };

// ───────────────────────────── predykcja: 48 sesji ─────────────────────────────

const t4Memo = new Map<number, { big: number; small: number }>();
const t4For = (seed: number, rng: () => Rng): { big: number; small: number } => {
  let t = t4Memo.get(seed);
  if (!t) {
    t = t4Truth(rng());
    t4Memo.set(seed, t);
  }
  return t;
};
const T4_DEFAULT = (() => {
  const env = makeEnv(LESSON_SEED, {});
  return t4For(env.seed, () => env.rng(STREAM_TASK4));
})();

/** Przesunięty ruch z kroków (12 sesji, jedno losowanie) — kotwica użytkownika, nazwana pomyłka „miara się nie zmienia”. */
export const LESSON_PCT = (100 * exact().obsJ) / exact().groupTotal;
/** Trafienie ±0,6 pp; nazwane pomyłki ±0,5 pp sprawdzane przed trafieniem. */
export const T4_HIT = 0.6;
const T4_NAMED_TOL = 0.5;

const predict48: PredictTask = {
  kind: 'predykcja',
  id: '8.H6-z4',
  title: 'Więcej sesji, ta sama zmiana',
  prompt: `Ta sama prawdziwa zmiana (${fmtInt(T4_SHIFT)} pp z Galerii na Taras), ale ${fmtInt(T4_SESSIONS)} sesji na grupę zamiast ${fmtInt(N_GROUP)}. **Jaki średnio przesunięty ruch zmierzymy?** Wpisz liczbę w procentach.`,
  input: { type: 'number', min: 0, max: 50, step: 0.1, unit: '%', format: (v) => `${fmtFixed(v, 1)}%` },
  hints: [
    'Miara zbiera prawdziwą zmianę i szum; zastanów się, co dzieje się z szumem przy większej liczbie sesji.',
    'Szum maleje z liczbą sesji, ale wartość bezwzględna nie pozwala mu spaść do zera.',
    `Wynik leży powyżej prawdziwych ${fmtInt(T4_SHIFT)}%, ale niżej niż przy ${fmtInt(N_GROUP)} sesjach.`,
  ],
  explanation: 'Przy czterokrotnie większej liczbie sesji szum maleje mniej więcej o połowę, ale nie znika: miara wciąż jest trochę wyższa niż prawdziwa zmiana.',
  reveal: (answer, _state, env) => {
    const t = t4For(env.seed, () => env.rng(STREAM_TASK4));
    const g = Number(answer);
    const near = (v: number): boolean => Math.abs(g - v) <= T4_NAMED_TOL;
    const verdict = [LESSON_PCT, t.small, T4_SHIFT].some(near) ? 'daleko' : verdictOf(g, t.big, T4_HIT, 2.5, []);
    const comment = near(LESSON_PCT)
      ? 'Miara się zmienia: szum maleje z liczbą sesji, ale nie znika.'
      : near(t.small)
        ? `To średni wynik przy ${fmtInt(N_GROUP)} sesjach. Miara się zmienia: przy ${fmtInt(T4_SESSIONS)} sesjach szum jest mniejszy.`
        : near(T4_SHIFT)
          ? `Prawda to ${fmtInt(T4_SHIFT)} pp, ale więcej danych nie usuwa szumu do zera — wciąż dokłada.`
          : `Średnio ${fmtFixed(t.big, 1)}% (przy ${fmtInt(N_GROUP)} sesjach średnio ${fmtFixed(t.small, 1)}%; nasze ${fmtFixed(LESSON_PCT, 1)}% z kroków to jedno losowanie): szum maleje, ale nie znika.`;
    return { truthText: `w ${fmtInt(T4_WORLDS)} światach średnio ${fmtFixed(t.big, 1)}%`, verdict, comment };
  },
  demo: {
    params: [],
    intro: `Akcja „${fmtInt(T4_WORLDS)} światów” losuje nowe światy z tą zmianą i liczy średni przesunięty ruch przy ${fmtInt(N_GROUP)} i ${fmtInt(T4_SESSIONS)} sesjach.`,
    init: () => ({ res: null as { big: number; small: number } | null }),
    view: (s: { res: { big: number; small: number } | null }) => ({
      camera: TASK_BAR_CAM,
      actors: barChart(
        [
          { key: 'prawda', name: 'prawdziwa zmiana', value: T4_SHIFT, color: 'neutral' },
          { key: 'male', name: `${fmtInt(N_GROUP)} sesji`, value: s.res ? s.res.small : null, color: 'orange' },
          { key: 'duze', name: `${fmtInt(T4_SESSIONS)} sesji`, value: s.res ? s.res.big : null, color: 'orange' },
        ],
        { max: 25, title: s.res ? `średni przesunięty ruch, ${fmtInt(T4_WORLDS)} światów` : 'średni przesunięty ruch: uruchom akcję' },
      ),
      caption: 'Prawdziwa zmiana i średni przesunięty ruch przy dwóch liczbach sesji.',
    }),
    actions: [
      {
        id: 'swiaty',
        label: `${fmtInt(T4_WORLDS)} światów`,
        run: function* (s: { res: { big: number; small: number } | null }, env) {
          return { ...s, res: t4For(env.seed, () => env.rng(STREAM_TASK4)) };
        },
      },
    ],
  },
  samples: { correct: Math.round(10 * T4_DEFAULT.big) / 10, wrong: T4_SHIFT },
};

// ───────────────────────────── kolejność ─────────────────────────────

const order: OrderTask = {
  kind: 'kolejnosc',
  id: '8.H6-z5',
  title: 'Algorytm porównania map',
  prompt: 'Ułóż kroki porównania dwóch map gęstości we właściwej kolejności.',
  items: [
    { id: 'zlicz', text: 'Zlicz próbki w strefach dla każdej sesji.', why: 'Sesja jest jednostką: potrzebujemy jej własnej mapy, żeby móc ją potem tasować w całości.' },
    { id: 'udzialy', text: 'Zamień grupy na mapy udziałów.', why: 'Udziały dają się porównać przy różnej liczbie i długości sesji.' },
    { id: 'miara', text: 'Policz przesunięty ruch.', why: 'Jedna liczba na całą mapę — jeden test zamiast wielu.' },
    { id: 'tasuj', text: 'Potasuj całe sesje między przed i po, licząc miarę za każdym razem.', why: 'Tak powstaje świat bez zmiany z prawdziwym szumem między graczami.' },
    { id: 'p', text: 'Policz p jako odsetek tasowań co najmniej tak skrajnych.', why: 'Porównujemy wynik z poziomem szumu: (skrajne + 1) / (tasowania + 1).' },
    { id: 'strefy', text: 'Dla stref policz p z poprawką maksimum z tych samych tasowań.', why: 'Sześć stref to sześć testów; maksimum chroni całą mapę naraz.' },
    { id: 'raport', text: 'Podaj miarę, szum z tasowań i różnice w strefach.', why: 'Sama miara jest zawyżona przez szum; czytelnik potrzebuje też, gdzie i o ile się zmieniło.' },
  ],
  hints: ['Zacznij od tego, co jest jednostką analizy.', 'Miarę liczymy na danych, zanim zaczniemy tasować.', `Poprawka dla stref korzysta z tych samych ${fmtInt(RESAMPLES)} tasowań co p zbiorcze, więc idzie po nim.`],
  explanation: 'Najpierw dane na poziomie sesji, potem mapa i miara, potem świat bez zmiany z tasowania sesji, wartość p, poprawka dla stref i raport z liczbami.',
  samples: { correct: ['zlicz', 'udzialy', 'miara', 'tasuj', 'p', 'strefy', 'raport'], wrong: ['udzialy', 'zlicz', 'miara', 'tasuj', 'p', 'strefy', 'raport'] },
};

export const extraTasks: Task[] = [predict48, order];
export const TASK_ORDER = ['8.H6-z1', '8.H6-z2', '8.H6-z3', '8.H6-z4', '8.H6-z5'];
