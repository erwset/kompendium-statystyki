import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, Env, SceneSpec, Trap } from '../../engine/types';
import { sampleBinomial } from '../../stats/dist';
import { CRASHES, DEFAULTS, LOSS, N, S_TRAP, TRUE_CRASH, anchorCutoff, anchorLogLoss, drawDay, outcome, type Day } from './model';
import { sceneOf } from './scene';

// ───────── pułapka 1: „większa próba to naprawi” ─────────
export const REPS = 24, MAX_DAYS = 30;
const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };
const X0 = -8, X1 = 8, P_MAX = 0.2, ROW = 0.24, Y_ROW0 = -2.6;
const xOf = (p: number): number => X0 + (p / P_MAX) * (X1 - X0);

export interface DaysState { days: number; shares: number[] }
/** Każdy wiersz = jeden analityk z własnym okresem `days` dni; liczba zachowanych awarii z rozkładu dwumianowego. */
function drawShares(env: Env, days: number): number[] {
  const r = env.rng(S_TRAP);
  const rows = Array.from({ length: REPS }, () => r.fork());
  return rows.map((rr) => {
    const kept = sampleBinomial(rr, CRASHES * days, 1 - LOSS);
    return kept / ((N - CRASHES) * days + kept);
  });
}
export const meanOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

function daysScene(s: DaysState): SceneSpec {
  const dots: BlockItem[] = s.shares.map((p, j) => ({ key: j, pos: [xOf(p), Y_ROW0 + j * ROW, 0], size: [0.22, 0.22, 0.22], color: 'orange', info: `okres ${j + 1}: ${fmtPct(p, 2)} awarii w tabeli` }));
  const yTop = Y_ROW0 + REPS * ROW;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os', from: [X0, Y_ROW0 - 0.5, 0], to: [X1, Y_ROW0 - 0.5, 0], ticks: [0, 0.05, 0.1, 0.15, 0.2].map((p) => ({ t: p / P_MAX, label: fmtPct(p) })), title: 'odsetek awarii' },
    { kind: 'blocks', id: 'okresy', shape: 'sphere', items: dots },
    { kind: 'lines', id: 'kreski', series: [
      { key: 'prawda', points: [[xOf(TRUE_CRASH), Y_ROW0 - 0.5, 0.2], [xOf(TRUE_CRASH), yTop, 0.2]], color: 'ink', width: 2, dashed: true },
      { key: 'obraz', points: [[xOf(meanOf(s.shares)), Y_ROW0 - 0.5, 0.2], [xOf(meanOf(s.shares)), yTop, 0.2]], color: 'orange', width: 2 },
    ] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'p', pos: [xOf(TRUE_CRASH), yTop + 0.5, 0], text: `prawda ${fmtPct(TRUE_CRASH, 2)}`, style: 'value', color: 'ink' },
      { key: 'o', pos: [xOf(meanOf(s.shares)), yTop + 0.5, 0], text: `w tabeli ${fmtPct(meanOf(s.shares), 2)}`, style: 'value', color: 'orange' },
      { key: 't', pos: [0, yTop + 1.6, 0], text: `${fmtCount(REPS, 'okres', 'okresy', 'okresów')}, każdy: ${fmtCount(s.days, 'dzień', 'dni', 'dni')}`, style: 'title' },
    ] },
  ];
  return { camera: CAM, actors, caption: 'Każda kropka to odsetek awarii w tabeli z jednego okresu.' };
}

