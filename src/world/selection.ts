/**
 * PSUCIE DANYCH I OBCIĄŻENIA DOBORU — przełączniki z planu 5.12 i 12.11.
 *
 * Każda funkcja dostaje dane „prawdziwe" (to, co naprawdę zaszło w Stacji) i zwraca to, co „widać
 * w logach", razem z maską `kept` (1 = rekord trafił do logów, 0 = odpadł) i — gdy odpadanie jest
 * losowe — z prawdziwą szansą zachowania każdego rekordu. Lekcja może więc położyć obok siebie
 * prawdę, obraz z logów i mechanizm, który je rozdzielił.
 * Funkcje nie zmieniają wejścia. Dane wejściowe to zwykłe tablice liczb (np. kolumny z telemetry.ts).
 *
 * SPIS FUNKCJI
 *   Wspólne
 *     keptValues(values, kept)                  — wartości rekordów, które zostały (kopia)
 *     keptIndices(kept)                         — numery rekordów, które zostały
 *   Obciążenia doboru (5.12)
 *     survivorship(duration, reach)             — przeżywalność: krótkie sesje nie docierają do późnych stref
 *     ZONE_ROUTE                                — po ilu minutach sesja dociera do kolejnych stref
 *     selfSelection(values, cfg, rng)           — samodobór: ankieta / opcjonalna telemetria, szansa zależy od wartości
 *     crashLogLoss(crash, cfg, rng)             — utrata logów przy awarii
 *     censorAtCutoff(start, duration, cutoff)   — obcięcie i cenzurowanie: sesje trwające w chwili odcięcia danych
 *     inspectionSample(duration, picks, rng)    — paradoks inspekcji: losowa chwila częściej trafia w długą sesję
 *     sessionsActiveAt(start, duration, moment) — które sesje trwają w danej chwili
 *     lengthBiasedMean(duration)                — średnia, którą widzi „losowa chwila" = suma kwadratów / suma
 *     convenienceSample(keys, count)            — próba wygodna: pierwsze rekordy według klucza (np. poranne sesje)
 *     samplingRateChange(time, cfg, rng)        — zmiana częstości próbkowania w trakcie, z zapisaną szansą albo bez
 *     inverseChanceTotal(kept, chance)          — odtworzenie liczby rekordów z próby: suma 1 / szansa
 *   Jakość danych (12.11)
 *     injectDuplicates(n, cfg, rng)             — duplikaty rekordów
 *     injectMissing(values, cfg, rng)           — braki: całkiem losowe, zależne od innej kolumny, zależne od samej wartości
 *     skewClocks(time, user, cfg, rng)          — przesunięte zegary klienta (strefy czasowe, źle ustawione zegary)
 *     addBotsAndTesters(values, cfg, rng)       — boty i testerzy dopisani do prawdziwych sesji
 *     mixClientVersions(day, cfg, rng)          — mieszanie wersji klienta: po wdrożeniu część sesji to dalej stary klient
 *     brokenSampler(category, cfg, rng)         — popsuty sampler: niezgodność proporcji próby (SRM)
 *     srmChiSquare(control, treatment, share)   — test chi-kwadrat proporcji próby (wynik i wartość p)
 *
 * KONWENCJE
 *   - „Wynik z" (ile odchyleń od średniej) liczymy z odchyleniem PRÓBY (dzielenie przez n − 1), jak np.std(ddof=1).
 *   - Szansa zależna od wartości: log-szanse = log-szanse podstawowe + nachylenie × wynik z (krzywa logistyczna).
 *   - Czasy w minutach, chyba że nazwa mówi inaczej.
 */
import { mean as meanOf, sd as sdOf } from '../stats/describe';
import { normalCdf } from '../stats/prob';
import type { Rng } from '../stats/rng';
import type { ZoneId } from './defaults';
import { logistic, logit } from './telemetry';
import { checkChance, checkCount, checkNonNegative, checkNumber } from './util';

// ═════════════════════════════ wspólne ═════════════════════════════

/** Wynik doboru: kto został w logach. */
export interface Selection {
  /** 1 = rekord widać w logach, 0 = odpadł. */
  kept: Uint8Array;
  keptCount: number;
  droppedCount: number;
  /** Odsetek zachowanych = zachowane / wszystkie (NaN dla pustych danych). */
  keptShare: number;
}

function selection(kept: Uint8Array): Selection {
  let keptCount = 0;
  for (let i = 0; i < kept.length; i++) keptCount += kept[i];
  return { kept, keptCount, droppedCount: kept.length - keptCount, keptShare: kept.length > 0 ? keptCount / kept.length : NaN };
}

