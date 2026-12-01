/**
 * Lekcja 6.9 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Część A (próbki w sesjach): 20 sesji Areny (drawSessionFrames: poziom według sprzętu 25 / 20 / 16 ms + szum
 * sesji 2 ms), w każdej 50 próbek = poziom + szum klatek 4 ms (DEFAULT_BEFORE_AFTER.sampleSdMs), zaokrąglone do 0,1 ms.
 * Bootstrap po wierszach — `bootstrap` z estimate.ts, po sesjach — `clusterBootstrap`. Oba losują numery tak jak
 * rng.int(0, n − 1), więc numery k-tego losowania da się odtworzyć ze świeżego strumienia (animacje).
 * „Prawda” — 1 000 nowych badań z generatora; średnia 50 próbek sesji to poziom + szum klatek / √50 (ten sam
 * rozkład co średnia z 50 osobnych próbek, bez zaokrąglania do 0,1 ms).
 * Część B (szereg minut): generateSeries z timeline.ts — 480 minut, poziom 20 ms, odchylenie 1,5 ms, pamięć 0,8;
 * bootstrap blokowy — `blockBootstrap` (bloki zaczynają się w dowolnej minucie, wersja Künscha).
 * Część C: maksimum długości sesji z 30 sesji tygodnia (2 000 sesji, drawSessionDurations) i średni czas klatki
 * z 5 sesji (100 prób z prawdy, przedział percentylowy z każdej).
 */
import { mean, sd } from '../../stats/describe';
import { blockBootstrap, bootstrap, clusterBootstrap, type BootstrapResult } from '../../stats/estimate';
import type { Rng } from '../../stats/rng';
import { designEffect, effectiveSampleSize } from '../../stats/sampling';
import {
  DEFAULT_BEFORE_AFTER,
  ar1EffectiveSize,
  drawSessionDurations,
  drawSessionFrames,
  generateClusteredSamples,
  generateSeries,
  sessionFramesTruth,
} from '../../world';

// ───────────────────────────── pomocniki liczbowe ─────────────────────────────

/** Wartość zaokrąglona do d miejsc — liczba „z ekranu”, żeby rachunki z pokazanych liczb się zgadzały. */
export const shown = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const round1 = (x: number): number => Math.round(x * 10) / 10;

/** Odchylenie standardowe (dzielenie przez n − 1); przy mniej niż dwóch wartościach 0. */
export const sdOf = (xs: ArrayLike<number>): number => (xs.length < 2 ? 0 : sd(xs));

// ───────────────────────────── przebieg ─────────────────────────────

export const STREAM_DATA = 1;
export const STREAM_ROWS = 2;
export const STREAM_SESS = 3;
export const STREAM_TRUTH = 4;
export const STREAM_SERIES = 5;
export const STREAM_MIN = 6;
export const STREAM_BLOCK = 7;
export const STREAM_MAX = 8;
export const STREAM_SMALL = 9;

