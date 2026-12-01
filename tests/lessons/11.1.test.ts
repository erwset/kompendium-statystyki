/**
 * Lekcja 11.1 — testy szczegółowe: każdy świat w trybie dokładnym daje tabelę co do sesji (także na scenie, ziarna 1–20),
 * świat E przeliczony pętlą z surowych dni, liczby ze scipy, „pokazane składniki dają pokazany wynik”,
 * oceny predykcji, podpisy w kadrze, animacje, słownik.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { BlocksSpec, LabelsSpec, LiveFormula, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_DAYS, PREDICT_TABLE, type State } from '../../src/lessons/11.1/lesson';
import { DEFAULT_PARAMS, WORLDS, exactWorld, fisherP, scaleTab, OBSERVED } from '../../src/lessons/11.1/model';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_TABLE]: 'nie-wiadomo', [PREDICT_DAYS]: 15 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const plain = (t: string): string => richToPlain(t).replace(/ /g, ' ');
const blocks = (v: SceneSpec, id = 'klocki'): BlocksSpec => v.actors.find((a) => a.id === id) as BlocksSpec;
const labelText = (v: SceneSpec, key: string): string | undefined => (v.actors.find((a) => a.id === 'podpisy') as LabelsSpec).items.find((l) => l.key === key)?.text;
const allTasks = flattenTasks(lesson.tasks);
const task = (id: string) => allTasks.find((t) => t.id === id)!;
/** Liczba dni z |różnicą| ≥ 1/6, policzona wprost z surowych dni. */
const countRaw = (ds: readonly number[]): number => { let c = 0; for (const d of ds) if (Math.abs(d) >= 100 / 6 - 1e-9) c++; return c; };

it('każdy świat w trybie dokładnym daje tabelę obserwowaną (× n / 90) co do sesji', () => {
  for (const n of [90, 180, 450, 900]) for (const w of WORLDS) {
    if (w === 'E' && n !== 90) continue;
    expect(exactWorld(w, { ...DEFAULT_PARAMS, n }).tab, `${w}, n = ${n}`).toEqual({ mapDone: n / 9, mapN: n / 3, noDone: n / 3, noN: (2 * n) / 3 });
  }
  // świat E (przypadek) przy innej liczbie sesji: tabela oczekiwana przy niezależności, różnica ≈ 0, p ≈ 1
  for (const n of [180, 450, 900]) {
    const t = exactWorld('E', { ...DEFAULT_PARAMS, n }).tab;
    expect(t).toEqual({ mapDone: Math.round((n / 3) * 4 / 9), mapN: n / 3, noDone: Math.round(((2 * n) / 3) * 4 / 9), noN: (2 * n) / 3 });
    expect(Math.abs(t.mapDone / t.mapN - t.noDone / t.noN)).toBeLessThan(0.01);
    expect(fisherP(t)).toBeGreaterThan(0.5);
  }
  const c = exactWorld('C').strata, d = exactWorld('D');
  expect(c).toEqual([{ mapDone: 3, mapN: 18, noDone: 2, noN: 12 }, { mapDone: 7, mapN: 12, noDone: 28, noN: 48 }]);
  expect(d.station).toEqual({ mapDone: 10, mapN: 30, noDone: 30, noN: 90 });
  const b = exactWorld('B').tab;
  expect([b.mapN - b.mapDone, 90 - b.mapDone - b.noDone, b.mapDone, b.mapDone + b.noDone]).toEqual([20, 50, 10, 40]);
});

