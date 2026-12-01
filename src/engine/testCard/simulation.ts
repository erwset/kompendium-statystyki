/**
 * SZABLON KARTY TESTU — odpowiednik symulacyjny (permutacja albo bootstrap) na tych samych danych.
 *
 *   runSimulation — liczone RAZ w apply kroku etapu 'symulacja' (generator env.rng(SIM_STREAM)); wynik w stanie,
 *   simActors     — histogram wyników narastający w animacji (pierwsze k losowań), na osi świata bez efektu
 *                   (gęstość w tej samej skali co krzywa) albo na własnej osi,
 *   permutationDraw, bootstrapDiffDraw — gotowe „jedno losowanie” dla dwóch grup.
 */
import type { TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { fmtCount, fmtFixed, fmtNum, fmtP } from '../format';
import { binCounts, linearScale } from '../scales';
import type { ActorSpec, BlockItem, LabelItem } from '../types';
import { valueAxis, type Band } from './layout';
import { isExtreme, nullFrame, observedOf } from './nullScene';
import type { NullDistSpec, SimState, SimulationSpec } from './types';

/** Numer strumienia losowości symulacji (inne strumienie zostają dla danych autora). */
export const SIM_STREAM = 801;
export const SIM_INTERVAL_STREAM = 802;
const BINS = 48;

export function runSimulation<D>(spec: SimulationSpec<D>, data: D, r: TestResult, rng: Rng, intervalRng: Rng): SimState {
  const values = new Float64Array(spec.resamples);
  for (let i = 0; i < spec.resamples; i++) values[i] = spec.draw(data, rng);
  const observed = spec.observed ? spec.observed(data, r) : r.statistic;
  const tails = spec.tails ?? r.alternative;
  let extreme = 0;
  for (let i = 0; i < values.length; i++) if (isExtreme(values[i], observed, tails, spec.center ?? 0)) extreme++;
  let interval: SimState['interval'] = null;
  if (spec.interval) {
    const iv = spec.interval;
    const draws = new Float64Array(iv.resamples);
    for (let i = 0; i < iv.resamples; i++) draws[i] = iv.draw(data, intervalRng);
    draws.sort();
    const q = (p: number): number => {
      const pos = p * (draws.length - 1);
      const lo = Math.floor(pos);
      const hi = Math.min(draws.length - 1, lo + 1);
      return draws[lo] + (draws[hi] - draws[lo]) * (pos - lo);
    };
    interval = { lower: q((1 - iv.level) / 2), upper: q((1 + iv.level) / 2), level: iv.level, estimate: iv.estimate(data) };
  }
  return { values, observed, extreme, pValue: (extreme + 1) / (values.length + 1), interval };
}

/** Ile losowań pokazać w chwili t animacji: na początku powoli, potem coraz szybciej (t ≥ 1 → wszystkie). */
export function shownCount(total: number, t: number): number {
  if (t >= 1) return total;
  if (t <= 0) return 0;
  return Math.max(1, Math.round(total * Math.pow(t, 2.2)));
}

/**
 * Histogram symulacji. `count` — ile pierwszych losowań (domyślnie wszystkie).
 * Oś 'null': słupki gęstości w skali krzywej świata bez efektu (przy wielu losowaniach histogram „siada” na krzywej).
 */
export function simActors<D>(spec: SimulationSpec<D>, sim: SimState, nullSpec: NullDistSpec, r: TestResult, band: Band, count = sim.values.length): ActorSpec[] {
  const own = spec.axis !== 'null';
  const domain: [number, number] = spec.axis === 'null' ? nullFrame(nullSpec, r, band).domain : spec.axis.domain;
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 1.6;
  const x = linearScale(domain, [band.x0, band.x1]);
  const counts = binCounts(sim.values, { min: domain[0], max: domain[1], bins: BINS, count });
  const binW = (domain[1] - domain[0]) / BINS;
  const k = Math.max(1, count);
  let height: (c: number) => number;
  if (!own) {
    const f = nullFrame(nullSpec, r, band);
    height = (c) => f.h(c / (k * binW));
  } else {
    const all = binCounts(sim.values, { min: domain[0], max: domain[1], bins: BINS });
    const maxShare = Math.max(1, ...all) / sim.values.length;
    height = (c) => Math.min(1.1, c / k / maxShare) * (top - axisY);
  }
  const w = (band.x1 - band.x0) / BINS;
  const tails = spec.tails ?? r.alternative;
  const items: BlockItem[] = counts.map((c, i) => {
    const mid = domain[0] + (i + 0.5) * binW;
    const hh = Math.max(height(c), 0.001);
    const ext = spec.kind === 'permutation' && isExtreme(mid, sim.observed, tails, spec.center ?? 0);
    return { key: `h${i}`, pos: [x(mid), axisY + hh / 2, -0.02], size: [w * 0.92, hh, 0.02], color: ext ? 'orangeSoft' : 'blueSoft', opacity: c > 0 ? 0.85 : 0, tags: ['symulacja'] };
  });
  const actors: ActorSpec[] = [{ kind: 'blocks', id: 'sim-hist', shape: 'box', items }];
  const shownExtreme = countExtreme(sim, spec, r, count);
  const labels: LabelItem[] = [
    {
      key: 'count',
      pos: [band.x1, axisY - 1.55, 0],
      text: `${fmtCount(count, ...unitOf(spec))}${spec.kind === 'permutation' ? `, p ≈ ${fmtP((shownExtreme + 1) / (count + 1))}` : ''}`,
      style: 'value',
      color: 'blue',
      anchor: 'right',
      tags: ['symulacja'],
    },
  ];
  if (own) {
    actors.push(valueAxis('sim-axis', domain, band.x0, band.x1, axisY, spec.axis === 'null' ? '' : spec.axis.title, (v) => fmtNum(v)));
    const ox = Math.min(band.x1, Math.max(band.x0, x(sim.observed)));
    actors.push({ kind: 'lines', id: 'sim-mark', series: [{ key: 'obs', points: [[ox, axisY, 0.02], [ox, top + 0.3, 0.02]], color: 'accent', width: 3 }] });
    labels.push({ key: 'obs', pos: [ox, top + 0.65, 0], text: fmtFixed(sim.observed, 2), style: 'value', color: 'accent', anchor: 'center' });
  }
  actors.push({ kind: 'labels', id: 'sim-labels', items: labels });
  return actors;
}

/** Odmiana nazwy losowania: z opisu karty albo domyślna dla permutacji / bootstrapu. */
export function unitOf<D>(spec: SimulationSpec<D>): [string, string, string] {
  return spec.unit ?? (spec.kind === 'permutation' ? ['tasowanie', 'tasowania', 'tasowań'] : ['losowanie', 'losowania', 'losowań']);
}

function countExtreme<D>(sim: SimState, spec: SimulationSpec<D>, r: TestResult, count: number): number {
  const tails = spec.tails ?? r.alternative;
  let e = 0;
  for (let i = 0; i < Math.min(count, sim.values.length); i++) if (isExtreme(sim.values[i], sim.observed, tails, spec.center ?? 0)) e++;
  return e;
}

/** Wartość z danych dla symulacji na osi świata bez efektu: domyślnie wynik testu. */
export function simObserved<D>(spec: SimulationSpec<D>, nullSpec: NullDistSpec, data: D, r: TestResult): number {
  return spec.observed ? spec.observed(data, r) : observedOf(nullSpec, r);
}

// ───────────────────────────── gotowe losowania dla dwóch grup ─────────────────────────────

/**
 * `draw` z przygotowaniem raz na zestaw danych: `perData(d)` buduje funkcję losowania (np. permutationDraw),
 * a wynik jest pamiętany dla tego samego obiektu danych (WeakMap — bez wpływu na stan lekcji).
 *   draw: drawPerData((d) => permutationDraw(d.before, d.after, welchT))
 */
export function drawPerData<D extends object>(perData: (d: D) => (rng: Rng) => number): (d: D, rng: Rng) => number {
  const cache = new WeakMap<D, (rng: Rng) => number>();
  return (d, rng) => {
    let f = cache.get(d);
    if (!f) {
      f = perData(d);
      cache.set(d, f);
    }
    return f(rng);
  };
}

/**
 * Jedno tasowanie etykiet dwóch grup: łączymy wartości, losowo wybieramy tyle „a”, ile było naprawdę, resztę nazywamy „b”,
 * i liczymy miarę `statistic(a, b)` (np. t Welcha albo różnicę średnich).
 */
export function permutationDraw(a: ArrayLike<number>, b: ArrayLike<number>, statistic: (a: Float64Array, b: Float64Array) => number): (rng: Rng) => number {
  const pool = new Float64Array(a.length + b.length);
  pool.set(Array.from(a));
  pool.set(Array.from(b), a.length);
  const order = new Int32Array(pool.length);
  const sa = new Float64Array(a.length);
  const sb = new Float64Array(b.length);
  return (rng) => {
    for (let i = 0; i < order.length; i++) order[i] = i;
    for (let i = 0; i < a.length; i++) {
      const j = rng.int(i, order.length - 1);
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    for (let i = 0; i < a.length; i++) sa[i] = pool[order[i]];
    for (let i = 0; i < b.length; i++) sb[i] = pool[order[a.length + i]];
    return statistic(sa, sb);
  };
}

/** Jedno losowanie bootstrapu dwóch prób: osobno ze zwracaniem z a i z b, wynik = miara(b) − miara(a). */
export function bootstrapDiffDraw(a: ArrayLike<number>, b: ArrayLike<number>, measure: (xs: Float64Array) => number): (rng: Rng) => number {
  const sa = new Float64Array(a.length);
  const sb = new Float64Array(b.length);
  return (rng) => {
    for (let i = 0; i < sa.length; i++) sa[i] = a[rng.int(0, a.length - 1)];
    for (let i = 0; i < sb.length; i++) sb[i] = b[rng.int(0, b.length - 1)];
    return measure(sb) - measure(sa);
  };
}
