/**
 * Lekcja 8.J1 „Test Grubbsa” — stałe, czyste obliczenia i światy do symulacji (bez sceny i tekstów).
 * Dane kroków to dwanaście średnich sesji Holu (stałe ze specyfikacji); od ziarna zależą tylko światy bez awarii,
 * klatki w kroku „Założenia”, piaskownica, pułapki i zadanie z manipulacją.
 */
import { MAD_TO_SD, boxplotStats, mad, mean, median, sd } from '../../stats/describe';
import { tQuantile, tSf } from '../../stats/dist';
import { Rng, streamSeed } from '../../stats/rng';
import { SESSION_FRAME_LOG_SD } from '../../world';

/** Średni czas klatki dwunastu sesji Holu (średni sprzęt, build 1.6); ostatnia jest podejrzana. */
export const SESSIONS: readonly number[] = [11.2, 12.9, 13.4, 10.8, 12.1, 14.0, 11.7, 12.6, 13.1, 11.9, 12.4, 16.9];
export const N = SESSIONS.length;
export const BUILD = '1.6';
/** Predykcja w kroku ze światami: ile światów da największe G powyżej tej wartości. */
export const G_PROBE = 2;
export const ALPHA = 0.05;
/** Reguły z lekcji 1.6: próg wyniku z, mnożnik płotka, próg odpornego wyniku z. */
export const Z_RULE = 3;
export const FENCE_K = 1.5;
export const ROBUST_LIMIT = 3.5;
/** Strumienie losowości (801 i 802 zajmuje szablon karty). */
export const STREAM_FRAMES = 5;
export const STREAM_SANDBOX = 6;
export const STREAM_SANDBOX_WORLDS = 7;
export const STREAM_TRAP = 11;
export const STREAM_TRAP_WORLDS = 12;
export const STREAM_BREAK = 13;
/** Światy bez awarii: w kroku (histogram), w pułapce i piaskowni (akcje), w zadaniu z manipulacją. */
export const WORLDS = 10_000;
export const TRAP_WORLDS = 1_000;
export const SANDBOX_WORLDS = 1_000;
export const BREAK_WORLDS = 2_000;
/** Przykład granicy dla porównania z dwunastoma sesjami. */
export const N_SMALL = 6;
export const N_BIG = 100;
/** Maskowanie (pułapka 2): trzynasta sesja i dalsze dodatkowe podejrzane (piaskownica). */
export const EXTRAS: readonly number[] = [17.0, 16.8, 17.2];
/** Pojedyncze klatki: `próg + logarytmiczno-normalna (mediana, rozrzut logarytmu)`, jak w lekcji 1.6. */
export const FRAME_FLOOR = 12;
export const FRAME_MEDIAN = 4;
export const FRAME_SIGMA = 0.6;
/** Zadanie z manipulacją: 20 klatek i pięć ustawień rozrzutu logarytmu. */
export const BREAK_N = 20;
export const BREAK_SIGMAS = [0.1, 0.2, 0.3, 0.4, 0.6];
export const BREAK_THRESHOLD = 0.15;
/** Odsetek alarmów Grubbsa na średnich sesji z modelu świata przy 12 sesjach (400 000 światów, liczone poza aplikacją). */
export const SESSION_ALARM_REF = 0.064;

export interface Data {
  sessions: number[];
}
export const lessonData = (): Data => ({ sessions: [...SESSIONS] });

// ───────────────────────────── miara Grubbsa ─────────────────────────────

export interface Suspect {
  index: number;
  value: number;
  mean: number;
  sd: number;
  /** odległość od średniej w ms (bez znaku) */
  dev: number;
  g: number;
}

/** Podejrzana = wartość najdalsza od średniej; odchylenie z dzielnikiem n − 1; remis: pierwsza z brzegu. */
export function suspectOf(xs: ArrayLike<number>): Suspect {
  const m = mean(xs);
  const s = sd(xs, 1);
  let index = 0;
  let dev = -1;
  for (let i = 0; i < xs.length; i++) {
    const d = Math.abs(xs[i] - m);
    if (d > dev) {
      dev = d;
      index = i;
    }
  }
  return { index, value: xs[index], mean: m, sd: s, dev, g: dev / s };
}

/** Największy możliwy G przy n wartościach: (n − 1) / pierwiastek z n. */
export const maxG = (n: number): number => (n - 1) / Math.sqrt(n);

const CRIT = new Map<string, number>();
/** Granica odrzucenia: G, które przekracza tylko `alpha` światów bez awarii (wzór przez rozkład t o n − 2 stopniach). */
export function grubbsCritical(n: number, alpha = ALPHA): number {
  const key = `${n}/${alpha}`;
  let c = CRIT.get(key);
  if (c === undefined) {
    const t = tQuantile(1 - alpha / (2 * n), n - 2);
    c = (maxG(n) * Math.sqrt(t * t / (n - 2 + t * t)));
    CRIT.set(key, c);
  }
  return c;
}

