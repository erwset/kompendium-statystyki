/**
 * Lekcja 8.A5 — zadania: trzy stałe (fabryki szablonu karty) + predykcja i „dobierz metodę”.
 * Liczby z danych zadań liczone tutaj z tych samych funkcji (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { BlockItem, Demo, Env, LabelItem, MethodTask, PredictTask, Task } from '../../engine/types';
import { binomialCdf, binomialPmf } from '../../stats/dist';
import { binomialTest } from '../../stats/htest';
import {
  ALPHA, BREAK_EXPECTED, BREAK_THRESHOLD, BREAK_WORLDS, ENTRIES, PER_SESSION, REFERENCE, STREAM_BREAK,
  clusterAlarmExact, clusterRates, exactCI, pValueOf,
} from './model';
import { P5, pct1 } from './scene';

const refPct = fmtPct(REFERENCE);
const pSmooth = fmtNum(1 - REFERENCE, 1);
const crops = (k: number): string => fmtCount(k, 'przycięcie', 'przycięcia', 'przycięć');

// ───────────────────────────── stałe 1: p ręcznie ─────────────────────────────

const Z1_N = 10;
const z1 = binomialTest(0, Z1_N, REFERENCE, 'less');
const Z1_TWO = pValueOf(0, Z1_N, REFERENCE, 'minlike');
const Z1_FROM = Array.from({ length: Z1_N + 1 }, (_, x) => x).find((x) => x > Z1_N * REFERENCE && binomialPmf(x, Z1_N, REFERENCE) <= binomialPmf(0, Z1_N, REFERENCE) * (1 + 1e-7)) ?? Z1_N;

const byHand = byHandTask({
  id: '8.A5-z1',
  title: 'Policz wartość p ręcznie',
  prompt: `${fmtInt(Z1_N)} wejść do Tunelu po poprawce, ${crops(0)}. Wartość odniesienia: szansa przycięcia ${refPct}. Ile wynosi wartość p jednostronna (pytanie: czy szansa spadła)? Podaj z czterema miejscami po przecinku.`,
  result: z1,
  answer: z1.pValue,
  digits: 4,
  tolerance: 0.0005,
  solution: [
    `Co najmniej tak skrajny jak 0 przycięć jest tylko wynik 0, więc wartość p = szansa, że wszystkie ${fmtInt(Z1_N)} wejść są gładkie.`,
    `Gładkie wejście ma szansę 1 − ${fmtNum(REFERENCE, 1)} = ${pSmooth}; niezależne wejścia mnożymy: ${pSmooth} do potęgi ${fmtInt(Z1_N)} = ${fmtFixed(z1.pValue, 4)}.`,
  ],
  mistakes: [
    { value: 1 - REFERENCE, tolerance: 0.005, message: 'To szansa, że gładkie jest jedno wejście. Gładkich musi być wszystkie dziesięć.' },
    { value: 0, tolerance: 0.001, message: 'Wynik 0 przycięć nie jest niemożliwy w świecie bez efektu: każde wejście może być gładkie. Policz, jak często tak się zdarza.' },
    { value: Z1_TWO, tolerance: 0.0005, message: 'To wartość p dwustronna. Pytanie dotyczy jednej strony: czy szansa spadła.' },
  ],
  hints: [
    `Przy 0 przycięciach wszystkie ${fmtInt(Z1_N)} wejść musi być gładkich.`,
    `Szanse niezależnych wejść mnożymy; gładkie wejście ma szansę ${pSmooth}.`,
    `${Array.from({ length: Z1_N }, () => pSmooth).join(' × ')} = ${fmtFixed(z1.pValue, 4)}`,
  ],
  explanation: `Dwustronnie dochodzą słupki od ${fmtInt(Z1_FROM)} do ${fmtInt(Z1_N)} (nie wyższe niż słupek 0): razem ${fmtFixed(Z1_TWO - z1.pValue, 4)}, więc p dwustronne = ${fmtFixed(z1.pValue, 4)} + ${fmtFixed(Z1_TWO - z1.pValue, 4)} = ${fmtFixed(Z1_TWO, 4)}. Oba wyniki są poniżej ${fmtFixed(ALPHA, 2)}, choć to tylko ${fmtInt(Z1_N)} wejść: zero przycięć przy dawnej szansie ${refPct} to rzadkość.`,
});

// ───────────────────────────── predykcja: najwięcej przycięć z p < 0,05 ─────────────────────────────

const Z2_MAX = (() => {
  let k = -1;
  while (k + 1 <= ENTRIES && binomialCdf(k + 1, ENTRIES, REFERENCE) < ALPHA) k++;
  return k;
})();
const Z2_GUESS = Math.floor(ENTRIES * REFERENCE) - 2;
const Z2_BARS = 12;

const barsDemo: Demo<null> = {
  params: [],
  init: () => null,
  view: () => {
    const x = (k: number): number => -9 + (k / Z2_BARS) * 18;
    const peak = binomialPmf(Math.floor((ENTRIES + 1) * REFERENCE), ENTRIES, REFERENCE);
    const H = 5.5;
    const base = -4;
    const items: BlockItem[] = Array.from({ length: Z2_BARS + 1 }, (_, k) => {
      const h = Math.max(0.001, (binomialPmf(k, ENTRIES, REFERENCE) / peak) * H);
      return { key: `b${k}`, pos: [x(k), base + h / 2, 0], size: [0.9, h, 0.05], color: 'blueSoft' };
    });
    const labels: LabelItem[] = Array.from({ length: Z2_BARS + 1 }, (_, k) => ({ key: `v${k}`, pos: [x(k), base + H + 0.6 + (k % 2) * 0.75, 0], text: P5(binomialPmf(k, ENTRIES, REFERENCE)), style: 'normal', anchor: 'center' }));
    labels.push({ key: 'tytul', pos: [-9.5, base + H + 2.2, 0], text: `szansa każdej liczby przycięć na ${fmtInt(ENTRIES)} wejść przy ${refPct}`, style: 'title', anchor: 'left' });
    return {
      camera: flatCamera(20, 12, [0, 0, 0]),
      actors: [
        { kind: 'blocks', id: 'z2-slupki', shape: 'box', items },
        { kind: 'axis', id: 'z2-os', from: [x(0) - 0.75, base, 0], to: [x(Z2_BARS) + 0.75, base, 0], ticks: Array.from({ length: Z2_BARS + 1 }, (_, k) => ({ t: (x(k) - x(0) + 0.75) / (x(Z2_BARS) - x(0) + 1.5), label: fmtInt(k) })), title: 'liczba przycięć' },
        { kind: 'labels', id: 'z2-podpisy', items: labels },
      ],
      caption: `Słupki od 0 do ${fmtInt(Z2_BARS)} przycięć; dalsze są jeszcze niższe.`,
    };
  },
};

const predictMax: PredictTask = {
  kind: 'predykcja',
  id: '8.A5-z2',
  title: 'Ile przycięć jeszcze przekonuje',
  prompt: `${fmtInt(ENTRIES)} wejść po poprawce, wartość odniesienia ${refPct}. **Ile najwyżej przycięć da wartość p jednostronną (czy szansa spadła) poniżej ${fmtFixed(ALPHA, 2)}?** Wpisz liczbę.`,
  input: { type: 'number', min: 0, max: ENTRIES, step: 1, format: (v) => crops(v) },
  hints: [
    'Wartość p jednostronna to suma słupków od wyniku w lewo, do zera.',
    `Dodawaj słupki od 0 w prawo i zatrzymaj się, zanim suma przekroczy ${fmtFixed(ALPHA, 2)}.`,
    `szansa ${Z2_MAX} lub mniej = ${P5(binomialCdf(Z2_MAX, ENTRIES, REFERENCE))}; szansa ${Z2_MAX + 1} lub mniej = ${P5(binomialCdf(Z2_MAX + 1, ENTRIES, REFERENCE))}`,
  ],
  explanation: `Słupki opadają w lewo bardzo szybko, więc już ${crops(Z2_MAX + 1)} ${verbFor(Z2_MAX + 1, 'daje', 'dają', 'daje')} p powyżej ${fmtFixed(ALPHA, 2)}. Do alarmu potrzeba wyniku dużo niższego niż oczekiwane ${fmtNum(ENTRIES * REFERENCE, 1)}.`,
  demo: barsDemo,
  reveal: (answer) => {
    const raw = Math.round(Number(answer));
    const a = Number.isFinite(raw) ? Math.max(0, raw) : -1;
    const cdf = (k: number): string => P5(binomialCdf(k, ENTRIES, REFERENCE));
    const verdict = a === Z2_MAX ? 'trafione' : a >= Z2_GUESS || Math.abs(a - Z2_MAX) > 1 ? 'daleko' : 'blisko';
    const comment =
      verdict === 'trafione'
        ? `Tak: szansa ${Z2_MAX} lub mniej = ${cdf(Z2_MAX)}, a ${Z2_MAX + 1} lub mniej = ${cdf(Z2_MAX + 1)}.`
        : a >= Z2_GUESS
          ? `„Trochę mniej niż ${fmtNum(ENTRIES * REFERENCE, 1)}” to za mało: szansa ${fmtInt(Math.min(a, ENTRIES))} lub mniej wynosi ${cdf(Math.min(a, ENTRIES))}, daleko powyżej ${fmtFixed(ALPHA, 2)}.`
          : verdict === 'blisko'
            ? `Blisko. Szansa ${Z2_MAX} lub mniej = ${cdf(Z2_MAX)} (poniżej ${fmtFixed(ALPHA, 2)}), a ${Z2_MAX + 1} lub mniej = ${cdf(Z2_MAX + 1)}.`
            : `Za mało: już szansa ${Z2_MAX} lub mniej = ${cdf(Z2_MAX)} jest poniżej ${fmtFixed(ALPHA, 2)}, a dopiero ${Z2_MAX + 1} lub mniej = ${cdf(Z2_MAX + 1)} ją przekracza.`;
    return { truthText: crops(Z2_MAX), verdict, comment };
  },
  samples: { correct: Z2_MAX, wrong: Z2_GUESS },
};

// ───────────────────────────── stałe 3: wejścia z jednej sesji ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.A5-z3',
  title: 'Złam założenie: wejścia z tych samych sesji',
  prompt: `Świat bez efektu: średnia szansa przycięcia nadal ${refPct}, ale każda sesja ma własną szansę (słaby sprzęt przycina częściej). Zawsze ${fmtInt(ENTRIES)} wejść; suwak „wejść na sesję” mówi, ile z nich pochodzi z jednej sesji. Znajdź **najmniejszą** liczbę wejść na sesję, przy której test dwumianowy alarmuje w ponad ${fmtPct(BREAK_THRESHOLD)} światów.`,
  param: { id: 'sesja', label: 'wejść na sesję', values: PER_SESSION, format: (v) => fmtInt(v) },
  rates: (env: Env) => clusterRates(env.rng(STREAM_BREAK)),
  threshold: BREAK_THRESHOLD,
  pick: 'smallest',
  expected: BREAK_EXPECTED,
  worlds: BREAK_WORLDS,
  rateName: 'fałszywe alarmy testu dwumianowego',
  readouts: (value) => [{ label: 'liczba sesji', text: fmtInt(ENTRIES / value), value: ENTRIES / value }],
  hints: [
    'Przy jednym wejściu na sesję każde wejście ma osobną, świeżo wylosowaną szansę, więc założenie stoi.',
    'Wejścia jednej sesji „dziedziczą” jej szansę: przycięcia zbijają się w grupy.',
    `Odsetek przekracza ${fmtPct(BREAK_THRESHOLD)} już przy ${fmtInt(PER_SESSION[1])} wejściach na sesję.`,
  ],
  explanation: `Dokładny rachunek (bez losowania): ${PER_SESSION.map((m) => `${fmtInt(m)} na sesję — ${fmtPct(clusterAlarmExact(m), 1)}`).join('; ')}. Wejścia jednej sesji mają wspólną szansę, więc liczba przycięć skacze bardziej, niż zakłada rozkład dwumianowy, a skrajne wyniki zdarzają się częściej. Przy wielu wejściach z jednej sesji test dwumianowy nie jest dokładny; trzeba liczyć sesje, nie wejścia, albo użyć metody dla danych grupowych.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_N = 30;
const E_K = 3;
const E_ONE = pValueOf(E_K, E_N, REFERENCE, 'less');
const E_CI = exactCI(E_K, E_N);

const findError = findErrorTask({
  id: '8.A5-z4',
  context: 'Notatka testera po sprawdzeniu poprawki w Tunelu.',
  segments: [
    { text: `${fmtInt(E_N)} wejść, ${crops(E_K)}, wartość odniesienia ${refPct}.`, isError: false, why: 'Dobrze: dane i wartość odniesienia podane wprost.' },
    { text: `Wszystkie ${fmtInt(E_N)} wejść wykonał jeden tester na słabym laptopie.`, isError: true, why: 'Błąd w projekcie: jedna maszyna to jedna szansa przycięcia, inna niż w całej populacji, a wejścia są od siebie zależne. Test zakłada tę samą szansę dla wejść z wielu różnych sesji.' },
    { text: `p dwustronne = 2 × ${fmtFixed(E_ONE, 4)} = ${fmtFixed(2 * (Math.round(E_ONE * 1e4) / 1e4), 3)}, policzone z podwojonego ogona.`, isError: false, why: 'Dobrze: podwojony ogon to dopuszczalna konwencja, a notatka mówi wprost, którą wybrano.' },
    { text: `Odsetek spadł do ${fmtPct(E_K / E_N)}, więc wiemy, że teraz przycina co dziesiąte wejście.`, isError: true, why: `Błąd: ${fmtPct(E_K / E_N)} to oszacowanie z ${fmtInt(E_N)} wejść. Przedział dokładny to ${pct1(E_CI.lower)} … ${pct1(E_CI.upper)}%, więc prawdziwa szansa może być wyraźnie inna.` },
  ],
  correctReasoning: `Wejścia powinny pochodzić z wielu sesji i maszyn, bo test zakłada niezależne wejścia z tą samą szansą. Odsetek ${fmtPct(E_K / E_N)} podaje się z przedziałem (${pct1(E_CI.lower)} … ${pct1(E_CI.upper)}%), a nie jako pewną wartość.`,
  hints: [
    'Czy wejścia są niezależne i pochodzą z tej samej populacji, o którą pytamy?',
    'Co mówi przedział o tym, jak dokładnie znamy nową szansę?',
    `Poprawki: wejścia z wielu sesji i maszyn; zamiast „co dziesiąte” — ${fmtPct(E_K / E_N)} z przedziałem ${pct1(E_CI.lower)} … ${pct1(E_CI.upper)}%.`,
  ],
  explanation: 'Dwa typowe błędy: projekt, w którym wiele „prób” to naprawdę jedna maszyna, i czytanie odsetka z małej próby jako pewnej prawdy.',
});

// ───────────────────────────── dobierz metodę ─────────────────────────────

const M_ENTRIES = 40;
const M_SESSIONS = 15;
const M_MEDIAN_S = 3;
const M_FRAMES = 20;
const M_NORM_MS = 12.5;

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.A5-z5',
  title: 'Który test z katalogu',
  prompt: 'Dobierz test do każdej sytuacji.',
  options: [
    { id: 'dwumianowy', label: 'test dwumianowy (zob. 8.A5)' },
    { id: 'znakow', label: 'test znaków (zob. 8.A3)' },
    { id: 't', label: 'test t (zob. 8.A2)' },
  ],
  scenarios: [
    { id: 'a', text: `Przycięcie tak/nie przy ${fmtInt(M_ENTRIES)} wejściach do Tunelu; norma: szansa ${refPct}.`, correct: 'dwumianowy', why: 'Dane tak/nie i norma dla odsetka: liczba „tak” w niezależnych próbach ma rozkład dwumianowy.' },
    { id: 'b', text: `Czasy ładowania ${fmtInt(M_SESSIONS)} sesji na Tarasie; norma: mediana ${fmtInt(M_MEDIAN_S)} s.`, correct: 'znakow', why: 'Norma dotyczy mediany czasów o długim ogonie. Test znaków to też test dwumianowy, tylko zastosowany do znaków „powyżej/poniżej normy” z szansą pół.' },
    { id: 'c', text: `Średni czas klatki ${fmtInt(M_FRAMES)} sesji w Holu; norma: średnia ${fmtNum(M_NORM_MS, 1)} ms.`, correct: 't', why: 'Liczby ciągłe i norma dla średniej, rozrzut nieznany: test t dla jednej próby.' },
  ],
  hints: [
    'Najpierw typ danych: tak/nie czy liczby ciągłe (zob. 0.2)?',
    'Potem: o jaką miarę pyta norma — odsetek, medianę czy średnią?',
    'Tak/nie z normą odsetka → dwumianowy; mediana → znaków; średnia → t.',
  ],
  explanation: 'Typ danych i miara z normy wyznaczają test. Test znaków to szczególny przypadek testu dwumianowego: zamienia czasy na znaki i sprawdza je z szansą pół.',
  samples: { correct: { a: 'dwumianowy', b: 'znakow', c: 't' }, wrong: { a: 't', b: 'znakow', c: 't' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictMax, method];
export const TASK_ORDER = ['8.A5-z1', '8.A5-z2', '8.A5-z3', '8.A5-z4', '8.A5-z5'];
