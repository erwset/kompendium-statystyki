/**
 * Lekcja 9.8 — model (bez tekstów). Dane główne: 240 graczy w czterech koszykach czasu pierwszej sesji
 * (stała tablica, wszystkie koszyki leżą na jednej krzywej S). Generatory (krok 6, piaskownica, pułapka 2) lokalnie:
 * „świat modelu” (minuty log-normalne, powrót z szansą z krzywej) i „świat zaangażowania” (ukryta cecha steruje
 * i minutami, i powrotem). Wspólne losowania: minuty i „głosy” (jednostajne) z osobnych strumieni, więc zmiana
 * parametru przesuwa te same gracze, a rozsypanie kulek (STREAM_JITTER) nigdy nie zmienia danych.
 */
import type { Env } from '../../engine/types';
import { logistic, logisticRegression, logit, simpleRegression } from '../../stats/models';
import type { Rng } from '../../stats/rng';

export const BINS = [10, 20, 30, 40] as const;
export const PER_BIN = 60;
export const RETURNED = [20, 30, 40, 48] as const;
export const N_GROUPED = BINS.length * PER_BIN;
export const N_RETURNED = RETURNED.reduce((a, b) => a + b, 0);
export const N_BIG = 400;
export const MIN_LO = 2, MIN_HI = 60, MEDIAN_MIN = 18, SD_LOG = 0.6;
export const ENGAGE_ON_MINUTES = 0.6, ENGAGE_ON_ODDS = 0.8;
export const SHIFT = 10;
export const STREAM_BIG = 1, STREAM_JITTER = 2, STREAM_ENGAGE = 3;
export const DEFAULT_SEED_98 = 6;
export const X_MAX = 60, X_MAX_TRAP = 70;

export const STEP_ORDER = ['dane', 'prosta', 'kursy', 'log', 'krzywa', 'wiarygodnosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Zaokrąglenie szkolne do d miejsc. */
export const rd = (x: number, d: number): number => {
  const k = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * k * (1 + Number.EPSILON))) / k || 0;
};

// ───────────── dane główne: 240 graczy ─────────────

export interface Cloud { minutes: number[]; returned: number[]; jx: number[]; jy: number[] }

export const GROUPED_MINUTES: number[] = BINS.flatMap((m) => Array.from({ length: PER_BIN }, () => m));
export const GROUPED_RETURNED: number[] = RETURNED.flatMap((k) => Array.from({ length: PER_BIN }, (_, i) => (i < k ? 1 : 0)));

export interface BinRow { minutes: number; yes: number; no: number; share: number; odds: number; logOdds: number }
export const BIN_ROWS: BinRow[] = BINS.map((minutes, i) => {
  const yes = RETURNED[i], no = PER_BIN - yes;
  return { minutes, yes, no, share: yes / PER_BIN, odds: yes / no, logOdds: Math.log(yes / no) };
});

/** Rozsypanie kulek w pasach: z osobnego strumienia; poziomo ±3 min tylko dla danych z koszyków. */
export function jitterOf(env: Env, n: number, horizontal: boolean): { jx: number[]; jy: number[] } {
  const r = env.rng(STREAM_JITTER);
  const jx: number[] = [], jy: number[] = [];
  for (let i = 0; i < n; i++) {
    jx.push(horizontal ? (r.float() * 2 - 1) * 3 : 0);
    jy.push(r.float());
  }
  return { jx, jy };
}
export function groupedCloud(env: Env): Cloud {
  return { minutes: GROUPED_MINUTES, returned: GROUPED_RETURNED, ...jitterOf(env, N_GROUPED, true) };
}

// ───────────── model i jego odczyty ─────────────

export const linZ = (b0: number, b1: number, m: number): number => b0 + b1 * m;
export const chance = (b0: number, b1: number, m: number): number => logistic(linZ(b0, b1, m));
export const oddsOf = (b0: number, b1: number, m: number): number => Math.exp(linZ(b0, b1, m));
/** Przyrost szansy za kolejne `delta` minut, w punktach procentowych. */
export const gainPp = (b0: number, b1: number, from: number, delta: number = SHIFT): number => (chance(b0, b1, from + delta) - chance(b0, b1, from)) * 100;

export const FIT240 = logisticRegression([GROUPED_MINUTES], GROUPED_RETURNED);
export const B0 = FIT240.coefficients[0], B1 = FIT240.coefficients[1];
/** Liczby, które pokazujemy i którymi liczymy w tekstach (przesunięcie i współczynnik z kroku 4). */
export const B0_R = rd(B0, 3), B1_R = rd(B1, 4);
export const OR10 = Math.exp(B1 * SHIFT);
export const OR10_CI: [number, number] = [FIT240.ratios[1].lower ** SHIFT, FIT240.ratios[1].upper ** SHIFT];
export const SE_B1 = FIT240.table[1].standardError;

