/**
 * Narzędzie „Własne dane” — czyste obliczenia (bez DOM): parser CSV, wybór kolumn, analizy i zdania wyjaśnień.
 *
 * SPIS FUNKCJI
 *   parseCsv             — tekst CSV → tabela (wykrywanie separatora, cudzysłowy, nagłówek, limit wierszy)
 *   detectDelimiter      — średnik, przecinek czy tabulator (spójna liczba pól w pierwszych wierszach)
 *   parseCell            — komórka → liczba / pusta / tekst (przecinek albo kropka dziesiętna, spacje tysięcy)
 *   columnInfo           — dla każdej kolumny: ile liczb, pustych, tekstów (do list wyboru)
 *   numericColumn        — wartości liczbowe kolumny + zliczone braki
 *   groupValues          — wartości liczbowe podzielone według kolumny grup
 *   pairedValues         — pary „przed/po” z dwóch kolumn (wiersze z obiema liczbami)
 *   describeValues       — opis: liczba, średnia, mediana, odchylenie, percentyle
 *   bootstrapStat        — bootstrap przedziału dla średniej albo mediany (z ziarnem)
 *   twoGroupTest         — test permutacyjny dwóch grup + bootstrap przedziału różnicy
 *   pairedAnalysis       — przed/po w parach: odwracanie znaków różnic albo bootstrap różnic
 *   effectiveResamples   — przycięcie liczby powtórzeń przy dużych danych (telefon)
 *   makeFormatter        — liczba miejsc po przecinku dopasowana do skali danych
 *   *Formula, *Sentence  — wzory słowne z podstawionymi liczbami i zdania wniosku
 *
 * Cała losowość z src/stats/rng.ts (ziarno → ten sam wynik). Nic nie opuszcza przeglądarki.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, plural } from '../../engine/format';
import { mean, median, percentileSorted, sd, sortedCopy, sum } from '../../stats/describe';
import { bootstrap, bootstrapInterval, meanCI, resample, sampleMedian, type MeanInterval } from '../../stats/estimate';
import { permutationTest } from '../../stats/permutation';
import { signFlipTest } from '../../stats/htest-one';
import { Rng, streamSeed } from '../../stats/rng';

// ───────────────────────────── stałe ─────────────────────────────

/** Najwięcej wierszy danych (bez nagłówka) — powyżej reszta jest pomijana z komunikatem. */
export const MAX_ROWS = 50_000;
/** Największy plik wczytywany z dysku (bajty). */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Ile wierszy pokazuje podgląd. */
export const PREVIEW_ROWS = 20;
/** Liczby powtórzeń do wyboru (bootstrap i tasowania). */
export const RESAMPLE_CHOICES = [1000, 2000, 5000, 10000] as const;
export const DEFAULT_RESAMPLES = 2000;
export const DEFAULT_SEED = 1;
export const LEVEL = 0.95;
export const ALPHA = 0.05;
/** Budżet obliczeń: liczba powtórzeń × liczba wartości (mediana sortuje, więc liczy się czterokrotnie). */
export const WORK_BUDGET = 20_000_000;
export const MIN_RESAMPLES = 200;

export type Delimiter = ';' | ',' | '\t';
export type Stat = 'mean' | 'median';

export const DELIMITER_NAMES: Record<Delimiter, string> = { ';': 'średnik', ',': 'przecinek', '\t': 'tabulator' };
/** Nazwy statystyk: mianownik, dopełniacz l. poj. i dopełniacz l. mn. („różnica średnich”, „różnica median”). */
export const STAT_NAMES: Record<Stat, { nom: string; gen: string; genPl: string }> = {
  mean: { nom: 'średnia', gen: 'średniej', genPl: 'średnich' },
  median: { nom: 'mediana', gen: 'mediany', genPl: 'median' },
};

// ───────────────────────────── parser CSV ─────────────────────────────

export interface ParsedTable {
  /** Wykryty separator; null — jedna kolumna (nic nie dzielono). */
  delimiter: Delimiter | null;
  headers: string[];
  /** Wiersze danych; każdy ma dokładnie headers.length pól (krótsze dopełnione pustymi). */
  rows: string[][];
  /** Prawda, gdy pierwszy wiersz wyglądał na dane (same liczby) — nazwy kolumn nadane automatycznie. */
  headerFromData: boolean;
  /** Prawda, gdy wierszy było więcej niż MAX_ROWS. */
  truncated: boolean;
  /** Ile wierszy miało inną liczbę pól niż nagłówek (dopełnione albo przycięte). */
  ragged: number;
  /** Ile pustych linii pominięto. */
  blankLines: number;
  /** Prawda, gdy plik kończy się w środku pola w cudzysłowie. */
  unclosedQuote: boolean;
}

