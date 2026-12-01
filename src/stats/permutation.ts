/**
 * Test permutacyjny (permutation test) dla dwóch grup: „przed" i „po".
 *
 * Algorytm słownie:
 *   1. miara dla każdej grupy (średnia, mediana, 95. percentyl albo dowolna funkcja),
 *      różnica = miara(po) − miara(przed)                                  — to wynik zaobserwowany;
 *   2. sceptyk mówi: „etykiety przed/po nic nie znaczą". Jeśli ma rację, każdy przydział etykiet
 *      do tych samych wartości był równie możliwy — więc tasujemy etykiety (liczebności grup zostają)
 *      i liczymy różnicę jeszcze raz. Powtarzamy np. 10 000 razy: to „co potrafi sam przypadek";
 *   3. wartość p = (liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1).
 *      „+1" to wynik zaobserwowany: on też jest jednym z możliwych przydziałów etykiet.
 *
 * Co tasujemy: to, co było naprawdę niezależne. Domyślnie pojedyncze wartości; gdy podasz `units`
 * (np. numer sesji każdej próbki), tasowany jest przydział CAŁYCH JEDNOSTEK do „przed/po" —
 * wszystkie próbki jednej sesji idą razem, a liczba sesji w każdej grupie się nie zmienia.
 *
 * Trzy pytania (alternative):
 *   'two-sided' — „inaczej":  skrajne są różnice co najmniej tak DALEKIE OD ZERA jak zaobserwowana,
 *   'less'      — „mniejsze": skrajne są różnice ≤ zaobserwowanej (po jest mniejsze niż przed),
 *   'greater'   — „większe":  skrajne są różnice ≥ zaobserwowanej.
 *
 * ── Zgodność ze scipy.stats.permutation_test (scipy 1.18, permutation_type='independent') ──
 *   • jednostronne: identyczna definicja; „+1" w liczniku i mianowniku w wersji losowej,
 *     bez „+1" w wersji dokładnej (wszystkie podziały) — tak samo jak w scipy;
 *   • dwustronne: INNA definicja. scipy liczy 2 × mniejsza z dwóch wartości jednostronnych (obcięte do 1).
 *     Tutaj, zgodnie z planem lekcji 7.1, liczymy tasowania z |różnicą| ≥ |zaobserwowanej|.
 *     Gdy rozkład różnic z tasowań jest symetryczny wokół zera (równe grupy), obie definicje dają to samo;
 *     przy nierównych grupach i skośnych danych mogą się różnić. Konwencję scipy liczy `pValueDoubled`;
 *   • remisy: scipy uznaje za remis różnice odległe od zaobserwowanej o mniej niż 100 × epsilon × |zaobserwowana|.
 *     To zawodzi, gdy zaobserwowana różnica jest mała w porównaniu z samymi wartościami (w skrajności równa 0:
 *     tolerancja wynosi wtedy 0 i remisy różniące się błędem zaokrągleń przepadają). Dlatego tolerancję
 *     liczymy względem większej z liczb: |różnica|, |miara(przed)|, |miara(po)| — patrz `tieTolerance`.
 *     Dla danych, w których reguła scipy działa, wyniki są identyczne (tests/stats/permutation.test.ts).
 */
import type { Rng } from './rng';
import { mean, medianSorted, percentileSorted } from './describe';
import { choose } from './prob';

/**
 * Miara liczona w każdej grupie. Własna funkcja dostaje tablicę ROBOCZĄ z wartościami jednej grupy:
 * wolno ją sortować w miejscu, nie wolno jej przechowywać (zostanie nadpisana przy następnym tasowaniu).
 */
export type Statistic = 'mean' | 'median' | 'p95' | ((values: Float64Array) => number);

/** 'two-sided' = „inaczej", 'less' = „mniejsze", 'greater' = „większe". */
export type Alternative = 'two-sided' | 'less' | 'greater';

/** Numer jednostki (np. sesji) dla każdej wartości — osobno dla „przed" i „po". Jednostka należy do jednej grupy. */
export interface Units {
  before: ArrayLike<number>;
  after: ArrayLike<number>;
}

