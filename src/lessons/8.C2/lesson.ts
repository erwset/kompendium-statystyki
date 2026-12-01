/**
 * LEKCJA 8.C2 „Wilcoxon dla par” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.C2.md. Ten plik: test, kroki karty, wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned, krotnie, verbFor } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardStep, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, LiveFormula, PredictTask } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import type { TestResult } from '../../stats/htest';
import {
  ALPHA,
  BASE_DIFFS,
  BUILDS,
  CORE,
  DIFFS,
  FLIP_MEAN_P,
  N,
  OUTLIER,
  PLAYER,
  PREDICT_OUTLIER,
  RESAMPLES,
  ROUND_MS,
  SIGN_NOW,
  T_BASE,
  T_NOW,
  W_BASE,
  byRank,
  diffsOf,
  exactTails,
  lessonData,
  meanOf,
  plusRanks,
  plusSum,
  pmfOf,
  pseudomedian,
  rankFlipDraw,
  rankRows,
  rankTotal,
  sdNoTies,
  sdOf,
  tieGroups,
  wilcoxonPairs,
  withOutlier,
  type Data,
} from './model';
import { middleBand, topBand } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const STEP_IDS = ['dane', 'rangi', 'miara', 'swiat', 'efekt', 'zalozenia', 'symulacja', 'odpowiedz'] as const;
const VALUE_DOMAIN: [number, number] = [15, 29];
const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;
const rk = (r: number): string => fmtNum(r, 1);

/** Liczby karty tak, jak je pokazujemy (z danych; wynik testu tylko do kontroli). */
export function nums(c: { data: Data; result: TestResult }) {
  const diffs = diffsOf(c.data);
  const n = diffs.length;
  const rows = rankRows(diffs);
  const m = rows.length;
  const total = rankTotal(m);
  const plus = plusRanks(rows);
  const wPlus = plusSum(rows);
  const tails = exactTails(rows);
  const layouts = 2 ** m;
  const lowCount = Math.round(Math.min(tails.low, tails.high) * layouts);
  const center = total / 2;
  const sdW = sdNoTies(m);
  const z = (wPlus - center) / sdW;
  let sum = 0;
  for (const d of diffs) sum += d;
  const outlier = diffs[PLAYER];
  return {
    diffs, n, rows, m, total, plus, wPlus, wMinus: total - wPlus, p: tails.p, layouts, lowCount, center, sdW, z, pz: 2 * normalSf(Math.abs(z)),
    sum, mean: sum / n, sd: sdOf(diffs, 1), pseudo: pseudomedian(diffs), zeros: n - m, improved: diffs.filter((d) => d < 0).length,
    outlier, outlierRank: rows.find((r) => r.index === PLAYER)?.rank ?? NaN, before9: c.data.before[PLAYER], after9: c.data.after[PLAYER],
    nextDist: Math.max(...rows.filter((r) => r.index !== PLAYER).map((r) => r.dist)),
  };
}

const REF = nums({ data: lessonData(), result: wilcoxonPairs(lessonData()) });
const BASE_PSEUDO = pseudomedian(BASE_DIFFS);
const BASE_SD = sdOf(BASE_DIFFS, 1);
const BASE_MEAN = meanOf(BASE_DIFFS);
const rankDigits = (xs: readonly number[]): number => (xs.every((x) => Number.isInteger(x)) ? 0 : 1);

// ───────────────────────────── wzory ─────────────────────────────

const meanFormula = (c: C): LiveFormula => {
  const k = nums(c);
  return formula(term('średnia różnic', k.mean, 2, 'srednia'), [term('suma różnic', k.sum, 1), '/', term('liczba par', k.n, 0)]);
};

function rankFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const out = [formula(term('razem', k.total, 0), [term('liczba par', k.m, 0), '×', '(', term('liczba par', k.m, 0), '+', '1', ')', '/', '2'])];
  for (const g of tieGroups(k.rows)) {
    const expr: Array<string | ReturnType<typeof term>> = ['('];
    g.places.forEach((p, i) => expr.push(...(i > 0 ? ['+'] : []), term(`miejsce ${fmtInt(p)}`, p, 0)));
    out.push(formula(term(`ranga remisu ${fmtNum(g.dist, 1)}`, g.rank, 1, 'kafelek'), [...expr, ')', '/', term('liczba remisujących', g.count, 0)]));
  }
  return out;
}

function sumFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const dg = rankDigits(k.plus);
  const expr: Array<string | ReturnType<typeof term>> = [];
  k.plus.forEach((r, i) => expr.push(...(i > 0 ? ['+'] : []), term('ranga dodatnia', r, dg, 'plus')));
  return [
    formula(term('suma rang dodatnich', k.wPlus, dg, 'plus'), expr.length > 0 ? expr : ['0']),
    formula(term('suma rang ujemnych', k.wMinus, dg), [term('razem', k.total, 0), '−', term('suma rang dodatnich', k.wPlus, dg, 'plus')]),
  ];
}

function worldFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('wartość p', k.p, 3, 'p'), ['2', '×', term(`układy z sumą ≤ ${rk(k.wPlus)}`, k.lowCount, 0, 'ogon'), '/', term('wszystkie układy', k.layouts, 0)]),
    formula(term('odchylenie sumy', k.sdW, 2), ['pierwiastek z (', term('liczba par', k.m, 0), '×', term('(liczba par + 1)', k.m + 1, 0), '×', term('(2 × liczba par + 1)', 2 * k.m + 1, 0), '/', '24', ')']),
    formula(term('z', k.z, 2), ['(', term('suma rang dodatnich', k.wPlus, 0, 'plus'), '−', term('środek', k.center, 0), ')', '/', term('odchylenie sumy', k.sdW, 2)], `Dzwon daje p = ${fmtFixed(k.pz, 3)}.`),
  ];
}

// ───────────────────────────── predykcja przed krokiem „miara” ─────────────────────────────

export const PREDICT_SUM = '8.C2-p-suma';
const BIG_SUM = plusSum(rankRows(withOutlier(PREDICT_OUTLIER)));

export function sumVerdict(a: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(a - truth) <= 0.25) return 'trafione';
  if (a > truth) return 'daleko'; // nazwana pomyłka: „większa para — większa suma”
  return Math.abs(a - truth) <= 2 ? 'blisko' : 'daleko';
}

const predictSum: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SUM,
  title: 'Gracz 9 z jeszcze większą różnicą',
  prompt: `Gdyby gracz 9 miał różnicę **${fmtSigned(PREDICT_OUTLIER, 0)} ms** zamiast ${fmtSigned(OUTLIER, 1)} ms, a pozostali bez zmian — **ile wyniosłaby suma rang dodatnich?**`,
  input: { type: 'number', min: 0, max: 100, step: 0.5, format: (v) => fmtNum(v, 1) },
  hints: [
    'Zastanów się, które miejsce w szeregu odległości zajmie ta para.',
    'Największa odległość dostaje najwyższą rangę bez względu na to, o ile jest większa od następnej.',
    'Dodatnie zostają te same dwie różnice; dodaj ich rangi.',
  ],
  explanation: 'Rangi zależą tylko od kolejności odległości. Para dalej od zera nie może dostać więcej niż ostatnie miejsce.',
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : Number(answer);
    const verdict = sumVerdict(a, BIG_SUM);
    const comment =
      a > BIG_SUM + 0.25
        ? `Suma zostaje ${rk(BIG_SUM)}: ${fmtSigned(PREDICT_OUTLIER, 0)} ms nadal jest na ostatnim, ${fmtInt(N)}. miejscu. Miara widzi miejsce pary w szeregu, nie jej wielkość.`
        : `Suma zostaje ${rk(BIG_SUM)}: para przesuwa się dalej, ale w szeregu odległości wciąż jest ostatnia.`;
    return { truthText: rk(BIG_SUM), verdict, comment };
  },
  samples: { correct: BIG_SUM, wrong: BIG_SUM + 5 },
};

// ───────────────────────────── scena ─────────────────────────────

function middle(c: C, ranked: number, oldTitle = false): ActorSpec[] {
  const k = nums(c);
  const title = !oldTitle && c.reached('miara') ? `suma rang dodatnich = ${k.plus.map(rk).join(' + ')} = ${rk(k.wPlus)}` : ranked > 0.5 ? 'rangi odległości od zera' : 'różnice po − przed (ms)';
  return middleBand(k.diffs, {
    core: CORE,
    big: Math.max(...k.diffs),
    ranked,
    plusOnly: c.reached('miara'),
    title,
    grey: `test t dla par: t = ${fmtFixed(T_NOW.statistic, 2)}, p = ${fmtFixed(T_NOW.pValue, 2)}`,
  });
}

