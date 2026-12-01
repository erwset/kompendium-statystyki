import { describe, expect, it } from 'vitest';
import type { Sheet } from '../../src/engine/types';
import { entries, parts } from '../../src/lessons/registry';
import { sheet as sheet11 } from '../../src/lessons/1.1/sheet';
import { TOOLS } from '../../src/tools/registry';
import {
  collectFormulas,
  countFormulas,
  filterFormulas,
  lessonIdFromPath,
  normalizeText,
  queryTokens,
  SEARCH_EXAMPLES,
  sheetHash,
  symbolCounts,
  type Catalog,
} from '../../src/tools/sciaga-wzorow/model';

const mk = (words: Sheet['words'], symbols?: Sheet['symbols']): Sheet => ({ words, symbols, english: [], python: [], sql: [], links: [] });

const CATALOG: Catalog = {
  parts: [
    { id: 0, title: 'Start' },
    { id: 1, title: 'Statystyka opisowa' },
    { id: 2, title: 'Prawdopodobieństwo' },
  ],
  entries: [
    { id: '0.1', part: 0, title: 'Jak czytać' },
    { id: '1.2', part: 1, title: 'Mediana' },
    { id: '1.10', part: 1, title: 'Korelacja' },
    { id: '1.4', part: 1, title: 'Wariancja' }, // celowo po 1.10: liczy się kolejność spisu
  ],
};

const SHEETS: Record<string, Sheet> = {
  '1.4': mk([{ name: 'wariancja', formula: 'suma kwadratów odchyleń / (n − 1)', note: 'Na przykład **12** / 4 = 3.' }], [{ tex: 's^2', words: 'wariancja z próby' }]),
  '0.1': mk([{ name: 'średnia', formula: 'suma / liczba', note: 'Zobacz [[odchylenie|odchylenia]].' }]),
  '1.10': mk([], [{ tex: 'r', words: 'współczynnik korelacji Pearsona' }]),
  '1.2': mk([
    { name: 'mediana', formula: 'środkowa wartość po posortowaniu' },
    { name: 'percentyl', formula: 'wartość, poniżej której leży dany odsetek' },
  ]),
  '9.9': mk([{ name: 'spoza spisu', formula: 'a / b' }]),
};

describe('ściąga wzorów — pomocniki', () => {
  it('numer lekcji ze ścieżki modułu', () => {
    expect(lessonIdFromPath('../../lessons/1.10/sheet.ts')).toBe('1.10');
    expect(lessonIdFromPath('../../lessons/8.B3/sheet.ts')).toBe('8.B3');
    expect(lessonIdFromPath('..\\..\\lessons\\13.S1\\sheet.ts')).toBe('13.S1');
    expect(lessonIdFromPath('../../lessons/1.1/model.ts')).toBeNull();
  });

  it('normalizacja: małe litery, bez ogonków i znaczników', () => {
    expect(normalizeText('  Średnia   ŻÓŁĆ  ')).toBe('srednia zolc');
    expect(normalizeText('**pogrubione** [[termin|tekst]]')).toBe('pogrubione termin tekst');
    expect(queryTokens('  ')).toEqual([]);
    expect(queryTokens('Średnia Ważona')).toEqual(['srednia', 'wazona']);
  });

  it('łączniki i półpauzy dzielą słowa, kropka w numerze lekcji zostaje', () => {
    expect(normalizeText('p-wartość')).toBe('p wartosc');
    expect(normalizeText('Manna–Whitneya — t‐test')).toBe('manna whitneya t test');
    expect(queryTokens('8.B3')).toEqual(['8.b3']);
  });

  it('adres zakładki ściągi', () => {
    expect(sheetHash('8.B3')).toBe('#/lekcja/8.B3/sciaga');
  });

  it('narzędzie jest w spisie TOOLS', () => {
    expect(TOOLS.find((t) => t.id === 'sciaga-wzorow')?.title).toBe('Ściąga wzorów');
  });
});

describe('ściąga wzorów — zbieranie', () => {
  const all = collectFormulas(SHEETS, CATALOG);

  it('części w kolejności spisu, puste pominięte, obce na końcu', () => {
    expect(all.map((p) => p.id)).toEqual([0, 1, 9]);
    expect(all.map((p) => p.title)).toEqual(['Start', 'Statystyka opisowa', 'Inne']);
  });

  it('lekcje w kolejności spisu, z tytułem ze spisu', () => {
    expect(all[1].lessons.map((l) => l.id)).toEqual(['1.2', '1.10', '1.4']);
    expect(all[1].lessons[0].title).toBe('Mediana');
    expect(all[2].lessons[0].title).toBe('9.9');
  });

  it('liczy lekcje, wzory słowne i symbole', () => {
    expect(countFormulas(all)).toEqual({ lessons: 5, words: 5, symbols: 2 });
  });

  it('uwagi trafiają do wyszukiwania bez znaczników', () => {
    const w = all[0].lessons[0].words[0];
    expect(w.note).toBe('Zobacz [[odchylenie|odchylenia]].');
    expect(w.search).toContain('zobacz odchylenia');
  });
});

