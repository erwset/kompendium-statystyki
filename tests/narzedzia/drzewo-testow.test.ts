import { describe, expect, it } from 'vitest';
import { LESSON_PATH, SCENARIOS, SECOND_PATH, SMALL_EXPECTED, leafFor } from '../../src/lessons/7.14/model';
import { entriesOfPart, getEntry } from '../../src/lessons/registry';
import { TOOLS } from '../../src/tools/registry';
import {
  ALIASES,
  EMPTY_PATH,
  HINT,
  LEVELS,
  LEVEL_IDS,
  MEASURES_FOR_TYPE,
  PART8,
  WHY,
  completions,
  drawScenario,
  nextLevel,
  normalize,
  optionsFor,
  pathOf,
  refsIn,
  resultFor,
  scenarioVerdict,
  searchCards,
  showsSmallCountsCalc,
  smallCounts,
  smallCountsHint,
  stemOf,
  textSegments,
  tokenMatches,
  type Choice,
  type Path,
} from '../../src/tools/drzewo-testow/model';

const choicesOf = (p: Path): Choice[] => LEVEL_IDS.filter((l) => p[l]).map((l) => ({ level: l, option: p[l] }));

/** Przejście drzewa tak, jak robi to widok: zawsze następne pytanie, tylko pokazane odpowiedzi. */
function walk(p: Path): Path {
  let cur: Path = { ...EMPTY_PATH };
  for (let l = nextLevel(cur); l; l = nextLevel(cur)) {
    const opt = optionsFor(l, cur).find((o) => o.id === p[l]);
    if (!opt) throw new Error(`odpowiedź ${p[l]} niewidoczna na poziomie ${l}`);
    cur = { ...cur, [l]: opt.id };
  }
  return cur;
}

describe('drzewo-testow: pytania i ścieżka', () => {
  it('każdy poziom i każda odpowiedź ma „dlaczego” i podpowiedź', () => {
    for (const l of LEVEL_IDS) {
      expect(WHY[l].length).toBeGreaterThan(20);
      for (const o of LEVELS[l].options) expect(HINT[l][o.id], `${l}/${o.id}`).toBeTruthy();
    }
  });

  it('pytania idą po kolei, nieistotne są pomijane', () => {
    expect(nextLevel(EMPTY_PATH)).toBe('typ');
    expect(nextLevel(pathOf([{ level: 'typ', option: 'ciagla' }]))).toBe('cel');
    const norma = pathOf([{ level: 'typ', option: 'ciagla' }, { level: 'cel', option: 'norma' }]);
    expect(nextLevel(norma)).toBe('miara');
    const zal = pathOf([{ level: 'typ', option: 'zliczenie' }, { level: 'cel', option: 'zaleznosc' }]);
    expect(nextLevel(zal)).toBe('jednostka');
    expect(nextLevel(LESSON_PATH)).toBeNull();
  });

  it('cofnięcie = obcięcie listy wyborów; późniejszy wybór poziomu wygrywa', () => {
    const ch = choicesOf(LESSON_PATH);
    expect(pathOf(ch)).toEqual(LESSON_PATH);
    expect(nextLevel(pathOf(ch.slice(0, 2)))).toBe('grupy');
    expect(pathOf([...ch, { level: 'miara', option: 'zwykle' }]).miara).toBe('zwykle');
  });

  it('miary pasują do typu danych, reszta ukryta; ukryte i tak nie dają karty', () => {
    for (const typ of ['ciagla', 'taknie']) {
      const p = { ...EMPTY_PATH, typ, cel: 'porownac', grupy: 'dwie' };
      expect(optionsFor('miara', p).map((o) => o.id)).toEqual(MEASURES_FOR_TYPE[typ]);
      for (const o of LEVELS.miara.options.filter((x) => !MEASURES_FOR_TYPE[typ].includes(x.id))) {
        expect(leafFor({ ...p, miara: o.id, jednostka: 'niezalezne' }).card).toBeNull();
      }
    }
  });

  it('„reachable” zgadza się z przeglądem wszystkich pełnych ścieżek', () => {
    const all = completions(EMPTY_PATH);
    expect(all.length).toBeGreaterThan(100);
    for (const p of all) expect(nextLevel(p)).toBeNull();
    const kat = { ...EMPTY_PATH, typ: 'kategoria' };
    const trend = optionsFor('cel', kat).find((o) => o.id === 'trend')!;
    expect(trend.reachable).toBe(false);
    expect(optionsFor('cel', kat).find((o) => o.id === 'norma')!.reachable).toBe(true);
    // każda karta osiągalna w drzewie istnieje w części 8
    for (const p of all) {
      const c = leafFor(p).card;
      if (c) expect(getEntry(c)?.part).toBe(8);
    }
  });

  it('dwanaście scenariuszy 7.14 da się przejść widocznymi odpowiedziami do ich kart', () => {
    for (const s of SCENARIOS) {
      const p = walk(s.path);
      expect(resultFor(p).main?.id, s.id).toBe(s.card);
      expect(scenarioVerdict(s, p).ok).toBe(true);
    }
    expect(resultFor(walk(SECOND_PATH)).main?.id).toBe('8.B12');
  });
});