export interface PermutationOptions {
  /** Generator losowy (src/stats/rng.ts). Ten sam stan generatora → te same tasowania. */
  rng: Rng;
  /** Liczba tasowań (domyślnie 10 000). */
  resamples?: number;
  /** Miara (domyślnie średnia). */
  statistic?: Statistic;
  /** Pytanie: „inaczej" (domyślnie), „mniejsze" albo „większe". */
  alternative?: Alternative;
  /** Tasowanie całych jednostek zamiast pojedynczych wartości. */
  units?: Units;
}

export interface ExactOptions {
  statistic?: Statistic;
  alternative?: Alternative;
  units?: Units;
  /** Górna granica liczby podziałów (domyślnie 1 000 000) — powyżej niej użyj wersji losowej. */
  maxPartitions?: number;
}

export interface PermutationResult {
  /** Różnica zaobserwowana: miara(po) − miara(przed). */
  observed: number;
  /** Różnice z tasowań W KOLEJNOŚCI powstawania (w teście dokładnym: w kolejności wyliczania podziałów). */
  diffs: Float64Array;
  /** Liczba tasowań (= diffs.length). */
  resamples: number;
  /** Liczba tasowań co najmniej tak skrajnych jak wynik zaobserwowany. */
  extreme: number;
  /** Wersja losowa: (extreme + 1) / (resamples + 1). Wersja dokładna: extreme / resamples. */
  pValue: number;
  alternative: Alternative;
  /** Prawda, gdy `diffs` zawiera WSZYSTKIE możliwe podziały (test dokładny). */
  exact: boolean;
  /** Tolerancja remisów użyta przy liczeniu `extreme` (patrz `tieTolerance`). */
  tolerance: number;
}

// ───────────────────────────── miara i różnica ─────────────────────────────

function statisticFunction(statistic: Statistic): (values: Float64Array) => number {
  if (typeof statistic === 'function') return statistic;
  switch (statistic) {
    case 'mean':
      return mean;
    case 'median':
      return (values) => medianSorted(values.sort());
    case 'p95':
      return (values) => percentileSorted(values.sort(), 95);
    default:
      throw new Error(`test permutacyjny: nieznana miara ${String(statistic)}`);
  }
}

/** Miara jednej grupy (na kopii — wejście zostaje nietknięte). */
export function groupStatistic(values: ArrayLike<number>, statistic: Statistic = 'mean'): number {
  return statisticFunction(statistic)(Float64Array.from(values as ArrayLike<number>));
}

/**
 * Różnica zaobserwowana.
 * Wzór słowny: różnica = miara(po) − miara(przed). Ujemna znaczy: po jest mniej.
 */
export function difference(before: ArrayLike<number>, after: ArrayLike<number>, statistic: Statistic = 'mean'): number {
  return groupStatistic(after, statistic) - groupStatistic(before, statistic);
}

// ───────────────────────────── remisy i wartość p ─────────────────────────────

/**
 * Tolerancja remisów. Dwie różnice, które matematycznie są równe, w komputerze potrafią się różnić
 * na ostatnim miejscu (np. 0,1 + 0,2 ≠ 0,3). Żeby takie „prawie remisy" liczyły się jako remisy,
 * porównujemy z zapasem:
 *   tolerancja = 100 × epsilon maszynowy × największa z liczb: |różnica zaobserwowana|, skala.
 * Bez `scale` to dokładnie reguła scipy. `scale` (u nas: większa z |miara(przed)|, |miara(po)|)
 * ratuje przypadek, gdy różnica jest mała albo zerowa, a same wartości duże.
 */
export function tieTolerance(observed: number, scale = 0): number {
  return 100 * Number.EPSILON * Math.max(Math.abs(observed), Math.abs(scale));
}

/**
 * Ile spośród pierwszych `first` tasowań jest co najmniej tak skrajnych jak wynik zaobserwowany.
 *   „większe":  różnica z tasowania ≥ zaobserwowana,
 *   „mniejsze": różnica z tasowania ≤ zaobserwowana,
 *   „inaczej":  |różnica z tasowania| ≥ |zaobserwowana|   (odległość od zera, w dowolną stronę).
 * Wszystkie porównania z tolerancją remisów (domyślnie reguła scipy: `tieTolerance(observed)`).
 */
