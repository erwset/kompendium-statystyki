/**
 * OŚ CZASU „STACJI" — szeregi czasowe metryk dziennych i godzinowych ze znanymi składnikami (plan 3.4).
 * Korzystają z niej części 1.16, 5, 9.7, 10, 11 i 13. Każdy szereg jest sumą składników, a składniki
 * są zwracane osobno — lekcja może pokazać każdy z nich, złożyć je z powrotem i porównać z tym, co
 * „wyłowiła" metoda.
 *
 * SPIS FUNKCJI
 *   Szereg metryki
 *     generateSeries(config, rng)          — poziom + trend + rytm tygodniowy i dobowy + szum z autokorelacją + skok + wyskoki + zmiana rozrzutu
 *     seriesExpected(config)               — część przewidywalna szeregu (bez szumu i wyskoków) — „prawda" w każdym punkcie
 *     sumParts(parts, names)               — suma wybranych składników (np. tylko poziom + trend)
 *     SERIES_PARTS, SERIES_PRESETS         — nazwy składników i gotowe ustawienia do lekcji
 *     WEEKLY_PATTERN, DAILY_PATTERN        — addytywne wzory tygodnia i doby (sumują się do zera)
 *     ar1EffectiveSize(n, phi)             — ile „naprawdę niezależnych" obserwacji jest w n punktach z autokorelacją
 *   Liczba sesji
 *     generateHourlySessions(config, rng)  — liczba sesji w każdej godzinie (Poisson z rytmem dobowym i tygodniowym)
 *   Przed i po z grupą porównawczą
 *     generateComparison(config, rng)      — strefa ze zmianą i strefa bez zmiany, wydarzenia współbieżne, nierównoległe trendy
 *     comparisonTruth(config)              — prawdziwy efekt, oczekiwany wynik naiwnego przed/po i różnicy w różnicach, źródła obciążenia
 *     COMPARISON_EVENTS                    — gotowe wydarzenia współbieżne (święto, kampania)
 *   Regresja do średniej
 *     generateWorstZones(config, rng)      — dwa tygodnie pomiarów wielu stref i wybór „najgorszych" do naprawy
 *     worstZonesTruth(config)              — rzetelność pomiaru i oczekiwana „poprawa" najgorszych bez żadnej naprawy
 *
 * KONWENCJE
 *   - Dni liczymy od 0; dzień tygodnia: 0 = poniedziałek … 6 = niedziela; godzina 0…23.
 *   - Trend jest zawsze „na dzień", także w szeregu godzinowym (w godzinie t mija t / 24 dnia).
 *   - Szum z autokorelacją to proces AR(1) opisany ROZRZUTEM CAŁKOWITYM (σ) i korelacją sąsiadów (φ):
 *       szum teraz = φ × szum przed chwilą + √(1 − φ²) × σ × z.
 *     W statsmodels ten sam proces to ArmaProcess([1, −φ], [1]) z odchyleniem zaburzenia √(1 − φ²) × σ.
 */
import type { Rng } from '../stats/rng';
import { HOURLY_RHYTHM, WEEKLY_RHYTHM } from './defaults';
import { normalCdf, normalPdf } from '../stats/prob';
import { drawPoisson } from './telemetry';
import { checkCount, checkNonNegative, checkNumber } from './util';

// ═════════════════════════════ wzory tygodnia i doby ═════════════════════════════

/**
 * Addytywny wzór tygodnia (pn…nd): od poniedziałku do czwartku −0,4, piątek 0, sobota i niedziela +0,8.
 * Suma po tygodniu = 0, więc pełny tydzień nie zmienia średniej. Mnożony przez „amplitudę tygodniową".
 */
export const WEEKLY_PATTERN: readonly number[] = [-0.4, -0.4, -0.4, -0.4, 0, 0.8, 0.8];

/**
 * Addytywny wzór doby (godziny 0…23) zrobiony z rytmu dobowego ruchu (HOURLY_RHYTHM):
 * wzór = rytm godziny / średni rytm − 1. Suma po dobie = 0; dołek nad ranem (≈ −0,9), szczyt o 20 (≈ +1,35).
 */
export const DAILY_PATTERN: readonly number[] = (() => {
  const meanRhythm = HOURLY_RHYTHM.reduce((a, b) => a + b, 0) / HOURLY_RHYTHM.length;
  return HOURLY_RHYTHM.map((r) => r / meanRhythm - 1);
})();

const MEAN_WEEKLY_RHYTHM = WEEKLY_RHYTHM.reduce((a, b) => a + b, 0) / WEEKLY_RHYTHM.length;
const SUM_HOURLY_RHYTHM = HOURLY_RHYTHM.reduce((a, b) => a + b, 0);

function checkAutocorrelation(phi: number): void {
  if (!(phi > -1 && phi < 1)) throw new Error(`Stacja: autokorelacja musi być z przedziału (−1, 1), dostałem ${phi}`);
}

function checkIndexOrNull(name: string, x: number | null): void {
  if (x !== null) checkCount(name, x);
}

// ═════════════════════════════ szereg metryki ═════════════════════════════

export type Granularity = 'day' | 'hour';

