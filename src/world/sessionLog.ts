/**
 * DZIENNIK SESJI — generatory „surowych" danych z części 0 planu (lekcje 0.1–0.5): sesje z czasem klatki,
 * pełny wiersz tabeli `sesje`, mały świat graczy z wizytami w strefach i zdarzeniami, sesje z zacięciem
 * oraz długości sesji z liczbą przycięć. Wszystkie liczby świata biorą się z defaults.ts.
 *
 * Każda funkcja jest czysta: dostaje jawny generator `rng` (src/stats/rng.ts) i niczego poza nim nie
 * zużywa; to samo ziarno → te same dane. Kolejność losowań odpowiada lokalnym wersjom z lekcji 0.1–0.5,
 * więc lekcja może przejść na funkcję stąd bez zmiany swoich danych (przy tych samych parametrach).
 *
 * SPIS FUNKCJI
 *   Czas klatki sesji (lekcja 0.1)
 *     drawSessionFrames(n, rng, cfg)        — klasa sprzętu i średni czas klatki (ms) każdej z n sesji
 *     sessionFramesTruth(cfg)               — prawdziwa średnia i rozrzut (bez losowania)
 *   Pełny wiersz sesji (lekcja 0.2)
 *     drawSessionLog(n, rng, cfg)           — tabela: strefa startu, sprzęt, czas klatki, przycięcia, awaria,
 *                                             powrót, build, start (min doby), długość, pozycja końca, kierunek
 *     wrapDegrees(deg)                      — kąt sprowadzony do 0…360 (bez 360)
 *   Mały świat graczy (lekcja 0.3)
 *     drawPlayerWorld(cfg, rng)             — gracze → sesje → wizyty w strefach → zdarzenia z logu
 *     sampleCount(durationS, intervalS)     — liczba próbek pozycji zapisywanych co Δ (chwile 0, Δ, 2Δ, …)
 *     sessionZoneSamples(s, intervalS, zone) — próbki sesji: wszystkie i te w danej strefie
 *     playerSessionZoneAt(s, t)             — strefa sesji w chwili t (s)
 *   Sesje z zacięciem (lekcja 0.4)
 *     addStutterSessions(values, rng, cfg)  — część sesji ma czas klatki pomnożony przez „mnożnik zacięcia"
 *   Długości sesji i przycięcia (lekcja 0.5)
 *     drawStandardNormals(n, rng)           — n liczb z dzwonu (średnia 0, odchylenie 1)
 *     durationsFromZ(z, medianMin, sigma)   — długości sesji (min) = mediana × e^(odchylenie × z)
 *     drawSessionDurations(n, rng, …)       — od razu n długości sesji (min)
 *     drawCutCounts(durationsMin, rng, rate) — liczba przycięć w każdej sesji: Poisson(tempo × minuty)
 *     zeroEventShare(medianMin, sigma, rate) — jaka część sesji nie ma ani jednego zdarzenia (bez losowania)
 *     meanDuration(medianMin, sigma)        — średnia długość sesji = mediana × e^(odchylenie² / 2)
 */
import { samplePoisson } from '../stats/dist';
import type { Rng } from '../stats/rng';
import { zoneFrameMs } from './beforeAfter';
import {
  CRASH_CHANCE,
  DEFAULT_BEFORE_AFTER,
  DEFAULT_SESSIONS,
  DEFAULT_TUNNEL,
  HARDWARE_SHARES,
  HOURLY_RHYTHM,
  NEW_BUILD_SHARE,
  SESSION_FRAME_LOG_SD,
  SPAWN_POINTS,
  STUTTER_RATE_PER_MIN,
  YAW_SPREAD_DEG,
  ZONES,
  type DrawMode,
  type HardwareIndex,
  type PerHardware,
  type Vec3,
  type ZoneId,
} from './defaults';
import type { EventKind } from './events';
import { zoneBounds } from './station';
import { drawPoisson } from './telemetry';
import { DEFAULT_ZONE_CHAIN, type ZoneChain } from './trajectories';
import { checkChance, checkCount, checkNonNegative, cumulative, normalizeShares, permutation, pickCategory, roundCount } from './util';

