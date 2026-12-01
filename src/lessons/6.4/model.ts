/**
 * Lekcja 6.4 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat: wadliwy fragment podłogi Areny. Prawdziwy środek usterki leży OFFSET m na wschód (+x) od środka
 * Areny. Każde zdarzenie przycięcia z szansą SCATTER_SHARE jest „rozproszone” (dzwon o odchyleniu SCATTER_SD
 * w obu osiach, losowany ponownie, gdy wypada poza Arenę), w przeciwnym razie leży przy usterce (dzwon CLUSTER_SD).
 *
 * Pozycje trzymamy WZGLĘDEM prawdy: (dx, dz) = pozycja − środek usterki. Prawda to więc (0, 0).
 *
 * Losowość: env.rng(STREAM_SIM) jest rodzicem; każdy dzień to jeden potomek fork(), a w nim dwa osobne
 * generatory: `main` (wybór rodzaju zdarzenia i dzwon przy usterce — stała liczba losowań na zdarzenie)
 * i `scatter` (rozproszone, z odrzucaniem). Dzięki temu pierwsze n zdarzeń dnia nie zależy od liczebności,
 * a suwak udziału rozproszonych nie przestawia pozostałych liczb.
 */
import { normalCdf, normalPdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { ZONES, zoneBox } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

const ARENA = zoneBox('arena');
/** Granice podłogi Areny (m). */
export const ARENA_X: [number, number] = [ARENA.min[0], ARENA.max[0]];
export const ARENA_Z: [number, number] = [ARENA.min[2], ARENA.max[2]];
/** Środek Areny na podłodze (x, z). */
export const ARENA_CENTER: [number, number] = (() => {
  const c = ZONES.find((z) => z.id === 'arena')!.center;
  return [c[0], c[2]];
})();
/** Odległość usterki od środka Areny (m), w stronę +x. */
export const OFFSET = 1;
/** Dzwon zdarzeń przy usterce i rozproszonych (m). */
export const CLUSTER_SD = 0.5;
export const SCATTER_SD = 2.5;
/** Udział zdarzeń rozproszonych. */
export const SCATTER_SHARE = 0.3;
/** Waga ściągania w przepisie C (ile bierzemy ze środka Areny). */
export const SHRINK = 0.5;

/** Prawdziwy środek usterki (x, z) przy danej odległości od środka Areny. */
export const truthAt = (offset: number = OFFSET): [number, number] => [ARENA_CENTER[0] + offset, ARENA_CENTER[1]];

// ───────────────────────────── przebieg ─────────────────────────────

export const STREAM_SIM = 1;
/** Zdarzeń dziennie w krokach. */
export const N0 = 10;
/** Liczebności na suwaku. */
export const N_VALUES: readonly number[] = [5, 10, 20, 50, 100, 1000];
/** Domyślne ustawienie suwaka w kroku 5. */
export const N_STEP5 = 100;
/** Liczba dni (strzałów na tarczę). */
export const DAYS = 1000;
/** Wycinek podłogi pod tarczą (m) i kratka słupków (m). */
export const PATCH = 4;
export const CELL = 0.1;
/** Pierścienie tarczy co tyle metrów. */
export const RING = 0.5;

export type Est = 'A' | 'B' | 'C';
export const ESTS: readonly Est[] = ['A', 'B', 'C'];

/**
 * Liczby kontrolne (numpy, 20 000 dni; przy 1 000 zdarzeń — 4 000 dni): [obciążenie, rozrzut, błąd łączny] w m.
 * Teksty mówią „zwykle ok.” na ich podstawie; scena pokazuje liczby z bieżącego losowania (±3%).
 */
export const ANCHORS: Record<number, Record<Est, [number, number, number]>> = {
  5: { A: [0.016, 0.751, 0.751], B: [0.004, 0.588, 0.588], C: [0.508, 0.375, 0.632] },
  10: { A: [0.014, 0.531, 0.531], B: [0.003, 0.367, 0.367], C: [0.507, 0.265, 0.572] },
  20: { A: [0.014, 0.377, 0.378], B: [0.001, 0.255, 0.255], C: [0.507, 0.189, 0.541] },
  50: { A: [0.015, 0.239, 0.239], B: [0.001, 0.163, 0.163], C: [0.507, 0.12, 0.521] },
  100: { A: [0.015, 0.169, 0.17], B: [0.002, 0.114, 0.114], C: [0.507, 0.085, 0.514] },
  1000: { A: [0.014, 0.053, 0.055], B: [0.001, 0.037, 0.037], C: [0.507, 0.027, 0.507] },
};
/** Piaskownica, n = 10: bez rozproszonych (A lepsze od B) i usterka w środku Areny (C wygrywa). */
export const ANCHOR_NO_SCATTER = { A: 0.224, B: 0.264 };
export const ANCHOR_CENTERED = { C: 0.269, Cbias: 0.002 };

/** Kolejność kroków. */
export const STEP_ORDER = ['dzien', 'tysiac', 'skladniki', 'laczny', 'liczebnosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie ─────────────────────────────

export interface World {
  /** Udział rozproszonych zdarzeń (0…1). */
  share: number;
  /** Odległość usterki od środka Areny (m). */
  offset: number;
}

export const DEFAULT_WORLD: World = { share: SCATTER_SHARE, offset: OFFSET };

/** Środek dzwonu o odchyleniu sd uciętego do [lo, hi] (wzór na średnią rozkładu normalnego uciętego). */
function truncatedMean(lo: number, hi: number, sd: number): number {
  const a = lo / sd;
  const b = hi / sd;
  return (sd * (normalPdf(a) - normalPdf(b))) / (normalCdf(b) - normalCdf(a));
}

/**
 * Stałe (nielosowe) obciążenie średniej zdarzeń, czyli przepisu A, przy dowolnej liczbie zdarzeń (m).
 * Ściana Areny ucina rozproszone zdarzenia niesymetrycznie wokół usterki, więc ich środek nie leży na usterce.
 * Przy ustawieniach domyślnych ok. 0,015 m (Python: 0,3 × średnia uciętego dzwonu = −0,0151).
 */
export function meanBiasLimit(w: World = DEFAULT_WORLD): number {
  const [tx, tz] = truthAt(w.offset);
  const dx = w.share * truncatedMean(ARENA_X[0] - tx, ARENA_X[1] - tx, SCATTER_SD);
  const dz = w.share * truncatedMean(ARENA_Z[0] - tz, ARENA_Z[1] - tz, SCATTER_SD);
  return Math.hypot(dx, dz);
}

/**
 * Zdarzenia jednego dnia: [dx0, dz0, dx1, dz1, …] względem prawdy. `day` — potomek strumienia symulacji.
 * Każde zdarzenie bierze z `main` zawsze trzy liczby: rodzaj i parę liczb na dzwon przy usterce (Box–Muller
 * z obiema współrzędnymi: cos i sin). Zdarzenie rozproszone losuje punkt z osobnego `scatter`, ponownie,
 * dopóki punkt nie leży na podłodze Areny.
 */
export function dayEvents(day: Rng, n: number, w: World): Float64Array {
  const main = day.fork();
  const scatter = day.fork();
  const [tx, tz] = truthAt(w.offset);
  const x0 = ARENA_X[0] - tx;
  const x1 = ARENA_X[1] - tx;
  const z0 = ARENA_Z[0] - tz;
  const z1 = ARENA_Z[1] - tz;
  const out = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    const u = main.float();
    let r = CLUSTER_SD * Math.sqrt(-2 * Math.log(1 - main.float()));
    let a = 2 * Math.PI * main.float();
    let x = r * Math.cos(a);
    let z = r * Math.sin(a);
    if (u < w.share) {
      for (let k = 0; k < 10_000; k++) {
        r = SCATTER_SD * Math.sqrt(-2 * Math.log(1 - scatter.float()));
        a = 2 * Math.PI * scatter.float();
        x = r * Math.cos(a);
        z = r * Math.sin(a);
        if (x >= x0 && x <= x1 && z >= z0 && z <= z1) break;
      }
    }
    out[2 * i] = x;
    out[2 * i + 1] = z;
  }
  return out;
}

/** Strzały przepisów A i B ze wszystkich dni oraz zdarzenia pierwszego dnia. */
export interface Sims {
  n: number;
  /** [x0, z0, x1, z1, …] względem prawdy, DAYS strzałów. */
  a: Float64Array;
  b: Float64Array;
  /** Zdarzenia pierwszego dnia (względem prawdy). */
  day0: Float64Array;
}

/**
 * Mediana tablicy roboczej (kolejność elementów się zmienia): wybór k-tego elementu metodą Hoare'a zamiast
 * sortowania — przy 1 000 zdarzeń dziennie i 1 000 dniach to kilka razy szybciej niż `median` z describe.ts.
 * Wynik ten sam: środkowa wartość, przy parzystej liczbie średnia dwóch środkowych.
 */
export function medianInPlace(v: Float64Array): number {
  const n = v.length;
  const kth = (k: number, lo0: number): number => {
    let lo = lo0;
    let hi = n - 1;
    while (lo < hi) {
      const pivot = v[(lo + hi) >> 1];
      let i = lo;
      let j = hi;
      while (i <= j) {
        while (v[i] < pivot) i++;
        while (v[j] > pivot) j--;
        if (i <= j) {
          const t = v[i];
          v[i] = v[j];
          v[j] = t;
          i++;
          j--;
        }
      }
      if (k <= j) hi = j;
      else if (k >= i) lo = i;
      else return v[k];
    }
    return v[k];
  };
  const hiMid = n >> 1;
  const upper = kth(hiMid, 0);
  if (n % 2 === 1) return upper;
  // przy parzystej liczbie: drugi środkowy to największy element z lewej części (wszystkie ≤ upper)
  let lower = -Infinity;
  for (let i = 0; i < hiMid; i++) if (v[i] > lower) lower = v[i];
  return (lower + upper) / 2;
}

/** Średnia i mediana współrzędnych dla zdarzeń jednego dnia. */
export function estimatesOf(ev: Float64Array): { a: [number, number]; b: [number, number] } {
  const n = ev.length / 2;
  const xs = new Float64Array(n);
  const zs = new Float64Array(n);
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < n; i++) {
    xs[i] = ev[2 * i];
    zs[i] = ev[2 * i + 1];
    sx += xs[i];
    sz += zs[i];
  }
  return { a: [sx / n, sz / n], b: [medianInPlace(xs), medianInPlace(zs)] };
}