function top(c: C): ActorSpec[] {
  const k = nums(c);
  return topBand(c.data.before, c.data.after, { domain: VALUE_DOMAIN, note: `pseudomediana ${ms(k.pseudo)} · średnia ${ms(k.mean)}`, noteOn: c.reached('efekt') });
}

const sceneOf = (c: C): ActorSpec[] => [...top(c), ...middle(c, c.reached('rangi') ? 1 : 0)];

// ───────────────────────────── kroki ─────────────────────────────

const ASSUMPTIONS = [
  { short: 'prawdziwe pary', text: 'pary są prawdziwe (ten sam gracz przed i po, jedna para na gracza), a gracze niezależni — jak w teście t dla par;' },
  { short: 'różnice symetryczne', text: 'różnice są **symetryczne** wokół swojego środka — tylko wtedy test mówi o medianie różnic (zadanie 3); przy skośnych różnicach mówi o pseudomedianie;' },
  { short: 'zera usunięte', text: `różnice równe zeru są usuwane — przy zaokrąglaniu do ${fmtNum(ROUND_MS, 1)} ms może ich być dużo; ich liczbę trzeba zgłosić;` },
  { short: 'remis = średnia ranga', text: 'równe odległości dostają średnią rangę; rozkład zerowy liczymy wtedy na rangach z połówkami.' },
];

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nums(c);
      return `Tych samych ${fmtInt(k.n)} graczy Areny co w 8.C1; ich różnice po − przed są w środkowym pasie. Gracz 9 miał tydzień przycięć: ${fmtNum(k.before9, 1)} → ${fmtNum(k.after9, 1)} ms, różnica ${fmtSigned(k.outlier, 1)} ms (w 8.C1: ${fmtSigned(BASE_DIFFS[PLAYER], 1)}). Średnia różnic = suma różnic / liczba par = ${fmtNum(k.sum, 1)} / ${fmtInt(k.n)} = ${fmtFixed(k.mean, 2)} ms (w 8.C1: ${fmtFixed(BASE_MEAN, 2)} ms). [[Odchylenie standardowe]] różnic wzrosło z ${fmtFixed(BASE_SD, 4)} do ${fmtFixed(k.sd, 2)} ms. Szary odczyt: [[test t dla par]] daje t = ${fmtFixed(T_NOW.statistic, 2)}, p = ${fmtFixed(T_NOW.pValue, 2)} (w 8.C1 p = ${fmtFixed(T_BASE.pValue, 4)}).`;
    },
    why: (c) => {
      const k = nums(c);
      return `Jedna para zwiększyła szum testu t ${krotnie(k.sd / BASE_SD, 1)} i zmniejszyła sygnał (średnią zmianę) z ${fmtFixed(Math.abs(BASE_MEAN), 2)} do ${fmtFixed(Math.abs(k.mean), 2)} ms. Dane pozostałych ${fmtInt(k.n - 1)} graczy są takie same jak w 8.C1: ${fmtInt(k.improved)} z ${fmtInt(k.n)} graczy przyspieszyło. Potrzebny test na pytanie „czy gracze zwykle przyspieszyli”.`;
    },
    formulas: (c) => [meanFormula(c)],
    emphasize: () => ['nitki', 'kafelek'],
  },
  {
    id: 'rangi',
    stage: 'miara',
    title: 'Rangi ze znakiem',
    what: (c) => {
      const k = nums(c);
      const list = byRank(k.rows).map((r) => `${fmtFixed(r.dist, 1)} → ${rk(r.rank)}`).join('; ');
      const ties = tieGroups(k.rows).map((g) => `Remis: ${fmtCount(g.count, 'odległość', 'odległości', 'odległości')} ${fmtFixed(g.dist, 1)} ${verbFor(g.count, 'zajmuje', 'zajmują', 'zajmuje')} miejsca ${g.places.map((p) => fmtInt(p)).join(' i ')}, więc każda dostaje (${g.places.map((p) => fmtInt(p)).join(' + ')}) / ${fmtInt(g.count)} = ${rk(g.rank)}.`).join(' ');
      return `Ten sam algorytm co w 8.A4, tylko na różnicach w parach. Każda różnica dostaje odległość od zera; odległości ustawiamy od najmniejszej i numerujemy: ${list}. ${ties} Kafelek dodatniej różnicy ma kolor akcentu, ujemnej — kolor tekstu: to [[ranga ze znakiem]]. Razem = ${fmtInt(k.m)} × (${fmtInt(k.m)} + 1) / 2 = ${fmtInt(k.total)}.

To [[test Wilcoxona dla par]] (Wilcoxon signed-rank test for paired data): [[test Wilcoxona rangowanych znaków]] policzony na różnicach „po − przed”.`;
    },
    why: (c) => {
      const k = nums(c);
      return `${fmtSigned(k.outlier, 1)} ms to „tylko” ranga ${rk(k.outlierRank)} — tyle samo dostałaby każda różnica dalej od zera niż ${fmtNum(k.nextDist, 1)} ms. Wielkość skrajnej pary przestaje ważyć; liczy się jej miejsce w szeregu.`;
    },
    formulas: rankFormulas,
    animate: {
      duration: 2.5,
      lead: 'Klocki różnic ustawiają się w szereg według odległości od zera i dostają rangi.',
      frame: (_prev, next, t) => [...top(next), ...middle(next, t, t < 0.5)],
    },
    emphasize: () => ['kafelek'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa',
    predict: predictSum,
    what: (c) => {
      const k = nums(c);
      return `Suma rang dodatnich = ${k.plus.map(rk).join(' + ') || '0'} = ${rk(k.wPlus)}. Suma rang ujemnych = razem − suma rang dodatnich = ${fmtInt(k.total)} − ${rk(k.wPlus)} = ${rk(k.wMinus)}. Gdyby zmiany nie było, obie sumy byłyby podobne, blisko ${fmtInt(k.total)} / 2 = ${rk(k.center)}.`;
    },
    why: 'Miara nie widzi wielkości skrajnej pary, tylko jej miejsce w szeregu. Mała suma rang dodatnich znaczy: plusy są rzadkie i blisko zera.',
    formulas: sumFormulas,
    emphasize: () => ['plus'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu i wartość p',
    what: (c) => {
      const k = nums(c);
      const ties = tieGroups(k.rows);
      return `Bez zmiany każda różnica równie łatwo mogłaby mieć znak „+” jak „−”. Układów znaków jest 2 do potęgi ${fmtInt(k.m)} = ${fmtInt(k.layouts)} (zob. 2.8), na rangach 1–${fmtInt(k.m)}${ties.length > 0 ? ` (z ${ties.map((g) => g.places.map(() => rk(g.rank)).join(' i ')).join(', ')})` : ''}. Sumę ≤ ${rk(k.wPlus)} daje ${fmtInt(k.lowCount)} z nich, tyle samo sumę ≥ ${rk(k.wMinus)} (lustro). [[Wartość p]] = 2 × ${fmtInt(k.lowCount)} / ${fmtInt(k.layouts)} = ${fmtFixed(k.p, 3)}.

Przy wielu parach zamiast liczyć układy używa się dzwonu: środek ${rk(k.center)}, odchylenie = pierwiastek z (${fmtInt(k.m)} × ${fmtInt(k.m + 1)} × ${fmtInt(2 * k.m + 1)} / 24) = ${fmtFixed(k.sdW, 2)}, z = (${rk(k.wPlus)} − ${rk(k.center)}) / ${fmtFixed(k.sdW, 2)} = ${fmtFixed(k.z, 2)}, p ≈ ${fmtFixed(k.pz, 3)}.`;
    },
    why: 'Rozkład zerowy znamy dokładnie, bez żadnych założeń o kształcie czasów klatki: to tylko liczenie układów znaków.',
    formulas: worldFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c);
      const same = Math.abs(k.pseudo - BASE_PSEUDO) < 1e-9;
      return `[[Pseudomediana]] różnic (zob. 8.A4): mediana ze średnich wszystkich par różnic (każda różnica także w parze sama ze sobą), czyli z ${fmtInt(k.n)} × ${fmtInt(k.n + 1)} / 2 = ${fmtInt((k.n * (k.n + 1)) / 2)} liczb: ${ms(k.pseudo)}. ${same ? `Bez przycięć gracza 9 wychodzi tyle samo: ${ms(BASE_PSEUDO)}.` : `Bez przycięć gracza 9: ${ms(BASE_PSEUDO)}.`} Średnia różnic ${ms(k.mean)} opisuje coś innego: ile czasu zyskali gracze razem, z przycięciami gracza 9.`;
    },
    why: 'Obie liczby są prawdziwe, odpowiadają na różne pytania. Raport podaje tę, o którą pytano: „typowa zmiana gracza” to pseudomediana, „łączny zysk czasu” to średnia.',
    formulas: (c) => [formula(term('liczba średnich par', (nums(c).n * (nums(c).n + 1)) / 2, 0), [term('liczba par', nums(c).n, 0), '×', '(', term('liczba par', nums(c).n, 0), '+', '1', ')', '/', '2'])],
    emphasize: () => ['efekt'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    what: (c) => `Karta wymienia, kiedy wynikowi wierzyć: ${ASSUMPTIONS.map((a, i) => `(${'abcd'[i]}) ${a.text}`).join(' ')} W tych danych ${nums(c).zeros === 0 ? 'zer nie ma' : `usunięto ${fmtCount(nums(c).zeros, 'zero', 'zera', 'zer')}`}.`,
    why: 'Test jest odporny na jedną parę, nie na wszystko: skośne różnice zmieniają pytanie, a zera po cichu znikają z próby.',
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c);
      return `Losowo odwracamy znaki **rang** (każdy znak z szansą ½) ${fmtInt(sim.values.length)} razy i liczymy sumę rang dodatnich. Sum ≤ ${rk(k.wPlus)} lub ≥ ${rk(k.wMinus)} było ${fmtInt(sim.extreme)}, więc p ≈ (${fmtInt(sim.extreme)} + 1) / (${fmtInt(sim.values.length)} + 1) = ${fmtFixed(sim.pValue, 4)} — blisko dokładnego ${fmtFixed(k.p, 4)}. Odwracanie znaków samych różnic ze średnią jako miarą dałoby p = ${fmtFixed(FLIP_MEAN_P, 2)} (wszystkie układy; to 8.C4).`;
    },
    why: 'Wilcoxon to [[test permutacyjny]] par z rangami zamiast wartości: ta sama symulacja, tylko inna miara.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c);
      return `Gracze zwykle przyspieszyli: typowa zmiana (pseudomediana) ${ms(k.pseudo)}, suma rang dodatnich ${rk(k.wPlus)}, p = ${fmtFixed(k.p, 3)} (test Wilcoxona dla par). Test t dla par „nic nie widzi” (p = ${fmtFixed(T_NOW.pValue, 2)}), bo jedna para zawyżyła szum. Gracza 9 nie wyrzucamy po cichu: w raporcie osobne zdanie — jeden gracz miał tydzień przycięć (${fmtSigned(k.outlier, 1)} ms) i to też jest wynik buildu ${BUILDS[1]}, dopóki nie wyjaśnimy przyczyny (zob. 1.6, [[wartość odstająca]]).`;
    },
    formulas: (c) => [worldFormulas(c)[0]],
    why: (c) => `Wilcoxon i test t odpowiadają na różne pytania: o typową zmianę i o średnią. Na danych z 8.C1 (gracz 9 z różnicą ${fmtSigned(BASE_DIFFS[PLAYER], 1)} ms) Wilcoxon dał p = ${fmtFixed(W_BASE.pValue, 4)}, a test t p = ${fmtFixed(T_BASE.pValue, 4)}. Po przycięciach gracza 9 Wilcoxon stracił trochę (${fmtFixed(c.result.pValue, 3)}), test t — wszystko (${fmtFixed(T_NOW.pValue, 2)}). Test znaków (8.C3) na tych samych różnicach: ${fmtInt(nums(c).improved)} z ${fmtInt(N)} ujemnych, p = ${fmtFixed(SIGN_NOW.pValue, 3)}.`,
    emphasize: () => ['wynik', 'efekt'],
  },
];

