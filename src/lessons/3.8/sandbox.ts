/**
 * Lekcja 3.8 — piaskownica: rodzaj przedziału (dowolny / spóźnienie ostatniego zapisu / błąd najbliższego zapisu),
 * początek i koniec, krok zapisu (10–1000 ms), liczba składników sumy (1–12), prędkość awatara (0–10 m/s),
 * percentyl z suwaka; ziarno. Te same liczby z generatora przy każdym ustawieniu (strumień STREAM_SB).
 * Obrys: przy jednym składniku prostokąt gęstości (`ink`), przy kilku — dzwon o tej samej średniej i odchyleniu
 * (`muted` przerywany); kształt sumy tylko z symulacji.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import { percentile } from '../../stats/describe';
import { normalPdf } from '../../stats/prob';
import { CYCLE, SB, SQRT12, STREAM_SB, TWELVE, binCounts, dataStats, drawUniforms, onGrid, round, sdChain } from './model';
import { type Box, STEP_CAM, barsOf, chartActors, frame, term, yTicksFor } from './scene';

export type Kind = 'przedzial' | 'ostatni' | 'najblizszy';
export interface SandboxState {
  kind: Kind;
  a: number;
  b: number;
  cycle: number;
  k: number;
  speed: number;
  p: number;
  u: Float64Array;
}

const KMAX = SB.k.max;
const BINS = 20;
const BOX: Box = { x0: -9.0, x1: 10.6, y0: -8.0, h: 14.0 };

/** Przedział jednego składnika. */
export function component(s: SandboxState): [number, number] {
  if (s.kind === 'ostatni') return [0, s.cycle];
  if (s.kind === 'najblizszy') return [-s.cycle / 2, s.cycle / 2];
  return [s.a, s.b];
}

const valCache = new WeakMap<Float64Array, Map<string, Float64Array>>();
export function sbValues(s: SandboxState): Float64Array {
  const [lo, hi] = component(s);
  let m = valCache.get(s.u);
  if (!m) valCache.set(s.u, (m = new Map()));
  const key = `${lo}|${hi}|${s.k}`;
  let v = m.get(key);
  if (!v) {
    v = new Float64Array(SB.n);
    for (let i = 0; i < SB.n; i++) {
      let x = 0;
      for (let j = 0; j < s.k; j++) x += lo + (hi - lo) * s.u[i * KMAX + j];
      v[i] = x;
    }
    if (m.size > 100) m.clear();
    m.set(key, v);
  }
  return v;
}

export function theory(s: SandboxState): { mean: number; sd: number; max: number; min: number } {
  const [lo, hi] = component(s);
  return { mean: (s.k * (lo + hi)) / 2, sd: (Math.sqrt(s.k) * (hi - lo)) / SQRT12, max: s.k * hi, min: s.k * lo };
}

