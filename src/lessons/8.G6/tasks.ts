/**
 * Lekcja 8.G6 — zadania: trzy stałe (fabryki szablonu karty) + predykcja „skok 2 razy większy”.
 * Liczby z danych zadań liczone tutaj z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, PredictTask, Task } from '../../engine/types';
import { median } from '../../stats/describe';
import { cusumTest, pettittTest } from '../../stats/htest';
import { cusumPath } from '../../stats/timeseries';
import {
  ALPHA,
  BIG_FACTOR,
  DATE_LEVEL,
  DIGITS_GROUP,
  RESAMPLES,
  WORLD,
  dateRange,
  lessonData,
  numbersOf,
  runWorlds,
  shareNear,
  worldSeries,
  type WorldsSummary,
} from './model';
import { demoScene } from './scene';

const v1 = (v: number): string => fmtFixed(v, 1);
const g3 = (v: number): string => fmtFixed(v, DIGITS_GROUP);
const MAIN = numbersOf(lessonData().x);

// ───────────────────────────── stałe 1: wierzchołek ręcznie ─────────────────────────────

export const Z1 = [21, 22, 21, 22, 20, 19, 20, 19];
const z1Path = Array.from(cusumPath(Z1).path);
const z1Mean = Z1.reduce((a, b) => a + b, 0) / Z1.length;
const z1Result = cusumTest(Z1);
const z1Peak = Number(z1Result.steps.find((s) => s.key === 'maxAbs')?.value);
const z1Day = Number(z1Result.steps.find((s) => s.key === 'changeIndex')?.value) + 1;
const z1Pett = pettittTest(Z1);
/** Pomyłki: odchylenia od okrągłych 20 ms zamiast od średniej; suma samych wartości; największe pojedyncze odchylenie. */
const ROUND_MS = 20;
const z1From20 = Math.max(...Z1.map((_, k) => Z1.slice(0, k + 1).reduce((a, v) => a + v - ROUND_MS, 0)));
const z1RawSum = Z1.slice(0, z1Day).reduce((a, b) => a + b, 0);
const z1MaxDev = Math.max(...Z1.map((v) => Math.abs(v - z1Mean)));

