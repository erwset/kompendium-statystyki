/**
 * Lekcja 5.21 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * „Dzień Stacji” (czesc-5.md): 10 000 sesji od 2 000 graczy (800 × 1, 500 × 3, 400 × 6, 200 × 12, 100 × 29 sesji),
 * po 63 zdarzenia na sesję = 630 000 zdarzeń, w tym 3 000 błędów i 40 nieudanych teleportów; długość sesji
 * logarytmiczno-normalna (mediana 12 min, σ 0,9). Wspólnej funkcji dnia nie ma jeszcze w src/world (życzenie),
 * więc dzień jest budowany tu — RAZ, z własnego ziarna POP_SEED (nie zależy od ziarna lekcji). Gracze są
 * przypisani do sesji w potasowanej kolejności (tabela zapisana czasem, nie graczami).
 *
 * Wierszy zdarzeń nie tworzymy: każda sesja ma liczniki (63 zdarzenia, w tym e błędów i t teleportów).
 * Podpróbka zdarzeń = ile zdarzeń każdej sesji trafiło (k) i ile z nich to błędy / teleporty
 * (losowanie bez zwracania wewnątrz sesji). Z ziarna lekcji pochodzą tylko konkretne podpróbki.
 *
 * Metody (tabela zdarzeń i tabela sesji próbkowane TĄ SAMĄ metodą, ale osobno — jak w zapytaniu kolegi):
 *   rand        — WHERE RAND() < p: każdy wiersz osobno (k ~ dwumianowy(63, p));
 *   order       — ORDER BY RAND() LIMIT n: dokładnie n = p × liczba wierszy, bez zwracania;
 *   tablesample — TABLESAMPLE SYSTEM: bloki kolejnych sesji (założenie modelu: blok = ok. 33 sesje), każdy z szansą p;
 *   hash        — skrót klucza (sesja / gracz / zdarzenie) z solą: bez losowania, ten sam przy każdym uruchomieniu.
 *     Klucz „zdarzenie” w tabeli sesji nie istnieje — tam decyduje skrót sesji (złączenie się wtedy rozjeżdża).
 */
import { normalQuantile } from '../../stats/dist';
import { hashBucket } from '../../stats/generators';
import { Rng, streamSeed } from '../../stats/rng';
import { sampleBinomial } from '../../stats/dist';
import { categoryVanishChance } from '../../stats/sampling';
import { DEFAULT_BEFORE_AFTER, HARDWARE_SHARES, drawSessionDurations } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

export const USER_GROUPS: ReadonlyArray<{ users: number; sessions: number }> = [
  { users: 800, sessions: 1 },
  { users: 500, sessions: 3 },
  { users: 400, sessions: 6 },
  { users: 200, sessions: 12 },
  { users: 100, sessions: 29 },
];
export const N_USERS = USER_GROUPS.reduce((a, g) => a + g.users, 0);
export const N_SESSIONS = USER_GROUPS.reduce((a, g) => a + g.users * g.sessions, 0);
export const EVENTS_PER_SESSION = 63;
export const N_EVENTS = N_SESSIONS * EVENTS_PER_SESSION;
export const N_ERRORS = 3000;
export const N_TELEPORT = 40;
export const ERROR_SHARE = N_ERRORS / N_EVENTS;
/** Miesiąc (pytanie lekcji): 30 dni. */
export const DAYS_MONTH = 30;
export const MEDIAN_MIN = DEFAULT_BEFORE_AFTER.durationMedianMin;
export const SIGMA = DEFAULT_BEFORE_AFTER.durationSigma;

/** Szansa podpróbki w krokach (1%) i liczba wierszy z ORDER BY RAND() LIMIT. */
export const RATE = 0.01;
export const limitFor = (rows: number, rate: number): number => Math.round(rows * rate);

/** Ziarno dnia (dobrane: najdłuższa sesja w tabeli bliska typowej, 370 min — test „przebieg domyślny”). */
export const POP_SEED = 11;
/** Sól skrótu i przesunięcia identyfikatorów (sesja, gracz i zdarzenie nie dzielą skrótu). */
export const SALT = 2111;
export const BUCKETS = 10_000;
const SESSION_ID0 = 100_000;
const EVENT_ID0 = 1_000_000;