function sameLength(name: string, a: ArrayLike<unknown>, b: ArrayLike<unknown>): void {
  if (a.length !== b.length) throw new Error(`Stacja: ${name} — tablice muszą mieć tę samą długość (${a.length} i ${b.length})`);
}

/** Wartości rekordów, które zostały w logach (nowa tablica). */
export function keptValues(values: ArrayLike<number>, kept: ArrayLike<number>): Float64Array {
  sameLength('keptValues', values, kept);
  let count = 0;
  for (let i = 0; i < kept.length; i++) if (kept[i]) count++;
  const out = new Float64Array(count);
  for (let i = 0, j = 0; i < kept.length; i++) if (kept[i]) out[j++] = values[i];
  return out;
}

/** Numery rekordów, które zostały w logach. */
export function keptIndices(kept: ArrayLike<number>): Uint32Array {
  const out: number[] = [];
  for (let i = 0; i < kept.length; i++) if (kept[i]) out.push(i);
  return Uint32Array.from(out);
}

/** Wynik z każdej wartości = (wartość − średnia) / odchylenie próby. Gdy odchylenie to 0 albo brak danych — same zera. */
function zScores(values: ArrayLike<number>): Float64Array {
  const n = values.length;
  const out = new Float64Array(n);
  if (n < 2) return out;
  const m = meanOf(values);
  const s = sdOf(values);
  if (!(s > 0)) return out;
  for (let i = 0; i < n; i++) out[i] = (values[i] - m) / s;
  return out;
}

/** Szansa = logistyka( log-szanse podstawowe + nachylenie × wynik ). Szansa 0 i 1 zostają bez zmian. */
function tiltedChance(base: number, tilt: number, score: number): number {
  if (base === 0 || base === 1) return base;
  return logistic(logit(base) + tilt * score);
}

// ═════════════════════════════ przeżywalność ═════════════════════════════

/**
 * Trasa przez Stację: po ilu minutach od startu typowa sesja dociera do kolejnej strefy.
 * Sesja krótsza niż ten czas „nie dożywa" strefy — nie ma jej w danych z tej strefy.
 */
export const ZONE_ROUTE: { zone: ZoneId; reachMin: number }[] = [
  { zone: 'hol', reachMin: 0 },
  { zone: 'taras', reachMin: 2 },
  { zone: 'galeria', reachMin: 4 },
  { zone: 'warsztat', reachMin: 8 },
  { zone: 'tunel', reachMin: 12 },
  { zone: 'arena', reachMin: 15 },
];

/**
 * Przeżywalność (survivorship bias): zostają tylko sesje, które trwały co najmniej tyle, ile trzeba,
 * żeby dotrzeć do strefy. Wzór: zostaje ⇔ długość sesji ≥ minuta dotarcia.
 * @param reach minuta dotarcia albo strefa z ZONE_ROUTE
 */
export function survivorship(durationMin: ArrayLike<number>, reach: number | ZoneId): Selection & { reachMin: number } {
  let reachMin: number;
  if (typeof reach === 'number') {
    checkNonNegative('minuta dotarcia', reach);
    reachMin = reach;
  } else {
    const stop = ZONE_ROUTE.find((r) => r.zone === reach);
    if (!stop) throw new Error(`Stacja: nieznana strefa ${String(reach)}`);
    reachMin = stop.reachMin;
  }
  const kept = new Uint8Array(durationMin.length);
  for (let i = 0; i < kept.length; i++) kept[i] = durationMin[i] >= reachMin ? 1 : 0;
  return { ...selection(kept), reachMin };
}

// ═════════════════════════════ samodobór ═════════════════════════════

export interface SelfSelectionConfig {
  /** Szansa odpowiedzi (zgody) przy przeciętnej wartości. */
  baseChance: number;
  /** Jak mocno szansa zależy od wartości: o tyle rosną log-szanse na jedno odchylenie powyżej średniej (0 = wcale). */
  tilt: number;
}

export const DEFAULT_SELF_SELECTION: SelfSelectionConfig = { baseChance: 0.2, tilt: 1 };

/**
 * Samodobór (self-selection): ankietę wypełniają / na opcjonalną telemetrię zgadzają się częściej
 * ci, którzy mają wysoką wartość (np. długie sesje, zadowoleni).
 *   szansa rekordu = logistyka( log-szanse podstawowe + nachylenie × wynik z wartości )
 */
export function selfSelection(values: ArrayLike<number>, config: Partial<SelfSelectionConfig>, rng: Rng): Selection & { chance: Float64Array } {
  const cfg = { ...DEFAULT_SELF_SELECTION, ...config };
  checkChance('szansa odpowiedzi', cfg.baseChance);
  checkNumber('nachylenie', cfg.tilt);
  const z = zScores(values);
  const chance = new Float64Array(values.length);
  const kept = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) {
    chance[i] = tiltedChance(cfg.baseChance, cfg.tilt, z[i]);
    kept[i] = rng.float() < chance[i] ? 1 : 0;
  }
  return { ...selection(kept), chance };
}

