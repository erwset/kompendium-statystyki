/**
 * Lekcja 0.4 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: 300 sesji z Areny, dwie klasy sprzętu (słaby 40%, mocny 60%), średni czas klatki sesji =
 * czas strefy dla klasy (src/world: zoneFrameMs) + rozrzut między sesjami (dzwon, 2,5 ms). Dane daje
 * generator mieszanki ze src/world (generateMixture). Tu leżą stałe przebiegu, koszyki histogramu
 * i reguła garbu (wybitność szczytu jak scipy.signal.find_peaks na zliczeniach dopełnionych zerami).
 */
import type { Env } from '../../engine/types';
import { histogram, max as maxOf, min as minOf } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { zoneFrameMs } from '../../world';
import { generateMixture } from '../../world/telemetry';

// ───────────────────────────── prawda o świecie ─────────────────────────────

export const ZONE = 'arena' as const;
/** Czas klatki strefy na słabym i mocnym sprzęcie (ms). */
export const WEAK_MS = zoneFrameMs(ZONE, 0);
export const STRONG_MS = zoneFrameMs(ZONE, 2);
/** Czas klatki strefy na sprzęcie średnim (pułapka 3: świat jednego garbu). */
export const MID_MS = zoneFrameMs(ZONE, 1);
/** Udział słabego sprzętu (reszta to mocny). */
export const WEAK_SHARE = 0.4;
/** Rozrzut czasu klatki między sesjami tej samej klasy (ms). */
export const SD_MS = 2.5;
/** Liczba sesji w krokach. */
export const N_SESSIONS = 300;

// ───────────────────────────── koszyki ─────────────────────────────

/** Domyślny początek koszyków: 4 rozrzuty poniżej szybszego garbu (16 − 4 · 2,5 = 6). */
export const ORIGIN_SDS = 4;
export const ORIGIN = STRONG_MS - ORIGIN_SDS * SD_MS;
/** Szerokość koszyka w krokach 2–4 i 8 oraz domyślna w piaskownicy. */
export const WIDTH = 2;
/** Krok 5: za wąsko. Krok 6: za szeroko. Krok 7: szerokość przy przesuwaniu początku. */
export const WIDTH_NARROW = 0.25;
export const WIDTH_WIDE = 8;
export const WIDTH_ORIGIN_STEP = 4;
/** Suwak szerokości (ms) i suwak początku pierwszego koszyka (ms). */
export const WIDTH_SLIDER = { min: 0.25, max: 10, step: 0.25 };
export const ORIGIN_SLIDER = { min: 2, max: 6, step: 0.5 };
/** Piaskownica: dozwolone liczby sesji; powyżej tej liczby słupki zamiast klocków. */
export const SANDBOX_SESSIONS = [30, 100, 300, 1000, 3000];
export const BLOCKS_LIMIT = 2000;

/** Wszystkie ustawienia suwaka szerokości i suwaka początku. */
export const WIDTHS: readonly number[] = grid(WIDTH_SLIDER);
export const ORIGINS: readonly number[] = grid(ORIGIN_SLIDER);

function grid(s: { min: number; max: number; step: number }): number[] {
  const out: number[] = [];
  const n = Math.round((s.max - s.min) / s.step);
  for (let k = 0; k <= n; k++) out.push(Math.round((s.min + k * s.step) * 1000) / 1000);
  return out;
}

// ───────────────────────────── reguła garbu ─────────────────────────────

/** Garb musi wystawać o co najmniej tyle sesji… */
export const PROM_MIN = 3;
/** …i o co najmniej tyle procent najwyższego słupka. */
export const PROM_PCT = 15;

/** Krok 8: przegląd — szerokości od…do (co krok suwaka) razy wszystkie początki. */
export const CHECK_WIDTHS = { from: 1.25, to: 3.5 };
export const checkWidths = (): number[] => WIDTHS.filter((w) => w >= CHECK_WIDTHS.from - 1e-9 && w <= CHECK_WIDTHS.to + 1e-9);

/** Krok 3: sesja wyróżniona we wzorze to ta, której czas klatki leży najbliżej tej wartości. */
export const HIGHLIGHT_TARGET = 21.3;

// ───────────────────────────── strumienie ─────────────────────────────

export const STREAM_MAIN = 0;
export const STREAM_TRAP_BUILDS = 200;
export const STREAM_TRAP_RANGE = 300;
export const STREAM_TRAP_SMALL = 400;
export const STREAM_TASK = 500;
export const STREAM_TASK_PREDICT = 600;

// ───────────────────────────── pułapki i zadania ─────────────────────────────

