/**
 * Lekcja 5.4 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Log klatek jednej minuty w Arenie: 3 600 klatek numerowanych 1…3 600 (60 klatek na sekundę).
 *   czas klatki = tło 16 ms + szum (odchylenie 1 ms, z ziarna) + skok 12 ms w co 30. klatce (30, 60, …, 3 600).
 * Szum to standardowe liczby z dzwonu z generatora Stacji (drawStandardNormals) pomnożone przez odchylenie;
 * generator czasów klatek z src/world nie ma rytmu, więc rytm dokładamy tu (życzenie w raporcie).
 * Prawda bez szumu: 16 + 12 × 120 / 3 600 = 16,4 ms. Rachunki w tekstach liczymy bez szumu, scena pokazuje z szumem.
 *
 * Próbkowanie systematyczne: start r z 1…k, potem klatki r, r + k, r + 2k, … (numeracja od 1).
 * Średnie dla wszystkich startów daje systematicAllStarts z src/stats/sampling (tam start liczony od 0).
 *
 * Pułapka 2 i zadanie 4: tabela sesji, w której identyfikatory nadają na zmianę cztery serwery logowania
 * (sesja 1 — A, 2 — B, 3 — C, 4 — D, 5 — A…). Awarie: dokładnie 13% sesji A, B, D i 30% sesji C, na losowych miejscach.
 */
import { gcd } from '../../stats/generators';
import type { Rng } from '../../stats/rng';
import { systematicAllStarts } from '../../stats/sampling';
import { drawStandardNormals } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Klatki w jednej minucie (60 klatek na sekundę). */
export const N_FRAMES = 3600;
export const FPS = 60;
/** Tło, skok doczytu i okres rytmu (klatki). */
export const BASE_MS = 16;
export const SPIKE_MS = 12;
export const PERIOD = 30;
/** Odchylenie szumu (ms). */
export const NOISE_SD = 1;
/** Łagodny trend (piaskownica): czas klatki rośnie liniowo od…do (ms) w ciągu minuty. */
export const TREND: [number, number] = [15, 17];

// ───────────────────────────── przebieg ─────────────────────────────

/** Krok w krokach 2–4, krok równy okresowi (krok 5), krok suwaka (krok 6) i krok bez wspólnego dzielnika (krok 7). */
export const K_FIRST = 10;
export const K_SLIDER = { min: 2, max: 60, default: 15, also: 10 };
export const K_COPRIME = 31;
/** Krok w odpowiedzi „ile razy mniej danych”. */
export const K_ASKED = PERIOD;
/** Okno wykresu klatek (ile klatek widać naraz). */
export const WINDOW = 300;
/** Oś wyników po startach (ms) w krokach. */
export const STARTS_AXIS: [number, number] = [15, 29];

export const STREAM_LOG = 0;
export const STREAM_START = 1;
export const STREAM_TRAP = 10;
export const STREAM_TASK = 20;
export const STREAM_SANDBOX = 30;

/** Kolejność kroków (id). */
export const STEP_ORDER = ['log', 'co-k', 'mozliwe', 'bez-rytmu', 'rytm-30', 'krok-15-10', 'krok-31', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── log klatek ─────────────────────────────

export interface LogConfig {
  period: number;
  spike: number;
  noiseSd: number;
  trend: boolean;
}

export const DEFAULT_LOG: LogConfig = { period: PERIOD, spike: SPIKE_MS, noiseSd: NOISE_SD, trend: false };

/** Szum: standardowe liczby z dzwonu (odchylenie 1), po jednej na klatkę. */
export const drawNoise = (rng: Rng, n = N_FRAMES): Float64Array => Float64Array.from(drawStandardNormals(n, rng));

/** Czy klatka numer `frame` (od 1) jest skokiem doczytu. */
export const isSpike = (frame: number, period: number): boolean => frame % period === 0;

/** Tło klatki numer `frame` (od 1): stałe albo z trendem. */
export const baseAt = (frame: number, trend: boolean, n = N_FRAMES): number =>
  trend ? TREND[0] + ((TREND[1] - TREND[0]) * (frame - 1)) / (n - 1) : BASE_MS;

/** Czasy klatek (ms); `noise = null` — wartości bez szumu. Indeks i to klatka numer i + 1. */
export function frameValues(noise: ArrayLike<number> | null, cfg: LogConfig, n = N_FRAMES): Float64Array {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const f = i + 1;
    out[i] = baseAt(f, cfg.trend, n) + (noise ? cfg.noiseSd * noise[i] : 0) + (isSpike(f, cfg.period) ? cfg.spike : 0);
  }
  return out;
}

