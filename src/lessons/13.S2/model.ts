/**
 * Lekcja 13.S2 — model lokalny tygodnia Stacji (bez losowania) i losowania kontroli samplera.
 * Tablica wymagań liczona ze wzorów; losowanie tylko w wykresie kontroli, akcjach i pokazach.
 * Dokładność = 1,96 × błąd standardowy × √(1 − częstość) — z poprawką na skończoną populację, żeby
 * „potrzebna częstość” (liczebność / (1 + liczebność / populacja)) była dokładnie odwrotnością paska.
 */
import type { Env } from '../../engine/types';
import { logNormalDist, normalQuantile, sampleBinomial } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { compositionChiSquare, designEffect, sampleSizePercentile, sampleSizeProportion, sampleSizeRareEvent } from '../../stats/sampling';

export const WEEK_N = 70_000, PLAYERS = 20_000, DAY_N = 10_000;
export const SESSIONS_PER_PLAYER = WEEK_N / PLAYERS;          // 3,5
export const CRASH = 0.15, TUNNEL = 0.01, NEW_SHARE = 0.2, ICC = 0.1;
export const LOAD_MEDIAN = 4, LOAD_SIGMA = 0.5, Q99 = 0.99;
export const BASE_RATE = 0.05, ALPHA = 0.01, BROKEN_LOSS = 0.3, STEP_WEEKS = 4;
export const Z = normalQuantile(0.975);
export const LOAD = logNormalDist(Math.log(LOAD_MEDIAN), LOAD_SIGMA);
export const P99 = LOAD.quantile(Q99);                         // 12,8 s
export const DENS99 = LOAD.density(P99);                       // gęstość w p99: 0,00416 na sekundę
export const POSITION_STEP_S = 0.5;
export const TUNNEL_N = WEEK_N * TUNNEL;                       // 700
export const COMMON_N = WEEK_N - TUNNEL_N;                     // 69 300
export const COMMON_IN = COMMON_N * BASE_RATE;                 // 3 465
export const WEIGHT = 1 / BASE_RATE;                           // 20
export const DEFAULT_SEED_S2 = 2;
export const STREAM_CONTROL = 1, STREAM_TRAP = 2, STREAM_ACTION = 3;

