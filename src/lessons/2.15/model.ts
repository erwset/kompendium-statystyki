/**
 * Lekcja 2.15 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Cztery panele, cztery „dziwne” wyniki z jednego tygodnia telemetrii:
 *   (a) kolizje identyfikatorów — liczymy pary, nie sesje (paradoks urodzin),
 *   (b) minigra ze skrzyniami w Arenie — gra, która wie, gdzie jest nagroda (Monty Hall),
 *   (c) ankieta w losowej chwili — losowa chwila waży sesje długością (paradoks inspekcji),
 *   (d) zgłoszenia „przycięcie lub awaria” — filtr tworzy pozorną zależność (paradoks Berksona).
 *
 * Od ziarna zależą tylko: identyfikatory w (a), rundy w (b), chwile i długości sesji w (c) oraz to,
 * które sesje (d) trafiają na które klocki. Liczby kontrolne (0,503, 2 850, 2/3, 65 min, 10% / 100%)
 * liczymy tu wprost, bez losowania.
 */
import { normalCdf, probAtLeastOnce } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import type { Env } from '../../engine/types';
import { DEFAULT_TELEMETRY, countOnes, drawFlags, generateTelemetry, lengthBiasedMean, telemetryTruth } from '../../world';

// ───────────────────────────── strumienie i kroki ─────────────────────────────

/** Strumień świata kroków; panele dostają niezależnych potomków (fork). */
export const STREAM_MAIN = 0;
export const STREAM_SANDBOX = 100;
export const STREAM_TRAP = 200;
export const STREAM_TASK = 300;

/**
 * Potomkowie strumienia kroków w stałej kolejności: (a) identyfikatory, (b) rundy, (c) chwile przykładu,
 * sesje świata, chwile świata, (d) flagi. Setup lekcji i pułapka 2 biorą stąd te same sesje świata.
 */
export function mainStreams(env: Env): { rA: Rng; rB: Rng; rC: Rng; rW: Rng; rM: Rng; rD: Rng } {
  const r = env.rng(STREAM_MAIN);
  const rA = r.fork();
  const rB = r.fork();
  const rC = r.fork();
  const rW = r.fork();
  const rM = r.fork();
  const rD = r.fork();
  return { rA, rB, rC, rW, rM, rD };
}

