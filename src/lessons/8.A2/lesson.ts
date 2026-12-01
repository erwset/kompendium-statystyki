/**
 * LEKCJA 8.A2 „Test t dla jednej próby” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.A2.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 * Odpowiednik symulacyjny szablonu = światy bez efektu (krok 3, t z własnego odchylenia każdego świata);
 * drugi rachunek tej samej symulacji = bootstrap średniej (krok 8).
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { buildTestCard, drawPerData, formula, normalTwoSidedP, stepOf, term, tNull, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import {
  ALPHA,
  ANCHOR_N,
  BOOT_RESAMPLES,
  HOL,
  LEVEL,
  N_MAX,
  N_MIN,
  PLAN_N,
  REFERENCE,
  SIGMA_KNOWN,
  SMALL_SD,
  T_HELD,
  WORLDS,
  Z_CRIT,
  bootMeanDraw,
  critAt,
  deviations,
  lessonData,
  meanOf,
  nullWorldT,
  pHeld,
  pastBell,
  smallSdChance,
  tTest,
  zResult,
  type Data,
} from './model';
import { dataBand, squaresBand, tailBand } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

/** Liczby kroków tak, jak je pokazujemy (z wyniku testu). */
export function nums(r: TestResult) {
  const n = stepOf(r, 'n');
  const sd = stepOf(r, 'sd');
  const se = stepOf(r, 'standardError');
  const df = stepOf(r, 'df');
  const crit = critAt(n);
  return { n, m: stepOf(r, 'mean'), sd, se, df, crit, diff: stepOf(r, 'difference'), t: r.statistic, p: r.pValue, ci: r.ci!, d: r.effects[0]?.value ?? NaN };
}

