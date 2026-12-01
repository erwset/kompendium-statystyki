/**
 * Lekcja 3.4 — cztery zadania ze specyfikacji:
 *   1 liczbowe (żadnej usterki w 10 z 30 nagrań), 2 wybór (kiedy dwumianowy jest najbliżej),
 *   3 manipulacja (dopasuj n do histogramu — zadanie stałe części 3), 4 dobierz metodę (zadanie stałe).
 * Klucze liczone tymi samymi funkcjami co lekcja (choose, hypergeometricDist przez model.ts).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Task } from '../../engine/types';
import { CHOICE_CASES, DEFAULT_SEED, P0, STREAM_TASK, Z1, Z3, Z4, binTotals, comb, drawPool, factor, hyperPmf, meanOf, runReviews } from './model';
import { CAM_SMALL, chartScene, przegladow, sesji, term } from './scene';
import { makeEnv } from '../../engine/env';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

// ───────────────────────────── zadanie 1 ─────────────────────────────

const Z1_CLEAN = Z1.N - Z1.K;
const Z1_NUM = comb(Z1_CLEAN, Z1.n);
const Z1_DEN = comb(Z1.N, Z1.n);
export const Z1_ANS = Z1_NUM / Z1_DEN;
const Z1_P1 = Z1_CLEAN / Z1.N;
const Z1_BIN = Z1_P1 ** Z1.n;
const frac = (i: number): string => `${fmtInt(Z1_CLEAN - i)}/${fmtInt(Z1.N - i)}`;
const Z1_LAST = Z1.n - 1;

// ───────────────────────────── zadanie 2 ─────────────────────────────

const pair = (c: readonly [number, number]): string => `${fmtInt(c[0])} z ${fmtInt(c[1])}`;
const fac = (c: readonly [number, number]): string => fmtFixed(factor(c[1], c[0]), 3);
const OTHER_SHARES = [CHOICE_CASES.a, CHOICE_CASES.c, CHOICE_CASES.d].map((c) => c[0] / c[1]);

// ───────────────────────────── zadanie 3 ─────────────────────────────

export interface FitState {
  n: number;
  counts: number[];
}
export const z3Counts = (env: { rng: (s?: number) => import('../../stats/rng').Rng }): number[] => {
  const r = env.rng(STREAM_TASK);
  const pool = drawPool(Z3.N, Z3.K / Z3.N, r.fork());
  return runReviews(pool, Z3.n, Z3.reps, false, r.fork()).counts;
};
/** Odstęp „suma z danych × N − przeglądy × K × n" (liczby całkowite) i jego dopuszczalna wielkość. */
export const z3Gap = (sum: number, n: number): number => sum * Z3.N - Z3.reps * Z3.K * n;
const Z3_LIMIT = Math.round(Z3.tol * Z3.reps * Z3.N);
const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const Z3_MEAN = meanOf(Z3.N, Z3.K, Z3.n);

