/**
 * LEKCJA 8.A7 „Test tempa Poissona” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.A7.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 * Dane kroków są stałe: wynik 20 błędów w 40 godzinach gry jest jednym i tym samym przy każdym ziarnie.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, plural } from '../../engine/format';
import { buildTestCard, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask, SceneSpec } from '../../engine/types';
import { normalSf, samplePoisson } from '../../stats/dist';
import {
  ALPHA, ERRORS, EXPECTED, HOURS, LEVEL, NORM, PLAYERS, RESAMPLES, STREAM_TAPES, TAPES,
  alarmChance, atLeast, barSum, bellP, bellZ, countsOf, dispersion, errorsOf, hoursOf, lessonData, mirrorCenter, mirrorEdge, pmfAt,
  poissonTest, rateInterval, tapeTimes, HOURS_EACH, type Data,
} from './model';
import { NULL_DIST, P3, P4, dataFrame, keyImage, pFrame, tapesFrame, type Extra } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data, Extra>;

export const PREDICT_TAIL = '8.A7-p-ogon';
export const SIM_DOMAIN: [number, number] = [-0.25, 23.75];

const TAILS = 2;
const errs = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
const hrs = (n: number): string => fmtCount(n, 'godzina', 'godziny', 'godzin');
const gracze = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
const normText = `${fmtNum(NORM, 1)} ${plural(NORM, 'błąd', 'błędy', 'błędów', 'błędu')}`;
/** Granica, od której wskaźnik rozproszenia uznajemy za wyraźnie ponad 1 (do zdania w odpowiedzi). */
const DISPERSED = 1.5;

/** Liczby kroków (z danych i wyniku testu). Dane są stałe, a wynik leży po prawej stronie środka rozkładu. */
export function nums(c: { data: Data }) {
  const k = errorsOf(c.data);
  const hours = hoursOf(c.data);
  const mu = NORM * hours;
  const rate = k / hours;
  const mirror = mirrorEdge(k, mu);
  const pm = (x: number): number => pmfAt(x, mu);
  const one = atLeast(k, mu);
  const low = barSum(0, mirror, mu);
  const ci = rateInterval(k, hours);
  return {
    k, hours, mu, rate, mirror, pm, one, low,
    two: poissonTest(c.data).pValue,
    double: Math.min(1, TAILS * one),
    next: pm(k + 1),
    beyond: atLeast(k + 2, mu),
    ci,
    ratio: rate / NORM,
    z: bellZ(k, mu),
    sd: Math.sqrt(mu),
    bell: bellP(k, mu, 'two'),
    /** Prawy ogon dzwonu od wyniku i od pół słupka niżej (poprawka na ciągłość). */
    bellTail: normalSf((k - mu) / Math.sqrt(mu)),
    bellTailCc: normalSf((k - 0.5 - mu) / Math.sqrt(mu)),
    disp: dispersion(countsOf(c.data)),
    top: Math.max(...countsOf(c.data)),
  };
}

// ───────────────────────────── wzory ─────────────────────────────

function dataFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  return [
    formula(term('tempo (błędy na godzinę)', v.rate, 1, 'blad'), [term('błędy', v.k, 0, 'blad'), '/', term('czas obserwacji (godziny gry)', v.hours, 0)]),
    formula(term(`oczekiwane błędy przy normie ${fmtNum(NORM, 1)}`, v.mu, 0, 'norma'), [term('norma tempa (na godzinę)', NORM, 1, 'norma'), '×', term('czas obserwacji (godziny gry)', v.hours, 0)]),
  ];
}

function barFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  return [
    formula(term('szansa 0 błędów', v.pm(0), 7), [term('e do potęgi (−oczekiwane)', v.pm(0), 7)], 'Słupek zerowy: żadnego błędu w całym czasie obserwacji.'),
    formula(term(`szansa ${fmtInt(v.k)} błędów`, v.pm(v.k), 4, 'wynik'), [term(`szansa ${fmtInt(v.k - 1)} błędów`, v.pm(v.k - 1), 4), '×', term('oczekiwane', v.mu, 0), '/', term('numer słupka', v.k, 0)], 'Każdy następny słupek to poprzedni razy oczekiwane podzielone przez numer słupka.'),
  ];
}

function oneTailFormula(c: C): LiveFormula {
  const v = nums(c);
  return formula(term('wartość p jednostronna', v.one, 4, 'p'), [
    term(`szansa ${fmtInt(v.k)} błędów`, v.pm(v.k), 4, 'ogon'),
    '+',
    term(`szansa ${fmtInt(v.k + 1)} błędów`, v.next, 4, 'ogon'),
    '+',
    term(`szansa ${fmtInt(v.k + 2)} lub więcej błędów`, v.beyond, 4, 'ogon'),
  ]);
}

function twoTailFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  const left = term(`słupki 0–${fmtInt(v.mirror)}`, v.low, 4, 'ogon');
  return [
    formula(term('wartość p dwustronna', v.low + v.one, 4, 'p'), [left, '+', term(`słupki ${fmtInt(v.k)} i dalej`, v.one, 4, 'ogon')], 'Reguła „słupki nie wyższe niż słupek wyniku”.'),
    formula(term('inna konwencja: podwojony ogon', v.double, 4), [term('liczba ogonów', TAILS, 0), '×', term('ogon po stronie wyniku', v.one, 4, 'ogon')]),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  return [
    formula(term('tempo (błędy na godzinę)', v.rate, 1, 'blad'), [term('błędy', v.k, 0), '/', term('czas obserwacji (godziny gry)', v.hours, 0)]),
    formula(term('iloraz do normy', v.ratio, 2), [term('tempo', v.rate, 1), '/', term('norma tempa', NORM, 1, 'norma')]),
    formula(term('dolny koniec ilorazu', v.ci.lower / NORM, 2), [term('dolny koniec przedziału tempa', v.ci.lower, 3, 'przedzial'), '/', term('norma tempa', NORM, 1, 'norma')]),
    formula(term('górny koniec ilorazu', v.ci.upper / NORM, 2), [term('górny koniec przedziału tempa', v.ci.upper, 3, 'przedzial'), '/', term('norma tempa', NORM, 1, 'norma')]),
  ];
}

function simFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  const out: LiveFormula[] = [];
  if (c.sim) out.push(formula(term('wartość p z symulacji', c.sim.pValue, 4, 'symulacja'), [term('skrajne taśmy plus jeden', c.sim.extreme + 1, 0), '/', term('wszystkie taśmy plus jeden', c.sim.values.length + 1, 0)]));
  out.push(
    formula(term('różnica liczby błędów i oczekiwanych', v.k - v.mu, 0), [term('błędy', v.k, 0), '−', term('oczekiwane', v.mu, 0)]),
    formula(term('rozrzut Poissona', v.sd, 2), ['√', term('oczekiwane', v.mu, 0)], 'Pierwiastek z oczekiwanych.'),
    formula(term('miara z dzwonu', v.z, 2), [term('różnica', v.k - v.mu, 0), '/', term('rozrzut Poissona', v.sd, 2)]),
  );
  return out;
}

// ───────────────────────────── predykcja przed krokiem „Świat bez efektu” ─────────────────────────────

const D0 = lessonData();
const TRUTH = atLeast(errorsOf(D0), NORM * hoursOf(D0));
const TRUTH_PCT = 100 * TRUTH;
const ONE_IN = Math.round(1 / TRUTH);

/** Werdykt: nazwana pomyłka („tak ze dwadzieścia razy na sto”, czyli kilka procent i więcej) zawsze „daleko”. */
export function tailVerdict(guessPct: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guessPct - TRUTH_PCT);
  if (d <= 0.4) return 'trafione';
  if (guessPct >= 5) return 'daleko';
  return d <= 1.5 ? 'blisko' : 'daleko';
}

