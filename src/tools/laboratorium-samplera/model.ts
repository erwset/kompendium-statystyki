/**
 * Laboratorium samplera — czyste obliczenia (bez DOM).
 *
 * POPULACJA „Dzień Stacji": 500 graczy po 8 sesji = 4 000 sesji. Lista (operat) jest posortowana po graczu:
 * sesje 0–7 to gracz 0, 8–15 gracz 1 itd. Każdy gracz ma jedną klasę sprzętu (dokładnie 25 / 45 / 30% graczy,
 * udziały ze świata) i swój „styl": stały dodatek do czasu klatki i ochotę na Arenę. Dla każdej sesji:
 *   udział czasu w Arenie = 0, gdy gracz nie chodzi do Areny (szansa 0,6 ze świata, że chodzi) albo gdy akurat
 *     tej sesji go tam nie było (szansa 0,75, że był); inaczej typowy udział gracza + szum sesji;
 *   czas klatki (ms) = udział Areny × czas Areny dla klasy + (1 − udział) × czas Holu dla klasy
 *     + dodatek gracza + szum sesji (zoneFrameMs ze świata; zaokrąglone do 0,1 ms);
 *   awaria = tak z szansą zależną od klasy sprzętu (27 / 14 / 7%, CRASH_CHANCE ze świata).
 * Sesje jednego gracza są do siebie podobne — to robi z gracza naturalną GRUPĘ (do próby grupowej, lekcja 5.8),
 * a klasy sprzętu — naturalne WARSTWY (lekcja 5.7).
 *
 * SCHEMATY (wszystkie z src/stats/sampling.ts): prosty losowy, systematyczny, procentowy, warstwowy proporcjonalny,
 * warstwowy optymalny (Neymana), grupowy (całe gracze), nierówne szanse z wagami (Hájek) i bez wag (błąd).
 *
 * Losowość: populacja z Rng(ziarno populacji), losowanie z Rng(ziarno losowania, strumień schematu) — powtórzenie r
 * dostaje własnego potomka (fork), więc „jedno losowanie" = powtórzenie nr 0 z serii 200.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { normalQuantile, tQuantile } from '../../stats/dist';
import { Rng } from '../../stats/rng';
import {
  bernoulliSample,
  clusterMeanEstimate,
  drawFromProbabilities,
  groupSample,
  hajekMean,
  simpleRandomSample,
  srsMeanEstimate,
  stratifiedAllocation,
  stratifiedMeanEstimate,
  stratifiedSample,
  systematicSample,
  systematicStep,
  type SampleDraw,
} from '../../stats/sampling';
import {
  CRASH_CHANCE,
  DEFAULT_PLAYER_WORLD,
  HARDWARE,
  HARDWARE_SHARES,
  drawCategories,
  zoneFrameMs,
  type HardwareIndex,
} from '../../world';

// ───────────────────────────── stałe ─────────────────────────────

export const N_PLAYERS = 500;
export const SESSIONS_PER_PLAYER = 8;
export const N_SESSIONS = N_PLAYERS * SESSIONS_PER_PLAYER;
/** Liczebności próby do wyboru — wszystkie podzielne przez 8, żeby próba grupowa miała tyle samo sesji. */
export const SAMPLE_SIZES = [40, 80, 200, 400, 800] as const;
export const DEFAULT_N = 200;
export const REPS = 200;
export const LEVEL = 0.95;
export const DEFAULT_POP_SEED = 2026;
export const DEFAULT_DRAW_SEED = 7;
export const MAX_SEED = 2 ** 31 - 1;

/** Rozrzut stylu gracza (ms) — stały dodatek do czasu klatki we wszystkich jego sesjach. */
export const PLAYER_FRAME_SD = 1.5;
/** Rozrzut między sesjami tego samego gracza (ms). */
export const SESSION_FRAME_SD = 1;
/** Typowy udział Areny u gracza, który ją lubi: od … do … (równomiernie). */
export const ARENA_SHARE_RANGE: [number, number] = [0.15, 0.5];
/** Szum udziału Areny między sesjami gracza (odchylenie). */
export const ARENA_SESSION_SD = 0.08;
/** Nierówne szanse: słaby sprzęt losowany 3 razy chętniej niż średni i mocny. */
export const UNEQUAL_RELATIVE: [number, number, number] = [3, 1, 1];

export const HARDWARE_NAMES = HARDWARE.map((c) => c.name);

