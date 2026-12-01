/**
 * Lekcja 4.2 „Środek kwadratu (von Neumann)” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Niezależne przeliczenie (własny przepis na liczbach, bez model.ts): ciąg z 1234, graf 2 cyfr, histogram 4 cyfr, boty.
 *   3. Klucze ze specyfikacji: 5227 → 3215 → 3362, pętle, 43,7 / 111 / 6239 / 1 968, 62 i 5,77 dla 2 cyfr.
 *   4. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   5. Zadania: manipulacja na każdym z 10 000 ustawień, liczbowe i pomyłki.
 *   6. Animacje, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import type { LiveFormula, ManipulationTask, NumericTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_ID, type State } from '../../src/lessons/4.2/lesson';
import { digitStats } from '../../src/lessons/4.2/model';
import { Rng } from '../../src/stats/rng';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależny przepis ─────────────────────────────

const ms = (x: number, d: number): number => Math.floor((x * x) / 10 ** (d / 2)) % 10 ** d;

function walk(seed: number, d: number): { seq: number[]; tail: number; cycle: number } {
  const seen = new Map<number, number>();
  const seq: number[] = [];
  let x = seed;
  while (!seen.has(x)) {
    seen.set(x, seq.length);
    seq.push(x);
    x = ms(x, d);
  }
  return { seq, tail: seen.get(x)!, cycle: seq.length - seen.get(x)! };
}

/** Dla każdego ziarna: liczba różnych stanów i czy kończy w zerze (zwykła pętla po wszystkich ziarnach). */
function allSeeds(d: number): { len: number[]; zero: boolean[] } {
  const len: number[] = [];
  const zero: boolean[] = [];
  for (let s = 0; s < 10 ** d; s++) {
    const w = walk(s, d);
    len.push(w.seq.length);
    zero.push(w.seq[w.tail] === 0);
  }
  return { len, zero };
}
const A4 = allSeeds(4);
const A2 = allSeeds(2);

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const formulaLine = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const stepOf = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const botsOf = (seed: number): number[] => {
  const r = new Rng(seed, 1);
  return Array.from({ length: 20 }, () => r.int(0, 9999));
};

