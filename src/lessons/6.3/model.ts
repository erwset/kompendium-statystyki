/**
 * Lekcja 6.3 — stałe i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Populacje (wszystkie „nieskończone”: każda obserwacja prosto z generatora):
 *   sesja      — czas sesji (min), logarytmiczno-normalny: mediana 12, rozrzut w skali log 0,9
 *                (DEFAULT_BEFORE_AFTER; długości z durationsFromZ z src/world, liczby z dzwonu parami — boxMullerPair),
 *   klatka     — średni czas klatki sesji Areny (trzy grupy sprzętu, jeden nierówny garb, jak w lekcji 6.1),
 *   przyciecie — przycięcie tak/nie z szansą 30% (DEFAULT_TUNNEL.stutterChance),
 *   awaria     — awaria tak/nie z szansą 1% (stała lekcji — rzadkie zdarzenie ze specyfikacji),
 *   pareto     — czas zawieszenia klienta: Pareto, minimum 1 s, wykładnik 1,5 (średnia 3 s, rozrzut nieskończony),
 *   jedna      — klatki z JEDNEJ losowej sesji Areny: poziom sesji + szum klatek 4 ms (sampleSdMs).
 *
 * Średnie z prób: MEANS średnich na liczebność. Czas sesji: każda próba ma własny generator (potomek
 * jednego strumienia) i losuje kolejne sesje, więc próba po 30 to pierwsze 30 sesji próby po 400 —
 * jedna symulacja obsługuje każdą liczebność do 400 (1 000 — tylko gdy trzeba).
 * Skróty dokładne co do rozkładu (bez losowania każdej obserwacji osobno):
 *   - tak/nie: liczba jedynek w próbie z rozkładu dwumianowego (sampleBinomial),
 *   - czas klatki: liczba sesji każdej klasy sprzętu (dwa losowania dwumianowe) + szum średniej z dzwonu
 *     o odchyleniu 2 / pierwiastek z n,
 *   - klatki jednej sesji: poziom sesji + szum średniej z dzwonu o odchyleniu 4 / pierwiastek z liczby klatek.
 */
import { median, percentile, sdPopulation } from '../../stats/describe';
import { binomialPmf, boxMullerPair, logNormalDist, normalQuantile, paretoDist, sampleBinomial } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';
import { Rng, streamSeed } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, DEFAULT_TUNNEL, HARDWARE_SHARES, drawSessionDurations, durationsFromZ, meanDuration, sessionFramesTruth } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

export const MEDIAN = DEFAULT_BEFORE_AFTER.durationMedianMin;
export const SIGMA = DEFAULT_BEFORE_AFTER.durationSigma;
export const DUR = logNormalDist(Math.log(MEDIAN), SIGMA);
/** Prawda o czasie sesji (bez losowania): średnia 17,99 min, odchylenie 20,10 min. */
export const DUR_MEAN = meanDuration(MEDIAN, SIGMA);
export const DUR_SD = Math.sqrt(DUR.variance);
/** „Ponad godzinę”: próg (min) i odsetek sesji powyżej (3,7%); 99. percentyl (97 min). */
export const LONG_MIN = 60;
export const LONG_SHARE = DUR.sf(LONG_MIN);
export const P99 = DUR.quantile(0.99);

/** Czas klatki Areny (lekcja 6.1): klasy sprzętu, udziały, szum sesji; prawda: 20,05 ms, odchylenie 3,88 ms. */
export const SESSION_SD = DEFAULT_BEFORE_AFTER.sessionSdMs;
export const FRAME = sessionFramesTruth({ zone: 'arena', hardwareShares: HARDWARE_SHARES, sdMs: SESSION_SD });
/** Szum pojedynczych klatek wokół poziomu sesji (ms). */
export const FRAME_SD = DEFAULT_BEFORE_AFTER.sampleSdMs;
/** Liczba klatek z jednej sesji (krok 8) i wariant z pułapki 3. */
export const FRAMES = 100;
export const FRAMES_BIG = 1000;
/** Odchylenie pojedynczej klatki (poziom sesji + szum klatek): 5,57 ms. */
export const FRAME_ALL_SD = Math.sqrt(FRAME.spreadSq + FRAME_SD * FRAME_SD);

