/**
 * LEKCJA 8.D7 „Test Q Cochrana” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.D7.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtSigned, plural } from '../../engine/format';
import { buildTestCard, chi2Null, drawPerData, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import { cochranQ } from '../../stats/htest';
import {
  BUILDS, K, RESAMPLES, exactQ, drawShuffledQ, holmAdjusted, isVariable, lessonData, pairResults, qParts, tableChi, variableIndexes, type Data, type ExactQ,
} from './model';
import { keyImage, shuffleFrame, testers } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const PREDICT_WHO = '8.D7-p-kto';

const exactMemo = new WeakMap<object, ExactQ>();
const exactOf = (d: Data): ExactQ => {
  let e = exactMemo.get(d);
  if (!e) {
    e = exactQ(d.rows);
    exactMemo.set(d, e);
  }
  return e;
};

const binom = (k: number, r: number): number => {
  let out = 1;
  for (let i = 1; i <= r; i++) out = (out * (k - r + i)) / i;
  return Math.round(out);
};

const build = (j: number): string => `build ${BUILDS[j]}`;
/** Miejscownik i dopełniacz: „w buildzie 1.5”, „od buildu 1.5”. */
const buildLoc = (j: number): string => `buildzie ${BUILDS[j]}`;
const buildGen = (j: number): string => `buildu ${BUILDS[j]}`;
const pairName = (a: number, b: number): string => `${build(a)} – ${build(b)}`;

/** Liczby kroków tak, jak je pokazujemy (z danych i z wyniku testu). */
export function nums(c: C) {
  const rows = c.data.rows;
  const q = qParts(rows);
  const n = rows.length;
  const varIdx = variableIndexes(rows);
  const constIdx = rows.map((_, i) => i).filter((i) => !isVariable(rows[i]));
  const m = varIdx.length;
  const always = q.R.filter((r) => r === K).length;
  const never = q.R.filter((r) => r === 0).length;
  const vq = qParts(varIdx.map((i) => rows[i]));
  const ex = exactOf(c.data);
  const table = tableChi(q.C, n);
  const pairs = pairResults(rows);
  const holm = holmAdjusted(pairs.map((p) => p.p));
  const smallest = Math.min(...pairs.map((p) => p.p));
  // grupy testerów o tej samej liczbie przycięć (od największej, bez zera) do wzoru na sumę kwadratów sum wierszy
  const groups = Array.from({ length: K }, (_, i) => K - i)
    .map((r) => ({ r, count: q.R.filter((x) => x === r).length }))
    .filter((g) => g.count > 0);
  const waysList = varIdx.map((i) => binom(K, q.R[i]));
  const pct = q.C.map((x) => x / n);
  return {
    q, n, m, always, never, vq, ex, table, pairs, holm, smallest, groups, waysList, pct,
    constFirst: constIdx.length > 0 ? constIdx[0] + 1 : 0,
    constLast: constIdx.length > 0 ? constIdx[constIdx.length - 1] + 1 : 0,
    p: c.result.pValue,
    df: c.result.df ?? K - 1,
    maxQ: ex.dist.length > 0 ? ex.dist[ex.dist.length - 1].q : NaN,
    firstLast: (pct[K - 1] - pct[0]) * 100,
  };
}

// ───────────────────────────── wzory ─────────────────────────────

const pctTerm = (label: string, x: number, tag?: string): FormulaTerm => ({ label, value: x, text: fmtPct(x), ...(tag ? { tag } : {}) });

function dataFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const total = formula(term('wszystkie przycięcia', k.q.N, 0, 'suma'), k.q.C.flatMap((x, j) => [...(j > 0 ? ['+'] : []), term(`przycięcia w ${buildLoc(j)}`, x, 0, 'suma')]), 'Suma wszystkich kafli pomarańczowych w tabeli.');
  const shares = k.q.C.map((x, j) => formula(pctTerm(`odsetek w ${buildLoc(j)}`, k.pct[j], 'suma'), [term(`przycięcia w ${buildLoc(j)}`, x, 0, 'suma'), '/', term('testerzy', k.n, 0)]));
  return [total, ...shares];
}

function variableFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const v = k.vq;
  return [
    formula(term('testerzy zmienni', k.m, 0), [term('wszyscy testerzy', k.n, 0), '−', term('testerzy „zawsze tak”', k.always, 0), '−', term('testerzy „zawsze nie”', k.never, 0)], 'Tylko oni mają odpowiedzi różne w różnych buildach.'),
    formula(term('rozrzut sum kolumn, tylko zmienni', v.spread, 0), [term('liczba buildów', K, 0), '×', term('suma kwadratów sum kolumn, tylko zmienni', v.sumC2, 0), '−', term('wszystkie przycięcia do kwadratu, tylko zmienni', v.N * v.N, 0)]),
    formula(term('mianownik, tylko zmienni', v.denominator, 0), [term('liczba buildów', K, 0), '×', term('wszystkie przycięcia, tylko zmienni', v.N, 0), '−', term('suma kwadratów sum wierszy, tylko zmienni', v.sumR2, 0)]),
    formula(term('miara testowa, tylko zmienni', v.Q, 2, 'q'), [term('(liczba buildów − 1)', K - 1, 0), '×', term('rozrzut sum kolumn, tylko zmienni', v.spread, 0), '/', term('mianownik, tylko zmienni', v.denominator, 0)], 'Wychodzi tyle samo co ze wszystkich wierszy: wiersze ze stałą odpowiedzią nie zmieniają ani licznika, ani mianownika.'),
  ];
}

function qFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const q = k.q;
  const sqCols = q.C.map((x, j) => term(`suma kolumny ${build(j)} do kwadratu`, x * x, 0, 'suma'));
  const sqRows = k.groups.flatMap((g, i) => [...(i > 0 ? ['+'] : []), term(`testerzy z ${fmtInt(g.r)} ${plural(g.r, 'przyciętym buildem', 'przyciętymi buildami', 'przyciętymi buildami')}`, g.count, 0), '×', term(`${fmtInt(g.r)} do kwadratu`, g.r * g.r, 0)]);
  return [
    formula(term('suma kwadratów sum kolumn', q.sumC2, 0), sqCols.flatMap((t, j) => (j > 0 ? ['+', t] : [t])), 'Duże różnice między kolumnami robią tę sumę większą.'),
    formula(term('suma kwadratów sum wierszy', q.sumR2, 0), sqRows, 'Testerzy bez żadnego przycięcia dokładają zero.'),
    formula(term('rozrzut sum kolumn', q.spread, 0, 'q'), [term('liczba buildów', K, 0), '×', term('suma kwadratów sum kolumn', q.sumC2, 0), '−', term('wszystkie przycięcia do kwadratu', q.N * q.N, 0)], `Gdyby wszystkie kolumny miały tyle samo przycięć, wyszłoby ${fmtInt(0)}.`),
    formula(term('licznik', q.numerator, 0, 'q'), [term('(liczba buildów − 1)', K - 1, 0), '×', term('rozrzut sum kolumn', q.spread, 0)]),
    formula(term('mianownik (szum)', q.denominator, 0), [term('liczba buildów', K, 0), '×', term('wszystkie przycięcia', q.N, 0), '−', term('suma kwadratów sum wierszy', q.sumR2, 0)], 'Każdy tester dokłada: liczba jego przycięć × liczba jego buildów bez przycięcia.'),
    formula(term('Q', q.Q, 2, 'q'), [term('licznik', q.numerator, 0, 'q'), '/', term('mianownik', q.denominator, 0)]),
  ];
}

function worldFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('wszystkie równie możliwe tabele', k.ex.total, 0), k.waysList.flatMap((w, i) => [...(i > 0 ? ['×'] : []), term('ułożenia jednego zmiennego testera', w, 0)]), 'Każdy zmienny tester może mieć swoje przycięcia w dowolnych buildach.'),
    formula(term('wartość p dokładna', k.ex.p, 4, 'p'), [term('tabele z Q co najmniej tak dużym', k.ex.extreme, 0, 'ogon'), '/', term('wszystkie równie możliwe tabele', k.ex.total, 0)]),
    formula(term('stopnie swobody', k.df, 0), [term('liczba buildów', K, 0), '−', term('jeden', 1, 0)]),
    formula(term('wartość p z chi-kwadrat', k.p, 4, 'p'), [term('pole ogona rozkładu chi-kwadrat za Q', k.p, 4, 'ogon')], 'Przybliżenie gładką krzywą zamiast liczenia tabel.'),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const lo = Math.min(...k.holm.map((_, i) => k.pairs[i].p));
  return [
    formula(term('zmiana odsetka w punktach procentowych', k.firstLast, 0, 'efekt'), [term(`odsetek w ${buildLoc(K - 1)}, w punktach`, k.pct[K - 1] * 100, 0, 'efekt'), '−', term(`odsetek w ${buildLoc(0)}, w punktach`, k.pct[0] * 100, 0, 'efekt')]),
    formula(term('najmniejsze p po poprawce Holma', k.holm[k.pairs.findIndex((p) => p.p === lo)], 5), [term('najmniejsze p pary', lo, 5), '×', term('liczba porównań par', k.pairs.length, 0)], 'Procedura Holma mnoży najmniejsze p przez liczbę porównań.'),
  ];
}

// ───────────────────────────── predykcja przed krokiem „Kto niesie informację” ─────────────────────────────

const L = nums({ data: lessonData(), result: cochranQ(lessonData().rows), reached: () => true } as unknown as C);
const WHO_OPTIONS = [
  { id: 'wszyscy', text: fmtInt(L.n) },
  { id: 'zmienni', text: fmtInt(L.m) },
  { id: 'build', text: fmtInt(L.q.C[0]) },
  { id: 'stali', text: fmtInt(L.always) },
];

