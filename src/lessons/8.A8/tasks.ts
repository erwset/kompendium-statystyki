/**
 * Lekcja 8.A8 — zadania: trzy stałe z fabryk szablonu karty (policz miarę ręcznie, znajdź błąd, złam założenie).
 * Liczby w treściach liczone z tych samych stałych i funkcji co odpowiedzi (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, Task } from '../../engine/types';
import { chi2Sf } from '../../stats/dist';
import { varianceChiSquareTest } from '../../stats/htest';
import {
  ALPHA,
  OFFLINE_MIX,
  OFFLINE_SHARES,
  SD_NORM,
  STREAM_TASK,
  STUTTER_RATIO,
  TASK_ANSWER,
  TASK_N,
  TASK_SHARES,
  TASK_THRESHOLD,
  TASK_WORLDS,
  alarmRates,
  sumOf,
} from './model';

const list = (xs: readonly number[]): string => xs.map((x) => fmtNum(x, 1)).join('; ');

// ───────────────────────────── stałe 1: policz miarę ręcznie ─────────────────────────────

const T1 = [12.0, 14.5, 10.5, 13.5, 12.0];
const t1 = varianceChiSquareTest(T1, SD_NORM, 'two-sided');
const t1n = T1.length;
const t1mean = sumOf(T1) / t1n;
const t1sq = T1.map((x) => (x - t1mean) ** 2);
const t1ss = sumOf(t1sq);
const t1var = t1ss / (t1n - 1);
const t1ref = SD_NORM * SD_NORM;
const t1stat = t1ss / t1ref;
const t1df = t1n - 1;

const byHand = byHandTask({
  id: '8.A8-z1',
  prompt: `Pięć sesji Holu: ${list(T1)} ms; norma odchylenia ${fmtNum(SD_NORM, 1)} ms. Ile wynosi miara testu chi-kwadrat dla wariancji? (Podaj z dokładnością do dwóch miejsc po przecinku.)`,
  result: t1,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `Średnia = ${fmtNum(sumOf(T1), 1)} / ${fmtInt(t1n)} = ${fmtNum(t1mean, 1)} ms.`,
    `Kwadraty odchyleń od średniej: ${t1sq.map((q) => fmtNum(q, 2)).join(' + ')} = ${fmtNum(t1ss, 1)}.`,
    `Wariancja normy = ${fmtNum(SD_NORM, 1)} × ${fmtNum(SD_NORM, 1)} = ${fmtFixed(t1ref, 2)}.`,
    `Miara = suma kwadratów odchyleń / wariancja normy = ${fmtNum(t1ss, 1)} / ${fmtFixed(t1ref, 2)} = ${fmtFixed(t1stat, 2)}.`,
  ],
  mistakes: [
    { value: t1ss / SD_NORM, message: 'Dzielisz przez odchylenie normy, a potrzebna jest jej wariancja: odchylenie razy odchylenie.' },
    { value: t1var / t1ref, message: 'Brakuje mnożenia przez liczbę sesji minus 1: wariancję z próby dzielimy przez wariancję normy dopiero po tym mnożeniu.' },
    { value: (t1n * t1var) / t1ref, message: 'Mnożysz przez liczbę sesji, a trzeba przez liczbę sesji minus 1 (suma kwadratów to wariancja z próby razy liczba sesji minus 1).' },
  ],
  hints: [
    'Zacznij od średniej i odchyleń sesji od niej.',
    `Wariancja normy to ${fmtNum(SD_NORM, 1)} × ${fmtNum(SD_NORM, 1)}; z odchyleń od średniej zrób kwadraty i je dodaj.`,
    `Średnia ${fmtNum(t1mean, 1)}; kwadraty ${t1sq.map((q) => fmtNum(q, 2)).join(' + ')} = ${fmtNum(t1ss, 1)}; miara = ${fmtNum(t1ss, 1)} / ${fmtFixed(t1ref, 2)} = ${fmtFixed(t1stat, 2)}.`,
  ],
  explanation: `To ${fmtInt(t1df)} stopnie swobody, więc średnia rozkładu chi-kwadrat wynosi ${fmtInt(t1df)}. Miara ${fmtFixed(t1stat, 2)} leży blisko niej, więc wynik jest zwyczajny: p dwustronnie ${fmtFixed(t1.pValue, 2)}, pole prawego ogona ${fmtFixed(chi2Sf(t1stat, t1df), 2)}.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_N = 12;
const E_SD = 2.0;
const E_DF = E_N - 1;
const eBad = (E_DF * E_SD) / SD_NORM;
const eGood = (E_DF * E_SD * E_SD) / (SD_NORM * SD_NORM);

const findError = findErrorTask({
  id: '8.A8-z2',
  context: 'Notatka analityka po zmianie poziomów szczegółowości w Holu (średni sprzęt).',
  segments: [
    { text: `Odchylenie z ${fmtInt(E_N)} sesji wynosi ${fmtNum(E_SD, 1)} ms, norma ${fmtNum(SD_NORM, 1)} ms.`, isError: false, why: 'Dobrze: to komplet danych do testu — odchylenie z próby, liczba sesji i norma.' },
    {
      text: `Miara = ${fmtInt(E_DF)} × ${fmtNum(E_SD, 1)} / ${fmtNum(SD_NORM, 1)} = ${fmtFixed(eBad, 1)}.`,
      isError: true,
      why: `Do wzoru wchodzą wariancje, nie odchylenia: ${fmtInt(E_DF)} × ${fmtNum(E_SD ** 2)} / ${fmtFixed(SD_NORM ** 2, 2)} = ${fmtFixed(eGood, 1)}.`,
    },
    { text: `Dane mają kilka sesji z przycięciami, ale przy ${fmtInt(E_N)} sesjach to bez znaczenia.`, isError: true, why: 'Ten test jest szczególnie wrażliwy na ogony: sesje z przycięciami mogą go uruchomić bez żadnej zmiany rozrzutu, a liczba sesji tego nie ratuje.' },
    { text: `Przedział dla odchylenia liczę z granic rozkładu chi-kwadrat o ${fmtInt(E_DF)} stopniach swobody.`, isError: false, why: `Dobrze: ${fmtInt(E_N)} sesji to ${fmtInt(E_DF)} stopni swobody (liczba sesji − 1).` },
  ],
  correctReasoning: `Miara = ${fmtInt(E_DF)} × ${fmtNum(E_SD ** 2)} / ${fmtFixed(SD_NORM ** 2, 2)} = ${fmtFixed(eGood, 1)} (wariancje, nie odchylenia). Sesje z przycięciami psują założenie o dzwonie nawet przy ${fmtInt(E_N)} sesjach. Reszta notatki jest poprawna.`,
  hints: ['Czy do wzoru wchodzą odchylenia, czy ich kwadraty?', 'Które założenie testu jest tu najważniejsze i czy liczba sesji je ratuje?', 'Błędne są zdanie z rachunkiem miary i zdanie o sesjach z przycięciami.'],
  explanation: 'Dwa typowe skróty: odchylenia zamiast wariancji w rachunku miary oraz przekonanie, że kilka sesji z przycięciami nie szkodzi. Test wariancji szkodę widzi jako „wzrost rozrzutu”, którego nie było.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const OFF_2 = OFFLINE_MIX[TASK_N][OFFLINE_SHARES.indexOf(TASK_ANSWER / 100)];

const breakAssumption = breakAssumptionTask({
  id: '8.A8-z3',
  prompt: `Zestaw ma ${fmtInt(TASK_N)} sesji Holu, a prawdziwy rozrzut jest równy normie — zmiany nie ma. Część sesji to sesje z przycięciami (${STUTTER_RATIO} razy większy rozrzut, odchylenie całości bez zmian). Znajdź **najmniejszy** udział takich sesji, przy którym test alarmuje w ponad ${fmtPct(TASK_THRESHOLD)} światów.`,
  param: { id: 'udzial', label: 'udział sesji z przycięciami', values: TASK_SHARES, format: (v) => `${fmtInt(v)}%` },
  rates: (env: Env) => alarmRates(TASK_N, TASK_SHARES.map((p) => p / 100), TASK_WORLDS, env.rng(STREAM_TASK)),
  threshold: TASK_THRESHOLD,
  pick: 'smallest',
  expected: TASK_ANSWER,
  worlds: TASK_WORLDS,
  rateName: 'fałszywe alarmy',
  hints: [
    `Przy ${fmtInt(TASK_SHARES[0])}% założenie o dzwonie jest spełnione, więc test alarmuje rzadko (obiecane ${fmtPct(ALPHA)}).`,
    'Sesje z przycięciami to grubszy ogon, a test wariancji na ogony reaguje najmocniej.',
    `Przejście przez próg leży między ${fmtInt(TASK_SHARES[1])}% a ${fmtInt(TASK_SHARES[2])}% sesji z przycięciami.`,
  ],
  explanation: `Już ${fmtInt(TASK_ANSWER)}% takich sesji wystarcza, żeby test alarmował w ok. ${fmtPct(OFF_2, 0)} światów (rachunek na milionie światów) zamiast obiecanych ${fmtPct(ALPHA)} — a rozrzut w żadnym z nich się nie zmienił. Przy mniejszym udziale alarmów jest mniej niż próg, przy większym więcej.`,
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [];
export const TASK_ORDER = ['8.A8-z1', '8.A8-z2', '8.A8-z3'];
