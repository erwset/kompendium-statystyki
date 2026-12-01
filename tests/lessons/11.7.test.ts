import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_CF, PREDICT_WIDTH, type State } from '../../src/lessons/11.7/lesson';
import { AA_OFFLINE, AA_ZERO, DEFAULT_WORLD, aaChunk, task3Count } from '../../src/lessons/11.7/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_CF]: 19.66, [PREDICT_WIDTH]: 'szerszy' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const PARAMS: Params[] = [{}, { rytm: false }, { poprawka: 'r' }, { poprawka: 'nw' }, { prawda: true }];

// ── niezależne przeliczenie: najmniejsze kwadraty z równań normalnych (eliminacja Gaussa) ──
const Y = [
  20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7,
  20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
  19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2,
  18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0,
];
function ols(y: number[], t0: number, season: boolean): { b: number[]; e: number[]; se2: number; inv: number[][] } {
  const rows = y.map((_, t) => {
    const r = [1, t, t >= t0 ? 1 : 0, t >= t0 ? t - t0 : 0];
    if (season) for (let d = 1; d < 7; d++) r.push(t % 7 === d ? 1 : 0);
    return r;
  });
  const k = rows[0].length;
  const A = Array.from({ length: k }, (_, i) => [...Array.from({ length: k }, (_, j) => rows.reduce((s, r) => s + r[i] * r[j], 0)), ...Array.from({ length: k }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < k; c++) {
    let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const v = A[c][c]; for (let j = 0; j < 2 * k; j++) A[c][j] /= v;
    for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c]; for (let j = 0; j < 2 * k; j++) A[r][j] -= f * A[c][j]; }
  }
  const inv = A.map((r) => r.slice(k));
  const xty = Array.from({ length: k }, (_, i) => rows.reduce((s, r, t) => s + r[i] * y[t], 0));
  const b = inv.map((r) => r.reduce((s, v, j) => s + v * xty[j], 0));
  const e = y.map((v, t) => v - rows[t].reduce((s, x, j) => s + x * b[j], 0));
  return { b, e, se2: e.reduce((s, v) => s + v * v, 0) / (y.length - k), inv };
}

describe('przeliczenie inną drogą', () => {
  const m = ols(Y, 35, true), plain = ols(Y, 35, false);
  const r = m.e.slice(1).reduce((s, v, i) => s + v * m.e[i], 0) / m.e.reduce((s, v) => s + v * v, 0);
  it('współczynniki, przedłużona linia, średni efekt (krok 3, 4, 5)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(formulasAt(idx('przedluzenie'), states, env)[0].result.value).toBeCloseTo(m.b[0] + m.b[1] * 35, 1);
    expect(formulasAt(idx('skok'), states, env)[0].result.value).toBeCloseTo(m.b[2] + m.b[3] * 10, 1);
    expect(m.b[2]).toBeCloseTo(-1.2015, 3);
    expect(plain.b[2]).toBeCloseTo(-1.638, 3);
    const f5 = formulasAt(idx('rytm'), states, env);
    expect(f5[1].result.value).toBeCloseTo(plain.b[2] + plain.b[3] * 10, 1);
  });
  it('błąd skoku, autokorelacja reszt i przedział po poprawce (krok 6)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const se = Math.sqrt(m.se2 * m.inv[2][2]);
    expect(se).toBeCloseTo(0.215, 3);
    expect(r).toBeCloseTo(0.317, 3);
    const f = formulasAt(idx('przedzial'), states, env);
    expect(f[1].result.value).toBeCloseTo(se * Math.sqrt((1 + r) / (1 - r)), 2);
    expect(f[2].result.text).toBe('−1,80');
    expect(f[0].result.text).toBe('−1,63');
  });
  it('test fałszywej daty: 26 dat, p = 1/27 (krok 7)', () => {
    const jumps: number[] = []; for (let d = 5; d <= 30; d++) jumps.push(ols(Y.slice(0, 35), d, true).b[2]);
    const count = jumps.filter((j) => Math.abs(j) >= Math.abs(m.b[2])).length;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(formulasAt(idx('falszywa'), states, env)[0].result.value).toBeCloseTo((1 + count) / (1 + jumps.length), 12);
    expect(jumps.length).toBe(26);
    expect(Math.min(...jumps)).toBeCloseTo(-0.898, 2);
  });
});

