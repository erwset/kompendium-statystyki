import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_DIGIT, PREDICT_ZONES, type State } from '../../src/lessons/4.6/lesson';
import { hullDobell } from '../../src/stats/generators';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_DIGIT]: 9, [PREDICT_ZONES]: 18 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const plainAt = (id: string, seed = DEFAULT, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  const k = idx(id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
};

// ───────────── przeliczenie niezależną drogą (BigInt, pętle) ─────────────

function lcgBig(seed: number, n: number, a: bigint, c: bigint, m: bigint): number[] {
  const out: number[] = [];
  let x = BigInt(seed);
  for (let i = 0; i < n; i++) {
    x = (a * x + c) % m;
    out.push(Number(x));
  }
  return out;
}
const GLIBC = (seed: number, n: number): number[] => lcgBig(seed, n, 1103515245n, 12345n, 2n ** 31n);
const pairsOf = (zones: number[], n: number): number[][] => {
  const t = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i + 1 < zones.length; i++) t[zones[i]][zones[i + 1]]++;
  return t;
};
const emptyCells = (t: number[][]): number => t.flat().filter((v) => v === 0).length;
const evenEven = (t: number[][]): number => t.reduce((s, row, r) => s + (r % 2 === 0 ? row.reduce((a, v, c) => a + (c % 2 === 0 ? v : 0), 0) : 0), 0);
const periodOfSeq = (v: number[]): number | null => {
  for (let p = 1; p <= v.length / 2; p++) if (v.every((x, i) => i + p >= v.length || x === v[i + p])) return p;
  return null;
};
const runsOf = (b: number[]): number => 1 + b.slice(1).filter((x, i) => x !== b[i]).length;

const MAIN = GLIBC(2026, 10000);

describe('liczby lekcji przeliczone inną drogą (BigInt i pętle, klucze z Pythona)', () => {
  it('stany, reszty z 2, 4, 8 i strefy pierwszych botów', () => {
    expect(MAIN.slice(0, 8)).toEqual([191421147, 783686008, 169580625, 365869238, 1477462455, 1877955876, 313550989, 1594206786]);
    expect(MAIN.slice(0, 8).map((x) => x % 2)).toEqual([1, 0, 1, 0, 1, 0, 1, 0]);
    expect(MAIN.slice(0, 8).map((x) => x % 4)).toEqual([3, 0, 1, 2, 3, 0, 1, 2]);
    expect(MAIN.slice(0, 8).map((x) => x % 8)).toEqual([3, 0, 1, 6, 7, 4, 5, 2]);
    expect(MAIN.slice(0, 16).map((x) => x % 6)).toEqual([3, 4, 3, 2, 3, 0, 1, 0, 3, 0, 5, 4, 5, 0, 1, 0]);
    expect(MAIN.slice(0, 16).map((x) => Math.floor((x * 6) / 2 ** 31))).toEqual([0, 2, 0, 1, 4, 5, 0, 4, 1, 5, 1, 3, 5, 3, 1, 3]);
    expect((5 * 3 + 1) % 8).toBe(0); // reguła z lekcji: reszta z 8 nowego stanu
  });
  it('histogram, tabela par i bity na 10 000 botach', () => {
    const zm = MAIN.map((x) => x % 6);
    const zh = MAIN.map((x) => Math.floor((x * 6) / 2 ** 31));
    const hist = (z: number[]): number[] => [0, 1, 2, 3, 4, 5].map((s) => z.filter((v) => v === s).length);
    expect(hist(zm)).toEqual([1622, 1677, 1742, 1651, 1636, 1672]);
    expect(Math.min(...hist(zh))).toBe(1629);
    expect(Math.max(...hist(zh))).toBe(1702);
    const tm = pairsOf(zm, 6);
    const th = pairsOf(zh, 6);
    expect(emptyCells(tm)).toBe(18);
    expect(evenEven(tm)).toBe(0);
    expect(emptyCells(th)).toBe(0);
    expect(evenEven(th)).toBe(2530);
    const top: number[] = MAIN.map((x) => (x >= 2 ** 30 ? 1 : 0));
    expect(top.reduce((a, b) => a + b, 0)).toBe(5028);
    expect(runsOf(top)).toBe(5091);
    expect(runsOf(MAIN.map((x) => x % 2))).toBe(10000);
  });
  it('puste komórki dla n = 2…12 i okresy bitów', () => {
    const empties = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => emptyCells(pairsOf(MAIN.map((x) => x % n), n)));
    expect(empties).toEqual([2, 0, 12, 0, 18, 0, 56, 0, 50, 0, 108]);
    for (const k of [0, 1, 2, 3]) expect(periodOfSeq(MAIN.slice(0, 200).map((x) => Math.floor(x / 2 ** k) % 2))).toBe(2 ** (k + 1));
  });
  it('taśma zabawki, Numerical Recipes i minstd', () => {
    let x = 42;
    const tape = [x];
    for (let i = 0; i < 11; i++) tape.push((x = (21 * x + 7) % 100));
    expect(tape).toEqual([42, 89, 76, 3, 70, 77, 24, 11, 38, 5, 12, 59]);
    expect(tape.map((v) => v % 10)).toEqual([2, 9, 6, 3, 0, 7, 4, 1, 8, 5, 2, 9]);
    const nr = lcgBig(7, 18, 1664525n, 1013904223n, 2n ** 32n).map((v) => v % 16);
    expect(nr).toEqual([10, 1, 12, 11, 14, 5, 0, 15, 2, 9, 4, 3, 6, 13, 8, 7, 10, 1]);
    const ms = lcgBig(1, 12, 16807n, 0n, 2n ** 31n - 1n).map((v) => v % 2);
    expect(ms).toEqual([1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 1]);
    const msLong = lcgBig(1, 10000, 16807n, 0n, 2n ** 31n - 1n).map((v) => v % 2);
    expect(periodOfSeq(msLong)).toBeNull();
    expect(emptyCells(pairsOf(msLong, 2))).toBe(0);
  });
});

