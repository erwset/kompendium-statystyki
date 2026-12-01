/**
 * Lekcja 8.F3 — zadania: trzy stałe (eta kwadrat ręcznie, znajdź błąd, sesje jednego gracza) + predykcja i dobór miary.
 * Liczby liczone tutaj z tych samych stałych i funkcji co w krokach.
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, PredictTask, Task } from '../../engine/types';
import { pearson } from '../../stats/describe';
import { oneWayAnova } from '../../stats/htest';
import { ALPHA, M_VALUES, PLAYERS, PLAYER_ANSWER, PLAYER_THRESHOLD, PLAYER_WORLDS, SEGMENTS, STREAM_PLAYERS, P_FLOOR, X_POS, Y_MS, nullMeanEta, playerRatesFor } from './model';

// ───────────────────────────── stałe 1: eta kwadrat ręcznie ─────────────────────────────

export const Z1 = { names: ['wejście', 'środek', 'wyjście'], groups: [[15, 16], [21, 23], [16, 17]] } as const;
const z1all = Z1.groups.flat();
const z1grand = z1all.reduce((a, b) => a + b, 0) / z1all.length;
const z1means = Z1.groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
const z1per = Z1.groups[0].length;
const z1sq = z1means.map((m) => (m - z1grand) ** 2);
const z1sqSum = z1sq.reduce((a, b) => a + b, 0);
const z1between = z1per * z1sqSum;
const z1devs = z1all.map((v) => (v - z1grand) ** 2);
const z1total = z1devs.reduce((a, b) => a + b, 0);
export const Z1_ETA = z1between / z1total;
const n1 = (v: number): string => fmtNum(v, 2);

const byHand = byHandTask({
  id: '8.F3-z1',
  title: 'Policz eta kwadrat ręcznie',
  prompt: `${fmtInt(z1all.length)} sesji w Tunelu: ${Z1.names.map((n, i) => `${n} ${fmtList(Z1.groups[i].map((v) => fmtInt(v)))} ms`).join(', ')}. Policz eta kwadrat po trzech odcinkach (trzy miejsca po przecinku).`,
  result: oneWayAnova(Z1.groups.map((g) => [...g])),
  answer: Z1_ETA,
  digits: 3,
  tolerance: 0.01,
  solution: [
    `średnia ogólna = (${z1all.map((v) => fmtInt(v)).join(' + ')}) / ${fmtInt(z1all.length)} = ${fmtInt(z1grand * z1all.length)} / ${fmtInt(z1all.length)} = ${n1(z1grand)}; średnie odcinków: ${z1means.map(n1).join(' / ')}`,
    `suma kwadratów między odcinkami = ${fmtInt(z1per)} × (${z1means.map((m) => `${n1(Math.abs(m - z1grand))}²`).join(' + ')}) = ${fmtInt(z1per)} × ${n1(z1sqSum)} = ${n1(z1between)}`,
    `suma kwadratów całkowita = ${z1devs.map(n1).join(' + ')} = ${n1(z1total)}`,
    `eta kwadrat = ${n1(z1between)} / ${n1(z1total)} = ${fmtFixed(Z1_ETA, 3)}`,
  ],
  mistakes: [
    { value: z1sqSum / z1total, message: 'Pominięte mnożenie przez liczbę sesji w odcinku: każda sesja odcinka „niesie” jego średnią.' },
    { value: (z1total - z1between) / z1total, message: 'To część „wewnątrz odcinków” — rozrzut, którego odcinki nie tłumaczą. Eta kwadrat to część „między”.' },
  ],
  hints: [
    'Najpierw policz średnią ogólną i średnią każdego odcinka.',
    `Każda sesja odcinka „niesie” jego średnią, więc kwadrat różnicy (średnia odcinka − średnia ogólna) mnożymy przez ${fmtInt(z1per)}.`,
    `Między = ${fmtInt(z1per)} × ${n1(z1sqSum)} = ${n1(z1between)}; całkowita = ${n1(z1total)}; eta kwadrat = ${n1(z1between)} / ${n1(z1total)} = ${fmtFixed(Z1_ETA, 3)}.`,
  ],
  explanation: `Różnice między odcinkami tłumaczą ok. ${fmtPct(Z1_ETA)} rozrzutu. Przy tak małych grupach to jednak niewiele mówi bez tasowania: przypadek daje tu średnio (odcinki − 1) / (sesje − 1) = ${fmtNum(nullMeanEta(Z1.groups.length, z1all.length), 2)}.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const R_DIST = pearson(X_POS.map((x) => Math.abs(x - 50)), Y_MS);
const BOTS = 5;

const findError = findErrorTask({
  id: '8.F3-z2',
  context: `Notatka analityka o ${fmtInt(X_POS.length)} sesjach QA w Tunelu (pozycja × czas klatki).`,
  segments: [
    { text: `Po obejrzeniu wykresu policzyłem korelację czasu klatki z odległością od środka Tunelu: ${fmtFixed(R_DIST, 2)}, p < ${fmtFixed(P_FLOOR, 4)}.`, isError: true, why: 'Miara wymyślona po zobaczeniu garbu: wartość p nie uwzględnia, że kształt wybrano z tych samych danych (zob. 7.9). Poprawnie: podział ustalony z góry albo potwierdzenie na nowych sesjach.' },
    { text: 'Tasowałem czasy klatki między sesjami, Tunel zostawiałem w miejscu.', isError: false, why: 'Dobrze: tasowanie jednej kolumny niszczy związek, a zostawia obie kolumny takie same.' },
    { text: `Każdy z ${fmtInt(BOTS)} botów zrobił ${fmtInt(X_POS.length / BOTS)} sesji w różnych miejscach; tasowałem wszystkie ${fmtInt(X_POS.length)} sesji razem.`, isError: true, why: 'Sesje jednego bota nie są wymienialne z sesjami innych, jeśli boty różnią się sprzętem. Tasuj w obrębie bota albo licz po botach.' },
    { text: 'Obok wartości p podałem średnie odcinków w milisekundach.', isError: false, why: 'Dobrze: wielkość różnicy w jednostkach danych mówi, czy jest o co walczyć.' },
  ],
  correctReasoning: `Miarę (eta kwadrat po ${fmtInt(SEGMENTS)} równych odcinkach) ustalamy przed spojrzeniem w dane, tasujemy czasy klatki tylko między wymienialnymi sesjami (w obrębie bota albo na średnich botów) i podajemy średnie odcinków w ms.`,
  hints: [
    'Kiedy wybrano miarę: przed obejrzeniem wykresu czy po?',
    'Co jest tu jednostką niezależną — sesja czy bot?',
    'Poprawki: miara ustalona z góry (albo sprawdzenie na nowych sesjach) i tasowanie w obrębie bota albo na średnich botów.',
  ],
  explanation: 'Dwa błędy: miara dobrana po obejrzeniu danych (ogród rozwidlających się ścieżek) i tasowanie sesji, które nie są wymienialne (sesje jednego bota).',
});

// ───────────────────────────── stałe 3: sesje jednego gracza ─────────────────────────────

const rates = (env: Env): { sessions: number[]; players: number[] } => playerRatesFor(env.seed, () => env.rng(STREAM_PLAYERS));
const prevM = M_VALUES[M_VALUES.indexOf(PLAYER_ANSWER) - 1];

const breakAssumption = breakAssumptionTask({
  id: '8.F3-z3',
  title: 'Sesje jednego gracza udają dane',
  prompt: `Świat bez związku: ${fmtInt(PLAYERS)} graczy, każdy ma m sesji. Gracz-zwiedzacz odwiedza dużo stref, gracz ze słabym sprzętem ma wolną klatkę — ale te cechy nie są ze sobą powiązane. Test liczy korelację liczby odwiedzonych stref z czasem klatki i tasuje sesje. **Znajdź najmniejsze m, przy którym tasowanie sesji daje fałszywy alarm (p < ${fmtNum(ALPHA)}) w ponad ${fmtPct(PLAYER_THRESHOLD)} światów.**`,
  intro: `Każde ustawienie to ${fmtInt(PLAYER_WORLDS)} światów na tych samych liczbach losowych. Alarm liczymy wzorem t: przy tylu sesjach daje prawie to samo co tasowanie, a nie wymaga tasowania w każdym ze światów.`,
  param: { id: 'm', label: 'sesje na gracza (m)', values: M_VALUES, format: (v) => fmtInt(v) },
  rates: (env) => rates(env).sessions,
  threshold: PLAYER_THRESHOLD,
  pick: 'smallest',
  expected: PLAYER_ANSWER,
  worlds: PLAYER_WORLDS,
  rateName: 'fałszywe alarmy (tasowanie sesji)',
  readouts: (value, env) => {
    const v = rates(env).players[M_VALUES.indexOf(value)];
    return [{ label: 'fałszywe alarmy (tasowanie graczy — średnie gracza)', text: fmtPct(v, 1), value: v }];
  },
  hints: [
    `Przy m = 1 każdy gracz ma jedną sesję, więc alarmów jest ok. ${fmtPct(ALPHA)} — tyle, ile wynosi próg.`,
    `Sesje gracza są do siebie podobne w obu kolumnach naraz, więc ${fmtInt(PLAYERS)} graczy udaje ${fmtInt(PLAYERS)} × m niezależnych punktów.`,
    `Odpowiedź leży między ${fmtInt(prevM)} a ${fmtInt(PLAYER_ANSWER)}: sprawdź oba ustawienia.`,
  ],
  explanation: `Tasowanie zakłada, że wiersze są wymienialne. Sesje jednego gracza dzielą jego cechy w obu kolumnach, więc przypadkowy układ ${fmtInt(PLAYERS)} graczy wygląda jak związek na ${fmtInt(PLAYERS)} × m sesjach. Tasowanie graczy (jedna średnia na gracza) trzyma ok. ${fmtPct(ALPHA)} przy każdym m.`,
});

// ───────────────────────────── predykcja: inne przebranie kroku 4 ─────────────────────────────

export const Z4 = { k: 8, n: 40 } as const;
export const Z4_TRUTH = nullMeanEta(Z4.k, Z4.n);

const predict: PredictTask = {
  kind: 'predykcja',
  id: '8.F3-z4',
  title: `${fmtInt(Z4.k)} odcinków, ${fmtInt(Z4.n)} sesji`,
  prompt: `Tunel podzielono na ${fmtInt(Z4.k)} odcinków, zebrano ${fmtInt(Z4.n)} sesji, a pozycja naprawdę nie ma żadnego związku z czasem klatki. **Ile średnio wyniesie eta kwadrat z tasowań?** Wpisz liczbę od 0 do 1.`,
  input: { type: 'number', min: 0, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Średnie z małych grup zawsze trochę się różnią.',
    'Wzór z kroku „Co daje sam przypadek?”: (odcinki − 1) / (sesje − 1).',
    `(${fmtInt(Z4.k)} − 1) / (${fmtInt(Z4.n)} − 1) = ${fmtInt(Z4.k - 1)} / ${fmtInt(Z4.n - 1)} = ${fmtFixed(Z4_TRUTH, 3)}.`,
  ],
  explanation: 'Bez związku eta kwadrat skacze wokół (odcinki − 1) / (sesje − 1): więcej odcinków podnosi tę liczbę, więcej sesji ją obniża.',
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const truthText = fmtFixed(Z4_TRUTH, 2);
    if (Math.abs(a) <= 0.03) return { truthText, verdict: 'daleko', comment: 'Zero to typowa pomyłka: średnie z kilku sesji zawsze trochę się różnią, a eta kwadrat liczy ich kwadraty.' };
    const d = Math.abs(a - Z4_TRUTH);
    if (d <= 0.03) return { truthText, verdict: 'trafione', comment: `Tak: ${fmtInt(Z4.k - 1)} / ${fmtInt(Z4.n - 1)}.` };
    return { truthText, verdict: d <= 0.06 ? 'blisko' : 'daleko', comment: 'Średnio eta kwadrat bez związku = (odcinki − 1) / (sesje − 1).' };
  },
  samples: { correct: 0.18, wrong: 0 },
};

// ───────────────────────────── dobierz miarę ─────────────────────────────

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.F3-z5',
  title: 'Dobierz miarę do pytania',
  prompt: 'Do każdego pytania dobierz miarę związku, którą trzeba ustalić przed spojrzeniem w dane.',
  options: [
    { id: 'pearson', label: 'korelacja Pearsona' },
    { id: 'rangi', label: 'Spearman / Kendall (rangi)' },
    { id: 'eta', label: 'eta kwadrat po odcinkach ustalonych z góry (tasowanie)' },
    { id: 'mediany', label: 'różnica median z tasowaniem' },
  ],
  scenarios: [
    { id: 'a', text: 'Czy czas klatki rośnie z liczbą obiektów w kadrze (mniej więcej po prostej)?', correct: 'pearson', why: 'Pytanie o prostą — to dokładnie to, co mierzy korelacja Pearsona (zob. 8.F1).' },
    { id: 'b', text: 'Czy czas ładowania rośnie z rozmiarem strefy, ale z długim ogonem pojedynczych bardzo długich ładowań?', correct: 'rangi', why: 'Liczy się tylko kolejność („większe idzie z większym”), a rangi nie dają się pociągnąć jednemu ekstremalnemu ładowaniu (zob. 8.F2).' },
    { id: 'c', text: 'Czy czas klatki zależy od odcinka Tunelu, a kształtu zależności nie znamy?', correct: 'eta', why: 'Kształt nieznany, więc miara nie może zakładać prostej ani kierunku: eta kwadrat po odcinkach ustalonych z góry, p z tasowania.' },
    { id: 'd', text: 'Czy mediana długości sesji różni się między dwiema strefami startu?', correct: 'mediany', why: 'Pytanie wprost o medianę dwóch grup — liczymy różnicę median i tasujemy etykiety stref (zob. 8.B1).' },
  ],
  hints: [
    'Najpierw zapytaj: o jaki kształt zależności pytamy?',
    'Czy wystarcza sama kolejność wartości, czy potrzebne są odległości?',
    'Prosta → Pearson; sama kolejność → rangi; kształt nieznany → eta kwadrat po odcinkach; mediany dwóch grup → różnica median.',
  ],
  explanation: 'Maszyna tasowania jest jedna; miarę dobieramy do pytania i ustalamy ją, zanim zobaczymy dane.',
  samples: { correct: { a: 'pearson', b: 'rangi', c: 'eta', d: 'mediany' }, wrong: { a: 'eta', b: 'pearson', c: 'pearson', d: 'rangi' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predict, method];
export const TASK_ORDER = ['8.F3-z1', '8.F3-z2', '8.F3-z3', '8.F3-z4', '8.F3-z5'];