describe('4.2: dane ze specyfikacji, policzone niezależnie', () => {
  it('ciąg z 1234: 5227, 3215, 3362, …, 0024, 0005, 0000; dobieg 56, pętla 1', () => {
    const w = walk(1234, 4);
    expect(w.seq.slice(0, 4)).toEqual([1234, 5227, 3215, 3362]);
    expect(w.seq.slice(-3)).toEqual([24, 5, 0]);
    expect([w.seq.length, w.tail, w.cycle]).toEqual([57, 56, 1]);
    const { states } = runSteps(lesson, DEFAULT);
    const f1 = lesson.steps[0].formulas!(states[1], makeEnv(DEFAULT, {}));
    expect(f1[0].result.value).toBe(1234 * 1234);
    expect(f1[1].result.text).toBe('5227');
    expect(f1[1].expr.some((t) => typeof t !== 'string' && t.text === '01522756')).toBe(true);
    const f2 = lesson.steps[1].formulas!(states[2], makeEnv(DEFAULT, {}));
    expect(f2[0].result.value).toBe(57);
  });

  it('4 cyfry: średnio 43,7, najwięcej 111 tylko dla 6239, 1 968 ziaren w zerze, stałe punkty', () => {
    const mean = A4.len.reduce((a, b) => a + b, 0) / 1e4;
    expect(mean).toBeCloseTo(43.7054, 6);
    expect(Math.max(...A4.len)).toBe(111);
    expect(A4.len.flatMap((v, i) => (v === 111 ? [i] : []))).toEqual([6239]);
    expect(A4.zero.filter(Boolean).length).toBe(1968);
    const fixed = Array.from({ length: 1e4 }, (_, i) => i).filter((x) => ms(x, 4) === x);
    expect(fixed).toEqual([0, 100, 2500, 3792, 7600]);
    const st = digitStats(4);
    expect([st.mean, st.max, st.zeroCount, st.argmax]).toEqual([mean, 111, 1968, [6239]]);
    const cycles = new Set(Array.from({ length: 1e4 }, (_, s) => walk(s, 4)).map((w) => [...w.seq.slice(w.tail)].sort((a, b) => a - b).join(',')));
    expect([...cycles].sort()).toEqual(['0', '100', '1600,3600,5600,9600', '2100,4100,6100,8100', '2500', '3792', '540,2916,3009,5030', '7600'].sort());
  });

  it('2 cyfry: pętle 0, 10, 50, 60 i 24 ↔ 57; 62 ziarna w zerze; średnio 5,77, najwięcej 15', () => {
    expect(A2.zero.filter(Boolean).length).toBe(62);
    expect(A2.len.reduce((a, b) => a + b, 0)).toBe(577);
    expect(Math.max(...A2.len)).toBe(15);
    const { states } = runSteps(lesson, DEFAULT);
    const f = lesson.steps[stepOf('graf') - 1].formulas!(states[stepOf('graf')], makeEnv(DEFAULT, {}));
    expect(f[0].expr.map((t) => (typeof t === 'string' ? t : t.value))).toEqual([62, '/', 100]);
    expect(f[1].expr.map((t) => (typeof t === 'string' ? t : t.value))).toEqual([577, '/', 100]);
    const what = richToPlain(resolveText(lesson.steps[stepOf('graf') - 1].what, states[stepOf('graf')], makeEnv(DEFAULT, {})));
    expect(what).toContain('00, 10, 50 i 60 przechodzą same w siebie');
    expect(what).toContain('24 i 57 przechodzą jeden w drugi');
  });

  it('6 cyfr (wszystkie ziarna): średnio ok. 326, najwięcej 943', () => {
    const st = digitStats(6);
    expect(st.mean).toBeGreaterThan(320);
    expect(st.mean).toBeLessThan(330);
    expect(st.max).toBe(943);
  });

  it('boty: ziarna z generatora lekcji, liczba w zerze przeliczona niezależnie (kilka ziaren)', () => {
    for (const seed of [...SEEDS, 7]) {
      const { states, env } = runSteps(lesson, seed);
      const last = states[states.length - 1] as State;
      expect(last.bots).toEqual(botsOf(seed));
      const k = botsOf(seed).filter((b) => A4.zero[b]).length;
      const f = lesson.steps[stepOf('odpowiedz') - 1].formulas!(last, env);
      expect(f[2].expr.map((t) => (typeof t === 'string' ? t : t.value))).toEqual([k, '/', 20]);
      const what = richToPlain(resolveText(lesson.steps[stepOf('odpowiedz') - 1].what, last, env));
      expect(what).toContain(k === 0 ? 'żaden z nich' : `${k} z nich`);
    }
  });

  it('przebieg domyślny: w zerze kończy tylu botów, ile wynika z odsetka (zaokrąglenie)', () => {
    const k = botsOf(DEFAULT).filter((b) => A4.zero[b]).length;
    expect(k).toBe(Math.round(20 * 0.1968));
  });
});

// ───────────────────────────── teksty ─────────────────────────────

function stepTexts(seed: number): string[] {
  const { states, env } = runSteps(lesson, seed);
  const out: string[] = [richToPlain(resolveText(lesson.question, states[0], env))];
  lesson.steps.forEach((step, i) => {
    const s = states[i + 1];
    out.push(richToPlain(resolveText(step.what, s, env)), richToPlain(resolveText(step.why, s, env)));
    for (const f of step.formulas?.(s, env) ?? []) out.push(formulaLine(f), f.note ? richToPlain(f.note) : '');
    out.push(lesson.view(s, env).caption ?? '');
  });
  return out;
}

