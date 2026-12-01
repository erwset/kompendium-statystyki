/**
 * LEKCJA 8.A5 „Test dwumianowy dokładny” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.A5.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, plural, verbFor } from '../../engine/format';
import { buildTestCard, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import {
  ALPHA, CENTER, CROPS, ENTRIES, LEVEL, MIRROR_FROM, REFERENCE, RESAMPLES, SERIES, STREAM_SERIES,
  barSum, binomial, cropsOf, exactCI, lessonData, pValueOf, seriesCrops, wilsonCI, type Data,
} from './model';
import { NULL_DIST, P5, keyImage, lookOf, pct1, seriesFrame, twoSidedFrame, type Extra } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data, Extra>;

export const PREDICT_TAIL = '8.A5-p-ogon';
export const SIM_DOMAIN: [number, number] = [-0.25, 23.75];

const TAILS = 2;
/** Granica z odpowiedzi: „szansa poniżej 15%” wymaga przedziału w całości pod nią. */
const TARGET = 0.15;
/** Ile razy więcej wejść (i przycięć) proponuje odpowiedź w piaskownicy. */
const MORE = 5;
const refPct = fmtPct(REFERENCE);
const pRef = fmtNum(REFERENCE, 1);
const pSmooth = fmtNum(1 - REFERENCE, 1);
const crops = (k: number): string => fmtCount(k, 'przycięcie', 'przycięcia', 'przycięć');
const entriesW = (n: number): string => fmtCount(n, 'wejście', 'wejścia', 'wejść');

/** Liczby kroków (z danych i wyniku testu). */
export function nums(c: { data: Data }) {
  const n = c.data.entries.length;
  const k = cropsOf(c.data);
  const pm = Array.from({ length: n + 1 }, (_, x) => binomialPmf(x, n, REFERENCE));
  const low = barSum(0, k, n, REFERENCE);
  const up = barSum(MIRROR_FROM, n, n, REFERENCE);
  let ways = 1;
  for (let j = 0; j < k; j++) ways = (ways * (n - j)) / (j + 1);
  return {
    n, k, pm, low, up,
    two: pValueOf(k, n, REFERENCE, 'minlike'),
    share: k / n,
    expected: n * REFERENCE,
    ways: Math.round(ways),
    powCrop: REFERENCE ** k,
    powSmooth: (1 - REFERENCE) ** (n - k),
    ex: exactCI(k, n),
    wi: wilsonCI(k, n),
  };
}

// ───────────────────────────── wzory ─────────────────────────────

/** „25 × 24 / 2”: liczba wyborów k z n zapisana jako iloczyn podzielony przez liczbę kolejności. */
function waysText(n: number, k: number): string {
  let fact = 1;
  for (let j = 2; j <= k; j++) fact *= j;
  const prod = Array.from({ length: k }, (_, j) => fmtInt(n - j)).join(' × ');
  return fact > 1 ? `${prod} / ${fmtInt(fact)}` : prod;
}

function waysFormula(c: C): LiveFormula {
  const v = nums(c);
  const expr: LiveFormula['expr'] = [];
  let fact = 1;
  for (let j = 0; j < v.k; j++) {
    if (j > 0) expr.push('×');
    expr.push(term(`wejścia do wyboru na ${j + 1}. przycięcie`, v.n - j, 0));
    fact *= j + 1;
  }
  expr.push('/', term('kolejności wybranych wejść', fact, 0));
  return formula(term(`liczba wyborów ${fmtInt(v.k)} z ${fmtInt(v.n)}`, v.ways, 0), expr, 'Wybieramy przycięte wejścia po kolei, a kolejność wyboru nie ma znaczenia.');
}

function barFormula(c: C): LiveFormula {
  const v = nums(c);
  return formula(term(`szansa dokładnie ${crops(v.k)}`, v.pm[v.k], 5, 'wynik'), [
    term(`liczba wyborów ${fmtInt(v.k)} z ${fmtInt(v.n)}`, v.ways, 0),
    '×',
    term(`${pRef} do potęgi ${fmtInt(v.k)}`, v.powCrop, 2),
    '×',
    term(`${pSmooth} do potęgi ${fmtInt(v.n - v.k)}`, v.powSmooth, 8),
  ]);
}

