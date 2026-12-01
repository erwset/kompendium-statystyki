import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_SAME, PREDICT_WEIGHT, resOf, type State } from '../../src/lessons/11.11/lesson';
import { r2 } from '../../src/lessons/11.11/model';
import { methodValue } from '../../src/lessons/11.11/scene';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_WEIGHT]: 'mniejsza', [PREDICT_SAME]: 'rozne' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const VARIANTS: Params[] = [{}, { hetero: false }, { granica: 'ultra' }, { granica: 'brak' }];

/** Niezależne przeliczenie z surowych sesji: średnie, warstwy (udziały przed), ważenie (skład obu tygodni). */
function recompute(w: State['w0']): { raw: number; strata: number; ipw: number } {
  const S: Record<string, { n: number; s: number }> = {};
  w.ms.forEach((v, i) => { const k = `${w.post[i]}-${w.hw[i]}`; S[k] = S[k] ?? { n: 0, s: 0 }; S[k].n++; S[k].s += v; });
  const m = (p: number, h: number): number => S[`${p}-${h}`].s / S[`${p}-${h}`].n;
  let nB = 0, sB = 0, nA = 0, sA = 0;
  for (let h = 0; h < 3; h++) { nB += S[`0-${h}`].n; sB += S[`0-${h}`].s; nA += S[`1-${h}`].n; sA += S[`1-${h}`].s; }
  let strata = 0, ipw = 0;
  for (let h = 0; h < 3; h++) {
    strata += (S[`0-${h}`].n / nB) * (m(1, h) - m(0, h));
    ipw += ((S[`0-${h}`].n + S[`1-${h}`].n) / (nA + nB)) * (m(1, h) - m(0, h));
  }
  return { raw: sA / nA - sB / nB, strata, ipw };
}

it('przeliczenie inną drogą (3 ziarna, z efektem równym i różnym)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    for (const k of [idx('pary'), idx('dla-kogo')]) {
      const st = states[k + 1], r = resOf(st), w = k === idx('pary') ? st.w0 : st.w1, x = recompute(w);
      expect(r.raw).toBeCloseTo(x.raw, 9);
      expect(r.strata!).toBeCloseTo(x.strata, 9);
      expect(r.restd!).toBeCloseTo(x.strata, 9);
      expect(r.ipw!).toBeCloseTo(x.ipw, 9);
    }
  }
});

it('liczby ze specyfikacji (stałe przy każdym ziarnie)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const r = resOf(states[idx('pary') + 1]), h = resOf(states[idx('dla-kogo') + 1]);
    expect([r2(r.meanB), r2(r.meanA), methodValue(r, 'raw'), methodValue(r, 'restd'), methodValue(r, 'strata'), methodValue(r, 'ipw')]).toEqual([20.05, 17.3, -2.75, -1, -1, -1]);
    expect(Math.abs(r.pairs! + 1)).toBeLessThan(0.15);
    expect([methodValue(h, 'restd'), methodValue(h, 'ipw'), r2(h.truth.po)]).toEqual([-1.1, -0.96, -0.83]);
    expect(r.cells.map((c) => [c.nB, c.nA])).toEqual([[300, 120], [540, 420], [360, 660]]);
    expect(r.cells.map((c) => [r2(c.wA), r2(c.wB)])).toEqual([[3.5, 1.4], [2.29, 1.78], [1.55, 2.83]]);
    const u = resOf(runSteps(lesson, seed, { granica: 'ultra' }, ANSWERS).states[idx('granice') + 1]);
    expect([methodValue(u, 'restd'), methodValue(u, 'ipw')]).toEqual([-0.58, -0.58]);
    const n = resOf(runSteps(lesson, seed, { granica: 'nowa' }, ANSWERS).states[idx('granice') + 1]);
    expect([methodValue(n, 'restd'), n.ipw, n.unmatched]).toEqual([-1, null, 180]);
  }
});

it('przebieg domyślny (ziarno 154): pary −1,00, −0,83 i −0,58', () => {
  const st = runSteps(lesson, DEFAULT, {}, ANSWERS).states;
  expect(methodValue(resOf(st[idx('pary') + 1]), 'pairs')).toBe(-1);
  expect(methodValue(resOf(st[idx('dla-kogo') + 1]), 'pairs')).toBe(-0.83);
  expect(methodValue(resOf(runSteps(lesson, DEFAULT, { granica: 'ultra' }, ANSWERS).states[idx('granice') + 1]), 'pairs')).toBe(-0.58);
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, warianty przełączników)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const params of seed <= 3 ? VARIANTS : [{}]) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(10);
    }
  }
});

it('teksty kroków: liczby z całym zapisem', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('surowo')).toContain('17,30 − 20,05 = −2,75 ms');
  expect(what('przeliczenie')).toContain('0,25 × 24,00 + 0,45 × 19,00 + 0,30 × 15,00 = 19,05 ms');
  expect(what('przeliczenie')).toContain('= −1,75 ms');
  expect(what('wazenie')).toContain('120 / 420 = 0,286');
  expect(what('wazenie')).toContain('18,175 − 19,175 = −1,00 ms');
  expect(what('dla-kogo')).toContain('(−1,10 ms)');
  expect(what('dla-kogo')).toContain('(−0,96 ms)');
  expect(what('odpowiedz')).toContain('build zrobił −1,00 ms');
  expect(richToPlain(String(lesson.question))).toContain('„−2,75 ms”');
});

