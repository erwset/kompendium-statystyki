/**
 * Lekcja 5.13 — model (bez tekstów): kąt karuzeli, próbki, odtworzenie najkrótszą drogą,
 * czas klatki z rytmem doczytu, zapis punktowy i zagregowany, migotanie co 3 klatki (pułapka 2).
 */
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';

// ───────────────────────────── karuzela ─────────────────────────────

/** Częstotliwość karuzeli w grze (obroty na sekundę, w prawo). */
export const FREQ = 0.9;
export const TURN = 360;
/** Odstępy zapisu z kroków. */
export const DT_ASKED = 1;
export const DT_FREEZE = 1 / FREQ;
export const DT_TASK = 0.8;
export const DT_GOOD = 0.5;
/** Granica z reguły Nyquista: 1 / (2 × częstotliwość). */
export const limitOf = (f: number): number => 1 / (2 * f);
export const DT_LIMIT = limitOf(FREQ);
/** Suwak odstępu w krokach i w zadaniu 1 (setne sekundy). */
export const DT_SLIDER = { min: 0.1, max: 2, step: 0.01, default: 1 } as const;
/** Najrzadszy wierny zapis na suwaku: 90 × odstęp w setnych < 5 000 (liczone po całej siatce). */
export const HELIX_SECONDS = 10;
export const UNIT_PER_S = 0.5;
export const TRUTH_POINTS = 2000;
/** Drżenie zegara w pułapce 1 (s). */
export const TRAP_JITTER = 0.01;

export type JoinMode = 'shortest' | 'right';

