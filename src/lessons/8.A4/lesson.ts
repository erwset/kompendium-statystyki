/**
 * LEKCJA 8.A4 „Test Wilcoxona rangowanych znaków” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.A4.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct, fmtSigned, verbFor } from '../../engine/format';
import {
  buildTestCard,
  drawPerData,
  formula,
  normalTwoSidedP,
  stepOf,
  term,
  type CardCtx,
  type CardStep,
  type DiscreteNull,
} from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { oneSampleTTest, signTest } from '../../stats/htest';
import {
  N,
  REFERENCE_MS,
  RESAMPLES,
  byRank,
  lessonData,
  meanOf,
  normalApprox,
  nullPmf,
  pseudomedian,
  rankRows,
  rankSums,
  sampleSd,
  sessionMs,
  signFlipDraw,
  smallArrangements,
  walshAverages,
  wilcoxon,
  type Data,
  type RankRow,
} from './model';
import { middleBand, topBand } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const NORM_LABEL = `norma ${fmtNum(REFERENCE_MS, 1)} ms`;
const SIGN = signTest(lessonData().deviations, 0);
const TTEST = oneSampleTTest(lessonData().deviations, 0);
const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;
const signedRank = (r: RankRow): string => `${r.dev < 0 ? '−' : '+'}${fmtNum(r.rank, 0)}`;

/** Liczby kroków z wyniku testu i z danych (wszystko liczone, nic wpisane). */
export function nums(c: C) {
  const devs = c.data.deviations;
  const r = c.result;
  const wMinus = stepOf(r, 'wMinus');
  const wPlus = stepOf(r, 'wPlus');
  const n = stepOf(r, 'n');
  const all = 2 ** n;
  const small = smallArrangements(n, wMinus);
  const normal = normalApprox(n, wMinus);
  return { devs, r, wMinus, wPlus, n, total: wMinus + wPlus, all, small, normal, pm: pseudomedian(devs), mean: meanOf(devs), p: r.pValue };
}

const compareLabels = (): { sign: string; t: string } => ({
  sign: `test znaków: ${fmtInt(stepOf(SIGN, 'above'))} z ${fmtInt(stepOf(SIGN, 'n'))} powyżej normy, p = ${fmtP(SIGN.pValue)}`,
  t: `test t: p = ${fmtP(TTEST.pValue)}`,
});

// ───────────────────────────── wzory ─────────────────────────────

const sumFormulas = (c: C): LiveFormula[] => {
  const { devs, wMinus, wPlus, n, total } = nums(c);
  const neg = byRank(rankRows(devs)).filter((r) => r.dev < 0);
  const expr: LiveFormula['expr'] = [];
  neg.forEach((r, i) => {
    if (i > 0) expr.push('+');
    expr.push(term(`ranga sesji ${fmtFixed(r.dev, 1)} ms`, r.rank, 0, 'kafelek'));
  });
  return [
    formula(term('suma rang ujemnych', wMinus, 0, 'kafelek'), expr),
    formula(term('wszystkie rangi razem', total, 0), [term('liczba sesji', n, 0), '×', term('liczba sesji plus jeden', n + 1, 0), '/', term('dwa', 2, 0)]),
    formula(term('suma rang dodatnich', wPlus, 0), [term('wszystkie rangi razem', total, 0), '−', term('suma rang ujemnych', wMinus, 0, 'kafelek')]),
    formula(term('środek, gdy nic się nie zmieniło', total / 2, 1), [term('wszystkie rangi razem', total, 0), '/', term('dwa', 2, 0)]),
  ];
};

const rankFormulas = (c: C): LiveFormula[] => {
  const sorted = byRank(rankRows(c.data.deviations));
  const pick = [sorted[0], sorted[sorted.length - 1]];
  return pick.map((r) =>
    formula(term(`ranga odległości ${fmtFixed(r.dist, 1)} ms`, r.rank, 0, 'kafelek'), [term('liczba mniejszych odległości', r.rank - 1, 0), '+', term('jeden', 1, 0)]),
  );
};

const pFormula = (c: C): LiveFormula => {
  const { small, all, p } = nums(c);
  return formula(term('wartość p', p, 3, 'p'), ['2', '×', term('układy z sumą nie większą niż nasza', small.length, 0, 'uklady'), '/', term('wszystkie układy znaków', all, 0)], 'Mnożymy przez 2, bo skrajne układy leżą po obu stronach: sumy małe i sumy duże.');
};

