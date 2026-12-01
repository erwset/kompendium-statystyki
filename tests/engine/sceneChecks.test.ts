import { describe, expect, it } from 'vitest';
import type { Lesson, SceneSpec } from '../../src/engine/types';
import miniLesson from '../fixtures/miniLesson';
import { animationContinuityProblems, expectArithmetic, labelBoxes, labelProblems, projector } from './sceneChecks';

const ortho = (actors: SceneSpec['actors']): SceneSpec => ({ camera: { mode: 'ortho', position: [0, 0, 10], target: [0, 0, 0], viewHeight: 10 }, actors });

describe('projector', () => {
  it('ortho: środek celu w środku kadru, viewHeight jednostek na wysokość', () => {
    const pr = projector({ mode: 'ortho', position: [0, 0, 10], target: [0, 0, 0], viewHeight: 10 }, 600, 400);
    expect(pr.at([0, 0, 0])).toEqual([300, 200]);
    const [x, y] = pr.at([5, 5, 0]);
    expect(y).toBeCloseTo(0, 9);
    expect(x).toBeCloseTo(500, 9);
  });

  it('persp: cel w środku kadru', () => {
    const [x, y] = projector({ mode: 'persp', position: [0, 10, 20], target: [0, 0, 0] }, 600, 400).at([0, 0, 0]);
    expect(x).toBeCloseTo(300, 6);
    expect(y).toBeCloseTo(200, 6);
  });
});

describe('labelProblems', () => {
  it('wykrywa nachodzenie i wyjście poza kadr; pomija podpisy niewidoczne', () => {
    const spec = ortho([
      {
        kind: 'labels',
        id: 'l',
        items: [
          { key: 'a', pos: [0, 0, 0], text: 'przycięcie: 12' },
          { key: 'b', pos: [0.2, 0, 0], text: 'gładko: 30' },
          { key: 'c', pos: [9.9, 0, 0], text: 'za brzegiem' },
          { key: 'd', pos: [0, 0, 0], text: 'niewidoczny', opacity: 0 },
        ],
      },
    ]);
    expect(labelBoxes(spec, 600, 400)).toHaveLength(3);
    const problems = labelProblems(spec, 600, 400, 'test');
    expect(problems).toContain('test: podpisy l/a i l/b nachodzą na siebie');
    expect(problems.some((p) => p.includes('l/c wychodzi poza kadr'))).toBe(true);
    expect(problems.some((p) => p.includes('l/d'))).toBe(false);
  });

  it('podpisy kresek osi też są liczone', () => {
    const spec = ortho([{ kind: 'axis', id: 'os', from: [-4, -3, 0], to: [4, -3, 0], ticks: [{ t: 0, label: '0' }, { t: 1, label: '100' }], title: 'wejścia' }]);
    expect(labelBoxes(spec, 600, 400).map((b) => b.key)).toEqual(['os/kreska-0', 'os/kreska-1', 'os/tytul']);
  });

  it('panel u dołu (placement bottom): podpis przy dolnej krawędzi jest zgłaszany', () => {
    const labels: SceneSpec['actors'] = [
      { kind: 'labels', id: 'l', items: [{ key: 'dol', pos: [0, -4.6, 0], text: 'przy dole' }, { key: 'gora', pos: [0, 4, 0], text: 'u góry' }] },
    ];
    const table = { kind: 'table' as const, id: 't', placement: 'bottom' as const, columns: ['a', 'b'], rows: [{ header: 'x', cells: [{ text: '1' }, { text: '2' }] }] };
    const bare = labelProblems(ortho(labels), 600, 400, 'test');
    expect(bare).toEqual([]);
    const withPanel = labelProblems({ ...ortho(labels), overlays: [table] as SceneSpec['overlays'] }, 600, 400, 'test');
    expect(withPanel).toHaveLength(1);
    expect(withPanel[0]).toMatch(/l\/dol pod panelem u dołu/);
  });
});

describe('expectArithmetic', () => {
  it('sprawdza działania na pokazanych liczbach, z kolejnością działań i zaokrągleniem jak w wyniku', () => {
    expect(expectArithmetic('Liczymy: 2,80 × 0,87 = 2,44, a potem 12 + 1 = 13.', 't')).toBe(2);
    expect(expectArithmetic('1 + 2 × 3 = 7 oraz 18 / 60 = 0,3 i 1 200 − 200 = 1 000', 't')).toBe(3);
    expect(expectArithmetic('bez działań: 0,3 i 18', 't')).toBe(0);
  });

  it('łapie błąd w rachunku', () => {
    expect(() => expectArithmetic('2,80 × 0,87 = 2,43', 't')).toThrow(/2,80 × 0,87 = 2,43/);
  });

  it('wynik w procentach: iloraz razy 100, chyba że „× 100” już stoi', () => {
    expect(expectArithmetic('Odsetek: 2 808 / 4 320 = 65%.', 't')).toBe(1);
    expect(expectArithmetic('60 / 200 × 100 = 30% i 7 / 8 = 87,5 %', 't')).toBe(2);
    expect(expectArithmetic('0,3 × 100 = 30%', 't')).toBe(1);
    expect(() => expectArithmetic('2 808 / 4 320 = 66%', 't')).toThrow(/= 66%/);
    expect(() => expectArithmetic('60 / 200 = 0,3%', 't')).toThrow();
  });

  it('wynik w procentach: setka z przodu i iloczyn ułamków', () => {
    expect(expectArithmetic('100 × 13 / 20 = 65%', 't')).toBe(1);
    expect(expectArithmetic('0,30 × 0,50 = 15%', 't')).toBe(1);
    expect(expectArithmetic('12 + 3 = 15%', 't')).toBe(1);
    expect(() => expectArithmetic('2 / 4 = 60%', 't')).toThrow(/2 \/ 4 = 60%/);
  });
});

describe('animationContinuityProblems', () => {
  it('lekcja-atrapa: animacja zaczyna się od obrazu sprzed kroku i kończy na obrazie po kroku', () => {
    expect(animationContinuityProblems(miniLesson as Lesson, 1)).toEqual([]);
  });

  it('wykrywa aktora, który znika w pierwszej klatce', () => {
    const broken: Lesson = {
      ...(miniLesson as Lesson),
      steps: miniLesson.steps.map((s) =>
        s.animate ? { ...s, animate: { ...s.animate, frame: (_p: unknown, n: unknown, _t: number, env) => ({ ...miniLesson.view(n as never, env), actors: [] }) } } : s,
      ),
    };
    expect(animationContinuityProblems(broken, 1).length).toBeGreaterThan(0);
  });
});
