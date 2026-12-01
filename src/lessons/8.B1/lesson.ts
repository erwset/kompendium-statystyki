/**
 * LEKCJA 8.B1 „Test permutacyjny (dwie grupy)” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B1.md. Dane stałe (8 + 8 sesji Warsztatu); test dokładny przez wszystkie 12 870 podziałów.
 * Przełącznik „miara” (krok 6) zmienia miarę całej karty: dane → test → rozkład permutacyjny → symulacja.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { bootstrapDiffDraw, buildTestCard, drawPerData, formula, permutationDraw, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { ActorSpec, LiveFormula, ParamDef, PredictTask } from '../../engine/types';
import { mannWhitneyU, welchTTest } from '../../stats/htest';
import { choose } from '../../stats/prob';
import {
  AFTER,
  BEFORE,
  BOOT_RESAMPLES,
  BUILD,
  LEVEL,
  MEAN_RESULT,
  MEASURES,
  MEDIAN_RESULT,
  RESAMPLES,
  cardTest,
  detailsOf,
  lessonData,
  measureFn,
  pairs,
  statOf,
  type Data,
  type MeasureId,
} from './model';
import { NULL_DIST, binsFor, counterActors, dataBand, partialNull } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const N_B = BEFORE.length;
const N_A = AFTER.length;
const N_ALL = N_B + N_A;
const MAX_AFTER = Math.max(...AFTER);
const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** „przy 16 sesjach” — miejscownik po „przy”. */
const sessionsAt = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');

export function nums(c: C) {
  const d = c.data;
  const det = detailsOf(c.result);
  return { mB: statOf(d.before, d.measure), mA: statOf(d.after, d.measure), diff: c.result.statistic, ext: det.extreme, total: det.total, p: c.result.pValue };
}

/** Mediana parzystej liczby wartości słownie: „(a + b) / 2 = m”. */
function medianWords(xs: readonly number[]): string {
  const s = [...xs].sort((a, b) => a - b);
  const k = s.length / 2;
  return `(${fmtNum(s[k - 1], 1)} + ${fmtNum(s[k], 1)}) / 2 = ${fmtFixed((s[k - 1] + s[k]) / 2, 2)}`;
}
const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

function measureFormulas(c: C): LiveFormula[] {
  const { mB, mA, diff } = nums(c);
  const m = MEASURES[c.data.measure];
  return [formula(term(`różnica ${m.gen}`, diff, 2, 'roznica'), [term(`${m.name} po`, mA, 2), '−', term(`${m.name} przed`, mB, 2)])];
}

// ───────────────────────────── predykcja przed wyliczeniem ─────────────────────────────

const MED = detailsOf(MEDIAN_RESULT);
export const TRUTH_PCT = MEDIAN_RESULT.pValue * 100;
export const NAIVE_PCT = 10;
export const PREDICT_TAIL = '8.B1-p-ogon';

export function tailVerdict(a: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(a - TRUTH_PCT);
  if (d <= 1) return 'trafione';
  if (Math.abs(a - NAIVE_PCT) <= 2) return 'daleko'; // nazwana pomyłka „ok. 10%”
  return d <= 3 ? 'blisko' : 'daleko';
}

