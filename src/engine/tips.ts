/**
 * Dymki pokazywane po najechaniu myszą, fokusie z klawiatury albo stuknięciu palcem:
 *   a.term[data-term]  — termin słownika: nazwa polska, angielska i definicja,
 *   [data-tip]         — dowolny krótki tekst (np. pozycja spisu treści: co pokaże scena).
 * Jeden wspólny dymek na cały dokument; nasłuch delegowany z podanego korzenia.
 *
 * Mysz i dotyk rozróżnia pointerType:
 *   mysz   — najechanie pokazuje, zjechanie albo kliknięcie chowa (jak dotąd);
 *   dotyk  — stuknięcie pokazuje, stuknięcie obok, przewinięcie albo obrót ekranu chowa.
 *            Termin słownika jest linkiem: pierwsze stuknięcie pokazuje dymek, drugie otwiera słownik.
 */
import type { GlossaryEntry } from './types';
import { h } from './dom';

let tipEl: HTMLDivElement | null = null;
let owner: Element | null = null;

const SELECTOR = 'a.term[data-term], [data-tip]';

/** Czy wskaźnik to palec lub rysik (a nie mysz). Pusty typ (np. kliknięcie z klawiatury) to nie dotyk. */
export function isTouchPointer(pointerType: string | undefined | null): boolean {
  return pointerType === 'touch' || pointerType === 'pen';
}

/** Ile ms po dotknięciu ekranu zdarzenia focus/click uznajemy za skutek tego dotknięcia. */
export const TOUCH_ECHO_MS = 800;

/**
 * Typ wskaźnika, który wywołał kliknięcie. Chrome podaje go w samym zdarzeniu click; inne przeglądarki
 * nie — wtedy bierzemy typ ostatniego wciśnięcia, o ile było przed chwilą (kliknięcie z klawiatury jest później).
 */
export function clickPointerType(
  eventType: string | undefined,
  lastDown: { type: string; at: number } | null,
  now: number,
): string {
  if (eventType) return eventType;
  if (lastDown && now - lastDown.at <= TOUCH_ECHO_MS) return lastDown.type;
  return '';
}

/**
 * Co zrobić po stuknięciu palcem:
 *   'show'   — pokazać dymek (a gdy cel jest linkiem, nie przechodzić pod adres),
 *   'follow' — dymek tego elementu już widać: drugie stuknięcie w link otwiera go,
 *   'hide'   — stuknięcie w ten sam element bez linku albo obok: schować.
 */
export function touchTapAction(s: { onTipTarget: boolean; sameAsOwner: boolean; isLink: boolean }): 'show' | 'follow' | 'hide' {
  if (!s.onTipTarget) return 'hide';
  if (!s.sameAsOwner) return 'show';
  return s.isLink ? 'follow' : 'hide';
}

