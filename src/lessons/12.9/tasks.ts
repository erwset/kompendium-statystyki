/**
 * Lekcja 12.9 — zadania: (1) średni kierunek z pięciu pomiarów, (2) predykcja R̄ po odwróceniu dwóch graczy,
 * (3) znajdź błąd w notatce o kierunkach. Dane stałe; klucze policzone funkcjami z model.ts (i sprawdzone w Pythonie).
 */
import { fmtDeg, fmtFixed, fmtInt, fmtList, fmtNum } from '../../engine/format';
import type { Demo, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ARENA, ARENA_PITCH, ARENA_YAW, KAPPA_TARAS, TARAS, ZADANIE, ZADANIE_ODWR, circStats, wrap360 } from './model';
import { discScene } from './scene';

const deg = (a: number): string => `${fmtInt(a)}°`;
const list = (xs: readonly number[]): string => fmtList(xs.map(deg));
const wrap180 = (x: number): number => wrap360(x + 180) - 180;
const r3 = (x: number): string => fmtFixed(x, 3);

const Z = circStats(ZADANIE);
const ODWR = circStats(ZADANIE_ODWR);
const T = circStats(TARAS);
/** Średnia kątów przesuniętych do zakresu −180…180 (działa tylko z dala od szwu przy ±180). */
const shiftedMean = ZADANIE.reduce((s, a) => s + wrap180(a), 0) / ZADANIE.length;

// ───────────────────────────── zadanie 1 ─────────────────────────────

const f5 = (x: number): string => fmtFixed(x, 5);
const r5 = (x: number): number => Math.round(x * 1e5) / 1e5;
const cosTerms = ZADANIE.map((a) => r5(Math.cos((a * Math.PI) / 180)));
const sinTerms = ZADANIE.map((a) => r5(Math.sin((a * Math.PI) / 180)));
const sumShown = (xs: readonly number[]): number => r5(xs.reduce((s, x) => s + x, 0));
const plusMinus = (xs: readonly number[]): string => xs.map((x, i) => (i === 0 ? f5(x) : x < 0 ? `− ${f5(-x)}` : `+ ${f5(x)}`)).join(' ');

const z1: NumericTask = {
  kind: 'liczbowe', id: '12.9-z1', title: 'Średni kierunek pięciu graczy', unit: '°',
  prompt: `Pięciu graczy przy wejściu na Taras patrzy w kierunkach ${list(ZADANIE)} (0° to kierunek na widok, kąt rośnie zgodnie z ruchem wskazówek zegara). **Jaki jest średni kierunek patrzenia?** Podaj wynik w stopniach od −180° do 180°.`,
  answer: Z.meanDeg, tolerance: 0.5, answerText: fmtDeg(Z.meanDeg, 1),
  mistakes: [
    { value: Z.plainMean, message: 'To zwykła średnia kątów liczonych jak liczby. Kąty leżą na kole, więc średnią liczy się ze strzałek: z cosinusów i sinusów.' },
    { value: wrap180(Z.meanDeg + 180), message: 'Ta strzałka wskazuje dokładnie w przeciwną stronę. Sprawdź znaki sinusów i cosinusów: kąty przed 360° mają ujemne sinusy.' },
    { value: Z.meanDeg + 180, message: 'Ta strzałka wskazuje dokładnie w przeciwną stronę. Sprawdź znaki sinusów i cosinusów: kąty przed 360° mają ujemne sinusy.' },
    { value: 90 - Z.meanDeg, message: 'Sinus i cosinus są zamienione miejscami. Kąt wychodzi ze stosunku „w prawo / w przód”, czyli suma sinusów przez sumę cosinusów, a nie odwrotnie.' },
  ],
  hints: [
    'Zamień każdy kąt na strzałkę o długości 1: cosinus kąta to „w przód”, sinus kąta to „w prawo”.',
    `Suma cosinusów wynosi ${fmtFixed(Z.sumCos, 4)}, a suma sinusów ${fmtFixed(Z.sumSin, 4)}. Zostaje znaleźć kąt strzałki o takich składowych.`,
    `Średnie: ${fmtFixed(Z.sumCos, 4)} / ${fmtInt(Z.n)} = ${fmtFixed(Z.meanCos, 4)} i ${fmtFixed(Z.sumSin, 4)} / ${fmtInt(Z.n)} = ${fmtFixed(Z.meanSin, 4)}. Kąt = arcus tangens (${fmtFixed(Z.meanSin, 4)} / ${fmtFixed(Z.meanCos, 4)}) = arcus tangens (${fmtFixed(Z.meanSin / Z.meanCos, 4)}) = ${fmtFixed(Z.meanDeg, 2)}°, czyli ${fmtDeg(Z.meanDeg, 1)}.`,
  ],
  solution: [
    'Każdy kąt zamieniamy na strzałkę: w przód = cosinus kąta, w prawo = sinus kąta.',
    `suma cosinusów = ${plusMinus(cosTerms)} = ${f5(sumShown(cosTerms))}`,
    `suma sinusów = ${plusMinus(sinTerms)} = ${f5(sumShown(sinTerms))}`,
    `średni kierunek = kąt strzałki o składowych (${f5(sumShown(cosTerms))}; ${f5(sumShown(sinTerms))}) = arcus tangens (${f5(sumShown(sinTerms))} / ${f5(sumShown(cosTerms))}) = ${fmtFixed(Z.meanDeg, 2)}°`,
  ],
  explanation: `Średni kierunek to kąt średniej strzałki: ${fmtDeg(Z.meanDeg, 1)}. Zwykła średnia kątów dałaby ${fmtDeg(Z.plainMean, 1)}. Uwaga: gdy kąty przesuniemy do zakresu −180° do 180° (${fmtList(ZADANIE.map((a) => `${fmtNum(wrap180(a))}°`))}), zwykła średnia wynosi ${fmtDeg(shiftedMean, 1)} i prawie zgadza się z poprawnym wynikiem. To działa tylko wtedy, gdy wszystkie kierunki leżą daleko od „szwu” przy ±180° (za plecami graczy); strzałki działają zawsze.`,
  demo: { params: [], init: () => ({}), view: () => discScene(ZADANIE, { ticks: 'all', caption: 'Pięciu graczy przy wejściu na Taras: każda niebieska strzałka to jeden kierunek patrzenia.' }) },
  samples: { correct: fmtNum(Z.meanDeg, 1), wrong: fmtNum(Z.plainMean, 1) },
};