/** t, którym wzór zamienia G (n wartości): pierwiastek z (n × (n − 2) × G² / ((n − 1)² − n × G²)). */
export function gToT(g: number, n: number): number {
  const inner = (n * (n - 2) * g * g) / ((n - 1) ** 2 - n * g * g);
  return inner > 0 ? Math.sqrt(inner) : 0;
}

/** Szansa, że G JEDNEJ z góry wybranej wartości przekroczy `g` (dwie strony): 2 × szansa t o n − 2 stopniach. */
export const pSingle = (g: number, n: number): number => Math.min(1, 2 * tSf(gToT(g, n), n - 2));

/** Wartość p testu: n razy szansa dla jednej wartości (obcięta do 1); 0, gdy G ≥ największego możliwego. */
export const pGrubbs = (g: number, n: number): number => (g >= maxG(n) ? 0 : Math.min(1, n * pSingle(g, n)));

/** G z tablicy (szybko, do światów). */
export function gOf(xs: ArrayLike<number>): number {
  const n = xs.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let ss = 0;
  let far = 0;
  for (let i = 0; i < n; i++) {
    const d = xs[i] - m;
    ss += d * d;
    if (Math.abs(d) > far) far = Math.abs(d);
  }
  return far / Math.sqrt(ss / (n - 1));
}

// ───────────────────────────── odczyty szare z lekcji 1.6 ─────────────────────────────

export interface Key {
  n: number;
  total: number;
  suspect: Suspect;
  /** odchylenie z dzielnikiem n (jak wynik z w 1.6) i wynik z */
  sd0: number;
  z0: number;
  /** suma kwadratów odchyleń i wariancja (dzielnik n − 1) */
  ss: number;
  variance: number;
  ceiling: number;
  crit: number;
  q1: number;
  q3: number;
  iqr: number;
  fence: number;
  med: number;
  madRaw: number;
  madScaled: number;
  robustDev: number;
  robustZ: number;
  /** pozostałe wartości po odjęciu podejrzanej */
  restTotal: number;
  restMean: number;
  restSd: number;
  excess: number;
  excessInSd: number;
  shift: number;
}

export function keyNumbers(xs: ArrayLike<number>): Key {
  const suspect = suspectOf(xs);
  const n = xs.length;
  const rest: number[] = [];
  for (let i = 0; i < n; i++) if (i !== suspect.index) rest.push(xs[i]);
  const box = boxplotStats(xs, FENCE_K);
  const madRaw = mad(xs);
  const madScaled = madRaw * MAD_TO_SD;
  const total = suspect.mean * n;
  const restMean = mean(rest);
  const restSd = sd(rest, 1);
  const sd0 = sd(xs, 0);
  const robustDev = suspect.value - median(xs);
  return {
    n, total, suspect, sd0, z0: suspect.dev / sd0, ss: suspect.sd ** 2 * (n - 1), variance: suspect.sd ** 2, ceiling: maxG(n), crit: grubbsCritical(n),
    q1: box.q1, q3: box.q3, iqr: box.iqr, fence: box.upperFence, med: box.median, madRaw, madScaled, robustDev, robustZ: robustDev / madScaled,
    restTotal: restMean * rest.length, restMean, restSd, excess: suspect.value - restMean, excessInSd: (suspect.value - restMean) / restSd, shift: suspect.mean - restMean,
  };
}

/** Odporny wynik z jednej wartości względem całego zbioru (NaN, gdy MAD = 0). */
export function robustZOf(xs: ArrayLike<number>, value: number): number {
  const spread = mad(xs) * MAD_TO_SD;
  return spread > 0 ? (value - median(xs)) / spread : NaN;
}

/** Liczby maskowania: zbiór z dodatkową sesją — G dla pierwotnej podejrzanej i dla największego G. */
export function maskingNumbers(xs: ArrayLike<number>, extra: number): { all: number[]; mean: number; sd: number; gOld: number; gTop: number; robustOld: number; robustExtra: number; med: number; madScaled: number } {
  const all = [...Array.from(xs), extra];
  const m = mean(all);
  const s = sd(all, 1);
  const old = Math.max(...Array.from(xs));
  return { all, mean: m, sd: s, gOld: Math.abs(old - m) / s, gTop: suspectOf(all).g, robustOld: robustZOf(all, old), robustExtra: robustZOf(all, extra), med: median(all), madScaled: mad(all) * MAD_TO_SD };
}

// ───────────────────────────── światy bez awarii ─────────────────────────────

/** G największej z n wartości z dzwonu (bez awarii). */
const buffers = new Map<number, Float64Array>();
function buffer(n: number): Float64Array {
  let b = buffers.get(n);
  if (!b) {
    b = new Float64Array(n);
    buffers.set(n, b);
  }
  return b;
}

