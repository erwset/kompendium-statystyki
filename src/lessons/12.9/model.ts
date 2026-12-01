/**
 * LEKCJA 12.9 „Kierunki” — model: dane Tarasu i Areny oraz rachunki na strzałkach (bez tekstów).
 *
 * Kąty odchylenia to kąty kompasu: 0° = na widok, rosną zgodnie z ruchem wskazówek zegara (patrząc z góry).
 * Funkcje z stats/circular.ts liczą na „kącie na kole”: średnia z cosinusów = „w przód”, średnia z sinusów = „w prawo”.
 * Kąty kompasu podajemy im wprost (zamiana na kąt matematyczny odwróciłaby tylko znak wyniku i trzeba by go odwracać
 * z powrotem). Wyjątek: yawPitchToVector, gdzie odchylenie rośnie przeciwnie do wskazówek, więc dostaje −odchylenie.
 * Świat sceny: x w prawo, y w górę, „do przodu” = −z.
 */
import type { Env, Params, Vec3 } from '../../engine/types';
import {
  besselRatio,
  circularMean,
  circularStd,
  circularVariance,
  meanResultantLength,
  sphericalMean,
  toDegrees,
  toRadians,
  vonMisesFit,
  vonMisesSamples,
  yawPitchToVector,
} from '../../stats/circular';
import { randomVonMisesFisher } from '../../world';

// ───────────────────────────── dane ─────────────────────────────

/** Taras: kąty odchylenia ośmiu graczy (stopnie kompasu). */
export const TARAS: readonly number[] = [355, 5, 15, 350, 20, 0, 345, 10];
/** Drugi zestaw: ten sam średni kierunek, większy rozrzut. */
export const ZESTAW2: readonly number[] = [300, 330, 0, 30, 60];
/** Zadanie główne: pięciu graczy przy wejściu na Taras. */
export const ZADANIE: readonly number[] = [340, 355, 10, 20, 30];
/** Zadanie z predykcją: dwóch graczy (10° i 20°) odwraca się do wyjścia. */
export const ZADANIE_ODWR: readonly number[] = [340, 355, 190, 200, 30];
/** Arena: odchylenia trzech graczy wokół hologramu i ich wspólne pochylenie (stopnie nad poziomem). */
export const ARENA_YAWS: readonly number[] = [0, 120, 240];
export const ARENA_PITCH = 80;

