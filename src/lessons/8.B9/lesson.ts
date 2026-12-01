/**
 * LEKCJA 8.B9 „Test dla percentyli” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B9.md.
 *
 * Jak test mieści się w szablonie (jak w 8.B2): wynik karty to różnica p95 z przedziałem bootstrapowym (2 000 losowań
 * policzonych raz na dane, model.ts); wzoru na wartość p nie ma, więc daje ją odpowiednik symulacyjny szablonu — tasowanie
 * etykiet z miarą „różnica p95” na własnej osi w pasie BOTTOM. Rozkład „świata bez efektu” szablonu nie jest rysowany
 * (showFrom: 'nigdy'), służy tylko za nazwę. Pasy TOP i MIDDLE — scene.ts.
 */
import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import {
  BANDS,
  buildTestCard,
  drawPerData,
  formula,
  normalPdf,
  permutationDraw,
  shownCount,
  stepOf,
  term,
  type CardCtx,
  type CardStep,
  type ContinuousNull,
} from '../../engine/testCard';
import type { ActorSpec, PredictTask } from '../../engine/types';
import { median } from '../../stats/describe';
import { quantileCI } from '../../stats/estimate';
import type { TestResult } from '../../stats/htest';
import { ALPHA, BUILDS, DEFAULT_SEED_B9, LEVEL, N, P, PERM, P_HIGH, P_LOW, REQ_MS, TRUTH, cardTest, lessonData, pctDiff, placeOf, r2, sortAsc, type Data } from './model';
import { histActors, pText, stripActors } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const SIM_DOMAIN: [number, number] = [-5, 5];
const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const ms = (x: number): string => `${fmtFixed(x, 2)} ms`;
/** Odpowiedź predykcji „to mniej więcej ta liczba” — w promieniu 0,3 ms. */
const NEAR_MS = 0.3;
/** Wartość p poniżej 0,001 z tyloma miejscami, żeby zapis był dokładny i mniejszy niż 0,001 (1 / 2 001 → 0,0005). */
const smallP = (p: number): string => {
  for (const d of [4, 5, 6, 7]) if (Number(fmtFixed(p, d).replace(',', '.')) < 0.001) return fmtFixed(p, d);
  return fmtFixed(p, 8);
};

/** Liczby kroków tak, jak je pokazujemy (pamiętane na obiekt danych). */
const memo = new WeakMap<Data, ReturnType<typeof compute>>();
function compute(d: Data, r: TestResult) {
  const sb = sortAsc(d.before);
  const sa = sortAsc(d.after);
  const n = d.before.length;
  const place = placeOf(n);
  const k = Math.floor(place); // miejsce od 1
  const frac = place - k;
  const medB = r2(median(d.before));
  const medA = r2(median(d.after));
  const meanB = r2(stepOf(r, 'meanBefore'));
  const meanA = r2(stepOf(r, 'meanAfter'));
  const overB = d.before.filter((v) => v > REQ_MS).length;
  const overA = d.after.filter((v) => v > REQ_MS).length;
  return {
    n,
    place,
    k,
    frac,
    b: [sb[k - 1], sb[k]] as const,
    a: [sa[k - 1], sa[k]] as const,
    p95B3: r3(stepOf(r, 'p95Before')),
    p95A3: r3(stepOf(r, 'p95After')),
    p95B: r2(stepOf(r, 'p95Before')),
    p95A: r2(stepOf(r, 'p95After')),
    diff: r.statistic,
    lo: r.ci!.lower,
    hi: r.ci!.upper,
    excl: r.ci!.lower > 0 || r.ci!.upper < 0,
    medB,
    medA,
    medDiff: r2(medA - medB),
    meanB,
    meanA,
    meanDiff: r2(meanA - meanB),
    welchP: stepOf(r, 'welchP'),
    ciB: quantileCI(sb, P / 100, LEVEL),
    ciA: quantileCI(sa, P / 100, LEVEL),
    overB,
    overA,
    qr: Math.round((sa[k - 1] - sb[k - 1]) * 10) / 10,
  };
}
export function nums(d: Data, r: TestResult): ReturnType<typeof compute> {
  let v = memo.get(d);
  if (!v) {
    v = compute(d, r);
    memo.set(d, v);
  }
  return v;
}
const numsOf = (c: C) => nums(c.data, c.result);
const f1 = (x: number): string => fmtFixed(x, 1);