const pseudoFormulas = (c: C): LiveFormula[] => {
  const { devs, pm, n } = nums(c);
  const pairs = (n * (n + 1)) / 2;
  const mid = (pairs + 1) / 2;
  return [
    formula(term('liczba średnich z par', pairs, 0), [term('liczba sesji', n, 0), '×', term('liczba sesji plus jeden', n + 1, 0), '/', term('dwa', 2, 0)]),
    formula(term('numer środkowej średniej', mid, 0), ['(', term('liczba średnich z par', pairs, 0), '+', term('jeden', 1, 0), ')', '/', term('dwa', 2, 0)]),
    formula(term('pseudomediana', pm, 2, 'efekt'), [term('środkowa średnia z par po uporządkowaniu', walshAverages(devs)[mid - 1], 2)]),
    formula(term('typowy czas sesji', REFERENCE_MS + pm, 2), [term('norma', REFERENCE_MS, 1, 'norma'), '+', term('pseudomediana', pm, 2, 'efekt')]),
  ];
};

const simFormulas = (c: C): LiveFormula[] => {
  const { n, wMinus, normal } = nums(c);
  const out: LiveFormula[] = [];
  if (c.sim) out.push(formula(term('wartość p z losowania znaków', c.sim.pValue, 4, 'symulacja'), [term('skrajne wyniki plus jeden', c.sim.extreme + 1, 0), '/', term('wszystkie losowania plus jeden', c.sim.values.length + 1, 0)]));
  out.push(
    formula(term('środek sumy', normal.mean, 1), [term('liczba sesji', n, 0), '×', term('liczba sesji plus jeden', n + 1, 0), '/', term('cztery', 4, 0)]),
    formula(term('rozrzut sumy', normal.sd, 2), ['pierwiastek z (', term('liczba sesji', n, 0), '×', term('liczba sesji plus jeden', n + 1, 0), '×', term('dwa razy liczba sesji plus jeden', 2 * n + 1, 0), '/', term('dwadzieścia cztery', 24, 0), ')']),
    formula(term('z', normal.z, 2), ['(', term('suma rang ujemnych', wMinus, 0), '−', term('środek sumy', normal.mean, 1), ')', '/', term('rozrzut sumy', normal.sd, 2)]),
    formula(term('wartość p z dzwonu', normalTwoSidedP(normal.z), 3), [term('pole obu ogonów dzwonu poza z', normalTwoSidedP(normal.z), 3)]),
  );
  return out;
};

// ───────────────────────────── predykcja w kroku 4 ─────────────────────────────

const PREDICT_SETS = '8.A4-p-uklady';
const SETS_ANSWER = smallArrangements(N, rankSums(lessonData().deviations).wMinus).length;
const SETS_LIMIT = rankSums(lessonData().deviations).wMinus;
const SETS_SINGLE = smallArrangements(N, SETS_LIMIT).filter((s) => s.length === 1).map((s) => s[0]);
const SETS_PAIRS = fmtList(
  smallArrangements(N, SETS_LIMIT).filter((s) => s.length === 2).map((s) => s.join(' i ')),
  'albo',
);
const SETS_BY_SIZE = [0, 1, 2].map((k) => smallArrangements(N, SETS_LIMIT).filter((s) => s.length === k).length);

