/**
 * Narzędzie „Ściąga wzorów”: wzory ze ściąg wszystkich lekcji na jednej stronie.
 * Moduły sheet.ts ładowane leniwie przy otwarciu (ze wskaźnikiem postępu), grupowane według części
 * i lekcji, przełącznik „słowa / symbole” (KaTeX ładowany dopiero przy symbolach, wzory rysowane,
 * gdy wjadą na ekran), wyszukiwarka po nazwie i treści, odnośnik do zakładki ściągi każdej lekcji.
 * Widok budowany przez h() i textContent; jedyny HTML to wynik renderRichHtml (wszystko ucieka przez escapeHtml).
 */
import './style.css';
import { h, setChildren, uid } from '../../engine/dom';
import { fmtCount, fmtInt } from '../../engine/format';
import { renderRichHtml } from '../../engine/rich';
import { renderTex } from '../../engine/katex';
import type { Sheet } from '../../engine/types';
import { entries, parts } from '../../lessons/registry';
import type { Tool, ToolContext } from '../types';
import {
  collectFormulas,
  countFormulas,
  filterFormulas,
  lessonIdFromPath,
  SEARCH_EXAMPLES,
  sheetHash,
  symbolCounts,
  type LessonFormulas,
  type PartFormulas,
} from './model';

const loaders = import.meta.glob<{ sheet: Sheet }>('../../lessons/*/sheet.ts');

/** Ile modułów ładujemy naraz — telefon nie dławi się setkami równoległych żądań. */
const CONCURRENCY = 12;
const SEARCH_DELAY_MS = 150;

type Mode = 'words' | 'symbols';

interface LoadResult {
  sheets: Record<string, Sheet>;
  failed: string[];
}

/** Wczytane ściągi zostają w pamięci: drugie otwarcie narzędzia jest natychmiastowe. */
let cache: LoadResult | null = null;

