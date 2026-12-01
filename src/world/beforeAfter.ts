/**
 * Lekcja 7.1 — sesje „przed" i „po" wdrożeniu buildu ze średnim czasem klatki w strefie (ms).
 *
 * Przepis na czas klatki jednej sesji (wszystkie składniki się dodają):
 *
 *   poziom sesji = czas bazowy × obciążenie strefy × mnożnik klasy sprzętu
 *                + efekt buildu                      (tylko sesje „po")
 *                + trend × numer dnia                (dzień 0 = wdrożenie; „przed" ma dni ujemne)
 *                + dopłata za weekend                (tylko sobota i niedziela)
 *                + szum sesji                        (średnio 0; kształt: dzwon albo długi ogon)
 *
 *   próbka       = poziom sesji + szum próbki        (próbki z jednej sesji mają wspólny poziom,
 *                                                     więc są do siebie podobne)
 *
 *   czas klatki sesji = średnia z jej próbek, a gdy próbek nie ma — po prostu poziom sesji.
 *
 * Bez przełączników psucia sesje „przed" i „po" różnią się WYŁĄCZNIE efektem buildu: pochodzą
 * z pełnych tygodni, mają ten sam skład sprzętu, nie ma trendu ani dopłaty za weekend.
 * Każdy przełącznik (CONFOUND_PRESETS) dokłada różnicę, która z buildem nie ma nic wspólnego;
 * `beforeAfterTruth` rozpisuje oczekiwaną różnicę na te składniki.
 */
import type { Rng } from '../stats/rng';
import {
  BASE_FRAME_MS,
  CONFOUND_PRESETS,
  DEFAULT_BEFORE_AFTER,
  FRAME_FACTOR,
  HOURLY_RHYTHM,
  WEEKLY_RHYTHM,
  ZONES,
  type BeforeAfterConfig,
  type ConfoundName,
  type HardwareIndex,
  type PerHardware,
  type ZoneId,
} from './defaults';
import {
  checkCount,
  checkNonNegative,
  checkNumber,
  cumulative,
  normalizeShares,
  pickCategory,
  streamRng,
  type RngSource,
} from './util';

// ───────────────────────────── drobne funkcje świata ─────────────────────────────

/** Oczekiwany czas klatki (ms) w strefie na danej klasie sprzętu: czas bazowy × obciążenie strefy × mnożnik klasy. */
export function zoneFrameMs(zone: ZoneId, hardware: HardwareIndex): number {
  const z = ZONES.find((x) => x.id === zone);
  if (!z) throw new Error(`Stacja: nieznana strefa ${String(zone)}`);
  return BASE_FRAME_MS * z.load * FRAME_FACTOR[hardware];
}

/** Dzień tygodnia (0 = poniedziałek … 6 = niedziela) dla numeru dnia liczonego od wdrożenia. */
export function weekdayOf(day: number, deployWeekday = DEFAULT_BEFORE_AFTER.deployWeekday): number {
  return (((day + deployWeekday) % 7) + 7) % 7;
}

/** Sobota albo niedziela. */
export function isWeekend(weekday: number): boolean {
  return weekday >= 5;
}

/**
 * Ustawienia z włączonymi przełącznikami psucia danych. Wartości przełączników (CONFOUND_PRESETS)
 * nadpisują odpowiednie pola `base`; reszta zostaje bez zmian.
 *
 *   withConfounds({ buildEffectMs: 0 }, { trend: true })
 */
export function withConfounds(
  base: Partial<BeforeAfterConfig>,
  on: Partial<Record<ConfoundName, boolean>>,
): Partial<BeforeAfterConfig> {
  let cfg = { ...base };
  for (const name of Object.keys(CONFOUND_PRESETS) as ConfoundName[]) {
    if (on[name]) cfg = { ...cfg, ...CONFOUND_PRESETS[name] };
  }
  return cfg;
}

// ───────────────────────────── przygotowanie modelu ─────────────────────────────