export const STEP_ORDER = ['kolizje-typ', 'pary', 'skrzynie-typ', 'gra-wie', 'chwila', 'zgloszenia', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ═════════════════════════════ (a) kolizje ═════════════════════════════

/** Krótki identyfikator sesji: 12 bitów = 3 znaki szesnastkowe. */
export const ID_BITS = 12;
export const valuesOf = (bits: number): number => 2 ** bits;
export const ID_N = valuesOf(ID_BITS);
/** Siatka pól: bok × bok = liczba wartości. */
export const GRID_SIDE = Math.round(Math.sqrt(ID_N));
/** Do 16 bitów liczymy iloczyn dokładnie; wyżej przybliżeniem 1 − e^(−pary / N). */
export const EXACT_MAX_BITS = 16;
/** Druga skala z lekcji: 16 bitów. */
export const BITS_16 = 16;
/** Skala telemetrii z pytania (a): 32-bitowe ziarno, 100 000 sesji dziennie. */
export const SEED_BITS = 32;
export const DAILY_SESSIONS = 100_000;

/** Liczba par z n przypadków: n × (n − 1) / 2. */
export const pairsOf = (n: number): number => (n * (n - 1)) / 2;

/** Szansa braku kolizji dokładnie: (1 − 0/N) × (1 − 1/N) × … × (1 − (n − 1)/N). */
export function noCollisionExact(n: number, N: number): number {
  let p = 1;
  for (let k = 0; k < n && p > 0; k++) p *= Math.max(0, 1 - k / N);
  return p;
}

/** Szansa co najmniej jednej kolizji: dokładnie do 16 bitów, wyżej przybliżenie 1 − e^(−pary / N). */
export function collisionChance(n: number, N: number): number {
  if (N <= valuesOf(EXACT_MAX_BITS)) return 1 - noCollisionExact(n, N);
  return -Math.expm1(-pairsOf(n) / N);
}

/** Szansa, że któraś z pozostałych n − 1 sesji trafi w identyfikator JEDNEJ konkretnej sesji. */
export const mineChance = (n: number, N: number): number => (n <= 1 ? 0 : probAtLeastOnce(1 / N, n - 1));

/** Najmniejsza liczba sesji, przy której szansa kolizji przekracza 50%. */
export function halfPoint(N: number): number {
  if (N > valuesOf(EXACT_MAX_BITS)) {
    // 1 − e^(−n(n−1)/(2N)) > 1/2  ⇔  n(n−1) > 2N ln 2
    let n = Math.floor(Math.sqrt(2 * N * Math.LN2));
    while (n * (n - 1) <= 2 * N * Math.LN2) n++;
    return n;
  }
  let p = 1;
  for (let n = 1; ; n++) {
    p *= 1 - (n - 1) / N;
    if (1 - p > 0.5) return n;
  }
}

/** Ile sesji spada na siatkę w krokach 1–2 (najmniejsze n powyżej 50%). */
export const A_N = halfPoint(ID_N);
/** Liczby kontrolne z rachunku. */
export const A_CHECK: readonly number[] = [30, 50, A_N, 100, 150];
export const HALF_16 = halfPoint(valuesOf(BITS_16));
/** Typowa błędna odpowiedź: połowa wartości. */
export const A_NAIVE = ID_N / 2;
/** Predykcja kroku 1: trafione, gdy typ różni się od wyniku najwyżej tyle razy; blisko — najwyżej tyle. */
export const A_GUESS = { hit: 1.3, near: 3 };

/** Identyfikatory n sesji, losowane jednostajnie z 2^bits wartości. */
export function drawIds(n: number, bits: number, rng: Rng): Uint32Array {
  const out = new Uint32Array(n);
  const shift = 32 - bits;
  for (let i = 0; i < n; i++) out[i] = shift > 0 ? rng.next() >>> shift : rng.next();
  return out;
}

export interface CollisionStats {
  /** Liczba par sesji z tym samym identyfikatorem. */
  pairs: number;
  /** Numer (od 1) pierwszej sesji, która trafiła w zajęte pole, albo null. */
  firstAt: number | null;
  /** 1 = sesja trafiła w pole zajęte już przez wcześniejszą sesję. */
  hit: Uint8Array;
}

/** Kolizje wśród pierwszych `upTo` identyfikatorów. */
export function collisionStats(ids: ArrayLike<number>, upTo: number = ids.length): CollisionStats {
  const seen = new Map<number, number>();
  const hit = new Uint8Array(upTo);
  let pairs = 0;
  let firstAt: number | null = null;
  for (let i = 0; i < upTo; i++) {
    const c = seen.get(ids[i]) ?? 0;
    if (c > 0) {
      hit[i] = 1;
      pairs += c;
      if (firstAt === null) firstAt = i + 1;
    }
    seen.set(ids[i], c + 1);
  }
  return { pairs, firstAt, hit };
}

/** Czy wśród n losowych identyfikatorów jest kolizja (symulacja z przerwaniem po pierwszej). */
export function simulateAnyCollision(n: number, bits: number, rng: Rng): boolean {
  const shift = 32 - bits;
  const draw = (): number => (shift > 0 ? rng.next() >>> shift : rng.next());
  if (bits <= 20) {
    const seen = new Uint8Array(valuesOf(bits));
    for (let i = 0; i < n; i++) {
      const v = draw();
      if (seen[v]) return true;
      seen[v] = 1;
    }
    return false;
  }
  const seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    const v = draw();
    if (seen.has(v)) return true;
    seen.add(v);
  }
  return false;
}

/**
 * Czy któraś z n − 1 pozostałych sesji trafiła w identyfikator pierwszej. Numer pierwszego trafienia ma
 * rozkład geometryczny o szansie 1 / N — losujemy go jedną liczbą (odwrotna dystrybuanta), zamiast
 * losować n − 1 identyfikatorów; to ten sam proces losowy.
 */