describe('teksty kroków zgodne z liczbami', () => {
  it('kroki 1–6 zawierają liczby z obliczeń', () => {
    expect(plainAt('cyfra')).toContain('2, 9, 6, 3, 0, 7, 4, 1, 8, 5, 2, 9');
    expect(plainAt('cyfra')).toContain('okres 10');
    expect(plainAt('reszty')).toContain('iloczyn k dwójek');
    expect(plainAt('naprawa')).toContain('wszystkie komórki są pełne (36 z 36)');
    expect(plainAt('naprawa')).toContain('przy uczciwym losowaniu');
    expect(lesson.sandbox.intro).toContain('przy 6 strefach puste komórki znikają już od k = 1');
    expect(lesson.sheet.symbols!.map((s) => s.tex).join(' ')).not.toContain('x_n');
    expect(plainAt('parzystosc')).toContain('1, 0, 1, 0');
    expect(plainAt('reszty')).toContain('3, 0, 1, 6, 7, 4, 5, 2');
    expect(plainAt('reszty')).toContain('(5 × 3 + 1) modulo 8 = 16 modulo 8 = 0');
    expect(plainAt('reszty')).toContain('okres reszty 16');
    const s4 = plainAt('strefy');
    for (const part of ['18 z 36', `od ${fmtInt(1622)} do ${fmtInt(1742)}`, `0 razy na ${fmtInt(9999)}`]) expect(s4, part).toContain(part);
    const s5 = plainAt('naprawa');
    for (const part of ['0,53', `${fmtInt(2530)} z ${fmtInt(9999)}`, '50,28%', `${fmtInt(5091)} serii`, `${fmtInt(10000)} serii`]) expect(s5, part).toContain(part);
    expect(plainAt('odpowiedz')).toContain('1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 1');
  });
  it('pytanie lekcji ma liczby z generatora', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    for (const part of [fmtInt(1103515245), fmtInt(12345), fmtInt(2147483648), `od ${fmtInt(1622)} do ${fmtInt(1742)}`, '{Hol, Warsztat, Tunel}', '{Galeria, Taras, Arena}']) expect(q, part).toContain(part);
    expect(q).not.toContain('ani jedna');
  });
  it('wzór strefy z górnej części: podstawienie i wynik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f = formulasAt(idx('naprawa'), states, env);
    expect(f[0].result.value).toBeCloseTo((191421147 * 6) / 2 ** 31, 9);
    expect(f[1].result.value).toBe(0);
    expect(formulaText(f[0])).toBe(`${fmtInt(191421147)} × 6 / ${fmtInt(2147483648)} = 0,53`);
  });
});

