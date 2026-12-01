/**
 * Lekcja 1.14 — stałe i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat Simpsona z src/world (`DEFAULT_SIMPSON`, Arena): słaby sprzęt 25 ms, mocny 16 ms (`zoneFrameMs`),
 * build poprawia klatkę o 1 ms w każdej klasie, rozrzut między sesjami 2 ms. Liczebności dokładne
 * (`drawCategories` w trybie 'exact'): przed 40 słabych + 160 mocnych, po 120 słabych + 80 mocnych.
 *
 * Szum kwantylowy: w każdej komórce (okres × klasa) wartości to średnia + 2 × kwantyl dzwonu z pozycji
 * (j + 0,5) / liczba, więc średnie komórek są dokładne przy każdym ziarnie. Ziarno zmienia tylko to,
 * które sesje są słabe i która sesja dostaje którą wartość (kolejność klocków w stosach).
 * `generateSimpson` ze świata losuje szum — stąd własne złożenie z `drawCategories` i `normalQuantile`.
 */
import { groupMeans } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { DEFAULT_SIMPSON, ZONES, drawCategories, simpsonTruth, zoneFrameMs } from '../../world';

// ───────────────────────────── prawda o świecie ─────────────────────────────

export const ZONE = DEFAULT_SIMPSON.zone;
export const ZONE_NAME = ZONES.find((z) => z.id === ZONE)!.name;
/** Średni czas klatki słabego i mocnego sprzętu przed wdrożeniem (ms). */
export const WEAK_MS = zoneFrameMs(ZONE, 0);
export const STRONG_MS = zoneFrameMs(ZONE, 2);
/** O ile ms build skraca klatkę w każdej klasie. */
export const IMPROVE = DEFAULT_SIMPSON.improvementMs;
export const SD_MS = DEFAULT_SIMPSON.sdMs;
export const N_BEFORE = DEFAULT_SIMPSON.sessionsBefore;
export const N_AFTER = DEFAULT_SIMPSON.sessionsAfter;
export const SHARE_BEFORE = DEFAULT_SIMPSON.weakShareBefore;
export const SHARE_AFTER = DEFAULT_SIMPSON.weakShareAfter;
export const TRUTH = simpsonTruth();
/** Próg paradoksu: o tyle musi wzrosnąć udział słabego sprzętu = poprawa / (słaby − mocny). */
export const THRESHOLD = TRUTH.shareShiftToReverse;
export const BUILD_OLD = '1.4';
export const BUILD_NEW = '1.5';

/** Oś czasu klatki i koszyki histogramu. */
export const AXIS = { min: 10, max: 30, bin: 0.5 };
/** Krok suwaków udziału. */
export const SHARE_STEP = 0.05;
export const SHARE_GRID: readonly number[] = Array.from({ length: 21 }, (_, k) => k / 20);
/** Piaskownica: liczby sesji (wielokrotności 100, żeby udział co 5% dawał całe sesje). */
export const N_SLIDER = { min: 100, max: 1000, step: 100 };
export const IMP_SLIDER = { min: -3, max: 3, step: 0.1 };

/** Zadanie 3 (studium): Galeria. Czasy klatki ze świata zaokrąglone do 0,1 ms; po wdrożeniu poprawa 0,7 i 0,5 ms. */
export const GAL = (() => {
  const r1 = (x: number): number => Math.round(x * 10) / 10;
  const w = r1(zoneFrameMs('galeria', 0));
  const s = r1(zoneFrameMs('galeria', 2));
  return { name: ZONES.find((z) => z.id === 'galeria')!.name, wB: 0.3, wA: 0.7, mBw: w, mBs: s, mAw: r1(w - 0.7), mAs: r1(s - 0.5) };
})();

/** Pułapka 1: odsetek sesji z awarią (sesje i odsetki w klasach). */
export const CRASH = {
  before: { nW: 100, nS: 900, rW: 0.1, rS: 0.02 },
  after: { nW: 600, nS: 400, rW: 0.08, rS: 0.015 },
};
/** Pułapka 2: drobne warstwy — sprzęt × pora dnia × dzień tygodnia. */
export const FINE = { klasy: 2, pory: 6, dni: 7 };
/** Typowy zakres odsetka warstw z „pogorszeniem” przy rozbiciu na wszystko (sprawdzone testem na wielu ziarnach). */
export const FINE_TYPICAL: readonly [number, number] = [0.2, 0.4];

