/**
 * LEKCJA 8.D5 „Dwuczynnikowa i interakcje” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.D5.md. Kluczowy obraz (powierzchnia średnich build × sprzęt w 3D) — scene.ts.
 * Ponad szablon: tabela średnich (kroki 1–3) i tabela analizy wariancji (krok interakcji) w dolnym pasie, który do kroku
 * ze światem bez efektu jest pusty (tak samo jak w 8.D1), oraz przełącznik „model bez interakcji” w kroku interakcji.
 * Liczby w tekstach kroków: „z pokazanych liczb” — sumy kwadratów 2 miejsca, średnie kwadraty z tych sum 3 miejsca, F z tych średnich.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { buildTestCard, drawPerData, fNull, formula, term, type CardCtx, type CardState, type CardStep } from '../../engine/testCard';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, TableOverlay } from '../../engine/types';
import {
  ALPHA, BUILDS, HW_NAMES, RESAMPLES, SD_CELL, SHARES_STATION, analyse, domainOf, interactionShuffle, interactionTest, lessonData, STREAM_DATA, weightedEffect,
  type Analysis, type Data,
} from './model';
import { CARD_REGION, CARD_UPP, VIEWS, POSE_FULL, mixPose, surfaceActors, type Pose } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const f1 = (v: number): string => fmtFixed(v, 1);
const f2 = (v: number): string => fmtFixed(v, 2);
const f3 = (v: number): string => fmtFixed(v, 3);
const f4 = (v: number): string => fmtFixed(v, 4);
const rd = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;
const K = HW_NAMES.length;
const BN = BUILDS.length;

export const STEP_IDS = ['dane', 'profile', 'efekty-glowne', 'interakcja', 'swiat', 'raport', 'zalozenia', 'symulacja', 'odpowiedz'] as const;
type StepId = (typeof STEP_IDS)[number];
const stepNo = (id: StepId): number => STEP_IDS.indexOf(id) + 1;

const numsOf = (c: C): Analysis => analyse(c.data.cells);

/** Sumy kwadratów (2 miejsca), średnie kwadraty z tych sum (3 miejsca), F z tych średnich (2 miejsca) — składniki dają pokazany wynik. */
export function shown(a: Analysis) {
  const ss = { build: rd(a.ss.build, 2), hw: rd(a.ss.hw, 2), inter: rd(a.ss.inter, 2), within: rd(a.ss.within, 2) };
  const ms = { build: rd(ss.build / a.df.build, 2), hw: rd(ss.hw / a.df.hw, 2), inter: rd(ss.inter / a.df.inter, 2), within: rd(ss.within / a.df.within, 2) };
  const F = { build: rd(ms.build / ms.within, 2), hw: rd(ms.hw / ms.within, 2), inter: rd(ms.inter / ms.within, 2) };
  return { ss, ms, F, total: rd(ss.build + ss.hw + ss.inter + ss.within, 2) };
}

/** Suma efektów zapisana słowami z minusami i plusami: „−3,0 − 1,0 + 0,0”. */
const sumExpr = (xs: readonly number[]): string => xs.map((v, i) => (i === 0 ? f1(v) : `${rd(v, 1) < 0 ? '−' : '+'} ${f1(Math.abs(v))}`)).join(' ');
const sessionsText = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

// ───────────────────────────── obraz ─────────────────────────────

