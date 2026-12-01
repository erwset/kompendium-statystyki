/**
 * TELEMETRIA „STACJI" — pełna tabela sesji i „tabelaryczne" zbiory do lekcji (plan 3.4).
 * Korzystają z niej części 0, 1, 3, 5, 6, 7, 9, 12 i 13. Każdy generator zwraca dane RAZEM
 * z prawdą, z której powstały (szanse, średnie, wagi użytkowników), żeby lekcja mogła pokazać
 * prawdę obok tego, co widać z próby.
 *
 * SPIS FUNKCJI
 *   Tabela sesji
 *     generateTelemetry(config, rng)      — sesje: użytkownik, sprzęt, build, start, długość, zdarzenia, awaria, wynik, ładowanie
 *     telemetryTruth(config)              — prawda o tabeli sesji wyliczona z samych ustawień (średnie, percentyle, tempa)
 *     sessionsPerUser(table)              — liczba sesji każdego użytkownika
 *     topUsersShare(perUser, fraction)    — jaką część ruchu robi najaktywniejszy ułamek użytkowników
 *     paretoTopShare(fraction, alpha)     — to samo w teorii (nieskończenie wielu użytkowników, rozkład Pareto)
 *   Czasy klatek
 *     generateFrameSeries(config, rng)    — klatka po klatce: odcinki w strefach, autokorelacja, przycięcia
 *     frameSeriesTruth(config)            — prawdziwy średni czas klatki, FPS i liczba klatek w każdym odcinku
 *     frameStats(frameMs)                 — średni FPS dobrze i źle, percentyle, „1% najgorszych"
 *     fpsBySegment(frameMs, segment)      — FPS w każdym odcinku i dwie średnie z nich (zła i dobra)
 *   Próbki wewnątrz sesji, mieszanki, pary
 *     generateClusteredSamples(cfg, rng)  — wiele próbek na sesję z zadaną korelacją wewnątrz sesji
 *     clusteredSamplesTruth(cfg)          — efekt schematu, efektywna liczebność, prawdziwy i naiwny błąd standardowy
 *     generateMixture(cfg, rng)           — dwa garby (sprzęt słaby i mocny) pod jednym histogramem
 *     mixtureTruth(cfg)                   — średnia, rozrzut i składniki mieszanki
 *     mixtureDensity(x, cfg) / mixtureCdf(x, cfg) — wysokość krzywej mieszanki i pole na lewo od x
 *     generateRelatedPair(cfg, rng)       — pary (x, y) o zadanej sile i kształcie zależności
 *     relatedPairTruth(cfg)               — prawdziwe korelacje Pearsona, Spearmana i Kendalla dla tego kształtu
 *     ANSCOMBE_QUARTET                    — czwórka Anscombe'a (dane stałe)
 *   Lekcje 0.2, 0.3, 1.14
 *     DATA_KINDS, DATA_KIND_RULES         — rodzaje danych i dozwolone na nich działania
 *     generateColumnCatalog(rows, rng)    — kartoteka kolumn telemetrii różnych rodzajów
 *     generateObservationLevels(cfg, rng) — ten sam ruch jako próbki / zdarzenia / sesje / użytkownicy / dni
 *     generateSimpson(cfg, rng)           — paradoks Simpsona sterowany składem sprzętu
 *     simpsonTruth(cfg)                   — średnie w klasach i razem; czy paradoks zachodzi
 *   Pomocniki (prywatne odpowiedniki funkcji z src/stats, które dopiero powstają)
 *     drawPoisson(rate, rng)              — liczba z rozkładu Poissona
 *     logistic(x) / logit(p)              — zamiana „log-szans" na szansę i z powrotem
 *     normalQuantile(p)                   — kwantyl rozkładu normalnego standardowego
 *     logFactorial(k)                     — logarytm silni
 *
 * KONWENCJE (różnice względem scipy/numpy)
 *   - Rozkład logarytmiczno-normalny opisujemy MEDIANĄ i odchyleniem w skali logarytmicznej (σ):
 *     scipy.stats.lognorm(s = σ, scale = mediana). Średnia = mediana × e^(σ² / 2).
 *   - Odchylenia standardowe w prawdzie to odchylenia CAŁEJ populacji (bez dzielenia przez n − 1).
 *   - Czasy w minutach (sesje), sekundach (ładowanie) i milisekundach (klatki) — jak w nazwach pól.
 */
import { percentileSorted, sortedCopy } from '../stats/describe';
import { normalCdf } from '../stats/prob';
import type { Rng } from '../stats/rng';
import { zoneFrameMs } from './beforeAfter';
import {
  CRASH_CHANCE,
  HARDWARE_SHARES,
  HOURLY_RHYTHM,
  WEEKLY_RHYTHM,
  ZONES,
  type DrawMode,
  type HardwareIndex,
  type PerHardware,
  type Vec3,
  type ZoneId,
} from './defaults';
import { zoneBounds } from './station';
import {
  checkChance,
  checkCount,
  checkNonNegative,
  checkNumber,
  cumulative,
  drawCategories,
  normalizeShares,
  pickCategory,
} from './util';

// ═════════════════════════════ pomocniki ═════════════════════════════

const LOG_FACTORIAL_TABLE: number[] = [0];

/**
 * Logarytm silni: ln(k!) = ln 1 + ln 2 + … + ln k.
 * Do 255 sumujemy wprost (i zapamiętujemy), dalej wzór Stirlinga:
 *   ln(k!) ≈ k × ln k − k + ½ × ln(2π k) + 1/(12k) − 1/(360k³) + 1/(1260k⁵).
 */
export function logFactorial(k: number): number {
  if (!Number.isInteger(k) || k < 0) throw new Error(`logFactorial: k musi być nieujemną liczbą całkowitą, dostałem ${k}`);
  if (k < 256) {
    for (let j = LOG_FACTORIAL_TABLE.length; j <= k; j++) LOG_FACTORIAL_TABLE[j] = LOG_FACTORIAL_TABLE[j - 1] + Math.log(j);
    return LOG_FACTORIAL_TABLE[k];
  }
  const k2 = k * k;
  return k * Math.log(k) - k + 0.5 * Math.log(2 * Math.PI * k) + 1 / (12 * k) - 1 / (360 * k * k2) + 1 / (1260 * k * k2 * k2);
}

/**
 * Liczba z rozkładu Poissona o średniej `rate` (np. liczba błędów w sesji = tempo na minutę × minuty).
 *
 * Małe średnie (< 10) — odwracanie dystrybuanty: losujemy u z 0…1 i idziemy po kolei przez
 *   wyniki 0, 1, 2, …, dodając ich szanse, aż suma przekroczy u. Szansa następnego wyniku
 *   = szansa poprzedniego × średnia / numer wyniku.
 * Duże średnie — metoda PTRS (Hörmann 1993, ta sama co w numpy): propozycja z prostej krzywej
 *   „namiotu" i akceptacja, gdy punkt leży pod prawdziwym rozkładem. Koszt nie rośnie ze średnią.
 */
export function drawPoisson(rate: number, rng: Rng): number {
  if (!(rate >= 0) || !Number.isFinite(rate)) throw new Error(`drawPoisson: średnia musi być liczbą nieujemną, dostałem ${rate}`);
  if (rate === 0) return 0;
  if (rate < 10) {
    const u = rng.float();
    let k = 0;
    let chance = Math.exp(-rate); // szansa wyniku 0
    let total = chance;
    while (u >= total && chance > 0) {
      k++;
      chance *= rate / k;
      total += chance;
    }
    return k;
  }
  const sqrtRate = Math.sqrt(rate);
  const logRate = Math.log(rate);
  const b = 0.931 + 2.53 * sqrtRate;
  const a = -0.059 + 0.02483 * b;
  const invAlpha = 1.1239 + 1.1328 / (b - 3.4);
  const vr = 0.9277 - 3.6224 / (b - 2);
  for (;;) {
    const u = rng.float() - 0.5;
    const v = rng.float();
    const us = 0.5 - Math.abs(u);
    const k = Math.floor(((2 * a) / us + b) * u + rate + 0.43);
    if (us >= 0.07 && v <= vr) return k;
    if (k < 0 || (us < 0.013 && v > us)) continue;
    if (Math.log(v) + Math.log(invAlpha) - Math.log(a / (us * us) + b) <= -rate + k * logRate - logFactorial(k)) return k;
  }
}

/** Szansa z „log-szans": szansa = 1 / (1 + e^(−x)). (scipy.special.expit) */
export function logistic(x: number): number {
  return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x));
}

/** Log-szanse z szansy: ln( szansa / (1 − szansa) ). (scipy.special.logit) */
export function logit(p: number): number {
  return Math.log(p / (1 - p));
}

const QA = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
const QB = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
const QC = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
const QD = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];

/**
 * Kwantyl rozkładu normalnego standardowego: taka wartość z, że szansa wyniku poniżej z wynosi p.
 * (scipy.stats.norm.ppf) Przybliżenie wymierne Acklama + jeden krok poprawki Halleya
 * z dokładną dystrybuantą — wynik dokładny prawie do ostatniej cyfry.
 */
export function normalQuantile(p: number): number {
  if (!(p >= 0 && p <= 1)) throw new Error(`normalQuantile: p musi być z przedziału 0…1, dostałem ${p}`);
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  // górna połowa z symetrii: 1 − p jest wtedy liczone dokładnie, a ogon dolny liczymy precyzyjnie
  if (p > 0.5) return -normalQuantile(1 - p);
  let x: number;
  if (p < 0.02425) {
    // daleki ogon
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((QC[0] * q + QC[1]) * q + QC[2]) * q + QC[3]) * q + QC[4]) * q + QC[5]) / ((((QD[0] * q + QD[1]) * q + QD[2]) * q + QD[3]) * q + 1);
  } else {
    // środek
    const q = p - 0.5;
    const r = q * q;
    x = ((((((QA[0] * r + QA[1]) * r + QA[2]) * r + QA[3]) * r + QA[4]) * r + QA[5]) * q) / (((((QB[0] * r + QB[1]) * r + QB[2]) * r + QB[3]) * r + QB[4]) * r + 1);
  }
  // poprawka: o ile dystrybuanta w x mija się z p, przeliczone na przesunięcie x
  const error = normalCdf(x) - p;
  const u = error * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
  return x - u / (1 + (x * u) / 2);
}

