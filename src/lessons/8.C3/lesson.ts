/**
 * LEKCJA 8.C3 „Test znaków dla par” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.C3.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, verbFor } from '../../engine/format';
import { buildTestCard, drawPerData, formula, stepOf, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import {
  ALPHA, BUILDS, HALF, MS_BASE, N_BETTER, N_CHANGED, N_PLAYERS, N_WORSE, RESAMPLES, STREAM_DATA,
  bell, countDirections, lessonData, lowerTail, pairedSign, tailCut, wilson, type Data,
} from './model';
import { NULL_DIST, keyImage, mOf, topBand } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const PREDICT_CUT = '8.C3-p-prog';

/** Liczby kroków tak, jak je pokazujemy (z wyniku testu; „mniejsza strona” = mniejsza z dwóch liczb zmian). */
export function nums(r: TestResult) {
  const m = mOf(r);
  const worse = Math.round(stepOf(r, 'above'));
  const better = Math.round(stepOf(r, 'below'));
  const same = Math.round(stepOf(r, 'ties'));
  const small = Math.min(worse, better);
  const b = bell(worse, m);
  const w = wilson(better, m);
  return { m, worse, better, same, total: m + same, small, tail: lowerTail(small, m), p: r.pValue, b, w, share: better / m };
}

const wordsTesters = (n: number): string => fmtCount(n, 'tester', 'testerzy', 'testerów');

// ───────────────────────────── wzory ─────────────────────────────

const pFormula = (c: C): LiveFormula => {
  const k = nums(c.result);
  return formula(term('wartość p', k.p, 4, 'p'), [term('liczba ogonów', 2, 0), '×', term('szansa jednego ogona', k.tail, 5, 'ogon')], 'Rozkład jest symetryczny, więc lustrzany ogon ma tę samą szansę.');
};

function worldFormulas(c: C): LiveFormula[] {
  const k = nums(c.result);
  return [
    formula(term('oczekiwane „gorzej”', k.b.centre, 0), [term('zmienionych', k.m, 0, 'zmienione'), '×', term('szansa „gorzej” bez efektu', HALF, 1)]),
    formula(term('odchylenie', k.b.sd, 0), ['pierwiastek z (', term('zmienionych', k.m, 0, 'zmienione'), '×', term('szansa „gorzej”', HALF, 1), '×', term('szansa „płynniej”', HALF, 1), ')'], 'To typowy rozrzut liczby „gorzej” wokół środka, gdy build nic nie zmienia.'),
    formula(term('odległość wyniku od środka', k.b.dist, 0), [term('oczekiwane', k.b.centre, 0), '−', term('„gorzej”', k.worse, 0)]),
    formula(term('odległość w odchyleniach', k.b.zRaw, 2), [term('odległość', k.b.dist, 0), '/', term('odchylenie', k.b.sd, 0)]),
  ];
}

