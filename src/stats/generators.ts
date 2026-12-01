/**
 * Generatory liczb pseudolosowych — wszystko dla części 4 planu („Generatory liczb pseudolosowych")
 * i narzędzia „Laboratorium generatorów" (rozdz. 6).
 *
 * Każdy generator to obiekt z JAWNYM STANEM: stan → przepis → nowy stan → liczba.
 *   • `step(stan)` — czysta funkcja: dostaje stan, zwraca { nowy stan, wyjście }; niczego nie zmienia.
 *     To jest czytelny wzorzec przepisu (generatory 64-bitowe liczą tu na BigInt, dosłownie jak w C).
 *   • `next()` / `nextFloat()` — szybka wersja tego samego przepisu, przesuwa stan obiektu
 *     (generatory 64-bitowe liczą na parach liczb 32-bitowych; zgodność z `step` sprawdzają testy).
 * Cała losowość pomocnicza (tasowania, losowanie punktów…) idzie przez źródło `{ next(): number }`
 * dające liczby 32-bitowe — pasuje do niego zarówno `Rng` z ./rng.ts, jak i każdy generator stąd.
 *
 * ═══════════════════════════════ SPIS FUNKCJI ═══════════════════════════════
 * Wspólny interfejs
 *   Prng, PrngStep, PeriodInfo, StateWord, Uint32Source — typy: generator ze stanem i źródło liczb 32-bitowych
 *   createGenerator(id, seed)      — generator z katalogu po nazwie (do podmiany w laboratorium)
 *   GENERATOR_CATALOG              — lista generatorów laboratorium: id, nazwa, jednozdaniowy opis
 *   generateFloats(gen, n)         — n kolejnych liczb z [0, 1) z dowolnego źródła
 *   generateUint32(gen, n)         — n kolejnych liczb 32-bitowych
 *   formatHex(x, width), formatBinary(x, width) — zapis liczby szesnastkowo / dwójkowo z zerami wiodącymi
 * Arytmetyka zegarowa (lekcje 4.3–4.4)
 *   mod(a, m)                      — reszta z dzielenia zawsze nieujemna („wskazówka na zegarze m")
 *   gcd(a, b)                      — największy wspólny dzielnik (algorytm Euklidesa)
 *   addMod, mulMod, powMod         — dodawanie, mnożenie i potęgowanie modulo m bez utraty dokładności
 *   primeFactors(n)                — rozkład na czynniki pierwsze [{ prime, power }]
 *   multiplicativeOrder(a, m)      — najmniejsze k > 0, dla którego a^k daje resztę 1 (albo null)
 *   clockWalk(start, a, c, m, k)   — k kroków „razy a plus c na zegarze m" z opisem każdego kroku
 * Pętle i grafy przejść (lekcje 4.2, 4.4)
 *   findCycle(seed, f, maxSteps)   — ciąg od ziarna do pierwszego powtórzenia: długość dobiegu i pętli
 *   functionalGraph(size, f)       — graf przejść wszystkich stanów: pętle, dobiegi, długości
 * Środek kwadratu (lekcja 4.2)
 *   middleSquareStep(x, digits)    — jeden krok z rozpisaniem: kwadrat, zapis z zerami, środkowe cyfry
 *   middleSquareSequence, middleSquareOrbit, middleSquareGraph — ciąg, wykrywanie pętli, graf wszystkich ziaren
 *   MiddleSquare                   — generator ze stanem
 * Generator liniowy kongruencyjny (lekcje 4.4–4.6)
 *   LcgParams, LCG_PRESETS         — parametry; zestawy: zegar 16, zegar 64, RANDU, minstd, glibc, NR, Java
 *   lcgNextState(x, params)        — nowy stan = (mnożnik × stan + przyrost) modulo zakres
 *   hullDobell(a, c, m)            — warunki pełnego okresu z opisem słownym, który zawiódł
 *   lcgPeriod(params, seed)        — okres policzony przejściem po pętli (z dobiegiem, jeśli jest)
 *   lcgTheoreticalPeriod(params)   — okres z teorii (Hull–Dobell albo rząd mnożnika)
 *   Lcg                            — generator ze stanem
 *   latticeTest(a, m, dim, maxCoef)— test płaszczyzn: wektory h, dla których h·(x, y[, z]) ≡ stała (mod m)
 *   planesCovering(tuples, h, m)   — na ilu płaszczyznach (prostych) leżą podane krotki stanów
 *   linearRelationFraction(xs, h, m) — jaki odsetek kolejnych krotek spełnia h·krotka ≡ 0 (mod m)
 *   randuRelation(x, y, z)         — reszta z (9x − 6y + z) modulo 2^31 (dla RANDU zawsze 0)
 * Bity (lekcje 4.6–4.8)
 *   toBits, fromBits, bigToBits    — liczba ↔ tablica lampek (najstarszy bit pierwszy)
 *   maskOf, shiftLeftBits, shiftRightBits, rotateLeftBits, rotateRightBits,
 *   xorBits, andBits, orBits, notBits — działania na słowie o zadanej szerokości (1–32 bity)
 *   popCount, hammingDistance, bitAt, bitColumn — liczba zapalonych lampek, różnica bitów, kolumna bitu w ciągu
 *   xorShiftTrace(x, k, dir, width)— „x XOR (x przesunięte o k)" rozpisane na trzy rzędy lampek
 *   rotl64, MASK64                 — obrót słowa 64-bitowego (BigInt)
 * Rejestry przesuwne i rodzina xorshift (lekcje 4.8–4.9)
 *   xorshift32Substeps(x)          — trzy podkroki xorshift32 (13, 17, 5) ze stanem po każdym
 *   Xorshift32, Xorshift64         — klasyczne generatory Marsaglii
 *   Xoshiro256StarStar, Xoroshiro128Plus — generatory Vigny i Blackmana
 *   SplitMix64, splitmix64Step     — licznik + mieszanie; także do siania innych generatorów
 *   seedXoshiro256(seed), seedXoroshiro128(seed) — stan startowy z SplitMix64 (zalecenie autorów)
 * Mersenne Twister (lekcja 4.10)
 *   MersenneTwister                — MT19937 zgodny z numpy.random.RandomState
 *   mtTemper, mtUntemper           — wygładzanie wyjścia i jego odwrócenie
 *   mtRecoverState(outputs)        — odtworzenie stanu z 624 kolejnych wyników (przewidywalność)
 * PCG (lekcja 4.11)
 *   pcgStateStep(state, inc)       — etap 1: krok LCG na 64 bitach
 *   pcgOutputTrace(oldState)       — etap 2: przetasowanie wyjścia XSH-RR rozpisane na kawałki
 *   Pcg32                          — generator ze stanem, zgodny z Rng z ./rng.ts
 * Generatory licznikowe i skróty (lekcja 4.12)
 *   fmix32(x)                      — wymieszanie 32 bitów (finalizator MurmurHash3)
 *   hashPair32(key, counter)       — skrót pary liczb: wymieszaj(wymieszaj(klucz) XOR licznik)
 *   hashString32(text)             — skrót napisu (FNV-1a na bajtach UTF-8 + wymieszanie)
 *   hashBucket(id, buckets, salt), inHashSample(id, percent, salt) — stałe przypisanie do koszyka / próby
 *   CounterGenerator               — generator bez „prawdziwego" stanu: wynik = skrót(klucz, numer)
 * Lawina (lekcja 4.8)
 *   avalancheMatrix(fn, options)   — szansa zmiany każdego bitu wyjścia po zmianie każdego bitu wejścia
 *   diffusionTrace(step, x, bit, k)— jak rozlewa się zmiana jednego bitu stanu w kolejnych krokach
 * Z bitów na liczby (lekcja 4.13)
 *   float32From(u), float53From(a, b), float53FromBig(x) — ułamek z [0, 1) z 32 albo 53 bitów
 *   intByModulo(u, n), moduloBiasTable(sourceSize, n) — liczba z zakresu przez resztę; tabela szans każdej wartości
 *   randomBelow(src, n), randomInt(src, lo, hi) — liczba bez obciążenia (ta sama metoda co Rng.int)
 *   rejectionIntTrace(draw, sourceSize, n) — metoda odrzucania krok po kroku (odrzuca górny nadmiar)
 * Tasowanie (lekcja 4.14)
 *   fisherYatesTrace(items, src)   — Fisher–Yates ze śladem zamian (zgodny z Rng.shuffle)
 *   naiveShuffle(items, src)       — błędne „zamień każdy z losowym" ze śladem zamian
 *   replaySwaps(items, swaps, k)   — ułożenie po pierwszych k zamianach (do kroków lekcji)
 *   sortByRandomKey(items, src, keyRange?) — „sortuj po losowej liczbie" (poprawne, gdy brak remisów kluczy)
 *   randomComparatorSort(items, src) — błędne „sortuj z losowym porównaniem" (sortowanie przez scalanie)
 *   positionFrequencies(shuffle, n, trials, src) — macierz: jak często element trafia na pozycję
 *   naiveShuffleExactMatrix(n)     — dokładne szanse tasowania naiwnego (wszystkie n^n ścieżek)
 * Losowanie bez zwracania i ze strumienia (lekcja 4.15)
 *   sampleIndices(n, k, src), sampleWithoutReplacement(items, k, src) — k różnych z n
 *   reservoirSample(stream, k, src, trace?) — próbkowanie zbiornikowe (algorytm R) ze śladem decyzji
 *   reservoirInclusionChance(k, n) — szansa, że element trafi do zbiornika = k / n
 * Z jednostajnego na dowolny rozkład (lekcja 4.16)
 *   exponentialFromUniform(u, rate), inverseTransform(u, quantile), discreteInverseTransform(u, probs)
 *   boxMuller(u1, u2), normalPair(src) — dwie liczby normalne z dwóch jednostajnych
 *   rejectionSampling(options)     — metoda odrzucania ze śladem punktów przyjętych i odrzuconych
 *   buildAliasTable(weights), aliasPick(table, u1, u2), aliasDraw(table, src), aliasProbabilities(table)
 * Losowe punkty i kierunki (lekcja 4.17) — wersje poprawne i typowe błędne
 *   pointInDisk / pointInDiskNaive, pointInBall / pointInBallNaive,
 *   pointOnSphere / pointOnSphereNaiveAngles / pointOnSphereNormalizedCube,
 *   randomDirection2d, randomDirection3d, pointInTriangle / pointInTriangleNaive, pointInBox
 * Testy losowości (lekcja 4.19)
 *   chiSquareCounts(observed, expected?) — statystyka chi-kwadrat i wartość p (jak scipy.stats.chisquare)
 *   chiSquareUniformity(values, bins) — równomierność liczb z [0, 1)
 *   serialTest(values, dim, cells) — równomierność par/trójek w kratkach kwadratu/sześcianu
 *   runsTest(values, cutoff)       — test serii powyżej/poniżej progu (Wald–Wolfowitz)
 *   gapTest(values, lower, upper, maxGap) — test odstępów (Knuth)
 *   serialCorrelation(values, lag) — korelacja wyników odległych o `lag`
 *   countRepeatedSpacings(days, n), birthdaySpacingsTest(src, options) — odstępy urodzinowe (Marsaglia)
 *   consecutiveTuples(values, dim) — kolejne pary/trójki (do sześcianu 3D w lekcji 4.5)
 *   randomnessBattery(src, options)— wszystkie testy naraz na jednym generatorze
 *   chiSquareSurvival(x, df), poissonAtLeast(k, lambda) — pomocnicze wartości p (DO ZASTĄPIENIA przez dist.ts)
 * ════════════════════════════════════════════════════════════════════════════
 */
import { Rng } from './rng';
import { normalCdf } from './prob';

const TWO32 = 4294967296;
const TWO53 = 9007199254740992;
const TWO21 = 2097152;

// ═════════════════════════════ wspólny interfejs ═════════════════════════════

/** Źródło liczb 32-bitowych bez znaku (0 … 2^32 − 1). Spełnia je `Rng` i każdy generator z tego modułu. */
export interface Uint32Source {
  next(): number;
}

/** Wynik jednego kroku: nowy stan i liczba wyjściowa. */
export interface PrngStep<S, O> {
  state: S;
  output: O;
}

/** Okres generatora: po ilu krokach ciąg zaczyna się powtarzać. */
export interface PeriodInfo {
  /** Długość okresu, jeśli jest stała i znana (np. 2^32 − 1); null — zależy od ziarna albo nieznana. */
  length: bigint | null;
  /** Logarytm dwójkowy długości (np. 32 dla 2^32) — do pokazania „2 do potęgi…"; null, gdy nieznany. */
  log2: number | null;
  /** Opis słowny. */
  words: string;
}

/** Jedno słowo stanu do pokazania jako rząd lampek. */
export interface StateWord {
  name: string;
  /** Szerokość słowa w bitach. */
  width: number;
  value: bigint;
}

/**
 * Generator liczb pseudolosowych z jawnym stanem.
 * S — typ stanu, O — typ surowego wyjścia (number albo bigint dla wyjść 64-bitowych).
 */
export interface Prng<S = unknown, O = number | bigint> {
  /** Identyfikator z katalogu (np. 'randu'). */
  readonly id: string;
  /** Nazwa do wyświetlenia. */
  readonly name: string;
  /** Przepis słownie: jak z bieżącego stanu powstaje nowy stan i liczba. */
  readonly recipe: string;
  /** Ile bitów ma stan. */
  readonly stateBits: number;
  /** Ile bitów ma surowe wyjście (może być niecałkowite, np. log2(2^31 − 1)). */
  readonly outputBits: number;
  readonly period: PeriodInfo;
  /** Kopia bieżącego stanu. */
  getState(): S;
  setState(state: S): void;
  /** Czysta funkcja przepisu: stan → { nowy stan, wyjście }. Nie zmienia obiektu. */
  step(state: S): PrngStep<S, O>;
  /** Wykonuje krok na stanie obiektu i zwraca surowe wyjście. */
  nextOutput(): O;
  /** Następna liczba 32-bitowa (dla wyjść 64-bitowych — górne 32 bity; dla krótszych — przeskalowane wyjście). */
  next(): number;
  /** Następna liczba z [0, 1). */
  nextFloat(): number;
  /** Stan rozpisany na słowa do pokazania bit po bicie. */
  stateWords(): StateWord[];
  clone(): Prng<S, O>;
}

/** Liczba z [0, 1) ze źródła 32-bitowego: u / 2^32 (dla Rng to dokładnie rng.float()). */
function floatFromSource(src: Uint32Source): number {
  return src.next() / TWO32;
}

/** n kolejnych liczb z [0, 1). Generatory z `nextFloat` dają swoje ułamki (np. 53-bitowe), reszta u / 2^32. */
export function generateFloats(gen: Uint32Source & { nextFloat?: () => number }, n: number): Float64Array {
  const out = new Float64Array(n);
  if (typeof gen.nextFloat === 'function') for (let i = 0; i < n; i++) out[i] = gen.nextFloat();
  else for (let i = 0; i < n; i++) out[i] = gen.next() / TWO32;
  return out;
}

/** n kolejnych liczb 32-bitowych. */
export function generateUint32(gen: Uint32Source, n: number): Uint32Array {
  const out = new Uint32Array(n);
  for (let i = 0; i < n; i++) out[i] = gen.next();
  return out;
}

/** Zapis szesnastkowy z zerami wiodącymi, np. formatHex(255, 16) = '00ff'. */
export function formatHex(x: number | bigint, width: number): string {
  const digits = Math.ceil(width / 4);
  return BigInt.asUintN(width, BigInt(x)).toString(16).padStart(digits, '0');
}

/** Zapis dwójkowy z zerami wiodącymi, np. formatBinary(5, 8) = '00000101'. */
export function formatBinary(x: number | bigint, width: number): string {
  return BigInt.asUintN(width, BigInt(x)).toString(2).padStart(width, '0');
}

// ═════════════════════════════ arytmetyka zegarowa ═════════════════════════════

function assertInteger(x: number, what: string): void {
  if (!Number.isSafeInteger(x)) throw new Error(`${what}: oczekiwano liczby całkowitej, dostałem ${x}`);
}

/**
 * Reszta z dzielenia, zawsze z przedziału 0 … m − 1 („gdzie stanie wskazówka na zegarze z m godzinami").
 * Wzór słowny: reszta = a − m × (część całkowita z a / m), np. mod(−3, 16) = 13.
 * (Operator % w JavaScripcie daje dla ujemnych a wynik ujemny: −3 % 16 = −3.)
 */
export function mod(a: number, m: number): number {
  const r = a % m;
  if (r < 0) return r + m;
  return r === 0 ? 0 : r; // −0 (np. z −16 % 16) zamieniamy na zwykłe 0
}

/** Największy wspólny dzielnik (algorytm Euklidesa): zamieniaj parę (a, b) na (b, reszta z a / b), aż b = 0. */
export function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b !== 0) {
    const r = a % b;
    a = b;
    b = r;
  }
  return a;
}

/** (a + b) modulo m. Dokładne dla liczb całkowitych do 2^52. */
export function addMod(a: number, b: number, m: number): number {
  return mod(mod(a, m) + mod(b, m), m);
}

/**
 * (a × b) modulo m bez utraty dokładności.
 * Liczby w JavaScripcie są dokładne tylko do 2^53; gdy iloczyn byłby większy, liczymy na BigInt.
 */
export function mulMod(a: number, b: number, m: number): number {
  const x = mod(a, m);
  const y = mod(b, m);
  const product = x * y;
  if (product <= Number.MAX_SAFE_INTEGER) return product % m;
  return Number((BigInt(x) * BigInt(y)) % BigInt(m));
}

/**
 * a^k modulo m metodą „podnoś do kwadratu i mnóż": idziemy po bitach wykładnika od najmłodszego;
 * przy każdym bicie podstawa jest podnoszona do kwadratu, a gdy bit jest zapalony — mnożymy wynik przez podstawę.
 */
export function powMod(base: number, exponent: number, m: number): number {
  assertInteger(exponent, 'powMod');
  if (exponent < 0) throw new Error('powMod: wykładnik musi być nieujemny');
  if (m === 1) return 0;
  let result = 1;
  let b = mod(base, m);
  let e = exponent;
  while (e > 0) {
    if (e % 2 === 1) result = mulMod(result, b, m);
    b = mulMod(b, b, m);
    e = Math.floor(e / 2);
  }
  return result;
}

/** Rozkład na czynniki pierwsze przez próbne dzielenie, np. 360 → [{2, 3}, {3, 2}, {5, 1}]. */
export function primeFactors(n: number): Array<{ prime: number; power: number }> {
  assertInteger(n, 'primeFactors');
  if (n < 1) throw new Error('primeFactors: liczba musi być dodatnia');
  const out: Array<{ prime: number; power: number }> = [];
  let rest = n;
  for (let p = 2; p * p <= rest; p += p === 2 ? 1 : 2) {
    if (rest % p !== 0) continue;
    let power = 0;
    while (rest % p === 0) {
      rest /= p;
      power++;
    }
    out.push({ prime: p, power });
  }
  if (rest > 1) out.push({ prime: rest, power: 1 });
  return out;
}

