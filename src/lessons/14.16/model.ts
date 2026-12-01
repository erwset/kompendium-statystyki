/**
 * 14.16 — przeciek danych i uczciwa ocena modelu: stałe i czyste obliczenia (bez tekstów).
 *
 * Świat: drawPlayerPopulation (1 500 graczy, 70 dni, odejście w następnym miesiącu). Lekcja dopisuje sama:
 *   • e-mail „Wróć do Stacji” — dostaje go 80% odchodzących i 5% zostających (wysyłany po 14 dniach bez sesji,
 *     czyli po dniu odcięcia);
 *   • tabelę gracz × tydzień: 4 wiersze na gracza, tygodniowe minuty sesji i Areny = cecha gracza × e^(0,1 × z);
 *   • aktywność po dniu odcięcia (do cechy „dni bez sesji w dniu eksportu”): odchodzący nie grają wcale,
 *     zostający grają każdego dnia z szansą = aktywne dni / dni od instalacji (co najmniej jedna sesja w 30 dniach).
 * Model elastyczny: k najbliższych sąsiadów (k = 25, cechy standaryzowane średnią i odchyleniem z danych uczących)
 * zamiast lasu losowego — las z src/stats uczy się 0,1–0,6 s na 2 000 wierszy, za wolno na kroki i suwaki.
 * Przeliczone w Pythonie (scipy): średnie maksimum z 20 losowań z dzwonu 1,8675, z 50: 2,2491;
 * błąd standardowy AUC (Hanley–McNeil) przy AUC 0,70, 330 odchodzących i 670 zostających: 0,0183;
 * 0,70 + 1,87 × 0,018 = 0,734; zadanie 3: 0,68 + 2,25 × 0,02 = 0,725.
 */
import type { Env } from '../../engine/types';
import { penalizedLogistic, predictPenalized, rocAuc } from '../../stats/predict';
import { normalCdf, normalPdf } from '../../stats/prob';
import { makeEnv } from '../../engine/env';
import { drawPlayerPopulation, type PlayerPopulation } from '../../world/players';

export const DEFAULT_SEED_X = 1;
export const STREAM_WORLD = 1, STREAM_DEPLOY = 2, STREAM_EXTRA = 3, STREAM_REPEAT = 4;
export const PLAYERS = 1500, DEPLOY_PLAYERS = 600, WEEKS = 4, WEEK_SD = 0.1, K = 25, TEST_SHARE = 0.2;
export const DAYS = 70, CUTOFF = DAYS - 1, TIME_SPLIT_DAY = 40, WINDOW_DAYS = 30, AXIS_DAYS = 100;
export const EMAIL_DAYS = 14, EMAIL_LEAVE = 0.8, EMAIL_STAY = 0.05;
export const EXPORT_DELAY = 7, MAX_DELAY = 30;
export const VARIANTS = 20, MAX_VARIANTS = 100, TEST_SIZE = 1000, REPEATS = 200;
/** Liczba miejsc: AUC, błąd standardowy, średnie maksimum. */
export const D_AUC = 3, D_SE = 3, D_MAX = 2;
/** Liczby z kroku 6 i zadania 3 (stałe ze specyfikacji, rachunek z pokazanych liczb). */
export const P6 = { auc: 0.7, variants: 20, testSize: 1000, leavers: 330 } as const;
export const T3 = { auc: 0.68, se: 0.02, variants: 50 } as const;
export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ── rachunki pomocnicze ──
const emaxCache = new Map<number, number>();
/** Średnie maksimum z n losowań ze standardowego dzwonu = całka z x × n × gęstość(x) × dystrybuanta(x)^(n − 1). */
export function expectedMax(n: number): number {
  const hit = emaxCache.get(n);
  if (hit !== undefined) return hit;
  let s = 0;
  const h = 0.005;
  for (let x = -8; x <= 8; x += h) s += x * n * normalPdf(x) * normalCdf(x) ** (n - 1) * h;
  emaxCache.set(n, s);
  return s;
}
/** Błąd standardowy AUC z wzoru Hanleya–McNeila. */
export function aucSe(auc: number, n1: number, n0: number): number {
  const q1 = auc / (2 - auc), q2 = (2 * auc * auc) / (1 + auc);
  return Math.sqrt((auc * (1 - auc) + (n1 - 1) * (q1 - auc * auc) + (n0 - 1) * (q2 - auc * auc)) / (n1 * n0));
}
export const P6_SE = round(aucSe(P6.auc, P6.leavers, P6.testSize - P6.leavers), D_SE);
export const P6_MAX = round(expectedMax(P6.variants), D_MAX);
export const P6_WINNER = P6.auc + P6_MAX * P6_SE;
export const T3_ANSWER = T3.auc + 2.25 * T3.se;
export const T3_MAX = round(expectedMax(T3.variants), D_MAX);