export const meanOf = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return xs.length > 0 ? s / xs.length : NaN;
};

/** Numery klatek (od 1) wybranych przy kroku k i starcie r. */
export function combFrames(k: number, start: number, n = N_FRAMES): number[] {
  const out: number[] = [];
  for (let f = start; f <= n; f += k) out.push(f);
  return out;
}

/** Liczba próbek i liczba skoków w próbie (bez szumu — rozpoznanie po numerze klatki). */
export function combCounts(k: number, start: number, period: number, n = N_FRAMES): { size: number; spikes: number } {
  let size = 0;
  let spikes = 0;
  for (let f = start; f <= n; f += k) {
    size++;
    if (isSpike(f, period)) spikes++;
  }
  return { size, spikes };
}

export interface StartResult {
  /** Start (od 1). */
  start: number;
  /** Średnia próby z szumem (to, co pokazuje scena). */
  mean: number;
  size: number;
  spikes: number;
  /** Średnia próby bez szumu. */
  clean: number;
}

/** Wynik każdego startu 1…k: średnia z szumem (systematicAllStarts), liczba skoków i średnia bez szumu. */
export function allStarts(noise: ArrayLike<number>, k: number, cfg: LogConfig, n = N_FRAMES): StartResult[] {
  const noisy = systematicAllStarts(frameValues(noise, cfg, n), k).starts;
  const clean = systematicAllStarts(frameValues(null, cfg, n), k).starts;
  return noisy.map((r, j) => ({ start: r.start + 1, mean: r.mean, size: r.size, spikes: combCounts(k, r.start + 1, cfg.period, n).spikes, clean: clean[j].mean }));
}

/**
 * Najgorsze starty: największa odległość średniej bez szumu od prawdy (wszystkie przy remisie) i ich średnia.
 * Prawda = średnia całego logu bez szumu = średnia wyników startów ważona liczbą próbek
 * (każda klatka należy do dokładnie jednego startu).
 */
export function worstStarts(rs: readonly StartResult[]): { starts: number[]; clean: number } {
  let tot = 0;
  let cnt = 0;
  for (const r of rs) {
    tot += r.clean * r.size;
    cnt += r.size;
  }
  const truth = cnt > 0 ? tot / cnt : 0;
  let far = -Infinity;
  for (const r of rs) far = Math.max(far, Math.abs(r.clean - truth));
  // remis w odległości (np. 16,0 i 16,8 przy prawdzie 16,4): najpierw wyższa średnia, potem niższy numer startu
  const hit = rs.filter((r) => Math.abs(r.clean - truth) > far - 1e-9).sort((a, b) => b.clean - a.clean || a.start - b.start);
  return { starts: hit.map((r) => r.start), clean: hit.length > 0 ? hit[0].clean : truth };
}

/** Starty z największą średnią bez szumu (wszystkie przy remisie) i ta średnia. */
export function highestStarts(rs: readonly StartResult[]): { starts: number[]; clean: number } {
  let best = -Infinity;
  for (const r of rs) best = Math.max(best, r.clean);
  return { starts: rs.filter((r) => r.clean > best - 1e-9).map((r) => r.start), clean: best };
}

/** Najmniejsza i największa średnia bez szumu po startach. */
export function cleanRange(rs: readonly StartResult[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rs) {
    lo = Math.min(lo, r.clean);
    hi = Math.max(hi, r.clean);
  }
  return [lo, hi];
}

/** Rozrzut wyników (odchylenie standardowe z dzieleniem przez liczbę wyników). */
export function spreadOf(xs: ArrayLike<number>): number {
  const m = meanOf(xs);
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return Math.sqrt(ss / xs.length);
}

export { gcd };

/** Udział skoków w próbie trafiającego startu: NWD(krok, okres) / okres. */
export const hitShare = (k: number, period: number): number => gcd(k, period) / period;

/** Średnia bez szumu przy danym udziale skoków (tło stałe). */
export const cleanMean = (share: number): number => BASE_MS + SPIKE_MS * share;

/** Prawda bez szumu: tło + skok × liczba skoków / liczba klatek. */
export const TRUE_CLEAN = cleanMean(Math.floor(N_FRAMES / PERIOD) / N_FRAMES);