export function countExtreme(
  diffs: ArrayLike<number>,
  observed: number,
  alternative: Alternative = 'two-sided',
  first: number = diffs.length,
  tolerance: number = tieTolerance(observed),
): number {
  const k = Math.min(first, diffs.length);
  let count = 0;
  if (alternative === 'greater') {
    const threshold = observed - tolerance;
    for (let i = 0; i < k; i++) if (diffs[i] >= threshold) count++;
  } else if (alternative === 'less') {
    const threshold = observed + tolerance;
    for (let i = 0; i < k; i++) if (diffs[i] <= threshold) count++;
  } else {
    const threshold = Math.abs(observed) - tolerance;
    for (let i = 0; i < k; i++) if (Math.abs(diffs[i]) >= threshold) count++;
  }
  return count;
}

/**
 * Wartość p z liczby tasowań.
 * Wzór słowny: wartość p = (liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1).
 * Przykład: 12 z 999 tasowań → (12 + 1) / (999 + 1) = 13/1000 = 0,013.
 * Dzięki „+1" wartość p nigdy nie jest zerem: nawet gdy żadne tasowanie nie dorównało wynikowi,
 * wiemy tylko tyle, że jest on rzadszy niż 1 na (liczba tasowań + 1).
 */
export function pValueFromCount(extreme: number, resamples: number): number {
  return (extreme + 1) / (resamples + 1);
}

/**
 * Wartość p policzona z PIERWSZYCH k tasowań wyniku — do pokazywania histogramu narastająco
 * (po 10, 1000, 10 000 tasowań) bez tasowania od nowa. Dla testu dokładnego k musi objąć wszystkie podziały.
 */
export function pValueAfter(result: PermutationResult, k: number): { resamples: number; extreme: number; pValue: number } {
  const resamples = Math.max(0, Math.min(Math.floor(k), result.diffs.length));
  if (result.exact && resamples !== result.diffs.length) {
    throw new Error('pValueAfter: test dokładny ma sens tylko dla wszystkich podziałów naraz');
  }
  const extreme = countExtreme(result.diffs, result.observed, result.alternative, resamples, result.tolerance);
  const pValue = result.exact ? extreme / resamples : pValueFromCount(extreme, resamples);
  return { resamples, extreme, pValue };
}

/**
 * Wartość p dwustronna w konwencji scipy: 2 × mniejsza z dwóch wartości jednostronnych, najwyżej 1.
 * Różni się od naszej domyślnej („|różnica| ≥ |zaobserwowana|"), gdy rozkład różnic z tasowań
 * nie jest symetryczny wokół zera. Służy do porównań ze scipy i do pokazania tej różnicy.
 */
export function pValueDoubled(
  diffs: ArrayLike<number>,
  observed: number,
  options: { exact?: boolean; first?: number; tolerance?: number } = {},
): number {
  const k = Math.min(options.first ?? diffs.length, diffs.length);
  const tolerance = options.tolerance ?? tieTolerance(observed);
  const plus = options.exact ? 0 : 1;
  const less = (countExtreme(diffs, observed, 'less', k, tolerance) + plus) / (k + plus);
  const greater = (countExtreme(diffs, observed, 'greater', k, tolerance) + plus) / (k + plus);
  return Math.min(1, 2 * Math.min(less, greater));
}

// ───────────────────────────── przygotowanie danych ─────────────────────────────

/** Dane ułożone jednostkami: wartości każdej jednostki leżą obok siebie. */
interface Layout {
  /** Wszystkie wartości: najpierw jednostki „przed", potem „po"; w jednostce — w kolejności wejścia. */
  values: Float64Array;
  /** Liczba jednostek razem i liczba jednostek „przed". */
  unitCount: number;
  unitsBefore: number;
  /** Gdzie w `values` zaczyna się jednostka i ile ma wartości. */
  unitStart: Int32Array;
  unitSize: Int32Array;
  /** Numer jednostki dla każdej wartości z połączonej tablicy WEJŚCIOWEJ [przed…, po…]. */
  unitOfSample: Int32Array;
}