const predictTail: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TAIL,
  title: 'jak często wypada tak dużo błędów',
  prompt: `Załóżmy, że tempo błędów nadal wynosi ${fmtNum(NORM, 1)} na godzinę. **Jak często w ${fmtCountCase(HOURS, 'godzinie', 'godzinach')} gry wypadnie ${errs(errorsOf(D0))} lub więcej?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 20, step: 0.1, format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    `Oczekiwane to ${fmtInt(EXPECTED)} błędów, a w danych jest ${fmtInt(ERRORS)}: wynik leży wyraźnie wyżej. Pytanie, jak często taki skok robi sam los.`,
    `Typowy rozrzut liczby błędów to pierwiastek z oczekiwanych, czyli ok. ${fmtNum(Math.sqrt(EXPECTED), 1)} błędu. Wynik ${fmtInt(ERRORS)} leży ${fmtInt(ERRORS - EXPECTED)} błędów nad środkiem, czyli ${fmtNum((ERRORS - EXPECTED) / Math.sqrt(EXPECTED), 1)} takiego rozrzutu.`,
    `szansa ${fmtInt(ERRORS)} lub więcej = szansa ${fmtInt(ERRORS)} + szansa ${fmtInt(ERRORS + 1)} + szansa ${fmtInt(ERRORS + 2)} lub więcej = ${P4(pmfAt(ERRORS, EXPECTED))} + ${P4(pmfAt(ERRORS + 1, EXPECTED))} + ${P4(atLeast(ERRORS + 2, EXPECTED))} = ${P4(TRUTH)}, czyli ${fmtNum(TRUTH_PCT, 1)}%`,
  ],
  explanation: `W świecie bez zmiany wynik ${fmtInt(ERRORS)} błędów lub więcej zdarza się rzadko: mniej więcej raz na ${fmtInt(ONE_IN)} taśm po ${hrs(HOURS)}.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = tailVerdict(a);
    const truth = `${fmtNum(TRUTH_PCT, 1)}%`;
    const comment =
      verdict === 'trafione'
        ? `Dobre oko: mniej więcej raz na ${fmtInt(ONE_IN)} taśm.`
        : a >= 5
          ? `Rzadziej: ${truth}. W prawo słupki opadają szybko: każdy następny to poprzedni razy ${fmtInt(EXPECTED)} podzielone przez numer słupka, czyli coraz mniej.`
          : `Wyszło ${truth}: mniej więcej raz na ${fmtInt(ONE_IN)} taśm.`;
    return { truthText: truth, verdict, comment };
  },
  samples: { correct: Math.round(TRUTH_PCT * 10) / 10, wrong: 10 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const v = nums(c);
      return `Test obciążeniowy nowego buildu: ${gracze(c.data.times.length)} grało po ${hrs(hoursOf(c.data) / c.data.times.length)}, razem ${hrs(v.hours)} gry. To [[czas obserwacji]] (exposure). Na scenie każdy pasek to jeden gracz, a każda pomarańczowa kropka to błąd klienta w chwili, gdy wystąpił: razem ${errs(v.k)}. [[tempo|Tempo]] (rate) = błędy / czas obserwacji = ${fmtInt(v.k)} / ${fmtInt(v.hours)} = ${fmtNum(v.rate, 3)} na godzinę. Norma z poprzednich wersji to ${normText} na godzinę (zob. 6.6): to [[wartość odniesienia]] (reference value). Liczba błędów oczekiwana przy normie: oczekiwane = tempo normy × czas obserwacji = ${fmtNum(NORM, 1)} × ${fmtInt(v.hours)} = ${fmtInt(v.mu)} błędów. Pod paskami zebraliśmy błędy w rząd; przerywana linia stoi po ${fmtInt(v.mu)}. błędzie, czyli tam, gdzie rząd kończyłby się przy normie.`;
    },
    why: (c) => `Porównujemy liczby błędów w tym samym czasie obserwacji (zob. 1.12): norma na godzinę mówi, ile błędów wolno zobaczyć, dopiero po pomnożeniu przez czas. Pytamy, jak rzadki byłby wynik ${fmtInt(nums(c).k)} przy ${fmtInt(nums(c).mu)} oczekiwanych, gdyby tempo wcale nie wzrosło.`,
    formulas: dataFormulas,
    animate: {
      duration: 2.5,
      lead: 'Kropki-błędy padają na paski graczy, potem zbieramy je w rząd i stawiamy linię normy.',
      frame: (prev, _next, t) => dataFrame(prev, t),
    },
    emphasize: () => ['blad', 'norma'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    predict: predictTail,
    what: (c) => {
      const v = nums(c);
      const tapes = c.extra?.tapes ?? [];
      const many = tapes.filter((t) => t.length >= v.k).length;
      return `Wyobrażamy sobie świat, w którym tempo się nie zmieniło: błędy padają w tempie ${normText} na godzinę, każdy w losowej chwili i niezależnie od pozostałych ([[proces poissona|proces Poissona]], lekcja 3.6). Na taśmie ${hrs(v.hours)} spodziewamy się ${fmtInt(v.mu)} błędów, ale dokładna liczba zmienia się od taśmy do taśmy. Animacja puściła ${fmtInt(tapes.length)} taśm, a liczba błędów z każdej spadła klockiem w słupek nad swoją liczbą. W tym losowaniu ${fmtCount(many, 'taśma miała', 'taśmy miały', 'taśm miało')} ${errs(v.k)} lub więcej. Obrys to [[rozkład poissona|rozkład Poissona]] (Poisson distribution, lekcja 3.5) ze średnią ${fmtInt(v.mu)}: [[rozkład zerowy]] tego testu. Cały rachunek nazywa się [[test tempa poissona|testem tempa Poissona]] (Poisson rate test).`;
    },
    why: (c) => `Rozkład zerowy wyznacza jedna liczba: oczekiwane ${fmtInt(nums(c).mu)}. Znając ją, znamy każdy słupek, więc nie trzeba go szacować z danych. Losowanie taśm tylko to potwierdza.`,
    formulas: (c) => {
      const v = nums(c);
      const tapes = c.extra?.tapes ?? [];
      const many = tapes.filter((t) => t.length >= v.k).length;
      return [formula(term(`odsetek taśm z ${fmtInt(v.k)} lub więcej błędami (w tym losowaniu)`, many / Math.max(1, tapes.length), 3), [term(`taśmy z ${fmtInt(v.k)} lub więcej błędami`, many, 0), '/', term('wszystkie taśmy', tapes.length, 0)])];
    },
    apply: (c) => {
      const rng = c.env.rng(STREAM_TAPES);
      return { tapes: Array.from({ length: TAPES }, () => tapeTimes(rng, hoursOf(c.data), NORM * hoursOf(c.data))) };
    },
    animate: {
      duration: 4,
      lead: `Puszczamy ${fmtInt(TAPES)} taśm po ${hrs(HOURS)} przy normie ${normText} na godzinę: każda taśma dokłada klocek nad swoją liczbą błędów.`,
      frame: (prev, next, t) => tapesFrame(prev, next, t),
    },
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa i jeden słupek',
    what: (c) => {
      const v = nums(c);
      const digits = Math.floor(v.k * Math.log10(v.mu)) + 1;
      return `Miarą testu jest sama liczba błędów: ${fmtInt(v.k)}. Szansa dokładnie ${errs(v.k)} wynika ze wzoru z lekcji 3.5: oczekiwane do potęgi ${fmtInt(v.k)}, podzielone przez ${fmtInt(v.k)}! ([[silnia]]: 1 × 2 × … × ${fmtInt(v.k)}), razy e do potęgi (−oczekiwane); e ≈ 2,718 to ustalona liczba, jak π (kalkulator liczy e do potęgi x klawiszem e^x). Same liczby są ogromne (${fmtInt(v.mu)} do potęgi ${fmtInt(v.k)} ma ${fmtCount(digits, 'cyfrę', 'cyfry', 'cyfr')}), więc liczymy po kolei: słupek 0 = e do potęgi (−${fmtInt(v.mu)}) = ${fmtFixed(v.pm(0), 7)}, a każdy następny słupek to poprzedni razy ${fmtInt(v.mu)} / numer słupka. Dla słupka ${fmtInt(v.k)} bierzemy poprzedni słupek (numer ${fmtInt(v.k - 1)}): ${P4(v.pm(v.k - 1))} × ${fmtInt(v.mu)} / ${fmtInt(v.k)} = ${P4(v.pm(v.k))}.`;
    },
    why: (c) => `Każdy słupek to ten sam wzór z inną liczbą błędów. Wysokość słupka wyniku (${P4(nums(c).pm(nums(c).k))}) przyda się w następnym kroku: dwustronnie liczą się wszystkie wyniki, których słupek nie jest wyższy.`,
    formulas: barFormulas,
    emphasize: () => ['wynik'],
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p: jedna i dwie strony',
    what: (c) => {
      const v = nums(c);
      return `Najpierw jednostronnie: jeśli pytanie „czy tempo wzrosło” zapisano przed testem, wolno liczyć [[test jednostronny]] (zob. 7.4); wtedy co najmniej tak skrajne są wyniki od ${fmtInt(v.k)} w górę. [[wartość p|Wartość p]] = szansa ${fmtInt(v.k)} lub więcej = ${P4(v.pm(v.k))} + ${P4(v.next)} + ${P4(v.beyond)} = ${P4(v.one)} (słupki ${fmtInt(v.k)} i ${fmtInt(v.k + 1)} oraz wszystkie od ${fmtInt(v.k + 2)} w prawo, także te za osią). Dwustronnie, jak w 8.A5: co najmniej tak skrajne są wyniki, których słupek **nie jest wyższy** niż słupek wyniku (${P4(v.pm(v.k))}). Po prawej to ${fmtInt(v.k)} i więcej, po lewej 0–${fmtInt(v.mirror)}: słupek ${fmtInt(v.mirror)} (${P4(v.pm(v.mirror))}) jeszcze się mieści, a słupek ${fmtInt(v.mirror + 1)} (${P4(v.pm(v.mirror + 1))}) jest już wyższy. Wartość p = ${P4(v.low)} + ${P4(v.one)} = ${P4(v.low + v.one)}, czyli ok. ${fmtP(v.two)}. To [[test dokładny]] (exact test): wartość p z pełnej listy wyników, bez przybliżenia. Niektóre narzędzia podwajają jeden ogon: ${fmtInt(TAILS)} × ${P4(v.one)} = ${P4(v.double)}. W raporcie napisz, którą konwencję liczono. Karta i odpowiedź podają wersję dwustronną: jest ostrożniejsza i nie wymaga dowodu, że kierunek zapisano przed testem.`;
    },
    why: (c) => `Rozkład jest krzywy (środek ${fmtInt(nums(c).mu)}, ogon ciągnie się w prawo), więc lewy ogon jest krótszy niż prawy i obie konwencje dają różne liczby: ${P4(nums(c).low + nums(c).one)} i ${P4(nums(c).double)}. Reguła „słupki nie wyższe” liczy ogony takie, jakie są.`,
    formulas: (c) => [oneTailFormula(c), ...twoTailFormulas(c)],
    animate: {
      duration: 3.5,
      lead: 'Zapalamy prawy ogon, prowadzimy poziomą linię na wysokości słupka wyniku i zapalamy wszystkie słupki, które się pod nią mieszczą.',
      frame: (prev, _next, t) => pFrame(prev, t),
    },
    emphasize: () => ['ogon', 'p', 'wynik'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: () => `Test obiecuje ${fmtPct(ALPHA)} fałszywych alarmów, a przy ${fmtInt(EXPECTED)} oczekiwanych dotrzymuje ${fmtPct(alarmChance(EXPECTED, EXPECTED, 'two'), 1)} (rozkład dyskretny, zob. 8.A5). Każde złamanie założeń zwiększa ten odsetek (a, b) albo przesuwa „oczekiwane” (c): pułapki pokazują, o ile.`,
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const v = nums(c);
      const covers = v.ci.lower <= NORM && NORM <= v.ci.upper;
      const agree = !covers && v.two <= ALPHA ? `, zgodnie z p < ${fmtFixed(ALPHA, 2)}` : '';
      return `Tempo = ${fmtInt(v.k)} / ${fmtInt(v.hours)} = ${fmtNum(v.rate, 3)} na godzinę. [[przedział dokładny dla tempa|Przedział dokładny dla tempa]] ${fmtInt(LEVEL * 100)}% (zob. 6.6): ${P3(v.ci.lower)} … ${P3(v.ci.upper)} na godzinę — ${covers ? 'obejmuje normę' : 'nie obejmuje normy'} ${fmtNum(NORM, 1)}${agree}. Iloraz do normy = tempo / tempo normy = ${fmtNum(v.rate, 1)} / ${fmtNum(NORM, 1)} = ${fmtFixed(v.ratio, 2)}. Końce przedziału podzielone przez normę: ${P3(v.ci.lower)} / ${fmtNum(NORM, 1)} = ${fmtFixed(v.ci.lower / NORM, 2)} oraz ${P3(v.ci.upper)} / ${fmtNum(NORM, 1)} = ${fmtFixed(v.ci.upper / NORM, 2)}.`;
    },
    why: (c) => {
      const v = nums(c);
      return `Dane mówią „więcej błędów”, ale pasują zarówno do wzrostu o ${fmtPct(v.ci.lower / NORM - 1)}, jak i o ${fmtPct(v.ci.upper / NORM - 1)}. Do decyzji, czy to ważne, potrzebny jest ten przedział, a nie sama wartość p.`;
    },
    formulas: effectFormulas,
    emphasize: () => ['przedzial', 'blad', 'norma'],
    caption: 'Środkowy pas: tempo (kropka), przedział dokładny (gruba kreska) i norma (linia przerywana).',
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
      for (let i = 0; i < sim.values.length; i++) if (sim.values[i] >= v.k) up++;
      const n = sim.values.length;
      return `Zamiast dodawać słupki, losujemy: ${fmtInt(n)} taśm po ${hrs(v.hours)} przy normie ${normText} na godzinę. Taśm z ${fmtCountCase(v.k, 'błędem', 'błędami')} lub więcej było ${fmtInt(up)}, czyli ${fmtPct(up / n, 2)} (rachunek: ${fmtPct(v.one, 2)}). Taśm co najmniej tak skrajnych w obie strony (${fmtInt(v.mirror)} lub mniej albo ${fmtInt(v.k)} lub więcej) było ${fmtInt(sim.extreme)}: wartość p z symulacji to ok. ${fmtP(sim.pValue)} (rachunek: ${fmtP(v.two)}). Przybliżenie dzwonem: rozrzut liczby błędów to pierwiastek z oczekiwanych (zob. 3.5), więc z = (${fmtInt(v.k)} − ${fmtInt(v.mu)}) / √${fmtInt(v.mu)} = ${fmtInt(v.k - v.mu)} / ${fmtFixed(v.sd, 2)} = ${fmtFixed(v.z, 2)}, a wartość p dwustronna z dzwonu to ok. ${fmtP(v.bell)}. W tym teście dzwon zaniża wartość p (${fmtP(v.bell)} zamiast ${fmtP(v.two)}) z dwóch powodów: bierze tylko pół słupka wyniku (zob. 8.A6; z [[poprawka na ciągłość|poprawką na ciągłość]] prawy ogon rośnie z ${P4(v.bellTail)} do ${P4(v.bellTailCc)}) i ma krótszy prawy ogon niż słupki (dokładnie ${P4(v.one)}).`;
    },
    why: 'Test dokładny to symulacja policzona do końca: dodajemy szanse wszystkich wyników zamiast je losować. Przy kilkunastu oczekiwanych błędach liczymy dokładnie, bo dzwon myli się w ogonie; dzwon wystarcza dopiero przy kilkudziesięciu.',
    formulas: simFormulas,
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const v = nums(c);
      const spread = Number.isFinite(v.disp)
        ? `W tych danych wskaźnik rozproszenia liczby błędów na gracza wynosi ${fmtFixed(v.disp, 2)}${v.disp > DISPERSED ? ': błędy skupiają się u kilku graczy, więc wartość p jest zbyt optymistyczna' : `, czyli nie widać skupienia u kilku graczy (najwięcej błędów ma jeden gracz: ${fmtInt(v.top)} z ${fmtInt(v.k)}); przy ${fmtCountCase(PLAYERS, 'graczu', 'graczach')} to jednak słaby sprawdzian`}.`
        : 'Do wskaźnika rozproszenia potrzebne są błędy u co najmniej dwóch graczy.';
      return `Tempo błędów najpewniej wzrosło: wartość p dwustronna = ${fmtP(v.two)}, jednostronna = ${fmtP(v.one)}. Szacunek: ${fmtNum(v.rate, 3)} błędu na godzinę (${fmtFixed(v.ratio, 2)} normy), przedział ${P3(v.ci.lower)} … ${P3(v.ci.upper)}. Zanim to ogłosisz, sprawdź dwie rzeczy: czy błędy nie pochodzą głównie od jednego lub dwóch graczy ([[wskaźnik rozproszenia]]), i czy ${hrs(v.hours)} to naprawdę czas gry. ${spread} Porównanie dwóch buildów o różnym czasie obserwacji to temat 8.B13.`;
    },
    why: 'Odpowiedź ma trzy części: kierunek z wartością p, wielkość z przedziałem i warunki, przy których obie liczby są wiarygodne: niezależne błędy o stałym tempie i dobrze zmierzony czas.',
    formulas: (c) => [twoTailFormulas(c)[0]],
    emphasize: () => ['p', 'przedzial'],
  },
];

