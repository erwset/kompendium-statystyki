/**
 * Leniwe ładowanie lekcji: każdy folder src/lessons/<id>/ z plikiem lesson.ts (eksport domyślny
 * typu Lesson) staje się osobnym kawałkiem aplikacji, pobieranym dopiero przy wejściu do lekcji.
 * Nazwa folderu = id lekcji (np. '2.1'); folder '_demo' to galeria silnika — poza spisem treści.
 */
import type { Lesson } from '../engine/types';

// Galeria '_demo' tylko w trybie deweloperskim: w buildzie gałąź z jej importem wypada, więc nie ma jej w paczce.
const modules = {
  ...import.meta.glob<{ default: Lesson }>(['./*/lesson.ts', '!./_demo/lesson.ts']),
  ...(import.meta.env.DEV ? import.meta.glob<{ default: Lesson }>('./_demo/lesson.ts') : {}),
};

function idOf(path: string): string {
  return path.slice(2, path.indexOf('/', 2)); // './2.1/lesson.ts' → '2.1'
}

const loaders = new Map<string, () => Promise<{ default: Lesson }>>();
for (const [path, load] of Object.entries(modules)) loaders.set(idOf(path), load);

const cache = new Map<string, Promise<Lesson>>();

/** Czy moduł lekcji istnieje (pozycja spisu jest klikalna tylko wtedy). */
export function hasLesson(id: string): boolean {
  return loaders.has(id);
}

/** Identyfikatory wszystkich zbudowanych lekcji (w trybie deweloperskim razem z galerią '_demo'). */
export function lessonIds(): string[] {
  return Array.from(loaders.keys());
}

/** Wczytuje lekcję; null, gdy takiej nie ma. Błąd wczytywania jest zgłaszany wyjątkiem. */
export function loadLesson(id: string): Promise<Lesson | null> {
  const load = loaders.get(id);
  if (!load) return Promise.resolve(null);
  let pending = cache.get(id);
  if (!pending) {
    pending = load().then((mod) => {
      if (!mod.default || typeof mod.default !== 'object') {
        throw new Error(`Lekcja ${id}: plik lesson.ts nie ma eksportu domyślnego z lekcją`);
      }
      return mod.default;
    });
    pending.catch(() => cache.delete(id)); // po błędzie pozwól spróbować ponownie
    cache.set(id, pending);
  }
  return pending;
}
