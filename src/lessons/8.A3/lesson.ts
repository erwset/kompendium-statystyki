/**
 * LEKCJA 8.A3 „Test znaków” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.A3.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, verbFor } from '../../engine/format';
import { buildTestCard, drawPerData, formula, stepOf, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { binomialCdf } from '../../stats/dist';
import type { TestResult } from '../../stats/htest';
import { ALPHA, LEVEL, REFERENCE_S, RESAMPLES, SIGN_CHOICES, TAILS, TIMES, arrangements, countSigns, lessonData, medianCI, middleTwo, sign, type Data } from './model';
import { HALF, MINUS, NULL_DIST, collapseAt, keyImage, lookOf, sessionsOf, signsAt } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

/** Histogram symulacji na własnej osi: tylko możliwe liczby plusów (0…12), każda w jednym z 48 przedziałów. */
export const SIM_DOMAIN: [number, number] = [-0.5, 12.5];
export const PREDICT_TAIL = '8.A3-p-ogon';

/** Liczby kroków tak, jak je pokazujemy (z wyniku testu i danych; ogon = większa strona, tu: plusy). */
export function nums(r: TestResult, data: Data) {
  const n = sessionsOf(r);
  const plus = Math.round(stepOf(r, 'above'));
  const minus = Math.round(stepOf(r, 'below'));
  const ties = Math.round(stepOf(r, 'ties'));
  const total = 2 ** n;
  const ways = Array.from({ length: n - plus + 1 }, (_, i) => arrangements(plus + i, n));
  const tailSum = ways.reduce((a, b) => a + b, 0);
  const ci = medianCI(data.times, LEVEL);
  const [mid1, mid2] = middleTwo(data.times);
  const above = data.times.filter((v) => v > REFERENCE_S);
  return {
    n, plus, minus, ties, total, ways, tailSum,
    p1: tailSum / total,
    p: r.pValue,
    median: r.estimate ?? NaN,
    mid1, mid2,
    ci,
    longest: Math.max(...data.times),
    shortestPlus: Math.min(...above),
    belowCi: binomialCdf(ci.lowerRank - 1, n, HALF),
  };
}

const plusW = (k: number): string => fmtCount(k, 'plus', 'plusy', 'plusów');
const minusW = (k: number): string => fmtCount(k, 'minus', 'minusy', 'minusów');
const refS = fmtFixed(REFERENCE_S, 1);

// ───────────────────────────── wzory ─────────────────────────────

function wayFormula(c: C): LiveFormula {
  const k = nums(c.result, c.data);
  const m = k.n - k.plus;
  const expr: LiveFormula['expr'] = [];
  let fact = 1;
  for (let j = 0; j < m; j++) {
    if (j > 0) expr.push('×');
    expr.push(term(`sesje do wyboru na ${j + 1}. minus`, k.n - j, 0));
    fact *= j + 1;
  }
  expr.push('/', term('sposoby ułożenia tych minusów w kolejności', fact, 0));
  return formula(term(`układy z ${fmtInt(k.plus)} plusami`, k.ways[0], 0, 'ogon'), expr, m === 2
    ? `Minusy dostają 2 sesje z ${fmtInt(k.n)}: pierwszą wybieramy na ${fmtInt(k.n)} sposobów, drugą na ${fmtInt(k.n - 1)}, a kolejność wyboru nie ma znaczenia, więc dzielimy przez 2.`
    : `Minusy dostaje ${fmtCount(m, 'sesja', 'sesje', 'sesji')} z ${fmtInt(k.n)}: każdą kolejną wybieramy spośród sesji jeszcze bez minusa, a kolejność wyboru nie ma znaczenia, więc dzielimy przez liczbę jej ułożeń.`);
}