// ───────────────────────────── populacja ─────────────────────────────

export interface Population {
  seed: number;
  n: number;
  /** Numer gracza każdej sesji (grupa). */
  player: Uint16Array;
  /** Klasa sprzętu (warstwa): 0 słaby, 1 średni, 2 mocny. */
  hardware: Uint8Array;
  frameMs: Float64Array;
  /** Udział czasu sesji spędzonego w Arenie (0…1). */
  arenaShare: Float64Array;
  /** Awaria (1/0). */
  crash: Float64Array;
  /** Liczba sesji w każdej warstwie. */
  strataSizes: [number, number, number];
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

export function drawPopulation(seed: number): Population {
  const root = new Rng(seed, 0);
  const rHw = root.fork(1);
  const rStyle = root.fork(2);
  const rSession = root.fork(3);
  const rCrash = root.fork(4);
  const playerHw = drawCategories('exact', N_PLAYERS, HARDWARE_SHARES, rHw);
  const n = N_SESSIONS;
  const player = new Uint16Array(n);
  const hardware = new Uint8Array(n);
  const frameMs = new Float64Array(n);
  const arenaShare = new Float64Array(n);
  const crash = new Float64Array(n);
  const strataSizes: [number, number, number] = [0, 0, 0];
  const { arenaUserChance, arenaSessionChance } = DEFAULT_PLAYER_WORLD;
  for (let p = 0; p < N_PLAYERS; p++) {
    const hw = playerHw[p] as HardwareIndex;
    const style = rStyle.normal(0, PLAYER_FRAME_SD);
    const likesArena = rStyle.bool(arenaUserChance);
    const typical = ARENA_SHARE_RANGE[0] + (ARENA_SHARE_RANGE[1] - ARENA_SHARE_RANGE[0]) * rStyle.float();
    const arenaMs = zoneFrameMs('arena', hw);
    const holMs = zoneFrameMs('hol', hw);
    for (let k = 0; k < SESSIONS_PER_PLAYER; k++) {
      const i = p * SESSIONS_PER_PLAYER + k;
      player[i] = p;
      hardware[i] = hw;
      strataSizes[hw]++;
      const inArena = rSession.bool(arenaSessionChance);
      const noiseShare = rSession.normal(0, ARENA_SESSION_SD);
      const noiseMs = rSession.normal(0, SESSION_FRAME_SD);
      const share = likesArena && inArena ? round(clamp(typical + noiseShare, 0.02, 0.9), 2) : 0;
      arenaShare[i] = share;
      frameMs[i] = Math.max(0.1, round(share * arenaMs + (1 - share) * holMs + style + noiseMs, 1));
      crash[i] = rCrash.bool(CRASH_CHANCE[hw]) ? 1 : 0;
    }
  }
  return { seed, n, player, hardware, frameMs, arenaShare, crash, strataSizes };
}

// ───────────────────────────── wielkości ─────────────────────────────

export type MetricId = 'frame' | 'arena' | 'crash';

export interface MetricInfo {
  id: MetricId;
  name: string;
  /** Opis jednej wartości na sesję. */
  perSession: string;
  /** 'ms' — liczba w milisekundach; 'pct' — ułamek pokazywany w procentach. */
  unit: 'ms' | 'pct';
}

export const METRICS: readonly MetricInfo[] = [
  { id: 'frame', name: 'Średni czas klatki', perSession: 'średni czas klatki sesji w ms', unit: 'ms' },
  { id: 'arena', name: 'Udział czasu w Arenie', perSession: 'jaka część sesji minęła w Arenie (0 … 100%)', unit: 'pct' },
  { id: 'crash', name: 'Odsetek awarii', perSession: '1, gdy sesja skończyła się awarią, inaczej 0', unit: 'pct' },
];

export const metricInfo = (id: MetricId): MetricInfo => METRICS.find((m) => m.id === id) ?? METRICS[0];
export const isMetricId = (x: string): x is MetricId => METRICS.some((m) => m.id === x);

export function metricValues(pop: Population, metric: MetricId): Float64Array {
  return metric === 'frame' ? pop.frameMs : metric === 'arena' ? pop.arenaShare : pop.crash;
}

/** Wartość do wyświetlenia: ms z dwoma miejscami albo procent z jednym. */
export function fmtValue(metric: MetricId, x: number): string {
  return metricInfo(metric).unit === 'ms' ? `${fmtFixed(x, 2)} ms` : fmtPct(x, 1);
}
/** Różnica (ze znakiem): ms albo punkty procentowe. */
export function fmtDiff(metric: MetricId, x: number): string {
  return metricInfo(metric).unit === 'ms' ? `${fmtSigned(x, 2)} ms` : `${fmtSigned(x * 100, 1)} pkt proc.`;
}

function meanVar(xs: ArrayLike<number>): { mean: number; variance: number; sum: number } {
  const n = xs.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += xs[i];
  const mean = n > 0 ? sum / n : NaN;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - mean) ** 2;
  return { mean, variance: n > 1 ? ss / (n - 1) : 0, sum };
}