export const CLIP = DEFAULT_TUNNEL.stutterChance;
/** Awaria: rzadkie zdarzenie, szansa 1% na sesję (stała lekcji, specyfikacja 6.3). */
export const CRASH = 0.01;
/** Zawieszenie klienta przy wczytywaniu zasobów: Pareto z minimum 1 s i wykładnikiem 1,5 (stała lekcji, specyfikacja 6.3). */
export const PARETO = { min: 1, shape: 1.5 };
export const PARETO_DIST = paretoDist(PARETO.shape, PARETO.min);
export const PARETO_MEAN = PARETO_DIST.mean;

export type PopId = 'sesja' | 'klatka' | 'przyciecie' | 'awaria' | 'pareto' | 'jedna';
export const POPS: readonly PopId[] = ['sesja', 'klatka', 'przyciecie', 'awaria', 'pareto', 'jedna'];
/** Populacje przełącznika w kroku 6. */
export const OTHER_POPS: readonly PopId[] = ['klatka', 'przyciecie', 'awaria'];

/** Prawda o populacji: średnia i odchylenie (Infinity — rozrzut nieskończony). Dla „jedna”: odchylenie średniej z klatek. */
export function truthOf(pop: PopId, n: number): { mean: number; sd: number; se: number } {
  switch (pop) {
    case 'sesja':
      return { mean: DUR_MEAN, sd: DUR_SD, se: DUR_SD / Math.sqrt(n) };
    case 'klatka':
      return { mean: FRAME.mean, sd: FRAME.sd, se: FRAME.sd / Math.sqrt(n) };
    case 'przyciecie':
    case 'awaria': {
      const p = pop === 'awaria' ? CRASH : CLIP;
      const sd = Math.sqrt(p * (1 - p));
      return { mean: p, sd, se: sd / Math.sqrt(n) };
    }
    case 'pareto':
      return { mean: PARETO_MEAN, sd: Infinity, se: Infinity };
    case 'jedna':
      // błąd „ze wzoru”, jakby klatki były niezależnymi sesjami; prawdziwy — oneSessionSe
      return { mean: FRAME.mean, sd: FRAME_ALL_SD, se: FRAME_ALL_SD / Math.sqrt(n) };
  }
}

/** Prawdziwe odchylenie średniej z n klatek jednej sesji: poziom sesji wchodzi raz, szum klatek uśrednia się przez n. */
export const oneSessionSe = (n: number): number => Math.sqrt(FRAME.spreadSq + (FRAME_SD * FRAME_SD) / n);

// ───────────────────────────── przebieg ─────────────────────────────

/** Liczba średnich w symulacji sceny (szum odsetka w ogonie ok. ±0,16 punktu). */
export const MEANS = 10_000;
/** Mniejsza liczba średnich (piaskownica). */
export const MEANS_FEW = 1000;
/** Pareto przy 1 000 obserwacji: mniej średnich (szerokość środkowej połowy i tak stabilna). */
export const PARETO_WIDE_MEANS = 1000;
/** Liczebności z suwaka. */
export const N_VALUES: readonly number[] = [2, 5, 10, 30, 50, 100, 200, 400, 1000];
export const N_PAIR = 2;
export const N_RULE = 30;
export const N_CLOSER: readonly number[] = [100, 200, 400];
/** Liczebność w kroku 6 dla każdej populacji: tam, gdzie specyfikacja pokazuje jej kształt. */
export const OTHER_N: Record<'klatka' | 'przyciecie' | 'awaria', number> = { klatka: 5, przyciecie: 30, awaria: 100 };
/** Awaria: liczebność, przy której dzwon wreszcie pasuje. */
export const CRASH_BIG_N = 1000;
export const PARETO_N = 100;
export const PARETO_N_BIG = 1000;
/** Granica ogona: średnia ± 1,96 błędu standardowego (95% dzwonu w środku). */
export const Z = Math.round(normalQuantile(0.975) * 100) / 100;
/** Odsetek dzwonu w każdym ogonie (2,5%). */
export const BELL_TAIL = 1 - normalCdf(Z);
/** Kryterium „wygląda jak dzwon”: oba ogony od 1,5% do 3,5%. */
export const BAND: [number, number] = [0.015, 0.035];
/** Przedział „±2 błędy standardowe” w pułapce 1 i kroku 9. */
export const K_SE = 2;
/** Pułapka 1: tyle przedziałów naraz. */
export const BATCH = 100;
/** Oś histogramu średnich Pareto kończy się na tym percentylu. */
export const CUT_PCT = 99;
/** Pułapka 2: tyle pojedynczych sesji w danych analityka (i mała próba dla porównania). */
export const DATA_BIG = 5000;
export const DATA_SMALL = 50;

