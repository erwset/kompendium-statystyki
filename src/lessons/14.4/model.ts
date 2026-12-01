/**
 * Lekcja 14.4 „Dlaczego brakuje danych” — świat i rachunki (bez tekstów).
 *
 * Świat kroków jest STAŁY: 1 000 sesji ułożonych tak, żeby rachunki ze specyfikacji wychodziły co do sztuki.
 * W każdej podgrupie (sprzęt × awaria) czasy to średnia + symetryczne odchyłki z kwantyli dzwonu
 * (zaokrąglone do 0,1 ms), więc średnia podgrupy jest dokładna, a usunięcie symetrycznej pary jej nie zmienia.
 * Braki zależne od sprzętu i od wartości są wybrane deterministycznie; braki zupełnie losowe — z losowania
 * (applyMissingCompletelyAtRandom), bo właśnie tym są.
 */
import type { Env } from '../../engine/types';
import { normalQuantile } from '../../stats/dist';
import { applyMissingCompletelyAtRandom } from '../../stats/missing';

export const DEFAULT_SEED_144 = 144;
export const STREAM_MCAR = 1, STREAM_T3 = 2, STREAM_SANDBOX = 3, STREAM_WEEKS = 4, STREAM_TRAP = 5;
/** Miejsca po przecinku: czas klatki sesji i średnie (ms). */
export const DIGITS = 1;

export interface WorldConfig {
  nWeak: number; nStrong: number; crashWeak: number; crashStrong: number;
  /** Średnie podgrup: słaby bez awarii, słaby z awarią, mocny bez awarii, mocny z awarią (ms). */
  means: readonly [number, number, number, number];
  sds: readonly [number, number, number, number];
}
export const WORLD_CFG: WorldConfig = { nWeak: 300, nStrong: 700, crashWeak: 60, crashStrong: 35, means: [25, 50, 14, 34], sds: [4, 6, 3, 5] };
export const MCAR_RATE = 0.19;
export const MAR_RATE_WEAK = 0.4, MAR_RATE_STRONG = 0.1;
/** Zadanie 2: braki zależne od sprzętu 50% / 20%. Zadanie 3: awaria gubi log w połowie przypadków. */
export const Z2_RATE_WEAK = 0.5, Z2_RATE_STRONG = 0.2, T3_CRASH_LOSS = 0.5;

export interface World {
  n: number;
  values: readonly number[];
  /** 1 = słaby sprzęt, 0 = mocny. */
  weak: readonly number[];
  crash: readonly number[];
  /** Podgrupa wiersza 0…3 (kolejność jak WorldConfig.means) i numer w podgrupie (od najmniejszej odchyłki). */
  group: readonly number[];
  rank: readonly number[];
  sizes: readonly [number, number, number, number];
}

/** Odchyłki z kwantyli dzwonu, symetryczne co do znaku, zaokrąglone do 0,1 (w dziesiątych częściach ms). */
export function offsetTenths(count: number, sdMs: number): number[] {
  return Array.from({ length: count }, (_, j) => {
    const q = normalQuantile((j + 0.5) / count) * sdMs;
    return Math.sign(q) * Math.round(Math.abs(q) * 10);
  });
}

export function buildWorld(cfg: WorldConfig): World {
  const sizes = [cfg.nWeak - cfg.crashWeak, cfg.crashWeak, cfg.nStrong - cfg.crashStrong, cfg.crashStrong] as const;
  const values: number[] = [], weak: number[] = [], crash: number[] = [], group: number[] = [], rank: number[] = [];
  sizes.forEach((c, g) => {
    const off = offsetTenths(c, cfg.sds[g]);
    for (let j = 0; j < c; j++) {
      values.push(Math.round(cfg.means[g] * 10 + off[j]) / 10);
      weak.push(g < 2 ? 1 : 0); crash.push(g % 2); group.push(g); rank.push(j);
    }
  });
  return { n: values.length, values, weak, crash, group, rank, sizes };
}

export const WORLD = buildWorld(WORLD_CFG);
export const N = WORLD.n;
export const N_WEAK = WORLD_CFG.nWeak, N_STRONG = WORLD_CFG.nStrong;
export const N_CRASH = WORLD_CFG.crashWeak + WORLD_CFG.crashStrong;

