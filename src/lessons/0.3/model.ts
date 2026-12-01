/**
 * Lekcja 0.3 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Mały świat: 6 graczy, 3 dni (pt–nd), 18 sesji (5, 4, 3, 3, 2, 1 na gracza). Sesja to ciąg wizyt
 * w strefach (łańcuch stref i czasy wizyt z src/world/trajectories), długość sesji z długim ogonem
 * (mediana i rozrzut logarytmiczny z src/world/defaults), zdarzenia z logu: interakcja, teleport, błąd
 * (procesy Poissona w czasie sesji) i przycięcie (przy wejściu do Tunelu, szansa z DEFAULT_TUNNEL).
 *
 * Gracz „lubi Arenę" albo nie; w sesji gracza, który ją lubi, Arena jest „w planie" z pewną szansą.
 * W sesji bez Areny gracz chodzi łańcuchem stref z wyciętymi przejściami do Areny.
 *
 * Wszystkie czasy w sekundach, całkowite (wizyty i długości sesji zaokrąglone do pełnych sekund),
 * więc liczba próbek i próbek w Arenie wychodzi z prostych dzieleń na liczbach całkowitych.
 */
import { mean, sum } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, DEFAULT_TUNNEL, HOURLY_RHYTHM, SPAWN_POINTS, WEEKDAY_NAMES, WEEKDAY_SHORT, type ZoneId } from '../../world';
import type { EventKind } from '../../world/events';
import { DEFAULT_ZONE_CHAIN } from '../../world/trajectories';

// ───────────────────────────── stałe świata ─────────────────────────────

/** Liczba sesji każdego gracza (U1…U6). */
export const SESSIONS_PER_USER: readonly number[] = [5, 4, 3, 3, 2, 1];
export const USERS = SESSIONS_PER_USER.length;
export const SESSIONS = SESSIONS_PER_USER.reduce((a, b) => a + b, 0);
/** Trzy dni: piątek, sobota, niedziela (numery dni tygodnia 0 = poniedziałek). */
export const DAY_INDEX: readonly number[] = [4, 5, 6];
export const DAYS = DAY_INDEX.length;
export const DAY_SHORT: readonly string[] = DAY_INDEX.map((d) => WEEKDAY_SHORT[d]);
export const DAY_NAME: readonly string[] = DAY_INDEX.map((d) => WEEKDAY_NAMES[d]);

/** Długość sesji: mediana (min) i rozrzut logarytmiczny ze świata; przycięta do [min, max] minut, żeby pasek mieścił się w kolumnie dnia. */
export const DURATION = { medianMin: DEFAULT_BEFORE_AFTER.durationMedianMin, sigma: DEFAULT_BEFORE_AFTER.durationSigma, minMin: 2, maxMin: 90 };
/** Tempo zdarzeń z logu (na minutę gry). Przycięcie nie ma tempa — zdarza się przy wejściu do Tunelu. */
export const EVENT_RATE: Record<'interakcja' | 'teleport' | 'blad', number> = { interakcja: 0.8, teleport: 0.2, blad: 0.05 };
export const CLIP_CHANCE = DEFAULT_TUNNEL.stutterChance;
/** Szansa, że gracz w ogóle chodzi do Areny, i że w danej sesji takiego gracza Arena jest „w planie". */
export const ARENA_USER_CHANCE = 0.6;
export const ARENA_SESSION_CHANCE = 0.75;

/** Odstęp zapisu próbek pozycji w krokach (s). */
export const INTERVAL = 10;
/** Krok 8: suwak odstępu zapisu (s). */
export const STEP_INTERVALS: readonly number[] = [2, 5, 10, 20, 30];
/** Piaskownica i pułapka 1: odstępy zapisu (s). */
export const SANDBOX_INTERVALS: readonly number[] = [1, 2, 5, 10, 30, 60];
/** Kropek-próbek nie rysujemy przy odstępie krótszym niż ten (za dużo klocków) — wtedy pasek z gęstym wzorem. */
export const DOTS_MIN_INTERVAL = 10;

/** Krok 7: typ trafiony ±5 punktów procentowych, bliski ±15. */
/** Predykcja kroku 5, podpowiedź 3: przykładowa liczba graczy w Arenie do rachunku „k / wszyscy gracze”. */
export const HINT_ARENA_USERS = 3;
/** Krok 9: odsetek próbek i odsetek graczy uznajemy za „prawie równe”, gdy różnią się o mniej niż tyle punktów procentowych. */
export const NEAR_PCT = 5;
export const GUESS_HIT = 5;
export const GUESS_NEAR = 15;