const predictTail: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TAIL,
  title: 'Jak gruby jest ogon?',
  prompt: `Z ${fmtInt(MED.total)} podziałów ${sessions(N_ALL)} na ${fmtInt(N_B)} + ${fmtInt(N_A)}: **jaki odsetek da różnicę median co najmniej ${fmtNum(Math.abs(MEDIAN_RESULT.statistic), 1)} ms** w którąkolwiek stronę? Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 20, step: 0.5, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Prawdziwy podział jest prawie „czysty”: szybkie sesje są niemal wszystkie w „po”.',
    'Losowy podział zwykle miesza szybkie i wolne sesje, więc różnica median wychodzi bliska zera; skrajne są tylko podziały prawie tak czyste jak prawdziwy.',
    `odsetek = podziały w ogonach / wszystkie podziały = ${fmtInt(MED.extreme)} / ${fmtInt(MED.total)} = ${fmtFixed(TRUTH_PCT, 1)}%`,
  ],
  explanation: 'Większość podziałów miesza sesje szybkie z wolnymi. Różnicę co najmniej tak dużą jak prawdziwa dają tylko nieliczne, prawie „czyste” podziały — kilka procent.',
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : Number(answer);
    const verdict = tailVerdict(a);
    const comment =
      verdict === 'trafione'
        ? 'Dobre wyczucie: ogon to kilka procent podziałów.'
        : Math.abs(a - NAIVE_PCT) <= 2
          ? `Odpowiedź rzędu ${fmtInt(NAIVE_PCT)}% i więcej to intuicja „różnica jest mała w porównaniu z rozrzutem”. Ale tasowanie miesza sesje szybkie z wolnymi, a tak czystego podziału jak prawdziwy prawie nie ma.`
          : 'Policz słupki w kolorze wyniku: to podziały co najmniej tak skrajne jak prawdziwy.';
    return { truthText: `${fmtFixed(TRUTH_PCT, 1)}%`, verdict, comment };
  },
  samples: { correct: Math.round(TRUTH_PCT * 2) / 2, wrong: NAIVE_PCT },
};

// ───────────────────────────── kroki ─────────────────────────────

const PRODUCT = Array.from({ length: N_A }, (_, i) => N_ALL - i).reduce((a, b) => a * b, 1);
const FACT = Array.from({ length: N_A }, (_, i) => i + 1).reduce((a, b) => a * b, 1);
const WELCH_P = welchTTest(BEFORE, AFTER).pValue;
const MW_P = mannWhitneyU(BEFORE, AFTER).pValue;
const PAIRS = pairs(BEFORE, AFTER);

const bandMemo = new WeakMap<Data, ActorSpec[][]>();
function cardScene(c: C, k?: number): ActorSpec[] {
  const d = c.data;
  const brace = c.reached('miara') ? 1 : 0;
  let memo = bandMemo.get(d);
  if (!memo) {
    memo = [];
    bandMemo.set(d, memo);
  }
  memo[brace] ??= dataBand(d.before, d.after, d.measure, { marks: 1, brace });
  const actors = [...memo[brace]];
  const counted = k !== undefined ? k : c.reached('wyliczenie') ? detailsOf(c.result).total : null;
  actors.push(...counterActors(c.result, counted, c.reached('swiat') ? 1 : 0));
  return actors;
}

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie, dane i wybór miary',
    what: (c) => {
      const toggled = c.data.measure !== 'mediana' ? ` Przełącznik z kroku ${steps.findIndex((s) => s.id === 'inna-miara') + 1} stoi teraz na „${MEASURES[c.data.measure].name}” — karta liczy tę miarę dla porównania.` : '';
      return `Dwa rzędy sesji Warsztatu: ${sessions(N_B)} przed buildem ${BUILD} i ${sessions(N_A)} innych graczy po. Kreska w rzędzie to [[mediana]], kreska przerywana — średnia. Pytanie brzmi „czy typowa sesja jest szybsza”, a czasy klatki mają długi ogon (seria przycięć dała sesję ${fmtNum(MAX_AFTER, 1)} ms). Dlatego plan analizy wybiera medianę — **zanim** policzymy test.${toggled}`;
    },
    why: '[[Test permutacyjny]] przyjmie każdą miarę, więc wybór musi wynikać z pytania, nie z wyniku. Miara wybrana po obejrzeniu wyników to [[ogród rozwidlających się ścieżek]] (zob. 7.9).',
    emphasize: () => ['mediana', 'srednia'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa',
    what: (c) => {
      const { mB, mA, diff } = nums(c);
      const m = MEASURES[c.data.measure];
      const how =
        c.data.measure === 'mediana'
          ? `Przy ${fmtInt(N_B)} sesjach mediana to średnia ${fmtInt(N_B / 2)}. i ${fmtInt(N_B / 2 + 1)}. wartości w szeregu: przed ${medianWords(c.data.before)}, po ${medianWords(c.data.after)}.`
          : `Średnia = suma / liczba sesji: przed ${fmtNum(sumOf(c.data.before), 1)} / ${fmtInt(N_B)} = ${fmtFixed(mB, 2)}, po ${fmtNum(sumOf(c.data.after), 1)} / ${fmtInt(N_A)} = ${fmtFixed(mA, 2)}.`;
      return `${how} Różnica = ${m.name} po − ${m.name} przed = ${fmtFixed(mA, 2)} − ${fmtFixed(mB, 2)} = ${fmtFixed(diff, 2)} ms. To klamra w kolorze wyniku.`;
    },
    why: 'Jedna liczba, którą porównamy ze światem, w którym etykiety „przed/po” nic nie znaczą.',
    formulas: measureFormulas,
    emphasize: () => ['roznica'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu: wszystkie podziały',
    what: () =>
      `Sceptyk z pilota (zob. 7.1) mówi: etykiety „przed/po” nic nie znaczą ([[hipoteza zerowa]]). Wtedy każde przypisanie ${fmtInt(N_A)} z ${fmtInt(N_ALL)} wartości do „po” jest równie możliwe. Liczba podziałów to [[liczba kombinacji]] (zob. 2.8): liczba wyborów ${fmtInt(N_A)} z ${fmtInt(N_ALL)} = ${fmtInt(choose(N_ALL, N_A))}. Zamiast losować — wypiszemy wszystkie. Wartości miary ze wszystkich podziałów to [[rozkład permutacyjny]] (permutation distribution) — [[rozkład zerowy]] testu permutacyjnego (zob. 8.A1).`,
    why: (c) => `Przy ${sessionsAt(N_ALL)} komputer przejdzie wszystkie ${fmtInt(detailsOf(c.result).total)} podziałów w ułamku sekundy — wartość p będzie dokładna, bez szumu tasowań.`,
    formulas: () => [
      formula(term('liczba podziałów', choose(N_ALL, N_A), 0, 'podzialy'), [
        term(`(${fmtInt(N_ALL)} × ${fmtInt(N_ALL - 1)} × … × ${fmtInt(N_ALL - N_A + 1)})`, PRODUCT, 0),
        '/',
        term(`(${fmtInt(N_A)} × ${fmtInt(N_A - 1)} × … × 1)`, FACT, 0),
      ]),
    ],
    emphasize: () => ['podzialy'],
  },
  {
    id: 'wyliczenie',
    stage: 'swiat',
    title: 'Wyliczenie',
    predict: predictTail,
    what: (c) => {
      const { ext, total, diff } = nums(c);
      return `Komputer przechodzi wszystkie ${fmtInt(total)} podziałów i dla każdego liczy różnicę ${MEASURES[c.data.measure].gen}. Histogram (koszyki szerokości ok. ${fmtNum(binsFor(c.result).width, 2)} ms) to rozkład permutacyjny. Różnicę co najmniej ${fmtFixed(Math.abs(diff), 2)} ms w którąkolwiek stronę ([[test dwustronny]]) daje ${fmtCount(ext, 'podział', 'podziały', 'podziałów')} — słupki w kolorze wyniku.`;
    },
    why: 'Ogon jest policzalny co do sztuki: bez wzoru na rozkład i bez przybliżeń.',
    animate: {
      duration: 4,
      lead: 'Licznik biegnie przez kolejne podziały, histogram rośnie porcjami.',
      frame: (_prev, next, t) => {
        const k = Math.round(detailsOf(next.result).total * t);
        return [...cardScene(next, k), ...partialNull(next.result, k)];
      },
    },
    emphasize: () => ['ogon', 'wynik', 'podzialy'],
  },
  {
    id: 'wartosc-p',
    stage: 'symulacja',
    title: 'Wartość p',
    what: (c) => {
      const { ext, total, p } = nums(c);
      const exact = `p = podziały co najmniej tak skrajne / wszystkie podziały = ${fmtInt(ext)} / ${fmtInt(total)} = ${fmtFixed(p, 4)}. Bez „+1” z pilota (zob. 7.1): tam losowaliśmy tasowania i dokładaliśmy prawdziwy podział, a tu prawdziwy podział już jest wśród ${fmtInt(total)} wyliczonych ([[test dokładny]], zob. 8.A5).`;
      const sim = c.sim;
      if (!sim) return exact;
      const n = sim.values.length;
      return `${exact} Dla porównania ${fmtInt(n)} losowych tasowań (zob. 7.1): co najmniej tak skrajnych ${fmtInt(sim.extreme)}, więc p = (skrajne + 1) / (tasowania + 1) = ${fmtInt(sim.extreme + 1)} / ${fmtInt(n + 1)} = ${fmtFixed(sim.pValue, 4)}.`;
    },
    why: (c) => {
      const p = c.result.pValue;
      const n = c.sim?.values.length ?? RESAMPLES;
      return `Ta sama wartość p dwiema drogami. Wyliczenie daje ją dokładnie; losowanie — z szumem: typowy rozrzut wyniku z ${fmtInt(n)} tasowań to ok. ${fmtFixed(Math.sqrt((p * (1 - p)) / n), 4)}.`;
    },
    formulas: (c) => {
      const { ext, total, p } = nums(c);
      const out = [formula(term('wartość p (wyliczenie)', p, 4, 'p'), [term('podziały co najmniej tak skrajne', ext, 0, 'ogon'), '/', term('wszystkie podziały', total, 0)])];
      if (c.sim) out.push(formula(term('wartość p (tasowania)', c.sim.pValue, 4, 'symulacja'), [term('skrajne tasowania plus jeden', c.sim.extreme + 1, 0), '/', term('tasowania plus jeden', c.sim.values.length + 1, 0)]));
      return out;
    },
    emphasize: () => ['p', 'ogon', 'symulacja'],
  },
  {
    id: 'inna-miara',
    stage: 'swiat',
    title: 'Ta sama maszyna, inna miara',
    controls: ['miara'],
    what: (c) => {
      const mean = detailsOf(MEAN_RESULT);
      const mB = statOf(BEFORE, 'srednia');
      const mA = statOf(AFTER, 'srednia');
      const core = `różnica = ${fmtFixed(mA, 2)} − ${fmtFixed(mB, 2)} = ${fmtFixed(MEAN_RESULT.statistic, 2)} ms, histogram jest szerszy, a co najmniej tak skrajnych jest ${fmtInt(mean.extreme)} z ${fmtInt(mean.total)} podziałów: p = ${fmtInt(mean.extreme)} / ${fmtInt(mean.total)} = ${fmtFixed(MEAN_RESULT.pValue, 3)}.`;
      const head = c.data.measure === 'srednia' ? `Karta liczy teraz średnią: ${core}` : `Przełącznik „miara” pod sceną zmienia miarę całej karty. Ustaw średnią: ${core}`;
      return `${head} Sesja ${fmtNum(MAX_AFTER, 1)} ms ciągnie średnią „po” w górę; mediana jej nie zauważa.`;
    },
    why: `Test permutacyjny odpowiada na pytanie o **wybraną** miarę — średnia i mediana to dwa różne pytania i dwie różne odpowiedzi. Dla porównania na tych samych sesjach: Welch (średnie, zob. 8.B3) p = ${fmtFixed(WELCH_P, 2)}, Mann–Whitney (zob. 8.B5) p = ${fmtFixed(MW_P, 3)}. Miarą z planu analizy zostaje mediana. Przed dalszymi krokami ustaw z powrotem medianę: karta opisuje miarę z planu analizy.`,
    emphasize: () => ['roznica', 'ogon', 'srednia'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: '„Bez założeń o kształcie” nie znaczy „bez założeń”: tasowanie nie potrzebuje dzwonu, ale potrzebuje wymienialności.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const { diff } = nums(c);
      const m = MEASURES[c.data.measure];
      const iv = c.sim?.interval;
      const boot = iv ? ` [[Bootstrap]] dwóch prób (zob. 8.B2, ${fmtInt(BOOT_RESAMPLES)} losowań) daje w tym losowaniu przedział ${fmtPct(LEVEL)} dla różnicy ${m.gen}: od ${fmtFixed(iv.lower, 2)} do ${fmtFixed(iv.upper, 2)} ms.` : '';
      return `Różnica ${m.gen}: ${fmtFixed(diff, 2)} ms. [[Szansa przewagi]] (zob. 7.5) = pary „po < przed” / wszystkie pary = ${fmtInt(PAIRS.less)} / ${fmtInt(PAIRS.all)} = ${fmtFixed(PAIRS.less / PAIRS.all, 2)}: w ${fmtPct(PAIRS.less / PAIRS.all)} par sesja „po” jest szybsza.${boot}`;
    },
    why: 'Wartość p mówi „to nie przypadek podziału”; różnica i przedział mówią „ile”.',
    formulas: (c) => [
      ...measureFormulas(c),
      formula(term('szansa przewagi', PAIRS.less / PAIRS.all, 2, 'przewaga'), [term('pary „po < przed”', PAIRS.less, 0), '/', term('wszystkie pary', PAIRS.all, 0)]),
    ],
    emphasize: () => ['roznica'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) =>
      `${c.data.measure !== 'mediana' ? `Przełącznik „miara” stoi na „${MEASURES[c.data.measure].name}”: karta i scena pokazują tę miarę, a odpowiedź dotyczy mediany z planu analizy. ` : ''}Typowa sesja w Warsztacie po buildzie ${BUILD} jest szybsza o ok. ${fmtNum(Math.abs(MEDIAN_RESULT.statistic), 1)} ms (różnica median ${fmtFixed(MEDIAN_RESULT.statistic, 2)} ms, dokładne p = ${fmtFixed(MEDIAN_RESULT.pValue, 3)}). Średnia tego nie pokazuje (p = ${fmtFixed(MEAN_RESULT.pValue, 2)}), bo jedna sesja z przycięciami (${fmtNum(MAX_AFTER, 1)} ms) ją zawyża — tę sesję i tak trzeba obejrzeć.`,
    why: 'To porównanie przed/po: zanim ogłosisz, że zrobił to build, przejdź listę zagrożeń takich porównań (zob. 11.4).',
    formulas: () => {
      const d = detailsOf(MEDIAN_RESULT);
      return [
        formula(term('różnica median', MEDIAN_RESULT.statistic, 2, 'roznica'), [term('mediana po', statOf(AFTER, 'mediana'), 2), '−', term('mediana przed', statOf(BEFORE, 'mediana'), 2)]),
        formula(term('wartość p (wyliczenie)', MEDIAN_RESULT.pValue, 4, 'p'), [term('podziały co najmniej tak skrajne', d.extreme, 0), '/', term('wszystkie podziały', d.total, 0)]),
      ];
    },
    emphasize: () => ['roznica', 'p'],
  },
];

const params: ParamDef[] = [
  {
    id: 'miara',
    label: 'miara',
    help: 'Miara liczona w każdej grupie; zmienia klamrę, rozkład permutacyjny i wartość p.',
    kind: 'choice',
    default: 'mediana',
    options: [
      { value: 'mediana', label: 'mediana' },
      { value: 'srednia', label: 'średnia' },
    ],
  },
];

const measureOf = (v: unknown): MeasureId => (v === 'srednia' ? 'srednia' : 'mediana');

export default buildTestCard<Data>({
  id: '8.B1',
  title: 'Dowolna miara, wszystkie podziały: czy różnica jest większa niż z tasowania?',
  cardName: 'permutacyjny',
  level: 'rdzeń',
  requires: ['7.1'],
  defaultSeed: 1,
  question: () =>
    `Warsztat, wczesny dostęp: **${sessions(N_B)}** różnych graczy przed buildem ${BUILD} i **${fmtInt(N_A)} innych** po. Mediana czasu klatki sesji spadła z **${fmtFixed(statOf(BEFORE, 'mediana'), 2)}** do **${fmtFixed(statOf(AFTER, 'mediana'), 2)} ms**, ale średnia tylko z ${fmtFixed(statOf(BEFORE, 'srednia'), 2)} do ${fmtFixed(statOf(AFTER, 'srednia'), 2)} ms, bo jedna sesja „po” miała ${fmtNum(MAX_AFTER, 1)} ms (seria przycięć). Pilot (zob. 7.1) tasował etykiety dla średniej. Jak użyć tego samego algorytmu jako karty: dla mediany, przy ${sessionsAt(N_ALL)}, i to tak, żeby wartość p była dokładna, a nie z losowych tasowań?`,
  data: (env) => lessonData(measureOf(env.params.miara)),
  test: cardTest,
  card: {
    pytanie: 'typowa szybsza?',
    dane: `${fmtInt(N_B)} + ${fmtInt(N_A)} sesji`,
    miara: { value: (c) => `${MEASURES[c.data.measure].name}: ${fmtFixed(c.result.statistic, 2)} ms`, at: 'miara' },
    p: { value: (c) => `p = ${fmtInt(nums(c).ext)} / ${fmtInt(nums(c).total)}`, at: 'wyliczenie' },
    efekt: (c) => `${fmtFixed(c.result.statistic, 2)} ms; ${fmtInt(PAIRS.less)} / ${fmtInt(PAIRS.all)}`,
  },
  nullDist: NULL_DIST,
  simulation: {
    kind: 'permutation',
    name: 'losowe tasowania',
    resamples: RESAMPLES,
    axis: 'null',
    draw: drawPerData((d: Data) => {
      const f = measureFn(d.measure);
      return permutationDraw(d.before, d.after, (a, b) => f(b) - f(a));
    }),
    lead: 'Dla porównania losujemy tasowania jak w pilocie (zob. 7.1) — ich histogram rośnie za słupkami wyliczenia.',
    interval: {
      resamples: BOOT_RESAMPLES,
      level: LEVEL,
      draw: drawPerData((d: Data) => bootstrapDiffDraw(d.before, d.after, measureFn(d.measure))),
      estimate: (d) => statOf(d.after, d.measure) - statOf(d.before, d.measure),
    },
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a tasujemy jednostki, które były niezależne — sesje, nie klatki (zob. 7.1);' },
    { short: 'wymienialność', text: '[[wymienialność]] (exchangeability): w świecie bez efektu obie grupy pochodzą z tego samego rozkładu — mają nie tylko tę samą medianę, ale i rozrzut; przy różnych rozrzutach i nierównych grupach test się myli — pułapka 2 (zob. 7.11);' },
    { short: 'bez czasu w tle', text: 'przed i po różnią się tylko buildem — nie trendem, dniem tygodnia ani składem graczy (zob. 7.1).' },
  ],
  steps,
  params,
  scene: (c) => cardScene(c),
  caption: (c) => (c.reached('wyliczenie') ? 'Górny pas — sesje i klamra różnicy; środkowy — licznik podziałów; dolny — rozkład permutacyjny.' : 'Dwa rzędy sesji: niebieski przed buildem, pomarańczowy po. Kreska — mediana, przerywana — średnia.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
