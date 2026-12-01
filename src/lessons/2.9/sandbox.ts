/**
 * Lekcja 2.9 — piaskownica: cztery wartości (0, 1, 2 i wartość skrajna), suwaki szans, widok
 * „liczebności (1 000 sesji) / szanse”, słupki wkładów, najczęstsza wartość, podpora ręczna albo w równowadze
 * oraz losowanie 1 000 sesji z tabeli (średnia bieżąca zbliża się do wartości oczekiwanej).
 *
 * Przy ustawieniach domyślnych to ta sama tabela i te same klocki co w krokach lekcji (ten sam strumień).
 */
import { fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { BlockItem, Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { drawCategories } from '../../world';
import { PROBS, SB, SESSIONS, STREAM_SB_DRAW, VALUES, countsOf, drawQueue, expected, modeValues, sandboxTable, tiltDeg, type Table } from './model';
import {
  CAM_MAIN,
  CAM_SIDE,
  beamScene,
  bledow,
  countLabels,
  ev,
  evLabel,
  expectedFormula,
  massSize,
  modeLabel,
  modeLabelHeight,
  pose,
  pr,
  probLabels,
  stackHeight,
  term,
  tiltText,
  xOf,
} from './scene';

export interface SandboxState {
  table: Table;
  clipped: boolean;
  /** Czy obcięta została także szansa wartości 2. */
  clippedP2: boolean;
  view: 'szanse' | 'liczebnosci';
  contrib: boolean;
  showMode: boolean;
  balance: boolean;
  /** Podpora ustawiona suwakiem (gdy nie „w równowadze”). */
  manual: number;
  side: boolean;
  /** 1 000 sesji z dokładnymi liczebnościami (widok „liczebności”). */
  queue: Uint8Array;
  /** Liczby błędów wylosowanych sesji (akcja „Losuj”). */
  drawn: number[];
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

const axisMaxOf = (t: Table): number => Math.max(VALUES[VALUES.length - 1], t.values[t.values.length - 1]);
const supportOf = (s: SandboxState): number => (s.balance ? expected(s.table) : Math.min(s.manual, axisMaxOf(s.table)));
const drawnMean = (s: SandboxState): number => s.drawn.reduce((a, b) => a + b, 0) / s.drawn.length;

function modeText(t: Table): string {
  const vals = modeValues(t);
  const share = t.probs[t.values.indexOf(vals[0])];
  return vals.length === 1
    ? `najczęstsza wartość: ${fmtInt(vals[0])} (${fmtPct(share)} sesji)`
    : `najczęstsze wartości: ${fmtList(vals.map((v) => fmtInt(v)))} (po ${fmtPct(share)} sesji)`;
}

/** Odczyt „uwaga” przy obcięciu: które szanse i do ilu (liczby z bieżącej tabeli). */
export function clipNote(s: Pick<SandboxState, 'table' | 'clippedP2'>): string {
  const t = s.table;
  return s.clippedP2
    ? `suwaki dawały razem więcej niż 1 — obcięte: szansa wartości ${fmtInt(t.values[2])} do ${pr(t.probs[2])}, szansa wartości skrajnej do ${pr(t.probs[3])}`
    : `suwaki dawały razem więcej niż 1 — szansa wartości skrajnej obcięta do ${pr(t.probs[3])}`;
}

function sandboxView(s: SandboxState): SceneSpec {
  const t = s.table;
  const axisMax = axisMaxOf(t);
  const support = supportOf(s);
  const deg = tiltDeg(t, support);
  const counts = countsOf(s.queue, t.values.length);
  const labels: LabelItem[] = s.view === 'liczebnosci' ? countLabels(t, counts, support, deg, axisMax) : probLabels(t, support, deg, axisMax);
  if (s.balance) labels.push(evLabel(xOf(support, axisMax), `wartość oczekiwana: ${ev(support)}`));
  if (s.showMode) {
    const v = modeValues(t)[0];
    const k = t.values.indexOf(v);
    const p = pose(support, deg, axisMax);
    const hs = s.view === 'liczebnosci' ? counts.map((n) => stackHeight(n, axisMax)) : t.probs.map((q) => massSize(q, axisMax)[1]);
    labels.push(modeLabel(p, v, axisMax, modeLabelHeight(hs, k, axisMax), t.probs[k], modeText(t)));
  }
  const extra: BlockItem[] = [];
  if (s.drawn.length > 0) {
    const m = drawnMean(s);
    const x = xOf(Math.min(m, axisMax), axisMax);
    extra.push({ key: 'losowanie', pos: [x, 0.15, 4.4], size: 0.3, color: 'ink', tags: ['losowanie'], info: `średnia z ${fmtInt(s.drawn.length)} wylosowanych sesji: ${ev(m)}` });
    // z boku podłoga jest skrócona do kreski — podpis nad sceną zamiast przed podporą
    labels.push({ key: 'losowanie', pos: s.side ? [x, 6.4, 0] : [x, 0.02, 4.7], text: `średnia z losowania: ${ev(m)}`, style: 'normal', color: 'ink', anchor: s.side ? 'bottom' : 'top', tags: ['losowanie'] });
  }
  return beamScene({
    table: t,
    axisMax,
    support,
    queue: s.view === 'liczebnosci' ? s.queue : undefined,
    masses: s.view === 'szanse',
    contrib: s.contrib,
    massInfo: (k) => `${bledow(t.values[k])} w sesji: szansa ${pr(t.probs[k])}`,
    axisTitle: 'liczba błędów w sesji',
    supportInfo: `podpora w punkcie ${ev(support)}`,
    labels,
    camera: s.side ? CAM_SIDE : CAM_MAIN,
    caption: `${s.view === 'liczebnosci' ? `${fmtInt(SESSIONS)} klocków-sesji w stosach` : 'Bloki-masy: wysokość to szansa'}; ${tiltText(deg)}.${s.drawn.length > 0 ? ' Mała kula na podłodze: średnia z wylosowanych sesji.' : ''}`,
    extra: [{ kind: 'blocks', id: 'losowanie', shape: 'sphere', items: extra }],
  });
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'skrajna', label: 'Wartość skrajna (liczba błędów w serii)', kind: 'slider', default: SB.extreme.def, min: SB.extreme.min, max: SB.extreme.max, step: SB.extreme.step, format: (v) => fmtInt(v) },
    { id: 'p1', label: `Szansa wartości ${fmtInt(VALUES[1])}`, kind: 'slider', default: PROBS[1], min: SB.prob.min, max: SB.prob.max, step: SB.prob.step, format: pr },
    { id: 'p2', label: `Szansa wartości ${fmtInt(VALUES[2])}`, kind: 'slider', default: PROBS[2], min: SB.prob.min, max: SB.prob.max, step: SB.prob.step, format: pr },
    { id: 'pX', label: 'Szansa wartości skrajnej', kind: 'slider', default: PROBS[3], min: SB.prob.min, max: SB.prob.max, step: SB.prob.step, format: pr },
    {
      id: 'widok',
      label: 'Na belce',
      kind: 'choice',
      default: 'szanse',
      options: [
        { value: 'szanse', label: 'szanse' },
        { value: 'liczebnosci', label: `liczebności (${fmtInt(SESSIONS)} sesji)` },
      ],
    },
    { id: 'wklady', label: 'Pokaż wkłady', kind: 'toggle', default: false },
    { id: 'najczestsza', label: 'Pokaż najczęstszą wartość', kind: 'toggle', default: false },
    { id: 'rownowaga', label: 'Ustaw podporę w równowadze', kind: 'toggle', default: true },
    { id: 'podpora', label: 'Podpora (gdy nie w równowadze)', kind: 'slider', default: 3, min: SB.support.min, max: SB.support.max, step: SB.support.step, format: (v) => fmtNum(v, 2) },
    { id: 'bok', label: 'Widok z boku', kind: 'toggle', default: false },
  ],
  intro: `Szansa 0 błędów to reszta do 1; gdy suwaki dają razem więcej niż 1, szansa wartości skrajnej jest obcinana. Sprawdź: jak daleko ucieka podpora, gdy wartość skrajna rośnie, a jej szansa zostaje mała; przy jakich szansach najczęstsza wartość i wartość oczekiwana stoją blisko siebie; co robi średnia z losowania ${fmtInt(SB.draw)} sesji. Wyłącz „równowagę” i przesuwaj podporę ręcznie — belka powie, w którą stronę się przechyla.`,
  init(env) {
    const x = num(env.params.skrajna, SB.extreme.def);
    const { table, clipped, clippedP2 } = sandboxTable(num(env.params.p1, PROBS[1]), num(env.params.p2, PROBS[2]), num(env.params.pX, PROBS[3]), x);
    return {
      table,
      clipped,
      clippedP2,
      view: env.params.widok === 'liczebnosci' ? 'liczebnosci' : 'szanse',
      contrib: bool(env.params.wklady, false),
      showMode: bool(env.params.najczestsza, false),
      balance: bool(env.params.rownowaga, true),
      manual: num(env.params.podpora, 3),
      side: bool(env.params.bok, false),
      queue: drawQueue(env, SESSIONS, table.probs),
      drawn: [],
    };
  },
  view: sandboxView,
  readouts(s): Readout[] {
    const t = s.table;
    const e = expected(t);
    const support = supportOf(s);
    const out: Readout[] = [
      { label: 'wartość oczekiwana', text: ev(e), value: e, tag: 'podpora', strong: true },
      { label: 'najczęstsza wartość', text: fmtList(modeValues(t).map((v) => fmtInt(v))), tag: 'najczestsza' },
      { label: 'szansa 0 błędów (reszta do 1)', text: pr(t.probs[0]), value: t.probs[0], tag: 'w0' },
      { label: 'stan belki', text: tiltText(tiltDeg(t, support)) },
    ];
    if (s.clipped) out.push({ label: 'uwaga', text: clipNote(s) });
    if (s.drawn.length > 0) out.push({ label: `średnia z ${fmtInt(s.drawn.length)} wylosowanych sesji`, text: ev(drawnMean(s)), value: drawnMean(s), tag: 'losowanie' });
    return out;
  },
  formulas(s): LiveFormula[] {
    const t = s.table;
    const out: LiveFormula[] = [{ ...expectedFormula(t), note: 'Wartość oczekiwana = suma (wartość × szansa). Najedź na składnik, żeby podświetlić blok.' }];
    if (s.view === 'liczebnosci') {
      const c = countsOf(s.queue, t.values.length);
      const total = c.reduce((a, n, k) => a + n * t.values[k], 0);
      out.push({
        result: term('średnia z klocków', total / s.queue.length, ev(total / s.queue.length), 'podpora'),
        expr: [term('suma błędów', total, fmtInt(total)), '/', term('liczba sesji', s.queue.length, fmtInt(s.queue.length))],
        note: 'Na klockach wychodzi to samo co z tabeli szans.',
      });
    }
    if (s.drawn.length > 0) {
      const total = s.drawn.reduce((a, b) => a + b, 0);
      out.push({
        result: term('średnia z losowania', total / s.drawn.length, ev(total / s.drawn.length), 'losowanie'),
        expr: [term('suma błędów wylosowanych sesji', total, fmtInt(total)), '/', term('liczba wylosowanych sesji', s.drawn.length, fmtInt(s.drawn.length))],
        note: 'Im więcej sesji, tym bliżej wartości oczekiwanej — prawo wielkich liczb z lekcji 2.1.',
      });
    }
    return out;
  },
  actions: [
    {
      id: 'losuj',
      label: `Losuj ${fmtInt(SB.draw)} sesji z tabeli`,
      *run(state, env) {
        const cats = drawCategories('random', SB.draw, state.table.probs, env.rng(STREAM_SB_DRAW));
        const all = Array.from(cats, (k) => state.table.values[k]);
        for (let n = SB.drawChunk; n < all.length; n += SB.drawChunk) yield { ...state, drawn: all.slice(0, n) };
        return { ...state, drawn: all };
      },
      progress: (s) => s.drawn.length / SB.draw,
    },
  ],
};
