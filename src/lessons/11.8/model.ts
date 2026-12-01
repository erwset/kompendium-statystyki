/**
 * Lekcja 11.8 — model: dwie strefy dzień po dniu (Arena dostaje cienie od dnia 0, Hol nic),
 * cztery średnie, luka Arena − Hol, sprawdzian równoległości, przedział z poprawką „z r” (11.7)
 * i porcje przebiegów. Wersja proporcjonalna (−5% poziomu i trendu od dnia 0 w obu strefach) jest lokalna:
 * `generateComparison` zna tylko przesunięcia addytywne.
 */
import type { Rng } from '../../stats/rng';
import { diffInDiff, parallelTrends } from '../../stats/causal';
import { tQuantile } from '../../stats/dist';
import { COMPARISON_EVENTS, comparisonTruth, generateComparison, type ComparisonConfig } from '../../world';

export const DAYS_BEFORE = 28, DAYS_AFTER = 28, WEEK = 7;
export const EFFECT = -1, COMMON_TREND = -0.03, EXTRA_TREND = -0.02, PROP_SHARE = 0.05, RUNS = 100;
export const STREAM_DATA = 1, STREAM_RUNS = 2, STREAM_TRAP = 3, STREAM_SANDBOX_RUNS = 4;
/** Ziarno domyślne: cztery średnie z danych ±0,05 od oczekiwanych, efekt −1,00 ± 0,05, sprawdzian bez alarmu,
 * przedział obejmuje −1; 100 przebiegów: rozjazd wykryty 27 razy, fałszywy alarm 15 razy (skan ziaren 1–400). */
export const DEFAULT_SEED_X = 291;
/** Pułapka 2: jedyna zmiana „i tak” to −5% w obu strefach (bez trendu i święta), efekt 0. */
export const PROP_CFG: Cfg = { effect: 0, commonTrendPerDay: 0, events: [] };
/** Różnica w różnicach na logarytmach (w procentach): 100 × (zmiana ln Areny − zmiana ln Holu). */
export function logDid(w: World): number {
  const m = (xs: number[], a: number, b: number): number => { let s = 0; for (let i = a; i < b; i++) s += Math.log(xs[i]); return s / (b - a); };
  return 100 * ((m(w.arena, w.t0, w.n) - m(w.arena, 0, w.t0)) - (m(w.hol, w.t0, w.n) - m(w.hol, 0, w.t0)));
}
export const HOLIDAY = COMPARISON_EVENTS.holiday, CAMPAIGN = COMPARISON_EVENTS.campaign;

export type Cfg = Partial<ComparisonConfig>;
export const BASE: Cfg = {
  daysBefore: DAYS_BEFORE, daysAfter: DAYS_AFTER, deployWeekday: 0, treatedLabel: 'Arena', controlLabel: 'Hol',
  treatedLevel: 20, controlLevel: 12.5, effect: EFFECT, commonTrendPerDay: COMMON_TREND, treatedExtraTrendPerDay: 0,
  weeklyAmplitude: 1, noiseSd: 0.4, noiseAutocorrelation: 0.3, events: [HOLIDAY],
};
/** Zaokrąglenie „od zera” odporne na zapis binarny (12,935 → 12,94, a nie 12,93). */
export const rnd = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + 1e-12))) / 10 ** d;

export interface World { arena: number[]; hol: number[]; noChange: number[]; n: number; t0: number }

/** Szereg obu stref; `prop` — dodatkowo −5% × (poziom + trend) od dnia 0 w obu strefach (bez losowości). */
export function drawWorld(rng: Rng, cfg: Cfg, prop = false): World {
  const c = generateComparison(cfg, rng), k = c.config, t0 = k.daysBefore;
  const arena = Array.from(c.treated.value), hol = Array.from(c.control.value), noChange = Array.from(c.treated.counterfactual);
  if (prop) for (let i = t0; i < c.n; i++) {
    const d = i - t0, pa = PROP_SHARE * (k.treatedLevel + (k.commonTrendPerDay + k.treatedExtraTrendPerDay) * d), ph = PROP_SHARE * (k.controlLevel + k.commonTrendPerDay * d);
    arena[i] -= pa; noChange[i] -= pa; hol[i] -= ph;
  }
  return { arena, hol, noChange, n: c.n, t0 };
}

export interface Truth { effect: number; tb: number; ta: number; cb: number; ca: number; tChange: number; cChange: number; did: number }
/** Wartości oczekiwane czterech średnich (szum ma średnią 0) i oczekiwany wynik różnicy w różnicach. */
export function truthOf(cfg: Cfg, prop = false): Truth {
  const t = comparisonTruth(cfg);
  let ta = t.treatedAfter, ca = t.controlAfter;
  if (prop) {
    const k = { ...BASE, ...cfg } as ComparisonConfig, md = (k.daysAfter - 1) / 2;
    ta -= PROP_SHARE * (k.treatedLevel + (k.commonTrendPerDay + k.treatedExtraTrendPerDay) * md);
    ca -= PROP_SHARE * (k.controlLevel + k.commonTrendPerDay * md);
  }
  const tChange = ta - t.treatedBefore, cChange = ca - t.controlBefore;
  return { effect: t.effect, tb: t.treatedBefore, ta, cb: t.controlBefore, ca, tChange, cChange, did: tChange - cChange };
}