const simCache = new Map<string, Sims>();

/**
 * `days` dni po n zdarzeń z rodzica `parent` (pamięć podręczna po kluczu `key`, gdy podany).
 * `skip` — tyle pierwszych dni pomija (dolosowanie kolejnych dni w piaskownicy).
 */
export function simulate(parent: Rng, n: number, w: World, days: number = DAYS, key?: string, skip = 0): Sims {
  if (key) {
    const hit = simCache.get(key);
    if (hit) return hit;
  }
  for (let d = 0; d < skip; d++) parent.fork();
  const a = new Float64Array(2 * days);
  const b = new Float64Array(2 * days);
  let day0: Float64Array = new Float64Array(0);
  for (let d = 0; d < days; d++) {
    const ev = dayEvents(parent.fork(), n, w);
    if (d === 0) day0 = ev;
    const e = estimatesOf(ev);
    a[2 * d] = e.a[0];
    a[2 * d + 1] = e.a[1];
    b[2 * d] = e.b[0];
    b[2 * d + 1] = e.b[1];
  }
  const out = { n, a, b, day0 };
  if (key) {
    if (simCache.size > 40) simCache.delete(simCache.keys().next().value as string);
    simCache.set(key, out);
  }
  return out;
}

/** Symulacja dla środowiska lekcji (ziarno, strumień symulacji). */
export function simsFor(env: { seed: number; rng(k?: number): Rng }, n: number, w: World = DEFAULT_WORLD): Sims {
  return simulate(env.rng(STREAM_SIM), n, w, DAYS, `${env.seed}|${n}|${w.share}|${w.offset}`);
}