// ───────────────────────────── zadanie 2 (predykcja) ─────────────────────────────

const [IA, IB] = [2, 3];
const forwardCount = ZADANIE_ODWR.filter((a) => Math.abs(wrap180(a)) < 90).length;
const demo2: Demo<{ angles: readonly number[] }> = {
  params: [],
  init: () => ({ angles: ZADANIE_ODWR }),
  view: (s) => discScene(s.angles, { ticks: 'all', caption: 'Ten sam układ, ale dwóch graczy odwróciło się do wyjścia. Niebieskie strzałki to kierunki patrzenia.' }),
};

export function rbarVerdict(guess: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - truth);
  if (d <= 0.05) return 'trafione';
  return d <= 0.12 ? 'blisko' : 'daleko'; // „trzech z pięciu dalej patrzy w przód” (0,6) leży daleko poza progiem
}

const z2: PredictTask = {
  kind: 'predykcja', id: '12.9-z2', title: 'Dwóch graczy się odwraca',
  prompt: `Te same pięć pomiarów (${list(ZADANIE)}), ale dwóch graczy odwraca się do wyjścia: zamiast ${deg(ZADANIE[IA])} i ${deg(ZADANIE[IB])} mają ${deg(ZADANIE_ODWR[IA])} i ${deg(ZADANIE_ODWR[IB])}. **Ile wyniesie R̄ (średnia długość wypadkowej)?** Suwak od 0 do 1. Nowy układ strzałek zobaczysz na scenie po odpowiedzi.`,
  input: { type: 'slider', min: 0, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
  demo: demo2,
  hints: [
    'Nie licz, ilu graczy patrzy jeszcze w przód. Patrz na strzałki: strzałki skierowane przeciwnie znoszą się.',
    'Dwie odwrócone strzałki prawie znoszą dwie z pozostałych trzech, więc z pięciu strzałek zostaje mniej więcej jedna.',
    `Sumy: cosinusy ${fmtFixed(ODWR.sumCos, 4)}, sinusy ${fmtFixed(ODWR.sumSin, 4)}. Długość wypadkowej = pierwiastek z (${fmtFixed(ODWR.sumCos, 4)} × ${fmtFixed(ODWR.sumCos, 4)} + ${fmtFixed(Math.abs(ODWR.sumSin), 4)} × ${fmtFixed(Math.abs(ODWR.sumSin), 4)}) = ${fmtFixed(ODWR.len, 4)}, a R̄ = ${fmtFixed(ODWR.len, 4)} / ${fmtInt(ODWR.n)} = ${r3(ODWR.rbar)}.`,
  ],
  explanation: 'Strzałki skierowane przeciwnie znoszą się, więc R̄ spada dużo bardziej, niż sugeruje liczba graczy patrzących w przód.',
  reveal: (answer, state) => {
    const c = circStats((state as { angles: readonly number[] }).angles);
    const g = Number(answer);
    const verdict = rbarVerdict(g, c.rbar);
    const common = `Strzałki skierowane przeciwnie znoszą się: R̄ spada z ${r3(Z.rbar)} do ${r3(c.rbar)}, a średni kierunek przesuwa się na ${fmtDeg(c.meanDeg, 1)} (w skali od 0° do 360° to ${fmtDeg(wrap360(c.meanDeg), 1)}).`;
    const comment = verdict === 'trafione' ? `Dobre oko. ${common}`
      : g >= 0.45 ? `Rachunek „${fmtInt(forwardCount)} z ${fmtInt(c.n)} graczy dalej patrzy w przód” liczy graczy, a nie strzałki. ${common}`
      : common;
    return { truthText: r3(c.rbar), verdict, comment };
  },
  samples: { correct: Math.round(ODWR.rbar * 100) / 100, wrong: forwardCount / ZADANIE_ODWR.length },
};

// ───────────────────────────── zadanie 3 (znajdź błąd) ─────────────────────────────

const z3: FindErrorTask = {
  kind: 'znajdz-blad', id: '12.9-z3', title: 'Notatka o kierunkach patrzenia',
  prompt: 'Przeczytaj notatkę analityka o kierunkach patrzenia graczy na Tarasie i w Arenie. **Wskaż fragmenty, które są błędne.**',
  context: 'Notatka analityka o kierunkach patrzenia graczy na Tarasie i w Arenie:',
  segments: [
    { id: 's1', text: 'Kąty odchylenia zamieniliśmy na cosinusy i sinusy, uśredniliśmy je i odczytaliśmy kąt średniej strzałki.', isError: false, why: 'Tak liczy się średni kierunek: uśrednia się strzałki, a kąt odczytuje dopiero na końcu.' },
    { id: 's2', text: `Odchylenie standardowe kierunków to ${fmtFixed(T.plainSd, 1)}°, więc gracze się rozglądają.`, isError: true, why: `Zwykłe odchylenie standardowe traktuje kąty jak liczby i liczy odległości „złym końcem” koła. Odchylenie kołowe tych graczy to ${fmtFixed(T.sdDeg, 1)}°: patrzą skupieni na widok.` },
    { id: 's3', text: `Dla patrzących na hologram osobno uśredniliśmy odchylenie i pochylenie: kierunek ${deg(ARENA_YAW.plainMean)}, ${deg(ARENA_PITCH)} w górę.`, isError: true, why: `Przy patrzeniu w górę różne odchylenia znaczą prawie ten sam kierunek, więc osobne średnie nie mają sensu. Dodane wektory 3D dają kierunek pionowo w górę, R̄ ${r3(ARENA.rbar)}.` },
    { id: 's4', text: `Skupienie kierunków na Tarasie: R̄ = ${r3(T.rbar)}, κ ≈ ${fmtFixed(KAPPA_TARAS, 1)}.`, isError: false, why: `R̄ = ${r3(T.rbar)} odpowiada κ ≈ ${fmtFixed(KAPPA_TARAS, 1)} (dopasowanie rozkładu von Misesa metodą największej wiarygodności).` },
  ],
  correctReasoning: `Średni kierunek Tarasu to kierunek średniej strzałki (${fmtDeg(T.meanDeg, 1)}), a rozrzut mierzy odchylenie kołowe z R̄ (${fmtDeg(T.sdDeg, 1)}), nie zwykłe odchylenie kątów. W Arenie kierunki 3D dodajemy jako wektory: średni kierunek to pionowo w górę, R̄ ${r3(ARENA.rbar)}.`,
  hints: [
    'Szukaj liczb, w których kąty potraktowano jak zwykłe liczby.',
    'Błędne są dwa fragmenty, a jeden z nich dotyczy Tarasu. Przy każdym fragmencie o Tarasie sprawdź, czy kierunki potraktowano jak strzałki, czy jak zwykłe liczby.',
    `Zwykłe odchylenie ${fmtFixed(T.plainSd, 1)}° to błąd (odchylenie kołowe wynosi ${fmtFixed(T.sdDeg, 1)}°), a osobne średnie odchylenia i pochylenia w 3D to drugi błąd (wektory dają pionowo w górę).`,
  ],
  explanation: 'Błędne są dwa fragmenty: drugi (zwykłe odchylenie standardowe kątów zamiast odchylenia kołowego) i trzeci (osobne uśrednianie odchylenia i pochylenia w 3D). Pierwszy i czwarty są poprawne: rachunek ze strzałek i wartość κ.',
  samples: { correct: ['s2', 's3'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3];