describe('4.2: pokazane składniki dają pokazany wynik', () => {
  it('ziarna 1–20: każde działanie w tekstach i wzorach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) for (const t of stepTexts(seed)) found += expectArithmetic(t, `ziarno ${seed}`);
    expect(found).toBeGreaterThan(20 * 5);
  });

  it('ściąga, pułapka i zadania: działania w tekstach', () => {
    const texts = [
      ...lesson.sheet.words.map((w) => richToPlain(w.note ?? '')),
      ...lesson.traps.flatMap((t) => [t.body, ...(t.demo?.readouts?.(t.demo.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {})) ?? []).map((r) => r.text)]),
      ...lesson.tasks.flatMap((t) => [...t.hints, t.explanation, ...(t.kind === 'liczbowe' ? t.solution : [])].map(richToPlain)),
    ];
    let found = 0;
    for (const t of texts) found += expectArithmetic(t, 'teksty stałe');
    expect(found).toBeGreaterThan(5);
  });

  it('brak „1 razy”, „NaN” i złej odmiany przy liczbach', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const all = stepTexts(seed).join(' ');
      expect(all).not.toMatch(/\b1 (razy|stanów|ziaren|botów)\b|NaN|undefined/);
    }
  });
});

// ───────────────────────────── predykcja, zadania ─────────────────────────────

describe('4.2: predykcja i zadania', () => {
  it('predykcja: „ok. 50” trafione, „wszystkie 10 000” daleko z komentarzem o typowym błędzie', () => {
    const p = lesson.steps[stepOf('ciag') - 1].predict!;
    expect(p.id).toBe(PREDICT_ID);
    const { states, env } = runSteps(lesson, DEFAULT);
    const s = states[stepOf('ciag')];
    expect(p.reveal('p50', s, env).verdict).toBe('trafione');
    const bad = p.reveal('p10000', s, env);
    expect(bad.verdict).toBe('daleko');
    expect(richToPlain(bad.comment)).toContain('najczęstszy typ');
  });

  it('manipulacja: status prawdziwy przy każdym z 10 000 ustawień', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const task = lesson.tasks.find((t) => t.kind === 'manipulacja') as ManipulationTask;
    const ok: number[] = [];
    for (let hi = 0; hi < 100; hi++) {
      for (let lo = 0; lo < 100; lo++) {
        const env = makeEnv(DEFAULT, { gora: hi, dol: lo });
        const r = task.check(task.demo.init(env), env);
        const seed = hi * 100 + lo;
        const w = walk(seed, 4);
        expect(r.ok, `ziarno ${seed}`).toBe(seed !== 0 && ms(seed, 4) === seed);
        expect(richToPlain(r.status)).toContain(`dobieg ${w.tail}, pętla ${w.cycle}`);
        if (r.ok) ok.push(seed);
      }
    }
    expect(ok).toEqual([100, 2500, 3792, 7600]);
  });

  it('liczbowe: 6239 → 9251; pomyłki 8925 i 3892', () => {
    const task = lesson.tasks.find((t) => t.kind === 'liczbowe') as NumericTask;
    expect(task.answer).toBe(ms(6239, 4));
    expect(task.answer).toBe(9251);
    expect(task.mistakes!.map((m) => m.value).slice(0, 2)).toEqual([8925, 3892]);
  });
});

// ───────────────────────────── animacje i podpisy ─────────────────────────────

describe('4.2: animacje i układ', () => {
  it('animacje: t = 0 i t = 1 to obrazy kroków; klatka szybka', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, i) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[i], states[i + 1], 0, env)).toEqual(views[i]);
      expect(step.animate.frame(states[i], states[i + 1], 1, env)).toEqual(views[i + 1]);
      const t0 = performance.now();
      for (let k = 1; k < 20; k++) step.animate.frame(states[i], states[i + 1], k / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
      for (const t of [0.1, 0.5, 0.9]) expect(labelProblems(step.animate.frame(states[i], states[i + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
    });
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, piaskownica, pułapka, zadanie', () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string) => problems.push(...labelProblems(spec, area.W, area.H, where));
    for (const seed of SEEDS) {
      const { views } = runSteps(lesson, seed);
      views.forEach((v, i) => check(v, AREA.kroki, `ziarno ${seed}, pozycja ${i}`));
    }
    const sandboxSets = [...demoVariants(lesson.sandbox).map((v) => v.params), { cyfry: '2', graf: true, dol: 42 }, { cyfry: '6', gora: 99, srodek: 99, dol: 99 }, { cyfry: '4', gora: 62, dol: 39 }];
    for (const p of sandboxSets) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(lesson.sandbox.params.map((d) => [d.id, d.default])), ...p });
      check(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica, `piaskownica ${JSON.stringify(p)}`);
    }
    for (const t of lesson.traps) if (t.demo) check(t.demo.view(t.demo.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {})), AREA.pulapki, t.id);
    const man = lesson.tasks.find((t) => t.kind === 'manipulacja') as ManipulationTask;
    for (const p of [{ gora: 62, dol: 39 }, { gora: 25, dol: 0 }, { gora: 0, dol: 0 }]) {
      const env = makeEnv(DEFAULT, p);
      check(man.demo.view(man.demo.init(env), env), AREA.zadania, `zadanie ${JSON.stringify(p)}`);
    }
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const texts = [...stepTexts(DEFAULT), ...lesson.traps.map((t) => t.body), ...lesson.tasks.flatMap((t) => [t.prompt, t.explanation, ...t.hints])];
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    const terms = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(terms.length).toBeGreaterThan(3);
    for (const t of terms) expect(findTerm(t), t).toBeDefined();
  });
});

