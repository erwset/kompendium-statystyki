/**
 * Laboratorium generatorów — czyste obliczenia (bez DOM, bez tekstów widoku poza wzorami słownymi).
 *
 * Wszystko idzie z gotowych funkcji części 4:
 *   • generatory: createGenerator i GENERATOR_CATALOG z src/stats/generators.ts,
 *   • płaszczyzny LCG: latticeTest i planesCovering (jak w lekcji 4.5),
 *   • bateria: te same testy i parametry co randomnessBattery (lekcja 4.19), werdykty jak w lekcji 4.19
 *     (verdictOf: „zgodnie” / „podejrzane” / „porażka” / „za mało danych”).
 * Bateria jest liczona tu krok po kroku (a nie przez samo randomnessBattery), żeby do każdego wyniku
 * dało się pokazać wzór słowny z podstawionymi liczbami; testy sprawdzają, że wychodzi to samo.
 */
import { MINUS, THIN_NBSP, fmtCountCase, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import type { Vec3 } from '../../engine/types';
import {
  GENERATOR_CATALOG,
  Lcg,
  birthdaySpacingsTest,
  chiSquareUniformity,
  createGenerator,
  formatBinary,
  formatHex,
  gapTest,
  latticeTest,
  planesCovering,
  runsTest,
  serialCorrelation,
  serialTest,
  type GeneratorId,
  type Prng,
  type Uint32Source,
} from '../../stats/generators';
import { FAIL_P, SUSPECT_P, verdictOf, type Verdict } from '../../lessons/4.19/model';

export type { GeneratorId, Verdict };

const TWO32 = 4294967296;

// ───────────────────────────── stałe narzędzia ─────────────────────────────

export const DEFAULT_GEN: GeneratorId = 'randu';
export const DEFAULT_SEED = 1;
export const MAX_SEED = 999_999;
/** Najdalszy krok w podglądzie stanu (krok wstecz = odtworzenie od ziarna, więc musi być tanio). */
export const MAX_STEP = 500;
/** Ile pierwszych liczb strumienia pokazujemy w liście. */
export const STREAM_LEN = 12;
/** Ile punktów (trójek) w sześcianie 3D — jak w lekcji 4.5 (3 000). */
export const CUBE_POINTS = 3000;
/** Liczby wyników do baterii (jak w piaskownicy lekcji 4.19). */
export const BATTERY_COUNTS = [20_000, 50_000, 100_000, 200_000] as const;
export const DEFAULT_BATTERY = 100_000;
/** Parametry baterii — te same co w randomnessBattery. */
export const UNI_BINS = 100;
export const CELLS_AXIS = 16;
export const CELLS = CELLS_AXIS ** 3;
export const GAP_LOWER = 0;
export const GAP_UPPER = 0.1;
export const GAP_MAX = 30;
export const RUNS_CUT = 0.5;
export const BDAY_COUNT = 512;
export const BDAY_DAYS = 2 ** 24;
export const BDAY_YEARS = 20;
/** Średnia liczba powtórzonych odstępów na rok: 512³ / (4 × 2^24) = 2. */
export const BDAY_LAMBDA = BDAY_COUNT ** 3 / (4 * BDAY_DAYS);
export { FAIL_P, SUSPECT_P };

export const GENERATORS = GENERATOR_CATALOG;

export function isGeneratorId(x: unknown): x is GeneratorId {
  return typeof x === 'string' && GENERATOR_CATALOG.some((g) => g.id === x);
}

export function catalogEntry(id: GeneratorId): (typeof GENERATOR_CATALOG)[number] {
  const e = GENERATOR_CATALOG.find((g) => g.id === id);
  if (!e) throw new Error(`nieznany generator ${id}`);
  return e;
}

/** Ziarno z pola tekstowego: liczba całkowita 0 … 999 999 (spacje tysięcy dozwolone); inaczej null. */
export function parseSeed(text: string): number | null {
  const t = text.replace(/[\s  ]/g, '');
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_SEED ? n : null;
}

/** Krok w podglądzie: liczba całkowita 0 … MAX_STEP. */
export function clampStep(k: number): number {
  if (!Number.isFinite(k)) return 0;
  return Math.min(MAX_STEP, Math.max(0, Math.round(k)));
}

/** Liczba całkowita (także BigInt) ze spacjami tysięcy jak fmtInt: 18446744073709551615 → „18 446 744 073 709 551 615”. */
export function fmtBigInt(x: number | bigint): string {
  const s = BigInt(x).toString();
  const neg = s.startsWith('-');
  const body = neg ? s.slice(1) : s;
  const grouped = body.replace(/\B(?=(\d{3})+(?!\d))/g, THIN_NBSP);
  return (neg ? MINUS : '') + grouped;
}

/** Zapis szesnastkowy pogrupowany po 4 cyfry: „0x1234 abcd”. */
export function groupedHex(x: number | bigint, width: number): string {
  const hex = formatHex(x, width);
  const groups: string[] = [];
  for (let i = hex.length; i > 0; i -= 4) groups.unshift(hex.slice(Math.max(0, i - 4), i));
  return `0x${groups.join(' ')}`;
}

/** Zapis dwójkowy pogrupowany po 8 bitów (od najstarszego). */
export function groupedBits(x: number | bigint, width: number): string {
  const bits = formatBinary(x, width);
  const groups: string[] = [];
  for (let i = bits.length; i > 0; i -= 8) groups.unshift(bits.slice(Math.max(0, i - 8), i));
  return groups.join(' ');
}

// ───────────────────────────── stan krok po kroku ─────────────────────────────

export interface WordView {
  name: string;
  width: number;
  value: bigint;
  dec: string;
  hex: string;
  bits: string;
  /** Liczba zapalonych lampek. */
  ones: number;
}

export interface OutputView {
  /** Numer liczby (1 = pierwsza po ziarnie). */
  index: number;
  /** Surowe wyjście przepisu (dziesiętnie, ze spacjami tysięcy). */
  raw: string;
  rawHex: string;
  /** Liczba 32-bitowa (next()), z której bateria i sześcian robią ułamek. */
  u32: number;
  /** Ułamek z [0, 1) = liczba 32-bitowa / 2^32. */
  u: number;
}

export interface Trace {
  id: GeneratorId;
  seed: number;
  step: number;
  name: string;
  recipe: string;
  stateBits: number;
  outputBits: number;
  periodWords: string;
  periodLog2: number | null;
  /** Stan po `step` krokach. */
  words: WordView[];
  /** Stan przed ostatnim krokiem (null przy kroku 0) — do pokazania, które lampki się zmieniły. */
  prevWords: WordView[] | null;
  /** Wyjście ostatniego kroku (null przy kroku 0). */
  last: OutputView | null;
  /** Pierwsze max(STREAM_LEN, step) liczb strumienia (do listy; widok pokazuje okno wokół bieżącego kroku). */
  outputs: OutputView[];
}

function wordViews(gen: Prng): WordView[] {
  return gen.stateWords().map((w) => {
    const v = BigInt.asUintN(w.width, w.value);
    const bits = formatBinary(v, w.width);
    return { name: w.name, width: w.width, value: v, dec: fmtBigInt(v), hex: groupedHex(v, w.width), bits: groupedBits(v, w.width), ones: bits.split('').filter((b) => b === '1').length };
  });
}

function outputWidth(gen: Prng, raw: number | bigint): number {
  return typeof raw === 'bigint' ? 64 : Math.max(1, Math.ceil(gen.outputBits));
}

/**
 * Jeden krok: surowe wyjście z nextOutput() i liczba 32-bitowa z next() na kopii stanu sprzed kroku.
 * Oba wywołania robią ten sam jeden krok przepisu (sprawdzają to testy).
 */
function stepOnce(gen: Prng, index: number): OutputView {
  const before = gen.clone();
  const raw = gen.nextOutput();
  const u32 = before.next() >>> 0;
  return { index, raw: fmtBigInt(raw), rawHex: groupedHex(raw, outputWidth(gen, raw)), u32, u: u32 / TWO32 };
}

/** Stan generatora `id` z ziarnem `seed` po `step` krokach i strumień wyjścia. */
export function traceGenerator(id: GeneratorId, seed: number, step: number): Trace {
  const k = clampStep(step);
  const gen = createGenerator(id, seed);
  const n = Math.max(STREAM_LEN, k);
  const outputs: OutputView[] = [];
  let words = wordViews(gen);
  let prevWords: WordView[] | null = null;
  for (let i = 1; i <= n; i++) {
    if (i === k) prevWords = wordViews(gen);
    outputs.push(stepOnce(gen, i));
    if (i === k) words = wordViews(gen);
  }
  return {
    id,
    seed,
    step: k,
    name: gen.name,
    recipe: gen.recipe,
    stateBits: gen.stateBits,
    outputBits: gen.outputBits,
    periodWords: gen.period.words,
    periodLog2: gen.period.log2,
    words,
    prevWords,
    last: k > 0 ? outputs[k - 1] : null,
    outputs,
  };
}

/** Ile lampek różni się między dwoma stanami słowa (odległość Hamminga). */
export function changedBits(a: WordView, b: WordView): number {
  let x = a.value ^ b.value;
  let c = 0;
  while (x > 0n) {
    c += Number(x & 1n);
    x >>= 1n;
  }
  return c;
}

/** Wzór słowny ułamka: „liczba 0–1 = liczba 32-bitowa / 2^32 = 123 / 4 294 967 296 = 0,0000286”. */
export function fractionFormula(o: OutputView): string {
  return `liczba 0–1 = liczba 32-bitowa / 2^32 = ${fmtInt(o.u32)} / ${fmtInt(TWO32)} = ${fmtFixed(o.u, 6)}`;
}

// ───────────────────────────── strumień i sześcian ─────────────────────────────

/** n kolejnych ułamków u = next() / 2^32 — dokładnie te, które widzi bateria. */
export function streamFloats(id: GeneratorId, seed: number, n: number): Float64Array {
  const gen = createGenerator(id, seed);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = gen.next() / TWO32;
  return out;
}

/** Trójki zachodzące (u₁, u₂, u₃), (u₂, u₃, u₄), … — punkty sześcianu 3D (jak w lekcji 4.5). */
export function cubeTriples(id: GeneratorId, seed: number, n = CUBE_POINTS): Vec3[] {
  const u = streamFloats(id, seed, n + 2);
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) out.push([u[i], u[i + 1], u[i + 2]]);
  return out;
}