/** Zaokrąglenie do `decimals` miejsc po przecinku (null = bez zaokrąglania). */
function roundTo(v: number, decimals: number | null): number {
  if (decimals === null) return v;
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

// ───────────────────────────── czas klatki sesji (lekcja 0.1) ─────────────────────────────

export interface SessionFramesConfig {
  /** Strefa, w której mierzymy czas klatki. */
  zone: ZoneId;
  /** Udziały klas sprzętu [słaby, średni, mocny] (normowane). */
  hardwareShares: PerHardware;
  /** Rozrzut między sesjami tej samej klasy: odchylenie dzwonu w ms (dodawane do czasu klasy). */
  sdMs: number;
  /** Do ilu miejsc po przecinku zaokrąglić czas klatki (null = bez zaokrąglania). */
  decimals: number | null;
  /** Najkrótszy możliwy czas klatki (ms); krótsze są do niego podnoszone. */
  minMs: number;
}

export const DEFAULT_SESSION_FRAMES: SessionFramesConfig = {
  zone: 'arena',
  hardwareShares: HARDWARE_SHARES,
  sdMs: DEFAULT_BEFORE_AFTER.sessionSdMs, // 2 ms
  decimals: 1,
  minMs: 0.1,
};

export interface SessionFrames {
  /** Klasa sprzętu każdej sesji: 0 = słaby, 1 = średni, 2 = mocny. */
  hardware: Uint8Array;
  /** Średni czas klatki każdej sesji (ms). */
  frameMs: Float64Array;
}

/**
 * n sesji w jednej strefie. Dla każdej sesji po kolei: klasa sprzętu z udziałów (jedna liczba 0…1),
 * potem czas klatki = czas strefy dla klasy (zoneFrameMs) + rozrzut z dzwonu (odchylenie sdMs).
 * Zwraca klasę i czas klatki w ms (zaokrąglony do `decimals` miejsc, nie mniej niż minMs).
 * Pierwsze sesje nie zależą od n.
 */
export function drawSessionFrames(n: number, rng: Rng, config: Partial<SessionFramesConfig> = {}): SessionFrames {
  const cfg = { ...DEFAULT_SESSION_FRAMES, ...config };
  checkCount('liczba sesji', n);
  checkNonNegative('rozrzut czasu klatki', cfg.sdMs);
  const cum = cumulative(normalizeShares('udziały sprzętu', cfg.hardwareShares));
  const frame = [0, 1, 2].map((k) => zoneFrameMs(cfg.zone, k as HardwareIndex));
  const hardware = new Uint8Array(n);
  const frameMs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const k = pickCategory(rng.float(), cum);
    hardware[i] = k;
    frameMs[i] = Math.max(cfg.minMs, roundTo(frame[k] + rng.normal(0, cfg.sdMs), cfg.decimals));
  }
  return { hardware, frameMs };
}

export interface SessionFramesTruth {
  /** Czas klatki każdej klasy w tej strefie (ms). */
  classMs: PerHardware;
  /** Prawdziwa średnia = Σ udział × czas klasy (ms). */
  mean: number;
  /** Kwadrat odchylenia pojedynczej sesji = rozrzut wewnątrz klas + rozrzut między klasami (ms²). */
  spreadSq: number;
  /** Odchylenie pojedynczej sesji (ms) = pierwiastek ze spreadSq. */
  sd: number;
}

/** Prawda o drawSessionFrames z samych ustawień (bez zaokrąglania i bez progu minMs). */
export function sessionFramesTruth(config: Partial<SessionFramesConfig> = {}): SessionFramesTruth {
  const cfg = { ...DEFAULT_SESSION_FRAMES, ...config };
  const shares = normalizeShares('udziały sprzętu', cfg.hardwareShares);
  const classMs = [0, 1, 2].map((k) => zoneFrameMs(cfg.zone, k as HardwareIndex)) as PerHardware;
  const mean = shares.reduce((a, s, k) => a + s * classMs[k], 0);
  const spreadSq = cfg.sdMs ** 2 + shares.reduce((a, s, k) => a + s * (classMs[k] - mean) ** 2, 0);
  return { classMs, mean, spreadSq, sd: Math.sqrt(spreadSq) };
}

// ───────────────────────────── pełny wiersz sesji (lekcja 0.2) ─────────────────────────────

