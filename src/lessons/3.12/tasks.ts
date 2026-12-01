/**
 * Lekcja 3.12 — zadania: (1) ładowanie z lekcji 3.9 ponad 10 s, (2) średnia na mocnym sprzęcie,
 * (3) predykcja: ile z 10 000 sesji ponad 50 min, (4) dopasuj medianę i σ do czasów ładowania,
 * (5) dobierz rozkład do opisu, (6) znajdź błąd w raporcie.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import { normalSf } from '../../stats/dist';
import type { Demo, FindErrorTask, ManipulationTask, MethodTask, NumericTask, PredictTask, Readout, Task } from '../../engine/types';
import {
  BELL,
  DEFAULT_SEED,
  E_HALF_SQ,
  HALF_SQ,
  LOAD39,
  LOAD_MED,
  LOAD_SIGMA,
  MEAN_SHOWN,
  MED,
  MED_STRONG,
  N,
  P_DOUBLE,
  SIGMA,
  STREAM_MACHINE,
  T1_BELL,
  T1_LN,
  T1_MED,
  T1_P,
  T1_SIG,
  T1_Z,
  T2_MEAN,
  T4,
  TOTAL_MEAN,
  TOTAL_MED,
  TOTAL_N,
  Z_DOUBLE,
  binCounts,
  countAbove,
  countBetween,
  dataStats,
  drawLoads,
  drawLogMult,
  eShown,
  onGrid,
  sessions,
} from './model';
import { BOX_SMALL, SMALL_CAM, SMALL_TOP, chartActors, curvePoints, frame, lnPdf, logNormalPdf, sesji, sessionChart } from './scene';

const pctT = (x: number, d = 1): string => `${fmtFixed(100 * x, d)}%`;

// ───────────────────────────── 1. ładowanie ponad 10 s ─────────────────────────────

const T1_ANS = 100 * T1_P;
const z1: NumericTask = {
  kind: 'liczbowe',
  id: '3.12-z1',
  title: 'Ładowanie dłuższe niż 10 s',
  unit: '%',
  prompt: `Czas ładowania sceny z lekcji 3.9 (średnia ${fmtInt(LOAD39.mean)} s, odchylenie ${fmtInt(LOAD39.sd)} s) jest logarytmiczno-normalny: mediana ${fmtNum(T1_MED, 1)} s, [[odchylenie w skali logarytmicznej]] ${fmtNum(T1_SIG, 2)}. **Jaki odsetek ładowań trwa dłużej niż ${fmtInt(LOAD39.limit)} s?** Podaj w procentach z jednym miejscem po przecinku.`,
  answer: T1_ANS,
  tolerance: 0.46,
  answerText: pctT(T1_P),
  mistakes: [
    { value: 0, tolerance: 0.05, message: 'Wynik z policzony na sekundach, bez logarytmu, wychodzi absurdalnie daleko w ogonie. Próg i medianę trzeba najpierw zamienić na logarytmy.' },
    { value: 100 * T1_BELL, tolerance: 0.2, message: 'To wynik z dzwonu na sekundach (średnia i odchylenie z lekcji 3.9). Czas ładowania ma długi ogon: licz na logarytmach.' },
    { value: 100 - T1_ANS, tolerance: 0.4, message: 'To szansa przeciwna: ładowania krótsze niż próg. Pytanie dotyczy dłuższych.' },
  ],
  hints: [
    `Przejdź na logarytmy: potrzebne są ln ${fmtInt(LOAD39.limit)} i ln ${fmtNum(T1_MED, 1)}.`,
    `Wynik z = (ln ${fmtInt(LOAD39.limit)} − ln ${fmtNum(T1_MED, 1)}) / ${fmtNum(T1_SIG, 2)} = ${fmtNum(T1_LN, 3)} / ${fmtNum(T1_SIG, 2)} = ${fmtFixed(T1_Z, 2)}.`,
    `Pole dzwonu na prawo od ${fmtFixed(T1_Z, 2)} to ${fmtFixed(T1_P, 3)}, czyli ${pctT(T1_P)}.`,
  ],
  solution: [
    `ln ${fmtInt(LOAD39.limit)} − ln ${fmtNum(T1_MED, 1)} = ln(${fmtInt(LOAD39.limit)} / ${fmtNum(T1_MED, 1)}) = ${fmtNum(T1_LN, 3)}`,
    `wynik z = ${fmtNum(T1_LN, 3)} / ${fmtNum(T1_SIG, 2)} = ${fmtFixed(T1_Z, 2)}`,
    `szansa = pole dzwonu na prawo od ${fmtFixed(T1_Z, 2)} = ${fmtFixed(T1_P, 3)}, czyli ${pctT(T1_P)}`,
  ],
  explanation: `Na logarytmach czas ładowania jest dzwonem, więc wynik z liczymy z ln progu i ln mediany. Dzwon na sekundach dałby ${pctT(T1_BELL)}, prawie dwa razy za mało, bo nie widzi długiego ogona.`,
  samples: { correct: fmtNum(T1_ANS, 1), wrong: fmtNum(100 * T1_BELL, 1) },
};

// ───────────────────────────── 2. średnia na mocnym sprzęcie ─────────────────────────────

const E_S = eShown(SIGMA);
const E_SQ = eShown(SIGMA * SIGMA);
const z2: NumericTask = {
  kind: 'liczbowe',
  id: '3.12-z2',
  title: 'Średnia sesja na mocnym sprzęcie',
  unit: 'min',
  prompt: `Na mocnym sprzęcie mediana długości sesji to ${fmtInt(MED_STRONG)} min, σ = ${fmtNum(SIGMA, 1)}. **Ile wynosi średnia długość sesji?** Podaj w minutach z jednym miejscem po przecinku.`,
  answer: T2_MEAN,
  tolerance: 0.2,
  answerText: `${fmtFixed(T2_MEAN, 1)} min`,
  mistakes: [
    { value: MED_STRONG, tolerance: 0.2, message: 'To mediana. Przy ogonie w prawo średnia jest większa od mediany.' },
    { value: MED_STRONG * E_SQ, tolerance: 0.3, message: 'W wykładniku jest σ² podzielone przez 2, a tu zabrakło dzielenia.' },
    { value: MED_STRONG * E_S, tolerance: 0.3, message: 'W wykładniku stoi σ² / 2, a nie samo σ.' },
  ],
  hints: ['Średnia = mediana × e^(σ² / 2).', `σ² / 2 = ${fmtNum(SIGMA * SIGMA, 2)} / 2 = ${fmtNum(HALF_SQ, 2)}.`, `e^${fmtNum(HALF_SQ, 2)} = ${fmtFixed(E_HALF_SQ, 3)}, więc średnia = ${fmtInt(MED_STRONG)} × ${fmtFixed(E_HALF_SQ, 3)} = ${fmtFixed(MED_STRONG * E_HALF_SQ, 1)} min.`],
  solution: [`σ² / 2 = ${fmtNum(SIGMA * SIGMA, 2)} / 2 = ${fmtNum(HALF_SQ, 2)}`, `średnia = mediana × e^${fmtNum(HALF_SQ, 2)} = ${fmtInt(MED_STRONG)} × ${fmtFixed(E_HALF_SQ, 3)} = ${fmtFixed(MED_STRONG * E_HALF_SQ, 1)} min`],
  explanation: `Stosunek średnia / mediana zależy tylko od σ: przy σ = ${fmtNum(SIGMA, 1)} wynosi ${fmtFixed(E_HALF_SQ, 3)} na każdym sprzęcie. Na średnim sprzęcie to ${fmtInt(MED)} → ${fmtFixed(MEAN_SHOWN, 1)} min, na mocnym ${fmtInt(MED_STRONG)} → ${fmtFixed(T2_MEAN, 1)} min.`,
  samples: { correct: fmtNum(T2_MEAN, 1), wrong: fmtInt(MED_STRONG) },
};

// ───────────────────────────── 3. predykcja: ile ponad godzinę ─────────────────────────────

interface Z3State {
  v: Float64Array;
}
const z3Cache = new Map<number, Float64Array>();
/** Próg zadania 3 (min): inny niż godzina z kroków 6 i 8, żeby odpowiedzi nie dało się przepisać z lekcji. */
export const Z3_T = 50;
const Z3_LN = Math.log(Z3_T / MED);
const Z3_Z = Z3_LN / SIGMA;
/** Szansa sesji dłuższej niż Z3_T: pole dzwonu na prawo od wyniku z na logarytmach (scipy: 0,0372). */
export const Z3_P = normalSf(Z3_Z);
/** Dzwon o tej samej średniej i odchyleniu w minutach (scipy: ok. 162 z 10 000). */
const Z3_BELL = BELL.sf(Z3_T);
const Z3 = { lo: 300, hi: 450, nearLo: 200, nearHi: 600 };
const z3Demo: Demo<Z3State> = {
  params: [],
  init(env) {
    let v = z3Cache.get(env.seed);
    if (!v) z3Cache.set(env.seed, (v = sessions(drawLogMult(env, STREAM_MACHINE))));
    if (z3Cache.size > 8) z3Cache.clear();
    return { v };
  },
  view(s) {
    const ch = chartActors(sessionChart({ id: 'z3-', box: BOX_SMALL, v: s.v, med: MED, sig: SIGMA, log: false, markers: [{ key: 'prog', value: Z3_T, text: `${fmtInt(Z3_T)} min`, row: 0, tag: 'ogon' }] }));
    return frame(SMALL_CAM, ch.actors, ch.labels, `${sesji(N)} z maszyny: mediana ${fmtInt(MED)} min, σ = ${fmtNum(SIGMA, 1)}`, `słupki: sesje · krzywa: rozkład logarytmiczno-normalny · kreska: ${fmtInt(Z3_T)} min`, `Ile słupków leży na prawo od kreski ${fmtInt(Z3_T)} min?`, SMALL_TOP);
  },
};
const Z3_RATIO = fmtFixed(Z3_T / MED, 2);
const z3: PredictTask = {
  kind: 'predykcja',
  id: '3.12-z3',
  title: `Ile sesji ponad ${fmtInt(Z3_T)} min`,
  prompt: `Maszyna z lekcji wypuściła ${sesji(N)} (mediana ${fmtInt(MED)} min, σ = ${fmtNum(SIGMA, 1)}). **Ile z nich będzie dłuższych niż ${fmtInt(Z3_T)} min?** Wpisz liczbę sesji.`,
  input: { type: 'number', min: 0, max: N, step: 1, format: (v) => sesji(v) },
  hints: [
    `Przejdź na logarytmy: ile odchyleń σ dzieli ln ${fmtInt(Z3_T)} od ln mediany?`,
    `Wynik z = ln(${fmtInt(Z3_T)} / ${fmtInt(MED)}) / ${fmtNum(SIGMA, 1)} = ln ${Z3_RATIO} / ${fmtNum(SIGMA, 1)}.`,
    `ln ${Z3_RATIO} = ${fmtFixed(Z3_LN, 3)}, wynik z ≈ ${fmtFixed(Z3_Z, 2)}; pole dzwonu na prawo ≈ ${fmtFixed(Z3_P, 4)}, więc ok. ${sesji(Math.round(N * Z3_P))}.`,
  ],
  explanation: `Na logarytmach: wynik z = ln(${fmtInt(Z3_T)} / ${fmtInt(MED)}) / ${fmtNum(SIGMA, 1)} = ${fmtFixed(Z3_LN, 3)} / ${fmtNum(SIGMA, 1)} ≈ ${fmtFixed(Z3_Z, 2)}, a za nim leży ok. ${pctT(Z3_P)} pola dzwonu, czyli ok. ${fmtInt(N * Z3_P)} z ${fmtInt(N)}. Liczba z jednego losowania skacze o kilkanaście sesji wokół tej wartości.`,
  demo: z3Demo,
  reveal(answer, state) {
    const g = Number(answer);
    const c = countAbove((state as Z3State).v, Z3_T);
    const truthText = `ze wzoru ok. ${fmtInt(N * Z3_P)}; w tym losowaniu ${sesji(c)}`;
    if (g >= Z3.lo && g <= Z3.hi) return { truthText, verdict: 'trafione', comment: `Trafione: za wynikiem z ok. ${fmtFixed(Z3_Z, 2)} leży ok. ${pctT(Z3_P)} sesji.` };
    if (g < Z3.nearLo) return { truthText, verdict: 'daleko', comment: `Za mało. Dzwon o tej samej średniej i odchyleniu w minutach dałby ok. ${fmtInt(N * Z3_BELL)}, bo nie widzi długiego ogona. Licz na logarytmach.` };
    if (g > Z3.nearHi) return { truthText, verdict: 'daleko', comment: `Za dużo: ${fmtInt(Z3_T)} min to ${Z3_RATIO} razy mediana, ok. ${fmtNum(Z3_Z, 1)} σ na skali logarytmicznej. Za takim progiem zostaje ok. ${pctT(Z3_P)}, a nie 10% czy więcej.` };
    return { truthText, verdict: 'blisko', comment: `Dobry kierunek, ale rachunek nieprecyzyjny: wynik z = ln ${Z3_RATIO} / ${fmtNum(SIGMA, 1)}, pole za nim ok. ${pctT(Z3_P)}.` };
  },
  samples: { correct: Math.round(N * Z3_P), wrong: Math.round(N * Z3_BELL) },
};

