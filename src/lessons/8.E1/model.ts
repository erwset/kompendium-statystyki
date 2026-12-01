/**
 * Lekcja 8.E1 „Test chi-kwadrat zgodności” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Część 1 (dane stałe): 600 startów awatara w pięciu strefach kontra udziały z SPAWN_POINTS (Hol 2 z 6 punktów).
 * Część 2 (dane stałe): przycięcia w 200 sesjach Tunelu kontra Poisson ze średnią z tych samych danych.
 * Od ziarna zależą tylko symulacje (dni zgodne ze specyfikacją, światy w piaskownicy, pułapkach i zadaniu 3).
 * Liczby offline: scipy / numpy, 20 000 światów (docs/specs/8.E1.md).
 */
import { chi2QuantileUpper, chi2Sf, poissonPmf, sampleBinomial, samplePoisson, sampleStandardGamma } from '../../stats/dist';
import { chiSquareGoodnessOfFit, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import type { Env } from '../../engine/types';
import { spawnChance, type ZoneId } from '../../world';

export const ZONE_IDS: readonly ZoneId[] = ['hol', 'galeria', 'taras', 'warsztat', 'arena'];
/** Zakładane udziały stref ze specyfikacji (SPAWN_POINTS: Hol 2 z 6 punktów, pozostałe po 1). */
export const SHARES: readonly number[] = ZONE_IDS.map((z) => spawnChance(z).chance);
export const OBSERVED: readonly number[] = [214, 95, 128, 83, 80];
export const TARAS = 2;
export const ALPHA = 0.05;
export const MIN_EXPECTED = 5;
/** Reszta kategorii poza ±2 — miejsce niezgodności. */
export const RES_LIMIT = 2;
/** Liczba światów obliczeń offline. */
export const OFFLINE_WORLDS = 20000;
/** Dni po 600 startów w odpowiedniku symulacyjnym karty. */
export const RESAMPLES = 10000;
/** Zakres „termometru” chi-kwadrat. */
export const CHI_MAX = 25;

export interface Data {
  obs: number[];
  shares: number[];
}
export const lessonData = (): Data => ({ obs: [...OBSERVED], shares: [...SHARES] });
export const testOf = (d: Data): TestResult => chiSquareGoodnessOfFit(d.obs, d.shares);

export const total = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
/** Udziały przeskalowane do sumy 1. */
const norm = (ps: readonly number[]): number[] => ps.map((p) => p / total(ps));
export const expectedOf = (obs: readonly number[], shares: readonly number[]): number[] => norm(shares).map((p) => p * total(obs));
export const contribsOf = (obs: readonly number[], exp: readonly number[]): number[] => obs.map((o, i) => (o - exp[i]) ** 2 / exp[i]);
export const chiOf = (obs: readonly number[], exp: readonly number[]): number => total(contribsOf(obs, exp));
/** Reszta kategorii (Pearsona): (zaobserwowane − oczekiwane) / √oczekiwane. */
export const residualsOf = (obs: readonly number[], exp: readonly number[]): number[] => obs.map((o, i) => (o - exp[i]) / Math.sqrt(exp[i]));
/** w Cohena = √(chi-kwadrat / wszystkie). */
export const cohenW = (chi: number, n: number): number => Math.sqrt(chi / n);
export const chiCritical = (df: number): number => chi2QuantileUpper(ALPHA, df);

/** Liczebności w kategoriach z n losowań o udziałach `ps` (kolejne losowania dwumianowe). */
export function sampleMultinomial(n: number, ps: readonly number[], rng: Rng): number[] {
  const out: number[] = [];
  let left = n;
  let rest = 1;
  for (let i = 0; i < ps.length - 1; i++) {
    const k = left > 0 && rest > 0 ? sampleBinomial(rng, left, Math.min(1, Math.max(0, ps[i] / rest))) : 0;
    out.push(k);
    left -= k;
    rest -= ps[i];
  }
  out.push(left);
  return out;
}

/** Jeden dzień odpowiednika symulacyjnego: 600 startów zgodnie ze specyfikacją, chi-kwadrat względem oczekiwanych. */
export function drawDay(d: Data, rng: Rng): number {
  const exp = expectedOf(d.obs, d.shares);
  return chiOf(sampleMultinomial(total(d.obs), norm(d.shares), rng), exp);
}

// ───────────────────────────── wadliwy generator i odrodzenia ─────────────────────────────

/** Udziały generatora o zadanym udziale Tarasu: Hol 1/3, Taras t, Galeria, Warsztat i Arena po równo. */
export function generatorShares(taras: number): number[] {
  const other = (1 - SHARES[0] - taras) / 3;
  return [SHARES[0], other, taras, other, other];
}

export interface StartOptions {
  /** liczba startów w logu */
  n: number;
  /** prawdziwy udział Tarasu */
  taras: number;
  /** ile razy gracz odradza się w strefie po jednym losowaniu */
  respawns: number;
}

/** Log startów: round(n / odrodzenia) losowań, każde powielone tyle razy, ile odrodzeń. */
export function drawStarts(o: StartOptions, rng: Rng): number[] {
  const draws = Math.max(1, Math.round(o.n / o.respawns));
  return sampleMultinomial(draws, generatorShares(o.taras), rng).map((k) => k * o.respawns);
}

/** Scalenie Warsztatu i Areny (4 kategorie). */
export const mergeWA = (xs: readonly number[]): number[] => [xs[0], xs[1], xs[2], xs[3] + xs[4]];

/** Czy test (udziały ze specyfikacji) alarmuje — chi-kwadrat ponad granicą 5%. */
export function startsAlarm(counts: readonly number[], merged: boolean): boolean {
  const obs = merged ? mergeWA(counts) : counts;
  const shares = merged ? mergeWA(SHARES) : SHARES;
  return chiOf(obs, expectedOf(obs, shares)) > chiCritical(obs.length - 1);
}

export function startsAlarmRate(o: StartOptions, merged: boolean, worlds: number, rng: Rng): number {
  let hits = 0;
  for (let w = 0; w < worlds; w++) if (startsAlarm(drawStarts(o, rng), merged)) hits++;
  return hits / worlds;
}

// ───────────────────────────── zadanie stałe 3: odrodzenia ─────────────────────────────

export const RESPAWN_VALUES = [1, 2, 3, 5, 10];
export const TASK_N = 600;
export const TASK_WORLDS = 4000;
export const TASK_THRESHOLD = 0.5;
export const STREAM_TASK = 31;

/** Odsetek alarmów przy idealnym generatorze dla każdej liczby odrodzeń (świeży strumień na ustawienie). */
export function respawnRates(env: Env, worlds = TASK_WORLDS, stream = STREAM_TASK, values = RESPAWN_VALUES): number[] {
  return values.map((m) => startsAlarmRate({ n: TASK_N, taras: SHARES[TARAS], respawns: m }, false, worlds, env.rng(stream)));
}

// ───────────────────────────── część 2: przycięcia w Tunelu ─────────────────────────────

/** Sesje z 0, 1, 2, 3 i 4 przycięciami (więcej niż 4 nie było). */
export const TUNNEL_COUNTS: readonly number[] = [66, 64, 38, 18, 14];
export const TUNNEL_LAST = TUNNEL_COUNTS.length - 1;

export interface PoissonFit {
  counts: number[];
  lambda: number;
  /** n × szansa Poissona dla 0…3 i „4 lub więcej” (ogon) */
  exp: number[];
  probs: number[];
}

/** Szanse Poissona dla 0…3 i ogona „4 lub więcej”. */
export function poissonProbs(lambda: number): number[] {
  const head = Array.from({ length: TUNNEL_LAST }, (_, k) => poissonPmf(k, lambda));
  return [...head, Math.max(0, 1 - total(head))];
}

export function fitOf(counts: readonly number[], lambda: number): PoissonFit {
  const probs = poissonProbs(lambda);
  return { counts: [...counts], lambda, probs, exp: probs.map((p) => p * total(counts)) };
}

/** Dane lekcji: średnia liczona z tabeli (kategoria 4 = dokładnie 4 przycięcia). */
export const TUNNEL_LAMBDA = total(TUNNEL_COUNTS.map((c, k) => c * k)) / total(TUNNEL_COUNTS);
export const TUNNEL_FIT = fitOf(TUNNEL_COUNTS, TUNNEL_LAMBDA);
/** Wariancja przycięć w sesji (opis tych 200 sesji: przez liczbę sesji). */
export const TUNNEL_VARIANCE = total(TUNNEL_COUNTS.map((c, k) => c * (k - TUNNEL_LAMBDA) ** 2)) / total(TUNNEL_COUNTS);
export const tunnelTest = (f: PoissonFit, ddof: number): TestResult => chiSquareGoodnessOfFit(f.counts, f.exp, ddof);
export const tunnelP = (chi: number, df: number): number => chi2Sf(chi, df);

/** Przycięcia w n sesjach: Poisson o średniej 1,25; nadmierna zmienność d → wariancja = średnia × (1 + d) (gamma–Poisson). */
export function drawClips(n: number, over: number, rng: Rng, mean = TUNNEL_LAMBDA): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const m = over > 0 ? sampleStandardGamma(rng, mean / over) * over : mean;
    out.push(samplePoisson(rng, m));
  }
  return out;
}

