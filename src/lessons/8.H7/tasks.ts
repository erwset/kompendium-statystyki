/**
 * Lekcja 8.H7 — zadania: trzy stałe (policz T² ręcznie, znajdź błąd, złam równość kształtów) i dobór metody.
 * Liczby z danych zadań liczone tu z tych samych stałych.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, NumericTask, Task } from '../../engine/types';
import { fSf } from '../../stats/dist';
import { ALPHA, AXIS_P, H, SHAPE, T3_AFTER, T3_BEFORE, T3_REF, T3_SPREADS, T3_THRESHOLD, T3_WORLDS, STREAM_TASK3, t3Rates } from './model';

const m2 = (x: number): string => fmtFixed(x, 2);
/** Sesje w jednej grupie w lekcji o mapach gęstości (8.H6). */
const SESSIONS = 12;

// ───────────────────────────── stałe 1: policz T² ręcznie ─────────────────────────────

const Z1 = { n: 10, dx: 0.2, dz: -0.1, sx: 0.4, sz: 0.2 };
const z1Terms = [(Z1.dx / Z1.sx) ** 2, (Z1.dz / Z1.sz) ** 2];
const z1Dist2 = z1Terms[0] + z1Terms[1];
const z1Factor = (Z1.n * Z1.n) / (2 * Z1.n);
const z1T2 = z1Factor * z1Dist2;
const z1F = ((2 * Z1.n - 3) / (2 * (2 * Z1.n - 2))) * z1T2;
const z1P = fSf(z1F, 2, 2 * Z1.n - 3);

const byHand: NumericTask = {
  kind: 'liczbowe',
  id: '8.H7-z1',
  title: 'Policz T² ręcznie',
  prompt: `Pozycje przy konsoli w poziomie (x, z): ${fmtInt(Z1.n)} graczy przed i ${fmtInt(Z1.n)} po. Różnica środków: ${fmtNum(Z1.dx, 1)} m w x i ${fmtNum(Z1.dz, 1)} m w z. Rozrzut x ${fmtNum(Z1.sx, 1)} m, rozrzut z ${fmtNum(Z1.sz, 1)} m, osie niezależne (korelacja 0). Policz T².`,
  answer: z1T2,
  tolerance: 0.05,
  answerText: fmtFixed(z1T2, 1),
  mistakes: [
    { value: Math.sqrt(z1Dist2), message: 'To sama odległość Mahalanobisa (pierwiastek z sumy). T² potrzebuje jej kwadratu i mnożnika zależnego od liczebności grup.' },
    { value: z1Dist2, message: 'To kwadrat odległości. Brakuje mnożnika: liczba przed × liczba po / liczba razem.' },
    { value: z1Factor, message: 'To sam mnożnik. T² to mnożnik razy kwadrat odległości.' },
    { value: Z1.n * Z1.n * z1Dist2, message: 'Mnożnik to liczba przed × liczba po DZIELONA przez liczbę razem, a nie sam iloczyn liczebności.' },
  ],
  hints: [
    'Przy niezależnych osiach kwadrat odległości to suma kwadratów „różnica / rozrzut” z każdej osi.',
    `Kwadrat odległości = ${fmtNum(z1Terms[0], 2)} + ${fmtNum(z1Terms[1], 2)} = ${fmtNum(z1Dist2, 2)}.`,
    `T² = liczba przed × liczba po / liczba razem × kwadrat odległości = ${fmtInt(Z1.n)} × ${fmtInt(Z1.n)} / ${fmtInt(2 * Z1.n)} × ${fmtNum(z1Dist2, 2)} = ${fmtNum(z1Factor, 1)} × ${fmtNum(z1Dist2, 2)} = ${fmtFixed(z1T2, 1)}.`,
  ],
  solution: [
    `Kwadrat odległości = (${fmtNum(Z1.dx, 1)} / ${fmtNum(Z1.sx, 1)})² + (${fmtNum(Math.abs(Z1.dz), 1)} / ${fmtNum(Z1.sz, 1)})² = ${fmtNum(z1Terms[0], 2)} + ${fmtNum(z1Terms[1], 2)} = ${fmtNum(z1Dist2, 2)}.`,
    `T² = ${fmtInt(Z1.n)} × ${fmtInt(Z1.n)} / ${fmtInt(2 * Z1.n)} × ${fmtNum(z1Dist2, 2)} = ${fmtNum(z1Factor, 1)} × ${fmtNum(z1Dist2, 2)} = ${fmtFixed(z1T2, 1)}.`,
  ],
  explanation: `F = (${fmtInt(2 * Z1.n)} − 2 − 1) / (2 × (${fmtInt(2 * Z1.n)} − 2)) × ${fmtFixed(z1T2, 1)} = ${fmtInt(2 * Z1.n - 3)} / ${fmtInt(2 * (2 * Z1.n - 2))} × ${fmtFixed(z1T2, 1)} = ${m2(z1F)} przy ${fmtInt(2)} i ${fmtInt(2 * Z1.n - 3)} stopniach swobody, p = ${m2(z1P)}. Chmury o takim przesunięciu da się pomylić z przypadkiem: na dziesięciu graczach przesunięcie o pół rozrzutu w obu osiach to za mało.`,
  samples: { correct: fmtFixed(z1T2, 1), wrong: fmtNum(z1Dist2, 1) },
};

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const NOTE = { before: T3_BEFORE, after: T3_AFTER, k: 3, p: 0.03 };
const minP = Math.min(...AXIS_P);
const kRow = T3_SPREADS.indexOf(NOTE.k);

