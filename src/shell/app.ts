/**
 * Powłoka aplikacji: nagłówek, zwijany spis treści po lewej, a reszta ekranu dla bieżącego widoku
 * (strona startowa, lekcja, słownik, lista narzędzi, narzędzie). Adres po znaku # decyduje, co widać (router.ts).
 * Narzędzia przekrojowe (src/tools/) ładują się dopiero przy otwarciu; toolHost.ts pilnuje,
 * żeby przy każdej zmianie adresu zadziałała funkcja sprzątająca otwartego narzędzia.
 */
import type { LessonPlayer, PlayerHost } from '../engine/types';
import { mountLesson } from '../engine/player';
import { installTips } from '../engine/tips';
import { h } from '../engine/dom';
import { findTerm } from '../content/glossary';
import { getEntry } from '../lessons/registry';
import { hasLesson, loadLesson } from '../lessons/loaders';
import { createProgressStore } from './progress';
import { getMotion, getTheme, initPrefs, readSetting, setMotion, setTheme, writeSetting } from './prefs';
import { getTool, loadTool } from '../tools/registry';
import type { ToolContext } from '../tools/types';
import { glossaryHash, lessonHash, parseHash, TOOLS_HASH, type Route } from './router';
import { createToc, TOC_GLOSSARY, TOC_TOOLS } from './toc';
import { renderHome } from './home';
import { renderGlossary } from './glossaryPage';
import { renderToolsPage, toolFrame } from './toolsPage';
import { createToolHost } from './toolHost';