// ───────────────────────────── 4. dopasuj medianę i σ do ładowań ─────────────────────────────

const L_DOMAIN: [number, number] = [0, 20];
const L_BIN = 0.5;
const LL_DOMAIN: [number, number] = [0, 3.5];
const LL_BIN = 0.0875;
interface Z4State {
  med: number;
  sig: number;
  log: boolean;
  v: Float64Array;
}
const z4Demo: Demo<Z4State> = {
  params: [
    { id: 'mediana', label: 'Mediana krzywej (s)', kind: 'slider', default: T4.start.med, min: T4.med.min, max: T4.med.max, step: T4.med.step, format: (v) => `${fmtNum(v, 2)} s` },
    { id: 'sigma', label: 'σ krzywej', kind: 'slider', default: T4.start.sig, min: T4.sig.min, max: T4.sig.max, step: T4.sig.step, format: (v) => fmtNum(v, 2) },
    { id: 'log', label: 'Oś pozioma: skala logarytmiczna', kind: 'toggle', default: false },
  ],
  init: (env) => ({ med: onGrid(env.params.mediana, T4.med, T4.start.med), sig: onGrid(env.params.sigma, T4.sig, T4.start.sig), log: env.params.log === true, v: drawLoads(env) }),
  view(s) {
    const dom = s.log ? LL_DOMAIN : L_DOMAIN;
    const bin = s.log ? LL_BIN : L_BIN;
    const nb = Math.round((dom[1] - dom[0]) / bin);
    const { counts } = binCounts(s.v, dom[0], bin, nb, s.v.length, !s.log, s.log ? Math.log : undefined);
    const f = s.log ? (u: number): number => T4.n * bin * lnPdf(u, s.med, s.sig) : (x: number): number => T4.n * bin * logNormalPdf(x, s.med, s.sig);
    const peak = s.log ? f(Math.log(s.med)) : f(s.med * Math.exp(-s.sig * s.sig));
    const top = 1.2 * Math.max(...counts, peak);
    const at = (x: number): number => (s.log ? Math.log(x) : x);
    const ch = chartActors({
      id: 'z4-',
      box: BOX_SMALL,
      visible: true,
      domain: dom,
      top,
      bars: counts.map((c, i) => {
        const a = dom[0] + i * bin;
        return { lo: a, hi: a + bin, h: c, info: s.log ? `${fmtNum(Math.exp(a), 1)}–${fmtNum(Math.exp(a + bin), 1)} s: ${fmtInt(c)}` : `${fmtNum(a, 1)}–${fmtNum(a + bin, 1)} s: ${fmtInt(c)}` };
      }),
      lines: [{ key: 'krzywa', points: curvePoints(s.log ? dom : [0.02, dom[1]], f), color: 'ink', width: 2.5, tags: ['krzywa'] }],
      markers: [
        { key: 'lo', value: at(s.med / Math.exp(s.sig)), text: '÷ e^σ', row: 0, tag: 'pas' },
        { key: 'med', value: at(s.med), text: 'mediana krzywej', row: 1, tag: 'mediana' },
        { key: 'hi', value: at(s.med * Math.exp(s.sig)), text: '× e^σ', row: 2, tag: 'pas' },
      ],
      xTicks: s.log ? [1, 2, 5, 10, 20].map(Math.log) : [0, 5, 10, 15, 20],
      xFmt: s.log ? (u) => fmtNum(Math.exp(u), 1) : (x) => fmtInt(x),
      yTicks: niceTicks(0, top, 4),
      yFmt: fmtInt,
      xTitle: s.log ? 'czas ładowania (s, skala logarytmiczna)' : 'czas ładowania (s)',
      yTitle: 'ładowania',
    });
    return frame(SMALL_CAM, ch.actors, ch.labels, `${fmtInt(T4.n)} czasów ładowania, sprzęt średni`, 'słupki: ładowania · krzywa: z suwaków · kreski: mediana krzywej ÷ i × e^σ', 'Dopasuj krzywą do słupków dwoma suwakami.', SMALL_TOP);
  },
  readouts(s): Readout[] {
    const n = s.v.length;
    const left = Math.round((1000 * countBetween(s.v, 0, s.med)) / n);
    const band = Math.round((1000 * countBetween(s.v, s.med / Math.exp(s.sig), s.med * Math.exp(s.sig))) / n);
    return [
      { label: 'ładowania krótsze niż mediana krzywej', text: `${fmtFixed(left / 10, 1)}%`, value: left / 1000 },
      { label: 'ładowania w pasie mediana ÷ i × e^σ', text: `${fmtFixed(band / 10, 1)}%`, value: band / 1000 },
    ];
  },
};
function z4Fit(s: Z4State): { med: boolean; sig: boolean; dMed: number; dSig: number } {
  const st = dataStats(s.v);
  return { med: Math.abs(s.med - st.median) <= T4.tolMed + 1e-9, sig: Math.abs(s.sig - st.sdLog) <= T4.tolSig + 1e-9, dMed: s.med - st.median, dSig: s.sig - st.sdLog };
}
const z4: ManipulationTask = {
  kind: 'manipulacja',
  id: '3.12-z4',
  title: 'Dopasuj krzywą do czasów ładowania',
  prompt: `Histogram pokazuje ${fmtInt(T4.n)} czasów ładowania na sprzęcie średnim. **Ustaw suwaki „Mediana krzywej” i „σ krzywej” tak, by krzywa pasowała do danych:** mediana ma się różnić od mediany danych najwyżej o ${fmtNum(T4.tolMed, 2)} s, a σ od odchylenia logarytmów danych najwyżej o ${fmtNum(T4.tolSig, 2)}. Możesz przełączyć oś na skalę logarytmiczną.`,
  demo: z4Demo,
  check(state) {
    const fit = z4Fit(state as Z4State);
    if (fit.med && fit.sig) return { ok: true, status: 'Krzywa pasuje: mediana i rozrzut zgodne z danymi.' };
    const a = fit.med ? 'mediana pasuje' : `mediana ${fit.dMed < 0 ? 'za mała' : 'za duża'}`;
    const b = fit.sig ? 'σ pasuje' : `σ ${fit.dSig < 0 ? 'za małe' : 'za duże'}`;
    return { ok: false, status: `Jeszcze nie: ${a}, ${b}.` };
  },
  hints: [
    'Przełącz oś na skalę logarytmiczną: tam szczyt dzwonu leży nad medianą.',
    'Mediana pasuje, gdy odczyt „krótsze niż mediana krzywej” jest blisko 50%. σ pasuje, gdy w pasie mediana ÷ i × e^σ leży ok. 68% ładowań.',
    `Ładowania na sprzęcie średnim mają w świecie Stacji medianę ${fmtInt(LOAD_MED)} s i σ = ${fmtNum(LOAD_SIGMA, 1)}. Ustaw te wartości, a potem popraw o kilka setnych, patrząc na oba odczyty.`,
  ],
  explanation: 'Mediana krzywej to mediana danych (albo e^(średnia logarytmów)), a σ to odchylenie logarytmów danych. Na skali logarytmicznej to zwykłe dopasowanie dzwonu: środek nad szczytem, szerokość z pasu 68%.',
  samples: (() => {
    const st = dataStats(drawLoads(makeEnv(DEFAULT_SEED, {})));
    return { correct: { mediana: onGrid(st.median, T4.med, LOAD_MED), sigma: onGrid(st.sdLog, T4.sig, LOAD_SIGMA), log: false }, wrong: { mediana: T4.start.med, sigma: T4.start.sig, log: false } };
  })(),
};

