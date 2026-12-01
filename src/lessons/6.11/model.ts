/**
 * Lekcja 6.11 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Dane kroków:
 *   • doczyty zasobów przy wejściu do Tunelu: 50 pomiarów z gamma(3; 0,8 s), przeskalowane liniowo tak,
 *     żeby średnia była dokładnie 2,40 s, a odchylenie (dzielone przez liczbę pomiarów) dokładnie 1,40 s —
 *     dzięki temu liczby kroków są stałe, a histogram i tabela zgadzają się z tekstem przy każdym ziarnie;
 *   • udziały ukończonych zadań 400 użytkowników: beta(3, 2), przeskalowane do średniej 0,60 i odchylenia 0,20;
 *   • zerwany doczyt 25 s dokładany w kroku 5 i w pułapce 1.
 * Przeskalowanie może wypchnąć pomiar poza dziedzinę (ujemny doczyt, udział ponad 1) — wtedy losujemy od nowa
 * z kolejnego potomka strumienia (zwykle wystarcza pierwsze losowanie).
 *
 * Dopasowanie największą wiarygodnością (gamma i beta) liczymy tutaj: w src/stats nie ma jeszcze `mleGamma`
 * ani `mleBeta` (życzenie w raporcie). Obie funkcje rozwiązują równania wiarygodności metodą Newtona
 * z funkcją digamma i trigamma (pochodne ln Γ), które też są tu — src/stats/special.ts ich nie ma.
 */
import { mean, variance } from '../../stats/describe';
import { betaDist, gammaDist, logNormalDist, type ContinuousDistribution } from '../../stats/dist';
import { momentsBeta, momentsGamma, mleLogNormal } from '../../stats/estimate';
import type { Rng } from '../../stats/rng';

// ───────────────────────────── dane kroków ─────────────────────────────

/** Doczyty: liczba pomiarów, prawdziwy rozkład, podsumowanie z danych. */
export const N_LOAD = 50;
export const TRUE_SHAPE = 3;
export const TRUE_SCALE = 0.8;
export const LOAD_MEAN = 2.4;
export const LOAD_SD = 1.4;
/** Wariancja = odchylenie² (1,96). */
export const LOAD_VAR = LOAD_SD * LOAD_SD;
/** Zerwany doczyt (s). */
export const OUTLIER = 25;
/** Próg w pytaniu o długie doczyty (s). */
export const THRESHOLD = 5;
/** Oś doczytów (s) i szerokość koszyka histogramu. */
export const LOAD_AXIS: [number, number] = [0, 10];
export const LOAD_BIN = 0.25;

/** Udziały: liczba użytkowników, prawdziwa beta, podsumowanie. */
export const N_USERS = 400;
export const TRUE_A = 3;
export const TRUE_B = 2;
export const SHARE_MEAN = 0.6;
export const SHARE_SD = 0.2;
export const SHARE_VAR = SHARE_SD * SHARE_SD;
export const SHARE_AXIS: [number, number] = [0, 1];
export const SHARE_BIN = 0.05;

export const STREAM_LOAD = 1;
export const STREAM_SHARE = 2;
export const STREAM_SANDBOX = 3;

/** Ziarno domyślne (wybrane skryptem; kryteria w teście „przebieg domyślny”). */
export const DEFAULT_SEED_6_11 = 41;

/**
 * Porównanie przepisów (numpy, 20 000 prób po 50 doczytów z gamma(3; 0,8), offline): kształt z każdej próby.
 * obciążenie = średnia oszacowań − 3; rozrzut = odchylenie oszacowań; błąd łączny z nich (lekcja 6.4).
 * Metoda momentów: średnio 3,25, rozrzut 0,75 → błąd łączny 0,79; wiarygodność: 3,19, rozrzut 0,64 → 0,67.
 */
export const SIM = {
  trials: 20_000,
  mom: { bias: 0.25, spread: 0.75 },
  mle: { bias: 0.19, spread: 0.64 },
} as const;