/** Pułapka 1: dwa buildy o tym samym kształcie, różna liczba sesji. */
export const BUILDS = { old: { name: '1.4', n: 1200 }, fresh: { name: '1.5', n: 300 } };
/** Pułapka 2: udział sesji z zacięciem i mnożnik ich czasu klatki; stały zakres osi (ms). */
export const STUTTER = { share: 0.02, factor: 2.5 };
export const FIXED_RANGE: [number, number] = [6, 36];
/** Pułapka 3: mała próba ze świata jednego garbu (sprzęt średni), liczba losowań akcji. */
export const SMALL = { n: 30, big: 300, sd: 3, draws: 20 };
/** Zadanie 2: koszyki i sesja. */
export const T2 = { origin: 10, width: 2.5, value: 23.7 };
/** Zadanie 3: szerokość, dwie liczby sesji, liczba dni w pokazie. */
export const T3 = { width: 0.5, small: 300, big: 3000, days: 10 };

// ───────────────────────────── dane ─────────────────────────────

/** Średnie czasy klatki n sesji z Areny (dwie klasy sprzętu) z podanego generatora. */
export function drawSessions(rng: Rng, n: number = N_SESSIONS): Float64Array {
  return generateMixture({ n, mode: 'exact', zone: ZONE, weakShare: WEAK_SHARE, sdMs: SD_MS }, rng).value;
}

/** Dzień numer `day` (od 0) ze strumienia: kolejni potomkowie jednego generatora to niezależne dni. */
export function drawDay(env: Env, stream: number, day: number, n: number = N_SESSIONS): Float64Array {
  const r = env.rng(stream);
  let f = r.fork();
  for (let d = 0; d < day; d++) f = r.fork();
  return drawSessions(f, n);
}

// ───────────────────────────── histogram ─────────────────────────────

export interface Bins {
  /** Początek pierwszego koszyka i szerokość (ms). */
  origin: number;
  width: number;
  /** Liczba koszyków i koniec ostatniego (pierwsza krawędź nad największą wartością). */
  count: number;
  end: number;
  /** Liczba wartości w każdym koszyku. */
  counts: number[];
  /** Wartości poniżej początku (poza zakresem). */
  below: number;
  /** Wartości powyżej końca (tylko przy stałym zakresie). */
  above: number;
}

/**
 * Koszyki od `origin` co `width`, aż obejmą największą wartość (albo do `end`, gdy podany — stały zakres).
 * Koszyk obejmuje lewą krawędź, prawej nie; wartość równa ostatniej krawędzi trafia do ostatniego.
 */
export function makeBins(values: ArrayLike<number>, origin: number, width: number, end?: number): Bins {
  const top = end ?? maxOf(values);
  const count = end !== undefined ? Math.max(1, Math.round((end - origin) / width)) : Math.max(1, Math.floor((top - origin) / width) + 1);
  const last = origin + count * width;
  const h = histogram(values, { min: origin, max: last, bins: count });
  return { origin, width, count, end: last, counts: Array.from(h.counts), below: h.below, above: h.above };
}

/** Numer koszyka (od 0) wartości v — ta sama reguła krawędzi co `histogram` w src/stats; poza zakresem: −1. */
export function binOf(b: Bins, v: number): number {
  if (v < b.origin || v > b.end) return -1;
  const step = (b.end - b.origin) / b.count;
  let k = Math.min(b.count - 1, Math.floor(((v - b.origin) / (b.end - b.origin)) * b.count));
  if (v < b.origin + k * step) k--;
  else if (k < b.count - 1 && v >= b.origin + (k + 1) * step) k++;
  return k;
}

/** Lewa krawędź koszyka k (od 0). */
export const leftEdge = (b: Bins, k: number): number => b.origin + k * b.width;

export interface Peak {
  /** Numer koszyka (od 0); przy równym rzędzie słupków — środkowy (jak scipy). */
  index: number;
  height: number;
  /** Wybitność: o ile słupki opadają, zanim zacznie się wyższy garb albo koniec wykresu. */
  prominence: number;
}

/**
 * Wszystkie szczyty zliczeń z wybitnością — jak scipy.signal.find_peaks na zliczeniach dopełnionych zerem
 * z obu stron: szczyt = słupek (lub równy rząd słupków) wyższy od obu sąsiadów; wybitność = wysokość minus
 * wyższe z dwóch „dołków" (najniższy słupek po każdej stronie, zanim zacznie się słupek wyższy od szczytu).
 */
