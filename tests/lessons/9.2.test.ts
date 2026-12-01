/**
 * Lekcja 9.2 „R² = 0,93 — czyli model jest dobry?” — testy szczegółowe.
 * Liczby ze specyfikacji przeliczone własnymi pętlami (bez model.ts), działania w tekstach, twierdzenia
 * losowe na wielu ziarnach, zadania, animacje, podpisy w kadrze, słownik.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_RES, type State } from '../../src/lessons/9.2/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const avg = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Prosta najmniejszych kwadratów i R² — własne pętle. */
function ols(x: readonly number[], y: readonly number[]): { a: number; b: number; res: number[]; rss: number; tss: number; r2: number } {
  const mx = avg(x), my = avg(y);
  let sxy = 0, sxx = 0, tss = 0;
  x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; tss += (y[i] - my) ** 2; });
  const b = sxy / sxx, a = my - b * mx, res = y.map((v, i) => v - a - b * x[i]);
  const rss = res.reduce((s, r) => s + r * r, 0);
  return { a, b, res, rss, tss, r2: 1 - rss / tss };
}
const AV = Array.from({ length: 20 }, (_, i) => 5 + 3 * i);
const MS = [9.4, 10.3, 11.2, 11.3, 11.0, 11.7, 12.3, 13.3, 13.7, 13.5, 14.4, 15.4, 16.4, 17.7, 17.9, 20.0, 21.5, 22.8, 23.7, 26.4];

describe('liczby ze specyfikacji', () => {
  it('pięć sesji: reszty, sumy kwadratów, R², odchylenie reszt', () => {
    const f = ols([2, 4, 5, 6, 8], [15, 19, 17, 18, 21]);
    expect(f.a).toBeCloseTo(13.75, 10); expect(f.b).toBeCloseTo(0.85, 10);
    [-0.45, 1.85, -1, -0.85, 0.45].forEach((r, i) => expect(f.res[i]).toBeCloseTo(r, 10));
    expect(f.rss).toBeCloseTo(5.55, 10); expect(f.tss).toBeCloseTo(20, 10); expect(f.r2).toBeCloseTo(0.7225, 10);
    expect(Math.sqrt(f.rss / 5)).toBeCloseTo(1.054, 3);
    const { states, env } = runSteps(lesson, DEFAULT);
    const r2 = lesson.steps[idx('r2')].formulas!(states[idx('r2') + 1], env)[0];
    expect(r2.result.value).toBeCloseTo(f.r2, 10);
    expect(formulaText(r2)).toBe('1 − 5,55 / 20 = 0,7225');
  });
  it('Arena: prosta, R², łuk, krzywa', () => {
    const f = ols(AV, MS);
    expect(f.a).toBeCloseTo(6.6987, 3); expect(f.b).toBeCloseTo(0.26855, 4);
    expect(f.r2).toBeCloseTo(0.9285, 3); expect(f.rss).toBeCloseTo(33.23, 2); expect(f.tss).toBeCloseTo(464.85, 2);
    expect(f.res.map((r) => (r > 0 ? '+' : '−')).join('')).toBe('++++' + '−'.repeat(12) + '++++');
    const { states, env } = runSteps(lesson, DEFAULT, { awatary2: true });
    const k = idx('luk');
    expect(formulaText(lesson.steps[k].formulas!(states[k + 1], env)[0])).toBe('1 − 4,4 / 464,8 = 0,99');
    expect(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env))).toContain('4 dodatnie, 12 ujemnych i 4 dodatnie');
    const plain = runSteps(lesson, DEFAULT);
    expect(formulaText(lesson.steps[k].formulas!(plain.states[k + 1], plain.env)[0])).toBe('1 − 33,2 / 464,8 = 0,93');
    expect(richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, plain.states[8], plain.env))).toContain('6,70 + 0,269 × 80 = 28,2 ms');
  });
  it('200 sesji: R² i odchylenie reszt przeliczone pętlą (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const k = idx('odchylenie'), p = states[k + 1].pair!;
      const f = ols(p.x, p.y);
      const fs = lesson.steps[k].formulas!(states[k + 1], env);
      expect(fs[2].result.value).toBeCloseTo(Math.sqrt(Math.round(f.rss * 10) / 10 / p.x.length), 9);
      expect(Math.abs(fs[2].result.value - Math.sqrt(f.rss / p.x.length))).toBeLessThan(0.001);
    }
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, oba położenia przełącznika)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const awatary2 of [false, true]) {
      const { states, env } = runSteps(lesson, seed, { awatary2 });
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of step.formulas?.(states[k + 1], env) ?? []) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(5);
    }
  }
  for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation]) expectArithmetic(richToPlain(h), t.id);
  for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), t.id);
});