export function simulateMineHit(n: number, bits: number, rng: Rng): boolean {
  if (n <= 1) return false;
  const p = 1 / valuesOf(bits);
  const u = 1 - rng.float();
  const first = Math.ceil(Math.log(u) / Math.log1p(-p));
  return Math.max(1, first) <= n - 1;
}

// ═════════════════════════════ (b) skrzynie ═════════════════════════════

export const BOXES = 3;
export const ROUNDS = 30_000;
/** Połowa graczy zmienia wybór (losowo). */
export const SWITCH_SHARE = 0.5;
/** Zadanie 2: liczba rund i tolerancja trafienia (punkty procentowe). */
export const B_TASK_ROUNDS = 3_000;
export const B_TASK_HIT = 4;
export const B_TASK_NEAR = 10;
/** Piaskownica: skrzynie 3–10, rundy w jednej porcji. */
export const B_BOXES = { min: 3, max: 10 };
export const B_BATCH = 1_000;

/**
 * Rundy zapisane zwięźle (stan jest kopiowany i porównywany w testach): jedna liczba 16-bitowa na rundę,
 *   bity 0–3: skrzynia z nagrodą (0…k−1), 4–7: wybór gracza, 8–11: gdy gra otwiera losowo — która z k − 1
 *   pozostałych skrzyń zostaje zamknięta (0…k−2), bit 12: gracz zmienia wybór.
 */
export interface Rounds {
  /** Liczba skrzyń. */
  k: number;
  code: Uint16Array;
}

export const prizeOf = (r: Rounds, i: number): number => r.code[i] & 15;
export const pickOf = (r: Rounds, i: number): number => (r.code[i] >> 4) & 15;
export const leftOf = (r: Rounds, i: number): number => (r.code[i] >> 8) & 15;
export const switches = (r: Rounds, i: number): boolean => ((r.code[i] >> 12) & 1) === 1;
export const roundCount = (r: Rounds): number => r.code.length;

export function drawRounds(n: number, k: number, rng: Rng): Rounds {
  const code = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const prize = rng.int(0, k - 1);
    const pick = rng.int(0, k - 1);
    const sw = rng.bool(SWITCH_SHARE) ? 1 : 0;
    const left = rng.int(0, k - 2);
    code[i] = prize | (pick << 4) | (left << 8) | (sw << 12);
  }
  return { k, code };
}

/** Skrzynia, którą gra losowa zostawia zamkniętą (numer skrzyni, nie numer wśród pozostałych). */
export function leftBoxOf(r: Rounds, i: number): number {
  const pk = pickOf(r, i);
  const l = leftOf(r, i);
  return l >= pk ? l + 1 : l;
}

/**
 * Wynik rundy i. Gra, która wie: przy chybionym wyborze zostawia zamkniętą skrzynię z nagrodą, więc runda
 * jest zawsze ważna. Gra losowa: zostawia zamkniętą losową skrzynię spośród pozostałych; gdy nagroda była
 * wśród otwartych, runda jest unieważniona.
 */
export function roundOutcome(r: Rounds, i: number, random: boolean): { valid: boolean; win: boolean } {
  const pk = pickOf(r, i);
  const pz = prizeOf(r, i);
  const valid = !random || pk === pz || leftBoxOf(r, i) === pz;
  return { valid, win: switches(r, i) ? pk !== pz : pk === pz };
}

export interface RoundTally {
  stay: number;
  stayWin: number;
  sw: number;
  swWin: number;
  /** Rundy unieważnione (gra losowa odkryła nagrodę). */
  invalid: number;
  /** Ważne rundy, w których pierwszy wybór był chybiony (gałąź drzewa). */
  missed: number;
  /** Ważne rundy razem. */
  valid: number;
}

export function tallyRounds(r: Rounds, random: boolean, upTo: number = roundCount(r)): RoundTally {
  const t: RoundTally = { stay: 0, stayWin: 0, sw: 0, swWin: 0, invalid: 0, missed: 0, valid: 0 };
  for (let i = 0; i < upTo; i++) {
    const o = roundOutcome(r, i, random);
    if (!o.valid) {
      t.invalid++;
      continue;
    }
    t.valid++;
    if (pickOf(r, i) !== prizeOf(r, i)) t.missed++;
    if (switches(r, i)) {
      t.sw++;
      t.swWin += o.win ? 1 : 0;
    } else {
      t.stay++;
      t.stayWin += o.win ? 1 : 0;
    }
  }
  return t;
}

