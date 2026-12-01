/**
 * Lekcja 8.B4 „Test t Studenta” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane: 40 + 25 sesji Areny z generateBeforeAfter (świat 7.1), w każdej grupie liniowo przeskalowane do dokładnych liczb
 * ze specyfikacji — od ziarna zależy tylko układ klocków, nie liczby kroków.
 * Światy bez efektu (odsetek fałszywych alarmów, moc): szybki rachunek obu testów na surowych liczbach, bez klas.
 */
import { tQuantile } from '../../stats/dist';
import { pValueT, studentTTest, welchTTest, type TestResult } from '../../stats/htest';
import { Rng } from '../../stats/rng';
import { generateBeforeAfter, groupFrameMs } from '../../world';

export const N_BEFORE = 40;
export const N_AFTER = 25;
export const MEAN_BEFORE = 20.9;
export const SD_BEFORE = 3;
export const MEAN_AFTER = 18.5;
export const SD_AFTER = 6;
export const EFFECT = Math.round((MEAN_AFTER - MEAN_BEFORE) * 10) / 10;
export const BUILD = '1.5';
export const ALPHA = 0.05;
export const LEVEL = 0.95;
export const RESAMPLES = 10_000;
export const STREAM_DATA = 1;

export interface Data {
  before: number[];
  after: number[];
}

/** Przeskalowanie grupy do dokładnej średniej i odchylenia (dzielnik n − 1). */
export function rescale(xs: ArrayLike<number>, targetMean: number, targetSd: number): number[] {
  const n = xs.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  const s = Math.sqrt(ss / (n - 1));
  return Array.from(xs, (x) => targetMean + ((x - m) * targetSd) / s);
}

export function lessonData(rng: Rng): Data {
  const raw = generateBeforeAfter({ sessionsPerGroup: N_BEFORE }, rng);
  return {
    before: rescale(groupFrameMs(raw, 0), MEAN_BEFORE, SD_BEFORE),
    after: rescale(groupFrameMs(raw, 1).slice(0, N_AFTER), MEAN_AFTER, SD_AFTER),
  };
}

export const student = (d: Data): TestResult => studentTTest(d.before, d.after);
export const welch = (d: Data): TestResult => welchTTest(d.before, d.after);

export const meanOf = (xs: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  return m / xs.length;
};

/** Szybkie t Studenta (b − a) do tasowań. */
export function studentT(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const na = a.length;
  const nb = b.length;
  const ma = meanOf(a);
  const mb = meanOf(b);
  let ss = 0;
  for (let i = 0; i < na; i++) ss += (a[i] - ma) ** 2;
  for (let i = 0; i < nb; i++) ss += (b[i] - mb) ** 2;
  return (mb - ma) / Math.sqrt((ss / (na + nb - 2)) * (1 / na + 1 / nb));
}

// ───────────────────────────── liczby kroków ─────────────────────────────

export interface Nums {
  nA: number;
  nB: number;
  meanA: number;
  meanB: number;
  diff: number;
  varA: number;
  varB: number;
  pooledVar: number;
  pooledSd: number;
  seS: number;
  seW: number;
  tS: number;
  tW: number;
  dfS: number;
  dfW: number;
  pS: number;
  pW: number;
  ciS: [number, number];
  ciW: [number, number];
  d: number;
}

function stepVal(r: TestResult, key: string): number {
  const s = r.steps.find((x) => x.key === key);
  if (!s || typeof s.value !== 'number') throw new Error(`8.B4: brak kroku „${key}” w wyniku „${r.name}”`);
  return s.value;
}