/**
 * Rząd mnożnika: najmniejsze k > 0, dla którego a^k modulo m = 1 — tyle kroków „razy a" wraca wskazówkę na start.
 * To okres LCG bez przyrostu (c = 0) dla ziarna względnie pierwszego z m.
 * Liczymy tak: k dzieli liczbę reszt względnie pierwszych z m (funkcja Eulera φ(m)), więc zaczynamy od φ(m)
 * i dzielimy przez kolejne czynniki pierwsze, dopóki a^k nadal daje 1.
 * Zwraca null, gdy a i m mają wspólny dzielnik (wtedy a^k nigdy nie daje 1).
 */
export function multiplicativeOrder(a: number, m: number): number | null {
  assertInteger(m, 'multiplicativeOrder');
  if (m < 2) throw new Error('multiplicativeOrder: zakres musi być co najmniej 2');
  if (gcd(a, m) !== 1) return null;
  let phi = 1;
  for (const { prime, power } of primeFactors(m)) phi *= (prime - 1) * prime ** (power - 1);
  let order = phi;
  for (const { prime } of primeFactors(phi)) {
    while (order % prime === 0 && powMod(a, order / prime, m) === 1) order /= prime;
  }
  return order;
}

/** Jeden krok na zegarze rozpisany słownie. */
export interface ClockStep {
  from: number;
  product: number;
  sum: number;
  to: number;
  words: string;
}

/**
 * k kroków „razy a plus c na zegarze m" (lekcja 4.3), każdy rozpisany:
 *   „5 × 3 + 3 = 18 → 18 modulo 16 = 2".
 */
export function clockWalk(start: number, multiplier: number, increment: number, modulus: number, steps: number): ClockStep[] {
  const out: ClockStep[] = [];
  let x = mod(start, modulus);
  for (let i = 0; i < steps; i++) {
    const product = multiplier * x;
    const sum = product + increment;
    const to = lcgNextState(x, { multiplier, increment, modulus });
    out.push({ from: x, product, sum, to, words: `${multiplier} × ${x} + ${increment} = ${sum} → ${sum} modulo ${modulus} = ${to}` });
    x = to;
  }
  return out;
}

// ═════════════════════════════ pętle i grafy przejść ═════════════════════════════

export interface CycleInfo {
  /** Kolejne stany od ziarna; wszystkie różne. Następny stan po ostatnim to `firstRepeat`. */
  sequence: number[];
  /** Ile kroków od ziarna do wejścia w pętlę (dobieg; 0 = ziarno leży na pętli). */
  tailLength: number;
  /** Długość pętli (okres); null, gdy nie znaleziono w `maxSteps` krokach. */
  cycleLength: number | null;
  /** Pierwszy stan, który się powtórzył (początek pętli); null, gdy nie znaleziono. */
  firstRepeat: number | null;
}

/**
 * Idzie od ziarna krok po kroku i zapamiętuje, w którym kroku widział każdy stan.
 * Gdy stan się powtórzy: dobieg = numer kroku, w którym widzieliśmy go pierwszy raz;
 * pętla = bieżący numer kroku − dobieg.
 */
export function findCycle(seed: number, stepFn: (x: number) => number, maxSteps = 1_000_000): CycleInfo {
  const seenAt = new Map<number, number>();
  const sequence: number[] = [];
  let x = seed;
  for (let i = 0; i <= maxSteps; i++) {
    const before = seenAt.get(x);
    if (before !== undefined) return { sequence, tailLength: before, cycleLength: i - before, firstRepeat: x };
    seenAt.set(x, i);
    sequence.push(x);
    x = stepFn(x);
  }
  return { sequence, tailLength: sequence.length, cycleLength: null, firstRepeat: null };
}

export interface FunctionalGraph {
  /** next[x] — stan po stanie x. */
  next: Int32Array;
  /** Ile kroków od stanu x do wejścia w pętlę (0 dla stanów na pętli). */
  tailLength: Int32Array;
  /** Długość pętli, w którą ostatecznie wpada stan x. */
  cycleLength: Int32Array;
  /** Numer pętli (indeks w `cycles`), w którą wpada stan x. */
  cycleOf: Int32Array;
  /** Wszystkie pętle; każda zaczyna się od najmniejszego napotkanego wejścia, w kolejności przechodzenia. */
  cycles: number[][];
}

/**
 * Graf przejść WSZYSTKICH stanów 0 … size − 1 (lekcja 4.2: „dokąd prowadzi każde ziarno").
 * Algorytm: z każdego nieodwiedzonego stanu idziemy po strzałkach, aż trafimy na stan znany.
 * Jeśli to stan z bieżącej ścieżki — znaleźliśmy nową pętlę. Potem cofamy się po ścieżce
 * i każdemu stanowi wpisujemy: dobieg = dobieg następnika + 1.
 */
export function functionalGraph(size: number, stepFn: (x: number) => number): FunctionalGraph {
  const next = new Int32Array(size);
  for (let x = 0; x < size; x++) {
    const y = stepFn(x);
    if (!Number.isInteger(y) || y < 0 || y >= size) throw new Error(`functionalGraph: stan ${x} prowadzi poza zakres (${y})`);
    next[x] = y;
  }
  const status = new Uint8Array(size); // 0 nieodwiedzony, 1 na bieżącej ścieżce, 2 gotowy
  const positionInPath = new Int32Array(size);
  const tailLength = new Int32Array(size);
  const cycleLength = new Int32Array(size);
  const cycleOf = new Int32Array(size).fill(-1);
  const cycles: number[][] = [];
  const path: number[] = [];
  for (let start = 0; start < size; start++) {
    if (status[start] !== 0) continue;
    path.length = 0;
    let x = start;
    while (status[x] === 0) {
      status[x] = 1;
      positionInPath[x] = path.length;
      path.push(x);
      x = next[x];
    }
    if (status[x] === 1) {
      // nowa pętla: od x do końca ścieżki
      const from = positionInPath[x];
      const cycle = path.slice(from);
      cycles.push(cycle);
      for (const c of cycle) {
        status[c] = 2;
        tailLength[c] = 0;
        cycleLength[c] = cycle.length;
        cycleOf[c] = cycles.length - 1;
      }
      path.length = from;
    }
    for (let k = path.length - 1; k >= 0; k--) {
      const node = path[k];
      const after = next[node];
      tailLength[node] = tailLength[after] + 1;
      cycleLength[node] = cycleLength[after];
      cycleOf[node] = cycleOf[after];
      status[node] = 2;
    }
  }
  return { next, tailLength, cycleLength, cycleOf, cycles };
}

// ═════════════════════════════ środek kwadratu ═════════════════════════════

export interface MiddleSquareStepTrace {
  state: number;
  square: number | bigint;
  /** Kwadrat zapisany z zerami wiodącymi do podwójnej liczby cyfr. */
  squareText: string;
  /** Pozycja (od lewej, od 0), od której wycinamy środkowe cyfry. */
  cutFrom: number;
  next: number;
}

function checkDigits(digits: number): void {
  if (!Number.isInteger(digits) || digits < 2 || digits > 10 || digits % 2 !== 0) {
    throw new Error(`środek kwadratu: liczba cyfr musi być parzysta, od 2 do 10 (dostałem ${digits})`);
  }
}

/**
 * Jeden krok metody środka kwadratu (von Neumann, 1949) dla liczb o `digits` cyfrach:
 *   1. podnieś stan do kwadratu,
 *   2. zapisz kwadrat z zerami z przodu tak, żeby miał 2 × digits cyfr,
 *   3. nowy stan = środkowe `digits` cyfr (odcinamy digits/2 cyfr z lewej i z prawej).
 * Przykład dla 4 cyfr: 1234² = 01522756 → środek 5227.
 */
export function middleSquareStep(state: number, digits: number): MiddleSquareStepTrace {
  checkDigits(digits);
  const limit = 10 ** digits;
  if (!Number.isInteger(state) || state < 0 || state >= limit) throw new Error(`środek kwadratu: stan musi mieć najwyżej ${digits} cyfr`);
  const half = digits / 2;
  const plain = state * state;
  let square: number | bigint;
  let next: number;
  if (plain <= Number.MAX_SAFE_INTEGER) {
    square = plain;
    next = Math.floor(plain / 10 ** half) % limit;
  } else {
    const big = BigInt(state) * BigInt(state);
    square = big;
    next = Number((big / 10n ** BigInt(half)) % BigInt(limit));
  }
  return { state, square, squareText: square.toString().padStart(2 * digits, '0'), cutFrom: half, next };
}

/** Pierwsze `count` stanów (z ziarnem na początku). */
export function middleSquareSequence(seed: number, digits: number, count: number): number[] {
  const out: number[] = [];
  let x = seed;
  for (let i = 0; i < count; i++) {
    out.push(x);
    x = middleSquareStep(x, digits).next;
  }
  return out;
}

/** Ciąg od ziarna do pierwszego powtórzenia: dobieg i długość pętli (np. wpadnięcie w 0 to pętla długości 1). */
export function middleSquareOrbit(seed: number, digits: number): CycleInfo {
  return findCycle(seed, (x) => middleSquareStep(x, digits).next, 10 ** digits);
}

/** Graf przejść wszystkich 10^digits ziaren (digits ≤ 6, żeby zmieścić się w pamięci i czasie). */
export function middleSquareGraph(digits: number): FunctionalGraph {
  checkDigits(digits);
  if (digits > 6) throw new Error('middleSquareGraph: najwyżej 6 cyfr (milion stanów)');
  return functionalGraph(10 ** digits, (x) => middleSquareStep(x, digits).next);
}

/** Środek kwadratu jako generator. Stan = liczba o `digits` cyfrach; wyjście = nowy stan. */
export class MiddleSquare implements Prng<number, number> {
  readonly id = 'middle-square';
  readonly name: string;
  readonly recipe: string;
  readonly stateBits: number;
  readonly outputBits: number;
  readonly period: PeriodInfo = {
    length: null,
    log2: null,
    words: 'Zależy od ziarna. Ciąg zawsze wpada w pętlę, zwykle krótką (często w 0 albo w pętlę kilku liczb).',
  };
  private x: number;
  private readonly limit: number;

  constructor(
    seed: number,
    readonly digits = 4,
  ) {
    checkDigits(digits);
    this.limit = 10 ** digits;
    this.x = mod(Math.floor(seed), this.limit);
    this.name = `Środek kwadratu (${digits} cyfry)`;
    this.recipe = `nowy stan = środkowe ${digits} cyfr z (stan × stan) zapisanego na ${2 * digits} cyfrach; wyjście = nowy stan`;
    this.stateBits = Math.log2(this.limit);
    this.outputBits = this.stateBits;
  }

  getState(): number {
    return this.x;
  }
  setState(state: number): void {
    this.x = mod(Math.floor(state), this.limit);
  }
  step(state: number): PrngStep<number, number> {
    const next = middleSquareStep(state, this.digits).next;
    return { state: next, output: next };
  }
  nextOutput(): number {
    this.x = middleSquareStep(this.x, this.digits).next;
    return this.x;
  }
  /** Wyjście przeskalowane na 32 bity: floor(wyjście × 2^32 / 10^cyfr) — nadal tylko 10^cyfr różnych wartości. */
  next(): number {
    return Math.floor((this.nextOutput() / this.limit) * TWO32);
  }
  nextFloat(): number {
    return this.nextOutput() / this.limit;
  }
  stateWords(): StateWord[] {
    return [{ name: 'stan', width: Math.ceil(this.stateBits), value: BigInt(this.x) }];
  }
  clone(): MiddleSquare {
    const c = new MiddleSquare(0, this.digits);
    c.setState(this.x);
    return c;
  }
}

// ═════════════════════════════ generator liniowy kongruencyjny ═════════════════════════════

export interface LcgParams {
  /** Mnożnik a. */
  multiplier: number;
  /** Przyrost c (0 = generator „multiplikatywny", np. RANDU, minstd). */
  increment: number;
  /** Zakres m (moduł), najwyżej 2^52. */
  modulus: number;
  /** Ile najmłodszych bitów stanu odciąć przy tworzeniu wyjścia (Java: 16). Domyślnie 0: wyjście = stan. */
  outputShift?: number;
}

/**
 * Klasyczne zestawy parametrów.
 *   clock16, clock64 — małe zegary do lekcji 4.3–4.4 (pełny okres),
 *   randu       — IBM, lata 60.: a = 65 539, c = 0, m = 2^31; trójki leżą na 15 płaszczyznach,
 *   minstd      — Park i Miller 1988: a = 16 807, c = 0, m = 2^31 − 1 (C++ std::minstd_rand0),
 *   minstd2     — Park, Miller, Stockmeyer 1993: a = 48 271 (C++ std::minstd_rand),
 *   glibc       — a = 1 103 515 245, c = 12 345, m = 2^31: przykład z normy C i glibc „TYPE_0"
 *                 (uwaga: DOMYŚLNY rand() w glibc to inny, addytywny generator; ten zestaw to rand_r / TYPE_0),
 *   numericalRecipes — a = 1 664 525, c = 1 013 904 223, m = 2^32 („Numerical Recipes", szybki LCG),
 *   java        — java.util.Random: a = 25 214 903 917, c = 11, m = 2^48, wyjście = stan bez 16 najmłodszych bitów
 *                 (stan to wewnętrzne ziarno Javy; konstruktor Javy dodatkowo robi ziarno XOR 0x5DEECE66D).
 */
export const LCG_PRESETS = {
  clock16: { multiplier: 5, increment: 3, modulus: 16 },
  clock64: { multiplier: 21, increment: 7, modulus: 64 },
  randu: { multiplier: 65539, increment: 0, modulus: 2 ** 31 },
  minstd: { multiplier: 16807, increment: 0, modulus: 2 ** 31 - 1 },
  minstd2: { multiplier: 48271, increment: 0, modulus: 2 ** 31 - 1 },
  glibc: { multiplier: 1103515245, increment: 12345, modulus: 2 ** 31 },
  numericalRecipes: { multiplier: 1664525, increment: 1013904223, modulus: 2 ** 32 },
  java: { multiplier: 25214903917, increment: 11, modulus: 2 ** 48, outputShift: 16 },
} as const satisfies Record<string, LcgParams>;

function checkLcg(params: LcgParams): void {
  const { multiplier, increment, modulus } = params;
  if (!Number.isSafeInteger(modulus) || modulus < 1 || modulus > 2 ** 52) throw new Error(`LCG: zakres musi być liczbą 1 … 2^52, dostałem ${modulus}`);
  if (!Number.isSafeInteger(multiplier) || multiplier < 0) throw new Error(`LCG: mnożnik musi być nieujemną liczbą całkowitą`);
  if (!Number.isSafeInteger(increment) || increment < 0) throw new Error(`LCG: przyrost musi być nieujemną liczbą całkowitą`);
}

/** Nowy stan = (mnożnik × stan + przyrost) modulo zakres. */
export function lcgNextState(state: number, params: LcgParams): number {
  const { multiplier, increment, modulus } = params;
  return (mulMod(multiplier, state, modulus) + (increment % modulus)) % modulus;
}

export interface HullDobellCondition {
  id: 'increment-coprime' | 'prime-factors' | 'divisible-by-4';
  /** Treść warunku słownie. */
  rule: string;
  holds: boolean;
  /** Wyjaśnienie z liczbami: dlaczego warunek jest albo nie jest spełniony. */
  words: string;
}

export interface HullDobellResult {
  /** Prawda, gdy okres jest pełny: każdy stan 0 … m − 1 pojawia się raz na okres, dla KAŻDEGO ziarna. */
  fullPeriod: boolean;
  conditions: HullDobellCondition[];
  /** Opisy warunków, które zawiodły (pusta, gdy okres pełny). */
  failed: string[];
  /** Podsumowanie jednym zdaniem. */
  summary: string;
}

/**
 * Twierdzenie Hulla–Dobella (1962): generator „nowy = (a × stan + c) modulo m" ma pełny okres m wtedy i tylko wtedy, gdy
 *   1. c i m nie mają wspólnego dzielnika większego niż 1,
 *   2. a − 1 dzieli się przez każdą liczbę pierwszą, która dzieli m,
 *   3. jeśli m dzieli się przez 4, to a − 1 też dzieli się przez 4.
 * Mnożnik i przyrost bierzemy modulo m (a = 21 na zegarze 16 działa tak samo jak a = 5).
 */
export function hullDobell(multiplier: number, increment: number, modulus: number): HullDobellResult {
  checkLcg({ multiplier, increment, modulus });
  const a = mod(multiplier, modulus);
  const c = mod(increment, modulus);
  const m = modulus;
  const conditions: HullDobellCondition[] = [];

  const g = gcd(c, m);
  conditions.push({
    id: 'increment-coprime',
    rule: 'przyrost i zakres nie mają wspólnego dzielnika większego niż 1',
    holds: m === 1 || g === 1,
    words:
      m === 1 || g === 1
        ? `przyrost ${c} i zakres ${m}: największy wspólny dzielnik to 1 — warunek spełniony`
        : c === 0
          ? `przyrost wynosi 0, a 0 dzieli się przez wszystko (wspólny dzielnik z ${m} to ${m}) — bez przyrostu stan 0 stoi w miejscu, więc okres nie może być pełny`
          : `przyrost ${c} i zakres ${m} mają wspólny dzielnik ${g} — wskazówka odwiedza tylko część tarczy`,
  });

  const primes = m === 1 ? [] : primeFactors(m).map((f) => f.prime);
  const badPrimes = primes.filter((p) => mod(a - 1, p) !== 0);
  conditions.push({
    id: 'prime-factors',
    rule: 'mnożnik − 1 dzieli się przez każdą liczbę pierwszą, która dzieli zakres',
    holds: badPrimes.length === 0,
    words:
      badPrimes.length === 0
        ? primes.length === 0
          ? 'zakres 1 nie ma dzielników pierwszych — warunek spełniony'
          : `${a} − 1 = ${a - 1} dzieli się przez ${primes.join(', ')} (wszystkie liczby pierwsze dzielące ${m}) — warunek spełniony`
        : `${a} − 1 = ${a - 1} nie dzieli się przez ${badPrimes.join(', ')}, a ${badPrimes.length === 1 ? 'ta liczba dzieli' : 'te liczby dzielą'} zakres ${m}`,
  });

  const needs4 = m % 4 === 0;
  const ok4 = !needs4 || mod(a - 1, 4) === 0;
  conditions.push({
    id: 'divisible-by-4',
    rule: 'jeśli zakres dzieli się przez 4, to mnożnik − 1 też dzieli się przez 4',
    holds: ok4,
    words: !needs4
      ? `zakres ${m} nie dzieli się przez 4 — warunek nie dotyczy`
      : ok4
        ? `zakres ${m} dzieli się przez 4 i ${a} − 1 = ${a - 1} też — warunek spełniony`
        : `zakres ${m} dzieli się przez 4, ale ${a} − 1 = ${a - 1} nie dzieli się przez 4`,
  });

  const failed = conditions.filter((x) => !x.holds).map((x) => x.words);
  const fullPeriod = failed.length === 0;
  return {
    fullPeriod,
    conditions,
    failed,
    summary: fullPeriod
      ? `Pełny okres: każda liczba od 0 do ${m - 1} pojawi się dokładnie raz, zanim ciąg się powtórzy.`
      : `Okres krótszy niż ${m}: ${failed.join('; ')}.`,
  };
}

