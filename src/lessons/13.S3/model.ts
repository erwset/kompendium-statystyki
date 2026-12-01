/**
 * Lekcja 13.S3 — model: dwa okresy po 400 sesji z `drawPlayerWorld` (przed: łańcuch domyślny, po: build 1.7),
 * jedna sesja testera w danych „po”, udziały czasu gry, tasowanie sesji z poprawką Holma, bilans stref,
 * tabela przejść i czasy pobytu na Tarasie (Kaplan–Meier). Bez tekstów.
 */
import { makeEnv } from '../../engine/env';
import type { Env } from '../../engine/types';
import { median } from '../../stats/describe';
import { adjustHolm } from '../../stats/htest-multiple';
import { drawSplit } from '../../stats/permutation';
import type { Rng } from '../../stats/rng';
import { kaplanMeier, medianSurvival } from '../../stats/survival';
import { transitionTable } from '../../stats/spatial';
import { DEFAULT_ZONE_CHAIN, ZONE_IDS, drawPlayerWorld, type ZoneChain, type ZoneId } from '../../world';

export const N_PERIOD = 400, DAYS = 14, SESSIONS_PER_PLAYER = 2;
export const TESTER_MIN = 360;                 // 6 h bezczynności na Tarasie
export const SHUFFLES = 999, VISIT_SHUFFLES = 199, ALPHA = 0.05;
export const STREAM_BEFORE = 1, STREAM_AFTER = 2, STREAM_PERM = 3, STREAM_VISITS = 4;
export const DEFAULT_SEED_S3 = 7;
export const HOL_BEFORE = DEFAULT_ZONE_CHAIN.next.hol as Record<'galeria' | 'taras' | 'tunel', number>;
export const HOL_TARAS_AFTER = 0.33, HOL_GALERIA_AFTER = 0.29, HOL_TUNEL_AFTER = 0.38;
export const TARAS_MEAN_BEFORE = DEFAULT_ZONE_CHAIN.dwell.taras.mean, TARAS_MEAN_AFTER = 48, TARAS_MIN_S = DEFAULT_ZONE_CHAIN.dwell.taras.min;
export const DOOR_GALERIA = { hol: 0.4, warsztat: 0.4, taras: 0.2 }, DOOR_TARAS = { hol: 0.7, galeria: 0.3 };
/** Średnia zmiana udziału Galerii (pkt) przy otwartych drzwiach Galeria–Taras i Hol → Taras 0,25: symulacja 200 światów po 400 + 400 sesji: średnio +0,99, w 34 z 200 ujemna (test lekcji sprawdza średnią na mniejszej liczbie światów). */
export const DOORS_GALERIA_MEAN = 1.0, DOORS_NEGATIVE_SHARE = 34 / 200, DOORS_WORLDS = 200;
/** Punkt odniesienia z tego samego świata bez drzwi (Hol → Taras 0,25, pobyt 48 s): ziarna 1–200 dają średnio −0,40;
 *  z drzwiami te same ziarna +1,04 i w żadnym ziarnie Galeria nie wypada gorzej niż bez drzwi. */
export const NO_DOORS_GALERIA_MEAN = -0.4;

export const Z = ZONE_IDS;                    // hol, galeria, warsztat, taras, tunel, arena
export const zi = (id: ZoneId): number => Z.indexOf(id);
export const HOL = 0, GAL = 1, WAR = 2, TAR = 3, TUN = 4, ARE = 5;

export const STAGES = ['mapa', 'tester', 'udzial', 'test', 'bilans', 'przeplywy', 'pobyt', 'odpowiedz'] as const;
export type StageId = (typeof STAGES)[number];
export const stepNo = (id: StageId): number => STAGES.indexOf(id) + 1;

