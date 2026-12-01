/**
 * Lekcja 8.C3 „Test znaków dla par” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków są stałe (26 / 10 / 4 testerów ze specyfikacji); od ziarna zależy tylko układ kafelków, odpowiednik
 * symulacyjny, piaskownica i światy zadania 3. Kierunek zmiany zapisujemy jak różnicę „po − przed” czasu klatki:
 * −1 = „płynniej” (czas spadł), +1 = „gorzej” (czas wzrósł), 0 = „bez różnicy”.
 */
import { ranks } from '../../stats/describe';
import { binomialCdf, binomialPmf, normalSf } from '../../stats/dist';
import { proportionCI } from '../../stats/estimate';
import { binomialTest, oneSampleTTest, signTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';

export const BUILDS = ['1.4', '1.5'] as const;
export const N_BETTER = 26;
export const N_WORSE = 10;
export const N_SAME = 4;
export const N_TESTERS = N_BETTER + N_WORSE + N_SAME;
export const N_CHANGED = N_BETTER + N_WORSE;
/** Szansa „gorzej” u zmienionego testera w świecie bez efektu. */
export const HALF = 0.5;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
/** Odpowiednik symulacyjny: tyle razy „zmienieni testerzy po pół na pół”. */
export const RESAMPLES = 20_000;

export const STREAM_DATA = 1;
export const STREAM_SANDBOX = 3;
export const STREAM_GROUPS = 7;

export interface Data {
  /** Kierunek zmiany każdego z 40 testerów w kolejności kafelków: −1, 0 albo +1. */
  diffs: number[];
}

/** 26 × (−1), 10 × (+1), 4 × 0 w losowej kolejności (ziarno zmienia tylko układ kafelków). */
export function lessonData(rng: Rng): Data {
  const diffs = [...Array(N_BETTER).fill(-1), ...Array(N_WORSE).fill(1), ...Array(N_SAME).fill(0)] as number[];
  return { diffs: rng.shuffle(diffs) };
}

export interface Directions {
  better: number;
  worse: number;
  same: number;
}

export function countDirections(diffs: ArrayLike<number>): Directions {
  const c = { better: 0, worse: 0, same: 0 };
  for (let i = 0; i < diffs.length; i++) {
    if (diffs[i] < 0) c.better++;
    else if (diffs[i] > 0) c.worse++;
    else c.same++;
  }
  return c;
}

/** Test karty: test znaków na kierunkach zmian, dwustronnie; miara = liczba „gorzej” wśród zmienionych. */
export const pairedSign = (d: Data): TestResult => signTest(d.diffs, 0, 'two-sided', LEVEL);

// ───────────────────────────── rachunek dwumianowy ─────────────────────────────

const pMemo = new Map<number, number>();
/** Wartość p dwustronna testu znaków: `successes` z `n` zmian po jednej stronie (n = 0 → 1). */
export function signP(successes: number, n: number): number {
  if (n <= 0) return 1;
  const key = n * 4096 + successes;
  let p = pMemo.get(key);
  if (p === undefined) {
    p = binomialTest(successes, n, HALF).pValue;
    pMemo.set(key, p);
  }
  return p;
}

/** Szansa co najwyżej k „gorzej” wśród m zmienionych w świecie bez efektu. */
export const lowerTail = (k: number, m: number): number => binomialCdf(k, m, HALF);

/** Liczba układów kierunków z dokładnie k „gorzej” wśród m zmienionych: kombinacje m po k. */
export const arrangements = (k: number, m: number): number => Math.round(binomialPmf(k, m, HALF) * 2 ** m);

/** Największe k, dla którego szansa co najwyżej k „gorzej” nie przekracza `share` (−1, gdy nawet 0 przekracza). */
export function tailCut(m: number, share: number): number {
  let k = -1;
  while (k + 1 <= m && binomialCdf(k + 1, m, HALF) <= share) k++;
  return k;
}

/** Dzwon: odległość od środka (m / 2), pomniejszona o poprawkę na ciągłość, i z = odległość / odchylenie. */
export function bell(worse: number, m: number): { centre: number; sd: number; dist: number; distCorrected: number; z: number; zRaw: number; p: number; pRaw: number } {
  const centre = m * HALF;
  const sd = Math.sqrt(m * HALF * HALF);
  const dist = Math.abs(worse - centre);
  const distCorrected = Math.max(0, dist - 0.5);
  const z = distCorrected / sd;
  const zRaw = dist / sd;
  return { centre, sd, dist, distCorrected, z, zRaw, p: Math.min(1, 2 * normalSf(z)), pRaw: Math.min(1, 2 * normalSf(zRaw)) };
}

/** Przedział Wilsona dla odsetka poprawionych wśród zmienionych. */
export const wilson = (better: number, m: number): { lower: number; upper: number } => {
  const ci = proportionCI(better, m, LEVEL, 'wilson');
  return { lower: ci.lower, upper: ci.upper };
};

// ───────────────────────────── dane w milisekundach: 12 graczy (jak w 8.C1) ─────────────────────────────

export const PLAYERS_BEFORE = [16.2, 17.0, 17.8, 18.5, 19.4, 20.1, 20.6, 21.3, 22.4, 23.5, 24.6, 25.8];
/** Różnice „po − przed” (ms) dwunastu graczy Areny z 8.C1: dwie dodatnie, dziesięć ujemnych. */
export const PLAYER_DIFFS = [-0.6, -1.4, 0.2, -1.1, -0.9, -1.8, -0.3, -0.7, 0.4, -1.5, -0.9, -1.0];
export const N_PLAYERS = PLAYER_DIFFS.length;

/** Pułapka 1: dziesięciu graczy −0,3 ms, dwóch graczy +w ms (ci sami gracze, co w danych 8.C1, mają dodatnie różnice). */
export const TRAP_SMALL_GAIN = -0.3;
export const TRAP_WORSE_DEFAULT = 4.0;
export const TRAP_WORSE_VALUES = [0.3, 1, 1.5, 2, 3, 4, 6];
const TRAP_WORSE_PLAYERS = [2, 8];
export const trapDiffs = (worse: number): number[] => PLAYER_DIFFS.map((_, i) => (TRAP_WORSE_PLAYERS.includes(i) ? worse : TRAP_SMALL_GAIN));

/** Piaskownica: dane 8.C1 z pogorszeniami pomnożonymi przez k. */
export const scaleWorse = (k: number): number[] => PLAYER_DIFFS.map((d) => (d > 0 ? d * k : d));

export const meanOf = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s / xs.length;
};