function ensureTip(): HTMLDivElement {
  if (!tipEl || !tipEl.isConnected) {
    tipEl = h('div', { class: 'tip', role: 'tooltip', hidden: true });
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

function place(tip: HTMLElement, target: Element): void {
  tip.hidden = false;
  const r = target.getBoundingClientRect();
  const tw = tip.offsetWidth;
  const th = tip.offsetHeight;
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  let x = r.left;
  let y = r.bottom + 8;
  // obok elementu (spis treści): dymek nie zasłania sąsiednich pozycji listy — o ile obok jest miejsce
  if (target.hasAttribute('data-tip-side') && r.right + 10 + tw <= vw - 8) {
    x = r.right + 10;
    y = r.top;
  }
  if (x + tw > vw - 8) x = Math.max(8, vw - tw - 8);
  if (y + th > vh - 8) y = Math.max(8, r.top - th - 8);
  tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

export function hideTip(): void {
  if (tipEl) tipEl.hidden = true;
  owner = null;
}

/** Włącza dymki dla elementów wewnątrz `root`. Zwraca funkcję wyłączającą. */
export function installTips(root: HTMLElement, glossary: (id: string) => GlossaryEntry | undefined): () => void {
  /** Ostatnie wciśnięcie wskaźnika w dokumencie (do rozróżnienia myszy i dotyku w focus/click). */
  let lastDown: { type: string; at: number } | null = null;

  const findTarget = (target: EventTarget | null): Element | null => {
    const el = target instanceof Element ? target.closest(SELECTOR) : null;
    return el && root.contains(el) ? el : null;
  };

  const show = (target: EventTarget | null, byTouch = false): void => {
    const el = findTarget(target);
    if (!el) {
      if (owner && root.contains(owner)) hideTip();
      return;
    }
    if (el === owner) return;
    const tip = ensureTip();
    const termId = el.getAttribute('data-term');
    if (termId !== null && el.matches('a.term')) {
      const entry = glossary(termId);
      const more = byTouch ? h('span', { class: 'tip-more muted' }, 'Stuknij jeszcze raz, żeby otworzyć słownik.') : null;
      if (!entry) {
        tip.replaceChildren(h('span', { class: 'muted' }, 'Tego terminu nie ma jeszcze w słowniku.'));
      } else {
        tip.replaceChildren(
          h('strong', null, entry.pl, ' ', h('span', { class: 'tip-en' }, `(${entry.en})`)),
          entry.definition,
        );
      }
      if (more) tip.append(h('br'), more);
    } else {
      tip.textContent = el.getAttribute('data-tip') ?? '';
      if (!tip.textContent) {
        hideTip();
        return;
      }
    }
    owner = el;
    place(tip, el);
  };

  const recentTouch = (): boolean =>
    lastDown !== null && isTouchPointer(lastDown.type) && performance.now() - lastDown.at <= TOUCH_ECHO_MS;

  // ── mysz: najechanie ──
  const onOver = (ev: PointerEvent): void => {
    if (ev.pointerType === 'mouse') show(ev.target);
  };
  const onOut = (ev: PointerEvent): void => {
    if (ev.pointerType !== 'mouse') return;
    const related = ev.relatedTarget;
    if (owner && related instanceof Node && owner.contains(related)) return;
    if (owner && root.contains(owner)) hideTip();
  };

  // ── klawiatura: fokus (fokus po stuknięciu obsługuje click) ──
  const onFocusIn = (ev: FocusEvent): void => {
    if (recentTouch()) return;
    show(ev.target);
  };
  const onFocusOut = (ev: FocusEvent): void => {
    if (recentTouch()) return;
    const related = ev.relatedTarget;
    if (owner && related instanceof Node && owner.contains(related)) return;
    if (owner && root.contains(owner)) hideTip();
  };

  // ── stuknięcie i kliknięcie ──
  const onClick = (ev: MouseEvent): void => {
    const type = clickPointerType((ev as PointerEvent).pointerType, lastDown, performance.now());
    if (!isTouchPointer(type)) {
      hideTip(); // mysz i klawiatura: jak dotąd
      return;
    }
    const el = findTarget(ev.target);
    const action = touchTapAction({ onTipTarget: el !== null, sameAsOwner: el !== null && el === owner, isLink: el?.matches('a[href]') ?? false });
    if (action === 'show') {
      // pierwsze stuknięcie w termin: tylko dymek, bez przejścia do słownika
      if (el?.matches('a[href]')) ev.preventDefault();
      show(el, true);
    } else {
      hideTip(); // 'follow': link otworzy się sam
    }
  };

  // stuknięcie w dowolne miejsce dokumentu poza właścicielem dymka chowa dymek (także poza korzeniem)
  const onDocDown = (ev: PointerEvent): void => {
    lastDown = { type: ev.pointerType, at: performance.now() };
    if (!isTouchPointer(ev.pointerType) || !owner || !root.contains(owner)) return;
    if (ev.target instanceof Node && owner.contains(ev.target)) return;
    hideTip();
  };
  const hideOwned = (): void => {
    if (owner && root.contains(owner)) hideTip();
  };
  const key = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') hideTip();
  };

  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerout', onOut);
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('focusout', onFocusOut);
  root.addEventListener('scroll', hideTip, true);
  root.addEventListener('click', onClick);
  document.addEventListener('pointerdown', onDocDown, true);
  window.addEventListener('scroll', hideOwned, { passive: true });
  window.addEventListener('resize', hideOwned);
  window.addEventListener('keydown', key);
  return () => {
    root.removeEventListener('pointerover', onOver);
    root.removeEventListener('pointerout', onOut);
    root.removeEventListener('focusin', onFocusIn);
    root.removeEventListener('focusout', onFocusOut);
    root.removeEventListener('scroll', hideTip, true);
    root.removeEventListener('click', onClick);
    document.removeEventListener('pointerdown', onDocDown, true);
    window.removeEventListener('scroll', hideOwned);
    window.removeEventListener('resize', hideOwned);
    window.removeEventListener('keydown', key);
    if (owner && root.contains(owner)) hideTip();
  };
}
