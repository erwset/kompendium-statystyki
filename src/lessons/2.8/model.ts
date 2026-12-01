/**
 * Lekcja 2.8 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Liczby kontrolne lekcji (ustawienia, wybory, trójkąt Pascala, duże grupy) nie zależą od ziarna: to rachunek.
 * Od ziarna zależą tylko tło (czasy klatki 6 sesji Areny z generateBeforeAfter i wynik dokładnego testu na nich,
 * zapowiedź lekcji 7.1) oraz drogi kulek w kroku 4 i w pułapce.
 * Liczby powyżej 2^53 (80 po 40, 400 po 200) liczymy na BigInt — `choose` ze src/stats daje dla nich przybliżenie.
 */
import { THIN_NBSP, fmtFixed } from '../../engine/format';
import type { Env } from '../../engine/types';
import { exactPermutationTest } from '../../stats/permutation';
import { choose } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { ZONES, generateBeforeAfter } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Sesji w każdej grupie (3 przed, 3 po) i wszystkich sesji. */
export const GROUP = 3;
export const N6 = 2 * GROUP;
/** Krok 1: kolejka 3 sesji; dla porównania 8 sesji. */
export const QUEUE_N = GROUP;
export const QUEUE_BIG = 8;
/** Krok 2: przykład zbioru {S1, S2, S5} i jego kolejność wybierania S5, S1, S2 (numery od 0). */
export const EXAMPLE_SET = [0, 1, 4];
export const EXAMPLE_ORDER = [4, 0, 1];
/** Krok 5: liczebności grup na osi logarytmicznej. */
export const BIG_GROUPS = [GROUP, 10, 20, 40];
/** Największa grupa (40 + 40) — druga część pytania lekcji. */
export const BIG_TOP = BIG_GROUPS[BIG_GROUPS.length - 1];
/** Orientacyjna liczba przydziałów sprawdzanych w sekundę (rząd wielkości) i „miliard na sekundę”. */
export const CHECKS_EXP = 7;
export const FAST_EXP = 9;
/** Sekund w roku (365,25 doby). */
export const YEAR_S = 365.25 * 24 * 3600;
/** Krok 4: tyle kulek spada w animacji. */
export const BALLS = 4;
/** Pułapka 2: tyle kulek spada w pokazie i porcja jednej klatki. */
export const TRAP_BALLS = 640;
export const TRAP_CHUNK = 40;
/** Piaskownica: zakres n i największa lista, jaką rysujemy. */
export const SANDBOX_N = { min: 1, max: 12 };
export const LIST_MAX = 300;
/** Zadanie 1: 8 sesji na 4 i 4. Zadanie 2: strefy bez Tunelu. Zadanie 3: próg dróg do koszyka i zakres rzędów. */
export const Z1 = { n: 8, k: 4 };
export const Z2_ZONES = ZONES.filter((z) => z.id !== 'tunel').map((z) => z.name);
export const Z3 = { limit: 100, min: 1, max: 12 };
/** Zadanie 4: liczebności grup w scenariuszach i dni w ostatnim. */
export const Z4_GROUPS = [4, 12, 40, 200];

/** Strumienie generatora. */
export const STREAM_DATA = 1;
export const STREAM_BALLS = 2;
export const STREAM_TRAP = 10;