/** Szansa wygranej przy zmianie: gra wie → (k − 1) / k; gra losowa (ważne rundy) → 1/2. */
export const switchTheory = (k: number, random: boolean): number => (random ? 0.5 : (k - 1) / k);
export const stayTheory = (k: number, random: boolean): number => (random ? 0.5 : 1 / k);
/** Odsetek wygranych w grupie (NaN, gdy grupa pusta). */
export const share = (a: number, b: number): number => (b > 0 ? a / b : NaN);

// ═════════════════════════════ (c) losowa chwila ═════════════════════════════

/** Dokładny przykład: 9 sesji po 10 min i jedna 110 min, jedna za drugą. */
export const TOY = { short: 10, shortCount: 9, long: 110, longAt: 6 };
export const TOY_DUR: readonly number[] = Array.from({ length: TOY.shortCount + 1 }, (_, i) => (i === TOY.longAt ? TOY.long : TOY.short));
export const TOY_TOTAL = TOY_DUR.reduce((a, b) => a + b, 0);
export const TOY_SQUARES = TOY_DUR.reduce((a, d) => a + d * d, 0);
export const TOY_MEAN = TOY_TOTAL / TOY_DUR.length;
export const TOY_BIASED = TOY_SQUARES / TOY_TOTAL;
export const TOY_LONG_SHARE = TOY.long / TOY_TOTAL;
export const TOY_MOMENTS = 200;
/** Predykcja kroku 5 (minuty): trafione ±5, blisko ±20. */
export const C_GUESS = { hit: 5, near: 20 };

/** Świat: sesje z generateTelemetry (ustawienia domyślne) i losowe chwile ankiety. */
export const WORLD_SESSIONS = 2_000;
export const WORLD_MOMENTS = 200;
/** Próg „długiej” sesji (min) do zdania o udziale w czasie gry. */
export const LONG_MIN = 30;
/** Piaskownica: jedna klasa sprzętu (mediana klasy średniej), suwak rozrzutu logarytmów. */
export const SANDBOX_MEDIAN = DEFAULT_TELEMETRY.durationMedianMin[1];
export const SIGMA_SLIDER = { min: 0, max: 1.2, step: 0.1 };
export const SIGMA = DEFAULT_TELEMETRY.durationSigma;

/** Sumy narastające długości (koniec każdej sesji na osi czasu). */
export function cumulativeEnds(d: ArrayLike<number>): Float64Array {
  const out = new Float64Array(d.length);
  let acc = 0;
  for (let i = 0; i < d.length; i++) {
    acc += d[i];
    out[i] = acc;
  }
  return out;
}

/** Która sesja trwa w chwili t (pierwsza, której koniec leży za t). */
export function sessionAt(ends: ArrayLike<number>, t: number): number {
  let lo = 0;
  let hi = ends.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t < ends[mid]) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Losowe chwile na osi czasu 0…total (kolejność losowania zostaje — animacja wpuszcza je po kolei). */
export function drawMoments(total: number, count: number, rng: Rng): Float64Array {
  const out = new Float64Array(count);
  for (let k = 0; k < count; k++) out[k] = rng.float() * total;
  return out;
}

/** Długości sesji świata (min). */
export function drawDurations(rng: Rng, sigma: number = SIGMA, single = false): Float64Array {
  const cfg = single
    ? { sessions: WORLD_SESSIONS, durationSigma: sigma, durationMedianMin: [SANDBOX_MEDIAN, SANDBOX_MEDIAN, SANDBOX_MEDIAN] as [number, number, number] }
    : { sessions: WORLD_SESSIONS, durationSigma: sigma };
  return generateTelemetry(cfg, rng).durationMin;
}

export interface MomentTally {
  /** Liczba chwil w każdej sesji. */
  perSession: Uint32Array;
  /** Średnia długość sesji „złapanych” przez chwile. */
  caughtMean: number;
}

