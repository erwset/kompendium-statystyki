/**
 * Lekcja 8.B7 „Test mediany Mooda” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane karty: stałe 12 + 12 czasów ładowania z Tarasu (jak w 8.B5) — od ziarna nie zależą. Od ziarna zależą tylko symulacje.
 * Test Mooda liczymy tu DOKŁADNIE (rozkład hipergeometryczny, p dwustronne regułą „tabele nie bardziej prawdopodobne
 * niż zaobserwowana”, tolerancja 1e-7), bo moodMedianTest z htest podaje chi-kwadrat z poprawką Yatesa (p = 0,221, nie 0,220).
 */
import { medianSorted } from '../../stats/describe';
import { hypergeometricDist, normalSf } from '../../stats/dist';
import { makeResult, mannWhitneyExactCounts, step, type TestResult } from '../../stats/htest';
import { choose } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { BASE_FRAME_MS, DEFAULT_TELEMETRY } from '../../world';

export const BEFORE = [2.8, 3.0, 3.3, 3.5, 3.7, 3.9, 4.2, 4.5, 4.9, 5.4, 6.6, 8.8];
export const AFTER = [2.3, 2.4, 2.6, 2.7, 2.9, 3.1, 3.2, 3.4, 3.6, 3.8, 4.6, 11.5];
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 10_000;
export const BOOT_RESAMPLES = 10_000;
export const DEFAULT_SEED_B7 = 1;
export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 4;
export const STREAM_SPREAD = 5;
export const STREAM_POWER = 6;

export interface Data {
  before: number[];
  after: number[];
}
export const lessonData = (): Data => ({ before: [...BEFORE], after: [...AFTER] });

/** Reguła dla sesji równych dokładnie wspólnej medianie (remisów). */
export type Ties = 'below' | 'above' | 'ignore';
export const TIES_LABEL: Record<Ties, string> = { below: 'nie powyżej', above: 'powyżej', ignore: 'pomiń' };

// ───────────────────────────── tabela i rozkład hipergeometryczny ─────────────────────────────

export interface MoodTable {
  grand: number;
  /** Ile sesji leży dokładnie na wspólnej medianie (obu grup razem). */
  tied: number;
  n1: number;
  n2: number;
  up1: number;
  up2: number;
  down1: number;
  down2: number;
  /** Wszystkie sesje powyżej (kolumna „powyżej”) i wszystkie sesje w tabeli. */
  K: number;
  N: number;
}

const sortedCopy = (xs: ArrayLike<number>): number[] => Array.from(xs).sort((a, b) => a - b);

/** Wspólna mediana i tabela „powyżej / nie powyżej”; remisy według reguły `ties`. */
export function moodTable(a: ArrayLike<number>, b: ArrayLike<number>, ties: Ties = 'below'): MoodTable {
  const grand = medianSorted(sortedCopy([...Array.from(a), ...Array.from(b)]));
  let xs = Array.from(a);
  let ys = Array.from(b);
  const tied = xs.filter((v) => v === grand).length + ys.filter((v) => v === grand).length;
  if (ties === 'ignore') {
    xs = xs.filter((v) => v !== grand);
    ys = ys.filter((v) => v !== grand);
  }
  const up = (v: number): boolean => v > grand || (ties === 'above' && v === grand);
  const up1 = xs.filter(up).length;
  const up2 = ys.filter(up).length;
  return { grand, tied, n1: xs.length, n2: ys.length, up1, up2, down1: xs.length - up1, down2: ys.length - up2, K: up1 + up2, N: xs.length + ys.length };
}

/** Szanse 0…n1 sesji „przed” powyżej mediany, gdy z N sesji K „powyżej” rozdzielamy losowo (n1 do grupy przed). */
export function hyperPmf(N: number, K: number, n1: number): number[] {
  const d = hypergeometricDist(N, K, n1);
  return Array.from({ length: n1 + 1 }, (_, k) => d.pmf(k));
}

/** Środek rozkładu: oczekiwana liczba sesji „przed” powyżej mediany bez efektu. */
export const hyperCenter = (N: number, K: number, n1: number): number => (N === 0 ? 0 : (K * n1) / N);

