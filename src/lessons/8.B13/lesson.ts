/**
 * LEKCJA 8.B13 „Test ilorazu temp Poissona” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B13.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 * Dane kroków są stałe: 24 błędy w 80 godzinach gry (build 1.6) i 15 błędów w 20 godzinach (build 1.7) — przy każdym ziarnie.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie, plural } from '../../engine/format';
import { buildTestCard, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask, SceneSpec } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import { proportionCI } from '../../stats/estimate';
import type { TestResult } from '../../stats/htest';
import {
  ALPHA, BUILD_AFTER, BUILD_BEFORE, EXPECTED_AFTER, HOURS_ALL, HOURS_AFTER, HOURS_BEFORE, HOURS_EACH_AFTER, HOURS_EACH_BEFORE, K_AFTER, K_BEFORE,
  LEVEL, NORM, PLAYERS_AFTER, PLAYERS_BEFORE, RESAMPLES, ROUNDS, SHARE, STREAM_SPRINKLE, TOTAL, WEEK_HOURS, CV_VALUES,
  atLeast, barSum, countsOf, dispersion, errorsAfter, errorsBefore, falseAlarm, lessonData, mirrorCenter, mirrorEdge, pmfAt, ratioTest, type Data,
} from './model';
import { NULL_DIST, P4, afterCount, dataFrame, errs, keyImage, sprinkleFrame, type Extra } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data, Extra>;

export const PREDICT_EXPECTED = '8.B13-p-oczekiwane';
export const SIM_DOMAIN: [number, number] = [-0.25, 23.75];

const hrs = (n: number): string => fmtCount(n, 'godzina', 'godziny', 'godzin');
const hrsAcc = (n: number): string => fmtCount(n, 'godzinę', 'godziny', 'godzin');
const gracze = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
const lvl = fmtInt(LEVEL * 100);
/** Granica, od której wskaźnik rozproszenia uznajemy za wyraźnie ponad 1 (do zdania w odpowiedzi). */
const DISPERSED = 1.5;
const CV_MAX = CV_VALUES[CV_VALUES.length - 1];

/** Liczby kroków (z danych i wyniku testu). */
export function nums(c: { data: Data; result: TestResult }) {
  const k1 = errorsBefore(c.data);
  const k2 = errorsAfter(c.data);
  const total = k1 + k2;
  const pm = (x: number): number => pmfAt(x, total, SHARE);
  const mirror = mirrorEdge(k2, total, SHARE);
  const one = atLeast(k2, total, SHARE);
  const rate1 = k1 / HOURS_BEFORE;
  const rate2 = k2 / HOURS_AFTER;
  const ratio = rate2 / rate1;
  const ci = c.result.ci!;
  const share = proportionCI(k2, total, LEVEL, 'clopper-pearson');
  const se = Math.sqrt(1 / k1 + 1 / k2);
  const z = Math.log(ratio) / se;
  const before = countsOf(c.data.before);
  const after = countsOf(c.data.after);
  return {
    k1, k2, total, pm, mirror, one, rate1, rate2, ratio, ci, share, se, z,
    low: barSum(0, mirror, total, SHARE),
    next: pm(k2 + 1),
    two: c.result.pValue,
    diff: rate2 - rate1,
    bell: Math.min(1, 2 * normalSf(Math.abs(z))),
    disp: dispersion(before, HOURS_EACH_BEFORE, after, HOURS_EACH_AFTER),
    topBefore: Math.max(...before),
    topAfter: Math.max(...after),
  };
}

// ───────────────────────────── wzory ─────────────────────────────

function dataFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  return [
    formula(term('tempo przed (błędy na godzinę)', v.rate1, 2, 'przed'), [term('błędy przed', v.k1, 0, 'blad'), '/', term('czas obserwacji przed (godziny gry)', HOURS_BEFORE, 0, 'przed')]),
    formula(term('tempo po (błędy na godzinę)', v.rate2, 2, 'po'), [term('błędy po', v.k2, 0, 'blad'), '/', term('czas obserwacji po (godziny gry)', HOURS_AFTER, 0, 'po')]),
    formula(term('iloraz temp', v.ratio, 2, 'wynik'), [term('tempo po', v.rate2, 2, 'po'), '/', term('tempo przed', v.rate1, 2, 'przed')]),
  ];
}

function shareFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  return [
    formula(term('udział czasu po', SHARE, 1, 'po'), [term('czas po (godziny gry)', HOURS_AFTER, 0, 'po'), '/', term('(czas przed + czas po) (godziny gry)', HOURS_ALL, 0)]),
    formula(term('oczekiwane błędy po', EXPECTED_AFTER, 1, 'oczekiwane'), [term('wszystkie błędy', v.total, 0, 'blad'), '×', term('udział czasu po', SHARE, 1, 'po')]),
  ];
}

function barFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  return [
    formula(term('szansa 0 błędów po', v.pm(0), 4), [term('szansa jednego błędu na okres przed (1 − udział czasu po)', 1 - SHARE, 1, 'przed'), 'do potęgi', term('wszystkie błędy', v.total, 0)], 'Słupek zerowy: żaden błąd nie trafia do okresu „po”.'),
    formula(
      term(`szansa ${fmtInt(v.k2)} błędów po`, v.pm(v.k2), 4, 'wynik'),
      [
        term(`szansa ${fmtInt(v.k2 - 1)} błędów po`, v.pm(v.k2 - 1), 4),
        '×',
        term('błędy do rozdania (wszystkie − numer słupka + 1)', v.total - v.k2 + 1, 0),
        '/',
        term('numer słupka', v.k2, 0),
        '×',
        term('udział czasu po', SHARE, 1, 'po'),
        '/',
        term('(1 − udział czasu po)', 1 - SHARE, 1, 'przed'),
      ],
      'Każdy następny słupek powstaje z poprzedniego tym samym przeliczeniem.',
    ),
  ];
}

function oneTailFormula(c: C): LiveFormula {
  const v = nums(c);
  return formula(term('wartość p jednostronna', v.one, 4, 'p'), [term(`suma słupków od ${fmtInt(v.k2)} w prawo`, v.one, 4, 'ogon')], 'Słupki od wyniku w prawo, także te za osią.');
}

function twoTailFormula(c: C): LiveFormula {
  const v = nums(c);
  return formula(
    term('wartość p dwustronna', v.low + v.one, 4, 'p'),
    [term(`słupki 0–${fmtInt(v.mirror)}`, v.low, 4, 'ogon'), '+', term(`słupki ${fmtInt(v.k2)} i dalej`, v.one, 4, 'ogon')],
    'Reguła „słupki nie wyższe niż słupek wyniku”.',
  );
}

function effectFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  const end = (label: string, p: number, value: number): LiveFormula =>
    formula(term(label, value, 2, 'przedzial'), [term('koniec przedziału dla udziału błędów po', p, 4, 'przedzial'), '/', term('(1 − koniec przedziału)', 1 - p, 4), '×', term('czas przed (godziny gry)', HOURS_BEFORE, 0), '/', term('czas po (godziny gry)', HOURS_AFTER, 0)]);
  return [
    formula(term('udział błędów po', v.k2 / v.total, 4), [term('błędy po', v.k2, 0), '/', term('wszystkie błędy', v.total, 0)]),
    end('dolny koniec ilorazu temp', v.share.lower, v.ci.lower),
    end('górny koniec ilorazu temp', v.share.upper, v.ci.upper),
    formula(term('różnica temp (błędy na godzinę)', v.diff, 2), [term('tempo po', v.rate2, 2, 'po'), '−', term('tempo przed', v.rate1, 2, 'przed')]),
    formula(term('dodatkowe błędy w tygodniu', v.diff * WEEK_HOURS, 0), [term('różnica temp', v.diff, 2), '×', term('godziny gry w tygodniu', WEEK_HOURS, 0)]),
  ];
}

function simFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  const out: LiveFormula[] = [];
  if (c.sim) out.push(formula(term('wartość p z symulacji', c.sim.pValue, 4, 'symulacja'), [term('skrajne rozsypania plus jeden', c.sim.extreme + 1, 0), '/', term('wszystkie rozsypania plus jeden', c.sim.values.length + 1, 0)]));
  out.push(
    formula(term('rozrzut logarytmu ilorazu', v.se, 3), ['√', term('(1 / błędy przed + 1 / błędy po)', 1 / v.k1 + 1 / v.k2, 4)], 'Pierwiastek z sumy odwrotności liczb błędów.'),
    formula(term('miara z dzwonu', v.z, 2), [term('logarytm naturalny ilorazu temp', Math.log(v.ratio), 3), '/', term('rozrzut logarytmu ilorazu', v.se, 3)]),
  );
  return out;
}

// ───────────────────────────── predykcja przed krokiem „Świat bez efektu” ─────────────────────────────