// ═════════════════════════════ utrata logów przy awarii ═════════════════════════════

export interface CrashLogLossConfig {
  /** Szansa utraty logu sesji, w której była awaria (log nie zdążył się wysłać). */
  lossChanceIfCrash: number;
  /** Szansa utraty logu sesji bez awarii. */
  lossChanceOtherwise: number;
}

export const DEFAULT_CRASH_LOG_LOSS: CrashLogLossConfig = { lossChanceIfCrash: 0.8, lossChanceOtherwise: 0 };

/** Utrata logów przy awarii: szansa zachowania = 1 − szansa utraty w grupie (awaria / bez awarii). */
export function crashLogLoss(crash: ArrayLike<number>, config: Partial<CrashLogLossConfig>, rng: Rng): Selection & { chance: Float64Array } {
  const cfg = { ...DEFAULT_CRASH_LOG_LOSS, ...config };
  checkChance('szansa utraty przy awarii', cfg.lossChanceIfCrash);
  checkChance('szansa utraty bez awarii', cfg.lossChanceOtherwise);
  const chance = new Float64Array(crash.length);
  const kept = new Uint8Array(crash.length);
  for (let i = 0; i < crash.length; i++) {
    chance[i] = 1 - (crash[i] ? cfg.lossChanceIfCrash : cfg.lossChanceOtherwise);
    kept[i] = rng.float() < chance[i] ? 1 : 0;
  }
  return { ...selection(kept), chance };
}

// ═════════════════════════════ obcięcie i cenzurowanie ═════════════════════════════

/**
 * Odcięcie danych w chwili `cutoffMin` (np. „eksport z dziś o 12:00").
 *   - sesje, które zaczęły się po odcięciu albo przed początkiem okna, w ogóle nie trafiają do danych (obcięcie, truncation),
 *   - sesje trwające w chwili odcięcia trafiają z URWANĄ długością = odcięcie − start i znacznikiem „cenzurowana" (censoring):
 *     wiemy tylko, że trwały CO NAJMNIEJ tyle,
 *   - pozostałe mają pełną długość.
 * Ta sama funkcja opisuje czas do odejścia użytkownika: start = pierwszy dzień, długość = dni do odejścia.
 */
export function censorAtCutoff(
  startMin: ArrayLike<number>,
  durationMin: ArrayLike<number>,
  cutoffMin: number,
  windowStartMin = -Infinity,
): Selection & { observedDurationMin: Float64Array; censored: Uint8Array } {
  sameLength('censorAtCutoff', startMin, durationMin);
  checkNumber('chwila odcięcia', cutoffMin);
  if (!(windowStartMin <= cutoffMin)) throw new Error('Stacja: początek okna musi być przed odcięciem');
  const n = startMin.length;
  const kept = new Uint8Array(n);
  const censored = new Uint8Array(n);
  const observedDurationMin = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const start = startMin[i];
    if (start < windowStartMin || start >= cutoffMin) {
      observedDurationMin[i] = NaN;
      continue;
    }
    kept[i] = 1;
    const end = start + durationMin[i];
    if (end > cutoffMin) {
      censored[i] = 1;
      observedDurationMin[i] = cutoffMin - start;
    } else {
      observedDurationMin[i] = durationMin[i];
    }
  }
  return { ...selection(kept), observedDurationMin, censored };
}

// ═════════════════════════════ paradoks inspekcji ═════════════════════════════

/**
 * Średnia długość widziana „z losowej chwili" (length-biased mean): sesja jest trafiona z szansą
 * proporcjonalną do swojej długości, więc
 *   średnia z losowej chwili = suma kwadratów długości / suma długości  ≥  zwykła średnia.
 */
export function lengthBiasedMean(durationMin: ArrayLike<number>): number {
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < durationMin.length; i++) {
    sum += durationMin[i];
    squares += durationMin[i] * durationMin[i];
  }
  return sum > 0 ? squares / sum : NaN;
}

/**
 * Paradoks inspekcji (inspection paradox): wybieramy `picks` losowych chwil na osi czasu, na której
 * sesje leżą jedna za drugą, i notujemy, w którą sesję trafiła każda chwila.
 * Szansa trafienia sesji = jej długość / suma długości.
 */
