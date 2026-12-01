/**
 * Lekcja 6.10 — czyste obliczenia: stałe przebiegu, wysokości krzywej, log-wiarygodność, szczyty,
 * poziomice i „wspinaczka" po wzgórzu. Bez sceny i bez tekstów.
 *
 * Dane kroków są stałe (rachunek do powtórzenia na kartce): 10 sesji mocnego sprzętu w Arenie.
 * Losowe są tylko: 30 dodatkowych sesji w kroku 6 (przełącznik 10 / 40 sesji), dane piaskownicy,
 * pokazu obciążenia i zadania 1 — wszystkie z generatora Stacji (src/world).
 */
import { chi2Quantile, exponentialDist, normalQuantile, tCdf } from '../../stats/dist';
import { logLikelihoodBernoulli, logLikelihoodExponential, logLikelihoodLogNormal, logLikelihoodNormal, mleNormal } from '../../stats/estimate';
import type { Rng } from '../../stats/rng';
import { CRASH_CHANCE, HARDWARE_SHARES, drawSessionDurations, drawSessionFrames, drawSessionLog, zoneFrameMs } from '../../world';

// ───────────────────────────── dane kroków ─────────────────────────────

/** Czasy klatki (ms) 10 sesji testowych mocnego sprzętu w Arenie — z pytania lekcji. */
export const DATA: readonly number[] = [12.9, 13.4, 14.7, 14.9, 15.9, 16.5, 16.7, 17.0, 18.3, 19.7];
/** Kandydat z kroków 1–2 (średnia i odchylenie dzwonu, ms). */
export const START = { mean: 15, sd: 2 };
/** Suwak średniej kandydata (ms). */
export const MEAN_RANGE: [number, number] = [13, 19];
export const MEAN_STEP = 0.1;
/** Suwak odchylenia kandydata (ms). */
export const SD_RANGE: [number, number] = [1, 4];
export const SD_STEP = 0.05;
/** Oś czasu klatki w górnym wykresie (ms). */
export const TIME_AXIS: [number, number] = [10, 22];
/** Ile pierwszych logarytmów pokazuje wzór w kroku 2 (reszta jako jeden składnik). */
export const SHOWN_LOGS = 3;

/** Poziom przedziału z kroku 6 i jego „spadek": połowa kwantyla chi-kwadrat z 1 stopniem (3,84 / 2). */
export const LEVEL = 0.95;
export const CHI2_95 = chi2Quantile(LEVEL, 1);
export const DROP_EXACT = CHI2_95 / 2;
/** Spadek tak, jak go pokazujemy i liczymy w tekstach (1,92). */
export const DROP = Math.round(DROP_EXACT * 100) / 100;
/** Mnożnik przedziału 95% z lekcji 6.5 (1,96). */
export const Z95 = Math.round(normalQuantile(1 - (1 - LEVEL) / 2) * 100) / 100;

/**
 * Prawdziwe pokrycie przedziału „spadek o DROP” dla średniej dzwonu (szczyt ± pierwiastek z (2 × DROP) ×
 * odchylenie ze szczytu / pierwiastek z n) przy n sesjach. Warunek |średnia − μ| ≤ c × s_n / √n to
 * |t z n − 1 stopniami| ≤ c × pierwiastek z ((n − 1) / n). Python (scipy): n = 10 → 0,904; n = 40 → 0,940.
 */
export function mleCoverage(n: number): number {
  const c = Math.sqrt(2 * DROP) * Math.sqrt((n - 1) / n);
  return 2 * tCdf(c, n - 1) - 1;
}

/** Krok 6: ile sesji po przełączeniu (10 z pytania + nowe z tej samej populacji). */
export const N_BIG = 40;

/** Krok 4: odsetek przycięć (sesje z przycięciem / wszystkie sesje). */
export const PROP = { k: 3, n: 20 };
/** Krok 4: przerwy między awariami serwera Galerii (h). */
export const STEP_GAPS: readonly number[] = [2, 6, 3, 5, 4, 1, 7, 4];
/** Zadanie 2: przerwy między awariami serwera Areny (h). */
export const TASK_GAPS: readonly number[] = [4, 9, 2, 7, 5, 3];
/** Zadanie 3 i pułapka 1: sesje bez ani jednej awarii. */
export const ZERO = { k: 0, n: 30 };

