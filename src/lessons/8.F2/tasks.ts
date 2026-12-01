/**
 * Lekcja 8.F2 — zadania: trzy stałe (policz S Kendalla, znajdź błąd, garb łamie monotoniczność) + predykcja par niezgodnych i wybór przy remisach.
 * Liczby liczone tutaj z tych samych stałych i funkcji co w krokach (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, NumericTask, PredictTask, Task } from '../../engine/types';
import { kendallTest } from '../../stats/htest';
import {
  ALPHA, HUMP_ANSWER, HUMP_N, HUMP_POS, HUMP_THRESHOLD, HUMP_WORLDS, HUMP_X, ODD, STREAM_HUMP, VSYNC_MS, humpRates, lessonData, pairCount, pairsOf,
  pearsonOf, spearmanOf,
} from './model';

const DATA = lessonData();
const PEAR = pearsonOf(DATA);
const SPEAR = spearmanOf(DATA);
const PAIRS = pairsOf(DATA.x, DATA.y);
const TOTAL = pairCount(DATA.x.length);

// ───────────────────────────── stałe 1: policz S Kendalla ─────────────────────────────

export const Z1_X = [3, 5, 8, 10, 14, 20];
export const Z1_Y = [16.2, 17.0, 16.6, 18.9, 18.4, 30.5];
const Z1 = pairsOf(Z1_X, Z1_Y);
const Z1_TOTAL = pairCount(Z1_X.length);
const Z1_RES = kendallTest(Z1_X, Z1_Y);
const z1Disc = Z1.pairs.filter((p) => p.sign < 0);

const byHand = byHandTask({
  id: '8.F2-z1',
  title: 'Policz S Kendalla',
  prompt: `${fmtInt(Z1_X.length)} sesji w Warsztacie: gracze ${fmtList(Z1_X.map((v) => fmtInt(v)))}; czas klatki ${Z1_Y.map((v) => fmtFixed(v, 1)).join('; ')} ms (w tej samej kolejności). Policz S Kendalla: pary zgodne − pary niezgodne.`,
  result: Z1_RES,
  answer: Z1.S,
  digits: 0,
  tolerance: 0.5,
  mistakes: [
    { value: Z1.S / Z1_TOTAL, tolerance: 0.01, message: 'To tau — S podzielone przez liczbę par. Pytamy o samo S: różnicę liczby par.' },
    { value: Z1.C, message: 'To liczba par zgodnych. S to zgodne minus niezgodne.' },
    { value: Z1.C - 2 * Z1.D, message: 'Pary niezgodne odjęte dwa razy: raz przy liczeniu zgodnych, drugi raz w S.' },
  ],
  hints: [
    'Wypisz sąsiednie miejsca, gdzie czas klatki spada, choć liczba graczy rośnie.',
    `Niezgodne są tylko ${fmtInt(Z1.D)} pary — sesja z czasem ${fmtFixed(Z1_Y[Z1_Y.length - 1], 1)} ms jest największa i stoi na końcu, więc nie psuje żadnej pary.`,
    `Par jest ${fmtInt(Z1_X.length)} × ${fmtInt(Z1_X.length - 1)} / 2 = ${fmtInt(Z1_TOTAL)}; zgodnych ${fmtInt(Z1_TOTAL)} − ${fmtInt(Z1.D)} = ${fmtInt(Z1.C)}; S = ${fmtInt(Z1.C)} − ${fmtInt(Z1.D)} = ${fmtInt(Z1.S)}.`,
  ],
  solution: [
    `Liczba par = ${fmtInt(Z1_X.length)} × ${fmtInt(Z1_X.length - 1)} / 2 = ${fmtInt(Z1_TOTAL)}.`,
    `Niezgodne: ${fmtList(z1Disc.map((p) => `gracze ${fmtInt(Z1_X[p.i])} i ${fmtInt(Z1_X[p.j])} (${fmtFixed(Z1_Y[p.i], 1)} > ${fmtFixed(Z1_Y[p.j], 1)} ms)`))} — razem ${fmtInt(Z1.D)}.`,
    `Zgodne = ${fmtInt(Z1_TOTAL)} − ${fmtInt(Z1.D)} = ${fmtInt(Z1.C)}; S = pary zgodne − pary niezgodne = ${fmtInt(Z1.C)} − ${fmtInt(Z1.D)} = ${fmtInt(Z1.S)}.`,
  ],
  explanation: `S = ${fmtInt(Z1.S)}, tau = ${fmtInt(Z1.S)} / ${fmtInt(Z1_TOTAL)} = ${fmtFixed(Z1.S / Z1_TOTAL, 3)}, a dokładne p = ${fmtFixed(Z1_RES.pValue, 3)}. Przy ${fmtInt(Z1_X.length)} sesjach nawet ${fmtInt(Z1.C)} zgodnych par z ${fmtInt(Z1_TOTAL)} to za mało na ${fmtPct(ALPHA)}.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const RHO = SPEAR.statistic;
const findError = findErrorTask({
  id: '8.F2-z2',
  context: `Notatka analityka o ${fmtInt(DATA.x.length)} sesjach Holu (gracze w strefie × czas klatki).`,
  segments: [
    { text: `Pearson r = ${fmtFixed(PEAR.statistic, 2)} jest nieistotny, więc liczba graczy nie wpływa na czas klatki.`, isError: true, why: 'Nieistotny Pearson to brak dowodu na prostą, nie dowód braku związku (zob. 7.12) — a tu prostą psuje jedna sesja z doczytywaniem.' },
    { text: 'Rangi zamieniłem na średnie miejsca przy remisach.', isError: false, why: 'Dobrze: tak liczą rangi funkcje statystyczne, dzięki temu Spearman i Kendall działają też przy powtórzonych wartościach.' },
    { text: `Spearman dał ${fmtFixed(RHO, 2)} przy p = ${fmtFixed(SPEAR.pValue, 3)}, więc ${fmtPct(RHO)} zmienności czasu klatki zależy od graczy.`, isError: true, why: `rho to nie udział. Nawet rho do kwadratu (${fmtFixed(RHO * RHO, 2)}) mówi o rangach, nie o milisekundach, a wartość p nie mówi nic o udziale.` },
    { text: 'Liczyłem po sesjach, nie po klatkach.', isError: false, why: 'Dobrze: jedna sesja to jeden punkt — klatki jednej sesji nie są niezależne (zob. 12.1).' },
  ],
  correctReasoning: `Pearson pyta o prostą i jedna sesja go zagłusza; testy rangowe pokazują wyraźny wzrost: rho = ${fmtFixed(RHO, 2)}, p = ${fmtFixed(SPEAR.pValue, 3)}. To siła zależności rosnącej w skali rang, nie „procent wyjaśnionego czasu klatki”.`,
  hints: [
    'Co znaczy „nieistotny”: że związku nie ma, czy że go nie wykazano?',
    'Czym jest rho? Sprawdź zdanie o procentach.',
    `Poprawki: „Pearson nie wykazał zależności liniowej (zagłusza ją sesja 5)” i „rho = ${fmtFixed(RHO, 2)} to siła zależności rosnącej w rangach, nie udział”.`,
  ],
  explanation: 'Dwa błędy: brak dowodu czytany jak dowód braku i korelacja rang czytana jak procent wyjaśnionej zmienności.',
});

// ───────────────────────────── stałe 3: garb ─────────────────────────────

/** Położenia garbu na suwaku rosnąco (pierwsza wartość = ustawienie domyślne dema). */
export const HUMP_VALUES = [...HUMP_POS].sort((a, b) => a - b);
const detection = (env: Env): number[] => {
  const r = humpRates(env.rng(STREAM_HUMP));
  return HUMP_VALUES.map((v) => r[HUMP_POS.indexOf(v)]);
};
const DET_MEMO = new Map<number, number[]>();
export function detectionFor(env: Env): number[] {
  let r = DET_MEMO.get(env.seed);
  if (!r) {
    r = detection(env);
    DET_MEMO.set(env.seed, r);
  }
  return r;
}