const NUMS = new WeakMap<Data, Nums>();
/** Wszystkie liczby kroków z dwóch testów na tych danych (pamięć podręczna na obiekt danych). */
export function numsOf(data: Data): Nums {
  let n = NUMS.get(data);
  if (!n) {
    const s = student(data);
    const w = welch(data);
    const pooledVar = stepVal(s, 'pooledVariance');
    n = {
      nA: data.before.length,
      nB: data.after.length,
      meanA: stepVal(s, 'meanA'),
      meanB: stepVal(s, 'meanB'),
      diff: stepVal(s, 'difference'),
      varA: stepVal(s, 'varianceA'),
      varB: stepVal(s, 'varianceB'),
      pooledVar,
      pooledSd: Math.sqrt(pooledVar),
      seS: stepVal(s, 'standardError'),
      seW: stepVal(w, 'standardError'),
      tS: s.statistic,
      tW: w.statistic,
      dfS: s.df ?? NaN,
      dfW: w.df ?? NaN,
      pS: s.pValue,
      pW: w.pValue,
      ciS: [s.ci!.lower, s.ci!.upper],
      ciW: [w.ci!.lower, w.ci!.upper],
      d: s.effects[0]?.value ?? NaN,
    };
    NUMS.set(data, n);
  }
  return n;
}

/** Oba testy z samych podsumowań (liczebności, odchylenia, różnica) — do przykładów bez własnych danych. */
export function fromSummary(n1: number, sd1: number, n2: number, sd2: number, diff: number) {
  const pooled = ((n1 - 1) * sd1 ** 2 + (n2 - 1) * sd2 ** 2) / (n1 + n2 - 2);
  const seS = Math.sqrt(pooled * (1 / n1 + 1 / n2));
  const a = sd1 ** 2 / n1;
  const b = sd2 ** 2 / n2;
  const seW = Math.sqrt(a + b);
  const dfS = n1 + n2 - 2;
  const dfW = (a + b) ** 2 / ((a * a) / (n1 - 1) + (b * b) / (n2 - 1));
  const tS = diff / seS;
  const tW = diff / seW;
  return { pooled, seS, seW, dfS, dfW, tS, tW, pS: pValueT(tS, dfS, 'two-sided'), pW: pValueT(tW, dfW, 'two-sided'), varTermA: a, varTermB: b };
}

// ───────────────────────────── światy bez efektu (i z efektem) ─────────────────────────────

export interface WorldCfg {
  n1: number;
  sd1: number;
  n2: number;
  sd2: number;
  /** Prawdziwa różnica średnich (po − przed). */
  effect: number;
}

/** Bity wyniku jednego świata. */
export const BIT = { student: 1, welch: 2, detect: 4, twoStage: 8 } as const;

const CRIT = new Map<number, number>();
/** Granica dwustronna 5% rozkładu t; stopnie zaokrąglone do 0,05 (pamięć podręczna — tysiące światów). */
function crit(df: number): number {
  const key = Math.round(df * 20) / 20;
  let c = CRIT.get(key);
  if (c === undefined) {
    c = tQuantile(1 - ALPHA / 2, Math.max(key, 1));
    CRIT.set(key, c);
  }
  return c;
}

export interface Scratch {
  x: Float64Array;
  y: Float64Array;
  zx: Float64Array;
  zy: Float64Array;
}
export const makeScratch = (n1: number, n2: number): Scratch => ({ x: new Float64Array(n1), y: new Float64Array(n2), zx: new Float64Array(n1), zy: new Float64Array(n2) });

function mv(xs: Float64Array): [number, number] {
  const n = xs.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - m) ** 2;
  return [m, ss / (n - 1)];
}

function medianInPlace(xs: Float64Array, tmp: Float64Array): number {
  tmp.set(xs);
  tmp.sort();
  const n = tmp.length;
  return (tmp[(n - 1) >> 1] + tmp[n >> 1]) / 2;
}