function tailFormulas(c: C): LiveFormula[] {
  const k = nums(c.result, c.data);
  const expr: LiveFormula['expr'] = [];
  k.ways.forEach((w, i) => {
    if (i > 0) expr.push('+');
    expr.push(term(`układy z ${fmtInt(k.plus + i)} plusami`, w, 0, 'ogon'));
  });
  const side = term('układy co najmniej tak skrajne po jednej stronie', k.tailSum, 0, 'ogon');
  const oneTail = term('szansa po jednej stronie', k.p1, 4, 'ogon');
  return [
    formula(side, expr),
    formula(oneTail, [side, '/', term('wszystkie układy', k.total, 0)]),
    formula(term('wartość p', k.p, 4, 'p'), [term('liczba ogonów', TAILS, 0), '×', oneTail], 'Rozkład jest symetryczny, więc lustrzany ogon ma tę samą szansę.'),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const k = nums(c.result, c.data);
  const sum = k.mid1 + k.mid2;
  return [
    formula(term('suma dwóch środkowych czasów', sum, 1), [term(`${k.n / 2}. sesja w szeregu`, k.mid1, 1), '+', term(`${k.n / 2 + 1}. sesja w szeregu`, k.mid2, 1)]),
    formula(term('mediana z próby', k.median, 1, 'mediana'), [term('suma dwóch środkowych czasów', sum, 1), '/', term('liczba środkowych sesji', 2, 0)]),
    formula(term('odsetek sesji powyżej normy', k.plus / k.n, 2), [term('plusy', k.plus, 0, 'plus'), '/', term('liczba sesji', k.n, 0)]),
    formula(term('pokrycie przedziału', k.ci.coverage, 3, 'przedzial'), [term('całość', 1, 0), '−', term('liczba ogonów', TAILS, 0), '×', term('szansa ogona', k.belowCi, 4, 'ogon')], 'Obcinamy po jednym ogonie z każdej strony; ogon ma szansę taką samą jak w kroku z wartością p.'),
  ];
}

// ───────────────────────────── predykcja przed krokiem „Świat bez efektu” ─────────────────────────────

const T0 = lessonData();
const T0n = TIMES.length;
const T0plus = countSigns(T0.times, REFERENCE_S).plus;
const T0ways = Array.from({ length: T0n - T0plus + 1 }, (_, i) => arrangements(T0plus + i, T0n));
const T0sum = T0ways.reduce((a, b) => a + b, 0);
const T0share = T0sum / 2 ** T0n;
const T0pct = 100 * T0share;

const predictTail: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TAIL,
  title: 'jak często wypada tyle plusów',
  prompt: `Gdyby mediana nadal wynosiła ${refS} s, każda sesja byłaby „+” albo „${MINUS}” z szansą pół na pół. **Jak często ${fmtCount(T0n, 'sesja', 'sesje', 'sesji')} dałoby ${plusW(T0plus)} lub więcej?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 20, step: 0.1, format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    `Każda sesja to „+” albo „${MINUS}” z szansą pół na pół: ${plusW(T0plus)} lub więcej na ${fmtInt(T0n)} sesji to rzadkość, ale się zdarza.`,
    `Policz układy plusów i minusów, w których plusów jest ${T0plus} albo więcej, i podziel przez wszystkie układy (${fmtInt(2 ** T0n)}).`,
    `(${T0ways.join(' + ')}) / ${fmtInt(2 ** T0n)} = ${fmtInt(T0sum)} / ${fmtInt(2 ** T0n)} = ${fmtPct(T0share, 1)}`,
  ],
  explanation: 'W świecie bez efektu każdy układ plusów i minusów jest tak samo prawdopodobny, więc szansa to udział układów o wyniku co najmniej tak skrajnym wśród wszystkich układów.',
  reveal: (answer, state) => {
    const r = (state as { result: TestResult }).result;
    const k = nums(r, T0);
    const truth = 100 * k.p1;
    const a = typeof answer === 'number' ? answer : NaN;
    const off = Math.abs(a - truth);
    const verdict = off <= 0.5 ? 'trafione' : off <= 1.5 ? 'blisko' : 'daleko';
    const comment =
      Math.abs(a - 2 * truth) <= 0.3
        ? `To już wartość p z dwoma ogonami (następny krok). Tu pytamy o jeden ogon: ${fmtPct(k.p1, 1)}.`
        : a < truth - 1.5
          ? `Rzadko, ale nie „prawie niemożliwe”: ${fmtInt(k.tailSum)} z ${fmtInt(k.total)} układów to ${fmtPct(k.p1, 1)}.`
          : a > truth + 1.5
            ? `To za często: ${fmtInt(k.plus)} lub więcej plusów wymaga, żeby prawie wszystkie sesje wypadły po jednej stronie normy. Takich układów jest tylko ${fmtInt(k.tailSum)} z ${fmtInt(k.total)}, czyli ${fmtPct(k.p1, 1)}.`
            : verdict === 'trafione'
            ? 'Dobre oko: rzadko, ale nie cudem.'
            : `Wyszło ${fmtPct(k.p1, 1)}: ${fmtInt(k.tailSum)} z ${fmtInt(k.total)} układów.`;
    return { truthText: fmtPct(k.p1, 1), verdict, comment };
  },
  samples: { correct: Math.round(T0pct * 10) / 10, wrong: 15 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe: zostają same znaki',
    what: (c) => {
      const k = nums(c.result, c.data);
      return `Każdej z ${fmtInt(k.n)} sesji testowych dajemy znak: „+”, gdy czas ładowania jest dłuższy niż [[wartość odniesienia]] (${refS} s), „${MINUS}”, gdy krótszy. Wychodzi ${plusW(k.plus)} i ${minusW(k.minus)}. Wielkość odchylenia znika: ${fmtFixed(k.longest, 1)} s liczy się tak samo jak ${fmtFixed(k.shortestPlus, 1)} s. To jest [[test znaków]] (sign test).`;
    },
    why: 'Norma dotyczy mediany, a mediana to punkt dzielący sesje na pół. Żeby sprawdzić, czy nadal tak jest, wystarczy wiedzieć, po której stronie normy leży każda sesja.',
    formulas: (c) => {
      const k = nums(c.result, c.data);
      const norm = term('wartość odniesienia (s)', REFERENCE_S, 1, 'norma');
      return [formula(term('plusy', k.plus, 0, 'plus'), ['liczba sesji dłuższych niż', norm]), formula(term('minusy', k.minus, 0, 'minus'), ['liczba sesji krótszych niż', norm])];
    },
    animate: {
      duration: 3,
      lead: 'Klocki zjeżdżają z osi do dwóch grup: dłuższe niż norma do plusów, krótsze do minusów.',
      frame: (prev, _next, t) => keyImage(prev, { ...lookOf(prev), collapse: collapseAt(t), signs: signsAt(t) }),
    },
    emphasize: () => ['plus', 'minus', 'norma'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa: liczba plusów',
    what: (c) => {
      const k = nums(c.result, c.data);
      const ties = k.ties === 0 ? 'Żadna sesja nie ma czasu równego normie, więc żadnej nie odrzucamy' : `Sesje równe normie (${fmtInt(k.ties)}) odrzucamy`;
      return `Miarą testu jest liczba plusów: ${fmtInt(k.plus)} z ${fmtInt(k.n)}. ${ties}: ${fmtInt(k.plus)} + ${fmtInt(k.minus)} = ${fmtInt(k.n)} sesji z wyraźnym kierunkiem.`;
    },
    why: (c) => {
      const k = nums(c.result, c.data);
      return `Cała informacja z ${fmtInt(k.n)} czasów zmieściła się w jednej liczbie. Żeby ocenić, czy ${plusW(k.plus)} to dużo, trzeba wiedzieć, ile plusów wypada, gdy mediana naprawdę wynosi ${refS} s.`;
    },
    formulas: (c) => {
      const k = nums(c.result, c.data);
      return [formula(term('liczba sesji z kierunkiem', k.n, 0), [term('plusy', k.plus, 0, 'plus'), '+', term('minusy', k.minus, 0, 'minus')])];
    },
    emphasize: () => ['plus', 'minus'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    predict: predictTail,
    what: (c) => {
      const k = nums(c.result, c.data);
      return `Gdyby mediana nadal wynosiła ${refS} s, każda sesja miałaby szansę dokładnie ${fmtPct(HALF)} na „+”: mediana z definicji dzieli sesje na pół, także przy długim ogonie. Liczba plusów wśród ${fmtInt(k.n)} sesji ma wtedy [[rozkład dwumianowy]] (binomial distribution) z szansą pół. To [[rozkład zerowy]] tego testu: słupki pokazują, ile spośród ${fmtInt(k.total)} jednakowo prawdopodobnych układów plusów i minusów ma daną liczbę plusów. Plusów ${fmtInt(k.plus)} lub więcej ma ${fmtInt(k.tailSum)} układów, czyli ${fmtPct(k.p1, 1)}.`;
    },
    why: (c) => `Rozkład zerowy znamy dokładnie, bez dzwonu i bez szacowania rozrzutu z próby. Zostaje sprawdzić, jak daleko od środka (${fmtInt(nums(c.result, c.data).n / 2)} plusów) leży nasz wynik.`,
    formulas: (c) => {
      const k = nums(c.result, c.data);
      return [formula(term('wszystkie układy plusów i minusów', k.total, 0), [term('możliwe znaki jednej sesji', SIGN_CHOICES, 0), 'do potęgi', term('liczba sesji', k.n, 0)]), wayFormula(c)];
    },
    emphasize: () => ['wynik', 'ogon'],
  },
  {
    id: 'p-wartosc',
    stage: 'swiat',
    title: 'Wartość p',
    what: (c) => {
      const k = nums(c.result, c.data);
      return `Szansa na ${plusW(k.plus)} lub więcej to suma słupków: (${k.ways.join(' + ')}) / ${fmtInt(k.total)} = ${fmtInt(k.tailSum)} / ${fmtInt(k.total)} = ${fmtFixed(k.p1, 4)}. Test jest [[test dwustronny|dwustronny]]: pytamy, czy jest inaczej w którąkolwiek stronę, więc dokładamy lustrzany ogon (${minusW(k.minus)} lub mniej): [[wartość p]] = ${fmtInt(TAILS)} × ${fmtFixed(k.p1, 4)} = ${fmtFixed(k.p, 4)}.`;
    },
    why: (c) => `Wartość p to suma słupków co najmniej tak skrajnych jak wynik, a nie szansa, że mediana wzrosła. Liczymy dwustronnie, bo kierunku nie ustalono przed zebraniem danych (zob. 7.4): karta pyta, czy mediana różni się od ${refS} s. Gdyby pytanie „czy przekroczyła” ustalono przed testem, wartość p byłaby jednym ogonem: ${fmtFixed(nums(c.result, c.data).p1, 4)}.`,
    formulas: tailFormulas,
    animate: {
      duration: 2.5,
      lead: 'Zapalamy słupki co najmniej tak skrajne: najpierw po prawej stronie, potem lustrzane po lewej.',
      frame: (prev, _next, t) => keyImage(prev, { ...lookOf(prev), nullMode: t < 0.5 ? 'one' : 'two', showP: t > 0.85 }),
    },
    emphasize: () => ['ogon', 'p'],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c.result, c.data);
      return `Sama wartość p nie mówi, o ile mediana odeszła od normy. Mediana z próby = (${fmtFixed(k.mid1, 1)} + ${fmtFixed(k.mid2, 1)}) / 2 = ${fmtFixed(k.median, 1)} s, czyli o ${fmtFixed(k.median - REFERENCE_S, 1)} s nad normą; ${fmtPct(k.plus / k.n)} sesji leży powyżej normy. [[Przedział z pozycji]] (distribution-free quantile interval) dla mediany to sesje o numerach ${fmtInt(k.ci.lowerRank)} i ${fmtInt(k.ci.upperRank)} w szeregu rosnącym: ${fmtFixed(k.ci.lower, 1)} … ${fmtFixed(k.ci.upper, 1)} s, pokrycie ${fmtPct(k.ci.coverage, 1)}.`;
    },
    why: (c) => {
      const k = nums(c.result, c.data);
      const cut = k.ci.lowerRank - 1;
      return `Wynik ma kierunek i rozmiar. Przedział nie obejmuje ${refS} s, zgodnie z p poniżej ${fmtFixed(ALPHA, 2)}. Końce wybieramy tak, żeby szansa, że co najwyżej ${fmtCount(cut, 'sesja', 'sesje', 'sesji')} ${verbFor(cut, 'leży', 'leżą', 'leży')} poniżej prawdziwej mediany, nie przekraczała ${fmtPct(ALPHA / 2, 1)}: tu wynosi ${fmtFixed(k.belowCi, 4)}.`;
    },
    formulas: effectFormulas,
    emphasize: () => ['przedzial', 'mediana'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c.result, c.data);
      return `Zamiast rachunku losujemy: ${fmtInt(sim.values.length)} razy bierzemy ${fmtInt(k.n)} sesji, z których każda ma po pół szansy na „+”, i liczymy plusy. Wyników co najmniej tak skrajnych jak nasz (${fmtInt(k.plus)} lub więcej albo ${fmtInt(k.n - k.plus)} lub mniej) było ${fmtInt(sim.extreme)}, czyli ${fmtPct(sim.pValue, 1)}; rachunek ze słupków dał ${fmtPct(k.p, 2)}.`;
    },
    why: 'Rachunek ze słupków i symulacja to ten sam test: rachunek jest tylko szybszy. Gdy oba się zgadzają, wiemy, że wzór niczego nie ukrywał.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c.result, c.data);
      return `Mediana ładowania jest najpewniej większa niż ${refS} s: ${fmtInt(k.plus)} z ${fmtInt(k.n)} sesji ładowało się dłużej, p = ${fmtP(k.p)}, mediana z próby ${fmtFixed(k.median, 1)} s, przedział ${fmtFixed(k.ci.lower, 1)} … ${fmtFixed(k.ci.upper, 1)} s. Wymaganie produktu jest zagrożone.`;
    },
    why: (c) => `Test znaków nie zauważył, że jedna sesja trwała ${fmtFixed(nums(c.result, c.data).longest, 1)} s, i dobrze: długi ogon go nie myli. Nie zauważył też, o ile dłużej ładowały się pozostałe sesje; test, który to wykorzysta, to test Wilcoxona (zob. 8.A4).`,
    formulas: (c) => [tailFormulas(c)[2]],
    emphasize: () => ['wynik', 'p'],
  },
];

export default buildTestCard<Data>({
  id: '8.A3',
  title: `Czy mediana ładowania przekroczyła ${fmtCount(REFERENCE_S, 'sekundę', 'sekundy', 'sekund')}?`,
  cardName: 'test znaków',
  level: 'pogłębienie',
  requires: ['3.2'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c.result, c.data);
    return `Wymaganie produktu: [[mediana]] czasu ładowania przy wejściu na Taras (mocny sprzęt) nie przekracza **${refS} s**, czyli co najmniej połowa wejść ładuje się w ${refS} s lub krócej. Po zmianie kompresji tekstur zebrano **${fmtCount(k.n, 'sesję', 'sesje', 'sesji')} testowych**: **${fmtInt(k.plus)}** ładowało się dłużej niż ${refS} s, **${fmtInt(k.minus)}** krócej, a najdłuższa trwała ${fmtFixed(k.longest, 1)} s. Czy mediana naprawdę wzrosła i jak to sprawdzić, skoro czasy ładowania mają [[długi ogon]]?`;
  },
  data: () => lessonData(),
  test: sign,
  card: {
    pytanie: `mediana ≠ ${refS} s?`,
    dane: (c) => `${fmtCount(c.data.times.length, 'sesja', 'sesje', 'sesji')}, Taras`,
    miara: (c) => `plusy = ${fmtInt(nums(c.result, c.data).plus)} z ${fmtInt(nums(c.result, c.data).n)}`,
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'p-wartosc' },
    efekt: (c) => {
      const k = nums(c.result, c.data);
      return `${fmtFixed(k.median, 1)} s, ${fmtPct(k.plus / k.n)} plusów`;
    },
  },
  nullDist: NULL_DIST,
  simulation: {
    kind: 'permutation',
    name: 'losowanie sesji po pół na pół',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => {
      const s = countSigns(d.times, REFERENCE_S);
      const n = s.plus + s.minus;
      return (rng) => {
        let plus = 0;
        for (let i = 0; i < n; i++) if (rng.bool(HALF)) plus++;
        return plus;
      };
    }),
    axis: { domain: SIM_DOMAIN, title: 'plusy w losowaniu' },
    center: TIMES.length / 2,
    lead: 'Losujemy kolejne zestawy sesji, w których każda ma po pół szansy na „+”, i liczymy plusy: histogram rośnie.',
    unit: ['losowanie', 'losowania', 'losowań'],
  },
  assumptions: [
    { short: 'sesje niezależne', text: `sesje są niezależne: to różni gracze, a nie ${fmtInt(TIMES.length)} ładowań jednego gracza (zadanie „złam założenie”);` },
    { short: 'wartości ciągłe, remisy usuwamy', text: 'wartości są ciągłe: sesja równa normie nic nie mówi o kierunku, więc ją usuwamy i zmniejszamy liczbę sesji (pułapka o remisach);' },
    { short: 'kształt bez znaczenia', text: 'o kształcie rozkładu nie zakładamy nic: ani dzwonu, ani symetrii, więc długi ogon i rekordowo długa sesja nie przeszkadzają.' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) => (c.reached('swiat') ? 'Górny pas: sesje i znaki; środkowy: przedział dla mediany; dolny: świat bez efektu.' : 'Sesje na osi czasu ładowania; przerywana linia to wartość odniesienia.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