export interface Truth {
  mean: number;
  /** Odchylenie w całej populacji (dzielone przez N). */
  sd: number;
  stratumMeans: number[];
  stratumSds: number[];
}

/** Prawda z CAŁEJ populacji: średnia, odchylenie, średnie i odchylenia warstw. */
export function populationTruth(pop: Population, metric: MetricId): Truth {
  const v = metricValues(pop, metric);
  const all = meanVar(v);
  const groups: number[][] = [[], [], []];
  for (let i = 0; i < pop.n; i++) groups[pop.hardware[i]].push(v[i]);
  const popSd = (xs: ArrayLike<number>): number => {
    const mv = meanVar(xs);
    return xs.length > 1 ? Math.sqrt((mv.variance * (xs.length - 1)) / xs.length) : 0;
  };
  return {
    mean: all.mean,
    sd: popSd(v),
    stratumMeans: groups.map((g) => meanVar(g).mean),
    stratumSds: groups.map(popSd),
  };
}

// ───────────────────────────── schematy ─────────────────────────────

export type SchemeId = 'srs' | 'systematic' | 'bernoulli' | 'strat-prop' | 'strat-neyman' | 'cluster' | 'unequal-weighted' | 'unequal-naive';

export interface SchemeInfo {
  id: SchemeId;
  name: string;
  /** Krótka nazwa do wykresu porównania. */
  short: string;
  english: string;
  lesson: string;
  how: string;
}

export const SCHEMES: readonly SchemeInfo[] = [
  { id: 'srs', name: 'Prosty losowy', short: 'prosty', english: 'simple random sampling', lesson: '5.3', how: 'Każdy zestaw n sesji ma tę samą szansę; losujemy bez zwracania.' },
  { id: 'systematic', name: 'Systematyczny', short: 'systematyczny', english: 'systematic sampling', lesson: '5.4', how: 'Losowy start, potem co k-ta sesja z listy posortowanej po graczu.' },
  { id: 'bernoulli', name: 'Procentowy', short: 'procentowy', english: 'Bernoulli sampling', lesson: '5.5', how: 'Każda sesja osobno z szansą n / N — liczebność próby wychodzi losowa.' },
  { id: 'strat-prop', name: 'Warstwowy proporcjonalny', short: 'warstw. proporc.', english: 'stratified sampling', lesson: '5.7', how: 'Osobna prosta próba w każdej klasie sprzętu, przydział proporcjonalny do wielkości klasy.' },
  { id: 'strat-neyman', name: 'Warstwowy optymalny', short: 'warstw. optym.', english: 'Neyman allocation', lesson: '5.7', how: 'Jak warstwowy, ale więcej sesji tam, gdzie klasa jest duża i zmienna (przydział Neymana).' },
  { id: 'cluster', name: 'Grupowy (całe gracze)', short: 'grupowy', english: 'cluster sampling', lesson: '5.8', how: 'Losujemy n / 8 graczy i bierzemy wszystkie ich sesje.' },
  { id: 'unequal-weighted', name: 'Nierówne szanse, z wagami', short: 'nierówne + wagi', english: 'Hájek estimator', lesson: '5.9', how: 'Słaby sprzęt losowany 3× chętniej; każdą sesję liczymy z wagą 1 / szansa.' },
  { id: 'unequal-naive', name: 'Nierówne szanse, bez wag', short: 'nierówne bez wag', english: 'unweighted mean', lesson: '5.9', how: 'Ta sama próba co wyżej, ale zwykła średnia — przykład błędu.' },
];

export const schemeInfo = (id: SchemeId): SchemeInfo => SCHEMES.find((s) => s.id === id) ?? SCHEMES[0];
export const isSchemeId = (x: string): x is SchemeId => SCHEMES.some((s) => s.id === x);
export const schemeIndex = (id: SchemeId): number => SCHEMES.findIndex((s) => s.id === id);

