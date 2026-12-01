/**
 * Kalkulator liczebności — czyste obliczenia i teksty wyników (bez DOM).
 *
 * Tryby: średnia, odsetek, percentyl, rzadkie zdarzenie, różnica dwóch grup (liczebność albo najmniejszy wykrywalny efekt).
 * Rachunki biorą gotowe funkcje z src/stats/sampling.ts (5.20), htest-plan.ts (7.7) i prob.ts (2.6);
 * symulacje sprawdzające — z sampling.ts, z ziarnem (src/stats/rng.ts).
 * Wartości startowe pól pochodzą ze świata Stacji (stałe lekcji 5.20 i 7.7).
 *
 * Zasada kompendium: przedział ufności to zdanie o METODZIE („w około 95% powtórzeń trafia”), nie o jednej próbie.
 */
import { fmtCount, fmtInt, fmtNum, plural } from '../../engine/format';
import { minimumDetectableProportion, sampleSizeTTest } from '../../stats/htest-plan';
import { probAtLeastOnce } from '../../stats/prob';
import { Rng, streamSeed } from '../../stats/rng';
import {
  powerTwoMeans,
  powerTwoProportions,
  ruleOfThree,
  sampleSizeMean,
  sampleSizePercentile,
  sampleSizeProportion,
  sampleSizeToSeeEvent,
  sampleSizeTwoMeans,
  sampleSizeTwoProportions,
  simulateMeanMargin,
  simulatePercentileMargin,
  simulatePowerTwoMeans,
  simulatePowerTwoProportions,
  simulateProportionMargin,
  simulateRareEvent,
} from '../../stats/sampling';
import { normalQuantile } from '../../stats/dist';
import { ARENA_SD, CRASH, DIFF, HANG, LOAD_E, LOAD_SD, TARGET } from '../../lessons/5.20/model';
import { PER_DAY, WEEK } from '../../lessons/7.7/model';

// ───────────────────────────── stałe ─────────────────────────────

export type Mode = 'srednia' | 'odsetek' | 'percentyl' | 'rzadkie' | 'roznica';
export const MODES: readonly Mode[] = ['srednia', 'odsetek', 'percentyl', 'rzadkie', 'roznica'];

export const DEFAULT_SEED = 2026;
export const SIM_COUNTS: readonly number[] = [200, 1000, 5000];
export const DEFAULT_SIMS = 1000;
/** Najmniej powtórzeń, przy których symulacja ma jeszcze sens. */
export const MIN_SIMS = 100;
/** Górna granica pracy symulacji (losowanych liczb), żeby telefon nie zamarzł. */
export const MAX_WORK = 20_000_000;

const LEVEL_OPTIONS = [
  { value: '0.9', label: '90%' },
  { value: '0.95', label: '95%' },
  { value: '0.99', label: '99%' },
];
const ALPHA_OPTIONS = [
  { value: '0.01', label: '1%' },
  { value: '0.05', label: '5%' },
  { value: '0.1', label: '10%' },
];
const POWER_OPTIONS = [
  { value: '0.8', label: '80%' },
  { value: '0.9', label: '90%' },
  { value: '0.95', label: '95%' },
];
const SEE_OPTIONS = [
  { value: '0.9', label: '90%' },
  { value: '0.95', label: '95% (reguła trzech)' },
  { value: '0.99', label: '99%' },
];

// ───────────────────────────── pola ─────────────────────────────

/**
 * Rodzaj pola: 'num' — liczba dodatnia; 'pct' — procent (wpis „15”, „15%” albo ułamek „30/10000”);
 * 'int' — liczba całkowita; 'select' — wybór z listy (wartość liczbowa w napisie).
 */
export type FieldKind = 'num' | 'pct' | 'int' | 'select';

export interface FieldSpec {
  key: string;
  label: string;
  hint: string;
  kind: FieldKind;
  def: string;
  options?: ReadonlyArray<{ value: string; label: string }>;
  /** Pole widoczne tylko, gdy wszystkie podane pola wyboru mają te wartości. */
  showIf?: Readonly<Record<string, string>>;
}

export interface LessonRef {
  id: string;
  why: string;
}

export interface ModeSpec {
  id: Mode;
  title: string;
  question: string;
  fields: readonly FieldSpec[];
  lessons: readonly LessonRef[];
}

/** Liczba do pola tekstowego: przecinek dziesiętny, bez spacji tysięcy (łatwiej poprawiać na telefonie). */
export function inputText(x: number, digits = 4): string {
  return fmtNum(x, digits).replace(/\s/g, '');
}

const pctDef = (x: number): string => inputText(x * 100, 4);

