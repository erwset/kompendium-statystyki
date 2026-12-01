/**
 * Lekcja 14.10 — model: mecze dwóch drużyn (drawMultiplayerMatches), porównanie „z karabinem − bez”
 * z błędem naiwnym i grupowym (CR1), regresja na udział rywali z karabinem i lekka symulacja powtórzeń.
 * Bez tekstów. Liczby pokazywane na ekranie są zaokrąglone TUTAJ raz (pole `shown`), a wszystko, co z nich wynika
 * (różnica, połowa przedziału, efekt schematu), liczone jest z liczb pokazanych, żeby rachunek na ekranie się zgadzał.
 */
import type { Env } from '../../engine/types';
import { tQuantile } from '../../stats/dist';
import { clusterCovariance, linearRegression } from '../../stats/models';
import type { Rng } from '../../stats/rng';
import { drawMultiplayerMatches, drawPlayerPopulation, type MatchRandomizationUnit, type MultiplayerMatches } from '../../world/players';

export const MATCHES = 400, TEAM = 4, SERVERS = 12, MATCH_SD = 3, GRID_COLS = 20;
export const DIRECT = 2, SPILL = -1.5, SPILL_ECONOMY = 1.5;
export const HAND_LEVEL = 20, REPS = 300;
export const STREAM_POP = 1, STREAM_MATCHES = 2, STREAM_REPS = 3;
export const DEFAULT_SEED_X = 4;
export const SALT = 1410;

export const UNITS = ['player', 'team', 'match', 'server'] as const;
export type Unit = (typeof UNITS)[number];
export const UNIT_NAME: Record<Unit, string> = { player: 'gracz', team: 'drużyna', match: 'mecz', server: 'serwer' };
export const UNIT_OF: Record<Unit, string> = { player: 'graczy', team: 'drużyn', match: 'meczów', server: 'serwerów' };

export const STEP_ORDER = ['test-graczy', 'jeden-mecz', 'wdrozenie', 'gospodarka', 'cale-mecze', 'cena', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Wynik gracza w meczu bez szumu: poziom + efekt bezpośredni × [ma zmianę] + efekt przelewający się × udział rywali ze zmianą. */
export const playerScore = (level: number, direct: number, has: number, spill: number, share: number): number => level + direct * has + spill * share;
export const totalEffect = (direct: number, spill: number): number => direct + spill;

export interface Cfg { unit: Unit; direct: number; spill: number; matches: number; teamSize: number; servers: number; matchSd: number }
export const BASE_CFG: Cfg = { unit: 'player', direct: DIRECT, spill: SPILL, matches: MATCHES, teamSize: TEAM, servers: SERVERS, matchSd: MATCH_SD };

// ───────────────────────────── świat (z pamięcią podręczną) ─────────────────────────────

export interface World {
  cfg: Cfg;
  m: MultiplayerMatches;
  rows: number;
  /** Wynik gracza ponad średnią jego meczu (wysokość słupka). */
  dev: Float64Array;
  /** Wynik gracza = 10 × umiejętność (z populacji) — do lekkiej symulacji powtórzeń. */
  skill10: Float64Array;
  key: Int32Array;
  keyCount: number;
}

const worlds = new Map<string, World>();
function keysOf(m: MultiplayerMatches, unit: Unit, c: Cfg, rows: number): { key: Int32Array; count: number } {
  const key = new Int32Array(rows);
  for (let r = 0; r < rows; r++) key[r] = unit === 'player' ? m.player[r] : unit === 'team' ? 2 * m.match[r] + m.team[r] : unit === 'match' ? m.match[r] : m.server[r];
  return { key, count: unit === 'player' ? rows : unit === 'team' ? 2 * c.matches : unit === 'match' ? c.matches : c.servers };
}

/** Świat z jednym ziarnem i jedną konfiguracją. Przydział przez skrót; jeśli wypadłaby jedna grupa pusta (mało serwerów), sól rośnie o 1. */
export function drawWorld(env: Env, cfg: Cfg): World {
  const k = `${env.seed}|${cfg.unit}|${cfg.direct}|${cfg.spill}|${cfg.matches}|${cfg.teamSize}|${cfg.servers}|${cfg.matchSd}`;
  const hit = worlds.get(k);
  if (hit) return hit;
  const rows = cfg.matches * 2 * cfg.teamSize;
  const pop = drawPlayerPopulation({ players: rows, days: 1 }, env.rng(STREAM_POP));
  let m: MultiplayerMatches;
  for (let extra = 0; ; extra++) {
    m = drawMultiplayerMatches(pop, { matches: cfg.matches, teamSize: cfg.teamSize, servers: cfg.servers, unit: cfg.unit as MatchRandomizationUnit, salt: SALT + extra, directEffect: cfg.direct, spilloverEffect: cfg.spill, matchSd: cfg.matchSd }, env.rng(STREAM_MATCHES));
    let t = 0;
    for (let r = 0; r < rows; r++) t += m.treated[r];
    if ((t > 0 && t < rows) || extra >= 40) break;
  }
  const dev = new Float64Array(rows), per = 2 * cfg.teamSize;
  for (let i = 0; i < cfg.matches; i++) {
    let s = 0;
    for (let j = 0; j < per; j++) s += m.score[i * per + j];
    for (let j = 0; j < per; j++) dev[i * per + j] = m.score[i * per + j] - s / per;
  }
  const { key, count } = keysOf(m, cfg.unit, cfg, rows);
  const w: World = { cfg, m, rows, dev, skill10: Float64Array.from(pop.skill, (x) => 10 * x), key, keyCount: count };
  if (worlds.size >= 12) worlds.delete(worlds.keys().next().value as string);
  worlds.set(k, w);
  return w;
}
export const worldOf = (env: Env, over: Partial<Cfg> = {}): World => drawWorld(env, { ...BASE_CFG, ...over });

// ───────────────────────────── porównanie z błędem naiwnym i grupowym ─────────────────────────────

export interface Compare { n: number; nT: number; nC: number; meanT: number; meanC: number; diff: number; naiveSe: number; clusterSe: number; clusters: number }

/**
 * Różnica średnich (współczynnik regresji wynik ~ ma zmianę), błąd naiwny (jakby wiersze były niezależne) i grupowy CR1:
 * suma po jednostkach (zmiana − udział zmiany) × reszta, podniesiona do kwadratu, razy G/(G − 1) i (n − 1)/(n − 2).
 */
export function compare(y: ArrayLike<number>, t: ArrayLike<number>, key: ArrayLike<number>, keyCount: number): Compare {
  const n = y.length;
  let sT = 0, nT = 0, sC = 0;
  for (let i = 0; i < n; i++) if (t[i]) { sT += y[i]; nT++; } else sC += y[i];
  const nC = n - nT, meanT = sT / nT, meanC = sC / nC, p = nT / n, S = n * p * (1 - p);
  const a = new Float64Array(keyCount), seen = new Uint8Array(keyCount);
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const e = y[i] - (t[i] ? meanT : meanC);
    sse += e * e;
    a[key[i]] += (t[i] - p) * e;
    seen[key[i]] = 1;
  }
  let G = 0, meat = 0;
  for (let g = 0; g < keyCount; g++) if (seen[g]) { G++; meat += a[g] * a[g]; }
  return { n, nT, nC, meanT, meanC, diff: meanT - meanC, naiveSe: Math.sqrt(sse / (n - 2) / S), clusterSe: Math.sqrt(((meat / (S * S)) * G * (n - 1)) / ((G - 1) * (n - 2))), clusters: G };
}