/** Tabela 0…3 i „4 lub więcej” z surowych liczb oraz Poisson ze średnią z tych samych sesji. */
export function fitRaw(raw: readonly number[]): PoissonFit {
  const counts = [0, 0, 0, 0, 0];
  for (const v of raw) counts[Math.min(v, TUNNEL_LAST)]++;
  return fitOf(counts, total(raw) / Math.max(1, raw.length));
}

/** Czy test zgodności z Poissonem alarmuje przy df stopniach; brak średniej (same zera) — nie. */
export function clipsAlarm(f: PoissonFit, df: number): boolean {
  if (!(f.lambda > 0) || f.exp.some((e) => !(e > 0))) return false;
  return chiOf(f.counts, f.exp) > chiCritical(df);
}

export const TUNNEL_N = total(TUNNEL_COUNTS);

// ───────────────────────────── liczby offline (numpy/scipy, 20 000 światów) ─────────────────────────────

/** p z 40 000 symulowanych dni po 600 startów. */
export const OFFLINE_SIM_P = 0.0032;
/** Świat prawdziwego Poissona(1,25), 200 sesji, λ z danych: alarmy przy 3 i 4 stopniach. */
export const OFFLINE_DF3 = 0.049;
export const OFFLINE_DF4 = 0.024;
/** Moc przy 600 startach: prawdziwy udział Tarasu → alarmy. */
export const OFFLINE_POWER: ReadonlyArray<{ taras: number; rate: number }> = [
  { taras: 0.14, rate: 0.28 },
  { taras: 0.13, rate: 0.51 },
  { taras: 0.12, rate: 0.76 },
];
/** Zadanie 3: odrodzenia 1 / 2 / 3 / 5 / 10 → alarmy. */
export const OFFLINE_RESPAWN = [0.051, 0.314, 0.529, 0.763, 0.928];

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 1: 4 trasy patrolu, 40 losowań. */
export const ROUTES = [14, 6, 12, 8];
/** Zadanie 2: skład sprzętu w próbie 5% i udziały całości. */
export const SAMPLE_HW = [118, 229, 153];
export const POP_HW = [0.25, 0.45, 0.3];