/** Składniki szeregu — wartość w każdym punkcie jest ich sumą. */
export type SeriesPart = 'level' | 'trend' | 'weekly' | 'daily' | 'step' | 'noise' | 'spikes';
export const SERIES_PARTS: { id: SeriesPart; name: string; english: string }[] = [
  { id: 'level', name: 'poziom', english: 'level' },
  { id: 'trend', name: 'trend', english: 'trend' },
  { id: 'weekly', name: 'rytm tygodniowy', english: 'weekly seasonality' },
  { id: 'daily', name: 'rytm dobowy', english: 'daily seasonality' },
  { id: 'step', name: 'skok po wdrożeniu', english: 'level shift' },
  { id: 'noise', name: 'szum', english: 'noise' },
  { id: 'spikes', name: 'pojedyncze wyskoki', english: 'outliers' },
];

export interface SeriesConfig {
  /** Krok szeregu: dzień albo godzina. */
  granularity: Granularity;
  /** Liczba punktów. */
  points: number;
  /** Dzień tygodnia pierwszego punktu (0 = poniedziałek). */
  startWeekday: number;
  /** Poziom metryki (np. średni czas klatki w ms). */
  level: number;
  /** Trend: o tyle zmienia się metryka z każdym dniem. */
  trendPerDay: number;
  /** Rytm tygodniowy: mnożnik WEEKLY_PATTERN (1 → weekend +0,8, dni robocze −0,4). */
  weeklyAmplitude: number;
  /** Rytm dobowy: mnożnik DAILY_PATTERN (tylko w szeregu godzinowym). */
  dailyAmplitude: number;
  /** Rozrzut szumu (odchylenie standardowe). */
  noiseSd: number;
  /** Korelacja szumu w sąsiednich punktach (−1…1, bez końców). */
  noiseAutocorrelation: number;
  /** Zmiana rozrzutu: od punktu `noiseChangeAt` szum ma rozrzut `noiseSdAfter` (null = bez zmiany). */
  noiseSdAfter: number | null;
  noiseChangeAt: number | null;
  /** Skok w dniu wdrożenia: od punktu `stepAt` metryka przesuwa się o `stepSize` (null = bez wdrożenia). */
  stepAt: number | null;
  stepSize: number;
  /** Zmiana nachylenia po wdrożeniu: dodatkowy trend na dzień, liczony od punktu wdrożenia. */
  slopeChangePerDay: number;
  /** Liczba pojedynczych wyskoków w losowych punktach i ich wielkość. */
  spikeCount: number;
  spikeSize: number;
  /** Podpis metryki i jednostka. */
  label: string;
  unit: string;
}

export const DEFAULT_SERIES: SeriesConfig = {
  granularity: 'day',
  points: 56, // osiem pełnych tygodni
  startWeekday: 0,
  level: 20,
  trendPerDay: 0,
  weeklyAmplitude: 1, // weekend 20,8 ms, dni robocze 19,6 ms
  dailyAmplitude: 1,
  noiseSd: 0.5,
  noiseAutocorrelation: 0.5,
  noiseSdAfter: null,
  noiseChangeAt: null,
  stepAt: null,
  stepSize: 0,
  slopeChangePerDay: 0,
  spikeCount: 0,
  spikeSize: 3,
  label: 'średni czas klatki w Arenie',
  unit: 'ms',
};

/** Gotowe ustawienia do lekcji (nadpisują DEFAULT_SERIES). */
export const SERIES_PRESETS: Record<'deploy' | 'deployWithSlope' | 'trend' | 'spikes' | 'varianceChange' | 'hourly', Partial<SeriesConfig>> = {
  /** Wdrożenie w połowie (dzień 28): skok o −1,8 ms. */
  deploy: { stepAt: 28, stepSize: -1.8 },
  /** Wdrożenie: skok o −1 ms i od tej pory dodatkowa poprawa o 0,05 ms dziennie. */
  deployWithSlope: { stepAt: 28, stepSize: -1, slopeChangePerDay: -0.05 },
  /** Metryka powoli się poprawia: −0,05 ms dziennie (−2,8 ms przez 8 tygodni). */
  trend: { trendPerDay: -0.05 },
  /** Trzy pojedyncze wyskoki o +4 ms. */
  spikes: { spikeCount: 3, spikeSize: 4 },
  /** Od dnia 28 rozrzut rośnie trzykrotnie (0,5 → 1,5 ms). */
  varianceChange: { noiseChangeAt: 28, noiseSdAfter: 1.5 },
  /** Dwa tygodnie godzina po godzinie: rytm doby (amplituda 2) i tygodnia. */
  hourly: { granularity: 'hour', points: 14 * 24, dailyAmplitude: 2, noiseAutocorrelation: 0.8 },
};

function resolveSeries(config: Partial<SeriesConfig>): SeriesConfig {
  const cfg = { ...DEFAULT_SERIES, ...config };
  if (cfg.granularity !== 'day' && cfg.granularity !== 'hour') throw new Error(`Stacja: nieznany krok szeregu ${String(cfg.granularity)}`);
  checkCount('liczba punktów', cfg.points);
  checkCount('dzień tygodnia startu', cfg.startWeekday);
  if (cfg.startWeekday > 6) throw new Error('Stacja: dzień tygodnia to liczba 0…6');
  for (const [name, x] of [
    ['poziom', cfg.level],
    ['trend', cfg.trendPerDay],
    ['amplituda tygodniowa', cfg.weeklyAmplitude],
    ['amplituda dobowa', cfg.dailyAmplitude],
    ['skok', cfg.stepSize],
    ['zmiana nachylenia', cfg.slopeChangePerDay],
    ['wielkość wyskoku', cfg.spikeSize],
  ] as [string, number][]) checkNumber(name, x);
  checkNonNegative('rozrzut szumu', cfg.noiseSd);
  checkAutocorrelation(cfg.noiseAutocorrelation);
  if (cfg.noiseSdAfter !== null) checkNonNegative('rozrzut szumu po zmianie', cfg.noiseSdAfter);
  checkIndexOrNull('punkt zmiany rozrzutu', cfg.noiseChangeAt);
  checkIndexOrNull('punkt wdrożenia', cfg.stepAt);
  checkCount('liczba wyskoków', cfg.spikeCount);
  if (cfg.spikeCount > cfg.points) throw new Error('Stacja: wyskoków nie może być więcej niż punktów');
  return cfg;
}

