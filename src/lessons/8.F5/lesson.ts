/**
 * LEKCJA 8.F5 „Test Mantela” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.F5.md. Ten plik: dane, test (wszystkie ułożenia sond), kroki karty, wiersze nakładki;
 * kluczowy obraz — scene.ts, maszyna tasowania — model.ts.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, drawPerData, formula, stepOf, term, type CardCtx, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { LiveFormula, ParamDef, PredictTask } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, HALL, Q95, LETTERS, LESSON_DATA, N, NULL_DOMAIN, RESAMPLES, STREAM_ANIM, exactDensity, factorial, identity, lessonData, mantelResult, naivePdf, numsOf, pairCount, pairList, pairName, rOf, rWithout, shuffleInPlace, type Data } from './model';
import { keyImage, pairIndex } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const PREDICT_P = '8.F5-p-swiat';
const PAIRS_N = pairCount(N);
/** Liczba sond, przy której przegląd wszystkich ułożeń przestaje być wykonalny (do przykładu w kroku symulacji). */
const MANY = 12;
const r3 = (v: number): string => fmtFixed(v, 3);
const sondy = (n: number): string => fmtCount(n, 'sonda', 'sondy', 'sond');
const pary = (n: number): string => fmtCount(n, 'para', 'pary', 'par');

/** Liczby kroków: z danych kroków (stałych), więc te same przy każdym ziarnie. */
const nums = (c: C) => numsOf(c.data);
const minMax = (d: Data): [number, number] => [Math.min(...d.v), Math.max(...d.v)];
/** Sonda o najdłuższym czasie klatki (pierwsza, gdy remis). */
const slowest = (d: Data): number => d.v.indexOf(Math.max(...d.v));

// ───────────────────────────── świat bez związku ─────────────────────────────

const nullDist: ContinuousNull = {
  kind: 'continuous',
  name: (r) => `r we wszystkich ${fmtInt(stepOf(r, 'arrangements'))} ułożeniach sond`,
  short: (r) => `${fmtInt(stepOf(r, 'arrangements'))} ułożeń`,
  axisTitle: 'korelacja par r',
  statLabel: 'r',
  digits: 3,
  domain: () => NULL_DOMAIN,
  pdf: (x, r) => exactDensity((r.details as { distribution: Float64Array }).distribution)(x),
  reference: { name: 'rachunek naiwny', pdf: (x, r) => naivePdf(x, stepOf(r, 'pairs')) },
};

/** Kolejne przestawienia pokazywane w animacji kroku „tasowanie” (tasowania z env, te same przy każdym wywołaniu). */
const ANIM_ORDERS = 6;
function animationOrder(c: C, t: number): Int32Array {
  const rng: Rng = c.env.rng(STREAM_ANIM);
  const order = identity(c.data.x.length);
  const k = Math.min(ANIM_ORDERS - 1, Math.floor(t * ANIM_ORDERS));
  for (let i = 0; i <= k; i++) shuffleInPlace(order, rng);
  return order;
}

// ───────────────────────────── wzory ─────────────────────────────

function pairFormulas(c: C): LiveFormula[] {
  const d = c.data;
  const [i, j] = pairList(d.x.length)[pairIndex(c)];
  const dx = Math.abs(d.x[i] - d.x[j]);
  const dz = Math.abs(d.z[i] - d.z[j]);
  const len = Math.hypot(dx, dz);
  const hi = Math.max(d.v[i], d.v[j]);
  const lo = Math.min(d.v[i], d.v[j]);
  return [
    formula(term('suma kwadratów różnic położenia', dx * dx + dz * dz, 0, 'para'), [term('różnica x', dx, 0), '×', term('różnica x', dx, 0), '+', term('różnica z', dz, 0), '×', term('różnica z', dz, 0)]),
    formula(term(`odległość ${pairName(i, j)}`, len, 1, 'para'), ['pierwiastek z (', term('suma kwadratów różnic położenia', dx * dx + dz * dz, 0, 'para'), ')']),
    formula(term(`różnica czasów ${pairName(i, j)}`, hi - lo, 1, 'para'), [term('dłuższy czas klatki', hi, 1), '−', term('krótszy czas klatki', lo, 1)], 'Różnica bez znaku: kolejność sond nie ma znaczenia.'),
  ];
}

function rFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const den = Math.sqrt(k.saa * k.sbb);
  return [
    formula(term('mianownik', den, 2), ['pierwiastek z (', term('suma kwadratów odchyleń odległości', k.saa, 1), '×', term('suma kwadratów odchyleń różnic', k.sbb, 3), ')']),
    formula(term('r', k.r, 3, 'wynik'), [term('suma iloczynów odchyleń', k.sab, 2), '/', term('mianownik', den, 2)]),
    formula(term('t naiwne', k.naiveT, 2, 'naiwne'), [term('r', k.r, 3), '×', term('pierwiastek z ((liczba par − 2) / (1 − r × r))', Math.sqrt((k.m - 2) / (1 - k.r ** 2)), 3)], 'Wzór z 8.F1: każda kropka jak niezależna obserwacja.'),
  ];
}

function pFormula(c: C): LiveFormula {
  const k = nums(c);
  return formula(term('wartość p', k.p, 3, 'p'), [term('ułożenia z r co najmniej tak dużym', k.exact.count, 0, 'ogon'), '/', term('wszystkie ułożenia', k.exact.total, 0)], 'Przy przeglądzie wszystkich ułożeń bez „+ 1”.');
}

function zOf(c: C): number {
  const k = nums(c);
  return k.r / k.sd;
}

// ───────────────────────────── predykcja przed krokiem „tasowanie” ─────────────────────────────

