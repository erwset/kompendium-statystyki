/**
 * LEKCJA 8.E2 „Test Kołmogorowa–Smirnowa (1 próba)” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.E2.md. Ten plik: kroki karty, wiersze nakładki, rozkład D; kluczowy obraz — scene.ts.
 * Krok 4 („Świat zgodny ze specyfikacją”) ma etap 'symulacja' (histogram meczów ze specyfikacji), krok 5 — etap 'swiat'
 * (ten sam rozkład policzony dokładnie). Spec. łączy wielkość efektu i odpowiedź w jednym kroku — szablon wymaga dwóch.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, formula, term, type CardCtx, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { mean, median, sum } from '../../stats/describe';
import { oneSampleTTest } from '../../stats/htest';
import {
  ALPHA, APPROX_C, N, NULL_DOMAIN, RESAMPLES, SPEC_MEAN, UNIF, critical, drawNullD, expCdf, kolmogorovAsymptoticSf, ksTest, lessonData, medianD, nullPdf, scan, type Data,
} from './model';
import { CHART_BAND, criticalMark, ksChart, type ChartOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const D3 = (v: number): string => fmtFixed(v, 3);
const s1 = (v: number): string => `${fmtNum(v, 1)} s`;
const CRIT = critical(N).d;
const MEDIAN_D = medianD(N);
const SQRT_N = Number(Math.sqrt(N).toFixed(3));
const APPROX_CRIT = APPROX_C / SQRT_N;
const F = expCdf(SPEC_MEAN);

const SIM_MEDIAN = new WeakMap<Float64Array, number>();
function simMedian(values: Float64Array): number {
  let m = SIM_MEDIAN.get(values);
  if (m === undefined) {
    m = median(values);
    SIM_MEDIAN.set(values, m);
  }
  return m;
}

// ───────────────────────────── obraz ─────────────────────────────

function keyImage(c: C, o: Partial<ChartOptions> = {}) {
  const on = (id: string): number => (c.reached(id) ? 1 : 0);
  return [
    ...ksChart(c.data.gaps, { band: CHART_BAND, specMean: SPEC_MEAN, domain: [0, 100], climb: on('schodki'), stairs: on('schodki'), gaps: on('miara'), dMark: on('miara'), dLabel: 'leader', ...o }),
    ...criticalMark(CRIT, on('swiat')),
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_WHERE = '8.E2-p-gdzie';
export const PREDICT_MEDIAN = '8.E2-p-mediana';

const regionOf = (c: { gaps: number[] }): 'krotkie' | 'srodek' | 'dlugie' => {
  const sc = scan(c.gaps);
  const pos = sc.at / sc.xs.length;
  return pos < 1 / 3 ? 'krotkie' : pos >= 2 / 3 ? 'dlugie' : 'srodek';
};
const REGION_TEXT = { krotkie: 'przy krótkich odstępach', srodek: 'w środku', dlugie: 'przy długich odstępach' };

const predictWhere: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WHERE,
  title: 'Gdzie schodki odejdą najdalej',
  prompt: 'Klocki zaraz zbudują schodki: po każdym odstępie schodek podniesie się o jeden stopień. **Gdzie schodki najbardziej odejdą od krzywej specyfikacji?**',
  input: { type: 'choice', options: [{ id: 'krotkie', text: 'przy krótkich odstępach' }, { id: 'srodek', text: 'w środku' }, { id: 'dlugie', text: 'przy długich odstępach' }] },
  hints: [
    'Porównaj, ile krzywa obiecuje na samym początku osi, a ile odstępów leży tam w danych.',
    'Krzywa rośnie najszybciej przy krótkich odstępach; schodki rosną dopiero od pierwszego klocka.',
    'Przy najkrótszym odstępie krzywa stoi już na jednej trzeciej, a schodek przed nim — na zerze.',
  ],
  explanation: 'Specyfikacja obiecuje mnóstwo krótkich odstępów, a w danych nie ma żadnego krótszego niż najkrótszy klocek — schodki zaczynają się płasko, gdy krzywa już wyrosła.',
  reveal: (answer, state) => {
    const truth = regionOf((state as { data: Data }).data);
    const sc = scan((state as { data: Data }).data.gaps);
    const last = sc.xs.length - 1;
    const where = `Największy odstęp jest przy ${s1(sc.xs[sc.at])}: krzywa stoi na ${D3(sc.F[sc.at])}, a schodek tuż przed tym punktem na ${fmtNum(sc.at / sc.xs.length, 2)}.`;
    if (answer === truth) return { truthText: REGION_TEXT[truth], verdict: 'trafione', comment: where };
    if (answer === 'dlugie') return { truthText: REGION_TEXT[truth], verdict: 'daleko', comment: `Kusi, bo tam leżą skrajne wartości. Ale przy długich odstępach i schodki, i krzywa są już wysoko, blisko jedynki: przy ${s1(sc.xs[last])} różnica to ${D3(Math.max(sc.below[last], sc.above[last]))}. ${where}` };
    return { truthText: REGION_TEXT[truth], verdict: 'blisko', comment: `W środku schodki też leżą pod krzywą, ale coraz bliżej niej. ${where}` };
  },
  samples: { correct: 'krotkie', wrong: 'dlugie' },
};

const predictMedian: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MEDIAN,
  title: 'Typowe D, gdy wszystko gra',
  prompt: `Wyobraź sobie mecze po ${fmtInt(N)} odstępów, które naprawdę pochodzą ze specyfikacji. **Ile wynosi typowe D (mediana) w takich meczach?**`,
  input: { type: 'slider', min: 0, max: 0.5, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    `Każdy stopień schodka ma wysokość 1 / ${fmtInt(N)} = ${fmtNum(1 / N, 2)}.`,
    `Przy ${fmtInt(N)} punktach losowe odchylenia schodków od krzywej są duże — kilka stopni to nic dziwnego.`,
    `Dokładna mediana rozkładu D dla ${fmtInt(N)} wartości to ${D3(MEDIAN_D)}; histogram meczów pokaże prawie to samo.`,
  ],
  explanation: `Nawet dane prosto ze specyfikacji odchodzą od krzywej: typowe D przy ${fmtInt(N)} odstępach to ok. ${D3(MEDIAN_D)}, czyli ponad trzy stopnie schodka.`,
  reveal: (answer, state) => {
    const a = Number(answer);
    const sim = (state as { sim: { values: Float64Array } | null }).sim;
    const simText = sim ? ` W tym losowaniu mediana z ${fmtInt(sim.values.length)} meczów: ${D3(simMedian(sim.values))}.` : '';
    const truthText = `${D3(MEDIAN_D)} (dokładnie)`;
    if (Math.abs(a - MEDIAN_D) <= 0.03) return { truthText, verdict: 'trafione', comment: `Tak: przypadek sam daje kilka stopni odstępu.${simText}` };
    if (a <= 0.05) return { truthText, verdict: 'daleko', comment: `Kusi myśl, że prawdziwe dane leżą na krzywej. Ale ${fmtInt(N)} punktów to mało — schodki skaczą o ${fmtNum(1 / N, 2)} i losowo odjeżdżają od krzywej.${simText}` };
    return { truthText, verdict: Math.abs(a - MEDIAN_D) <= 0.08 ? 'blisko' : 'daleko', comment: `Typowe D to ok. ${D3(MEDIAN_D)}; nasze ${D3(ksTest(lessonData()).statistic)} jest wyraźnie większe.${simText}` };
  },
  samples: { correct: 0.18, wrong: 0.02 },
};

// ───────────────────────────── wzory ─────────────────────────────

function gapFormulas(c: C): LiveFormula[] {
  const sc = scan(c.data.gaps);
  const n = sc.xs.length;
  const i = sc.atMinus;
  const j = sc.atPlus;
  return [
    formula(term(`odstęp pod krzywą przy ${s1(sc.xs[i])}`, sc.below[i], 3, 'wynik'), [term('szansa ze specyfikacji', sc.F[i], 3, 'krzywa'), '−', term('schodek tuż przed punktem', i / n, 2, 'schodki')]),
    formula(term(`odstęp nad krzywą przy ${s1(sc.xs[j])}`, sc.above[j], 3), [term('schodek tuż po punkcie', (j + 1) / n, 2, 'schodki'), '−', term('szansa ze specyfikacji', sc.F[j], 3, 'krzywa')]),
    formula(term('D', sc.d, 3, 'wynik'), ['większy z (', term('największy pod krzywą', sc.dMinus, 3), ';', term('największy nad krzywą', sc.dPlus, 3), ')']),
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const xs = c.data.gaps;
      const t = oneSampleTTest(xs, SPEC_MEAN);
      return `Klocki na osi to ${fmtCount(xs.length, 'odstęp', 'odstępy', 'odstępów')} między zrzutami z logu meczu, od ${s1(Math.min(...xs))} do ${s1(Math.max(...xs))}. Krzywa to specyfikacja: [[rozkład wykładniczy]] (exponential distribution) ze średnią ${s1(SPEC_MEAN)}. Wysokość krzywej nad x to szansa odstępu ≤ x = 1 − e^(−x / ${fmtInt(SPEC_MEAN)}); e ≈ 2,718 to stała, a e^(−x / ${fmtInt(SPEC_MEAN)}) to szansa, że przez x sekund nie przyjdzie żaden zrzut (zob. 3.10). Szary odczyt: średnia = suma odstępów / ich liczba = ${fmtNum(sum(xs), 2)} / ${fmtInt(xs.length)} = ${fmtNum(mean(xs), 2)} s, a test t dla jednej próby (one-sample t-test) wobec ${s1(SPEC_MEAN)} daje p = ${fmtFixed(t.pValue, 2)} — test średniej nic nie znajduje.`;
    },
    why: 'Specyfikacja mówi o całym kształcie rozkładu — ile odstępów ma być krótkich, ile długich — a nie tylko o środku. Test średniej patrzy na środek, więc potrzebna jest miara, która porówna cały kształt.',
    formulas: (c) => [formula(term('średni odstęp', mean(c.data.gaps), 2), [term('suma odstępów', sum(c.data.gaps), 2), '/', term('liczba odstępów', c.data.gaps.length, 0)])],
  },
  {
    id: 'schodki',
    stage: 'miara',
    title: 'Schodki kontra krzywa',
    predict: predictWhere,
    what: (c) => {
      const sc = scan(c.data.gaps);
      const n = sc.xs.length;
      return `Klocki wspięły się jeden po drugim: po każdym odstępie schodek rośnie o 1 / ${fmtInt(n)} = ${fmtNum(1 / n, 2)}. Tak powstaje [[dystrybuanta empiryczna]] (empirical CDF): wysokość schodka nad x to odsetek odstępów z logu nie dłuższych niż x (zob. 1.8). Przy ${s1(sc.xs[0])} krzywa stoi już na ${D3(sc.F[0])}, a schodki dopiero ruszają z zera.`;
    },
    why: (c) => {
      const sc = scan(c.data.gaps);
      return `Schodki i krzywa mierzą to samo — odsetek odstępów ≤ x — więc leżą na jednym wykresie. Tam, gdzie się rozchodzą, dane nie pasują do specyfikacji: według niej ${fmtPct(sc.F[0])} odstępów jest krótszych niż ${s1(sc.xs[0])}, a w logu nie ma żadnego.`;
    },
    formulas: (c) => {
      const sc = scan(c.data.gaps);
      const n = sc.xs.length;
      return [
        formula(term('wysokość jednego stopnia', 1 / n, 2, 'schodki'), [term('jeden odstęp', 1, 0), '/', term('liczba odstępów', n, 0)]),
        formula(term(`szansa odstępu ≤ ${s1(sc.xs[0])}`, sc.F[0], 3, 'krzywa'), ['1 − e do potęgi (−', term('odstęp', sc.xs[0], 0), '/', term('średnia ze specyfikacji', SPEC_MEAN, 0), ')']),
      ];
    },
    animate: {
      duration: 3,
      lead: 'Klocki wspinają się po kolei: każdy podnosi schodek o jeden stopień.',
      frame: (_prev, next, t) => {
        const n = next.data.gaps.length;
        const climb = Array.from({ length: n }, (_, i) => ease(phase(t, (0.6 * i) / n, (0.6 * i) / n + 0.35)));
        return keyImage(next, { climb, stairs: phase(t, 0.7, 1), gaps: 0, dMark: 0 });
      },
    },
    emphasize: () => ['schodki', 'krzywa', 'klocki'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara D',
    what: (c) => {
      const sc = scan(c.data.gaps);
      const n = sc.xs.length;
      const i = sc.atMinus;
      const j = sc.atPlus;
      const where = sc.side === 'pod' ? 'pod krzywą' : 'nad krzywą';
      return `W każdym punkcie danych liczymy dwa odstępy (szare kreski). Pod krzywą: szansa ze specyfikacji − schodek tuż przed punktem. Nad krzywą: schodek tuż po punkcie − szansa ze specyfikacji. Przy ${s1(sc.xs[i])}: pod krzywą ${D3(sc.F[i])} − ${fmtNum(i / n, 2)} = ${D3(sc.below[i])}, nad krzywą ${fmtNum((i + 1) / n, 2)} − ${D3(sc.F[i])} = ${D3(sc.above[i])}${sc.above[i] < 0 ? ' (ujemny, bo schodek nawet po skoku leży pod krzywą)' : ''}. Największy odstęp nad krzywą: ${fmtNum((j + 1) / n, 2)} − ${D3(sc.F[j])} = ${D3(sc.above[j])} przy ${s1(sc.xs[j])}. D = większy z nich = ${D3(sc.d)} (${where}, przy ${s1(sc.xs[sc.at])}). To [[test Kołmogorowa–Smirnowa dla jednej próby]] (one-sample Kolmogorov–Smirnov test): miarą jest [[statystyka Kołmogorowa–Smirnowa]] (zob. 5.23), czyli największy pionowy odstęp schodków od krzywej ustalonej z góry.`;
    },
    why: 'Schodek skacze w każdym punkcie danych, więc odstęp od krzywej sprawdzamy z obu stron skoku: tuż przed nim (pod krzywą) i tuż po nim (nad krzywą). Między punktami schodek stoi, a krzywa rośnie, więc największe odstępy zawsze wypadają przy skokach.',
    formulas: gapFormulas,
    emphasize: () => ['wynik', 'odstepy'],
  },
  {
    id: 'swiat',
    stage: 'symulacja',
    title: 'Świat zgodny ze specyfikacją',
    predict: predictMedian,
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Świat zgodny ze specyfikacją to tu [[hipoteza zerowa]]: losujemy ${fmtInt(sim.values.length)} meczów po ${fmtInt(c.data.gaps.length)} odstępów prosto z rozkładu wykładniczego ze średnią ${s1(SPEC_MEAN)} — to [[metoda Monte Carlo]] — i w każdym liczymy D. W tym losowaniu mediana D wynosi ${D3(simMedian(sim.values))}: nawet dane zgodne ze specyfikacją odchodzą od krzywej o kilka stopni schodka. D co najmniej ${D3(sim.observed)} wypadło w ${fmtCount(sim.extreme, 'meczu', 'meczach', 'meczach')}, więc p z symulacji ≈ ${fmtP(sim.pValue)}. Przerywana kreska to granica ${fmtPct(ALPHA)}: ${D3(CRIT)} — D co najmniej tyle daje tylko ${fmtPct(ALPHA)} meczów zgodnych ze specyfikacją (dokładny rachunek w następnym kroku).`;
    },
    why: (c) => `Tak wygląda zwykły przypadek, gdy generator działa jak w specyfikacji. Nasze D = ${D3(c.result.statistic)} leży w prawym ogonie histogramu — takie mecze zdarzają się rzadko.`,
    formulas: (c) =>
      c.sim
        ? [formula(term('wartość p z symulacji', c.sim.pValue, 4, 'symulacja'), [term(`mecze z D ≥ ${D3(c.sim.observed)}, plus jeden`, c.sim.extreme + 1, 0), '/', term('wszystkie mecze plus jeden', c.sim.values.length + 1, 0)])]
        : [],
    emphasize: () => ['symulacja', 'wynik'],
  },
  {
    id: 'rozklad',
    stage: 'swiat',
    title: 'Rozkład D bez losowania',
    what: (c) => {
      const r = c.result;
      const pApprox = ksApproxP(c);
      return `Rozkład D w świecie zgodnym ze specyfikacją da się też policzyć dokładnie, bez losowania — to krzywa w dolnym pasie. Dla ${fmtCount(c.data.gaps.length, 'odstępu', 'odstępów', 'odstępów')}: mediana ${D3(MEDIAN_D)}, granica ${fmtPct(ALPHA)} = ${D3(CRIT)} — tylko ${fmtPct(ALPHA)} meczów zgodnych ze specyfikacją daje D co najmniej tyle. [[Wartość p]] = szansa D ≥ ${D3(r.statistic)} = ${fmtP(r.pValue)}. Ten rozkład nie zależy od tego, jaki rozkład sprawdzamy — wykładniczy, jednostajny, normalny — byle był ciągły i ustalony z góry. Dla dużej liczby wartości wystarcza przybliżenie: granica ≈ ${fmtNum(APPROX_C, 2)} / pierwiastek z liczby odstępów, tu ${D3(APPROX_CRIT)}, a p ≈ ${fmtP(pApprox)}.`;
    },
    why: 'Dlaczego jedna tablica służy wszystkim: każdy odstęp można zamienić na jego szansę ze specyfikacji (szansa odstępu ≤ x). Dane zgodne ze specyfikacją stają się wtedy równo rozsiane między 0 a 1, a pionowe odstępy schodków od krzywej się nie zmieniają — więc rozkład D jest ten sam dla każdej ciągłej krzywej ustalonej z góry.',
    formulas: (c) => [
      formula(term('wartość p', c.result.pValue, 3, 'p'), [term(`pole rozkładu D za wynikiem ${D3(c.result.statistic)}`, c.result.pValue, 3, 'ogon')]),
      formula(term(`granica ${fmtPct(ALPHA)} (przybliżenie)`, APPROX_CRIT, 3, 'granica'), [term('stała', APPROX_C, 2), '/', term('pierwiastek z liczby odstępów', SQRT_N, 3)], `Dokładnie: ${D3(CRIT)}.`),
    ],
    emphasize: () => ['granica', 'p', 'wynik'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Wartość p jest uczciwa tylko wtedy, gdy założenia stoją. W telemetrii najczęściej łamie się (b) — średnia wzięta z tych samych danych (pułapka 2) — i (c) — zaokrąglone znaczniki czasu (zadanie 3).',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const sc = scan(c.data.gaps);
      const pp = Math.round(sc.d * 100);
      const x0 = sc.xs[sc.at];
      const below = sc.xs.filter((v) => v < x0).length;
      return `Wielkością efektu jest samo D = ${D3(sc.d)} z miejscem: przy ${s1(x0)} odsetek odstępów w danych i w specyfikacji różni się o ${fmtCount(pp, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}. Specyfikacja obiecuje ${fmtPct(F(x0))} odstępów krótszych niż ${s1(x0)}, a w logu ${below === 0 ? 'nie ma żadnego' : `jest ${fmtInt(below)} z ${fmtInt(sc.xs.length)}`}.`;
    },
    why: 'D jest jednocześnie miarą testu i opisem różnicy w punktach procentowych. Przy dziesiątkach tysięcy odstępów nawet D = 0,02 dałoby małe p, a różnica 2 punktów procentowych zwykle nic nie znaczy (zadanie 2).',
    formulas: (c) => {
      const d = Number(c.result.statistic.toFixed(3));
      return [formula(term('D w punktach procentowych', d * 100, 1, 'wynik'), [term('D', d, 3), '×', '100'])];
    },
    emphasize: () => ['wynik'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const sc = scan(c.data.gaps);
      return `Odstępy nie pasują do rozkładu wykładniczego ze średnią ${s1(SPEC_MEAN)}: D = ${D3(sc.d)} przy ${s1(sc.xs[sc.at])}, p = ${fmtP(c.result.pValue)}. Średnia się zgadza (${fmtNum(mean(c.data.gaps), 2)} s), ale brakuje krótkich odstępów — zrzuty przychodzą regularniej niż w procesie Poissona; wygląda to na losowanie z przedziału ok. ${fmtNum(UNIF[0])}–${fmtNum(UNIF[1])} s. Do sprawdzenia w kodzie generatora.`;
    },
    why: 'Gracz odczuwa tę różnicę: w procesie Poissona zdarzają się serie „zrzut za zrzutem”, a tu ich nie ma. Test średniej tego nie widział, test kształtu — tak.',
    emphasize: () => ['wynik', 'p'],
  },
];

const ksApproxP = (c: C): number => kolmogorovAsymptoticSf(Math.sqrt(c.data.gaps.length) * c.result.statistic);

// ───────────────────────────── świat bez efektu i symulacja ─────────────────────────────

const nullD: ContinuousNull = {
  kind: 'continuous',
  name: () => `rozkład D dla ${fmtCount(N, 'odstępu', 'odstępów', 'odstępów')}`,
  short: () => `D dla ${fmtCount(N, 'odstępu', 'odstępów', 'odstępów')}`,
  axisTitle: 'D (największy odstęp)',
  statLabel: 'D',
  tails: 'greater',
  digits: 3,
  showFrom: 'swiat',
  domain: () => NULL_DOMAIN,
  pdf: (x) => nullPdf(x),
};

const BUF = new Float64Array(N);

export default buildTestCard<Data>({
  id: '8.E2',
  title: `Zrzuty w Arenie mają przychodzić losowo co ${fmtInt(SPEC_MEAN)} s — czy przychodzą?`,
  cardName: 'Kołmogorow–Smirnow (1)',
  level: 'rdzeń',
  requires: [],
  defaultSeed: 1,
  question: (c) => {
    const xs = c.data.gaps;
    return `Specyfikacja Areny: zrzuty zasobów przychodzą jak [[proces Poissona]] (Poisson process) — odstępy między nimi mają rozkład wykładniczy ze średnią **${s1(SPEC_MEAN)}**. W takim rozkładzie ${fmtPct(F(Math.min(...xs)))} odstępów jest krótszych niż ${s1(Math.min(...xs))}, a mediana to ${fmtNum(SPEC_MEAN * Math.LN2, 1)} s. Z logu meczu ${fmtCount(xs.length, 'odstęp', 'odstępy', 'odstępów')} (s): **${fmtList(xs.map((v) => fmtNum(v)))}**. Średnia ${fmtNum(mean(xs), 2)} s — prawie dokładnie ${fmtInt(SPEC_MEAN)}. Ale żaden odstęp nie jest krótszy niż ${s1(Math.min(...xs))}. Czy generator zrzutów działa zgodnie ze specyfikacją?`;
  },
  data: () => lessonData(),
  test: ksTest,
  card: {
    pytanie: 'zgodne ze specyf.?',
    dane: (c) => fmtCount(c.data.gaps.length, 'odstęp', 'odstępy', 'odstępów'),
    miara: (c) => `D = ${D3(c.result.statistic)}`,
    efekt: (c) => {
      const sc = scan(c.data.gaps);
      return `D = ${D3(sc.d)} (${fmtNum(sc.xs[sc.at], 1)} s)`;
    },
  },
  nullDist: nullD,
  simulation: {
    kind: 'permutation',
    name: 'mecze ze specyfikacji',
    resamples: RESAMPLES,
    draw: (_d, rng) => drawNullD(rng, BUF),
    axis: 'null',
    tails: 'greater',
    unit: ['mecz', 'mecze', 'meczów'],
    lead: 'Losujemy mecze prosto ze specyfikacji i w każdym liczymy D — histogram rośnie na tle krzywej rozkładu D.',
  },
  assumptions: [
    { short: 'odstępy niezależne', text: 'odstępy są niezależne — kolejne zrzuty się „nie pamiętają”;' },
    { short: 'rozkład ustalony z góry', text: 'rozkład ma parametry ustalone **przed** danymi — gdy średnią bierzemy z tych samych odstępów, krzywa dopasowuje się do schodków i test staje się zbyt łagodny (pułapka 2; poprawka: test Lillieforsa, zob. 8.E4);' },
    { short: 'dane ciągłe', text: 'dane są ciągłe — odstępy zaokrąglone do pełnych sekund czy klatek dają schodki skaczące paczkami i psują test (zadanie 3);' },
    { short: 'czuły w środku, słaby w ogonach', text: 'KS najlepiej widzi różnice w środku rozkładu, a słabo w ogonach — na ogony czulszy jest test Andersona–Darlinga (zob. 8.E3).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) => (c.reached('swiat') ? 'Górny wykres — schodki kontra krzywa; dolny pas — D z meczów zgodnych ze specyfikacją.' : 'Pomarańczowe klocki i schodki to dane; krzywa to specyfikacja.'),
  sandbox,
  traps,
  fixedTasks,
  sheet,
});
