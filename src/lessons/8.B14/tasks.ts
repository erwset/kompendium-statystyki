/**
 * Lekcja 8.B14 — zadania: trzy stałe (fabryki szablonu karty): policz F ręcznie, znajdź błąd w notatce, złam założenie
 * (sesje z przycięciami a test F); czwarte — wybór testu dla czasów ładowania. Liczby z danych zadań liczone z tych samych stałych.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, Task } from '../../engine/types';
import { fQuantile } from '../../stats/dist';
import { fTestVariances, welchTTest } from '../../stats/htest';
import { ALPHA, AFTER, BEFORE, STREAM_STUTTER, STUTTER_FACTOR, STUTTER_PERCENTS, STUTTER_WORLDS, WORLD_MEAN, WORLD_N, WORLD_SD, groupStats, leveneOf, stutterWorlds } from './model';

const list = (xs: readonly number[]): string => xs.map((x) => fmtFixed(x, 1)).join('; ');
const plus = (xs: readonly number[]): string => xs.map((x) => fmtNum(x, 2)).join(' + ');

// ───────────────────────────── stałe 1: policz F ręcznie ─────────────────────────────

const Z1_BEFORE = [12.0, 12.3, 12.5, 12.7, 13.0];
const Z1_AFTER = [11.0, 11.9, 12.5, 13.1, 14.0];
const z1Result = fTestVariances(Z1_BEFORE, Z1_AFTER);
const z1A = groupStats(Z1_BEFORE);
const z1B = groupStats(Z1_AFTER);
const z1Sq = (xs: readonly number[], m: number): number[] => xs.map((x) => (x - m) ** 2);
const z1Df = Z1_BEFORE.length - 1;
const z1Hi = fQuantile(1 - ALPHA / 2, z1Df, Z1_AFTER.length - 1);

const byHand = byHandTask({
  id: '8.B14-z1',
  prompt: `Przed: ${list(Z1_BEFORE)} ms. Po: ${list(Z1_AFTER)} ms. Policz F = wariancja po / wariancja przed.`,
  result: z1Result,
  digits: 1,
  tolerance: 0.05,
  solution: [
    `Średnie: przed ${fmtNum(z1A.mean, 1)}, po ${fmtNum(z1B.mean, 1)} ms.`,
    `Suma kwadratów odchyleń przed = ${plus(z1Sq(Z1_BEFORE, z1A.mean))} = ${fmtNum(z1A.ss, 2)}; po = ${plus(z1Sq(Z1_AFTER, z1B.mean))} = ${fmtNum(z1B.ss, 2)}.`,
    `Wariancja przed = ${fmtNum(z1A.ss, 2)} / ${fmtInt(z1Df)} = ${fmtFixed(z1A.variance, 3)}; po = ${fmtNum(z1B.ss, 2)} / ${fmtInt(z1Df)} = ${fmtFixed(z1B.variance, 3)}.`,
    `F = ${fmtFixed(z1B.variance, 3)} / ${fmtFixed(z1A.variance, 3)} = ${fmtFixed(z1Result.statistic, 1)}.`,
  ],
  mistakes: [
    { value: z1B.sd / z1A.sd, message: 'To stosunek odchyleń, nie wariancji. Wariancja to odchylenie podniesione do kwadratu, więc iloraz wariancji jest kwadratem ilorazu odchyleń.' },
    { value: z1A.variance / z1B.variance, message: 'Dzielisz w złą stronę: F to wariancja grupy „po” przez wariancję grupy „przed”.' },
    { value: z1B.variance, message: 'To sama wariancja grupy „po”. F to iloraz dwóch wariancji — brakuje dzielenia przez wariancję grupy „przed”.' },
  ],
  hints: [
    'Wariancja to suma kwadratów odchyleń od średniej podzielona przez (liczba sesji − 1).',
    `Suma kwadratów odchyleń przed wynosi ${fmtNum(z1A.ss, 2)}, po ${fmtNum(z1B.ss, 2)}. Każdą podziel przez ${fmtInt(z1Df)} i dopiero wtedy podziel jedną wariancję przez drugą.`,
    `F = ${fmtFixed(z1B.variance, 3)} / ${fmtFixed(z1A.variance, 3)} = ${fmtFixed(z1Result.statistic, 1)}`,
  ],
  explanation: `Przy ${fmtInt(z1Df)} i ${fmtInt(Z1_AFTER.length - 1)} stopniach swobody granica ${fmtPct(ALPHA)} (dwustronnie) to ${fmtFixed(z1Hi, 1)}, więc nawet F = ${fmtFixed(z1Result.statistic, 1)} to za mało przy ${fmtInt(Z1_BEFORE.length)} sesjach w grupie: p = ${fmtFixed(z1Result.pValue, 3)}. Gdyby w obu grupach dzielić przez liczbę sesji (${fmtInt(Z1_BEFORE.length)}) zamiast przez ${fmtInt(z1Df)}, wyszłoby to samo F — przy równych liczebnościach dzielnik się skraca.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const dataWelch = welchTTest(BEFORE, AFTER);
const dataF = fTestVariances(BEFORE, AFTER);
const dataBf = leveneOf({ before: [...BEFORE], after: [...AFTER] }, 'median');
const sdA = groupStats(BEFORE).sd;
const sdB = groupStats(AFTER).sd;

const findError = findErrorTask({
  id: '8.B14-z2',
  context: `Notatka analityka po zmianie streamingu tekstur w Holu (czas klatki sesji, ${fmtInt(BEFORE.length)} + ${fmtInt(AFTER.length)} sesji).`,
  segments: [
    {
      text: `Średnia bez zmian (Welch p = ${fmtFixed(dataWelch.pValue, 2)}), więc stabilność też bez zmian.`,
      isError: true,
      why: `Średnia mówi o środku, nie o rozrzucie. Obie grupy mają tę samą średnią, a odchylenie wzrosło z ${fmtFixed(sdA, 2)} do ${fmtFixed(sdB, 2)} ms.`,
    },
    {
      text: `Test F: p = ${fmtFixed(dataF.pValue, 3)} — rozrzut wzrósł. Dane mają pojedyncze sesje z przycięciami, ale F to wytrzyma.`,
      isError: true,
      why: 'Test F zakłada dzwon i jest najczulszy na pojedyncze sesje z przycięciami: jedna taka sesja potrafi wielokrotnie podnieść odsetek fałszywych alarmów, więc „F to wytrzyma” jest błędem.',
    },
    { text: `Dla pewności liczę Browna–Forsythe’a: p = ${fmtFixed(dataBf.pValue, 3)}.`, isError: false, why: 'Dobrze: ten test nie zakłada dzwonu, a środkiem grupy jest mediana, która nie ucieka w ogon.' },
    {
      text: 'Skoro rozrzuty różne, do porównania średnich biorę Welcha — a gdyby były równe, Studenta.',
      isError: true,
      why: 'Pierwsza część jest dobra, druga nie: test rozrzutów nie powinien wybierać testu średnich. Do porównania średnich zawsze Welch (zob. 8.B4).',
    },
  ],
  correctReasoning: `Średnia nie mówi nic o rozrzucie — to osobna metryka. Test F wymaga dzwonu i przy sesjach z przycięciami jego p nic nie znaczy; Brown–Forsythe (p = ${fmtFixed(dataBf.pValue, 3)}) tego nie wymaga. Do porównania średnich zawsze Welch, bez wstępnego testu rozrzutów.`,
  hints: [
    'Czy średnia mówi coś o rozrzucie sesji?',
    'Co zakłada rozkład F i co robi z wariancją pojedyncza sesja z przycięciem?',
    'Błędne są zdania pierwsze, drugie i czwarte (druga połowa).',
  ],
  explanation: 'Trzy skróty: „średnia bez zmian, więc wszystko bez zmian”, „F wytrzyma wartości odstające” i „wstępny test rozrzutów wybiera test średnich”. Poprawne jest tylko sięgnięcie po Browna–Forsythe’a.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const fMemo = new Map<number, number[]>();
const bfMemo = new Map<string, number>();
/** Odsetki alarmów testu F dla każdego udziału przycięć (te same liczby losowe dla wszystkich udziałów). */
function fRates(env: Env): number[] {
  let w = fMemo.get(env.seed);
  if (!w) {
    w = stutterWorlds(env.rng(STREAM_STUTTER), STUTTER_WORLDS, STUTTER_PERCENTS, ['f']).map((r) => r.f);
    fMemo.set(env.seed, w);
  }
  return w;
}
/** Odsetek alarmów Browna–Forsythe’a przy jednym udziale — na tych samych światach co test F (liczony przy pierwszym odczycie). */
function bfRate(env: Env, share: number): number {
  const key = `${env.seed}/${share}`;
  let v = bfMemo.get(key);
  if (v === undefined) {
    v = stutterWorlds(env.rng(STREAM_STUTTER), STUTTER_WORLDS, [share], ['bf'])[0].bf;
    bfMemo.set(key, v);
  }
  return v;
}

