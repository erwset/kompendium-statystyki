/**
 * Lekkie znakowanie tekstów lekcji (RichText w types.ts) → bezpieczny HTML albo czysty tekst.
 *
 *   **pogrubienie**   *wyróżnienie*   `kod`
 *   [[termin]] albo [[termin|tekst widoczny]]   — odnośnik do słownika
 *   pusta linia = nowy akapit; pojedynczy znak nowej linii = złamanie wiersza
 *
 * Zasada bezpieczeństwa: KAŻDY znak tekstu źródłowego przechodzi przez escapeHtml, a jedyne znaczniki
 * w wyniku to te wypisane tutaj. Tekst lekcji nie może więc wstrzyknąć własnego HTML ani skryptu.
 */
import type { RichText } from './types';

export interface RichOptions {
  /** Podpowiedź (atrybut title) dla terminu ze słownika, np. definicja jednym zdaniem. */
  termTitle?: (id: string) => string | undefined;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Zamienia znaki specjalne HTML na encje — bezpieczne i w treści, i w atrybutach w cudzysłowie. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/** Klucz terminu w słowniku: małe litery, bez spacji na brzegach, pojedyncze spacje w środku. */
export function termId(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl');
}

/** Sposób zapisu poszczególnych elementów — osobny dla HTML i dla czystego tekstu. */
interface Renderer {
  text(s: string): string;
  strong(inner: string): string;
  em(inner: string): string;
  code(s: string): string;
  term(id: string, inner: string): string;
  br(): string;
}

/** Szuka zamykającej pojedynczej gwiazdki (nie będącej częścią „**"), zaczynając od `from`. */
function findClosingStar(src: string, from: number): number {
  for (let i = from; i < src.length; i++) {
    if (src[i] === '\n' && src[i + 1] === '\n') return -1;
    if (src[i] !== '*') continue;
    if (src[i + 1] === '*') {
      i += 1; // przeskocz „**"
      continue;
    }
    return i;
  }
  return -1;
}

const isSpace = (ch: string | undefined): boolean => ch === undefined || /\s/.test(ch);

/** Przetwarza znakowanie wewnątrz jednego akapitu. Niedomknięte znaczniki zostają zwykłym tekstem. */
function inline(src: string, r: Renderer): string {
  let out = '';
  let plain = '';
  const flush = (): void => {
    if (plain) {
      out += r.text(plain);
      plain = '';
    }
  };

  let i = 0;
  while (i < src.length) {
    const ch = src[i];

    // `kod` — wnętrze bez dalszego znakowania
    if (ch === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out += r.code(src.slice(i + 1, end));
        i = end + 1;
        continue;
      }
    }

    // [[termin]] / [[termin|tekst]]
    if (ch === '[' && src[i + 1] === '[') {
      const end = src.indexOf(']]', i + 2);
      if (end !== -1) {
        const inner = src.slice(i + 2, end);
        const bar = inner.indexOf('|');
        const rawId = bar === -1 ? inner : inner.slice(0, bar);
        const label = bar === -1 ? inner : inner.slice(bar + 1);
        const id = termId(rawId);
        if (id !== '' && label.trim() !== '' && !inner.includes('\n') && !inner.includes('[[')) {
          flush();
          out += r.term(id, inline(label.trim(), r));
          i = end + 2;
          continue;
        }
      }
    }

    // **pogrubienie**
    if (ch === '*' && src[i + 1] === '*') {
      const end = src.indexOf('**', i + 2);
      if (end > i + 2 && !isSpace(src[i + 2]) && !isSpace(src[end - 1])) {
        flush();
        out += r.strong(inline(src.slice(i + 2, end), r));
        i = end + 2;
        continue;
      }
    }

    // *wyróżnienie* — gwiazdka otwierająca przylega do tekstu, więc „2 * 3" zostaje mnożeniem
    if (ch === '*' && src[i + 1] !== '*' && !isSpace(src[i + 1])) {
      const end = findClosingStar(src, i + 1);
      if (end > i + 1 && !isSpace(src[end - 1])) {
        flush();
        out += r.em(inline(src.slice(i + 1, end), r));
        i = end + 1;
        continue;
      }
    }

    if (ch === '\n') {
      flush();
      out += r.br();
      i += 1;
      continue;
    }

    plain += ch;
    i += 1;
  }
  flush();
  return out;
}

/** Dzieli tekst na akapity (pusta linia między nimi); linie wewnątrz akapitu bez spacji na brzegach. */
function paragraphs(text: RichText): string[] {
  if (typeof text !== 'string') return [];
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*(?:\n[ \t]*)+/)
    .map((p) =>
      p
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '')
        .join('\n'),
    )
    .filter((p) => p !== '');
}

/**
 * Tekst ze znakowaniem → bezpieczny HTML:
 * <p>, <br>, <strong>, <em>, <code>, <a class="term" data-term="id" href="#/slownik/id">.
 * W adresie odnośnika id jest zakodowane (encodeURIComponent) — polskie litery i spacje;
 * w atrybucie data-term jest w postaci zwykłej.
 */
export function renderRichHtml(text: RichText, opts: RichOptions = {}): string {
  const html: Renderer = {
    text: escapeHtml,
    strong: (inner) => `<strong>${inner}</strong>`,
    em: (inner) => `<em>${inner}</em>`,
    code: (s) => `<code>${escapeHtml(s)}</code>`,
    term: (id, inner) => {
      const title = opts.termTitle?.(id);
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      return `<a class="term" data-term="${escapeHtml(id)}" href="#/slownik/${encodeURIComponent(id)}"${titleAttr}>${inner}</a>`;
    },
    br: () => '<br>',
  };
  return paragraphs(text)
    .map((p) => `<p>${inline(p, html)}</p>`)
    .join('');
}

/** Tekst ze znakowaniem → czysty tekst (np. do podpisów w scenie, atrybutów aria, testów). */
export function richToPlain(text: RichText): string {
  const plain: Renderer = {
    text: (s) => s,
    strong: (inner) => inner,
    em: (inner) => inner,
    code: (s) => s,
    term: (_id, inner) => inner,
    br: () => '\n',
  };
  return paragraphs(text)
    .map((p) => inline(p, plain))
    .join('\n\n');
}

/** Identyfikatory terminów słownika użytych w tekście (w kolejności wystąpienia, bez powtórek). */
export function richTerms(text: RichText): string[] {
  const found: string[] = [];
  const collector: Renderer = {
    text: () => '',
    strong: (inner) => inner,
    em: (inner) => inner,
    code: () => '',
    term: (id, inner) => {
      if (!found.includes(id)) found.push(id);
      return inner;
    },
    br: () => '',
  };
  for (const p of paragraphs(text)) inline(p, collector);
  return found;
}