/** Strzały przepisu C: (1 − waga) × średnia + waga × środek Areny (względem prawdy środek Areny to (−offset, 0)). */
export function shrinkShots(a: Float64Array, weight: number, offset: number): Float64Array {
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i += 2) {
    out[i] = (1 - weight) * a[i] + weight * -offset;
    out[i + 1] = (1 - weight) * a[i + 1];
  }
  return out;
}

// ───────────────────────────── miary przepisu ─────────────────────────────

/** Liczba „z ekranu”: zaokrąglona do d miejsc. */
export const shown = (x: number, d: number): number => Math.round(x * 10 ** d + 1e-9 * Math.sign(x)) / 10 ** d;

export interface Score {
  /** Środek grupy strzałów względem prawdy. */
  cx: number;
  cz: number;
  /** Suma kwadratów odległości strzałów od środka grupy. */
  sumSq: number;
  count: number;
  /** Wartości pokazywane (m): obciążenie i rozrzut z dwoma miejscami, błąd łączny z nich. */
  bias: number;
  spread: number;
  rmse: number;
  /** Pokazane różnice środka od prawdy (m, dwa miejsca). */
  dx: number;
  dz: number;
}

/**
 * Obciążenie = odległość środka grupy od prawdy; rozrzut = pierwiastek z (suma kwadratów odległości od środka
 * grupy / liczba strzałów); błąd łączny = pierwiastek z (obciążenie² + rozrzut²) — z liczb pokazanych na ekranie,
 * żeby rachunek na karcie zgadzał się co do cyfry. Pierwsze `count` strzałów.
 */
