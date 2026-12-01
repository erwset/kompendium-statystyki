/**
 * Lekcja 8.B11 — zadania: trzy stałe (policz χ² ręcznie, znajdź błąd, złam założenie na tabeli 10 + 10)
 * + wybór (tabela razy 10) i kolejność kroków. Liczby liczone ze stałych.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, krotnie } from '../../engine/format';
import { byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, ManipulationTask, OrderTask, Task } from '../../engine/types';
import { ALPHA, DEMO_K, HINT_K, MIN_EXPECTED, SMALL_K, SMALL_N, TIMES, brokenTable, cellsOf, chi, lessonData, minExpected, percentTable, scaleTable, smallTable, sumsOf, tableOf, zTestOf, type Table } from './model';
import { smallDemo, type SmallState } from './traps';

// ───────────────────────────── stałe 1: policz χ² ręcznie ─────────────────────────────

const T1: Table = [[48, 152], [32, 168]];
const t1 = chi(T1);
const t1Y = chi(T1, true);
const s1 = sumsOf(T1);
const c1 = cellsOf(T1);
const gap1 = Math.abs(c1[0].gap);
const z1 = Math.abs(zTestOf({ kBefore: T1[0][0], nBefore: s1.rows[0], kAfter: T1[1][0], nAfter: s1.rows[1] }).statistic);
const TOL1 = 0.02;

const byHand = byHandTask({
  id: '8.B11-z1',
  title: 'Tunel: policz χ²',
  prompt: `Tunel. Przed buildem: ${fmtInt(T1[0][0])} sesji z awarią i ${fmtInt(T1[0][1])} bez awarii. Po buildzie: ${fmtInt(T1[1][0])} z awarią i ${fmtInt(T1[1][1])} bez awarii. Policz χ² dla tej tabeli 2 × 2 (bez poprawki).`,
  result: t1,
  digits: 2,
  tolerance: TOL1,
  solution: [
    `Sumy: wiersze po ${fmtInt(s1.rows[0])}, kolumny ${fmtInt(s1.cols[0])} i ${fmtInt(s1.cols[1])}, razem ${fmtInt(s1.total)}.`,
    `Oczekiwane: awaria = ${fmtInt(s1.rows[0])} × ${fmtInt(s1.cols[0])} / ${fmtInt(s1.total)} = ${fmtInt(c1[0].exp)}; bez awarii = ${fmtInt(s1.rows[0])} × ${fmtInt(s1.cols[1])} / ${fmtInt(s1.total)} = ${fmtInt(c1[1].exp)} (tak samo w obu wierszach).`,
    `Odległość w każdej kratce: ${fmtInt(gap1)}, jej kwadrat ${fmtInt(gap1)} × ${fmtInt(gap1)} = ${fmtInt(gap1 * gap1)}.`,
    `χ² = ${fmtInt(gap1 * gap1)} / ${fmtInt(c1[0].exp)} + ${fmtInt(gap1 * gap1)} / ${fmtInt(c1[2].exp)} + ${fmtInt(gap1 * gap1)} / ${fmtInt(c1[1].exp)} + ${fmtInt(gap1 * gap1)} / ${fmtInt(c1[3].exp)} = ${fmtNum(c1[0].contrib)} + ${fmtNum(c1[2].contrib)} + ${fmtNum(c1[1].contrib)} + ${fmtNum(c1[3].contrib)} = ${fmtFixed(t1.statistic, 2)}.`,
  ],
  mistakes: [
    { value: t1Y.statistic, tolerance: TOL1, message: 'To wynik z poprawką Yatesa (odległość pomniejszona o pół). Zadanie prosi o χ² bez poprawki.' },
    { value: c1[0].contrib + c1[2].contrib, tolerance: TOL1, message: 'Policzone tylko kratki z awariami. Kratki „bez awarii” też dokładają swój wkład.' },
    { value: z1, tolerance: TOL1, message: 'To miara z testu dwóch odsetków. χ² dla tabeli 2 × 2 to jej kwadrat.' },
    { value: c1[0].contrib, tolerance: TOL1, message: 'To wkład jednej kratki. χ² to suma wkładów wszystkich czterech.' },
  ],
  hints: [
    `Oczekiwane = suma wiersza × suma kolumny / ${fmtInt(s1.total)}.`,
    `W każdej kratce odległość od oczekiwanej wynosi ${fmtInt(gap1)}.`,
    `${fmtNum(c1[0].contrib)} + ${fmtNum(c1[2].contrib)} + ${fmtNum(c1[1].contrib)} + ${fmtNum(c1[3].contrib)} = ${fmtFixed(t1.statistic, 2)}`,
  ],
  explanation: `W teście dwóch odsetków (zob. 8.B10) te same dane dały z = ${fmtFixed(z1, 1)}, a ${fmtFixed(z1, 1)} × ${fmtFixed(z1, 1)} = ${fmtFixed(z1 * z1, 1)}. Dla tabeli 2 × 2 χ² to kwadrat z, więc oba testy dają tę samą wartość p (${fmtP(t1.pValue)}).`,
});

// ───────────────────────────── wybór: tabela razy 10 ─────────────────────────────

const LT = tableOf(lessonData());
const chiL = chi(LT).statistic;
const chi10 = chi(scaleTable(LT, TIMES)).statistic;

const times: ChoiceTask = {
  kind: 'wybor',
  id: '8.B11-z2',
  title: 'Tabela pomnożona',
  prompt: `Pomnóż wszystkie cztery liczby w tabeli lekcji przez ${fmtInt(TIMES)} — odsetki awarii zostają te same. Co stanie się z χ²?`,
  options: [
    { id: 'bez', text: 'Nie zmieni się.', correct: false, why: 'Kusi, bo odsetki są te same. Ale χ² liczy odległości w sesjach, a te rosną razem z tabelą.' },
    { id: 'razy', text: `Wzrośnie ${fmtInt(TIMES)} razy.`, correct: true, why: `Odległości rosną ${fmtInt(TIMES)} razy, ich kwadraty ${fmtInt(TIMES * TIMES)} razy, a oczekiwane ${fmtInt(TIMES)} razy — każdy wkład rośnie ${fmtInt(TIMES)} razy: ${fmtFixed(chiL, 3)} → ${fmtFixed(chi10, 3)}.` },
    { id: 'kwadrat', text: `Wzrośnie ${fmtInt(TIMES * TIMES)} razy.`, correct: false, why: 'Kusi, bo w liczniku stoi kwadrat odległości. Ale mianownik (oczekiwane) też rośnie.' },
    { id: 'pierwiastek', text: `Wzrośnie mniej więcej ${krotnie(Math.sqrt(TIMES))} (pierwiastek z ${fmtInt(TIMES)}).`, correct: false, why: 'Kusi, bo tak rośnie miara z przy większej próbie. Ale χ² to kwadrat z, więc rośnie szybciej.' },
  ],
  hints: [
    'Co dzieje się z licznikiem wkładu, a co z mianownikiem?',
    `Licznik rośnie ${fmtInt(TIMES * TIMES)} razy, mianownik ${fmtInt(TIMES)} razy.`,
    `${fmtFixed(chiL, 3)} × ${fmtInt(TIMES)} = ${fmtFixed(chiL * TIMES, 3)}`,
  ],
  explanation: `Wkład kratki = kwadrat odległości / oczekiwane: licznik rośnie ${fmtInt(TIMES * TIMES)} razy, mianownik ${fmtInt(TIMES)} razy, więc χ² rośnie ${fmtInt(TIMES)} razy (${fmtFixed(chiL, 3)} → ${fmtFixed(chi10, 3)}). Dlatego sama liczba χ² nie mówi, jak duży jest efekt.`,
  samples: { correct: ['razy'], wrong: ['bez'] },
};

// ───────────────────────────── stałe 3: złam założenie (tabela 10 + 10) ─────────────────────────────

/** Wszystkie tabele 10 + 10 łamiące założenie; tabela z pułapek (i jej lustro) się nie liczy. */
const isTrapTable = (kB: number, kA: number): boolean => (kB === SMALL_K[0] && kA === SMALL_K[1]) || (kB === SMALL_K[1] && kA === SMALL_K[0]);
let brokenOthers = 0;
for (let kB = 0; kB <= SMALL_N; kB++) for (let kA = 0; kA <= SMALL_N; kA++) if (brokenTable(kB, kA) && !isTrapTable(kB, kA)) brokenOthers++;

