/**
 * LEKCJA 8.C1 „Test t dla par” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.C1.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { ease, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { buildTestCard, drawPerData, formula, stepOf, tCritical, term, tNull, type CardCtx, type CardStep } from '../../engine/testCard';
import type { ActorSpec, LiveFormula, PredictTask } from '../../engine/types';
import { normalQuantile } from '../../stats/dist';
import { shapiroWilk } from '../../stats/htest';
import { ALPHA, BOOT_RESAMPLES, BUILDS, DIFF_DOMAIN, EXACT_FLIP, FLIP_LAYOUTS, LEVEL, N, RESAMPLES, VALUE_DOMAIN, bootMeanDraw, diffsOf, flipExtreme, lessonData, meanOf, pairedT, sdOf, signFlipDraw, type Data } from './model';
import { diffStrip, qqBand, topBand } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const STEP_IDS = ['dane', 'roznice', 'szum', 'miara-t', 'swiat', 'efekt', 'zalozenia', 'symulacja', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_IDS)[number]): number => STEP_IDS.indexOf(id) + 1;

/** Liczby karty tak, jak je pokazujemy (z wyniku testu i danych). */
export function nums(c: { data: Data; result: C['result'] }) {
  const r = c.result;
  const diffs = diffsOf(c.data);
  const n = diffs.length;
  const sum = diffs.reduce((a, b) => a + b, 0);
  const mean = stepOf(r, 'mean');
  const sd = stepOf(r, 'sd');
  const se = stepOf(r, 'standardError');
  const df = stepOf(r, 'df');
  const crit = tCritical(df, LEVEL);
  const margin = crit * se;
  const sdBefore = sdOf(c.data.before, 1);
  const sdAfter = sdOf(c.data.after, 1);
  const sdPlayers = (sdBefore + sdAfter) / 2;
  const groupSe = Math.sqrt(sdBefore ** 2 / n + sdAfter ** 2 / n);
  const improved = diffs.filter((d) => d < 0).length;
  return { diffs, n, sum, mean, sd, se, df, crit, margin, lo: mean - margin, hi: mean + margin, t: r.statistic, p: r.pValue, dz: mean / sd, sdBefore, sdAfter, sdPlayers, dPlayers: mean / sdPlayers, groupSe, improved };
}

const sqrtN = (n: number): number => Math.sqrt(n);

const meanFormula = (c: C): LiveFormula => {
  const k = nums(c);
  return formula(term('średnia różnic', k.mean, 1, 'srednia'), [term('suma różnic', k.sum, 1, 'roznice'), '/', term('liczba par', k.n, 0)]);
};

function seFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const ss = k.sd ** 2 * (k.n - 1);
  return [
    formula(term('odchylenie różnic', k.sd, 4), ['pierwiastek z (', term('suma kwadratów odchyleń od średniej', ss, 4), '/', term('(liczba par − 1)', k.n - 1, 0), ')']),
    formula(term('błąd standardowy', k.se, 4, 'szum'), [term('odchylenie różnic', k.sd, 4), '/', term('pierwiastek z liczby par', sqrtN(k.n), 4)]),
  ];
}

const tFormula = (c: C): LiveFormula => {
  const k = nums(c);
  return formula(term('t', k.t, 2, 't'), [term('średnia różnic', k.mean, 1, 'srednia'), '/', term('błąd standardowy', k.se, 4, 'szum')]);
};

function worldFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('stopnie swobody', k.df, 0), [term('liczba par', k.n, 0), '−', '1']),
    formula(term('wartość p', k.p, 4, 'p'), ['2', '×', term(`szansa, że t (${fmtInt(k.df)} stopni) spadnie poniżej ${fmtFixed(-Math.abs(k.t), 2)}`, k.p / 2, 4, 'ogon')], `Granica ${fmtPct(ALPHA)} przy ${fmtInt(k.df)} stopniach: ${fmtFixed(k.crit, 3)}; dzwon dałby ${fmtFixed(normalQuantile(1 - ALPHA / 2), 2)}.`),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('margines', k.margin, 4), [term('granica t', k.crit, 3), '×', term('błąd standardowy', k.se, 4, 'szum')]),
    formula(term('dolny koniec przedziału', k.lo, 2, 'przedzial'), [term('średnia różnic', k.mean, 1, 'srednia'), '−', term('margines', k.margin, 4)]),
    formula(term('górny koniec przedziału', k.hi, 2, 'przedzial'), [term('średnia różnic', k.mean, 1, 'srednia'), '+', term('margines', k.margin, 4)]),
    formula(term('d dla różnic', k.dz, 2), [term('średnia różnic', k.mean, 1, 'srednia'), '/', term('odchylenie różnic', k.sd, 4)]),
    formula(term('odchylenie graczy', k.sdPlayers, 2), ['(', term('odchylenie przed', k.sdBefore, 2), '+', term('odchylenie po', k.sdAfter, 2), ')', '/', '2']),
    formula(term('d Cohena w skali graczy', k.dPlayers, 2), [term('średnia różnic', k.mean, 1, 'srednia'), '/', term('odchylenie graczy', k.sdPlayers, 2)]),
  ];
}

// ───────────────────────────── predykcja przed krokiem „miara t” ─────────────────────────────

const REF = nums({ data: lessonData(), result: pairedT(lessonData()) });
export const PREDICT_T = '8.C1-p-t';
/** Typowe pomyłki: szum z grup (8.C0) i dzielenie przez odchylenie różnic zamiast błędu standardowego. */
export const T_MISTAKES = [Math.abs(REF.mean / REF.groupSe), Math.abs(REF.dz)];

export function guessVerdict(a: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const g = Math.abs(a);
  if (T_MISTAKES.some((m) => Math.abs(g - m) <= 0.1)) return 'daleko';
  const off = Math.abs(g - Math.abs(truth));
  return off <= 0.05 ? 'trafione' : off <= 0.3 ? 'blisko' : 'daleko';
}

const predictT: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_T,
  title: 'Ile błędów standardowych do zera?',
  prompt: `Średnia różnic to ${fmtNum(REF.mean, 1)} ms, błąd standardowy policzony z różnic — ${fmtFixed(REF.se, 4)} ms. **Ile błędów standardowych dzieli ${fmtNum(REF.mean, 1)} od zera?**`,
  input: { type: 'number', min: 0, max: 20, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Szum to błąd standardowy z poprzedniego kroku, nie odchylenie różnic.',
    'Podziel odległość średniej od zera przez jeden błąd standardowy.',
    `${fmtNum(Math.abs(REF.mean), 1)} / ${fmtFixed(REF.se, 4)} — wynik bez znaku.`,
  ],
  explanation: 'Iloraz „średnia różnic przez błąd standardowy” to miara t (tu bez znaku). Szum liczymy z różnic: każdy gracz porównany sam ze sobą.',
  reveal: (answer, state) => {
    const truth = Math.abs((state as { result: C['result'] }).result.statistic);
    const a = typeof answer === 'number' ? answer : Number(answer);
    const verdict = guessVerdict(a, truth);
    const g = Math.abs(a);
    let comment = `Średnia różnic leży ${fmtFixed(truth, 2)} błędu standardowego od zera.`;
    if (Math.abs(g - T_MISTAKES[0]) <= 0.1) comment = `To ${fmtFixed(T_MISTAKES[0], 2)} — szum testu grup (${fmtFixed(REF.groupSe, 3)} ms, zob. 8.C0). Przy parach szum liczymy z różnic, a różnice są dużo ciaśniejsze niż rozrzut graczy.`;
    else if (Math.abs(g - T_MISTAKES[1]) <= 0.1) comment = `To ${fmtFixed(T_MISTAKES[1], 2)} — podzielone przez odchylenie różnic. Szum średniej jest mniejszy: odchylenie dzielimy jeszcze przez pierwiastek z liczby par.`;
    return { truthText: fmtFixed(truth, 2), verdict, comment };
  },
  samples: { correct: Math.round(Math.abs(REF.t) * 100) / 100, wrong: Math.round(T_MISTAKES[1] * 100) / 100 },
};