/** Szereg metryki z rozpisanymi składnikami. */
export interface Series {
  config: SeriesConfig;
  /** Liczba punktów. */
  n: number;
  /** Dzień każdego punktu (w szeregu godzinowym ułamkowy: godzina 6 dnia 2 to 2,25). */
  day: Float64Array;
  /** Dzień tygodnia: 0 = poniedziałek … 6 = niedziela. */
  weekday: Uint8Array;
  /** Godzina 0…23 (w szeregu dziennym zawsze 0). */
  hour: Uint8Array;
  /** Wartość = suma wszystkich składników. */
  value: Float64Array;
  /** Składniki osobno (każdy ma n punktów). */
  parts: Record<SeriesPart, Float64Array>;
  /** Część przewidywalna = poziom + trend + rytmy + skok (to, wokół czego skacze szum). */
  expected: Float64Array;
  /** Numery punktów z wyskokami (rosnąco). */
  spikeAt: number[];
}

/** Kalendarz punktu t: dzień (ułamkowy), dzień tygodnia, godzina. */
function calendar(cfg: SeriesConfig, t: number): { day: number; weekday: number; hour: number } {
  if (cfg.granularity === 'day') return { day: t, weekday: (cfg.startWeekday + t) % 7, hour: 0 };
  const wholeDay = Math.floor(t / 24);
  return { day: t / 24, weekday: (cfg.startWeekday + wholeDay) % 7, hour: t % 24 };
}

/** Przewidywalne składniki w punkcie t. */
function predictableParts(cfg: SeriesConfig, t: number): { level: number; trend: number; weekly: number; daily: number; step: number } {
  const c = calendar(cfg, t);
  let step = 0;
  if (cfg.stepAt !== null && t >= cfg.stepAt) {
    const stepDay = calendar(cfg, cfg.stepAt).day;
    step = cfg.stepSize + cfg.slopeChangePerDay * (c.day - stepDay);
  }
  return {
    level: cfg.level,
    trend: cfg.trendPerDay * c.day,
    weekly: cfg.weeklyAmplitude * WEEKLY_PATTERN[c.weekday],
    daily: cfg.granularity === 'hour' ? cfg.dailyAmplitude * DAILY_PATTERN[c.hour] : 0,
    step,
  };
}

/**
 * Część przewidywalna szeregu w każdym punkcie:
 *   poziom + trend × dzień + amplituda tygodniowa × wzór tygodnia + amplituda dobowa × wzór doby
 *   + (od wdrożenia) skok + zmiana nachylenia × dni od wdrożenia.
 */
export function seriesExpected(config: Partial<SeriesConfig> = {}): Float64Array {
  const cfg = resolveSeries(config);
  const out = new Float64Array(cfg.points);
  for (let t = 0; t < cfg.points; t++) {
    const p = predictableParts(cfg, t);
    out[t] = p.level + p.trend + p.weekly + p.daily + p.step;
  }
  return out;
}

/**
 * Generuje szereg metryki. Szum i wyskoki mają osobne strumienie losowości: włączenie wyskoków
 * nie zmienia szumu, a zmiana skoku czy trendu nie zmienia niczego losowego.
 */
export function generateSeries(config: Partial<SeriesConfig>, rng: Rng): Series {
  const cfg = resolveSeries(config);
  const n = cfg.points;
  const rNoise = rng.fork(1);
  const rSpikes = rng.fork(2);
  const parts = {} as Record<SeriesPart, Float64Array>;
  for (const p of SERIES_PARTS) parts[p.id] = new Float64Array(n);
  const day = new Float64Array(n);
  const weekday = new Uint8Array(n);
  const hour = new Uint8Array(n);
  const value = new Float64Array(n);
  const expected = new Float64Array(n);

  // wyskoki: losowe różne punkty
  const spikeSet = new Set<number>();
  while (spikeSet.size < cfg.spikeCount) spikeSet.add(rSpikes.int(0, n - 1));
  const spikeAt = [...spikeSet].sort((a, b) => a - b);

  const phi = cfg.noiseAutocorrelation;
  const keep = Math.sqrt(1 - phi * phi);
  let noise = 0;
  for (let t = 0; t < n; t++) {
    const c = calendar(cfg, t);
    day[t] = c.day;
    weekday[t] = c.weekday;
    hour[t] = c.hour;
    const p = predictableParts(cfg, t);
    parts.level[t] = p.level;
    parts.trend[t] = p.trend;
    parts.weekly[t] = p.weekly;
    parts.daily[t] = p.daily;
    parts.step[t] = p.step;
    const sd = cfg.noiseSdAfter !== null && cfg.noiseChangeAt !== null && t >= cfg.noiseChangeAt ? cfg.noiseSdAfter : cfg.noiseSd;
    // pierwszy punkt: szum już „rozkręcony" (ma pełny rozrzut), dalej: φ × poprzedni + świeży kawałek
    noise = t === 0 ? sd * rNoise.normal() : phi * noise + keep * sd * rNoise.normal();
    parts.noise[t] = noise;
    expected[t] = p.level + p.trend + p.weekly + p.daily + p.step;
  }
  for (const t of spikeAt) parts.spikes[t] = cfg.spikeSize;
  for (let t = 0; t < n; t++) value[t] = expected[t] + parts.noise[t] + parts.spikes[t];
  return { config: cfg, n, day, weekday, hour, value, parts, expected, spikeAt };
}