describe('arytmetyka w tekstach i wzorach (ziarna 1–20)', () => {
  it('pokazane składniki dają pokazany wynik', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(5);
    }
  });
  it('suwak k = 1…10: okres reszty z 2^k równy dzielnikowi, tekst i wzór zgodne', () => {
    for (let k = 1; k <= 10; k++) {
      const { states, env } = runSteps(lesson, DEFAULT, { k }, ANSWERS);
      const st = states[idx('reszty') + 1];
      expect(st.k).toBe(k);
      const f = formulasAt(idx('reszty'), states, env)[2];
      expect(f.result.value, `k = ${k}`).toBe(2 ** k);
      expect(periodOfSeq(MAIN.slice(0, 4096).map((x) => x % 2 ** k)), `k = ${k}`).toBe(2 ** k);
      expect(plainAt('reszty', DEFAULT, { k })).toContain(`okres reszty ${fmtInt(2 ** k)}`);
    }
  });
});

describe('krok 6: inne ziarno generatora (ziarna kompendium 1–20)', () => {
  it('wada reszty i brak wady górnej części na innym ziarnie', () => {
    const others = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const other = states[idx('odpowiedz') + 1].other!;
      expect(other).toBeGreaterThanOrEqual(0);
      expect(other).toBeLessThanOrEqual(9999);
      expect(other).not.toBe(2026);
      others.add(other);
      const st = GLIBC(other, 10000);
      const tm = pairsOf(st.map((x) => x % 6), 6);
      const th = pairsOf(st.map((x) => Math.floor((x * 6) / 2 ** 31)), 6);
      expect(emptyCells(tm), `ziarno generatora ${other}`).toBe(18);
      expect(evenEven(tm)).toBe(0);
      expect(emptyCells(th)).toBe(0);
      expect(evenEven(th) / 9999, `ziarno generatora ${other}`).toBeGreaterThan(0.22);
      expect(evenEven(th) / 9999).toBeLessThan(0.28);
      const text = plainAt('odpowiedz', seed);
      expect(text).toContain(`${fmtInt(other)} (wylosowane`);
      expect(text).toContain(`${fmtInt(evenEven(th))} z ${fmtInt(9999)}`);
    }
    expect(others.size).toBeGreaterThanOrEqual(15);
  });
});