// ───────────────────────────── scena ─────────────────────────────

function sceneOf(c: C, o: { pointer?: number | null; count?: number; showIv?: boolean } = {}): ActorSpec[] {
  const v = numsOf(c);
  return [
    ...stripActors({
      before: c.data.before,
      after: c.data.after,
      band: BANDS.top,
      p: P,
      marks: o.pointer === undefined || o.pointer === null ? c.reached('dane') : false,
      big: c.reached('miara'),
      ci: c.reached('test') ? [[v.ciB.lower, v.ciB.upper], [v.ciA.lower, v.ciA.upper]] : null,
      pointer: o.pointer ?? null,
    }),
    ...histActors({
      dist: c.data.boot,
      count: o.count ?? (c.reached('bootstrap') ? c.data.boot.length : 0),
      band: BANDS.middle,
      lower: v.lo,
      upper: v.hi,
      showIv: o.showIv ?? c.reached('bootstrap'),
      title: 'różnice p95 z bootstrapu',
    }),
  ];
}

const NULL_SPEC: ContinuousNull = {
  kind: 'continuous',
  name: () => 'różnice p95 z tasowań etykiet',
  short: () => 'różnica p95 = 0',
  axisTitle: 'różnica p95 po − przed (ms)',
  statLabel: 'różnica p95',
  showFrom: 'nigdy',
  domain: () => SIM_DOMAIN,
  pdf: (x, r) => {
    const se = stepOf(r, 'standardError');
    return normalPdf(x / se) / se;
  },
};

// ───────────────────────────── założenia ─────────────────────────────

export const ASSUMPTIONS = [
  { short: 'jedna wartość na sesję', text: 'sesje są niezależne — jedna wartość na sesję; losowanie pojedynczych klatek udaje niezależność (pułapka 2);' },
  {
    short: 'dość sesji w ogonie',
    text: `w ogonie musi być dość sesji: na 5% najwolniejszych z ${fmtInt(N)} przypada ${fmtInt(N)} × 0,05 = ${fmtNum(N * 0.05)} sesji, na 1% tylko ${fmtInt(N)} × 0,01 = ${fmtNum(N * 0.01)} — pułapka 1 (zob. 6.7);`,
  },
  { short: 'ten sam skład tygodni', text: 'obie próby są losowe, z tych samych dni tygodnia i z tym samym składem sprzętu — inaczej p95 przesuwa się bez udziału buildu (zob. 1.14).' },
];

// ───────────────────────────── predykcja przed krokiem 1 ─────────────────────────────

const TRUE_DIFF = TRUTH.after.p95 - TRUTH.before.p95;
const DEFAULT_DATA = lessonData(makeEnv(DEFAULT_SEED_B9, {}));
const DEFAULT_NUMS = nums(DEFAULT_DATA, cardTest(DEFAULT_DATA));

export type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Ocena zgadywania: typowe pomyłki (zmiana średniej albo mediany) zawsze „daleko”; prawda świata też trafiona. */
export function guessVerdict(a: number, diff: number, meanDiff: number, medDiff: number): Verdict {
  const d = Math.abs(a - diff);
  if (d <= 0.3 || Math.abs(a - TRUE_DIFF) <= 0.3) return 'trafione';
  if (Math.abs(a - meanDiff) <= d || Math.abs(a - medDiff) <= d) return 'daleko';
  return d <= 0.8 ? 'blisko' : 'daleko';
}

