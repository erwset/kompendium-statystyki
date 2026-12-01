/**
 * Drabinka trzech podpowiedzi odsłanianych po kolei:
 * wskazówka → częściowe rozwiązanie → pełne rozwiązanie krok po kroku.
 */
import type { Hints } from './types';
import { renderRichHtml } from './rich';
import { h } from './dom';

export interface HintsView {
  readonly element: HTMLElement;
  /** Ile podpowiedzi odsłonięto (0…3). */
  used(): number;
}

const NAMES = ['Wskazówka', 'Częściowe rozwiązanie', 'Pełne rozwiązanie'];

export function createHints(hints: Hints, onReveal?: (used: number) => void): HintsView {
  let used = 0;
  const list = h('ol', { class: 'hints-list' });
  const button = h('button', { type: 'button', class: 'btn btn-small' });
  const label = (): void => {
    if (used >= hints.length) {
      button.hidden = true;
    } else {
      button.textContent = `Pokaż podpowiedź ${used + 1} z ${hints.length}: ${NAMES[used].toLowerCase()}`;
    }
  };
  button.addEventListener('click', () => {
    if (used >= hints.length) return;
    const item = h(
      'li',
      { class: 'hint', tabindex: '-1' },
      h('span', { class: 'hint-name' }, NAMES[used]),
      h('div', { class: 'rich', html: renderRichHtml(hints[used]) }),
    );
    list.appendChild(item);
    used += 1;
    label();
    item.focus();
    onReveal?.(used);
  });
  label();
  const element = h('div', { class: 'hints' }, list, button);
  return { element, used: () => used };
}
