/**
 * Zegar animacji sceny.
 *
 * Nie ma tu własnej pętli: scena (stage.ts) woła `tick(teraz)` w każdej rysowanej klatce,
 * a oś czasu prosi o kolejną klatkę tylko wtedy, gdy coś jeszcze trwa (rysowanie na żądanie).
 *
 *   speed   — mnożnik prędkości (0,5 / 1 / 2),
 *   instant — tryb „bez animacji" / „ogranicz animacje": każdy ruch kończy się natychmiast.
 */

export type Ease = (t: number) => number;

export const linear: Ease = (t) => t;
export const easeInOutCubic: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic: Ease = (t) => 1 - Math.pow(1 - t, 3);

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Część przejścia, w której gasną stare podpisy; nowe pojawiają się dopiero po niej. */
export const LABEL_FADE_OUT_PART = 0.35;

/**
 * Postęp zmiany krycia PODPISU (0…1) w chwili t ∈ [0, 1] przejścia sceny. Podpisy nie przenikają się:
 * gasnący (krycie maleje) znika w pierwszych 35% przejścia, a pojawiający się (od zera) rośnie dopiero potem —
 * stary i nowy tekst nigdy nie stoją na sobie. Pozostałe zmiany krycia idą przez całe przejście.
 */
export function labelFadeProgress(opFrom: number, opTo: number, t: number): number {
  const u = clamp01(t);
  if (opTo < opFrom) return easeInOutCubic(clamp01(u / LABEL_FADE_OUT_PART));
  if (opFrom <= 0.001 && opTo > opFrom) return easeInOutCubic(clamp01((u - LABEL_FADE_OUT_PART) / (1 - LABEL_FADE_OUT_PART)));
  return easeInOutCubic(u);
}

export interface Tween {
  /** Przerwij bez dochodzenia do końca (onDone dostaje false). */
  cancel(): void;
  /** Przeskocz na koniec (ostatnie onUpdate z t = 1, onDone dostaje true). */
  finish(): void;
  readonly done: boolean;
}

interface Item extends Tween {
  duration: number;
  elapsed: number;
  started: boolean;
  onUpdate: (elapsed: number, t: number) => void;
  onDone?: (finished: boolean) => void;
  done: boolean;
}

/** Najdłuższy krok czasu jednej klatki: po zacięciu animacja nie przeskakuje połowy drogi. */
const MAX_FRAME_MS = 50;

export class Timeline {
  speed = 1;
  instant = false;
  private items = new Set<Item>();
  private lastMs = 0;

  constructor(private readonly requestFrame: () => void) {}

  /**
   * Dodaje ruch trwający `duration` sekund (przy prędkości ×1).
   * `onUpdate(elapsed, t)`: elapsed — sekundy od startu (w czasie animacji), t — ułamek 0…1.
   */
  add(
    duration: number,
    onUpdate: (elapsed: number, t: number) => void,
    onDone?: (finished: boolean) => void,
  ): Tween {
    const items = this.items;
    const item: Item = {
      duration: Math.max(0, duration),
      elapsed: 0,
      started: false,
      onUpdate,
      onDone,
      done: false,
      cancel() {
        if (item.done) return;
        item.done = true;
        items.delete(item);
        item.onDone?.(false);
      },
      finish() {
        if (item.done) return;
        item.done = true;
        items.delete(item);
        item.onUpdate(item.duration, 1);
        item.onDone?.(true);
      },
    };
    if (this.instant || item.duration <= 0) {
      item.done = true;
      onUpdate(item.duration, 1);
      onDone?.(true);
      return item;
    }
    items.add(item);
    this.requestFrame();
    return item;
  }

  /** Przesuwa wszystkie ruchy do chwili `nowMs`. Zwraca true, gdy coś jeszcze trwa. */
  tick(nowMs: number): boolean {
    if (this.items.size === 0) {
      this.lastMs = nowMs;
      return false;
    }
    const dtMs = Math.min(MAX_FRAME_MS, Math.max(0, nowMs - this.lastMs));
    this.lastMs = nowMs;
    const dt = (dtMs / 1000) * this.speed;
    for (const item of Array.from(this.items)) {
      if (item.done) continue;
      if (!item.started) {
        // Pierwsza klatka ruchu: start od zera, żeby nie zgubić początku po długim przeliczeniu.
        item.started = true;
        item.elapsed = 0;
      } else {
        item.elapsed += dt;
      }
      if (this.instant || item.elapsed >= item.duration) {
        item.finish();
      } else {
        item.onUpdate(item.elapsed, item.elapsed / item.duration);
      }
    }
    return this.items.size > 0;
  }

  get active(): boolean {
    return this.items.size > 0;
  }

  finishAll(): void {
    for (const item of Array.from(this.items)) item.finish();
  }

  cancelAll(): void {
    for (const item of Array.from(this.items)) item.cancel();
  }
}