const predictSets: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SETS,
  title: 'ile układów ma małą sumę',
  prompt: `Przy ${fmtInt(N)} rangach jest ${fmtInt(2 ** N)} równie możliwych układów znaków („+” albo „−” przy każdej randze). **Ile z nich daje sumę rang ujemnych ${fmtInt(SETS_LIMIT)} lub mniej?** Wpisz liczbę.`,
  input: { type: 'number', min: 0, max: 100, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Policz układy po kolei: najpierw bez żadnego minusa, potem z jednym minusem, potem z dwoma.',
    `Jeden minus można dać przy randze ${fmtList(SETS_SINGLE.map((r) => fmtInt(r)), 'albo')}. Dwa minusy dają sumę nie większą niż ${fmtInt(SETS_LIMIT)} tylko przy bardzo małych rangach.`,
    `Bez minusów: ${fmtCount(SETS_BY_SIZE[0], 'układ', 'układy', 'układów')}. Z jednym minusem: ${fmtCount(SETS_BY_SIZE[1], 'układ', 'układy', 'układów')}. Z dwoma: ${fmtCount(SETS_BY_SIZE[2], 'układ', 'układy', 'układów')} (rangi ${SETS_PAIRS}). Razem ${fmtInt(SETS_BY_SIZE[0])} + ${fmtInt(SETS_BY_SIZE[1])} + ${fmtInt(SETS_BY_SIZE[2])} = ${fmtInt(SETS_ANSWER)}.`,
  ],
  explanation: 'Rozkład zerowy liczymy dokładnie: wypisujemy wszystkie układy znaków i liczymy te, w których suma rang ujemnych jest mała.',
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const byOne = SETS_BY_SIZE[1];
    const verdict = a === SETS_ANSWER ? 'trafione' : Math.abs(a - SETS_ANSWER) <= 2 && a !== SETS_BY_SIZE[0] && a !== byOne ? 'blisko' : 'daleko';
    const comment =
      a === SETS_BY_SIZE[0]
        ? 'To jedyny układ bez żadnego minusa. Małą sumę dają też układy z jednym i z dwoma minusami przy małych rangach.'
        : a === byOne
          ? 'Tyle jest układów z jednym minusem. Dochodzi jeszcze układ bez minusów i układy z dwoma minusami.'
          : a === SETS_ANSWER
            ? 'Dokładnie: wszystkie zestawy rang z minusem wypisane na scenie.'
            : 'Zestawów rang z minusem, których suma nie przekracza granicy, jest tyle, ile wypisano na scenie — policz je po kolei.';
    return { truthText: fmtInt(SETS_ANSWER), verdict, comment };
  },
  samples: { correct: SETS_ANSWER, wrong: SETS_BY_SIZE[0] },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const { devs } = nums(c);
      const slower = devs.filter((d) => d > 0).length;
      const faster = devs.filter((d) => d < 0).length;
      const big = Math.max(...devs);
      return `Z każdej sesji robimy jedną liczbę: odchylenie od normy = czas sesji − norma, na przykład ${fmtNum(sessionMs(devs[0]), 1)} − ${fmtNum(REFERENCE_MS, 1)} = ${fmtNum(devs[0], 1)} ms. Wolniejszych od normy ${verbFor(slower, 'jest', 'są', 'jest')} ${fmtCount(slower, 'sesja', 'sesje', 'sesji')} (pomarańczowe klocki), szybszych ${fmtInt(faster)} (niebieskie). Największe odchylenie, ${fmtFixed(big, 1)} ms, stoi za przerwą osi. Pod spodem wcześniejsze wyniki na tych samych sesjach.`;
    },
    why: (c) => `Test znaków liczy tylko plusy i minusy, więc wyrzucił wielkość odchyleń. Test t uwierzył każdej wielkości: jego odchylenie (${ms(sampleSd(nums(c).devs))}) napuchło przez jedną sesję. Szukamy czegoś pośrodku.`,
    formulas: (c) => {
      const { devs } = nums(c);
      const big = Math.max(...devs);
      return [
        formula(term('odchylenie pierwszej sesji', devs[0], 1, 'sesja'), [term('czas sesji', sessionMs(devs[0]), 1), '−', term('norma', REFERENCE_MS, 1, 'norma')]),
        formula(term('odchylenie najwolniejszej sesji', big, 1, 'sesja'), [term('czas sesji', sessionMs(big), 1), '−', term('norma', REFERENCE_MS, 1, 'norma')]),
      ];
    },
    emphasize: () => ['sesja', 'norma'],
  },
  {
    id: 'rangi',
    stage: 'miara',
    title: 'Rangi ze znakiem',
    what: (c) => {
      const sorted = byRank(rankRows(nums(c).devs));
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      return `Układamy odchylenia według odległości od normy, nie patrząc na znak: od najmniejszej (${fmtFixed(first.dist, 1)} ms, [[ranga]] ${fmtNum(first.rank, 0)}) do największej (${fmtFixed(last.dist, 1)} ms, ranga ${fmtNum(last.rank, 0)}). Potem do rangi wraca znak odchylenia. Wychodzi [[ranga ze znakiem]] (signed rank): sesja ${fmtSigned(first.dev, 1)} ms ma rangę ${signedRank(first)}, sesja ${fmtSigned(last.dev, 1)} ms rangę ${signedRank(last)}. Test, który liczy na takich rangach, nazywa się [[test Wilcoxona rangowanych znaków]] (Wilcoxon signed-rank test).`;
    },
    why: 'Ranga pamięta, że odchylenie jest duże, ale nie pozwala mu ważyć dowolnie dużo: najdalsza sesja to „tylko” ostatnie miejsce w szeregu, bez względu na to, czy leży tuż za poprzednią, czy bardzo daleko. Większe odchylenie nadal waży więcej niż mniejsze (ma wyższą rangę), czego test znaków nie robi.',
    formulas: rankFormulas,
    animate: {
      duration: 3.5,
      lead: 'Sesje ustawiają się według odległości od normy; słupki wyrównują się w kafelki z rangą.',
      frame: (prev, _next, t) => [
        ...topBand(prev.data.deviations, NORM_LABEL, { marks: false }),
        ...middleBand(prev.data.deviations, nums(prev).wMinus, { ranks: false, sum: false, sets: false, anim: t, compare: compareLabels() }),
      ],
    },
    emphasize: () => ['kafelek'],
  },
  {
    id: 'suma',
    stage: 'miara',
    title: 'Miara testowa: suma rang ujemnych',
    what: (c) => {
      const { devs, wMinus, wPlus, n, total } = nums(c);
      const neg = byRank(rankRows(devs)).filter((r) => r.dev < 0).map((r) => fmtNum(r.rank, 0));
      return `Dodajemy rangi z minusem: suma rang ujemnych = ${neg.join(' + ')} = ${fmtNum(wMinus, 0)}. Rangi z plusem dają ${fmtNum(total, 0)} − ${fmtNum(wMinus, 0)} = ${fmtNum(wPlus, 0)}, bo wszystkie rangi razem to liczba sesji × (liczba sesji + 1) / 2 = ${fmtInt(n)} × ${fmtInt(n + 1)} / 2 = ${fmtNum(total, 0)}.`;
    },
    why: (c) => {
      const { total, wMinus } = nums(c);
      return `Gdy Hol się nie zmienił, minusy i plusy rozkładają się po równo, więc obie sumy powinny leżeć blisko połowy z ${fmtNum(total, 0)}, czyli ${fmtNum(total / 2, 1)}. Nasza suma ujemnych (${fmtNum(wMinus, 0)}) jest daleko od tego środka; pytanie, jak daleko jest „za daleko”, zadaje następny krok.`;
    },
    formulas: sumFormulas,
    emphasize: () => ['kafelek'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu i wartość p',
    predict: predictSets,
    what: (c) => {
      const { n, all, small, wMinus, total, p } = nums(c);
      return `Gdyby odchylenia leżały symetrycznie wokół normy, każda ranga dostawałaby znak „+” albo „−” z szansą ${fmtPct(1 / 2)}, niezależnie od pozostałych (zob. 2.8). Dla ${fmtInt(n)} rang to 2 do potęgi ${fmtInt(n)} = ${fmtInt(all)} równie możliwych układów znaków. Sumę rang ujemnych ${fmtNum(wMinus, 0)} lub mniej daje ich dokładnie ${fmtInt(small.length)}; na scenie wypisano je jako zestawy rang z minusem (zestaw pusty znaczy, że żadna ranga nie ma minusa). Tyle samo układów leży po drugiej stronie, przy sumie ${fmtNum(total - wMinus, 0)} lub większej, więc [[wartość p]] = 2 × ${fmtInt(small.length)} / ${fmtInt(all)} = ${fmtP(p)}.`;
    },
    why: (c) => `Rozkład zerowy liczymy dokładnie, wypisując wszystkie możliwości: bez wzoru i bez losowania. Wartość p mówi, że świat bez efektu daje tak skrajny wynik w ${fmtPct(nums(c).p, 1)} układów; to nie jest szansa, że efekt istnieje.`,
    formulas: (c) => [pFormula(c)],
    emphasize: () => ['uklady', 'wynik', 'p', 'ogon'],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu: pseudomediana',
    what: (c) => {
      const { n, pm, mean } = nums(c);
      const pairs = (n * (n + 1)) / 2;
      return `Wielkość efektu bierzemy z tej samej logiki co test: [[pseudomediana]] (pseudomedian) to mediana średnich ze wszystkich par odchyleń, także pary „sesja sama ze sobą”. Dla ${fmtInt(n)} odchyleń takich średnich jest ${fmtInt(n)} × ${fmtInt(n + 1)} / 2 = ${fmtInt(pairs)}; środkowa z nich to ${ms(pm)}. Typowa sesja ma więc ok. ${fmtFixed(REFERENCE_MS, 1)} + ${fmtFixed(pm, 2)} = ${fmtFixed(REFERENCE_MS + pm, 2)} ms. Średnia odchyleń (${ms(mean)}) jest zawyżona przez jedną sesję.`;
    },
    why: 'Test i wielkość efektu odpowiadają na to samo pytanie tym samym sposobem, więc obie są odporne na jedną skrajną sesję. Średnia zostaje tylko dla porównania.',
    formulas: pseudoFormulas,
    emphasize: () => ['efekt'],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia', why: (c) => `Symetrii nie da się udowodnić na ${fmtCountCase(nums(c).n, 'sesji', 'sesjach')}, a jedna sesja leży daleko po prawej. Dlatego wynik czytamy ostrożnie: „typowa sesja jest wolniejsza o około tyle”, nie „mediana wzrosła o dokładnie tyle”. Skutki złamania symetrii pokazuje pułapka 1.` },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const { n, wMinus, total, normal, p } = nums(c);
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Układy znaków można też losować: ${fmtInt(sim.values.length)} razy dajemy każdej randze losowy znak, liczymy sumę rang ujemnych i sprawdzamy, jak często wypada ${fmtNum(wMinus, 0)} lub mniej albo ${fmtNum(total - wMinus, 0)} lub więcej. W tym losowaniu: ${fmtInt(sim.extreme)} razy, czyli ${fmtPct(sim.extreme / sim.values.length, 2)} układów; rachunek dokładny daje ${fmtPct(p, 2)}. (Na histogramie każdą sumę rozmywamy o mniej niż pół jednostki, tylko dla gładkości wykresu.) Przy wielu sesjach dzwon zastępuje wypisywanie i losowanie: środek = ${fmtInt(n)} × ${fmtInt(n + 1)} / 4 = ${fmtNum(normal.mean, 1)}, rozrzut = ${fmtFixed(normal.sd, 2)}, z = (${fmtNum(wMinus, 0)} − ${fmtNum(normal.mean, 1)}) / ${fmtFixed(normal.sd, 2)} = ${fmtFixed(normal.z, 2)}, p z dzwonu = ${fmtP(normalTwoSidedP(normal.z))}.`;
    },
    why: (c) => `Trzy drogi do tego samego p: wypisanie układów, losowanie znaków i dzwon. Przy ${fmtCountCase(nums(c).n, 'sesji', 'sesjach')} rachunek dokładny jest łatwy, przy setkach sesji przybliżenie dzwonem jest już bardzo dobre.`,
    formulas: simFormulas,
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const { pm, p } = nums(c);
      return `Hol po aktualizacji jest wolniejszy, typowo o ok. ${fmtNum(pm, 0)} ms (pseudomediana ${ms(pm)}, p = ${fmtP(p)}). Test znaków był za słaby (p = ${fmtP(SIGN.pValue)}), test t rozbity przez jedną sesję (p = ${fmtP(TTEST.pValue)}). Sesję ${fmtNum(sessionMs(Math.max(...c.data.deviations)), 1)} ms i tak trzeba obejrzeć osobno (zob. 1.6): rangi ją wyciszyły, ale nie wyjaśniły.`;
    },
    why: 'Test Wilcoxona leży między testem znaków, który wyrzuca wielkości odchyleń, a testem t, który wierzy każdej z nich. Bierze z wielkości tyle, ile da się wziąć bez ryzyka, że jedna sesja zdecyduje. Ceną jest założenie o symetrii.',
    formulas: (c) => [pFormula(c)],
    emphasize: () => ['wynik', 'efekt'],
  },
];

// ───────────────────────────── karta ─────────────────────────────

const nullDist: DiscreteNull = {
  kind: 'discrete',
  name: (r) => `rozkład sumy rang ujemnych (${fmtInt(2 ** stepOf(r, 'n'))} układów znaków)`,
  short: (r) => fmtCount(2 ** stepOf(r, 'n'), 'układ', 'układy', 'układów'),
  axisTitle: 'suma rang ujemnych',
  statLabel: 'suma',
  observed: (r) => stepOf(r, 'wMinus'),
  tails: 'two-sided',
  center: N * (N + 1) / 4,
  digits: 0,
  pmf: (r) => nullPmf(stepOf(r, 'n')),
};

export default buildTestCard<Data>({
  id: '8.A4',
  title: 'Jak wykorzystać wielkość odchyleń i nie dać się jednej skrajnej sesji?',
  cardName: 'Wilcoxon',
  level: 'pogłębienie',
  requires: ['8.A3'],
  defaultSeed: 1,
  question: (c) => {
    const { devs, mean } = nums(c);
    const slower = devs.filter((d) => d > 0);
    const sortedSlower = [...slower].sort((a, b) => a - b);
    const typical = sortedSlower[Math.floor(sortedSlower.length / 2)];
    return `Po aktualizacji sterownika cieni zmierzono **${fmtCount(devs.length, 'sesję', 'sesje', 'sesji')}** Holu (średni sprzęt, [[wartość odniesienia]]: norma **${fmtNum(REFERENCE_MS, 1)} ms**). Średnio sesje są o ${ms(mean, 1)} wolniejsze, ale jedna z nich (**${fmtNum(sessionMs(Math.max(...devs)), 1)} ms**) miała serię przycięć. Test znaków daje p = ${fmtP(SIGN.pValue)}, [[test t]] p = ${fmtP(TTEST.pValue)}: oba „nic”. A przecież ${fmtInt(slower.length)} z ${fmtInt(devs.length)} sesji jest wolniejszych od normy, zwykle o ok. ${fmtNum(typical, 0)} ms. Jak wykorzystać wielkość odchyleń, nie dając się jednej sesji ${fmtNum(sessionMs(Math.max(...devs)), 1)} ms?`;
  },
  data: () => lessonData(),
  test: wilcoxon,
  card: {
    pytanie: 'Hol wolniejszy?',
    dane: (c) => fmtCount(c.data.deviations.length, 'sesja', 'sesje', 'sesji'),
    miara: (c) => `suma minusów = ${fmtNum(stepOf(c.result, 'wMinus'), 0)}`,
    efekt: (c) => `pseudomed. ${fmtSigned(nums(c).pm, 2)} ms`,
  },
  nullDist,
  simulation: {
    kind: 'permutation',
    name: 'losowanie znaków przy rangach',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => signFlipDraw(rankRows(d.deviations).map((r) => r.rank))),
    observed: (_d, r) => stepOf(r, 'wMinus') + 0.5,
    axis: 'null',
    tails: 'two-sided',
    center: N * (N + 1) / 4,
    lead: 'Dajemy każdej randze losowy znak i liczymy sumę rang ujemnych od nowa — histogram rośnie na tle słupków rachunku dokładnego.',
    unit: ['układ', 'układy', 'układów'],
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja, nie klatka (zob. 7.1);' },
    { short: 'odchylenia symetryczne', text: '**odchylenia są symetryczne** wokół swojego środka — tylko wtedy test dotyczy mediany; przy długim ogonie w prawo pyta o pseudomedianę, która leży nad medianą (pułapka 1);' },
    { short: 'wartości ciągłe', text: 'wartości są ciągłe: odchylenia równe zero usuwamy, a remisom w odległości dajemy średnią rangę (wtedy programy, np. scipy, liczą zwykle wartość p z dzwonu).' },
  ],
  steps,
  scene: (c) => {
    const devs = c.data.deviations;
    return [
      ...topBand(devs, NORM_LABEL, { marks: c.reached('efekt') }),
      ...middleBand(devs, nums(c).wMinus, { ranks: c.reached('rangi'), sum: c.reached('suma'), sets: c.reached('swiat'), compare: compareLabels() }),
    ];
  },
  caption: (c) =>
    c.reached('swiat') ? 'Górny pas: odchylenia sesji; środkowy: rangi ze znakiem; dolny: świat bez efektu.' : c.reached('rangi') ? 'Kafelek to sesja: kolor mówi o znaku, liczba o miejscu w szeregu odległości.' : 'Klocek to jedna sesja Holu: jej odchylenie od normy.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