export function tallyMoments(d: ArrayLike<number>, moments: ArrayLike<number>, upTo: number = moments.length): MomentTally {
  const ends = cumulativeEnds(d);
  const perSession = new Uint32Array(d.length);
  let sum = 0;
  for (let k = 0; k < upTo; k++) {
    const i = sessionAt(ends, moments[k]);
    perSession[i]++;
    sum += d[i];
  }
  return { perSession, caughtMean: upTo > 0 ? sum / upTo : NaN };
}

export function plainMean(d: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < d.length; i++) s += d[i];
  return d.length > 0 ? s / d.length : NaN;
}

export { lengthBiasedMean };

/** Suma kwadratów i suma długości (składniki wzoru). */
export function sums(d: ArrayLike<number>): { total: number; squares: number } {
  let total = 0;
  let squares = 0;
  for (let i = 0; i < d.length; i++) {
    total += d[i];
    squares += d[i] * d[i];
  }
  return { total, squares };
}

/** Część sesji dłuższych niż próg i ich część czasu gry. */
export function longShare(d: ArrayLike<number>, threshold: number = LONG_MIN): { count: number; time: number } {
  let c = 0;
  let t = 0;
  let total = 0;
  for (let i = 0; i < d.length; i++) {
    total += d[i];
    if (d[i] > threshold) {
      c++;
      t += d[i];
    }
  }
  return { count: d.length > 0 ? c / d.length : NaN, time: total > 0 ? t / total : NaN };
}

/** Prawda o świecie (bez losowania, z ustawień generateTelemetry). */
export function worldTruth(sigma: number = SIGMA, single = false): { mean: number; biased: number; longCount: number; longTime: number } {
  const t = telemetryTruth(single ? { durationSigma: sigma, durationMedianMin: [SANDBOX_MEDIAN, SANDBOX_MEDIAN, SANDBOX_MEDIAN] } : { durationSigma: sigma });
  const s = t.hardwareShares;
  const m = t.durationMedianMin;
  let mean = 0;
  let second = 0;
  let longCount = 0;
  let longTime = 0;
  for (let h = 0; h < 3; h++) {
    const mh = m[h] * Math.exp((sigma * sigma) / 2);
    mean += s[h] * mh;
    second += s[h] * m[h] * m[h] * Math.exp(2 * sigma * sigma);
    if (sigma > 0) {
      const z = (Math.log(LONG_MIN) - Math.log(m[h])) / sigma;
      longCount += s[h] * (1 - normalCdf(z));
      longTime += s[h] * mh * (1 - normalCdf(z - sigma));
    } else if (m[h] > LONG_MIN) {
      longCount += s[h];
      longTime += s[h] * mh;
    }
  }
  return { mean, biased: second / mean, longCount, longTime: longTime / mean };
}

// ═════════════════════════════ (d) zgłoszenia ═════════════════════════════

export const BERK = { sessions: 10_000, clip: 0.3, crash: 0.1 };
export const SQ_SIDE = Math.round(Math.sqrt(BERK.sessions));
/** Pas przycięć: pełne kolumny z lewej; awarie: górne rzędy w każdej kolumnie (10% w każdym pasie). */
export const CLIP_COLS = Math.round(SQ_SIDE * BERK.clip);
export const CRASH_ROWS = Math.round(SQ_SIDE * BERK.crash);
/** Filtr miękki ze specyfikacji: jedna wada — szansa 0,5; żadna — 0,02 (obie wady — zawsze). */
export const SOFT = { one: 0.5, none: 0.02 };
export const D_ONE = { min: 0, max: 1, step: 0.05 };
export const D_NONE = { min: 0, max: 0.1, step: 0.01 };
/** Przykład wyjątku w piaskownicy (d): szansa bez wad = kwadrat szansy dla jednej wady → filtr zachowuje niezależność wad. */
export const D_EXAMPLE_ONE = 0.2;

/** Kategoria sesji: 0 — bez wad, 1 — tylko awaria, 2 — tylko przycięcie, 3 — obie. */
export type Cat = 0 | 1 | 2 | 3;
export const catOf = (clip: number, crash: number): Cat => (clip * 2 + crash) as Cat;

