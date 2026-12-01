/**
 * Lekcja 7.10 — podglądanie wyników. Czyste obliczenia, bez tekstów.
 *
 * Świat: Arena z 7.1, build nic nie zmienia. „Przed”: 800 sesji zebranych z góry, „po”: 40 sesji dziennie.
 * Test każdego dnia: z dzwonu, z odchyleniem sesji znanym z 800 sesji „przed” (3,88 ms):
 *   miara testowa (dzień d) = (średnia „po” do dnia d − średnia „przed”) / błąd standardowy różnicy (dzień d)
 *   błąd standardowy różnicy (dzień d) = odchylenie × pierwiastek z (1 / sesje przed + 1 / sesje po do dnia d)
 * Tysiące światów po 20 dni byłyby za drogie sesja po sesji, więc losujemy od razu średnie: średnia 800 sesji
 * „przed” i średnia 40 sesji każdego dnia — z dzwonu wokół prawdziwej średniej Areny (średnia z 40 sesji ma już
 * kształt dzwonu, 6.3).
 */
import type { Env } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { beforeAfterTruth } from '../../world';

const TRUTH = beforeAfterTruth({ buildEffectMs: 0 });
/** Prawdziwa średnia czasu klatki w Arenie (20,05 ms). */
export const MEAN_MS = TRUTH.meanBefore;
/** Odchylenie sesji (3,88 ms), zaokrąglone tak, jak pokazuje je lekcja — tą liczbą liczymy błąd standardowy. */
export const SD_MS = Math.round(TRUTH.sdBefore * 100) / 100;

export const N_BEFORE = 800;
export const PER_DAY = 40;
export const DAYS = 20;
export const ALPHA = 0.05;
export const WORLDS = 200;
export const LOOK_PLANS = [1, 2, 5, 10, 20] as const;
/** Bonferroni na 20 spojrzeń: 0,05 / 20. */
export const BONF = ALPHA / DAYS;

/**
 * Stała granica sekwencyjna dla 20 codziennych spojrzeń: p < SEQ_BOUND przy każdym spojrzeniu daje łącznie 5%.
 * Offline (Python, 2 000 000 światów tego samego układu): 95. percentyl największej |miary testowej| z 20 dni
 * = 2,6085, czyli p = 0,00909. Zaokrąglone do czterech miejsc.
 */
export const SEQ_BOUND = 0.0091;

/** Kotwice offline (2 000 000 światów, ten sam układ i ten sam test). */
export const OFFLINE = {
  worlds: 2_000_000,
  /** odsetek fałszywych alarmów przy 1, 2, 5, 10, 20 spojrzeniach (zgodnie z LOOK_PLANS) */
  rates: [0.05, 0.077, 0.124, 0.168, 0.215],
  /** odsetek światów z PIERWSZYM alarmem w dniu 1, 2, 3 (codzienne spojrzenia) */
  firstDays: [0.05, 0.032, 0.023],
  /** stała granica SEQ_BOUND przy 20 spojrzeniach */
  seq: 0.05,
  /** Bonferroni 0,0025 przy 20 spojrzeniach */
  bonf: 0.016,
  /** pułapka 1: p < 0,01 już w którymś z dni 1–3 */
  early: 0.023,
  /** pułapka 2: spojrzenia w dniach 20, 25, 30, 35, 40 */
  extend: 0.089,
  /** zadanie 2: alarm dopiero po dwóch kolejnych dniach z p < 0,05 */
  twoInRow: 0.13,
  /** zadanie 2: spojrzenia w dniach 7, 14, 20 */
  weekly: 0.095,
  /** układ klasyczny (obie grupy rosną po równo): 10, 20, 50, 100 spojrzeń */
  classic: [
    [10, 0.193],
    [20, 0.247],
    [50, 0.321],
    [100, 0.373],
  ] as const,
};

export const EARLY_DAYS = 3;
export const EARLY_P = 0.01;
export const EXT_STEP = 5;
export const EXT_MAX = 40;
/** Dni spojrzeń w pułapce 2 (przedłużanie): 20, 25, 30, 35, 40. */
export const EXT_DAYS = Array.from({ length: (EXT_MAX - DAYS) / EXT_STEP + 1 }, (_, i) => DAYS + i * EXT_STEP);

export const STREAM_WORLDS = 1;
export const STREAM_TASK = 2;

export interface WorldCfg {
  nBefore: number;
  perDay: number;
  days: number;
  /** Prawdziwe skrócenie klatki przez build (ms); 0 = świat bez efektu. */
  effect: number;
}
export const BASE_CFG: WorldCfg = { nBefore: N_BEFORE, perDay: PER_DAY, days: DAYS, effect: 0 };

