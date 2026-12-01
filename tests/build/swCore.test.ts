import { describe, expect, it } from 'vitest';
import {
  BATCH_SIZE,
  CACHE_PREFIX,
  buildFileList,
  buildSwSource,
  computeVersion,
  isCacheable,
  normalizePath,
  type DistFile,
} from '../../build/swCore';

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

describe('normalizePath / isCacheable', () => {
  it('ujednolica ukośniki i początek ścieżki', () => {
    expect(normalizePath('assets\\index-abc.js')).toBe('assets/index-abc.js');
    expect(normalizePath('./icons/icon-192.png')).toBe('icons/icon-192.png');
    expect(normalizePath('/index.html')).toBe('index.html');
  });

  it('pomija sw.js, pliki ukryte i mapy źródeł', () => {
    expect(isCacheable('sw.js')).toBe(false);
    expect(isCacheable('./sw.js')).toBe(false);
    expect(isCacheable('.DS_Store')).toBe(false);
    expect(isCacheable('assets/.cache/x.js')).toBe(false);
    expect(isCacheable('assets/index-abc.js.map')).toBe(false);
    expect(isCacheable('assets/sw.js')).toBe(true);
    expect(isCacheable('manifest.webmanifest')).toBe(true);
  });

  it('pomija zapasowe formaty fontów KaTeX, zostawia .woff2', () => {
    expect(isCacheable('assets/KaTeX_Main-Regular-B22Nviop.woff2')).toBe(true);
    expect(isCacheable('assets/KaTeX_Main-Regular-Dr94JaBh.woff')).toBe(false);
    expect(isCacheable('assets/KaTeX_Main-Regular-ypZvNtVU.ttf')).toBe(false);
    expect(isCacheable('assets/inny-font.woff')).toBe(true);
  });
});

describe('buildFileList', () => {
  it('daje posortowane adresy względne bez powtórzeń i bez sw.js', () => {
    const list = buildFileList([
      'index.html',
      'assets\\index-abc.js',
      'sw.js',
      'manifest.webmanifest',
      'icons/icon-192.png',
      './index.html',
      'assets/index-abc.js.map',
    ]);
    expect(list).toEqual(['./assets/index-abc.js', './icons/icon-192.png', './index.html', './manifest.webmanifest']);
  });

  it('koduje znaki specjalne w nazwach, ale nie ukośniki', () => {
    expect(buildFileList(['assets/plik z spacją.js'])).toEqual(['./assets/plik%20z%20spacj%C4%85.js']);
  });
});

describe('computeVersion', () => {
  const base: DistFile[] = [
    { path: 'index.html', bytes: enc('<html></html>') },
    { path: 'assets/a.js', bytes: enc('console.log(1)') },
  ];

  it('jest stała dla tej samej treści, niezależnie od kolejności i ukośników', async () => {
    const v1 = await computeVersion(base);
    const v2 = await computeVersion([{ path: 'assets\\a.js', bytes: enc('console.log(1)') }, base[0]]);
    expect(v1).toMatch(/^[0-9a-f]{12}$/);
    expect(v2).toBe(v1);
  });

  it('zmienia się przy zmianie treści, nazwy albo dodaniu pliku', async () => {
    const v = await computeVersion(base);
    expect(await computeVersion([base[0], { path: 'assets/a.js', bytes: enc('console.log(2)') }])).not.toBe(v);
    expect(await computeVersion([base[0], { path: 'assets/b.js', bytes: base[1].bytes }])).not.toBe(v);
    expect(await computeVersion([...base, { path: 'icons/i.png', bytes: enc('x') }])).not.toBe(v);
  });

  it('pomija sw.js (inaczej wersja zależałaby od samej siebie)', async () => {
    const v = await computeVersion(base);
    expect(await computeVersion([...base, { path: 'sw.js', bytes: enc('stary') }])).toBe(v);
  });
});

describe('buildSwSource', () => {
  const files = ['./assets/index-abc.js', './icons/icon-192.png', './index.html', './manifest.webmanifest'];
  const src = buildSwSource('abc123def456', files);

  it('zawiera wersję, nazwę pamięci i pełną listę plików', () => {
    expect(src).toContain('const VERSION = "abc123def456";');
    expect(src).toContain(`const PREFIX = "${CACHE_PREFIX}";`);
    expect(src).toContain(`const BATCH = ${BATCH_SIZE};`);
    expect(src).toContain(`const FILES = ${JSON.stringify(files)};`);
  });

  it('ma obsługę install, activate, message i fetch zgodną z planem', () => {
    for (const ev of ['install', 'activate', 'message', 'fetch']) expect(src).toContain(`addEventListener('${ev}'`);
    expect(src).toContain("type: 'postep', zrobione: done, wszystkie: FILES.length");
    expect(src).toContain("type: 'gotowe'");
    expect(src).toContain("data.type === 'aktualizuj'");
    expect(src).toContain('if (first) self.skipWaiting();');
    expect(src).toContain('self.clients.claim()');
    expect(src).toContain("req.method !== 'GET'");
    expect(src).toContain('url.origin !== self.location.origin');
    expect(src).toContain('self.registration.scope');
    expect(src).toContain("req.mode === 'navigate'");
  });

  it('szuka w pamięci z ignoreVary (moduły z import() wysyłają Origin, serwer może dać „Vary: Origin”)', () => {
    expect(src).toContain('const MATCH = { ignoreVary: true };');
    expect(src).toContain('cache.match(req, MATCH)');
    expect(src).toContain('cache.match(INDEX, MATCH)');
    expect(src).not.toMatch(/\.match\([^,()]+\)/);
  });

  it('nie używa eval, importScripts ani obcych adresów', () => {
    expect(src).not.toMatch(/\beval\b|new Function|importScripts|https?:\/\//);
  });

  it('odrzuca wersję spoza [0-9a-z] (ochrona przed wstrzyknięciem do sw.js)', () => {
    expect(() => buildSwSource('abc"; alert(1); "', files)).toThrow();
  });

  it('wielkość partii co najmniej 1', () => {
    expect(buildSwSource('v1', files, 0)).toContain('const BATCH = 1;');
  });
});