export const rFactor = (r: number): number => (r > 0 ? Math.sqrt((1 + r) / (1 - r)) : 1);

export interface Analysis {
  tb: number; ta: number; cb: number; ca: number; did: number; naive: number;
  se: number; r: number; seAdj: number; tMult: number; lo: number; hi: number;
  slope: number; slopeLo: number; slopeHi: number; alarm: boolean; arenaSlope: number; holSlope: number;
}
/** Cztery średnie, różnica w różnicach z błędem luki (zwykłym i poprawionym „z r”) i sprawdzian równoległości. */
export function analyze(w: World): Analysis {
  const d = diffInDiff(w.arena, w.hol, w.t0), p = parallelTrends(w.arena, w.hol, w.t0);
  const gb = d.treatedBefore - d.controlBefore, ga = d.treatedAfter - d.controlAfter;
  const res = Array.from(d.gap, (g, i) => g - (i < w.t0 ? gb : ga));
  let num = 0, den = 0;
  for (let i = 0; i < res.length; i++) { den += res[i] * res[i]; if (i > 0) num += res[i] * res[i - 1]; }
  const r = den > 0 ? num / den : 0, se = d.effect.standardError, seAdj = se * rFactor(r), tMult = tQuantile(0.975, w.n - 2), did = d.effect.estimate;
  return {
    tb: d.treatedBefore, ta: d.treatedAfter, cb: d.controlBefore, ca: d.controlAfter, did, naive: d.naive,
    se, r, seAdj, tMult, lo: did - tMult * seAdj, hi: did + tMult * seAdj,
    slope: p.gapSlope, slopeLo: p.lower, slopeHi: p.upper, alarm: p.lower > 0 || p.upper < 0, arenaSlope: p.treatedSlope, holSlope: p.controlSlope,
  };
}

/** Liczby pokazywane: średnie zaokrąglone raz do 0,01 ms, różnice liczone z pokazanych. */
export interface Shown { tb: number; ta: number; cb: number; ca: number; tCh: number; cCh: number; gb: number; ga: number; did: number; cf: number }
export function shownOf(a: { tb: number; ta: number; cb: number; ca: number }): Shown {
  const tb = rnd(a.tb, 2), ta = rnd(a.ta, 2), cb = rnd(a.cb, 2), ca = rnd(a.ca, 2);
  const tCh = rnd(ta - tb, 2), cCh = rnd(ca - cb, 2);
  return { tb, ta, cb, ca, tCh, cCh, gb: rnd(tb - cb, 2), ga: rnd(ta - ca, 2), did: rnd(tCh - cCh, 2), cf: rnd(tb + cCh, 2) };
}

export interface Runs { runs: number; cover: number; alarm: number; meanDid: number }
/** `runs` niezależnych przebiegów: ile przedziałów obejmuje prawdziwy efekt, ile razy sprawdzian alarmuje. */
export function runMany(cfg: Cfg, prop: boolean, rng: Rng, runs: number = RUNS): Runs {
  const effect = cfg.effect ?? EFFECT;
  let cover = 0, alarm = 0, sum = 0;
  for (let i = 0; i < runs; i++) {
    const a = analyze(drawWorld(rng.fork(), cfg, prop));
    if (a.lo <= effect && effect <= a.hi) cover++;
    if (a.alarm) alarm++;
    sum += a.did;
  }
  return { runs, cover, alarm, meanDid: sum / runs };
}

// ── pułapka 3: pięć stref-kandydatów z własnymi trendami ──
export const CANDIDATES = [
  { id: 'A', trend: -0.05 }, { id: 'B', trend: -0.035 }, { id: 'C', trend: -0.02 }, { id: 'D', trend: -0.005 }, { id: 'E', trend: 0.01 },
] as const;
/** Oczekiwany wynik z kandydatem: efekt + (trend Areny − trend kandydata) × odstęp środków okresów. */
export const candidateExpected = (trend: number): number => EFFECT + (COMMON_TREND - trend) * CENTER_DAYS;
/** Arena z danych lekcji, każdy kandydat z własnym szumem (osobny strumień). */
export function drawCandidates(rngData: Rng, rngTrap: Rng): { arena: number[]; cands: number[][]; t0: number } {
  const w = drawWorld(rngData, BASE);
  const cands = CANDIDATES.map((c) => drawWorld(rngTrap.fork(), { ...BASE, controlLevel: 12.5, commonTrendPerDay: c.trend }).hol);
  return { arena: w.arena, cands, t0: w.t0 };
}

/** Środek okresu „po” minus środek okresu „przed” (w dniach). */
export const CENTER_DAYS = (DAYS_BEFORE + DAYS_AFTER) / 2;