export const Z3_THRESHOLD = 0.25;
export const Z3_EXPECTED = 1;

const breakAssumption = breakAssumptionTask({
  id: '8.B14-z3',
  prompt: `Świat bez efektu: obie grupy po ${fmtInt(WORLD_N)} sesji z dzwonu (średnia ${fmtNum(WORLD_MEAN, 1)} ms, odchylenie ${fmtNum(WORLD_SD, 1)} ms), rozrzuty naprawdę równe. Część sesji ma przycięcia (czas razy ${fmtNum(STUTTER_FACTOR, 1)}). Znajdź **najmniejszy** udział sesji z przycięciami, przy którym test F ogłasza fałszywy alarm w ponad ${fmtPct(Z3_THRESHOLD)} światów.`,
  param: { id: 'share', label: 'udział sesji z przycięciami (%)', values: STUTTER_PERCENTS, format: (v) => `${fmtNum(v, 1)}%` },
  rates: fRates,
  threshold: Z3_THRESHOLD,
  pick: 'smallest',
  expected: Z3_EXPECTED,
  worlds: STUTTER_WORLDS,
  rateName: 'fałszywe alarmy testu F',
  readouts: (value, env) => {
    const bf = bfRate(env, value);
    return [{ label: 'alarmy Browna–Forsythe’a (ten sam udział)', text: fmtPct(bf, 1), value: bf }];
  },
  hints: [
    `Przy udziale ${fmtNum(STUTTER_PERCENTS[0], 1)}% założenie dzwonu jest spełnione, więc odsetek jest bliski nominalnych ${fmtPct(ALPHA)}.`,
    'Wystarczy jedna sesja z przycięciem w jednej grupie; im większy udział, tym więcej światów ją zawiera.',
    `Przejście przez próg leży między ${fmtNum(STUTTER_PERCENTS[2], 1)}% a ${fmtNum(STUTTER_PERCENTS[3], 1)}%.`,
  ],
  explanation: `Wariancja podnosi odchyłki do kwadratu, więc jedna sesja z przycięciem wystarcza, żeby iloraz wariancji wyszedł poza granice rozkładu F. Odsetek rośnie z udziałem, bo coraz więcej światów zawiera taką sesję. Odczyt obok pokazuje Browna–Forsythe’a: zostaje w pobliżu nominalnych ${fmtPct(ALPHA)} przy każdym ustawieniu.`,
});

