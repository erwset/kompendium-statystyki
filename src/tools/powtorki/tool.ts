/**
 * Narzędzie „Powtórki”: kolejka zadań, w których padła błędna odpowiedź (zapis: ProgressStore.reviews).
 * Lista pogrupowana według lekcji, odnośnik do zakładki Zadania każdej lekcji, usuwanie pojedynczych
 * pozycji i czyszczenie całej kolejki (z potwierdzeniem w miejscu, bez okna przeglądarki).
 * Widok budowany wyłącznie przez h() i textContent — tytuły i skróty zadań pochodzą z localStorage.
 */
import './style.css';
import { h, setChildren } from '../../engine/dom';
import { entries } from '../../lessons/registry';
import type { Tool, ToolContext } from '../types';
import { groupReviews, queueSummary, tasksHash, timeAgo, type ReviewGroup, type ReviewItem } from './model';

/** Co ile odświeżać napisy „5 minut temu”. */
const TICK_MS = 60 * 1000;

const ORDER = entries.map((e) => e.id);

function mount(el: HTMLElement, ctx: ToolContext): () => void {
  const store = ctx.progress;
  let confirming = false;

  const summary = h('p', { class: 'pw-summary', 'aria-live': 'polite' });
  const listBox = h('div', { class: 'pw-list' });
  const actions = h('div', { class: 'pw-actions' });

  const root = h(
    'section',
    { class: 'pw' },
    h('h2', { class: 'pw-title' }, 'Powtórki'),
    h(
      'p',
      { class: 'pw-lead' },
      'Tu trafia każde zadanie, w którym padła błędna odpowiedź. Gdy rozwiążesz je poprawnie, samo zniknie z kolejki. ',
      'Powtórka (ang. spaced repetition — powtarzanie w odstępach) działa najlepiej, gdy wracasz do zadania po kilku godzinach albo następnego dnia, a nie od razu.',
    ),
    summary,
    actions,
    listBox,
  );
  setChildren(el, root);

  function go(hash: string) {
    return (e: MouseEvent): void => {
      e.preventDefault();
      ctx.navigate(hash);
    };
  }

  function itemView(it: ReviewItem, now: number): HTMLElement {
    const title = it.title || `Zadanie ${it.taskId}`;
    const remove = h(
      'button',
      { type: 'button', class: 'pw-btn pw-remove', 'aria-label': `Usuń z kolejki: ${title}` },
      'Usuń z kolejki',
    );
    remove.addEventListener('click', () => store.removeReview?.(it.lessonId, it.taskId));
    return h(
      'li',
      { class: 'pw-item' },
      h('p', { class: 'pw-item-title' }, title),
      it.excerpt ? h('p', { class: 'pw-item-excerpt' }, it.excerpt) : null,
      h(
        'p',
        { class: 'pw-item-when' },
        'Błędna odpowiedź: ',
        it.at > 0
          ? h('time', { datetime: new Date(it.at).toISOString(), dataset: { at: String(it.at) } }, timeAgo(it.at, now))
          : timeAgo(it.at, now),
      ),
      remove,
    );
  }

  function groupView(g: ReviewGroup, now: number): HTMLElement {
    const available = ctx.lessonAvailable(g.lessonId);
    const hash = tasksHash(g.lessonId);
    const open = available
      ? h('a', { class: 'pw-btn pw-open', href: hash, onclick: go(hash) }, 'Otwórz zadania lekcji')
      : h('p', { class: 'pw-muted' }, 'Tej lekcji nie ma już w spisie — możesz usunąć jej pozycje.');
    const headingTitle = g.title === g.lessonId ? `Lekcja ${g.lessonId}` : `${g.lessonId} · ${g.title}`;
    return h(
      'section',
      { class: 'pw-group', 'aria-label': headingTitle },
      h('h3', { class: 'pw-group-title' }, headingTitle),
      open,
      h('ul', { class: 'pw-items' }, g.items.map((it) => itemView(it, now))),
    );
  }

  function emptyView(): HTMLElement {
    const first = ORDER.find((id) => ctx.lessonAvailable(id));
    return h(
      'div',
      { class: 'pw-empty' },
      h('p', { class: 'pw-empty-title' }, 'Kolejka jest pusta — nie ma nic do powtórki.'),
      h(
        'p',
        null,
        'Rozwiązuj zadania w lekcjach (zakładka „Zadania”). Pomyłka to nie porażka, tylko wskazówka: każde zadanie z błędną odpowiedzią pojawi się tutaj, żebyś mógł do niego wrócić.',
      ),
      first
        ? h(
            'p',
            null,
            h('a', { class: 'pw-btn pw-open', href: tasksHash(first), onclick: go(tasksHash(first)) }, `Zadania lekcji ${first}`),
          )
        : null,
    );
  }

  function paintActions(hasItems: boolean): void {
    if (!hasItems) {
      confirming = false;
      setChildren(actions);
      return;
    }
    if (!confirming) {
      const clear = h('button', { type: 'button', class: 'pw-btn' }, 'Wyczyść wszystko');
      clear.addEventListener('click', () => {
        confirming = true;
        paint();
        (actions.querySelector('.pw-cancel') as HTMLElement | null)?.focus();
      });
      setChildren(actions, clear);
      return;
    }
    const yes = h('button', { type: 'button', class: 'pw-btn pw-danger' }, 'Tak, wyczyść');
    const no = h('button', { type: 'button', class: 'pw-btn pw-cancel' }, 'Anuluj');
    yes.addEventListener('click', () => {
      confirming = false;
      store.clearReviews?.();
      paint();
    });
    no.addEventListener('click', () => {
      confirming = false;
      paint();
    });
    setChildren(
      actions,
      h('div', { class: 'pw-confirm', role: 'group', 'aria-label': 'Potwierdzenie' },
        h('p', { class: 'pw-confirm-text' }, 'Usunąć wszystkie zadania z kolejki? Postęp lekcji zostanie.'),
        h('div', { class: 'pw-row' }, yes, no),
      ),
    );
  }

  function paint(): void {
    if (!store.reviews) {
      summary.textContent = 'Ta wersja zapisu postępu nie prowadzi kolejki powtórek.';
      setChildren(actions);
      setChildren(listBox);
      return;
    }
    const now = Date.now();
    const groups = groupReviews(store.reviews(), { order: ORDER, lessonTitle: (id) => ctx.lessonTitle(id) });
    summary.textContent = queueSummary(groups);
    paintActions(groups.length > 0);
    setChildren(listBox, groups.length > 0 ? groups.map((g) => groupView(g, now)) : emptyView());
  }

  paint();
  const unsubscribe = store.subscribe(paint);
  // co minutę tylko napisy „… temu” — bez przebudowy listy, więc fokus i przewinięcie zostają
  const timer = window.setInterval(() => {
    const now = Date.now();
    for (const t of listBox.querySelectorAll<HTMLElement>('time[data-at]')) {
      t.textContent = timeAgo(Number(t.dataset.at), now);
    }
  }, TICK_MS);

  return () => {
    unsubscribe();
    window.clearInterval(timer);
    setChildren(el);
  };
}

const tool: Tool = {
  id: 'powtorki',
  title: 'Powtórki',
  summary: 'Zadania, w których padła błędna odpowiedź.',
  mount,
};

export default tool;