// ── granica możliwości: oczekiwane AUC prawdziwej szansy na 100 000 graczy (bez losowania wyniku) ──
export const BOUND_PLAYERS = 100_000;
let boundCache: number | null = null;
export function boundAuc(): number {
  if (boundCache !== null) return boundCache;
  const p = Array.from(drawPlayerPopulation({ players: BOUND_PLAYERS, days: 1 }, makeEnv(1, {}).rng(STREAM_WORLD)).churnProbability).sort((a, b) => a - b);
  // szansa, że losowy odchodzący ma wyższą prawdziwą szansę niż losowy zostający (remisy praktycznie nie występują)
  let stayBelow = 0, pairs = 0, s1 = 0, s0 = 0;
  for (const v of p) { pairs += v * stayBelow; stayBelow += 1 - v; s1 += v; s0 += 1 - v; }
  boundCache = pairs / (s1 * s0);
  return boundCache;
}

// ── świat lekcji ──
export interface World {
  n: number;
  churned: Uint8Array; email: Uint8Array; install: Uint16Array; weak: Uint8Array; payer: Uint8Array;
  session: Float64Array; arena: Float64Array;   // n × WEEKS
  gapCut: Int32Array;                            // dni bez sesji w dniu odcięcia
  after: Uint8Array;                             // n × MAX_DELAY: czy gracz grał w dniu odcięcia + 1 + d
  testPlayer: Uint8Array; held: Uint8Array;      // gracze testowi i tydzień odłożony do testu
  deploy: { session: Float64Array; arena: Float64Array; weak: Uint8Array; payer: Uint8Array; gap: Int32Array; churned: Uint8Array };
  share: number;                                 // odsetek odchodzących
}

function lastDays(pop: PlayerPopulation): Int32Array {
  const last = new Int32Array(pop.n).fill(-1);
  for (let k = 0; k < pop.activity.player.length; k++) last[pop.activity.player[k]] = Math.max(last[pop.activity.player[k]], pop.activity.day[k]);
  return last.map((d) => CUTOFF - d);
}

const worldCache = new Map<number, World>();
export function drawWorld(env: Env): World {
  const hit = worldCache.get(env.seed);
  if (hit) return hit;
  const pop = drawPlayerPopulation({ players: PLAYERS, days: DAYS }, env.rng(STREAM_WORLD));
  const dep = drawPlayerPopulation({ players: DEPLOY_PLAYERS, days: DAYS, firstId: 100_000 }, env.rng(STREAM_DEPLOY));
  const r = env.rng(STREAM_EXTRA), n = pop.n;
  const email = new Uint8Array(n), session = new Float64Array(n * WEEKS), arena = new Float64Array(n * WEEKS), after = new Uint8Array(n * MAX_DELAY);
  for (let i = 0; i < n; i++) {
    email[i] = r.bool(pop.churned[i] ? EMAIL_LEAVE : EMAIL_STAY) ? 1 : 0;
    for (let w = 0; w < WEEKS; w++) {
      session[i * WEEKS + w] = pop.sessionMinutes[i] * Math.exp(WEEK_SD * r.normal());
      arena[i * WEEKS + w] = pop.arenaMinutes[i] * Math.exp(WEEK_SD * r.normal());
    }
    const q = Math.min(1, Math.max(0.02, pop.activeDays[i] / (DAYS - pop.installDay[i])));
    let any = false;
    for (let d = 0; d < WINDOW_DAYS; d++) {
      const u = r.float();
      if (!pop.churned[i] && d < MAX_DELAY && u < q) { after[i * MAX_DELAY + d] = 1; any = true; }
    }
    const forced = r.int(0, WINDOW_DAYS - 1);
    if (!pop.churned[i] && !any) after[i * MAX_DELAY + forced] = 1;   // zostający gra co najmniej raz w 30 dniach
  }
  const order = r.shuffle(Array.from({ length: n }, (_, i) => i));
  const testPlayer = new Uint8Array(n);
  for (let k = 0; k < Math.round(n * TEST_SHARE); k++) testPlayer[order[k]] = 1;
  const held = Uint8Array.from({ length: n }, () => r.int(0, WEEKS - 1));
  const m = dep.n, dSession = new Float64Array(m), dArena = new Float64Array(m);
  for (let i = 0; i < m; i++) { dSession[i] = dep.sessionMinutes[i] * Math.exp(WEEK_SD * r.normal()); dArena[i] = dep.arenaMinutes[i] * Math.exp(WEEK_SD * r.normal()); }
  let left = 0;
  for (const c of pop.churned) left += c;
  const w: World = {
    n, churned: pop.churned, email, install: pop.installDay, weak: pop.hardware.map((h) => (h === 0 ? 1 : 0)), payer: pop.payer,
    session, arena, gapCut: lastDays(pop), after, testPlayer, held,
    deploy: { session: dSession, arena: dArena, weak: dep.hardware.map((h) => (h === 0 ? 1 : 0)), payer: dep.payer, gap: lastDays(dep), churned: dep.churned },
    share: left / n,
  };
  worldCache.set(env.seed, w);
  return w;
}

