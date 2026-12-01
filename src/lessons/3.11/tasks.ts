/**
 * Lekcja 3.11 — zadania: liczbowe (odchylenie czasu do odznaki), liczbowe (lustro Poissona), manipulacja
 * (dopasuj kształt i skalę do 800 doczytań), dobierz metodę.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CameraSpec, Demo, LabelItem, ManipulationTask, MethodTask, NumericTask, Readout, SceneSpec, Task } from '../../engine/types';
import { poissonCdf } from '../../stats/dist';
import {
  DEFAULT_SEED,
  K0,
  LOAD,
  MEAN0,
  RATE0,
  SCALE_SLIDER,
  SHAPE_SLIDER,
  STREAM_Z3,
  WIN_Z2,
  Z1,
  Z3,
  binCounts,
  drawUniforms,
  fitFromMoments,
  gammaFrom,
  gammaOf,
  mirror,
  mirrorTerms,
  round,
  summary,
} from './model';
import { type Box, histActors, histTop, label, p3, p4, type Curve } from './scene';

/** Sceny zadań (obszar ok. 624 × 470 px). */
const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16, viewWidth: 21.2 };
const BOX: Box = { x0: -8.2, x1: 9.6, y0: -5.6, h: 8.6 };
const LEFT = -10;
const TITLE_Y = 7.2;
const LEGEND_Y = 6.5;

// ───────────────────────────── 1. odchylenie czasu do odznaki ─────────────────────────────

const Z1_SCALE = 1 / Z1.rate;
const Z1_ANSWER = Math.sqrt(Z1.k) * Z1_SCALE;
const Z1_MEAN = Z1.k * Z1_SCALE;
const Z1_VAR = Z1.k * Z1_SCALE * Z1_SCALE;
const Z1_RATE_AS_SCALE = Math.sqrt(Z1.k) * Z1.rate;
const Z1_ALL_ROOT = Math.sqrt(Z1.k) / Math.sqrt(Z1.rate);
const ROOT3 = round(Math.sqrt(Z1.k), 3);

const z1: NumericTask = {
  kind: 'liczbowe',
  id: '3.11-z1',
  title: 'Odznaka „Podróżnik”',
  unit: 'min',
  prompt: `Odznaka „Podróżnik” wymaga ${fmtInt(Z1.k)} teleportów. Teleporty zdarzają się średnio ${fmtNum(Z1.rate, 1)} na minutę, niezależnie od siebie, ze stałym tempem.\n\n**Jakie jest odchylenie czasu do zdobycia odznaki?** Podaj w minutach, z dokładnością do setnych.`,
  answer: Z1_ANSWER,
  tolerance: 0.05,
  answerText: `${fmtFixed(Z1_ANSWER, 2)} min`,
  mistakes: [
    { value: Z1_VAR, tolerance: 0.5, message: 'To wariancja, czyli odchylenie podniesione do kwadratu. Pytanie dotyczy odchylenia: trzeba jeszcze wziąć pierwiastek.' },
    { value: Z1_MEAN, tolerance: 0.5, message: 'To średni czas do odznaki (liczba teleportów / tempo), a nie jego odchylenie.' },
    { value: Z1_RATE_AS_SCALE, tolerance: 0.05, message: 'Tempo zostało wstawione tam, gdzie wchodzi skala. Skala to średni czas jednego etapu, czyli 1 / tempo.' },
    { value: Z1_ALL_ROOT, tolerance: 0.05, message: 'Pierwiastek wzięty z całego ilorazu. We wzorze pierwiastek dotyczy tylko liczby teleportów, a skala (1 / tempo) wchodzi bez pierwiastka.' },
  ],
  hints: [
    'Zacznij od średniego czasu między teleportami. Jak ma się do niego tempo?',
    'Czas do kilku teleportów to suma przerw o tej samej średniej. Wariancje niezależnych przerw się dodają, a odchylenie to pierwiastek z wariancji sumy.',
    `skala = 1 / tempo = 1 / ${fmtNum(Z1.rate, 1)} = ${fmtNum(Z1_SCALE)} min. pierwiastek z ${fmtInt(Z1.k)} = ${fmtFixed(ROOT3, 3)}, więc odchylenie = ${fmtFixed(ROOT3, 3)} × ${fmtNum(Z1_SCALE)} = ${fmtFixed(round(ROOT3 * Z1_SCALE, 2), 2)} min.`,
  ],
  solution: [
    `skala = 1 / tempo = 1 / ${fmtNum(Z1.rate, 1)} = ${fmtNum(Z1_SCALE)} min`,
    `odchylenie = pierwiastek z liczby teleportów × skala = ${fmtFixed(ROOT3, 3)} × ${fmtNum(Z1_SCALE)} = ${fmtFixed(round(ROOT3 * Z1_SCALE, 2), 2)} min`,
  ],
  explanation: `Czas do ${fmtInt(Z1.k)}. teleportu to suma ${fmtInt(Z1.k)} przerw po średnio ${fmtNum(Z1_SCALE)} min. Średnia wynosi ${fmtNum(Z1_MEAN)} min, a odchylenie tylko ${fmtFixed(Z1_ANSWER, 2)} min: wariancje przerw się dodają (${fmtInt(Z1.k)} × ${fmtNum(Z1_SCALE * Z1_SCALE)} = ${fmtNum(Z1_VAR)}), a odchylenie to pierwiastek z wariancji.`,
  samples: { correct: fmtFixed(Z1_ANSWER, 2), wrong: fmtNum(Z1_VAR) },
};