function oneTailFormula(c: C): LiveFormula {
  const v = nums(c);
  const expr: LiveFormula['expr'] = [];
  for (let x = 0; x <= v.k; x++) {
    if (x > 0) expr.push('+');
    expr.push(term(`szansa ${crops(x)}`, v.pm[x], 5, 'ogon'));
  }
  return formula(term('wartość p jednostronna', v.low, 5, 'p'), expr);
}

function twoTailFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  const low = term(`słupki 0–${fmtInt(v.k)}`, v.low, 5, 'ogon');
  return [
    formula(term('wartość p dwustronna', v.low + v.up, 5, 'p'), [low, '+', term(`słupki ${fmtInt(MIRROR_FROM)}–${fmtInt(v.n)}`, v.up, 5, 'ogon')], 'Reguła „słupki nie wyższe niż słupek wyniku”.'),
    formula(term('inna konwencja: podwojony ogon', TAILS * v.low, 5), [term('liczba ogonów', TAILS, 0), '×', low]),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  const sharePct = Math.round(100 * v.share);
  const refP = Math.round(100 * REFERENCE);
  return [
    formula(term('odsetek przycięć', v.share, 2, 'przyciecie'), [term('przycięcia', v.k, 0), '/', term('wejścia', v.n, 0)]),
    formula(term('różnica (punkty procentowe)', sharePct - refP, 0), [term('odsetek (%)', sharePct, 0), '−', term('wartość odniesienia (%)', refP, 0)]),
    formula(term('ryzyko względne', v.share / REFERENCE, 2), [term('odsetek', v.share, 2), '/', term('wartość odniesienia', REFERENCE, 2)]),
  ];
}

// ───────────────────────────── predykcja przed krokiem „Świat bez efektu” ─────────────────────────────

const D0 = lessonData();
const TRUTH_PCT = 100 * barSum(0, cropsOf(D0), ENTRIES, REFERENCE);

/** Werdykt: nazwana pomyłka (kilka procent, „trochę rzadko”) zawsze „daleko”. */
export function tailVerdict(guessPct: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guessPct - TRUTH_PCT);
  if (d <= 0.3) return 'trafione';
  if (guessPct >= 2) return 'daleko';
  return d <= 1 ? 'blisko' : 'daleko';
}