it('predykcje i typowe pomyłki', () => {
  const pw = lesson.steps[idx('wazenie')].predict as PredictTask, ps = lesson.steps[idx('dla-kogo')].predict as PredictTask;
  const env = makeEnv(DEFAULT, {});
  expect(pw.reveal('wieksza', null, env).verdict).toBe('daleko');
  expect(pw.reveal('mniejsza', null, env).verdict).toBe('trafione');
  expect(ps.reveal('to-samo', null, env).verdict).toBe('daleko');
  const z2 = task('11.11-z2') as PredictTask;
  for (const seed of [DEFAULT, 2, 12345]) {
    const e = makeEnv(seed, {}), st = z2.demo!.init(e);
    expect(z2.reveal(-3.6, st, e).verdict).toBe('daleko');
    expect(z2.reveal(-1, st, e).verdict).toBe('trafione');
    expect(z2.reveal(-1.15, st, e).verdict).toBe('blisko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('11.11-z1') as NumericTask;
  expect(z1.answer).toBe(-0.7);
  expect(gradeTask(z1, '−0,7 ms').correct).toBe(true);
  for (const wrong of ['-2,6', '-0,6', '-0,75']) expect(gradeTask(z1, wrong).correct).toBe(false);
  const z4 = task('11.11-z4') as ChoiceTask;
  expect(richToPlain(z4.prompt)).toContain('−1,10 ms');
  expect(richToPlain(z4.prompt)).toContain('−0,96 ms');
});

describe('pułapki', () => {
  const demo = (i: number) => lesson.traps[i].demo!;
  const val = (i: number, params: Record<string, boolean>, label: string): number | undefined => {
    const env = makeEnv(DEFAULT, params), d = demo(i).init(env);
    return demo(i).readouts!(d, env).find((r) => r.label === label)?.value;
  };
  it('ultra: −1,00 → −0,58; przycięcia: −1,00 → −0,20; nowa klasa: ważenie niemożliwe', () => {
    expect([val(0, { ultra: false }, 'przeliczenie'), val(0, { ultra: true }, 'przeliczenie'), val(0, { ultra: true }, 'ważenie')]).toEqual([-1, -0.58, -0.58]);
    expect([val(1, { przyciecia: false }, 'warstwy'), val(1, { przyciecia: true }, 'warstwy'), val(1, { przyciecia: true }, 'ważenie')]).toEqual([-1, -0.2, -0.2]);
    expect([val(2, { nowa: true }, 'przeliczenie'), val(2, { nowa: true }, 'ważenie'), val(2, { nowa: true }, 'sesje „po” bez pary')]).toEqual([-1, undefined, 180]);
  });
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const params of VARIANTS)
    runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const { label, params } of demoVariants(lesson.sandbox)) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, label)).toEqual([]);
  }
  for (const extra of <Params[]>[{ nowa: true, technika: 'wazenie', n: 3000, ma: 80, sa: 5 }, { nowa: true, technika: 'pary', ref: 'razem' }, { ultra: true, technika: 'warstwy', losowy: true, n: 300 }]) {
    const env = makeEnv(DEFAULT, { ...Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])), ...extra });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(extra))).toEqual([]);
  }
  lesson.traps.forEach((t) => [false, true].forEach((on) => {
    const env = makeEnv(DEFAULT, { [t.demo!.params[0].id]: on });
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${on}`)).toEqual([]);
  }));
  const z2 = task('11.11-z2') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const texts: string[] = [];
  for (const params of VARIANTS) {
    const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS);
    texts.push(resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]));
  }
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: kreski osi bez dubli, odmiana „sesje”, udziały w tabeli sumują się do 100%', () => {
  const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const z2 = task('11.11-z2') as PredictTask, envZ = makeEnv(DEFAULT, {});
  const all = [...views, ...[false, true].map((on) => { const t = lesson.traps[2], env = makeEnv(DEFAULT, { nowa: on }); return t.demo!.view(t.demo!.init(env), env); }), z2.demo!.view(z2.demo!.init(envZ), envZ)];
  for (const v of all) for (const a of v.actors) if (a.kind === 'axis') {
    const labs = (a.ticks ?? []).map((t) => t.label).filter((x): x is string => !!x);
    expect(new Set(labs).size, labs.join(' · ')).toBe(labs.length);
  }
  const text = JSON.stringify(views);
  expect(text).not.toMatch(/\b(?:2|3|4|22|102) sesji\b/);
  const t = lesson.traps[2], env = makeEnv(DEFAULT, { nowa: true }), v = t.demo!.view(t.demo!.init(env), env);
  const table = (v.overlays ?? []).find((o) => o.kind === 'table') as { rows: Array<{ cells: Array<{ text: string }> }> };
  for (const row of table.rows) {
    const pcts = row.cells.map((c) => c.text.match(/^(\d+)%/)?.[1]).filter((x): x is string => !!x).map(Number);
    expect(pcts.reduce((a, b) => a + b, 0)).toBe(100);
  }
  expect((lesson.steps[idx('wazenie')].predict as PredictTask).prompt).toContain('z obu tygodni razem');
  expect(richToPlain(z2.prompt)).not.toMatch(/scen|tabel/i);
});
