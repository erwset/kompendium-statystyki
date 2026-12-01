/**
 * Strona słownika: lista alfabetyczna po polsku z nazwą angielską, definicją, odnośnikami do lekcji,
 * tłumaczeniem „symbol → słowa" (tam, gdzie jest) i wyszukiwarką.
 */
import type { GlossaryEntry } from '../engine/types';
import { glossary } from '../content/glossary';
import { getEntry } from '../lessons/registry';
import { renderTex } from '../engine/katex';
import { h, uid } from '../engine/dom';
import { lessonHash } from './router';

export interface GlossaryPageOptions {
  /** Termin z adresu (#/slownik/<termin>) — przewijamy do niego i go wyróżniamy. */
  term?: string;
  isAvailable(lessonId: string): boolean;
}

const fold = (s: string): string => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl');

function lessonLinks(entry: GlossaryEntry, isAvailable: (id: string) => boolean): HTMLElement | null {
  if (entry.lessons.length === 0) return null;
  const items = entry.lessons.flatMap((id, i) => {
    const title = getEntry(id)?.title;
    const text = title ? `${id} ${title}` : id;
    const node = isAvailable(id)
      ? h('a', { href: lessonHash(id) }, text)
      : h('span', { class: 'muted', title: 'Ta lekcja nie jest jeszcze zbudowana' }, text);
    return i === 0 ? [node] : [', ', node];
  });
  return h('p', { class: 'gl-lessons' }, h('span', { class: 'muted' }, 'W lekcjach: '), items);
}

export function renderGlossary(root: HTMLElement, opts: GlossaryPageOptions): void {
  const sorted = [...glossary].sort((a, b) => a.pl.localeCompare(b.pl, 'pl'));
  const searchId = uid('szukaj');
  const search = h('input', {
    type: 'search',
    id: searchId,
    class: 'field gl-search',
    placeholder: 'np. częstość, seed, warunkowe',
    autocomplete: 'off',
    // klawiatura telefonu pokazuje „Szukaj” zamiast „Enter”
    enterkeyhint: 'search',
  });
  const count = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const wanted = opts.term ? fold(opts.term) : null;

  const rows = sorted.map((entry) => {
    const symbol = entry.symbol
      ? (() => {
          const tex = h('span', { class: 'gl-tex' }, entry.symbol.tex);
          void renderTex(tex, entry.symbol.tex);
          return h('p', { class: 'gl-symbol' }, h('span', { class: 'muted' }, 'Symbol: '), tex, ' — czytaj: „', entry.symbol.words, '”');
        })()
      : null;
    const el = h(
      'article',
      { class: `gl-entry${wanted !== null && fold(entry.id) === wanted ? ' is-target' : ''}`, id: `termin-${encodeURIComponent(entry.id)}`, tabindex: '-1' },
      h('h3', null, entry.pl, ' ', h('span', { class: 'gl-en', lang: 'en' }, `(${entry.en})`)),
      h('p', { class: 'gl-def' }, entry.definition),
      symbol,
      lessonLinks(entry, opts.isAvailable),
    );
    const haystack = fold(`${entry.pl} ${entry.en} ${entry.definition} ${entry.symbol?.words ?? ''}`);
    return { entry, el, haystack };
  });

  const empty = h('p', { class: 'muted', hidden: true }, 'Nic nie pasuje do wyszukiwania.');
  function filter(): void {
    const q = fold(search.value);
    let shown = 0;
    for (const row of rows) {
      const ok = q === '' || row.haystack.includes(q);
      row.el.hidden = !ok;
      if (ok) shown += 1;
    }
    empty.hidden = shown > 0;
    count.textContent = q === '' ? `Haseł: ${rows.length}` : `Pasujących haseł: ${shown} z ${rows.length}`;
  }
  search.addEventListener('input', filter);

  root.replaceChildren(
    h(
      'div',
      { class: 'page glossary' },
      h('h1', null, 'Słownik'),
      h('p', { class: 'lead' }, 'Terminy użyte w lekcjach: po polsku, po angielsku (tak nazywają je dokumentacje narzędzi) i jednym zdaniem.'),
      h('div', { class: 'gl-tools' }, h('label', { for: searchId }, 'Szukaj'), search, count),
      h('div', { class: 'gl-list' }, rows.map((r) => r.el)),
      empty,
      wanted !== null && !rows.some((r) => fold(r.entry.id) === wanted)
        ? h('p', { class: 'gl-missing' }, `Hasła „${opts.term}” nie ma jeszcze w słowniku.`)
        : null,
    ),
  );
  filter();
  const target = rows.find((r) => wanted !== null && fold(r.entry.id) === wanted);
  if (target) {
    target.el.scrollIntoView({ block: 'center' });
    target.el.focus({ preventScroll: true });
  }
}
