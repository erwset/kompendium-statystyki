/**
 * Układ podpisów w pikselach. Podpisy sceny (LabelsSpec) mają stały rozmiar na ekranie, a położenia podaje się
 * w jednostkach sceny — te funkcje przeliczają jedno na drugie dla danej kamery i obszaru sceny.
 * Czyste funkcje bez DOM i Three.js: lekcja może ich używać w `view`.
 *
 * Założenia (jak w silniku, src/engine/stage.ts): widoczna wysokość na głębokości celu to `viewHeight`
 * (ortho) albo 2 · odległość · tg(fov / 2) (persp), powiększona tak, żeby zmieściło się `viewWidth`.
 * Punkty przy krawędziach (`framePoint`) zakładają scenę płaską: kamera patrzy wzdłuż osi z, x w prawo, y w górę.
 */
import type { CameraSpec, Vec3 } from './types';

/** Rozmiar obszaru sceny w pikselach (W × H). */
export interface PixelArea {
  W: number;
  H: number;
}

/** Typowe obszary sceny przy oknie 1440 × 900 (docs/PISANIE-LEKCJI.md, wskazówka 15). */
export const SCENE_AREA = {
  kroki: { W: 684, H: 631 },
  piaskownica: { W: 684, H: 631 },
  pulapki: { W: 667, H: 450 },
  zadania: { W: 624, H: 470 },
} as const satisfies Record<string, PixelArea>;

const DEFAULT_FOV = 40;

/** Widoczna wysokość (w jednostkach sceny, na głębokości celu) — z uwzględnieniem `viewWidth`. */
export function visibleHeight(cam: CameraSpec, area: PixelArea): number {
  let vh: number;
  if (cam.mode === 'ortho') vh = cam.viewHeight ?? 12;
  else {
    const d = Math.hypot(cam.position[0] - cam.target[0], cam.position[1] - cam.target[1], cam.position[2] - cam.target[2]);
    vh = 2 * d * Math.tan(((cam.fov ?? DEFAULT_FOV) * Math.PI) / 360);
  }
  if (cam.viewWidth !== undefined && cam.viewWidth > 0 && area.W > 0) vh = Math.max(vh, (cam.viewWidth * area.H) / area.W);
  return vh;
}

/** Ile pikseli ekranu przypada na jednostkę sceny (na głębokości celu). */
export function pixelsPerUnit(cam: CameraSpec, area: PixelArea): number {
  const vh = visibleHeight(cam, area);
  return vh > 0 ? area.H / vh : 0;
}

/** Ile jednostek sceny ma jeden piksel — np. odstęp 12 px to `12 * unitsPerPixel(cam, area)`. */
export function unitsPerPixel(cam: CameraSpec, area: PixelArea): number {
  const ppu = pixelsPerUnit(cam, area);
  return ppu > 0 ? 1 / ppu : 0;
}

/** Brzegi kadru w jednostkach sceny (scena płaska, kamera wzdłuż osi z). */
export function frameBounds(cam: CameraSpec, area: PixelArea): { left: number; right: number; top: number; bottom: number } {
  const vh = visibleHeight(cam, area);
  const vw = area.H > 0 ? (vh * area.W) / area.H : 0;
  const [cx, cy] = cam.target;
  return { left: cx - vw / 2, right: cx + vw / 2, top: cy + vh / 2, bottom: cy - vh / 2 };
}

/**
 * Punkt sceny w zadanej odległości W PIKSELACH od krawędzi kadru. Poziomo podaj `left` albo `right`,
 * pionowo `top` albo `bottom`; brak obu w danym kierunku = środek kadru. `z` — głębokość punktu (domyślnie 0).
 *   framePoint(cam, SCENE_AREA.kroki, { left: 16, top: 24 }) — 16 px od lewej i 24 px od górnej krawędzi
 */
export function framePoint(
  cam: CameraSpec,
  area: PixelArea,
  at: { left?: number; right?: number; top?: number; bottom?: number },
  z = 0,
): Vec3 {
  const b = frameBounds(cam, area);
  const u = unitsPerPixel(cam, area);
  const x = at.left !== undefined ? b.left + at.left * u : at.right !== undefined ? b.right - at.right * u : (b.left + b.right) / 2;
  const y = at.top !== undefined ? b.top - at.top * u : at.bottom !== undefined ? b.bottom + at.bottom * u : (b.top + b.bottom) / 2;
  return [x, y, z];
}
