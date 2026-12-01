/**
 * Strona narzędzi (#/narzedzia): narzędzia przekrojowe ze spisu src/tools/registry.ts i słownik.
 * Jedna kolumna kart na telefonie (384 px), siatka na szerszym ekranie. Także oprawa otwartego
 * narzędzia (#/narzedzie/<id>): odnośnik powrotny i miejsce, w którym narzędzie się rysuje.
 * DOM tylko przez h() i textContent — identyfikator nieznanego narzędzia pochodzi z adresu.
 */
import '../styles/tools.css';
import { h } from '../engine/dom';
import { fmtCount } from '../engine/format';
import { glossary } from '../content/glossary';
import { hasTool, TOOLS } from '../tools/registry';
import { glossaryHash, TOOLS_HASH, toolHash } from './router';

export interface ToolsPageOptions {
  /** Identyfikator z adresu, pod którym nie ma narzędzia — pokazujemy komunikat nad listą. */
  missing?: string;
}

function card(href: string, title: string, summary: string, note?: string): HTMLElement {
  return h(
    'li',
    null,
    h(
      'a',
      { class: 'pilot-card tool-card', href },
      h(
        'span',
        { class: 'pilot-main' },
        h('span', { class: 'pilot-title' }, title),
        h('span', { class: 'pilot-why' }, summary),
        note ? h('span', { class: 'pilot-status' }, note) : null,
      ),
    ),
  );
}

/** Karty wszystkich gotowych narzędzi i słownika (strona narzędzi i strona startowa). */
export function toolCards(): HTMLElement {
  const tools = TOOLS.filter((t) => hasTool(t.id)).map((t) => card(toolHash(t.id), t.title, t.summary));
  const words = card(
    glossaryHash(),
    'Słownik',
    'Terminy z lekcji po polsku i po angielsku, z wyszukiwarką.',
    fmtCount(glossary.length, 'hasło', 'hasła', 'haseł'),
  );
  return h('ul', { class: 'pilot-list tool-list' }, tools, words);
}

export function renderToolsPage(root: HTMLElement, opts: ToolsPageOptions = {}): void {
  root.replaceChildren(
    h(
      'div',
      { class: 'page tools-page' },
      h('h1', null, 'Narzędzia'),
      opts.missing !== undefined
        ? h('p', { class: 'tools-missing', role: 'alert' }, `Nie ma narzędzia „${opts.missing}”. Wybierz jedno z listy poniżej.`)
        : null,
      h(
        'p',
        { class: 'lead' },
        'Pomoce wspólne dla całego kompendium, niezwiązane z jedną lekcją. ',
        'Otworzysz je z każdej lekcji przyciskiem „Narzędzia” w nagłówku albo ze spisu treści.',
      ),
      toolCards(),
    ),
  );
}

/** Oprawa otwartego narzędzia: odnośnik do listy i pusty element, w którym narzędzie się rysuje. */
export function toolFrame(root: HTMLElement): HTMLElement {
  const mountEl = h('div', { class: 'tool-mount' });
  root.replaceChildren(
    h(
      'div',
      { class: 'tool-page' },
      h(
        'nav',
        { class: 'tool-crumbs', 'aria-label': 'Nawigacja narzędzi' },
        h('a', { class: 'btn btn-quiet tool-back', href: TOOLS_HASH }, h('span', { 'aria-hidden': 'true' }, '← '), 'Wszystkie narzędzia'),
      ),
      mountEl,
    ),
  );
  return mountEl;
}