/** Okno wysokości wzgórza: log-wiarygodność niżej niż szczyt − CLIP leży na podłodze („niżej — ucięte"). */
export const CLIP = 9;
/** Siatka wzgórza (punktów na bok). */
export const GRID = 41;
/** Poziomice: spadki poniżej szczytu. */
export const CONTOURS: readonly number[] = [0.5, 2, 4.5, 8];
/** Start „wspinaczki" komputera w krokach (średnia, odchylenie). */
export const CLIMB_START: [number, number] = [14, 3.5];

/** Zadanie 1: warunek „najwyżej tyle poniżej szczytu". */
export const TASK_GAP = 0.05;
/** Zadanie 1: liczba nowych sesji. */
export const TASK_N = 10;

/** Ziarno domyślne lekcji (dobrane skryptem — tests/lessons/6.10.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_10 = 187;

// Strumienie generatora
export const STREAM_EXTRA = 1;
export const STREAM_TASK = 2;
/** Strumień piaskownicy dobrany tak, żeby przy ziarnie domyślnym dane były typowe (20 sesji: 15,98 ms i 2,08 ms). */
export const STREAM_SANDBOX = 12;
export const STREAM_BIAS = 4;

// ───────────────────────────── populacja (src/world) ─────────────────────────────

/** Sesje mocnego sprzętu w Arenie: tylko klasa „mocny" z generatora Stacji. */
const STRONG = { zone: 'arena' as const, hardwareShares: [0, 0, 1] as [number, number, number] };
/** Prawdziwy czas klatki mocnego sprzętu w Arenie (16 ms) i rozrzut sesji (2 ms). */
export const TRUE_MEAN = zoneFrameMs('arena', 2);
export const TRUE_SD = 2;

/** n sesji mocnego sprzętu w Arenie (czas klatki, ms, jedno miejsce po przecinku). */
export function strongSessions(n: number, rng: Rng): Float64Array {
  return drawSessionFrames(n, rng, { ...STRONG, sdMs: TRUE_SD }).frameMs;
}

/** Prawdziwy odsetek awarii w sesji (mieszanka klas sprzętu): suma udział × szansa awarii. */
export const TRUE_CRASH = HARDWARE_SHARES.reduce((a, s, k) => a + s * CRASH_CHANCE[k], 0);
/** Prawdziwe tempo awarii serwera w piaskownicy (na godzinę). */
export const TRUE_RATE = 0.2;

// ───────────────────────────── wzory ─────────────────────────────

export const sum = (xs: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s;
};
export const meanOf = (xs: ArrayLike<number>): number => sum(xs) / xs.length;
/** Suma kwadratów odchyleń od podanego punktu. */
export function squares(xs: ArrayLike<number>, m: number): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += (xs[i] - m) ** 2;
  return s;
}

/** Wysokość dzwonu (gęstość) w punkcie x. */
export const bellHeight = (x: number, m: number, sd: number): number => Math.exp(-((x - m) ** 2) / (2 * sd * sd)) / (sd * Math.sqrt(2 * Math.PI));
/** Szczyt dzwonu: 1 / (odchylenie × pierwiastek z 2π). */
export const bellPeak = (sd: number): number => 1 / (sd * Math.sqrt(2 * Math.PI));

export const llNormal = (xs: ArrayLike<number>, m: number, sd: number): number => logLikelihoodNormal(xs as number[], m, sd);

export interface NormalPeak {
  n: number;
  mean: number;
  sd: number;
  /** Suma kwadratów odchyleń od średniej. */
  ss: number;
  /** Odchylenie z dzieleniem przez n − 1 (lekcja 1.5). */
  sd1: number;
  ll: number;
}

export function normalPeak(xs: ArrayLike<number>): NormalPeak {
  const m = mleNormal(xs as number[]);
  const ss = squares(xs, m.mean);
  return { n: xs.length, mean: m.mean, sd: m.sd, ss, sd1: Math.sqrt(ss / (xs.length - 1)), ll: m.logLikelihood };
}

