/**
 * LEKCJA 8.E4 „Testy Shapiro–Wilka i Lillieforsa” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.E4.md. Ten plik: dane, test, kroki i wiersze nakładki; obraz (wykres kwantyl–kwantyl, schodki, histogramy D) — scene.ts.
 * Test karty: Shapiro–Wilk na zestawie A (25 sesji Galerii). Lilliefors ma własne histogramy D w środkowym pasie (świat liczony raz w model.ts).
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, formula, stepOf, term, type CardCtx, type CardState, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { mean, median, sd } from '../../stats/describe';
import { shapiroWilk } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import {
  A_SESSIONS, ALPHA, BASE_MS, LOG_SD_B, N_A, N_B, QQ_EXTRA, QQ_SHIFT, STREAM_B, SW_RESAMPLES, WEAK_COUNT,
  lessonData, lilliefors, lillieforsOfData, lillieforsWorld, positions, setStats, shapiroDraw, sortedOf, wLimit, wMedian, wNullPdf, type Data,
} from './model';
import { PARAM_B, fmtPSci, lillieforsView, sceneActors, viewOf } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;
const f1 = (v: number): string => fmtFixed(v, 1);
const f2 = (v: number): string => fmtFixed(v, 2);
const f3 = (v: number): string => fmtFixed(v, 3);
const sessionsText = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const statsA = (c: C) => setStats(c.data.a);
const statsB = (c: C) => setStats(c.data.b);

const DRAWERS = new Map<number, (rng: Rng) => number>();
/** Jedno losowanie W dla n sesji z idealnego dzwonu (bufor pamiętany per n). */
function drawW(n: number): (rng: Rng) => number {
  let g = DRAWERS.get(n);
  if (!g) {
    g = shapiroDraw(n);
    DRAWERS.set(n, g);
  }
  return g;
}

// ───────────────────────────── wykres kwantyl–kwantyl zestawu A: odstępy od prostej ─────────────────────────────

interface QqRow {
  /** numer od najszybszej (1…n) */
  no: number;
  ms: number;
  /** miejsce w idealnym dzwonie (w odchyleniach od średniej) */
  z: number;
  /** czas, jaki wskazuje prosta (dzwon o średniej i odchyleniu tych samych sesji) */
  line: number;
  /** o ile sesja leży nad prostą (ujemne: pod) */
  excess: number;
}

function qqRows(xs: ArrayLike<number>): QqRow[] {
  const s = sortedOf(xs);
  const z = positions(s.length);
  const m = mean(s);
  const sdv = sd(s, 1);
  return Array.from(s, (ms, i) => ({ no: i + 1, ms, z: z[i], line: m + sdv * z[i], excess: ms - (m + sdv * z[i]) }));
}

/** Sesja leżąca najwyżej nad prostą (przy remisie pierwsza). */
const topExcess = (rows: QqRow[]): QqRow => rows.reduce((best, r) => (r.excess > best.excess ? r : best), rows[0]);
const weakRows = (rows: QqRow[]): QqRow[] => rows.slice(-WEAK_COUNT);
const aboveCount = (rows: QqRow[]): number => rows.filter((r) => r.excess > 0).length;

const ROWS_A = qqRows(A_SESSIONS);
const TOP_A = topExcess(ROWS_A);
const ABOVE_WEAK_A = aboveCount(weakRows(ROWS_A));
const BELOW_REST_A = ROWS_A.slice(0, ROWS_A.length - WEAK_COUNT).filter((r) => r.excess < 0).length;
const WEAK_LO = ROWS_A[ROWS_A.length - WEAK_COUNT].ms;
const WEAK_HI = ROWS_A[ROWS_A.length - 1].ms;

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_QQ = '8.E4-p-qq';
export const PREDICT_BIG = '8.E4-p-duza';

