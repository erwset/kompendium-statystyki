/**
 * Lekcja 5.6 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * „Dzień Stacji” (część 5): 10 000 sesji, 2 000 użytkowników o stałym rozkładzie sesji
 * (800 × 1, 500 × 3, 400 × 6, 200 × 12, 100 × 29), lejek w trybie dokładnym z generateSessions
 * (6 000 → 3 000 → 1 200), zwykłe zdarzenia (średnio REGULAR_MEAN na sesję), błędy (średnio ERR_MEAN na sesję),
 * czas klatki sesji w Arenie z klasy sprzętu użytkownika (25 / 20 / 16 ms, odchylenia 8 / 3 / 1,5 ms)
 * i drugi dzień: wraca RETURN_CHANCE użytkowników, każdy z jedną sesją.
 *
 * Losowanie próby na trzech poziomach (zdarzenia / sesje / użytkownicy) z tą samą szansą. Próba zdarzeń jest
 * liczona per sesja: każde zdarzenie lejka osobno, a zwykłe zdarzenia i błędy jako liczby zachowanych
 * (rozkład dwumianowy) — bez budowania 630 000 wierszy. Czas klatki zachowanych zdarzeń sesji: suma =
 * liczba × średnia sesji + szum losowania podzbioru (normalny, z poprawką na skończoną liczbę zdarzeń).
 *
 * src/world nie ma jeszcze wspólnego „dnia Stacji” (stationDay, czesc-5.md) — ten plik składa go z generateSessions,
 * drawCategories, drawPoisson i sessionFramesTruth.
 */
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { sampleBinomial } from '../../stats/dist';
import { mean, sd } from '../../stats/describe';
import {
  DEFAULT_SESSIONS,
  HARDWARE_SHARES,
  drawCategories,
  drawPoisson,
  generateSessions,
  generateTrajectory,
  permutation,
  sampleEveryInterval,
  sessionFramesTruth,
  trackPathLength,
  type Track,
} from '../../world';

// ───────────────────────────── prawda o świecie ─────────────────────────────

/** Rozkład sesji na użytkownika (część 5): k sesji ma n użytkowników. */
export const USER_PLAN: ReadonlyArray<{ k: number; n: number }> = [
  { k: 1, n: 800 },
  { k: 3, n: 500 },
  { k: 6, n: 400 },
  { k: 12, n: 200 },
  { k: 29, n: 100 },
];
export const USERS = USER_PLAN.reduce((a, c) => a + c.n, 0);
export const SESSIONS = USER_PLAN.reduce((a, c) => a + c.k * c.n, 0);
/** Lejek (src/world, lekcja 2.4): szanse kolejnych kroków. */
export const FUNNEL_CHANCE = [DEFAULT_SESSIONS.galleryChance, DEFAULT_SESSIONS.workshopChanceGivenGallery, DEFAULT_SESSIONS.taskChanceGivenWorkshop] as const;
/** Liczby sesji na krokach lejka w trybie dokładnym: 6 000, 3 000, 1 200. */
export const FUNNEL_COUNTS: readonly number[] = [
  Math.round(SESSIONS * FUNNEL_CHANCE[0]),
  Math.round(SESSIONS * FUNNEL_CHANCE[0] * FUNNEL_CHANCE[1]),
  Math.round(SESSIONS * FUNNEL_CHANCE[0] * FUNNEL_CHANCE[1] * FUNNEL_CHANCE[2]),
];
/** Szansa powrotu następnego dnia (src/world, DEFAULT_SESSIONS). */
export const RETURN_CHANCE = DEFAULT_SESSIONS.returnChanceIfArena;
/** Średnia liczba zwykłych zdarzeń (interakcji) na sesję i błędów na sesję. */
export const REGULAR_MEAN = 62;
export const ERR_MEAN = 0.3;
/** Czas klatki w Arenie dla klas sprzętu (z src/world) i rozrzut sesji w klasie (część 5). */
export const CLASS_MS = sessionFramesTruth({ zone: 'arena' }).classMs;
export const CLASS_SD = [8, 3, 1.5] as const;
/** Rozrzut czasu klatki pojedynczych zdarzeń wokół średniej sesji (ms). */
export const EVENT_SD = 4;
const MIN_FRAME_MS = 2;

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Szansa zachowania w krokach: 10%. */
export const P_MAIN = 0.1;
/** Zadanie 2: szansa w losowaniu zdarzeń. */
export const P_TASK = 0.2;
/** Piaskownica: suwak szansy. */
export const P_SLIDER = { min: 0.01, max: 0.5, step: 0.01 } as const;
/** Piaskownica: przykład z intro. */
export const P_SANDBOX_TRY = 0.5;
/** Liczba prób w kroku 7 i w akcjach. */
export const TRIALS = 100;
/** Godziny w dniu (zdarzenia na godzinę). */
export const HOURS = 24;
/** Użytkownik „przeciętny” w kroku 5: tyle sesji, ile wynosi średnia. */
export const AVG_K = SESSIONS / USERS;