/** „a + (−b) × c” → „a + −b × c”: sprawdzarka działań czyta liczbę ujemną w nawiasie po zdjęciu nawiasu. */
const unparen = (t: string): string => t.replace(/\((−\d+(?:,\d+)?)\)/g, '$1');

describe('teksty kroków', () => {
  it('pokazane składniki dają pokazany wynik (każde ustawienie przełączników)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const [seed, params] of [...PARAMS.map((p) => [DEFAULT, p] as const), [2, {} as Params] as const, [12345, {} as Params] as const]) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(unparen(formulaText(f)), `${JSON.stringify(params)}, ${step.id}`);
        found += expectArithmetic(unparen(richToPlain(resolveText(step.what, states[k + 1], env))), `${JSON.stringify(params)}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(5);
    }
  });
  it('wzory słowne: stały operator „+”, liczba ujemna w nawiasie (każde ustawienie przełączników)', () => {
    for (const params of PARAMS) {
      const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS);
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) {
          if (!f.expr.some((t) => typeof t !== 'string' && /nachylenie/.test(t.label))) continue;
          for (const t of f.expr) {
            if (typeof t === 'string') expect(['+', '×'], `${step.id}: ${formulaText(f)}`).toContain(t);
            else if (t.value < 0 && k > 0 && !/^skok/.test(t.label)) expect(t.text, formulaText(f)).toMatch(/^\(−/);
          }
        }
      });
    }
  });
  it('zadanie 2: 1 − p i „mniejsze + 1” to osobne pomyłki', () => {
    const z2 = task('11.7-z2') as NumericTask;
    expect(gradeTask(z2, '0,37').correct).toBe(true);
    for (const v of ['0,63', '0,667']) {
      const g = gradeTask(z2, v);
      expect(g.correct).toBe(false);
      expect(z2.mistakes!.some((m) => Math.abs(m.value - Number(v.replace(',', '.'))) <= (m.tolerance ?? 0))).toBe(true);
    }
  });
  it('liczby ze specyfikacji w tekstach', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(what('pytanie')).toContain('18,49 − 20,31 = −1,82 ms');
    expect(what('linia')).toContain('= 20,77 ms');
    expect(what('przedluzenie')).toContain('= 19,66 ms');
    expect(what('przedluzenie')).toContain('19,75 ms');
    expect(what('skok')).toContain('= −1,26 ms');
    expect(what('rytm')).toContain('= −1,53 ms');
    expect(what('przedzial')).toContain('= −0,60 ms');
    expect(what('przedzial')).toContain('od −1,79 do −0,61 ms');
    expect(what('falszywa')).toContain('czyli 0,037');
    expect(what('odpowiedz')).toContain('od −1,80 do −0,60 ms');
  });
  it('predykcja linii: trafiona prawda, „średnia przed” zawsze daleko', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const p = lesson.steps[idx('przedluzenie')].predict as PredictTask;
    const st = states[idx('przedluzenie')];
    expect(p.reveal(19.66, st, env).verdict).toBe('trafione');
    expect(p.reveal(20.31, st, env).verdict).toBe('daleko');
    expect(p.reveal(20.0, st, env).verdict).toBe('daleko');
    expect(p.reveal(19.9, st, env).verdict).toBe('blisko');
    const w = lesson.steps[idx('przedzial')].predict as PredictTask;
    expect(w.reveal('taki', states[idx('przedzial')], env).verdict).toBe('daleko');
  });
});

describe('zadania', () => {
  it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z1 = task('11.7-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(-1.8016, 3);
    expect(gradeTask(z1, '−1,80').correct).toBe(true);
    for (const w of ['-1,63', '-1,50', '-2,04']) expect(gradeTask(z1, w).correct).toBe(false);
    const z2 = task('11.7-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(10 / 27, 12);
    expect(gradeTask(z2, '0,37').correct).toBe(true);
    for (const w of ['0,346', '0,63']) expect(gradeTask(z2, w).correct).toBe(false);
    const z4 = task('11.7-z4') as ChoiceTask;
    expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['niepewnosc']);
    const z5 = task('11.7-z5') as FindErrorTask;
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
  });
  it('zadanie 3: liczba alarmów przy ziarnie domyślnym trafiona; „5 na 100” daleko', () => {
    const z3 = task('11.7-z3') as PredictTask, env = makeEnv(DEFAULT, {});
    const c = task3Count(env);
    expect(c).toBeGreaterThanOrEqual(34);
    expect(c).toBeLessThanOrEqual(54);
    expect(z3.reveal(c, undefined, env).verdict).toBe('trafione');
    expect(z3.reveal(5, undefined, env).verdict).toBe('daleko');
    let near = 0; for (let s = 1; s <= 8; s++) { const k = task3Count(makeEnv(s, {})); if (k >= 20 && k <= 65) near++; }
    expect(near).toBeGreaterThanOrEqual(7);
  });
});

describe('twierdzenia losowe', () => {
  it('fałszywe alarmy przy pamięci 0,5: zwykły ok. 22%, poprawka z r wyraźnie mniej', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const acc = aaChunk({ ...DEFAULT_WORLD, step: 0 }, { season: true, slope: true }, makeEnv(DEFAULT, {}).rng(77), 600, AA_ZERO);
    const brak = acc.brak / acc.runs, r = acc.r / acc.runs, nw = acc.nw / acc.runs;
    const se = Math.sqrt((AA_OFFLINE.brak * (1 - AA_OFFLINE.brak)) / acc.runs);
    expect(Math.abs(brak - AA_OFFLINE.brak)).toBeLessThan(3 * se + 0.03);
    expect(r).toBeLessThan(brak - 0.05);
    expect(nw).toBeLessThan(brak + 0.02);
  });
});

describe('sceny', () => {
  const trapViews = (): Array<[string, SceneSpec]> => lesson.traps.flatMap((t) => {
    const d = t.demo as Demo<unknown> | undefined;
    if (!d) return [];
    return demoVariants(d).map(({ label, params }) => { const env = makeEnv(DEFAULT, params); return [`${t.id}/${label}`, d.view(d.init(env), env)] as [string, SceneSpec]; });
  });
  it('podpisy w kadrze: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const params of PARAMS) runSteps(lesson, DEFAULT, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)).toEqual([]));
    for (const { label, params } of demoVariants(lesson.sandbox)) for (const seed of [DEFAULT, 2]) {
      const env = makeEnv(seed, params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${label}/${seed}`)).toEqual([]);
    }
    for (const [where, v] of trapViews()) expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, where)).toEqual([]);
    for (const t of lesson.tasks) if ('demo' in t && t.demo) {
      const env = makeEnv(DEFAULT, {});
      expect(labelProblems(t.demo.view(t.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
    }
  });
  it('pułapka 3: model bez zmiany nachylenia przesadza, ze zmianą „efekt słabnie”, pas ok. 3 razy szerszy', () => {
    const d = lesson.traps[2].demo as Demo<unknown>;
    const ro = (nachyl: boolean): number[] => { const env = makeEnv(DEFAULT, { nachyl }); return (d.readouts!(d.init(env), env)).map((x) => x.value ?? NaN); };
    const flat = ro(false), slope = ro(true);
    expect(flat[0]).toBeLessThan(-1.4);
    expect(slope[0]).toBeGreaterThan(-0.9);
    expect(slope[2] / slope[1]).toBeGreaterThan(2.5);
    expect(slope[2] / slope[1]).toBeLessThan(6);
    expect(lesson.traps[2].body).toContain(`${slope[2].toFixed(2).replace('.', ',')} ms`);
  });
  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
  }
  for (const t of lesson.traps) texts.push(t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