describe('4.2: poprawki po recenzji', () => {
  const stepText = (id: string, field: 'what' | 'why'): string => {
    const i = lesson.steps.findIndex((s) => s.id === id);
    const st = runSteps(lesson, DEFAULT).states[i + 1] as State;
    return sp(richToPlain(resolveText(lesson.steps[i][field], st, makeEnv(DEFAULT, {}))));
  };
  /** Twarde spacje separatora tysięcy → zwykłe. */
  function sp(t: string): string {
    return t.replace(/[\u00a0\u202f]/g, ' ');
  }

  it('ziarno nie jest losowaniem: z 1234 ciąg ma 57 stanów, bot dostaje 56 różnych liczb', () => {
    const w = walk(1234, 4);
    const botNumbers = new Set(w.seq.slice(1));
    expect(w.seq.length).toBe(57);
    expect(botNumbers.size).toBe(56);
    expect(stepText('ciag', 'what')).toContain('Każdy stan po ziarnie to jedno losowanie');
    expect(stepText('ciag', 'why')).toContain('Ciąg ma 57 różnych stanów razem z ziarnem; bot dostaje z nich 56 różnych liczb, a potem w kółko 0000.');
    expect(stepText('odpowiedz', 'why')).toContain('zamiast 10 000 różnych stanów ciąg ma średnio 43,7 (licząc ziarno)');
  });

  it('krok 1: „Tu wyszło 7 cyfr, więc dopisujemy jedno zero”', () => {
    expect(String(1234 * 1234).length).toBe(7);
    expect(stepText('przepis', 'what')).toContain('zawsze zapisujemy go 8 cyframi. Tu wyszło 7 cyfr, więc dopisujemy jedno zero z przodu');
  });

  it('2 cyfry: średnia z dwoma miejscami (5,77) także w pułapce', () => {
    const mean2 = A2.len.reduce((a, b) => a + b, 0) / 100;
    expect(mean2).toBeCloseTo(5.77, 10);
    const trap = lesson.traps[0];
    const st = trap.demo!.init(makeEnv(DEFAULT, {}));
    const texts = trap.demo!.readouts!(st, makeEnv(DEFAULT, {})).map((r) => r.text);
    expect(texts.some((t) => sp(t).includes('5,77 / 100 = 5,77%'))).toBe(true);
    expect(trap.fix!.text).not.toMatch(/— lekcja/);
  });

  it('zadanie 3: „prawie co piąte” (1 968 z 10 000); podpowiedź 2 nie zdradza wyniku', () => {
    expect(A4.zero.filter(Boolean).length).toBe(1968);
    const t3 = lesson.tasks.find((t) => t.title.startsWith('Dlaczego tyle'))!;
    expect(sp(richToPlain(t3.prompt))).toContain('prawie co piąte ziarno o 4 cyfrach (1 968 z 10 000)');
    const man = lesson.tasks.find((t) => t.kind === 'manipulacja')!;
    const h2 = sp(richToPlain(man.hints![1]));
    expect(h2).toContain('1200 × 1200 = 1 440 000');
    expect(h2).toContain('środek 4400');
    expect(h2).not.toContain('2500');
  });
});
