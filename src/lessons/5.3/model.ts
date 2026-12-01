/**
 * Lekcja 5.3 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Populacja: 400 sesji Warsztatu z ukończonym zadaniem. Czas wykonania zadania (min) bierze się z generatorów
 * Stacji: kształt lekko prawoskośny (durationsFromZ z małym rozrzutem), pora zakończenia z rytmu doby
 * (drawSessionLog → startMin), a tłok w Warsztacie wydłuża zadanie (CROWD_MIN × rytm doby w tej godzinie) — stąd
 * nocne i poranne sesje są krótsze (pułapka 3). Na koniec wartości są standaryzowane: średnia populacji
 * = 15,0 min i odchylenie standardowe (dzielone przez N − 1) = 4,0 min przy każdym ziarnie.
 *
 * Losowania:
 *   - krok 2: jedna próba ze zwracaniem (simpleRandomSample z replace, kolejność losowania zachowana);
 *   - krok 3: tasowanie całej listy (rng.shuffle — Fisher–Yates) i pierwsze 100;
 *   - kroki 5–8: po 1 000 prób każdym sposobem; próba numer j bierze j-tego potomka (fork) strumienia
 *     STREAM_MANY_WITH albo STREAM_MANY_WITHOUT. Przy innej liczebności (suwak w kroku 7) te same światy losują
 *     dalej, więc przy n = 100 suwak daje dokładnie histogramy z kroku 5.
 */
import { mean, sd } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { finitePopulationCorrection, simpleRandomSample } from '../../stats/sampling';
import { HOURLY_RHYTHM, drawSessionLog, drawStandardNormals, durationsFromZ } from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Liczba sesji Warsztatu z ukończonym zadaniem (populacja z pytania). */
export const POP_N = 400;
/** Średnia i odchylenie standardowe populacji po standaryzacji (min). */
export const TRUE_MEAN = 15;
export const TRUE_SD = 4;
/** Kształt przed standaryzacją: mediana i rozrzut w skali logarytmicznej (lekka prawoskośność). */
const SHAPE = { median: 10, sigma: 0.3 };
/** Ile minut dokłada tłok: czas zadania rośnie o CROWD_MIN × rytm doby w godzinie zakończenia. */
const CROWD_MIN = 1.2;

// ───────────────────────────── przebieg ─────────────────────────────

/** Ile nagrań oglądamy (liczebność próby) i populacja kolegi (sesje z miesiąca). */
export const SAMPLE_N = 100;
export const OTHER_POP = 40_000;
/** Liczba prób każdym sposobem w krokach 5–8. */
export const REPS = 1000;
/** Oś histogramów średnich (min) i szerokość koszyka; koszyki są wyśrodkowane na wielokrotnościach BIN. */
export const AXIS: [number, number] = [13.5, 16.5];
export const BIN = 0.1;
/** Suwak liczebności próby w kroku 7. */
export const N_SLIDER = { min: 10, max: POP_N, step: 10 };
/** Udział populacji, od którego poprawka zaczyna się liczyć (krok 8, „powyżej ok. 5–10%”). */
export const FRACTION_MATTERS: [number, number] = [0.05, 0.1];
/** Zakres „środkowych 95%” wyników losowania (zakres liczby powtórek i różnych sesji). */
export const MIDDLE_SHARE = 0.95;
/** Różnica symulacji od wzoru, poniżej której piszemy „poniżej 0,5%”. */
export const GAP_TINY = 0.005;
/** Krok 2: typ uznajemy za trafiony, gdy leży najwyżej tyle od wyniku albo od średniej z rachunku… */
export const GUESS_HIT = 3;
/** …a za bliski — gdy najwyżej tyle. */
export const GUESS_NEAR = 6;

export const STREAM_POP = 0;
export const STREAM_WITH = 1;
export const STREAM_SRS = 2;
export const STREAM_MANY_WITH = 3;
export const STREAM_MANY_WITHOUT = 4;
export const STREAM_TRAP = 10;
export const STREAM_TASK = 20;
export const STREAM_SANDBOX = 30;