/** Ile różnych punktów jest wśród trójek (mały zegar ma ich tylko tyle, ile stanów). */
export function distinctPoints(ts: readonly Vec3[]): number {
  return new Set(ts.map((t) => t.join(','))).size;
}

export interface PlanesInfo {
  /** Parametry LCG. */
  multiplier: number;
  increment: number;
  modulus: number;
  /** Współczynniki rodziny płaszczyzn (pierwsza, druga, trzecia liczba) albo null, gdy nie znaleziono małych. */
  h: number[] | null;
  /** Górne oszacowanie liczby płaszczyzn: |h1| + |h2| + |h3|. */
  bound: number | null;
  /** Na ilu płaszczyznach naprawdę leżą trójki stanów z sześcianu. */
  hit: number | null;
  /** Czy wszystkie trójki dają tę samą resztę (to naprawdę rodzina płaszczyzn). */
  sameResidue: boolean;
  /** Czy płaszczyzny da się narysować w sześcianie (punkty sześcianu to stan / zakres i przyrost 0). */
  drawable: boolean;
  /** Wzór słowny warunku z podstawionymi liczbami. */
  formula: string | null;
}

/** Największy współczynnik w szukaniu płaszczyzn (szybkie szukanie z lekcji 4.5). */
export const LATTICE_MAX_COEF = 20;
/** Najwięcej płaszczyzn, które rysujemy (RANDU: 15). */
export const MAX_DRAWN_PLANES = 40;

