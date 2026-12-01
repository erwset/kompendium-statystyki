/**
 * Lekcja 1.11 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Dwa zestawy danych:
 *   - sześć sesji (stałe): obiekty w kadrze 1–6 tys., czas klatki 10, 12, 11, 13, 16, 40 ms — do liczenia ręcznie;
 *   - 200 sesji z generatora Stacji (`generateRelatedPair`, kształt `curvedIncreasing`, siła 0,9, zakrzywienie 1,5).
 *     Czas klatki = 8 ms podstawy + część rosnąca z generatora (średnia 6 ms). Przesunięcie o stałą nie zmienia
 *     żadnej korelacji, a daje realistyczne czasy (najkrótsze ok. 8 ms zamiast ułamka milisekundy).
 * Przy zakrzywieniu 0 generator daje stały czas klatki (wszystkie y równe), więc „zakrzywienie 0” to kształt prosty
 * (`linear`) z tych samych losowań — granica krzywej przy zakrzywieniu dążącym do zera (życzenie w raporcie).
 * Ten sam strumień przy innym zakrzywieniu daje te same ukryte losowania: kolejność sesji (rangi) się nie zmienia.
 */
import type { Rng } from '../../stats/rng';
import { kendallTauB, pearson, ranks, spearman } from '../../stats/describe';
import { generateRelatedPair, relatedPairTruth, type PairShape, type RelatedPairConfig } from '../../world';

// ───────────────────────────── sześć sesji ─────────────────────────────

/** Obiekty w kadrze (tysiące) sześciu sesji. */
export const SIX_X: readonly number[] = [1, 2, 3, 4, 5, 6];
/** Czas klatki (ms) sześciu sesji. */
export const SIX_Y: readonly number[] = [10, 12, 11, 13, 16, 40];
/** Ostatnia sesja „bez skoku” (krok 2: ta sama ranga). */
export const SIX_Y_ALT_LAST = 17;
export const N_SIX = SIX_X.length;

// ───────────────────────────── świat 200 sesji ─────────────────────────────

export const N_BIG = 200;
export const STRENGTH = 0.9;
export const CURVATURE = 1.5;
export const CURV = { min: 0, max: 2, step: 0.1 };
/** Siatka zakrzywień suwaka (liczona z dziesiątych części, bez błędów sumowania). */
export const CURV_GRID: readonly number[] = Array.from({ length: Math.round((CURV.max - CURV.min) / CURV.step) + 1 }, (_, k) => Math.round(CURV.min * 10 + k * CURV.step * 10) / 10);
/** Czas klatki: podstawa + część rosnąca z generatora (średnia części). */
export const FRAME_BASE_MS = 8;
export const FRAME_PART_MS = 6;
/** Kształt prosty i „brak”: średnia i rozrzut czasu klatki. */
export const FRAME_MEAN_MS = FRAME_BASE_MS + FRAME_PART_MS;
export const FRAME_SD_MS = 3;
/** Obiekty w kadrze (tysiące): średnia i rozrzut. */
export const OBJ = { mean: 5, sd: 1.2 };
/** Kształt U: odległość kamery (m). */
export const CAM_DIST = { mean: 20, sd: 5 };
/** Bot z piaskownicy: 9 tys. obiektów, 60 ms. */
export const BOT = { x: 9, y: 60 };
/** Ten sam bot w odchyleniach (dla kształtu U — na osi odległości). */
export const BOT_Z = (BOT.x - OBJ.mean) / OBJ.sd;

/** Kształty piaskownicy (bez „curved” z zakrzywieniem 0 — to prosta). */
export type Shape = 'linear' | 'curved' | 'u' | 'none';

export interface PairOpts {
  shape: Shape;
  strength: number;
  curvature: number;
  n: number;
}

export const DEFAULT_OPTS: PairOpts = { shape: 'curved', strength: STRENGTH, curvature: CURVATURE, n: N_BIG };

/** Kształt generatora Stacji dla ustawień lekcji (zakrzywienie 0 → prosta). */
export function worldShape(o: PairOpts): PairShape {
  if (o.shape === 'curved') return o.curvature > 0 ? 'curvedIncreasing' : 'linear';
  return o.shape === 'u' ? 'uShape' : o.shape;
}

export function worldConfig(o: PairOpts): Partial<RelatedPairConfig> {
  const shape = worldShape(o);
  const xs = o.shape === 'u' ? CAM_DIST : OBJ;
  return {
    n: o.n,
    shape,
    strength: o.strength,
    curvature: o.curvature,
    xMean: xs.mean,
    xSd: xs.sd,
    yMean: shape === 'curvedIncreasing' ? FRAME_PART_MS : FRAME_MEAN_MS,
    ySd: FRAME_SD_MS,
  };
}

export interface Pairs {
  x: Float64Array;
  y: Float64Array;
}