describe('drzewo-testow: wynik', () => {
  it('karta ma tytuł i zdanie „na co odpowiada” z rejestru', () => {
    const r = resultFor({ typ: 'ciagla', cel: 'porownac', grupy: 'dwie', miara: 'srednia', jednostka: 'niezalezne' });
    expect(r.main).toEqual({ id: '8.B3', title: 'Test t Welcha', question: 'Czy średnie się różnią (rozrzuty mogą być różne)?' });
  });

  it('mediana dwóch grup prowadzi do percentyli z Moodem i bootstrapem, nie do testu rangowego', () => {
    const r = resultFor({ typ: 'ciagla', cel: 'porownac', grupy: 'dwie', miara: 'percentyl', jednostka: 'niezalezne' });
    expect(r.main?.id).toBe('8.B9');
    expect(r.related.map((c) => c.id)).toEqual(['8.B7', '8.B2']);
    expect(r.related.map((c) => c.id)).not.toContain('8.B5');
  });

  it('„zwykle większe” daje Manna–Whitneya z uwagą, że to nie test mediany', () => {
    const r = resultFor({ typ: 'ciagla', cel: 'porownac', grupy: 'dwie', miara: 'zwykle', jednostka: 'niezalezne' });
    expect(r.main?.id).toBe('8.B5');
    expect(r.leaf.notes.join(' ')).toMatch(/nie „czy mediana się zmieniła”/);
  });

  it('brak karty: powód i lekcje z powodu jako odnośniki', () => {
    const r = resultFor({ typ: 'ciagla', cel: 'porownac', grupy: 'wiele', miara: 'percentyl', jednostka: 'niezalezne' });
    expect(r.main).toBeNull();
    expect(r.leaf.reason).toMatch(/poprawką/);
    expect(r.lessons.map((c) => c.id)).toEqual(['7.8']);
    expect(r.related.map((c) => c.id)).toEqual(['8.D4']);
    const s = resultFor({ typ: 'ciagla', cel: 'zaleznosc', grupy: '', miara: '', jednostka: 'szereg' });
    expect(s.main).toBeNull();
    expect(s.lessons.map((c) => c.id)).toEqual(['11.7']);
  });

  it('jednostka „próbki w sesjach” dokleja uwagę z lekcjami 6.9 i 7.1', () => {
    const r = resultFor(LESSON_PATH);
    expect(r.main?.id).toBe('8.B3');
    expect(r.lessons.map((c) => c.id)).toEqual(expect.arrayContaining(['6.9', '7.1', '11.4']));
  });

  it('numery lekcji w tekście: tylko istniejące, tekst składa się z powrotem', () => {
    const t = 'Równoważny zapis: tabela 2×2 (8.B11); zob. 6.8 i 99.9, odsetek 0,26.';
    expect(refsIn(t)).toEqual(['8.B11', '6.8']);
    const seg = textSegments(t);
    expect(seg.map((s) => ('ref' in s ? s.ref : s.text)).join('')).toBe(t);
    expect(seg.filter((s) => 'ref' in s)).toHaveLength(2);
  });
});

describe('drzewo-testow: wyszukiwarka', () => {
  it('obejmuje wszystkie karty części 8 i każda ma nazwę angielską', () => {
    expect(PART8.map((c) => c.id)).toEqual(entriesOfPart(8).map((e) => e.id));
    for (const c of PART8) {
      expect(ALIASES[c.id]?.en, c.id).toBeTruthy();
      expect(c.question.length).toBeGreaterThan(3);
    }
    expect(Object.keys(ALIASES).every((id) => getEntry(id)?.part === 8)).toBe(true);
  });

  it('normalizacja: bez polskich znaków i myślników', () => {
    expect(normalize('Test Manna–Whitneya')).toBe('test manna whitneya');
    expect(normalize('Łączność ŁÓDŹ')).toBe('lacznosc lodz');
    expect(normalize('8.B3.')).toBe('8.b3');
  });

  it('trafienia po nazwie polskiej, angielskiej, z Pythona i po numerze', () => {
    expect(searchCards('welch')[0].id).toBe('8.B3');
    expect(searchCards('Mann-Whitney')[0].id).toBe('8.B5');
    expect(searchCards('fisher_exact')[0].id).toBe('8.B12');
    expect(searchCards('8.B7')[0].id).toBe('8.B7');
    expect(searchCards('mediany').map((c) => c.id)).toContain('8.B7');
    expect(searchCards('logrank')[0].id).toBe('8.I2');
    expect(searchCards('kolmogorow').map((c) => c.id)).toEqual(['8.B8', '8.E2']);
    expect(searchCards('anova').map((c) => c.id)).toEqual(expect.arrayContaining(['8.D1', '8.D2', '8.D5', '8.D6']));
    expect(searchCards('ąę żółw xyz')).toEqual([]);
    expect(searchCards('   ')).toEqual([]);
  });

  it('polska odmiana: „mediana” znajduje Mooda, „korelacja” Pearsona i Spearmana', () => {
    expect(stemOf('mediana')).toBe('median');
    expect(stemOf('korelacja')).toBe('korelacj');
    expect(stemOf('chi')).toBe('chi');
    const med = searchCards('mediana').map((c) => c.id);
    expect(med).toEqual(expect.arrayContaining(['8.B7', '8.A3']));
    const kor = searchCards('korelacja').map((c) => c.id);
    expect(kor).toEqual(expect.arrayContaining(['8.F1', '8.F2', '8.F4']));
  });

  it('jednoliterowe słowo pasuje tylko jako całe słowo; „test t” stawia Welcha przed Poissonem', () => {
    expect(tokenMatches('t', 'test tempa poissona')).toBe(false);
    expect(tokenMatches('t', 'test t welcha')).toBe(true);
    const ids = searchCards('test t').map((c) => c.id);
    expect(ids).not.toContain('8.A7');
    expect(ids).not.toContain('8.D9');
    expect(ids).toContain('8.B3');
  });
});