/**
 * Okres policzony doświadczalnie: idziemy od ziarna, aż stan się powtórzy.
 * Gdy mnożnik nie ma wspólnego dzielnika z zakresem, przejścia są wzajemnie jednoznaczne — każdy stan leży
 * na pętli, więc wystarczy liczyć kroki do powrotu do ziarna (bez zapamiętywania stanów).
 * W przeciwnym razie może być dobieg — wtedy zapamiętujemy stany (findCycle).
 * Zwraca cycleLength = null, gdy w `maxSteps` krokach pętla się nie zamknęła.
 */
export function lcgPeriod(params: LcgParams, seed: number, maxSteps = 50_000_000): { tailLength: number; cycleLength: number | null } {
  checkLcg(params);
  const start = mod(seed, params.modulus);
  if (gcd(params.multiplier, params.modulus) === 1) {
    const gen = new Lcg(params, start);
    for (let k = 1; k <= maxSteps; k++) {
      if (gen.advanceState() === start) return { tailLength: 0, cycleLength: k };
    }
    return { tailLength: 0, cycleLength: null };
  }
  const info = findCycle(start, (x) => lcgNextState(x, params), Math.min(maxSteps, 5_000_000));
  return { tailLength: info.tailLength, cycleLength: info.cycleLength };
}

/**
 * Okres z teorii, bez przechodzenia pętli:
 *   • spełnione warunki Hulla–Dobella → okres = zakres m (dla każdego ziarna),
 *   • przyrost 0 → okres = rząd mnożnika modulo m dla ziarna względnie pierwszego z m
 *     (minstd: 2^31 − 2; RANDU: 2^29, bo m = 2^31 i mnożnik daje resztę 3 z dzielenia przez 8),
 *   • w pozostałych przypadkach okres zależy od ziarna — length = null (policz lcgPeriod).
 */
export function lcgTheoreticalPeriod(params: LcgParams): PeriodInfo {
  checkLcg(params);
  const { multiplier, increment, modulus } = params;
  const hd = hullDobell(multiplier, increment, modulus);
  if (hd.fullPeriod) {
    return { length: BigInt(modulus), log2: Math.log2(modulus), words: `pełny okres ${modulus}: ${hd.summary}` };
  }
  if (mod(increment, modulus) === 0 && modulus > 1) {
    const order = multiplicativeOrder(multiplier, modulus);
    if (order !== null) {
      return {
        length: BigInt(order),
        log2: Math.log2(order),
        words: `bez przyrostu okres = ile razy trzeba pomnożyć przez ${multiplier}, żeby wrócić do startu: ${order} (dla ziarna bez wspólnych dzielników z ${modulus}; ziarno 0 stoi w miejscu)`,
      };
    }
  }
  return { length: null, log2: null, words: `okres zależy od ziarna — ${hd.failed.join('; ')}` };
}

/** Tryb szybkiego mnożenia w Lcg.next(). */
type LcgMode = 'imul' | 'plain' | 'big';

/** Generator liniowy kongruencyjny o dowolnych parametrach. Stan = liczba 0 … m − 1. */
export class Lcg implements Prng<number, number> {
  readonly id: string;
  readonly name: string;
  readonly recipe: string;
  readonly stateBits: number;
  readonly outputBits: number;
  readonly period: PeriodInfo;
  readonly params: Required<LcgParams>;
  /** Liczba różnych wartości wyjścia (m / 2^outputShift). */
  readonly outputRange: number;
  private x: number;
  private readonly mode: LcgMode;
  private readonly divisor: number;

  constructor(params: LcgParams, seed: number, id = 'lcg', name?: string) {
    checkLcg(params);
    const shift = params.outputShift ?? 0;
    this.params = { multiplier: params.multiplier, increment: params.increment, modulus: params.modulus, outputShift: shift };
    const { multiplier: a, increment: c, modulus: m } = this.params;
    this.id = id;
    this.name = name ?? `LCG a = ${a}, c = ${c}, m = ${m}`;
    this.divisor = 2 ** shift;
    this.outputRange = Math.ceil(m / this.divisor);
    this.recipe =
      `nowy stan = (${a} × stan + ${c}) modulo ${m}; ` +
      (shift > 0 ? `wyjście = nowy stan bez ${shift} najmłodszych bitów (część całkowita z nowy stan / 2^${shift})` : 'wyjście = nowy stan');
    this.stateBits = Math.log2(m);
    this.outputBits = Math.log2(this.outputRange);
    this.period = lcgTheoreticalPeriod(this.params);
    const powerOfTwo = (m & (m - 1)) === 0 && m <= TWO32;
    if (powerOfTwo && m >= 2 && a < TWO32) this.mode = 'imul';
    else if (a * (m - 1) + c <= Number.MAX_SAFE_INTEGER) this.mode = 'plain';
    else this.mode = 'big';
    this.x = mod(Math.floor(seed), m);
  }

  getState(): number {
    return this.x;
  }
  setState(state: number): void {
    this.x = mod(Math.floor(state), this.params.modulus);
  }
  step(state: number): PrngStep<number, number> {
    const next = lcgNextState(state, this.params);
    return { state: next, output: Math.floor(next / this.divisor) };
  }

  /** Szybki krok na stanie obiektu; zwraca nowy stan. */
  advanceState(): number {
    const { multiplier: a, increment: c, modulus: m } = this.params;
    if (this.mode === 'imul') {
      // m = 2^k ≤ 2^32: liczy się tylko k najmłodszych bitów iloczynu, a te Math.imul daje dokładnie
      const low = (Math.imul(a, this.x) + c) >>> 0;
      this.x = m === TWO32 ? low : low & (m - 1);
    } else if (this.mode === 'plain') {
      this.x = (a * this.x + c) % m;
    } else {
      this.x = lcgNextState(this.x, this.params);
    }
    return this.x;
  }

  nextOutput(): number {
    return Math.floor(this.advanceState() / this.divisor);
  }
  /**
   * Liczba 32-bitowa: przy wyjściu 32-bitowym — samo wyjście; przy dłuższym — górne 32 bity;
   * przy krótszym — wyjście przeskalowane: floor(wyjście / liczba wartości × 2^32)
   * (RANDU daje wtedy same liczby parzyste — to prawda o tym generatorze, nie błąd przeliczenia).
   */
  next(): number {
    const out = this.nextOutput();
    if (this.outputRange === TWO32) return out;
    return Math.floor((out / this.outputRange) * TWO32);
  }
  nextFloat(): number {
    return this.nextOutput() / this.outputRange;
  }
  stateWords(): StateWord[] {
    return [{ name: 'stan', width: Math.ceil(this.stateBits), value: BigInt(this.x) }];
  }
  clone(): Lcg {
    const c = new Lcg(this.params, this.x, this.id, this.name);
    return c;
  }
}

/** Wektor normalny rodziny płaszczyzn (prostych) i jej opis. */
export interface LatticeVector {
  /** Współczynniki h: wszystkie krotki spełniają h1·x + h2·y (+ h3·z) ≡ stała (mod m). */
  h: number[];
  /** Górne oszacowanie liczby płaszczyzn przecinających sześcian: |h1| + |h2| (+ |h3|). */
  planesBound: number;
  /** Odstęp między sąsiednimi płaszczyznami w sześcianie jednostkowym: 1 / długość h. */
  spacing: number;
}

/**
 * Test płaszczyzn (widmowy w prostej postaci) dla LCG „nowy = (a × stan + c) modulo m".
 * Kolejne stany (x, y = a·x + c, z = a²·x + …) spełniają: h1·x + h2·y + h3·z ≡ stała (mod m)
 * dla każdego h z h1 + h2·a + h3·a² ≡ 0 (mod m). Wtedy wszystkie trójki leżą na płaszczyznach
 * h·punkt = stała + k·m — jest ich najwyżej |h1| + |h2| + |h3|.
 * Szukamy takich h o małych współczynnikach (|h_i| ≤ maxCoef): dla każdej pary (h2, h3) jest dokładnie
 * jedno h1 modulo m, wystarczy sprawdzić, czy jest małe. Zwraca znalezione h od najmniejszej liczby płaszczyzn.
 * RANDU: h = (9, −6, 1) → 15 płaszczyzn. Dla par (dim = 2): proste h1·x + h2·y = stała.
 * (Pełny test widmowy Knutha szuka najkrótszego h; tu sortujemy po liczbie płaszczyzn, a odstęp podajemy obok.)
 */
export function latticeTest(multiplier: number, modulus: number, dimension: 2 | 3 = 3, maxCoef = 50, limit = 10): LatticeVector[] {
  const a = mod(multiplier, modulus);
  const a2 = mulMod(a, a, modulus);
  const found: LatticeVector[] = [];
  const half = modulus / 2;
  const h3Range = dimension === 3 ? maxCoef : 0;
  for (let h3 = -h3Range; h3 <= h3Range; h3++) {
    for (let h2 = -maxCoef; h2 <= maxCoef; h2++) {
      // h1 ≡ −(h2·a + h3·a²) (mod m), reprezentant z (−m/2, m/2]
      let h1 = mod(-(mulMod(mod(h2, modulus), a, modulus) + mulMod(mod(h3, modulus), a2, modulus)), modulus);
      if (h1 > half) h1 -= modulus;
      if (Math.abs(h1) > maxCoef) continue;
      const h = dimension === 3 ? [h1, h2, h3] : [h1, h2];
      if (h.every((v) => v === 0)) continue;
      // h i −h to ta sama rodzina płaszczyzn: zostawiamy wersję, w której pierwsza niezerowa liczba jest dodatnia
      const firstNonZero = h.find((v) => v !== 0) as number;
      if (firstNonZero < 0) continue;
      // wielokrotność (np. 2h) wektora, który sam spełnia warunek, to ta sama rodzina płaszczyzn — pomijamy
      const g = h.reduce((acc, v) => gcd(acc, v), 0);
      if (g > 1) {
        const r = h.map((v) => v / g);
        const residue = mod(r[0] + mulMod(mod(r[1], modulus), a, modulus) + (dimension === 3 ? mulMod(mod(r[2], modulus), a2, modulus) : 0), modulus);
        if (residue === 0) continue;
      }
      const planesBound = h.reduce((s, v) => s + Math.abs(v), 0);
      const length = Math.sqrt(h.reduce((s, v) => s + v * v, 0));
      found.push({ h: h.map((v) => v + 0), planesBound, spacing: 1 / length });
    }
  }
  found.sort((p, q) => p.planesBound - q.planesBound || q.spacing - p.spacing);
  return found.slice(0, limit);
}

/**
 * Na ilu płaszczyznach z rodziny h leżą podane krotki stanów (liczby całkowite 0 … m − 1).
 * Wzór: numer płaszczyzny = część całkowita z (h · krotka) / m. Zwraca też, czy wszystkie krotki dają
 * tę samą resztę (h · krotka) modulo m — tylko wtedy to naprawdę jest rodzina płaszczyzn.
 */
export function planesCovering(tuples: ArrayLike<ArrayLike<number>>, h: readonly number[], modulus: number): { planes: number; sameResidue: boolean; planeIndices: number[] } {
  const indices = new Set<number>();
  let residue: number | null = null;
  let sameResidue = true;
  for (let t = 0; t < tuples.length; t++) {
    const p = tuples[t];
    let dot = 0;
    for (let i = 0; i < h.length; i++) dot += h[i] * p[i];
    const r = mod(dot, modulus);
    if (residue === null) residue = r;
    else if (r !== residue) sameResidue = false;
    indices.add(Math.floor(dot / modulus));
  }
  return { planes: indices.size, sameResidue, planeIndices: [...indices].sort((x, y) => x - y) };
}

/**
 * Jaki odsetek kolejnych krotek (x_i, x_{i+1}[, x_{i+2}]) z ciągu stanów spełnia h · krotka ≡ 0 (mod m).
 * Dla RANDU i h = (9, −6, 1): 100%; dla dobrego generatora: ok. 1/m, czyli praktycznie 0.
 */
export function linearRelationFraction(states: ArrayLike<number>, h: readonly number[], modulus: number): number {
  const d = h.length;
  const count = states.length - d + 1;
  if (count <= 0) return NaN;
  let hits = 0;
  for (let i = 0; i < count; i++) {
    let dot = 0;
    for (let k = 0; k < d; k++) dot += h[k] * states[i + k];
    if (mod(dot, modulus) === 0) hits++;
  }
  return hits / count;
}

/** Reszta z (9 × x − 6 × y + z) modulo 2^31. Dla trzech kolejnych stanów RANDU zawsze 0, bo a² ≡ 6a − 9 (mod 2^31). */
export function randuRelation(x: number, y: number, z: number): number {
  return mod(9 * x - 6 * y + z, 2 ** 31);
}

// ═════════════════════════════ bity ═════════════════════════════

function checkWidth(width: number): void {
  if (!Number.isInteger(width) || width < 1 || width > 32) throw new Error(`szerokość słowa musi być od 1 do 32 bitów, dostałem ${width}`);
}

/** Maska z `width` zapalonymi najmłodszymi bitami, np. maskOf(8) = 255. */
export function maskOf(width: number): number {
  checkWidth(width);
  return width === 32 ? 0xffffffff : 2 ** width - 1;
}

/** Liczba → tablica lampek 0/1. NAJSTARSZY bit PIERWSZY (tak, jak się zapisuje liczby): toBits(5, 4) = [0, 1, 0, 1]. */
export function toBits(x: number, width: number): number[] {
  checkWidth(width);
  const v = (x & maskOf(width)) >>> 0;
  const out: number[] = new Array(width);
  for (let i = 0; i < width; i++) out[i] = (v >>> (width - 1 - i)) & 1;
  return out;
}

/** Tablica lampek (najstarszy bit pierwszy) → liczba. */
export function fromBits(bits: ArrayLike<number>): number {
  let v = 0;
  for (let i = 0; i < bits.length; i++) v = v * 2 + (bits[i] ? 1 : 0);
  return v;
}

/** Jak toBits, ale dla BigInt o dowolnej szerokości (np. 64-bitowe stany xorshift). */
export function bigToBits(x: bigint, width: number): number[] {
  const v = BigInt.asUintN(width, x);
  const out: number[] = new Array(width);
  for (let i = 0; i < width; i++) out[i] = Number((v >> BigInt(width - 1 - i)) & 1n);
  return out;
}

/** Przesunięcie w lewo o k: lampki wędrują w stronę starszych bitów, z prawej wchodzą zera, z lewej wypadają. */
export function shiftLeftBits(x: number, k: number, width: number): number {
  const mask = maskOf(width);
  if (k >= width) return 0;
  return ((x << k) & mask) >>> 0;
}

/** Przesunięcie w prawo o k (bez znaku): z lewej wchodzą zera, z prawej lampki wypadają. */
export function shiftRightBits(x: number, k: number, width: number): number {
  const mask = maskOf(width);
  if (k >= width) return 0;
  return ((x & mask) >>> k) >>> 0;
}

/** Obrót w lewo o k: lampki, które wypadają z lewej, wracają z prawej. */
export function rotateLeftBits(x: number, k: number, width: number): number {
  const mask = maskOf(width);
  const r = mod(k, width);
  const v = (x & mask) >>> 0;
  if (r === 0) return v;
  return ((shiftLeftBits(v, r, width) | shiftRightBits(v, width - r, width)) & mask) >>> 0;
}

/** Obrót w prawo o k. */
export function rotateRightBits(x: number, k: number, width: number): number {
  return rotateLeftBits(x, width - mod(k, width), width);
}

/** XOR („albo-albo"): lampka zapalona, gdy dokładnie jedna z dwóch była zapalona. */
export function xorBits(a: number, b: number, width: number): number {
  return ((a ^ b) & maskOf(width)) >>> 0;
}
/** AND („i"): lampka zapalona, gdy obie były zapalone — nakładanie maski. */
export function andBits(a: number, b: number, width: number): number {
  return (a & b & maskOf(width)) >>> 0;
}
/** OR („lub"): lampka zapalona, gdy choć jedna była zapalona. */
export function orBits(a: number, b: number, width: number): number {
  return ((a | b) & maskOf(width)) >>> 0;
}
/** NOT: każda lampka odwrócona. */
export function notBits(a: number, width: number): number {
  return (~a & maskOf(width)) >>> 0;
}

/** Liczba zapalonych lampek (bitów równych 1) w liczbie 32-bitowej. */
export function popCount(x: number): number {
  let v = x >>> 0;
  let count = 0;
  while (v !== 0) {
    v &= v - 1; // gasi najmłodszą zapaloną lampkę
    count++;
  }
  return count;
}

/** Odległość Hamminga: na ilu pozycjach dwie liczby mają różne bity = liczba lampek w a XOR b. */
export function hammingDistance(a: number, b: number): number {
  return popCount((a ^ b) >>> 0);
}

/** Bit numer i (0 = najmłodszy). */
export function bitAt(x: number, i: number): number {
  return (x >>> i) & 1;
}

/** Wartości bitu numer `bit` w kolejnych liczbach ciągu (lekcja 4.6: najmłodszy bit LCG daje 0, 1, 0, 1, …). */
export function bitColumn(values: ArrayLike<number>, bit: number): Uint8Array {
  const out = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) {
    out[i] = bit < 32 ? (values[i] >>> bit) & 1 : Math.floor(values[i] / 2 ** bit) % 2;
  }
  return out;
}

/** „x XOR (x przesunięte o k)" w trzech rzędach lampek — podstawowy ruch xorshift. */
export function xorShiftTrace(x: number, k: number, direction: 'left' | 'right', width: number): { input: number[]; shifted: number[]; output: number[]; value: number } {
  const shifted = direction === 'left' ? shiftLeftBits(x, k, width) : shiftRightBits(x, k, width);
  const value = xorBits(x, shifted, width);
  return { input: toBits(x, width), shifted: toBits(shifted, width), output: toBits(value, width), value };
}

/** Maska 64 bitów: 2^64 − 1. */
export const MASK64 = (1n << 64n) - 1n;

/** Obrót słowa 64-bitowego w lewo o k (0 ≤ k < 64). */
export function rotl64(x: bigint, k: number): bigint {
  const r = BigInt(mod(k, 64));
  if (r === 0n) return x & MASK64;
  return ((x << r) | ((x & MASK64) >> (64n - r))) & MASK64;
}

// ─────────── szybka arytmetyka 64-bitowa na parach (hi, lo) liczb 32-bitowych ───────────
// Wyniki trafiają do zmiennych RH (górna połówka) i RL (dolna), żeby nie tworzyć tablic w gorących pętlach.
let RH = 0;
let RL = 0;

/** (ah, al) + (bh, bl) modulo 2^64 → RH, RL. */
function add64(ah: number, al: number, bh: number, bl: number): void {
  const lo = al + bl;
  RL = lo >>> 0;
  RH = (ah + bh + (lo >= TWO32 ? 1 : 0)) >>> 0;
}