function buildLayout(before: ArrayLike<number>, after: ArrayLike<number>, units?: Units): Layout {
  const nBefore = before.length;
  const nAfter = after.length;
  if (nBefore < 1 || nAfter < 1) throw new Error('test permutacyjny: obie grupy muszą mieć co najmniej jedną wartość');
  const n = nBefore + nAfter;
  const unitOfSample = new Int32Array(n);
  let unitCount: number;
  let unitsBefore: number;

  if (!units) {
    // każda wartość jest osobną jednostką
    for (let i = 0; i < n; i++) unitOfSample[i] = i;
    unitCount = n;
    unitsBefore = nBefore;
  } else {
    if (units.before.length !== nBefore || units.after.length !== nAfter) {
      throw new Error('test permutacyjny: `units` musi mieć tyle pozycji, ile jest wartości w grupie');
    }
    // jednostki numerujemy w kolejności pierwszego pojawienia się: najpierw „przed", potem „po"
    const index = new Map<number, number>();
    for (let i = 0; i < nBefore; i++) {
      const id = units.before[i];
      let u = index.get(id);
      if (u === undefined) {
        u = index.size;
        index.set(id, u);
      }
      unitOfSample[i] = u;
    }
    unitsBefore = index.size;
    for (let i = 0; i < nAfter; i++) {
      const id = units.after[i];
      let u = index.get(id);
      if (u === undefined) {
        u = index.size;
        index.set(id, u);
      } else if (u < unitsBefore) {
        throw new Error(`test permutacyjny: jednostka ${id} występuje i „przed", i „po" — jednostka musi należeć do jednej grupy`);
      }
      unitOfSample[nBefore + i] = u;
    }
    unitCount = index.size;
  }

  const unitSize = new Int32Array(unitCount);
  for (let i = 0; i < n; i++) unitSize[unitOfSample[i]]++;
  const unitStart = new Int32Array(unitCount);
  for (let u = 1; u < unitCount; u++) unitStart[u] = unitStart[u - 1] + unitSize[u - 1];
  const values = new Float64Array(n);
  const cursor = Int32Array.from(unitStart);
  for (let i = 0; i < n; i++) {
    values[cursor[unitOfSample[i]]++] = i < nBefore ? before[i] : after[i - nBefore];
  }
  return { values, unitCount, unitsBefore, unitStart, unitSize, unitOfSample };
}

/**
 * Jedno tasowanie: losuje, które jednostki trafiają do „przed".
 * Po wywołaniu pierwsze `unitsBefore` pozycji tablicy `order` to jednostki „przed", reszta to „po".
 *
 * To tasowanie Fishera–Yatesa przerwane w połowie: zaczynamy od ułożenia 0, 1, 2, …; na pozycję 0
 * trafia losowa jednostka spośród wszystkich, na pozycję 1 — losowa spośród pozostałych itd.
 * Gdy grupa „przed" jest pełna, przestajemy: kolejność wewnątrz grup nie wpływa na miarę.
 * Każdy podział na „przed/po" jest równie prawdopodobny.
 *
 * Eksportowane dla lekcji, które robią wiele tasowań same (np. 40 000 w zadaniu 7.1): `order` wolno
 * używać ponownie między wywołaniami (funkcja układa go od nowa), a zużycie generatora jest takie samo
 * jak w `shuffledLabels` i `permutationTest` (bez jednostek: jednostka = pojedyncza wartość).
 */
export function drawSplit(order: Int32Array, unitsBefore: number, rng: Rng): void {
  const last = order.length - 1;
  for (let i = 0; i <= last; i++) order[i] = i;
  for (let i = 0; i < unitsBefore; i++) {
    const j = rng.int(i, last);
    const picked = order[j];
    order[j] = order[i];
    order[i] = picked;
  }
}

/**
 * Etykiety po jednym tasowaniu — do pokazania go w scenie (lekcja 7.1, krok 3).
 * Zwraca tablicę dla połączonych wartości [przed…, po…]: 0 = po tasowaniu trafia do „przed", 1 = do „po".
 * Zużywa generator DOKŁADNIE tak jak jedno tasowanie w `permutationTest`: wywołana k razy na świeżym
 * generatorze o tym samym ziarnie daje podziały, z których powstały `diffs[0]`, `diffs[1]`, … tego testu.
 */
export function shuffledLabels(nBefore: number, nAfter: number, rng: Rng, units?: Units): Uint8Array {
  // wartości nie mają znaczenia — potrzebny jest tylko układ jednostek
  const layout = buildLayout(new Float64Array(nBefore), new Float64Array(nAfter), units);
  const order = new Int32Array(layout.unitCount);
  drawSplit(order, layout.unitsBefore, rng);
  const unitLabel = new Uint8Array(layout.unitCount).fill(1);
  for (let i = 0; i < layout.unitsBefore; i++) unitLabel[order[i]] = 0;
  const labels = new Uint8Array(nBefore + nAfter);
  for (let i = 0; i < labels.length; i++) labels[i] = unitLabel[layout.unitOfSample[i]];
  return labels;
}