/** Pary (x, y) z generatora Stacji; przy krzywej czas klatki dostaje podstawę FRAME_BASE_MS. */
export function drawPairs(rng: Rng, o: PairOpts): Pairs {
  const cfg = worldConfig(o);
  const d = generateRelatedPair(cfg, rng);
  const y = cfg.shape === 'curvedIncreasing' ? d.y.map((v) => v + FRAME_BASE_MS) : d.y;
  return { x: d.x, y };
}

/** Prawdziwe korelacje dla ustawień (bez losowania). */
export const truth = (o: PairOpts) => relatedPairTruth(worldConfig(o));

// ───────────────────────────── korelacje i pary ─────────────────────────────

export interface Corrs {
  pearson: number;
  spearman: number;
  kendall: number;
}

export const corrs = (x: ArrayLike<number>, y: ArrayLike<number>): Corrs => ({ pearson: pearson(x, y), spearman: spearman(x, y), kendall: kendallTauB(x, y) });

export interface PairCounts {
  /** Większe x idzie z większym y. */
  concordant: number;
  /** Większe x idzie z mniejszym y. */
  discordant: number;
  /** Remis w x albo w y. */
  ties: number;
  pairs: number;
}

/** Zliczenie par zgodnych, niezgodnych i remisowych (src/stats liczy tylko tau-b, bez liczników — życzenie). */
export function pairCounts(x: ArrayLike<number>, y: ArrayLike<number>): PairCounts {
  let concordant = 0;
  let discordant = 0;
  let ties = 0;
  const n = x.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const s = (x[j] - x[i]) * (y[j] - y[i]);
      if (s > 0) concordant++;
      else if (s < 0) discordant++;
      else ties++;
    }
  }
  return { concordant, discordant, ties, pairs: (n * (n - 1)) / 2 };
}

/** Lista par (i < j) z informacją, czy są zgodne. */
export function pairList(x: ArrayLike<number>, y: ArrayLike<number>): Array<{ i: number; j: number; sign: number }> {
  const out: Array<{ i: number; j: number; sign: number }> = [];
  for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) out.push({ i, j, sign: Math.sign((x[j] - x[i]) * (y[j] - y[i])) });
  return out;
}

/** Skrót Spearmana (bez remisów): 1 − 6 × suma kwadratów różnic rang / (n × (n² − 1)). */
export function spearmanShortcut(x: ArrayLike<number>, y: ArrayLike<number>): { rx: Float64Array; ry: Float64Array; diffs: number[]; sumSq: number; n: number; value: number } {
  const rx = ranks(x);
  const ry = ranks(y);
  const diffs = Array.from(rx, (r, i) => r - ry[i]);
  const sumSq = diffs.reduce((a, d) => a + d * d, 0);
  const n = rx.length;
  return { rx, ry, diffs, sumSq, n, value: 1 - (6 * sumSq) / (n * (n * n - 1)) };
}

/** Wartość pokazana z dwoma miejscami jako liczba setnych (porównania na liczbach całkowitych). */
export const hundredths = (v: number): number => Math.round(v * 100);

/** Zadanie 4: dla każdego zakrzywienia z siatki Pearson i Spearman (te same losowania). */
export function curvatureTable(rng: () => Rng, o: Omit<PairOpts, 'curvature' | 'shape'> = DEFAULT_OPTS): Array<{ c: number; pearson: number; spearman: number }> {
  return CURV_GRID.map((c) => {
    const d = drawPairs(rng(), { ...o, shape: 'curved', curvature: c });
    return { c, pearson: pearson(d.x, d.y), spearman: spearman(d.x, d.y) };
  });
}

/** Próg zadania 4: Pearson co najmniej o tyle niższy od Spearmana (w setnych, na liczbach pokazanych). */
export const GAP = 0.3;
export const meetsGap = (r: { pearson: number; spearman: number }): boolean => hundredths(r.spearman) - hundredths(r.pearson) >= hundredths(GAP);

// ───────────────────────────── predykcja kroku 1 ─────────────────────────────

/** Granice odpowiedzi: „prawie nigdy” poniżej 1 pary na 20, „często” od 1 pary na 3. */
export const RARE_SHARE = 1 / 20;
export const OFTEN_SHARE = 1 / 3;
export type HowOften = 'nigdy' | 'czasem' | 'czesto';
export const howOften = (share: number): HowOften => (share < RARE_SHARE ? 'nigdy' : share < OFTEN_SHARE ? 'czasem' : 'czesto');

// ───────────────────────────── strumienie, ziarno, kroki ─────────────────────────────

/** Strumień świata kroków (i sceny zadania 4 — te same losowania). */
export const STREAM_STEPS = 1;
export const STREAM_SB = 11;
export const STREAM_TRAP2 = 21;

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/1.11.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_1_11 = 24;

export const STEP_ORDER = ['krzywa', 'rangi', 'spearman', 'kendall', 'znowu', 'u', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
