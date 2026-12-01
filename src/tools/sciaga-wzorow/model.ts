/**
 * Ściąga wzorów — czyste obliczenia (bez DOM, bez import.meta): zbieranie wzorów ze ściąg lekcji,
 * grupowanie według części i lekcji (kolejność spisu z registry.ts), wyszukiwanie po nazwie i treści.
 *
 * Spis funkcji:
 *   lessonIdFromPath(path)          — '../../lessons/1.10/sheet.ts' → '1.10'
 *   normalizeText(s)                — małe litery, bez polskich znaków i znaczników, pojedyncze spacje
 *   queryTokens(q)                  — zapytanie → słowa do wyszukania
 *   collectFormulas(sheets, spis)   — ściągi lekcji → części → lekcje → wzory (słowne i w symbolach)
 *   filterFormulas(parts, q)        — tylko pasujące wzory (każde słowo zapytania musi wystąpić)
 *   countFormulas(parts)            — liczba lekcji, wzorów słownych i zapisów symbolami
 *   sheetHash(id)                   — adres zakładki ściągi lekcji
 */
import { richToPlain } from '../../engine/rich';
import type { RichText, Sheet } from '../../engine/types';

/** Minimum potrzebne ze spisu treści (registry.ts) — w testach można podać własne dane. */
export interface CatalogPart {
  id: number;
  title: string;
}
export interface CatalogEntry {
  id: string;
  part: number;
  title: string;
}
export interface Catalog {
  parts: readonly CatalogPart[];
  entries: readonly CatalogEntry[];
}

/** Wzór słowny z ściągi lekcji. */
export interface WordFormula {
  name: string;
  formula: string;
  note?: RichText;
  /** Tekst do wyszukiwania (znormalizowany). */
  search: string;
}

/** Ten sam wzór w symbolach (TeX) z odczytem słownym. */
export interface SymbolFormula {
  tex: string;
  words: string;
  search: string;
}

export interface LessonFormulas {
  id: string;
  part: number;
  title: string;
  words: WordFormula[];
  symbols: SymbolFormula[];
  /** Numer i tytuł lekcji (znormalizowane) — trafienie tutaj pokazuje wszystkie wzory lekcji. */
  search: string;
}

export interface PartFormulas {
  id: number;
  title: string;
  lessons: LessonFormulas[];
}

export interface FormulaCounts {
  lessons: number;
  words: number;
  symbols: number;
}

/** Wyciąga numer lekcji ze ścieżki modułu ściągi; null, gdy ścieżka nie pasuje. */
export function lessonIdFromPath(path: string): string | null {
  const m = /\/lessons\/([^/]+)\/sheet\.ts$/.exec(path.replace(/\\/g, '/'));
  return m ? m[1] : null;
}

/** Polskie litery bez ogonków, żeby „sredni” znajdowało „średnia”. */
const PL_MAP: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };

/** Przykłady w polu wyszukiwania — każdy daje wyniki na prawdziwych ściągach (sprawdza test). */
export const SEARCH_EXAMPLES = ['średnia', 'wariancja', 'wartość p', '8.B3'] as const;

/**
 * Tekst do porównań: małe litery, bez ogonków i akcentów, bez znaczników `*`, `[[`, `|`, pojedyncze spacje.
 * Łączniki i półpauzy → spacje, żeby „p-wartość”, „t-test” czy „Manna–Whitneya” szukały po słowach (kropka w numerze lekcji zostaje).
 */
