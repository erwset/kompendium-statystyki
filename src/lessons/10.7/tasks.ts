// Lekcja 10.7 — zadania: data zmiany na oko, koszt podziału ręcznie, kara na dwie zmiany, znajdź błąd.
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Env, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { mean } from '../../stats/describe';
import { acf, acfBands } from '../../stats/timeseries';
import {
  DAYS, DEFAULT_SEED_107, GAIN_FIRST, GAIN_THIRD, N_ALL, PENALTY_VALUES, SCAN_FIRST, SEG_DEFAULT, STREAM_TASK1, T1, TOLERANCE_DAYS, TRUE_CHANGES,
  bestRejected, matchesTruth, rangeVerdict, scanOf, segmentDays, splitAt, sumSq, taskOneSeries, topDates, widthOf,
} from './model';
import { FRAME_TASK, chartScene, fmtDays, fmtV, treeOverlay } from './scene';

const cm = (n: number): string => fmtCount(n, 'zmiana', 'zmiany', 'zmian');

// ── zadanie 1: data zmiany na oko ──
export const Z1_ID = '10.7-z1';
interface Z1State { xs: number[] }
const Y_T1: [number, number] = [2.5, 5.5];
const z1Demo = {
  params: [],
  init: (env: Env): Z1State => ({ xs: taskOneSeries(env.rng(STREAM_TASK1)) }),
  view(s: Z1State, env: Env) {
    const a = env.answers[Z1_ID];
    const base = { xs: s.xs, axisDays: T1.n, flat: true, yDomain: Y_T1, unit: 's', yTitle: 'czas ładowania (s)' };
    if (!Array.isArray(a)) return chartScene({ ...base, caption: `Czas ładowania Tarasu przez ${fmtInt(T1.n)} dni. Gdzie zmienił się poziom?` });
    const sc = scanOf(s.xs);
    return chartScene({
      ...base, frame: FRAME_TASK, changes: [sc.changeIndex], truth: [T1.at], guess: [Number(a[0]), Number(a[1])],
      valley: { cost: sc.cost, lo: 2, hi: T1.n - 2, tau: sc.changeIndex }, probs: { p: sc.probability, lo: sc.dateRange[0], hi: sc.dateRange[1] },
      caption: 'Jasny pas: Twój zakres. Przerywana kreska: prawdziwy dzień zmiany. Na dole: dolina kosztu i szanse dat.',
    });
  },
};
const Z1_XS = taskOneSeries(makeEnv(DEFAULT_SEED_107, {}).rng(STREAM_TASK1));
const Z1_SCAN = scanOf(Z1_XS);
const Z1_LOW = Z1_XS.indexOf(Math.min(...Z1_XS));
const z1: PredictTask = {
  kind: 'predykcja', id: Z1_ID, title: 'Wskaż datę zmiany, zanim zrobi to algorytm',
  prompt: `Na scenie ${fmtInt(T1.n)} dni średniego czasu ładowania Tarasu (dni 0–${T1.n - 1}). W tym czasie poziom zmienił się raz. **Zaznacz zakres dni, w którym zmienił się poziom.** Za trafienie uznamy zakres, który zawiera prawdziwy dzień i jest najwyżej dwa razy szerszy niż przedział algorytmu.`,
  input: { type: 'range', min: 0, max: T1.n - 1, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Szukaj miejsca, od którego kropki trzymają się innego poziomu, a nie jednej skrajnej kropki.',
    'Porównaj w myślach średnie kilku dni po obu stronach kandydata. Szum dnia jest podobny do wielkości zmiany, więc granica jest rozmyta na kilka dni.',
    'Algorytm robi to samo dla każdego dnia: koszt podziału = suma kwadratów odchyleń „przed” + „po”, najlepszy dzień to dno doliny, a przedział 95% obejmuje daty o łącznej szansie co najmniej 95%. Zaznacz kilka dni wokół miejsca, gdzie poziom wyraźnie się obniża.',
  ],
  explanation: 'Przedział algorytmu pochodzi ze skanu kosztu: daty z kosztem tylko trochę wyższym od najmniejszego dostają podobną szansę. Jedna najniższa kropka to zwykle szum na nowym poziomie, nie dzień zmiany.',
  demo: z1Demo,
  reveal(answer, state) {
    const xs = (state as Z1State).xs, sc = scanOf(xs), r = answer as [number, number];
    const verdict = rangeVerdict(r, T1.at, widthOf(sc));
    const algo = `Algorytm: ${fmtDays(sc.dateRange[0], sc.dateRange[1])}, najpewniejszy ${fmtInt(sc.changeIndex)} (szansa ${fmtPct(sc.probability[sc.changeIndex])}); prawdziwy dzień zmiany: ${fmtInt(T1.at)}.`;
    const c = verdict === 'trafione' ? 'Twój zakres obejmuje prawdziwy dzień i jest podobnie pewny jak rachunek.'
      : verdict === 'blisko' ? 'Zakres obejmuje prawdziwy dzień, ale jest dużo szerszy, niż pozwalają dane.'
        : 'Zakres nie obejmuje dnia zmiany: pojedyncze skrajne kropki to szum, a zmianę widać dopiero w poziomie wielu dni.';
    return { truthText: fmtDays(sc.dateRange[0], sc.dateRange[1]), verdict, comment: `${algo} ${c}` };
  },
  samples: { correct: [Z1_SCAN.dateRange[0], Z1_SCAN.dateRange[1]], wrong: Z1_LOW >= Z1_SCAN.dateRange[0] - 1 && Z1_LOW <= Z1_SCAN.dateRange[1] + 1 ? [0, 5] : [Z1_LOW, Z1_LOW] },
};