/** Ile z każdego punktu szansy Hol → Taras ponad 0,25 oddaje Galeria (reszta — Tunel): jak w buildzie 1.7 (0,06 i 0,02 z 0,08). */
export const GALERIA_PART = (HOL_BEFORE.galeria - HOL_GALERIA_AFTER) / (HOL_TARAS_AFTER - HOL_BEFORE.taras);
/** Szanse wyjść z Holu przy danej szansie Hol → Taras: 0,25 → wiersz sprzed buildu, 0,33 → wiersz buildu 1.7. */
export function holRow(holTaras: number): { galeria: number; taras: number; tunel: number } {
  if (holTaras === HOL_TARAS_AFTER) return { galeria: HOL_GALERIA_AFTER, taras: HOL_TARAS_AFTER, tunel: HOL_TUNEL_AFTER };
  if (holTaras === HOL_BEFORE.taras) return { ...HOL_BEFORE };
  const extra = holTaras - HOL_BEFORE.taras;
  return { galeria: HOL_BEFORE.galeria - GALERIA_PART * extra, taras: holTaras, tunel: HOL_BEFORE.tunel - (1 - GALERIA_PART) * extra };
}
/** Łańcuch „po”: szansa Hol → Taras (reszta Holu według holRow), średni pobyt na Tarasie, opcjonalne drzwi Galeria–Taras. */
export function chainWith(holTaras: number, tarasMean: number, doors: boolean): ZoneChain {
  const next = { ...DEFAULT_ZONE_CHAIN.next, hol: holRow(holTaras) };
  if (doors) Object.assign(next, { galeria: DOOR_GALERIA, taras: DOOR_TARAS });
  return { next, dwell: { ...DEFAULT_ZONE_CHAIN.dwell, taras: { min: TARAS_MIN_S, mean: tarasMean } } };
}
export const CHAIN_AFTER = chainWith(HOL_TARAS_AFTER, TARAS_MEAN_AFTER, false);

/** Jeden okres: sesje streszczone do czasu w strefach (s), sekwencji stref i wizyt na Tarasie. */
export interface Period {
  n: number;
  dur: number[];          // długość sesji (s)
  zt: number[][];         // [sesja][strefa] czas (s)
  seqs: number[][];       // numery stref kolejnych wizyt
  visits: Array<[number, number]>;   // wszystkie wizyty: [strefa, czas (s)]
  tarasT: number[];       // czasy wizyt na Tarasie (s)
  tarasE: number[];       // 1 = gracz wyszedł, 0 = wizytę urwał koniec sesji
  tester: boolean;        // czy ostatnia sesja to tester
}

export function drawPeriod(chain: ZoneChain, n: number, rng: Rng, tester = false): Period {
  const w = drawPlayerWorld({ sessionsPerUser: Array<number>(Math.round(n / SESSIONS_PER_PLAYER)).fill(SESSIONS_PER_PLAYER), days: DAYS, chain }, rng);
  const p: Period = { n: 0, dur: [], zt: [], seqs: [], visits: [], tarasT: [], tarasE: [], tester: false };
  for (const s of w.sessions) {
    const row = [0, 0, 0, 0, 0, 0], seq: number[] = [];
    s.visits.forEach((v, k) => {
      const z = zi(v.zone), d = v.to - v.from;
      row[z] += d; seq.push(z); p.visits.push([z, d]);
      if (z === TAR) { p.tarasT.push(d); p.tarasE.push(k === s.visits.length - 1 ? 0 : 1); }
    });
    p.dur.push(s.dur); p.zt.push(row); p.seqs.push(seq);
  }
  p.n = p.dur.length;
  return tester ? withTester(p) : p;
}

/** Dokłada sesję testera: 6 h bezczynności na Tarasie (jedna wizyta, urwana końcem sesji). */
export function withTester(p: Period): Period {
  const s = TESTER_MIN * 60;
  return { ...p, n: p.n + 1, dur: [...p.dur, s], zt: [...p.zt, [0, 0, 0, s, 0, 0]], seqs: [...p.seqs, [TAR]], visits: [...p.visits, [TAR, s]],
    tarasT: [...p.tarasT, s], tarasE: [...p.tarasE, 0], tester: true };
}
/** Bez sesji z listy kont testowych. */
export function clean(p: Period): Period {
  if (!p.tester) return p;
  const n = p.n - 1, nv = p.visits.length - 1, nt = p.tarasT.length - 1;
  return { n, dur: p.dur.slice(0, n), zt: p.zt.slice(0, n), seqs: p.seqs.slice(0, n), visits: p.visits.slice(0, nv), tarasT: p.tarasT.slice(0, nt), tarasE: p.tarasE.slice(0, nt), tester: false };
}

