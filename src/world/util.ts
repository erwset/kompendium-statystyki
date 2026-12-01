/**
 * Wspólne klocki generatorów: sprawdzanie parametrów oraz losowanie cech w dwóch trybach
 * ('random' — każda sesja osobno; 'exact' — dokładne udziały, losowe tylko KTÓRE sesje).
 */
import type { Rng } from '../stats/rng';
import type { DrawMode } from './defaults';

/** Źródło losowości: gotowy generator albo funkcja dająca osobny generator dla numeru strumienia (np. env.rng). */
export type RngSource = Rng | ((stream: number) => Rng);

/** Generator dla k-tego niezależnego strumienia (świata, eksperymentu). */
export function streamRng(source: RngSource, k: number): Rng {
  return typeof source === 'function' ? source(k) : source.fork(k);
}

export function checkChance(name: string, p: number): void {
  if (!(p >= 0 && p <= 1)) throw new Error(`Stacja: ${name} musi być szansą z przedziału 0…1, dostałem ${p}`);
}

export function checkCount(name: string, n: number): void {
  if (!Number.isInteger(n) || n < 0) throw new Error(`Stacja: ${name} musi być nieujemną liczbą całkowitą, dostałem ${n}`);
}

export function checkNumber(name: string, x: number): void {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error(`Stacja: ${name} musi być liczbą, dostałem ${x}`);
}

export function checkNonNegative(name: string, x: number): void {
  if (!(x >= 0) || !Number.isFinite(x)) throw new Error(`Stacja: ${name} musi być liczbą nieujemną, dostałem ${x}`);
}

/**
 * Zaokrąglenie do całych sesji: połówki w górę. Drobna poprawka chroni przed błędami zapisu
 * dwójkowego (np. 1980 × 0,05 to w komputerze 99,00000000000001, a 0,285 × 1000 to 284,99999999999994).
 */
export function roundCount(x: number): number {
  return Math.floor(x + 0.5 + 1e-9);
}

/** Udziały sprowadzone do sumy 1. Ujemne albo same zera to błąd. */
export function normalizeShares(name: string, shares: readonly number[]): number[] {
  let sum = 0;
  for (const s of shares) {
    if (!(s >= 0) || !Number.isFinite(s)) throw new Error(`Stacja: ${name} — udział musi być liczbą nieujemną, dostałem ${s}`);
    sum += s;
  }
  if (!(sum > 0)) throw new Error(`Stacja: ${name} — przynajmniej jeden udział musi być dodatni`);
  return shares.map((s) => s / sum);
}

/** Sumy narastające udziałów (ostatnia = 1) — do zamiany liczby 0…1 na numer kategorii. */
export function cumulative(shares: readonly number[]): number[] {
  const cum: number[] = [];
  let acc = 0;
  for (const s of shares) {
    acc += s;
    cum.push(acc);
  }
  // Próg ostatniej kategorii o dodatnim udziale (i wszystkich po niej) to dokładnie 1 — inaczej
  // błąd zaokrągleń (suma 0,9999999…) mógłby raz na miliard losowań wybrać kategorię o udziale 0.
  let last = shares.length - 1;
  while (last > 0 && !(shares[last] > 0)) last--;
  for (let k = last; k < cum.length; k++) cum[k] = 1;
  return cum;
}

/**
 * Numer kategorii dla liczby u z przedziału [0, 1): pierwsza kategoria, której suma narastająca
 * przekracza u. Kategoria o udziale 0 nie zostanie wybrana nigdy.
 */
export function pickCategory(u: number, cum: readonly number[]): number {
  for (let k = 0; k < cum.length - 1; k++) if (u < cum[k]) return k;
  return cum.length - 1;
}

/**
 * Podział n sztuk na kategorie według udziałów tak, żeby liczby były całkowite i sumowały się do n
 * (metoda największych reszt: każdy dostaje część całkowitą, a brakujące sztuki idą do tych,
 * którym „najwięcej zabrakło do pełnej").
 */
export function largestRemainder(n: number, shares: readonly number[]): number[] {
  const exact = shares.map((s) => n * s);
  const counts = exact.map((x) => Math.floor(x + 1e-9));
  let left = n - counts.reduce((a, b) => a + b, 0);
  const order = exact.map((x, k) => ({ k, rest: x - counts[k] })).sort((a, b) => b.rest - a.rest || a.k - b.k);
  for (let j = 0; left > 0; j = (j + 1) % order.length, left--) counts[order[j].k]++;
  return counts;
}

/** Losowa kolejność numerów 0…n−1 (tasowanie Fishera–Yatesa). */
export function permutation(n: number, rng: Rng): Uint32Array {
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  return rng.shuffle(order);
}

/**
 * Cecha z kilkoma kategoriami (np. klasa sprzętu) dla n sesji.
 * 'random': każda sesja losuje kategorię osobno.
 * 'exact':  liczebności kategorii są ustalone (największe reszty), losowa jest tylko kolejność.
 */
export function drawCategories(mode: DrawMode, n: number, shares: readonly number[], rng: Rng): Uint8Array {
  const out = new Uint8Array(n);
  if (mode === 'random') {
    const cum = cumulative(shares);
    for (let i = 0; i < n; i++) out[i] = pickCategory(rng.float(), cum);
    return out;
  }
  const counts = largestRemainder(n, shares);
  const order = permutation(n, rng);
  let pos = 0;
  for (let k = 0; k < counts.length; k++) {
    for (let c = 0; c < counts[k]; c++) out[order[pos++]] = k;
  }
  return out;
}

/**
 * Cecha tak/nie, której szansa zależy od grupy sesji (np. awaria zależna od klasy sprzętu,
 * alarm zależny od tego, czy problem jest).
 *
 * @param group  numer grupy każdej sesji (0…rates.length−1)
 * @param rates  szansa cechy w każdej grupie
 *
 * 'random': każda sesja losuje osobno z szansą swojej grupy.
 * 'exact':  w każdej grupie cechę dostaje dokładnie round(liczebność grupy × szansa) sesji;
 *           które — rozstrzyga jedna losowa kolejność wszystkich sesji (pierwsze w kolejce biorą).
 *           Dzięki temu po przesunięciu suwaka szansy zestaw sesji z cechą rośnie albo maleje,
 *           a nie losuje się od nowa.
 */
export function drawFlags(mode: DrawMode, group: ArrayLike<number>, rates: readonly number[], rng: Rng): Uint8Array {
  const n = group.length;
  const out = new Uint8Array(n);
  if (mode === 'random') {
    for (let i = 0; i < n; i++) out[i] = rng.float() < rates[group[i]] ? 1 : 0;
    return out;
  }
  const sizes = new Array<number>(rates.length).fill(0);
  for (let i = 0; i < n; i++) sizes[group[i]]++;
  const quota = sizes.map((size, g) => roundCount(size * rates[g]));
  const order = permutation(n, rng);
  for (let j = 0; j < n; j++) {
    const i = order[j];
    const g = group[i];
    if (quota[g] > 0) {
      quota[g]--;
      out[i] = 1;
    }
  }
  return out;
}

/** Liczba jedynek w tablicy tak/nie. */
export function countOnes(flags: ArrayLike<number>): number {
  let c = 0;
  for (let i = 0; i < flags.length; i++) c += flags[i];
  return c;
}