interface Tokenized {
  records: string[][];
  blankLines: number;
  unclosedQuote: boolean;
  /** Prawda, gdy przerwano po maxRecords rekordach, a tekst jeszcze się nie skończył. */
  more: boolean;
}

/**
 * Dzieli tekst na rekordy i pola (zasady RFC 4180): pole w cudzysłowie może zawierać separator,
 * znak nowej linii i podwójny cudzysłów zapisany jako "". Puste linie są pomijane (i zliczane).
 */
function tokenize(text: string, delim: Delimiter | null, maxRecords: number): Tokenized {
  const records: string[][] = [];
  let blankLines = 0;
  let field = '';
  let record: string[] = [];
  let inQuotes = false;
  let quotedField = false;
  let i = 0;
  const n = text.length;
  const endRecord = (): boolean => {
    record.push(field);
    if (record.length === 1 && record[0] === '' && !quotedField) blankLines++;
    else records.push(record);
    record = [];
    field = '';
    quotedField = false;
    return records.length >= maxRecords;
  };
  while (i < n) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"' && field.trim() === '') {
      inQuotes = true;
      quotedField = true;
      field = '';
      i++;
    } else if (c === delim) {
      record.push(field);
      field = '';
      quotedField = false;
      i++;
    } else if (c === '\r' || c === '\n') {
      i += c === '\r' && text[i + 1] === '\n' ? 2 : 1;
      if (endRecord()) return { records, blankLines, unclosedQuote: false, more: i < n };
    } else {
      field += c;
      i++;
    }
  }
  if (field !== '' || record.length > 0 || quotedField) endRecord();
  return { records, blankLines, unclosedQuote: inQuotes, more: false };
}

/** Kolejność preferencji przy remisie: tabulator i średnik rzadko pojawiają się w liczbach, przecinek — tak. */
const CANDIDATES: Delimiter[] = ['\t', ';', ','];
const SNIFF_RECORDS = 30;

/** Rekord „1” + „5” podzielony przecinkiem, który razem („1,5”) jest liczbą z przecinkiem dziesiętnym. */
function looksLikeDecimalComma(record: string[]): boolean {
  if (record.length !== 2 || !/^\d+$/.test(record[1].trim())) return false;
  return parseCell(`${record[0]},${record[1]}`).kind === 'number';
}

/**
 * Wykrywa separator: dla każdego kandydata dzieli pierwsze wiersze i sprawdza, czy pierwszy wiersz ma co najmniej
 * 2 pola i czy co najmniej 80% wierszy ma tyle samo pól. Spośród pasujących wygrywa tabulator, potem średnik,
 * potem przecinek (bo przecinek bywa też przecinkiem dziesiętnym). Gdy żaden nie pasuje — ten, który daje
 * najwięcej pól w pierwszym wierszu; gdy wszędzie wychodzi jedno pole — null (jedna kolumna, nic nie dzielimy,
 * więc „1,5” zostaje liczbą z przecinkiem dziesiętnym).
 */
export function detectDelimiter(text: string): Delimiter | null {
  const sample = text.slice(0, 64 * 1024);
  let fallback: Delimiter | null = null;
  let fallbackFields = 1;
  for (const d of CANDIDATES) {
    const { records } = tokenize(sample, d, SNIFF_RECORDS);
    if (records.length === 0) continue;
    // ostatni rekord próbki mógł zostać ucięty w połowie — pomijamy go, jeśli próbka nie obejmuje całego tekstu
    const usable = sample.length < text.length && records.length > 1 ? records.slice(0, -1) : records;
    // Jedna kolumna z przecinkiem dziesiętnym bez nagłówka („1,5\n2,5”): przecinek dałby w każdym wierszu dokładnie
    // 2 pola, które razem są jedną liczbą. Wtedy przecinek nie jest separatorem.
    if (d === ',' && usable.every(looksLikeDecimalComma)) continue;
    const first = usable[0].length;
    if (first >= 2) {
      const same = usable.filter((r) => r.length === first).length;
      if (same >= 0.8 * usable.length) return d;
    }
    if (first > fallbackFields) {
      fallback = d;
      fallbackFields = first;
    }
  }
  return fallback;
}