const Z_P = zResult(HOL).pValue;
/** Liczba sesji wybrana suwakiem kroku 5 (poza krokiem 5 — liczba sesji w danych). */
const nSlider = (c: C): number => {
  const v = Number(c.env.params.n);
  return Number.isFinite(v) ? Math.min(N_MAX, Math.max(N_MIN, Math.round(v))) : c.data.xs.length;
};
const degrees = (df: number): string => `${fmtCount(df, 'stopień', 'stopnie', 'stopni')} swobody`;
const sessionsAt = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
/** Lista liczb ze średnikami („0,116; 0,081 i 0,064”) — przecinki dziesiętne nie mylą się z separatorem. */
const semiList = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join('; ')} i ${xs[xs.length - 1]}`);

// ───────────────────────────── wzory ─────────────────────────────

function sdFormulas(c: C): LiveFormula[] {
  const { n, sd } = nums(c.result);
  const sq = deviations(c.data.xs).map((d) => d * d);
  const ss = sq.reduce((a, b) => a + b, 0);
  const expr: Array<string | ReturnType<typeof term>> = [];
  sq.forEach((v, i) => {
    if (i > 0) expr.push('+');
    expr.push(term(`kwadrat odchylenia sesji ${i + 1}`, v, 2, 'kwadraty'));
  });
  return [
    formula(term('suma kwadratów odchyleń', ss, 2, 'kwadraty'), expr),
    formula(term('odchylenie z próby', sd, 2, 'odchylenie'), ['pierwiastek z (', term('suma kwadratów odchyleń', ss, 2, 'kwadraty'), '/', term('liczba sesji − 1', n - 1, 0), ')'], 'Dzielimy przez (liczba sesji − 1), jak przy szacowaniu z próby (zob. 1.5).'),
  ];
}

function tFormulas(c: C): LiveFormula[] {
  const { n, m, sd, se, diff, t } = nums(c.result);
  return [
    formula(term('różnica od normy', diff, 1, 'srednia'), [term('średnia', m, 1, 'srednia'), '−', term('wartość odniesienia', REFERENCE, 1, 'odniesienie')]),
    formula(term('błąd standardowy', se, 3), [term('odchylenie z próby', sd, 2, 'odchylenie'), '/', term('pierwiastek z liczby sesji', Math.sqrt(n), 0)]),
    formula(term('t', t, 2, 't'), [term('różnica od normy', diff, 1, 'srednia'), '/', term('błąd standardowy', se, 3)]),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const { m, se, crit, diff, sd, d } = nums(c.result);
  const margin = crit * se;
  return [
    formula(term('margines', margin, 3), [term('mnożnik t', crit, 3), '×', term('błąd standardowy', se, 3)]),
    formula(term('dolny koniec przedziału', m - margin, 3, 'przedzial'), [term('średnia', m, 1, 'srednia'), '−', term('margines', margin, 3)]),
    formula(term('górny koniec przedziału', m + margin, 3, 'przedzial'), [term('średnia', m, 1, 'srednia'), '+', term('margines', margin, 3)]),
    formula(term('d Cohena', d, 2), [term('różnica od normy', diff, 1, 'srednia'), '/', term('odchylenie z próby', sd, 2, 'odchylenie')]),
  ];
}

// ───────────────────────────── predykcja w kroku 3 ─────────────────────────────

const N_DATA = HOL.length;
const PAST_BELL = pastBell(N_DATA - 1) * 100;

export const PREDICT_TAILS = '8.A2-p-ogony';
const predictTails: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TAILS,
  title: 'Jak często |t| przekroczy granicę dzwonu?',
  prompt: `W każdym świecie bez efektu losujemy ${fmtCount(N_DATA, 'sesję', 'sesje', 'sesji')} i liczymy t z ich **własnego** odchylenia. W ilu procentach światów |t| przekroczy ${fmtFixed(Z_CRIT, 2)} — granicę, za którą dzwon zostawia ${fmtPct(ALPHA)}?`,
  input: { type: 'number', min: 0, max: 30, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Odchylenie z kilku sesji bywa przypadkiem za małe — co wtedy dzieje się z t?',
    'Małe odchylenie w mianowniku wyrzuca t daleko od zera, częściej niż w dzwonie.',
    `Wynik będzie wyraźnie większy niż ${fmtPct(ALPHA)}, ale nie dwa razy większy.`,
  ],
  explanation: `Gdy rozrzut też zgadujemy z danych, t ma grubsze ogony niż dzwon: przekracza granicę dzwonu częściej niż w ${fmtPct(ALPHA)} światów.`,
  reveal: (answer) => {
    const a = Number(answer);
    const truthText = `ok. ${fmtFixed(PAST_BELL, 1)}% (wzór: ${fmtFixed(PAST_BELL, 2)}%)`;
    if (Math.abs(a - ALPHA * 100) <= 0.5)
      return { truthText, verdict: 'daleko', comment: `${fmtPct(ALPHA)} byłoby prawdą, gdyby odchylenie było znane. Tu każdy świat ma własne, czasem przypadkiem małe odchylenie — i wtedy t ucieka za granicę.` };
    const off = Math.abs(a - PAST_BELL);
    const verdict = off <= 1 ? 'trafione' : off <= 3 ? 'blisko' : 'daleko';
    return { truthText, verdict, comment: verdict === 'trafione' ? 'Dobrze: niepewność rozrzutu dokłada kilka punktów procentowych fałszywych alarmów.' : 'Ogony rozkładu t są grubsze niż dzwonu, ale przy tylu sesjach nie dramatycznie.' };
  },
  samples: { correct: Math.round(PAST_BELL * 10) / 10, wrong: ALPHA * 100 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Dane i odchylenie z próby',
    what: (c) => {
      const { n, m, sd } = nums(c.result);
      const ss = deviations(c.data.xs).reduce((a, d) => a + d * d, 0);
      return `Te same ${fmtCount(n, 'sesja', 'sesje', 'sesji')} Holu co w teście z (zob. 8.A1). Przypomnienie: [[wartość odniesienia]] (reference value) to norma, z którą porównujemy — tu ${fmtNum(REFERENCE, 1)} ms; [[rozkład zerowy]] to rozkład miary testowej w świecie bez efektu, w którym norma jest prawdą. Od każdej sesji rysujemy odcinek do średniej ${fmtFixed(m, 1)} ms i robimy z niego kwadrat. Pola kwadratów sumują się do ${fmtFixed(ss, 2)}. Odchylenie z próby (sample standard deviation) = pierwiastek z (suma kwadratów odchyleń / (liczba sesji − 1)): ${fmtFixed(ss, 2)} / ${fmtInt(n - 1)} = ${fmtFixed(ss / (n - 1), 2)}, a pierwiastek z tego to ${fmtFixed(sd, 2)} ms — [[odchylenie standardowe]] liczone z tych sesji.`;
    },
    why: 'Tym razem rozrzut bierzemy z tych samych danych, które testujemy, a nie z historii starej wersji. Dzielimy przez (liczba sesji − 1), bo średnią też policzyliśmy z tych sesji (zob. 1.5); ta liczba to [[stopnie swobody]] (degrees of freedom).',
    formulas: sdFormulas,
    animate: {
      duration: 2.5,
      lead: 'Od każdej sesji rysujemy odcinek do średniej, a z odcinka — kwadrat.',
      frame: (_prev, next, t) => [...dataBand(next.data.xs, { reference: REFERENCE, devs: phase(t, 0, 0.4) }), ...squaresBand(next.data.xs, phase(t, 0.35, 1))],
    },
    emphasize: () => ['odchylenia', 'kwadraty', 'srednia'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara t',
    what: (c) => {
      const { n, m, sd, se, diff, t } = nums(c.result);
      const z = zResult(c.data.xs).statistic;
      const same = Math.abs(sd - SIGMA_KNOWN) < 0.005;
      return `t = (średnia − wartość odniesienia) / (odchylenie z próby / pierwiastek z liczby sesji). Pierwiastek z ${fmtInt(n)} to ${fmtNum(Math.sqrt(n), 2)}, więc ${fmtFixed(sd, 2)} / ${fmtNum(Math.sqrt(n), 2)} = ${fmtFixed(se, 3)}, a ${fmtFixed(m, 1)} − ${fmtNum(REFERENCE, 1)} = ${fmtFixed(diff, 1)}. Stąd t = ${fmtFixed(diff, 1)} / ${fmtFixed(se, 3)} = ${fmtFixed(t, 2)}. To [[test t]] (t-test) dla jednej próby. ${same ? `Liczba wychodzi taka sama jak z = ${fmtFixed(z, 2)} w teście z, bo odchylenie z próby przypadkiem równa się historycznemu ${fmtNum(SIGMA_KNOWN, 1)} ms.` : `Test z dał z = ${fmtFixed(z, 2)}, bo używał historycznego odchylenia ${fmtNum(SIGMA_KNOWN, 1)} ms.`}`;
    },
    why: 'Wzór się nie zmienił, zmienia się tylko źródło odchylenia. Zmieni się za to świat bez efektu, z którym porównamy wynik.',
    formulas: tFormulas,
    emphasize: () => ['srednia', 'odniesienie', 't'],
  },
  {
    id: 'swiaty',
    stage: 'symulacja',
    title: 'Świat bez efektu, gdy rozrzut też zgadujemy',
    predict: predictTails,
    what: (c) => {
      const { n, df } = nums(c.result);
      const sim = c.sim;
      if (!sim) return 'Światy jeszcze nie ruszyły.';
      let past = 0;
      for (let i = 0; i < sim.values.length; i++) if (Math.abs(sim.values[i]) > Z_CRIT) past++;
      return `Budujemy ${fmtInt(sim.values.length)} światów bez efektu: w każdym ${fmtCount(n, 'sesja', 'sesje', 'sesji')} z dzwonu o średniej równej normie (${fmtNum(REFERENCE, 1)} ms) i odchyleniu ${fmtNum(SIGMA_KNOWN, 1)} ms. W każdym świecie t liczymy z **jego własnego** odchylenia. Gdy odchylenie wyjdzie małe (poniżej ${fmtFixed(SMALL_SD, 1)} ms — według wzoru w ${fmtPct(smallSdChance(n), 1)} światów), t skacze daleko. Histogram ma grubsze ogony niż przerywany dzwon; kładzie się na krzywej, którą jest [[rozkład t]] (t distribution) o ${fmtCountCase(df, 'stopniu', 'stopniach')} swobody: liczba sesji − 1 = ${fmtInt(n)} − 1 = ${fmtInt(df)}. W tym losowaniu |t| przekroczyło ${fmtFixed(Z_CRIT, 2)} w ${fmtPct(past / sim.values.length, 1)} światów (wzór: ${fmtPct(pastBell(df), 2)}). Światów z |t| co najmniej ${fmtFixed(Math.abs(sim.observed), 2)} było ${fmtInt(sim.extreme)}: wartość p z symulacji = (${fmtInt(sim.extreme)} + 1) / (${fmtInt(sim.values.length)} + 1) = ${fmtP(sim.pValue)} — prawie tyle, ile da krzywa t w następnym kroku.`;
    },
    why: 'Zgadywanie rozrzutu z kilku sesji dokłada niepewności, którą trzeba wliczyć. Rozkład t ją wlicza — dlatego ma grubsze ogony niż dzwon.',
    formulas: (c) => {
      const sim = c.sim;
      if (!sim) return [];
      let past = 0;
      for (let i = 0; i < sim.values.length; i++) if (Math.abs(sim.values[i]) > Z_CRIT) past++;
      return [formula(term(`odsetek światów z |t| > ${fmtFixed(Z_CRIT, 2)}`, past / sim.values.length, 4, 'symulacja'), [term('takie światy', past, 0), '/', term('wszystkie światy', sim.values.length, 0)])];
    },
    emphasize: () => ['symulacja'],
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p z rozkładu t',
    what: (c) => {
      const { df, p, crit, t } = nums(c.result);
      return `p = pole rozkładu t (${degrees(df)}) dalej niż ${fmtFixed(t, 2)} od zera, po obu stronach: ${fmtP(p)}. To [[wartość p]] (p-value). Granica ${fmtPct(ALPHA)} dla tego rozkładu to ${fmtFixed(crit, 3)}, nie ${fmtFixed(Z_CRIT, 2)} — ${Math.abs(t) > crit ? `t = ${fmtFixed(t, 2)} ją przekracza` : `t = ${fmtFixed(t, 2)} jej nie przekracza`}. Test z na tych samych liczbach dał p = ${fmtP(Z_P)}.`;
    },
    why: (c) => {
      const { p } = nums(c.result);
      const differ = (p < ALPHA) !== (Z_P < ALPHA);
      return `Ta sama miara, inny świat bez efektu, ${differ ? 'inna' : 'ta sama'} decyzja na poziomie ${fmtPct(ALPHA)}. Środkowy pas pokazuje prawy ogon: krzywa t leży nad dzwonem.`;
    },
    formulas: (c) => {
      const { p, crit } = nums(c.result);
      return [formula(term('wartość p', p, 3, 'p'), [term('pole obu ogonów rozkładu t za wynikiem', p, 3, 'ogon')], `Granica ${fmtPct(ALPHA)}: ${fmtFixed(crit, 3)}; z dzwonu: ${fmtFixed(Z_CRIT, 2)}.`)];
    },
    emphasize: () => ['wynik', 'ogon', 'p', 'granice'],
  },
  {
    id: 'liczba-sesji',
    stage: 'swiat',
    title: 'Ile sesji, żeby różnica znikła',
    controls: ['n'],
    what: (c) => {
      const n = nSlider(c);
      return `Suwak „liczba sesji” zmienia liczbę sesji, a t trzymamy na ${fmtFixed(T_HELD, 2)}. Przy ${sessionsAt(n)} rozkład t ma ${degrees(n - 1)}: p = ${fmtP(pHeld(n))}, granica ${fmtPct(ALPHA)} to ${fmtFixed(critAt(n), 3)}. Dla porównania przy ${fmtList(ANCHOR_N.map((k) => fmtInt(k)))} sesjach p wynosi kolejno ${semiList(ANCHOR_N.map((k) => fmtP(pHeld(k))))}; dzwon dałby zawsze ${fmtP(normalTwoSidedP(T_HELD))}.`;
    },
    why: 'Im więcej sesji, tym pewniej znamy rozrzut, więc krzywa t chudnie do dzwonu. Przy kilkudziesięciu sesjach t i z prawie się zgadzają; przy kilku — bardzo nie.',
    formulas: (c) => {
      const n = nSlider(c);
      return [
        formula(term('stopnie swobody', n - 1, 0), [term('liczba sesji', n, 0), '−', '1']),
        formula(term('wartość p', pHeld(n), 3, 'p'), [term(`pole obu ogonów rozkładu t za ${fmtFixed(T_HELD, 2)}`, pHeld(n), 3, 'ogon')]),
      ];
    },
    emphasize: () => ['granice', 'ogon'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Wartość p jest uczciwa tylko wtedy, gdy założenia stoją. Każde z nich łamie któraś pułapka karty.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const { m, se, crit, diff, sd, d, ci } = nums(c.result);
      const covers = ci.lower <= REFERENCE && REFERENCE <= ci.upper;
      return `Różnica od normy: ${fmtFixed(diff, 1)} ms. Przedział ${fmtInt(LEVEL * 100)}%: średnia ± [[mnożnik przedziału|mnożnik t]] × błąd standardowy, czyli ${fmtFixed(m, 1)} ± ${fmtFixed(crit, 3)} × ${fmtFixed(se, 3)}: od ${fmtFixed(ci.lower, 2)} do ${fmtFixed(ci.upper, 2)} ms. ${covers ? `Obejmuje wartość odniesienia ${fmtNum(REFERENCE, 1)}, co zgadza się z p powyżej ${fmtNum(ALPHA, 2)}` : `Nie obejmuje wartości odniesienia ${fmtNum(REFERENCE, 1)}, co zgadza się z p poniżej ${fmtNum(ALPHA, 2)}`} (zob. 7.6). d Cohena (Cohen's d) = różnica / odchylenie z próby = ${fmtFixed(diff, 1)} / ${fmtFixed(sd, 2)} = ${fmtFixed(d, 2)}.`;
    },
    why: (c) => {
      const { ci } = nums(c.result);
      return `Dane są zgodne zarówno z „bez zmiany”, jak i ze spowolnieniem o ${fmtFixed(ci.upper - REFERENCE, 2)} ms. Sama wartość p tego nie mówi.`;
    },
    formulas: effectFormulas,
    emphasize: () => ['przedzial', 'odniesienie'],
  },
  {
    id: 'bootstrap',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny: bootstrap',
    what: (c) => {
      const iv = c.sim?.interval;
      const { ci, n } = nums(c.result);
      if (!iv) return 'Bootstrap jeszcze nie ruszył.';
      const covers = iv.lower <= REFERENCE && REFERENCE <= iv.upper;
      const narrower = iv.upper - iv.lower < ci.upper - ci.lower;
      return `[[bootstrap]] (zob. 6.8): ${fmtInt(BOOT_RESAMPLES)} razy losujemy ${fmtCount(n, 'sesję', 'sesje', 'sesji')} ze zwracaniem z tych samych danych i liczymy średnią. [[przedział percentylowy|Przedział percentylowy]] w tym losowaniu: ${fmtFixed(iv.lower, 2)} … ${fmtFixed(iv.upper, 2)} ms, z rozkładu t: ${fmtFixed(ci.lower, 2)} … ${fmtFixed(ci.upper, 2)} ms. ${
        narrower
          ? `Bootstrap daje węższy przedział: przy tak małej próbie nie wie o niepewności samego rozrzutu (zob. 6.9). ${covers ? `Tu mimo to obejmuje ${fmtNum(REFERENCE, 1)}.` : `Tu węższy przedział nie obejmuje ${fmtNum(REFERENCE, 1)} — zaufanie mu dałoby „Hol zwolnił”, to samo złudzenie pewności co w teście z.`}`
          : `Szerokość ma podobną jak przedział z rozkładu t i ${covers ? 'też obejmuje' : 'nie obejmuje'} ${fmtNum(REFERENCE, 1)}.`
      }`;
    },
    why: 'Przy małych próbach rozkład t jest uczciwszy niż symulacja z samych danych: bootstrap widzi tylko te sesje, które mamy.',
    formulas: (c) => {
      const iv = c.sim?.interval;
      if (!iv) return [];
      const ordered = `wśród ${fmtInt(BOOT_RESAMPLES)} uporządkowanych średnich`;
      return [
        formula(term('dolny koniec przedziału bootstrap', iv.lower, 2, 'bootstrap'), [term(`średnia na miejscu ${fmtPct((1 - LEVEL) / 2, 1)} ${ordered}`, iv.lower, 2, 'bootstrap')]),
        formula(term('górny koniec przedziału bootstrap', iv.upper, 2, 'bootstrap'), [term(`średnia na miejscu ${fmtPct((1 + LEVEL) / 2, 1)} ${ordered}`, iv.upper, 2, 'bootstrap')]),
      ];
    },
    emphasize: () => ['bootstrap', 'przedzial'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const { n, p, ci, diff, sd, crit } = nums(c.result);
      const planMargin = critAt(PLAN_N) * (sd / Math.sqrt(PLAN_N));
      const decided = p < ALPHA;
      return `Gdy rozrzut szacujemy z ${fmtCountCase(n, 'sesji', 'sesji')}, p = ${fmtP(p)}. ${decided ? 'To poniżej progu' : `Dane nie wykluczają, że Hol się nie zmienił, ale też nie wykluczają spowolnienia do ok. ${fmtFixed(ci.upper - REFERENCE, 1)} ms`}. Test z dawał ${fmtP(Z_P)} tylko dlatego, że udawał pewność co do rozrzutu. Raport: „${fmtSigned(diff, 1)} ms (przedział ${fmtFixed(ci.lower, 2)}–${fmtFixed(ci.upper, 2)} ms), za mało sesji na rozstrzygnięcie; zebrać ok. ${fmtInt(PLAN_N)}”. Przy ${fmtInt(PLAN_N)} sesjach i tym samym rozrzucie margines spadnie z ${fmtFixed(crit * (sd / Math.sqrt(n)), 2)} do ok. ${fmtFixed(planMargin, 2)} ms.`;
    },
    why: 'Brak dowodu zmiany to nie dowód jej braku (zob. 7.12). Uczciwy raport podaje wielkość zmiany z przedziałem i mówi, czego jeszcze nie wiemy.',
    formulas: (c) => tFormulas(c).slice(2),
    emphasize: () => ['wynik', 'przedzial'],
  },
];