/** Bloki TABLESAMPLE (założenie modelu lekcji): tabela klatek dnia, 30 mln wierszy, blok 100 000 wierszy. */
export const FRAMES_PER_SESSION = 3000;
export const N_FRAMES = N_SESSIONS * FRAMES_PER_SESSION;
export const BLOCK_ROWS = 100_000;
export const BLOCK_SESSIONS = BLOCK_ROWS / FRAMES_PER_SESSION; // 33⅓
export const N_BLOCKS = N_FRAMES / BLOCK_ROWS; // 300
/** Krok 7: TABLESAMPLE SYSTEM (10 PERCENT) na tabeli klatek. */
export const BLOCK_RATE = 0.1;
/** Średni czas klatki sesji w Arenie, standaryzowany w klasach sprzętu (czesc-5.md): średnie i odchylenia. */
export const CLASS_MEAN: readonly number[] = [25, 20, 16];
export const CLASS_SD: readonly number[] = [8, 3, 1.5];
const ARENA_MEAN = HARDWARE_SHARES.reduce((a, w, i) => a + w * CLASS_MEAN[i], 0);
/** Odchylenie średnich czasów klatki między sesjami = pierwiastek z sumy udział × (odchylenie² + (średnia klasy − średnia)²). */
export const SD_SESSION = Math.sqrt(HARDWARE_SHARES.reduce((a, w, i) => a + w * (CLASS_SD[i] ** 2 + (CLASS_MEAN[i] - ARENA_MEAN) ** 2), 0));

/** Ziarno domyślne lekcji (kryteria: test „przebieg domyślny”). */
export const LESSON_SEED = 24;
export const STREAM_STEPS = 1;
export const STREAM_SANDBOX = 2;
export const STREAM_TRAP = 3;
export const STREAM_TASK = 4;