/** Numer kategorii przez wyszukiwanie połówkowe w sumach narastających (szybkie przy wielu kategoriach). */
function pickCategoryFast(u: number, cum: Float64Array): number {
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (u < cum[mid]) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function checkPerHardware(name: string, values: PerHardware, check: (n: string, x: number) => void): void {
  if (!Array.isArray(values) || values.length !== 3) throw new Error(`Stacja: ${name} — potrzebne trzy liczby [słaby, średni, mocny]`);
  values.forEach((x) => check(name, x));
}

function checkPositive(name: string, x: number): void {
  if (!(x > 0) || !Number.isFinite(x)) throw new Error(`Stacja: ${name} musi być liczbą dodatnią, dostałem ${x}`);
}

// ═════════════════════════════ tabela sesji ═════════════════════════════

/** Rodzaje zdarzeń punktowych w sesji. */
export type EventKind = 'interaction' | 'teleport' | 'error' | 'stutter';
export const EVENT_KINDS: EventKind[] = ['interaction', 'teleport', 'error', 'stutter'];
export const EVENT_NAMES: Record<EventKind, string> = { interaction: 'interakcja', teleport: 'teleport', error: 'błąd', stutter: 'przycięcie' };

/**
 * Cecha, od której zależy wynik sesji (ukończone zadanie, powrót następnego dnia).
 *   'none'     — wynik od niczego nie zależy (szansa jak w ustawieniach),
 *   'hardware' — słaby sprzęt obniża szansę, mocny podnosi (wynik −1 / 0 / +1),
 *   'duration' — dłuższa sesja niż typowa na tym sprzęcie podnosi szansę (wynik z w skali logarytmicznej),
 *   'loadTime' — szybsze ładowanie podnosi szansę (minus wynik z czasu ładowania),
 *   'build'    — nowy build podnosi szansę (0 dla starego, 1 dla nowego),
 *   'crash'    — awaria obniża szansę (−1 przy awarii, 0 bez).
 */
export type OutcomeDriver = 'none' | 'hardware' | 'duration' | 'loadTime' | 'build' | 'crash';
const OUTCOME_DRIVERS: OutcomeDriver[] = ['none', 'hardware', 'duration', 'loadTime', 'build', 'crash'];

export interface TelemetryConfig {
  /** Liczba sesji. */
  sessions: number;
  /** Liczba użytkowników (część może nie mieć ani jednej sesji — wtedy nie widać ich w logach). */
  users: number;
  /**
   * Długi ogon aktywności: wagi użytkowników z rozkładu Pareto o tym wykładniku.
   * Bliżej 1 = bardziej skrajnie (1,16 → w teorii 1% użytkowników robi połowę ruchu); 3 = prawie równo.
   */
  userActivityAlpha: number;
  /** Udziały klas sprzętu WŚRÓD UŻYTKOWNIKÓW [słaby, średni, mocny]; użytkownik ma zawsze ten sam sprzęt. */
  hardwareShares: PerHardware;
  /** Liczba dni obserwacji (dzień 0 = pierwszy dzień). */
  days: number;
  /** Dzień tygodnia dnia 0 (0 = poniedziałek). */
  startWeekday: number;
  /** Dzień wdrożenia nowego buildu: sesje od tego dnia mają build numer 1. */
  deployDay: number;
  /** Wersje buildu [przed wdrożeniem, po]. */
  builds: [string, string];
  /** Mediana długości sesji w minutach dla klas sprzętu. */
  durationMedianMin: PerHardware;
  /** Rozrzut długości sesji w skali logarytmicznej (σ); większy = dłuższy ogon. */
  durationSigma: number;
  /** Mediana czasu ładowania w sekundach dla klas sprzętu. */
  loadMedianSec: PerHardware;
  /** Rozrzut czasu ładowania w skali logarytmicznej (σ). */
  loadSigma: number;
  /** Tempo zdarzeń na minutę sesji dla klas sprzętu. Liczba zdarzeń w sesji ~ Poisson(tempo × minuty). */
  eventRatePerMin: Record<EventKind, PerHardware>;
  /** Szansa awarii w sesji dla klas sprzętu. */
  crashChance: PerHardware;
  /** Podstawowa szansa ukończenia zadania (gdy cecha sterująca ma wynik 0). */
  taskChance: number;
  /** Podstawowa szansa powrotu następnego dnia. */
  returnChance: number;
  /** Od czego zależy ukończenie zadania. */
  taskDependsOn: OutcomeDriver;
  /** Od czego zależy powrót. */
  returnDependsOn: OutcomeDriver;
  /** Siła zależności: o tyle rosną log-szanse wyniku na jednostkę cechy sterującej. */
  outcomeStrength: number;
}

export const DEFAULT_TELEMETRY: TelemetryConfig = {
  sessions: 5000,
  users: 1000, // średnio 5 sesji na użytkownika, ale bardzo nierówno
  userActivityAlpha: 1.16,
  hardwareShares: HARDWARE_SHARES, // 25 / 45 / 30
  days: 28, // cztery pełne tygodnie
  startWeekday: 0,
  deployDay: 14, // dwa tygodnie przed, dwa po
  builds: ['1.4', '1.5'],
  durationMedianMin: [10, 12, 15], // na mocnym sprzęcie gra się dłużej
  durationSigma: 0.8, // średnia ≈ 1,38 × mediana
  loadMedianSec: [8, 5, 3],
  loadSigma: 0.4,
  eventRatePerMin: {
    interaction: [2, 2, 2],
    teleport: [0.5, 0.5, 0.5],
    error: [0.04, 0.02, 0.01],
    stutter: [0.3, 0.1, 0.05],
  },
  crashChance: CRASH_CHANCE, // 27 / 14 / 7%
  taskChance: 0.4,
  returnChance: 0.25,
  taskDependsOn: 'none',
  returnDependsOn: 'none',
  outcomeStrength: 0.5,
};

function resolveTelemetry(config: Partial<TelemetryConfig>): TelemetryConfig {
  const cfg: TelemetryConfig = {
    ...DEFAULT_TELEMETRY,
    ...config,
    eventRatePerMin: { ...DEFAULT_TELEMETRY.eventRatePerMin, ...(config.eventRatePerMin ?? {}) },
  };
  checkCount('liczba sesji', cfg.sessions);
  checkCount('liczba użytkowników', cfg.users);
  if (cfg.sessions > 0 && cfg.users < 1) throw new Error('Stacja: sesje potrzebują przynajmniej jednego użytkownika');
  checkPositive('wykładnik aktywności użytkowników', cfg.userActivityAlpha);
  cfg.hardwareShares = normalizeShares('udziały sprzętu', cfg.hardwareShares) as PerHardware;
  checkCount('liczba dni', cfg.days);
  if (cfg.days < 1) throw new Error('Stacja: obserwacja musi trwać przynajmniej jeden dzień');
  checkCount('dzień tygodnia startu', cfg.startWeekday);
  if (cfg.startWeekday > 6) throw new Error('Stacja: dzień tygodnia to liczba 0…6');
  checkCount('dzień wdrożenia', cfg.deployDay);
  checkPerHardware('mediana długości sesji', cfg.durationMedianMin, checkPositive);
  checkNonNegative('rozrzut długości sesji', cfg.durationSigma);
  checkPerHardware('mediana czasu ładowania', cfg.loadMedianSec, checkPositive);
  checkNonNegative('rozrzut czasu ładowania', cfg.loadSigma);
  for (const kind of EVENT_KINDS) checkPerHardware(`tempo zdarzeń ${kind}`, cfg.eventRatePerMin[kind], checkNonNegative);
  checkPerHardware('szansa awarii', cfg.crashChance, checkChance);
  checkChance('szansa ukończenia zadania', cfg.taskChance);
  checkChance('szansa powrotu', cfg.returnChance);
  if (!OUTCOME_DRIVERS.includes(cfg.taskDependsOn)) throw new Error(`Stacja: nieznana cecha ${String(cfg.taskDependsOn)}`);
  if (!OUTCOME_DRIVERS.includes(cfg.returnDependsOn)) throw new Error(`Stacja: nieznana cecha ${String(cfg.returnDependsOn)}`);
  checkNumber('siła zależności wyniku', cfg.outcomeStrength);
  return cfg;
}

/**
 * Tabela sesji. Jedna pozycja w każdej tablicy = jedna sesja; sesje są ułożone według czasu startu
 * (numer sesji rośnie z czasem). Wartości tak/nie zapisane jako 1/0.
 */
export interface TelemetryTable {
  n: number;
  /** Ustawienia, z których powstały dane (po uzupełnieniu domyślnymi; udziały znormowane). */
  config: TelemetryConfig;
  /** Numer użytkownika 0…users−1. */
  user: Uint32Array;
  /** Klasa sprzętu: 0 = słaby, 1 = średni, 2 = mocny (taka sama we wszystkich sesjach użytkownika). */
  hardware: Uint8Array;
  /** Numer buildu w `config.builds`: 0 przed wdrożeniem, 1 od dnia wdrożenia. */
  build: Uint8Array;
  /** Dzień startu 0…days−1. */
  day: Uint16Array;
  /** Dzień tygodnia: 0 = poniedziałek … 6 = niedziela. */
  weekday: Uint8Array;
  /** Godzina startu 0…23. */
  hour: Uint8Array;
  /** Chwila startu w minutach od północy dnia 0. */
  startMin: Float64Array;
  /** Długość sesji w minutach (długi ogon, logarytmiczno-normalny, zależny od sprzętu). */
  durationMin: Float64Array;
  /** Czas ładowania w sekundach. */
  loadSec: Float64Array;
  /** Liczba zdarzeń każdego rodzaju w sesji. */
  events: Record<EventKind, Uint32Array>;
  /** Czy w sesji była awaria. */
  crash: Uint8Array;
  /** Czy sesja ukończyła zadanie. */
  task: Uint8Array;
  /** Czy użytkownik wrócił następnego dnia. */
  returned: Uint8Array;
  /** PRAWDA, której nie widać w logach. */
  truth: {
    /** Waga aktywności każdego użytkownika (sumują się do 1) = oczekiwany udział w ruchu. */
    userWeight: Float64Array;
    /** Sprzęt każdego użytkownika. */
    userHardware: Uint8Array;
    /** Prawdziwa szansa ukończenia zadania dla każdej sesji. */
    taskChance: Float64Array;
    /** Prawdziwa szansa powrotu dla każdej sesji. */
    returnChance: Float64Array;
  };
}

/** Szansa każdego dnia: rytm tygodniowy sprowadzony do sumy 1. */
function dayChances(cfg: TelemetryConfig): number[] {
  const raw: number[] = [];
  for (let d = 0; d < cfg.days; d++) raw.push(WEEKLY_RHYTHM[(cfg.startWeekday + d) % 7]);
  return normalizeShares('rytm tygodniowy', raw);
}

/** Wynik cechy sterującej dla jednej sesji (skala: o ile „jednostek" przesuwa log-szanse). */
function driverScore(driver: OutcomeDriver, hw: number, zDuration: number, zLoad: number, build: number, crash: number): number {
  switch (driver) {
    case 'none':
      return 0;
    case 'hardware':
      return hw - 1;
    case 'duration':
      return zDuration;
    case 'loadTime':
      return -zLoad;
    case 'build':
      return build;
    case 'crash':
      return -crash;
  }
}

/**
 * Generuje tabelę sesji.
 *
 * Przepis (każdy krok ma własny strumień losowości, więc suwak jednego kroku nie przestawia reszty):
 *   1. użytkownicy: waga aktywności = 1 / u^(1/α) dla losowego u (rozkład Pareto), sprzęt dokładnie
 *      w udziałach z ustawień,
 *   2. start: dzień według rytmu tygodniowego, godzina według rytmu dobowego, minuta jednostajnie;
 *      sesje sortujemy według startu,
 *   3. użytkownik sesji: losowany z szansą = jego waga (aktywni mają wiele sesji),
 *   4. długość = mediana sprzętu × e^(σ × z), ładowanie tak samo,
 *   5. zdarzenia: liczba każdego rodzaju ~ Poisson(tempo na minutę × długość w minutach),
 *   6. awaria z szansą sprzętu,
 *   7. wynik: log-szanse = log-szanse podstawowe + siła × wynik cechy sterującej.
 */
export function generateTelemetry(config: Partial<TelemetryConfig>, rng: Rng): TelemetryTable {
  const cfg = resolveTelemetry(config);
  const n = cfg.sessions;
  const U = cfg.users;
  const rUsers = rng.fork(1);
  const rStart = rng.fork(2);
  const rPick = rng.fork(3);
  const rDuration = rng.fork(4);
  const rLoad = rng.fork(5);
  const rEvents = rng.fork(6);
  const rCrash = rng.fork(7);
  const rOutcome = rng.fork(8);

  // 1. użytkownicy
  const userWeight = new Float64Array(U);
  let weightSum = 0;
  for (let u = 0; u < U; u++) {
    const w = Math.pow(1 - rUsers.float(), -1 / cfg.userActivityAlpha); // u z (0, 1] → waga ≥ 1
    userWeight[u] = w;
    weightSum += w;
  }
  const userCum = new Float64Array(U);
  let acc = 0;
  for (let u = 0; u < U; u++) {
    userWeight[u] /= weightSum;
    acc += userWeight[u];
    userCum[u] = acc;
  }
  if (U > 0) userCum[U - 1] = 1;
  const userHardware = drawCategories('exact', U, cfg.hardwareShares, rUsers);

  // 2. starty
  const dayCum = cumulative(dayChances(cfg));
  const hourCum = cumulative(normalizeShares('rytm dobowy', HOURLY_RHYTHM));
  const startMin = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const d = pickCategory(rStart.float(), dayCum);
    const h = pickCategory(rStart.float(), hourCum);
    startMin[i] = d * 1440 + h * 60 + 60 * rStart.float();
  }
  startMin.sort();

  const user = new Uint32Array(n);
  const hardware = new Uint8Array(n);
  const build = new Uint8Array(n);
  const day = new Uint16Array(n);
  const weekday = new Uint8Array(n);
  const hour = new Uint8Array(n);
  const durationMin = new Float64Array(n);
  const loadSec = new Float64Array(n);
  const events = {} as Record<EventKind, Uint32Array>;
  for (const kind of EVENT_KINDS) events[kind] = new Uint32Array(n);
  const crash = new Uint8Array(n);
  const task = new Uint8Array(n);
  const returned = new Uint8Array(n);
  const taskChance = new Float64Array(n);
  const returnChance = new Float64Array(n);
  const taskLogit = logit(cfg.taskChance);
  const returnLogit = logit(cfg.returnChance);
  const rates = EVENT_KINDS.map((k) => cfg.eventRatePerMin[k]);

  for (let i = 0; i < n; i++) {
    const d = Math.floor(startMin[i] / 1440);
    day[i] = d;
    weekday[i] = (cfg.startWeekday + d) % 7;
    hour[i] = Math.floor((startMin[i] - d * 1440) / 60);
    build[i] = d >= cfg.deployDay ? 1 : 0;

    // 3. kto
    const u = pickCategoryFast(rPick.float(), userCum);
    user[i] = u;
    const hw = userHardware[u];
    hardware[i] = hw;

    // 4. jak długo
    const zDuration = rDuration.normal();
    durationMin[i] = cfg.durationMedianMin[hw] * Math.exp(cfg.durationSigma * zDuration);
    const zLoad = rLoad.normal();
    loadSec[i] = cfg.loadMedianSec[hw] * Math.exp(cfg.loadSigma * zLoad);

    // 5. zdarzenia
    for (let k = 0; k < EVENT_KINDS.length; k++) events[EVENT_KINDS[k]][i] = drawPoisson(rates[k][hw] * durationMin[i], rEvents);

    // 6. awaria
    crash[i] = rCrash.float() < cfg.crashChance[hw] ? 1 : 0;

    // 7. wynik sesji
    const pTask = cfg.taskChance === 0 || cfg.taskChance === 1
      ? cfg.taskChance
      : logistic(taskLogit + cfg.outcomeStrength * driverScore(cfg.taskDependsOn, hw, zDuration, zLoad, build[i], crash[i]));
    const pReturn = cfg.returnChance === 0 || cfg.returnChance === 1
      ? cfg.returnChance
      : logistic(returnLogit + cfg.outcomeStrength * driverScore(cfg.returnDependsOn, hw, zDuration, zLoad, build[i], crash[i]));
    taskChance[i] = pTask;
    returnChance[i] = pReturn;
    task[i] = rOutcome.float() < pTask ? 1 : 0;
    returned[i] = rOutcome.float() < pReturn ? 1 : 0;
  }

  return {
    n,
    config: cfg,
    user,
    hardware,
    build,
    day,
    weekday,
    hour,
    startMin,
    durationMin,
    loadSec,
    events,
    crash,
    task,
    returned,
    truth: { userWeight, userHardware, taskChance, returnChance },
  };
}