// ── zadanie 2: koszt podziału ręcznie ──
export const Z2 = [20, 20, 21, 18, 19, 18] as const;
export const Z2_K = 3;
const z2Split = (k: number): number => splitAt(Z2, k).cost;
const Z2_B = Z2.slice(0, Z2_K), Z2_A = Z2.slice(Z2_K);
const sq = (xs: readonly number[]): number[] => xs.map((v) => (v - mean(xs)) ** 2);
const z2: NumericTask = {
  kind: 'liczbowe', id: '10.7-z2', title: 'Koszt podziału po trzecim dniu',
  prompt: `${fmtInt(Z2.length)} dni czasu klatki: ${fmtList(Z2.map((v) => `${fmtInt(v)} ms`))}. **Policz koszt podziału po trzecim dniu**: „przed” to pierwsze trzy dni, „po” to ostatnie trzy. Podaj wynik z dwoma miejscami po przecinku.`,
  answer: z2Split(Z2_K), tolerance: 0.02, answerText: fmtV(z2Split(Z2_K)),
  mistakes: [
    { value: sumSq(Z2), message: 'To koszt bez podziału: odchylenia od średniej wszystkich sześciu dni. Każda część ma mieć własną średnią.' },
    { value: sumSq(Z2_B), message: 'To suma kwadratów tylko jednej części. Koszt podziału dodaje obie.' },
    { value: z2Split(2), message: 'To koszt podziału po drugim dniu. „Przed” to trzy pierwsze dni.' },
  ],
  hints: [
    'Każda część dostaje własną średnią; odchylenia liczysz od średniej swojej części.',
    `Średnia „przed” = (${Z2_B.join(' + ')}) / 3 = ${fmtV(mean(Z2_B))}; odchylenia: ${fmtList(Z2_B.map((v) => fmtSigned(v - mean(Z2_B), 2)))}.`,
    `Średnie: ${fmtV(mean(Z2_B))} i ${fmtV(mean(Z2_A))}. Kwadraty odchyleń: ${[...sq(Z2_B), ...sq(Z2_A)].map((v) => fmtFixed(v, 3)).join(' + ')} = ${fmtV(z2Split(Z2_K))}.`,
  ],
  solution: [
    `średnia „przed” = (${Z2_B.join(' + ')}) / 3 = ${fmtV(mean(Z2_B))}; średnia „po” = (${Z2_A.join(' + ')}) / 3 = ${fmtV(mean(Z2_A))}`,
    `koszt = suma kwadratów odchyleń „przed” + suma kwadratów odchyleń „po” = ${fmtFixed(sumSq(Z2_B), 3)} + ${fmtFixed(sumSq(Z2_A), 3)} = ${fmtV(z2Split(Z2_K))}`,
  ],
  explanation: `Pozostałe podziały: po 1. dniu ${fmtV(z2Split(1))}, po 2. dniu ${fmtV(z2Split(2))}, po 4. dniu ${fmtV(z2Split(4))}, po 5. dniu ${fmtV(z2Split(5))}; bez podziału ${fmtV(sumSq(Z2))}. Dno doliny wypada po trzecim dniu: tam poziom spada z ok. 20 do ok. 18 ms.`,
  samples: { correct: fmtV(z2Split(Z2_K)), wrong: fmtV(sumSq(Z2)) },
};