const predictP: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_P,
  title: 'Naiwne p było małe — a po tasowaniu sond?',
  prompt: `Rachunek naiwny (${pary(PAIRS_N)} jak niezależne obserwacje) dał jednostronnie p = ${fmtFixed(numsOf(LESSON_DATA).naiveP, 4)}. Gdy przetasujemy sondy, a nie pary, wartość p wyjdzie mniejsza, podobna czy większa?`,
  input: {
    type: 'choice',
    options: [
      { id: 'mniejsze', text: 'mniejsza niż naiwne p' },
      { id: 'podobne', text: 'podobna do naiwnego p' },
      { id: 'wieksze', text: 'większa niż naiwne p' },
    ],
  },
  hints: [
    `Zastanów się, ile sond stoi za ${pary(PAIRS_N)}.`,
    'Jedna sonda występuje w kilku parach naraz. Czy to wnosi tyle informacji, co nowa sonda?',
    'Niezależne są sondy, nie pary: mniej niezależnych jednostek to słabszy dowód, więc wartość p rośnie.',
  ],
  explanation: `Pary zbudowano z ${fmtInt(N)} sond. Sonda ${LETTERS[slowest(LESSON_DATA)]} (najdłuższy czas klatki) stoi w ${fmtInt(N - 1)} parach naraz. Test naiwny liczy każdą kropkę jak nową obserwację, więc przecenia dowód. Tasowanie sond liczy tylko to, co naprawdę niezależne.`,
  revealAt: 'swiat',
  reveal: (answer, state) => {
    const k = numsOf((state as { data: Data }).data);
    const truth = k.p > k.naiveP * 1.2 ? 'wieksze' : k.p < k.naiveP / 1.2 ? 'mniejsze' : 'podobne';
    const truthText = `${fmtP(k.p)} (naiwne: ${fmtFixed(k.naiveP, 4)})`;
    if (answer === truth) return { truthText, verdict: 'trafione', comment: `Tak: p z tasowania sond jest ${krotnie(k.p / k.naiveP, 1)} większe. Naiwny rachunek zawyżał pewność, bo jedna nietypowa sonda „głosuje” w ${fmtInt(N - 1)} parach.` };
    if (answer === 'podobne') return { truthText, verdict: 'daleko', comment: `Różnica jest duża (${krotnie(k.p / k.naiveP, 1)}). Pary dzielą sondy, więc ${pary(PAIRS_N)} niesie dużo mniej informacji niż ${pary(PAIRS_N)} niezależnych.` };
    return { truthText, verdict: 'daleko', comment: 'Odwrotnie: tasowanie sond jest ostrożniejsze od rachunku naiwnego, bo niezależnych jednostek jest tylko tyle, ile sond.' };
  },
  samples: { correct: 'wieksze', wrong: 'mniejsze' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const [lo, hi] = minMax(c.data);
      const n = c.data.x.length;
      return `Na planie Galerii (${fmtInt(HALL.w)} × ${fmtInt(HALL.d)} m) stoi ${sondy(n)}. Każda mierzy średni czas klatki z tygodnia: od ${fmtFixed(lo, 1)} do ${fmtFixed(hi, 1)} ms. Z ${sondy(n)} da się ułożyć ${pary(pairCount(n))}: ${n} × ${n - 1} / 2 = ${pairCount(n)}.`;
    },
    why: 'Pytanie nie dotyczy jednej kolumny liczb, tylko par: czy pary leżące blisko siebie są podobne pod względem czasu klatki. Dlatego w następnym kroku zapiszemy bliskość i podobieństwo w tej samej postaci.',
    formulas: (c) => {
      const n = c.data.x.length;
      return [formula(term('liczba par', pairCount(n), 0), [term('liczba sond', n, 0), '×', term('pozostałe sondy', n - 1, 0), '/', term('dwie sondy w parze', 2, 0)], 'Para A–B i para B–A to ta sama para, więc liczymy ją raz.')];
    },
  },
  {
    id: 'macierze',
    stage: 'miara',
    title: 'Dwie macierze odległości',
    controls: ['para'],
    what: (c) => {
      const d = c.data;
      const [i, j] = pairList(d.x.length)[pairIndex(c)];
      const dx = Math.abs(d.x[i] - d.x[j]);
      const dz = Math.abs(d.z[i] - d.z[j]);
      const hi = Math.max(d.v[i], d.v[j]);
      const lo = Math.min(d.v[i], d.v[j]);
      return `Dla każdej pary liczymy dwie liczby. Odległość w metrach = pierwiastek z (różnica x × różnica x + różnica z × różnica z): ${pairName(i, j)} = pierwiastek z (${fmtNum(dx)} × ${fmtNum(dx)} + ${fmtNum(dz)} × ${fmtNum(dz)}) = pierwiastek z ${fmtNum(dx * dx + dz * dz)} = ${fmtFixed(Math.hypot(dx, dz), 1)} m. Różnica czasów w milisekundach = dłuższy czas − krótszy czas: ${pairName(i, j)}: ${fmtFixed(hi, 1)} − ${fmtFixed(lo, 1)} = ${fmtFixed(hi - lo, 1)} ms. Tabela takich liczb dla każdej sondy z każdą to [[macierz odległości]] (distance matrix); mamy dwie, w metrach i w milisekundach.`;
    },
    why: (c) => `Przestrzeń i wartości zapisujemy tak samo, jako odległości między sondami, żeby dało się je porównać: czy sondy daleko od siebie mają też daleko do siebie czasy. Wiersz i kolumna to sonda (kolejność ${LETTERS[0]}–${LETTERS[c.data.x.length - 1]}); każda para stoi w tabeli dwa razy, więc dalej liczymy jedną połowę: ${pary(pairCount(c.data.x.length))}. Wybraną parę zmienisz suwakiem „para sond”.`,
    formulas: pairFormulas,
    emphasize: () => ['para'],
  },
  {
    id: 'korelacja',
    stage: 'miara',
    title: 'Miara: korelacja par',
    controls: ['para'],
    what: (c) => {
      const k = nums(c);
      return `Każda para to jedna kropka: odległość na osi poziomej, różnica czasów na pionowej (${fmtInt(k.m)} kropek). [[korelacja]] tych kropek, r = ${r3(k.r)}, to miara testowa. Liczymy ją tak: odchylenie każdej odległości od średniej odległości (${fmtFixed(k.meanA, 2)} m) razy odchylenie jej różnicy od średniej różnicy (${fmtFixed(k.meanB, 3)} ms), suma tych iloczynów (${fmtFixed(k.sab, 2)}) podzielona przez pierwiastek z (suma kwadratów odchyleń odległości × suma kwadratów odchyleń różnic). Szary odczyt: zwykły test korelacji z 8.F1 uznałby ${fmtInt(k.m)} kropek za ${fmtInt(k.m)} niezależnych obserwacji i dałby t = ${fmtFixed(k.naiveT, 2)}, p = ${fmtFixed(k.naiveP, 4)} (jednostronnie, jak test Mantela niżej). Zapamiętaj ten wynik.`;
    },
    why: 'Dodatnie r znaczy, że pary leżące dalej od siebie mają zwykle większą różnicę czasów klatki, czyli bliższe sondy są do siebie podobniejsze. Samo r nie mówi jeszcze, czy to więcej niż przypadek.',
    formulas: rFormulas,
    emphasize: () => ['wynik', 'trend'],
  },
  {
    id: 'tasowanie',
    stage: 'miara',
    title: 'Tasujemy sondy, nie pary',
    predict: predictP,
    what: (c) => {
      const n = c.data.x.length;
      const product = Array.from({ length: n }, (_, i) => n - i).join(' × ');
      return `Czasy klatki przeskakują między sondami, a odległości w metrach (macierz metrów i oś poziomą wykresu) zostają bez zmian. Macierz milisekund przestawia wiersze i kolumny razem: każda różnica nadal jest różnicą dwóch prawdziwych czasów, tylko przypisanych do innych miejsc. Czasy klatki można przypisać sondom na ${product} = ${fmtInt(factorial(n))} sposobów (pierwsza sonda ma ${n} możliwości, druga ${n - 1} i tak dalej), więc przejrzymy wszystkie. Cały sposób, czyli miara r i tasowanie sond, to [[test Mantela]] (Mantel test).`;
    },
    why: (c) => `Niezależne są sondy, nie pary: pary dzielą sondy (sonda ${LETTERS[slowest(c.data)]} stoi w ${fmtInt(c.data.x.length - 1)} parach naraz), więc nie wolno ich tasować osobno. Tasujemy to, co w świecie bez związku mogłoby zamienić się miejscami (zob. 7.1, [[wymienialność]]).`,
    animate: {
      duration: 4,
      lead: 'Czasy klatki przeskakują między sondami; macierz metrów stoi, macierz milisekund przestawia wiersze i kolumny razem.',
      frame: (_prev, next, t) => keyImage(next, animationOrder(next, t)),
    },
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez związku: wszystkie ułożenia',
    what: (c) => {
      const k = nums(c);
      return `Dla każdego z ${fmtInt(k.exact.total)} ułożeń liczymy r od nowa; razem tworzą świat bez związku. Nasze r = ${r3(k.r)} jest co najmniej tak duże w ${fmtInt(k.exact.count)} ułożeniach, więc [[wartość p]] = ${fmtInt(k.exact.count)} / ${fmtInt(k.exact.total)} = ${fmtP(k.p)} (jednostronnie: „bliżej = podobniej”). Szara przerywana krzywa to rachunek naiwny: węższa, więc dawała p = ${fmtFixed(k.naiveP, 4)}, czyli ${krotnie(k.p / k.naiveP, 1)} mniej.`;
    },
    why: (c) => {
      const k = nums(c);
      return `Rachunek naiwny zbyt łatwo uznaje ${r3(k.r)} za rzadkie. Prawdziwy świat bez związku jest szerszy: typowy rozrzut r wynosi ${r3(k.sd)}, a przy ${fmtInt(k.m)} niezależnych parach byłby ${r3(1 / Math.sqrt(k.m - 1))}.`;
    },
    formulas: (c) => [pFormula(c)],
    caption: 'Górny pas: wykres par; środek: macierze i czasy sond; dolny: świat bez związku. Szara przerywana krzywa to rachunek naiwny.',
    emphasize: () => ['wynik', 'ogon', 'p', 'naiwny'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Założenie (a) decyduje, czy wartość p jest uczciwa: bez wymienialności tasowanie sond nie odtwarza świata bez związku. Założenie (b) decyduje, czy test w ogóle zauważy związek. Gdy wartości zależą od miejsca, ale nie rosną z odległością (gorące miejsce w środku hali), p zostaje uczciwe, a test po prostu przeocza związek (zadanie 3).',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c);
      const n = k.n;
      return `r = ${r3(k.r)} leży ${fmtFixed(zOf(c), 2)} typowego rozrzutu nad środkiem świata bez związku: ${r3(k.r)} / ${r3(k.sd)} = ${fmtFixed(zOf(c), 2)}. Granica, poniżej której leży ${fmtPct(Q95)} ułożeń, to ${r3(k.q95)}, a nasze r leży ${k.r < k.q95 ? 'poniżej niej' : 'powyżej niej'}. W tej skali r bliskie 1 prawie się nie zdarza: dla tych ${fmtCountCase(n, 'sondy', 'sond')} i ich czasów żadne ułożenie nie daje r większego niż ${fmtFixed(k.rMax, 2)}, więc liczy się porównanie z ułożeniami, a nie sama wielkość r. Bez sond ${LETTERS[n - 2]} i ${LETTERS[n - 1]} korelacja par spada do ${fmtFixed(rWithout(c.data, [n - 2, n - 1]), 2)}: pomarańczowe kropki to pary z ich udziałem.`;
    },
    why: 'Typowy rozrzut r (odchylenie standardowe r we wszystkich ułożeniach, dzielnik = liczba ułożeń) mierzy, co daje sam przypadek. Liczba takich rozrzutów nad środkiem mówi, jak niezwykły jest wynik, niezależnie od tego, w jakiej skali leży r.',
    formulas: (c) => {
      const k = nums(c);
      return [formula(term('r w typowych rozrzutach', zOf(c), 2, 'wynik'), [term('r', k.r, 3, 'wynik'), '/', term('typowy rozrzut r', k.sd, 3)])];
    },
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c);
      return `Zamiast przeglądać wszystkie ${fmtInt(k.exact.total)} ułożeń, tasujemy sondy losowo ${fmtInt(sim.values.length)} razy i liczymy r. Wyników co najmniej tak dużych jak nasze było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)}. Przegląd wszystkich ułożeń dał ${fmtP(k.p)}; różnica to szum losowania.`;
    },
    why: `Przy kilkunastu sondach wszystkich ułożeń nie da się przejrzeć (już przy ${fmtCountCase(MANY, 'sondzie', 'sondach')} jest ich ${fmtInt(factorial(MANY))}), a losowe tasowania dają to samo p z dokładnością do szumu. To ten sam pomysł co [[test permutacyjny]] (zob. 8.F3), tylko tasujemy sondy, nie wiersze danych.`,
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c);
      const n = k.n;
      const sig = k.p < ALPHA;
      return `Dane są zgodne z „bliżej = podobniej” (r = ${r3(k.r)}), ale ${sondy(n)} to ${sig ? 'wystarczająco, żeby odrzucić przypadek' : 'za mało, żeby wykluczyć przypadek'}: p = ${fmtP(k.p)} ${sig ? 'jest poniżej' : 'leży powyżej'} granicy ${fmtNum(ALPHA * 100)}%. Różnicę robią głównie sondy ${LETTERS[n - 2]} i ${LETTERS[n - 1]} po wschodniej stronie hali. Naiwne p = ${fmtFixed(k.naiveP, 4)} dałoby fałszywą pewność.`;
    },
    why: 'Brak dowodu to nie dowód braku: przy tak małej liczbie sond związek może istnieć, ale tych danych nie da się odróżnić od przypadku. Korelacja odległości z podobieństwem nie mówi też o przyczynie: wspólną przyczyną może być coś, co zmienia się wzdłuż hali (zob. 11.1).',
    formulas: (c) => [pFormula(c)],
  },
];