const daysDemo: Demo<DaysState> = {
  params: [{ id: 'dni', label: 'Liczba dni w okresie', kind: 'slider', default: 1, min: 1, max: MAX_DAYS, step: 1, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') }],
  init: (env) => {
    const days = Number(env.params.dni ?? 1);
    return { days, shares: drawShares(env, days) };
  },
  view: (s) => daysScene(s),
  readouts: (s) => [
    { label: 'prawda: odsetek awarii', text: fmtPct(TRUE_CRASH, 2), value: TRUE_CRASH, tag: 'prawda' },
    { label: 'w tabeli: średnio z okresów', text: fmtPct(meanOf(s.shares), 2), value: meanOf(s.shares), strong: true },
    { label: 'w tabeli: najniższy – najwyższy okres', text: `${fmtPct(Math.min(...s.shares), 2)} – ${fmtPct(Math.max(...s.shares), 2)}` },
  ],
};

// ───────── pułapka 2: „niepełne wyrzucę” ─────────
export interface DropState { day: Day; drop: boolean }
const dropDemo: Demo<DropState> = {
  params: [{ id: 'usun', label: 'Usuń sesje z uciętą długością', kind: 'toggle', default: false }],
  init: (env) => ({ day: drawDay(env), drop: env.params.usun === true }),
  view: (s, env) => sceneOf(s.day, outcome(s.day, s.drop ? 'obciecie' : 'cenzura', DEFAULTS, env), DEFAULTS),
  readouts: (s, env) => {
    const o = outcome(s.day, s.drop ? 'obciecie' : 'cenzura', DEFAULTS, env);
    return [
      { label: 'prawda: średnia długość', text: `${fmtFixed(o.truth, 1)} min`, value: o.truth, tag: 'prawda' },
      { label: 'w tabeli: średnia długość', text: `${fmtFixed(o.seen, 1)} min`, value: o.seen, tag: 'obraz', strong: true },
      { label: 'sesje w tabeli', text: `${fmtInt(o.den)} z ${fmtInt(N)}`, value: o.den },
    ];
  },
};

const A_CUT = anchorCutoff();
export const traps: Trap[] = [
  {
    id: 'wieksza-proba', title: 'Większa próba to naprawi',
    claim: `„${fmtPct(anchorLogLoss(), 2)} awarii to wynik z jednego dnia — weźmy cały miesiąc, to się wyrówna.”`,
    body: `Obciążenie doboru nie jest szumem. Każdego dnia ten sam mechanizm gubi ${fmtPct(LOSS)} logów sesji z awarią, więc dłuższy okres daje coraz dokładniej ten sam zły wynik. Więcej danych zmniejsza tylko rozrzut wokół złej wartości, a prawda ${fmtPct(TRUE_CRASH, 2)} zostaje daleko.`,
    watch: `Przesuwaj suwak „Liczba dni w okresie” od 1 do ${fmtInt(MAX_DAYS)}. Kropki skupiają się coraz ciaśniej, ale wokół ${fmtPct(anchorLogLoss(), 2)}, nie wokół przerywanej kreski prawdy.`,
    demo: daysDemo,
    fix: { lessonId: '5.2', text: 'obciążenie nie maleje z liczebnością' },
  },
  {
    id: 'usun-niepelne', title: 'Niepełne wyrzucę, będzie czyściej',
    claim: '„Sesje z uciętą długością to złe dane. Usuwam je i liczę z samych pełnych.”',
    body: `Usunięcie zamienia [[cenzurowanie]] w [[obcięcie]]. Ucięte sesje to akurat te długie, które jeszcze trwały w chwili eksportu, więc po ich usunięciu średnia spada jeszcze niżej (z rozkładu: z ${fmtFixed(A_CUT.censMean, 1)} do ${fmtFixed(A_CUT.truncMean, 1)} min), a ${fmtPct(1 - A_CUT.keptShare)} danych znika. Ucięta długość mówi „co najmniej tyle” — to informacja, którą potrafią wykorzystać metody z części 12.`,
    watch: 'Włącz i wyłącz „Usuń sesje z uciętą długością”. Patrz na średnią w tabeli i na liczbę sesji w odczytach.',
    demo: dropDemo,
    fix: { lessonId: '12.10', text: 'krzywa przeżycia, która korzysta z niepełnych sesji' },
  },
];