/** Spadek log-wiarygodności, gdy średnia odsunie się o `dist` od szczytu (odchylenie stałe). */
export const meanDrop = (n: number, dist: number, sd: number): number => (n * dist * dist) / (2 * sd * sd);
/** Połowa przedziału „spadek o 1,92" dla średniej: pierwiastek z (2 × 1,92 × odchylenie² / liczba). */
export const halfWidth = (n: number, sd: number): number => Math.sqrt((2 * DROP * sd * sd) / n);

/** Szczyt wiarygodności odsetka: sukcesy / próby. */
export const propPeak = (k: number, n: number): number => k / n;
export const llProp = (k: number, n: number, p: number): number => (k === 0 ? 0 : k * Math.log(p)) + (n - k === 0 ? 0 : (n - k) * Math.log1p(-p));
/** Szczyt wiarygodności tempa: liczba przerw / suma przerw. */
export const ratePeak = (gaps: ArrayLike<number>): number => gaps.length / sum(gaps);

/**
 * Przedział „spadek mniej niż o `drop`" dla jednego parametru (pozostałe stałe): szukanie połowieniem
 * po obu stronach szczytu w granicach [lo, hi]. Gdy funkcja nie spada tak nisko przed granicą — granica.
 */
export function dropInterval(f: (v: number) => number, peak: number, lo: number, hi: number, drop: number = DROP_EXACT): [number, number] {
  const top = f(peak);
  const side = (edge: number): number => {
    if (top - f(edge) <= drop) return edge;
    let a = peak;
    let b = edge;
    for (let i = 0; i < 60; i++) {
      const c = (a + b) / 2;
      if (top - f(c) <= drop) a = c;
      else b = c;
    }
    return (a + b) / 2;
  };
  return [side(lo), side(hi)];
}

// ───────────────────────────── wzgórze ─────────────────────────────

export type LL2 = (a: number, b: number) => number;

/** Siatka GRID × GRID wartości log-wiarygodności: grid[i][j] dla a = i-ta wartość z ra, b = j-ta z rb. */
export function surface(f: LL2, ra: [number, number], rb: [number, number], k: number = GRID): Float64Array[] {
  const out: Float64Array[] = [];
  for (let i = 0; i < k; i++) {
    const a = ra[0] + ((ra[1] - ra[0]) * i) / (k - 1);
    const row = new Float64Array(k);
    for (let j = 0; j < k; j++) row[j] = f(a, rb[0] + ((rb[1] - rb[0]) * j) / (k - 1));
    out.push(row);
  }
  return out;
}

/**
 * Poziomica „spadek = level" wokół szczytu (pa, pb): dla 72 kierunków szukamy połowieniem odległości,
 * przy której spadek osiąga poziom (we współrzędnych znormalizowanych do zakresów). Poza zakresem — brzeg.
 */
export function contour(f: LL2, pa: number, pb: number, ra: [number, number], rb: [number, number], level: number, dirs = 48): Array<[number, number]> {
  const top = f(pa, pb);
  const wa = ra[1] - ra[0];
  const wb = rb[1] - rb[0];
  const out: Array<[number, number]> = [];
  for (let k = 0; k <= dirs; k++) {
    const ang = (2 * Math.PI * (k % dirs)) / dirs;
    const da = Math.cos(ang) * wa;
    const db = Math.sin(ang) * wb;
    // największe r, przy którym punkt zostaje w zakresie
    let rmax = Infinity;
    if (da > 0) rmax = Math.min(rmax, (ra[1] - pa) / da);
    if (da < 0) rmax = Math.min(rmax, (ra[0] - pa) / da);
    if (db > 0) rmax = Math.min(rmax, (rb[1] - pb) / db);
    if (db < 0) rmax = Math.min(rmax, (rb[0] - pb) / db);
    const at = (r: number): [number, number] => [pa + r * da, pb + r * db];
    const drop = (r: number): number => {
      const [a, b] = at(r);
      const v = top - f(a, b);
      return Number.isFinite(v) ? v : Infinity;
    };
    let r = rmax;
    if (drop(rmax) > level) {
      let lo = 0;
      let hi = rmax;
      for (let i = 0; i < 24; i++) {
        const c = (lo + hi) / 2;
        if (drop(c) < level) lo = c;
        else hi = c;
      }
      r = (lo + hi) / 2;
    }
    out.push(at(r));
  }
  return out;
}

