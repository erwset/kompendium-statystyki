/**
 * Skale i podziałki: przeliczanie wartości danych na położenie w scenie oraz liczenie słupków histogramu.
 * Czyste funkcje — używane przez `view` lekcji do budowania SceneSpec.
 */
import type { AxisTick } from './types';

export type Scale = ((v: number) => number) & { invert(u: number): number };

/**
 * Skala liniowa: wartość z `domain` → położenie w `range` (proporcjonalnie, bez przycinania poza zakresem).
 * Gdy dziedzina ma zerową szerokość, wszystko trafia w środek zakresu (zamiast dzielenia przez zero).
 */
export function linearScale(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  const mid = (r0 + r1) / 2;
  const scale = (v: number): number => (span === 0 ? mid : r0 + ((v - d0) / span) * (r1 - r0));
  return Object.assign(scale, {
    invert: (u: number): number => (r1 === r0 ? (d0 + d1) / 2 : d0 + ((u - r0) / (r1 - r0)) * span),
  });
}

/**
 * Skala logarytmiczna: równe odstępy dla równych PROPORCJI (10 → 100 → 1000).
 * Dziedzina musi być dodatnia. Wartości ≤ 0 nie mają logarytmu — trafiają na początek zakresu.
 */
export function logScale(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain;
  if (!(d0 > 0) || !(d1 > 0)) {
    throw new RangeError(`logScale: dziedzina musi być dodatnia, dostałem ${d0}…${d1}`);
  }
  const l0 = Math.log(d0);
  const l1 = Math.log(d1);
  const lin = linearScale([l0, l1], range);
  const scale = (v: number): number => (v > 0 ? lin(Math.log(v)) : range[0]);
  return Object.assign(scale, { invert: (u: number): number => Math.exp(lin.invert(u)) });
}

/** Sprzątanie po arytmetyce zmiennoprzecinkowej: 0,1 × 3 → 0,3 (a nie 0,30000000000000004). */
function tidy(v: number, step: number): number {
  const decimals = Math.max(0, Math.min(15, -Math.floor(Math.log10(Math.abs(step))) + 2));
  const out = Number(v.toFixed(decimals));
  return out === 0 ? 0 : out;
}

/** „Okrągły" krok podziałki: 1, 2 albo 5 razy potęga dziesiątki, najbliższy żądanej gęstości. */
function niceStep(span: number, approxCount: number): number {
  const raw = span / Math.max(1, approxCount);
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice = fraction < 1.5 ? 1 : fraction < 3.5 ? 2 : fraction < 7.5 ? 5 : 10;
  return nice * power;
}

/**
 * Okrągłe wartości podziałki mieszczące się w [min, max] — mniej więcej `approxCount` sztuk.
 * Np. niceTicks(0, 1, 5) → [0, 0.2, 0.4, 0.6, 0.8, 1].
 */
export function niceTicks(min: number, max: number, approxCount: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min > max) [min, max] = [max, min];
  if (min === max) return [min];
  const count = Number.isFinite(approxCount) ? Math.max(1, Math.round(approxCount)) : 5;
  const step = niceStep(max - min, count);
  const eps = step * 1e-9;
  const first = Math.ceil((min - eps) / step);
  const last = Math.floor((max + eps) / step);
  const ticks: number[] = [];
  for (let k = first; k <= last; k++) ticks.push(tidy(k * step, step));
  return ticks;
}

/** Wartości podziałki logarytmicznej: potęgi dziesiątki, a gdy jest ich za mało — także 2× i 5×. */
function logTickValues(min: number, max: number, approxCount: number): number[] {
  const eps = 1e-9;
  const firstExp = Math.ceil(Math.log10(min) - eps);
  const lastExp = Math.floor(Math.log10(max) + eps);
  const decades = lastExp - firstExp + 1;
  const values: number[] = [];
  if (decades >= 2 && decades >= approxCount / 2) {
    // Dużo dekad: same potęgi dziesiątki, w razie potrzeby co którąś.
    const every = Math.max(1, Math.ceil(decades / Math.max(1, approxCount)));
    for (let e = firstExp; e <= lastExp; e += every) values.push(10 ** e);
    return values;
  }
  // Mało dekad: dokładamy wartości pośrednie 2 i 5.
  for (let e = Math.floor(Math.log10(min) - eps); e <= lastExp + 1; e++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e;
      if (v >= min * (1 - eps) && v <= max * (1 + eps)) values.push(tidy(v, 10 ** e));
    }
  }
  return values;
}

/**
 * Kreski osi dla SceneSpec: położenie `t` jako ułamek 0…1 wzdłuż osi + podpis z `format`.
 * Dziedzina może być odwrócona (np. [10, 0]) — wtedy t = 0 odpowiada pierwszej podanej wartości.
 */