/** Minuty: w strefach (całkowite) i razem (całkowite, z sumy sekund). */
export function minutesOf(p: Period): { zone: number[]; total: number } {
  const zone = [0, 0, 0, 0, 0, 0];
  let total = 0;
  p.zt.forEach((r, i) => { r.forEach((v, z) => (zone[z] += v)); total += p.dur[i]; });
  return { zone: zone.map((v) => Math.round(v / 60)), total: Math.round(total / 60) };
}
/** Udział czasu gry w punktach procentowych, liczony z pokazanych minut i zaokrąglony do 0,1 (tak jak na ekranie). */
export function sharesOf(p: Period): number[] {
  const m = minutesOf(p);
  return m.zone.map((v) => Math.round((1000 * v) / m.total) / 10);
}
/** Średnia udziałów sesji (każda sesja waży tyle samo), w procentach. */
export function sessionMeanShares(p: Period): number[] {
  const out = [0, 0, 0, 0, 0, 0];
  p.zt.forEach((r, i) => r.forEach((v, z) => (out[z] += v / p.dur[i])));
  return out.map((v) => (100 * v) / p.n);
}
/** Różnica pokazanych udziałów (po − przed) w dziesiątych częściach punktu bez błędów zmiennoprzecinkowych. */
export const diffsOf = (before: readonly number[], after: readonly number[]): number[] => after.map((a, z) => Math.round(10 * a - 10 * before[z]) / 10);

