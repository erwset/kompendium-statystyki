/**
 * Lekcja 11.2 — stałe i czyste obliczenia (bez tekstów).
 * Dane wspólne z 11.7: dzienny średni czas klatki w Arenie, 56 dni (dzień 0 = poniedziałek), build 1.6 od dnia 35.
 * Przepis (implementacja wzorcowa numpy, ziarno 291): 20,6 − 0,02 × dzień + rytm tygodniowy + szum z pamięcią
 * (φ = 0,5, rozrzut 0,4) − 1,2 od dnia 35, zaokrąglone do 0,1. Świat bez zmiany = ten sam szum bez −1,2.
 */
import type { Env } from '../../engine/types';
import { interruptedTimeSeries } from '../../stats/causal';
import { mean } from '../../stats/describe';
import { generateSeries, type Series } from '../../world';

export const BUILD = '1.6';
export const DAYS = 56, DEPLOY = 35, WEEK = 7;
export const TRUE_STEP = -1.2, TRUE_TREND = -0.02, BASE_LEVEL = 20.6;
export const DIGITS = 2;   // średnie i efekty: zawsze dwa miejsca
/** Zaokrąglenie do dwóch miejsc — wyniki działań w tekstach liczymy z pokazanych liczb. */
export const r2 = (x: number): number => Math.round(x * 100 + Math.sign(x) * 1e-9) / 100;

export const OBSERVED: readonly number[] = [
  20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7,
  20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
  19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2,
  18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0,
];
const CF_AFTER = [19.1, 19.2, 19.0, 19.5, 19.8, 20.9, 21.4, 19.8, 19.5, 19.3, 19.3, 19.2, 20.6, 20.8, 19.1, 19.4, 19.6, 18.8, 18.9, 20.1, 20.2];
/** Świat bez zmiany: dni 0–34 identyczne z obserwowanymi, dni 35–55 bez −1,2. */
export const NO_CHANGE: readonly number[] = [...OBSERVED.slice(0, DEPLOY), ...CF_AFTER];

const range = (xs: readonly number[], a: number, b: number): number[] => xs.slice(a, b);
export const PRE_MEAN = mean(range(OBSERVED, 0, DEPLOY));
export const POST_MEAN = mean(range(OBSERVED, DEPLOY, DAYS));
export const CF_POST_MEAN = mean(range(NO_CHANGE, DEPLOY, DAYS));
export const LAST_WEEK_PRE = mean(range(OBSERVED, DEPLOY - WEEK, DEPLOY));
export const FIRST_WEEK_POST = mean(range(OBSERVED, DEPLOY, DEPLOY + WEEK));
/** Środki okresów: (0 + 34) / 2 = 17 i (35 + 55) / 2 = 45 → 28 dni odstępu. */
export const MID_GAP = (DEPLOY + DAYS - 1) / 2 - (DEPLOY - 1) / 2;

/** Przerwany szereg z rytmem (zapowiedź 11.7) i bez rytmu (pułapka 2). */
const ITS_RHYTHM = interruptedTimeSeries(OBSERVED, DEPLOY, { seasonPeriod: WEEK });
const ITS_PLAIN = interruptedTimeSeries(OBSERVED, DEPLOY);
export const LINE_RHYTHM: readonly number[] = Array.from(ITS_RHYTHM.counterfactual);
export const LINE_PLAIN: readonly number[] = Array.from(ITS_PLAIN.counterfactual);
export const LINE_RHYTHM_POST = mean(LINE_RHYTHM.slice(DEPLOY));
export const LINE_PLAIN_POST = mean(LINE_PLAIN.slice(DEPLOY));
/** Połowa szerokości pasa niepewności średniego efektu (95%) — tylko zapowiedź 11.7, bez liczb w tekście. */
export const LINE_HALF_BAND = (ITS_RHYTHM.averageEffect.upper - ITS_RHYTHM.averageEffect.lower) / 2;
export const PLAIN_LEVEL = ITS_PLAIN.levelChange.estimate;
export const PLAIN_SLOPE = ITS_PLAIN.slopeChange.estimate;
export const PLAIN_MEAN_SINCE = (DAYS - DEPLOY - 1) / 2;

