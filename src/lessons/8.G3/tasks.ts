/**
 * Lekcja 8.G3 — zadania: trzy stałe (fabryki szablonu karty) + wybór (granice tablicy).
 * Liczby z danych zadań liczone tutaj z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, Task } from '../../engine/types';
import { autocorrelation, durbinWatson } from '../../stats/htest';
import {
  ALPHA,
  DENSE_THRESHOLD,
  DENSE_WORLDS,
  DW_BETWEEN,
  DW_LOWER,
  DW_NO_MEMORY,
  DW_SD,
  DW_UPPER,
  INTERVALS,
  N,
  P_FLOOR,
  STREAM_DENSE,
  TAU_NOISE,
  TAU_PLAYERS,
  denseWorlds,
  dwParts,
  dwTest,
  lessonData,
  pointsAt,
  type DenseWorlds,
} from './model';

// ───────────────────────────── stałe 1: policz DW ręcznie ─────────────────────────────

const Z1: readonly number[] = [0.5, 0.8, 0.3, -0.4, -0.7, -0.5];
const z1 = durbinWatson(Z1);
const z1p = dwParts(Z1);
const z1abs = z1p.changes.reduce((a, d) => a + Math.abs(d), 0);
const z1sum = z1p.changes.reduce((a, d) => a + d, 0);
const z1approx = DW_NO_MEMORY * (1 - autocorrelation(Z1, 1)[1]);
const list = (xs: readonly number[]): string => xs.map((x) => fmtNum(x, 1)).join('; ');
const plus = (xs: readonly number[], d = 2): string => xs.map((x) => fmtNum(x, d)).join(' + ');

const byHand = byHandTask({
  id: '8.G3-z1',
  prompt: `Reszty ${fmtCount(Z1.length, 'kolejnej minuty', 'kolejnych minut', 'kolejnych minut')}: ${list(Z1)} ms. Ile wynosi statystyka DW?`,
  result: z1,
  digits: 3,
  tolerance: 0.01,
  solution: [
    `Pięć zmian między sąsiednimi minutami (następna − poprzednia): ${list(z1p.changes)}.`,
    `Kwadraty zmian: ${plus(z1p.changes.map((d) => d * d))} = ${fmtFixed(z1p.num, 2)}.`,
    `Kwadraty reszt: ${plus(Z1.map((e) => e * e))} = ${fmtFixed(z1p.den, 2)}.`,
    `DW = suma kwadratów zmian / suma kwadratów reszt = ${fmtFixed(z1p.num, 2)} / ${fmtFixed(z1p.den, 2)} = ${fmtFixed(z1p.dw, 3)}.`,
  ],
  mistakes: [
    { value: z1p.den / z1p.num, message: 'Ułamek jest odwrócony: licznik to suma kwadratów zmian, mianownik to suma kwadratów reszt.' },
    { value: z1abs / z1p.den, message: 'Zmiany trzeba podnieść do kwadratu, zanim się je doda. Tu dodano same wartości zmian bez znaku.' },
    { value: z1sum / z1p.den, message: 'Zmiany trzeba podnieść do kwadratu. Dodane ze znakiem, częściowo się znoszą.' },
  ],
  hints: [
    'Najpierw policz zmiany między sąsiednimi minutami.',
    `Podnieś zmiany do kwadratu i dodaj: wychodzi ${fmtFixed(z1p.num, 2)}.`,
    `DW = ${fmtFixed(z1p.num, 2)} / ${fmtFixed(z1p.den, 2)}, gdzie mianownik to suma kwadratów samych reszt.`,
  ],
  explanation: `Przy ${fmtInt(Z1.length)} punktach przybliżenie 2 × (1 − autokorelacja przy opóźnieniu 1) = ${fmtFixed(z1approx, 2)} jest słabe: brzegi szeregu ważą za dużo, a wzór wymaga wielu punktów. Dla tak krótkiego szeregu tablica ma też inne granice niż dla ${fmtInt(N)} punktów.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const SEC_OLD = 60;
const SEC_NEW = 10;

const findError = findErrorTask({
  id: '8.G3-z2',
  context: 'Notatka analityka po dopasowaniu prostej do kolejnych minut w Arenie.',
  segments: [
    {
      text: `DW wyszło ${fmtFixed(dwTest(lessonData()).statistic, 3)}, ale nachylenie ma p poniżej ${fmtFixed(P_FLOOR, 6)}, więc przedział nachylenia jest w porządku.`,
      isError: true,
      why: 'Małe p mówi tylko, że nachylenie różni się od zera. DW poniżej dolnej granicy znaczy, że błędowi ze wzoru nie można ufać. Za mały jest wtedy, gdy liczba graczy też zmienia się płynnie w czasie — a w szeregu minut prawie zawsze tak jest — i tym bardziej, im silniejsza pamięć obu.',
    },
    { text: 'Reszty ułożyłem w kolejności czasu przed liczeniem DW.', isError: false, why: 'Dobrze: DW porównuje sąsiadów w czasie, więc wiersze muszą iść po kolei.' },
    {
      text: `Zapisuję teraz co ${fmtInt(SEC_NEW)} sekund zamiast co minutę: ${fmtInt(SEC_OLD / SEC_NEW)} razy więcej danych, więc przedział się zwęzi.`,
      isError: true,
      why: 'Gęstszy zapis tego samego procesu daje sąsiadów coraz bardziej do siebie podobnych. Informacji przybywa niewiele, a wzór liczy każdy punkt jak niezależny (zadanie 3).',
    },
    { text: 'Sprawdziłem też korelogram reszt do opóźnienia 10.', isError: false, why: 'Dobrze: korelogram pokazuje pamięć przy wielu opóźnieniach, a DW tylko przy pierwszym.' },
  ],
  correctReasoning:
    'Małe p nie naprawia przedziału: przy DW poniżej dolnej granicy błąd ze wzoru jest niewiarygodny, a gdy liczba graczy też ma pamięć w czasie (jak tu), jest za mały i przedział trzeba poszerzyć (mnożnikiem z kroku o skutku). Gęstszy zapis tego samego procesu nie dokłada tyle informacji, ile liczba punktów sugeruje: sąsiedzi są coraz bardziej podobni, DW spada, a przedział ze wzoru staje się jeszcze bardziej zbyt wąski. Zdania o kolejności czasu i o korelogramie są poprawne.',
  hints: ['Co mówi wartość p, a co przedział?', 'Co się dzieje z sąsiednimi punktami, gdy zapisujesz coraz częściej?', 'Błędne są zdanie o p i przedziale oraz zdanie o gęstszym zapisie.'],
  explanation: 'Dwa skróty myślowe: „małe p, więc przedział dobry” i „więcej punktów, więc więcej informacji”. Oba pomijają to, że sąsiednie minuty się pamiętają.',
});

// ───────────────────────────── stałe 3: gęstszy zapis ─────────────────────────────

const denseMemo = new Map<number, DenseWorlds>();
function denseFor(env: Env): DenseWorlds {
  let w = denseMemo.get(env.seed);
  if (!w) {
    w = denseWorlds(env.rng(STREAM_DENSE));
    denseMemo.set(env.seed, w);
  }
  return w;
}

const minutes = (v: number): string => `${fmtNum(v, 1)} min`;

const breakAssumption = breakAssumptionTask({
  id: '8.G3-z3',
  prompt: `Cztery godziny w Arenie. Liczba graczy wcale nie wpływa na klatkę (prawdziwe nachylenie to zero), ale oba sygnały zmieniają się płynnie: ich pamięć gaśnie po ok. ${fmtInt(TAU_PLAYERS)} i ${fmtInt(TAU_NOISE)} minutach. Znajdź **najrzadszy** zapis, przy którym zwykły test nachylenia daje fałszywy alarm w ponad ${fmtPct(DENSE_THRESHOLD)} światów.`,
  intro: `Każde ustawienie to ${fmtInt(DENSE_WORLDS)} światów z tymi samymi liczbami losowymi (rzadszy zapis to co któryś punkt gęstszego). Słupek pokazuje odsetek fałszywych alarmów, obok mediana DW.`,
  param: { id: 'krok', label: 'zapis co', values: [...INTERVALS], format: minutes },
  rates: (env) => denseFor(env).rate,
  threshold: DENSE_THRESHOLD,
  pick: 'largest',
  expected: 2,
  worlds: DENSE_WORLDS,
  rateName: 'fałszywe alarmy',
  readouts: (value, env) => {
    const k = INTERVALS.indexOf(value);
    return [
      { label: 'mediana DW reszt', text: fmtFixed(denseFor(env).medianDw[k], 2), value: denseFor(env).medianDw[k] },
      { label: 'punktów w czterech godzinach', text: fmtInt(pointsAt(value)), value: pointsAt(value) },
    ];
  },
  hints: [
    `Przy zapisie co ${minutes(INTERVALS[0])} odsetek jest bliski nominalnym ${fmtPct(ALPHA)}.`,
    'Gęstszy zapis to sąsiedzi bardziej do siebie podobni, więc DW spada.',
    `Przejście przez próg leży między zapisem co ${minutes(INTERVALS[1])} a co ${minutes(INTERVALS[2])}.`,
  ],
  explanation:
    'Gęstszy zapis tego samego, płynnie zmieniającego się procesu daje coraz więcej punktów, ale prawie tyle samo informacji: sąsiednie punkty są niemal kopiami. Wzór liczy każdy punkt jak niezależny, więc błąd nachylenia jest zbyt mały, fałszywe alarmy rosną, a DW spada. Więcej punktów to nie więcej informacji.',
});

// ───────────────────────────── wybór: DW między granicami ─────────────────────────────

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.G3-z4',
  title: 'Co mówi DW między granicami?',
  prompt: `DW = ${fmtFixed(DW_BETWEEN, 2)} przy ${fmtInt(N)} punktach i jednej cesze (tablica na poziomie ${fmtPct(ALPHA)}: dolna granica ${fmtFixed(DW_LOWER, 2)}, górna ${fmtFixed(DW_UPPER, 2)}). Co mówi test?`,
  options: [
    { id: 'nierozstrzyga', text: 'nie rozstrzyga: sprawdź korelogram albo policz dokładne p z symulacji', correct: true, why: `Tak: ${fmtFixed(DW_BETWEEN, 2)} leży między dolną (${fmtFixed(DW_LOWER, 2)}) a górną (${fmtFixed(DW_UPPER, 2)}) granicą, czyli w strefie „nie wiadomo”.` },
    { id: 'brak', text: `brak pamięci, bo wynik jest blisko ${fmtFixed(Math.round(DW_BETWEEN * 2) / 2, 1)}`, correct: false, why: `Kusi, bo ${fmtFixed(DW_BETWEEN, 2)} leży tuż przy górnej granicy ${fmtFixed(DW_UPPER, 2)}. Ale brak dowodu pamięci zaczyna się dopiero powyżej ${fmtFixed(DW_UPPER, 2)}, a ten wynik jej nie przekroczył.` },
    { id: 'dodatnia', text: 'pamięć dodatnia, bo DW jest poniżej 2', correct: false, why: `Kusi, bo ${fmtFixed(DW_BETWEEN, 2)} jest poniżej ${fmtFixed(DW_NO_MEMORY, 0)}. Ale świat bez pamięci też często daje DW poniżej ${fmtFixed(DW_NO_MEMORY, 0)} (przy ${fmtInt(N)} punktach skacze typowo o ${fmtFixed(DW_SD, 2)}), a potwierdzenie pamięci dodatniej wymaga wyniku poniżej dolnej granicy ${fmtFixed(DW_LOWER, 2)}.` },
    { id: 'naprzemiennosc', text: 'naprzemienność reszt, bo liczba się zmienia', correct: false, why: `Kusi, bo „DW różni się od wzorcowego ${fmtFixed(DW_NO_MEMORY, 0)}”. Ale naprzemienność potwierdza dopiero DW powyżej ${fmtFixed(4 - DW_LOWER, 2)} (cztery minus dolna granica), a ${fmtFixed(DW_BETWEEN, 2)} leży po drugiej stronie dwójki.` },
  ],
  hints: ['Gdzie leżą dwie granice z tablicy i gdzie jest wynik?', 'Co oznacza obszar między granicami?', 'Pasek z kroku „Odczyt z tablicy”: strefa między dolną a górną granicą jest szara.'],
  explanation: 'Dokładny rozkład DW zależy od wartości cechy, więc tablica podaje dwie granice. Między nimi test uczciwie mówi „nie wiem”; wtedy sprawdza się korelogram reszt albo wartość p z symulacji.',
  samples: { correct: ['nierozstrzyga'], wrong: ['brak'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.G3-z1', '8.G3-z2', '8.G3-z3', '8.G3-z4'];
