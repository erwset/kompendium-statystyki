/**
 * Lekcja 5.14 — model: trajektoria z generatora, zapis co stały odstęp, odtworzenie (odcinki albo
 * krzywa Catmulla–Roma), miary drogi, przejścia przez ściany i wizyty. Bez tekstów.
 */
import type { Env } from '../../engine/types';
import { Rng } from '../../stats/rng';
import {
  generateTrajectory,
  sampleEveryInterval,
  trackMeanSpeed,
  trackPathLength,
  trackVisitCounts,
  trackWallCrossings,
  trackZoneVisits,
  ZONE_NEIGHBORS,
  zoneIdAt,
  type Track,
  type TrueTrajectory,
  type Vec3,
  type WallCrossing,
  type ZoneId,
  type ZoneVisit,
} from '../../world';

export const DURATION = 600;
export const DT = 0.05;
export const WALK = 1.4;
export const PAUSE = 0.35; // domyślna szansa postoju generatora
export const DEFAULT_SEED_X = 1;
export const STREAM_TRAJ = 0; // ziarno lekcji = ziarno generatora ruchu
export const STREAM_TRAP = 3;
export const DENSE = 1; // dzisiejszy zapis (s)
export const SPARSE = 4; // planowany zapis (s)
export const TUNNEL_INT = 8; // odstęp, przy którym giną wizyty w Tunelu
export const TASK_INT = 8; // odstęp w zadaniu 5.14-z1 (inny niż w predykcji kroku 4)
/** Sesja pokazowa kroku 6 (przy 8 s gubi wizytę w Tunelu); gdy lekcja ma to samo ziarno, bierzemy zapasową. */
export const SHOWCASE_SEED = 2, SHOWCASE_ALT = 3;
export const showcaseSeed = (lessonSeed: number): number => (lessonSeed === SHOWCASE_SEED ? SHOWCASE_ALT : SHOWCASE_SEED);
export const CIRCLE_R = 3; // promień okręgu wokół filaru (m)
export const SMOOTH_PER_SEG = 10; // punkty krzywej między dwiema próbkami
export const DRAW_MAX = 2000; // najwięcej punktów rysowanej linii prawdy
export const INTERVALS = [0.25, 0.5, 1, 2, 4, 8] as const; // wybór odstępu w kroku 6
export const MANY = 100; // sesje w akcji „100 sesji"
export const DIGITS_M = 1; // metry
export const DIGITS_RATIO = 3; // ilorazy

