import { describe, expect, it } from 'vitest';
import { labelPriority, labelZoom, pickVisible, ZOOM_MIN, ZOOM_REF_WIDTH } from '../../src/engine/labelFit';

const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });

describe('labelZoom', () => {
  it('pełny rozmiar na szerokiej scenie, pomniejszenie na wąskiej, nie mniej niż minimum', () => {
    expect(labelZoom(ZOOM_REF_WIDTH)).toBe(1);
    expect(labelZoom(1200)).toBe(1);
    expect(labelZoom(504)).toBe(0.9);
    // scena na laptopie / tablecie poziomo (ok. 520 px): podpisy prawie pełnej wielkości
    expect(labelZoom(522)).toBeGreaterThanOrEqual(0.93);
    expect(labelZoom(368)).toBe(ZOOM_MIN);
    expect(labelZoom(200)).toBe(ZOOM_MIN);
  });

  it('zerowa lub zła szerokość nie psuje rozmiaru', () => {
    expect(labelZoom(0)).toBe(1);
    expect(labelZoom(Number.NaN)).toBe(1);
  });
});

describe('labelPriority', () => {
  it('wartości i tytuły ważniejsze od zwykłych, podziałki osi najmniej ważne', () => {
    const order = ['sl-in sl-value', 'sl-in sl-title', 'sl-in sl-normal', 'sl-in sl-axis-title', 'sl-in sl-muted', 'sl-in sl-tick'].map(labelPriority);
    for (let i = 1; i < order.length; i++) expect(order[i - 1]).toBeGreaterThan(order[i]);
  });

  it('dodatkowe klasy (is-dim) nie zmieniają ważności', () => {
    expect(labelPriority('sl-in sl-tick is-dim')).toBe(labelPriority('sl-in sl-tick'));
    expect(labelPriority('sl-in sl-title is-dim')).toBe(labelPriority('sl-in sl-title'));
  });
});

describe('pickVisible', () => {
  it('rozłączne podpisy zostają wszystkie', () => {
    expect(pickVisible([{ box: box(0, 0, 40, 14), prio: 0 }, { box: box(60, 0, 40, 14), prio: 0 }])).toEqual([true, true]);
  });

  it('przy nachodzeniu zostaje ważniejszy, niezależnie od kolejności', () => {
    const tick = { box: box(0, 0, 40, 14), prio: 0 };
    const title = { box: box(20, 4, 80, 16), prio: 4 };
    expect(pickVisible([tick, title])).toEqual([false, true]);
    expect(pickVisible([title, tick])).toEqual([true, false]);
  });

  it('przy równej ważności zostaje wcześniejszy, a ukryty nie blokuje dalszych', () => {
    // 1, 2, 3 w rzędzie co 30 px, każdy 40 px szerokości: 2 nachodzi na 1 i 3, ale 1 i 3 są rozłączne
    const items = [0, 30, 60].map((x) => ({ box: box(x, 0, 40, 14), prio: 0 }));
    expect(pickVisible(items)).toEqual([true, false, true]);
  });

  it('gęsta oś: co drugi podpis znika, skrajne zostają', () => {
    const items = Array.from({ length: 9 }, (_, i) => ({ box: box(i * 20, 0, 28, 14), prio: 0 }));
    const show = pickVisible(items);
    expect(show[0]).toBe(true);
    expect(show.filter(Boolean).length).toBe(5);
    expect(show[8]).toBe(true);
  });

  it('ramki stykające się albo zachodzące o 1–3 px nie są kolizją', () => {
    expect(pickVisible([{ box: box(0, 0, 40, 14), prio: 0 }, { box: box(38, 0, 40, 14), prio: 0 }])).toEqual([true, true]);
    expect(pickVisible([{ box: box(0, 0, 40, 14), prio: 0 }, { box: box(35, 0, 40, 14), prio: 0 }])).toEqual([true, false]);
  });

  it('pusta lista', () => {
    expect(pickVisible([])).toEqual([]);
  });
});
