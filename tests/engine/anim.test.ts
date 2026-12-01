import { describe, expect, it } from 'vitest';
import { ease, lerpCamera, mixBlocks, mixLabels, phase } from '../../src/engine/anim';
import { formulaTermTexts } from '../../src/engine/formula';
import { krotnie } from '../../src/engine/format';
import { validateScene } from '../../src/engine/validate';
import type { BlockItem, CameraSpec, FormulaTerm, LabelItem, SceneSpec } from '../../src/engine/types';

describe('ease i phase', () => {
  it('ease: 0 → 0, ½ → ½, 1 → 1, poza zakresem przycięte', () => {
    expect([ease(0), ease(0.5), ease(1), ease(-1), ease(2)]).toEqual([0, 0.5, 1, 0, 1]);
  });

  it('phase: 0 przed fazą, 1 po niej, w środku wygładzony postęp', () => {
    expect(phase(0.1, 0.2, 0.6)).toBe(0);
    expect(phase(0.4, 0.2, 0.6)).toBeCloseTo(0.5, 12);
    expect(phase(0.7, 0.2, 0.6)).toBe(1);
    expect([phase(0.29, 0.3, 0.3), phase(0.3, 0.3, 0.3)]).toEqual([0, 1]); // faza bez długości
  });
});

describe('mixBlocks i mixLabels', () => {
  const a: BlockItem[] = [
    { key: 'x', pos: [0, 0, 0], size: 1, color: 'blue' },
    { key: 'gone', pos: [5, 0, 0], size: 1, color: 'blue', opacity: 0.8 },
  ];
  const b: BlockItem[] = [
    { key: 'x', pos: [2, 0, 0], size: [3, 1, 1], color: 'orange' },
    { key: 'new', pos: [9, 0, 0], size: 1, color: 'orange' },
  ];

  it('końce to dokładnie układy wejściowe', () => {
    expect(mixBlocks(a, b, 0)).toBe(a);
    expect(mixBlocks(a, b, 1)).toBe(b);
  });

  it('w połowie: wspólny klucz w pół drogi, znikający i nowy w połowie krycia', () => {
    const mid = mixBlocks(a, b, 0.5);
    const byKey = new Map(mid.map((it) => [it.key, it]));
    expect(byKey.get('x')).toMatchObject({ pos: [1, 0, 0], size: [2, 1, 1], color: 'orange', opacity: 1 });
    expect(byKey.get('gone')?.opacity).toBeCloseTo(0.4, 12);
    expect(byKey.get('new')?.opacity).toBeCloseTo(0.5, 12);
  });

  it('podpisy: tekst docelowy, płynne krycie', () => {
    const la: LabelItem[] = [{ key: 't', pos: [0, 0, 0], text: 'stary' }, { key: 'old', pos: [0, 1, 0], text: 'znika' }];
    const lb: LabelItem[] = [{ key: 't', pos: [4, 0, 0], text: 'nowy', opacity: 0.5 }];
    const mid = mixLabels(la, lb, 0.5);
    expect(mid.find((l) => l.key === 't')).toMatchObject({ text: 'nowy', pos: [2, 0, 0], opacity: 0.75 });
    expect(mid.find((l) => l.key === 'old')?.opacity).toBeCloseTo(0.5, 12);
  });
});

describe('lerpCamera', () => {
  const side: CameraSpec = { mode: 'persp', position: [0, 10, 20], target: [0, 0, 0], fov: 40, viewWidth: 20 };
  const top: CameraSpec = { mode: 'persp', position: [0, 30, 0], target: [0, 0, 2], fov: 30, viewWidth: 16 };
  it('przejazd po prostej, końce dokładne', () => {
    expect(lerpCamera(side, top, 0)).toBe(side);
    expect(lerpCamera(side, top, 1)).toBe(top);
    expect(lerpCamera(side, top, 0.5)).toEqual({ mode: 'persp', position: [0, 20, 10], target: [0, 0, 1], fov: 35, viewWidth: 18 });
  });
});

describe('formulaTermTexts — liczba ujemna po działaniu w nawiasie', () => {
  const t = (text: string, value: number): FormulaTerm => ({ label: 'x', text, value });
  it('„a − (−1,89)”, „a + (−2)”, ale bez podwójnego nawiasu i bez nawiasu na początku', () => {
    expect(formulaTermTexts([t('3', 3), '−', t('−1,89', -1.89)])).toEqual(['3', '(−1,89)']);
    expect(formulaTermTexts([t('3', 3), '+', t('−2', -2)])).toEqual(['3', '(−2)']);
    expect(formulaTermTexts([t('3', 3), '−', '(', t('−1,89', -1.89), ')'])).toEqual(['3', '−1,89']);
    expect(formulaTermTexts([t('−3', -3), '−', t('2', 2)])).toEqual(['−3', '2']);
  });
});

describe('krotnie', () => {
  it('„1,9 raza”, „2 razy”, „1 raz”, „10 razy”', () => {
    expect(krotnie(1.94)).toBe('1,9 raza');
    expect(krotnie(2)).toBe('2 razy');
    expect(krotnie(1.96)).toBe('2 razy'); // po zaokrągleniu
    expect(krotnie(1)).toBe('1 raz');
    expect(krotnie(10)).toBe('10 razy');
    expect(krotnie(2.345, 2)).toBe('2,35 raza');
  });
});

describe('validateScene — nowe pola krycia i lampki', () => {
  const scene = (actors: SceneSpec['actors']): SceneSpec => ({ camera: { mode: 'ortho', position: [0, 0, 10], target: [0, 0, 0] }, actors });
  it('przyjmuje poprawne wartości, odrzuca spoza zakresu', () => {
    const ok = scene([
      { kind: 'labels', id: 'l', items: [{ key: 1, pos: [0, 0, 0], text: 'a', opacity: 0.5, keepLit: true }] },
      { kind: 'axis', id: 'a', from: [0, 0, 0], to: [1, 0, 0], ticks: [], opacity: 0.3 },
      { kind: 'blocks', id: 'b', shape: 'box', items: [], glowMinSize: 0.2 },
    ]);
    expect(validateScene(ok)).toEqual([]);
    const bad = scene([
      { kind: 'labels', id: 'l', items: [{ key: 1, pos: [0, 0, 0], text: 'a', opacity: 2 }] },
      { kind: 'axis', id: 'a', from: [0, 0, 0], to: [1, 0, 0], ticks: [], opacity: -1 },
      { kind: 'blocks', id: 'b', shape: 'box', items: [], glowMinSize: -1 },
    ]);
    expect(validateScene(bad)).toHaveLength(3);
  });
});
