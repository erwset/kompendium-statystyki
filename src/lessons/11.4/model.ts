// Lekcja 11.4 — model: jedenaście przełączników pozornego efektu przy zerowym prawdziwym.
// Każdy przełącznik to składnik dziennej metryki (wartość oczekiwana, bez losowania); przesunięcie
// wyniku przed/po = średnia składnika w oknie „po” − średnia w oknie „przed”. Średnia jest liniowa,
// więc przesunięcia sumują się dokładnie, a dane różnią się od sumy tylko szumem dziennym.
import type { Env } from '../../engine/types';
import { mean } from '../../stats/describe';
import { welchTTest } from '../../stats/htest-two';
import type { Rng } from '../../stats/rng';
import { HARDWARE_SHARES, WEEKLY_PATTERN, generateSeries, generateWorstZones, worstZonesTruth, zoneFrameMs } from '../../world';

export type Metric = 'klatka' | 'minuty';
export type SwitchId = 'trend' | 'sezon' | 'sterowniki' | 'sektory' | 'sklad' | 'pomiar' | 'nowosc' | 'uczenie' | 'moment' | 'przyjecie' | 'przezywalnosc';
/** Kolejność ze specyfikacji (przełączniki 1–11). */
export const SWITCHES: readonly SwitchId[] = ['trend', 'sezon', 'sterowniki', 'sektory', 'sklad', 'pomiar', 'nowosc', 'uczenie', 'moment', 'przyjecie', 'przezywalnosc'];
export const SWITCH_NAME: Record<SwitchId, string> = {
  trend: 'trend', sezon: 'sezonowość', sterowniki: 'zdarzenie współbieżne', sektory: 'regresja do średniej', sklad: 'zmiana składu',
  pomiar: 'zmiana pomiaru', nowosc: 'efekt nowości', uczenie: 'uczenie się graczy', moment: 'moment po złym okresie',
  przyjecie: 'niepełne przyjęcie', przezywalnosc: 'przeżywalność',
};
/** Metryka, którą przesuwa przełącznik (skład przesuwa obie). */
export const SWITCH_METRIC: Record<SwitchId, Metric | 'obie'> = {
  trend: 'klatka', sezon: 'klatka', sterowniki: 'klatka', sektory: 'klatka', sklad: 'obie', pomiar: 'klatka',
  nowosc: 'minuty', uczenie: 'minuty', moment: 'klatka', przyjecie: 'klatka', przezywalnosc: 'klatka',
};
export const FAMILIES: ReadonlyArray<{ id: string; name: string; members: readonly SwitchId[] }> = [
  { id: 'czas', name: 'czas płynie sam', members: ['trend', 'sezon', 'sterowniki'] },
  { id: 'kto', name: 'kto jest mierzony', members: ['sklad', 'przezywalnosc'] },
  { id: 'wybor', name: 'jak wybrano moment i jednostki', members: ['moment', 'sektory'] },
  { id: 'pomiar', name: 'jak mierzymy', members: ['pomiar'] },
  { id: 'gracze', name: 'jak reagują gracze', members: ['nowosc', 'uczenie'] },
  { id: 'objecie', name: 'kogo objęła zmiana', members: ['przyjecie'] },
];

// ───── świat: Arena ─────
export const FRAME_MS = [0, 1, 2].map((h) => Math.round(zoneFrameMs('arena', h as 0 | 1 | 2) * 100) / 100); // 25 / 20 / 16
export const SHARES = HARDWARE_SHARES.map((s) => Math.round(s * 100) / 100); // 0,25 / 0,45 / 0,30
export const LEVEL_MS = SHARES.reduce((a, s, h) => a + s * FRAME_MS[h], 0); // 20,05
export const VET_MIN = 16, NEW_MIN = 8, NEW_SHARE = 0.1, NEW_SHARE_AFTER = 0.3;
export const LEVEL_MIN = (1 - NEW_SHARE) * VET_MIN + NEW_SHARE * NEW_MIN; // 15,2
export const WINDOW = 14;
export const WINDOWS = [7, 14, 28] as const;
export const NOISE_MS = 0.3, NOISE_PHI = 0.5, NOISE_MIN = 0.4;
export const STREAM_FRAME = 1, STREAM_MIN = 2, STREAM_SECTORS = 3, STREAM_HOL = 4, STREAM_WORLDS = 5;
export const HOL_GAP_MS = 7.55; // Arena 20,05 − Hol 12,5