function resolveBeforeAfter(config: Partial<BeforeAfterConfig>): BeforeAfterConfig {
  const cfg = { ...DEFAULT_BEFORE_AFTER, ...config };
  if (!ZONES.some((z) => z.id === cfg.zone)) throw new Error(`Stacja: nieznana strefa ${String(cfg.zone)}`);
  checkCount('liczba sesji na grupę', cfg.sessionsPerGroup);
  if (cfg.sessionsPerGroup < 1) throw new Error('Stacja: w każdej grupie musi być przynajmniej jedna sesja');
  checkNumber('efekt buildu', cfg.buildEffectMs);
  checkNonNegative('rozrzut między sesjami', cfg.sessionSdMs);
  if (cfg.shape !== 'bell' && cfg.shape !== 'longTail') throw new Error(`Stacja: nieznany kształt rozkładu ${String(cfg.shape)}`);
  if (!(cfg.tailSigma > 0) || !Number.isFinite(cfg.tailSigma)) throw new Error('Stacja: ciężkość ogona musi być liczbą dodatnią');
  cfg.hardwareShares = normalizeShares('udziały sprzętu przed', cfg.hardwareShares) as PerHardware;
  if (cfg.hardwareSharesAfter) cfg.hardwareSharesAfter = normalizeShares('udziały sprzętu po', cfg.hardwareSharesAfter) as PerHardware;
  checkNumber('trend', cfg.trendMsPerDay);
  checkNumber('dopłata za weekend', cfg.weekendLoadMs);
  if (cfg.window !== 'fullWeeks' && cfg.window !== 'weekendVsWorkdays') throw new Error(`Stacja: nieznany dobór dni ${String(cfg.window)}`);
  checkCount('liczba tygodni', cfg.weeks);
  if (cfg.weeks < 1) throw new Error('Stacja: grupa musi obejmować przynajmniej jeden tydzień');
  checkCount('dzień tygodnia wdrożenia', cfg.deployWeekday);
  if (cfg.deployWeekday > 6) throw new Error('Stacja: dzień tygodnia wdrożenia to liczba 0…6');
  checkCount('liczba próbek na sesję', cfg.samplesPerSession);
  checkNonNegative('rozrzut próbek', cfg.sampleSdMs);
  if (!(cfg.durationMedianMin > 0)) throw new Error('Stacja: mediana długości sesji musi być dodatnia');
  checkNonNegative('rozrzut długości sesji', cfg.durationSigma);
  checkNonNegative('najkrótszy czas klatki', cfg.minFrameMs);
  return cfg;
}

/** Z jakich dni losuje grupa i z jakimi szansami. */
interface GroupPlan {
  /** Numery dni (względem wdrożenia). */
  days: number[];
  /** Szansa każdego dnia (rytm tygodniowy sprowadzony do sumy 1). */
  dayChance: number[];
  dayCum: number[];
  /** Część czasu klatki zależna od dnia: trend × dzień + dopłata za weekend. */
  dayMs: number[];
  shares: PerHardware;
  hardwareCum: number[];
  /** Efekt buildu w tej grupie (0 dla „przed"). */
  buildMs: number;
}

interface Model {
  cfg: BeforeAfterConfig;
  /** Czas klatki w strefie dla klas sprzętu, bez żadnych dodatków. */
  baseMs: PerHardware;
  groups: [GroupPlan, GroupPlan];
  hourCum: number[];
}

function groupDays(cfg: BeforeAfterConfig, group: 0 | 1): number[] {
  const days: number[] = [];
  if (cfg.window === 'fullWeeks') {
    const span = 7 * cfg.weeks;
    for (let k = 0; k < span; k++) days.push(group === 0 ? k - span : k);
    return days;
  }
  // „przed": ostatnie dni weekendowe przed wdrożeniem; „po": pierwsze dni robocze od wdrożenia
  const want = (group === 0 ? 2 : 5) * cfg.weeks;
  for (let d = group === 0 ? -1 : 0; days.length < want; d += group === 0 ? -1 : 1) {
    if (isWeekend(weekdayOf(d, cfg.deployWeekday)) === (group === 0)) days.push(d);
  }
  return group === 0 ? days.reverse() : days;
}