// ───────────── tasowanie sesji (albo wizyt) ─────────────
export interface PermResult {
  units: 'sesje' | 'wizyty';
  k: number;              // liczba tasowań
  obs: number[];          // dokładna różnica udziałów (pkt)
  diffs: number[];        // [tasowanie × 6] różnice po tasowaniu (pkt)
  half: number[];         // 95% |różnic z tasowania| (pkt) — zasięg szumu
  p: number[];            // wartości p (dwustronne)
  holm: number[];         // poprawione p (Holm)
  rejected: boolean[];
}
/** Zasięg szumu z pierwszych `k` tasowań: 95. percentyl |różnic| w każdej strefie. */
export function halfWidths(diffs: readonly number[], k: number): number[] {
  return Z.map((_, z) => {
    if (k < 1) return 0;
    const a: number[] = [];
    for (let i = 0; i < k; i++) a.push(Math.abs(diffs[i * 6 + z]));
    a.sort((x, y) => x - y);
    return a[Math.min(k - 1, Math.ceil(0.95 * k) - 1)];
  });
}
/** Tasowanie etykiet przed/po między jednostkami (wiersze: [czas w strefach ×6, czas razem]); miara = udział po − udział przed. */
export function permuteUnits(rows: ReadonlyArray<readonly number[]>, nBefore: number, k: number, rng: Rng, units: PermResult['units']): PermResult {
  const N = rows.length, tot = [0, 0, 0, 0, 0, 0, 0], bef = [0, 0, 0, 0, 0, 0, 0];
  rows.forEach((r, i) => r.forEach((v, j) => { tot[j] += v; if (i < nBefore) bef[j] += v; }));
  const diffOf = (b: number[]): number[] => Z.map((_, z) => 100 * ((tot[z] - b[z]) / (tot[6] - b[6]) - b[z] / b[6]));
  const obs = diffOf(bef), diffs: number[] = [], order = new Int32Array(N), ext = [0, 0, 0, 0, 0, 0];
  for (let s = 0; s < k; s++) {
    drawSplit(order, nBefore, rng);
    const b = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < nBefore; i++) { const r = rows[order[i]]; for (let j = 0; j < 7; j++) b[j] += r[j]; }
    const d = diffOf(b);
    d.forEach((v, z) => { diffs.push(v); if (Math.abs(v) >= Math.abs(obs[z]) - 1e-12) ext[z]++; });
  }
  const p = ext.map((e) => (e + 1) / (k + 1)), h = adjustHolm(p, ALPHA);
  return { units, k, obs, diffs, half: halfWidths(diffs, k), p, holm: h.adjusted, rejected: h.rejected };
}
const sessionRows = (p: Period): number[][] => p.zt.map((r, i) => [...r, p.dur[i]]);
export function permuteSessions(before: Period, after: Period, rng: Rng, k = SHUFFLES): PermResult {
  return permuteUnits([...sessionRows(before), ...sessionRows(after)], before.n, k, rng, 'sesje');
}
/** To samo, ale jednostką jest wizyta (pseudoreplikacja): wiersz = [strefa, czas]; pętla bez tablic pośrednich, bo wizyt jest ok. 22 000. */
export function permuteVisits(before: Period, after: Period, rng: Rng, k = VISIT_SHUFFLES): PermResult {
  const all = [...before.visits, ...after.visits], N = all.length, nB = before.visits.length;
  const zs = Uint8Array.from(all, (v) => v[0]), ds = Float64Array.from(all, (v) => v[1]);
  const tot = new Float64Array(7), b = new Float64Array(7);
  for (let i = 0; i < N; i++) { tot[zs[i]] += ds[i]; tot[6] += ds[i]; if (i < nB) { b[zs[i]] += ds[i]; b[6] += ds[i]; } }
  const diffOf = (x: Float64Array): number[] => Z.map((_, z) => 100 * ((tot[z] - x[z]) / (tot[6] - x[6]) - x[z] / x[6]));
  const obs = diffOf(b), diffs: number[] = [], order = new Int32Array(N), ext = [0, 0, 0, 0, 0, 0];
  for (let s = 0; s < k; s++) {
    drawSplit(order, nB, rng);
    b.fill(0);
    for (let i = 0; i < nB; i++) { const j = order[i]; b[zs[j]] += ds[j]; b[6] += ds[j]; }
    diffOf(b).forEach((v, z) => { diffs.push(v); if (Math.abs(v) >= Math.abs(obs[z]) - 1e-12) ext[z]++; });
  }
  const p = ext.map((e) => (e + 1) / (k + 1)), h = adjustHolm(p, ALPHA);
  return { units: 'wizyty', k, obs, diffs, half: halfWidths(diffs, k), p, holm: h.adjusted, rejected: h.rejected };
}

// ───────────── przejścia i pobyt ─────────────
export interface Flows { prop: number[][]; counts: number[][]; hours: number; exits: number[] }
export function flowsOf(p: Period): Flows {
  const t = transitionTable(p.seqs, [0, 1, 2, 3, 4, 5]);
  return { prop: t.proportions.map((r) => r.map((v) => (Number.isNaN(v) ? 0 : 100 * v))), counts: t.counts, hours: p.dur.reduce((a, b) => a + b, 0) / 3600,
    exits: t.counts.map((r) => r.reduce((a, b) => a + b, 0)) };
}
export interface Dwell { visits: number; censored: number; km: number; naive: number; curve: Array<[number, number]>; cens: Array<[number, number]> }
export function dwellOf(p: Period): Dwell {
  const km = kaplanMeier(p.tarasT, p.tarasE);
  const done = p.tarasT.filter((_, i) => p.tarasE[i] === 1);
  const cens = p.tarasT.flatMap((t, i) => (p.tarasE[i] === 0 ? [[t, km.survivalAt(t)] as [number, number]] : []));
  return { visits: p.tarasT.length, censored: p.tarasT.length - done.length, km: medianSurvival(p.tarasT, p.tarasE).time, naive: median(done),
    curve: km.rows.map((r) => [r.time, r.survival] as [number, number]), cens };
}