// ── zadanie 3: kara na dokładnie dwie zmiany ──
interface Z3State { penalty: number }
const Z3_OK = PENALTY_VALUES.filter((p) => matchesTruth(segmentDays(p).changes));
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '10.7-z3', title: 'Kara na dwie prawdziwe zmiany',
  prompt: `Te same ${fmtInt(N_ALL)} dni co w lekcji. **Ustaw karę tak, żeby algorytm znalazł dokładnie dwie zmiany, każdą w ±${TOLERANCE_DAYS} dni od prawdziwej** (przed dniem ${fmtInt(TRUE_CHANGES[0])} i przed dniem ${fmtInt(TRUE_CHANGES[1])}).`,
  demo: {
    params: [{ id: 'kara', label: 'kara', kind: 'slider', default: PENALTY_VALUES[1], min: PENALTY_VALUES[0], max: PENALTY_VALUES[PENALTY_VALUES.length - 1], values: [...PENALTY_VALUES], format: (v: number) => fmtNum(v, 2) }],
    init: (env: Env): Z3State => ({ penalty: Number(env.params.kara ?? PENALTY_VALUES[1]) }),
    view: (s: Z3State) => {
      const r = segmentDays(s.penalty);
      return chartScene({ xs: DAYS, axisDays: N_ALL, changes: r.changes, meanLabels: r.changes.length <= 4, tree: treeOverlay(r), flat: true, caption: `Kara ${fmtNum(s.penalty, 2)}: ${cm(r.changes.length)}.` });
    },
  },
  check(state) {
    const r = segmentDays((state as Z3State).penalty), rej = bestRejected(r);
    const status = `Znalezione zmiany: ${r.changes.length ? fmtList(r.changes.map((c) => `przed ${fmtInt(c)}`)) : 'brak'}; zysk najlepszego odrzuconego podziału: ${rej ? fmtV(rej.gain) : 'brak'}.`;
    return { ok: matchesTruth(r.changes), status };
  },
  hints: [
    `Zysk trzeciej, zbędnej zmiany wynosi ${fmtV(GAIN_THIRD)}: kara nie może być mniejsza.`,
    `Pierwszy podział całości ma zysk ${fmtV(GAIN_FIRST)}: kara musi być mniejsza, inaczej algorytm nie zajrzy w kawałki.`,
    `Każda wartość z przedziału od ${fmtV(GAIN_THIRD)} do ${fmtV(GAIN_FIRST)} działa; na suwaku: ${fmtList(Z3_OK.map((p) => fmtNum(p, 2)), 'albo')}.`,
  ],
  explanation: `Przy karze od ${fmtV(GAIN_THIRD)} do ${fmtV(GAIN_FIRST)} algorytm przyjmuje podziały o zyskach ${fmtV(GAIN_FIRST)} i ${fmtV(segmentDays(Z3_OK[0]).root.children[0].gain)}, a odrzuca ${fmtV(GAIN_THIRD)}. Szeroki zakres dobrych kar to dobry znak: dwie zmiany nie zależą od drobnego przesunięcia progu.`,
  samples: { correct: { kara: Z3_OK[Math.floor(Z3_OK.length / 2)] }, wrong: { kara: PENALTY_VALUES[3] } },
};

