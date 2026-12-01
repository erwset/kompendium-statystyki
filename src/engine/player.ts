/**
 * Odtwarzacz lekcji: nagłówek (numer, tytuł, pytanie), zakładki
 * Kroki → Piaskownica → Pułapki → Zadania → Ściąga i widok wybranej zakładki.
 *
 * Widoki zakładek powstają przy pierwszym otwarciu i żyją do końca lekcji (ukryte, gdy nieaktywne),
 * więc powrót do „Kroków" zastaje ten sam krok, ziarno i odpowiedzi.
 */
import type { Lesson, LessonPlayer, LessonTab, PlayerHost } from './types';
import { renderRichHtml } from './rich';
import { mountSteps, scrollIntoStrip, type StepsView } from './stepsView';
import { mountDemo } from './demoView';
import { mountTraps } from './trapsView';
import { mountTasks } from './taskView';
import { mountSheet } from './sheetView';
import { installTips } from './tips';
import { h } from './dom';

const TABS: Array<{ id: LessonTab; label: string; hint: string }> = [
  { id: 'kroki', label: 'Kroki', hint: 'Algorytm krok po kroku: co robimy i po co' },
  { id: 'piaskownica', label: 'Piaskownica', hint: 'Suwaki: sprawdź sam, co się zmienia' },
  { id: 'pulapki', label: 'Pułapki', hint: 'Kiedy to kłamie' },
  { id: 'zadania', label: 'Zadania', hint: 'Zadania z odpowiedziami i podpowiedziami' },
  { id: 'sciaga', label: 'Ściąga', hint: 'Wzory słowne, terminy, kod' },
];

interface TabView {
  panel: HTMLElement;
  refresh?(): void;
  destroy(): void;
}

export function mountLesson(root: HTMLElement, lesson: Lesson, opts: { tab: LessonTab; host: PlayerHost }): LessonPlayer {
  const { host } = opts;
  const question = h('div', { class: 'lesson-question rich' });
  const tabButtons = TABS.map((t) =>
    h(
      'a',
      {
        // Zwykłe odnośniki w <nav> (a nie role="tab"): to nawigacja adresami, a strzałki na stronie
        // przesuwają kroki lekcji — wzorzec ARIA zakładek obiecywałby strzałki między zakładkami.
        class: 'tab',
        href: `#/lekcja/${lesson.id}/${t.id}`,
        title: t.hint,
        id: `tab-${t.id}`,
        onclick: (ev: MouseEvent) => {
          // zmiana zakładki zawsze przez powłokę, żeby adres się zgadzał
          ev.preventDefault();
          host.navigate(`#/lekcja/${lesson.id}/${t.id}`);
        },
      },
      t.label,
    ),
  );
  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Części lekcji' }, tabButtons);
  const number = lesson.id.startsWith('_') ? 'galeria' : lesson.id;
  const head = h(
    'header',
    { class: 'lesson-head' },
    h(
      'div',
      { class: 'lesson-titles' },
      h('h2', { class: 'lesson-title' }, h('span', { class: 'lesson-num' }, number), ' ', lesson.title),
      question,
    ),
    tabs,
  );
  const body = h('div', { class: 'lesson-body' });
  const element = h('section', { class: 'lesson', 'aria-label': `Lekcja ${lesson.id}: ${lesson.title}` }, head, body);
  root.appendChild(element);
  const removeTips = installTips(element, (id) => host.glossary(id));

  const views = new Map<LessonTab, TabView>();
  let steps: StepsView | null = null;
  let current: LessonTab | null = null;
  let destroyed = false;

  function build(tab: LessonTab): TabView {
    const label = TABS.find((t) => t.id === tab)?.label ?? tab;
    const panel = h('div', { class: `tab-panel tab-${tab}`, role: 'region', 'aria-label': label });
    body.appendChild(panel);
    switch (tab) {
      case 'kroki': {
        const view = mountSteps(panel, lesson, host, {
          onQuestion: (html) => {
            question.innerHTML = html;
          },
        });
        steps = view;
        return { panel, destroy: () => view.destroy() };
      }
      case 'piaskownica': {
        const view = mountDemo(panel, lesson.sandbox, { seed: lesson.defaultSeed });
        return { panel, refresh: () => view.refresh(), destroy: () => view.destroy() };
      }
      case 'pulapki': {
        const view = mountTraps(panel, lesson, host);
        return { panel, refresh: () => view.refresh(), destroy: () => view.destroy() };
      }
      case 'zadania': {
        const view = mountTasks(panel, lesson, host);
        return { panel, refresh: () => view.refresh(), destroy: () => view.destroy() };
      }
      case 'sciaga': {
        const view = mountSheet(panel, lesson, host);
        return { panel, destroy: () => view.destroy() };
      }
    }
  }

  function setTab(tab: LessonTab): void {
    if (destroyed) return;
    const next = TABS.some((t) => t.id === tab) ? tab : 'kroki';
    if (next === current) return;
    current = next;
    // „Kroki" powstają zawsze (z nich pochodzi pytanie w nagłówku), nawet gdy startujemy z innej zakładki
    if (!views.has('kroki')) views.set('kroki', build('kroki'));
    if (!views.has(next)) views.set(next, build(next));
    for (const [id, view] of views) view.panel.hidden = id !== next;
    TABS.forEach((t, i) => {
      const selected = t.id === next;
      if (selected) tabButtons[i].setAttribute('aria-current', 'page');
      else tabButtons[i].removeAttribute('aria-current');
    });
    // na wąskim ekranie zakładki przewijają się w bok — wybrana ma być widoczna
    const selectedTab = tabButtons[TABS.findIndex((t) => t.id === next)];
    if (selectedTab) scrollIntoStrip(tabs, selectedTab);
    steps?.setActive(next === 'kroki');
    views.get(next)?.refresh?.();
  }

  setTab(opts.tab);
  if (question.innerHTML === '') {
    question.innerHTML = renderRichHtml(typeof lesson.question === 'string' ? lesson.question : '');
  }

  return {
    setTab,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      removeTips();
      for (const view of views.values()) view.destroy();
      views.clear();
      element.remove();
    },
  };
}