/** (ah, al) × (bh, bl) modulo 2^64 → RH, RL. Iloczyn dolnych połówek składamy z kawałków 16-bitowych (jak w rng.ts). */
function mul64(ah: number, al: number, bh: number, bl: number): void {
  const a0 = al & 0xffff;
  const a1 = al >>> 16;
  const b0 = bl & 0xffff;
  const b1 = bl >>> 16;
  const p00 = a0 * b0;
  const p01 = a0 * b1;
  const p10 = a1 * b0;
  const p11 = a1 * b1;
  const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
  RL = (((mid & 0xffff) << 16) | (p00 & 0xffff)) >>> 0;
  RH = (p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16) + Math.imul(ah, bl) + Math.imul(al, bh)) >>> 0;
}

/** Obrót w lewo o k (1 ≤ k ≤ 63) → RH, RL. */
function rotl64Pair(hi: number, lo: number, k: number): void {
  if (k >= 32) {
    const t = hi;
    hi = lo;
    lo = t;
    k -= 32;
  }
  if (k === 0) {
    RH = hi >>> 0;
    RL = lo >>> 0;
    return;
  }
  RH = ((hi << k) | (lo >>> (32 - k))) >>> 0;
  RL = ((lo << k) | (hi >>> (32 - k))) >>> 0;
}

function toBig(hi: number, lo: number): bigint {
  return (BigInt(hi >>> 0) << 32n) | BigInt(lo >>> 0);
}
function hiOf(x: bigint): number {
  return Number((x >> 32n) & 0xffffffffn);
}
function loOf(x: bigint): number {
  return Number(x & 0xffffffffn);
}
/** Ułamek 53-bitowy z liczby 64-bitowej zapisanej w połówkach: (górne 53 bity) / 2^53. */
function float53FromPair(hi: number, lo: number): number {
  return (hi * TWO21 + (lo >>> 11)) / TWO53;
}

function toBigSeed(seed: number | bigint): bigint {
  if (typeof seed === 'bigint') return BigInt.asUintN(64, seed);
  if (!Number.isSafeInteger(seed) || seed < 0) throw new Error(`ziarno musi być nieujemną liczbą całkowitą, dostałem ${seed}`);
  return BigInt(seed);
}

// ═════════════════════════════ rodzina xorshift ═════════════════════════════

/**
 * Trzy podkroki xorshift32 (Marsaglia 2003, przesunięcia 13, 17, 5) ze stanem po każdym — do lampek w lekcji 4.8:
 *   1. stan = stan XOR (stan przesunięty w lewo o 13),
 *   2. stan = stan XOR (stan przesunięty w prawo o 17),
 *   3. stan = stan XOR (stan przesunięty w lewo o 5).
 */
export function xorshift32Substeps(state: number): Array<{ words: string; shifted: number; state: number }> {
  let x = state >>> 0;
  const out: Array<{ words: string; shifted: number; state: number }> = [];
  let s = (x << 13) >>> 0;
  x = (x ^ s) >>> 0;
  out.push({ words: 'stan XOR (stan przesunięty w lewo o 13)', shifted: s, state: x });
  s = x >>> 17;
  x = (x ^ s) >>> 0;
  out.push({ words: 'stan XOR (stan przesunięty w prawo o 17)', shifted: s, state: x });
  s = (x << 5) >>> 0;
  x = (x ^ s) >>> 0;
  out.push({ words: 'stan XOR (stan przesunięty w lewo o 5)', shifted: s, state: x });
  return out;
}

/** Xorshift32 (13, 17, 5). Stan: niezerowa liczba 32-bitowa; wyjście = nowy stan. Okres 2^32 − 1. */
export class Xorshift32 implements Prng<number, number> {
  readonly id = 'xorshift32';
  readonly name = 'Xorshift32 (Marsaglia)';
  readonly recipe = 'stan ^= stan << 13; stan ^= stan >> 17; stan ^= stan << 5 (wszystko na 32 bitach); wyjście = nowy stan';
  readonly stateBits = 32;
  readonly outputBits = 32;
  readonly period: PeriodInfo = { length: 2n ** 32n - 1n, log2: 32, words: '2^32 − 1: każdy niezerowy stan raz; stan 0 jest zakazany (XOR zer daje zero na zawsze)' };
  private x: number;

  constructor(seed = 2463534242) {
    this.x = 0;
    this.setState(seed);
  }
  getState(): number {
    return this.x;
  }
  setState(state: number): void {
    const v = state >>> 0;
    if (v === 0) throw new Error('Xorshift32: stan nie może być zerem');
    this.x = v;
  }
  step(state: number): PrngStep<number, number> {
    let x = state >>> 0;
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    return { state: x, output: x };
  }
  nextOutput(): number {
    let x = this.x;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.x = x >>> 0;
    return this.x;
  }
  next(): number {
    return this.nextOutput();
  }
  nextFloat(): number {
    return this.nextOutput() / TWO32;
  }
  stateWords(): StateWord[] {
    return [{ name: 'stan', width: 32, value: BigInt(this.x) }];
  }
  clone(): Xorshift32 {
    return new Xorshift32(this.x);
  }
}

/** Xorshift64 (13, 7, 17). Stan: niezerowa liczba 64-bitowa; wyjście = nowy stan. Okres 2^64 − 1. */
export class Xorshift64 implements Prng<bigint, bigint> {
  readonly id = 'xorshift64';
  readonly name = 'Xorshift64 (Marsaglia)';
  readonly recipe = 'stan ^= stan << 13; stan ^= stan >> 7; stan ^= stan << 17 (na 64 bitach); wyjście = nowy stan';
  readonly stateBits = 64;
  readonly outputBits = 64;
  readonly period: PeriodInfo = { length: 2n ** 64n - 1n, log2: 64, words: '2^64 − 1: każdy niezerowy stan raz; stan 0 jest zakazany' };
  private hi = 0;
  private lo = 0;

  constructor(seed: number | bigint = 88172645463325252n) {
    this.setState(toBigSeed(seed));
  }
  getState(): bigint {
    return toBig(this.hi, this.lo);
  }
  setState(state: bigint): void {
    const v = BigInt.asUintN(64, state);
    if (v === 0n) throw new Error('Xorshift64: stan nie może być zerem');
    this.hi = hiOf(v);
    this.lo = loOf(v);
  }
  step(state: bigint): PrngStep<bigint, bigint> {
    let x = state & MASK64;
    x ^= (x << 13n) & MASK64;
    x ^= x >> 7n;
    x ^= (x << 17n) & MASK64;
    return { state: x, output: x };
  }
  private advance(): void {
    let hi = this.hi;
    let lo = this.lo;
    // stan ^= stan << 13
    hi = (hi ^ ((hi << 13) | (lo >>> 19))) >>> 0;
    lo = (lo ^ (lo << 13)) >>> 0;
    // stan ^= stan >> 7
    lo = (lo ^ ((lo >>> 7) | (hi << 25))) >>> 0;
    hi = (hi ^ (hi >>> 7)) >>> 0;
    // stan ^= stan << 17
    hi = (hi ^ ((hi << 17) | (lo >>> 15))) >>> 0;
    lo = (lo ^ (lo << 17)) >>> 0;
    this.hi = hi;
    this.lo = lo;
  }
  nextOutput(): bigint {
    this.advance();
    return toBig(this.hi, this.lo);
  }
  /** Górne 32 bity wyjścia. */
  next(): number {
    this.advance();
    return this.hi;
  }
  /** Górne 53 bity wyjścia / 2^53. */
  nextFloat(): number {
    this.advance();
    return float53FromPair(this.hi, this.lo);
  }
  stateWords(): StateWord[] {
    return [{ name: 'stan', width: 64, value: this.getState() }];
  }
  clone(): Xorshift64 {
    return new Xorshift64(this.getState());
  }
}

/** Jeden krok SplitMix64 (czysty, BigInt): stan += złota stała; wyjście = wymieszany stan. */
export function splitmix64Step(state: bigint): PrngStep<bigint, bigint> {
  const s = (state + 0x9e3779b97f4a7c15n) & MASK64;
  let z = s;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  return { state: s, output: z ^ (z >> 31n) };
}

/**
 * SplitMix64 (Steele, Lea, Flood 2014; używany w Javie jako SplittableRandom):
 *   1. stan = stan + 0x9E3779B97F4A7C15 (2^64 podzielone przez złotą liczbę) — to zwykły licznik,
 *   2. wyjście = stan przepuszczony przez mieszanie: XOR z przesunięciem, mnożenie, XOR, mnożenie, XOR.
 * Okres 2^64: licznik przechodzi przez wszystkie stany, bo dodawana stała jest nieparzysta.
 */
export class SplitMix64 implements Prng<bigint, bigint> {
  readonly id = 'splitmix64';
  readonly name = 'SplitMix64';
  readonly recipe =
    'stan = stan + 0x9E3779B97F4A7C15; z = stan; z = (z XOR z>>30) × 0xBF58476D1CE4E5B9; z = (z XOR z>>27) × 0x94D049BB133111EB; wyjście = z XOR z>>31 (wszystko modulo 2^64)';
  readonly stateBits = 64;
  readonly outputBits = 64;
  readonly period: PeriodInfo = { length: 2n ** 64n, log2: 64, words: '2^64: stan to licznik, który przechodzi przez wszystkie 64-bitowe liczby' };
  private hi = 0;
  private lo = 0;

  constructor(seed: number | bigint = 0) {
    this.setState(toBigSeed(seed));
  }
  getState(): bigint {
    return toBig(this.hi, this.lo);
  }
  setState(state: bigint): void {
    const v = BigInt.asUintN(64, state);
    this.hi = hiOf(v);
    this.lo = loOf(v);
  }
  step(state: bigint): PrngStep<bigint, bigint> {
    return splitmix64Step(state);
  }
  private advance(): void {
    add64(this.hi, this.lo, 0x9e3779b9, 0x7f4a7c15);
    this.hi = RH;
    this.lo = RL;
    // z ^= z >> 30; z *= 0xBF58476D1CE4E5B9
    let zh = this.hi;
    let zl = this.lo;
    let sl = ((zl >>> 30) | (zh << 2)) >>> 0;
    mul64((zh ^ (zh >>> 30)) >>> 0, (zl ^ sl) >>> 0, 0xbf58476d, 0x1ce4e5b9);
    zh = RH;
    zl = RL;
    // z ^= z >> 27; z *= 0x94D049BB133111EB
    sl = ((zl >>> 27) | (zh << 5)) >>> 0;
    mul64((zh ^ (zh >>> 27)) >>> 0, (zl ^ sl) >>> 0, 0x94d049bb, 0x133111eb);
    zh = RH;
    zl = RL;
    // z ^= z >> 31
    RL = (zl ^ ((zl >>> 31) | (zh << 1))) >>> 0;
    RH = (zh ^ (zh >>> 31)) >>> 0;
  }
  nextOutput(): bigint {
    this.advance();
    return toBig(RH, RL);
  }
  next(): number {
    this.advance();
    return RH;
  }
  nextFloat(): number {
    this.advance();
    return float53FromPair(RH, RL);
  }
  stateWords(): StateWord[] {
    return [{ name: 'licznik', width: 64, value: this.getState() }];
  }
  clone(): SplitMix64 {
    return new SplitMix64(this.getState());
  }
}

/** Cztery słowa stanu xoshiro256 z SplitMix64(ziarno) — sposób siania zalecany przez autorów. */
export function seedXoshiro256(seed: number | bigint): [bigint, bigint, bigint, bigint] {
  let s = toBigSeed(seed);
  const out: bigint[] = [];
  for (let i = 0; i < 4; i++) {
    const r = splitmix64Step(s);
    s = r.state;
    out.push(r.output);
  }
  return out as [bigint, bigint, bigint, bigint];
}

/** Dwa słowa stanu xoroshiro128 z SplitMix64(ziarno). */
export function seedXoroshiro128(seed: number | bigint): [bigint, bigint] {
  const [a, b] = seedXoshiro256(seed);
  return [a, b];
}

/**
 * xoshiro256** (Blackman, Vigna 2018). Stan: cztery słowa 64-bitowe s0…s3 (nie wszystkie zerowe).
 * Przepis:
 *   wyjście = obróć(s1 × 5, o 7) × 9                         — „gwiazdki": mnożenia i obrót mieszają bity wyjścia,
 *   t = s1 << 17;  s2 ^= s0;  s3 ^= s1;  s1 ^= s2;  s0 ^= s3;  s2 ^= t;  s3 = obróć(s3, o 45)  — liniowa część: tylko XOR, przesunięcia, obroty.
 * Okres 2^256 − 1. Zgodny z xoshiro256starstar.c (prng.di.unimi.it).
 */
export class Xoshiro256StarStar implements Prng<[bigint, bigint, bigint, bigint], bigint> {
  readonly id = 'xoshiro256**';
  readonly name = 'xoshiro256**';
  readonly recipe =
    'wyjście = obróć(s1 × 5, 7) × 9; potem t = s1 << 17; s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3; s2 ^= t; s3 = obróć(s3, 45) (na 64 bitach)';
  readonly stateBits = 256;
  readonly outputBits = 64;
  readonly period: PeriodInfo = { length: 2n ** 256n - 1n, log2: 256, words: '2^256 − 1 — więcej kroków, niż wykonają wszystkie komputery świata' };
  /** s0hi, s0lo, s1hi, s1lo, s2hi, s2lo, s3hi, s3lo */
  private readonly s = new Uint32Array(8);

  /** Ziarno liczbowe → stan z SplitMix64; albo podaj gotowy stan (cztery słowa). */
  constructor(seed: number | bigint | readonly [bigint, bigint, bigint, bigint] = 0) {
    this.setState(typeof seed === 'object' ? [seed[0], seed[1], seed[2], seed[3]] : seedXoshiro256(seed));
  }
  getState(): [bigint, bigint, bigint, bigint] {
    const s = this.s;
    return [toBig(s[0], s[1]), toBig(s[2], s[3]), toBig(s[4], s[5]), toBig(s[6], s[7])];
  }
  setState(state: [bigint, bigint, bigint, bigint]): void {
    if (state.every((w) => BigInt.asUintN(64, w) === 0n)) throw new Error('xoshiro256**: stan nie może być samymi zerami');
    for (let i = 0; i < 4; i++) {
      const w = BigInt.asUintN(64, state[i]);
      this.s[2 * i] = hiOf(w);
      this.s[2 * i + 1] = loOf(w);
    }
  }
  step(state: [bigint, bigint, bigint, bigint]): PrngStep<[bigint, bigint, bigint, bigint], bigint> {
    let [s0, s1, s2, s3] = state.map((w) => w & MASK64);
    const output = (rotl64((s1 * 5n) & MASK64, 7) * 9n) & MASK64;
    const t = (s1 << 17n) & MASK64;
    s2 ^= s0;
    s3 ^= s1;
    s1 ^= s2;
    s0 ^= s3;
    s2 ^= t;
    s3 = rotl64(s3, 45);
    return { state: [s0, s1, s2, s3], output };
  }
  /** Szybki krok; wynik w RH, RL. */
  private advance(): void {
    const s = this.s;
    // wyjście: s1 × 5 = (s1 << 2) + s1; obrót o 7; × 9 = (x << 3) + x
    const s1h = s[2];
    const s1l = s[3];
    add64(((s1h << 2) | (s1l >>> 30)) >>> 0, (s1l << 2) >>> 0, s1h, s1l);
    rotl64Pair(RH, RL, 7);
    const rh = RH;
    const rl = RL;
    add64(((rh << 3) | (rl >>> 29)) >>> 0, (rl << 3) >>> 0, rh, rl);
    const outH = RH;
    const outL = RL;
    // t = s1 << 17
    const th = ((s1h << 17) | (s1l >>> 15)) >>> 0;
    const tl = (s1l << 17) >>> 0;
    s[4] ^= s[0]; // s2 ^= s0
    s[5] ^= s[1];
    s[6] ^= s[2]; // s3 ^= s1
    s[7] ^= s[3];
    s[2] ^= s[4]; // s1 ^= s2
    s[3] ^= s[5];
    s[0] ^= s[6]; // s0 ^= s3
    s[1] ^= s[7];
    s[4] ^= th; // s2 ^= t
    s[5] ^= tl;
    rotl64Pair(s[6], s[7], 45); // s3 = obróć(s3, 45)
    s[6] = RH;
    s[7] = RL;
    RH = outH;
    RL = outL;
  }
  nextOutput(): bigint {
    this.advance();
    return toBig(RH, RL);
  }
  next(): number {
    this.advance();
    return RH;
  }
  nextFloat(): number {
    this.advance();
    return float53FromPair(RH, RL);
  }
  stateWords(): StateWord[] {
    return this.getState().map((value, i) => ({ name: `s${i}`, width: 64, value }));
  }
  clone(): Xoshiro256StarStar {
    return new Xoshiro256StarStar(this.getState());
  }
}

/**
 * xoroshiro128+ (Blackman, Vigna; wersja 2018 ze stałymi 24, 16, 37). Stan: dwa słowa 64-bitowe s0, s1.
 *   wyjście = s0 + s1  (modulo 2^64);
 *   s1 ^= s0;  s0 = obróć(s0, 24) XOR s1 XOR (s1 << 16);  s1 = obróć(s1, 37).
 * Okres 2^128 − 1. Najmłodsze bity wyjścia są słabe (autorzy zalecają brać górne bity — tak robią next() i nextFloat()).
 */
export class Xoroshiro128Plus implements Prng<[bigint, bigint], bigint> {
  readonly id = 'xoroshiro128+';
  readonly name = 'xoroshiro128+';
  readonly recipe = 'wyjście = s0 + s1; potem s1 ^= s0; s0 = obróć(s0, 24) XOR s1 XOR (s1 << 16); s1 = obróć(s1, 37) (na 64 bitach)';
  readonly stateBits = 128;
  readonly outputBits = 64;
  readonly period: PeriodInfo = { length: 2n ** 128n - 1n, log2: 128, words: '2^128 − 1' };
  private readonly s = new Uint32Array(4);

  constructor(seed: number | bigint | readonly [bigint, bigint] = 0) {
    this.setState(typeof seed === 'object' ? [seed[0], seed[1]] : seedXoroshiro128(seed));
  }
  getState(): [bigint, bigint] {
    return [toBig(this.s[0], this.s[1]), toBig(this.s[2], this.s[3])];
  }
  setState(state: [bigint, bigint]): void {
    const a = BigInt.asUintN(64, state[0]);
    const b = BigInt.asUintN(64, state[1]);
    if (a === 0n && b === 0n) throw new Error('xoroshiro128+: stan nie może być samymi zerami');
    this.s[0] = hiOf(a);
    this.s[1] = loOf(a);
    this.s[2] = hiOf(b);
    this.s[3] = loOf(b);
  }
  step(state: [bigint, bigint]): PrngStep<[bigint, bigint], bigint> {
    const s0 = state[0] & MASK64;
    let s1 = state[1] & MASK64;
    const output = (s0 + s1) & MASK64;
    s1 ^= s0;
    const n0 = rotl64(s0, 24) ^ s1 ^ ((s1 << 16n) & MASK64);
    const n1 = rotl64(s1, 37);
    return { state: [n0, n1], output };
  }
  private advance(): void {
    const s = this.s;
    add64(s[0], s[1], s[2], s[3]);
    const outH = RH;
    const outL = RL;
    const x1h = (s[2] ^ s[0]) >>> 0; // s1 ^= s0
    const x1l = (s[3] ^ s[1]) >>> 0;
    rotl64Pair(s[0], s[1], 24);
    s[0] = RH ^ x1h ^ (((x1h << 16) | (x1l >>> 16)) >>> 0);
    s[1] = RL ^ x1l ^ ((x1l << 16) >>> 0);
    rotl64Pair(x1h, x1l, 37);
    s[2] = RH;
    s[3] = RL;
    RH = outH;
    RL = outL;
  }
  nextOutput(): bigint {
    this.advance();
    return toBig(RH, RL);
  }
  next(): number {
    this.advance();
    return RH;
  }
  nextFloat(): number {
    this.advance();
    return float53FromPair(RH, RL);
  }
  stateWords(): StateWord[] {
    return this.getState().map((value, i) => ({ name: `s${i}`, width: 64, value }));
  }
  clone(): Xoroshiro128Plus {
    return new Xoroshiro128Plus(this.getState());
  }
}

