/**
 * Lekcja 8.D9 — zadania: trzy stałe z szablonu karty (policz z ręcznie, znajdź błąd, złam założenie: kształt U).
 * Liczby zadań liczone z tych samych stałych i z model.ts (żadnych wyników na sztywno).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env } from '../../engine/types';
import { cochranArmitageTrend } from '../../stats/htest';
import { ALPHA, U_AMPLITUDES, U_BASE, U_EXPECTED, U_THRESHOLD, U_WORLDS, SESSIONS, STREAM_TASK3, trendOf, uShape, uWorldsFor } from './model';

// ───────────────────────────── stałe 1: policz z ręcznie ─────────────────────────────

const T1_EVENTS = [1, 3, 6];
const T1_SESSIONS = 20;
const T1_SCORES = [1, 2, 3];
const T1_TOTALS = T1_EVENTS.map(() => T1_SESSIONS);
const t1 = cochranArmitageTrend(T1_EVENTS, T1_TOTALS, T1_SCORES);
const t1t = trendOf(T1_EVENTS, T1_TOTALS, T1_SCORES);
/** Typowe pomyłki liczone tą samą drogą: wariancja bez poprawki, dzielenie przez wariancję, z do kwadratu. */
const t1NoCorrection = t1t.T / Math.sqrt(t1t.pooled * (1 - t1t.pooled) * t1t.sumNT2);
const t1OverVariance = t1t.T / t1t.variance;
const t1Squared = t1t.z * t1t.z;
const signedList = (xs: number[]): string => xs.map((x) => `${x < 0 ? '−' : '+'}${fmtFixed(Math.abs(x), 2)}`).join('; ');
const t1Sum = t1t.contrib.map((_, i) => `${fmtNum(T1_SCORES[i])} × (${fmtFixed(t1t.excess[i], 2)})`).join(' + ');

