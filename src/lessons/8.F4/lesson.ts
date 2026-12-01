/**
 * LEKCJA 8.F4 „Korelacja punktowo-dwuseryjna” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.F4.md. Ten plik: dane, test, kroki karty i wiersze nakładki; obraz — scene.ts.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, drawPerData, formula, permutationDraw, stepOf, tNull, type CardCtx, type CardStep } from '../../engine/testCard';
import type { FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import { cohensD, type TestResult } from '../../stats/htest';
import { mean, sd } from '../../stats/describe';
import { RESAMPLES, choose, lessonData, pbTest, studentOf, studentT, sums, welchOf, type Data } from './model';
import { ALL_ROWS, NO_ROWS, STEP_BOX, ms3, rowsAt, scatterActors, tableActors } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const PREDICT_TWO = '8.F4-p-dwa';
export const DOMAIN: [number, number] = [15, 30];

/** Składnik wzoru: liczba bez zbędnych zer (jak w treści specyfikacji: 26,4 i 21,333). */
const tm = (label: string, value: number, digits: number, tag?: string): FormulaTerm => {
  const t: FormulaTerm = { label, value, text: fmtNum(value, digits) };
  if (tag !== undefined) t.tag = tag;
  return t;
};
/** Składnik z dokładnie `digits` miejscami (wielkości, które pokazujemy zawsze tak samo). */
const tf = (label: string, value: number, digits: number, tag?: string): FormulaTerm => {
  const t: FormulaTerm = { label, value, text: fmtFixed(value, digits) };
  if (tag !== undefined) t.tag = tag;
  return t;
};

/** Liczby kroków: z danych i z wyniku testu karty (korelacja). */
export function nums(c: { data: Data; result: TestResult }) {
  const { fail, ok } = c.data;
  const all = [...fail, ...ok];
  const n1 = fail.length;
  const n0 = ok.length;
  const n = n1 + n0;
  const sumFail = fail.reduce((a, b) => a + b, 0);
  const sumOk = ok.reduce((a, b) => a + b, 0);
  const m1 = mean(fail);
  const m0 = mean(ok);
  const mAll = mean(all);
  const ssAll = all.reduce((a, v) => a + (v - mAll) ** 2, 0);
  const sdAll = sd(all, 0);
  const p1 = n1 / n;
  const p0 = n0 / n;
  const root = Math.sqrt(p1 * p0);
  const r = c.result.statistic;
  const df = stepOf(c.result, 'df');
  const t = stepOf(c.result, 't');
  const student = studentOf(c.data);
  const welch = welchOf(c.data);
  const ssFail = sums(fail).ss;
  const ssOk = sums(ok).ss;
  const pooledVar = (ssFail + ssOk) / (n - 2);
  return {
    n1, n0, n, sumFail, sumOk, m1, m0, mAll, ssAll, sdAll, p1, p0, root, r, df, t, p: c.result.pValue,
    diff: m1 - m0, sumAll: sumFail + sumOk, ssFail, ssOk, pooledVar, sp: Math.sqrt(pooledVar),
    factor: Math.sqrt(df / (1 - r * r)), rSq: r * r,
    d: cohensD(ok, fail).value, student, welch, tStudent: student.statistic, ci: student.ci!,
  };
}

const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

// ───────────────────────────── wzory kroków ─────────────────────────────

function meansFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(tm('średnia z awarią', k.m1, 3, 'srednia1'), [tm('suma czasów z awarią', k.sumFail, 3), '/', tm('liczba sesji z awarią', k.n1, 0)]),
    formula(tm('średnia bez awarii', k.m0, 3, 'srednia0'), [tm('suma czasów bez awarii', k.sumOk, 3), '/', tm('liczba sesji bez awarii', k.n0, 0)]),
  ];
}

function correlationFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const varAll = k.ssAll / k.n;
  return [
    formula(tm('różnica średnich', k.diff, 3, 'roznica'), [tm('średnia z awarią', k.m1, 3, 'srednia1'), '−', tm('średnia bez awarii', k.m0, 3, 'srednia0')], 'Nachylenie prostej przez dwie średnie: o tyle rośnie czas klatki przy przejściu od 0 do 1.'),
    formula(tm('średnia wszystkich sesji', k.mAll, 3), [tm('suma wszystkich czasów', k.sumAll, 3), '/', tm('liczba wszystkich sesji', k.n, 0)]),
    formula(tm('wariancja wszystkich', varAll, 4), [tm('suma kwadratów odchyleń od tej średniej', k.ssAll, 3), '/', tm('liczba wszystkich sesji', k.n, 0)], 'Dzielimy przez liczbę sesji (nie przez liczbę sesji − 1), jak w lekcji o korelacji (zob. 1.10): opisujemy właśnie te sesje.'),
    formula(tm('odchylenie wszystkich', k.sdAll, 4), ['pierwiastek z', tm('wariancji wszystkich', varAll, 4)]),
    formula(tm('udział awarii', k.p1, 3), [tm('sesje z awarią', k.n1, 0), '/', tm('wszystkie sesje', k.n, 0)]),
    formula(tm('udział bez awarii', k.p0, 3), [tm('sesje bez awarii', k.n0, 0), '/', tm('wszystkie sesje', k.n, 0)]),
    formula(tm('pierwiastek z udziałów', k.root, 4), ['pierwiastek z (', tm('udział awarii', k.p1, 3), '×', tm('udział bez awarii', k.p0, 3), ')'], 'Największy, gdy grupy są równe; maleje, gdy jedna z nich jest rzadka.'),
    formula(tf('korelacja punktowo-dwuseryjna', k.r, 3, 'r'), [tm('różnica średnich', k.diff, 3, 'roznica'), '/', tm('odchylenie wszystkich', k.sdAll, 4), '×', tm('pierwiastek z udziałów', k.root, 4)]),
  ];
}

function testFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(tf('mnożnik', k.factor, 4), ['pierwiastek z (', tm('(liczba sesji − 2)', k.df, 0), '/', tm('(1 − r²)', 1 - k.rSq, 4), ')']),
    formula(tf('t z korelacji', k.t, 2, 't'), [tf('korelacja', k.r, 3, 'r'), '×', tf('mnożnik', k.factor, 4)]),
    formula(tf('t Studenta z dwóch grup', k.tStudent, 2, 't'), [tm('różnica średnich', k.diff, 3, 'roznica'), '/', tm('błąd standardowy różnicy', k.diff / k.tStudent, 3)], 'Błąd standardowy różnicy ze wspólnym rozrzutem obu grup (zob. 8.B4).'),
    formula(tf('wartość p', k.p, 3, 'p'), [tf('pole rozkładu t dalej od zera niż wynik', k.p, 3, 'ogon')], 'Dwustronnie, przy tych samych stopniach swobody w obu zapisach.'),
    formula(tf('mianownik w drugą stronę', Math.sqrt(k.t * k.t + k.df), 4), ['pierwiastek z (', tf('t²', k.t * k.t, 4), '+', tm('(liczba sesji − 2)', k.df, 0), ')'], 'Pod pierwiastkiem wychodzi ta sama liczba co mnożnik: to ten sam wzór odwrócony.'),
    formula(tf('korelacja z t', rFromTShown(k.t, k.df), 3, 'r'), [tf('t (dokładniej)', k.t, 4, 't'), '/', tf('mianownik w drugą stronę', Math.sqrt(k.t * k.t + k.df), 4)]),
  ];
}
const rFromTShown = (t: number, df: number): number => t / Math.sqrt(t * t + df);

