/**
 * Lekcja 8.G3 „Test Durbina–Watsona” — stałe przebiegu i czyste obliczenia (bez sceny i tekstów).
 * Dane kroków: 40 kolejnych minut w Arenie (gracze × czas klatki; świat z pamięcią 0,8 i 0,7, ziarno 29) — stałe ze specyfikacji.
 * Od ziarna zależą tylko: tasowania w pułapce 1, światy pułapki 2, zadanie stałe 3 i piaskownica.
 */
import { tQuantile } from '../../stats/dist';
import { durbinWatson, ljungBox, type TestResult } from '../../stats/htest';
import { linearRegression } from '../../stats/models';
import { Rng } from '../../stats/rng';
import { acf } from '../../stats/timeseries';

// ───────────────────────────── dane kroków ─────────────────────────────

export const PLAYERS: readonly number[] = [
  28, 29, 28, 28, 29, 28, 30, 29, 31, 29,
  28, 26, 22, 17, 20, 19, 19, 20, 23, 26,
  29, 32, 40, 39, 38, 30, 25, 32, 40, 39,
  37, 38, 30, 28, 27, 33, 30, 31, 33, 35,
];
export const FRAME_MS: readonly number[] = [
  18.6, 18.5, 16.9, 18.4, 19.6, 18.9, 19.6, 18.3, 19.0, 19.2,
  18.6, 18.3, 18.1, 17.1, 17.2, 18.0, 18.9, 19.2, 19.7, 20.4,
  21.2, 20.5, 23.1, 21.9, 21.8, 19.6, 18.7, 21.5, 23.4, 22.7,
  22.4, 22.4, 18.9, 17.3, 17.2, 20.6, 19.5, 20.2, 21.5, 20.7,
];
export const N = PLAYERS.length;
export const LEVEL = 0.95;
export const ALPHA = 0.05;
/** Granica „p < …” dla nachylenia w kroku 1 (p liczone wzorem naiwnym jest mniejsze). */
export const P_FLOOR = 1e-6;
export const RESAMPLES = 10_000;

/**
 * Granice tablicy Durbina–Watsona dla n = 40 punktów, jednej cechy i poziomu 5% (tablice Savina–White’a):
 * dolna 1,442 i górna 1,544. Dokładny rozkład DW zależy od wartości cechy (liczby graczy), więc tablica podaje
 * przedział, w którym test nie rozstrzyga. Lustro dla naprzemienności: 4 − górna i 4 − dolna.
 */
export const DW_LOWER = 1.442;
export const DW_UPPER = 1.544;
/** DW świata, w którym reszty nie mają pamięci: kwadrat różnicy dwóch niezależnych reszt jest średnio 2 razy większy od kwadratu jednej. */
export const DW_NO_MEMORY = 2;
/** Typowy rozrzut DW świata bez pamięci: DW ≈ 2 × (1 − autokorelacja), a autokorelacja bez pamięci skacze o ok. 1 / pierwiastek z liczby punktów. */
export const DW_SD = DW_NO_MEMORY / Math.sqrt(N);
/** DW z zadania wyboru (między granicami tablicy). */
export const DW_BETWEEN = 1.49;

export interface Data {
  players: number[];
  ms: number[];
  /** Reszty prostej w kolejności minut. */
  residuals: number[];
}

export interface Fit {
  intercept: number;
  slope: number;
  /** Błąd standardowy nachylenia liczony jak dla niezależnych reszt. */
  se: number;
  df: number;
  crit: number;
  margin: number;
  lower: number;
  upper: number;
  fitted: number[];
  residuals: number[];
}

/** Prosta czas klatki = przesunięcie + nachylenie × gracze (metoda najmniejszych kwadratów, ze stats/models). */
export function fitLine(x: readonly number[], y: readonly number[]): Fit {
  const f = linearRegression([x], y);
  const row = f.table[1];
  return {
    intercept: f.coefficients[0],
    slope: f.coefficients[1],
    se: row.standardError,
    df: f.dfResidual,
    crit: tQuantile((1 + LEVEL) / 2, f.dfResidual),
    margin: (row.upper - row.lower) / 2,
    lower: row.lower,
    upper: row.upper,
    fitted: Array.from(f.fitted),
    residuals: Array.from(f.residuals),
  };
}

