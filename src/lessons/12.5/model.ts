/**
 * Lekcja 12.5 — model: jedna prawdziwa trasa z generatora zapisana z dwoma krokami (build 1.5 co 0,2 s,
 * build 1.6 co 1 s), cztery miary trasy, przepróbkowanie do wspólnego kroku, okna krętości, postoje,
 * podobieństwo tras (Fréchet, DTW). Bez tekstów.
 */
import { mean } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { discreteFrechet, dynamicTimeWarping, resampleTrackByTime } from '../../stats/spatial';
import {
  generateTrajectory,
  sampleEveryInterval,
  trackPathLength,
  trackTimeInZones,
  vecDistance,
  type Track,
  type TrueTrajectory,
  type Vec3,
} from '../../world';

export const DURATION = 600, DT = 0.05, WALK = 1.4, PAUSE = 0.35;
export const STEP_A = 0.2; // build 1.5 (przed)
export const STEP_B = 1; // build 1.6 (po)
export const STEP_TASK = 2; // zadanie 12.5-z3: zapis co 2 s zamiast co 1 s
export const WINDOW = 10; // okno krętości (s)
export const STOP_THR = 0.2; // próg postoju (m/s)
export const DEFAULT_SEED_X = 26;
export const STREAM_TRAJ = 0;
export const MANY = 200;
export const CHUNK = 2;
/** Kroki zapisu na suwakach (wszystkie dzielą 600 s, więc ostatnia próbka wypada na końcu sesji). */
export const STEPS = [0.05, 0.1, 0.2, 0.5, 1, 2, 4, 8] as const;
export const COMMON_STEPS = [0.5, 1, 2, 4] as const;
export const ANCHOR_STEPS = [0.05, 0.2, 1, 4] as const;
export const DRAW_MAX = 2000, SPHERES_MAX = 3001;
export const DIGITS = { L: 1, V: 3, T: 2, S: 1, A: 1, D: 1 } as const;