/** Dokładne p z tasowania: wszystkie ułożenia jedynek w kolumnie „awaria” i ile z nich daje |t| co najmniej tak duże jak nasze. */
function exactPermutation(d: Data): { extreme: number; total: number } {
  const all = [...d.fail, ...d.ok];
  const k = d.fail.length;
  const obs = Math.abs(studentT(d.ok, d.fail));
  let extreme = 0;
  let total = 0;
  const pick: number[] = [];
  const walk = (start: number): void => {
    if (pick.length === k) {
      const fail = pick.map((i) => all[i]);
      const ok = all.filter((_, i) => !pick.includes(i));
      total++;
      if (Math.abs(studentT(ok, fail)) >= obs - 1e-9) extreme++;
      return;
    }
    for (let i = start; i < all.length; i++) {
      pick.push(i);
      walk(i + 1);
      pick.pop();
    }
  };
  walk(0);
  return { extreme, total };
}
const EXACT_MEMO = new WeakMap<Data, { extreme: number; total: number }>();
function exactOf(d: Data): { extreme: number; total: number } {
  let e = EXACT_MEMO.get(d);
  if (!e) {
    e = exactPermutation(d);
    EXACT_MEMO.set(d, e);
  }
  return e;
}

function effectFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(tm('wariancja łączna', k.pooledVar, 3), ['(', tm('suma kwadratów odchyleń z awarią', k.ssFail, 2), '+', tm('suma kwadratów odchyleń bez awarii', k.ssOk, 3), ')', '/', tm('(liczba sesji − 2)', k.df, 0)]),
    formula(tm('odchylenie łączne', k.sp, 3), ['pierwiastek z', tm('wariancji łącznej', k.pooledVar, 3)]),
    formula(tf('d Cohena', k.d, 2, 'efekt'), [tm('różnica średnich', k.diff, 3, 'roznica'), '/', tm('odchylenie łączne', k.sp, 3)]),
  ];
}

// ───────────────────────────── predykcja w kroku 3 ─────────────────────────────