export const SPECS: Readonly<Record<Mode, ModeSpec>> = {
  srednia: {
    id: 'srednia',
    title: 'Średnia',
    question: 'Ile sesji, żeby średnia (np. czasu ładowania strefy) była znana z dokładnością ± margines?',
    fields: [
      { key: 'sd', label: 'Odchylenie standardowe (standard deviation)', hint: 'Rozrzut pojedynczych sesji, np. czasu ładowania w sekundach — z pilota albo z danych z zeszłego tygodnia.', kind: 'num', def: inputText(LOAD_SD) },
      { key: 'margin', label: 'Margines błędu (margin of error)', hint: 'Ile średnia z próby może się mylić w jedną stronę — w tej samej jednostce co odchylenie.', kind: 'num', def: inputText(LOAD_E) },
      { key: 'level', label: 'Poziom ufności (confidence level)', hint: 'W jakiej części powtórzeń metoda ma trafić w margines.', kind: 'select', def: '0.95', options: LEVEL_OPTIONS },
    ],
    lessons: [
      { id: '5.20', why: 'skąd ten wzór i prawo pierwiastka' },
      { id: '6.2', why: 'błąd standardowy średniej' },
      { id: '6.5', why: 'co znaczy „95%” — zdanie o metodzie' },
      { id: '6.3', why: 'kiedy średnie nie układają się w dzwon' },
      { id: '5.8', why: 'gdy losujesz użytkowników, a liczysz sesje' },
    ],
  },
  odsetek: {
    id: 'odsetek',
    title: 'Odsetek',
    question: 'Ile sesji, żeby odsetek (np. awarii) był znany z dokładnością ± tyle punktów procentowych?',
    fields: [
      { key: 'p', label: 'Spodziewany odsetek (%)', hint: 'Np. odsetek sesji z awarią z zeszłego tygodnia. Nie wiesz? Wpisz 50 — to najgorszy przypadek.', kind: 'pct', def: pctDef(CRASH) },
      { key: 'margin', label: 'Margines błędu (punkty procentowe)', hint: 'Np. 0,5 znaczy: odsetek z próby ma się mylić najwyżej o pół punktu procentowego.', kind: 'pct', def: pctDef(TARGET) },
      { key: 'level', label: 'Poziom ufności (confidence level)', hint: 'W jakiej części powtórzeń metoda ma trafić w margines.', kind: 'select', def: '0.95', options: LEVEL_OPTIONS },
    ],
    lessons: [
      { id: '5.20', why: 'kalkulator i frakcja próbkowania' },
      { id: '6.2', why: 'błąd standardowy odsetka' },
      { id: '6.6', why: 'przedział Wilsona przy rzadkich zdarzeniach' },
      { id: '5.3', why: 'poprawka, gdy losujesz sporą część całości' },
      { id: '6.5', why: 'co znaczy „95%” — zdanie o metodzie' },
    ],
  },
  percentyl: {
    id: 'percentyl',
    title: 'Percentyl',
    question: 'Ile sesji, żeby percentyl (np. p95 czasu klatki) z próby leżał blisko prawdziwego?',
    fields: [
      { key: 'q', label: 'Który percentyl (%)', hint: 'Np. 95 dla p95, 99 dla p99, 50 dla mediany.', kind: 'pct', def: '95' },
      { key: 'margin', label: 'Dokładność (punkty percentyla)', hint: 'Np. 0,5: p95 z próby ma leżeć między prawdziwym p94,5 a p95,5.', kind: 'pct', def: '0,5' },
      { key: 'level', label: 'Poziom ufności (confidence level)', hint: 'W jakiej części powtórzeń metoda ma trafić w ten pas.', kind: 'select', def: '0.95', options: LEVEL_OPTIONS },
    ],
    lessons: [
      { id: '1.2', why: 'czym jest percentyl' },
      { id: '6.7', why: 'przedział dla percentyla z pozycji w szeregu' },
      { id: '5.20', why: 'dlaczego p99 wymaga wielokrotnie więcej' },
      { id: '6.14', why: 'percentyl a przedział tolerancji' },
    ],
  },
  rzadkie: {
    id: 'rzadkie',
    title: 'Rzadkie zdarzenie',
    question: 'Ile sesji, żeby zobaczyć co najmniej jedno rzadkie zdarzenie (np. zawieszenie klienta)?',
    fields: [
      { key: 'p', label: 'Szansa zdarzenia w jednej sesji (%)', hint: 'Np. 0,3 albo ułamek 30/10000 (30 zawieszeń na 10 000 sesji).', kind: 'pct', def: pctDef(HANG) },
      { key: 'see', label: 'Z jaką szansą chcesz je zobaczyć', hint: 'Przy 95% działa reguła trzech: około 3 / szansa.', kind: 'select', def: '0.95', options: SEE_OPTIONS },
    ],
    lessons: [
      { id: '2.6', why: 'szansa „co najmniej raz”' },
      { id: '5.10', why: 'reguła trzech i próbkowanie rzadkich zdarzeń' },
      { id: '5.20', why: 'rzadkie zdarzenie w kalkulatorze' },
    ],
  },
  roznica: {
    id: 'roznica',
    title: 'Różnica dwóch grup',
    question: 'Ile sesji w każdej grupie (np. przed i po wdrożeniu), żeby test wykrył różnicę — albo jaką różnicę wykryje się przy danej liczbie sesji?',
    fields: [
      { key: 'kind', label: 'Co porównujesz', hint: 'Średnie (np. czas klatki) albo odsetki (np. awarii).', kind: 'select', def: '0', options: [{ value: '0', label: 'średnie' }, { value: '1', label: 'odsetki' }] },
      { key: 'goal', label: 'Czego szukasz', hint: 'Liczebność dla danej różnicy albo najmniejszy wykrywalny efekt (minimum detectable effect) dla danej liczebności.', kind: 'select', def: '0', options: [{ value: '0', label: 'ile sesji w grupie' }, { value: '1', label: 'najmniejszy wykrywalny efekt' }] },
      { key: 'sd', label: 'Odchylenie standardowe (standard deviation)', hint: 'Rozrzut pojedynczych sesji w grupie, np. czasu klatki w ms.', kind: 'num', def: inputText(ARENA_SD), showIf: { kind: '0' } },
      { key: 'diff', label: 'Różnica do wykrycia', hint: 'Najmniejsza różnica średnich, która ma znaczenie w praktyce — w tej samej jednostce co odchylenie.', kind: 'num', def: inputText(DIFF), showIf: { kind: '0', goal: '0' } },
      { key: 'pA', label: 'Odsetek w grupie A (%)', hint: 'Np. obecny odsetek awarii.', kind: 'pct', def: pctDef(CRASH), showIf: { kind: '1' } },
      { key: 'pB', label: 'Odsetek w grupie B (%)', hint: 'Odsetek, który chcesz umieć odróżnić od A.', kind: 'pct', def: pctDef(CRASH - 0.02), showIf: { kind: '1', goal: '0' } },
      { key: 'n', label: 'Sesji w każdej grupie', hint: 'Np. tyle, ile zbierzesz w tydzień.', kind: 'int', def: String(PER_DAY * WEEK), showIf: { goal: '1' } },
      { key: 'alpha', label: 'Istotność (significance level, α)', hint: 'Dopuszczalna częstość fałszywych alarmów, gdy różnicy nie ma. Test dwustronny.', kind: 'select', def: '0.05', options: ALPHA_OPTIONS },
      { key: 'power', label: 'Moc (power)', hint: 'Jak często test ma wykryć różnicę, gdy ona naprawdę jest.', kind: 'select', def: '0.8', options: POWER_OPTIONS },
    ],
    lessons: [
      { id: '7.3', why: 'dwa rodzaje błędów i moc' },
      { id: '7.7', why: 'planowanie: moc, liczebność, najmniejszy wykrywalny efekt' },
      { id: '7.5', why: 'wielkość efektu (d Cohena)' },
      { id: '7.4', why: 'jednostronnie czy dwustronnie' },
      { id: '7.10', why: 'dlaczego nie zatrzymywać testu przy pierwszym p < 0,05' },
      { id: '14.18', why: 'eksperyment A/B od początku do końca' },
    ],
  },
};