/** Prawda o tabeli sesji — wyliczona wprost z ustawień, bez losowania. */
export interface TelemetryTruth {
  /** Udziały klas sprzętu (wśród użytkowników, a więc i — w oczekiwaniu — wśród sesji). */
  hardwareShares: PerHardware;
  /** Mediana długości sesji (min) w klasach. */
  durationMedianMin: PerHardware;
  /** Średnia długość = mediana × e^(σ² / 2). */
  durationMeanMin: PerHardware;
  /** 95. percentyl długości = mediana × e^(σ × 1,645). */
  durationP95Min: PerHardware;
  /** Średnia długość w całym świecie = suma po klasach (udział × średnia klasy). */
  durationMeanOverall: number;
  /** Mediana i średnia czasu ładowania (s) w klasach. */
  loadMedianSec: PerHardware;
  loadMeanSec: PerHardware;
  loadMeanOverall: number;
  /** Oczekiwana liczba zdarzeń na sesję = tempo × średnia długość, w klasach. */
  eventsPerSession: Record<EventKind, PerHardware>;
  /** To samo dla całego świata (średnia ważona udziałami klas). */
  eventsPerSessionOverall: Record<EventKind, number>;
  /**
   * Tempo w całym świecie liczone poprawnie: wszystkie zdarzenia / wszystkie minuty
   * = suma (udział × tempo × średnia długość) / suma (udział × średnia długość). To NIE jest zwykła średnia temp.
   */
  eventsPerMinuteOverall: Record<EventKind, number>;
  /** Szansa awarii w całym świecie. */
  crashOverall: number;
  /** Średnia liczba sesji na użytkownika (wliczając tych bez sesji). */
  sessionsPerUser: number;
  /** W teorii (nieskończenie wielu użytkowników): jaką część ruchu robi 1% najaktywniejszych. */
  topOnePercentShare: number;
  /** Szansa dnia i godziny startu. */
  dayChance: number[];
  hourChance: number[];
  /** Szansa ukończenia zadania w klasach sprzętu — gdy zależy od sprzętu albo od niczego; inaczej null (patrz truth w tabeli). */
  taskChanceByHardware: PerHardware | null;
  /** To samo dla powrotu. */
  returnChanceByHardware: PerHardware | null;
}

export function telemetryTruth(config: Partial<TelemetryConfig> = {}): TelemetryTruth {
  const cfg = resolveTelemetry(config);
  const s = cfg.hardwareShares;
  const per = (f: (h: number) => number): PerHardware => [f(0), f(1), f(2)];
  const weighted = (v: PerHardware): number => s[0] * v[0] + s[1] * v[1] + s[2] * v[2];
  const z95 = normalQuantile(0.95);
  const durationMeanMin = per((h) => cfg.durationMedianMin[h] * Math.exp((cfg.durationSigma * cfg.durationSigma) / 2));
  const loadMeanSec = per((h) => cfg.loadMedianSec[h] * Math.exp((cfg.loadSigma * cfg.loadSigma) / 2));
  const eventsPerSession = {} as Record<EventKind, PerHardware>;
  const eventsPerSessionOverall = {} as Record<EventKind, number>;
  const eventsPerMinuteOverall = {} as Record<EventKind, number>;
  const durationMeanOverall = weighted(durationMeanMin);
  for (const kind of EVENT_KINDS) {
    eventsPerSession[kind] = per((h) => cfg.eventRatePerMin[kind][h] * durationMeanMin[h]);
    eventsPerSessionOverall[kind] = weighted(eventsPerSession[kind]);
    eventsPerMinuteOverall[kind] = eventsPerSessionOverall[kind] / durationMeanOverall;
  }
  const byHardware = (base: number, driver: OutcomeDriver): PerHardware | null => {
    if (driver === 'none') return [base, base, base];
    if (driver !== 'hardware') return null;
    if (base === 0 || base === 1) return [base, base, base];
    return per((h) => logistic(logit(base) + cfg.outcomeStrength * (h - 1)));
  };
  return {
    hardwareShares: [s[0], s[1], s[2]],
    durationMedianMin: [...cfg.durationMedianMin],
    durationMeanMin,
    durationP95Min: per((h) => cfg.durationMedianMin[h] * Math.exp(cfg.durationSigma * z95)),
    durationMeanOverall,
    loadMedianSec: [...cfg.loadMedianSec],
    loadMeanSec,
    loadMeanOverall: weighted(loadMeanSec),
    eventsPerSession,
    eventsPerSessionOverall,
    eventsPerMinuteOverall,
    crashOverall: weighted(cfg.crashChance),
    sessionsPerUser: cfg.users > 0 ? cfg.sessions / cfg.users : NaN,
    topOnePercentShare: paretoTopShare(0.01, cfg.userActivityAlpha),
    dayChance: dayChances(cfg),
    hourChance: normalizeShares('rytm dobowy', HOURLY_RHYTHM),
    taskChanceByHardware: byHardware(cfg.taskChance, cfg.taskDependsOn),
    returnChanceByHardware: byHardware(cfg.returnChance, cfg.returnDependsOn),
  };
}

/** Liczba sesji każdego użytkownika (pozycja = numer użytkownika). */
export function sessionsPerUser(table: TelemetryTable): Uint32Array {
  const counts = new Uint32Array(table.config.users);
  for (let i = 0; i < table.n; i++) counts[table.user[i]]++;
  return counts;
}

/**
 * Jaką część ruchu robi najaktywniejszy ułamek użytkowników.
 * Wzór słowny: ustaw użytkowników od najaktywniejszego; weź pierwsze (ułamek × liczba użytkowników,
 * zaokrąglone w górę, co najmniej 1); udział = ich ruch / cały ruch.
 * Działa dla liczby sesji (sessionsPerUser) i dla wag (truth.userWeight).
 */
export function topUsersShare(perUser: ArrayLike<number>, fraction: number): number {
  checkChance('ułamek użytkowników', fraction);
  const n = perUser.length;
  if (n === 0) return NaN;
  const sorted = sortedCopy(perUser); // rosnąco
  const take = Math.max(1, Math.ceil(fraction * n - 1e-9));
  let top = 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    total += sorted[i];
    if (i >= n - take) top += sorted[i];
  }
  return total > 0 ? top / total : NaN;
}