export const STEP_ORDER = ['tysiac', 'wiersze', 'prawda', 'dlaczego', 'grupowy', 'blokowy', 'porazki', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Poziom przedziału (%). */
export const LEVEL = 95;
/** Losowań bootstrapu w krokach. */
export const B = 2000;

// ───────────────────────────── część A: próbki w sesjach ─────────────────────────────

export const G = 20;
export const M = 50;
export const ROWS = G * M;
export const SAMPLE_SD = DEFAULT_BEFORE_AFTER.sampleSdMs;
const ARENA = sessionFramesTruth();
/** Prawdziwa średnia Areny (ms) i wariancja poziomów sesji (ms²). */
export const TRUE_MEAN = ARENA.mean;
export const LEVEL_VAR = ARENA.spreadSq;
export const NOISE_VAR = SAMPLE_SD ** 2;
/** Nowe badania z generatora (krok 3). */
export const TRUTH_REPS = 1000;

/**
 * Rachunki części A na liczbach pokazanych (wariancje do 2 miejsc, korelacja do 3, efekt schematu do 1):
 * każde kolejne działanie startuje z liczby, którą widać na ekranie.
 */
export const CALC_A = (() => {
  const between = shown(LEVEL_VAR, 2);
  const within = shown(NOISE_VAR, 2);
  const total = shown(between + within, 2);
  const trueSe = shown(Math.sqrt(between / G + within / ROWS), 3);
  const rowSe = shown(Math.sqrt(total) / Math.sqrt(ROWS), 3);
  const icc = shown(between / total, 3);
  const deff = shown(designEffect(icc, M).deff, 1);
  const sqrtDeff = shown(Math.sqrt(deff), 2);
  const neff = effectiveSampleSize(ROWS, deff).effective;
  return { between, within, total, trueSe, rowSe, ratio: trueSe / rowSe, icc, deff, sqrtDeff, neff };
})();

export interface StudyA {
  /** Klasa sprzętu sesji (0 słaby, 1 średni, 2 mocny) i jej prawdziwy poziom (ms). */
  hardware: Uint8Array;
  levels: Float64Array;
  /** Próbki: sesja po sesji, po m na sesję (ms, 0,1). */
  values: Float64Array;
  /** Numer sesji każdej próbki. */
  session: Uint16Array;
}

/** g sesji Areny po m próbek. */
export function drawStudy(rng: Rng, g = G, m = M): StudyA {
  const lv = drawSessionFrames(g, rng, { decimals: null });
  const values = new Float64Array(g * m);
  const session = new Uint16Array(g * m);
  for (let s = 0; s < g; s++) {
    for (let j = 0; j < m; j++) {
      values[s * m + j] = round1(lv.frameMs[s] + SAMPLE_SD * rng.normal());
      session[s * m + j] = s;
    }
  }
  return { hardware: lv.hardware, levels: lv.frameMs, values, session };
}

/** Średnie sesji (z ich próbek). */
export function sessionMeans(values: ArrayLike<number>, g: number): Float64Array {
  const m = values.length / g;
  const out = new Float64Array(g);
  for (let s = 0; s < g; s++) {
    let t = 0;
    for (let j = 0; j < m; j++) t += values[s * m + j];
    out[s] = t / m;
  }
  return out;
}

const meanStat = (x: Float64Array): number => mean(x);

/** Bootstrap po wierszach: losuj pojedyncze próbki. */
export const rowBoot = (values: ArrayLike<number>, rng: Rng, b = B): BootstrapResult => bootstrap(values, meanStat, { rng, resamples: b, level: LEVEL / 100 });

/** Bootstrap grupowy: losuj całe grupy (`groups[i]` — grupa próbki i). */
export const groupBoot = (values: ArrayLike<number>, groups: ArrayLike<number>, rng: Rng, b = B): BootstrapResult =>
  clusterBootstrap(values, groups, meanStat, { rng, resamples: b, level: LEVEL / 100 });

/** Numery wylosowane w losowaniach 0…count−1 (po `size` numerów 0…n−1) — ten sam ciąg co bootstrap i clusterBootstrap. */
export function firstDraws(rng: Rng, n: number, size: number, count: number): Uint16Array {
  const out = new Uint16Array(size * count);
  for (let k = 0; k < out.length; k++) out[k] = rng.int(0, n - 1);
  return out;
}

/** Krok 3: średnie z `reps` nowych badań po g sesji × m próbek (każde badanie z osobnego potomka `parent`). */
export function truthMeans(parent: Rng, reps = TRUTH_REPS, g = G, m = M): Float64Array {
  const out = new Float64Array(reps);
  const noise = SAMPLE_SD / Math.sqrt(m);
  for (let k = 0; k < reps; k++) {
    const r = parent.fork();
    const lv = drawSessionFrames(g, r, { decimals: null }).frameMs;
    let t = 0;
    for (let s = 0; s < g; s++) t += lv[s] + noise * r.normal();
    out[k] = t / g;
  }
  return out;
}

/** Prawdziwe odchylenie średniej z g sesji po m próbek (rachunek). */
export const trueSeA = (g: number, m: number): number => Math.sqrt(LEVEL_VAR / g + NOISE_VAR / (g * m));
/** Odchylenie, które widzi bootstrap po wierszach (rachunek). */
export const rowSeA = (g: number, m: number): number => Math.sqrt(LEVEL_VAR + NOISE_VAR) / Math.sqrt(g * m);

export type Unit = 'wiersz' | 'sesja' | 'uzytkownik' | 'blok';

export interface Interval {
  lo: number;
  hi: number;
  hit: boolean;
}

/** Pamięć podręczna pokazów „100 prób z prawdy” (czyste obliczenie, klucz = wszystkie wejścia). */
const coverCache = new Map<string, Interval[]>();

/**
 * „100 prób z prawdy” dla części A: `tries` nowych badań po g sesji × m próbek, w każdym bootstrap (`b` losowań)
 * po wierszach albo po sesjach i przedział percentylowy; trafienie = przedział obejmuje prawdziwą średnią.
 * `onEach` pozwala akcji oddawać stany pośrednie (wołane po każdej próbie).
 */
export function coverA(seed: number, stream: number, parent: () => Rng, unit: 'wiersz' | 'sesja', tries: number, b: number, m = M, g = G): Interval[] {
  const key = `${seed}|${stream}|${unit}|${tries}|${b}|${m}|${g}`;
  const hit = coverCache.get(key);
  if (hit) return hit;
  const p = parent();
  const out: Interval[] = [];
  for (let k = 0; k < tries; k++) out.push(coverOne(p.fork(), unit, b, m, g));
  coverCache.set(key, out);
  return out;
}

/** Jedna próba z prawdy (część A). */
export function coverOne(r: Rng, unit: 'wiersz' | 'sesja', b: number, m = M, g = G): Interval {
  const st = drawStudy(r, g, m);
  const res = unit === 'wiersz' ? rowBoot(st.values, r, b) : groupBoot(st.values, st.session, r, b);
  return { lo: res.lower, hi: res.upper, hit: res.lower <= TRUE_MEAN && TRUE_MEAN <= res.upper };
}

// ───────────────────────────── część B: szereg minut ─────────────────────────────

export const MINUTES = 480;
export const SERIES_LEVEL = 20;
export const SERIES_SD = 1.5;
export const PHI = 0.8;
/** Długości bloku na suwaku kroku 6 (min) i domyślna. */
export const BLOCKS: readonly number[] = [1, 5, 15, 30, 60];
export const BLOCK_DEFAULT = 30;

/** Szereg 480 minut z „pamięcią” (bez rytmów — sam poziom i szum). */
export function drawMinutes(rng: Rng, phi = PHI, minutes = MINUTES): Float64Array {
  return generateSeries(
    { points: minutes, level: SERIES_LEVEL, noiseSd: SERIES_SD, noiseAutocorrelation: phi, weeklyAmplitude: 0, dailyAmplitude: 0, label: 'średni czas klatki w Arenie' },
    rng,
  ).value;
}

/** Bootstrap blokowy (blok 1 = zwykły bootstrap po minutach). */
export const blockBoot = (series: ArrayLike<number>, L: number, rng: Rng, b = B): BootstrapResult => blockBootstrap(series, L, meanStat, { rng, resamples: b, level: LEVEL / 100 });

/** Ile bloków składa się na jedno losowanie (ostatni przycięty). */
export const blocksPerDraw = (L: number, n = MINUTES): number => Math.ceil(n / L);

/** Początki bloków pierwszego losowania — ten sam ciąg co blockBootstrap (rng.int(0, n − L)). */
export function firstBlockStarts(rng: Rng, L: number, n = MINUTES): Uint16Array {
  const k = blocksPerDraw(L, n);
  const out = new Uint16Array(k);
  for (let i = 0; i < k; i++) out[i] = L === n ? 0 : rng.int(0, n - L);
  return out;
}

/** Rachunki części B: efektywna liczebność do 1 miejsca, odchylenia do 3. */
export const CALC_B = (() => {
  const neff = shown(ar1EffectiveSize(MINUTES, PHI), 1);
  // z dokładnej efektywnej liczebności (nie z zaokrąglonej): 1,5 / √53,83 = 0,2044 → 0,204
  const trueSe = shown(SERIES_SD / Math.sqrt(ar1EffectiveSize(MINUTES, PHI)), 3);
  const minuteSe = shown(SERIES_SD / Math.sqrt(MINUTES), 3);
  return { neff, trueSe, minuteSe };
})();

/** Prawdziwe odchylenie średniej z n minut przy pamięci phi (rachunek z efektywnej liczebności). */
export const trueSeB = (phi: number, n = MINUTES): number => SERIES_SD / Math.sqrt(ar1EffectiveSize(n, phi));

// ───────────────────────────── część C: porażki ─────────────────────────────

/** Sesji w tygodniu (populacja) i w próbie do maksimum. */
export const WEEK = 2000;
export const MAX_N = 30;
/** Szansa, że losowanie ze zwracaniem n z n zawiera daną sesję: 1 − (1 − 1/n)^n. */
export const containChance = (n: number): number => 1 - (1 - 1 / n) ** n;
/** Mała próba i pokaz „100 prób z prawdy”. */
export const SMALL_N = 5;
export const SMALL_BIG_N = 10;
export const TRIES = 100;
export const SMALL_B = 1000;

export interface MaxCase {
  sample: Float64Array;
  sampleMax: number;
  weekMax: number;
  maxima: Float64Array;
  lo: number;
  hi: number;
  /** Ile losowań zawiera największą sesję próby. */
  withMax: number;
}

/** Tydzień 2 000 sesji (min, 0,1), próba = n pierwszych (sesje są niezależne, więc to próba losowa). */
export function maxCase(rng: Rng, n = MAX_N, b = B): MaxCase {
  const week = Float64Array.from(drawSessionDurations(WEEK, rng), round1);
  const sample = week.slice(0, n);
  let sampleMax = -Infinity;
  for (const v of sample) sampleMax = Math.max(sampleMax, v);
  let weekMax = -Infinity;
  for (const v of week) weekMax = Math.max(weekMax, v);
  const res = bootstrap(sample, (x) => Math.max(...x), { rng, resamples: b, level: LEVEL / 100 });
  let withMax = 0;
  for (const v of res.distribution) if (v === sampleMax) withMax++;
  return { sample, sampleMax, weekMax, maxima: res.distribution, lo: res.lower, hi: res.upper, withMax };
}

/** `tries` prób po n sesji (średni czas klatki sesji), z każdej przedział percentylowy dla średniej. */
export function smallCase(parent: Rng, n = SMALL_N, tries = TRIES, b = SMALL_B): Interval[] {
  const out: Interval[] = [];
  for (let k = 0; k < tries; k++) {
    const r = parent.fork();
    const x = drawSessionFrames(n, r, { decimals: null }).frameMs;
    const res = rowBoot(x, r, b);
    out.push({ lo: res.lower, hi: res.upper, hit: res.lower <= TRUE_MEAN && TRUE_MEAN <= res.upper });
  }
  return out;
}

export const hitsOf = (xs: readonly Interval[]): number => xs.filter((x) => x.hit).length;

// ───────────────────────────── kotwice (symulacje offline, numpy) ─────────────────────────────

/**
 * Wyniki 400–1 000 powtórzeń całego badania (numpy, poza lekcją; tests/lessons/6.9.test.ts sprawdza je
 * zgrubnie na kilkunastu ziarnach). Teksty mówią o nich „ok.”.
 */
export const ANCHOR = {
  rowsCover: 29,
  sessCover: 93,
  minuteCover: 51,
  block5Cover: 79,
  block30Cover: 88,
  small5Cover: 83,
  small10Cover: 90,
  /** Odchylenie wyników bootstrapu szeregu przy blokach 1, 5 i 30 min. */
  minuteSd: 0.067,
  block5Sd: 0.127,
  block30Sd: 0.175,
} as const;

// ───────────────────────────── piaskownica: dane ─────────────────────────────

export type DataKind = 'sesje' | 'uzytkownicy' | 'minuty';
/** Sesji jednego użytkownika (dane „użytkownicy z wieloma sesjami”). */
export const SESSIONS_PER_USER = 4;
/** Całkowite odchylenie próbki w piaskownicy (jak w części A: √(15,05 + 16)). */
export const TOTAL_SD = Math.sqrt(LEVEL_VAR + NOISE_VAR);

export interface SandData {
  values: Float64Array;
  /** Numer sesji i numer użytkownika każdego wiersza (dla minut: numer minuty, użytkownik 0). */
  session: Uint32Array;
  user: Uint32Array;
}

export const usersOf = (g: number): number => Math.ceil(g / SESSIONS_PER_USER);

/**
 * Dane piaskownicy. Sesje: generateClusteredSamples (poziomy z dzwonu, udział wariancji między sesjami = share).
 * Użytkownicy: trzy piętra — użytkownik, sesja, próbka; między użytkownikami i między sesjami po połowie `share`.
 */
export function drawSand(kind: DataKind, g: number, m: number, share: number, phi: number, rng: Rng): SandData {
  if (kind === 'minuty') {
    const values = drawMinutes(rng, phi);
    return { values, session: Uint32Array.from(values, (_, i) => i), user: new Uint32Array(values.length) };
  }
  if (kind === 'sesje') {
    const d = generateClusteredSamples({ sessions: g, samplesPerSession: m, mean: TRUE_MEAN, totalSd: TOTAL_SD, withinSessionCorrelation: share }, rng);
    return { values: d.value, session: d.session, user: Uint32Array.from(d.session, (s) => Math.floor(s / SESSIONS_PER_USER)) };
  }
  const users = usersOf(g);
  const uSd = Math.sqrt(share / 2) * TOTAL_SD;
  const sSd = Math.sqrt(share / 2) * TOTAL_SD;
  const wSd = Math.sqrt(1 - share) * TOTAL_SD;
  const uLevel = Float64Array.from({ length: users }, () => TRUE_MEAN + uSd * rng.normal());
  const values = new Float64Array(g * m);
  const session = new Uint32Array(g * m);
  const user = new Uint32Array(g * m);
  for (let s = 0; s < g; s++) {
    const u = Math.floor(s / SESSIONS_PER_USER);
    const lv = uLevel[u] + sSd * rng.normal();
    for (let j = 0; j < m; j++) {
      values[s * m + j] = lv + wSd * rng.normal();
      session[s * m + j] = s;
      user[s * m + j] = u;
    }
  }
  return { values, session, user };
}

/** Jednostka dopuszczalna dla danych (inaczej najbliższa sensowna). */
export function unitFor(kind: DataKind, unit: Unit): Unit {
  if (kind === 'minuty') return unit === 'wiersz' ? 'wiersz' : 'blok';
  if (kind === 'sesje') return unit === 'wiersz' ? 'wiersz' : 'sesja';
  return unit === 'blok' ? 'uzytkownik' : unit;
}

/** Bootstrap piaskownicy dla danej jednostki. */
export function sandBoot(d: SandData, unit: Unit, block: number, rng: Rng, b: number): BootstrapResult {
  if (unit === 'wiersz') return rowBoot(d.values, rng, b);
  if (unit === 'sesja') return groupBoot(d.values, d.session, rng, b);
  if (unit === 'uzytkownik') return groupBoot(d.values, d.user, rng, b);
  return blockBoot(d.values, Math.min(block, d.values.length), rng, b);
}

/** Prawdziwe odchylenie średniej (rachunek) i to, co dałyby niezależne wiersze. */
export function sandTruth(kind: DataKind, g: number, m: number, share: number, phi: number): { se: number; naive: number; deff: number; neff: number; n: number } {
  if (kind === 'minuty') {
    const neff = ar1EffectiveSize(MINUTES, phi);
    const se = SERIES_SD / Math.sqrt(neff);
    return { se, naive: SERIES_SD / Math.sqrt(MINUTES), deff: MINUTES / neff, neff, n: MINUTES };
  }
  const n = g * m;
  const v = TOTAL_SD ** 2;
  const variance = kind === 'sesje' ? v * (share / g + (1 - share) / n) : v * (share / 2 / usersOf(g) + share / 2 / g + (1 - share) / n);
  const naive = TOTAL_SD / Math.sqrt(n);
  const deff = variance / naive ** 2;
  return { se: Math.sqrt(variance), naive, deff, neff: n / deff, n };
}

/** Prawda z symulacji: średnie z `reps` nowych zestawów danych (ich odchylenie = prawdziwe odchylenie średniej). */
export function sandTruthMeans(kind: DataKind, g: number, m: number, share: number, phi: number, parent: Rng, reps: number): Float64Array {
  const means = new Float64Array(reps);
  const w = Math.sqrt(1 - share) * TOTAL_SD / Math.sqrt(m);
  for (let k = 0; k < reps; k++) {
    const r = parent.fork();
    if (kind === 'minuty') {
      means[k] = mean(drawMinutes(r, phi));
      continue;
    }
    let t = 0;
    if (kind === 'sesje') {
      const bSd = Math.sqrt(share) * TOTAL_SD;
      for (let s = 0; s < g; s++) t += TRUE_MEAN + bSd * r.normal() + w * r.normal();
    } else {
      const half = Math.sqrt(share / 2) * TOTAL_SD;
      const users = usersOf(g);
      const uLevel = Float64Array.from({ length: users }, () => half * r.normal());
      for (let s = 0; s < g; s++) t += TRUE_MEAN + uLevel[Math.floor(s / SESSIONS_PER_USER)] + half * r.normal() + w * r.normal();
    }
    means[k] = t / g;
  }
  return means;
}

// ───────────────────────────── zadania (stałe treści) ─────────────────────────────

/** Zadanie 2: 20 sesji po 50 próbek, korelacja wewnątrzgrupowa 0,5. */
export const Z2 = { g: 20, m: 50, icc: 0.5 } as const;
export const Z2_DEFF = designEffect(Z2.icc, Z2.m).deff;
export const Z2_ANSWER = shown(Math.sqrt(Z2_DEFF), 2);
/** Zadanie 3: werdykt „trafione” dla liczby przedziałów, które objęły prawdę. */
export const Z3_HIT: [number, number] = [18, 42];
/** Zadanie 3: losowań bootstrapu na badanie. */
export const Z3_B = 100;
/** Zadanie 4: przez ile minut sąsiednie minuty są do siebie podobne, i liczba minut. */
export const Z4 = { memory: [10, 15], minutes: MINUTES, good: [30, 60], long: 240 } as const;
/** Zadanie 5: raport retencji. */
export const Z5 = { sessions: 5000, users: 800, share: 62, lo: 60.7, hi: 63.3, heavy: 40 } as const;