describe('predykcje: nazwane pomyłki nigdy nie są „blisko”', () => {
  const verdict = (id: string, v: number): string => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const step = lesson.steps.find((s) => s.predict?.id === id)!;
    const p = step.predict as PredictTask;
    return p.reveal(v, states[idx(step.id) + 1], env).verdict;
  };
  it('ostatnia cyfra: 9 trafione, 4 (początek iloczynu) daleko, o jeden — blisko', () => {
    expect(verdict(PREDICT_DIGIT, 9)).toBe('trafione');
    expect(verdict(PREDICT_DIGIT, 4)).toBe('daleko');
    expect(verdict(PREDICT_DIGIT, 2)).toBe('daleko');
    expect(verdict(PREDICT_DIGIT, 8)).toBe('blisko');
    expect(21 * 2 + 7).toBe(49);
  });
  it('puste komórki: 18 trafione, 0 (równy histogram) daleko, 9 (tylko parzysta → parzysta) blisko', () => {
    expect(verdict(PREDICT_ZONES, 18)).toBe('trafione');
    expect(verdict(PREDICT_ZONES, 0)).toBe('daleko');
    expect(verdict(PREDICT_ZONES, 9)).toBe('blisko');
    for (const v of [1, 17, 19, 27, 36]) expect(verdict(PREDICT_ZONES, v), `${v}`).toBe('daleko');
    const p = lesson.steps[idx('strefy')].predict as PredictTask;
    expect(p.hints[2]).toContain('9 + 9 = 18 z 36');
    expect(p.prompt).toContain(`${fmtInt(9999)} par`);
  });
  it('wzór kroku 1: rachunek i ostatnia cyfra osobno', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const fs = lesson.steps[idx('cyfra')].formulas!(states[idx('cyfra') + 1], env);
    expect(fs[0].result.label).toBe('rachunek');
    expect(fs[1].expr[0]).toBe('ostatnia cyfra (');
    expect(fs[1].result.value).toBe(9);
  });
});

describe('zadania: klucze', () => {
  it('znajdź błąd: (b), (c), (d) błędne, (a) poprawne; liczby rozrzutu', () => {
    const z1 = task('4.6-z1') as FindErrorTask;
    expect(z1.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['b', 'c', 'd']);
    expect(gradeTask(z1, ['b', 'c', 'd']).correct).toBe(true);
    expect(gradeTask(z1, ['b', 'c']).correct).toBe(false);
    expect(gradeTask(z1, ['a', 'b', 'c', 'd']).correct).toBe(false);
    // (a): przyrost nieparzysty, mnożnik − 1 podzielny przez 4 → pełny okres (warunki z 4.4)
    expect(hullDobell(1664525, 1013904223, 2 ** 32).fullPeriod).toBe(true);
    expect((1664525 - 1) % 4).toBe(0);
    expect(1013904223 % 2).toBe(1);
    const why = z1.segments.find((s) => s.id === 'c')!.why;
    expect(why).toContain(`od ${fmtInt(4900)} do ${fmtInt(5100)}`);
    expect(Math.sqrt(10000 * 0.25)).toBe(50);
    // (b): parzystość kolejnych stanów generatora z (a) też idzie na przemian
    const nr = lcgBig(7, 1000, 1664525n, 1013904223n, 2n ** 32n).map((x) => x % 2);
    expect(periodOfSeq(nr)).toBe(2);
  });
  it('liczbowe: okres reszty z 16 = 16; pomyłki odrzucone, wpis z jednostką przyjęty', () => {
    const z2 = task('4.6-z2') as NumericTask;
    expect(z2.answer).toBe(16);
    expect(z2.tolerance).toBe(0.5);
    for (const ok of ['16', '16 losowań', ' 16 ']) expect(gradeTask(z2, ok).correct, ok).toBe(true);
    for (const bad of ['8', '2', '4294967296', '4 294 967 296', '15', '17']) expect(gradeTask(z2, bad).correct, bad).toBe(false);
    const nr = lcgBig(7, 4096, 1664525n, 1013904223n, 2n ** 32n).map((x) => x % 16);
    expect(periodOfSeq(nr)).toBe(16);
    expect(1664525 % 16).toBe(13);
    expect(1013904223 % 16).toBe(15);
    for (const m of z2.mistakes ?? []) {
      expect(richToPlain(m.message)).not.toMatch(/\b16\b/);
      expect(Math.abs(m.value - z2.answer)).toBeGreaterThan(z2.tolerance);
    }
  });
  it('manipulacja: n = 11 jedyne poprawne, status na każdym n', () => {
    const z3 = task('4.6-z3') as ManipulationTask;
    const empties: Record<number, number> = {};
    for (let n = 2; n <= 12; n++) {
      const env = makeEnv(DEFAULT, { n });
      const res = z3.check(z3.demo.init(env), env);
      empties[n] = emptyCells(pairsOf(MAIN.map((x) => x % n), n));
      expect(res.ok, `n = ${n}`).toBe(n === 11);
      expect(richToPlain(res.status), `n = ${n}`).toContain(`n = ${n}: pustych komórek ${empties[n]} z ${fmtInt(n * n)}`);
    }
    expect(empties[11]).toBe(0);
    expect(empties[12]).toBe(108);
    const minCell = Math.min(...pairsOf(MAIN.map((x) => x % 11), 11).flat());
    expect(minCell).toBe(58);
    expect(richToPlain(z3.hints[2])).toContain('58');
  });
  it('wybór: (b) i (c) bez rytmu, (a), (d), (e) z rytmem — okres parzystości liczony pętlą', () => {
    const z4 = task('4.6-z4') as ChoiceTask;
    expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['b', 'c']);
    expect(gradeTask(z4, ['b', 'c']).correct).toBe(true);
    expect(gradeTask(z4, ['b']).correct).toBe(false);
    expect(gradeTask(z4, ['a', 'b', 'c']).correct).toBe(false);
    const nr = lcgBig(7, 10000, 1664525n, 1013904223n, 2n ** 32n);
    const ms = lcgBig(1, 10000, 16807n, 0n, 2n ** 31n - 1n);
    const par = (zs: number[]): number | null => periodOfSeq(zs.map((z) => z % 2));
    expect(par(MAIN.map((x) => x % 6))).toBe(2); // a
    expect(par(MAIN.map((x) => Math.floor((x * 6) / 2 ** 31)))).toBeNull(); // b
    expect(par(ms.map((x) => x % 2))).toBeNull(); // c
    expect(par(nr.map((x) => x % 10))).toBe(2); // d
    expect(par(MAIN.map((x) => Math.floor(x / 2) % 6))).toBe(4); // e
  });
});