/** Nazwy kolumn: puste → „kolumna N”, powtórzone → „nazwa (2)”. */
function uniqueHeaders(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((name, i) => {
    const base = name.trim() === '' ? `kolumna ${i + 1}` : name.trim();
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

export interface ParseOptions {
  delimiter?: Delimiter | null;
  maxRows?: number;
}

/**
 * Tekst CSV → tabela. Kroki: 1) zdejmij znacznik BOM, 2) wykryj separator (albo użyj podanego),
 * 3) podziel na rekordy z zasadami cudzysłowów, 4) pierwszy wiersz to nagłówek — chyba że same liczby,
 * 5) wyrównaj długość wierszy do nagłówka, 6) zatrzymaj się na limicie wierszy.
 */
export function parseCsv(input: string, options: ParseOptions = {}): ParsedTable {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const delimiter = options.delimiter === undefined ? detectDelimiter(text) : options.delimiter;
  const maxRows = options.maxRows ?? MAX_ROWS;
  // +2: nagłówek i jeden wiersz ponad limit (żeby wiedzieć, że coś pominięto)
  const tok = tokenize(text, delimiter, maxRows + 2);
  const records = tok.records;
  if (records.length === 0) {
    return { delimiter, headers: [], rows: [], headerFromData: false, truncated: false, ragged: 0, blankLines: tok.blankLines, unclosedQuote: tok.unclosedQuote };
  }
  const first = records[0];
  const nonEmpty = first.filter((f) => f.trim() !== '');
  const headerFromData = nonEmpty.length > 0 && nonEmpty.every((f) => parseCell(f).kind === 'number');
  const width = Math.max(1, first.length);
  const headers = headerFromData ? first.map((_, i) => `kolumna ${i + 1}`) : uniqueHeaders(first);
  let dataRecords = headerFromData ? records : records.slice(1);
  const truncated = dataRecords.length > maxRows || tok.more;
  if (dataRecords.length > maxRows) dataRecords = dataRecords.slice(0, maxRows);
  let ragged = 0;
  const rows = dataRecords.map((r) => {
    if (r.length === width) return r;
    ragged++;
    if (r.length > width) return r.slice(0, width);
    return r.concat(Array<string>(width - r.length).fill(''));
  });
  return { delimiter, headers, rows, headerFromData, truncated, ragged, blankLines: tok.blankLines, unclosedQuote: tok.unclosedQuote };
}

// ───────────────────────────── liczby w komórkach ─────────────────────────────

export type Cell = { kind: 'number'; value: number } | { kind: 'empty' } | { kind: 'text' };

const MISSING = new Set(['', 'na', 'n/a', 'nan', 'null', 'none', 'brak', '-', '—', '–', '?']);
const SPACES = /[\s   ]/g;
const PLAIN = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/**
 * Komórka → liczba, pusta albo tekst.
 *   „1,5” i „1.5” → 1,5;  „1 234,5”, „1.234,5”, „1,234.5” → 1234,5 (ostatni z dwóch znaków to część dziesiętna);
 *   „1.234.567” i „1,234,567” → separatory tysięcy;  „−2” (prawdziwy minus) → −2;  „1e-3” → 0,001;
 *   puste, „NA”, „NaN”, „null”, „brak”, „-” → pusta;  wszystko inne (np. „12 ms”, „30%”, data) → tekst.
 * Uwaga: pojedynczy przecinek zawsze jest dziesiętny („1,234” → 1,234).
 */
export function parseCell(raw: string): Cell {
  let s = raw.replace(SPACES, '');
  if (MISSING.has(s.toLowerCase())) return { kind: 'empty' };
  s = s.replace(/^[−–]/, '-');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    const decimal = lastComma > lastDot ? ',' : '.';
    const thousands = decimal === ',' ? '.' : ',';
    const [intPart, frac, extra] = s.split(decimal);
    if (extra !== undefined || !/^[+-]?\d{1,3}([.,]\d{3})+$/.test(intPart) || intPart.includes(decimal)) return { kind: 'text' };
    s = `${intPart.split(thousands).join('')}.${frac}`;
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? ',' : '.';
    const pieces = s.split(sep).length - 1;
    if (pieces > 1) {
      const re = sep === ',' ? /^[+-]?\d{1,3}(,\d{3})+$/ : /^[+-]?\d{1,3}(\.\d{3})+$/;
      if (!re.test(s)) return { kind: 'text' };
      s = s.split(sep).join('');
    } else if (sep === ',') {
      s = s.replace(',', '.');
    }
  }
  if (!PLAIN.test(s)) return { kind: 'text' };
  const value = Number(s);
  return Number.isFinite(value) ? { kind: 'number', value } : { kind: 'text' };
}

// ───────────────────────────── kolumny ─────────────────────────────

export interface ColumnInfo {
  index: number;
  name: string;
  numbers: number;
  empty: number;
  text: number;
  /** Kolumna nadaje się na liczbową: są liczby i jest ich nie mniej niż tekstów. */
  numeric: boolean;
  /** Liczba różnych niepustych wartości (do kolumny grup); obcięta do GROUP_LIMIT + 1. */
  distinct: number;
}

/** Najwięcej grup, jakie pokazujemy do wyboru. */
export const GROUP_LIMIT = 50;

export function columnInfo(table: ParsedTable): ColumnInfo[] {
  return table.headers.map((name, index) => {
    let numbers = 0;
    let empty = 0;
    let text = 0;
    const distinct = new Set<string>();
    for (const row of table.rows) {
      const cell = parseCell(row[index]);
      if (cell.kind === 'number') numbers++;
      else if (cell.kind === 'empty') empty++;
      else text++;
      const label = row[index].trim();
      if (label !== '' && distinct.size <= GROUP_LIMIT) distinct.add(label);
    }
    return { index, name, numbers, empty, text, numeric: numbers > 0 && numbers >= text, distinct: distinct.size };
  });
}

export interface NumericColumn {
  values: number[];
  /** Numer wiersza danych (od 0) dla każdej wartości. */
  rows: number[];
  empty: number;
  text: number;
  /** Do trzech różnych przykładów nieliczbowych wpisów (przycięte do 30 znaków). */
  textExamples: string[];
}

function clip(s: string, max = 30): string {
  const t = s.trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function numericColumn(table: ParsedTable, col: number): NumericColumn {
  const out: NumericColumn = { values: [], rows: [], empty: 0, text: 0, textExamples: [] };
  table.rows.forEach((row, r) => {
    const cell = parseCell(row[col] ?? '');
    if (cell.kind === 'number') {
      out.values.push(cell.value);
      out.rows.push(r);
    } else if (cell.kind === 'empty') {
      out.empty++;
    } else {
      out.text++;
      const ex = clip(row[col]);
      if (out.textExamples.length < 3 && !out.textExamples.includes(ex)) out.textExamples.push(ex);
    }
  });
  return out;
}

export interface Group {
  label: string;
  values: number[];
}

export interface GroupSplit {
  /** Grupy w kolejności pierwszego pojawienia się. */
  groups: Group[];
  /** Wiersze bez etykiety grupy (pominięte). */
  noLabel: number;
  /** Wiersze z etykietą, ale bez liczby (pominięte). */
  noValue: number;
  /** Prawda, gdy grup było więcej niż GROUP_LIMIT (reszta pominięta). */
  tooMany: boolean;
}

export function groupValues(table: ParsedTable, valueCol: number, groupCol: number): GroupSplit {
  const map = new Map<string, number[]>();
  let noLabel = 0;
  let noValue = 0;
  let tooMany = false;
  for (const row of table.rows) {
    const label = (row[groupCol] ?? '').trim();
    if (label === '') {
      noLabel++;
      continue;
    }
    const cell = parseCell(row[valueCol] ?? '');
    if (cell.kind !== 'number') {
      noValue++;
      continue;
    }
    let list = map.get(label);
    if (!list) {
      if (map.size >= GROUP_LIMIT) {
        tooMany = true;
        continue;
      }
      list = [];
      map.set(label, list);
    }
    list.push(cell.value);
  }
  return { groups: [...map].map(([label, values]) => ({ label, values })), noLabel, noValue, tooMany };
}

export interface Paired {
  before: number[];
  after: number[];
  /** Różnice po − przed. */
  diffs: number[];
  /** Wiersze pominięte, bo brakowało liczby w jednej albo obu kolumnach. */
  incomplete: number;
}

export function pairedValues(table: ParsedTable, beforeCol: number, afterCol: number): Paired {
  const out: Paired = { before: [], after: [], diffs: [], incomplete: 0 };
  for (const row of table.rows) {
    const a = parseCell(row[beforeCol] ?? '');
    const b = parseCell(row[afterCol] ?? '');
    if (a.kind !== 'number' || b.kind !== 'number') {
      out.incomplete++;
      continue;
    }
    out.before.push(a.value);
    out.after.push(b.value);
    out.diffs.push(b.value - a.value);
  }
  return out;
}

// ───────────────────────────── formatowanie ─────────────────────────────

export type Fmt = (x: number) => string;

/**
 * Liczba miejsc po przecinku dopasowana do skali danych: około trzech cyfr znaczących rozrzutu
 * (odchylenie 12 → 2 miejsca, 0,03 → 4 miejsca, 1 500 → 0). Bez rozrzutu — według wielkości wartości.
 */
export function decimalsFor(values: readonly number[]): number {
  let scale = values.length > 1 ? sd(values) : NaN;
  if (!(scale > 0)) scale = Math.abs(values.length ? mean(values) : 0);
  if (!(scale > 0) || !Number.isFinite(scale)) return 2;
  return Math.max(0, Math.min(8, 2 - Math.floor(Math.log10(scale))));
}

export function makeFormatter(values: readonly number[]): Fmt {
  const d = decimalsFor(values);
  return (x) => fmtNum(x, d);
}

// ───────────────────────────── opis ─────────────────────────────

export interface Description {
  n: number;
  sum: number;
  mean: number;
  median: number;
  /** Odchylenie standardowe z dzieleniem przez n − 1 (NaN dla n < 2). */
  sd: number;
  /** Suma kwadratów odchyleń od średniej. */
  ss: number;
  min: number;
  max: number;
  p5: number;
  p25: number;
  p75: number;
  p95: number;
  iqr: number;
  sorted: Float64Array;
}

export function describeValues(values: readonly number[]): Description {
  const sorted = sortedCopy(values);
  const m = mean(values);
  let ss = 0;
  for (const v of values) ss += (v - m) * (v - m);
  const p25 = percentileSorted(sorted, 25);
  const p75 = percentileSorted(sorted, 75);
  return {
    n: values.length,
    sum: sum(values),
    mean: m,
    median: median(values),
    sd: sd(values),
    ss,
    min: sorted[0] ?? NaN,
    max: sorted[sorted.length - 1] ?? NaN,
    p5: percentileSorted(sorted, 5),
    p25,
    p75,
    p95: percentileSorted(sorted, 95),
    iqr: p75 - p25,
    sorted,
  };
}

/** średnia = suma / liczba = 123,4 / 10 = 12,34 */
export function meanFormula(d: Description, f: Fmt): string {
  return `średnia = suma / liczba = ${f(d.sum)} / ${fmtInt(d.n)} = ${f(d.mean)}`;
}

/** Mediana: środkowa wartość szeregu rosnącego (przy parzystej liczbie — średnia dwóch środkowych). */
export function medianFormula(d: Description, f: Fmt): string {
  const n = d.n;
  if (n === 0) return 'mediana — brak danych';
  if (n % 2 === 1) {
    const k = (n + 1) / 2;
    return `mediana = wartość środkowa po posortowaniu = wartość nr ${fmtInt(k)} z ${fmtInt(n)} = ${f(d.median)}`;
  }
  const k = n / 2;
  return `mediana = (wartość nr ${fmtInt(k)} + wartość nr ${fmtInt(k + 1)}) / 2 = (${f(d.sorted[k - 1])} + ${f(d.sorted[k])}) / 2 = ${f(d.median)}`;
}

/** odchylenie = pierwiastek z (suma kwadratów odchyleń / (liczba − 1)) z podstawionymi liczbami. */
export function sdFormula(d: Description, f: Fmt): string {
  if (d.n < 2) return 'odchylenie — potrzeba co najmniej dwóch wartości';
  const v = d.ss / (d.n - 1);
  return `odchylenie = pierwiastek z (suma kwadratów odchyleń od średniej / (liczba − 1)) = pierwiastek z (${fmtNum(d.ss, 4)} / ${fmtInt(d.n - 1)}) = pierwiastek z ${fmtNum(v, 4)} = ${f(d.sd)}`;
}

/**
 * Percentyl jak w numpy (interpolacja liniowa): pozycja = 1 + p/100 × (liczba − 1) w szeregu rosnącym;
 * gdy wypada między wartościami, bierzemy odpowiednią część drogi od niższej do wyższej.
 */
export function percentileFormula(d: Description, p: number, f: Fmt): string {
  const n = d.n;
  if (n === 0) return `percentyl ${fmtInt(p)} — brak danych`;
  const pos = 1 + (p / 100) * (n - 1);
  const lo = Math.floor(pos);
  const frac = pos - lo;
  const value = percentileSorted(d.sorted, p);
  const head = `p${fmtInt(p)} = wartość na pozycji 1 + ${fmtNum(p / 100)} × (${fmtInt(n)} − 1) = ${fmtNum(pos, 2)} w szeregu rosnącym`;
  if (frac < 1e-9 || lo >= n) return `${head} = ${f(value)}`;
  const a = d.sorted[lo - 1];
  const b = d.sorted[lo];
  return `${head}: ${f(a)} + ${fmtNum(frac, 2)} × (${f(b)} − ${f(a)}) = ${f(value)}`;
}

export function iqrFormula(d: Description, f: Fmt): string {
  return `rozstęp międzykwartylowy = p75 − p25 = ${f(d.p75)} − ${f(d.p25)} = ${f(d.iqr)}`;
}

/** Krótkie wyjaśnienie opisu: gdzie środek, jak szeroko, czy ogon ciągnie średnią. */
export function describeSentence(d: Description, f: Fmt): string {
  if (d.n === 0) return 'Brak liczb w tej kolumnie.';
  const parts = [`Połowa wartości leży poniżej ${f(d.median)} (mediana), a środkowe 50% mieści się między ${f(d.p25)} a ${f(d.p75)}.`];
  if (d.n >= 2 && d.sd > 0) {
    const gap = (d.mean - d.median) / d.sd;
    if (gap > 0.2) parts.push(`Średnia (${f(d.mean)}) jest wyraźnie wyżej niż mediana: kilka dużych wartości ciągnie ją w górę (prawy ogon).`);
    else if (gap < -0.2) parts.push(`Średnia (${f(d.mean)}) jest wyraźnie niżej niż mediana: kilka małych wartości ciągnie ją w dół (lewy ogon).`);
    else parts.push(`Średnia (${f(d.mean)}) jest blisko mediany, więc ogony nie przeważają w żadną stronę.`);
  }
  return parts.join(' ');
}

// ───────────────────────────── powtórzenia i losowanie ─────────────────────────────

/**
 * Ile powtórzeń policzymy naprawdę: najwyżej tyle, żeby powtórzenia × wartości (× 4 dla mediany) zmieściły się
 * w budżecie — telefon nie może zastygnąć na minutę. Nigdy mniej niż MIN_RESAMPLES.
 */
export function effectiveResamples(requested: number, n: number, stat: Stat): number {
  const cost = Math.max(1, n) * (stat === 'median' ? 4 : 1);
  return Math.max(MIN_RESAMPLES, Math.min(requested, Math.floor(WORK_BUDGET / cost)));
}

/**
 * Uczciwa uwaga o przyciętej liczbie powtórzeń: co z tego wynika dla wartości p i granic przedziału.
 * null, gdy liczymy tyle, ile wybrano.
 */
export function resamplesWords(requested: number, used: number): string | null {
  if (used >= requested) return null;
  return (
    `Dużo danych: zamiast ${fmtInt(requested)} policzono ${fmtInt(used)} powtórzeń, żeby telefon nie zastygł. ` +
    `Skutki: najmniejsza możliwa wartość p = 1 / (liczba powtórzeń + 1) = 1 / ${fmtInt(used + 1)} = ${fmtP(1 / (used + 1))}, ` +
    'a granice przedziału mogą się nieco przesunąć przy innym ziarnie. Wniosek blisko progu sprawdź na innym ziarnie albo na mniejszym wycinku danych.'
  );
}

/** Osobny strumień losowania dla każdej analizy: zmiana jednej nie przesuwa losów drugiej. */
export const STREAM = { bootstrap: 1, permutation: 2, diffBootstrap: 3, signFlip: 4, pairedBootstrap: 5 } as const;

export function rngFor(seed: number, stream: number): Rng {
  return new Rng(streamSeed(seed, stream));
}

function statFn(stat: Stat): (s: Float64Array) => number {
  return stat === 'mean' ? mean : sampleMedian;
}

export interface AnalysisOptions {
  seed: number;
  resamples: number;
  level?: number;
}

// ───────────────────────────── bootstrap ─────────────────────────────

export interface BootstrapSummary {
  stat: Stat;
  estimate: number;
  lower: number;
  upper: number;
  level: number;
  standardError: number;
  resamples: number;
  distribution: Float64Array;
  /** Dla średniej: klasyczny przedział t (do porównania). */
  tInterval?: MeanInterval;
}

export function bootstrapStat(values: readonly number[], stat: Stat, opts: AnalysisOptions): BootstrapSummary {
  const level = opts.level ?? LEVEL;
  const r = bootstrap(values, statFn(stat), { rng: rngFor(opts.seed, STREAM.bootstrap), resamples: opts.resamples, level });
  return {
    stat,
    estimate: r.estimate,
    lower: r.lower,
    upper: r.upper,
    level,
    standardError: r.standardError,
    resamples: opts.resamples,
    distribution: r.distribution,
    tInterval: stat === 'mean' && values.length >= 2 ? meanCI(values, level) : undefined,
  };
}

/** Słowny algorytm i wzór przedziału percentylowego z podstawionymi liczbami. */
export function bootstrapFormula(b: BootstrapSummary, n: number, f: Fmt): string[] {
  const lowP = ((1 - b.level) / 2) * 100;
  const highP = 100 - lowP;
  return [
    `${fmtInt(b.resamples)} razy: wylosuj ze zwracaniem ${fmtInt(n)} ${plural(n, 'wartość', 'wartości', 'wartości')} z danych i policz ${STAT_NAMES[b.stat].nom === 'średnia' ? 'średnią' : 'medianę'}`,
    `przedział = od percentyla ${fmtNum(lowP, 1)} do percentyla ${fmtNum(highP, 1)} wyników z losowań = od ${f(b.lower)} do ${f(b.upper)}`,
    `błąd standardowy z bootstrapu = odchylenie ${fmtInt(b.resamples)} wyników = ${f(b.standardError)}`,
  ];
}

/** Zdanie wniosku o przedziale — bez „na pewno” i bez „prawda leży tu z szansą 95%”. */
export function ciSentence(what: string, lower: number, upper: number, level: number, f: Fmt): string {
  const pct = fmtPct(level);
  return `Przedział ufności ${pct} dla ${what}: od ${f(lower)} do ${f(upper)}. Tak to czytamy: metoda daje przedziały, które w około ${pct} powtórzonych badań obejmują prawdziwą wartość; ten jeden przedział albo ją obejmuje, albo nie. Wartości w przedziale są zgodne z danymi, poza nim — słabo zgodne.`;
}

// ───────────────────────────── dwie grupy ─────────────────────────────

export interface TwoGroupSummary {
  stat: Stat;
  labelA: string;
  labelB: string;
  nA: number;
  nB: number;
  statA: number;
  statB: number;
  /** Różnica = miara(B) − miara(A). */
  observed: number;
  extreme: number;
  resamples: number;
  pValue: number;
  diffs: Float64Array;
  /** Bootstrap przedziału różnicy (każda grupa losowana osobno). */
  ci: { lower: number; upper: number; level: number };
}

/**
 * Test permutacyjny (różnica B − A; dwustronnie: |różnica z tasowania| ≥ |zaobserwowana|) z permutation.ts
 * i przedział różnicy z bootstrapu: w każdym powtórzeniu losujemy ze zwracaniem osobno z A i z B.
 */
export function twoGroupTest(a: Group, b: Group, stat: Stat, opts: AnalysisOptions): TwoGroupSummary {
  const level = opts.level ?? LEVEL;
  const perm = permutationTest(a.values, b.values, { rng: rngFor(opts.seed, STREAM.permutation), resamples: opts.resamples, statistic: stat });
  const fn = statFn(stat);
  const rng = rngFor(opts.seed, STREAM.diffBootstrap);
  const wa = new Float64Array(a.values.length);
  const wb = new Float64Array(b.values.length);
  const dist = new Float64Array(opts.resamples);
  for (let r = 0; r < opts.resamples; r++) dist[r] = fn(resample(b.values, rng, wb)) - fn(resample(a.values, rng, wa));
  const ci = { ...bootstrapInterval(dist, perm.observed, level, 'percentile'), level };
  const statA = fn(Float64Array.from(a.values));
  const statB = fn(Float64Array.from(b.values));
  return {
    stat,
    labelA: a.label,
    labelB: b.label,
    nA: a.values.length,
    nB: b.values.length,
    statA,
    statB,
    observed: perm.observed,
    extreme: perm.extreme,
    resamples: perm.resamples,
    pValue: perm.pValue,
    diffs: perm.diffs,
    ci,
  };
}

export function differenceFormula(t: TwoGroupSummary, f: Fmt): string {
  const name = STAT_NAMES[t.stat].nom;
  return `różnica = ${name}(${t.labelB}) − ${name}(${t.labelA}) = ${f(t.statB)} − ${f(t.statA)} = ${fmtSignedWith(t.observed, f)}`;
}

/** wartość p = (liczba co najmniej tak skrajnych + 1) / (liczba powtórzeń + 1) z podstawionymi liczbami. */
export function pValueFormula(extreme: number, resamples: number, what: string): string {
  const p = (extreme + 1) / (resamples + 1);
  return `wartość p = (liczba ${what} co najmniej tak skrajnych + 1) / (liczba ${what} + 1) = (${fmtInt(extreme)} + 1) / (${fmtInt(resamples)} + 1) = ${fmtInt(extreme + 1)} / ${fmtInt(resamples + 1)} = ${fmtP(p)}`;
}

/** Liczba ze znakiem w formacie danych („+1,25”, „−0,3”). */
export function fmtSignedWith(x: number, f: Fmt): string {
  const body = f(x);
  return x > 0 && /[1-9]/.test(body) ? `+${body}` : body;
}

/**
 * Zdanie o wartości p zgodne z lekcją 7.1: co mówi (jak często sam przypadek daje taki wynik),
 * czego nie mówi (to nie szansa, że efektu nie ma), i co znaczy wynik powyżej progu.
 */
export function pSentence(pValue: number, nullWorld: string, observedText: string, extreme: number, resamples: number, what: string): string {
  const head = `Gdyby ${nullWorld}, wynik co najmniej tak daleki od zera jak zaobserwowany (${observedText}) wyszedł w ${fmtInt(extreme)} z ${fmtInt(resamples)} ${what}; wartość p (p-value) = ${fmtP(pValue)}.`;
  const verdict =
    pValue < ALPHA
      ? `To mniej niż zwyczajowy próg ${fmtNum(ALPHA)}: sam przypadek rzadko daje taki wynik, więc mówi się „istotny statystycznie” (statistically significant).`
      : `To nie mniej niż zwyczajowy próg ${fmtNum(ALPHA)}: sam przypadek mógłby dać taki wynik. To brak dowodu na różnicę, a nie dowód, że jej nie ma.`;
  return `${head} ${verdict} Wartość p to nie jest szansa, że różnicy nie ma, i nie mówi, jak duża jest zmiana — to pokazuje przedział.`;
}

// ───────────────────────────── przed/po w parach ─────────────────────────────

export type PairedMethod = 'sign-flip' | 'bootstrap';

export interface PairedSummary {
  stat: Stat;
  method: PairedMethod;
  n: number;
  /** Miara różnic po − przed. */
  observed: number;
  meanBefore: number;
  meanAfter: number;
  /** Odwracanie znaków: wynik testu. */
  test?: { pValue: number; extreme: number; resamples: number; distribution: Float64Array };
  /** Bootstrap różnic: przedział. */
  boot?: BootstrapSummary;
}

export function pairedAnalysis(p: Paired, stat: Stat, method: PairedMethod, opts: AnalysisOptions): PairedSummary {
  const base = {
    stat,
    method,
    n: p.diffs.length,
    observed: statFn(stat)(Float64Array.from(p.diffs)),
    meanBefore: mean(p.before),
    meanAfter: mean(p.after),
  };
  if (method === 'sign-flip') {
    const r = signFlipTest(p.diffs, { rng: rngFor(opts.seed, STREAM.signFlip), resamples: opts.resamples, statistic: stat, exact: false });
    const det = r.details as { distribution: Float64Array; extreme: number };
    return { ...base, test: { pValue: r.pValue, extreme: det.extreme, resamples: det.distribution.length, distribution: det.distribution } };
  }
  const level = opts.level ?? LEVEL;
  const r = bootstrap(p.diffs, statFn(stat), { rng: rngFor(opts.seed, STREAM.pairedBootstrap), resamples: opts.resamples, level });
  return {
    ...base,
    boot: { stat, estimate: r.estimate, lower: r.lower, upper: r.upper, level, standardError: r.standardError, resamples: opts.resamples, distribution: r.distribution },
  };
}

/** Wzór różnicy w parach: miara z (po − przed) w każdym wierszu. */
export function pairedFormula(s: PairedSummary, p: Paired, f: Fmt): string {
  const name = STAT_NAMES[s.stat].nom;
  const k = Math.min(2, p.diffs.length);
  const examples = p.diffs
    .slice(0, k)
    .map((d, i) => `${f(p.after[i])} − ${f(p.before[i])} = ${fmtSignedWith(d, f)}`)
    .join('; ');
  const more = p.diffs.length > k ? '; …' : '';
  return `różnica w wierszu = po − przed (${examples}${more}); ${name} ${fmtInt(s.n)} ${plural(s.n, 'różnicy', 'różnic', 'różnic')} = ${fmtSignedWith(s.observed, f)}`;
}

export function signFlipSteps(s: PairedSummary): string[] {
  const t = s.test!;
  return [
    `${fmtInt(t.resamples)} razy: każdej różnicy losowo odwróć znak (rzut monetą) i policz ${s.stat === 'mean' ? 'średnią' : 'medianę'} różnic`,
    pValueFormula(t.extreme, t.resamples, 'losowań'),
  ];
}

// ───────────────────────────── wykres ─────────────────────────────

export interface Bins {
  lo: number;
  hi: number;
  counts: number[];
}

/** Liczebności w równych koszykach; zakres obejmuje też podane punkty (np. zaobserwowaną różnicę i zero). */
export function binValues(values: ArrayLike<number>, bins: number, include: readonly number[] = []): Bins {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (values[i] < lo) lo = values[i];
    if (values[i] > hi) hi = values[i];
  }
  for (const v of include) {
    if (Number.isFinite(v)) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  if (!Number.isFinite(lo)) return { lo: 0, hi: 1, counts: Array<number>(bins).fill(0) };
  if (hi === lo) {
    lo -= 0.5;
    hi += 0.5;
  }
  const counts = Array<number>(bins).fill(0);
  const w = (hi - lo) / bins;
  for (let i = 0; i < values.length; i++) counts[Math.min(bins - 1, Math.floor((values[i] - lo) / w))]++;
  return { lo, hi, counts };
}

// ───────────────────────────── przykład ─────────────────────────────

/**
 * Przykładowy CSV ze Stacji (średnik, przecinek dziesiętny — jak eksport z polskiego Excela):
 * sesja; wersja (A/B); czas klatki przed i po aktualizacji sterownika. Liczby z generatora z ziarnem.
 */
export function exampleCsv(seed: number, rows = 40): string {
  const rng = rngFor(seed, 9);
  const lines = ['sesja;wersja;czas_klatki_ms;czas_klatki_po_ms'];
  for (let i = 0; i < rows; i++) {
    const version = i % 2 === 0 ? 'A' : 'B';
    const base = 16 + Math.exp(rng.normal(0.6, 0.5)) + (version === 'B' ? -0.8 : 0);
    const after = base - 0.6 + rng.normal(0, 0.9);
    const cell = (x: number): string => fmtFixed(x, 2).replace('−', '-');
    // co dziesiąta sesja bez pomiaru „po” — żeby było widać zliczanie braków
    lines.push(`S${String(i + 1).padStart(3, '0')};${version};${cell(base)};${i % 10 === 9 ? '' : cell(after)}`);
  }
  return lines.join('\n');
}