/** Kolejność kroków (id). Teksty odwołują się do numerów przez stepNo. */
export const STEP_ORDER = ['populacja', 'ze-zwracaniem', 'bez-zwracania', 'jedna', 'tysiac', 'wzor', 'poprawka', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── populacja ─────────────────────────────

export interface Workshop {
  /** Czas wykonania zadania w każdej sesji (min). */
  time: Float64Array;
  /** Minuta doby, w której sesja ukończyła zadanie (0…1439); bez pory dnia — same zera. */
  finishMin: Uint16Array;
}

/** Standaryzacja: średnia TRUE_MEAN, odchylenie (N − 1) TRUE_SD. */
function standardize(raw: Float64Array): Float64Array {
  const m = mean(raw);
  const s = sd(raw);
  return Float64Array.from(raw, (v) => TRUE_MEAN + (TRUE_SD * (v - m)) / s);
}

/**
 * Sesje Warsztatu. `clock` — czy dołożyć porę zakończenia i tłok (populacja kroków i pułapki 3);
 * bez niej (piaskownica, pułapka 1) generator jest tańszy, a kształt i dwie liczby te same.
 */
export function drawWorkshop(n: number, rng: Rng, clock = true): Workshop {
  const raw = durationsFromZ(drawStandardNormals(n, rng), SHAPE.median, SHAPE.sigma);
  const finishMin = new Uint16Array(n);
  if (clock) {
    const log = drawSessionLog(n, rng);
    for (let i = 0; i < n; i++) {
      finishMin[i] = log.startMin[i];
      raw[i] += CROWD_MIN * HOURLY_RHYTHM[Math.floor(finishMin[i] / 60)];
    }
  }
  return { time: standardize(raw), finishMin };
}

// ───────────────────────────── losowania ─────────────────────────────

/** Próba ze zwracaniem: numery w kolejności losowania (ta sama sesja może wypaść kilka razy). */
export function drawWithReplacement(N: number, n: number, rng: Rng): Uint16Array {
  return Uint16Array.from(simpleRandomSample(N, n, rng, true).indices);
}

/** Próba bez zwracania przez tasowanie: przetasuj całą listę numerów i weź pierwsze n. */
export function drawByShuffle(N: number, n: number, rng: Rng): Uint16Array {
  const order = Uint32Array.from({ length: N }, (_, i) => i);
  rng.shuffle(order);
  return Uint16Array.from(order.subarray(0, n));
}

/**
 * Średnie z `reps` prób po n z populacji `values`. Próba j losuje z j-tego potomka `parent.fork()`.
 * Bez zwracania — częściowe tasowanie Fishera–Yatesa (pierwsze n pozycji) z cofnięciem zamian, ze zwracaniem —
 * n razy jeden numer z całej puli. `from`/`to` — zakres numerów prób (liczenie porcjami w piaskownicy);
 * `parent` ma być świeży (env.rng(strumień)) — próby przed `from` tylko przesuwają generator.
 */
export function sampleMeans(values: ArrayLike<number>, n: number, reps: number, replace: boolean, parent: Rng, out?: Float64Array, from = 0, to = reps): Float64Array {
  const N = values.length;
  const res = out ?? new Float64Array(reps);
  const perm = replace ? null : Uint32Array.from({ length: N }, (_, i) => i);
  const swaps = replace ? null : new Uint32Array(n);
  for (let j = 0; j < to; j++) {
    const r = parent.fork();
    if (j < from) continue; // ta próba policzona wcześniej — tylko przesuwamy generator
    let s = 0;
    if (perm && swaps) {
      for (let k = 0; k < n; k++) {
        const m = r.int(k, N - 1);
        swaps[k] = m;
        const t = perm[k];
        perm[k] = perm[m];
        perm[m] = t;
        s += values[perm[k]];
      }
      for (let k = n - 1; k >= 0; k--) {
        const m = swaps[k];
        const t = perm[k];
        perm[k] = perm[m];
        perm[m] = t;
      }
    } else {
      for (let k = 0; k < n; k++) s += values[r.int(0, N - 1)];
    }
    res[j] = s / n;
  }
  return res;
}

// ───────────────────────────── miary i rachunki bez losowania ─────────────────────────────

/** Liczba różnych numerów w próbie. */
export function distinctCount(idx: ArrayLike<number>): number {
  return new Set(Array.from(idx)).size;
}

/** Ile razy wypadła każda sesja (tablica długości N). */
export function hitCounts(idx: ArrayLike<number>, N: number): Uint16Array {
  const c = new Uint16Array(N);
  for (let i = 0; i < idx.length; i++) c[idx[i]]++;
  return c;
}

/** Szansa, że dana sesja nie trafi ani razu w `draws` losowaniach ze zwracaniem z N: (1 − 1/N)^draws. */
export const missChance = (N: number, draws: number): number => Math.pow(1 - 1 / N, draws);
/** Oczekiwana liczba różnych sesji: N × (1 − (1 − 1/N)^draws). */
export const expectedDistinct = (N: number, draws: number): number => N * (1 - missChance(N, draws));
/** Oczekiwana liczba powtórzeń: losowania − oczekiwana liczba różnych. */
export const expectedRepeats = (N: number, draws: number): number => draws - expectedDistinct(N, draws);

/**
 * Rozkład liczby różnych sesji po `draws` losowaniach ze zwracaniem z N (rachunek krok po kroku, bez losowania):
 * po każdym losowaniu albo trafiamy w sesję już widzianą (szansa k / N), albo w nową. dist[k] = szansa k różnych.
 */
export function distinctDistribution(N: number, draws: number): Float64Array {
  let p = new Float64Array(N + 1);
  p[0] = 1;
  for (let j = 0; j < draws; j++) {
    const q = new Float64Array(N + 1);
    for (let k = 0; k <= Math.min(j, N); k++) {
      if (p[k] === 0) continue;
      q[k] += (p[k] * k) / N;
      if (k < N) q[k + 1] += (p[k] * (N - k)) / N;
    }
    p = q;
  }
  return p;
}

/** Zakres, w którym wypada środkowe `share` wyników (np. 0,95) — kwantyle rozkładu dyskretnego. */
export function middleOf(dist: ArrayLike<number>, share = MIDDLE_SHARE): [number, number] {
  const lo = (1 - share) / 2;
  let acc = 0;
  let a = 0;
  for (let k = 0; k < dist.length; k++) {
    acc += dist[k];
    if (acc >= lo) {
      a = k;
      break;
    }
  }
  acc = 0;
  for (let k = dist.length - 1; k >= 0; k--) {
    acc += dist[k];
    if (acc >= lo) return [a, k];
  }
  return [a, dist.length - 1];
}

/** Błąd standardowy średniej bez poprawki: odchylenie / pierwiastek z liczebności próby. */
export const seMean = (sdValue: number, n: number): number => sdValue / Math.sqrt(n);
/** Poprawka na skończoną populację (mnożnik błędu): pierwiastek z (1 − n / N). */
export const fpc = (n: number, N: number): number => finitePopulationCorrection(n, N).standardErrorFactor;
/** Frakcja próbkowania n / N. */
export const fraction = (n: number, N: number): number => finitePopulationCorrection(n, N).samplingFraction;

/** Rozrzut wyników (odchylenie standardowe z dzieleniem przez liczbę wyników) i suma kwadratów odległości. */
export function spread(xs: ArrayLike<number>): { sumSq: number; sd: number; mean: number } {
  const m = mean(xs);
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return { sumSq: ss, sd: Math.sqrt(ss / xs.length), mean: m };
}

/** Wartość zaokrąglona do d miejsc — liczba „z ekranu”, żeby rachunki z pokazanych liczb się zgadzały. */
export const shown = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

/** Numer koszyka histogramu średnich (koszyki wyśrodkowane na AXIS[0] + k × BIN); poza osią — −1. */
export function binOf(v: number, axis: [number, number] = AXIS, bin: number = BIN): number {
  const k = Math.round((v - axis[0]) / bin);
  const last = Math.round((axis[1] - axis[0]) / bin);
  return k < 0 || k > last ? -1 : k;
}

/** Liczby w koszykach (pierwsze `count` wartości) i liczba wartości poza osią. */
export function binCountsOf(values: ArrayLike<number>, count: number, axis: [number, number] = AXIS, bin: number = BIN): { counts: Uint32Array; outside: number } {
  const counts = new Uint32Array(Math.round((axis[1] - axis[0]) / bin) + 1);
  let outside = 0;
  const n = Math.min(count, values.length);
  for (let i = 0; i < n; i++) {
    const k = binOf(values[i], axis, bin);
    if (k < 0) outside++;
    else counts[k]++;
  }
  return { counts, outside };
}

// ───────────────────────────── pułapki i zadania (stałe treści) ─────────────────────────────

/** Pułapka 1: dwie strefy i ten sam procent próby. */
export const TRAP1 = { tunnel: 200, hall: 8000, pct: 5 };
/** Pułapka 3: ile pierwszych wierszy tabeli bierzemy. */
export const TRAP3_ROWS = SAMPLE_N;

/** Zadanie 1: scenariusze (n z N) i próg „więcej niż 5%”. */
export const Z1 = {
  threshold: 0.05,
  a: { n: SAMPLE_N, N: POP_N },
  b: { n: 500, N: 10_000 },
  c: { n: 30, N: 40 },
  d: { n: 2000, N: 2_000_000 },
  e: { n: 1000, N: 1200 },
};
/** Zadanie 2: Taras. */
export const Z2 = { N: 1200, sd: 6, n: 300, tol: 0.005 };
/** Zadanie 3: ile razy losujemy ze zwracaniem z ilu sesji (połowa populacji — inna liczba niż w pułapce 2). */
export const Z3 = { N: POP_N, draws: POP_N / 2 };
/** Zadanie 5: liczby z wniosku. */
export const Z5 = { n: SAMPLE_N, N: POP_N, big: OTHER_POP };
/** Ściąga: ziarno w kodzie. */
export const CODE_SEED = 2026;
