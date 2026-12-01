// 13.1 Od pytania do metryki — model lokalny: Arena, 14 + 14 dni, 2 000 + 2 000 sesji, build 1.5 → 1.6.
import { samplePoisson } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { DEFAULT_BEFORE_AFTER, HARDWARE_SHARES, durationsFromZ, meanDuration, zeroEventShare, zoneFrameMs } from '../../world';

export const N_SESSIONS = 2000;
export const DAYS = 14;
export const CUT_MS = 50; // przycięcie = klatka dłuższa niż 50 ms (12.8)
export const SHORT_WINDOW = 3; // krok 6: dni po wdrożeniu w zbyt krótkim oknie (pn–śr)
export const BOT_SHARE = 0.04; // krok 6: tyle sesji botów zostałoby bez filtra
export const DUR_SIGMA = DEFAULT_BEFORE_AFTER.durationSigma; // losowe długości sesji (piaskownica)
export const FRAME_NOISE_SD = 0.05; // szum czasu klatki sesji (skala logarytmiczna)
export const STREAM_DATA = 1;
export const DEFAULT_SEED_131 = 190; // dane blisko wartości oczekiwanych (przeszukane ziarna 1–300)

/** Klasy sprzętu: 0 słaby, 1 średni, 2 mocny. */
export const FRAME_BEFORE = [0, 1, 2].map((k) => zoneFrameMs('arena', k as 0 | 1 | 2)); // 25 / 20 / 16 ms
export const RATE_BEFORE = [2, 1, 0.5]; // przycięcia na godzinę gry
export const RATE_AFTER_OTHER = [1, 0.5]; // średni, mocny po 1.6 (bez zmian)
export const DUR_BEFORE = 20; // min, każda klasa
export const DUR_AFTER_OTHER = 20;

export interface Config {
  weakShare: number; // udział sesji słabego sprzętu (0…1)
  rateWeakAfter: number; // przycięcia na godzinę, słaby, po
  durWeakAfter: number; // min, słaby, po
  improveWeak: number; // ms szybciej, słaby
  improveOther: number; // ms szybciej, średni i mocny
  randomDur: boolean;
}
export const DEFAULT_CONFIG: Config = { weakShare: HARDWARE_SHARES[0], rateWeakAfter: 6, durWeakAfter: 12, improveWeak: 1, improveOther: 2, randomDur: false };

export type Period = 'przed' | 'po';
export interface PeriodSpec { shares: number[]; frameMs: number[]; ratePerH: number[]; durMin: number[] }

export function sharesOf(weak: number): number[] {
  const rest = HARDWARE_SHARES[1] + HARDWARE_SHARES[2];
  return [weak, ((1 - weak) * HARDWARE_SHARES[1]) / rest, ((1 - weak) * HARDWARE_SHARES[2]) / rest];
}

export function periodSpec(cfg: Config, p: Period): PeriodSpec {
  const shares = sharesOf(cfg.weakShare);
  if (p === 'przed') return { shares, frameMs: [...FRAME_BEFORE], ratePerH: [...RATE_BEFORE], durMin: [DUR_BEFORE, DUR_BEFORE, DUR_BEFORE] };
  return {
    shares,
    frameMs: [FRAME_BEFORE[0] - cfg.improveWeak, FRAME_BEFORE[1] - cfg.improveOther, FRAME_BEFORE[2] - cfg.improveOther],
    ratePerH: [cfg.rateWeakAfter, ...RATE_AFTER_OTHER],
    durMin: [cfg.durWeakAfter, DUR_AFTER_OTHER, DUR_AFTER_OTHER],
  };
}

export const METRIC_IDS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'] as const;
export type MetricId = (typeof METRIC_IDS)[number];
export type Metrics = Record<MetricId, number> & { weakTime: number };