export const STEP_ORDER = ['strzalki', 'rozrzut', 'dzwon', 'sfera', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const DEG_PER_RAD = 180 / Math.PI;
export const wrap360 = (x: number): number => ((x % 360) + 360) % 360;

// ───────────────────────────── kąty na kole ─────────────────────────────

export interface Circ {
  n: number;
  /** Sumy cosinusów („w przód”) i sinusów („w prawo”). */
  sumCos: number;
  sumSin: number;
  meanCos: number;
  meanSin: number;
  /** Długość wypadkowej (suma strzałek). */
  len: number;
  /** R̄ = długość wypadkowej / liczba strzałek. */
  rbar: number;
  /** Średni kierunek w (−180°, 180°]; NaN, gdy strzałki się znoszą (R̄ = 0). */
  meanDeg: number;
  variance: number;
  /** Odchylenie kołowe w radianach i stopniach (NaN przy R̄ = 0). */
  sdRad: number;
  sdDeg: number;
  /** Zwykła (zła) średnia i zwykłe odchylenie standardowe kątów liczonych jak liczby (przez n). */
  plainMean: number;
  plainSd: number;
}

const TINY = 1e-9;

export function circStats(deg: readonly number[]): Circ {
  const rad = deg.map(toRadians);
  const n = deg.length;
  let sumCos = 0;
  let sumSin = 0;
  let sum = 0;
  for (const r of rad) {
    sumCos += Math.cos(r);
    sumSin += Math.sin(r);
  }
  for (const d of deg) sum += d;
  const plainMean = sum / n;
  let ss = 0;
  for (const d of deg) ss += (d - plainMean) ** 2;
  const rbar = meanResultantLength(rad);
  const defined = rbar > TINY;
  return {
    n,
    sumCos,
    sumSin,
    meanCos: sumCos / n,
    meanSin: sumSin / n,
    len: Math.hypot(sumCos, sumSin),
    rbar: defined ? rbar : 0,
    meanDeg: defined ? toDegrees(circularMean(rad)) : NaN,
    variance: defined ? circularVariance(rad) : 1,
    sdRad: defined ? circularStd(rad) : NaN,
    sdDeg: defined ? toDegrees(circularStd(rad)) : NaN,
    plainMean,
    plainSd: Math.sqrt(ss / n),
  };
}

/** Kąty „widziane” z obróconym zerem skali (0° leży o `by` stopni dalej): to samo koło, inna numeracja. */
export const shiftZero = (deg: readonly number[], by: number): number[] => deg.map((d) => wrap360(d + by));

/** Szerokość zestawu kierunków (od najbardziej w lewo do najbardziej w prawo), gdy leżą po jednej stronie „tyłu”. */
export function spanDeg(deg: readonly number[]): number {
  const s = deg.map((d) => (wrap360(d + 180) - 180)); // −180…180, 0 = widok
  return Math.max(...s) - Math.min(...s);
}

// ───────────────────────────── rozkład von Misesa ─────────────────────────────

export const KAPPA_MAX = 50;
export const fitKappa = (deg: readonly number[]): number => vonMisesFit(deg.map(toRadians)).kappa;
export const KAPPA_TARAS = fitKappa(TARAS);
export const KAPPA_ZESTAW2 = fitKappa(ZESTAW2);
/** Domyślne κ suwaka: κ z danych Tarasu, zaokrąglone do kroku suwaka (0,1). */
export const KAPPA_DEFAULT = Math.round(KAPPA_TARAS * 10) / 10;
export const SIM_N = 60;
const STREAM_SIM = 1;

/** Oczekiwana średnia długość wypadkowej modelu o skupieniu κ. */
export const modelR = (kappa: number): number => (kappa <= 0 ? 0 : besselRatio(kappa));
/** Dokładne odchylenie kołowe modelu o skupieniu κ (stopnie); dla κ = 0 nieskończone. */
export const modelSdDeg = (kappa: number): number => (kappa <= 0 ? Infinity : toDegrees(Math.sqrt(-2 * Math.log(modelR(kappa)))));
/** Gęstość von Misesa nad okręgiem: kierunek kompasu `deg`, średni kierunek `mu`. */
export { vonMisesPdf } from '../../stats/circular';

/** Kierunki wylosowane z modelu o średnim kierunku Tarasu i skupieniu κ (stopnie 0…360). */
export function simAngles(env: Env, kappa: number, mu: number): number[] {
  return Array.from(vonMisesSamples(SIM_N, toRadians(mu), kappa, env.rng(STREAM_SIM)), (a) => wrap360(toDegrees(a)));
}

/** Suwak κ z lekcji: bez NaN, w zakresie. */
export const kappaOf = (params: Params): number => {
  const k = Number(params.kappa);
  return Number.isFinite(k) ? Math.min(KAPPA_MAX, Math.max(0, k)) : KAPPA_DEFAULT;
};

// ───────────────────────────── kierunki w 3D ─────────────────────────────

/** Kierunek patrzenia (w prawo; w górę; do widza = −przód) z odchylenia kompasu i pochylenia. */
export function dir3(yawDeg: number, pitchDeg: number): Vec3 {
  const v = yawPitchToVector(-toRadians(yawDeg), toRadians(pitchDeg));
  return [v[0] + 0, v[1] + 0, v[2] + 0]; // „+ 0” zamienia −0 na 0
}

export interface Sph {
  n: number;
  /** Suma wektorów jednostkowych. */
  sum: Vec3;
  len: number;
  rbar: number;
  /** Średni kierunek jako wektor długości 1; null, gdy wektory się znoszą. */
  mean: Vec3 | null;
  /** Pochylenie średniego kierunku (stopnie nad poziomem), NaN bez średniego kierunku. */
  pitch: number;
  /** Odchylenie kompasu średniego kierunku; NaN, gdy leży pionowo albo go nie ma. */
  yaw: number;
}

export function sphStats(dirs: readonly Vec3[]): Sph {
  const n = dirs.length;
  const sum: Vec3 = [0, 0, 0];
  for (const d of dirs) for (let k = 0; k < 3; k++) sum[k] += d[k];
  const len = Math.hypot(sum[0], sum[1], sum[2]);
  const defined = len > TINY * n;
  const mv = defined ? sphericalMean(dirs).meanVector : null;
  const mean = mv ? ([mv[0], mv[1], mv[2]] as Vec3) : null;
  const flat = mean ? Math.hypot(mean[0], mean[2]) : 0;
  return {
    n,
    sum,
    len,
    rbar: defined ? meanResultantLength(dirs) : 0,
    mean,
    pitch: mean ? toDegrees(Math.asin(Math.max(-1, Math.min(1, mean[1])))) : NaN,
    yaw: mean && flat > 1e-6 ? wrap360(toDegrees(Math.atan2(mean[0], -mean[2]))) : NaN,
  };
}

export const arenaDirs = (pitch: number): Vec3[] => ARENA_YAWS.map((y) => dir3(y, pitch));
export const ARENA = sphStats(arenaDirs(ARENA_PITCH));
/** Osobne rachunki: odchylenia (R̄ odchyleń) i zwykła średnia odchyleń. */
export const ARENA_YAW = circStats(ARENA_YAWS);

// ───────────────────────────── piaskownica ─────────────────────────────

export interface SandParams {
  n: number;
  mu: number;
  kappa: number;
  pitch: number;
  opposite: boolean;
  flip: boolean;
  sphere: boolean;
}

/** Ustawienia domyślne piaskownicy (też gdy test podaje tylko część suwaków). */
export const SAND_DEFAULTS = { n: 8, mu: 0, kappa: KAPPA_DEFAULT, pitch: ARENA_PITCH, opposite: false, flip: false, sphere: false };

export function sandParams(p: Params): SandParams {
  const num = (k: 'n' | 'mu' | 'kappa' | 'pitch'): number => (Number.isFinite(Number(p[k])) && p[k] !== undefined ? Number(p[k]) : SAND_DEFAULTS[k]);
  const flag = (k: 'opposite' | 'flip' | 'sphere'): boolean => (p[k] === undefined ? SAND_DEFAULTS[k] : p[k] === true);
  return {
    n: Math.max(2, Math.round(num('n'))),
    mu: wrap360(num('mu')),
    kappa: Math.min(KAPPA_MAX, Math.max(0, num('kappa'))),
    pitch: Math.min(90, Math.max(-90, num('pitch'))),
    opposite: flag('opposite'),
    flip: flag('flip'),
    sphere: flag('sphere'),
  };
}

export interface SandData {
  draw: number;
  angles: number[];
  dirs: Vec3[];
}

const STREAM_SAND = 2;

/** Jedno losowanie piaskownicy (numer `draw` = „nowe losowanie”): kąty na tarczy i kierunki na sferze. */
export function sandData(env: Env, draw: number): SandData {
  const { n, mu, kappa, pitch, opposite } = sandParams(env.params);
  const root = env.rng(STREAM_SAND);
  for (let i = 0; i < draw; i++) {
    root.fork();
    root.fork();
  }
  const rngAngles = root.fork();
  const rngDirs = root.fork();
  const raw = vonMisesSamples(n, toRadians(mu), kappa, rngAngles);
  const angles = Array.from(raw, (a, i) => wrap360(toDegrees(a) + (opposite && i % 2 === 1 ? 180 : 0)));
  const mean = dir3(mu, pitch);
  const anti: Vec3 = [-mean[0], -mean[1], -mean[2]];
  const dirs = Array.from({ length: n }, (_, i) => randomVonMisesFisher(opposite && i % 2 === 1 ? anti : mean, kappa, rngDirs));
  return { draw, angles, dirs };
}

/** Zwykła średnia i zwykłe odchylenie, gdy skala kątów zaczyna się `shift` stopni dalej; wynik w numeracji kompasu. */
export function plainStats(angles: readonly number[], shift: number): { mean: number; sd: number } {
  const c = circStats(shiftZero(angles, shift));
  return { mean: wrap360(c.plainMean - shift), sd: c.plainSd };
}
