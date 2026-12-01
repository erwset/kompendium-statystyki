/**
 * Zadania 14.23: studium „która z trzech prognoz jest naprawdę lepsza”, błąd procentowy w nocy i wieczorem,
 * pokrycie pasa, kolejność oceny kroczącej, znajdź błąd w raporcie, predykcja na scenie (MAPE i MAE przy małym ruchu).
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, krotnie, verbFor } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import { DAYS, DEFAULT_OPTIONS, DEFAULT_SEED_X, EVAL_DAYS, EVAL_HOURS, HIT_K, HIT_MARGIN, HIT_SD, LEVEL, bestOf, methodResult, round, worldEval, type MethodId } from './model';
import { fmtPctPts, weekScene } from './scene';

const avg = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const absErr = (t: readonly number[], f: readonly number[]): number[] => t.map((v, i) => Math.abs(v - f[i]));
const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const ints = (xs: readonly number[]): string => xs.map((v) => fmtInt(v)).join(', ');

// ─────────────────────────── 1. studium ───────────────────────────

export const Z1_TRUTH = [5, 20, 60, 110, 140] as const;
export const Z1_FC = { P1: [8, 16, 66, 100, 152], P2: [7, 22, 58, 113, 137], P3: [5, 20, 63, 98, 125] } as const;
type P = keyof typeof Z1_FC;
const z1Mae = (p: P): number => avg(absErr(Z1_TRUTH, Z1_FC[p]));
const z1PctList = (p: P): number[] => absErr(Z1_TRUTH, Z1_FC[p]).map((e, i) => (100 * e) / Z1_TRUTH[i]);
const z1Mape = (p: P): number => avg(z1PctList(p));
export const Z1_COVER = { P1: 0.95, P2: 0.94, P3: 0.7 } as const;
export const Z1_Z = { P2: 9.8, P3: 1.1 } as const;
const truthText = ints(Z1_TRUTH);

const z1a: NumericTask = {
  kind: 'liczbowe', id: '14.23-z1a', title: 'MAE prognozy P2',
  prompt: `Prawda w pięciu godzinach doby: ${truthText}. Prognoza P2: ${ints(Z1_FC.P2)}. Ile wynosi średni błąd bezwzględny (MAE) P2 w sesjach na godzinę?`,
  answer: z1Mae('P2'), tolerance: 0.05, answerText: fmtNum(z1Mae('P2')), unit: 'sesji',
  mistakes: [
    { value: avg(Z1_TRUTH.map((t, i) => t - Z1_FC.P2[i])), tolerance: 0.05, message: 'Pomyłki ze znakiem się znoszą. MAE bierze każdą pomyłkę bez znaku.' },
    { value: sumOf(absErr(Z1_TRUTH, Z1_FC.P2)), tolerance: 0.05, message: 'To suma pomyłek. Brakuje dzielenia przez liczbę godzin.' },
  ],
  hints: [
    'Od każdej prawdy odejmij prognozę i weź wynik bez znaku.',
    `Pomyłki P2: ${ints(absErr(Z1_TRUTH, Z1_FC.P2))}.`,
    `MAE = (${absErr(Z1_TRUTH, Z1_FC.P2).map((e) => fmtInt(e)).join(' + ')}) / ${fmtInt(Z1_TRUTH.length)} = ${fmtInt(sumOf(absErr(Z1_TRUTH, Z1_FC.P2)))} / ${fmtInt(Z1_TRUTH.length)} = ${fmtNum(z1Mae('P2'))}`,
  ],
  solution: [`MAE P2 = suma pomyłek / liczba godzin = ${fmtInt(sumOf(absErr(Z1_TRUTH, Z1_FC.P2)))} / ${fmtInt(Z1_TRUTH.length)} = ${fmtNum(z1Mae('P2'))} sesji`],
  explanation: `P2 myli się średnio o ${fmtNum(z1Mae('P2'))} sesji na godzinę. Dla porównania: P1 (naiwna) ${fmtNum(z1Mae('P1'))}, P3 ${fmtNum(z1Mae('P3'))}.`,
  samples: { correct: fmtNum(z1Mae('P2')), wrong: fmtNum(z1Mae('P1')) },
};

const pctShown = (p: P): string => z1PctList(p).map((v) => fmtFixed(v, 1)).join(' + ');
const z1b: NumericTask = {
  kind: 'liczbowe', id: '14.23-z1b', title: 'MAPE prognozy P3',
  prompt: `Te same godziny. Prognoza P3: ${ints(Z1_FC.P3)}. Ile wynosi średni bezwzględny błąd procentowy (MAPE) P3? Podaj w procentach.`,
  answer: z1Mape('P3'), tolerance: 0.2, unit: '%', answerText: `${fmtFixed(z1Mape('P3'), 1)}%`,
  mistakes: [
    { value: avg(absErr(Z1_TRUTH, Z1_FC.P3).map((e, i) => (100 * e) / Z1_FC.P3[i])), tolerance: 0.1, message: 'Dzielisz przez prognozę. Błąd procentowy dzieli pomyłkę przez prawdę.' },
    { value: sumOf(z1PctList('P3')) / z1PctList('P3').filter((v) => v > 0).length, tolerance: 0.1, message: 'Godziny z zerowym błędem też się liczą: dzieli się przez wszystkie godziny.' },
  ],
  hints: [
    'Każdą pomyłkę podziel przez prawdę tej godziny i pomnóż przez 100.',
    `Błędy procentowe P3: ${z1PctList('P3').map((v) => fmtFixed(v, 1)).join('; ')}.`,
    `MAPE = (${pctShown('P3')}) / ${fmtInt(Z1_TRUTH.length)} = ${fmtFixed(round(sumOf(z1PctList('P3').map((v) => round(v, 1))), 1), 1)} / ${fmtInt(Z1_TRUTH.length)} = ${fmtFixed(z1Mape('P3'), 1)}`,
  ],
  solution: [`MAPE P3 = średnia z (pomyłka / prawda × 100) = (${pctShown('P3')}) / ${fmtInt(Z1_TRUTH.length)} = ${fmtFixed(z1Mape('P3'), 1)}%`],
  explanation: `P3 ma najmniejszy MAPE z trzech (P1 ${fmtFixed(z1Mape('P1'), 1)}%, P2 ${fmtFixed(z1Mape('P2'), 1)}%), bo trafia dokładnie w dwóch godzinach z najmniejszą prawdą. W godzinach z dużym ruchem myli się o kilkanaście sesji.`,
  samples: { correct: fmtFixed(z1Mape('P3'), 1), wrong: fmtFixed(z1Mape('P2'), 1) },
};

const z1c: NumericTask = {
  kind: 'liczbowe', id: '14.23-z1c', title: 'P3 względem naiwnej',
  prompt: `P1 to prognoza naiwna sezonowa: ${ints(Z1_FC.P1)}. Ile wynosi błąd P3 względem prognozy naiwnej (MAE P3 / MAE P1)?`,
  answer: z1Mae('P3') / z1Mae('P1'), tolerance: 0.02, answerText: fmtFixed(z1Mae('P3') / z1Mae('P1'), 2),
  mistakes: [{ value: z1Mae('P1') / z1Mae('P3'), tolerance: 0.02, message: 'Odwrócony iloraz. W liczniku jest oceniana prognoza, w mianowniku naiwna.' }],
  hints: [
    'Policz MAE obu prognoz tak jak w części (a).',
    `MAE P1 = ${fmtNum(z1Mae('P1'))}.`,
    `${fmtNum(z1Mae('P3'))} / ${fmtNum(z1Mae('P1'))} = ${fmtFixed(z1Mae('P3') / z1Mae('P1'), 2)}`,
  ],
  solution: [`błąd względem naiwnej = MAE P3 / MAE P1 = ${fmtFixed(z1Mae('P3'), 1)} / ${fmtFixed(z1Mae('P1'), 1)} = ${fmtFixed(z1Mae('P3') / z1Mae('P1'), 2)}`],
  explanation: `Poniżej 1, ale niewiele: P3 jest ledwie lepsza od „ta sama godzina wczoraj”. P2 ma ${fmtNum(z1Mae('P2'))} / ${fmtNum(z1Mae('P1'))} = ${fmtFixed(z1Mae('P2') / z1Mae('P1'), 2)}.`,
  samples: { correct: fmtFixed(z1Mae('P3') / z1Mae('P1'), 2), wrong: fmtFixed(z1Mae('P1') / z1Mae('P3'), 2) },
};

const pc = (p: P): string => fmtPctPts(Z1_COVER[p] * 100).replace(',0%', '%');
const z1d: ChoiceTask = {
  kind: 'wybor', id: '14.23-z1d', title: 'Która prognoza jest naprawdę lepsza',
  prompt: `Dodatkowe dane z oceny kroczącej na ${fmtInt(EVAL_DAYS)} dobach: pokrycie pasów 95% — P1 ${pc('P1')}, P2 ${pc('P2')}, P3 ${pc('P3')}; porównanie dzień po dniu z naiwną — P1 − P2: z = ${fmtNum(Z1_Z.P2, 1)}; P1 − P3: z = ${fmtNum(Z1_Z.P3, 1)}. Którą prognozę wybrać do autoskalowania?`,
  options: [
    { id: 'P2', text: 'P2', correct: true, why: `Najmniejszy błąd w sesjach (${fmtNum(z1Mae('P2'))}), przewaga nad naiwną, która nie wygląda na przypadek (z = ${fmtNum(Z1_Z.P2, 1)}) i pokrycie ${pc('P2')}, blisko obiecanych 95%.` },
    { id: 'P3', text: 'P3', correct: false, why: `Kusi, bo ma najmniejszy średni bezwzględny błąd procentowy, MAPE (${fmtFixed(z1Mape('P3'), 1)}%). Ale zawdzięcza go zerom w godzinach z małą prawdą, od naiwnej jest lepsza o włos (z = ${fmtNum(Z1_Z.P3, 1)}, nie do odróżnienia od przypadku), a jej pas obejmuje tylko ${pc('P3')} godzin.` },
    { id: 'P1', text: 'P1', correct: false, why: `Kusi, bo ma najlepsze pokrycie (${pc('P1')}). Ale dobry pas przy dużym błędzie (${fmtNum(z1Mae('P1'))} sesji) to szeroki pas: autoskalowanie trzymałoby dużo zapasu.` },
  ],
  hints: [
    'Potrzebne są trzy rzeczy naraz: błąd w sesjach, porównanie z naiwną i pokrycie pasa.',
    `MAE: P1 ${fmtNum(z1Mae('P1'))}, P2 ${fmtNum(z1Mae('P2'))}, P3 ${fmtNum(z1Mae('P3'))}. MAPE P3 zawdzięcza zerom w godzinach z ${fmtInt(Z1_TRUTH[0])} i ${fmtInt(Z1_TRUTH[1])} sesjami.`,
    `Zestaw: P2 ma najmniejsze MAE, pewną przewagę nad naiwną (z = ${fmtNum(Z1_Z.P2, 1)}) i pokrycie ${pc('P2')}; P3 przegrywa porównanie i pokrycie.`,
  ],
  explanation: 'P2. Wybór prognozy to błąd w jednostkach decyzji, porównanie z naiwną na tych samych dobach i sprawdzenie pasa. P3 wygrywa tylko MAPE.',
  samples: { correct: ['P2'], wrong: ['P3'] },
};

const z1: Task = {
  kind: 'studium', id: '14.23-z1', title: 'Która z trzech prognoz jest naprawdę lepsza',
  intro: `Pięć godzin jednej doby, prawda: ${truthText} sesji. Trzy prognozy: P1 (naiwna sezonowa) ${ints(Z1_FC.P1)}; P2 ${ints(Z1_FC.P2)}; P3 ${ints(Z1_FC.P3)}.`,
  prompt: 'Policz miary krok po kroku i wybierz prognozę.',
  hints: ['Zacznij od błędu w sesjach.', 'Potem procenty i porównanie z naiwną.', 'Na końcu dołóż pokrycie pasów i test porównania.'],
  explanation: 'Najmniejszy błąd procentowy nie wystarcza: liczy się błąd w sesjach, przewaga nad naiwną i pokrycie pasa.',
  stages: [z1a, z1b, z1c, z1d],
};

// ─────────────────────────── 2. błąd procentowy w nocy i wieczorem ───────────────────────────

export const Z2 = { night: { truth: 2, fc: 4, hour: 3 }, evening: { truth: 120, fc: 122, hour: 20 } } as const;
const pct = (o: { truth: number; fc: number }): number => (100 * Math.abs(o.truth - o.fc)) / o.truth;
const hourText = (h: number): string => `${String(h).padStart(2, '0')}:00`;
const z2a: NumericTask = {
  kind: 'liczbowe', id: '14.23-z2a', title: 'Błąd procentowy w nocy',
  prompt: `O ${hourText(Z2.night.hour)} prawda to ${fmtCount(Z2.night.truth, 'sesja', 'sesje', 'sesji')}, a prognoza ${fmtInt(Z2.night.fc)}. Ile wynosi błąd procentowy tej godziny?`,
  answer: pct(Z2.night), tolerance: 0.1, unit: '%', answerText: `${fmtNum(pct(Z2.night), 1)}%`,
  mistakes: [{ value: (100 * Math.abs(Z2.night.truth - Z2.night.fc)) / Z2.night.fc, tolerance: 0.1, message: 'Dzielisz przez prognozę. Błąd procentowy dzieli przez prawdę.' }],
  hints: ['Pomyłkę dzieli się przez prawdę, nie przez prognozę.', `Pomyłka to ${fmtInt(Math.abs(Z2.night.truth - Z2.night.fc))} sesje.`, `${fmtInt(Math.abs(Z2.night.truth - Z2.night.fc))} / ${fmtInt(Z2.night.truth)} = ${fmtNum(pct(Z2.night), 1)}%`],
  solution: [`błąd procentowy = |prawda − prognoza| / prawda × 100% = ${fmtInt(Math.abs(Z2.night.truth - Z2.night.fc))} / ${fmtInt(Z2.night.truth)} = ${fmtNum(pct(Z2.night), 1)}%`],
  explanation: 'Pomyłka o dwie sesje w nocy to błąd procentowy rzędu stu procent, choć autoskalowanie prawie tego nie odczuje.',
  samples: { correct: fmtNum(pct(Z2.night), 1), wrong: fmtNum((100 * Math.abs(Z2.night.truth - Z2.night.fc)) / Z2.night.fc, 1) },
};
const z2b: NumericTask = {
  kind: 'liczbowe', id: '14.23-z2b', title: 'Ta sama pomyłka wieczorem',
  prompt: `O ${hourText(Z2.evening.hour)} prawda to ${fmtInt(Z2.evening.truth)} sesji, a prognoza ${fmtInt(Z2.evening.fc)}. Ile wynosi błąd procentowy tej godziny?`,
  answer: pct(Z2.evening), tolerance: 0.1, unit: '%', answerText: `${fmtNum(pct(Z2.evening), 1)}%`,
  mistakes: [{ value: Math.abs(Z2.evening.truth - Z2.evening.fc), tolerance: 0.05, message: 'To pomyłka w sesjach. Pytanie dotyczy procentu prawdy.' }],
  hints: ['To ta sama pomyłka co w nocy, tylko prawda jest większa.', `Pomyłka to znów ${fmtInt(Math.abs(Z2.evening.truth - Z2.evening.fc))} sesje.`, `${fmtInt(Math.abs(Z2.evening.truth - Z2.evening.fc))} / ${fmtInt(Z2.evening.truth)} = ${fmtNum(pct(Z2.evening), 1)}%`],
  solution: [`błąd procentowy = ${fmtInt(Math.abs(Z2.evening.truth - Z2.evening.fc))} / ${fmtInt(Z2.evening.truth)} = ${fmtNum(pct(Z2.evening), 1)}%`],
  explanation: `Ta sama pomyłka w sesjach daje ${fmtNum(pct(Z2.night) / pct(Z2.evening), 0)} razy większy błąd procentowy w nocy niż wieczorem. Średnia procentów waży więc godziny nocne najmocniej.`,
  samples: { correct: fmtNum(pct(Z2.evening), 1), wrong: fmtNum(Math.abs(Z2.evening.truth - Z2.evening.fc)) },
};
const z2: Task = {
  kind: 'studium', id: '14.23-z2', title: 'Ta sama pomyłka, dwa procenty',
  intro: 'Dwie godziny, w każdej prognoza myli się o tyle samo sesji.',
  prompt: 'Policz błąd procentowy obu godzin.',
  hints: ['Dziel przez prawdę.', 'W obu godzinach pomyłka jest taka sama.', 'Porównaj mianowniki obu ilorazów.'],
  explanation: 'Błąd procentowy zależy od wielkości prawdy, nie tylko od pomyłki. Dlatego MAPE faworyzuje prognozy trafiające w nocy.',
  stages: [z2a, z2b],
};

// ─────────────────────────── 3. pokrycie pasa ───────────────────────────

export const Z3_INSIDE = 600;
const z3cover = (100 * Z3_INSIDE) / EVAL_HOURS;
const z3expected = LEVEL * EVAL_HOURS;
const z3a: NumericTask = {
  kind: 'liczbowe', id: '14.23-z3a', title: 'Pokrycie pasa',
  prompt: `Pas 95% w ocenie na ${fmtInt(EVAL_HOURS)} godzinach objął ${fmtInt(Z3_INSIDE)} godzin. Ile wynosi pokrycie pasa? Podaj w procentach.`,
  answer: z3cover, tolerance: 0.2, unit: '%', answerText: `${fmtFixed(z3cover, 1)}%`,
  mistakes: [{ value: LEVEL * 100, tolerance: 0.1, message: 'To obietnica pasa, a pytanie dotyczy tego, co się zdarzyło.' }],
  hints: ['Pokrycie to część godzin, w których prawda wpadła do pasa.', 'Podziel godziny w pasie przez wszystkie godziny.', `${fmtInt(Z3_INSIDE)} / ${fmtInt(EVAL_HOURS)} = ${fmtFixed(z3cover, 1)}%`],
  solution: [`pokrycie = godziny w pasie / wszystkie godziny = ${fmtInt(Z3_INSIDE)} / ${fmtInt(EVAL_HOURS)} = ${fmtFixed(z3cover, 1)}%`],
  explanation: `Pokrycie ${fmtFixed(z3cover, 1)}% przy obietnicy 95%. Czy to dużo, pokaże porównanie z oczekiwaną liczbą godzin.`,
  samples: { correct: fmtFixed(z3cover, 1), wrong: '95' },
};
const z3b: NumericTask = {
  kind: 'liczbowe', id: '14.23-z3b', title: 'Ile godzin powinno wpaść do pasa',
  prompt: `Ile z ${fmtInt(EVAL_HOURS)} godzin powinno wpaść do pasa 95%, gdyby pas był dobry?`,
  answer: z3expected, tolerance: 1, answerText: `${fmtFixed(z3expected, 1)} (ok. ${fmtInt(z3expected)})`, unit: 'godzin',
  mistakes: [{ value: (1 - LEVEL) * EVAL_HOURS, tolerance: 0.5, message: 'To oczekiwana liczba godzin poza pasem.' }],
  hints: ['Pas 95% powinien objąć 95% godzin.', `Pomnóż ${fmtFixed(LEVEL, 2)} przez liczbę godzin.`, `${fmtFixed(LEVEL, 2)} × ${fmtInt(EVAL_HOURS)} = ${fmtFixed(z3expected, 1)}`],
  solution: [`oczekiwane = ${fmtFixed(LEVEL, 2)} × ${fmtInt(EVAL_HOURS)} = ${fmtFixed(z3expected, 1)} godziny`],
  explanation: `Do pasa wpadło ${fmtInt(Z3_INSIDE)}, oczekiwanych ${fmtFixed(z3expected, 1)}: brakuje ${fmtFixed(z3expected - Z3_INSIDE, 1)} godziny.`,
  samples: { correct: fmtFixed(z3expected, 1), wrong: fmtFixed((1 - LEVEL) * EVAL_HOURS, 1) },
};
const z3c: ChoiceTask = {
  kind: 'wybor', id: '14.23-z3c', title: 'Czy pas jest w porządku',
  prompt: `Przy niezależnych godzinach liczba trafień w pas ma typowy rozrzut pierwiastek z (${fmtInt(EVAL_HOURS)} × ${fmtFixed(1 - LEVEL, 2)} × ${fmtFixed(LEVEL, 2)}), czyli ${fmtFixed(HIT_SD, 2)}; zasięg błędu (19 z 20), czyli dwa typowe rozrzuty, to ${fmtInt(HIT_K)} × ${fmtFixed(HIT_SD, 2)} = ${fmtFixed(HIT_MARGIN, 1)} godziny. Co powiedzieć o pasie?`,
  options: [
    { id: 'waski', text: 'Pas jest za wąski.', correct: true, why: `Brakuje ${fmtFixed(z3expected - Z3_INSIDE, 1)} godziny, czyli ${krotnie((z3expected - Z3_INSIDE) / HIT_MARGIN)} więcej niż orientacyjna granica ±${fmtFixed(HIT_MARGIN, 1)}. Nawet przy skorelowanych godzinach to za dużo.` },
    { id: 'ok', text: `${fmtInt(z3cover)}% to prawie 95%, pas jest w porządku.`, correct: false, why: `Kusi, bo różnica wygląda na kilka procent. Ale w liczbach godzin to ${fmtFixed(z3expected - Z3_INSIDE, 1)} godziny poza pasem ponad oczekiwane, daleko poza granicą przypadku.` },
    { id: 'szeroki', text: 'Pas jest za szeroki.', correct: false, why: 'Kusi, bo pas „zawiódł”, więc może jest źle ustawiony w obie strony. Ale za szeroki pas obejmowałby więcej niż 95% godzin, a tu obejmuje mniej.' },
  ],
  hints: ['Porównaj brakujące godziny z zasięgiem błędu.', `Brakuje ${fmtFixed(z3expected - Z3_INSIDE, 1)} godziny.`, `${fmtFixed(z3expected - Z3_INSIDE, 1)} / ${fmtFixed(HIT_MARGIN, 1)} = ${fmtNum((z3expected - Z3_INSIDE) / HIT_MARGIN, 1)}: brak jest kilka razy większy niż granica przypadku.`],
  explanation: 'Pas jest za wąski: obejmuje wyraźnie mniej godzin, niż obiecuje, i nie da się tego zrzucić na przypadek.',
  samples: { correct: ['waski'], wrong: ['ok'] },
};
const z3: Task = {
  kind: 'studium', id: '14.23-z3', title: 'Czy pas 95% to pas 95%',
  intro: `Ocena kroczącym oknem na ${fmtInt(EVAL_HOURS)} godzinach. Pas 95% objął ${fmtInt(Z3_INSIDE)} z nich.`,
  prompt: 'Policz pokrycie, oczekiwaną liczbę godzin w pasie i oceń pas.',
  hints: ['Pokrycie = w pasie / wszystkie.', `Oczekiwane = ${fmtFixed(LEVEL, 2)} × wszystkie.`, 'Porównaj brak z zasięgiem błędu.'],
  explanation: 'Pokrycie pasa sprawdza, czy pas dotrzymuje obietnicy. Tu nie dotrzymuje: jest za wąski.',
  stages: [z3a, z3b, z3c],
};

// ─────────────────────────── 4. kolejność ───────────────────────────

const z4: OrderTask = {
  kind: 'kolejnosc', id: '14.23-z4', title: 'Ocena kroczącym oknem krok po kroku',
  prompt: 'Ułóż kroki oceny kroczącym oknem we właściwej kolejności.',
  items: [
    { id: 'start', text: 'Wybierz dzień startu oceny.', why: 'Wszystko przed nim to historia do nauki, wszystko po nim — do sprawdzania.' },
    { id: 'ucz', text: 'Ucz model na danych do tej chwili.', why: 'Model zna tylko przeszłość, jak na produkcji. Uczenie na całej historii to przeciek z przyszłości.' },
    { id: 'prognozuj', text: 'Prognozuj następne 24 godziny.', why: 'Horyzont oceny ma być ten sam co w decyzji (autoskalowanie na następną dobę).' },
    { id: 'odslon', text: 'Odsłoń prawdę i zapisz błędy.', why: 'Dopiero po prognozie patrzymy na to, co się zdarzyło.' },
    { id: 'przesun', text: 'Przesuń chwilę o dobę i powtórz.', why: 'Wiele dób daje wiele porównań zamiast jednego szczęśliwego.' },
    { id: 'zbierz', text: 'Zbierz miary i pokrycie ze wszystkich dób.', why: 'Miary streszczają wszystkie porównania naraz.' },
    { id: 'naiwna', text: 'Porównaj z prognozą naiwną na tych samych dobach.', why: 'Bez punktu odniesienia nie wiadomo, czy model coś wnosi.' },
  ],
  hints: [
    'Najpierw ustal, gdzie kończy się historia do nauki.',
    'Uczenie zawsze przed prognozą, prognoza zawsze przed odsłonięciem prawdy.',
    'Start → ucz → prognozuj → odsłoń → przesuń → zbierz miary → porównaj z naiwną.',
  ],
  explanation: 'Najważniejsze: model w każdej dobie zna tylko przeszłość. „Ucz model na całej historii” na początku to [[przeciek danych]] (lekcja 14.16): ocena wygląda wtedy lepiej niż prognoza na produkcji.',
  samples: { correct: ['start', 'ucz', 'prognozuj', 'odslon', 'przesun', 'zbierz', 'naiwna'], wrong: ['ucz', 'start', 'prognozuj', 'odslon', 'przesun', 'zbierz', 'naiwna'] },
};

// ─────────────────────────── 5. znajdź błąd ───────────────────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.23-z5', title: 'Raport zespołu C',
  prompt: 'Wskaż zdania raportu, które są błędne.',
  context: 'Zespół analityki opisuje ocenę swojej prognozy ruchu dla autoskalowania.',
  segments: [
    { id: 's1', text: `Model oceniliśmy na tych samych ${fmtInt(DAYS / 7)} tygodniach, na których dobraliśmy parametry.`, isError: true, why: 'To ocena na danych uczących: nagradza dopasowanie do szumu. Prognozę ocenia się na przyszłości, której nie widziała.' },
    { id: 's2', text: 'Główna miara: MAPE, liczony dla wszystkich godzin.', isError: true, why: 'Godziny nocne z kilkoma sesjami dominują MAPE, a przy zerach jest on nieokreślony. Główną miarą powinien być błąd w sesjach.' },
    { id: 's3', text: 'Porównaliśmy z prognozą „ta sama godzina wczoraj” na tych samych dobach.', isError: false, why: 'Dobrze: porównanie z naiwną na tych samych dobach to uczciwy punkt odniesienia.' },
    { id: 's4', text: 'Pas 95% obejmuje 72% godzin — wynik zgodny z oczekiwaniami.', isError: true, why: 'Pas obiecuje 95%. 72% to pas wyraźnie za wąski, a nie wynik zgodny z oczekiwaniami.' },
    { id: 's5', text: 'Różnica z naiwną nie jest istotna w teście porównania błędów (z = 0,8).', isError: false, why: 'Rachunek jest poprawny, tylko to argument przeciw modelowi: nie odróżnia się od darmowej prognozy naiwnej.' },
  ],
  correctReasoning: 'Ocenić kroczącym oknem na przyszłości, której model nie widział; jako główną miarę wziąć błąd w sesjach (MAE) i błąd względem naiwnej; sprawdzić pokrycie pasa. Z takim raportem model C przegrywa: nie jest lepszy od naiwnej, a jego pas jest za wąski.',
  hints: ['Sprawdź każde zdanie: na czym oceniano, jaką miarą i co obiecuje pas.', 'Są trzy błędy; jedno poprawne zdanie jest argumentem przeciw autorom.', 'Błędne: ocena na danych uczących, MAPE jako główna miara, 72% „zgodne z oczekiwaniami”.'],
  explanation: 'Błędne są s1, s2 i s4. Zdanie s5 jest poprawne, ale świadczy przeciw modelowi C.',
  samples: { correct: ['s1', 's2', 's4'], wrong: ['s1', 's5'] },
};

// ─────────────────────────── 6. predykcja na scenie ───────────────────────────

export const Z6_SPD = 300, Z6_LOW = 2;
export function z6Truth(env: Parameters<typeof worldEval>[0]): { mape: MethodId[]; mae: MethodId[]; low: number; zeros: number; mapeV: Record<MethodId, number>; maeV: Record<MethodId, number> } {
  const e = worldEval(env, { ...DEFAULT_OPTIONS, spd: Z6_SPD });
  const rec = (f: (m: MethodId) => number): Record<MethodId, number> => ({ A: f('A'), B: f('B'), C: f('C') });
  const mapeV = rec((m) => methodResult(e, m).accuracy.mape), maeV = rec((m) => methodResult(e, m).accuracy.mae);
  const act = Array.from(methodResult(e, 'A').actual);
  return { mape: bestOf(mapeV, 1), mae: bestOf(maeV, 2), low: act.filter((v) => v <= Z6_LOW).length, zeros: act.filter((v) => v === 0).length, mapeV, maeV };
}
const COMBOS: Array<[MethodId, MethodId]> = [['C', 'B'], ['B', 'B'], ['A', 'B'], ['C', 'C'], ['B', 'C'], ['A', 'C']];
const comboId = (c: [MethodId, MethodId]): string => `${c[0]}-${c[1]}`;
const z6Default = z6Truth(makeEnv(DEFAULT_SEED_X, {}));
const z6: PredictTask = {
  kind: 'predykcja', id: '14.23-z6', title: 'Mało ruchu: który MAPE, który MAE',
  prompt: `Ruch spada do ${fmtInt(Z6_SPD)} sesji na dobę: wiele godzin nocnych ma wtedy 0, 1 albo ${fmtInt(Z6_LOW)} sesje. **Która prognoza będzie miała najmniejszy MAPE, a która najmniejszy MAE w ocenie na ${fmtInt(EVAL_DAYS)} dobach?** Po odpowiedzi zobaczysz te godziny na scenie.`,
  input: { type: 'choice', options: COMBOS.map((c) => ({ id: comboId(c), text: `MAPE: ${c[0]}, MAE: ${c[1]}` })) },
  demo: {
    params: [{ id: 'spd', label: 'sesje na dobę', kind: 'slider', default: Z6_SPD, min: 100, max: 5000, step: 100, scale: 'log', format: (v) => fmtInt(v) }],
    init: () => ({}),
    view: (_d: Record<string, never>, env) => {
      const spd = Number(env.params.spd ?? Z6_SPD), e = worldEval(env, { ...DEFAULT_OPTIONS, spd });
      const act = Array.from(methodResult(e, 'A').actual), low = act.filter((v) => v <= Z6_LOW).length;
      return weekScene(e.y, Z6_LOW, `Przy ${fmtInt(spd)} sesjach na dobę: ${fmtCount(low, 'godzina', 'godziny', 'godzin')} oceny z co najwyżej ${fmtInt(Z6_LOW)} sesjami.`);
    },
  },
  hints: [
    'Pomyśl, która prognoza trafia w nocy, a która w całej dobie.',
    'Przy małym ruchu jest dużo godzin z jedną lub dwiema sesjami, więc nocne godziny jeszcze mocniej ważą w MAPE.',
    'MAPE wygrywa prognoza trafiająca w nocy (model zespołu), MAE — ta, która najlepiej trafia w ogóle (Holt–Winters).',
  ],
  explanation: 'Przy małym ruchu MAPE jeszcze mocniej nagradza trafianie w nocy, a MAE dalej mierzy pomyłkę w sesjach. Obie miary zwykle wskazują różne prognozy.',
  reveal: (answer, _state, env) => {
    const t = z6Truth(env), [mp, ma] = String(answer).split('-') as [MethodId, MethodId];
    const okMape = t.mape.includes(mp), okMae = t.mae.includes(ma);
    const truthText = `MAPE: ${fmtList(t.mape)} (${fmtPctPts(t.mapeV[t.mape[0]])}), MAE: ${fmtList(t.mae)} (${fmtFixed(t.maeV[t.mae[0]], 2)})`;
    const lowText = `W tym losowaniu ${fmtCount(t.low, 'godzina', 'godziny', 'godzin')} z ${fmtInt(EVAL_HOURS)} ${verbFor(t.low, 'ma', 'mają', 'ma')} prawdę co najwyżej ${fmtInt(Z6_LOW)}${t.zeros > 0 ? `, w tym ${fmtInt(t.zeros)} z zerem, których MAPE nie liczy` : ''}.`;
    if (okMape && okMae) return { truthText, verdict: 'trafione', comment: `Tak. ${lowText} Te godziny rozstrzygają MAPE, a MAE na nie prawie nie reaguje.` };
    if (!okMape && t.mae.includes(mp)) return { truthText, verdict: 'daleko', comment: `Najmniejszy MAE nie daje najmniejszego MAPE. ${lowText} W nich wygrywa prognoza trafiająca w nocy.` };
    return { truthText, verdict: okMape || okMae ? 'blisko' : 'daleko', comment: `${okMape ? 'MAPE trafiony' : 'MAPE nietrafiony'}, ${okMae ? 'MAE trafiony' : 'MAE nietrafiony'}. ${lowText}` };
  },
  samples: {
    correct: comboId([z6Default.mape[0], z6Default.mae[0]]),
    wrong: comboId([z6Default.mae[0], z6Default.mae[0]]),
  },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5, z6];