// ───────────────────────────── 5. dobierz rozkład ─────────────────────────────

const z5: MethodTask = {
  kind: 'dobierz-metode',
  id: '3.12-z5',
  title: 'Który rozkład pasuje do opisu',
  prompt: 'Do każdej wielkości z telemetrii dobierz rozkład, który najlepiej opisuje mechanizm jej powstawania.',
  options: [
    { id: 'normalny', label: 'normalny' },
    { id: 'lognormalny', label: 'logarytmiczno-normalny' },
    { id: 'poisson', label: 'Poissona' },
    { id: 'zerojedynkowy', label: 'zero-jedynkowy' },
  ],
  scenarios: [
    { id: 'sesja', text: 'Długość sesji.', correct: 'lognormalny', why: 'Dodatnia, z długim ogonem w prawo; powstaje z wielu mnożników (nastrój, czas wolny, znajomi).' },
    { id: 'czujnik', text: 'Błąd pomiaru pozycji czujnika.', correct: 'normalny', why: 'Suma wielu drobnych zakłóceń, dodatnich i ujemnych, symetryczna wokół zera.' },
    { id: 'serwer', text: 'Czas odpowiedzi serwera (zawsze dodatni, ogon w prawo).', correct: 'lognormalny', why: 'Czas odpowiedzi jest dodatni, z długim ogonem w prawo. Zależy od kilku czynników, które działają razy (obciążenie serwera, rozmiar odpowiedzi, jakość łącza), więc jego logarytm jest sumą wpływów, jak przy długości sesji.' },
    { id: 'bledy', text: 'Liczba błędów serwera na minutę.', correct: 'poisson', why: 'Zliczenie niezależnych zdarzeń w oknie czasu: 0, 1, 2… (lekcja 3.5).' },
    { id: 'godzina', text: 'Czy sesja trwała ponad godzinę.', correct: 'zerojedynkowy', why: 'Tak albo nie, z jedną szansą na sesję (lekcja 3.1).' },
    { id: 'srednia', text: 'Średni czas klatki z 500 klatek jednej sesji, porównywany między sesjami.', correct: 'normalny', why: 'Średnia to suma wielu wartości podzielona przez ich liczbę: suma, nie iloczyn, więc dąży do dzwonu.' },
  ],
  hints: [
    'Dla każdej wielkości zapytaj: to zliczenie, odpowiedź tak/nie, suma drobnych wpływów czy iloczyn mnożników?',
    'Iloczyn mnożników daje wartości dodatnie z ogonem w prawo. Suma lub średnia wielu wartości daje dzwon. Zliczenia zdarzeń w oknie i odpowiedzi tak/nie mają własne rozkłady.',
    'Logarytmiczno-normalny: długość sesji, czas odpowiedzi serwera. Normalny: błąd czujnika, średni czas klatki z 500 klatek. Poissona: błędy na minutę. Zero-jedynkowy: czy sesja trwała ponad godzinę.',
  ],
  explanation: 'Rozkład wynika z mechanizmu: suma drobnych wpływów → normalny, iloczyn mnożników → logarytmiczno-normalny, zliczenie zdarzeń w oknie → Poissona, jedno „tak/nie” → zero-jedynkowy. Średnia z wielu klatek jest sumą, więc dąży do dzwonu, nawet gdy pojedyncze klatki mają ogon.',
  samples: {
    correct: { sesja: 'lognormalny', czujnik: 'normalny', serwer: 'lognormalny', bledy: 'poisson', godzina: 'zerojedynkowy', srednia: 'normalny' },
    wrong: { sesja: 'normalny', czujnik: 'normalny', serwer: 'lognormalny', bledy: 'poisson', godzina: 'zerojedynkowy', srednia: 'lognormalny' },
  },
};