export const STEP_ORDER = ['przepisy', 'srednie', 'unikalni', 'maksima', 'rzadkie', 'zlaczenie', 'bloki', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dzień (raz, w pamięci modułu) ─────────────────────────────

export interface Population {
  /** Gracz każdej sesji (0 … 1 999). */
  userOf: Uint16Array;
  /** Liczba sesji każdego gracza. */
  userSessions: Uint8Array;
  durMin: Float64Array;
  /** Błędy i nieudane teleporty w każdej sesji (z 63 zdarzeń). */
  err: Uint8Array;
  tele: Uint8Array;
  meanDur: number;
  maxDur: number;
}

let POP: Population | null = null;

export function population(): Population {
  if (POP) return POP;
  const rng = new Rng(POP_SEED, 7);
  const userSessions = new Uint8Array(N_USERS);
  const order: number[] = [];
  let u = 0;
  for (const g of USER_GROUPS) for (let k = 0; k < g.users; k++, u++) {
    userSessions[u] = g.sessions;
    for (let j = 0; j < g.sessions; j++) order.push(u);
  }
  rng.shuffle(order);
  const userOf = Uint16Array.from(order);
  const durMin = drawSessionDurations(N_SESSIONS, rng, MEDIAN_MIN, SIGMA);
  const err = new Uint8Array(N_SESSIONS);
  const tele = new Uint8Array(N_SESSIONS);
  const taken = new Uint8Array(N_EVENTS);
  for (let c = 0; c < N_ERRORS + N_TELEPORT; ) {
    const e = rng.int(0, N_EVENTS - 1);
    if (taken[e]) continue;
    taken[e] = 1;
    const s = Math.floor(e / EVENTS_PER_SESSION);
    if (c < N_ERRORS) err[s]++;
    else tele[s]++;
    c++;
  }
  let sum = 0;
  let max = 0;
  for (const d of durMin) {
    sum += d;
    if (d > max) max = d;
  }
  POP = { userOf, userSessions, durMin, err, tele, meanDur: sum / N_SESSIONS, maxDur: max };
  return POP;
}

// ───────────────────────────── podpróbki ─────────────────────────────

export type MethodId = 'rand' | 'order' | 'tablesample' | 'hash';
export type KeyId = 'sesja' | 'gracz' | 'zdarzenie';
export const METHODS: readonly MethodId[] = ['rand', 'order', 'tablesample', 'hash'];

export interface DrawConfig {
  method: MethodId;
  rate: number;
  key: KeyId;
  /** Sesji w bloku (TABLESAMPLE). */
  blockSessions: number;
  salt: number;
}
export const DEFAULT_CONFIG: DrawConfig = { method: 'rand', rate: RATE, key: 'sesja', blockSessions: Math.round(BLOCK_SESSIONS), salt: SALT };

/** Wynik jednej podpróbki: same liczby (stan lekcji jest zwykłym obiektem). */
export interface Draw {
  method: MethodId;
  rate: number;
  key: KeyId;
  /** Sesje, z których choć jedno zdarzenie trafiło do podpróbki zdarzeń: pary [początek, długość] kolejnych sesji. */
  runs: number[];
  /** Ile bloków wzięło TABLESAMPLE w tabeli zdarzeń (0 dla innych metod). */
  blocks: number;
  /** Podpróbka zdarzeń: wiersze, błędy, nieudane teleporty, unikalni gracze. */
  events: number;
  errors: number;
  teleports: number;
  users: number;
  /** Podpróbka sesji: liczba, średnia i najdłuższa długość (null — pusta). */
  sessions: number;
  meanDur: number | null;
  maxDur: number | null;
  /** Zdarzenia, które przetrwały złączenie podpróbki sesji z podpróbką zdarzeń. */
  joined: number;
  /** Wiersze tabeli zdarzeń, które zapytanie musi przeczytać. */
  rowsRead: number;
}

/** Liczba bloków przy danej liczbie sesji w bloku i granice bloku b (sesje od…do−1). */
export const blockCount = (blockSessions: number): number => Math.max(1, Math.round(N_SESSIONS / blockSessions));
const blockStart = (b: number, blocks: number): number => Math.floor((b * N_SESSIONS) / blocks);

const threshold = (rate: number): number => Math.round(rate * BUCKETS);
export const inHash = (id: number, rate: number, salt: number): boolean => hashBucket(id, BUCKETS, salt) < threshold(rate);
export const sessionInHash = (s: number, rate: number, salt: number): boolean => inHash(SESSION_ID0 + s, rate, salt);
export const userInHash = (u: number, rate: number, salt: number): boolean => inHash(u, rate, salt);

let EVENT_BUCKETS: { salt: number; b: Uint16Array } | null = null;
function eventBuckets(salt: number): Uint16Array {
  if (EVENT_BUCKETS && EVENT_BUCKETS.salt === salt) return EVENT_BUCKETS.b;
  const b = new Uint16Array(N_EVENTS);
  for (let e = 0; e < N_EVENTS; e++) b[e] = hashBucket(EVENT_ID0 + e, BUCKETS, salt);
  EVENT_BUCKETS = { salt, b };
  return b;
}

/** Wybór k zdarzeń z 63 sesji bez zwracania: ile z nich to błędy i teleporty. */
function pickKinds(k: number, e: number, t: number, rng: Rng): [number, number] {
  if (k >= EVENTS_PER_SESSION) return [e, t];
  if (e + t === 0 || k === 0) return [0, 0];
  let left = EVENTS_PER_SESSION;
  let re = e;
  let rt = t;
  for (let j = 0; j < k; j++, left--) {
    const x = rng.float() * left;
    if (x < re) re--;
    else if (x < re + rt) rt--;
  }
  return [e - re, t - rt];
}

/** Losowe bloki: zaznacza sesje wszystkich wylosowanych bloków; zwraca liczbę bloków. */
function pickBlocks(mark: Uint8Array, rate: number, blockSessions: number, rng: Rng): number {
  const blocks = blockCount(blockSessions);
  let taken = 0;
  for (let b = 0; b < blocks; b++) {
    if (rng.float() >= rate) continue;
    taken++;
    for (let s = blockStart(b, blocks); s < blockStart(b + 1, blocks); s++) mark[s] = 1;
  }
  return taken;
}

/** Dokładnie n różnych numerów z 0 … N − 1 (ORDER BY RAND() LIMIT n): znaczniki. */
function pickExactly(N: number, n: number, rng: Rng): Uint8Array {
  const mark = new Uint8Array(N);
  if (n * 2 > N) {
    mark.fill(1);
    for (let c = 0; c < N - n; ) {
      const i = rng.int(0, N - 1);
      if (mark[i]) { mark[i] = 0; c++; }
    }
    return mark;
  }
  for (let c = 0; c < n; ) {
    const i = rng.int(0, N - 1);
    if (!mark[i]) { mark[i] = 1; c++; }
  }
  return mark;
}

/**
 * Jedna podpróbka obu tabel. `rng` służy metodom losowym (dwa niezależne generatory potomne: zdarzenia, sesje).
 * `fastEventHash` — klucz „zdarzenie” z nową solą liczony dwumianowo (to ten sam rozkład, a 630 000 skrótów
 * na każde powtórzenie byłoby za wolne); używane tylko w powtórzeniach piaskownicy.
 */
export function drawSubsample(cfg: DrawConfig, rng: Rng, fastEventHash = false): Draw {
  const pop = population();
  const { method, rate, key, salt } = cfg;
  const rEv = rng.fork(1);
  const rSes = rng.fork(2);
  const k = new Uint8Array(N_SESSIONS);
  let errors = 0;
  let teleports = 0;
  let blocks = 0;
  const addWhole = (s: number): void => {
    k[s] = EVENTS_PER_SESSION;
    errors += pop.err[s];
    teleports += pop.tele[s];
  };
  // ── tabela zdarzeń
  if (method === 'rand' || (method === 'hash' && key === 'zdarzenie' && fastEventHash)) {
    for (let s = 0; s < N_SESSIONS; s++) {
      const n = sampleBinomial(rEv, EVENTS_PER_SESSION, rate);
      k[s] = n;
      const [e, t] = pickKinds(n, pop.err[s], pop.tele[s], rEv);
      errors += e;
      teleports += t;
    }
  } else if (method === 'order') {
    const mark = pickExactly(N_EVENTS, limitFor(N_EVENTS, rate), rEv);
    for (let s = 0; s < N_SESSIONS; s++) {
      const base = s * EVENTS_PER_SESSION;
      for (let j = 0; j < EVENTS_PER_SESSION; j++) {
        if (!mark[base + j]) continue;
        k[s]++;
        if (j < pop.err[s]) errors++;
        else if (j < pop.err[s] + pop.tele[s]) teleports++;
      }
    }
  } else if (method === 'tablesample') {
    const mark = new Uint8Array(N_SESSIONS);
    blocks = pickBlocks(mark, rate, cfg.blockSessions, rEv);
    for (let s = 0; s < N_SESSIONS; s++) if (mark[s]) addWhole(s);
  } else if (key === 'sesja') {
    for (let s = 0; s < N_SESSIONS; s++) if (sessionInHash(s, rate, salt)) addWhole(s);
  } else if (key === 'gracz') {
    for (let s = 0; s < N_SESSIONS; s++) if (userInHash(pop.userOf[s], rate, salt)) addWhole(s);
  } else {
    const b = eventBuckets(salt);
    const th = threshold(rate);
    for (let s = 0; s < N_SESSIONS; s++) {
      const base = s * EVENTS_PER_SESSION;
      for (let j = 0; j < EVENTS_PER_SESSION; j++) {
        if (b[base + j] >= th) continue;
        k[s]++;
        if (j < pop.err[s]) errors++;
        else if (j < pop.err[s] + pop.tele[s]) teleports++;
      }
    }
  }
  // ── tabela sesji
  let inS: Uint8Array;
  if (method === 'rand') {
    inS = new Uint8Array(N_SESSIONS);
    for (let s = 0; s < N_SESSIONS; s++) if (rSes.float() < rate) inS[s] = 1;
  } else if (method === 'order') {
    inS = pickExactly(N_SESSIONS, limitFor(N_SESSIONS, rate), rSes);
  } else if (method === 'tablesample') {
    inS = new Uint8Array(N_SESSIONS);
    pickBlocks(inS, rate, cfg.blockSessions, rSes);
  } else {
    inS = new Uint8Array(N_SESSIONS);
    for (let s = 0; s < N_SESSIONS; s++) {
      const ok = key === 'gracz' ? userInHash(pop.userOf[s], rate, salt) : sessionInHash(s, rate, salt);
      if (ok) inS[s] = 1;
    }
  }
  // ── podsumowanie
  const seenUser = new Uint8Array(N_USERS);
  let events = 0;
  let users = 0;
  let sessions = 0;
  let sumDur = 0;
  let maxDur = -Infinity;
  let joined = 0;
  const runs: number[] = [];
  for (let s = 0; s < N_SESSIONS; s++) {
    if (k[s] > 0) {
      events += k[s];
      const u = pop.userOf[s];
      if (!seenUser[u]) { seenUser[u] = 1; users++; }
      if (runs.length > 0 && runs[runs.length - 2] + runs[runs.length - 1] === s) runs[runs.length - 1]++;
      else runs.push(s, 1);
    }
    if (inS[s]) {
      sessions++;
      sumDur += pop.durMin[s];
      if (pop.durMin[s] > maxDur) maxDur = pop.durMin[s];
      joined += k[s];
    }
  }
  const rowsRead = method === 'tablesample' ? events : N_EVENTS;
  return {
    method, rate, key, runs, blocks, events, errors, teleports, users, sessions,
    meanDur: sessions > 0 ? sumDur / sessions : null,
    maxDur: sessions > 0 ? maxDur : null,
    joined, rowsRead,
  };
}

// ───────────────────────────── sześć metryk ─────────────────────────────

export type MetricId = 'srednia' | 'odsetek' | 'unikalni' | 'maksimum' | 'rzadka' | 'zlaczenie';
export const METRICS: readonly MetricId[] = ['srednia', 'odsetek', 'unikalni', 'maksimum', 'rzadka', 'zlaczenie'];

/** Wartość metryki na pełnej tabeli. */
export function fullValue(m: MetricId): number {
  const pop = population();
  switch (m) {
    case 'srednia': return pop.meanDur;
    case 'odsetek': return ERROR_SHARE;
    case 'unikalni': return N_USERS;
    case 'maksimum': return pop.maxDur;
    case 'rzadka': return N_TELEPORT;
    case 'zlaczenie': return EVENTS_PER_SESSION;
  }
}

/** Wartość metryki z podpróbki — tak, jak liczy ją kolega (liczby podzielone przez szansę); null — nie da się policzyć. */
export function subValue(m: MetricId, d: Draw): number | null {
  switch (m) {
    case 'srednia': return d.meanDur;
    case 'odsetek': return d.events > 0 ? d.errors / d.events : null;
    case 'unikalni': return d.users / d.rate;
    case 'maksimum': return d.maxDur;
    case 'rzadka': return d.teleports / d.rate;
    case 'zlaczenie': return d.sessions > 0 ? d.joined / d.sessions : null;
  }
}

/** Stosunek podpróbka / pełna (null, gdy podpróbka nic nie daje). */
export function ratioOf(m: MetricId, d: Draw): number | null {
  const v = subValue(m, d);
  return v === null ? null : v / fullValue(m);
}

// ───────────────────────────── kotwice bez losowania ─────────────────────────────

/** Szansa, że gracz z s sesjami jest widoczny w podpróbce zdarzeń: 1 − (1 − szansa) do potęgi (63 × s). */
export const visibleChance = (sessions: number, rate: number = RATE): number => 1 - (1 - rate) ** (EVENTS_PER_SESSION * sessions);
/** Oczekiwana liczba widocznych graczy. */
export const expectedUsers = (rate: number = RATE): number => USER_GROUPS.reduce((a, g) => a + g.users * visibleChance(g.sessions, rate), 0);
/** Szansa, że wszystkie nieudane teleporty znikną z podpróbki. */
export const teleportVanish = (rate: number = RATE): number => categoryVanishChance(N_TELEPORT, rate);
/** Oczekiwana liczba zdarzeń po złączeniu osobnych podpróbek: zdarzenia × szansa₁ × szansa₂. */
export const expectedJoin = (rateA: number = RATE, rateB: number = RATE): number => N_EVENTS * rateA * rateB;
/** Typowa (mediana) najdłuższa z n sesji: kwantyl rzędu 0,5 do potęgi (1 / n) rozkładu długości. */
export const typicalMax = (n: number): number => MEDIAN_MIN * Math.exp(SIGMA * normalQuantile(0.5 ** (1 / n)));
/** Rozrzut odsetka błędów w podpróbce: pierwiastek z (odsetek × (1 − odsetek) / liczba zdarzeń). */
export const shareSpread = (rate: number = RATE): number => Math.sqrt((ERROR_SHARE * (1 - ERROR_SHARE)) / (N_EVENTS * rate));
/** Błąd średniego czasu klatki: z bloków (sesji) i — błędnie — z wierszy. */
export const blockSessionsTaken = (rate: number = BLOCK_RATE): number => N_SESSIONS * rate;
export const blockError = (rate: number = BLOCK_RATE): number => (SD_SESSION / Math.sqrt(blockSessionsTaken(rate))) * Math.sqrt(1 - rate);
export const rowError = (rate: number = BLOCK_RATE): number => SD_SESSION / Math.sqrt(N_FRAMES * rate);

// ───────────────────────────── generatory i oceny predykcji ─────────────────────────────

/** Generator podpróbki danej metody: ten sam w krokach, piaskownicy i pułapkach (te same dane przy tych samych ustawieniach). */
export const methodRng = (seed: number, method: MethodId, run = 0): Rng => new Rng(streamSeed(seed, 100 + METHODS.indexOf(method) + 10 * run));
/** Sesje tabeli zdarzeń w bloku na scenie (TABLESAMPLE): całkowita liczba najbliższa modelowi 33⅓. */
export const TABLE_BLOCK_SESSIONS = Math.round(BLOCK_SESSIONS);

type Verdict = 'trafione' | 'blisko' | 'daleko';
/** Unikalni × 100: nazwana pomyłka — „ok. 2 000” (prawdziwa liczba graczy). */
export function usersVerdict(g: number, truth: number): Verdict {
  const typ = expectedUsers() / RATE;
  if (Math.abs(g - truth) <= 10_000 || Math.abs(g - typ) <= 10_000) return 'trafione';
  if (g <= 3 * N_USERS) return 'daleko';
  return Math.abs(g - truth) <= 40_000 ? 'blisko' : 'daleko';
}
/** Złączenie: nazwana pomyłka — 6 300 (jakby zdarzenia szły za sesjami). */
export function joinVerdict(g: number, truth: number): Verdict {
  const typ = expectedJoin();
  if (Math.abs(g - truth) <= 15 || Math.abs(g - typ) <= 15) return 'trafione';
  if (g >= 1000) return 'daleko';
  return g > 15 && g <= 5 * typ ? 'blisko' : 'daleko';
}
/** Najdłuższa sesja z 1% sesji: nazwana pomyłka — maksimum pełnych danych. */
export function maxVerdict(g: number, truth: number): Verdict {
  const typ = typicalMax(N_SESSIONS * RATE);
  if (Math.abs(g - truth) <= Math.max(20, 0.15 * truth) || Math.abs(g - typ) <= 20) return 'trafione';
  if (g >= 0.75 * population().maxDur) return 'daleko';
  return Math.abs(g - truth) <= 0.5 * truth ? 'blisko' : 'daleko';
}
