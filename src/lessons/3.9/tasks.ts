/**
 * Lekcja 3.9 — zadania.
 * 1. liczbowe: Tunel, odsetek ponad średnia + 2 odchylenia (z reguły 2,5%, dokładnie 2,3%; przyjmowane 2,2–2,6).
 * 2. predykcja na scenie: ile z 10 000 klatek maszyny przekroczy średnia + 3 odchylenia (dzwon: ok. 13).
 * 3. manipulacja: dopasuj średnią i odchylenie dzwonu do 2 000 klatek z Galerii.
 * 4. dobierz metodę: kiedy dzwon, a kiedy nie.
 * 5. znajdź błąd: „średnia ± 2 odchylenia” dla czasu ładowania.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { CameraSpec, Demo, FindErrorTask, ManipulationTask, MethodTask, NumericTask, PredictTask, Readout, Task } from '../../engine/types';
import { normalPdf } from '../../stats/prob';
import {
  BIN,
  DEFAULT_SEED,
  LOAD,
  LOAD_BELL_OVER,
  LOAD_TRUE_OVER,
  MACHINE_REACH,
  MU,
  N,
  RULE,
  SD,
  SMALL_COUNT,
  STREAM_Z2,
  T1,
  T1_EXACT,
  T1_MISTAKES,
  T1_MU,
  T1_RANGE,
  T1_RULE,
  T1_X,
  T2,
  T2_BELL,
  T2_MACHINE,
  T3,
  T3_MU,
  binCounts,
  countAbove,
  countBetween,
  dataStats,
  drawGallery,
  drawInfluences,
  frameTimes,
  onGrid,
  t3Fits,
} from './model';
import { BOX_SMALL, SMALL_TOP, barsOf, bellPoints, chartActors, frame, klatek } from './scene';

const TASK_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.6, viewWidth: 23.4 };
const P95N = Math.round(100 * RULE[1]);
const P95 = fmtInt(P95N);
const OUT2 = fmtInt(100 - P95N);
const IN3N = Math.round(1000 * RULE[2]) / 10;
const OUT3N = Math.round(10 * (100 - IN3N)) / 10;
const OUT3 = fmtNum(OUT3N, 1);

// ───────────────────────────── 1. Tunel ─────────────────────────────

const z1: NumericTask = {
  kind: 'liczbowe',
  id: '3.9-z1',
  title: 'Tunel: klatki ponad średnia + 2 odchylenia',
  unit: '%',
  prompt: `Tunel: średni czas klatki ${fmtNum(T1_MU, 2)} ms, odchylenie ${fmtNum(T1.sd, 1)} ms, histogram ma kształt dzwonu. **Jaki odsetek klatek przekracza ${fmtNum(T1_X, 2)} ms?** Wystarczy reguła 68–95–99,7.`,
  answer: (T1_RANGE.lo + T1_RANGE.hi) / 2,
  tolerance: (T1_RANGE.hi - T1_RANGE.lo) / 2 + 1e-9,
  answerText: `${fmtNum(T1_RULE, 1)}% z reguły 68–95–99,7 (dokładnie ze wzoru dzwonu ${fmtNum(T1_EXACT, 1)}%)`,
  mistakes: [
    { value: T1_MISTAKES.both, tolerance: 0.3, message: 'To oba ogony naraz: klatki krótsze i dłuższe. Pytanie dotyczy tylko klatek dłuższych.' },
    { value: T1_MISTAKES.half, tolerance: 0.5, message: 'To połowa pasu w środku: klatki od średniej do progu. Pytanie dotyczy klatek za progiem.' },
    { value: T1_MISTAKES.inside, tolerance: 0.5, message: 'To klatki wewnątrz pasu ± 2 odchylenia. Pytanie dotyczy klatek poza nim, i to tylko z jednej strony.' },
  ],
  hints: [
    'Zacznij od pytania: ile odchyleń nad średnią leży próg?',
    `Wynik z = (${fmtNum(T1_X, 2)} − ${fmtNum(T1_MU, 2)}) / ${fmtNum(T1.sd, 1)} = ${fmtInt(T1.z)}. Ile procent klatek leży poza pasem ± ${fmtInt(T1.z)} odchylenia?`,
    `Poza pasem ± 2 odchylenia leży 100 − ${P95} = ${OUT2}%, a dzwon jest symetryczny, więc za górnym brzegiem połowa: ${OUT2}% / 2 = ${fmtNum(T1_RULE, 1)}%.`,
  ],
  solution: [
    `wynik z = (próg − średnia) / odchylenie = (${fmtNum(T1_X, 2)} − ${fmtNum(T1_MU, 2)}) / ${fmtNum(T1.sd, 1)} = ${fmtInt(T1.z)}`,
    `poza pasem ± 2 odchylenia = 100% − ${P95}% = ${OUT2}%`,
    `tylko górny ogon = ${OUT2}% / 2 = ${fmtNum(T1_RULE, 1)}% (dokładnie: pole dzwonu na prawo od z = 2 to ${fmtNum(T1_EXACT, 2)}%)`,
  ],
  explanation: `Próg leży dokładnie 2 odchylenia nad średnią. Reguła mówi, że w pasie ± 2 odchylenia jest ok. ${P95}% klatek, więc poza nim ${OUT2}%, po połowie z każdej strony. Za górnym brzegiem: ok. ${fmtNum(T1_RULE, 1)}% (dokładniej ${fmtNum(T1_EXACT, 1)}%, bo „95” to zaokrąglenie ${fmtNum(100 * RULE[1], 2)}%).`,
  samples: { correct: fmtNum(T1_RULE, 1), wrong: fmtInt(T1_MISTAKES.both) },
};

// ───────────────────────────── 2. ponad +3 odchylenia ─────────────────────────────

const Z2_DOMAIN: [number, number] = [6, 19];
const T2_X = MU + T2.z * SD;
interface Z2State {
  v: Float64Array;
}
const z2Demo: Demo<Z2State> = {
  params: [],
  init: (env) => ({ v: frameTimes(drawInfluences(env, STREAM_Z2)) }),
  view(s) {
    const counts = binCounts(s.v, Z2_DOMAIN[0], Z2_DOMAIN[1], BIN);
    const top = 1.15 * Math.max(...counts);
    const ch = chartActors({
      id: 'z2-',
      box: BOX_SMALL,
      visible: true,
      domain: Z2_DOMAIN,
      top,
      bars: barsOf(counts, Z2_DOMAIN[0], BIN, (c, a, b) => `${fmtNum(a, 2)}–${fmtNum(b, 2)} ms: ${klatek(c)}`),
      lines: [{ key: 'dzwon', points: bellPoints(Z2_DOMAIN, MU, SD, N * BIN), color: 'ink', width: 2.5, tags: ['dzwon'] }],
      markers: [
        { key: 'sr', value: MU, text: 'średnia', row: 0 },
        { key: 'z3', value: T2_X, text: `+3 odchylenia: ${fmtNum(T2_X, 1)} ms`, row: 0, color: 'orange' },
      ],
      xTicks: [6, 8, 10, 12, 14, 16, 18],
      xFmt: (x) => fmtInt(x),
      yTicks: niceTicks(0, top, 4),
      yFmt: fmtInt,
      xTitle: 'czas klatki (ms)',
      yTitle: 'klatki',
    });
    return frame(TASK_CAM, ch.actors, ch.labels, `${klatek(N)} z maszyny Holu`, `średnia ${fmtNum(MU, 1)} ms, odchylenie ${fmtNum(SD, 1)} ms · krzywa: dzwon`, 'Histogram klatek z maszyny i kreska trzech odchyleń nad średnią.', SMALL_TOP);
  },
};
const z2: PredictTask = {
  kind: 'predykcja',
  id: '3.9-z2',
  title: 'Ile klatek ponad trzy odchylenia',
  prompt: `Maszyna z lekcji wypuściła ${klatek(N)} z Holu (średnia ${fmtNum(MU, 1)} ms, odchylenie ${fmtNum(SD, 1)} ms). **Ile z nich będzie dłuższych niż średnia + 3 odchylenia, czyli ${fmtNum(T2_X, 1)} ms?** Wpisz liczbę klatek.`,
  input: { type: 'number', min: 0, max: N, step: 1, unit: 'klatek', format: (v) => klatek(v) },
  hints: [
    'Skorzystaj z reguły 68–95–99,7: co wiesz o pasie ± 3 odchylenia?',
    `Poza pasem ± 3 odchylenia leży 100% − ${fmtNum(IN3N, 1)}% = ${OUT3}% klatek, ale to oba ogony razem.`,
    `Jeden ogon: ${OUT3}% / 2 = ${fmtNum(OUT3N / 2, 2)}%, a dokładniej ze wzoru dzwonu ${fmtNum((100 * T2_BELL) / N, 3)}%. ${fmtInt(N)} × ${fmtNum(T2_BELL / N, 5)} ≈ ${fmtInt(T2_BELL)} klatek.`,
  ],
  explanation: `Pas ± 3 odchylenia łapie ${fmtNum(100 * RULE[2], 2)}% dzwonu, więc za górnym brzegiem zostaje połowa reszty: ${fmtNum((100 * T2_BELL) / N, 3)}%, czyli ok. ${fmtInt(T2_BELL)} na ${fmtInt(N)}. Maszyna z lekcji nie sięga dalej niż ${fmtNum(MACHINE_REACH, 0)} ms od średniej, ma odrobinę chudszy ogon i daje zwykle ok. ${fmtInt(T2_MACHINE)} — liczba z jednego losowania skacze o kilka klatek wokół tej wartości.`,
  demo: z2Demo,
  reveal(answer, state) {
    const s = state as Z2State;
    const g = Number(answer);
    const c = countAbove(s.v, T2_X);
    const truthText = `ze wzoru dzwonu ok. ${fmtInt(T2_BELL)}; w tym losowaniu ${klatek(c)}`;
    const data = ` W tym losowaniu ${klatek(c)}; maszyna daje zwykle ok. ${fmtInt(T2_MACHINE)}, bo jej ogon jest odrobinę chudszy niż dzwonu.`;
    if (g >= T2.lo && g <= T2.hi) return { truthText, verdict: 'trafione', comment: `Trafione: jeden ogon za trzema odchyleniami to ok. ${fmtNum((100 * T2_BELL) / N, 2)}% klatek.${data}` };
    if (g < 1) return { truthText, verdict: 'daleko', comment: `Kusi, bo ${fmtNum(100 * RULE[2], 1)}% brzmi jak „wszystkie”. Ale przy ${klatek(N)} reszta to wciąż kilkanaście klatek.${data}` };
    if (g < T2.lo) return { truthText, verdict: 'blisko', comment: `Dobry kierunek, ale za mało: jeden ogon to ok. ${fmtNum((100 * T2_BELL) / N, 2)}% klatek.${data}` };
    if (g <= 2.5 * T2_BELL) return { truthText, verdict: 'daleko', comment: `Tyle wychodzi z obu ogonów naraz: klatki krótsze niż średnia − 3 odchylenia też są poza pasem. Pytanie dotyczy tylko dłuższych.${data}` };
    return { truthText, verdict: 'daleko', comment: `Za dużo: poza pasem ± 3 odchylenia leży tylko ${fmtNum(100 - 100 * RULE[2], 1)}% klatek, i to w obu ogonach razem.${data}` };
  },
  samples: { correct: Math.round(T2_BELL), wrong: Math.round(2 * T2_BELL) },
};

// ───────────────────────────── 3. Galeria: dopasuj dzwon ─────────────────────────────

const Z3_DOMAIN: [number, number] = [8, 20];
interface Z3State {
  mu: number;
  sd: number;
  v: Float64Array;
}
const galleryCache = new Map<number, Float64Array>();
const galleryOf = (env: ReturnType<typeof makeEnv>): Float64Array => {
  let v = galleryCache.get(env.seed);
  if (!v) galleryCache.set(env.seed, (v = drawGallery(env)));
  return v;
};
const z3Demo: Demo<Z3State> = {
  params: [
    { id: 'srednia', label: 'Średnia dzwonu (ms)', kind: 'slider', default: T3.start.mu, min: T3.mu.min, max: T3.mu.max, step: T3.mu.step, format: (v) => `${fmtNum(v, 2)} ms` },
    { id: 'odchylenie', label: 'Odchylenie dzwonu (ms)', kind: 'slider', default: T3.start.sd, min: T3.sdS.min, max: T3.sdS.max, step: T3.sdS.step, format: (v) => `${fmtNum(v, 2)} ms` },
  ],
  init: (env) => ({ mu: onGrid(env.params.srednia, T3.mu, T3.start.mu), sd: onGrid(env.params.odchylenie, T3.sdS, T3.start.sd), v: galleryOf(env) }),
  view(s) {
    const counts = binCounts(s.v, Z3_DOMAIN[0], Z3_DOMAIN[1], BIN);
    const scale = T3.n * BIN;
    const top = 1.2 * Math.max(...counts, scale * normalPdf(0, 0, s.sd));
    const ch = chartActors({
      id: 'z3-',
      box: BOX_SMALL,
      visible: true,
      domain: Z3_DOMAIN,
      top,
      bars: barsOf(counts, Z3_DOMAIN[0], BIN, (c, a, b) => `${fmtNum(a, 2)}–${fmtNum(b, 2)} ms: ${klatek(c)}`),
      lines: [{ key: 'dzwon', points: bellPoints(Z3_DOMAIN, s.mu, s.sd, scale), color: 'ink', width: 2.5, tags: ['dzwon'] }],
      markers: [
        { key: 'm1', value: s.mu - s.sd, text: '−1', row: 0 },
        { key: 'sr', value: s.mu, text: 'średnia dzwonu', row: 1 },
        { key: 'p1', value: s.mu + s.sd, text: '+1', row: 0 },
      ],
      xTicks: [8, 10, 12, 14, 16, 18, 20],
      xFmt: (x) => fmtInt(x),
      yTicks: niceTicks(0, top, 4),
      yFmt: fmtInt,
      xTitle: 'czas klatki (ms)',
      yTitle: 'klatki',
    });
    return frame(TASK_CAM, ch.actors, ch.labels, `Galeria: ${klatek(T3.n)}`, 'słupki: klatki · krzywa: dzwon z suwaków · kreski: średnia dzwonu i ± 1 odchylenie', 'Dopasuj krzywą do słupków dwoma suwakami.', SMALL_TOP);
  },
  readouts(s): Readout[] {
    const n = s.v.length;
    // promile całkowite: napis i wartość z tej samej zaokrąglonej liczby
    const left = Math.round((1000 * countBetween(s.v, -Infinity, s.mu)) / n);
    const band = Math.round((1000 * countBetween(s.v, s.mu - s.sd, s.mu + s.sd)) / n);
    return [
      { label: 'klatki na lewo od średniej dzwonu', text: `${fmtFixed(left / 10, 1)}%`, value: left / 1000 },
      { label: 'klatki w pasie ± 1 odchylenie dzwonu', text: `${fmtFixed(band / 10, 1)}%`, value: band / 1000 },
    ];
  },
};
const dir = (d: number, low: string, high: string): string => (d < 0 ? low : high);
const z3: ManipulationTask = {
  kind: 'manipulacja',
  id: '3.9-z3',
  title: 'Dopasuj dzwon do Galerii',
  prompt: `Histogram pokazuje ${klatek(T3.n)} z Galerii. **Ustaw suwaki „Średnia dzwonu” i „Odchylenie dzwonu” tak, by dzwon pasował do danych:** obie wartości mają się różnić od policzonych z danych najwyżej o ${fmtNum(T3.tol, 1)} ms.`,
  demo: z3Demo,
  check(state) {
    const s = state as Z3State;
    const st = dataStats(s.v);
    const fit = t3Fits(s.mu, s.sd, st.mean, st.sd);
    if (fit.mu && fit.sd) return { ok: true, status: 'Dzwon pasuje: środek i szerokość zgodne z danymi.' };
    const a = fit.mu ? 'średnia pasuje' : `średnia ${dir(s.mu - st.mean, 'za niska', 'za wysoka')}`;
    const b = fit.sd ? 'odchylenie pasuje' : `odchylenie ${dir(s.sd - st.sd, 'za małe', 'za duże')}`;
    return { ok: false, status: `Jeszcze nie: ${a}, ${b}.` };
  },
  hints: [
    'Najpierw postaw środek dzwonu nad szczytem histogramu, dopiero potem zmieniaj szerokość.',
    `Średnia dzwonu pasuje, gdy po obu jej stronach jest mniej więcej tyle samo klatek (odczyt „na lewo” blisko 50%). Odchylenie pasuje, gdy w pasie ± 1 odchylenie leży ok. ${fmtInt(100 * RULE[0])}% klatek.`,
    `Galeria jest o ${fmtInt(100 * (T3_MU / MU - 1))}% bardziej obciążona niż Hol: średnia blisko ${fmtNum(T3_MU, 2)} ms, odchylenie blisko ${fmtNum(T3.sd, 1)} ms. Ustaw je, a potem popraw o kilka setnych, patrząc na oba odczyty.`,
  ],
  explanation: `Średnia dzwonu to średnia z danych, a odchylenie dzwonu to odchylenie z danych: te dwie liczby wyznaczają cały dzwon. Na oko pomagają dwa sprawdziany: po obu stronach średniej po połowie klatek, w pasie ± 1 odchylenie ok. ${fmtInt(100 * RULE[0])}%.`,
  samples: (() => {
    const st = dataStats(drawGallery(makeEnv(DEFAULT_SEED, {})));
    return { correct: { srednia: onGrid(st.mean, T3.mu, T3_MU), odchylenie: onGrid(st.sd, T3.sdS, T3.sd) }, wrong: { srednia: T3.start.mu, odchylenie: T3.start.sd } };
  })(),
};

// ───────────────────────────── 4. dobierz metodę ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode',
  id: '3.9-z4',
  title: 'Czy wolno założyć dzwon',
  prompt: 'Do każdej wielkości z telemetrii dobierz ocenę: czy rozsądnie założyć [[rozkład normalny]], a jeśli nie — dlaczego.',
  options: [
    { id: 'normalny', label: 'normalny' },
    { id: 'ogon', label: 'nie: dodatni z długim ogonem' },
    { id: 'zliczenia', label: 'nie: małe zliczenia' },
    { id: 'zakres', label: 'nie: ograniczony zakres' },
  ],
  scenarios: [
    { id: 'czujnik', text: 'Błąd pomiaru pozycji czujnika (różnica między pozycją zmierzoną a prawdziwą).', correct: 'normalny', why: 'Błąd składa się z wielu drobnych zakłóceń, może być dodatni i ujemny, jest symetryczny wokół zera.' },
    { id: 'sesja', text: 'Czas trwania sesji.', correct: 'ogon', why: 'Czas jest dodatni, większość sesji krótka, a nieliczne bardzo długie: garb z lewej i długi ogon w prawo.' },
    { id: 'bledy', text: `Liczba błędów na minutę przy średniej ${fmtNum(SMALL_COUNT, 1)}.`, correct: 'zliczenia', why: 'Wartości to 0, 1, 2…, najczęściej 0; dzwon wokół średniej mniejszej niż 1 kładłby sporą część pola poniżej zera.' },
    { id: 'srednia', text: 'Średni czas klatki z 500 klatek jednej sesji, porównywany między sesjami.', correct: 'normalny', why: 'Średnia to suma wielu wartości podzielona przez ich liczbę, a suma wielu niezależnych składników dąży do dzwonu (lekcja 6.3).' },
    { id: 'ukonczenia', text: 'Odsetek ukończeń zadania, typowo 97–99%.', correct: 'zakres', why: 'Odsetek nie przekroczy 100%, a wartości tłoczą się tuż przy tej granicy: dzwon wystawałby poza 100%.' },
  ],
  hints: [
    'Dla każdej wielkości zapytaj: czy może być ujemna albo przekroczyć granicę? Czy jest sumą wielu drobnych wpływów?',
    'Czasy trwania są dodatnie i mają ogon w prawo. Zliczenia przy małej średniej to głównie 0 i 1. Odsetki mają twardą granicę 100%.',
    'Normalne: błąd czujnika i średni czas klatki z 500 klatek. Długi ogon: czas sesji. Małe zliczenia: błędy na minutę. Ograniczony zakres: odsetek ukończeń.',
  ],
  explanation: 'Dzwon pasuje do wielkości, które są sumą (albo średnią) wielu drobnych, niezależnych składników i mogą odchylać się w obie strony. Nie pasuje do czasów i kwot z długim ogonem, do zliczeń przy małej średniej i do wartości przyciśniętych do granicy.',
  samples: {
    correct: { czujnik: 'normalny', sesja: 'ogon', bledy: 'zliczenia', srednia: 'normalny', ukonczenia: 'zakres' },
    wrong: { czujnik: 'normalny', sesja: 'normalny', bledy: 'zliczenia', srednia: 'ogon', ukonczenia: 'zakres' },
  },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '3.9-z5',
  title: 'Próg alarmu dla czasu ładowania',
  prompt: 'Analityk ustala próg alarmu dla czasu ładowania sceny. Wskaż wszystkie błędne fragmenty jego rozumowania.',
  context: `Z danych: średni czas ładowania sceny ${fmtInt(LOAD.mean)} s, odchylenie ${fmtInt(LOAD.sd)} s. Czas ładowania nie może być ujemny.`,
  segments: [
    { id: 'dane', text: `Średni czas ładowania to ${fmtInt(LOAD.mean)} s, a odchylenie ${fmtInt(LOAD.sd)} s.`, isError: false, why: 'To tylko przepisane dane z kontekstu.' },
    { id: 'pas', text: `Z reguły 68–95–99,7: 95% ładowań mieści się między ${fmtNum(LOAD.mean - 2 * LOAD.sd)} a ${fmtInt(LOAD.mean + 2 * LOAD.sd)} s.`, isError: true, why: 'Dolna granica jest ujemna, a czas ładowania nie bywa ujemny: dzwon tu nie pasuje, więc reguły nie wolno użyć.' },
    { id: 'ogon', text: `Więc ładowania dłuższe niż ${fmtInt(LOAD.limit)} s to ok. ${fmtNum(T1_RULE, 1)}%.`, isError: true, why: `To wniosek z dzwonu (dokładnie ${fmtNum(100 * LOAD_BELL_OVER, 1)}%). Prawdziwy ogon czasu ładowania jest dłuższy: ok. ${fmtNum(100 * LOAD_TRUE_OVER, 1)}%.` },
    { id: 'alarm', text: `Wystarczy próg alarmu ${fmtInt(LOAD.limit)} s: przekroczy go tylko ok. ${fmtNum(T1_RULE, 1)}% ładowań.`, isError: true, why: `Opiera się na dwóch poprzednich błędach: alarm odpali ok. ${krotnie(LOAD_TRUE_OVER / (T1_RULE / 100))} częściej, niż zakłada analityk.` },
  ],
  correctReasoning: 'Najpierw sprawdź kształt: histogram czasów ładowania i [[wykres kwantyl–kwantyl]]. Czas ładowania jest dodatni i ma długi ogon w prawo, więc reguła 68–95–99,7 go nie opisuje. Próg alarmu ustaw z percentyla policzonego wprost z danych (np. p95 czasu ładowania) albo licz na skali logarytmicznej (lekcja 3.12).',
  hints: [
    'Sprawdź, czy liczby z rozumowania są w ogóle możliwe dla czasu ładowania.',
    'Jedna z granic pasu jest ujemna. Co to mówi o kształcie, a co o wnioskach, które z niego wynikają?',
    `Błędne są: pas od ${fmtNum(LOAD.mean - 2 * LOAD.sd)} do ${fmtInt(LOAD.mean + 2 * LOAD.sd)} s (ujemny czas), ok. ${fmtNum(T1_RULE, 1)}% ponad ${fmtInt(LOAD.limit)} s (prawdziwy ogon ok. ${fmtNum(100 * LOAD_TRUE_OVER, 1)}%) i próg alarmu, który na nich stoi. Dane z pierwszego zdania są w porządku.`,
  ],
  explanation: 'Reguła 68–95–99,7 zakłada dzwon. Ujemna granica pokazuje, że czas ładowania dzwonem nie jest, więc wszystkie wnioski z reguły (pas, ogon, próg) są błędne. Dane same w sobie są poprawne.',
  samples: { correct: ['pas', 'ogon', 'alarm'], wrong: ['dane', 'pas'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
