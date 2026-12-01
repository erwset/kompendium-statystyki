/**
 * 14.9 — ranking małych grup i ściąganie do średniej: stałe i czyste obliczenia (bez tekstów).
 * Liczby przeliczone w Pythonie (numpy/scipy): tabela A–F, wagi, przedziały, szanse szczytu, kotwice generatora.
 */
import type { Env } from '../../engine/types';
import { mean, variance } from '../../stats/describe';
import { sampleBeta, sampleBinomial } from '../../stats/dist';
import { Rng } from '../../stats/rng';
import { shrinkRates } from '../../stats/shrink';

/** Średnio w Stacji pada 30% podejść — środek lejka i średnia, do której ściągamy. */
export const MEAN = 0.3;
export const Z95 = 1.96;
/** Przekonanie wstępne beta(30, 70): 30 porażek wirtualnych + 70 sukcesów wirtualnych = siła 100. */
export const PRIOR_FAIL = 30, PRIOR_OK = 70, PRIOR_STRENGTH = PRIOR_FAIL + PRIOR_OK;
export const G = 40, N_MIN = 20, N_MAX = 20000, MORE = 10;
/** Odchylenie prawdziwych odsetków w beta(30, 70): pierwiastek z (0,21 / 101) ≈ 0,046. */
export const TRUE_SD = Math.sqrt((MEAN * (1 - MEAN)) / (PRIOR_STRENGTH + 1));
export const STREAM_WORLD = 1, STREAM_MORE = 2, STREAM_SAND = 3, STREAM_SAND_MORE = 4, STREAM_TRAP = 5;
export const DEFAULT_SEED_X = 45;
export const TOP = 5, SMALL = 200, BIG = 5000, TINY = 100;
export const RATE_D = 3, WEIGHT_D = 3, VAR_D = 5;
/** Kotwice generatora (Python, 20 000 powtórzeń po 40 wyzwań). */
export const ANCHOR = {
  winnerMedianN: 59, winnerSmallShare: 0.72, staysFirst: 0.35, newPlaceMedian: 3,
  rmseRaw: 0.039, rmseShrunk: 0.023, strengthLo: 50, strengthHi: 350, // siła: 5–95% szacunków z 34 wyzwań losowych (52–355)
  equalWinnerRate: 0.41, equalOver: 0.48, equalOverShare: 0.09, equalWinnerN: 39,
} as const;

export interface Fixed { key: string; zone: string; k: number; n: number }
/** Tabela sześciu wyzwań z raportu (stała). */
export const TABLE: readonly Fixed[] = [
  { key: 'A', zone: 'Tunel', k: 11, n: 20 },
  { key: 'B', zone: 'Taras', k: 27, n: 60 },
  { key: 'C', zone: 'Warsztat', k: 320, n: 800 },
  { key: 'D', zone: 'Arena', k: 1110, n: 3000 },
  { key: 'E', zone: 'Hol', k: 5250, n: 15000 },
  { key: 'F', zone: 'Galeria', k: 20, n: 40 },
];
export const SIX = TABLE.length;

