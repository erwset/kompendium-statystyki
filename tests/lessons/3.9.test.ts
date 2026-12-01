import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_BAND, PREDICT_SHAPE, SHOWN_FRAME, type State } from '../../src/lessons/3.9/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_SHAPE]: 'dzwon', [PREDICT_BAND]: 68 };
const K = 12;
const N = 10_000;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
/** Czasy klatek Holu liczone pętlą z surowych wpływów: 12,5 + suma 12 wpływów. */
function holFramesByLoop(w: Float64Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < w.length / K; i++) {
    let x = 12.5;
    for (let j = 0; j < K; j++) x += w[i * K + j];
    out.push(x);
  }
  return out;
}

it('stałe świata i rachunki zgodne ze scipy', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const prog = formulasAt(idx('prog'), states, env);
  expect(prog[0].result.value).toBeCloseTo(2.8, 9); // (16,7 − 12,5) / 1,5
  expect(prog[1].result.value).toBeCloseTo(0.00256, 9); // scipy: norm.sf(2.8) = 0.0025551
  expect(prog[2].result.value).toBeCloseTo(12.288, 6); // 0,00256 × 80 × 60
  const lad = formulasAt(idx('ladowanie'), states, env);
  expect(lad[0].result.value).toBeCloseTo(-1.33, 9);
  expect(lad[1].result.value).toBeCloseTo(0.091, 9); // norm.cdf(0, 4, 3) = 0.0912
  const m = formulasAt(idx('maszyna'), states, env);
  expect(m[2].result.value).toBeCloseTo(1.5, 2); // 0,433 × 3,464
});

it('przeliczenie inną drogą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('prog') + 1];
    const v = holFramesByLoop(s.w);
    let above = 0;
    let band = 0;
    for (const x of v) {
      if (x > 16.7) above++;
      if (x >= 11 && x <= 14) band++;
    }
    expect(formulasAt(idx('prog'), states, env)[3].expr[0]).toMatchObject({ value: above });
    expect(formulasAt(idx('regula'), states, env)[2].expr[0]).toMatchObject({ value: band });
    // klatka na maszynie = 12,5 + suma pokazanych (zaokrąglonych do setnych) wpływów
    let sum = 0;
    for (let j = 0; j < K; j++) sum += Math.round(s.w[SHOWN_FRAME * K + j] * 100) / 100;
    expect(formulasAt(idx('maszyna'), states, env)[0].result.value).toBeCloseTo(12.5 + sum, 9);
    // ładowania ponad 10 s
    let over = 0;
    for (const x of s.load) if (x > 10) over++;
    expect(formulasAt(idx('ladowanie'), states, env)[2].expr[0]).toMatchObject({ value: over });
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
  }
});

it('suwaki kroków: wzory zgodne przy skrajnych ustawieniach', () => {
  for (const params of [{ wplywy: 1 }, { wplywy: 2 }, { srednia: 10, odchylenie: 1 }, { srednia: 15, odchylenie: 2.5 }] as Params[]) {
    const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS);
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) expectArithmetic(formulaText(f), `${JSON.stringify(params)}, ${step.id}`);
      expect(richToPlain(resolveText(step.what, states[k + 1], env))).not.toMatch(/NaN|undefined|Infinity/);
    });
  }
  const one = runSteps(lesson, DEFAULT, { wplywy: 1 }, ANSWERS);
  expect(richToPlain(resolveText(lesson.steps[idx('dzwon')].what, one.states[idx('dzwon') + 1], one.env))).toContain('płaski prostokąt');
});

