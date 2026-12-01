/**
 * Lekcja 7.11 — model: światy bez efektu łamiące po jednym założeniu i seria 100 eksperymentów.
 *
 * Test w krokach, piaskownicy i pułapkach to „test z dzwonu” z 7.3 (różnica średnich / błąd standardowy
 * różnicy, alarm przy |miara| > 1,96): w wersji z jednym wspólnym odchyleniem to skrót tasowania z 7.1
 * (offline: te same odsetki z dokładnością do szumu), w wersji z osobnymi błędami — lekarstwo z kroku 4.
 */
import type { Env } from '../../engine/types';
import { normalQuantileUpper, normalSf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { beforeAfterTruth, generateBeforeAfter, generateSeries } from '../../world';

export const ALPHA = 0.05;
export const CRIT = normalQuantileUpper(ALPHA / 2);
export const EXPERIMENTS = 100;
export const DEFAULT_SEED_X = 162;

/** Prawda Areny (7.1, bez efektu): średnia i odchylenie sesji, szum próbki i udział rozrzutu między sesjami. */
const TRUTH = beforeAfterTruth({ buildEffectMs: 0, samplesPerSession: 10, sessionsPerGroup: 20 });
/** Prawda bez próbek: rozrzut sesji Areny (3,88 ms, jak w 7.7 i 7.10). TRUTH.sdBefore to rozrzut średnich z 10 próbek (4,08 ms). */
const TRUTH_S = beforeAfterTruth({ buildEffectMs: 0 });
export const ARENA_MEAN = TRUTH_S.meanBefore;
export const SESSION_SD = TRUTH_S.sdBefore;
export const SAMPLE_SD = 4;
/** Korelacja próbek w sesji = rozrzut między sesjami² / (rozrzut między sesjami² + szum próbki²). */
export const ICC = TRUTH.samples!.betweenSessionShare;
/** Korelacja pokazywana w tekstach (dwa miejsca) i rachunki z niej — z pokazanej liczby. */
export const ICC_SHOWN = Math.round(ICC * 100) / 100;
export const deff = (samples: number, icc: number = ICC_SHOWN): number => 1 + (samples - 1) * icc;

/** Ustawienia kroków (liczby ze specyfikacji). */
export const BASE_N = 40;
export const PROBKI = { sessions: 20, samples: 10 } as const;
export const SZEREG = { minutes: 60, phi: 0.8, noiseSd: 1 } as const;
export const ROZRZUTY = { big: 80, small: 20, equal: 50, ratio: 3 } as const;
export const KSZTALT = { n: 20, median: 12, sigma: 0.9, powerN: 40, shrink: 0.2 } as const;
/** Efekt w światach „z efektem” piaskownicy: build z 7.1 (ms) albo skrócenie sesji. */
export const BUILD_EFFECT_MS = -1.8;

export type Violation = 'wzorzec' | 'probki' | 'szereg' | 'rozrzuty' | 'ksztalt';
export type TestKind = 'wspolny' | 'osobny' | 'srednie' | 'logi';

export interface Scenario {
  v: Violation;
  /** Sesji na grupę (wzorzec, próbki, kształt); w rozrzutach — średnio na grupę (razem 2 × tyle). */
  sessions: number;
  samples: number;
  icc: number;
  phi: number;
  sdRatio: number;
  /** Stosunek liczebności przed : po (4 = 80 : 20). */
  sizeRatio: number;
  sigma: number;
  effect: boolean;
}

export const SCN: Record<'wzorzec' | 'probki' | 'szereg' | 'r80' | 'r20' | 'r50' | 'ksztalt' | 'moc', Scenario> = (() => {
  const b: Scenario = { v: 'wzorzec', sessions: BASE_N, samples: PROBKI.samples, icc: ICC_SHOWN, phi: SZEREG.phi, sdRatio: ROZRZUTY.ratio, sizeRatio: 1, sigma: KSZTALT.sigma, effect: false };
  const half = ROZRZUTY.equal;
  return {
    wzorzec: b,
    probki: { ...b, v: 'probki', sessions: PROBKI.sessions },
    szereg: { ...b, v: 'szereg', sessions: SZEREG.minutes },
    r80: { ...b, v: 'rozrzuty', sessions: half, sizeRatio: ROZRZUTY.big / ROZRZUTY.small },
    r20: { ...b, v: 'rozrzuty', sessions: half, sizeRatio: ROZRZUTY.small / ROZRZUTY.big },
    r50: { ...b, v: 'rozrzuty', sessions: half, sizeRatio: 1 },
    ksztalt: { ...b, v: 'ksztalt', sessions: KSZTALT.n },
    moc: { ...b, v: 'ksztalt', sessions: KSZTALT.powerN, effect: true },
  };
})();

/** Liczebności grup [przed, po]. */
export function groupSizes(s: Scenario): [number, number] {
  if (s.v === 'szereg') return [SZEREG.minutes, SZEREG.minutes];
  if (s.v !== 'rozrzuty') return [s.sessions, s.sessions];
  const before = Math.round((2 * s.sessions * s.sizeRatio) / (1 + s.sizeRatio));
  return [before, 2 * s.sessions - before];
}

/** Dane jednego eksperymentu: wartości widziane przez test; m = próbek na sesję (1 = jedna wartość na jednostkę). */
export interface World {
  before: Float64Array;
  after: Float64Array;
  m: number;
}

const sampleSdFor = (icc: number): number => SESSION_SD * Math.sqrt((1 - icc) / icc);

/** Jeden świat. Bez efektu każdy alarm jest fałszywy. */
export function drawWorld(s: Scenario, rng: Rng): World {
  const eff = s.effect ? BUILD_EFFECT_MS : 0;
  switch (s.v) {
    case 'wzorzec': {
      const d = generateBeforeAfter({ sessionsPerGroup: s.sessions, buildEffectMs: eff }, rng);
      return { before: d.frameMs.slice(0, s.sessions), after: d.frameMs.slice(s.sessions), m: 1 };
    }
    case 'probki': {
      if (s.icc <= 0) {
        // korelacja 0: każda próbka z innej sesji — wartości niezależne
        const k = s.sessions * s.samples;
        const d = generateBeforeAfter({ sessionsPerGroup: k, buildEffectMs: eff }, rng);
        return { before: d.frameMs.slice(0, k), after: d.frameMs.slice(k), m: s.samples };
      }
      const d = generateBeforeAfter({ sessionsPerGroup: s.sessions, buildEffectMs: eff, samplesPerSession: s.samples, sampleSdMs: sampleSdFor(s.icc) }, rng);
      const k = s.sessions * s.samples;
      return { before: d.samples.slice(0, k), after: d.samples.slice(k), m: s.samples };
    }
    case 'szereg': {
      const n = SZEREG.minutes;
      const sr = generateSeries({ points: 2 * n, weeklyAmplitude: 0, dailyAmplitude: 0, level: ARENA_MEAN, noiseSd: SZEREG.noiseSd, noiseAutocorrelation: s.phi, stepAt: s.effect ? n : null, stepSize: eff }, rng);
      return { before: sr.value.slice(0, n), after: sr.value.slice(n), m: 1 };
    }
    case 'rozrzuty': {
      const [nb, na] = groupSizes(s);
      const d = generateBeforeAfter({ sessionsPerGroup: Math.max(nb, na), buildEffectMs: 0 }, rng);
      const per = d.perGroup;
      const before = d.frameMs.slice(0, nb);
      const after = new Float64Array(na);
      // „po”: odchylenia sesji od średniej Areny rozciągnięte sdRatio razy (średnia bez zmian)
      for (let i = 0; i < na; i++) after[i] = ARENA_MEAN + eff + s.sdRatio * (d.frameMs[per + i] - ARENA_MEAN);
      return { before, after, m: 1 };
    }
    case 'ksztalt': {
      const d = generateBeforeAfter({ sessionsPerGroup: s.sessions, durationMedianMin: KSZTALT.median, durationSigma: s.sigma }, rng);
      const after = d.durationMin.slice(s.sessions);
      if (s.effect) for (let i = 0; i < after.length; i++) after[i] *= 1 - KSZTALT.shrink;
      return { before: d.durationMin.slice(0, s.sessions), after, m: 1 };
    }
  }
}

function meanVar(xs: ArrayLike<number>): [number, number] {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  m /= xs.length;
  let v = 0;
  for (let i = 0; i < xs.length; i++) v += (xs[i] - m) ** 2;
  return [m, xs.length > 1 ? v / (xs.length - 1) : 0];
}

function sessionMeans(xs: Float64Array, m: number): Float64Array {
  if (m <= 1) return xs;
  const out = new Float64Array(xs.length / m);
  for (let i = 0; i < out.length; i++) {
    let t = 0;
    for (let j = 0; j < m; j++) t += xs[i * m + j];
    out[i] = t / m;
  }
  return out;
}

/** Czy test potrafi zadziałać na tych danych (logarytm wymaga wartości dodatnich). */
export const logsPossible = (w: World): boolean => w.before.every((x) => x > 0) && w.after.every((x) => x > 0);

/** Miara testowa = różnica średnich / błąd standardowy różnicy. */
export function zOf(w: World, test: TestKind): number {
  let a = w.before;
  let b = w.after;
  if (test === 'srednie') {
    a = sessionMeans(a, w.m);
    b = sessionMeans(b, w.m);
  } else if (test === 'logi' && logsPossible(w)) {
    a = a.map(Math.log);
    b = b.map(Math.log);
  }
  const [ma, va] = meanVar(a);
  const [mb, vb] = meanVar(b);
  const na = a.length;
  const nb = b.length;
  const se = test === 'osobny' ? Math.sqrt(va / na + vb / nb) : Math.sqrt((((na - 1) * va + (nb - 1) * vb) / (na + nb - 2)) * (1 / na + 1 / nb));
  return se > 0 ? (mb - ma) / se : 0;
}

export const isAlarm = (w: World, test: TestKind): boolean => Math.abs(zOf(w, test)) > CRIT;

export type Alarms = readonly boolean[];

/** Seria eksperymentów porcjami (dla akcji); eksperyment k ma własny strumień rng.fork(k). */
export function* batchGen(s: Scenario, tests: readonly TestKind[], rng: Rng, count = EXPERIMENTS, chunk = 10): Generator<Alarms[], Alarms[], void> {
  const out: boolean[][] = tests.map(() => []);
  for (let k = 0; k < count; k++) {
    const w = drawWorld(s, rng.fork(k));
    tests.forEach((t, i) => out[i].push(isAlarm(w, t)));
    if ((k + 1) % chunk === 0 && k + 1 < count) yield out.map((a) => a.slice());
  }
  return out;
}

export function runBatch(s: Scenario, tests: readonly TestKind[], rng: Rng, count = EXPERIMENTS): Alarms[] {
  const g = batchGen(s, tests, rng, count);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

export const countAlarms = (a: Alarms): number => a.filter(Boolean).length;

/** Strumienie losowości: jeden na układ, wspólny dla kroków, piaskownicy i zadań. */
export const STREAM: Record<keyof typeof SCN | 'p8x50', number> = { wzorzec: 11, probki: 12, szereg: 13, r80: 14, r20: 15, r50: 16, ksztalt: 17, moc: 18, p8x50: 19 };
export const streamOf = (s: Scenario): number =>
  s.v === 'rozrzuty' ? (s.sizeRatio > 1 ? STREAM.r80 : s.sizeRatio < 1 ? STREAM.r20 : STREAM.r50) : s.v === 'ksztalt' && s.effect ? STREAM.moc : STREAM[s.v];

export const firstWorld = (s: Scenario, env: Env): World => drawWorld(s, env.rng(streamOf(s)).fork(0));

/**
 * Pułapka 3: rzeczywisty odsetek fałszywych alarmów testu z jednym wspólnym odchyleniem (przybliżenie dzwonem,
 * bez losowania): różnica ma prawdziwy błąd sd1²/n1 + sd2²/n2, a test dzieli ją przez błąd ze wspólnego odchylenia.
 */
export function pooledRateApprox(nBefore: number, nAfter: number, sdRatio: number): number {
  const v1 = 1;
  const v2 = sdRatio * sdRatio;
  const trueSe = Math.sqrt(v1 / nBefore + v2 / nAfter);
  const pooledVar = ((nBefore - 1) * v1 + (nAfter - 1) * v2) / (nBefore + nAfter - 2);
  const testSe = Math.sqrt(pooledVar * (1 / nBefore + 1 / nAfter));
  return 2 * normalSf((CRIT * testSe) / trueSe);
}

export const MAP_TOTAL = 100;
export const MAP_SIZE_RATIOS = [0.25, 0.5, 1, 2, 4] as const;
export const MAP_SD_RATIOS = [1, 2, 3, 4, 5] as const;
export const mapSizes = (r: number): [number, number] => {
  const b = Math.round((MAP_TOTAL * r) / (1 + r));
  return [b, MAP_TOTAL - b];
};

/** Ocena predykcji „ile alarmów na 100”: nazwana pomyłka (nie więcej niż `naive`) zawsze „daleko”. */
export function alarmVerdict(guess: number, truth: number, naive: number, hit: number): 'trafione' | 'blisko' | 'daleko' {
  if (guess <= naive) return 'daleko';
  const d = Math.abs(guess - truth);
  if (d <= hit) return 'trafione';
  return d <= 2 * hit ? 'blisko' : 'daleko';
}

/** Kotwice z symulacji offline (20 000 światów, numpy; test z dzwonu) — liczby bez losowania lekcji. */
export const ANCHOR = {
  probki: 0.4,
  p8x50: 0.7,
  p40x5: 0.26,
  szereg: 0.52,
  r80: 0.26,
  r20: 0.002,
  osobnyLo: 0.05,
  osobnyHi: 0.07,
  ksztalt: 0.05,
  mocSrednie: 0.15,
  mocLogi: 0.2,
} as const;

export const rateOf = (a: Alarms): number => (a.length ? countAlarms(a) / a.length : 0);