export interface SessionLogConfig {
  /** Udziały klas sprzętu [słaby, średni, mocny] (normowane). */
  hardwareShares: PerHardware;
  /** Szansa awarii w sesji według klasy. */
  crashChance: PerHardware;
  /** Szansa powrotu następnego dnia. */
  returnChance: number;
  /** Udział sesji na nowym buildzie (build = 1). */
  newBuildShare: number;
  /** Tempo przycięć na minutę gry. */
  stuttersPerMin: number;
  /** Rozrzut czasu klatki między sesjami w skali logarytmicznej (czas = czas strefy i sprzętu × e^(rozrzut × z)). */
  frameLogSd: number;
  /** Długość sesji: mediana (min) i odchylenie w skali logarytmicznej. */
  durationMedianMin: number;
  durationSigma: number;
  /** Rytm doby: względna liczba sesji startujących o godzinie 0…23. */
  hourlyRhythm: readonly number[];
  /** Kierunek, wokół którego skupia się patrzenie (stopnie; 0 = północ, zgodnie z ruchem wskazówek). */
  yawCenterDeg: number;
  /** Rozrzut kierunku patrzenia (odchylenie dzwonu, stopnie). */
  yawSpreadDeg: number;
}

export const DEFAULT_SESSION_LOG: SessionLogConfig = {
  hardwareShares: HARDWARE_SHARES,
  crashChance: CRASH_CHANCE,
  returnChance: DEFAULT_SESSIONS.returnChanceIfNoArena, // 25%
  newBuildShare: NEW_BUILD_SHARE,
  stuttersPerMin: STUTTER_RATE_PER_MIN,
  frameLogSd: SESSION_FRAME_LOG_SD,
  durationMedianMin: DEFAULT_BEFORE_AFTER.durationMedianMin,
  durationSigma: DEFAULT_BEFORE_AFTER.durationSigma,
  hourlyRhythm: HOURLY_RHYTHM,
  yawCenterDeg: 0,
  yawSpreadDeg: YAW_SPREAD_DEG,
};

/** Tabela `sesje`: jedna pozycja w każdej tablicy = jedna sesja. Tak/nie zapisane jako 1/0. */
export interface SessionLog {
  n: number;
  /** Strefa startu: indeks w ZONES (z losowego punktu startowego). */
  zone: Uint8Array;
  /** Klasa sprzętu: 0 = słaby, 1 = średni, 2 = mocny. */
  hardware: Uint8Array;
  /** Średni czas klatki sesji (ms, zaokrąglony do 0,1 ms). */
  frameMs: Float64Array;
  /** Liczba przycięć w sesji. */
  stutters: Uint16Array;
  crash: Uint8Array;
  returned: Uint8Array;
  /** Build: 0 = starszy, 1 = nowszy (nazwy w DEFAULT_BEFORE_AFTER.builds). */
  build: Uint8Array;
  /** Start sesji: minuta doby 0…1439. */
  startMin: Uint16Array;
  /** Długość sesji w pełnych minutach (co najmniej 1). */
  minutes: Uint16Array;
  /** Pozycja końca [x, 0, z] w metrach (zaokrąglona do 0,1 m), na podłodze losowej strefy. */
  endPos: Vec3[];
  /** Kierunek patrzenia: całe stopnie 0…359. */
  yawDeg: Uint16Array;
}

/** Kąt sprowadzony do przedziału 0…360 (bez 360): −10 → 350, 370 → 10. */
export function wrapDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * n wierszy tabeli `sesje`. Każdy wiersz losowany po kolei z jednego generatora (pierwsze wiersze nie
 * zależą od n): punkt startowy (strefa startu), klasa sprzętu, długość, czas klatki strefy startu i sprzętu
 * z rozrzutem logarytmicznym, przycięcia ~ Poisson(tempo × minuty), awaria z szansy klasy, powrót, build,
 * godzina startu wg rytmu doby + minuta, pozycja końca w losowej strefie, kierunek patrzenia z dzwonu.
 */