export function inspectionSample(
  durationMin: ArrayLike<number>,
  picks: number,
  rng: Rng,
): { picked: Uint32Array; timesPicked: Uint32Array; chance: Float64Array } {
  checkCount('liczba chwil', picks);
  const n = durationMin.length;
  const cum = new Float64Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    checkNonNegative('długość sesji', durationMin[i]);
    total += durationMin[i];
    cum[i] = total;
  }
  if (picks > 0 && !(total > 0)) throw new Error('Stacja: sesje muszą mieć łączną długość większą od zera');
  const chance = new Float64Array(n);
  for (let i = 0; i < n; i++) chance[i] = durationMin[i] / total;
  const picked = new Uint32Array(picks);
  const timesPicked = new Uint32Array(n);
  for (let k = 0; k < picks; k++) {
    const moment = rng.float() * total;
    // pierwsza sesja, której koniec (suma narastająca) leży za wylosowaną chwilą
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (moment < cum[mid]) hi = mid;
      else lo = mid + 1;
    }
    picked[k] = lo;
    timesPicked[lo]++;
  }
  return { picked, timesPicked, chance };
}

/** Sesje trwające w danej chwili: start ≤ chwila < start + długość. To też „paradoks inspekcji" — złapane sesje są dłuższe. */
export function sessionsActiveAt(startMin: ArrayLike<number>, durationMin: ArrayLike<number>, momentMin: number): Selection {
  sameLength('sessionsActiveAt', startMin, durationMin);
  checkNumber('chwila', momentMin);
  const kept = new Uint8Array(startMin.length);
  for (let i = 0; i < kept.length; i++) kept[i] = startMin[i] <= momentMin && momentMin < startMin[i] + durationMin[i] ? 1 : 0;
  return selection(kept);
}

// ═════════════════════════════ próba wygodna ═════════════════════════════

/**
 * Próba wygodna (convenience sample): bierzemy pierwsze `count` rekordy według klucza
 * (np. chwili startu — „sesje z porannego testu", albo numeru — „pierwszy plik z logami"),
 * zamiast losować. Remisy rozstrzyga kolejność w danych.
 */
export function convenienceSample(keys: ArrayLike<number>, count: number): Selection {
  checkCount('liczebność próby', count);
  const n = keys.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => keys[a] - keys[b] || a - b);
  const kept = new Uint8Array(n);
  for (let j = 0; j < Math.min(count, n); j++) kept[order[j]] = 1;
  return selection(kept);
}

// ═════════════════════════════ zmiana częstości próbkowania ═════════════════════════════

export interface SamplingRateChangeConfig {
  /** Szansa zapisania rekordu przed zmianą. */
  rateBefore: number;
  /** Szansa po zmianie. */
  rateAfter: number;
  /** Chwila zmiany (w jednostkach czasu rekordów). */
  changeAt: number;
  /** Czy przy rekordzie zapisano jego szansę wylosowania (wtedy da się to odwrócić wagami 1 / szansa). */
  recordChance: boolean;
}

export const DEFAULT_SAMPLING_RATE_CHANGE: SamplingRateChangeConfig = {
  rateBefore: 0.1, // do zmiany co dziesiąty rekord…
  rateAfter: 0.02, // …potem co pięćdziesiąty: wykres „spada" pięciokrotnie, choć ruch się nie zmienił
  changeAt: 14 * 1440, // dzień 14 (czas w minutach)
  recordChance: true,
};

/**
 * Zmiana częstości próbkowania w trakcie: rekord z chwili t zostaje z szansą
 * „przed" (t < chwila zmiany) albo „po". Zwraca prawdziwą szansę każdego rekordu i — jeśli była
 * zapisywana — tę, którą widać w logach (inaczej null: analityk nie wie, że coś się zmieniło).
 */
export function samplingRateChange(
  time: ArrayLike<number>,
  config: Partial<SamplingRateChangeConfig>,
  rng: Rng,
): Selection & { chance: Float64Array; recordedChance: Float64Array | null } {
  const cfg = { ...DEFAULT_SAMPLING_RATE_CHANGE, ...config };
  checkChance('szansa przed', cfg.rateBefore);
  checkChance('szansa po', cfg.rateAfter);
  checkNumber('chwila zmiany', cfg.changeAt);
  const n = time.length;
  const chance = new Float64Array(n);
  const kept = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    chance[i] = time[i] < cfg.changeAt ? cfg.rateBefore : cfg.rateAfter;
    kept[i] = rng.float() < chance[i] ? 1 : 0;
  }
  return { ...selection(kept), chance, recordedChance: cfg.recordChance ? Float64Array.from(chance) : null };
}

/**
 * Odtworzenie liczby rekordów z próby (estymator Horvitza–Thompsona):
 *   szacowana liczba = suma po zachowanych rekordach z (1 / szansa wylosowania).
 * Rekord z szansą 2% „reprezentuje" 50 rekordów.
 */
