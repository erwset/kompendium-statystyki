/**
 * Małe pomocniki do budowania DOM bez frameworka.
 * Używane przez widoki silnika (odtwarzacz, zadania, ściąga) i przez powłokę.
 */

type Child = Node | string | number | null | undefined | false;

export type Attrs = Record<string, unknown>;

/**
 * Tworzy element. Atrybuty:
 *   class / className — klasy,   html — innerHTML (tylko dla zaufanego HTML z renderRichHtml),
 *   on<zdarzenie> — nasłuch (np. onclick),   dataset: { a: 'b' },   style: { … } lub napis,
 *   wartości true/false — atrybuty logiczne,   pozostałe — setAttribute.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: Array<Child | Child[]>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) continue;
      if (key === 'class' || key === 'className') {
        el.className = String(value);
      } else if (key === 'html') {
        el.innerHTML = String(value);
      } else if (key === 'dataset') {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          if (v !== undefined && v !== null) el.dataset[k] = String(v);
        }
      } else if (key === 'style' && typeof value === 'object') {
        Object.assign(el.style, value);
      } else if (key.startsWith('on') && typeof value === 'function') {
        el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
      } else if (value === true) {
        el.setAttribute(key, '');
      } else {
        el.setAttribute(key, String(value));
      }
    }
  }
  append(el, children);
  return el;
}

export function append(parent: Node, children: Array<Child | Child[]>): void {
  for (const child of children) {
    if (Array.isArray(child)) {
      append(parent, child);
    } else if (child === null || child === undefined || child === false) {
      continue;
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

/** Usuwa całą zawartość elementu. */
export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Zamienia zawartość elementu na podane dzieci. */
export function setChildren(el: Element, ...children: Array<Child | Child[]>): void {
  clear(el);
  append(el, children);
}

/** Bezpieczne wstawienie tekstu do HTML. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Czy zdarzenie klawiatury pochodzi z pola formularza (wtedy skróty klawiszowe milczą). */
export function isFormField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Selektor elementów, które same reagują na spację (przycisk, odnośnik, element z rolą przycisku…).
 * Kontenery z tabindex="-1" (np. <main> widoku, odsłonięta podpowiedź) NIE: dostają fokus po kliknięciu
 * w ich wnętrze, ale spacji nie obsługują — skrót „spacja = odtwarzanie" ma wtedy działać.
 */
export const ACTIVATABLE_SELECTOR =
  'button, a[href], summary, select, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [tabindex]:not([tabindex="-1"])';

/** Czy element sam reaguje na spację/Enter (przycisk, odnośnik, element z rolą przycisku). */
export function isActivatable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.closest(ACTIVATABLE_SELECTOR) !== null;
}

let idCounter = 0;
/** Unikalny identyfikator do łączenia etykiet z polami (for / aria-describedby). */
export function uid(prefix = 'k'): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

/** Zestaw sprzątaczy: zbiera funkcje do wywołania przy niszczeniu widoku. */
export class Disposer {
  private items: Array<() => void> = [];
  add(fn: () => void): void {
    this.items.push(fn);
  }
  /** Nasłuch zdarzenia, który sam się wyrejestruje przy dispose(). */
  listen<T extends EventTarget>(
    target: T,
    type: string,
    handler: (ev: any) => void,
    options?: AddEventListenerOptions | boolean,
  ): void {
    target.addEventListener(type, handler as EventListener, options);
    this.items.push(() => target.removeEventListener(type, handler as EventListener, options));
  }
  dispose(): void {
    const items = this.items;
    this.items = [];
    for (let i = items.length - 1; i >= 0; i--) {
      try {
        items[i]();
      } catch (err) {
        console.error(err);
      }
    }
  }
}
