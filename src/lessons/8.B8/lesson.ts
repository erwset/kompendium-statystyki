/**
 * LEKCJA 8.B8 „Test Kołmogorowa–Smirnowa (2 próby)” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B8.md. Ten plik: test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 * Histogram tasowań (odpowiednik symulacyjny) powstaje już w kroku 4 „Świat bez efektu” (etap 'symulacja');
 * krok „Odpowiednik symulacyjny” wraca do niego pod koniec karty.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { BANDS, buildTestCard, drawPerData, formula, permutationDraw, term, type CardCtx, type CardStep, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, Env, LiveFormula, ParamDef, PredictTask } from '../../engine/types';
import { mean, median, sd } from '../../stats/describe';
import { mannWhitneyU, welchTTest } from '../../stats/htest';
import {
  ALPHA, BUDGET_MS, BUILDS, FPS, MEAN_MS, POWER_SIZES, POWER_WORLDS, RESAMPLES, SD15, STREAM_POWER, STREAM_WEEK, TAIL_FROM_MS, WEEK_N,
  WEEK_TAIL_MEDIAN, WEEK_TAIL_SHIFT, TRUE_GAP, countAtMost, critical, formulaPOf, ksDInPlace, ksScan, ksTest, lessonData, nullPmf,
  pValueOf, powerFor, tieChecks, weekData, type Data,
} from './model';
import { SIM_DOMAIN, criticalMark, domainOf, ecdfChart, type ChartOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

// ───────────────────────────── liczby karty (z danych) ─────────────────────────────

const NUMS = new WeakMap<Data, ReturnType<typeof computeNums>>();
function computeNums(d: Data) {
  const s = ksScan(d.b14, d.b15);
  const sa = Float64Array.from(d.b14).sort();
  const sb = Float64Array.from(d.b15).sort();
  const checks = tieChecks(d.b14, d.b15);
  const crit = critical(s.m, s.n, ALPHA, checks);
  const tail = d.b14.filter((v) => v >= TAIL_FROM_MS).sort((x, y) => x - y);
  const maxB = Math.max(...d.b15);
  const cut = ksScan(d.b14.map((v) => (v >= TAIL_FROM_MS ? maxB : v)), d.b15);
  const mid = s.locations[Math.floor(s.locations.length / 2)];
  return {
    s, sa, sb, checks, crit, critCont: critical(s.m, s.n), tail, maxB, cutD: cut.d, mid,
    welchP: welchTTest(d.b14, d.b15).pValue,
    mwP: mannWhitneyU(d.b14, d.b15).pValue,
    share: (sorted: Float64Array, x: number): number => countAtMost(sorted, x) / sorted.length,
  };
}
function nums(d: Data) {
  let k = NUMS.get(d);
  if (!k) {
    k = computeNums(d);
    NUMS.set(d, k);
  }
  return k;
}

const sizes = (d: Data): string => `${fmtInt(d.b14.length)} + ${fmtInt(d.b15.length)}`;
const ms = (v: number): string => `${fmtNum(v, 1)} ms`;
const pText = (p: number): string => (p < 0.001 ? `p ${fmtP(p)}` : `p = ${fmtP(p)}`);
const locText = (locs: number[]): string => (locs.length > 1 ? `od ${fmtNum(locs[0])} do ${fmtNum(locs[locs.length - 1])} ms` : `przy ${ms(locs[0])}`);

// ───────────────────────────── tydzień danych (krok 8) ─────────────────────────────

const WEEK = new Map<number, Data>();
function weekOf(env: Env): Data {
  let w = WEEK.get(env.seed);
  if (!w) {
    w = weekData(env.rng(STREAM_WEEK));
    WEEK.set(env.seed, w);
  }
  return w;
}
const powerOf = (env: Env): number[] => powerFor(env.seed, () => env.rng(STREAM_POWER));
const weekShown = (c: C): boolean => c.stepId === 'wiecej' && c.env.params.tydzien === true;

// ───────────────────────────── obraz ─────────────────────────────

function keyImage(c: C, o: Partial<ChartOptions> = {}): ActorSpec[] {
  const d = weekShown(c) ? weekOf(c.env) : c.data;
  const shown = c.reached('miara') ? 1 : 0;
  return [
    ...ecdfChart(d.b14, d.b15, { band: BANDS.top, diffBand: BANDS.middle, bars: shown, dMark: shown, sweep: null, ...o }),
    ...criticalMark(nums(c.data).crit.d, c.reached('swiat') ? 1 : 0),
  ];
}

const sweepAt = (d: Data, t: number): number => {
  const [a, b] = domainOf(d.b14, d.b15);
  return a + (b - a) * t;
};

// ───────────────────────────── wzory ─────────────────────────────

function gapFormulas(c: C): LiveFormula[] {
  const k = nums(c.data);
  const x = k.mid;
  const ia = countAtMost(k.sa, x);
  const jb = countAtMost(k.sb, x);
  const fa = ia / k.s.m;
  const fb = jb / k.s.n;
  return [
    formula(term(`odsetek ≤ ${fmtNum(x)} ms, build ${BUILDS[0]}`, fa, 2, 'a'), [term('sesje nie dłuższe', ia, 0), '/', term('wszystkie sesje', k.s.m, 0)]),
    formula(term(`odsetek ≤ ${fmtNum(x)} ms, build ${BUILDS[1]}`, fb, 2, 'b'), [term('sesje nie dłuższe', jb, 0), '/', term('wszystkie sesje', k.s.n, 0)]),
    formula(term(`odstęp przy ${fmtNum(x)} ms`, fa - fb, 2, 'wynik'), [term(`odsetek, build ${BUILDS[0]}`, fa, 2, 'a'), '−', term(`odsetek, build ${BUILDS[1]}`, fb, 2, 'b')]),
    formula(term('D', k.s.d, 2, 'wynik'), [term('największy odstęp bez znaku', k.s.d, 2)]),
  ];
}

function simFormula(c: C): LiveFormula[] {
  const sim = c.sim;
  if (!sim) return [];
  return [formula(term('wartość p z tasowań', sim.pValue, 3, 'symulacja'), [term('tasowania z D ≥ wynik, plus jeden', sim.extreme + 1, 0), '/', term('wszystkie tasowania plus jeden', sim.values.length + 1, 0)])];
}

// ───────────────────────────── predykcja w kroku 4 ─────────────────────────────

const LESSON = nums(lessonData());
export const PREDICT_CRIT = '8.B8-p-granica';
const N_ALL = LESSON.s.m + LESSON.s.n;

const predictCritical: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_CRIT,
  title: `Granica ${fmtPct(ALPHA)} dla D`,
  prompt: `W świecie bez efektu etykiety buildów nic nie znaczą: ${fmtInt(N_ALL)} sesji losowo dzielimy na ${fmtInt(LESSON.s.m)} + ${fmtInt(LESSON.s.n)} i liczymy D. **Jak duże D trzeba, żeby tylko ${fmtPct(ALPHA)} tasowań dawało co najmniej tyle?**`,
  input: { type: 'slider', min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
  hints: [
    `Dwa schodki po ${fmtInt(LESSON.s.m)} kroków z tego samego rozkładu też się rozjeżdżają.`,
    `Jeden krok schodka to ${fmtFixed(1 / LESSON.s.m, 2)}. Ile takich kroków różnicy potrafi dać sam przypadek?`,
    `Granica to najmniejsze D, które daje nie więcej niż ${fmtPct(ALPHA)} podziałów: tu ${fmtFixed(LESSON.crit.d, 2)} (dla danych bez remisów ${fmtFixed(LESSON.critCont.d, 2)}).`,
  ],
  explanation: `Przy ${fmtInt(LESSON.s.m)} + ${fmtInt(LESSON.s.n)} sesjach sam przypadek daje D ≥ ${fmtFixed(LESSON.crit.d, 2)} tylko w ${fmtPct(LESSON.crit.p, 1)} podziałów — to granica. Bez remisów byłaby ${fmtFixed(LESSON.critCont.d, 2)}.`,
  reveal: (answer) => revealCritical(Number(answer)),
  samples: { correct: Math.round(LESSON.crit.d * 20) / 20, wrong: 0.15 },
};

/** Trafione: granica tych danych albo danych bez remisów; nazwana pomyłka (D poniżej naszego wyniku) zawsze „daleko”. */
function revealCritical(a: number): ReturnType<PredictTask['reveal']> {
  const lo = LESSON.crit.d;
  const hi = LESSON.critCont.d;
  const truthText = `${fmtFixed(lo, 2)} (bez remisów ${fmtFixed(hi, 2)})`;
  if (a >= lo - 0.025 && a <= hi + 0.025) {
    return { truthText, verdict: 'trafione', comment: `Tak: przy ${fmtInt(LESSON.s.m)} + ${fmtInt(LESSON.s.n)} sesjach dopiero ${fmtInt(Math.round(lo * LESSON.s.m))}–${fmtInt(Math.round(hi * LESSON.s.m))} z ${fmtInt(LESSON.s.m)} kroków różnicy jest rzadkie.` };
  }
  const comment = `Sam przypadek rozsuwa dwa schodki po ${fmtInt(LESSON.s.m)} kroków bardziej, niż się wydaje: granica to ${fmtFixed(lo, 2)}, a nasze D = ${fmtFixed(LESSON.s.d, 2)} leży poniżej.`;
  if (a < LESSON.s.d) return { truthText, verdict: 'daleko', comment };
  return { truthText, verdict: Math.abs(a - lo) <= 0.1 + 1e-9 || Math.abs(a - hi) <= 0.1 + 1e-9 ? 'blisko' : 'daleko', comment };
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nums(c.data);
      return `Schodki z lekcji o dystrybuancie (zob. 1.8) rysują się ponownie: [[dystrybuanta empiryczna]] (ECDF) każdego buildu pokazuje, jaki odsetek sesji ma czas klatki nie dłuższy niż x — dowolny czas na osi poziomej. Trzy fakty obok siebie: test Welcha p = ${fmtFixed(k.welchP, 2)} (średnie równe), [[test Manna–Whitneya]] p = ${fmtFixed(k.mwP, 2)}, a obraz wyraźnie różny — mediany ${fmtNum(median(c.data.b14), 1)} i ${fmtNum(median(c.data.b15), 1)} ms, odchylenia ${fmtFixed(sd(c.data.b14, 1), 2)} i ${fmtFixed(sd(c.data.b15, 1), 2)} ms (przez liczbę sesji − 1).`;
    },
    why: 'Pytanie „czy rozkłady się różnią” to inne pytanie niż o średnią (Welch) czy o to, czy sesja jest zwykle szybsza (Mann–Whitney); to osobna gałąź drzewa wyboru testu (zob. 7.14). Potrzebna miara, która patrzy na cały schodek.',
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara: największy odstęp',
    what: (c) => {
      const k = nums(c.data);
      const x = k.mid;
      const fa = k.share(k.sa, x);
      const fb = k.share(k.sb, x);
      const dom = domainOf(c.data.b14, c.data.b15);
      return `Pionowa linia jedzie od ${fmtNum(dom[0])} do ${fmtNum(dom[1])} ms; przy każdej wartości liczymy odstęp schodków: odstęp przy ${fmtNum(x)} ms = odsetek ≤ ${fmtNum(x)} ms w buildzie ${BUILDS[0]} − odsetek ≤ ${fmtNum(x)} ms w buildzie ${BUILDS[1]} = ${fmtFixed(fa, 2)} − ${fmtFixed(fb, 2)} = ${fmtFixed(fa - fb, 2)}. D = największy odstęp bez znaku = ${fmtFixed(k.s.d, 2)} (${locText(k.s.locations)}). To [[test Kołmogorowa–Smirnowa dla dwóch prób]] (two-sample Kolmogorov–Smirnov test): miarą jest [[statystyka Kołmogorowa–Smirnowa]] (zob. 5.23), tylko oba schodki pochodzą z prób.`;
    },
    why: 'D jest duże, gdy rozkłady różnią się czymkolwiek — przesunięciem, rozrzutem albo ogonem. To jedna liczba od 0 do 1, bez jednostek.',
    formulas: gapFormulas,
    animate: {
      duration: 4,
      lead: 'Pionowa linia jedzie od lewej do prawej; za nią rosną słupki odstępu w środkowym pasie.',
      frame: (_prev, next, t) => keyImage(next, { sweep: sweepAt(next.data, t), bars: 1, dMark: phase(t, 0.9, 1) }),
    },
    emphasize: () => ['wynik', 'a', 'b'],
  },
  {
    id: 'widzi',
    stage: 'miara',
    title: 'Co D widzi, a czego nie',
    what: (c) => {
      const k = nums(c.data);
      const n = c.data.b14.length;
      return `Odstęp ${fmtFixed(k.s.d, 2)} leży ${locText(k.s.locations)}: tam build ${BUILDS[0]} ma o ${fmtNum(k.s.d * 100)} punktów procentowych więcej szybkich sesji niż build ${BUILDS[1]}. ${fmtCount(k.tail.length, 'sesja', 'sesje', 'sesji')} z długiego ogona (${fmtList(k.tail.map((v) => fmtNum(v)))} ms) przesuwają schodek najwyżej o ${fmtInt(k.tail.length)} / ${fmtInt(n)} = ${fmtFixed(k.tail.length / n, 2)} i to dopiero na prawym końcu osi. Gdyby trwały po ${fmtNum(k.maxB)} ms, D wyniosłoby ${fmtFixed(k.cutD, 2)}${Math.abs(k.cutD - k.s.d) < 1e-12 ? ' — tyle samo' : ''}.`;
    },
    formulas: (c) => {
      const k = nums(c.data);
      return [formula(term('przesunięcie schodka przez ogon', k.tail.length / c.data.b14.length, 2), [term('sesje z długiego ogona', k.tail.length, 0), '/', term(`sesje buildu ${BUILDS[0]}`, c.data.b14.length, 0)])];
    },
    why: 'KS najlepiej widzi różnice w środku rozkładu, gdzie schodki są strome. O ogon (p95, p99) pyta test dla percentyli (zob. 8.B9); na ogony czulszy jest też test Andersona–Darlinga (część 8.E).',
    emphasize: () => ['wynik'],
  },
  {
    id: 'swiat',
    stage: 'symulacja',
    title: 'Świat bez efektu',
    predict: predictCritical,
    what: (c) => {
      const k = nums(c.data);
      const sim = c.sim;
      const over = sim ? sim.values.filter((v) => v >= k.crit.d - 1e-12).length / sim.values.length : NaN;
      return `W świecie bez efektu etykiety buildów nic nie znaczą (zob. 7.1): tasujemy ${fmtInt(k.s.m + k.s.n)} sesji na ${sizes(c.data)} i za każdym razem liczymy D — to [[test permutacyjny]] z miarą D. Histogram ${fmtInt(sim?.values.length ?? RESAMPLES)} tasowań przybliża [[rozkład permutacyjny]] D. Dokładnie, ze wszystkich podziałów: D ≥ ${fmtFixed(k.crit.d, 2)} zdarza się w ${fmtPct(k.crit.p, 1)} podziałów — to granica ${fmtPct(ALPHA)}, czyli ${fmtInt(Math.round(k.crit.d * k.s.m))} z ${fmtInt(k.s.m)} kroków (w tasowaniach: ${fmtPct(over, 1)}). Dla danych bez remisów granica wynosi ${fmtFixed(k.critCont.d, 2)}.`;
    },
    why: (c) => `Dwa schodki po ${fmtInt(c.data.b14.length)} kroków rozjeżdżają się bardzo przy samym przypadku. Nasze D = ${fmtFixed(nums(c.data).s.d, 2)} wygląda na dużo, ale trzeba je porównać z tym histogramem.`,
    emphasize: () => ['granica', 'symulacja', 'wynik'],
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p',
    what: (c) => {
      const k = nums(c.data);
      const sim = c.sim!;
      return `[[Wartość p]] = odsetek podziałów z D co najmniej ${fmtFixed(k.s.d, 2)} = ${fmtP(c.result.pValue)}, policzony dokładnie ze wszystkich podziałów, z remisami. Z tasowań: ${fmtInt(sim.extreme + 1)} / ${fmtInt(sim.values.length + 1)} = ${fmtFixed(sim.pValue, 3)} (skrajne plus jeden przez tasowania plus jeden). Wzór dokładny dla danych ciągłych (scipy, method='exact') daje ${fmtP(formulaPOf(c.result))}: zakłada brak remisów, a przy zapisie w całych ms jest zbyt ostrożny (pułapka 2).`;
    },
    why: (c) => `Przy ${sizes(c.data)} sesjach nawet tak różne kształty mieszczą się w przypadku. To jeszcze nie dowód, że rozkłady są takie same (pułapka 1).`,
    formulas: (c) => [formula(term('wartość p (wszystkie podziały)', c.result.pValue, 3, 'p'), [term(`szansa podziału z D ≥ ${fmtFixed(c.result.statistic, 2)}`, c.result.pValue, 3, 'ogon')]), ...simFormula(c)],
    emphasize: () => ['p', 'symulacja'],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c.data);
      const a = k.share(k.sa, BUDGET_MS);
      const b = k.share(k.sb, BUDGET_MS);
      const pp = Math.round(Math.abs(a - b) * 100);
      const same = Math.abs(Math.abs(a - b) - k.s.d) < 1e-12;
      return `Wielkość efektu to samo D = ${fmtFixed(k.s.d, 2)} z miejscem. Poniżej budżetu ${fmtNum(FPS)} kl./s (${fmtNum(BUDGET_MS)} ms) leży ${fmtPct(a)} sesji buildu ${BUILDS[0]} i ${fmtPct(b)} sesji buildu ${BUILDS[1]} — różnica ${fmtInt(pp)} punktów procentowych${same ? ', dokładnie D' : ''}. W raporcie: „build ${BUILDS[1]} ma o ${fmtInt(pp)} punktów procentowych ${a > b ? 'mniej' : 'więcej'} sesji szybszych niż ${fmtNum(BUDGET_MS)} ms”.`;
    },
    formulas: (c) => {
      const k = nums(c.data);
      const a = k.share(k.sa, BUDGET_MS);
      const b = k.share(k.sb, BUDGET_MS);
      return [formula(term(`różnica odsetków poniżej ${fmtNum(BUDGET_MS)} ms`, a - b, 2, 'wynik'), [term(`odsetek, build ${BUILDS[0]}`, a, 2, 'a'), '−', term(`odsetek, build ${BUILDS[1]}`, b, 2, 'b')])];
    },
    why: 'D jest jednocześnie miarą testu i opisem różnicy: mówi, o ile punktów procentowych różnią się odsetki sesji w miejscu największego rozjazdu.',
    emphasize: () => ['wynik', 'budzet'],
  },
  {
    id: 'wiecej',
    stage: 'efekt',
    title: 'Więcej danych',
    controls: ['tydzien'],
    what: (c) => {
      const w = weekOf(c.env);
      const s = ksScan(w.b14, w.b15);
      const crit = critical(s.m, s.n);
      const p = pValueOf(s.m, s.n, s.gap).p;
      const pw = powerOf(c.env);
      const at = (n: number): number => pw[POWER_SIZES.indexOf(n)];
      return `Przełącznik „tydzień danych” pokazuje ${fmtInt(WEEK_N)} + ${fmtInt(WEEK_N)} sesji z dwóch generatorów (nowe losowanie): build ${BUILDS[0]} = ${fmtNum(WEEK_TAIL_SHIFT, 0)} ms + część losowa z długim ogonem (mediana ${fmtNum(WEEK_TAIL_MEDIAN, 1)} ms), build ${BUILDS[1]} = dzwon (średnia ${fmtNum(MEAN_MS, 2)} ms, odchylenie ${fmtNum(SD15, 1)} ms); średnie są równe. Prawdziwa odległość schodków, bez losowania, to ${fmtFixed(TRUE_GAP.d, 3)} przy ${ms(TRUE_GAP.at)}. W tym losowaniu D = ${fmtFixed(s.d, 2)} przy ${ms(s.locations[0])}, granica ${fmtPct(ALPHA)} dla ${fmtInt(s.m)} + ${fmtInt(s.n)} to ${fmtFixed(crit.d, 2)}, ${pText(p)}${s.d >= crit.d - 1e-12 ? '' : ' — ten tydzień akurat nie wystarczył'}. W ${fmtInt(POWER_WORLDS)} symulowanych tygodniach KS wykrył różnicę w ${fmtPct(at(WEEK_N))} z nich; przy ${fmtInt(POWER_SIZES[0])} + ${fmtInt(POWER_SIZES[0])} sesjach — tylko w ${fmtPct(at(POWER_SIZES[0]))}.`;
    },
    why: (c) => {
      const pw = powerOf(c.env);
      const big = pw[POWER_SIZES.indexOf(WEEK_N)];
      return `Wynik z kroku „Wartość p” znaczył „za mało danych”, nie „brak różnicy”: przy ${fmtInt(WEEK_N / POWER_SIZES[0])} razy większej liczbie sesji ta sama prawdziwa różnica ${big >= 0.9 ? 'prawie zawsze' : 'zwykle'} wychodzi — to [[moc testu]] (zob. 7.3).`;
    },
    caption: (c) => (weekShown(c) ? `Tydzień danych: ${fmtInt(WEEK_N)} + ${fmtInt(WEEK_N)} sesji z generatorów; dolny pas — wciąż tasowania danych lekcji.` : 'Włącz „tydzień danych”, żeby zobaczyć schodki z większej próby.'),
    emphasize: () => ['wynik'],
  },
  {
    id: 'odpowiednik',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim!;
      return `Odpowiednik symulacyjny już widzieliśmy: histogram z kroku „Świat bez efektu” to test permutacyjny (zob. 8.B1), tylko z miarą D — p ≈ ${fmtP(sim.pValue)} z ${fmtInt(sim.values.length)} tasowań. Rachunek „wszystkie podziały” (${fmtP(c.result.pValue)}) to ten sam test policzony dokładnie, bez losowania. Wzór Kołmogorowa (bez tasowania, ${fmtP(formulaPOf(c.result))}) jest jego skrótem dla danych bez remisów.`;
    },
    why: 'Znany algorytm, nowa miara: tasowanie działa z każdą miarą, także z D, i samo uwzględnia remisy.',
    formulas: simFormula,
    emphasize: () => ['symulacja'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c.data);
      const pw = powerOf(c.env);
      const at = (n: number): number => pw[POWER_SIZES.indexOf(n)];
      return `${sizes(c.data)} sesji nie wystarcza: D = ${fmtFixed(k.s.d, 2)}, p = ${fmtP(c.result.pValue)} (wzór bez remisów: ${fmtP(formulaPOf(c.result))}), a różnicę tak dużą jak prawdziwa test przy tej liczbie sesji wykrywa tylko w ok. ${fmtPct(at(POWER_SIZES[0]))} światów. Tydzień danych (${fmtInt(WEEK_N)} + ${fmtInt(WEEK_N)}) rozstrzyga w ok. ${fmtPct(at(WEEK_N))} światów: rozkłady są różne, choć średnie są równe — build ${BUILDS[1]} ma mniej sesji poniżej ${fmtNum(BUDGET_MS)} ms i krótszy ogon.`;
    },
    why: 'Gdy pytanie brzmi „czy coś się zmieniło w rozkładzie”, KS jest uczciwym testem — pod warunkiem dość wielu sesji i jednej wartości na sesję.',
    emphasize: () => ['wynik', 'p'],
  },
];

