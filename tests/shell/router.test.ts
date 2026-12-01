/**
 * Adresy narzędzi w routerze powłoki (src/shell/router.ts): #/narzedzia i #/narzedzie/<id>[/<arg>].
 * Starsze adresy (lekcje, słownik) sprawdza tests/engine/playerParts.test.ts — tu tylko to, że nic się nie zepsuło.
 */
import { describe, expect, it } from 'vitest';
import { glossaryHash, lessonHash, parseHash, TOOLS_HASH, toolHash } from '../../src/shell/router';
import { TOOLS } from '../../src/tools/registry';

describe('lista narzędzi', () => {
  it.each(['#/narzedzia', '#narzedzia', '#/narzedzia/', '#/narzedzie', '#/narzedzie/'])('%s → strona narzędzi', (hash) => {
    expect(parseHash(hash)).toEqual({ name: 'tools' });
  });

  it('TOOLS_HASH prowadzi na listę', () => {
    expect(parseHash(TOOLS_HASH)).toEqual({ name: 'tools' });
  });
});

describe('narzędzie', () => {
  it.each(TOOLS.map((t) => t.id))('#/narzedzie/%s → to narzędzie bez argumentu', (id) => {
    expect(parseHash(`#/narzedzie/${id}`)).toEqual({ name: 'tool', id });
    expect(parseHash(toolHash(id))).toEqual({ name: 'tool', id });
  });

  it('argument trafia do narzędzia', () => {
    expect(parseHash('#/narzedzie/kalkulator-liczebnosci/proporcja')).toEqual({ name: 'tool', id: 'kalkulator-liczebnosci', arg: 'proporcja' });
    expect(parseHash('#/narzedzie/laboratorium-samplera/srs/')).toEqual({ name: 'tool', id: 'laboratorium-samplera', arg: 'srs' });
  });

  it('argument przychodzi niezdekodowany (narzędzie samo go dekoduje) i z ukośnikami', () => {
    const hash = toolHash('drzewo-testow', 'test t / Welch 50%');
    const route = parseHash(hash);
    expect(route).toEqual({ name: 'tool', id: 'drzewo-testow', arg: encodeURIComponent('test t / Welch 50%') });
    if (route.name !== 'tool' || route.arg === undefined) throw new Error('brak argumentu');
    expect(decodeURIComponent(route.arg)).toBe('test t / Welch 50%');
    expect(parseHash('#/narzedzie/drzewo-testow/a/b')).toEqual({ name: 'tool', id: 'drzewo-testow', arg: 'a/b' });
  });

  it('zepsute kodowanie w argumencie nie wywraca routera', () => {
    expect(parseHash('#/narzedzie/drzewo-testow/%E0%A4%A')).toEqual({ name: 'tool', id: 'drzewo-testow', arg: '%E0%A4%A' });
  });
});

describe('nieznane narzędzie', () => {
  it('→ strona narzędzi z identyfikatorem do komunikatu', () => {
    expect(parseHash('#/narzedzie/nie-ma-takiego')).toEqual({ name: 'tools', missing: 'nie-ma-takiego' });
    expect(parseHash('#/narzedzie/nie-ma-takiego/arg')).toEqual({ name: 'tools', missing: 'nie-ma-takiego' });
  });

  it('identyfikator jest dekodowany (komunikat pokazuje go jako tekst)', () => {
    expect(parseHash('#/narzedzie/%3Cb%3Ex')).toEqual({ name: 'tools', missing: '<b>x' });
  });

  it('nazwa folderu bez wpisu w spisie i słownik pod adresem narzędzia nie są narzędziami', () => {
    expect(parseHash('#/narzedzie/registry.ts')).toEqual({ name: 'tools', missing: 'registry.ts' });
    expect(parseHash('#/narzedzie/slownik')).toEqual({ name: 'tools', missing: 'slownik' });
  });
});

describe('dotychczasowe adresy bez zmian', () => {
  it('lekcja, słownik, start', () => {
    expect(parseHash(lessonHash('2.1', 'zadania'))).toEqual({ name: 'lesson', id: '2.1', tab: 'zadania' });
    expect(parseHash(glossaryHash('wartość p'))).toEqual({ name: 'glossary', term: 'wartość p' });
    expect(parseHash('#/cokolwiek')).toEqual({ name: 'home' });
    expect(parseHash('')).toEqual({ name: 'home' });
  });
});
