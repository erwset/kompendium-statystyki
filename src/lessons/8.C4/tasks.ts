/**
 * Lekcja 8.C4 — zadania: (1) stałe 1 — p ze wszystkich układów dla czterech par, (2) kolejność kroków testu,
 * (3) stałe 2 — znajdź błąd w notatce, (4) stałe 3 — złam założenie: efekt uczenia (te same światy co pułapka 2).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { OrderTask, Task } from '../../engine/types';
import { ALPHA, LEARN_EXPECTED, LEARN_THRESHOLD, LEARN_VALUES, LEARN_WORLDS, N, NOTE, STREAM_LEARN, Z1, Z1_RESULT, detailsOf, learningFor, sumOf } from './model';

const d1 = (v: number): string => (v > 0 ? fmtSigned(v, 1) : fmtFixed(v, 1));
const a1 = (v: number): string => fmtFixed(v, 1);

// ───────────────────────────── zadanie 1 (stałe 1) ─────────────────────────────

const Z1_SUM = sumOf(Z1);
const Z1_ALL = 2 ** Z1.length;
const Z1_SUMS: number[] = Array.from({ length: Z1_ALL }, (_, m) => Math.round(Z1.reduce((s, v, i) => s + ((m >> i) & 1 ? -v : v), 0) * 10) / 10);
const Z1_EXTREME = detailsOf(Z1_RESULT).extreme;
/** Sumy ± wg odległości od zera malejąco, z krotnością. */
const Z1_GROUPS = [...new Set(Z1_SUMS.map(Math.abs))].sort((a, b) => b - a).map((v) => ({ v, k: Z1_SUMS.filter((s) => s === v).length }));
const Z1_TAIL = Z1_SUMS.filter((s) => Math.abs(s) >= Math.abs(Z1_SUM) - 1e-9).sort((a, b) => a - b);
const sumsText = Z1_GROUPS.map((g) => `±${a1(g.v)}${g.k > 1 ? ` (${fmtCount(g.k, 'raz', 'razy', 'razy')})` : ''}`).join('; ');
const sumExpr = Z1.map((v, i) => (i === 0 ? a1(v) : v < 0 ? ` − ${a1(-v)}` : ` + ${a1(v)}`)).join('');

const byHand = byHandTask({
  id: '8.C4-z1',
  title: 'Wszystkie układy dla czterech par',
  prompt: `${fmtCount(Z1.length, 'para', 'pary', 'par')}, różnice po − przed: ${Z1.map(d1).join('; ')} ms. Miara: suma różnic (to samo co średnia, tylko bez dzielenia przez liczbę par). **Ile wynosi p dwustronne ze wszystkich układów znaków?** Podaj z trzema miejscami po przecinku.`,
  result: Z1_RESULT,
  answer: Z1_RESULT.pValue,
  digits: 3,
  tolerance: 0.005,
  solution: [
    `Obserwowana suma = ${sumExpr} = ${a1(Z1_SUM)}.`,
    `Układów jest ${Z1.map(() => '2').join(' × ')} = ${fmtInt(Z1_ALL)}. Ich sumy: ${sumsText}.`,
    `Co najmniej tak daleko od zera jak ${a1(Math.abs(Z1_SUM))}: ${Z1_TAIL.map(d1).join('; ')} — ${fmtCount(Z1_EXTREME, 'układ', 'układy', 'układów')}.`,
    `p = ${fmtInt(Z1_EXTREME)} / ${fmtInt(Z1_ALL)} = ${fmtFixed(Z1_RESULT.pValue, 3)}. Bez „+1”: prawdziwy układ jest wśród wszystkich policzonych.`,
  ],
  mistakes: [
    { value: Z1_EXTREME / 2 / Z1_ALL, message: 'To tylko jedna strona. Pytanie jest dwustronne: liczą się też sumy co najmniej tak daleko od zera po stronie dodatniej.' },
    { value: (Z1_EXTREME + 1) / (Z1_ALL + 1), message: 'Wzór z „+1” jest dla losowych odwróceń. Tu policzone są wszystkie układy, łącznie z prawdziwym, więc dzielimy liczbę skrajnych przez liczbę wszystkich.' },
  ],
  hints: [
    `Każda różnica może mieć dwa znaki. Ile układów daje ${fmtCount(Z1.length, 'para', 'pary', 'par')}?`,
    `Układów jest ${fmtInt(Z1_ALL)}. Wypisz sumy z wartości ${fmtList(Z1.map((v) => a1(Math.abs(v))))}, każdą ze znakiem plus albo minus.`,
    `Sumy: ${sumsText}. Co najmniej ${a1(Math.abs(Z1_SUM))} od zera: ${fmtCount(Z1_EXTREME, 'układ', 'układy', 'układów')}, p = ${fmtInt(Z1_EXTREME)} / ${fmtInt(Z1_ALL)} = ${fmtFixed(Z1_RESULT.pValue, 3)}.`,
  ],
  explanation: `Przy ${fmtCountCase(Z1.length, 'parze', 'parach')} świat sceptyka ma tylko ${fmtInt(Z1_ALL)} układów, więc nawet najbardziej skrajny wynik dałby p = 2 / ${fmtInt(Z1_ALL)} = ${fmtFixed(2 / Z1_ALL, 3)}. Mała liczba par ogranicza najmniejsze możliwe p.`,
});