const breakAssumption: ManipulationTask = {
  kind: 'manipulacja',
  id: '8.B11-z3',
  title: 'Złam założenie',
  prompt: `Tabela: ${fmtInt(SMALL_N)} sesji przed i ${fmtInt(SMALL_N)} po. Ustaw liczby awarii tak, żeby χ² (bez poprawki) ogłaszał p < ${fmtNum(ALPHA)}, a dokładny rachunek (p Fishera, gotowy odczyt) dawał p ≥ ${fmtNum(ALPHA)}. Znajdź taką tabelę inną niż ${fmtInt(SMALL_K[0])} i ${fmtInt(SMALL_K[1])} awarii z pułapek (jest ich jeszcze ${fmtInt(brokenOthers)}).`,
  demo: smallDemo(DEMO_K[0], DEMO_K[1], 'Suwaki ustawiają liczby awarii w każdej grupie. Odczyty: p z krzywej chi-kwadrat i p dokładne.'),
  check: (state) => {
    const s = state as SmallState;
    const t = smallTable(s.kB, s.kA);
    const pc = chi(t).pValue;
    if (isTrapTable(s.kB, s.kA)) return { ok: false, status: 'Tę tabelę znasz z pułapki — znajdź inną.' };
    if (brokenTable(s.kB, s.kA)) return { ok: true, status: `Krzywa ogłasza p < ${fmtNum(ALPHA)}, rachunek dokładny nie. Najmniejsza liczebność oczekiwana w tej tabeli: ${fmtFixed(minExpected(t), 1)} — poniżej ${fmtInt(MIN_EXPECTED)}.` };
    if (!(pc < ALPHA)) return { ok: false, status: `Krzywa chi-kwadrat nie ogłasza jeszcze p < ${fmtNum(ALPHA)} — potrzebna większa różnica.` };
    return { ok: false, status: `Oba rachunki dają p < ${fmtNum(ALPHA)} — różnica jest tak duża, że nawet dokładny ją potwierdza.` };
  },
  hints: ['Potrzebna duża różnica przy małych liczbach.', 'Spróbuj, gdy jedna grupa ma od zera do dwóch awarii.', `Na przykład ${fmtCount(HINT_K[0], 'awaria', 'awarie', 'awarii')} przed i ${fmtInt(HINT_K[1])} po.`],
  explanation: `Przy małych liczebnościach oczekiwanych krzywa chi-kwadrat źle opisuje miarę: p dla konkretnej tabeli bywa za małe. Gdy któraś oczekiwana jest poniżej ok. ${fmtInt(MIN_EXPECTED)}, licz dokładnie (zob. 8.B12).`,
  samples: { correct: { kB: HINT_K[0], kA: HINT_K[1] }, wrong: { kB: SMALL_K[0], kA: SMALL_K[1] } },
};

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const ls = sumsOf(LT);
const pt = percentTable(LT);
const rP = chi(pt);
const L = lessonData();
const dropPp = (100 * L.kBefore) / L.nBefore - (100 * L.kAfter) / L.nAfter;
const rr = L.kAfter / L.nAfter / (L.kBefore / L.nBefore);

