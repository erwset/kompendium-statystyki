/**
 * Lekcja 8.F1 „Test korelacji Pearsona” — stałe i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: 12 stałych sesji Areny (obiekty w kadrze w setkach × średni czas klatki). Od ziarna zależą tylko
 * tasowania (krok 2 i symulacja szablonu), akcje piaskownicy i światy zadania 3.
 */
import { tPdf, tQuantile, tSf, normalQuantile } from '../../stats/dist';
import { pearson, ranks } from '../../stats/describe';
import { pearsonTest, type TestResult } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { generateRelatedPair, type PairShape } from '../../world';

export const X_OBJ = [2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11] as const;
export const Y_MS = [18, 21, 15, 19, 19, 19, 22, 23, 20, 19, 23, 22] as const;
export const N = X_OBJ.length;
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const Z95 = normalQuantile((1 + LEVEL) / 2);
export const RESAMPLES = 10_000;
export const STREAM_PERM = 2;
export const STREAM_SANDBOX = 3;
export const STREAM_WORLDS = 4;
export const STREAM_TRAP = 5;
export const STREAM_BOT = 6;

export interface Data {
  x: number[];
  y: number[];
}

export const lessonData = (): Data => ({ x: [...X_OBJ], y: [...Y_MS] });
export const pearsonOf = (d: Data): TestResult => pearsonTest(d.x, d.y);

export interface Sums {
  n: number;
  sumX: number;
  sumY: number;
  meanX: number;
  meanY: number;
  sxy: number;
  sxx: number;
  syy: number;
}

/** Sumy do wzoru słownego r: suma iloczynów odchyleń, sumy kwadratów odchyleń. */
export function sumsOf(x: ArrayLike<number>, y: ArrayLike<number>): Sums {
  const n = x.length;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += x[i];
    sumY += y[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - meanX) * (y[i] - meanY);
    sxx += (x[i] - meanX) ** 2;
    syy += (y[i] - meanY) ** 2;
  }
  return { n, sumX, sumY, meanX, meanY, sxy, sxx, syy };
}

/** Jedno tasowanie kolumny y: korelacja x z przetasowanym y (bez stanu między wywołaniami — kopia y za każdym razem). */
export function shuffleDraw(d: Data, rng: Rng): number {
  const y = d.y.slice();
  for (let i = y.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const t = y[i];
    y[i] = y[j];
    y[j] = t;
  }
  return pearson(d.x, y);
}

/** Losowa kolejność 0…n − 1 (krok 2: który czas klatki trafia do której sesji). */
export function permutation(n: number, rng: Rng): number[] {
  const p = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  return p;
}

/** t z korelacji: r × pierwiastek((n − 2) / (1 − r²)). */
export const tOfR = (r: number, n: number): number => r * Math.sqrt((n - 2) / (1 - r * r));
/** Dwustronna wartość p ze wzoru t. */
export const pOfR = (r: number, n: number): number => Math.min(1, 2 * tSf(Math.abs(tOfR(r, n)), n - 2));
/** Graniczne t (5%, dwustronnie) dla n − 2 stopni. */
export const tCrit = (n: number): number => tQuantile(1 - ALPHA / 2, n - 2);
/** Granica 5% dla |r|: graniczne t / pierwiastek(graniczne t² + (n − 2)). */
export function rCrit(n: number): number {
  const t = tCrit(n);
  return t / Math.sqrt(t * t + n - 2);
}
/** Rozrzut korelacji z tasowań: 1 / pierwiastek(n − 1) (dokładnie — wariancja r po wszystkich tasowaniach to 1 / (n − 1)). */
export const shuffleSpread = (n: number): number => 1 / Math.sqrt(n - 1);

/** Gęstość r w świecie bez związku (n par, wartości dzwonowe): gęstość t przeniesiona na skalę r. */
export function rNullPdf(r: number, n: number): number {
  if (Math.abs(r) >= 1) return 0;
  const df = n - 2;
  const q = 1 - r * r;
  return (tPdf(r * Math.sqrt(df / q), df) * Math.sqrt(df)) / q ** 1.5;
}

export interface Fisher {
  z: number;
  se: number;
  margin: number;
  zLo: number;
  zHi: number;
  lo: number;
  hi: number;
}

/** Przedział Fishera: z = atanh(r), błąd = 1 / pierwiastek(n − 3), z ± 1,96 × błąd, powrót przez tanh. */
export function fisherOf(r: number, n: number): Fisher {
  const z = Math.atanh(r);
  const se = 1 / Math.sqrt(n - 3);
  const margin = Z95 * se;
  return { z, se, margin, zLo: z - margin, zHi: z + margin, lo: Math.tanh(z - margin), hi: Math.tanh(z + margin) };
}

// ───────────────────────────── piaskownica: pary ze świata Stacji ─────────────────────────────

export const PAIR = { xMean: 6.5, xSd: 2, yMean: 20, ySd: 2.3 } as const;

export interface PairSettings {
  strength: number;
  n: number;
  shape: PairShape;
  bot: number;
}

/** n par z generateRelatedPair (tylko dodatnia liczba obiektów) + ewentualna sesja-bot o `bot` odchyleń w obu kolumnach. */
export function drawPairs(s: PairSettings, rng: Rng): Data {
  const x: number[] = [];
  const y: number[] = [];
  while (x.length < s.n) {
    const p = generateRelatedPair({ n: s.n - x.length, shape: s.shape, strength: s.strength, ...PAIR }, rng);
    for (let i = 0; i < p.x.length; i++) if (p.x[i] > 0) {
      x.push(p.x[i]);
      y.push(p.y[i]);
    }
  }
  if (s.bot > 0) {
    x.push(PAIR.xMean + s.bot * PAIR.xSd);
    y.push(PAIR.yMean + s.bot * PAIR.ySd);
  }
  return { x, y };
}