/** Indeksy wierszy podgrupy g. */
const rowsOf = (g: number): number[] => WORLD.group.flatMap((q, i) => (q === g ? [i] : []));
/** k par (j, c − 1 − j) rozłożonych równo po podgrupie — symetryczne, więc nie zmieniają jej średniej. */
function evenPairs(rows: readonly number[], k: number): number[] {
  const c = rows.length, pairs = Math.floor(c / 2), out: number[] = [];
  for (let p = 0; p < pairs; p++) if (Math.floor(((p + 1) * k) / pairs) > Math.floor((p * k) / pairs)) out.push(rows[p], rows[c - 1 - p]);
  return out;
}

/**
 * Braki zależne od sprzętu: 40% słabych i 10% mocnych. Słaby: 48 par bez awarii + 12 par z awarią (120).
 * Mocny: 70 = 66,5 + 3,5 — par nie da się podzielić, więc 2 pary z awarią (4) + 32 pary bez awarii (64)
 * + 2 pojedyncze wiersze bez awarii z odchyłkami dającymi razem −10 ms; usunięte sumują się do 70 × 15 ms,
 * więc średnia widocznych mocnych wynosi dokładnie 15 ms.
 */
function buildMarObserved(): number[] {
  const miss = new Set<number>([
    ...evenPairs(rowsOf(0), Math.round(WORLD.sizes[0] * MAR_RATE_WEAK / 2)),
    ...evenPairs(rowsOf(1), Math.round(WORLD.sizes[1] * MAR_RATE_WEAK / 2)),
    ...evenPairs(rowsOf(3), 2),
  ]);
  const ok = rowsOf(2), pairsOk = evenPairs(ok, 32);
  pairsOk.forEach((i) => miss.add(i));
  const base = WORLD_CFG.means[2] * 10;
  const free = ok.filter((i) => !miss.has(i));
  const tenths = (i: number): number => Math.round(WORLD.values[i] * 10) - base;
  const missStrong = Math.round(N_STRONG * MAR_RATE_STRONG);
  const removedSum = [...miss].filter((i) => WORLD.weak[i] === 0).reduce((a, i) => a + Math.round(WORLD.values[i] * 10), 0);
  const strongMeanTenths = (WORLD.sizes[2] * WORLD_CFG.means[2] + WORLD.sizes[3] * WORLD_CFG.means[3]) * 10 / N_STRONG;
  const need = Math.round(missStrong * strongMeanTenths) - removedSum - 2 * base; // brakujące odchyłki dwóch wierszy
  let best: [number, number] | null = null;
  for (let a = 0; a < free.length; a++) for (let b = a + 1; b < free.length; b++) {
    if (tenths(free[a]) + tenths(free[b]) !== need) continue;
    if (!best || Math.abs(tenths(free[a]) - tenths(free[b])) < Math.abs(tenths(best[0]) - tenths(best[1]))) best = [free[a], free[b]];
  }
  if (!best) throw new Error('14.4: brak pary wierszy do braków zależnych od sprzętu');
  miss.add(best[0]); miss.add(best[1]);
  return WORLD.values.map((_, i) => (miss.has(i) ? 0 : 1));
}
export const MAR_OBSERVED: readonly number[] = buildMarObserved();
export const MNAR_OBSERVED: readonly number[] = WORLD.crash.map((c) => 1 - c);
export const FULL_OBSERVED: readonly number[] = WORLD.values.map(() => 1);

export interface Summary {
  n: number; nWeak: number; nStrong: number;
  missing: number; missWeak: number; missStrong: number;
  visible: number; visWeak: number; visStrong: number;
  sumAll: number; sumVisible: number; sumVisWeak: number; sumVisStrong: number;
  /** Średnia z pełnych wierszy, średnie widocznych w grupach, po przeliczeniu na skład, prawda (NaN, gdy brak danych). */
  cc: number; meanVisWeak: number; meanVisStrong: number; reweighted: number; truth: number;
}

export function summarize(values: readonly number[], weak: readonly number[], observed: ArrayLike<number>): Summary {
  let nWeak = 0, missWeak = 0, missStrong = 0, sumAll = 0, sumVisWeak = 0, sumVisStrong = 0;
  for (let i = 0; i < values.length; i++) {
    sumAll += values[i];
    if (weak[i]) nWeak++;
    if (observed[i]) { if (weak[i]) sumVisWeak += values[i]; else sumVisStrong += values[i]; }
    else if (weak[i]) missWeak++; else missStrong++;
  }
  const n = values.length, nStrong = n - nWeak, visWeak = nWeak - missWeak, visStrong = nStrong - missStrong;
  const visible = visWeak + visStrong, sumVisible = sumVisWeak + sumVisStrong;
  const meanVisWeak = visWeak > 0 ? sumVisWeak / visWeak : NaN, meanVisStrong = visStrong > 0 ? sumVisStrong / visStrong : NaN;
  const reweighted = nWeak === 0 ? meanVisStrong : nStrong === 0 ? meanVisWeak : (nWeak * meanVisWeak + nStrong * meanVisStrong) / n;
  return {
    n, nWeak, nStrong, missing: missWeak + missStrong, missWeak, missStrong, visible, visWeak, visStrong,
    sumAll, sumVisible, sumVisWeak, sumVisStrong, cc: visible > 0 ? sumVisible / visible : NaN, meanVisWeak, meanVisStrong, reweighted, truth: sumAll / n,
  };
}