// ═════════════════════════════ Mersenne Twister ═════════════════════════════

const MT_N = 624;
const MT_M = 397;
const MT_MATRIX = 0x9908b0df;
const MT_UPPER = 0x80000000;
const MT_LOWER = 0x7fffffff;

/** Stan MT19937: 624 słowa 32-bitowe i pozycja następnego słowa (624 = przed następnym wyjściem trzeba „przekręcić"). */
export interface MtState {
  key: Uint32Array;
  pos: number;
}

/**
 * Wygładzanie wyjścia (tempering): miesza bity słowa stanu, żeby wyjście lepiej wypadało w testach równomierności.
 *   y ^= y >> 11;  y ^= (y << 7) AND 0x9D2C5680;  y ^= (y << 15) AND 0xEFC60000;  y ^= y >> 18.
 */
export function mtTemper(word: number): number {
  let y = word >>> 0;
  y ^= y >>> 11;
  y ^= (y << 7) & 0x9d2c5680;
  y ^= (y << 15) & 0xefc60000;
  y ^= y >>> 18;
  return y >>> 0;
}

/**
 * Odwrócenie wygładzania — każdy z czterech kroków da się cofnąć, bo XOR z przesuniętą kopią
 * odtwarza się kawałkami: najpierw bity, których przesunięcie nie dotknęło, potem kolejne.
 */
export function mtUntemper(output: number): number {
  let y = output >>> 0;
  y ^= y >>> 18; // 18 ≥ 16: jedno powtórzenie wystarczy
  y ^= (y << 15) & 0xefc60000; // bity ruszane przez maskę zależą tylko od nieruszanych
  let x = y;
  for (let i = 0; i < 4; i++) x = y ^ ((x << 7) & 0x9d2c5680); // co powtórzenie 7 kolejnych bitów jest już dobrych
  y = x >>> 0;
  x = y;
  for (let i = 0; i < 3; i++) x = y ^ (x >>> 11);
  return x >>> 0;
}

/** „Przekręcenie" (twist) w miejscu: każde słowo zastępuje kombinacja jego górnego bitu, dolnych bitów sąsiada i słowa o 397 dalej. */
function mtTwist(mt: Uint32Array): void {
  for (let i = 0; i < MT_N; i++) {
    const y = (mt[i] & MT_UPPER) | (mt[(i + 1) % MT_N] & MT_LOWER);
    let v = mt[(i + MT_M) % MT_N] ^ (y >>> 1);
    if (y & 1) v ^= MT_MATRIX;
    mt[i] = v;
  }
}

/** Sianie z jednej liczby (init_genrand): słowo[i] = 1812433253 × (słowo[i−1] XOR słowo[i−1] >> 30) + i. */
function mtInitGenrand(seed: number): Uint32Array {
  const mt = new Uint32Array(MT_N);
  mt[0] = seed >>> 0;
  for (let i = 1; i < MT_N; i++) {
    const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
    mt[i] = (Math.imul(1812433253, prev) + i) >>> 0;
  }
  return mt;
}

/** Sianie z tablicy (init_by_array) — tak sieje numpy.random.RandomState(lista liczb). */
function mtInitByArray(key: ArrayLike<number>): Uint32Array {
  if (key.length === 0) throw new Error('MT19937: tablica ziarna nie może być pusta');
  const mt = mtInitGenrand(19650218);
  let i = 1;
  let j = 0;
  for (let k = Math.max(MT_N, key.length); k > 0; k--) {
    mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + (key[j] >>> 0) + j) >>> 0;
    i++;
    j++;
    if (i >= MT_N) {
      mt[0] = mt[MT_N - 1];
      i = 1;
    }
    if (j >= key.length) j = 0;
  }
  for (let k = MT_N - 1; k > 0; k--) {
    mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i) >>> 0;
    i++;
    if (i >= MT_N) {
      mt[0] = mt[MT_N - 1];
      i = 1;
    }
  }
  mt[0] = 0x80000000;
  return mt;
}

/**
 * Mersenne Twister MT19937 (Matsumoto, Nishimura 1998) — zgodny z mt19937ar.c i numpy.random.RandomState.
 * Stan: 624 słowa po 32 bity (19 968 bitów) + pozycja. Przepis:
 *   gdy zużyto wszystkie 624 słowa: „przekręć" całą tablicę (twist),
 *   wyjście = wygładź(słowo[pozycja]); pozycja + 1.
 * Okres 2^19937 − 1 (liczba pierwsza Mersenne'a — stąd nazwa).
 * Wady: duży stan, wolne „rozgrzewanie" po stanie z wieloma zerami, a z 624 kolejnych wyników da się odtworzyć
 * stan i przewidzieć całą przyszłość (mtRecoverState).
 * Ziarno liczbowe = init_genrand(ziarno) — tak samo jak numpy.random.RandomState(ziarno) i std::mt19937(ziarno).
 */
export class MersenneTwister implements Prng<MtState, number> {
  readonly id = 'mt19937';
  readonly name = 'Mersenne Twister (MT19937)';
  readonly recipe = 'gdy zużyto 624 słowa stanu — przekręć tablicę; wyjście = wygładź(słowo[pozycja]); pozycja + 1';
  readonly stateBits = 19968;
  readonly outputBits = 32;
  readonly period: PeriodInfo = { length: null, log2: 19937, words: '2^19937 − 1 (liczba 6002-cyfrowa) — za długa, żeby ją zapisać w liczbie' };
  private mt: Uint32Array;
  private pos: number;

  constructor(seed: number | ArrayLike<number> = 5489) {
    this.mt = typeof seed === 'number' ? mtInitGenrand(seed) : mtInitByArray(seed);
    this.pos = MT_N;
  }
  getState(): MtState {
    return { key: this.mt.slice(), pos: this.pos };
  }
  setState(state: MtState): void {
    if (state.key.length !== MT_N) throw new Error('MT19937: stan musi mieć 624 słowa');
    this.mt = Uint32Array.from(state.key);
    this.pos = Math.max(0, Math.min(MT_N, Math.floor(state.pos)));
  }
  step(state: MtState): PrngStep<MtState, number> {
    const key = Uint32Array.from(state.key);
    let pos = state.pos;
    if (pos >= MT_N) {
      mtTwist(key);
      pos = 0;
    }
    const output = mtTemper(key[pos]);
    return { state: { key, pos: pos + 1 }, output };
  }
  nextOutput(): number {
    if (this.pos >= MT_N) {
      mtTwist(this.mt);
      this.pos = 0;
    }
    return mtTemper(this.mt[this.pos++]);
  }
  next(): number {
    return this.nextOutput();
  }
  /** Ułamek z JEDNEGO wyjścia: u / 2^32. (numpy random_sample używa dwóch — patrz randomSample.) */
  nextFloat(): number {
    return this.nextOutput() / TWO32;
  }
  /** Ułamek 53-bitowy z dwóch wyjść (genrand_res53) — identyczny z numpy.random.RandomState.random_sample(). */
  randomSample(): number {
    const a = this.nextOutput();
    const b = this.nextOutput();
    return float53From(a, b);
  }
  /** Pierwsze 8 słów stanu i pozycja (całe 624 słowa są w getState). */
  stateWords(): StateWord[] {
    const out: StateWord[] = [{ name: 'pozycja', width: 10, value: BigInt(this.pos) }];
    for (let i = 0; i < 8; i++) out.push({ name: `słowo ${i}`, width: 32, value: BigInt(this.mt[i]) });
    return out;
  }
  clone(): MersenneTwister {
    const c = new MersenneTwister(0);
    c.setState(this.getState());
    return c;
  }
}

/**
 * Odtworzenie stanu MT19937 z 624 KOLEJNYCH wyników: każdy wynik to wygładzone słowo stanu,
 * a wygładzanie da się odwrócić. Po ustawieniu zwróconego stanu generator przewiduje wszystkie następne wyniki.
 * (Dlatego Mersenne Twister nie nadaje się tam, gdzie ktoś mógłby zgadywać przyszłe liczby.)
 */
export function mtRecoverState(outputs: ArrayLike<number>): MtState {
  if (outputs.length < MT_N) throw new Error('mtRecoverState: potrzeba 624 kolejnych wyników');
  const key = new Uint32Array(MT_N);
  for (let i = 0; i < MT_N; i++) key[i] = mtUntemper(outputs[outputs.length - MT_N + i]);
  return { key, pos: MT_N };
}

// ═════════════════════════════ PCG32 ═════════════════════════════

const PCG_MULTIPLIER = 6364136223846793005n;

/** Etap 1 PCG: zwykły krok LCG na 64 bitach — nowy stan = stan × 6364136223846793005 + przyrost (modulo 2^64). */
export function pcgStateStep(state: bigint, increment: bigint): bigint {
  return (state * PCG_MULTIPLIER + (increment | 1n)) & MASK64;
}

/** Etap 2 PCG rozpisany: z którego kawałka stanu powstaje wyjście (XSH-RR = „xorshift high, random rotation"). */
export interface PcgOutputTrace {
  oldState: bigint;
  /** stan >> 18 */
  shifted: bigint;
  /** (stan >> 18) XOR stan */
  xored: bigint;
  /** 32 bity: ((stan >> 18) XOR stan) >> 27 — środkowe bity, które dobrze się mieszają */
  taken: number;
  /** Obrót = 5 najstarszych bitów stanu (stan >> 59): 0 … 31 — o ile pozycji obrócić */
  rotation: number;
  /** Wyjście = obróć w prawo(taken, rotation) */
  output: number;
}

/**
 * Etap 2 PCG — przetasowanie wyjścia ze STAREGO stanu:
 *   1. wymieszaj: (stan >> 18) XOR stan,
 *   2. weź 32 bity: wynik >> 27 (bez najmłodszych, słabych bitów LCG),
 *   3. obróć w prawo o liczbę zapisaną w 5 najstarszych bitach stanu — najlepszych bitach LCG.
 * Obrót zależny od stanu niszczy regularność niskich bitów i płaszczyzny.
 */
export function pcgOutputTrace(oldState: bigint): PcgOutputTrace {
  const s = oldState & MASK64;
  const shifted = s >> 18n;
  const xored = shifted ^ s;
  const taken = Number((xored >> 27n) & 0xffffffffn);
  const rotation = Number(s >> 59n);
  const output = ((taken >>> rotation) | (taken << (-rotation & 31))) >>> 0;
  return { oldState: s, shifted, xored, taken, rotation, output };
}

export interface Pcg32State {
  state: bigint;
  /** Przyrost (nieparzysty) = 2 × numer strumienia + 1. */
  inc: bigint;
}

/**
 * PCG32 (O'Neill 2014) w rozbiciu na etapy; liczy dokładnie to samo co `Rng` z ./rng.ts:
 * new Pcg32(ziarno, strumień) daje ten sam ciąg co new Rng(ziarno, strumień).
 * Szybka ścieżka (next) korzysta z wnętrza Rng; `step` to czytelna wersja na BigInt.
 */
export class Pcg32 implements Prng<Pcg32State, number> {
  readonly id = 'pcg32';
  readonly name = 'PCG32 (XSH-RR)';
  readonly recipe =
    'etap 1: nowy stan = stan × 6364136223846793005 + przyrost (modulo 2^64); etap 2: ze STAREGO stanu wyjście = obróć w prawo(((stan >> 18) XOR stan) >> 27, o stan >> 59)';
  readonly stateBits = 128;
  readonly outputBits = 32;
  readonly period: PeriodInfo = { length: 2n ** 64n, log2: 64, words: '2^64 dla każdego strumienia (LCG o pełnym okresie: przyrost nieparzysty, mnożnik daje resztę 1 z dzielenia przez 4)' };
  private readonly rng: Rng;

  constructor(seed = 0, stream = 0) {
    this.rng = new Rng(seed, stream);
  }
  getState(): Pcg32State {
    const [h, l, ih, il] = this.rng.getState();
    return { state: toBig(h, l), inc: toBig(ih, il) };
  }
  setState(state: Pcg32State): void {
    const s = BigInt.asUintN(64, state.state);
    const inc = BigInt.asUintN(64, state.inc) | 1n;
    this.rng.setState([hiOf(s), loOf(s), hiOf(inc), loOf(inc)]);
  }
  step(state: Pcg32State): PrngStep<Pcg32State, number> {
    const inc = state.inc | 1n;
    return { state: { state: pcgStateStep(state.state, inc), inc }, output: pcgOutputTrace(state.state).output };
  }
  nextOutput(): number {
    return this.rng.next();
  }
  next(): number {
    return this.rng.next();
  }
  nextFloat(): number {
    return this.rng.next() / TWO32;
  }
  stateWords(): StateWord[] {
    const s = this.getState();
    return [
      { name: 'stan', width: 64, value: s.state },
      { name: 'przyrost', width: 64, value: s.inc },
    ];
  }
  clone(): Pcg32 {
    const c = new Pcg32(0, 0);
    c.setState(this.getState());
    return c;
  }
}

// ═════════════════════════════ skróty i generator licznikowy ═════════════════════════════

/**
 * Wymieszanie 32 bitów — finalizator MurmurHash3 (fmix32):
 *   x ^= x >> 16;  x × 0x85EBCA6B;  x ^= x >> 13;  x × 0xC2B2AE35;  x ^= x >> 16   (mnożenia modulo 2^32).
 * Zmiana jednego bitu wejścia zmienia średnio połowę bitów wyjścia (lawina). fmix32(0) = 0.
 */
export function fmix32(x: number): number {
  let h = x >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Skrót pary liczb 32-bitowych (np. identyfikator i numer losowania):
 *   skrót = wymieszaj( wymieszaj(klucz) XOR licznik ).
 * Wewnętrzne wymieszanie sprawia, że sąsiednie klucze dają zupełnie różne punkty startu;
 * zewnętrzne — że sąsiednie liczniki dają zupełnie różne wyniki.
 */
export function hashPair32(key: number, counter: number): number {
  return fmix32((fmix32(key) ^ counter) >>> 0);
}

/**
 * Skrót napisu (np. identyfikatora użytkownika): FNV-1a na bajtach UTF-8, a na końcu fmix32.
 *   FNV-1a: skrót = 2166136261; dla każdego bajtu: skrót = (skrót XOR bajt) × 16777619 (modulo 2^32).
 * Końcowe wymieszanie poprawia najmłodsze bity (FNV-1a sam ma słabe niskie bity, a my bierzemy resztę z dzielenia).
 */
export function hashString32(text: string): number {
  const bytes = new TextEncoder().encode(text);
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 16777619);
  }
  return fmix32(h >>> 0);
}

/**
 * Stały koszyk dla identyfikatora: koszyk = skrót(id, sól) modulo liczba koszyków.
 * Ten sam id i ta sama sól → zawsze ten sam koszyk (bez zapamiętywania czegokolwiek).
 * Sól (salt) rozdziela niezależne losowania: inna sól = inne, niezależne przypisanie.
 * Obciążenie modulo jest tu pomijalne: dla 100 koszyków najwyżej 1 na 44 miliony.
 */
export function hashBucket(id: number | string, buckets: number, salt = 0): number {
  if (!Number.isInteger(buckets) || buckets < 1) throw new Error('hashBucket: liczba koszyków musi być dodatnią liczbą całkowitą');
  const key = typeof id === 'string' ? hashString32(id) : id >>> 0;
  return hashPair32(key, salt >>> 0) % buckets;
}

/**
 * Czy identyfikator trafia do próby: skrót(id, sól) modulo 100 < procent.
 * Próby z TĄ SAMĄ solą są zagnieżdżone: próba 5% zawiera się w próbie 10% — dlatego do dwóch
 * niezależnych losowań trzeba dwóch różnych soli (zadanie lekcji 4.12).
 */
export function inHashSample(id: number | string, percent: number, salt = 0): boolean {
  return hashBucket(id, 100, salt) < percent;
}

export interface CounterState {
  key: number;
  counter: number;
}

/**
 * Generator licznikowy: wynik numer n = skrót(klucz, n). Stan to tylko licznik — każdą liczbę można policzyć
 * od razu, bez przechodzenia przez poprzednie („skocz do miliardowej liczby" kosztuje tyle co do pierwszej).
 */
export class CounterGenerator implements Prng<CounterState, number> {
  readonly id = 'counter-hash';
  readonly name = 'Licznik + skrót';
  readonly recipe = 'wyjście = wymieszaj(wymieszaj(klucz) XOR licznik); licznik = licznik + 1';
  readonly stateBits = 64;
  readonly outputBits = 32;
  readonly period: PeriodInfo = { length: 2n ** 32n, log2: 32, words: '2^32: licznik 32-bitowy przechodzi przez wszystkie wartości' };
  private key: number;
  private counter: number;

  constructor(key = 0, counter = 0) {
    this.key = key >>> 0;
    this.counter = counter >>> 0;
  }
  /** Liczba numer n bez ruszania stanu. */
  at(n: number): number {
    return hashPair32(this.key, n >>> 0);
  }
  getState(): CounterState {
    return { key: this.key, counter: this.counter };
  }
  setState(state: CounterState): void {
    this.key = state.key >>> 0;
    this.counter = state.counter >>> 0;
  }
  step(state: CounterState): PrngStep<CounterState, number> {
    return { state: { key: state.key, counter: (state.counter + 1) >>> 0 }, output: hashPair32(state.key, state.counter) };
  }
  nextOutput(): number {
    const out = hashPair32(this.key, this.counter);
    this.counter = (this.counter + 1) >>> 0;
    return out;
  }
  next(): number {
    return this.nextOutput();
  }
  nextFloat(): number {
    return this.nextOutput() / TWO32;
  }
  stateWords(): StateWord[] {
    return [
      { name: 'klucz', width: 32, value: BigInt(this.key) },
      { name: 'licznik', width: 32, value: BigInt(this.counter) },
    ];
  }
  clone(): CounterGenerator {
    return new CounterGenerator(this.key, this.counter);
  }
}

// ═════════════════════════════ lawina ═════════════════════════════