/** Dwustronne p dokładne: suma szans tabel nie bardziej prawdopodobnych niż zaobserwowana (jak fisher_exact). */
export function moodPValue(N: number, K: number, n1: number, up1: number): number {
  if (N === 0 || n1 === 0 || n1 === N) return 1;
  const pm = hyperPmf(N, K, n1);
  const observed = pm[up1];
  let p = 0;
  for (const q of pm) if (q <= observed * (1 + 1e-7)) p += q;
  return Math.min(1, p);
}

export const moodP = (t: MoodTable): number => moodPValue(t.N, t.K, t.n1, t.up1);

/** Test karty: statystyka = liczba sesji „przed” powyżej wspólnej mediany; p dokładne; remisy według `ties`. */
export function moodResult(a: ArrayLike<number>, b: ArrayLike<number>, ties: Ties = 'below'): TestResult {
  const t = moodTable(a, b, ties);
  const table = [[t.up1, t.down1], [t.up2, t.down2]];
  return makeResult({
    test: 'mood-median-exact',
    name: 'mediany Mooda (dokładny)',
    statistic: t.up1,
    statisticName: 'przed powyżej mediany',
    pValue: moodP(t),
    alternative: 'two-sided',
    method: 'exact',
    steps: [step('grandMedian', 'wspólna mediana', t.grand), step('above', 'powyżej mediany (przed, po)', [t.up1, t.up2]), step('below', 'nie powyżej (przed, po)', [t.down1, t.down2])],
    details: { table, grandMedian: t.grand, tied: t.tied },
  });
}

export const medianDiff = (d: Data): number => medianSorted(sortedCopy(d.after)) - medianSorted(sortedCopy(d.before));

/** Mediana tablicy roboczej (sortuje w miejscu — tylko dla tablic podręcznych losowań). */
export function medianInPlace(xs: Float64Array): number {
  xs.sort();
  return medianSorted(xs);
}

/** Szanse „co najmniej tak daleko od środka po tej samej stronie”: terminy do sumowania w tekście (3 pierwsze osobno, reszta razem). */
export function tailTerms(N: number, K: number, n1: number, up1: number): Array<{ label: string; p: number }> {
  const pm = hyperPmf(N, K, n1);
  const center = hyperCenter(N, K, n1);
  const ks: number[] = [];
  if (up1 >= center) for (let k = up1; k < pm.length; k++) ks.push(k);
  else for (let k = up1; k >= 0; k--) ks.push(k);
  const head = ks.slice(0, 3).map((k) => ({ label: String(k), p: pm[k] }));
  const rest = ks.slice(3);
  if (rest.length === 1) head.push({ label: String(rest[0]), p: pm[rest[0]] });
  else if (rest.length > 1) head.push({ label: `${rest[0]} lub ${rest[1]}`, p: rest.reduce((s, k) => s + pm[k], 0) });
  return head;
}

/** Liczba wyborów z rozkładu hipergeometrycznego (do pokazania rachunku jednego słupka). */
export const ways = (n: number, k: number): number => choose(n, k);

// ───────────────────────────── szybkie testy do tysięcy światów ─────────────────────────────

const P_MEMO = new Map<number, number>();
function cachedP(N: number, K: number, n1: number, up1: number): number {
  const key = ((N * 1000 + K) * 1000 + n1) * 1000 + up1;
  let p = P_MEMO.get(key);
  if (p === undefined) {
    p = moodPValue(N, K, n1, up1);
    P_MEMO.set(key, p);
  }
  return p;
}

/** Mood (ties „nie powyżej”) bez obiektów pośrednich — to samo p co moodResult. */
export function moodFastP(x: ArrayLike<number>, y: ArrayLike<number>): number {
  const all = new Float64Array(x.length + y.length);
  all.set(Array.from(x));
  all.set(Array.from(y), x.length);
  all.sort();
  const g = medianSorted(all);
  let a = 0;
  let b = 0;
  for (let i = 0; i < x.length; i++) if (x[i] > g) a++;
  for (let i = 0; i < y.length; i++) if (y[i] > g) b++;
  return cachedP(x.length + y.length, a + b, x.length, a);
}