/** Dni bez sesji policzone w dniu eksportu (dzień odcięcia + opóźnienie). */
export function gapAtExport(w: World, i: number, delay: number): number {
  for (let d = delay - 1; d >= 0; d--) if (w.after[i * MAX_DELAY + d]) return delay - 1 - d;
  return w.gapCut[i] + delay;
}

// ── ocena modelu przy danych ustawieniach ──
export type SplitKind = 'wiersze' | 'gracze' | 'czas';
export type ModelKind = 'sasiedzi' | 'logit';
export interface Settings { email: boolean; gap: boolean; delay: number; split: SplitKind; model: ModelKind }
export interface Eval { test: number; deploy: number; nTest: number; nTrain: number; leaversTest: number }

/** Wiersze testowe: tydzień odłożony u graczy testowych (po wierszach i po graczach) albo u późnych graczy (po czasie). */
export const isTestPlayer = (w: World, i: number, split: SplitKind): boolean => (split === 'czas' ? w.install[i] >= TIME_SPLIT_DAY : w.testPlayer[i] === 1);

function features(w: World, s: Settings, i: number, week: number): number[] {
  const f = [w.session[i * WEEKS + week], w.arena[i * WEEKS + week], w.weak[i], w.payer[i]];
  if (s.email) f.push(w.email[i]);
  if (s.gap) f.push(gapAtExport(w, i, s.delay));
  return f;
}
function deployFeatures(w: World, s: Settings, i: number): number[] {
  const d = w.deploy, f = [d.session[i], d.arena[i], d.weak[i], d.payer[i]];
  if (s.email) f.push(0);          // w dniu decyzji e-maila nikt jeszcze nie dostał
  if (s.gap) f.push(d.gap[i]);     // liczone w dniu decyzji, bez opóźnienia
  return f;
}

/** k najbliższych sąsiadów: szansa = odsetek odchodzących wśród K najbliższych wierszy uczących. */
function knnScores(train: number[][], yTrain: number[], test: number[][]): number[] {
  const p = train[0].length, n = train.length, mu = new Array<number>(p).fill(0), sdv = new Array<number>(p).fill(0);
  for (const r of train) for (let j = 0; j < p; j++) mu[j] += r[j] / n;
  for (const r of train) for (let j = 0; j < p; j++) sdv[j] += (r[j] - mu[j]) ** 2 / n;
  const sc = sdv.map((v) => Math.sqrt(v) || 1);
  const Z = new Float64Array(n * p);
  train.forEach((r, i) => { for (let j = 0; j < p; j++) Z[i * p + j] = (r[j] - mu[j]) / sc[j]; });
  const bestD = new Float64Array(K), bestY = new Float64Array(K), z = new Float64Array(p);
  return test.map((r) => {
    for (let j = 0; j < p; j++) z[j] = (r[j] - mu[j]) / sc[j];
    bestD.fill(Infinity);
    for (let i = 0; i < n; i++) {
      let d = 0;
      for (let j = 0; j < p; j++) { const t = Z[i * p + j] - z[j]; d += t * t; }
      if (d >= bestD[K - 1]) continue;
      let k = K - 1;
      while (k > 0 && bestD[k - 1] > d) { bestD[k] = bestD[k - 1]; bestY[k] = bestY[k - 1]; k--; }
      bestD[k] = d; bestY[k] = yTrain[i];
    }
    let s = 0;
    for (let k = 0; k < K; k++) s += bestY[k];
    return s / K;
  });
}
function logitScores(train: number[][], yTrain: number[], test: number[][]): number[] {
  const cols = (rows: number[][]): Float64Array[] => rows[0].map((_, j) => Float64Array.from(rows, (r) => r[j]));
  const fit = penalizedLogistic(cols(train), yTrain, { penalty: 'ridge', lambda: 1e-3 });
  return Array.from(predictPenalized(fit, cols(test)));
}

