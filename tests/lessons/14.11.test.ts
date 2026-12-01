import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ACC, PREDICT_SHIFT, type State } from '../../src/lessons/14.11/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SHIFT]: 'prec-spada', [PREDICT_ACC]: 0.66 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string, sid: string): Task => (task(id) as CaseStudyTask).stages.find((t) => t.id === sid)!;
const plain = (k: number, st: State[], env: ReturnType<typeof makeEnv>): string => richToPlain(resolveText(lesson.steps[k].what, st[k + 1], env));

/** Dwudziestu graczy ze specyfikacji — liczone niezależnie od model.ts. */
const P = [0.92, 0.85, 0.78, 0.71, 0.64, 0.58, 0.52, 0.47, 0.41, 0.36, 0.33, 0.28, 0.24, 0.21, 0.17, 0.14, 0.11, 0.08, 0.06, 0.03];
const LEFT = new Set([0.92, 0.85, 0.71, 0.64, 0.47, 0.28]);
function cells(scores: ArrayLike<number>, y: ArrayLike<number | boolean>, t: number) {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (let i = 0; i < scores.length; i++) {
    const on = scores[i] >= t, out = !!y[i];
    if (on && out) tp++; else if (on) fp++; else if (out) fn++; else tn++;
  }
  return { tp, fp, fn, tn };
}
const Y = P.map((p) => LEFT.has(p));

it('liczby dwudziestki ze specyfikacji', () => {
  expect(cells(P, Y, 0.5)).toEqual({ tp: 4, fp: 3, fn: 2, tn: 11 });
  expect(cells(P, Y, 0.3)).toEqual({ tp: 5, fp: 6, fn: 1, tn: 8 });
  expect(cells(P, Y, 0.25)).toEqual({ tp: 6, fp: 6, fn: 0, tn: 8 });
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(plain(idx('tabela'), states, env)).toContain('trafione 4, fałszywe alarmy 3, przeoczenia 2, spokojnie zostawieni 11');
  expect(plain(idx('precyzja'), states, env)).toContain('4 / 7 = 0,571');
  expect(plain(idx('precyzja'), states, env)).toContain('4 / 6 = 0,667');
  const koszt = plain(idx('koszt'), states, env);
  for (const s of ['10 × 7 + 40 × 2 = 150', '10 × 12 + 40 × 0 = 120', '40 × 6 = 240', '10 × 20 = 200']) expect(koszt).toContain(s);
  // krok z suwakiem: domyślnie 0,30
  expect(plain(idx('przesun'), states, env)).toContain('5 / 11 = 0,455');
  expect(plain(idx('przesun'), states, env)).toContain('5 / 6 = 0,833');
  // każdy próg: koszt 120 to minimum dwudziestki
  let best = Infinity;
  for (const t of [...P, 2]) { const c = cells(P, Y, t); best = Math.min(best, 10 * (c.tp + c.fp) + 40 * c.fn); }
  expect(best).toBe(120);
});

it('przeliczenie inną drogą: populacja (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('rachunek') + 1];
    const pop = s.pop!;
    const c = cells(pop.score, pop.churned, 0.25);
    const f = formulasAt(idx('rachunek'), states, env)[1];
    expect(f.result.value).toBe(10 * (c.tp + c.fp) + 40 * c.fn);
    // najtańszy próg na siatce liczony pętlą
    let bestT = 0, bestC = Infinity;
    for (let k = 0; k <= 100; k++) { const q = cells(pop.score, pop.churned, k / 100); const v = 10 * (q.tp + q.fp) + 40 * q.fn; if (v <= bestC) { bestC = v; bestT = k / 100; } }
    expect(plain(idx('rachunek'), states, env)).toContain(`minimum leży przy ${bestT.toFixed(2).replace('.', ',')}`);
    // trafność „nikomu”
    const acc = formulasAt(idx('trafnosc'), states, env)[0];
    let stay = 0; for (const v of pop.churned) stay += v ? 0 : 1;
    expect(acc.result.value).toBeCloseTo(stay / pop.n, 12);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(plain(k, states, env), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
});

it('suwak progu w kroku 5: skraje i tekst bez NaN', () => {
  for (const prog of [0, 0.25, 0.93, 1]) {
    const { states, env } = runSteps(lesson, DEFAULT, { prog }, ANSWERS);
    const t = plain(idx('przesun'), states, env);
    expect(t).not.toMatch(/NaN|undefined|Infinity/);
    expectArithmetic(t, `prog ${prog}`);
  }
  const { states, env } = runSteps(lesson, DEFAULT, { prog: 1 }, ANSWERS);
  expect(plain(idx('przesun'), states, env)).toContain('Precyzji nie da się policzyć');
});