export function drawSessionLog(n: number, rng: Rng, config: Partial<SessionLogConfig> = {}): SessionLog {
  const cfg = { ...DEFAULT_SESSION_LOG, ...config };
  if (cfg.hourlyRhythm.length !== 24) throw new Error('Stacja: rytm doby musi mieć 24 wartości');
  checkCount('liczba sesji', n);
  cfg.crashChance.forEach((p) => checkChance('szansa awarii', p));
  checkChance('szansa powrotu', cfg.returnChance);
  checkChance('udział nowego buildu', cfg.newBuildShare);
  checkNonNegative('tempo przycięć', cfg.stuttersPerMin);
  checkNonNegative('rozrzut czasu klatki', cfg.frameLogSd);
  checkNonNegative('rozrzut kierunku', cfg.yawSpreadDeg);
  const hwCum = cumulative(normalizeShares('udziały sprzętu', cfg.hardwareShares));
  const hourCum = cumulative(normalizeShares('rytm doby', cfg.hourlyRhythm));
  const t: SessionLog = {
    n,
    zone: new Uint8Array(n),
    hardware: new Uint8Array(n),
    frameMs: new Float64Array(n),
    stutters: new Uint16Array(n),
    crash: new Uint8Array(n),
    returned: new Uint8Array(n),
    build: new Uint8Array(n),
    startMin: new Uint16Array(n),
    minutes: new Uint16Array(n),
    endPos: [],
    yawDeg: new Uint16Array(n),
  };
  for (let i = 0; i < n; i++) {
    const spawn = SPAWN_POINTS[rng.int(0, SPAWN_POINTS.length - 1)];
    const z = ZONES.findIndex((q) => q.id === spawn.zone);
    const hw = pickCategory(rng.float(), hwCum) as HardwareIndex;
    const minutes = Math.max(1, Math.round(cfg.durationMedianMin * Math.exp(cfg.durationSigma * rng.normal())));
    t.zone[i] = z;
    t.hardware[i] = hw;
    t.minutes[i] = minutes;
    t.frameMs[i] = Math.round(zoneFrameMs(ZONES[z].id, hw) * Math.exp(cfg.frameLogSd * rng.normal()) * 10) / 10;
    t.stutters[i] = drawPoisson(cfg.stuttersPerMin * minutes, rng);
    t.crash[i] = rng.float() < cfg.crashChance[hw] ? 1 : 0;
    t.returned[i] = rng.float() < cfg.returnChance ? 1 : 0;
    t.build[i] = rng.float() < cfg.newBuildShare ? 1 : 0;
    t.startMin[i] = pickCategory(rng.float(), hourCum) * 60 + rng.int(0, 59);
    const { min, max } = zoneBounds(ZONES[rng.int(0, ZONES.length - 1)]);
    t.endPos.push([
      Math.round((min[0] + (max[0] - min[0]) * rng.float()) * 10) / 10,
      0,
      Math.round((min[2] + (max[2] - min[2]) * rng.float()) * 10) / 10,
    ]);
    t.yawDeg[i] = wrapDegrees(Math.round(rng.normal(cfg.yawCenterDeg, cfg.yawSpreadDeg)));
  }
  return t;
}

// ───────────────────────────── mały świat graczy (lekcja 0.3) ─────────────────────────────

export interface PlayerWorldConfig {
  /** Liczba sesji każdego gracza (długość tablicy = liczba graczy). */
  sessionsPerUser: readonly number[];
  /** Liczba dni; dzień startu każdej sesji losowany równo z 0…days−1. */
  days: number;
  /** Długość sesji: mediana (min), odchylenie logarytmiczne, przycięcie do [minMin, maxMin] minut. */
  durationMedianMin: number;
  durationSigma: number;
  durationMinMin: number;
  durationMaxMin: number;
  /** Tempo zdarzeń z logu na minutę gry (procesy Poissona w czasie sesji). */
  eventRates: Record<'interakcja' | 'teleport' | 'blad', number>;
  /** Szansa przycięcia przy każdym wejściu do Tunelu. */
  clipChance: number;
  /** Szansa, że gracz w ogóle chodzi do Areny… */
  arenaUserChance: number;
  /** …i że w danej sesji takiego gracza Arena jest „w planie". */
  arenaSessionChance: number;
  /** Ruch między strefami i czasy wizyt. */
  chain: ZoneChain;
  /** Rytm doby (godzina startu). */
  hourlyRhythm: readonly number[];
}

export const DEFAULT_PLAYER_WORLD: PlayerWorldConfig = {
  sessionsPerUser: [5, 4, 3, 3, 2, 1],
  days: 3,
  durationMedianMin: DEFAULT_BEFORE_AFTER.durationMedianMin,
  durationSigma: DEFAULT_BEFORE_AFTER.durationSigma,
  durationMinMin: 2,
  durationMaxMin: 90,
  eventRates: { interakcja: 0.8, teleport: 0.2, blad: 0.05 },
  clipChance: DEFAULT_TUNNEL.stutterChance,
  arenaUserChance: 0.6,
  arenaSessionChance: 0.75,
  chain: DEFAULT_ZONE_CHAIN,
  hourlyRhythm: HOURLY_RHYTHM,
};

