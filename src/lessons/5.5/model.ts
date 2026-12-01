/**
 * Lekcja 5.5 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * „Dzień Stacji”: 10 000 sesji od 2 000 użytkowników o stałym rozkładzie sesji na użytkownika
 * (800 × 1, 500 × 3, 400 × 6, 200 × 12, 100 × 29; suma kwadratów 132 600). Rozkładu nie ma jeszcze w src/world
 * (zgłoszone jako życzenie) — tu jest stałą, a sesje są przypisane użytkownikom po kolei (użytkownik 1 ma
 * pierwsze sesje dnia itd.).
 *
 * Losowania:
 *   - „wczoraj w kliencie”: każda sesja dostaje własną liczbę 0–1 z generatora (strumień STREAM_DAY);
 *   - decyzja przez skrót: liczba 0–1 = koszyk skrótu (hashBucket z src/stats, 10 000 koszyków) / 10 000,
 *     z identyfikatora sesji albo użytkownika i soli — bez generatora, więc nie zależy od ziarna;
 *   - wiele dni: liczba sesji w próbie z rozkładu dwumianowego (sampleBinomial) — to dokładnie ten sam rozkład,
 *     który dałoby 10 000 osobnych liczb, a kosztuje jedno losowanie na dzień. Przy kluczu „użytkownik”
 *     losujemy, ilu użytkowników każdej grupy wpada do próby (też dwumianowo), i mnożymy przez ich liczbę sesji.
 *     Skrót z nową solą zachowuje się jak nowe losowanie, więc ten sam rachunek opisuje „1 000 soli”.
 */
import { binomialCdf, binomialSf, sampleBinomial } from '../../stats/dist';
import { hashBucket } from '../../stats/generators';
import type { Rng } from '../../stats/rng';
import { bernoulliSizeRange } from '../../stats/sampling';

// ───────────────────────────── świat ─────────────────────────────

/** Grupy użytkowników dnia: ilu użytkowników ma ile sesji. */
export interface UserGroup {
  users: number;
  sessions: number;
}
export const USER_GROUPS: readonly UserGroup[] = [
  { users: 800, sessions: 1 },
  { users: 500, sessions: 3 },
  { users: 400, sessions: 6 },
  { users: 200, sessions: 12 },
  { users: 100, sessions: 29 },
];
export const totalUsers = (g: readonly UserGroup[] = USER_GROUPS): number => g.reduce((a, x) => a + x.users, 0);
export const totalSessions = (g: readonly UserGroup[] = USER_GROUPS): number => g.reduce((a, x) => a + x.users * x.sessions, 0);
/** Suma kwadratów liczby sesji użytkowników (każdy użytkownik osobno). */
export const sumSquares = (g: readonly UserGroup[] = USER_GROUPS): number => g.reduce((a, x) => a + x.users * x.sessions * x.sessions, 0);

/** Sesje dnia i użytkownicy. */
export const N_SESSIONS = totalSessions();
export const N_USERS = totalUsers();
export const SUM_SQ = sumSquares();
/** Szansa wejścia do próby pełnej telemetrii. */
export const RATE = 0.05;
/** Liczba w tabeli wczoraj (pytanie lekcji) i wynik z zadania „a 430?”. */
export const YESTERDAY = 471;
export const ALARM_COUNT = 430;
/** Liczba sesji w zadaniu „znajdź błąd”. */
export const FIND_COUNT = 486;

/** Liczba symulowanych dni w krokach. */
export const DAYS = 1000;
/** Poziom pasa: tyle dni ma się w nim mieścić. */
export const LEVEL = 0.95;
/** Oś histogramu dni i szerokość koszyka. */
export const AXIS: [number, number] = [300, 700];
export const BIN = 5;
/** Ziarno pokazane w predykcji kroku 2: typ uznajemy za trafiony, gdy oba końce są najwyżej tyle od pasa… */
export const GUESS_HIT = 15;
/** …a za bliski — gdy najwyżej tyle. */
export const GUESS_NEAR = 40;
/** Sól skrótu w krokach (dobrana tak, żeby przebieg był typowy — test „przebieg domyślny”). */
export const SALT = 2026;
/** Ile pierwszych sesji pokazuje powiększenie z liczbami 0–1. */
export const ZOOM = 8;
/** Numery identyfikatorów sesji zaczynają się tu (użytkownicy mają numery od 0) — żeby sesja i użytkownik nie dzieliły skrótu. */
export const SESSION_ID0 = 100_000;
/** Liczba koszyków skrótu (rozdzielczość 0,01 punktu procentowego, jak w hashSample). */
export const BUCKETS = 10_000;

