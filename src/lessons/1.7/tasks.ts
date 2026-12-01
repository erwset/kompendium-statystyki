/**
 * Lekcja 1.7 — zadania (specyfikacja: docs/specs/1.7.md, „Zadania”):
 *   1 manipulacja (próg podziału dwugarbnego histogramu na grupy sprzętu),
 *   2 dobierz metodę (kształt rozkładu w pięciu sytuacjach),
 *   3 liczbowe (średnia całości po zmianie udziału słabego sprzętu).
 * Stan sceny zadania 1 ma liczbę sesji w złej grupie dla KAŻDEGO ustawienia progu, więc „najlepszy na suwaku”
 * jest liczony uczciwie. Treści i podpowiedzi to napisy stałe (liczby z rachunku bez losowania).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LiveFormula, SceneSpec, Task } from '../../engine/types';
import {
  BEST_SPLIT_TRUTH,
  BW_MS,
  MIX,
  N,
  NEW_WEAK_SHARE,
  SPLIT_GRID,
  SPLIT_MAX,
  SPLIT_MIN,
  SPLIT_SLACK_PP,
  SPLIT_STEP,
  STREAM_DATA,
  STRONG_MS,
  WEAK_MS,
  WEAK_SHARE,
  dataForks,
  drawArena,
  misassigned,
  misassignedTruth,
  mixMean,
  roundTo,
} from './model';
import { TASK_VIEW, f2, niceMax, layerCounts, panelActors, pct1, sesji, type Panel } from './scene';

// ───────────────────────────── 1. próg podziału ─────────────────────────────

export interface SplitState {
  t: number;
  values: number[];
  weak: boolean[];
  /** Liczba sesji w złej grupie dla każdego progu z SPLIT_GRID. */
  mis: number[];
}

const SPLIT_D: [number, number] = [8, 33];
/** Dopuszczalny nadmiar ponad najlepszy próg — w sesjach (porównanie na liczbach całkowitych). */
export const SLACK_SESSIONS = Math.round((SPLIT_SLACK_PP / 100) * N);
const DEFAULT_T = 18;

export function splitCheck(st: SplitState): { ok: boolean; count: number; best: number } {
  const i = SPLIT_GRID.findIndex((g) => Math.abs(g - st.t) < 1e-9);
  const count = i >= 0 ? st.mis[i] : misassigned(st.values, st.weak, st.t);
  const best = Math.min(...st.mis);
  return { ok: count - best <= SLACK_SESSIONS, count, best };
}

const splitDemo: Demo<SplitState> = {
  params: [{ id: 'prog', label: 'Próg podziału', kind: 'slider', min: SPLIT_MIN, max: SPLIT_MAX, step: SPLIT_STEP, default: DEFAULT_T, format: (v) => `${fmtNum(v, 1)} ms` }],
  intro: `Arena (c): ${sesji(N)} bez kolorów. Sesje poniżej progu malują się na niebiesko („szybkie”), od progu w górę na pomarańczowo („wolne”).`,
  init(env): SplitState {
    const t = roundTo(typeof env.params.prog === 'number' ? env.params.prog : DEFAULT_T, 2);
    const { arena, weak } = drawArena(N, dataForks(env.rng(STREAM_DATA)).arena);
    return { t, values: arena, weak, mis: SPLIT_GRID.map((g) => misassigned(arena, weak, g)) };
  },
  view(st): SceneSpec {
    const lc = layerCounts({ d0: SPLIT_D[0], d1: SPLIT_D[1], bw: BW_MS, values: st.values });
    const panel: Panel = {
      id: 'podzial',
      view: TASK_VIEW,
      x0: -9.8,
      x1: 10.8,
      y0: -4.6,
      y1: 3.8,
      d0: SPLIT_D[0],
      d1: SPLIT_D[1],
      bw: BW_MS,
      yMax: niceMax(Math.max(...lc.bottom)),
      values: st.values,
      mode: 'split',
      split: st.t,
      markers: [{ key: 'prog', value: st.t, label: `próg ${fmtNum(st.t, 1)} ms`, tag: 'prog' }],
      title: `Arena: ${sesji(N)}`,
      axisTitle: 'czas klatki (ms)',
      extra: [
        { key: 'szybkie', pos: [-10.4, 6.5, 0], text: 'niebieskie: poniżej progu', color: 'blue', anchor: 'left', tags: ['szybkie'] },
        { key: 'wolne', pos: [10.8, 6.5, 0], text: 'pomarańczowe: od progu w górę', color: 'orange', anchor: 'right', tags: ['wolne'] },
      ],
    };
    return { camera: TASK_VIEW.cam, actors: panelActors(panel), caption: 'Przesuwaj próg. Status pod sceną mówi, ile sesji trafiło do złej grupy sprzętu.' };
  },
  formulas(st): LiveFormula[] {
    const { count } = splitCheck(st);
    return [
      {
        result: { label: 'w złej grupie (%)', value: roundTo((100 * count) / N, 1), text: fmtFixed((100 * count) / N, 1) },
        expr: ['100', '×', { label: 'sesje w złej grupie', value: count, text: fmtInt(count) }, '/', { label: 'liczba sesji', value: N, text: fmtInt(N) }],
      },
    ];
  },
};

