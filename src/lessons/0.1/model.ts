/**
 * Lekcja 0.1 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: sesje w Arenie z klasą sprzętu (udziały z src/world: 25 / 45 / 30%). Średni czas klatki sesji =
 * czas klatki klasy w Arenie (zoneFrameMs: 25 / 20 / 16 ms) + rozrzut między sesjami (dzwon, odchylenie
 * SPREAD ms), zaokrąglony do 0,1 ms. Prawda generatora (μ) i typowy rozrzut średniej liczone są z tych
 * samych stałych, bez losowania.
 *
 * Wszystkie sumy liczymy na dziesiątych częściach milisekundy (liczby całkowite), więc „204,0 / 10 = 20,4”
 * zgadza się co do cyfry.
 */
import type { Env } from '../../engine/types';
import { sortedCopy, sum } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, zoneFrameMs, type HardwareIndex } from '../../world';

// ───────────────────────────── prawda o świecie ─────────────────────────────

/** Liczba sesji w logu z wczoraj. */
export const N = 10;
/** Klasy sprzętu: 0 słaby, 1 średni, 2 mocny. */
const CLASSES: readonly HardwareIndex[] = [0, 1, 2];
/** Udziały klas sprzętu w świecie. */
export const SHARES: readonly number[] = CLASSES.map((k) => HARDWARE_SHARES[k]);
/** Średni czas klatki klasy w Arenie (ms): 25 / 20 / 16. */
export const FRAME: readonly number[] = CLASSES.map((k) => zoneFrameMs('arena', k));
/** Rozrzut między sesjami tej samej klasy (odchylenie dzwonu, ms). */
export const SPREAD = 2;
/** Prawda generatora: średni czas klatki całej Areny = Σ udział × czas klasy. */
export const MU = SHARES.reduce((a, s, k) => a + s * FRAME[k], 0);
/**
 * Rozrzut pojedynczej sesji w całej Arenie (kwadrat odchylenia): rozrzut wewnątrz klas + rozrzut między
 * klasami = 4 + 11,05 = 15,05. W tekstach bez słowa „wariancja” (właściciel: 1.4).
 */
export const WORLD_SPREAD_SQ = SPREAD ** 2 + SHARES.reduce((a, s, k) => a + s * (FRAME[k] - MU) ** 2, 0);
/** Typowy rozrzut średniej z n sesji (bez losowania): √(15,05 / n). */
export const typicalSpread = (n: number): number => Math.sqrt(WORLD_SPREAD_SQ / n);
/** Ile typowych rozrzutów w każdą stronę obejmuje „mniej więcej 95%” średnich. */
export const BAND_K = 2;
/** Jaka część średnich mieści się w ±BAND_K typowych rozrzutów (dzwon: ok. 95%). */
export const BAND_SHARE = 0.95;
/** Przedział, w którym wypada mniej więcej 95% średnich z n sesji. */
export const band = (n: number): [number, number] => [MU - BAND_K * typicalSpread(n), MU + BAND_K * typicalSpread(n)];

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Strumienie losowania: log z wczoraj i „inne 10 sesji”. */
export const STREAM_LOG = 1;
export const STREAM_OTHER = 2;
/** Ile innych zestawów sesji losujemy w kroku 7 i w pokazach. */
export const OTHER_SETS = 20;

/** Krok 3: która sesja się zacina, o ile (predykcja) i suwak zmiany. */
export const JAM_SESSION = 7;
export const JAM_DELTA = 20;
export const DELTA_SLIDER = { min: -10, max: 40, step: 0.5 };
/** Krok 3: typ liczbowy trafiony, gdy leży najwyżej tyle ms od wyniku; blisko — najwyżej tyle. */
export const JAM_HIT = 0.05;
export const JAM_NEAR = 0.5;
/** Krok 4: domyślnie wyróżniona sesja (x₃). */
export const INDEX_DEFAULT = 3;
/** Krok 7: „inna średnia zwykle w granicach tylu ms”. */
export const NEAR_MS = [2, 3] as const;

