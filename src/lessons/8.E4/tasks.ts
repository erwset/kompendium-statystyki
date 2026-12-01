/**
 * Lekcja 8.E4 — zadania: stałe (1 policz D Lillieforsa ręcznie, 2 znajdź błąd w notatce, 3 duża próba: odrzucenia Shapiro–Wilka
 * kontra fałszywe alarmy testu t) i jedno dodatkowe (4 dobierz metodę). Liczby w tekstach liczone z tych samych stałych.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { MethodTask, Task } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import { ksOneSample, lillieforsTest } from '../../stats/htest';
import {
  ALPHA, BASE_MS, LOG_SD_B, N_B, N_VALUES, OFFLINE_SW, OFFLINE_T, SW_WORLDS, T_WORLDS, ksCritical, lillieforsP, lillieforsWorld, normalCurve, skewWorlds,
} from './model';

const f2 = (v: number): string => fmtFixed(v, 2);
const f3 = (v: number): string => fmtFixed(v, 3);

// ───────────────────────────── stałe 1: policz D Lillieforsa ─────────────────────────────

/** Pięć sesji (ms). */
export const X1: readonly number[] = [14, 15, 16, 17, 23];
const n1 = X1.length;
const m1 = mean(X1);
const s1 = sd(X1, 1);
/** Poziomy dopasowanej krzywej w punktach, jak w treści zadania (trzy miejsca). */
export const CURVE1: readonly number[] = X1.map((x) => Math.round(normalCurve(x, m1, s1) * 1000) / 1000);
const rows1 = X1.map((x, i) => {
  const before = i / n1;
  const after = (i + 1) / n1;
  const over = after - CURVE1[i];
  const under = CURVE1[i] - before;
  return { x, before, after, curve: CURVE1[i], over, under, gap: Math.max(over, under) };
});
const bestRow = rows1.reduce((b, r) => (r.gap > b.gap ? r : b), rows1[0]);
export const D1 = bestRow.gap;
const maxUnder = Math.max(...rows1.map((r) => r.under));
const lastGap = rows1[n1 - 1].gap;
const t1 = lillieforsTest(X1);
const world1 = lillieforsWorld(n1);
const p1 = lillieforsP(world1, t1.statistic);
const ksP1 = ksOneSample(X1, (x) => normalCurve(x, m1, s1)).pValue;
const ksCrit1 = ksCritical(n1);

const rowText = (r: (typeof rows1)[number]): string =>
  `${fmtInt(r.x)} ms: ${fmtNum(r.after, 1)} − ${f3(r.curve)} = ${f3(r.over)} (schodek po punkcie nad krzywą), ${f3(r.curve)} − ${fmtNum(r.before, 1)} = ${f3(r.under)} (krzywa nad schodkiem sprzed punktu); odstęp ${f3(r.gap)}.`;

