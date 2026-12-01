import { describe, expect, it } from 'vitest';
import type { Level } from '../src/engine/types';
import { entries, entriesOfPart, getEntry, groups, parts } from '../src/lessons/registry';
import planMd from '../docs/PLAN.md?raw';

/** Liczba pozycji na część — policzona z docs/PLAN.md, rozdz. 5. */
const EXPECTED_COUNTS: Record<number, number> = {
  0: 5,
  1: 16,
  2: 16,
  3: 20,
  4: 20,
  5: 24,
  6: 14,
  7: 14,
  8: 65, // wiersze tabel A–J (8+14+5+9+4+5+7+8+3+1 = 64) + lekcja 8.C0
  9: 13,
  10: 8,
  11: 17,
  12: 11,
  13: 10, // 13.1–13.4 + sześć studiów przypadków
  14: 25, // dopisana 2026-11-18
};
const EXPECTED_TOTAL = 278;

/** Liczba pozycji w podgrupach (część 8: wiersze tabel; 8.C łącznie z 8.C0). */
const EXPECTED_GROUP_COUNTS: Record<string, number> = {
  '8.A': 8,
  '8.B': 14,
  '8.C': 6,
  '8.D': 9,
  '8.E': 4,
  '8.F': 5,
  '8.G': 7,
  '8.H': 8,
  '8.I': 3,
  '8.J': 1,
  '13.S': 6,
};

const LEVELS: Record<string, Level> = { R: 'rdzeń', P: 'pogłębienie', D: 'dodatek' };

interface PlanItem {
  id: string;
  /** Tytuł z planu — tylko dla pozycji numerowanych (części 0–7, 9–14). */
  title?: string;
  /** Poziom z planu (studia przypadków go nie mają). */
  level?: Level;
  scene3d: boolean;
}

/** Wyciąga pozycje spisu wprost z rozdz. 5 planu: punkty „- **2.1 Tytuł** `R` `[3D]`”, wiersze tabel części 8, studia. */
function parsePlan(md: string): PlanItem[] {
  const start = md.indexOf('## 5. Pełny spis kompendium');
  const end = md.indexOf('## 6. Narzędzia przekrojowe');
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);

  const items: PlanItem[] = [];
  let letter = '';
  let row = 0;
  for (const line of md.slice(start, end).split(/\r?\n/)) {
    const scene3d = line.includes('`[3D]`');
    const bullet = /^- \*\*(\d+\.\d+) (.+?)\*\* `([RPD])`/.exec(line);
    const groupHead = /^\*\*([A-J])\. /.exec(line);
    const tableRow = /^\| .+? `([RPD])` \|/.exec(line);
    const intro = /\*\*(8\.C0) .+?\*\* `([RPD])`/.exec(line);
    const study = /^ {2}(\d)\. „/.exec(line);
    if (bullet) {
      items.push({ id: bullet[1]!, title: bullet[2]!, level: LEVELS[bullet[3]!]!, scene3d });
    } else if (groupHead) {
      letter = groupHead[1]!;
      row = 0;
    } else if (tableRow) {
      row += 1;
      items.push({ id: `8.${letter}${row}`, level: LEVELS[tableRow[1]!]!, scene3d });
    } else if (intro) {
      // plan opisuje 8.C0 pod tabelą C; w spisie lekcja wprowadzająca stoi przed kartami C1…C5
      const firstOfC = items.findIndex((i) => i.id === '8.C1');
      items.splice(firstOfC, 0, { id: intro[1]!, level: LEVELS[intro[2]!]!, scene3d });
    } else if (study) {
      items.push({ id: `13.S${study[1]}`, scene3d });
    }
  }
  return items;
}