/** Suma wybranych składników punkt po punkcie — np. sumParts(s.parts, ['level', 'trend']). */
export function sumParts(parts: Partial<Record<SeriesPart, ArrayLike<number>>>, names: SeriesPart[]): Float64Array {
  let n = -1;
  for (const name of names) {
    const p = parts[name];
    if (!p) throw new Error(`Stacja: brak składnika ${name}`);
    if (n === -1) n = p.length;
    else if (p.length !== n) throw new Error('Stacja: składniki mają różne długości');
  }
  const out = new Float64Array(Math.max(n, 0));
  for (const name of names) {
    const p = parts[name]!;
    for (let t = 0; t < out.length; t++) out[t] += p[t];
  }
  return out;
}

/**
 * Efektywna liczebność n punktów szumu AR(1) przy liczeniu średniej: ile niezależnych obserwacji
 * dałoby ten sam rozrzut średniej.
 *   efektywna liczebność = n² / ( n + 2 × suma po k = 1…n−1 z (n − k) × φ^k )
 * Dla dużego n to prawie n × (1 − φ) / (1 + φ): przy φ = 0,5 trzy razy mniej niż punktów.
 */
export function ar1EffectiveSize(n: number, phi: number): number {
  checkCount('liczba punktów', n);
  checkAutocorrelation(phi);
  if (n === 0) return 0;
  let extra = 0;
  let power = 1;
  for (let k = 1; k < n; k++) {
    power *= phi;
    extra += (n - k) * power;
  }
  return (n * n) / (n + 2 * extra);
}

// ═════════════════════════════ liczba sesji na godzinę ═════════════════════════════

export interface HourlySessionsConfig {
  days: number;
  startWeekday: number;
  /** Średnia liczba sesji na dzień w przeciętnym tygodniu (bez wzrostu i świąt). */
  sessionsPerDay: number;
  /** Wzrost ruchu: ułamek na dzień (0,01 = +1% dziennie, liniowo). */
  growthPerDay: number;
  /** Dni świąteczne i mnożnik ruchu w te dni. */
  holidays: number[];
  holidayFactor: number;
}

export const DEFAULT_HOURLY_SESSIONS: HourlySessionsConfig = {
  days: 14,
  startWeekday: 0,
  sessionsPerDay: 2400, // średnio 100 sesji na godzinę
  growthPerDay: 0,
  holidays: [],
  holidayFactor: 1.5,
};

function resolveHourly(config: Partial<HourlySessionsConfig>): HourlySessionsConfig {
  const cfg = { ...DEFAULT_HOURLY_SESSIONS, ...config };
  checkCount('liczba dni', cfg.days);
  checkCount('dzień tygodnia startu', cfg.startWeekday);
  if (cfg.startWeekday > 6) throw new Error('Stacja: dzień tygodnia to liczba 0…6');
  checkNonNegative('sesje na dzień', cfg.sessionsPerDay);
  checkNumber('wzrost', cfg.growthPerDay);
  cfg.holidays.forEach((d) => checkCount('dzień świąteczny', d));
  checkNonNegative('mnożnik święta', cfg.holidayFactor);
  return cfg;
}

export interface HourlySessions {
  config: HourlySessionsConfig;
  n: number;
  day: Uint16Array;
  weekday: Uint8Array;
  hour: Uint8Array;
  /** Liczba sesji w godzinie (to widać w logach). */
  count: Uint32Array;
  /** PRAWDA: oczekiwana liczba sesji w godzinie. */
  rate: Float64Array;
}

/**
 * Oczekiwana liczba sesji w godzinie
 *   = sesje na dzień × (rytm dnia tygodnia / średni rytm tygodnia) × (rytm godziny / suma rytmu doby)
 *     × (1 + wzrost × dzień) × (mnożnik święta, jeśli to święto);
 * zaobserwowana liczba ~ Poisson(oczekiwana).
 */
export function generateHourlySessions(config: Partial<HourlySessionsConfig>, rng: Rng): HourlySessions {
  const cfg = resolveHourly(config);
  const n = cfg.days * 24;
  const day = new Uint16Array(n);
  const weekday = new Uint8Array(n);
  const hour = new Uint8Array(n);
  const count = new Uint32Array(n);
  const rate = new Float64Array(n);
  const holidays = new Set(cfg.holidays);
  for (let t = 0; t < n; t++) {
    const d = Math.floor(t / 24);
    const h = t % 24;
    const w = (cfg.startWeekday + d) % 7;
    day[t] = d;
    weekday[t] = w;
    hour[t] = h;
    const r =
      cfg.sessionsPerDay *
      (WEEKLY_RHYTHM[w] / MEAN_WEEKLY_RHYTHM) *
      (HOURLY_RHYTHM[h] / SUM_HOURLY_RHYTHM) *
      Math.max(0, 1 + cfg.growthPerDay * d) *
      (holidays.has(d) ? cfg.holidayFactor : 1);
    rate[t] = r;
    count[t] = drawPoisson(r, rng);
  }
  return { config: cfg, n, day, weekday, hour, count, rate };
}