export const STEP_ORDER = ['karuzela', 'zapis-1', 'helisa', 'zapis-stoi', 'regula', 'czas-klatki', 'zagregowany', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

const snap = (x: number): number => Math.round(x * 1e9) / 1e9;
export const hundredths = (dt: number): number => Math.round(dt * 100);

/** Obrót między próbkami (obroty) = częstotliwość × odstęp. */
export const revPerSample = (f: number, dt: number): number => snap(f * dt);

/** Pozorny obrót na próbkę (obroty): różnica do najbliższej całości (przy dokładnie pół obrotu — w lewo) albo „zawsze w prawo”. */
export function apparentRev(rev: number, mode: JoinMode = 'shortest'): number {
  const r = snap(rev);
  return snap(mode === 'right' ? r - Math.floor(r) : r - Math.round(r));
}
/** Pozorna częstotliwość (obroty/s; minus = w lewo). */
export const apparentFreq = (f: number, dt: number, mode: JoinMode = 'shortest'): number => apparentRev(revPerSample(f, dt), mode) / dt;
/** Czy odtworzenie wierne (ten sam kierunek i prędkość). */
export const faithful = (f: number, dt: number, mode: JoinMode = 'shortest'): boolean => {
  const r = revPerSample(f, dt);
  return mode === 'right' ? r < 1 : r < 0.5;
};
/** Nastawy suwaka (setne) i werdykt dla każdej — do zadania „najrzadszy wierny zapis”. */
export function sliderVerdicts(f: number = FREQ): { dt100: number; ok: boolean }[] {
  const out: { dt100: number; ok: boolean }[] = [];
  const f100 = Math.round(f * 100);
  for (let d = hundredths(DT_SLIDER.min); d <= hundredths(DT_SLIDER.max); d++) out.push({ dt100: d, ok: f100 * d < 5000 });
  return out;
}
export const rarestFaithful = (f: number = FREQ): number => Math.max(...sliderVerdicts(f).filter((v) => v.ok).map((v) => v.dt100)) / 100;

/** Kąt prawdziwy (stopnie, narastająco, w prawo). */
export const angleAt = (f: number, t: number): number => TURN * f * t;

/** Chwile zapisu od 0 do końca (z drżeniem zegara: każda chwila poza pierwszą przesunięta o ± drżenie). */
export function sampleTimes(dt: number, T: number = HELIX_SECONDS, jitter = 0, rng?: Rng): number[] {
  const out: number[] = [];
  for (let k = 0; k * dt <= T + 1e-9; k++) out.push(k === 0 || !rng || jitter === 0 ? k * dt : k * dt + jitter * (2 * rng.float() - 1));
  return out;
}

/** Narastający kąt odtworzenia (obroty) w chwilach zapisu: odtwarzacz łączy próbki najkrótszą drogą albo zawsze w prawo. */
export function replayTurns(f: number, times: readonly number[], mode: JoinMode = 'shortest'): number[] {
  const out: number[] = [];
  times.forEach((t, k) => {
    if (k === 0) return out.push(angleAt(f, t) / TURN);
    const step = apparentRev((angleAt(f, t) - angleAt(f, times[k - 1])) / TURN, mode);
    out.push(out[k - 1] + step);
  });
  return out;
}

/** Kąt odtworzenia (obroty) w chwili t: liniowo między próbkami; poza ostatnią — stoi na ostatniej. */
export function replayAt(t: number, times: readonly number[], turns: readonly number[]): number {
  if (t <= times[0]) return turns[0];
  for (let k = 1; k < times.length; k++) {
    if (t <= times[k]) return turns[k - 1] + ((turns[k] - turns[k - 1]) * (t - times[k - 1])) / (times[k] - times[k - 1]);
  }
  return turns[turns.length - 1];
}

/** Ile kroków odtworzenia idzie w prawo, ile w lewo. */
export function directionCounts(turns: readonly number[]): { right: number; left: number } {
  let right = 0, left = 0;
  for (let k = 1; k < turns.length; k++) (turns[k] - turns[k - 1] > 0 ? right++ : left++);
  return { right, left };
}

// ───────────────────────────── czas klatki z rytmem ─────────────────────────────

export const STREAM_NOISE = 1, STREAM_JITTER = 2;
export const FRAME_STEP = 0.02;
export const CHART_SECONDS = 24;
export const N_FRAMES = Math.round(CHART_SECONDS / FRAME_STEP) + 1;
export const BASE_MS = 18, PEAK_MS = 6, NOISE_MS = 0.5;
export const PERIOD = 2, DT_POINT = 1.5, DT_SYNC = 2;
/** Pozorna częstotliwość rytmu: różnica do najbliższej wielokrotności częstości próbkowania (Hz, bez znaku). */
export const aliasHz = (period: number, dt: number): number => {
  const f = 1 / period, fs = 1 / dt;
  return Math.abs(f - fs * Math.round(f / fs));
};

/** Kształt rytmu (0…1): szczyt doczytu z płaskim wierzchem (0,15 okresu w każdą stronę) i zboczem do 0,25 okresu. */
export function shape(t: number, period: number = PERIOD): number {
  const u = Math.abs(t - period * Math.round(t / period)) / period;
  return u <= 0.15 ? 1 : u < 0.25 ? (0.25 - u) / 0.1 : 0;
}

/** Szum każdej klatki (ms) — z ziarna, ten sam w krokach i w piaskownicy. */
export function drawNoise(env: Env): Float64Array {
  const r = env.rng(STREAM_NOISE);
  const out = new Float64Array(N_FRAMES);
  for (let i = 0; i < N_FRAMES; i++) out[i] = r.normal(0, NOISE_MS);
  return out;
}

/** Czas klatki = 18 ms + 6 ms × kształt rytmu + szum. */
export function frameValues(noise: Float64Array, period: number = PERIOD): Float64Array {
  const out = new Float64Array(N_FRAMES);
  for (let i = 0; i < N_FRAMES; i++) out[i] = BASE_MS + PEAK_MS * shape(i * FRAME_STEP, period) + noise[i];
  return out;
}

export interface Pt { t: number; v: number }
export interface Agg { t: number; mean: number; max: number }

/** Zapis punktowy: czas klatki w chwili zapisu (co odstęp, od pierwszego odstępu do końca wykresu). */
export function pointSamples(values: Float64Array, dt: number): Pt[] {
  const d = hundredths(dt), out: Pt[] = [];
  for (let k = 1; k * d <= CHART_SECONDS * 100; k++) {
    const i = Math.floor((k * d) / 2);
    out.push({ t: i * FRAME_STEP, v: values[i] });
  }
  return out;
}

/** Zapis zagregowany: średnia i maksimum z okien [k × odstęp, (k + 1) × odstęp), zapisane na końcu okna. */
export function windowAgg(values: Float64Array, dt: number): Agg[] {
  const d = hundredths(dt), out: Agg[] = [];
  for (let k = 0; (k + 1) * d <= CHART_SECONDS * 100; k++) {
    const a = Math.ceil((k * d) / 2), b = Math.ceil(((k + 1) * d) / 2);
    let s = 0, m = -Infinity;
    for (let i = a; i < b; i++) { s += values[i]; if (values[i] > m) m = values[i]; }
    out.push({ t: ((k + 1) * d) / 100, mean: s / (b - a), max: m });
  }
  return out;
}

export const rangeOf = (xs: readonly number[]): { lo: number; hi: number } => ({ lo: Math.min(...xs), hi: Math.max(...xs) });

// ───────────────────────────── pułapka 2: migotanie ─────────────────────────────

export const FLICKER_FPS = 58, FLICKER_EVERY = 3, FLICKER_BASE = 16.2, FLICKER_MS = 3, FLICKER_SECONDS = 6, FLICKER_DT = 0.5;
export const FLICKER_HZ = FLICKER_FPS / FLICKER_EVERY;
export const FLICKER_FRAMES = FLICKER_FPS * FLICKER_SECONDS;
export const FRAMES_PER_SAMPLE = Math.round(FLICKER_FPS * FLICKER_DT);
/** Najbliższa wielokrotność częstości zapisu do migotania (Hz). */
export const FLICKER_NEAREST = Math.round(FLICKER_HZ * FLICKER_DT) / FLICKER_DT;
export const flickerAlias = Math.abs(FLICKER_HZ - FLICKER_NEAREST);
export function flickerValues(): Float64Array {
  const out = new Float64Array(FLICKER_FRAMES + 1);
  for (let i = 0; i <= FLICKER_FRAMES; i++) out[i] = FLICKER_BASE + (i % FLICKER_EVERY === 0 ? FLICKER_MS : 0);
  return out;
}
export function flickerPoints(values: Float64Array): Pt[] {
  const out: Pt[] = [];
  for (let i = FRAMES_PER_SAMPLE; i <= FLICKER_FRAMES; i += FRAMES_PER_SAMPLE) out.push({ t: i / FLICKER_FPS, v: values[i] });
  return out;
}
export function flickerMeans(values: Float64Array): Pt[] {
  const out: Pt[] = [];
  for (let a = 0; a + FRAMES_PER_SAMPLE <= FLICKER_FRAMES; a += FRAMES_PER_SAMPLE) {
    let s = 0;
    for (let i = a; i < a + FRAMES_PER_SAMPLE; i++) s += values[i];
    out.push({ t: (a + FRAMES_PER_SAMPLE) / FLICKER_FPS, v: s / FRAMES_PER_SAMPLE });
  }
  return out;
}
