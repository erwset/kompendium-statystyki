/**
 * Lekcja 12.1 — model. Wskaźnik „próbka w Arenie” w danych zagnieżdżonych: próbka → sesja → gracz.
 * Upodobanie gracza ~ beta wokół 0,40 (korelacja w graczu), upodobanie sesji ~ beta wokół upodobania gracza
 * (dodatkowa korelacja w sesji), próbki w Arenie w sesji ~ dwumianowy(próbek w sesji, upodobanie sesji).
 * Liczone na zliczeniach — bez generowania miliona pozycji. Bez tekstów.
 */
import type { Env } from '../../engine/types';
import { normalQuantile, normalSf, sampleBeta, sampleBinomial, sampleStandardGamma, tSf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { designEffectTruth, iccTruth, randomPointInBox, zoneBox, type Vec3 } from '../../world';

export const P_ARENA = 0.4;
/** Wariancja jednej próbki-wskaźnika: 0,4 × 0,6. */
export const VAR_ONE = P_ARENA * (1 - P_ARENA);
export const GROUP = 100;
export const SESSIONS = 5;
export const SAMPLES = 1000;
export const ICC_USER = 0.1;
export const ICC_EXTRA = 0.2;
export const WORLDS = 1000;
export const ALPHA = 0.05;
/** 1,96 — granica testu dwustronnego na poziomie 0,05. */
export const Z95 = normalQuantile(1 - ALPHA / 2);
export const SHOWN_PER_GROUP = 5;
export const SHOWN_DOTS = 40;
export const STREAM_DATA = 1;
export const STREAM_DOTS = 2;
export const STREAM_SIM = 3;
export const DEFAULT_SEED_X = 11;

export const STEP_ORDER = ['pytanie', 'hierarchia', 'podobienstwo', 'blad', 'swiaty', 'gracze', 'jednostka', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Poziomy testu: 0 próbki, 1 sesje, 2 gracze. */
export type Level = 0 | 1 | 2;
export const LEVELS: readonly Level[] = [0, 1, 2];

export interface Design {
  /** graczy na grupę */
  group: number;
  /** sesji na gracza */
  sessions: number;
  /** próbek na sesję */
  samples: number;
  iccUser: number;
  iccExtra: number;
  /** prawdziwa różnica (mocny − słaby) jako ułamek */
  diff: number;
}
export const BASE: Design = { group: GROUP, sessions: SESSIONS, samples: SAMPLES, iccUser: ICC_USER, iccExtra: ICC_EXTRA, diff: 0 };

// ───────────────────────────── kotwice ze wzorów ─────────────────────────────

/** Łączna korelacja próbek jednej sesji = w graczu + (1 − w graczu) × dodatkowa. */
export const iccSession = (d: Design): number => iccTruth(d.iccUser, d.iccExtra).withinSession;
export const samplesPerGroup = (d: Design): number => d.group * d.sessions * d.samples;
export function deffOf(d: Design): number {
  return designEffectTruth(d.group * d.sessions, d.group, d.samples, iccTruth(d.iccUser, d.iccExtra)).designEffect;
}
/** Efektywna liczebność na grupę = próbek w grupie / efekt schematu. */
export const effectiveOf = (d: Design): number => samplesPerGroup(d) / deffOf(d);
/** Rozrzut (wariancja) udziału jednego gracza. */
export function playerVar(d: Design): number {
  const k = d.sessions, m = d.samples, u = d.iccUser, s = d.iccExtra;
  return VAR_ONE * (u + ((1 - u) * s) / k + ((1 - u) * (1 - s)) / (k * m));
}
/** Rozrzut udziału jednej sesji. */
export function sessionVar(d: Design): number {
  const r = iccSession(d);
  return VAR_ONE * (r + (1 - r) / d.samples);
}
/** Błędy standardowe różnicy grup: prawdziwy i taki, jaki zakłada test na danym poziomie. */
export const seTrue = (d: Design): number => Math.sqrt((2 * playerVar(d)) / d.group);
export const seNaive = (d: Design): number => Math.sqrt((2 * VAR_ONE) / samplesPerGroup(d));
export const seSessions = (d: Design): number => Math.sqrt((2 * sessionVar(d)) / (d.group * d.sessions));
export const seAssumed = (d: Design, level: Level): number => (level === 0 ? seNaive(d) : level === 1 ? seSessions(d) : seTrue(d));
/** O ile wariancja różnicy jest większa, niż myśli test po sesjach: 1 + (sesji − 1) × korelacja w graczu / rozrzut sesji. */
export const sessionMultiplier = (d: Design): number => (seTrue(d) / seSessions(d)) ** 2;
/** Szansa alarmu testu na danym poziomie (wzór na dzwonie; przy różnicy 0 — odsetek fałszywych alarmów). */
export function alarmRate(d: Design, level: Level): number {
  const t = seTrue(d), a = Z95 * seAssumed(d, level);
  return normalSf((a - d.diff) / t) + normalSf((a + d.diff) / t);
}

// ───────────────────────────── dane kroków (dokładnie: beta + dwumianowy) ─────────────────────────────

export interface Study {
  design: Design;
  /** upodobanie każdego gracza (najpierw grupa słaby, potem mocny) */
  pref: number[];
  /** próbki w Arenie: gracz i, sesja j → counts[i × sesji + j] */
  counts: number[];
}

const clampP = (p: number): number => Math.min(1 - 1e-9, Math.max(1e-9, p));
function around(rng: Rng, mean: number, icc: number): number {
  if (icc <= 0) return mean;
  const c = 1 / icc - 1;
  return clampP(sampleBeta(rng, mean * c, (1 - mean) * c));
}

export function drawStudy(d: Design, rng: Rng): Study {
  const pref: number[] = [], counts: number[] = [];
  for (let i = 0; i < 2 * d.group; i++) {
    const mu = P_ARENA + (i < d.group ? -d.diff / 2 : d.diff / 2);
    const q = around(rng, mu, d.iccUser);
    pref.push(q);
    for (let j = 0; j < d.sessions; j++) counts.push(sampleBinomial(rng, d.samples, around(rng, q, d.iccExtra)));
  }
  return { design: d, pref, counts };
}
export const studyOf = (env: Env): Study => drawStudy(BASE, env.rng(STREAM_DATA));

/** Udziały sesji w grupie (0 słaby, 1 mocny). */
export function sessionShares(st: Study, g: 0 | 1): number[] {
  const { group, sessions, samples } = st.design;
  return st.counts.slice(g * group * sessions, (g + 1) * group * sessions).map((c) => c / samples);
}
/** Próbki gracza w Arenie (suma po jego sesjach). */
export function playerCount(st: Study, i: number): number {
  const k = st.design.sessions;
  let s = 0;
  for (let j = 0; j < k; j++) s += st.counts[i * k + j];
  return s;
}
export const playerTotal = (st: Study): number => st.design.sessions * st.design.samples;
export function playerShares(st: Study, g: 0 | 1): number[] {
  const out: number[] = [];
  for (let i = g * st.design.group; i < (g + 1) * st.design.group; i++) out.push(playerCount(st, i) / playerTotal(st));
  return out;
}
export function groupCount(st: Study, g: 0 | 1): number {
  let s = 0;
  for (let i = g * st.design.group; i < (g + 1) * st.design.group; i++) s += playerCount(st, i);
  return s;
}

export interface TwoProp { p0: number; p1: number; pooled: number; se: number; z: number; p: number }
/** Test dwóch odsetków na próbkach (z), jak w każdym narzędziu, któremu podamy surową tabelę. */
export function twoPropTest(x0: number, n0: number, x1: number, n1: number): TwoProp {
  const p0 = x0 / n0, p1 = x1 / n1, pooled = (x0 + x1) / (n0 + n1);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n0 + 1 / n1));
  const z = (p1 - p0) / se;
  return { p0, p1, pooled, se, z, p: 2 * normalSf(Math.abs(z)) };
}