// ═════════════════════════════ przed/po z grupą porównawczą ═════════════════════════════

/** Wydarzenie w tym samym czasie co wdrożenie (święto, kampania…), które przesuwa metrykę. */
export interface ConcurrentEvent {
  name: string;
  /** Pierwszy i ostatni dzień wydarzenia (względem wdrożenia: dzień 0 = wdrożenie), oba włącznie. */
  fromDay: number;
  toDay: number;
  /** O ile przesuwa metrykę w te dni. */
  size: number;
  /** Kogo dotyczy: obu grup, tylko grupy ze zmianą albo tylko porównawczej. */
  affects: 'both' | 'treated' | 'control';
}

/** Gotowe wydarzenia współbieżne. */
export const COMPARISON_EVENTS: Record<'holiday' | 'campaign', ConcurrentEvent> = {
  /** Długi weekend tuż po wdrożeniu: tłok w całej Stacji, +1,5 ms w obu strefach. Różnica w różnicach go usuwa. */
  holiday: { name: 'święto', fromDay: 3, toDay: 6, size: 1.5, affects: 'both' },
  /** Kampania reklamowa Areny przez dwa tygodnie od wdrożenia: +1 ms tylko w Arenie. Różnica w różnicach jej NIE usuwa. */
  campaign: { name: 'kampania', fromDay: 0, toDay: 13, size: 1, affects: 'treated' },
};

export interface ComparisonConfig {
  /** Liczba dni przed wdrożeniem i od wdrożenia. */
  daysBefore: number;
  daysAfter: number;
  /** Dzień tygodnia wdrożenia (0 = poniedziałek). */
  deployWeekday: number;
  /** Podpisy grup: ze zmianą i porównawczej (druga strefa albo druga platforma). */
  treatedLabel: string;
  controlLabel: string;
  /** Poziomy metryki w obu grupach. */
  treatedLevel: number;
  controlLevel: number;
  /** PRAWDZIWY efekt zmiany w grupie ze zmianą (od dnia 0). */
  effect: number;
  /** Trend wspólny dla obu grup (na dzień). */
  commonTrendPerDay: number;
  /** Dodatkowy trend tylko w grupie ze zmianą — trendy przestają być równoległe. */
  treatedExtraTrendPerDay: number;
  /** Rytm tygodniowy (wspólny): mnożnik WEEKLY_PATTERN. */
  weeklyAmplitude: number;
  /** Szum dzienny w każdej grupie (niezależny między grupami). */
  noiseSd: number;
  noiseAutocorrelation: number;
  /** Wydarzenia współbieżne. */
  events: ConcurrentEvent[];
}

export const DEFAULT_COMPARISON: ComparisonConfig = {
  daysBefore: 28,
  daysAfter: 28,
  deployWeekday: 0,
  treatedLabel: 'Arena',
  controlLabel: 'Hol',
  treatedLevel: 20,
  controlLevel: 12.5,
  effect: -2,
  commonTrendPerDay: 0,
  treatedExtraTrendPerDay: 0,
  weeklyAmplitude: 1,
  noiseSd: 0.4,
  noiseAutocorrelation: 0.3,
  events: [],
};

function resolveComparison(config: Partial<ComparisonConfig>): ComparisonConfig {
  const cfg = { ...DEFAULT_COMPARISON, ...config };
  checkCount('dni przed', cfg.daysBefore);
  checkCount('dni po', cfg.daysAfter);
  if (cfg.daysBefore < 1 || cfg.daysAfter < 1) throw new Error('Stacja: potrzebny przynajmniej jeden dzień przed i jeden po');
  checkCount('dzień tygodnia wdrożenia', cfg.deployWeekday);
  if (cfg.deployWeekday > 6) throw new Error('Stacja: dzień tygodnia to liczba 0…6');
  for (const [name, x] of [
    ['poziom grupy ze zmianą', cfg.treatedLevel],
    ['poziom grupy porównawczej', cfg.controlLevel],
    ['efekt', cfg.effect],
    ['trend wspólny', cfg.commonTrendPerDay],
    ['trend dodatkowy', cfg.treatedExtraTrendPerDay],
    ['amplituda tygodniowa', cfg.weeklyAmplitude],
  ] as [string, number][]) checkNumber(name, x);
  checkNonNegative('rozrzut szumu', cfg.noiseSd);
  checkAutocorrelation(cfg.noiseAutocorrelation);
  for (const e of cfg.events) {
    checkNumber('początek wydarzenia', e.fromDay);
    checkNumber('koniec wydarzenia', e.toDay);
    checkNumber('wielkość wydarzenia', e.size);
    if (!['both', 'treated', 'control'].includes(e.affects)) throw new Error(`Stacja: nieznany zasięg wydarzenia ${String(e.affects)}`);
  }
  return cfg;
}

/** Składniki szeregu jednej grupy w porównaniu przed/po. */
export type ComparisonPart = 'level' | 'trend' | 'weekly' | 'events' | 'effect' | 'noise';

