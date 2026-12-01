/**
 * SITO USTEREK LEKCJI — samo wyłapuje typowe usterki (docs/PISANIE-LEKCJI.md), żeby recenzent partii lekcji
 * nie musiał czytać źródeł. Każda usterka: rodzaj, pewność („pewne” / „do oceny”), miejsce i cytat.
 * Lista reguł z podziałem na pewne i do oceny: tests/tools/README.md.
 *
 * Wejście: przebiegi z lessonDump.walkLesson (ziarno domyślne + dwa inne), surowe źródła lekcji, słownik.
 * Sito nigdy nie rzuca: wyjątek w regule staje się usterką „wyjątek”.
 */
import { DEFAULT_SEED, defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richTerms, richToPlain, termId } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask, isGradable } from '../../src/engine/tasks';
import type { FormulaTerm, GlossaryEntry, Lesson, PredictTask, Task } from '../../src/engine/types';
import { validateLesson, validateScene } from '../../src/engine/validate';
import { checkBackAndForth, checkDeterminism } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { errText, formulaParts, walkLesson, type Entry, type Walk } from './lessonDump';
import { predictRevealPosition } from '../../src/engine/stepsModel';

export type Severity = 'pewne' | 'do oceny';
export interface Finding {
  rule: string;
  sev: Severity;
  where: string;
  message: string;
  quote?: string;
}
export interface LintInput {
  lesson: Lesson;
  /** walks[0] — pełny przebieg na ziarnie domyślnym, dalsze — pełne przebiegi na innych ziarnach. */
  walks: Walk[];
  /** Surowe źródła plików lekcji: nazwa pliku → treść. */
  sources: Record<string, string>;
  /** Cały słownik (lista bazowa + hasła lekcji). */
  glossary: GlossaryEntry[];
}
export interface LintResult {
  lessonId: string;
  title: string;
  findings: Finding[];
  /** Najważniejsze czasy (informacja, nie usterka). */
  times: string[];
  ms: number;
}