/** Wynik jednego świata (dane w s.x, s.y): które testy alarmują; z `bf` także wstępny test rozrzutów (środek = mediana) i procedura dwuetapowa. */
export function masksOf(s: Scratch, bf: boolean): number {
  const n1 = s.x.length;
  const n2 = s.y.length;
  const [m1, v1] = mv(s.x);
  const [m2, v2] = mv(s.y);
  const diff = m2 - m1;
  const pooled = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2);
  const alarmS = Math.abs(diff / Math.sqrt(pooled * (1 / n1 + 1 / n2))) > crit(n1 + n2 - 2);
  const a = v1 / n1;
  const b = v2 / n2;
  const alarmW = Math.abs(diff / Math.sqrt(a + b)) > crit((a + b) ** 2 / ((a * a) / (n1 - 1) + (b * b) / (n2 - 1)));
  let mask = (alarmS ? BIT.student : 0) | (alarmW ? BIT.welch : 0);
  if (bf) {
    const c1 = medianInPlace(s.x, s.zx);
    const c2 = medianInPlace(s.y, s.zy);
    for (let i = 0; i < n1; i++) s.zx[i] = Math.abs(s.x[i] - c1);
    for (let i = 0; i < n2; i++) s.zy[i] = Math.abs(s.y[i] - c2);
    const [zm1, zv1] = mv(s.zx);
    const [zm2, zv2] = mv(s.zy);
    const zp = ((n1 - 1) * zv1 + (n2 - 1) * zv2) / (n1 + n2 - 2);
    const detect = Math.abs((zm2 - zm1) / Math.sqrt(zp * (1 / n1 + 1 / n2))) > crit(n1 + n2 - 2);
    if (detect) mask |= BIT.detect;
    if (detect ? alarmW : alarmS) mask |= BIT.twoStage;
  }
  return mask;
}

/** `worlds` światów o ustawieniach `cfg`: maska wyniku każdego (losowość tylko z rng). */
export function drawMasks(cfg: WorldCfg, rng: Rng, worlds: number, bf = false): Uint8Array {
  const out = new Uint8Array(worlds);
  const s = makeScratch(cfg.n1, cfg.n2);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < cfg.n1; i++) s.x[i] = cfg.sd1 * rng.normal();
    for (let i = 0; i < cfg.n2; i++) s.y[i] = cfg.effect + cfg.sd2 * rng.normal();
    out[w] = masksOf(s, bf);
  }
  return out;
}

/** Ile z pierwszych k światów ma ustawiony bit. */
export function countBit(masks: Uint8Array, bit: number, k: number = masks.length): number {
  let c = 0;
  const m = Math.min(k, masks.length);
  for (let i = 0; i < m; i++) if (masks[i] & bit) c++;
  return c;
}
export const rateBit = (masks: Uint8Array, bit: number, k: number = masks.length): number => (k <= 0 ? 0 : countBit(masks, bit, k) / Math.min(k, masks.length));