const MW_COUNTS = new Map<string, { counts: Float64Array; total: number }>();
function exactCounts(m: number, n: number): { counts: Float64Array; total: number } {
  const key = `${m}x${n}`;
  let c = MW_COUNTS.get(key);
  if (!c) {
    const counts = mannWhitneyExactCounts(m, n);
    let total = 0;
    for (const v of counts) total += v;
    c = { counts, total };
    MW_COUNTS.set(key, c);
  }
  return c;
}

/** Mann–Whitney dwustronnie jak w htest: dokładnie (bez remisów, obie grupy ≤ 20) albo dzwon z poprawkami na remisy i ciągłość. */
export function mwFastP(x: ArrayLike<number>, y: ArrayLike<number>): number {
  const m = x.length;
  const n = y.length;
  const N = m + n;
  const vals = new Float64Array(N);
  vals.set(Array.from(x));
  vals.set(Array.from(y), m);
  const order = Array.from({ length: N }, (_, i) => i).sort((i, j) => vals[i] - vals[j]);
  let rankSumX = 0;
  let tieSum = 0;
  let s = 0;
  while (s < N) {
    let e = s + 1;
    while (e < N && vals[order[e]] === vals[order[s]]) e++;
    const r = (s + 1 + e) / 2;
    for (let k = s; k < e; k++) if (order[k] < m) rankSumX += r;
    const t = e - s;
    if (t > 1) tieSum += t * t * t - t;
    s = e;
  }
  const u = rankSumX - (m * (m + 1)) / 2;
  if (tieSum === 0 && m <= 20 && n <= 20) {
    const { counts, total } = exactCounts(m, n);
    let lower = 0;
    let upper = 0;
    for (let k = 0; k < counts.length; k++) {
      if (k <= u) lower += counts[k];
      if (k >= u) upper += counts[k];
    }
    return Math.min(1, 2 * Math.min(lower, upper) / total);
  }
  const sd = Math.sqrt(((m * n) / 12) * (N + 1 - tieSum / (N * (N - 1))));
  if (!(sd > 0)) return 1;
  const z = (Math.abs(u - (m * n) / 2) - 0.5) / sd;
  return Math.min(1, 2 * normalSf(Math.max(0, z)));
}

// ───────────────────────────── światy: różne rozrzuty (krok 8, świat 8.B6) i moc (pułapka 1) ─────────────────────────────

export const SPREAD_N = [60, 20] as const;
export const SPREAD_SD = 1;
export const SPREAD_RATIO = 3;
export const SPREAD_WORLDS = 3000;
export const SPREAD_CENTER = BASE_FRAME_MS;

/** Czasy klatki (ms) o równych medianach: 60 sesji z odchyleniem SPREAD_SD i 20 sesji z odchyleniem SPREAD_SD × ratio. */
export function spreadWorld(rng: Rng, ratio: number): { x: Float64Array; y: Float64Array } {
  const x = Float64Array.from({ length: SPREAD_N[0] }, () => SPREAD_CENTER + rng.normal(0, SPREAD_SD));
  const y = Float64Array.from({ length: SPREAD_N[1] }, () => SPREAD_CENTER + rng.normal(0, SPREAD_SD * ratio));
  return { x, y };
}

export interface Alarms {
  mood: number;
  mw: number;
}

const spreadMemo = new Map<number, Alarms>();
/** Odsetki alarmów (p < 5%) Mooda i Manna–Whitneya w SPREAD_WORLDS światach, w których nic się nie zmieniło. Pamięć na ziarno. */
export function spreadAlarms(seed: number, rng: () => Rng): Alarms {
  let a = spreadMemo.get(seed);
  if (!a) {
    const r = rng();
    let mood = 0;
    let mw = 0;
    for (let i = 0; i < SPREAD_WORLDS; i++) {
      const w = spreadWorld(r, SPREAD_RATIO);
      if (moodFastP(w.x, w.y) < ALPHA) mood++;
      if (mwFastP(w.x, w.y) < ALPHA) mw++;
    }
    a = { mood: mood / SPREAD_WORLDS, mw: mw / SPREAD_WORLDS };
    spreadMemo.set(seed, a);
  }
  return a;
}