const breakAssumption = breakAssumptionTask({
  id: '8.F2-z3',
  title: 'Garb łamie monotoniczność',
  prompt: `${fmtInt(HUMP_N)} sesji, od ${fmtInt(HUMP_X[0])} do ${fmtInt(HUMP_X[1])} graczy. Czas klatki rośnie z liczbą graczy aż do „garbu”, potem serwer włącza uproszczony tryb i czas klatki spada w tym samym tempie. Suwak startuje od garbu w ${fmtInt(HUMP_VALUES[0])} graczach, w środku zakresu; garb w ${fmtInt(Math.max(...HUMP_POS))} graczach oznacza wzrost do końca. **Znajdź największe położenie garbu, przy którym test Spearmana przeocza związek w ponad ${fmtPct(HUMP_THRESHOLD)} światów.**`,
  param: { id: 'garb', label: 'położenie garbu (gracze)', values: HUMP_VALUES, format: (v) => fmtInt(v), help: `${fmtInt(Math.max(...HUMP_POS))} = czas klatki rośnie w całym zakresie` },
  rates: (env) => detectionFor(env).map((d) => 1 - d),
  threshold: HUMP_THRESHOLD,
  pick: 'largest',
  expected: HUMP_ANSWER,
  worlds: HUMP_WORLDS,
  rateName: 'światy bez alarmu (przeoczenia)',
  readouts: (value, env) => {
    const d = detectionFor(env)[HUMP_VALUES.indexOf(value)];
    return [{ label: 'światy z alarmem testu Spearmana', text: fmtPct(d, 1), value: d }];
  },
  hints: [
    `Przy garbie w ${fmtInt(Math.max(...HUMP_POS))} graczach zależność jest stale rosnąca — test Spearmana prawie zawsze ją widzi.`,
    'Im bliżej środka zakresu graczy leży garb, tym bardziej wzrost i spadek się znoszą w rangach.',
    `Odpowiedź leży między ${fmtInt(HUMP_VALUES[HUMP_VALUES.indexOf(HUMP_ANSWER) + 1])} a ${fmtInt(HUMP_ANSWER)} graczami: sprawdź oba ustawienia.`,
  ],
  explanation: `Test rangowy pyta tylko „czy stale rośnie albo stale maleje”. Gdy garb leży blisko środka, wzrost i spadek się znoszą: przy garbie w ${fmtInt(Math.min(...HUMP_POS))} graczach alarmów jest prawie tyle, ile fałszywych alarmów przy braku związku (ok. ${fmtPct(ALPHA)}), choć zależność jest wyraźna. Taki kształt łapie dopiero miara dobrana do pytania, np. różnica średnich po odcinkach (zob. 8.F3).`,
});