// ───────────────────────────── 6. znajdź błąd ─────────────────────────────

const z6: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '3.12-z6',
  title: 'Raport o długości sesji',
  prompt: 'Analityk opisuje długość sesji. Wskaż wszystkie błędne fragmenty jego rozumowania.',
  context: `Długość sesji na sprzęcie średnim: rozkład logarytmiczno-normalny, mediana ${fmtInt(MED)} min, σ = ${fmtNum(SIGMA, 1)}.`,
  segments: [
    { id: 'srednia', text: `Średnia długość sesji: EXP(AVG(LN(dlugosc_min))) = ${fmtInt(MED)} min.`, isError: true, why: `EXP(AVG(LN(…))) to średnia geometryczna, czyli tu mediana. Średnia = mediana × e^(σ² / 2) = ${fmtFixed(MEAN_SHOWN, 1)} min.` },
    { id: 'laczny', text: `Więc ${fmtInt(TOTAL_N)} sesji to ${fmtInt(TOTAL_MED)} minut gry.`, isError: true, why: `Wynika z poprzedniego błędu: łączny czas = liczba sesji × średnia = ok. ${fmtInt(TOTAL_MEAN)} min.` },
    { id: 'polowa', text: `Połowa sesji jest krótsza niż ${fmtInt(MED)} min.`, isError: false, why: 'To definicja mediany, a mediana tego rozkładu to e^(średnia z ln).' },
    { id: 'dwa', text: `Sesje dłuższe niż ${fmtInt(2 * MED)} min, dwa razy dłuższe od typowej, to rzadkość — ok. 5%.`, isError: true, why: `Na logarytmach: wynik z = ln(2) / ${fmtNum(SIGMA, 1)} = ${fmtFixed(Z_DOUBLE, 2)}, pole za nim ${pctT(P_DOUBLE, 0)}. Co piąta sesja trwa ponad dwa razy dłużej niż mediana.` },
  ],
  correctReasoning: `Typowa sesja to mediana: ${fmtInt(MED)} min. Łączny czas = liczba sesji × średnia, a średnia = mediana × e^(σ² / 2) = ${fmtFixed(MEAN_SHOWN, 1)} min. Progi licz na logarytmach: wynik z = (ln progu − ln mediany) / σ.`,
  hints: [
    'Sprawdź, czym jest EXP(AVG(LN(x))) dla rozkładu logarytmiczno-normalnego i co z tego wynika dla kolejnych zdań.',
    'Średnia z logarytmów po powrocie przez e to mediana. Ostatnie zdanie sprawdź rachunkiem na logarytmach.',
    `Błędne: „średnia” ${fmtInt(MED)} min (to mediana; średnia ${fmtFixed(MEAN_SHOWN, 1)}), ${fmtInt(TOTAL_MED)} min łącznie (naprawdę ok. ${fmtInt(TOTAL_MEAN)}) i „ok. 5%” (wynik z ${fmtFixed(Z_DOUBLE, 2)} → ${pctT(P_DOUBLE, 0)}). Zdanie o połowie sesji jest poprawne.`,
  ],
  explanation: `EXP(AVG(LN(x))) daje medianę, nie średnią, więc łączny czas wyszedł zaniżony. Szansę progu ${fmtInt(2 * MED)} min trzeba liczyć na logarytmach: ok. ${pctT(P_DOUBLE, 0)}, a nie 5%.`,
  samples: { correct: ['srednia', 'laczny', 'dwa'], wrong: ['srednia', 'polowa'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5, z6];
