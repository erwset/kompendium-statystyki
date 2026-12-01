/**
 * Przeliczanie pikseli na jednostki sceny (src/engine/pixels.ts).
 */
import { describe, expect, it } from 'vitest';
import { framePoint, frameBounds, pixelsPerUnit, SCENE_AREA, unitsPerPixel, visibleHeight } from '../../src/engine/pixels';
import type { CameraSpec } from '../../src/engine/types';

const ortho = (viewHeight: number, viewWidth?: number): CameraSpec => ({ mode: 'ortho', position: [1, 2, 30], target: [1, 2, 0], viewHeight, viewWidth });

describe('pixels — jednostki sceny a piksele', () => {
  it('ortho: wysokość z viewHeight, a gdy viewWidth nie mieści się — z szerokości', () => {
    const a = { W: 600, H: 400 };
    expect(visibleHeight(ortho(10), a)).toBe(10);
    expect(pixelsPerUnit(ortho(10), a)).toBe(40);
    expect(unitsPerPixel(ortho(10), a)).toBe(1 / 40);
    // 30 jednostek szerokości przy proporcjach 3:2 wymaga wysokości 20
    expect(visibleHeight(ortho(10, 30), a)).toBe(20);
    expect(pixelsPerUnit(ortho(10, 30), a)).toBe(20);
    expect(visibleHeight(ortho(10, 12), a)).toBe(10);
  });

  it('persp: wysokość na głębokości celu z odległości i kąta widzenia', () => {
    const cam: CameraSpec = { mode: 'persp', position: [0, 0, 10], target: [0, 0, 0], fov: 90 };
    expect(visibleHeight(cam, { W: 100, H: 100 })).toBeCloseTo(20, 9);
    expect(visibleHeight({ ...cam, fov: undefined }, { W: 100, H: 100 })).toBeCloseTo(2 * 10 * Math.tan((20 * Math.PI) / 180), 9);
  });

  it('frameBounds i framePoint: odległości w pikselach od krawędzi kadru', () => {
    const a = { W: 600, H: 400 };
    const cam = ortho(10); // 40 px na jednostkę; kadr 15 × 10 wokół (1, 2)
    expect(frameBounds(cam, a)).toEqual({ left: -6.5, right: 8.5, top: 7, bottom: -3 });
    expect(framePoint(cam, a, { left: 40, top: 20 })).toEqual([-5.5, 6.5, 0]);
    expect(framePoint(cam, a, { right: 80, bottom: 40 }, 1)).toEqual([6.5, -2, 1]);
    expect(framePoint(cam, a, {})).toEqual([1, 2, 0]);
  });

  it('typowe obszary sceny zgadzają się z pomocnikiem testów', () => {
    expect(SCENE_AREA.kroki).toEqual({ W: 684, H: 631 });
    expect(SCENE_AREA.zadania).toEqual({ W: 624, H: 470 });
  });
});