export interface AvalancheResult {
  inputBits: number;
  outputBits: number;
  /** matrix[wejście × outputBits + wyjście] = odsetek prób, w których zmiana bitu wejścia zmieniła bit wyjścia. Ideał: 0,5. */
  matrix: Float64Array;
  /** Średnia liczba zmienionych bitów wyjścia po zmianie każdego bitu wejścia. Ideał: połowa bitów wyjścia. */
  meanFlipped: Float64Array;
  /** Średnia po wszystkich bitach wejścia. */
  overallMeanFlipped: number;
  /** Największe odchylenie komórki macierzy od 0,5 (0 = idealnie, 0,5 = bit zawsze albo nigdy się nie zmienia). */
  worstBias: number;
}

/**
 * Test lawiny: dla losowych wejść x i każdego bitu wejścia i porównujemy fn(x) z fn(x z odwróconym bitem i).
 * Komórka (i, j) = jak często zmienił się bit j wyjścia. Dobra funkcja mieszająca: wszystkie komórki ≈ 0,5.
 */
export function avalancheMatrix(
  fn: (x: number) => number,
  options: { samples: number; src: Uint32Source; inputBits?: number; outputBits?: number },
): AvalancheResult {
  const inputBits = options.inputBits ?? 32;
  const outputBits = options.outputBits ?? 32;
  const inMask = maskOf(inputBits);
  const counts = new Float64Array(inputBits * outputBits);
  const flippedTotal = new Float64Array(inputBits);
  for (let s = 0; s < options.samples; s++) {
    const x = (options.src.next() & inMask) >>> 0;
    const base = fn(x) >>> 0;
    for (let i = 0; i < inputBits; i++) {
      const diff = (base ^ fn((x ^ (1 << i)) >>> 0)) >>> 0;
      flippedTotal[i] += popCount(diff);
      for (let j = 0; j < outputBits; j++) if ((diff >>> j) & 1) counts[i * outputBits + j]++;
    }
  }
  let worstBias = 0;
  for (let k = 0; k < counts.length; k++) {
    counts[k] /= options.samples;
    worstBias = Math.max(worstBias, Math.abs(counts[k] - 0.5));
  }
  let overall = 0;
  for (let i = 0; i < inputBits; i++) {
    flippedTotal[i] /= options.samples;
    overall += flippedTotal[i];
  }
  return { inputBits, outputBits, matrix: counts, meanFlipped: flippedTotal, overallMeanFlipped: overall / inputBits, worstBias };
}

/**
 * Jak rozlewa się zmiana jednego bitu stanu (lekcja 4.8: „ile kroków do pełnego wymieszania"):
 * dwa stany różniące się bitem `flipBit` przepuszczamy przez `step` i po każdym kroku liczymy, na ilu bitach się różnią.
 * Wynik: [{ krok, stan A, stan B, różnych bitów }] — od kroku 0 (różnica 1 bit).
 */
export function diffusionTrace(
  step: (x: number) => number,
  start: number,
  flipBit: number,
  steps: number,
): Array<{ step: number; a: number; b: number; differentBits: number }> {
  let a = start >>> 0;
  let b = (start ^ (1 << flipBit)) >>> 0;
  const out = [{ step: 0, a, b, differentBits: hammingDistance(a, b) }];
  for (let k = 1; k <= steps; k++) {
    a = step(a) >>> 0;
    b = step(b) >>> 0;
    out.push({ step: k, a, b, differentBits: hammingDistance(a, b) });
  }
  return out;
}

// ═════════════════════════════ z bitów na liczby ═════════════════════════════

/** Ułamek z [0, 1) z 32 bitów: u / 2^32. Najmniejszy krok: 1 / 4 294 967 296. */
export function float32From(u: number): number {
  return (u >>> 0) / TWO32;
}

/**
 * Ułamek z [0, 1) z 53 bitów dwóch liczb 32-bitowych (konwencja genrand_res53 z MT i numpy):
 *   ułamek = (górne 27 bitów a × 2^26 + górne 26 bitów b) / 2^53.
 * 53 bity, bo tyle cyfr dwójkowych ma liczba zmiennoprzecinkowa w JavaScripcie.
 */
export function float53From(a: number, b: number): number {
  return ((a >>> 5) * 67108864 + (b >>> 6)) / TWO53;
}

/** Ułamek z [0, 1) z liczby 64-bitowej: górne 53 bity / 2^53 (konwencja autorów xoshiro). */
export function float53FromBig(x: bigint): number {
  return Number(BigInt.asUintN(64, x) >> 11n) / TWO53;
}

/** Liczba z zakresu 0 … n − 1 metodą reszty: u modulo n. Obciążona, gdy liczba możliwych u nie dzieli się przez n. */
export function intByModulo(u: number, n: number): number {
  return u % n;
}

export interface ModuloBiasTable {
  sourceSize: number;
  n: number;
  /** Dla każdej wartości 0 … n − 1: ile wartości źródła na nią trafia i jaka jest jej szansa. */
  rows: Array<{ value: number; sources: number; probability: number; relativeToFair: number }>;
  /** Ile razy najczęstsza wartość jest częstsza od najrzadszej. */
  maxRatio: number;
  words: string;
}

/**
 * Obciążenie modulo: źródło daje równo prawdopodobnie 0 … sourceSize − 1, a my bierzemy resztę z dzielenia przez n.
 * Każda wartość v dostaje albo „część całkowita z sourceSize / n", albo o jedną więcej wartości źródła:
 * więcej dostają te v, które są mniejsze niż reszta z dzielenia sourceSize przez n.
 * Przykład z lekcji 4.13: 8 możliwości, zakres 0–2 → 0 i 1 dostają po 3, a 2 tylko 2 (0 wypada 1,5 raza częściej niż 2).
 */
export function moduloBiasTable(sourceSize: number, n: number): ModuloBiasTable {
  if (!Number.isSafeInteger(sourceSize) || sourceSize < 1 || !Number.isSafeInteger(n) || n < 1) throw new Error('moduloBiasTable: zły zakres');
  const base = Math.floor(sourceSize / n);
  const extra = sourceSize % n;
  const rows = [];
  for (let v = 0; v < n; v++) {
    const sources = base + (v < extra ? 1 : 0);
    rows.push({ value: v, sources, probability: sources / sourceSize, relativeToFair: (sources / sourceSize) * n });
  }
  const maxRatio = base === 0 ? Infinity : extra === 0 ? 1 : (base + 1) / base;
  const words =
    extra === 0
      ? `${sourceSize} dzieli się równo przez ${n}: każda wartość dostaje ${base} wartości źródła — brak obciążenia`
      : `${sourceSize} = ${n} × ${base} + ${extra}: wartości 0…${extra - 1} dostają po ${base + 1} wartości źródła, pozostałe po ${base} — ` +
        (base === 0
          ? `wartości od ${extra} w ogóle nie wypadają`
          : `najczęstsza wypada ${String(Math.round(maxRatio * 1e6) / 1e6).replace('.', ',')} raza częściej niż najrzadsza`);
  return { sourceSize, n, rows, maxRatio, words };
}

/**
 * Liczba z 0 … n − 1 bez obciążenia — DOKŁADNIE ta sama metoda co Rng.int (i pcg32_boundedrand_r):
 *   próg = (2^32 − n) modulo n = 2^32 modulo n;  losuj u, aż u ≥ próg;  wynik = u modulo n.
 * Odrzucamy najmniejsze `próg` wartości — wtedy zostaje ich wielokrotność n. (Podręcznikowo odrzuca się górny
 * nadmiar — patrz rejectionIntTrace; obie wersje są bez obciążenia.) Z Rng daje to samo co rng.int(0, n − 1).
 */
export function randomBelow(src: Uint32Source, n: number): number {
  if (!(n >= 1) || n > TWO32 || Math.floor(n) !== n) throw new Error(`randomBelow: zły zakres ${n}`);
  if (n === 1) return 0;
  const threshold = (TWO32 - n) % n;
  for (;;) {
    const r = src.next();
    if (r >= threshold) return r % n;
  }
}

/** Liczba całkowita z lo … hi (oba końce włącznie), bez obciążenia. */
export function randomInt(src: Uint32Source, lo: number, hi: number): number {
  return lo + randomBelow(src, hi - lo + 1);
}

/**
 * Metoda odrzucania krok po kroku (podręcznikowa): źródło daje 0 … sourceSize − 1.
 *   granica = n × część całkowita z (sourceSize / n);  losuj u; jeśli u ≥ granica — odrzuć i losuj znowu;
 *   wynik = u modulo n.
 * Zwraca ślad: wszystkie losowania i która wartość została przyjęta.
 */
export function rejectionIntTrace(draw: () => number, sourceSize: number, n: number, maxDraws = 10_000): { value: number; limit: number; draws: Array<{ raw: number; accepted: boolean }> } {
  if (n < 1 || n > sourceSize) throw new Error('rejectionIntTrace: zakres musi być od 1 do liczby wartości źródła');
  const limit = n * Math.floor(sourceSize / n);
  const draws: Array<{ raw: number; accepted: boolean }> = [];
  for (let k = 0; k < maxDraws; k++) {
    const raw = draw();
    const accepted = raw < limit;
    draws.push({ raw, accepted });
    if (accepted) return { value: raw % n, limit, draws };
  }
  throw new Error('rejectionIntTrace: zbyt wiele odrzuceń — źródło nie daje liczb z zakresu?');
}

// ═════════════════════════════ tasowanie ═════════════════════════════

export interface Swap {
  /** Numer kroku (od 0). */
  step: number;
  /** Pozycja, którą ustalamy w tym kroku. */
  i: number;
  /** Wylosowana pozycja, z którą zamieniamy. */
  j: number;
}

/**
 * Tasowanie Fishera–Yatesa ze śladem: idziemy od końca; na pozycję i (od n − 1 do 1) trafia losowy element
 * spośród pozycji 0 … i (łącznie z nim samym). Każde z n! ułożeń jest równie prawdopodobne.
 * Zużycie źródła identyczne z Rng.shuffle: z Rng(ziarno) wynik = rng.shuffle(kopia).
 */
export function fisherYatesTrace<T>(items: readonly T[], src: Uint32Source): { result: T[]; swaps: Swap[] } {
  const a = items.slice();
  const swaps: Swap[] = [];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomBelow(src, i + 1);
    swaps.push({ step: swaps.length, i, j });
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return { result: a, swaps };
}

/**
 * Tasowanie NAIWNE (błędne): dla każdej pozycji i od 0 do n − 1 zamień ją z losową pozycją spośród WSZYSTKICH n.
 * Daje n^n równie prawdopodobnych ścieżek, a n^n nie dzieli się przez n! — niektóre ułożenia muszą wypadać częściej.
 */
