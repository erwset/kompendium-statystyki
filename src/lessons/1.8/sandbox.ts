/**
 * Lekcja 1.8 — piaskownica: zbiór (buildy 1.4 i 1.5 / generator 20 kontra 20 / generator 1000 kontra 1000),
 * próg budżetu, poziom percentyla, widok (schodki / QQ dwóch zbiorów / QQ względem dzwonu), ziarno.
 * Odczyty: odsetek ≤ progu i ponad progiem dla obu zbiorów, percentyl ze schodków i z interpolacji, największa
 * pionowa odległość między schodkami. Akcja „20 nowych losowań” nakłada schodki z nowych prób na prawdę.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, FormulaTerm, LabelItem, LineSeries, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { median, sortedCopy } from '../../stats/describe';
import {
  BUDGET,
  BUDGET_MAX,
  BUDGET_MIN,
  CROSS_LO,
  DRAWS,
  LEVEL,
  NAME_14,
  NAME_15,
  N_BIG,
  N_SMALL,
  S14,
  S15,
  STREAM_SB,
  STREAM_SB_DRAWS,
  bellPairs,
  countAbove,
  countAtMost,
  drawFrames,
  interpQuantile,
  pairs,
  stepGap,
  stepQuantile,
  stepRank,
  truthGap,
} from './model';
import {
  MS_DOMAIN,
  STEPS_VIEW,
  budgetLabel,
  buildName,
  diagonal,
  frac2,
  gridStairLine,
  hLine,
  legend,
  ms,
  msTicks,
  pName,
  pomiarow,
  qqDots,
  stairAxes,
  stairLine,
  titleLabel,
  truthLine,
  vLine,
  xAxis,
  yAxis,
  type Chart,
  type View,
} from './scene';

export type SetId = 'buildy' | 'gen20' | 'gen1000';
export type ViewId = 'schodki' | 'qq' | 'dzwon';

export interface SandboxState {
  set: SetId;
  view: ViewId;
  budget: number;
  level: number;
  /** Dwa zbiory, posortowane. */
  a: Float64Array;
  b: Float64Array;
  names: [string, string];
  /** Akcja: schodki z nowych losowań (posortowane). */
  draws: Float64Array[] | null;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const isSet = (v: unknown): v is SetId => v === 'buildy' || v === 'gen20' || v === 'gen1000';
const isView = (v: unknown): v is ViewId => v === 'schodki' || v === 'qq' || v === 'dzwon';
const sizeOf = (set: SetId): number => (set === 'gen1000' ? N_BIG : N_SMALL);
const isGen = (s: SandboxState): boolean => s.set !== 'buildy';
const ceil5 = (v: number): number => 5 * Math.ceil(v / 5);

/** Dwa zbiory wybranego źródła; generator: dwa niezależne potomki strumienia piaskownicy. */
export function sandboxSets(set: SetId, rngOf: (k: number) => import('../../stats/rng').Rng): { a: Float64Array; b: Float64Array; names: [string, string] } {
  if (set === 'buildy') return { a: S14, b: S15, names: [buildName(NAME_14), buildName(NAME_15)] };
  const r = rngOf(STREAM_SB);
  const n = sizeOf(set);
  return { a: sortedCopy(drawFrames(r.fork(), n)), b: sortedCopy(drawFrames(r.fork(), n)), names: ['próba A', 'próba B'] };
}

/** Wykres piaskownicy (pełna wysokość, bez rzędów klocków). */
export const SB_CHART: Chart = { x0: -7.6, x1: 8.2, y0: -6.4, y1: 6.4, dx: MS_DOMAIN, dy: [0, 1] };
const SB_QQ = (maxV: number): Chart => ({ x0: -7.6, x1: 5.2, y0: -6.4, y1: 6.4, dx: [10, Math.max(45, ceil5(maxV))], dy: [10, Math.max(45, ceil5(maxV))] });
const SB_BELL = (maxV: number): Chart => ({ x0: -7.6, x1: 5.2, y0: -6.4, y1: 6.4, dx: [5, 30], dy: [5, Math.max(45, ceil5(maxV))] });