export function nullG(rng: Rng, n: number): number {
  const b = buffer(n);
  for (let i = 0; i < n; i++) b[i] = rng.normal();
  return gOf(b);
}

export type WorldKind = 'sesje' | 'klatki';

/** Jedna wartość świata: średnia sesji (logarytmiczno-normalna o małym rozrzucie, jak w modelu świata) albo pojedyncza klatka. */
export function worldValue(z: number, kind: WorldKind, sigma: number, center: number): number {
  return kind === 'klatki' ? FRAME_FLOOR + FRAME_MEDIAN * Math.exp(sigma * z) : center * Math.exp(SESSION_FRAME_LOG_SD * z - (SESSION_FRAME_LOG_SD ** 2) / 2);
}

export function drawWorld(rng: Rng, n: number, kind: WorldKind, sigma: number, center: number): number[] {
  return Array.from({ length: n }, () => worldValue(rng.normal(), kind, sigma, center));
}

/** Reguła „odporny wynik z ponad próg” na tablicy: czy ktoś ją przekracza. */
export function robustAlarm(xs: ArrayLike<number>, limit = ROBUST_LIMIT): boolean {
  const med = median(xs);
  const spread = mad(xs) * MAD_TO_SD;
  let far = 0;
  for (let i = 0; i < xs.length; i++) far = Math.max(far, Math.abs(xs[i] - med));
  return spread > 0 ? far / spread > limit : far > 0;
}

/** `count` światów bez awarii: ile razy alarmuje Grubbs (G powyżej granicy) i reguła odpornego wyniku z. */
export function runWorlds(rng: Rng, n: number, kind: WorldKind, sigma: number, center: number, count: number): { grubbs: number; robust: number } {
  const crit = grubbsCritical(n);
  let grubbs = 0;
  let robust = 0;
  const b = buffer(n);
  for (let w = 0; w < count; w++) {
    for (let i = 0; i < n; i++) b[i] = worldValue(rng.normal(), kind, sigma, center);
    if (gOf(b) > crit) grubbs++;
    if (robustAlarm(b)) robust++;
  }
  return { grubbs, robust };
}

/** Zadanie z manipulacją: odsetek alarmów Grubbsa dla każdego rozrzutu logarytmu, na wspólnych liczbach losowych. */
export function breakRates(rng: Rng, worlds = BREAK_WORLDS, n = BREAK_N, sigmas: readonly number[] = BREAK_SIGMAS): number[] {
  const crit = grubbsCritical(n);
  const counts = sigmas.map(() => 0);
  const z = new Float64Array(n);
  const b = buffer(n);
  for (let w = 0; w < worlds; w++) {
    for (let i = 0; i < n; i++) z[i] = rng.normal();
    sigmas.forEach((sg, k) => {
      for (let i = 0; i < n; i++) b[i] = worldValue(z[i], 'klatki', sg, 0);
      if (gOf(b) > crit) counts[k]++;
    });
  }
  return counts.map((c) => c / worlds);
}

// ───────────────────────────── krzywa świata bez awarii ─────────────────────────────

const PDF_MAX = 4;
const PDF_BIN = 0.02;
export const PDF_WORLDS = 40_000;
const PDF_SMOOTH = 3;
let pdfTable: Float64Array | null = null;

/**
 * Gęstość największego G z N wartości z dzwonu — do narysowania krzywej. Tablica z 40 000 światów o stałym ziarnie,
 * wygładzona; liczona raz przy pierwszym rysunku. Liczby w tekstach (granica, p) idą ze wzoru, nie stąd.
 */
export function nullPdf(x: number): number {
  if (!pdfTable) {
    const bins = Math.round(PDF_MAX / PDF_BIN);
    const counts = new Float64Array(bins);
    const rng = new Rng(streamSeed(20_260_501, 1));
    for (let w = 0; w < PDF_WORLDS; w++) {
      const bin = Math.floor(nullG(rng, N) / PDF_BIN);
      if (bin >= 0 && bin < bins) counts[bin]++;
    }
    const table = new Float64Array(bins);
    for (let i = 0; i < bins; i++) {
      let acc = 0;
      let wsum = 0;
      for (let j = -3 * PDF_SMOOTH; j <= 3 * PDF_SMOOTH; j++) {
        const k = i + j;
        if (k < 0 || k >= bins) continue;
        const w = Math.exp(-0.5 * (j / PDF_SMOOTH) ** 2);
        acc += w * counts[k];
        wsum += w;
      }
      table[i] = acc / wsum / (PDF_WORLDS * PDF_BIN);
    }
    pdfTable = table;
  }
  const pos = x / PDF_BIN - 0.5;
  if (pos < 0 || pos >= pdfTable.length - 1) return 0;
  const lo = Math.floor(pos);
  return pdfTable[lo] + (pdfTable[lo + 1] - pdfTable[lo]) * (pos - lo);
}
