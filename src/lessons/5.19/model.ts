/**
 * Lekcja 5.19 — czyste obliczenia: pole czasu klatki na podłodze Areny, rozmieszczenia punktów i powtórzenia.
 *
 * Pole: czas klatki = 20 ms + losowe gładkie pole o odchyleniu 4 ms i korelacji exp(−odległość / zasięg).
 * Pole powstaje jako suma losowych fal (losowe cechy Fouriera): kierunek i długość każdej fali losujemy z rozkładu t
 * z jednym stopniem swobody (to widmo korelacji wykładniczej w dwóch wymiarach), więc średnia po losowaniach pól
 * daje dokładnie korelację exp(−odległość / zasięg). Pole można policzyć w dowolnym punkcie, a jego średnia po
 * całej podłodze ma wzór zamknięty. (Zamiast rozkładu Choleskiego na 1 344 węzłach: ten sam model, ale 500 pól
 * liczy się w ułamku sekundy.)
 *
 * Skupiska: środek skupiska losowy w całej podłodze, punkty w kole o danym promieniu, a punkty, które wypadłyby
 * poza podłogę, odbijają się od ściany. Odbicie sprawia, że KAŻDY punkt jest jednostajnie losowy na podłodze, więc
 * rachunek z lekcji 5.8 (efekt schematu = 1 + (punktów w skupisku − 1) × korelacja wewnątrz skupiska) jest dokładny.
 *
 * Sprawdzone w Pythonie (4 000 powtórzeń): zmienność pola 13,57 ms², skupiska 10 × 100 przy promieniu 0,5 m:
 * rozrzut 1,03 ms, efektywna liczebność 12,9 (z korelacji wewnątrz skupiska 0,77 po zaokrągleniu: 13,0);
 * 100 rozrzuconych: 0,37 ms, 100 (wzór i symulacja zgodne w 8 układach).
 */
import { mean, sd } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { zoneBox } from '../../world';

const FLOOR = zoneBox('arena');
export const X0 = FLOOR.min[0], X1 = FLOOR.max[0], Z0 = FLOOR.min[2], Z1 = FLOOR.max[2];
export const W = X1 - X0, D = Z1 - Z0, AREA = W * D;
export const BASE_MS = 20, SD_MS = 4, RANGE_M = 2, WAVES = 32;
export const CLUSTERS = 10, PER_CLUSTER = 100, RADIUS = 0.5, N_SCATTER = 100, N_CLUSTERED = CLUSTERS * PER_CLUSTER;
export const NODE_STEP = 0.25, NODES_X = Math.round(W / NODE_STEP) + 1, NODES_Z = Math.round(D / NODE_STEP) + 1;
export const DISTANCES = [0.25, 1, 2, 6] as const;
export const STREAM_FIELD = 1, STREAM_CLUSTERS = 2, STREAM_SCATTER = 3, STREAM_RUNS = 4, STREAM_TRAP = 5;
export const REPS_STEP = 120,   // krok 3 liczy się poniżej 300 ms (karta, rozdz. 6)
 REPS_SANDBOX = 500, REPS_ZONES = 100;
export const HIST_BINS = 32;

