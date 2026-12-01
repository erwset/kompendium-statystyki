import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_UNDO, PREDICT_VALUE, type State } from '../../src/lessons/4.7/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_VALUE]: 101, [PREDICT_UNDO]: 178 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

// niezależne operacje na 8 lampkach (bez model.ts)
const M = 255;
const shl = (x: number, k: number): number => (x << k) & M;
const shr = (x: number, k: number): number => (x & M) >> k;
const rotl = (x: number, k: number): number => (k % 8 === 0 ? x : ((x << k) | (x >> (8 - k))) & M);
const rotr = (x: number, k: number): number => rotl(x, (8 - (k % 8)) % 8);
const pop = (x: number): number => { let c = 0; for (let i = 0; i < 32; i++) c += (x >>> i) & 1; return c; };
const demoState = <D>(demo: Demo<D>, params: Params, seed = DEFAULT): { s: D; env: ReturnType<typeof makeEnv> } => {
  const env = makeEnv(seed, { ...defaultParams(demo.params), ...params });
  return { s: demo.init(env), env };
};

describe('liczby lekcji (przeliczenie inną drogą)', () => {
  it('flagi 178, AND, przesunięcia, obrót, XOR, Hamming', () => {
    expect(178 & 2).toBe(2);
    expect(178 & 128).toBe(128);
    expect(178 & 7).toBe(178 % 8);
    expect(shl(178, 3)).toBe(144);
    expect((178 * 8) % 256).toBe(144);
    expect(shr(178, 3)).toBe(Math.floor(178 / 8));
    expect(rotl(178, 3)).toBe(149);
    expect(178 ^ 144).toBe(34);
    expect(34 ^ 144).toBe(178);
    expect(pop(178 ^ 150)).toBe(2);
    expect((109 ^ shr(109, 2))).toBe(118);
    expect(rotr(109, 3)).toBe(173);
    expect((4_000_000_000 + 500_000_000) % 2 ** 32).toBe(205_032_704);
  });

  it('wzory kroków: składniki dają wynik, wynik zgodny z niezależnym rachunkiem', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const expected: Record<string, number> = { lampki: 178, and: 2, przesuniecie: 144, obrot: 149, xor: 34, cofniecie: 178, hamming: 2 };
    for (const [id, v] of Object.entries(expected)) expect(formulasAt(idx(id), states, env)[0].result.value, id).toBe(v);
    const s = states[idx('odpowiedz') + 1];
    expect(formulasAt(idx('odpowiedz'), states, env)[0].result.value).toBe(s.other! ^ shl(s.other!, 3));
  });

  it('krok „obrót”: każde działanie i k z suwaka', () => {
    const fns: Record<string, (x: number, k: number) => number> = { shl, shr, rotl, rotr };
    for (const op of Object.keys(fns)) {
      for (let k = 0; k <= 7; k++) {
        const { states, env } = runSteps(lesson, DEFAULT, { op, k }, ANSWERS);
        const f = formulasAt(idx('obrot'), states, env)[0];
        expect(f.result.value, `${op} ${k}`).toBe(fns[op](178, k));
        expect(richToPlain(resolveText(lesson.steps[idx('obrot')].what, states[idx('obrot') + 1], env))).toContain(`daje ${fns[op](178, k)}.`);
        expect(labelProblems(lesson.view(states[idx('obrot') + 1], env), AREA.kroki.W, AREA.kroki.H, `${op} ${k}`)).toEqual([]);
      }
    }
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) {
        found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        const vals = f.expr.filter((t) => typeof t !== 'string');
        if (f.expr.every((t) => typeof t !== 'string' || t === '+')) expect(vals.reduce((a, t) => a + (t as { value: number }).value, 0)).toBe(f.result.value);
      }
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

it('stan kroku odpowiedzi zależy od ziarna, reszta nie', () => {
  const others = new Set<number>();
  for (let seed = 1; seed <= 8; seed++) {
    const { states } = runSteps(lesson, seed);
    others.add(states[states.length - 1].other!);
    expect(states[idx('odpowiedz')].other).toBeNull();
  }
  expect(others.size).toBeGreaterThan(4);
});

it('predykcje: typowe pomyłki daleko, jedna lampka różnicy blisko', () => {
  const { states, env } = runSteps(lesson, DEFAULT);
  const p1 = lesson.steps[idx('lampki')].predict as PredictTask;
  const st1 = states[idx('lampki') + 1];
  expect(p1.reveal(101, st1, env).verdict).toBe('trafione');
  for (const wrong of [166, 4]) expect(p1.reveal(wrong, st1, env).verdict).toBe('daleko');
  expect(p1.reveal(100, st1, env).verdict).toBe('blisko');
  const p2 = lesson.steps[idx('cofniecie')].predict as PredictTask;
  const st2 = states[idx('cofniecie') + 1];
  expect(p2.reveal(178, st2, env).verdict).toBe('trafione');
  for (const wrong of [0, 144]) expect(p2.reveal(wrong, st2, env).verdict).toBe('daleko');
});

describe('zadania', () => {
  it('z1: warunek tylko dla 118, status liczy zgodne lampki', () => {
    const z1 = task('4.7-z1') as ManipulationTask;
    for (let v = 0; v < 256; v++) {
      const params = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`r${7 - i}`, ((v >> (7 - i)) & 1) === 1]));
      const { s, env } = demoState(z1.demo, params);
      const r = z1.check(s, env);
      expect(r.ok).toBe(v === 118);
      expect(r.status).toContain(`zgodnych z wynikiem: ${8 - pop(v ^ 118)} z 8`);
    }
  });
  it('z2: 173, pomyłki rozpoznane', () => {
    const z2 = task('4.7-z2') as NumericTask;
    expect(z2.answer).toBe(173);
    expect(gradeTask(z2, '173').correct).toBe(true);
    for (const w of ['13', '107', '182']) {
      const g = gradeTask(z2, w);
      expect(g.correct).toBe(false);
    }
    expect(z2.mistakes!.map((m) => m.value)).toEqual([13, 107, 182]);
  });
  it('z3: da się cofnąć b, c, e (sprawdzone przeglądem wszystkich wejść)', () => {
    const z3 = task('4.7-z3') as ChoiceTask;
    const ops: Record<string, (x: number) => number> = { a: (x) => shl(x, 3), b: (x) => rotl(x, 3), c: (x) => x ^ 0b1011_0110, d: (x) => x & 7, e: (x) => x ^ shr(x, 2) };
    for (const o of z3.options) {
      const outs = new Set(Array.from({ length: 256 }, (_, x) => ops[o.id](x)));
      expect(outs.size === 256, o.id).toBe(o.correct);
    }
    expect(gradeTask(z3, ['b', 'c', 'e']).correct).toBe(true);
  });
  it('z4: prawda 2 przy każdym ziarnie i każdym a', () => {
    const z4 = task('4.7-z4') as PredictTask;
    for (let a = 0; a < 256; a++) expect(pop((a ^ shl(a, 3)) ^ ((a ^ 4) ^ shl(a ^ 4, 3)))).toBe(2);
    for (const seed of [DEFAULT, 2, 12345, 99]) {
      const env = makeEnv(seed, {});
      const s = z4.demo!.init(env);
      expect(z4.reveal(2, s, env).verdict).toBe('trafione');
      expect(z4.reveal(1, s, env).verdict).toBe('blisko');
      expect(z4.reveal(3, s, env).verdict).toBe('blisko');
      expect(z4.reveal(8, s, env).verdict).toBe('daleko');
      expect(z4.reveal(2, s, env).comment).toContain('lampkami 5 i 2');
    }
  });
});