describe('ściąga wzorów — filtrowanie', () => {
  const all = collectFormulas(SHEETS, CATALOG);

  it('puste zapytanie zwraca wszystko', () => {
    expect(countFormulas(filterFormulas(all, '   '))).toEqual(countFormulas(all));
  });

  it('po nazwie wzoru, bez polskich znaków', () => {
    const r = filterFormulas(all, 'srednia');
    expect(r.map((p) => p.id)).toEqual([0]);
    expect(r[0].lessons[0].words.map((w) => w.name)).toEqual(['średnia']);
  });

  it('po treści wzoru i po uwadze', () => {
    expect(filterFormulas(all, 'posortowaniu')[0].lessons[0].words.map((w) => w.name)).toEqual(['mediana']);
    expect(countFormulas(filterFormulas(all, 'odchyl'))).toEqual({ lessons: 2, words: 2, symbols: 0 });
  });

  it('po odczycie symbolu', () => {
    const r = filterFormulas(all, 'pearsona');
    expect(r[0].lessons.map((l) => l.id)).toEqual(['1.10']);
    expect(countFormulas(r)).toEqual({ lessons: 1, words: 0, symbols: 1 });
  });

  it('numer lub tytuł lekcji pokazuje wszystkie jej wzory', () => {
    expect(countFormulas(filterFormulas(all, '1.2'))).toEqual({ lessons: 1, words: 2, symbols: 0 });
    expect(countFormulas(filterFormulas(all, 'mediana'))).toEqual({ lessons: 1, words: 2, symbols: 0 });
  });

  it('wszystkie słowa muszą pasować; część słów może pasować do lekcji', () => {
    expect(countFormulas(filterFormulas(all, 'mediana percentyl'))).toEqual({ lessons: 1, words: 1, symbols: 0 });
    expect(filterFormulas(all, 'wariancja korelacja')).toEqual([]);
    expect(filterFormulas(all, 'zzz')).toEqual([]);
  });

  it('nie zmienia danych wejściowych', () => {
    const before = countFormulas(all);
    filterFormulas(all, 'mediana percentyl');
    expect(countFormulas(all)).toEqual(before);
  });
});

describe('ściąga wzorów — prawdziwe dane', () => {
  const mods = import.meta.glob<{ sheet: Sheet }>('../../src/lessons/*/sheet.ts', { eager: true });
  const real: Record<string, Sheet> = {};
  for (const [path, mod] of Object.entries(mods)) {
    const id = lessonIdFromPath(path);
    if (id && mod.sheet) real[id] = mod.sheet;
  }
  const allReal = collectFormulas(real, { parts, entries });

  it('każdy przykład z pola wyszukiwania daje wyniki; „p-wartość” też', () => {
    for (const q of SEARCH_EXAMPLES) expect(filterFormulas(allReal, q).length, q).toBeGreaterThan(0);
    expect(filterFormulas(allReal, 'p-wartość').length).toBeGreaterThan(0);
  });

  it('liczba symboli w pełnych danych nie zależy od filtra', () => {
    const local = collectFormulas(SHEETS, CATALOG);
    const hit = filterFormulas(local, 'kwadratow').flatMap((p) => p.lessons).find((l) => l.id === '1.4')!;
    expect(hit.symbols).toHaveLength(0); // filtr zostawił tylko wzór słowny…
    expect(symbolCounts(local).get('1.4')).toBe(1); // …ale lekcja ma zapis symbolami
    expect(symbolCounts(local).get('1.2')).toBe(0);
    expect(symbolCounts(allReal).size).toBe(countFormulas(allReal).lessons);
  });

  it('ściąga 1.1 trafia do części 1 pod tytułem ze spisu', () => {
    const r = collectFormulas({ '1.1': sheet11 }, { parts, entries });
    expect(r).toHaveLength(1);
    expect(r[0].title).toBe(parts.find((p) => p.id === 1)?.title);
    expect(r[0].lessons[0].title).toBe(entries.find((e) => e.id === '1.1')?.title);
    expect(r[0].lessons[0].words).toHaveLength(sheet11.words.length);
    expect(filterFormulas(r, 'srednia biezaca')[0].lessons[0].words.length).toBeGreaterThan(0);
  });
});
