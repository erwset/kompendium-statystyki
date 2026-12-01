/**
 * LEKCJA 8.B3 „Test t Welcha” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B3.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import {
  buildTestCard,
  bootstrapDiffDraw,
  drawPerData,
  formula,
  normalTwoSidedP,
  permutationDraw,
  stepOf,
  tCritical,
  term,
  tNull,
  type CardCtx,
  type CardStep,
} from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { ALPHA, BOOT_RESAMPLES, BUILDS, LEVEL, MEAN_AFTER, MEAN_BEFORE, RESAMPLES, SD_AFTER, SD_BEFORE, STREAM_DATA, lessonData, meanOf, welch, welchT, type Data } from './model';
import { dataBand, foldFrame, noiseOf, triangle } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

/** Liczby kroków tak, jak je pokazujemy (z wyniku testu; liczba miejsc dobrana tak, żeby działania się zgadzały). */
export function nums(r: TestResult) {
  const varA = stepOf(r, 'varianceA');
  const varB = stepOf(r, 'varianceB');
  const se = stepOf(r, 'standardError');
  const df = stepOf(r, 'df');
  const crit = tCritical(df, LEVEL);
  return { varA, varB, se, df, crit, t: r.statistic, p: r.pValue, diff: stepOf(r, 'difference'), meanA: stepOf(r, 'meanA'), meanB: stepOf(r, 'meanB') };
}

const groupSizes = (d: Data): [number, number] => [d.before.length, d.after.length];

function seFormulas(c: C): LiveFormula[] {
  const { varA, varB } = nums(c.result);
  const [na, nb] = groupSizes(c.data);
  const one = (name: string, v: number, n: number, tag: string): LiveFormula =>
    formula(term(`błąd standardowy średniej ${name}`, Math.sqrt(v / n), 2, tag), [term(`odchylenie ${name}`, Math.sqrt(v), 1), '/', term(`pierwiastek z liczby sesji ${name}`, Math.sqrt(n), 2)]);
  return [one('przed', varA, na, 'szum0'), one('po', varB, nb, 'szum1')];
}

function seDiffFormulas(c: C): LiveFormula[] {
  const { varA, varB, se } = nums(c.result);
  const [na, nb] = groupSizes(c.data);
  return [
    formula(term('wariancja przed / n przed', varA / na, 3, 'szum0'), [term('wariancja przed', varA, 2), '/', term('liczba sesji przed', na, 0)]),
    formula(term('wariancja po / n po', varB / nb, 3, 'szum1'), [term('wariancja po', varB, 2), '/', term('liczba sesji po', nb, 0)]),
    formula(term('błąd standardowy różnicy', se, 3, 'szum'), ['pierwiastek z (', term('wariancja przed / n przed', varA / na, 3, 'szum0'), '+', term('wariancja po / n po', varB / nb, 3, 'szum1'), ')'], 'Pod pierwiastkiem dodają się wariancje (kwadraty szumów), nie same szumy.'),
  ];
}

const tFormula = (c: C): LiveFormula => {
  const { diff, se, t } = nums(c.result);
  return formula(term('t', t, 2, 't'), [term('różnica średnich', diff, 1, 'sygnal'), '/', term('błąd standardowy różnicy', se, 3, 'szum')]);
};