// ───────────────────────────── scena ─────────────────────────────

const PARAMS = [{ id: 'qq', label: 'wykres kwantyl–kwantyl różnic', kind: 'toggle' as const, default: false }];

function stripActors(c: C, extra: { show?: number; mean?: number; fly?: number; animate?: boolean } = {}): ActorSpec[] {
  const k = nums(c);
  const reached = c.reached('roznice') ? 1 : 0;
  const se = c.reached('szum') ? 1 : 0;
  const ci = c.reached('efekt') ? 1 : 0;
  const summary = ci ? `przedział ${fmtFixed(k.lo, 2)} … ${fmtFixed(k.hi, 2)} ms` : se ? `średnia ${fmtNum(k.mean, 1)} ± ${fmtFixed(k.se, 4)} ms` : `średnia ${fmtNum(k.mean, 1)} ms`;
  const top = topBand(c.data.before, c.data.after, { domain: VALUE_DOMAIN });
  return diffStrip(k.diffs, {
    domain: DIFF_DOMAIN,
    show: extra.show ?? reached,
    mean: extra.mean ?? reached,
    se,
    ci,
    interval: [k.lo, k.hi],
    summary,
    ...(extra.animate ? { from: top.mids, fly: extra.fly ?? 1 } : {}),
  });
}

function sceneOf(c: C): ActorSpec[] {
  const diffs = diffsOf(c.data);
  const qq = c.stepId === 'zalozenia' && c.env.params.qq === true;
  const top = qq ? qqBand(diffs, { domain: DIFF_DOMAIN }) : topBand(c.data.before, c.data.after, { domain: VALUE_DOMAIN }).actors;
  return [...top, ...stripActors(c)];
}

// ───────────────────────────── kroki ─────────────────────────────

