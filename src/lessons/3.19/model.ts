/**
 * Lekcja 3.19 — model: układ grafu, pary rozkładów do porównania, „największa różnica dystrybuant”
 * i stałe przykładów. Bez tekstów (poza krótkimi nazwami parametrów w formatach liczb — w scene.ts).
 */
import type { Env } from '../../engine/types';
import {
  DISTRIBUTION_NODES,
  DISTRIBUTION_RELATIONS,
  betaDist,
  binomialDist,
  binomialSf,
  chiSquaredDist,
  discreteUniformDist,
  erlangDist,
  exponentialDist,
  fisherFDist,
  gammaDist,
  geometricDist,
  hypergeometricDist,
  negativeBinomialDist,
  normalDist,
  normalQuantileUpper,
  normalSf,
  openUniform,
  poissonDist,
  poissonSf,
  studentTDist,
  tQuantile,
  tSf,
  uniformDist,
  weibullDist,
  bernoulliDist,
  type Distribution,
  type DistributionId,
  type DistributionRelation,
  type RelationKind,
} from '../../stats/dist';

export const STEP_ORDER = ['mapa', 'dokladne', 'poisson', 'dzwon', 'poisson-dzwon', 't', 'pula', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ─────────────────────────── pytanie lekcji: trzy skróty ───────────────────────────

/** (a) rzadki błąd: 1 na 1 000 sesji, 2 000 sesji dziennie. */
export const RARE_P = 0.001;
export const DAY_N = 2000;
export const RARE_MEAN = RARE_P * DAY_N; // 2
/** (b) awarie: 20 sprawdzonych sesji, szansa 15%, „co najmniej 6”. */
export const CHECK_N = 20;
export const CRASH_P = 0.15;
export const AT_LEAST = 6;
/** (c) granica 1,96 przy 10 sesjach. */
export const SMALL_N = 10;
export const Z95 = normalQuantileUpper(0.025);
/** Alarm błędów serwera: średnio 20 na godzinę, próg 35. */
export const ALARM_MEAN = 20;
export const ALARM_AT = 35;
/** Bez zwracania: próba 20 sesji, 20% wyróżnionych w puli. */
export const DRAWS = 20;
export const MARKED_SHARE = 0.2;
/** Pułapka 1: 1 000 sesji, błąd 1 na 1 000. */
export const TRAP_N = 1000;

/** Liczba sesji z rzadkim błędem: średnia = n × p stała (= 2). */
export const pPois = (n: number): number => RARE_MEAN / n;
export const npq = (n: number, p: number = CRASH_P): number => n * p * (1 - p);

// ─────────────────────────── graf ───────────────────────────

/** Kolumny grafu (kolejność węzłów od góry). Kolumny 0 i 2 stoją w wierszach całkowitych, 1 i 3 — w połówkowych. */
export const COLUMN_IDS: readonly (readonly DistributionId[])[] = [
  ['multinomial', 'bernoulli', 'binomial', 'hypergeometric', 'poisson', 'geometric', 'negativeBinomial', 'discreteUniform'],
  ['pareto', 'exponential', 'erlang', 'gamma', 'weibull', 'logNormal'],
  ['fisherF', 'studentT', 'normal', 'chiSquared', 'mixture', 'multivariateNormal'],
  ['uniform', 'beta'],
];

export interface NodePlace { col: number; row: number }
export const PLACE: Readonly<Record<string, NodePlace>> = Object.fromEntries(
  COLUMN_IDS.flatMap((ids, col) => ids.map((id, i) => [id, { col, row: i + (col % 2 === 1 ? 0.5 : 0) + (col === 3 ? 1 : 0) }])),
);

export const relKey = (r: Pick<DistributionRelation, 'from' | 'to'>): string => `${r.from}>${r.to}`;
export const relationOf = (key: string): DistributionRelation | undefined => DISTRIBUTION_RELATIONS.find((r) => relKey(r) === key);
export const nodeOf = (id: string) => DISTRIBUTION_NODES.find((n) => n.id === id)!;

/** Ile strzałek wchodzi do każdego węzła (liczone z tablicy relacji). */
export function incomingCounts(): Map<DistributionId, number> {
  const m = new Map<DistributionId, number>();
  for (const n of DISTRIBUTION_NODES) m.set(n.id, 0);
  for (const r of DISTRIBUTION_RELATIONS) m.set(r.to, (m.get(r.to) ?? 0) + 1);
  return m;
}
/** Węzły z największą liczbą wchodzących strzałek (wszystkie przy remisie), potem drugie miejsce. */
export function hubs(): { top: DistributionId[]; topCount: number; second: DistributionId[]; secondCount: number } {
  const m = incomingCounts();
  const counts = [...new Set(m.values())].sort((a, b) => b - a);
  const pick = (c: number): DistributionId[] => [...m].filter(([, v]) => v === c).map(([k]) => k);
  return { top: pick(counts[0]), topCount: counts[0], second: pick(counts[1]), secondCount: counts[1] };
}
export const kindCount = (kind: RelationKind): number => DISTRIBUTION_RELATIONS.filter((r) => r.kind === kind).length;
export const EXACT_KINDS: readonly RelationKind[] = ['special-case', 'sum', 'transformation'];

// ─────────────────────────── pary do porównania ───────────────────────────

export interface Pair { from: Distribution; to: Distribution; offset: number; scale: number }
export interface PairDef {
  key: string;
  /** Wartości suwaka w piaskownicy: od lewej daleko od przejścia, ostatnia — na przejściu albo najbliżej. */
  values: readonly number[];
  build(v: number): Pair;
  /** Poprawka na ciągłość ma sens (liczby całkowite przybliżane gładką krzywą). */
  corr?: boolean;
}
const P = (from: Distribution, to: Distribution, offset = 0, scale = 1): Pair => ({ from, to, offset, scale });
const betaMid = (s: number): Pair => {
  const a = 0.4 * s, b = 0.6 * s;
  return P(betaDist(a, b), normalDist(a / s, Math.sqrt((a * b) / (s * s * (s + 1)))));
};

/** Wszystkie strzałki z `slider` albo `compare` w DISTRIBUTION_RELATIONS — klucz = „skąd>dokąd”. */
export const PAIRS: readonly PairDef[] = [
  { key: 'binomial>bernoulli', values: [10, 5, 3, 2, 1], build: (n) => P(binomialDist(Math.round(n), 0.3), bernoulliDist(0.3)) },
  { key: 'negativeBinomial>geometric', values: [5, 3, 2, 1.5, 1], build: (r) => P(negativeBinomialDist(r, 0.2), geometricDist(0.2), 1) },
  { key: 'binomial>poisson', values: [5, 10, 20, 50, 100, 200, 500, 1000, 2000], build: (n) => P(binomialDist(Math.round(n), pPois(Math.round(n))), poissonDist(RARE_MEAN)) },
  { key: 'binomial>normal', corr: true, values: [5, 10, 20, 41, 79, 100, 200, 500],
    build: (n) => { const m = Math.round(n); return P(binomialDist(m, CRASH_P), normalDist(m * CRASH_P, Math.sqrt(npq(m)))); } },
  { key: 'hypergeometric>binomial', values: [20, 30, 60, 100, 200, 600, 2000, 5000], build: (t) => poolPair(t) },
  { key: 'poisson>normal', corr: true, values: [1, 2.5, 5, 10, 20, 50, 100, 200], build: (m) => P(poissonDist(m), normalDist(m, Math.sqrt(m))) },
  { key: 'negativeBinomial>poisson', values: [0.5, 1, 2, 5, 10, 20, 50, 200, 2000], build: (r) => P(negativeBinomialDist(r, r / (r + RARE_MEAN)), poissonDist(RARE_MEAN)) },
  { key: 'discreteUniform>uniform', values: [2, 3, 5, 10, 20, 50, 100, 1000], build: (m) => { const k = Math.round(m); return P(discreteUniformDist(1, k), uniformDist(0, 1), 0, 1 / k); } },
  { key: 'beta>uniform', values: [5, 3, 2, 1.5, 1.2, 1], build: (a) => P(betaDist(a, a), uniformDist(0, 1)) },
  { key: 'gamma>exponential', values: [3, 2, 1.5, 1.2, 1], build: (k) => P(gammaDist(k, 2), exponentialDist(0.5)) },
  { key: 'gamma>erlang', values: [2, 2.25, 2.5, 2.75, 3], build: (k) => P(gammaDist(k, 0.5), erlangDist(3, 2)) },
  { key: 'gamma>chiSquared', values: [1, 1.25, 1.5, 1.75, 2], build: (s) => P(gammaDist(2.5, s), chiSquaredDist(5)) },
  { key: 'gamma>normal', values: [1, 3, 10, 30, 100, 400], build: (k) => P(gammaDist(k, 1), normalDist(k, Math.sqrt(k))) },
  { key: 'chiSquared>normal', values: [1, 2, 5, 10, 30, 100, 300, 1000, 2000], build: (d) => P(chiSquaredDist(d), normalDist(d, Math.sqrt(2 * d))) },
  { key: 'studentT>normal', values: [1, 2, 4, 9, 19, 29, 49, 99, 1000], build: (d) => P(studentTDist(d), normalDist(0, 1)) },
  { key: 'fisherF>chiSquared', values: [5, 10, 20, 50, 100, 1000, 100000], build: (d2) => P(fisherFDist(5, d2), chiSquaredDist(5), 0, 5) },
  { key: 'beta>normal', values: [10, 20, 50, 100, 200, 500, 1000], build: betaMid },
  { key: 'weibull>exponential', values: [3, 2, 1.5, 1.2, 1], build: (k) => P(weibullDist(k, 2), exponentialDist(0.5)) },
  { key: 'geometric>exponential', values: [0.5, 0.3, 0.2, 0.1, 0.05, 0.01, 0.001], build: (p) => P(geometricDist(p), exponentialDist(1), 0, p) },
];
export const pairDef = (key: string): PairDef => PAIRS.find((p) => p.key === key)!;

/** Pula sesji, 20% wyróżnionych, próba 20 bez zwracania → dwumianowy (20; 0,2). */
export function poolPair(total: number): Pair {
  const t = Math.round(total);
  return P(hypergeometricDist(t, Math.round(MARKED_SHARE * t), DRAWS), binomialDist(DRAWS, MARKED_SHARE));
}

// ─────────────────────────── największa różnica dystrybuant ───────────────────────────

export interface CdfGap {
  /** Największa pionowa odległość dystrybuant (dokładna). */
  diff: number;
  /** Miejsce (w jednostkach rozkładu „skąd”), gdzie pada. */
  x: number;
  fromCdf: number;
  toCdf: number;
}
const toCdfAt = (p: Pair, x: number): number => p.to.cdf(p.offset + p.scale * x);

/**
 * Dyskretny „skąd”: po liczbach całkowitych k od (najmniejsza − 1). Dokąd dyskretny — dystrybuanty w k.
 * Dokąd ciągły z poprawką: dystrybuanta „skąd” w k kontra krzywa w k + 0,5. Bez poprawki: pełne
 * maksimum po wszystkich x (schodek przed skokiem i po skoku kontra krzywa w k).
 * Ciągły „skąd”: siatka kwantyli obu rozkładów i końce nośnika.
 */
export function cdfGap(p: Pair, corr = false): CdfGap {
  let best: CdfGap = { diff: -1, x: 0, fromCdf: 0, toCdf: 0 };
  const take = (x: number, a: number, b: number): void => {
    const d = Math.abs(a - b);
    if (d > best.diff + 1e-15) best = { diff: d, x, fromCdf: a, toCdf: b };
  };
  if (p.from.kind === 'discrete') {
    const lo = p.from.support[0] - 1;
    const hi = Number.isFinite(p.from.support[1]) ? p.from.support[1] : p.from.quantile(1 - 1e-12);
    const contTo = p.to.kind === 'continuous';
    let prev = 0;
    for (let k = lo; k <= hi; k++) {
      const a = k < p.from.support[0] ? 0 : p.from.cdf(k);
      if (contTo && corr) take(k + 0.5, a, toCdfAt(p, k + 0.5));
      else if (contTo) {
        const g = toCdfAt(p, k);
        take(k, a, g);
        take(k, prev, g);
      } else take(k, a, toCdfAt(p, k));
      prev = a;
    }
  } else {
    const N = 400, xs: number[] = [];
    for (let i = 1; i < N; i++) {
      xs.push(p.from.quantile(i / N), (p.to.quantile(i / N) - p.offset) / p.scale);
    }
    for (const e of [p.from.support[0], p.from.support[1], (p.to.support[0] - p.offset) / p.scale]) if (Number.isFinite(e)) xs.push(e);
    for (const x of xs) take(x, p.from.cdf(x), toCdfAt(p, x));
  }
  return { ...best, diff: Math.max(0, best.diff) };
}

const gapCache = new Map<string, CdfGap>();
/** Różnica dla strzałki z listy przy wartości parametru v (pamięć podręczna — widoki wołają często). */
export function pairGap(key: string, v: number, corr = false): CdfGap {
  const def = pairDef(key);
  const c = `${key}|${v}|${def.corr && corr ? 1 : 0}`;
  let g = gapCache.get(c);
  if (!g) {
    g = cdfGap(def.build(v), !!def.corr && corr);
    gapCache.set(c, g);
  }
  return g;
}

/** Dystrybuanty w miejscu różnicy, zaokrąglone do 5 miejsc — z nich liczona POKAZANA różnica. */
export const CDF_DIGITS = 5;
const r5 = (x: number): number => Math.round(x * 1e5) / 1e5;
export const shownGap = (g: Pick<CdfGap, 'fromCdf' | 'toCdf'>): number => Math.abs(r5(g.fromCdf) - r5(g.toCdf));

// ─────────────────────────── maszyna: −ln(liczba z generatora) ───────────────────────────

export const STREAM_GEN = 1;
export const GEN_N = 400;
/** Liczby z generatora przekształcone: −ln(U) — powinny mieć rozkład wykładniczy o tempie 1. */
export function drawExpSample(env: Env, n: number = GEN_N): number[] {
  const rng = env.rng(STREAM_GEN);
  return Array.from({ length: n }, () => -Math.log(openUniform(rng)));
}
/** Największa różnica między schodkami próby a dystrybuantą wykładniczego (tempo 1). */
export function sampleGap(xs: readonly number[]): CdfGap {
  const ys = [...xs].sort((a, b) => a - b), n = ys.length, E = exponentialDist(1);
  let best: CdfGap = { diff: -1, x: 0, fromCdf: 0, toCdf: 0 };
  ys.forEach((y, i) => {
    const g = E.cdf(y);
    for (const a of [(i + 1) / n, i / n]) if (Math.abs(a - g) > best.diff) best = { diff: Math.abs(a - g), x: y, fromCdf: a, toCdf: g };
  });
  return best;
}

// ─────────────────────────── liczby z kroków ───────────────────────────

/** Skrót (b): 20 sesji, ≥ 6 awarii. */
export function caseB() {
  const mean = CHECK_N * CRASH_P, sd = Math.sqrt(npq(CHECK_N));
  const sd3 = Math.round(sd * 1000) / 1000; // pokazane 1,597 — z niego liczymy wyniki z
  const zCorr = (AT_LEAST - 0.5 - mean) / sd3, zPlain = (AT_LEAST - mean) / sd3, zWrong = (AT_LEAST + 0.5 - mean) / sd3;
  return {
    mean, variance: npq(CHECK_N), sd, sd3, zCorr, zPlain, zWrong,
    exact: binomialSf(AT_LEAST - 1, CHECK_N, CRASH_P),
    bellCorr: normalSf(AT_LEAST - 0.5, mean, sd),
    bellPlain: normalSf(AT_LEAST, mean, sd),
  };
}

/** Najmniejsze n (przy p = 0,15), od którego n × p × (1 − p) ≥ 10. */
export const NPQ_MIN = 10;
export const nRule = (): number => Math.ceil(NPQ_MIN / (CRASH_P * (1 - CRASH_P)));

/** Ogon alarmu: szansa ≥ próg dokładnie (Poisson) i z dzwonu z poprawką. */
export function alarmTail(mean: number = ALARM_MEAN, at: number = ALARM_AT) {
  const exact = poissonSf(at - 1, mean), bell = normalSf(at - 0.5, mean, Math.sqrt(mean));
  return { exact, bell, ratio: exact / bell };
}

/** t: granica 95% (dwustronna) i odsetek fałszywych alarmów przy granicy 1,96. */
export function tFacts(df: number) {
  return { limit: tQuantile(0.975, df), falseAlarm: 2 * tSf(Z95, df) };
}

/** Pułapka 1: dwumianowy n = 1 000 przy szansie p. */
export function trapFacts(p: number) {
  const B = binomialDist(TRAP_N, p), sd = Math.sqrt(TRAP_N * p * (1 - p));
  const toNormal = cdfGap(P(B, normalDist(TRAP_N * p, sd)), true);
  const toPoisson = cdfGap(P(B, poissonDist(TRAP_N * p)));
  return {
    npq: TRAP_N * p * (1 - p), toNormal, toPoisson,
    zeroExact: B.cdf(0), zeroPoisson: poissonDist(TRAP_N * p).cdf(0), zeroBell: normalDist(TRAP_N * p, sd).cdf(0.5),
  };
}

/** Manipulacja: najmniejsze n (z siatki), przy którym dzwon z poprawką różni się od dwumianowego (p = 0,15) o mniej niż próg. */
export const MANIP_LIMIT = 0.02;
export const MANIP_RANGE = { min: 5, max: 100 } as const;
export function smallestN(limit: number = MANIP_LIMIT): number {
  for (let n = MANIP_RANGE.min; n <= MANIP_RANGE.max; n++) if (pairGap('binomial>normal', n, true).diff < limit) return n;
  return MANIP_RANGE.max;
}

/** Odczyt parametru z env (suwak) — liczba skończona albo wartość domyślna. */
export const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