export interface ComparisonGroup {
  /** Wartość = suma składników. */
  value: Float64Array;
  parts: Record<ComparisonPart, Float64Array>;
}

export interface Comparison {
  config: ComparisonConfig;
  /** Liczba dni (przed + po). */
  n: number;
  /** Dzień względem wdrożenia: −daysBefore … daysAfter − 1. */
  day: Int16Array;
  weekday: Uint8Array;
  /** 1 od dnia wdrożenia. */
  after: Uint8Array;
  treated: ComparisonGroup & {
    /** ŚWIAT, KTÓREGO NIE WIDAĆ: ta sama grupa bez zmiany (wartość − efekt). */
    counterfactual: Float64Array;
  };
  control: ComparisonGroup;
}

function eventShift(cfg: ComparisonConfig, day: number, group: 'treated' | 'control'): number {
  let shift = 0;
  for (const e of cfg.events) {
    if (day >= e.fromDay && day <= e.toDay && (e.affects === 'both' || e.affects === group)) shift += e.size;
  }
  return shift;
}

/** Przewidywalne składniki grupy w dniu `day` (bez szumu). */
function comparisonParts(cfg: ComparisonConfig, day: number, group: 'treated' | 'control'): Omit<Record<ComparisonPart, number>, 'noise'> {
  const weekday = (((cfg.deployWeekday + day) % 7) + 7) % 7;
  const treated = group === 'treated';
  return {
    level: treated ? cfg.treatedLevel : cfg.controlLevel,
    trend: (cfg.commonTrendPerDay + (treated ? cfg.treatedExtraTrendPerDay : 0)) * day,
    weekly: cfg.weeklyAmplitude * WEEKLY_PATTERN[weekday],
    events: eventShift(cfg, day, group),
    effect: treated && day >= 0 ? cfg.effect : 0,
  };
}

/**
 * Dwie grupy dzień po dniu: ze zmianą (od dnia 0 działa efekt) i porównawcza (zmiany nie dostała).
 *   wartość = poziom grupy + trend × dzień + rytm tygodnia + wydarzenia + efekt (tylko grupa ze zmianą, od dnia 0) + szum
 * Trend wspólny i rytm są takie same w obu grupach; dodatkowy trend psuje równoległość.
 */
export function generateComparison(config: Partial<ComparisonConfig>, rng: Rng): Comparison {
  const cfg = resolveComparison(config);
  const n = cfg.daysBefore + cfg.daysAfter;
  const rTreated = rng.fork(1);
  const rControl = rng.fork(2);
  const day = new Int16Array(n);
  const weekday = new Uint8Array(n);
  const after = new Uint8Array(n);
  const names: ComparisonPart[] = ['level', 'trend', 'weekly', 'events', 'effect', 'noise'];
  const makeGroup = (): ComparisonGroup => {
    const parts = {} as Record<ComparisonPart, Float64Array>;
    for (const p of names) parts[p] = new Float64Array(n);
    return { value: new Float64Array(n), parts };
  };
  const treated = makeGroup();
  const control = makeGroup();
  const counterfactual = new Float64Array(n);
  const phi = cfg.noiseAutocorrelation;
  const keep = Math.sqrt(1 - phi * phi);
  let noiseT = 0;
  let noiseC = 0;
  for (let i = 0; i < n; i++) {
    const d = i - cfg.daysBefore;
    day[i] = d;
    weekday[i] = (((cfg.deployWeekday + d) % 7) + 7) % 7;
    after[i] = d >= 0 ? 1 : 0;
    noiseT = i === 0 ? cfg.noiseSd * rTreated.normal() : phi * noiseT + keep * cfg.noiseSd * rTreated.normal();
    noiseC = i === 0 ? cfg.noiseSd * rControl.normal() : phi * noiseC + keep * cfg.noiseSd * rControl.normal();
    for (const [g, group, noise] of [
      [treated, 'treated', noiseT],
      [control, 'control', noiseC],
    ] as [ComparisonGroup, 'treated' | 'control', number][]) {
      const p = comparisonParts(cfg, d, group);
      g.parts.level[i] = p.level;
      g.parts.trend[i] = p.trend;
      g.parts.weekly[i] = p.weekly;
      g.parts.events[i] = p.events;
      g.parts.effect[i] = p.effect;
      g.parts.noise[i] = noise;
      g.value[i] = p.level + p.trend + p.weekly + p.events + p.effect + noise;
    }
    counterfactual[i] = treated.value[i] - treated.parts.effect[i];
  }
  return { config: cfg, n, day, weekday, after, treated: { ...treated, counterfactual }, control };
}

/** Prawda o porównaniu: czego oczekiwać od średnich okresów (szum ma średnią 0). */
export interface ComparisonTruth {
  /** Prawdziwy efekt zmiany. */
  effect: number;
  /** Oczekiwane średnie: grupa ze zmianą i porównawcza, przed i po. */
  treatedBefore: number;
  treatedAfter: number;
  controlBefore: number;
  controlAfter: number;
  /** Naiwne przed/po = średnia po − średnia przed w grupie ze zmianą. */
  naiveDiff: number;
  /** Zmiana w grupie porównawczej = „co działo się i tak". */
  controlDiff: number;
  /** Różnica w różnicach = (zmiana w grupie ze zmianą) − (zmiana w grupie porównawczej). */
  diffInDiff: number;
  /** Skąd naiwne przed/po mija się z efektem: trend, rytm tygodnia, wydarzenia (suma = naiveDiff − efekt). */
  naiveBias: { trend: number; weekly: number; events: number };
  /** Skąd różnica w różnicach mija się z efektem: nierównoległy trend, wydarzenia dotyczące jednej grupy. */
  didBias: { trend: number; events: number };
}