/** Werdykt: pomyłka „po połowie” (i inne dalekie wartości) zawsze „daleko”. */
export function expectedVerdict(guess: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - EXPECTED_AFTER);
  if (d <= 0.5) return 'trafione';
  return d <= 1.2 ? 'blisko' : 'daleko';
}

const TRUTH_TEXT = `${fmtNum(EXPECTED_AFTER, 1)} ${plural(EXPECTED_AFTER, 'błąd', 'błędy', 'błędów', 'błędu')}`;

const predictExpected: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_EXPECTED,
  title: 'ile błędów wypadnie na okres po',
  prompt: `Załóżmy, że tempo błędów w obu buildach jest jedno i to samo. Razem zarejestrowano ${errs(TOTAL)} w ${hrsAcc(HOURS_ALL)} gry. **Ile z nich spodziewalibyśmy się w okresie „po”?** Wpisz liczbę, może być ułamkowa.`,
  input: { type: 'number', min: 0, max: TOTAL, step: 0.1, format: (v) => fmtNum(v, 1) },
  hints: [
    'Gdy tempo jest jedno, błędy padają w czasie gry. Im dłuższy okres, tym więcej błędów mu się należy.',
    `Okres „po” to ${fmtInt(HOURS_AFTER)} godzin z łącznych ${fmtInt(HOURS_ALL)}. Jaki to ułamek całego czasu gry?`,
    `udział czasu po = ${fmtInt(HOURS_AFTER)} / ${fmtInt(HOURS_ALL)} = ${fmtNum(SHARE, 1)}; oczekiwane = ${fmtInt(TOTAL)} × ${fmtNum(SHARE, 1)} = ${fmtNum(EXPECTED_AFTER, 1)}`,
  ],
  explanation: `Każdy błąd pada w losowej godzinie gry, więc do okresu „po” trafia z szansą równą jego udziałowi w czasie: ${fmtNum(SHARE, 1)}. Przy ${errs(TOTAL)} daje to ${TRUTH_TEXT}.`,
  reveal: (answer) => {
    const g = typeof answer === 'number' ? answer : NaN;
    const verdict = expectedVerdict(g);
    let comment: string;
    if (verdict === 'trafione') comment = `Dobrze: ${fmtNum(EXPECTED_AFTER, 1)} z ${fmtInt(TOTAL)}, bo krótszy okres to ${fmtPct(SHARE)} całego czasu gry.`;
    else if (g >= TOTAL / 2 - 1) comment = `To połowa błędów, a połowa należałaby się przy równych czasach. Okres „po” to tylko ${fmtPct(SHARE)} czasu gry, więc dostaje ${fmtPct(SHARE)} błędów.`;
    else if (Math.abs(g - (TOTAL * HOURS_AFTER) / HOURS_BEFORE) <= 0.6) comment = `To ${fmtInt(TOTAL)} razy stosunek czasów ${fmtInt(HOURS_AFTER)} do ${fmtInt(HOURS_BEFORE)}. Udział liczymy w całym czasie, czyli przez sumę ${fmtInt(HOURS_ALL)} godzin, nie przez czas przed.`;
    else comment = `Wyszło ${TRUTH_TEXT}: każdy błąd trafia do okresu „po” z szansą równą udziałowi tego okresu w czasie, czyli ${fmtNum(SHARE, 1)}.`;
    return { truthText: TRUTH_TEXT, verdict, comment };
  },
  samples: { correct: Math.round(EXPECTED_AFTER * 10) / 10, wrong: TOTAL / 2 },
};

// ───────────────────────────── kroki ─────────────────────────────