const predictQq: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_QQ,
  title: 'Gdzie wylądują wolne sesje',
  prompt:
    'Za chwilę ułożymy sesje na [[wykres kwantyl–kwantyl|wykresie kwantyl–kwantyl]]: pozioma pozycja punktu to miejsce, jakie ta wartość miałaby w idealnym dzwonie, a prosta to dzwon o średniej i odchyleniu tych samych sesji. **Gdzie wylądują najwolniejsze sesje, czyli słaby sprzęt?**',
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'na prostej' },
      { id: 'b', text: 'nad prostą, z prawej strony wykresu' },
      { id: 'c', text: 'pod prostą, z lewej strony wykresu' },
    ],
  },
  hints: [
    'Najwolniejsze sesje mają największe czasy klatki, więc w posortowanym szeregu stoją na samym końcu.',
    'Koniec szeregu to prawa strona osi poziomej. Zapytaj, czy dzwon o tej średniej i tym odchyleniu przewiduje, że sesje odskoczą aż tak daleko.',
    `Dla sesji nr ${TOP_A.no} prosta wskazuje ${f1(TOP_A.line)} ms, a sesja trwała ${f1(TOP_A.ms)} ms, więc leży nad prostą.`,
  ],
  explanation: `Wolne sesje leżą z prawej strony i nad prostą: ${ABOVE_WEAK_A} z ${WEAK_COUNT} najwolniejszych odskakuje w górę. Wygięcie w górę na prawym końcu wykresu to prawy ogon rozkładu.`,
  reveal: (answer) => {
    const picked = String(answer);
    const comment =
      picked === 'b'
        ? `Tak. Najwolniejsze sesje stoją na końcu szeregu, a dzwon o tej samej średniej i tym samym odchyleniu nie przewiduje, że odskoczą tak daleko: ${ABOVE_WEAK_A} z ${WEAK_COUNT} leży nad prostą.`
        : picked === 'a'
          ? `Na prostej leżałyby tylko wtedy, gdyby czasy układały się jak w dzwonie. Tu ${ABOVE_WEAK_A} z ${WEAK_COUNT} najwolniejszych sesji leży nad prostą: słaby sprzęt wyskakuje z dzwonu.`
          : 'Pod prostą z lewej strony leżałyby sesje szybsze, niż przewiduje dzwon. Najwolniejsze sesje są po prawej stronie osi, bo to koniec szeregu.';
    return { truthText: 'nad prostą, z prawej strony wykresu', verdict: picked === 'b' ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'b', wrong: 'a' },
};

const STATS_A_STATIC = setStats(A_SESSIONS);