// ── zastępstwa świata bez zmiany (krok 6, tabela) — wszystko z pokazanych (zaokrąglonych) średnich ──
export type SubId = 'srednia' | 'tydzien' | 'linia';
export const SUB_ORDER: readonly SubId[] = ['srednia', 'tydzien', 'linia'];
/** `digits` — z iloma miejscami pokazujemy średnie i rachunek: tygodniowe średnie (z 7 dni) z trzema, żeby rachunek był dokładny jak w ściądze (−1,414). */
export interface Substitute { id: SubId; observed: number; stand: number; effect: number; error: number; digits: 2 | 3 }
export const TRUE_EFFECT_SHOWN = r2(r2(POST_MEAN) - r2(CF_POST_MEAN));
const r3 = (x: number): number => Math.round(x * 1000 + Math.sign(x) * 1e-9) / 1000;
export function substitute(id: SubId): Substitute {
  const [observed, stand] = id === 'srednia' ? [POST_MEAN, PRE_MEAN] : id === 'tydzien' ? [FIRST_WEEK_POST, LAST_WEEK_PRE] : [POST_MEAN, LINE_RHYTHM_POST];
  const digits = id === 'tydzien' ? 3 : 2, rd = digits === 3 ? r3 : r2;
  const effect = rd(rd(observed) - rd(stand));
  return { id, observed: rd(observed), stand: rd(stand), effect, error: r2(r2(effect) - TRUE_EFFECT_SHOWN), digits };
}
/** Linia zastępstwa na dniach 35–55 (NaN poza zakresem): średnia przed, ostatni tydzień (tylko pierwszy tydzień po), linia z rytmem. */
export function substituteLine(id: SubId): number[] {
  return Array.from({ length: DAYS }, (_, t) => {
    if (t < DEPLOY) return NaN;
    if (id === 'srednia') return PRE_MEAN;
    if (id === 'tydzien') return t < DEPLOY + WEEK ? LAST_WEEK_PRE : NaN;
    return LINE_RHYTHM[t];
  });
}

// ── predykcja kroku 5: pomyłka raportu względem prawdziwego efektu ──
export const REPORT_ERROR = r2(r2(r2(POST_MEAN) - r2(PRE_MEAN)) - TRUE_EFFECT_SHOWN);
export function errorVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - REPORT_ERROR);
  if (d <= 0.1) return 'trafione';
  if (Math.abs(g) < 0.15) return 'daleko';                       // „okres przed to świat bez zmiany”
  if (Math.abs(g + REPORT_ERROR) <= 0.1) return 'blisko';         // dobra wielkość, odwrócony kierunek
  return d <= 0.3 ? 'blisko' : 'daleko';
}