const r2 = (x: number): number => Math.round(x * 100) / 100;
const tCache = new Map<number, number>();
export const tCrit = (df: number): number => { let v = tCache.get(df); if (v === undefined) { v = tQuantile(0.975, df); tCache.set(df, v); } return v; };

/** Liczby tak, jak je pokazujemy (2 miejsca); wszystko pochodne liczone z pokazanych. */
export interface Shown {
  meanT: number; meanC: number; diff: number; naiveSe: number; clusterSe: number;
  tNaive: number; tCluster: number; halfNaive: number; halfCluster: number;
  naive: [number, number]; clustered: [number, number];
  /** (błąd grupowy / błąd naiwny)². */
  deff: number;
}
export interface Summary extends Compare { shown: Shown; nUnits: number }

const summaries = new WeakMap<World, Summary>();
export function summarize(w: World): Summary {
  const hit = summaries.get(w);
  if (hit) return hit;
  const c = compare(w.m.score, w.m.treated, w.key, w.keyCount);
  const meanT = r2(c.meanT), meanC = r2(c.meanC), diff = r2(meanT - meanC), nv = r2(c.naiveSe), cl = r2(c.clusterSe);
  const tN = r2(tCrit(c.n - 2)), tC = r2(tCrit(c.clusters - 1)), hN = r2(tN * nv), hC = r2(tC * cl);
  const shown: Shown = { meanT, meanC, diff, naiveSe: nv, clusterSe: cl, tNaive: tN, tCluster: tC, halfNaive: hN, halfCluster: hC,
    naive: [r2(diff - hN), r2(diff + hN)], clustered: [r2(diff - hC), r2(diff + hC)], deff: r2((cl / nv) ** 2) };
  const s: Summary = { ...c, shown, nUnits: c.clusters };
  summaries.set(w, s);
  return s;
}

// ───────────────────────────── regresja na udział rywali z karabinem ─────────────────────────────