// ───── przełączniki: stałe ─────
export const TREND_RATE = -0.03;
export const DRIVERS_MS = -0.6;
export const STRONG_AFTER = 0.55;
export const SLOW_MS = 24, FAST_MS = 16; // pomiar: połowa czasu gry przy 16 ms, połowa przy 24 ms
export const PER_FRAME_MS = 2 / (1 / FAST_MS + 1 / SLOW_MS); // 19,2
export const PER_TIME_MS = (FAST_MS + SLOW_MS) / 2; // 20,0
export const MEASURE_MS = PER_TIME_MS - PER_FRAME_MS; // +0,8
export const NOVELTY_START = 3, NOVELTY_KEEP = 0.8;
export const LEARN_RATE = -0.05;
export const OUTAGE_MS = 1.6, OUTAGE_DAYS = 7;
export const ADOPTION = 0.6;
export const CRASH = 0.4;
export const STEP7_EFFECT = -1;
export const SEASON_DAYS = [0, 1, 2, 3]; // pn–cz pierwszego tygodnia po
export const SECTORS = { zones: 30, worstCount: 5, betweenSd: 2, noiseSd: 2, meanMs: 20, fixEffectMs: 0 };
export const SECTOR_TRUTH = worstZonesTruth(SECTORS);
export const SECTOR_RELIABILITY = SECTOR_TRUTH.reliability; // 0,5
export const SECTOR_SD = Math.sqrt(SECTORS.betweenSd ** 2 + SECTORS.noiseSd ** 2); // 2,83
export const SECTOR_EXCESS = SECTOR_TRUTH.expectedWorstWeek1 - SECTORS.meanMs; // 4,089
export const SECTOR_SHIFT = SECTOR_TRUTH.expectedWorstChange; // −2,04

/** Udziały słaby/średni/mocny po zmianie składu: słaby i średni tracą w proporcji 3 : 2 (przy 55% mocnego: 10/35/55). */
export function sharesAfter(strong: number): [number, number, number] {
  const d = strong - SHARES[2];
  return [SHARES[0] - 0.6 * d, SHARES[1] - 0.4 * d, strong];
}
/** Średni czas klatki średniego i mocnego sprzętu razem przy danych udziałach. */
export const restMsOf = (sh: readonly number[]): number => (sh[1] * FRAME_MS[1] + sh[2] * FRAME_MS[2]) / (sh[1] + sh[2]);
export const restMs = restMsOf(SHARES); // 18,4
/** Udział słabego sprzętu w logach, gdy `crash` jego sesji nie wysyła logu (`weak` — udział słabego wśród sesji). */
export const weakInLogs = (crash: number, weak: number = SHARES[0]): number => (weak * (1 - crash)) / (weak * (1 - crash) + 1 - weak);
export const noveltyOn = (d: number): number => NOVELTY_START * NOVELTY_KEEP ** d;

export interface Config {
  on: readonly SwitchId[];
  metric: Metric;
  window: number;
  trendRate: number;
  strong: number;
  adoption: number;
  crash: number;
  /** Prawdziwy efekt buildu (ms, tylko czas klatki). */
  tau: number;
  /** Pułapka 2: wynik liczony jako różnica Arena − Hol. */
  hol: boolean;
}
export const BASE_CFG: Config = { on: [], metric: 'klatka', window: WINDOW, trendRate: TREND_RATE, strong: STRONG_AFTER, adoption: ADOPTION, crash: CRASH, tau: 0, hol: false };
export const cfgWith = (on: readonly SwitchId[], extra: Partial<Config> = {}): Config => ({ ...BASE_CFG, ...extra, on });
export const QUESTION_ON: readonly SwitchId[] = ['trend', 'sklad', 'pomiar', 'uczenie'];
export const COMBO_ON: readonly SwitchId[] = ['trend', 'sklad', 'pomiar'];
/** Zagrożenia, które dotykają Holu tak samo jak Areny (znikają w różnicy Arena − Hol). */
export const HITS_BOTH: readonly SwitchId[] = ['trend', 'sezon', 'sterowniki'];

