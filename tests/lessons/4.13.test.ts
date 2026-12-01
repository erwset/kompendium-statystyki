import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ONE, PREDICT_RAREST, type State } from '../../src/lessons/4.13/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_ONE]: 'nie', [PREDICT_RAREST]: 's2' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const defaults = (d: Demo<unknown>): Params => Object.fromEntries(d.params.map((p) => [p.id, p.default]));

// własne rachunki (bez model.ts)
const countsMod = (size: number, n: number): number[] => {
  const c = new Array<number>(n).fill(0);
  for (let u = 0; u < size; u++) c[u % n]++;
  return c;
};

describe('rachunki inną drogą', () => {
  it('reszta i mnożenie 8 → 3: te same słupki 3, 3, 2; odrzucanie: 2, 2, 2', () => {
    expect(countsMod(8, 3)).toEqual([3, 3, 2]);
    const mul = [0, 0, 0];
    for (let u = 0; u < 8; u++) mul[Math.floor((u * 3) / 8)]++;
    expect(mul).toEqual([3, 3, 2]);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const view = lesson.view(states[idx('odrzucanie') + 1], env);
    const bars = view.actors.find((a) => a.id === 'slupki');
    expect(bars?.kind === 'blocks' && bars.items.map((b) => (b.size as number[])[1])).toEqual([7, 7, 7]);
  });
  it('bajt → 10 i 2^32 → 6: liczby z kroku 3', () => {
    const c = countsMod(256, 10);
    expect([Math.max(...c), Math.min(...c), c.filter((x) => x === 26).length]).toEqual([26, 25, 6]);
    expect(Math.floor(2 ** 32 / 6)).toBe(715827882);
    expect(2 ** 32 % 6).toBe(4);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const what = richToPlain(resolveText(lesson.steps[idx('ogolnie')].what, states[idx('ogolnie') + 1], env));
    expect(what).toContain('(25 + 1) / 25 = 1,04');
    expect(what).toContain('ok. 716 milionów');
  });
  it('tabela: 60,3% z rachunku, próba (3 ziarna) liczy 100 000 wierszy i trzyma się rachunku', () => {
    const share = (2 * (2 ** 31 - 1_500_000_000)) / 2 ** 31;
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const k = idx('tabela'), rows = states[k + 1].rows!;
      expect(rows.bins.reduce((a, b) => a + b, 0)).toBe(100_000);
      expect(Math.abs(rows.inFirst / 100_000 - share)).toBeLessThan(5 * Math.sqrt((share * (1 - share)) / 100_000));
      expect(formulasAt(k, states, env)[0].result.value).toBeCloseTo(share, 12);
      // koszyki 0–7 wyżej niż koszyki 9–19
      const lo = Math.min(...rows.bins.slice(0, 8)), hi = Math.max(...rows.bins.slice(9));
      expect(lo).toBeGreaterThan(hi);
    }
  });
  it('odrzucanie: dokładnie 6 przyjętych, ostatnia liczba przyjęta (20 ziaren)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const raws = states[idx('odrzucanie') + 1].raws!;
      expect(raws.filter((u) => u < 6).length).toBe(6);
      expect(raws[raws.length - 1]).toBeLessThan(6);
      expect(raws.every((u) => Number.isInteger(u) && u >= 0 && u < 8)).toBe(true);
    }
  });
  it('przebieg domyślny: pierwsza liczba w kroku 6 to odrzucona 7', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(states[idx('odrzucanie') + 1].raws![0]).toBe(7);
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20; krok 3 przy różnych suwakach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
  }
  const k = idx('ogolnie');
  for (const lampki of [3, 4, 8, 9, 16, 31, 32]) for (const zakres of [2, 3, 7, 10, 16, 20]) {
    const { states, env } = runSteps(lesson, DEFAULT, { lampki, zakres }, ANSWERS);
    for (const f of formulasAt(k, states, env)) expectArithmetic(formulaText(f), `${lampki}/${zakres}`);
    const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expectArithmetic(what, `${lampki}/${zakres}`);
    expect(what).not.toMatch(/NaN|Infinity|undefined/);
  }
});

it('krok 3: zdanie o suwakach — wielka litera, zgoda liczby, iloraz z „+ 1” (poprawki recenzji)', () => {
  const k = idx('ogolnie');
  const at = (lampki: number, zakres: number): string => {
    const { states, env } = runSteps(lesson, DEFAULT, { lampki, zakres }, ANSWERS);
    return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)).split('Na scenie: ')[1];
  };
  const def = at(8, 10);
  expect(def).toContain('8 lampek daje 256 możliwości');
  expect(def).toContain('+ 6. Wartości 0–5 mają po 26 źródeł, wartości 6–9 po 25 źródeł; iloraz (25 + 1) / 25 = 1,04');
  expect(at(16, 3)).toMatch(/\. Wartość 0 ma po 21\s846 źródeł, wartości 1–2 po 21\s845 źródeł/);
  expect(at(3, 10)).toContain('3 lampki dają 8 możliwości');
  expect(at(32, 7)).toContain('32 lampki dają');
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(k, states, env).find((x) => x.result.label === 'iloraz obciążenia')!;
  expect(formulaText(f)).toBe('( 25 + 1 ) / 25 = 1,04');
});

it('zadanie 2: status z odmianą lampek; zadanie 4: odmiana „losowanie”', () => {
  const z2 = task('4.13-z2') as ManipulationTask;
  const env = makeEnv(DEFAULT, { lampki: 3 });
  expect(z2.check(z2.demo.init(env), env).status).toMatch(/^3 lampki: 8 = 10 × 0 \+ 8/);
  const fmt = ((task('4.13-z4') as PredictTask).input as { format: (v: number) => string }).format;
  expect([1, 1.6, 2, 5].map(fmt)).toEqual(['1 losowanie', '1,6 losowania', '2 losowania', '5 losowań']);
});