/** Czy pole jest widoczne przy obecnych wartościach pól wyboru. */
export function fieldVisible(f: FieldSpec, raw: Readonly<Record<string, string>>): boolean {
  if (!f.showIf) return true;
  return Object.entries(f.showIf).every(([k, v]) => (raw[k] ?? defaultOf(k)) === v);
}

function defaultOf(key: string): string | undefined {
  for (const m of MODES) for (const f of SPECS[m].fields) if (f.key === key) return f.def;
  return undefined;
}

export function defaultRaw(mode: Mode): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of SPECS[mode].fields) out[f.key] = f.def;
  return out;
}

// ───────────────────────────── odczyt pól ─────────────────────────────

/**
 * Procent z pola: „15” i „15%” → 0,15; ułamek z ukośnikiem „30/10000” → 0,003 (już jako ułamek).
 * Przecinek i kropka dziesiętna, spacje tysięcy dozwolone. Zwraca null, gdy wpisu nie da się odczytać.
 */
export function parsePercent(text: string): number | null {
  const t = text.trim();
  if (t.includes('/')) return parseLoose(t, true);
  return parseLoose(t.replace(/%$/, ''), false);
}

/** Odczyt liczby: przecinek albo kropka, spacje (także twarde) jako separator tysięcy; opcjonalnie ułamek a/b. */
export function parseLoose(text: string, allowFraction = false): number | null {
  const s = text.replace(/[\s  ]/g, '').replace(',', '.').replace(/−/g, '-');
  if (s === '') return null;
  if (allowFraction && s.includes('/')) {
    const parts = s.split('/');
    if (parts.length !== 2) return null;
    const a = parseLoose(parts[0]);
    const b = parseLoose(parts[1]);
    if (a === null || b === null || b === 0) return null;
    return a / b;
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/** Ziarno: liczba całkowita nieujemna, do 15 cyfr. */
export function parseSeed(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,15}$/.test(t)) return null;
  return Number(t);
}

export type Values = Record<string, number>;
export type ReadResult = { ok: true; v: Values } | { ok: false; key: string; error: string };

function fail(key: string, error: string): ReadResult {
  return { ok: false, key, error };
}

/** Odczyt i sprawdzenie widocznych pól trybu. Procenty zwracane jako ułamki (15% → 0,15). */
export function readInputs(mode: Mode, raw: Readonly<Record<string, string>>): ReadResult {
  const v: Values = {};
  for (const f of SPECS[mode].fields) {
    if (!fieldVisible(f, raw)) continue;
    const text = raw[f.key] ?? f.def;
    let x: number | null;
    if (f.kind === 'select') x = parseLoose(text);
    else if (f.kind === 'pct') {
      const p = parsePercent(text);
      x = p === null ? null : text.includes('/') ? p : p / 100;
    } else x = parseLoose(text);
    if (x === null) return fail(f.key, `Pole „${f.label}”: wpisz liczbę (przecinek albo kropka).`);
    if (f.kind === 'int') {
      if (!Number.isInteger(x) || x < 2) return fail(f.key, `Pole „${f.label}”: wpisz liczbę całkowitą, co najmniej 2.`);
      if (x > 1e8) return fail(f.key, `Pole „${f.label}”: najwyżej ${fmtInt(1e8)}.`);
    } else if (f.kind === 'num') {
      if (!(x > 0)) return fail(f.key, `Pole „${f.label}”: liczba musi być większa od zera.`);
    } else if (f.kind === 'pct') {
      if (!(x > 0 && x < 1)) return fail(f.key, `Pole „${f.label}”: wartość musi leżeć między 0 a 100%.`);
    }
    v[f.key] = x;
  }
  // zależności między polami
  if (mode === 'percentyl' && !(v.margin < Math.min(v.q, 1 - v.q))) {
    const room = Math.min(v.q, 1 - v.q) * 100;
    return fail('margin', `Dokładność musi być mniejsza niż odległość percentyla od 0 i od 100 (tu najwyżej ${fmtNum(room, 3)} ${plural(Number(room.toFixed(3)), 'punkt', 'punkty', 'punktów', 'punktu')}).`);
  }
  if (mode === 'odsetek' && !(v.margin < 0.5)) return fail('margin', 'Margines musi być mniejszy niż 50 punktów procentowych.');
  if (mode === 'roznica' && v.kind === 1 && v.goal === 0 && v.pA === v.pB) return fail('pB', 'Odsetki w grupach A i B muszą się różnić.');
  return { ok: true, v };
}