// ── generator do piaskownicy, pułapki 1 i zadania 3 ──
export const STREAM_SERIES = 3, STREAM_TRAP = 4, STREAM_TASK = 5;
export interface WorldCfg { effect: number; trend: number; amp: number; sd: number; phi: number; deploy: number; post: number }
export const DEFAULT_WORLD: WorldCfg = { effect: TRUE_STEP, trend: TRUE_TREND, amp: 1, sd: 0.4, phi: 0.5, deploy: DEPLOY, post: DAYS - DEPLOY };
export interface World { observed: number[]; noChange: number[]; deploy: number; n: number }
/** Dwa światy z jednym szumem: obserwowany (ze skokiem) i bez zmiany (ten sam szereg bez skoku). */
export function makeWorld(cfg: WorldCfg, r: ReturnType<Env['rng']>): World {
  const n = cfg.deploy + cfg.post;
  const s: Series = generateSeries({ points: n, level: BASE_LEVEL, trendPerDay: cfg.trend, weeklyAmplitude: cfg.amp, noiseSd: cfg.sd, noiseAutocorrelation: cfg.phi, stepAt: cfg.deploy, stepSize: cfg.effect }, r);
  const observed = Array.from(s.value), noChange = observed.map((v, t) => v - s.parts.step[t]);
  return { observed, noChange, deploy: cfg.deploy, n };
}
export interface WorldNumbers { naive: number; truth: number; drift: number; sub: number; subError: number }
/** Liczby świata: naiwne po − przed, prawda (średnia różnica pasów), zmiana „i tak”, efekt z zastępstwa. */
export function worldNumbers(w: World, sub: SubId): WorldNumbers {
  const pre = mean(w.observed.slice(0, w.deploy)), post = mean(w.observed.slice(w.deploy));
  const cfPost = mean(w.noChange.slice(w.deploy));
  const truth = post - cfPost;
  let subEff: number;
  if (sub === 'srednia') subEff = post - pre;
  else if (sub === 'tydzien') subEff = mean(w.observed.slice(w.deploy, w.deploy + WEEK)) - mean(w.observed.slice(w.deploy - WEEK, w.deploy));
  else subEff = post - mean(Array.from(interruptedTimeSeries(w.observed, w.deploy, { seasonPeriod: WEEK }).counterfactual).slice(w.deploy));
  return { naive: post - pre, truth, drift: cfPost - pre, sub: subEff, subError: subEff - truth };
}
export function subLineOf(w: World, sub: SubId): number[] {
  const pre = mean(w.observed.slice(0, w.deploy));
  const lw = mean(w.observed.slice(w.deploy - WEEK, w.deploy));
  const line = sub === 'linia' ? interruptedTimeSeries(w.observed, w.deploy, { seasonPeriod: WEEK }).counterfactual : null;
  return w.observed.map((_, t) => (t < w.deploy ? NaN : sub === 'srednia' ? pre : sub === 'tydzien' ? (t < w.deploy + WEEK ? lw : NaN) : line![t]));
}

// ── pułapka 1: wdrożenie po najgorszym tygodniu ──
export const TRAP_WEEKS = [2, 3, 4, 5, 6] as const;   // kandydaci: wdrożenie po tygodniu 2…6 (dzień 14…42)
export const TRAP_RUNS = 100;
/** Dzień wdrożenia: po tygodniu (spośród kandydatów) z najwyższą średnią; remis → wcześniejszy. */
export function worstWeekDeploy(y: readonly number[]): number {
  let best: number = TRAP_WEEKS[0], bestMean = -Infinity;
  for (const k of TRAP_WEEKS) {
    const m = mean(y.slice(WEEK * (k - 1), WEEK * k));
    if (m > bestMean + 1e-12) { best = k; bestMean = m; }
  }
  return WEEK * best;
}
export interface TrapWorld { y: number[]; deploy: number; effect: number }
/** Szereg bez żadnego efektu (ustawienia domyślne), wdrożenie stałe (dzień 35) albo po najgorszym tygodniu. */
export function trapWorld(r: ReturnType<Env['rng']>, worst: boolean): TrapWorld {
  const y = makeWorld({ ...DEFAULT_WORLD, effect: 0, post: DAYS - DEPLOY }, r).observed;
  const deploy = worst ? worstWeekDeploy(y) : DEPLOY;
  return { y, deploy, effect: mean(y.slice(deploy, deploy + WEEK)) - mean(y.slice(deploy - WEEK, deploy)) };
}

// ── zadanie 3: zerowy build, klatka powoli się wydłuża ──
export const TASK3: WorldCfg = { effect: 0, trend: 0.03, amp: 1, sd: 0.4, phi: 0.5, deploy: 28, post: 28 };
/** Środki okresów dzieli (28 + 28) / 2 = 28 dni → oczekiwane po − przed = trend × 28. */
export const TASK3_GAP = (TASK3.deploy + TASK3.post) / 2;
export const TASK3_EXPECTED = TASK3.trend * TASK3_GAP;
export const task3World = (env: Env): World => makeWorld(TASK3, env.rng(STREAM_TASK));
export function task3Verdict(g: number, naive: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g) < 0.2) return 'daleko';                                   // „efektu nie ma, więc nic”
  const d = Math.min(Math.abs(g - naive), Math.abs(g - TASK3_EXPECTED));
  return d <= 0.25 ? 'trafione' : d <= 0.5 ? 'blisko' : 'daleko';
}
export const DEFAULT_SEED_X = 15;   // zadanie 3: po − przed = 0,84 (jak trend × 28); pułapka 1: −0,13 / −0,37
