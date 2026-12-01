/**
 * Lekcja 13.S5 — model: dwa buildy po N_SESS dziesięciominutowych sesji z `generateTrajectory`
 * (1.7: szansa postoju 0,35, zapis co 0,5 s; 1.8: szansa postoju 0,25, zapis co 2 s), miary trasy przy krokach
 * 0,5 / 1 / 2 / 4 s, ilorazy drogi, błąd różnicy po sesjach i aliasing karuzeli. Bez tekstów.
 *
 * Ziarna sesji: 1.7 — Rng(ziarno + s, 7), 1.8 — Rng(ziarno + 4000 + s, 7), s = 1…N; przy ziarnie domyślnym 1000
 * to ziarna 1001–1200 i 5001–5200 ze specyfikacji. Gęsty zapis generatora nie jest potrzebny (próbki czytamy
 * z dokładnego planu drogi, a plan nie zależy od `dt`), więc `dt` = długość sesji — oszczędza pamięć i czas.
 */
import type { Env } from '../../engine/types';
import { mean, percentile, sd } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { aliasFrequency } from '../../stats/sampling';
import {
  DEFAULT_TRAJECTORY,
  generateTrajectory,
  sampleEveryInterval,
  trackPathLength,
  trackStopTime,
  trackVisitCounts,
  truePositionAt,
  type Track,
  type TrueTrajectory,
  type Vec3,
} from '../../world';

export const DEFAULT_SEED_S5 = 1000, AFTER_OFFSET = 4000, STREAM = 7;
export const N_SESS = 200;
export const DURATION = DEFAULT_TRAJECTORY.duration; // 600 s
export const PAUSE_B = DEFAULT_TRAJECTORY.pauseChance; // 0,35 — build 1.7
export const PAUSE_A = 0.25; // build 1.8: mniej miejsc do zatrzymania
export const STEP_B = 0.5, STEP_A = 2; // krok zapisu przed i po
export const STOP_THR = 0.2; // próg postoju (m/s)
export const MIN_VISIT = 5; // najkrótsza wizyta w strefie (s) — Taras i Tunel w DEFAULT_ZONE_CHAIN
export const STEPS = [0.5, 1, 2, 4] as const; // przełącznik kroku w krokach lekcji
export const SANDBOX_STEPS = [0.25, 0.5, 1, 2, 4] as const;
export const CAROUSEL = 0.9; // obroty na sekundę, w prawo
export const CAR_WINDOW = 10; // okno wykresu kąta (s)
export const FRAGMENT = 60; // fragment trasy na scenie (s)
export const DIGITS = { L: 1, V: 3, S: 1, Vis: 1, R: 3, pct: 1, z: 1, se: 2 } as const;