// ───────────────────────────── formatowanie ─────────────────────────────

/** Liczba z `sig` cyframi znaczącymi (do 10 miejsc po przecinku): 0,0030045 → „0,003005”, 704,26 → „704,3”. */
export function fmtSig(x: number, sig = 4): string {
  if (!Number.isFinite(x) || x === 0) return fmtNum(x);
  const digits = Math.min(10, Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(x)))));
  return fmtNum(x, digits);
}

/** Ułamek jako procent bez zbędnych zer: 0,1515 → „15,15%”. */
export function pct(x: number, digits = 2): string {
  return `${fmtNum(x * 100, digits)}%`;
}

/** Punkty procentowe z odmianą: 0,005 → „0,5 punktu procentowego”, 0,02 → „2 punkty procentowe”. */
export function points(x: number): string {
  const v = Number(fmtNum(x * 100, 3).replace(/\s/g, '').replace(',', '.'));
  return `${fmtNum(x * 100, 3)} ${plural(v, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')}`;
}

const zText = (z: number): string => fmtNum(z, 3);
const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Po „potrzeba” zawsze dopełniacz: „potrzeba 2 sesji”, „potrzeba 1 sesji”. */
const needed = (n: number): string => `${fmtInt(n)} sesji`;
const sessionsGen = (n: number): string => `${fmtInt(n)} ${plural(n, 'sesji', 'sesjach', 'sesjach')}`;

// ───────────────────────────── rachunek ─────────────────────────────

export type SimKind = 'pokrycie' | 'moc' | 'zobaczenie';

export interface Calc {
  mode: Mode;
  /** Wynik zaokrąglony w górę (dla trybu wykrywalnego efektu — podana liczebność). */
  n: number;
  /** Wartość przed zaokrągleniem. */
  exact: number;
  /** Jedno zdanie z wynikiem. */
  headline: string;
  /** Wzór słowny ogólny. */
  wordFormula: string;
  /** Ten sam wzór z podstawionymi liczbami i wynikiem. */
  substituted: string;
  /** Krótkie wyjaśnienia (jedno zdanie każde). */
  notes: string[];
  /** Zdanie „co obiecuje ta liczba” — o metodzie, nie o jednej próbie. */
  promise: string;
  /** Co sprawdza symulacja i jaki jest cel. */
  simKind: SimKind;
  simTarget: number;
  /** Parametry symulacji (liczebność na grupę i wartości do losowania). */
  sim: { n: number; [k: string]: number };
}

/** Rachunek dla trybu. Zakłada poprawne wartości z readInputs. */
export function calculate(mode: Mode, v: Values): Calc {
  switch (mode) {
    case 'srednia':
      return calcMean(v);
    case 'odsetek':
      return calcProportion(v);
    case 'percentyl':
      return calcPercentile(v);
    case 'rzadkie':
      return calcRare(v);
    case 'roznica':
      if (v.kind === 0) return v.goal === 0 ? calcTwoMeans(v) : calcMdeMeans(v);
      return v.goal === 0 ? calcTwoProportions(v) : calcMdeProportions(v);
  }
}

const zOf = (level: number): number => normalQuantile((1 + level) / 2);

function zNote(z: number, level: number): string {
  return `z = ${zText(z)}: tyle błędów standardowych w każdą stronę obejmuje ${pct(level, 1)} wyników z dzwonu (przy 95% z ≈ 2 — stąd „2 błędy standardowe” w lekcji 5.20).`;
}

function calcMean(v: Values): Calc {
  const { sd, margin, level } = v;
  const r = sampleSizeMean(sd, margin, level);
  const z = zOf(level);
  return {
    mode: 'srednia',
    n: r.n,
    exact: r.exact,
    headline: `Potrzeba ${needed(r.n)}.`,
    wordFormula: 'liczebność = (z × odchylenie / margines)²',
    substituted: `liczebność = (${zText(z)} × ${fmtSig(sd)} / ${fmtSig(margin)})² = ${fmtNum(r.exact, 2)} → w górę ${fmtInt(r.n)}`,
    notes: [
      zNote(z, level),
      'Margines dwa razy mniejszy → sesji cztery razy więcej: liczebność rośnie z kwadratem dokładności (prawo pierwiastka).',
      'Założenie: sesje losowane niezależnie z dużej populacji. Gdy losujesz użytkowników, a liczysz sesje, pomnóż wynik przez efekt schematu (design effect).',
    ],
    promise: `Co obiecuje ta liczba: gdyby wiele razy zebrać ${sessions(r.n)} i policzyć średnią, w około ${pct(level, 1)} powtórzeń wypadnie ona nie dalej niż ±${fmtSig(margin)} od prawdziwej. To zdanie o metodzie, a nie o jednej konkretnej próbie.`,
    simKind: 'pokrycie',
    simTarget: level,
    sim: { n: r.n, sd, margin },
  };
}