// ───────────────────────────── kropki na podłodze ─────────────────────────────

/** Pokazani gracze: pierwszych pięciu z każdej grupy (indeksy w Study). */
export function shownPlayers(d: Design = BASE): number[] {
  const out: number[] = [];
  for (let g = 0; g < 2; g++) for (let i = 0; i < SHOWN_PER_GROUP; i++) out.push(g * d.group + i);
  return out;
}
/** Kolumna (x) pokazanego gracza nr c (0…9) na podłodze Areny. */
const ARENA = zoneBox('arena');
export const COL_W = (ARENA.max[0] - ARENA.min[0]) / (2 * SHOWN_PER_GROUP);
export const colX = (c: number): number => ARENA.min[0] + (c + 0.5) * COL_W;
export const sessionX = (c: number, j: number, k: number = SESSIONS): number => colX(c) + (j - (k - 1) / 2) * (COL_W / (k + 0.5));
/** Pas „poza Areną” przy wejściu z Tunelu. */
export const OUT_Z: [number, number] = [ARENA.max[2] + 0.3, ARENA.max[2] + 1.9];

export interface Dot { pos: Vec3; arena: boolean }
/** 40 kropek na każdą sesję pokazanych graczy: w Arenie tyle, ile wynosi udział całej sesji (z 1 000 próbek). */
export function drawDots(st: Study, rng: Rng): Dot[][] {
  const { sessions: k, samples: m } = st.design;
  const half = COL_W / (k + 0.5) / 2 - 0.02;
  const out: Dot[][] = [];
  shownPlayers(st.design).forEach((i, c) => {
    for (let j = 0; j < k; j++) {
      const x = sessionX(c, j, k), inArena = Math.round((SHOWN_DOTS * st.counts[i * k + j]) / m);
      const dots: Dot[] = [];
      for (let n = 0; n < SHOWN_DOTS; n++) {
        const arena = n < inArena;
        const box = arena
          ? { min: [x - half, 0.05, ARENA.min[2] + 0.3] as Vec3, max: [x + half, 0.05, ARENA.max[2] - 0.3] as Vec3 }
          : { min: [x - half, 0.05, OUT_Z[0]] as Vec3, max: [x + half, 0.05, OUT_Z[1]] as Vec3 };
        dots.push({ pos: randomPointInBox(box, rng), arena });
      }
      out.push(dots);
    }
  });
  return out;
}

