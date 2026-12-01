/**
 * Lekcja 0.4 — piaskownica: szerokość i początek koszyków, liczba sesji, oś w liczbach albo odsetkach,
 * akcja „inny dzień". Przy ustawieniach domyślnych dzień 1 to te same sesje co w krokach, dzień 2 —
 * „drugi dzień" z kroków.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  BLOCKS_LIMIT,
  N_SESSIONS,
  ORIGIN,
  ORIGIN_SLIDER,
  SANDBOX_SESSIONS,
  STREAM_MAIN,
  WIDTH,
  WIDTH_SLIDER,
  drawDay,
  humps,
  makeBins,
  pickHighlight,
  round2,
  tallest,
  type Bins,
} from './model';
import {
  CAM_MAIN,
  MAIN,
  READ_Y,
  binCountFormula,
  binNumberFormulas,
  binRange,
  domainFor,
  histScene,
  humpText,
  ms,
  pct1,
  pctTick,
  readLabel,
  sesjach,
  sesji,
} from './scene';

export interface SandboxState {
  n: number;
  width: number;
  origin: number;
  share: boolean;
  /** Numer dnia (od 0); akcja „inny dzień" dodaje 1. */
  day: number;
  values: Float64Array;
}

const num = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

function stateFor(env: Env, day: number): SandboxState {
  const n = num(env, 'sesje', N_SESSIONS);
  return {
    n,
    width: num(env, 'szerokosc', WIDTH),
    origin: num(env, 'poczatek', ORIGIN),
    share: env.params.odsetek === true,
    day,
    values: drawDay(env, STREAM_MAIN, day, n),
  };
}

const binsOf = (s: SandboxState): Bins => makeBins(s.values, s.origin, s.width);
const topShown = (s: SandboxState, top: number): string => (s.share ? `${pct1(top / s.n)} sesji` : sesji(top));

function view(s: SandboxState): SceneSpec {
  const b = binsOf(s);
  const peaks = humps(b.counts);
  const top = tallest(b.counts);
  const blocks = s.n <= BLOCKS_LIMIT;
  const h = pickHighlight(s.values, b);
  return histScene({
    camera: CAM_MAIN,
    frame: MAIN,
    values: s.values,
    domain: domainFor(ORIGIN_SLIDER.min, b.end),
    bins: b,
    layout: blocks ? 'columns' : 'bars',
    look: { highlight: blocks ? h : -1 },
    yAxis: s.share ? { title: 'odsetek sesji', fmt: pctTick, scale: 1 / s.n } : { title: 'liczba sesji' },
    countLabels: !s.share && blocks && b.count <= 20,
    peaks,
    labels: [
      readLabel('lewy', MAIN.x0, READ_Y, humpText(peaks.length), 'left', 'accent', ['garby']),
      readLabel('prawy', MAIN.x1, READ_Y, `najwyższy słupek: ${topShown(s, top)}`, 'right'),
    ],
    unitLabel: blocks ? '1 klocek = 1 sesja' : '1 słupek = 1 koszyk',
    caption: `Dzień ${fmtInt(s.day + 1)}: ${sesji(s.n)}, koszyki po ${ms(s.width)} od ${ms(s.origin)}.${blocks ? ' Pomarańczowy klocek to sesja ze wzoru.' : ''}`,
  });
}

function readouts(s: SandboxState): Readout[] {
  const b = binsOf(s);
  const top = tallest(b.counts);
  return [
    { label: 'liczba koszyków', text: fmtInt(b.count), value: b.count },
    s.share
      ? { label: 'najwyższy słupek', text: pct1(top / s.n), value: top / s.n }
      : { label: 'najwyższy słupek', text: sesji(top), value: top },
    { label: 'garbów według reguły', text: fmtInt(humps(b.counts).length), value: humps(b.counts).length, tag: 'garby', strong: true },
    { label: 'sesje poza zakresem (przed pierwszym koszykiem)', text: fmtInt(b.below + b.above), value: b.below + b.above },
  ];
}

function formulas(s: SandboxState): LiveFormula[] {
  const b = binsOf(s);
  const h = pickHighlight(s.values, b);
  const nb = binNumberFormulas(s.values[h], b);
  return [
    binCountFormula(b),
    nb[0],
    nb[1],
    { ...nb[2], note: `Sesja ${fmtInt(h + 1)}: ${ms(round2(s.values[h]))} → koszyk ${binRange(b, nb[1].result.value)}.` },
  ];
}

export const sandbox: Demo<SandboxState> = {
  intro: `Sprawdź trzy rzeczy. Przesuń szerokość od ${ms(WIDTH_SLIDER.min)} do ${ms(WIDTH_SLIDER.max)} i zobacz, gdzie kończy się szum, a zaczyna zatarcie. Przy ${ms(WIDTH)} przesuń początek koszyków. Potem kliknij „Inny dzień” kilka razy przy ${sesjach(SANDBOX_SESSIONS[0])} i przy ${sesjach(SANDBOX_SESSIONS[SANDBOX_SESSIONS.length - 1])}: przy których garby przeżywają nowe dane?`,
  params: [
    { id: 'szerokosc', label: 'Szerokość koszyka', kind: 'slider', default: WIDTH, min: WIDTH_SLIDER.min, max: WIDTH_SLIDER.max, step: WIDTH_SLIDER.step, format: (v) => ms(v) },
    { id: 'poczatek', label: 'Początek pierwszego koszyka', kind: 'slider', default: ORIGIN, min: ORIGIN_SLIDER.min, max: ORIGIN_SLIDER.max, step: ORIGIN_SLIDER.step, format: (v) => ms(v) },
    {
      id: 'sesje',
      label: 'Liczba sesji',
      help: `Powyżej ${fmtInt(BLOCKS_LIMIT)} sesji zamiast klocków stoją słupki.`,
      kind: 'slider',
      default: N_SESSIONS,
      values: SANDBOX_SESSIONS,
      min: SANDBOX_SESSIONS[0],
      max: SANDBOX_SESSIONS[SANDBOX_SESSIONS.length - 1],
      scale: 'log',
      format: (v) => fmtNum(v),
    },
    { id: 'odsetek', label: 'Oś pionowa: odsetek sesji', help: 'Wyłączone: liczba sesji w koszyku. Włączone: liczba sesji w koszyku / wszystkie sesje.', kind: 'toggle', default: false },
  ],
  init: (env) => stateFor(env, 0),
  view: (s) => view(s),
  readouts: (s) => readouts(s),
  formulas: (s) => formulas(s),
  actions: [
    {
      id: 'inny-dzien',
      label: 'Inny dzień',
      *run(s, env) {
        return { ...s, day: s.day + 1, values: drawDay(env, STREAM_MAIN, s.day + 1, s.n) };
      },
    },
  ],
};