/** Szanse wylosowania w schemacie nierównych szans: proporcjonalne do UNEQUAL_RELATIVE, suma = n (najwyżej 1). */
export function unequalProbabilities(pop: Population, n: number): Float64Array {
  let total = 0;
  for (let i = 0; i < pop.n; i++) total += UNEQUAL_RELATIVE[pop.hardware[i]];
  const probs = new Float64Array(pop.n);
  for (let i = 0; i < pop.n; i++) probs[i] = Math.min(1, (n * UNEQUAL_RELATIVE[pop.hardware[i]]) / total);
  return probs;
}

/** Przydział warstwowy dla danego schematu (proporcjonalny albo Neymana z odchyleń w całej populacji). */
export function allocationFor(pop: Population, metric: MetricId, scheme: 'strat-prop' | 'strat-neyman', n: number): { allocation: number[]; words: string[] } {
  const truth = populationTruth(pop, metric);
  const strata = pop.strataSizes.map((size, h) => ({ name: HARDWARE_NAMES[h], size, sd: round(truth.stratumSds[h], 3) }));
  const res = stratifiedAllocation(strata, n, scheme === 'strat-prop' ? 'proportional' : 'neyman');
  // Słowa budujemy sami (fmtInt/fmtNum), żeby liczby miały spację tysięcy jak reszta narzędzia.
  const totalSize = strata.reduce((a, s) => a + s.size, 0);
  const scoreSum = strata.reduce((a, s) => a + s.size * s.sd, 0);
  const words = strata.map((s, h) => {
    const head =
      scheme === 'strat-prop'
        ? `${s.name}: ${fmtInt(n)} × ${fmtInt(s.size)} / ${fmtInt(totalSize)}`
        : `${s.name}: ${fmtInt(n)} × ${fmtInt(s.size)} × ${fmtNum(s.sd, 3)} / ${fmtNum(scoreSum, 3)}`;
    const capped = res.exact[h] >= s.size && res.allocation[h] === s.size ? ' (cała warstwa — więcej się nie da)' : '';
    return `${head} = ${fmtNum(res.exact[h], 2)}${capped} → ${fmtInt(res.allocation[h])}`;
  });
  return { allocation: res.allocation, words };
}

export interface Estimate {
  scheme: SchemeId;
  /** Faktyczna liczba sesji w próbie. */
  size: number;
  mean: number;
  standardError: number;
  lower: number;
  upper: number;
  covered: boolean;
  /** Numery wylosowanych sesji (do podglądu). */
  indices: number[];
  /** Wzory słowne z podstawionymi liczbami: jak powstało oszacowanie i przedział. */
  steps: string[];
}

/** Generator dla schematu i numeru powtórzenia: ten sam (ziarno, schemat, r) → ta sama próba. */
export function drawRng(drawSeed: number, scheme: SchemeId, rep: number): Rng {
  const base = new Rng(drawSeed, 100 + schemeIndex(scheme));
  let r = base.fork(0);
  for (let k = 0; k < rep; k++) r = base.fork(0);
  return r;
}

/** Wartości, klasy i gracze wylosowanych sesji. */
function pick(pop: Population, values: Float64Array, draw: SampleDraw): { v: Float64Array; hw: Uint8Array; pl: Uint16Array } {
  const m = draw.indices.length;
  const v = new Float64Array(m);
  const hw = new Uint8Array(m);
  const pl = new Uint16Array(m);
  draw.indices.forEach((idx, j) => {
    v[j] = values[idx];
    hw[j] = pop.hardware[idx];
    pl[j] = pop.player[idx];
  });
  return { v, hw, pl };
}

/** Pomocnik wzoru: zapis sumy dla wartości (ms albo udziały/zero-jedynki). */
function fmtSum(metric: MetricId, s: number): string {
  return metric === 'crash' ? fmtInt(s) : fmtNum(s, 2);
}

interface Core {
  mean: number;
  se: number;
  critical: number;
  criticalName: string;
  steps: string[];
}