/**
 * Test płaszczyzn dla generatorów LCG (lekcje 4.5 i 4.19): szukamy małych h z h1 + h2 × a + h3 × a² ≡ 0 (mod m);
 * wtedy wszystkie trójki stanów leżą na najwyżej |h1| + |h2| + |h3| płaszczyznach. Dla innych generatorów null.
 */
export function planesInfo(id: GeneratorId, seed: number, n = CUBE_POINTS): PlanesInfo | null {
  const gen = createGenerator(id, seed);
  if (!(gen instanceof Lcg)) return null;
  const { multiplier: a, increment: c, modulus: m, outputShift } = gen.params;
  const found = latticeTest(a, m, 3, LATTICE_MAX_COEF, 1);
  if (found.length === 0) {
    return { multiplier: a, increment: c, modulus: m, h: null, bound: null, hit: null, sameResidue: false, drawable: false, formula: null };
  }
  const h = found[0].h;
  const states: number[] = [];
  for (let i = 0; i < n + 2; i++) states.push(gen.advanceState());
  const tuples: number[][] = [];
  for (let i = 0; i < n; i++) tuples.push([states[i], states[i + 1], states[i + 2]]);
  const cover = planesCovering(tuples, h, m);
  const bound = found[0].planesBound;
  const t0 = tuples[0];
  const dot = h[0] * t0[0] + h[1] * t0[1] + h[2] * t0[2];
  const sgn = (v: number, first: boolean): string => (first ? (v < 0 ? `−${fmtInt(-v)}` : fmtInt(v)) : v < 0 ? ` − ${fmtInt(-v)}` : ` + ${fmtInt(v)}`);
  const formula =
    `${sgn(h[0], true)} × pierwsza${sgn(h[1], false)} × druga${sgn(h[2], false)} × trzecia; ` +
    `dla trójki (${fmtInt(t0[0])}, ${fmtInt(t0[1])}, ${fmtInt(t0[2])}) = ${fmtBigInt(dot)}, reszta z dzielenia przez ${fmtInt(m)} = ${fmtInt(((dot % m) + m) % m)}`;
  return {
    multiplier: a,
    increment: c,
    modulus: m,
    h,
    bound,
    hit: cover.planes,
    sameResidue: cover.sameResidue,
    drawable: c === 0 && outputShift === 0 && cover.sameResidue && bound <= MAX_DRAWN_PLANES,
    formula,
  };
}