const byHand = byHandTask({
  id: '8.G6-z1',
  title: 'Wierzchołek sumy ręcznie',
  prompt: `Średni czas klatki z ${fmtInt(Z1.length)} kolejnych dni (ms): ${Z1.map((v) => fmtNum(v)).join('; ')}. **Po którym dniu suma skumulowana ma wierzchołek i ile on wynosi?** Wpisz wysokość wierzchołka.`,
  result: z1Result,
  answer: z1Peak,
  digits: 1,
  tolerance: 0.05,
  unit: 'ms',
  solution: [
    `średnia = suma / liczba dni = ${fmtNum(Z1.reduce((a, b) => a + b, 0))} / ${fmtInt(Z1.length)} = ${fmtNum(z1Mean)}`,
    `Odchylenia od średniej: ${Z1.map((v) => v1(v - z1Mean)).join('; ')}.`,
    `Sumy skumulowane: ${z1Path.map((v) => v1(v)).join('; ')}.`,
    `Wierzchołek: ${v1(z1Peak)} po dniu ${fmtInt(z1Day)} — tam kończą się dni wolniejsze od średniej.`,
  ],
  mistakes: [
    { value: z1From20, message: `To sumy odchyleń od okrągłych ${fmtInt(ROUND_MS)} ms. Odejmuj średnią całego okresu, nie wygodną liczbę.` },
    { value: z1MaxDev, message: 'To największe pojedyncze odchylenie. Wierzchołek to największa SUMA odchyleń narastająco.' },
    { value: z1RawSum, message: 'To suma samych wartości z pierwszych dni. Najpierw odejmij od każdej średnią.' },
  ],
  hints: ['Najpierw policz średnią wszystkich dni.', `Dodawaj odchylenia od średniej po kolei: ${z1Path.slice(0, 2).map(v1).join('; ')}; …`, `Sumy: ${z1Path.map(v1).join('; ')} — największa ${v1(z1Peak)} po dniu ${fmtInt(z1Day)}.`],
  explanation: `Daszek rośnie przez ${fmtInt(z1Day)} dni wolniejszych od średniej i spada przez resztę. Pettitt na tych ${fmtInt(Z1.length)} dniach: K = ${fmtInt(z1Pett.statistic)}, p = ${fmtFixed(z1Pett.pValue, 2)} — przy tak krótkim szeregu nawet wyraźny daszek nie wystarcza do alarmu.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const MINUTES = 24 * 60;
const TINY_P = 1e-6;

const findError = findErrorTask({
  id: '8.G6-z2',
  context: `Notatka analityka o cichym hotfixie (${fmtInt(MAIN.n)} dziennych średnich czasu klatki w Arenie).`,
  segments: [
    { text: `Pettitt wskazał dzień ${fmtInt(MAIN.pettDay)}, więc hotfix wszedł właśnie tego dnia.`, isError: true, why: 'Data z testu to oszacowanie z niepewnością kilku dni. Podaj zakres i potwierdź dzień w logach wdrożeń.' },
    { text: `Wartość p policzyłem z tasowania kolejności dni, ${fmtInt(RESAMPLES)} tasowań.`, isError: false, why: 'Dobrze, o ile dni nie mają pamięci — wtedy kolejność dni jest wymienialna.' },
    {
      text: `Ten sam test na minutach z jednego dnia (${fmtInt(MINUTES)} punktów) dał p < ${fmtNum(TINY_P, 6)} dla zmiany wczesnym popołudniem.`,
      isError: true,
      why: 'Sąsiednie minuty mają silną autokorelację, więc tasowanie pojedynczych minut przesadza z pewnością. Tasuj bloki albo licz na dłuższych odcinkach (zob. 8.G2).',
    },
    { text: `Obok daty podałem różnicę średnich ${g3(MAIN.split.diff)} ms.`, isError: false, why: 'Dobrze: data bez wielkości zmiany nie mówi, czy zmiana ma znaczenie.' },
  ],
  correctReasoning: `Poziom się zmienił, najpewniej po dniu ${fmtInt(MAIN.pettDay)}, ale z niepewnością kilku dni — dzień potwierdzamy w logach. Na minutach z jednego dnia tasowanie pojedynczych punktów łamie założenie niezależności, więc tamto p jest dużo za małe.`,
  hints: ['Co mówi data z testu: jeden dzień czy przedział?', 'Czy sąsiednie minuty są wymienialne?', 'Błędne są zdania o dacie hotfixu i o minutach: datę podaj z zakresem i sprawdź w logach, minuty tasuj blokami.'],
  explanation: 'Dwa typowe skróty: czytanie wskazanego dnia jako pewnej daty i tasowanie punktów, które mają pamięć.',
});

// ───────────────────────────── stałe 3: złam „skok, nie trend” ─────────────────────────────

export const T_VALUES = [0, 0.5, 1, 1.5, 2];
export const TREND_WORLDS = 1000;
export const TREND_THRESHOLD = 0.5;
const STREAM_TREND = 31;

interface TrendRates {
  pett: number[];
  cusum: number[];
  midDay: number[];
}
const trendMemo = new Map<number, TrendRates>();
/** Szeregi bez skoku, ze spadkiem o T ms przez cały okres; ten sam szum dla każdego T (wspólne liczby losowe). */
export function trendRates(env: Env, worlds = TREND_WORLDS): TrendRates {
  const hit = worlds === TREND_WORLDS ? trendMemo.get(env.seed) : undefined;
  if (hit) return hit;
  const rng = env.rng(STREAM_TREND);
  const n = WORLD.n;
  const pett = T_VALUES.map(() => 0);
  const cus = T_VALUES.map(() => 0);
  const days: number[][] = T_VALUES.map(() => []);
  for (let w = 0; w < worlds; w++) {
    const base = worldSeries({ ...WORLD, step: 0 }, rng);
    T_VALUES.forEach((T, k) => {
      const xs = base.map((v, t) => v - (T * t) / (n - 1));
      const p = pettittTest(xs);
      if (p.pValue < ALPHA) pett[k]++;
      if (cusumTest(xs).pValue < ALPHA) cus[k]++;
      days[k].push(Number(p.steps.find((s) => s.key === 'changeIndex')?.value) + 1);
    });
  }
  const out = { pett: pett.map((c) => c / worlds), cusum: cus.map((c) => c / worlds), midDay: days.map((d) => median(d)) };
  if (worlds === TREND_WORLDS) trendMemo.set(env.seed, out);
  return out;
}

const tText = (v: number): string => `${fmtNum(v, 1)} ms`;
const T_ANSWER = 1;

const breakAssumption = breakAssumptionTask({
  id: '8.G6-z3',
  title: 'Złam „skok, nie trend”',
  prompt: `${fmtInt(WORLD.n)} dni **bez żadnego skoku**: czas klatki spada równo o T ms przez cały okres, szum dnia ${fmtNum(WORLD.noise)} ms. Znajdź **najmniejsze** T, przy którym test Pettitta „wykrywa punkt zmiany” w ponad ${fmtPct(TREND_THRESHOLD)} szeregów.`,
  param: { id: 'T', label: 'spadek przez cały okres (T)', values: T_VALUES, format: tText, help: 'O tyle ms szybszy jest ostatni dzień od pierwszego, równo po drodze.' },
  rates: (env) => trendRates(env).pett,
  threshold: TREND_THRESHOLD,
  pick: 'smallest',
  expected: T_ANSWER,
  worlds: TREND_WORLDS,
  rateName: 'alarmy Pettitta',
  readouts: (value, env) => {
    const k = T_VALUES.indexOf(value);
    const r = trendRates(env);
    return [
      { label: 'alarmy CUSUM', text: fmtPct(r.cusum[k], 1), value: r.cusum[k] },
      { label: 'mediana wskazanego dnia', text: fmtNum(r.midDay[k], 1), value: r.midDay[k] },
    ];
  },
  hints: [
    `Przy T = 0 odsetek jest bliski nominalnym ${fmtPct(ALPHA)} albo niższy.`,
    'Równy spadek też sprawia, że dni „przed” są zwykle wolniejsze od dni „po” — przy każdym podziale.',
    `Przejście przez próg leży między ${tText(T_VALUES[1])} a ${tText(T_VALUES[2])}.`,
  ],
  explanation: 'Wskazany dzień leży wtedy zwykle w środku okresu: test nie odróżnia powolnego spadku od skoku. Obejrzyj sumę skumulowaną — przy trendzie to łagodny łuk, przy skoku ostry daszek — a kierunek zbadaj testem Manna–Kendalla (zob. 8.G4).',
});

// ───────────────────────────── predykcja: skok 2 razy większy ─────────────────────────────

const Z4_WORLDS = 3000;
const STREAM_Z4 = 41;
interface Z4State {
  xs: number[];
  one: WorldsSummary;
  two: WorldsSummary;
}
const z4Memo = new Map<number, Z4State>();
function z4State(env: Env): Z4State {
  let s = z4Memo.get(env.seed);
  if (!s) {
    const r = env.rng(STREAM_Z4);
    const a = r.fork();
    const b = r.fork();
    const c = r.fork();
    const step = MAIN.split.diff;
    s = { xs: worldSeries({ ...WORLD, step: BIG_FACTOR * step }, c), one: runWorlds({ ...WORLD, step }, a, Z4_WORLDS), two: runWorlds({ ...WORLD, step: BIG_FACTOR * step }, b, Z4_WORLDS) };
    z4Memo.set(env.seed, s);
  }
  return s;
}

export const Z4_TRUTH = 'wezej';
const predictBigger: PredictTask = {
  kind: 'predykcja',
  id: '8.G6-z4',
  title: `Skok ${krotnie(BIG_FACTOR)} większy`,
  prompt: `Ten sam mechanizm i ten sam szum dnia, ale skok ${krotnie(BIG_FACTOR)} większy: ${g3(BIG_FACTOR * MAIN.split.diff)} ms zamiast ${g3(MAIN.split.diff)} ms. **Jak zmieni się zakres dni, w którym Pettitt wskazuje datę zmiany?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'wezej', text: 'Zwęzi się — wskazania skupią się bliżej prawdziwego dnia.' },
      { id: 'bez', text: 'Bez zmian — data to data.' },
      { id: 'szerzej', text: 'Poszerzy się — większy skok to większy bałagan.' },
    ],
  },
  hints: ['Porównaj wielkość skoku z szumem jednego dnia.', 'Większy skok to ostrzejszy daszek sumy skumulowanej.', 'Przy ostrym daszku sąsiednie dni przestają wyglądać podobnie, więc wskazania rzadziej uciekają o kilka dni.'],
  explanation: 'Niepewność daty zależy od tego, jak duży jest skok w porównaniu z szumem dnia: im większy, tym węższy zakres wskazań.',
  reveal: (answer, state) => {
    const s = state as Z4State;
    const truth = WORLD.lastBefore;
    const r1 = dateRange(s.one.counts);
    const r2 = dateRange(s.two.counts);
    const ok = answer === Z4_TRUTH;
    const facts = `Przy skoku ${g3(MAIN.split.diff)} ms środkowe ${fmtPct(DATE_LEVEL)} wskazań to dni ${fmtInt(r1.lo)}–${fmtInt(r1.hi)}, przy ${g3(BIG_FACTOR * MAIN.split.diff)} ms — dni ${fmtInt(r2.lo)}–${fmtInt(r2.hi)}; dokładnie dzień ${fmtInt(truth)} w ${fmtPct(shareNear(s.two.counts, truth, 0))} światów, najwyżej dzień od niego w ${fmtPct(shareNear(s.two.counts, truth, 1))}.`;
    return {
      truthText: 'zwęzi się',
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? `Tak. ${facts}` : answer === 'bez' ? `Data z testu to oszacowanie — jego niepewność zależy od skoku. ${facts}` : `Większy skok to ostrzejszy daszek, nie bałagan. ${facts}`,
    };
  },
  demo: {
    params: [],
    init: (env: Env) => z4State(env),
    view: (s: Z4State) => demoScene(s.xs, { area: SCENE_AREA.zadania, counts: s.two.counts, truth: WORLD.lastBefore, caption: `Przykładowy szereg ze skokiem ${krotnie(BIG_FACTOR)} większym; na dole wskazania dnia w ${fmtInt(Z4_WORLDS)} takich światach.` }),
  },
  samples: { correct: Z4_TRUTH, wrong: 'bez' },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictBigger];
export const TASK_ORDER = ['8.G6-z1', '8.G6-z2', '8.G6-z3', '8.G6-z4'];