function srsCore(metric: MetricId, v: Float64Array, N: number, label: string): Core {
  const n = v.length;
  const mv = meanVar(v);
  const est = srsMeanEstimate(v, N, LEVEL);
  const critical = n >= 2 ? tQuantile((1 + LEVEL) / 2, n - 1) : NaN;
  const sd = Math.sqrt(mv.variance);
  const sdTxt = metric === 'frame' ? `${fmtNum(sd, 3)} ms` : fmtPct(sd, 1);
  return {
    mean: est.mean,
    se: est.standardError,
    critical,
    criticalName: `t(${n - 1})`,
    steps: [
      `${label} = suma wartości / liczba sesji = ${fmtSum(metric, mv.sum)} / ${fmtInt(n)} = ${fmtValue(metric, est.mean)}`,
      `błąd = odchylenie z próby / √n × √(1 − n / N) = ${sdTxt} / √${fmtInt(n)} × √(1 − ${fmtInt(n)} / ${fmtInt(N)}) = ${fmtValue(metric, est.standardError)}`,
    ],
  };
}

/**
 * Krok „efekt schematu" próby grupowej. Efekt schematu (deff) z clusterMeanEstimate NIE ma poprawki na skończoną
 * populację, więc w nawiasie podstawiamy błąd też bez tej poprawki (= naiwny błąd × √deff) — wtedy kwadrat liczby
 * w nawiasie naprawdę daje wynik.
 */
export function clusterDeffWords(metric: MetricId, naiveSe: number, deff: number): string {
  const ratio = Math.sqrt(deff);
  const seNoCorrection = naiveSe * ratio;
  return (
    `naiwny błąd (jakby sesje były niezależne) = ${fmtValue(metric, naiveSe)}; ` +
    `efekt schematu = (błąd bez poprawki na skończoną populację / naiwny błąd)² = ` +
    `(${fmtValue(metric, seNoCorrection)} / ${fmtValue(metric, naiveSe)})² = (${fmtNum(ratio, 3)})² = ${fmtNum(deff, 2)}`
  );
}