describe('spis treści (registry)', () => {
  it('ma unikalne id', () => {
    const ids = entries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('zawiera części 0–14 po kolei, każdą z tytułem i opisem', () => {
    expect(parts.map((p) => p.id)).toEqual(Array.from({ length: 15 }, (_, i) => i));
    for (const p of parts) {
      expect(p.title.trim(), `część ${p.id}`).not.toBe('');
      expect(p.blurb.trim(), `część ${p.id}`).not.toBe('');
    }
  });

  it('każda pozycja należy do istniejącej części zgodnej z jej id', () => {
    const partIds = new Set(parts.map((p) => p.id));
    for (const e of entries) {
      expect(partIds.has(e.part), e.id).toBe(true);
      expect(e.id.startsWith(`${e.part}.`), e.id).toBe(true);
    }
  });

  it('żadna część nie jest pusta, a liczby pozycji zgadzają się z planem', () => {
    const counts: Record<number, number> = {};
    for (const p of parts) counts[p.id] = entriesOfPart(p.id).length;
    expect(counts).toEqual(EXPECTED_COUNTS);
    expect(entries.length).toBe(EXPECTED_TOTAL);
  });

  it('podgrupy istnieją, należą do właściwej części i mają tyle pozycji, ile tabele planu', () => {
    const counts: Record<string, number> = {};
    for (const g of groups) {
      expect(g.id.startsWith(`${g.part}.`), g.id).toBe(true);
      counts[g.id] = entries.filter((e) => e.group === g.id).length;
    }
    expect(counts).toEqual(EXPECTED_GROUP_COUNTS);
    for (const e of entries) {
      if (e.group !== undefined) {
        expect(e.id.startsWith(e.group), e.id).toBe(true);
      }
      // w części 8 każda pozycja jest w podgrupie; w części 13 tylko studia przypadków
      expect(e.group !== undefined, e.id).toBe(e.part === 8 || e.id.startsWith('13.S'));
    }
  });

  it('ma dokładnie cztery pozycje pilota: 2.1, 2.4, 2.7, 7.1', () => {
    expect(entries.filter((e) => e.status === 'pilot').map((e) => e.id)).toEqual(['2.1', '2.4', '2.7', '7.1']);
    expect(entries.every((e) => e.status === 'pilot' || e.status === 'planowana')).toBe(true);
  });

  it('requires wskazują istniejące, wcześniejsze pozycje; rdzeń wymaga tylko rdzenia, pilot tylko pilota', () => {
    const index = new Map(entries.map((e, i) => [e.id, i]));
    entries.forEach((e, i) => {
      expect(new Set(e.requires).size, e.id).toBe(e.requires.length);
      for (const r of e.requires) {
        const required = getEntry(r);
        expect(required, `${e.id} → ${r}`).toBeDefined();
        // wymagana lekcja stoi w spisie wcześniej — więc nie ma pętli ani wymagania samej siebie
        expect(index.get(r)!, `${e.id} → ${r}`).toBeLessThan(i);
        if (e.level === 'rdzeń') expect(required!.level, `${e.id} → ${r}`).toBe('rdzeń');
        if (e.status === 'pilot') expect(required!.status, `${e.id} → ${r}`).toBe('pilot');
      }
    });
  });

  it('każda pozycja ma tytuł i opis sceny, bez znakowania i bez prostych cudzysłowów', () => {
    for (const e of entries) {
      expect(e.title.trim(), e.id).not.toBe('');
      expect(e.scene.trim().length, e.id).toBeGreaterThan(10);
      if (e.task !== undefined) expect(e.task.trim(), e.id).not.toBe('');
      for (const text of [e.title, e.scene, e.task ?? '']) {
        expect(text, e.id).not.toMatch(/[`"*]|\bJw\./);
      }
    }
  });

  it('getEntry i entriesOfPart zwracają to, co jest w spisie', () => {
    expect(getEntry('2.7')?.title).toBe('Wzór Bayesa');
    expect(getEntry('8.C0')?.title).toBe('Pary kontra grupy');
    expect(getEntry('8.B3')?.title).toBe('Test t Welcha');
    expect(getEntry('13.S1')?.group).toBe('13.S');
    expect(getEntry('99.1')).toBeUndefined();
    expect(entriesOfPart(0).map((e) => e.id)).toEqual(['0.1', '0.2', '0.3', '0.4', '0.5']);
    expect(entriesOfPart(99)).toEqual([]);
  });

  describe('zgodność z docs/PLAN.md, rozdz. 5', () => {
    const plan = parsePlan(planMd);

    it('te same id w tej samej kolejności', () => {
      expect(entries.map((e) => e.id)).toEqual(plan.map((p) => p.id));
    });

    it('ten sam poziom (R/P/D) i to samo oznaczenie [3D]', () => {
      for (const p of plan) {
        const e = getEntry(p.id);
        expect(e, p.id).toBeDefined();
        expect(e!.scene3d, `${p.id} [3D]`).toBe(p.scene3d);
        if (p.level !== undefined) expect(e!.level, `${p.id} poziom`).toBe(p.level);
      }
      expect(entries.filter((e) => e.scene3d).length).toBe(plan.filter((p) => p.scene3d).length);
    });

    it('te same tytuły pozycji numerowanych (część 3 dostaje tylko dopisek „Rozkład”)', () => {
      for (const p of plan) {
        if (p.title === undefined) continue;
        const e = getEntry(p.id)!;
        if (e.part === 3) {
          // np. plan „Dwumianowy” → spis „Rozkład dwumianowy”; pierwsze słowo planu musi zostać w tytule
          const firstWord = p.title.split(/[ (:]/)[0]!.toLowerCase();
          expect(e.title.toLowerCase(), p.id).toContain(firstWord);
        } else {
          // plan zamyka cudzysłów znakiem prostym, spis — drukarskim
          expect(e.title, p.id).toBe(p.title.replaceAll('"', '”'));
        }
      }
    });
  });
});
