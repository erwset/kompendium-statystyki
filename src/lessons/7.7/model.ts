/**
 * Lekcja 7.7 — czyste obliczenia, bez sceny i tekstów.
 *
 * Kalkulator planu (liczebność, potrzebny błąd standardowy, najmniejszy wykrywalny efekt, moc) liczony z dzwonu,
 * mnożniki z normalQuantile. Od ziarna zależą tylko symulacje: 200 eksperymentów ze świata 7.1 (krok 7, piaskownica),
 * eksperymenty pułapki 1 i piloty pułapki 3.
 */
import { normalQuantile, normalSf } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, beforeAfterTruth, generateBeforeAfter, zoneFrameMs } from '../../world';

export const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
/** Zaokrąglenie liczebności w górę, odporne na szum zmiennoprzecinkowy. */
export const ceilN = (x: number): number => Math.ceil(x - 1e-9);

// ───────────────────────────── świat ─────────────────────────────

export const TRUTH = beforeAfterTruth({});
/** Średnia Areny przed wdrożeniem (20,05 ms). */
export const MEAN = round(TRUTH.meanBefore, 2);
/** Odchylenie sesji Areny — dokładna prawda (3,8791 ms); w zdaniach 3,88, we wzorach 3,879. */
export const SD = TRUTH.sdBefore;
/** Cel buildu 1.6: skrócenie o 2% średniej. */
export const GOAL_PCT = 2;
export const msOfPct = (pct: number): number => (pct / 100) * MEAN;
export const EFFECT = msOfPct(GOAL_PCT);
export const ALPHA = 0.05;
export const POWER = 0.8;
export const PER_DAY = 210;
export const WEEK = 7;
/** 7.1: 40 sesji na grupę i efekt 1,8 ms. */
export const N_71 = DEFAULT_BEFORE_AFTER.sessionsPerGroup;
export const EFFECT_71 = -DEFAULT_BEFORE_AFTER.buildEffectMs;
/** Liczba eksperymentów symulacji (krok 7, piaskownica, pułapka 3) i pułapki 1 (na świat). */
export const SIMS = 200;
export const TRAP1_SIMS = 100;

