/**
 * Spis narzędzi (src/tools/registry.ts) zgodny z folderami src/tools/<id>/tool.ts:
 * każdy wpis ma moduł (hasTool), id = nazwa folderu, a moduł eksportuje narzędzie o tym samym id, tytule i opisie.
 * Oraz: styl oprawy narzędzi (src/styles/tools.css) daje odnośnikowi powrotnemu cel dotyku 44 px.
 */
import { describe, expect, it } from 'vitest';
import { getTool, hasTool, loadTool, TOOLS } from '../../src/tools/registry';
import type { Tool } from '../../src/tools/types';

const modules = import.meta.glob<{ default: Tool }>('../../src/tools/*/tool.ts');
const folderOf = (path: string): string => path.split('/').slice(-2)[0];
const folders = Object.keys(modules).map(folderOf).sort();

describe('spis narzędzi', () => {
  it('identyfikatory są unikalne', () => {
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(TOOLS.length);
  });

  it('każdy folder z tool.ts jest w spisie i każdy wpis ma folder', () => {
    expect([...TOOLS.map((t) => t.id)].sort()).toEqual(folders);
  });

  it.each(TOOLS.map((t) => [t.id, t] as const))('%s: hasTool, tytuł i opis', (id, entry) => {
    expect(hasTool(id)).toBe(true);
    expect(getTool(id)).toBe(entry);
    expect(entry.title.trim()).not.toBe('');
    expect(entry.summary.trim()).not.toBe('');
  });

  it('hasTool / loadTool odrzucają nieznane identyfikatory', async () => {
    expect(hasTool('nie-ma-takiego')).toBe(false);
    expect(hasTool('')).toBe(false);
    expect(await loadTool('nie-ma-takiego')).toBeNull();
  });
});

describe('moduły narzędzi', () => {
  it.each(TOOLS.map((t) => [t.id, t] as const))(
    '%s: domyślny eksport ma to samo id, tytuł i opis co spis, oraz funkcję mount',
    async (id, entry) => {
      const tool = await loadTool(id);
      expect(tool).not.toBeNull();
      expect(tool!.id).toBe(id);
      expect(tool!.title).toBe(entry.title);
      expect(tool!.summary).toBe(entry.summary);
      expect(typeof tool!.mount).toBe('function');
    },
    60_000,
  );
});

// Vitest nie przetwarza CSS (import ?raw daje pusty napis), a projekt nie ma typów Node —
// stąd node:fs ładowany dynamicznie (jak w tests/engine/mobile-layout.test.ts).
const fsModule = 'node:fs';
const fs: { readFileSync(path: URL, encoding: 'utf8'): string } = await import(/* @vite-ignore */ fsModule);
const toolsCss = fs.readFileSync(new URL('../../src/styles/tools.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('tools.css', () => {
  it('odnośnik „Wszystkie narzędzia” ma co najmniej 44 px wysokości na ekranie dotykowym', () => {
    const coarse = toolsCss.slice(toolsCss.indexOf('@media (pointer: coarse)'));
    expect(coarse).toMatch(/\.tool-back\s*\{[^}]*min-height:\s*(4[4-9]|[5-9]\d)px/);
  });

  it('progi szerokości nie dotykają okien szerszych niż 1180 px', () => {
    for (const m of toolsCss.matchAll(/max-width:\s*(\d+)px/g)) {
      // max-width wewnątrz reguł (np. .tool-crumbs) to nie próg @media — sprawdzamy tylko nagłówki @media
      const before = toolsCss.slice(Math.max(0, (m.index ?? 0) - 10), m.index);
      if (before.includes('@media')) expect(Number(m[1])).toBeLessThanOrEqual(1180);
    }
  });
});