export function lessonData(): Data {
  const players = [...PLAYERS];
  const ms = [...FRAME_MS];
  return { players, ms, residuals: fitLine(players, ms).residuals };
}

/** Test karty: Durbin–Watson na resztach w kolejności czasu. */
export const dwTest = (d: Data): TestResult => durbinWatson(d.residuals);

// ───────────────────────────── DW krok po kroku ─────────────────────────────

export interface DwParts {
  /** reszta w minucie t − reszta w minucie t − 1, t = 2…n. */
  changes: number[];
  num: number;
  den: number;
  dw: number;
}

export function dwParts(e: ArrayLike<number>): DwParts {
  const changes: number[] = [];
  let num = 0;
  let den = e[0] * e[0];
  for (let t = 1; t < e.length; t++) {
    const d = e[t] - e[t - 1];
    changes.push(d);
    num += d * d;
    den += e[t] * e[t];
  }
  return { changes, num, den, dw: num / den };
}

/** Ile razy znak reszty zmienia się między sąsiednimi minutami i jak długa jest najdłuższa seria jednego znaku. */
export function signPattern(e: ArrayLike<number>): { changes: number; longest: number } {
  let changes = 0;
  let longest = 1;
  let run = 1;
  for (let t = 1; t < e.length; t++) {
    if (e[t] > 0 === e[t - 1] > 0) run++;
    else {
      changes++;
      run = 1;
    }
    longest = Math.max(longest, run);
  }
  return { changes, longest };
}

/** Autokorelacja reszt przy opóźnieniu 1 (jak w stats). */
export const lag1 = (e: readonly number[]): number => acf(e, 1)[1];

export type Zone = 'dodatnia' | 'niewiadomo' | 'brak' | 'naprzemiennosc';

/** Odczyt z tablicy (n = 40, jedna cecha, 5%): strefa, w której leży DW. */
export function zoneOf(dw: number): Zone {
  if (dw < DW_LOWER) return 'dodatnia';
  if (dw <= DW_UPPER) return 'niewiadomo';
  if (dw < 4 - DW_UPPER) return 'brak';
  if (dw <= 4 - DW_LOWER) return 'niewiadomo';
  return 'naprzemiennosc';
}

export const ZONE_TEXT: Record<Zone, string> = {
  dodatnia: 'pamięć dodatnia potwierdzona',
  niewiadomo: 'test nie rozstrzyga',
  brak: 'brak dowodu pamięci',
  naprzemiennosc: 'naprzemienność potwierdzona',
};

/** Kolejność minut posortowana po liczbie graczy (remisy: wcześniejsza minuta pierwsza). */
export function orderByPlayers(players: readonly number[]): number[] {
  return players.map((_, i) => i).sort((a, b) => players[a] - players[b] || a - b);
}

export const dwOf = (e: ArrayLike<number>): number => dwParts(e).dw;

/** Reszty w nowej kolejności (kopia; nic nie jest zmieniane w miejscu). */
export const reorder = (e: readonly number[], order: readonly number[]): number[] => order.map((i) => e[i]);

export function shuffled(e: readonly number[], rng: Rng): number[] {
  return rng.shuffle([...e]);
}

// ───────────────────────────── światy z pamięcią ─────────────────────────────

export interface WorldSpec {
  n: number;
  phiX: number;
  phiE: number;
  sdX: number;
  sdE: number;
  slope: number;
}

/** Mechanizm świata, z którego pochodzą minuty kroków: pamięć graczy 0,8 i szumu 0,7 z minuty na minutę. */
export const WORLD: WorldSpec = { n: N, phiX: 0.8, phiE: 0.7, sdX: 5.1, sdE: 1, slope: 0.239 };
export const MEAN_PLAYERS = 29.4;
export const WORLD_INTERCEPT = 12.68;
export const SKUTEK_WORLDS = 3000;
/** Ziarno liczące „skutek” w kroku 6 (stałe: liczby kroków nie zależą od ziarna lekcji). */
export const SKUTEK_SEED = 29;

/** AR(1) o stacjonarnym odchyleniu sd: pierwszy punkt z rozkładu stacjonarnego. */
export function fillAr1(out: Float64Array, phi: number, sd: number, rng: Rng): void {
  out[0] = sd * rng.normal();
  const inn = sd * Math.sqrt(1 - phi * phi);
  for (let t = 1; t < out.length; t++) out[t] = phi * out[t - 1] + inn * rng.normal();
}