function poseOf(c: C): Pose {
  const a = numsOf(c);
  const sh = shown(a);
  const q = { ...POSE_FULL, bars: 1, sessions: 1, profiles: 0, steps: 0, surface: 0, resid: 0, range: 0, model: 0 };
  const id = c.stepId as StepId | null;
  switch (id) {
    case null:
      return { ...VIEWS.skos, ...q, bars: 0, sessions: 0, summary: `Arena: build × sprzęt` };
    case 'dane':
      return { ...VIEWS.skos, ...q, summary: `${sessionsText(a.n * BN * K)}, po ${fmtInt(a.n)} w komórce` };
    case 'profile':
      return { ...VIEWS.bok, ...q, bars: 0.35, sessions: 0.55, profiles: 1, summary: 'profil = linia przez średnie jednego buildu' };
    case 'efekty-glowne':
      return { ...VIEWS.skos, ...q, bars: 0.6, sessions: 0.6, profiles: 1, steps: 1, surface: 1, summary: `efekt buildu w klasach: ${a.effect.map(f1).join(' / ')} ms` };
    case 'interakcja':
    case 'swiat':
      return {
        ...VIEWS.bok, ...q, bars: 0.35, sessions: 0.55, profiles: 1, surface: 1, resid: 1, model: id === 'interakcja' && c.env.params.bez === true ? 1 : 0,
        summary: id === 'interakcja' ? `reszty (build ${BUILDS[0]}): ${a.resid[0].map((v) => fmtSigned(v, 2)).join(' / ')} ms` : `F interakcji = ${f2(sh.F.inter)}, p = ${fmtP(a.p.inter)}`,
      };
    case 'odpowiedz':
      return { ...VIEWS.skos, ...q, bars: 0.6, sessions: 0.6, profiles: 1, steps: 1, surface: 1, summary: a.p.inter < ALPHA ? 'efekt buildu zależy od sprzętu' : 'nie widać zależności efektu od sprzętu' };
    default:
      return { ...VIEWS.przod, ...q, bars: 0.15, sessions: 0.4, steps: 1, range: 1, summary: `efekt ± ${f1(a.margin)} ms; przerywana: bez efektu` };
  }
}

const sceneOf = (c: C, pose: Pose) => surfaceActors({ cells: c.data.cells, an: numsOf(c), pose, region: CARD_REGION, upp: CARD_UPP, domain: domainOf(c.data.cells) });

const poseAnimation = (duration: number, lead: string): CardStep<Data>['animate'] => ({
  duration,
  lead,
  frame: (prev, next, t) => sceneOf(next, mixPose(poseOf(prev), poseOf(next), ease(t))),
});

// ───────────────────────────── tabele w dolnym pasie ─────────────────────────────

const cell = (text: string, strong = false) => ({ text, strong });
const MEANS_FROM = stepNo('dane');
const MARGINS_FROM = stepNo('efekty-glowne');
const ANOVA_AT = stepNo('interakcja');

export function meansTable(d: Data, index: number): TableOverlay & { placement: 'bottom' } {
  const a = analyse(d.cells);
  const marg = index >= MARGINS_FROM;
  const rows: TableOverlay['rows'] = [
    ...BUILDS.map((b, i) => ({ header: `build ${b}`, cells: [...a.cell[i].map((v) => cell(f1(v))), cell(marg ? f3(a.rowMean[i]) : '')] })),
    { header: 'efekt buildu', cells: [...a.effect.map((v) => cell(f1(v), true)), cell(marg ? f2(a.main) : '', true)] },
  ];
  if (marg) rows.push({ header: 'średnia sprzętu', cells: [...a.colMean.map((v) => cell(f3(v))), cell(f3(a.grand))] });
  return { kind: 'table', id: 'tabela-srednich', placement: 'bottom', title: 'Średni czas klatki w komórkach (ms)', columns: [...HW_NAMES, 'średnia'], rows };
}

export function anovaTable(d: Data): TableOverlay & { placement: 'bottom' } {
  const a = analyse(d.cells);
  const s = shown(a);
  const n = a.n * BN * K;
  return {
    kind: 'table', id: 'tabela-anova', placement: 'bottom', title: 'Tabela analizy wariancji dwuczynnikowej',
    columns: ['suma kwadratów', 'stopnie swobody', 'średni kwadrat', 'F', 'p'],
    rows: [
      { header: 'build', cells: [cell(f2(s.ss.build)), cell(fmtInt(a.df.build)), cell(f2(s.ms.build)), cell(f2(s.F.build)), cell(fmtP(a.p.build))] },
      { header: 'sprzęt', cells: [cell(f2(s.ss.hw)), cell(fmtInt(a.df.hw)), cell(f2(s.ms.hw)), cell(f2(s.F.hw)), cell(fmtP(a.p.hw))] },
      { header: 'interakcja czynników', cells: [cell(f2(s.ss.inter), true), cell(fmtInt(a.df.inter), true), cell(f2(s.ms.inter), true), cell(f2(s.F.inter), true), cell(fmtP(a.p.inter), true)] },
      { header: 'wewnątrz (szum)', cells: [cell(f2(s.ss.within)), cell(fmtInt(a.df.within)), cell(f2(s.ms.within)), cell(''), cell('')] },
      { header: 'razem', cells: [cell(f2(s.total)), cell(fmtInt(n - 1)), cell(''), cell(''), cell('')] },
    ],
  };
}