const findError = findErrorTask({
  id: '8.B11-z4',
  context: `Notatka analityka: Arena, średni sprzęt, ${fmtInt(L.nBefore)} sesji przed buildem i ${fmtInt(L.nAfter)} po.`,
  segments: [
    { text: `Tabela: build × awaria, ${fmtInt(L.nBefore)} sesji na build.`, isError: false, why: 'Dobrze: tabela 2 × 2 z liczbami sesji.' },
    { text: `Wpisałem do testu odsetki (${fmtInt(pt[0][0])} / ${fmtInt(pt[0][1])} i ${fmtInt(pt[1][0])} / ${fmtInt(pt[1][1])}), wyszło p = ${fmtFixed(rP.pValue, 2)} — brak zmiany.`, isError: true, why: 'Do testu wpisuje się liczby sesji. Procenty udają tabelę ze stoma sesjami w wierszu i zaniżają χ².' },
    { text: `χ² = ${fmtFixed(chiL, 3)}, więc efekt jest duży.`, isError: true, why: `χ² rośnie z liczbą sesji, więc nie jest wielkością efektu. Efekt to spadek o ${fmtFixed(dropPp, 1)} punktu procentowego (ryzyko względne ${fmtFixed(rr, 2)}).` },
    { text: `Najmniejsza liczebność oczekiwana ${fmtInt(minExpected(LT))} — przybliżenie w porządku.`, isError: false, why: `Dobrze: wszystkie oczekiwane są dużo powyżej ok. ${fmtInt(MIN_EXPECTED)}.` },
  ],
  correctReasoning: `Tabela ${fmtInt(ls.total)} sesji: χ² = ${fmtFixed(chiL, 3)}, p = ${fmtFixed(chi(LT).pValue, 4)}; oczekiwane duże, więc przybliżenie działa. Odsetek awarii spadł o ${fmtFixed(dropPp, 1)} punktu procentowego — to jest wielkość efektu, nie χ².`,
  hints: ['W jakich jednostkach liczy się odległość od oczekiwanych?', `Co się stanie z χ² przy ${fmtInt(TIMES)} razy większej próbie?`, 'Błędne są zdania o odsetkach wpisanych do testu i o „dużym efekcie”.'],
  explanation: 'Dwa częste skróty: test liczony na procentach zamiast na liczbach sesji i odczyt samej liczby χ² jako siły efektu.',
});