/** Logarytm dziesiętny liczby możliwych prostych prób n z N (bez zwracania): suma log10((N − i) / (n − i)). */
export function log10Combinations(N: number, n: number): number {
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.log10((N - i) / (n - i));
  return s;
}

/** Grupy startów o tej samej średniej bez szumu (rosnąco): ile startów daje którą wartość. */
export function cleanGroups(rs: readonly StartResult[]): Array<{ value: number; count: number; starts: number[] }> {
  const out: Array<{ value: number; count: number; starts: number[] }> = [];
  for (const r of [...rs].sort((a, b) => a.clean - b.clean)) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.value - r.clean) < 1e-9) {
      last.count++;
      last.starts.push(r.start);
    } else out.push({ value: r.clean, count: 1, starts: [r.start] });
  }
  return out;
}

/** Wartość zaokrąglona do d miejsc — liczba „z ekranu”. */
export const shown = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── serwery logowania (pułapka 2, zadanie 4) ─────────────────────────────

export const SERVERS = ['A', 'B', 'C', 'D'] as const;
/** Odsetek awarii sesji z każdego serwera. */
export const SERVER_CRASH = [0.13, 0.13, 0.3, 0.13];
/** Serwer z większą liczbą awarii. */
export const BAD_SERVER = 2;
/** Liczba sesji w tabeli. */
export const N_SESSIONS = 2000;

/** Serwer sesji numer `id` (od 1). */
export const serverOf = (id: number): number => (id - 1) % SERVERS.length;

/** Prawdziwy odsetek awarii całej tabeli: średnia serwerów (każdy ma tyle samo sesji). */
export const SERVER_TRUTH = SERVER_CRASH.reduce((a, b) => a + b, 0) / SERVER_CRASH.length;

/** Awarie: w każdym serwerze dokładnie round(odsetek × liczba sesji) awarii na losowych miejscach. */
export function drawCrashes(rng: Rng, n = N_SESSIONS): Uint8Array {
  const out = new Uint8Array(n);
  for (let s = 0; s < SERVERS.length; s++) {
    const ids: number[] = [];
    for (let id = 1; id <= n; id++) if (serverOf(id) === s) ids.push(id);
    rng.shuffle(ids);
    const crashes = Math.round(SERVER_CRASH[s] * ids.length);
    for (let j = 0; j < crashes; j++) out[ids[j] - 1] = 1;
  }
  return out;
}

/** Odsetek awarii w próbie co k-tej sesji od startu r; skład serwerów w próbie. */
export function crashSample(crashed: ArrayLike<number>, k: number, start: number): { size: number; crashes: number; byServer: number[] } {
  let size = 0;
  let crashes = 0;
  const byServer = SERVERS.map(() => 0);
  for (let id = start; id <= crashed.length; id += k) {
    size++;
    crashes += crashed[id - 1];
    byServer[serverOf(id)]++;
  }
  return { size, crashes, byServer };
}

/** Oczekiwany odsetek awarii próby przy kroku k i starcie r (z odsetków serwerów, bez losowania). */
export function expectedCrashShare(k: number, start: number): number {
  const seen = new Set<number>();
  for (let j = 0; j < SERVERS.length; j++) seen.add(serverOf(start + j * k));
  let s = 0;
  for (const v of seen) s += SERVER_CRASH[v];
  return s / seen.size;
}

// ───────────────────────────── pułapki i zadania (stałe treści) ─────────────────────────────

/** Pułapka 2: kroki do porównania. */
export const TRAP2 = { bad: 4, good: 5 };
/** Pułapka 3: krok łączny i ile grzebieni domyślnie. */
export const TRAP3 = { combs: 4, maxCombs: 6 };
/** Zadanie 2: krok. */
export const Z2_K = 45;
/** Zadanie 3: dwa rytmy i opcje. */
export const Z3 = { periods: [30, 20], options: [60, 31, 25, 41, 90] };
/** Zadanie 4: co która sesja. */
export const Z4_K = 8;
/** Zadanie 5: krok i wynik z zapisu. */
export const Z5_K = 60;
/** Zadanie 5: budżet Areny (ms) — poniżej prawdy 16,4 ms, powyżej wyniku zapisu 16,0 ms, więc wniosek kolegi jest fałszywy. */
export const Z5_BUDGET_MS = 16.2;
/** Ściąga: ziarno w kodzie. */
export const CODE_SEED = 2026;
