/**
 * Lekcja 1.3 — piaskownica: długość ogona, liczba sesji, odcięcie (0–25% z każdego końca) i rodzaj odpornej
 * średniej (ucinana / winsoryzowana). Histogram czasów ładowania z generatora: sesje odcięte (albo przyciągnięte)
 * są pomarańczowe. Odczyty: średnia, mediana, obie odporne średnie, iloraz średnia / mediana, odsetek sesji
 * poniżej średniej. Wzory na żywo z podstawionymi sumami.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Demo, FormulaTerm, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { AXIS_MAX, CUT_PCT, GEN_MEDIAN_S, N_GEN, STREAM_SB, TAIL_DEFAULT, TAIL_MAX, TAIL_MIN, TAIL_STEP, drawZ, loadsFromZ, shownRatio, sortOrder, summarize, type Summary } from './model';
import { STEPS_LAYOUT, compose, countMax, histCounts, histItems, markActors, overLabel, sek, sesji, timeAxis, titleLabel } from './scene';

/** „po 1 sesji”, „po 2 sesje”, „po 100 sesji”. */
const poSesji = (n: number): string => (n === 1 ? 'po 1 sesji' : `po ${sesji(n)}`);

export const N_VALUES = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
export const CUT_MAX = 25;

export interface SandboxState {
  tail: number;
  n: number;
  pct: number;
  kind: 'ucinana' | 'winsor';
  loads: Float64Array;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const L = STEPS_LAYOUT;
const term = (label: string, value: number, digits = 2, tag?: string): FormulaTerm => ({ label, value, text: fmtNum(value, digits), ...(tag ? { tag } : {}) });

const memo = new WeakMap<SandboxState, Summary>();
export function sbSummary(s: SandboxState): Summary {
  let hit = memo.get(s);
  if (!hit) memo.set(s, (hit = summarize(s.loads, s.pct)));
  return hit;
}

/** Które sesje są odcięte (przyciągnięte): pierwsze i ostatnie `cut` w szeregu. */
function cutMask(s: SandboxState, cut: number): Uint8Array {
  const order = sortOrder(s.loads);
  const mask = new Uint8Array(s.loads.length);
  for (let k = 0; k < cut; k++) {
    mask[order[k]] = 1;
    mask[order[order.length - 1 - k]] = 1;
  }
  return mask;
}

const robustName = (s: SandboxState): string => (s.kind === 'ucinana' ? 'średnia ucinana' : 'średnia winsoryzowana');
const robustValue = (s: SandboxState, sum: Summary): number => (s.kind === 'ucinana' ? sum.trimMean : sum.winMean);

function view(s: SandboxState): SceneSpec {
  const sum = sbSummary(s);
  const mask = cutMask(s, sum.cut);
  const kept: number[] = [];
  const cut: number[] = [];
  s.loads.forEach((v, i) => (mask[i] ? cut : kept).push(v));
  const hk = histCounts(kept, AXIS_MAX);
  const hc = histCounts(cut, AXIS_MAX);
  const total = hk.counts.map((c, k) => c + hc.counts[k]);
  const yMax = countMax(Math.max(...total));
  const m = markActors(
    L,
    AXIS_MAX,
    [{ key: 'mediana', value: sum.median, text: `mediana ${sek(sum.median)}`, row: 0 }],
    [
      { key: 'srednia', value: sum.mean, text: `średnia ${sek(sum.mean)}`, row: 0 },
      { key: 'odporna', value: robustValue(s, sum), text: `${robustName(s)} ${sek(robustValue(s, sum))}`, row: 1 },
    ],
  );
  return compose(L, {
    axis: timeAxis(L, AXIS_MAX),
    bricks: [],
    bars: histItems(
      L,
      [
        { counts: hk.counts, color: 'blue', tag: 'zostaja', name: 'w środku' },
        { counts: hc.counts, color: 'orange', tag: 'odciete', name: s.kind === 'ucinana' ? 'odcięte' : 'przyciągnięte' },
      ],
      AXIS_MAX,
      yMax,
    ),
    lines: m.lines,
    labels: [
      titleLabel(L, `${sesji(s.n)} z generatora, ogon ${fmtNum(s.tail, 2)}`),
      ...m.labels,
      { key: 'licznik', pos: [L.x1, L.upRows[1], 0], text: `średnia / mediana = ${fmtFixed(shownRatio(sum.mean, sum.median), 2)}`, anchor: 'right', style: 'muted' },
      ...overLabel(L, hk.over + hc.over, AXIS_MAX),
    ],
    caption:
      sum.cut === 0
        ? 'Przy tym odcięciu nie wypada ani jedna sesja: odporna średnia równa się zwykłej.'
        : `Pomarańczowe: ${poSesji(sum.cut)} z każdego końca szeregu, ${s.kind === 'ucinana' ? 'odcięte przed liczeniem średniej' : 'przyciągnięte do najbliższej pozostałej wartości'}.`,
  });
}

function formulas(s: SandboxState): LiveFormula[] {
  const sum = sbSummary(s);
  const n: FormulaTerm = { label: 'liczba sesji', value: sum.n, text: fmtInt(sum.n) };
  const out: LiveFormula[] = [{ result: term('średnia', sum.mean, 2, 'srednia'), expr: [term('suma wszystkich czasów', sum.sum, 1), '/', n] }];
  if (s.kind === 'ucinana') {
    out.push({
      result: term('średnia ucinana', sum.trimMean, 2, 'odporna'),
      expr: [term('suma pozostałych', sum.trimSum, 1, 'zostaja'), '/', { label: 'liczba pozostałych', value: sum.trimN, text: fmtInt(sum.trimN), tag: 'zostaja' }],
      note: `Odcięto ${poSesji(sum.cut)} z każdego końca: część całkowita z ${fmtInt(sum.n)} × ${fmtInt(s.pct)} / 100.`,
    });
  } else {
    out.push({
      result: term('średnia winsoryzowana', sum.winMean, 2, 'odporna'),
      expr: [term('suma po przyciągnięciu', sum.winSum, 1, 'odciete'), '/', n],
      note: `Z każdego końca ${sesji(sum.cut)} ${verbFor(sum.cut, 'zamienia', 'zamieniają', 'zamienia')} się w najbliższą pozostałą wartość: z dołu w ${sek(sum.lo, 1)}, z góry w ${sek(sum.hi, 1)}.`,
    });
  }
  out.push({ result: term('iloraz średniej do mediany', shownRatio(sum.mean, sum.median), 2), expr: [{ label: 'średnia', value: sum.mean, text: fmtFixed(sum.mean, 2), tag: 'srednia' }, '/', { label: 'mediana', value: sum.median, text: fmtFixed(sum.median, 2), tag: 'mediana' }] });
  return out;
}

function readouts(s: SandboxState): Readout[] {
  const sum = sbSummary(s);
  return [
    { label: 'średnia (s)', text: fmtFixed(sum.mean, 2), value: sum.mean, tag: 'srednia' },
    { label: 'mediana (s)', text: fmtFixed(sum.median, 2), value: sum.median, tag: 'mediana' },
    { label: `średnia ucinana ${fmtInt(s.pct)}% (s)`, text: fmtFixed(sum.trimMean, 2), value: sum.trimMean, tag: s.kind === 'ucinana' ? 'odporna' : undefined, strong: s.kind === 'ucinana' },
    { label: `średnia winsoryzowana ${fmtInt(s.pct)}% (s)`, text: fmtFixed(sum.winMean, 2), value: sum.winMean, tag: s.kind === 'winsor' ? 'odporna' : undefined, strong: s.kind === 'winsor' },
    { label: 'średnia / mediana', text: fmtFixed(shownRatio(sum.mean, sum.median), 2), value: shownRatio(sum.mean, sum.median) },
    { label: 'sesje poniżej średniej', text: fmtPct(sum.below / sum.n), value: sum.below / sum.n },
  ];
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'ogon', label: 'Długość ogona', kind: 'slider', default: TAIL_DEFAULT, min: TAIL_MIN, max: TAIL_MAX, step: TAIL_STEP, format: (v) => fmtNum(v, 2), help: `Rozrzut czasów ładowania w skali logarytmicznej; mediana świata zostaje ${sek(GEN_MEDIAN_S, 0)}.` },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: N_GEN, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'odciecie', label: 'Odcięcie z każdego końca', kind: 'slider', default: CUT_PCT, min: 0, max: CUT_MAX, step: 1, format: (v) => `${fmtInt(v)}%` },
    {
      id: 'rodzaj',
      label: 'Odporna średnia',
      kind: 'choice',
      default: 'ucinana',
      options: [
        { value: 'ucinana', label: 'ucinana (odcięte wypadają)' },
        { value: 'winsor', label: 'winsoryzowana (odcięte przyciągnięte)' },
      ],
    },
  ],
  intro: `Sprawdź trzy rzeczy. Przy ogonie ${fmtNum(TAIL_MIN, 2)} wszystkie miary prawie się pokrywają, a przy ${fmtNum(TAIL_MAX, 2)} średnia odjeżdża daleko w prawo. Przy ${fmtInt(N_VALUES[0])} sesjach i ogonie ${fmtNum(TAIL_MAX, 2)} porównaj średnią z ucinaną: najdłuższa sesja wchodzi do średniej, a z ucinanej wypada. Odcięcie 0% daje zwykłą średnią.`,
  init(env) {
    const tail = Math.min(TAIL_MAX, Math.max(TAIL_MIN, num(env.params.ogon, TAIL_DEFAULT)));
    const n = Math.max(1, Math.round(num(env.params.n, N_GEN)));
    const pct = Math.min(CUT_MAX, Math.max(0, Math.round(num(env.params.odciecie, CUT_PCT))));
    const kind = env.params.rodzaj === 'winsor' ? 'winsor' : 'ucinana';
    return { tail, n, pct, kind, loads: loadsFromZ(drawZ(env.rng(STREAM_SB), n), tail) };
  },
  view,
  formulas,
  readouts,
};