// ───────────────────────────── bateria testów (lekcja 4.19) ─────────────────────────────

export type TestKey = 'rownomiernosc' | 'trojki' | 'serie' | 'odstepy' | 'korelacja' | 'urodziny';

export interface BatteryResult {
  key: TestKey;
  /** Krótka nazwa (z liczbą przedziałów / kratek). */
  name: string;
  /** Angielska nazwa testu (do pierwszego użycia terminu). */
  english: string;
  /** Co ten test wykrywa. */
  detects: string;
  statistic: number;
  /** Wartość statystyki sformatowana. */
  statText: string;
  /** Czego się spodziewać u doskonałego generatora. */
  expectedText: string;
  pValue: number;
  verdict: Verdict;
  /** Wzór słowny z podstawionymi liczbami. */
  formula: string;
  /** Lekcja, która uczy tego testu. */
  lesson: string;
}

/**
 * Sześć testów baterii na `count` liczbach generatora (ułamki u = next() / 2^32), potem odstępy urodzinowe
 * na dalszych liczbach — dokładnie jak randomnessBattery. Werdykty jak w lekcji 4.19 (z „za mało danych”).
 */
export function runBattery(id: GeneratorId, seed: number, count: number = DEFAULT_BATTERY): BatteryResult[] {
  const gen = createGenerator(id, seed);
  return batteryOn(gen, count);
}