/** Kolejność kroków. */
export const STEP_ORDER = ['przepis', 'gamma', 'beta', 'porownanie', 'odstajacy'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── drobne rachunki ─────────────────────────────

/** Liczba „z ekranu”: zaokrąglona do d miejsc. */
export const roundTo = (x: number, d: number): number => Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;

/** Średnia i wariancja dzielona przez liczbę pomiarów (moment). */
export function momentsOf(xs: ArrayLike<number>): { mean: number; variance: number; sd: number } {
  const m = mean(xs);
  const v = variance(xs, 0);
  return { mean: m, variance: v, sd: Math.sqrt(v) };
}

/** Wartości przesunięte i rozciągnięte tak, żeby średnia i odchylenie (przez n) były dokładnie podane. */
export function rescale(xs: ArrayLike<number>, m: number, sd: number): Float64Array {
  const s = momentsOf(xs);
  const k = sd / s.sd;
  return Float64Array.from(xs, (x) => m + (x - s.mean) * k);
}

/** Losowanie z rozkładu i przeskalowanie; ponowne, gdy wartość wypadnie poza (lo, hi). */
function drawExact(rng: Rng, dist: ContinuousDistribution, n: number, m: number, sd: number, lo: number, hi: number): Float64Array {
  let out: Float64Array = new Float64Array(0);
  for (let k = 0; k < 50; k++) {
    out = rescale(dist.sampleMany(rng.fork(), n), m, sd);
    if (out.every((x) => x > lo && x < hi)) return out;
  }
  return out;
}

const loadCache = new Map<number, Float64Array>();
/** 50 doczytów (s) o średniej dokładnie 2,40 i odchyleniu 1,40; w zakresie osi histogramu. */
export function loadData(env: { seed: number; rng(k?: number): Rng }): Float64Array {
  let hit = loadCache.get(env.seed);
  if (!hit) {
    hit = drawExact(env.rng(STREAM_LOAD), gammaDist(TRUE_SHAPE, TRUE_SCALE), N_LOAD, LOAD_MEAN, LOAD_SD, 0.05, LOAD_AXIS[1]);
    if (loadCache.size > 30) loadCache.delete(loadCache.keys().next().value as number);
    loadCache.set(env.seed, hit);
  }
  return hit;
}

const shareCache = new Map<number, Float64Array>();
/** 400 udziałów o średniej dokładnie 0,60 i odchyleniu 0,20; wszystkie w (0, 1). */
export function shareData(env: { seed: number; rng(k?: number): Rng }): Float64Array {
  let hit = shareCache.get(env.seed);
  if (!hit) {
    hit = drawExact(env.rng(STREAM_SHARE), betaDist(TRUE_A, TRUE_B), N_USERS, SHARE_MEAN, SHARE_SD, 0.001, 0.999);
    if (shareCache.size > 30) shareCache.delete(shareCache.keys().next().value as number);
    shareCache.set(env.seed, hit);
  }
  return hit;
}

/** Dane z dopisanym jednym pomiarem. */
export const withValue = (xs: ArrayLike<number>, v: number): Float64Array => {
  const out = new Float64Array(xs.length + 1);
  out.set(xs as ArrayLike<number>);
  out[xs.length] = v;
  return out;
};

// ───────────────────────────── metoda momentów ─────────────────────────────

/** Gamma z momentów: skala = wariancja / średnia, kształt = średnia² / wariancja. */
export const gammaFromMoments = (m: number, v: number): { shape: number; scale: number } => ({ shape: (m * m) / v, scale: v / m });

/** Beta z momentów: wspólny czynnik a + b = średnia × (1 − średnia) / wariancja − 1. */
export function betaFromMoments(m: number, v: number): { sum: number; a: number; b: number; ok: boolean } {
  const raw = (m * (1 - m)) / v - 1;
  const sum = Math.abs(raw) < 1e-12 ? 0 : raw;
  return { sum, a: m * sum, b: (1 - m) * sum, ok: sum > 1e-9 && m > 0 && m < 1 };
}

/** Log-normalny z momentów: σ² = ln(1 + wariancja / średnia²), mediana = średnia / √(1 + wariancja / średnia²). */
export function logNormalFromMoments(m: number, v: number): { sigma: number; median: number; mu: number } {
  const r = 1 + v / (m * m);
  const median = m / Math.sqrt(r);
  return { sigma: Math.sqrt(Math.log(r)), median, mu: Math.log(median) };
}

/** Kontrola zgodności z biblioteką (te same wzory co momentsGamma / momentsBeta). */
export const libraryMoments = { gamma: momentsGamma, beta: momentsBeta };

// ───────────────────────────── największa wiarygodność ─────────────────────────────

/** Digamma ψ(x) = (ln Γ)'(x), x > 0: przesunięcie do x ≥ 6 i szereg asymptotyczny. */
export function digamma(x: number): number {
  let r = 0;
  while (x < 6) {
    r -= 1 / x;
    x += 1;
  }
  const f = 1 / (x * x);
  return r + Math.log(x) - 0.5 / x - f * (1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f / 132))));
}