const byHand = byHandTask({
  id: '8.D9-z1',
  title: 'Policz miarę z ręcznie',
  prompt: `Taras: ${fmtCount(T1_EVENTS.length, 'poziom', 'poziomy', 'poziomów')} zasięgu rysowania, po ${fmtInt(T1_SESSIONS)} sesji na każdym. Sesje z awarią: ${T1_EVENTS.join(' / ')}. Punktacja poziomów: ${T1_SCORES.join(', ')}. Ile wynosi z testu trendu Cochrana–Armitage’a?`,
  result: t1,
  digits: 2,
  tolerance: 0.03,
  solution: [
    `Wspólny odsetek = ${fmtInt(t1t.eventsTotal)} / ${fmtInt(t1t.total)} = ${fmtFixed(t1t.pooled, 3)}; oczekiwane awarie na poziomie = ${fmtInt(T1_SESSIONS)} × (${fmtInt(t1t.eventsTotal)} / ${fmtInt(t1t.total)}) = ${fmtFixed(t1t.expected[0], 2)}.`,
    `Nadwyżki = awarie − oczekiwane: ${signedList(t1t.excess)}.`,
    `T = ${t1Sum} = ${fmtFixed(t1t.T, 1)}.`,
    `Wariancja T = ${fmtFixed(t1t.pooled, 3)} × ${fmtFixed(1 - t1t.pooled, 3)} × (${fmtInt(T1_SESSIONS)} × ${fmtInt(T1_SCORES.reduce((a, s) => a + s * s, 0))} − ${fmtInt(t1t.sumNT)}² / ${fmtInt(t1t.total)}) = ${fmtFixed(t1t.pooled * (1 - t1t.pooled), 3)} × ${fmtInt(t1t.spread)} = ${fmtFixed(t1t.variance, 2)}.`,
    `z = T / pierwiastek z wariancji = ${fmtFixed(t1t.T, 1)} / ${fmtFixed(t1t.noise, 2)} = ${fmtFixed(t1t.z, 2)}.`,
  ],
  mistakes: [
    { value: t1NoCorrection, message: 'W wariancji brakuje odjęcia poprawki: od sumy sesje × punktacja² odejmij (suma sesje × punktacja)² / wszystkie sesje.' },
    { value: t1OverVariance, message: 'T dzielimy przez szum, czyli pierwiastek z wariancji, a nie przez samą wariancję.' },
    { value: t1Squared, message: 'To z do kwadratu, czyli część chi-kwadrat przypadająca na trend. Miara z to T podzielone przez szum, bez podnoszenia do kwadratu.' },
  ],
  hints: [
    'Zacznij od tego, ile awarii byłoby na każdym poziomie, gdyby poziom nie miał znaczenia.',
    `Nadwyżki wychodzą ${signedList(t1t.excess)}; po zważeniu punktacją i zsumowaniu daje to T = ${fmtFixed(t1t.T, 1)}.`,
    `Wariancja T = ${fmtFixed(t1t.pooled, 3)} × ${fmtFixed(1 - t1t.pooled, 3)} × ${fmtInt(t1t.spread)} = ${fmtFixed(t1t.variance, 2)}; z = ${fmtFixed(t1t.T, 1)} / pierwiastek z ${fmtFixed(t1t.variance, 2)}.`,
  ],
  explanation: `Wartość p dwustronnie wynosi ${fmtP(t1.pValue)}, więc przy progu ${fmtPct(ALPHA)} trend jest wykryty, choć każdy poziom ma tylko ${fmtCount(T1_SESSIONS, 'sesję', 'sesje', 'sesji')}. Nachylenie to ${fmtFixed(t1t.slope * 100, 1)} punktu procentowego na poziom.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const ZONES5 = ['Hol', 'Galeria', 'Warsztat', 'Taras', 'Tunel'];
const E1_P = 0.03;
const E3_Z = 2.1;

const findError = findErrorTask({
  id: '8.D9-z2',
  context: 'Fragmenty notatek analityków, którzy użyli testu trendu Cochrana–Armitage’a.',
  segments: [
    {
      text: `Odsetek sesji z przycięciem w ${fmtCountCase(ZONES5.length, 'strefie', 'strefach')}: ${ZONES5.join(', ')}; test trendu Cochrana–Armitage’a z punktacją 1–${ZONES5.length}: p = ${fmtNum(E1_P)}.`,
      isError: true,
      why: 'Strefy nie mają naturalnej kolejności, więc punktacja jest dowolna, a od niej zależy wynik. Dla kategorii bez kolejności właściwy jest zwykły test chi-kwadrat z 8.D8.',
    },
    { text: 'Poziom grafiki od niskiego do ultra, punktacja 1–4 ustalona przed analizą.', isError: false, why: 'Dobrze: poziomy mają kolejność, a punktacja jest hipotezą zapisaną przed obejrzeniem słupków.' },
    {
      text: `Trend: z = ${fmtNum(E3_Z)} dla wszystkich sesji z tygodnia; gracze mają po kilkanaście sesji.`,
      isError: true,
      why: 'Sesje jednego gracza nie są niezależne: ten sam sprzęt, te same nawyki. Test liczy się wtedy po graczach albo modelem, który uwzględnia gracza (zob. 9.11).',
    },
    { text: 'Obok p podaję nachylenie w punktach procentowych na poziom.', isError: false, why: 'Dobrze: p mówi, czy trend jest, nachylenie mówi, o ile rośnie odsetek.' },
  ],
  correctReasoning: 'Test trendu wymaga kategorii z naturalną kolejnością (strefy jej nie mają, więc chi-kwadrat z 8.D8) oraz niezależnych jednostek (sesje jednego gracza liczymy po graczach). Zdania o poziomach grafiki i o nachyleniu są poprawne.',
  hints: [
    'Kiedy kategorie da się ustawić w kolejności, a kiedy punktacja byłaby wymyślona?',
    'Zastanów się, czy sesje tego samego gracza są od siebie niezależne.',
    'Błędne są zdanie o strefach (brak kolejności) i zdanie o sesjach z tygodnia (brak niezależności).',
  ],
  explanation: 'Test trendu ma dwa wymagania: kolejność kategorii i niezależność jednostek. Bez nich z i p wyglądają pewnie, ale mówią o czymś innym, niż pytamy.',
});

// ───────────────────────────── stałe 3: złam założenie (kształt U) ─────────────────────────────

const worldsOf = (env: Env): ReturnType<typeof uWorldsFor> => uWorldsFor(env.seed, () => env.rng(STREAM_TASK3));

const pointsPl = (n: number): string => fmtCount(n, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');
const uRatesText = (a: number): string => uShape(a).map((r) => fmtNum(r * 100, 1)).join(' / ');

const breakAssumption = breakAssumptionTask({
  id: '8.D9-z3',
  title: 'Złam założenie: kształt litery U',
  prompt: `Prawdziwe odsetki awarii mają kształt U wokół ${fmtPct(U_BASE)}: na poziomach niski i ultra są o „wychylenie U” wyższe, na średnim i wysokim o tyle samo niższe. Trendu nie ma. Po ${fmtInt(SESSIONS)} sesji na poziom. Znajdź **najmniejsze** wychylenie, przy którym chi-kwadrat 4 × 2 alarmuje (p < ${fmtFixed(ALPHA, 2)}) w ponad połowie światów, i odczytaj, jak często alarmuje wtedy test trendu.`,
  intro: `Każde wychylenie to ${fmtInt(U_WORLDS)} światów na tych samych liczbach losowych. Słupek pokazuje, jak często alarmuje chi-kwadrat; odczyt obok — jak często alarmuje test trendu.`,
  param: { id: 'a', label: 'wychylenie U', values: U_AMPLITUDES, format: pointsPl },
  rates: (env) => worldsOf(env).chi,
  threshold: U_THRESHOLD,
  pick: 'smallest',
  expected: U_EXPECTED,
  worlds: U_WORLDS,
  rateName: 'alarmy chi-kwadrat',
  readouts: (value, env) => {
    const k = U_AMPLITUDES.indexOf(value);
    const w = worldsOf(env);
    return [
      { label: 'alarmy testu trendu (punktacja 1, 2, 3, 4)', text: fmtPct(w.trend[k], 1), value: w.trend[k], strong: true },
      { label: 'prawdziwe odsetki na poziomach (%)', text: uRatesText(value) },
    ];
  },
  hints: [
    'Test trendu sumuje nadwyżki ważone punktacją. Co się dzieje z taką sumą, gdy nadwyżki na obu końcach są dodatnie, a w środku ujemne?',
    'Chi-kwadrat sprawdza każdą różnicę między poziomami, także tę, która idzie w górę i w dół.',
    `Przejście przez próg leży między wychyleniem o ${fmtNum(U_AMPLITUDES[1])} a o ${pointsPl(U_AMPLITUDES[2])}.`,
  ],
  explanation: 'W kształcie U nadwyżki na krańcach mają ten sam znak, a punktacja 1, 2, 3, 4 stawia je po przeciwnych stronach, więc w T się znoszą. Chi-kwadrat nie zakłada kierunku i widzi każdą różnicę. Test trendu nie widzi U: to jego cena za moc.',
});

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const TASK_ORDER = ['8.D9-z1', '8.D9-z2', '8.D9-z3'];
