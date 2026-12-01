/**
 * LEKCJA 8.B5 „Test Manna–Whitneya” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B5.md. Ten plik: test, kroki karty, wiersze nakładki i świat bez efektu (rozkład U);
 * kluczowy obraz (kolumny sesji, macierz par, szereg rang) — scene.ts.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, drawPerData, formula, normalTwoSidedP, permutationDraw, term, type CardCtx, type CardStep, type DiscreteNull } from '../../engine/testCard';
import type { LiveFormula, PredictAnswer, PredictTask } from '../../engine/types';
import { median } from '../../stats/describe';
import { mannWhitneyExactCounts } from '../../stats/htest';
import { AFTER, ALPHA, BEFORE, DEFAULT_SEED_B5, LEVEL, RESAMPLES, centralRange, hlShift, jointRanks, lessonData, mw, sdU, sumOf, upperTail, welchP, winsAfter, type Data } from './model';
import { keyImage, sec } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const M = BEFORE.length;
const N = AFTER.length;
const PAIRS = M * N;
const CENTER = PAIRS / 2;
const RANGE = centralRange(M, N, LEVEL);
const COUNTS = mannWhitneyExactCounts(M, N);
const PARTITIONS = sumOf(COUNTS);

/** Liczby kroków z danych karty (żadnych wyników na sztywno). */
export function nums(d: Data) {
  const m = d.before.length;
  const n = d.after.length;
  const u = winsAfter(d.before, d.after);
  const rk = jointRanks(d.before, d.after);
  const sb = sumOf(rk.before);
  const sa = sumOf(rk.after);
  const minSum = (m * (m + 1)) / 2;
  const sd = sdU(m, n);
  const z = (u - (m * n) / 2) / sd;
  const longest = Math.max(...d.after);
  return {
    m, n, pairs: m * n, u, share: u / (m * n), sb, sa, minSum, sd, z, pBell: normalTwoSidedP(z),
    mirror: m * n - u, tail: upperTail(m, n, u), hl: hlShift(d.before, d.after),
    medB: median(d.before), medA: median(d.after), welch: welchP(d),
    longest, longestLoses: d.before.filter((b) => b < longest).length,
  };
}

const uFormula = (c: C): LiveFormula => {
  const k = nums(c.data);
  return formula(term('szansa przewagi', k.share, 2, 'wygrana'), [term('wygrane po (U)', k.u, 0, 'licznik'), '/', term('wszystkie pary', k.pairs, 0)]);
};

// ───────────────────────────── predykcja przed krokiem „świat bez efektu” ─────────────────────────────

export const PREDICT_RANGE = '8.B5-p-pas';
const HIT = 4;
const NEAR = 10;

const rangeOf = (a: PredictAnswer): [number, number] => {
  if (Array.isArray(a)) return [Math.min(a[0], a[1]), Math.max(a[0], a[1])];
  const v = Number(a);
  return [v, v];
};

/** Werdykt: wąski pas wokół środka (typowa intuicja) zawsze „daleko”, sprawdzany przed progiem „blisko”. */
export function rangeVerdict(lo: number, hi: number): 'trafione' | 'blisko' | 'daleko' {
  const dLo = Math.abs(lo - RANGE.lo);
  const dHi = Math.abs(hi - RANGE.hi);
  if (dLo <= HIT && dHi <= HIT) return 'trafione';
  if (lo > RANGE.lo + NEAR && hi < RANGE.hi - NEAR) return 'daleko';
  return dLo <= NEAR && dHi <= NEAR ? 'blisko' : 'daleko';
}

