import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_COVER, PREDICT_RATIO, type State } from '../../src/lessons/11.13/lesson';
import { BASE, EFFECT, STREAM_WORLD, covers, drawWorld, holAdjusted, holTruth, numbers } from '../../src/lessons/11.13/model';
import { pairCoverFormula } from '../../src/lessons/11.13/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const ANSWERS = { [PREDICT_COVER]: 'nie', [PREDICT_RATIO]: 2.6 };
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const last = (seed: number): State => runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!;

// liczone pętlą z surowych danych, bez funkcji z model.ts
function byHand(s: State): { r: number; theta: number; pairSe: number; d: number; c: number } {
  const w = s.w!, n = w.x.length;
  let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += w.x[i] / n; my += w.y[i] / n; }
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (w.x[i] - mx) * (w.y[i] - my); sxx += (w.x[i] - mx) ** 2; syy += (w.y[i] - my) ** 2; }
  const theta = sxy / sxx, diffs: number[] = [];
  let sb = 0, nb = 0, sa = 0, na = 0, rb = 0, ra = 0;
  for (let i = 0; i < n; i++) {
    const adj = w.y[i] - theta * (w.x[i] - mx);
    if (w.build[i]) { diffs.push(w.y[i] - w.x[i]); sb += adj; nb++; rb += w.y[i]; } else { sa += adj; na++; ra += w.y[i]; }
  }
  const md = diffs.reduce((a, b) => a + b, 0) / diffs.length, vd = diffs.reduce((a, b) => a + (b - md) ** 2, 0) / (diffs.length - 1);
  return { r: sxy / Math.sqrt(sxx * syy), theta, pairSe: Math.sqrt(vd / diffs.length), d: sb / nb - sa / na, c: rb / nb - ra / na };
}

it('przeliczenie inną drogą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const s = last(seed), h = byHand(s), n = numbers(s.w!);
    expect(n.a.r).toBeCloseTo(h.r, 9);
    expect(n.a.theta).toBeCloseTo(h.theta, 9);
    expect(Math.abs(n.theta3 - h.theta)).toBeLessThan(0.0015);       // θ pokazane z kowariancji i wariancji zaokrąglonych
    expect(n.a.B.se).toBeCloseTo(h.pairSe, 9);
    expect(Math.abs(n.sB.se - h.pairSe)).toBeLessThan(0.0006);
    expect(n.a.D.est).toBeCloseTo(h.d, 9);
    expect(n.a.C.est).toBeCloseTo(h.c, 9);
    expect(n.a.C.est - n.a.D.est).toBeCloseTo(n.a.theta * n.a.dxMean, 9); // korekta odejmuje θ × nierównowagę tygodnia 1
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(10);
  }
  for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation, ...(t.kind === 'liczbowe' ? t.solution : [])]) expectArithmetic(richToPlain(h), t.id);
  for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), t.id);
});

it('predykcje: nazwane pomyłki zawsze „daleko”, rozumowanie „nie” trafione (ziarna 1–20)', () => {
  const pc = lesson.steps[idx('prawda')].predict as PredictTask, pr = lesson.steps[idx('cuped')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s3 = states[idx('prawda') + 1], s5 = states[idx('cuped') + 1], n = numbers(s5.w!);
    expect(pc.reveal('tak', s3, env).verdict).toBe('daleko');
    expect(pc.reveal('nie', s3, env).verdict).toBe('trafione');
    expect(pr.reveal(1 / Math.sqrt(1 - n.r3), s5, env).verdict).toBe('daleko');
    expect(pr.reveal(Math.round((n.sC.se / n.sD.se) * 10) / 10, s5, env).verdict).toBe('trafione');
  }
});

it('przebieg domyślny: C obejmuje 0, D nie; B nie obejmuje prawdy, D obejmuje; zawężenie ok. 62%', () => {
  const n = numbers(last(DEFAULT).w!);
  expect(covers(n.sC, 0)).toBe(true);
  expect(covers(n.sD, 0)).toBe(false);
  expect(covers(n.sB, EFFECT)).toBe(false);
  expect(covers(n.sD, EFFECT)).toBe(true);
  expect(covers(n.sA, 0)).toBe(false);
  expect(n.sB.half).toBeLessThan(n.sD.half);
  expect(n.sFE.half).toBeGreaterThan(n.sFD.half);
  expect(n.pct).toBe(62);
});

it('twierdzenia lekcji na wielu ziarnach: D węższy od C o ponad połowę, B wokół −0,8', () => {
  let narrow = 0, fBetter = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const n = numbers(drawWorld(makeEnv(seed, {}).rng(STREAM_WORLD), BASE));
    if (n.pct > 50) narrow++;
    if (n.sFE.half > n.sFD.half) fBetter++;
    expect(Math.abs(n.sB.est - (EFFECT + BASE.event))).toBeLessThan(0.4);
  }
  expect(narrow).toBe(40);
  expect(fBetter).toBeGreaterThanOrEqual(38);
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('11.13-z1') as NumericTask, z3 = task('11.13-z3') as NumericTask;
  expect(z1.answer).toBeCloseTo(40, 9);
  expect(gradeTask(z1, '40%').correct).toBe(true);
  for (const bad of ['64', '55,3', '60']) expect(gradeTask(z1, bad).correct).toBe(false);
  expect(z3.answer).toBeCloseTo(-0.4, 9);
  expect(gradeTask(z3, '−0,40').correct).toBe(true);
  expect(gradeTask(z3, '0,4').correct).toBe(false);
  expect(gradeTask(z3, '-2,4').correct).toBe(false);
  expect(richToPlain(z3.explanation)).toContain('[−0,49; −0,31] ms');
});