/**
 * „Wspinaczka" komputera: z punktu startu idziemy w stronę największego wzrostu (spadek liczony
 * numerycznie, we współrzędnych znormalizowanych do zakresów suwaków). Gdy krok nie poprawia wyniku —
 * połowa kroku. Koniec, gdy krok jest już malutki. Zwraca kolejne punkty drogi (pierwszy = start).
 */
export function climb(f: (p: number[]) => number, start: number[], ranges: Array<[number, number]>, maxSteps = 80): number[][] {
  const d = start.length;
  const w = ranges.map((r) => r[1] - r[0]);
  const clampP = (p: number[]): number[] => p.map((v, i) => Math.min(ranges[i][1], Math.max(ranges[i][0], v)));
  let p = clampP(start);
  let val = f(p);
  let h = 0.12;
  const path = [p];
  for (let s = 0; s < maxSteps && h > 2e-4; s++) {
    const g = new Array<number>(d).fill(0);
    for (let i = 0; i < d; i++) {
      const e = 1e-4 * w[i];
      const up = p.slice();
      const dn = p.slice();
      up[i] += e;
      dn[i] -= e;
      g[i] = ((f(up) - f(dn)) / (2 * e)) * w[i];
    }
    const norm = Math.hypot(...g);
    if (!(norm > 0)) break;
    const q = clampP(p.map((v, i) => v + (h * g[i] * w[i]) / norm));
    const vq = f(q);
    if (vq > val) {
      p = q;
      val = vq;
      path.push(p);
      h *= 1.1;
    } else h /= 2;
  }
  return path;
}

// ───────────────────────────── rozkłady piaskownicy ─────────────────────────────

export type Family = 'normalny' | 'zerojedynkowy' | 'wykladniczy' | 'lognormalny';

/** Dane piaskownicy dla wybranego rozkładu (n sesji / przerw). */
export function familyData(fam: Family, n: number, rng: Rng): Float64Array {
  switch (fam) {
    case 'normalny':
      return strongSessions(n, rng);
    case 'zerojedynkowy': {
      const log = drawSessionLog(n, rng);
      return Float64Array.from(log.crash, (c) => (c ? 1 : 0));
    }
    case 'wykladniczy': {
      const d = exponentialDist(TRUE_RATE);
      return Float64Array.from({ length: n }, () => Math.round(d.sample(rng) * 10) / 10 || 0.1);
    }
    case 'lognormalny':
      return Float64Array.from(drawSessionDurations(n, rng), (x) => Math.round(x * 10) / 10 || 0.1);
  }
}

export const llBernoulli = (xs: ArrayLike<number>, p: number): number => logLikelihoodBernoulli(xs as number[], p);
export const llExponential = (xs: ArrayLike<number>, rate: number): number => logLikelihoodExponential(xs as number[], rate);
/** Log-normalny w parametrach „mediana" (min) i „odchylenie logarytmów". */
export const llLogNormal = (xs: ArrayLike<number>, median: number, sig: number): number => logLikelihoodLogNormal(xs as number[], Math.log(median), sig);

/** Odchylenie ze szczytu (przez n) i przez n − 1 dla `reps` prób po n sesji — pokaz obciążenia. */
export function biasRun(n: number, reps: number, rng: Rng): { mle: Float64Array; unb: Float64Array } {
  const mle = new Float64Array(reps);
  const unb = new Float64Array(reps);
  for (let r = 0; r < reps; r++) {
    const xs = strongSessions(n, rng);
    const m = meanOf(xs);
    const ss = squares(xs, m);
    mle[r] = Math.sqrt(ss / n);
    unb[r] = Math.sqrt(ss / (n - 1));
  }
  return { mle, unb };
}

/** Zaokrąglenie do d miejsc (liczby pokazywane w tekstach). */
export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