const params: ParamDef[] = [
  {
    id: 'para',
    label: 'para sond',
    help: 'Wybiera parę pokazaną na planie i w macierzach.',
    kind: 'choice',
    default: '0',
    options: pairList(N).map(([i, j], k) => ({ value: String(k), label: pairName(i, j) })),
  },
];

export default buildTestCard<Data>({
  id: '8.F5',
  title: 'Bliskie sondy, podobne czasy klatki?',
  cardName: 'Mantela',
  level: 'dodatek',
  requires: ['8.F1', '8.F3'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c);
    const d = c.data;
    return `W Galerii (${fmtInt(HALL.w)} × ${fmtInt(HALL.d)} m) stoi ${sondy(k.n)} pomiarowych; każda mierzy średni czas klatki z tygodnia: ${d.v.map((v) => fmtFixed(v, 1)).join('; ')} ms. Grafik twierdzi: „sondy blisko siebie mają podobne czasy klatki, więc wydajność zależy od miejsca”. Z ${sondy(k.n)} jest ${pary(k.m)}; korelacja odległości między sondami z różnicą ich czasów klatki wynosi **${fmtFixed(k.r, 2)}**. Czy bliskość w przestrzeni naprawdę wiąże się z podobieństwem wartości, skoro pary nie są od siebie niezależne?`;
  },
  data: () => lessonData(),
  test: (d) => mantelResult(d) as TestResult,
  card: {
    pytanie: 'bliżej = podobniej?',
    dane: (c) => `${sondy(c.data.x.length)}, ${pary(pairCount(c.data.x.length))}`,
    miara: (c) => `r = ${r3(c.result.statistic)}`,
    efekt: (c) => `${fmtFixed(zOf(c), 2)} rozrzutu`,
  },
  nullDist,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie sond',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => {
      const s = numsOf(d).setup;
      const order = new Int32Array(s.n);
      return (rng) => {
        for (let i = 0; i < s.n; i++) order[i] = i;
        shuffleInPlace(order, rng);
        return rOf(s, order);
      };
    }),
    axis: 'null',
    lead: 'Tasujemy sondy (nie pary) i liczymy r od nowa; histogram rośnie na tle krzywej z przeglądu wszystkich ułożeń.',
  },
  assumptions: [
    { short: 'sondy wymienialne bez związku', text: 'w świecie bez związku sondy są wymienialne: te same warunki pomiaru, ten sam tydzień, więc każde przypisanie czasów sondom jest równie prawdopodobne;' },
    { short: 'związek mniej więcej prostoliniowy', text: 'związek „bliżej = podobniej” jest w przybliżeniu prostoliniowy w odległości; gorące miejsce w środku hali go łamie (zadanie 3).' },
  ],
  steps,
  params,
  scene: (c) => keyImage(c),
  caption: (c) => (c.reached('efekt') ? 'Każda kropka to jedna para sond; pomarańczowe to pary z udziałem dwóch sond po wschodniej stronie hali.' : c.reached('korelacja') ? 'Każda kropka to jedna para sond.' : 'Plan Galerii: kulka to sonda, przy niej litera i średni czas klatki.'),
  sandbox,
  traps,
  fixedTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