describe('piaskownica i pułapki: obietnice z tekstów', () => {
  const sb = lesson.sandbox;
  const stats = (params: Record<string, number | string>): { readouts: string[] } => {
    const env = makeEnv(DEFAULT, params);
    return { readouts: sb.readouts!(sb.init(env), env).map((r) => `${r.label}: ${r.text}`) };
  };
  it('ustawienia domyślne = krok 4 (18 pustych komórek); górna część: 0; odcięcie k ≥ 16: 0', () => {
    expect(stats({}).readouts.join('|')).toContain('puste komórki w tabeli par: 18 z 36');
    expect(stats({ metoda: 'gora' }).readouts.join('|')).toContain('puste komórki w tabeli par: 0 z 36');
    for (let k = 16; k <= 20; k++) expect(stats({ metoda: 'ciecie', k }).readouts.join('|'), `k = ${k}`).toContain('puste komórki w tabeli par: 0 z 36');
    expect(stats({}).readouts.join('|')).toContain('okres reszty z 2: 2');
    expect(stats({}).readouts.join('|')).toContain('okres reszty z 8: 8');
    expect(stats({ gen: 'minstd' }).readouts.join('|')).toContain('okres reszty z 2: brak powtórzenia');
  });
  it('minstd, ziarno 0: bez NaN; losowe ziarno zależy od ziarna kompendium', () => {
    const r = stats({ gen: 'minstd', ziarno: 0 }).readouts.join('|');
    expect(r).not.toMatch(/NaN|undefined/);
    expect(r).toContain('ziarno użyte: 1');
    const seeds = new Set([1, 2, 3, 4, 5].map((s) => sb.init(makeEnv(s, { start: 'losowe' })).seed));
    expect(seeds.size).toBeGreaterThan(2);
  });
  it('pułapka 2: bit numer k ma okres 2^(k+1); od k = 6 tabela par wygląda uczciwie', () => {
    const demo = lesson.traps[1].demo!;
    for (let k = 0; k <= 20; k++) {
      const env = makeEnv(DEFAULT, { k });
      const out = demo.readouts!(demo.init(env), env).map((r) => `${r.label}: ${r.text}`);
      expect(out[0], `k = ${k}`).toContain(`: ${fmtInt(2 ** (k + 1))}`);
    }
    for (let k = 6; k <= 20; k++) {
      const bits = MAIN.map((x) => Math.floor(x / 2 ** k) % 2);
      const cells = pairsOf(bits, 2).flat();
      for (const v of cells) expect(v, `k = ${k}`).toBeGreaterThan(2400);
      for (const v of cells) expect(v, `k = ${k}`).toBeLessThan(2600);
    }
    const t0 = pairsOf(MAIN.map((x) => x % 2), 2).flat();
    expect(t0.filter((v) => v === 0).length).toBe(2);
    expect(pairsOf(MAIN.map((x) => Math.floor(x / 2) % 2), 2).flat().sort()).toEqual([2499, 2500, 2500, 2500]);
    expect(MAIN.slice(0, 8).map((x) => Math.floor(x / 2) % 2)).toEqual([1, 0, 0, 1, 1, 0, 0, 1]);
  });
});