const isOn = (c: Config, id: SwitchId): boolean => c.on.includes(id);
/** Część sesji z buildem 1.6: przy niepełnym przyjęciu tylko one mają nowy zapis i nowe awarie. */
export const buildShare = (c: Config): number => (isOn(c, 'przyjecie') ? c.adoption : 1);
/** Udziały sprzętu w świecie (po wdrożeniu): przy zmianie składu nowe, inaczej dawne. */
export const sharesNow = (c: Config): readonly number[] => (isOn(c, 'sklad') ? sharesAfter(c.strong) : SHARES);
/** Przeżywalność: udział słabego wśród sesji, część jego sesji bez logu, udział słabego w logach i różnica czasu klatki słaby − reszta. */
export function survivalParts(c: Config): { weak: number; crash: number; inLogs: number; gapMs: number } {
  const sh = sharesNow(c), crash = c.crash * buildShare(c);
  return { weak: sh[0], crash, inLogs: weakInLogs(crash, sh[0]), gapMs: FRAME_MS[0] - restMsOf(sh) };
}
export const days = (c: Config): number[] => Array.from({ length: 2 * c.window }, (_, i) => i - c.window);
export const weekday = (d: number): number => ((d % 7) + 7) % 7; // dzień 0 = poniedziałek
export function windows(c: Config): { before: number[]; after: number[] } {
  return { before: days(c).filter((d) => d < 0), after: isOn(c, 'sezon') ? SEASON_DAYS.filter((d) => d < c.window) : days(c).filter((d) => d >= 0) };
}
export const centre = (ds: readonly number[]): number => mean(ds);

/** Składnik dziennej metryki od przełącznika (albo 'prawda' = efekt buildu, 'rytm' = rytm tygodnia). */
export function component(id: SwitchId | 'prawda' | 'rytm', c: Config, d: number): number {
  const after = d >= 0;
  if (c.metric === 'minuty') {
    if (id === 'sklad') return after ? (1 - NEW_SHARE_AFTER) * VET_MIN + NEW_SHARE_AFTER * NEW_MIN - LEVEL_MIN : 0;
    if (id === 'nowosc') return after ? noveltyOn(d) : 0;
    if (id === 'uczenie') return LEARN_RATE * d;
    return 0;
  }
  switch (id) {
    case 'rytm': return WEEKLY_PATTERN[weekday(d)];
    case 'prawda': return after ? c.tau : 0;
    case 'trend': return c.trendRate * d;
    case 'sterowniki': return after ? DRIVERS_MS : 0;
    case 'sklad': return after ? compositionMs(c.strong) - LEVEL_MS : 0;
    case 'pomiar': return after ? buildShare(c) * MEASURE_MS : 0;
    case 'moment': return d >= -OUTAGE_DAYS && d < 0 ? OUTAGE_MS : 0;
    case 'przyjecie': return after ? (c.adoption - 1) * c.tau : 0;
    case 'przezywalnosc': { if (!after) return 0; const v = survivalParts(c); return (v.inLogs - v.weak) * v.gapMs; }
    default: return 0;
  }
}
export const compositionMs = (strong: number): number => sharesAfter(strong).reduce((a, s, h) => a + s * FRAME_MS[h], 0);