export function inverseChanceTotal(kept: ArrayLike<number>, chance: ArrayLike<number>): number {
  sameLength('inverseChanceTotal', kept, chance);
  let total = 0;
  for (let i = 0; i < kept.length; i++) {
    if (!kept[i]) continue;
    if (!(chance[i] > 0)) throw new Error('Stacja: zachowany rekord musi mieć dodatnią szansę wylosowania');
    total += 1 / chance[i];
  }
  return total;
}

// ═════════════════════════════ duplikaty ═════════════════════════════

export interface DuplicatesConfig {
  /** Szansa, że rekord zostanie wysłany więcej niż raz (ponowienie po zerwanym połączeniu). */
  duplicateChance: number;
  /** Największa liczba DODATKOWYCH kopii jednego rekordu (losowana równo z 1…max). */
  maxExtraCopies: number;
}

export const DEFAULT_DUPLICATES: DuplicatesConfig = { duplicateChance: 0.05, maxExtraCopies: 2 };

/**
 * Duplikaty: z n prawdziwych rekordów powstaje dłuższa tabela logów. Kopie stoją zaraz za oryginałem.
 * Oczekiwana liczba wierszy = n × (1 + szansa duplikatu × średnia liczba dodatkowych kopii)
 *                          = n × (1 + szansa × (1 + max) / 2).
 */
export function injectDuplicates(
  n: number,
  config: Partial<DuplicatesConfig>,
  rng: Rng,
): { source: Uint32Array; isDuplicate: Uint8Array; extraCopies: Uint8Array; logRows: number; expectedLogRows: number } {
  const cfg = { ...DEFAULT_DUPLICATES, ...config };
  checkCount('liczba rekordów', n);
  checkChance('szansa duplikatu', cfg.duplicateChance);
  checkCount('największa liczba kopii', cfg.maxExtraCopies);
  if (cfg.maxExtraCopies < 1 || cfg.maxExtraCopies > 255) throw new Error('Stacja: liczba kopii musi być z zakresu 1…255');
  const extraCopies = new Uint8Array(n);
  let rows = n;
  for (let i = 0; i < n; i++) {
    if (rng.float() < cfg.duplicateChance) {
      extraCopies[i] = rng.int(1, cfg.maxExtraCopies);
      rows += extraCopies[i];
    }
  }
  const source = new Uint32Array(rows);
  const isDuplicate = new Uint8Array(rows);
  let r = 0;
  for (let i = 0; i < n; i++) {
    source[r++] = i;
    for (let c = 0; c < extraCopies[i]; c++) {
      source[r] = i;
      isDuplicate[r] = 1;
      r++;
    }
  }
  return { source, isDuplicate, extraCopies, logRows: rows, expectedLogRows: n * (1 + (cfg.duplicateChance * (1 + cfg.maxExtraCopies)) / 2) };
}

// ═════════════════════════════ braki ═════════════════════════════

/**
 * Mechanizm braków:
 *   'completelyRandom' — brak nie zależy od niczego (MCAR),
 *   'dependsOnOther'   — brak zależy od innej, widocznej kolumny (MAR), np. słaby sprzęt częściej gubi pomiar,
 *   'dependsOnValue'   — brak zależy od samej brakującej wartości (MNAR), np. bardzo długie klatki nie zdążą się zapisać.
 */
export type MissingMechanism = 'completelyRandom' | 'dependsOnOther' | 'dependsOnValue';

export interface MissingConfig {
  /** Szansa braku przy przeciętnej wartości kolumny sterującej. */
  chance: number;
  mechanism: MissingMechanism;
  /** O tyle rosną log-szanse braku na jedno odchylenie kolumny sterującej powyżej średniej. */
  tilt: number;
  /** Kolumna sterująca dla 'dependsOnOther' (tej samej długości co wartości). */
  other?: ArrayLike<number>;
}

export const DEFAULT_MISSING: MissingConfig = { chance: 0.1, mechanism: 'completelyRandom', tilt: 1.5 };

/**
 * Braki danych. Szansa braku w rekordzie:
 *   całkiem losowe:      szansa,
 *   zależne od innej:    logistyka( log-szanse szansy + nachylenie × wynik z innej kolumny ),
 *   zależne od wartości: logistyka( log-szanse szansy + nachylenie × wynik z samej wartości ).
 * `observed` to wartości z NaN w miejscu braków; `kept` = 1 tam, gdzie wartość jest.
 */