/** Flagi sesji zapisane jako kategoria (0 — bez wad, 1 — tylko awaria, 2 — tylko przycięcie, 3 — obie). */
export interface BerkFlags {
  cat: Uint8Array;
}

export const hasClip = (f: BerkFlags, i: number): number => f.cat[i] >> 1;
export const hasCrash = (f: BerkFlags, i: number): number => f.cat[i] & 1;

/** 10 000 sesji w trybie dokładnym: przycięcie 30%, awaria 10% w obu grupach (niezależnie). */
export function drawBerk(rng: Rng): BerkFlags {
  const r1 = rng.fork(1);
  const r2 = rng.fork(2);
  const clip = drawFlags('exact', new Uint8Array(BERK.sessions), [BERK.clip], r1);
  const crash = drawFlags('exact', clip, [BERK.crash, BERK.crash], r2);
  const cat = new Uint8Array(clip.length);
  for (let i = 0; i < cat.length; i++) cat[i] = catOf(clip[i], crash[i]);
  return { cat };
}

export const categories = (f: BerkFlags): Uint8Array => f.cat;

/** Szanse zgłoszenia według kategorii [bez wad, tylko awaria, tylko przycięcie, obie]. */
export const reportChances = (one: number, none: number): [number, number, number, number] => [none, one, one, 1];

/** Które sesje trafiają do zgłoszeń (tryb dokładny: liczby całkowite, losowe jest tylko KTÓRE). */
export function drawReports(f: BerkFlags, one: number, none: number, rng: Rng): Uint8Array {
  return drawFlags('exact', f.cat, reportChances(one, none), rng);
}

/** Tabela 2×2 przycięcie × awaria wśród sesji z maską (bez maski — wszystkie). */
export interface Cross {
  clipCrash: number;
  clipOk: number;
  freeCrash: number;
  freeOk: number;
}

export function cross(f: BerkFlags, mask?: ArrayLike<number>): Cross {
  const by = [0, 0, 0, 0];
  for (let i = 0; i < f.cat.length; i++) if (!mask || mask[i]) by[f.cat[i]]++;
  return { clipCrash: by[3], clipOk: by[2], freeCrash: by[1], freeOk: by[0] };
}

export const clipTotal = (c: Cross): number => c.clipCrash + c.clipOk;
export const freeTotal = (c: Cross): number => c.freeCrash + c.freeOk;
export const crossTotal = (c: Cross): number => clipTotal(c) + freeTotal(c);

/** Maska twardego filtra „przycięcie lub awaria”. */
export function orMask(f: BerkFlags): Uint8Array {
  const out = new Uint8Array(f.cat.length);
  for (let i = 0; i < out.length; i++) out[i] = f.cat[i] > 0 ? 1 : 0;
  return out;
}

export { countOnes };

// ═════════════════════════════ zadania ═════════════════════════════

/** Zadanie 3: 6 sesji po 5 min i 2 po 35 min. */
export const Z3 = { short: 5, shortCount: 6, long: 35, longCount: 2 };
export const Z3_TOTAL = Z3.short * Z3.shortCount + Z3.long * Z3.longCount;
export const Z3_SQUARES = Z3.short * Z3.short * Z3.shortCount + Z3.long * Z3.long * Z3.longCount;
export const Z3_ANSWER = Z3_SQUARES / Z3_TOTAL;
export const Z3_MEAN = Z3_TOTAL / (Z3.shortCount + Z3.longCount);

/** Zadanie 1: odpowiedź i typowe pomyłki. */
export const Z1_PAIRS = pairsOf(DAILY_SESSIONS);
export const Z1_ANSWER = Z1_PAIRS / valuesOf(SEED_BITS);

/** Zadanie 4: liczby ze scenariuszy (udział Areny w wizytach i w czasie — jak w lekcji 2.16). */
export const Z4 = { assets: 200_000, arenaVisits: 0.2, arenaTime: 0.4, eveningMean: 45, dayMean: 17, eveningHour: 20 };
export const Z4_ASSET_PAIRS = pairsOf(Z4.assets) / valuesOf(SEED_BITS);
