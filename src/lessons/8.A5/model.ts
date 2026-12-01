/**
 * Lekcja 8.A5 „Test dwumianowy dokładny” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe (25 wejść do Tunelu, 2 przycięcia); od ziarna zależą tylko serie z animacji kroku 2,
 * odpowiednik symulacyjny, piaskownica, pokazy pułapek i światy zadania 3.
 */
import { binomialCdf, binomialPmf, binomialSf, sampleBeta } from '../../stats/dist';
import { proportionCI } from '../../stats/estimate';
import { binomialTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { logBeta, logChoose } from '../../stats/special';
import { DEFAULT_TUNNEL, tunnelEntries } from '../../world';

/** Wejścia po poprawce i przycięcia wśród nich. */
export const ENTRIES = 25;
export const CROPS = 2;
/** Numery wejść (od 0), przy których było przycięcie — kolejność z dziennika testerów. */
export const CROPPED_AT: readonly number[] = [5, 16];
/** Wartość odniesienia: szansa przycięcia przed poprawką (lekcja 2.1, świat Stacji). */
export const REFERENCE = DEFAULT_TUNNEL.stutterChance;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
/** Tolerancja względna reguły „słupki nie wyższe” (jak scipy). */
export const TOL = 1e-7;
/** Animacja kroku 2 i odpowiednik symulacyjny. */
export const SERIES = 1000;
export const RESAMPLES = 100_000;

export const STREAM_SERIES = 1;
export const STREAM_SANDBOX = 3;
export const STREAM_SANDBOX_WORLDS = 4;
export const STREAM_TRAP_CLUSTER = 5;
export const STREAM_TRAP_PEEK = 6;
export const STREAM_BREAK = 7;

export interface Data {
  /** 1 = przycięcie, 0 = gładko — w kolejności wejść. */
  entries: number[];
}

export const lessonData = (): Data => ({ entries: Array.from({ length: ENTRIES }, (_, i) => (CROPPED_AT.includes(i) ? 1 : 0)) });
export const cropsOf = (d: Data): number => d.entries.reduce((a, b) => a + b, 0);

/** Test karty: dwumianowy dokładny, dwustronnie (reguła „słupki nie wyższe”). */
export const binomial = (d: Data): TestResult => binomialTest(cropsOf(d), d.entries.length, REFERENCE, 'two-sided', LEVEL);

// ───────────────────────────── słupki i wartości p ─────────────────────────────

export const pmfAt = (k: number, n: number, p0: number): number => binomialPmf(k, n, p0);

/** Czy wynik x jest co najmniej tak skrajny jak k w regule „słupki nie wyższe”. */
export const notHigher = (x: number, k: number, n: number, p0: number): boolean => pmfAt(x, n, p0) <= pmfAt(k, n, p0) * (1 + TOL);

export type Side = 'minlike' | 'double' | 'less';
export const SIDES: Side[] = ['minlike', 'double', 'less'];

/** Wartość p: dwustronnie „słupki nie wyższe”, dwustronnie „podwojony ogon” albo jednostronnie „czy spadła”. */
export function pValueOf(k: number, n: number, p0: number, side: Side): number {
  if (side === 'less') return binomialCdf(k, n, p0);
  if (side === 'double') return Math.min(1, 2 * Math.min(binomialCdf(k, n, p0), k === 0 ? 1 : binomialSf(k - 1, n, p0)));
  return binomialTest(k, n, p0, 'two-sided').pValue;
}

/** Czy wynik x leży w ogonie wyniku k (słupki do zapalenia). Przy „podwojonym ogonie” zapalony jest jeden ogon — ten, który się podwaja. */
export function inTail(x: number, k: number, n: number, p0: number, side: Side): boolean {
  if (side === 'less') return x <= k;
  if (side === 'minlike') return notHigher(x, k, n, p0);
  const lowSide = binomialCdf(k, n, p0) <= (k === 0 ? 1 : binomialSf(k - 1, n, p0));
  return lowSide ? x <= k : x >= k;
}

const regionMemo = new Map<string, boolean[]>();
/** Obszar odrzucenia (p ≤ 0,05) dla każdej liczby przycięć 0…n. */
export function rejectRegion(n: number, p0: number, side: Side): boolean[] {
  const key = `${n}|${p0}|${side}`;
  let r = regionMemo.get(key);
  if (!r) {
    r = Array.from({ length: n + 1 }, (_, k) => pValueOf(k, n, p0, side) <= ALPHA);
    regionMemo.set(key, r);
  }
  return r;
}

/** Szansa, że wynik wpadnie do obszaru odrzucenia, gdy prawdziwa szansa wynosi `pTrue` (pTrue = p0 → rzeczywisty poziom testu). */
export function rejectChance(n: number, p0: number, pTrue: number, side: Side): number {
  const reg = rejectRegion(n, p0, side);
  let s = 0;
  for (let k = 0; k <= n; k++) if (reg[k]) s += binomialPmf(k, n, pTrue);
  return s;
}

/** Ciągi kolejnych liczb w obszarze odrzucenia, np. [[0, 2], [13, 25]]. */
export function regionRuns(reg: boolean[]): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  reg.forEach((on, k) => {
    if (!on) return;
    const last = runs[runs.length - 1];
    if (last && last[1] === k - 1) last[1] = k;
    else runs.push([k, k]);
  });
  return runs;
}