async function loadSheets(onProgress: (done: number, total: number) => void, alive: () => boolean): Promise<LoadResult> {
  if (cache) return cache;
  const list = Object.entries(loaders)
    .map(([path, load]) => ({ id: lessonIdFromPath(path), load }))
    .filter((x): x is { id: string; load: () => Promise<{ sheet: Sheet }> } => x.id !== null);
  const sheets: Record<string, Sheet> = {};
  const failed: string[] = [];
  let next = 0;
  let done = 0;
  onProgress(0, list.length);
  const worker = async (): Promise<void> => {
    while (next < list.length && alive()) {
      const item = list[next++];
      try {
        const mod = await item.load();
        if (mod.sheet) sheets[item.id] = mod.sheet;
        else failed.push(item.id);
      } catch (err) {
        console.error(`Nie udało się wczytać ściągi lekcji ${item.id}:`, err);
        failed.push(item.id);
      }
      done += 1;
      if (alive()) onProgress(done, list.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, worker));
  const result = { sheets, failed: failed.sort((a, b) => a.localeCompare(b, 'pl', { numeric: true })) };
  if (alive() && done === list.length) cache = result;
  return result;
}

function mount(el: HTMLElement, ctx: ToolContext): () => void {
  let disposed = false;
  let mode: Mode = 'words';
  let all: PartFormulas[] = [];
  /** Liczba zapisów symbolami w pełnych danych — żeby odróżnić „lekcja nie ma symboli” od „żaden nie pasuje”. */
  let fullSymbols = new Map<string, number>();
  let failed: string[] = [];
  let timer = 0;
  let observer: IntersectionObserver | null = null;

  // ── szkielet ──
  const progressBar = h('progress', { class: 'sw-progress', max: '1', value: '0', 'aria-label': 'Wczytywanie ściąg' });
  const progressText = h('p', { class: 'sw-muted', 'aria-live': 'polite' }, 'Wczytuję ściągi lekcji…');
  const loadingBox = h('div', { class: 'sw-loading' }, progressText, progressBar);

  const searchId = uid('sw-q');
  const searchInput = h('input', {
    id: searchId,
    class: 'sw-input',
    type: 'search',
    placeholder: `np. ${SEARCH_EXAMPLES.join(', ')}`,
    autocomplete: 'off',
    spellcheck: 'false',
    disabled: true,
  });
  const clearBtn = h('button', { class: 'sw-btn', type: 'button', disabled: true }, 'Wyczyść');

  const modeBtns: Record<Mode, HTMLButtonElement> = {
    words: h('button', { class: 'sw-btn sw-mode', type: 'button', 'aria-pressed': 'true' }, 'Słowa'),
    symbols: h('button', { class: 'sw-btn sw-mode', type: 'button', 'aria-pressed': 'false' }, 'Symbole'),
  };

  const summary = h('p', { class: 'sw-summary', 'aria-live': 'polite' });
  const jumpBox = h('nav', { class: 'sw-jump', 'aria-label': 'Przejdź do części' });
  const listBox = h('div', { class: 'sw-list' });
  const failBox = h('div', { class: 'sw-fail' });

  const root = h(
    'div',
    { class: 'sw' },
    h('h2', { class: 'sw-title' }, 'Ściąga wzorów'),
    h(
      'p',
      { class: 'sw-lead' },
      'Wzory słowne (word formulas) ze wszystkich lekcji w jednym miejscu. Liczby w uwagach pochodzą z przykładów lekcji. ',
      'Przełącz na symbole, żeby zobaczyć zapis matematyczny z odczytem słownym pod spodem.',
    ),
    loadingBox,
    h(
      'div',
      { class: 'sw-controls' },
      h('label', { class: 'sw-label', for: searchId }, 'Szukaj po nazwie, treści, numerze lub tytule lekcji'),
      h('div', { class: 'sw-row' }, searchInput, clearBtn),
      h('div', { class: 'sw-row', role: 'group', 'aria-label': 'Zapis wzorów' }, h('span', { class: 'sw-muted' }, 'Zapis:'), modeBtns.words, modeBtns.symbols),
    ),
    summary,
    jumpBox,
    listBox,
    failBox,
  );
  el.appendChild(root);

  // ── rysowanie wzorów w symbolach dopiero, gdy są blisko ekranu ──
  const pendingTex = new WeakMap<Element, string>();
  function queueTex(target: HTMLElement, tex: string): void {
    if (typeof IntersectionObserver === 'undefined') {
      void renderTex(target, tex, true);
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver(
        (items) => {
          for (const it of items) {
            if (!it.isIntersecting) continue;
            const t = pendingTex.get(it.target);
            observer?.unobserve(it.target);
            if (t !== undefined && !disposed) void renderTex(it.target as HTMLElement, t, true);
          }
        },
        { rootMargin: '400px 0px' },
      );
    }
    pendingTex.set(target, tex);
    observer.observe(target);
  }

  const lessonLink = (l: LessonFormulas): HTMLElement => {
    const title = ctx.lessonTitle(l.id) ?? l.title;
    const text = `${l.id} ${title}`;
    if (!ctx.lessonAvailable(l.id)) return h('span', { class: 'sw-lesson-link sw-off', title: 'Lekcja jeszcze niedostępna' }, text);
    const hash = sheetHash(l.id);
    return h(
      'a',
      {
        class: 'sw-lesson-link',
        href: hash,
        onclick: (e: MouseEvent) => {
          e.preventDefault();
          ctx.navigate(hash);
        },
      },
      text,
    );
  };

  function wordsView(l: LessonFormulas): HTMLElement {
    return h(
      'dl',
      { class: 'sw-words' },
      l.words.map((w) =>
        h(
          'div',
          { class: 'sw-word' },
          h('dt', { class: 'sw-name' }, w.name),
          h(
            'dd',
            { class: 'sw-dd' },
            h('span', { class: 'sw-formula' }, '= ', w.formula),
            w.note ? h('div', { class: 'sw-note rich', html: renderRichHtml(w.note) }) : null,
          ),
        ),
      ),
    );
  }

  function symbolsView(l: LessonFormulas): HTMLElement {
    return h(
      'div',
      { class: 'sw-symbols' },
      l.symbols.map((s) => {
        // do czasu narysowania widać surowy zapis TeX; ramka przewija się w bok, strona stoi
        const tex = h('div', { class: 'sw-tex scroll-x', tabindex: '0' }, s.tex);
        queueTex(tex, s.tex);
        return h('div', { class: 'sw-sym' }, tex, h('div', { class: 'sw-sym-words' }, s.words));
      }),
    );
  }

  function lessonView(l: LessonFormulas): HTMLElement {
    let body: HTMLElement;
    if (mode === 'symbols') {
      const note = (fullSymbols.get(l.id) ?? 0) > 0
        ? 'Żaden zapis symbolami tej lekcji nie pasuje do zapytania — pasujące wzory słowne:'
        : 'Ta lekcja nie ma zapisu symbolami — wzory słowne:';
      body = l.symbols.length > 0 ? symbolsView(l) : h('div', null, h('p', { class: 'sw-muted' }, note), wordsView(l));
    } else {
      body = l.words.length > 0 ? wordsView(l) : h('p', { class: 'sw-muted' }, 'Tu pasuje tylko zapis symbolami — przełącz na „Symbole”.');
    }
    return h(
      'section',
      { class: 'sw-lesson' },
      h('h4', { class: 'sw-lesson-head' }, lessonLink(l)),
      body,
      ctx.lessonAvailable(l.id)
        ? h('p', { class: 'sw-more' }, h('a', { href: sheetHash(l.id), onclick: (e: MouseEvent) => { e.preventDefault(); ctx.navigate(sheetHash(l.id)); } }, 'Cała ściąga lekcji: kod, terminy, odnośniki →'))
        : null,
    );
  }

  function render(): void {
    observer?.disconnect();
    const query = searchInput.value;
    const shown = filterFormulas(all, query);
    const c = countFormulas(shown);
    const total = countFormulas(all);
    const n = mode === 'words' ? c.words : c.symbols;
    const unit = mode === 'words' ? fmtCount(n, 'wzór słowny', 'wzory słowne', 'wzorów słownych') : fmtCount(n, 'zapis symbolami', 'zapisy symbolami', 'zapisów symbolami');
    summary.textContent =
      query.trim() === ''
        ? `${unit} z ${fmtCount(total.lessons, 'lekcji', 'lekcji', 'lekcji')} w ${fmtCount(shown.length, 'części', 'częściach', 'częściach')}.`
        : c.lessons === 0
          ? `Nic nie pasuje do „${query.trim()}”. Spróbuj krótszego słowa albo bez polskich znaków.`
          : `Pasuje: ${unit} w ${fmtCount(c.lessons, 'lekcji', 'lekcjach', 'lekcjach')} (wszystkich: ${fmtInt(mode === 'words' ? total.words : total.symbols)}).`;

    const sections = shown.map((p) =>
      h(
        'details',
        { class: 'sw-part', open: true, dataset: { part: p.id } },
        h('summary', { class: 'sw-part-head' }, `Część ${fmtInt(p.id)}. ${p.title}`, h('span', { class: 'sw-muted sw-part-count' }, ` (${fmtCount(p.lessons.length, 'lekcja', 'lekcje', 'lekcji')})`)),
        p.lessons.map(lessonView),
      ),
    );
    setChildren(listBox, sections);
    setChildren(
      jumpBox,
      shown.length > 1
        ? shown.map((p, i) =>
            h(
              'button',
              {
                class: 'sw-btn sw-chip',
                type: 'button',
                // nazwa dostępna zaczyna się od widocznego napisu (numer i pierwsze słowo), dalej pełny tytuł części
                'aria-label': `${fmtInt(p.id)}. ${p.title}`,
                onclick: () => {
                  const target = sections[i] as HTMLDetailsElement;
                  target.open = true;
                  target.scrollIntoView({ block: 'start' });
                },
              },
              `${fmtInt(p.id)}. ${p.title.split(/\s+/)[0]}`,
            ),
          )
        : null,
    );
  }

  function setMode(next: Mode): void {
    if (mode === next) return;
    mode = next;
    for (const m of ['words', 'symbols'] as const) modeBtns[m].setAttribute('aria-pressed', String(m === mode));
    render();
  }

  modeBtns.words.addEventListener('click', () => setMode('words'));
  modeBtns.symbols.addEventListener('click', () => setMode('symbols'));
  const onInput = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(render, SEARCH_DELAY_MS);
  };
  searchInput.addEventListener('input', onInput);
  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    window.clearTimeout(timer);
    render();
    searchInput.focus();
  });

  void loadSheets(
    (done, total) => {
      progressBar.max = Math.max(total, 1);
      progressBar.value = done;
      progressText.textContent = `Wczytuję ściągi lekcji: ${fmtInt(done)} z ${fmtInt(total)}…`;
    },
    () => !disposed,
  ).then((res) => {
    if (disposed) return;
    all = collectFormulas(res.sheets, { parts, entries });
    fullSymbols = symbolCounts(all);
    failed = res.failed;
    loadingBox.remove();
    searchInput.disabled = false;
    clearBtn.disabled = false;
    setChildren(
      failBox,
      failed.length > 0
        ? h('p', { class: 'sw-warn' }, `Nie udało się wczytać ściąg: ${failed.join(', ')}. Odśwież stronę, żeby spróbować jeszcze raz.`)
        : null,
    );
    render();
  });

  return () => {
    disposed = true;
    window.clearTimeout(timer);
    observer?.disconnect();
    observer = null;
    root.remove();
  };
}

const tool: Tool = {
  id: 'sciaga-wzorow',
  title: 'Ściąga wzorów',
  summary: 'Wszystkie wzory z kompendium na jednej stronie, słowami albo symbolami.',
  mount,
};

export default tool;