export const LIN = simpleRegression(GROUPED_MINUTES, GROUPED_RETURNED);
export const LIN_A = rd(LIN.intercept, 4), LIN_B = rd(LIN.slope, 5);
export const LIN_AT = 60;
export const linAt = (m: number): number => LIN_A + LIN_B * m;
export const LIN_PRED = LIN.intercept + LIN.slope * LIN_AT;

export const P_NULL = N_RETURNED / N_GROUPED;

/** Logarytm szans wyniku, który się zdarzył — bez przepełnienia: ln p = −ln(1 + e^−z), ln(1 − p) = −ln(1 + e^z). */
export const lnYes = (z: number): number => -Math.log1p(Math.exp(-z));
export const lnNo = (z: number): number => -Math.log1p(Math.exp(z));

export interface LogLik { yes: number; no: number; total: number }
/** Log-wiarygodność krzywej: osobno suma po graczach, którzy wrócili, i po graczach, którzy nie wrócili; części i suma zaokrąglone do 0,1 tak, by suma się zgadzała. */
export function logLik(c: { minutes: readonly number[]; returned: readonly number[] }, b0: number, b1: number): LogLik {
  let yes = 0, no = 0;
  for (let i = 0; i < c.minutes.length; i++) {
    const z = b0 + b1 * c.minutes[i];
    if (c.returned[i] === 1) yes += lnYes(z); else no += lnNo(z);
  }
  const y = rd(yes, 1), n = rd(no, 1);
  return { yes: y, no: n, total: rd(y + n, 1) };
}
/** Sama suma (dokładna), do porównań. */
export const logLikExact = (c: { minutes: readonly number[]; returned: readonly number[] }, b0: number, b1: number): number => {
  let s = 0;
  for (let i = 0; i < c.minutes.length; i++) s += c.returned[i] === 1 ? lnYes(b0 + b1 * c.minutes[i]) : lnNo(b0 + b1 * c.minutes[i]);
  return s;
};
export const LL_STEP5 = logLikExact({ minutes: GROUPED_MINUTES, returned: GROUPED_RETURNED }, B0_R, B1_R);
export const LL_FLAT = logLikExact({ minutes: GROUPED_MINUTES, returned: GROUPED_RETURNED }, logit(P_NULL), 0);

// ───────────── generatory ─────────────

export interface World { orRatio: number; p20: number }
export const DEFAULT_WORLD: World = { orRatio: 2, p20: 0.5 };
export function worldCoefs(w: World): { b0: number; b1: number } {
  const b1 = Math.log(w.orRatio) / SHIFT;
  return { b0: logit(w.p20) - 20 * b1, b1 };
}

const clampMinutes = (m: number): number => Math.min(MIN_HI, Math.max(MIN_LO, rd(m, 1)));
const minutesOf = (z: number): number => clampMinutes(MEDIAN_MIN * Math.exp(SD_LOG * z));

/** Świat modelu: minuty log-normalne, powrót z szansą z krzywej; `shift` dokłada minuty PRZED losowaniem powrotu (te same „głosy”). */
export function drawModelWorld(env: Env, n: number, w: World = DEFAULT_WORLD, shift: number = 0): Cloud {
  const r = env.rng(STREAM_BIG);
  const rm: Rng = r.fork(), ro: Rng = r.fork();
  const { b0, b1 } = worldCoefs(w);
  const minutes: number[] = [], returned: number[] = [];
  for (let i = 0; i < n; i++) {
    const m = minutesOf(rm.normal()) + shift, u = ro.float();
    minutes.push(m);
    returned.push(u < chance(b0, b1, m) ? 1 : 0);
  }
  return { minutes, returned, ...jitterOf(env, n, false) };
}

/** Świat zaangażowania: ukryta cecha z steruje minutami i powrotem; `shift` zmienia same minuty, powrót zostaje. */
export function drawEngagementWorld(env: Env, n: number, shift: number = 0): Cloud {
  const r = env.rng(STREAM_ENGAGE);
  const rz: Rng = r.fork(), ro: Rng = r.fork();
  const minutes: number[] = [], returned: number[] = [];
  for (let i = 0; i < n; i++) {
    const z = rz.normal(), u = ro.float();
    minutes.push(clampMinutes(MEDIAN_MIN * Math.exp(ENGAGE_ON_MINUTES * z)) + shift);
    returned.push(u < logistic(ENGAGE_ON_ODDS * z) ? 1 : 0);
  }
  return { minutes, returned, ...jitterOf(env, n, false) };
}

