/**
 * Lekcja 4.18 — stałe i czyste obliczenia: rozmieszczenia sond w hali (losowe, siatka, z drganiem, Halton, Sobol,
 * dysk Poissona), pokrycie (najmniejszy odstęp, największa dziura) i tempo zbiegania oszacowania części hali w kuli.
 * Punkty hali liczone są w metrach od rogu hali: x wzdłuż (szerokość), y w górę (wysokość), z w głąb.
 * Bez tekstów (teksty w scene.ts i lesson.ts).
 */
import { fmtCount } from '../../engine/format';
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { type Point, haltonSequence, jitteredGrid, radicalInverse, randomPoints, regularGrid, scalePoints, sobolSequence, starDiscrepancyGrid } from '../../stats/sequences';
import { type Vec3, type ZoneId, poissonDiskPointsInBox, zoneBox } from '../../world';

export const N_PROBES = 64;
/** „64 sondy” (biernik) i „64 sondy” (mianownik) — odmiana przy liczbie; kratki tak samo. */
export const probesAcc = (n: number): string => fmtCount(n, 'sondę', 'sondy', 'sond');
export const probesNom = (n: number): string => fmtCount(n, 'sonda', 'sondy', 'sond');
export const cellsNom = (n: number): string => fmtCount(n, 'kratka', 'kratki', 'kratek');
export const CELLS = 4;                       // kratek na oś w kroku „z drganiem”: 4 × 4 × 4 = 64
export const RADIUS = 1.9;                    // m, promień dysku Poissona w krokach
export const RADIUS_MIN = 1.0, RADIUS_MAX = 2.2;
export const HALTON_BASES = [2, 3, 5] as const;
export const HOLE_STEPS = 40;                 // siatka próbna hali (z punktami na ścianach) do liczenia największej dziury: 40 × 40 × 40
export const MAX_FAILURES = 4000;             // dysk Poissona: tyle nieudanych rzutów z rzędu kończy rzucanie
export const STREAM = 18;                     // strumień lekcji; potomkami rozdzielamy „światy”
export const FORK = { losowe: 0, drganie: 1, poisson: 2, zbieganie: 3, zadanie: 4, pulapka: 5, powtorki: 6 } as const;

