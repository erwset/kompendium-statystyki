/**
 * Lekcja 8.B9 — zadania: trzy stałe (fabryki szablonu karty) + dobierz metodę i wybór (regresja kwantylowa).
 * Liczby zadań liczone tutaj z danych zadań (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, MethodTask, Task } from '../../engine/types';
import { makeResult } from '../../stats/htest';
import { ALPHA, BUILDS, P, REQ_MS, TAIL_BOOT, TAIL_N, TAIL_THRESHOLD, TAIL_WORLDS, placeOf, tailRatesFor } from './model';

const list = (xs: readonly number[]): string => xs.map((x) => fmtFixed(x, 1)).join('; ');

// ───────────────────────────── stałe 1: policz różnicę p95 ręcznie ─────────────────────────────

export const Z1_N = 50;
export const Z1_FIRST = 45;
export const Z1_BEFORE = [24.6, 25.1, 25.8, 26.8, 27.5, 28.9] as const;
export const Z1_AFTER = [26.3, 27.1, 28.0, 29.6, 31.2, 33.0] as const;
const z1Place = placeOf(Z1_N);
/** Percentyl z interpolacją na miejscu `place` (od 1) z wierszy od Z1_FIRST. */
const at = (xs: readonly number[], place: number): number => {
  const k = Math.floor(place);
  const f = place - k;
  return xs[k - Z1_FIRST] + f * (xs[k + 1 - Z1_FIRST] - xs[k - Z1_FIRST]);
};
const z1k = Math.floor(z1Place);
const z1f = z1Place - z1k;
const z1B = at(Z1_BEFORE, z1Place);
const z1A = at(Z1_AFTER, z1Place);
export const Z1_ANSWER = Math.round((z1A - z1B) * 100) / 100;
const z1Low = Z1_AFTER[z1k - Z1_FIRST] - Z1_BEFORE[z1k - Z1_FIRST];
const z1High = Z1_AFTER[z1k + 1 - Z1_FIRST] - Z1_BEFORE[z1k + 1 - Z1_FIRST];
const z1Half = at(Z1_AFTER, z1k + 0.5) - at(Z1_BEFORE, z1k + 0.5);