// ───────────────────────────── strumienie, kroki ─────────────────────────────

export const STREAM_MAIN = 1;
export const STREAM_TRAP2 = 7;
export const STREAM_TASK = 9;

export const STEP_ORDER = ['calosc', 'predykcja', 'warstwy', 'sklad', 'rachunek', 'rozklad', 'staly-sklad', 'prog', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── dane ─────────────────────────────

export type Noise = 'kwantyl' | 'los';

export interface Cfg {
  nB: number;
  nA: number;
  /** Udział słabego sprzętu przed i po. */
  shareB: number;
  shareA: number;
  /** Poprawa (ms) w klasie słabej i mocnej; dodatnia = krótsza klatka. */
  impW: number;
  impS: number;
  noise: Noise;
}

export const DEFAULT_CFG: Cfg = { nB: N_BEFORE, nA: N_AFTER, shareB: SHARE_BEFORE, shareA: SHARE_AFTER, impW: IMPROVE, impS: IMPROVE, noise: 'kwantyl' };

/** Surowe dane: sesje „przed” na początku (0…nB−1), potem „po”. */
export interface Data {
  nB: number;
  nA: number;
  /** 1 = słaby sprzęt, 0 = mocny. */
  weak: Uint8Array;
  ms: Float64Array;
}

/** Prawdziwa średnia komórki (okres 0 = przed, 1 = po). */
export function cellTruth(cfg: Pick<Cfg, 'impW' | 'impS'>, period: 0 | 1, weak: boolean): number {
  const base = weak ? WEAK_MS : STRONG_MS;
  return period === 0 ? base : base - (weak ? cfg.impW : cfg.impS);
}

/**
 * Dane z generatora: klasy w trybie dokładnym (ten sam strumień przy innym udziale daje tę samą kolejkę sesji —
 * słabe przy 35% to słabe przy 30% plus nowe), szum kwantylowy albo losowy.
 */
export function drawData(cfg: Cfg, rng: Rng): Data {
  const rClass = rng.fork(1);
  const rNoise = rng.fork(2);
  const hwB = drawCategories('exact', cfg.nB, [cfg.shareB, 1 - cfg.shareB], rClass);
  const hwA = drawCategories('exact', cfg.nA, [cfg.shareA, 1 - cfg.shareA], rClass);
  const n = cfg.nB + cfg.nA;
  const weak = new Uint8Array(n);
  for (let i = 0; i < n; i++) weak[i] = (i < cfg.nB ? hwB[i] : hwA[i - cfg.nB]) === 0 ? 1 : 0;
  const ms = new Float64Array(n);
  for (const period of [0, 1] as const) {
    for (const w of [true, false]) {
      const idx: number[] = [];
      for (let i = period === 0 ? 0 : cfg.nB; i < (period === 0 ? cfg.nB : n); i++) if ((weak[i] === 1) === w) idx.push(i);
      const mu = cellTruth(cfg, period, w);
      if (cfg.noise === 'kwantyl') {
        const vals = Float64Array.from(idx, (_, j) => mu + SD_MS * normalQuantile((j + 0.5) / idx.length));
        rNoise.shuffle(vals);
        idx.forEach((i, j) => (ms[i] = vals[j]));
      } else idx.forEach((i) => (ms[i] = mu + SD_MS * rNoise.normal()));
    }
  }
  return { nB: cfg.nB, nA: cfg.nA, weak, ms };
}

export const periodOf = (d: Pick<Data, 'nB'>, i: number): 0 | 1 => (i < d.nB ? 0 : 1);

// ───────────────────────────── liczby pokazywane ─────────────────────────────

export const r1 = (x: number): number => Math.round(x * 10 + Math.sign(x) * 1e-9) / 10;
export const r3 = (x: number): number => Math.round(x * 1000 + Math.sign(x) * 1e-9) / 1000;
/** Najmniej miejsc po przecinku (1–3), przy których zapis liczby jest dokładny. */
export const digitsOf = (x: number): number => [1, 2, 3].find((d) => Math.abs(Math.round(x * 10 ** d) / 10 ** d - x) < 1e-9) ?? 3;

export interface Cell {
  n: number;
  /** Średnia z danych (NaN, gdy komórka pusta). */
  mean: number;
}

/** Liczebności i średnie czterech komórek: [okres][0 = słaby, 1 = mocny]. */
export function cells(d: Data): [[Cell, Cell], [Cell, Cell]] {
  const groups = Array.from(d.weak, (w, i) => periodOf(d, i) * 2 + (w ? 0 : 1));
  const g = groupMeans(d.ms, groups);
  const at = (k: number): Cell => {
    const j = g.labels.indexOf(k);
    return j < 0 ? { n: 0, mean: NaN } : { n: g.counts[j], mean: g.means[j] };
  };
  return [
    [at(0), at(1)],
    [at(2), at(3)],
  ];
}

/** Porównanie przed/po na liczbach pokazanych (udziały dokładne, średnie do 0,1 ms). */
export interface Compare {
  nB: number;
  nA: number;
  /** Liczba słabych przed i po. */
  kB: number;
  kA: number;
  /** Udział słabego przed i po. */
  wB: number;
  wA: number;
  /** Średnie warstw do 0,1 ms; pusta komórka — średnia świata (empty mówi, które). */
  mBw: number;
  mBs: number;
  mAw: number;
  mAs: number;
  empty: { Bw: boolean; Bs: boolean; Aw: boolean; As: boolean };
  /** Średnie całości = udział słabego × średnia słabego + udział mocnego × średnia mocnego. */
  before: number;
  after: number;
  total: number;
  /** Zmiany w warstwach (po − przed). */
  dW: number;
  dS: number;
  /** „Po” przy składzie „przed” i zmiana wewnątrz warstw (odniesienie: udziały przed). */
  fixedMix: number;
  within: number;
  /** Efekt składu = zmiana całości − zmiana wewnątrz = (udział słabego po − przed) × (słaby po − mocny po). */
  comp: number;
  /** W obu warstwach zmiana w jedną stronę, a całość w drugą (false, gdy któraś warstwa jest pusta w którymś okresie). */
  paradox: boolean;
  /** Wspólna liczba miejsc po przecinku (1–3) dla średnich całości i zmian — dokładny zapis wszystkich naraz. */
  dec: number;
}

export function compare(d: Data, cfg: Pick<Cfg, 'impW' | 'impS'>): Compare {
  const c = cells(d);
  const shown = (cell: Cell, period: 0 | 1, weak: boolean): number => (cell.n > 0 ? r1(cell.mean) : r1(cellTruth(cfg, period, weak)));
  const kB = c[0][0].n;
  const kA = c[1][0].n;
  const wB = kB / d.nB;
  const wA = kA / d.nA;
  const mBw = shown(c[0][0], 0, true);
  const mBs = shown(c[0][1], 0, false);
  const mAw = shown(c[1][0], 1, true);
  const mAs = shown(c[1][1], 1, false);
  const before = r3(wB * mBw + (1 - wB) * mBs);
  const after = r3(wA * mAw + (1 - wA) * mAs);
  const total = r3(after - before);
  const dW = r1(mAw - mBw);
  const dS = r1(mAs - mBs);
  const fixedMix = r3(wB * mAw + (1 - wB) * mAs);
  const within = r3(fixedMix - before);
  const comp = r3(total - within);
  const eps = 1e-9;
  const anyEmpty = c[0][0].n === 0 || c[0][1].n === 0 || c[1][0].n === 0 || c[1][1].n === 0;
  const paradox = !anyEmpty && ((dW < -eps && dS < -eps && total > eps) || (dW > eps && dS > eps && total < -eps));
  return {
    nB: d.nB,
    nA: d.nA,
    kB,
    kA,
    wB,
    wA,
    mBw,
    mBs,
    mAw,
    mAs,
    empty: { Bw: c[0][0].n === 0, Bs: c[0][1].n === 0, Aw: c[1][0].n === 0, As: c[1][1].n === 0 },
    before,
    after,
    total,
    dW,
    dS,
    fixedMix,
    within,
    comp,
    paradox,
    dec: Math.max(...[before, after, fixedMix, total, within, comp].map(digitsOf)),
  };
}

/** Rachunek bez danych (prawda świata) dla udziałów i popraw — do progu i zadań. */
/** Zdanie, gdy któraś warstwa nie ma sesji w którymś okresie. */
export const EMPTY_LAYER_TEXT = 'nie da się ocenić: jedna warstwa nie ma sesji w którymś okresie';
export const hasEmptyLayer = (c: Compare): boolean => c.empty.Bw || c.empty.Bs || c.empty.Aw || c.empty.As;

export function truthCompare(wB: number, wA: number, impW = IMPROVE, impS = IMPROVE): { before: number; after: number; total: number } {
  const before = r3(wB * WEAK_MS + (1 - wB) * STRONG_MS);
  const after = r3(wA * (WEAK_MS - impW) + (1 - wA) * (STRONG_MS - impS));
  return { before, after, total: r3(after - before) };
}

/** Najmniejszy udział słabego po (na siatce suwaka), przy którym całość pokazuje pogorszenie. */
export const MIN_SHARE_PARADOX = SHARE_GRID.find((w) => truthCompare(SHARE_BEFORE, w).total > 1e-9)!;
/** Najmniejszy udział słabego przed (na siatce), przy którym całość też pokazuje poprawę (po = SHARE_AFTER). */
export const MIN_SHARE_FIX = SHARE_GRID.find((w) => truthCompare(w, SHARE_AFTER).total < -1e-9)!;

// ───────────────────────────── pułapka 2: drobne warstwy ─────────────────────────────

export interface FineStrata {
  /** Liczba warstw w rozbiciu. */
  strata: number;
  /** Różnice średnich (po − przed) w warstwach, które mają sesje przed i po; liczba sesji przed i po. */
  diffs: number[];
  sizes: Array<[number, number]>;
}

/**
 * Te same 400 sesji z szumem losowym; każda dostaje losowo porę dnia (6 przedziałów) i dzień tygodnia.
 * 'sprzet' — 2 warstwy (tylko klasa sprzętu); 'wszystko' — 2 × 6 × 7 = 84 warstwy.
 */
export function fineStrata(rng: Rng, split: 'sprzet' | 'wszystko'): FineStrata {
  const d = drawData({ ...DEFAULT_CFG, noise: 'los' }, rng.fork(1));
  const rLab = rng.fork(2);
  const n = d.nB + d.nA;
  const pora = Array.from({ length: n }, () => rLab.int(0, FINE.pory - 1));
  const dzien = Array.from({ length: n }, () => rLab.int(0, FINE.dni - 1));
  const strata = split === 'sprzet' ? FINE.klasy : FINE.klasy * FINE.pory * FINE.dni;
  const key = (i: number): number => (split === 'sprzet' ? d.weak[i] : d.weak[i] * FINE.pory * FINE.dni + pora[i] * FINE.dni + dzien[i]);
  const sum = [new Array<number>(strata).fill(0), new Array<number>(strata).fill(0)];
  const cnt = [new Array<number>(strata).fill(0), new Array<number>(strata).fill(0)];
  for (let i = 0; i < n; i++) {
    const p = periodOf(d, i);
    sum[p][key(i)] += d.ms[i];
    cnt[p][key(i)] += 1;
  }
  const diffs: number[] = [];
  const sizes: Array<[number, number]> = [];
  for (let k = 0; k < strata; k++) {
    if (cnt[0][k] > 0 && cnt[1][k] > 0) {
      diffs.push(sum[1][k] / cnt[1][k] - sum[0][k] / cnt[0][k]);
      sizes.push([cnt[0][k], cnt[1][k]]);
    }
  }
  return { strata, diffs, sizes };
}