export const STEP_ORDER = ['sasiedzi', 'zestawy', 'powtorzenia', 'liczebnosc', 'ile-sensu', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Korelacja wartości w dwóch miejscach odległych o `d`: model wykładniczy. */
export const corr = (d: number, range: number): number => Math.exp(-d / range);

// ───────────────────────────── pole ─────────────────────────────

export interface Field { range: number; sd: number; wx: Float64Array; wz: Float64Array; ph: Float64Array; amp: number }

export function makeField(rng: Rng, range: number, sdMs: number): Field {
  const wx = new Float64Array(WAVES), wz = new Float64Array(WAVES), ph = new Float64Array(WAVES);
  for (let k = 0; k < WAVES; k++) {
    const h = Math.max(Math.abs(rng.normal()), 1e-6);
    wx[k] = rng.normal() / (range * h);
    wz[k] = rng.normal() / (range * h);
    ph[k] = rng.float() * 2 * Math.PI;
  }
  return { range, sd: sdMs, wx, wz, ph, amp: sdMs * Math.sqrt(2 / WAVES) };
}

/** Odchylenie pola od 20 ms w punkcie (x, z). */
export function valueAt(f: Field, x: number, z: number): number {
  let a = 0;
  for (let k = 0; k < WAVES; k++) a += Math.cos(f.wx[k] * x + f.wz[k] * z + f.ph[k]);
  return a * f.amp;
}

/** Średnia odchylenia pola po CAŁEJ podłodze (całka z fal po prostokącie, wzór zamknięty). */
export function floorMean(f: Field): number {
  let total = 0;
  for (let k = 0; k < WAVES; k++) {
    const part = (w: number, lo: number, hi: number): [number, number] =>
      Math.abs(w) < 1e-9 ? [hi - lo, 0] : [(Math.sin(w * hi) - Math.sin(w * lo)) / w, (Math.cos(w * lo) - Math.cos(w * hi)) / w];
    const [ar, ai] = part(f.wx[k], X0, X1), [br, bi] = part(f.wz[k], Z0, Z1);
    total += Math.cos(f.ph[k]) * (ar * br - ai * bi) - Math.sin(f.ph[k]) * (ar * bi + ai * br);
  }
  return (f.amp * total) / AREA;
}

const cbarCache = new Map<number, number>();
/** Średnia korelacja dwóch losowych miejsc na podłodze (całka podwójna, 280 × 120 kratek różnic). */
export function meanCorr(range: number): number {
  const hit = cbarCache.get(range);
  if (hit !== undefined) return hit;
  const nx = 280, nz = 120, hx = W / nx, hz = D / nz;
  let s = 0;
  for (let i = 0; i < nx; i++) {
    const dx = (i + 0.5) * hx;
    for (let j = 0; j < nz; j++) {
      const dz = (j + 0.5) * hz;
      s += corr(Math.hypot(dx, dz), range) * (1 - dx / W) * (1 - dz / D);
    }
  }
  const v = (4 * s * hx * hz) / AREA;
  cbarCache.set(range, v);
  return v;
}

/** Zmienność pola wewnątrz podłogi (średnio): odchylenie² × (1 − średnia korelacja dwóch miejsc). */
export const fieldVariance = (range: number, sdMs: number): number => sdMs * sdMs * (1 - meanCorr(range));

// ───────────────────────────── rozmieszczenia ─────────────────────────────

export type Kind = 'grupki' | 'rozrzucone' | 'siatka';
export interface Layout { kind: Kind; clusters: number; perCluster: number; radius: number }
export interface Pts { x: number[]; z: number[]; group: number[] }

export const CLUSTER_LAYOUT: Layout = { kind: 'grupki', clusters: CLUSTERS, perCluster: PER_CLUSTER, radius: RADIUS };
export const SCATTER_LAYOUT: Layout = { kind: 'rozrzucone', clusters: 1, perCluster: N_SCATTER, radius: RADIUS };
export const pointCount = (l: Layout): number => l.clusters * l.perCluster;

/** Odbicie od ściany: położenie v przesunięte poza [lo, lo + len] wraca do środka. */
function fold(v: number, lo: number, len: number): number {
  const t = (((v - lo) % (2 * len)) + 2 * len) % (2 * len);
  return lo + (t > len ? 2 * len - t : t);
}
function diskOffset(rng: Rng, r: number): [number, number] {
  const a = rng.float() * 2 * Math.PI, d = r * Math.sqrt(rng.float());
  return [d * Math.cos(a), d * Math.sin(a)];
}

/** Środki skupisk losowane najpierw (nie zależą od liczby punktów ani promienia), potem punkty każdego skupiska z własnego potomka generatora. */
export function clusterPoints(clusters: number, perCluster: number, radius: number, rng: Rng): Pts {
  const out: Pts = { x: [], z: [], group: [] };
  const centers = Array.from({ length: clusters }, () => [X0 + rng.float() * W, Z0 + rng.float() * D] as const);
  centers.forEach(([cx, cz], c) => {
    const r = rng.fork();
    for (let j = 0; j < perCluster; j++) {
      const [dx, dz] = diskOffset(r, radius);
      out.x.push(fold(cx + dx, X0, W)); out.z.push(fold(cz + dz, Z0, D)); out.group.push(c);
    }
  });
  return out;
}
export function scatterPoints(n: number, rng: Rng): Pts {
  const out: Pts = { x: [], z: [], group: [] };
  for (let i = 0; i < n; i++) { out.x.push(X0 + rng.float() * W); out.z.push(Z0 + rng.float() * D); out.group.push(-1); }
  return out;
}
/** Regularna siatka o jak najbliższej proporcji podłogi, nie więcej niż n punktów (w środkach kratek). */
export function gridPoints(n: number): Pts {
  const gz = Math.max(1, Math.round(Math.sqrt((n * D) / W))), gx = Math.max(1, Math.floor(n / gz));
  const out: Pts = { x: [], z: [], group: [] };
  for (let i = 0; i < gx; i++) for (let j = 0; j < gz; j++) { out.x.push(X0 + ((i + 0.5) * W) / gx); out.z.push(Z0 + ((j + 0.5) * D) / gz); out.group.push(-1); }
  return out;
}
export function placePoints(l: Layout, rng: Rng): Pts {
  if (l.kind === 'grupki') return clusterPoints(l.clusters, l.perCluster, l.radius, rng);
  if (l.kind === 'siatka') return gridPoints(pointCount(l));
  return scatterPoints(pointCount(l), rng);
}

/** Odchylenie pola w każdym punkcie zestawu. */
export const valuesAt = (f: Field, p: Pts): number[] => p.x.map((x, i) => valueAt(f, x, p.z[i]));
export const errorOf = (f: Field, p: Pts): number => mean(valuesAt(f, p)) - floorMean(f);

// ───────────────────────────── rachunek z lekcji 5.8 ─────────────────────────────

const iccCache = new Map<string, number>();
/**
 * Korelacja wewnątrz skupiska: (średnia korelacja dwóch punktów jednego skupiska − średnia korelacja dwóch miejsc
 * podłogi) / (1 − średnia korelacja dwóch miejsc podłogi). Pierwszy składnik liczony losowaniem 60 000 par
 * ze stałym ziarnem (z odbiciem od ścian), więc wynik nie zależy od ziarna lekcji.
 */
export function pairCorrInCluster(range: number, radius: number): number {
  const key = `${range}|${radius}`;
  const hit = iccCache.get(key);
  if (hit !== undefined) return hit;
  const rng = new Rng(20190519), N = 60000;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const cx = X0 + rng.float() * W, cz = Z0 + rng.float() * D, [a, b] = diskOffset(rng, radius), [c, d] = diskOffset(rng, radius);
    s += corr(Math.hypot(fold(cx + a, X0, W) - fold(cx + c, X0, W), fold(cz + b, Z0, D) - fold(cz + d, Z0, D)), range);
  }
  if (iccCache.size > 200) iccCache.clear();
  iccCache.set(key, s / N);
  return s / N;
}
export function clusterIcc(range: number, radius: number): number {
  const c = meanCorr(range);
  return (pairCorrInCluster(range, radius) - c) / (1 - c);
}
/** Korelacja wewnątrz skupiska w zapisie lekcji: dwa miejsca po przecinku (z niej liczone są wszystkie dalsze liczby). */
export const clusterIccShown = (range: number, radius: number): number => Number(clusterIcc(range, radius).toFixed(2));
export const designEffectOf = (perCluster: number, icc: number): number => 1 + (perCluster - 1) * icc;