// ───────────────────────────── predykcja: pary niezgodne ─────────────────────────────

const ODD_DISC = PAIRS.pairs.filter((p) => p.sign < 0 && (p.i === ODD || p.j === ODD)).length;
const SWAPS = PAIRS.pairs.filter((p) => p.sign < 0 && p.i !== ODD && p.j !== ODD);
const ONLY_ODD = 1;

/** Predykcja „ile par niezgodnych” przed krokiem 5 (zadanie 4 to ta sama myśl na innym ułożeniu). */
export function discordPredict(id: string): PredictTask {
  return {
    kind: 'predykcja',
    id,
    title: `Ile par z ${fmtInt(TOTAL)} pójdzie pod prąd?`,
    prompt: `Bierzemy każdą parę sesji Holu — jest ich ${fmtInt(TOTAL)}. Para jest **niezgodna**, gdy sesja z większą liczbą graczy ma krótszy czas klatki. **Ile par będzie niezgodnych?** Wpisz liczbę.`,
    input: { type: 'number', min: 0, max: TOTAL, step: 1, format: (v) => fmtInt(v) },
    hints: [
      'Z iloma sesjami po prawej sesja 5 tworzy parę — i jak wypada każda z tych par?',
      `Sesja 5 psuje parę z każdą późniejszą sesją: to ${fmtInt(ODD_DISC)}. Do tego dochodzą drobne zamiany wśród pozostałych.`,
      `Zamiany: ${fmtList(SWAPS.map((p) => `${fmtFixed(DATA.y[p.i], 1)} i ${fmtFixed(DATA.y[p.j], 1)} ms`), 'oraz')}; razem ${fmtInt(ODD_DISC)} + ${fmtInt(SWAPS.length)} = ${fmtInt(PAIRS.D)}.`,
    ],
    explanation: `Sesja z doczytywaniem jest największa, ale stoi w środku szeregu graczy — przegrywa parę z każdą późniejszą sesją (${fmtInt(ODD_DISC)}). Do tego ${fmtInt(SWAPS.length)} drobne zamiany sąsiadów.`,
    reveal: (answer) => {
      const a = typeof answer === 'number' ? answer : NaN;
      const truthText = `${fmtInt(PAIRS.D)} (z czego ${fmtInt(ODD_DISC)} z sesją 5)`;
      if (Math.abs(a - ONLY_ODD) <= 0.5) return { truthText, verdict: 'daleko', comment: '„Tylko sesja 5 jest zła” — ale ona psuje parę z każdą późniejszą sesją, a wśród pozostałych są jeszcze drobne zamiany.' };
      const d = Math.abs(a - PAIRS.D);
      if (d <= 1) return { truthText, verdict: 'trafione', comment: 'Tak: sesja 5 przegrywa z każdą późniejszą sesją, a do tego dochodzą dwie zamiany sąsiadów.' };
      return { truthText, verdict: d <= 3 ? 'blisko' : 'daleko', comment: `Policz osobno: pary sesji 5 z sesjami po prawej (${fmtInt(ODD_DISC)}) i zamiany sąsiadów wśród reszty.` };
    },
    samples: { correct: PAIRS.D, wrong: ONLY_ODD },
  };
}