function pValueFormulas(c: C): LiveFormula[] {
  const k = nums(c.result);
  const tail = term('szansa co najwyżej tylu „gorzej”', k.tail, 5, 'ogon');
  const dist = term('odległość po poprawce', k.b.distCorrected, 1);
  return [
    formula(tail, [term('suma szans słupków od 0 do wyniku', k.tail, 5, 'ogon')], 'Każdy słupek to szansa dokładnie tylu „gorzej” w świecie bez efektu (zob. 3.2).'),
    pFormula(c),
    formula(dist, [term('oczekiwane', k.b.centre, 0), '−', term('„gorzej”', k.worse, 0), '−', term('poprawka na ciągłość', 0.5, 1)]),
    formula(term('z', k.b.z, 1), [dist, '/', term('odchylenie', k.b.sd, 0)], 'Dzwon to szybkie sprawdzenie; rachunek ze słupków jest dokładny.'),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const k = nums(c.result);
  const pct = (label: string, part: number, whole: number, tag?: string) => ({ label, value: part / whole, text: fmtPct(part / whole), ...(tag ? { tag } : {}) });
  return [
    formula(pct('odsetek poprawionych wśród zmienionych', k.better, k.m, 'odsetek'), [term('płynniej', k.better, 0, 'plynniej'), '/', term('zmienionych', k.m, 0, 'zmienione')]),
    formula(pct('odsetek „płynniej” wśród wszystkich', k.better, k.total), [term('płynniej', k.better, 0, 'plynniej'), '/', term('wszyscy testerzy', k.total, 0)]),
    formula(pct('odsetek „bez różnicy” wśród wszystkich', k.same, k.total, 'remis'), [term('bez różnicy', k.same, 0, 'remis'), '/', term('wszyscy testerzy', k.total, 0)]),
  ];
}

// ───────────────────────────── predykcja przed krokiem „Świat bez efektu” ─────────────────────────────

const CUT = tailCut(N_CHANGED, ALPHA / 2);
const SD0 = Math.sqrt(N_CHANGED * HALF * HALF);
/** Zasada kciuka z wyrazem „dwa odchylenia” (podpowiedź). */
const SD_RULE = 2;
const ONE_SD_BELOW = Math.round(N_CHANGED * HALF - SD0);

const predictCut: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_CUT,
  title: 'jak mało „gorzej” to podejrzanie mało',
  prompt: `Gdyby build nic nie zmieniał, każdy z ${fmtInt(N_CHANGED)} zmienionych testerów powiedziałby „płynniej” albo „gorzej” z szansą pół na pół, niezależnie od innych. **Jaka jest największa liczba „gorzej”, przy której wynik „tyle albo mniej” zdarza się w co najwyżej ${fmtPct(ALPHA / 2, 1)} takich światów?** Wpisz liczbę.`,
  input: { type: 'number', min: 0, max: N_CHANGED, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Środek leży w połowie zmienionych, a próg „podejrzanie mało” leży wyraźnie niżej niż „trochę mniej niż połowa”.',
    `Typowy rozrzut wokół środka wynosi ${fmtNum(SD0, 0)}. Granica ${fmtPct(ALPHA / 2, 1)} leży trochę dalej niż ${fmtInt(SD_RULE)} takie rozrzuty poniżej środka.`,
    `Szansa co najwyżej ${fmtInt(CUT)} „gorzej” to ${fmtFixed(lowerTail(CUT, N_CHANGED), 4)} i mieści się w ${fmtPct(ALPHA / 2, 1)}; co najwyżej ${fmtInt(CUT + 1)} to ${fmtFixed(lowerTail(CUT + 1, N_CHANGED), 4)} i już się nie mieści. Odpowiedź: ${fmtInt(CUT)}.`,
  ],
  explanation: `Próg „podejrzanie mało” leży daleko od środka (${fmtInt(N_CHANGED * HALF)}): ${fmtInt(N_CHANGED * HALF - CUT)} poniżej, czyli ${fmtFixed((N_CHANGED * HALF - CUT) / SD0, 2)} typowego rozrzutu. Dopiero tak niski wynik zdarza się w co najwyżej ${fmtPct(ALPHA / 2, 1)} światów bez efektu.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = a === CUT ? 'trafione' : Math.abs(a - CUT) <= 1 ? 'blisko' : 'daleko';
    const cdf = (v: number): string => fmtPct(lowerTail(v, N_CHANGED), 1);
    const comment =
      a === ONE_SD_BELOW
        ? `${fmtInt(ONE_SD_BELOW)} to tylko jeden typowy rozrzut poniżej środka (${fmtInt(N_CHANGED * HALF)} − ${fmtInt(SD0)} = ${fmtInt(ONE_SD_BELOW)}): tyle „gorzej” lub mniej zdarza się w ${cdf(a)} światów bez efektu, więc to żadna rzadkość.`
        : verdict === 'trafione'
          ? `Dobrze: co najwyżej ${fmtInt(CUT)} „gorzej” zdarza się w ${cdf(CUT)} światów, a ${fmtInt(CUT + 1)} już w ${cdf(CUT + 1)}.`
          : a > CUT
            ? `Za wysoko: co najwyżej ${fmtInt(a)} „gorzej” zdarza się w ${cdf(Math.min(a, N_CHANGED))} światów, czyli za często na „podejrzanie mało”. Granica leży przy ${fmtInt(CUT)}.`
            : `Za nisko: nawet co najwyżej ${fmtInt(CUT)} „gorzej” zdarza się w ${cdf(CUT)} światów, a granica ${fmtPct(ALPHA / 2, 1)} pozwala jeszcze na ${fmtInt(CUT)}.`;
    return { truthText: fmtInt(CUT), verdict, comment };
  },
  samples: { correct: CUT, wrong: ONE_SD_BELOW },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe: zostaje sam kierunek',
    what: (c) => {
      const k = nums(c.result);
      return `${wordsTesters(k.total)} zagrało w Arenie na buildzie ${BUILDS[0]} i na buildzie ${BUILDS[1]} i odpowiedziało jednym słowem. Kafelek „←” to „płynniej”, „→” to „gorzej”, „=” to „bez różnicy”: to odczucie testera, nie pomiar. Wychodzi: „płynniej” ${fmtInt(k.better)}, „gorzej” ${fmtInt(k.worse)}, „bez różnicy” ${fmtInt(k.same)}; razem ${fmtInt(k.better)} + ${fmtInt(k.worse)} + ${fmtInt(k.same)} = ${fmtInt(k.total)}.`;
    },
    why: 'Dane mają tylko znak zmiany u każdego testera, bez milisekund. Test musi więc pracować na samych kierunkach: pytanie brzmi, czy zmiany w jedną stronę zdarzają się częściej niż w drugą.',
    formulas: (c) => {
      const k = nums(c.result);
      return [formula(term('wszyscy testerzy', k.total, 0), [term('płynniej', k.better, 0, 'plynniej'), '+', term('gorzej', k.worse, 0, 'gorzej'), '+', term('bez różnicy', k.same, 0, 'remis')])];
    },
    emphasize: () => ['plynniej', 'gorzej', 'remis'],
  },
  {
    id: 'bez-roznicy',
    stage: 'miara',
    title: 'Odrzucamy „bez różnicy”',
    what: (c) => {
      const k = nums(c.result);
      return `Kafelki „=” (${fmtInt(k.same)}) odsuwają się na bok: tester bez różnicy nie mówi, w którą stronę działa build. Zmienionych = wszyscy − bez różnicy = ${fmtInt(k.total)} − ${fmtInt(k.same)} = ${fmtInt(k.m)}. Miarą testu jest liczba „gorzej” wśród zmienionych: ${fmtInt(k.worse)} z ${fmtInt(k.m)}.`;
    },
    why: (c) => `Dopisanie takiego testera do którejkolwiek strony zmieniłoby wynik i samo pytanie (zob. pułapka o remisach). Test opiera się teraz na ${fmtInt(nums(c.result).m)} testerach, nie na ${fmtInt(nums(c.result).total)}.`,
    formulas: (c) => {
      const k = nums(c.result);
      return [
        formula(term('zmienionych', k.m, 0, 'zmienione'), [term('wszyscy testerzy', k.total, 0), '−', term('bez różnicy', k.same, 0, 'remis')]),
        formula(term('zmienionych (kontrola)', k.m, 0, 'zmienione'), [term('płynniej', k.better, 0, 'plynniej'), '+', term('gorzej', k.worse, 0, 'gorzej')]),
      ];
    },
    animate: {
      duration: 2.5,
      lead: 'Kafelki „=” odsuwają się na dolny rząd, a pozostałe zamykają luki.',
      frame: (_prev, next, t) => topBand(next.data.diffs, t),
    },
    emphasize: () => ['remis'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    predict: predictCut,
    what: (c) => {
      const k = nums(c.result);
      return `Gdyby build nic nie zmieniał, każdy z ${fmtInt(k.m)} zmienionych testerów powiedziałby „płynniej” albo „gorzej” z równą szansą, niezależnie od pozostałych (zob. 3.2). Liczba „gorzej” ma wtedy [[rozkład dwumianowy]] (binomial distribution) z szansą ${fmtNum(HALF, 1)}: oczekiwane = ${fmtInt(k.m)} × ${fmtNum(HALF, 1)} = ${fmtInt(k.b.centre)}, odchylenie = ${fmtInt(k.b.sd)}. To jest [[test znaków dla par]] (paired sign test): [[test znaków]] z 8.A3 policzony na kierunkach zmian „po − przed” tych samych testerów.`;
    },
    why: (c) => {
      const k = nums(c.result);
      return `Próg „podejrzanie mało” leży daleko od środka ${fmtInt(k.b.centre)}. Nasz wynik ${fmtInt(k.worse)} jest o ${fmtInt(k.b.dist)} niżej, czyli o ${fmtFixed(k.b.zRaw, 2)} odchylenia. Zostaje policzyć, jaka część światów bez efektu wypada równie skrajnie albo bardziej.`;
    },
    formulas: worldFormulas,
    emphasize: () => ['wynik', 'ogon', 'zmienione'],
  },
  {
    id: 'p-wartosc',
    stage: 'swiat',
    title: 'Wartość p',
    what: (c) => {
      const k = nums(c.result);
      return `Szansa na co najwyżej ${fmtInt(k.small)} „gorzej” to suma słupków od 0 do ${fmtInt(k.small)}: ${fmtFixed(k.tail, 5)}. Test jest [[test dokładny|dokładny]]: korzysta z samych słupków, bez przybliżenia. Lustrzany ogon (${fmtInt(k.m - k.small)} „gorzej” lub więcej) ma tę samą szansę, więc [[wartość p]] = ${fmtInt(2)} × ${fmtFixed(k.tail, 5)} = ${fmtFixed(k.p, 4)}. Dzwon z [[poprawka na ciągłość|poprawką na ciągłość]] (continuity correction) daje z = ${fmtFixed(k.b.z, 1)} i p = ${fmtFixed(k.b.p, 4)}.`;
    },
    why: (c) => {
      const k = nums(c.result);
      return `Rachunek dokładny jest możliwy, bo przy ${fmtInt(k.m)} zmianach znamy każdy słupek; dzwon służy do szybkiego sprawdzenia. Bez poprawki wyszłoby z = ${fmtFixed(k.b.zRaw, 2)} i p = ${fmtFixed(k.b.pRaw, 4)}, czyli za mało ostrożnie. Granica ${fmtPct(ALPHA / 2, 1)} z jednej strony to ${fmtInt(CUT)} „gorzej”, nasz wynik ${fmtInt(k.worse)} leży już za nią.`;
    },
    formulas: pValueFormulas,
    emphasize: () => ['ogon', 'p', 'dzwon'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'O kształcie rozkładu i wielkości zmian test nie zakłada nic, liczy się tylko kierunek. Trzy warunki dotyczą zbierania odpowiedzi i są twarde: sam test nie sprawdzi żadnego z nich, więc trzeba je zapewnić w projekcie ankiety (zob. zadania „Znajdź błąd” i „Złam założenie”).',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c.result);
      return `Wśród zmienionych ${fmtInt(k.better)} z ${fmtInt(k.m)} powiedziało „płynniej”: odsetek poprawionych wśród zmienionych = ${fmtInt(k.better)} / ${fmtInt(k.m)} = ${fmtPct(k.share)}. [[Przedział Wilsona]] (Wilson score interval) dla tego odsetka sięga od ${fmtPct(k.w.lower)} do ${fmtPct(k.w.upper)} (zob. 6.6). Wśród wszystkich testerów: ${fmtInt(k.better)} / ${fmtInt(k.total)} = ${fmtPct(k.better / k.total)} „płynniej” i ${fmtInt(k.same)} / ${fmtInt(k.total)} = ${fmtPct(k.same / k.total)} „bez różnicy”.`;
    },
    why: (c) => {
      const k = nums(c.result);
      return `Wartość p mówi, że kierunek nie jest przypadkiem; odsetek mówi, jak wyraźna jest przewaga. Przedział nie obejmuje ${fmtPct(HALF)} (pół na pół), ale jest szeroki: ${fmtInt(k.m)} zmian to niewiele. Testerów bez różnicy raportujemy osobno, a nie dopisujemy do żadnej strony.`;
    },
    formulas: effectFormulas,
    emphasize: () => ['przedzial', 'odsetek', 'plynniej'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c.result);
      return `Zamiast rachunku losujemy: ${fmtInt(sim.values.length)} razy bierzemy ${fmtInt(k.m)} zmienionych testerów, każdy z szansą ${fmtNum(HALF, 1)} na „gorzej”, i liczymy „gorzej”. Wyników co najmniej tak skrajnych (${fmtInt(k.small)} lub mniej albo ${fmtInt(k.m - k.small)} lub więcej) było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtFixed(sim.pValue, 4)}; rachunek dał ${fmtFixed(k.p, 4)}.`;
    },
    why: 'To ten sam test: symulacja jest wolniejsza, ale nie potrzebuje wzoru na rozkład dwumianowy. Zgodność z rachunkiem pokazuje, że rachunek niczego nie ukrywał.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź i miejsce wśród testów par',
    what: (c) => {
      const k = nums(c.result);
      return `Przewaga „płynniej” jest większa, niż dałby przypadek: ${fmtInt(k.better)} z ${fmtInt(k.m)} zmienionych testerów (${fmtPct(k.share)}, przedział Wilsona ${fmtPct(k.w.lower)} … ${fmtPct(k.w.upper)}), p = ${fmtP(k.p)}. Gdy mamy milisekundy, znaki marnują informację: na ${fmtInt(N_PLAYERS)} graczach z 8.C1 test znaków jest najsłabszy z trzech testów par: znaki dają p = ${fmtFixed(MS_BASE.pSign, 4)}, [[test Wilcoxona dla par|Wilcoxon]] ${fmtFixed(MS_BASE.pWilcoxon, 4)}, [[test t dla par|test t]] ${fmtFixed(MS_BASE.pT, 4)} (odczyt na scenie).`;
    },
    why: 'Test znaków wybieramy, gdy dane mają tylko kierunek albo gdy wielkości zmian są niewiarygodne. Przy milisekundach znaki wyrzucają wielkości zmian, więc zwykle tracą moc; prostota rachunku nie jest powodem.',
    formulas: (c) => [pFormula(c)],
    emphasize: () => ['wynik', 'porownanie'],
  },
];

export default buildTestCard<Data>({
  id: '8.C3',
  title: `${wordsTesters(N_BETTER)} ${verbFor(N_BETTER, 'mówi', 'mówią', 'mówi')} „płynniej”, ${fmtInt(N_WORSE)} „gorzej” — wystarczy?`,
  cardName: 'test znaków dla par',
  level: 'pogłębienie',
  requires: ['8.C0'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c.result);
    return `Po buildzie ${BUILDS[1]} każdy z ${fmtInt(k.total)} testerów zagrał w Arenie na starym i na nowym buildzie i odpowiedział jednym słowem: **płynniej / gorzej / bez różnicy**. Wynik: **${fmtInt(k.better)} / ${fmtInt(k.worse)} / ${fmtInt(k.same)}**. Nie ma tu milisekund, jest tylko kierunek zmiany u każdego testera. Czy przewaga „płynniej” jest większa, niż dałby przypadek?`;
  },
  data: (env) => lessonData(env.rng(STREAM_DATA)),
  test: pairedSign,
  card: {
    pytanie: 'przewaga kierunku?',
    dane: (c) => wordsTesters(nums(c.result).total),
    miara: (c) => `gorzej = ${fmtInt(nums(c.result).worse)} z ${fmtInt(nums(c.result).m)}`,
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'p-wartosc' },
    efekt: (c) => {
      const k = nums(c.result);
      return `${fmtPct(k.share)}, ${fmtPct(k.w.lower)}–${fmtPct(k.w.upper)}`;
    },
  },
  nullDist: NULL_DIST(N_CHANGED),
  simulation: {
    kind: 'permutation',
    name: 'losowanie „gorzej” po pół na pół',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => {
      const m = countDirections(d.diffs).better + countDirections(d.diffs).worse;
      return (rng) => {
        let worse = 0;
        for (let i = 0; i < m; i++) if (rng.bool(HALF)) worse++;
        return worse;
      };
    }),
    axis: { domain: [-0.5, N_CHANGED + 0.5], title: 'gorzej' },
    center: N_CHANGED / 2,
    lead: `Losujemy kolejne zestawy ${fmtInt(N_CHANGED)} zmienionych testerów, każdy po pół na pół „płynniej” albo „gorzej”, i liczymy „gorzej”: histogram rośnie.`,
    unit: ['losowanie', 'losowania', 'losowań'],
  },
  assumptions: [
    { short: 'testerzy niezależni', text: 'testerzy są niezależni: nie rozmawiali przed odpowiedzią (zadanie „złam założenie”);' },
    { short: 'prawdziwa para', text: 'para jest prawdziwa: ten sam tester oceniał oba buildy;' },
    { short: 'ślepa kolejność', text: 'kolejność buildów jest losowana, a tester nie wie, który jest nowy (inaczej zgaduje kierunek z oczekiwań).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('odpowiedz')
      ? 'Górny pas: testerzy; środkowy: te same testy par na graczach w ms; dolny: świat bez efektu.'
      : c.reached('swiat')
        ? 'Górny pas: testerzy i kierunki; środkowy: udział poprawionych; dolny: świat bez efektu.'
        : 'Każdy kafelek to jeden tester; strzałka mówi, w którą stronę według niego zmieniła się płynność.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
