/**
 * Słownik po scaleniu: lista bazowa + hasła z src/lessons/<id>/glossary.ts.
 * Przy scaleniu wygrywa pierwsza definicja, więc kopia hasła w pliku lekcji z inną treścią byłaby martwa.
 */
import { describe, expect, it } from 'vitest';
import { compareLessonIds, findTerm, glossary } from '../src/content/glossary';
import type { GlossaryEntry } from '../src/engine/types';

const lessonFiles = import.meta.glob<{ default: GlossaryEntry[] }>('../src/lessons/*/glossary.ts', { eager: true });

describe('słownik', () => {
  it('hasło z pliku lekcji ma po scaleniu tę samą definicję (bez martwych, sprzecznych kopii)', () => {
    for (const [path, mod] of Object.entries(lessonFiles)) {
      for (const entry of mod.default) {
        expect(findTerm(entry.id)?.definition, `${path}: „${entry.id}”`).toBe(entry.definition);
      }
    }
  });

  it('definicja to jedno zdanie (bez kropki w środku)', () => {
    for (const e of glossary) {
      // kropka po liczbie porządkowej („95. percentyl”) i po skrócie „np.” nie kończy zdania
      const inner = e.definition.slice(0, -1).replace(/\d\./g, '').replace(/\bnp\./g, '');
      expect(inner, e.id).not.toMatch(/[.?]\s/);
    }
  });

  it('„wartość p” jest jednym hasłem z obu lekcji', () => {
    expect(findTerm('wartość p')?.lessons).toEqual(expect.arrayContaining(['2.7', '7.1']));
    for (const mod of Object.values(lessonFiles)) expect(mod.default.map((e) => e.id)).not.toContain('wartość p');
  });
});

describe('słownik — kolejność lekcji w haśle', () => {
  it('compareLessonIds: część i numer liczbowo, id nieliczbowe na końcu', () => {
    expect(['2.10', '0.5', '2.9', '10.1', '2.1', '_demo', '7.1'].sort(compareLessonIds)).toEqual(['0.5', '2.1', '2.9', '2.10', '7.1', '10.1', '_demo']);
  });

  it('compareLessonIds: id z literą (część 8, studia 13.S) według pozycji w spisie', () => {
    expect(['13.S1', '8.B10', '13.2', '8.B9', '8.C0', '7.1', '_demo'].sort(compareLessonIds)).toEqual(['7.1', '8.B9', '8.B10', '8.C0', '13.2', '13.S1', '_demo']);
    // id spoza spisu: porównanie naturalne
    expect(['_x10', '_x9'].sort(compareLessonIds)).toEqual(['_x9', '_x10']);
  });

  it('lista lessons każdego hasła jest w kolejności spisu treści (także hasła z listy bazowej)', () => {
    for (const e of glossary) expect(e.lessons, e.id).toEqual([...e.lessons].sort(compareLessonIds));
    // hasło bazowe zapisane jako ['7.1', '2.7'] po scaleniu stoi w kolejności spisu
    expect(findTerm('wartość p')?.lessons.indexOf('2.7')).toBeLessThan(findTerm('wartość p')!.lessons.indexOf('7.1'));
  });
});