/** Strumienie losowości. */
export const STREAM_POP = 1;
export const STREAM_SAMPLE = 2;
export const STREAM_TRIALS = 3;
export const STREAM_TRAJ = 4;
export const STREAM_TRAP = 5;
export const STREAM_TASK = 6;

export type Level = 'zdarzenia' | 'sesje' | 'uzytkownicy';
export const LEVELS: readonly Level[] = ['zdarzenia', 'sesje', 'uzytkownicy'];

/** Kolejność kroków (id) — teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['pietra', 'zdarzenia', 'lejek', 'sesje', 'na-uzytkownika', 'uzytkownicy', 'cena', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dane ─────────────────────────────

export interface Population {
  /** Użytkownik każdej sesji (0 … USERS − 1). */
  user: Uint16Array;
  /** Zdarzenia lejka sesji: bit 1 — wejście do Galerii, 2 — do Warsztatu, 4 — zadanie ukończone. */
  funnel: Uint8Array;
  /** Zwykłe zdarzenia (interakcje) sesji — każde z czasem klatki. */
  regular: Uint16Array;
  /** Zdarzenia typu błąd w sesji. */
  errors: Uint8Array;
  /** Średni czas klatki zdarzeń sesji (ms). */
  frame: Float64Array;
  /** Klasa sprzętu użytkownika (0 słaby, 1 średni, 2 mocny). */
  hardware: Uint8Array;
  /** Zdarzenia jutrzejszej sesji użytkownika (0 = nie wrócił). */
  tomorrow: Uint16Array;
}

/** Bity zdarzeń lejka. */
export const G = 1;
export const W = 2;
export const T = 4;
/** Bit „sesja widoczna w próbie” (zachowane choć jedno jej zdarzenie). */
export const V = 8;

export const bitCount = (b: number): number => (b & 1) + ((b >> 1) & 1) + ((b >> 2) & 1);

/** Pierwszy numer użytkownika w każdej grupie planu (użytkownicy ułożeni grupami: 800 po 1 sesji, potem 500 po 3…). */
export const GROUP_START: readonly number[] = USER_PLAN.map((_, g) => USER_PLAN.slice(0, g).reduce((a, c) => a + c.n, 0));
/** Liczba sesji użytkownika u. */
export function sessionsOfUser(u: number): number {
  for (let g = USER_PLAN.length - 1; g >= 0; g--) if (u >= GROUP_START[g]) return USER_PLAN[g].k;
  return 0;
}