it('zadanie 2: prawda z danych ok. 0–3%, „jak w lekcji” daleko (ziarna 1–10)', () => {
  const z2 = task('11.13-z2') as PredictTask;
  for (let seed = 1; seed <= 10; seed++) {
    const env = makeEnv(seed, {}), st = z2.demo!.init(env);
    const v = z2.reveal(55, st, env), truth = parseFloat(z2.reveal(0, st, env).truthText.replace('−', '-').replace(',', '.'));
    expect(v.verdict).toBe('daleko');
    expect(truth).toBeGreaterThan(-1);
    expect(truth).toBeLessThan(4);
  }
});

it('pułapka 1: pary obejmują prawdę w ok. 16%, C i D w ok. 95%', { timeout: LESSON_TEST_TIMEOUT }, () => {
  expect(pairCoverFormula().share).toBeGreaterThan(0.13);
  expect(pairCoverFormula().share).toBeLessThan(0.19);
  const demo = lesson.traps[0].demo as Demo<{ sim: { runs: number; coverB: number; coverC: number; coverD: number } | null }>;
  const env = makeEnv(DEFAULT, {}), gen = demo.actions![0].run(demo.init(env), env);
  let step = gen.next();
  while (!step.done) step = gen.next();
  const sim = step.value.sim!;
  expect(sim.runs).toBe(1000);
  expect(sim.coverB / sim.runs).toBeGreaterThan(0.1);
  expect(sim.coverB / sim.runs).toBeLessThan(0.23);
  for (const k of [sim.coverC, sim.coverD]) { expect(k / sim.runs).toBeGreaterThan(0.92); expect(k / sim.runs).toBeLessThan(0.98); }
});

it('pułapka 2: korekta Holem z tygodnia 2 zjada efekt (300 ziaren)', () => {
  const t = holTruth();
  expect(t.result).toBeCloseTo(-0.0376, 3);
  let total = 0;
  for (let seed = 1; seed <= 300; seed++) total += holAdjusted(drawWorld(makeEnv(seed, {}).rng(STREAM_WORLD), BASE)).iv.est;
  expect(total / 300).toBeGreaterThan(-0.08);   // z modelu −0,04; przy 300 ziarnach średnia ±0,02
  expect(total / 300).toBeLessThan(0);
});

it('piaskownica: domyślne ustawienia = dane kroków; najwęższy przedział blisko θ z danych', () => {
  const env = makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])));
  const st = lesson.sandbox.init(env) as { w: { x: number[] }; curve: number[] };
  expect(st.w.x).toEqual(last(DEFAULT).w!.x);
  const n = numbers(last(DEFAULT).w!), iMin = st.curve.indexOf(Math.min(...st.curve));
  expect(Math.abs(iMin * 0.05 - n.a.theta)).toBeLessThanOrEqual(0.05);
});

describe('podpisy w kadrze', () => {
  it('kroki (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  });
  it('piaskownica, pułapki i zadanie 2 przy wszystkich skrajnych ustawieniach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const check = (demo: Demo<unknown>, W: number, H: number, where: string): void => {
      for (const v of demoVariants(demo)) for (const seed of [DEFAULT, 2]) {
        const env = makeEnv(seed, v.params), spec: SceneSpec = demo.view(demo.init(env), env);
        expect(labelProblems(spec, W, H, `${where} ${v.label} ${seed}`)).toEqual([]);
      }
    };
    check(lesson.sandbox, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica');
    for (const t of lesson.traps) check(t.demo!, AREA.pulapki.W, AREA.pulapki.H, t.id);
    check((task('11.13-z2') as PredictTask).demo!, AREA.zadania.W, AREA.zadania.H, 'z2');
  });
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
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: odczyty piaskownicy = kroki, nawias przy liczbie ujemnej, treść zadań 2 i 3', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const fs = lesson.steps.flatMap((_, k) => formulasAt(k, states, env)).filter((f) => ['stosunek szerokości z danych', 'stosunek ze wzoru'].includes(f.result.label));
    expect(fs.length).toBe(4);
    const [d2, w2, d5, w5] = fs.map((f) => f.result.text);
    const senv = makeEnv(seed, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])));
    const ro = lesson.sandbox.readouts!(lesson.sandbox.init(senv), senv);
    expect(ro.find((r) => r.label.startsWith('B / A'))!.text).toBe(`wzór ${w2} · z danych ${d2}`);
    expect(ro.find((r) => r.label.startsWith('D / C'))!.text).toBe(`wzór ${w5} · z danych ${d5}`);
    lesson.steps.forEach((s, k) => {
      const plain = richToPlain(resolveText(s.why, states[k + 1], env)) + ' ' + richToPlain(resolveText(s.what, states[k + 1], env));
      expect(plain, s.id).not.toMatch(/× −/);
      expect(plain.replace(/\b(?:np|ok|tzn|tj)\./g, ''), s.id).not.toMatch(/(?:^|\n\s*|[.?!]\s+)[a-ząćęłńóśźż]/);
    });
  }
  const z2 = task('11.13-z2') as PredictTask;
  expect(richToPlain(z2.prompt)).toContain('szum pomiaru sprzed zmiany 3 ms');
  for (const t of [z2.prompt, ...z2.hints]) expect(richToPlain(t)).not.toMatch(/scen|chmur|tabel/i);
  expect(richToPlain(task('11.13-z3').prompt)).toContain('12,4 / 12,0; 18,1 / 17,8; 15,2 / 14,7; 20,3 / 19,9; 24,0 / 23,5; 16,8 / 16,5');
  expect(lesson.sandbox.params.find((p) => p.id === 'week')!.label).toBe('Szum tygodnia 2 (po)');
});