export interface PlayerVisit {
  zone: ZoneId;
  /** Wejście i wyjście (s od początku sesji, całkowite). */
  from: number;
  to: number;
}

export interface PlayerEvent {
  kind: EventKind;
  /** Chwila zdarzenia (s od początku sesji, do 0,1 s). Przycięcie — chwila wejścia do Tunelu. */
  t: number;
}

export interface PlayerSession {
  /** Numer sesji od 0, w kolejności: gracz, dzień, minuta startu. */
  id: number;
  user: number;
  /** Dzień startu 0…days−1 (sesja liczy się w dniu startu). */
  day: number;
  /** Minuta doby, w której sesja startuje. */
  startMin: number;
  /** Długość sesji (s, całkowita). */
  dur: number;
  /** Wizyty w strefach, jedna po drugiej, od 0 do dur. */
  visits: PlayerVisit[];
  /** Zdarzenia posortowane po czasie. */
  events: PlayerEvent[];
}

export interface PlayerWorld {
  sessions: PlayerSession[];
  /** Czy gracz „lubi Arenę" (indeks = numer gracza). */
  arenaUser: boolean[];
}

function pickWeighted<T>(items: Array<[T, number]>, rng: Rng): T {
  const total = items.reduce((a, [, p]) => a + p, 0);
  let u = rng.float() * total;
  for (const [v, p] of items) {
    u -= p;
    if (u < 0) return v;
  }
  return items[items.length - 1][0];
}

const expo = (rng: Rng, meanValue: number): number => -meanValue * Math.log(1 - rng.float());

function drawPlayerSession(rng: Rng, user: number, arenaUser: boolean, cfg: PlayerWorldConfig): Omit<PlayerSession, 'id'> {
  const day = rng.int(0, cfg.days - 1);
  const hour = pickWeighted(
    cfg.hourlyRhythm.map((w, h) => [h, w] as [number, number]),
    rng,
  );
  const startMin = hour * 60 + rng.int(0, 59);
  const minutes = Math.min(cfg.durationMaxMin, Math.max(cfg.durationMinMin, Math.exp(Math.log(cfg.durationMedianMin) + cfg.durationSigma * rng.normal())));
  const dur = Math.round(minutes * 60);
  const arena = arenaUser && rng.bool(cfg.arenaSessionChance);
  const spawns = SPAWN_POINTS.filter((s) => arena || s.zone !== 'arena');
  let zone = spawns[rng.int(0, spawns.length - 1)].zone;
  const visits: PlayerVisit[] = [];
  let t = 0;
  while (t < dur) {
    const d = cfg.chain.dwell[zone];
    const to = Math.min(dur, t + Math.max(1, Math.round(d.min + expo(rng, d.mean - d.min))));
    visits.push({ zone, from: t, to });
    t = to;
    const row = (Object.entries(cfg.chain.next[zone]) as Array<[ZoneId, number]>).filter(([dest, p]) => p > 0 && (arena || dest !== 'arena'));
    if (row.length === 0) {
      throw new Error(
        arena
          ? `Stacja: ze strefy ${zone} nie ma żadnego wyjścia w łańcuchu stref`
          : `Stacja: ze strefy ${zone} nie ma wyjścia poza Arenę — sesja bez Areny nie ma dokąd pójść`,
      );
    }
    zone = pickWeighted(row, rng);
  }
  const events: PlayerEvent[] = [];
  for (const kind of ['interakcja', 'teleport', 'blad'] as const) {
    const rate = cfg.eventRates[kind];
    if (!(rate > 0)) continue;
    let s = expo(rng, 60 / rate);
    while (s < dur) {
      events.push({ kind, t: Math.round(s * 10) / 10 });
      s += expo(rng, 60 / rate);
    }
  }
  for (const v of visits) if (v.zone === 'tunel' && rng.bool(cfg.clipChance)) events.push({ kind: 'przyciecie', t: v.from });
  events.sort((a, b) => a.t - b.t);
  return { user, day, startMin, dur, visits, events };
}