// ───────────────────────────── wzory ─────────────────────────────

function effectFormulas(c: C): LiveFormula[] {
  const a = numsOf(c);
  return HW_NAMES.map((name, k) => formula(term(`efekt buildu, sprzęt ${name}`, a.effect[k], 1, 'efekt'), [term(`średnia buildu ${BUILDS[1]}, ${name}`, a.cell[1][k], 1), '−', term(`średnia buildu ${BUILDS[0]}, ${name}`, a.cell[0][k], 1)]));
}

function mainFormulas(c: C): LiveFormula[] {
  const a = numsOf(c);
  return [
    ...BUILDS.map((b, i) => formula(term(`średnia buildu ${b}`, a.rowMean[i], 3), [term(`suma średnich komórek buildu ${b}`, a.cell[i].reduce((x, y) => x + y, 0), 1), '/', term('liczba klas sprzętu', K, 0)])),
    formula(term('efekt główny buildu', a.main, 2, 'efekt'), [term(`średnia buildu ${BUILDS[1]}`, a.rowMean[1], 3), '−', term(`średnia buildu ${BUILDS[0]}`, a.rowMean[0], 3)]),
    ...HW_NAMES.map((name, k) => formula(term(`średnia sprzętu ${name}`, a.colMean[k], 3), [term(`suma średnich obu buildów, ${name}`, a.cell[0][k] + a.cell[1][k], 1), '/', term('liczba buildów', BN, 0)])),
  ];
}

function interactionFormulas(c: C): LiveFormula[] {
  const a = numsOf(c);
  const s = shown(a);
  const nn = term('liczba sesji w komórce', a.n, 0);
  return [
    formula(term('reszta interakcji: sprzęt słaby, build 1.4', a.resid[0][0], 2, 'reszta'), [
      term('średnia komórki', a.cell[0][0], 1), '−', term('średnia buildu 1.4', a.rowMean[0], 3), '−', term('średnia sprzętu słaby', a.colMean[0], 3), '+', term('średnia ogólna', a.grand, 3),
    ]),
    formula(term('suma kwadratów interakcji', s.ss.inter, 2, 'reszta'), [nn, '×', term('suma kwadratów reszt wszystkich komórek', a.sumResid2, 4)]),
    formula(term('suma kwadratów buildu', s.ss.build, 2), [nn, '×', term('liczba klas sprzętu', K, 0), '×', term('suma (średnia buildu − średnia ogólna)²', a.sumRowDev2, 4)]),
    formula(term('suma kwadratów sprzętu', s.ss.hw, 2), [nn, '×', term('liczba buildów', BN, 0), '×', term('suma (średnia sprzętu − średnia ogólna)²', a.sumColDev2, 4)]),
    formula(term('suma kwadratów wewnątrz', s.ss.within, 2, 'szum'), [term('liczba komórek', BN * K, 0), '×', term('stopnie swobody w komórce (liczba sesji − 1)', a.n - 1, 0), '×', term('wariancja sesji w komórce', SD_CELL ** 2, 2)]),
    formula(term('średni kwadrat interakcji', s.ms.inter, 2), [term('suma kwadratów interakcji', s.ss.inter, 2), '/', term('stopnie swobody interakcji', a.df.inter, 0)]),
    formula(term('średni kwadrat wewnątrz', s.ms.within, 2, 'szum'), [term('suma kwadratów wewnątrz', s.ss.within, 2), '/', term('stopnie swobody wewnątrz', a.df.within, 0)]),
    formula(term('F interakcji', s.F.inter, 2, 'F'), [term('średni kwadrat interakcji', s.ms.inter, 2), '/', term('średni kwadrat wewnątrz', s.ms.within, 2)]),
  ];
}