/**
 * Teoria rozkładu Pareto: najaktywniejszy ułamek f użytkowników robi f^(1 − 1/α) całego ruchu
 * (dla α > 1; przy α ≤ 1 średnia nie istnieje i w granicy cały ruch robi garstka — wynik 1).
 */
export function paretoTopShare(fraction: number, alpha: number): number {
  checkChance('ułamek użytkowników', fraction);
  checkPositive('wykładnik', alpha);
  if (alpha <= 1) return fraction > 0 ? 1 : 0;
  return Math.pow(fraction, 1 - 1 / alpha);
}

// ═════════════════════════════ czasy klatek ═════════════════════════════

/** Odcinek sesji spędzony w jednej strefie. */
export interface FrameSegment {
  zone: ZoneId;
  /** Ile sekund trwa odcinek. */
  seconds: number;
}

export interface FrameSeriesConfig {
  /** Klasa sprzętu sesji. */
  hardware: HardwareIndex;
  /** Kolejne odcinki sesji. */
  segments: FrameSegment[];
  /** Drganie czasu klatki: odchylenie w skali logarytmicznej (0,1 ≈ ±10%). */
  jitter: number;
  /** Autokorelacja: jak bardzo kolejna klatka przypomina poprzednią (0 = wcale, blisko 1 = bardzo). */
  autocorrelation: number;
  /** Szansa przycięcia w pojedynczej klatce. */
  stutterChance: number;
  /** O ile milisekund przycięta klatka jest dłuższa. */
  stutterMs: number;
}

export const DEFAULT_FRAME_SERIES: FrameSeriesConfig = {
  hardware: 1,
  segments: [{ zone: 'arena', seconds: 60 }], // Arena na średnim sprzęcie: 20 ms, czyli 50 FPS
  jitter: 0.1,
  autocorrelation: 0.9,
  stutterChance: 0.01, // 1 klatka na 100…
  stutterMs: 100, // …dłuższa o 100 ms: średnia klatka 20 + 0,01 × 100 = 21 ms
};

/**
 * Trzy odcinki do lekcji 12.8 („policz średni FPS z trzech odcinków dwiema metodami") na średnim sprzęcie
 * bez przycięć: Taras 2 min (100 FPS), Hol 1 min (80 FPS), Arena 1 min (50 FPS).
 * Zła średnia FPS odcinków = (100 + 80 + 50) / 3 ≈ 76,7; dobra = 19 800 klatek / 240 s = 82,5.
 */
export const THREE_SEGMENTS: FrameSegment[] = [
  { zone: 'taras', seconds: 120 },
  { zone: 'hol', seconds: 60 },
  { zone: 'arena', seconds: 60 },
];

function resolveFrames(config: Partial<FrameSeriesConfig>): FrameSeriesConfig {
  const cfg = { ...DEFAULT_FRAME_SERIES, ...config };
  if (![0, 1, 2].includes(cfg.hardware)) throw new Error(`Stacja: nieznana klasa sprzętu ${cfg.hardware}`);
  if (!Array.isArray(cfg.segments) || cfg.segments.length === 0) throw new Error('Stacja: potrzebny przynajmniej jeden odcinek');
  for (const s of cfg.segments) {
    if (!ZONES.some((z) => z.id === s.zone)) throw new Error(`Stacja: nieznana strefa ${String(s.zone)}`);
    checkNonNegative('długość odcinka', s.seconds);
  }
  checkNonNegative('drganie', cfg.jitter);
  if (!(cfg.autocorrelation >= 0 && cfg.autocorrelation < 1)) throw new Error('Stacja: autokorelacja musi być z przedziału 0…1 (bez 1)');
  checkChance('szansa przycięcia', cfg.stutterChance);
  checkNonNegative('długość przycięcia', cfg.stutterMs);
  return cfg;
}

/** Seria czasów klatek jednej sesji. */
export interface FrameSeries {
  config: FrameSeriesConfig;
  /** Liczba klatek. */
  n: number;
  /** Czas każdej klatki (ms). */
  frameMs: Float64Array;
  /** Numer odcinka (pozycja w config.segments), w którym narysowano klatkę. */
  segment: Uint16Array;
  /** Czy klatka jest przycięciem. */
  stutter: Uint8Array;
  /** Chwila początku klatki (ms od początku sesji). */
  startMs: Float64Array;
  /** PRAWDA: czas klatki bez przycięcia (sam rytm strefy, sprzętu i drgania). */
  smoothMs: Float64Array;
}

/**
 * Generuje serię czasów klatek.
 *
 * Przepis dla każdej klatki:
 *   odchylenie = autokorelacja × poprzednie odchylenie + √(1 − autokorelacja²) × drganie × z
 *     (tak zbudowane odchylenie ma zawsze ten sam rozrzut: „drganie", a sąsiednie klatki są podobne),
 *   czas gładki = czas strefy na tym sprzęcie × e^(odchylenie − drganie² / 2)
 *     (odjęcie drganie²/2 sprawia, że ŚREDNIA czasu gładkiego to dokładnie czas strefy),
 *   z szansą przycięcia: czas klatki = czas gładki + długość przycięcia.
 * Klatki rysujemy, dopóki odcinek się nie skończy (ostatnia klatka może wystawać poza odcinek).
 */
export function generateFrameSeries(config: Partial<FrameSeriesConfig>, rng: Rng): FrameSeries {
  const cfg = resolveFrames(config);
  const rJitter = rng.fork(1);
  const rStutter = rng.fork(2);
  const phi = cfg.autocorrelation;
  const sigma = cfg.jitter;
  const innovation = Math.sqrt(1 - phi * phi) * sigma;
  const meanFix = (sigma * sigma) / 2;

  // pojemność na zapas: tyle klatek, ile wyszłoby przy najkrótszej możliwej klatce
  let capacity = 16;
  let frameMs = new Float64Array(capacity);
  let segment = new Uint16Array(capacity);
  let stutter = new Uint8Array(capacity);
  let startMs = new Float64Array(capacity);
  let smoothMs = new Float64Array(capacity);
  const grow = (): void => {
    capacity *= 2;
    const f = new Float64Array(capacity); f.set(frameMs); frameMs = f;
    const s = new Uint16Array(capacity); s.set(segment); segment = s;
    const st = new Uint8Array(capacity); st.set(stutter); stutter = st;
    const t = new Float64Array(capacity); t.set(startMs); startMs = t;
    const sm = new Float64Array(capacity); sm.set(smoothMs); smoothMs = sm;
  };

  let n = 0;
  let deviation = sigma * rJitter.normal(); // start już „rozkręcony" (stacjonarny)
  let clock = 0;
  let segmentEnd = 0;
  for (let k = 0; k < cfg.segments.length; k++) {
    const base = zoneFrameMs(cfg.segments[k].zone, cfg.hardware);
    segmentEnd += cfg.segments[k].seconds * 1000;
    while (clock < segmentEnd) {
      if (n === capacity) grow();
      if (n > 0) deviation = phi * deviation + innovation * rJitter.normal();
      const smooth = base * Math.exp(deviation - meanFix);
      const isStutter = rStutter.float() < cfg.stutterChance;
      const ms = isStutter ? smooth + cfg.stutterMs : smooth;
      frameMs[n] = ms;
      smoothMs[n] = smooth;
      stutter[n] = isStutter ? 1 : 0;
      segment[n] = k;
      startMs[n] = clock;
      clock += ms;
      n++;
    }
  }
  return {
    config: cfg,
    n,
    frameMs: frameMs.slice(0, n),
    segment: segment.slice(0, n),
    stutter: stutter.slice(0, n),
    startMs: startMs.slice(0, n),
    smoothMs: smoothMs.slice(0, n),
  };
}

/** Prawda o jednym odcinku serii klatek. */
export interface FrameSegmentTruth {
  zone: ZoneId;
  seconds: number;
  /** Czas strefy na tym sprzęcie = średni czas gładkiej klatki (ms). */
  baseMs: number;
  /** Mediana gładkiej klatki = czas strefy × e^(−drganie² / 2). */
  medianSmoothMs: number;
  /** Średni czas klatki z przycięciami = czas strefy + szansa przycięcia × długość przycięcia. */
  meanFrameMs: number;
  /** Prawdziwy FPS odcinka = 1000 / średni czas klatki. */
  fps: number;
  /** Oczekiwana liczba klatek ≈ długość odcinka w ms / średni czas klatki. */
  expectedFrames: number;
}

export interface FrameSeriesTruth {
  segments: FrameSegmentTruth[];
  /** Prawdziwy FPS całej sesji = wszystkie klatki / cały czas = suma oczekiwanych klatek / sekundy. */
  fpsOverall: number;
  /** ZŁY „średni FPS": zwykła średnia z FPS odcinków (każdy odcinek tyle samo waży, bez względu na liczbę klatek). */
  fpsMeanOfSegments: number;
  /** Korelacja odchyleń sąsiednich klatek (w skali logarytmicznej) = autokorelacja; po k klatkach: autokorelacja^k. */
  lag1Correlation: number;
}

export function frameSeriesTruth(config: Partial<FrameSeriesConfig> = {}): FrameSeriesTruth {
  const cfg = resolveFrames(config);
  const segments = cfg.segments.map((s): FrameSegmentTruth => {
    const baseMs = zoneFrameMs(s.zone, cfg.hardware);
    const meanFrameMs = baseMs + cfg.stutterChance * cfg.stutterMs;
    return {
      zone: s.zone,
      seconds: s.seconds,
      baseMs,
      medianSmoothMs: baseMs * Math.exp((-cfg.jitter * cfg.jitter) / 2),
      meanFrameMs,
      fps: 1000 / meanFrameMs,
      expectedFrames: (s.seconds * 1000) / meanFrameMs,
    };
  });
  let frames = 0;
  let seconds = 0;
  let fpsSum = 0;
  for (const s of segments) {
    frames += s.expectedFrames;
    seconds += s.seconds;
    fpsSum += s.fps;
  }
  return {
    segments,
    fpsOverall: seconds > 0 ? frames / seconds : NaN,
    fpsMeanOfSegments: fpsSum / segments.length,
    lag1Correlation: cfg.autocorrelation,
  };
}

/** Podsumowanie czasów klatek. */
export interface FrameStats {
  frames: number;
  /** Łączny czas (ms). */
  totalMs: number;
  /** Średni czas klatki = łączny czas / liczba klatek. */
  meanFrameMs: number;
  medianMs: number;
  p95Ms: number;
  p99Ms: number;
  /** DOBRY średni FPS = liczba klatek / łączny czas w sekundach (= 1000 / średni czas klatki). */
  fps: number;
  /** ZŁY średni FPS = średnia z „chwilowych FPS" (1000 / czas klatki). Zawyża wynik, bo szybkie klatki dają duże liczby. */
  fpsMeanOfInstant: number;
  /** Średni czas 1% najdłuższych klatek (najdłuższe ⌈n / 100⌉ klatek). */
  worstOnePercentMs: number;
  /** „1% low" = 1000 / średni czas 1% najdłuższych klatek (konwencja benchmarków gier). */
  onePercentLowFps: number;
  /** Inna spotykana konwencja „1% low": 1000 / 99. percentyl czasu klatki. */
  fpsAtP99: number;
}