// ───────────────────────────── kolejność ─────────────────────────────

const order: OrderTask = {
  kind: 'kolejnosc',
  id: '8.B11-z5',
  title: 'Ułóż kroki testu',
  prompt: 'Ułóż kroki testu chi-kwadrat dla tabeli 2 × 2 w kolejności.',
  items: [
    { id: 'a', text: 'Zbuduj tabelę liczb sesji (build × awaria).', why: 'Wszystko dalej liczy się z liczb sesji, nie z procentów.' },
    { id: 'b', text: 'Policz sumy wierszy i kolumn.', why: 'Oczekiwane wymagają sum brzegowych.' },
    { id: 'c', text: `Policz liczebności oczekiwane i sprawdź, czy najmniejsza wynosi co najmniej ok. ${fmtInt(MIN_EXPECTED)}.`, why: 'Suma wiersza × suma kolumny / suma wszystkich; warunek dotyczy oczekiwanych, więc sprawdzamy go od razu.' },
    { id: 'd', text: 'Dla każdej kratki policz (zaobserwowane − oczekiwane)² / oczekiwane.', why: 'To wkład kratki do miary.' },
    { id: 'e', text: 'Zsumuj wkłady.', why: 'Suma wkładów to χ².' },
    { id: 'g', text: 'Odczytaj p z rozkładu chi-kwadrat o 1 stopniu swobody.', why: 'Na końcu porównujemy miarę ze światem bez efektu.' },
  ],
  hints: ['Oczekiwane wymagają sum.', 'Warunek dotyczy oczekiwanych, nie zaobserwowanych.', 'Tabela, sumy, oczekiwane z warunkiem, wkłady, suma, wartość p.'],
  explanation: 'Sprawdzenie warunku zaraz po policzeniu oczekiwanych oszczędza rachunek, gdy trzeba przejść na test dokładny.',
  samples: { correct: ['a', 'b', 'c', 'd', 'e', 'g'], wrong: ['a', 'c', 'b', 'd', 'e', 'g'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [times, order];
export const TASK_ORDER = ['8.B11-z1', '8.B11-z2', '8.B11-z3', '8.B11-z4', '8.B11-z5'];