export const STEP_ORDER = ['odwrocone', 'odleglosc', 'blad', 'liczebnosc', 'polowa', 'mde', 'symulacja', 'jednostka', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const STREAM_SIM = 1;
export const STREAM_SANDBOX = 2;
export const STREAM_TRAP1 = 3;
export const STREAM_TRAP3 = 4;
/** Ziarno domyślne: symulacja kroku 7 daje odsetek alarmów blisko obiecanych 80% (kryterium 74–86% w teście). */
export const DEFAULT_SEED_7_7 = 2;

// ───────────────────────────── kalkulator z dzwonu ─────────────────────────────

export type Sides = 1 | 2;
export interface Plan { alpha: number; power: number; sides: Sides }
export const PLAN0: Plan = { alpha: ALPHA, power: POWER, sides: 2 };

/** Mnożnik progu: 1,96 przy 0,05 dwustronnie, 1,645 jednostronnie. */
export const zCrit = (p: Plan): number => normalQuantile(1 - p.alpha / p.sides);
/** Mnożnik mocy: 0,84 przy 80%. */
export const zPower = (p: Plan): number => normalQuantile(p.power);
export const multOf = (p: Plan): number => zCrit(p) + zPower(p);
/** Potrzebny błąd standardowy różnicy = efekt / (mnożnik progu + mnożnik mocy). */
export const seNeeded = (effect: number, p: Plan = PLAN0): number => effect / multOf(p);
/** Liczebność na grupę bez zaokrąglenia = 2 × mnożnik² × odchylenie² / efekt². */
export const nExact = (effect: number, sd: number, p: Plan = PLAN0): number => (2 * multOf(p) ** 2 * sd * sd) / (effect * effect);
export const nNeeded = (effect: number, sd: number, p: Plan = PLAN0): number => ceilN(nExact(effect, sd, p));
/** Najmniejszy wykrywalny efekt = mnożnik × odchylenie × √(2 / n). */
export const mdeOf = (sd: number, n: number, p: Plan = PLAN0): number => multOf(p) * sd * Math.sqrt(2 / n);
/** Moc testu z dzwonu (wzór z 7.3); jednostronnie liczy się tylko strona poprawy. */
export function powerOf(effect: number, sd: number, n: number, p: Plan = PLAN0): number {
  const shift = Math.abs(effect) / (sd * Math.sqrt(2 / n)), z = zCrit(p);
  return normalCdf(shift - z) + (p.sides === 2 ? normalCdf(-shift - z) : 0);
}
/** Odsetki: liczebność na grupę = mnożnik² × (p₁(1 − p₁) + p₂(1 − p₂)) / (p₁ − p₂)². */
export const varSum = (p1: number, p2: number): number => p1 * (1 - p1) + p2 * (1 - p2);
export const nPropExact = (p1: number, p2: number, p: Plan = PLAN0): number => (multOf(p) ** 2 * varSum(p1, p2)) / (p1 - p2) ** 2;
/** Odsetki: najmniejsza wykrywalna różnica (przybliżenie: obie grupy z rozrzutem odsetka „przed”). */
export const mdePropOf = (p1: number, n: number, p: Plan = PLAN0): number => multOf(p) * Math.sqrt((2 * p1 * (1 - p1)) / n);
/** Dni zbierania jednej grupy i pełne tygodnie. */
export const daysOf = (n: number, perDay: number = PER_DAY): number => n / perDay;
export const weeksOf = (n: number, perDay: number = PER_DAY): number => Math.ceil(n / (perDay * WEEK) - 1e-9);

// ───────────────────────────── pokazywane liczby ─────────────────────────────

/** Liczby rachunku zapisane w krokach (wynik liczony z pokazanych składników, zaokrąglany raz). */
export interface Shown {
  zc: number; zp: number; mult: number; k: number; sd: number; v: number;
  e: number; e2: number; se: number; raw: number; n: number; days: number;
}
export function shownPlan(effect: number, p: Plan = PLAN0, sd: number = SD): Shown {
  const zc = round(zCrit(p), 4), zp = round(zPower(p), 4), mult = round(zc + zp, 4);
  const k = round(2 * mult * mult, 3), sdS = round(sd, 3), v = round(sdS * sdS, 3);
  const e = round(effect, 5), e2 = round(e * e, 6);
  const raw = round((k * v) / e2, 2), n = nNeeded(effect, sd, p);
  return { zc, zp, mult, k, sd: sdS, v, e, e2, se: round(e / mult, 4), raw, n, days: round(n / PER_DAY, 1) };
}
/** Najmniejszy wykrywalny efekt z pokazanych składników: mnożnik × odchylenie × √(2 / n). */
export function shownMde(n: number, p: Plan = PLAN0, sd: number = SD): { mult: number; sd: number; root: number; mde: number } {
  const mult = round(multOf(p), 4), sdS = round(sd, 3), root = round(Math.sqrt(2 / n), 4);
  return { mult, sd: sdS, root, mde: round(mult * sdS * root, 2) };
}

// ───────────────────────────── symulacje ─────────────────────────────

/** Wynik jednego eksperymentu: skrócenie klatki (przed − po, ms), jego błąd standardowy z danych i miara testowa. */
export interface Experiment { diff: number; se: number; z: number }

/** Eksperyment ze świata 7.1: n + n sesji, build skraca klatkę o `effect`; rozrzut przeskalowany do `sd`. */
export function experiment(rng: Rng, n: number, effect: number, sd: number = SD): Experiment {
  // dane świata przeskalowane o k = sd / 3,88: efekt generujemy jako effect / k, żeby po przeskalowaniu wynosił dokładnie effect
  const k = sd / TRUTH.sdBefore;
  const d = generateBeforeAfter({ sessionsPerGroup: n, buildEffectMs: -effect / k }, rng);
  const x = d.frameMs;
  let sb = 0, sa = 0;
  for (let i = 0; i < n; i++) { sb += x[i]; sa += x[n + i]; }
  const mb = sb / n, ma = sa / n;
  let vb = 0, va = 0;
  for (let i = 0; i < n; i++) { vb += (x[i] - mb) ** 2; va += (x[n + i] - ma) ** 2; }
  const se = k * Math.sqrt(vb / (n - 1) / n + va / (n - 1) / n), diff = k * (mb - ma);
  return { diff, se, z: diff / se };
}

/**
 * Ten sam eksperyment co `experiment`, ale bez losowania każdej sesji osobno (krok 7: 2 × 1 469 sesji × 200 razy).
 * Świat 7.1 przy ustawieniach domyślnych to trzy klasy sprzętu (bez trendu i weekendu), w każdej poziom klasy
 * + dzwon szumu sesji. Losujemy więc: ile sesji grupy trafia do każdej klasy (z udziałów sprzętu), sumę szumu
 * w klasie (dzwon o odchyleniu szum × √liczba) i sumę kwadratów odchyleń od średniej klasy (szum² × chi-kwadrat
 * z liczba − 1 stopniami swobody). Z tego średnia i wariancja grupy — dokładnie te same rozkłady co sesja po sesji.
 */
const CELL_LEVELS = [0, 1, 2].map((h) => zoneFrameMs(DEFAULT_BEFORE_AFTER.zone, h as 0 | 1 | 2));
const CELL_SHARES = (() => {
  const s = DEFAULT_BEFORE_AFTER.hardwareShares, t = s[0] + s[1] + s[2];
  return [s[0] / t, s[1] / t, s[2] / t];
})();
/** Chi-kwadrat: suma kwadratów dzwonów dla małych stopni swobody, przybliżenie Wilsona–Hilferty'ego (błąd < 0,1%) dla dużych. */
function chiSquare(rng: Rng, df: number): number {
  if (df <= 0) return 0;
  if (df < 50) {
    let s = 0;
    for (let i = 0; i < df; i++) s += rng.normal() ** 2;
    return s;
  }
  const a = 2 / (9 * df);
  return df * (1 - a + rng.normal() * Math.sqrt(a)) ** 3;
}
function groupStats(rng: Rng, n: number, shift: number): { mean: number; ss: number } {
  const counts = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const u = rng.float();
    counts[u < CELL_SHARES[0] ? 0 : u < CELL_SHARES[0] + CELL_SHARES[1] ? 1 : 2]++;
  }
  const sd = DEFAULT_BEFORE_AFTER.sessionSdMs, means = [0, 0, 0];
  let total = 0, ss = 0;
  for (let h = 0; h < 3; h++) {
    const c = counts[h];
    if (c === 0) continue;
    means[h] = CELL_LEVELS[h] + shift + (sd * rng.normal()) / Math.sqrt(c);
    ss += sd * sd * chiSquare(rng, c - 1);
    total += c * means[h];
  }
  const mean = total / n;
  for (let h = 0; h < 3; h++) if (counts[h] > 0) ss += counts[h] * (means[h] - mean) ** 2;
  return { mean, ss };
}
export function experimentFast(rng: Rng, n: number, effect: number, sd: number = SD): Experiment {
  const k = sd / TRUTH.sdBefore;
  const b = groupStats(rng.fork(1), n, 0), a = groupStats(rng.fork(2), n, -effect / k);
  const se = k * Math.sqrt(b.ss / (n - 1) / n + a.ss / (n - 1) / n), diff = k * (b.mean - a.mean);
  return { diff, se, z: diff / se };
}

