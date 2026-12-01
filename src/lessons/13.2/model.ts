/** Lekcja 13.2 — model planu testu poprawki 1.7 (stałe i czyste obliczenia, bez tekstów). */
import { normalCdf } from '../../stats/prob';
import { sampleStandardGamma } from '../../stats/dist';
import { welchTTest } from '../../stats/htest-two';
import type { Rng } from '../../stats/rng';

// ── dane ze specyfikacji (13.1 → 13.2 → 13.3) ──
export const RATE_BEFORE = 2;            // przycięcia na godzinę na słabym sprzęcie w 1.5
export const RATE_HOLDOUT = 6;           // grupa wstrzymana (1.6)
export const SD_PLAYERS = 5;             // rozrzut przycięć na godzinę między graczami (z historii)
export const GAMMA_SHAPE = (RATE_HOLDOUT / SD_PLAYERS) ** 2;   // 1,44
export const THRESHOLD = 1;              // próg ważności [przycięcia/h]
export const Z_CI = 1.96, Z_POWER = 0.84;
export const MDE_MULT = Z_CI + Z_POWER;  // 2,80
export const PLAYERS_WEEK1 = 1200, PLAYERS_NEXT_WEEK = 800;   // unikalni gracze: 1 200, 2 000, 2 800, 3 600
export const WEEKS_PLAN = 2, WEEKS_SHORT = 1, WEEKS_MAX = 4, DAYS_PER_WEEK = 7;
export const PEEK_DAYS = WEEKS_PLAN * DAYS_PER_WEEK;          // 14 dni podglądania
export const LOAD_MARGIN_S = 0.5;        // zabezpieczenie: ładowanie nie gorsze o więcej niż 0,5 s
export const SRM_P = 0.001;              // próg sprawdzianu proporcji 50/50
export const N_METRICS = 6;              // metryki M1–M6 z 13.1
export const TREND_PER_DAY = -0.02;      // pułapka 3: dryf przycięć na dzień bez żadnej zmiany
export const TRAP3_TRUTH = -0.5;
export const DEFAULT_TRUTH = -0.5;       // suwak w krokach
export const SANDBOX_TRUTH = -1;
export const SIM_REPS = 100;             // „100 powtórzeń planu”
export const TRAP_SIMS = 4000;           // symulacje pułapek 1 i 2
export const STREAM_SIM = 1, STREAM_PEEK = 2, STREAM_PICK = 3;
export const DEFAULT_SEED_X = 7;
export const AXIS_LO = -2.5, AXIS_HI = 1;

export const STEP_ORDER = ['decyzja', 'jednostka', 'prog', 'liczebnosc', 'regula', 'szanse', 'szerokosc', 'zabezpieczenia', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type DecisionId = 'wydajemy' | 'za-mala' | 'nierozstrz' | 'brak';
export const DECISIONS: readonly DecisionId[] = ['wydajemy', 'za-mala', 'nierozstrz', 'brak'];
export type Probs = Record<DecisionId, number>;

/** Zaokrąglenie „od połowy w górę” (jak w sprawdzaniu działań). */
export const rnd = (x: number, k: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** k * (1 + Number.EPSILON))) / 10 ** k;

/** Unikalni gracze na słabym sprzęcie w oknie (tygodnie mogą być ułamkiem: dni / 7). */
export const playersTotal = (weeks: number): number => (weeks <= 1 ? PLAYERS_WEEK1 * weeks : PLAYERS_WEEK1 + PLAYERS_NEXT_WEEK * (weeks - 1));
export const perGroup = (weeks: number): number => playersTotal(weeks) / 2;
export const seExact = (sd: number, n: number): number => sd * Math.sqrt(2 / n);

export interface PlanNumbers {
  weeks: number; n: number; sd: number; threshold: number;
  se: number; seShown: number; widthShown: number; mdeShown: number;
  /** Granice pasów dla OSZACOWANIA (dokładne): poniżej a — wydajemy, od b w górę — brak ważnej poprawy. */
  a: number; b: number;
  /** To samo z pokazanego błędu (do wzorów, 2 miejsca). */
  aShown: number; bShown: number;
  /** Co leży między a i b: „za mała” (szerokość < próg), „nierozstrzygnięty” (szerokość > próg) albo nic. */
  middle: DecisionId | null;
}

export function planNumbers(sd: number, weeks: number, threshold: number = THRESHOLD): PlanNumbers {
  const n = perGroup(weeks), se = seExact(sd, n), seShown = rnd(se, 3);
  const half = Z_CI * se, width = 2 * half;
  const lowEdge = -threshold + half, highEdge = -half;      // dolna < −próg  ⇔ oszacowanie < −próg + 1,96 × błąd
  return {
    weeks, n, sd, threshold, se, seShown,
    widthShown: rnd(2 * Z_CI * seShown, 3), mdeShown: rnd(MDE_MULT * seShown, 2),
    a: Math.min(lowEdge, highEdge), b: Math.max(lowEdge, highEdge),
    aShown: rnd(Math.min(-threshold + Z_CI * seShown, -Z_CI * seShown), 2), bShown: rnd(Math.max(-threshold + Z_CI * seShown, -Z_CI * seShown), 2),
    middle: width < threshold ? 'za-mala' : width > threshold ? 'nierozstrz' : null,
  };
}

