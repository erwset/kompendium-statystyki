/**
 * Lekcja 8.A7 — zadania: trzy stałe (fabryki szablonu karty) + zadanie wyboru o dłuższym czasie obserwacji.
 * Liczby z danych zadań liczone tutaj z tych samych funkcji (żadnych wyników na sztywno).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, Task } from '../../engine/types';
import { poissonRateTest } from '../../stats/htest';
import {
  ALPHA, BREAK_EXPECTED, BREAK_THRESHOLD, BREAK_WORLDS, CV_VALUES, HOURS_EACH, LONG_HOURS, NORM, PLAYERS, STREAM_BREAK,
  alarmChance, bellP, bellZ, cvRates, dispersionFormula, pValueOf, rateInterval, ERRORS, EXPECTED,
} from './model';
import { P3 } from './scene';

const errs = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
const normText = `${fmtNum(NORM, 1)} na godzinę`;
const inHours = (h: number): string => fmtCountCase(h, 'godzinie', 'godzinach');

// ───────────────────────────── stałe 1: miara z dzwonu ręcznie ─────────────────────────────

const Z1_K = 15;
const Z1_H = 30;
const Z1_MU = NORM * Z1_H;
const Z1_Z = bellZ(Z1_K, Z1_MU);
const Z1_EXACT = poissonRateTest(Z1_K, Z1_H, NORM, 'two-sided');
const Z1_ONE = pValueOf(Z1_K, Z1_MU, 'greater');
const Z1_SD = Math.sqrt(Z1_MU);

const byHand = byHandTask({
  id: '8.A7-z1',
  title: 'Policz miarę z dzwonu ręcznie',
  prompt: `Test obciążeniowy: ${errs(Z1_K)} w ${inHours(Z1_H)} gry, norma ${normText}. Ile wynosi miara z przybliżenia dzwonem, czyli (liczba błędów − oczekiwane) / pierwiastek z oczekiwanych? Podaj z dwoma miejscami po przecinku.`,
  result: Z1_EXACT,
  answer: Z1_Z,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `oczekiwane = tempo normy × czas obserwacji = ${fmtNum(NORM, 1)} × ${fmtInt(Z1_H)} = ${fmtNum(Z1_MU, 0)}`,
    `rozrzut Poissona = pierwiastek z oczekiwanych = √${fmtNum(Z1_MU, 0)} = ${fmtNum(Z1_SD, 0)}`,
    `miara = (${fmtInt(Z1_K)} − ${fmtNum(Z1_MU, 0)}) / ${fmtNum(Z1_SD, 0)} = ${fmtNum(Z1_K - Z1_MU, 0)} / ${fmtNum(Z1_SD, 0)} = ${fmtFixed(Z1_Z, 2)}`,
  ],
  mistakes: [
    { value: (Z1_K - Z1_MU) / Z1_MU, tolerance: 0.01, message: 'To różnica podzielona przez oczekiwane. Rozrzut Poissona to pierwiastek z oczekiwanych, a nie one same.' },
    { value: Z1_K - Z1_MU, tolerance: 0.05, message: 'To sama różnica między liczbą błędów a oczekiwaną. Trzeba ją jeszcze podzielić przez rozrzut.' },
    { value: (Z1_K - Z1_MU) / Math.sqrt(Z1_K), tolerance: 0.01, message: 'Pierwiastek wzięty z liczby błędów z danych. Rozrzut w świecie bez efektu wynika z oczekiwanych, a nie z wyniku.' },
  ],
  hints: [
    'Najpierw policz, ile błędów spodziewamy się przy normie w tym czasie obserwacji.',
    'Rozrzut liczby błędów w rozkładzie Poissona to pierwiastek z oczekiwanych.',
    `oczekiwane = ${fmtNum(NORM, 1)} × ${fmtInt(Z1_H)} = ${fmtNum(Z1_MU, 0)}; miara = (${fmtInt(Z1_K)} − ${fmtNum(Z1_MU, 0)}) / √${fmtNum(Z1_MU, 0)} = ${fmtNum(Z1_K - Z1_MU, 0)} / ${fmtNum(Z1_SD, 0)} = ${fmtFixed(Z1_Z, 2)}`,
  ],
  explanation: `Dokładny test, ze słupków: wartość p jednostronna ${fmtFixed(Z1_ONE, 3)}, dwustronna ${fmtFixed(Z1_EXACT.pValue, 3)}. Dzwon przy ${fmtNum(Z1_MU, 0)} oczekiwanych błędach zaniża wartość p: miara ${fmtFixed(Z1_Z, 2)} dałaby dwustronnie ${fmtFixed(bellP(Z1_K, Z1_MU, 'two'), 3)}, czyli poniżej ${fmtFixed(ALPHA, 2)}, a test dokładny daje ${fmtFixed(Z1_EXACT.pValue, 3)}, czyli powyżej. Ten sam wynik, inny werdykt: przy tak małych liczbach zdarzeń liczymy dokładnie.`,
});

// ───────────────────────────── stałe 3: gracze o różnym tempie ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.A7-z3',
  title: 'Złam założenie: gracze o różnym tempie',
  prompt: `Świat bez zmiany: średnie tempo błędów nadal ${normText}, ale każdy gracz ma własne tempo. Test obejmuje ${fmtInt(PLAYERS)} graczy po ${fmtCount(HOURS_EACH, 'godzinę', 'godziny', 'godzin')} gry. Suwak „zróżnicowanie graczy” mówi, jak bardzo tempa się różnią (0 — wszyscy tacy sami). Znajdź **najmniejsze** zróżnicowanie, przy którym test tempa Poissona alarmuje w ponad ${fmtPct(BREAK_THRESHOLD)} światów.`,
  intro: `Każde ustawienie to ${fmtInt(BREAK_WORLDS)} wylosowanych światów bez zmiany tempa; słupek pokazuje, w jakim odsetku z nich test zaalarmował.`,
  param: { id: 'cv', label: 'zróżnicowanie graczy', values: CV_VALUES, format: (v) => fmtNum(v, 2) },
  rates: (env: Env) => cvRates(env.rng(STREAM_BREAK)),
  threshold: BREAK_THRESHOLD,
  pick: 'smallest',
  expected: BREAK_EXPECTED,
  worlds: BREAK_WORLDS,
  rateName: 'fałszywe alarmy testu tempa Poissona',
  readouts: (value) => [{ label: 'wskaźnik rozproszenia w populacji graczy (rachunek)', text: fmtFixed(dispersionFormula(NORM * HOURS_EACH, value), 2), value: dispersionFormula(NORM * HOURS_EACH, value) }],
  hints: [
    'Przy zróżnicowaniu 0 wszyscy gracze mają to samo tempo, więc założenie testu stoi.',
    'Większe zróżnicowanie to błędy skupione u kilku graczy; odsetek alarmów rośnie razem z nim.',
    `Rachunek dokładny: przy ${fmtNum(CV_VALUES[2], 2)} alarmów jest ${fmtPct(alarmChance(EXPECTED, EXPECTED, 'two', PLAYERS, CV_VALUES[2]), 1)}, przy ${fmtNum(CV_VALUES[3], 2)} już ${fmtPct(alarmChance(EXPECTED, EXPECTED, 'two', PLAYERS, CV_VALUES[3]), 1)}; to pierwsze ustawienie powyżej ${fmtPct(BREAK_THRESHOLD)}.`,
  ],
  explanation: `Dokładny rachunek (bez losowania): ${CV_VALUES.map((cv) => `zróżnicowanie ${fmtNum(cv, 2)} — ${fmtPct(alarmChance(EXPECTED, EXPECTED, 'two', PLAYERS, cv), 1)}`).join('; ')}. Gdy tempa graczy się różnią, błędy skupiają się u kilku z nich, liczba błędów jest bardziej rozrzucona, niż zakłada rozkład Poissona, a skrajne wyniki zdarzają się częściej. Test obiecuje ${fmtPct(ALPHA)} fałszywych alarmów, a dotrzymuje tego tylko wtedy, gdy założenie o jednakowym tempie stoi. Wskaźnik rozproszenia liczby błędów na gracza wyraźnie powyżej 1 to sygnał ostrzegawczy.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_K = 18;
const E_H = 30;
const E_PLAYERS = 6;
const E_MU = NORM * E_H;
const E_CI = rateInterval(E_K, E_H);
const E_P = pValueOf(E_K, E_MU, 'two');

const findError = findErrorTask({
  id: '8.A7-z2',
  context: 'Notatka analityka po teście nowego buildu.',
  segments: [
    { text: `Nowy build: ${errs(E_K)} w ${fmtInt(E_H)} h gry, norma ${normText}.`, isError: false, why: 'Dobrze: liczba błędów, czas obserwacji i norma podane wprost.' },
    { text: `Oczekiwane = ${fmtNum(NORM, 1)} × ${fmtInt(E_K)} = ${fmtNum(NORM * E_K, 1)}.`, isError: true, why: `Błąd: tempo normy mnożymy przez czas obserwacji, a nie przez liczbę błędów. Oczekiwane = ${fmtNum(NORM, 1)} × ${fmtInt(E_H)} = ${fmtNum(E_MU, 0)}.` },
    { text: `Wszystkie ${fmtInt(E_K)} błędów zgłosił jeden z ${fmtInt(E_PLAYERS)} graczy, ale test Poissona to uwzględnia.`, isError: true, why: 'Błąd: test zakłada, że błędy są niezależne i mają to samo tempo u wszystkich graczy. Skupienie błędów u jednego gracza to nadmierna zmienność, której test nie widzi; trzeba patrzeć na graczy (zob. 6.13).' },
    { text: `Przedział dokładny dla tempa (${P3(E_CI.lower)} … ${P3(E_CI.upper)} na godzinę) nie obejmuje ${fmtNum(NORM, 1)}, co zgadza się z p < ${fmtFixed(ALPHA, 2)}.`, isError: false, why: `Dobrze jako zgodność: przedział nie obejmuje normy, a wartość p dwustronna wynosi ${fmtP(E_P)}, poniżej ${fmtFixed(ALPHA, 2)}. Oba wyniki stoją jednak na tym samym założeniu, które łamie zdanie o jednym graczu.` },
  ],
  correctReasoning: `Oczekiwane to tempo normy razy czas obserwacji: ${fmtNum(NORM, 1)} × ${fmtInt(E_H)} = ${fmtNum(E_MU, 0)}. Błędy zgłoszone przez jednego gracza łamią założenie o jednakowym tempie, więc wynik testu Poissona jest wtedy zbyt optymistyczny; trzeba najpierw sprawdzić rozkład błędów między graczami.`,
  hints: [
    'Co mnożymy przez tempo normy, żeby dostać liczbę oczekiwaną?',
    'Czy test Poissona widzi, że wszystkie błędy zgłosił jeden gracz?',
    `Poprawki: oczekiwane = ${fmtNum(NORM, 1)} × ${fmtInt(E_H)} = ${fmtNum(E_MU, 0)}; błędy od jednego gracza trzeba sprawdzić osobno (wskaźnik rozproszenia, bootstrap po graczach).`,
  ],
  explanation: 'Dwa typowe błędy: pomylenie czasu obserwacji z liczbą błędów w rachunku oczekiwanych i wiara, że test Poissona poradzi sobie z błędami skupionymi u jednego gracza.',
});

// ───────────────────────────── wybór: te same błędy w dłuższym czasie ─────────────────────────────

const L_MU = NORM * LONG_HOURS;
const L_P = pValueOf(ERRORS, L_MU, 'two');
const L_RATE = ERRORS / LONG_HOURS;

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.A7-z4',
  title: 'Te same błędy w dłuższym czasie',
  prompt: `Te same ${errs(ERRORS)}, ale w ${inHours(LONG_HOURS)} gry (norma nadal ${normText}). Co z testem tempa Poissona?`,
  options: [
    { id: 'brak', text: `oczekiwane ${fmtNum(L_MU, 0)}, wynik poniżej oczekiwanych, wartość p dwustronna ${fmtP(L_P)}: żadnego wzrostu`, correct: true, why: `Tak: oczekiwane = ${fmtNum(NORM, 1)} × ${fmtInt(LONG_HOURS)} = ${fmtNum(L_MU, 0)}, a błędów jest ${fmtInt(ERRORS)}, czyli mniej, niż się spodziewano. Tempo wynosi ${fmtNum(L_RATE, 2)} na godzinę, poniżej normy.` },
    { id: 'bez-zmian', text: 'bez zmian, bo liczba błędów jest ta sama', correct: false, why: 'Kusi, bo liczba błędów się nie zmieniła. Ale norma dotyczy tempa, nie liczby: przy dłuższym czasie obserwacji rośnie oczekiwana liczba błędów, więc ta sama liczba znaczy co innego.' },
    { id: 'pewniej', text: 'wzrost jeszcze pewniejszy, bo jest więcej danych', correct: false, why: `Kusi, bo więcej godzin to więcej danych. Ale dodatkowe godziny nie dodały ani jednego błędu, więc tempo spadło do ${fmtNum(L_RATE, 2)} na godzinę, poniżej normy.` },
    { id: 'norma', text: 'nie da się policzyć bez nowej normy', correct: false, why: `Kusi, bo czas jest inny. Ale norma jest tempem (${normText}) i się nie zmienia; zmienia się tylko oczekiwana liczba błędów: tempo normy × nowy czas.` },
  ],
  hints: [
    'Co zmienia się w oczekiwanej liczbie błędów, gdy czas obserwacji jest dłuższy?',
    'Norma to tempo na godzinę; oczekiwane = tempo normy × czas obserwacji.',
    `oczekiwane = ${fmtNum(NORM, 1)} × ${fmtInt(LONG_HOURS)} = ${fmtNum(L_MU, 0)}; błędów jest ${fmtInt(ERRORS)}, czyli poniżej oczekiwanych; wartość p dwustronna = ${fmtP(L_P)}.`,
  ],
  explanation: 'Czas obserwacji jest w rachunku po to, żeby liczbę błędów porównywać z liczbą oczekiwaną przy normie w tym samym czasie. Ta sama liczba błędów w dłuższym czasie to niższe tempo. Porównanie dwóch buildów o różnym czasie obserwacji to osobny test (zob. 8.B13).',
  samples: { correct: ['brak'], wrong: ['bez-zmian'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.A7-z1', '8.A7-z2', '8.A7-z3', '8.A7-z4'];
