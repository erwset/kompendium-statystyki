// 11.15 — model: świat Areny na poziomie dni, projekty wdrożenia i ich analizy. Bez tekstów.
import type { Env } from '../../engine/types';
import { interruptedTimeSeries } from '../../stats/causal';
import { tQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';

export const STREAM_PLAN = 1, STREAM_NOISE = 2, STREAM_RUNS = 3, STREAM_TRAP = 4;
export const DEFAULT_SEED_X = 78;

// świat (specyfikacja „Dane”, jak 11.6)
export const SESSIONS_DAY = 600, SIGMA = 4, DAY_SD = 0.5, PHI = 0.5, TREND = -0.02, DRIVERS = -0.8;
export const EFFECT = -0.3, NOVELTY = 0.5, NOVELTY_DAYS = 7;
export const SERVERS = 8, SERVER_SD = 0.3;              // schodkowe: własne wahania serwera z dnia na dzień
export const Z_ALPHA = 1.96, Z_POWER = 0.84, Z_SUM = 2.8; // dwustronnie 5% + moc 80%
export const TARGET = 0.3;                                // efekt do wykrycia [ms]
export const PRE_DAYS = 35, TEST_DAYS = 14, SWITCH_DAYS = 28, AA_DAYS = 7, STEP_PERIOD = 7, PERIODS = 5;
export const HOLD = 0.1, HOLD_FINAL = 0.05, HOLD_TINY = 0.01, HALF = 0.5;
export const STAGE1 = { share: 0.01, days: 2 }, STAGE2 = { share: 0.1, days: 5 }, FINAL_DAYS = 28;
export const SESSION_MIN = 40;                            // pułapka 2: sesja trwa ok. 40 min

export const STEP_ORDER = ['naraz', 'wstrzymana', 'cena', 'stopniowe', 'serwery', 'plan', 'dobor', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type Design = 'naraz' | 'wstrzymana' | 'stopniowe' | 'schodkowe' | 'przelaczanie' | 'plan';
export const DESIGNS5: readonly Design[] = ['naraz', 'wstrzymana', 'stopniowe', 'schodkowe', 'przelaczanie'];

export interface World {
  n: number; sigma: number; daySd: number; p: number; days: number; effect: number; carry: number;
  novelty: boolean; drivers: boolean; trend: boolean;
}
export const WORLD0: World = { n: SESSIONS_DAY, sigma: SIGMA, daySd: DAY_SD, p: HOLD, days: TEST_DAYS, effect: EFFECT, carry: 0, novelty: false, drivers: true, trend: true };

// ─── zagrożenia: 'usuwa' | 'nie' | 'nd' ───
export const THREATS = ['trend', 'rytm', 'sterowniki', 'sklad', 'nowosc', 'przeniesienie'] as const;
export type Threat = (typeof THREATS)[number];
export type Verdict = 'usuwa' | 'nie' | 'nd';
const U = 'usuwa', N_ = 'nie', ND = 'nd';
export const THREAT_TABLE: Record<Design, Record<Threat, Verdict>> = {
  naraz: { trend: N_, rytm: N_, sterowniki: N_, sklad: N_, nowosc: N_, przeniesienie: ND },
  wstrzymana: { trend: U, rytm: U, sterowniki: U, sklad: U, nowosc: N_, przeniesienie: ND },
  stopniowe: { trend: U, rytm: U, sterowniki: U, sklad: U, nowosc: N_, przeniesienie: ND },
  schodkowe: { trend: U, rytm: U, sterowniki: U, sklad: N_, nowosc: N_, przeniesienie: ND },
  przelaczanie: { trend: U, rytm: U, sterowniki: U, sklad: U, nowosc: N_, przeniesienie: N_ },
  plan: { trend: U, rytm: U, sterowniki: U, sklad: U, nowosc: N_, przeniesienie: ND },
};

// ─── wzory ───
export const r2 = (x: number): number => Math.round(x * 100) / 100;
export const r4 = (x: number): number => Math.round(x * 10000) / 10000;
/** 1/p + 1/(1 − p): ile razy wariancja różnicy grup jest większa niż przy jednej grupie wszystkich sesji. */
export const varFactor = (p: number): number => 1 / p + 1 / (1 - p);
/** √(1/p + 1/(1 − p)) zaokrąglone do 2 miejsc — tak, jak pokazuje je lekcja (rachunki dalej idą z tej liczby). */
export const shareFactor = (p: number): number => r2(Math.sqrt(varFactor(p)));
export const groupSizes = (w: World): [number, number] => {
  const total = w.n * w.days, held = Math.round(total * w.p);
  return [held, total - held];
};
/** Błąd różnicy grup ze wzoru: rozrzut × √(1 / wstrzymane + 1 / reszta). */
export const holdSe = (sigma: number, held: number, rest: number): number => sigma * Math.sqrt(1 / held + 1 / rest);
/** Potrzebna liczba sesji: (rozrzut × czynnik udziału × 2,80 / efekt)². */
export const sessionsNeeded = (sigma: number, p: number, effect: number): number => (sigma * Z_SUM / Math.abs(effect)) ** 2 * varFactor(p);
export const daySdOf = (w: World): number => Math.sqrt(w.daySd ** 2 + w.sigma ** 2 / w.n);
export const fullWeeks = (days: number): number => Math.max(1, Math.ceil(days / 7 - 1e-9));

/** Pułapka 2: odsetek klatek okresu pochodzący z sesji rozpoczętych w okresie poprzednim (sesja trwa L, okres T). */
export const leakShare = (sessionMin: number, periodMin: number): number => (sessionMin <= periodMin ? sessionMin / (2 * periodMin) : 1 - periodMin / (2 * sessionMin));
/** Oczekiwany wynik przełączania jako ułamek efektu: 1 − przeciek − (1 − przeciek) × przeniesienie / 2 (losowa kolejność). */
export const switchFactor = (leak: number, carry: number): number => 1 - leak - ((1 - leak) * carry) / 2;

// ─── plan wdrożenia: pasy (grupy) × dni ───
export type Cell = 'on' | 'off' | 'aa' | 'none';
export interface Lane { key: string; label: string; share: number; cells: Cell[]; server?: number }
export interface Plan { design: Design; days: number; start: number; lanes: Lane[]; window: [number, number]; aa?: [number, number]; period?: number }

function shuffled(n: number, rng: Rng): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = rng.int(0, i); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const laneFrom = (key: string, label: string, share: number, days: number, onFrom: number, aaTo = 0): Lane =>
  ({ key, label, share, cells: Array.from({ length: days }, (_, t) => (t < aaTo ? 'aa' : t >= onFrom ? 'on' : 'off')) });
const pctLabel = (x: number): string => `${Math.round(x * 100)}%`;
export const periodOf = (w: World): number => Math.max(1, Math.round(w.days / PERIODS));

function stagedLanes(offset: number, main: number, aaTo: number): Lane[] {
  const a = offset, b = a + STAGE1.days, c = b + STAGE2.days, d = c + main, T = d + FINAL_DAYS;
  return [
    laneFrom('l1', pctLabel(STAGE1.share), STAGE1.share, T, a, aaTo),
    laneFrom('l2', pctLabel(STAGE2.share - STAGE1.share), STAGE2.share - STAGE1.share, T, b, aaTo),
    laneFrom('l3', pctLabel(HALF - STAGE2.share), HALF - STAGE2.share, T, c, aaTo),
    laneFrom('l4', pctLabel(1 - HALF - HOLD_FINAL), 1 - HALF - HOLD_FINAL, T, d, aaTo),
    laneFrom('l5', `${pctLabel(HOLD_FINAL)} wstrz.`, HOLD_FINAL, T, T, aaTo),
  ];
}

export function planOf(design: Design, w: World, rng: Rng): Plan {
  const D = w.days;
  switch (design) {
    case 'naraz': {
      const T = PRE_DAYS + D;
      return { design, days: T, start: PRE_DAYS, window: [0, T], lanes: [laneFrom('all', 'cała Arena', 1, T, PRE_DAYS)] };
    }
    case 'wstrzymana':
      return { design, days: D, start: 0, window: [0, D], lanes: [
        laneFrom('nowe', `${pctLabel(1 - w.p)} sesji`, 1 - w.p, D, 0),
        laneFrom('wstrz', `${pctLabel(w.p)} wstrz.`, w.p, D, D)] };
    case 'stopniowe': {
      const lanes = stagedLanes(0, D, 0), c = STAGE1.days + STAGE2.days;
      return { design, days: lanes[0].cells.length, start: 0, window: [c, c + D], lanes };
    }
    case 'plan': {
      const lanes = stagedLanes(AA_DAYS, TEST_DAYS, AA_DAYS), c = AA_DAYS + STAGE1.days + STAGE2.days;
      return { design, days: lanes[0].cells.length, start: AA_DAYS, window: [c, c + TEST_DAYS], aa: [0, AA_DAYS], lanes };
    }
    case 'schodkowe': {
      const L = periodOf(w), T = PERIODS * L, order = shuffled(SERVERS, rng);
      const perStep = SERVERS / (PERIODS - 1);
      const lanes = order.map((srv, i) => ({ ...laneFrom(`s${i}`, `serwer ${srv + 1}`, 1 / SERVERS, T, (Math.floor(i / perStep) + 1) * L), server: srv + 1 }));
      return { design, days: T, start: L, window: [0, T], lanes, period: L };
    }
    case 'przelaczanie': {
      const order = shuffled(D, rng), on = new Set(order.slice(0, Math.floor(D / 2)));
      const cells: Cell[] = Array.from({ length: D }, (_, t) => (on.has(t) ? 'on' : 'off'));
      return { design, days: D, start: cells.indexOf('on'), window: [0, D], lanes: [{ key: 'all', label: 'cała Arena', share: 1, cells }] };
    }
  }
}

// ─── symulacja: średnie pasów dzień po dniu ───
export function simulateLanes(plan: Plan, w: World, rng: Rng): number[][] {
  const T = plan.days, common: number[] = [];
  let u = 0;
  for (let t = 0; t < T; t++) {
    const z = rng.normal(0, 1);
    u = t === 0 ? w.daySd * z : PHI * u + Math.sqrt(1 - PHI * PHI) * w.daySd * z;
    common.push((w.trend ? TREND * t : 0) + u + (w.drivers && t >= plan.start ? DRIVERS : 0));
  }
  return plan.lanes.map((lane) => {
    const first = lane.cells.indexOf('on'), sd = w.sigma / Math.sqrt(w.n * lane.share);
    return lane.cells.map((c, t) => {
      let eff = 0;
      if (c === 'on') eff = w.effect + (w.novelty ? NOVELTY * Math.max(0, 1 - (t - first) / NOVELTY_DAYS) : 0);
      else if (t > 0 && lane.cells[t - 1] === 'on') eff = w.carry * w.effect;
      return common[t] + eff + rng.normal(0, sd) + (lane.server ? rng.normal(0, SERVER_SD) : 0);
    });
  });
}

export interface Result { est: number; lo: number; hi: number; hwFormula: number; df: number }

/** Grupa ze zmianą kontra bez zmiany w tych samych dniach okna: średnia dziennych różnic, przedział z ich rozrzutu (t). */
export function holdoutEstimate(plan: Plan, lanes: number[][], win: [number, number], groupDay: number, w: World): Result {
  const isOn = plan.lanes.map((l) => l.cells[groupDay] === 'on');
  const pOn = plan.lanes.reduce((a, l, i) => a + (isOn[i] ? l.share : 0), 0);
  const diffs: number[] = [];
  for (let t = win[0]; t < win[1]; t++) {
    let on = 0, off = 0;
    plan.lanes.forEach((l, i) => { if (isOn[i]) on += l.share * lanes[i][t]; else off += l.share * lanes[i][t]; });
    diffs.push(on / pOn - off / (1 - pOn));
  }
  const k = diffs.length, m = diffs.reduce((a, b) => a + b, 0) / k;
  const sd = Math.sqrt(diffs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, k - 1));
  const hw = tQuantile(0.975, Math.max(1, k - 1)) * sd / Math.sqrt(k);
  const total = w.n * k, off = Math.round(total * (1 - pOn));
  return { est: m, lo: m - hw, hi: m + hw, hwFormula: Z_ALPHA * r4(holdSe(w.sigma, off, total - off)), df: k - 1 };
}

function itsEstimate(plan: Plan, lanes: number[][], w: World): Result {
  const its = interruptedTimeSeries(lanes[0], plan.start);
  const lc = its.levelChange, fit = its.fit;
  const hwF = tQuantile(0.975, fit.dfResidual) * daySdOf(w) * Math.sqrt(fit.unscaledCovariance[2][2]);
  return { est: lc.estimate, lo: lc.lower, hi: lc.upper, hwFormula: hwF, df: fit.dfResidual };
}

/** Połowa przedziału przerwanego szeregu ze wzoru: t × rozrzut średniej dnia × √(element macierzy planu) — nie zależy od danych. */
export function itsFormulaHw(w: World): number {
  const T = PRE_DAYS + w.days;
  return itsEstimate({ design: 'naraz', days: T, start: PRE_DAYS, window: [0, T], lanes: [] }, [Array.from({ length: T }, (_, t) => Math.sin(t))], w).hwFormula;
}

/** Dwukierunkowe usunięcie średnich serwera i dnia; zwraca odchylenia wskaźnika „ma zmianę”. */
function demeanedDesign(plan: Plan): number[][] {
  const S = plan.lanes.length, T = plan.days;
  const D: number[][] = plan.lanes.map((l) => l.cells.map((c): number => (c === 'on' ? 1 : 0)));
  const rowM = D.map((r) => r.reduce((a, b) => a + b, 0) / T);
  const colM = Array.from({ length: T }, (_, t) => D.reduce((a, r) => a + r[t], 0) / S);
  const all = rowM.reduce((a, b) => a + b, 0) / S;
  return D.map((r, s) => r.map((v, t) => v - rowM[s] - colM[t] + all));
}
const sumSq = (m: number[][]): number => m.reduce((a, r) => a + r.reduce((b, v) => b + v * v, 0), 0);
export const steppedSe = (plan: Plan, w: World): number => Math.sqrt((SERVER_SD ** 2 + w.sigma ** 2 / (w.n / SERVERS)) / sumSq(demeanedDesign(plan)));

function steppedEstimate(plan: Plan, lanes: number[][], w: World): Result {
  const S = lanes.length, T = plan.days, Dt = demeanedDesign(plan), dd = sumSq(Dt);
  const rowM = lanes.map((r) => r.reduce((a, b) => a + b, 0) / T);
  const colM = Array.from({ length: T }, (_, t) => lanes.reduce((a, r) => a + r[t], 0) / S);
  const all = rowM.reduce((a, b) => a + b, 0) / S;
  let num = 0;
  const yt = lanes.map((r, s) => r.map((v, t) => v - rowM[s] - colM[t] + all));
  yt.forEach((r, s) => r.forEach((v, t) => (num += v * Dt[s][t])));
  const est = num / dd;
  let rss = 0;
  yt.forEach((r, s) => r.forEach((v, t) => (rss += (v - est * Dt[s][t]) ** 2)));
  const df = S * T - S - T, q = tQuantile(0.975, df), se = Math.sqrt(rss / df / dd);
  return { est, lo: est - q * se, hi: est + q * se, hwFormula: q * steppedSe(plan, w), df };
}

function switchEstimate(plan: Plan, lanes: number[][], w: World): Result {
  const on: number[] = [], off: number[] = [];
  plan.lanes[0].cells.forEach((c, t) => (c === 'on' ? on : off).push(lanes[0][t]));
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const mOn = mean(on), mOff = mean(off), df = on.length + off.length - 2;
  const ss = on.reduce((a, v) => a + (v - mOn) ** 2, 0) + off.reduce((a, v) => a + (v - mOff) ** 2, 0);
  const k = Math.sqrt(1 / on.length + 1 / off.length), q = tQuantile(0.975, df);
  const hw = q * Math.sqrt(ss / df) * k;
  return { est: mOn - mOff, lo: mOn - mOff - hw, hi: mOn - mOff + hw, hwFormula: q * daySdOf(w) * k, df };
}

export interface Outcome { plan: Plan; lanes: number[][]; res: Result; aa?: Result }
export function analyse(plan: Plan, lanes: number[][], w: World): Outcome {
  let res: Result;
  if (plan.design === 'naraz') res = itsEstimate(plan, lanes, w);
  else if (plan.design === 'schodkowe') res = steppedEstimate(plan, lanes, w);
  else if (plan.design === 'przelaczanie') res = switchEstimate(plan, lanes, w);
  else res = holdoutEstimate(plan, lanes, plan.window, plan.window[0], w);
  const aa = plan.aa ? holdoutEstimate(plan, lanes, plan.aa, plan.window[0], w) : undefined;
  return { plan, lanes, res, aa };
}

/** Jedno wdrożenie: harmonogram ze strumienia planu, szum ze strumienia szumu (ten sam projekt → te same dni w krokach i piaskownicy). */
export function runDesign(design: Design, w: World, env: Env): Outcome {
  const plan = planOf(design, w, env.rng(STREAM_PLAN));
  return analyse(plan, simulateLanes(plan, w, env.rng(STREAM_NOISE)), w);
}
export function runWith(design: Design, w: World, rng: Rng): Outcome {
  const plan = planOf(design, w, rng.fork());
  return analyse(plan, simulateLanes(plan, w, rng.fork()), w);
}

/** Liczba dni potrzebna do wykrycia efektu z mocą 80% (wzór); null — nie da się (naraz) albo efekt 0. */
export interface Need { days: number; weeks: number; sessions?: number }
export function daysNeeded(design: Design, w: World): Need | null {
  if (Math.abs(w.effect) < 1e-9 || design === 'naraz') return null;
  if (design === 'schodkowe') {
    for (let L = 1; L <= 400; L++) {
      const plan = planOf('schodkowe', { ...w, days: L * PERIODS }, { int: (lo: number) => lo } as unknown as Rng);
      if (Z_SUM * steppedSe(plan, w) <= Math.abs(w.effect)) return { days: L * PERIODS, weeks: fullWeeks(L * PERIODS) };
    }
    return null;
  }
  if (design === 'przelaczanie') {
    const d = 4 * daySdOf(w) ** 2 * (Z_SUM / Math.abs(w.effect)) ** 2;
    const days = 2 * Math.ceil(d / 2 - 1e-9);
    return { days, weeks: fullWeeks(days) };
  }
  const p = design === 'wstrzymana' ? w.p : HALF;
  const N = sessionsNeeded(w.sigma, p, w.effect);
  return { days: N / w.n, weeks: fullWeeks(N / w.n), sessions: N };
}

export const covers = (r: Result, truth: number): boolean => r.lo <= truth && truth <= r.hi;
export const detects = (r: Result): boolean => r.hi < 0 || r.lo > 0;

// ─── predykcja kroku 3: dni przy 10% wstrzymanych ───
export const DAYS_10 = sessionsNeeded(SIGMA, HOLD, TARGET) / SESSIONS_DAY;
export const DAYS_50 = sessionsNeeded(SIGMA, HALF, TARGET) / SESSIONS_DAY;
export function daysVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const fullDays = 7 * fullWeeks(DAYS_10);
  if (Math.abs(g - TEST_DAYS) < 1 || Math.abs(g - DAYS_50) < 1) return 'daleko';   // „tyle co przy 50/50”
  if (g >= DAYS_10 - 2.5 && g <= fullDays + 0.5) return 'trafione';
  return g >= DAYS_10 - 8 && g <= fullDays + 7 ? 'blisko' : 'daleko';
}