const KIND_TEXT: Record<Kind, string> = { przedzial: 'dowolny przedział', ostatni: 'spóźnienie ostatniego zapisu', najblizszy: 'błąd najbliższego zapisu' };

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'rodzaj',
      label: 'Co losujemy',
      kind: 'choice',
      default: 'ostatni',
      options: [
        { value: 'ostatni', label: 'spóźnienie ostatniego zapisu' },
        { value: 'najblizszy', label: 'błąd najbliższego zapisu' },
        { value: 'przedzial', label: 'dowolny przedział (początek, koniec)' },
      ],
    },
    { id: 'krok', label: 'Krok zapisu (ms)', kind: 'slider', default: CYCLE, min: SB.cycle.min, max: SB.cycle.max, step: SB.cycle.step, format: (v) => `${fmtInt(v)} ms` },
    { id: 'poczatek', label: 'Początek przedziału', kind: 'slider', default: 0, min: SB.lo.min, max: SB.lo.max, step: SB.lo.step, format: (v) => fmtInt(v) },
    { id: 'koniec', label: 'Koniec przedziału', kind: 'slider', default: CYCLE, min: SB.hi.min, max: SB.hi.max, step: SB.hi.step, format: (v) => fmtInt(v) },
    { id: 'skladniki', label: 'Liczba składników sumy', kind: 'slider', default: 1, min: SB.k.min, max: SB.k.max, step: 1, format: (v) => fmtInt(v) },
    { id: 'predkosc', label: 'Prędkość awatara (m/s)', kind: 'slider', default: 5, min: SB.speed.min, max: SB.speed.max, step: SB.speed.step, format: (v) => `${fmtNum(v, 1)} m/s` },
    { id: 'percentyl', label: 'Percentyl', kind: 'slider', default: 90, min: 1, max: 99, step: 1, format: (v) => `p${fmtInt(v)}` },
  ],
  intro: `Sprawdź trzy rzeczy: jak odchylenie zależy od szerokości przedziału (i dlaczego najbliższy zapis go nie zmienia), co dzieje się z kształtem, gdy dodajesz składniki sumy, i ile centymetrów daje krok zapisu przy danej prędkości. Początek i koniec działają tylko przy „dowolnym przedziale”; przy zapisie liczy się krok.`,
  init(env) {
    const kind = (['przedzial', 'ostatni', 'najblizszy'] as const).find((x) => x === env.params.rodzaj) ?? 'ostatni';
    const a = onGrid(env.params.poczatek, SB.lo, 0);
    const b = Math.max(onGrid(env.params.koniec, SB.hi, CYCLE), a + SB.hi.step);
    return {
      kind,
      a,
      b,
      cycle: onGrid(env.params.krok, SB.cycle, CYCLE),
      k: Math.round(onGrid(env.params.skladniki, { ...SB.k, step: 1 }, 1)),
      speed: onGrid(env.params.predkosc, SB.speed, 5),
      p: Math.round(onGrid(env.params.percentyl, { min: 1, max: 99, step: 1 }, 90)),
      u: drawUniforms(env, SB.n * KMAX, STREAM_SB),
    };
  },
  view(s) {
    const v = sbValues(s);
    const th = theory(s);
    const lo = th.min;
    const hi = th.max;
    const bw = (hi - lo) / BINS;
    const scale = 1 / (SB.n * bw);
    const counts = binCounts(v, lo, hi, BINS);
    const [c0, c1] = component(s);
    const h1 = 1 / (c1 - c0);
    const curve: Array<[number, number]> = Array.from({ length: 81 }, (_, i) => {
      const x = lo + ((hi - lo) * i) / 80;
      return [x, normalPdf(x, th.mean, th.sd)];
    });
    const peak = s.k === 1 ? h1 : Math.max(...curve.map((p) => p[1]));
    const top = 1.3 * Math.max(peak, Math.max(...counts) * scale);
    const pv = percentile(v, s.p);
    const ch = chartActors({
      id: 'sb-',
      box: BOX,
      visible: true,
      domain: [lo, hi],
      top,
      bars: barsOf(counts, lo, hi, scale, (_i, c, a, b) => `${fmtNum(a, 1)}–${fmtNum(b, 1)}: ${fmtInt(c)}`),
      lines: s.k === 1 ? [{ key: 'model', points: [[lo, 0], [lo, h1], [hi, h1], [hi, 0]], color: 'ink', width: 2.5, tags: ['model'] }] : [{ key: 'model', points: curve, color: 'muted', width: 2.5, dashed: true, tags: ['model'] }],
      markers: [
        { key: 'srednia', value: th.mean, text: `średnia ${fmtNum(th.mean, 1)}`, row: 0 },
        { key: 'perc', value: pv, text: `p${fmtInt(s.p)} z danych ${fmtNum(pv, 1)}`, row: 1, color: 'orange', dashed: true },
      ],
      xTicks: niceTicks(lo, hi, 6),
      yTicks: yTicksFor(top, 4),
      yFmt: (x) => fmtNum(x, 5),
      xTitle: s.k === 1 ? 'wartość (ms)' : `suma ${fmtInt(s.k)} składników (ms)`,
      yTitle: 'gęstość (na ms)',
    });
    const title = `${KIND_TEXT[s.kind]}${s.kind === 'przedzial' ? `: od ${fmtInt(s.a)} do ${fmtInt(s.b)}` : `, krok ${fmtInt(s.cycle)} ms`}${s.k > 1 ? `, suma ${fmtInt(s.k)} składników` : ''}`;
    const legend = s.k === 1 ? `słupki: ${fmtInt(SB.n)} losowań · obrys: prostokąt gęstości` : `słupki: ${fmtInt(SB.n)} sum · przerywana: dzwon o tej samej średniej i odchyleniu`;
    return frame(STEP_CAM, ch.actors, ch.labels, title, legend, 'Słupki: symulacja. Kreski: średnia ze wzoru i percentyl z danych.');
  },
  readouts(s): Readout[] {
    const v = sbValues(s);
    const st = dataStats(v);
    const th = theory(s);
    const [c0, c1] = component(s);
    const pv = percentile(v, s.p);
    const pf = c0 + (s.p / 100) * (c1 - c0);
    const cm = (x: number): number => (s.speed * Math.abs(x)) / 10;
    const sdShown = sdChain(c1 - c0, s.k).sum;
    const out: Readout[] = [
      { label: 'średnia — z danych', text: fmtFixed(st.mean, 1), value: round(st.mean, 1) },
      { label: 'średnia — ze wzoru', text: fmtFixed(th.mean, 1), value: round(th.mean, 1), tag: 'srednia' },
      { label: 'odchylenie — z danych', text: fmtFixed(st.sd, 1), value: round(st.sd, 1), strong: true },
      { label: 'odchylenie — ze wzoru', text: fmtFixed(sdShown, 1), value: round(sdShown, 1), strong: true },
      { label: 'najwięcej — z danych', text: fmtFixed(st.max, 1), value: round(st.max, 1) },
      { label: 'najwięcej możliwe', text: fmtFixed(th.max, 1), value: round(th.max, 1) },
      { label: `p${fmtInt(s.p)} — z danych`, text: fmtFixed(pv, 1), value: round(pv, 1), tag: 'perc' },
    ];
    if (s.k === 1) out.push({ label: `p${fmtInt(s.p)} — ze wzoru`, text: fmtFixed(pf, 1), value: round(pf, 1) });
    out.push(
      { label: 'średni błąd położenia bez znaku (cm, z danych)', text: fmtFixed(cm(st.meanAbs), 1), value: round(cm(st.meanAbs), 1), strong: true },
      { label: 'największy błąd położenia (cm, z danych)', text: fmtFixed(cm(Math.max(Math.abs(st.max), Math.abs(st.min))), 1), value: round(cm(Math.max(Math.abs(st.max), Math.abs(st.min))), 1) },
    );
    return out;
  },
  formulas(s): LiveFormula[] {
    const [c0, c1] = component(s);
    const w = c1 - c0;
    const { sq, sd1, rk, sum } = sdChain(w, s.k);
    const out: LiveFormula[] = [
      { result: term('średnia jednego składnika', (c0 + c1) / 2, fmtNum((c0 + c1) / 2, 1), 'srednia'), expr: ['(', term('początek', c0, fmtNum(c0, 1)), '+', term('koniec', c1, fmtNum(c1, 1)), ')', '/', '2'] },
      { result: term('odchylenie jednego składnika', w / sq, fmtFixed(sd1, 2)), expr: [term('szerokość', w, fmtNum(w, 1)), '/', term(`pierwiastek z ${fmtInt(TWELVE)}`, sq, fmtFixed(sq, 3))] },
    ];
    if (s.k > 1) {
      out.push({ result: term('odchylenie sumy', sum, fmtFixed(sum, 1)), expr: [term(`pierwiastek z liczby składników (${fmtInt(s.k)})`, rk, fmtFixed(rk, 3)), '×', term('odchylenie jednego składnika', sd1, fmtFixed(sd1, 2))], note: 'Wariancje niezależnych składników się dodają (lekcja 2.10), więc odchylenie rośnie jak pierwiastek z liczby składników.' });
    }
    return out;
  },
};