const APP_TITLE = 'Kompendium statystyki dla telemetrii 3D';
/** Poniżej tej szerokości okna spis treści startuje zwinięty. */
const NARROW = 1180;

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function startApp(root: HTMLElement): void {
  initPrefs();
  const progress = createProgressStore(storage());

  // Lekcja jest dostępna, gdy istnieje jej moduł (src/lessons/<id>/lesson.ts) i jest w spisie albo jest galerią (_demo).
  const isAvailable = (id: string): boolean => hasLesson(id) && (getEntry(id) !== undefined || id.startsWith('_'));

  const host: PlayerHost = {
    progress,
    glossary: findTerm,
    lessonTitle: (id) => getEntry(id)?.title,
    lessonAvailable: isAvailable,
    navigate: (hash) => {
      if (window.location.hash !== hash) window.location.hash = hash;
    },
  };

  // ── nagłówek ──
  const tocToggle = h(
    'button',
    { type: 'button', class: 'btn btn-quiet head-btn', 'aria-controls': 'spis', 'aria-label': 'Pokaż lub ukryj spis treści' },
    h('span', { class: 'icon', 'aria-hidden': 'true' }, '☰'),
    h('span', { class: 'head-btn-text' }, 'Spis treści'),
  );
  const themeIcon = h('span', { class: 'icon', 'aria-hidden': 'true' });
  const themeText = h('span', { class: 'head-btn-text' });
  const themeBtn = h('button', { type: 'button', class: 'btn btn-quiet head-btn' }, themeIcon, themeText);
  const motionBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-quiet head-btn',
      'aria-label': 'Ogranicz animacje',
      title: 'Wyłącza płynne przejścia: każda zmiana pojawia się od razu',
    },
    h('span', { class: 'icon', 'aria-hidden': 'true' }, '◌'),
    h('span', { class: 'head-btn-text' }, 'Ogranicz animacje'),
  );
  const toolsLink = h(
    'a',
    { class: 'btn btn-quiet head-btn', href: TOOLS_HASH, 'aria-label': 'Narzędzia', title: 'Narzędzia przekrojowe i słownik' },
    // U+FE0E: znak tekstowy, nie kolorowe emoji (Android)
    h('span', { class: 'icon', 'aria-hidden': 'true' }, '\u2692\uFE0E'),
    h('span', { class: 'head-btn-text' }, 'Narzędzia'),
  );
  const glossaryLink = h(
    'a',
    { class: 'btn btn-quiet head-btn', href: glossaryHash(), 'aria-label': 'Słownik' },
    h('span', { class: 'icon', 'aria-hidden': 'true' }, 'Aa'),
    h('span', { class: 'head-btn-text' }, 'Słownik'),
  );
  const header = h(
    'header',
    { class: 'app-head' },
    tocToggle,
    // na telefonie (shell.css) zostaje krótki tytuł; nazwę odnośnika zawsze daje aria-label
    h(
      'a',
      { class: 'app-title', href: '#/', 'aria-label': `${APP_TITLE} — strona startowa` },
      h('span', { class: 'app-title-long' }, 'Kompendium statystyki'),
      h('span', { class: 'app-title-short' }, 'Statystyka'),
      h('span', { class: 'app-sub' }, 'dla telemetrii 3D'),
    ),
    h('div', { class: 'app-head-right' }, toolsLink, glossaryLink, themeBtn, motionBtn),
  );

  function paintPrefs(): void {
    const dark = getTheme() === 'dark';
    themeIcon.textContent = dark ? '☾' : '☀';
    themeText.textContent = dark ? 'Motyw ciemny' : 'Motyw jasny';
    themeBtn.setAttribute('aria-label', `Motyw: ${dark ? 'ciemny' : 'jasny'}. Przełącz na ${dark ? 'jasny' : 'ciemny'}.`);
    themeBtn.title = `Przełącz na motyw ${dark ? 'jasny' : 'ciemny'}`;
    motionBtn.setAttribute('aria-pressed', String(getMotion() === 'reduced'));
  }
  themeBtn.addEventListener('click', () => {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
    paintPrefs();
  });
  motionBtn.addEventListener('click', () => {
    setMotion(getMotion() === 'reduced' ? 'full' : 'reduced');
    paintPrefs();
  });
  paintPrefs();

  // ── spis treści i widok ──
  // Szerokie okno: spis treści zajmuje lewą kolumnę, a wybór (otwarty/zwinięty) jest zapamiętywany.
  // Wąskie okno (telefon, tablet pionowo): spis to wysuwany panel nad widokiem z przyciemnionym tłem.
  // Startuje zwinięty; zamyka go stuknięcie w tło, przycisk ✕, klawisz Esc i wybór lekcji.
  const narrowQuery = window.matchMedia(`(max-width: ${NARROW}px)`);
  let wideOpen = readSetting('spis') !== '0';
  let narrowOpen = false;

  const toc = createToc({ progress, isAvailable, onClose: () => closeDrawer('toggle') });
  toc.element.id = 'spis';
  const view = h('main', { class: 'app-view', id: 'widok', tabindex: '-1' });
  const backdrop = h('div', { class: 'toc-backdrop', 'aria-hidden': 'true' });
  const body = h('div', { class: 'app-body' }, toc.element, backdrop, view);
  root.replaceChildren(header, body);
  installTips(root, findTerm);

  function paintToc(): void {
    const narrow = narrowQuery.matches;
    const open = narrow ? narrowOpen : wideOpen;
    const drawer = narrow && narrowOpen;
    body.classList.toggle('is-toc-closed', !open);
    body.classList.toggle('is-toc-drawer', drawer);
    // panel zasłania widok: treść pod nim nie łapie fokusu ani stuknięć
    if (drawer) view.setAttribute('inert', '');
    else view.removeAttribute('inert');
    tocToggle.setAttribute('aria-expanded', String(open));
  }

  function openDrawer(): void {
    narrowOpen = true;
    paintToc();
    toc.revealCurrent();
    toc.focusStart();
  }

  /** Zamyka wysuwany spis; fokus wraca na przycisk ☰ albo (po wyborze lekcji) do widoku. */
  function closeDrawer(focusTo: 'toggle' | 'view' | null): void {
    if (!narrowOpen) return;
    const hadFocus = toc.element.contains(document.activeElement);
    narrowOpen = false;
    paintToc();
    if (focusTo === 'toggle' || (focusTo === null && hadFocus)) tocToggle.focus({ preventScroll: true });
    else if (focusTo === 'view') view.focus({ preventScroll: true });
  }

  tocToggle.addEventListener('click', () => {
    if (narrowQuery.matches) {
      if (narrowOpen) closeDrawer('toggle');
      else openDrawer();
      return;
    }
    wideOpen = !wideOpen;
    writeSetting('spis', wideOpen ? '1' : '0');
    paintToc();
  });
  backdrop.addEventListener('click', () => closeDrawer('toggle'));
  // Wybór lekcji w panelu chowa go — także wtedy, gdy to ta sama lekcja (adres się nie zmienia, więc onRoute nie ruszy).
  toc.element.addEventListener('click', (ev) => {
    if (!narrowQuery.matches || !(ev.target instanceof Element)) return;
    if (ev.target.closest('a[href]')) closeDrawer('view');
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented || !narrowQuery.matches || !narrowOpen) return;
    ev.preventDefault();
    closeDrawer('toggle');
  });
  narrowQuery.addEventListener('change', () => {
    closeDrawer(null);
    paintToc();
  });
  paintToc();

  // ── widoki ──
  let player: LessonPlayer | null = null;
  let playerLessonId: string | null = null;
  let navToken = 0;

  function unmountLesson(): void {
    player?.destroy();
    player = null;
    playerLessonId = null;
  }

  const tools = createToolHost();

  function message(title: string, text: string, back: { href: string; text: string } = { href: '#/', text: '← Wróć na stronę startową' }): void {
    view.replaceChildren(
      h('div', { class: 'page' }, h('h1', null, title), h('p', { class: 'lead' }, text), h('p', null, h('a', { href: back.href }, back.text))),
    );
  }

  /** Wyróżnia w nagłówku przycisk bieżącej strony (Narzędzia / Słownik). */
  function markHead(current: 'tools' | 'glossary' | null): void {
    for (const [el, key] of [
      [toolsLink, 'tools'],
      [glossaryLink, 'glossary'],
    ] as const) {
      if (key === current) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    }
  }

  async function showTool(route: Extract<Route, { name: 'tool' }>): Promise<void> {
    const entry = getTool(route.id);
    const name = entry?.title ?? route.id;
    document.title = `${name} — ${APP_TITLE}`;
    const loading = h('p', { class: 'muted', role: 'status' }, 'Wczytuję narzędzie…');
    const mountEl = toolFrame(view);
    mountEl.append(loading);
    view.scrollTop = 0;
    const ctx: ToolContext = {
      navigate: host.navigate,
      lessonAvailable: isAvailable,
      lessonTitle: (id) => getEntry(id)?.title,
      progress,
      arg: route.arg,
    };
    // narzędzie dostaje pusty element; napis „Wczytuję…” znika tuż przed montowaniem
    const result = await tools.open(
      route.id,
      mountEl,
      ctx,
      async (id) => {
        const tool = await loadTool(id);
        loading.remove();
        return tool;
      },
    );
    if (result.kind === 'stale') return; // w międzyczasie zmienił się adres
    if (result.kind === 'missing') {
      renderToolsPage(view, { missing: route.id });
      document.title = `Narzędzia — ${APP_TITLE}`;
      return;
    }
    if (result.kind === 'error') {
      tools.leave();
      console.error(result.error);
      message('Nie udało się wczytać narzędzia', 'Szczegóły błędu są w konsoli przeglądarki.', { href: TOOLS_HASH, text: '← Wróć do listy narzędzi' });
      return;
    }
  }

  async function showLesson(route: Extract<Route, { name: 'lesson' }>): Promise<void> {
    const entry = getEntry(route.id);
    const title = entry?.title;
    if (player && playerLessonId === route.id) {
      player.setTab(route.tab);
      return;
    }
    const token = ++navToken;
    unmountLesson();
    toc.setCurrent(route.id);
    if (!isAvailable(route.id)) {
      document.title = APP_TITLE;
      message(
        title ? `${route.id} ${title}` : 'Nie ma takiej lekcji',
        title ? 'Ta lekcja jest zaplanowana, ale jeszcze niezbudowana.' : `Lekcja „${route.id}” nie istnieje.`,
      );
      return;
    }
    view.replaceChildren(h('div', { class: 'page' }, h('p', { class: 'muted', role: 'status' }, 'Wczytuję lekcję…')));
    try {
      const lesson = await loadLesson(route.id);
      if (token !== navToken) return; // w międzyczasie zmienił się adres
      if (!lesson) {
        message('Nie ma takiej lekcji', `Lekcja „${route.id}” nie istnieje.`);
        return;
      }
      view.replaceChildren();
      player = mountLesson(view, lesson, { tab: route.tab, host });
      playerLessonId = route.id;
      document.title = `${lesson.id.startsWith('_') ? '' : `${lesson.id} `}${lesson.title} — ${APP_TITLE}`;
    } catch (err) {
      if (token !== navToken) return;
      console.error(err);
      message('Nie udało się wczytać lekcji', 'Szczegóły błędu są w konsoli przeglądarki.');
    }
  }

  function onRoute(): void {
    const route = parseHash(window.location.hash);
    closeDrawer('view'); // w wąskim oknie spis zasłania widok — po wyborze strony go chowamy
    // każda zmiana adresu zwalnia otwarte narzędzie (scena, timery, nasłuchy) i porzuca trwające ładowanie
    tools.leave();
    markHead(route.name === 'tools' || route.name === 'tool' ? 'tools' : route.name === 'glossary' ? 'glossary' : null);
    if (route.name === 'lesson') {
      void showLesson(route);
      return;
    }
    navToken += 1;
    unmountLesson();
    if (route.name === 'tool') {
      toc.setCurrentTool(route.id);
      void showTool(route);
      return;
    }
    if (route.name === 'glossary') {
      toc.setCurrentTool(TOC_GLOSSARY);
      document.title = `Słownik — ${APP_TITLE}`;
      renderGlossary(view, { term: route.term, isAvailable });
    } else if (route.name === 'tools') {
      toc.setCurrentTool(TOC_TOOLS);
      document.title = `Narzędzia — ${APP_TITLE}`;
      renderToolsPage(view, { missing: route.missing });
    } else {
      toc.setCurrent(null);
      document.title = APP_TITLE;
      renderHome(view, { progress, isAvailable });
    }
    view.scrollTop = 0;
  }

  window.addEventListener('hashchange', onRoute);
  onRoute();

  // odnośnik do lekcji-galerii tylko w trybie deweloperskim (nie należy do spisu treści)
  if (import.meta.env.DEV && hasLesson('_demo')) {
    header.querySelector('.app-head-right')?.prepend(
      h(
        'a',
        { class: 'btn btn-quiet head-btn', href: lessonHash('_demo'), title: 'Lekcja-galeria do sprawdzania silnika', 'aria-label': 'Galeria silnika' },
        h('span', { class: 'icon', 'aria-hidden': 'true' }, '◇'),
        h('span', { class: 'head-btn-text' }, 'Galeria silnika'),
      ),
    );
  }
}
