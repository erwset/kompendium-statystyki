/**
 * Lekcja 8.G4 „Test Manna–Kendalla” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: 16 tygodniowych median czasu ładowania Tarasu (stałe ze specyfikacji, awaria w tygodniu 3).
 * Od ziarna zależą tylko: szeregi pułapek, zadanie stałe 3 i piaskownica.
 */
import { median } from '../../stats/describe';
import { normalSf } from '../../stats/dist';
import { mannKendall, type TestResult } from '../../stats/htest';
import { simpleRegression } from '../../stats/models';
import type { Rng } from '../../stats/rng';
import { generateSeries } from '../../world';

export const WEEKS = [3.21, 3.3, 6.4, 3.28, 3.42, 3.37, 3.51, 3.46, 3.6, 3.55, 3.71, 3.66, 3.8, 3.77, 3.93, 3.88] as const;
export const N_WEEKS = WEEKS.length;
/** Indeks tygodnia z awarią serwera zasobów (tydzień 3). */
export const OUTAGE = 2;
export const OUTAGE_WEEK = OUTAGE + 1;
export const ALPHA = 0.05;
export const RESAMPLES = 10_000;
export const DIGITS_S = 2; // sekundy w danych
export const DIGITS_SLOPE = 3; // s na tydzień
export const DIGITS_P = 4;
/** Przykładowe zaokrąglenie median (remisy). */
export const ROUND_STEP = 0.1;

export interface Data {
  x: number[];
}

export const lessonData = (): Data => ({ x: [...WEEKS] });
export const mk = (d: Data): TestResult => mannKendall(d.x);

// ───────────────────────────── pary ─────────────────────────────

export interface Pair {
  i: number;
  j: number;
  /** +1 późniejszy większy, −1 późniejszy mniejszy, 0 remis. */
  sign: number;
  slope: number;
}

/** Wszystkie pary (wcześniejszy i, późniejszy j) w kolejności: i rosnąco, potem j rosnąco. */
export function pairsOf(xs: readonly number[]): Pair[] {
  const out: Pair[] = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) out.push({ i, j, sign: Math.sign(xs[j] - xs[i]), slope: (xs[j] - xs[i]) / (j - i) });
  return out;
}

export interface MkStats {
  n: number;
  up: number;
  down: number;
  S: number;
  /** Wariancja S z poprawką na remisy. */
  variance: number;
  sd: number;
  z: number;
  p: number;
}

/** Szybki Mann–Kendall (bez nachyleń): pary, S, wariancja z poprawką na remisy, z z poprawką „∓ 1”, p dwustronnie. */
export function mkStats(xs: ArrayLike<number>): MkStats {
  const n = xs.length;
  let up = 0;
  let down = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i];
    for (let j = i + 1; j < n; j++) {
      if (xs[j] > a) up++;
      else if (xs[j] < a) down++;
    }
  }
  const sorted = Float64Array.from(xs).sort();
  let tie = 0;
  for (let i = 0; i < n; ) {
    let k = i + 1;
    while (k < n && sorted[k] === sorted[i]) k++;
    const t = k - i;
    tie += t * (t - 1) * (2 * t + 5);
    i = k;
  }
  const S = up - down;
  const variance = (n * (n - 1) * (2 * n + 5) - tie) / 18;
  const sd = Math.sqrt(variance);
  const z = sd > 0 ? (S > 0 ? (S - 1) / sd : S < 0 ? (S + 1) / sd : 0) : 0;
  const p = sd > 0 ? Math.min(1, 2 * normalSf(Math.abs(z))) : 1;
  return { n, up, down, S, variance, sd, z, p };
}

/** Nachylenie Sena (mediana nachyleń par) i przesunięcie jak w scipy.theilslopes: mediana(y) − nachylenie × mediana(tydzień). */
export function senLine(xs: readonly number[]): { slope: number; intercept: number } {
  const slope = median(pairsOf(xs).map((p) => p.slope));
  const weeks = xs.map((_, i) => i + 1);
  return { slope, intercept: median([...xs]) - slope * median(weeks) };
}

/** Linia trendu z arkusza (prosta najmniejszych kwadratów) na tygodniach 1…n; `skip` — indeks pominięty. */
export function sheetLine(xs: readonly number[], skip: number | null = null): { slope: number; intercept: number; p: number } {
  const w: number[] = [];
  const v: number[] = [];
  xs.forEach((x, i) => {
    if (i !== skip) {
      w.push(i + 1);
      v.push(x);
    }
  });
  const r = simpleRegression(w, v);
  return { slope: r.slope, intercept: r.intercept, p: r.pSlope };
}

/** Jedno tasowanie kolejności tygodni → S. */
export function shuffleDraw(xs: readonly number[]): (rng: Rng) => number {
  const buf = new Float64Array(xs.length);
  return (rng) => {
    buf.set(xs);
    for (let i = buf.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const t = buf[i];
      buf[i] = buf[j];
      buf[j] = t;
    }
    let S = 0;
    for (let i = 0; i < buf.length; i++) for (let j = i + 1; j < buf.length; j++) S += Math.sign(buf[j] - buf[i]);
    return S;
  };
}