/**
 * Mały świat: każdy gracz dostaje własnego potomka generatora (rng.fork()), a każda jego sesja —
 * potomka gracza. Gracz najpierw losuje, czy „lubi Arenę"; w sesji bez Areny chodzi łańcuchem stref
 * z wyciętymi przejściami do Areny i nie startuje w Arenie. Zdarzenia: interakcja, teleport, błąd
 * (procesy Poissona w czasie sesji) i przycięcie (przy wejściu do Tunelu). Czasy w sekundach.
 * Sesje posortowane po graczu, dniu i minucie startu; id = pozycja na tej liście.
 */
export function drawPlayerWorld(config: Partial<PlayerWorldConfig>, rng: Rng): PlayerWorld {
  const cfg = { ...DEFAULT_PLAYER_WORLD, ...config };
  if (cfg.hourlyRhythm.length !== 24) throw new Error('Stacja: rytm doby musi mieć 24 wartości');
  cfg.sessionsPerUser.forEach((c) => checkCount('liczba sesji gracza', c));
  if (!(Number.isInteger(cfg.days) && cfg.days >= 1)) throw new Error(`Stacja: liczba dni musi być całkowita i dodatnia, dostałem ${cfg.days}`);
  checkChance('szansa przycięcia', cfg.clipChance);
  checkChance('szansa gracza „lubi Arenę"', cfg.arenaUserChance);
  checkChance('szansa Areny w sesji', cfg.arenaSessionChance);
  if (!(cfg.durationMinMin > 0 && cfg.durationMaxMin >= cfg.durationMinMin)) throw new Error('Stacja: zły zakres długości sesji');
  const raw: Array<Omit<PlayerSession, 'id'>> = [];
  const arenaUser: boolean[] = [];
  cfg.sessionsPerUser.forEach((count, u) => {
    const ru = rng.fork();
    const likes = ru.bool(cfg.arenaUserChance);
    arenaUser.push(likes);
    for (let k = 0; k < count; k++) raw.push(drawPlayerSession(ru.fork(), u, likes, cfg));
  });
  raw.sort((a, b) => a.user - b.user || a.day - b.day || a.startMin - b.startMin);
  return { sessions: raw.map((s, id) => ({ ...s, id })), arenaUser };
}

/** Liczba próbek pozycji zapisywanych w chwilach 0, Δ, 2Δ, … przed końcem sesji = sufit(długość / odstęp). */
export function sampleCount(durationS: number, intervalS: number): number {
  if (!(intervalS > 0)) throw new Error(`Stacja: odstęp zapisu musi być dodatni, dostałem ${intervalS}`);
  return Math.ceil(durationS / intervalS);
}

/** Próbki sesji przy odstępie zapisu Δ (s): wszystkie i te, które wypadły w strefie `zone` (domyślnie Arena). */
export function sessionZoneSamples(s: Pick<PlayerSession, 'dur' | 'visits'>, intervalS: number, zone: ZoneId = 'arena'): { all: number; inZone: number } {
  let inZone = 0;
  for (const v of s.visits) if (v.zone === zone) inZone += Math.ceil(v.to / intervalS) - Math.ceil(v.from / intervalS);
  return { all: sampleCount(s.dur, intervalS), inZone };
}

/** Strefa sesji w chwili t (s od początku); po końcu sesji — strefa ostatniej wizyty. */
export function playerSessionZoneAt(s: Pick<PlayerSession, 'visits'>, t: number): ZoneId {
  for (const v of s.visits) if (t >= v.from && t < v.to) return v.zone;
  return s.visits[s.visits.length - 1].zone;
}

// ───────────────────────────── sesje z zacięciem (lekcja 0.4) ─────────────────────────────

export interface StutterSessionsConfig {
  /** Udział sesji z zacięciem. */
  share: number;
  /** Mnożnik czasu klatki sesji z zacięciem. */
  factor: number;
  /** 'exact': dokładnie round(udział × n) sesji (losowe które); 'random': każda sesja osobno z szansą udziału. */
  mode: DrawMode;
}

export const DEFAULT_STUTTER_SESSIONS: StutterSessionsConfig = { share: 0.02, factor: 2.5, mode: 'exact' };

/**
 * Mieszanka „zwykłe sesje + sesje z zacięciem": kopia czasów klatki, w której wybrane sesje mają
 * czas × factor. Zwraca nowe czasy (te same jednostki co wejście, zwykle ms) i znacznik 1/0 „z zacięciem".
 * Wejście się nie zmienia.
 */