export function comparisonTruth(config: Partial<ComparisonConfig> = {}): ComparisonTruth {
  const cfg = resolveComparison(config);
  const average = (from: number, to: number, f: (d: number) => number): number => {
    let s = 0;
    for (let d = from; d <= to; d++) s += f(d);
    return s / (to - from + 1);
  };
  const B: [number, number] = [-cfg.daysBefore, -1];
  const A: [number, number] = [0, cfg.daysAfter - 1];
  const part = (group: 'treated' | 'control', name: Exclude<ComparisonPart, 'noise'>) => (d: number) => comparisonParts(cfg, d, group)[name];
  const total = (group: 'treated' | 'control') => (d: number) => {
    const p = comparisonParts(cfg, d, group);
    return p.level + p.trend + p.weekly + p.events + p.effect;
  };
  const change = (group: 'treated' | 'control', name: Exclude<ComparisonPart, 'noise'>): number =>
    average(A[0], A[1], part(group, name)) - average(B[0], B[1], part(group, name));

  const treatedBefore = average(B[0], B[1], total('treated'));
  const treatedAfter = average(A[0], A[1], total('treated'));
  const controlBefore = average(B[0], B[1], total('control'));
  const controlAfter = average(A[0], A[1], total('control'));
  const naiveDiff = treatedAfter - treatedBefore;
  const controlDiff = controlAfter - controlBefore;
  return {
    effect: cfg.effect,
    treatedBefore,
    treatedAfter,
    controlBefore,
    controlAfter,
    naiveDiff,
    controlDiff,
    diffInDiff: naiveDiff - controlDiff,
    naiveBias: { trend: change('treated', 'trend'), weekly: change('treated', 'weekly'), events: change('treated', 'events') },
    didBias: {
      trend: change('treated', 'trend') - change('control', 'trend'),
      events: change('treated', 'events') - change('control', 'events'),
    },
  };
}

// ═════════════════════════════ regresja do średniej ═════════════════════════════

export interface WorstZonesConfig {
  /** Liczba stref (sektorów) pod obserwacją. */
  zones: number;
  /** Średni czas klatki wszystkich stref (ms). */
  meanMs: number;
  /** Rozrzut PRAWDZIWYCH poziomów między strefami. */
  betweenSd: number;
  /** Rozrzut szumu tygodniowego pomiaru wokół prawdziwego poziomu. */
  noiseSd: number;
  /** Ile „najgorszych" (najwyższy czas klatki w tygodniu 1) wybieramy do naprawy. */
  worstCount: number;
  /** Prawdziwy efekt naprawy w tygodniu 2 (0 = „naprawa" nic nie robi). */
  fixEffectMs: number;
}

export const DEFAULT_WORST_ZONES: WorstZonesConfig = {
  zones: 60,
  meanMs: 20,
  betweenSd: 2,
  noiseSd: 2, // połowa rozrzutu pomiaru to prawdziwe różnice, połowa — szum
  worstCount: 10,
  fixEffectMs: 0,
};

function resolveWorst(config: Partial<WorstZonesConfig>): WorstZonesConfig {
  const cfg = { ...DEFAULT_WORST_ZONES, ...config };
  checkCount('liczba stref', cfg.zones);
  checkNumber('średnia', cfg.meanMs);
  checkNonNegative('rozrzut między strefami', cfg.betweenSd);
  checkNonNegative('rozrzut szumu', cfg.noiseSd);
  checkCount('liczba najgorszych', cfg.worstCount);
  if (cfg.worstCount > cfg.zones) throw new Error('Stacja: najgorszych nie może być więcej niż stref');
  checkNumber('efekt naprawy', cfg.fixEffectMs);
  return cfg;
}

export interface WorstZones {
  config: WorstZonesConfig;
  /** PRAWDA: poziom każdej strefy. */
  trueLevel: Float64Array;
  /** Pomiar w tygodniu 1 (na jego podstawie wybieramy najgorsze). */
  week1: Float64Array;
  /** Pomiar w tygodniu 2 (najgorsze dostały „naprawę" o efekcie fixEffectMs). */
  week2: Float64Array;
  /** Numery najgorszych stref, od najgorszej. */
  worst: Uint32Array;
  /** 1 = strefa wybrana do naprawy. */
  isWorst: Uint8Array;
  /** Średnia zmiana najgorszych = średnia (tydzień 2 − tydzień 1) wśród wybranych. Wygląda na sukces naprawy. */
  worstChange: number;
  /** PRAWDA: oczekiwany tydzień 2 każdej strefy przy znanym tygodniu 1, bez naprawy = średnia + rzetelność × (tydzień 1 − średnia). */
  expectedWeek2GivenWeek1: Float64Array;
}

/**
 * Dwa tygodnie pomiarów wielu stref:
 *   prawdziwy poziom = średnia + rozrzut między strefami × z,
 *   pomiar tygodnia = prawdziwy poziom + szum × z (nowy szum co tydzień),
 * a w tygodniu 2 najgorsze strefy dostają efekt naprawy. Przy efekcie 0 najgorsze i tak „poprawiają się".
 */