export const STREAM_DAY = 0;
export const STREAM_DAYS = 1;
export const STREAM_DAYS_USER = 2;
export const STREAM_TRAP = 10;
/** Pułapka 1 (30 dni zdrowego samplera): osobny strumień, dobrany tak, by przy ziarnie domyślnym miesiąc był typowy
 *  (10 dni poza ±1, 1 dzień poza ±2, wszystkie w ±3 typowych rozrzutach; średnio zdrowy sampler daje 9,7 i 1,4). */
export const STREAM_TRAP_DAYS = 18;
export const STREAM_TASK = 20;
export const STREAM_SANDBOX = 30;

/** Kolejność kroków (id). Teksty odwołują się do numerów przez stepNo. */
export const STEP_ORDER = ['rzut', 'zakres', 'tysiac', 'odpowiedz', 'stala', 'skrot', 'uzytkownik', 'podsumowanie'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── układ dnia ─────────────────────────────

/** Liczba sesji każdego użytkownika (użytkownicy w kolejności grup). */
export function userSizes(g: readonly UserGroup[] = USER_GROUPS): Uint8Array {
  const out = new Uint8Array(totalUsers(g));
  let u = 0;
  for (const x of g) for (let k = 0; k < x.users; k++) out[u++] = x.sessions;
  return out;
}

/** Pierwsza sesja każdego użytkownika (sesje użytkownika leżą po kolei). */
export function firstSession(sizes: ArrayLike<number>): Uint32Array {
  const out = new Uint32Array(sizes.length);
  let s = 0;
  for (let u = 0; u < sizes.length; u++) {
    out[u] = s;
    s += sizes[u];
  }
  return out;
}

// ───────────────────────────── decyzje ─────────────────────────────

/** Liczby 0–1 „rzucone” w kliencie przez każdą sesję. */
export function clientNumbers(n: number, rng: Rng): Float64Array {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = rng.float();
  return out;
}

/** Liczba 0–1 ze skrótu: koszyk skrótu (identyfikator, sól) / liczba koszyków. */
export const hashUnit = (id: number, salt: number): number => hashBucket(id, BUCKETS, salt) / BUCKETS;

/** Liczby 0–1 ze skrótu dla n identyfikatorów od `id0`. */
export function hashNumbers(n: number, salt: number, id0 = 0): Float64Array {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = hashUnit(id0 + i, salt);
  return out;
}

/** Ile liczb jest poniżej szansy (= ile rekordów w próbie). */
export function countBelow(values: ArrayLike<number>, p: number): number {
  let k = 0;
  for (let i = 0; i < values.length; i++) if (values[i] < p) k++;
  return k;
}

/** Sesje w próbie przy decyzji po użytkowniku: suma sesji użytkowników z liczbą poniżej szansy. */
export function userSampleSessions(userNumbers: ArrayLike<number>, sizes: ArrayLike<number>, p: number): { users: number; sessions: number } {
  let users = 0;
  let sessions = 0;
  for (let u = 0; u < sizes.length; u++) {
    if (userNumbers[u] < p) {
      users++;
      sessions += sizes[u];
    }
  }
  return { users, sessions };
}

// ───────────────────────────── wiele dni ─────────────────────────────

/** Liczba sesji w próbie przez `days` dni: decyzja po sesji (rozkład dwumianowy). */
export function simulateDays(days: number, N: number, p: number, parent: Rng): Int32Array {
  const out = new Int32Array(days);
  for (let d = 0; d < days; d++) out[d] = sampleBinomial(parent, N, p);
  return out;
}

/** To samo przy decyzji po użytkowniku: w każdej grupie losujemy liczbę użytkowników w próbie. */
export function simulateUserDays(days: number, groups: readonly UserGroup[], p: number, parent: Rng): Int32Array {
  const out = new Int32Array(days);
  for (let d = 0; d < days; d++) {
    let s = 0;
    for (const g of groups) s += g.sessions * sampleBinomial(parent, g.users, p);
    out[d] = s;
  }
  return out;
}

// ───────────────────────────── rachunki bez losowania ─────────────────────────────

/** Oczekiwana liczebność próby. */
export const expected = (N: number, p: number): number => N * p;
/** Rozrzut liczebności przy decyzji po rekordzie: pierwiastek z (N × p × (1 − p)). */
export const sdCount = (N: number, p: number): number => Math.sqrt(N * p * (1 - p));
/** Rozrzut przy losowaniu całych grup: pierwiastek z (p × (1 − p) × suma kwadratów wielkości grup). */
export const sdUsers = (groups: readonly UserGroup[], p: number): number => Math.sqrt(p * (1 - p) * sumSquares(groups));

/** Pas, w którym leży `level` dni przy decyzji po rekordzie (kwantyle rozkładu dwumianowego). */
export function sessionBand(N: number, p: number, level = LEVEL): [number, number] {
  const r = bernoulliSizeRange(N, p, level);
  return [r.lower, r.upper];
}

/**
 * Dokładny rozkład liczby sesji w próbie przy decyzji po użytkowniku: splot rozkładów
 * „liczba sesji grupy × liczba wylosowanych użytkowników grupy”. Pomija szanse poniżej 1e-16.
 */
export function userCountPmf(groups: readonly UserGroup[], p: number): Float64Array {
  let pmf = new Float64Array(totalSessions(groups) + 1);
  pmf[0] = 1;
  for (const g of groups) {
    const terms: Array<[number, number]> = [];
    for (let k = 0; k <= g.users; k++) {
      const pk = binomialCdf(k, g.users, p) - (k > 0 ? binomialCdf(k - 1, g.users, p) : 0);
      if (pk > 1e-16) terms.push([k * g.sessions, pk]);
    }
    const next = new Float64Array(pmf.length);
    for (let x = 0; x < pmf.length; x++) {
      const a = pmf[x];
      if (a === 0) continue;
      for (const [shift, pk] of terms) if (x + shift < next.length) next[x + shift] += a * pk;
    }
    pmf = next;
  }
  return pmf;
}

/** Pas `level` z rozkładu dyskretnego: najmniejsze k z dystrybuantą ≥ (1 − level)/2 i ≥ (1 + level)/2. */
export function pmfBand(pmf: ArrayLike<number>, level = LEVEL): [number, number] {
  const lo = (1 - level) / 2;
  const hi = (1 + level) / 2;
  let acc = 0;
  let a = -1;
  for (let k = 0; k < pmf.length; k++) {
    acc += pmf[k];
    if (a < 0 && acc >= lo - 1e-12) a = k;
    if (acc >= hi - 1e-12) return [a, k];
  }
  return [Math.max(0, a), pmf.length - 1];
}

/** Szansa wyniku co najmniej `dist` od oczekiwanej (w którąkolwiek stronę), decyzja po rekordzie. */
export function tailBeyond(N: number, p: number, dist: number): number {
  const e = N * p;
  return binomialCdf(Math.floor(e - dist + 1e-9), N, p) + binomialSf(Math.ceil(e + dist - 1e-9) - 1, N, p);
}

/** Pas po użytkownikach dla dnia Stacji (rachunek dokładny, raz na moduł). */
export const USER_BAND: [number, number] = pmfBand(userCountPmf(USER_GROUPS, RATE));
/** Pas po sesjach dla dnia Stacji. */
export const SESSION_BAND: [number, number] = sessionBand(N_SESSIONS, RATE);

/** Zadanie 2: każdy użytkownik ma dokładnie tyle sesji (inny świat niż krok 7, ta sama liczba sesji dnia). */
export const Z2_SESSIONS = 5;
export const Z2_GROUPS: readonly UserGroup[] = [{ users: N_SESSIONS / Z2_SESSIONS, sessions: Z2_SESSIONS }];
/** Zadanie 2: pas 95% (rachunek dokładny: 5 × pas liczby wylosowanych użytkowników) — 405–600. */
export const Z2_BAND: [number, number] = pmfBand(userCountPmf(Z2_GROUPS, RATE));

// ───────────────────────────── pomocniki ─────────────────────────────

/** Wartość zaokrąglona do d miejsc — liczba „z ekranu”, żeby rachunki z pokazanych liczb się zgadzały. */
export const shown = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

/** Pas z symulacji: te same kwantyle co pmfBand, liczone z posortowanych wyników. */
export function simBand(values: ArrayLike<number>, level = LEVEL): [number, number] {
  const s = Array.from(values).sort((a, b) => a - b);
  const n = s.length;
  const at = (q: number): number => s[Math.min(n - 1, Math.max(0, Math.ceil(q * n - 1e-9) - 1))];
  return [at((1 - level) / 2), at((1 + level) / 2)];
}

/** Ile wartości leży w przedziale [lo, hi] (oba końce włącznie). */
export function countIn(values: ArrayLike<number>, lo: number, hi: number): number {
  let k = 0;
  for (let i = 0; i < values.length; i++) if (values[i] >= lo && values[i] <= hi) k++;
  return k;
}

/** Ile wartości leży co najmniej `dist` od `center` (w którąkolwiek stronę). */
export function countBeyond(values: ArrayLike<number>, center: number, dist: number): number {
  let k = 0;
  for (let i = 0; i < values.length; i++) if (Math.abs(values[i] - center) >= dist - 1e-9) k++;
  return k;
}

/** Liczby w koszykach osi (koszyk k: od lo + k × bin do lo + (k + 1) × bin, bez prawego końca) i ile poza osią. */
export function binCounts(values: ArrayLike<number>, count: number, axis: [number, number] = AXIS, bin = BIN): { counts: Uint32Array; outside: number } {
  const bins = Math.round((axis[1] - axis[0]) / bin);
  const counts = new Uint32Array(bins);
  let outside = 0;
  const n = Math.min(count, values.length);
  for (let i = 0; i < n; i++) {
    const k = Math.floor((values[i] - axis[0]) / bin);
    if (k < 0 || k >= bins) outside++;
    else counts[k]++;
  }
  return { counts, outside };
}

// ───────────────────────────── pułapki i zadania (stałe treści) ─────────────────────────────

/** Pułapka 1: tyle kolejnych dni zdrowego samplera. */
export const TRAP1_DAYS = 30;
/** Pułapka 2: udział grupy testowej nowego buildu (wybieranej skrótem użytkownika). */
export const TRAP2_TEST_SHARE = 0.2;
export const TRAP2_OTHER_SALT = 7331;
/** Pułapka 3: starzy użytkownicy mają numery 1…OLD, nowi — od NEW_FROM co NEW_STEP. Reguła: numer % MOD < CUT. */
export const TRAP3 = { old: 1600, newUsers: 400, newFrom: 1_000_000, newStep: 10, mod: 100, cut: 5 };
/** Zadanie 4: sampler 2% na 40 000 sesjach, trzy rozrzuty. */
export const Z4 = { N: 40_000, p: 0.02, k: 3, tol: 2 };
/** Zadanie 1(b): tolerancja rozrzutu. */
export const Z1_SD_TOL = 0.2;
/** Zadanie 3: liczba nagrań do ręcznego oznaczenia, szansa zrzutu pamięci, okres powrotów. */
export const Z3 = { recordings: 300, dumpRate: 0.01, posMs: 100 };
/** Ściąga: sól w kodzie i ziarno. */
export const CODE_SEED = 2026;