/**
 * Średni FPS liczony dobrze i źle, percentyle i „1% najgorszych".
 * Percentyle: interpolacja liniowa jak w numpy (np.percentile). Pusta seria → NaN wszędzie (frames = 0).
 */
export function frameStats(frameMs: ArrayLike<number>): FrameStats {
  const n = frameMs.length;
  if (n === 0) {
    return { frames: 0, totalMs: 0, meanFrameMs: NaN, medianMs: NaN, p95Ms: NaN, p99Ms: NaN, fps: NaN, fpsMeanOfInstant: NaN, worstOnePercentMs: NaN, onePercentLowFps: NaN, fpsAtP99: NaN };
  }
  let totalMs = 0;
  let instantSum = 0;
  for (let i = 0; i < n; i++) {
    totalMs += frameMs[i];
    instantSum += 1000 / frameMs[i];
  }
  const sorted = sortedCopy(frameMs);
  const worstCount = Math.ceil(n / 100);
  let worstSum = 0;
  for (let i = n - worstCount; i < n; i++) worstSum += sorted[i];
  const worstOnePercentMs = worstSum / worstCount;
  const p99Ms = percentileSorted(sorted, 99);
  return {
    frames: n,
    totalMs,
    meanFrameMs: totalMs / n,
    medianMs: percentileSorted(sorted, 50),
    p95Ms: percentileSorted(sorted, 95),
    p99Ms,
    fps: n / (totalMs / 1000),
    fpsMeanOfInstant: instantSum / n,
    worstOnePercentMs,
    onePercentLowFps: 1000 / worstOnePercentMs,
    fpsAtP99: 1000 / p99Ms,
  };
}

/** FPS w odcinkach. */
export interface SegmentFps {
  perSegment: { frames: number; totalMs: number; fps: number }[];
  /** ZŁA średnia: zwykła średnia z FPS odcinków. */
  meanOfSegmentFps: number;
  /** DOBRA średnia: wszystkie klatki / cały czas. */
  overallFps: number;
}

/**
 * FPS każdego odcinka = klatki odcinka / czas odcinka w sekundach, i dwie średnie z całości.
 * Odcinki bez klatek są pomijane w złej średniej.
 */
export function fpsBySegment(frameMs: ArrayLike<number>, segment: ArrayLike<number>): SegmentFps {
  if (frameMs.length !== segment.length) throw new Error('Stacja: czasy klatek i numery odcinków muszą mieć tę samą długość');
  let segments = 0;
  for (let i = 0; i < segment.length; i++) segments = Math.max(segments, segment[i] + 1);
  const frames = new Array<number>(segments).fill(0);
  const total = new Array<number>(segments).fill(0);
  let allMs = 0;
  for (let i = 0; i < frameMs.length; i++) {
    frames[segment[i]]++;
    total[segment[i]] += frameMs[i];
    allMs += frameMs[i];
  }
  const perSegment = frames.map((f, k) => ({ frames: f, totalMs: total[k], fps: f > 0 ? f / (total[k] / 1000) : NaN }));
  const used = perSegment.filter((s) => s.frames > 0);
  return {
    perSegment,
    meanOfSegmentFps: used.length > 0 ? used.reduce((a, s) => a + s.fps, 0) / used.length : NaN,
    overallFps: frameMs.length > 0 ? frameMs.length / (allMs / 1000) : NaN,
  };
}

// ═════════════════════════════ wiele próbek na sesję ═════════════════════════════

export interface ClusteredSamplesConfig {
  /** Liczba sesji. */
  sessions: number;
  /** Liczba próbek w każdej sesji. */
  samplesPerSession: number;
  /** Średnia wszystkich próbek (np. czas klatki w ms). */
  mean: number;
  /** Całkowity rozrzut pojedynczej próbki (odchylenie standardowe). */
  totalSd: number;
  /**
   * Korelacja wewnątrz sesji (ICC, 0…1): jaka część rozrzutu próbek to różnice MIĘDZY sesjami.
   * 0 = próbki z jednej sesji są niezależne; 1 = w sesji wszystkie próbki są identyczne.
   */
  withinSessionCorrelation: number;
}

export const DEFAULT_CLUSTERED: ClusteredSamplesConfig = {
  sessions: 20,
  samplesPerSession: 50, // 1000 próbek…
  mean: 20,
  totalSd: 4,
  withinSessionCorrelation: 0.5, // …a efekt schematu 1 + 49 × 0,5 = 25,5: to „naprawdę" ok. 39 obserwacji
};

function resolveClustered(config: Partial<ClusteredSamplesConfig>): ClusteredSamplesConfig {
  const cfg = { ...DEFAULT_CLUSTERED, ...config };
  checkCount('liczba sesji', cfg.sessions);
  checkCount('liczba próbek na sesję', cfg.samplesPerSession);
  checkNumber('średnia', cfg.mean);
  checkNonNegative('rozrzut', cfg.totalSd);
  checkChance('korelacja wewnątrz sesji', cfg.withinSessionCorrelation);
  return cfg;
}

export interface ClusteredSamples {
  config: ClusteredSamplesConfig;
  /** Liczba próbek. */
  n: number;
  /** Numer sesji każdej próbki (próbki sesji leżą obok siebie). */
  session: Uint32Array;
  /** Wartość próbki. */
  value: Float64Array;
  /** PRAWDA: poziom każdej sesji (pozycja = numer sesji). */
  sessionLevel: Float64Array;
}

/**
 * Próbki zgrupowane w sesjach.
 *   poziom sesji = średnia + √ICC × rozrzut × z₁           (wspólny dla wszystkich próbek sesji)
 *   próbka       = poziom sesji + √(1 − ICC) × rozrzut × z₂
 * Rozrzut pojedynczej próbki wynosi wtedy dokładnie „rozrzut", a korelacja dwóch próbek z tej samej sesji — ICC.
 */
export function generateClusteredSamples(config: Partial<ClusteredSamplesConfig>, rng: Rng): ClusteredSamples {
  const cfg = resolveClustered(config);
  const rLevel = rng.fork(1);
  const rSample = rng.fork(2);
  const S = cfg.sessions;
  const m = cfg.samplesPerSession;
  const between = Math.sqrt(cfg.withinSessionCorrelation) * cfg.totalSd;
  const within = Math.sqrt(1 - cfg.withinSessionCorrelation) * cfg.totalSd;
  const session = new Uint32Array(S * m);
  const value = new Float64Array(S * m);
  const sessionLevel = new Float64Array(S);
  for (let s = 0; s < S; s++) {
    const level = cfg.mean + between * rLevel.normal();
    sessionLevel[s] = level;
    for (let j = 0; j < m; j++) {
      session[s * m + j] = s;
      value[s * m + j] = level + within * rSample.normal();
    }
  }
  return { config: cfg, n: S * m, session, value, sessionLevel };
}

export interface ClusteredSamplesTruth {
  /** Efekt schematu = 1 + (próbek na sesję − 1) × ICC. */
  designEffect: number;
  /** Efektywna liczebność = liczba próbek / efekt schematu. */
  effectiveN: number;
  /** Prawdziwy błąd standardowy średniej = rozrzut × √( (ICC + (1 − ICC) / próbek na sesję) / sesje ). */
  seMean: number;
  /** BŁĘDNY błąd standardowy, gdy każdą próbkę uznać za niezależną = rozrzut / √(liczba próbek). */
  naiveSeMean: number;
}

export function clusteredSamplesTruth(config: Partial<ClusteredSamplesConfig> = {}): ClusteredSamplesTruth {
  const cfg = resolveClustered(config);
  const n = cfg.sessions * cfg.samplesPerSession;
  const icc = cfg.withinSessionCorrelation;
  const designEffect = 1 + (cfg.samplesPerSession - 1) * icc;
  return {
    designEffect,
    effectiveN: n / designEffect,
    seMean: cfg.totalSd * Math.sqrt((icc + (1 - icc) / cfg.samplesPerSession) / cfg.sessions),
    naiveSeMean: cfg.totalSd / Math.sqrt(n),
  };
}

// ═════════════════════════════ mieszanka dwóch garbów ═════════════════════════════

export interface MixtureConfig {
  /** Liczba pomiarów. */
  n: number;
  mode: DrawMode;
  /** Strefa: czas klatki garbów to czas strefy na słabym i mocnym sprzęcie. */
  zone: ZoneId;
  /** Udział słabego sprzętu (reszta to mocny). */
  weakShare: number;
  /** Rozrzut każdego garbu (ms). */
  sdMs: number;
}

export const DEFAULT_MIXTURE: MixtureConfig = {
  n: 1000,
  mode: 'exact', // dokładnie 400 słabych i 600 mocnych
  zone: 'arena', // garby w 25 ms (słaby) i 16 ms (mocny)
  weakShare: 0.4,
  sdMs: 2,
};

function resolveMixture(config: Partial<MixtureConfig>): MixtureConfig {
  const cfg = { ...DEFAULT_MIXTURE, ...config };
  checkCount('liczba pomiarów', cfg.n);
  if (!ZONES.some((z) => z.id === cfg.zone)) throw new Error(`Stacja: nieznana strefa ${String(cfg.zone)}`);
  checkChance('udział słabego sprzętu', cfg.weakShare);
  checkPositive('rozrzut garbu', cfg.sdMs);
  return cfg;
}

export interface Mixture {
  config: MixtureConfig;
  /** Czas klatki (ms). */
  value: Float64Array;
  /** PRAWDA: z którego garbu pochodzi pomiar (0 = słaby, 2 = mocny — numer klasy sprzętu). */
  hardware: Uint8Array;
}

/** Mieszanka: najpierw losujemy klasę sprzętu, potem wartość z dzwonu tej klasy. */
export function generateMixture(config: Partial<MixtureConfig>, rng: Rng): Mixture {
  const cfg = resolveMixture(config);
  const rClass = rng.fork(1);
  const rValue = rng.fork(2);
  const hardware = drawCategories(cfg.mode, cfg.n, [cfg.weakShare, 0, 1 - cfg.weakShare], rClass);
  const means = [zoneFrameMs(cfg.zone, 0), 0, zoneFrameMs(cfg.zone, 2)];
  const value = new Float64Array(cfg.n);
  for (let i = 0; i < cfg.n; i++) value[i] = means[hardware[i]] + cfg.sdMs * rValue.normal();
  return { config: cfg, value, hardware };
}

export interface MixtureTruth {
  /** Środki garbów [słaby, mocny] (ms). */
  means: [number, number];
  /** Udziały garbów [słaby, mocny]. */
  shares: [number, number];
  sd: number;
  /** Średnia mieszanki = udział słabego × środek słabego + udział mocnego × środek mocnego. */
  mean: number;
  /**
   * Wariancja mieszanki = rozrzut wewnątrz garbów + rozrzut między garbami
   * = sd² + udział słabego × udział mocnego × (różnica środków)².
   */
  variance: number;
  totalSd: number;
}

export function mixtureTruth(config: Partial<MixtureConfig> = {}): MixtureTruth {
  const cfg = resolveMixture(config);
  const m0 = zoneFrameMs(cfg.zone, 0);
  const m2 = zoneFrameMs(cfg.zone, 2);
  const w = cfg.weakShare;
  const variance = cfg.sdMs * cfg.sdMs + w * (1 - w) * (m0 - m2) * (m0 - m2);
  return { means: [m0, m2], shares: [w, 1 - w], sd: cfg.sdMs, mean: w * m0 + (1 - w) * m2, variance, totalSd: Math.sqrt(variance) };
}

