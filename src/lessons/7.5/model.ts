/**
 * Lekcja 7.5 — Wielkość efektu. Czyste obliczenia, bez sceny i tekstów.
 *
 * Raporty A i B, awarie i próg ważności to stałe (rachunek z dzwonu do powtórzenia ręcznie).
 * Od ziarna zależą tylko: 40 + 40 sesji z 7.1 (kroki 2–3, ten sam strumień co w 7.1) i pary sesji z kroku 3.
 */
import type { Env } from '../../engine/types';
import { mean, sd as sdOf } from '../../stats/describe';
import { normalQuantile, normalSf } from '../../stats/dist';
import { pairsWonByB } from '../../stats/htest';
import { normalCdf } from '../../stats/prob';
import { DEFAULT_BEFORE_AFTER, beforeAfterTruth, generateBeforeAfter } from '../../world';

export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────────── świat i raporty ─────────────────────────────

export const TRUTH = beforeAfterTruth({});
/** Średnia Areny przed wdrożeniem (prawda, 20,05 ms). */
export const MEAN_BEFORE = round(TRUTH.meanBefore, 2);
/** Odchylenie sesji Areny (prawda, 3,88 ms) — używane w rachunkach z dzwonu. */
export const SD = round(TRUTH.sdBefore, 2);
/** Raport A: Arena, 40 + 40 sesji, −1,8 ms. */
export const N_A = DEFAULT_BEFORE_AFTER.sessionsPerGroup;
export const DIFF_A = DEFAULT_BEFORE_AFTER.buildEffectMs;
/** Raport B: cała Stacja, 200 000 + 200 000 sesji, −0,05 ms (to samo odchylenie). */
export const N_B = 200_000;
export const DIFF_B = -0.05;
export const ALPHA = 0.05;
/** Mnożnik przedziału 95% (1,96). */
export const Z95 = normalQuantile(1 - ALPHA / 2);

/** Próg ważności zespołu: czas klatki 0,5 ms, odsetek awarii 1 punkt procentowy. */
export const THRESH_MS = 0.5;
export const THRESH_PP = 0.01;

/** Awarie (wiersz = sesja): odsetek przed i po. */
export const CRASH_BEFORE = 0.15;
export const CRASH_AFTER = 0.12;
/** Ryzyko względne z kroku 5 (stałe) i dwa skrajne odsetki przed. */
export const RR_FIXED = round(CRASH_AFTER / CRASH_BEFORE, 2);
export const RARE_P0 = 0.01;
export const COMMON_P0 = 0.5;

/** Długość sesji: log-normalna z mediany i rozrzutu w skali log; odchylenie (ok. 20,1 min). */
export const DURATION_SD = (() => {
  const s2 = DEFAULT_BEFORE_AFTER.durationSigma ** 2;
  return DEFAULT_BEFORE_AFTER.durationMedianMin * Math.sqrt((Math.exp(s2) - 1) * Math.exp(s2));
})();

export const DEFAULT_SEED_75 = 2148; // ziarno domyślne 7.1: te same sesje
export const STREAM_DATA = 1; // jak w 7.1
export const STREAM_PAIRS = 2;
export const STREAM_SANDBOX = 3;
export const STREAM_TASK = 4;
/** Ile par rysuje animacja kroku 3. */
export const PAIRS_SHOWN = 40;

