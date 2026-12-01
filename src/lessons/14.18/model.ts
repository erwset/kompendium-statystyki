/**
 * Model lekcji 14.18 „Eksperyment A/B od początku do końca": stałe planu i wyników (ze specyfikacji, przeliczone w Pythonie),
 * plan liczebności, kontrola proporcji, status zabezpieczeń i test przeprowadzany na świecie graczy (drawPlayerPopulation).
 * Świat w piaskownicy: sami nowi gracze (start testu w dniu 0, instalacje w oknie zapisów), szansa powrotu w 7 dni
 * dostrojona do odsetka bazowego, a prawdziwy efekt zmiany — do efektu minimalnego (plan „trafia" w prawdę).
 */
import { normalQuantile } from '../../stats/dist';
import type { Env } from '../../engine/types';
import { analyzeABTest, compareProportions, sampleRatioMismatch, type GuardrailStatus } from '../../stats/experiments';
import { hashBucket } from '../../stats/generators';
import { groupSequentialCrossing } from '../../stats/htest-plan';
import type { Rng } from '../../stats/rng';
import { DEFAULT_PLAYER_EXPERIMENT, DEFAULT_PLAYER_POPULATION, PLAYER_TYPES, drawPlayerPopulation } from '../../world/players';

export const STEP_ORDER = ['jednostka', 'przydzial', 'metryki', 'liczebnosc', 'proporcje', 'zbieranie', 'analiza', 'decyzja'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────── plan ze specyfikacji ─────────────
export const BASE = 0.3, MDE_PP = 2, DAILY = 1200, ALPHA = 0.05, POWER = 0.8, MATURE_DAYS = 7, MAX_WEEKS = 8;
export const MDE_VALUES = [1, 1.5, 2, 2.5, 3, 4, 5];
export const SALT = DEFAULT_PLAYER_EXPERIMENT.salt, SALT_TEXT = 'samouczek_v2';
export const CRASH_TOL_PP = 0.5, SESSION_TOL_MIN = 1, SRM_ALPHA = 0.001;
export const DEFAULT_SEED_14_18 = 3;
/** Pułapka 3: liczba symulowanych testów bez efektu. */
export const PEEK_SIMS = 2000;

// ───────────── stałe wyniki (kroki 5–8, zadania) ─────────────
export const SRM_OK = [8590, 8410] as const, SRM_BAD = [8590, 8130] as const;
/** Pułapka 2: osobny przykład nierównych grup (spoza tego testu). */
export const SRM_TRAP = [10250, 9750] as const;
/** Zgodne z liczebnościami pod koniec zapisów (SRM_OK): ci sami gracze. */
export const RESULT = { sA: 2577, nA: 8590, sB: 2725, nB: 8410 } as const;
/** Zabezpieczenie liczone na graczach (jednostka losowania): gracze z co najmniej jedną awarią w pierwszym tygodniu. */
export const CRASH = { sA: 344, nA: 8590, sB: 362, nB: 8410 } as const;

// ───────────── siatka graczy (przydział przez skrót) ─────────────
/** 10 000 nowych graczy z kolejnymi identyfikatorami; pierwszy identyfikator zależy od ziarna (strumień 1). */
export const GRID = 100, PLAYERS = GRID * GRID, STREAM_IDS = 1, FIRST_ID_MAX = 900000;
export const firstIdOf = (env: Env): number => DEFAULT_PLAYER_POPULATION.firstId + env.rng(STREAM_IDS).int(0, FIRST_ID_MAX);
const variantCache = new Map<number, Uint8Array>();
/** Wariant = 1 (B), gdy skrót(identyfikator, sól) modulo 100 < 50 — wzór słowny z kroku 2. */
export function gridVariant(firstId: number): Uint8Array {
  let v = variantCache.get(firstId);
  if (!v) {
    v = new Uint8Array(PLAYERS);
    for (let i = 0; i < PLAYERS; i++) v[i] = hashBucket(firstId + i, 100, SALT) < 50 ? 1 : 0;
    if (variantCache.size > 50) variantCache.clear();
    variantCache.set(firstId, v);
  }
  return v;
}
export const countB = (firstId: number): number => gridVariant(firstId).reduce((a, x) => a + x, 0);

// ───────────── liczebność ─────────────
export const zSum = (alpha = ALPHA, power = POWER): number => normalQuantile(1 - alpha / 2) + normalQuantile(power);
export const pq = (p: number): number => p * (1 - p);
/** Kwantyle poziomu i mocy z pięcioma miejscami (tak je pokazujemy); kwadrat ich sumy = zz do czterech miejsc. */
export const Z_LEVEL5 = Math.round(normalQuantile(1 - ALPHA / 2) * 1e5) / 1e5, Z_POWER5 = Math.round(normalQuantile(POWER) * 1e5) / 1e5;
/** Kwadrat sumy kwantyli zaokrąglonych do 1,96 i 0,84 (rachunek „na kartce”). */
export const ZZ_ROUGH = (1.96 + 0.84) ** 2;

export interface PlanInput { base: number; mde: number; alpha: number; power: number; daily: number; shareB: number }
export const PLAN0: PlanInput = { base: BASE, mde: MDE_PP / 100, alpha: ALPHA, power: POWER, daily: DAILY, shareB: 0.5 };

export interface Plan {
  input: PlanInput; zz: number; varSum: number; nRaw: number; nA: number; nB: number; total: number;
  rawDays: number; weeks: number; signupDays: number; capped: boolean; analysisDay: number;
}

/** Liczba graczy na grupę przy równym podziale: (kwantyl poziomu + kwantyl mocy)² × (pA(1 − pA) + pB(1 − pB)) / efekt². */
export function nPerGroup(base: number, mde: number, alpha = ALPHA, power = POWER): number {
  return (zSum(alpha, power) ** 2 * (pq(base) + pq(base + mde))) / (mde * mde);
}

/** Plan: liczebności (przy nierównym podziale wszyscy = zz × (pA(1 − pA)/udział A + pB(1 − pB)/udział B) / efekt²), pełne tygodnie zapisów, dojrzewanie. */
export function planOf(inp: PlanInput): Plan {
  const zz = zSum(inp.alpha, inp.power) ** 2, pB = inp.base + inp.mde, s = inp.shareB;
  const varSum = pq(inp.base) + pq(pB);
  const all = (zz * (pq(inp.base) / (1 - s) + pq(pB) / s)) / (inp.mde * inp.mde);
  const nRaw = s === 0.5 ? nPerGroup(inp.base, inp.mde, inp.alpha, inp.power) : all / 2;
  const nA = Math.ceil(s === 0.5 ? nRaw : all * (1 - s)), nB = Math.ceil(s === 0.5 ? nRaw : all * s);
  const total = nA + nB, rawDays = total / inp.daily;
  const need = Math.max(1, Math.ceil(rawDays / 7 - 1e-9));
  const weeks = Math.min(MAX_WEEKS, need);
  return { input: inp, zz, varSum, nRaw, nA, nB, total, rawDays, weeks, signupDays: weeks * 7, capped: need > MAX_WEEKS, analysisDay: weeks * 7 + MATURE_DAYS };
}
export const PLAN_DEFAULT = planOf(PLAN0);

/** Szansa fałszywego alarmu przy zajrzeniu po każdym dniu danych (granica 1,96 przy każdym zajrzeniu). */
export const peekingFalseAlarm = (looks: number, alpha = ALPHA): number => groupSequentialCrossing(new Array<number>(looks).fill(normalQuantile(1 - alpha / 2))).total;

// ───────────── kontrola proporcji, analiza, zabezpieczenia ─────────────
export const srmOf = (counts: readonly number[]) => sampleRatioMismatch([...counts], [0.5, 0.5], SRM_ALPHA);
export const PRIMARY = compareProportions(RESULT.sA, RESULT.nA, RESULT.sB, RESULT.nB);
export const CRASH_CMP = compareProportions(CRASH.sA, CRASH.nA, CRASH.sB, CRASH.nB);

/** Status jak w guardrailCheck: najgorszy koniec ≤ tolerancja → ok; cały przedział po stronie szkody → harm; inaczej unclear. */
export function guardStatus(lower: number, upper: number, tol: number, higherIsBetter = false): GuardrailStatus {
  const worst = higherIsBetter ? -lower : upper, least = higherIsBetter ? -upper : lower;
  return worst <= tol ? 'ok' : least > 0 ? 'harm' : 'unclear';
}
export const CRASH_STATUS = guardStatus(CRASH_CMP.lower * 100, CRASH_CMP.upper * 100, CRASH_TOL_PP);
export const STATUS_PL: Record<GuardrailStatus, string> = { ok: 'w porządku', harm: 'szkoda', unclear: 'niejasny' };

export type Decision = 'ship' | 'dont-ship' | 'inconclusive' | 'fix-assignment' | 'not-yet';
export const DECISION_PL: Record<Decision, string> = {
  ship: 'wdrażamy', 'dont-ship': 'nie wdrażamy', inconclusive: 'nierozstrzygnięty — za mało danych',
  'fix-assignment': 'STOP — napraw przydział lub zbieranie', 'not-yet': 'jeszcze nie — sprawdzić zabezpieczenia',
};

/** Decyzja lekcji: jak analyzeABTest, ale zysk przy niejasnym zabezpieczeniu to „jeszcze nie” (krok 8). */
export function decide(srmMismatch: boolean, statuses: readonly GuardrailStatus[], lower: number, upper: number): Decision {
  if (srmMismatch) return 'fix-assignment';
  if (statuses.includes('harm') || upper < 0) return 'dont-ship';
  if (lower > 0) return statuses.includes('unclear') ? 'not-yet' : 'ship';
  return 'inconclusive';
}

// ───────────── świat: dostrojenie i przebieg testu ─────────────
const TYPE_SHARES = DEFAULT_PLAYER_POPULATION.typeShares, DECAY = DEFAULT_PLAYER_POPULATION.retentionDecay;

/** Szansa powrotu w dniach 1–7 po pierwszej sesji przy szansie dnia 1 równej r (średnia po typach graczy). */
export function returnChance(r: number): number {
  let stay = 0;
  PLAYER_TYPES.forEach((t, k) => {
    let none = 1;
    for (let age = 1; age <= MATURE_DAYS; age++) none *= 1 - Math.min(1, r * t.retentionFactor * Math.pow(age, -DECAY));
    stay += TYPE_SHARES[k] * none;
  });
  return 1 - stay;
}
/** Odwrotność returnChance (połowienie przedziału). */
export function day1For(target: number): number {
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (returnChance(mid) < target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

export const CRASH_MULT = 1.3, LOST_SHARE = 0.12, MAX_PLAYERS = 60000;
export interface WorldOptions extends PlanInput { srmBug: boolean; crash: boolean }
export interface GuardRow { name: string; unit: 'pp' | 'min'; diff: number; lower: number; upper: number; tol: number; status: GuardrailStatus }
export interface WorldRun {
  plan: Plan; players: number; limited: boolean; counts: [number, number]; lost: number;
  pA: number; pB: number; diff: number; lower: number; upper: number; p: number;
  truthDiff: number; srmChi2: number; srmP: number; srmMismatch: boolean;
  guards: GuardRow[]; decision: Decision; peekDay: number | null; peekP: number;
}

/** Jeden test na świecie: losowanie graczy, przydział przez skrót z solą 1418, metryki, analiza, decyzja, podglądanie. */
export function runWorld(o: WorldOptions, rng: Rng): WorldRun {
  const plan = planOf(o), days = plan.signupDays + MATURE_DAYS;
  const want = Math.round(o.daily * days), players = Math.min(want, MAX_PLAYERS);
  const rA = day1For(o.base), pBTrue = Math.min(0.95, o.base + o.mde), rB = day1For(pBTrue);
  const r = rng.fork(), rLoss = rng.fork();
  const pop = drawPlayerPopulation({
    players, days, retentionDay1: rA, badCohortFactor: 1, outageDay: -1,
    experiment: { ...DEFAULT_PLAYER_EXPERIMENT, startDay: 0, treatShare: o.shareB, activityLift: rB / rA - 1, crashMultiplier: o.crash ? CRASH_MULT : 1 },
  }, r);
  const returned = new Uint8Array(pop.n);
  const act = pop.activity;
  for (let k = 0; k < act.player.length; k++) {
    const i = act.player[k], age = act.day[k] - pop.installDay[i];
    if (age >= 1 && age <= MATURE_DAYS) returned[i] = 1;
  }
  const firstMin = new Float64Array(pop.n);
  const ex = pop.experiment;
  for (let k = 0; k < ex.player.length; k++) if (ex.exposureDay[k] === 0) firstMin[ex.player[k]] = ex.minutes[k];
  const variant: number[] = [], primary: number[] = [], crash: number[] = [], minutes: number[] = [], install: number[] = [];
  let lost = 0;
  for (let i = 0; i < pop.n; i++) {
    if (pop.installDay[i] >= plan.signupDays) continue;
    const lose = rLoss.float() < LOST_SHARE;   // losowanie dla każdego gracza: przełącznik nie przestawia reszty strumienia
    if (o.srmBug && pop.variant[i] === 1 && !returned[i] && lose) { lost++; continue; }
    variant.push(pop.variant[i]); primary.push(returned[i]); crash.push(pop.perPlayer.crashShare[i]); minutes.push(firstMin[i]); install.push(pop.installDay[i]);
  }
  const rep = analyzeABTest({
    variant, primary, expectedShares: [1 - o.shareB, o.shareB], level: 1 - o.alpha, srmAlpha: SRM_ALPHA,
    guardrails: [
      { name: 'awarie', values: crash, higherIsBetter: false, tolerance: CRASH_TOL_PP / 100 },
      { name: 'pierwsza sesja', values: minutes, higherIsBetter: true, tolerance: SESSION_TOL_MIN },
    ],
  });
  const guards: GuardRow[] = rep.guardrails.map((g, k) => {
    const f = k === 0 ? 100 : 1;
    return { name: g.name, unit: k === 0 ? 'pp' : 'min', diff: g.difference * f, lower: g.lower * f, upper: g.upper * f, tol: g.tolerance * f, status: g.status };
  });
  // podglądanie: po każdym dniu analiza graczy, którym minęło już 7 dni
  const byDay = Array.from({ length: plan.signupDays }, () => [0, 0, 0, 0]);
  install.forEach((d, j) => { const c = byDay[d]; if (variant[j] === 0) { c[0]++; c[1] += primary[j]; } else { c[2]++; c[3] += primary[j]; } });
  let peekDay: number | null = null, peekP = NaN;
  const acc = [0, 0, 0, 0];
  for (let day = MATURE_DAYS + 1; day <= plan.analysisDay && peekDay === null; day++) {
    const d = day - MATURE_DAYS - 1;
    if (d < plan.signupDays) byDay[d].forEach((v, k) => (acc[k] += v));
    if (acc[0] < 2 || acc[2] < 2) continue;
    const c = compareProportions(acc[1], acc[0], acc[3], acc[2]);
    if (c.pValue < o.alpha) { peekDay = day; peekP = c.pValue; }
  }
  const p = rep.primary;
  return {
    plan, players, limited: players < want, counts: rep.counts, lost, pA: p.meanA, pB: p.meanB, diff: p.difference, lower: p.lower, upper: p.upper, p: p.pValue,
    truthDiff: pBTrue - o.base, srmChi2: rep.srm.statistic, srmP: rep.srm.pValue, srmMismatch: rep.srm.mismatch,
    guards, decision: decide(rep.srm.mismatch, guards.map((g) => g.status), p.lower, p.upper), peekDay, peekP,
  };
}
