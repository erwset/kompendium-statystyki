/**
 * Żywy wzór słowny — najważniejszy element dydaktyczny.
 *
 * Wzór stoi w dwóch wierszach, a każdy składnik ma swoją kolumnę (nazwa nad liczbą):
 *
 *   częstość  =  liczba wejść z przycięciem  /  liczba wszystkich wejść
 *             =              3               /            10              =  0,30
 *
 * Najechanie (albo fokus z klawiatury) na składnik zgłasza jego etykietę logiczną — odtwarzacz
 * podświetla wtedy obiekty sceny. W drugą stronę: `setActiveTags` zaznacza składniki, gdy wskazano
 * obiekt sceny. Liczby zmieniają się na żywo, a zmieniona wartość krótko miga.
 *
 * Długie wzory zawijają się całymi kolumnami, więc nazwa nigdy nie odkleja się od swojej liczby.
 */
import type { FormulaTerm, FormulaToken, LiveFormula, Readout } from './types';
import { renderRichHtml } from './rich';
import { h } from './dom';

export interface FormulaViewOptions {
  /** Wskazano składnik (etykiety logiczne) albo przestano wskazywać (null). */
  onHover?(tags: string[] | null): void;
}

export interface FormulaView {
  readonly element: HTMLElement;
  update(formulas: LiveFormula[]): void;
  /** Zaznacza składniki o podanych etykietach (wskazany obiekt sceny). */
  setActiveTags(tags: string[] | null): void;
  /** Odłącza obserwator rozmiaru (wołać, gdy widok wzorów znika z karty). */
  destroy?(): void;
}

interface Slot {
  el: HTMLElement;
  text: string;
}

interface Built {
  signature: string;
  root: HTMLElement;
  /** Wiersz z kolumnami wzoru (do sprawdzania, czy mieści się w jednej linii). */
  line: HTMLElement;
  /** Miejsca na liczby w kolejności: składniki wyrażenia, potem wynik. */
  slots: Slot[];
  note: HTMLElement | null;
  noteText: string;
  /** Kolumna „= wynik” (chowana, gdy powtarzałaby jedyny składnik). */
  tail: HTMLElement;
}

function isTerm(token: FormulaToken): token is FormulaTerm {
  return typeof token !== 'string';
}

/**
 * Czy kolumna „= wynik” tylko powtórzyłaby podstawienie: wyrażenie to jeden składnik, którego pokazany
 * napis jest taki sam jak napis wyniku („x₃ = czas klatki sesji numer 3 = 20,6”, bez drugiego „= 20,6”).
 */
export function formulaRepeatsResult(f: LiveFormula): boolean {
  if (f.expr.length !== 1 || !isTerm(f.expr[0])) return false;
  return formulaTermTexts(f.expr)[0].trim() === f.result.text.trim();
}

function signatureOf(f: LiveFormula): string {
  return [
    f.result.label,
    f.result.tag ?? '',
    ...f.expr.map((t) => (isTerm(t) ? `#${t.label}#${t.tag ?? ''}` : `op:${t}`)),
  ].join('|');
}

/** Krótkie mignięcie liczby, która właśnie się zmieniła. */
function flash(el: HTMLElement): void {
  el.classList.remove('is-flash');
  void el.offsetWidth; // wymuszenie przeliczenia stylu: animacja rusza od nowa
  el.classList.add('is-flash');
}

function setSlot(slot: Slot, text: string, animate: boolean): void {
  if (slot.text === text) return;
  slot.text = text;
  slot.el.textContent = text;
  if (animate) flash(slot.el);
}

/** Atrybuty wspólne dla wszystkiego, co łączy się etykietą logiczną z obiektami sceny. */
function tagAttrs(tag: string | undefined, label: string): Record<string, unknown> {
  if (!tag) return {};
  return { dataset: { tag }, tabindex: '0', title: `Pokaż w scenie: ${label}` };
}