/** Stałe układy do tekstów kroków i pułapek (jeden strumień na układ — liczby niezależne od ziarna lekcji). */
export type FixedKey = 'glowny' | 'zamiana' | 'rowne' | 'glownyMoc' | 'zamianaMoc' | 'mocMale' | 'mocDuze' | 'pulapka' | 'notatka';
export const FIXED: Record<FixedKey, { cfg: WorldCfg; worlds: number; bf: boolean; stream: number }> = {
  glowny: { cfg: { n1: N_BEFORE, sd1: SD_BEFORE, n2: N_AFTER, sd2: SD_AFTER, effect: 0 }, worlds: 5000, bf: false, stream: 1 },
  zamiana: { cfg: { n1: N_AFTER, sd1: SD_BEFORE, n2: N_BEFORE, sd2: SD_AFTER, effect: 0 }, worlds: 5000, bf: false, stream: 2 },
  rowne: { cfg: { n1: N_BEFORE, sd1: SD_BEFORE, n2: N_BEFORE, sd2: SD_AFTER, effect: 0 }, worlds: 5000, bf: false, stream: 3 },
  glownyMoc: { cfg: { n1: N_BEFORE, sd1: SD_BEFORE, n2: N_AFTER, sd2: SD_AFTER, effect: EFFECT }, worlds: 5000, bf: false, stream: 4 },
  zamianaMoc: { cfg: { n1: N_AFTER, sd1: SD_BEFORE, n2: N_BEFORE, sd2: SD_AFTER, effect: EFFECT }, worlds: 5000, bf: false, stream: 5 },
  mocMale: { cfg: { n1: 8, sd1: SD_BEFORE, n2: 8, sd2: SD_BEFORE, effect: -3 }, worlds: 5000, bf: false, stream: 6 },
  mocDuze: { cfg: { n1: N_BEFORE, sd1: SD_BEFORE, n2: N_BEFORE, sd2: SD_BEFORE, effect: -1.8 }, worlds: 5000, bf: false, stream: 7 },
  pulapka: { cfg: { n1: N_BEFORE, sd1: SD_BEFORE, n2: N_AFTER, sd2: 4.5, effect: 0 }, worlds: 10_000, bf: true, stream: 8 },
  notatka: { cfg: { n1: 120, sd1: 2.5, n2: 30, sd2: 5, effect: 0 }, worlds: 5000, bf: false, stream: 9 },
};
const FIXED_SEED = 19;
const FIXED_MEMO = new Map<FixedKey, Uint8Array>();
export function fixedWorlds(key: FixedKey): Uint8Array {
  let m = FIXED_MEMO.get(key);
  if (!m) {
    const f = FIXED[key];
    m = drawMasks(f.cfg, new Rng(FIXED_SEED, f.stream), f.worlds, f.bf);
    FIXED_MEMO.set(key, m);
  }
  return m;
}

// ───────────────────────────── zadanie stałe 3: stosunek rozrzutów ─────────────────────────────

export const Z3_N_BEFORE = 40;
export const Z3_N_AFTER = 10;
export const Z3_RATIOS = [1, 1.5, 2, 3];
export const Z3_WORLDS = 6000;
export const Z3_THRESHOLD = 0.15;

/** Odsetki alarmów Studenta i Welcha przy każdym stosunku rozrzutów (wspólne liczby losowe), świat bez efektu. */
export function ratioRates(rng: Rng, worlds: number = Z3_WORLDS): { student: number[]; welch: number[] } {
  const z1 = new Float64Array(Z3_N_BEFORE);
  const z2 = new Float64Array(Z3_N_AFTER);
  const scratch = Z3_RATIOS.map(() => makeScratch(Z3_N_BEFORE, Z3_N_AFTER));
  const student = Z3_RATIOS.map(() => 0);
  const welchCount = Z3_RATIOS.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < Z3_N_BEFORE; i++) z1[i] = rng.normal();
    for (let i = 0; i < Z3_N_AFTER; i++) z2[i] = rng.normal();
    Z3_RATIOS.forEach((r, k) => {
      const s = scratch[k];
      for (let i = 0; i < Z3_N_BEFORE; i++) s.x[i] = SD_BEFORE * z1[i];
      for (let i = 0; i < Z3_N_AFTER; i++) s.y[i] = SD_BEFORE * r * z2[i];
      const m = masksOf(s, false);
      if (m & BIT.student) student[k]++;
      if (m & BIT.welch) welchCount[k]++;
    });
  }
  return { student: student.map((c) => c / worlds), welch: welchCount.map((c) => c / worlds) };
}

/** Ocena odgadnięcia odsetka (punkty procentowe); nazwana pomyłka — „tyle co zwykle, 5%” — nigdy nie jest „blisko”. */
export function guessVerdict(guessPct: number, truthPct: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(guessPct - ALPHA * 100) <= 0.5 && Math.abs(truthPct - ALPHA * 100) > 1.5) return 'daleko';
  const d = Math.abs(guessPct - truthPct);
  return d <= 1.5 ? 'trafione' : d <= 3 ? 'blisko' : 'daleko';
}