export function allPeaks(counts: ArrayLike<number>): Peak[] {
  const x = [0, ...Array.from(counts), 0];
  const out: Peak[] = [];
  let i = 1;
  while (i < x.length - 1) {
    if (x[i - 1] < x[i]) {
      let ahead = i + 1;
      while (ahead < x.length - 1 && x[ahead] === x[i]) ahead++;
      if (x[ahead] < x[i]) {
        const at = Math.floor((i + ahead - 1) / 2);
        const h = x[at];
        let leftMin = h;
        for (let j = at - 1; j >= 0 && x[j] <= h; j--) leftMin = Math.min(leftMin, x[j]);
        let rightMin = h;
        for (let j = at + 1; j < x.length && x[j] <= h; j++) rightMin = Math.min(rightMin, x[j]);
        out.push({ index: at - 1, height: h, prominence: h - Math.max(leftMin, rightMin) });
        i = ahead;
        continue;
      }
    }
    i++;
  }
  return out;
}

/** Najwyższy słupek. */
export const tallest = (counts: ArrayLike<number>): number => (counts.length > 0 ? maxOf(counts) : 0);

/** Próg wybitności: większa z liczb PROM_MIN i PROM_PCT% najwyższego słupka. */
export const promThreshold = (counts: ArrayLike<number>): number => Math.max(PROM_MIN, (PROM_PCT / 100) * tallest(counts));

/** Garby według reguły (porównanie na liczbach całkowitych: wybitność × 100 ≥ 15 × najwyższy słupek). */
export function humps(counts: ArrayLike<number>): Peak[] {
  const top = tallest(counts);
  return allPeaks(counts).filter((p) => p.prominence >= PROM_MIN && p.prominence * 100 >= PROM_PCT * top);
}

export const humpCount = (values: ArrayLike<number>, origin: number, width: number): number => humps(makeBins(values, origin, width).counts).length;

/** Liczba garbów przy każdej szerokości z suwaka (stały początek). */
export function humpsByWidth(values: ArrayLike<number>, origin: number = ORIGIN): number[] {
  return WIDTHS.map((w) => humpCount(values, origin, w));
}

/** Liczba garbów przy każdym początku z suwaka (stała szerokość). */
export function humpsByOrigin(values: ArrayLike<number>, width: number): number[] {
  return ORIGINS.map((a) => humpCount(values, a, width));
}

/** Szerokości, przy których reguła widzi dokładnie dwa garby dla KAŻDEGO początku z suwaka. */
export function widthsTwoEverywhere(values: ArrayLike<number>): number[] {
  return WIDTHS.filter((w) => ORIGINS.every((a) => humpCount(values, a, w) === 2));
}

/** Kolejne wartości z siatki zebrane w przedziały: [1,25; 1,5; 1,75; 3] → [[1,25; 1,75], [3; 3]]. */
export function runsOf(values: readonly number[], all: readonly number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const v of values) {
    const k = all.indexOf(v);
    const last = out[out.length - 1];
    if (last && all.indexOf(last[1]) === k - 1) last[1] = v;
    else out.push([v, v]);
  }
  return out;
}

/**
 * Sesja wyróżniona we wzorze numeru koszyka: najbliżej `target`, a przy tym taka, że wartość zaokrąglona
 * do setnych wpada do tego samego koszyka co prawdziwa (wtedy rachunek z liczb na ekranie daje ten koszyk).
 */
export function pickHighlight(values: ArrayLike<number>, b: Bins, target: number = HIGHLIGHT_TARGET): number {
  let best = -1;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    const k = binOf(b, v);
    if (k < 0 || Math.floor((round2(v) - b.origin) / b.width) !== k) continue;
    if (best < 0 || Math.abs(v - target) < Math.abs(values[best] - target)) best = i;
  }
  return best < 0 ? 0 : best;
}

export const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Najmniejsza i największa wartość. */
export const extent = (values: ArrayLike<number>): [number, number] => [minOf(values), maxOf(values)];

/** Pułapka 2: czasy klatki z zacięciem — dokładnie STUTTER.share sesji (losowo wybranych) ma czas × factor. */
export function withStutter(values: ArrayLike<number>, rng: Rng): { values: Float64Array; stutter: Uint8Array } {
  const n = values.length;
  const k = Math.round(STUTTER.share * n);
  const order = rng.shuffle(Array.from({ length: n }, (_, i) => i));
  const stutter = new Uint8Array(n);
  for (let j = 0; j < k; j++) stutter[order[j]] = 1;
  const out = Float64Array.from(values, (v, i) => (stutter[i] ? v * STUTTER.factor : v));
  return { values: out, stutter };
}

/** Pułapka 3: n sesji ze świata jednego garbu (Arena, sprzęt średni). */
export function drawOneHump(rng: Rng, n: number): Float64Array {
  return Float64Array.from({ length: n }, () => rng.normal(MID_MS, SMALL.sd));
}

/** Zadanie 2: lewa krawędź koszyka wartości. */
export const leftEdgeOf = (origin: number, width: number, v: number): number => origin + Math.floor((v - origin) / width) * width;