/** Jedno losowanie wybranym schematem: oszacowanie, błąd, przedział (poziom LEVEL) i wzory słowne. */
export function drawOnce(pop: Population, metric: MetricId, scheme: SchemeId, n: number, rng: Rng, truth: number = populationTruth(pop, metric).mean): Estimate {
  const values = metricValues(pop, metric);
  const N = pop.n;
  let draw: SampleDraw;
  let core: Core;
  const extra: string[] = [];
  const zName = 'z';
  const z = normalQuantile((1 + LEVEL) / 2);

  if (scheme === 'srs') {
    draw = simpleRandomSample(N, n, rng);
    core = srsCore(metric, pick(pop, values, draw).v, N, 'średnia z próby');
  } else if (scheme === 'systematic') {
    const step = systematicStep(N, n);
    const sys = systematicSample(N, step, rng);
    draw = sys;
    extra.push(`krok = N / n = ${fmtInt(N)} / ${fmtInt(n)} = ${fmtInt(step)}; start = ${fmtInt(sys.start)} → sesje ${fmtInt(sys.start)}, ${fmtInt(sys.start + step)}, ${fmtInt(sys.start + 2 * step)}, …`);
    core = srsCore(metric, pick(pop, values, draw).v, N, 'średnia z próby');
    core.steps.push('błąd liczymy wzorem prostej próby — to tylko przybliżenie (dokładnego wzoru dla jednej próby systematycznej nie ma)');
  } else if (scheme === 'bernoulli') {
    const rate = n / N;
    draw = bernoulliSample(N, rate, rng);
    extra.push(`szansa każdej sesji = n / N = ${fmtInt(n)} / ${fmtInt(N)} = ${fmtNum(rate, 4)}; wyszło ${fmtCount(draw.indices.length, 'sesja', 'sesje', 'sesji')} zamiast ${fmtInt(n)}`);
    core = srsCore(metric, pick(pop, values, draw).v, N, 'średnia z próby');
  } else if (scheme === 'strat-prop' || scheme === 'strat-neyman') {
    const { allocation, words } = allocationFor(pop, metric, scheme, n);
    extra.push(`przydział: ${words.join('; ')}`);
    draw = stratifiedSample(pop.hardware, allocation, rng);
    const { v, hw } = pick(pop, values, draw);
    const est = stratifiedMeanEstimate(v, hw, pop.strataSizes, LEVEL);
    const shares = pop.strataSizes.map((s) => s / N);
    const terms = shares.map((sh, h) => `${fmtNum(sh, 3)} × ${fmtValue(metric, est.stratumMeans[h])}`).join(' + ');
    core = {
      mean: est.mean,
      se: est.standardError,
      critical: z,
      criticalName: zName,
      steps: [
        `średnia warstwowa = suma (udział klasy × średnia w klasie) = ${terms} = ${fmtValue(metric, est.mean)}`,
        `błąd = √(suma: udział² × (1 − n_klasy / N_klasy) × odchylenie² w klasie / n_klasy) = ${fmtValue(metric, est.standardError)}`,
      ],
    };
  } else if (scheme === 'cluster') {
    const groups = Math.max(2, Math.round(n / SESSIONS_PER_PLAYER));
    draw = groupSample(pop.player, groups, rng);
    const { v, pl } = pick(pop, values, draw);
    const est = clusterMeanEstimate(v, pl, N_PLAYERS);
    const mv = meanVar(v);
    const critical = tQuantile((1 + LEVEL) / 2, groups - 1);
    extra.push(`losujemy ${fmtInt(groups)} z ${fmtInt(N_PLAYERS)} graczy (n / ${fmtInt(SESSIONS_PER_PLAYER)} = ${fmtInt(n)} / ${fmtInt(SESSIONS_PER_PLAYER)}) i bierzemy wszystkie ich sesje`);
    core = {
      mean: est.mean,
      se: est.standardError,
      critical,
      criticalName: `t(${groups - 1})`,
      steps: [
        `średnia = suma wartości wszystkich sesji wylosowanych graczy / liczba sesji = ${fmtSum(metric, mv.sum)} / ${fmtInt(v.length)} = ${fmtValue(metric, est.mean)}`,
        `błąd liczony z sum na gracza (${fmtInt(groups)} niezależnych grup, nie ${fmtInt(v.length)} sesji) = ${fmtValue(metric, est.standardError)}`,
        clusterDeffWords(metric, est.naiveStandardError, est.deff),
      ],
    };
  } else {
    const probs = unequalProbabilities(pop, n);
    draw = drawFromProbabilities(probs, rng);
    const { v } = pick(pop, values, draw);
    const pw = probs[pop.hardware.indexOf(0)];
    const ps = probs[pop.hardware.indexOf(2)];
    extra.push(`szansa: słaby ${fmtNum(pw, 4)}, średni i mocny ${fmtNum(ps, 4)} → waga = 1 / szansa: ${fmtNum(1 / pw, 2)} i ${fmtNum(1 / ps, 2)}; wyszło ${fmtCount(v.length, 'sesja', 'sesje', 'sesji')}`);
    if (scheme === 'unequal-weighted') {
      const est = hajekMean(v, draw.probability);
      let weighted = 0;
      for (let j = 0; j < v.length; j++) weighted += v[j] * draw.weight[j];
      core = {
        mean: est.mean,
        se: est.standardError,
        critical: z,
        criticalName: zName,
        steps: [
          `średnia ważona = suma (wartość × waga) / suma wag = ${fmtNum(weighted, 2)} / ${fmtNum(est.estimatedPopulation, 1)} = ${fmtValue(metric, est.mean)}`,
          `błąd (linearyzacja, wzór Hájka) = ${fmtValue(metric, est.standardError)}`,
        ],
      };
    } else {
      core = srsCore(metric, v, N, 'zwykła średnia (bez wag)');
      core.steps.push('słaby sprzęt jest w próbie nadreprezentowany, a wzór o tym „nie wie"');
    }
  }

  const lower = core.mean - core.critical * core.se;
  const upper = core.mean + core.critical * core.se;
  const covered = lower <= truth && truth <= upper;
  const steps = [
    ...extra,
    ...core.steps,
    `przedział ${fmtPct(LEVEL)} = oszacowanie ± ${core.criticalName} × błąd = ${fmtValue(metric, core.mean)} ± ${fmtFixed(core.critical, 3)} × ${fmtValue(metric, core.se)} = od ${fmtValue(metric, lower)} do ${fmtValue(metric, upper)}`,
    `różnica od prawdy = oszacowanie − prawda = ${fmtValue(metric, core.mean)} − ${fmtValue(metric, truth)} = ${fmtDiff(metric, core.mean - truth)}; przedział ${covered ? 'obejmuje' : 'NIE obejmuje'} prawdy`,
  ];
  return { scheme, size: draw.indices.length, mean: core.mean, standardError: core.se, lower, upper, covered, indices: draw.indices, steps };
}

// ───────────────────────────── powtórzenia ─────────────────────────────