export function injectMissing(
  values: ArrayLike<number>,
  config: Partial<MissingConfig>,
  rng: Rng,
): Selection & { observed: Float64Array; missChance: Float64Array } {
  const cfg = { ...DEFAULT_MISSING, ...config };
  checkChance('szansa braku', cfg.chance);
  checkNumber('nachylenie', cfg.tilt);
  const n = values.length;
  let score: Float64Array;
  if (cfg.mechanism === 'completelyRandom') score = new Float64Array(n);
  else if (cfg.mechanism === 'dependsOnValue') score = zScores(values);
  else if (cfg.mechanism === 'dependsOnOther') {
    if (!cfg.other) throw new Error('Stacja: braki zależne od innej kolumny wymagają tej kolumny (other)');
    sameLength('injectMissing', values, cfg.other);
    score = zScores(cfg.other);
  } else throw new Error(`Stacja: nieznany mechanizm braków ${String(cfg.mechanism)}`);
  const missChance = new Float64Array(n);
  const observed = new Float64Array(n);
  const kept = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    missChance[i] = tiltedChance(cfg.chance, cfg.tilt, score[i]);
    const missing = rng.float() < missChance[i];
    kept[i] = missing ? 0 : 1;
    observed[i] = missing ? NaN : values[i];
  }
  return { ...selection(kept), observed, missChance };
}

// ═════════════════════════════ zegary klienta ═════════════════════════════

export interface ClockSkewConfig {
  /** Jaka część użytkowników ma zegar przesunięty o pełne godziny (zła strefa czasowa). */
  skewedUserShare: number;
  /** Największe przesunięcie w godzinach (losowane równo z ±1…±max). */
  maxSkewHours: number;
  /** Drobne rozjechanie zegarów wszystkich użytkowników (odchylenie, minuty). */
  driftSdMin: number;
}

export const DEFAULT_CLOCK_SKEW: ClockSkewConfig = { skewedUserShare: 0.1, maxSkewHours: 3, driftSdMin: 0.5 };

/**
 * Przesunięte zegary klienta: każdy użytkownik ma swoje przesunięcie (stałe we wszystkich jego rekordach):
 *   przesunięcie = (z szansą „udział przesuniętych") ±1…±max godzin + drobne rozjechanie z dzwonu.
 * Widać w logach: chwila zapisana = prawdziwa chwila + przesunięcie użytkownika.
 * `kept` = 1 dla rekordów użytkowników z poprawną strefą czasową (nic nie odpada — maska mówi, którym czasom ufać).
 */
export function skewClocks(
  time: ArrayLike<number>,
  user: ArrayLike<number>,
  config: Partial<ClockSkewConfig>,
  rng: Rng,
): Selection & { observedTime: Float64Array; offsetMin: Float64Array; userOffsetMin: Float64Array; userSkewed: Uint8Array } {
  const cfg = { ...DEFAULT_CLOCK_SKEW, ...config };
  sameLength('skewClocks', time, user);
  checkChance('udział przesuniętych', cfg.skewedUserShare);
  checkCount('największe przesunięcie', cfg.maxSkewHours);
  if (cfg.skewedUserShare > 0 && cfg.maxSkewHours < 1) throw new Error('Stacja: przesunięcie musi wynosić przynajmniej godzinę');
  checkNonNegative('rozjechanie zegarów', cfg.driftSdMin);
  let users = 0;
  for (let i = 0; i < user.length; i++) {
    checkCount('numer użytkownika', user[i]);
    users = Math.max(users, user[i] + 1);
  }
  const userOffsetMin = new Float64Array(users);
  const userSkewed = new Uint8Array(users);
  for (let u = 0; u < users; u++) {
    const skewed = rng.float() < cfg.skewedUserShare;
    const hours = skewed ? rng.int(1, cfg.maxSkewHours) * (rng.float() < 0.5 ? -1 : 1) : 0;
    userSkewed[u] = skewed ? 1 : 0;
    userOffsetMin[u] = 60 * hours + cfg.driftSdMin * rng.normal();
  }
  const n = time.length;
  const observedTime = new Float64Array(n);
  const offsetMin = new Float64Array(n);
  const kept = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    offsetMin[i] = userOffsetMin[user[i]];
    observedTime[i] = time[i] + offsetMin[i];
    kept[i] = userSkewed[user[i]] ? 0 : 1;
  }
  return { ...selection(kept), observedTime, offsetMin, userOffsetMin, userSkewed };
}

// ═════════════════════════════ boty i testerzy ═════════════════════════════

export interface BotsConfig {
  /** Liczba sesji botów i ich typowa wartość (np. skrypt zawsze trwa 60 min). */
  bots: number;
  botValue: number;
  /** Drganie wartości bota: odchylenie względne (0,01 = ±1%; 0 = zawsze identycznie). */
  botJitter: number;
  /** Liczba sesji testerów i ich typowa wartość (krótkie sesje sprawdzające). */
  testers: number;
  testerValue: number;
  testerJitter: number;
}

export const DEFAULT_BOTS: BotsConfig = { bots: 50, botValue: 60, botJitter: 0.01, testers: 30, testerValue: 2, testerJitter: 0.5 };