/** Efektywna liczebność z rachunku (grupki, rozrzucone); siatka: brak wzoru (NaN). */
export function neffTheory(l: Layout, range: number): number {
  const n = pointCount(l);
  if (l.kind === 'rozrzucone') return n;
  if (l.kind === 'siatka') return NaN;
  return routeFromIcc(l.clusters, l.perCluster, clusterIccShown(range, l.radius)).neff;   // ten sam rachunek i zaokrąglenia co w krokach
}
/** Typowy rozrzut błędu ze wzoru: pierwiastek z (zmienność pola / efektywna liczebność). */
export const spreadTheory = (l: Layout, range: number, sdMs: number): number => Math.sqrt(fieldVariance(range, sdMs) / neffTheory(l, range));
/** Rozrzut błędu, gdyby punkty były niezależne: odchylenie pola / pierwiastek z liczby punktów. */
export const naiveSpread = (range: number, sdMs: number, n: number): number => Math.sqrt(fieldVariance(range, sdMs) / n);

// ───────────────────────────── powtórzenia ─────────────────────────────

/** Błędy `count` kolejnych powtórzeń dla każdego układu: nowe pole i nowe rozmieszczenie w każdym powtórzeniu (to samo pole dla wszystkich układów). */
export function repeatChunk(layouts: readonly Layout[], range: number, sdMs: number, count: number, rng: Rng, grid?: ReadonlyArray<Pts | undefined>): number[][] {
  const out = layouts.map(() => [] as number[]);
  for (let r = 0; r < count; r++) {
    const f = makeField(rng, range, sdMs), truth = floorMean(f);
    layouts.forEach((l, i) => {
      const p = l.kind === 'siatka' ? (grid?.[i] ?? gridPoints(pointCount(l))) : placePoints(l, rng);
      let s = 0;
      for (let k = 0; k < p.x.length; k++) s += valueAt(f, p.x[k], p.z[k]);
      out[i].push(s / p.x.length - truth);
    });
  }
  return out;
}