// ───────────────────────────── zadanie 4: ta sama myśl w innym przebraniu ─────────────────────────────

/** Zadanie 4: sesja z doczytywaniem ma więcej graczy niż jakakolwiek inna sesja Holu. */
export const Z4_PLAYERS = Math.max(...DATA.x) + 2;
const Z4_X = DATA.x.map((v, i) => (i === ODD ? Z4_PLAYERS : v));
const Z4_PAIRS = pairsOf(Z4_X, DATA.y);
const Z4_SWAPS = Z4_PAIRS.pairs.filter((p) => p.sign < 0);

const discordMoved: NumericTask = {
  kind: 'liczbowe',
  id: '8.F2-z4',
  title: 'Doczytywanie w największej sesji',
  prompt: `Ta sama sesja z doczytywaniem (${fmtFixed(DATA.y[ODD], 1)} ms), ale grało w niej ${fmtInt(Z4_PLAYERS)} graczy, więcej niż w jakiejkolwiek innej sesji Holu. Reszta sesji bez zmian. **Ile par z ${fmtInt(TOTAL)} będzie niezgodnych?**`,
  answer: Z4_PAIRS.D,
  tolerance: 0.5,
  answerText: fmtCount(Z4_PAIRS.D, 'para', 'pary', 'par'),
  mistakes: [
    { value: PAIRS.D, tolerance: 0.5, message: 'Tyle było, gdy sesja z doczytywaniem stała w środku szeregu graczy. Sprawdź, gdzie stoi teraz.' },
    { value: ODD_DISC, tolerance: 0.5, message: 'Tyle par psuła sesja z doczytywaniem w środku szeregu. Teraz jest największa w obu kolumnach.' },
  ],
  hints: [
    'Gdzie w szeregu graczy stoi teraz sesja z doczytywaniem?',
    'Sesja największa w obu kolumnach wygrywa każdą parę: nie psuje żadnej.',
    `Zostają tylko drobne zamiany wśród pozostałych sesji: ${fmtList(Z4_SWAPS.map((p) => `${fmtFixed(DATA.y[p.i], 1)} i ${fmtFixed(DATA.y[p.j], 1)} ms`), 'oraz')}, razem ${fmtInt(Z4_PAIRS.D)}.`,
  ],
  solution: [
    `Sesja z ${fmtInt(Z4_PLAYERS)} graczami i ${fmtFixed(DATA.y[ODD], 1)} ms jest ostatnia w obu kolumnach, więc wszystkie jej pary są zgodne.`,
    `Niezgodne zostają tylko zamiany sąsiadów: ${fmtList(Z4_SWAPS.map((p) => `${fmtFixed(DATA.y[p.i], 1)} i ${fmtFixed(DATA.y[p.j], 1)} ms`), 'oraz')}, razem ${fmtInt(Z4_PAIRS.D)}.`,
  ],
  explanation: `Ta sama wartość ${fmtFixed(DATA.y[ODD], 1)} ms raz psuje ${fmtInt(ODD_DISC)} par, raz żadnej. Dla Kendalla liczy się miejsce w szeregu, a nie to, jak duża jest wartość.`,
  samples: { correct: fmtInt(Z4_PAIRS.D), wrong: fmtInt(PAIRS.D) },
};

