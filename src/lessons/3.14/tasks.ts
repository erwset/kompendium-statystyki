/**
 * Lekcja 3.14 — zadania: liczbowe (gogle VR po 800 godzinach), liczbowe (kształt z dwóch punktów),
 * manipulacja (dopasuj krzywą do 800 graczy samouczka), dobierz metodę (rozkład do opisu).
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CameraSpec, Demo, LabelItem, ManipulationTask, MethodTask, NumericTask, SceneSpec, Task } from '../../engine/types';
import { DEFAULT_SEED, GOGLE, MEDIAN_SLIDER, SHAPE_SLIDER, STREAM_Z3, Z2, Z3, drawPool, round, shapeFrom, surv, timesOf, z3Truth } from './model';
import { type Box, SURV_X, dni, label, survActors } from './scene';

/** Sceny zadań (obszar ok. 624 × 470 px). */
const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.2, viewWidth: 20.19 };
const BOX: Box = { x0: -6.6, x1: 9.0, y0: -5.2, h: 9.7 };
const LEFT = -9.7;

function frame(s: ReturnType<typeof survActors>, title: string, legend: string, caption: string): SceneSpec {
  const labels: LabelItem[] = [
    ...s.labels,
    label('tytul', [LEFT, 7.0, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, 6.3, 0], legend, { style: 'muted', anchor: 'left' }),
  ];
  return { camera: CAM, actors: [...s.actors, { kind: 'labels', id: 'podpisy', items: labels }], caption };
}

const pct = (x: number): string => fmtPct(x, 1);
const L4 = fmtInt(Z2.t2 / Z2.t1);

// ───────────────────────────── 1. gogle VR ─────────────────────────────

const Z1_S = surv(GOGLE.ask, GOGLE.shape, GOGLE.median);
const Z1_ANSWER = 100 * Z1_S;
const Z1_CONST = 100 * surv(GOGLE.ask, 1, GOGLE.median);
const Z1_ONE = 100 * surv(GOGLE.median, GOGLE.shape, GOGLE.median);
const Z1_RATIO = GOGLE.ask / GOGLE.median;

const z1Demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () =>
    frame(
      survActors(BOX, { xMax: 1000, xTitle: 'godziny pracy', xStep: 200, model: (t) => surv(t, GOGLE.shape, GOGLE.median) }),
      'Gogle VR w salonie Stacji',
      `krzywa: odsetek gogli, które działają po t godzinach (mediana ${fmtInt(GOGLE.median)} h, kształt ${fmtInt(GOGLE.shape)})`,
      'Krzywa startuje z długim, prawie płaskim odcinkiem: nowe gogle rzadko się psują.',
    ),
};