// ───────────────────────────── zadanie 3: sesja-bot ─────────────────────────────

export const BOT_N = 30;
export const BOT_K = [0, 2, 3, 4, 5, 6];
export const BOT_WORLDS = 2000;
export const BOT_THRESHOLD = 0.4;
export const BOT_ANSWER = 4;
export const BOT_X = { mean: 500, sd: 100 } as const;
export const BOT_Y = { mean: 20, sd: 4 } as const;

/**
 * Światy bez związku: BOT_N sesji (obiekty i czas klatki niezależne) + jedna sesja-bot przesunięta o k odchyleń w obu kolumnach.
 * Dla każdego k z BOT_K — na tych samych liczbach losowych — odsetek alarmów Pearsona i Spearmana (|r| powyżej granicy 5%).
 */
export function botRates(rng: Rng, worlds = BOT_WORLDS): { pearson: number[]; spearman: number[] } {
  const n = BOT_N + 1;
  const crit = rCrit(n);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const hitP = BOT_K.map(() => 0);
  const hitS = BOT_K.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < BOT_N; i++) {
      x[i] = rng.normal(BOT_X.mean, BOT_X.sd);
      y[i] = rng.normal(BOT_Y.mean, BOT_Y.sd);
    }
    BOT_K.forEach((k, j) => {
      x[BOT_N] = BOT_X.mean + k * BOT_X.sd;
      y[BOT_N] = BOT_Y.mean + k * BOT_Y.sd;
      if (Math.abs(pearson(x, y)) > crit) hitP[j]++;
      if (Math.abs(pearson(ranks(x), ranks(y))) > crit) hitS[j]++;
    });
  }
  return { pearson: hitP.map((h) => h / worlds), spearman: hitS.map((h) => h / worlds) };
}

const BOT_MEMO = new Map<number, { pearson: number[]; spearman: number[] }>();
/** Odsetki zadania 3 dla ziarna (pamięć podręczna — Pearson i Spearman z jednego przebiegu). */
export function botRatesFor(seed: number, rng: () => Rng): { pearson: number[]; spearman: number[] } {
  let r = BOT_MEMO.get(seed);
  if (!r) {
    r = botRates(rng());
    BOT_MEMO.set(seed, r);
  }
  return r;
}

// ───────────────────────────── pułapki ─────────────────────────────

/** Pułapka 1: cała baza — BIG_N sesji z korelacją dokładnie BIG_R. */
export const BIG_N = 5000;
export const BIG_R = 0.05;

/** BIG_N par: x z dzwonu (dodatnie), y zbudowane tak, żeby korelacja wynosiła dokładnie BIG_R. */
export function bigBase(rng: Rng): Data {
  const x: number[] = [];
  while (x.length < BIG_N) {
    const v = rng.normal(PAIR.xMean, PAIR.xSd);
    if (v > 0) x.push(v);
  }
  const e = x.map(() => rng.normal());
  const s = sumsOf(x, e);
  const b = s.sxy / s.sxx;
  const res = e.map((v, i) => v - s.meanY - b * (x[i] - s.meanX));
  const sr = Math.sqrt(res.reduce((a, v) => a + v * v, 0) / BIG_N);
  const sx = Math.sqrt(s.sxx / BIG_N);
  const rest = Math.sqrt(1 - BIG_R * BIG_R);
  const y = x.map((v, i) => PAIR.yMean + PAIR.ySd * (BIG_R * ((v - s.meanX) / sx) + rest * (res[i] / sr)));
  return { x, y };
}

/** Pułapka 2: 25 sesji QA wzdłuż Tunelu (zestaw z 8.F3): pozycja co 4 m, czas klatki z garbem w środku. */
export const TUNNEL_X = Array.from({ length: 25 }, (_, i) => 2 + 4 * i);
export const TUNNEL_Y = [16.9, 15.7, 15.6, 15.2, 15.4, 19.1, 17.5, 18.3, 19.9, 20.4, 20.3, 20.9, 22.4, 21.2, 21.9, 19.7, 18.3, 18.0, 16.7, 16.8, 14.6, 15.8, 17.3, 15.7, 17.6];

/** Pułapka 3: ukryta klasa sprzętu — czas klatki zależy tylko od klasy (Arena: 25 / 20 / 16 ms), liczba obiektów od trybu gry. */
export const HW_PER_CLASS = 20;
export const HW_FRAME = [25, 20, 16];
export const HW_OBJ = [8, 6.5, 5];
export const HW_SD = { obj: 1, frame: 1.5 } as const;

export interface HwData extends Data {
  hw: number[];
}

/** Sesje trzech klas sprzętu (0 słaby, 1 średni, 2 mocny). `linked` — tryb z dużą liczbą obiektów częściej na słabym sprzęcie. */
export function hardwareWorld(rng: Rng, linked: boolean): HwData {
  const x: number[] = [];
  const y: number[] = [];
  const hw: number[] = [];
  for (let c = 0; c < 3; c++) for (let i = 0; i < HW_PER_CLASS; i++) {
    hw.push(c);
    x.push(Math.max(0.2, rng.normal(linked ? HW_OBJ[c] : HW_OBJ[1], HW_SD.obj)));
    y.push(rng.normal(HW_FRAME[c], HW_SD.frame));
  }
  return { x, y, hw };
}