export function naiveShuffle<T>(items: readonly T[], src: Uint32Source): { result: T[]; swaps: Swap[] } {
  const a = items.slice();
  const n = a.length;
  const swaps: Swap[] = [];
  for (let i = 0; i < n; i++) {
    const j = randomBelow(src, n);
    swaps.push({ step: i, i, j });
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return { result: a, swaps };
}

/** Ułożenie po wykonaniu pierwszych `upTo` zamian (do pokazania tasowania krok po kroku). */
export function replaySwaps<T>(items: readonly T[], swaps: readonly Swap[], upTo = swaps.length): T[] {
  const a = items.slice();
  for (let k = 0; k < Math.min(upTo, swaps.length); k++) {
    const { i, j } = swaps[k];
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

/**
 * „Sortuj po losowej liczbie": każdy element dostaje losowy klucz, potem sortujemy po kluczach (stabilnie).
 * Poprawne, gdy klucze się nie powtarzają (32-bitowe — prawie nigdy). Z małym `keyRange` remisy zostawiają
 * elementy w kolejności wejściowej, więc pierwotny porządek „prześwituje" — obciążenie widać w macierzy częstości.
 */
export function sortByRandomKey<T>(items: readonly T[], src: Uint32Source, keyRange?: number): { result: T[]; keys: number[] } {
  const keys = items.map(() => (keyRange === undefined ? src.next() : randomBelow(src, keyRange)));
  const order = items.map((_, i) => i);
  order.sort((p, q) => keys[p] - keys[q] || p - q); // remis → kolejność wejściowa (sortowanie stabilne)
  return { result: order.map((i) => items[i]), keys };
}

/**
 * BŁĘDNE „sortuj z losowym porównaniem" (jak arr.sort(() => Math.random() − 0.5)): przy każdym porównaniu
 * rzut monetą decyduje, który element pierwszy. Wynik zależy od algorytmu sortowania i jest obciążony.
 * Żeby wynik nie zależał od przeglądarki, sortujemy własnym sortowaniem przez scalanie (od góry, lewa połowa = część całkowita z n/2).
 */
export function randomComparatorSort<T>(items: readonly T[], src: Uint32Source): T[] {
  const sort = (a: T[]): T[] => {
    if (a.length <= 1) return a;
    const mid = Math.floor(a.length / 2);
    const left = sort(a.slice(0, mid));
    const right = sort(a.slice(mid));
    const out: T[] = [];
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) {
      // „porównanie" = rzut monetą: najstarszy bit losowej liczby
      if (src.next() < 0x80000000) out.push(left[i++]);
      else out.push(right[j++]);
    }
    while (i < left.length) out.push(left[i++]);
    while (j < right.length) out.push(right[j++]);
    return out;
  };
  return sort(items.slice());
}

/**
 * Macierz częstości pozycji: tasujemy [0, 1, …, n − 1] `trials` razy i liczymy, ile razy element e trafił na pozycję p.
 * Wynik: counts[e × n + p]. Dla dobrego tasowania każda komórka ≈ trials / n.
 */
export function positionFrequencies(
  shuffle: (items: readonly number[], src: Uint32Source) => readonly number[],
  n: number,
  trials: number,
  src: Uint32Source,
): { n: number; trials: number; counts: Float64Array; expected: number } {
  const base = Array.from({ length: n }, (_, i) => i);
  const counts = new Float64Array(n * n);
  for (let t = 0; t < trials; t++) {
    const result = shuffle(base, src);
    for (let p = 0; p < n; p++) counts[result[p] * n + p]++;
  }
  return { n, trials, counts, expected: trials / n };
}

/**
 * Dokładne szanse tasowania naiwnego: przechodzimy wszystkie n^n ścieżek (każda równie prawdopodobna)
 * i dla każdej dopisujemy 1 / n^n do komórki (element, pozycja). Wynik: prob[e × n + p]. Tylko n ≤ 7.
 */
export function naiveShuffleExactMatrix(n: number): Float64Array {
  if (!Number.isInteger(n) || n < 1 || n > 7) throw new Error('naiveShuffleExactMatrix: n od 1 do 7');
  const prob = new Float64Array(n * n);
  const a = Array.from({ length: n }, (_, i) => i);
  const weight = 1 / n ** n;
  const walk = (i: number): void => {
    if (i === n) {
      for (let p = 0; p < n; p++) prob[a[p] * n + p] += weight;
      return;
    }
    for (let j = 0; j < n; j++) {
      let t = a[i];
      a[i] = a[j];
      a[j] = t;
      walk(i + 1);
      t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
  };
  walk(0);
  return prob;
}

// ═════════════════════════════ losowanie bez zwracania i ze strumienia ═════════════════════════════

/**
 * k różnych numerów z 0 … n − 1 (w kolejności losowania) — przerwany Fisher–Yates od przodu:
 * na pozycję 0 trafia losowy z całości, na pozycję 1 losowy z pozostałych itd.; po k krokach koniec.
 * Gdy k jest małe w porównaniu z n, nie tworzymy tablicy n liczb — pamiętamy tylko pozycje, które się zmieniły
 * (tablica „wirtualna" w Mapie). Obie ścieżki dają identyczny wynik i zużywają źródło tak samo.
 */
export function sampleIndices(n: number, k: number, src: Uint32Source): number[] {
  if (!Number.isInteger(k) || k < 0 || k > n) throw new Error(`sampleIndices: nie da się wylosować ${k} z ${n}`);
  const out: number[] = new Array(k);
  if (k * 16 >= n) {
    const a = new Int32Array(n);
    for (let i = 0; i < n; i++) a[i] = i;
    for (let i = 0; i < k; i++) {
      const j = i + randomBelow(src, n - i);
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
      out[i] = a[i];
    }
    return out;
  }
  const moved = new Map<number, number>(); // pozycja → co tam teraz leży (gdy nie leży jej własny numer)
  for (let i = 0; i < k; i++) {
    const j = i + randomBelow(src, n - i);
    const atI = moved.get(i) ?? i;
    const atJ = moved.get(j) ?? j;
    moved.set(j, atI);
    moved.delete(i);
    out[i] = atJ;
  }
  return out;
}

/** k różnych elementów tablicy (w kolejności losowania). */
export function sampleWithoutReplacement<T>(items: readonly T[], k: number, src: Uint32Source): T[] {
  return sampleIndices(items.length, k, src).map((i) => items[i]);
}

export interface ReservoirDecision<T> {
  /** Numer elementu strumienia (od 0). */
  index: number;
  item: T;
  /** Szansa, że ten element wejdzie do zbiornika: min(1, pojemność / (numer + 1)). */
  chance: number;
  /** Wylosowana liczba 0 … numer (−1 dla pierwszych k elementów, które wchodzą bez losowania). */
  draw: number;
  /** Miejsce w zbiorniku, które zajął (−1 = nie wszedł). */
  slot: number;
}

/**
 * Próbkowanie zbiornikowe (reservoir sampling, algorytm R): z dowolnie długiego strumienia zostaje k elementów,
 * każdy z jednakową szansą k / n — bez znajomości n z góry.
 *   pierwsze k elementów → prosto do zbiornika;
 *   element numer i (od 0) → losuj j z 0 … i; jeśli j < k, wstaw go na miejsce j (wypierając poprzedni).
 * Szansa wejścia elementu i to k / (i + 1); szansa, że przetrwa do końca, wychodzi k / n dla każdego.
 */
export function reservoirSample<T>(stream: Iterable<T>, k: number, src: Uint32Source, trace = false): { sample: T[]; seen: number; decisions: ReservoirDecision<T>[] } {
  if (!Number.isInteger(k) || k < 0) throw new Error('reservoirSample: pojemność musi być nieujemną liczbą całkowitą');
  const sample: T[] = [];
  const decisions: ReservoirDecision<T>[] = [];
  let i = 0;
  for (const item of stream) {
    if (i < k) {
      sample.push(item);
      if (trace) decisions.push({ index: i, item, chance: 1, draw: -1, slot: i });
    } else {
      const j = randomBelow(src, i + 1);
      const slot = j < k ? j : -1;
      if (slot >= 0) sample[slot] = item;
      if (trace) decisions.push({ index: i, item, chance: k / (i + 1), draw: j, slot });
    }
    i++;
  }
  return { sample, seen: i, decisions };
}

/** Szansa, że element strumienia długości n znajdzie się w zbiorniku pojemności k: min(1, k / n). */
export function reservoirInclusionChance(k: number, n: number): number {
  return n <= 0 ? 0 : Math.min(1, k / n);
}

// ═════════════════════════════ z jednostajnego na dowolny rozkład ═════════════════════════════

/**
 * Czas wykładniczy z liczby u z [0, 1) przez odwrócenie dystrybuanty:
 *   dystrybuanta F(t) = 1 − e^(−tempo × t);  rozwiązujemy F(t) = u:  t = −ln(1 − u) / tempo.
 * (1 − u zamiast u, bo u może być 0, a ln(0) nie istnieje; u < 1, więc 1 − u > 0.)
 * ln(1 − u) liczymy funkcją Math.log1p(−u), która jest dokładna także dla bardzo małych u
 * (zwykłe 1 − u gubi wtedy cyfry). Zgodne ze scipy.stats.expon.ppf(u, scale = 1 / tempo).
 */
export function exponentialFromUniform(u: number, rate = 1): number {
  return -Math.log1p(-u) / rate;
}

/** Odwracanie dystrybuanty dla dowolnego rozkładu: wartość = kwantyl(u) — rzut z osi pionowej na poziomą. */
export function inverseTransform(u: number, quantile: (p: number) => number): number {
  return quantile(u);
}

/**
 * Odwracanie dystrybuanty dla rozkładu dyskretnego: idziemy po skumulowanych szansach i bierzemy pierwszą wartość,
 * której suma narastająca przekracza u. Zwraca numer i sumy narastające (do pokazania „schodków").
 */
export function discreteInverseTransform(u: number, probabilities: ArrayLike<number>): { index: number; cumulative: number[] } {
  let total = 0;
  for (let i = 0; i < probabilities.length; i++) total += probabilities[i];
  const cumulative: number[] = [];
  let running = 0;
  let index = -1;
  for (let i = 0; i < probabilities.length; i++) {
    running += probabilities[i] / total;
    cumulative.push(running);
    if (index < 0 && u < running) index = i;
  }
  if (index < 0) index = probabilities.length - 1; // u tuż pod 1 przy zaokrągleniach sumy
  return { index, cumulative };
}

/**
 * Box–Muller: z dwóch liczb jednostajnych dwie niezależne liczby z rozkładu normalnego standardowego.
 *   promień = pierwiastek z (−2 × ln u1),  kąt = 2π × u2;
 *   z0 = promień × cos(kąt),  z1 = promień × sin(kąt).
 * u1 musi być z (0, 1] (ln 0 nie istnieje) — z Rng bierz u1 = 1 − rng.float(), jak robi Rng.normal.
 */
export function boxMuller(u1: number, u2: number): [number, number] {
  const radius = Math.sqrt(-2 * Math.log(u1));
  const angle = 2 * Math.PI * u2;
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

/** Para liczb normalnych ze źródła — pierwsza z nich to dokładnie to, co dałoby Rng.normal() przy tym samym stanie. */
export function normalPair(src: Uint32Source): [number, number] {
  const u1 = 1 - floatFromSource(src);
  const u2 = floatFromSource(src);
  return boxMuller(u1, u2);
}

export interface RejectionPoint {
  x: number;
  y: number;
  accepted: boolean;
}

/**
 * Metoda odrzucania: rzucamy punkty równomiernie w prostokąt [xMin, xMax] × [0, sufit];
 * punkt pod krzywą gęstości (y < gęstość(x)) przyjmujemy — jego x to próbka; nad krzywą odrzucamy.
 * Odsetek przyjętych ≈ pole pod krzywą / pole prostokąta. Sufit musi być ≥ największej wartości gęstości.
 */
export function rejectionSampling(options: {
  density: (x: number) => number;
  xMin: number;
  xMax: number;
  ceiling: number;
  count: number;
  src: Uint32Source;
  maxTries?: number;
}): { samples: number[]; points: RejectionPoint[]; acceptanceRate: number } {
  const { density, xMin, xMax, ceiling, count, src } = options;
  const maxTries = options.maxTries ?? Math.max(1000, count * 1000);
  const samples: number[] = [];
  const points: RejectionPoint[] = [];
  let tries = 0;
  while (samples.length < count) {
    if (tries++ >= maxTries) throw new Error('rejectionSampling: za mało przyjętych punktów — sufit za wysoko albo gęstość zerowa?');
    const x = xMin + (xMax - xMin) * floatFromSource(src);
    const y = ceiling * floatFromSource(src);
    const fx = density(x);
    if (fx > ceiling * (1 + 1e-12)) throw new Error(`rejectionSampling: gęstość ${fx} w punkcie ${x} jest wyżej niż sufit ${ceiling}`);
    const accepted = y < fx;
    points.push({ x, y, accepted });
    if (accepted) samples.push(x);
  }
  return { samples, points, acceptanceRate: samples.length / points.length };
}

export interface AliasTable {
  n: number;
  /** Próg w kolumnie i: jeśli druga liczba < próg — wynik i, inaczej alias[i]. */
  threshold: Float64Array;
  alias: Int32Array;
  /** Kroki budowy: która mała kolumna została dopełniona z której dużej. */
  steps: Array<{ small: number; large: number; smallHeight: number; largeHeightAfter: number }>;
}

/**
 * Metoda aliasów (Walker; wersja Vose'a): budowa tabeli.
 *   1. wysokość kolumny i = waga i × n / suma wag — średnia wysokość to 1,
 *   2. kolumny niższe niż 1 to „małe", wyższe — „duże",
 *   3. bierzemy małą kolumnę i dopełniamy ją do 1 kawałkiem dużej: próg[mała] = jej wysokość, alias[mała] = duża;
 *      duża traci (1 − wysokość małej); jeśli zeszła poniżej 1 — staje się małą,
 *   4. kolumny, które zostały na końcu, mają próg 1 (bez aliasu).
 * Losowanie: wybierz kolumnę, potem rzut decyduje: ona sama albo jej alias — zawsze dwa losowania, niezależnie od n.
 */
export function buildAliasTable(weights: ArrayLike<number>): AliasTable {
  const n = weights.length;
  if (n === 0) throw new Error('buildAliasTable: pusta lista wag');
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (!(weights[i] >= 0) || !Number.isFinite(weights[i])) throw new Error('buildAliasTable: wagi muszą być nieujemne i skończone');
    total += weights[i];
  }
  if (!(total > 0)) throw new Error('buildAliasTable: suma wag musi być dodatnia');
  const height = new Float64Array(n);
  for (let i = 0; i < n; i++) height[i] = (weights[i] * n) / total;
  const threshold = new Float64Array(n);
  const alias = new Int32Array(n);
  for (let i = 0; i < n; i++) alias[i] = i;
  const small: number[] = [];
  const large: number[] = [];
  for (let i = 0; i < n; i++) (height[i] < 1 ? small : large).push(i);
  const steps: AliasTable['steps'] = [];
  while (small.length > 0 && large.length > 0) {
    const s = small.pop() as number;
    const l = large.pop() as number;
    threshold[s] = height[s];
    alias[s] = l;
    height[l] = height[l] + height[s] - 1;
    steps.push({ small: s, large: l, smallHeight: threshold[s], largeHeightAfter: height[l] });
    (height[l] < 1 ? small : large).push(l);
  }
  // reszta (także małe z błędami zaokrągleń) — pełna kolumna
  for (const i of large) threshold[i] = 1;
  for (const i of small) threshold[i] = 1;
  return { n, threshold, alias, steps };
}

/** Losowanie z tabeli aliasów dwiema liczbami z [0, 1): kolumna = część całkowita z u1 × n; wynik = kolumna, gdy u2 < próg, inaczej alias. */
export function aliasPick(table: AliasTable, u1: number, u2: number): number {
  const column = Math.min(table.n - 1, Math.floor(u1 * table.n));
  return u2 < table.threshold[column] ? column : table.alias[column];
}

/** Losowanie z tabeli aliasów ze źródła (kolumna bez obciążenia przez randomBelow, potem ułamek). */
export function aliasDraw(table: AliasTable, src: Uint32Source): number {
  const column = randomBelow(src, table.n);
  return floatFromSource(src) < table.threshold[column] ? column : table.alias[column];
}

/** Szanse odtworzone z tabeli: szansa(i) = (próg[i] + suma (1 − próg[j]) po kolumnach j z aliasem i) / n. */
export function aliasProbabilities(table: AliasTable): Float64Array {
  const p = new Float64Array(table.n);
  for (let j = 0; j < table.n; j++) {
    p[j] += table.threshold[j] / table.n;
    if (table.threshold[j] < 1) p[table.alias[j]] += (1 - table.threshold[j]) / table.n;
  }
  return p;
}

// ═════════════════════════════ losowe punkty i kierunki ═════════════════════════════

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

/** Punkt w kole — POPRAWNIE: promień = R × pierwiastek z u (pole pierścienia rośnie z promieniem), kąt = 2π × v. */
export function pointInDisk(src: Uint32Source, radius = 1): Vec2 {
  const r = radius * Math.sqrt(floatFromSource(src));
  const angle = 2 * Math.PI * floatFromSource(src);
  return [r * Math.cos(angle), r * Math.sin(angle)];
}

/** Punkt w kole — BŁĘDNIE: promień = R × u (bez pierwiastka) — punkty zagęszczają się przy środku. */
export function pointInDiskNaive(src: Uint32Source, radius = 1): Vec2 {
  const r = radius * floatFromSource(src);
  const angle = 2 * Math.PI * floatFromSource(src);
  return [r * Math.cos(angle), r * Math.sin(angle)];
}

/**
 * Punkt na sferze — POPRAWNIE (Archimedes): wysokość z równomiernie z [−1, 1], kąt wokół osi równomiernie;
 * pas sfery między dwiema wysokościami ma pole zależne tylko od różnicy wysokości.
 * To też losowy kierunek w 3D.
 */
export function pointOnSphere(src: Uint32Source, radius = 1): Vec3 {
  const z = 2 * floatFromSource(src) - 1;
  const angle = 2 * Math.PI * floatFromSource(src);
  const ring = Math.sqrt(Math.max(0, 1 - z * z));
  return [radius * ring * Math.cos(angle), radius * ring * Math.sin(angle), radius * z];
}

/** Punkt na sferze — BŁĘDNIE: kąt od bieguna równomiernie z [0, π] — punkty zagęszczają się przy biegunach. */
export function pointOnSphereNaiveAngles(src: Uint32Source, radius = 1): Vec3 {
  const polar = Math.PI * floatFromSource(src);
  const angle = 2 * Math.PI * floatFromSource(src);
  return [radius * Math.sin(polar) * Math.cos(angle), radius * Math.sin(polar) * Math.sin(angle), radius * Math.cos(polar)];
}

/** Punkt na sferze — BŁĘDNIE: losowy punkt w sześcianie [−1, 1]³ rzutowany na sferę — zagęszczenia w kierunkach narożników. */
export function pointOnSphereNormalizedCube(src: Uint32Source, radius = 1): Vec3 {
  for (;;) {
    const x = 2 * floatFromSource(src) - 1;
    const y = 2 * floatFromSource(src) - 1;
    const z = 2 * floatFromSource(src) - 1;
    const len = Math.sqrt(x * x + y * y + z * z);
    if (len > 1e-12) return [(radius * x) / len, (radius * y) / len, (radius * z) / len];
  }
}

/** Losowy kierunek na płaszczyźnie: kąt równomiernie z [0, 2π). */
export function randomDirection2d(src: Uint32Source): Vec2 {
  const angle = 2 * Math.PI * floatFromSource(src);
  return [Math.cos(angle), Math.sin(angle)];
}

/** Losowy kierunek w 3D = punkt na sferze jednostkowej (pointOnSphere). */
export function randomDirection3d(src: Uint32Source): Vec3 {
  return pointOnSphere(src, 1);
}

/**
 * Punkt w kuli — POPRAWNIE: kierunek z pointOnSphere, promień = R × pierwiastek SZEŚCIENNY z u
 * (objętość kuli o promieniu r rośnie jak r³).
 */
export function pointInBall(src: Uint32Source, radius = 1): Vec3 {
  const [x, y, z] = pointOnSphere(src, 1);
  const r = radius * Math.cbrt(floatFromSource(src));
  return [r * x, r * y, r * z];
}

/** Punkt w kuli — BŁĘDNIE: promień = R × u — punkty skupiają się przy środku. */
export function pointInBallNaive(src: Uint32Source, radius = 1): Vec3 {
  const [x, y, z] = pointOnSphere(src, 1);
  const r = radius * floatFromSource(src);
  return [r * x, r * y, r * z];
}

/**
 * Punkt w trójkącie ABC (2D albo 3D) — POPRAWNIE: losujemy u, v z [0, 1); jeśli u + v > 1, odbijamy:
 * u = 1 − u, v = 1 − v (punkt z „drugiej połowy" równoległoboku wraca do trójkąta).
 * Punkt = A + u × (B − A) + v × (C − A).
 */
export function pointInTriangle<P extends readonly number[]>(a: P, b: P, c: P, src: Uint32Source): number[] {
  let u = floatFromSource(src);
  let v = floatFromSource(src);
  if (u + v > 1) {
    u = 1 - u;
    v = 1 - v;
  }
  return a.map((ai, k) => ai + u * (b[k] - ai) + v * (c[k] - ai));
}

/** Punkt w trójkącie — BŁĘDNIE: trzy losowe wagi podzielone przez ich sumę — punkty skupiają się przy środku trójkąta. */
export function pointInTriangleNaive<P extends readonly number[]>(a: P, b: P, c: P, src: Uint32Source): number[] {
  const wa = floatFromSource(src);
  const wb = floatFromSource(src);
  const wc = floatFromSource(src);
  const s = wa + wb + wc || 1;
  return a.map((ai, k) => (wa * ai + wb * b[k] + wc * c[k]) / s);
}

/** Punkt w prostopadłościanie: każda współrzędna niezależnie, równomiernie między min a max. */
export function pointInBox(min: readonly number[], max: readonly number[], src: Uint32Source): number[] {
  return min.map((lo, k) => lo + (max[k] - lo) * floatFromSource(src));
}

// ═════════════════════════════ wartości p (pomocnicze) ═════════════════════════════
// DO ZASTĄPIENIA: gdy powstanie src/stats/dist.ts z chi2Cdf / gamma / Poisson — użyć tamtych funkcji.

/** Logarytm funkcji gamma (przybliżenie Lanczosa, g = 7) — błąd względny ok. 1e-15. */
function logGamma(x: number): number {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
  const z = x - 1;
  let sum = c[0];
  for (let i = 1; i < 9; i++) sum += c[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** Dolna regularyzowana funkcja gamma P(a, x) — szereg dla x < a + 1, inaczej 1 − ułamek łańcuchowy. */
function regularizedGammaLower(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let k = 1; k < 10_000; k++) {
      term *= x / (a + k);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-16) break;
    }
    return Math.min(1, sum * Math.exp(-x + a * Math.log(x) - logGamma(a)));
  }
  return 1 - regularizedGammaUpper(a, x);
}

/** Górna regularyzowana funkcja gamma Q(a, x) = 1 − P(a, x) — ułamek łańcuchowy (metoda Lentza) dla x ≥ a + 1. */
function regularizedGammaUpper(a: number, x: number): number {
  if (x <= 0) return 1;
  if (x < a + 1) return 1 - regularizedGammaLower(a, x);
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 10_000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-16) break;
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

/**
 * Szansa, że statystyka chi-kwadrat z `df` stopniami swobody jest ≥ x (prawy ogon = wartość p testu chi-kwadrat).
 * Odpowiednik scipy.stats.chi2.sf(x, df). DO ZASTĄPIENIA przez funkcję z src/stats/dist.ts.
 */
export function chiSquareSurvival(x: number, df: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x <= 0) return 1;
  return regularizedGammaUpper(df / 2, x / 2);
}

/**
 * Szansa, że liczba z rozkładu Poissona o średniej λ wynosi co najmniej k: P(X ≥ k) = P(k, λ) (dolna regularyzowana gamma).
 * Odpowiednik scipy.stats.poisson.sf(k − 1, λ). DO ZASTĄPIENIA przez funkcję z src/stats/dist.ts.
 */
export function poissonAtLeast(k: number, lambda: number): number {
  if (k <= 0) return 1;
  return regularizedGammaLower(k, lambda);
}

/** Wartość p dwustronna dla wyniku z: 2 × szansa, że |Z| ≥ |z| (Z — normalny standardowy). */
function twoSidedNormalP(z: number): number {
  if (Number.isNaN(z)) return NaN;
  return Math.min(1, 2 * normalCdf(-Math.abs(z)));
}

// ═════════════════════════════ testy losowości ═════════════════════════════

export interface ChiSquareResult {
  observed: number[];
  expected: number[];
  /** Statystyka = suma po kratkach (obserwowane − oczekiwane)² / oczekiwane. */
  statistic: number;
  /** Stopnie swobody = liczba kratek − 1. */
  df: number;
  /** Szansa na statystykę co najmniej tak dużą, gdyby generator był dobry. */
  pValue: number;
}

/**
 * Test chi-kwadrat zgodności (jak scipy.stats.chisquare): statystyka = suma (obserwowane − oczekiwane)² / oczekiwane,
 * stopnie swobody = liczba kratek − 1, wartość p z prawego ogona chi-kwadrat.
 * Bez `expected` — oczekiwane równe w każdej kratce (suma / liczba kratek). Oczekiwane są przeskalowane do sumy obserwowanych.
 */
export function chiSquareCounts(observed: ArrayLike<number>, expected?: ArrayLike<number>): ChiSquareResult {
  const k = observed.length;
  if (k < 2) throw new Error('chiSquareCounts: potrzeba co najmniej dwóch kratek');
  let total = 0;
  for (let i = 0; i < k; i++) total += observed[i];
  let expTotal = 0;
  if (expected) for (let i = 0; i < k; i++) expTotal += expected[i];
  const exp: number[] = [];
  let statistic = 0;
  for (let i = 0; i < k; i++) {
    const e = expected ? (expected[i] * total) / expTotal : total / k;
    exp.push(e);
    const d = observed[i] - e;
    statistic += (d * d) / e;
  }
  return { observed: Array.from(observed), expected: exp, statistic, df: k - 1, pValue: chiSquareSurvival(statistic, k - 1) };
}

/** Równomierność liczb z [0, 1): liczymy, ile wpadło do każdego z `bins` równych przedziałów, i robimy test chi-kwadrat. */
export function chiSquareUniformity(values: ArrayLike<number>, bins = 10): ChiSquareResult {
  const counts = new Array<number>(bins).fill(0);
  for (let i = 0; i < values.length; i++) {
    const b = Math.min(bins - 1, Math.max(0, Math.floor(values[i] * bins)));
    counts[b]++;
  }
  return chiSquareCounts(counts);
}

/**
 * Test seryjny (serial test): kolejne NIEZACHODZĄCE pary albo trójki liczb z [0, 1) to punkty w kwadracie/sześcianie
 * podzielonym na cells^dim kratek; dobry generator wypełnia kratki równo. Płaszczyzny LCG zostawiają puste kratki,
 * więc przy drobnych kratkach statystyka chi-kwadrat wystrzeliwuje. Używamy krotek rozłącznych (x1, x2, x3), (x4, x5, x6), …,
 * żeby krotki były niezależne i zwykły test chi-kwadrat był uczciwy.
 */
export function serialTest(values: ArrayLike<number>, dimension: 2 | 3 = 3, cellsPerAxis = 8): ChiSquareResult & { tuples: number } {
  const cells = cellsPerAxis ** dimension;
  const counts = new Array<number>(cells).fill(0);
  const tuples = Math.floor(values.length / dimension);
  for (let t = 0; t < tuples; t++) {
    let index = 0;
    for (let d = 0; d < dimension; d++) {
      const c = Math.min(cellsPerAxis - 1, Math.floor(values[t * dimension + d] * cellsPerAxis));
      index = index * cellsPerAxis + c;
    }
    counts[index]++;
  }
  return { ...chiSquareCounts(counts), tuples };
}

export interface RunsTestResult {
  cutoff: number;
  /** Liczba wartości powyżej i poniżej progu (równe progowi pomijamy). */
  above: number;
  below: number;
  /** Liczba serii: kawałków, w których kolejne wartości są po tej samej stronie progu. */
  runs: number;
  expectedRuns: number;
  sdRuns: number;
  z: number;
  pValue: number;
}

/**
 * Test serii (Wald–Wolfowitz): zamieniamy ciąg na znaki „powyżej / poniżej progu" i liczymy serie
 * (np. + + − + + + − − ma 4 serie). Za mało serii = wartości się „sklejają", za dużo = skaczą na przemian.
 *   oczekiwana liczba serii = 2 × powyżej × poniżej / razem + 1,
 *   wariancja = 2 × powyżej × poniżej × (2 × powyżej × poniżej − razem) / (razem² × (razem − 1)),
 *   z = (serie − oczekiwana) / odchylenie;  wartość p dwustronna z rozkładu normalnego.
 * Konwencja: wartości RÓWNE progowi pomijamy (statsmodels runstest_1samp liczy je do grupy „powyżej" i domyślnie
 * stosuje poprawkę na ciągłość dla małych prób — tu bez poprawki). Domyślny próg: mediana danych.
 */
export function runsTest(values: ArrayLike<number>, cutoff: number | 'median' | 'mean' = 'median'): RunsTestResult {
  const xs = Array.from(values);
  let c: number;
  if (cutoff === 'median') {
    const s = xs.slice().sort((p, q) => p - q);
    const m = s.length;
    c = m === 0 ? NaN : m % 2 ? s[(m - 1) / 2] : (s[m / 2 - 1] + s[m / 2]) / 2;
  } else if (cutoff === 'mean') {
    c = xs.reduce((s, v) => s + v, 0) / xs.length;
  } else {
    c = cutoff;
  }
  let above = 0;
  let below = 0;
  let runs = 0;
  let last = 0;
  for (const v of xs) {
    const sign = v > c ? 1 : v < c ? -1 : 0;
    if (sign === 0) continue;
    if (sign > 0) above++;
    else below++;
    if (sign !== last) runs++;
    last = sign;
  }
  const n = above + below;
  const expectedRuns = n > 0 ? (2 * above * below) / n + 1 : NaN;
  const variance = n > 1 ? (2 * above * below * (2 * above * below - n)) / (n * n * (n - 1)) : NaN;
  const sdRuns = Math.sqrt(variance);
  const z = sdRuns > 0 ? (runs - expectedRuns) / sdRuns : NaN;
  return { cutoff: c, above, below, runs, expectedRuns, sdRuns, z, pValue: twoSidedNormalP(z) };
}

export interface GapTestResult extends ChiSquareResult {
  /** Szansa trafienia w przedział [lower, upper). */
  hitChance: number;
  /** Liczba policzonych odstępów. */
  gaps: number;
}

/**
 * Test odstępów (Knuth, „gap test"): „trafienie" = liczba z przedziału [lower, upper). Odstęp = ile liczb minęło
 * od poprzedniego trafienia (od początku ciągu dla pierwszego). Odstępy 0, 1, …, maxGap − 1 liczymy osobno,
 * dłuższe razem w ostatniej kratce. Dla dobrego generatora:
 *   szansa odstępu r = p × (1 − p)^r,  szansa odstępu ≥ maxGap = (1 − p)^maxGap,  gdzie p = upper − lower.
 * Porównanie chi-kwadrat (maxGap stopni swobody). Niedokończony odstęp na końcu ciągu pomijamy.
 */
export function gapTest(values: ArrayLike<number>, lower = 0, upper = 0.5, maxGap = 10): GapTestResult {
  const p = upper - lower;
  if (!(p > 0 && p < 1)) throw new Error('gapTest: przedział musi mieć długość między 0 a 1');
  const counts = new Array<number>(maxGap + 1).fill(0);
  let gap = 0;
  let gaps = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v >= lower && v < upper) {
      counts[Math.min(gap, maxGap)]++;
      gaps++;
      gap = 0;
    } else {
      gap++;
    }
  }
  const expected: number[] = [];
  for (let r = 0; r < maxGap; r++) expected.push(p * (1 - p) ** r);
  expected.push((1 - p) ** maxGap);
  return { ...chiSquareCounts(counts, expected), hitChance: p, gaps };
}