/** Wysokość krzywej mieszanki w x = udział słabego × dzwon słabego(x) + udział mocnego × dzwon mocnego(x). */
export function mixtureDensity(x: number, config: Partial<MixtureConfig> = {}): number {
  const t = mixtureTruth(config);
  const bell = (mu: number): number => Math.exp(-0.5 * ((x - mu) / t.sd) ** 2) / (t.sd * Math.sqrt(2 * Math.PI));
  return t.shares[0] * bell(t.means[0]) + t.shares[1] * bell(t.means[1]);
}

/** Pole pod krzywą mieszanki na lewo od x (szansa wyniku poniżej x). */
export function mixtureCdf(x: number, config: Partial<MixtureConfig> = {}): number {
  const t = mixtureTruth(config);
  return t.shares[0] * normalCdf(x, t.means[0], t.sd) + t.shares[1] * normalCdf(x, t.means[1], t.sd);
}

// ═════════════════════════════ pary powiązanych zmiennych ═════════════════════════════

/**
 * Kształt zależności y od x.
 *   'linear'           — prosta: y rośnie równo z x,
 *   'curvedIncreasing' — krzywa stale rosnąca (wykładnicza): rangi zgodne, Pearson zaniża siłę,
 *   'uShape'           — litera U: silna zależność, a korelacja Pearsona i Spearmana równe 0,
 *   'none'             — brak związku.
 */
export type PairShape = 'linear' | 'curvedIncreasing' | 'uShape' | 'none';

export interface RelatedPairConfig {
  n: number;
  shape: PairShape;
  /** Siła zależności w ukrytej skali dzwonu (−1…1); przy 'none' ignorowana. */
  strength: number;
  /** Zakrzywienie dla 'curvedIncreasing' (0 = prawie prosta, 1,5 = mocno wygięta). */
  curvature: number;
  /** x: średnia i rozrzut (np. liczba obiektów w kadrze). */
  xMean: number;
  xSd: number;
  /** y: średnia i rozrzut (np. czas klatki w ms). Przy 'curvedIncreasing' y ma średnią yMean, a rozrzut wynika z zakrzywienia. */
  yMean: number;
  ySd: number;
  /** Podpisy osi. */
  xLabel: string;
  yLabel: string;
}

export const DEFAULT_PAIR: RelatedPairConfig = {
  n: 200,
  shape: 'linear',
  strength: 0.7,
  curvature: 1,
  xMean: 500,
  xSd: 100,
  yMean: 20,
  ySd: 4,
  xLabel: 'obiekty w kadrze',
  yLabel: 'czas klatki (ms)',
};

function resolvePair(config: Partial<RelatedPairConfig>): RelatedPairConfig {
  const cfg = { ...DEFAULT_PAIR, ...config };
  checkCount('liczba par', cfg.n);
  if (!['linear', 'curvedIncreasing', 'uShape', 'none'].includes(cfg.shape)) throw new Error(`Stacja: nieznany kształt ${String(cfg.shape)}`);
  if (!(cfg.strength >= -1 && cfg.strength <= 1)) throw new Error('Stacja: siła zależności musi być z przedziału −1…1');
  checkNonNegative('zakrzywienie', cfg.curvature);
  checkNumber('średnia x', cfg.xMean);
  checkNonNegative('rozrzut x', cfg.xSd);
  checkNumber('średnia y', cfg.yMean);
  checkNonNegative('rozrzut y', cfg.ySd);
  return cfg;
}

export interface RelatedPair {
  config: RelatedPairConfig;
  x: Float64Array;
  y: Float64Array;
}

/**
 * Pary (x, y). Przepis w ukrytej skali dzwonu (zx, e — dwa niezależne wyniki z):
 *   linear:           y = średnia y + rozrzut y × ( siła × zx + √(1 − siła²) × e )
 *   curvedIncreasing: ukryte = siła × zx + √(1 − siła²) × e;  y = średnia y × e^(zakrzywienie × ukryte − zakrzywienie² / 2)
 *   uShape:           y = średnia y + rozrzut y × ( siła × (zx² − 1) / √2 + √(1 − siła²) × e )
 *   none:             y = średnia y + rozrzut y × e
 *   zawsze:           x = średnia x + rozrzut x × zx
 */
export function generateRelatedPair(config: Partial<RelatedPairConfig>, rng: Rng): RelatedPair {
  const cfg = resolvePair(config);
  const r = cfg.shape === 'none' ? 0 : cfg.strength;
  const rest = Math.sqrt(1 - r * r);
  const c = cfg.curvature;
  const x = new Float64Array(cfg.n);
  const y = new Float64Array(cfg.n);
  for (let i = 0; i < cfg.n; i++) {
    const zx = rng.normal();
    const e = rng.normal();
    x[i] = cfg.xMean + cfg.xSd * zx;
    if (cfg.shape === 'curvedIncreasing') {
      y[i] = cfg.yMean * Math.exp(c * (r * zx + rest * e) - (c * c) / 2);
    } else if (cfg.shape === 'uShape') {
      y[i] = cfg.yMean + cfg.ySd * (r * ((zx * zx - 1) / Math.SQRT2) + rest * e);
    } else {
      y[i] = cfg.yMean + cfg.ySd * (r * zx + rest * e);
    }
  }
  return { config: cfg, x, y };
}

export interface RelatedPairTruth {
  /** Prawdziwa korelacja Pearsona (liniowa) w całej populacji. */
  pearson: number;
  /** Prawdziwa korelacja rang Spearmana. */
  spearman: number;
  /** Prawdziwe tau Kendalla. */
  kendall: number;
  /** Siła zależności w ukrytej skali (to, co ustawił suwak). */
  strength: number;
}

/**
 * Prawdziwe korelacje dla kształtu.
 *   linear:  Pearson = siła;  Spearman = (6/π) × arcsin(siła / 2);  Kendall = (2/π) × arcsin(siła)
 *   curvedIncreasing: rangi jak przy linear (krzywa rosnąca nie zmienia kolejności), a
 *            Pearson = zakrzywienie × siła / √(e^(zakrzywienie²) − 1) — zawsze mniej niż siła
 *   uShape, none: wszystkie trzy równe 0 (w U zależność jest, ale nie jest „rosnąca ani malejąca")
 */
export function relatedPairTruth(config: Partial<RelatedPairConfig> = {}): RelatedPairTruth {
  const cfg = resolvePair(config);
  const r = cfg.shape === 'none' ? 0 : cfg.strength;
  if (cfg.shape === 'none' || cfg.shape === 'uShape') return { pearson: 0, spearman: 0, kendall: 0, strength: r };
  const spearman = (6 / Math.PI) * Math.asin(r / 2);
  const kendall = (2 / Math.PI) * Math.asin(r);
  const c = cfg.curvature;
  const pearson = cfg.shape === 'linear' || c === 0 ? r : (c * r) / Math.sqrt(Math.expm1(c * c));
  return { pearson, spearman, kendall, strength: r };
}

/**
 * Czwórka Anscombe'a (1973): cztery zbiory po 11 punktów o niemal identycznej średniej, wariancji,
 * korelacji (≈ 0,816) i prostej regresji (y ≈ 3 + 0,5 × x), a zupełnie różnych kształtach:
 * I — zwykła chmura, II — łuk, III — prosta z jednym odstającym, IV — pionowa kreska i jeden punkt daleko.
 */
export const ANSCOMBE_QUARTET: { name: string; x: number[]; y: number[] }[] = [
  { name: 'I', x: [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5], y: [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68] },
  { name: 'II', x: [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5], y: [9.14, 8.14, 8.74, 8.77, 9.26, 8.1, 6.13, 3.1, 9.13, 7.26, 4.74] },
  { name: 'III', x: [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5], y: [7.46, 6.77, 12.74, 7.11, 7.81, 8.84, 6.08, 5.39, 8.15, 6.42, 5.73] },
  { name: 'IV', x: [8, 8, 8, 8, 8, 8, 8, 19, 8, 8, 8], y: [6.58, 5.76, 7.71, 8.84, 8.47, 7.04, 5.25, 12.5, 5.56, 7.91, 6.89] },
];

// ═════════════════════════════ lekcja 0.2: rodzaje danych ═════════════════════════════

export type DataKind = 'continuous' | 'count' | 'binary' | 'category' | 'ordinal' | 'time' | 'position3d' | 'direction' | 'identifier';
export const DATA_KINDS: DataKind[] = ['continuous', 'count', 'binary', 'category', 'ordinal', 'time', 'position3d', 'direction', 'identifier'];

/** Co wolno robić z danym rodzajem danych. */
export interface DataKindRule {
  name: string;
  english: string;
  /** Czy zwykła średnia ma sens. */
  average: boolean;
  /** Czy mediana i percentyle mają sens (czy wartości da się ustawić w szeregu). */
  order: boolean;
  /** Czy różnica dwóch wartości ma sens. */
  difference: boolean;
  /** Czy suma ma sens. */
  sum: boolean;
  /** Jedno zdanie: co z tym robić i na co uważać. */
  note: string;
}

export const DATA_KIND_RULES: Record<DataKind, DataKindRule> = {
  continuous: { name: 'liczba ciągła', english: 'continuous', average: true, order: true, difference: true, sum: true, note: 'Wszystkie działania; przy długim ogonie mediana mówi więcej niż średnia.' },
  count: { name: 'zliczenie', english: 'count', average: true, order: true, difference: true, sum: true, note: 'Liczby całkowite od zera; porównuj jako tempo (na minutę, na sesję), bo sesje mają różną długość.' },
  binary: { name: 'tak/nie', english: 'binary', average: true, order: false, difference: false, sum: true, note: 'Średnia z 0/1 to odsetek „tak", suma to liczba „tak".' },
  category: { name: 'kategoria', english: 'nominal', average: false, order: false, difference: false, sum: false, note: 'Tylko liczenie i udziały; numer kategorii to etykieta, nie liczba.' },
  ordinal: { name: 'kolejność', english: 'ordinal', average: false, order: true, difference: false, sum: false, note: 'Da się ustawić w szeregu (mediana działa), ale odstępy między poziomami nie są równe.' },
  time: { name: 'czas', english: 'timestamp', average: false, order: true, difference: true, sum: false, note: 'Różnica dwóch chwil to długość; uwaga na strefy czasowe, a godzina doby zawija się o północy.' },
  position3d: { name: 'pozycja 3D', english: 'position', average: true, order: false, difference: true, sum: false, note: 'Średnia po każdej osi to środek ciężkości; różnica to odległość; „większa pozycja" nie istnieje.' },
  direction: { name: 'kierunek', english: 'circular', average: false, order: false, difference: true, sum: false, note: 'Kąty zawijają się: średnia z 350° i 10° to 0°, nie 180°. Uśredniaj strzałki, nie liczby.' },
  identifier: { name: 'identyfikator', english: 'identifier', average: false, order: false, difference: false, sum: false, note: 'Wygląda jak liczba, ale nią nie jest: wolno tylko liczyć różne wartości i łączyć tabele.' },
};