export function axisTicks(
  domain: [number, number],
  approxCount: number,
  format: (v: number) => string,
  scale: 'linear' | 'log' = 'linear',
): AxisTick[] {
  const [d0, d1] = domain;
  if (!Number.isFinite(d0) || !Number.isFinite(d1) || d0 === d1) return [];
  const lo = Math.min(d0, d1);
  const hi = Math.max(d0, d1);
  const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

  if (scale === 'log') {
    if (!(lo > 0)) return [];
    const position = logScale([d0, d1], [0, 1]);
    return logTickValues(lo, hi, approxCount).map((v) => ({ t: clamp01(position(v)), label: format(v) }));
  }
  const position = linearScale([d0, d1], [0, 1]);
  return niceTicks(lo, hi, approxCount).map((v) => ({ t: clamp01(position(v)), label: format(v) }));
}

/**
 * Kreski pośrednie osi logarytmicznej BEZ podpisu: `m × 10^k` dla m z `multipliers` (domyślnie 2, 3, 5),
 * leżące ściśle wewnątrz dziedziny. Wartości z `skip` (np. już podpisane kreski) są pomijane.
 * Dziedzina dodatnia, może być odwrócona. Np. logMinorTicks([1, 100]) → kreski 2, 3, 5, 20, 30, 50.
 */
export function logMinorTicks(
  domain: [number, number],
  opts: { multipliers?: number[]; skip?: number[] } = {},
): AxisTick[] {
  const [d0, d1] = domain;
  const lo = Math.min(d0, d1);
  const hi = Math.max(d0, d1);
  if (!(lo > 0) || !Number.isFinite(hi) || lo === hi) return [];
  const eps = 1e-9;
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= Math.abs(b) * eps;
  const position = logScale([d0, d1], [0, 1]);
  const skip = opts.skip ?? [];
  const out: AxisTick[] = [];
  for (let e = Math.floor(Math.log10(lo)) - 1; e <= Math.ceil(Math.log10(hi)); e++) {
    for (const m of opts.multipliers ?? [2, 3, 5]) {
      const v = tidy(m * 10 ** e, 10 ** e);
      if (v <= lo * (1 + eps) || v >= hi * (1 - eps)) continue;
      if (skip.some((s) => near(v, s))) continue;
      out.push({ t: position(v) });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Oś logarytmiczna w całości: kreski podpisane jak `axisTicks(…, 'log')` plus kreski pośrednie bez podpisu
 * (`logMinorTicks`), bez dublowania kresek podpisanych. Np. logAxisTicks([1, 1000], 4, fmtInt).
 * Potęgi dziesiątki pominięte w podpisach (dużo dekad) też mają kreskę bez podpisu, łącznie z końcami osi.
 */
export function logAxisTicks(
  domain: [number, number],
  approxCount: number,
  format: (v: number) => string,
  multipliers: number[] = [2, 3, 5],
): AxisTick[] {
  const lo = Math.min(domain[0], domain[1]);
  const hi = Math.max(domain[0], domain[1]);
  const major = axisTicks(domain, approxCount, format, 'log');
  if (major.length === 0) return [];
  const majorValues = logTickValues(lo, hi, approxCount);
  // Gdy podpisana jest tylko co druga (co trzecia) potęga dziesiątki, pozostałe potęgi też dostają kreskę.
  const minor = logMinorTicks(domain, { multipliers: [1, ...multipliers.filter((m) => m !== 1)], skip: majorValues });
  // logMinorTicks bierze tylko wartości ściśle wewnątrz dziedziny — końce osi będące potęgą dziesiątki dokładamy osobno.
  const position = logScale(domain, [0, 1]);
  for (const edge of [lo, hi]) {
    const e = Math.log10(edge);
    if (Math.abs(e - Math.round(e)) < 1e-9 && !majorValues.some((v) => Math.abs(v - edge) <= edge * 1e-9)) {
      minor.push({ t: Math.min(1, Math.max(0, position(edge))) });
    }
  }
  return [...major, ...minor.sort((a, b) => a.t - b.t)];
}

/**
 * Histogram: ile wartości wpada do każdego z `bins` równych przedziałów między `min` a `max`.
 * Przedziały są domknięte z lewej; wartość równa `max` trafia do ostatniego. Wartości spoza zakresu
 * i nie-liczby są pomijane. `count` — bierz tylko pierwsze tyle wartości (histogram narastający).
 */
export function binCounts(
  values: ArrayLike<number>,
  opts: { min: number; max: number; bins: number; count?: number },
): number[] {
  const bins = Math.max(0, Math.floor(opts.bins));
  const counts = new Array<number>(bins).fill(0);
  const { min, max } = opts;
  if (bins === 0 || !(max > min)) return counts;
  const requested = opts.count === undefined || !Number.isFinite(opts.count) ? values.length : Math.floor(opts.count);
  const n = Math.min(values.length, Math.max(0, requested));
  const span = max - min;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (!(v >= min && v <= max)) continue; // odrzuca też NaN
    // Mnożenie przed zaokrągleniem w dół: (0,3 − 0) / 1 × 10 = 3 dokładnie, a 0,3 / 0,1 = 2,9999999999999996.
    const k = Math.min(bins - 1, Math.floor(((v - min) / span) * bins));
    counts[k] += 1;
  }
  return counts;
}