const evalCache = new Map<string, Eval>();
export function evaluate(env: Env, s: Settings): Eval {
  const key = `${env.seed}|${s.email}|${s.gap}|${s.gap ? s.delay : 0}|${s.split}|${s.model}`;
  const hit = evalCache.get(key);
  if (hit) return hit;
  const w = drawWorld(env);
  const train: number[][] = [], yTrain: number[] = [], test: number[][] = [], yTest: number[] = [];
  for (let i = 0; i < w.n; i++) {
    const inTest = isTestPlayer(w, i, s.split);
    for (let week = 0; week < WEEKS; week++) {
      if (inTest && week === w.held[i]) { test.push(features(w, s, i, week)); yTest.push(w.churned[i]); }
      else if (!inTest || s.split === 'wiersze') { train.push(features(w, s, i, week)); yTrain.push(w.churned[i]); }
    }
  }
  const dep = Array.from({ length: w.deploy.churned.length }, (_, i) => deployFeatures(w, s, i));
  const scores = (s.model === 'sasiedzi' ? knnScores : logitScores)(train, yTrain, [...test, ...dep]);
  const e: Eval = {
    test: rocAuc(yTest, scores.slice(0, test.length)), deploy: rocAuc(w.deploy.churned, scores.slice(test.length)),
    nTest: test.length, nTrain: train.length, leaversTest: yTest.reduce((a, b) => a + b, 0),
  };
  evalCache.set(key, e);
  return e;
}

/** Przewaga zwycięzcy z N wariantów = średnie maksimum z N × błąd standardowy AUC na teście o danej wielkości. */
export interface Selection { variants: number; se: number; emax: number; bonus: number }
export function selection(auc: number, variants: number, testSize: number, share: number): Selection {
  const n1 = Math.max(1, Math.round(testSize * share)), n0 = Math.max(1, testSize - n1);
  const se = round(aucSe(auc, n1, n0), D_SE), emax = round(expectedMax(variants), D_MAX);
  return { variants, se, emax, bonus: variants > 1 ? round(emax * se, D_AUC) : 0 };
}

/** „Powtórz 200 razy”: AUC zwycięzcy = prawdziwe AUC + błąd standardowy × największy z N szumów. */
export function repeatWinners(env: Env, truth: number, se: number, variants: number, repeats: number = REPEATS): number[] {
  const r = env.rng(STREAM_REPEAT);
  return Array.from({ length: repeats }, () => {
    let best = -Infinity;
    for (let k = 0; k < variants; k++) best = Math.max(best, r.normal());
    return truth + se * best;
  });
}

/** Wynik jednej konfiguracji: AUC zmierzone na teście i po wdrożeniu (zaokrąglone jak na ekranie) i wybór wariantu. */
export interface Run { test: number; deploy: number; nTest: number; sel: Selection }
/** AUC pokazywane „na teście”: zmierzone + przewaga zwycięzcy z wariantów. */
export const shown = (r: Run): number => r.test + r.sel.bonus;
export const BASE: Settings = { email: false, gap: false, delay: EXPORT_DELAY, split: 'wiersze', model: 'sasiedzi' };
export const reportSettings: Settings = { ...BASE, email: true };
export function makeRun(env: Env, s: Settings, variants: number = VARIANTS, testSize: number = TEST_SIZE): Run {
  const e = evaluate(env, s), test = round(e.test, D_AUC);
  return { test, deploy: round(e.deploy, D_AUC), nTest: e.nTest, sel: selection(test, variants, testSize, drawWorld(env).share) };
}

export const STEP_ORDER = ['raport', 'email', 'ktora', 'gracze', 'czas', 'raz', 'uczciwie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