function calcProportion(v: Values): Calc {
  const { p, margin, level } = v;
  const r = sampleSizeProportion(p, margin, level);
  const z = zOf(level);
  const notes = [
    zNote(z, level),
    'Nie znasz odsetka? Wstaw 50% — iloczyn odsetek × (1 − odsetek) jest wtedy największy, więc wynik jest bezpieczny.',
    'Margines dwa razy mniejszy → sesji cztery razy więcej.',
  ];
  if (r.n * Math.min(p, 1 - p) < 10) {
    notes.push(`Uwaga: spodziewasz się tylko około ${fmtNum(r.n * Math.min(p, 1 - p), 1)} zdarzeń w próbie — przybliżenie dzwonem jest tu słabe; przedział Wilsona (Wilson interval) radzi sobie lepiej.`);
  }
  return {
    mode: 'odsetek',
    n: r.n,
    exact: r.exact,
    headline: `Potrzeba ${needed(r.n)}.`,
    wordFormula: 'liczebność = z² × odsetek × (1 − odsetek) / margines²',
    substituted: `liczebność = ${zText(z)}² × ${fmtSig(p)} × ${fmtSig(1 - p)} / ${fmtSig(margin)}² = ${fmtNum(r.exact, 2)} → w górę ${fmtInt(r.n)}`,
    notes,
    promise: `Co obiecuje ta liczba: gdyby wiele razy zebrać ${sessions(r.n)}, w około ${pct(level, 1)} powtórzeń odsetek z próby wypadnie nie dalej niż ${points(margin)} od prawdziwego. To zdanie o metodzie, nie o jednej próbie.`,
    simKind: 'pokrycie',
    simTarget: level,
    sim: { n: r.n, p, margin },
  };
}

/**
 * Najmniejsza liczebność, przy której przedział z pozycji w szeregu ma obie granice (lekcja 6.7):
 * ln(ogon) / ln(większy z udziałów: poniżej albo powyżej). Nad medianą wiąże granica górna (udział poniżej),
 * pod medianą — dolna (udział powyżej): dla p10 przy 95% to ln(0,025) / ln(0,9) = 35,01 → 36.
 */
export function minNBothBounds(q: number, level: number): { raw: number; n: number } {
  const tail = (1 - level) / 2;
  const raw = Math.log(tail) / Math.log(Math.max(q, 1 - q));
  return { raw, n: Math.ceil(raw - 1e-9) };
}

function calcPercentile(v: Values): Calc {
  const { q, margin, level } = v;
  const r = sampleSizePercentile(q, margin, level);
  const z = zOf(level);
  const name = `p${fmtNum(q * 100, 3)}`;
  const tail = (1 - level) / 2;
  const mn = minNBothBounds(q, level);
  const bigger = Math.max(q, 1 - q);
  const others = [0.5, 0.9, 0.95, 0.99]
    .filter((o) => Math.abs(o - q) > 1e-9 && margin < Math.min(o, 1 - o))
    .map((o) => `p${fmtNum(o * 100)} — ${fmtInt(sampleSizePercentile(o, margin, level).n)}`);
  const notes = [
    zNote(z, level),
    `Dokładność liczymy w punktach percentyla: ${name} z próby ma leżeć między prawdziwym p${fmtNum((q - margin) * 100, 3)} a p${fmtNum((q + margin) * 100, 3)}. Ile to milisekund, zależy od kształtu rozkładu przy tym percentylu.`,
    `Żeby przedział z pozycji w szeregu miał obie granice, potrzeba co najmniej ln(ogon) / ln(większy z udziałów: poniżej albo powyżej) = ln(${fmtSig(tail)}) / ln(${fmtSig(bigger)}) = ${fmtNum(mn.raw, 2)} → ${needed(mn.n)}.`,
  ];
  if (others.length) notes.push(`Ta sama dokładność ±${fmtNum(margin * 100, 3)} punktu dla innych percentyli: ${others.join(', ')} sesji.`);
  return {
    mode: 'percentyl',
    n: r.n,
    exact: r.exact,
    headline: `Potrzeba ${needed(r.n)}.`,
    wordFormula: 'liczebność = z² × udział poniżej × (1 − udział poniżej) / dokładność²',
    substituted: `liczebność = ${zText(z)}² × ${fmtSig(q)} × ${fmtSig(1 - q)} / ${fmtSig(margin)}² = ${fmtNum(r.exact, 2)} → w górę ${fmtInt(r.n)}`,
    notes,
    promise: `Co obiecuje ta liczba: gdyby wiele razy zebrać ${sessions(r.n)}, w około ${pct(level, 1)} powtórzeń ${name} z próby trafi w pas ±${fmtNum(margin * 100, 3)} punktu wokół prawdziwego. To zdanie o metodzie, nie o jednej próbie.`,
    simKind: 'pokrycie',
    simTarget: level,
    sim: { n: r.n, q, margin },
  };
}