/**
 * Boty i testerzy: do prawdziwych sesji dopisujemy sesje botów (prawie identyczne wartości)
 * i testerów wewnętrznych, a potem mieszamy kolejność wierszy (jak w logach).
 *   wartość bota = wartość typowa × (1 + drganie × z), nie mniej niż 0; tak samo testera.
 * `source`: 0 = prawdziwa sesja, 1 = bot, 2 = tester; `originalIndex` = numer w prawdziwych danych albo −1.
 */
export function addBotsAndTesters(
  values: ArrayLike<number>,
  config: Partial<BotsConfig>,
  rng: Rng,
): Selection & { values: Float64Array; source: Uint8Array; originalIndex: Int32Array } {
  const cfg = { ...DEFAULT_BOTS, ...config };
  checkCount('liczba botów', cfg.bots);
  checkCount('liczba testerów', cfg.testers);
  checkNumber('wartość bota', cfg.botValue);
  checkNumber('wartość testera', cfg.testerValue);
  checkNonNegative('drganie bota', cfg.botJitter);
  checkNonNegative('drganie testera', cfg.testerJitter);
  const real = values.length;
  const n = real + cfg.bots + cfg.testers;
  const pool = new Float64Array(n);
  const poolSource = new Uint8Array(n);
  const poolIndex = new Int32Array(n);
  for (let i = 0; i < real; i++) {
    pool[i] = values[i];
    poolIndex[i] = i;
  }
  for (let j = 0; j < cfg.bots; j++) {
    const k = real + j;
    pool[k] = Math.max(0, cfg.botValue * (1 + cfg.botJitter * rng.normal()));
    poolSource[k] = 1;
    poolIndex[k] = -1;
  }
  for (let j = 0; j < cfg.testers; j++) {
    const k = real + cfg.bots + j;
    pool[k] = Math.max(0, cfg.testerValue * (1 + cfg.testerJitter * rng.normal()));
    poolSource[k] = 2;
    poolIndex[k] = -1;
  }
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  rng.shuffle(order);
  const out = new Float64Array(n);
  const source = new Uint8Array(n);
  const originalIndex = new Int32Array(n);
  const kept = new Uint8Array(n);
  for (let r = 0; r < n; r++) {
    const k = order[r];
    out[r] = pool[k];
    source[r] = poolSource[k];
    originalIndex[r] = poolIndex[k];
    kept[r] = poolSource[k] === 0 ? 1 : 0;
  }
  return { ...selection(kept), values: out, source, originalIndex };
}

// ═════════════════════════════ mieszanie wersji klienta ═════════════════════════════

export interface ClientVersionsConfig {
  /** Dzień wdrożenia nowej wersji. */
  deployDay: number;
  /** Jaka część jeszcze nie zaktualizowanych aktualizuje się każdego dnia. */
  adoptionPerDay: number;
}

export const DEFAULT_CLIENT_VERSIONS: ClientVersionsConfig = { deployDay: 14, adoptionPerDay: 0.3 };

/**
 * Udział nowej wersji w dniu `day`: 0 przed wdrożeniem, a od wdrożenia
 *   udział = 1 − (1 − tempo aktualizacji)^(dni od wdrożenia + 1)
 * (dzień wdrożenia 30%, następny 51%, potem 66%, 76%…).
 */
export function adoptionShare(day: number, config: Partial<ClientVersionsConfig> = {}): number {
  const cfg = { ...DEFAULT_CLIENT_VERSIONS, ...config };
  if (day < cfg.deployDay) return 0;
  return 1 - Math.pow(1 - cfg.adoptionPerDay, Math.floor(day - cfg.deployDay) + 1);
}

/**
 * Mieszanie wersji klienta: analityk zakłada, że od dnia wdrożenia każda sesja ma nową wersję
 * (`labeledBuild`), a naprawdę nowa wersja dociera stopniowo (`actualBuild`, z szansą = udział w danym dniu).
 * `kept` = 1, gdy etykieta zgadza się z prawdą.
 */
export function mixClientVersions(
  day: ArrayLike<number>,
  config: Partial<ClientVersionsConfig>,
  rng: Rng,
): Selection & { labeledBuild: Uint8Array; actualBuild: Uint8Array; newChance: Float64Array } {
  const cfg = { ...DEFAULT_CLIENT_VERSIONS, ...config };
  checkNumber('dzień wdrożenia', cfg.deployDay);
  checkChance('tempo aktualizacji', cfg.adoptionPerDay);
  const n = day.length;
  const labeledBuild = new Uint8Array(n);
  const actualBuild = new Uint8Array(n);
  const newChance = new Float64Array(n);
  const kept = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    labeledBuild[i] = day[i] >= cfg.deployDay ? 1 : 0;
    newChance[i] = adoptionShare(day[i], cfg);
    actualBuild[i] = rng.float() < newChance[i] ? 1 : 0;
    kept[i] = labeledBuild[i] === actualBuild[i] ? 1 : 0;
  }
  return { ...selection(kept), labeledBuild, actualBuild, newChance };
}