/** Pierwszy wynik po drugiej stronie środka, którego słupek nie jest wyższy niż słupek wyniku k (tu: 14). */
export function firstMirrorTail(k: number, n: number, p0: number): number {
  const mid = n * p0;
  if (k < mid) {
    for (let x = Math.ceil(mid); x <= n; x++) if (notHigher(x, k, n, p0)) return x;
    return n + 1;
  }
  for (let x = Math.floor(mid); x >= 0; x--) if (notHigher(x, k, n, p0)) return x;
  return -1;
}

/** Środek, wokół którego „odległość od środka” daje te same skrajne wyniki co reguła „słupki nie wyższe” (2 i 14 → 8). */
export const MIRROR_FROM = firstMirrorTail(CROPS, ENTRIES, REFERENCE);
export const CENTER = (CROPS + MIRROR_FROM) / 2;

/** Suma szans słupków od a do b włącznie. */
export function barSum(a: number, b: number, n: number, p0: number): number {
  let s = 0;
  for (let x = Math.max(0, a); x <= Math.min(n, b); x++) s += binomialPmf(x, n, p0);
  return s;
}

/** Przedziały: dokładny (Clopper–Pearson) i Wilsona. */
export const exactCI = (k: number, n: number) => proportionCI(k, n, LEVEL, 'clopper-pearson');
export const wilsonCI = (k: number, n: number) => proportionCI(k, n, LEVEL, 'wilson');

// ───────────────────────────── losowanie wejść ─────────────────────────────

/** Jedna seria `n` wejść z szansą `p`: liczba przycięć (generator świata Stacji). */
export function seriesCrops(n: number, p: number, rng: Rng): number {
  const e = tunnelEntries(n, { stutterChance: p, bursty: false }, rng);
  let c = 0;
  for (let i = 0; i < n; i++) c += e[i];
  return c;
}

/** Zmienność szansy między sesjami: beta o średniej `mean` i sumie parametrów BETA_SUM (słaby sprzęt przycina częściej). */
export const BETA_SUM = 2;
export const betaOf = (mean: number): [number, number] => [mean * BETA_SUM, (1 - mean) * BETA_SUM];

/**
 * Liczba przycięć w `n` wejściach rozłożonych po `perSession` na sesję; każda sesja losuje własną szansę z bety o średniej `mean`.
 * perSession = 1 i każda sesja inna → to samo co jedna wspólna szansa (wejścia niezależne).
 */
export function clusteredCrops(n: number, perSession: number, mean: number, rng: Rng): number {
  const [a, b] = betaOf(mean);
  let c = 0;
  let p = mean;
  for (let i = 0; i < n; i++) {
    if (i % perSession === 0) p = sampleBeta(rng, a, b);
    if (rng.float() < p) c++;
  }
  return c;
}