describe('drzewo-testow: ćwiczenie z ziarnem', () => {
  it('to samo ziarno → ta sama sytuacja; różne ziarna losują różne', () => {
    expect(drawScenario(5)).toEqual(drawScenario(5));
    const ids = new Set(Array.from({ length: 60 }, (_, i) => drawScenario(i).scenario.id));
    expect(ids.size).toBeGreaterThanOrEqual(8);
    const d = drawScenario(3);
    expect(d.text).toBe(d.scenario.text(d.numbers));
  });
});

describe('drzewo-testow: małe liczby (wartości z scipy.stats.contingency.expected_freq)', () => {
  it.each([
    [3, 12, 0, 12, 1.5, true],
    [40, 300, 25, 250, 29.545454545454547, false],
    [10, 15, 9, 29, 6.4772727272727275, false],
    [18, 20, 19, 20, 1.5, true],
  ])('%i/%i i %i/%i → %f', (a, na, b, nb, want, small) => {
    const r = smallCounts(a, na, b, nb)!;
    expect(r.minExpected).toBeCloseTo(want, 12);
    expect(r.small).toBe(small);
  });

  it('wzór słowny z podstawionymi liczbami po polsku', () => {
    const r = smallCounts(3, 12, 0, 12)!;
    expect(r.formula).toContain('= 3 × 12 ÷ 24 = 1,5');
    expect(r.verdict).toMatch(/^1,5 < 5: małe liczby/);
    expect(smallCounts(18, 20, 19, 20)!.formula).toContain('bez zdarzenia');
    expect(smallCounts(40, 300, 25, 250)!.verdict).toMatch(/^29,55 ≥ 5/);
  });

  it('niemożliwe dane → null', () => {
    expect(smallCounts(5, 4, 0, 10)).toBeNull();
    expect(smallCounts(0, 0, 0, 10)).toBeNull();
    expect(smallCounts(1.5, 10, 0, 10)).toBeNull();
    expect(smallCounts(Number.NaN, 10, 0, 10)).toBeNull();
  });

  it('kalkulator 2×2 tylko dla dwóch niezależnych grup; inne gałęzie tak–nie dostają właściwą podpowiedź', () => {
    const base = { ...EMPTY_PATH, typ: 'taknie' };
    expect(showsSmallCountsCalc({ ...base, cel: 'porownac', grupy: 'dwie' })).toBe(true);
    expect(smallCountsHint({ ...base, cel: 'porownac', grupy: 'dwie' })).toBeNull();
    for (const p of [{ ...base, cel: 'norma' }, { ...base, cel: 'porownac', grupy: 'jedna' }, { ...base, cel: 'porownac', grupy: 'pary' }, { ...base, cel: 'porownac', grupy: 'wiele' }]) {
      expect(showsSmallCountsCalc(p)).toBe(false);
      expect(smallCountsHint(p)).toBeTruthy();
    }
    expect(smallCountsHint({ ...base, cel: 'norma' })).toMatch(/zakładany odsetek ≥ 5/);
    expect(smallCountsHint({ ...base, cel: 'porownac', grupy: 'pary' })).toMatch(/niezgodne/);
    expect(smallCountsHint({ ...EMPTY_PATH, typ: 'ciagla', cel: 'norma' })).toBeNull();
  });

  it('podpowiedzi o małych liczbach biorą próg ze stałej lekcji 7.14', () => {
    expect(HINT.miara.odsetek).toContain(`co najmniej ${SMALL_EXPECTED}`);
    expect(HINT.miara.male).toContain(`mniej niż ${SMALL_EXPECTED}`);
  });
});

describe('drzewo-testow: kontrakt narzędzia', () => {
  it('tytuł i opis jak w spisie TOOLS', async () => {
    const entry = TOOLS.find((t) => t.id === 'drzewo-testow')!;
    expect(entry).toBeTruthy();
    const tool = (await import('../../src/tools/drzewo-testow/tool')).default;
    expect({ id: tool.id, title: tool.title, summary: tool.summary }).toEqual(entry);
    expect(typeof tool.mount).toBe('function');
  });
});