/** Wartości oczekiwane (bez losowania). Przy losowych długościach: średnia długość i szansa zera przycięć po rozkładzie. */
export function truthOf(spec: PeriodSpec, randomDur: boolean): Metrics {
  const s = spec.shares;
  const d = spec.durMin.map((m) => (randomDur ? meanDuration(m, DUR_SIGMA) : m));
  const pCut = spec.durMin.map((m, k) => (randomDur ? 1 - zeroEventShare(m, DUR_SIGMA, spec.ratePerH[k] / 60) : 1 - Math.exp((-spec.ratePerH[k] * m) / 60)));
  let time = 0, frames = 0, m2 = 0, m3 = 0, cuts = 0;
  for (let k = 0; k < 3; k++) {
    time += s[k] * d[k];
    frames += (s[k] * d[k]) / spec.frameMs[k];
    m2 += s[k] * spec.frameMs[k];
    m3 += s[k] * pCut[k];
    cuts += (s[k] * spec.ratePerH[k] * d[k]) / 60;
  }
  return { m1: time / frames, m2, m3, m4: cuts, m5: (cuts * 60) / time, m6: spec.ratePerH[0], weakTime: (s[0] * d[0]) / time };
}

/** Zsumowane dane jednego okresu (tylko liczby całkowite albo z dwoma miejscami — sumy są dokładne). */
export interface Summary {
  n: number; nWeak: number; minutes: number; frames: number; sumFrameMs: number; withCut: number; cuts: number;
  weakMinutes: number; weakCuts: number; weakSessionsWithCut: number; classMinutes: number[];
}

export function classCounts(shares: readonly number[], n: number = N_SESSIONS): number[] {
  const weak = Math.round(shares[0] * n), mid = Math.round(shares[1] * n);
  return [weak, mid, n - weak - mid];
}

const round2 = (x: number): number => Math.round(x * 100) / 100;

/** Losuje sesje okresu: czas klatki sesji (szum), długość (stała albo z długim ogonem), przycięcia z Poissona. */
export function drawPeriod(spec: PeriodSpec, randomDur: boolean, rng: Rng): Summary {
  const rF = rng.fork(), rD = rng.fork(), rC = rng.fork();
  const counts = classCounts(spec.shares);
  const out: Summary = { n: 0, nWeak: counts[0], minutes: 0, frames: 0, sumFrameMs: 0, withCut: 0, cuts: 0, weakMinutes: 0, weakCuts: 0, weakSessionsWithCut: 0, classMinutes: [0, 0, 0] };
  for (let k = 0; k < 3; k++) {
    const z = Array.from({ length: counts[k] }, () => rD.normal());
    const durs = randomDur ? Array.from(durationsFromZ(z, spec.durMin[k], DUR_SIGMA)) : z.map(() => spec.durMin[k]);
    for (const d of durs) {
      const f = round2(spec.frameMs[k] * Math.exp(FRAME_NOISE_SD * rF.normal()));
      const c = samplePoisson(rC, (spec.ratePerH[k] * d) / 60);
      out.n++;
      out.minutes += d;
      out.classMinutes[k] += d;
      out.frames += Math.round((d * 60000) / f);
      out.sumFrameMs += f;
      out.cuts += c;
      if (c > 0) out.withCut++;
      if (k === 0) { out.weakMinutes += d; out.weakCuts += c; if (c > 0) out.weakSessionsWithCut++; }
    }
  }
  out.sumFrameMs = round2(out.sumFrameMs);
  return out;
}

export function metricsOf(s: Summary): Metrics {
  return {
    m1: (s.minutes * 60000) / s.frames, m2: s.sumFrameMs / s.n, m3: s.withCut / s.n, m4: s.cuts / s.n,
    m5: (s.cuts * 60) / s.minutes, m6: s.weakMinutes > 0 ? (s.weakCuts * 60) / s.weakMinutes : 0, weakTime: s.weakMinutes / s.minutes,
  };
}