const predictTail: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TAIL,
  title: 'jak często wypada tak mało przycięć',
  prompt: `Załóżmy, że szansa przycięcia nadal wynosi ${refPct}. **Jak często na ${entriesW(ENTRIES)} wypadnie ${crops(CROPS)} lub mniej?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 10, step: 0.1, format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    `Przy ${refPct} spodziewamy się ok. ${fmtNum(ENTRIES * REFERENCE, 1)} przycięcia; ${fmtInt(CROPS)} to daleko od tego.`,
    `Liczą się trzy wyniki: 0, 1 i ${fmtInt(CROPS)} przycięcia. Każdy z nich wymaga, żeby gładkich było co najmniej ${entriesW(ENTRIES - CROPS)}, a gładkie wejście ma szansę ${pSmooth}.`,
    `szansa = szansa 0 + szansa 1 + szansa ${fmtInt(CROPS)} = ${Array.from({ length: CROPS + 1 }, (_, x) => P5(binomialPmf(x, ENTRIES, REFERENCE))).join(' + ')} = ${P5(TRUTH_PCT / 100)}, czyli ${fmtNum(TRUTH_PCT, 1)}%`,
  ],
  explanation: 'Wynik tak daleki od oczekiwanego zdarza się w świecie bez zmiany mniej więcej raz na sto serii: rzadziej, niż podpowiada intuicja.',
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = tailVerdict(a);
    const truth = `${fmtNum(TRUTH_PCT, 1)}%`;
    const comment =
      verdict === 'trafione'
        ? 'Dobre oko: mniej więcej raz na sto serii.'
        : a >= 2
          ? `Rzadziej: ${truth}. Słupki opadają w lewo bardzo szybko, bo każde gładkie wejście mnoży szansę przez ${pSmooth}.`
          : `Wyszło ${truth}: mniej więcej raz na sto serii.`;
    return { truthText: truth, verdict, comment };
  },
  samples: { correct: Math.round(TRUTH_PCT * 10) / 10, wrong: 4 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const v = nums(c);
      return `Testerzy wykonali ${entriesW(v.n)} do Tunelu po poprawce, przycięcie wystąpiło przy ${fmtInt(v.k)} z nich. Odsetek = przycięcia / wejścia = ${fmtInt(v.k)} / ${fmtInt(v.n)} = ${fmtPct(v.share)}. Dawna szansa ${refPct} to [[wartość odniesienia]] (reference value): przy niej spodziewalibyśmy się ${fmtInt(v.n)} × ${pRef} = ${fmtNum(v.expected, 1)} przycięcia. Na scenie przycięte wejścia przesunęły się na początek rzędu, a przerywana linia stoi tam, gdzie przy dawnej szansie kończyłyby się przycięcia.`;
    },
    why: (c) => `Wiemy, czego spodziewać się bez zmiany: ok. ${fmtNum(nums(c).expected, 1)} przycięcia. Pytamy, jak rzadki byłby wynik tak daleki od tej liczby, gdyby szansa wcale nie spadła.`,
    formulas: (c) => {
      const v = nums(c);
      return [
        formula(term('odsetek przycięć', v.share, 2, 'przyciecie'), [term('przycięcia', v.k, 0, 'przyciecie'), '/', term('wejścia', v.n, 0)]),
        formula(term(`oczekiwane przycięcia przy ${refPct}`, v.expected, 1, 'norma'), [term('wejścia', v.n, 0), '×', term('wartość odniesienia', REFERENCE, 1, 'norma')]),
      ];
    },
    animate: {
      duration: 2,
      lead: 'Przesuwamy przycięte wejścia na początek rzędu i stawiamy linię dawnej szansy.',
      frame: (prev, _next, t) => keyImage(prev, { ...lookOf(prev), sort: t, show: phase(t, 0.6, 1) }),
    },
    emphasize: () => ['przyciecie', 'norma'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    predict: predictTail,
    what: (c) => {
      const v = nums(c);
      const series = c.extra?.series ?? [];
      const few = series.filter((x) => x <= v.k).length;
      return `Gdyby szansa nadal wynosiła ${refPct}, liczba przycięć na ${entriesW(v.n)} miałaby [[rozkład dwumianowy]] (zob. 3.2) z ${fmtInt(v.n)} próbami i szansą ${pRef}. To [[rozkład zerowy]] tego testu: słupki pokazują szansę każdej liczby przycięć od 0 do ${fmtInt(v.n)}. Animacja wpuściła ${fmtInt(series.length)} serii po ${entriesW(v.n)}; w tym losowaniu ${fmtCount(few, 'seria miała', 'serie miały', 'serii miało')} ${fmtInt(v.k)} lub mniej przycięć (rachunek ze słupków: ${fmtPct(v.low, 1)}, czyli średnio ok. ${fmtCountCase(Math.round(SERIES * v.low), 'serii', 'serii')} na ${fmtInt(SERIES)}; reszta to szum losowania). Szare klocki z animacji ułożyły się w kształt słupków ze wzoru.`;
    },
    why: 'Rozkład zerowy znamy co do słupka: każdy słupek wynika ze wzoru, więc nie trzeba go przybliżać dzwonem ani szacować z danych. Losowanie serii tylko to potwierdza.',
    formulas: (c) => {
      const v = nums(c);
      const series = c.extra?.series ?? [];
      const few = series.filter((x) => x <= v.k).length;
      return [formula(term(`odsetek serii z ${fmtInt(v.k)} lub mniej przycięciami (w tym losowaniu)`, few / Math.max(1, series.length), 3), [term(`serie z ${fmtInt(v.k)} lub mniej przycięciami`, few, 0), '/', term('wszystkie serie', series.length, 0)], `Rachunek ze słupków: ${fmtPct(v.low, 1)}; różnica to szum losowania.`)];
    },
    apply: (c) => {
      const rng = c.env.rng(STREAM_SERIES);
      return { series: Array.from({ length: SERIES }, () => seriesCrops(c.data.entries.length, REFERENCE, rng)) };
    },
    animate: {
      duration: 3.5,
      lead: `Wpuszczamy ${fmtInt(SERIES)} serii po ${entriesW(ENTRIES)} z dawną szansą ${refPct}: każda seria dokłada klocek nad swoją liczbą przycięć.`,
      frame: (prev, next, t) => seriesFrame(prev, next, t),
    },
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa i jeden słupek',
    what: (c) => {
      const v = nums(c);
      return `Miarą testu jest sama liczba przycięć: ${fmtInt(v.k)}. Szansa dokładnie ${crops(v.k)} = [[liczba kombinacji|liczba wyborów]] ${fmtInt(v.k)} z ${fmtInt(v.n)} × ${pRef} do potęgi ${fmtInt(v.k)} × ${pSmooth} do potęgi ${fmtInt(v.n - v.k)} (zob. 2.8). Liczba wyborów: ${waysText(v.n, v.k)} = ${fmtInt(v.ways)}: tyle jest różnych układów, w których przycięte są dokładnie ${entriesW(v.k)}. Każdy taki układ ma szansę ${pRef} do potęgi ${fmtInt(v.k)} (${fmtNum(v.powCrop, 2)}) razy ${pSmooth} do potęgi ${fmtInt(v.n - v.k)} (${fmtFixed(v.powSmooth, 8)}) dla gładkich wejść. Razem: ${fmtInt(v.ways)} × ${fmtNum(v.powCrop, 2)} × ${fmtFixed(v.powSmooth, 8)} = ${P5(v.pm[v.k])}.`;
    },
    why: (c) => `Każdy słupek to ten sam wzór z inną liczbą przycięć. Wysokość słupka wyniku (${P5(nums(c).pm[CROPS])}) przyda się w kroku o teście dwustronnym.`,
    formulas: (c) => [waysFormula(c), barFormula(c)],
    emphasize: () => ['wynik'],
  },
  {
    id: 'jednostronnie',
    stage: 'swiat',
    title: 'Jednostronnie: czy szansa spadła',
    what: (c) => {
      const v = nums(c);
      const parts = Array.from({ length: v.k + 1 }, (_, x) => `szansa ${fmtInt(x)}`).join(' + ');
      const vals = Array.from({ length: v.k + 1 }, (_, x) => P5(v.pm[x])).join(' + ');
      return `Przyjmijmy, że pytanie ustalono przed testem: czy szansa **spadła**? Wtedy to [[test jednostronny]] (zob. 7.4) i co najmniej tak skrajne są wyniki od 0 do ${fmtInt(v.k)} przycięć. [[wartość p|Wartość p]] = ${parts} = ${vals} = ${P5(v.low)}, czyli ok. ${fmtP(v.low)}.`;
    },
    why: 'Wartość p jednostronna to suma słupków od wyniku w stronę ogona. Jeden ogon wolno wybrać tylko wtedy, gdy kierunek ustalono przed zebraniem danych.',
    formulas: (c) => [oneTailFormula(c)],
    emphasize: () => ['ogon', 'p'],
  },
  {
    id: 'dwustronnie',
    stage: 'swiat',
    title: 'Dwustronnie przy krzywym rozkładzie',
    what: (c) => {
      const v = nums(c);
      return `Pytanie „czy szansa się zmieniła” obejmuje obie strony. Rozkład nie jest symetryczny: środek leży na ${fmtNum(v.expected, 1)}, a słupki opadają w prawo wolniej niż w lewo, więc wynik ${fmtInt(v.k)} nie ma oczywistej pary po drugiej stronie. Reguła: co najmniej tak skrajne są wyniki, których słupek **nie jest wyższy** niż słupek wyniku (${P5(v.pm[v.k])}). Takie są 0–${fmtInt(v.k)} oraz ${fmtInt(MIRROR_FROM)}–${fmtInt(v.n)}; słupek ${fmtInt(MIRROR_FROM - 1)} (${P5(v.pm[MIRROR_FROM - 1])}) jest wyższy, więc nie wchodzi. Wartość p = ${P5(v.low)} + ${P5(v.up)} = ${P5(v.low + v.up)}, czyli ok. ${fmtP(v.two)}. To [[test dokładny]] (exact test): wartość p wzięta z pełnej listy możliwych wyników, bez przybliżenia, a cały rachunek to [[test dwumianowy]] (binomial test). Niektóre narzędzia podwajają jeden ogon: ${fmtInt(TAILS)} × ${P5(v.low)} = ${P5(TAILS * v.low)}. W raporcie napisz, którą konwencją liczono.`;
    },
    why: 'Przy małych liczbach liczymy dokładnie, zamiast zgadywać kształt. Reguła „słupki nie wyższe” traktuje oba ogony uczciwie także wtedy, gdy rozkład jest krzywy.',
    formulas: twoTailFormulas,
    animate: {
      duration: 3,
      lead: 'Prowadzimy poziomą linię na wysokości słupka wyniku i zapalamy wszystkie słupki, które się pod nią mieszczą.',
      frame: (prev, _next, t) => twoSidedFrame(prev, t),
    },
    emphasize: () => ['ogon', 'p', 'wynik'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Rozkład dwumianowy jest dokładny tylko wtedy, gdy te trzy warunki zachodzą; inaczej słupki pokazują świat, w którym nie żyjemy.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const v = nums(c);
      const sharePct = Math.round(100 * v.share);
      const refP = Math.round(100 * REFERENCE);
      const diff = sharePct - refP;
      const covers = v.ex.lower <= REFERENCE && REFERENCE <= v.ex.upper;
      return `Odsetek = ${fmtPct(v.share)}. Różnica = ${fmtInt(sharePct)} − ${fmtInt(refP)} = ${fmtNum(diff, 0)} [[punkt procentowy|${plural(Math.abs(diff), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}]]. [[ryzyko względne|Ryzyko względne]] (relative risk) = ${fmtFixed(v.share, 2)} / ${fmtFixed(REFERENCE, 2)} = ${fmtFixed(v.share / REFERENCE, 2)}: szansa przycięcia to ok. ${fmtFixed(v.share / REFERENCE, 2)} dawnej. Przedział dokładny ${fmtInt(LEVEL * 100)}% (Clopper–Pearson): końce to szanse ${pct1(v.ex.lower)}% i ${pct1(v.ex.upper)}%, przy których ${crops(v.k)} na ${entriesW(v.n)} ${verbFor(v.k, 'leży', 'leżą', 'leży')} akurat na granicy ogona ${fmtPct((1 - LEVEL) / 2, 1)} — tym samym rachunkiem słupków, tylko przy innej szansie niż ${refPct}. ${covers ? `Obejmuje ${refPct}` : `Nie obejmuje ${refPct}, zgodnie z p < ${fmtFixed(ALPHA, 2)}`}. [[przedział wilsona|Przedział Wilsona]] (zob. 6.6): ${pct1(v.wi.lower)} … ${pct1(v.wi.upper)}%.`;
    },
    why: (c) => {
      const v = nums(c);
      return `Poprawka najpewniej działa, ale ${entriesW(v.n)} nie mówi, czy szansa wynosi teraz ok. ${fmtInt(Math.round(100 * v.ex.lower))}%, czy ok. ${fmtInt(Math.round(100 * v.ex.upper))}%. Sama wartość p tego nie pokaże.`;
    },
    formulas: effectFormulas,
    emphasize: () => ['przedzial', 'przyciecie', 'norma'],
    caption: 'Środkowy pas: odsetek przycięć (kropka), przedział dokładny (gruba kreska), przedział Wilsona (cienka) i dawna szansa (linia przerywana).',
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const v = nums(c);
      let low = 0;
      for (let i = 0; i < sim.values.length; i++) if (sim.values[i] <= v.k) low++;
      return `Zamiast dodawać słupki, losujemy: ${fmtInt(sim.values.length)} serii po ${entriesW(v.n)}, każde z szansą ${refPct}. Serii z ${fmtInt(v.k)} lub mniej przycięciami było ${fmtInt(low)}, czyli ${fmtPct(low / sim.values.length, 2)} (rachunek: ${fmtPct(v.low, 2)}). Serii co najmniej tak skrajnych w obie strony (${fmtInt(v.k)} lub mniej albo ${fmtInt(MIRROR_FROM)} lub więcej) było ${fmtInt(sim.extreme)}: wartość p z symulacji to ok. ${fmtP(sim.pValue)} (rachunek: ${fmtP(v.two)}).`;
    },
    why: 'Test dokładny to symulacja policzona do końca: zamiast losować serie, dodajemy szanse wszystkich możliwych wyników. Symulacja daje to samo z drobnym szumem losowania.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const v = nums(c);
      return `Szansa przycięcia najpewniej spadła: p dwustronne = ${fmtP(v.two)}, jednostronne = ${fmtP(v.low)}, o ile ${entriesW(v.n)} było niezależnych i pochodziło z różnych sesji. Szacunek: ${fmtPct(v.share)} (przedział dokładny ${pct1(v.ex.lower)} … ${pct1(v.ex.upper)}%). Żeby móc powiedzieć „poniżej ${fmtPct(TARGET)}”, trzeba więcej wejść: górny koniec przedziału musi zejść pod tę granicę (piaskownica: ustaw np. ${entriesW(MORE * v.n)} i ${crops(MORE * v.k)} — ten sam odsetek ${fmtPct(v.share)} — a górny koniec przedziału dokładnego spadnie do ${pct1(exactCI(MORE * v.k, MORE * v.n).upper)}%).`;
    },
    why: 'Odpowiedź ma trzy części: kierunek z wartością p, wielkość z przedziałem i warunki, przy których obie liczby są wiarygodne.',
    formulas: (c) => [twoTailFormulas(c)[0]],
    emphasize: () => ['p', 'przedzial'],
  },
];

export default buildTestCard<Data, Extra>({
  id: '8.A5',
  title: `Poprawka w Tunelu: ${crops(CROPS)} na ${entriesW(ENTRIES)} — wystarczy?`,
  cardName: 'test dwumianowy',
  level: 'rdzeń',
  requires: ['3.2'],
  defaultSeed: 1,
  question: (c) => {
    const v = nums(c);
    return `Szansa przycięcia obrazu przy wejściu do Tunelu wynosiła **${refPct}** (zob. 2.1). Po poprawce doczytywania zasobów testerzy wykonali **${entriesW(v.n)}**: przycięcie wystąpiło **${fmtCount(v.k, 'raz', 'razy', 'razy')}** (${fmtPct(v.share)}). Przy ${refPct} spodziewalibyśmy się ${fmtInt(Math.floor(v.expected))}–${fmtInt(Math.ceil(v.expected))} przycięć. Czy szansa naprawdę spadła, czy testerom dopisało szczęście?`;
  },
  data: () => lessonData(),
  test: binomial,
  card: {
    pytanie: `szansa ≠ ${refPct}?`,
    dane: (c) => `${entriesW(c.data.entries.length)}, Tunel`,
    miara: (c) => `przycięcia = ${fmtInt(cropsOf(c.data))}`,
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'dwustronnie' },
    efekt: (c) => {
      const v = nums(c);
      return `${fmtPct(v.share)}, ${pct1(v.ex.lower)} … ${pct1(v.ex.upper)}%`;
    },
  },
  nullDist: NULL_DIST,
  simulation: {
    kind: 'permutation',
    name: 'losowanie serii wejść z dawną szansą',
    resamples: RESAMPLES,
    draw: (d, rng) => seriesCrops(d.entries.length, REFERENCE, rng),
    axis: { domain: SIM_DOMAIN, title: 'przycięcia w serii' },
    center: CENTER,
    lead: `Losujemy kolejne serie po ${entriesW(ENTRIES)} z szansą ${refPct} i liczymy przycięcia: histogram rośnie.`,
    unit: ['seria', 'serie', 'serii'],
  },
  assumptions: [
    { short: 'wejścia niezależne', text: 'wejścia są niezależne: przycięcie przy jednym wejściu nie zmienia szansy przy następnym; seria przycięć w jednej sesji to złamanie (zob. 2.1);' },
    { short: 'ta sama szansa dla każdego', text: `każde wejście ma tę samą szansę: ${entriesW(ENTRIES)} z jednej słabej maszyny to nie to samo, co ${fmtInt(ENTRIES)} z różnych (pułapka 1);` },
    { short: 'liczba wejść z góry', text: 'liczbę wejść ustalono z góry, a nie „testujemy, aż wyjdzie” (pułapka 2).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('symulacja')
      ? 'Dolny pas: histogram wylosowanych serii; pomarańczowe słupki to serie co najmniej tak skrajne jak wynik.'
      : c.reached('dwustronnie')
        ? 'Słupki pod przerywaną linią (nie wyższe niż słupek wyniku) są zapalone; ich suma to wartość p.'
        : c.reached('swiat')
          ? 'Górny pas: wejścia; dolny: świat bez efektu, szansa każdej liczby przycięć przy dawnej szansie.'
          : 'Wejścia do Tunelu po poprawce: pomarańczowe z przycięciem, niebieskie gładkie.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