/** Działania, po których liczba ujemna musi stać w nawiasie („5 − (−2)”, a nie „5 − −2”). */
const OPS_BEFORE_PAREN = new Set(['−', '-', '+', '×', '·', '/', ':']);

/**
 * Napisy składników wzoru tak, jak je pokazujemy (w kolejności składników): liczba ujemna stojąca
 * zaraz po działaniu dostaje nawias. Gdy autor sam postawił nawias ('(' przed składnikiem), nic nie zmieniamy.
 * `FormulaTerm.text` zostaje bez zmian — zmienia się tylko zapis na ekranie.
 */
export function formulaTermTexts(expr: FormulaToken[]): string[] {
  const out: string[] = [];
  expr.forEach((token, i) => {
    if (!isTerm(token)) return;
    const prev = i > 0 ? expr[i - 1] : undefined;
    const negative = /^[−-]/.test(token.text.trim());
    const afterOp = typeof prev === 'string' && OPS_BEFORE_PAREN.has(prev.trim());
    out.push(negative && afterOp ? `(${token.text})` : token.text);
  });
  return out;
}

/** Rodzaj napisu we wzorze: nawias otwierający („(”, „pierwiastek z (”), zamykający, liczba stała („1”, „100%”) albo działanie. */
function tokenKind(token: FormulaToken): 'term' | 'open' | 'close' | 'const' | 'op' {
  if (isTerm(token)) return 'term';
  const t = token.trim();
  if (t.endsWith('(')) return 'open';
  if (t.startsWith(')')) return 'close';
  if (/\d/.test(t)) return 'const';
  return 'op';
}

/** Kawałek wzoru, którego nie wolno rozrywać przy zawijaniu (indeksy w `expr`). */
export interface FormulaChunk {
  tokens: number[];
  /** Głębokość nawiasów na początku kawałka (0 = poza nawiasami) — do wcięcia linii-kontynuacji. */
  depth: number;
  /** Przy zawijaniu zawsze od nowej linii: kreska ułamkowa między nawiasami („( … ) / ( … )”). */
  breakBefore: boolean;
}

/**
 * Podział wzoru na kawałki do zawijania. Linia łamie się tylko PRZED znakiem działania:
 *   - nawias otwierający trzyma się następnego składnika, zamykający — poprzedniego (nigdy nie zostaje sam),
 *   - krótki nawias (najwyżej jeden składnik z nazwą, np. „(1 − częstość)”, „(liczba tasowań + 1)”) jest jednym kawałkiem,
 *   - „/” poza nawiasami, przed którym stoi „)” albo po którym idzie „(”, zaczyna nową linię: licznik nad mianownikiem.
 */
export function formulaChunks(expr: FormulaToken[]): FormulaChunk[] {
  const kinds = expr.map(tokenKind);
  // dla każdego nawiasu otwierającego: czy cały nawias jest krótki (≤ 1 składnik z nazwą)
  const glued = new Set<number>();
  const closeOf = new Map<number, number>();
  const stack: number[] = [];
  kinds.forEach((k, i) => {
    if (k === 'open') stack.push(i);
    else if (k === 'close' && stack.length) closeOf.set(stack.pop()!, i);
  });
  for (const [open, close] of closeOf) {
    let terms = 0;
    for (let i = open + 1; i < close; i++) if (kinds[i] === 'term') terms++;
    if (terms <= 1) glued.add(open);
  }

  const chunks: FormulaChunk[] = [];
  let depth = 0;
  let glueDepth = 0;
  const glueStack: boolean[] = [];
  kinds.forEach((k, i) => {
    const prev = i > 0 ? kinds[i - 1] : null;
    const startsChunk = chunks.length === 0 || (k === 'op' && glueDepth === 0 && prev !== 'op' && prev !== 'open');
    if (startsChunk) {
      const frac = k === 'op' && depth === 0 && expr[i] === '/' && (prev === 'close' || kinds[i + 1] === 'open');
      chunks.push({ tokens: [], depth, breakBefore: frac });
    }
    chunks[chunks.length - 1].tokens.push(i);
    if (k === 'open') {
      depth++;
      const g = glued.has(i);
      glueStack.push(g);
      if (g) glueDepth++;
    } else if (k === 'close') {
      depth = Math.max(0, depth - 1);
      if (glueStack.pop()) glueDepth--;
    }
  });
  return chunks;
}