export const STEP_ORDER = ['prawda', 'co1', 'dlaczego', 'co4', 'sciany', 'wizyty', 'interpolacja', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/**
 * Kotwice niezależne od ziarna: średnie z 200 sesji generatora przy ustawieniach domyślnych
 * (policzone przy budowie lekcji; test lekcji odtwarza je ze 100 sesji). Nie zależą od ziarna lekcji.
 */
export const ANCHOR_SESSIONS = 200;
export const ANCHOR = {
  ratio: { 0.25: 0.982, 0.5: 0.96, 1: 0.912, 2: 0.815, 4: 0.647, 8: 0.446 } as Record<number, number>,
  walls: { 0.25: 0, 0.5: 0.01, 1: 0.14, 2: 0.79, 4: 2.4, 8: 4.3 } as Record<number, number>,
  /** średni iloraz „droga z zapisu co 4 s / droga z zapisu co 1 s" */
  sparseOverDense: 0.71,
  /** 5. i 95. percentyl tego ilorazu (środkowe 90% sesji) */
  sparseOverDense90: [0.65, 0.76] as [number, number],
  /** to samo dla zapisu co 8 s (zadanie 5.14-z1): średni iloraz „droga co 8 s / droga co 1 s” i środkowe 90% sesji */
  taskOverDense: 0.49,
  taskOverDense90: [0.43, 0.55] as [number, number],
  tunnelTrue: 2.88,
  tunnelAt4: 2.81,
  tunnelAt8: 2.38,
  tunnelMeanS: 8,
  smoothAt4: 0.68,
};

// ───────────────────────────── trajektoria ─────────────────────────────

export interface WalkCfg {
  walk: number;
  pause: number;
}
export const DEFAULT_CFG: WalkCfg = { walk: WALK, pause: PAUSE };

const thinCache = new WeakMap<TrueTrajectory, Vec3[]>();
/** Prawdziwa droga przerzedzona do rysowania (liczby zawsze z pełnych danych). */
export function truthDrawn(traj: TrueTrajectory): Vec3[] {
  let t = thinCache.get(traj);
  if (!t) thinCache.set(traj, (t = thin(traj.positions)));
  return t;
}

const cache = new Map<string, TrueTrajectory>();
/** Trajektoria jednej sesji z ziarna (pamięć podręczna — generator liczy 12 001 punktów). */
export function trajectoryFor(seed: number, cfg: WalkCfg = DEFAULT_CFG, stream = STREAM_TRAJ): TrueTrajectory {
  const key = `${seed}|${stream}|${cfg.walk}|${cfg.pause}`;
  let t = cache.get(key);
  if (!t) {
    t = generateTrajectory({ duration: DURATION, dt: DT, walkSpeed: cfg.walk, pauseChance: cfg.pause }, new Rng(seed, stream));
    if (cache.size > 24) cache.delete(cache.keys().next().value as string);
    cache.set(key, t);
  }
  return t;
}
export const trajectory = (env: Env, cfg: WalkCfg = DEFAULT_CFG): TrueTrajectory => trajectoryFor(env.seed, cfg);

// ───────────────────────────── odtworzenie ─────────────────────────────

/** Krzywa Catmulla–Roma przez próbki: między każdą parą próbek SMOOTH_PER_SEG odcinków; końce powielone. */
export function catmullRom(track: Track, per: number = SMOOTH_PER_SEG): Track {
  const p = track.positions, n = p.length;
  if (n < 2) return track;
  const pos: Vec3[] = [], times: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(n - 1, i + 2)];
    for (let j = 0; j < per; j++) {
      const u = j / per, u2 = u * u, u3 = u2 * u;
      const c = (k: number): number =>
        0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
      pos.push([c(0), c(1), c(2)]);
      times.push(track.times[i] + u * (track.times[i + 1] - track.times[i]));
    }
  }
  pos.push(p[n - 1]);
  times.push(track.times[n - 1]);
  return { times: Float64Array.from(times), positions: pos, zones: pos.map((q) => zoneIdAt(q)), duration: track.duration, scheme: `${track.scheme}, krzywa` };
}

export interface Recon {
  interval: number;
  smooth: boolean;
  samples: Track;
  /** linia odtworzenia (próbki albo punkty krzywej) */
  line: Track;
  length: number;
  crossings: WallCrossing[];
  visits: Record<ZoneId, number>;
  seenVisits: ZoneVisit[];
  /** kolejne widoczne wizyty w strefach bez wspólnych drzwi (np. Hol → Arena z pominięciem Tunelu) */
  jumps: number;
  speed: number;
}

/** Ile razy dwie kolejne widoczne wizyty dotyczą stref bez wspólnych drzwi. */
export function zoneJumps(visits: readonly ZoneVisit[]): number {
  let n = 0;
  for (let i = 1; i < visits.length; i++) if (!ZONE_NEIGHBORS[visits[i - 1].zone].includes(visits[i].zone)) n++;
  return n;
}

const reconCache = new Map<string, Recon>();
/** Zapis co `interval` s i odtworzenie drogi; wizyty zawsze z samych próbek. */
export function reconstruct(traj: TrueTrajectory, interval: number, smooth = false): Recon {
  const key = `${interval}|${smooth}`;
  const hit = reconCache.get(key);
  if (hit && (hit as Recon & { traj?: TrueTrajectory }).traj === traj) return hit;
  const samples = sampleEveryInterval(traj, { interval });
  const line = smooth ? catmullRom(samples) : samples;
  const length = trackPathLength(line);
  const r: Recon = {
    interval, smooth, samples, line, length,
    crossings: trackWallCrossings(line),
    visits: trackVisitCounts(samples),
    seenVisits: trackZoneVisits(samples),
    jumps: 0,
    speed: trackMeanSpeed(line),
  };
  r.jumps = zoneJumps(r.seenVisits);
  if (reconCache.size > 40) reconCache.clear();
  reconCache.set(key, Object.assign(r, { traj }));
  return r;
}