export const STEP_ORDER = ['panel', 'placebo', 'zjada', 'wspolny', 'mnoznik', 'karuzela', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const trajectory = (sessionSeed: number, pauseChance: number): TrueTrajectory =>
  generateTrajectory({ dt: DURATION, pauseChance }, new Rng(sessionSeed, STREAM));
export const seedB = (seed: number, s: number): number => seed + s;
export const seedA = (seed: number, s: number): number => seed + AFTER_OFFSET + s;

/** Co k-ty zapis (wybór zapisów co krok × k) — przepróbkowanie gęstszego zapisu do rzadszego, gdy kroki się dzielą. */
export function everyKth(track: Track, k: number): Track {
  const idx: number[] = [];
  for (let i = 0; i < track.times.length; i += k) idx.push(i);
  return { times: Float64Array.from(idx, (i) => track.times[i]), positions: idx.map((i) => track.positions[i]), zones: idx.map((i) => track.zones[i]), duration: track.duration, scheme: `co ${k} zapis` };
}
export const visitTotal = (t: Track): number => Object.values(trackVisitCounts(t)).reduce((a, b) => a + b, 0);

/** Miary jednej sesji przy kolejnych krokach (kroki muszą być wielokrotnościami najmniejszego). */
export interface SessionM { trueL: number; trueS: number; trueV: number; L: number[]; S: number[]; V: number[] }
export function sessionMeasures(traj: TrueTrajectory, steps: readonly number[], thr: number): SessionM {
  const base = Math.min(...steps);
  const dense = sampleEveryInterval(traj, { interval: base });
  const t = traj.truth;
  const out: SessionM = { trueL: t.pathLength, trueS: t.stopTime, trueV: Object.values(t.visitCount).reduce((a, b) => a + b, 0), L: [], S: [], V: [] };
  for (const st of steps) {
    const tk = everyKth(dense, Math.round(st / base));
    out.L.push(trackPathLength(tk)); out.S.push(trackStopTime(tk, thr)); out.V.push(visitTotal(tk));
  }
  return out;
}

/** Średnie jednego buildu przy krokach STEPS + surowe wartości sesji potrzebne dalej. */
export interface BuildData { L: number[]; S: number[]; V: number[]; trueL: number; trueS: number; L2: number[]; ratio: number[] }
function buildData(rows: SessionM[], steps: readonly number[]): BuildData {
  const k = (st: number): number => steps.indexOf(st);
  const col = (f: (r: SessionM) => number): number => mean(rows.map(f));
  return {
    L: steps.map((_, j) => col((r) => r.L[j])), S: steps.map((_, j) => col((r) => r.S[j])), V: steps.map((_, j) => col((r) => r.V[j])),
    trueL: col((r) => r.trueL), trueS: col((r) => r.trueS), L2: rows.map((r) => r.L[k(STEP_A)]), ratio: rows.map((r) => r.L[k(STEP_A)] / r.L[k(STEP_B)]),
  };
}
export const at = (st: number): number => (STEPS as readonly number[]).indexOf(st);

export interface Data { b: BuildData; a: BuildData }
const cache = new Map<number, Data>();
/** Dane kroków lekcji dla ziarna (pamięć podręczna: 400 tras liczymy raz na ziarno). */
export function drawData(env: Env): Data {
  const hit = cache.get(env.seed);
  if (hit) return hit;
  const rowsB: SessionM[] = [], rowsA: SessionM[] = [];
  for (let s = 1; s <= N_SESS; s++) {
    rowsB.push(sessionMeasures(trajectory(seedB(env.seed, s), PAUSE_B), STEPS, STOP_THR));
    rowsA.push(sessionMeasures(trajectory(seedA(env.seed, s), PAUSE_A), STEPS, STOP_THR));
  }
  const d = { b: buildData(rowsB, STEPS), a: buildData(rowsA, STEPS) };
  cache.set(env.seed, d);
  return d;
}

/** Liczby kroków: porównania, błąd różnicy, mnożnik. Wartości pokazywane zaokrąglone liczymy z pokazanych (rd). */
export const rd = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
/** Zmiana względna z pokazanego ilorazu (3 miejsca): iloraz − 1 — tak procent zgadza się z pokazanym ilorazem. */
export const rel = (num: number, den: number): number => rd(num / den, DIGITS.R) - 1;
export interface Facts {
  panelL: number; commonL: number; trueChange: number; panelS: number; commonS: number; loss: number[]; lossS: number;
  sdPooled: number; se: number; diff: number; z: number; ratioB: number; ratioA: number; r10: number; r90: number; rMin: number; rMax: number;
  a10: number; a90: number; aMin: number; aMax: number; converted: number; convErr: number;
}
export function factsOf(d: Data): Facts {
  const { b, a } = d, L = DIGITS.L;
  const sdP = Math.sqrt((sd(b.L2, 1) ** 2 + sd(a.L2, 1) ** 2) / 2);
  const se = rd(sdP, 1) * Math.sqrt(2 / N_SESS);
  const diff = rd(a.L[at(2)], L) - rd(b.L[at(2)], L);
  const ratioB = mean(b.ratio);
  const converted = rd(a.L[at(2)], L) / rd(ratioB, DIGITS.R);
  const cL = (to: number, from: number): number => rel(rd(to, L), rd(from, L)), cS = (to: number, from: number): number => rel(rd(to, DIGITS.S), rd(from, DIGITS.S));
  return {
    panelL: cL(a.L[at(2)], b.L[at(0.5)]), commonL: cL(a.L[at(2)], b.L[at(2)]), trueChange: cL(a.trueL, b.trueL),
    panelS: cS(a.S[at(2)], b.S[at(0.5)]), commonS: cS(a.S[at(2)], b.S[at(2)]),
    loss: STEPS.map((st) => cL(b.L[at(st)], b.L[at(0.5)])), lossS: cS(b.S[at(2)], b.S[at(0.5)]),
    sdPooled: sdP, se, diff, z: diff / rd(se, DIGITS.se), ratioB, ratioA: mean(a.ratio),
    r10: percentile(b.ratio, 10), r90: percentile(b.ratio, 90), rMin: Math.min(...b.ratio), rMax: Math.max(...b.ratio),
    a10: percentile(a.ratio, 10), a90: percentile(a.ratio, 90), aMin: Math.min(...a.ratio), aMax: Math.max(...a.ratio),
    converted, convErr: cL(converted, a.L[at(0.5)]),
  };
}

// ───────────── fragment trasy na scenie ─────────────
export interface Fragment { t0: number; truth: Vec3[]; pauses: { pos: Vec3; dur: number }[]; traj: TrueTrajectory }
const fragCache = new Map<string, Fragment>();
/** Fragment 60 s pierwszej sesji buildu: zaczyna się 20 s przed pierwszym postojem dłuższym niż 2 s (początek na wielokrotności 4 s). */
export function fragmentOf(sessionSeed: number, pauseChance: number): Fragment {
  const key = `${sessionSeed}|${pauseChance}`;
  const hit = fragCache.get(key);
  if (hit) return hit;
  const traj = trajectory(sessionSeed, pauseChance);
  const p = traj.truth.pauses.find((q) => q.end - q.start > 2 && q.start >= 20 && q.start <= DURATION - FRAGMENT);
  const t0 = p ? Math.floor((p.start - 20) / 4) * 4 : 0;
  const truth: Vec3[] = [];
  for (let i = 0; i <= FRAGMENT * 4; i++) truth.push(truePositionAt(traj, t0 + i / 4));
  const pauses = traj.truth.pauses.filter((q) => q.end > t0 && q.start < t0 + FRAGMENT).map((q) => ({ pos: q.position, dur: Math.min(q.end, t0 + FRAGMENT) - Math.max(q.start, t0) }));
  const f = { t0, truth, pauses, traj };
  fragCache.set(key, f);
  return f;
}
/** Zapis fragmentu co `step` s (chwile t0, t0 + krok, …). */
export function fragmentSamples(f: Fragment, step: number): { times: number[]; pos: Vec3[] } {
  const times: number[] = [];
  for (let k = 0; k * step <= FRAGMENT + 1e-9; k++) times.push(f.t0 + k * step);
  return { times, pos: times.map((t) => truePositionAt(f.traj, t)) };
}

// ───────────── karuzela ─────────────
export const sampleRate = (step: number): number => 1 / step;
export const apparent = (f: number, step: number): number => aliasFrequency(f, sampleRate(step));
/** Najbliższa całkowita wielokrotność częstości zapisu: zaokrąglenie(prawdziwa / częstość zapisu). */
export const nearestMultiple = (f: number, step: number): number => Math.round((f - apparent(f, step)) * step);
/** Najdłuższy wierny krok: 1 / (2 × prawdziwa). */
export const maxFaithfulStep = (f: number): number => 1 / (2 * f);
export const PHI0 = 0.95; // kąt karuzeli w chwili 0 (ułamek obrotu) — odtworzenie zaczyna się u góry wykresu

/** Kąt (ułamek obrotu 0…1) przy obrocie `freq` obr/s od kąta PHI0, pocięty na kawałki między przejściami przez pełny obrót. */
export function sawPieces(freq: number, window: number, phi0 = PHI0): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = [];
  const u = (t: number): number => phi0 + freq * t;
  let t = 0;
  while (t < window - 1e-9 && out.length < 200) {
    const base = freq >= 0 ? Math.floor(u(t) + 1e-9) : Math.ceil(u(t) - 1e-9) - 1;
    const tb = freq > 0 ? (base + 1 - phi0) / freq : freq < 0 ? (base - phi0) / freq : window;
    const end = Math.min(window, Math.max(tb, t + 1e-6));
    out.push([[t, u(t) - base], [end, u(end) - base]]);
    t = end;
  }
  return out;
}
/** Zapisy kąta co `step` s w oknie: [chwila, ułamek obrotu]. */
export function angleSamples(freq: number, step: number, window: number, phi0 = PHI0): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let k = 0; k * step <= window + 1e-9; k++) {
    const v = phi0 + freq * k * step;
    out.push([k * step, ((v % 1) + 1) % 1]);
  }
  return out;
}

