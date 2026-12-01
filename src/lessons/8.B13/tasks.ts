/**
 * Lekcja 8.B13 — zadania: trzy stałe (fabryki szablonu karty) + zadanie „dobierz metodę”.
 * Liczby z danych zadań liczone tutaj z tych samych funkcji (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, Task } from '../../engine/types';
import { poissonRatioTest } from '../../stats/htest';
import {
  ALPHA, BREAK_EXPECTED, BREAK_THRESHOLD, BREAK_WORLDS, BUILD_AFTER, CV_VALUES, HOURS_AFTER, HOURS_BEFORE, HOURS_EACH_AFTER, HOURS_EACH_BEFORE, K_AFTER,
  K_BEFORE, NORM, PLAYERS_AFTER, PLAYERS_BEFORE, STREAM_BREAK, cvRates, dispersionFormula, falseAlarm, ratioTest, lessonData, shareOf,
} from './model';
import { errs } from './scene';

const hrs = (n: number): string => fmtCount(n, 'godzina', 'godziny', 'godzin');
const inHrs = (n: number): string => fmtCount(n, 'godzinie', 'godzinach', 'godzinach');
const normText = `${fmtNum(NORM, 1)} na godzinę`;

// ───────────────────────────── stałe 1: oczekiwane „po” ręcznie ─────────────────────────────

const Z1 = { k1: 4, h1: 20, k2: 6, h2: 5 };
const Z1_TOTAL = Z1.k1 + Z1.k2;
const Z1_SHARE = shareOf(Z1.h1, Z1.h2);
const Z1_EXPECTED = Z1_TOTAL * Z1_SHARE;
const Z1_RESULT = poissonRatioTest(Z1.k1, Z1.h1, Z1.k2, Z1.h2);
const Z1_RATIO = Z1.k2 / Z1.h2 / (Z1.k1 / Z1.h1);

const byHand = byHandTask({
  id: '8.B13-z1',
  title: 'Policz oczekiwane błędy „po” ręcznie',
  prompt: `Przed: ${errs(Z1.k1)} w ${inHrs(Z1.h1)} gry. Po: ${errs(Z1.k2)} w ${inHrs(Z1.h2)}. **Ile błędów spodziewalibyśmy się w okresie „po”, gdyby tempo się nie zmieniło** (przy łącznie ${fmtInt(Z1_TOTAL)} błędach)?`,
  result: Z1_RESULT,
  answer: Z1_EXPECTED,
  digits: 0,
  tolerance: 0.05,
  solution: [
    `udział czasu po = czas po / (czas przed + czas po) = ${fmtInt(Z1.h2)} / ${fmtInt(Z1.h1 + Z1.h2)} = ${fmtNum(Z1_SHARE, 1)}`,
    `oczekiwane błędy po = wszystkie błędy × udział czasu po = ${fmtInt(Z1_TOTAL)} × ${fmtNum(Z1_SHARE, 1)} = ${fmtNum(Z1_EXPECTED, 0)}`,
  ],
  mistakes: [
    { value: Z1_TOTAL / 2, message: 'To połowa błędów. Połowa należałaby się przy równych czasach obserwacji, a tu okresy trwają różnie.' },
    { value: (Z1.k1 / Z1.h1) * Z1.h2, message: 'To tempo przed razy czas po. Test warunkuje na łącznej liczbie błędów i dzieli ją według udziału czasu.' },
    { value: Z1.k2, message: 'To zaobserwowana liczba błędów po. Pytanie dotyczy tego, ile spodziewalibyśmy się, gdyby tempo się nie zmieniło.' },
    { value: Z1_TOTAL * (1 - Z1_SHARE), message: `Pomnożono przez udział czasu przed (${fmtNum(1 - Z1_SHARE, 2)}) zamiast udziału czasu po. Pytanie dotyczy okresu „po”.` },
  ],
  hints: [
    'Gdy tempo jest jedno, błędy dzielą się między okresy tak, jak dzieli się czas gry. Najpierw policz, jaką częścią całego czasu gry jest okres „po”.',
    `Okres „po” to ${fmtInt(Z1.h2)} z ${fmtInt(Z1.h1 + Z1.h2)} godzin gry.`,
    `udział czasu po = ${fmtInt(Z1.h2)} / ${fmtInt(Z1.h1 + Z1.h2)} = ${fmtNum(Z1_SHARE, 1)}; oczekiwane = ${fmtInt(Z1_TOTAL)} × ${fmtNum(Z1_SHARE, 1)} = ${fmtNum(Z1_EXPECTED, 0)}`,
  ],
  explanation: `Zaobserwowano ${fmtInt(Z1.k2)}, czyli ${krotnie(Z1.k2 / Z1_EXPECTED)} więcej niż oczekiwane. Iloraz temp = (${fmtInt(Z1.k2)} / ${fmtInt(Z1.h2)}) / (${fmtInt(Z1.k1)} / ${fmtInt(Z1.h1)}) = ${fmtNum(Z1.k2 / Z1.h2, 1)} / ${fmtNum(Z1.k1 / Z1.h1, 1)} = ${fmtNum(Z1_RATIO, 0)}, a wartość p dwustronna = ${fmtP(Z1_RESULT.pValue)}.`,
});

// ───────────────────────────── stałe 3: gracze o różnym tempie ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.B13-z3',
  title: 'Złam założenie: gracze o różnym tempie',
  prompt: `Świat bez zmiany: tempo błędów to ${normText} w obu buildach, ale każdy gracz ma własne tempo. Przed: ${fmtCount(PLAYERS_BEFORE, 'gracz', 'gracze', 'graczy')} po ${fmtCount(HOURS_EACH_BEFORE, 'godzinę', 'godziny', 'godzin')}, po: ${fmtCount(PLAYERS_AFTER, 'gracz', 'gracze', 'graczy')} po ${fmtCount(HOURS_EACH_AFTER, 'godzinę', 'godziny', 'godzin')}. Suwak „zmienność tempa między graczami” (odchylenie temp podzielone przez średnie) mówi, jak bardzo tempa się różnią; 0 — wszyscy tacy sami. Znajdź **najmniejszą** zmienność, przy której test ogłasza fałszywy alarm w ponad ${fmtPct(BREAK_THRESHOLD)} światów.`,
  intro: `Każde ustawienie to ${fmtInt(BREAK_WORLDS)} wylosowanych światów bez zmiany tempa; słupek pokazuje, w jakim odsetku z nich test zaalarmował.`,
  param: { id: 'cv', label: 'zmienność tempa między graczami', values: CV_VALUES, format: (v) => fmtNum(v, 2) },
  rates: (env: Env) => cvRates(env.rng(STREAM_BREAK)),
  threshold: BREAK_THRESHOLD,
  pick: 'smallest',
  expected: BREAK_EXPECTED,
  worlds: BREAK_WORLDS,
  rateName: 'fałszywe alarmy testu ilorazu temp',
  readouts: (value) => {
    const d = dispersionFormula(NORM * HOURS_EACH_BEFORE, value);
    return [{ label: 'wskaźnik rozproszenia błędów na gracza w okresie przed (rachunek)', text: fmtFixed(d, 2), value: d }];
  },
  hints: [
    'Przy zmienności 0 wszyscy gracze mają to samo tempo, więc założenie testu stoi.',
    'Większa zmienność to błędy skupione u kilku graczy; odsetek alarmów rośnie razem z nią.',
    `Rachunek dokładny: przy ${fmtNum(CV_VALUES[2], 2)} alarmów jest ${fmtPct(falseAlarm(CV_VALUES[2]), 1)}, przy ${fmtNum(CV_VALUES[3], 2)} już ${fmtPct(falseAlarm(CV_VALUES[3]), 1)}; to pierwsze ustawienie powyżej ${fmtPct(BREAK_THRESHOLD)}.`,
  ],
  explanation: `Dokładny rachunek (bez losowania): ${CV_VALUES.map((cv) => `zmienność ${fmtNum(cv, 2)} — ${fmtPct(falseAlarm(cv), 1)}`).join('; ')}. Gdy tempa graczy się różnią, błędy skupiają się u kilku z nich, liczby błędów są bardziej rozrzucone, niż zakłada rozkład dwumianowy z kroku 3, a skrajne podziały zdarzają się częściej. Test obiecuje ${fmtPct(ALPHA)} fałszywych alarmów i dotrzymuje tego tylko wtedy, gdy założenie o podobnych graczach stoi. Wskaźnik rozproszenia błędów na gracza wyraźnie powyżej 1 jest sygnałem ostrzegawczym; przy zmienności ${fmtNum(BREAK_EXPECTED, 1)} wynosi ok. ${fmtFixed(dispersionFormula(NORM * HOURS_EACH_BEFORE, BREAK_EXPECTED), 1)} w okresie przed.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const DAYS = { before: 4, after: 3 };
const E_RESULT = ratioTest(lessonData());
const E_RATIO = E_RESULT.estimate ?? NaN;

const findError = findErrorTask({
  id: '8.B13-z2',
  context: `Notatka analityka po wdrożeniu buildu ${BUILD_AFTER}.`,
  segments: [
    { text: `Błędy: ${fmtInt(K_BEFORE)} przed, ${fmtInt(K_AFTER)} po, spadek o ${fmtPct(1 - K_AFTER / K_BEFORE, 1)}.`, isError: true, why: `Błąd: okresy miały różny czas obserwacji (${hrs(HOURS_BEFORE)} i ${hrs(HOURS_AFTER)} gry). Porównuje się tempa, a tempo wzrosło ${krotnie(E_RATIO)}.` },
    { text: `Tempa: ${fmtFixed(K_BEFORE / HOURS_BEFORE, 2)} i ${fmtFixed(K_AFTER / HOURS_AFTER, 2)} na godzinę gry; test warunkowy daje p = ${fmtP(E_RESULT.pValue)}.`, isError: false, why: `Dobrze, przy założeniu niezależnych błędów o stałym tempie: ${fmtInt(K_BEFORE)} / ${fmtInt(HOURS_BEFORE)} = ${fmtFixed(K_BEFORE / HOURS_BEFORE, 2)}, ${fmtInt(K_AFTER)} / ${fmtInt(HOURS_AFTER)} = ${fmtFixed(K_AFTER / HOURS_AFTER, 2)}, a wartość p dwustronna wynosi ${fmtP(E_RESULT.pValue)}.` },
    { text: `Czas obserwacji liczę w dniach kalendarzowych: ${fmtCount(DAYS.before, 'dzień', 'dni', 'dni')} przed, ${fmtCount(DAYS.after, 'dzień', 'dni', 'dni')} po.`, isError: true, why: 'Błąd: liczy się czas, w którym błąd mógł wystąpić, czyli godziny gry. Dni kalendarzowe nie mówią, ilu graczy i jak długo grało.' },
    { text: 'Połowa błędów „po” pochodzi od jednego gracza, ale test to uwzględnia.', isError: true, why: 'Błąd: test zakłada podobnych graczy i niezależne błędy. Skupienie błędów u jednego gracza to nadmierna zmienność, której test nie widzi; trzeba sprawdzić rozkład błędów na gracza (zob. 6.13).' },
  ],
  correctReasoning: `Porównuje się tempa na godzinę gry, a nie liczby błędów: ${fmtInt(K_BEFORE)} / ${fmtInt(HOURS_BEFORE)} = ${fmtFixed(K_BEFORE / HOURS_BEFORE, 2)} i ${fmtInt(K_AFTER)} / ${fmtInt(HOURS_AFTER)} = ${fmtFixed(K_AFTER / HOURS_AFTER, 2)}. Czas obserwacji to godziny gry. Błędy skupione u jednego gracza łamią założenie testu, więc najpierw trzeba sprawdzić rozkład błędów na gracza.`,
  hints: [
    'Czy porównujemy liczby błędów, czy coś, co uwzględnia czas?',
    'W jakiej jednostce mierzy się czas obserwacji i co jeszcze zakłada test o błędach?',
    `Poprawki: tempa ${fmtFixed(K_BEFORE / HOURS_BEFORE, 2)} i ${fmtFixed(K_AFTER / HOURS_AFTER, 2)} na godzinę gry zamiast liczb; czas w godzinach gry zamiast dni; błędy skupione u jednego gracza trzeba sprawdzić osobno.`,
  ],
  explanation: 'Trzy typowe błędy: porównywanie liczb przy różnym czasie obserwacji, liczenie czasu w dniach kalendarzowych i wiara, że test poradzi sobie z błędami skupionymi u jednego gracza.',
});

// ───────────────────────────── dobierz metodę ─────────────────────────────

const M = { errors: 20, hours: 40, sessions: 3000, sessionsMean: 400 };

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.B13-z4',
  title: 'Dobierz test do pytania',
  prompt: 'Cztery pytania z raportów o buildach. **Do każdego dobierz test.**',
  options: [
    { id: 'iloraz', label: 'test ilorazu temp Poissona (8.B13)' },
    { id: 'tempo', label: 'test tempa Poissona (8.A7)' },
    { id: 'odsetki', label: 'test dwóch odsetków (8.B10)' },
    { id: 'welch', label: 't Welcha (8.B3)' },
  ],
  scenarios: [
    { id: 'a', text: `„Błędy klienta na godzinę gry: ${hrs(HOURS_BEFORE)} gry przed, ${hrs(HOURS_AFTER)} gry po.”`, correct: 'iloraz', why: 'Zliczenia błędów w czasie, dwa okresy o różnym czasie obserwacji: porównuje się dwa tempa, czyli iloraz temp.' },
    { id: 'b', text: `„${errs(M.errors)} w ${inHrs(M.hours)} nowego buildu kontra norma ${normText}.”`, correct: 'tempo', why: 'Zliczenia błędów w czasie, ale jedna próba i znana norma: to test tempa Poissona.' },
    { id: 'c', text: `„Odsetek sesji z co najmniej jednym błędem: ${fmtInt(M.sessions)} sesji przed i ${fmtInt(M.sessions)} po.”`, correct: 'odsetki', why: 'Każda sesja ma wynik „był błąd albo nie”: porównuje się dwa odsetki, a nie tempa w czasie.' },
    { id: 'd', text: `„Średnia liczba błędów na sesję: ${fmtInt(M.sessionsMean)} sesji w każdym okresie, sesje bardzo różne.”`, correct: 'welch', why: 'Liczba błędów jest tu liczbą na sesję, a sesje to jednostki próby. Test t Welcha liczy rozrzut z samych sesji, więc różnice między nimi wchodzą do błędu standardowego.' },
  ],
  hints: [
    'Zastanów się, czy dane to zliczenia w czasie, odsetki, czy liczby na jednostkę (sesję).',
    'Czy porównujemy dwa okresy, czy jeden z normą? I czy czas obserwacji jest podany osobno?',
    '(a) zliczenia, dwa okresy, różny czas: iloraz temp. (b) zliczenia, jedna próba i norma: tempo Poissona. (c) odsetki sesji: dwa odsetki. (d) średnia na sesję: Welch.',
  ],
  explanation: 'Wybór testu zaczyna się od pytania, co jest jednostką danych: godzina gry (zliczenia w czasie), sesja z wynikiem tak lub nie (odsetek) albo sesja z liczbą (średnia).',
  samples: { correct: { a: 'iloraz', b: 'tempo', c: 'odsetki', d: 'welch' }, wrong: { a: 'tempo', b: 'tempo', c: 'odsetki', d: 'welch' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [method];
export const TASK_ORDER = ['8.B13-z1', '8.B13-z2', '8.B13-z3', '8.B13-z4'];
