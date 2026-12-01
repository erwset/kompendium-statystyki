/**
 * Czysta logika service workera aplikacji offline: lista plików do zapamiętania, wersja i treść sw.js.
 * Bez dostępu do dysku i bez Vite, więc da się ją sprawdzić w Vitest (tests/build/).
 * Wtyczka build/swPlugin.ts czyta pliki z dist i woła te funkcje.
 */

/** Plik z katalogu dist: ścieżka względna (dowolne ukośniki) i treść. */
export interface DistFile {
  path: string;
  bytes: Uint8Array;
}

/** Nazwa pliku service workera w dist; nie trafia na własną listę. */
export const SW_FILE = 'sw.js';

/** Przedrostek nazwy pamięci podręcznej; inne pamięci z tym przedrostkiem są usuwane przy aktywacji. */
export const CACHE_PREFIX = 'kompendium-';

/** Ile plików pobierać naraz przy instalacji (po każdej partii strona dostaje postęp). */
export const BATCH_SIZE = 8;

/** Ujednolica ścieżkę: ukośniki „/”, bez „./” i „/” na początku. */
export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
}

/** Czy plik ma trafić do pamięci offline: bez sw.js, plików ukrytych i map źródeł. */
export function isCacheable(path: string): boolean {
  const p = normalizePath(path);
  if (p === '' || p === SW_FILE) return false;
  if (p.split('/').some((part) => part.startsWith('.'))) return false;
  // KaTeX daje każdy font w trzech formatach; przeglądarki z service workerem biorą .woff2,
  // więc .woff i .ttf (ok. 0,9 MB) nie trafiają do pamięci offline.
  const base = p.slice(p.lastIndexOf('/') + 1);
  if (base.startsWith('KaTeX_') && (base.endsWith('.woff') || base.endsWith('.ttf'))) return false;
  return !p.endsWith('.map');
}

/**
 * Lista adresów względnych do zapamiętania: posortowana, bez powtórzeń, każdy z „./” na początku,
 * znaki specjalne w nazwach zakodowane (spacja → %20). index.html jest zawsze na liście, jeśli był w dist.
 */
export function buildFileList(paths: readonly string[]): string[] {
  const set = new Set<string>();
  for (const raw of paths) {
    if (!isCacheable(raw)) continue;
    const p = normalizePath(raw);
    set.add('./' + p.split('/').map(encodeURIComponent).join('/'));
  }
  return [...set].sort();
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(bytes: Uint8Array): Promise<string> {
  // kopia do świeżego ArrayBuffer: subtle.digest nie przyjmuje widoku na SharedArrayBuffer
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return toHex(await crypto.subtle.digest('SHA-256', copy.buffer));
}

/**
 * Wersja = skrót SHA-256 (12 znaków) z listy „ścieżka, rozmiar, skrót treści” wszystkich plików.
 * Zmiana dowolnego pliku, nazwy albo rozmiaru daje nową wersję; ta sama zawartość — tę samą.
 */
export async function computeVersion(files: readonly DistFile[]): Promise<string> {
  const rows: string[] = [];
  const sorted = files
    .filter((f) => isCacheable(f.path))
    .map((f) => ({ path: normalizePath(f.path), bytes: f.bytes }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const f of sorted) rows.push(`${f.path}\u0000${f.bytes.byteLength}\u0000${await sha256(f.bytes)}`);
  // logika samego workera też wchodzi do wersji: poprawka w sw.js daje nową pamięć, nawet gdy pliki aplikacji są te same
  rows.push(`sw.js\u0000${await sha256(new TextEncoder().encode(buildSwSource('0', [])))}`);
  const all = await sha256(new TextEncoder().encode(rows.join('\n')));
  return all.slice(0, 12);
}

/**
 * Treść sw.js. Logika:
 * - install: pamięć „kompendium-<wersja>”, pobieranie listy partiami z postępem {type:'postep'} do okien,
 *   na końcu {type:'gotowe'}; pierwsza instalacja (brak aktywnego workera) od razu skipWaiting,
 *   aktualizacja czeka na {type:'aktualizuj'} od strony. Pliki z „./assets/” (nazwy ze skrótem treści)
 *   kopiuje ze starej pamięci zamiast pobierać ponownie.
 * - activate: usuwa inne pamięci „kompendium-*”, clients.claim().
 * - fetch: tylko GET z własnego adresu i w zakresie; najpierw pamięć, potem sieć; nawigacja → index.html
 *   z pamięci. Odpowiedzi z sieci nie są zapamiętywane (wszystko jest już w pamięci po instalacji).
 */
export function buildSwSource(version: string, files: readonly string[], batchSize: number = BATCH_SIZE): string {
  if (!/^[0-9a-z]+$/.test(version)) throw new Error(`Nieprawidłowa wersja service workera: ${version}`);
  const size = Math.max(1, Math.floor(batchSize));
  return `/* Service worker kompendium — wygenerowany przez build/swPlugin.ts. Nie edytować ręcznie. */
'use strict';
const VERSION = ${JSON.stringify(version)};
const PREFIX = ${JSON.stringify(CACHE_PREFIX)};
const CACHE = PREFIX + VERSION;
const BATCH = ${size};
const FILES = ${JSON.stringify(files, null, 0)};
const INDEX = new URL('./index.html', self.location.href).href;

function abs(path) {
  return new URL(path, self.location.href).href;
}

const MATCH = { ignoreVary: true };

async function tell(msg) {
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const w of wins) w.postMessage(msg);
}

async function fromOldCache(url) {
  const names = await caches.keys();
  for (const name of names) {
    if (name === CACHE || !name.startsWith(PREFIX)) continue;
    const old = await caches.open(name);
    const hit = await old.match(url, MATCH);
    if (hit) return hit;
  }
  return undefined;
}

async function store(cache, path) {
  const url = abs(path);
  if (await cache.match(url, MATCH)) return; // wznowienie przerwanej instalacji tej samej wersji
  if (path.startsWith('./assets/')) {
    const old = await fromOldCache(url);
    if (old) {
      await cache.put(url, old);
      return;
    }
  }
  const res = await fetch(url, { cache: 'no-cache', credentials: 'same-origin' });
  if (!res.ok) throw new Error('Nie udało się pobrać ' + path + ' (' + res.status + ')');
  await cache.put(url, res);
}

self.addEventListener('install', (event) => {
  const first = !self.registration.active;
  if (first) self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    let done = 0;
    for (let i = 0; i < FILES.length; i += BATCH) {
      const part = FILES.slice(i, i + BATCH);
      await Promise.all(part.map((path) => store(cache, path)));
      done += part.length;
      await tell({ type: 'postep', zrobione: done, wszystkie: FILES.length });
    }
    await tell({ type: 'gotowe' });
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data && typeof data === 'object' && data.type === 'aktualizuj') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      const page = await cache.match(INDEX, MATCH);
      if (page) return page;
      return fetch(req);
    }
    // ignoreVary: moduły ładowane przez import() wysyłają nagłówek Origin, a serwer mógł odpowiedzieć
    // „Vary: Origin” — bez tego zapamiętany plik nie pasowałby do zapytania i offline lekcja by się nie wczytała
    const hit = await cache.match(req, MATCH);
    if (hit) return hit;
    return fetch(req);
  })());
});
`;
}