/** Trigamma ψ'(x), x > 0. */
export function trigamma(x: number): number {
  let r = 0;
  while (x < 6) {
    r += 1 / (x * x);
    x += 1;
  }
  const f = 1 / (x * x);
  return r + 1 / x + f / 2 + (f / x) * (1 / 6 - f * (1 / 30 - f * (1 / 42 - f / 30)));
}

/**
 * Gamma największą wiarygodnością: kształt k spełnia ln k − ψ(k) = ln(średnia) − średnia(ln x), skala = średnia / k.
 * Start ze wzoru Minki, potem Newton (kilka kroków).
 */
export function mleGamma(xs: ArrayLike<number>): { shape: number; scale: number } {
  const m = mean(xs);
  let sl = 0;
  for (let i = 0; i < xs.length; i++) sl += Math.log(xs[i]);
  const s = Math.log(m) - sl / xs.length;
  let k = (3 - s + Math.sqrt((s - 3) ** 2 + 24 * s)) / (12 * s);
  for (let it = 0; it < 50; it++) {
    const f = Math.log(k) - digamma(k) - s;
    const d = 1 / k - trigamma(k);
    let next = k - f / d;
    if (!(next > 0)) next = k / 2;
    if (Math.abs(next - k) < 1e-12 * k) {
      k = next;
      break;
    }
    k = next;
  }
  return { shape: k, scale: m / k };
}

/**
 * Beta największą wiarygodnością: ψ(a) − ψ(a + b) = średnia(ln x), ψ(b) − ψ(a + b) = średnia(ln(1 − x)).
 * Newton w dwóch wymiarach, start z metody momentów (albo z (1, 1), gdy momenty nie dają parametrów).
 */
export function mleBeta(xs: ArrayLike<number>): { a: number; b: number } {
  let g1 = 0;
  let g2 = 0;
  for (let i = 0; i < xs.length; i++) {
    g1 += Math.log(xs[i]);
    g2 += Math.log1p(-xs[i]);
  }
  g1 /= xs.length;
  g2 /= xs.length;
  const mo = momentsOf(xs);
  const st = betaFromMoments(mo.mean, mo.variance);
  let a = st.ok ? st.a : 1;
  let b = st.ok ? st.b : 1;
  for (let it = 0; it < 100; it++) {
    const ps = digamma(a + b);
    const f1 = digamma(a) - ps - g1;
    const f2 = digamma(b) - ps - g2;
    const ts = trigamma(a + b);
    const j11 = trigamma(a) - ts;
    const j22 = trigamma(b) - ts;
    const j12 = -ts;
    const det = j11 * j22 - j12 * j12;
    let da = (j22 * f1 - j12 * f2) / det;
    let db = (j11 * f2 - j12 * f1) / det;
    while (a - da <= 0 || b - db <= 0) {
      da /= 2;
      db /= 2;
    }
    a -= da;
    b -= db;
    if (Math.abs(da) < 1e-12 * a && Math.abs(db) < 1e-12 * b) break;
  }
  return { a, b };
}

// ───────────────────────────── dopasowania dla scen ─────────────────────────────

export type Family = 'gamma' | 'beta' | 'lognormal';

export interface Fit {
  family: Family;
  /** Dwa parametry w kolejności nazw rodziny: gamma (kształt, skala), beta (a, b), log-normalny (σ, mediana). */
  p1: number;
  p2: number;
  ok: boolean;
}

export function distOf(f: Fit): ContinuousDistribution | null {
  if (!f.ok || !(f.p1 > 0) || !(f.p2 > 0)) return null;
  if (f.family === 'gamma') return gammaDist(f.p1, f.p2);
  if (f.family === 'beta') return betaDist(f.p1, f.p2);
  return logNormalDist(Math.log(f.p2), f.p1);
}

/** Dopasowanie metodą momentów. */
export function fitMoments(family: Family, xs: ArrayLike<number>): Fit {
  const { mean: m, variance: v } = momentsOf(xs);
  if (family === 'gamma') {
    const g = gammaFromMoments(m, v);
    return { family, p1: g.shape, p2: g.scale, ok: v > 0 && m > 0 };
  }
  if (family === 'beta') {
    const b = betaFromMoments(m, v);
    return { family, p1: b.a, p2: b.b, ok: b.ok };
  }
  const l = logNormalFromMoments(m, v);
  return { family, p1: l.sigma, p2: l.median, ok: v > 0 && m > 0 };
}

