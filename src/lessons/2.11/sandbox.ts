/**
 * Lekcja 2.11 — piaskownica: szerokość koszyka, liczba klatek, przedział [a, b], tryb osi pionowej,
 * jednostka (ms / s), prawdziwa krzywa i nierówne koszyki. Odczyty: pole nad [a, b] z krzywej i z danych,
 * wysokość krzywej w a i b, „szerokość × wysokość” jako przybliżenie dla wąskich przedziałów.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { AXIS, EVENT, MS_PER_S, N_FRAMES, PEAK_MS, STREAM_SANDBOX, UNEQUAL_EDGES, alignedBins, area, binsFromEdges, countIn, drawFrames, height, roundTo, type Bins } from './model';
import {
  CAM_MAIN,
  MAIN,
  areaItems,
  bandLabel,
  barItems,
  barValue,
  curveSeries,
  f4,
  fracText,
  ms,
  plotScene,
  rangeMs,
  vline,
  yFmt,
  yTitle,
  type Unit,
  type YMode,
} from './scene';

export const SB_WIDTHS = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5];
export const SB_FRAMES = [100, 1000, 10_000, 100_000];

export interface SandboxState {
  frames: Float64Array;
  w: number;
  a: number;
  b: number;
  mode: YMode;
  unit: Unit;
  curve: boolean;
  unequal: boolean;
}

const num = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};
const str = <T extends string>(env: Env, id: string, allowed: readonly T[], fallback: T): T => {
  const v = env.params[id];
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
};

const lo = (s: SandboxState): number => Math.min(s.a, s.b);
const hi = (s: SandboxState): number => Math.max(s.a, s.b);
const unitScale = (u: Unit): number => (u === 's' ? MS_PER_S : 1);
/** Czas w wybranej jednostce: „15 ms” albo „0,015 s”. */
const tText = (x: number, u: Unit): string => (u === 'ms' ? ms(x) : `${fmtNum(x / MS_PER_S, 4)} s`);

export function sandboxBins(s: SandboxState): Bins {
  return s.unequal ? binsFromEdges(s.frames, UNEQUAL_EDGES) : alignedBins(s.frames, s.w);
}
const domOf = (s: SandboxState): [number, number] => (s.unequal ? [UNEQUAL_EDGES[0], AXIS[1]] : AXIS);

/** Wysokość krzywej w trybie osi: gęstość × (n × szerokość) w liczebności, × szerokość w części. */
function curveScale(s: SandboxState): number | null {
  if (!s.curve) return null;
  if (s.mode === 'gestosc') return unitScale(s.unit);
  if (s.unequal) return null; // przy nierównych koszykach krzywa pasuje tylko do gęstości
  return s.mode === 'czesc' ? s.w : s.w * s.frames.length;
}

/** Szczyt osi pionowej: najwyższy słupek albo szczyt krzywej z zapasem, zaokrąglony do kreski. */
function yTop(s: SandboxState, b: Bins): number {
  let m = 0;
  for (let k = 0; k < b.counts.length; k++) m = Math.max(m, barValue(b, k, s.mode, s.unit));
  const cs = curveScale(s);
  if (cs !== null) m = Math.max(m, height(PEAK_MS) * cs);
  if (!(m > 0)) return 1;
  const ticks = niceTicks(0, m * 1.12, 5);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : m;
  return Math.ceil((m * 1.12) / step) * step;
}