const w = WEAK_SHARE;
const share = (t: number): { pw: number; ps: number; total: number } => {
  const pw = roundTo(100 * misassignedTruth(t, 1), 2);
  const ps = roundTo(100 * misassignedTruth(t, 0), 2);
  return { pw, ps, total: roundTo(w * pw + (1 - w) * ps, 2) };
};
const truthLine = (t: number): string => {
  const s = share(t);
  return `przy ${fmtNum(t, 1)} ms: ${fmtNum(w)} × ${f2(s.pw)} + ${fmtNum(1 - w)} × ${f2(s.ps)} = ${f2(s.total)}%`;
};
const T_MEAN = roundTo(MIX.mean, 1);
const T_A = roundTo(Math.floor(BEST_SPLIT_TRUTH / SPLIT_STEP) * SPLIT_STEP, 2);
const T_B = roundTo(T_A + SPLIT_STEP, 2);

// ───────────────────────────── 2. dobierz kształt ─────────────────────────────

const FPS_CAP = 60;

// ───────────────────────────── 3. średnia przy nowym udziale ─────────────────────────────

const NEW_MEAN = mixMean(NEW_WEAK_SHARE);
const PLAIN_MEAN = (WEAK_MS + STRONG_MS) / 2;
const OLD_MEAN = mixMean(WEAK_SHARE);
const SWAPPED = NEW_WEAK_SHARE * STRONG_MS + (1 - NEW_WEAK_SHARE) * WEAK_MS;
const nw = NEW_WEAK_SHARE;
const partW = nw * WEAK_MS;
const partS = (1 - nw) * STRONG_MS;