export interface Row { id: SwitchId; value: number }
/** Przesunięcie od jednego przełącznika = średnia składnika „po” − średnia „przed” (sezonowość = rytm tygodnia w skróconym oknie). */
export function shiftOf(id: SwitchId, c: Config): number {
  if (id === 'sektory') return SECTOR_SHIFT;
  const w = windows(c), comp = id === 'sezon' ? 'rytm' : id;
  return mean(w.after.map((d) => component(comp, c, d))) - mean(w.before.map((d) => component(comp, c, d)));
}
const relevant = (id: SwitchId, c: Config): boolean => {
  const m = SWITCH_METRIC[id];
  return (m === 'obie' || m === c.metric) && !(c.hol && HITS_BOTH.includes(id));
};
/** Wiersze wodospadu: włączone przełączniki bieżącej metryki, w kolejności rodzin. Sektory osobno. */
export function rowsOf(c: Config): { rows: Row[]; sectors: Row | null } {
  const rows: Row[] = [];
  for (const f of FAMILIES) for (const id of f.members) if (id !== 'sektory' && isOn(c, id) && relevant(id, c)) rows.push({ id, value: shiftOf(id, c) });
  return { rows, sectors: isOn(c, 'sektory') && c.metric === 'klatka' ? { id: 'sektory', value: SECTOR_SHIFT } : null };
}
export const truthOf = (c: Config): number => (c.metric === 'klatka' ? c.tau : 0);
/** Suma w wodospadzie liczona z POKAZANYCH (zaokrąglonych do setnych) składników. */
export const shownSum = (c: Config): number => r2(r2(truthOf(c)) + rowsOf(c).rows.reduce((a, r) => a + r2(r.value), 0));
/** Oczekiwany wynik przed/po = prawdziwy efekt + suma przesunięć (bez szumu). */
export const expectedDiff = (c: Config): number => truthOf(c) + rowsOf(c).rows.reduce((a, r) => a + r.value, 0);

/** Szum dzienny (AR(1) z generatora szeregów) — zależy tylko od ziarna, metryki i długości okien. */
const noiseCache = new Map<string, Float64Array>();
export function noiseOf(rng: Rng, key: string, metric: Metric, window: number): Float64Array {
  const k = `${key}|${metric}|${window}`;
  let v = noiseCache.get(k);
  if (!v) {
    v = generateSeries({ points: 2 * window, level: 0, weeklyAmplitude: 0, noiseSd: metric === 'klatka' ? NOISE_MS : NOISE_MIN, noiseAutocorrelation: metric === 'klatka' ? NOISE_PHI : 0 }, rng).value;
    if (noiseCache.size > 200) noiseCache.clear();
    noiseCache.set(k, v);
  }
  return v;
}
const envNoise = (env: Env, c: Config, stream: number): Float64Array => noiseOf(env.rng(stream), `${env.seed}/${stream}`, c.metric, c.window);

export interface DailyData { days: number[]; observed: number[]; noChange: number[] }
/** Dzienna metryka: świat bez zmiany (poziom + rytm + szum) i świat z włączonymi przełącznikami. */
export function dailyFrom(c: Config, noise: ArrayLike<number>, holNoise?: ArrayLike<number>): DailyData {
  const ds = days(c);
  const noChange: number[] = [], observed: number[] = [];
  const on = rowsOf(c).rows.map((r) => r.id).filter((id) => id !== 'sezon');
  ds.forEach((d, i) => {
    const base = c.hol ? HOL_GAP_MS + noise[i] - (holNoise?.[i] ?? 0) : (c.metric === 'klatka' ? LEVEL_MS + component('rytm', c, d) : LEVEL_MIN) + noise[i];
    noChange.push(base);
    observed.push(base + component('prawda', c, d) + on.reduce((a, id) => a + component(id, c, d), 0));
  });
  return { days: ds, observed, noChange };
}
/** Surowe losowanie kroków: szum 2 × 14 dni dla obu metryk (te same liczby co dailyOf przy oknie 14). */
export function stepDraws(env: Env): { ms: number[]; min: number[] } {
  const c = cfgWith([]);
  return { ms: Array.from(envNoise(env, c, STREAM_FRAME)), min: Array.from(envNoise(env, { ...c, metric: 'minuty' }, STREAM_MIN)) };
}
export function dailyOf(c: Config, env: Env): DailyData {
  return dailyFrom(c, envNoise(env, c, c.metric === 'klatka' ? STREAM_FRAME : STREAM_MIN), c.hol ? envNoise(env, c, STREAM_HOL) : undefined);
}
export const r2 = (x: number): number => Math.round(x * 100) / 100;
/** Średnie okien z danych i różnica liczona z POKAZANYCH (zaokrąglonych) średnich. */
export function windowMeans(c: Config, data: DailyData): { before: number; after: number; diff: number } {
  const w = windows(c), at = (ds: number[]): number => mean(ds.map((d) => data.observed[d + c.window]));
  const before = at(w.before), after = at(w.after);
  return { before, after, diff: r2(r2(after) - r2(before)) };
}