const predictRange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RANGE,
  title: 'Gdzie leży U bez efektu?',
  prompt: `Etykiety „przed/po” nic nie znaczą: każdy podział ${fmtInt(M + N)} sesji na ${fmtInt(M)} + ${fmtInt(N)} jest równie możliwy. **W jakim przedziale leży U w ${fmtPct(LEVEL)} takich podziałów?** Zaznacz zakres na osi od 0 do ${fmtInt(PAIRS)}.`,
  input: { type: 'range', min: 0, max: PAIRS, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Bez efektu sesja po wygrywa mniej więcej połowę par.',
    `Środek leży w ${fmtInt(PAIRS)} / 2 = ${fmtInt(CENTER)}, ale przy ${fmtInt(M)} sesjach w grupie pojedynczy podział łatwo odjeżdża o kilkadziesiąt par.`,
    `Odchylenie U bez efektu = pierwiastek z (${fmtInt(M)} × ${fmtInt(N)} × ${fmtInt(M + N + 1)} / 12) ≈ ${fmtNum(sdU(M, N), 1)}; pas to mniej więcej środek ± 2 odchylenia.`,
  ],
  explanation: `Rozkład U bez efektu jest szeroki: co najmniej ${fmtPct(LEVEL)} podziałów daje U od ${fmtInt(RANGE.lo)} do ${fmtInt(RANGE.hi)}. Przy ${fmtInt(M)} sesjach w grupie sam przypadek przesuwa U o kilkadziesiąt par.`,
  reveal: (answer) => {
    const [lo, hi] = rangeOf(answer);
    const verdict = rangeVerdict(lo, hi);
    const narrow = lo > RANGE.lo + NEAR && hi < RANGE.hi - NEAR;
    const comment =
      verdict === 'trafione'
        ? `Trafione: oba końce najwyżej ${fmtInt(HIT)} pary od prawdy.`
        : narrow
          ? `Pas za wąski. Przy ${fmtInt(M)} + ${fmtInt(N)} sesjach losowy podział łatwo daje U daleko od ${fmtInt(CENTER)} — bez efektu wynik ${fmtInt(RANGE.lo)} albo ${fmtInt(RANGE.hi)} jest jeszcze zwyczajny.`
          : `Prawdziwy pas jest symetryczny wokół ${fmtInt(CENTER)} i ma szerokość ok. 4 odchyleń U (${fmtNum(sdU(M, N), 1)}).`;
    return { truthText: `od ${fmtInt(RANGE.lo)} do ${fmtInt(RANGE.hi)}`, verdict, comment };
  },
  samples: { correct: [RANGE.lo, RANGE.hi], wrong: [60, 84] },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = nums(c.data);
      return `Pytanie producenta na liczby: [[szansa przewagi]] (probability of superiority) — szansa, że losowa sesja po ładuje się krócej niż losowa sesja przed. Na tych samych sesjach są jeszcze dwie inne liczby: [[test t Welcha]] dla średniej daje p = ${fmtP(k.welch)}, a różnica median = ${fmtNum(k.medA, 2)} − ${fmtNum(k.medB, 2)} = ${fmtNum(k.medA - k.medB, 2)} s. Trzy liczby, trzy pytania.`;
    },
    why: 'Zanim wybierzemy test, ustalamy, o którą miarę pytamy (zob. 7.14). „Zwykle krócej” to nie „średnio krócej” ani „mediana niższa”.',
    formulas: (c) => {
      const k = nums(c.data);
      return [formula(term('różnica median', k.medA - k.medB, 2), [term('mediana po', k.medA, 2, 'po'), '−', term('mediana przed', k.medB, 2, 'przed')], `Welch (średnia): p = ${fmtP(k.welch)} — inne pytanie.`)];
    },
    emphasize: () => ['przed', 'po'],
  },
  {
    id: 'pary',
    stage: 'miara',
    title: 'Wszystkie pary',
    what: (c) => {
      const k = nums(c.data);
      const loses = k.longestLoses === k.m ? 'przegrywa ze wszystkimi sesjami przed' : `przegrywa z ${fmtCountCase(k.longestLoses, 'sesją', 'sesjami')} przed`;
      return `Zestawiamy każdą sesję przed z każdą sesją po: ${fmtInt(k.m)} × ${fmtInt(k.n)} = ${fmtCount(k.pairs, 'para', 'pary', 'par')}. W ${fmtCountCase(k.u, 'parze', 'parach')} sesja po jest krótsza. Liczba wygranych par to [[statystyka U]] (U statistic): U = ${fmtInt(k.u)}, a szansa przewagi = ${fmtInt(k.u)} / ${fmtInt(k.pairs)} = ${fmtFixed(k.share, 2)}. Test zbudowany na U to [[test Manna–Whitneya]] (Mann–Whitney U test). Sesja ${sec(k.longest)} ${loses} — kosztuje najwyżej ${fmtCount(k.m, 'parę', 'pary', 'par')}, bez względu na to, jak długo trwa.`;
    },
    why: 'Pytanie „czy zwykle krócej” to dokładnie odsetek wygranych par. Jedna bardzo długa sesja zabiera jedną kolumnę macierzy, a nie całą odpowiedź.',
    formulas: (c) => {
      const k = nums(c.data);
      return [formula(term('wszystkie pary', k.pairs, 0), [term('sesje przed', k.m, 0, 'przed'), '×', term('sesje po', k.n, 0, 'po')]), uFormula(c)];
    },
    animate: {
      duration: 4,
      lead: 'Macierz zapala się kratka po kratce: każda kratka to jedna para „sesja przed, sesja po”.',
      frame: (_prev, next, t) => keyImage({ before: next.data.before, after: next.data.after, matrix: phase01(t, 0.05, 0.95), ranks: 0 }),
    },
    emphasize: () => ['wygrana', 'licznik', 'kolumna'],
    caption: 'Wiersz = sesja przed, kolumna = sesja po (rosnąco). Pomarańczowa kratka: sesja po krótsza; blada niebieska: dłuższa.',
  },
  {
    id: 'rangi',
    stage: 'miara',
    title: 'Skrót przez rangi',
    what: (c) => {
      const k = nums(c.data);
      return `Ustawiamy wszystkie ${fmtCount(k.m + k.n, 'sesję', 'sesje', 'sesji')} w jednym szeregu i nadajemy im [[ranga|rangi]] od 1 do ${fmtInt(k.m + k.n)} (zob. 1.11). Suma rang grupy przed = ${fmtInt(k.sb)}, grupy po = ${fmtInt(k.sa)}. Najmniejsza możliwa suma rang ${fmtInt(k.m)} sesji to 1 + 2 + … + ${fmtInt(k.m)} = ${fmtInt(k.m)} × ${fmtInt(k.m + 1)} / 2 = ${fmtInt(k.minSum)}. U = suma rang przed − ${fmtInt(k.minSum)} = ${fmtInt(k.sb)} − ${fmtInt(k.minSum)} = ${fmtInt(k.sb - k.minSum)} — ta sama liczba co z macierzy.`;
    },
    why: 'Każda sesja przed ma rangę o 1 większą za każdą krótszą od niej sesję po (i za każdą krótszą sesję przed — to właśnie odejmujemy). Przy tysiącach sesji nikt nie rysuje macierzy: wystarczy jedno sortowanie.',
    formulas: (c) => {
      const k = nums(c.data);
      return [
        formula(term('najmniejsza suma rang przed', k.minSum, 0), [term('sesje przed', k.m, 0), '×', term('(sesje przed + 1)', k.m + 1, 0), '/', '2']),
        formula(term('U', k.sb - k.minSum, 0, 'licznik'), [term('suma rang przed', k.sb, 0, 'suma'), '−', term('najmniejsza suma rang przed', k.minSum, 0)]),
      ];
    },
    animate: {
      duration: 3,
      lead: 'Sesje obu grup zjeżdżają do jednego szeregu, od najkrótszej do najdłuższej.',
      frame: (_prev, next, t) => keyImage({ before: next.data.before, after: next.data.after, matrix: 1, ranks: t }),
    },
    emphasize: () => ['rangi', 'suma', 'licznik'],
    caption: 'Szereg wszystkich sesji: numer nad lub pod klockiem to ranga, kolor — grupa.',
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    predict: predictRange,
    what: () =>
      `Wyobrażamy sobie świat bez efektu ([[hipoteza zerowa]]): etykiety „przed/po” nic nie znaczą (zob. 7.1). To [[wymienialność]]: każdy z ${fmtInt(PARTITIONS)} podziałów ${fmtInt(M + N)} sesji na ${fmtInt(M)} + ${fmtInt(N)} jest równie możliwy. Dla każdego podziału liczymy U — tak powstaje [[rozkład zerowy]] U (słupki na dole). Skupia się wokół połowy par: ${fmtInt(PAIRS)} / 2 = ${fmtInt(CENTER)}. Co najmniej ${fmtPct(LEVEL)} podziałów daje U od ${fmtInt(RANGE.lo)} do ${fmtInt(RANGE.hi)} (dokładnie ${fmtPct(RANGE.share, 1)}). Nasz wynik ${fmtInt(winsAfter(BEFORE, AFTER))} leży tuż za brzegiem.`,
    why: 'U zależy tylko od kolejności sesji, nie od ich wartości. Dlatego rozkład zerowy jest ten sam dla każdych danych tej liczebności (liczy się go raz) — dawniej wystarczały tablice.',
    formulas: () => [
      formula(term('środek rozkładu U', CENTER, 0, 'wynik'), [term('wszystkie pary', PAIRS, 0), '/', '2']),
      formula(term(`udział podziałów z U od ${fmtInt(RANGE.lo)} do ${fmtInt(RANGE.hi)}`, RANGE.share, 3), [term('podziały w pasie', RANGE.share * PARTITIONS, 0), '/', term('wszystkie podziały', PARTITIONS, 0)]),
    ],
    emphasize: () => ['wynik', 'ogon'],
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p',
    what: (c) => {
      const k = nums(c.data);
      return `Skrajne są wyniki co najmniej tak daleko od ${fmtInt(CENTER)} jak nasz: U co najmniej ${fmtInt(k.u)} albo co najwyżej ${fmtInt(k.pairs)} − ${fmtInt(k.u)} = ${fmtInt(k.mirror)}. Każdy ogon ma szansę ${fmtFixed(k.tail, 4)}, więc [[wartość p]] = 2 × ${fmtFixed(k.tail, 4)} = ${fmtP(c.result.pValue)}. Przybliżenie dzwonem: ${fmtInt(k.m)} × ${fmtInt(k.n)} × ${fmtInt(k.m + k.n + 1)} / 12 = ${fmtInt(k.sd ** 2)}, odchylenie U = pierwiastek z ${fmtInt(k.sd ** 2)} = ${fmtFixed(k.sd, 1)}; ${fmtInt(k.u)} − ${fmtInt(CENTER)} = ${fmtInt(k.u - CENTER)}, z = ${fmtInt(k.u - CENTER)} / ${fmtFixed(k.sd, 1)} = ${fmtFixed(k.z, 2)}, p = ${fmtP(k.pBell)}.`;
    },
    why: (c) => `Wynik leży tuż za granicą ${fmtPct(ALPHA)}. Na pytanie „zwykle krócej?” dane odpowiadają „tak”, choć Welch dla średniej (p = ${fmtP(nums(c.data).welch)}) mówi „nie wiadomo”.`,
    formulas: (c) => {
      const k = nums(c.data);
      return [
        formula(term('wartość p', c.result.pValue, 3, 'p'), ['2', '×', term(`szansa U ≥ ${fmtInt(k.u)}`, k.tail, 4, 'ogon')]),
        formula(term('z', k.z, 2), ['(', term('U', k.u, 0, 'wynik'), '−', term('środek', CENTER, 0), ')', '/', term('odchylenie U', k.sd, 1)]),
      ];
    },
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: '[[test nieparametryczny|Nieparametryczny]] (zob. 7.14) znaczy „bez założenia o kształcie dzwonu”, nie „bez założeń”. Założenie (b) jest najczęściej łamane po cichu.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c.data);
      return `[[wielkość efektu|Wielkość efektu]] dają te same pary. Szansa przewagi = ${fmtFixed(k.share, 2)}: w ${fmtPct(k.share)} losowych par nowa wersja ładuje się szybciej. Przesunięcie Hodgesa–Lehmanna (Hodges–Lehmann shift) = mediana wszystkich ${fmtInt(k.pairs)} różnic po − przed = ${fmtNum(k.hl, 2)} s.`;
    },
    why: 'Ten sam rachunek par daje i test, i wielkość efektu — raz jako odsetek par, raz w sekundach typowej różnicy.',
    formulas: (c) => [uFormula(c), formula(term('przesunięcie Hodgesa–Lehmanna (s)', nums(c.data).hl, 2), [term(`mediana ${fmtInt(nums(c.data).pairs)} różnic po − przed`, nums(c.data).hl, 2)])],
    emphasize: () => ['wygrana'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `To [[test permutacyjny]] z lekcji 8.B1 z nową miarą: tasujemy etykiety „przed/po” ${fmtInt(sim.values.length)} razy i za każdym razem liczymy U (szansa przewagi to U / ${fmtInt(PAIRS)}, więc wyniki układają się tak samo). Wyników co najmniej tak daleko od ${fmtInt(CENTER)} jak nasz było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)} (wzór: ${fmtP(c.result.pValue)}).`;
    },
    why: 'Znany algorytm z nową miarą. Mann–Whitney to test permutacyjny na rangach, policzony raz na zawsze — słupki rozkładu U to dokładny wynik wszystkich możliwych tasowań.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c.data);
      return `Tak — gracz po zmianie zwykle czeka krócej: w ${fmtPct(k.share)} losowych par nowa wersja wygrywa (U = ${fmtInt(k.u)} z ${fmtInt(k.pairs)}, p = ${fmtP(c.result.pValue)}), typowa różnica ok. ${fmtNum(Math.abs(k.hl), 2)} s. Średni czas czekania nie musiał spaść (sesja ${sec(k.longest)}) i test tego nie twierdzi.`;
    },
    why: 'O średnią pyta Welch (8.B3), o medianę — test mediany Mooda (8.B7) albo bootstrap (8.B2). Mann–Whitney odpowiada na trzecie pytanie: kto zwykle wygrywa.',
    formulas: (c) => [uFormula(c)],
    emphasize: () => ['wynik', 'wygrana'],
  },
];