/** Ile powtórzeń zmieści się w budżecie obliczeń (przy bardzo wielu punktach — mniej niż żądane). */
export function repsFor(layouts: readonly Layout[], wanted: number): number {
  const cost = layouts.reduce((a, l) => a + pointCount(l), 0);
  return Math.max(40, Math.min(wanted, Math.floor(600_000 / Math.max(1, cost))));
}

const runCache = new Map<string, number[][]>();
/** Powtórzenia z pamięcią podręczną (kroki cofane i powtarzane liczą się tylko raz). */
export function repeatCached(key: string, layouts: readonly Layout[], range: number, sdMs: number, reps: number, rng: Rng): number[][] {
  const hit = runCache.get(key);
  if (hit) return hit;
  const res = repeatChunk(layouts, range, sdMs, reps, rng);
  if (runCache.size > 30) runCache.clear();
  runCache.set(key, res);
  return res;
}

export const spreadOf = (errors: readonly number[]): number => sd(errors, 0);

export interface HistCounts { counts: number[]; clipped: number; half: number }
/** Histogram błędów od −half do +half w HIST_BINS równych przedziałach; reszta liczona osobno. */
export function histCounts(errors: readonly number[], half: number): HistCounts {
  const counts = new Array<number>(HIST_BINS).fill(0);
  let clipped = 0;
  for (const e of errors) {
    const b = Math.floor(((e + half) / (2 * half)) * HIST_BINS);
    if (b < 0 || b >= HIST_BINS) clipped++; else counts[b]++;
  }
  return { counts, clipped, half };
}
/** Połowa osi histogramu: całkowita liczba ms obejmująca ok. 3,2 typowego rozrzutu. */
export const histHalf = (spread: number): number => Math.max(1, Math.ceil(3.2 * spread));

/** Odsetek powtórzeń, w których |błąd| ≤ granica. */
export const shareWithin = (errors: readonly number[], limit: number): number => errors.filter((e) => Math.abs(e) <= limit).length / errors.length;

// ───────────────────────────── zestaw punktów z wartościami ─────────────────────────────

/** Punkty pomiarów razem z odchyleniem pola w każdym z nich (stan lekcji: policzone raz). */
export interface PointSet { pts: Pts; values: number[] }
export const pointSet = (f: Field, pts: Pts): PointSet => ({ pts, values: valuesAt(f, pts) });
/** Oszacowanie średniej podłogi z zestawu: średnia z odchyleń (do 20 ms dodaje widok). */
export const estimateOf = (s: PointSet): number => mean(s.values);

// ───────────────────────────── rachunki pokazywane w tekstach ─────────────────────────────

const r = (x: number, d: number): number => Number(x.toFixed(d));
/** Zmienność pola przy ustawieniach lekcji, ms² (jedno miejsce po przecinku, jak w tekstach). */
export const VAR_SHOWN = r(fieldVariance(RANGE_M, SD_MS), 1);
/** Efektywna liczebność z rozrzutu błędu: wszystko z pokazanych liczb (rozrzut do 0,01 ms, kwadrat dokładnie, 4 miejsca). */
export function routeFromSpread(spread: number): { shown: number; square: number; neff: number } {
  const shown = r(spread, 2), square = r(shown * shown, 4);
  return { shown, square, neff: VAR_SHOWN / square };
}
/** Rachunek z lekcji 5.8: efekt schematu = 1 + (punktów w grupce − 1) × korelacja; efektywna liczebność = punkty / efekt schematu. */
export function routeFromIcc(clusters: number, perCluster: number, icc: number): { deff: number; deffShown: number; n: number; neff: number; limit: number } {
  const deff = 1 + (perCluster - 1) * icc, deffShown = r(deff, 1), n = clusters * perCluster;
  return { deff, deffShown, n, neff: n / deffShown, limit: clusters / icc };
}