/** Dopasowanie największą wiarygodnością. */
export function fitMle(family: Family, xs: ArrayLike<number>): Fit {
  if (family === 'gamma') {
    const g = mleGamma(xs);
    return { family, p1: g.shape, p2: g.scale, ok: true };
  }
  if (family === 'beta') {
    const b = mleBeta(xs);
    return { family, p1: b.a, p2: b.b, ok: true };
  }
  const l = mleLogNormal(xs);
  return { family, p1: l.sigma, p2: l.median, ok: true };
}

// ───────────────────────────── liczby kroków (stałe) ─────────────────────────────

/** Gamma z momentów dla 50 doczytów: kształt 2,94, skala 0,817 s. */
export const FIT = gammaFromMoments(LOAD_MEAN, LOAD_VAR);
/** Z zerwanym doczytem: średnia, średni kwadrat, wariancja, gamma. */
export const OUT = (() => {
  const n = N_LOAD + 1;
  const sum = N_LOAD * LOAD_MEAN + OUTLIER;
  const m = sum / n;
  const sq = (N_LOAD * (LOAD_VAR + LOAD_MEAN * LOAD_MEAN) + OUTLIER * OUTLIER) / n;
  const v = sq - m * m;
  return { n, sum, mean: m, meanSq: sq, variance: v, ...gammaFromMoments(m, v) };
})();
/** Beta z momentów dla udziałów: wspólny czynnik 5, a = 3, b = 2. */
export const BETA = betaFromMoments(SHARE_MEAN, SHARE_VAR);

/** Szansa doczytu dłuższego niż próg i p95 dla dopasowań i prawdy. */
export const tailOf = (shape: number, scale: number): { over: number; p95: number } => {
  const d = gammaDist(shape, scale);
  return { over: d.sf(THRESHOLD), p95: d.quantile(0.95) };
};
export const TAIL_FIT = tailOf(FIT.shape, FIT.scale);
export const TAIL_TRUE = tailOf(TRUE_SHAPE, TRUE_SCALE);
export const TAIL_OUT = tailOf(OUT.shape, OUT.scale);

/** Błąd łączny z pokazanych obciążenia i rozrzutu (dwa miejsca). */
export const rmseOf = (r: { bias: number; spread: number }): number => Math.sqrt(r.bias * r.bias + r.spread * r.spread);

// ───────────────────────────── pułapka 2: użytkownicy „wszystko albo nic” ─────────────────────────────

/** Ustawienia suwaka (udział użytkowników wszystko-albo-nic, w %). */
export const ALL_OR_NONE: readonly number[] = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

/**
 * Udziały po zamianie części użytkowników na „wszystko albo nic”: pierwszych q% użytkowników dostaje 0 albo 1
 * (60% z nich — 1), reszta zostaje jak w kroku 3. Średnia zostaje bliska 0,60, a wariancja rośnie mniej więcej
 * jak (1 − q) × 0,04 + q × 0,60 × 0,40; przy 100% to dokładnie 0,60 × 0,40 = 0,24.
 */
export function mixedShares(base: ArrayLike<number>, pct: number): Float64Array {
  const n = base.length;
  const k = Math.round((n * pct) / 100);
  const ones = Math.round(k * SHARE_MEAN);
  const out = Float64Array.from(base);
  for (let i = 0; i < k; i++) out[i] = i < ones ? 1 : 0;
  return out;
}

// ───────────────────────────── liczby pokazywane (kroki, pułapka 1) ─────────────────────────────

/** Liczby kroku 5 tak, jak stoją na ekranie (średnia z trzema miejscami, wariancja z dwoma). */
export const OUT_SHOWN = (() => {
  const mean = roundTo(OUT.mean, 3);
  const sq = roundTo(OUT.meanSq, 3);
  const mean2 = roundTo(mean * mean, 3);
  const variance = roundTo(sq - mean2, 2);
  return { mean, sq, mean2, variance, shape: roundTo(mean2 / variance, 2), scale: roundTo(variance / mean, 2) };
})();

const mleCache = new WeakMap<Float64Array, { clean: { shape: number; scale: number }; out: { shape: number; scale: number } }>();
/** Gamma największą wiarygodnością dla doczytów: bez i z zerwanym doczytem. */
export function mleOf(load: Float64Array): { clean: { shape: number; scale: number }; out: { shape: number; scale: number } } {
  let hit = mleCache.get(load);
  if (!hit) {
    hit = { clean: mleGamma(load), out: mleGamma(withValue(load, OUTLIER)) };
    mleCache.set(load, hit);
  }
  return hit;
}