export const STEP_ORDER = ['jednostki', 'rozrzut', 'pary', 'odsetki', 'rzadkie', 'proba', 'prog', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── rachunek z dzwonu ─────────────────────────────

/** Błąd standardowy różnicy średnich = odchylenie × √(2 / n). */
export const seDiff = (sd: number, n: number): number => sd * Math.sqrt(2 / n);
/** Miara testowa = różnica / błąd standardowy różnicy (wartość bezwzględna). */
export const zOf = (diff: number, sd: number, n: number): number => Math.abs(diff) / seDiff(sd, n);
/** Wartość p dwustronnie z dzwonu. */
export const pOfZ = (z: number): number => 2 * normalSf(Math.abs(z));
export const ciOf = (diff: number, se: number): [number, number] => [diff - Z95 * se, diff + Z95 * se];
/** Szansa przewagi z dzwonu: część dzwonu poniżej d / √2. */
export const supBell = (d: number): number => normalCdf(d / Math.SQRT2);
/** Najmniejsza liczba sesji na grupę (w setkach w górę), przy której różnica jest istotna. */
export function nSignificant(diff: number, sd: number): number {
  const n = 2 * ((Z95 * sd) / Math.abs(diff)) ** 2;
  return Math.ceil(n / 100) * 100;
}

export type Verdict = 'warte' | 'za-male' | 'niepewna';
/** Werdykt z przedziału i progu: cały za progiem / cały w pasie / obejmuje oba. */
export function verdictOf(lo: number, hi: number, thr: number): Verdict {
  if (lo >= thr || hi <= -thr) return 'warte';
  if (lo > -thr && hi < thr) return 'za-male';
  return 'niepewna';
}

// ───────────────────────────── odsetki ─────────────────────────────

export const odds = (p: number): number => p / (1 - p);
export interface RateMeasures { p0: number; p1: number; rd: number; rr: number; odds0: number; odds1: number; or: number }
export function rateMeasures(p0: number, p1: number): RateMeasures {
  return { p0, p1, rd: p1 - p0, rr: p1 / p0, odds0: odds(p0), odds1: odds(p1), or: odds(p1) / odds(p0) };
}
/** Błąd standardowy różnicy odsetków (6.6): √(p0 × (1 − p0) / n + p1 × (1 − p1) / n). */
export const seRates = (p0: number, p1: number, n: number): number => Math.sqrt((p0 * (1 - p0)) / n + (p1 * (1 - p1)) / n);

// ───────────────────────────── dane z 7.1 ─────────────────────────────

export interface Sessions { before: number[]; after: number[] }
export function drawSessions(env: Env): Sessions {
  const d = generateBeforeAfter({}, env.rng(STREAM_DATA));
  return { before: Array.from(d.frameMs.subarray(0, d.perGroup)), after: Array.from(d.frameMs.subarray(d.perGroup)) };
}
/** Pary pokazane w animacji: [indeks przed, indeks po]. */
export function drawPairs(env: Env, s: Sessions, k = PAIRS_SHOWN): Array<[number, number]> {
  const r = env.rng(STREAM_PAIRS);
  return Array.from({ length: k }, () => [r.int(0, s.before.length - 1), r.int(0, s.after.length - 1)] as [number, number]);
}
/** Pary (przed, po), w których sesja po jest szybsza (remis = pół). */
export const pairsFaster = (s: Sessions): number => pairsWonByB(s.after, s.before);
export interface DataSummary { mb: number; ma: number; drop: number; sdPooled: number; d: number; faster: number; pairs: number; sup: number }
export function summarize(s: Sessions): DataSummary {
  const mb = mean(s.before), ma = mean(s.after);
  const sdPooled = Math.sqrt((sdOf(s.before, 1) ** 2 + sdOf(s.after, 1) ** 2) / 2);
  const faster = pairsFaster(s), pairs = s.before.length * s.after.length;
  return { mb, ma, drop: mb - ma, sdPooled, d: (mb - ma) / sdPooled, faster, pairs, sup: faster / pairs };
}

/** Werdykt predykcji szansy przewagi: nazwana pomyłka (≥ 85%) zawsze „daleko”. */
export function supVerdict(guess: number, truth: number, near = 0.04): 'trafione' | 'blisko' | 'daleko' {
  if (guess >= 0.85) return 'daleko';
  const d = Math.abs(guess - truth);
  if (d <= near) return 'trafione';
  return d <= 2.5 * near ? 'blisko' : 'daleko';
}

/** Krok 6: liczba sesji na suwaku, przy której efekt B wyraźnie przekracza granicę istotności (z = 2,23, p = 0,026). */
export const N_CLEAR = 60_000;

/**
 * Ten sam efekt −0,05 ms przy n sesjach na grupę: błąd standardowy, miara testowa i p z pokazanych liczb
 * (pierwiastek z 3 miejscami → 3,88 / 4,472 = 0,8676 przy 40 sesjach). Wspólne dla kroku 6 i pułapki 1.
 */
export function bigSample(n: number) {
  const root = round(Math.sqrt(n / 2), 3);
  const se = round(SD / root, 4);
  const z = round(Math.abs(DIFF_B) / se, 2);
  const p = pOfZ(z);
  const [lo, hi] = ciOf(DIFF_B, se);
  return { root, se, z, p, lo, hi };
}