function rangeFormulas(c: C): LiveFormula[] {
  const a = numsOf(c);
  const se2 = (a.ms.within / a.n) * 2;
  const msw = term('średni kwadrat wewnątrz', rd(a.ms.within, 2), 2);
  return [
    formula(term('wariancja różnicy dwóch średnich', se2, 4), [msw, '/', term('liczba sesji w komórce', a.n, 0), '+', msw, '/', term('liczba sesji w komórce', a.n, 0)]),
    formula(term('błąd standardowy różnicy', a.se, 2), [term('pierwiastek z wariancji różnicy', a.se, 2)]),
    formula(term('margines przedziału', a.margin, 1, 'zakres'), [term('wartość krytyczna t (stopnie swobody wewnątrz)', a.tCrit, 3), '×', term('błąd standardowy różnicy', a.se, 2)]),
  ];
}

// ───────────────────────────── predykcja przed krokiem profili ─────────────────────────────

export const PREDICT_PARALLEL = '8.D5-p-rownolegle';
export const parallelVerdict = (id: string): 'trafione' | 'daleko' => (id === 'rownolegle' ? 'trafione' : 'daleko');

const predictParallel: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PARALLEL,
  title: 'Jak wyglądają linie, gdy efekt jest wszędzie taki sam',
  prompt: 'Przez średnie każdego buildu poprowadzimy jedną linię nad klasami sprzętu. Gdyby build skracał klatkę o tyle samo ms na każdym sprzęcie, jak wyglądałyby te dwie linie?',
  input: {
    type: 'choice',
    options: [
      { id: 'rownolegle', text: 'równoległe: stały odstęp nad każdą klasą' },
      { id: 'zbiezne', text: 'zbiegające się w jedną stronę' },
      { id: 'przecinajace', text: 'przecinające się: build działa, więc linie się krzyżują' },
    ],
  },
  hints: ['Odstęp między liniami nad daną klasą to różnica średnich dwóch buildów w tej klasie.', 'Ten sam efekt w każdej klasie oznacza ten sam odstęp w każdym miejscu.', 'Stały odstęp na całej długości to linie równoległe.'],
  explanation: 'Odstęp między liniami nad klasą jest efektem buildu w tej klasie. Taki sam efekt wszędzie to taki sam odstęp wszędzie, czyli linie równoległe.',
  reveal: (answer) => {
    const id = String(answer);
    const comment =
      id === 'rownolegle'
        ? 'Tak: równoległość to obraz „efekt ten sam wszędzie”.'
        : id === 'zbiezne'
          ? 'Linie zbiegałyby się, gdyby efekt malał w którąś stronę. Przy takim samym efekcie odstęp się nie zmienia.'
          : 'Linie przecinają się dopiero wtedy, gdy build pomaga w jednej klasie, a szkodzi w innej. „Działa” nie znaczy „krzyżuje”: ten sam efekt wszędzie to stały odstęp.';
    return { truthText: 'równoległe', verdict: parallelVerdict(id), comment };
  },
  samples: { correct: 'rownolegle', wrong: 'przecinajace' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const a = numsOf(c);
      const eff = HW_NAMES.map((name, k) => `${name} ${f1(a.cell[1][k])} − ${f1(a.cell[0][k])} = ${f1(a.effect[k])}`).join('; ');
      return `Sześć słupków to sześć komórek: ${fmtInt(BN)} buildy razy ${fmtInt(K)} klasy sprzętu, w każdej ${fmtInt(a.n)} małych klocków-sesji. Wysokość słupka to średni czas klatki komórki (oś pionowa zaczyna się od ${fmtInt(domainOf(c.data.cells)[0])} ms, nie od zera). Efekt buildu w klasie = średnia buildu ${BUILDS[1]} − średnia buildu ${BUILDS[0]}: ${eff} ms. [[czynnik]] (factor) to cecha, która dzieli dane na grupy; tu są dwa: build i klasa sprzętu. [[analiza wariancji dwuczynnikowa]] (two-way ANOVA) bada oba czynniki naraz.`;
    },
    why: 'Pytanie „czy efekt zależy od sprzętu” dotyczy obu cech jednocześnie. Zwykłe porównanie dwóch buildów (zob. 8.B3) uśrednia po klasach sprzętu i tej zależności nie pokaże.',
    formulas: effectFormulas,
    animate: poseAnimation(1.5, 'Wpuszczamy sesje na scenę.'),
    emphasize: () => ['slupki', 'sesje'],
  },
  {
    id: 'profile',
    stage: 'miara',
    title: 'Profile i równoległość',
    predict: predictParallel,
    what: (c) => {
      const a = numsOf(c);
      return `Kamera obraca się do widoku z boku, a słupki bledną. Przez wierzchołki słupków każdego buildu biegnie linia nad klasami sprzętu: to profil buildu (niebieski: build ${BUILDS[0]}, pomarańczowy: build ${BUILDS[1]}). Pionowy odstęp profili nad klasą to efekt buildu w tej klasie: ${HW_NAMES.map((name, k) => `${name} ${f1(Math.abs(a.effect[k]))} ms`).join(', ')}. Odstęp nie jest wszędzie taki sam, więc profile nie są równoległe.`;
    },
    why: `Równoległość to obraz „efekt ten sam wszędzie”, a odchylenie od niej to obraz „efekt zależy od sprzętu”. Czy odchylenie jest większe niż szum sesji, rozstrzygniemy w kroku ${fmtInt(stepNo('interakcja'))}.`,
    animate: poseAnimation(2.5, 'Kamera obraca się do widoku z boku, a słupki bledną.'),
    emphasize: () => ['profil'],
  },
  {
    id: 'efekty-glowne',
    stage: 'miara',
    title: 'Efekty główne',
    what: (c) => {
      const a = numsOf(c);
      const total = a.effect.reduce((x, y) => x + y, 0);
      return `Uśredniamy po drugim czynniku. [[efekt główny]] (main effect) buildu to średnia z efektów w ${fmtInt(K)} klasach: ${sumExpr(a.effect)} = ${f1(total)}; ${f1(total)} / ${fmtInt(K)} = ${f2(a.main)} ms. Ten sam wynik daje różnica średnich buildów: ${f3(a.rowMean[1])} − ${f3(a.rowMean[0])} = ${f2(a.main)} ms. Efekt główny sprzętu odczytujemy ze średnich klas po obu buildach: ${HW_NAMES.map((name, k) => `${name} ${f3(a.colMean[k])}`).join(', ')} ms. Kamera wraca na skos, a między profilami pojawiają się schodki: długość schodka to efekt buildu w klasie.`;
    },
    why: 'Efekt główny to jedna liczba o buildzie. Sprawdzamy, czy jedna liczba wystarcza, czyli czy trzy efekty w klasach różnią się o coś więcej niż szum sesji.',
    formulas: mainFormulas,
    animate: poseAnimation(2.5, 'Kamera wraca na skos, a między profilami pojawiają się schodki.'),
    emphasize: () => ['efekt'],
  },
  {
    id: 'interakcja',
    stage: 'miara',
    title: 'Interakcja czynników',
    controls: ['bez'],
    what: (c) => {
      const a = numsOf(c);
      const s = shown(a);
      const ex = `${f1(a.cell[0][0])} − ${f3(a.rowMean[0])} − ${f3(a.colMean[0])} + ${f3(a.grand)} = ${f2(a.resid[0][0])}`;
      const rowDev = a.rowMean[0] - a.grand;
      const colDev = a.colMean[0] - a.grand;
      const pred = a.grand + rowDev + colDev;
      const plusMinus = (v: number): string => `${rd(v, 3) < 0 ? '−' : '+'} ${f3(Math.abs(v))}`;
      return `Model „bez interakcji” przewiduje komórkę jako średnia buildu + średnia sprzętu − średnia ogólna (czyli średnia ogólna + odchylenie średniej buildu od średniej ogólnej + odchylenie średniej sprzętu od średniej ogólnej; dla buildu ${BUILDS[0]} i sprzętu ${HW_NAMES[0].replace(/y$/, 'ego').replace(/i$/, 'iego')}: ${f3(a.grand)} ${plusMinus(rowDev)} ${plusMinus(colDev)} = ${f2(pred)}, więc reszta = ${f1(a.cell[0][0])} − ${f2(pred)} = ${f2(a.cell[0][0] - pred)}). To, co zostaje po odjęciu przewidywania, to reszta interakcji.

Sprzęt ${HW_NAMES[0]}, build ${BUILDS[0]}: komórka − średnia buildu − średnia sprzętu + średnia ogólna = ${ex}. Reszty buildu ${BUILDS[0]}: ${a.resid[0].map((v) => fmtSigned(v, 2)).join(' / ')} ms; dla buildu ${BUILDS[1]} te same liczby z przeciwnymi znakami.

Sumy kwadratów: build ${f2(s.ss.build)}, sprzęt ${f2(s.ss.hw)}, interakcja ${fmtInt(a.n)} × ${f4(a.sumResid2)} = ${f2(s.ss.inter)}, wewnątrz ${f2(s.ss.within)}. Średni kwadrat interakcji = ${f2(s.ss.inter)} / ${fmtInt(a.df.inter)} = ${f2(s.ms.inter)}, wewnątrz = ${f2(s.ss.within)} / ${fmtInt(a.df.within)} = ${f2(s.ms.within)}.

F interakcji = ${f2(s.ms.inter)} / ${f2(s.ms.within)} = ${f2(s.F.inter)}, p = ${fmtP(a.p.inter)} przy ${fmtInt(a.df.inter)} i ${fmtInt(a.df.within)} stopniach swobody.

[[interakcja czynników]] (interaction effect) to sytuacja, w której efekt jednego czynnika zależy od poziomu drugiego; na wykresie średnich profile nie są równoległe. Przełącznik „model bez interakcji” przesuwa profile do równoległej kopii.`;
    },
    why: 'Test pyta, czy nierównoległość profili jest większa niż szum sesji. Reszty interakcji to dokładnie to, czego nie wyjaśnia suma dwóch efektów głównych.',
    formulas: interactionFormulas,
    animate: poseAnimation(2.5, 'Kamera znów patrzy z boku, a przy wierzchołkach słupków pojawiają się odcinki reszt.'),
    emphasize: () => ['reszta', 'profil'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Miara testowa i świat bez interakcji',
    what: (c) => {
      const a = numsOf(c);
      const s = shown(a);
      return `Wyobrażamy sobie świat bez interakcji: profile są naprawdę równoległe, a nierównoległość w próbie to sam szum sesji ([[hipoteza zerowa]]). W takim świecie F interakcji skakałoby według [[rozkład F|rozkładu F]] o ${fmtInt(a.df.inter)} i ${fmtInt(a.df.within)} stopniach swobody. Nasz wynik ${f2(s.F.inter)} leży w prawym ogonie: pole na prawo od niego to [[wartość p]] = ${fmtP(a.p.inter)}.`;
    },
    why: (c) => `Wartość p mówi, jak często świat bez interakcji dawałby nierównoległość co najmniej tak dużą jak nasza. ${numsOf(c).p.inter < ALPHA ? `Nasza wartość p jest poniżej granicy ${fmtPct(ALPHA)}, ale to nie jest szansa, że interakcja istnieje.` : `Nasza wartość p nie schodzi poniżej granicy ${fmtPct(ALPHA)}, co nie dowodzi, że interakcji nie ma.`}`,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'raport',
    stage: 'efekt',
    title: 'Co raportować',
    what: (c) => {
      const a = numsOf(c);
      const iv = HW_NAMES.map((name, k) => `${name}: ${f1(a.effect[k])} − ${f1(a.margin)} = ${f1(a.effect[k] - a.margin)} oraz ${f1(a.effect[k])} + ${f1(a.margin)} = ${f1(a.effect[k] + a.margin)}`).join('; ');
      const clear = HW_NAMES.filter((_, k) => a.ci[k].hi < 0 || a.ci[k].lo > 0);
      const gen = (name: string): string => name.replace(/y$/, 'ego').replace(/i$/, 'iego');
      const verdict = clear.length === 0
        ? 'Przedziały wszystkich klas obejmują zero.'
        : clear.length === HW_NAMES.length
          ? 'Żaden przedział nie obejmuje zera.'
          : `Przedział nie obejmuje zera tylko dla sprzętu ${fmtList(clear.map(gen))}; w pozostałych klasach obejmuje zero.`;
      return `Przy interakcji efekt główny miesza różne efekty, więc podajemy efekt w każdej klasie osobno, z przedziałem: efekt ± margines, gdzie margines = wartość krytyczna t × błąd standardowy różnicy = ${f3(a.tCrit)} × ${f2(a.se)} = ${f1(a.margin)} ms. Końce przedziałów (ms): ${iv}. ${verdict} Kamera patrzy z przodu: przerywana linia to „bez efektu” (średnia buildu ${BUILDS[0]}), kropka to średnia buildu ${BUILDS[1]}, a słupek to przedział.`;
    },
    why: (c) => `Zdanie dla zespołu brzmi inaczej niż „o ${f1(Math.abs(numsOf(c).main))} ms dla wszystkich”: każda klasa dostaje własny efekt i własną niepewność. Przedział z małą liczbą sesji jest szeroki, więc „niepewne” znaczy tu „zbyt mało danych”, a nie „efektu nie ma”.`,
    formulas: rangeFormulas,
    animate: poseAnimation(2.5, 'Kamera patrzy z przodu, a schodek każdej klasy dostaje przedział.'),
    emphasize: () => ['zakres', 'efekt'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Trzecie założenie łamie się najłatwiej: w zadaniu ze znajdowaniem błędu w notatce jest dokładnie taka sytuacja, a w pułapce o wagach klas widać, co skład klas robi z efektem głównym.',
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const a = numsOf(c);
      return `Sceptyk: „profile są równoległe, a nierównoległość to szum sesji”. Budujemy model bez interakcji, bierzemy ${fmtInt(a.n * BN * K)} odchyleń sesji od tego modelu, tasujemy je między sesjami i za każdym razem liczymy F interakcji od nowa — ${fmtInt(sim.values.length)} razy. F co najmniej ${f2(sim.observed)} wyszło w tym losowaniu ${fmtInt(sim.extreme)} razy, więc p ≈ ${fmtP(sim.pValue)} (wzór, bez losowania: ${fmtP(a.p.inter)}).`;
    },
    why: 'Tasujemy odchylenia od modelu, a nie same etykiety: zwykłe tasowanie etykiet zniszczyłoby też efekty główne, które w świecie bez interakcji są prawdziwe. Gdy symulacja daje podobne p, wzór był dobrym skrótem.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const a = numsOf(c);
      const s = shown(a);
      const sh = SHARES_STATION;
      const w = HW_NAMES.map((_, k) => `${fmtFixed(sh[k], 2)} × (${f1(a.effect[k])})`).join(' + ');
      const head = a.p.inter < ALPHA ? 'Efekt buildu zależy od sprzętu' : 'Nie widać zależności efektu buildu od sprzętu';
      const rest = a.p.inter < ALPHA ? ` Słaby sprzęt zyskuje ok. ${f1(Math.abs(a.effect[0]))} ms, średni ok. ${f1(Math.abs(a.effect[1]))} ms (przedział ${f1(a.ci[1].lo)} … ${f1(a.ci[1].hi)} ms, więc niepewne), a na mocnym nie widać efektu (${f1(a.effect[2])} ms, przedział ${f1(a.ci[2].lo)} … ${f1(a.ci[2].hi)} ms).` : '';
      return `${head}: F interakcji = ${f2(s.F.inter)} przy ${fmtInt(a.df.inter)} i ${fmtInt(a.df.within)} stopniach swobody, p = ${fmtP(a.p.inter)}.${rest} Zdanie „build ${BUILDS[1]} przyspiesza Arenę o ${f1(Math.abs(a.main))} ms” jest średnią z ${fmtInt(K)} klas o równych wagach i nie opisuje żadnego gracza. Udziały klas w Stacji nie są równe (słaby sprzęt to ${fmtPct(sh[0])}), więc średnia dla gracza Stacji wynosi ${w} = ${f2(weightedEffect(a.effect, sh))} ms (zob. 1.13).`;
    },
    why: 'Raport dla zespołu podaje efekt w każdej klasie z przedziałem i mówi, dla jakiego składu graczy liczy się średnia. Sama liczba „efekt główny” takiej informacji nie niesie.',
    formulas: (c) => [formula(term('F interakcji', shown(numsOf(c)).F.inter, 2, 'F'), [term('średni kwadrat interakcji', shown(numsOf(c)).ms.inter, 2), '/', term('średni kwadrat wewnątrz', shown(numsOf(c)).ms.within, 2)])],
    animate: poseAnimation(2.5, 'Kamera wraca na skos: schodki całej powierzchni naraz.'),
    emphasize: () => ['efekt', 'profil'],
  },
];

