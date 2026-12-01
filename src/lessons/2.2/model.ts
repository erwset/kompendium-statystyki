/**
 * Lekcja 2.2 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Punkty startowe pochodzą ze świata Stacji (SPAWN_POINTS: sześć punktów, dwa w Holu). Rachunek „pasujące /
 * wszystkie” jest dokładny i nie zależy od ziarna: przestrzeń wyników to wszystkie pary (punkt A, punkt B).
 * Od ziarna zależy tylko losowanie sprawdzające z kroku 7 (pary z randomSpawnPoint) oraz losowania pokazów.
 * Wariant „n punktów w Holu” to stała lekcji: punkty Holu dopisane do SPAWN_POINTS, świat się nie zmienia.
 */
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { SPAWN_POINTS, ZONES, randomSpawnPoint, spawnPointsIn, type ZoneId } from '../../world';

// ───────────────────────────── punkty startowe ─────────────────────────────

export interface Point {
  zone: ZoneId;
  /** Podpis punktu: nazwa strefy, a gdy strefa ma kilka punktów — z numerem („Hol-1”). */
  label: string;
}

export const HOL: ZoneId = 'hol';
export const ARENA: ZoneId = 'arena';
/** Strefa bez punktu startowego (zdarzenie niemożliwe). */
export const TUNEL: ZoneId = 'tunel';

/** Nazwa strefy ze świata Stacji („Hol”, „Arena”). */
export const zoneName = (id: ZoneId): string => ZONES.find((z) => z.id === id)?.name ?? id;

/** Podpisy punktów: nazwa strefy, z numerem tylko w strefie z kilkoma punktami. */
export function labelPoints(zones: readonly ZoneId[]): Point[] {
  const total = new Map<ZoneId, number>();
  for (const z of zones) total.set(z, (total.get(z) ?? 0) + 1);
  const seen = new Map<ZoneId, number>();
  return zones.map((zone) => {
    const k = (seen.get(zone) ?? 0) + 1;
    seen.set(zone, k);
    return { zone, label: total.get(zone)! > 1 ? `${zoneName(zone)}-${k}` : zoneName(zone) };
  });
}

/** Sześć punktów z lekcji, w kolejności siatki (Hol-1 i Hol-2 obok siebie). */
export const POINTS: Point[] = labelPoints(SPAWN_POINTS.map((p) => p.zone));
/** Liczba punktów startowych. */
export const N = POINTS.length;
/** Liczba punktów w Holu. */
export const HOL_N = spawnPointsIn(HOL).length;
/** Strefy z punktami startowymi, w kolejności pierwszego punktu. */
export const START_ZONES: ZoneId[] = [...new Set(POINTS.map((p) => p.zone))];
/** Strefy z jednym punktem (poza Holem). */
export const OTHER_ZONES: ZoneId[] = START_ZONES.filter((z) => z !== HOL);

/** Wariant „n punktów w Holu”: Hol-1…Hol-n, potem pozostałe strefy po jednym punkcie. */
export function pointsWithHol(n: number): Point[] {
  return labelPoints([...Array.from({ length: n }, () => HOL), ...SPAWN_POINTS.filter((p) => p.zone !== HOL).map((p) => p.zone)]);
}

/** Suwak „punkty startowe w Holu”. */
export const HOL_SLIDER = { min: 1, max: 8, step: 1 };

// ───────────────────────────── zdarzenia ─────────────────────────────

export type EventId = 'ta-sama' | 'hol-jeden' | 'hol-arena' | 'rozne' | 'tunel' | 'a-hol' | 'pewne';

/** Czy wynik (punkt A = a, punkt B = b) należy do zdarzenia. */
export function inEvent(ev: EventId, pts: readonly Point[], a: number, b: number): boolean {
  const za = pts[a].zone;
  const zb = pts[b].zone;
  switch (ev) {
    case 'ta-sama':
      return za === zb;
    case 'hol-jeden':
      return za === HOL || zb === HOL;
    case 'hol-arena':
      return za === HOL && zb === ARENA;
    case 'rozne':
      return a !== b;
    case 'tunel':
      return za === TUNEL;
    case 'a-hol':
      return za === HOL;
    case 'pewne':
      return true;
  }
}

/** Wszystkie wyniki: pary (a, b); przy „punkcie zajętym” bez par z tym samym punktem. Kolejność: wiersz po wierszu. */
export function outcomes(n: number, occupied = false): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (!occupied || a !== b) out.push([a, b]);
  return out;
}

export interface EventCount {
  /** Liczba wszystkich wyników. */
  all: number;
  /** Liczba wyników w zdarzeniu. */
  match: number;
}

/** Liczenie przez wypisanie: ile wyników jest w ogóle, a ile pasuje. */
export function countEvent(pts: readonly Point[], ev: EventId, occupied = false): EventCount {
  const space = outcomes(pts.length, occupied);
  return { all: space.length, match: space.filter(([a, b]) => inEvent(ev, pts, a, b)).length };
}