/** Bufory robocze na wartości obu grup po podziale (rozmiar grup zmienia się, gdy jednostki są nierówne). */
class Scratch {
  private readonly a: Float64Array;
  private readonly b: Float64Array;
  private viewA: Float64Array;
  private viewB: Float64Array;

  constructor(
    private readonly layout: Layout,
    private readonly stat: (values: Float64Array) => number,
  ) {
    const n = layout.values.length;
    this.a = new Float64Array(n);
    this.b = new Float64Array(n);
    this.viewA = this.a.subarray(0, 0);
    this.viewB = this.b.subarray(0, 0);
  }

  /** Różnica miara(po) − miara(przed) dla podziału: `isBefore(pozycja)` mówi, czy jednostka `unitAt(pozycja)` jest „przed". */
  evaluate(unitAt: (position: number) => number, isBefore: (position: number) => boolean): number {
    const { values, unitStart, unitSize, unitCount } = this.layout;
    let na = 0;
    let nb = 0;
    for (let position = 0; position < unitCount; position++) {
      const u = unitAt(position);
      const start = unitStart[u];
      const end = start + unitSize[u];
      if (isBefore(position)) for (let s = start; s < end; s++) this.a[na++] = values[s];
      else for (let s = start; s < end; s++) this.b[nb++] = values[s];
    }
    if (this.viewA.length !== na) this.viewA = this.a.subarray(0, na);
    if (this.viewB.length !== nb) this.viewB = this.b.subarray(0, nb);
    return this.stat(this.viewB) - this.stat(this.viewA);
  }
}

// ───────────────────────────── test losowy ─────────────────────────────

/**
 * Same różnice z tasowań (rozkład „co potrafi sam przypadek"), w kolejności powstawania.
 *
 * Szybka ścieżka dla średniej: suma wszystkich wartości się nie zmienia, więc po tasowaniu wystarczy
 * zsumować grupę „przed":
 *   średnia przed = suma przed / liczba przed,
 *   średnia po    = (suma wszystkich − suma przed) / (liczba wszystkich − liczba przed).
 */
export function permutationDiffs(before: ArrayLike<number>, after: ArrayLike<number>, options: PermutationOptions): Float64Array {
  const { rng } = options;
  const resamples = options.resamples ?? 10_000;
  if (!Number.isInteger(resamples) || resamples < 0) throw new Error(`test permutacyjny: zła liczba tasowań ${resamples}`);
  const statistic = options.statistic ?? 'mean';
  const layout = buildLayout(before, after, options.units);
  const { unitCount, unitsBefore, unitStart, unitSize, values } = layout;
  const diffs = new Float64Array(resamples);
  const order = new Int32Array(unitCount);

  if (statistic === 'mean') {
    const n = values.length;
    const unitSum = new Float64Array(unitCount);
    let total = 0;
    for (let u = 0; u < unitCount; u++) {
      let s = 0;
      for (let i = unitStart[u]; i < unitStart[u] + unitSize[u]; i++) s += values[i];
      unitSum[u] = s;
      total += s;
    }
    const identity = Int32Array.from(order, (_, i) => i);
    const last = unitCount - 1;
    for (let r = 0; r < resamples; r++) {
      // to samo co drawSplit, ale sumę grupy „przed" zbieramy od razu przy losowaniu
      order.set(identity);
      let sumBefore = 0;
      let countBefore = 0;
      for (let i = 0; i < unitsBefore; i++) {
        const j = rng.int(i, last);
        const picked = order[j];
        order[j] = order[i];
        order[i] = picked;
        sumBefore += unitSum[picked];
        countBefore += unitSize[picked];
      }
      diffs[r] = (total - sumBefore) / (n - countBefore) - sumBefore / countBefore;
    }
    return diffs;
  }

  const scratch = new Scratch(layout, statisticFunction(statistic));
  const unitAt = (position: number): number => order[position];
  const isBefore = (position: number): boolean => position < unitsBefore;
  for (let r = 0; r < resamples; r++) {
    drawSplit(order, unitsBefore, rng);
    diffs[r] = scratch.evaluate(unitAt, isBefore);
  }
  return diffs;
}