export interface SerialCorrelationResult {
  lag: number;
  /** Korelacja Pearsona par (x_i, x_{i+lag}). */
  r: number;
  pairs: number;
  /** z = r × pierwiastek z liczby par — dla niezależnych liczb r ma odchylenie ok. 1 / pierwiastek z liczby par. */
  z: number;
  pValue: number;
}

/**
 * Korelacja kolejnych wyników: korelacja Pearsona między ciągiem a tym samym ciągiem przesuniętym o `lag`
 * (jak numpy.corrcoef(x[:-lag], x[lag:])). Dla niezależnych liczb r ≈ 0 z odchyleniem ok. 1 / pierwiastek z liczby par;
 * wartość p z przybliżenia normalnego.
 */
export function serialCorrelation(values: ArrayLike<number>, lag = 1): SerialCorrelationResult {
  const pairs = values.length - lag;
  if (lag < 1 || pairs < 2) return { lag, r: NaN, pairs: Math.max(0, pairs), z: NaN, pValue: NaN };
  let mx = 0;
  let my = 0;
  for (let i = 0; i < pairs; i++) {
    mx += values[i];
    my += values[i + lag];
  }
  mx /= pairs;
  my /= pairs;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < pairs; i++) {
    const dx = values[i] - mx;
    const dy = values[i + lag] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  const r = sxy / Math.sqrt(sxx * syy);
  const z = r * Math.sqrt(pairs);
  return { lag, r, pairs, z, pValue: twoSidedNormalP(z) };
}

/**
 * Odstępy urodzinowe dla jednego „roku": urodziny (liczby 0 … n − 1) sortujemy, liczymy odstępy między kolejnymi
 * (pierwszy odstęp = pierwsze urodziny − 0), sortujemy odstępy i liczymy, ile z nich równa się poprzedniemu
 * = liczba odstępów minus liczba RÓŻNYCH odstępów.
 */
export function countRepeatedSpacings(birthdays: ArrayLike<number>): number {
  const days = Array.from(birthdays).sort((p, q) => p - q);
  const spacings = days.map((d, i) => d - (i === 0 ? 0 : days[i - 1]));
  spacings.sort((p, q) => p - q);
  let repeats = 0;
  for (let i = 1; i < spacings.length; i++) if (spacings[i] === spacings[i - 1]) repeats++;
  return repeats;
}

export interface BirthdaySpacingsResult {
  birthdays: number;
  daysInYear: number;
  years: number;
  /** Oczekiwana liczba powtórzonych odstępów na rok: λ = urodziny³ / (4 × dni). */
  lambdaPerYear: number;
  /** Liczba powtórzeń w kolejnych latach. */
  repeatsPerYear: number[];
  totalRepeats: number;
  /** Szansa na co najmniej tyle powtórzeń razem (Poisson o średniej lata × λ) — za dużo powtórzeń to typowa wada. */
  pValueUpper: number;
  /** Szansa na najwyżej tyle powtórzeń (za mało też jest podejrzane). */
  pValueLower: number;
  /** 2 × mniejsza z dwóch powyższych, najwyżej 1. */
  pValue: number;
}

/**
 * Test odstępów urodzinowych (Marsaglia): w „roku" o n dniach losujemy m urodzin (z NAJSTARSZYCH bitów generatora:
 * dzień = część całkowita z u × n / 2^32), liczymy powtórzone odstępy. Dla dobrego generatora liczba powtórzeń ma
 * w przybliżeniu rozkład Poissona o średniej m³ / (4n). Domyślnie m = 512, n = 2^24 → średnio 2 powtórzenia na rok.
 * LCG z krótkimi okresami bitów i generatory z regularną kratą dają ich wyraźnie za dużo.
 */
export function birthdaySpacingsTest(src: Uint32Source, options: { birthdays?: number; daysInYear?: number; years?: number } = {}): BirthdaySpacingsResult {
  const m = options.birthdays ?? 512;
  const n = options.daysInYear ?? 2 ** 24;
  const years = options.years ?? 20;
  const lambda = (m * m * m) / (4 * n);
  const repeatsPerYear: number[] = [];
  const days = new Float64Array(m);
  for (let y = 0; y < years; y++) {
    for (let i = 0; i < m; i++) days[i] = Math.floor((src.next() / TWO32) * n);
    repeatsPerYear.push(countRepeatedSpacings(days));
  }
  const total = repeatsPerYear.reduce((s, v) => s + v, 0);
  const mu = lambda * years;
  const pValueUpper = poissonAtLeast(total, mu);
  const pValueLower = 1 - poissonAtLeast(total + 1, mu);
  return {
    birthdays: m,
    daysInYear: n,
    years,
    lambdaPerYear: lambda,
    repeatsPerYear,
    totalRepeats: total,
    pValueUpper,
    pValueLower,
    pValue: Math.min(1, 2 * Math.min(pValueUpper, pValueLower)),
  };
}

/** Kolejne ZACHODZĄCE krotki (x_i, x_{i+1}[, x_{i+2}]) — do sześcianu 3D w lekcji 4.5 (RANDU: 15 płaszczyzn). */
export function consecutiveTuples(values: ArrayLike<number>, dimension: 2 | 3 = 3): number[][] {
  const out: number[][] = [];
  for (let i = 0; i + dimension <= values.length; i++) {
    out.push(dimension === 2 ? [values[i], values[i + 1]] : [values[i], values[i + 1], values[i + 2]]);
  }
  return out;
}

export interface BatteryEntry {
  name: string;
  /** Co ten test wykrywa — jednym zdaniem. */
  detects: string;
  statistic: number;
  pValue: number;
  /** 'ok' gdy p ≥ 0,001; 'podejrzany' gdy 0,000001 ≤ p < 0,001; 'oblany' gdy p < 0,000001 (progi jak w testach praktycznych). */
  verdict: 'ok' | 'podejrzany' | 'oblany';
}

function verdictOf(p: number): BatteryEntry['verdict'] {
  if (!(p >= 1e-6)) return 'oblany';
  return p < 1e-3 ? 'podejrzany' : 'ok';
}

/**
 * Bateria testów na jednym generatorze (laboratorium, lekcja 4.19): wszystkie testy na tym samym ciągu liczb.
 * Ułamki z [0, 1) powstają jako u / 2^32 z next() (górne bity), więc test widzi te same bity niezależnie od generatora.
 * Podwójne testowanie: przy 6 testach i progu 0,001 dobry generator „podejrzany" bywa raz na ok. 170 baterii.
 */
export function randomnessBattery(src: Uint32Source, options: { count?: number } = {}): BatteryEntry[] {
  const count = options.count ?? 200_000;
  const u = new Float64Array(count);
  for (let i = 0; i < count; i++) u[i] = src.next() / TWO32;
  const uni = chiSquareUniformity(u, 100);
  const serial = serialTest(u, 3, 16);
  const runs = runsTest(u, 0.5);
  const gap = gapTest(u, 0, 0.1, 30);
  const corr = serialCorrelation(u, 1);
  const bday = birthdaySpacingsTest(src, { years: 20 });
  return [
    { name: 'równomierność (chi-kwadrat, 100 przedziałów)', detects: 'niektóre wartości wypadają częściej niż inne', statistic: uni.statistic, pValue: uni.pValue, verdict: verdictOf(uni.pValue) },
    { name: 'trójki w sześcianie (16³ kratek)', detects: 'kolejne liczby układają się na płaszczyznach albo w skupiskach', statistic: serial.statistic, pValue: serial.pValue, verdict: verdictOf(serial.pValue) },
    { name: 'serie powyżej/poniżej 0,5', detects: 'liczby „sklejają się" albo skaczą na przemian', statistic: runs.z, pValue: runs.pValue, verdict: verdictOf(runs.pValue) },
    { name: 'odstępy między trafieniami w [0; 0,1)', detects: 'rytm albo zbyt regularne powroty', statistic: gap.statistic, pValue: gap.pValue, verdict: verdictOf(gap.pValue) },
    { name: 'korelacja kolejnych wyników', detects: 'następna liczba zależy od poprzedniej', statistic: corr.r, pValue: corr.pValue, verdict: verdictOf(corr.pValue) },
    { name: 'odstępy urodzinowe', detects: 'regularna krata w najstarszych bitach (typowe dla LCG)', statistic: bday.totalRepeats, pValue: bday.pValue, verdict: verdictOf(bday.pValue) },
  ];
}

// ═════════════════════════════ katalog generatorów (laboratorium) ═════════════════════════════

export type GeneratorId =
  | 'middle-square'
  | 'clock16'
  | 'clock64'
  | 'randu'
  | 'minstd'
  | 'glibc'
  | 'numerical-recipes'
  | 'java'
  | 'xorshift32'
  | 'xorshift64'
  | 'xoshiro256**'
  | 'xoroshiro128+'
  | 'splitmix64'
  | 'mt19937'
  | 'pcg32'
  | 'counter-hash';

/** Generatory laboratorium z jednozdaniowym opisem (kolejność: od historycznych do współczesnych). */
export const GENERATOR_CATALOG: ReadonlyArray<{ id: GeneratorId; name: string; summary: string; lesson: string }> = [
  { id: 'middle-square', name: 'Środek kwadratu (4 cyfry)', summary: 'Pierwsza próba (von Neumann): szybko wpada w krótką pętlę albo w zero.', lesson: '4.2' },
  { id: 'clock16', name: 'LCG na zegarze 16', summary: 'Mały LCG z pełnym okresem 16 — cały ciąg mieści się na tarczy.', lesson: '4.4' },
  { id: 'clock64', name: 'LCG na zegarze 64', summary: 'Mały LCG z pełnym okresem 64.', lesson: '4.4' },
  { id: 'randu', name: 'RANDU', summary: 'Słynny wadliwy LCG IBM: trójki kolejnych liczb leżą na 15 płaszczyznach.', lesson: '4.5' },
  { id: 'minstd', name: 'minstd (Park–Miller)', summary: 'LCG bez przyrostu modulo liczba pierwsza 2^31 − 1; dawny „minimalny standard".', lesson: '4.4' },
  { id: 'glibc', name: 'LCG z glibc (TYPE_0)', summary: 'LCG z normy C: najmłodsze bity mają bardzo krótkie okresy.', lesson: '4.6' },
  { id: 'numerical-recipes', name: 'LCG z „Numerical Recipes"', summary: 'LCG modulo 2^32: najmłodszy bit zmienia się na przemian.', lesson: '4.6' },
  { id: 'java', name: 'java.util.Random', summary: 'LCG na 48 bitach, z którego oddaje się górne 32 bity.', lesson: '4.20' },
  { id: 'xorshift32', name: 'xorshift32', summary: 'Trzy przesunięcia z XOR na 32 bitach; szybki, ale prosty.', lesson: '4.8' },
  { id: 'xorshift64', name: 'xorshift64', summary: 'To samo na 64 bitach: dłuższy okres.', lesson: '4.8' },
  { id: 'xoshiro256**', name: 'xoshiro256**', summary: 'Współczesny generator ogólnego użytku: 256 bitów stanu i mieszanie wyjścia.', lesson: '4.9' },
  { id: 'xoroshiro128+', name: 'xoroshiro128+', summary: 'Mniejszy krewny xoshiro; słabe najmłodsze bity, szybki do liczb zmiennoprzecinkowych.', lesson: '4.9' },
  { id: 'splitmix64', name: 'SplitMix64', summary: 'Licznik + mocne mieszanie; służy też do siania innych generatorów.', lesson: '4.11' },
  { id: 'mt19937', name: 'Mersenne Twister', summary: 'Ogromny okres i 624 słowa stanu; domyślny w Pythonie i starym numpy.', lesson: '4.10' },
  { id: 'pcg32', name: 'PCG32', summary: 'LCG jako silnik + przetasowanie wyjścia; generator samego kompendium.', lesson: '4.11' },
  { id: 'counter-hash', name: 'Licznik + skrót', summary: 'Bez stanu do przewijania: liczba numer n = skrót(klucz, n).', lesson: '4.12' },
];

/**
 * Generator z katalogu po identyfikatorze. Ziarno trafia do generatora wprost tam, gdzie się da
 * (LCG: ziarno modulo zakres; MT: init_genrand; PCG: jak Rng(ziarno)). Wyjątki, żeby każde ziarno działało:
 *   • minstd i RANDU: ziarno 0 zamieniamy na 1 (przy przyrostcie 0 stan 0 stoi w miejscu); RANDU wymaga nieparzystego —
 *     parzyste ziarno zamieniamy na ziarno + 1,
 *   • xorshift32/64: ziarno 0 zamieniamy na wzorcowe ziarno Marsaglii,
 *   • xoshiro, xoroshiro: stan z SplitMix64(ziarno), jak zalecają autorzy.
 */
export function createGenerator(id: GeneratorId, seed = 1): Prng {
  switch (id) {
    case 'middle-square':
      return new MiddleSquare(seed, 4);
    case 'clock16':
      return new Lcg(LCG_PRESETS.clock16, seed, id, 'LCG na zegarze 16');
    case 'clock64':
      return new Lcg(LCG_PRESETS.clock64, seed, id, 'LCG na zegarze 64');
    case 'randu': {
      let s = mod(seed, 2 ** 31);
      if (s % 2 === 0) s += 1;
      return new Lcg(LCG_PRESETS.randu, s, id, 'RANDU');
    }
    case 'minstd': {
      const s = mod(seed, 2 ** 31 - 1);
      return new Lcg(LCG_PRESETS.minstd, s === 0 ? 1 : s, id, 'minstd (Park–Miller)');
    }
    case 'glibc':
      return new Lcg(LCG_PRESETS.glibc, seed, id, 'LCG z glibc (TYPE_0)');
    case 'numerical-recipes':
      return new Lcg(LCG_PRESETS.numericalRecipes, seed, id, 'LCG z „Numerical Recipes"');
    case 'java':
      return new Lcg(LCG_PRESETS.java, seed, id, 'java.util.Random');
    case 'xorshift32':
      return new Xorshift32(seed >>> 0 === 0 ? 2463534242 : seed);
    case 'xorshift64':
      return new Xorshift64(seed === 0 ? 88172645463325252n : seed);
    case 'xoshiro256**':
      return new Xoshiro256StarStar(seed);
    case 'xoroshiro128+':
      return new Xoroshiro128Plus(seed);
    case 'splitmix64':
      return new SplitMix64(seed);
    case 'mt19937':
      return new MersenneTwister(seed);
    case 'pcg32':
      return new Pcg32(seed, 0);
    case 'counter-hash':
      return new CounterGenerator(seed, 0);
    default:
      throw new Error(`createGenerator: nieznany generator ${String(id)}`);
  }
}