const predictBig: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BIG,
  title: 'Które dane bardziej odbiegają od dzwonu',
  prompt: `Zestaw A to ${sessionsText(N_A)} Galerii (W = ${f3(STATS_A_STATIC.W)}, p = ${fmtP(STATS_A_STATIC.p)}). Zestaw B to ${fmtInt(N_B)} sesji Areny z wynikiem testu p poniżej 0,001. **Które dane bardziej odbiegają od dzwonu?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: `zestaw A (${sessionsText(N_A)}, p = ${fmtP(STATS_A_STATIC.p)})` },
      { id: 'b', text: `zestaw B (${sessionsText(N_B)}, p poniżej 0,001)` },
    ],
  },
  hints: [
    'Mała wartość p mówi o pewności, z jaką wykryto odchylenie.',
    'Przy tysiącach sesji test wykrywa także odchylenia, które ledwo widać na wykresie.',
    `W zestawie A wykres kwantyl–kwantyl ma wyraźne wygięcie (kwadrat korelacji ${f3(STATS_A_STATIC.r2)}); w zestawie B jest prawie prostą.`,
  ],
  explanation: 'p mówi, jak pewnie wykryto odchylenie, a nie jak duże ono jest. Wielkość odchylenia widać w W, w skośności i na wykresie.',
  reveal: (answer, state) => {
    const d = (state as CardState<Data>).data;
    const a = setStats(d.a);
    const b = setStats(d.b);
    const picked = String(answer);
    const base = `W zestawie A: W = ${f3(a.W)}, skośność ${f2(a.skew)}; w zestawie B: W = ${f3(b.W)}, skośność ${f2(b.skew)}.`;
    const comment =
      picked === 'a'
        ? `Tak. ${base} Zestaw B ma znacznie mniejszą wartość p, bo ma ${fmtInt(b.n)} sesji: tyle danych wykryje nawet drobne wygięcie.`
        : `Kusząca myśl, ale p mierzy pewność, nie wielkość. ${base} Zestaw B ma znacznie mniejszą wartość p, bo ma ${fmtInt(b.n)} sesji: tyle danych wykryje nawet drobne wygięcie.`;
    return { truthText: `zestaw A (W = ${f3(a.W)}, skośność ${f2(a.skew)})`, verdict: picked === 'a' ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'a', wrong: 'b' },
};

// ───────────────────────────── wzory ─────────────────────────────

const meanFormula = (c: C): LiveFormula => {
  const a = c.data.a;
  const total = a.reduce((x, y) => x + y, 0);
  return formula(term('średnia', mean(a), 1), [term('suma czasów klatki', total, 1), '/', term('liczba sesji', a.length, 0)]);
};

const levelFormulas = (c: C): LiveFormula[] => {
  const n = c.data.a.length;
  const row = topExcess(qqRows(c.data.a));
  const s = statsA(c);
  return [
    formula(term(`poziom dzwonu dla sesji nr ${row.no}`, (row.no - QQ_SHIFT) / (n + QQ_EXTRA), 3), [
      '(', term('numer sesji', row.no, 0), '−', term('poprawka', QQ_SHIFT, 3), ')', '/', '(', term('liczba sesji', n, 0), '+', term('poprawka', QQ_EXTRA, 2), ')',
    ]),
    formula(term(`czas na prostej dla sesji nr ${row.no}`, row.line, 1), [term('średnia', s.mean, 1), '+', term('odchylenie standardowe', s.sd, 2), '×', term('miejsce w dzwonie (w odchyleniach)', row.z, 2)]),
  ];
};

const shapiroFormulas = (c: C): LiveFormula[] => {
  const s = statsA(c);
  const num = stepOf(c.result, 'numerator');
  const ss = stepOf(c.result, 'ss');
  const r = Math.sqrt(s.r2);
  return [
    formula(term('W', c.result.statistic, 3, 'w'), [term('suma ważona', num, 3), '×', term('suma ważona', num, 3), '/', term('suma kwadratów odchyleń od średniej', ss, 2)],
      'Suma ważona to suma po parach skrajnych: waga × (i-ta od góry − i-ta od dołu); wagi są największe dla wartości skrajnych.'),
    formula(term('kwadrat korelacji punktów wykresu', s.r2, 3, 'r2'), [term('korelacja punktów wykresu', r, 3), '×', term('korelacja punktów wykresu', r, 3)]),
  ];
};

const lillieforsFormulas = (c: C): LiveFormula[] => {
  const l = lilliefors(c.data.a);
  const w = lillieforsOfData(c.data.a);
  return [
    formula(term('D', l.D, 3, 'd'), [term(`poziom schodków w ${f1(l.at)} ms`, l.stair, 3), '−', term(`poziom krzywej w ${f1(l.at)} ms`, l.curve, 3)]),
    formula(term('p z symulacji', w.p, 3, 'p'), [term('symulowane D co najmniej tak duże plus jeden', w.extreme + 1, 0), '/', term('wszystkie symulacje plus jeden', w.total + 1, 0)]),
  ];
};

const bigFormulas = (c: C): LiveFormula[] => {
  const a = statsA(c);
  const b = statsB(c);
  return [
    formula(term('odstęp od prostej, zestaw A', 1 - a.W, 3), ['1', '−', term('W zestawu A', a.W, 3)]),
    formula(term('odstęp od prostej, zestaw B', 1 - b.W, 3), ['1', '−', term('W zestawu B', b.W, 3)]),
  ];
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const s = statsA(c);
      return `${sessionsText(s.n)} Galerii ułożone w histogram: jeden kafelek to jedna sesja, kafelki leżą w stosach co ${fmtFixed(0.5, 1)} ms. Średni czas klatki sesji to ${f1(s.mean)} ms, odchylenie standardowe ${f2(s.sd)} ms (liczone przez (liczba sesji − 1), bo z próby szacujemy rozkład całości), mediana ${f1(median(c.data.a))} ms. [[Skośność]] wynosi ${f2(s.skew)}: dodatnia, bo prawy ogon jest dłuższy. Tworzy go ${fmtCount(WEAK_COUNT, 'sesja', 'sesje', 'sesji')} słabego sprzętu, od ${f1(WEAK_LO)} do ${f1(WEAK_HI)} ms.`;
    },
    why: 'Obaj analitycy patrzą tylko na p. „Czy dane są normalne” to jednak dwa pytania: czy odbiegają od dzwonu (odpowiada test) oraz jak bardzo i gdzie (odpowiada wykres i skośność). Zaczniemy od drugiego, bo to ono mówi, co z danymi robić.',
    formulas: (c) => [meanFormula(c)],
    emphasize: () => ['slabe'],
  },
  {
    id: 'qq',
    stage: 'miara',
    title: 'Wykres kwantyl–kwantyl względem dzwonu',
    predict: predictQq,
    what: (c) => {
      const n = c.data.a.length;
      const row = topExcess(qqRows(c.data.a));
      const s = statsA(c);
      return `Sesje ustawiamy od najszybszej do najwolniejszej i każdej dajemy miejsce na osi poziomej: tam, gdzie leżałaby w idealnym dzwonie. Dla i-tej od najmniejszej bierzemy poziom dzwonu (i − ${fmtFixed(QQ_SHIFT, 3)}) / (liczba sesji + ${f2(QQ_EXTRA)}). Sesja nr ${row.no} dostaje poziom ${f3((row.no - QQ_SHIFT) / (n + QQ_EXTRA))} (tyle dzwonu leży poniżej), czyli miejsce ${f2(row.z)} odchylenia powyżej średniej. Oś pionowa to czas klatki: ${f1(row.ms)} ms. Prosta to dzwon o średniej ${f1(s.mean)} ms i odchyleniu ${f2(s.sd)} ms: na niej ta sesja miałaby ${f1(row.line)} ms, a ma ${f1(row.ms)} ms.\n\nOdczyt: prosta to dzwon. Wygięcie w górę na prawym końcu to prawy ogon. Tu ${fmtInt(ABOVE_WEAK_A)} z ${fmtInt(WEAK_COUNT)} najwolniejszych sesji leży nad prostą, a z pozostałych ${fmtInt(n - WEAK_COUNT)} sesji pod nią leży ${fmtInt(BELOW_REST_A)}: wolne sesje podnoszą średnią i odchylenie, z których liczona jest prosta, więc reszta wypada pod nią.`;
    },
    why: 'Wykres pokazuje, jak i gdzie dane odbiegają od dzwonu; test powie tylko, czy odbiegają. Tu odpowiedź widać od razu: odbiega prawy koniec, czyli słaby sprzęt. W następnym kroku zamienimy „jak prosto leżą punkty” na jedną liczbę.',
    formulas: levelFormulas,
    animate: {
      duration: 3.5,
      lead: 'Kafelki sesji unoszą się z histogramu na wykres kwantyl–kwantyl, a potem wchodzi prosta.',
      frame: (_prev, next, t) => sceneActors(next, { ...viewOf(next), qq: ease(phase(t, 0, 0.7)), ref: phase(t, 0.7, 1) }),
    },
    emphasize: () => ['slabe'],
  },
  {
    id: 'shapiro',
    stage: 'miara',
    title: 'Shapiro–Wilk: jak prosto leżą punkty',
    what: (c) => {
      const s = statsA(c);
      return `[[Test Shapiro–Wilka]] (Shapiro–Wilk test) zamienia wykres na jedną liczbę W: im prościej leżą punkty, tym W bliżej 1. Słownie: W ≈ kwadrat [[korelacja|korelacji]] między czasami klatki a ich miejscami w idealnym dzwonie. Tu kwadrat korelacji wynosi ${f3(s.r2)}, a dokładne W = ${f3(s.W)}, bo test daje większe wagi wartościom skrajnym (wersja ze zwykłym kwadratem korelacji to test Shapiro–Francii). Wartość p dla ${sessionsText(s.n)}: ${fmtP(s.p)}. Skąd się bierze, pokazuje następny krok.`;
    },
    why: (c) => `Jedna liczba ze „prostości” wykresu: W = 1 to punkty idealnie na prostej, mniejsze W to większe wygięcie. Sama liczba niczego jeszcze nie rozstrzyga: czy ${f3(statsA(c).W)} to dużo, czy mało, mówi dopiero rozkład W w świecie bez efektu.`,
    formulas: shapiroFormulas,
    emphasize: () => ['r2'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat, w którym dane są z dzwonu',
    what: (c) => {
      const s = statsA(c);
      return `Wyobrażamy sobie świat, w którym dane naprawdę pochodzą z dzwonu ([[hipoteza zerowa]]). W takim świecie W dla ${sessionsText(s.n)} wynosi zwykle ok. ${f3(wMedian(s.n))} (mediana), a poniżej ${f3(wLimit(s.n))} spada w ${fmtPct(ALPHA)} zestawów. Nasze W = ${f3(s.W)} leży za tą granicą, w lewym ogonie (mała W to punkty daleko od prostej). Pole tego ogona to [[wartość p]] = ${fmtP(s.p)}.`;
    },
    why: `Wartość p mówi, jak często prawdziwy dzwon dawałby wykres co najmniej tak krzywy jak nasz. Nie mówi, jak krzywy jest nasz wykres, ani że dane „nie są normalne”: próg ${fmtPct(ALPHA)} to umowa. Symulacja w następnym kroku sprawdzi ten rozkład.`,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Losujemy ${fmtInt(sim.values.length)} razy po ${sessionsText(c.data.a.length)} z idealnego dzwonu i dla każdego zestawu liczymy W (średnia i odchylenie dzwonu nie mają znaczenia, bo W ich nie widzi). Zestawów z W nie większym niż nasze ${f3(c.result.statistic)} było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)} (wzór: ${fmtP(c.result.pValue)}).`;
    },
    why: (c) => {
      const p = c.result.pValue;
      const se = Math.sqrt((p * (1 - p)) / SW_RESAMPLES);
      const diff = c.sim ? Math.abs(c.sim.pValue - p) : 0;
      const verdict = diff <= 3 * se ? 'Różnica mieści się w losowym rozrzucie symulacji, więc wzór jest dobrym skrótem.' : 'Różnica jest większa niż losowy rozrzut symulacji, więc wzór jest tu tylko przybliżeniem.';
      return `Symulacja nie potrzebuje wzoru na rozkład W. Różni się od wzoru o ${f3(diff)}, a sama ma losowy rozrzut rzędu ${f3(se)}. ${verdict}`;
    },
  },
  {
    id: 'lilliefors',
    stage: 'swiat',
    title: 'Lilliefors: KS, gdy parametry są z danych',
    what: (c) => {
      const l = lilliefors(c.data.a);
      const w = lillieforsOfData(c.data.a);
      return `[[Test Lillieforsa]] (Lilliefors test) to [[test Kołmogorowa–Smirnowa dla jednej próby|test Kołmogorowa–Smirnowa]] (KS, Kolmogorov–Smirnov test, zob. 8.E2) dla dzwonu, w którym średnią i odchylenie liczymy z tych samych sesji: krzywa normalna o średniej ${f1(l.mean)} ms i odchyleniu ${f2(l.sd)} ms. Pomarańczowe schodki to [[dystrybuanta empiryczna]] sesji. Największy odstęp jest w ${f1(l.at)} ms: schodek stoi na poziomie ${f3(l.stair)}, krzywa na ${f3(l.curve)}, więc D = ${f3(l.stair)} − ${f3(l.curve)} = ${f3(l.D)}. W karcie testu wartość p Shapiro–Wilka to „SW”, a Lillieforsa „L”.\n\nŚrodkowy pas: ${fmtInt(w.total)} zestawów po ${sessionsText(c.data.a.length)} z dzwonu. Gdyby krzywa była ustalona z góry, 5% zestawów miałoby D powyżej ${f3(w.ksCrit)}, a nasze D dałoby p = ${f2(w.ksP)}. Gdy krzywą dopasowujemy do każdego zestawu osobno, jak u nas, granica spada do ${f3(w.crit)}, a p z symulacji wynosi ok. ${f2(w.p)}.`;
    },
    why: (c) => {
      const w = lillieforsOfData(c.data.a);
      return `Dopasowana krzywa przylega do schodków, bo jej średnia i odchylenie pochodzą z nich samych. Odstępy są więc mniejsze niż przy krzywej ustalonej z góry i potrzebna jest ostrzejsza granica; zwykła tablica KS dałaby p = ${f2(w.ksP)}, czyli za łagodnie (zob. 8.E2 i 8.E3). Shapiro–Wilk ma zwykle większą moc niż Lilliefors: tu p = ${fmtP(statsA(c).p)} kontra ${f2(w.p)}.`;
    },
    formulas: lillieforsFormulas,
    // świat Lillieforsa liczymy tu (raz, ok. 0,15 s), żeby klatki animacji go nie liczyły
    apply: () => {
      lillieforsWorld(N_A);
      return null;
    },
    animate: {
      duration: 5,
      lead: 'Schodki i dopasowana krzywa zastępują wykres, potem wchodzi odcinek D, a na końcu rosną histogramy D z symulacji.',
      frame: (_prev, next, t) => sceneActors(next, lillieforsView(viewOf(next), t)),
    },
    emphasize: () => ['d', 'symulacja'],
  },
  {
    id: 'duza',
    stage: 'efekt',
    title: 'Duża próba: p mierzy pewność, nie wielkość',
    predict: predictBig,
    controls: [PARAM_B],
    what: (c) => {
      const b = statsB(c);
      return `${sessionsText(b.n)} Areny: czas klatki to ${f1(BASE_MS)} ms razy losowy mnożnik, typowo o ok. ${fmtPct(LOG_SD_B)} większy albo mniejszy; mnożnik wychodzi większy i mniejszy równie często, ale duże odskoki w górę są dłuższe niż w dół ([[rozkład logarytmiczno-normalny]], lekko prawoskośny). Wykres kwantyl–kwantyl jest prawie prostą (kwadrat korelacji ${f3(b.r2)}), skośność wynosi ${f2(b.skew)}, W = ${f3(b.W)} — a p = ${fmtPSci(b.p)}. Na wykresie jest tylko część punktów: ze środka co kilkudziesiąty, oba końce w całości. Przełącznik „pokaż zestaw B” (pod sceną) zamienia go z powrotem na zestaw A; środkowy pas zestawia odczyty obu zestawów.`;
    },
    why: (c) => {
      const a = statsA(c);
      const b = statsB(c);
      return `p mówi, jak pewnie wykryto odchylenie, a nie jak duże ono jest. Wielkość widać w skośności i na wykresie: zestaw A ma skośność ${f2(a.skew)}, zestaw B ${f2(b.skew)}. „1 − W” też to pokazuje (${f3(1 - a.W)} wobec ${f3(1 - b.W)}), ale czytaj je ostrożnie: przy ${fmtCountCase(N_A, 'sesji', 'sesjach')} nawet idealny dzwon daje zwykle ok. ${f3(1 - wMedian(N_A))}. Przy ${fmtInt(b.n)} sesjach test wykrywa odchylenia, które niczemu nie szkodzą (zadanie 3).`;
    },
    formulas: bigFormulas,
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const a = statsA(c);
      const b = statsB(c);
      const w = lillieforsOfData(c.data.a);
      return `Zestaw A odbiega od dzwonu umiarkowanie: W = ${f3(a.W)}, skośność ${f2(a.skew)}, p = ${fmtP(a.p)} w teście Shapiro–Wilka i ok. ${f2(w.p)} w teście Lillieforsa. Powód widać na wykresie: ${fmtCount(WEAK_COUNT, 'sesja', 'sesje', 'sesji')} słabego sprzętu na prawym końcu. Zestaw B odbiega mało (W = ${f3(b.W)}, skośność ${f2(b.skew)}), choć p = ${fmtPSci(b.p)}: przy ${fmtInt(b.n)} sesjach test wykrywa niemal każde odchylenie.`;
    },
    why: (c) =>
      `Test normalności odpowiada na pytanie „czy dane odbiegają od dzwonu”, a nie „jak bardzo” ani „czy to szkodzi metodzie”. Dla zestawu A właściwy ruch to rozdzielić sprzęt (zob. 1.14) albo użyć metody odpornej lub [[bootstrap|bootstrapu]], a nie uznać dane za złe. Dla zestawu B [[test t]] dla średniej jest w porządku mimo p = ${fmtPSci(statsB(c).p)}: ważne jest, czy średnia ma w przybliżeniu normalny rozkład, a przy tylu sesjach ma ([[centralne twierdzenie graniczne]]).`,
    formulas: bigFormulas,
    emphasize: () => ['slabe'],
  },
];