/** Dzień Stacji (i drugi dzień) z jednego strumienia. */
export function drawPopulation(rng: Rng): Population {
  const rFunnel = rng.fork(1);
  const rUsers = rng.fork(2);
  const rEvents = rng.fork(3);
  const rHw = rng.fork(4);
  const rFrame = rng.fork(5);
  const rRet = rng.fork(6);
  const table = generateSessions({ sessions: SESSIONS, mode: 'exact', hardwareShares: HARDWARE_SHARES }, rFunnel);
  const funnel = new Uint8Array(SESSIONS);
  for (let s = 0; s < SESSIONS; s++) funnel[s] = table.gallery[s] * G + table.workshop[s] * W + table.task[s] * T;
  // sesje rozdane użytkownikom w losowej kolejności
  const owners: number[] = [];
  for (let u = 0; u < USERS; u++) for (let j = sessionsOfUser(u); j > 0; j--) owners.push(u);
  const order = permutation(SESSIONS, rUsers);
  const user = new Uint16Array(SESSIONS);
  for (let s = 0; s < SESSIONS; s++) user[s] = owners[order[s]];
  const hardware = drawCategories('exact', USERS, HARDWARE_SHARES, rHw);
  const regular = new Uint16Array(SESSIONS);
  const errors = new Uint8Array(SESSIONS);
  const frame = new Float64Array(SESSIONS);
  for (let s = 0; s < SESSIONS; s++) {
    regular[s] = Math.max(1, drawPoisson(REGULAR_MEAN, rEvents));
    errors[s] = Math.min(255, drawPoisson(ERR_MEAN, rEvents));
    const h = hardware[user[s]];
    frame[s] = Math.max(MIN_FRAME_MS, CLASS_MS[h] + CLASS_SD[h] * rFrame.normal());
  }
  const back = drawCategories('exact', USERS, [1 - RETURN_CHANCE, RETURN_CHANCE], rRet);
  const tomorrow = new Uint16Array(USERS);
  for (let u = 0; u < USERS; u++) if (back[u]) tomorrow[u] = Math.max(1, drawPoisson(REGULAR_MEAN, rEvents));
  return { user, funnel, regular, errors, frame, hardware, tomorrow };
}

/** Populacja z ziarna lekcji (pamięć podręczna na kilka ostatnich ziaren — piaskownica liczy ją przy każdym suwaku). */
const popCache = new Map<number, Population>();
export function populationFor(env: Env): Population {
  const hit = popCache.get(env.seed);
  if (hit) return hit;
  const pop = drawPopulation(env.rng(STREAM_POP));
  if (popCache.size >= 4) popCache.delete(popCache.keys().next().value as number);
  popCache.set(env.seed, pop);
  return pop;
}

/** Wszystkie zdarzenia sesji: zwykłe + błędy + zdarzenia lejka. */
export const eventsOf = (pop: Population, s: number): number => pop.regular[s] + pop.errors[s] + bitCount(pop.funnel[s]);

// ───────────────────────────── próba ─────────────────────────────

export interface Sample {
  level: Level | 'pelne';
  p: number;
  /** Per sesja: bity G, W, T zachowanych zdarzeń lejka oraz V — sesja widoczna. */
  vis: Uint8Array;
  /** Per użytkownik: jutrzejsza sesja widoczna w próbie. */
  next: Uint8Array;
  /** Per użytkownik: decyzja na poziomie użytkowników (tylko 'uzytkownicy'; inaczej pusta). */
  userKept: Uint8Array;
  /** Zachowane błędy i wszystkie zachowane zdarzenia. */
  err: number;
  ev: number;
  /** Suma i liczba czasów klatki zachowanych zwykłych zdarzeń. */
  frameSum: number;
  frameN: number;
}

/** Pełne dane: „próba” z szansą 1. */
export function fullSample(pop: Population): Sample {
  const vis = new Uint8Array(SESSIONS);
  let err = 0;
  let ev = 0;
  let frameSum = 0;
  let frameN = 0;
  for (let s = 0; s < SESSIONS; s++) {
    vis[s] = pop.funnel[s] | V;
    err += pop.errors[s];
    ev += eventsOf(pop, s);
    frameSum += pop.regular[s] * pop.frame[s];
    frameN += pop.regular[s];
  }
  const next = Uint8Array.from(pop.tomorrow, (m) => (m > 0 ? 1 : 0));
  return { level: 'pelne', p: 1, vis, next, userKept: new Uint8Array(0), err, ev, frameSum, frameN };
}