function calcRare(v: Values): Calc {
  const { p, see } = v;
  const r = sampleSizeToSeeEvent(p, see);
  const lnSee = Math.log1p(-see);
  const lnP = Math.log1p(-p);
  const numerator = -lnSee;
  const r3 = ruleOfThree(r.n, see);
  const atLeast = probAtLeastOnce(p, r.n);
  const ruleNote =
    Math.abs(see - 0.95) < 1e-9
      ? `Reguła trzech (rule of three): w przybliżeniu 3 / szansa = 3 / ${fmtSig(p)} = ${fmtNum(3 / p, 1)} — prawie to samo.`
      : `Przybliżenie jak w regule trzech: licznik = −ln(1 − ${fmtSig(see)}) = ${fmtSig(numerator, 4)}, więc około ${fmtSig(numerator, 4)} / ${fmtSig(p)} = ${fmtNum(numerator / p, 1)} (dla 95% licznik to prawie 3).`;
  return {
    mode: 'rzadkie',
    n: r.n,
    exact: r.exact,
    headline: `Potrzeba ${needed(r.n)} (zdarzenie raz na około ${fmtInt(1 / p)}).`,
    wordFormula: 'liczebność = ln(1 − szansa zobaczenia) / ln(1 − szansa zdarzenia)',
    substituted: `liczebność = ln(1 − ${fmtSig(see)}) / ln(1 − ${fmtSig(p)}) = ${fmtSig(lnSee)} / ${fmtSig(lnP)} = ${fmtNum(r.exact, 2)} → w górę ${fmtInt(r.n)}`,
    notes: [
      `Skąd: szansa, że ani razu = (1 − szansa)^liczebność; szukamy liczebności, przy której to spada do ${pct(1 - see, 1)}.`,
      ruleNote,
      `Średnio zobaczysz liczebność × szansa = ${fmtInt(r.n)} × ${fmtSig(p)} = ${fmtNum(r.n * p, 2)} ${plural(Number((r.n * p).toFixed(2)), 'zdarzenie', 'zdarzenia', 'zdarzeń', 'zdarzenia')} — ale w ${pct(1 - atLeast, 1)} takich prób ani jednego.`,
      `W drugą stronę: jeśli w ${sessionsGen(r.n)} nie zobaczysz ani jednego, jednostronna górna granica przedziału ufności ${pct(see, 1)} (jak w regule trzech) wynosi ${fmtSig(numerator, 4)} / ${fmtInt(r.n)} = ${pct(r3.approximate, 3)}. Metoda daje granicę, która w około ${pct(see, 1)} powtórzeń nie zaniża prawdziwej szansy. Zero zdarzeń nie znaczy, że szansa wynosi zero.`,
    ],
    promise: `Co obiecuje ta liczba: gdyby wiele razy obejrzeć ${sessions(r.n)}, w około ${pct(atLeast, 1)} powtórzeń pojawi się co najmniej jedno zdarzenie (wzór „1 − (1 − szansa)^liczebność”).`,
    simKind: 'zobaczenie',
    simTarget: atLeast,
    sim: { n: r.n, p },
  };
}

function powerNotes(alpha: number, power: number): string[] {
  const za = normalQuantile(1 - alpha / 2);
  const zp = normalQuantile(power);
  const k = 2 * (za + zp) ** 2;
  return [
    `z istotności = ${zText(za)} (dwustronnie, ${pct(alpha, 1)} fałszywych alarmów), z mocy = ${zText(zp)} (moc ${pct(power, 1)}).`,
    `Stała przed (odchylenie / różnica)²: 2 × (${zText(za)} + ${zText(zp)})² = ${fmtNum(k, 1)}${Math.abs(alpha - 0.05) < 1e-9 && Math.abs(power - 0.8) < 1e-9 ? ' — stąd „16” z lekcji 5.20' : ''}.`,
  ];
}

function calcTwoMeans(v: Values): Calc {
  const { sd, diff, alpha, power } = v;
  const r = sampleSizeTwoMeans(sd, diff, alpha, power);
  const za = normalQuantile(1 - alpha / 2);
  const zp = normalQuantile(power);
  const d = diff / sd;
  const nt = sampleSizeTTest({ effect: d, power, alpha, design: 'two-sample' });
  return {
    mode: 'roznica',
    n: r.n,
    exact: r.exact,
    headline: `Potrzeba ${needed(r.n)} w każdej grupie (razem ${fmtInt(2 * r.n)}).`,
    wordFormula: 'na grupę = 2 × (z istotności + z mocy)² × odchylenie² / różnica²',
    substituted: `na grupę = 2 × (${zText(za)} + ${zText(zp)})² × ${fmtSig(sd)}² / ${fmtSig(diff)}² = ${fmtNum(r.exact, 2)} → w górę ${fmtInt(r.n)}`,
    notes: [
      ...powerNotes(alpha, power),
      `Wielkość efektu: d Cohena (Cohen's d) = różnica / odchylenie = ${fmtSig(diff)} / ${fmtSig(sd)} = ${fmtSig(d, 3)}.`,
      `Dokładniej, z rozkładem t (test t dla dwóch grup): ${sessions(nt)} na grupę${nt === r.n ? ' — tyle samo' : ''}.`,
      'Różnica dwa razy mniejsza → sesji cztery razy więcej.',
    ],
    promise: `Co obiecuje ta liczba: gdyby różnica naprawdę wynosiła ${fmtSig(diff)}, w około ${pct(power, 1)} takich eksperymentów test da p < ${fmtNum(alpha)}. Gdy różnicy nie ma, fałszywy alarm zdarzy się w około ${pct(alpha, 1)} eksperymentów.`,
    simKind: 'moc',
    simTarget: powerTwoMeans(r.n, sd, diff, alpha),
    sim: { n: r.n, sd, diff, alpha },
  };
}

/** Najmniejszy wykrywalny efekt dla średnich: (z istotności + z mocy) × odchylenie × √(2 / n). */
export function mdeMeans(sd: number, n: number, alpha: number, power: number): number {
  return (normalQuantile(1 - alpha / 2) + normalQuantile(power)) * sd * Math.sqrt(2 / n);
}

function calcMdeMeans(v: Values): Calc {
  const { sd, n, alpha, power } = v;
  const za = normalQuantile(1 - alpha / 2);
  const zp = normalQuantile(power);
  const mde = mdeMeans(sd, n, alpha, power);
  return {
    mode: 'roznica',
    n,
    exact: mde,
    headline: `Przy ${sessionsGen(n)} w grupie test wykryje (z mocą ${pct(power, 1)}) różnicę średnich od ${fmtSig(mde, 3)} wzwyż.`,
    wordFormula: 'najmniejszy wykrywalny efekt = (z istotności + z mocy) × odchylenie × √(2 / sesji w grupie)',
    substituted: `najmniejszy wykrywalny efekt = (${zText(za)} + ${zText(zp)}) × ${fmtSig(sd)} × √(2 / ${fmtInt(n)}) = ${fmtSig(mde, 4)}`,
    notes: [
      ...powerNotes(alpha, power).slice(0, 1),
      `To ${fmtSig(mde / sd, 3)} odchylenia (d Cohena).`,
      'Mniejsze różnice też mogą wyjść istotne, ale rzadziej niż w zadanej części eksperymentów.',
      'Cztery razy więcej sesji → dwa razy mniejszy wykrywalny efekt.',
    ],
    promise: `Co obiecuje ta liczba: gdyby różnica naprawdę wynosiła ${fmtSig(mde, 3)}, w około ${pct(power, 1)} eksperymentów po ${sessionsGen(n)} na grupę test da p < ${fmtNum(alpha)}.`,
    simKind: 'moc',
    simTarget: powerTwoMeans(n, sd, mde, alpha),
    sim: { n, sd, diff: mde, alpha },
  };
}