// ───────────────────────────── świat bez efektu: rozkład W ─────────────────────────────

const wNull: ContinuousNull = {
  kind: 'continuous',
  name: () => `rozkład W dla ${sessionsText(N_A)} z idealnego dzwonu`,
  short: () => `W dla ${sessionsText(N_A)}`,
  axisTitle: 'miara W (1 = prosta)',
  statLabel: 'W',
  tails: 'less',
  digits: 3,
  domain: () => [0.75, 1],
  pdf: (x) => wNullPdf(x, N_A),
};

const card = buildTestCard<Data>({
  id: '8.E4',
  title: '„Dane nienormalne, p < 0,001” — i co z tego?',
  cardName: 'Shapiro–Wilk, Lilliefors',
  level: 'pogłębienie',
  requires: ['3.9'],
  defaultSeed: 1,
  question: (c) => {
    const a = statsA(c);
    const b = statsB(c);
    return `Galeria, ${sessionsText(a.n)} z różnym sprzętem (średni czas klatki sesji, ms). Analityk A zastosował [[test Shapiro–Wilka]] (Shapiro–Wilk test) i pisze: „p = ${fmtP(a.p)}, dane nienormalne, [[test t]] odpada”. Analityk B ma ${sessionsText(b.n)} z Areny i pisze: „p = ${fmtPSci(b.p)}, jeszcze gorzej”. Czy któreś z tych danych są „normalne” — i czy to w ogóle jest właściwe pytanie przed testem t?`;
  },
  data: (env) => lessonData(env.rng(STREAM_B)),
  test: (d) => shapiroWilk(d.a),
  card: {
    pytanie: 'dane normalne?',
    dane: (c) => `${sessionsText(c.data.a.length)} Galerii`,
    miara: (c) => `W = ${f3(c.result.statistic)}`,
    p: (c) => (c.reached('lilliefors') ? `SW ${fmtP(c.result.pValue)}; L ${f2(lillieforsOfData(c.data.a).p)}` : `SW ${fmtP(c.result.pValue)}`),
    efekt: (c) => `skośność ${f2(statsA(c).skew)}`,
  },
  nullDist: wNull,
  simulation: {
    kind: 'permutation',
    name: 'losowanie z idealnego dzwonu',
    resamples: SW_RESAMPLES,
    draw: (d, rng) => drawW(d.a.length)(rng),
    axis: 'null',
    tails: 'less',
    unit: ['zestaw', 'zestawy', 'zestawów'],
    lead: 'Losujemy kolejne zestawy sesji z idealnego dzwonu i liczymy W od nowa. Histogram rośnie na tle krzywej.',
  },
  assumptions: [
    { short: 'wartości niezależne', text: 'wartości są niezależne: jedna wartość na sesję, od różnych graczy, a nie kolejne pomiary tej samej sesji;' },
    {
      short: 'test normalności to nie zgoda na test t',
      text: `test normalności odpowiada na pytanie „czy dane odbiegają od dzwonu”, a nie „czy wolno użyć testu t”: test t dla średniej znosi umiarkowaną skośność już przy kilkudziesięciu sesjach ([[centralne twierdzenie graniczne]], lekcje 6.3 i 7.11), a przy ${fmtInt(N_B)} sesjach lekko skośnych danych jego fałszywe alarmy zostają przy ok. ${fmtPct(ALPHA)};`,
    },
    { short: 'metody nie wybieramy po teście', text: 'metody nie wybieramy po wyniku testu normalności: „najpierw test normalności, potem wybór testu” to jedna ze ścieżek w [[ogród rozwidlających się ścieżek|ogrodzie rozwidlających się ścieżek]] (zob. 7.9); lepiej z góry zdecydować, co chronimy: średnią czy typowy wynik.' },
  ],
  steps,
  params: [{ id: PARAM_B, label: `pokaż zestaw B (${fmtCount(N_B, 'sesja', 'sesje', 'sesji')})`, kind: 'toggle', default: true }],
  scene: (c) => sceneActors(c),
  caption: (c) =>
    c.stepId === 'lilliefors'
      ? 'Górny pas: schodki i krzywa. Środkowy: odstęp D w zestawach z dzwonu. Dolny: rozkład W (Shapiro–Wilk).'
      : c.stepId === 'duza' || c.stepId === 'zalozenia' || c.stepId === 'odpowiedz'
        ? 'Górny pas: wykres kwantyl–kwantyl. Środkowy: odczyty zestawów A i B. Dolny: rozkład W dla zestawu A.'
        : c.reached('swiat')
          ? 'Górny pas: wykres kwantyl–kwantyl zestawu A. Dolny: rozkład W w świecie, w którym dane są z dzwonu.'
          : c.reached('qq')
            ? 'Pozioma oś: miejsce w idealnym dzwonie. Prosta: dzwon o tej samej średniej i tym samym odchyleniu.'
            : 'Każdy kafelek to jedna sesja.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

/** Szablon pisze w ściądze „(liczba tasowań + 1)”, a tu losujemy zestawy z idealnego dzwonu (życzenie do szablonu: nazwa jednostki symulacji w ściądze). */
export default {
  ...card,
  sheet: {
    ...card.sheet,
    words: card.sheet.words.map((w) => (w.name === 'odpowiednik symulacyjny' ? { ...w, formula: w.formula.replace('liczba tasowań', 'liczba losowań') } : w)),
  },
};