// ───────────────────────────── 2. lustro Poissona ─────────────────────────────

const Z2_ANSWER = mirror(K0, RATE0, WIN_Z2);
const Z2_TERMS = mirrorTerms(K0, RATE0, WIN_Z2);
const Z2_SUM = round(Z2_TERMS.reduce((a, b) => a + b, 0), 4);
const Z2_LAM = RATE0 * WIN_Z2;

const z2: NumericTask = {
  kind: 'liczbowe',
  id: '3.11-z2',
  title: 'Pięć interakcji w trzy minuty',
  prompt: `Zadanie w Warsztacie zalicza się po ${fmtInt(K0)} interakcjach. Interakcje przychodzą średnio ${fmtInt(RATE0)} na minutę, niezależnie od siebie.\n\n**Jaka jest szansa, że ${fmtInt(K0)} interakcji zajmie więcej niż ${fmtInt(WIN_Z2)} minuty?** Podaj ułamek z trzema miejscami po przecinku.`,
  answer: Z2_ANSWER,
  tolerance: 0.005,
  answerText: p3(Z2_ANSWER),
  mistakes: [
    { value: 1 - Z2_ANSWER, tolerance: 0.005, message: 'To szansa zdarzenia przeciwnego: że zadanie zajmie najwyżej tyle czasu. Pytanie dotyczy „więcej niż”.' },
    { value: Math.exp(-WIN_Z2 / MEAN0), tolerance: 0.005, message: 'To wzór wykładniczy. Dotyczy czekania na jedną interakcję, a tu trzeba doczekać piątej.' },
    { value: poissonCdf(K0, Z2_LAM), tolerance: 0.005, message: `W oknie musi być mniej niż ${fmtInt(K0)} interakcji, czyli najwyżej ${fmtInt(K0 - 1)}. Doliczone zostało o jedno za dużo.` },
  ],
  hints: [
    'Zamień pytanie o czas na pytanie o liczbę interakcji w oknie. Kiedy zadanie trwa dłużej niż okno?',
    `Zadanie trwa dłużej niż ${fmtInt(WIN_Z2)} minuty, gdy w tym oknie było mniej niż ${fmtInt(K0)} interakcji. Ile ich oczekujemy w oknie? Z tą średnią liczysz rozkład Poissona.`,
    `W oknie oczekujemy ${fmtInt(RATE0)} × ${fmtInt(WIN_Z2)} = ${fmtInt(Z2_LAM)} interakcji. Szansa = szansa 0 interakcji + ${Z2_TERMS.slice(1).map((_, j) => `szansa ${fmtInt(j + 1)}`).join(' + ')} = ${Z2_TERMS.map((v) => p4(v)).join(' + ')} = ${p4(Z2_SUM)}.`,
  ],
  solution: [
    `średnia liczba interakcji w oknie = tempo × okno = ${fmtInt(RATE0)} × ${fmtInt(WIN_Z2)} = ${fmtInt(Z2_LAM)}`,
    `szansa = szansa Poissona dla 0 do ${fmtInt(K0 - 1)} interakcji = ${Z2_TERMS.map((v) => p4(v)).join(' + ')} = ${p4(Z2_SUM)}`,
  ],
  explanation: `„Więcej niż ${fmtInt(WIN_Z2)} minuty” to to samo co „w ${fmtInt(WIN_Z2)} minuty mniej niż ${fmtInt(K0)} interakcji”. Poisson ze średnią ${fmtInt(Z2_LAM)} daje ${p3(Z2_ANSWER)}. Wzór wykładniczy dałby inną liczbę, bo opisuje czekanie na jedną interakcję.`,
  samples: { correct: p3(Z2_ANSWER), wrong: p3(1 - Z2_ANSWER) },
};