const WILCOXON_EXACT_MAX = 20;
/**
 * Wartość p dwustronna testu Wilcoxona dla par: rangi odległości od zera (remisy: średnie), suma rang dodatnich i dokładny
 * rozkład po wszystkich 2^n układach znaków (siatka co 0,5). Do 20 różnic; dalej NaN (ten test jest tu tylko do porównania).
 */
export function wilcoxonP(diffs: readonly number[]): number {
  const nz = diffs.filter((d) => d !== 0);
  const n = nz.length;
  if (n === 0 || n > WILCOXON_EXACT_MAX) return NaN;
  const rk = ranks(nz.map(Math.abs));
  const twice = Array.from(rk, (r) => Math.round(2 * r));
  const total = twice.reduce((a, b) => a + b, 0);
  let pmf = new Float64Array(total + 1);
  pmf[0] = 1;
  let reach = 0;
  for (const r of twice) {
    const next = new Float64Array(total + 1);
    for (let w = 0; w <= reach; w++) {
      if (pmf[w] === 0) continue;
      next[w] += pmf[w] / 2;
      next[w + r] += pmf[w] / 2;
    }
    reach += r;
    pmf = next;
  }
  let obs = 0;
  nz.forEach((d, i) => {
    if (d > 0) obs += twice[i];
  });
  const far = Math.abs(obs - total / 2) - 1e-9;
  let p = 0;
  for (let w = 0; w <= total; w++) if (Math.abs(w - total / 2) >= far) p += pmf[w];
  return Math.min(1, p);
}