export interface RepeatSummary {
  scheme: SchemeId;
  reps: number;
  estimates: Float64Array;
  meanEstimate: number;
  bias: number;
  /** Błąd standardowy z symulacji = odchylenie oszacowań (n − 1). */
  empiricalSe: number;
  /** Średni błąd, który podawał wzór. */
  meanReportedSe: number;
  /** Błąd całkowity = √(obciążenie² + rozrzut²) (liczony wprost ze średniego kwadratu różnicy). */
  rmse: number;
  coveredCount: number;
  coverage: number;
  meanSize: number;
  minSize: number;
  maxSize: number;
}

/** `reps` niezależnych losowań tym samym schematem. Powtórzenie 0 to „jedno losowanie". */
export function repeatScheme(pop: Population, metric: MetricId, scheme: SchemeId, n: number, drawSeed: number, reps: number = REPS): RepeatSummary {
  const truth = populationTruth(pop, metric).mean;
  const base = new Rng(drawSeed, 100 + schemeIndex(scheme));
  const estimates = new Float64Array(reps);
  let seSum = 0;
  let covered = 0;
  let sizeSum = 0;
  let minSize = Infinity;
  let maxSize = -Infinity;
  let sq = 0;
  for (let r = 0; r < reps; r++) {
    const e = drawOnce(pop, metric, scheme, n, base.fork(0), truth);
    estimates[r] = e.mean;
    seSum += e.standardError;
    if (e.covered) covered++;
    sizeSum += e.size;
    minSize = Math.min(minSize, e.size);
    maxSize = Math.max(maxSize, e.size);
    sq += (e.mean - truth) ** 2;
  }
  const mv = meanVar(estimates);
  return {
    scheme,
    reps,
    estimates,
    meanEstimate: mv.mean,
    bias: mv.mean - truth,
    empiricalSe: Math.sqrt(mv.variance),
    meanReportedSe: seSum / reps,
    rmse: Math.sqrt(sq / reps),
    coveredCount: covered,
    coverage: covered / reps,
    meanSize: sizeSum / reps,
    minSize,
    maxSize,
  };
}

/** Wszystkie schematy obok siebie przy tej samej liczebności, wielkości i ziarnie. */
export function compareSchemes(pop: Population, metric: MetricId, n: number, drawSeed: number, reps: number = REPS): RepeatSummary[] {
  return SCHEMES.map((s) => repeatScheme(pop, metric, s.id, n, drawSeed, reps));
}