const z1: NumericTask = {
  kind: 'liczbowe',
  id: '3.14-z1',
  title: `Gogle VR po ${fmtInt(GOGLE.ask)} godzinach`,
  unit: '%',
  prompt: `Gogle VR w salonie Stacji mają medianę czasu do awarii ${fmtInt(GOGLE.median)} godzin pracy i kształt ${fmtInt(GOGLE.shape)} (zużycie: ryzyko awarii rośnie z czasem).\n\n**Jaki odsetek gogli działa po ${fmtInt(GOGLE.ask)} godzinach?** Podaj wynik w procentach z dokładnością do jednej dziesiątej punktu procentowego.`,
  answer: Z1_ANSWER,
  tolerance: 0.1,
  answerText: `${fmtFixed(Z1_ANSWER, 2)}%`,
  mistakes: [
    { value: Z1_CONST, tolerance: 0.3, message: 'Brakuje potęgi kształtu: tak liczy się przy stałym ryzyku (kształt 1). Tu ryzyko rośnie, więc czas podzielony przez medianę trzeba jeszcze podnieść do potęgi kształtu.' },
    { value: Z1_ONE, tolerance: 0.3, message: 'Tyle gogli działa po jednej medianie. Pytanie dotyczy czasu dłuższego od mediany.' },
    { value: 100 - Z1_ANSWER, tolerance: 0.3, message: 'To odsetek gogli, które już się zepsuły. Pytanie dotyczy tych, które nadal działają.' },
  ],
  hints: [
    'Użyj wzoru z kroku „Krzywa przetrwania i rodzina Weibulla”: najpierw porównaj czas z medianą.',
    `${fmtInt(GOGLE.ask)} godzin to ${fmtNum(Z1_RATIO)} razy mediana (${fmtInt(GOGLE.ask)} / ${fmtInt(GOGLE.median)} = ${fmtNum(Z1_RATIO)}). Podnieś to do potęgi kształtu: ${fmtNum(Z1_RATIO)} do potęgi ${fmtInt(GOGLE.shape)} = ${fmtNum(Z1_RATIO ** GOGLE.shape)}.`,
    `0,5 do potęgi ((${fmtInt(GOGLE.ask)} / ${fmtInt(GOGLE.median)}) do potęgi ${fmtInt(GOGLE.shape)}) = 0,5 do potęgi ${fmtNum(Z1_RATIO ** GOGLE.shape)} = ${fmtFixed(Z1_S, 4)}, czyli ${fmtFixed(Z1_ANSWER, 2)}%.`,
  ],
  solution: [
    `czas / mediana = ${fmtInt(GOGLE.ask)} / ${fmtInt(GOGLE.median)} = ${fmtNum(Z1_RATIO)}`,
    `(czas / mediana) do potęgi kształtu = ${fmtNum(Z1_RATIO)} do potęgi ${fmtInt(GOGLE.shape)} = ${fmtNum(Z1_RATIO ** GOGLE.shape)}`,
    `odsetek działających = 0,5 do potęgi ${fmtNum(Z1_RATIO ** GOGLE.shape)} = ${fmtFixed(Z1_S, 4)}, czyli ${fmtFixed(Z1_ANSWER, 2)}%`,
  ],
  explanation: `Po ${fmtInt(GOGLE.ask)} godzinach działa ${fmtFixed(Z1_ANSWER, 2)}% gogli. Przy stałym ryzyku (kształt 1) byłoby ${fmtFixed(Z1_CONST, 0)}%: zużycie sprawia, że po dwóch medianach zostaje znacznie mniej, bo ryzyko awarii rośnie z czasem.`,
  demo: z1Demo,
  samples: { correct: fmtFixed(Z1_ANSWER, 2), wrong: fmtFixed(Z1_CONST, 0) },
};

// ───────────────────────────── 2. kształt z dwóch punktów ─────────────────────────────

const Z2_SHAPE = shapeFrom(Z2.t1, Z2.s1, Z2.t2, Z2.s2) ?? 0;
const LN_A = Math.log(1 / Z2.s2);
const LN_B = Math.log(1 / Z2.s1);
const Z2_RATIO = LN_A / LN_B;
const Z2_LNT = Math.log(Z2.t2 / Z2.t1);
const Z2_STEP2 = Math.log(Z2_RATIO);

const z2Demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () =>
    frame(
      survActors(BOX, {
        xMax: 60,
        xTitle: 'dni od startu',
        xStep: 10,
        marks: [
          { key: 'p1', day: Z2.t1, y: Z2.s1, text: `${fmtInt(Z2.t1)} dni: ${pct(Z2.s1)}`, row: 1 },
          { key: 'p2', day: Z2.t2, y: Z2.s2, text: `${fmtInt(Z2.t2)} dni: ${pct(Z2.s2)}`, row: 0 },
        ],
      }),
      'Strefa samouczka: dwa punkty krzywej',
      'dwa punkty odczytane z krzywej przetrwania graczy',
      'Z dwóch takich punktów da się odczytać kształt.',
    ),
};