const CENTER = rankTotal(N) / 2;
const NULL: DiscreteNull = {
  kind: 'discrete',
  name: () => `rozkład sumy rang dodatnich (${fmtInt(REF.layouts)} układów znaków)`,
  short: () => fmtCount(REF.layouts, 'układ', 'układy', 'układów'),
  axisTitle: 'suma rang dodatnich',
  statLabel: 'suma',
  observed: (r) => r.statistic,
  tails: 'two-sided',
  center: CENTER,
  digits: 0,
  pmf: () => pmfOf(REF.rows),
  extreme: (x, r) => Math.abs(x - CENTER) >= Math.abs(r.statistic - CENTER) - 1e-9,
};

const card = buildTestCard<Data>({
  id: '8.C2',
  title: 'Jeden gracz miał tydzień przycięć — czy to przekreśla poprawę reszty?',
  cardName: 'Wilcoxon dla par',
  level: 'rdzeń',
  requires: ['8.C0'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c);
    return `Tych samych ${fmtInt(k.n)} graczy co w 8.C0–8.C1, ale gracz 9 miał w tygodniu po buildzie serię przycięć: jego średni czas klatki wzrósł z ${fmtNum(k.before9, 1)} do **${fmtNum(k.after9, 1)} ms** (różnica **${fmtSigned(k.outlier, 1)}** zamiast ${fmtSigned(BASE_DIFFS[PLAYER], 1)}). Test t dla par spada z p = ${fmtFixed(T_BASE.pValue, 4)} do **p = ${fmtFixed(T_NOW.pValue, 2)}**. Dane pozostałych ${fmtInt(k.n - 1)} graczy są takie same jak w 8.C1. Czy jedna para może przekreślić wniosek o ${fmtInt(k.n - 1)} innych — i jaki test odpowiada na pytanie „czy gracze zwykle przyspieszyli”, nie dając się jednej parze?`;
  },
  data: () => lessonData(),
  test: wilcoxonPairs,
  card: {
    pytanie: 'zwykle szybciej?',
    dane: (c) => `${fmtInt(nums(c).n)} par (gracz)`,
    miara: (c) => `suma rang + = ${rk(nums(c).wPlus)}`,
    efekt: (c) => `pseudomed. ${fmtFixed(nums(c).pseudo, 2)} ms`,
    symulacja: (c) => (c.sim ? `rangi: p ≈ ${fmtP(c.sim.pValue)}` : 'znaki rang'),
  },
  nullDist: NULL,
  simulation: {
    kind: 'permutation',
    name: 'odwracanie znaków rang',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => rankFlipDraw(rankRows(diffsOf(d)).map((r) => r.rank))),
    axis: { domain: [-0.5, rankTotal(N) + 0.5], title: 'suma dodatnich' },
    tails: 'two-sided',
    center: CENTER,
    unit: ['odwrócenie', 'odwrócenia', 'odwróceń'],
    lead: 'Losowo odwracamy znaki rang i za każdym razem liczymy sumę rang dodatnich.',
  },
  assumptions: ASSUMPTIONS,
  steps,
  scene: sceneOf,
  caption: (c) =>
    c.reached('swiat')
      ? `U góry gracze, niżej kafelki rang, na dole świat bez efektu (próg ${fmtPct(ALPHA)}).`
      : c.reached('rangi')
        ? 'Kafelki rang: kolor akcentu — różnica dodatnia (pogorszenie), kolor tekstu — ujemna; nad kafelkiem ranga, pod nim odległość od zera.'
        : 'Niebieski rząd — przed buildem, pomarańczowy — po; nitka łączy tego samego gracza. Niżej różnice po − przed.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

/**
 * Obejście szablonu: wiersz ściągi „odpowiednik symulacyjny” ma na sztywno „(liczba tasowań + 1)”, a tu symulacja odwraca znaki
 * (życzenie do src/engine/testCard/card.ts: brać jednostkę z `simulation.unit`).
 */
card.sheet = {
  ...card.sheet,
  words: card.sheet.words.map((w) => (w.name === 'odpowiednik symulacyjny' ? { ...w, formula: w.formula.replace('(liczba tasowań + 1)', '(liczba odwróceń + 1)') } : w)),
};

export default card;

export { DIFFS, REF };