const predictWho: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WHO,
  title: 'którzy testerzy mówią o różnicy',
  prompt: 'Buildy mają zmniejszyć liczbę przycięć. **Ilu testerów mówi coś o różnicy między buildami?** Spójrz na siatkę na scenie i wybierz jedną odpowiedź.',
  input: { type: 'choice', options: WHO_OPTIONS },
  hints: [
    'Pomyśl o testerze, który miał przycięcie w każdym buildzie. Czy jego odpowiedzi różnią się między buildami?',
    'Tester „zawsze tak” i tester „zawsze nie” wyglądają tak samo przy każdym buildzie. Szukasz tych, u których odpowiedź zależy od buildu.',
    `Zawsze „tak”: ${fmtInt(L.always)}, zawsze „nie”: ${fmtInt(L.never)}. Zostaje ${fmtInt(L.n)} − ${fmtInt(L.always)} − ${fmtInt(L.never)} = ${fmtInt(L.m)}.`,
  ],
  explanation: `Tester, który zawsze miał przycięcie albo nigdy go nie miał, wygląda tak samo przy każdym buildzie. Informację o różnicy niosą tylko testerzy zmienni: ${fmtInt(L.n)} − ${fmtInt(L.always)} − ${fmtInt(L.never)} = ${fmtInt(L.m)}.`,
  reveal: (answer) => {
    const ok = answer === 'zmienni';
    const comments: Record<string, string> = {
      zmienni: `Dobrze: ${fmtInt(L.m)} testerów ma przycięcia w jednych buildach, a w innych nie. Pozostali odpowiadają tak samo przy każdym buildzie.`,
      wszyscy: `Wszystkich testerów jest ${fmtInt(L.n)}, stąd pokusa. Ale ${fmtInt(L.always)} + ${fmtInt(L.never)} = ${fmtInt(L.always + L.never)} z nich odpowiada tak samo przy każdym buildzie i nie dokłada nic do pytania o różnicę.`,
      build: `${fmtInt(L.q.C[0])} testerów miało przycięcie w ${buildLoc(0)}, ale ${fmtInt(L.always)} z nich miało je też w pozostałych buildach. Taki tester nie mówi nic o różnicy, a do tej grupy trzeba dołączyć zmiennych, którzy przycięcia w ${buildLoc(0)} nie mieli.`,
      stali: `${fmtInt(L.always)} testerów miało przycięcie w każdym buildzie, ale to właśnie ci, którzy nic nie mówią. Liczysz złą grupę: informację niosą ci, którzy mają odpowiedzi mieszane.`,
    };
    return { truthText: fmtInt(L.m), verdict: ok ? 'trafione' : 'daleko', comment: comments[String(answer)] ?? comments.wszyscy };
  },
  samples: { correct: 'zmienni', wrong: 'wszyscy' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe: tabela tester × build',
    what: (c) => {
      const k = nums(c);
      const shares = k.q.C.map((x, j) => `${build(j)} ${fmtInt(x)} z ${fmtInt(k.n)} (${fmtPct(k.pct[j])})`);
      return `${testers(k.n)} przeszło wejście do Tunelu na ${fmtInt(K)} buildach. Każdy wiersz to jeden tester, każda kolumna to build, a pomarańczowy kafel oznacza przycięcie przy wejściu. Przycięcia: ${fmtList(shares)}. Razem ${k.q.C.map((x) => fmtInt(x)).join(' + ')} = ${fmtInt(k.q.N)} przycięć. To [[powtarzane pomiary]] (repeated measures) z odpowiedzią tak/nie: odsetki są sumami kolumn tabeli, a ci sami ludzie stoją w każdej kolumnie. Szary odczyt „inne pytanie”: chi-kwadrat niezależności dla tabeli build × przycięcie wyszedłby ${fmtFixed(k.table.stat, 2)} z p = ${fmtFixed(k.table.p, 3)}, ale liczy ${fmtInt(k.n * K)} przejść tak, jakby to było ${fmtInt(k.n * K)} różnych testerów (zob. 8.D8).`;
    },
    why: () => `Odsetki są te same co w zwykłym porównaniu trzech grup, ale jednostki się powtarzają: skłonność testera do przycięć łączy jego kolumny. W 8.C5 były dwa warunki, tu jest ${fmtInt(K)}.`,
    formulas: dataFormulas,
  },
  {
    id: 'kto',
    stage: 'miara',
    title: 'Kto niesie informację',
    predict: predictWho,
    what: (c) => {
      const k = nums(c);
      return `Wiersze ze stałą odpowiedzią gasną i schodzą za linię: ${testers(k.always)} „zawsze tak” i ${fmtInt(k.never)} „zawsze nie” (od T${fmtInt(k.constFirst)} do T${fmtInt(k.constLast)}). Taki tester wygląda tak samo przy każdym buildzie, więc nie mówi, który build jest lepszy: to odpowiednik par zgodnych z [[test McNemara|testu McNemara]] z 8.C5. Zostaje ${fmtInt(k.n)} − ${fmtInt(k.always)} − ${fmtInt(k.never)} = ${fmtInt(k.m)} testerów zmiennych, czyli odpowiednik [[pary niezgodne|par niezgodnych]] (discordant pairs).`;
    },
    why: (c) => `Dalej liczy się tylko ${fmtInt(nums(c).m)} wierszy zmiennych. Wzory obok liczą miarę testu (nazwiemy ją w następnym kroku) z samych wierszy zmiennych: wychodzi tyle samo co z całej tabeli, więc wiersze ze stałą odpowiedzią nic nie zmieniają.`,
    formulas: variableFormulas,
    animate: {
      duration: 2.5,
      lead: 'Wiersze, w których odpowiedź się nie zmienia, gasną i schodzą za linię.',
      frame: (prev, _next, t) => keyImage(prev, { settle: ease(t) }),
    },
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa: Q z sum kolumn i wierszy',
    what: (c) => {
      const k = nums(c);
      const q = k.q;
      return `Z tabeli bierzemy sumy kolumn (${q.C.map((x) => fmtInt(x)).join(' / ')}), sumy wierszy (${q.R.map((x) => fmtInt(x)).join(', ')}) i wszystkie przycięcia (${fmtInt(q.N)}). Miara to [[test Q Cochrana|Q Cochrana]] (Cochran's Q test): Q = (liczba buildów − 1) × (liczba buildów × suma kwadratów sum kolumn − wszystkie przycięcia²) / (liczba buildów × wszystkie przycięcia − suma kwadratów sum wierszy) = ${fmtInt(K - 1)} × (${fmtInt(K)} × ${fmtInt(q.sumC2)} − ${fmtInt(q.N)}²) / (${fmtInt(K)} × ${fmtInt(q.N)} − ${fmtInt(q.sumR2)}) = ${fmtFixed(q.Q, 2)}. Licznik rośnie, gdy sumy kolumn są nierówne. Mianownik to szum: każdy zmienny tester dokłada liczbę swoich przycięć razy liczbę buildów bez przycięcia, a tester ze stałą odpowiedzią dokłada zero.`;
    },
    why: 'Jedna liczba z całej tabeli zastępuje trzy porównania par. W następnym kroku sprawdzamy, jak duże Q dałby świat, w którym build nic nie zmienia.',
    formulas: qFormulas,
    emphasize: () => ['suma'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu i wartość p',
    what: (c) => {
      const k = nums(c);
      const tail = Math.abs(k.maxQ - k.q.Q) < 1e-9 ? ` Q z danych jest największą możliwą wartością, więc wypada tylko w ${fmtInt(k.ex.extreme)} tabelach.` : ` Q co najmniej tak duże jak z danych wypada w ${fmtInt(k.ex.extreme)} tabelach.`;
      return `Świat bez efektu to taki, w którym build nie wpływa na przycięcia: u każdego testera jego przycięcia mogą wypaść w dowolnych buildach. Tasujemy więc „tak” wewnątrz każdego zmiennego wiersza; liczba przycięć testera zostaje, zmieniają się tylko buildy. Wiersze ze stałą odpowiedzią stoją w miejscu. Zmiennych wierszy jest ${fmtInt(k.m)}, każdy ma ${fmtInt(k.waysList[0])} ułożenia, więc równie możliwych tabel jest ${k.waysList.join(' × ')} = ${fmtInt(k.ex.total)}.${tail} Dokładna [[wartość p]] = ${fmtInt(k.ex.extreme)} / ${fmtInt(k.ex.total)} = ${fmtFixed(k.ex.p, 4)}. Gładkie przybliżenie [[rozkład chi-kwadrat|chi-kwadrat]] (chi-squared distribution) o ${fmtInt(k.df)} [[stopnie swobody|stopniach swobody]] (liczba buildów − 1) daje p = ${fmtFixed(k.p, 4)}: to krzywa na dole.`;
    },
    why: (c) => `To tasowanie wewnątrz testera z 8.C4 i 8.D6. Przybliżenie chi-kwadrat jest dobre, gdy zmiennych testerów jest co najmniej kilkanaście; tu jest ich ${fmtInt(nums(c).m)}, a mimo to oba wyniki są blisko. Przy kilku zmiennych testerach przybliżenie rozjeżdża się z dokładnym rachunkiem (zob. zadanie „Policz ręcznie”).`,
    formulas: worldFormulas,
    animate: {
      duration: 4,
      lead: 'W każdym zmiennym wierszu przycięcia przeskakują między buildami: tester ma tyle samo przycięć, ale w losowych miejscach.',
      frame: (prev, _next, t) => shuffleFrame(prev, t),
    },
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Najłatwiej łamie się warunek (b): gdy wszyscy grają buildy w tej samej kolejności, każde kolejne przejście bywa łatwiejsze samo z siebie i Q alarmuje, choć build nic nie zmienił (zob. zadanie „Złam założenie”). Test sam tego warunku nie sprawdzi.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu i porównania par',
    what: (c) => {
      const k = nums(c);
      const pts = k.firstLast;
      const pairs = k.pairs.map((p) => `${pairName(p.a, p.b)}: zmiany ${fmtInt(p.gone)} : ${fmtInt(p.fresh)}, p = ${fmtNum(p.p, 3)}`);
      return `Wartość p mówi, że odsetki się różnią, ale nie mówi o ile. Od ${buildGen(0)} do ${buildGen(K - 1)}: odsetek w ${buildLoc(K - 1)} minus odsetek w ${buildLoc(0)} = ${fmtInt(k.pct[K - 1] * 100)} − ${fmtInt(k.pct[0] * 100)} = ${fmtSigned(pts, 0)} ${plural(pts, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')} (zob. [[punkt procentowy]]). Które pary? Dla każdej pary buildów liczymy [[test McNemara|test McNemara]] dokładny (8.C5): ${pairs.join('; ')}. ${fmtInt(k.pairs.length)} ${plural(k.pairs.length, 'porównanie wymaga', 'porównania wymagają', 'porównań wymaga')} [[procedura holma|poprawki Holma]] (Holm procedure): najmniejsze p mnożymy przez liczbę porównań, co daje ok. ${fmtFixed(Math.min(...k.holm), 3)}.`;
    },
    why: (c) => `Q odpowiada na pytanie „czy któryś build się różni”, nie „który”. Po poprawce najmniejsze p wynosi ok. ${fmtFixed(Math.min(...nums(c).holm), 3)}, więc przy ${fmtCountCase(nums(c).n, 'testerze', 'testerach')} żadna pojedyncza para nie jest przekonująca.`,
    formulas: effectFormulas,
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c);
      return `Zamiast rachunku losujemy: ${fmtInt(sim.values.length)} razy tasujemy przycięcia wewnątrz zmiennych wierszy i liczymy Q od nowa. Q co najmniej ${fmtFixed(k.q.Q, 2)} wypadło ${fmtInt(sim.extreme)} razy, więc p ≈ ${fmtFixed(sim.pValue, 4)}. Rachunek dokładny dał ${fmtFixed(k.ex.p, 4)}, chi-kwadrat ${fmtFixed(k.p, 4)}. Słupków jest mało, bo przy tych danych Q przyjmuje tylko ${fmtInt(k.ex.dist.length)} różnych wartości.`;
    },
    why: 'To ten sam test: symulacja nie potrzebuje ani wzoru na chi-kwadrat, ani liczenia wszystkich tabel. Zgodność trzech wyników pokazuje, że przybliżenie niczego tu nie ukrywa.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c);
      const shares = k.q.C.map((_, j) => `${fmtPct(k.pct[j])} w ${buildLoc(j)}`);
      return `Odsetek przycięć różni się między buildami: ${fmtList(shares)} (od ${buildGen(0)} do ${buildGen(K - 1)} ${fmtSigned(k.firstLast, 0)} ${plural(k.firstLast, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}). Test Q Cochrana: Q = ${fmtFixed(k.q.Q, 2)}, p = ${fmtFixed(k.p, 4)} (dokładnie ${fmtFixed(k.ex.p, 4)}). Przy ${fmtCountCase(k.n, 'testerze', 'testerach')} żadna pojedyncza para buildów nie jest przekonująca po poprawce Holma (najmniejsze p ok. ${fmtFixed(Math.min(...k.holm), 3)}), ale test ogólny łączy informację od wszystkich ${fmtCount(k.m, 'zmiennego testera', 'zmiennych testerów', 'zmiennych testerów')} i wszystkich ${fmtInt(K)} buildów naraz, więc widzi, że odsetki nie są równe. O kierunku i kolejności Q nic nie mówi — dla odsetków ${[k.pct[K - 1], ...k.pct.slice(0, K - 1)].map((x) => fmtPct(x)).join(' / ')} (te same liczby w innej kolejności) dałby to samo Q; spadek widać w samych odsetkach.`;
    },
    why: (c) => `Wskazanie, który build jest lepszy od którego, wymaga porównań par z poprawką, a do nich ${testers(nums(c).n)} to za mało. W raporcie podaj odsetki w każdym buildzie obok p, bo sama wartość p nie mówi, o ile.`,
    formulas: (c) => [qFormulas(c)[5]],
  },
];