function phase01(t: number, a: number, b: number): number {
  return t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a);
}

const nullU: DiscreteNull = {
  kind: 'discrete',
  name: () => `rozkład U dla ${fmtInt(M)} + ${fmtInt(N)} sesji (wszystkie podziały)`,
  short: () => `rozkład U, ${fmtInt(M)} + ${fmtInt(N)}`,
  axisTitle: 'U (wygrane po)',
  statLabel: 'U',
  digits: 0,
  center: CENTER,
  pmf: () => Array.from(COUNTS, (cnt, x) => ({ x, p: cnt / PARTITIONS })),
};

/** U „po krótsze” dla tasowania: pary, w których wartość z grupy „przed” (b) przewyższa wartość z „po” (a). */
function uOf(a: Float64Array, b: Float64Array): number {
  let u = 0;
  for (let i = 0; i < b.length; i++) for (let j = 0; j < a.length; j++) u += a[j] < b[i] ? 1 : a[j] === b[i] ? 0.5 : 0;
  return u;
}

export default buildTestCard<Data>({
  id: '8.B5',
  title: 'Czy ładowania po zmianie są zwykle krótsze?',
  cardName: 'Mann–Whitney',
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_B5,
  question: (c) => {
    const k = nums(c.data);
    const mean = (xs: number[]): number => sumOf(xs) / xs.length;
    return `Taras, mocny sprzęt: czasy ładowania **${fmtInt(k.m)} sesji przed** zmianą kompresji i **${fmtInt(k.n)} sesji po**. Mediana spadła z **${fmtNum(k.medB, 2)} do ${fmtNum(k.medA, 2)} s**, ale średnia tylko z ${fmtNum(mean(c.data.before), 2)} do ${fmtNum(mean(c.data.after), 2)} s, bo jedno ładowanie po zmianie trwało **${sec(k.longest)}** — i Welch daje p = ${fmtP(k.welch)}. Producent pyta prosto: „czy gracz po zmianie **zwykle** czeka krócej?”. Jak odpowiedzieć na takie pytanie testem — i czym ono się różni od pytania o średnią i o medianę?`;
  },
  data: () => lessonData(),
  test: mw,
  card: {
    pytanie: 'zwykle krócej?',
    dane: (c) => `${fmtInt(c.data.before.length)} + ${fmtInt(c.data.after.length)} sesji`,
    miara: (c) => `U = ${fmtInt(c.result.statistic)} z ${fmtInt(c.data.before.length * c.data.after.length)}`,
    efekt: (c) => {
      const k = nums(c.data);
      return `${fmtFixed(k.share, 2)}; ${fmtNum(k.hl, 2)} s`;
    },
  },
  nullDist: nullU,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => permutationDraw(d.after, d.before, uOf)),
    axis: 'null',
    center: CENTER,
    lead: 'Tasujemy etykiety „przed/po” i liczymy U od nowa — histogram rośnie na tle słupków rozkładu dokładnego.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja (jedno ładowanie na sesję);' },
    { short: 'bez efektu: ten sam rozkład', text: 'w świecie bez efektu obie grupy mają **ten sam rozkład** (wymienialność) — nie tylko tę samą medianę; przy różnych rozrzutach test myli się (pułapka 3, poprawka w 8.B6);' },
    { short: 'remis = średnia ranga', text: 'remisy dostają średnią rangę; przy zaokrąglonych zapisach wartość p liczymy z poprawką na remisy (dzwonem), a nie z tablicy.' },
  ],
  steps,
  scene: (c) => keyImage({ before: c.data.before, after: c.data.after, matrix: c.reached('pary') ? 1 : 0, ranks: c.reached('rangi') ? 1 : 0 }),
  caption: (c) => (c.reached('swiat') ? 'Górą — sesje, macierz par i szereg rang; na dole — rozkład U w świecie bez efektu.' : 'Dwie kolumny sesji na osi logarytmicznej: niebieska przed zmianą, pomarańczowa po.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