/** Jedna kolumna kartoteki. */
export interface CatalogColumn {
  /** Nazwa kolumny w logach. */
  name: string;
  /** Opis po polsku. */
  label: string;
  kind: DataKind;
  /** Jednostka albo ''. */
  unit: string;
  /** Dla kategorii i kolejności: dozwolone poziomy (w kolejności). */
  levels?: string[];
  /** Wartości: liczby, napisy albo pozycje [x, y, z]. */
  values: number[] | string[] | Vec3[];
}

export interface ColumnCatalog {
  rows: number;
  columns: CatalogColumn[];
}

const QUALITY_LEVELS = ['niska', 'średnia', 'wysoka', 'ultra'];

/**
 * Kartoteka kolumn telemetrii do lekcji 0.2: dwanaście kolumn, wszystkie rodzaje danych,
 * w tym podchwytliwe (identyfikator i numer buildu wyglądają jak liczby; sprzęt i jakość to kolejność).
 * Wartości są wiarygodne: czas klatki zależy od strefy i sprzętu, błędy od długości sesji.
 */
export function generateColumnCatalog(rows: number, rng: Rng): ColumnCatalog {
  checkCount('liczba wierszy', rows);
  const hwNames = ['słaby', 'średni', 'mocny'];
  const sessionId: number[] = [];
  const start: number[] = [];
  const duration: number[] = [];
  const frame: number[] = [];
  const errors: number[] = [];
  const crashed: number[] = [];
  const zone: string[] = [];
  const hardware: string[] = [];
  const quality: string[] = [];
  const build: string[] = [];
  const position: Vec3[] = [];
  const yaw: number[] = [];
  let clock = 0;
  for (let i = 0; i < rows; i++) {
    const hw = rng.int(0, 2) as HardwareIndex;
    const z = ZONES[rng.int(0, ZONES.length - 1)];
    const minutes = 12 * Math.exp(0.8 * rng.normal());
    clock += 1 + 9 * rng.float(); // co 1–10 minut startuje następna sesja
    sessionId.push(100000 + rng.int(0, 899999));
    start.push(Math.round(clock * 60)); // sekundy od początku dnia
    duration.push(Math.round(minutes * 10) / 10);
    frame.push(Math.round(zoneFrameMs(z.id, hw) * Math.exp(0.1 * rng.normal()) * 10) / 10);
    errors.push(drawPoisson(0.02 * minutes, rng));
    crashed.push(rng.float() < CRASH_CHANCE[hw] ? 1 : 0);
    zone.push(z.name);
    hardware.push(hwNames[hw]);
    quality.push(QUALITY_LEVELS[Math.min(3, hw + rng.int(0, 1))]);
    build.push(rng.float() < 0.5 ? '1.4' : '1.5');
    const { min, max } = zoneBounds(z);
    position.push([
      Math.round((min[0] + (max[0] - min[0]) * rng.float()) * 100) / 100,
      1.7,
      Math.round((min[2] + (max[2] - min[2]) * rng.float()) * 100) / 100,
    ]);
    yaw.push(Math.round(360 * rng.float()) % 360);
  }
  return {
    rows,
    columns: [
      { name: 'session_id', label: 'identyfikator sesji', kind: 'identifier', unit: '', values: sessionId },
      { name: 'start_time', label: 'chwila startu (sekundy od północy)', kind: 'time', unit: 's', values: start },
      { name: 'duration_min', label: 'długość sesji', kind: 'continuous', unit: 'min', values: duration },
      { name: 'frame_ms', label: 'średni czas klatki', kind: 'continuous', unit: 'ms', values: frame },
      { name: 'error_count', label: 'liczba błędów', kind: 'count', unit: '', values: errors },
      { name: 'crashed', label: 'czy była awaria (1 = tak)', kind: 'binary', unit: '', values: crashed },
      { name: 'zone', label: 'strefa', kind: 'category', unit: '', levels: ZONES.map((z) => z.name), values: zone },
      { name: 'hardware', label: 'klasa sprzętu', kind: 'ordinal', unit: '', levels: hwNames, values: hardware },
      { name: 'quality', label: 'ustawienie jakości grafiki', kind: 'ordinal', unit: '', levels: QUALITY_LEVELS, values: quality },
      { name: 'build', label: 'wersja buildu', kind: 'category', unit: '', levels: ['1.4', '1.5'], values: build },
      { name: 'position', label: 'pozycja awatara [x, y, z]', kind: 'position3d', unit: 'm', values: position },
      { name: 'view_yaw_deg', label: 'kierunek patrzenia (kąt od północy)', kind: 'direction', unit: '°', values: yaw },
    ],
  };
}

// ═════════════════════════════ lekcja 0.3: co jest jednym wierszem ═════════════════════════════

/** Sąsiedztwo stref (przejścia możliwe w jednym kroku) — zgodne z planem Stacji w defaults.ts. */
export const ZONE_NEIGHBORS: Record<ZoneId, ZoneId[]> = {
  hol: ['galeria', 'taras', 'tunel'],
  galeria: ['hol', 'warsztat'],
  warsztat: ['galeria'],
  taras: ['hol'],
  tunel: ['hol', 'arena'],
  arena: ['tunel'],
};

export interface ObservationLevelsConfig {
  users: number;
  sessions: number;
  days: number;
  startWeekday: number;
  /** Co ile sekund zapisujemy próbkę pozycji. */
  sampleEverySec: number;
  /** Mediana długości sesji (min) i rozrzut w skali logarytmicznej. */
  durationMedianMin: number;
  durationSigma: number;
  /** Średni czas pobytu w strefie przed przejściem do sąsiedniej (s). */
  visitMeanSec: number;
  /** Tempo zdarzeń na minutę (takie samo w każdej strefie). */
  eventRatePerMin: Record<EventKind, number>;
  /** Długi ogon aktywności użytkowników (jak w TelemetryConfig). */
  userActivityAlpha: number;
}

export const DEFAULT_OBSERVATION_LEVELS: ObservationLevelsConfig = {
  users: 6,
  sessions: 15,
  days: 3,
  startWeekday: 0,
  sampleEverySec: 10,
  durationMedianMin: 4,
  durationSigma: 0.6,
  visitMeanSec: 60,
  eventRatePerMin: { interaction: 1, teleport: 0.3, error: 0.05, stutter: 0.1 },
  userActivityAlpha: 1.5,
};

/** Ten sam ruch na pięciu poziomach. Każdy poziom to tabela (kolumny jako tablice). */
export interface ObservationLevels {
  config: ObservationLevelsConfig;
  /** Próbki pozycji: jedna co `sampleEverySec` sekund każdej sesji. */
  samples: { n: number; session: Uint32Array; user: Uint32Array; day: Uint16Array; tSec: Float64Array; zone: Uint8Array; x: Float64Array; y: Float64Array; z: Float64Array };
  /** Zdarzenia punktowe. `kind` to numer w EVENT_KINDS, `zone` — numer w ZONES. */
  events: { n: number; session: Uint32Array; user: Uint32Array; day: Uint16Array; tSec: Float64Array; kind: Uint8Array; zone: Uint8Array };
  /** Sesje. */
  sessions: { n: number; user: Uint32Array; day: Uint16Array; weekday: Uint8Array; hour: Uint8Array; durationSec: Float64Array; samples: Uint32Array; events: Uint32Array; zonesVisited: Uint8Array };
  /** Użytkownicy, którzy mają choć jedną sesję. `id` to numer użytkownika. */
  users: { n: number; id: Uint32Array; sessions: Uint32Array; totalSec: Float64Array; activeDays: Uint8Array; samples: Uint32Array; events: Uint32Array };
  /** Dni obserwacji (wszystkie, także puste). */
  days: { n: number; day: Uint16Array; weekday: Uint8Array; sessions: Uint32Array; users: Uint32Array; samples: Uint32Array; events: Uint32Array };
  /** Liczba wierszy na każdym poziomie. */
  rowCounts: { samples: number; events: number; sessions: number; users: number; days: number };
}

function resolveLevels(config: Partial<ObservationLevelsConfig>): ObservationLevelsConfig {
  const cfg: ObservationLevelsConfig = {
    ...DEFAULT_OBSERVATION_LEVELS,
    ...config,
    eventRatePerMin: { ...DEFAULT_OBSERVATION_LEVELS.eventRatePerMin, ...(config.eventRatePerMin ?? {}) },
  };
  checkCount('liczba użytkowników', cfg.users);
  checkCount('liczba sesji', cfg.sessions);
  if (cfg.sessions > 0 && cfg.users < 1) throw new Error('Stacja: sesje potrzebują przynajmniej jednego użytkownika');
  checkCount('liczba dni', cfg.days);
  if (cfg.days < 1 || cfg.days > 255) throw new Error('Stacja: liczba dni musi być z zakresu 1…255');
  checkCount('dzień tygodnia startu', cfg.startWeekday);
  checkPositive('krok próbkowania', cfg.sampleEverySec);
  checkPositive('mediana długości sesji', cfg.durationMedianMin);
  checkNonNegative('rozrzut długości sesji', cfg.durationSigma);
  checkPositive('średni czas pobytu w strefie', cfg.visitMeanSec);
  for (const k of EVENT_KINDS) checkNonNegative(`tempo zdarzeń ${k}`, cfg.eventRatePerMin[k]);
  checkPositive('wykładnik aktywności', cfg.userActivityAlpha);
  return cfg;
}

const ZONE_INDEX: Record<ZoneId, number> = Object.fromEntries(ZONES.map((z, k) => [z.id, k])) as Record<ZoneId, number>;

/**
 * Ten sam ruch w Stacji widziany jako próbki, zdarzenia, sesje, użytkownicy i dni (lekcja 0.3).
 * Ruch w sesji: start w Holu, pobyt w strefie trwa losowo (wykładniczo, średnio visitMeanSec),
 * potem przejście do losowej strefy sąsiedniej. Pozycja próbki to losowy punkt w bieżącej strefie
 * na wysokości oczu (to nie jest trajektoria — tylko „gdzie był w tej chwili").
 * Zdarzenia padają losowo w czasie (proces Poissona) i dziedziczą strefę z chwili, w której padły.
 */