// ───────────── dopasowanie z danych ─────────────

export interface CloudFit { b0: number; b1: number; or10: number; lo10: number; hi10: number; share: number; n: number }
const fitCache = new WeakMap<object, CloudFit>();
export function fitCloud(c: Cloud): CloudFit {
  const hit = fitCache.get(c);
  if (hit) return hit;
  let f: ReturnType<typeof logisticRegression> | null = null;
  try { f = logisticRegression([c.minutes], c.returned); } catch { f = null; }
  const ok = f !== null && f.coefficients.every(Number.isFinite) && Number.isFinite(f.ratios[1].lower) && Number.isFinite(f.ratios[1].upper);
  const b0 = ok ? f!.coefficients[0] : 0, b1 = ok ? f!.coefficients[1] : 0;
  const out: CloudFit = {
    b0, b1, or10: Math.exp(SHIFT * b1),
    lo10: ok ? f!.ratios[1].lower ** SHIFT : Math.exp(SHIFT * b1), hi10: ok ? f!.ratios[1].upper ** SHIFT : Math.exp(SHIFT * b1),
    share: c.returned.reduce((a, b) => a + b, 0) / c.returned.length, n: c.returned.length,
  };
  fitCache.set(c, out);
  return out;
}

/** Średnia szansa modelu (b0, b1) po dołożeniu `shift` minut każdemu graczowi z chmury. */
export const predictedShare = (c: Cloud, b0: number, b1: number, shift: number): number => c.minutes.reduce((a, m) => a + chance(b0, b1, m + shift), 0) / c.minutes.length;

/** Odsetek powrotów w przedziałach `width` minut: tylko przedziały z co najmniej `minN` graczami. */
export function binShares(c: Cloud, width: number, xMax: number, minN: number): Array<{ mid: number; share: number; yes: number; n: number }> {
  const out: Array<{ mid: number; share: number; yes: number; n: number }> = [];
  for (let lo = 0; lo < xMax; lo += width) {
    let n = 0, yes = 0;
    for (let i = 0; i < c.minutes.length; i++) if (c.minutes[i] >= lo && c.minutes[i] < lo + width) { n++; yes += c.returned[i]; }
    if (n >= minN) out.push({ mid: lo + width / 2, share: yes / n, yes, n });
  }
  return out;
}

// ───────────── oceny predykcji ─────────────

export type Verdict = 'trafione' | 'blisko' | 'daleko';

/** Krok 2: prawda — przewidywanie prostej dla 60 minut, w procentach. Pomyłka „model sam się zatrzyma” (≤ 100%) nigdy nie jest „blisko”. */
export const LIN_PRED_PCT = LIN_PRED * 100;
export function lineVerdict(g: number): Verdict {
  const d = Math.abs(g - LIN_PRED_PCT);
  if (d <= 3) return 'trafione';
  if (g <= 100) return 'daleko';
  return d <= 10 ? 'blisko' : 'daleko';
}

/** Krok 3: kurs w koszyku 50 minut (kurs mnoży się przez 2 co 10 minut). Pomyłki „dodaje się po 1–2” (5, 6) to „daleko”. */
export const ODDS_AT = 50;
export const ODDS_TRUTH = oddsOf(B0, B1, ODDS_AT);
export function oddsVerdict(g: number): Verdict {
  if (Math.abs(g - 5) <= 0.5 || Math.abs(g - 6) <= 0.5) return 'daleko';
  const d = Math.abs(g - ODDS_TRUTH);
  return d <= 0.5 ? 'trafione' : d <= 1.5 ? 'blisko' : 'daleko';
}

/** Zadanie 2: start (min), od którego +10 minut daje największy przyrost szansy; prawda z siatki całych minut (wszystkie najlepsze). */
export const START_MAX = 50;
export const BEST_STARTS: number[] = (() => {
  let best = -Infinity, at: number[] = [];
  for (let m = 0; m <= START_MAX; m++) {
    const g = gainPp(B0, B1, m);
    if (g > best + 1e-9) { best = g; at = [m]; } else if (Math.abs(g - best) <= 1e-9) at.push(m);
  }
  return at;
})();
export const BEST_START = BEST_STARTS.reduce((a, b) => a + b, 0) / BEST_STARTS.length;
export function startVerdict(g: number): Verdict {
  const d = Math.abs(g - BEST_START);
  return d <= 3 ? 'trafione' : d <= 8 ? 'blisko' : 'daleko';
}
