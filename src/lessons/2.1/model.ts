/**
 * Lekcja 2.1 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Wszystkie liczby opisujące przebieg lekcji (ile wejść w którym kroku, ile światów, gdzie mierzymy
 * lejek) leżą tutaj jako stałe; prawda o Tunelu (szansa 30%, wariant „seriami") pochodzi ze src/world.
 */
import type { Env } from '../../engine/types';
import { DEFAULT_TUNNEL, SPAWN_POINTS, randomSpawnPoint, tunnelEntries, tunnelWorlds, type TunnelConfig } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Prawdziwa szansa przycięcia w krokach lekcji (z opisu świata). */
export const CHANCE = DEFAULT_TUNNEL.stutterChance;
/** Krok 2: tyle wejść razem po kroku. */
export const TEN = 10;
/** Krok 3: tyle dziesiątek oglądamy naraz. */
export const TENS = 30;
/** Krok 3: liczba wejść po kroku. */
export const TENS_TOTAL = TEN * TENS;
/** Krok 4: liczby wejść, przy których odczytujemy częstość. */
export const MILESTONES: readonly number[] = [100, 1000, 10_000];
/** Najdłuższy przebieg jednego świata. */
export const LONG_RUN = MILESTONES[MILESTONES.length - 1];
/** Krok 5: liczba równoległych światów. */
export const WORLDS = 20;
/** Krok 5: liczby wejść, przy których mierzymy szerokość lejka (każda 4 razy większa od poprzedniej). */
export const FUNNEL_AT: readonly number[] = [100, 400, 1600, 6400];
/** Krok 5, predykcja: ile razy węższy ma być lejek… */
export const NARROWER = 2;
/** …i ile razy więcej wejść do tego trzeba (kwadrat). */
export const MORE_ENTRIES = NARROWER * NARROWER;
/** Krok 6: tylu awatarom losujemy punkt startowy dla sprawdzenia. */
export const SPAWN_DRAWS = 6000;

/** Strumienie generatora. Świat numer k ma strumień k (świat 1 = strumień 0). */
export const STREAM_SPAWN = 1000;
export const STREAM_SAMPLES = 2000;
export const STREAM_RARE = 3000;
export const STREAM_BURSTY = 4000;

// ───────────────────────────── liczenie ─────────────────────────────

/** Liczba przycięć wśród pierwszych `upTo` wejść. */
export function countHits(entries: ArrayLike<number>, upTo: number = entries.length): number {
  const n = Math.min(entries.length, Math.max(0, Math.floor(upTo)));
  let hits = 0;
  for (let i = 0; i < n; i++) hits += entries[i];
  return hits;
}

/** Częstość = liczba pasujących / liczba wszystkich. Dla zera prób nie istnieje (NaN). */
export function frequency(hits: number, all: number): number {
  return all > 0 ? hits / all : NaN;
}

/** Ile miejsc po przecinku pokazać przy częstości z n wejść: tyle, ile n naprawdę rozróżnia (od 2 do 4). */
export function freqDigits(n: number): number {
  return Math.min(4, Math.max(2, Math.ceil(Math.log10(Math.max(n, 1)))));
}

/**
 * Ile miejsc po przecinku wystarcza, żeby DOKŁADNIE zapisać częstość z n wejść (np. 400 → 4, bo
 * 1/400 = 0,0025). Gdy dokładny zapis nie istnieje albo wymaga więcej niż `max` miejsc — null.
 */
export function exactDigits(n: number, max = 4): number | null {
  if (!Number.isInteger(n) || n <= 0) return null;
  for (let d = 0; d <= max; d++) if (10 ** d % n === 0) return d;
  return null;
}

/**
 * Ile miejsc pokazać przy szerokości lejka po n wejściach: tyle, żeby odejmowanie „największa −
 * najmniejsza" zgadzało się co do cyfry (co najmniej 3); gdy się nie da — 3 (wynik zaokrąglony).
 */
export function widthDigits(n: number): number {
  return Math.max(3, exactDigits(n) ?? 3);
}

/** Częstość przycięć wśród pierwszych n wejść. */
export function frequencyAt(entries: ArrayLike<number>, n: number): number {
  return frequency(countHits(entries, n), Math.min(n, entries.length));
}

/** Liczba przycięć w kolejnych paczkach po `size` wejść (tylko pełne paczki). */
export function batchCounts(entries: ArrayLike<number>, size: number): number[] {
  const out: number[] = [];
  for (let start = 0; start + size <= entries.length; start += size) {
    let hits = 0;
    for (let i = start; i < start + size; i++) hits += entries[i];
    out.push(hits);
  }
  return out;
}

/** Ile razy każdy wynik 0…size pojawił się wśród paczek. */
export function tally(counts: readonly number[], size: number): number[] {
  const out = new Array<number>(size + 1).fill(0);
  for (const c of counts) out[c] += 1;
  return out;
}

/**
 * Liczby wejść, przy których rysujemy punkt linii: każde wejście do `dense`, dalej równo na skali
 * logarytmicznej, plus punkty obowiązkowe (kamienie milowe, miejsca pomiaru lejka). Rosnąco, bez powtórek.
 */
