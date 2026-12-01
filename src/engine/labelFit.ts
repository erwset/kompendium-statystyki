/**
 * Podpisy sceny na wąskim ekranie (telefon). Scena zmniejsza się do szerokości ekranu, a tekst podpisów nie,
 * więc podpisy zaczynają na siebie nachodzić. Dwie rzeczy:
 *  1. `labelZoom` — lekko pomniejsza podpisy na wąskiej scenie (nie mniej niż do 80%, żeby dało się czytać);
 *  2. `declutterLabels` — gdy podpisy nadal nachodzą, ukrywa te mniej ważne (najpierw podziałki osi),
 *     zostawiając ważniejsze w całości. Działa przy każdej szerokości (na tablecie pionowo też zdarzały się
 *     gęste osie), ale na szerokiej scenie zwykle nie ma czego ukrywać.
 */

/** Szerokość sceny (px), od której podpisy mają pełny rozmiar. */
export const ZOOM_REF_WIDTH = 560;
/** Najmniejsze pomniejszenie podpisów. */
export const ZOOM_MIN = 0.8;
/** Klasa ukrytego podpisu (visibility: hidden — układ się nie zmienia). */
export const CLASH_CLASS = 'sl-clash';

export function labelZoom(stageWidth: number): number {
  if (!(stageWidth > 0) || stageWidth >= ZOOM_REF_WIDTH) return 1;
  return Math.max(ZOOM_MIN, Math.round((stageWidth / ZOOM_REF_WIDTH) * 100) / 100);
}

/** Ważność podpisu według stylu: wartości i tytuły zostają, podziałki osi ustępują pierwsze. */
export function labelPriority(className: string): number {
  const cls = ` ${className} `;
  if (cls.includes(' sl-value ')) return 5;
  if (cls.includes(' sl-title ')) return 4;
  if (cls.includes(' sl-tick ')) return 0;
  if (cls.includes(' sl-muted ')) return 1;
  if (cls.includes(' sl-axis-title ')) return 2;
  return 3;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function hits(a: Box, b: Box, gap: number): boolean {
  return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
}

/**
 * Które podpisy pokazać: zachłannie od najważniejszych, przy równej ważności w kolejności podania.
 * Podpis, który nachodzi na już pokazany, jest ukrywany. Zwraca tablicę „pokaż/ukryj” w kolejności wejścia.
 * `gap` ujemny: ramki mogą zachodzić o kilka pikseli (to wewnętrzny odstęp podpisu, tekst się jeszcze nie styka).
 */
export function pickVisible(items: readonly { box: Box; prio: number }[], gap = -3): boolean[] {
  const order = items.map((_, i) => i).sort((a, b) => items[b].prio - items[a].prio || a - b);
  const kept: Box[] = [];
  const show = new Array<boolean>(items.length).fill(false);
  for (const i of order) {
    const box = items[i].box;
    if (kept.some((k) => hits(box, k, gap))) continue;
    kept.push(box);
    show[i] = true;
  }
  return show;
}

/** Przerzedza podpisy w warstwie podpisów sceny (element z CSS2DRenderer). */
export function declutterLabels(root: HTMLElement): void {
  const outers: HTMLElement[] = [];
  const items: { box: Box; prio: number }[] = [];
  for (const outer of root.querySelectorAll<HTMLElement>('.sl')) {
    const inner = outer.firstElementChild as HTMLElement | null;
    const op = outer.style.opacity;
    const shown = outer.style.display !== 'none' && (op === '' || Number(op) > 0.05) && inner !== null && inner.textContent !== '';
    if (!shown) {
      outer.classList.remove(CLASH_CLASS);
      continue;
    }
    const r = inner.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    outers.push(outer);
    items.push({ box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, prio: labelPriority(inner.className) });
  }
  const show = pickVisible(items);
  outers.forEach((outer, i) => outer.classList.toggle(CLASH_CLASS, !show[i]));
}