it('typowe pomyłki w predykcjach są „daleko”', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const p1 = lesson.steps[idx('ulamek')].predict!, p2 = lesson.steps[idx('reszta')].predict!;
  expect(p1.reveal('tak', states[idx('ulamek') + 1], env).verdict).toBe('daleko');
  expect(p2.reveal('rowno', states[idx('reszta') + 1], env).verdict).toBe('daleko');
  const z4 = task('4.13-z4') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const e = makeEnv(seed, {}), st = z4.demo!.init(e);
    expect(z4.reveal(1.33, st, e).verdict).toBe('daleko');
    expect(z4.reveal(1.6, st, e).verdict).toBe('trafione');
    expect(z4.reveal(1.9, st, e).verdict).toBe('blisko');
  }
});

describe('klucze odpowiedzi', () => {
  it('zadanie 1: 1,5; pomyłki odrzucone', () => {
    const z1 = task('4.13-z1') as NumericTask;
    expect(z1.answer).toBe(1.5);
    expect(gradeTask(z1, '1,5').correct).toBe(true);
    for (const w of ['1', '0,67', '0,125', '3', '2,67']) expect(gradeTask(z1, w).correct, w).toBe(false);
  });
  it('zadanie 2: tylko 10 lampek spełnia warunek', () => {
    const z2 = task('4.13-z2') as ManipulationTask;
    const ok: number[] = [];
    for (let b = 3; b <= 16; b++) {
      const env = makeEnv(DEFAULT, { lampki: b });
      if (z2.check(z2.demo.init(env), env).ok) ok.push(b);
    }
    expect(ok).toEqual([10]);
    expect(103 / 102).toBeLessThan(1.01);
    expect(52 / 51).toBeGreaterThan(1.01);
  });
  it('zadanie 3: błędne (b) i (c); zadanie 5: a, c, d', () => {
    const z3 = task('4.13-z3') as FindErrorTask;
    expect(z3.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['b', 'c']);
    const z5 = task('4.13-z5') as ChoiceTask;
    expect(z5.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a', 'c', 'd']);
  });
  it('zadanie 4: prawda 8 / 5, symulacja blisko 1 600 losowań (3 ziarna)', () => {
    const z4 = task('4.13-z4') as PredictTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const e = makeEnv(seed, {}), st = z4.demo!.init(e) as { draws: number };
      expect(z4.reveal(1.6, st, e).truthText).toBe('1,6');
      expect(Math.abs(st.draws - 1600)).toBeLessThan(5 * Math.sqrt(1000 * 0.375) / 0.625);
    }
  });
});

it('podpisy w kadrze: kroki, krok 3 na skrajach suwaków, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const lampki of [3, 4, 5, 8, 9, 32]) for (const zakres of [2, 6, 10, 19, 20]) {
    const { views } = runSteps(lesson, DEFAULT, { lampki, zakres }, ANSWERS);
    expect(labelProblems(views[idx('ogolnie') + 1], AREA.kroki.W, AREA.kroki.H, `krok 3: ${lampki}/${zakres}`)).toEqual([]);
  }
  const sb = lesson.sandbox, base = defaults(sb);
  for (const lampki of [3, 8, 9, 32]) for (const n of [2, 3, 16, 20]) for (const metoda of ['reszta', 'mnozenie', 'zaokr', 'odrzucanie']) for (const duzy of [false, true]) {
    const env = makeEnv(DEFAULT, { ...base, lampki, n, metoda, duzy, losowania: 1000 });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${lampki}/${n}/${metoda}/${duzy}`)).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const d = trap.demo!;
    for (const p of d.params) for (const v of p.values ?? (p.options ?? []).map((o) => o.value)) {
      const env = makeEnv(DEFAULT, { ...defaults(d), [p.id]: v });
      expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${String(v)}`)).toEqual([]);
    }
  }
  for (const t of lesson.tasks) {
    const d = (t as { demo?: Demo<unknown> }).demo;
    if (!d) continue;
    const values = d.params[0]?.min !== undefined ? Array.from({ length: d.params[0].max! - d.params[0].min! + 1 }, (_, i) => d.params[0].min! + i) : [undefined];
    for (const v of values) for (const answers of [{}, { [t.id]: 1.6 }]) {
      const env = makeEnv(DEFAULT, v === undefined ? {} : { [d.params[0].id]: v }, answers);
      expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, `${t.id} ${String(v)}`)).toEqual([]);
    }
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    for (const t of [0.1, 0.5, 0.95]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((s) => s.why), t.correctReasoning);
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('pułapka o mnożeniu: nie twierdzi, że każdy pełny przepis daje 3, 3, 2', () => {
  const bodies = lesson.traps.map((t) => t.body).join('\n');
  expect(bodies).not.toContain('Każdy przepis');
  expect(bodies).toContain('nie da 3 równych słupków');
  const counts = (f: (u: number) => number): number[] => { const c = [0, 0, 0]; for (let u = 0; u < 8; u++) c[f(u)]++; return c.sort((a, b) => b - a); };
  expect(counts((u) => u % 3)).toEqual([3, 3, 2]);
  expect(counts((u) => Math.floor((u * 3) / 8))).toEqual([3, 3, 2]);
  expect(bodies).toContain('Najrówniej da się 3, 3, 2 i tyle właśnie dają reszta i mnożenie');
});