export const worldSummary = (observed: ArrayLike<number>): Summary => summarize(WORLD.values, WORLD.weak, observed);
export const FULL = worldSummary(FULL_OBSERVED);
export const MAR = worldSummary(MAR_OBSERVED);
export const MNAR = worldSummary(MNAR_OBSERVED);
export const TRUTH = FULL.truth;
/** Średnie podgrup bez braków: [słaby, mocny] i [słaby bez awarii, mocny bez awarii]. */
export const GROUP_MEAN_WEAK = FULL.sumVisWeak / N_WEAK, GROUP_MEAN_STRONG = FULL.sumVisStrong / N_STRONG;

/** Braki zupełnie losowe na świecie kroków: maska widoczności z losowania. */
export function drawMcarObserved(env: Env): number[] {
  return Array.from(applyMissingCompletelyAtRandom(WORLD.values, MCAR_RATE, env.rng(STREAM_MCAR)).observed);
}

/** Zadanie 3: każda sesja z awarią gubi log z szansą T3_CRASH_LOSS (jedna liczba losowa na wiersz). */
export function drawHalfCrashObserved(env: Env): number[] {
  const r = env.rng(STREAM_T3);
  return WORLD.crash.map((c) => (r.float() < T3_CRASH_LOSS && c === 1 ? 0 : 1));
}
/** Oczekiwana średnia z pełnych wierszy w zadaniu 3 (zgubiona połowa awarii w każdej grupie). */
export const T3_EXPECTED = (() => {
  const keep = (g: number): number => WORLD.sizes[g] * (g % 2 ? 1 - T3_CRASH_LOSS : 1);
  let s = 0, c = 0;
  for (let g = 0; g < 4; g++) { s += keep(g) * WORLD_CFG.means[g]; c += keep(g); }
  return s / c;
})();

/** Werdykt predykcji z kroku 7: nazwana pomyłka (prawda 19,5 — „mało brakuje, więc bez zmian”) zawsze „daleko”. */
export function verdictMnar(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - MNAR.cc);
  if (d <= 0.3) return 'trafione';
  if (Math.abs(g - TRUTH) <= d) return 'daleko';
  return d <= 1.5 ? 'blisko' : 'daleko';
}
/** Werdykt zadania 3: nazwane pomyłki 19,5 (prawda) i 16,9 (jak przy wszystkich zgubionych) zawsze „daleko”. */
export function verdictHalf(g: number, truthOfScene: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truthOfScene);
  if (d <= 0.4) return 'trafione';
  if (Math.abs(g - TRUTH) <= d || Math.abs(g - MNAR.cc) <= d) return 'daleko';
  return d <= 1 ? 'blisko' : 'daleko';
}

/** Bloki godzin dla pułapki 2: w każdej komórce (sprzęt × brak) wiersze rozdzielone po kolei na 4 bloki po 6 godzin. */
export const HOUR_BLOCKS = 4;
export const HOUR_BLOCK: readonly number[] = (() => {
  const counters = new Map<string, number>();
  return WORLD.values.map((_, i) => {
    const key = `${WORLD.weak[i]}-${MAR_OBSERVED[i]}`, c = counters.get(key) ?? 0;
    counters.set(key, c + 1);
    return c % HOUR_BLOCKS;
  });
})();

/** Odsetek braków w podzbiorze wierszy (po kluczu). */
export function missingShareBy(keyOf: (i: number) => number, groups: number, observed: ArrayLike<number>): Array<{ rows: number; missing: number }> {
  const out = Array.from({ length: groups }, () => ({ rows: 0, missing: 0 }));
  for (let i = 0; i < observed.length; i++) { const o = out[keyOf(i)]; o.rows++; if (!observed[i]) o.missing++; }
  return out;
}

/** Próg animacji „bladnięcia” wiersza: rozrzucony złotym podziałem, 0…0,9. */
export const fadeAt = (i: number): number => ((i * 0.6180339887498949) % 1) * 0.9;