const card = buildTestCard<Data, Extra>({
  id: '8.A7',
  title: `${errs(ERRORS)} w ${hrs(HOURS)} gry — więcej niż zwykle?`,
  cardName: 'test tempa Poissona',
  level: 'pogłębienie',
  requires: ['3.5'],
  defaultSeed: 1,
  question: (c) => {
    const v = nums(c);
    return `Norma z poprzednich wersji to **${normText} klienta na godzinę gry** (zob. 6.6). Nowy build przeszedł test: **${gracze(c.data.times.length)} po ${hrs(v.hours / c.data.times.length)}**, razem **${hrs(v.hours)} gry**, i zarejestrowano **${errs(v.k)}**. Przy normie spodziewalibyśmy się ${fmtInt(v.mu)}. Czy tempo błędów naprawdę wzrosło, czy ${fmtInt(v.k)} to zwykły rozrzut rzadkich zdarzeń?`;
  },
  data: () => lessonData(),
  test: poissonTest,
  card: {
    pytanie: `tempo ≠ ${fmtNum(NORM, 1)} na h?`,
    dane: (c) => `${fmtInt(hoursOf(c.data))} h gry, ${fmtInt(errorsOf(c.data))} błędów`,
    miara: (c) => `błędy = ${fmtInt(errorsOf(c.data))}`,
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'p' },
    efekt: (c) => {
      const v = nums(c);
      return `${fmtNum(v.rate, 3)}/h; ${P3(v.ci.lower)} … ${P3(v.ci.upper)}`;
    },
  },
  nullDist: NULL_DIST,
  simulation: {
    kind: 'permutation',
    name: 'losowanie taśm przy normie',
    resamples: RESAMPLES,
    draw: (d, rng) => samplePoisson(rng, NORM * hoursOf(d)),
    axis: { domain: SIM_DOMAIN, title: 'błędy na taśmie' },
    center: mirrorCenter(ERRORS, EXPECTED),
    lead: `Losujemy kolejne taśmy po ${hrs(HOURS)} przy normie ${normText} na godzinę i liczymy błędy: histogram rośnie.`,
    unit: ['taśma', 'taśmy', 'taśm'],
  },
  assumptions: [
    { short: 'błędy niezależne, stałe tempo', text: 'błędy pojawiają się niezależnie i ze stałym tempem, bez lawin, w których jeden błąd ciągnie następne;' },
    { short: 'to samo tempo u graczy', text: 'wszyscy gracze mają to samo tempo: inaczej błędy skupiają się u kilku z nich, a liczby są bardziej rozrzucone niż w rozkładzie Poissona ([[nadmierna zmienność]], lekcja 3.5; sprawdzian to [[wskaźnik rozproszenia]] liczby błędów na gracza, pułapka 1);' },
    { short: 'czas obserwacji = czas gry', text: 'czas obserwacji to czas, w którym błąd mógł wystąpić: godziny gry, a nie godziny z menu i ładowaniem (pułapka 2).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('symulacja')
      ? 'Dolny pas: histogram wylosowanych taśm; pomarańczowe słupki to taśmy co najmniej tak skrajne jak wynik.'
      : c.reached('p')
        ? 'Słupki pod przerywaną linią (nie wyższe niż słupek wyniku) są zapalone; ich suma to wartość p.'
        : c.reached('swiat')
          ? 'Górny pas: gracze i błędy; środkowy: taśma z błędami; dolny: świat bez efektu, szansa każdej liczby błędów przy normie.'
          : `Pasek to jeden gracz (${hrs(HOURS_EACH)} gry), pomarańczowa kropka to błąd klienta w chwili, gdy wystąpił.`,
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

/**
 * Obejścia szablonu (życzenia do src/engine/testCard): (1) podpis wyniku na osi histogramu symulacji jest zawsze
 * z dwoma miejscami („20,00”), a liczba błędów jest całkowita; (2) ściąga mówi „(liczba tasowań + 1)”, a tu losujemy taśmy.
 */
const intObs = (v: SceneSpec): SceneSpec => ({
  ...v,
  actors: v.actors.map((a) =>
    a.kind === 'labels' && a.id === 'sim-labels'
      ? { ...a, items: a.items.map((it) => (it.key === 'obs' && /,00$/.test(it.text) ? { ...it, text: it.text.slice(0, -3) } : it)) }
      : a,
  ),
});
export const SIM_SHEET_UNIT = 'liczba wylosowanych taśm';
export default {
  ...card,
  view: (s, env) => intObs(card.view(s, env)),
  steps: card.steps.map((st: (typeof card.steps)[number]): (typeof card.steps)[number] => (st.animate ? { ...st, animate: { ...st.animate, frame: (prev, next, t, env) => intObs(st.animate!.frame(prev, next, t, env)) } } : st)),
  sheet: {
    ...card.sheet,
    words: card.sheet.words.map((w) => (w.name === 'odpowiednik symulacyjny' ? { ...w, formula: w.formula.replace('liczba tasowań', SIM_SHEET_UNIT) } : w)),
  },
} satisfies typeof card;