export const tasks: Task[] = [
  {
    kind: 'manipulacja',
    id: '1.7-z1',
    title: 'Rozbij dwa garby na grupy',
    prompt: 'Histogram czasu klatki w Arenie ma dwa garby, ale nie wiesz, która sesja jest na którym sprzęcie. Chcesz podzielić sesje jednym progiem: poniżej — „szybkie”, od progu w górę — „wolne”.\n\n**Ustaw próg tak, żeby jak najmniej sesji trafiło do złej grupy sprzętu.**',
    demo: splitDemo,
    check(state) {
      const st = state as SplitState;
      const { ok, count } = splitCheck(st);
      const head = `Próg ${fmtNum(st.t, 1)} ms: w złej grupie ${sesji(count)} (${pct1(count, N)}).`;
      return { ok, status: ok ? `${head} Mniej się prawie nie da: najlepszy próg na suwaku daje najwyżej ${fmtNum(SPLIT_SLACK_PP, 1)} punktu procentowego mniej.` : `${head} Da się mniej.` };
    },
    hints: [
      'Próg postaw w dolinie między garbami, nie w średniej całości.',
      'Mocnych sesji jest więcej niż słabych, więc ich garb jest wyższy i szerzej rozlewa się w dolinę. Najlepszy próg przesuwa się przez to trochę w stronę garbu słabego sprzętu.',
      `W złej grupie = udział słabego × część słabych poniżej progu + udział mocnego × część mocnych od progu w górę (w procentach, ze świata generatora): ${truthLine(T_MEAN)}; ${truthLine(T_A)}; ${truthLine(T_B)}. Najmniej wychodzi między ${fmtNum(T_A, 1)} a ${fmtNum(T_B, 1)} ms.`,
    ],
    explanation: `Najmniej sesji trafia do złej grupy przy progu ok. ${fmtNum(BEST_SPLIT_TRUTH, 1)} ms: tam ważone garby mają tę samą wysokość, ok. ${fmtFixed(100 * misassignedTruth(BEST_SPLIT_TRUTH), 1)}% sesji w złej grupie. Próg w średniej (${fmtNum(T_MEAN, 1)} ms) daje ok. ${fmtFixed(100 * misassignedTruth(T_MEAN), 1)}%, bo odcina od mocnych ich prawy brzeg. Część sesji zawsze trafi źle: garby nachodzą na siebie, a sam czas klatki nie mówi, jaki był sprzęt. Pewny podział daje dopiero kolumna ze sprzętem.`,
    samples: { correct: { prog: T_A }, wrong: { prog: roundTo(Math.floor(T_MEAN / SPLIT_STEP) * SPLIT_STEP, 2) } },
  },
  {
    kind: 'dobierz-metode',
    id: '1.7-z2',
    title: 'Jaki kształt?',
    prompt: 'Do każdej sytuacji dobierz kształt histogramu, jakiego się spodziewasz.',
    options: [
      { id: 'sym', label: 'symetryczny' },
      { id: 'prawo', label: 'prawoskośny z długim ogonem' },
      { id: 'lewo', label: 'lewoskośny' },
      { id: 'dwa', label: 'dwugarbny' },
    ],
    scenarios: [
      { id: 'hol', text: 'Czas klatki w Holu, wszyscy gracze na tym samym sprzęcie.', correct: 'sym', why: 'Jedna grupa, a odchylenia w górę i w dół zdarzają się tak samo często: dzwon, jak (a) w lekcji.' },
      { id: 'dlugosc', text: 'Długość sesji w minutach.', correct: 'prawo', why: 'Sesja nie trwa krócej niż zero, ale bywa bardzo długa: większość krótkich, rzadkie maratony ciągną ogon w prawo (lekcja 0.5).' },
      { id: 'arena', text: 'Czas klatki w Arenie, gdy połowa graczy ma słaby sprzęt, a połowa mocny.', correct: 'dwa', why: 'Dwie grupy o różnych czasach klatki: każda daje swój garb, jak (c) w lekcji.' },
      {
        id: 'fps',
        text: `Średni FPS sesji przy limicie ${fmtInt(FPS_CAP)} klatek na sekundę: większość sesji ma ${fmtInt(FPS_CAP - 2)}–${fmtInt(FPS_CAP)}, część wyraźnie mniej.`,
        correct: 'lewo',
        why: `Limit odcina prawą stronę: powyżej ${fmtInt(FPS_CAP)} nic nie ma. Sesje z kłopotami ciągną ogon w stronę małych wartości, więc skośność jest ujemna.`,
      },
      { id: 'tunel', text: 'Czas od wejścia do Tunelu do pierwszego przycięcia.', correct: 'prawo', why: 'Zwykle przycięcie przychodzi szybko, ale czasem trzeba długo czekać: ogon w prawo, jak przy czasach ładowania.' },
    ],
    hints: [
      'Przy każdej sytuacji zadaj trzy pytania z lekcji: czy coś ogranicza wartości z jednej strony, czy są w danych dwie grupy, czy zdarzają się wartości dużo większe od typowych.',
      'Czasy oczekiwania i długości zwykle mają długi ogon w prawo. Limit od góry robi ogon w lewo. Dwie klasy sprzętu robią dwa garby.',
      `Hol na jednym sprzęcie → symetryczny; długość sesji → prawoskośny; Arena z dwoma sprzętami → dwugarbny (średnia całości wypada w dolinie: ${fmtNum(0.5)} × ${fmtNum(WEAK_MS)} + ${fmtNum(0.5)} × ${fmtNum(STRONG_MS)} = ${fmtNum(mixMean(0.5), 1)} ms); FPS z limitem → lewoskośny; czas do pierwszego przycięcia → prawoskośny.`,
    ],
    explanation: 'Kształt wynika z mechanizmu: jedna grupa bez ograniczeń daje dzwon, czekanie i długości bez górnej granicy dają długi ogon w prawo, limit od góry ogon w lewo, a kilka grup — kilka garbów.',
    samples: { correct: { hol: 'sym', dlugosc: 'prawo', arena: 'dwa', fps: 'lewo', tunel: 'prawo' }, wrong: { hol: 'sym', dlugosc: 'prawo', arena: 'sym', fps: 'prawo', tunel: 'prawo' } },
  },
  {
    kind: 'liczbowe',
    id: '1.7-z3',
    title: 'Nowy skład Areny',
    prompt: `W Arenie udział słabego sprzętu spadł z ${fmtNum(100 * WEAK_SHARE)}% do ${fmtNum(100 * NEW_WEAK_SHARE)}%. Czasy grup się nie zmieniły: słaby ${fmtNum(WEAK_MS)} ms, mocny ${fmtNum(STRONG_MS)} ms.\n\n**Ile wynosi teraz średni czas klatki całości?**`,
    answer: NEW_MEAN,
    tolerance: 0.05,
    unit: 'ms',
    answerText: `${fmtNum(NEW_MEAN, 1)} ms`,
    mistakes: [
      { value: PLAIN_MEAN, message: 'To zwykła średnia z dwóch czasów grup. Grupy nie są równe: każda wchodzi do średniej ze swoim udziałem.' },
      { value: OLD_MEAN, message: 'Tak wychodzi przy starym udziale słabego sprzętu. Podstaw nowy udział.' },
      { value: SWAPPED, message: 'Udziały stoją przy złych grupach: udział słabego mnoży się przez czas słabego sprzętu.' },
    ],
    hints: [
      'Każda grupa wnosi do średniej całości swój udział razy swój czas klatki.',
      `Słaby sprzęt wnosi ${fmtNum(nw)} × ${fmtNum(WEAK_MS)} = ${fmtNum(partW, 2)} ms.`,
      `Słaby: ${fmtNum(nw)} × ${fmtNum(WEAK_MS)} = ${fmtNum(partW, 2)} ms. Mocny: ${fmtNum(1 - nw)} × ${fmtNum(STRONG_MS)} = ${fmtNum(partS, 2)} ms. Razem: ${fmtNum(partW, 2)} + ${fmtNum(partS, 2)} = ${fmtNum(NEW_MEAN, 2)} ms.`,
    ],
    solution: [
      'średnia całości = udział słabego × czas słabego + udział mocnego × czas mocnego',
      `= ${fmtNum(nw)} × ${fmtNum(WEAK_MS)} + ${fmtNum(1 - nw)} × ${fmtNum(STRONG_MS)} = ${fmtNum(NEW_MEAN, 2)} ms`,
      `słaby sprzęt wnosi ${fmtNum(partW, 2)} ms, mocny ${fmtNum(partS, 2)} ms; razem ${fmtNum(partW, 2)} + ${fmtNum(partS, 2)} = ${fmtNum(NEW_MEAN, 2)} ms`,
    ],
    explanation: `Średnia całości to ${fmtNum(NEW_MEAN, 1)} ms: spadła o ${fmtNum(OLD_MEAN - NEW_MEAN, 1)} ms, choć żaden gracz nie przyspieszył i żadna grupa się nie zmieniła. Zmienił się tylko skład. Gdy porównujesz średnie z dwóch okresów, najpierw sprawdź, czy skład grup jest ten sam (lekcja 1.14).`,
    samples: { correct: fmtNum(NEW_MEAN, 1), wrong: fmtNum(PLAIN_MEAN, 1) },
  },
];