/** Jedna seria wejść (0/1) z szansą różną między sesjami (do pokazu w pułapce 1). */
export function sampleSessionEntries(n: number, perSession: number, mean: number, rng: Rng): number[] {
  const [a, b] = betaOf(mean);
  let p = mean;
  return Array.from({ length: n }, (_, i) => {
    if (i % perSession === 0) p = sampleBeta(rng, a, b);
    return rng.float() < p ? 1 : 0;
  });
}

/** Ustawienia „wejść na sesję” (zadanie 3 i pułapka 1); zawsze 25 wejść. */
export const PER_SESSION = [1, 5, 25];
export const BREAK_WORLDS = 2000;
export const BREAK_THRESHOLD = 0.1;
export const BREAK_EXPECTED = 5;

/**
 * Odsetek fałszywych alarmów (świat bez efektu: średnia szansa 30%) dla każdego ustawienia wejść na sesję,
 * na wspólnych liczbach losowych: w każdym świecie 25 szans sesji i 25 liczb wejść; sesja wejścia i = ⌊i / k⌋.
 */
export function clusterRates(rng: Rng, worlds = BREAK_WORLDS, n = ENTRIES, mean = REFERENCE): number[] {
  const reg = rejectRegion(n, mean, 'minlike');
  const [a, b] = betaOf(mean);
  const hits = PER_SESSION.map(() => 0);
  const ps = new Float64Array(n);
  const us = new Float64Array(n);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < n; i++) {
      ps[i] = sampleBeta(rng, a, b);
      us[i] = rng.float();
    }
    PER_SESSION.forEach((k, j) => {
      let c = 0;
      for (let i = 0; i < n; i++) if (us[i] < ps[Math.floor(i / k)]) c++;
      if (reg[c]) hits[j]++;
    });
  }
  return hits.map((h) => h / worlds);
}

/**
 * Dokładny odsetek fałszywych alarmów przy `perSession` wejściach na sesję (bez losowania): liczba przycięć sesji ma rozkład
 * beta-dwumianowy, suma po sesjach — splot. Przy 1 wejściu na sesję to zwykły rozkład dwumianowy.
 */
export function clusterAlarmExact(perSession: number, n = ENTRIES, mean = REFERENCE): number {
  const [a, b] = betaOf(mean);
  const one = Array.from({ length: perSession + 1 }, (_, j) => Math.exp(logChoose(perSession, j) + logBeta(j + a, perSession - j + b) - logBeta(a, b)));
  let dist = [1];
  for (let s = 0; s < n / perSession; s++) {
    const next = new Array<number>(dist.length + perSession).fill(0);
    dist.forEach((p, i) => one.forEach((q, j) => (next[i + j] += p * q)));
    dist = next;
  }
  const reg = rejectRegion(n, mean, 'minlike');
  return dist.reduce((acc, p, c) => acc + (reg[c] ? p : 0), 0);
}

// ───────────────────────────── pułapka 2: podglądanie ─────────────────────────────

export const PEEK_EVERY = 5;
export const PEEK_MAX = 50;
export const PEEK_LOOKS = Array.from({ length: PEEK_MAX / PEEK_EVERY }, (_, i) => (i + 1) * PEEK_EVERY);

/** Jeden świat bez efektu: wejścia po kolei, test po każdych 5; zwraca wartości p przy kolejnych spojrzeniach. */
export function peekWorld(rng: Rng, p0 = REFERENCE): number[] {
  const e = tunnelEntries(PEEK_MAX, { stutterChance: p0, bursty: false }, rng);
  let c = 0;
  const out: number[] = [];
  for (let i = 0; i < PEEK_MAX; i++) {
    c += e[i];
    if ((i + 1) % PEEK_EVERY === 0) out.push(pValueOf(c, i + 1, p0, 'minlike'));
  }
  return out;
}

/** Numer pierwszego spojrzenia z p ≤ 0,05 (−1, gdy żadne). */
export const firstAlarm = (ps: readonly number[]): number => ps.findIndex((p) => p <= ALPHA);