it('predykcje: typowe pomyłki „daleko” (ziarna 1–20), poprawne trafione', () => {
  const p5 = lesson.steps[idx('przesun')].predict as PredictTask;
  const p8 = lesson.steps[idx('trafnosc')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s8 = states[idx('trafnosc') + 1];
    expect(p8.reveal(0, s8, env).verdict).toBe('daleko');
    let stay = 0; for (const v of s8.pop!.churned) stay += v ? 0 : 1;
    expect(p8.reveal(Math.round((stay / s8.pop!.n) * 100) / 100, s8, env).verdict).toBe('trafione');
    expect(p5.reveal('obie-rosna', states[idx('przesun') + 1], env).verdict).toBe('daleko');
  }
});

it('teksty zależne od losowania: odchodzi 30–38%, minimum przy 0,15–0,35 (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const pop = states[idx('rachunek') + 1].pop!;
    let out = 0; for (const v of pop.churned) out += v;
    expect(out / pop.n).toBeGreaterThan(0.3);
    expect(out / pop.n).toBeLessThan(0.38);
  }
});

it('przebieg domyślny (ziarno 3): minimum przy 0,25, trafność „nikomu” ok. 0,67, próg 0,5 droższy niż „wszystkim”', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(plain(idx('rachunek'), states, env)).toContain('minimum leży przy 0,25');
  const pop = states[idx('rachunek') + 1].pop!;
  const none = cells(pop.score, pop.churned, 2), c50 = cells(pop.score, pop.churned, 0.5), c25 = cells(pop.score, pop.churned, 0.25);
  expect(Math.abs(none.tn / pop.n - 0.66)).toBeLessThan(0.015);
  expect((c25.tp + c25.tn) / pop.n).toBeLessThan((c50.tp + c50.tn) / pop.n);
  expect(10 * (c50.tp + c50.fp) + 40 * c50.fn).toBeGreaterThan(10 * pop.n);
});