// ───────────────────────────── 3. dopasuj kształt i skalę ─────────────────────────────

export interface Z3State {
  shape: number;
  scale: number;
  xs: Float64Array;
}

const z3Data = (env: Parameters<Demo<Z3State>['init']>[0]): Float64Array => gammaFrom(drawUniforms(env, Z3.n, STREAM_Z3), LOAD.shape, LOAD.scale);
const clampNum = (v: unknown, fallback: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, typeof v === 'number' && Number.isFinite(v) ? v : fallback));

/** Kształt i skala z danych zadania (odwrócenie wzorów z kroku 4). */
export function z3Fit(xs: Float64Array): { shape: number; scale: number; mean: number; sd: number } {
  const d = summary(xs);
  return { ...fitFromMoments(d.mean, d.sd), mean: d.mean, sd: d.sd };
}

export function z3Check(s: Z3State): { ok: boolean; status: string } {
  const f = z3Fit(s.xs);
  if (Math.abs(s.shape - f.shape) <= Z3.tolShape && Math.abs(s.scale - f.scale) <= Z3.tolScale) return { ok: true, status: `Pasuje: krzywa idzie po słupkach (kształt ${fmtFixed(s.shape, 1)}, skala ${fmtFixed(s.scale, 2)} s).` };
  const curveMean = s.shape * s.scale;
  if (Math.abs(curveMean - f.mean) > 0.1) return { ok: false, status: curveMean < f.mean ? 'Krzywa leży za blisko zera: średnia krzywej jest za mała. Dobierz iloczyn kształt × skala.' : 'Krzywa jest przesunięta za daleko w prawo: średnia krzywej jest za duża. Dobierz iloczyn kształt × skala.' };
  return { ok: false, status: Math.sqrt(s.shape) * s.scale < f.sd ? 'Średnia się zgadza, ale krzywa jest za wąska: zmniejsz skalę i zwiększ kształt.' : 'Średnia się zgadza, ale krzywa jest za szeroka: zwiększ skalę i zmniejsz kształt.' };
}

function z3View(s: Z3State): SceneSpec {
  const g = gammaOf(s.shape, s.scale);
  const counts = binCounts(s.xs, Z3.span / 32, 32);
  const curves: Curve[] = [{ key: 'gamma', n: s.xs.length, pdf: (x) => g.pdf(x), color: 'ink' }];
  const h = histActors(BOX, {
    span: Z3.span,
    counts,
    curves,
    markers: [],
    top: histTop(counts, Z3.span, curves) * 1.1,
    xTitle: 'czas doczytywania (s)',
    yTitle: 'liczba doczytań',
    item: (n) => `${fmtInt(n)} doczytań`,
  });
  const labels: LabelItem[] = [
    ...h.labels,
    label('tytul', [LEFT, TITLE_Y, 0], `Tunel: ${fmtInt(s.xs.length)} czasów doczytywania`, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, LEGEND_Y, 0], `słupki: dane · linia: gamma, kształt ${fmtFixed(s.shape, 1)}, skala ${fmtFixed(s.scale, 2)} s`, { style: 'muted', anchor: 'left' }),
  ];
  return { camera: CAM, actors: [...h.actors, { kind: 'labels', id: 'podpisy', items: labels }], caption: 'Linia ma iść po wierzchołkach słupków: przy zerze, na szczycie i w ogonie.' };
}

