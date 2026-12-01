/**
 * Zakładka „Pułapki" — „kiedy to kłamie".
 * Lista pułapek po lewej; wybrana pokazuje kuszącą myśl, wyjaśnienie, na co patrzeć,
 * pokaz na scenie (z własnymi suwakami) i odnośnik do metody, która problem naprawia.
 */
import type { Lesson, PlayerHost, Trap } from './types';
import { renderRichHtml } from './rich';
import { type DemoView, mountDemo } from './demoView';
import { scrollIntoStrip } from './stepsView';
import { h, setChildren } from './dom';

export interface TrapsView {
  readonly element: HTMLElement;
  refresh(): void;
  destroy(): void;
}

export function mountTraps(root: HTMLElement, lesson: Lesson, host: PlayerHost): TrapsView {
  const list = h('div', { class: 'side-list', role: 'tablist', 'aria-label': 'Pułapki', 'aria-orientation': 'horizontal' });
  const detail = h('div', { class: 'trap-detail', role: 'tabpanel' });
  const element = h('div', { class: 'traps' }, list, detail);
  root.appendChild(element);
  let demo: DemoView | null = null;
  let current = -1;

  function fixLink(trap: Trap): HTMLElement | null {
    if (!trap.fix) return null;
    const id = trap.fix.lessonId;
    const title = host.lessonTitle(id);
    const name = title ? `${id} ${title}` : `lekcja ${id}`;
    const target = host.lessonAvailable(id)
      ? h('a', { href: `#/lekcja/${id}` }, name)
      : h('span', { class: 'trap-fix-soon', title: 'Ta lekcja powstanie w kolejnych etapach' }, `${name} (jeszcze niezbudowana)`);
    return h('p', { class: 'trap-fix' }, h('strong', null, 'Co to naprawia: '), trap.fix.text, ' — ', target);
  }

  function select(i: number): void {
    if (i === current) return;
    current = i;
    demo?.destroy();
    demo = null;
    Array.from(list.children).forEach((el, k) => {
      el.setAttribute('aria-selected', String(k === i));
      (el as HTMLElement).tabIndex = k === i ? 0 : -1;
    });
    // na telefonie lista jest jednym wierszem przewijanym w bok — wybrana pułapka ma być w nim widoczna
    const chosen = list.children[i];
    if (chosen instanceof HTMLElement) scrollIntoStrip(list, chosen);
    const trap = lesson.traps[i];
    if (!trap) {
      setChildren(detail, h('p', { class: 'muted' }, 'Ta lekcja nie ma jeszcze opisanych pułapek.'));
      return;
    }
    const demoBox = h('div', { class: 'trap-demo' });
    setChildren(
      detail,
      h(
        'div',
        { class: 'trap-text' },
        h('h3', null, trap.title),
        h('blockquote', { class: 'trap-claim' }, h('span', { class: 'trap-claim-label' }, 'Kusząca myśl'), h('div', { class: 'rich', html: renderRichHtml(trap.claim) })),
        h('div', { class: 'trap-body rich', html: renderRichHtml(trap.body) }),
        trap.watch ? h('div', { class: 'trap-watch' }, h('strong', null, 'Na co patrzeć: '), h('div', { class: 'rich', html: renderRichHtml(trap.watch) })) : null,
        fixLink(trap),
      ),
      trap.demo ? demoBox : null,
    );
    detail.scrollTop = 0;
    if (trap.demo) demo = mountDemo(demoBox, trap.demo, { seed: lesson.defaultSeed });
  }

  lesson.traps.forEach((trap, i) => {
    const item = h(
      'button',
      {
        type: 'button',
        class: 'side-item',
        role: 'tab',
        onclick: () => select(i),
      },
      h('span', { class: 'side-num', 'aria-hidden': 'true' }, String(i + 1)),
      h('span', { class: 'side-title' }, trap.title),
    );
    list.appendChild(item);
  });
  list.addEventListener('keydown', (ev) => {
    // pasek jest poziomy; strzałki pionowe zostają dla przyzwyczajonych do dawnej listy bocznej
    const forward = ev.key === 'ArrowRight' || ev.key === 'ArrowDown';
    if (!forward && ev.key !== 'ArrowLeft' && ev.key !== 'ArrowUp') return;
    const n = lesson.traps.length;
    if (n === 0) return;
    const next = (current + (forward ? 1 : n - 1)) % n;
    select(next);
    (list.children[next] as HTMLElement).focus();
    ev.preventDefault();
  });
  select(0);

  return {
    element,
    refresh: () => demo?.refresh(),
    destroy() {
      demo?.destroy();
      element.remove();
    },
  };
}