const sprinkleSpan = (c: C): [number, number] => {
  const counts = (c.extra?.rounds ?? []).map(afterCount);
  return counts.length === 0 ? [0, 0] : [Math.min(...counts), Math.max(...counts)];
};

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const v = nums(c);
      return `Raport tygodniowy zestawia dwa buildy Galerii. Build ${BUILD_BEFORE} (przed): ${gracze(PLAYERS_BEFORE)} po ${hrsAcc(HOURS_EACH_BEFORE)}, razem ${hrs(HOURS_BEFORE)} gry i ${errs(v.k1)}. Build ${BUILD_AFTER} (po): ${gracze(PLAYERS_AFTER)} po ${hrsAcc(HOURS_EACH_AFTER)}, razem ${hrs(HOURS_AFTER)} gry i ${errs(v.k2)}. Na scenie obie taśmy mają tę samą skalę czasu (kreska oddziela graczy), a kropka to błąd w chwili, gdy wystąpił (kropki mają inny kolor niż taśmy, żeby nie mylić błędu z okresem). [[tempo|Tempo]] (rate) = błędy / [[czas obserwacji]] (exposure): przed ${fmtInt(v.k1)} / ${fmtInt(HOURS_BEFORE)} = ${fmtFixed(v.rate1, 2)} na godzinę gry, po ${fmtInt(v.k2)} / ${fmtInt(HOURS_AFTER)} = ${fmtFixed(v.rate2, 2)}. [[iloraz temp|Iloraz temp]] (rate ratio) = tempo po / tempo przed = ${fmtFixed(v.rate2, 2)} / ${fmtFixed(v.rate1, 2)} = ${fmtFixed(v.ratio, 2)}. Czy ta różnica to coś więcej niż los, rozstrzyga [[test ilorazu temp poissona|test ilorazu temp Poissona]] (Poisson rate ratio test).`;
    },
    why: (c) => `Liczby ${fmtInt(nums(c).k1)} i ${fmtInt(nums(c).k2)} nie są porównywalne: okres „po” miał ${krotnie(HOURS_BEFORE / HOURS_AFTER)} mniej czasu na błędy (${hrs(HOURS_AFTER)} wobec ${hrs(HOURS_BEFORE)}). Dopiero tempo na godzinę gry stawia oba buildy na jednej skali. Pytanie brzmi więc: czy iloraz ${fmtFixed(nums(c).ratio, 2)} to zmiana, czy zwykły rozrzut losu?`,
    formulas: dataFormulas,
    animate: {
      duration: 3,
      lead: 'Rozwijamy obie taśmy w tej samej skali czasu i zaznaczamy błędy w chwilach, w których wystąpiły.',
      frame: (prev, _next, t) => dataFrame(prev, t),
    },
    emphasize: () => ['przed', 'po', 'blad'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    predict: predictExpected,
    what: (c) => {
      const v = nums(c);
      const [lo, hi] = sprinkleSpan(c);
      const rounds = c.extra?.rounds.length ?? 0;
      return `Wyobrażamy sobie świat bez efektu: tempo jest jedno, więc każdy z ${fmtInt(v.total)} błędów mógł paść w dowolnej godzinie z ${fmtInt(HOURS_ALL)} godzin gry z tą samą szansą. Do okresu „po” trafia z szansą równą udziałowi tego okresu w czasie: udział czasu po = ${fmtInt(HOURS_AFTER)} / ${fmtInt(HOURS_ALL)} = ${fmtNum(SHARE, 1)} (${fmtInt(HOURS_ALL)} = ${fmtInt(HOURS_BEFORE)} + ${fmtInt(HOURS_AFTER)}). Oczekiwane błędy po = ${fmtInt(v.total)} × ${fmtNum(SHARE, 1)} = ${fmtNum(EXPECTED_AFTER, 1)}. Animacja rozsypała błędy po obu taśmach ${fmtCount(rounds, 'raz', 'razy', 'razy')}; w tym losowaniu na krótszej taśmie lądowało od ${fmtInt(lo)} do ${fmtInt(hi)} błędów. Gdy suma błędów jest ustalona, liczba błędów „po” zachowuje się jak liczba trafień w ${fmtInt(v.total)} niezależnych powtórzeniach o szansie ${fmtNum(SHARE, 1)}: to [[rozkład dwumianowy]] (binomial distribution, lekcja 3.2; zob. też 8.A5). Rachunek, który najpierw ustala łączną liczbę błędów, nazywa się warunkowym.`;
    },
    why: () => `Warunkujemy na łącznej liczbie błędów: zostaje pytanie, jak podzieliły się między okresy, a na nie odpowiada rozkład dwumianowy z 8.A5. Różny czas obserwacji siedzi w szansie ${fmtNum(SHARE, 1)}, więc nie trzeba go już osobno poprawiać.`,
    formulas: shareFormulas,
    apply: (c) => {
      const rng = c.env.rng(STREAM_SPRINKLE);
      const n = errorsBefore(c.data) + errorsAfter(c.data);
      return { rounds: Array.from({ length: ROUNDS }, () => Array.from({ length: n }, () => rng.float() * HOURS_ALL)) };
    },
    animate: {
      duration: 6,
      lead: `Rozsypujemy wszystkie błędy losowo po obu taśmach, ${fmtCount(ROUNDS, 'raz', 'razy', 'razy')}: każde rozsypanie dokłada klocek nad swoją liczbą błędów „po”.`,
      frame: (prev, next, t) => sprinkleFrame(prev, next, t),
    },
    emphasize: () => ['po', 'oczekiwane'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa i jeden słupek',
    what: (c) => {
      const v = nums(c);
      return `Miarą testu jest liczba błędów w okresie „po”: ${fmtInt(v.k2)}. Jej rozkład w świecie bez efektu to dwumianowy z sumą ${fmtInt(v.total)} i szansą ${fmtNum(SHARE, 1)}; słupki da się policzyć po kolei (zob. 8.A5). Słupek 0: żaden z ${fmtInt(v.total)} błędów nie trafia do okresu „po”, więc jego szansa to ${fmtNum(1 - SHARE, 1)} do potęgi ${fmtInt(v.total)} = ${P4(v.pm(0))}. Każdy następny słupek to poprzedni razy (liczba błędów − numer słupka + 1) / numer słupka razy ${fmtNum(SHARE, 1)} / (1 − ${fmtNum(SHARE, 1)}). Dla słupka ${fmtInt(v.k2)} bierzemy słupek ${fmtInt(v.k2 - 1)}: ${P4(v.pm(v.k2 - 1))} × ${fmtInt(v.total - v.k2 + 1)} / ${fmtInt(v.k2)} × ${fmtNum(SHARE, 1)} / ${fmtNum(1 - SHARE, 1)} = ${P4(v.pm(v.k2))}.`;
    },
    why: (c) => `Każdy słupek to ten sam wzór z inną liczbą błędów „po”. Wysokość słupka wyniku (${P4(nums(c).pm(nums(c).k2))}) przyda się w następnym kroku: dwustronnie liczą się wszystkie wyniki, których słupek nie jest wyższy.`,
    formulas: barFormulas,
    emphasize: () => ['wynik', 'oczekiwane'],
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p: jedna i dwie strony',
    what: (c) => {
      const v = nums(c);
      return `Najpierw jednostronnie: jeśli pytanie „czy tempo wzrosło” zapisano przed testem, wolno liczyć [[test jednostronny]] (zob. 7.4); liczą się wtedy wyniki od ${fmtInt(v.k2)} w górę. [[wartość p|Wartość p]] = szansa ${fmtInt(v.k2)} lub więcej = suma słupków od ${fmtInt(v.k2)} w prawo = ${P4(v.one)}: słupek ${fmtInt(v.k2)} ma ${P4(v.pm(v.k2))}, słupek ${fmtInt(v.k2 + 1)} ma ${P4(v.next)}, a dalej słupki szybko maleją. Dwustronnie, jak w [[test dwumianowy|teście dwumianowym]] z 8.A5: co najmniej tak skrajne są wyniki, których słupek **nie jest wyższy** niż słupek wyniku (${P4(v.pm(v.k2))}). Po prawej to ${fmtInt(v.k2)} i więcej, po lewej 0–${fmtInt(v.mirror)}: słupek ${fmtInt(v.mirror)} (${P4(v.pm(v.mirror))}) jeszcze się mieści, a słupek ${fmtInt(v.mirror + 1)} (${P4(v.pm(v.mirror + 1))}) jest już wyższy. Wartość p = ${P4(v.low)} + ${P4(v.one)} = ${P4(v.low + v.one)}, czyli ok. ${fmtP(v.two)}. To [[test dokładny]] (exact test): wartość p z pełnej listy wyników, bez przybliżenia dzwonem.`;
    },
    why: 'Wartość p mówi, jak często świat bez efektu dałby podział błędów co najmniej tak odległy od oczekiwanego jak nasz. Lewy ogon jest krótszy niż prawy, bo rozkład jest skośny, więc reguła „słupki nie wyższe” liczy ogony takie, jakie są, zamiast podwajać jeden z nich.',
    formulas: (c) => [oneTailFormula(c), twoTailFormula(c)],
    emphasize: () => ['ogon', 'p', 'wynik'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny i dzwon',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const v = nums(c);
      let up = 0;
      for (let i = 0; i < sim.values.length; i++) if (sim.values[i] >= v.k2) up++;
      const n = sim.values.length;
      return `Zamiast dodawać słupki, losujemy: ${fmtInt(n)} razy rozsypujemy ${errs(v.total)} jednostajnie po ${hrsAcc(HOURS_ALL)} gry i liczymy te, które padły w ostatnich ${hrsAcc(HOURS_AFTER)}. Rozsypań z ${fmtCountCaseWith(v.k2)} lub więcej było ${fmtInt(up)}, czyli ${fmtPct(up / n, 2)} (rachunek: ${fmtPct(v.one, 2)}). Rozsypań co najmniej tak skrajnych w obie strony (${fmtInt(v.mirror)} lub mniej albo ${fmtInt(v.k2)} lub więcej) było ${fmtInt(sim.extreme)}: wartość p z symulacji to ok. ${fmtP(sim.pValue)} (rachunek: ${fmtP(v.two)}). Szybkie przybliżenie dzwonem działa na skali logarytmicznej: miara z = logarytm naturalny ilorazu temp / rozrzut logarytmu ilorazu, gdzie rozrzut = pierwiastek z (1 / błędy przed + 1 / błędy po) = ${fmtFixed(v.se, 3)}. Stąd z = ${fmtFixed(Math.log(v.ratio), 3)} / ${fmtFixed(v.se, 3)} = ${fmtFixed(v.z, 2)}, a wartość p z dzwonu to ok. ${fmtP(v.bell)}.`;
    },
    why: 'Rozsypywanie kropek po czasie to tasowanie z lekcji 7.1 dla zdarzeń: każdy błąd dostaje okres losowo, w proporcji czasu. Wzór dwumianowy jest jego skrótem, policzonym do końca zamiast losowanego. Dzwon na skali logarytmicznej też daje podobny wniosek, ale przy kilkunastu błędach „po” liczymy dokładnie.',
    formulas: simFormulas,
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: () => `Test obiecuje ${fmtPct(ALPHA)} fałszywych alarmów. Przy stałym tempie ${fmtNum(NORM, 1)} na godzinę alarmuje w ${fmtPct(falseAlarm(0), 1)} światów bez zmiany (rozkład dyskretny, zob. 8.A5). Gdy odchylenie tempa między graczami wynosi ${fmtNum(CV_MAX, 2)} średniego tempa, alarmuje w ${fmtPct(falseAlarm(CV_MAX), 1)} (pułapka 2). Złamanie założenia (c) podnosi ten odsetek kilkukrotnie.`,
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const v = nums(c);
      const covers = v.ci.lower <= 1 && 1 <= v.ci.upper;
      const agree = !covers && v.two <= ALPHA ? `, zgodnie z p < ${fmtFixed(ALPHA, 2)}` : '';
      return `Iloraz temp = tempo po / tempo przed = ${fmtFixed(v.rate2, 2)} / ${fmtFixed(v.rate1, 2)} = ${fmtFixed(v.ratio, 2)}. Przedział ${lvl}% bierzemy z dokładnego przedziału dla udziału błędów „po” (zob. 6.6): udział = ${fmtInt(v.k2)} / ${fmtInt(v.total)} = ${P4(v.k2 / v.total)}, przedział udziału ${P4(v.share.lower)} … ${P4(v.share.upper)}. Przeliczamy go na iloraz: iloraz = udział / (1 − udział) × czas przed / czas po. Dolny koniec: ${P4(v.share.lower)} / ${P4(1 - v.share.lower)} × ${fmtInt(HOURS_BEFORE)} / ${fmtInt(HOURS_AFTER)} = ${fmtFixed(v.ci.lower, 2)}; górny: ${P4(v.share.upper)} / ${P4(1 - v.share.upper)} × ${fmtInt(HOURS_BEFORE)} / ${fmtInt(HOURS_AFTER)} = ${fmtFixed(v.ci.upper, 2)}. Przedział ${covers ? 'obejmuje' : 'nie obejmuje'} 1 (brak zmiany)${agree}. Dodatkowo różnica temp = tempo po − tempo przed = ${fmtFixed(v.rate2, 2)} − ${fmtFixed(v.rate1, 2)} = ${fmtFixed(v.diff, 2)} ${plural(v.diff, 'błąd', 'błędy', 'błędów', 'błędu')} na godzinę gry; w tygodniu z ${fmtInt(WEEK_HOURS)} godzinami gry to ${fmtFixed(v.diff, 2)} × ${fmtInt(WEEK_HOURS)} = ${fmtInt(v.diff * WEEK_HOURS)} dodatkowych błędów.`;
    },
    why: (c) => {
      const v = nums(c);
      return `Iloraz mówi „ile razy”, różnica mówi „ile sztuk”. Dane pasują do wzrostu tempa od ${krotnie(v.ci.lower, 2)} do ${krotnie(v.ci.upper, 2)}: od zmiany ledwo widocznej do kilkukrotnej. Do decyzji, czy to ważne, potrzebny jest ten przedział, a nie sama wartość p.`;
    },
    formulas: effectFormulas,
    emphasize: () => ['przedzial', 'wynik', 'jeden'],
    caption: 'Środkowy pas: iloraz temp (kropka), przedział (gruba kreska) i kreska 1, czyli brak zmiany; skala logarytmiczna.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const v = nums(c);
      const spread = Number.isFinite(v.disp)
        ? `w tych danych wskaźnik rozproszenia błędów na gracza (oczekiwane z tempa każdego okresu osobno) wynosi ${fmtFixed(v.disp, 2)}${v.disp > DISPERSED ? ': błędy skupiają się u kilku graczy, więc wartość p jest zbyt optymistyczna' : `, czyli bez śladu skupienia (najwięcej błędów u jednego gracza: ${fmtInt(v.topBefore)} w okresie przed i ${fmtInt(v.topAfter)} w okresie po)`}; przy tylu graczach to jednak słaby sprawdzian.`
        : 'do wskaźnika rozproszenia potrzebne są błędy u co najmniej dwóch graczy.';
      return `Tempo błędów ${v.ratio >= 1 ? 'wzrosło' : 'spadło'} ${krotnie(v.ratio >= 1 ? v.ratio : 1 / v.ratio)} (z ${fmtFixed(v.rate1, 2)} do ${fmtFixed(v.rate2, 2)} na godzinę gry): wartość p dwustronna = ${fmtP(v.two)}, przedział ${lvl}% dla ilorazu ${fmtFixed(v.ci.lower, 2)} … ${fmtFixed(v.ci.upper, 2)}. Raport „błędów mniej: ${fmtInt(v.k1)} → ${fmtInt(v.k2)}” odwrócił kierunek, bo pominął czas obserwacji: ${hrs(HOURS_AFTER)} gry to ${krotnie(HOURS_BEFORE / HOURS_AFTER)} mniej niż ${hrs(HOURS_BEFORE)}. Zanim to ogłosisz, sprawdź założenie (c): ${spread}`;
    },
    why: 'Przy różnym czasie obserwacji porównuje się tempa, nigdy liczby. Odpowiedź ma trzy części: kierunek z wartością p, wielkość z przedziałem i warunki, przy których obie liczby są wiarygodne: niezależne błędy o stałym tempie, dobrze zmierzony czas gry i podobni gracze.',
    formulas: (c) => [twoTailFormula(c), dataFormulas(c)[2]],
    emphasize: () => ['p', 'przedzial', 'wynik'],
  },
];