const z3Demo: Demo<Z3State> = {
  params: [
    { id: 'ksztalt', label: 'Kształt', kind: 'slider', default: Z3.startShape, min: SHAPE_SLIDER.min, max: SHAPE_SLIDER.max, step: SHAPE_SLIDER.step, format: (v) => fmtFixed(v, 1) },
    { id: 'skala', label: 'Skala (s)', kind: 'slider', default: Z3.startScale, min: SCALE_SLIDER.min, max: SCALE_SLIDER.max, step: SCALE_SLIDER.step, format: (v) => `${fmtFixed(v, 2)} s` },
  ],
  init: (env) => ({ shape: round(clampNum(env.params.ksztalt, Z3.startShape, SHAPE_SLIDER.min, SHAPE_SLIDER.max), 1), scale: round(clampNum(env.params.skala, Z3.startScale, SCALE_SLIDER.min, SCALE_SLIDER.max), 2), xs: z3Data(env) }),
  view: z3View,
  readouts(s): Readout[] {
    const d = summary(s.xs);
    return [
      { label: 'średnia z danych', text: `${fmtFixed(d.mean, 2)} s`, value: round(d.mean, 2), tag: 'dane' },
      { label: 'odchylenie z danych', text: `${fmtFixed(d.sd, 2)} s`, value: round(d.sd, 2), tag: 'dane' },
      { label: 'średnia krzywej = kształt × skala', text: `${fmtFixed(s.shape * s.scale, 2)} s`, value: round(s.shape * s.scale, 2) },
      { label: 'odchylenie krzywej = pierwiastek z kształtu × skala', text: `${fmtFixed(Math.sqrt(s.shape) * s.scale, 2)} s`, value: round(Math.sqrt(s.shape) * s.scale, 2) },
    ];
  },
};

/** Kształt i skala z danych przy ziarnie domyślnym, zaokrąglone do kroków suwaków — do próbek. */
const Z3_DEFAULT = z3Fit(z3Data(makeEnv(DEFAULT_SEED, {})));

const z3: ManipulationTask = {
  kind: 'manipulacja',
  id: '3.11-z3',
  title: 'Dopasuj gammę do doczytań',
  prompt: `Histogram pokazuje ${fmtInt(Z3.n)} czasów doczytywania zasobów przy wejściu do Tunelu. Kształtu i skali nie podajemy.\n\n**Ustaw kształt i skalę tak, by krzywa gamma pasowała do słupków.** Pasuje, gdy kształt różni się od kształtu z danych o najwyżej ${fmtNum(Z3.tolShape, 1)}, a skala o najwyżej ${fmtNum(Z3.tolScale, 2)} s.`,
  demo: z3Demo,
  hints: [
    'Najpierw dopasuj środek: średnia krzywej (kształt × skala) ma równać się średniej z danych. Potem popraw szerokość.',
    'Z danych odczytujesz kształt = (średnia / odchylenie)², a skala = odchylenie² / średnia. Średnią i odchylenie z danych pokazuje panel pod suwakami.',
    `Dane powstały z ${fmtInt(LOAD.shape)} paczek po ok. ${fmtFixed(LOAD.scale, 1)} s, więc kształt wyjdzie w okolicy ${fmtInt(LOAD.shape)}, a skala w okolicy ${fmtFixed(LOAD.scale, 1)} s. Z ${fmtInt(Z3.n)} doczytań wyjdzie trochę inaczej: policz wzorami z panelu i dopracuj według statusu.`,
  ],
  explanation: `Dopasowanie to odwrócenie dwóch wzorów: z danych liczymy średnią i odchylenie, potem kształt = (średnia / odchylenie)² i skala = odchylenie² / średnia. Dane powstały z kształtu ${fmtInt(LOAD.shape)} i skali ${fmtFixed(LOAD.scale, 1)} s, ale z ${fmtInt(Z3.n)} doczytań wychodzi trochę inaczej — dopasowujemy do danych, nie do prawdy, której nie znamy.`,
  check: (state) => z3Check(state as Z3State),
  samples: { correct: { ksztalt: round(Z3_DEFAULT.shape, 1), skala: round(Math.round(Z3_DEFAULT.scale / 0.05) * 0.05, 2) }, wrong: { ksztalt: Z3.startShape, skala: Z3.startScale } },
};