/** Odsetki: eksperyment z liczbą awarii w obu grupach; miara testowa z rozrzutem obu odsetków. */
export function experimentProp(rng: Rng, n: number, p1: number, p2: number): Experiment {
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) { if (rng.float() < p1) a++; if (rng.float() < p2) b++; }
  const q1 = a / n, q2 = b / n, se = Math.sqrt((q1 * (1 - q1) + q2 * (1 - q2)) / n);
  const diff = q1 - q2;
  return { diff, se, z: se > 0 ? diff / se : 0 };
}

/** Wartość p z dzwonu dla miary testowej. */
export const pOfZ = (z: number, sides: Sides = 2): number => (sides === 2 ? 2 * normalSf(Math.abs(z)) : normalSf(z));
export const detected = (z: number, p: Plan = PLAN0): boolean => pOfZ(z, p.sides) < p.alpha;

export interface SimState { zs: number[]; hits: number }
/** Seria eksperymentów (generator: stan co 3 eksperymenty — porcja akcji pokazu ok. 40 ms przy tysiącach sesji). */
export function* simulate(rng: Rng, count: number, once: (r: Rng) => Experiment, p: Plan = PLAN0): Generator<SimState, SimState, void> {
  const zs: number[] = [];
  let hits = 0;
  for (let i = 0; i < count; i++) {
    const z = once(rng.fork(i)).z;
    zs.push(z);
    if (detected(z, p)) hits++;
    if ((i + 1) % 3 === 0 && i + 1 < count) yield { zs: [...zs], hits };
  }
  return { zs, hits };
}
export function simulateAll(rng: Rng, count: number, once: (r: Rng) => Experiment, p: Plan = PLAN0): SimState {
  const it = simulate(rng, count, once, p);
  let s = it.next();
  while (!s.done) s = it.next();
  return s.value;
}