const z3Demo: Demo<FitState> = {
  params: [{ id: 'n', label: 'Liczba przeglądanych sesji n', kind: 'slider', default: Z3.start, min: 1, max: Z3.N, step: 1, format: fmtInt }],
  intro: `Pula ${fmtInt(Z3.N)} sesji, ${fmtInt(Z3.K)} z awarią. Słupki: ${przegladow(Z3.reps)} z nieznaną liczbą sesji. Obrys: rozkład bez zwracania dla n z suwaka.`,
  init: (env) => ({ n: Math.round(Math.min(Z3.N, Math.max(1, num(env.params.n, Z3.start)))), counts: z3Counts(env) }),
  view(s) {
    const hi = Z3.K;
    const totals = binTotals(s.counts, hi);
    const dm = sumOf(s.counts) / Z3.reps;
    const om = meanOf(Z3.N, Z3.K, s.n);
    return chartScene({
      lo: 0,
      hi,
      bars: totals,
      barColor: 'blue',
      barTag: 'dane',
      solid: Array.from({ length: hi + 1 }, (_, k) => Z3.reps * hyperPmf(k, Z3.N, Z3.K, s.n)),
      marks: [
        { x: dm, text: `dane: ${fmtFixed(dm, 2)}`, tag: 'dane' },
        { x: om, text: `obrys: ${fmtFixed(om, 2)}`, tag: 'hiper', dashed: true },
      ],
      title: `obrys bez zwracania dla n = ${fmtInt(s.n)}`,
      legend: [{ text: 'obrys: bez zwracania, n z suwaka', dashed: false, tag: 'hiper' }],
      axisTitle: 'liczba sesji z awarią w przeglądzie',
      caption: `Słupki: ${przegladow(Z3.reps)}. Kreski: średnia z danych i średnia obrysu.`,
      cam: CAM_SMALL,
    });
  },
  formulas(s): LiveFormula[] {
    const sum = sumOf(s.counts);
    const om = meanOf(Z3.N, Z3.K, s.n);
    return [
      { result: term('średnia obrysu', om, fmtNum(om, 2), 'hiper'), expr: [term('n z suwaka', s.n, fmtInt(s.n)), '×', term('awarie w puli K', Z3.K, fmtInt(Z3.K)), '/', term('wielkość puli N', Z3.N, fmtInt(Z3.N))] },
      { result: term('średnia z danych', sum / Z3.reps, fmtFixed(sum / Z3.reps, 3), 'dane'), expr: [term('suma awarii', sum, fmtInt(sum)), '/', term('liczba przeglądów', Z3.reps, fmtInt(Z3.reps))] },
    ];
  },
};
const Z3_DEFAULT_SUM = sumOf(z3Counts(makeEnv(DEFAULT_SEED, {})));
/** Najlepiej pasujące n przy ziarnie domyślnym (do próbki odpowiedzi). */
const Z3_BEST = Math.round((Z3_DEFAULT_SUM * Z3.N) / (Z3.reps * Z3.K));

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '3.4-z1',
    title: 'Ani jednej usterki',
    prompt: `Z ${fmtInt(Z1.N)} nagrań sesji ${fmtInt(Z1.K)} ma usterkę obrazu. Recenzent ogląda ${fmtInt(Z1.n)} losowych, różnych nagrań.\n\n**Jaka jest szansa, że nie zobaczy żadnej usterki?** Podaj z dokładnością do trzech miejsc po przecinku.`,
    answer: Z1_ANS,
    tolerance: 0.002,
    answerText: fmtFixed(Z1_ANS, 3),
    mistakes: [
      { value: Z1_BIN, tolerance: 0.003, message: `To rachunek dwumianowy: każde nagranie z tą samą szansą ${fmtNum(Z1_P1)}. Ale nagrania są różne — po każdym obejrzanym czystym zostaje mniej czystych.` },
      { value: Z1_P1, tolerance: 0.01, message: 'To szansa dla jednego nagrania. Recenzent ogląda ich więcej i wszystkie muszą być czyste.' },
      { value: 1 - Z1_ANS, tolerance: 0.004, message: 'To szansa, że zobaczy co najmniej jedną usterkę. Pytanie jest odwrotne.' },
    ],
    solution: [
      `Żadnej usterki = wszystkie ${fmtInt(Z1.n)} nagrań z ${fmtInt(Z1_CLEAN)} czystych.`,
      `szansa = liczba wyborów ${fmtInt(Z1.n)} z ${fmtInt(Z1_CLEAN)} czystych / liczba wyborów ${fmtInt(Z1.n)} z ${fmtInt(Z1.N)}`,
      `= ${fmtInt(Z1_NUM)} / ${fmtInt(Z1_DEN)} ≈ ${fmtFixed(Z1_ANS, 4)}`,
      `To samo krok po kroku: ${frac(0)} × ${frac(1)} × … × ${frac(Z1_LAST)} ≈ ${fmtFixed(Z1_ANS, 4)}.`,
    ],
    hints: [
      `Żadnej usterki znaczy: każde obejrzane nagranie pochodzi z grupy ${fmtInt(Z1_CLEAN)} czystych.`,
      `Licz po kolei: pierwsze nagranie jest czyste z szansą ${frac(0)}. Drugie — ${frac(1)}, bo jedno czyste już obejrzano. I tak dalej aż do ${fmtInt(Z1.n)}. nagrania. Szanse mnożymy.`,
      `${frac(0)} × ${frac(1)} × … × ${frac(Z1_LAST)}. Ten iloczyn to liczba wyborów ${fmtInt(Z1.n)} z ${fmtInt(Z1_CLEAN)} podzielona przez liczbę wyborów ${fmtInt(Z1.n)} z ${fmtInt(Z1.N)}: ${fmtInt(Z1_NUM)} / ${fmtInt(Z1_DEN)} ≈ ${fmtFixed(Z1_ANS, 4)}.`,
    ],
    explanation: `Rozkład hipergeometryczny dla k = 0: szansa ≈ ${fmtFixed(Z1_ANS, 3)}. Dwumianowy dałby ${fmtNum(Z1_P1)} do potęgi ${fmtInt(Z1.n)} ≈ ${fmtFixed(Z1_BIN, 3)}, czyli ${fmtPct(Z1_BIN / Z1_ANS - 1)} za dużo: recenzent ogląda ${fmtPct(Z1.n / Z1.N)} puli, więc każde czyste nagranie wyraźnie zmniejsza szansę następnego.`,
    samples: { correct: fmtFixed(Z1_ANS, 3), wrong: fmtFixed(Z1_BIN, 3) },
  },
  {
    kind: 'wybor',
    id: '3.4-z2',
    title: 'Kiedy dwumianowy wystarczy',
    prompt: `W każdej puli ${fmtPct(P0)} sesji ma awarię. Losujemy różne sesje i liczymy awarie.\n\n**W którym przypadku rozkład dwumianowy jest najbliższy hipergeometrycznemu?**`,
    options: [
      { id: 'a', text: `${pair(CHOICE_CASES.a)} sesji`, correct: false, why: `Kusi, bo ${fmtInt(CHOICE_CASES.a[0])} sesji to niewiele. Ale to ${fmtPct(CHOICE_CASES.a[0] / CHOICE_CASES.a[1])} puli: czynnik części puli ${fac(CHOICE_CASES.a)}, rozkłady wyraźnie się różnią.` },
      { id: 'b', text: `${pair(CHOICE_CASES.b)} sesji`, correct: true, why: `Próba to ${fmtPct(CHOICE_CASES.b[0] / CHOICE_CASES.b[1])} puli: czynnik części puli ${fac(CHOICE_CASES.b)}, odchylenia różnią się o mniej niż procent.` },
      { id: 'c', text: `${pair(CHOICE_CASES.c)} sesji`, correct: false, why: `Kusi, bo pula ${fmtInt(CHOICE_CASES.c[1])} jest większa niż ${fmtInt(CHOICE_CASES.a[1])}. Ale bierzemy jej ${fmtPct(CHOICE_CASES.c[0] / CHOICE_CASES.c[1])}: czynnik ${fac(CHOICE_CASES.c)}.` },
      { id: 'd', text: `${pair(CHOICE_CASES.d)} sesji`, correct: false, why: `Kusi, bo ${fmtInt(CHOICE_CASES.d[0])} to bardzo mała próba. Ale to ${fmtPct(CHOICE_CASES.d[0] / CHOICE_CASES.d[1])} puli: czynnik ${fac(CHOICE_CASES.d)}.` },
    ],
    hints: [
      'Nie patrz osobno na wielkość próby ani puli. Co decyduje o różnicy między modelami?',
      'Policz dla każdej pary czynnik części puli: pierwiastek z ((N − n) / (N − 1)). Im bliżej 1, tym bliżej dwumianowego.',
      `Czynniki: ${pair(CHOICE_CASES.a)} → ${fac(CHOICE_CASES.a)}; ${pair(CHOICE_CASES.b)} → ${fac(CHOICE_CASES.b)}; ${pair(CHOICE_CASES.c)} → ${fac(CHOICE_CASES.c)}; ${pair(CHOICE_CASES.d)} → ${fac(CHOICE_CASES.d)}.`,
    ],
    explanation: `Decyduje udział próby w puli. ${pair(CHOICE_CASES.b)} to ${fmtPct(CHOICE_CASES.b[0] / CHOICE_CASES.b[1])} puli i czynnik ${fac(CHOICE_CASES.b)}; w pozostałych przypadkach próba to od ${fmtPct(Math.min(...OTHER_SHARES))} do ${fmtPct(Math.max(...OTHER_SHARES))} puli, a czynnik leży między ${fac(CHOICE_CASES.c)} a ${fac(CHOICE_CASES.a)}.`,
    samples: { correct: ['b'], wrong: ['c'] },
  },
  {
    kind: 'manipulacja',
    id: '3.4-z3',
    title: 'Dopasuj n do histogramu',
    prompt: `Pula ${fmtInt(Z3.N)} sesji, ${fmtInt(Z3.K)} z awarią. Histogram ${przegladow(Z3.reps)} pokazuje liczbę awarii w próbie; ile sesji brał każdy przegląd, nie zdradzamy.\n\n**Ustaw liczbę przeglądanych sesji n tak, żeby obrys pasował:** średnia obrysu ma się różnić od średniej z danych najwyżej o ${fmtNum(Z3.tol)}.`,
    demo: z3Demo,
    hints: [
      'Środek obrysu to średnia = n × K / N. Przesuwa się razem z n.',
      `Średnia z danych to kreska na wykresie: ok. ${fmtCount(Z3_MEAN, 'awaria', 'awarie', 'awarii')} na przegląd.`,
      `Średnia obrysu n × K / N ma się zrównać z kreską średniej z danych: n ≈ średnia z danych × ${fmtInt(Z3.N)} / ${fmtInt(Z3.K)}. Przy średniej ok. ${fmtNum(Z3_MEAN)} wychodzi n ≈ ${fmtNum(Z3_MEAN)} × ${fmtInt(Z3.N)} / ${fmtInt(Z3.K)} = ${fmtInt((Z3_MEAN * Z3.N) / Z3.K)}. Średnia z danych bywa trochę inna niż ${fmtNum(Z3_MEAN)}, więc sprawdź odczyt i w razie potrzeby sąsiednie n.`,
    ],
    explanation: `Dane powstały z przeglądów po ${sesji(Z3.n)} (średnia ze wzoru ${fmtInt(Z3.n)} × ${fmtInt(Z3.K)} / ${fmtInt(Z3.N)} = ${fmtNum(Z3_MEAN, 2)}). Sąsiednie n przesuwają średnią obrysu o ${fmtNum(Z3.K / Z3.N, 2)}, więc zwykle pasuje tylko jedno n. Średnia z ${przegladow(Z3.reps)} bywa jednak trochę inna niż ${fmtNum(Z3_MEAN, 2)} i wtedy pasuje sąsiednie n — model dopasowujemy do danych, nie do prawdy, której nie znamy. Tak wygląda [[dopasowanie rozkładu]], gdy znamy pulę, a nie znamy wielkości próby.`,
    check(state) {
      const s = state as FitState;
      const gap = z3Gap(sumOf(s.counts), s.n);
      const dm = sumOf(s.counts) / Z3.reps;
      const om = meanOf(Z3.N, Z3.K, s.n);
      if (Math.abs(gap) <= Z3_LIMIT) return { ok: true, status: `Pasuje: przy n = ${fmtInt(s.n)} średnia obrysu ${fmtFixed(om, 2)}, z danych ${fmtFixed(dm, 2)}.` };
      return { ok: false, status: `Przy n = ${fmtInt(s.n)} średnia obrysu ${fmtFixed(om, 2)}, a z danych ${fmtFixed(dm, 2)} — ${gap > 0 ? 'zwiększ' : 'zmniejsz'} n.` };
    },
    samples: { correct: { n: Z3_BEST }, wrong: { n: Z3.start } },
  },
  {
    kind: 'dobierz-metode',
    id: '3.4-z4',
    title: 'Który rozkład?',
    prompt: '**Do każdej sytuacji dobierz rozkład liczby wyróżnionych.**',
    options: [
      { id: 'zj', label: 'zero-jedynkowy' },
      { id: 'dwum', label: 'dwumianowy' },
      { id: 'hiper', label: 'hipergeometryczny' },
    ],
    scenarios: [
      { id: 'wywiad', text: `Do wywiadu wybieramy ${fmtInt(Z4.interview)} różnych z ${fmtInt(Z4.testers)} testerów. Ilu z nich ma słaby sprzęt?`, correct: 'hiper', why: `Pula jest mała i znana, każdy tester najwyżej raz, a próba to ${fmtPct(Z4.interview / Z4.testers)} puli.` },
      { id: 'miliony', text: `${fmtInt(Z4.draws)} losowych sesji z ${fmtInt(Z4.sessions)}. Ile miało awarię?`, correct: 'dwum', why: `Bez zwracania, ale pula jest praktycznie nieskończona: czynnik części puli ${fmtFixed(factor(Z4.sessions, Z4.draws), 6)}.` },
      { id: 'zwracanie', text: `${fmtInt(Z4.draws)} razy losujemy testera z pełnej listy ${fmtInt(Z4.testers)} (ten sam może wypaść znowu). Ile razy wypadł ktoś ze słabym sprzętem?`, correct: 'dwum', why: 'Losowanie ze zwracaniem: przy każdym losowaniu skład listy jest ten sam, więc losowania są niezależne.' },
      { id: 'jedna', text: 'Czy jedna wylosowana sesja miała awarię?', correct: 'zj', why: 'Jedno losowanie z wynikiem tak/nie.' },
    ],
    hints: [
      'Dla każdej sytuacji zapytaj: ile losowań, czy wylosowany element wraca, jaka część puli trafia do próby.',
      'Jedno losowanie to osobny przypadek. Losowanie ze zwracaniem zawsze daje dwumianowy. Bez zwracania decyduje udział próby w puli.',
      `Hipergeometryczny: ${fmtInt(Z4.interview)} z ${fmtInt(Z4.testers)} testerów. Dwumianowy: sesje z ${fmtInt(Z4.sessions)} i losowanie testerów ze zwracaniem. Zero-jedynkowy: jedna sesja.`,
    ],
    explanation: 'Zero-jedynkowy opisuje jedno losowanie. Dwumianowy — wiele niezależnych losowań, czyli ze zwracaniem albo z puli tak dużej, że wyjęcie kilku elementów niczego nie zmienia. Hipergeometryczny — losowanie bez zwracania z puli, której spora część trafia do próby.',
    samples: {
      correct: { wywiad: 'hiper', miliony: 'dwum', zwracanie: 'dwum', jedna: 'zj' },
      wrong: { wywiad: 'dwum', miliony: 'hiper', zwracanie: 'dwum', jedna: 'zj' },
    },
  },
];