// ───────────────────────────── zadanie 2: kolejność ─────────────────────────────

const order: OrderTask = {
  kind: 'kolejnosc',
  id: '8.C4-z2',
  title: 'Kolejność kroków testu permutacyjnego dla par',
  prompt: 'Ułóż kroki testu permutacyjnego dla par w kolejności, w jakiej się je wykonuje.',
  items: [
    { id: 'plan', text: 'Zapisz w planie miarę, zanim zobaczysz dane.', why: 'Miara wybrana po obejrzeniu danych to [[ogród rozwidlających się ścieżek]]: wartość p przestaje znaczyć to, co mówi.' },
    { id: 'roznice', text: 'Policz różnicę po − przed dla każdej jednostki.', why: 'Jednostką testu jest para; dalej pracujemy tylko na różnicach.' },
    { id: 'miara', text: 'Policz miarę na prawdziwych różnicach.', why: 'To liczba, którą porównamy ze światem bez efektu.' },
    { id: 'odwroc', text: 'Odwróć losowo znaki różnic i policz miarę.', why: 'Jeden świat sceptyka: każda różnica z szansą ½ zmienia znak.' },
    { id: 'powtorz', text: 'Powtórz poprzedni krok tysiące razy albo wypisz wszystkie układy.', why: 'Z wielu światów powstaje rozkład miary bez efektu.' },
    { id: 'odsetek', text: 'Policz odsetek co najmniej tak skrajnych.', why: 'To wartość p: ze wszystkich układów — odsetek; z losowania — (skrajne + 1) / (losowania + 1).' },
  ],
  hints: [
    'Co musi się stać, zanim w ogóle otworzysz dane?',
    'Miarę liczy się najpierw na prawdziwych danych, dopiero potem w światach sceptyka.',
    'Plan → różnice → miara → jedno odwrócenie → wiele odwróceń → odsetek.',
  ],
  explanation: 'Jedyny krok, którego nie da się naprawić później, to pierwszy: miara musi być wybrana, zanim dane podpowiedzą, która „wychodzi”.',
  samples: { correct: ['plan', 'roznice', 'miara', 'odwroc', 'powtorz', 'odsetek'], wrong: ['roznice', 'miara', 'plan', 'odwroc', 'powtorz', 'odsetek'] },
};

// ───────────────────────────── zadanie 3 (stałe 2): znajdź błąd ─────────────────────────────