/**
 * Kotwice bez losowania sceny: odsetek średnich czasu sesji w prawym / lewym ogonie (procenty), policzony offline
 * w numpy (600 000 średnich na liczebność, generator 12 × e^(0,9 × z), ziarno 2026). Szum ok. ±0,02 punktu.
 * Przy 150 sesjach lewy ogon (1,447%) leży tuż pod progiem 1,5% — stąd trzy miejsca po przecinku.
 */
export const ANCHORS: ReadonlyArray<{ n: number; right: number; left: number }> = [
  { n: 2, right: 4.334, left: 0 },
  { n: 5, right: 4.441, left: 0 },
  { n: 10, right: 4.369, left: 0.015 },
  { n: 30, right: 3.975, left: 0.495 },
  { n: 50, right: 3.796, left: 0.819 },
  { n: 100, right: 3.529, left: 1.259 },
  { n: 150, right: 3.377, left: 1.447 },
  { n: 200, right: 3.28, left: 1.579 },
  { n: 300, right: 3.179, left: 1.758 },
  { n: 400, right: 3.113, left: 1.865 },
  { n: 1000, right: 2.881, left: 2.064 },
];
/** Liczba prób, z których policzono kotwice. */
export const ANCHOR_REPS = 600_000;
/** Kotwica: czas klatki (trzy grupy sprzętu), średnie z 5 sesji — ogony w procentach (numpy, 200 000 prób). */
export const FRAME_ANCHOR = { n: 5, right: 2.68, left: 2.24 };
/** Najmniejsza liczebność z kotwic, przy której oba ogony mieszczą się w BAND (200). */
export const N_BELL = ANCHORS.find((a) => a.right / 100 >= BAND[0] && a.right / 100 <= BAND[1] && a.left / 100 >= BAND[0] && a.left / 100 <= BAND[1])!.n;
export const anchorAt = (n: number) => ANCHORS.find((a) => a.n === n)!;
/** Kotwica: przy 30 sesjach przedział „średnia ± 2 × odchylenie w próbie / pierwiastek z 30” — prawda nad / pod (procenty, numpy, 600 000 prób). */
export const COVER30 = { above: 10.44, below: 0.36 };
/** To samo przy 200 sesjach (numpy, 600 000 prób): dzwon średnich już pasuje, a przedział wciąż chybia ok. 6 razy na 100. */
export const COVER200 = { n: 200, above: 5.33, below: 0.81 };
/** Ściąga, Python: ziarno `default_rng` i dokładny wynik kodu (prawy, lewy ogon) przy 30 i 200 sesjach; ziarno 1 dla porównania przy 200. */
export const SHEET_PY = { seed: 7, out30: [0.0395, 0.0058], out200: [0.0331, 0.016], seed1Right200: 0.0369 } as const;
/** Kotwice Pareto (numpy: 100 000 średnich ze 100 obserwacji, 40 000 z 1 000): środkowe 95%, mediana średnich, szerokość środkowej połowy. */
export const PARETO_ANCHOR = { lo95: 2.05, hi95: 5.38, medianOfMeans: 2.69, iqr100: 0.7, iqr1000: 0.36 };