/** Świat mocy: Taras, ładowania log-normalne; po zmianie mediana × POWER_DROP. */
export const POWER_MEDIAN = 4;
export const POWER_DROP = 0.8;
export const LOAD_SIGMA = DEFAULT_TELEMETRY.loadSigma;
export const POWER_WORLDS = 1000;
export const POWER_N = [12, 20, 40, 100] as const;

export function powerWorld(rng: Rng, n: number, drop = POWER_DROP): { x: Float64Array; y: Float64Array } {
  const x = Float64Array.from({ length: n }, () => POWER_MEDIAN * Math.exp(LOAD_SIGMA * rng.normal()));
  const y = Float64Array.from({ length: n }, () => POWER_MEDIAN * drop * Math.exp(LOAD_SIGMA * rng.normal()));
  return { x, y };
}

const powerMemo = new Map<string, Alarms>();
/** Odsetki alarmów obu testów przy prawdziwym spadku mediany o 20% (n + n sesji). Pamięć na ziarno i liczebność. */
export function powerAlarms(seed: number, n: number, rng: () => Rng, worlds = POWER_WORLDS): Alarms {
  const key = `${seed}/${n}/${worlds}`;
  let a = powerMemo.get(key);
  if (!a) {
    const r = rng();
    let mood = 0;
    let mw = 0;
    for (let i = 0; i < worlds; i++) {
      const w = powerWorld(r, n);
      if (moodFastP(w.x, w.y) < ALPHA) mood++;
      if (mwFastP(w.x, w.y) < ALPHA) mw++;
    }
    a = { mood: mood / worlds, mw: mw / worlds };
    powerMemo.set(key, a);
  }
  return a;
}

// ───────────────────────────── zadanie 3 i pułapka 2: czasy klatki Holu z remisami ─────────────────────────────

export const HOL_BEFORE = [10.6, 11.4, 12.0, 12.1, 12.4, 12.5, 12.7, 12.8, 12.9, 13.0];
export const HOL_AFTER = [11.5, 12.2, 12.4, 13.5, 13.7, 13.8, 14.0, 14.1, 14.2, 14.3];
export const HOL_ROUNDS = [0.1, 0.5, 1, 2];

/** Zaokrąglenie „połówka w górę” liczone na całkowitych dziesiątych części (12,5 przy kroku 1 daje 13). */
export function roundHalfUp(v: number, stepSize: number): number {
  const t = Math.round(v * 10);
  const s = Math.max(1, Math.round(stepSize * 10));
  return (Math.floor((2 * t + s) / (2 * s)) * s) / 10;
}

export const holData = (stepSize: number): Data => ({ before: HOL_BEFORE.map((v) => roundHalfUp(v, stepSize)), after: HOL_AFTER.map((v) => roundHalfUp(v, stepSize)) });

/** Wynik testu Mooda na danych Holu przy zaokrągleniu i regule remisów. */
export function holResult(stepSize: number, ties: Ties): { table: MoodTable; p: number } {
  const d = holData(stepSize);
  const table = moodTable(d.before, d.after, ties);
  return { table, p: moodP(table) };
}

/** Przy danym zaokrągleniu decyzja (p < 5%) zależy od reguły remisów („nie powyżej” kontra „powyżej”). */
export function holDecisionDepends(stepSize: number): boolean {
  return holResult(stepSize, 'below').p < ALPHA !== holResult(stepSize, 'above').p < ALPHA;
}

/** Najmniejsze zaokrąglenie z siatki, przy którym decyzja zależy od reguły remisów (null, gdy żadne). */
export function holSmallestDependent(): number | null {
  const ok = HOL_ROUNDS.filter(holDecisionDepends);
  return ok.length === 0 ? null : Math.min(...ok);
}