function buildFormula(f: LiveFormula): Built {
  const slots: Slot[] = [];
  const cells: HTMLElement[] = [];
  const shown = formulaTermTexts(f.expr);
  let termNo = 0;

  // kolumna wyniku: nazwa w górnym wierszu, dół pusty
  cells.push(
    h(
      'div',
      { class: 'f-cell f-head', ...tagAttrs(f.result.tag, f.result.label) },
      h('span', { class: 'f-label' }, f.result.label),
      h('span', { class: 'f-num' }, ' '),
    ),
  );
  cells.push(h('div', { class: 'f-cell f-op f-op-first', 'aria-hidden': 'true' }, h('span', { class: 'f-label' }, '='), h('span', { class: 'f-num' }, '=')));
  // miejsce złamania wiersza, używane tylko gdy wzór nie mieści się w jednej linii
  cells.push(h('span', { class: 'f-break', 'aria-hidden': 'true' }));

  const tokenCells = f.expr.map((token) => {
    if (isTerm(token)) {
      const text = shown[termNo++];
      const num = h('span', { class: 'f-num' }, text);
      slots.push({ el: num, text });
      return h('div', { class: 'f-cell f-term', ...tagAttrs(token.tag, token.label) }, h('span', { class: 'f-label' }, token.label), num);
    }
    const wide = token === '/' || token === '=';
    return h(
      'div',
      { class: `f-cell f-op${wide ? ' f-op-wide' : ''}`, 'aria-hidden': 'true' },
      h('span', { class: 'f-label' }, token),
      h('span', { class: 'f-num' }, token),
    );
  });
  // Kawałki nierozrywalne przy zawijaniu. W jednej linii (siatka) kawałek ma display: contents,
  // więc kolumny wzoru zostają bezpośrednio w siatce — wygląd krótkich wzorów się nie zmienia.
  for (const chunk of formulaChunks(f.expr)) {
    if (chunk.breakBefore) cells.push(h('span', { class: 'f-break', 'aria-hidden': 'true' }));
    cells.push(
      h('div', { class: 'f-chunk', dataset: { depth: String(chunk.depth) } }, chunk.tokens.map((i) => tokenCells[i])),
    );
  }

  // kolumna „= wynik" w dolnym wierszu
  const resultNum = h('strong', { class: 'f-result-num' }, f.result.text);
  slots.push({ el: resultNum, text: f.result.text });
  const tail = h(
      'div',
      { class: 'f-cell f-tail', ...tagAttrs(f.result.tag, f.result.label) },
      h('span', { class: 'f-label' }, ' '),
      h('span', { class: 'f-num' }, '= ', resultNum),
  );
  tail.hidden = formulaRepeatsResult(f);
  cells.push(tail);

  const note = f.note ? h('div', { class: 'f-note rich', html: renderRichHtml(f.note) }) : null;
  const line = h('div', { class: 'f-line' }, cells);
  const root = h('div', { class: 'formula', role: 'group', 'aria-label': formulaAriaText(f) }, line, note);
  return { signature: signatureOf(f), root, line, slots, note, noteText: f.note ?? '', tail };
}

/** Wzór jako zdanie dla czytników ekranu: „częstość = … = 3 / 10 = 0,30" (bez powtórzonego „= wynik”). */
export function formulaAriaText(f: LiveFormula): string {
  const words = f.expr.map((t) => (isTerm(t) ? t.label : t)).join(' ');
  const shown = formulaTermTexts(f.expr);
  let k = 0;
  const numbers = f.expr.map((t) => (isTerm(t) ? shown[k++] : t)).join(' ');
  const base = `${f.result.label} = ${words} = ${numbers}`;
  return formulaRepeatsResult(f) ? base : `${base} = ${f.result.text}`;
}