export function normalizeText(s: string): string {
  return s
    .toLocaleLowerCase('pl')
    .replace(/[ąćęłńóśźż]/g, (ch) => PL_MAP[ch])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[*`[\]|]/g, ' ')
    .replace(/[-‐‑–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Zapytanie → lista słów (bez pustych). */
export function queryTokens(q: string): string[] {
  const n = normalizeText(q);
  return n === '' ? [] : n.split(' ');
}

const matchesAll = (text: string, tokens: readonly string[]): boolean => tokens.every((t) => text.includes(t));

/**
 * Zbiera wzory ze ściąg. Kolejność części i lekcji jak w spisie treści; ściągi spoza spisu
 * trafiają na koniec swojej części (albo do części „Inne”, gdy części nie ma w spisie).
 * Części bez żadnej wczytanej ściągi są pomijane.
 */
export function collectFormulas(sheets: Readonly<Record<string, Sheet>>, catalog: Catalog): PartFormulas[] {
  const order = new Map(catalog.entries.map((e, i) => [e.id, i] as const));
  const byId = new Map(catalog.entries.map((e) => [e.id, e] as const));
  const ids = Object.keys(sheets).sort((a, b) => {
    const ia = order.get(a) ?? Number.POSITIVE_INFINITY;
    const ib = order.get(b) ?? Number.POSITIVE_INFINITY;
    if (ia !== ib) return ia - ib;
    return a.localeCompare(b, 'pl', { numeric: true });
  });

  const partMap = new Map<number, PartFormulas>();
  for (const p of catalog.parts) partMap.set(p.id, { id: p.id, title: p.title, lessons: [] });

  for (const id of ids) {
    const sheet = sheets[id];
    const entry = byId.get(id);
    const partId = entry?.part ?? Number(id.split('.')[0]);
    const part = Number.isFinite(partId) ? partId : -1;
    if (!partMap.has(part)) partMap.set(part, { id: part, title: 'Inne', lessons: [] });
    const title = entry?.title ?? id;
    const words: WordFormula[] = (sheet.words ?? []).map((w) => ({
      name: w.name,
      formula: w.formula,
      note: w.note,
      search: normalizeText([w.name, w.formula, w.note ? richToPlain(w.note) : ''].join(' ')),
    }));
    const symbols: SymbolFormula[] = (sheet.symbols ?? []).map((s) => ({
      tex: s.tex,
      words: s.words,
      search: normalizeText(`${s.words} ${s.tex}`),
    }));
    partMap.get(part)!.lessons.push({ id, part, title, words, symbols, search: normalizeText(`${id} ${title}`) });
  }

  const partOrder = new Map(catalog.parts.map((p, i) => [p.id, i] as const));
  return [...partMap.values()]
    .filter((p) => p.lessons.length > 0)
    .sort((a, b) => (partOrder.get(a.id) ?? Number.POSITIVE_INFINITY) - (partOrder.get(b.id) ?? Number.POSITIVE_INFINITY) || a.id - b.id);
}

/**
 * Zostawia tylko to, co pasuje do zapytania. Każde słowo zapytania musi wystąpić
 * w nazwie, treści lub uwadze wzoru — albo w numerze i tytule lekcji (wtedy zostają wszystkie wzory lekcji).
 * Puste zapytanie nie filtruje.
 */
export function filterFormulas(parts: readonly PartFormulas[], query: string): PartFormulas[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return parts.map((p) => ({ ...p, lessons: [...p.lessons] }));
  const out: PartFormulas[] = [];
  for (const p of parts) {
    const partText = normalizeText(p.title);
    const lessons: LessonFormulas[] = [];
    for (const l of p.lessons) {
      if (matchesAll(`${partText} ${l.search}`, tokens)) {
        lessons.push(l);
        continue;
      }
      // słowo może pasować do lekcji, a reszta do wzoru: „1.4 wariancja”
      const rest = tokens.filter((t) => !l.search.includes(t));
      const words = l.words.filter((w) => matchesAll(w.search, rest));
      const symbols = l.symbols.filter((s) => matchesAll(s.search, rest));
      if (words.length + symbols.length > 0) lessons.push({ ...l, words, symbols });
    }
    if (lessons.length > 0) out.push({ ...p, lessons });
  }
  return out;
}

/** Ile zapisów symbolami ma każda lekcja w pełnych danych (przed filtrowaniem). */
export function symbolCounts(parts: readonly PartFormulas[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of parts) for (const l of p.lessons) m.set(l.id, l.symbols.length);
  return m;
}

export function countFormulas(parts: readonly PartFormulas[]): FormulaCounts {
  let lessons = 0;
  let words = 0;
  let symbols = 0;
  for (const p of parts) {
    for (const l of p.lessons) {
      lessons += 1;
      words += l.words.length;
      symbols += l.symbols.length;
    }
  }
  return { lessons, words, symbols };
}

/** Adres zakładki „Ściąga” lekcji. */
export function sheetHash(id: string): string {
  return `#/lekcja/${id}/sciaga`;
}