// ───────────── piaskownica i pokazy: sesje z pamięcią podręczną ─────────────
export const PORTION = 50; // tyle sesji na build liczy się od razu; reszta — akcją, porcjami
const sessCache = new Map<string, SessionM>();
export function sessionAt(seed: number, after: boolean, s: number, pause: number, steps: readonly number[], thr: number): SessionM {
  const key = `${after ? 'a' : 'b'}|${seed}|${s}|${pause}|${steps.join(',')}|${thr}`;
  let r = sessCache.get(key);
  if (!r) {
    if (sessCache.size > 5000) sessCache.clear();
    r = sessionMeasures(trajectory(after ? seedA(seed, s) : seedB(seed, s), pause), steps, thr);
    sessCache.set(key, r);
  }
  return r;
}
/** Średnia drogi buildu 1.8 przy zadanej szansie postoju, przy krokach 0,5 i 2 s (pokaz pułapki 2). */
export function afterAt(seed: number, pause: number): { L05: number; L2: number; ratio: number } {
  const rows = Array.from({ length: N_SESS }, (_, i) => sessionAt(seed, true, i + 1, pause, [STEP_B, STEP_A], STOP_THR));
  return { L05: mean(rows.map((r) => r.L[0])), L2: mean(rows.map((r) => r.L[1])), ratio: mean(rows.map((r) => r.L[1] / r.L[0])) };
}