it('predykcje: nazwane pomyłki zawsze „daleko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const shape = lesson.steps[idx('dzwon')].predict as PredictTask;
  const band = lesson.steps[idx('regula')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(shape.reveal('plaski', states[idx('dzwon') + 1], env).verdict).toBe('daleko');
    expect(shape.reveal('dzwon', states[idx('dzwon') + 1], env).verdict).toBe('trafione');
    expect(band.reveal(50, states[idx('regula') + 1], env).verdict).toBe('daleko');
    expect(band.reveal(68, states[idx('regula') + 1], env).verdict).toBe('trafione');
  }
  const z2 = task('3.9-z2') as PredictTask;
  for (let seed = 1; seed <= 5; seed++) {
    const env = makeEnv(seed, {});
    const st = z2.demo!.init(env);
    expect(z2.reveal(0, st, env).verdict).toBe('daleko');
    expect(z2.reveal(27, st, env).verdict).toBe('daleko');
    expect(z2.reveal(30, st, env).verdict).toBe('daleko');
    expect(z2.reveal(13, st, env).verdict).toBe('trafione');
    expect(z2.reveal(5, st, env).verdict).toBe('trafione');
    expect(z2.reveal(25, st, env).verdict).toBe('trafione');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('3.9-z1') as NumericTask;
  for (const ok of ['2,5', '2,5%', '2,3', '2,2', '2,6']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
  for (const bad of ['5', '95', '47,5', '2,1', '2,7', '16']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
  expect(z1.prompt).toContain('11,25 ms');
  expect(z1.prompt).toContain('13,65 ms');
});

describe('manipulacja: Galeria', () => {
  const z3 = task('3.9-z3') as ManipulationTask;
  it('poprawne ustawienie przy ziarnie domyślnym, siatka ustawień spójna z warunkiem', () => {
    const env = makeEnv(DEFAULT, z3.samples.correct);
    expect(z3.check(z3.demo.init(env), env).ok).toBe(true);
    for (const seed of [DEFAULT, 3]) {
      const base = z3.demo.init(makeEnv(seed, {})) as { v: Float64Array };
      let m = 0;
      for (const x of base.v) m += x;
      m /= base.v.length;
      let q = 0;
      for (const x of base.v) q += (x - m) ** 2;
      const sd = Math.sqrt(q / base.v.length);
      for (let mu = 12; mu <= 15.5; mu += 0.25) {
        for (let s = 1; s <= 2.2; s += 0.1) {
          const p = { srednia: Math.round(mu * 100) / 100, odchylenie: Math.round(s * 100) / 100 };
          const e = makeEnv(seed, p);
          const ok = Math.abs(p.srednia - m) <= 0.1 + 1e-9 && Math.abs(p.odchylenie - sd) <= 0.1 + 1e-9;
          expect(z3.check(z3.demo.init(e), e).ok, JSON.stringify(p)).toBe(ok);
        }
      }
    }
  });
});

it('przebieg domyślny: kryteria ziarna', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const v = holFramesByLoop(states[idx('prog') + 1].w);
  let mean = 0;
  for (const x of v) mean += x;
  mean /= N;
  const count = (f: (x: number) => boolean): number => v.filter(f).length;
  expect(count((x) => x > 16.7)).toBeGreaterThanOrEqual(16);
  expect(count((x) => x > 16.7)).toBeLessThanOrEqual(26);
  expect(count((x) => x >= 11 && x <= 14) / N).toBeGreaterThan(0.675);
  expect(count((x) => x >= 11 && x <= 14) / N).toBeLessThan(0.69);
  expect(count((x) => x > 17)).toBeGreaterThanOrEqual(7);
  expect(count((x) => x > 17)).toBeLessThanOrEqual(14);
  expect(Math.abs(mean - 12.5)).toBeLessThan(0.03);
  const first = v.slice(0, 6);
  expect(first.some((x) => x > 12.5) && first.some((x) => x < 12.5)).toBe(true);
  const z3 = task('3.9-z3') as ManipulationTask;
  const g = (z3.demo.init(makeEnv(DEFAULT, {})) as { v: Float64Array }).v;
  let gm = 0;
  for (const x of g) gm += x;
  gm /= g.length;
  expect(Math.abs(gm - 13.75)).toBeLessThan(0.05);
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const params of [{ wplywy: 1 }, { srednia: 15, odchylenie: 2.5 }, { srednia: 10, odchylenie: 1 }] as Params[])
    runSteps(lesson, DEFAULT, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)).toEqual([]));
  const demoCheck = (demo: Demo<unknown>, W: number, H: number, where: string): void => {
    for (const { label, params } of demoVariants(demo)) {
      const env = makeEnv(DEFAULT, params);
      expect(labelProblems(demo.view(demo.init(env), env), W, H, `${where}: ${label}`)).toEqual([]);
    }
  };
  demoCheck(lesson.sandbox, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica');
  for (const t of lesson.traps) if (t.demo) demoCheck(t.demo, AREA.pulapki.W, AREA.pulapki.H, t.id);
  for (const t of lesson.tasks) if ('demo' in t && t.demo) demoCheck(t.demo, AREA.zadania.W, AREA.zadania.H, t.id);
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

it('pułapki i piaskownica: liczby ze wzorów', () => {
  const [p1, p2] = lesson.traps;
  expect(p1.claim).toContain('24,64 ms'); // 13,15 + 2,326 × 4,94
  expect(p1.body).toContain('45,0 ms'); // prawdziwy p99 mieszanki (scipy/brentq)
  expect(p1.body).toContain('15,3 ms'); // prawdziwy p95
  expect(p1.body).toContain('21,28 ms'); // p95 z dzwonu
  expect(p2.body).toContain('9,1%');
  expect(p2.body).toContain('4,4%');
  expect(p2.body).toContain('2,3%');
  const env = makeEnv(DEFAULT, { piki: true });
  const r = p1.demo!.readouts!(p1.demo!.init(env), env);
  const val = (l: string): number => r.find((x) => x.label === l)!.value!;
  expect(val('p99 z danych (ms)')).toBeGreaterThan(val('p99 z dzwonu (ms)') + 10);
  expect(val('p95 z danych (ms)')).toBeLessThan(val('p95 z dzwonu (ms)'));
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'dobierz-metode') texts.push(...t.scenarios.map((x) => x.why));
    if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((x) => x.why));
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

describe('3.9 — poprawki po recenzji', () => {
  it('krok „gdzie”: pasy wokół średniej i odchylenia z danych, z dopiskiem o kroku z 12,5 ± 1,5 ms', () => {
    const run = runSteps(lesson, lesson.defaultSeed!);
    const k = lesson.steps.findIndex((s) => s.id === 'gdzie') + 1;
    const what = richToPlain(resolveText(lesson.steps[k - 1].what, run.states[k], run.env));
    expect(what).toContain('odchylenie z danych');
    expect(what).toContain('w pasie średnia z danych ± 1 odchylenie z danych leży');
    expect(what).toMatch(/liczył pasy wokół 12,5 ± 1,5 ms ze wzoru, stąd drobna różnica/);
  });
  it('piaskownica: odczyt klatek poniżej 0 ms; przy małej średniej i dużym odchyleniu — dopisek w podpisie', () => {
    const sb = lesson.sandbox;
    const envBad = makeEnv(lesson.defaultSeed!, { srednia: 5, odchylenie: 6 });
    const bad = sb.init(envBad);
    const rb = sb.readouts!(bad, envBad).find((r) => r.label === 'klatki krótsze niż 0 ms (niemożliwe)')!;
    expect(rb.value!).toBeGreaterThan(0.15);
    expect(String(sb.view(bad, envBad).caption)).toContain('Część klatek wyszła poniżej 0 ms');
    const envOk = makeEnv(lesson.defaultSeed!, {});
    const ok = sb.init(envOk);
    expect(sb.readouts!(ok, envOk).find((r) => r.label === 'klatki krótsze niż 0 ms (niemożliwe)')!.value).toBe(0);
    expect(String(sb.view(ok, envOk).caption)).not.toContain('poniżej 0 ms');
    expect(richToPlain(sb.intro ?? '')).toContain('Piaskownica losuje nowe klatki');
  });
  it('pułapka 1 i zadanie 2: spacja po „=”, długi bieg, ogon maszyny ok. 10', () => {
    const t1 = lesson.traps[0];
    expect(richToPlain(t1.claim)).toContain('× odchylenie = 13,15 + 2,326 × 4,94');
    expect(richToPlain(t1.body)).toContain('W długim biegu takie klatki mają średnią 13,15 ms');
    const z2 = lesson.tasks.find((t) => t.id === '3.9-z2') as NumericTask;
    expect(richToPlain(z2.explanation)).toMatch(/nie sięga dalej niż 9 ms od średniej.*daje zwykle ok\. 10/);
  });
});