const z2: NumericTask = {
  kind: 'liczbowe',
  id: '3.14-z2',
  title: 'Kształt z dwóch punktów',
  prompt: `Nowa strefa samouczka: po ${fmtInt(Z2.t1)} dniach została połowa graczy, po ${fmtInt(Z2.t2)} dniach — ${pct(Z2.s2)}.\n\n**Ile wynosi kształt?** Podaj wynik z dwoma miejscami po przecinku.`,
  answer: Z2_SHAPE,
  tolerance: 0.02,
  answerText: fmtFixed(Z2_SHAPE, 2),
  mistakes: [
    { value: Z2_STEP2, tolerance: 0.006, message: 'Brakuje ostatniego dzielenia: wynik logarytmu z ilorazu trzeba jeszcze podzielić przez ln(t₂ / t₁).' },
    { value: 1, tolerance: 0.02, message: `To kształt rozkładu wykładniczego (stałe ryzyko). Przy nim po ${fmtNum(Z2.t2 / Z2.t1)} razy dłuższym czasie zostałoby ${fmtFixed(100 * Math.pow(Z2.s1, Z2.t2 / Z2.t1), 2)}%, a w danych zostaje więcej.` },
    { value: Z2_RATIO / Z2_LNT, tolerance: 0.03, message: 'Iloraz logarytmów jest dobry, ale zabrakło zewnętrznego ln: trzeba wziąć logarytm naturalny z tego ilorazu, a dopiero potem dzielić przez ln(t₂ / t₁).' },
  ],
  hints: [
    'Użyj wzoru z kroku „Jak rozpoznać i oszacować kształt”: potrzebne są logarytmy naturalne odsetków i czasów.',
    `ln(1 / ${fmtNum(Z2.s2, 3)}) = ${fmtFixed(LN_A, 3)}, ln 2 = ${fmtFixed(LN_B, 3)}, więc ${fmtFixed(LN_A, 3)} / ${fmtFixed(LN_B, 3)} = ${fmtFixed(Z2_RATIO, 3)}. Czas: ln(${fmtInt(Z2.t2)} / ${fmtInt(Z2.t1)}) = ln ${fmtInt(Z2.t2 / Z2.t1)} = ${fmtFixed(Z2_LNT, 3)}.`,
    `kształt = ln(${fmtFixed(Z2_RATIO, 3)}) / ${fmtFixed(Z2_LNT, 3)} = ${fmtFixed(Z2_STEP2, 3)} / ${fmtFixed(Z2_LNT, 3)} = ${fmtFixed(Z2_SHAPE, 2)}.`,
  ],
  solution: [
    `ln(1 / odsetek₂) / ln(1 / odsetek₁) = ${fmtFixed(LN_A, 3)} / ${fmtFixed(LN_B, 3)} = ${fmtFixed(Z2_RATIO, 3)}`,
    `ln z ilorazu = ln(${fmtFixed(Z2_RATIO, 3)}) = ${fmtFixed(Z2_STEP2, 3)}`,
    `kształt = ${fmtFixed(Z2_STEP2, 3)} / ln(t₂ / t₁) = ${fmtFixed(Z2_STEP2, 3)} / ${fmtFixed(Z2_LNT, 3)} = ${fmtFixed(Z2_SHAPE, 2)}`,
  ],
  explanation: `Kształt wychodzi ok. ${fmtFixed(Z2_SHAPE, 2)}, czyli poniżej 1: ryzyko odejścia maleje z czasem. Gdyby ryzyko było stałe, po ${L4} razy dłuższym czasie zostałoby tylko ${fmtFixed(100 * Math.pow(Z2.s1, Z2.t2 / Z2.t1), 2)}%, a zostaje ${pct(Z2.s2)}.`,
  demo: z2Demo,
  samples: { correct: fmtFixed(Z2_SHAPE, 2), wrong: '1' },
};

// ───────────────────────────── 3. dopasuj krzywą ─────────────────────────────

export interface Z3State {
  shape: number;
  median: number;
  times: Float64Array;
}

const clampNum = (v: unknown, fallback: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, typeof v === 'number' && Number.isFinite(v) ? v : fallback));
const z3Times = (env: Parameters<Demo<Z3State>['init']>[0]): Float64Array => timesOf(drawPool(env, Z3.n, STREAM_Z3), Z3.shape, Z3.median);

function z3View(s: Z3State): SceneSpec {
  return frame(
    survActors(BOX, { ...SURV_X, times: s.times, model: (t) => surv(t, s.shape, s.median) }),
    `Samouczek: krzywa przetrwania ${fmtInt(s.times.length)} graczy`,
    `schodki: dane · krzywa modelu: kształt ${fmtFixed(s.shape, 2)}, mediana ${fmtInt(s.median)} dni`,
    'Krzywa ma iść po schodkach: przecinać 50% w tym samym miejscu i opadać tak samo.',
  );
}