const findError = findErrorTask({
  id: '8.H7-z2',
  context: 'Notatka analityka po porównaniu pozycji graczy przy konsoli przed i po buildzie.',
  segments: [
    { text: `Trzy testy t, najmniejsze p = ${m2(minP)} — pozycja się nie zmieniła.`, isError: true, why: `Osie osobno nie widzą przesunięcia w poprzek pochylonej chmury: ${fmtFixed(SHAPE.dAcross, 3)} m przy rozrzucie ${fmtFixed(SHAPE.sdAcross, 3)} m. Hotelling na tych samych danych daje p = ${fmtFixed(H.p, 3)}.` },
    { text: 'Każdy gracz to jeden punkt — jego pierwsze użycie konsoli.', isError: false, why: 'Dobrze: jeden gracz to jeden punkt, więc punkty są niezależne. Kilka użyć jednego gracza dałoby zależne punkty.' },
    {
      text: `Hotelling przy ${fmtInt(NOTE.before)} graczach przed i ${fmtInt(NOTE.after)} po, rozrzut po ${fmtCount(NOTE.k, 'raz', 'razy', 'razy')} większy — p = ${fmtFixed(NOTE.p, 2)}, więc środek chmury się przesunął.`,
      isError: true,
      why: `Różne rozrzuty przy różnych liczebnościach psują wspólną macierz kowariancji: przy takich liczebnościach i rozrzucie ${fmtCount(NOTE.k, 'raz', 'razy', 'razy')} większym fałszywe alarmy zdarzają się w ok. ${fmtPct(T3_REF[kRow], 0)} światów (zadanie 3). Zmianę rozrzutu opisz osobno, a o to, czy chmury w ogóle są takie same, zapytaj odległość energetyczną.`,
    },
    { text: 'Wersję permutacyjną liczyłem, tasując etykiety przed/po.', isError: false, why: 'Dobrze: tasujemy etykiety między graczami, bo bez zmiany każdy gracz mógłby być „przed” albo „po”.' },
  ],
  correctReasoning: `Trzy osie osobno nie wykluczają przesunięcia (Hotelling: p = ${fmtFixed(H.p, 3)}), a wynik Hotellinga przy różnych liczebnościach i rozrzutach nie jest wiarygodny; zdania o niezależności punktów i o tasowaniu etykiet są poprawne.`,
  hints: [
    'Co widzą rzuty na osie, a czego nie?',
    'Który warunek karty łamie notatka o różnych liczebnościach i różnych rozrzutach?',
    'Błędne są pierwsze i trzecie zdanie.',
  ],
  explanation: 'Dwa typowe skróty: „osie osobno, więc kształt nieważny” i ufanie Hotellingowi, gdy chmury mają różny rozrzut przy różnych liczebnościach.',
});

