/**
 * Lekcja 8.H3 — zadania: trzy stałe (fabryki szablonu karty: policz ręcznie w Tunelu, znajdź błąd w notatce,
 * złam stałą intensywność) oraz wybór: co wolno napisać o zakresie. Liczby z danych zadań liczone tutaj.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Task } from '../../engine/types';
import { makeResult } from '../../stats/htest';
import {
  BALL_1,
  ENVELOPE_SIMS,
  NORTH_ENV_SIMS,
  NORTH_SHARES,
  NORTH_SPLIT,
  NORTH_WORLDS,
  BIG_FROM,
  N,
  RADII,
  TABLE_GAPS,
  R_FOCUS,
  R_MAX,
  SPREADS,
  SPREAD_REF,
  STREAM_NORTH,
  TUNEL,
  TUNEL_N,
  TUNEL_PAIRS,
  TUNEL_VOLUME,
  northWorlds,
} from './model';

const rd = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const ball3 = rd(BALL_1, 3);
const MIN_TABLE_GAP = Math.min(...TABLE_GAPS);

// ───────────────────────────── stałe 1: policz ręcznie (Tunel) ─────────────────────────────

const tunelDims = [0, 1, 2].map((k) => fmtInt(TUNEL.max[k] - TUNEL.min[k])).join(' × ');
const tp = TUNEL_PAIRS.length;
const ordered = 2 * tp;
const tK = (TUNEL_VOLUME * ordered) / (TUNEL_N * (TUNEL_N - 1));
const tRatio = tK / BALL_1;
const tL = Math.cbrt(tRatio);
const tResult = makeResult({ test: 'ripley-l-tunel', name: 'L(r) − r w Tunelu', statistic: tL - R_FOCUS, statisticName: 'L − r', pValue: NaN, alternative: 'greater' });
// pomyłki liczone tą samą drogą: pary liczone raz, brak pierwiastka sześciennego, K zamiast L
const onceL = Math.cbrt((TUNEL_VOLUME * tp) / (TUNEL_N * (TUNEL_N - 1)) / BALL_1);
const tK2 = rd(tK, 1);
const tRatio3 = rd(tK2 / ball3, 3);
const tL3 = rd(Math.cbrt(tRatio3), 3);

const byHand = byHandTask({
  id: '8.H3-z1',
  title: 'L − r w Tunelu',
  prompt: `W Tunelu (${tunelDims} m = ${fmtInt(TUNEL_VOLUME)} m³) leży ${fmtInt(TUNEL_N)} przycięć. Pary bliżej niż ${fmtNum(R_FOCUS)} m: ${TUNEL_PAIRS.map((p) => `(${fmtInt(p.a)}, ${fmtInt(p.b)}) ${fmtFixed(p.d, 2)} m`).join(', ')}; reszta dalej. Policz L(${fmtNum(R_FOCUS)}) − ${fmtNum(R_FOCUS)} bez poprawki brzegowej. Podaj w metrach.`,
  result: tResult,
  digits: 2,
  tolerance: 0.02,
  unit: 'm',
  solution: [
    `Uporządkowane pary = 2 × ${fmtInt(tp)} = ${fmtInt(ordered)} (każda para liczy się dwa razy, raz dla każdego końca).`,
    `K = objętość × uporządkowane pary / (liczba przycięć × (liczba przycięć − 1)) = ${fmtInt(TUNEL_VOLUME)} × ${fmtInt(ordered)} / ${fmtInt(TUNEL_N * (TUNEL_N - 1))} = ${fmtFixed(tK2, 1)} m³.`,
    `K / objętość kuli = ${fmtFixed(tK2, 1)} / ${fmtFixed(ball3, 3)} = ${fmtFixed(tRatio3, 3)}.`,
    `L = pierwiastek sześcienny z ${fmtFixed(tRatio3, 3)} = ${fmtFixed(tL3, 3)}.`,
    `L − r = ${fmtFixed(tL3, 3)} − ${fmtNum(R_FOCUS)} = ${fmtFixed(rd(tL3 - R_FOCUS, 3), 3)} m, czyli ok. ${fmtFixed(tL - R_FOCUS, 2)} m.`,
  ],
  mistakes: [
    { value: onceL - R_FOCUS, message: 'Każda para to dwóch sąsiadów: pierwszy leży w kuli drugiego i odwrotnie. Do sumy wchodzą uporządkowane pary, więc każdą liczymy dwa razy.' },
    { value: tRatio - R_FOCUS, message: 'Brakuje pierwiastka sześciennego. K / objętość kuli to jeszcze sześcian promienia; promień dostajemy dopiero po pierwiastku.' },
    { value: tK - R_FOCUS, message: 'To K bez przeliczenia na L: od liczby w m³ odjęto promień w metrach. L(r) − r porównuje promienie, a nie objętości.' },
  ],
  hints: [
    'Zastanów się, ile razy każda para wchodzi do sumy i czym jest K, zanim przejdziesz do L.',
    `Uporządkowanych par jest ${fmtInt(ordered)}, więc K = ${fmtFixed(tK2, 1)} m³; zostaje zamiana K na L.`,
    `L − r = pierwiastek sześcienny z (${fmtFixed(tK2, 1)} / ${fmtFixed(ball3, 3)}) − ${fmtNum(R_FOCUS)} = ${fmtFixed(tL3, 3)} − ${fmtNum(R_FOCUS)} = ${fmtFixed(rd(tL3 - R_FOCUS, 3), 3)}.`,
  ],
  explanation: `Trzy pary z ${fmtInt((TUNEL_N * (TUNEL_N - 1)) / 2)} możliwych leżą bliżej niż ${fmtNum(R_FOCUS)} m, więc kula ${fmtNum(R_FOCUS)} m zawiera średnio więcej sąsiadów niż przy przypadku (L − r nad zerem). Przy ${fmtInt(TUNEL_N)} punktach to ćwiczenie z rachunku, nie wniosek: nie da się tu zbudować rozsądnej koperty, a wąski tunel to głównie ściany.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const findError = findErrorTask({
  id: '8.H3-z2',
  context: `Notatka analityka po policzeniu funkcji K dla ${fmtInt(N)} przycięć w Warsztacie.`,
  segments: [
    {
      text: `Przy ${fmtNum(R_MAX)} m L − r spadło pod pas, więc przycięcia się odpychają — to drugie, osobne odkrycie.`,
      isError: true,
      why: `To nie osobne odkrycie, tylko druga strona skupiania. Prawie wszystkie przycięcia siedzą w skupiskach przy stołach oddalonych o ${fmtNum(MIN_TABLE_GAP, 1)} m i więcej, a między skupiskami jest pusto. Liczba wszystkich par jest stała, więc nadwyżkę par bliskich „spłaca” niedobór par na odległość ok. ${fmtNum(R_MAX)} m. Nie ma tu też przypadku: takie dane schodzą pod pas przy dużym promieniu niemal za każdym razem.`,
    },
    { text: `Kopertę liczyłem z ${fmtInt(ENVELOPE_SIMS)} rozsiań ${fmtInt(N)} punktów w tej samej bryle.`, isError: false, why: 'Dobrze: ta sama bryła i ta sama liczba punktów dają te same ściany i tę samą gęstość, więc porównanie jest uczciwe.' },
    {
      text: `Szczyt jest przy ${fmtNum(R_FOCUS)} m, czyli skupiska mają promień ${fmtNum(R_FOCUS)} m.`,
      isError: true,
      why: `Szczyt nie jest rozmiarem skupiska: przy rozrzucie skupisk ${SPREADS.map((s) => fmtNum(s, 1)).join(' / ')} m szczyt wypada średnio przy ok. ${SPREAD_REF.peakR.map((v) => fmtNum(v, 2)).join(' / ')} m, a jego wysokość spada z ok. ${fmtFixed(SPREAD_REF.peakValue[0], 2)} do ok. ${fmtFixed(SPREAD_REF.peakValue[2], 2)} m. Skalę czyta się z zakresu nad kopertą.`,
    },
    { text: `Promienie od ${fmtNum(RADII[0], 2)} do ${fmtNum(R_MAX)} m wybrałem przed policzeniem krzywej.`, isError: false, why: 'Dobrze: promienie ustalone z góry nie dają okazji do szukania „ładnego” wyniku po fakcie.' },
  ],
  correctReasoning: `Zejście pod pas przy dużym promieniu wynika ze skupiania: oddzielone skupiska zostawiają mało par na odległość kilku metrów, więc to nie dowód odpychania. Szczyt krzywej nie mówi o rozmiarze skupiska — liczy się zakres promieni nad kopertą. Kopertę z tej samej bryły i promienie ustalone z góry są w porządku.`,
  hints: [
    `Ile par przycięć leży w odległości ok. ${fmtNum(R_MAX)} m, gdy prawie wszystkie siedzą w kilku skupiskach oddalonych od siebie?`,
    'Zastanów się, co mówi sam szczyt krzywej o rozmiarze skupiska.',
    'Błędne są zdania o promieniu, przy którym krzywa jest pod pasem, i o szczycie jako promieniu skupiska.',
  ],
  explanation: 'Dwa typowe skróty: czytanie zejścia pod pas jako osobnego zjawiska (a to skutek skupiania) oraz branie szczytu za rozmiar skupiska.',
});

// ───────────────────────────── stałe 3: złam stałą intensywność ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.H3-z3',
  title: 'Przewaga północnej połowy',
  prompt: `Przycięcia są czysto losowe i nie tworzą żadnych skupisk, ale suwak ustawia, jaki odsetek z ${fmtInt(N)} leży w północnej połowie Warsztatu (z < ${fmtNum(NORTH_SPLIT)}). Koperta z ${fmtInt(NORTH_ENV_SIMS)} rozsiań (równomiernych). Znajdź **najmniejszy** udział północnej połowy, przy którym krzywa wychodzi nad kopertę przy którymś promieniu od ${fmtNum(BIG_FROM)} m w co najmniej połowie światów.`,
  param: { id: 'udzial', label: 'udział przycięć w północnej połowie', values: NORTH_SHARES.map((s) => Math.round(s * 100)), format: (v) => `${fmtInt(v)}%` },
  rates: (env) => northWorlds(env.rng(STREAM_NORTH), NORTH_WORLDS).rates,
  threshold: 0.5,
  pick: 'smallest',
  expected: 80,
  worlds: NORTH_WORLDS,
  rateName: `krzywa nad kopertą przy r ≥ ${fmtNum(BIG_FROM)} m`,
  hints: [
    'Przy równym podziale (połowa i połowa) to czysty przypadek, więc alarm jest rzadki.',
    'Nierówność widać przy dużych promieniach, bo taka kula łapie już pół sali naraz.',
    `Przejście przez próg leży między ${fmtInt(Math.round(NORTH_SHARES[2] * 100))}% a ${fmtInt(Math.round(NORTH_SHARES[3] * 100))}%.`,
  ],
  explanation: `Przycięcia nie skupiają się ani wokół stołów, ani wokół niczego: po prostu w jednej połowie Warsztatu jest ich więcej. Funkcja K porównuje dane z jedną, stałą intensywnością w całej bryle, więc nierówny ruch udaje skupianie, zwłaszcza w dużej skali, gdzie kula obejmuje większą część połowy sali. Przy równym podziale alarm zdarza się rzadko, a od ${fmtInt(Math.round(NORTH_SHARES[3] * 100))}% przekracza próg połowy światów.`,
});

// ───────────────────────────── wybór: co wolno napisać ─────────────────────────────

const hiRun = RADII[6];
const firstIn = RADII[7];
export const Z4_ID = '8.H3-z4';
const choice: ChoiceTask = {
  kind: 'wybor',
  id: Z4_ID,
  title: 'Co wolno napisać?',
  prompt: `Krzywa L − r jest nad kopertą od ${fmtNum(RADII[0], 2)} do ${fmtNum(hiRun, 2)} m, a od ${fmtNum(firstIn)} m mieści się w kopercie. Które zdanie w raporcie jest uczciwe?`,
  options: [
    {
      id: 'a',
      text: `Przycięcia skupiają się w skali do ok. ${fmtNum(hiRun, 2)}–${fmtNum(firstIn)} m, w większej skali nie widać odstępstwa od przypadku.`,
      correct: true,
      why: 'Zakres nad kopertą mówi, do jakiej odległości dane różnią się od losowania; w większej skali krzywa jest w pasie, więc tam nie ma sygnału.',
    },
    {
      id: 'b',
      text: `Skupiska mają promień ${fmtNum(R_FOCUS)} m.`,
      correct: false,
      why: 'Kusi, bo szczyt krzywej wypada blisko tej odległości. Ale szczyt przesuwa się wolniej niż rozmiar skupiska, a jego wysokość zależy też od liczby punktów w skupisku; rozmiaru skupiska z wierzchołka nie odczytamy.',
    },
    {
      id: 'c',
      text: `W skali ${fmtNum(firstIn)}–${fmtNum(R_MAX)} m przycięcia są rozsiane losowo.`,
      correct: false,
      why: `Kusi, bo krzywa jest tam w kopercie. Ale „nie widać odstępstwa” to nie to samo co „jest przypadek”: brak dowodu nie jest dowodem braku (zob. 7.12); przy ${fmtInt(N)} punktach koperta jest szeroka.`,
    },
    {
      id: 'd',
      text: `Problem dotyczy ${fmtPct(0.75)} sali.`,
      correct: false,
      why: `Kusi, bo kula ok. ${fmtNum(firstIn)} m wydaje się obejmować dużą część sali. Ale krzywa mówi o skali odległości, a nie o udziale objętości, którą dotyka problem; udziału z niej nie odczytamy.`,
    },
  ],
  hints: [
    'Zastanów się, o co dokładnie pyta krzywa: o rozmiar skupiska, o skalę odstępstwa czy o udział sali.',
    'Zakres promieni nad kopertą opisuje skalę; poza nim krzywa nic nie rozstrzyga, ani na „tak”, ani na „nie”.',
    `Poprawne jest zdanie o skali do ok. ${fmtNum(hiRun, 2)}–${fmtNum(firstIn)} m; zdania o promieniu skupiska, o losowości w większej skali i o udziale sali przekraczają to, co krzywa mówi.`,
  ],
  explanation: 'Krzywa L − r z kopertą mówi o skali: do jakiej odległości dane różnią się od przypadku. Nie mówi o rozmiarze skupiska (szczyt to nie promień), nie dowodzi losowości tam, gdzie krzywa jest w pasie, i nie mówi o udziale sali.',
  samples: { correct: ['a'], wrong: ['b'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.H3-z1', '8.H3-z2', '8.H3-z3', Z4_ID];