const SW = shapiroWilk(diffsOf(lessonData()));

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nums(c);
      return `${fmtInt(k.n)} graczy Areny, każdy zmierzony dwa razy: przed buildem ${BUILDS[1]} i po nim. Zmiana średnich = ${fmtNum(meanOf(c.data.after), 1)} − ${fmtNum(meanOf(c.data.before), 1)} = ${fmtNum(k.mean, 1)} ms. Nitki łączą klocki tego samego gracza: ${fmtInt(k.improved)} z ${fmtInt(k.n)} prowadzi w lewo, czyli do krótszego czasu klatki. Jednostką jest gracz.`;
    },
    why: (c) => `Wejściem testu nie są dwie grupy, tylko ${fmtInt(nums(c).n)} różnic, po jednej na gracza. Rozrzut między graczami (ok. ${fmtNum(nums(c).sdPlayers, 0)} ms) nie wchodzi do rachunku (zob. 8.C0).`,
    formulas: (c) => [formula(term('zmiana średnich', nums(c).mean, 1, 'srednie'), [term('średnia po', meanOf(c.data.after), 1), '−', term('średnia przed', meanOf(c.data.before), 1)])],
    emphasize: () => ['nitki', 'srednie'],
  },
  {
    id: 'roznice',
    stage: 'miara',
    title: 'Różnice',
    what: (c) => {
      const k = nums(c);
      return `Dla każdego gracza różnica = czas po − czas przed, np. gracz 1: ${fmtNum(c.data.after[0], 1)} − ${fmtNum(c.data.before[0], 1)} = ${fmtNum(k.diffs[0], 1)} ms. Klocki różnic lądują w środkowym pasie. Średnia różnic = suma różnic / liczba par = ${fmtNum(k.sum, 1)} / ${fmtInt(k.n)} = ${fmtNum(k.mean, 1)} ms.`;
    },
    why: (c) => `Od tej chwili pracujemy na jednej próbie: ${fmtInt(nums(c).n)} liczb, każda mówi, o ile zmienił się jeden gracz.`,
    formulas: (c) => [meanFormula(c)],
    animate: {
      duration: 2.5,
      lead: 'Nitki zsuwają się do środkowego pasa i stają się klockami różnic.',
      frame: (_prev, next, t) => [
        ...topBand(next.data.before, next.data.after, { domain: VALUE_DOMAIN }).actors,
        ...stripActors(next, { show: Math.min(1, t * 3), mean: phase(t, 0.75, 1), fly: ease(phase(t, 0, 0.8)), animate: true }),
      ],
    },
    emphasize: () => ['roznice', 'srednia'],
  },
  {
    id: 'szum',
    stage: 'miara',
    title: 'Szum średniej różnic',
    what: (c) => {
      const k = nums(c);
      return `Rozrzut różnic: [[odchylenie standardowe]] (standard deviation) liczone przez (liczba par − 1), czyli przez ${fmtInt(k.n - 1)} (zob. 1.4), wynosi ${fmtFixed(k.sd, 4)} ms. [[Błąd standardowy]] (standard error) = odchylenie różnic / pierwiastek z liczby par = ${fmtFixed(k.sd, 4)} / ${fmtFixed(sqrtN(k.n), 4)} = ${fmtFixed(k.se, 4)} ms. Na scenie to wąs wokół średniej.`;
    },
    why: (c) => {
      const k = nums(c);
      return `Tyle typowo „pływałaby” średnia zmiana, gdybyśmy wzięli innych ${fmtInt(k.n)} graczy. Szum z różnic to ${fmtFixed(k.se, 4)} ms, a test grup miał ${fmtFixed(k.groupSe, 4)} ms (zob. 8.C0).`;
    },
    formulas: seFormulas,
    emphasize: () => ['szum', 'srednia'],
  },
  {
    id: 'miara-t',
    stage: 'miara',
    title: 'Miara testowa',
    predict: predictT,
    what: (c) => {
      const k = nums(c);
      return `t = średnia różnic / błąd standardowy = ${fmtNum(k.mean, 1)} / ${fmtFixed(k.se, 4)} = ${fmtFixed(k.t, 2)}. To [[test t dla par]] (paired t-test): [[test t]] dla jednej próby (zob. 8.A2) policzony na różnicach w parach, z wartością odniesienia 0.`;
    },
    why: (c) => `Sygnał przez szum, ale szum liczony z różnic. Średnia zmiana leży ponad ${fmtInt(Math.floor(Math.abs(nums(c).t)))} błędy standardowe od zera.`,
    formulas: (c) => [tFormula(c)],
    emphasize: () => ['srednia', 'szum', 'zero'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu i wartość p',
    what: (c) => {
      const k = nums(c);
      return `Gdyby build nie zmieniał niczego, średnia różnic krążyłaby wokół 0, a t miałoby [[rozkład t]] (t distribution) o liczbie par − 1 = ${fmtInt(k.n)} − 1 = ${fmtInt(k.df)} [[stopnie swobody|stopniach swobody]] (zob. 3.16). [[Wartość p]] = 2 × szansa, że t spadnie poniżej ${fmtFixed(-Math.abs(k.t), 2)}, czyli 2 × ${fmtFixed(k.p / 2, 4)} = ${fmtFixed(k.p, 4)}. Granica ${fmtPct(ALPHA)} to ${fmtFixed(k.crit, 3)}, dalej niż ${fmtFixed(normalQuantile(1 - ALPHA / 2), 2)} z dzwonu, bo przy ${fmtInt(k.df)} stopniach ogony rozkładu t są grubsze.`;
    },
    why: 'Zmiana tej wielkości przy takim szumie prawie się nie zdarza, gdy efektu nie ma. Wartość p nie jest szansą, że efekt istnieje.',
    formulas: worldFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu i przedział',
    what: (c) => {
      const k = nums(c);
      return `[[Przedział ufności]] ${fmtInt(LEVEL * 100)}% = średnia różnic ± granica t × błąd standardowy. Margines = ${fmtFixed(k.crit, 3)} × ${fmtFixed(k.se, 4)} = ${fmtFixed(k.margin, 4)} ms, więc przedział sięga od ${fmtNum(k.mean, 1)} − ${fmtFixed(k.margin, 4)} = ${fmtFixed(k.lo, 2)} do ${fmtNum(k.mean, 1)} + ${fmtFixed(k.margin, 4)} = ${fmtFixed(k.hi, 2)} ms (zob. 6.6).

Dwie liczby d. [[d dla różnic]] (standardized mean change, d_z) = średnia różnic / odchylenie różnic = ${fmtNum(k.mean, 1)} / ${fmtFixed(k.sd, 4)} = ${fmtFixed(k.dz, 2)}: mówi, jak stała jest zmiana u graczy. [[d cohena|d Cohena]] (Cohen's d) w skali graczy = średnia różnic / odchylenie graczy = ${fmtNum(k.mean, 1)} / ${fmtFixed(k.sdPlayers, 2)} = ${fmtFixed(k.dPlayers, 2)}: mówi, jak duża jest zmiana wobec różnic między graczami (odchylenie graczy to średnia z ${fmtFixed(k.sdBefore, 2)} i ${fmtFixed(k.sdAfter, 2)} ms).`;
    },
    why: 'Do raportu idzie zmiana w ms z przedziałem. d dla różnic nie porównuj z d z badań na grupach (zob. 7.5): rośnie, gdy zmiana jest równa u wszystkich, nawet jeśli jest mała.',
    formulas: effectFormulas,
    emphasize: () => ['przedzial', 'srednia'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    controls: ['qq'],
    what: () =>
      `Karta wymienia, kiedy wynikowi wierzyć: ${ASSUMPTIONS.map((a, i) => `(${'abcd'[i]}) ${a.text}`).join(' ')}

Przełącznik „wykres kwantyl–kwantyl różnic” rysuje w górnym pasie [[wykres kwantyl–kwantyl]] (Q–Q plot): ${fmtInt(N)} różnic na tle prostej dzwonu. Punkty leżą blisko prostej; test Shapiro–Wilka daje p = ${fmtFixed(SW.pValue, 2)} — tylko jako informacja (test w 8.E4).`,
    why: '(a) i (b) są ważniejsze od (c): przy złamanym (a) wartość p jest fałszywa przy każdej liczbie par, a kłopot z (c) maleje, gdy par przybywa.',
    emphasize: () => ['roznice', 'prosta'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c);
      const iv = sim.interval;
      return `Sceptyk mówi: „zmiana nie ma kierunku”. Wtedy każda różnica mogła równie dobrze mieć przeciwny znak. Losowo odwracamy znaki ${fmtInt(k.n)} różnic ${fmtInt(sim.values.length)} razy i za każdym razem liczymy t: wyników co najmniej tak skrajnych jak ${fmtFixed(k.t, 2)} było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtFixed(sim.pValue, 4)}. Bez losowania: układów znaków jest ${fmtInt(FLIP_LAYOUTS)}, a ${fmtInt(flipExtreme())} z nich daje średnią co najmniej ${fmtNum(Math.abs(k.mean), 1)} ms od zera, więc p = ${fmtInt(flipExtreme())} / ${fmtInt(FLIP_LAYOUTS)} = ${fmtFixed(EXACT_FLIP.pValue, 4)} (szczegóły w 8.C4).${iv ? ` [[Bootstrap]] różnic (${fmtInt(BOOT_RESAMPLES)} losowań ze zwracaniem) daje przedział ok. ${fmtFixed(iv.lower, 2)} … ${fmtFixed(iv.upper, 2)} ms.` : ''}`;
    },
    why: `Trzy drogi, ten sam wniosek. Wzór t to skrót, który działa przy założeniach z kroku ${stepNo('zalozenia')}.`,
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c);
      return `Czas klatki gracza spadł średnio o ${fmtNum(Math.abs(k.mean), 1)} ms (przedział ${fmtFixed(Math.abs(k.hi), 2)}–${fmtFixed(Math.abs(k.lo), 2)} ms), t = ${fmtFixed(k.t, 2)} przy ${fmtInt(k.df)} stopniach swobody, p = ${fmtFixed(k.p, 4)}. Zmiana wystąpiła prawie u wszystkich (${fmtInt(k.improved)} z ${fmtInt(k.n)}, d dla różnic ${fmtFixed(k.dz, 2)}), ale jest mała wobec różnic między graczami (d Cohena ${fmtFixed(k.dPlayers, 2)}).`;
    },
    why: 'Test mówi, że zmiana jest większa niż szum. Czy spowodował ją build, wymaga osobnych sprawdzianów (zob. 11.4): pary nie chronią przed zmianą, która w tym samym tygodniu dotknęła wszystkich (pułapka 2 w 8.C0).',
    formulas: (c) => [tFormula(c)],
    emphasize: () => ['wynik', 'przedzial'],
  },
];