// ── zadanie 4: znajdź błąd ──
const LOW = 0.2, LOW_N = segmentDays(LOW).changes.length, NEXT = topDates(SCAN_FIRST, 2)[1];
/** Reszty od średnich odcinków przy karze domyślnej: dzień minus średnia jego odcinka. */
export const RESIDUALS: readonly number[] = DAYS.map((v, t) => v - SEG_DEFAULT.means[SEG_DEFAULT.changes.filter((c) => c <= t).length]);
export const AC_RAW = acf(DAYS, 1)[1], AC_RESID = acf(RESIDUALS, 1)[1], AC_BAND = acfBands(N_ALL);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '10.7-z4', title: 'Notatka po wykryciu zmiany',
  prompt: 'Które zdania notatki są błędne? Zaznacz wszystkie.',
  context: `Analityk przejrzał ${fmtInt(N_ALL)} dni czasu klatki w Arenie i napisał notatkę do zespołu.`,
  segments: [
    { id: 's1', text: `Najmniejszy koszt podziału wypada przed dniem ${fmtInt(SCAN_FIRST.changeIndex)}, więc hotfix wszedł dokładnie w dniu ${fmtInt(SCAN_FIRST.changeIndex)}.`, isError: true, why: `Dno doliny jest płaskie: przed dniem ${fmtInt(NEXT)} koszt jest prawie taki sam, a przedział 95% obejmuje ${fmtDays(SCAN_FIRST.dateRange[0], SCAN_FIRST.dateRange[1])}. Najlepszy dzień to nie data pewna.` },
    { id: 's2', text: 'Szanse dat liczę z różnic kosztu względem wariancji szumu.', isError: false, why: 'Tak działa przejście od kosztu do szansy: waga = e do potęgi (−różnica kosztu / (2 × wariancja szumu)).' },
    { id: 's3', text: `Przy karze ${fmtNum(LOW)} algorytm znalazł ${cm(LOW_N)}, więc szereg jest bardzo niestabilny.`, isError: true, why: 'Mała kara tnie sam szum. Liczba zmian zależy od kary, którą trzeba ustalić z góry; nie mówi o stabilności szeregu.' },
    { id: 's4', text: 'Po podziale sprawdziłem, czy dni nie mają pamięci: autokorelacja reszt (dzień minus średnia jego odcinka) jest bliska zera.', isError: false, why: `Słusznie: przy autokorelacji szumu (zob. 10.2) wariancja szumu i kara byłyby źle oszacowane, a algorytm ciąłby wolne wędrówki szumu. Sprawdza się reszty, nie surowe dni: sam skok poziomu daje dodatnią autokorelację. Tu surowe dni mają autokorelację przy przesunięciu o dzień ${fmtFixed(AC_RAW, 2)} (pas szumu ±${fmtFixed(AC_BAND, 2)}), a reszty od średnich odcinków ${fmtFixed(AC_RESID, 2)}.` },
  ],
  correctReasoning: `Zmiana nastąpiła najpewniej w ${fmtDays(SCAN_FIRST.dateRange[0], SCAN_FIRST.dateRange[1])} (najlepszy dzień ${fmtInt(SCAN_FIRST.changeIndex)}); datę wdrożenia szukamy w dzienniku w całym przedziale. Liczbę zmian podajemy przy karze ustalonej z góry, a nie dobranej po wyniku.`,
  hints: ['Jak płaskie jest dno doliny kosztu?', `Co robi kara ${fmtNum(LOW)} z szeregiem, w którym jest sam szum?`, `Błędne są dwa zdania: pierwsze (data to przedział ${fmtDays(SCAN_FIRST.dateRange[0], SCAN_FIRST.dateRange[1])}, nie jeden dzień) i trzecie (${cm(LOW_N)} to skutek małej kary, nie niestabilności).`],
  explanation: 'Metoda podaje datę z niepewnością i liczbę zmian zależną od kary. Obie rzeczy trzeba opisać w notatce wprost.',
  samples: { correct: ['s1', 's3'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