/** Strumień generatora świata. Piaskownica i pułapki biorą ten sam — pokazują ten sam ruch co kroki. */
export const STREAM_WORLD = 3;

export const STEP_ORDER = ['tory', 'probki', 'zdarzenia', 'sesje', 'gracze', 'dni', 'odsetki', 'udzialy', 'algorytm'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dane ─────────────────────────────

export interface Visit {
  zone: ZoneId;
  /** Wejście i wyjście (s od początku sesji, całkowite). */
  from: number;
  to: number;
}

export interface LogEvent {
  kind: EventKind;
  /** Chwila zdarzenia (s od początku sesji). */
  t: number;
}

export interface Session {
  /** Numer sesji 0…17 (S1…S18), w kolejności: gracz, dzień, godzina startu. */
  id: number;
  user: number;
  /** Dzień startu 0…2 (pt, sob, nd) — sesja liczy się w dniu startu. */
  day: number;
  /** Minuta doby, w której sesja startuje. */
  startMin: number;
  /** Długość (s, całkowita). */
  dur: number;
  visits: Visit[];
  events: LogEvent[];
}

export interface World {
  sessions: Session[];
}

/** Łańcuch stref bez przejść do Areny (sesja, w której gracz do Areny nie idzie). */
function nextZones(zone: ZoneId, arena: boolean): Array<[ZoneId, number]> {
  const row = Object.entries(DEFAULT_ZONE_CHAIN.next[zone]) as Array<[ZoneId, number]>;
  return row.filter(([to, p]) => p > 0 && (arena || to !== 'arena'));
}

function pick<T>(items: Array<[T, number]>, rng: Rng): T {
  const total = items.reduce((a, [, p]) => a + p, 0);
  let u = rng.float() * total;
  for (const [v, p] of items) {
    u -= p;
    if (u < 0) return v;
  }
  return items[items.length - 1][0];
}

const expo = (rng: Rng, meanValue: number): number => -meanValue * Math.log(1 - rng.float());

function drawSession(rng: Rng, user: number, arenaUser: boolean): Omit<Session, 'id'> {
  const day = rng.int(0, DAYS - 1);
  const hour = pick(
    HOURLY_RHYTHM.map((w, h) => [h, w] as [number, number]),
    rng,
  );
  const startMin = hour * 60 + rng.int(0, 59);
  const minutes = Math.min(DURATION.maxMin, Math.max(DURATION.minMin, Math.exp(Math.log(DURATION.medianMin) + DURATION.sigma * rng.normal())));
  const dur = Math.round(minutes * 60);
  const arena = arenaUser && rng.bool(ARENA_SESSION_CHANCE);
  const spawns = SPAWN_POINTS.filter((s) => arena || s.zone !== 'arena');
  let zone = spawns[rng.int(0, spawns.length - 1)].zone;
  const visits: Visit[] = [];
  let t = 0;
  while (t < dur) {
    const d = DEFAULT_ZONE_CHAIN.dwell[zone];
    const to = Math.min(dur, t + Math.max(1, Math.round(d.min + expo(rng, d.mean - d.min))));
    visits.push({ zone, from: t, to });
    t = to;
    zone = pick(nextZones(zone, arena), rng);
  }
  const events: LogEvent[] = [];
  for (const kind of ['interakcja', 'teleport', 'blad'] as const) {
    let s = expo(rng, 60 / EVENT_RATE[kind]);
    while (s < dur) {
      events.push({ kind, t: Math.round(s * 10) / 10 });
      s += expo(rng, 60 / EVENT_RATE[kind]);
    }
  }
  for (const v of visits) if (v.zone === 'tunel' && rng.bool(CLIP_CHANCE)) events.push({ kind: 'przyciecie', t: v.from });
  events.sort((a, b) => a.t - b.t);
  return { user, day, startMin, dur, visits, events };
}

/** Świat z generatora: każdy gracz ma własnego potomka strumienia, każda sesja — potomka gracza. */
export function drawWorld(rng: Rng): World {
  const raw: Array<Omit<Session, 'id'>> = [];
  SESSIONS_PER_USER.forEach((count, u) => {
    const ru = rng.fork();
    const arenaUser = ru.bool(ARENA_USER_CHANCE);
    for (let k = 0; k < count; k++) raw.push(drawSession(ru.fork(), u, arenaUser));
  });
  raw.sort((a, b) => a.user - b.user || a.day - b.day || a.startMin - b.startMin);
  return { sessions: raw.map((s, id) => ({ ...s, id })) };
}

// ───────────────────────────── próbki ─────────────────────────────

/** Liczba próbek w chwilach 0, Δ, 2Δ, … przed końcem: zaokrąglone w górę długość / odstęp. */
export const sampleCount = (dur: number, interval: number): number => Math.ceil(dur / interval);

/** Próbki sesji i próbki w Arenie przy danym odstępie zapisu. */
export function sessionSamples(s: Session, interval: number): { all: number; arena: number } {
  let arena = 0;
  for (const v of s.visits) if (v.zone === 'arena') arena += Math.ceil(v.to / interval) - Math.ceil(v.from / interval);
  return { all: sampleCount(s.dur, interval), arena };
}

/** Strefa w chwili t (s). */
export function zoneAt(s: Session, t: number): ZoneId {
  for (const v of s.visits) if (t >= v.from && t < v.to) return v.zone;
  return s.visits[s.visits.length - 1].zone;
}

export const errorsOf = (s: Session): number => s.events.filter((e) => e.kind === 'blad').length;
export const durMin = (s: Session): number => s.dur / 60;

// ───────────────────────────── zwijanie ─────────────────────────────

export type Level = 'probka' | 'zdarzenie' | 'sesja' | 'uzytkownik' | 'dzien';
export const LEVELS: readonly Level[] = ['probka', 'zdarzenie', 'sesja', 'uzytkownik', 'dzien'];

export interface SessionRow {
  id: number;
  user: number;
  day: number;
  durMin: number;
  events: number;
  errors: number;
  samples: number;
  arenaSamples: number;
  /** Reguła „któryś": choć jedna próbka sesji w Arenie. */
  arena: boolean;
}

export function sessionRows(w: World, interval: number): SessionRow[] {
  return w.sessions.map((s) => {
    const p = sessionSamples(s, interval);
    return { id: s.id, user: s.user, day: s.day, durMin: durMin(s), events: s.events.length, errors: errorsOf(s), samples: p.all, arenaSamples: p.arena, arena: p.arena > 0 };
  });
}

export interface GroupRow {
  key: number;
  sessions: number;
  users: number;
  samples: number;
  arenaSamples: number;
  events: number;
  errors: number;
  durMin: number;
  /** Reguła „któryś": choć jedna sesja jednostki w Arenie. */
  arena: boolean;
  arenaSessions: number;
}

function groupRows(rows: SessionRow[], keys: number, keyOf: (r: SessionRow) => number): GroupRow[] {
  return Array.from({ length: keys }, (_, key) => {
    const mine = rows.filter((r) => keyOf(r) === key);
    return {
      key,
      sessions: mine.length,
      users: new Set(mine.map((r) => r.user)).size,
      samples: sum(mine.map((r) => r.samples)),
      arenaSamples: sum(mine.map((r) => r.arenaSamples)),
      events: sum(mine.map((r) => r.events)),
      errors: sum(mine.map((r) => r.errors)),
      durMin: sum(mine.map((r) => r.durMin)),
      arena: mine.some((r) => r.arena),
      arenaSessions: mine.filter((r) => r.arena).length,
    };
  });
}

export const userRows = (w: World, interval: number): GroupRow[] => groupRows(sessionRows(w, interval), USERS, (r) => r.user);
export const dayRows = (w: World, interval: number): GroupRow[] => groupRows(sessionRows(w, interval), DAYS, (r) => r.day);

/** Najważniejsze liczby świata przy danym odstępie zapisu. */
export interface Totals {
  samples: number;
  arenaSamples: number;
  events: number;
  errors: number;
  sessions: number;
  arenaSessions: number;
  users: number;
  arenaUsers: number;
  days: number;
  arenaDays: number;
  durMin: number;
}

export function totals(w: World, interval: number): Totals {
  const s = sessionRows(w, interval);
  const u = userRows(w, interval);
  const d = dayRows(w, interval);
  return {
    samples: sum(s.map((r) => r.samples)),
    arenaSamples: sum(s.map((r) => r.arenaSamples)),
    events: sum(s.map((r) => r.events)),
    errors: sum(s.map((r) => r.errors)),
    sessions: s.length,
    arenaSessions: s.filter((r) => r.arena).length,
    users: u.length,
    arenaUsers: u.filter((r) => r.arena).length,
    days: d.length,
    arenaDays: d.filter((r) => r.arena).length,
    durMin: sum(s.map((r) => r.durMin)),
  };
}

/** Liczba wierszy tabeli na danym poziomie. */
export function rowsAt(level: Level, t: Totals): number {
  return { probka: t.samples, zdarzenie: t.events, sesja: t.sessions, uzytkownik: t.users, dzien: t.days }[level];
}

// ───────────────────────────── miary piaskownicy ─────────────────────────────

export type Question = 'arena' | 'bledy' | 'czas';
export const QUESTIONS: readonly Question[] = ['arena', 'bledy', 'czas'];

/** Wynik miary: licznik / mianownik (dla odsetka i średniej z sum) — mianownik to zawsze liczba wierszy poziomu. */
export interface Measure {
  num: number;
  den: number;
  value: number;
}

/**
 * Miara liczona na bieżącym poziomie: każdy wiersz poziomu waży tyle samo.
 *   arena: odsetek wierszy „w Arenie" (próbka w Arenie, zdarzenie w Arenie, sesja / gracz / dzień z Areną),
 *   bledy: średnia liczba błędów na wiersz (dla zdarzeń — część zdarzeń, które są błędami),
 *   czas:  średnia długość sesji, do której należy wiersz (dla gracza i dnia — średnia ze średnich jednostek).
 */
export function measure(w: World, level: Level, q: Question, interval: number): Measure {
  const rows = sessionRows(w, interval);
  const t = totals(w, interval);
  const den = rowsAt(level, t);
  const out = (num: number): Measure => ({ num, den, value: den > 0 ? num / den : NaN });
  if (level === 'probka') {
    if (q === 'arena') return out(t.arenaSamples);
    if (q === 'bledy') return out(t.errors);
    return out(sum(rows.map((r) => r.samples * r.durMin)));
  }
  if (level === 'zdarzenie') {
    if (q === 'arena') return out(sum(w.sessions.map((s) => s.events.filter((e) => zoneAt(s, e.t) === 'arena').length)));
    if (q === 'bledy') return out(t.errors);
    return out(sum(rows.map((r) => r.events * r.durMin)));
  }
  if (level === 'sesja') {
    if (q === 'arena') return out(t.arenaSessions);
    if (q === 'bledy') return out(t.errors);
    return out(t.durMin);
  }
  const groups = level === 'uzytkownik' ? userRows(w, interval) : dayRows(w, interval);
  const active = groups.filter((g) => g.sessions > 0);
  if (q === 'arena') return out(groups.filter((g) => g.arena).length);
  if (q === 'bledy') return out(t.errors);
  // średnia ze średnich: każda jednostka waży tyle samo (dzień bez sesji pominięty)
  const m = mean(active.map((g) => g.durMin / g.sessions));
  return { num: m * active.length, den: active.length, value: m };
}

// ───────────────────────────── ocena typu ─────────────────────────────

export function guessVerdict(guessPct: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(Math.round(guessPct) - Math.round(truth * 100));
  return miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
}

// ───────────────────────────── przebieg domyślny i zadania ─────────────────────────────

/** Ziarno dobrane skryptem (kryteria: tests/lessons/0.3.test.ts, „przebieg domyślny"). */
export const DEFAULT_SEED_0_3 = 364;

/** Świat przebiegu domyślnego — do treści zadań (raport kolegi liczony z tych samych danych co kroki). */
export const DEFAULT_WORLD: World = drawWorld(new Rng(DEFAULT_SEED_0_3, STREAM_WORLD));

/** Zadanie 2: dane stałe i tester z trzema długimi sesjami w całości w Arenie. */
export const Z2 = { players: 6, samples: 2160, arenaSamples: 648, arenaPlayers: 4, testerSessions: 3, testerMin: 120, perMin: 60 / INTERVAL };
/** Zadanie 3: sesje (min, zdarzenia). */
export const Z3: ReadonlyArray<{ min: number; events: number }> = [
  { min: 10, events: 4 },
  { min: 20, events: 10 },
  { min: 30, events: 1 },
];