export const PREDICT_ID = '8.B9-p-p95';
const predictP95: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ID,
  title: 'O ile wzrosło p95?',
  prompt: 'Pytanie lekcji podaje, jak zmieniły się mediana i średnia. O ile — Twoim zdaniem — wzrosło p95 (w ms)?',
  input: { type: 'number', min: -5, max: 10, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'Pomyśl, których sesji dotyczy zmiana: wszystkich czy tylko części?',
    'Build spowalnia tylko słaby sprzęt, a słaby sprzęt to głównie najwolniejsze sesje — górna część rozkładu.',
    'Gdy przesuwa się tylko górna część, p95 rośnie mniej więcej o tyle, o ile spowolniono te sesje, a średnia — tylko o część tej wartości.',
  ],
  explanation: 'Średnia rozkłada spowolnienie słabego sprzętu na wszystkie sesje, mediana prawie go nie widzi, a p95 stoi właśnie wśród sesji słabego sprzętu i przesuwa się razem z nimi.',
  reveal: (answer, state) => {
    const s = state as { data: Data; result: TestResult };
    const v = nums(s.data, s.result);
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = guessVerdict(a, v.diff, v.meanDiff, v.medDiff);
    const comment =
      Math.abs(a - v.meanDiff) <= NEAR_MS
        ? `To mniej więcej zmiana średniej (${ms(v.meanDiff)}). „Wszystko przesuwa się razem” tu nie działa: build spowolnił tylko słaby sprzęt, czyli górną część rozkładu.`
        : Math.abs(a - v.medDiff) <= NEAR_MS
          ? `To mniej więcej zmiana mediany (${ms(v.medDiff)}). Mediana słabo czuje tę zmianę, bo dotknęła ona tylko najwolniejszych sesji — a p95 stoi właśnie wśród nich.`
          : Math.abs(a - TRUE_DIFF) <= NEAR_MS && Math.abs(a - v.diff) > NEAR_MS
            ? `To prawda tego świata (${fmtSigned(TRUE_DIFF, 2)} ms). W tym tygodniu z próby wyszło ${ms(v.diff)} — losowanie sesji dokłada swoje.`
            : a < v.diff - NEAR_MS
              ? `Za mało: spowolnienie słabego sprzętu przesuwa górną część rozkładu prawie w całości. W tym tygodniu p95 wzrosło o ${ms(v.diff)}.`
              : `W tym tygodniu p95 wzrosło o ${ms(v.diff)}: prawie o całe spowolnienie słabego sprzętu.`;
    return { truthText: ms(v.diff), verdict, comment };
  },
  samples: { correct: Math.round(DEFAULT_NUMS.diff * 10) / 10, wrong: Math.round(DEFAULT_NUMS.meanDiff * 10) / 10 },
};

// ───────────────────────────── kroki ─────────────────────────────