function buildModel(cfg: BeforeAfterConfig): Model {
  const baseMs: PerHardware = [zoneFrameMs(cfg.zone, 0), zoneFrameMs(cfg.zone, 1), zoneFrameMs(cfg.zone, 2)];
  const plan = (group: 0 | 1): GroupPlan => {
    const days = groupDays(cfg, group);
    const weekdays = days.map((d) => weekdayOf(d, cfg.deployWeekday));
    const dayChance = normalizeShares('rytm tygodniowy', weekdays.map((w) => WEEKLY_RHYTHM[w]));
    const shares = group === 1 && cfg.hardwareSharesAfter ? cfg.hardwareSharesAfter : cfg.hardwareShares;
    return {
      days,
      dayChance,
      dayCum: cumulative(dayChance),
      dayMs: days.map((d, k) => cfg.trendMsPerDay * d + (isWeekend(weekdays[k]) ? cfg.weekendLoadMs : 0)),
      shares,
      hardwareCum: cumulative(shares),
      buildMs: group === 1 ? cfg.buildEffectMs : 0,
    };
  };
  return { cfg, baseMs, groups: [plan(0), plan(1)], hourCum: cumulative(normalizeShares('rytm dobowy', HOURLY_RHYTHM)) };
}

/**
 * Szum o średniej 0 i odchyleniu 1 w wybranym kształcie, zrobiony z liczby z dzwonu.
 * Długi ogon: e do potęgi (ciężkość × z) — czyli rozkład logarytmiczno-normalny — przesunięty
 * i przeskalowany tak, żeby średnia wyszła 0, a odchylenie 1. Zostaje sam kształt: większość
 * wartości trochę poniżej zera, nieliczne daleko w prawo.
 */
function shapedNoise(z: number, longTail: boolean, tailSigma: number): number {
  if (!longTail) return z;
  const e = Math.exp(tailSigma * tailSigma);
  return (Math.exp(tailSigma * z) - Math.sqrt(e)) / Math.sqrt((e - 1) * e);
}

// ───────────────────────────── dane ─────────────────────────────

/**
 * Dane jednego porównania przed/po. Jedna pozycja w każdej tablicy = jedna sesja.
 * Sesje „przed" zajmują pozycje 0…perGroup−1, sesje „po" — perGroup…n−1.
 */
export interface BeforeAfterData {
  /** Ustawienia, z których powstały dane (po uzupełnieniu domyślnymi; udziały znormowane). */
  config: BeforeAfterConfig;
  /** Liczba wszystkich sesji (obie grupy razem). */
  n: number;
  /** Liczba sesji w jednej grupie. */
  perGroup: number;
  /** Grupa: 0 = „przed", 1 = „po". Jednocześnie numer wersji buildu w `config.builds`. */
  group: Uint8Array;
  /** Dzień startu liczony od wdrożenia (dzień 0); sesje „przed" mają dni ujemne. */
  day: Int16Array;
  /** Dzień tygodnia: 0 = poniedziałek … 6 = niedziela. */
  weekday: Uint8Array;
  /** Godzina startu 0…23. */
  hour: Uint8Array;
  /** Klasa sprzętu: 0 = słaby, 1 = średni, 2 = mocny. */
  hardware: Uint8Array;
  /** Długość sesji w minutach (długi ogon). */
  durationMin: Float64Array;
  /** Prawdziwy poziom sesji (ms) — czego z danych nie widać wprost, gdy sesja ma próbki. */
  levelMs: Float64Array;
  /** Średni czas klatki sesji (ms): średnia z próbek, a bez próbek — poziom sesji. To jest wartość do porównań. */
  frameMs: Float64Array;
  /** Liczba próbek w każdej sesji (0 = brak). */
  samplesPerSession: number;
  /** Wszystkie próbki czasu klatki (ms), sesja po sesji: próbki sesji i to pozycje i × samplesPerSession … (i + 1) × samplesPerSession − 1. */
  samples: Float64Array;
}