/** Reguła decyzji: dwa pytania o granice przedziału. */
export function decide(lo: number, hi: number, threshold: number = THRESHOLD): DecisionId {
  const up = hi < 0, down = lo < -threshold;
  return up && down ? 'wydajemy' : up ? 'za-mala' : down ? 'nierozstrz' : 'brak';
}

/** Szanse czterech decyzji: oszacowanie ~ rozkład normalny wokół prawdy z błędem `se`. */
export function decisionProbs(truth: number, se: number, threshold: number = THRESHOLD): Probs {
  const half = Z_CI * se, lowEdge = -threshold + half, highEdge = -half;
  const a = Math.min(lowEdge, highEdge), b = Math.max(lowEdge, highEdge);
  const pa = normalCdf((a - truth) / se), pb = normalCdf((b - truth) / se);
  const mid = pb - pa;
  // między granicami: szerokość < próg (−próg + 1,96 × błąd < −1,96 × błąd) → „za mała”, szerokość > próg → „nierozstrzygnięty”
  return { wydajemy: pa, 'za-mala': lowEdge < highEdge ? mid : 0, nierozstrz: lowEdge > highEdge ? mid : 0, brak: 1 - pb };
}

/**
 * Szanse decyzji końcowej z jednym zapisanym przedłużeniem: przy „nierozstrzygniętym” po `weeks` tygodniach
 * zbieramy jeszcze tydzień i decydujemy bez dalszych przedłużeń. Całkowanie Simpsona po oszacowaniu z pierwszego okna.
 */
export function probsWithExtension(truth: number, sd: number, weeks: number, threshold: number = THRESHOLD): Probs {
  const n1 = perGroup(weeks), n2 = perGroup(weeks + 1), m = n2 - n1;
  const se1 = seExact(sd, n1), seNew = seExact(sd, m);
  const first = decisionProbs(truth, se1, threshold);
  const out: Probs = { ...first, nierozstrz: 0 };
  const p1 = planNumbers(sd, weeks, threshold);
  if (p1.middle !== 'nierozstrz') return first;
  const p2 = planNumbers(sd, weeks + 1, threshold);
  // P(oszacowanie po przedłużeniu < c | oszacowanie z pierwszego okna = x)
  const below = (c: number, x: number): number => normalCdf(((c * n2 - n1 * x) / m - truth) / seNew);
  const K = 200, h = (p1.b - p1.a) / K;
  for (let i = 0; i <= K; i++) {
    const x = p1.a + i * h, w = (h / 3) * (i === 0 || i === K ? 1 : i % 2 ? 4 : 2);
    const dens = Math.exp(-0.5 * ((x - truth) / se1) ** 2) / (se1 * Math.sqrt(2 * Math.PI));
    const pa = below(p2.a, x), pb = below(p2.b, x);
    out.wydajemy += w * dens * pa;
    if (p2.middle) out[p2.middle] += w * dens * (pb - pa);
    out.brak += w * dens * (1 - pb);
  }
  return out;
}

// ── symulacje (jedyne miejsca zależne od ziarna) ──

/** Gracze z rozkładu gamma o zadanej średniej i rozrzucie (prawoskośny, jak w historii). */
function drawPlayers(rng: Rng, n: number, meanRate: number, sd: number, into: number[]): void {
  const shape = (meanRate / sd) ** 2, scale = (sd * sd) / meanRate;
  for (let i = 0; i < n; i++) into.push(sampleStandardGamma(rng, shape) * scale);
}

export interface SimTest { est: number; lo: number; hi: number; decision: DecisionId; extended: boolean }
export interface SimOptions { truth: number; sd: number; weeks: number; threshold: number; extend: boolean }

/** Jeden test według planu: przedział Welcha dla różnicy „1.7 − 1.6” i decyzja (ewentualnie po jednym przedłużeniu). */
export function simulateOnePlan(rng: Rng, o: SimOptions): SimTest {
  const hold: number[] = [], test: number[] = [];
  const n1 = perGroup(o.weeks);
  drawPlayers(rng, n1, RATE_HOLDOUT, o.sd, hold);
  drawPlayers(rng, n1, RATE_HOLDOUT + o.truth, o.sd, test);
  let r = welchTTest(hold, test);
  let decision = decide(r.ci!.lower, r.ci!.upper, o.threshold), extended = false;
  if (o.extend && decision === 'nierozstrz') {
    const m = perGroup(o.weeks + 1) - n1;
    drawPlayers(rng, m, RATE_HOLDOUT, o.sd, hold);
    drawPlayers(rng, m, RATE_HOLDOUT + o.truth, o.sd, test);
    r = welchTTest(hold, test);
    decision = decide(r.ci!.lower, r.ci!.upper, o.threshold);
    extended = true;
  }
  return { est: r.estimate!, lo: r.ci!.lower, hi: r.ci!.upper, decision, extended };
}