const stepNo = (id: string): number => steps.findIndex((s) => s.id === id) + 1;

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i trzy liczby',
    predict: predictP95,
    what: (c) => {
      const v = numsOf(c);
      return `Dwa tygodnie Areny, po ${fmtInt(v.n)} losowych sesji: build ${BUILDS[0]} (przed) i build ${BUILDS[1]} (po). Z tych samych danych trzy liczby. [[mediana|Mediana]]: ${ms(v.medB)} → ${ms(v.medA)}, różnica ${fmtFixed(v.medA, 2)} − ${fmtFixed(v.medB, 2)} = ${ms(v.medDiff)}. [[średnia|Średnia]]: ${ms(v.meanB)} → ${ms(v.meanA)}, różnica ${fmtFixed(v.meanA, 2)} − ${fmtFixed(v.meanB, 2)} = ${ms(v.meanDiff)}; [[test t Welcha]] daje dla niej ${pText(v.welchP, '=')}. 95. [[percentyl]] (p95): ${ms(v.p95B)} → ${ms(v.p95A)}, różnica ${fmtFixed(v.p95A, 2)} − ${fmtFixed(v.p95B, 2)} = ${ms(v.diff)}.`;
    },
    why: 'Zmiana dotknęła tylko słabego sprzętu, czyli głównie najwolniejszych sesji — górnej części rozkładu. Średnia rozkłada ją na wszystkie sesje, mediana jej prawie nie widzi; pytanie zespołu dotyczy p95.',
    formulas: (c) => {
      const v = numsOf(c);
      return [formula(term('różnica p95', v.diff, 2, 'p95'), [term('p95 po', v.p95A, 2), '−', term('p95 przed', v.p95B, 2)])];
    },
    emphasize: () => ['p95', 'mediana', 'wymaganie'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara: różnica percentyli',
    what: (c) => {
      const v = numsOf(c);
      const one = (name: string, x: readonly [number, number], p3: number, p2: number): string =>
        `${name}: ${f1(x[0])} + ${fmtNum(v.frac, 2)} × (${f1(x[1])} − ${f1(x[0])}) = ${f1(x[0])} + ${fmtNum(v.frac, 2)} × ${f1(x[1] - x[0])} = ${fmtFixed(p3, 3)} ≈ ${ms(p2)}`;
      return `Ustawiamy sesje każdego tygodnia od najszybszej do najwolniejszej. Miejsce p95 = 1 + (liczba sesji − 1) × 0,95 = 1 + ${fmtInt(v.n - 1)} × 0,95 = ${fmtNum(v.place, 2)} (zob. 1.2): między ${fmtInt(v.k)}. a ${fmtInt(v.k + 1)}. sesją, ${fmtNum(v.frac, 2)} drogi dalej. ${one('Przed', v.b, v.p95B3, v.p95B)}. ${one('Po', v.a, v.p95A3, v.p95A)}. Miara = p95 po − p95 przed = ${fmtFixed(v.p95A, 2)} − ${fmtFixed(v.p95B, 2)} = ${ms(v.diff)}. Test, którego miarą jest różnica wybranego percentyla dwóch grup, to [[test dla percentyli]] (quantile difference test).`;
    },
    why: 'p95 to liczba z wymagania „95% sesji poniżej 27 ms” — testujemy dokładnie ją, a nie jej zastępstwo (średnią czy medianę).',
    formulas: (c) => {
      const v = numsOf(c);
      const one = (name: string, x: readonly [number, number], p3: number, tag: string) =>
        formula(term(`p95 ${name}`, p3, 3, tag), [term(`${fmtInt(v.k)}. sesja`, x[0], 1), '+', term('ułamek drogi', v.frac, 2), '×', '(', term(`${fmtInt(v.k + 1)}. sesja`, x[1], 1), '−', term(`${fmtInt(v.k)}. sesja`, x[0], 1), ')']);
      return [
        formula(term('miejsce p95', v.place, 2), ['1 +', '(', term('liczba sesji', v.n, 0), '− 1 )', '×', term('p95 jako ułamek', 0.95, 2)]),
        one('przed', v.b, v.p95B3, 'grupa0'),
        one('po', v.a, v.p95A3, 'grupa1'),
        formula(term('miara: różnica p95', v.diff, 2, 'p95'), [term('p95 po', v.p95A, 2), '−', term('p95 przed', v.p95B, 2)]),
      ];
    },
    animate: {
      duration: 2.5,
      lead: 'Wskaźnik idzie po posortowanych sesjach obu tygodni, od najszybszej do miejsca p95.',
      frame: (prev, next, t) => sceneOf(prev, { pointer: Math.floor(ease(t) * (numsOf(next).k - 1)) }),
    },
    emphasize: () => ['p95'],
  },
  {
    id: 'bootstrap',
    stage: 'efekt',
    title: 'Ile mogłoby wyjść w innym tygodniu',
    what: (c) => {
      const v = numsOf(c);
      return `Z każdego tygodnia losujemy ${fmtInt(v.n)} sesji ze zwracaniem — jedna sesja może trafić się kilka razy, inna wcale — i liczymy oba p95 oraz ich różnicę. To [[bootstrap dwóch prób]] (two-sample bootstrap; zob. 8.B2). Powtarzamy to ${fmtInt(c.data.boot.length)} razy. [[przedział percentylowy|Przedział]] ${fmtPct(LEVEL)} (percentile interval) sięga od ${fmtNum(P_LOW, 1)}. do ${fmtNum(P_HIGH, 1)}. percentyla tych różnic: w tym tygodniu od ${fmtFixed(v.lo, 2)} do ${ms(v.hi)}.`;
    },
    why: (c) => {
      const v = numsOf(c);
      return `Różnica p95 zależy od kilku najwolniejszych sesji każdej grupy: nad miejscem p95 stoi ${fmtInt(v.n)} − ${fmtInt(v.k)} = ${fmtInt(v.n - v.k)} sesji. Bootstrap pokazuje, jak bardzo ta liczba chwiałaby się w innym tygodniu.`;
    },
    formulas: (c) => {
      const v = numsOf(c);
      return [
        formula(term('dolny koniec przedziału', v.lo, 2, 'przedzial'), [term(`${fmtNum(P_LOW, 1)}. percentyl różnic z losowań`, v.lo, 2)]),
        formula(term('górny koniec przedziału', v.hi, 2, 'przedzial'), [term(`${fmtNum(P_HIGH, 1)}. percentyl różnic z losowań`, v.hi, 2)]),
      ];
    },
    animate: {
      duration: 4,
      lead: 'Losujemy sesje ze zwracaniem i dokładamy kolejne różnice p95 do histogramu.',
      frame: (prev, next, t) => sceneOf(prev, { count: shownCount(next.data.boot.length, t), showIv: false }),
    },
    emphasize: () => ['losowania', 'przedzial'],
  },
  {
    id: 'test',
    stage: 'swiat',
    title: 'Test z przedziału',
    what: (c) => {
      const v = numsOf(c);
      const where = (ci: { lower: number; upper: number }): string => (REQ_MS > ci.upper ? 'nad przedziałem' : REQ_MS < ci.lower ? 'pod przedziałem' : 'w przedziale');
      const tail = REQ_MS < v.ciA.lower ? ' Po zmianie p95 jest ponad wymaganiem nawet na dolnym końcu przedziału.' : REQ_MS <= v.ciA.upper ? ' Po zmianie te dane nie rozstrzygają, czy wymaganie stoi.' : '';
      return `Świat bez efektu to różnica p95 równa zero ([[hipoteza zerowa]]). Zero leży ${v.excl ? 'poza przedziałem' : 'w przedziale'} ${fmtFixed(v.lo, 2)} … ${ms(v.hi)}, więc test ${v.excl ? 'odrzuca' : 'nie odrzuca'} „brak zmiany” na poziomie ${fmtPct(ALPHA)} (zob. 7.6). Przy okazji p95 każdego tygodnia ma własny przedział z pozycji (zob. 6.7): przed od ${f1(v.ciB.lower)} do ${f1(v.ciB.upper)} ms, po od ${f1(v.ciA.lower)} do ${f1(v.ciA.upper)} ms. Wymaganie ${fmtInt(REQ_MS)} ms leży ${where(v.ciB)} „przed” i ${where(v.ciA)} „po”.${tail}`;
    },
    why: 'Jeden rachunek daje i „czy” (gdzie leży zero), i „o ile” (końce przedziału).',
    formulas: (c) => {
      const v = numsOf(c);
      return [
        formula(term('dolny koniec przedziału p95 po', v.ciA.lower, 1, 'przedzial'), [term(`${fmtInt(v.ciA.lowerRank)}. sesja po`, v.ciA.lower, 1)]),
        formula(term('górny koniec przedziału p95 po', v.ciA.upper, 1, 'przedzial'), [term(`${fmtInt(v.ciA.upperRank)}. sesja po`, v.ciA.upper, 1)]),
      ];
    },
    emphasize: () => ['przedzial', 'zero', 'wymaganie'],
  },
  {
    id: 'tasowanie',
    stage: 'symulacja',
    title: 'Świat bez efektu: tasowanie',
    what: (c) => {
      const v = numsOf(c);
      const sim = c.sim;
      if (!sim) return 'Tasowanie jeszcze nie ruszyło.';
      return `Mieszamy etykiety „build ${BUILDS[0]}” i „build ${BUILDS[1]}” wszystkich ${fmtInt(2 * v.n)} sesji i losowo dzielimy je na dwie grupy po ${fmtInt(v.n)} — w takim świecie build nie ma znaczenia ([[test permutacyjny]], zob. 8.B1). Za każdym razem liczymy różnicę p95. Na ${fmtInt(sim.values.length)} tasowań różnica co najmniej tak daleka od zera jak nasze ${ms(v.diff)} wyszła ${fmtCount(sim.extreme, 'raz', 'razy', 'razy')}, więc [[wartość p]] = (${fmtInt(sim.extreme)} + 1) / (${fmtInt(sim.values.length)} + 1) ≈ ${sim.pValue < 0.001 ? `${smallP(sim.pValue)}, czyli p < 0,001` : fmtP(sim.pValue)}.`;
    },
    why: (c) => {
      const v = numsOf(c);
      const agree = c.sim ? c.sim.pValue < ALPHA === v.excl : true;
      return agree
        ? 'Drugi, niezależny odpowiednik symulacyjny: tasowanie odpowiada na „czy”, bootstrap na „o ile” — tu obie drogi prowadzą do tego samego wniosku.'
        : 'Tasowanie odpowiada na „czy”, bootstrap na „o ile”. Tym razem werdykty się różnią: wynik leży blisko granicy, a obie liczby pochodzą z losowań.';
    },
    emphasize: () => ['symulacja', 'wynik'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia i wielkość efektu',
    what: (c) => {
      const v = numsOf(c);
      const list = ASSUMPTIONS.map((a, i) => `(${'abc'[i]}) ${a.text}`).join(' ');
      return `Karta wymienia, kiedy wierzyć wynikowi: ${list} Wielkość efektu dla zespołu to dwie liczby: różnica p95 ${ms(v.diff)} z przedziałem ${fmtFixed(v.lo, 2)} … ${ms(v.hi)} oraz odsetek sesji ponad ${fmtInt(REQ_MS)} ms: ${fmtInt(v.overB)} / ${fmtInt(v.n)} = ${fmtPct(v.overB / v.n, 1)} przed i ${fmtInt(v.overA)} / ${fmtInt(v.n)} = ${fmtPct(v.overA / v.n, 1)} po (prawda tego świata: ${fmtPct(TRUTH.before.above, 1)} → ${fmtPct(TRUTH.after.above, 1)}). Czy ten odsetek wzrósł, sprawdza osobny test (zob. 8.B10).`;
    },
    why: 'Wynik w ms i odsetek sesji ponad wymaganiem to dwie liczby, których szuka zespół; założenia mówią, kiedy obu wierzyć.',
    formulas: (c) => {
      const v = numsOf(c);
      return [
        formula(term('odsetek ponad wymaganiem przed', v.overB / v.n, 3, 'grupa0'), [term('sesje ponad wymaganiem przed', v.overB, 0), '/', term('liczba sesji', v.n, 0)]),
        formula(term('odsetek ponad wymaganiem po', v.overA / v.n, 3, 'grupa1'), [term('sesje ponad wymaganiem po', v.overA, 0), '/', term('liczba sesji', v.n, 0)]),
      ];
    },
    emphasize: () => ['wymaganie'],
  },
  {
    id: 'regresja',
    stage: 'efekt',
    title: 'Druga droga: regresja kwantylowa',
    what: (c) => {
      const v = numsOf(c);
      return `Ten sam wynik daje model „p95 czasu klatki = poziom + różnica × (build ${BUILDS[1]})”, w którym „build ${BUILDS[1]}” to 1 dla sesji po zmianie i 0 przed. To [[regresja kwantylowa]] (quantile regression): model, który zamiast średniej opisuje wybrany percentyl. Z jedną cechą tak/nie model ma tylko dwa poziomy, więc najlepszy „p95 grupy” to p95 tej grupy — tyle że bez interpolacji, jako ${fmtInt(v.k)}. sesja: przed ${f1(v.b[0])} ms, po ${f1(v.a[0])} ms. Współczynnik przy buildzie = ${f1(v.a[0])} − ${f1(v.b[0])} = ${f1(v.qr)} ms, a różnica z interpolacją z kroku ${stepNo('miara')} to ${ms(v.diff)}. Ponieważ ${fmtInt(v.n)} × 0,95 = ${fmtNum(v.n * 0.95, 2)} to liczba całkowita, model równie dobrze może wziąć ${fmtInt(v.k + 1)}. sesję — rozwiązanie nie jest jednoznaczne.`;
    },
    why: 'Do modelu można dopisać inne cechy, np. klasę sprzętu, i porównać p95 przy tym samym składzie sprzętu. Gdy skład zmienił się między tygodniami, porównanie wprost myli; regresja kwantylowa to naprawia (zob. 9.10).',
    formulas: (c) => {
      const v = numsOf(c);
      return [formula(term('współczynnik przy buildzie', v.qr, 1), [term(`${fmtInt(v.k)}. sesja po`, v.a[0], 1), '−', term(`${fmtInt(v.k)}. sesja przed`, v.b[0], 1)])];
    },
    emphasize: () => ['p95'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const v = numsOf(c);
      const p = c.sim ? ` tasowanie ${pText(c.sim.pValue)};` : '';
      const welch = v.welchP > ALPHA ? 'Welch jej nie potwierdza' : 'tu Welch też ją widzi';
      const req = REQ_MS < v.ciA.lower ? ` Wymaganie „95% sesji poniżej ${fmtInt(REQ_MS)} ms” po zmianie nie jest spełnione.` : '';
      const head = v.excl && v.diff > 0 ? `Tak: p95 sesji wzrosło w tym tygodniu o ${ms(v.diff)}` : v.excl ? `p95 sesji zmieniło się w tym tygodniu o ${ms(v.diff)}` : `Te dane nie rozstrzygają: różnica p95 wynosi ${ms(v.diff)}, ale przedział obejmuje zero`;
      return `${head} (przedział ${fmtFixed(v.lo, 2)} … ${fmtFixed(v.hi, 2)};${p} prawda tego świata ${fmtSigned(TRUE_DIFF, 2)} ms). Mediana zmieniła się o ${ms(v.medDiff)}, średnia o ${ms(v.meanDiff)}, a ${welch} (${pText(v.welchP, '=')}).${req} W tym świecie build ${BUILDS[1]} spowalnia tylko sesje na słabym sprzęcie — to one tworzą ogon.`;
    },
    why: 'O ogon pyta się testem ogona: średnia i mediana odpowiadają na inne pytania.',
    formulas: (c) => {
      const v = numsOf(c);
      return [formula(term('różnica p95', v.diff, 2, 'p95'), [term('p95 po', v.p95A, 2), '−', term('p95 przed', v.p95B, 2)])];
    },
    emphasize: () => ['p95', 'przedzial', 'wynik'],
  },
];