export const STEP_ORDER = ['losowo', 'drganie', 'halton', 'poisson', 'zbieganie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type Method = 'losowe' | 'siatka' | 'drganie' | 'halton' | 'sobol' | 'poisson';
export const METHODS: readonly Method[] = ['losowe', 'siatka', 'drganie', 'halton', 'sobol', 'poisson'];
export const METHOD_NAME: Record<Method, string> = {
  losowe: 'losowe', siatka: 'siatka regularna', drganie: 'z drganiem', halton: 'Halton', sobol: 'Sobol', poisson: 'dysk Poissona',
};
export const ZONE_CHOICES = ['arena', 'warsztat', 'tunel'] as const;
export type HallId = (typeof ZONE_CHOICES)[number];
export const HALL_NAME: Record<HallId, string> = { arena: 'Arena', warsztat: 'Warsztat', tunel: 'Tunel' };

/** Wymiary hali [wzdłuż, wysokość, w głąb] w metrach, ze świata. */
export function hallSize(id: ZoneId = 'arena'): Vec3 {
  const b = zoneBox(id);
  return [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
}
export const ARENA = hallSize('arena');
/** Rytm opraw w pułapce 1 (scenariusz lekcji, nie świata): dokładnie szerokość kratki siatki 4 × 4 × 4, czyli 3,5 m. */
export const LAMP_GAP = ARENA[0] / CELLS;
export const volumeOf = (size: readonly number[]): number => size[0] * size[1] * size[2];
/** Objętość przypadająca na jedną sondę i bok sześcianu o tej objętości. */
export const volumePerProbe = (size: readonly number[], n: number): number => volumeOf(size) / n;

// ───────────────────────────── kula do oszacowania ─────────────────────────────

/** Promień kuli wokół środka hali: połowa najmniejszego wymiaru (kula mieści się w hali; w Arenie 3 m). */
export const ballRadius = (size: readonly number[]): number => Math.min(...size) / 2;
/** Prawdziwa część hali w kuli = objętość kuli / objętość hali. */
export const ballTruth = (size: readonly number[]): number => ((4 / 3) * Math.PI * ballRadius(size) ** 3) / volumeOf(size);
/** Błąd losowego oszacowania odsetka p z n punktów: pierwiastek z (p × (1 − p) / n). */
export const randomError = (p: number, n: number): number => Math.sqrt((p * (1 - p)) / n);

/** Czy punkt z kostki [0, 1)³ po przeskalowaniu do hali leży w kuli wokół jej środka. */
function inBallUnit(size: readonly number[]): (u0: number, u1: number, u2: number) => boolean {
  const r2 = ballRadius(size) ** 2;
  return (u0, u1, u2) => ((u0 - 0.5) * size[0]) ** 2 + ((u1 - 0.5) * size[1]) ** 2 + ((u2 - 0.5) * size[2]) ** 2 <= r2;
}
/** Odsetek punktów hali (w metrach) leżących w kuli. */
export function ballEstimate(pts: readonly Vec3[], size: readonly number[]): number {
  const inside = inBallUnit(size);
  let c = 0;
  for (const p of pts) if (inside(p[0] / size[0], p[1] / size[1], p[2] / size[2])) c++;
  return pts.length > 0 ? c / pts.length : 0;
}

// ───────────────────────────── rozmieszczenia ─────────────────────────────

/** Niezależny „świat”: k-ty potomek strumienia lekcji (kolejność potomków stała). */
export function world(env: Env, k: number, stream: number = STREAM): Rng {
  const base = env.rng(stream);
  let f = base.fork();
  for (let i = 0; i < k; i++) f = base.fork();
  return f;
}

const unitCache = new Map<string, Point[]>();
/** Punkty ciągów deterministycznych w kostce [0, 1)³ — liczone raz, nie zmieniać. */
function unitSequence(kind: 'halton' | 'sobol', n: number, fromOne: boolean): Point[] {
  const key = `${kind}/${n}/${fromOne}`;
  let hit = unitCache.get(key);
  if (!hit) {
    hit = kind === 'halton' ? haltonSequence(n, HALTON_BASES, fromOne ? 1 : 0) : sobolSequence(n, 3);
    unitCache.set(key, hit);
  }
  return hit;
}

export interface LayoutOptions {
  n: number;
  size: Vec3;
  radius: number;
  haltonFromOne: boolean;
  scramble: boolean;
}
export const DEFAULT_OPTIONS: LayoutOptions = { n: N_PROBES, size: ARENA, radius: RADIUS, haltonFromOne: true, scramble: false };

/** Bok sześciennej siatki dla n punktów: najbliższy sześcian liczby (n = 64 → 4). */
export const cubeSide = (n: number): number => Math.max(1, Math.round(Math.cbrt(n)));

/** Czy metoda przy tych ustawieniach daje inny układ po każdym losowaniu (a nie ten sam za każdym razem). */
export const isRandomized = (m: Method, o: Pick<LayoutOptions, 'scramble'>): boolean =>
  m === 'losowe' || m === 'drganie' || m === 'poisson' || ((m === 'halton' || m === 'sobol') && o.scramble);

/**
 * Punkty hali (w metrach) dla metody. `rng` potrzebny tylko metodom losowym i przemieszaniu.
 * Przemieszanie = losowe przesunięcie z zawinięciem (Cranley–Patterson): do każdej współrzędnej dodajemy jedną losową
 * liczbę z [0, 1) i bierzemy resztę z dzielenia przez 1.
 */
export function layout(method: Method, rng: Rng, o: LayoutOptions): Vec3[] {
  const { n, size } = o;
  const k = cubeSide(n);
  let unit: Point[];
  switch (method) {
    case 'losowe': unit = randomPoints(n, 3, rng); break;
    case 'siatka': unit = regularGrid([k, k, k]); break;
    case 'drganie': unit = jitteredGrid([k, k, k], rng); break;
    case 'poisson':
      return poissonDiskPointsInBox({ min: [0, 0, 0], max: [size[0], size[1], size[2]] }, o.radius, rng, { maxPoints: n, maxFailures: MAX_FAILURES });
    default: {
      const base = unitSequence(method, n, o.haltonFromOne);
      if (o.scramble) {
        const s = [rng.float(), rng.float(), rng.float()];
        unit = base.map((p) => p.map((v, d) => (v + s[d]) % 1));
      } else unit = base;
    }
  }
  return scalePoints(unit, [0, 0, 0], size) as Vec3[];
}

// ───────────────────────────── pokrycie ─────────────────────────────

export interface Coverage {
  /** Najmniejszy odstęp dwóch sond (m); null, gdy sonda jest jedna. */
  minGap: number | null;
  /** Numery sond najbliższej pary. */
  pair: [number, number] | null;
  /** Największa dziura: odległość (m) najgorzej obsłużonego punktu siatki próbnej od najbliższej sondy. */
  hole: number;
  /** Gdzie ta dziura leży (hala, m). */
  holeAt: Vec3;
  /** Z jakiej siatki próbnej (kroków na oś). */
  steps: number;
}

/** Siatka próbna dziur: gęsta dla kilkudziesięciu punktów, rzadsza dla tysięcy (koszt = punkty siatki × sondy). */
export const holeSteps = (n: number): number => (n <= 256 ? HOLE_STEPS : n <= 1024 ? 20 : 12);

export function coverage(pts: readonly Vec3[], size: readonly number[], steps: number = holeSteps(pts.length)): Coverage {
  const n = pts.length;
  // najbliższa para: punkty posortowane po x, porównujemy tylko te, które leżą bliżej niż dotychczasowy rekord
  let best = Infinity, bi = 0, bj = 1;
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => pts[i][0] - pts[j][0]);
  for (let a = 0; a < n; a++) {
    const i = order[a], p = pts[i];
    for (let b = a + 1; b < n; b++) {
      const j = order[b], q = pts[j];
      const dx = q[0] - p[0];
      if (dx * dx >= best) break;
      const d2 = dx * dx + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
      if (d2 < best) { best = d2; bi = Math.min(i, j); bj = Math.max(i, j); }
    }
  }
  let worst = -1;
  let at: Vec3 = [size[0] / 2, size[1] / 2, size[2] / 2];
  for (let iz = 0; iz < steps; iz++) {
    const z = (iz / (steps - 1)) * size[2];
    for (let iy = 0; iy < steps; iy++) {
      const y = (iy / (steps - 1)) * size[1];
      for (let ix = 0; ix < steps; ix++) {
        const x = (ix / (steps - 1)) * size[0];
        let m = Infinity;
        for (let k = 0; k < n; k++) {
          const p = pts[k];
          const d2 = (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2;
          if (d2 < m) { m = d2; if (m <= worst) break; }
        }
        if (m > worst) { worst = m; at = [x, y, z]; }
      }
    }
  }
  return { minGap: n >= 2 ? Math.sqrt(best) : null, pair: n >= 2 ? [bi, bj] : null, hole: Math.sqrt(Math.max(0, worst)), holeAt: at, steps };
}

/** Rozbieżność gwiazdkowa rzutu na podłogę (x, z) w kostce jednostkowej — przybliżenie z siatki 32 × 32. */
export function floorDiscrepancy(pts: readonly Vec3[], size: readonly number[]): number {
  return starDiscrepancyGrid(pts.map((p) => [p[0] / size[0], p[2] / size[2]]), 32).value;
}

/** Układ + jego miary — to trzymamy w stanie. */
export interface LayoutData {
  pts: Vec3[];
  cov: Coverage;
}
export function layoutData(pts: Vec3[], size: readonly number[]): LayoutData {
  return { pts, cov: coverage(pts, size) };
}

// ───────────────────────────── tempo zbiegania ─────────────────────────────

export const CONV_N = [64, 256, 1024, 4096] as const;
/** Bok kratek „z drganiem” dla kolejnych liczebności: 4³ = 64, 6³ = 216, 10³ = 1 000, 16³ = 4 096. */
export const CONV_SIDE = [4, 6, 10, 16] as const;
export const CONV_REPS = 100;

export interface ConvRow {
  /** Liczba punktów (losowe, Halton, Sobol). */
  n: number;
  /** Liczba punktów „z drganiem” (kratki są sześcianami: 64, 216, 1 000, 4 096). */
  nJitter: number;
  /** Typowy błąd oszacowania (pierwiastek ze średniego kwadratu błędu po CONV_REPS powtórzeniach). */
  losowe: number;
  drganie: number;
  halton: number;
  sobol: number;
}
export interface Conv {
  truth: number;
  reps: number;
  rows: ConvRow[];
}

const flat = (pts: readonly Point[]): Float64Array => Float64Array.from(pts.flat());
let flatHalton: Float64Array | null = null;
let flatSobol: Float64Array | null = null;
const convCache = new Map<number, Conv>();

/**
 * Typowy błąd oszacowania części hali w kuli dla czterech metod i czterech liczebności (100 powtórzeń każda).
 * Halton i Sobol w wersji przemieszanej (jedno losowe przesunięcie z zawinięciem na powtórzenie).
 * Zależy tylko od ziarna i hali; wynik pamiętany, bo liczenie trwa kilkadziesiąt milisekund.
 */
export function convergence(env: Env, size: readonly number[] = ARENA): Conv {
  const cached = convCache.get(env.seed);
  if (cached && size === ARENA) return cached;
  const truth = ballTruth(size);
  const inside = inBallUnit(size);
  const rng = world(env, FORK.zbieganie);
  const top = CONV_N[CONV_N.length - 1];
  flatHalton ??= flat(unitSequence('halton', top, true));
  flatSobol ??= flat(unitSequence('sobol', top, false));
  const sq = { losowe: [0, 0, 0, 0], drganie: [0, 0, 0, 0], halton: [0, 0, 0, 0], sobol: [0, 0, 0, 0] };
  const hit = (acc: number[], j: number, count: number, n: number): void => { acc[j] += (count / n - truth) ** 2; };
  for (let rep = 0; rep < CONV_REPS; rep++) {
    // losowe: jedno przejście, odczyt po 64, 256, 1 024, 4 096 punktach
    let c = 0, j = 0;
    for (let i = 1; i <= top; i++) {
      if (inside(rng.float(), rng.float(), rng.float())) c++;
      if (i === CONV_N[j]) hit(sq.losowe, j++, c, i);
    }
    // z drganiem: kratki k × k × k, w każdej jeden punkt
    CONV_SIDE.forEach((k, jj) => {
      let cc = 0;
      for (let iz = 0; iz < k; iz++) for (let iy = 0; iy < k; iy++) for (let ix = 0; ix < k; ix++) {
        if (inside((ix + rng.float()) / k, (iy + rng.float()) / k, (iz + rng.float()) / k)) cc++;
      }
      hit(sq.drganie, jj, cc, k ** 3);
    });
    // Halton i Sobol z przemieszaniem
    for (const [name, table] of [['halton', flatHalton], ['sobol', flatSobol]] as const) {
      const s0 = rng.float(), s1 = rng.float(), s2 = rng.float();
      let cs = 0, js = 0;
      for (let i = 0; i < top; i++) {
        if (inside((table[3 * i] + s0) % 1, (table[3 * i + 1] + s1) % 1, (table[3 * i + 2] + s2) % 1)) cs++;
        if (i + 1 === CONV_N[js]) hit(sq[name], js++, cs, i + 1);
      }
    }
  }
  const rms = (acc: number[], j: number): number => Math.sqrt(acc[j] / CONV_REPS);
  const out: Conv = {
    truth, reps: CONV_REPS,
    rows: CONV_N.map((n, j) => ({ n, nJitter: CONV_SIDE[j] ** 3, losowe: rms(sq.losowe, j), drganie: rms(sq.drganie, j), halton: rms(sq.halton, j), sobol: rms(sq.sobol, j) })),
  };
  if (size === ARENA) convCache.set(env.seed, out);
  return out;
}

/** Ile losowych punktów daje błąd równy `err`: n = p × (1 − p) / błąd². */
export const randomPointsFor = (p: number, err: number): number => (p * (1 - p)) / (err * err);

// ───────────────────────────── powtórzenia (rozrzut oszacowania) ─────────────────────────────

/** Oszacowania części hali w kuli z `reps` powtórzeń; metody bez losowości dają za każdym razem to samo. */
export function repeatEstimates(method: Method, base: Rng, o: LayoutOptions, reps: number): number[] {
  const out: number[] = [];
  const fixed = !isRandomized(method, o);
  const once = fixed ? ballEstimate(layout(method, base, o), o.size) : 0;
  for (let r = 0; r < reps; r++) out.push(fixed ? once : ballEstimate(layout(method, base.fork(), o), o.size));
  return out;
}

// ───────────────────────────── odwrotność rodnikowa i rozmieszczenie na odcinku ─────────────────────────────

/** Pierwsze punkty ciągu van der Corputa (baza 2, od numeru 1) do animacji na odcinku: 0,5; 0,25; 0,75; 0,125; … */
export const SEGMENT_POINTS: number[] = Array.from({ length: 8 }, (_, i) => radicalInverse(i + 1, 2));

// ───────────────────────────── drobne stałe i oceny ─────────────────────────────

export const DEFAULT_SEED_X = 1;
/** Typowe pokrycie losowych 64 sond w Arenie (średnia z 20 ziaren, obliczenia kontrolne: Python i TypeScript). */
export const TYPICAL = { losoweHole: 3.5, losoweGap: 0.35, poissonHole: 2.3 };
/** Przykładowe numery do ręcznej odwrotności rodnikowej w krokach: numer 6 w bazie 2, numer 5 w bazie 3. */
export const EXAMPLES = [{ index: 6, base: 2 }, { index: 5, base: 3 }] as const;

/** Ocena odgadnięcia liczby: trafione do `tight`, blisko do `loose`, dalej — daleko. */
export function verdictNear(guess: number, truth: number, tight: number, loose: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - truth);
  return d <= tight + 1e-9 ? 'trafione' : d <= loose + 1e-9 ? 'blisko' : 'daleko';
}
/**
 * Typowe przedziały (środkowe 80% wyników) dla 64 losowych sond w Arenie: największa dziura i najbliższa para.
 * Symulacja 400 losowań (siatka 40 × 40 × 40 do szukania dziury): dziura 3,05–3,98 m, para 0,18–0,54 m; zaokrąglone.
 */
export const TYPICAL_RANGE = { hole: [3.1, 4.0], gap: [0.2, 0.55] } as const;
/** Ocena typu wobec wyniku losowania; typ w typowym przedziale jest trafiony, nawet gdy los wypadł inaczej. */
export function verdictTypical(guess: number, truth: number, tight: number, loose: number, range: readonly [number, number]): { verdict: 'trafione' | 'blisko' | 'daleko'; typicalOnly: boolean } {
  const v = verdictNear(guess, truth, tight, loose);
  if (v === 'trafione') return { verdict: v, typicalOnly: false };
  const typical = guess >= range[0] - 1e-9 && guess <= range[1] + 1e-9;
  return typical ? { verdict: 'trafione', typicalOnly: true } : { verdict: v, typicalOnly: false };
}