/** Granice, w których leży środkowe 95% oszacowań (kwantyle empiryczne, interpolacja liniowa). */
export function middleRange(xs: ArrayLike<number>, share = 0.95): [number, number] {
  const s = Array.from(xs).sort((a, b) => a - b);
  const q = (p: number): number => {
    const pos = p * (s.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return s[lo] + (s[hi] - s[lo]) * (pos - lo);
  };
  return [q((1 - share) / 2), q((1 + share) / 2)];
}

/** Zakres osi wspólny dla wielu serii (z prawdą i małym marginesem). */
export function commonRange(series: ArrayLike<number>[], truth: number): [number, number] {
  let lo = truth;
  let hi = truth;
  for (const xs of series) for (let i = 0; i < xs.length; i++) {
    lo = Math.min(lo, xs[i]);
    hi = Math.max(hi, xs[i]);
  }
  const pad = (hi - lo) * 0.05 || Math.abs(truth) * 0.05 || 0.01;
  return [lo - pad, hi + pad];
}

export interface Histogram {
  edges: number[];
  counts: number[];
}

/** Histogram o `bins` równych przedziałach na [lo, hi]; wartość równa hi wpada do ostatniego. */
export function histogram(xs: ArrayLike<number>, lo: number, hi: number, bins = 24): Histogram {
  const width = (hi - lo) / bins;
  const counts = new Array<number>(bins).fill(0);
  for (let i = 0; i < xs.length; i++) {
    const b = Math.min(bins - 1, Math.max(0, Math.floor((xs[i] - lo) / width)));
    counts[b]++;
  }
  return { edges: Array.from({ length: bins + 1 }, (_, k) => lo + k * width), counts };
}

// ───────────────────────────── teksty wyników ─────────────────────────────

/** Przypadkowe wahanie średniej z `reps` oszacowań (błąd średniej): rozrzut / √reps. */
export function biasNoise(s: RepeatSummary): number {
  return s.empiricalSe / Math.sqrt(s.reps);
}

/**
 * Granica „bez obciążenia": większa z dwóch liczb — 3 × wahanie średniej z powtórzeń albo ćwierć błędu standardowego.
 * Obciążenie znaczące = przekracza OBIE (jest i pewne, i duże w porównaniu z rozrzutem).
 */
export function biasThreshold(s: RepeatSummary): number {
  return Math.max(3 * biasNoise(s), 0.25 * s.empiricalSe);
}

/** Jedno kryterium obciążenia dla całego narzędzia (werdykt i wybór najlepszego schematu). */
export function isBiased(s: RepeatSummary): boolean {
  return Math.abs(s.bias) > biasThreshold(s);
}

/** Wzory słowne podsumowania powtórzeń (z podstawionymi liczbami) i krótka ocena. */
export function summaryWords(s: RepeatSummary, metric: MetricId, truth: number): { formulas: string[]; verdicts: string[] } {
  const f = (x: number) => fmtValue(metric, x);
  const formulas = [
    `obciążenie = średnia ${fmtInt(s.reps)} oszacowań − prawda = ${f(s.meanEstimate)} − ${f(truth)} = ${fmtDiff(metric, s.bias)}`,
    `błąd standardowy (z symulacji) = odchylenie ${fmtInt(s.reps)} oszacowań = ${f(s.empiricalSe)}; wzór podawał średnio ${f(s.meanReportedSe)}`,
    `pokrycie = przedziały, które objęły prawdę / liczba powtórzeń = ${fmtInt(s.coveredCount)} / ${fmtInt(s.reps)} = ${fmtPct(s.coverage, 1)} (cel: ${fmtPct(LEVEL)})`,
    `błąd całkowity = √(średnia kwadratów różnic od prawdy) ≈ √(obciążenie² + błąd²) = ${f(s.rmse)}`,
  ];
  const verdicts: string[] = [];
  const noise = biasNoise(s);
  if (isBiased(s)) {
    verdicts.push(`Schemat ${s.bias > 0 ? 'zawyża' : 'zaniża'} wynik: przesunięcie jest dużo większe niż przypadkowe wahanie średniej z ${fmtInt(s.reps)} powtórzeń (ok. ${f(noise)}). Więcej danych tego nie naprawi.`);
  } else {
    verdicts.push(
      `Obciążenia praktycznie brak: przesunięcie ${fmtDiff(metric, s.bias)} mieści się w granicy ±${f(biasThreshold(s))} ` +
        `(większa z dwóch liczb: 3 × przypadkowe wahanie średniej z ${fmtInt(s.reps)} powtórzeń = ${f(3 * noise)} albo ćwierć błędu standardowego = ${f(0.25 * s.empiricalSe)}).`,
    );
  }
  // Pokrycie: przy REPS = 200 powtórzeniach zwykłe wahanie to ok. ±3 pkt proc. (2 odchylenia dwumianowe).
  const band = 2 * Math.sqrt((LEVEL * (1 - LEVEL)) / s.reps);
  if (s.coverage < LEVEL - band) verdicts.push('Przedziały za rzadko trafiają w prawdę — schemat albo wzór na błąd zaniża niepewność.');
  else if (s.coverage > LEVEL + band) verdicts.push(`Przedziały trafiają częściej niż w ${fmtPct(LEVEL)} — wzór na błąd jest ostrożny (zawyża niepewność).`);
  else verdicts.push(`Pokrycie zgodne z obietnicą ${fmtPct(LEVEL)} (zwykłe wahanie przy ${fmtInt(s.reps)} powtórzeniach: ±${fmtFixed(band * 100, 1)} pkt proc.).`);
  if (s.meanReportedSe > 0 && Math.abs(s.meanReportedSe / s.empiricalSe - 1) > 0.25) {
    verdicts.push(`Wzór podaje błąd ${s.meanReportedSe > s.empiricalSe ? 'większy' : 'mniejszy'} niż prawdziwy rozrzut oszacowań (${fmtNum(s.meanReportedSe / s.empiricalSe, 2)} razy).`);
  }
  return { formulas, verdicts };
}

/** Ziarno z pola tekstowego: liczba całkowita 0 … MAX_SEED, inaczej null. */
export function parseSeed(text: string): number | null {
  const t = text.trim().replace(/\s/g, '');
  if (!/^\d{1,10}$/.test(t)) return null;
  const v = Number(t);
  return v <= MAX_SEED ? v : null;
}