/**
 * Generuje jedno porównanie przed/po.
 *
 * Każda sesja zużywa stałą liczbę losowań, a próbki mają osobny strumień. Skutek: przełączenie
 * trendu, kształtu, efektu albo liczby próbek nie przestawia pozostałych cech sesji — klocki
 * przesuwają się, zamiast losować się od nowa.
 */
export function generateBeforeAfter(config: Partial<BeforeAfterConfig>, rng: Rng): BeforeAfterData {
  const cfg = resolveBeforeAfter(config);
  const model = buildModel(cfg);
  const per = cfg.sessionsPerGroup;
  const n = 2 * per;
  const m = cfg.samplesPerSession;
  const rSession = rng.fork(1);
  const rSample = rng.fork(2);
  const longTail = cfg.shape === 'longTail';

  const group = new Uint8Array(n);
  const day = new Int16Array(n);
  const weekday = new Uint8Array(n);
  const hour = new Uint8Array(n);
  const hardware = new Uint8Array(n);
  const durationMin = new Float64Array(n);
  const levelMs = new Float64Array(n);
  const frameMs = new Float64Array(n);
  const samples = new Float64Array(n * m);

  for (let i = 0; i < n; i++) {
    const g = i < per ? 0 : 1;
    const plan = model.groups[g];
    // zawsze te same pięć losowań, w tej samej kolejności
    const uDay = rSession.float();
    const uHour = rSession.float();
    const uHardware = rSession.float();
    const zNoise = rSession.normal();
    const zDuration = rSession.normal();

    const k = pickCategory(uDay, plan.dayCum);
    const hw = pickCategory(uHardware, plan.hardwareCum);
    const level = Math.max(
      cfg.minFrameMs,
      model.baseMs[hw] + plan.buildMs + plan.dayMs[k] + cfg.sessionSdMs * shapedNoise(zNoise, longTail, cfg.tailSigma),
    );

    group[i] = g;
    day[i] = plan.days[k];
    weekday[i] = weekdayOf(plan.days[k], cfg.deployWeekday);
    hour[i] = pickCategory(uHour, model.hourCum);
    hardware[i] = hw;
    durationMin[i] = cfg.durationMedianMin * Math.exp(cfg.durationSigma * zDuration);
    levelMs[i] = level;

    if (m === 0) {
      frameMs[i] = level;
    } else {
      let sum = 0;
      const start = i * m;
      for (let j = 0; j < m; j++) {
        const s = Math.max(cfg.minFrameMs, level + cfg.sampleSdMs * rSample.normal());
        samples[start + j] = s;
        sum += s;
      }
      frameMs[i] = sum / m;
    }
  }

  return { config: cfg, n, perGroup: per, group, day, weekday, hour, hardware, durationMin, levelMs, frameMs, samplesPerSession: m, samples };
}

/**
 * Wiele niezależnych powtórzeń tego samego porównania (tryb „100 eksperymentów").
 * Eksperyment numer k korzysta z własnego strumienia losowości.
 *
 * @param source generator (eksperymenty dostają strumienie potomne) albo funkcja numer → generator, np. env.rng
 */
export function generateExperiments(count: number, config: Partial<BeforeAfterConfig>, source: RngSource): BeforeAfterData[] {
  checkCount('liczba eksperymentów', count);
  const out: BeforeAfterData[] = [];
  for (let k = 0; k < count; k++) out.push(generateBeforeAfter(config, streamRng(source, k)));
  return out;
}

/** Średnie czasy klatki sesji jednej grupy (0 = „przed", 1 = „po") — widok na te same dane, bez kopiowania. */
export function groupFrameMs(data: BeforeAfterData, group: 0 | 1): Float64Array {
  return group === 0 ? data.frameMs.subarray(0, data.perGroup) : data.frameMs.subarray(data.perGroup);
}