export interface Pair { przed: Summary; po: Summary }
export function drawPair(cfg: Config, rng: Rng): Pair {
  return { przed: drawPeriod(periodSpec(cfg, 'przed'), cfg.randomDur, rng.fork()), po: drawPeriod(periodSpec(cfg, 'po'), cfg.randomDur, rng.fork()) };
}
export const truthPair = (cfg: Config): { przed: Metrics; po: Metrics } => ({ przed: truthOf(periodSpec(cfg, 'przed'), cfg.randomDur), po: truthOf(periodSpec(cfg, 'po'), cfg.randomDur) });

/** Stosunek po / przed (0 / 0 → 1, bez dzielenia przez zero). */
export const ratioOf = (before: number, after: number): number => (before > 0 ? after / before : after > 0 ? Infinity : 1);

/** Ile miejsc po przecinku pokazuje każda metryka (m3 — ułamek; na ekranie procent z jednym miejscem). */
export const METRIC_DIGITS: Record<MetricId, number> = { m1: 2, m2: 2, m3: 3, m4: 3, m5: 2, m6: 2 };
const roundTo = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
/** Wartość tak, jak ją widać na ekranie (zaokrąglona) — z niej liczymy pokazane ilorazy. */
export const shownOf = (id: MetricId, x: number): number => roundTo(x, METRIC_DIGITS[id]);
export const RATIO_DIGITS = 2;
export const shownRatio = (id: MetricId, before: number, after: number): number => roundTo(ratioOf(shownOf(id, before), shownOf(id, after)), RATIO_DIGITS);

/** Ile metryk mówi „lepiej” (spadek o ponad 5%), a ile „gorzej” (wzrost o ponad 5%) — wszystkie: mniej = lepiej. */
export const THRESHOLD = 0.05;
export function verdictCounts(before: Metrics, after: Metrics): { better: MetricId[]; worse: MetricId[]; same: MetricId[] } {
  const better: MetricId[] = [], worse: MetricId[] = [], same: MetricId[] = [];
  for (const id of METRIC_IDS) {
    const r = shownRatio(id, before[id], after[id]);
    (r < 1 - THRESHOLD ? better : r > 1 + THRESHOLD ? worse : same).push(id);
  }
  return { better, worse, same };
}

// ─── kotwice bez losowania (ustawienia domyślne) ───
export const TRUTH = truthPair(DEFAULT_CONFIG);
export const WEAK_PER_SESSION = { przed: (RATE_BEFORE[0] * DUR_BEFORE) / 60, po: (DEFAULT_CONFIG.rateWeakAfter * DEFAULT_CONFIG.durWeakAfter) / 60 };
export const PER_SESSION_RATIO = WEAK_PER_SESSION.po / WEAK_PER_SESSION.przed; // 1,8
export const RATE_RATIO = DEFAULT_CONFIG.rateWeakAfter / RATE_BEFORE[0]; // 3
/** M1 po przy niezmienionej długości sesji słabego sprzętu (krok 4, pułapka 2): 17,59 ms. */
export const M1_CONST_DUR = truthOf(periodSpec({ ...DEFAULT_CONFIG, durWeakAfter: DUR_BEFORE }, 'po'), false).m1;
/** Długość sesji słabego sprzętu po, przy której przycięcia na sesję się nie zmieniają (6,7 min). */
export const breakEvenDur = (rate: number): number => (RATE_BEFORE[0] * DUR_BEFORE) / rate;

/** Predykcja „ile razy”: trafione ±0,1, blisko ±0,3; nazwana pomyłka (stosunek temp) zawsze „daleko”. */
export function ratioVerdict(guess: number, truth: number, mistake: number = RATE_RATIO): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - truth);
  if (d <= 0.1 + 1e-9) return 'trafione';
  if (Math.abs(guess - mistake) < d) return 'daleko';
  return d <= 0.3 + 1e-9 ? 'blisko' : 'daleko';
}

export const STEP_ORDER = ['tablica', 'decyzja', 'co', 'na-czym', 'mianownik', 'okno', 'karta', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
