/**
 * Lekcja 2.16 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Prawda o ruchu po Stacji pochodzi ze src/world (DEFAULT_ZONE_CHAIN, chainTruth, withTransition…).
 * Wszystkie liczby kroków 2–7 i zadań nie zależą od ziarna: rozkłady po k krokach, rozkład stacjonarny
 * i udział czasu są liczone dokładnie. Od ziarna zależą tylko ślad jednego awatara (krok 1) i symulacja
 * w piaskownicy.
 */
import type { Env } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import {
  DEFAULT_ZONE_CHAIN,
  ZONES,
  ZONE_IDS,
  ZONE_NEIGHBORS,
  chainMatrix,
  chainTruth,
  largestRemainder,
  simulateZoneWalk,
  stationaryDistribution,
  stepDistributions,
  withTransition,
  zoneIndexOf,
  type ZoneChain,
  type ZoneId,
} from '../../world';

// ───────────────────────────── strefy i łańcuch ─────────────────────────────

export const N_ZONES = ZONE_IDS.length;
/** Nazwy stref w kolejności ZONE_IDS (Hol, Galeria, Warsztat, Taras, Tunel, Arena). */
export const NAMES: readonly string[] = ZONES.map((z) => z.name);
export const HOL = zoneIndexOf('hol');
export const TARAS = zoneIndexOf('taras');
export const TUNEL = zoneIndexOf('tunel');
export const ARENA = zoneIndexOf('arena');
export const WARSZTAT = zoneIndexOf('warsztat');
export const GALERIA = zoneIndexOf('galeria');

/** Łańcuch domyślny i jego tabela przejść (wiersz = skąd, kolumna = dokąd). */
export const BASE: ZoneChain = DEFAULT_ZONE_CHAIN;
export const P0: number[][] = chainMatrix(BASE);
/** Średni czas wizyty [s] w kolejności ZONE_IDS. */
export const DWELL0: number[] = ZONE_IDS.map((id) => BASE.dwell[id].mean);

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Krok 1: liczba przejść jednego awatara. */
export const WALK_STEPS = 10;
/** Kroki 2–5: liczba awatarów startujących w Holu (jeden klocek = BIG / BLOCKS awatarów). */
export const BIG = 1000;
/** Kroki 6–7 i pytanie: tylu awatarów jest naraz w Stacji. */
export const AVATARS = 200;
/** Liczba klocków na scenie (zawsze tyle samo: przy 200 awatarach 1 klocek = 1 awatar, przy 1 000 — 5). */
export const BLOCKS = 200;
/** Krok 4: animacja od kroku FROM_K + 1 do MANY_STEPS. */
export const FROM_K = 2;
export const MANY_STEPS = 30;
/** Krok 4: kroki pokazane w tabeli udziału Holu. */
export const TABLE_KS: readonly number[] = [2, 3, 4, 5, 6, 10, 20, 30];
/** „Stoją": wszystkie udziały najwyżej tyle od rozkładu stacjonarnego. */
export const TOL = 0.01;
/** Do ilu kroków sprawdzamy, że udziały już nie wychodzą poza TOL. */
const HORIZON = 400;
/** Zmiana z pytania lekcji: z Holu na Taras pójdzie 5% zamiast 25%. */
export const CHANGE_Q = { from: 'hol' as ZoneId, to: 'taras' as ZoneId, p: 0.05 };
/** Zadanie 1: Arena → Tunel z 0,65 na 0,35. */
export const CHANGE_T1 = { from: 'arena' as ZoneId, to: 'tunel' as ZoneId, p: 0.35 };
/** Zadanie 3: dłuższa wizyta w Tunelu. */
export const T3_DWELL = { zone: TUNEL, mean: 30 };
/** Piaskownica: symulacja tylu awatarów przez tyle kroków. */
export const SIM = { avatars: 1000, steps: 50, chunk: 100 };
/** Predykcja kroku 3: trafione ±HIT, blisko ±NEAR. */
export const GUESS = { hit: 0.03, near: 0.1 };

/** Strumienie losowości. */
export const STREAM_WALK = 1;
export const STREAM_SIM = 2;