/** Prawdziwa droga — dokładna długość z planu generatora. */
export const trueLength = (traj: TrueTrajectory): number => traj.truth.pathLength;
/** Droga z gęstego zapisu (co 0,05 s) = suma odległości między kolejnymi zapisami. */
export const denseLength = (traj: TrueTrajectory): number => trackPathLength(traj);
export const trueSpeed = (traj: TrueTrajectory): number => trackMeanSpeed(traj);
export const trueTunnel = (traj: TrueTrajectory): number => traj.truth.visitCount.tunel;

// ───────────────────────────── okrąg wokół filaru ─────────────────────────────

/** kąt (rad) = prędkość × odstęp / promień */
export const circleAngle = (interval: number, speed: number = WALK, r: number = CIRCLE_R): number => (speed * interval) / r;
/** cięciwa / łuk = sin(kąt / 2) / (kąt / 2) */
export const chordRatio = (interval: number, speed: number = WALK, r: number = CIRCLE_R): number => {
  const h = circleAngle(interval, speed, r) / 2;
  return h === 0 ? 1 : Math.sin(h) / h;
};

// ───────────────────────────── wiele sesji ─────────────────────────────

/**
 * Sesja z zestawu „wiele sesji": gęsty zapis co FAST_DT s zamiast 0,05 s — plan ruchu (a więc prawda i próbki)
 * jest identyczny, bo generator losuje plan z osobnego strumienia, a próbki czyta z planu; liczy się 10 razy szybciej.
 */
export const FAST_DT = 4;
export interface SessionStats { trueLen: number; len: number; ratio: number; walls: number; tunnelTrue: number; tunnelSeen: number }
export function sessionStats(seed: number, interval: number, cfg: WalkCfg = DEFAULT_CFG, smooth = false, stream = STREAM_TRAJ): SessionStats {
  const traj = generateTrajectory({ duration: DURATION, dt: FAST_DT, walkSpeed: cfg.walk, pauseChance: cfg.pause }, new Rng(seed, stream));
  const s = sampleEveryInterval(traj, { interval });
  const line = smooth ? catmullRom(s) : s;
  const len = trackPathLength(line), trueLen = trueLength(traj);
  return { trueLen, len, ratio: len / trueLen, walls: trackWallCrossings(line).length, tunnelTrue: trueTunnel(traj), tunnelSeen: trackVisitCounts(s).tunel };
}

/** Przerzedzenie linii do rysowania: co k-ty punkt + ostatni (najwyżej `max` punktów). */
export function thin(points: readonly Vec3[], max: number = DRAW_MAX): Vec3[] {
  const k = Math.ceil(points.length / (max - 1));
  const out: Vec3[] = [];
  for (let i = 0; i < points.length; i += k) out.push(points[i]);
  if (out[out.length - 1] !== points[points.length - 1]) out.push(points[points.length - 1]);
  return out;
}

/** Zakres „trafione" niezależny od ziarna (w %): środkowe 90% sesji z zapasem. */
export const HIT_RANGE: [number, number] = [22, 36];
/** Werdykt predykcji „o ile procent krócej" (w punktach procentowych). */
export function lossVerdict(guessPct: number, truePct: number): 'trafione' | 'blisko' | 'daleko' {
  if (guessPct >= 60 || guessPct <= 5) return 'daleko'; // nazwane pomyłki: „4 razy mniej próbek" i „prawie bez zmian"
  const d = Math.abs(guessPct - truePct);
  if (d <= 5 || (guessPct >= HIT_RANGE[0] && guessPct <= HIT_RANGE[1])) return 'trafione';
  return d <= 15 ? 'blisko' : 'daleko';
}
/** Zakres „trafione” zadania z zapisem co 8 s (w %): środkowe 90% sesji (45–57%) z zapasem. */
export const HIT_RANGE_TASK: [number, number] = [43, 59];
/** Werdykt zadania „o ile procent krócej przy zapisie co 8 s”. */
export function lossVerdictTask(guessPct: number, truePct: number): 'trafione' | 'blisko' | 'daleko' {
  if (guessPct >= 85 || guessPct <= 10) return 'daleko'; // nazwane pomyłki: „8 razy mniej próbek” i „prawie bez zmian”
  const d = Math.abs(guessPct - truePct);
  if (d <= 5 || (guessPct >= HIT_RANGE_TASK[0] && guessPct <= HIT_RANGE_TASK[1])) return 'trafione';
  return d <= 15 ? 'blisko' : 'daleko';
}