/** Kolejność kroków (lesson.ts sprawdza zgodność). */
export const STEP_ORDER = ['kolejka', 'wybor', 'podzialy', 'trojkat', 'duze', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── liczenie ─────────────────────────────

/** Iloczyn wszystkich liczb od n w dół do 1 (silnia); 0! = 1. */
export function factorial(n: number): number {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

/** Czynniki „wyborów po kolei”: n, n − 1, … (k liczb). */
export const fallingFactors = (n: number, k: number): number[] => Array.from({ length: k }, (_, i) => n - i);
/** Wybory k z n po kolei = n × (n − 1) × … (k czynników); pusty iloczyn = 1. */
export const falling = (n: number, k: number): number => fallingFactors(n, k).reduce((a, b) => a * b, 1);
/** Liczba wyborów bez kolejności („n po k”) — ze src/stats (dokładne do 2^53). */
export const nChooseK = (n: number, k: number): number => choose(n, k);
/** Rząd n trójkąta Pascala: „n po k” dla k = 0…n. */
export const pascalRow = (n: number): number[] => Array.from({ length: n + 1 }, (_, k) => choose(n, k));

/** „n po k” na BigInt — dokładnie także dla 80 po 40. */
export function combBig(n: number, k: number): bigint {
  const m = Math.min(k, n - k);
  let r = 1n;
  for (let i = 1; i <= m; i++) r = (r * BigInt(n - m + i)) / BigInt(i);
  return r;
}

/** Wszystkie wybory k z n bez kolejności, rosnąco (kolejność słownikowa). */
export function combinations(n: number, k: number): number[][] {
  const out: number[][] = [];
  const cur: number[] = [];
  const rec = (start: number): void => {
    if (cur.length === k) {
      out.push([...cur]);
      return;
    }
    for (let i = start; i <= n - (k - cur.length); i++) {
      cur.push(i);
      rec(i + 1);
      cur.pop();
    }
  };
  rec(0);
  return out;
}

/** Wszystkie ustawienia elementów listy w kolejce (kolejność słownikowa po pozycjach). */
export function orderings<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((x, i) => orderings([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/** Maska bitowa zbioru: bit nr i = 1 znaczy „sesja i w grupie po”. */
export const maskOf = (set: readonly number[]): number => set.reduce((m, i) => m | (1 << i), 0);
export const bitCount = (m: number): number => {
  let c = 0;
  for (let x = m; x; x &= x - 1) c++;
  return c;
};
/** Wszystkie podziały n sesji na „przed/po” dowolnej wielkości, pogrupowane po liczbie sesji „po”. */
export function splitsByCount(n: number): number[][] {
  const out: number[][] = Array.from({ length: n + 1 }, () => []);
  for (let m = 0; m < 1 << n; m++) out[bitCount(m)].push(m);
  return out;
}

// ───────────────────────────── wielkie liczby na ekranie ─────────────────────────────

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** Liczba całkowita indeksem górnym: 23 → „²³”. */
export const sup = (n: number): string => String(n).replace(/\d/g, (d) => SUP[Number(d)]);
/** Potęga dziesiątki: „10⁷”. */
export const pow10 = (e: number): string => `10${sup(e)}`;

/** Dokładny zapis cyfr z wąską spacją w tysiącach (jak fmtInt): 184756n → „184 756”. */
export function fmtBig(b: bigint): string {
  return b.toString().replace(/\B(?=(\d{3})+(?!\d))/g, THIN_NBSP);
}

/** Mantysa i wykładnik: 107 507 … → { mant: 1,07507…, exp: 23 } (mantysa jako liczba 1…10). */
export function sciParts(b: bigint): { mant: number; exp: number } {
  const s = b.toString();
  return { mant: Number(`${s[0]}.${s.slice(1, 16) || '0'}`), exp: s.length - 1 };
}

/** Zapis naukowy po polsku: „1,075 × 10²³” (mantysa zaokrąglona do `digits` miejsc, z przeniesieniem 9,99 → 10). */
export function fmtSci(b: bigint, digits: number): string {
  let { mant, exp } = sciParts(b);
  if (Number(mant.toFixed(digits)) >= 10) {
    mant /= 10;
    exp += 1;
  }
  return `${fmtFixed(mant, digits)} × ${pow10(exp)}`;
}

/** Liczba przydziałów „g + g” jako napis: dokładnie do 7 cyfr, wyżej „ok. 1,4 × 10¹¹”. */
export function fmtCountShort(b: bigint, digits = 1): string {
  return b < 10_000_000n ? fmtBig(b) : `ok. ${fmtSci(b, digits)}`;
}

/** Przydziały g + g = (2g po g). */
export const splitsBig = (g: number): bigint => combBig(2 * g, g);

// ───────────────────────────── dane ze świata ─────────────────────────────

export interface Sessions {
  /** Średni czas klatki sesji S1…S6 w ms (jedno miejsce po przecinku); S1–S3 „przed”, S4–S6 „po”. */
  frame: number[];
  /** Ile z 20 przydziałów daje różnicę „po − przed” co najmniej tak niską jak prawdziwa (test dokładny, jednostronny). */
  extreme: number;
}

/** 6 sesji Areny (3 przed, 3 po) i wynik dokładnego testu permutacyjnego na nich (zapowiedź 7.1). */
export function drawSessions(env: Env): Sessions {
  const data = generateBeforeAfter({ sessionsPerGroup: GROUP }, env.rng(STREAM_DATA));
  const frame = Array.from(data.frameMs, (v) => Math.round(v * 10) / 10);
  const test = exactPermutationTest(frame.slice(0, GROUP), frame.slice(GROUP), { alternative: 'less' });
  return { frame, extreme: test.extreme };
}

/** Drogi kulek: `count` × `rows` decyzji (0 = w lewo, 1 = w prawo). */
export function drawPaths(rng: Rng, count: number, rows: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count * rows; i++) out.push(rng.int(0, 1));
  return out;
}

/** Koszyk jednej drogi = liczba skrętów w prawo. */
export const binOf = (paths: readonly number[], ball: number, rows: number): number => {
  let k = 0;
  for (let r = 0; r < rows; r++) k += paths[ball * rows + r];
  return k;
};

/** Kulki pułapki: dla każdej kulki numer koszyka (0…rows). */
export function drawBins(rng: Rng, count: number, rows: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    let k = 0;
    for (let r = 0; r < rows; r++) k += rng.int(0, 1);
    out.push(k);
  }
  return out;
}

/** Zliczenie pierwszych `upto` kulek w koszykach 0…rows. */
export function tallyBins(bins: readonly number[], rows: number, upto = bins.length): number[] {
  const c = new Array<number>(rows + 1).fill(0);
  for (let i = 0; i < upto; i++) c[bins[i]] += 1;
  return c;
}

/** Wszystkie największe wartości (remisy razem) — indeksy. */
export function argMaxAll(xs: readonly number[]): number[] {
  const m = Math.max(...xs);
  return xs.flatMap((x, i) => (x === m ? [i] : []));
}