/** Jedna próba z szansą p na podanym poziomie. */
export function drawSample(pop: Population, level: Level, p: number, rng: Rng): Sample {
  const vis = new Uint8Array(SESSIONS);
  const next = new Uint8Array(USERS);
  let err = 0;
  let ev = 0;
  let frameSum = 0;
  let frameN = 0;
  if (level === 'zdarzenia') {
    for (let s = 0; s < SESSIONS; s++) {
      let bits = 0;
      for (const b of [G, W, T]) if ((pop.funnel[s] & b) !== 0 && rng.float() < p) bits |= b;
      const m = pop.regular[s];
      const k = sampleBinomial(rng, m, p);
      const e = sampleBinomial(rng, pop.errors[s], p);
      const z = rng.normal();
      if (bits || k || e) bits |= V;
      vis[s] = bits;
      err += e;
      ev += k + e + bitCount(bits);
      frameSum += k * pop.frame[s] + Math.sqrt(k * (1 - k / m)) * EVENT_SD * z;
      frameN += k;
    }
    for (let u = 0; u < USERS; u++) if (pop.tomorrow[u] > 0 && rng.float() < 1 - (1 - p) ** pop.tomorrow[u]) next[u] = 1;
    return { level, p, vis, next, userKept: new Uint8Array(0), err, ev, frameSum, frameN };
  }
  const userKept = new Uint8Array(level === 'uzytkownicy' ? USERS : 0);
  if (level === 'uzytkownicy') for (let u = 0; u < USERS; u++) userKept[u] = rng.float() < p ? 1 : 0;
  for (let s = 0; s < SESSIONS; s++) {
    const keep = level === 'sesje' ? rng.float() < p : userKept[pop.user[s]] === 1;
    if (!keep) continue;
    vis[s] = pop.funnel[s] | V;
    err += pop.errors[s];
    ev += eventsOf(pop, s);
    frameSum += pop.regular[s] * pop.frame[s];
    frameN += pop.regular[s];
  }
  for (let u = 0; u < USERS; u++) {
    if (pop.tomorrow[u] === 0) continue;
    const keep = level === 'sesje' ? rng.float() < p : userKept[u] === 1;
    if (keep) next[u] = 1;
  }
  return { level, p, vis, next, userKept, err, ev, frameSum, frameN };
}

// ───────────────────────────── metryki ─────────────────────────────

export interface Metrics {
  /** Sesje widoczne w próbie. */
  sessions: number;
  /** Użytkownicy z choć jedną widoczną sesją dzisiaj. */
  users: number;
  /** Sesje z zachowanym wejściem do Galerii; z Galerią i Warsztatem; z Warsztatem; z Warsztatem i zadaniem; z całym łańcuchem. */
  g: number;
  gw: number;
  w: number;
  wt: number;
  gwt: number;
  /** Użytkownicy widoczni dziś i jutro. */
  back: number;
  err: number;
  ev: number;
  frameSum: number;
  frameN: number;
}

export function metricsOf(pop: Population, smp: Sample): Metrics {
  const seen = new Uint8Array(USERS);
  let sessions = 0;
  let users = 0;
  let g = 0;
  let gw = 0;
  let w = 0;
  let wt = 0;
  let gwt = 0;
  for (let s = 0; s < SESSIONS; s++) {
    const b = smp.vis[s];
    if (!(b & V)) continue;
    sessions++;
    const u = pop.user[s];
    if (!seen[u]) {
      seen[u] = 1;
      users++;
    }
    if (b & G) g++;
    if (b & W) w++;
    if ((b & G) && (b & W)) gw++;
    if ((b & W) && (b & T)) wt++;
    if ((b & (G | W | T)) === (G | W | T)) gwt++;
  }
  let back = 0;
  for (let u = 0; u < USERS; u++) if (seen[u] && smp.next[u]) back++;
  return { sessions, users, g, gw, w, wt, gwt, back, err: smp.err, ev: smp.ev, frameSum: smp.frameSum, frameN: smp.frameN };
}