export const STEP_ORDER = ['ranking', 'lejek', 'wiecej', 'rozrzut', 'przekonanie', 'sciagniety', 'wagi', 'nowy-ranking', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Świat kroków: 6 wyzwań z tabeli (indeksy 0–5) + 34 losowe. k10 — porażki po 10 razy większej liczbie podejść. */
export interface World { names: string[]; n: number[]; k: number[]; truth: number[]; k10: number[] }

const logUniformInt = (rng: Rng, lo: number, hi: number): number => Math.round(Math.exp(Math.log(lo) + rng.float() * (Math.log(hi) - Math.log(lo))));

/** Ile podejść, prawda i porażki dla wyzwań losowych: podejścia log-jednostajnie, prawda z beta, porażki dwumianowo. */
export function drawWorld(env: Env): World {
  const r = env.rng(STREAM_WORLD), more = env.rng(STREAM_MORE);
  const names: string[] = [], n: number[] = [], k: number[] = [], truth: number[] = [];
  for (const t of TABLE) {
    names.push(t.key); n.push(t.n); k.push(t.k);
    truth.push(sampleBeta(r, t.k + PRIOR_FAIL, t.n - t.k + PRIOR_OK)); // prawda zgodna z przekonaniem zaktualizowanym
  }
  for (let i = SIX; i < G; i++) {
    const ni = logUniformInt(r, N_MIN, N_MAX), p = sampleBeta(r, PRIOR_FAIL, PRIOR_OK);
    names.push(`nr ${i - SIX + 1}`); n.push(ni); truth.push(p); k.push(sampleBinomial(r, ni, p));
  }
  const k10 = k.map((ki, i) => ki + sampleBinomial(more, (MORE - 1) * n[i], truth[i]));
  return { names, n, k, truth, k10 };
}

export const rates = (k: readonly number[], n: readonly number[]): number[] => k.map((v, i) => v / n[i]);
/** Kolejność rankingu: odsetek malejąco; remis — wyżej grupa z mniejszą liczbą podejść, potem kolejność w tabeli. */
export function rankOrder(r: readonly number[], n: readonly number[]): number[] {
  return r.map((_, i) => i).sort((a, b) => r[b] - r[a] || n[a] - n[b] || a - b);
}
/** Miejsce = 1 + liczba grup z wynikiem ściśle wyższym (remisy dzielą miejsce). */
export const placeOf = (i: number, v: readonly number[]): number => 1 + v.filter((x) => x > v[i]).length;
export const hasTie = (r: readonly number[], order: readonly number[]): boolean => r[order[0]] === r[order[1]];

export const funnelHalf = (n: number, center: number = MEAN): number => Z95 * Math.sqrt((center * (1 - center)) / n);
export const outside = (rate: number, n: number, center: number = MEAN): boolean => Math.abs(rate - center) > funnelHalf(n, center);

export const shrunk = (k: number, n: number, s: number, center: number = MEAN): number => (Number.isFinite(s) ? (k + center * s) / (n + s) : center);
export const weight = (n: number, s: number): number => (Number.isFinite(s) ? n / (n + s) : 0);
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Rozkład rozrzutu (metoda momentów): rozrzut widoczny = wariancja odsetków (przez liczbę grup − 1),
 * średni rozrzut losowy = środek × (1 − środek) × średnia z (1 / podejścia), rozrzut prawdziwy = różnica,
 * siła = środek × (1 − środek) / rozrzut prawdziwy − 1 (∞, gdy rozrzut prawdziwy ≤ 0).
 * Wartości „pokazane” zaokrąglone do VAR_D miejsc, a dalsze liczone z pokazanych (zgodność z ekranem).
 */
export interface Spread { visible: number; meanInv: number; noise: number; tau2: number; sd: number; strength: number }
export function spread(k: readonly number[], n: readonly number[], center: number = MEAN): Spread {
  const visible = round(variance(rates(k, n), 1), VAR_D);
  const meanInv = round(mean(n.map((v) => 1 / v)), VAR_D);
  const noise = round(center * (1 - center) * meanInv, VAR_D);
  const tau2 = round(visible - noise, VAR_D);
  return { visible, meanInv, noise, tau2, sd: tau2 > 0 ? Math.sqrt(tau2) : 0, strength: tau2 > 0 ? (center * (1 - center)) / tau2 - 1 : Infinity };
}

/** Siła z danych dla piaskownicy (środek = łączny odsetek z danych, bez zaokrągleń). */
export function autoStrength(k: readonly number[], n: readonly number[]): { center: number; strength: number } {
  const center = k.reduce((a, b) => a + b, 0) / n.reduce((a, b) => a + b, 0);
  const tau2 = variance(rates(k, n), 1) - mean(n.map((v) => (center * (1 - center)) / v));
  return { center, strength: tau2 > 0 ? (center * (1 - center)) / tau2 - 1 : Infinity };
}

export const rmse = (est: readonly number[], truth: readonly number[]): number => Math.sqrt(mean(est.map((e, i) => (e - truth[i]) ** 2)));

/** Tabela A–F przy sile s: surowo, waga, ściągnięte, miejsca przed/po (wśród sześciu). */
export interface Row { key: string; k: number; n: number; raw: number; w: number; sh: number; placeRaw: number; placeSh: number }
export function tableRows(s: number): Row[] {
  const raw = TABLE.map((t) => t.k / t.n), sh = TABLE.map((t) => shrunk(t.k, t.n, s));
  return TABLE.map((t, i) => ({ key: t.key, k: t.k, n: t.n, raw: raw[i], w: weight(t.n, s), sh: sh[i], placeRaw: placeOf(i, raw), placeSh: placeOf(i, sh) }));
}
/** Przedziały wiarygodności 95% dla A–F przy beta(30, 70). */
export const TABLE_CI = shrinkRates(TABLE.map((t) => t.k), TABLE.map((t) => t.n), { prior: { alpha: PRIOR_FAIL, beta: PRIOR_OK } }).groups;

/** Szansa, że wyzwanie z tabeli będzie miało najwyższy odsetek po 10× danych (Monte Carlo z przekonań zaktualizowanych). */
export const MC_DRAWS = 20000;
let chancesCache: number[] | null = null;
export function topChances(): number[] {
  if (chancesCache) return chancesCache;
  const rng = new Rng(149, 9), wins = new Array<number>(SIX).fill(0);
  for (let m = 0; m < MC_DRAWS; m++) {
    let best = -1, who: number[] = [];
    TABLE.forEach((t, i) => {
      const p = sampleBeta(rng, t.k + PRIOR_FAIL, t.n - t.k + PRIOR_OK), m = (MORE - 1) * t.n, v = m * p * (1 - p);
      // duże grupy: rozkład normalny zamiast dwumianowego (wariancja > 100 — różnica niewidoczna, a 20 razy szybciej)
      const r = (t.k + (v > 100 ? Math.round(rng.normal(m * p, Math.sqrt(v))) : sampleBinomial(rng, m, p))) / (MORE * t.n);
      if (r > best) { best = r; who = [i]; } else if (r === best) who.push(i);
    });
    for (const i of who) wins[i] += 1 / who.length;
  }
  chancesCache = wins.map((w) => w / MC_DRAWS);
  return chancesCache;
}
/** Oczekiwany odsetek po 10× danych: (dotychczasowe porażki + nowe podejścia × wynik ściągnięty) / wszystkie podejścia. */
export const expectedAfter = (t: Fixed): number => (t.k + (MORE - 1) * t.n * shrunk(t.k, t.n, PRIOR_STRENGTH)) / (MORE * t.n);

// ── piaskownica i pokazy ──
export interface SandWorld { n: number[]; k: number[]; truth: number[] }
/** Siła beta dla zadanego odchylenia prawdziwych odsetków (0 → wszystkie dokładnie równe średniej). */
export const strengthForSd = (sd: number): number => (sd > 0 ? (MEAN * (1 - MEAN)) / (sd * sd) - 1 : Infinity);
export function drawSand(rng: Rng, g: number, nMin: number, nMax: number, sd: number): SandWorld {
  const s = strengthForSd(sd), n: number[] = [], k: number[] = [], truth: number[] = [];
  for (let i = 0; i < g; i++) {
    const ni = logUniformInt(rng, nMin, nMax);
    const pr = rng.float(); // osobna liczba na prawdę — przy sd = 0 ciąg podejść się nie przesuwa
    const p = Number.isFinite(s) ? sampleBeta(new Rng(Math.floor(pr * 2 ** 31), 7), MEAN * s, (1 - MEAN) * s) : MEAN;
    n.push(ni); truth.push(p); k.push(sampleBinomial(rng, ni, p));
  }
  return { n, k, truth };
}
export const more10 = (w: SandWorld, rng: Rng): number[] => w.k.map((ki, i) => ki + sampleBinomial(rng, (MORE - 1) * w.n[i], w.truth[i]));
/** Indeks zwycięzcy rankingu surowego (zasada remisu jak w rankOrder). */
/** Wyzwania spoza raportu (do przekonania wstępnego w krokach 4–5). */
export const others = (w: World): { k: number[]; n: number[] } => ({ k: w.k.slice(SIX), n: w.n.slice(SIX) });
export const winnerOf = (k: readonly number[], n: readonly number[]): number => rankOrder(rates(k, n), n)[0];

/** Trzecia pułapka: A z 20 podejść, potem 180 nowych przy zadanej prawdzie. */
export const A_MORE = 180;