export interface WorldDraw {
  x: number[];
  y: number[];
}

/** Jeden świat: gracze (liczby całkowite) i czas klatki z pamięcią. */
export function drawWorld(spec: WorldSpec, rng: Rng): WorldDraw {
  const ex = new Float64Array(spec.n);
  const ee = new Float64Array(spec.n);
  fillAr1(ex, spec.phiX, spec.sdX, rng);
  fillAr1(ee, spec.phiE, spec.sdE, rng);
  const x = Array.from(ex, (v) => Math.max(1, Math.round(MEAN_PLAYERS + v)));
  const y = x.map((xi, i) => WORLD_INTERCEPT + spec.slope * xi + ee[i]);
  return { x, y };
}

export interface Ols {
  slope: number;
  se: number;
  dw: number;
}

/** Szybkie nachylenie, błąd naiwny i DW (do tysięcy światów; bez tablic pomocniczych). */
export function olsFast(x: ArrayLike<number>, y: ArrayLike<number>): Ols {
  const n = x.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const slope = sxy / sxx;
  const rss = Math.max(syy - slope * sxy, 1e-12);
  let num = 0;
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const e = y[i] - my - slope * (x[i] - mx);
    if (i > 0) num += (e - prev) ** 2;
    prev = e;
  }
  return { slope, se: Math.sqrt(rss / (n - 2) / sxx), dw: num / rss };
}

export interface WorldsSummary {
  worlds: number;
  /** Typowy rozrzut nachylenia między światami (odchylenie z (liczba światów − 1)). */
  spread: number;
  /** Średni błąd standardowy nachylenia ze wzoru dla niezależnych reszt. */
  naive: number;
  /** spread / naive. */
  factor: number;
}

export function summarize(done: number, sum: number, sumSq: number, seSum: number): WorldsSummary {
  const mean = sum / done;
  const spread = Math.sqrt(Math.max(0, (sumSq - done * mean * mean) / (done - 1)));
  const naive = seSum / done;
  return { worlds: done, spread, naive, factor: spread / naive };
}

export function runWorlds(spec: WorldSpec, rng: Rng, worlds: number): WorldsSummary {
  let sum = 0;
  let sumSq = 0;
  let seSum = 0;
  for (let w = 0; w < worlds; w++) {
    const d = drawWorld(spec, rng);
    const o = olsFast(d.x, d.y);
    sum += o.slope;
    sumSq += o.slope * o.slope;
    seSum += o.se;
  }
  return summarize(worlds, sum, sumSq, seSum);
}

let skutekMemo: WorldsSummary | null = null;
/** Skutek z kroku 6: 3 000 światów z mechanizmu WORLD, stałe ziarno (raz na sesję przeglądarki). */
export function skutek(): WorldsSummary {
  if (skutekMemo === null) skutekMemo = runWorlds(WORLD, new Rng(SKUTEK_SEED), SKUTEK_WORLDS);
  return skutekMemo;
}

const round = (x: number, digits: number): number => Number(x.toFixed(digits));

/** Liczby „skutku” tak, jak je pokazujemy: kolejne działania liczone z pokazanych zaokrągleń (nachylenie i margines 3 miejsca, mnożnik 2). */
export function honestOf(fit: Fit) {
  const s = skutek();
  const slope = round(fit.slope, 3);
  const margin = round(fit.margin, 3);
  const factor = round(s.factor, 2);
  const margin2 = round(factor * margin, 3);
  const square = round(factor * factor, 2);
  return { s, slope, margin, factor, margin2, lo: round(slope - margin2, 3), hi: round(slope + margin2, 3), square, nEff: N / square };
}

// ───────────────────────────── zadanie 3: gęstszy zapis ─────────────────────────────

/** Odstępy zapisu (minuty), od najrzadszego; zapis co 0,5 min to 480 punktów w 4 godzinach. */
export const INTERVALS: readonly number[] = [10, 5, 2, 1, 0.5];
export const HOURS = 4;
export const GRID_MIN = 0.5;
export const TAU_PLAYERS = 10;
export const TAU_NOISE = 5;
export const DENSE_WORLDS = 2000;
export const DENSE_THRESHOLD = 0.2;
export const STREAM_DENSE = 31;
export const pointsAt = (intervalMin: number): number => Math.round((HOURS * 60) / intervalMin);