// ───────────────────────────── wybór: który test dla czasów ładowania ─────────────────────────────

const N_LOAD = 40;

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.B14-z4',
  title: 'Który test dla czasów ładowania?',
  prompt: `Czasy ładowania mają długi prawy ogon. Masz ${fmtInt(N_LOAD)} sesji przed i ${fmtInt(N_LOAD)} po. Pytanie: czy rozrzut czasów ładowania się zmienił. Który test wybierasz?`,
  options: [
    { id: 'f', text: 'test F dla dwóch wariancji', correct: false, why: 'Kusi, bo to „klasyczny test wariancji”. Ale wymaga dzwonu, a przy długim prawym ogonie pojedyncze długie sesje rozdymają wariancję i test alarmuje wielokrotnie za często.' },
    { id: 'lev', text: 'test Levene’a z odległościami od średniej', correct: false, why: 'Kusi, bo „jest odporny”. Ale środkiem grupy jest średnia, a ta przy długim prawym ogonie ucieka w ogon (zależnie od próby), więc odsetek fałszywych alarmów wyraźnie przekracza nominalny.' },
    { id: 'bf', text: 'test Browna–Forsythe’a (odległości od mediany)', correct: true, why: 'Tak: mediana nie ucieka w ogon, więc odległości od niej nie są zawyżane losowo, a test nie zakłada dzwonu. Odsetek fałszywych alarmów zostaje blisko nominalnego.' },
    { id: 'mw', text: 'test Manna–Whitneya', correct: false, why: 'Kusi, bo działa na rangach i ogon mu nie przeszkadza. Ale odpowiada na inne pytanie: czy jedna grupa jest „zwykle większa”. Przy tym samym środku i różnym rozrzucie może nie zobaczyć żadnej różnicy.' },
  ],
  hints: ['Zastanów się, jakie to dane: symetryczne czy skośne.', 'W rozkładzie z długim prawym ogonem średnia jest przesunięta w stronę ogona, a mediana nie.', 'Szukaj testu rozrzutu, w którym środkiem grupy jest wartość odporna na ogon.'],
  explanation: 'Pytanie dotyczy rozrzutu, więc odpada Mann–Whitney. Spośród trzech testów rozrzutu F wymaga dzwonu, a Levene ze średnią zawodzi przy skośności; zostaje wariant z medianą.',
  samples: { correct: ['bf'], wrong: ['f'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.B14-z1', '8.B14-z2', '8.B14-z3', '8.B14-z4'];