/** Kolejność kroków (teksty liczą numery kroków z tej listy). */
export const STEP_ORDER = ['jeden', 'tysiac', 'drugi', 'wiele', 'rownowaga', 'czas', 'zmiana'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── rozkłady ─────────────────────────────

/** Rozkład stacjonarny łańcucha domyślnego (udział wizyt). */
export const STATIONARY: number[] = stationaryDistribution(P0);
/** Rozkłady po 0…MANY_STEPS krokach przy starcie z Holu i z Areny (nie zależą od ziarna). */
export const DISTS_HOL: number[][] = stepDistributions(P0, HOL, Math.max(MANY_STEPS, 60));
export const DISTS_ARENA: number[][] = stepDistributions(P0, ARENA, Math.max(MANY_STEPS, 60));
export const distsFrom = (start: number): number[][] => (start === ARENA ? DISTS_ARENA : DISTS_HOL);

/**
 * Od którego kroku wszystkie udziały są najwyżej `tol` od rozkładu stacjonarnego i już tam zostają
 * (sprawdzane do HORIZON kroków). `start` — numer strefy albo rozkład.
 */
export function settleStep(P: number[][], start: number | number[], tol = TOL): number {
  const pi = stationaryDistribution(P);
  const d = stepDistributions(P, start, HORIZON);
  let k = HORIZON;
  while (k > 0 && d[k - 1].every((x, j) => Math.abs(x - pi[j]) <= tol)) k--;
  return k;
}

/** Tłok: udział wizyt, iloczyny „udział × czas", ich suma, udział czasu i awatary w strefach. */
export interface Crowd {
  visits: number[];
  dwell: number[];
  prods: number[];
  sum: number;
  time: number[];
  avatars: number[];
}

/** Tłok dla łańcucha (dokładnie, bez symulacji) przy `avatars` awatarach naraz. */
export function crowdOf(chain: ZoneChain, avatars = AVATARS): Crowd {
  const t = chainTruth(chain);
  const visits = ZONE_IDS.map((id) => t.visitShares[id]);
  return crowdFromVisits(visits, ZONE_IDS.map((id) => t.meanDwell[id]), avatars);
}

/** To samo z dowolnego rozkładu wizyt (np. po k krokach) i czasów wizyt. */
export function crowdFromVisits(visits: number[], dwell: number[], avatars = AVATARS): Crowd {
  const prods = visits.map((v, k) => v * dwell[k]);
  const sum = prods.reduce((a, b) => a + b, 0);
  const time = prods.map((x) => x / sum);
  return { visits, dwell, prods, sum, time, avatars: time.map((x) => x * avatars) };
}

export const CROWD0 = crowdOf(BASE);
export const CHAIN_Q = withTransition(BASE, CHANGE_Q.from, CHANGE_Q.to, CHANGE_Q.p);
export const CROWD_Q = crowdOf(CHAIN_Q);
export const P_Q = chainMatrix(CHAIN_Q);
export const CHAIN_T1 = withTransition(BASE, CHANGE_T1.from, CHANGE_T1.to, CHANGE_T1.p);
export const CROWD_T1 = crowdOf(CHAIN_T1);
export const SETTLE_HOL = settleStep(P0, HOL);
export const SETTLE_ARENA = settleStep(P0, ARENA);

/** Łańcuch z innym średnim czasem wizyty jednej strefy. */
export function withDwell(chain: ZoneChain, zone: number, mean: number): ZoneChain {
  const id = ZONE_IDS[zone];
  const old = chain.dwell[id];
  return { next: chain.next, dwell: { ...chain.dwell, [id]: { min: Math.min(old.min, mean), mean } } };
}

export const CROWD_T3 = crowdOf(withDwell(BASE, T3_DWELL.zone, T3_DWELL.mean));

// ───────────────────────────── losowanie ─────────────────────────────

/** Krok 1: numery stref po 0…WALK_STEPS przejściach jednego awatara, start w Holu. */
export function drawWalk(env: Env): number[] {
  return Array.from(simulateZoneWalk(P0, HOL, WALK_STEPS, env.rng(STREAM_WALK)));
}

/** Start awatara numer i: Hol, Arena albo po równo (kolejno po strefach). */
export type StartKind = 'hol' | 'arena' | 'rowno';
export const startZoneOf = (start: StartKind, i: number): number => (start === 'hol' ? HOL : start === 'arena' ? ARENA : i % N_ZONES);
/** Rozkład startowy jako udziały. */
export function startDist(start: StartKind): number[] {
  if (start === 'rowno') return new Array<number>(N_ZONES).fill(1 / N_ZONES);
  const d = new Array<number>(N_ZONES).fill(0);
  d[start === 'hol' ? HOL : ARENA] = 1;
  return d;
}

/** Symulacja awatarów od `from` do `to` (bez `to`): dopisuje strefy końcowe do `counts` (nowa tablica). */
export function simulateChunk(P: number[][], start: StartKind, from: number, to: number, steps: number, rng: Rng, counts: number[]): number[] {
  const out = [...counts];
  for (let i = from; i < to; i++) {
    const w = simulateZoneWalk(P, startZoneOf(start, i), steps, rng);
    out[w[steps]] += 1;
  }
  return out;
}

// ───────────────────────────── klocki i liczby na ekranie ─────────────────────────────

/** Liczba klocków w strefach (razem zawsze BLOCKS) dla udziałów sumujących się do 1. */
export const blocksOf = (shares: readonly number[]): number[] => largestRemainder(BLOCKS, shares);

const round = (x: number, d: number): number => Math.round(x * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;
export const roundTo = round;

/** Różnica dwóch liczb pokazanych z `d` miejscami — liczona z POKAZANYCH liczb. */
export const shownDiff = (after: number, before: number, d = 1): number => round(round(after, d) - round(before, d), d);

/** Wszystkie indeksy z największą wartością (remisy w granicy 1e-9). */
export function argmaxAll(values: readonly number[]): number[] {
  const m = Math.max(...values);
  return values.flatMap((v, i) => (Math.abs(v - m) < 1e-9 ? [i] : []));
}

/** Najmniejsza liczba miejsc z przedziału lo…hi, dla której zachodzi warunek (inaczej hi). */
export function digitsFor(ok: (d: number) => boolean, lo = 2, hi = 6): number {
  for (let d = lo; d <= hi; d++) if (ok(d)) return d;
  return hi;
}

/**
 * Wzór „a₁ × b₁ + a₂ × b₂ + … = wynik": liczba miejsc `d` dla a-ków (b pokazywane bez zaokrągleń), przy której
 * suma iloczynów z POKAZANYCH liczb, zaokrąglona do `rd` miejsc, daje pokazany wynik.
 */
export function sumProductDigits(a: readonly number[], b: readonly number[], result: number, rd: number, lo = 3): number {
  return digitsFor((d) => round(a.reduce((s, x, k) => s + round(x, d) * b[k], 0), rd) === round(result, rd), lo, 8);
}

/** Wzór „a × b / c = wynik" przy c pokazanym z `dc` miejscami: miejsca dla a (b — liczba całkowita). */
export function ratioDigits(a: number, b: number, c: number, dc: number, result: number, rd: number): number {
  return digitsFor((da) => round((round(a, da) * b) / round(c, dc), rd) === round(result, rd), 3, 8);
}

/** Wzór „a₁ + a₂ + … = wynik": miejsca, przy których suma pokazanych liczb daje pokazany wynik. */
export function sumDigits(a: readonly number[], lo = 2): number {
  const total = a.reduce((s, x) => s + x, 0);
  return digitsFor((d) => round(a.reduce((s, x) => s + round(x, d), 0), d) === round(total, d), lo, 8);
}

// ───────────────────────────── przejścia (piaskownica) ─────────────────────────────

/** Przejścia, które można zmienić: skąd → dokąd (sąsiedzi), bez Tarasu jako „skąd" (ma jedno wyjście). */
export const EDITABLE: ReadonlyArray<{ id: string; from: ZoneId; to: ZoneId }> = ZONE_IDS.filter((z) => ZONE_NEIGHBORS[z].length > 1).flatMap((from) =>
  ZONE_NEIGHBORS[from].map((to) => ({ id: `${from}-${to}`, from, to })),
);

/** Szansa przejścia skąd → dokąd w łańcuchu (znormowana). */
export const transitionP = (chain: ZoneChain, from: number, to: number): number => chainMatrix(chain)[from][to];

/** Ocena typu w predykcji liczbowej (ułamek 0…1). */
export function guessVerdict(guess: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(guess - truth);
  return miss <= GUESS.hit + 1e-9 ? 'trafione' : miss <= GUESS.near + 1e-9 ? 'blisko' : 'daleko';
}