export function batteryOn(src: Uint32Source, count: number): BatteryResult[] {
  const raw = new Uint32Array(count);
  for (let i = 0; i < count; i++) raw[i] = src.next() >>> 0;
  const u = new Float64Array(count);
  for (let i = 0; i < count; i++) u[i] = raw[i] / TWO32;

  const uni = chiSquareUniformity(u, UNI_BINS);
  const serial = serialTest(u, 3, CELLS_AXIS);
  const runs = runsTest(u, RUNS_CUT);
  const gap = gapTest(u, GAP_LOWER, GAP_UPPER, GAP_MAX);
  const corr = serialCorrelation(u, 1);
  const bday = birthdaySpacingsTest(src, { years: BDAY_YEARS });

  const perBin = count / UNI_BINS;
  const perCell = serial.tuples / CELLS;
  const bdayMean = BDAY_LAMBDA * BDAY_YEARS;

  // „za mało danych” jak w lekcji 4.19: średnio mniej niż 1 trójka na kratkę / mniej niż 1 najdłuższy odstęp
  const tooFewTriples = Math.floor(count / 3) / CELLS < 1;
  const tooFewGaps = count * GAP_UPPER * GAP_UPPER * (1 - GAP_UPPER) ** (GAP_MAX - 1) < 1;

  const maxDev = (r: { observed: number[]; expected: number[] }): { i: number; o: number; e: number } => {
    let best = 0;
    for (let i = 1; i < r.observed.length; i++) {
      if (Math.abs(r.observed[i] - r.expected[i]) > Math.abs(r.observed[best] - r.expected[best])) best = i;
    }
    return { i: best, o: r.observed[best], e: r.expected[best] };
  };
  const uDev = maxDev(uni);
  const hit = GAP_UPPER - GAP_LOWER;
  const miss = 1 - hit;
  const emptyCells = serial.observed.filter((c) => c === 0).length;

  return [
    {
      key: 'rownomiernosc',
      name: `równomierność (${fmtInt(UNI_BINS)} przedziałów)`,
      english: 'chi-square test',
      detects: 'niektóre wartości wypadają częściej niż inne',
      statistic: uni.statistic,
      statText: fmtFixed(uni.statistic, 1),
      expectedText: `średnio ${fmtInt(uni.df)}`,
      pValue: uni.pValue,
      verdict: verdictOf(uni.pValue),
      formula:
        `oczekiwane w przedziale = liczb / przedziały = ${fmtInt(count)} / ${fmtInt(UNI_BINS)} = ${fmtNum(perBin, 1)}; ` +
        `statystyka = suma po przedziałach (obserwowane − oczekiwane)² / oczekiwane = ${fmtFixed(uni.statistic, 1)} ` +
        `(np. przedział ${uDev.i + 1}: (${fmtInt(uDev.o)} − ${fmtNum(uDev.e, 1)})² / ${fmtNum(uDev.e, 1)} = ${fmtFixed((uDev.o - uDev.e) ** 2 / uDev.e, 2)}); ` +
        `doskonały generator daje średnio przedziały − 1 = ${fmtInt(uni.df)}`,
      lesson: '4.19',
    },
    {
      key: 'trojki',
      name: `trójki w sześcianie (${CELLS_AXIS} × ${CELLS_AXIS} × ${CELLS_AXIS} kratek)`,
      english: 'serial test',
      detects: 'kolejne liczby układają się na płaszczyznach albo w skupiskach',
      statistic: serial.statistic,
      statText: fmtFixed(serial.statistic, 0),
      expectedText: `średnio ${fmtInt(serial.df)}`,
      pValue: serial.pValue,
      verdict: tooFewTriples ? 'za mało danych' : verdictOf(serial.pValue),
      formula:
        `trójki rozłączne = liczb / 3 = ${fmtInt(count)} / 3 = ${fmtInt(serial.tuples)}; ` +
        `oczekiwane w kratce = trójki / kratki = ${fmtInt(serial.tuples)} / ${fmtInt(CELLS)} = ${fmtFixed(perCell, 2)}; ` +
        `statystyka chi-kwadrat = ${fmtFixed(serial.statistic, 0)}, pustych kratek ${fmtInt(emptyCells)}; ` +
        `doskonały generator daje średnio kratki − 1 = ${fmtInt(serial.df)}`,
      lesson: '4.19',
    },
    {
      key: 'serie',
      name: `serie powyżej / poniżej ${fmtNum(RUNS_CUT)}`,
      english: 'runs test',
      detects: 'liczby „sklejają się” albo skaczą na przemian',
      statistic: runs.z,
      statText: Number.isFinite(runs.z) ? fmtFixed(runs.z, 2) : '—',
      expectedText: 'ok. 0 (od −2 do 2)',
      pValue: runs.pValue,
      verdict: verdictOf(runs.pValue),
      formula:
        `oczekiwane serie = 2 × powyżej × poniżej / razem + 1 = 2 × ${fmtInt(runs.above)} × ${fmtInt(runs.below)} / ${fmtInt(runs.above + runs.below)} + 1 = ${fmtFixed(runs.expectedRuns, 1)}; ` +
        `odchylenie w typowych rozrzutach = (serie − oczekiwane) / rozrzut = (${fmtInt(runs.runs)} − ${fmtFixed(runs.expectedRuns, 1)}) / ${fmtFixed(runs.sdRuns, 1)} = ${Number.isFinite(runs.z) ? fmtFixed(runs.z, 2) : '—'}`,
      lesson: '4.19',
    },
    {
      key: 'odstepy',
      name: `odstępy między trafieniami w [${fmtNum(GAP_LOWER)}; ${fmtNum(GAP_UPPER)})`,
      english: 'gap test',
      detects: 'rytm albo zbyt regularne powroty',
      statistic: gap.statistic,
      statText: fmtFixed(gap.statistic, 1),
      expectedText: `średnio ${fmtInt(gap.df)}`,
      pValue: gap.pValue,
      verdict: tooFewGaps ? 'za mało danych' : verdictOf(gap.pValue),
      formula:
        `trafień (odstępów) ${fmtInt(gap.gaps)}; szansa odstępu 0 = ${fmtNum(hit)}, odstępu 1 = ${fmtNum(hit)} × ${fmtNum(miss)} = ${fmtNum(hit * miss, 3)}, odstępu r = ${fmtNum(hit)} × ${fmtNum(miss)}^r; ` +
        `oczekiwane odstępów 0 = ${fmtInt(gap.gaps)} × ${fmtNum(hit)} = ${fmtNum(gap.expected[0], 1)}, obserwowane ${fmtInt(gap.observed[0])}; ` +
        `statystyka chi-kwadrat = ${fmtFixed(gap.statistic, 1)}; doskonały generator daje średnio ${fmtInt(gap.df)}`,
      lesson: '4.19',
    },
    {
      key: 'korelacja',
      name: 'korelacja kolejnych wyników',
      english: 'serial correlation',
      detects: 'następna liczba zależy od poprzedniej',
      statistic: corr.r,
      statText: Number.isFinite(corr.r) ? fmtFixed(corr.r, 4) : '—',
      expectedText: `ok. 0 (±${fmtFixed(2 / Math.sqrt(Math.max(1, corr.pairs)), 4)})`,
      pValue: corr.pValue,
      verdict: verdictOf(corr.pValue),
      formula:
        `korelacja par (liczba n, liczba n + 1) = ${Number.isFinite(corr.r) ? fmtFixed(corr.r, 4) : '—'}; ` +
        `typowy rozrzut = 1 / pierwiastek z liczby par = 1 / √${fmtInt(corr.pairs)} = ${fmtFixed(1 / Math.sqrt(Math.max(1, corr.pairs)), 4)}; ` +
        `z = korelacja × √par = ${Number.isFinite(corr.z) ? fmtFixed(corr.z, 2) : '—'}`,
      lesson: '4.19',
    },
    {
      key: 'urodziny',
      name: `odstępy urodzinowe (${fmtInt(BDAY_YEARS)} lat)`,
      english: 'birthday spacings test',
      detects: 'regularna krata w najstarszych bitach (typowe dla LCG)',
      statistic: bday.totalRepeats,
      statText: fmtInt(bday.totalRepeats),
      expectedText: `średnio ${fmtNum(bdayMean)}`,
      pValue: bday.pValue,
      verdict: verdictOf(bday.pValue),
      formula:
        `średnio powtórzeń na rok = urodziny³ / (4 × dni) = ${fmtInt(BDAY_COUNT)}³ / (4 × ${fmtInt(BDAY_DAYS)}) = ${fmtNum(BDAY_LAMBDA)}; ` +
        `na ${fmtInt(BDAY_YEARS)} lat: ${fmtInt(BDAY_YEARS)} × ${fmtNum(BDAY_LAMBDA)} = ${fmtNum(bdayMean)}; policzone powtórzenia: ${fmtInt(bday.totalRepeats)}`,
      lesson: '4.19',
    },
  ];
}