const params: ParamDef[] = [
  { id: 'tydzien', label: `tydzień danych (${fmtInt(WEEK_N)} + ${fmtInt(WEEK_N)})`, kind: 'toggle', default: false, help: 'Zamiast sesji z karty pokazuje schodki z większej próby z generatorów obu buildów (nowe losowanie, zależne od ziarna).' },
];

const NULL_PMF = nullPmf(LESSON.s.m, LESSON.s.n, LESSON.checks);
const nullD: DiscreteNull = {
  kind: 'discrete',
  name: () => `rozkład D ze wszystkich podziałów ${fmtInt(LESSON.s.m)} + ${fmtInt(LESSON.s.n)} sesji`,
  short: () => `tasowanie ${fmtInt(LESSON.s.m)} + ${fmtInt(LESSON.s.n)}`,
  axisTitle: 'D',
  statLabel: 'D',
  tails: 'greater',
  showFrom: 'swiat',
  pmf: () => NULL_PMF,
};

export default buildTestCard<Data>({
  id: '8.B8',
  title: 'Średnia ta sama — czy rozkłady też?',
  cardName: 'Kołmogorow–Smirnow',
  level: 'rdzeń',
  requires: [],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c.data);
    return `Arena, build ${BUILDS[0]} i build ${BUILDS[1]} — te same ${sizes(c.data)} sesji co w lekcji o schodkach (zob. 1.8), jeden pomiar czasu klatki na sesję. ${Math.abs(mean(c.data.b14) - mean(c.data.b15)) < 1e-9 ? `Średnia w obu buildach to dokładnie **${fmtNum(mean(c.data.b14), 2)} ms**` : `Średnie to **${fmtNum(mean(c.data.b14), 2)} ms** i **${fmtNum(mean(c.data.b15), 2)} ms**`}, więc test Welcha daje p = ${fmtFixed(k.welchP, 2)}. Ale schodki wyglądają zupełnie inaczej: build ${BUILDS[0]} ma długi ogon (${fmtList(k.tail.map((v) => fmtNum(v)))} ms), build ${BUILDS[1]} jest wąski. Czy da się testem rozstrzygnąć „rozkłady są różne”, a nie tylko „średnie są różne” — i ile sesji do tego potrzeba?`;
  },
  data: () => lessonData(),
  test: ksTest,
  card: {
    pytanie: 'rozkłady różne?',
    dane: (c) => `${sizes(c.data)} sesji`,
    miara: { value: (c) => `D = ${fmtFixed(c.result.statistic, 2)}`, at: 'miara' },
    swiat: { value: (c) => `tasowanie ${sizes(c.data)}`, at: 'swiat' },
    efekt: (c) => {
      const l = nums(c.data).s.locations;
      return `D = ${fmtFixed(c.result.statistic, 2)} (${l.length > 1 ? `${fmtNum(l[0])}–${fmtNum(l[l.length - 1])}` : fmtNum(l[0], 1)} ms)`;
    },
  },
  nullDist: nullD,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => permutationDraw(d.b14, d.b15, ksDInPlace)),
    axis: { domain: SIM_DOMAIN, title: 'D z tasowania' },
    tails: 'greater',
    lead: 'Tasujemy etykiety buildów i liczymy D od nowa — histogram rośnie, a pomarańczowe słupki to tasowania z D co najmniej takim jak nasze.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne i każda daje jedną wartość — klatki jednej sesji najpierw agregujemy (pułapka 3);' },
    { short: 'bez efektu: ten sam rozkład', text: 'w świecie bez efektu oba buildy mają ten sam rozkład czasu klatki ([[wymienialność]]) — tylko wtedy tasowanie etykiet jest uczciwe;' },
    { short: 'remisy: p z podziałów', text: 'wzór Kołmogorowa zakłada dane ciągłe; przy remisach (zapis w całych ms) p liczymy z tasowań albo ze wszystkich podziałów (pułapka 2).' },
  ],
  steps,
  params,
  scene: (c) => keyImage(c),
  caption: (c) => (c.reached('swiat') ? 'Górny pas — schodki; środkowy — odstęp w każdym miejscu; dolny — D z tasowań.' : `Schodki: niebieski build ${BUILDS[0]} (przed), pomarańczowy build ${BUILDS[1]} (po).`),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