const predictTwo: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TWO,
  title: 'Dwa dowody czy jeden?',
  prompt: 'Policzysz test korelacji (czas klatki z kolumną 0/1) i test t Studenta na tych samych dwóch grupach sesji. Czy to będą dwa dowody na związek awarii z wolną klatką, które razem są mocniejsze niż jeden?',
  input: {
    type: 'choice',
    options: [
      { id: 'dwa', text: 'Tak: to dwa osobne testy, więc dwa dowody' },
      { id: 'inne', text: 'Nie: to dwa testy, ale o innym p, bo korelacja liczy co innego niż różnicę grup' },
      { id: 'jeden', text: 'Nie: to ten sam rachunek w dwóch zapisach' },
    ],
  },
  hints: [
    'Zastanów się, ile różnych informacji o sesjach wchodzi do jednego i do drugiego rachunku.',
    'Oba rachunki biorą ze zbioru tylko średnie obu grup, ich rozrzut i liczbę sesji.',
    'Policz t z korelacji i t Studenta: jeśli wychodzi ta sama liczba, drugi test niczego nowego nie dowodzi.',
  ],
  explanation: 'Korelacja z kolumną 0/1 i test t Studenta to ten sam wzór w dwóch przebraniach. Nie raportujemy ich jako dwóch niezależnych potwierdzeń.',
  reveal: (answer, state) => {
    const k = nums(state as { data: Data; result: TestResult });
    const truthText = `to samo: t = ${fmtFixed(k.t, 2)}, p = ${fmtP(k.p)} w obu`;
    if (answer === 'jeden') return { truthText, verdict: 'trafione', comment: 'Tak. Dane i wzór są te same, więc t i p są te same. Drugi test jest powtórzeniem, a nie drugim dowodem.' };
    if (answer === 'dwa') return { truthText, verdict: 'daleko', comment: 'To częsta pokusa: dwie nazwy, dwa testy. Ale oba biorą te same średnie, ten sam rozrzut i tę samą liczbę sesji, więc drugi niczego nie dokłada.' };
    return { truthText, verdict: 'daleko', comment: 'Korelacja liczy „co innego” tylko z nazwy: po przeliczeniu daje to samo t i to samo p co test t Studenta.' };
  },
  samples: { correct: 'jeden', wrong: 'dwa' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nums(c);
      return `Na Tarasie mamy ${sessions(k.n)}: ${sessions(k.n1)} z awarią i ${sessions(k.n0)} bez awarii. Kolumnę „awaria” zamieniamy na liczby: awaria = 1, brak awarii = 0. Na [[wykres punktowy]] sesje wchodzą w dwie kolumny, nad 0 i nad 1; wysokość to czas klatki, a kreska to średnia grupy.`;
    },
    why: 'Korelację z lekcji o korelacji (zob. 1.10) da się policzyć także dla takiej kolumny. Pytanie, co wtedy mierzy i czy to coś innego niż test t.',
    formulas: meansFormulas,
    emphasize: () => ['srednia0', 'srednia1'],
  },
  {
    id: 'korelacja',
    stage: 'miara',
    title: 'Korelacja z kolumną 0/1 słownie',
    what: (c) => {
      const k = nums(c);
      return `To [[korelacja punktowo-dwuseryjna]] (point-biserial correlation): zwykła [[korelacja]] z jedną kolumną złożoną z 0 i 1. Różnica średnich to ${ms3(k.m1)} − ${ms3(k.m0)} = ${ms3(k.diff)} ms, więc korelacja = ${ms3(k.diff)} / ${fmtFixed(k.sdAll, 4)} × ${fmtFixed(k.root, 4)} = ${fmtFixed(k.r, 3)}. Prosta przez dwie średnie rośnie o ${ms3(k.diff)} ms przy przejściu od 0 do 1 i jest najlepszą prostą z lekcji o korelacji (zob. 1.10).`;
    },
    why: 'Jedna liczba od −1 do 1 streszcza związek „liczba kontra tak/nie”. Zamiana kodów 0 i 1 zmieniłaby tylko jej znak, a czynnik z udziałami grup każe uważać, jak często zdarza się awaria.',
    formulas: correlationFormulas,
    emphasize: () => ['roznica', 'r'],
  },
  {
    id: 'test-t',
    stage: 'miara',
    title: 'Test korelacji to test t',
    predict: predictTwo,
    what: (c) => {
      const k = nums(c);
      return `Test korelacji liczy t = r × pierwiastek z ((liczba sesji − 2) / (1 − r²)) (wzór z 8.F1): ${fmtFixed(k.r, 3)} × ${fmtFixed(k.factor, 4)} = ${fmtFixed(k.t, 2)}, przy ${fmtNum(k.df, 0)} stopniach swobody, p = ${fmtP(k.p)}. [[test t Studenta]] na tych samych dwóch grupach daje t = ${fmtFixed(k.tStudent, 2)} i to samo p. W drugą stronę: r = t / pierwiastek z (t² + liczba sesji − 2) = ${fmtFixed(k.t, 2)} / ${fmtFixed(Math.sqrt(k.t * k.t + k.df), 4)} = ${fmtFixed(rFromTShown(k.t, k.df), 3)}.`;
    },
    why: 'To jeden rachunek zapisany dwa razy, więc nie raportujemy korelacji i testu t jako dwóch niezależnych potwierdzeń. Znając jedno, przeliczamy na drugie.',
    formulas: testFormulas,
    animate: {
      duration: 3,
      lead: 'Tabela zapala się wiersz po wierszu: obie kolumny opisują ten sam test.',
      frame: (_prev, next, t) => [
        ...scatterActors({ id: 'wykres', box: STEP_BOX, fail: next.data.fail, ok: next.data.ok, domain: DOMAIN, line: true }),
        ...tableActors(tableNumbers(next), rowsAt(t)),
      ],
    },
    emphasize: () => ['tabela', 't', 'r'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez związku',
    what: (c) => {
      const k = nums(c);
      return `Gdyby awarie nie szły z wolną klatką ([[hipoteza zerowa]]), t skakałoby według rozkładu t o ${fmtNum(k.df, 0)} stopniach swobody, tak samo jak w teście t Studenta. Nasze t = ${fmtFixed(k.t, 2)} leży w ogonie, a pole obu ogonów to [[wartość p]] = ${fmtP(k.p)}. Dla korelacji ${fmtFixed(k.r, 3)} to ta sama liczba.`;
    },
    why: 'Wartość p mówi, jak często świat bez związku dawałby wynik co najmniej tak skrajny. Skoro rozkład jest wspólny dla obu zapisów, drugiego, niezależnego p nie ma.',
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c);
      return `Różnica ${fmtNum(k.diff, 1)} ms, przedział ${fmtInt(k.ci.level * 100)}% z testu t Studenta: od ${fmtFixed(k.ci.lower, 2)} do ${fmtFixed(k.ci.upper, 2)} ms. [[d Cohena]] = różnica / odchylenie łączne = ${ms3(k.diff)} / ${ms3(k.sp)} = ${fmtFixed(k.d, 2)}. Korelacja ${fmtFixed(k.r, 3)} opisuje ten sam efekt, ale zależy też od tego, jaki odsetek sesji kończy się awarią (tu ${fmtPct(k.p1)}).`;
    },
    why: 'Siłę związku podajemy w jednostkach danych: różnicą w ms albo d. Korelacja z kolumną 0/1 przy innym odsetku awarii dałaby inną liczbę dla tej samej różnicy (zob. pułapkę).',
    formulas: effectFormulas,
    emphasize: () => ['roznica', 'efekt'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c);
      return `Tasujemy kolumnę „awaria” między sesjami (zob. 8.F1): czasy klatki zostają, a ${fmtCount(k.n1, 'jedynka', 'jedynki', 'jedynek')} i ${fmtCount(k.n0, 'zero', 'zera', 'zer')} lądują w losowych sesjach. To [[test permutacyjny]]. Robimy to ${fmtInt(sim.values.length)} razy i za każdym razem liczymy t. Wyników co najmniej tak skrajnych jak nasz było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)} (ze wzoru ${fmtP(k.p)}).`;
    },
    why: (c) => {
      const k = nums(c);
      const e = exactOf(c.data);
      return `Tasowanie nie zna rozkładu t ani wzoru na korelację, a daje ten sam wniosek. Przy ${fmtCountCase(k.n, 'sesji', 'sesjach')} jest tylko ${fmtInt(choose(k.n, k.n1))} różnych ułożeń kolumny, więc p z tasowania jest schodkowe i trochę różni się od p ze wzoru. Dokładnie: ${fmtInt(e.extreme)} z ${fmtInt(e.total)} ułożeń daje t co najmniej tak skrajne, czyli p = ${fmtFixed(e.extreme / e.total, 3)}.`;
    },
    formulas: (c) => {
      const sim = c.sim;
      if (!sim) return [];
      return [formula(tf('wartość p z tasowań', sim.pValue, 3, 'symulacja'), [tm('(skrajne tasowania + 1)', sim.extreme + 1, 0), '/', tm('(wszystkie tasowania + 1)', sim.values.length + 1, 0)])];
    },
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c);
      return `To jeden wynik, nie dwa: sesje z awarią miały wolniejszą klatkę o ${fmtNum(k.diff, 1)} ms (przedział ${fmtFixed(k.ci.lower, 2)} … ${fmtFixed(k.ci.upper, 2)}), t = ${fmtFixed(k.t, 2)}, p = ${fmtP(k.p)}, d = ${fmtFixed(k.d, 2)}. Jak silny jest związek, mówi różnica w ms (albo d), a nie sama korelacja ${fmtFixed(k.r, 3)}.`;
    },
    why: (c) => {
      const k = nums(c);
      return `Przy innym odsetku awarii ta sama różnica da inną korelację. Gdy grupy mają różne liczebności i różne rozrzuty, lepszy jest t Welcha (tu t = ${fmtFixed(k.welch.statistic, 2)}, p = ${fmtP(k.welch.pValue)}, zob. 8.B3).`;
    },
    formulas: (c) => [testFormulas(c)[1]],
    emphasize: () => ['roznica', 'efekt'],
  },
];