function dfFormulas(c: C): LiveFormula[] {
  const { varA, varB, df, p, crit } = nums(c.result);
  const [na, nb] = groupSizes(c.data);
  const va = varA / na;
  const vb = varB / nb;
  return [
    formula(term('licznik', (va + vb) ** 2, 4), ['(', term('wariancja przed / n przed', va, 3), '+', term('wariancja po / n po', vb, 3), ')', 'do kwadratu']),
    formula(term('mianownik', va ** 2 / (na - 1) + vb ** 2 / (nb - 1), 5), [term('(wariancja przed / n przed) do kwadratu / (n przed − 1)', va ** 2 / (na - 1), 5), '+', term('(wariancja po / n po) do kwadratu / (n po − 1)', vb ** 2 / (nb - 1), 5)]),
    formula(term('stopnie swobody Welcha', df, 1), [term('licznik', (va + vb) ** 2, 4), '/', term('mianownik', va ** 2 / (na - 1) + vb ** 2 / (nb - 1), 5)]),
    formula(term('wartość p', p, 3, 'p'), [term('pole rozkładu t dalej od zera niż wynik', p, 3, 'ogon')], `Granica ${fmtPct(ALPHA)} przy tych stopniach: ${fmtFixed(crit, 3)}.`),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const { varA, varB, se, crit, diff } = nums(c.result);
  const [na, nb] = groupSizes(c.data);
  const margin = crit * se;
  const pooledVar = ((na - 1) * varA + (nb - 1) * varB) / (na + nb - 2);
  const sp = Math.sqrt(pooledVar);
  return [
    formula(term('margines', margin, 3), [term('granica', crit, 3), '×', term('błąd standardowy różnicy', se, 3, 'szum')]),
    formula(term('dolny koniec przedziału', diff - margin, 3, 'przedzial'), [term('różnica', diff, 1, 'sygnal'), '−', term('margines', margin, 3)]),
    formula(term('górny koniec przedziału', diff + margin, 3, 'przedzial'), [term('różnica', diff, 1, 'sygnal'), '+', term('margines', margin, 3)]),
    formula(term('wariancja łączna', pooledVar, 2), ['(', term('(liczba sesji przed − 1)', na - 1, 0), '×', term('wariancja przed', varA, 2), '+', term('(liczba sesji po − 1)', nb - 1, 0), '×', term('wariancja po', varB, 2), ')', '/', term('(suma liczebności − 2)', na + nb - 2, 0)]),
    formula(term('odchylenie łączne', sp, 2), ['pierwiastek z', term('wariancji łącznej', pooledVar, 2)]),
    formula(term('d Cohena', diff / sp, 2), [term('różnica', diff, 1, 'sygnal'), '/', term('odchylenie łączne', sp, 2)]),
  ];
}

// ───────────────────────────── predykcja w kroku 4 ─────────────────────────────

const D_SIGNAL = Math.abs(MEAN_AFTER - MEAN_BEFORE);
const D_POOLED = Math.sqrt((SD_BEFORE ** 2 + SD_AFTER ** 2) / 2);

const predictNoises: PredictTask = {
  kind: 'predykcja',
  id: '8.B3-p-szumy',
  title: 'Ile szumów mieści się w sygnale?',
  prompt: `Sygnał to różnica średnich (${fmtNum(D_SIGNAL, 1)} ms bez znaku), szum — błąd standardowy różnicy z trójkąta. Ile takich szumów mieści się w sygnale?`,
  input: { type: 'number', min: 0, max: 10, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Szum różnicy stoi przy przeciwprostokątnej trójkąta.',
    'Podziel długość sygnału przez długość przeciwprostokątnej.',
    'Sygnał / szum różnicy: różnica średnich bez znaku podzielona przez błąd standardowy różnicy.',
  ],
  explanation: 'Iloraz „sygnał przez szum” to miara t (bez znaku). Dzielimy przez błąd standardowy RÓŻNICY, nie przez odchylenie pojedynczych sesji.',
  reveal: (answer, state) => {
    const truth = Math.abs((state as { result: TestResult }).result.statistic);
    const a = typeof answer === 'number' ? answer : NaN;
    const dAbs = D_SIGNAL / D_POOLED;
    const verdict = Math.abs(a - truth) <= 0.1 ? 'trafione' : Math.abs(a - truth) <= 0.4 ? 'blisko' : 'daleko';
    const comment =
      Math.abs(a - dAbs) <= 0.05
        ? `To ${fmtFixed(dAbs, 2)} — sygnał podzielony przez odchylenie pojedynczych sesji. Tak liczy się d Cohena (wielkość efektu), nie t: szum średniej jest dużo mniejszy niż rozrzut sesji.`
        : `Sygnał mieści ${fmtFixed(truth, 2)} szumu różnicy. Dwa szumy to mniej więcej granica, przy której wynik zaczyna być „mało prawdopodobny” w świecie bez efektu.`;
    return { truthText: fmtFixed(truth, 2), verdict, comment };
  },
  samples: { correct: 2.09, wrong: 0.47 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const { meanA, meanB, diff, varA, varB } = nums(c.result);
      return `Dwa rzędy sesji Areny: ${fmtInt(c.data.before.length)} przed buildem i ${fmtInt(c.data.after.length)} po. Różnica = średnia po − średnia przed = ${fmtNum(meanB, 1)} − ${fmtNum(meanA, 1)} = ${fmtNum(diff, 1)} ms. Odchylenia sesji: ${fmtNum(Math.sqrt(varA), 1)} i ${fmtNum(Math.sqrt(varB), 1)} ms — rząd „po” jest wyraźnie szerszy.`;
    },
    why: 'Jest sygnał (różnica średnich) i są dwa różne szumy (rozrzuty grup). Test musi uwzględnić oba.',
    formulas: (c) => {
      const { meanA, meanB, diff } = nums(c.result);
      return [formula(term('różnica', diff, 1, 'sygnal'), [term('średnia po', meanB, 1, 'srednia1'), '−', term('średnia przed', meanA, 1, 'srednia0')])];
    },
    emphasize: () => ['sygnal', 'srednia0', 'srednia1'],
  },
  {
    id: 'szum-srednich',
    stage: 'miara',
    title: 'Szum każdej średniej osobno',
    what: (c) => {
      const { varA, varB } = nums(c.result);
      const [na, nb] = groupSizes(c.data);
      return `Każda średnia ma własny [[błąd standardowy]] (standard error): przed ${fmtNum(Math.sqrt(varA), 1)} / pierwiastek z ${fmtInt(na)} = ${fmtFixed(Math.sqrt(varA / na), 2)} ms, po ${fmtNum(Math.sqrt(varB), 1)} / pierwiastek z ${fmtInt(nb)} = ${fmtFixed(Math.sqrt(varB / nb), 2)} ms. Liczymy je osobno — rozrzutów grup nie uśredniamy.`;
    },
    why: 'Grupa bardziej rozrzucona daje mniej pewną średnią — jej wąs jest dłuższy.',
    formulas: seFormulas,
    emphasize: () => ['szum0', 'szum1'],
  },
  {
    id: 'szum-roznicy',
    stage: 'miara',
    title: 'Szum różnicy',
    what: (c) => {
      const { varA, varB, se } = nums(c.result);
      const [na, nb] = groupSizes(c.data);
      return `Dwa szumy składają się jak boki trójkąta prostokątnego: [[błąd standardowy różnicy]] = pierwiastek z (wariancja przed / n przed + wariancja po / n po) = pierwiastek z (${fmtFixed(varA / na, 3)} + ${fmtFixed(varB / nb, 3)}) = ${fmtFixed(se, 3)} ms. Wariancje niezależnych średnich się dodają ([[wariancja sumy]]).`;
    },
    why: (c) => {
      const n = noiseOf(c.data.before, c.data.after);
      return `Szum różnicy (${fmtFixed(Math.hypot(n.se1, n.se2), 3)}) jest większy niż każdy składnik, ale mniejszy niż ich suma (${fmtFixed(n.se1, 2)} + ${fmtFixed(n.se2, 2)} = ${fmtFixed(Number(n.se1.toFixed(2)) + Number(n.se2.toFixed(2)), 2)}).`;
    },
    formulas: seDiffFormulas,
    animate: {
      duration: 3,
      lead: 'Drugi odcinek szumu obraca się, aż stanie prostopadle do pierwszego.',
      frame: (_prev, next, t) => [...dataBand(next.data.before, next.data.after, { marks: true, whiskers: true }), ...foldFrame(noiseOf(next.data.before, next.data.after), t)],
    },
    emphasize: () => ['szum'],
  },
  {
    id: 'sygnal',
    stage: 'miara',
    title: 'Sygnał przez szum',
    predict: predictNoises,
    what: (c) => {
      const { diff, se, t } = nums(c.result);
      return `t = różnica średnich / błąd standardowy różnicy = ${fmtNum(diff, 1)} / ${fmtFixed(se, 3)} = ${fmtFixed(t, 2)}. To [[test t Welcha]] (Welch's t-test): test t dla dwóch grup, w którym szum liczymy osobno dla każdej grupy.`;
    },
    why: 'Jedna liczba bez jednostek: ile szumów mieści się w sygnale. Około dwóch szumów to granica, od której wynik zaczyna być mało prawdopodobny bez efektu.',
    formulas: (c) => [tFormula(c)],
    emphasize: () => ['sygnal', 'szum', 't'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu i stopnie swobody',
    what: (c) => {
      const { df, p, crit } = nums(c.result);
      const [na, nb] = groupSizes(c.data);
      return `Bez efektu t skakałoby według rozkładu t o [[stopnie swobody Welcha|stopniach swobody Welcha]] (Welch–Satterthwaite degrees of freedom): ${fmtNum(df, 1)}. To liczba między liczebnością mniejszej grupy minus 1 (${fmtInt(Math.min(na, nb) - 1)}) a sumą obu minus 2 (${fmtInt(na + nb - 2)}). [[Wartość p]] = ${fmtP(p)}, granica ${fmtPct(ALPHA)} to ${fmtFixed(crit, 3)}.`;
    },
    why: (c) => `Przy ${fmtNum(nums(c.result).df, 1)} stopnia swobody rozkład t prawie pokrywa się z dzwonem (z dzwonu p = ${fmtP(normalTwoSidedP(c.result.statistic))}). Przy kilku stopniach — jak w zadaniu 1 — różni się wyraźnie.`,
    formulas: dfFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const { se, crit, diff } = nums(c.result);
      const d = c.result.effects.find((e) => e.key === 'cohensD')?.value ?? NaN;
      return `Różnica ${fmtNum(diff, 1)} ms, przedział ${fmtInt(LEVEL * 100)}%: ${fmtNum(diff, 1)} ± ${fmtFixed(crit, 3)} × ${fmtFixed(se, 3)}, czyli od ${fmtFixed(diff - crit * se, 2)} do ${fmtFixed(diff + crit * se, 2)} ms. d Cohena (Cohen's d) = różnica / odchylenie łączne = ${fmtFixed(d, 2)}.`;
    },
    why: 'Zmiana jest „średnia” w skali rozrzutu sesji, a przedział sięga od dużej poprawy do prawie zera — p tego nie mówi.',
    formulas: effectFormulas,
    emphasize: () => ['sygnal'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const iv = sim.interval;
      return `Na tych samych ${fmtInt(c.data.before.length + c.data.after.length)} sesjach tasujemy etykiety „przed/po” ${fmtInt(sim.values.length)} razy (zob. 7.1) — to [[test permutacyjny]] — i za każdym razem liczymy t: wyników co najmniej tak skrajnych było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)}. Przy równych grupach t rośnie razem z różnicą średnich, więc to ten sam test co tasowanie różnicy średnich z lekcji o teście permutacyjnym.${iv ? ` [[Bootstrap]] dwóch prób daje przedział ${fmtFixed(iv.lower, 2)} … ${fmtFixed(iv.upper, 2)} ms.` : ''}`;
    },
    why: 'Trzy drogi, jeden wniosek. Wzór Welcha to skrót, który działa, gdy założenia z karty stoją.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const { diff, se, crit, t, p } = nums(c.result);
      const d = c.result.effects.find((e) => e.key === 'cohensD')?.value ?? NaN;
      return `Średni czas klatki najpewniej spadł: ${fmtNum(diff, 1)} ms (przedział ${fmtFixed(diff - crit * se, 2)} … ${fmtFixed(diff + crit * se, 2)}), t = ${fmtFixed(t, 2)}, p = ${fmtP(p)}, d = ${fmtFixed(d, 2)}.`;
    },
    formulas: (c) => [tFormula(c)],
    why: 'Większy rozrzut po buildzie nie przeszkadza Welchowi, ale sam jest wiadomością: czy rozrzut wzrósł, sprawdza 8.B14. Porównanie przed/po ma też własne zagrożenia (zob. 11.4).',
    emphasize: () => ['wynik', 'sygnal'],
  },
];