/** Iloraz albo NaN przy zerowym mianowniku. */
export const ratio = (a: number, b: number): number => (b > 0 ? a / b : NaN);

export type MetricId = 'lejek' | 'sesje-na-uzytkownika' | 'powroty' | 'bledy' | 'klatka' | 'trajektoria';
export const METRIC_IDS: readonly MetricId[] = ['lejek', 'sesje-na-uzytkownika', 'powroty', 'bledy', 'klatka', 'trajektoria'];

/** Jedna liczba metryki (dla lejka: przejście Galeria → Warsztat). Trajektoria liczona osobno. */
export function metricValue(m: Metrics, id: Exclude<MetricId, 'trajektoria'>): number {
  switch (id) {
    case 'lejek':
      return ratio(m.gw, m.g);
    case 'sesje-na-uzytkownika':
      return ratio(m.sessions, m.users);
    case 'powroty':
      return ratio(m.back, m.users);
    case 'bledy':
      return ratio(m.err, m.ev);
    case 'klatka':
      return ratio(m.frameSum, m.frameN);
  }
}

/** Trzy przejścia lejka: Galeria / sesje, Warsztat / Galeria, zadanie / Warsztat. */
export function funnelSteps(m: Metrics): [number, number, number] {
  return [ratio(m.g, m.sessions), ratio(m.gw, m.g), ratio(m.wt, m.w)];
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

/** Oczekiwana liczba użytkowników z choć jedną sesją w próbie sesji p: suma n × (1 − (1 − p)^k). */
export function expectedVisibleUsers(p: number): number {
  return USER_PLAN.reduce((a, c) => a + c.n * (1 - (1 - p) ** c.k), 0);
}
/** Oczekiwana średnia sesji na widocznego użytkownika przy próbie sesji p. */
export const expectedSessionsPerUser = (p: number): number => (SESSIONS * p) / expectedVisibleUsers(p);

// ───────────────────────────── seria prób ─────────────────────────────

/** `n` prób na poziomie `level` z szansą p; z każdej — metryka. */
export function trialValues(pop: Population, level: Level, p: number, rng: Rng, n: number, id: Exclude<MetricId, 'trajektoria'>): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(metricValue(metricsOf(pop, drawSample(pop, level, p, rng)), id));
  return out;
}

/**
 * Średni czas klatki z jednej próby — szybka wersja dla serii (ten sam model co drawSample, bez reszty tabel).
 */
export function frameTrial(pop: Population, level: Level, p: number, rng: Rng): number {
  let sum = 0;
  let n = 0;
  if (level === 'zdarzenia') {
    // szum podzbioru: suma niezależnych normalnych = jedna normalna z sumą wariancji
    let v = 0;
    for (let s = 0; s < SESSIONS; s++) {
      const m = pop.regular[s];
      const k = sampleBinomial(rng, m, p);
      if (k === 0) continue;
      sum += k * pop.frame[s];
      v += k * (1 - k / m);
      n += k;
    }
    return ratio(sum + Math.sqrt(v) * EVENT_SD * rng.normal(), n);
  }
  const keepUser = level === 'uzytkownicy' ? Uint8Array.from({ length: USERS }, () => (rng.float() < p ? 1 : 0)) : null;
  for (let s = 0; s < SESSIONS; s++) {
    if (keepUser ? !keepUser[pop.user[s]] : !(rng.float() < p)) continue;
    sum += pop.regular[s] * pop.frame[s];
    n += pop.regular[s];
  }
  return ratio(sum, n);
}

/** Krok 7: po TRIALS prób średniego czasu klatki na każdym poziomie (osobne potomki jednego strumienia). */
export function frameTrials(pop: Population, rng: Rng): Record<Level, number[]> {
  const out = {} as Record<Level, number[]>;
  for (const lv of LEVELS) {
    const r = rng.fork();
    out[lv] = Array.from({ length: TRIALS }, () => frameTrial(pop, lv, P_MAIN, r));
  }
  return out;
}