/**
 * Test permutacyjny w wersji losowej (Monte Carlo): `resamples` losowych tasowań.
 * Wartość p = (liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1).
 */
export function permutationTest(before: ArrayLike<number>, after: ArrayLike<number>, options: PermutationOptions): PermutationResult {
  const statistic = options.statistic ?? 'mean';
  const alternative = options.alternative ?? 'two-sided';
  const statBefore = groupStatistic(before, statistic);
  const statAfter = groupStatistic(after, statistic);
  const observed = statAfter - statBefore;
  const diffs = permutationDiffs(before, after, options);
  const tolerance = tieTolerance(observed, Math.max(Math.abs(statBefore), Math.abs(statAfter)));
  const extreme = countExtreme(diffs, observed, alternative, diffs.length, tolerance);
  return {
    observed,
    diffs,
    resamples: diffs.length,
    extreme,
    pValue: pValueFromCount(extreme, diffs.length),
    alternative,
    exact: false,
    tolerance,
  };
}

// ───────────────────────────── test dokładny ─────────────────────────────

/** Liczba wszystkich podziałów na „przed/po" (z zachowaniem liczebności grup; przy `units` — liczby jednostek). */
export function countPartitions(before: ArrayLike<number>, after: ArrayLike<number>, units?: Units): number {
  const layout = buildLayout(before, after, units);
  return choose(layout.unitCount, layout.unitsBefore);
}

/**
 * Test DOKŁADNY: zamiast losować tasowania, wyliczamy WSZYSTKIE możliwe podziały wartości (albo jednostek)
 * na „przed" i „po" — np. 6 i 6 wartości to 924 podziały — i dla każdego liczymy różnicę.
 * Wartość p = liczba podziałów co najmniej tak skrajnych / liczba wszystkich podziałów
 * (bez „+1": wynik zaobserwowany jest jednym z wyliczonych podziałów — zawsze pierwszym w `diffs`).
 * Tylko dla małych grup: liczba podziałów rośnie błyskawicznie (10 i 10 → 184 756, 20 i 20 → 138 miliardów).
 */
export function exactPermutationTest(before: ArrayLike<number>, after: ArrayLike<number>, options: ExactOptions = {}): PermutationResult {
  const statistic = options.statistic ?? 'mean';
  const alternative = options.alternative ?? 'two-sided';
  const maxPartitions = options.maxPartitions ?? 1_000_000;
  const layout = buildLayout(before, after, options.units);
  const { unitCount, unitsBefore } = layout;
  const partitions = choose(unitCount, unitsBefore);
  if (partitions > maxPartitions) {
    throw new Error(
      `test dokładny: ${partitions} podziałów to za dużo (granica ${maxPartitions}) — użyj wersji losowej permutationTest`,
    );
  }
  const scratch = new Scratch(layout, statisticFunction(statistic));
  const diffs = new Float64Array(partitions);
  // `chosen` — numery jednostek „przed", rosnąco; zaczynamy od podziału zaobserwowanego: 0, 1, …, unitsBefore−1
  const chosen = Int32Array.from({ length: unitsBefore }, (_, i) => i);
  const inBefore = new Uint8Array(unitCount);
  const unitAt = (position: number): number => position;
  const isBefore = (position: number): boolean => inBefore[position] === 1;
  for (let r = 0; r < partitions; r++) {
    inBefore.fill(0);
    for (let i = 0; i < unitsBefore; i++) inBefore[chosen[i]] = 1;
    diffs[r] = scratch.evaluate(unitAt, isBefore);
    // następny podział w kolejności słownikowej: przesuń najdalszy numer, który da się jeszcze przesunąć,
    // a wszystkie za nim ustaw tuż po nim
    let i = unitsBefore - 1;
    while (i >= 0 && chosen[i] === unitCount - unitsBefore + i) i--;
    if (i < 0) break;
    chosen[i]++;
    for (let j = i + 1; j < unitsBefore; j++) chosen[j] = chosen[j - 1] + 1;
  }
  // Wynik zaobserwowany = pierwszy wyliczony podział (policzony tą samą drogą co pozostałe,
  // więc na pewno remisuje sam ze sobą).
  const observed = diffs[0];
  const scale = Math.max(Math.abs(groupStatistic(before, statistic)), Math.abs(groupStatistic(after, statistic)));
  const tolerance = tieTolerance(observed, scale);
  const extreme = countExtreme(diffs, observed, alternative, partitions, tolerance);
  return {
    observed,
    diffs,
    resamples: partitions,
    extreme,
    pValue: extreme / partitions,
    alternative,
    exact: true,
    tolerance,
  };
}