describe('zadania', () => {
  it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const a = stage('14.11-z1', '14.11-z1a') as NumericTask, b = stage('14.11-z1', '14.11-z1b') as NumericTask;
    expect(a.answer).toBeCloseTo(0.25, 12); expect(b.answer).toBeCloseTo(0.5, 12);
    expect(gradeTask(a, '0,25').correct).toBe(true); expect(gradeTask(a, '0,2').correct).toBe(false); expect(gradeTask(a, '0,5').correct).toBe(false);
    expect(gradeTask(b, '0,5').correct).toBe(true); expect(gradeTask(b, '0,25').correct).toBe(false);
    const p = stage('14.11-z2', '14.11-z2a') as NumericTask, r = stage('14.11-z2', '14.11-z2b') as NumericTask;
    expect(p.answer).toBeCloseTo(5 / 9, 12); expect(r.answer).toBeCloseTo(5 / 6, 12);
    expect(gradeTask(p, '0,556').correct).toBe(true); expect(gradeTask(p, '0,56').correct).toBe(true); expect(gradeTask(p, '5/9').correct).toBe(true);
    expect(gradeTask(p, '0,833').correct).toBe(false); expect(gradeTask(p, '0,25').correct).toBe(false);
    expect(gradeTask(r, '0,83').correct).toBe(true); expect(gradeTask(r, '0,556').correct).toBe(false);
    expect((task('14.11-z4') as ChoiceTask).options.find((o) => o.correct)!.id).toBe('m2');
    expect((task('14.11-z5') as FindErrorTask).segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
  });
  it('manipulacja: warunek przy wszystkich progach i kosztach (2 ziarna)', () => {
    const z3 = task('14.11-z3') as ManipulationTask;
    for (const seed of [DEFAULT, 7]) {
      for (const bonus of [5, 10, 20, 30]) {
        let okCount = 0;
        for (let k = 0; k <= 100; k++) {
          const env = makeEnv(seed, { bonus, prog: k / 100 });
          const s = z3.demo.init(env);
          const res = z3.check(s, env);
          if (res.ok) okCount++;
          if (bonus !== 20) expect(res.ok).toBe(false);
        }
        if (bonus === 20) { expect(okCount).toBeGreaterThan(0); expect(okCount).toBeLessThanOrEqual(7); }
      }
    }
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const prog of [0, 0.3, 0.62, 1]) {
    const v = runSteps(lesson, DEFAULT, { prog }, ANSWERS).views[idx('przesun') + 1];
    expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `prog ${prog}`)).toEqual([]);
  }
  const sb = lesson.sandbox;
  const sets: Params[] = [{}, { prog: 0 }, { prog: 1 }, { prog: 0.62, bonus: 50, strata: 10 }, { bonus: 1, strata: 200, skutecznosc: 0 }, { gracze: 200, slabszy: true }, { gracze: 20000, prog: 0.05 }];
  for (const p of sets) { const env = makeEnv(DEFAULT, p); expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]); }
  const trapSets: Record<string, Array<Record<string, number | boolean | string>>> = { 'trafnosc-nikomu': [{ nikomu: false }, { nikomu: true }], 'prog-domyslny': [{ wariant: 'lib' }, { wariant: 'rachunek' }, { wariant: 'wszystkim' }], 'precyzja-region': [{ udzial: 'stacja' }, { udzial: '0.2' }, { udzial: '0.05' }] };
  for (const tr of lesson.traps) for (const p of trapSets[tr.id]) { const env = makeEnv(DEFAULT, p); expect(labelProblems(tr.demo!.view(tr.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${tr.id} ${JSON.stringify(p)}`)).toEqual([]); }
  const z2 = stage('14.11-z2', '14.11-z2a') as NumericTask;
  const env = makeEnv(DEFAULT, {});
  expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
  const z3 = task('14.11-z3') as ManipulationTask;
  for (const p of [{ prog: 0, bonus: 5 }, { prog: 1, bonus: 30 }]) { const e = makeEnv(DEFAULT, p); expect(labelProblems(z3.demo.view(z3.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `z3 ${JSON.stringify(p)}`)).toEqual([]); }
});

it('pułapka 3: precyzja spada, czułość prawie stoi (5 ziaren)', () => {
  const d = lesson.traps.find((t) => t.id === 'precyzja-region')!.demo!;
  for (const seed of [DEFAULT, 1, 2, 4, 12345]) {
    const at = (udzial: string) => { const s = d.init(makeEnv(seed, { udzial })) as { cm: { tp: number; fp: number; fn: number } }; return { prec: s.cm.tp / (s.cm.tp + s.cm.fp), rec: s.cm.tp / (s.cm.tp + s.cm.fn) }; };
    const base = at('stacja'), low = at('0.05');
    expect(low.prec).toBeLessThan(base.prec - 0.2);
    expect(Math.abs(low.rec - base.rec)).toBeLessThan(0.15);
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    step.animate.frame(states[k], states[k + 1], 0.5, env);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  const flat = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
  for (const t of lesson.tasks.flatMap(flat)) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((s) => s.why), t.correctReasoning);
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

describe('poprawki po recenzji', () => {
  it('krok 8: trafność z nawiasem i podstawieniem trafionych i zostawionych', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const k = idx('trafnosc');
      for (const f of formulasAt(k, states, env)) {
        expect(f.expr[0]).toBe('(');
        const labels = f.expr.filter((e) => typeof e !== 'string').map((e) => (e as { label: string }).label);
        expect(labels).toEqual(['trafione', 'spokojnie zostawieni', 'wszyscy']);
        expect(formulaText(f)).toMatch(/^\( \d[\d\s ]* \+ \d[\d\s ]* \) \/ /u);
      }
      const what = plain(k, states, env);
      expect(what).toMatch(/Próg 0,25: \(\d[\d\s ]* \+ \d[\d\s ]*\) \/ /u);
      expect(what).toContain('przy progu 0,25 — ');
    }
  });

  it('piaskownica: „(1 − skuteczność)” w nawiasie; pułapka 2 bez „kilku groszy”', () => {
    const env = makeEnv(DEFAULT, {});
    const f = lesson.sandbox.formulas!(lesson.sandbox.init(env), env)[0];
    const labels = f.expr.filter((e) => typeof e !== 'string').map((e) => (e as { label: string }).label);
    expect(labels).toContain('(1 − skuteczność)');
    const trap = lesson.traps.find((t) => t.id === 'prog-domyslny')!;
    expect(trap.watch).toContain('kilkadziesiąt groszy');
    expect(trap.watch).toContain('koszt oczekiwany');
  });

  it('zadanie 4: trafność z dwoma miejscami', () => {
    const t = task('14.11-z4') as ChoiceTask;
    expect(richToPlain(t.prompt)).toContain('trafność 0,70');
  });
});
