import { describe, expect, it } from 'vitest';
import { DONE_TEXT, parseSwMessage, progressText } from '../../src/shell/pwa';

describe('parseSwMessage', () => {
  it('przyjmuje poprawne wiadomości service workera', () => {
    expect(parseSwMessage({ type: 'postep', zrobione: 8, wszystkie: 412 })).toEqual({
      type: 'postep',
      zrobione: 8,
      wszystkie: 412,
    });
    expect(parseSwMessage({ type: 'gotowe' })).toEqual({ type: 'gotowe' });
  });

  it('odrzuca wszystko inne', () => {
    expect(parseSwMessage(null)).toBeNull();
    expect(parseSwMessage('postep')).toBeNull();
    expect(parseSwMessage({ type: 'inne' })).toBeNull();
    expect(parseSwMessage({ type: 'postep', zrobione: '8', wszystkie: 412 })).toBeNull();
    expect(parseSwMessage({ type: 'postep', zrobione: 9, wszystkie: 8 })).toBeNull();
    expect(parseSwMessage({ type: 'postep', zrobione: 1.5, wszystkie: 8 })).toBeNull();
    expect(parseSwMessage({ type: 'postep', zrobione: 0, wszystkie: 0 })).toBeNull();
  });
});

describe('progressText', () => {
  it('liczby po polsku i odmiana „pliku/plików”', () => {
    expect(progressText(120, 412)).toBe('Pobieram do offline: 120 z 412 plików');
    expect(progressText(1, 1)).toBe('Pobieram do offline: 1 z 1 pliku');
    expect(progressText(800, 1200).replace(/\s/g, ' ')).toBe('Pobieram do offline: 800 z 1 200 plików');
    expect(progressText(3, 40, true)).toBe('Pobieram nową wersję: 3 z 40 plików');
  });

  it('komunikat końcowy', () => {
    expect(DONE_TEXT).toBe('Gotowe: kompendium działa bez internetu ✓');
  });
});