export function createFormulaView(opts: FormulaViewOptions = {}): FormulaView {
  const element = h('div', { class: 'formulas' });
  let built: Built[] = [];
  let active: Set<string> | null = null;

  const tagOf = (target: EventTarget | null): string | null => {
    const el = target instanceof Element ? target.closest<HTMLElement>('[data-tag]') : null;
    return el && element.contains(el) ? (el.dataset.tag ?? null) : null;
  };
  let hovered: string | null = null;
  const setHovered = (tag: string | null): void => {
    if (tag === hovered) return;
    hovered = tag;
    opts.onHover?.(tag ? [tag] : null);
    paint();
  };
  element.addEventListener('pointerover', (ev) => setHovered(tagOf(ev.target)));
  element.addEventListener('pointerleave', () => setHovered(null));
  element.addEventListener('focusin', (ev) => setHovered(tagOf(ev.target)));
  element.addEventListener('focusout', () => setHovered(null));

  function paint(): void {
    for (const el of Array.from(element.querySelectorAll<HTMLElement>('[data-tag]'))) {
      const tag = el.dataset.tag!;
      el.classList.toggle('is-lit', tag === hovered || (active !== null && active.has(tag)));
    }
  }

  /**
   * Układ: najpierw próbujemy zmieścić wzór w jednej linii (nazwy łamią się wewnątrz kolumn).
   * Gdy nawet wtedy jest za szeroki, przechodzimy na zawijanie całych kolumn.
   */
  function fit(): void {
    for (const b of built) {
      b.line.classList.remove('is-wrapped');
      const chunks = Array.from(b.line.querySelectorAll<HTMLElement>(':scope > .f-chunk'));
      for (const c of chunks) c.classList.remove('is-cont');
      if (!(b.line.clientWidth > 0 && b.line.scrollWidth > b.line.clientWidth + 1)) continue;
      b.line.classList.add('is-wrapped');
      // Linia, która zaczyna się wewnątrz nawiasu, dostaje wcięcie — widać, że to ciąg dalszy nawiasu.
      // Wcięcie może przesunąć dalsze kawałki do nowej linii, więc powtarzamy, aż układ się ustali.
      for (let pass = 0; pass < 3; pass++) {
        let changed = false;
        let prevTop = -Infinity;
        for (const c of chunks) {
          const top = c.offsetTop;
          const lineStart = top > prevTop + 2 && prevTop !== -Infinity;
          prevTop = Math.max(prevTop, top);
          if (lineStart && c.dataset.depth !== '0' && !c.classList.contains('is-cont')) {
            c.classList.add('is-cont');
            changed = true;
          }
        }
        if (!changed) break;
      }
    }
  }
  let lastWidth = -1;
  let fitQueued = false;
  const observer = new ResizeObserver(() => {
    // zabezpieczenie, gdy właściciel nie zawoła destroy(): odłączony widok przestaje być obserwowany
    if (!element.isConnected && lastWidth !== -1) {
      observer.disconnect();
      return;
    }
    const w = element.clientWidth;
    if (w === lastWidth) return;
    lastWidth = w;
    // fit() zmienia wysokość obserwowanego elementu (zawijanie). Wołany wprost z obserwatora dawał w przeglądarce
    // „ResizeObserver loop completed with undelivered notifications" (zdarzenie error na window) — odkładamy go
    // do następnej klatki, poza pętlę obserwatora.
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => {
      fitQueued = false;
      fit();
    });
  });
  observer.observe(element);

  return {
    element,
    update(formulas) {
      const same = formulas.length === built.length && formulas.every((f, i) => signatureOf(f) === built[i].signature);
      if (same) {
        // ta sama budowa: podmieniamy tylko liczby (z mignięciem)
        formulas.forEach((f, i) => {
          const b = built[i];
          formulaTermTexts(f.expr).forEach((text, k) => setSlot(b.slots[k], text, true));
          setSlot(b.slots[b.slots.length - 1], f.result.text, true);
          b.tail.hidden = formulaRepeatsResult(f);
          b.root.setAttribute('aria-label', formulaAriaText(f));
          if (b.note && (f.note ?? '') !== b.noteText) {
            b.noteText = f.note ?? '';
            b.note.innerHTML = renderRichHtml(b.noteText);
          }
        });
        fit(); // dłuższa liczba może zmienić szerokość
        return;
      }
      if (hovered) setHovered(null);
      built = formulas.map(buildFormula);
      element.replaceChildren(...built.map((b) => b.root));
      element.hidden = built.length === 0;
      paint();
      fit();
    },
    setActiveTags(tags) {
      active = tags && tags.length ? new Set(tags) : null;
      paint();
    },
    destroy() {
      observer.disconnect();
      // Widok znika spod kursora (np. „Dalej” klawiszem, gdy kursor stał na składniku wzoru): pointerleave już nie
      // przyjdzie, więc wyróżnienie na scenie zostałoby na stałe. Zdejmujemy je tutaj.
      if (hovered) setHovered(null);
    },
  };
}