/** Wszystkie próbki jednej grupy, sesja po sesji — widok bez kopiowania. */
export function groupSamples(data: BeforeAfterData, group: 0 | 1): Float64Array {
  const cut = data.perGroup * data.samplesPerSession;
  return group === 0 ? data.samples.subarray(0, cut) : data.samples.subarray(cut);
}

/** Próbki jednej sesji — widok bez kopiowania. */
export function sessionSamples(data: BeforeAfterData, session: number): Float64Array {
  const m = data.samplesPerSession;
  return data.samples.subarray(session * m, (session + 1) * m);
}

/** Jedna sesja jako zwykły obiekt (do podpisów i podglądu). */
export interface SessionRecord {
  index: number;
  group: 0 | 1;
  /** Wersja buildu, np. „1.5". */
  build: string;
  day: number;
  weekday: number;
  hour: number;
  hardware: HardwareIndex;
  durationMin: number;
  frameMs: number;
}

export function sessionAt(data: BeforeAfterData, i: number): SessionRecord {
  if (!Number.isInteger(i) || i < 0 || i >= data.n) throw new Error(`Stacja: nie ma sesji numer ${i}`);
  const group = data.group[i] as 0 | 1;
  return {
    index: i,
    group,
    build: data.config.builds[group],
    day: data.day[i],
    weekday: data.weekday[i],
    hour: data.hour[i],
    hardware: data.hardware[i] as HardwareIndex,
    durationMin: data.durationMin[i],
    frameMs: data.frameMs[i],
  };
}

// ───────────────────────────── prawda ─────────────────────────────

/**
 * Prawda o porównaniu przed/po: czego należy się spodziewać przy podanych ustawieniach.
 * Liczone wprost z ustawień, bez losowania. (Pomija podnoszenie wartości do `minFrameMs` —
 * przy rozsądnych ustawieniach nie zdarza się ono praktycznie nigdy.)
 */
export interface BeforeAfterTruth {
  /** Czas klatki w strefie dla klas sprzętu [słaby, średni, mocny], bez żadnych dodatków. */
  frameMsByHardware: PerHardware;
  /** Oczekiwana średnia grupy „przed". */
  meanBefore: number;
  /** Oczekiwana średnia grupy „po". */
  meanAfter: number;
  /** Oczekiwana różnica = średnia po − średnia przed = suma czterech składników poniżej. */
  expectedDiff: number;
  /** Skąd bierze się oczekiwana różnica. Tylko `build` jest zasługą buildu; reszta to psucie danych. */
  parts: {
    /** Prawdziwy efekt buildu. */
    build: number;
    /** Trend: nachylenie × (średni dzień „po" − średni dzień „przed"). */
    trend: number;
    /** Dzień tygodnia: dopłata za weekend × (udział weekendu „po" − udział weekendu „przed"). */
    weekday: number;
    /** Zmiana składu sprzętu: suma po klasach (udział „po" − udział „przed") × czas klatki klasy. */
    mix: number;
  };
  /** Rozrzut średnich czasów klatki sesji w grupie „przed" (odchylenie standardowe). */
  sdBefore: number;
  /** To samo w grupie „po". */
  sdAfter: number;
  /**
   * Jak bardzo skacze sama różnica średnich między powtórzeniami eksperymentu (odchylenie standardowe)
   * = pierwiastek z ( rozrzut „przed"² / liczba sesji + rozrzut „po"² / liczba sesji ).
   */
  seDiff: number;
  /** Dni, z których pochodzą grupy, i szansa każdego dnia. */
  days: { before: number[]; after: number[]; chanceBefore: number[]; chanceAfter: number[] };
  /** Tylko gdy sesje mają próbki: ile naprawdę informacji niosą. */
  samples: null | {
    /** Jaka część rozrzutu pojedynczych próbek to różnice MIĘDZY sesjami (0…1). Im więcej, tym bardziej próbki z jednej sesji „mówią to samo". */
    betweenSessionShare: number;
    /** Ile razy mniej informacji niż sugeruje liczba próbek: 1 + (próbek na sesję − 1) × udział powyżej. */
    designEffect: number;
    /** Liczba próbek w grupie. */
    samplesPerGroup: number;
    /** Efektywna liczba niezależnych obserwacji w grupie = liczba próbek / efekt schematu. */
    effectiveSamplesPerGroup: number;
    /** BŁĘDNY rozrzut różnicy, który wychodzi, gdy każdą próbkę potraktować jak niezależną obserwację. */
    naiveSeDiff: number;
  };
}