function calcTwoProportions(v: Values): Calc {
  const { pA, pB, alpha, power } = v;
  const r = sampleSizeTwoProportions(pA, pB, alpha, power);
  const za = normalQuantile(1 - alpha / 2);
  const zp = normalQuantile(power);
  const avg = (pA + pB) / 2;
  return {
    mode: 'roznica',
    n: r.n,
    exact: r.exact,
    headline: `Potrzeba ${needed(r.n)} w każdej grupie (razem ${fmtInt(2 * r.n)}).`,
    wordFormula:
      'na grupę = (z istotności × √(2 × średni odsetek × (1 − średni odsetek)) + z mocy × √(odsetek A × (1 − odsetek A) + odsetek B × (1 − odsetek B)))² / (odsetek A − odsetek B)²',
    substituted:
      `średni odsetek = (${fmtSig(pA)} + ${fmtSig(pB)}) / 2 = ${fmtSig(avg)}; ` +
      `na grupę = (${zText(za)} × √(2 × ${fmtSig(avg)} × ${fmtSig(1 - avg)}) + ${zText(zp)} × √(${fmtSig(pA)} × ${fmtSig(1 - pA)} + ${fmtSig(pB)} × ${fmtSig(1 - pB)}))² / (${fmtSig(pA)} − ${fmtSig(pB)})² = ${fmtNum(r.exact, 2)} → w górę ${fmtInt(r.n)}`,
    notes: [
      ...powerNotes(alpha, power).slice(0, 1),
      `Różnica: ${points(Math.abs(pA - pB))} (z ${pct(pA)} na ${pct(pB)}).`,
      'Różnica dwa razy mniejsza → sesji mniej więcej cztery razy więcej.',
    ],
    promise: `Co obiecuje ta liczba: gdyby odsetki naprawdę wynosiły ${pct(pA)} i ${pct(pB)}, w około ${pct(power, 1)} takich eksperymentów test da p < ${fmtNum(alpha)}.`,
    simKind: 'moc',
    simTarget: powerTwoProportions(r.n, pA, pB, alpha),
    sim: { n: r.n, pA, pB, alpha },
  };
}

function calcMdeProportions(v: Values): Calc {
  const { pA, n, alpha, power } = v;
  const za = normalQuantile(1 - alpha / 2);
  const zp = normalQuantile(power);
  const pB = minimumDetectableProportion({ pA, n, power, alpha });
  const approx = (za + zp) * Math.sqrt((2 * pA * (1 - pA)) / n);
  if (!Number.isFinite(pB)) {
    return {
      mode: 'roznica',
      n,
      exact: NaN,
      headline: `Przy ${sessionsGen(n)} w grupie nawet odsetek 100% w grupie B nie da mocy ${pct(power, 1)}.`,
      wordFormula: 'różnica ≈ (z istotności + z mocy) × √(2 × odsetek A × (1 − odsetek A) / sesji w grupie)',
      substituted: `różnica ≈ (${zText(za)} + ${zText(zp)}) × √(2 × ${fmtSig(pA)} × ${fmtSig(1 - pA)} / ${fmtInt(n)}) = ${fmtSig(approx)}`,
      notes: ['Zwiększ liczbę sesji w grupie.'],
      promise: '',
      simKind: 'moc',
      simTarget: NaN,
      sim: { n, pA, pB: NaN, alpha },
    };
  }
  return {
    mode: 'roznica',
    n,
    exact: pB - pA,
    headline: `Przy ${sessionsGen(n)} w grupie test wykryje (z mocą ${pct(power, 1)}) wzrost odsetka z ${pct(pA)} do ${pct(pB)} lub więcej — różnicę ${points(pB - pA)}.`,
    wordFormula: 'w przybliżeniu: różnica ≈ (z istotności + z mocy) × √(2 × odsetek A × (1 − odsetek A) / sesji w grupie)',
    substituted: `różnica ≈ (${zText(za)} + ${zText(zp)}) × √(2 × ${fmtSig(pA)} × ${fmtSig(1 - pA)} / ${fmtInt(n)}) = ${fmtSig(approx)}; dokładniej (z wzoru mocy, połowieniem przedziału): odsetek B = ${fmtSig(pB)}, różnica ${fmtSig(pB - pA)}`,
    notes: [
      ...powerNotes(alpha, power).slice(0, 1),
      'Przybliżenie bierze rozrzut grupy A dla obu grup; dokładny wynik uwzględnia, że w B rozrzut jest inny.',
      'Spadek odsetka (w dół od A) wymaga podobnej, nieco innej różnicy — rozrzut odsetka zależy od jego wartości.',
    ],
    promise: `Co obiecuje ta liczba: gdyby odsetek w B naprawdę wynosił ${pct(pB)}, w około ${pct(power, 1)} eksperymentów po ${sessionsGen(n)} na grupę test da p < ${fmtNum(alpha)}.`,
    simKind: 'moc',
    simTarget: powerTwoProportions(n, pA, pB, alpha),
    sim: { n, pA, pB, alpha },
  };
}

// ───────────────────────────── symulacja ─────────────────────────────