export default buildTestCard<Data>({
  id: '8.B3',
  title: 'Sygnał przez szum: czy średni czas klatki się zmienił?',
  cardName: 't Welcha',
  level: 'rdzeń',
  requires: ['6.2'],
  defaultSeed: 1,
  question: (c) => {
    const { meanA, meanB, diff, varA, varB } = nums(c.result);
    return `Build ${BUILDS[1]} w Arenie, ${fmtInt(c.data.before.length)} sesji przed i ${fmtInt(c.data.after.length)} po. Średni czas klatki: **${fmtNum(meanA, 1)} ms → ${fmtNum(meanB, 1)} ms** (${fmtNum(diff, 1)} ms). Ale po buildzie sesje są mniej równe: odchylenie wzrosło z **${fmtNum(Math.sqrt(varA), 1)}** do **${fmtNum(Math.sqrt(varB), 1)} ms** (słaby sprzęt zyskał mniej niż mocny). Czy średnia naprawdę spadła — i jak to policzyć, skoro grupy mają różny rozrzut?`;
  },
  data: (env) => lessonData(env.rng(STREAM_DATA)),
  test: welch,
  card: {
    pytanie: 'średnia spadła?',
    dane: (c) => `${fmtInt(c.data.before.length)} + ${fmtInt(c.data.after.length)} sesji`,
    miara: (c) => `t = ${fmtFixed(c.result.statistic, 2)}`,
    efekt: (c) => {
      const d = c.result.effects.find((e) => e.key === 'cohensD')?.value ?? NaN;
      return `${fmtNum(nums(c.result).diff, 1)} ms, d = ${fmtFixed(d, 2)}`;
    },
  },
  nullDist: tNull({ domain: [-5, 5] }),
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => permutationDraw(d.before, d.after, welchT)),
    axis: 'null',
    lead: 'Tasujemy etykiety „przed/po” i liczymy t od nowa — histogram rośnie na tle krzywej rozkładu t.',
    interval: {
      resamples: BOOT_RESAMPLES,
      level: LEVEL,
      draw: drawPerData((d: Data) => bootstrapDiffDraw(d.before, d.after, meanOf)),
      estimate: (d) => meanOf(d.after) - meanOf(d.before),
    },
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja — próbki klatek najpierw agregujemy do sesji (zob. 7.1);' },
    { short: 'średnie bliskie dzwonu', text: 'średnie każdej grupy mają rozkład bliski dzwonu — przy 30–40 sesjach zwykle tak, nawet przy długim ogonie (pułapka 1), przy małej grupie z długim ogonem nie (zadanie 4);' },
    { short: 'równe rozrzuty niepotrzebne', text: '**równe rozrzuty nie są potrzebne** — tym Welch różni się od testu Studenta (8.B4). Welch zdejmuje jedno z trzech założeń (zob. 7.11), nie wszystkie.' },
  ],
  steps,
  scene: (c) => {
    const actors = dataBand(c.data.before, c.data.after, { marks: c.reached('dane'), whiskers: c.reached('szum-srednich') });
    if (c.reached('szum-roznicy')) actors.push(...triangle(noiseOf(c.data.before, c.data.after), { fold: 1, hyp: 1, signal: c.reached('sygnal') ? 1 : 0, count: c.reached('sygnal') ? 1 : 0 }));
    return actors;
  },
  caption: (c) => (c.reached('swiat') ? 'Górny pas — sesje; środkowy — sygnał przez szum; dolny — świat bez efektu.' : 'Dwa rzędy sesji: niebieski przed buildem, pomarańczowy po.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
