/**
 * Drobne, czyste części odtwarzacza, które da się sprawdzić bez DOM: zegar animacji, adresy,
 * zapis i odczyt odpowiedzi na predykcję, przeliczenie suwaka, rozpoznawanie elementów „na spację".
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Timeline } from '../../src/engine/timeline';
import { formatPredictAnswer, readPredictNumber } from '../../src/engine/predictInput';
import { sliderMap } from '../../src/engine/controls';
import { ACTIVATABLE_SELECTOR, isActivatable } from '../../src/engine/dom';
import { glossaryHash, lessonHash, parseHash } from '../../src/shell/router';
import { fmtCount, fmtNum } from '../../src/engine/format';
import type { ParamDef, PredictInput } from '../../src/engine/types';

describe('Timeline', () => {
  function setup() {
    let frames = 0;
    const tl = new Timeline(() => {
      frames += 1;
    });
    return { tl, frames: () => frames };
  }

  it('ruch idzie od 0 do 1 w zadanym czasie; pierwsza klatka startuje od zera', () => {
    const { tl, frames } = setup();
    const seen: number[] = [];
    let done: boolean | null = null;
    tl.add(0.1, (_e, t) => seen.push(t), (f) => (done = f));
    expect(frames()).toBe(1); // poprosił o klatkę
    tl.tick(1000); // pierwsza klatka: t = 0, choćby od ostatniego ticku minęło dużo czasu
    expect(seen).toEqual([0]);
    tl.tick(1040);
    expect(seen[1]).toBeCloseTo(0.4, 9);
    expect(tl.tick(1080)).toBe(true);
    expect(tl.tick(1120)).toBe(false); // 0,12 s ≥ 0,1 s — koniec
    expect(seen.at(-1)).toBe(1);
    expect(done).toBe(true);
    expect(tl.active).toBe(false);
  });

  it('prędkość ×2 skraca ruch o połowę; zacięcie klatki ucięte do 50 ms', () => {
    const { tl } = setup();
    tl.speed = 2;
    const seen: number[] = [];
    tl.add(0.2, (_e, t) => seen.push(t));
    tl.tick(0);
    tl.tick(500); // 0,5 s przerwy liczy się jak 50 ms (× 2 = 0,1 s)
    expect(seen[1]).toBeCloseTo(0.5, 9);
  });

  it('tryb bez animacji kończy ruch od razu — także ten, który już trwa', () => {
    const { tl } = setup();
    tl.instant = true;
    const now: number[] = [];
    tl.add(5, (_e, t) => now.push(t));
    expect(now).toEqual([1]);

    tl.instant = false;
    const later: number[] = [];
    tl.add(5, (_e, t) => later.push(t));
    tl.tick(0);
    tl.instant = true;
    tl.tick(16);
    expect(later.at(-1)).toBe(1);
    expect(tl.active).toBe(false);
  });

  it('cancel nie dochodzi do końca (onDone(false)), finish dochodzi (onDone(true)); drugi raz nic nie robi', () => {
    const { tl } = setup();
    const results: boolean[] = [];
    const ts: number[] = [];
    const a = tl.add(1, (_e, t) => ts.push(t), (f) => results.push(f));
    const b = tl.add(1, () => undefined, (f) => results.push(f));
    tl.tick(0);
    a.cancel();
    a.cancel();
    b.finish();
    b.finish();
    expect(results).toEqual([false, true]);
    expect(ts).toEqual([0]);
    expect(a.done && b.done).toBe(true);
    expect(tl.active).toBe(false);
  });

  it('ruch o czasie 0 kończy się od razu', () => {
    const { tl } = setup();
    let done = false;
    tl.add(0, () => undefined, () => (done = true));
    expect(done).toBe(true);
  });
});

describe('parseHash i lessonHash', () => {
  it('rozpoznaje lekcję i zakładkę; nieznana zakładka → kroki', () => {
    expect(parseHash('#/lekcja/2.1')).toEqual({ name: 'lesson', id: '2.1', tab: 'kroki' });
    expect(parseHash('#/lekcja/2.1/zadania')).toEqual({ name: 'lesson', id: '2.1', tab: 'zadania' });
    expect(parseHash('#/lekcja/2.1/xyz')).toEqual({ name: 'lesson', id: '2.1', tab: 'kroki' });
    expect(parseHash('#lekcja/7.1/sciaga/')).toEqual({ name: 'lesson', id: '7.1', tab: 'sciaga' });
  });

  it('słownik z terminem (także z ukośnikiem i polskimi znakami) i strona startowa', () => {
    expect(parseHash('#/slownik')).toEqual({ name: 'glossary' });
    expect(parseHash(glossaryHash('wartość p'))).toEqual({ name: 'glossary', term: 'wartość p' });
    expect(parseHash('#/slownik/a/b')).toEqual({ name: 'glossary', term: 'a/b' });
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#/cos/innego')).toEqual({ name: 'home' });
    expect(parseHash('#/lekcja')).toEqual({ name: 'home' });
    expect(parseHash('#/slownik/%E0%A4%A')).toEqual({ name: 'glossary', term: '%E0%A4%A' }); // zepsute kodowanie
  });

  it('lessonHash i parseHash są wzajemnie odwrotne', () => {
    for (const tab of ['kroki', 'piaskownica', 'pulapki', 'zadania', 'sciaga'] as const) {
      expect(parseHash(lessonHash('2.4', tab))).toEqual({ name: 'lesson', id: '2.4', tab });
    }
    expect(lessonHash('2.1')).toBe('#/lekcja/2.1');
  });
});

describe('predykcja: zapis odpowiedzi i odczyt pola liczby', () => {
  const times: Extract<PredictInput, { type: 'number' }> = { type: 'number', min: 1, max: 1000, step: 1, unit: 'razy' };

  it('bez format: liczba z jednostką (bez odmiany, jak dotąd)', () => {
    expect(formatPredictAnswer(times, 4)).toBe('4 razy'); // twarda spacja: liczba nie odrywa się od jednostki
    expect(formatPredictAnswer({ type: 'number', unit: '%' }, 16)).toBe('16%');
  });

  it('pole liczby przyjmuje format z odmianą', () => {
    const withFormat: PredictInput = { ...times, format: (v) => fmtCount(v, 'raz', 'razy', 'razy') };
    expect(formatPredictAnswer(withFormat, 1)).toBe('1 raz');
    expect(formatPredictAnswer(withFormat, 4)).toBe('4 razy');
    expect(formatPredictAnswer({ type: 'range', min: 0, max: 10, step: 1 }, [2, 5])).toBe('od 2 do 5');
    expect(formatPredictAnswer({ type: 'choice', options: [{ id: 'a', text: 'Tak' }] }, 'a')).toBe('Tak');
  });

  it('wpis z jednostką jest odczytany; poza zakresem i nieczytelny — z wyjaśnieniem', () => {
    expect(readPredictNumber(times, '16 razy')).toEqual({ value: 16, problem: null });
    expect(readPredictNumber(times, ' 16 ')).toEqual({ value: 16, problem: null });
    expect(readPredictNumber(times, '')).toEqual({ value: null, problem: null });
    expect(readPredictNumber(times, '0')).toEqual({ value: null, problem: `Wpisz liczbę od 1 do ${fmtNum(1000)}.` });
    expect(readPredictNumber(times, '5000').problem).toBe(`Wpisz liczbę od 1 do ${fmtNum(1000)}.`);
    expect(readPredictNumber(times, 'dużo').problem).toMatch(/Nie umiem odczytać/);
    expect(readPredictNumber({ type: 'number', min: 0 }, '-1').problem).toBe('Wpisz liczbę nie mniejszą niż 0.');
  });
});

describe('sliderMap — przeliczenie pozycji suwaka na wartość', () => {
  it('skala logarytmiczna: toValue(toPos(v)) ≈ v, końce dokładne', () => {
    const def: ParamDef = { id: 'n', label: 'n', kind: 'slider', default: 100, min: 10, max: 10_000, scale: 'log' };
    const m = sliderMap(def);
    expect(m.toValue(m.min)).toBeCloseTo(10, 9);
    expect(m.toValue(m.max)).toBeCloseTo(10_000, 6);
    for (const v of [10, 37, 100, 999, 10_000]) {
      const back = m.toValue(m.toPos(v));
      expect(Math.abs(Math.log(back / v)), `v = ${v}`).toBeLessThan(Math.log(1000) / 400); // co najwyżej pół pozycji
    }
  });

  it('lista wartości: pozycja = indeks najbliższej wartości', () => {
    const m = sliderMap({ id: 'n', label: 'n', kind: 'slider', default: 100, values: [10, 100, 1000] });
    expect([m.min, m.max, m.step]).toEqual([0, 2, 1]);
    expect(m.toPos(120)).toBe(1);
    expect(m.toValue(2)).toBe(1000);
    expect(m.toValue(7)).toBe(1000);
  });

  it('skala liniowa: pozycja = wartość', () => {
    const m = sliderMap({ id: 'p', label: 'p', kind: 'slider', default: 0.5, min: 0, max: 1, step: 0.05 });
    expect([m.min, m.max, m.step, m.toPos(0.3), m.toValue(0.3)]).toEqual([0, 1, 0.05, 0.3, 0.3]);
  });
});

describe('isActivatable — skrót „spacja = odtwarzanie”', () => {
  /** Atrapa elementu DOM z `closest` dla prostych selektorów użytych w ACTIVATABLE_SELECTOR. */
  class FakeEl {
    constructor(
      readonly tagName: string,
      readonly attrs: Record<string, string> = {},
      readonly parent: FakeEl | null = null,
    ) {}
    private matchesOne(sel: string): boolean {
      const m = /^([a-z]*)(?:\[([a-z-]+)(?:="([^"]*)")?\])?(?::not\(\[([a-z-]+)="([^"]*)"\]\))?$/.exec(sel.trim());
      if (!m) throw new Error(`atrapa nie zna selektora ${sel}`);
      const [, tag, attr, value, notAttr, notValue] = m;
      if (tag && tag !== this.tagName.toLowerCase()) return false;
      if (attr && !(attr in this.attrs)) return false;
      if (attr && value !== undefined && this.attrs[attr] !== value) return false;
      if (notAttr && this.attrs[notAttr] === notValue) return false;
      return true;
    }
    closest(selector: string): FakeEl | null {
      const parts = selector.split(',');
      for (let el: FakeEl | null = this; el; el = el.parent) if (parts.some((p) => el!.matchesOne(p))) return el;
      return null;
    }
  }
  const original = (globalThis as Record<string, unknown>).HTMLElement;
  afterEach(() => {
    (globalThis as Record<string, unknown>).HTMLElement = original;
  });

  const act = (el: FakeEl | null): boolean => isActivatable(el as unknown as EventTarget);

  it('kontener z tabindex="-1" (np. <main> po kliknięciu w scenę) nie blokuje spacji; przycisk i pole — tak', () => {
    (globalThis as Record<string, unknown>).HTMLElement = FakeEl;
    expect(ACTIVATABLE_SELECTOR).toContain(':not([tabindex="-1"])');
    const main = new FakeEl('MAIN', { tabindex: '-1' });
    const scene = new FakeEl('DIV', {}, main);
    const hint = new FakeEl('LI', { tabindex: '-1' }, main);
    expect(act(main)).toBe(false);
    expect(act(scene)).toBe(false);
    expect(act(hint)).toBe(false);
    expect(act(new FakeEl('BUTTON', {}, main))).toBe(true);
    expect(act(new FakeEl('SPAN', {}, new FakeEl('BUTTON', {}, main)))).toBe(true);
    expect(act(new FakeEl('A', { href: '#/' }, main))).toBe(true);
    expect(act(new FakeEl('SELECT', {}, main))).toBe(true);
    expect(act(new FakeEl('SPAN', { tabindex: '0' }, main))).toBe(true);
    expect(act(new FakeEl('DIV', { role: 'switch' }, main))).toBe(true);
    expect(act(null)).toBe(false);
  });
});