// ───────────────────────────── seria eksperymentów ─────────────────────────────

/** Dane jednego eksperymentu. */
export interface ExperimentData {
  before: ArrayLike<number>;
  after: ArrayLike<number>;
  units?: Units;
}

export interface ExperimentSeriesOptions {
  /** Liczba eksperymentów (np. 100). */
  experiments: number;
  /** Nowe dane dla eksperymentu o podanym numerze (od 0). Losuj WYŁĄCZNIE z przekazanego generatora. */
  generate(index: number, rng: Rng): ExperimentData;
  /** Jeden generator na całą serię: po kolei dane eksperymentu, jego tasowania, dane następnego… */
  rng: Rng;
  /** Liczba tasowań w każdym eksperymencie (domyślnie 1000). */
  resamples?: number;
  statistic?: Statistic;
  alternative?: Alternative;
  /** Próg „istotności" (domyślnie 0,05): eksperyment liczy się jako alarm, gdy wartość p < alpha. */
  alpha?: number;
  /** Ile eksperymentów liczyć między kolejnymi `yield` (domyślnie 5). */
  chunkSize?: number;
}

/** Stan serii po `done` eksperymentach. Każdy zwracany stan to NOWY obiekt z własnymi tablicami. */
export interface ExperimentSeries {
  done: number;
  total: number;
  /** Wartości p kolejnych eksperymentów (długość = done). */
  pValues: Float64Array;
  /** Zaobserwowane różnice kolejnych eksperymentów (długość = done). */
  observed: Float64Array;
  /** Ile eksperymentów dało wartość p < alpha. */
  significant: number;
  alpha: number;
}

/**
 * „100 eksperymentów": dla każdego nowe dane z `generate`, test permutacyjny, zapis wartości p.
 * Przy zerowym efekcie ok. alpha × 100% eksperymentów daje p < alpha (fałszywe alarmy);
 * przy niezerowym odsetek ten to moc testu.
 *
 * To GENERATOR: po każdej porcji `chunkSize` eksperymentów oddaje stan pośredni (także po ostatniej),
 * a jako wartość końcową zwraca stan pełny — pasuje do `DemoAction.run` (src/engine/types.ts):
 *
 *   *run(state, env) {
 *     const series = runExperiments({ … , rng: env.rng(7) });
 *     let step = series.next();
 *     while (!step.done) { yield { ...state, series: step.value }; step = series.next(); }
 *     return { ...state, series: step.value };
 *   }
 */
export function* runExperiments(options: ExperimentSeriesOptions): Generator<ExperimentSeries, ExperimentSeries, void> {
  const total = options.experiments;
  if (!Number.isInteger(total) || total < 0) throw new Error(`runExperiments: zła liczba eksperymentów ${total}`);
  const alpha = options.alpha ?? 0.05;
  const chunkSize = Math.max(1, Math.floor(options.chunkSize ?? 5));
  const resamples = options.resamples ?? 1000;
  const pValues = new Float64Array(total);
  const observed = new Float64Array(total);
  let significant = 0;
  const snapshot = (done: number): ExperimentSeries => ({
    done,
    total,
    pValues: pValues.slice(0, done),
    observed: observed.slice(0, done),
    significant,
    alpha,
  });
  for (let i = 0; i < total; i++) {
    const data = options.generate(i, options.rng);
    const result = permutationTest(data.before, data.after, {
      rng: options.rng,
      resamples,
      statistic: options.statistic,
      alternative: options.alternative,
      units: data.units,
    });
    pValues[i] = result.pValue;
    observed[i] = result.observed;
    if (result.pValue < alpha) significant++;
    if ((i + 1) % chunkSize === 0 || i + 1 === total) yield snapshot(i + 1);
  }
  return snapshot(total);
}