// ═════════════════════════════ popsuty sampler ═════════════════════════════

export interface BrokenSamplerConfig {
  /** Zamierzony udział grupy testowej (np. nowego buildu) w próbie. */
  treatmentShare: number;
  /** Szansa, że rekord grupy testowej zginie, osobno dla każdej kategorii (np. klasy sprzętu: nowy build wysypuje się na słabym przed pierwszym logiem). */
  lossInTreatment: number[];
}

export const DEFAULT_BROKEN_SAMPLER: BrokenSamplerConfig = { treatmentShare: 0.5, lossInTreatment: [0.2, 0, 0] };

/**
 * Popsuty sampler: rekord trafia do grupy testowej z zamierzoną szansą, ale część rekordów grupy
 * testowej ginie (szansa zależy od kategorii). Proporcja w logach odjeżdża od zamierzonej —
 * to niezgodność proporcji próby (sample ratio mismatch).
 * Oczekiwany udział grupy testowej w logach
 *   = udział × (1 − średnia utrata) / ( udział × (1 − średnia utrata) + (1 − udział) ),
 * gdzie średnia utrata to średnia szansa utraty po wszystkich rekordach.
 */
export function brokenSampler(
  category: ArrayLike<number>,
  config: Partial<BrokenSamplerConfig>,
  rng: Rng,
): Selection & { group: Uint8Array; observedTreatmentShare: number; expectedTreatmentShare: number; control: number; treatment: number } {
  const cfg = { ...DEFAULT_BROKEN_SAMPLER, ...config };
  checkChance('udział grupy testowej', cfg.treatmentShare);
  cfg.lossInTreatment.forEach((p) => checkChance('szansa utraty', p));
  const n = category.length;
  const group = new Uint8Array(n);
  const kept = new Uint8Array(n);
  let lossSum = 0;
  let control = 0;
  let treatment = 0;
  for (let i = 0; i < n; i++) {
    const c = category[i];
    if (!Number.isInteger(c) || c < 0 || c >= cfg.lossInTreatment.length) throw new Error(`Stacja: kategoria ${c} nie ma szansy utraty`);
    const loss = cfg.lossInTreatment[c];
    lossSum += loss;
    const isTreatment = rng.float() < cfg.treatmentShare;
    group[i] = isTreatment ? 1 : 0;
    const survives = !isTreatment || rng.float() >= loss;
    kept[i] = survives ? 1 : 0;
    if (survives) {
      if (isTreatment) treatment++;
      else control++;
    }
  }
  const meanLoss = n > 0 ? lossSum / n : 0;
  const t = cfg.treatmentShare * (1 - meanLoss);
  const expectedTreatmentShare = t + (1 - cfg.treatmentShare) > 0 ? t / (t + (1 - cfg.treatmentShare)) : NaN;
  const seen = control + treatment;
  return { ...selection(kept), group, observedTreatmentShare: seen > 0 ? treatment / seen : NaN, expectedTreatmentShare, control, treatment };
}

/**
 * Test chi-kwadrat proporcji próby (sprawdzian SRM), jeden stopień swobody.
 *   oczekiwane = wszystkie × zamierzony udział (i reszta dla drugiej grupy),
 *   wynik = suma (zaobserwowane − oczekiwane)² / oczekiwane,
 *   wartość p = szansa, że chi-kwadrat z 1 stopniem przekroczy wynik = 2 × dystrybuanta dzwonu w (−√wynik).
 * Zgodne ze scipy.stats.chisquare([kontrolna, testowa], [oczekiwane…]).
 */
export function srmChiSquare(control: number, treatment: number, treatmentShare = 0.5): { statistic: number; pValue: number; expectedControl: number; expectedTreatment: number } {
  checkCount('liczba w grupie kontrolnej', control);
  checkCount('liczba w grupie testowej', treatment);
  if (!(treatmentShare > 0 && treatmentShare < 1)) throw new Error('Stacja: udział grupy testowej musi być z przedziału (0, 1)');
  const total = control + treatment;
  const expectedTreatment = total * treatmentShare;
  const expectedControl = total - expectedTreatment;
  if (total === 0) return { statistic: NaN, pValue: NaN, expectedControl, expectedTreatment };
  const statistic = (control - expectedControl) ** 2 / expectedControl + (treatment - expectedTreatment) ** 2 / expectedTreatment;
  return { statistic, pValue: 2 * normalCdf(-Math.sqrt(statistic)), expectedControl, expectedTreatment };
}
