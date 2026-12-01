/**
 * Lekcja 8.A3 — zadania: trzy stałe (fabryki szablonu karty) + zadanie wyboru.
 * Liczby z danych zadań liczone tutaj z tych samych stałych i funkcji (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, Task } from '../../engine/types';
import { binomialTest } from '../../stats/htest';
import {
  ALPHA, CLUSTER_EXPECTED, CLUSTER_PER_PLAYER, CLUSTER_THRESHOLD, CLUSTER_WORLDS, REFERENCE_S, SIGN_CHOICES, STREAM_CLUSTER, TAILS, TIMES,
  arrangements, clusterRates, countSigns, signP,
} from './model';

const refS = fmtFixed(REFERENCE_S, 1);

// ───────────────────────────── stałe 1: policz wartość p ręcznie ─────────────────────────────

const Z1_N = 8;
const Z1_PLUS = 7;
const Z1_MINUS = Z1_N - Z1_PLUS;
const z1 = binomialTest(Z1_PLUS, Z1_N, 0.5);
const z1Total = 2 ** Z1_N;
const z1Bar = arrangements(Z1_PLUS, Z1_N);
const z1Next = arrangements(Z1_PLUS + 1, Z1_N);
const z1Tail = z1Bar + z1Next;
const z1One = z1Tail / z1Total;

const byHand = byHandTask({
  id: '8.A3-z1',
  title: 'Policz wartość p ręcznie',
  prompt: `${fmtCount(Z1_N, 'sesja', 'sesje', 'sesji')} testowych: ${fmtInt(Z1_PLUS)} ładowało się dłużej niż norma, ${fmtInt(Z1_MINUS)} krócej. Ile wynosi wartość p dwustronna testu znaków?`,
  result: z1,
  answer: z1.pValue,
  digits: 4,
  tolerance: 0.002,
  solution: [
    `Wszystkich układów plusów i minusów jest ${fmtInt(SIGN_CHOICES)} do potęgi ${fmtInt(Z1_N)} = ${fmtInt(z1Total)}.`,
    `Układów z ${fmtInt(Z1_PLUS)} plusami jest ${fmtInt(z1Bar)} (wybieramy, która sesja dostaje minus), z ${fmtInt(Z1_PLUS + 1)} plusami ${fmtInt(z1Next)}.`,
    `Szansa po jednej stronie = (${fmtInt(z1Bar)} + ${fmtInt(z1Next)}) / ${fmtInt(z1Total)} = ${fmtInt(z1Tail)} / ${fmtInt(z1Total)} = ${fmtFixed(z1One, 4)}.`,
    `p = ${fmtInt(TAILS)} × ${fmtInt(z1Tail)} / ${fmtInt(z1Total)} = ${fmtFixed(z1.pValue, 4)}.`,
  ],
  mistakes: [
    { value: z1One, tolerance: 0.001, message: 'To jeden ogon. Test dwustronny dokłada lustrzany ogon po stronie „poniżej”.' },
    { value: z1Bar / z1Total, tolerance: 0.001, message: 'Liczysz tylko słupek z dokładnie takim wynikiem. W ogonie leżą też układy z jeszcze większą liczbą plusów, a drugi ogon trzeba dołożyć.' },
    { value: (2 * z1Bar) / z1Total, tolerance: 0.001, message: 'Dołożono lustrzany ogon, ale w każdym ogonie policzono tylko jeden słupek. W ogonie leżą też układy z jeszcze większą liczbą plusów.' },
  ],
  hints: [
    `Ile jest wszystkich układów plusów i minusów dla ${fmtInt(Z1_N)} sesji? Każda sesja ma dwie możliwości.`,
    `Układów z ${fmtInt(Z1_PLUS)} plusami jest ${fmtInt(z1Bar)}, z ${fmtInt(Z1_PLUS + 1)} plusami ${fmtInt(z1Next)}. Pamiętaj o drugim ogonie.`,
    `p = ${fmtInt(TAILS)} × (${fmtInt(z1Bar)} + ${fmtInt(z1Next)}) / ${fmtInt(z1Total)} = ${fmtInt(TAILS)} × ${fmtInt(z1Tail)} / ${fmtInt(z1Total)} = ${fmtFixed(z1.pValue, 4)}`,
  ],
  explanation: `Dwa ogony po ${fmtFixed(z1One, 4)} dają ${fmtFixed(z1.pValue, 4)}. Przy ${fmtInt(Z1_N)} sesjach nawet ${fmtInt(Z1_PLUS)} plusów nie wystarcza, żeby zejść poniżej ${fmtFixed(ALPHA, 2)}: mała liczba sesji to mało dowodów.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_ABOVE = 14;
const E_BELOW = 4;
const E_TIES = 2;
const E_N = E_ABOVE + E_BELOW + E_TIES;
const E_P = signP(E_ABOVE, E_ABOVE + E_BELOW);
const E_CLAIM = 0.3;

const findError = findErrorTask({
  id: '8.A3-z2',
  context: 'Notatka analityka po teście mediany czasu ładowania względem normy.',
  segments: [
    { text: `Z ${fmtInt(E_N)} sesji ${fmtInt(E_ABOVE)} powyżej normy mediany, ${fmtInt(E_BELOW)} poniżej, ${fmtInt(E_TIES)} dokładnie równe.`, isError: false, why: `Dobrze: ${fmtInt(E_ABOVE)} + ${fmtInt(E_BELOW)} + ${fmtInt(E_TIES)} = ${fmtInt(E_N)}, a sesje równe normie są nazwane osobno.` },
    { text: `Liczymy ${fmtInt(E_ABOVE)} plusów na ${fmtInt(E_N)} sesji.`, isError: true, why: `Sesje równe normie usuwamy: to ${fmtInt(E_ABOVE)} plusów na ${fmtInt(E_ABOVE + E_BELOW)} sesji, nie na ${fmtInt(E_N)}.` },
    { text: 'Test znaków nie zakłada dzwonu, więc nadaje się do czasów ładowania.', isError: false, why: 'Dobrze: test znaków nie zakłada żadnego kształtu rozkładu. Zakłada za to niezależne sesje i wartości ciągłe.' },
    { text: `p = ${fmtFixed(E_P, 2)}, więc mediana wzrosła o ${fmtPct(E_CLAIM)}.`, isError: true, why: 'Wartość p nie jest wielkością efektu: mówi, jak rzadki byłby taki wynik bez zmiany, a nie o ile wzrosła mediana. Wielkość efektu to mediana z próby i jej przedział.' },
  ],
  correctReasoning: `Remisy usuwamy, więc to ${fmtInt(E_ABOVE)} plusów na ${fmtInt(E_ABOVE + E_BELOW)} sesji. Wartość p mówi o rzadkości wyniku, a o rozmiarze zmiany mówią mediana z próby i jej przedział.`,
  hints: [
    'Co robimy z sesjami równymi normie?',
    'Co mówi wartość p, a co mediana z próby i jej przedział?',
    `Poprawnie: ${fmtInt(E_ABOVE)} plusów na ${fmtInt(E_ABOVE + E_BELOW)} sesji (remisy usunięte), a wielkość efektu to mediana z próby i jej przedział, nie p.`,
  ],
  explanation: 'Dwa typowe skróty: wliczanie remisów do liczby sesji i czytanie wartości p jako rozmiaru zmiany.',
});

// ───────────────────────────── stałe 3: sesje tych samych graczy ─────────────────────────────

const N_SESSIONS = TIMES.length;
const playersOf = (k: number): string => fmtCount(N_SESSIONS / k, 'gracz', 'graczy', 'graczy');

const breakAssumption = breakAssumptionTask({
  id: '8.A3-z3',
  title: 'Złam założenie: sesje jednego gracza',
  prompt: `${fmtCount(N_SESSIONS, 'sesja', 'sesje', 'sesji')} testowych, prawdziwa mediana dokładnie ${refS} s (efektu nie ma), ale sesje pochodzą od graczy, z których każdy ma własne tempo ładowania. Suwak „sesji na gracza” mówi, ile sesji zagrał jeden gracz. Znajdź **najmniejszą** liczbę sesji na gracza, przy której test znaków alarmuje w ponad ${fmtPct(CLUSTER_THRESHOLD)} światów bez efektu.`,
  param: { id: 'k', label: 'sesji na gracza', values: CLUSTER_PER_PLAYER, format: (v) => fmtInt(v) },
  rates: (env: Env) => clusterRates(env.rng(STREAM_CLUSTER)),
  threshold: CLUSTER_THRESHOLD,
  pick: 'smallest',
  expected: CLUSTER_EXPECTED,
  worlds: CLUSTER_WORLDS,
  rateName: 'fałszywe alarmy testu znaków',
  readouts: (value) => [{ label: 'liczba graczy', text: playersOf(value), value: N_SESSIONS / value }],
  hints: [
    'Przy jednej sesji na gracza znaki są niezależne i odsetek alarmów jest tak mały, jak obiecuje test.',
    'Sesje jednego gracza mają zwykle ten sam znak, więc liczą się jak mniej niezależnych obserwacji.',
    `Odsetek przekracza ${fmtPct(CLUSTER_THRESHOLD)} między ${fmtInt(CLUSTER_PER_PLAYER[2])} a ${fmtInt(CLUSTER_PER_PLAYER[3])} sesjami na gracza.`,
  ],
  explanation: `Sesje jednego gracza mają wspólny poziom, więc zwykle trafiają po tej samej stronie normy i liczą się jak jedna obserwacja, nie jak kilka. ${fmtInt(N_SESSIONS)} sesji od kilku graczy to nie ${fmtInt(N_SESSIONS)} niezależnych losowań „plus albo minus” po pół na pół: plusy skupiają się w grupach, więc skrajne wyniki zdarzają się częściej niż w rozkładzie dwumianowym i alarmów jest za dużo. Test znaków zakłada niezależne sesje; przy wielu sesjach od jednego gracza najpierw zbierz dane do jednej wartości na gracza.`,
});

// ───────────────────────────── wybór: sesja trwająca dziesięć razy dłużej ─────────────────────────────

const LONGEST = Math.max(...TIMES);
const FACTOR = 10;
const C = countSigns(TIMES, REFERENCE_S);

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.A3-z4',
  title: 'Najdłuższa sesja jeszcze dłuższa',
  prompt: `Najdłuższa sesja trwała ${fmtFixed(LONGEST, 1)} s. Gdyby trwała ${fmtNum(LONGEST * FACTOR, 0)} s, jak zmieniłaby się wartość p testu znaków (przy pozostałych sesjach bez zmian)?`,
  options: [
    { id: 'wcale', text: 'wcale: liczy się tylko to, że sesja jest powyżej normy', correct: true, why: `Tak: sesja dostaje „+” i tyle. ${fmtFixed(LONGEST, 1)} s i ${fmtNum(LONGEST * FACTOR, 0)} s to ten sam plus, więc plusów nadal jest ${fmtInt(C.plus)} z ${fmtInt(C.plus + C.minus)} i p zostaje ${fmtP(signP(C.plus, C.plus + C.minus))}.` },
    { id: 'spadlaby', text: 'spadłaby, bo odchylenie od normy jest większe', correct: false, why: 'Kusi, bo większe odchylenie mocniej świadczy przeciw normie. Ale test znaków używa samych znaków, a znak nie ma wielkości.' },
    { id: 'wzroslaby', text: 'wzrosłaby, bo rozrzut danych jest większy', correct: false, why: 'Kusi, bo długa sesja bardzo zwiększa rozrzut, a rozrzut zwykle osłabia wnioski. Ale test znaków rozrzutu nie liczy.' },
    { id: 'zepsulby', text: 'test przestałby działać przez wartość odstającą', correct: false, why: 'Kusi, bo wartości odstające psują średnie. Ale sesja nadal jest po prostu po jednej stronie normy.' },
  ],
  hints: [
    `Jaki znak dostaje sesja o czasie ${fmtFixed(LONGEST, 1)} s, a jaki o czasie ${fmtNum(LONGEST * FACTOR, 0)} s?`,
    'Co w teście znaków zależy od długości sesji, a co tylko od strony normy?',
    `Plusów nadal ${fmtInt(C.plus)} z ${fmtInt(C.plus + C.minus)}, więc p zostaje ${fmtP(signP(C.plus, C.plus + C.minus))}.`,
  ],
  explanation: 'Test znaków zamienia każdą sesję na znak, więc nie zależy od wielkości odchyleń ani od wartości skrajnych. To jego siła (odporność) i słabość: nie widzi też, o ile dłużej ładowały się pozostałe sesje.',
  samples: { correct: ['wcale'], wrong: ['spadlaby'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.A3-z1', '8.A3-z2', '8.A3-z3', '8.A3-z4'];