// ───────────────────────────── kluczowe liczby (readouts) ─────────────────────────────

export interface ReadoutsView {
  readonly element: HTMLElement;
  update(readouts: Readout[]): void;
  setActiveTags(tags: string[] | null): void;
}

/** Lista „nazwa: wartość" (piaskownica, pułapki). Wiersze z etykietą logiczną podświetlają scenę. */
export function createReadoutsView(opts: FormulaViewOptions = {}): ReadoutsView {
  const element = h('dl', { class: 'readouts' });
  let signature = '';
  let slots: Slot[] = [];
  let active: Set<string> | null = null;
  let hovered: string | null = null;

  const tagOf = (target: EventTarget | null): string | null => {
    const el = target instanceof Element ? target.closest<HTMLElement>('[data-tag]') : null;
    return el && element.contains(el) ? (el.dataset.tag ?? null) : null;
  };
  const setHovered = (tag: string | null): void => {
    if (tag === hovered) return;
    hovered = tag;
    opts.onHover?.(tag ? [tag] : null);
    paint();
  };
  element.addEventListener('pointerover', (ev) => setHovered(tagOf(ev.target)));
  element.addEventListener('pointerleave', () => setHovered(null));
  element.addEventListener('focusin', (ev) => setHovered(tagOf(ev.target)));
  element.addEventListener('focusout', () => setHovered(null));

  function paint(): void {
    for (const el of Array.from(element.querySelectorAll<HTMLElement>('[data-tag]'))) {
      const tag = el.dataset.tag!;
      el.classList.toggle('is-lit', tag === hovered || (active !== null && active.has(tag)));
    }
  }

  return {
    element,
    update(readouts) {
      const sig = readouts.map((r) => `${r.label}#${r.tag ?? ''}#${r.strong ? 1 : 0}`).join('|');
      if (sig === signature) {
        readouts.forEach((r, i) => setSlot(slots[i], r.text, true));
        return;
      }
      if (hovered) setHovered(null);
      signature = sig;
      slots = [];
      element.replaceChildren(
        ...readouts.map((r) => {
          const value = h('dd', { class: 'readout-value' }, r.text);
          slots.push({ el: value, text: r.text });
          return h(
            'div',
            { class: `readout${r.strong ? ' is-strong' : ''}`, ...tagAttrs(r.tag, r.label) },
            h('dt', { class: 'readout-label' }, r.label),
            value,
          );
        }),
      );
      element.hidden = readouts.length === 0;
      paint();
    },
    setActiveTags(tags) {
      active = tags && tags.length ? new Set(tags) : null;
      paint();
    },
  };
}