export const STEP_ORDER = ['probki', 'predkosc', 'kretosc', 'postoj', 'tabela', 'wspolny', 'podobienstwo', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Średnie miary jednej sesji: droga [m], prędkość [m/s], krętość w oknach 10 s, postój [s], czas w Arenie [s], przemieszczenie [m]. */
export interface Row { L: number; V: number; T: number; S: number; A: number; D: number }
/**
 * Kotwice niezależne od ziarna: średnie z 200 sesji generatora (ziarna 1–200, ustawienia domyślne, próg 0,2 m/s),
 * policzone przy budowie lekcji; test lekcji odtwarza je w całości.
 */
export const ANCHOR: Record<number, Row> = {
  0.05: { L: 622.2, V: 1.037, T: 4.334, S: 147.9, A: 221.6, D: 11.14 },
  0.2: { L: 615.2, V: 1.025, T: 4.244, S: 143.8, A: 221.6, D: 11.14 },
  1: { L: 569.0, V: 0.948, T: 3.537, S: 125.4, A: 221.45, D: 11.14 },
  2: { L: 508.6, V: 0.848, T: 2.763, S: 109.0, A: 221.45, D: 11.14 },
  4: { L: 403.9, V: 0.673, T: 1.559, S: 94.6, A: 221.16, D: 11.14 },
};
/**
 * Krętość z zapisu co 0,2 s, gdy każde okno 10 s kończy się na tej samej próbce co w zapisie co 1 s
 * (k·10 s + 9 s zamiast k·10 s + 9,8 s): średnia z 200 sesji. Różnica do ANCHOR[0,2].T to wpływ samej granicy okna.
 */
export const ANCHOR_T_ALIGNED = 3.875;
export const ANCHOR_STOP_TRUE = 149.3;
/** krętość całej sesji (zapis co 0,2 s): 5. percentyl, mediana, 95. percentyl w 200 sesjach */
export const ANCHOR_WHOLE = { p5: 33.7, median: 48.2, p95: 397.9 };
/** iloraz „droga co 2 s / droga co 1 s”: średnia i środkowe 90% sesji */
export const ANCHOR_R21 = { mean: 0.894, p5: 0.871, p95: 0.918 };

// ───────────────────────────── trasa i zapisy ─────────────────────────────

export interface Cfg { walk: number; pause: number }
export const DEFAULT_CFG: Cfg = { walk: WALK, pause: PAUSE };

const trajCache = new Map<string, TrueTrajectory>();
/** Trajektoria jednej sesji (gęsto co 0,05 s; pamięć podręczna). `dt` = krok gęstego zapisu (szybciej przy 4 s, plan ten sam). */
export function trajectoryFor(seed: number, cfg: Cfg = DEFAULT_CFG, dt: number = DT): TrueTrajectory {
  const key = `${seed}|${cfg.walk}|${cfg.pause}|${dt}`;
  let t = trajCache.get(key);
  if (!t) {
    t = generateTrajectory({ duration: DURATION, dt, walkSpeed: cfg.walk, pauseChance: cfg.pause }, new Rng(seed, STREAM_TRAJ));
    if (trajCache.size > 16) trajCache.delete(trajCache.keys().next().value as string);
    trajCache.set(key, t);
  }
  return t;
}

const recCache = new WeakMap<TrueTrajectory, Map<number, Track>>();
/** Zapis co `h` s odczytany z planu generatora (ten sam kod co w telemetrii). */
export function recordOf(traj: TrueTrajectory, h: number): Track {
  let m = recCache.get(traj);
  if (!m) recCache.set(traj, (m = new Map()));
  let r = m.get(h);
  if (!r) m.set(h, (r = sampleEveryInterval(traj, { interval: h })));
  return r;
}

/** Przepróbkowanie: położenia co `step` s z interpolacji liniowej między próbkami zapisu. */
export function resampled(track: Track, step: number): Track {
  const r = resampleTrackByTime(track.times, track.positions, step);
  const positions = r.positions.map((p) => [p[0], p[1], p[2]] as Vec3);
  return { times: r.times, positions, zones: positions.map(() => null), duration: track.duration, scheme: `przepróbkowane co ${step} s` };
}

// ───────────────────────────── miary ─────────────────────────────

/** Krętość każdego okna: droga po próbkach okna / odległość prosta pierwsza–ostatnia próbka okna (jak trackTortuosity). */
export function windowRatios(track: Track, win: number = WINDOW): Array<{ from: number; to: number; path: number; straight: number; ratio: number }> {
  const out: Array<{ from: number; to: number; path: number; straight: number; ratio: number }> = [];
  const n = track.positions.length, t0 = track.times[0], P = track.positions;
  let from = 0;
  for (let i = 1; i <= n; i++) {
    if (i < n && Math.floor((track.times[i] - t0) / win) === Math.floor((track.times[from] - t0) / win)) continue;
    const to = i - 1;
    if (to > from) {
      let path = 0;
      for (let j = from + 1; j <= to; j++) path += vecDistance(P[j - 1], P[j]);
      const straight = vecDistance(P[from], P[to]);
      if (straight > 1e-9) out.push({ from, to, path, straight, ratio: path / straight });
    }
    from = i;
  }
  return out;
}

/** Liczba odcinków wolniejszych niż próg i ich łączny czas. */
export function slowSegments(track: Track, thr: number = STOP_THR): { count: number; time: number } {
  let count = 0, time = 0;
  for (let i = 1; i < track.positions.length; i++) {
    const dt = track.times[i] - track.times[i - 1];
    if (dt > 0 && vecDistance(track.positions[i - 1], track.positions[i]) / dt < thr) { count++; time += dt; }
  }
  return { count, time };
}

/** Postoje widoczne w zapisie: ciągi kolejnych wolnych odcinków (początek, koniec, miejsce). */
export function stopsOf(track: Track, thr: number = STOP_THR): Array<{ start: number; end: number; pos: Vec3 }> {
  const out: Array<{ start: number; end: number; pos: Vec3 }> = [];
  let open = -1;
  const n = track.positions.length;
  for (let i = 1; i <= n; i++) {
    const slow = i < n && track.times[i] > track.times[i - 1] && vecDistance(track.positions[i - 1], track.positions[i]) / (track.times[i] - track.times[i - 1]) < thr;
    if (slow && open < 0) open = i - 1;
    if (!slow && open >= 0) {
      out.push({ start: track.times[open], end: track.times[i - 1], pos: track.positions[open] });
      open = -1;
    }
  }
  return out;
}

export interface Measures { L: number; V: number; T: number; S: number; windows: number; slow: number }
/** Cztery miary trasy: droga, średnia prędkość = droga / czas, krętość = średnia z okien, czas postoju. */
export function measuresOf(track: Track, win: number = WINDOW, thr: number = STOP_THR): Measures {
  const L = trackPathLength(track), n = track.times.length;
  const span = n > 1 ? track.times[n - 1] - track.times[0] : NaN;
  const w = windowRatios(track, win), s = slowSegments(track, thr);
  return { L, V: L / span, T: w.length ? mean(w.map((x) => x.ratio)) : NaN, S: s.time, windows: w.length, slow: s.count };
}

/** Miary, które nie korzystają z odległości między próbkami: czas w Arenie i przemieszczenie start–koniec. */
export function chancesOf(track: Track): { A: number; D: number } {
  const P = track.positions;
  return { A: trackTimeInZones(track).seconds.arena, D: vecDistance(P[0], P[P.length - 1]) };
}

const mCache = new WeakMap<Track, Measures>();
export function measures(track: Track): Measures {
  let m = mCache.get(track);
  if (!m) mCache.set(track, (m = measuresOf(track)));
  return m;
}

/** Okno 10 s pokazywane w kroku 3: to, w którym zapis co 1 s traci najwięcej krętości względem zapisu co 0,2 s. */
export function showcaseWindow(traj: TrueTrajectory): { k: number; a: ReturnType<typeof windowRatios>[number]; b: ReturnType<typeof windowRatios>[number] } {
  const A = recordOf(traj, STEP_A), B = recordOf(traj, STEP_B);
  const wa = windowRatios(A), wb = windowRatios(B);
  const byK = new Map(wb.map((w) => [Math.floor(B.times[w.from] / WINDOW), w]));
  let best: { k: number; a: (typeof wa)[number]; b: (typeof wb)[number] } | null = null;
  for (const a of wa) {
    const k = Math.floor(A.times[a.from] / WINDOW), b = byK.get(k);
    if (!b || a.straight < 3 || a.ratio > 3) continue; // czytelne okno: gracz przeszedł co najmniej 3 m
    if (!best || a.ratio - b.ratio > best.a.ratio - best.b.ratio) best = { k, a, b };
  }
  if (!best) best = { k: 0, a: wa[0], b: wb[0] };
  return best;
}

/** Fragment trasy (20 s) z największą różnicą dróg między zapisami — pokaz pułapki 1. */
export function showcaseSpan(traj: TrueTrajectory, span = 20): number {
  const A = recordOf(traj, STEP_A), B = recordOf(traj, STEP_B);
  let best = 0, bestCut = -1;
  for (let t = 0; t + span <= DURATION; t += span) {
    const seg = (r: Track): number => {
      let s = 0;
      for (let i = 1; i < r.times.length; i++) if (r.times[i - 1] >= t - 1e-9 && r.times[i] <= t + span + 1e-9) s += vecDistance(r.positions[i - 1], r.positions[i]);
      return s;
    };
    const cut = seg(A) - seg(B);
    if (cut > bestCut) { bestCut = cut; best = t; }
  }
  return best;
}

// ───────────────────────────── podobieństwo tras ─────────────────────────────

/** Przykład z kroku 7 (płasko, metry). */
export const ROUTE_A: ReadonlyArray<readonly [number, number]> = [[0, 0], [1, 0], [2, 0], [3, 0]];
export const ROUTE_B: ReadonlyArray<readonly [number, number]> = [[0, 1], [1, 1], [2, 2], [3, 1]];
/** Pary przy najlepszym marszu (tu: punkt z punktem o tym samym numerze) i ich odległości. */
export const PAIRS = ROUTE_A.map((a, i) => ({ i, j: i, d: Math.hypot(a[0] - ROUTE_B[i][0], a[1] - ROUTE_B[i][1]) }));
export const FRECHET = discreteFrechet(ROUTE_A, ROUTE_B);
export const DTW = dynamicTimeWarping(ROUTE_A, ROUTE_B);

/** Fréchet i średnia DTW między dwiema trasami 3D. */
export function similarity(a: Track, b: Track): { frechet: number; dtw: number } {
  return { frechet: discreteFrechet(a.positions, b.positions), dtw: dynamicTimeWarping(a.positions, b.positions).meanDistance };
}

// ───────────────────────────── wiele sesji ─────────────────────────────

/** Sesja z zestawu „200 sesji”: plan ten sam, gęsty zapis co 4 s (szybciej); miary z zapisów odczytanych z planu. */
export function sessionRows(seed: number, hs: readonly number[], cfg: Cfg = DEFAULT_CFG, win = WINDOW, thr = STOP_THR, common: number | null = null): Row[] {
  const traj = generateTrajectory({ duration: DURATION, dt: 4, walkSpeed: cfg.walk, pauseChance: cfg.pause }, new Rng(seed, STREAM_TRAJ));
  return hs.map((h) => {
    const raw = sampleEveryInterval(traj, { interval: h });
    const m = measuresOf(common ? resampled(raw, common) : raw, win, thr), c = chancesOf(raw);
    return { L: m.L, V: m.V, T: m.T, S: m.S, A: c.A, D: c.D };
  });
}

export function meanRows(rows: readonly Row[]): Row {
  const k = (f: keyof Row): number => mean(rows.map((r) => r[f]).filter((v) => !Number.isNaN(v)));
  return { L: k('L'), V: k('V'), T: k('T'), S: k('S'), A: k('A'), D: k('D') };
}

/** Przerzedzenie linii do rysowania: co k-ty punkt + ostatni. */
export function thin(points: readonly Vec3[], max: number = DRAW_MAX): Vec3[] {
  const k = Math.max(1, Math.ceil(points.length / (max - 1)));
  const out: Vec3[] = [];
  for (let i = 0; i < points.length; i += k) out.push(points[i]);
  if (out[out.length - 1] !== points[points.length - 1]) out.push(points[points.length - 1]);
  return out;
}

/** Werdykt zadania „ile procent drogi z zapisu co 1 s zostanie przy zapisie co 2 s”. */
export function keepVerdict(guessPct: number, truePct: number): 'trafione' | 'blisko' | 'daleko' {
  if (guessPct <= 60 || guessPct >= 98) return 'daleko'; // nazwane pomyłki: „połowa próbek, połowa drogi” i „bez zmian”
  const d = Math.abs(guessPct - truePct);
  return d <= 4 ? 'trafione' : d <= 10 ? 'blisko' : 'daleko';
}
