/**
 * Zakładka „Ściąga": wzory słowne (opcjonalnie także w symbolach), terminy PL–EN,
 * kod w Pythonie / SQL (BigQuery) / C# z przyciskiem „kopiuj", odnośniki.
 */
import type { CodeSnippet, Lesson, PlayerHost } from './types';
import { renderRichHtml } from './rich';
import { renderTex } from './katex';
import { h, setChildren, uid } from './dom';

export interface SheetView {
  readonly element: HTMLElement;
  destroy(): void;
}

type Lang = 'python' | 'sql' | 'csharp';
const LANGS: Array<{ id: Lang; label: string }> = [
  { id: 'python', label: 'Python' },
  { id: 'sql', label: 'SQL (BigQuery)' },
  { id: 'csharp', label: 'C#' },
];

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // starszy sposób, gdy przeglądarka nie daje dostępu do schowka
    // (np. strona otwarta na telefonie po zwykłym http w sieci domowej — tam navigator.clipboard nie istnieje);
    // readonly, żeby na telefonie nie wyskakiwała klawiatura
    const area = h('textarea', { class: 'sr-only', 'aria-hidden': 'true', readonly: true, tabindex: '-1' });
    area.value = text;
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

function snippet(s: CodeSnippet): HTMLElement {
  const button = h('button', { type: 'button', class: 'btn btn-small code-copy', title: `Kopiuj do schowka: ${s.title}` }, 'Kopiuj');
  // komunikat dla czytnika ekranu (napis na przycisku zmienia się tylko na chwilę)
  const status = h('span', { class: 'sr-only', role: 'status' });
  // Blok kodu przewija się w bok we własnej ramce (.code-pre ma overflow-x: auto), a strona stoi.
  const pre = h('pre', { class: 'code-pre', tabindex: '0' }, h('code', null, s.code));
  let timer = 0;
  button.addEventListener('click', () => {
    // kopiujemy dokładnie to, co widać w bloku (textContent, bez znaczników)
    void copyText(pre.textContent ?? '').then((ok) => {
      const text = ok ? 'Skopiowano ✓' : 'Nie udało się skopiować';
      button.textContent = text;
      status.textContent = ok ? `Skopiowano: ${s.title}` : text;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        button.textContent = 'Kopiuj';
        status.textContent = '';
      }, 1800);
    });
  });
  return h(
    'figure',
    { class: 'code' },
    h('figcaption', { class: 'code-head' }, h('span', { class: 'code-title' }, s.title), button, status),
    pre,
    s.note ? h('div', { class: 'code-note rich', html: renderRichHtml(s.note) }) : null,
  );
}

export function mountSheet(root: HTMLElement, lesson: Lesson, host: PlayerHost): SheetView {
  const sheet = lesson.sheet;

  // ── wzory słowne i przełącznik „w symbolach" ──
  const symbolsBox = h('div', { class: 'sheet-symbols', hidden: true });
  let symbolsBuilt = false;
  const toggleId = uid('sym');
  const toggle = h('input', { type: 'checkbox', id: toggleId, role: 'switch', class: 'ctl-switch' });
  toggle.addEventListener('change', () => {
    symbolsBox.hidden = !toggle.checked;
    if (toggle.checked && !symbolsBuilt) {
      symbolsBuilt = true;
      setChildren(
        symbolsBox,
        h('p', { class: 'muted small' }, 'Te same wzory zapisane symbolami. Pod każdym — jak go przeczytać słowami.'),
        (sheet.symbols ?? []).map((s) => {
          const tex = h('div', { class: 'sym-tex' }, s.tex);
          void renderTex(tex, s.tex, true);
          return h('div', { class: 'sym' }, tex, h('div', { class: 'sym-words' }, s.words));
        }),
      );
    }
  });
  const hasSymbols = !!sheet.symbols && sheet.symbols.length > 0;
  const words = h(
    'section',
    { class: 'sheet-block' },
    h(
      'div',
      { class: 'sheet-head' },
      h('h3', null, 'Wzory słowne'),
      hasSymbols ? h('label', { for: toggleId, class: 'ctl-toggle-label' }, toggle, h('span', null, 'Pokaż też w symbolach')) : null,
    ),
    h(
      'dl',
      { class: 'sheet-words' },
      sheet.words.map((w) =>
        h(
          'div',
          { class: 'word' },
          h('dt', null, w.name),
          h('dd', null, h('span', { class: 'word-formula' }, '= ', w.formula), w.note ? h('div', { class: 'word-note rich', html: renderRichHtml(w.note) }) : null),
        ),
      ),
    ),
    symbolsBox,
  );

  // ── terminy ──
  const english = h(
    'section',
    { class: 'sheet-block' },
    h('h3', null, 'Terminy po polsku i po angielsku'),
    // tabela w ramce przewijanej w bok: na wąskim ekranie przewija się tabela, a nie cała strona
    h(
      'div',
      { class: 'scroll-x sheet-table-wrap' },
      h(
        'table',
        { class: 'sheet-table' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'po polsku'), h('th', { scope: 'col' }, 'po angielsku'))),
        h('tbody', null, sheet.english.map((e) => h('tr', null, h('td', null, e.pl), h('td', { lang: 'en' }, e.en)))),
      ),
    ),
  );

  // ── kod ──
  const codeBox = h('div', { class: 'code-list', role: 'tabpanel' });
  let lang: Lang = 'python';
  // Zakładka języka jest tylko wtedy, gdy lekcja ma w nim przykłady (C# jest opcjonalny).
  const langs = LANGS.filter(({ id }) => (sheet[id]?.length ?? 0) > 0 || id !== 'csharp');
  const tabs = langs.map(({ id, label }) =>
    h('button', { type: 'button', class: 'tab', role: 'tab', onclick: () => showLang(id) }, label, ' ', h('span', { class: 'muted small' }, `(${sheet[id]?.length ?? 0})`)),
  );
  function showLang(next: Lang): void {
    lang = next;
    tabs.forEach((t, i) => t.setAttribute('aria-selected', String(langs[i].id === lang)));
    const list = sheet[lang] ?? [];
    setChildren(codeBox, list.length ? list.map(snippet) : h('p', { class: 'muted' }, 'Brak przykładów w tym języku.'));
  }
  showLang(lang);
  const code = h(
    'section',
    { class: 'sheet-block' },
    h('h3', null, 'Kod'),
    h('div', { class: 'tabs tabs-small', role: 'tablist', 'aria-label': 'Język przykładów' }, tabs),
    codeBox,
  );

  // ── odnośniki ──
  const links =
    sheet.links.length > 0
      ? h(
          'section',
          { class: 'sheet-block' },
          h('h3', null, 'Dalej'),
          h(
            'ul',
            { class: 'sheet-links' },
            sheet.links.map((l) => {
              if (l.lessonId) {
                const title = host.lessonTitle(l.lessonId);
                const text = `${l.label}${title ? ` — ${l.lessonId} ${title}` : ''}`;
                return h(
                  'li',
                  null,
                  host.lessonAvailable(l.lessonId)
                    ? h('a', { href: `#/lekcja/${l.lessonId}` }, text)
                    : h('span', { class: 'muted', title: 'Ta lekcja powstanie w kolejnych etapach' }, `${text} (jeszcze niezbudowana)`),
                );
              }
              if (l.url) return h('li', null, h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.label, ' ↗'));
              return h('li', null, l.label);
            }),
          ),
        )
      : null;

  const element = h('div', { class: 'sheet' }, words, english, code, links);
  root.appendChild(element);
  return {
    element,
    destroy() {
      element.remove();
    },
  };
}