/** Trzy awatary (zadanie 2): trójki punktów i trójki w tej samej strefie. */
export function countTriples(pts: readonly Point[]): EventCount {
  const n = pts.length;
  let match = 0;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) for (let c = 0; c < n; c++) if (pts[a].zone === pts[b].zone && pts[b].zone === pts[c].zone) match++;
  return { all: n * n * n, match };
}

/** Pary stref (widok „po strefach”): ile klocków ma prostokąt strefa A × strefa B. */
export function zonePairBlocks(pts: readonly Point[], za: ZoneId, zb: ZoneId): number {
  return pts.filter((p) => p.zone === za).length * pts.filter((p) => p.zone === zb).length;
}

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Wyniki przy ustawieniach z lekcji (stałe, bez losowania). */
export const SPACE = countEvent(POINTS, 'pewne');
export const SAME = countEvent(POINTS, 'ta-sama');
export const A_HOL = countEvent(POINTS, 'a-hol');
export const A_TUNEL = countEvent(POINTS, 'tunel');
export const OCC_SAME = countEvent(POINTS, 'ta-sama', true);
/** Szansa tej samej strefy (rachunek). */
export const P_SAME = SAME.match / SAME.all;
/** Pary na przekątnej (ten sam punkt) i pary dwóch różnych punktów Holu. */
export const DIAG = N;
export const HOL_PAIRS = SAME.match - DIAG;

/** Krok 7: liczba wylosowanych par i typowy rozrzut liczby par w tej samej strefie. */
export const SIM_PAIRS = 3600;
export const SIM_EXPECTED = SIM_PAIRS * P_SAME;
export const SIM_SD = Math.sqrt(SIM_PAIRS * P_SAME * (1 - P_SAME));

/** Strumienie generatora. */
export const STREAM_SIM = 1;
export const STREAM_TRAP = 10;
export const STREAM_SANDBOX = 3;

/** Predykcje: typ trafiony, gdy leży najwyżej tyle punktów procentowych od wyniku, bliski — gdy najwyżej tyle. */
export const GUESS_HIT = 1.5;
export const GUESS_NEAR = 6;

/** Zadanie 1: Hol z trzema punktami. Zadanie 2: trzy awatary. Zadanie 3: próg 1/3. */
export const Z1_HOL = 3;
export const Z2_AVATARS = 3;
export const Z3_LIMIT = { num: 1, den: 3 };

/** Kolejność kroków (id). Teksty liczą numery kroków przez `stepNo`. */
export const STEP_ORDER = ['jeden', 'siatka', 'rowne', 'zdarzenie', 'ta-sama', 'strefy', 'losowanie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie ─────────────────────────────

/** Krok 7: k par startów z generatora Stacji (dwa wywołania randomSpawnPoint na parę). Wynik: [a0, b0, a1, b1, …]. */
export function drawSpawnPairs(env: Env, stream: number, k: number): Uint8Array {
  const rng = env.rng(stream);
  const out = new Uint8Array(2 * k);
  for (let i = 0; i < 2 * k; i++) out[i] = SPAWN_POINTS.indexOf(randomSpawnPoint(rng));
  return out;
}

/** Pary w wariancie z n punktami: A równo z wszystkich, B — z wszystkich albo (punkt zajęty) z pozostałych. */
export function drawPairs(rng: Rng, n: number, occupied: boolean, k: number): Uint8Array {
  const out = new Uint8Array(2 * k);
  for (let i = 0; i < k; i++) {
    const a = rng.int(0, n - 1);
    let b = rng.int(0, occupied ? n - 2 : n - 1);
    if (occupied && b >= a) b += 1;
    out[2 * i] = a;
    out[2 * i + 1] = b;
  }
  return out;
}

export interface PairTally {
  /** Ile par wzięto pod uwagę. */
  all: number;
  /** Ile z nich należy do zdarzenia. */
  match: number;
  /** cells[a × n + b] — ile par wpadło do komórki (a, b). */
  cells: number[];
}

/** Zliczenie pierwszych `upto` par z tablicy [a0, b0, a1, b1, …]. */
export function tallyPairs(pairs: ArrayLike<number>, pts: readonly Point[], ev: EventId, upto = pairs.length / 2): PairTally {
  const n = pts.length;
  const cells = new Array<number>(n * n).fill(0);
  let match = 0;
  for (let i = 0; i < upto; i++) {
    const a = pairs[2 * i];
    const b = pairs[2 * i + 1];
    cells[a * n + b] += 1;
    if (inEvent(ev, pts, a, b)) match += 1;
  }
  return { all: upto, match, cells };
}

/** Ocena typu w punktach procentowych względem prawdy (ułamek 0…1). */
export function guessVerdict(guessPct: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(guessPct - truth * 100);
  return miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
}