export interface World {
  /** średnia sesji „przed” (ms) */
  before: number;
  /** średnia sesji „po” zebranych w danym dniu (ms), dzień 1…days */
  dayMeans: number[];
  /** średnia „po” do danego dnia włącznie */
  afterMeans: number[];
  /** błąd standardowy różnicy w danym dniu */
  se: number[];
  /** miara testowa w danym dniu */
  z: number[];
  /** wartość p (dwustronna) w danym dniu */
  p: number[];
}

export const pTwoSided = (z: number): number => 2 * normalSf(Math.abs(z));
export const seDiff = (nBefore: number, nAfter: number): number => SD_MS * Math.sqrt(1 / nBefore + 1 / nAfter);

export function drawWorld(rng: Rng, cfg: WorldCfg): World {
  const before = MEAN_MS + (SD_MS / Math.sqrt(cfg.nBefore)) * rng.normal();
  const dayMeans: number[] = [], afterMeans: number[] = [], se: number[] = [], z: number[] = [], p: number[] = [];
  let sum = 0;
  for (let d = 1; d <= cfg.days; d++) {
    const m = MEAN_MS - cfg.effect + (SD_MS / Math.sqrt(cfg.perDay)) * rng.normal();
    dayMeans.push(m);
    sum += m;
    const a = sum / d, s = seDiff(cfg.nBefore, cfg.perDay * d), zz = (a - before) / s;
    afterMeans.push(a);
    se.push(s);
    z.push(zz);
    p.push(pTwoSided(zz));
  }
  return { before, dayMeans, afterMeans, se, z, p };
}

/** Światy z jednego strumienia: każdy z własnego generatora potomnego, więc pierwsze k światów nie zależy od liczby wszystkich. */
export function drawWorlds(rng: Rng, cfg: WorldCfg, count: number): World[] {
  return Array.from({ length: count }, () => drawWorld(rng.fork(), cfg));
}
export const stepWorlds = (env: Env): World[] => drawWorlds(env.rng(STREAM_WORLDS), BASE_CFG, WORLDS);

/** Dni spojrzeń przy k spojrzeniach rozłożonych równo na `days` dni (k dzieli days): 5 → 4, 8, 12, 16, 20. */
export function lookDays(k: number, days: number = DAYS): number[] {
  return Array.from({ length: k }, (_, i) => Math.round(((i + 1) * days) / k));
}
export const ALL_DAYS = lookDays(DAYS);

/** Dzień pierwszego alarmu (p < próg w którymś z dni spojrzeń) albo 0, gdy alarmu nie ma. */
export function firstAlarm(w: World, days: readonly number[], threshold: number): number {
  for (const d of days) if (w.p[d - 1] < threshold) return d;
  return 0;
}
export const countAlarms = (ws: readonly World[], days: readonly number[], threshold: number): number =>
  ws.reduce((c, w) => c + (firstAlarm(w, days, threshold) > 0 ? 1 : 0), 0);

/** Ile światów ma PIERWSZY alarm w każdym dniu 1…days (codzienne spojrzenia, próg 0,05). */
export function firstAlarmHistogram(ws: readonly World[], days: number = DAYS): number[] {
  const h = new Array<number>(days).fill(0);
  const all = lookDays(days, days);
  for (const w of ws) {
    const d = firstAlarm(w, all, ALPHA);
    if (d > 0) h[d - 1]++;
  }
  return h;
}

/** Pułapka 1: p < 0,01 już w którymś z pierwszych trzech dni. */
export const earlyStrong = (w: World): boolean => w.p.slice(0, EARLY_DAYS).some((p) => p < EARLY_P);

/** Werdykt predykcji odsetka fałszywych alarmów (w punktach procentowych). Nazwane pomyłki: 5% (jedno spojrzenie) i 64% (jak niezależne). */
export const NAIVE_ONE = ALPHA * 100;
export const NAIVE_INDEP = (1 - (1 - ALPHA) ** DAYS) * 100;
/** Kotwica z rachunku (codzienne spojrzenia przez 20 dni), w punktach procentowych. */
export const RATE_ANCHOR = OFFLINE.rates[4] * 100;
/** Odpowiedź zgodna z rachunkiem (±4 punkty od kotwicy) jest trafiona, nawet gdy to losowanie wypadło inaczej. */
export const matchesAnchor = (guessPct: number): boolean => Math.abs(guessPct - RATE_ANCHOR) <= 4;
export function rateVerdict(guessPct: number, truthPct: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guessPct - truthPct);
  if (d <= 5 || matchesAnchor(guessPct)) return 'trafione';
  if (Math.abs(guessPct - NAIVE_ONE) < d || Math.abs(guessPct - NAIVE_INDEP) < d) return 'daleko';
  return d <= 12 ? 'blisko' : 'daleko';
}
