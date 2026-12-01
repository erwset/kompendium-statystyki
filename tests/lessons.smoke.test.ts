/**
 * Test dymny lekcji — ogólny, dla KAŻDEJ lekcji z src/lessons/<id>/lesson.ts (eksport domyślny typu Lesson)
 * oraz dla lekcji-atrapy z tests/fixtures/miniLesson.ts. Przechodzi także wtedy, gdy żadnej lekcji jeszcze nie ma.
 *
 * Co sprawdza dla każdej lekcji — patrz tests/engine/lessonHarness.ts (describeLesson):
 * kontrola statyczna, kroki naprzód i wstecz, powtarzalność z ziarna, piaskownica i pokazy pułapek
 * na wartościach skrajnych, akcje, zadania z odpowiedzią poprawną i błędną.
 */
import { describe, expect, it } from 'vitest';
import type { Lesson } from '../src/engine/types';
import { describeLesson } from './engine/lessonHarness';
import miniLesson from './fixtures/miniLesson';

const modules = import.meta.glob<{ default?: Lesson }>('../src/lessons/*/lesson.ts', { eager: true });
const found = Object.entries(modules).sort(([a], [b]) => a.localeCompare(b, 'pl', { numeric: true }));

describeLesson(miniLesson as Lesson, 'atrapa (tests/fixtures/miniLesson.ts)');

describe('lekcje w src/lessons', () => {
  it('każdy plik lesson.ts eksportuje domyślnie lekcję, a id lekcji się nie powtarzają', () => {
    const ids: string[] = [];
    for (const [path, mod] of found) {
      const lesson = mod.default;
      expect(typeof lesson === 'object' && lesson !== null, `${path}: brak eksportu domyślnego z lekcją`).toBe(true);
      ids.push(String(lesson?.id));
    }
    expect([...new Set(ids)], 'powtórzone id lekcji').toEqual(ids);
  });
});

for (const [path, mod] of found) {
  if (typeof mod.default === 'object' && mod.default !== null) {
    describeLesson(mod.default, `${String(mod.default.id)} (${path.replace('../', '')})`);
  }
}