// ───────────────────────────── stałe 3: złam równość kształtów ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.H7-z3',
  prompt: `Środki obu grup są równe: przed jest ${fmtInt(T3_BEFORE)} graczy, po ${fmtInt(T3_AFTER)}. Rozrzut grupy „po” jest k razy większy we wszystkich osiach (suwak). Znajdź **najmniejszy** stosunek rozrzutów, przy którym Hotelling fałszywie alarmuje w ponad ${fmtPct(T3_THRESHOLD, 0)} światów (poziom nominalny to ${fmtPct(ALPHA, 0)}).`,
  param: { id: 'k', label: 'rozrzut po / rozrzut przed', values: T3_SPREADS, format: (v) => fmtNum(v, 1) },
  rates: (env: Env) => t3Rates(env.rng(STREAM_TASK3)),
  threshold: T3_THRESHOLD,
  pick: 'smallest',
  expected: 2,
  worlds: T3_WORLDS,
  rateName: 'fałszywe alarmy Hotellinga',
  hints: [
    `Przy stosunku ${fmtNum(T3_SPREADS[0], 0)} chmury mają ten sam rozrzut i odsetek jest bliski poziomowi nominalnemu ${fmtPct(ALPHA, 0)}.`,
    'Mniejsza grupa ma większy rozrzut, a wspólna macierz kowariancji liczona głównie z większej grupy go zaniża.',
    `Przejście przez próg leży między ${fmtNum(T3_SPREADS[1], 1)} a ${fmtNum(T3_SPREADS[2], 1)}.`,
  ],
  explanation: `Wspólna macierz kowariancji to średnia ważona liczebnościami, więc zdominuje ją duża grupa o małym rozrzucie. Mała grupa o dużym rozrzucie daje wtedy za duże T², a fałszywe alarmy rosną (offline ok. ${T3_REF.map((v) => fmtPct(v, 0)).join(' / ')} dla kolejnych stosunków). To ten sam mechanizm, co w teście Studenta przy różnych liczebnościach i rozrzutach (zob. 8.B4).`,
});

// ───────────────────────────── dobierz metodę ─────────────────────────────

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.H7-z4',
  title: 'Którą miarę wybrać?',
  prompt: 'Do każdego pytania dobierz metodę porównania dwóch grup.',
  options: [
    { id: 'hotelling', label: 'T² Hotellinga (8.H7)' },
    { id: 'energia', label: 'odległość energetyczna (8.H7)' },
    { id: 'test-t', label: 'jeden test t na osi wybranej z góry (8.B3)' },
    { id: 'mapy', label: 'porównanie map gęstości (8.H6)' },
  ],
  scenarios: [
    { id: 's1', text: `Czy średnia pozycja startowa awatarów przesunęła się po zmianie punktu odrodzenia (${fmtCount(40, 'gracz', 'graczy', 'graczy')} przed i ${fmtInt(40)} po, chmury podobnego kształtu)?`, correct: 'hotelling', why: 'Pytanie dotyczy środka chmury w trzech wymiarach, a chmury mają podobny kształt i równe liczebności: to pole T² Hotellinga.' },
    { id: 's2', text: 'Czy po zmianie oświetlenia gracze rozpraszają się po sali bardziej niż przedtem?', correct: 'energia', why: 'Środek może stać w miejscu, a zmienia się rozproszenie. Odległość energetyczna wykrywa każdą różnicę chmur, także w rozrzucie; Hotelling mierzy tylko środek.' },
    { id: 's3', text: 'Czy po obniżeniu ekranu gracze pochylają głowę niżej (tylko wysokość głowy, pytanie ustalone przed analizą)?', correct: 'test-t', why: 'To jedno pytanie o jedną oś wybraną z góry, więc wystarczy jeden test t Welcha. Hotelling dokładałby pytania o osie x i z, których nie zadajemy.' },
    { id: 's4', text: `Czy ruch w całej Stacji przeniósł się między strefami (${fmtInt(SESSIONS)} sesji przed i ${fmtInt(SESSIONS)} po)?`, correct: 'mapy', why: 'To mapy udziałów stref, a jednostką są całe sesje: tasowanie sesji z 8.H6. Punkty nie są tu pozycjami graczy w jednej chmurze.' },
  ],
  hints: [
    'Zacznij od tego, o co naprawdę pytamy: o środek, o cały rozkład, o jedną oś czy o mapę stref.',
    'T² patrzy tylko na środek, odległość energetyczna na całość, test t na jedną oś, a mapy porównują udziały stref.',
    'Środek: Hotelling. Rozproszenie: odległość energetyczna. Jedna oś z góry: test t. Strefy i sesje: mapy.',
  ],
  explanation: 'Wybór metody zaczyna się od pytania: środek, cały rozkład, jedna oś czy rozkład po strefach.',
  samples: { correct: { s1: 'hotelling', s2: 'energia', s3: 'test-t', s4: 'mapy' }, wrong: { s1: 'energia', s2: 'hotelling', s3: 'mapy', s4: 'test-t' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [method];
export const TASK_ORDER = ['8.H7-z1', '8.H7-z2', '8.H7-z3', '8.H7-z4'];