export const countDecisions = (tests: readonly { decision: DecisionId }[]): Probs => {
  const c: Probs = { wydajemy: 0, 'za-mala': 0, nierozstrz: 0, brak: 0 };
  for (const t of tests) c[t.decision]++;
  return c;
};

/**
 * Podglądanie (pułapka 2, akcja w piaskownicy): ten sam test liczony codziennie przez 14 dni.
 * Sumy różnic nowych graczy z rozkładu normalnego (przy ≥ 57 nowych graczach na dzień to dobre przybliżenie).
 * peek — decyzja przy zatrzymaniu na pierwszym „wydajemy” (bez zatrzymania: decyzja z dnia 14);
 * plan — decyzja po tygodniu, przy „nierozstrzygniętym” jedno przedłużenie do dnia 14.
 */
export interface PeekTest {
  peek: DecisionId; stopDay: number | null; plan: DecisionId; week1: DecisionId;
  /** Przedział, na którym zapadła decyzja: podglądanie (dzień zatrzymania albo 14) i plan (dzień 7 albo 14). */
  peekIv: [number, number, number]; planIv: [number, number, number];
}
export function simulatePeekingPlan(rng: Rng, truth: number, sd: number, threshold: number, sims: number): PeekTest[] {
  const out: PeekTest[] = [];
  for (let s = 0; s < sims; s++) {
    let x = 0, nPrev = 0, stopDay: number | null = null, week1: DecisionId = 'brak', last: DecisionId = 'brak';
    let iv: [number, number, number] = [0, 0, 0], peekIv: [number, number, number] = [0, 0, 0], w1Iv: [number, number, number] = [0, 0, 0];
    for (let d = 1; d <= PEEK_DAYS; d++) {
      const n = perGroup(d / DAYS_PER_WEEK), m = n - nPrev;
      x += rng.normal(m * truth, sd * Math.sqrt(2 * m));
      nPrev = n;
      const est = x / n, half = Z_CI * seExact(sd, n);
      iv = [est - half, est + half, est];
      last = decide(iv[0], iv[1], threshold);
      if (stopDay === null && last === 'wydajemy') { stopDay = d; peekIv = iv; }
      if (d === DAYS_PER_WEEK) { week1 = last; w1Iv = iv; }
    }
    const extended = week1 === 'nierozstrz';
    out.push({ peek: stopDay !== null ? 'wydajemy' : last, stopDay, plan: extended ? last : week1, week1,
      peekIv: stopDay !== null ? peekIv : iv, planIv: extended ? iv : w1Iv });
  }
  return out;
}

/**
 * Wybór po danych (pułapka 1): przy prawdzie 0 sześć metryk (błąd każdej przeskalowany do błędu metryki głównej),
 * plan liczy tylko M1 z progiem 1,0; „po danych” bierze metrykę o najniższym oszacowaniu i ustawia próg tuż poniżej
 * jego wartości bezwzględnej — „wydajemy” zapada wtedy, gdy tylko górna granica tej metryki jest poniżej zera.
 */
export interface PickTest { ests: number[]; best: number; plan: DecisionId; picked: DecisionId }
export function simulatePicking(rng: Rng, se: number, sims: number): PickTest[] {
  const out: PickTest[] = [];
  for (let s = 0; s < sims; s++) {
    const ests = Array.from({ length: N_METRICS }, () => rng.normal(0, se));
    let best = 0;
    for (let k = 1; k < N_METRICS; k++) if (ests[k] < ests[best]) best = k;
    const half = Z_CI * se, e = ests[best];
    const picked = e < 0 ? decide(e - half, e + half, Math.abs(e) * 0.99) : 'brak';
    out.push({ ests, best, plan: decide(ests[0] - half, ests[0] + half, THRESHOLD), picked });
  }
  return out;
}

/** Typowy rozrzut częstości z symulacji: pierwiastek z (p × (1 − p) / liczba prób). */
export const freqSpread = (p: number, n: number): number => Math.sqrt((p * (1 - p)) / n);

/** Pułapka 3: przesunięcie oszacowania przez dryf w porównaniu przed/po. */
export const trendShift = (): number => TREND_PER_DAY * PEEK_DAYS;

/** Najmniejsza całkowita liczba graczy w grupie, przy której szerokość przedziału jest mniejsza od progu. */
export function minPlayersForWidth(sd: number, threshold: number): number {
  const bound = 2 * (2 * Z_CI * sd / threshold) ** 2;   // szerokość < próg ⇔ n > 2 × (2 × 1,96 × rozrzut / próg)²
  return Math.floor(bound) + 1;
}