/** Linia schodków zbioru: dokładne stopnie przy małej próbie, łamana na siatce przy dużej. */
export function setLine(c: Chart, sorted: Float64Array, key: string, color: LineSeries['color'], tags: string[], opacity = 1, width?: number): LineSeries {
  if (sorted.length > 200) return gridStairLine(c, sorted, key, color, tags, 601, 0.3, opacity, width ?? 2);
  const l = stairLine(c, sorted, key, color, tags, sorted.length, 0.3, opacity);
  return width ? { ...l, width } : l;
}

/** Schodki z nowych losowań (cienkie, półprzezroczyste) — pas szumu wokół prawdy. */
export function drawLines(c: Chart, draws: Float64Array[] | null): LineSeries[] {
  return (draws ?? []).map((d, i) => setLine(c, d, `los-${i}`, 'blueSoft', ['losowania'], 0.55, 1.5));
}

function stairsView(v: View, s: SandboxState): SceneSpec {
  const c = SB_CHART;
  const lines: LineSeries[] = [];
  if (isGen(s) || s.draws) lines.push(truthLine(c));
  lines.push(...drawLines(c, s.draws));
  lines.push(setLine(c, s.a, 'zbior-a', 'blue', ['a']), setLine(c, s.b, 'zbior-b', 'orange', ['b']));
  const labels: LabelItem[] = [
    titleLabel(`Schodki: ${s.names[0]} i ${s.names[1]}, po ${pomiarow(s.a.length)}`, 8.4),
    budgetLabel(c, s.budget, `próg ${ms(s.budget, 1)}`),
    { key: 'poziom-podpis', pos: [c.x1 + 0.12, c.y0 + (c.y1 - c.y0) * s.level, 0.5], text: fmtFixed(s.level, 2), anchor: 'left', tags: ['poziom'] },
    ...legend(c, [
      { text: s.names[0], color: 'blue', tag: 'a' },
      { text: s.names[1], color: 'orange', tag: 'b' },
      ...(isGen(s) || s.draws ? [{ text: 'prawda generatora', color: 'muted' as const, tag: 'prawda' }] : []),
    ]),
  ];
  return {
    camera: v.cam,
    actors: [
      ...stairAxes(c),
      { kind: 'lines', id: 'schodki', series: lines },
      { kind: 'lines', id: 'miary', series: [vLine(c, 'prog', s.budget), hLine(c, 'poziom', s.level)] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: `Niebieskie schodki: ${s.names[0]}, pomarańczowe: ${s.names[1]}.${isGen(s) || s.draws ? ' Szara krzywa: prawda generatora.' : ''}${s.draws ? ` Cienkie półprzezroczyste linie: ${fmtInt(s.draws.length)} nowych losowań po ${pomiarow(s.draws[0].length)}.` : ''} Pionowa linia: próg, pozioma: poziom percentyla.`,
  };
}

function qqView(v: View, s: SandboxState): SceneSpec {
  const ps = pairs(s.a, s.b);
  const c = SB_QQ(Math.max(s.a[s.a.length - 1], s.b[s.b.length - 1]));
  const size = s.a.length > 200 ? 0.12 : 0.24;
  return {
    camera: v.cam,
    actors: [
      yAxis(c, 'qq-y', `${s.names[1]} (ms)`, msTicks(c.dy, 6)),
      xAxis(c, 'qq-x', `${s.names[0]} (ms)`, msTicks(c.dx, 6)),
      { kind: 'blocks', id: 'punkty', shape: 'sphere', items: qqDots(c, ps.map((p) => p[0]), ps.map((p) => p[1]), 'q', 'neutral', size, (i) => `${fmtInt(i + 1)}. para: ${ms(ps[i][0], 1)} i ${ms(ps[i][1], 1)}`, () => ['pary']) },
      { kind: 'lines', id: 'miary', series: [diagonal(c)] },
      { kind: 'labels', id: 'podpisy', items: [titleLabel(`QQ: ${s.names[0]} i ${s.names[1]}, po ${pomiarow(s.a.length)}`, 8.4)] },
    ],
    caption: 'Punkt = para pomiarów z tego samego miejsca w szeregu obu zbiorów. Szara przekątna: tu leżałyby punkty, gdyby zbiory były takie same.',
  };
}

function bellView(v: View, s: SandboxState): SceneSpec {
  const pa = bellPairs(s.a);
  const pb = bellPairs(s.b);
  const c = SB_BELL(Math.max(s.a[s.a.length - 1], s.b[s.b.length - 1]));
  const size = s.a.length > 200 ? 0.12 : 0.24;
  return {
    camera: v.cam,
    actors: [
      yAxis(c, 'dz-y', 'pomiar (ms)', msTicks(c.dy, 6)),
      xAxis(c, 'dz-x', 'kwantyl dzwonu (ms)', msTicks(c.dx, 5)),
      {
        kind: 'blocks',
        id: 'punkty',
        shape: 'sphere',
        items: [
          ...qqDots(c, pa.x, pa.y, 'a', 'blue', size, (i) => `${s.names[0]}: ${ms(pa.y[i], 1)}; dzwon ${ms(pa.x[i], 1)}`, () => ['a']),
          ...qqDots(c, pb.x, pb.y, 'b', 'orange', size, (i) => `${s.names[1]}: ${ms(pb.y[i], 1)}; dzwon ${ms(pb.x[i], 1)}`, () => ['b']),
        ],
      },
      { kind: 'lines', id: 'miary', series: [diagonal({ ...c, dy: [c.dy[0], c.dx[1]] })] },
      { kind: 'labels', id: 'podpisy', items: [titleLabel('QQ względem dzwonu o tej samej średniej i odchyleniu', 8.4), ...legend({ ...c, x1: c.x1 + 5.4 }, [{ text: s.names[0], color: 'blue', tag: 'a' }, { text: s.names[1], color: 'orange', tag: 'b' }])] },
    ],
    caption: 'Kropka = pomiar: w poziomie miejsce, w którym stałby w dzwonie o tej samej średniej i odchyleniu, w pionie jego czas. Odbicie w górę na prawym końcu = długi ogon.',
  };
}

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
/** Miejsca po przecinku odsetka: przy 1000 pomiarów 3 (999 / 1 000 = 0,999, nie 1,00). */
const shareDigits = (n: number): number => (n >= N_BIG ? 3 : 2);

function formulas(s: SandboxState): LiveFormula[] {
  const out: LiveFormula[] = [];
  ([
    [s.a, s.names[0], 'a'],
    [s.b, s.names[1], 'b'],
  ] as const).forEach(([sorted, name, tag]) => {
    const k = countAtMost(sorted, s.budget);
    out.push({
      result: term(`odsetek ≤ ${fmtNum(s.budget, 1)}, ${name}`, k / sorted.length, fmtFixed(k / sorted.length, shareDigits(sorted.length)), tag),
      expr: [term(`pomiary ≤ ${ms(s.budget, 1)}`, k, fmtInt(k), tag), '/', term('wszystkie pomiary', sorted.length, fmtInt(sorted.length))],
    });
  });
  const n = s.a.length;
  out.push({
    result: term(`miejsce ${pName(s.level)} ze schodków`, stepRank(n, s.level), fmtInt(stepRank(n, s.level))),
    expr: ['sufit z (', term('liczba pomiarów', n, fmtInt(n)), '×', term('poziom', s.level, fmtFixed(s.level, 2), 'poziom'), ')'],
    note: '„Sufit” to zaokrąglenie w górę do liczby całkowitej: pierwszy pomiar, przy którym schodki sięgają poziomu.',
  });
  return out;
}

function readouts(s: SandboxState): Readout[] {
  const out: Readout[] = [];
  ([
    [s.a, s.names[0], 'a'],
    [s.b, s.names[1], 'b'],
  ] as const).forEach(([sorted, name, tag]) => {
    const n = sorted.length;
    const kAbove = countAbove(sorted, s.budget);
    const above = kAbove / n;
    const st = stepQuantile(sorted, s.level);
    const ip = interpQuantile(sorted, s.level);
    out.push(
      { label: `${name}: odsetek ≤ progu`, text: fmtFixed((n - kAbove) / n, shareDigits(n)), value: (n - kAbove) / n, tag },
      { label: `${name}: ponad progiem`, text: fmtPct(above, n >= N_BIG ? 1 : 0), value: above, tag },
      { label: `${name}: ${pName(s.level)} ze schodków (ms)`, text: fmtFixed(st, 2), value: st, tag },
      { label: `${name}: ${pName(s.level)} z interpolacji (ms)`, text: fmtFixed(ip, 2), value: ip, tag },
    );
  });
  const g = stepGap(s.a, s.b);
  out.push({ label: 'największa pionowa odległość między schodkami', text: frac2(g.gap), value: g.gap, strong: true });
  if (isGen(s)) out.push({ label: `odległość od prawdy: ${s.names[0]}`, text: frac2(truthGap(s.a)), value: truthGap(s.a) });
  if (s.draws && s.draws.length > 0) {
    const m = median(s.draws.map(truthGap));
    out.push({ label: `typowa odległość od prawdy (mediana z ${fmtInt(s.draws.length)} losowań)`, text: frac2(m), value: m, strong: true });
  }
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'zbior',
      label: 'Zbiory',
      kind: 'choice',
      default: 'buildy',
      options: [
        { value: 'buildy', label: `${buildName(NAME_14)} i ${buildName(NAME_15)}` },
        { value: 'gen20', label: `generator: ${fmtInt(N_SMALL)} kontra ${fmtInt(N_SMALL)}` },
        { value: 'gen1000', label: `generator: ${fmtInt(N_BIG)} kontra ${fmtInt(N_BIG)}` },
      ],
    },
    { id: 'prog', label: 'Próg budżetu', kind: 'slider', default: BUDGET, min: BUDGET_MIN, max: BUDGET_MAX, step: 0.1, format: (v) => ms(v, 1) },
    { id: 'poziom', label: 'Poziom percentyla', kind: 'slider', default: LEVEL, min: 0.5, max: 0.99, step: 0.01, format: (v) => fmtFixed(v, 2) },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'schodki',
      options: [
        { value: 'schodki', label: 'schodki' },
        { value: 'qq', label: 'kwantyl–kwantyl dwóch zbiorów' },
        { value: 'dzwon', label: 'kwantyl–kwantyl względem dzwonu' },
      ],
    },
  ],
  intro: `Wybierz zbiory i widok, przesuwaj próg i poziom. Sprawdź trzy rzeczy: przy buildach schodki zamieniają się miejscami, gdy próg przechodzi przez ok. ${ms(CROSS_LO)}; dwie próby po ${fmtInt(N_SMALL)} z tego samego generatora dają schodki daleko od siebie, a po ${fmtInt(N_BIG)} — prawie jedne na drugich; przycisk „${fmtInt(DRAWS)} nowych losowań” pokazuje, jak szeroki jest pas szumu wokół prawdy.`,
  init(env) {
    const set = isSet(env.params.zbior) ? env.params.zbior : 'buildy';
    const sets = sandboxSets(set, (k) => env.rng(k));
    return {
      set,
      view: isView(env.params.widok) ? env.params.widok : 'schodki',
      budget: Math.min(BUDGET_MAX, Math.max(BUDGET_MIN, num(env.params.prog, BUDGET))),
      level: Math.min(0.99, Math.max(0.5, num(env.params.poziom, LEVEL))),
      ...sets,
      draws: null,
    };
  },
  view(s) {
    if (s.view === 'qq') return qqView(STEPS_VIEW, s);
    if (s.view === 'dzwon') return bellView(STEPS_VIEW, s);
    return stairsView(STEPS_VIEW, s);
  },
  readouts,
  formulas,
  actions: [
    {
      id: 'losowania',
      label: `${fmtInt(DRAWS)} nowych losowań`,
      *run(start, env) {
        const rng = env.rng(STREAM_SB_DRAWS);
        const n = sizeOf(start.set);
        const draws: Float64Array[] = [];
        for (let i = 0; i < DRAWS; i++) {
          draws.push(sortedCopy(drawFrames(rng.fork(), n)));
          if (i + 1 < DRAWS) yield { ...start, view: 'schodki', draws: [...draws] };
        }
        return { ...start, view: 'schodki', draws };
      },
      progress: (s) => (s.draws ? s.draws.length / DRAWS : 0),
    },
  ],
};