export function addStutterSessions(values: ArrayLike<number>, rng: Rng, config: Partial<StutterSessionsConfig> = {}): { values: Float64Array; stutter: Uint8Array } {
  const cfg = { ...DEFAULT_STUTTER_SESSIONS, ...config };
  checkChance('udział sesji z zacięciem', cfg.share);
  checkNonNegative('mnożnik zacięcia', cfg.factor);
  const n = values.length;
  const stutter = new Uint8Array(n);
  if (cfg.mode === 'random') {
    for (let i = 0; i < n; i++) stutter[i] = rng.float() < cfg.share ? 1 : 0;
  } else {
    const k = roundCount(cfg.share * n);
    const order = permutation(n, rng);
    for (let j = 0; j < k; j++) stutter[order[j]] = 1;
  }
  const out = Float64Array.from(values, (v, i) => (stutter[i] ? v * cfg.factor : v));
  return { values: out, stutter };
}

// ───────────────────────────── długości sesji i przycięcia (lekcja 0.5) ─────────────────────────────

/** n liczb z dzwonu (średnia 0, odchylenie 1) — „surowe z" do długości sesji przy dowolnym odchyleniu. */
export function drawStandardNormals(n: number, rng: Rng): Float64Array {
  checkCount('liczba wartości', n);
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) z[i] = rng.normal();
  return z;
}

/**
 * Długości sesji w minutach: mediana × e^(odchylenie × z) dla każdego z. Ten sam zestaw z przy innym
 * odchyleniu daje te same sesje z dłuższym albo krótszym ogonem (suwak bez losowania od nowa).
 */
export function durationsFromZ(
  z: ArrayLike<number>,
  medianMin: number = DEFAULT_BEFORE_AFTER.durationMedianMin,
  sigma: number = DEFAULT_BEFORE_AFTER.durationSigma,
): Float64Array {
  const out = new Float64Array(z.length);
  for (let i = 0; i < z.length; i++) out[i] = medianMin * Math.exp(sigma * z[i]);
  return out;
}

/** n długości sesji w minutach (rozkład z długim ogonem: mediana i odchylenie w skali logarytmicznej). */
export function drawSessionDurations(
  n: number,
  rng: Rng,
  medianMin: number = DEFAULT_BEFORE_AFTER.durationMedianMin,
  sigma: number = DEFAULT_BEFORE_AFTER.durationSigma,
): Float64Array {
  return durationsFromZ(drawStandardNormals(n, rng), medianMin, sigma);
}

/** Liczba przycięć w każdej sesji: Poisson(tempo na minutę × długość sesji w minutach). */
export function drawCutCounts(durationsMin: ArrayLike<number>, rng: Rng, ratePerMin: number = STUTTER_RATE_PER_MIN): Uint16Array {
  checkNonNegative('tempo przycięć', ratePerMin);
  const out = new Uint16Array(durationsMin.length);
  for (let i = 0; i < durationsMin.length; i++) out[i] = samplePoisson(rng, ratePerMin * durationsMin[i]);
  return out;
}

/**
 * Jaka część sesji nie ma ani jednego zdarzenia (rachunek bez losowania): średnia z e^(−tempo × długość)
 * po rozkładzie długości sesji. Liczona sumą na gęstej siatce z od −8 do 8 co 0,01 (wagi z dzwonu).
 * Wynik: liczba 0…1.
 */
export function zeroEventShare(
  medianMin: number = DEFAULT_BEFORE_AFTER.durationMedianMin,
  sigma: number = DEFAULT_BEFORE_AFTER.durationSigma,
  ratePerMin: number = STUTTER_RATE_PER_MIN,
): number {
  let acc = 0;
  let w = 0;
  for (let z = -8; z <= 8; z += 0.01) {
    const phi = Math.exp((-z * z) / 2);
    acc += phi * Math.exp(-ratePerMin * medianMin * Math.exp(sigma * z));
    w += phi;
  }
  return acc / w;
}

/** Średnia długość sesji (min) = mediana × e^(odchylenie² / 2). */
export function meanDuration(
  medianMin: number = DEFAULT_BEFORE_AFTER.durationMedianMin,
  sigma: number = DEFAULT_BEFORE_AFTER.durationSigma,
): number {
  return medianMin * Math.exp((sigma * sigma) / 2);
}