it('„błąd o połowę mniejszy” nigdy nie jest „blisko”, a prawda — trafiona (ziarna 1–20)', () => {
  const p = lesson.steps[idx('odchylenie')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed);
    const st = states[idx('odchylenie') + 1], f = ols(st.pair!.x, st.pair!.y);
    for (const g of [2, 2.04, 1.96, 2.1]) expect(p.reveal(g, st, env).verdict, `ziarno ${seed}, ${g}`).toBe('daleko');
    expect(p.reveal(Math.sqrt(f.rss / f.res.length), st, env).verdict).toBe('trafione');
  }
});

it('przebieg domyślny: R² blisko prawdziwego 0,49, odchylenie reszt blisko 2,86 ms', () => {
  const { states } = runSteps(lesson, DEFAULT);
  const p = states[idx('odchylenie') + 1].pair!, f = ols(p.x, p.y);
  expect(Math.abs(f.r2 - 0.49)).toBeLessThan(0.01);
  expect(Math.abs(Math.sqrt(f.rss / p.x.length) - 4 * Math.sqrt(0.51))).toBeLessThan(0.04);
});

it('piaskownica przy ustawieniach domyślnych „200 sesji” = dane z kroków', () => {
  const { states } = runSteps(lesson, DEFAULT);
  const env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), zestaw: 'para' });
  const s = lesson.sandbox.init(env) as { data: { x: number[]; y: number[] } };
  expect(s.data).toEqual(states[idx('odchylenie') + 1].pair);
});

describe('pułapki', () => {
  const demo = (i: number): Demo<any> => lesson.traps[i].demo!;
  it('1: łuk prawdy minus prosta ma znaki + − + przy każdym szumie (5 ziaren)', () => {
    for (const seed of [1, 2, 3, 4, 5]) for (const szum of [0.2, 1, 3]) {
      const s = demo(0).init(makeEnv(seed, { szum, kwadrat: false }));
      const f = ols(s.data.x, s.data.y);
      const arc = AV.map((a) => 10 + 0.004 * a * a - f.a - f.b * a);
      expect(arc[0] > 0 && arc[10] < 0 && arc[19] > 0).toBe(true);
    }
  });
  it('1: średnie R² w tekście zgodne ze specyfikacją', () => {
    const body = richToPlain(lesson.traps[0].body);
    expect(body).toContain('Średnio z 500 losowań R² prostej wynosi 0,95 przy szumie 0,2 ms, 0,91 przy 1,0 ms i 0,70 przy 3,0 ms.');
  });
  it('2: R² małe, a t nachylenia duże (8 ziaren)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const r = demo(1).readouts!(demo(1).init(makeEnv(seed, {})), makeEnv(seed, {}));
      expect(r[0].value!).toBeLessThan(0.08);
      expect(r[2].value!).toBeGreaterThan(5);
    }
  });
  it('3: R² nigdy nie spada po dodaniu kolumny; średnio ok. k / 19 (40 ziaren)', () => {
    let sum10 = 0;
    for (let seed = 1; seed <= 40; seed++) for (const awatary of [false, true]) {
      const s = demo(2).init(makeEnv(seed, { k: 10, awatary }));
      for (let k = 1; k < s.r2.length; k++) expect(s.r2[k]).toBeGreaterThanOrEqual(s.r2[k - 1] - 1e-12);
      if (!awatary) sum10 += s.r2[10];
    }
    expect(Math.abs(sum10 / 40 - 10 / 19)).toBeLessThan(0.06);
  });
  it('3: oczekiwane z szumu odejmuje kolumny już w modelu (z awatarami: k / 18)', () => {
    const env = makeEnv(1, { k: 10, awatary: true });
    const s = demo(2).init(env);
    const r = demo(2).readouts!(s, env);
    const r0 = r[2].value!;
    expect(r[1].value!).toBeCloseTo(r0 + (10 / 18) * (1 - r0), 10);
    const env0 = makeEnv(1, { k: 10, awatary: false });
    expect(demo(2).readouts!(demo(2).init(env0), env0)[1].value!).toBeCloseTo(10 / 19, 10);
    const body = richToPlain(lesson.traps[2].body);
    expect(body).toContain('k / (liczba sesji − 1 − liczba kolumn już w modelu)');
    expect(body).toContain('Przy 20 sesjach i samym szumie');
    expect(richToPlain(lesson.traps[1].body)).toContain('sesje ze 100 obiektami więcej mają średnio o ok.');
  });
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('9.2-z1') as NumericTask, z3 = task('9.2-z3') as NumericTask;
  expect(z1.answer).toBeCloseTo(0.49, 10);
  expect(gradeTask(z1, '0,49').correct).toBe(true);
  expect(gradeTask(z1, '0,51').correct).toBe(false);
  expect(gradeTask(z1, '1,96').correct).toBe(false);
  expect(z3.answer).toBeCloseTo((1 - Math.sqrt(0.36) / Math.sqrt(0.51)) * 100, 9);
  expect(gradeTask(z3, '16').correct).toBe(true);
  expect(gradeTask(z3, '16%').correct).toBe(true);
  expect(gradeTask(z3, '15').correct).toBe(false);
  expect(gradeTask(z3, '29').correct).toBe(false);
});