it('świat E nie „produkuje” tabeli: piaskownica liczy dni z progiem naszego dnia, teksty mówią „może wypaść”', () => {
  const sb = lesson.sandbox as typeof lesson.sandbox;
  const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), swiat: 'E', n: 900 });
  const s = sb.init(env);
  expect(Math.abs(s.data.tab.mapDone / s.data.tab.mapN - s.data.tab.noDone / s.data.tab.noN)).toBeLessThan(0.01);
  const readP = (sb.readouts!(s, env)).find((r) => r.label.startsWith('wartość p'))!;
  expect(readP.text).not.toMatch(/na milion|< 0,001/);
  const z1 = allTasks.find((t) => t.id === '11.1-z1-swiat') as unknown as { options: { id: string; why: string }[]; hints: string[] };
  expect(z1.options.find((o) => o.id === 'D')!.why).toContain('taki dzień też może wypaść');
  expect(z1.options.find((o) => o.id === 'kazdy')!.why).toContain('w świecie E taki dzień może wypaść losowo');
  expect(z1.hints[2]).not.toMatch(/A, B, C, D i E/);
  const trap = lesson.traps.find((t) => /wszystkie kolumny/i.test(t.title))!;
  expect(trap.body).toContain('w obu pasach zero');
  expect(trap.body).not.toContain('znika');
});

it('na scenie: klocki pomarańczowe = ukończone, w każdym kroku i ziarnie (1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { views } = runSteps(lesson, seed, {}, ANSWERS);
    for (let k = 1; k <= 9; k++) {
      const items = blocks(views[k]).items;
      const count = (p: string, c: string): number => items.filter((it) => String(it.key).startsWith(p) && it.color === c).length;
      expect([count('L', 'orange'), count('L', 'blue'), count('R', 'orange'), count('R', 'blue')], `ziarno ${seed}, pozycja ${k}`).toEqual([10, 20, 30, 30]);
    }
  }
});

it('liczby ze scipy: Fisher, szansa bez losowania, zadanie 2', () => {
  expect(fisherP(OBSERVED)).toBeCloseTo(0.17787369734176278, 9);
  expect(fisherP(scaleTab(OBSERVED, 10))).toBeCloseTo(2.472696953898933e-6, 12);
  // dwa dwumiany: 30 i 60 sesji, szansa 4/9 — liczone wprost z silni
  const lc = (n: number, k: number): number => { let s = 0; for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i); return s; };
  const pmf = (k: number, n: number): number => Math.exp(lc(n, k) + k * Math.log(4 / 9) + (n - k) * Math.log(5 / 9));
  let p = 0;
  for (let a = 0; a <= 30; a++) for (let b = 0; b <= 60; b++) if (Math.abs(2 * a - b) >= 10) p += pmf(a, 30) * pmf(b, 60);
  expect(p).toBeCloseTo(0.15431674242306992, 9);
  const step = lesson.steps[idx('swiat-e')];
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(plain(resolveText(step.what, states[idx('swiat-e') + 1], env))).toContain('daje 15,4%');
  const z2 = task('11.1-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(27.47252747252747, 9);
  for (const ok of ['27,5', '27,5%', '27,47']) expect(gradeTask(z2, ok).correct, ok).toBe(true);
  for (const bad of ['0', '50', '72,9']) expect(gradeTask(z2, bad).correct, bad).toBe(false);
});

it('świat E: wzór i tekst przeliczone pętlą z surowych dni (3 ziarna, oba przełączniki)', () => {
  const k = idx('swiat-e');
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const duzo of [false, true]) {
      const { states, env } = runSteps(lesson, seed, { duzo }, ANSWERS);
      const s = states[k + 1];
      expect(s.days90).toHaveLength(1000);
      const c = countRaw(duzo ? s.days900 : s.days90);
      expect(formulasAt(k, states, env)[0].result.value).toBeCloseTo(c / 1000, 12);
      expect(plain(resolveText(lesson.steps[k].what, s, env))).toContain(`${countRaw(s.days90)} / 1 000`);
    }
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(plain(formulaText(f)), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(plain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
  const z2 = task('11.1-z2') as NumericTask;
  for (const t of [...z2.solution, ...z2.hints]) expectArithmetic(plain(t), 'zadanie 2');
});

it('predykcje: „17 punktów to dużo” (1–5 dni) zawsze daleko, ok. 15 trafione; tabela tylko „nie wiadomo”', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const k = idx('swiat-e');
  const p = lesson.steps[k].predict as PredictTask;
  const z3 = task('11.1-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    for (const g of [0, 1, 2, 3, 4, 5]) expect(p.reveal(g, states[k + 1], env).verdict).toBe('daleko');
    for (const g of [12, 15, 18]) expect(p.reveal(g, states[k + 1], env).verdict).toBe('trafione');
    const tenv = makeEnv(seed, {}), ts = z3.demo!.init(tenv);
    for (const g of [2, 5]) expect(z3.reveal(g, ts, tenv).verdict).toBe('daleko');
    expect(z3.reveal(15, ts, tenv).verdict).toBe('trafione');
  }
  const pt = lesson.steps[idx('intuicja')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  for (const o of ['przeszkadza', 'utknieci', 'przypadek']) expect(pt.reveal(o, states[9], env).verdict).toBe('daleko');
  expect(pt.revealAt).toBe('odpowiedz');
});

it('przebieg domyślny: ok. 15 dni na 100 przy 90 sesjach i 0 przy 900', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[idx('swiat-e') + 1];
  expect(countRaw(s.days90)).toBeGreaterThanOrEqual(145);
  expect(countRaw(s.days90)).toBeLessThanOrEqual(165);
  expect(countRaw(s.days900)).toBe(0);
});