const wrongP = NOTE.extreme / NOTE.flips;
const rightP = (NOTE.extreme + 1) / (NOTE.flips + 1);
const findError = findErrorTask({
  id: '8.C4-z3',
  context: `Notatka analityka po teście buildu na ${fmtCountCase(NOTE.players, 'graczu', 'graczach')}.`,
  segments: [
    { text: `${fmtInt(NOTE.players)} graczy przed i po; test permutacyjny: przetasowałem wszystkie ${fmtInt(2 * NOTE.players)} wartości między „przed” i „po”.`, isError: true, why: 'To test dwóch grup (zob. 7.1): miesza graczy między sobą i gubi pary. Dla par odwracamy znaki różnic w obrębie gracza.' },
    { text: 'Miara: p90 różnic, zapisana w planie przed analizą.', isError: false, why: 'Dowolna miara jest dozwolona, jeśli wybrano ją przed obejrzeniem danych.' },
    { text: `${fmtInt(NOTE.flips)} odwróceń, ${fmtInt(NOTE.extreme)} skrajne, więc p = ${fmtInt(NOTE.extreme)} / ${fmtInt(NOTE.flips)} = ${fmtFixed(wrongP, 4)}.`, isError: true, why: `Przy losowych odwróceniach liczymy też prawdziwy układ: p = (${fmtInt(NOTE.extreme)} + 1) / (${fmtInt(NOTE.flips)} + 1) = ${fmtFixed(rightP, 4)}.` },
    { text: 'Kolejność buildów u graczy losowałem.', isError: false, why: 'Dzięki temu uczenie się trasy nie przesuwa wszystkich różnic w jedną stronę.' },
  ],
  correctReasoning: `Dla ${fmtInt(NOTE.players)} par: różnice po − przed, miara z planu (p90), losowe odwracanie znaków w parach ${fmtInt(NOTE.flips)} razy, p = (${fmtInt(NOTE.extreme)} + 1) / (${fmtInt(NOTE.flips)} + 1) = ${fmtFixed(rightP, 4)}; losowa kolejność buildów chroni założenie symetrii.`,
  hints: ['Co sceptykowi wolno zamieniać w danych sparowanych?', 'Przypomnij sobie wzór na p z losowych tasowań (zob. 7.1).', `Błędne są zdania o tasowaniu wszystkich ${fmtInt(2 * NOTE.players)} wartości i o p bez „+1”.`],
  explanation: 'Dwa błędy, dwa różne: zły świat bez efektu (tasowanie grup zamiast znaków w parach) i zły wzór na p z losowania.',
});

// ───────────────────────────── zadanie 4 (stałe 3): złam założenie ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.C4-z4',
  title: 'Uczenie się trasy',
  prompt: `${fmtCount(N, 'gracz', 'graczy', 'graczy')}, build bez żadnego efektu, ale gracze uczą się trasy, a drugi pomiar jest zawsze później. **Znajdź najmniejszy efekt uczenia, przy którym test (dokładne odwracanie znaków, średnia) alarmuje w ponad ${fmtPct(LEARN_THRESHOLD)} światów.**`,
  param: { id: 'learn', label: 'efekt uczenia', values: LEARN_VALUES, format: (v) => `${fmtNum(v, 1)} ms`, help: 'O ile drugi pomiar jest krótszy tylko dlatego, że jest drugi.' },
  rates: (env) => learningFor(env.seed, () => env.rng(STREAM_LEARN)).fixed,
  threshold: LEARN_THRESHOLD,
  pick: 'smallest',
  expected: LEARN_EXPECTED,
  worlds: LEARN_WORLDS,
  rateName: `alarmy (p < ${fmtPct(ALPHA)})`,
  readouts: (value, env) => {
    const r = learningFor(env.seed, () => env.rng(STREAM_LEARN));
    return [{ label: 'to samo przy losowej kolejności buildów', text: fmtPct(r.random[LEARN_VALUES.indexOf(value)], 1) }];
  },
  hints: [
    `Przy zerowym uczeniu test trzyma swoje ${fmtPct(ALPHA)}.`,
    'Uczenie przesuwa wszystkie różnice w jedną stronę, więc znak różnicy przestaje być losowy.',
    `Przejście przez próg ${fmtPct(LEARN_THRESHOLD)} leży między ${fmtNum(LEARN_VALUES[2], 1)} a ${fmtNum(LEARN_VALUES[3], 1)} ms.`,
  ],
  explanation: `Już ${fmtNum(LEARN_EXPECTED, 1)} ms uczenia wystarcza, żeby test alarmował kilka razy częściej niż ${fmtPct(ALPHA)}. Odczyt „losowa kolejność buildów” pokazuje lekarstwo: alarmy wracają w okolice ${fmtPct(ALPHA)}.`,
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [order];
export const TASK_ORDER = ['8.C4-z1', '8.C4-z2', '8.C4-z3', '8.C4-z4'];