export function beforeAfterTruth(config: Partial<BeforeAfterConfig> = {}): BeforeAfterTruth {
  const cfg = resolveBeforeAfter(config);
  const model = buildModel(cfg);
  const [before, after] = model.groups;
  const n = cfg.sessionsPerGroup;
  const m = cfg.samplesPerSession;

  /** Średnia i wariancja wielkości przyjmującej wartości `values` z szansami `chance`. */
  const moments = (values: readonly number[], chance: readonly number[]): { mean: number; variance: number } => {
    let mean = 0;
    for (let k = 0; k < values.length; k++) mean += chance[k] * values[k];
    let variance = 0;
    for (let k = 0; k < values.length; k++) variance += chance[k] * (values[k] - mean) * (values[k] - mean);
    return { mean, variance };
  };
  const meanOf = (values: readonly number[], chance: readonly number[]): number => moments(values, chance).mean;

  const describeGroup = (g: GroupPlan) => {
    const hw = moments(model.baseMs, g.shares);
    const dayPart = moments(g.dayMs, g.dayChance);
    return {
      mean: hw.mean + dayPart.mean + g.buildMs,
      // sprzęt, dzień i szum sesji są niezależne, więc ich wariancje się dodają
      levelVariance: hw.variance + dayPart.variance + cfg.sessionSdMs * cfg.sessionSdMs,
    };
  };
  const b = describeGroup(before);
  const a = describeGroup(after);
  const sampleVar = cfg.sampleSdMs * cfg.sampleSdMs;
  // średnia z m próbek skacze wokół poziomu sesji z wariancją (wariancja próbki / m)
  const meanNoise = m > 0 ? sampleVar / m : 0;
  const varBefore = b.levelVariance + meanNoise;
  const varAfter = a.levelVariance + meanNoise;

  const weekend = (g: GroupPlan): number =>
    meanOf(g.days.map((d) => (isWeekend(weekdayOf(d, cfg.deployWeekday)) ? 1 : 0)), g.dayChance);

  const parts = {
    build: cfg.buildEffectMs,
    trend: cfg.trendMsPerDay * (meanOf(after.days, after.dayChance) - meanOf(before.days, before.dayChance)),
    weekday: cfg.weekendLoadMs * (weekend(after) - weekend(before)),
    mix: meanOf(model.baseMs, after.shares) - meanOf(model.baseMs, before.shares),
  };

  let samples: BeforeAfterTruth['samples'] = null;
  if (m > 0) {
    const levelVariance = (b.levelVariance + a.levelVariance) / 2;
    const total = levelVariance + sampleVar;
    const betweenSessionShare = total > 0 ? levelVariance / total : 0;
    const designEffect = 1 + (m - 1) * betweenSessionShare;
    samples = {
      betweenSessionShare,
      designEffect,
      samplesPerGroup: n * m,
      effectiveSamplesPerGroup: (n * m) / designEffect,
      naiveSeDiff: Math.sqrt((b.levelVariance + sampleVar) / (n * m) + (a.levelVariance + sampleVar) / (n * m)),
    };
  }

  return {
    frameMsByHardware: [model.baseMs[0], model.baseMs[1], model.baseMs[2]],
    meanBefore: b.mean,
    meanAfter: a.mean,
    expectedDiff: a.mean - b.mean,
    parts,
    sdBefore: Math.sqrt(varBefore),
    sdAfter: Math.sqrt(varAfter),
    seDiff: Math.sqrt(varBefore / n + varAfter / n),
    days: { before: [...before.days], after: [...after.days], chanceBefore: [...before.dayChance], chanceAfter: [...after.dayChance] },
    samples,
  };
}