export interface Estimate { est: number; lower: number; upper: number }
export interface Reg { direct: Estimate; spill: Estimate }
const regs = new WeakMap<World, Reg | null>();
/** wynik ~ własny karabin + udział rywali z karabinem, przedziały z błędem grupowym po meczach (t z liczbą meczów − 1). Przy losowaniu meczów i serwerów obie kolumny są identyczne, więc się nie da. */
export function spillRegression(w: World): Reg | null {
  if (regs.has(w)) return regs.get(w)!;
  let out: Reg | null = null;
  const { treated, opponentTreatedShare: share, score } = w.m;
  let same = true, constT = true, constS = true;
  for (let r = 1; r < w.rows; r++) { if (treated[r] !== share[r]) same = false; if (treated[r] !== treated[0]) constT = false; if (share[r] !== share[0]) constS = false; }
  if (!same && !constT && !constS) {
    try {
      const fit = linearRegression([treated, share], score, { names: ['karabin', 'udział'] });
      // Błąd po meczach: gracze jednego meczu dzielą poziom meczu, a udział rywali jest stały w drużynie.
      const cl = clusterCovariance(fit, w.m.match), t = tCrit(cl.df);
      const e = (j: number): Estimate => {
        const b = fit.coefficients[j], half = t * Math.sqrt(cl.covariance[j][j]);
        return { est: r2(b), lower: r2(b - half), upper: r2(b + half) };
      };
      out = { direct: e(1), spill: e(2) };
    } catch { out = null; }
  }
  regs.set(w, out);
  return out;
}

// ───────────────────────────── lekka symulacja powtórzeń ─────────────────────────────

/**
 * Jeden test od nowa (nowy poziom meczów, szum, przydział losowaniem monetą w wybranej jednostce); umiejętność graczy z populacji.
 * To uproszczenie `drawMultiplayerMatches` bez skrótu — w powtórzeniach „nowy przydział” znaczy nowe losowanie, nie nowa sól.
 */
export function repOnce(cfg: Cfg, skill10: ArrayLike<number>, rng: Rng): Compare | null {
  const T = cfg.teamSize, per = 2 * T, n = cfg.matches * per;
  const y = new Float64Array(n), t = new Uint8Array(n);
  const key = new Int32Array(n);
  const serverCoin = Array.from({ length: cfg.servers }, () => (rng.float() < 0.5 ? 1 : 0));
  const keyCount = cfg.unit === 'player' ? n : cfg.unit === 'team' ? 2 * cfg.matches : cfg.unit === 'match' ? cfg.matches : cfg.servers;
  for (let i = 0; i < cfg.matches; i++) {
    const srv = rng.int(0, cfg.servers - 1), level = cfg.matchSd * rng.normal(), base = i * per;
    const matchCoin = rng.float() < 0.5 ? 1 : 0, teamCoin = [rng.float() < 0.5 ? 1 : 0, rng.float() < 0.5 ? 1 : 0];
    const inTeam = [0, 0];
    for (let j = 0; j < per; j++) {
      const team = j < T ? 0 : 1;
      t[base + j] = cfg.unit === 'match' ? matchCoin : cfg.unit === 'server' ? serverCoin[srv] : cfg.unit === 'team' ? teamCoin[team] : rng.float() < 0.5 ? 1 : 0;
      inTeam[team] += t[base + j];
      key[base + j] = cfg.unit === 'player' ? base + j : cfg.unit === 'team' ? 2 * i + team : cfg.unit === 'match' ? i : srv;
    }
    for (let j = 0; j < per; j++) {
      const team = j < T ? 0 : 1;
      y[base + j] = skill10[rng.int(0, skill10.length - 1)] + playerScore(level, cfg.direct, t[base + j], cfg.spill, inTeam[1 - team] / T) + 5 * rng.normal();
    }
  }
  let nT = 0;
  for (let r = 0; r < n; r++) nT += t[r];
  return nT === 0 || nT === n ? null : compare(y, t, key, keyCount);
}

export interface Reps { diffs: number[]; coverNaive: number; coverCluster: number }
export const NO_REPS: Reps = { diffs: [], coverNaive: 0, coverCluster: 0 };
/** Dokłada `count` powtórzeń do wyniku; prawdą do pokrycia jest efekt całkowity. Nowy obiekt, stary bez zmian. */
export function addReps(prev: Reps, cfg: Cfg, skill10: ArrayLike<number>, rng: Rng, count: number): Reps {
  const diffs = [...prev.diffs];
  let cn = prev.coverNaive, cc = prev.coverCluster;
  const truth = totalEffect(cfg.direct, cfg.spill);
  for (let k = 0; k < count; k++) {
    let c: Compare | null = null;
    for (let tries = 0; tries < 20 && !c; tries++) c = repOnce(cfg, skill10, rng);
    if (!c) continue;
    diffs.push(c.diff);
    if (Math.abs(c.diff - truth) <= tCrit(c.n - 2) * c.naiveSe) cn++;
    if (Math.abs(c.diff - truth) <= tCrit(c.clusters - 1) * c.clusterSe) cc++;
  }
  return { diffs, coverNaive: cn, coverCluster: cc };
}