/** Predykcja „ile par w dół dokłada awaria”: prawda = liczba tygodni po awarii; nazwana pomyłka 1 zawsze „daleko”. */
export const OUTAGE_DOWN = N_WEEKS - 1 - OUTAGE;
export function countVerdict(a: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (a === truth) return 'trafione';
  if (a === 1) return 'daleko';
  return Math.abs(a - truth) <= 1 ? 'blisko' : 'daleko';
}

// ───────────────────────────── szeregi z ziarna (pułapki, piaskownica) ─────────────────────────────

export const TRAP_N = 16;
export const TRAP_LEVEL = 3.3;
export const TRAP_NOISE = 0.05;
export const JUMP = 0.3;
export const JUMP_AFTER = 8;
export const HUMP = 0.4;
export const STREAM_TRAP1 = 21;
export const STREAM_TRAP2 = 22;

export type Shape = 'wzrost' | 'skok' | 'garb' | 'plasko';

export interface SeriesSettings {
  n: number;
  level: number;
  /** Wzrost: o tyle na krok; skok: łączna zmiana = trend × (n − 1); garb: w górę i w dół z tym tempem. */
  trend: number;
  noise: number;
  memory: number;
  spikes: number;
  spikeSize: number;
  shape: Shape;
  round: boolean;
}

/** Szereg ze świata Stacji (generateSeries: punkty jako tygodnie, bez rytmu tygodniowego) w zadanym kształcie. */
export function drawSeries(s: SeriesSettings, rng: Rng, jumpAt: number = Math.floor(s.n / 2)): number[] {
  const total = s.trend * (s.n - 1);
  const g = generateSeries(
    {
      points: s.n,
      level: s.level,
      weeklyAmplitude: 0,
      trendPerDay: s.shape === 'wzrost' ? s.trend : 0,
      noiseSd: s.noise,
      noiseAutocorrelation: s.memory,
      stepAt: s.shape === 'skok' ? jumpAt : null,
      stepSize: s.shape === 'skok' ? total : 0,
      spikeCount: s.spikes,
      spikeSize: s.spikeSize,
    },
    rng,
  );
  return Array.from(g.value, (v, t) => {
    const hump = s.shape === 'garb' ? s.trend * Math.min(t, s.n - 1 - t) : 0;
    const y = v + hump;
    return s.round ? Math.round(y / ROUND_STEP) * ROUND_STEP : y;
  });
}

/** Pułapka 1: 16 tygodni, jeden skok po 8. tygodniu albo równy wzrost o tę samą łączną zmianę (te same liczby losowe). */
export function trapJump(rng: Rng, jump: boolean): number[] {
  const n = TRAP_N;
  return drawSeries({ n, level: TRAP_LEVEL, trend: JUMP / (n - 1), noise: TRAP_NOISE, memory: 0, spikes: 0, spikeSize: 0, shape: jump ? 'skok' : 'wzrost', round: false }, rng, JUMP_AFTER);
}

/** Pułapka 2: 16 tygodni, garb (wzrost przez 8 tygodni i spadek przez 8, o HUMP) albo stały poziom. */
export function trapHump(rng: Rng, hump: boolean): number[] {
  const n = TRAP_N;
  return drawSeries({ n, level: TRAP_LEVEL, trend: HUMP / (n / 2 - 1), noise: TRAP_NOISE, memory: 0, spikes: 0, spikeSize: 0, shape: hump ? 'garb' : 'plasko', round: false }, rng);
}

// ───────────────────────────── zadanie stałe 3: szum z pamięcią ─────────────────────────────

export const PHI_VALUES = [0, 0.3, 0.5, 0.7, 0.9];
export const AR_DAYS = 30;
export const AR_WORLDS = 3000; // przy φ = 0,5 odsetek ok. 23% wobec progu 20%: ok. 4 błędy standardowe zapasu
export const AR_THRESHOLD = 0.2;
export const AR_BLOCK = 5;
export const STREAM_AR = 31;

/** Szeregi 30 dni bez trendu z szumem AR(1) (te same liczby losowe dla każdego φ): odsetek alarmów na dniach i na średnich bloków. */
export function arWorlds(rng: Rng, worlds = AR_WORLDS): { alarm: number[]; block: number[] } {
  const z = new Float64Array(AR_DAYS);
  const x = new Float64Array(AR_DAYS);
  const b = new Float64Array(AR_DAYS / AR_BLOCK);
  const alarm = PHI_VALUES.map(() => 0);
  const block = PHI_VALUES.map(() => 0);
  for (let w = 0; w < worlds; w++) {
    for (let t = 0; t < AR_DAYS; t++) z[t] = rng.normal();
    PHI_VALUES.forEach((phi, k) => {
      const keep = Math.sqrt(1 - phi * phi);
      for (let t = 0; t < AR_DAYS; t++) x[t] = t === 0 ? z[0] : phi * x[t - 1] + keep * z[t];
      if (mkStats(x).p < ALPHA) alarm[k]++;
      for (let q = 0; q < b.length; q++) {
        let s = 0;
        for (let t = 0; t < AR_BLOCK; t++) s += x[q * AR_BLOCK + t];
        b[q] = s / AR_BLOCK;
      }
      if (mkStats(b).p < ALPHA) block[k]++;
    });
  }
  return { alarm: alarm.map((c) => c / worlds), block: block.map((c) => c / worlds) };
}