/** Kolejność kroków (id). Teksty biorą numery kroków z `stepNo`. */
export const STEP_ORDER = ['log', 'wzor', 'zmiana', 'indeks', 'suma', 'srednia', 'daszek', 'czytanie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Piaskownica: liczba sesji. */
export const SANDBOX_N = { min: 2, max: 30 };

// ───────────────────────────── zadania (dane stałe, nie z ziarna) ─────────────────────────────

/** Zadanie 1d: czasy do policzenia Σ (xᵢ − x̄). */
export const Z1D = [18, 20, 22, 24];
/** Zadanie 2: czasy x₁…x₄ i zakres sumy od 2 do 4. */
export const Z2 = { x: [18.2, 21.0, 19.6, 23.2], from: 2, to: 4 };
/** Zadanie 3: 10 sesji (średnia 20,4) i 11. sesja. */
export const Z3 = { x: [18.6, 21.4, 16.2, 24.8, 19.8, 15.9, 22.7, 20.3, 25.1, 19.2], add: 42.4, hit: 0.3, near: 1.5 };
/** Zadanie 4: wierszy w tabeli „co sekundę”. */
export const Z4_ROWS = 1240;

// ───────────────────────────── obliczenia ─────────────────────────────

/** Zaokrąglenie do 0,1 ms. */
export const round1 = (v: number): number => Math.round(v * 10) / 10;

/** Jedna sesja: klasa sprzętu z udziałów świata, potem czas klasy + rozrzut z dzwonu, do 0,1 ms. */
function drawOne(rng: Rng): number {
  const u = rng.float();
  const k = u < SHARES[0] ? 0 : u < SHARES[0] + SHARES[1] ? 1 : 2;
  return Math.max(0.1, round1(FRAME[k] + rng.normal(0, SPREAD)));
}

/** n sesji z jednego generatora (kolejne sesje = kolejne liczby z tego samego ciągu). */
export function drawSessions(rng: Rng, n: number): number[] {
  return Array.from({ length: n }, () => drawOne(rng));
}

/** Log z wczoraj: n sesji ze strumienia STREAM_LOG (pierwsze n z tej samej kolejki). */
export function logSessions(env: Env, n: number = N): number[] {
  return drawSessions(env.rng(STREAM_LOG), n);
}

/** Inne zestawy po n sesji: potomkowie jednego strumienia (niezależne „światy”). */
export function otherSets(env: Env, n: number = N, sets: number = OTHER_SETS): number[][] {
  const r = env.rng(STREAM_OTHER);
  return Array.from({ length: sets }, () => drawSessions(r.fork(), n));
}

/** Suma wartości z dokładnością do 0,1 ms (wartości mają jedno miejsce po przecinku). */
export const total = (xs: readonly number[]): number => round1(sum(xs));
/** Średnia = suma / liczba (liczona z sumy zaokrąglonej do 0,1 — tej, którą widać). */
export const meanOf = (xs: readonly number[]): number => total(xs) / xs.length;

/** Numer (od 1) sesji, która jest i-tą najmniejszą; remisy rozstrzyga kolejność w logu. */
export function rankOrder(xs: readonly number[]): number[] {
  return xs.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v || a.i - b.i).map((o) => o.i + 1);
}

/** i-ta najmniejsza wartość (x₍ᵢ₎). */
export const orderStat = (xs: readonly number[], i: number): number => sortedCopy(xs)[i - 1];

/** Krok 3: wartości po zmianie czasu sesji `session` o `delta` (najmniej 0,1 ms). */
export function jammed(xs: readonly number[], delta: number, session: number = JAM_SESSION): number[] {
  return xs.map((v, i) => (i === session - 1 ? Math.max(0.1, round1(v + delta)) : v));
}

/** Ocena typu z kroku 3 (ms). */
export function jamVerdict(guess: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(guess - truth);
  return miss <= JAM_HIT + 1e-9 ? 'trafione' : miss <= JAM_NEAR + 1e-9 ? 'blisko' : 'daleko';
}

/** Zadanie 1d: Σ (xᵢ − x̄). */
export function sumDeviations(xs: readonly number[]): { mean: number; dev: number[]; total: number } {
  const m = sum(xs) / xs.length;
  const dev = xs.map((v) => v - m);
  return { mean: m, dev, total: sum(dev) };
}

// ───────────────────────────── symbole (Unicode) ─────────────────────────────

const SUB_DIGITS = '₀₁₂₃₄₅₆₇₈₉';
/** Liczba zapisana indeksem dolnym: 10 → „₁₀”. */
export const subDigits = (n: number): string => String(n).replace(/\d/g, (d) => SUB_DIGITS[Number(d)]);
const SUP_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** Liczba zapisana indeksem górnym: 10 → „¹⁰”. */
export const supDigits = (n: number): string => String(n).replace(/\d/g, (d) => SUP_DIGITS[Number(d)]);
/** Σ z zakresem: sumRange(2, 4) → „Σᵢ₌₂⁴”; sumRange(1, 'n') → „Σᵢ₌₁ⁿ”. */
export const sumRange = (from: number, to: number | 'n'): string => `Σᵢ₌${subDigits(from)}${to === 'n' ? 'ⁿ' : supDigits(to)}`;
/** x z indeksem: xSub(3) → „x₃”. */
export const xSub = (i: number): string => `x${subDigits(i)}`;
/** i-ta najmniejsza: xOrd(3) → „x₍₃₎”. */
export const xOrd = (i: number): string => `x₍${subDigits(i)}₎`;
/** Symbole: x̄, μ̂, p̂, xᵢ, Σ z zakresem. */
export const SYM = {
  xbar: 'x̄',
  muhat: 'μ̂',
  phat: 'p̂',
  xi: 'xᵢ',
  sigma: 'Σ',
};