const z3Demo: Demo<Z3State> = {
  params: [
    { id: 'ksztalt', label: 'Kształt', kind: 'slider', default: Z3.startShape, min: SHAPE_SLIDER.min, max: SHAPE_SLIDER.max, step: SHAPE_SLIDER.step, format: (v) => fmtFixed(v, 2) },
    { id: 'mediana', label: 'Mediana (dni)', kind: 'slider', default: Z3.startMedian, min: MEDIAN_SLIDER.min, max: MEDIAN_SLIDER.max, step: MEDIAN_SLIDER.step, format: (v) => dni(v) },
  ],
  init: (env) => ({
    shape: round(clampNum(env.params.ksztalt, Z3.startShape, SHAPE_SLIDER.min, SHAPE_SLIDER.max), 2),
    median: Math.round(clampNum(env.params.mediana, Z3.startMedian, MEDIAN_SLIDER.min, MEDIAN_SLIDER.max)),
    times: z3Times(env),
  }),
  view: z3View,
};

/** Warunek zadania 3 na liczbach całkowitych: kształt w setnych (siatka 0,05), mediana w dniach. */
export function z3Fits(shape: number, median: number, truth: { shape: number; median: number }): { shape: boolean; median: boolean } {
  return {
    shape: Math.abs(Math.round(shape * 100) - 100 * truth.shape) <= 100 * Z3.tolShape + 1e-9,
    median: Math.abs(median - truth.median) <= Z3.tolMedian + 1e-9,
  };
}

export function z3Check(s: Z3State): { ok: boolean; status: string } {
  const truth = z3Truth(s.times);
  if (!truth) return { ok: false, status: 'W tych danych nie da się odczytać punktów 50% i 16%.' };
  const f = z3Fits(s.shape, s.median, truth);
  if (f.shape && f.median) return { ok: true, status: `Pasuje: krzywa idzie po schodkach (kształt ${fmtFixed(s.shape, 2)}, mediana ${fmtInt(s.median)} dni).` };
  if (!f.median) return { ok: false, status: s.median < truth.median ? 'Krzywa przecina 50% za wcześnie: mediana jest za mała.' : 'Krzywa przecina 50% za późno: mediana jest za duża.' };
  return { ok: false, status: s.shape > truth.shape ? 'Mediana pasuje, ale kształt jest za duży: krzywa opada zbyt wolno na początku i zbyt szybko później.' : 'Mediana pasuje, ale kształt jest za mały: krzywa opada zbyt szybko na początku i zbyt wolno później.' };
}

const Z3_TRUTH_DEFAULT = z3Truth(timesOf(drawPool(makeEnv(DEFAULT_SEED, {}), Z3.n, STREAM_Z3), Z3.shape, Z3.median))!;

const z3: ManipulationTask = {
  kind: 'manipulacja',
  id: '3.14-z3',
  title: 'Dopasuj krzywą do graczy samouczka',
  prompt: `Schodki pokazują krzywą przetrwania ${fmtInt(Z3.n)} graczy samouczka. Parametrów z danych nie podajemy.\n\n**Ustaw kształt i medianę tak, żeby krzywa modelu pasowała do schodków:** mediana najwyżej ${fmtInt(Z3.tolMedian)} dzień od wartości z danych, kształt najwyżej ${fmtNum(Z3.tolShape)} od wartości z danych.`,
  demo: z3Demo,
  hints: [
    'Mediana to dzień, w którym schodki przecinają 50%. Ustaw ją najpierw i sprawdź status.',
    'Spójrz, jak schodki opadają: najpierw szybko, a potem wolniej (kształt poniżej 1), równo (kształt 1), czy z przyspieszeniem (kształt powyżej 1).',
    `Odczytaj dwa punkty schodków: dzień, w którym zostaje 50%, i dzień, w którym zostaje ${fmtPct(Z3.s2)}. Wstaw je do wzoru: kształt = ln(ln(1 / ${fmtFixed(Z3.s2, 2)}) / ln(1 / ${fmtFixed(0.5, 1)})) / ln(t₁₆ / t₅₀), gdzie t₅₀ i t₁₆ to te dwa dni.`,
  ],
  explanation: `Model ma dwa parametry: mediana ustawia, gdzie krzywa przecina 50%, a kształt — jak wygląda spadek. Oba da się odczytać z dwóch punktów schodków (50% i ${fmtPct(Z3.s2)}). Dane powstały z kształtu ${fmtFixed(Z3.shape, 2)} i mediany ${fmtInt(Z3.median)} dni, ale z ${fmtInt(Z3.n)} graczy odczyt wychodzi trochę inaczej: dopasowujemy do danych, nie do prawdy, której nie znamy.`,
  check: (state) => z3Check(state as Z3State),
  samples: { correct: { ksztalt: round(Math.round(Z3_TRUTH_DEFAULT.shape * 20) / 20, 2), mediana: Math.round(Z3_TRUTH_DEFAULT.median) }, wrong: { ksztalt: Z3.startShape, mediana: Z3.startMedian } },
};

