/**
 * Adresy aplikacji (po znaku #):
 *   #/                          strona startowa
 *   #/lekcja/<id>               lekcja, zakładka „kroki"
 *   #/lekcja/<id>/<zakładka>    kroki | piaskownica | pulapki | zadania | sciaga
 *   #/slownik                   słownik
 *   #/slownik/<termin>          słownik przewinięty do terminu
 *   #/narzedzia                 lista narzędzi przekrojowych (src/shell/toolsPage.ts)
 *   #/narzedzie/<id>            narzędzie z src/tools/<id>/tool.ts
 *   #/narzedzie/<id>/<arg>      narzędzie z argumentem (np. schemat, rozkład, zapytanie) — przekazany
 *                               narzędziu bez dekodowania, jako ToolContext.arg
 * Nieznane narzędzie prowadzi na listę narzędzi z komunikatem, każdy inny nieznany adres — na stronę startową.
 */
import type { LessonTab } from '../engine/types';
import { hasTool } from '../tools/registry';

export type Route =
  | { name: 'home' }
  | { name: 'lesson'; id: string; tab: LessonTab }
  | { name: 'glossary'; term?: string }
  /** Lista narzędzi; `missing` — identyfikator z adresu, pod którym nie ma narzędzia. */
  | { name: 'tools'; missing?: string }
  | { name: 'tool'; id: string; arg?: string };

export const LESSON_TABS: LessonTab[] = ['kroki', 'piaskownica', 'pulapki', 'zadania', 'sciaga'];

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function parseHash(hash: string): Route {
  const raw = hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter((p) => p !== '');
  const parts = raw.map(decode);
  if (parts[0] === 'lekcja' && parts[1]) {
    const tab = LESSON_TABS.find((t) => t === parts[2]) ?? 'kroki';
    return { name: 'lesson', id: parts[1], tab };
  }
  if (parts[0] === 'slownik') {
    return parts[1] ? { name: 'glossary', term: parts.slice(1).join('/') } : { name: 'glossary' };
  }
  if (parts[0] === 'narzedzia' || (parts[0] === 'narzedzie' && !parts[1])) return { name: 'tools' };
  if (parts[0] === 'narzedzie') {
    const id = parts[1];
    if (!hasTool(id)) return { name: 'tools', missing: id };
    const arg = raw.slice(2).join('/');
    return arg ? { name: 'tool', id, arg } : { name: 'tool', id };
  }
  return { name: 'home' };
}

export function lessonHash(id: string, tab: LessonTab = 'kroki'): string {
  return tab === 'kroki' ? `#/lekcja/${id}` : `#/lekcja/${id}/${tab}`;
}

export function glossaryHash(term?: string): string {
  return term ? `#/slownik/${encodeURIComponent(term)}` : '#/slownik';
}

export const TOOLS_HASH = '#/narzedzia';

/** Adres narzędzia; `arg` trafia do adresu zakodowany (narzędzie dostaje go w tej postaci i samo dekoduje). */
export function toolHash(id: string, arg?: string): string {
  return arg ? `#/narzedzie/${id}/${encodeURIComponent(arg)}` : `#/narzedzie/${id}`;
}