/** Rozrzut wyników: odchylenie standardowe (mianownik n − 1). */
export const spread = (xs: readonly number[]): number => sd(xs.filter(Number.isFinite));
export const avgOf = (xs: readonly number[]): number => mean(xs.filter(Number.isFinite));

// ───────────────────────────── trajektorie (piaskownica, pułapka 2) ─────────────────────────────

/** Sesje z pełnym zapisem pozycji: tyle pierwszych sesji populacji ma ślad, długość śladu i odstęp zapisu. */
export const TRAJ = { sessions: 100, duration: 120, dt: 0.1, every: 1 } as const;
/** Pułapka 2: jedna dłuższa sesja. */
export const TRAP_TRAJ = { duration: 300, dt: 0.05, every: 1 } as const;

/** Ślad pozycji co TRAJ.every s dla pierwszych TRAJ.sessions sesji (x i z w metrach). */
export interface PosLogs {
  xs: Float64Array[];
  zs: Float64Array[];
}

const trajCache = new Map<number, PosLogs>();
export function positionLogs(env: Env): PosLogs {
  const hit = trajCache.get(env.seed);
  if (hit) return hit;
  const rng = env.rng(STREAM_TRAJ);
  const xs: Float64Array[] = [];
  const zs: Float64Array[] = [];
  for (let i = 0; i < TRAJ.sessions; i++) {
    const tr = sampleEveryInterval(generateTrajectory({ duration: TRAJ.duration, dt: TRAJ.dt }, rng.fork()), { interval: TRAJ.every });
    xs.push(Float64Array.from(tr.positions, (q) => q[0]));
    zs.push(Float64Array.from(tr.positions, (q) => q[2]));
  }
  const out = { xs, zs };
  if (trajCache.size >= 4) trajCache.delete(trajCache.keys().next().value as number);
  trajCache.set(env.seed, out);
  return out;
}

/** Długość drogi z zachowanych próbek (płasko, x–z). */
export function pathLength(xs: ArrayLike<number>, zs: ArrayLike<number>, keep?: ArrayLike<number>): number {
  let total = 0;
  let px = NaN;
  let pz = NaN;
  for (let i = 0; i < xs.length; i++) {
    if (keep && !keep[i]) continue;
    if (Number.isFinite(px)) total += Math.hypot(xs[i] - px, zs[i] - pz);
    px = xs[i];
    pz = zs[i];
  }
  return total;
}

/**
 * Średnia długość drogi w sesji z próby. Poziom zdarzeń: każda próbka pozycji osobno; sesje i użytkownicy: cały ślad
 * sesji albo nic (decyzja z próby `smp`, ta sama co dla reszty tabel). Sesje bez żadnej próbki pomijamy.
 */
export function trajectoryMean(logs: PosLogs, smp: Sample, rng: Rng): number {
  const lens: number[] = [];
  for (let i = 0; i < logs.xs.length; i++) {
    const xs = logs.xs[i];
    if (smp.level === 'zdarzenia') {
      const keep = Uint8Array.from(xs, () => (rng.float() < smp.p ? 1 : 0));
      if (keep.some((k) => k === 1)) lens.push(pathLength(xs, logs.zs[i], keep));
    } else if (smp.vis[i] & V) lens.push(pathLength(xs, logs.zs[i]));
  }
  return lens.length > 0 ? mean(lens) : NaN;
}

/** Pułapka 2: jedna sesja, zapis co TRAP_TRAJ.every s. */
export function trapTrack(env: Env): Track {
  return sampleEveryInterval(generateTrajectory({ duration: TRAP_TRAJ.duration, dt: TRAP_TRAJ.dt }, env.rng(STREAM_TRAP)), { interval: TRAP_TRAJ.every });
}
export { trackPathLength };