// ───────────────────────────── 4. dobierz metodę ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode',
  id: '3.11-z4',
  title: 'Który rozkład do którego opisu',
  prompt: '**Do każdej wielkości z telemetrii dobierz rozkład.**',
  options: [
    { id: 'wyk', label: 'wykładniczy' },
    { id: 'erl', label: 'Erlanga (gamma)' },
    { id: 'pois', label: 'Poissona' },
    { id: 'nb', label: 'ujemny dwumianowy' },
  ],
  scenarios: [
    { id: 'pierwszy', text: 'Czas do pierwszego błędu stabilnego serwera.', correct: 'wyk', why: 'Słowo-klucz: „czas do pierwszego”. Jedno zdarzenie przy stałym tempie — rozkład wykładniczy (lekcja 3.10), czyli Erlang z k = 1.' },
    { id: 'dziesiaty', text: 'Czas do 10. błędu serwera (po nim alarm).', correct: 'erl', why: 'Słowo-klucz: „czas do k-tego”. Suma 10 przerw przy stałym tempie — rozkład Erlanga.' },
    { id: 'okno', text: 'Liczba błędów w ciągu 10 minut.', correct: 'pois', why: 'Słowo-klucz: „ile w oknie”. Liczymy zdarzenia w stałym oknie czasu — rozkład Poissona (lekcja 3.5), lustro do Erlanga.' },
    { id: 'tunel', text: 'Liczba wejść do Tunelu do trzeciego przycięcia.', correct: 'nb', why: 'Słowo-klucz: „ile prób”. Liczymy osobne próby (wejścia) do trzeciego sukcesu — rozkład ujemny dwumianowy (lekcja 3.3), dyskretny odpowiednik Erlanga.' },
    { id: 'paczki', text: 'Doczytywanie trzech paczek zasobów, każda średnio po tyle samo.', correct: 'erl', why: 'Słowo-klucz: „suma kilku etapów”. Suma trzech czasów wykładniczych — rozkład Erlanga (gamma), jak w kroku z doczytywaniem.' },
  ],
  hints: [
    'Przy każdym opisie zapytaj: mierzymy czas, liczbę zdarzeń w oknie czy liczbę prób? Na ile zdarzeń czekamy: na pierwsze czy na kolejne?',
    'Czas do pierwszego zdarzenia → wykładniczy. Czas do k-tego (albo suma kilku etapów) → Erlanga. Liczba zdarzeń w oknie → Poissona. Liczba prób do k-tego sukcesu → ujemny dwumianowy.',
    'Pierwszy błąd stabilnego serwera: wykładniczy. 10. błąd i trzy paczki zasobów: Erlanga. Błędy w 10 minutach: Poissona. Wejścia do trzeciego przycięcia: ujemny dwumianowy.',
  ],
  explanation: 'Te rozkłady opisują ten sam mechanizm — niezależne zdarzenia ze stałą szansą — z różnych stron. Pytanie „ile minęło czasu do k-tego zdarzenia” prowadzi do Erlanga, „ile zdarzeń w oknie” do Poissona, „ile prób do k-tego sukcesu” do ujemnego dwumianowego.',
  samples: {
    correct: { pierwszy: 'wyk', dziesiaty: 'erl', okno: 'pois', tunel: 'nb', paczki: 'erl' },
    wrong: { pierwszy: 'wyk', dziesiaty: 'wyk', okno: 'pois', tunel: 'erl', paczki: 'erl' },
  },
};

export const tasks: Task[] = [z1, z2, z3, z4];