/** Krok 7: 200 eksperymentów przy planowanej liczebności i efekcie 2% (pamięć podręczna po ziarnie). */
const simCache = new Map<number, SimState>();
export function planSimulation(seed: number, rng: () => Rng): SimState {
  const hit = simCache.get(seed);
  if (hit) return hit;
  const n = nNeeded(EFFECT, SD);
  const res = simulateAll(rng(), SIMS, (r) => experimentFast(r, n, EFFECT));
  if (simCache.size > 50) simCache.clear();
  simCache.set(seed, res);
  return res;
}

// ───────────────────────────── pułapki ─────────────────────────────

/** „Moc po fakcie”: moc policzona tak, jakby zaobserwowana miara testowa była prawdziwym przesunięciem. */
export const postHocPower = (z: number, p: Plan = PLAN0): number => {
  const c = zCrit(p);
  return normalCdf(Math.abs(z) - c) + normalCdf(-Math.abs(z) - c);
};
export const postHocFromP = (pv: number, p: Plan = PLAN0): number => postHocPower(normalQuantile(1 - pv / 2), p);

/** Pułapka 2: 30 + 30 sesji z próbkami czasu klatki (ok. 50 000 próbek). */
export const TRAP2_SESSIONS = 30;
export const TRAP2_SAMPLES_PER_SESSION = 833;
export const TRAP2_TRUTH = beforeAfterTruth({ sessionsPerGroup: TRAP2_SESSIONS, samplesPerSession: TRAP2_SAMPLES_PER_SESSION });
export const TRAP2_SAMPLES = 2 * TRAP2_SESSIONS * TRAP2_SAMPLES_PER_SESSION;
/** Rozrzut pojedynczej próbki = √(odchylenie sesji² + szum próbki²). */
export const SAMPLE_SD = Math.sqrt(SD ** 2 + DEFAULT_BEFORE_AFTER.sampleSdMs ** 2);
export const TRAP2_DEFF = TRAP2_TRUTH.samples!.designEffect;
export const TRAP2_SHARE = TRAP2_TRUTH.samples!.betweenSessionShare;

/** Pułapka 3: piloty po 40 + 40 sesji przy prawdziwym efekcie 2%. */
export interface Pilot { diff: number; significant: boolean }
export function pilots(rng: Rng, count: number = SIMS): Pilot[] {
  return Array.from({ length: count }, (_, i) => {
    const e = experiment(rng.fork(i), N_71, EFFECT);
    // „istotny” = alarm w stronę poprawy: takie piloty idą dalej do planu
    return { diff: e.diff, significant: detected(e.z) && e.diff > 0 };
  });
}