const card = buildTestCard<Data>({
  id: '8.D5',
  title: 'Build 1.5 przyspieszył Arenę — ale komu?',
  cardName: 'dwuczynnikowa',
  level: 'pogłębienie',
  requires: ['8.D1'],
  defaultSeed: 1,
  question: (c) => {
    const a = numsOf(c);
    const row = (b: number): string => HW_NAMES.map((name, k) => `${name} ${f1(a.cell[b][k])}`).join(', ');
    return `Arena, build ${BUILDS[0]} i build ${BUILDS[1]}, po ${sessionsText(a.n)} w każdej klasie sprzętu. Średnie czasy klatki (ms): **build ${BUILDS[0]}** — ${row(0)}; **build ${BUILDS[1]}** — ${row(1)}. Średnio po klasach build skrócił klatkę o ${f2(Math.abs(a.main))} ms. Zespół chce napisać „build ${BUILDS[1]} przyspiesza Arenę o ${f1(Math.abs(a.main))} ms”. Czy to zdanie jest prawdziwe dla każdego gracza — czyli czy efekt buildu zależy od sprzętu?`;
  },
  data: (env) => lessonData(env.rng(STREAM_DATA)),
  test: interactionTest,
  card: {
    pytanie: 'zależy od sprzętu?',
    dane: (c) => `${fmtInt(BN * K)} × ${fmtInt(numsOf(c).n)} sesji`,
    miara: (c) => `F = ${f2(shown(numsOf(c)).F.inter)}`,
    efekt: (c) => numsOf(c).effect.map(f1).join(' / '),
  },
  nullDist: fNull(),
  simulation: {
    kind: 'permutation',
    name: 'tasowanie odchyleń od modelu bez interakcji',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => interactionShuffle(d.cells)),
    axis: 'null',
    tails: 'greater',
    lead: 'Tasujemy odchylenia sesji od modelu bez interakcji i liczymy F od nowa — histogram rośnie na tle krzywej rozkładu F.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja, nie klatka — klatki jednej sesji nie są niezależne (zob. 12.1);' },
    { short: 'podobne rozrzuty', text: `rozrzut sesji jest podobny we wszystkich komórkach (tu odchylenie ${f1(SD_CELL)} ms w każdej);` },
    { short: 'zbliżone liczebności', text: '**komórki mają zbliżone liczebności** — przy bardzo nierównych skład klas miesza się z efektami (zob. 1.14), a rachunek na takich danych to temat regresji (zob. 9.6).' },
  ],
  params: [{ id: 'bez', label: 'model bez interakcji', help: 'Przesuwa profile do równoległej kopii; odcinki pokazują, o ile średnie komórek mijają się z modelem.', kind: 'toggle', default: false }],
  steps,
  scene: (c) => sceneOf(c, poseOf(c)),
  caption: (c) =>
    c.stepId === 'raport' || c.stepId === 'zalozenia' || c.stepId === 'symulacja'
      ? 'Widok z przodu: schodek każdej klasy z przedziałem; dolna część: świat bez interakcji.'
      : c.reached('swiat')
        ? 'Górna część: profile i odcinki reszt; dolna: świat bez interakcji.'
        : c.reached('interakcja')
          ? 'Odcinki to reszty interakcji: o ile średnia komórki mija się z modelem bez interakcji.'
          : c.reached('efekty-glowne')
            ? 'Schodki między profilami: efekt buildu w każdej klasie.'
            : c.reached('profile')
              ? 'Widok z boku: profil to linia przez średnie jednego buildu.'
              : 'Niebieskie: build 1.4, pomarańczowe: build 1.5. Klocek to sesja.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

type S = CardState<Data>;
const withTables = (v: SceneSpec, s: S): SceneSpec => {
  const overlays = [...(v.overlays ?? [])];
  if (s.index >= MEANS_FROM && s.index < ANOVA_AT) overlays.push(meansTable(s.data, s.index));
  if (s.index === ANOVA_AT) overlays.push(anovaTable(s.data));
  return overlays.length === (v.overlays ?? []).length ? v : { ...v, overlays };
};

const lesson: Lesson<S> = {
  ...card,
  view: (s, env) => withTables(card.view(s, env), s),
  steps: card.steps.map((st) => {
    const a = st.animate;
    if (!a) return st;
    return { ...st, animate: { ...a, frame: (prev: S, next: S, t: number, env: Env) => withTables(a.frame(prev, next, t, env), t >= 1 ? next : prev) } };
  }),
};

export default lesson;