function tableNumbers(c: C) {
  const k = nums(c);
  return { r: k.r, t: k.t, df: k.df, p: k.p, d: k.d };
}

export default buildTestCard<Data>({
  id: '8.F4',
  title: 'Awaria tak/nie i czas klatki — korelacja czy test t?',
  cardName: 'korelacja 0/1',
  level: 'dodatek',
  requires: ['8.F1'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c);
    return `${fmtInt(k.n)} sesji na Tarasie: ${fmtInt(k.n1)} zakończyły się awarią, ${fmtInt(k.n0)} nie. Średni czas klatki w sesjach z awarią ${fmtNum(k.m1, 1)} ms, bez awarii ${fmtNum(k.m0, 1)} ms. Jeden analityk liczy korelację czasu klatki z kolumną „awaria” (0 i 1) i dostaje **${fmtFixed(k.r, 3)}**, drugi robi test t i dostaje **t = ${fmtFixed(k.tStudent, 2)}**. Czy to dwa różne wyniki — i która liczba mówi, jak silny jest związek?`;
  },
  data: () => lessonData(),
  test: pbTest,
  card: {
    pytanie: 'jeden wynik czy dwa?',
    dane: (c) => `${fmtInt(c.data.fail.length)} + ${fmtInt(c.data.ok.length)} sesji`,
    miara: (c) => `r = ${fmtFixed(c.result.statistic, 3)}`,
    efekt: (c) => `${fmtNum(nums(c).diff, 1)} ms, d = ${fmtFixed(nums(c).d, 2)}`,
  },
  nullDist: { ...tNull({ domain: [-5, 5] }), observed: (r) => stepOf(r, 't') },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie kolumny „awaria”',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => permutationDraw(d.ok, d.fail, studentT)),
    axis: 'null',
    observed: (_d, r) => stepOf(r, 't'),
    lead: 'Tasujemy kolumnę 0/1 i liczymy t od nowa: histogram rośnie na tle krzywej rozkładu t.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja, jak w 8.B4;' },
    { short: 'podobny rozrzut w grupach', text: 'rozrzut czasu klatki w obu grupach jest podobny — gdy grupy mają różne liczebności i różne rozrzuty, lepszy jest t Welcha (zadanie 3);' },
    { short: 'wartości bliskie dzwonu', text: 'przy małej liczbie sesji wartości w każdej grupie mają kształt zbliżony do dzwonu.' },
  ],
  steps,
  scene: (c) => {
    const k = nums(c);
    const actors = scatterActors({ id: 'wykres', box: STEP_BOX, fail: c.data.fail, ok: c.data.ok, domain: DOMAIN, line: c.reached('korelacja') });
    actors.push(...tableActors({ r: k.r, t: k.t, df: k.df, p: k.p, d: k.d }, c.reached('test-t') ? ALL_ROWS : NO_ROWS));
    return actors;
  },
  caption: (c) =>
    c.reached('swiat')
      ? 'Górny pas: sesje; środkowy: dwa zapisy jednego testu; dolny: świat bez związku.'
      : c.reached('test-t')
        ? 'Obie kolumny tabeli opisują ten sam test.'
        : c.reached('korelacja')
          ? 'Prosta przez dwie średnie rośnie o różnicę średnich.'
          : 'Niebieskie kulki to sesje bez awarii, pomarańczowe — z awarią; kreska to średnia grupy.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