it('podpisy w kadrze: kroki (3 ziarna, oba przełączniki), piaskownica i pułapki na skrajach', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const awatary2 of [false, true]) {
    runSteps(lesson, seed, { awatary2 }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}/${awatary2}`)).toEqual([]));
  }
  const check = (d: Demo<any>, W: number, H: number, where: string, extra: Array<Record<string, unknown>> = [{}]): void => {
    for (const v of demoVariants(d)) for (const e of extra) {
      const env = makeEnv(DEFAULT, { ...v.params, ...e } as never);
      expect(labelProblems(d.view(d.init(env), env), W, H, `${where} ${v.label} ${JSON.stringify(e)}`)).toEqual([]);
    }
  };
  check(lesson.sandbox, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica', [{ zestaw: 'piec' }, { zestaw: 'para' }, { zestaw: 'arena' }, { zestaw: 'arena', kwadraty: true }, { zestaw: 'piec', kwadraty: true }]);
  lesson.traps.forEach((t) => check(t.demo!, AREA.pulapki.W, AREA.pulapki.H, t.id));
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT);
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, { awatary2: true }, { [PREDICT_RES]: 2 });
  const texts: string[] = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const p = lesson.steps[idx('odchylenie')].predict!;
  texts.push(p.prompt, p.explanation, ...p.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['reszta', 'suma kwadratów reszt', 'R²', 'wykres reszt', 'odchylenie reszt']) expect(findTerm(id)?.lessons).toContain('9.2');
});

it('R²: zakres 0–1 tylko na danych dopasowania; na nowych danych może być ujemne (słownik, krok, ściąga)', () => {
  expect(findTerm('R²')!.definition).toContain('poniżej 0');
  expect(lesson.sheet.words.find((w) => w.name === 'R²')!.note).toContain('ujemne');
  expect(String(lesson.steps[idx('r2')].why)).toContain('ujemne');
});

it('stan kroków: liczby nie zależą od przełącznika, tylko obraz', () => {
  const a = runSteps(lesson, DEFAULT), b = runSteps(lesson, DEFAULT, { awatary2: true });
  expect(b.states).toEqual(a.states as State[]);
});

it('piaskownica: 5 sesji — ta sama liczba miejsc przy każdym przełączniku', () => {
  const sb = lesson.sandbox as Demo<unknown>;
  const at = (p: Record<string, unknown>): string[] => { const env = makeEnv(lesson.defaultSeed!, { zestaw: 'piec', ...p }); return sb.readouts!(sb.init(env), env).slice(0, 3).map((x) => x.text); };
  const base = at({});
  expect(base).toEqual(['20', '5,55', '0,7225']);
  const quad = at({ kwadrat: true });
  expect(quad[0]).toBe('20');
});

it('odpowiedź: R² modelu obiektów z tego samego losowania co typowy błąd', () => {
  const { states, env } = runSteps(lesson, lesson.defaultSeed!, {}, { [PREDICT_RES]: 2 });
  const k = lesson.steps.findIndex((s) => s.id === 'odpowiedz');
  const txt = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(txt).toMatch(/Model obiektów \(R² = \d,\d\d w tym losowaniu, prawda 0,49\)/);
});

it('ściąga SQL: liczba sesji z tych samych wierszy co R²', () => {
  const code = lesson.sheet.sql.map((x) => x.code).join('\n');
  expect(code).not.toContain('COUNT(*)');
  expect(code).toContain('COUNT(DISTINCT sesja_id)');
});