export default buildTestCard<Data>({
  id: '8.D7',
  title: 'Przycięcie tak/nie u tych samych testerów w trzech buildach — co liczyć?',
  cardName: 'Q Cochrana',
  level: 'dodatek',
  requires: ['8.C5', '8.D6', '3.16', '8.D4'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c);
    const shares = k.q.C.map((x) => fmtInt(x)).join(' / ');
    const pcts = k.pct.map((x) => fmtPct(x)).join(' / ');
    return `${testers(k.n)} przeszło wejście do Tunelu na ${fmtInt(K)} buildach: ${fmtList(BUILDS.map((_, j) => build(j)))} (kolejność buildów losowana u każdego testera). Notujemy tylko, czy przy wejściu było przycięcie (tak), czy nie. Przycięcie miało ${shares} z ${fmtInt(k.n)} testerów (${pcts}). ${fmtInt(k.always)} ${plural(k.always, 'tester miał', 'testerzy mieli', 'testerów miało')} przycięcie w każdym buildzie, ${fmtInt(k.never)} w żadnym. Czy kolejne buildy naprawdę zmniejszają odsetek przycięć i którzy testerzy w ogóle o tym mówią?`;
  },
  data: () => lessonData(),
  test: (d) => cochranQ(d.rows),
  card: {
    pytanie: 'buildy różne?',
    dane: (c) => `${fmtInt(nums(c).n)} × ${fmtInt(K)}, tak/nie`,
    miara: (c) => `Q = ${fmtFixed(c.result.statistic, 2)}`,
    p: { value: (c) => `p = ${fmtFixed(c.result.pValue, 4)}`, at: 'swiat' },
    efekt: (c) => `${fmtSigned(nums(c).firstLast, 0)} pkt`,
  },
  nullDist: { ...chi2Null({ axisTitle: 'miara Q', domain: () => [0, 12] }), statLabel: 'Q' },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie przycięć wewnątrz testerów',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => drawShuffledQ(d.rows)),
    axis: { domain: [0, 12], title: 'Q po tasowaniu' },
    tails: 'greater',
    lead: 'Tasujemy przycięcia wewnątrz zmiennych testerów i liczymy Q od nowa: histogram rośnie.',
  },
  assumptions: [
    { short: 'testerzy niezależni', text: 'testerzy są niezależni od siebie: przycięcie jednego nie wpływa na przycięcie innego;' },
    { short: 'kolejność losowana', text: 'kolejność buildów jest losowana u każdego testera; przy stałej kolejności uczenie się trasy udaje poprawę (zob. 8.D6);' },
    { short: 'dla dwóch buildów McNemar', text: 'dla dwóch buildów Q to test McNemara bez poprawki na ciągłość (zob. 8.C5).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('swiat')
      ? 'Słupki nad kolumnami to sumy przycięć; liczby po prawej to przycięcia testera. Na dole świat bez efektu.'
      : c.reached('kto')
        ? 'Testerzy ze stałą odpowiedzią stoją za linią: nic nie mówią o różnicy między buildami.'
        : 'Wiersz to tester, kolumna to build, pomarańczowy kafel to przycięcie; słupki to sumy kolumn.',
  sandbox,
  traps,
  fixedTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