/** Liczba testów w baterii (długość tablicy z batteryOn; sprawdzane w testach). */
export const BATTERY_SIZE = 6;

export interface BatterySummary {
  /** Ile testów policzono (= rows.length). */
  total: number;
  fails: number;
  suspects: number;
  ok: number;
  tooFew: number;
  /** Werdykt całości: 'porażka' gdy choć jedna porażka, 'podejrzane' gdy choć jeden podejrzany, inaczej 'zgodnie'. */
  overall: 'zgodnie' | 'podejrzane' | 'porażka';
}

export function summarizeBattery(rows: readonly BatteryResult[]): BatterySummary {
  const fails = rows.filter((r) => r.verdict === 'porażka').length;
  const suspects = rows.filter((r) => r.verdict === 'podejrzane').length;
  const tooFew = rows.filter((r) => r.verdict === 'za mało danych').length;
  const ok = rows.length - fails - suspects - tooFew;
  return { total: rows.length, fails, suspects, ok, tooFew, overall: fails > 0 ? 'porażka' : suspects > 0 ? 'podejrzane' : 'zgodnie' };
}

/** Szansa tak dużej niezgodności: zwykła do 0,001, poniżej rząd wielkości (jak w lekcji 4.19). */
export function fmtChance(p: number): string {
  if (!Number.isFinite(p)) return '—';
  if (!(p > 0) || p < FAIL_P) return `< 10^−${Math.round(-Math.log10(FAIL_P))}`;
  if (p >= 0.001) return fmtFixed(p, 3);
  const e = Math.round(Math.log10(p));
  return `ok. 10^${e < 0 ? '−' : ''}${Math.abs(e)}`;
}