/** Ile losowanych liczb kosztuje jedno powtórzenie (symulacje dwumianowe są tanie). */
export function workPerTrial(c: Calc): number {
  if (c.mode === 'srednia') return c.sim.n;
  if (c.mode === 'roznica' && 'sd' in c.sim) return 2 * c.sim.n;
  return 50;
}

export interface SimPlan {
  trials: number;
  /** Czy liczbę powtórzeń zmniejszono, żeby nie przeciążyć telefonu. */
  reduced: boolean;
  /** Czy symulacja jest za duża nawet przy najmniejszej liczbie powtórzeń. */
  blocked: boolean;
}

export function simPlan(c: Calc, requested: number): SimPlan {
  if (!Number.isFinite(c.simTarget)) return { trials: 0, reduced: false, blocked: true };
  const per = workPerTrial(c);
  const fit = Math.floor(MAX_WORK / per);
  if (fit >= requested) return { trials: requested, reduced: false, blocked: false };
  if (fit < MIN_SIMS) return { trials: 0, reduced: false, blocked: true };
  return { trials: fit, reduced: true, blocked: false };
}

export interface SimOutcome {
  trials: number;
  hits: number;
  share: number;
  /** Błąd symulacji (Monte Carlo) dla celu: √(cel × (1 − cel) / powtórzenia). */
  se: number;
  target: number;
  verdict: 'zgodne' | 'wyzej' | 'nizej';
  text: string;
  verdictText: string;
}

const MODE_STREAM: Readonly<Record<Mode, number>> = { srednia: 1, odsetek: 2, percentyl: 3, rzadkie: 4, roznica: 5 };

/** Symulacja sprawdzająca: `trials` powtórzeń z ziarnem `seed`; zwraca osiągnięte pokrycie, szansę zobaczenia albo moc. */
export function simulate(c: Calc, seed: number, trials: number): SimOutcome {
  const rng = new Rng(streamSeed(seed, MODE_STREAM[c.mode]));
  const s = c.sim;
  let share: number;
  if (c.mode === 'srednia') share = simulateMeanMargin(s.sd, s.margin, s.n, trials, rng).share;
  else if (c.mode === 'odsetek') share = simulateProportionMargin(s.p, s.margin, s.n, trials, rng).share;
  else if (c.mode === 'percentyl') share = simulatePercentileMargin(s.q, s.margin, s.n, trials, rng).share;
  else if (c.mode === 'rzadkie') share = simulateRareEvent(s.p, s.n, trials, rng).seenAtLeastOnce.share;
  else if ('sd' in s) share = simulatePowerTwoMeans(s.n, s.sd, s.diff, s.alpha, trials, rng).share;
  else share = simulatePowerTwoProportions(s.n, s.pA, s.pB, s.alpha, trials, rng).share;
  const hits = Math.round(share * trials);
  const target = c.simTarget;
  const se = Math.sqrt((target * (1 - target)) / trials);
  const verdict = Math.abs(share - target) <= 2 * se + 1e-12 ? 'zgodne' : share > target ? 'wyzej' : 'nizej';
  return { trials, hits, share, se, target, verdict, text: simText(c, hits, trials, share, target), verdictText: verdictText(verdict, se, c.simKind) };
}

function simText(c: Calc, hits: number, trials: number, share: number, target: number): string {
  const s = c.sim;
  const of = `W ${fmtInt(hits)} z ${fmtInt(trials)} powtórzeń (${pct(share, 1)})`;
  const goal = `Rachunek obiecuje ${pct(target, 1)}.`;
  switch (c.mode) {
    case 'srednia':
      return `${of} średnia z ${fmtInt(s.n)} sesji wypadła nie dalej niż ±${fmtSig(s.margin)} od prawdziwej (dane z dzwonu o odchyleniu ${fmtSig(s.sd)}). ${goal}`;
    case 'odsetek':
      return `${of} odsetek z ${fmtInt(s.n)} sesji wypadł nie dalej niż ${points(s.margin)} od prawdziwego ${pct(s.p)}. ${goal}`;
    case 'percentyl':
      return `${of} percentyl z ${fmtInt(s.n)} sesji trafił w pas ±${fmtNum(s.margin * 100, 3)} punktu wokół prawdziwego. ${goal}`;
    case 'rzadkie':
      return `${of} wśród ${fmtInt(s.n)} sesji pojawiło się co najmniej jedno zdarzenie. Wzór „1 − (1 − szansa)^liczebność” daje ${pct(target, 1)}.`;
    case 'roznica':
      return `${of} test wykrył różnicę (p < ${fmtNum(s.alpha)}) przy ${fmtInt(s.n)} sesjach w grupie — to moc z symulacji. Wzór mocy daje ${pct(target, 1)}.`;
  }
}

function verdictText(v: 'zgodne' | 'wyzej' | 'nizej', se: number, kind: SimKind): string {
  const what = kind === 'moc' ? 'moc' : kind === 'zobaczenie' ? 'szansa zobaczenia' : 'pokrycie';
  if (v === 'zgodne') return `Zgodnie z rachunkiem: różnica mieści się w błędzie symulacji (±${fmtNum(2 * se * 100, 1)} punktu). Zmień ziarno — wynik symulacji trochę się zmieni, rachunek nie.`;
  if (v === 'wyzej') return `Osiągnięta ${what} jest wyższa niż w rachunku — wynik ma zapas (zaokrąglenie w górę, liczby całkowite albo ostrożne przybliżenie).`;
  return `Osiągnięta ${what} jest niższa niż w rachunku — przybliżenie dzwonem jest tu za optymistyczne (mała próba, skrajny odsetek albo percentyl). Weź więcej sesji albo dokładniejszą metodę.`;
}
