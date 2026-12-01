/**
 * KONTROLA LEKCJI dla recenzenta: zrzut tekstów (.check/teksty/<id>.md) i sito usterek (.check/sito/<id>.md,
 * .check/sito/_podsumowanie.md). Uruchamiane tylko ze zmienną KONTROLA (lista id po przecinku albo „wszystkie”):
 *
 *   PowerShell:  $env:KONTROLA='2.1,2.7'; npx vitest run tests/tools --maxWorkers=1; Remove-Item Env:KONTROLA
 *   Bash:        KONTROLA=2.1,2.7 npx vitest run tests/tools --maxWorkers=1
 *
 * Bez zmiennej — jeden pominięty test. Usterki treści NIE oblewają testu (to raport); test pada tylko,
 * gdy lekcji nie da się wczytać albo przejść (setup lub krok rzuca wyjątek). Opis: tests/tools/README.md.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { glossary } from '../../src/content/glossary';
import type { GlossaryEntry, Lesson } from '../../src/engine/types';
import { dumpSeeds, errText, renderDump, walkLesson } from './lessonDump';
import { lintLesson, renderLint, renderSummary, type LintResult } from './lessonLint';

const procEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
const KONTROLA = (procEnv.KONTROLA ?? '').trim();

const lessonMods = import.meta.glob<{ default?: Lesson }>('../../src/lessons/*/lesson.ts');
const glossaryMods = import.meta.glob<{ default?: GlossaryEntry[] }>('../../src/lessons/*/glossary.ts');
const rawMods = import.meta.glob<string>('../../src/lessons/*/*.ts', { query: '?raw', import: 'default' });

const folderOf = (path: string): string => /lessons\/([^/]+)\//.exec(path)?.[1] ?? path;
const allIds = Object.keys(lessonMods).map(folderOf).sort((a, b) => a.localeCompare(b, 'pl', { numeric: true }));

function requested(): string[] {
  if (!KONTROLA) return [];
  if (/^(wszystkie|all|\*)$/i.test(KONTROLA)) return allIds.filter((id) => !id.startsWith('_'));
  return [...new Set(KONTROLA.split(/[,;\s]+/).filter(Boolean))];
}

type Fs = {
  mkdirSync(path: URL, opts: { recursive: boolean }): void;
  writeFileSync(path: URL, data: string, encoding: 'utf8'): void;
};
const fsModule = 'node:fs';
const fs: Fs | null = KONTROLA ? await import(/* @vite-ignore */ fsModule) : null;
const OUT = new URL('../../.check/', import.meta.url);
function write(rel: string, text: string): void {
  const url = new URL(rel, OUT);
  fs!.mkdirSync(new URL('./', url), { recursive: true });
  fs!.writeFileSync(url, text, 'utf8');
}

const ids = requested();

if (ids.length === 0) {
  describe('kontrola lekcji (.check/)', () => {
    it.skip('zrzut tekstów i sito usterek — uruchom z KONTROLA=<id,id> albo KONTROLA=wszystkie (tests/tools/README.md)', () => {});
  });
} else {
  const results: LintResult[] = [];
  const failed: Array<{ id: string; message: string }> = [];

  describe('kontrola lekcji (.check/)', () => {
    afterAll(() => {
      write('sito/_podsumowanie.md', renderSummary(results, failed));
    });

    for (const id of ids) {
      it(`lekcja ${id}: zrzut tekstów i sito`, { timeout: 600_000 }, async () => {
        const t0 = globalThis.performance.now();
        const path = `../../src/lessons/${id}/lesson.ts`;
        let lesson: Lesson | undefined;
        try {
          lesson = (await lessonMods[path]?.())?.default;
        } catch (e) {
          failed.push({ id, message: `błąd wczytania: ${errText(e)}` });
        }
        if (!lesson) {
          if (!failed.some((f) => f.id === id)) failed.push({ id, message: lessonMods[path] ? 'brak eksportu domyślnego z lekcją' : 'nie ma takiej lekcji' });
          expect.fail(`lekcja ${id}: ${failed.find((f) => f.id === id)?.message}`);
          return;
        }

        const sources: Record<string, string> = {};
        for (const [p, load] of Object.entries(rawMods)) {
          if (folderOf(p) === id) sources[p.split('/').pop()!] = await load();
        }
        const own = (await glossaryMods[`../../src/lessons/${id}/glossary.ts`]?.())?.default ?? [];

        const walks = dumpSeeds(lesson).map((seed) => walkLesson(lesson!, seed));
        write(`teksty/${id}.md`, renderDump(lesson, walks, own));
        const result = lintLesson({ lesson, walks, sources, glossary });
        results.push(result);
        write(`sito/${id}.md`, renderLint(result, globalThis.performance.now() - t0));

        if (!walks[0].stepsOk) {
          const why = walks[0].faults.find((f) => /setup|apply/.test(f.where));
          failed.push({ id, message: `nie da się przejść kroków: ${why ? `${why.where}: ${why.message}` : 'nieznany powód'}` });
        }
        expect(walks[0].stepsOk, `lekcja ${id}: setup albo krok rzuca wyjątek (szczegóły w .check/sito/${id}.md)`).toBe(true);
      });
    }
  });
}