export const STEP_ORDER = ['wymagania', 'dokladnosc', 'poziom', 'liczniki', 'wagi', 'kontrola', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────── tablica wymagań ─────────────
export type RowId = 'tydz' | 'dzien' | 'p99' | 'tunel';
export interface RowDef { id: RowId; name: string; population: number; unit: string; req: number; digits: number }
/** Wymagania: odsetki w punktach procentowych, p99 w sekundach, Tunel — względnie w %. */
export const ROWS: readonly RowDef[] = [
  { id: 'tydz', name: 'odsetek awarii tygodniowo', population: WEEK_N, unit: 'pkt proc.', req: 1.5, digits: 2 },
  { id: 'dzien', name: 'odsetek awarii dziennie', population: DAY_N, unit: 'pkt proc.', req: 1.5, digits: 2 },
  { id: 'p99', name: 'p99 czasu ładowania', population: WEEK_N, unit: 's', req: 0.5, digits: 2 },
  { id: 'tunel', name: 'awarie w Tunelu (liczba)', population: WEEK_N, unit: '%', req: 10, digits: 0 },
];
export const rowOf = (id: RowId): RowDef => ROWS.find((r) => r.id === id)!;

export interface Design {
  rate: number;            // częstość pełnej telemetrii (ułamek)
  players: boolean;        // losowanie graczy (skrót) zamiast sesji
  icc: number;             // korelacja awarii między sesjami gracza
  light: boolean;          // lekkie liczniki dla 100% sesji
  tunnel100: boolean;      // sesje z awarią w Tunelu zawsze w pełnej telemetrii
  req?: Partial<Record<RowId, number>>;
}
export const deffOf = (d: Design): number => (d.players ? designEffect(d.icc, SESSIONS_PER_PLAYER).deff : 1);
/** Efekt schematu działa na metryki awarii (korelacja awarii); czasu ładowania w modelu nie korelujemy. */
const deffFor = (id: RowId, d: Design): number => (id === 'p99' ? 1 : deffOf(d));
export const reqOf = (id: RowId, d: Design): number => d.req?.[id] ?? rowOf(id).req;
/** Czy wiersz liczony jest z pełnych danych (bez błędu losowania). */
export function exact(id: RowId, d: Design): boolean {
  if (id === 'tunel') return d.light || d.tunnel100;   // licznik ma strefę awarii; nadpróbkowanie bierze wszystkie
  return d.light && (id === 'dzien' || id === 'p99');
}

/** Dokładność (połowa przedziału 95%) przy częstości d.rate — w jednostkach wiersza. */
export function marginOf(id: RowId, d: Design): number {
  if (exact(id, d)) return 0;
  const row = rowOf(id), n = d.rate * row.population, fpc = 1 - d.rate, k = deffFor(id, d);
  if (id === 'p99') return (Z * Math.sqrt((Q99 * (1 - Q99) / n) * fpc)) / DENS99;
  if (id === 'tunel') return 100 * Z * Math.sqrt(k * ((1 - TUNNEL) / (n * TUNNEL)) * fpc);
  return 100 * Z * Math.sqrt(k * ((CRASH * (1 - CRASH)) / n) * fpc);
}
/** Potrzebna liczebność bez poprawki (n0, z efektem schematu) i z poprawką; częstość = z poprawką / populacja. */
export function needOf(id: RowId, d: Design, req: number = reqOf(id, d)): { n0: number; n: number; rate: number } {
  const row = rowOf(id), k = deffFor(id, d);
  const n0 = id === 'p99' ? sampleSizePercentile(Q99, req * DENS99).exact
    : id === 'tunel' ? sampleSizeRareEvent(TUNNEL, req / 100 / Math.sqrt(k)).exact
      : sampleSizeProportion(CRASH, req / 100 / Math.sqrt(k)).exact;
  const n = n0 / (1 + n0 / row.population);
  return { n0, n, rate: n / row.population };
}
export const meets = (id: RowId, d: Design): boolean => marginOf(id, d) <= reqOf(id, d) + 1e-12;

export const PROPOSAL: Design = { rate: BASE_RATE, players: false, icc: ICC, light: false, tunnel100: false };
/** Projekt po etapie (faza 0–7) przy częstości z suwaka (używanej tylko w etapach 2–3). */
export function designAt(phase: number, sliderRate: number): Design {
  const rate = phase === 2 || phase === 3 ? sliderRate : BASE_RATE;
  return { rate, players: phase >= 3, icc: ICC, light: phase >= 4, tunnel100: phase >= 5 };
}

// ───────────── wagi (krok 5) ─────────────
/** Próba tygodnia przy częstości `rate`: sesje z awarią w Tunelu (wszystkie albo jak reszta) i pozostałe. */
export function weekSample(rate: number, oversample: boolean): { tunnel: number; common: number; wTunnel: number; wCommon: number; raw: number; weighted: number } {
  const tunnel = oversample ? TUNNEL_N : TUNNEL_N * rate, common = COMMON_N * rate;
  const wTunnel = oversample ? 1 : 1 / rate, wCommon = 1 / rate;
  return { tunnel, common, wTunnel, wCommon, raw: tunnel / (tunnel + common), weighted: (tunnel * wTunnel) / (tunnel * wTunnel + common * wCommon) };
}
export const SHARE_RAW = TUNNEL_N / (TUNNEL_N + COMMON_IN);                 // 16,8%
export const SHARE_W = TUNNEL_N / (TUNNEL_N + WEIGHT * COMMON_IN);          // 1,0%
/** Klocki próby: tyle klocków Tunelu z liczby klocków, ile wynosi udział bez wag (zaokrąglony). */
export const BLOCKS = 24;
export const tunnelBlocks = (rawShare: number): number => Math.round(BLOCKS * rawShare);
/** Kolejność klocków: k klocków Tunelu rozsianych równo między pozostałymi. */
export const blockIsTunnel = (i: number, k: number): boolean => Math.floor(((i + 0.5) * k) / BLOCKS) !== Math.floor(((i - 0.5) * k) / BLOCKS);

// ───────────── kontrola reprezentatywności ─────────────
export interface Week { inOld: number; inNew: number; n: number }
/** Oczekiwane (bez losowania) liczby graczy w próbie w jednym tygodniu. */
export function expectedWeek(rate: number, loss: number): Week {
  const inOld = PLAYERS * (1 - NEW_SHARE) * rate, inNew = PLAYERS * NEW_SHARE * rate * (1 - loss);
  return { inOld, inNew, n: inOld + inNew };
}
/** Jeden tydzień losowania: gracze starzy i nowi trafiają do próby z szansą częstości; nowi giną z szansą utraty. */
export function drawWeek(rng: Rng, rate: number, loss: number): Week {
  const inOld = sampleBinomial(rng, PLAYERS * (1 - NEW_SHARE), rate);
  const hashedNew = sampleBinomial(rng, PLAYERS * NEW_SHARE, rate);
  const inNew = loss > 0 ? sampleBinomial(rng, hashedNew, 1 - loss) : hashedNew;
  return { inOld, inNew, n: inOld + inNew };
}
export function drawWeeks(env: Env, weeks: number, rate: number, loss: number, stream = STREAM_CONTROL): Week[] {
  const r = env.rng(stream), out: Week[] = [];
  for (let w = 0; w < weeks; w++) out.push(drawWeek(r, rate, loss));
  return out;
}
export interface Check { statistic: number; p: number; alarm: boolean }
/** Kontrola liczebności: [w próbie, poza próbą] wobec [częstość, 1 − częstość] wszystkich graczy z logowania. */
export function countCheck(ws: readonly Week[], rate: number): Check {
  const n = ws.reduce((a, w) => a + w.n, 0), all = PLAYERS * ws.length;
  const c = compositionChiSquare([n, all - n], [rate, 1 - rate]);
  return { statistic: c.statistic, p: c.pValue, alarm: c.pValue < ALPHA };
}
/** Kontrola składu: [nowi, starzy] w próbie wobec udziałów z logów logowania. */
export function compositionCheck(ws: readonly Week[]): Check {
  const nw = ws.reduce((a, w) => a + w.inNew, 0), od = ws.reduce((a, w) => a + w.inOld, 0);
  const c = compositionChiSquare([nw, od], [NEW_SHARE, 1 - NEW_SHARE]);
  return { statistic: c.statistic, p: c.pValue, alarm: c.pValue < ALPHA };
}
/** Krytyczna wartość chi-kwadrat (1 stopień swobody) przy progu ALPHA: z² dla dwustronnego 1%. */
export const CHI_CRIT = normalQuantile(1 - ALPHA / 2) ** 2;
/** Pas „brak alarmu” liczby w próbie: oczekiwana ± z(0,995) × √(wszyscy × częstość × (1 − częstość)). */
export function countBand(rate: number): [number, number] {
  const m = PLAYERS * rate, h = Math.sqrt(CHI_CRIT * PLAYERS * rate * (1 - rate));
  return [m - h, m + h];
}
/** Pas „brak alarmu” udziału nowych przy liczbie n graczy w próbie (ułamek). */
export function shareBand(n: number): [number, number] {
  const h = Math.sqrt((CHI_CRIT * NEW_SHARE * (1 - NEW_SHARE)) / Math.max(n, 1));
  return [NEW_SHARE - h, NEW_SHARE + h];
}

// ───────────── p99 z próby i z liczników (pułapka 1) ─────────────
/** Percentyl q z tablicy (miejsce w kolejności 1 + (liczba − 1) × q, z interpolacją). */
export function quantileOf(xs: Float64Array, q: number): number {
  const s = Float64Array.from(xs).sort(), pos = (s.length - 1) * q, i = Math.floor(pos);
  return i + 1 < s.length ? s[i] + (pos - i) * (s[i + 1] - s[i]) : s[i];
}
export function drawP99Week(rng: Rng): { sample: number; full: number } {
  const full = LOAD.sampleMany(rng, WEEK_N);
  const sample = full.subarray(0, WEEK_N * BASE_RATE);
  return { sample: quantileOf(sample, Q99), full: quantileOf(full, Q99) };
}