export function generateWorstZones(config: Partial<WorstZonesConfig>, rng: Rng): WorstZones {
  const cfg = resolveWorst(config);
  const Z = cfg.zones;
  const rLevel = rng.fork(1);
  const rWeek1 = rng.fork(2);
  const rWeek2 = rng.fork(3);
  const trueLevel = new Float64Array(Z);
  const week1 = new Float64Array(Z);
  const week2 = new Float64Array(Z);
  for (let z = 0; z < Z; z++) {
    trueLevel[z] = cfg.meanMs + cfg.betweenSd * rLevel.normal();
    week1[z] = trueLevel[z] + cfg.noiseSd * rWeek1.normal();
  }
  const order = Array.from({ length: Z }, (_, z) => z).sort((a, b) => week1[b] - week1[a] || a - b);
  const worst = Uint32Array.from(order.slice(0, cfg.worstCount));
  const isWorst = new Uint8Array(Z);
  for (const z of worst) isWorst[z] = 1;
  for (let z = 0; z < Z; z++) week2[z] = trueLevel[z] + cfg.noiseSd * rWeek2.normal() + (isWorst[z] ? cfg.fixEffectMs : 0);
  let change = 0;
  for (const z of worst) change += week2[z] - week1[z];
  const r = reliability(cfg);
  const expectedWeek2GivenWeek1 = week1.map((w) => cfg.meanMs + r * (w - cfg.meanMs));
  return { config: cfg, trueLevel, week1, week2, worst, isWorst, worstChange: worst.length > 0 ? change / worst.length : NaN, expectedWeek2GivenWeek1 };
}

/** Rzetelność pomiaru = rozrzut prawdziwy² / (rozrzut prawdziwy² + szum²). */
function reliability(cfg: WorstZonesConfig): number {
  const total = cfg.betweenSd * cfg.betweenSd + cfg.noiseSd * cfg.noiseSd;
  return total > 0 ? (cfg.betweenSd * cfg.betweenSd) / total : 1;
}

export interface WorstZonesTruth {
  /**
   * Rzetelność = jaka część rozrzutu pomiarów to prawdziwe różnice między strefami (0…1).
   * Też: korelacja tygodnia 1 z tygodniem 2 i „o ile wraca" skrajny wynik (wraca o 1 − rzetelność).
   */
  reliability: number;
  /** Oczekiwana średnia tygodnia 1 wśród wybranych najgorszych (statystyki pozycyjne rozkładu normalnego). */
  expectedWorstWeek1: number;
  /** Oczekiwana średnia tygodnia 2 wśród nich = średnia + rzetelność × (powyższe − średnia) + efekt naprawy. */
  expectedWorstWeek2: number;
  /** Oczekiwana „poprawa" najgorszych = tydzień 2 − tydzień 1. Przy efekcie 0 — czysta regresja do średniej. */
  expectedWorstChange: number;
}

/**
 * Średnia z k największych spośród n wyników z dzwonu standardowego, liczona jako całka:
 *   suma k największych = n × całka z ( z × gęstość(z) × szansa, że co najwyżej k − 1 z pozostałych n − 1 jest większych od z ).
 * Całkujemy metodą trapezów na gęstej siatce od −10 do 10 (poza nią gęstość jest praktycznie zerem).
 */
function expectedTopMeanStandard(n: number, k: number): number {
  if (k === 0) return NaN;
  const steps = 10000;
  const from = -10;
  const width = 20 / steps;
  let integral = 0;
  for (let j = 0; j <= steps; j++) {
    const z = from + j * width;
    const below = normalCdf(z);
    const above = 1 - below;
    // szansa, że co najwyżej k − 1 z n − 1 pozostałych leży powyżej z (dwumian, składniki liczone w logarytmach)
    let inTop = 0;
    for (let i = 0; i < k && i <= n - 1; i++) {
      const others = n - 1 - i;
      if ((i > 0 && above === 0) || (others > 0 && below === 0)) continue;
      inTop += Math.exp(logChoose(n - 1, i) + (i > 0 ? i * Math.log(above) : 0) + (others > 0 ? others * Math.log(below) : 0));
    }
    const edge = j === 0 || j === steps ? 0.5 : 1;
    integral += edge * z * normalPdf(z) * inTop * width;
  }
  return (n * integral) / k;
}

/** Logarytm liczby sposobów wyboru k z n. */
function logChoose(n: number, k: number): number {
  let s = 0;
  for (let j = 1; j <= k; j++) s += Math.log(n - k + j) - Math.log(j);
  return s;
}

export function worstZonesTruth(config: Partial<WorstZonesConfig> = {}): WorstZonesTruth {
  const cfg = resolveWorst(config);
  const r = reliability(cfg);
  const totalSd = Math.sqrt(cfg.betweenSd * cfg.betweenSd + cfg.noiseSd * cfg.noiseSd);
  const expectedWorstWeek1 = cfg.meanMs + totalSd * expectedTopMeanStandard(cfg.zones, cfg.worstCount);
  const expectedWorstWeek2 = cfg.meanMs + r * (expectedWorstWeek1 - cfg.meanMs) + cfg.fixEffectMs;
  return { reliability: r, expectedWorstWeek1, expectedWorstWeek2, expectedWorstChange: expectedWorstWeek2 - expectedWorstWeek1 };
}