it('świat D: przełącznik „cała Stacja” pokazuje 33,3% i 33,3%; pułapka 2: w pasach 33,3% kontra 50,0%', () => {
  const k = idx('swiat-d') + 1;
  const on = runSteps(lesson, DEFAULT, { stacja: true }, ANSWERS).views[k], off = runSteps(lesson, DEFAULT, {}, ANSWERS).views[k];
  expect([labelText(on, 'o-l'), labelText(on, 'o-r')]).toEqual(['33,3%', '33,3%']);
  expect([labelText(off, 'o-l'), labelText(off, 'o-r')]).toEqual(['33,3%', '50,0%']);
  expect(blocks(on).items.filter((b) => String(b.key).startsWith('G'))).toHaveLength(30);
  const demo = lesson.traps[1].demo!, env = makeEnv(DEFAULT, { rozbij: true });
  const r = demo.readouts!(demo.init(env), env).map((x) => x.text);
  expect(r).toEqual(['33,3% i 50,0%', '33,3% i 50,0%']);
});

it('pułapka 1: wartość p spada z 0,178 do około 2,5 na milion w światach B i C', () => {
  const demo = lesson.traps[0].demo!;
  for (const swiat of ['B', 'C']) {
    const pOf = (n: number): string => { const env = makeEnv(DEFAULT, { swiat, n }); return demo.readouts!(demo.init(env), env).at(-1)!.text; };
    expect([pOf(90), pOf(900)], swiat).toEqual(['0,178', 'około 2,5 na milion']);
  }
});

describe('podpisy w kadrze', () => {
  it('kroki (3 ziarna, przełączniki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) for (const params of [{}, { stacja: true, duzo: true }] as Params[]) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    }
  });
  it('piaskownica: każdy świat × skrajne ustawienia, z akcją', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    for (const swiat of WORLDS) for (const v of demoVariants(sb)) for (const losowy of [false, true]) {
      const env = makeEnv(DEFAULT, { ...v.params, swiat, losowy });
      const s = sb.init(env);
      expect(labelProblems(sb.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, `${swiat}/${v.label}/${losowy}`)).toEqual([]);
    }
    const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), swiat: 'D', n: 900, sD: 10, losowy: true });
    const run = sb.actions![0].run(sb.init(env), env);
    let st = run.next();
    while (!st.done) st = run.next();
    expect(labelProblems(sb.view(st.value, env), AREA.piaskownica.W, AREA.piaskownica.H, 'akcja')).toEqual([]);
    expect(st.value.days).toHaveLength(1000);
  });
  it('pułapki i scena zadania', () => {
    for (const trap of lesson.traps) for (const v of demoVariants(trap.demo!)) {
      const env = makeEnv(DEFAULT, v.params);
      expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${v.label}`)).toEqual([]);
    }
    const z3 = task('11.1-z3') as PredictTask, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
  });
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  for (const params of [{}, { duzo: true }] as Params[]) {
    const { states, env, views } = runSteps(lesson, DEFAULT, params, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
  }
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of allTasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'dobierz-metode') texts.push(...t.scenarios.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((o) => o.why));
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  let n = 0;
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); n++; }
  expect(n).toBeGreaterThan(8);
});