// ───────────── całe dane lekcji ─────────────
export interface Data { before: Period; afterRaw: Period }
/** Losowanie świata trwa ok. 50 ms, a krok wstecz odtwarza lekcję od początku — pamiętamy kilka ostatnich wyników (dane nigdy nie są zmieniane w miejscu). */
const dataCache = new Map<string, Data>();
export function drawData(env: Env, n = N_PERIOD, holTaras = HOL_TARAS_AFTER, tarasMean = TARAS_MEAN_AFTER, doors = false): Data {
  const key = `${env.seed}|${n}|${holTaras}|${tarasMean}|${doors}`;
  const hit = dataCache.get(key);
  if (hit) return hit;
  const data = { before: drawPeriod(DEFAULT_ZONE_CHAIN, n, env.rng(STREAM_BEFORE)), afterRaw: drawPeriod(chainWith(holTaras, tarasMean, doors), n, env.rng(STREAM_AFTER), true) };
  if (dataCache.size >= 24) dataCache.delete(dataCache.keys().next().value!);
  dataCache.set(key, data);
  return data;
}

/** Porównanie dwóch okresów: minuty, udziały, różnice, przejścia, pobyt na Tarasie. */
export interface Compare {
  minB: { zone: number[]; total: number }; minA: { zone: number[]; total: number };
  sB: number[]; sA: number[]; d: number[]; fB: Flows; fA: Flows; wB: Dwell; wA: Dwell;
}
export function compare(b: Period, a: Period): Compare {
  const sB = sharesOf(b), sA = sharesOf(a);
  return { minB: minutesOf(b), minA: minutesOf(a), sB, sA, d: diffsOf(sB, sA), fB: flowsOf(b), fA: flowsOf(a), wB: dwellOf(b), wA: dwellOf(a) };
}
/** Wszystkie liczby etapów z jednych danych (pamięć podręczna po obiekcie danych); „po” bez testera, osobno minuty z testerem. */
export interface Facts extends Compare {
  minRaw: { zone: number[]; total: number };
  testerShare: number;    // udział Tarasu z testerem (%), z pokazanych minut
  smB: number[]; smA: number[];
}
const cache = new WeakMap<Data, Facts>();
export function factsOf(data: Data): Facts {
  const hit = cache.get(data);
  if (hit) return hit;
  const a = clean(data.afterRaw), b = data.before, minRaw = minutesOf(data.afterRaw);
  const f: Facts = { ...compare(b, a), minRaw, testerShare: Math.round((1000 * minRaw.zone[TAR]) / minRaw.total) / 10, smB: sessionMeanShares(b), smA: sessionMeanShares(a) };
  cache.set(data, f);
  return f;
}
const permCache = new WeakMap<Data, PermResult>();
/** Tasowanie sesji dla danych lekcji (dane z pamięci są związane z ziarnem, więc wynik też). */
export function permOf(data: Data, env: Env): PermResult {
  const hit = permCache.get(data);
  if (hit) return hit;
  const p = permuteSessions(data.before, clean(data.afterRaw), env.rng(STREAM_PERM));
  permCache.set(data, p);
  return p;
}

/** Dane, liczby i tasowanie przy ziarnie domyślnym (zadania i pułapki), liczone raz. */
let defaults: { data: Data; facts: Facts; perm: PermResult } | null = null;
export function defaultCase(): { data: Data; facts: Facts; perm: PermResult } {
  if (!defaults) {
    const env = makeEnv(DEFAULT_SEED_S3, {}), data = drawData(env);
    defaults = { data, facts: factsOf(data), perm: permOf(data, env) };
  }
  return defaults;
}

/** Pamięć podręczna po argumencie (zwykłe dane, klucz = JSON): stany pokazów są małe, a ciężkie liczby liczy się raz. */
export function memo<A, V>(fn: (a: A) => V, size = 16): (a: A) => V {
  const m = new Map<string, V>();
  return (a) => {
    const k = JSON.stringify(a), hit = m.get(k);
    if (hit !== undefined) return hit;
    const v = fn(a);
    if (m.size >= size) m.delete(m.keys().next().value!);
    m.set(k, v);
    return v;
  };
}