// ───────────────────────────── 1 000 światów (szybko: udziały z dzwonu o tych samych rozrzutach) ─────────────────────────────

export interface Worlds {
  design: Design;
  /** ile światów już policzono */
  done: number;
  /** różnica mocny − słaby (ułamek) w każdym świecie */
  diff: number[];
  /** alarm testu: [poziom][świat] */
  alarm: [boolean[], boolean[], boolean[]];
}
export const emptyWorlds = (d: Design): Worlds => ({ design: d, done: 0, diff: [], alarm: [[], [], []] });

/** Welch z podsumowań: dwustronne p. */
function welchP(m0: number, v0: number, n0: number, m1: number, v1: number, n1: number): number {
  const a = v0 / n0, b = v1 / n1, se = Math.sqrt(a + b);
  if (!(se > 0)) return 1;
  const df = (a + b) ** 2 / ((a * a) / (n0 - 1) + (b * b) / (n1 - 1));
  return 2 * tSf(Math.abs((m1 - m0) / se), df);
}

/**
 * Jeden świat. Udział gracza = średnia + odchyłka gracza + średnia odchyłek jego sesji (dzwon o rozrzutach z modelu);
 * suma kwadratów odchyłek sesji wokół średniej gracza — z rozkładu chi-kwadrat (tyle samo informacji, co losowanie każdej sesji).
 */
function oneWorld(d: Design, rng: Rng): { diff: number; alarm: [boolean, boolean, boolean] } {
  const G = d.group, k = d.sessions, u = d.iccUser, s = d.iccExtra;
  const sdU = Math.sqrt(VAR_ONE * u);
  const varW = VAR_ONE * (1 - u) * s + (VAR_ONE * (1 - u) * (1 - s)) / d.samples;
  const sdWbar = Math.sqrt(varW / k);
  const mean = [0, 0], vP = [0, 0], vS = [0, 0];
  for (let g = 0; g < 2; g++) {
    const mu = P_ARENA + (g === 0 ? -d.diff / 2 : d.diff / 2);
    const xs: number[] = [];
    let sum = 0;
    for (let i = 0; i < G; i++) {
      const x = mu + sdU * rng.normal() + sdWbar * rng.normal();
      xs.push(x);
      sum += x;
    }
    const m = sum / G;
    let ss = 0;
    for (const x of xs) ss += (x - m) ** 2;
    const ssw = k > 1 && varW > 0 ? varW * 2 * sampleStandardGamma(rng, (G * (k - 1)) / 2) : 0;
    mean[g] = m;
    vP[g] = ss / (G - 1);
    vS[g] = (k * ss + ssw) / (G * k - 1);
  }
  const n = samplesPerGroup(d), pooled = Math.min(1 - 1e-9, Math.max(1e-9, (mean[0] + mean[1]) / 2));
  const z = (mean[1] - mean[0]) / Math.sqrt(pooled * (1 - pooled) * (2 / n));
  return {
    diff: mean[1] - mean[0],
    alarm: [Math.abs(z) > Z95, welchP(mean[0], vS[0], G * k, mean[1], vS[1], G * k) < ALPHA, welchP(mean[0], vP[0], G, mean[1], vP[1], G) < ALPHA],
  };
}

/** Dolicza światy do `upTo` (nowy obiekt; stary bez zmian). */
export function extendWorlds(w: Worlds, upTo: number, rng: Rng): Worlds {
  const diff = w.diff.slice(), alarm: Worlds['alarm'] = [w.alarm[0].slice(), w.alarm[1].slice(), w.alarm[2].slice()];
  for (let i = w.done; i < upTo; i++) {
    const r = oneWorld(w.design, rng);
    diff.push(r.diff);
    LEVELS.forEach((l) => alarm[l].push(r.alarm[l]));
  }
  return { design: w.design, done: Math.max(w.done, upTo), diff, alarm };
}
export const alarmCount = (w: Worlds, level: Level): number => w.alarm[level].filter(Boolean).length;

const worldsCache = new Map<number, Worlds>();
/** 1 000 światów bez różnicy dla kroku 5 — liczone raz na ziarno. */
export function stepWorlds(env: Env): Worlds {
  let w = worldsCache.get(env.seed);
  if (!w) {
    w = extendWorlds(emptyWorlds(BASE), WORLDS, env.rng(STREAM_SIM));
    worldsCache.set(env.seed, w);
  }
  return w;
}