export function scoreOf(shots: Float64Array, count: number = shots.length / 2): Score {
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < count; i++) {
    sx += shots[2 * i];
    sz += shots[2 * i + 1];
  }
  const cx = sx / count;
  const cz = sz / count;
  let sumSq = 0;
  for (let i = 0; i < count; i++) sumSq += (shots[2 * i] - cx) ** 2 + (shots[2 * i + 1] - cz) ** 2;
  const dx = shown(cx, 2);
  const dz = shown(cz, 2);
  const bias = shown(Math.hypot(dx, dz), 2);
  const spread = shown(Math.sqrt(shown(sumSq, 2) / count), 2);
  const rmse = shown(Math.sqrt(bias * bias + spread * spread), 2);
  return { cx, cz, sumSq, count, bias, spread, rmse, dx, dz };
}

/** Przepisy z najmniejszym pokazanym błędem łącznym (remisy — wszystkie). */
export function bestOf(scores: Record<Est, Score>): Est[] {
  const m = Math.min(...ESTS.map((e) => scores[e].rmse));
  return ESTS.filter((e) => scores[e].rmse === m);
}

/** Odległość punktu (względem prawdy) od prawdy. */
export const distOf = (x: number, z: number): number => Math.hypot(x, z);

// ───────────────────────────── zadania (stałe treści) ─────────────────────────────

/** Zadanie 1: trzy tarcze z innego badania — [obciążenie, rozrzut] w m. */
export const Z1: Record<Est, [number, number]> = { A: [0, 0.6], B: [0.3, 0.4], C: [0.6, 0.1] };
/** Zadanie 2: obciążenie i rozrzut (m). */
export const Z2 = { bias: 0.4, spread: 0.3, tol: 0.01 };
/** Zadanie 3: liczebność, liczba dni na scenie (mniej niż w krokach — 1 000 zdarzeń dziennie), przedział „trafione” (m). */
export const Z3 = { n: 1000, days: 300, lo: 0.45, hi: 0.56 };
/** Błąd łączny z obciążenia i rozrzutu (dokładnie). */
export const rmseOf = (bias: number, spread: number): number => Math.sqrt(bias * bias + spread * spread);