export default buildTestCard<Data>({
  id: '8.B9',
  title: 'Mediana stoi, a p95 skoczyło?',
  cardName: 'test dla percentyli',
  level: 'rdzeń',
  requires: ['6.7', '6.8'],
  defaultSeed: DEFAULT_SEED_B9,
  question: (c) => {
    const v = numsOf(c);
    return `Arena, build ${BUILDS[0]} i build ${BUILDS[1]}: po **${fmtInt(v.n)} losowych sesji** z tygodnia przed i tygodnia po (czas klatki sesji). Mediana: ${ms(v.medB)} → ${ms(v.medA)}; średnia: ${ms(v.meanB)} → ${ms(v.meanA)} (test t Welcha: ${pText(v.welchP, '=')}). Ale zespół wydajności pilnuje wymagania **„95% sesji poniżej ${fmtInt(REQ_MS)} ms”**, czyli p95. Czy p95 naprawdę wzrosło — i o ile, z jaką niepewnością?`;
  },
  data: (env) => lessonData(env),
  test: cardTest,
  card: {
    pytanie: 'p95 wzrosło? o ile?',
    dane: (c) => `${fmtInt(c.data.before.length)} + ${fmtInt(c.data.after.length)} sesji`,
    miara: (c) => `różnica p95 ${fmtFixed(c.result.statistic, 2)}`,
    swiat: 'różnica p95 = 0',
    p: { value: (c) => (c.sim ? pText(c.sim.pValue) : '…'), at: 'tasowanie' },
    efekt: (c) => `${fmtFixed(c.result.ci!.lower, 2)} … ${fmtFixed(c.result.ci!.upper, 2)} ms`,
    symulacja: `${fmtInt(PERM)} tasowań`,
  },
  nullDist: NULL_SPEC,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: PERM,
    draw: drawPerData((d: Data) => permutationDraw(d.before, d.after, pctDiff(P))),
    axis: { domain: SIM_DOMAIN, title: 'różnica (ms)' },
    lead: 'Tasujemy etykiety buildów i liczymy różnicę p95 od nowa — histogram świata bez efektu rośnie wokół zera.',
  },
  assumptions: ASSUMPTIONS,
  steps,
  scene: (c) => sceneOf(c),
  caption: (c) =>
    c.reached('tasowanie')
      ? 'Górny pas — sesje; środkowy — różnice p95 z bootstrapu; dolny — różnice p95 z tasowań (świat bez efektu).'
      : c.reached('bootstrap')
        ? 'Górny pas — sesje; środkowy — różnice p95 z bootstrapu, klamra to przedział 95%.'
        : 'Dwa paski sesji: niebieski przed, pomarańczowy po. Krótka kreska — mediana, długa — p95.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