describe('piaskownica i pułapki', () => {
  it('poprawki recenzji: odmiana szerokości, podstawienie w kroku 4, brak „skrótu” i „wszystkich stanów”', () => {
    const labels = lesson.sandbox.params.find((p) => p.id === 'w')!.options!.map((o) => o.label);
    expect(labels).toEqual(['8 lampek', '16 lampek', '32 lampki']);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => (s.formulas?.(states[1], env) ?? []).some((f) => f.result.label.startsWith('przesunięcie w lewo')));
    const f = formulasAt(k, states, env).find((x) => x.result.label.startsWith('przesunięcie w lewo'))!;
    expect(formulaText(f)).toBe('178 × 8 − 5 × 256 = 144');
    const whys = lesson.steps.map((s, i) => richToPlain(resolveText(s.why, states[i + 1], env))).join(' ');
    expect(whys).not.toContain('przechodzi przez wszystkie stany');
    expect(whys).toContain('PCG (lekcja 4.11) dokłada do mnożenia');
    expect(lesson.traps.map((t) => t.claim).join(' ')).not.toContain('skrót');
  });
  it('piaskownica: XOR dwa razy wraca do wejścia; cofanie zgodne z przeglądem wejść', () => {
    const sb = lesson.sandbox;
    const { s, env } = demoState(sb, {});
    const action = sb.actions!.find((a) => a.id === 'jeszcze')!;
    const it2 = action.run(s, env);
    let r = it2.next();
    while (!r.done) r = it2.next();
    const ro = sb.readouts!(r.value, env);
    expect(ro.find((x) => x.label === 'wynik')!.value).toBe(178);
    expect(sb.readouts!(s, env).find((x) => x.label === 'wynik')!.value).toBe(34);
    for (const op of ['and', 'or', 'xor', 'not', 'shl', 'shr', 'rotl', 'rotr']) {
      for (const k of [0, 3]) {
        const d = demoState(sb, { op, k });
        const outs = new Set<number>();
        for (let x = 0; x < 256; x++) outs.add(sb.readouts!({ ...d.s, x }, d.env).find((q) => q.label === 'wynik')!.value!);
        const says = sb.readouts!(d.s, d.env).find((q) => q.label === 'da się cofnąć?')!.text.startsWith('tak');
        expect(says, `${op} ${k}`).toBe(outs.size === 256);
      }
    }
  });

  it('pułapka 3: bez maski liczba rośnie o 13 lampek na krok, z maską zostaje ≤ 32', () => {
    const demo = lesson.traps[2].demo!;
    for (let steps = 0; steps <= 5; steps++) {
      const un = demoState(demo, { steps, masked: false });
      const ma = demoState(demo, { steps, masked: true });
      const len = (d: typeof un): number => demo.readouts!(d.s, d.env).find((q: { label: string }) => q.label === 'liczba lampek x')!.value!;
      expect(len(un)).toBe(32 + 13 * steps);
      expect(len(ma)).toBeLessThanOrEqual(32);
    }
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const check = (demo: Demo<unknown>, W: number, H: number, where: string, extra: Params[] = []): void => {
    for (const p of [...demoVariants(demo).map((v) => v.params), ...extra]) {
      const { s, env } = demoState(demo, p);
      const v: SceneSpec = demo.view(s, env);
      expect(labelProblems(v, W, H, `${where} ${JSON.stringify(p)}`)).toEqual([]);
    }
  };
  check(lesson.sandbox as Demo<unknown>, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica', [{ w: '32', op: 'shl', k: 20 }, { w: '16', op: 'rotr', k: 9 }]);
  lesson.traps.forEach((t) => check(t.demo!, AREA.pulapki.W, AREA.pulapki.H, t.id, [{ steps: 5, masked: false }, { neg: false }]));
  for (const t of lesson.tasks) {
    const demo = (t as { demo?: Demo<unknown> }).demo;
    if (demo) check(demo, AREA.zadania.W, AREA.zadania.H, t.id);
  }
  // pułapka 2 po kilku przetworzeniach
  const d2 = lesson.traps[1].demo!;
  const { env } = demoState(d2, {});
  for (let times = 1; times <= 12; times++) expect(labelProblems(d2.view({ times }, env), AREA.pulapki.W, AREA.pulapki.H, `xor ${times}`)).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints);
  let found = 0;
  for (const text of texts) {
    for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) {
      expect(findTerm(m[1]), m[1]).toBeDefined();
      found++;
    }
  }
  expect(found).toBeGreaterThanOrEqual(10);
});