/** Progi czasu (ms). */
export const LIMITS = { frame: 8, step: 300, setup: 300, slider: 300, actionChunk: 50, action: 10_000 };
/** Ziarna przeglądu arytmetyki wzorów. */
const ARITH_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const now = (): number => globalThis.performance.now();
const plainOf = (raw: string): string => richToPlain(raw.replace(/`[^`\n]*`/g, ' '));
function quoteAt(text: string, at: number, len: number): string {
  const a = Math.max(0, at - 45);
  const b = Math.min(text.length, at + len + 45);
  return `${a > 0 ? '…' : ''}${text.slice(a, b).replace(/\s+/g, ' ').trim()}${b < text.length ? '…' : ''}`;
}
const whereOf = (e: Entry): string => `${e.sec} › ${e.label}`;

class Sink {
  list: Finding[] = [];
  add(rule: string, sev: Severity, where: string, message: string, quote?: string): void {
    this.list.push({ rule, sev, where, message, quote });
  }
  /** Reguła w try/catch — wyjątek staje się usterką. */
  run(name: string, fn: () => void): void {
    try {
      fn();
    } catch (e) {
      this.add('wyjątek', 'pewne', `reguła „${name}”`, errText(e));
    }
  }
}

// ───────────────────────────── 2. zapis liczb, odmiana, słowa ─────────────────────────────

const LESSON_REF = /(lekcj\p{L}*|rozdz\p{L}*\.?|rozdział\p{L}*|część|części|planu?)\s*$/iu;
const SCENE_NOUN = /^(klock|lini|pas|pask|punkt|słup|kul|lamp|tł|tło|kolor|kresk|obszar|rdze|krop|prostokąt|pol|kwadrat|kół|koł|znacznik|odcie|barw|kafel|siatk|rząd|kolumn)/u;
const EN_WORDS = new Set(['the', 'and', 'of', 'is', 'are', 'with', 'for']);

function textChecks(s: Sink, e: Entry): void {
  if (e.kind === 'code' || e.kind === 'meta') return;
  const at = whereOf(e);
  // fragmenty `kodu` (identyfikatory, „x[2]”, „build 1.4”) nie są tekstem po polsku — także w podpisach i napisach zwykłych
  const plain = e.kind === 'rich' ? plainOf(e.text) : e.text.replace(/`[^`\n]*`/g, (x) => ' '.repeat(x.length));
  const hit = (rule: string, sev: Severity, re: RegExp, msg: (m: RegExpMatchArray) => string | null): void => {
    for (const m of plain.matchAll(re)) {
      const text = msg(m);
      if (text) s.add(rule, sev, at, text, quoteAt(plain, m.index ?? 0, m[0].length));
    }
  };

  hit('zapis liczb', 'pewne', /\bNaN\b|\bundefined\b|\bInfinity\b|\bnull\b(?! hypothes)|\[object \w+\]/g, (m) => `nieudane formatowanie: „${m[0]}”`);
  hit('zapis liczb', 'pewne', /(?<![\p{L}\d.,])\d+\.\d+(?![.\d])(?!-\p{L})/gu, (m) => {
    // numery lekcji („lekcja 2.1”, „lekcje 11.8 i 11.14”), wersje („build 1.5”), identyfikatory („7.1-z3”)
    const before = plain.slice(Math.max(0, (m.index ?? 0) - 40), m.index);
    if (LESSON_REF.test(before) || /(lekcj\p{L}*|rozdz\p{L}*\.?)\s+[\d.]+(?:\s*(?:,|i|oraz|albo)\s*[\d.]+)*\s*(?:,|i|oraz|albo)\s*$/iu.test(before)) return null;
    if (/(build\p{L}*|wersj\p{L}*|v|wdrożeni\p{L}*|aktualizacj\p{L}*|patch\p{L}*|release|ver\.?)\s*$/iu.test(before)) return null;
    // numer lekcji w nawiasie: „(5.6: na jakim poziomie…)”, „(lekcje 2.1, 7.1)”, „(zob. 2.7)”
    const after = plain.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 2);
    // (sam „(0.3)” zostaje zgłoszony — tak wygląda też zwykły ułamek z kropką)
    if (/\(\s*$/u.test(before) && /^\s*[:;–—]/u.test(after)) return null;
    if (/\(\s*(?:zob|por)\.?\s*$/iu.test(before)) return null;
    return `kropka dziesiętna zamiast przecinka: „${m[0]}”`;
  });
  hit('zapis liczb', 'pewne', /(?<![\d,.  ])\d{5,}(?![\d])/g, (m) =>
    /ziarn\p{L}*\s*$/iu.test(plain.slice(Math.max(0, (m.index ?? 0) - 12), m.index)) ? null : `liczba bez spacji w tysiącach: „${m[0]}”`,
  );
  hit('zapis liczb', 'pewne', /(?:^|(?<=[\s(=:;[|]))-(?=\d)/g, () => '„-” (łącznik) zamiast minusa „−” przed liczbą');

  if (e.kind === 'formula') return;
  // odmiana przy liczbie
  hit('odmiana', 'pewne', /(?<![\d, ])\b1 razy\b/g, () => '„1 razy” → „1 raz”');
  hit('odmiana', 'pewne', /\d,\d+ razy\b/g, (m) => `„${m[0]}” → przy ułamku „raza”`);
  hit('odmiana', 'pewne', /\brazów\b/g, () => '„razów” → „razy”');
  hit('odmiana', 'pewne', /(?<![\d, ])\b(\d+) raz\b/g, (m) => (m[1] === '1' ? null : `„${m[0]}” → „${m[1]} razy”`));
  hit('odmiana', 'pewne', /(?<![\d, ])\b(\d+) raza\b/g, (m) => `„${m[0]}” — „raza” tylko przy ułamku`);
  hit('odmiana', 'do oceny', /(?<![\d, ])\b1 (\p{L}+ów)\b/gu, (m) => `„${m[0]}” — po „1” zwykle mianownik l. poj.`);

  if (e.kind === 'label') return colourWords(s, e, plain, at);
  colourWords(s, e, plain, at);
  hit('słowa', 'pewne', /(?<![\d!])!(?!=)/g, () => 'wykrzyknik');
  hit('słowa', 'pewne', /warto zauważyć|należy pamiętać/giu, (m) => `zwrot „${m[0]}”`);
  hit('słowa', 'do oceny', /\bkluczow\p{L}*/giu, (m) => `słowo „${m[0]}”`);
  const noParens = plain.replace(/\([^()]*\)/g, (x) => ' '.repeat(x.length)).replace(/„[^”]*”/g, (x) => ' '.repeat(x.length));
  for (const m of noParens.matchAll(/\p{L}+/gu)) {
    if (EN_WORDS.has(m[0].toLowerCase())) s.add('słowa', 'do oceny', at, `angielskie słowo „${m[0]}” poza nawiasem z terminem`, quoteAt(plain, m.index ?? 0, m[0].length));
  }
}

function colourWords(s: Sink, _e: Entry, plain: string, at: string): void {
  const words = [...plain.matchAll(/\p{L}+/gu)];
  words.forEach((m, i) => {
    const w = m[0].toLowerCase();
    const q = (): string => quoteAt(plain, m.index ?? 0, m[0].length);
    if (/^monet(a|y|ę|ą|e|cie|om|ach|ami)?$/u.test(w)) s.add('słowa', 'pewne', at, `zakazany przykład: „${m[0]}”`, q());
    else if (/^urn(a|y|ę|ą|ie|om|ach|ami)?$/u.test(w)) s.add('słowa', 'pewne', at, `zakazany przykład: „${m[0]}”`, q());
    else if (/^kost(ka|ki|kę|ką|ce|ek|kom|kach|kami)$/u.test(w)) s.add('słowa', 'do oceny', at, `„${m[0]}” — kostka do gry to zakazany przykład`, q());
    else if (/^(czerwon|zielon)/u.test(w)) s.add('słowa', 'do oceny', at, `kolor „${m[0]}” (czerwony/zielony nie jako rozróżnienie)`, q());
    else if (/^(czarn|biał|ciemn|jasn|jaśn)/u.test(w)) {
      const near = words.slice(Math.max(0, i - 2), i + 3).map((x) => x[0].toLowerCase());
      if (near.some((x) => SCENE_NOUN.test(x))) s.add('słowa', 'do oceny', at, `„${m[0]}” przy elemencie sceny — zależy od motywu`, q());
    }
  });
}

// ───────────────────────────── 3. liczby na sztywno w źródłach ─────────────────────────────

interface Lit {
  text: string;
  line: number;
  multiline: boolean;
  isImport: boolean;
  /** Napis jest (kawałkiem) wartości pola `code:` — fragment kodu w ściądze sklejany z linii. */
  inCode?: boolean;
}

/** Czy napis zaczynający się w tym miejscu jest częścią wartości `code:` (np. `code: 'a\n' + 'b' + …`). */
const inCodeValue = (bareBefore: string): boolean => /\bcode\s*:[^,;{}]*$/.test(bareBefore.slice(-400));

/** Prosty tokenizer TS: napisy (z ${…} zastąpionym przez §), kod bez komentarzy i bez treści napisów. */
export function scanSource(src: string): { bare: string; lits: Lit[] } {
  const lits: Lit[] = [];
  let bare = '';
  type Frame = { kind: 'tpl'; lit: Lit } | { kind: 'expr'; depth: number };
  const stack: Frame[] = [];
  let line = 1;
  let prevSig = '';
  let i = 0;
  const importBefore = (): boolean => /(\bfrom|\bimport)\s*\(?\s*$/.test(bare.slice(-20));
  while (i < src.length) {
    const ch = src[i];
    const nx = src[i + 1];
    const top = stack[stack.length - 1];
    if (top?.kind === 'tpl') {
      if (ch === '\\') {
        top.lit.text += src.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === '`') {
        lits.push(top.lit);
        stack.pop();
        bare += '``';
        prevSig = '`';
        i++;
        continue;
      }
      if (ch === '$' && nx === '{') {
        top.lit.text += '§';
        stack.push({ kind: 'expr', depth: 1 });
        i += 2;
        continue;
      }
      if (ch === '\n') {
        line++;
        top.lit.multiline = true;
      }
      top.lit.text += ch;
      i++;
      continue;
    }
    if (ch === '/' && nx === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && nx === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? src.length : end + 2;
      for (let k = i; k < stop; k++) if (src[k] === '\n') line++;
      bare += ' ';
      i = stop;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const lit: Lit = { text: '', line, multiline: false, isImport: importBefore(), inCode: inCodeValue(bare) };
      i++;
      while (i < src.length && src[i] !== ch && src[i] !== '\n') {
        if (src[i] === '\\') {
          lit.text += src.slice(i, i + 2);
          i += 2;
        } else lit.text += src[i++];
      }
      i++;
      lits.push(lit);
      bare += ch + ch;
      prevSig = ch;
      continue;
    }
    if (ch === '`') {
      stack.push({ kind: 'tpl', lit: { text: '', line, multiline: false, isImport: false, inCode: inCodeValue(bare) } });
      i++;
      continue;
    }
    if (ch === '/' && (prevSig === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prevSig))) {
      // wyrażenie regularne
      let inClass = false;
      i++;
      while (i < src.length && src[i] !== '\n') {
        if (src[i] === '\\') i += 2;
        else if (src[i] === '[') (inClass = true), i++;
        else if (src[i] === ']') (inClass = false), i++;
        else if (src[i] === '/' && !inClass) break;
        else i++;
      }
      i++;
      while (/[a-z]/.test(src[i] ?? '')) i++;
      bare += '/r/';
      prevSig = '/';
      continue;
    }
    if (top?.kind === 'expr') {
      if (ch === '{') top.depth++;
      else if (ch === '}' && --top.depth === 0) {
        stack.pop();
        i++;
        continue;
      }
    }
    if (ch === '\n') line++;
    bare += ch;
    if (!/\s/.test(ch)) prevSig = ch;
    i++;
  }
  return { bare, lits };
}

const NUM_IN_TEXT = /(?<![\p{L}\d.,_§#])\d+(?:[.,]\d+)?(?: \d{3})*%?(?![\p{L}\d_])/gu;

function hardNumbers(s: Sink, file: string, src: string): void {
  const { lits } = scanSource(src);
  for (const lit of lits) {
    if (lit.isImport) continue;
    const t = lit.text;
    if (!/\d/.test(t)) continue;
    if (t.includes('\\')) continue; // TeX
    if (/^[\w.\-:#/§%]*$/.test(t) && !/%$/.test(t)) continue; // identyfikator, klucz, kolor
    if (lit.multiline && /\b(import|SELECT|def |print\(|using |var |FROM)\b/.test(t)) continue; // kod w ściądze
    if (lit.inCode) continue; // kod w ściądze sklejany z linii: code: 'SELECT …\n' + '…'
    if (/^\s*[\d\s.,]*\s*$/.test(t) && file === 'sheet.ts') continue;
    const blank = (x: string): string => ' '.repeat(x.length);
    const cleaned = t
      .replace(/\[\[[^\]]*\]\]/g, blank)
      .replace(/\d+×\d+/g, blank)
      .replace(/`[^`\n]*`/g, blank) // `kod` w tekście: identyfikatory, indeksy
      .replace(/\(\d{1,2}\)/g, blank) // numeracja punktów „(1) … (5)”
      .replace(/(^|[.;:]\s+)\d{1,2}(?:\.| ·)(?=\s)/g, (x) => blank(x)) // numeracja „1. …; 2. …”, „2 · …”
      .replace(/\)\s*\/\s*2(?![\d,])/g, blank) // średnia z dwóch liczb: „(a + b) / 2”
      .replace(/§:\d{2}\b/g, blank); // godzina „§:00”
    const nums: string[] = [];
    for (const m of cleaned.matchAll(NUM_IN_TEXT)) {
      const n = m[0];
      const idx = m.index ?? 0;
      if (/^\d+\.\d+$/.test(n)) continue; // id lekcji
      if (/^(0|1)$/.test(n)) continue; // 0 i 1 — stałe matematyczne („1 − szansa”, „od 0 do 1”)
      if (n === '100%') continue;
      const before = cleaned.slice(Math.max(0, idx - 25), idx);
      if (LESSON_REF.test(before)) continue;
      nums.push(n);
    }
    if (nums.length === 0) continue;
    s.add('liczba na sztywno', 'do oceny', `${file}:${lit.line}`, `liczby w napisie: ${[...new Set(nums)].join(', ')}`, t.replace(/\s+/g, ' ').trim().slice(0, 140));
  }
}

/** Reguła „liczba na sztywno” dla jednego pliku źródłowego (do testów sita). */
export function hardNumberFindings(file: string, src: string): Finding[] {
  const s = new Sink();
  hardNumbers(s, file, src);
  return s.list;
}

/** Reguły tekstu (zapis liczb, odmiana, słowa) dla jednego wpisu zrzutu (do testów sita). */
export function textFindings(text: string, kind: Entry['kind'] = 'rich'): Finding[] {
  const s = new Sink();
  textChecks(s, { key: 't', sec: 'test', label: 'tekst', text, kind });
  return s.list;
}

// ───────────────────────────── 10. czystość źródeł ─────────────────────────────

function purity(s: Sink, file: string, src: string, lessonId: string): void {
  const { bare, lits } = scanSource(src);
  const lineOf = (idx: number): number => bare.slice(0, idx).split('\n').length;
  const banned: Array<[RegExp, string]> = [
    [/\bMath\.random\s*\(/g, 'Math.random() — losowość tylko z src/stats/rng.ts'],
    [/\bDate\.now\s*\(/g, 'Date.now() — stan nie może zależeć od czasu'],
    [/\bnew\s+Date\s*\(/g, 'new Date( — stan nie może zależeć od czasu'],
    [/\bperformance\.now\s*\(/g, 'performance.now() w lekcji'],
    [/\bdocument\s*\./g, 'document. — lekcja nie dotyka DOM'],
    [/\bwindow\s*\./g, 'window. — lekcja nie dotyka DOM'],
    [/\blocalStorage\b/g, 'localStorage w lekcji'],
  ];
  for (const [re, msg] of banned) for (const m of bare.matchAll(re)) s.add('czystość źródeł', 'pewne', `${file}:~${lineOf(m.index ?? 0)}`, msg, m[0]);
  for (const lit of lits) {
    if (!lit.isImport) continue;
    const p = lit.text;
    if (p === 'three' || p.startsWith('three/')) s.add('czystość źródeł', 'pewne', `${file}:${lit.line}`, 'import z Three.js w lekcji', p);
    const other = /^\.\.\/([^./][^/]*)\//.exec(p);
    if (other && other[1] !== lessonId) s.add('czystość źródeł', 'pewne', `${file}:${lit.line}`, `import z cudzego folderu lekcji (${other[1]})`, p);
    if (/^\.\.\/\.\.\/(engine\/(stage|player|dom|stepsView|taskView|trapsView|sheetView|controls|overlays|tips)|shell)/.test(p)) {
      s.add('czystość źródeł', 'pewne', `${file}:${lit.line}`, 'import z części silnika, która dotyka DOM', p);
    }
  }
}

// ───────────────────────────── 4. arytmetyka i tekst ↔ wartość ─────────────────────────────

function termMismatch(term: FormulaTerm): string | null {
  if (typeof term.text !== 'string' || !Number.isFinite(term.value)) return `„${term.label}”: wartość ${term.value} / tekst ${String(term.text)}`;
  if (term.text.includes('/')) return null;
  const shown = parseNumber(term.text);
  if (shown === null) return null;
  const decimals = (/[.,](\d+)/.exec(term.text)?.[1] ?? '').length;
  const unit = (term.text.trim().endsWith('%') ? 0.01 : 1) * 10 ** -decimals;
  return Math.abs(shown - term.value) <= unit * 0.5 * 1.001 + 1e-12 ? null : `„${term.label}”: na ekranie „${term.text}”, a value = ${term.value}`;
}

const A_NUM = '[−-]?\\d+(?:\\u202f\\d{3})*(?:,\\d+)?';
const A_PCT = new RegExp(`(?<![\\d,/%])(${A_NUM}(?: [×+−/] ${A_NUM})+) = (${A_NUM})\\s?%`, 'g');
/** „60 / 200 = 30,0%” — wynik w procentach: dopisz „× 100”, żeby expectArithmetic liczył procent. */
function percentAware(text: string): string {
  // łańcuch „a × b × c = d × e = f”: „d” to wynik pośredni dalszego działania — sprawdzamy tylko „d × e = f”
  text = text.replace(new RegExp(`= (?=${A_NUM} [×+−/] )`, 'g'), '= ⁠');
  return text.replace(A_PCT, (all, lhs: string, c: string) => (lhs.includes('/') && !/× 100$/.test(lhs) ? `${lhs} × 100 = ${c}` : all));
}

function arithmetic(s: Sink, walk: Walk, tag: string): void {
  for (const { where, formula } of walk.formulas) {
    for (const t of [formula.result, ...formula.expr.filter((x): x is FormulaTerm => typeof x !== 'string')]) {
      const bad = termMismatch(t);
      if (bad) s.add('tekst ≠ wartość', 'pewne', `${where} (${tag})`, bad);
    }
    try {
      const { numbers } = formulaParts(formula);
      expectArithmetic(percentAware(`${numbers} = ${formula.result.text}`), '');
    } catch (e) {
      s.add('arytmetyka', 'pewne', `${where}, wzór „${formula.result.label}” (${tag})`, errText(e).replace(/^: /, ''));
    }
  }
  for (const { where, readout } of walk.readouts) {
    if (readout.value === undefined) continue;
    const bad = termMismatch({ label: readout.label, value: readout.value, text: readout.text });
    if (bad) s.add('tekst ≠ wartość', 'pewne', `${where}, odczyt (${tag})`, bad);
  }
  for (const e of walk.entries) {
    if (e.kind === 'code' || e.kind === 'meta' || e.kind === 'formula') continue;
    try {
      expectArithmetic(percentAware(e.kind === 'rich' ? plainOf(e.text) : e.text), '');
    } catch (err) {
      s.add('arytmetyka', 'pewne', `${whereOf(e)} (${tag})`, errText(err).replace(/^: /, ''));
    }
  }
}

// ───────────────────────────── 6. słownik ─────────────────────────────

const MAIN_SECTIONS = /^(Lekcja|Krok|Piaskownica|Pułapka|Zadanie)/;

/** Czy słowo tekstu jest formą słowa terminu (ten sam rdzeń, podobna długość). */
function formOf(word: string, termWord: string): boolean {
  const w = word.toLocaleLowerCase('pl');
  const t = termWord.toLocaleLowerCase('pl');
  if (t.length <= 3) return w === t;
  const stem = t.slice(0, Math.max(3, t.length - 2));
  return w.startsWith(stem) && w.length >= t.length - 1 && w.length <= t.length + 3;
}

/** Pozycja pierwszego wystąpienia terminu (dowolna forma) w czystym tekście albo -1. */
function findTermUse(plain: string, id: string): { at: number; len: number } {
  const tw = id.split(/\s+/);
  const words = [...plain.matchAll(/[\p{L}\d×]+/gu)];
  for (let i = 0; i + tw.length <= words.length; i++) {
    if (tw.every((t, k) => formOf(words[i + k][0], t))) {
      const end = words[i + tw.length - 1];
      return { at: words[i].index ?? 0, len: (end.index ?? 0) + end[0].length - (words[i].index ?? 0) };
    }
  }
  return { at: -1, len: 0 };
}

function lessonOrder(id: string): number[] {
  return id.split('.').map((x) => Number(x) || 0);
}
const earlier = (a: string, b: string): boolean => {
  const x = lessonOrder(a);
  const y = lessonOrder(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
};

function glossaryChecks(s: Sink, lesson: Lesson, walk: Walk, glossary: GlossaryEntry[]): void {
  const byId = new Map(glossary.map((g) => [termId(g.id), g]));
  const texts = walk.entries.filter((e) => e.kind === 'rich' && MAIN_SECTIONS.test(e.sec));

  // każdy odnośnik trafia w hasło
  const seenMissing = new Set<string>();
  for (const e of walk.entries.filter((x) => x.kind === 'rich')) {
    for (const id of richTerms(e.text)) {
      if (byId.has(termId(id)) || seenMissing.has(id)) continue;
      seenMissing.add(id);
      s.add('słownik', 'pewne', whereOf(e), `odnośnik [[${id}]] nie trafia w żadne hasło słownika`);
    }
  }

  const own = glossary.filter((g) => (g.lessons ?? []).includes(lesson.id));
  for (const g of own) {
    const id = termId(g.id);
    const introduced = !(g.lessons ?? []).some((l) => l !== lesson.id && earlier(l, lesson.id));
    let found = false;
    for (const e of texts) {
      const linked = richTerms(e.text).map(termId).includes(id);
      const withoutLinks = plainOf(e.text.replace(/\[\[[^\]]*\]\]/g, (x) => ' '.repeat(x.length)));
      const use = linked ? { at: 0, len: 0 } : findTermUse(withoutLinks, g.id);
      if (!linked && use.at < 0) continue;
      found = true;
      if (!linked) {
        s.add('słownik', 'do oceny', whereOf(e), `pierwsze użycie terminu „${g.id}” bez odnośnika [[…]]`, quoteAt(withoutLinks, use.at, use.len));
      }
      if (introduced && g.en && !plainOf(e.text).toLocaleLowerCase('pl').includes(g.en.toLocaleLowerCase('pl'))) {
        s.add('słownik', 'do oceny', whereOf(e), `pierwsze użycie terminu „${g.id}” (wprowadzanego w tej lekcji) bez nazwy angielskiej „${g.en}”`);
      }
      break;
    }
    if (!found) s.add('słownik', 'do oceny', `hasło „${g.id}”`, 'hasło przypisane do lekcji, ale termin nie pada w tekstach kroków, piaskownicy, pułapek ani zadań');
    const def = (g.definition ?? '').replace(/\b(np|m\.in|tzn|itp|itd|ok|tj|wg|por)\./g, '$1');
    const sentences = def.split(/[.!?;]\s+(?=[A-ZĄĆĘŁŃÓŚŹŻ„])/u).filter((x) => x.trim() !== '');
    if (sentences.length > 1) s.add('słownik', 'do oceny', `hasło „${g.id}”`, `definicja ma ${sentences.length} zdania (ma być jedno)`, g.definition.slice(0, 140));
  }
}

// ───────────────────────────── 7. zadania, 8. kroki, 11. ściąga ─────────────────────────────

function predictSamples(s: Sink, p: PredictTask, state: unknown, seed: number, where: string): void {
  const env = makeEnv(seed, p.demo ? defaultParams(p.demo.params ?? []) : {});
  for (const key of ['correct', 'wrong'] as const) {
    try {
      const g = gradePredict(p, p.samples[key], state, env);
      if (key === 'correct' && g.verdictKind !== 'trafione') s.add('zadania', 'pewne', where, `samples.correct (${JSON.stringify(p.samples.correct)}) nie jest trafione; prawda: ${g.truthText}`);
      if (key === 'wrong' && g.verdictKind === 'trafione') s.add('zadania', 'pewne', where, `samples.wrong (${JSON.stringify(p.samples.wrong)}) jest trafione; prawda: ${g.truthText}`);
    } catch (e) {
      s.add('wyjątek', 'pewne', `${where}, reveal (${key})`, errText(e));
    }
  }
}

function taskChecks(s: Sink, task: Task, seed: number): void {
  const at = `zadanie ${task.id}`;
  const hints = task.hints ?? [];
  if (hints.length !== 3 || hints.some((h) => typeof h !== 'string' || h.trim() === '')) s.add('zadania', 'pewne', at, `podpowiedzi: ${hints.length}, puste: ${hints.filter((h) => !h?.trim()).length} (mają być trzy niepuste)`);
  if (typeof task.explanation !== 'string' || task.explanation.trim() === '') s.add('zadania', 'pewne', at, 'brak wyjaśnienia');
  const hint1 = plainOf(hints[0] ?? '');
  if (task.kind === 'studium') {
    for (const st of task.stages ?? []) taskChecks(s, st, seed);
    return;
  }
  if (isGradable(task)) {
    try {
      if (!gradeTask(task, task.samples.correct).correct) s.add('zadania', 'pewne', at, `samples.correct (${JSON.stringify(task.samples.correct)}) nie zalicza`);
      if (gradeTask(task, task.samples.wrong).correct) s.add('zadania', 'pewne', at, `samples.wrong (${JSON.stringify(task.samples.wrong)}) zalicza`);
    } catch (e) {
      s.add('wyjątek', 'pewne', `${at}, ocena`, errText(e));
    }
  }
  if (task.kind === 'wybor') {
    for (const o of task.options ?? []) {
      if (!o.correct && !(o.why ?? '').trim()) s.add('zadania', 'pewne', at, `błędna opcja ${o.id} bez uzasadnienia (why)`);
      const t = plainOf(o.text ?? '').trim();
      if (o.correct && t.length >= 12 && hint1.includes(t)) s.add('zadania', 'do oceny', at, 'podpowiedź 1 zawiera tekst poprawnej opcji', t);
    }
  }
  if (task.kind === 'liczbowe') {
    if (!task.mistakes?.length) s.add('zadania', 'do oceny', at, 'zadanie liczbowe bez znanych pomyłek (mistakes) — uwaga, nie błąd');
    const ans = /[−-]?\d+(?: \d{3})*(?:,\d+)?%?/.exec(task.answerText ?? '')?.[0];
    if (ans && ans.length >= 2 && new RegExp(`(?<![\\d,])${ans.replace(/[%]/g, '\\%')}(?![\\d,])`).test(hint1)) {
      s.add('zadania', 'do oceny', at, `podpowiedź 1 zawiera odpowiedź „${ans}”`, quoteAt(hint1, hint1.indexOf(ans), ans.length));
    }
  }
  if (task.kind === 'manipulacja') {
    const defaults = defaultParams(task.demo?.params ?? []);
    for (const key of ['correct', 'wrong'] as const) {
      try {
        const env = makeEnv(seed, { ...defaults, ...task.samples[key] });
        const r = gradeManipulation(task, task.demo.init(env), env);
        if (r.ok !== (key === 'correct')) s.add('zadania', 'pewne', at, `ustawienia samples.${key} ${JSON.stringify(task.samples[key])} ${key === 'correct' ? 'nie zaliczają' : 'zaliczają'} („${plainOf(r.status)}”)`);
      } catch (e) {
        s.add('wyjątek', 'pewne', `${at}, samples.${key}`, errText(e));
      }
    }
  }
  if (task.kind === 'predykcja') {
    let state: unknown;
    try {
      state = task.demo ? task.demo.init(makeEnv(seed, defaultParams(task.demo.params ?? []))) : undefined;
    } catch (e) {
      s.add('wyjątek', 'pewne', `${at}, init sceny`, errText(e));
      return;
    }
    predictSamples(s, task, state, seed, at);
  }
}

const wordSet = (t: string): Set<string> => new Set((plainOf(t).toLocaleLowerCase('pl').match(/\p{L}{3,}/gu) ?? []));
function similarity(a: string, b: string): number {
  const x = wordSet(a);
  const y = wordSet(b);
  if (x.size === 0 || y.size === 0) return 0;
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return common / Math.min(x.size, y.size);
}

function stepChecks(s: Sink, lesson: Lesson, walk: Walk): void {
  const get = (sec: string, label: string): string | undefined => walk.entries.find((e) => e.sec === sec && e.label === label)?.text;
  const bare: string[] = [];
  const anyFormulas = walk.formulas.some((f) => f.where.startsWith('krok '));
  (lesson.steps ?? []).forEach((step, k) => {
    const sec = `Krok ${k + 1} · ${step.id} — ${step.title}`;
    const what = get(sec, 'Co robimy');
    const why = get(sec, 'Po co');
    const at = `krok ${step.id}`;
    if (what !== undefined && !plainOf(what).trim()) s.add('kroki', 'pewne', at, 'puste „Co robimy”');
    if (why === undefined || !plainOf(why).trim()) s.add('kroki', 'pewne', at, 'brak albo puste „Po co”');
    if (what && why && plainOf(why).trim()) {
      const sim = similarity(what, why);
      if (sim >= 0.7) s.add('kroki', 'do oceny', at, `„Po co” prawie powtarza „Co robimy” (${Math.round(sim * 100)}% wspólnych słów)`, plainOf(why).slice(0, 120));
    }
    if (step.animate && step.animate.lead === undefined) s.add('kroki', 'do oceny', at, 'krok z animacją bez zdania lead (karta pokaże ogólne „Patrz na scenę…”)');
    if (anyFormulas && !step.predict && !walk.formulas.some((f) => f.where === at)) bare.push(step.id);
  });
  if (bare.length > 0) s.add('kroki', 'do oceny', 'kroki', `kroki bez wzoru i bez predykcji (lekcja liczy we wzorach): ${bare.join(', ')}`);
  // predykcje w krokach: samples na ziarnie domyślnym
  const states = runStates(lesson, walk.seed);
  (lesson.steps ?? []).forEach((step, k) => {
    if (!step.predict || !states) return;
    const pos = predictRevealPosition(lesson, k);
    const env = makeEnv(walk.seed, defaultParams(lesson.params ?? []));
    for (const key of ['correct', 'wrong'] as const) {
      try {
        const g = gradePredict(step.predict, step.predict.samples[key], states[pos], env);
        if ((key === 'correct') !== (g.verdictKind === 'trafione')) {
          s.add('zadania', 'pewne', `predykcja ${step.predict.id} (krok ${step.id})`, `samples.${key} (${JSON.stringify(step.predict.samples[key])}) ${key === 'correct' ? 'nie jest' : 'jest'} trafione; prawda: ${g.truthText}`);
        }
      } catch (e) {
        s.add('wyjątek', 'pewne', `predykcja ${step.predict.id}, reveal`, errText(e));
      }
    }
    const hints = step.predict.hints ?? [];
    if (hints.length !== 3 || hints.some((h) => !h?.trim())) s.add('zadania', 'pewne', `predykcja ${step.predict.id}`, 'potrzebne trzy niepuste podpowiedzi');
    if (!step.predict.explanation?.trim()) s.add('zadania', 'pewne', `predykcja ${step.predict.id}`, 'brak wyjaśnienia');
  });
}

function runStates(lesson: Lesson, seed: number): unknown[] | null {
  try {
    const env = makeEnv(seed, defaultParams(lesson.params ?? []));
    const states: unknown[] = [lesson.setup(env)];
    lesson.steps.forEach((st, i) => states.push(st.apply(states[i], env)));
    return states;
  } catch {
    return null;
  }
}

function sheetChecks(s: Sink, lesson: Lesson): void {
  const sh = lesson.sheet;
  if (!sh) return s.add('ściąga', 'pewne', 'ściąga', 'brak ściągi');
  for (const lang of ['python', 'sql'] as const) {
    if (!sh[lang]?.length) s.add('ściąga', 'pewne', 'ściąga', `brak fragmentów ${lang === 'python' ? 'Python' : 'SQL'}`);
  }
  for (const lang of ['python', 'sql', 'csharp'] as const) {
    (sh[lang] ?? []).forEach((sn, i) => {
      if (!sn.code?.trim()) s.add('ściąga', 'pewne', `ściąga, ${lang} nr ${i + 1}`, 'pusty kod');
      if (!sn.title?.trim()) s.add('ściąga', 'pewne', `ściąga, ${lang} nr ${i + 1}`, 'brak tytułu');
    });
  }
  if (!sh.links?.length) s.add('ściąga', 'pewne', 'ściąga', 'brak odnośników');
  if (!sh.words?.length) s.add('ściąga', 'pewne', 'ściąga', 'brak wzorów słownych');
  if (!sh.english?.length) s.add('ściąga', 'pewne', 'ściąga', 'brak terminów PL–EN');
}

// ───────────────────────────── 13. czas ─────────────────────────────

function timingChecks(s: Sink, walk: Walk, times: string[]): void {
  const by = (w: string): Array<{ where: string; ms: number }> => walk.timings.filter((t) => t.what === w);
  const max = (w: string): { where: string; ms: number } | undefined => by(w).reduce<{ where: string; ms: number } | undefined>((a, b) => (!a || b.ms > a.ms ? b : a), undefined);
  const sum = (w: string): number => by(w).reduce((a, b) => a + b.ms, 0);
  const f = (ms: number): string => `${ms.toFixed(ms < 10 ? 1 : 0)} ms`;
  const setup = sum('setup');
  const steps = sum('krok');
  times.push(`setup + wszystkie kroki (apply, teksty, wzory, view): ${f(setup + steps)}`);
  const ms = max('krok');
  if (ms) times.push(`najwolniejszy krok: ${ms.where} — ${f(ms.ms)}`);
  const fr = max('klatka');
  if (fr) times.push(`najdroższa klatka animacji: ${fr.where} — ${f(fr.ms)}`);
  const sl = max('suwak');
  if (sl) times.push(`najwolniejsze przeliczenie sceny z suwakami (init): ${sl.where} — ${f(sl.ms)}`);
  for (const a of by('akcja')) times.push(`akcja: ${a.where} — ${f(a.ms)}`);
  if (setup > LIMITS.setup) s.add('czas', 'do oceny', 'setup', `setup trwa ${f(setup)} (próg ${LIMITS.setup} ms)`);
  for (const t of by('krok')) if (t.ms > LIMITS.step) s.add('czas', 'do oceny', t.where, `${f(t.ms)} (próg ${LIMITS.step} ms)`);
  for (const t of by('klatka')) if (t.ms > LIMITS.frame) s.add('czas', 'do oceny', t.where, `klatka animacji ${f(t.ms)} (próg ${LIMITS.frame} ms)`);
  for (const t of by('suwak')) if (t.ms > LIMITS.slider) s.add('czas', 'do oceny', t.where, `init sceny ${f(t.ms)} (próg ${LIMITS.slider} ms — zmiana suwaka przelicza scenę)`);
  for (const t of by('porcja akcji')) if (t.ms > LIMITS.actionChunk) s.add('czas', 'do oceny', t.where, `najdłuższa porcja akcji ${f(t.ms)} (próg ${LIMITS.actionChunk} ms — przycina klatki)`);
  for (const t of by('akcja')) if (t.ms > LIMITS.action) s.add('czas', 'do oceny', t.where, `cała akcja ${f(t.ms)} (próg ${LIMITS.action} ms)`);
}

// ───────────────────────────── całość ─────────────────────────────

export function lintLesson(input: LintInput): LintResult {
  const t0 = now();
  const { lesson, walks, sources, glossary } = input;
  const main = walks[0];
  const s = new Sink();
  const times: string[] = [];

  // wyjątki z przejścia
  for (const w of walks) for (const f of w.faults) s.add('wyjątek', 'pewne', `${f.where}${w === main ? '' : ` (ziarno ${w.seed})`}`, f.message);

  // 1. kontrakt i sceny
  s.run('validateLesson', () => {
    for (const p of validateLesson(lesson)) s.add('kontrakt', 'pewne', p.split(':')[0], p.slice(p.indexOf(':') + 1).trim() || p);
  });
  s.run('validateScene', () => {
    for (const sc of main.scenes) for (const p of validateScene(sc.spec)) s.add('scena', 'pewne', sc.where, p);
  });

  // 2, 9. teksty (ziarno domyślne + zdania, które przy innych ziarnach są inne)
  s.run('teksty', () => {
    const seen = new Map(main.entries.map((e) => [e.key, e.text]));
    for (const e of main.entries) textChecks(s, e);
    for (const w of walks.slice(1)) {
      for (const e of w.entries) if (seen.get(e.key) !== e.text) textChecks(s, { ...e, label: `${e.label} (ziarno ${w.seed})` });
    }
  });

  // 3. liczby na sztywno, 10. czystość
  s.run('źródła', () => {
    for (const [file, src] of Object.entries(sources)) {
      hardNumbers(s, file, src);
      purity(s, file, src, lesson.id);
    }
  });

  // 4. arytmetyka na ziarnach 1–10 (+ pełne przebiegi)
  s.run('arytmetyka', () => {
    walks.forEach((w) => arithmetic(s, w, `ziarno ${w.seed}`));
    const done = new Set(walks.map((w) => w.seed));
    for (const seed of ARITH_SEEDS) {
      if (done.has(seed)) continue;
      const w = walkLesson(lesson, seed, { light: true });
      for (const f of w.faults) s.add('wyjątek', 'pewne', `${f.where} (ziarno ${seed})`, f.message);
      arithmetic(s, w, `ziarno ${seed}`);
    }
  });

  // 5. podpisy sceny
  s.run('podpisy', () => {
    for (const sc of main.scenes) {
      const { W, H } = AREA[sc.area];
      const probs = labelProblems(sc.spec, W, H, '').map((p) => p.replace(/^: /, ''));
      const overlaps = probs.filter((p) => /nachodzą/.test(p));
      // współrzędne różnią się między klatkami — bez nich te same usterki łączą się w jeden wpis
      for (const p of probs) if (!/nachodzą/.test(p) || overlaps.length <= 3) s.add('podpisy', 'do oceny', sc.where, p.replace(/\s*\([^)]*×[^)]*\)\s*$/, ''));
      if (overlaps.length > 3) {
        s.add('podpisy', 'do oceny', sc.where, `${overlaps.length} par podpisów nachodzi na siebie`, overlaps.slice(0, 2).join('; ') + '; …');
      }
    }
  });

  // 6. słownik
  s.run('słownik', () => glossaryChecks(s, lesson, main, glossary));
  // 7. zadania
  s.run('zadania', () => {
    for (const t of lesson.tasks ?? []) taskChecks(s, t, lesson.defaultSeed ?? DEFAULT_SEED);
  });
  // 8. kroki
  s.run('kroki', () => stepChecks(s, lesson, main));
  // 11. ściąga
  s.run('ściąga', () => sheetChecks(s, lesson));

  // 12. determinizm i krok wstecz
  s.run('determinizm', () => {
    try {
      checkBackAndForth(lesson, main.seed);
    } catch (e) {
      s.add('determinizm', 'pewne', 'naprzód–wstecz–naprzód', errText(e));
    }
    try {
      checkDeterminism(lesson);
    } catch (e) {
      s.add('determinizm', 'pewne', 'to samo ziarno → ten sam przebieg', errText(e));
    }
    const again = walkLesson(lesson, main.seed);
    const a = new Map(main.entries.map((e) => [e.key, e.text]));
    let diffs = 0;
    for (const e of again.entries) {
      if (a.get(e.key) === e.text) continue;
      if (diffs++ < 5) s.add('determinizm', 'pewne', whereOf(e), 'to samo ziarno dało inny tekst przy drugim przejściu', e.text.slice(0, 120));
    }
    if (again.entries.length !== main.entries.length) s.add('determinizm', 'pewne', 'zrzut', `drugie przejście dało ${again.entries.length} tekstów zamiast ${main.entries.length}`);
  });

  // 13. czas
  s.run('czas', () => timingChecks(s, main, times));

  return { lessonId: lesson.id, title: lesson.title, findings: dedupe(s.list), times, ms: now() - t0 };
}

/** Te same usterki w wielu miejscach (np. podpisy w kolejnych klatkach) — jeden wpis z listą miejsc. */
function dedupe(list: Finding[]): Finding[] {
  const map = new Map<string, Finding & { places: string[] }>();
  for (const f of list) {
    const k = `${f.rule}|${f.sev}|${f.message}|${f.quote ?? ''}`;
    const known = map.get(k);
    if (known) {
      if (!known.places.includes(f.where)) known.places.push(f.where);
    } else map.set(k, { ...f, places: [f.where] });
  }
  return [...map.values()].map(({ places, ...f }) => ({
    ...f,
    where: places.length <= 4 ? places.join('; ') : `${places.slice(0, 4).join('; ')} (+${places.length - 4} innych)`,
  }));
}

// ───────────────────────────── raporty ─────────────────────────────

export function renderLint(r: LintResult, totalMs: number): string {
  const sure = r.findings.filter((f) => f.sev === 'pewne');
  const maybe = r.findings.filter((f) => f.sev === 'do oceny');
  const lines = [
    `# Sito usterek — lekcja ${r.lessonId} „${r.title}”`,
    '',
    `Pewne: **${sure.length}** · do oceny: **${maybe.length}** · czas sprawdzenia lekcji (zrzut + sito): ${(totalMs / 1000).toFixed(1)} s`,
  ];
  for (const [name, group] of [
    ['Pewne', sure],
    ['Do oceny', maybe],
  ] as const) {
    lines.push('', `## ${name}`);
    if (group.length === 0) lines.push('(brak)');
    const rules = [...new Set(group.map((f) => f.rule))];
    for (const rule of rules) {
      const items = group.filter((f) => f.rule === rule);
      lines.push('', `### ${rule} (${items.length})`);
      for (const f of items) {
        lines.push(`- **${f.where}** — ${f.message}`);
        if (f.quote) lines.push(`  > ${f.quote}`);
      }
    }
  }
  lines.push('', '## Czasy (informacja)', ...r.times.map((t) => `- ${t}`));
  return `${lines.join('\n')}\n`;
}

export function renderSummary(results: LintResult[], failed: Array<{ id: string; message: string }>): string {
  const rules = [...new Set(results.flatMap((r) => r.findings.map((f) => f.rule)))].sort();
  const count = (r: LintResult, rule: string, sev: Severity): number => r.findings.filter((f) => f.rule === rule && f.sev === sev).length;
  const lines = [
    '# Sito usterek — podsumowanie',
    '',
    'Komórka: pewne / do oceny. Szczegóły w .check/sito/<id>.md, teksty w .check/teksty/<id>.md.',
    '',
    `| lekcja | pewne | do oceny | ${rules.join(' | ')} |`,
    `|---|---|---|${rules.map(() => '---').join('|')}|`,
  ];
  for (const r of [...results].sort((a, b) => a.lessonId.localeCompare(b.lessonId, 'pl', { numeric: true }))) {
    const sure = r.findings.filter((f) => f.sev === 'pewne').length;
    const cells = rules.map((rule) => {
      const p = count(r, rule, 'pewne');
      const d = count(r, rule, 'do oceny');
      return p + d === 0 ? '·' : `${p}/${d}`;
    });
    lines.push(`| ${r.lessonId} | ${sure} | ${r.findings.length - sure} | ${cells.join(' | ')} |`);
  }
  if (failed.length) {
    lines.push('', '## Lekcje, których nie dało się wczytać albo przejść');
    for (const f of failed) lines.push(`- ${f.id}: ${f.message}`);
  }
  return `${lines.join('\n')}\n`;
}