export function generateObservationLevels(config: Partial<ObservationLevelsConfig>, rng: Rng): ObservationLevels {
  const cfg = resolveLevels(config);
  const rUsers = rng.fork(1);
  const rSessions = rng.fork(2);
  const rWalk = rng.fork(3);
  const rPos = rng.fork(4);
  const rEvents = rng.fork(5);

  const weights: number[] = [];
  for (let u = 0; u < cfg.users; u++) weights.push(Math.pow(1 - rUsers.float(), -1 / cfg.userActivityAlpha));
  const userCum = cumulative(cfg.users > 0 ? normalizeShares('wagi użytkowników', weights) : []);
  const hourCum = cumulative(normalizeShares('rytm dobowy', HOURLY_RHYTHM));

  const S = cfg.sessions;
  const sUser = new Uint32Array(S);
  const sDay = new Uint16Array(S);
  const sWeekday = new Uint8Array(S);
  const sHour = new Uint8Array(S);
  const sDuration = new Float64Array(S);
  const sSamples = new Uint32Array(S);
  const sEvents = new Uint32Array(S);
  const sZones = new Uint8Array(S);

  const smp = { session: [] as number[], tSec: [] as number[], zone: [] as number[], x: [] as number[], y: [] as number[], z: [] as number[] };
  const evt = { session: [] as number[], tSec: [] as number[], kind: [] as number[], zone: [] as number[] };

  // sesje w kolejności dnia i godziny
  const starts: { day: number; hour: number; key: number }[] = [];
  for (let s = 0; s < S; s++) {
    const day = rSessions.int(0, cfg.days - 1);
    const hour = pickCategory(rSessions.float(), hourCum);
    starts.push({ day, hour, key: day * 24 + hour + rSessions.float() });
  }
  starts.sort((a, b) => a.key - b.key);

  for (let s = 0; s < S; s++) {
    sUser[s] = pickCategory(rSessions.float(), userCum);
    sDay[s] = starts[s].day;
    sWeekday[s] = (cfg.startWeekday + starts[s].day) % 7;
    sHour[s] = starts[s].hour;
    const durationSec = 60 * cfg.durationMedianMin * Math.exp(cfg.durationSigma * rSessions.normal());
    sDuration[s] = durationSec;

    // trasa: lista pobytów [od, do, strefa]
    const visits: { from: number; to: number; zone: ZoneId }[] = [];
    let zone: ZoneId = 'hol';
    for (let t = 0; t < durationSec; ) {
      const stay = -cfg.visitMeanSec * Math.log(1 - rWalk.float());
      visits.push({ from: t, to: Math.min(durationSec, t + stay), zone });
      t += stay;
      const options: ZoneId[] = ZONE_NEIGHBORS[zone];
      zone = options[rWalk.int(0, options.length - 1)];
    }
    sZones[s] = new Set(visits.map((v) => v.zone)).size;
    const zoneAtTime = (t: number): ZoneId => {
      for (const v of visits) if (t < v.to) return v.zone;
      return visits[visits.length - 1].zone;
    };

    for (let t = 0; t < durationSec; t += cfg.sampleEverySec) {
      const z = zoneAtTime(t);
      const { min, max } = zoneBounds(ZONES[ZONE_INDEX[z]]);
      smp.session.push(s);
      smp.tSec.push(t);
      smp.zone.push(ZONE_INDEX[z]);
      smp.x.push(min[0] + (max[0] - min[0]) * rPos.float());
      smp.y.push(1.6 + 0.2 * rPos.float());
      smp.z.push(min[2] + (max[2] - min[2]) * rPos.float());
      sSamples[s]++;
    }

    const found: { t: number; kind: number }[] = [];
    for (let k = 0; k < EVENT_KINDS.length; k++) {
      const perSec = cfg.eventRatePerMin[EVENT_KINDS[k]] / 60;
      if (perSec <= 0) continue;
      for (let t = -Math.log(1 - rEvents.float()) / perSec; t < durationSec; t += -Math.log(1 - rEvents.float()) / perSec) found.push({ t, kind: k });
    }
    found.sort((a, b) => a.t - b.t || a.kind - b.kind);
    for (const f of found) {
      evt.session.push(s);
      evt.tSec.push(f.t);
      evt.kind.push(f.kind);
      evt.zone.push(ZONE_INDEX[zoneAtTime(f.t)]);
    }
    sEvents[s] = found.length;
  }

  // użytkownicy z choć jedną sesją
  const ids = [...new Set(Array.from(sUser))].sort((a, b) => a - b);
  const uRow = new Map(ids.map((id, r) => [id, r]));
  const U = ids.length;
  const users = { n: U, id: Uint32Array.from(ids), sessions: new Uint32Array(U), totalSec: new Float64Array(U), activeDays: new Uint8Array(U), samples: new Uint32Array(U), events: new Uint32Array(U) };
  const userDays = ids.map(() => new Set<number>());
  for (let s = 0; s < S; s++) {
    const r = uRow.get(sUser[s])!;
    users.sessions[r]++;
    users.totalSec[r] += sDuration[s];
    users.samples[r] += sSamples[s];
    users.events[r] += sEvents[s];
    userDays[r].add(sDay[s]);
  }
  userDays.forEach((set, r) => (users.activeDays[r] = set.size));

  const D = cfg.days;
  const days = { n: D, day: new Uint16Array(D), weekday: new Uint8Array(D), sessions: new Uint32Array(D), users: new Uint32Array(D), samples: new Uint32Array(D), events: new Uint32Array(D) };
  const dayUsers = Array.from({ length: D }, () => new Set<number>());
  for (let d = 0; d < D; d++) {
    days.day[d] = d;
    days.weekday[d] = (cfg.startWeekday + d) % 7;
  }
  for (let s = 0; s < S; s++) {
    const d = sDay[s];
    days.sessions[d]++;
    days.samples[d] += sSamples[s];
    days.events[d] += sEvents[s];
    dayUsers[d].add(sUser[s]);
  }
  dayUsers.forEach((set, d) => (days.users[d] = set.size));

  const sampleSession = Uint32Array.from(smp.session);
  const eventSession = Uint32Array.from(evt.session);
  const samples = {
    n: sampleSession.length,
    session: sampleSession,
    user: sampleSession.map((s) => sUser[s]),
    day: Uint16Array.from(smp.session, (s) => sDay[s]),
    tSec: Float64Array.from(smp.tSec),
    zone: Uint8Array.from(smp.zone),
    x: Float64Array.from(smp.x),
    y: Float64Array.from(smp.y),
    z: Float64Array.from(smp.z),
  };
  const events = {
    n: eventSession.length,
    session: eventSession,
    user: eventSession.map((s) => sUser[s]),
    day: Uint16Array.from(evt.session, (s) => sDay[s]),
    tSec: Float64Array.from(evt.tSec),
    kind: Uint8Array.from(evt.kind),
    zone: Uint8Array.from(evt.zone),
  };
  return {
    config: cfg,
    samples,
    events,
    sessions: { n: S, user: sUser, day: sDay, weekday: sWeekday, hour: sHour, durationSec: sDuration, samples: sSamples, events: sEvents, zonesVisited: sZones },
    users,
    days,
    rowCounts: { samples: samples.n, events: events.n, sessions: S, users: U, days: D },
  };
}

// ═════════════════════════════ lekcja 1.14: paradoks Simpsona ═════════════════════════════

export interface SimpsonConfig {
  /** Liczba sesji przed i po wdrożeniu. */
  sessionsBefore: number;
  sessionsAfter: number;
  mode: DrawMode;
  /** Strefa: czas klatki słabego i mocnego sprzętu to czas strefy (Arena: 25 i 16 ms). */
  zone: ZoneId;
  /** Udział słabego sprzętu przed i po (reszta to mocny). */
  weakShareBefore: number;
  weakShareAfter: number;
  /** O ile ms build skraca klatkę W KAŻDEJ klasie sprzętu (dodatnie = poprawa). */
  improvementMs: number;
  /** Rozrzut między sesjami (ms). */
  sdMs: number;
}

export const DEFAULT_SIMPSON: SimpsonConfig = {
  sessionsBefore: 200,
  sessionsAfter: 200,
  mode: 'exact', // 40 słabych przed, 120 po
  zone: 'arena',
  weakShareBefore: 0.2,
  weakShareAfter: 0.6,
  improvementMs: 1, // w każdej klasie o 1 ms lepiej…
  sdMs: 2, // …a razem: 17,8 ms przed, 20,4 ms po — o 2,6 ms gorzej
};

function resolveSimpson(config: Partial<SimpsonConfig>): SimpsonConfig {
  const cfg = { ...DEFAULT_SIMPSON, ...config };
  checkCount('liczba sesji przed', cfg.sessionsBefore);
  checkCount('liczba sesji po', cfg.sessionsAfter);
  if (!ZONES.some((z) => z.id === cfg.zone)) throw new Error(`Stacja: nieznana strefa ${String(cfg.zone)}`);
  checkChance('udział słabego przed', cfg.weakShareBefore);
  checkChance('udział słabego po', cfg.weakShareAfter);
  checkNumber('poprawa', cfg.improvementMs);
  checkNonNegative('rozrzut', cfg.sdMs);
  return cfg;
}

export interface SimpsonData {
  config: SimpsonConfig;
  n: number;
  /** 0 = przed, 1 = po (sesje „przed" na początku). */
  group: Uint8Array;
  /** 0 = słaby, 2 = mocny. */
  hardware: Uint8Array;
  frameMs: Float64Array;
}

export function generateSimpson(config: Partial<SimpsonConfig>, rng: Rng): SimpsonData {
  const cfg = resolveSimpson(config);
  const rClass = rng.fork(1);
  const rNoise = rng.fork(2);
  const nB = cfg.sessionsBefore;
  const n = nB + cfg.sessionsAfter;
  const hwBefore = drawCategories(cfg.mode, nB, [cfg.weakShareBefore, 0, 1 - cfg.weakShareBefore], rClass);
  const hwAfter = drawCategories(cfg.mode, cfg.sessionsAfter, [cfg.weakShareAfter, 0, 1 - cfg.weakShareAfter], rClass);
  const group = new Uint8Array(n);
  const hardware = new Uint8Array(n);
  const frameMs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const after = i >= nB;
    const hw = after ? hwAfter[i - nB] : hwBefore[i];
    group[i] = after ? 1 : 0;
    hardware[i] = hw;
    frameMs[i] = zoneFrameMs(cfg.zone, hw as HardwareIndex) - (after ? cfg.improvementMs : 0) + cfg.sdMs * rNoise.normal();
  }
  return { config: cfg, n, group, hardware, frameMs };
}

export interface SimpsonTruth {
  /** Średnie w klasach: [przed, po] dla słabego i dla mocnego. */
  weak: [number, number];
  strong: [number, number];
  /** Zmiana w każdej klasie = −poprawa. */
  diffWithinClass: number;
  /** Średnia całości = udział słabego × średnia słabego + udział mocnego × średnia mocnego. */
  overallBefore: number;
  overallAfter: number;
  /** Zmiana całości = (udział słabego po − przed) × (słaby − mocny) − poprawa. */
  overallDiff: number;
  /** Czy całość pokazuje pogorszenie, choć w każdej klasie jest poprawa. */
  paradox: boolean;
  /** Najmniejszy wzrost udziału słabego, przy którym paradoks się pojawia = poprawa / (słaby − mocny). */
  shareShiftToReverse: number;
}

export function simpsonTruth(config: Partial<SimpsonConfig> = {}): SimpsonTruth {
  const cfg = resolveSimpson(config);
  const w = zoneFrameMs(cfg.zone, 0);
  const s = zoneFrameMs(cfg.zone, 2);
  const d = cfg.improvementMs;
  const overallBefore = cfg.weakShareBefore * w + (1 - cfg.weakShareBefore) * s;
  const overallAfter = cfg.weakShareAfter * (w - d) + (1 - cfg.weakShareAfter) * (s - d);
  const overallDiff = overallAfter - overallBefore;
  return {
    weak: [w, w - d],
    strong: [s, s - d],
    diffWithinClass: -d,
    overallBefore,
    overallAfter,
    overallDiff,
    paradox: d > 0 && overallDiff > 0,
    shareShiftToReverse: d / (w - s),
  };
}
