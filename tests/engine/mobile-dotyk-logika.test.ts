/**
 * Telefon i tablet: decyzje silnika, które da się sprawdzić bez przeglądarki —
 * gęstość pikseli płótna, touch-action sceny, stuknięcie vs przeciągnięcie, wstrzymanie rysowania,
 * dymki na dotyk, pola liczb z przecinkiem i kropką, suwak liczący najwyżej raz na klatkę.
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_PIXEL_RATIO,
  STAGE_LOST_TEXT,
  STAGE_REFRESH_TEXT,
  TAP_MAX_MOVE,
  TAP_MAX_MS,
  isTap,
  stagePixelRatio,
  stageShouldDraw,
  stageTouchAction,
} from '../../src/engine/stage';
import { TOUCH_ECHO_MS, clickPointerType, isTouchPointer, touchTapAction } from '../../src/engine/tips';
import { readPredictNumber } from '../../src/engine/predictInput';
import { coalescePerFrame, parseSeedText } from '../../src/engine/controls';
import { MAX_SEED } from '../../src/engine/env';
import type { PredictInput } from '../../src/engine/types';

describe('gęstość pikseli płótna', () => {
  it('przycina gęstość ekranu do 2 (telefon 3 → 2, tablet 2 → 2)', () => {
    expect(MAX_PIXEL_RATIO).toBe(2);
    expect(stagePixelRatio(3)).toBe(2);
    expect(stagePixelRatio(2.625)).toBe(2);
    expect(stagePixelRatio(2)).toBe(2);
  });

  it('niższą gęstość zostawia bez zmian', () => {
    expect(stagePixelRatio(1)).toBe(1);
    expect(stagePixelRatio(1.5)).toBe(1.5);
    expect(stagePixelRatio(0.9)).toBe(0.9);
  });

  it('brak albo bzdura → 1', () => {
    expect(stagePixelRatio(undefined)).toBe(1);
    expect(stagePixelRatio(0)).toBe(1);
    expect(stagePixelRatio(-2)).toBe(1);
    expect(stagePixelRatio(Number.NaN)).toBe(1);
    expect(stagePixelRatio(Number.POSITIVE_INFINITY)).toBe(1);
  });
});

describe('touch-action sceny', () => {
  it('scena z obracaniem: palec obraca, strona stoi', () => {
    expect(stageTouchAction(true)).toBe('none');
  });

  it('scena bez obracania: palec przewija stronę w pionie', () => {
    const v = stageTouchAction(false);
    expect(v.split(' ')).toContain('pan-y');
    expect(v).not.toContain('none');
    expect(v).not.toContain('pan-x');
  });
});

describe('stuknięcie w scenę', () => {
  const down = { x: 100, y: 100, t: 1000 };

  it('krótki dotyk w miejscu jest stuknięciem', () => {
    expect(isTap(down, { x: 103, y: 104, t: 1150 })).toBe(true);
    expect(isTap(down, { x: 100 + TAP_MAX_MOVE, y: 100, t: 1000 + TAP_MAX_MS })).toBe(true);
  });

  it('przeciągnięcie albo przytrzymanie nie jest stuknięciem', () => {
    expect(isTap(down, { x: 100 + TAP_MAX_MOVE + 1, y: 100, t: 1100 })).toBe(false);
    expect(isTap(down, { x: 100, y: 140, t: 1100 })).toBe(false);
    expect(isTap(down, { x: 100, y: 100, t: 1000 + TAP_MAX_MS + 1 })).toBe(false);
  });
});

describe('wstrzymanie rysowania', () => {
  it('rysuje tylko widoczną scenę w aktywnej karcie z działającym WebGL', () => {
    expect(stageShouldDraw({ offscreen: false, pageHidden: false, contextLost: false })).toBe(true);
    expect(stageShouldDraw({ offscreen: true, pageHidden: false, contextLost: false })).toBe(false);
    expect(stageShouldDraw({ offscreen: false, pageHidden: true, contextLost: false })).toBe(false);
    expect(stageShouldDraw({ offscreen: false, pageHidden: false, contextLost: true })).toBe(false);
  });

  it('komunikaty o utracie sceny są po polsku i krótkie', () => {
    expect(STAGE_LOST_TEXT).toMatch(/WebGL/);
    expect(STAGE_REFRESH_TEXT).toMatch(/Odśwież stronę/);
    expect(STAGE_LOST_TEXT.length).toBeLessThan(140);
    expect(STAGE_REFRESH_TEXT.length).toBeLessThan(80);
  });
});

describe('dymki na dotyk', () => {
  it('palec i rysik to dotyk; mysz i kliknięcie z klawiatury nie', () => {
    expect(isTouchPointer('touch')).toBe(true);
    expect(isTouchPointer('pen')).toBe(true);
    expect(isTouchPointer('mouse')).toBe(false);
    expect(isTouchPointer('')).toBe(false);
    expect(isTouchPointer(undefined)).toBe(false);
  });

  it('typ wskaźnika kliknięcia: z samego zdarzenia, a bez niego z niedawnego wciśnięcia', () => {
    expect(clickPointerType('touch', { type: 'mouse', at: 0 }, 5000)).toBe('touch');
    expect(clickPointerType('', { type: 'touch', at: 1000 }, 1000 + TOUCH_ECHO_MS)).toBe('touch');
    expect(clickPointerType('', { type: 'touch', at: 1000 }, 1001 + TOUCH_ECHO_MS)).toBe('');
    expect(clickPointerType(undefined, null, 1000)).toBe('');
  });

  it('pierwsze stuknięcie pokazuje, drugie w link otwiera, stuknięcie obok chowa', () => {
    expect(touchTapAction({ onTipTarget: true, sameAsOwner: false, isLink: true })).toBe('show');
    expect(touchTapAction({ onTipTarget: true, sameAsOwner: true, isLink: true })).toBe('follow');
    expect(touchTapAction({ onTipTarget: true, sameAsOwner: false, isLink: false })).toBe('show');
    expect(touchTapAction({ onTipTarget: true, sameAsOwner: true, isLink: false })).toBe('hide');
    expect(touchTapAction({ onTipTarget: false, sameAsOwner: false, isLink: false })).toBe('hide');
  });
});

describe('pole liczby w predykcji: przecinek i kropka', () => {
  const input: Extract<PredictInput, { type: 'number' }> = { type: 'number', min: 0, max: 5000, unit: 's' };

  it('przecinek i kropka dają tę samą liczbę', () => {
    expect(readPredictNumber(input, '0,3').value).toBe(0.3);
    expect(readPredictNumber(input, '0.3').value).toBe(0.3);
    expect(readPredictNumber(input, '1 234,5').value).toBe(1234.5);
    expect(readPredictNumber(input, '12,5 s').value).toBe(12.5);
  });

  it('nieczytelny tekst i liczba spoza zakresu nie są odpowiedzią (ocena bez zmian)', () => {
    expect(readPredictNumber(input, '').value).toBeNull();
    expect(readPredictNumber(input, 'abc').value).toBeNull();
    expect(readPredictNumber(input, '6000').value).toBeNull();
    expect(readPredictNumber(input, '6000').problem).toMatch(/od 0 do/);
  });
});

describe('suwak: przeliczenie najwyżej raz na klatkę', () => {
  function fakeFrames() {
    const queue = new Map<number, () => void>();
    let next = 1;
    return {
      schedule: (cb: () => void) => {
        queue.set(next, cb);
        return next++;
      },
      unschedule: (handle: number) => {
        queue.delete(handle);
      },
      runFrame: () => {
        const cbs = Array.from(queue.values());
        queue.clear();
        for (const cb of cbs) cb();
      },
      pending: () => queue.size,
    };
  }

  it('seria przesunięć w jednej klatce → jedno wywołanie z ostatnią wartością', () => {
    const f = fakeFrames();
    const seen: number[] = [];
    const c = coalescePerFrame<number>((v) => seen.push(v), f.schedule, f.unschedule);
    c.push(1);
    c.push(2);
    c.push(3);
    expect(seen).toEqual([]);
    expect(f.pending()).toBe(1);
    f.runFrame();
    expect(seen).toEqual([3]);
    f.runFrame();
    expect(seen).toEqual([3]);
  });

  it('flush (puszczenie suwaka) liczy od razu; cancel (ustawienie z zewnątrz) porzuca', () => {
    const f = fakeFrames();
    const seen: number[] = [];
    const c = coalescePerFrame<number>((v) => seen.push(v), f.schedule, f.unschedule);
    c.push(5);
    c.flush();
    expect(seen).toEqual([5]);
    expect(f.pending()).toBe(0);
    c.flush();
    expect(seen).toEqual([5]);
    c.push(6);
    c.cancel();
    f.runFrame();
    expect(seen).toEqual([5]);
  });

  it('bez requestAnimationFrame wywołuje od razu', () => {
    const seen: number[] = [];
    const c = coalescePerFrame<number>((v) => seen.push(v), null);
    c.push(1);
    c.push(2);
    expect(seen).toEqual([1, 2]);
  });
});

describe('pole ziarna', () => {
  it('przyjmuje spację tysięcy, przecinek i kropkę; obcina do całości i do zakresu', () => {
    expect(parseSeedText('12345', 7)).toBe(12345);
    expect(parseSeedText('12 345', 7)).toBe(12345);
    expect(parseSeedText('42,9', 7)).toBe(42);
    expect(parseSeedText('42.9', 7)).toBe(42);
    expect(parseSeedText(String(MAX_SEED * 10), 7)).toBe(MAX_SEED);
  });

  it('pusty albo nieczytelny tekst zostawia bieżące ziarno', () => {
    expect(parseSeedText('', 7)).toBe(7);
    expect(parseSeedText('   ', 7)).toBe(7);
    expect(parseSeedText('abc', 7)).toBe(7);
  });
});