// ───────────────────────────── 4. dobierz rozkład ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode',
  id: '3.14-z4',
  title: 'Który rozkład czasu do zdarzenia',
  prompt: '**Do każdej wielkości z telemetrii dobierz rozkład.**',
  options: [
    { id: 'wyk', label: 'wykładniczy' },
    { id: 'wei-m', label: 'Weibulla, ryzyko maleje' },
    { id: 'wei-r', label: 'Weibulla, ryzyko rośnie' },
    { id: 'logn', label: 'logarytmiczno-normalny' },
  ],
  scenarios: [
    { id: 'serwer', text: 'Czas między błędami stabilnego serwera.', correct: 'wyk', why: 'Błędy przychodzą ze stałym tempem, niezależnie od siebie: ryzyko jest stałe, więc wykładniczy (lekcja 3.10), czyli Weibulla z kształtem 1.' },
    { id: 'nowi', text: 'Czas do odejścia nowego użytkownika; najwięcej odchodzi w pierwszych dniach.', correct: 'wei-m', why: 'Kto przetrwał pierwsze dni, odchodzi rzadziej: ryzyko maleje, kształt poniżej 1.' },
    { id: 'bateria', text: 'Czas do wyczerpania baterii kontrolera, która z każdym cyklem słabnie.', correct: 'wei-r', why: 'Zużycie sprawia, że ryzyko awarii rośnie z czasem: kształt powyżej 1.' },
    { id: 'sesja', text: 'Długość sesji, na którą wpływa wiele czynników naraz (pora dnia, sprzęt, nastrój, cel wizyty).', correct: 'logn', why: 'Wiele czynników działających mnożąco daje rozkład logarytmiczno-normalny (lekcja 3.12), a nie historię „ryzyko rośnie albo maleje”.' },
    { id: 'samouczek', text: 'Czas do porzucenia samouczka, gdy najwięcej osób rezygnuje już na pierwszym ekranie.', correct: 'wei-m', why: 'Najwięcej rezygnacji jest na początku, potem coraz mniej: ryzyko maleje, kształt poniżej 1.' },
  ],
  hints: [
    'Przy każdym opisie zapytaj: czy szansa zdarzenia w najbliższej chwili jest stała, rośnie, czy maleje z czasem? A może to w ogóle nie jest czas do jednego zdarzenia?',
    'Stałe ryzyko → wykładniczy. Ryzyko maleje (najgorzej na początku) → Weibulla z kształtem poniżej 1. Ryzyko rośnie (zużycie, starzenie) → Weibulla z kształtem powyżej 1. Wielkość będąca iloczynem wielu wpływów → logarytmiczno-normalny.',
    'Błędy stabilnego serwera: wykładniczy. Odejście nowych użytkowników i porzucenie samouczka na pierwszym ekranie: ryzyko maleje. Bateria, która słabnie: ryzyko rośnie. Długość sesji: logarytmiczno-normalny.',
  ],
  explanation: 'Weibulla to rodzina: kształt 1 daje wykładniczy, poniżej 1 ryzyko maleje, powyżej 1 rośnie. Długość sesji to osobny mechanizm (iloczyn wielu czynników), a nie ryzyko zmieniające się w czasie.',
  samples: {
    correct: { serwer: 'wyk', nowi: 'wei-m', bateria: 'wei-r', sesja: 'logn', samouczek: 'wei-m' },
    wrong: { serwer: 'wyk', nowi: 'wei-r', bateria: 'wyk', sesja: 'wei-r', samouczek: 'wei-m' },
  },
};

export const tasks: Task[] = [z1, z2, z3, z4];