const byHand = byHandTask({
  id: '8.B9-z1',
  title: 'Różnica p95 ręcznie',
  prompt: `Po ${fmtInt(Z1_N)} sesji w grupie. Posortowane sesje nr ${fmtInt(Z1_FIRST)}–${fmtInt(Z1_FIRST + Z1_BEFORE.length - 1)} — przed: ${list(Z1_BEFORE)} ms; po: ${list(Z1_AFTER)} ms. Ile wynosi różnica p95 (po − przed) liczona interpolacją jak w lekcji o percentylach? Podaj wynik z dwoma miejscami po przecinku.`,
  result: makeResult({ test: 'percentile-diff', name: 'różnica p95', statistic: Z1_ANSWER, statisticName: 'różnica p95', pValue: NaN }),
  digits: 2,
  tolerance: 0.01,
  unit: 'ms',
  solution: [
    `Miejsce p95 = 1 + (liczba sesji − 1) × 0,95 = 1 + ${fmtInt(Z1_N - 1)} × 0,95 = ${fmtNum(z1Place, 2)}: między ${fmtInt(z1k)}. a ${fmtInt(z1k + 1)}. sesją, ${fmtNum(z1f, 2)} drogi dalej.`,
    `Przed: ${fmtFixed(Z1_BEFORE[z1k - Z1_FIRST], 1)} + ${fmtNum(z1f, 2)} × (${fmtFixed(Z1_BEFORE[z1k + 1 - Z1_FIRST], 1)} − ${fmtFixed(Z1_BEFORE[z1k - Z1_FIRST], 1)}) = ${fmtFixed(z1B, 2)} ms.`,
    `Po: ${fmtFixed(Z1_AFTER[z1k - Z1_FIRST], 1)} + ${fmtNum(z1f, 2)} × (${fmtFixed(Z1_AFTER[z1k + 1 - Z1_FIRST], 1)} − ${fmtFixed(Z1_AFTER[z1k - Z1_FIRST], 1)}) = ${fmtFixed(z1A, 2)} ms.`,
    `Różnica = ${fmtFixed(z1A, 2)} − ${fmtFixed(z1B, 2)} = ${fmtFixed(Z1_ANSWER, 2)} ms.`,
  ],
  mistakes: [
    { value: z1Half, message: `Ta liczba to albo miejsce ${fmtNum(z1k + 0.5, 1)} zamiast ${fmtNum(z1Place, 2)} (ułamek drogi to ${fmtNum(z1f, 2)}, nie połowa), albo wynik zaokrąglony do jednego miejsca. Policz miejsce dokładnie i podaj różnicę z dwoma miejscami po przecinku.` },
    { value: z1Low, message: `To różnica samych ${fmtInt(z1k)}. sesji. Miejsce p95 leży dalej — między ${fmtInt(z1k)}. a ${fmtInt(z1k + 1)}. sesją, więc trzeba interpolować.` },
    { value: z1High, message: `To różnica ${fmtInt(z1k + 1)}. sesji („najbliższe miejsce”). Lekcja liczy percentyl interpolacją między sąsiednimi sesjami.` },
  ],
  hints: [
    'Miejsce p95 = 1 + (liczba sesji − 1) × 0,95.',
    `Miejsce wypada między ${fmtInt(z1k)}. a ${fmtInt(z1k + 1)}. sesją, ${fmtNum(z1f, 2)} drogi dalej — tak samo w obu grupach.`,
    `p95 przed = ${fmtFixed(z1B, 2)} ms, p95 po = ${fmtFixed(z1A, 2)} ms; odejmij.`,
  ],
  explanation: `Obie grupy mają tę samą liczebność, więc miejsce p95 jest wspólne (${fmtNum(z1Place, 2)}). O wyniku decydują tylko sesje ${fmtInt(z1k)}. i ${fmtInt(z1k + 1)}. każdej grupy — dlatego różnica p95 tak bardzo chwieje się od próby do próby.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_N = 200;
const E_LO = 1.1;
const E_HI = 3.8;
const E_N99 = 40;

const findError = findErrorTask({
  id: '8.B9-z2',
  context: `Notatka analityka po porównaniu buildu ${BUILDS[0]} z buildem ${BUILDS[1]} w Arenie (czas klatki sesji).`,
  segments: [
    { text: `Mediana bez zmian, więc build ${BUILDS[1]} jest neutralny wydajnościowo.`, isError: true, why: 'Zmiana dotknęła słabego sprzętu, czyli ogona: mediana jej nie widzi, a p95 wzrosło o kilka milisekund. „Mediana stoi” mówi tylko o typowej sesji.' },
    { text: `Dla p95 policzyłem bootstrap dwóch prób z ${fmtInt(E_N)} sesji na grupę: ${fmtNum(E_LO, 1)} … ${fmtNum(E_HI, 1)} ms.`, isError: false, why: `Dobrze: przy ${fmtInt(E_N)} sesjach nad p95 stoi ich ${fmtInt(E_N - Math.floor(placeOf(E_N)))} w każdej grupie, a losowanie osobno w grupach to właściwy bootstrap dwóch prób.` },
    { text: `Dla p99 zrobiłem to samo na ${fmtInt(E_N99)} sesjach testowych.`, isError: true, why: `Na 1% najwolniejszych sesji przy ${fmtInt(E_N99)} sesjach przypada średnio ${fmtInt(E_N99)} × 0,01 = ${fmtNum(E_N99 * 0.01, 2)} sesji. Bootstrap powtarza te same największe wartości i alarmuje fałszywie wyraźnie częściej niż w ${fmtPct(ALPHA)} przypadków.` },
    { text: 'Żeby mieć więcej danych, bootstrapuję pojedyncze klatki.', isError: true, why: 'Klatki jednej sesji nie są niezależne — losowanie klatek udaje wiele pomiarów i zwęża przedział. Losuj sesje (bootstrap grupowy).' },
  ],
  correctReasoning: `Mediana nie widzi zmiany w ogonie, więc o p95 pyta się testem dla percentyli. Bootstrap p95 przy ${fmtInt(E_N)} sesjach na grupę jest w porządku; dla p99 potrzeba znacznie więcej sesji niż ${fmtInt(E_N99)}, a losować trzeba sesje, nie klatki.`,
  hints: ['Gdzie zmienił się rozkład: w środku czy w ogonie?', `Ile sesji przypada na 1% najwolniejszych przy ${fmtInt(E_N99)} sesjach?`, 'Co jest jednostką losowania: sesja czy klatka? Błędne są zdania pierwsze, trzecie i czwarte.'],
  explanation: 'Trzy typowe skróty: mediana jako wyrok dla całego rozkładu, p99 z garstki sesji i losowanie klatek zamiast sesji.',
});

// ───────────────────────────── stałe 3: złam założenie (p99, małe próby) ─────────────────────────────

const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

const breakAssumption = breakAssumptionTask({
  id: '8.B9-z3',
  prompt: `Świat bez efektu, percentyl 99, bootstrap dwóch prób (${fmtInt(TAIL_BOOT)} losowań). Znajdź **największą** liczebność grupy, przy której bootstrap dla różnicy p99 wciąż alarmuje fałszywie w ponad ${fmtPct(TAIL_THRESHOLD)} światów.`,
  param: { id: 'n', label: 'sesji w grupie', values: TAIL_N, format: sessions },
  rates: (env) => tailRatesFor(env).p99,
  threshold: TAIL_THRESHOLD,
  pick: 'largest',
  expected: TAIL_N[1],
  worlds: TAIL_WORLDS,
  rateName: 'fałszywe alarmy',
  readouts: (value, env) => {
    const k = TAIL_N.indexOf(value);
    return [
      { label: 'to samo dla p95', text: fmtPct(tailRatesFor(env).p95[k], 1), value: tailRatesFor(env).p95[k] },
      { label: 'sesji w 1% najwolniejszych (średnio)', text: `${fmtInt(value)} × 0,01 = ${fmtNum(value * 0.01, 2)}` },
    ];
  },
  hints: [
    'Policz, ile sesji przypada średnio na 1% najwolniejszych przy każdej liczebności.',
    `Przy ${fmtInt(TAIL_N[1])} sesjach to ${fmtInt(TAIL_N[1])} × 0,01 = ${fmtNum(TAIL_N[1] * 0.01, 2)} — niecała jedna sesja.`,
    `Sprawdź ${fmtInt(TAIL_N[1])} i ${fmtInt(TAIL_N[2])} sesji: próg leży między nimi.`,
  ],
  explanation: `Gdy na 1% najwolniejszych przypada mniej niż jedna sesja, bootstrap powtarza te same największe wartości i przedział jest za wąski. Od ${fmtInt(TAIL_N[2])} sesji odsetek wraca w okolice ${fmtPct(ALPHA)}. Dla p95 próg spełniony jest już przy ${fmtInt(TAIL_N[0])} sesjach (odczyt „to samo dla p95”).`,
});

// ───────────────────────────── dobierz metodę ─────────────────────────────

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.B9-z4',
  title: 'Która karta odpowiada na pytanie?',
  prompt: 'Do każdego pytania zespołu dobierz test.',
  options: [
    { id: 'percentyle', label: 'test dla percentyli (8.B9)' },
    { id: 'odsetki', label: 'test dwóch odsetków (8.B10)' },
    { id: 'mediany', label: 'bootstrap różnicy median (8.B2)' },
    { id: 'welch', label: 'test t Welcha (8.B3)' },
  ],
  scenarios: [
    { id: 'a', text: 'Czy p95 czasu klatki sesji wzrosło i o ile ms?', correct: 'percentyle', why: 'Pytanie o p95 w ms — miarą jest różnica p95, z przedziałem z bootstrapu i p z tasowania.' },
    { id: 'b', text: `Czy wzrósł odsetek sesji ponad ${fmtInt(REQ_MS)} ms?`, correct: 'odsetki', why: 'Każda sesja daje tak/nie (ponad progiem albo nie), więc porównujemy dwa odsetki.' },
    { id: 'c', text: 'O ile zmieniła się typowa sesja?', correct: 'mediany', why: 'Typowa sesja to mediana; przedział dla różnicy median daje bootstrap dwóch prób.' },
    { id: 'd', text: 'Czy wzrosło łączne obciążenie GPU (suma czasów klatek)?', correct: 'welch', why: 'Suma = średnia × liczba sesji, więc przy tej samej liczbie sesji pytanie dotyczy średniej.' },
  ],
  hints: ['Przetłumacz każde pytanie na jedną liczbę z danych.', '„Odsetek ponad progiem” to liczba tak/nie na sesję; „suma” przy stałej liczbie sesji to średnia.', 'p95 → percentyle; odsetek → dwa odsetki; typowa sesja → mediany; suma → Welch.'],
  explanation: 'Te same dane dają różne pytania i różne miary: p95, odsetek ponad progiem, mediana, średnia. Najpierw miara, potem test.',
  samples: { correct: { a: 'percentyle', b: 'odsetki', c: 'mediany', d: 'welch' }, wrong: { a: 'welch', b: 'odsetki', c: 'mediany', d: 'percentyle' } },
};

// ───────────────────────────── wybór: regresja kwantylowa ─────────────────────────────

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.B9-z5',
  title: 'Regresja kwantylowa z jedną cechą',
  prompt: `Liczysz regresję kwantylową „p${fmtInt(P)} = poziom + różnica × build” bez innych cech na danych z kroków. Jak jej współczynnik przy buildzie ma się do różnicy p${fmtInt(P)} grup z kroku o mierze?`,
  options: [
    { id: 'taki-sam', text: 'jest praktycznie taki sam', correct: true, why: 'Tak: model z jedną cechą tak/nie ma tylko dwa poziomy, a najlepszy „p95 grupy” to p95 tej grupy. Różnice biorą się tylko ze sposobu interpolacji — model bierze jedną sesję zamiast punktu między dwiema.' },
    { id: 'mniejszy', text: 'jest mniejszy, bo model wygładza', correct: false, why: 'Kusi, bo „model to przybliżenie”. Ale z jedną cechą tak/nie nie ma czego wygładzać — model odtwarza p95 każdej grupy.' },
    { id: 'srednia', text: 'jest średnią różnic czasu klatki', correct: false, why: 'Kusi, bo tak działa zwykła regresja liniowa: jej współczynnik to różnica średnich. Ale regresja kwantylowa opisuje wybrany percentyl, nie średnią.' },
    { id: 'dzwon', text: 'nie da się go policzyć bez rozkładu w kształcie dzwonu', correct: false, why: 'Kusi, bo „modele zakładają normalność”. Ale regresja kwantylowa niczego nie zakłada o kształcie — liczy percentyl wprost z danych.' },
  ],
  hints: ['Model ma tylko dwa poziomy — po jednym na build.', 'Najlepszy „p95 dla grupy” to p95 tej grupy.', 'Współczynnik = różnica percentyli grup, z dokładnością do sposobu interpolacji.'],
  explanation: 'Przy jednej cesze tak/nie regresja kwantylowa daje to samo co różnica p95 grup. Jej siła pojawia się przy kilku cechach: wtedy porównuje p95 przy tym samym składzie (np. sprzętu).',
  samples: { correct: ['taki-sam'], wrong: ['mniejszy'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [method, choice];
export const TASK_ORDER = ['8.B9-z1', '8.B9-z2', '8.B9-z3', '8.B9-z4', '8.B9-z5'];