/** „15” → „15 błędami” (narzędnik po „z”). */
function fmtCountCaseWith(n: number): string {
  return `${fmtInt(n)} ${plural(n, 'błędem', 'błędami', 'błędami', 'błędu')}`;
}

const card = buildTestCard<Data, Extra>({
  id: '8.B13',
  title: `${errs(K_BEFORE)} przed, ${fmtInt(K_AFTER)} po — czyli więcej czy mniej?`,
  cardName: 'iloraz temp Poissona',
  level: 'pogłębienie',
  requires: ['3.5'],
  defaultSeed: 1,
  question: (c) => {
    const v = nums(c);
    return `Błędy klienta w Galerii. Build ${BUILD_BEFORE} (przed): **${gracze(PLAYERS_BEFORE)} po ${hrsAcc(HOURS_EACH_BEFORE)} = ${hrs(HOURS_BEFORE)} gry**, **${errs(v.k1)}**. Build ${BUILD_AFTER} (po, wdrożony w środę): **${gracze(PLAYERS_AFTER)} po ${hrsAcc(HOURS_EACH_AFTER)} = ${hrs(HOURS_AFTER)} gry**, **${errs(v.k2)}**. Raport tygodniowy pisze „błędów mniej: ${fmtInt(v.k1)} → ${fmtInt(v.k2)}”. Czy tempo błędów na godzinę gry naprawdę się zmieniło, i w którą stronę?`;
  },
  data: () => lessonData(),
  test: ratioTest,
  card: {
    pytanie: 'tempo po ≠ przed?',
    dane: (c) => `${fmtInt(errorsBefore(c.data))} / ${fmtInt(HOURS_BEFORE)} h, ${fmtInt(errorsAfter(c.data))} / ${fmtInt(HOURS_AFTER)} h`,
    miara: (c) => `błędy po = ${fmtInt(errorsAfter(c.data))}`,
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'p' },
    efekt: (c) => {
      const v = nums(c);
      return `${fmtFixed(v.ratio, 2)} (${fmtFixed(v.ci.lower, 2)} … ${fmtFixed(v.ci.upper, 2)})`;
    },
  },
  nullDist: NULL_DIST,
  simulation: {
    kind: 'permutation',
    name: 'rozsypywanie błędów po czasie gry',
    resamples: RESAMPLES,
    draw: (d, rng) => {
      let after = 0;
      const n = errorsBefore(d) + errorsAfter(d);
      for (let i = 0; i < n; i++) if (rng.float() * HOURS_ALL >= HOURS_BEFORE) after++;
      return after;
    },
    axis: { domain: SIM_DOMAIN, title: 'błędy w okresie po' },
    tails: 'two-sided',
    center: mirrorCenter(K_AFTER, TOTAL, SHARE),
    lead: `Rozsypujemy ${errs(TOTAL)} losowo i jednostajnie po ${hrsAcc(HOURS_ALL)} gry i liczymy te z ostatnich ${hrsAcc(HOURS_AFTER)}: histogram rośnie.`,
    unit: ['rozsypanie', 'rozsypania', 'rozsypań'],
  },
  assumptions: [
    { short: 'błędy niezależne, stałe tempo', text: 'błędy pojawiają się niezależnie i ze stałym tempem w każdym okresie, bez lawin, w których jeden błąd ciągnie następne (zob. 3.5);' },
    { short: 'czas obserwacji = czas gry', text: 'czas obserwacji to faktyczny czas gry, a nie czas kalendarzowy: godziny, w których błąd mógł wystąpić;' },
    { short: 'gracze podobni', text: 'gracze mają podobne tempo: jeśli kilku „pechowych” graczy daje większość błędów, zliczenia mają [[nadmierna zmienność|nadmierną zmienność]] (overdispersion, lekcja 3.5), a test alarmuje za często (pułapka 2); sprawdzian to [[wskaźnik rozproszenia]] liczby błędów na gracza.' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('symulacja')
      ? 'Dolny pas: histogram rozsypań; pomarańczowe słupki to rozsypania co najmniej tak skrajne jak wynik.'
      : c.reached('p')
        ? 'Słupki nie wyższe niż słupek wyniku są zapalone; ich suma to wartość p.'
        : c.reached('swiat')
          ? 'Dolny pas: świat bez efektu, czyli szansa każdej liczby błędów „po”, gdy tempo jest jedno; kreska to oczekiwane.'
          : `Dwie taśmy czasu w tej samej skali: niebieska to build ${BUILD_BEFORE}, pomarańczowa to build ${BUILD_AFTER}; kropki to błędy.`,
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

/**
 * Obejścia szablonu (życzenia do src/engine/testCard): (1) podpis wyniku na osi histogramu symulacji jest zawsze
 * z dwoma miejscami („15,00”), a liczba błędów jest całkowita; (2) ściąga mówi „(liczba tasowań + 1)”, a tu losujemy rozsypania.
 */
const intObs = (v: SceneSpec): SceneSpec => ({
  ...v,
  actors: v.actors.map((a) =>
    a.kind === 'labels' && a.id === 'sim-labels'
      ? { ...a, items: a.items.map((it) => (it.key === 'obs' && /,00$/.test(it.text) ? { ...it, text: it.text.slice(0, -3) } : it)) }
      : a,
  ),
});
export const SIM_SHEET_UNIT = 'liczba rozsypań';
export default {
  ...card,
  view: (s, env) => intObs(card.view(s, env)),
  steps: card.steps.map((st: (typeof card.steps)[number]): (typeof card.steps)[number] => (st.animate ? { ...st, animate: { ...st.animate, frame: (prev, next, t, env) => intObs(st.animate!.frame(prev, next, t, env)) } } : st)),
  sheet: {
    ...card.sheet,
    words: card.sheet.words.map((w) => (w.name === 'odpowiednik symulacyjny' ? { ...w, formula: w.formula.replace('liczba tasowań', SIM_SHEET_UNIT) } : w)),
  },
} satisfies typeof card;