// ───── sektory (przełącznik 4) ─────
const sectorCache = new Map<number, ReturnType<typeof generateWorstZones>>();
export function sectorsOf(env: Env): ReturnType<typeof generateWorstZones> {
  let s = sectorCache.get(env.seed);
  if (!s) {
    s = generateWorstZones(SECTORS, env.rng(STREAM_SECTORS));
    if (sectorCache.size > 200) sectorCache.clear();
    sectorCache.set(env.seed, s);
  }
  return s;
}
export function sectorMeans(env: Env): { before: number; after: number; change: number } {
  const s = sectorsOf(env), w = Array.from(s.worst);
  const before = mean(w.map((z) => s.week1[z])), after = mean(w.map((z) => s.week2[z]));
  return { before, after, change: r2(r2(after) - r2(before)) };
}

// ───── „100 światów”: test Welcha dni po kontra dni przed ─────
export function worldAlarm(c: Config, rng: Rng): boolean {
  const noise = generateSeries({ points: 2 * c.window, level: 0, weeklyAmplitude: 0, noiseSd: c.metric === 'klatka' ? NOISE_MS : NOISE_MIN, noiseAutocorrelation: c.metric === 'klatka' ? NOISE_PHI : 0 }, rng.fork(1)).value;
  const hol = c.hol ? generateSeries({ points: 2 * c.window, level: 0, weeklyAmplitude: 0, noiseSd: NOISE_MS, noiseAutocorrelation: NOISE_PHI }, rng.fork(2)).value : undefined;
  const data = dailyFrom(c, noise, hol), w = windows(c), pick = (ds: number[]): number[] => ds.map((d) => data.observed[d + c.window]);
  return welchTTest(pick(w.after), pick(w.before)).pValue < 0.05;
}

// ───── oceny predykcji ─────
export const COMBO_TRUTH = (): number => expectedDiff(cfgWith(COMBO_ON));
export const COMBO_SAME_SIGN = (): number => -cfgWith(COMBO_ON).on.reduce((a, id) => a + Math.abs(shiftOf(id, cfgWith(COMBO_ON))), 0); // −2,97
export function comboVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - COMBO_TRUTH());
  if (Math.abs(g - COMBO_SAME_SIGN()) < d) return 'daleko'; // wszystkie liczby z tym samym znakiem
  return d <= 0.2 ? 'trafione' : d <= 0.5 ? 'blisko' : 'daleko';
}
export function sectorVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = -SECTOR_SHIFT, d = Math.abs(g - truth);
  if (Math.abs(g) < d) return 'daleko'; // „nic się nie zmieni” = 0
  return d <= 0.5 ? 'trafione' : d <= 1 ? 'blisko' : 'daleko';
}
export const ADOPT_TASK = { tau: -1.5, adoption: 0.4 };
export const ADOPT_TRUTH = ADOPT_TASK.tau * ADOPT_TASK.adoption; // −0,60
export function adoptVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - ADOPT_TRUTH);
  if (Math.abs(g - ADOPT_TASK.tau) < d) return 'daleko'; // pełny prawdziwy efekt
  return d <= 0.15 ? 'trafione' : d <= 0.35 ? 'blisko' : 'daleko';
}