describe('obraz', () => {
  it('podpisy w kadrze: kroki (3 ziarna), animacja, piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const k of [1, 4, 10]) runSteps(lesson, seed, { k }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/k${k}/${i}`)).toEqual([]));
    }
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('strefy');
    for (const t of [0.05, 0.3, 0.6, 0.95]) expect(labelProblems(lesson.steps[k].animate!.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `animacja ${t}`)).toEqual([]);
    const sb = lesson.sandbox;
    const variants: Array<Record<string, number | string>> = [{}, { n: 2 }, { n: 12 }, { n: 12, metoda: 'gora' }, { boty: 100 }, { gen: 'minstd' }, { gen: 'nr', metoda: 'ciecie', k: 20, n: 11 }, { gen: 'zegar64', n: 12 }, { metoda: 'ciecie', k: 3 }];
    for (const params of variants) {
      const e = makeEnv(DEFAULT, params);
      expect(labelProblems(sb.view(sb.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    const hist = lesson.traps[0].demo!;
    for (const widok of ['histogram', 'tabela']) {
      const e = makeEnv(DEFAULT, { widok });
      expect(labelProblems(hist.view(hist.init(e), e), AREA.pulapki.W, AREA.pulapki.H, widok)).toEqual([]);
    }
    const cut = lesson.traps[1].demo!;
    for (let kk = 0; kk <= 20; kk++) {
      const e = makeEnv(DEFAULT, { k: kk });
      expect(labelProblems(cut.view(cut.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `k = ${kk}`)).toEqual([]);
    }
    const z2 = task('4.6-z2') as NumericTask;
    const e2 = makeEnv(DEFAULT, {});
    expect(labelProblems(z2.demo!.view(z2.demo!.init(e2), e2), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
    const z3 = task('4.6-z3') as ManipulationTask;
    for (let n = 2; n <= 12; n++) {
      const e = makeEnv(DEFAULT, { n });
      expect(labelProblems(z3.demo.view(z3.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `z3 n = ${n}`)).toEqual([]);
    }
  });
  it('animacja: ciągłość i czas klatki', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

describe('słownik i ściąga', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(findTerm('niskie bity')).toBeDefined();
    expect(findTerm('wysokie bity')).toBeDefined();
  });
  it('ściąga: wzory czytane jak równanie, bez C#, kod uruchamialny w notatkach', () => {
    const sh = lesson.sheet;
    for (const w of sh.words) expect(w.formula.startsWith('=') || w.formula.startsWith('≈')).toBe(false);
    expect(sh.csharp).toBeUndefined();
    expect(sh.python.length).toBeGreaterThanOrEqual(2);
    expect(sh.sql.length).toBeGreaterThanOrEqual(2);
    expect(sh.python[0].note).toContain('[1622 1677 1742 1651 1636 1672]');
    expect(sh.python[1].note).toContain('2 2, 4 4, 8 8, 16 16');
    expect(sh.python.map((p) => p.code).join('\n')).not.toContain('>>> ');
  });
});