export interface DenseWorlds {
  /** Odsetek światów, w których zwykły test nachylenia alarmuje (prawdziwe nachylenie = 0), dla kolejnych INTERVALS. */
  rate: number[];
  /** Mediana DW reszt dla kolejnych INTERVALS. */
  medianDw: number[];
}

const critMemo = new Map<number, number>();
const critFor = (df: number): number => {
  let c = critMemo.get(df);
  if (c === undefined) {
    c = tQuantile(1 - ALPHA / 2, df);
    critMemo.set(df, c);
  }
  return c;
};

/**
 * Światy bez żadnego związku, ale z pamięcią w czasie ciągłym (korelacja sąsiednich punktów e^(−krok / czas pamięci)).
 * Jedna gęsta siatka co 0,5 min; rzadszy zapis to co k-ty punkt tej samej siatki (wspólne liczby losowe).
 */
export function denseWorlds(rng: Rng, worlds = DENSE_WORLDS): DenseWorlds {
  const nFine = pointsAt(GRID_MIN);
  const x = new Float64Array(nFine);
  const e = new Float64Array(nFine);
  const phiX = Math.exp(-GRID_MIN / TAU_PLAYERS);
  const phiE = Math.exp(-GRID_MIN / TAU_NOISE);
  const strides = INTERVALS.map((m) => Math.round(m / GRID_MIN));
  const bufX = strides.map((s) => new Float64Array(nFine / s));
  const bufE = strides.map((s) => new Float64Array(nFine / s));
  const alarms = strides.map(() => 0);
  const dws = strides.map(() => new Float64Array(worlds));
  for (let w = 0; w < worlds; w++) {
    fillAr1(x, phiX, 1, rng);
    fillAr1(e, phiE, 1, rng);
    strides.forEach((s, k) => {
      const m = bufX[k].length;
      for (let j = 0; j < m; j++) {
        bufX[k][j] = x[j * s];
        bufE[k][j] = e[j * s];
      }
      const o = olsFast(bufX[k], bufE[k]);
      if (Math.abs(o.slope / o.se) > critFor(m - 2)) alarms[k]++;
      dws[k][w] = o.dw;
    });
  }
  return {
    rate: alarms.map((a) => a / worlds),
    medianDw: dws.map((d) => {
      d.sort();
      return (d[Math.floor((worlds - 1) / 2)] + d[Math.ceil((worlds - 1) / 2)]) / 2;
    }),
  };
}

// ───────────────────────────── pułapka 2: co niedzielę kopia zapasowa ─────────────────────────────

export const SUN_DAYS = 56;
export const SUN_LEVEL_MS = 20;
export const SUN_NOISE_MS = 0.4;
export const SUN_BACKUP_MS = 1.2;
export const SUN_PERIOD = 7;
export const SUN_LAGS = 14;
export const SUN_SERIES = 2000;
/** Liczby z opisu pułapki 2 (mediany i odsetek z 2 000 szeregów; test sprawdza je na wielu ziarnach). */
export const SUN_DW_CLAIM = 2.1;
export const SUN_ACF7_CLAIM = 0.45;
export const SUN_LB_CLAIM = 0.9;

/** 56 dni czasu klatki: poziom, szum i co siódmy dzień (niedziela) dodatek z kopii zapasowej. */
export function sundaySeries(rng: Rng, backupMs: number): number[] {
  return Array.from({ length: SUN_DAYS }, (_, d) => SUN_LEVEL_MS + (d % SUN_PERIOD === SUN_PERIOD - 1 ? backupMs : 0) + SUN_NOISE_MS * rng.normal());
}

export interface SundayStats {
  /** DW reszt od średniej szeregu. */
  dw: number;
  acf1: number;
  acf7: number;
  /** Wartość p testu Ljunga–Boxa do opóźnienia 14. */
  lbP: number;
  acf: number[];
}

export function sundayStats(series: readonly number[]): SundayStats {
  const m = series.reduce((a, b) => a + b, 0) / series.length;
  const dw = dwParts(series.map((v) => v - m)).dw;
  const a = Array.from(acf(series, SUN_LAGS));
  return { dw, acf1: a[1], acf7: a[SUN_PERIOD], lbP: ljungBox(series, SUN_LAGS).pValue, acf: a };
}
