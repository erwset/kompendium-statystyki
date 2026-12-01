/**
 * Lekcja 8.B5 — zadania: trzy stałe (fabryki szablonu karty) + liczbowe „U z sumy rang” i „dobierz metodę”.
 * Liczby liczone tutaj z tych samych stałych i funkcji co w karcie (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, NumericTask, Task } from '../../engine/types';
import { mannWhitneyU } from '../../stats/htest';
import { ALPHA, LOAD_MEDIAN_SEC, STREAM_TRAP, TRAP_N, TRAP_THRESHOLD, TRAP_WORLDS, TRAP_X, lessonData, mw, trapWorlds, winsAfter, type TrapWorlds } from './model';

const list = (xs: number[]): string => xs.map((x) => fmtNum(x, 1)).join('; ');

// ───────────────────────────── stałe 1: policz U ręcznie ─────────────────────────────

export const Z1_BEFORE = [3.1, 3.6, 4.4, 5.2];
export const Z1_AFTER = [2.7, 2.9, 3.3, 3.8, 4.0];
const z1 = mannWhitneyU(Z1_AFTER, Z1_BEFORE, { method: 'exact' });
const z1Pairs = Z1_BEFORE.length * Z1_AFTER.length;
const z1Rows = Z1_BEFORE.map((b) => Z1_AFTER.filter((a) => a < b));

const byHand = byHandTask({
  id: '8.B5-z1',
  title: 'Policz U ręcznie',
  prompt: `Przed: ${list(Z1_BEFORE)} s. Po: ${list(Z1_AFTER)} s. W ilu z ${fmtInt(z1Pairs)} par (jedna sesja przed, jedna po) sesja „po” ładuje się krócej?`,
  result: z1,
  digits: 0,
  tolerance: 0,
  solution: [
    ...Z1_BEFORE.map((b, i) => `Sesja przed ${fmtNum(b, 1)} s: krótsze od niej sesje po — ${z1Rows[i].length === 0 ? 'brak' : list(z1Rows[i])} (${fmtInt(z1Rows[i].length)}).`),
    `U = ${z1Rows.map((r) => fmtInt(r.length)).join(' + ')} = ${fmtInt(z1.statistic)}.`,
  ],
  mistakes: [
    { value: z1Pairs - z1.statistic, message: 'To pary, w których sesja „po” jest dłuższa — tę liczbę podaje scipy dla mannwhitneyu(po, przed). Pytanie dotyczy par, w których „po” jest krótsza.' },
    { value: z1Pairs, message: 'To liczba wszystkich par. Policz tylko te, w których sesja „po” wygrywa.' },
    { value: Z1_BEFORE.length + Z1_AFTER.length, message: 'To liczba sesji, nie par. Każdą sesję przed zestaw z każdą sesją po.' },
  ],
  hints: [
    'Idź po kolei po sesjach „przed” i dla każdej policz krótsze sesje „po”.',
    `Dla ${fmtNum(Z1_BEFORE[0], 1)} s krótsze są ${fmtCount(z1Rows[0].length, 'sesja', 'sesje', 'sesji')} po.`,
    `${z1Rows.map((r) => fmtInt(r.length)).join(' + ')} = ${fmtInt(z1.statistic)}.`,
  ],
  explanation: `Szansa przewagi = ${fmtInt(z1.statistic)} / ${fmtInt(z1Pairs)} = ${fmtFixed(z1.statistic / z1Pairs, 2)}, prawie tyle co w karcie (${fmtFixed(mw(lessonData()).statistic / (lessonData().before.length * lessonData().after.length), 2)}). Ale p dokładne = ${fmtFixed(z1.pValue, 2)}: przy ${fmtInt(Z1_BEFORE.length + Z1_AFTER.length)} sesjach taki odsetek wygranych często daje sam przypadek.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const card = mw(lessonData());
const cardShare = card.statistic / (lessonData().before.length * lessonData().after.length);

const findError = findErrorTask({
  id: '8.B5-z4',
  context: 'Notatka analityka po porównaniu czasów ładowania w Tarasie (te same sesje co w karcie).',
  segments: [
    { text: 'Pytanie: czy ładowania po zmianie są zwykle krótsze — dlatego test Manna–Whitneya.', isError: false, why: 'Dobrze: „zwykle krótsze” to dokładnie szansa przewagi, o którą pyta ten test.' },
    { text: `p = ${fmtP(card.pValue)}, więc mediana czasu ładowania spadła.`, isError: true, why: 'Test dotyczy szansy przewagi (kto zwykle wygrywa w parze), nie mediany. O medianę pyta test mediany Mooda (8.B7) albo bootstrap mediany.' },
    { text: `Szansa przewagi ${fmtFixed(cardShare, 2)}: w ${fmtPct(cardShare)} losowych par nowa wersja jest szybsza.`, isError: false, why: 'Dobrze: to wprost odczyt odsetka wygranych par.' },
    { text: 'Średni czas czekania też na pewno spadł.', isError: true, why: `Rangi nie widzą, o ile sesja jest dłuższa. Jedna sesja ${fmtNum(Math.max(...lessonData().after), 1)} s może podnieść średnią — o średnią pyta Welch.` },
  ],
  correctReasoning: `Mann–Whitney pokazał, że w ${fmtPct(cardShare)} losowych par nowa wersja ładuje się szybciej (p = ${fmtP(card.pValue)}). Nie mówi nic wprost ani o medianie, ani o średnim czasie czekania.`,
  hints: ['O co dokładnie pyta test Manna–Whitneya?', 'Czego rangi nie widzą?', 'Błędne są zdania o medianie i o średniej: test mówi tylko o szansie przewagi.'],
  explanation: 'Dwa typowe przeskoki: „Mann–Whitney to test median” i „istotny, więc średnio krócej”. Oba przypisują testowi pytanie, którego nie zadaje.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const trapMemo = new Map<number, TrapWorlds>();
export function trapFor(env: Env): TrapWorlds {
  let w = trapMemo.get(env.seed);
  if (!w) {
    w = trapWorlds(env.rng(STREAM_TRAP), TRAP_WORLDS);
    trapMemo.set(env.seed, w);
  }
  return w;
}

const breakAssumption = breakAssumptionTask({
  id: '8.B5-z3',
  title: 'Mediany równe, a test alarmuje',
  prompt: `${fmtInt(TRAP_N)} + ${fmtInt(TRAP_N)} sesji, mediana świata w obu grupach ta sama (${fmtNum(LOAD_MEDIAN_SEC)} s). W grupie „po” ładowania dłuższe niż mediana mnożymy przez X. **Znajdź najmniejsze X, przy którym Mann–Whitney odrzuca w ponad ${fmtPct(TRAP_THRESHOLD)} światów** — choć mediany są równe.`,
  param: { id: 'x', label: 'X — mnożnik ładowań powyżej mediany', values: TRAP_X, format: (v) => fmtNum(v, 1) },
  rates: (env) => trapFor(env).alarm,
  threshold: TRAP_THRESHOLD,
  pick: 'smallest',
  expected: 1.3,
  worlds: TRAP_WORLDS,
  rateName: 'odrzucenia',
  readouts: (value, env) => {
    const k = TRAP_X.indexOf(value);
    return [{ label: 'szansa, że sesja po jest dłuższa', text: fmtFixed(trapFor(env).longer[k], 2), value: trapFor(env).longer[k] }];
  },
  hints: [
    `Przy X = ${fmtNum(TRAP_X[0], 1)} nic się nie zmienia — odrzuceń jest ok. ${fmtPct(ALPHA)}.`,
    'Mediana stoi, ale górna połowa się wydłuża — losowa para częściej wypada na niekorzyść „po”.',
    `Przejście przez próg leży między ${fmtNum(TRAP_X[2], 1)} a ${fmtNum(TRAP_X[3], 1)}.`,
  ],
  explanation: 'Mediana się nie rusza, ale szansa, że sesja po jest dłuższa, rośnie powyżej 0,5 — o to pyta test i to się zmieniło. Przy dużych grupach nawet mała zmiana szansy przewagi daje alarm.',
});

// ───────────────────────────── U z sumy rang ─────────────────────────────

const Z2_N = 10;
const Z2_RANK_SUM = 130;
const z2Min = (Z2_N * (Z2_N + 1)) / 2;
const z2U = Z2_RANK_SUM - z2Min;

const ranksTask: NumericTask = {
  kind: 'liczbowe',
  id: '8.B5-z2',
  title: 'U z sumy rang',
  prompt: `${fmtInt(Z2_N)} sesji przed i ${fmtInt(Z2_N)} po; w łącznym szeregu ${fmtInt(2 * Z2_N)} sesji suma rang grupy „przed” wynosi ${fmtInt(Z2_RANK_SUM)}. W ilu parach (jedna sesja przed, jedna po) sesja przed jest dłuższa?`,
  answer: z2U,
  tolerance: 0,
  answerText: fmtInt(z2U),
  mistakes: [
    { value: Z2_RANK_SUM, message: 'To sama suma rang. Trzeba od niej odjąć najmniejszą możliwą sumę rang grupy przed.' },
    { value: Z2_RANK_SUM - Z2_N * (Z2_N + 1), message: 'Odjęte za dużo: najmniejsza suma rang to liczba sesji × (liczba sesji + 1) / 2 — z dzieleniem przez 2.' },
    { value: Z2_N * Z2_N - z2U, message: 'To pary, w których sesja przed jest krótsza — strona odwrotna.' },
  ],
  hints: [`Najmniejsza możliwa suma rang ${fmtInt(Z2_N)} sesji to 1 + 2 + … + ${fmtInt(Z2_N)}.`, `To ${fmtInt(Z2_N)} × ${fmtInt(Z2_N + 1)} / 2 = ${fmtInt(z2Min)}.`, `${fmtInt(Z2_RANK_SUM)} − ${fmtInt(z2Min)} = ${fmtInt(z2U)}.`],
  solution: [
    `najmniejsza suma rang przed = ${fmtInt(Z2_N)} × ${fmtInt(Z2_N + 1)} / 2 = ${fmtInt(z2Min)}`,
    `U = suma rang przed − najmniejsza suma rang = ${fmtInt(Z2_RANK_SUM)} − ${fmtInt(z2Min)} = ${fmtInt(z2U)}`,
  ],
  explanation: `Każda sesja przed ma rangę o 1 większą za każdą krótszą sesję — tę z „po” liczymy jako wygraną, tę z „przed” odejmujemy w ${fmtInt(z2Min)}. Szansa przewagi = ${fmtInt(z2U)} / ${fmtInt(Z2_N * Z2_N)} = ${fmtFixed(z2U / (Z2_N * Z2_N), 2)}.`,
  samples: { correct: fmtInt(z2U), wrong: fmtInt(Z2_RANK_SUM) },
};

// ───────────────────────────── dobierz metodę ─────────────────────────────

const methodTask: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.B5-z5',
  title: 'Które pytanie, który test?',
  prompt: 'Producent zadaje trzy pytania o te same ładowania przed i po zmianie. Do każdego dobierz test.',
  options: [
    { id: 'welch', label: 'test t Welcha (8.B3)' },
    { id: 'mw', label: 'test Manna–Whitneya (8.B5)' },
    { id: 'boot', label: 'bootstrap dwóch prób dla mediany (8.B2)' },
  ],
  scenarios: [
    { id: 'a', text: 'Czy łączny czas czekania wszystkich graczy spadł?', correct: 'welch', why: 'Łączny czas = średni czas × liczba sesji, więc pytanie dotyczy średniej (zob. 3.20).' },
    { id: 'b', text: 'Czy gracz po zmianie zwykle czeka krócej?', correct: 'mw', why: '„Zwykle krócej” to szansa przewagi — odsetek wygranych par.' },
    { id: 'c', text: 'O ile spadła mediana czasu ładowania i z jakim przedziałem?', correct: 'boot', why: 'Pytanie o medianę z przedziałem: bootstrap mediany daje i różnicę, i przedział.' },
  ],
  hints: ['Przetłumacz każde pytanie na miarę: średnia, szansa przewagi czy mediana?', 'Suma czasów = średni czas × liczba sesji.', 'Łączny czas → średnia → Welch; „zwykle” → pary → Mann–Whitney; mediana z przedziałem → bootstrap.'],
  explanation: 'Trzy pytania o te same dane prowadzą do trzech różnych miar — i do trzech różnych testów, które mogą dać różne odpowiedzi.',
  samples: { correct: { a: 'welch', b: 'mw', c: 'boot' }, wrong: { a: 'mw', b: 'mw', c: 'boot' } },
};

/** Sprawdzenie kierunku w zadaniu 1 (ta sama konwencja co karta). */
export const Z1_U = winsAfter(Z1_BEFORE, Z1_AFTER);

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [ranksTask, methodTask];
export const TASK_ORDER = ['8.B5-z1', '8.B5-z2', '8.B5-z3', '8.B5-z4', '8.B5-z5'];