export default buildTestCard<Data>({
  id: '8.A2',
  title: 'Te same liczby, inna wartość p — dlaczego?',
  cardName: 't (jedna próba)',
  level: 'rdzeń',
  requires: ['6.2'],
  defaultSeed: 1,
  question: (c) => {
    const { n, m, sd } = nums(c.result);
    return `Te same ${fmtCount(n, 'sesja', 'sesje', 'sesji')} Holu po poprawce oświetlenia: średnia **${fmtFixed(m, 1)} ms**, norma **${fmtNum(REFERENCE, 1)} ms**. Test z (zob. 8.A1) dał p = ${fmtP(Z_P)}, ale historyczne odchylenie ${fmtNum(SIGMA_KNOWN, 1)} ms dotyczyło starej wersji. Liczymy odchylenie z tych ${fmtCountCase(n, 'sesji', 'sesji')}: wychodzi **${fmtFixed(sd, 2)} ms**. Czy wniosek „Hol zwolnił” się utrzyma, gdy rozrzut też szacujemy z danych?`;
  },
  data: () => lessonData(),
  test: tTest,
  card: {
    pytanie: 'Hol zwolnił?',
    dane: (c) => fmtCount(c.data.xs.length, 'sesja Holu', 'sesje Holu', 'sesji Holu'),
    miara: (c) => `t = ${fmtFixed(c.result.statistic, 2)}`,
    swiat: { value: (c) => `t (${fmtCount(c.result.df ?? NaN, 'stopień', 'stopnie', 'stopni')})`, at: 'swiaty' },
    p: { value: (c) => `p = ${fmtP(c.result.pValue)} (z: ${fmtP(Z_P)})`, at: 'p' },
    efekt: (c) => `${fmtSigned(nums(c.result).diff, 1)} ms, d = ${fmtFixed(nums(c.result).d, 2)}`,
    symulacja: { value: (c) => (c.sim?.interval ? `${fmtFixed(c.sim.interval.lower, 2)} … ${fmtFixed(c.sim.interval.upper, 2)} ms` : '…'), at: 'bootstrap' },
  },
  nullDist: { ...tNull({ domain: [-6, 6] }), showFrom: 'swiaty' },
  simulation: {
    kind: 'permutation',
    name: 'światy bez efektu',
    resamples: WORLDS,
    draw: (d: Data, rng) => nullWorldT(d.xs.length, rng),
    axis: 'null',
    unit: ['świat', 'światy', 'światów'],
    lead: 'Losujemy światy bez efektu i w każdym liczymy t z jego własnego odchylenia — histogram rośnie na tle krzywej rozkładu t.',
    interval: {
      resamples: BOOT_RESAMPLES,
      level: LEVEL,
      draw: drawPerData((d: Data) => bootMeanDraw(d.xs)),
      estimate: (d) => meanOf(d.xs),
    },
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne — to najważniejsze założenie (zob. 7.11);' },
    { short: 'jednostka = sesja', text: 'jednostką jest sesja: „liczba sesji” w mianowniku to liczba sesji, nie klatek — klatki najpierw uśredniamy do sesji;' },
    { short: 'średnia jak dzwon', text: 'średnia z próby ma rozkład bliski dzwonu: przy małej próbie same dane powinny być bliskie dzwonu i bez wartości odstających, przy dużej wystarcza centralne twierdzenie graniczne (zob. 6.3).' },
  ],
  params: [{ id: 'n', label: 'liczba sesji', help: 't trzymane na stałej wartości; zmienia się tylko liczba sesji', kind: 'slider', default: N_DATA, min: N_MIN, max: N_MAX, step: 1, format: (v) => fmtInt(v) }],
  steps,
  scene: (c) => {
    const ci = c.reached('efekt') ? c.result.ci! : null;
    const boot = c.reached('bootstrap') && c.sim?.interval ? c.sim.interval : null;
    const top = dataBand(c.data.xs, { reference: REFERENCE, devs: c.stepId === 'dane' ? 1 : 0, ci, boot });
    const middle = c.reached('p') ? tailBand(c.stepId === 'liczba-sesji' ? nSlider(c) : c.data.xs.length) : squaresBand(c.data.xs, c.reached('dane') ? 1 : 0);
    return [...top, ...middle];
  },
  caption: (c) =>
    c.reached('p')
      ? 'Górny pas — sesje Holu; środkowy — prawy ogon rozkładu t i dzwonu; dolny — świat bez efektu.'
      : c.reached('swiaty')
        ? 'Górny pas — sesje Holu; środkowy — kwadraty odchyleń; dolny — świat bez efektu.'
        : 'Niebieskie klocki to sesje Holu; przerywana linia — wartość odniesienia, linia wyniku — średnia.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
