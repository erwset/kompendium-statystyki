/**
 * Pomocniki do klatek animacji kroków (`Step.animate.frame`) — czyste funkcje bez Three.js i DOM,
 * więc lekcja może je importować. Wcześniej każda lekcja trzymała własną kopię (2.1, 2.4, 2.7, 7.1).
 *
 *   ease(p)             — wygładzenie ruchu (wolny start i koniec), p ∈ [0, 1]
 *   phase(t, a, b)      — postęp fazy [a, b] animacji w chwili t: 0 przed a, 1 po b, wygładzony
 *   mixBlocks(z, do, p) — klocki: wspólne klucze jadą po prostej, reszta gaśnie / się pojawia
 *   mixLabels(z, do, p) — to samo dla podpisów (płynne krycie, LabelItem.opacity)
 *   lerpCamera(a, b, p) — przejazd kamery (bez zmiany trybu persp/ortho w trakcie)
 */
import type { BlockItem, CameraSpec, LabelItem, Vec3 } from './types';
import { clamp01, easeInOutCubic } from './timeline';

export { clamp01 };

export const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;
export const lerp3 = (a: Vec3, b: Vec3, p: number): Vec3 => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];

/** Wygładzenie ruchu: wolny start i wolny koniec (to samo, czego silnik używa przy przejściach). */
export const ease = (p: number): number => easeInOutCubic(clamp01(p));

/** Postęp fazy [a, b] animacji w chwili t (0 przed a, 1 po b), wygładzony. */
export function phase(t: number, a: number, b: number): number {
  if (b <= a) return t >= b ? 1 : 0;
  return ease((t - a) / (b - a));
}

const size3 = (s: Vec3 | number): Vec3 => (typeof s === 'number' ? [s, s, s] : s);

/**
 * Mieszanka dwóch układów klocków w chwili p ∈ [0, 1]: wspólne klucze jadą po prostej (położenie,
 * rozmiar, krycie), klocki tylko ze „skąd" gasną, tylko z „dokąd" — pojawiają się.
 * Pozostałe pola (kolor, etykiety, lampka) bierze z układu docelowego. p ≤ 0 → `from`, p ≥ 1 → `to`.
 */
export function mixBlocks(from: BlockItem[], to: BlockItem[], p: number): BlockItem[] {
  if (p <= 0) return from;
  if (p >= 1) return to;
  const target = new Map<string | number, BlockItem>();
  for (const it of to) target.set(it.key, it);
  const seen = new Set<string | number>();
  const out: BlockItem[] = [];
  for (const a of from) {
    const b = target.get(a.key);
    if (b) {
      seen.add(a.key);
      out.push({ ...b, pos: lerp3(a.pos, b.pos, p), size: lerp3(size3(a.size), size3(b.size), p), opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, p) });
    } else {
      out.push({ ...a, opacity: (a.opacity ?? 1) * (1 - p) });
    }
  }
  for (const b of to) if (!seen.has(b.key)) out.push({ ...b, opacity: (b.opacity ?? 1) * p });
  return out;
}

/**
 * Mieszanka dwóch zestawów podpisów (jak mixBlocks): wspólne klucze jadą po prostej i biorą tekst
 * docelowy, podpisy tylko ze „skąd" gasną, tylko z „dokąd" — pojawiają się (LabelItem.opacity).
 */
export function mixLabels(from: LabelItem[], to: LabelItem[], p: number): LabelItem[] {
  if (p <= 0) return from;
  if (p >= 1) return to;
  const target = new Map<string | number, LabelItem>();
  for (const it of to) target.set(it.key, it);
  const seen = new Set<string | number>();
  const out: LabelItem[] = [];
  for (const a of from) {
    const b = target.get(a.key);
    if (b) {
      seen.add(a.key);
      out.push({ ...b, pos: lerp3(a.pos, b.pos, p), opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, p) });
    } else {
      out.push({ ...a, opacity: (a.opacity ?? 1) * (1 - p) });
    }
  }
  for (const b of to) if (!seen.has(b.key)) out.push({ ...b, opacity: (b.opacity ?? 1) * p });
  return out;
}

/**
 * Przejazd kamery w chwili p: położenie, cel, kąt widzenia, wysokość i szerokość widoku po prostej.
 * Tryb (persp/ortho) i obracanie biorę z kamery docelowej — silnik nie przechodzi płynnie między trybami,
 * więc do przejazdu „z boku → z góry" użyj kamery perspektywicznej patrzącej pionowo w dół.
 */
export function lerpCamera(a: CameraSpec, b: CameraSpec, p: number): CameraSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const out: CameraSpec = { ...b, position: lerp3(a.position, b.position, p), target: lerp3(a.target, b.target, p) };
  if (a.fov !== undefined || b.fov !== undefined) out.fov = lerp(a.fov ?? 40, b.fov ?? 40, p);
  if (a.viewHeight !== undefined && b.viewHeight !== undefined) out.viewHeight = lerp(a.viewHeight, b.viewHeight, p);
  if (a.viewWidth !== undefined && b.viewWidth !== undefined) out.viewWidth = lerp(a.viewWidth, b.viewWidth, p);
  return out;
}