export const STEP_ORDER = ['dane', 'pary', 'ogony', 'trzydziesci', 'blizej', 'inne', 'pareto', 'zalezne', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/6.3.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_3 = 6;

const STREAM: Record<PopId, number> = { sesja: 1, klatka: 2, przyciecie: 3, awaria: 4, pareto: 5, jedna: 6 };
export const STREAM_DATA = 7;

export const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── symulacja ─────────────────────────────

export interface Sim {
  pop: PopId;
  n: number;
  means: Float64Array;
  /** Tylko czas sesji przy N_RULE: odchylenie w każdej próbie (przez n − 1). */
  sds?: Float64Array;
}

/** Długości prób czasu sesji liczone naraz (parzyste: liczby z dzwonu idą parami, więc krótsza próba to początek dłuższej). */
const DUR_TIERS = [30, 400, 1000];

/** Czas sesji: średnie przy każdej liczebności z N_VALUES do nTop (próby wspólne, patrz komentarz na górze). */
const durCache = new Map<string, Map<number, Sim>>();
function durationSims(seed: number, count: number, nTop: number): Map<number, Sim> {
  const key = `${seed}|${count}|${nTop}`;
  const hit = durCache.get(key);
  if (hit) return hit;
  const checks = N_VALUES.filter((n) => n <= nTop);
  const means = checks.map(() => new Float64Array(count));
  const sds = new Float64Array(count);
  const base = new Rng(streamSeed(seed, STREAM.sesja), STREAM.sesja);
  const z = new Float64Array(nTop);
  for (let k = 0; k < count; k++) {
    const r = base.fork();
    for (let i = 0; i < nTop; i += 2) {
      const [a, b] = boxMullerPair(r);
      z[i] = a;
      z[i + 1] = b;
    }
    const xs = durationsFromZ(z, MEDIAN, SIGMA);
    let s = 0;
    let c = 0;
    for (let i = 0; i < nTop; i++) {
      s += xs[i];
      if (i + 1 === checks[c]) {
        means[c][k] = s / (i + 1);
        if (i + 1 === N_RULE) {
          const m = s / N_RULE;
          let q = 0;
          for (let j = 0; j < N_RULE; j++) q += (xs[j] - m) ** 2;
          sds[k] = Math.sqrt(q / (N_RULE - 1));
        }
        c++;
      }
    }
  }
  const out = new Map<number, Sim>();
  checks.forEach((n, i) => out.set(n, { pop: 'sesja', n, means: means[i], ...(n === N_RULE ? { sds } : {}) }));
  if (durCache.size > 16) durCache.delete(durCache.keys().next().value as string);
  durCache.set(key, out);
  return out;
}

const simCache = new Map<string, Sim>();

/** `count` średnich z prób po n obserwacji z populacji `pop` (dla „jedna”: n klatek jednej sesji). */
export function simulate(seed: number, pop: PopId, n: number, count: number = MEANS): Sim {
  if (pop === 'sesja') return durationSims(seed, count, DUR_TIERS.find((t) => n <= t) ?? n).get(n)!;
  const key = `${seed}|${pop}|${n}|${count}`;
  const hit = simCache.get(key);
  if (hit) return hit;
  const rng = new Rng(streamSeed(seed, STREAM[pop] * 100_000 + n), STREAM[pop]);
  const means = new Float64Array(count);
  const w = HARDWARE_SHARES;
  const cls = FRAME.classMs;
  for (let k = 0; k < count; k++) {
    if (pop === 'przyciecie' || pop === 'awaria') means[k] = sampleBinomial(rng, n, pop === 'awaria' ? CRASH : CLIP) / n;
    else if (pop === 'klatka') {
      const c0 = sampleBinomial(rng, n, w[0]);
      const c1 = sampleBinomial(rng, n - c0, w[1] / (1 - w[0]));
      means[k] = (c0 * cls[0] + c1 * cls[1] + (n - c0 - c1) * cls[2]) / n + rng.normal(0, SESSION_SD / Math.sqrt(n));
    } else if (pop === 'jedna') {
      const c = rng.float();
      const level = (c < w[0] ? cls[0] : c < w[0] + w[1] ? cls[1] : cls[2]) + rng.normal(0, SESSION_SD);
      means[k] = level + rng.normal(0, FRAME_SD / Math.sqrt(n));
    } else {
      let s = 0;
      for (let i = 0; i < n; i++) s += PARETO_DIST.sample(rng);
      means[k] = s / n;
    }
  }
  const out: Sim = { pop, n, means };
  if (simCache.size > 24) simCache.delete(simCache.keys().next().value as string);
  simCache.set(key, out);
  return out;
}

// ───────────────────────────── odczyty ─────────────────────────────

export interface Tails {
  /** Granice ogonów: prawda ± Z × błąd standardowy. */
  lo: number;
  hi: number;
  right: number;
  left: number;
  count: number;
}

/** Ile średnich leży powyżej prawda + Z × błąd i poniżej prawda − Z × błąd (ściśle). */
const tailCache = new WeakMap<Float64Array, Tails>();
export function tailsOf(sim: Sim): Tails {
  const hit = tailCache.get(sim.means);
  if (hit) return hit;
  const out = tailsRaw(sim);
  tailCache.set(sim.means, out);
  return out;
}
function tailsRaw(sim: Sim): Tails {
  const t = truthOf(sim.pop, sim.n);
  const lo = t.mean - Z * t.se;
  const hi = t.mean + Z * t.se;
  let right = 0;
  let left = 0;
  for (const m of sim.means) {
    if (m > hi) right++;
    else if (m < lo) left++;
  }
  return { lo, hi, right, left, count: sim.means.length };
}

/** Odsetki w ogonach pokazane z jednym miejscem po przecinku (jako ułamki). */
export const shownShare = (k: number, count: number): number => roundTo((100 * k) / count, 1) / 100;
export const inBand = (x: number): boolean => x >= BAND[0] - 1e-12 && x <= BAND[1] + 1e-12;
/** Czy pokazane odsetki obu ogonów mieszczą się w kryterium. */
export function bellOk(t: Tails): boolean {
  return inBand(shownShare(t.right, t.count)) && inBand(shownShare(t.left, t.count));
}

const statCache = new WeakMap<Float64Array, { sd: number; median: number; q25: number; q75: number; p99: number }>();
/** Odchylenie średnich, mediana, kwartyle i 99. percentyl średnich. */
export function meanStats(sim: Sim) {
  let hit = statCache.get(sim.means);
  if (!hit) {
    hit = { sd: sdPopulation(sim.means), median: median(sim.means), q25: percentile(sim.means, 25), q75: percentile(sim.means, 75), p99: percentile(sim.means, 99) };
    statCache.set(sim.means, hit);
  }
  return hit;
}

/** Przedziały „średnia ± 2 × odchylenie w próbie / pierwiastek z n” (czas sesji, n = 30): ile chybia z której strony. */
export function coverage(sim: Sim, from = 0, to = sim.means.length): { above: number; below: number; count: number } {
  const sds = sim.sds!;
  let above = 0;
  let below = 0;
  for (let k = from; k < to; k++) {
    const h = (K_SE * sds[k]) / Math.sqrt(sim.n);
    if (sim.means[k] + h < DUR_MEAN) above++;
    else if (sim.means[k] - h > DUR_MEAN) below++;
  }
  return { above, below, count: to - from };
}

/** Dane analityka (pułapka 2): pojedyncze sesje. */
const dataCache = new Map<string, Float64Array>();
export function sessionData(seed: number, n: number): Float64Array {
  const key = `${seed}|${n}`;
  let hit = dataCache.get(key);
  if (!hit) {
    hit = drawSessionDurations(n, new Rng(streamSeed(seed, STREAM_DATA), STREAM_DATA), MEDIAN, SIGMA);
    if (dataCache.size > 6) dataCache.delete(dataCache.keys().next().value as string);
    dataCache.set(key, hit);
  }
  return hit;
}

// ───────────────────────────── populacja bez losowania (górny histogram) ─────────────────────────────

/** Szansa, że obserwacja z populacji wpadnie poniżej x (dla tak/nie: wartości 0 i 1). */
export function popCdf(pop: PopId, x: number): number {
  switch (pop) {
    case 'sesja':
      return x <= 0 ? 0 : DUR.cdf(x);
    case 'pareto':
      return x <= PARETO.min ? 0 : PARETO_DIST.cdf(x);
    case 'klatka':
    case 'jedna': {
      const sd = pop === 'klatka' ? SESSION_SD : Math.sqrt(SESSION_SD * SESSION_SD + FRAME_SD * FRAME_SD);
      return HARDWARE_SHARES.reduce((a, w, k) => a + w * normalCdf(x, FRAME.classMs[k], sd), 0);
    }
    case 'przyciecie':
    case 'awaria': {
      const p = pop === 'awaria' ? CRASH : CLIP;
      return x < 0 ? 0 : x < 1 ? 1 - p : 1;
    }
  }
}

/** Ogony odsetka tak/nie bez losowania (rozkład dwumianowy): szansa, że odsetek w próbie wypadnie poza p ± Z × błąd. */
export function binomTails(p: number, n: number): { right: number; left: number } {
  const se = Math.sqrt((p * (1 - p)) / n);
  let right = 0;
  let left = 0;
  for (let k = 0; k <= n; k++) {
    if (k / n > p + Z * se) right += binomialPmf(k, n, p);
    else if (k / n < p - Z * se) left += binomialPmf(k, n, p);
  }
  return { right, left };
}

// ───────────────────────────── zadania ─────────────────────────────

/** Zadanie 3: rozrzut poziomu sesji (ms, zaokrąglony jak w treści), szum klatek, liczba klatek. */
export const T3 = { level: roundTo(Math.sqrt(FRAME.spreadSq), 1), frame: FRAME_SD, k: FRAMES };
/** Zadanie 4: raport analityka. */
export const T4 = { n: 5000, mean: roundTo(DUR_MEAN, 0), sd: roundTo(DUR_SD, 0) };

/** Liczby jedynek, które w próbie n wypadają z szansą co najmniej 10% (typowe wyniki). */
export function typicalCounts(p: number, n: number): number[] {
  const out: number[] = [];
  for (let k = 0; k <= n; k++) if (binomialPmf(k, n, p) >= 0.1) out.push(k);
  return out;
}