const byHand = byHandTask({
  id: '8.E4-z1',
  prompt: `Pięć sesji: ${X1.map((x) => `${fmtInt(x)} ms`).join('; ')}. Średnia ${fmtNum(m1, 1)} ms, odchylenie standardowe ${f2(s1)} ms (przez (liczba sesji − 1)). Dopasowana krzywa normalna, czyli o tej średniej i tym odchyleniu, daje w tych pięciu punktach poziomy ${CURVE1.map((c) => f3(c)).join('; ')}. Policz D testu Lillieforsa: największy odstęp schodków dystrybuanty empirycznej od tej krzywej.`,
  result: t1,
  answer: D1,
  digits: 2,
  tolerance: 0.005,
  solution: [
    `Schodki rosną o 1 / ${fmtInt(n1)} po każdej sesji: ${rows1.map((r) => fmtNum(r.after, 1)).join('; ')}.`,
    'W każdym punkcie porównujemy krzywą z dwoma poziomami schodka: po punkcie (schodek − krzywa) i przed punktem (krzywa − schodek). Odstęp to większa z tych dwóch różnic.',
    ...rows1.map(rowText),
    `Największy odstęp jest w ${fmtInt(bestRow.x)} ms: D = ${fmtNum(bestRow.after, 1)} − ${f3(bestRow.curve)} = ${f3(D1)}, czyli ${f2(D1)}.`,
  ],
  mistakes: [
    { value: lastGap, tolerance: 0.005, message: 'To odstęp tylko w ostatnim punkcie. D to największy odstęp ze wszystkich punktów, nie z ostatniego.' },
    { value: maxUnder, tolerance: 0.005, message: 'To największy odstęp tylko pod krzywą. W każdym punkcie trzeba sprawdzić obie strony: schodek po punkcie nad krzywą i krzywą nad schodkiem sprzed punktu.' },
    { value: ksCrit1, tolerance: 0.005, message: 'To granica 5% ze zwykłej tablicy KS, a nie D. D to największy odstęp schodków od krzywej; granica służy dopiero do decyzji.' },
  ],
  hints: [
    `Schodki rosną o jedną piątą po każdej sesji: ${rows1.map((r) => fmtNum(r.after, 1)).join('; ')}.`,
    'W każdym punkcie odejmij krzywą od schodka po punkcie i schodek sprzed punktu od krzywej; weź większą różnicę, potem największą ze wszystkich punktów.',
    `Największa różnica wypada w ${fmtInt(bestRow.x)} ms: ${fmtNum(bestRow.after, 1)} − ${f3(bestRow.curve)} = ${f3(D1)}.`,
  ],
  explanation: `Granica 5% Lillieforsa dla ${fmtInt(n1)} sesji to ok. ${f3(world1.crit)} (z symulacji), więc D = ${f2(D1)} nie wystarcza do odrzucenia: p ≈ ${f2(p1)}. Zwykła tablica KS dałaby jeszcze łagodniejszą granicę ${f3(ksCrit1)} i p = ${f2(ksP1)}. Przy ${fmtInt(n1)} sesjach nawet spory odstęp jest do wyobrażenia w dzwonie, więc brak odrzucenia nie znaczy „normalne”.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const FE_N = 4000;
const FE_SKEW = 0.4;
const FE_KS_P = 0.3;

const findError = findErrorTask({
  id: '8.E4-z2',
  context: 'Notatka analityka po sprawdzeniu średnich czasów klatki sesji w nowym buildzie.',
  segments: [
    { text: `Średnie czasy klatki ${fmtInt(FE_N)} sesji: Shapiro–Wilk p < ${fmtNum(0.001, 3)}.`, isError: false, why: 'Dobrze: to fakt. Przy tysiącach sesji test normalności odrzuca nawet drobne odchylenia od dzwonu.' },
    {
      text: 'Dlatego zamiast testu t dla średnich użyłem testu Manna–Whitneya, bo sprawdza to samo.',
      isError: true,
      why: `Test Manna–Whitneya pyta, czy wartości z jednej grupy są zwykle większe, a nie o średnią (zob. 8.B5). A przy ${fmtInt(FE_N)} sesjach test t dla średniej jest w porządku mimo odrzucenia normalności danych.`,
    },
    { text: `Na wykresie kwantyl–kwantyl prawy koniec jest lekko wygięty, skośność ${fmtNum(FE_SKEW, 1)}.`, isError: false, why: 'Dobrze: to opis wielkości odchylenia. Wykres i skośność mówią, jak bardzo dane odbiegają, i to jest ważniejsze niż samo p.' },
    {
      text: `Zrobiłem też KS ze średnią i odchyleniem z danych: p = ${fmtNum(FE_KS_P, 1)}, więc jednak normalne.`,
      isError: true,
      why: 'Przy parametrach z tych samych danych zwykła tablica KS jest za łagodna, więc trzeba testu Lillieforsa. A „nie odrzucono” nie znaczy „normalne”: to brak dowodu odchylenia.',
    },
  ],
  correctReasoning: `Przy ${fmtInt(FE_N)} sesjach test t dla średniej zostaje, bo ważny jest rozkład średniej, nie danych; Mann–Whitney odpowiada na inne pytanie. KS z parametrami z danych wymaga granic Lillieforsa, a wynik „nie odrzucono” niczego nie dowodzi.`,
  hints: [
    'Zapytaj, jakie pytanie zadaje każdy z użytych testów.',
    'Skąd wzięto średnią i odchylenie krzywej w KS?',
    'Błędne są zdanie o zamianie testu t na Manna–Whitneya i zdanie o KS z parametrami z danych.',
  ],
  explanation: 'Dwa typowe skróty: „test normalności odrzucił, więc zmieniam test na nieparametryczny” (zmienia się też pytanie) oraz zwykłe KS z dopasowaną krzywą (za łagodne).',
});

// ───────────────────────────── stałe 3: duża próba ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.E4-z3',
  title: 'Duża próba: kiedy Shapiro–Wilk zaczyna odrzucać',
  prompt: `Rozkład sesji jest lekko skośny, jak w zestawie B: czas klatki to ${fmtNum(BASE_MS, 1)} ms razy losowy mnożnik o rozrzucie ${fmtPct(LOG_SD_B)}. Suwak „liczba sesji” ustawia ${N_VALUES.map((n) => fmtInt(n)).join(' / ')} sesji. Dla każdego ustawienia widzisz odsetek zestawów, w których Shapiro–Wilk odrzuca normalność (p < ${fmtPct(ALPHA)}), a w odczycie odsetek fałszywych alarmów testu t dla średniej (prawdziwa średnia jest znana). **Znajdź najmniejszą liczbę sesji, przy której Shapiro–Wilk odrzuca normalność w ponad połowie zestawów, i odczytaj, co się wtedy dzieje z fałszywymi alarmami testu t.**`,
  intro: `Każde ustawienie to ${fmtInt(SW_WORLDS)} zestawów dla Shapiro–Wilka i ${fmtInt(T_WORLDS)} dla testu t, na wspólnych liczbach losowych; słupek pokazuje odsetek odrzuceń Shapiro–Wilka na tle progu 50%.`,
  param: { id: 'n', label: 'liczba sesji', values: N_VALUES, format: (v) => fmtInt(v) },
  rates: (env) => skewWorlds(env.seed, (k) => env.rng(k)).sw,
  threshold: 0.5,
  pick: 'smallest',
  expected: 1000,
  worlds: SW_WORLDS,
  rateName: 'odrzucenia Shapiro–Wilka',
  readouts: (value, env) => {
    const t = skewWorlds(env.seed, (k) => env.rng(k)).t[N_VALUES.indexOf(value)];
    return [{ label: `fałszywe alarmy testu t (${fmtInt(T_WORLDS)} zestawów)`, text: fmtPct(t, 1), value: t, strong: true }];
  },
  hints: [
    'Kształt rozkładu się nie zmienia, zmienia się tylko liczba sesji.',
    'Im więcej danych, tym mniejsze odchylenie od dzwonu da się wykryć.',
    `Połowa zestawów jest odrzucana gdzieś między ${fmtInt(N_VALUES[2])} a ${fmtInt(N_VALUES[3])} sesjami: przy ${fmtInt(N_VALUES[2])} sesjach odrzuca ok. ${fmtPct(OFFLINE_SW[2])} zestawów, przy ${fmtInt(N_VALUES[3])} ok. ${fmtPct(OFFLINE_SW[3])}.`,
  ],
  explanation: `Ten sam, lekko skośny rozkład: przy ${fmtInt(N_VALUES[0])} sesjach Shapiro–Wilk odrzuca w ok. ${fmtPct(OFFLINE_SW[0])} zestawów, przy ${fmtInt(N_VALUES[4])} w każdym. Odchylenie od dzwonu jest wciąż to samo; zmienia się tylko to, jak dobrze je widać. Fałszywe alarmy testu t stoją przy ok. ${fmtPct(ALPHA)} niezależnie od liczby sesji (liczenie offline: ${OFFLINE_T.map((v) => fmtNum(v * 100, 1)).join(' / ')}%; na ekranie ${fmtInt(T_WORLDS)} zestawów, więc rozrzut rzędu ${fmtNum(100 * Math.sqrt((ALPHA * (1 - ALPHA)) / T_WORLDS), 1)} punktu procentowego). Test t potrzebuje normalnej średniej, nie normalnych danych, a przy ${fmtInt(N_B)} sesjach średnia taka jest.`,
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };

// ───────────────────────────── 4: dobierz metodę ─────────────────────────────

const M_DIFFS = 30;
const M_SESSIONS = 50_000;
const M_VALUES = 40;

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.E4-z4',
  title: 'Dobierz metodę do pytania o normalność',
  prompt: 'Do każdej sytuacji dobierz metodę.',
  options: [
    { id: 'z-gory', label: 'KS albo Anderson–Darling, rozkład ustalony z góry' },
    { id: 'qq-sw', label: 'wykres kwantyl–kwantyl, Shapiro–Wilk jako dodatkowa informacja' },
    { id: 'bez-testu', label: 'żaden test normalności, wykres kwantyl–kwantyl do opisu' },
    { id: 'lilliefors', label: 'Lilliefors: normalność z parametrami z danych, na schodkach' },
  ],
  scenarios: [
    {
      id: 'a',
      text: 'Czy czasy ładowania pasują do rozkładu logarytmiczno-normalnego ze specyfikacji dostawcy, w której parametry są podane?',
      correct: 'z-gory',
      why: 'Parametry są dane z góry, więc krzywa nie przylega do schodków i zwykłe granice KS są uczciwe; Anderson–Darling, gdy zależy nam na ogonie (zob. 8.E2 i 8.E3).',
    },
    {
      id: 'b',
      text: `Czy ${fmtInt(M_DIFFS)} różnic przed/po, które mają trafić do testu t dla par, wygląda w przybliżeniu normalnie?`,
      correct: 'qq-sw',
      why: 'To pytanie o kształt małej próby: wykres kwantyl–kwantyl pokazuje, co i gdzie odbiega, a Shapiro–Wilk dodaje do tego liczbę. To informacja, nie bramka (zob. 8.C1).',
    },
    {
      id: 'c',
      text: `Czy ${fmtInt(M_SESSIONS)} sesji ma rozkład normalny, zanim policzę przedział dla średniej?`,
      correct: 'bez-testu',
      why: 'Przy tylu sesjach średnia ma w przybliżeniu rozkład normalny, o ile ogon nie jest skrajnie ciężki ([[centralne twierdzenie graniczne]], lekcja 6.3), a test normalności odrzuci prawie na pewno. Do opisu kształtu wystarczy wykres.',
    },
    {
      id: 'd',
      text: `Sprawdzam normalność ${fmtInt(M_VALUES)} wartości z nieznaną średnią i nieznanym odchyleniem, a test ma opierać się na schodkach dystrybuanty.`,
      correct: 'lilliefors',
      why: 'Parametry pochodzą z tych samych danych, a pytanie dotyczy schodków, więc potrzebny jest KS z granicami dla dopasowanej krzywej, czyli test Lillieforsa.',
    },
  ],
  hints: [
    'Zapytaj, czy parametry krzywej są dane z góry, czy liczone z tych samych danych.',
    'Sprawdź, jak duża jest próba: przy bardzo dużej każdy test normalności odrzuca, a przy małej mało widzi.',
    'Parametry z góry: KS albo AD. Mała próba i kształt pod test t: wykres z Shapiro–Wilkiem. Ogromna próba: sam wykres. Parametry z danych i schodki: Lilliefors.',
  ],
  explanation: 'Wybór metody zaczyna się od pytania, nie od testu: skąd są parametry, jak duża jest próba i czy chodzi o dane, czy o średnią.',
  samples: {
    correct: { a: 'z-gory', b: 'qq-sw', c: 'bez-testu', d: 'lilliefors' },
    wrong: { a: 'lilliefors', b: 'z-gory', c: 'qq-sw', d: 'bez-testu' },
  },
};

export const extraTasks: Task[] = [method];
export const TASK_ORDER = ['8.E4-z1', '8.E4-z2', '8.E4-z3', '8.E4-z4'];
