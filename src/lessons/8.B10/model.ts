/**
 * Lekcja 8.B10 „Test dwóch odsetków” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków stałe: Arena, średni sprzęt, 420 / 3 000 awarii przed buildem 1.7, 360 / 3 000 po.
 * Od ziarna zależą tylko tasowania, światy graczy, piaskownica i akcje.
 */
import { normalQuantile, normalSf, sampleBinomial } from '../../stats/dist';
import { proportionCI } from '../../stats/estimate';
import { twoProportionZTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { logBeta, logChoose } from '../../stats/special';
import { CRASH_CHANCE, HARDWARE_SHARES } from '../../world';

export const N_SESSIONS = 3000;
export const AFTER_CHANCE = 0.12;
export const K_BEFORE = Math.round(CRASH_CHANCE[1] * N_SESSIONS);
export const K_AFTER = Math.round(AFTER_CHANCE * N_SESSIONS);
export const BUILD = '1.7';
export const LEVEL = 0.95;
export const ALPHA = 0.05;
export const Z95 = normalQuantile((1 + LEVEL) / 2);
export const RESAMPLES = 2000;
/** Reguła liczebności: co najmniej tyle awarii i tyle sesji bez awarii w każdej grupie. */
export const MIN_CELL = 10;

/** Gracze (pułapka 2, zadanie stałe 3): podobieństwo sesji jednego gracza i liczby sesji na gracza. */
export const ICC = 0.2;
export const PLAYER_M_VALUES = [1, 2, 5, 10, 30];
export const CLUSTER_WORLDS = 2000;
export const CLUSTER_THRESHOLD = 0.2;
export const STREAM_CLUSTER = 7;

/** Skład sprzętu (pułapka 3, krok „Założenia”): udziały przed (świat) i po (więcej mocnego sprzętu). */
export const SHARES_BEFORE: readonly number[] = [...HARDWARE_SHARES];
export const STRONG_AFTER = 0.4;
export const sharesAfter = (strong: number): number[] => [SHARES_BEFORE[0] + SHARES_BEFORE[2] - strong, SHARES_BEFORE[1], strong];
export const SHARES_AFTER = sharesAfter(STRONG_AFTER);
export const mixRate = (shares: readonly number[], chances: readonly number[] = CRASH_CHANCE): number => shares.reduce((a, s, i) => a + s * chances[i], 0);

export interface Data {
  kBefore: number;
  nBefore: number;
  kAfter: number;
  nAfter: number;
}

export const lessonData = (): Data => ({ kBefore: K_BEFORE, nBefore: N_SESSIONS, kAfter: K_AFTER, nAfter: N_SESSIONS });

/** Test karty. Kolejność w htest: „b − a”, więc a = po, b = przed → z = (odsetek przed − odsetek po) / błąd. */
export const testOf = (d: Data): TestResult => twoProportionZTest(d.kAfter, d.nAfter, d.kBefore, d.nBefore, 'two-sided', LEVEL);

export interface Nums {
  pBefore: number;
  pAfter: number;
  diff: number;
  pooled: number;
  se0: number;
  z: number;
  p: number;
  seDiff: number;
  lo: number;
  hi: number;
  rr: number;
  nnt: number;
  wBefore: [number, number];
  wAfter: [number, number];
}

/** Wszystkie liczby karty z liczników (ułamki, nie procenty). */
export function numsOf(kB: number, nB: number, kA: number, nA: number): Nums {
  const pBefore = kB / nB;
  const pAfter = kA / nA;
  const diff = pBefore - pAfter;
  const pooled = (kB + kA) / (nB + nA);
  const se0 = Math.sqrt(pooled * (1 - pooled) * (1 / nB + 1 / nA));
  const z = se0 > 0 ? diff / se0 : 0;
  const seDiff = Math.sqrt((pBefore * (1 - pBefore)) / nB + (pAfter * (1 - pAfter)) / nA);
  const wb = proportionCI(kB, nB, LEVEL, 'wilson');
  const wa = proportionCI(kA, nA, LEVEL, 'wilson');
  return {
    pBefore, pAfter, diff, pooled, se0, z,
    p: se0 > 0 ? Math.min(1, 2 * normalSf(Math.abs(z))) : 1,
    seDiff, lo: diff - Z95 * seDiff, hi: diff + Z95 * seDiff,
    rr: pBefore > 0 ? pAfter / pBefore : NaN,
    nnt: diff !== 0 ? 1 / diff : Infinity,
    wBefore: [wb.lower, wb.upper], wAfter: [wa.lower, wa.upper],
  };
}

export const numsData = (d: Data): Nums => numsOf(d.kBefore, d.nBefore, d.kAfter, d.nAfter);

/** Liczebność na grupę, od której przedział różnicy (odsetki stałe) przestaje obejmować zero. */
export function nForCI(p1: number, p2: number): number {
  return Math.ceil((p1 * (1 - p1) + p2 * (1 - p2)) * (Z95 / Math.abs(p1 - p2)) ** 2);
}
/** Przedział Wilsona dla odsetka p z n sesji (odsetek stały, n dowolne). */
function wilsonAt(p: number, n: number): [number, number] {
  const z2 = Z95 * Z95;
  const center = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (Z95 / (1 + z2 / n)) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return [center - half, center + half];
}
/** Liczebność na grupę, od której przestają się nakładać wąsy Wilsona (te same, które rysuje lekcja). */
export function nForWhiskers(p1: number, p2: number): number {
  const [lo, hi] = p1 < p2 ? [p1, p2] : [p2, p1];
  // start z przybliżenia Walda (zawsze trochę za mało), potem krok po kroku w górę
  let n = Math.max(1, Math.floor(((Math.sqrt(lo * (1 - lo)) + Math.sqrt(hi * (1 - hi))) * (Z95 / (hi - lo))) ** 2 * 0.9));
  while (wilsonAt(lo, n)[1] >= wilsonAt(hi, n)[0]) n++;
  return n;
}

// ───────────────────────────── tasowanie etykiet ─────────────────────────────

/**
 * Jedno tasowanie etykiet tygodni: z wszystkich sesji (awarie zostają) losujemy bez zwracania tyle sesji „przed”,
 * ile ich było; liczymy awarie wśród nich. Wynik — różnica odsetków przed − po w punktach procentowych.
 */
export function shuffleDiffPp(d: Data, rng: Rng): number {
  let crashes = d.kBefore + d.kAfter;
  let left = d.nBefore + d.nAfter;
  let k = 0;
  for (let i = 0; i < d.nBefore; i++) {
    if (rng.float() * left < crashes) {
      k++;
      crashes--;
    }
    left--;
  }
  return diffPpOfK(d, k);
}

/** Różnica przed − po (pp), gdy wśród sesji „przed” jest k awarii (suma awarii stała). */
export const diffPpOfK = (d: Data, k: number): number => (k / d.nBefore - (d.kBefore + d.kAfter - k) / d.nAfter) * 100;
/** Miara z dla różnicy w pp: przy tasowaniu wspólny odsetek się nie zmienia, więc błąd standardowy też. */
export const zOfPp = (d: Data, pp: number): number => pp / (numsData(d).se0 * 100);
/** Jedno tasowanie etykiet — wynik w jednostkach miary z (oś świata bez efektu). */
export const shuffleZ = (d: Data, rng: Rng): number => zOfPp(d, shuffleDiffPp(d, rng));
/** Miara z danych liczona tą samą drogą co tasowania (bez różnic zaokrągleń przy porównaniu). */
export const observedZ = (d: Data): number => zOfPp(d, diffPpOfK(d, d.kBefore));

// ───────────────────────────── gracze: sesje zależne ─────────────────────────────

const pmfMemo = new Map<string, number[]>();
/** Rozkład liczby awarii gracza z m sesjami (beta-dwumianowy: skłonność gracza z rozkładu beta o średniej p). */
export function playerPmf(m: number, p: number, rho: number): number[] {
  const key = `${m}|${p}|${rho}`;
  let pmf = pmfMemo.get(key);
  if (!pmf) {
    const s = 1 / rho - 1;
    const a = p * s;
    const b = (1 - p) * s;
    pmf = Array.from({ length: m + 1 }, (_, k) => Math.exp(logChoose(m, k) + logBeta(k + a, m - k + b) - logBeta(a, b)));
    pmfMemo.set(key, pmf);
  }
  return pmf;
}

/** Liczba awarii w n sesjach od graczy po m sesji (ostatni gracz może mieć mniej). rho = 0 albo m = 1 → sesje niezależne. */
export function drawCrashes(rng: Rng, n: number, p: number, m: number, rho: number): number {
  if (m <= 1 || rho <= 0 || p <= 0 || p >= 1) return sampleBinomial(rng, n, Math.min(1, Math.max(0, p)));
  const players = Math.floor(n / m);
  const rest = n - players * m;
  const pmf = playerPmf(m, p, rho);
  let left = players;
  let mass = 1;
  let total = 0;
  for (let k = 0; k <= m && left > 0; k++) {
    const c = k === m || mass <= pmf[k] ? left : sampleBinomial(rng, left, Math.min(1, pmf[k] / mass));
    total += k * c;
    left -= c;
    mass -= pmf[k];
  }
  if (rest > 0) {
    const tail = playerPmf(rest, p, rho);
    let u = rng.float();
    let k = 0;
    while (k < rest && u > tail[k]) {
      u -= tail[k];
      k++;
    }
    total += k;
  }
  return total;
}

/** Czy test dwóch odsetków alarmuje (p < ALPHA). */
export function alarms(kB: number, nB: number, kA: number, nA: number): boolean {
  const pooled = (kB + kA) / (nB + nA);
  const se0 = Math.sqrt(pooled * (1 - pooled) * (1 / nB + 1 / nA));
  return se0 > 0 && Math.abs(kB / nB - kA / nA) / se0 > Z95;
}

/**
 * Światy bez efektu z graczami: w każdym tygodniu 3 000 sesji przed i 3 000 po, szansa 14% w obu, skłonność gracza
 * z rozkładu beta (podobieństwo sesji ICC). Odsetek alarmów dla każdej liczby sesji na gracza z PLAYER_M_VALUES.
 */
export function clusterRates(rng: Rng, worlds = CLUSTER_WORLDS): number[] {
  const p = CRASH_CHANCE[1];
  const hits = PLAYER_M_VALUES.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    PLAYER_M_VALUES.forEach((m, i) => {
      const kB = drawCrashes(rng, N_SESSIONS, p, m, ICC);
      const kA = drawCrashes(rng, N_SESSIONS, p, m, ICC);
      if (alarms(kB, N_SESSIONS, kA, N_SESSIONS)) hits[i]++;
    });
  }
  return hits.map((h) => h / worlds);
}