const ASSUMPTIONS = [
  { short: 'prawdziwe pary', text: 'pary są prawdziwe: ten sam gracz w obu pomiarach i jedna para na gracza, bez parowania sesji (pułapka 2);' },
  { short: 'gracze niezależni', text: 'gracze są od siebie niezależni;' },
  { short: 'średnia różnic bliska dzwonu', text: `średnia różnic ma rozkład bliski dzwonu: przy ${fmtInt(N)} parach patrzymy na różnice, nie na surowe czasy;` },
  { short: 'dobór nie według wyniku', text: 'graczy nie wybrano według wyniku „przed” (pułapka 1) i nie wypadli z danych przez sam wynik (pułapka 3).' },
];

const card = buildTestCard<Data>({
  id: '8.C1',
  title: 'O ile zmienił się czas klatki każdego gracza — i czy to więcej niż szum?',
  cardName: 't dla par',
  level: 'rdzeń',
  requires: ['8.C0'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c);
    return `Tych samych ${fmtInt(k.n)} graczy Areny co w 8.C0: tydzień przed buildem ${BUILDS[1]} i tydzień po. Zmiana na gracza wynosi średnio **${fmtNum(k.mean, 1)} ms**. Zespół chce do raportu jedną kartę: o ile zmienił się czas klatki gracza, z jaką niepewnością, jak bardzo to pewne i przy jakich założeniach. Jak policzyć test na tych różnicach od początku do końca — i czego ten test nie załatwia?`;
  },
  data: () => lessonData(),
  test: pairedT,
  params: PARAMS,
  card: {
    pytanie: 'średnia zmiana ≠ 0?',
    dane: (c) => `${fmtInt(nums(c).n)} par (gracz)`,
    miara: (c) => `t = ${fmtFixed(c.result.statistic, 2)}`,
    p: (c) => `p = ${fmtFixed(c.result.pValue, 4)}`,
    efekt: (c) => `${fmtNum(nums(c).mean, 1)} ms; d_z = ${fmtFixed(nums(c).dz, 2)}`,
    symulacja: () => `znaki: p = ${fmtFixed(EXACT_FLIP.pValue, 4)}`,
  },
  nullDist: tNull({ domain: [-6, 6] }),
  simulation: {
    kind: 'permutation',
    name: 'odwracanie znaków',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => signFlipDraw(diffsOf(d))),
    axis: 'null',
    unit: ['odwrócenie', 'odwrócenia', 'odwróceń'],
    lead: 'Losowo odwracamy znaki różnic i liczymy t od nowa — histogram rośnie na tle krzywej rozkładu t.',
    interval: {
      resamples: BOOT_RESAMPLES,
      level: LEVEL,
      draw: drawPerData((d: Data) => bootMeanDraw(diffsOf(d))),
      estimate: (d) => meanOf(diffsOf(d)),
    },
  },
  assumptions: ASSUMPTIONS,
  steps,
  scene: sceneOf,
  caption: (c) => (c.reached('swiat') ? 'Górny pas — gracze; środkowy — różnice; dolny — świat bez efektu.' : c.reached('roznice') ? 'Górny pas — gracze z nitkami; środkowy — różnice po − przed.' : 'Niebieski rząd — przed buildem, pomarańczowy — po; nitka łączy tego samego gracza.'),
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