export const sandbox: Demo<SandboxState> = {
  intro: 'Zmieniaj szerokość koszyka i liczbę klatek: w trybie „gęstość” słupki zostają na wysokości krzywej, w trybie „część” opadają razem z szerokością. Suwakami a i b zaznacz przedział i porównaj pole pod krzywą z częścią klatek z danych. Przełącz jednostkę na sekundy: kształt się nie zmienia, podziałka gęstości — tak.',
  params: [
    { id: 'szerokosc', label: 'Szerokość koszyka', kind: 'slider', default: 1, min: SB_WIDTHS[0], max: SB_WIDTHS[SB_WIDTHS.length - 1], values: SB_WIDTHS, scale: 'log', format: (v) => ms(v) },
    { id: 'klatki', label: 'Liczba klatek', kind: 'slider', default: N_FRAMES, min: SB_FRAMES[0], max: SB_FRAMES[SB_FRAMES.length - 1], values: SB_FRAMES, scale: 'log', format: fmtInt },
    { id: 'a', label: 'Początek przedziału a', kind: 'slider', default: EVENT[0], min: AXIS[0], max: AXIS[1], step: 0.5, format: (v) => ms(v) },
    { id: 'b', label: 'Koniec przedziału b', kind: 'slider', default: EVENT[1], min: AXIS[0], max: AXIS[1], step: 0.5, format: (v) => ms(v) },
    {
      id: 'os',
      label: 'Oś pionowa',
      kind: 'choice',
      default: 'gestosc',
      options: [
        { value: 'liczebnosc', label: 'liczebność' },
        { value: 'czesc', label: 'część' },
        { value: 'gestosc', label: 'gęstość' },
      ],
    },
    {
      id: 'jednostka',
      label: 'Jednostka czasu',
      kind: 'choice',
      default: 'ms',
      options: [
        { value: 'ms', label: 'ms' },
        { value: 's', label: 's' },
      ],
    },
    { id: 'krzywa', label: 'Pokaż prawdziwą krzywą', kind: 'toggle', default: true },
    { id: 'nierowne', label: 'Koszyki nierówne', help: `Koszyki z narzędzia: ${UNEQUAL_EDGES.slice(0, -1).map((e, k) => rangeMs(e, UNEQUAL_EDGES[k + 1])).join(', ')}.`, kind: 'toggle', default: false },
  ],
  init(env) {
    const n = num(env, 'klatki', N_FRAMES);
    return {
      frames: drawFrames(env, STREAM_SANDBOX, n),
      w: num(env, 'szerokosc', 1),
      a: num(env, 'a', EVENT[0]),
      b: num(env, 'b', EVENT[1]),
      mode: str(env, 'os', ['liczebnosc', 'czesc', 'gestosc'] as const, 'gestosc'),
      unit: str(env, 'jednostka', ['ms', 's'] as const, 'ms'),
      curve: env.params.krzywa !== false,
      unequal: env.params.nierowne === true,
    };
  },
  view(s): SceneSpec {
    const b = sandboxBins(s);
    const dom = domOf(s);
    const top = yTop(s, b);
    const cs = curveScale(s);
    const n = s.frames.length;
    const k = countIn(s.frames, lo(s), hi(s));
    return plotScene({
      camera: CAM_MAIN,
      f: MAIN,
      dom,
      unit: s.unit,
      axisY: { top, title: yTitle(s.mode, s.unit, s.unequal), fmt: yFmt(s.mode) },
      area: cs !== null && s.mode === 'gestosc' ? areaItems(MAIN, dom, top, lo(s), hi(s), 'orangeSoft', 'p', cs) : [],
      bars: barItems(b, MAIN, dom, top, (j) => barValue(b, j, s.mode, s.unit), {
        color: (j) => {
          const mid = (b.edges[j] + b.edges[j + 1]) / 2;
          return mid >= lo(s) && mid <= hi(s) ? 'orange' : 'blue';
        },
        opacity: cs !== null ? 0.8 : 1,
      }, s.unequal ? 'u' : `s${s.w}-`, s.unequal ? 0.97 : 0.9),
      curve: cs !== null ? [curveSeries(MAIN, dom, top, cs)] : [],
      marks: [vline('a', MAIN, dom, lo(s), 'orange', { width: 2 }), vline('b', MAIN, dom, hi(s), 'orange', { width: 2 })],
      labels: [
        bandLabel(MAIN, 'pole', 'left', 1, `pole z krzywej: ${f4(area(lo(s), hi(s)))}`, { color: 'orange', tags: ['pole'] }),
        bandLabel(MAIN, 'dane', 'right', 2, `z danych: ${fmtInt(k)} / ${fmtInt(n)} = ${fracText(k, n)}`),
      ],
      caption: `${fmtInt(n)} klatek, ${s.unequal ? 'koszyki nierówne' : `koszyki po ${ms(s.w)}`}, przedział ${rangeMs(lo(s), hi(s))}. Pomarańczowe słupki: koszyki ze środkiem w przedziale.`,
    });
  },
  formulas(s): LiveFormula[] {
    const n = s.frames.length;
    const k = countIn(s.frames, lo(s), hi(s));
    const u = s.unit;
    const mid = (lo(s) + hi(s)) / 2;
    // szerokość i wysokość w wybranej jednostce, zaokrąglone tak, jak je widać
    const w = roundTo((hi(s) - lo(s)) / unitScale(u), u === 'ms' ? 1 : 4);
    const h = roundTo(height(mid) * unitScale(u), u === 'ms' ? 4 : 1);
    return [
      {
        result: { label: `część klatek od ${tText(lo(s), u)} do ${tText(hi(s), u)}`, value: k / n, text: fracText(k, n), tag: 'pole' },
        expr: [{ label: 'klatki w przedziale', value: k, text: fmtInt(k) }, '/', { label: 'wszystkie klatki', value: n, text: fmtInt(n) }],
        note: `Pole pod krzywą nad tym przedziałem: ${f4(area(lo(s), hi(s)))}. Im więcej klatek, tym bliżej siebie te dwie liczby.`,
      },
      {
        result: { label: 'przybliżenie pola: szerokość × wysokość w środku', value: w * h, text: fmtNum(w * h, 6) },
        expr: [{ label: `szerokość przedziału (${u})`, value: w, text: fmtNum(w, 4) }, '×', { label: `wysokość krzywej przy ${tText(mid, u)} (na 1 ${u})`, value: h, text: fmtNum(h, 4) }],
        note: 'Działa dla wąskich przedziałów, gdzie krzywa jest prawie płaska. Dla szerokich różni się od pola.',
      },
    ];
  },
  readouts(s): Readout[] {
    const u = s.unit;
    const sc = unitScale(u);
    const d = u === 'ms' ? 4 : 1;
    const ha = roundTo(height(lo(s)) * sc, d);
    const hb = roundTo(height(hi(s)) * sc, d);
    return [
      { label: `pole nad [a; b] z krzywej`, text: f4(area(lo(s), hi(s))), value: roundTo(area(lo(s), hi(s)), 4), tag: 'pole', strong: true },
      { label: `wysokość krzywej w a (na 1 ${u})`, text: fmtNum(ha, d), value: ha },
      { label: `wysokość krzywej w b (na 1 ${u})`, text: fmtNum(hb, d), value: hb },
    ];
  },
};