export interface MsTests {
  better: number;
  worse: number;
  mean: number;
  pSign: number;
  pWilcoxon: number;
  pT: number;
}

/** Trzy testy par na tych samych różnicach w milisekundach: znaki, Wilcoxon, t. */
export function msTests(diffs: readonly number[]): MsTests {
  const c = countDirections(diffs);
  const m = c.better + c.worse;
  const t = oneSampleTTest(diffs, 0);
  return { better: c.better, worse: c.worse, mean: meanOf(diffs), pSign: signP(c.worse, m), pWilcoxon: wilcoxonP(diffs), pT: t.pValue };
}

/** Dane 8.C1 — liczby z odczytu na scenie i w odpowiedzi. */
export const MS_BASE = msTests(PLAYER_DIFFS);

// ───────────────────────────── piaskownica i zadanie 3: grupy znajomych ─────────────────────────────

/** Szansa, że tester powtarza zdanie swojej grupy (inaczej odpowiada sam). */
export const COPY = 0.6;

export interface TesterWorld {
  n: number;
  /** Szansa „płynniej” wśród zmienionych. */
  pBetter: number;
  /** Szansa „bez różnicy” (niezależnie od reszty). */
  pSame: number;
  /** Ilu znajomych liczy jedna grupa (1 = niezależni). */
  group: number;
}

/** Losowi testerzy: kierunki −1 / 0 / +1; grupa wspólnie „losuje” zdanie, a tester z szansą COPY je powtarza. */
export function drawTesters(rng: Rng, w: TesterWorld): number[] {
  const lead = Array.from({ length: Math.ceil(w.n / w.group) }, () => rng.bool(w.pBetter));
  return Array.from({ length: w.n }, (_, i) => {
    const own = rng.bool(w.pBetter);
    const copy = rng.bool(COPY);
    const same = rng.bool(w.pSame);
    if (same) return 0;
    return (copy ? lead[Math.floor(i / w.group)] : own) ? -1 : 1;
  });
}

export const GROUP_SIZES = [1, 2, 4, 5, 8, 10];
export const GROUP_WORLDS = 4000;
export const GROUP_THRESHOLD = 0.1;
export const GROUP_EXPECTED = 4;

/**
 * Odsetek fałszywych alarmów testu znaków (bez efektu, 40 testerów, każdy zmieniony) dla każdej wielkości grupy:
 * w każdym świecie te same liczby losowe dla wszystkich wielkości; tester z szansą COPY powtarza zdanie grupy.
 */
export function groupRates(rng: Rng, worlds = GROUP_WORLDS): number[] {
  const n = N_TESTERS;
  const alarm = Array.from({ length: n + 1 }, (_, k) => signP(k, n) < ALPHA);
  const hits = GROUP_SIZES.map(() => 0);
  const lead = new Uint8Array(n);
  const own = new Uint8Array(n);
  const copy = new Uint8Array(n);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < n; i++) {
      lead[i] = rng.bool(HALF) ? 1 : 0;
      own[i] = rng.bool(HALF) ? 1 : 0;
      copy[i] = rng.bool(COPY) ? 1 : 0;
    }
    GROUP_SIZES.forEach((k, j) => {
      let worse = 0;
      for (let i = 0; i < n; i++) worse += copy[i] ? lead[Math.floor(i / k)] : own[i];
      if (alarm[worse]) hits[j]++;
    });
  }
  return hits.map((h) => h / worlds);
}

/** Dokładny odsetek alarmów przy niezależnych odpowiedziach (wielkość grupy 1): test dokładny jest dyskretny, więc poniżej 5%. */
export function exactAlarmRate(n: number): number {
  let r = 0;
  for (let k = 0; k <= n; k++) if (signP(k, n) < ALPHA) r += binomialPmf(k, n, HALF);
  return r;
}

// ───────────────────────────── pułapka 2: remisy ─────────────────────────────

export const TIE_VALUES = [0, 4, 10, 20, 36, 60];