export function chartPoints(from: number, to: number, must: readonly number[] = [], dense = 30, perDecade = 40): number[] {
  const set = new Set<number>();
  for (let n = Math.max(1, from); n <= Math.min(dense, to); n++) set.add(n);
  const steps = Math.max(1, Math.round(Math.log10(to / Math.max(1, from)) * perDecade));
  for (let k = 0; k <= steps; k++) {
    const n = Math.round(Math.exp(Math.log(Math.max(1, from)) + ((Math.log(to) - Math.log(Math.max(1, from))) * k) / steps));
    if (n >= from && n <= to) set.add(n);
  }
  for (const n of must) if (n >= from && n <= to) set.add(n);
  set.add(to);
  return [...set].sort((a, b) => a - b);
}

/** Częstość „do tej pory" w podanych punktach (rosnących); punkty dalsze niż długość ciągu są pomijane. */
export function runningAt(entries: ArrayLike<number>, points: readonly number[]): number[] {
  const out: number[] = [];
  let hits = 0;
  let i = 0;
  for (const n of points) {
    if (n > entries.length) break;
    for (; i < n; i++) hits += entries[i];
    out.push(hits / n);
  }
  return out;
}

export interface Spread {
  /** Najmniejsza częstość wśród światów. */
  min: number;
  /** Największa częstość wśród światów. */
  max: number;
  /** Szerokość lejka = największa − najmniejsza. */
  width: number;
  /** Średnia częstość ze wszystkich światów. */
  mean: number;
}

/** Rozrzut częstości między światami po n wejściach. */
export function spreadAt(worlds: ReadonlyArray<ArrayLike<number>>, n: number): Spread {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const w of worlds) {
    const f = frequencyAt(w, n);
    if (f < min) min = f;
    if (f > max) max = f;
    sum += f;
  }
  if (worlds.length === 0) return { min: NaN, max: NaN, width: NaN, mean: NaN };
  return { min, max, width: max - min, mean: sum / worlds.length };
}

/**
 * Ile światów ma po n wejściach częstość w pasie [loPct%, hiPct%] (brzegi wliczone).
 * Porównanie na liczbach całkowitych — bez niespodzianek zapisu dwójkowego na brzegu pasa.
 */
export function worldsInBand(worlds: ReadonlyArray<ArrayLike<number>>, n: number, loPct: number, hiPct: number): number {
  let inside = 0;
  for (const w of worlds) {
    const m = Math.min(n, w.length);
    const hits = countHits(w, m);
    if (hits * 100 >= loPct * m && hits * 100 <= hiPct * m) inside += 1;
  }
  return inside;
}

export interface AfterRun {
  /** Liczba wejść, które następują zaraz po `run` gładkich z rzędu. */
  all: number;
  /** Ile z nich miało przycięcie. */
  hits: number;
}

/** Wejścia następujące bezpośrednio po `run` gładkich wejściach z rzędu — i ile z nich miało przycięcie. */
export function afterSmoothRun(entries: ArrayLike<number>, run: number): AfterRun {
  let smooth = 0;
  let all = 0;
  let hits = 0;
  for (let i = 0; i < entries.length; i++) {
    if (smooth >= run) {
      all += 1;
      hits += entries[i];
    }
    smooth = entries[i] ? 0 : smooth + 1;
  }
  return { all, hits };
}

/** Czy wejście numer i (od 0) następuje bezpośrednio po `run` gładkich z rzędu. */
export function followsSmoothRun(entries: ArrayLike<number>, i: number, run: number): boolean {
  if (i < run) return false;
  for (let j = i - run; j < i; j++) if (entries[j]) return false;
  return true;
}

// ───────────────────────────── losowanie ─────────────────────────────

/** Ustawienia Tunelu dla podanej szansy (reszta z opisu świata). */
export function tunnelConfig(chance: number, bursty = false): Partial<TunnelConfig> {
  return { stutterChance: chance, bursty };
}

/** Pierwsze n wejść świata 1 (strumień 0). Dłuższy ciąg zaczyna się tak samo jak krótszy. */
export function mainWorld(env: Env, n: number, chance: number = CHANCE): Uint8Array {
  return tunnelEntries(n, tunnelConfig(chance), env.rng(0));
}

/** `count` światów po n wejść; świat numer k bierze strumień `firstStream + k`. */
export function drawWorlds(env: Env, count: number, n: number, chance: number = CHANCE, bursty = false, firstStream = 0): Uint8Array[] {
  return tunnelWorlds(count, n, tunnelConfig(chance, bursty), (k) => env.rng(firstStream + k));
}

/** Numery (0…5) punktów startowych wylosowanych kolejnym awatarom. */
export function drawSpawns(env: Env, n: number): Uint8Array {
  const rng = env.rng(STREAM_SPAWN);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = SPAWN_POINTS.indexOf(randomSpawnPoint(rng));
  return out;
}

/** Ilu awatarów trafiło do każdego punktu startowego. */
export function spawnCounts(spawns: ArrayLike<number>): number[] {
  const out = new Array<number>(SPAWN_POINTS.length).fill(0);
  for (let i = 0; i < spawns.length; i++) out[spawns[i]] += 1;
  return out;
}