// ───────────────────────────── wybór: remisy ─────────────────────────────

const Z5_N = 400;
const levels = [1, 2, 3].map((k) => fmtFixed(k * VSYNC_MS, 1).replace(/,0$/, ''));
const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.F2-z5',
  title: 'Czas klatki zaokrąglony do odświeżania',
  prompt: `Analityk ma ${fmtInt(Z5_N)} sesji: liczbę graczy i czas klatki zaokrąglony do ${levels.join(' / ')} ms (synchronizacja z odświeżaniem ekranu). Pyta, czy czas klatki rośnie z liczbą graczy. Co powinien policzyć?`,
  options: [
    { id: 'kendall', text: 'tau-b Kendalla (albo Spearmana na średnich rangach) z poprawką na remisy', correct: true, why: 'Tak: prawie wszystkie wartości czasu klatki się powtarzają, więc rangi muszą być średnie, a tau-b i jego rozrzut mają poprawkę na remisy.' },
    { id: 'pearson', text: `Pearsona, bo ${fmtInt(Z5_N)} sesji to dużo`, correct: false, why: 'Kusi, bo próba jest duża. Ale pytanie dotyczy wzrostu, a trzy poziomy czasu klatki to nie prosta — Pearson odpowiada na inne pytanie.' },
    { id: 'skrot', text: 'Spearmana ze skrótu 1 − 6 × suma kwadratów różnic rang / …', correct: false, why: 'Kusi, bo to prosty wzór. Ale skrót działa tylko bez remisów; przy remisach trzeba policzyć korelację średnich rang.' },
    { id: 'nie', text: 'nic — przy tylu remisach testu się nie da policzyć', correct: false, why: 'Kusi, bo remisów jest bardzo dużo. Ale poprawka na remisy istnieje i jest wbudowana w funkcje (średnie rangi, tau-b).' },
  ],
  hints: [
    'Ile różnych wartości ma czas klatki?',
    'Co remisy robią z rangami — jakie miejsce dostają równe wartości?',
    'Kendall w wersji tau-b dzieli S przez pierwiastek z (pary bez remisu w liczbie graczy × pary bez remisu w czasie klatki) i ma poprawiony rozrzut S.',
  ],
  explanation: 'Przy remisach liczymy średnie rangi (Spearman jako korelacja średnich rang) albo tau-b Kendalla — obie wersje mają poprawkę na remisy. Skrót z sumą kwadratów różnic rang przy remisach daje zły wynik.',
  samples: { correct: ['kendall'], wrong: ['pearson'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [discordMoved, choice];
export const TASK_ORDER = ['8.F2-z1', '8.F2-z2', '8.F2-z3', '8.F2-z4', '8.F2-z5'];
export { TOTAL as PAIR_TOTAL };