/** Słowne wyjaśnienie werdyktu (progi jak w lekcji 4.19). */
export function verdictWords(v: Verdict, p: number): string {
  // Statystyki nie da się policzyć (np. środek kwadratu utknął i wszystkie liczby są jednakowe → dzielenie przez zero).
  if (v !== 'za mało danych' && !Number.isFinite(p)) {
    return 'nie da się policzyć wartości p: wszystkie liczby są jednakowe (generator utknął w jednej wartości) — to samo w sobie jest wadą generatora.';
  }
  switch (v) {
    case 'zgodnie':
      return `zgodnie z doskonałym generatorem: tak duża niezgodność zdarza się mu z szansą ${fmtChance(p)}, czyli zwyczajnie.`;
    case 'podejrzane':
      return `podejrzane: doskonały generator daje tak dużą niezgodność rzadziej niż raz na ${fmtInt(1 / SUSPECT_P)} (szansa ${fmtChance(p)}). To może być pech — powtórz z innym ziarnem.`;
    case 'porażka':
      return `porażka: szansa ${fmtChance(p)} u doskonałego generatora. To nie pech, tylko wada generatora.`;
    default:
      return 'za mało danych: przy tej liczbie wyników kratki albo długie odstępy mają średnio mniej niż 1 obserwację. Zwiększ liczbę wyników.';
  }
}

/** Werdykt całości słownie. */
export function overallWords(s: BatterySummary): string {
  const ofTotal = `z ${fmtInt(s.total)} ${plural(s.total, 'testu', 'testów', 'testów')}`;
  if (s.overall === 'porażka') return `Generator oblał ${fmtInt(s.fails)} ${ofTotal}: jego wada jest widoczna w danych.`;
  if (s.overall === 'podejrzane') return `Brak porażek, ale ${fmtInt(s.suspects)} ${ofTotal} ma wynik podejrzany. Przy ${fmtCountCase(s.total, 'teście', 'testach')} zdarza się to i dobremu generatorowi — sprawdź inne ziarno.`;
  return 'Wszystkie testy zgodne z doskonałym generatorem. To nie dowód, że generator jest dobry — tylko brak wykrytej wady przy tej liczbie wyników.';
}

// ───────────────────────────── lekcje ─────────────────────────────

/** Lekcje części 4 związane z laboratorium i powód odnośnika. */
export const LAB_LESSONS: ReadonlyArray<{ id: string; why: string }> = [
  { id: '4.1', why: 'stan, przepis i ziarno' },
  { id: '4.4', why: 'generator liniowy kongruencyjny i okres' },
  { id: '4.5', why: 'płaszczyzny w sześcianie trójek' },
  { id: '4.6', why: 'słabe niskie bity' },
  { id: '4.7', why: 'bity, przesunięcia i XOR' },
  { id: '4.13', why: 'z bitów na liczbę 0–1' },
  { id: '4.19', why: 'jak się bada generator (bateria testów)' },
  { id: '4.20', why: 'który generator wybrać w praktyce' },
];
