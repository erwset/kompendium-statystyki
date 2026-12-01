import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict, gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import { drawSplit, permutationTest } from '../../src/stats/permutation';
import { generateBeforeAfter } from '../../src/world';
import lesson, { PREDICT_FINDS, type State } from '../../src/lessons/7.9/lesson';
import { independentReadout } from '../../src/lessons/7.9/sandbox';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_FINDS]: 60 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
// ścieżka k = (miara × 4 + sprzęt) × 3 + okno; główna = 0, „p95 / słaby / weekend” = (2 × 4 + 1) × 3 + 2 = 29
const MAIN = 0, TARGET = 29, STREAM_WEEK = 1, STREAM_PERM = 2;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const runs = new Map<number, ReturnType<typeof runSteps<State>>>();
const run = (seed: number): ReturnType<typeof runSteps<State>> => {
  if (!runs.has(seed)) runs.set(seed, runSteps(lesson, seed, {}, ANSWERS));
  return runs.get(seed)!;
};
const weekState = (seed: number): State => run(seed).states[idx('okna') + 1];
const simState = (seed: number): State => run(seed).states[idx('tygodnie') + 1];
/** Odsetek tygodni, w których któraś z podanych ścieżek ma p < 0,05 — liczone pętlą z surowego stanu. */
const rateOf = (s: State, paths: number[]): number => {
  const sim = s.sim!;
  let hits = 0;
  for (let j = 0; j < sim.weeks; j++) if (paths.some((k) => sim.p[j * sim.perWeek + k] < 0.05)) hits++;
  return hits / sim.weeks;
};
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

describe('przeliczenie inną drogą', () => {
  it('ścieżki „wszystkie / cały tydzień” = permutationTest z biblioteki (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, {});
      const d = generateBeforeAfter({ zone: 'arena', sessionsPerGroup: 120, buildEffectMs: 0 }, env.rng(STREAM_WEEK));
      const before = d.frameMs.subarray(0, 120), after = d.frameMs.subarray(120);
      const stats = ['mean', 'median', 'p95', (v: Float64Array): number => v.filter((x) => x > 25).length / v.length] as const;
      const p = weekState(seed).test!.p;
      stats.forEach((statistic, m) => {
        const lib = permutationTest(before, after, { rng: env.rng(STREAM_PERM), resamples: 200, statistic });
        expect(p[m * 12], `ziarno ${seed}, miara ${m}`).toBeCloseTo(lib.pValue, 12);
      });
    }
  });

  it('„p95 / słaby / weekend”: tasowanie całego tygodnia i sortowanie podgrupy (ziarno domyślne)', () => {
    const env = makeEnv(DEFAULT, {});
    const d = generateBeforeAfter({ zone: 'arena', sessionsPerGroup: 120, buildEffectMs: 0 }, env.rng(STREAM_WEEK));
    const inSub = range(240).filter((i) => d.hardware[i] === 0 && d.weekday[i] >= 5);
    const p95 = (xs: number[]): number => {
      const s = [...xs].sort((a, b) => a - b), pos = (s.length - 1) * 0.95, l = Math.floor(pos);
      return l + 1 < s.length ? s[l] + (s[l + 1] - s[l]) * (pos - l) : s[l];
    };
    const diff = (isAfter: (i: number) => boolean): number => p95(inSub.filter(isAfter).map((i) => d.frameMs[i])) - p95(inSub.filter((i) => !isAfter(i)).map((i) => d.frameMs[i]));
    const obs = diff((i) => i >= 120);
    const rng = env.rng(STREAM_PERM), order = new Int32Array(240);
    let extreme = 0;
    for (let r = 0; r < 200; r++) {
      drawSplit(order, 120, rng);
      const before = new Set(Array.from(order.subarray(0, 120)));
      if (Math.abs(diff((i) => !before.has(i))) >= Math.abs(obs) - 1e-9) extreme++;
    }
    expect(weekState(DEFAULT).test!.p[TARGET]).toBeCloseTo((extreme + 1) / 201, 12);
  });
});

it('przebieg domyślny: p95 / słaby / weekend między 0,02 a 0,04 i jedyny z p < 0,05; ścieżka główna p > 0,3', () => {
  const p = weekState(DEFAULT).test!.p;
  expect(p[MAIN]).toBeGreaterThan(0.3);
  expect(p[TARGET]).toBeGreaterThanOrEqual(0.02);
  expect(p[TARGET]).toBeLessThanOrEqual(0.04);
  expect(range(48).filter((k) => p[k] < 0.05)).toEqual([TARGET]);
  const what = richToPlain(resolveText(lesson.steps[idx('okna')].what, weekState(DEFAULT), run(DEFAULT).env));
  expect(what).toContain('Świeci 1 liść: p95 / słaby / weekend (p = 0,030)');
});

it('pokazane składniki dają pokazany wynik (ziarna 1–10)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const { states, env } = run(seed);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    for (const lek of ['plan', 'bonf', 'nowy']) {
      const e = makeEnv(seed, { lek, tydzien: 3 }), k = idx('lekarstwa');
      for (const f of lesson.steps[k].formulas!(states[k + 1], e)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${lek}`);
      found += expectArithmetic(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], e)), `ziarno ${seed}, ${lek}, co robimy`);
    }
    expect(found).toBeGreaterThan(10);
  }
});

it('symulacja: wzory zgodne z surowym stanem, ścieżki powiązane leżą pod krzywą niezależną (ziarna 1–10)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const { states, env } = run(seed), s = simState(seed);
    expect(formulasAt(idx('tygodnie'), states, env)[0].result.value).toBeCloseTo(rateOf(s, range(48)), 12);
    const r48 = rateOf(s, range(48)), r16 = rateOf(s, range(48).filter((k) => k % 3 === 0));
    expect(r48, `ziarno ${seed}`).toBeGreaterThan(0.5); // „w większości tygodni” (pułapka 1)
    expect(r48).toBeLessThan(1 - 0.95 ** 48);
    expect(r16).toBeLessThan(1 - 0.95 ** 16);
    expect(rateOf(s, [MAIN])).toBeLessThan(0.12); // plan wraca do okolic 5%
  }
});

it('predykcja kroku 5: 5% i 91% zawsze „daleko”; prawda „trafiona” (ziarna 1–10)', () => {
  const p = lesson.steps[idx('tygodnie')].predict as PredictTask;
  for (const seed of SEEDS) {
    const { env } = run(seed), s = simState(seed);
    expect(p.reveal(5, s, env).verdict).toBe('daleko');
    expect(p.reveal(91, s, env).verdict).toBe('daleko');
    expect(p.reveal(Math.round(rateOf(s, range(48)) * 100), s, env).verdict).toBe('trafione');
  }
});

it('wzory słowne: nawiasy w wartości p, potęga w szansie „odkrycia”; odczyt niezależnych bez fałszywych 100%', () => {
  const { states, env } = run(DEFAULT);
  const f = formulasAt(idx('jedna'), states, env)[0];
  const words = f.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ');
  expect(words).toBe('( tasowania co najmniej tak skrajne + 1 ) / ( tasowania + 1 )');
  const terms = f.expr.filter((t) => typeof t !== 'string') as Array<{ value: number }>;
  expect((terms[0].value + 1) / (terms[2].value + 1)).toBeCloseTo(f.result.value, 3);
  const indep = lesson.steps.flatMap((_, j) => formulasAt(j, states, env)).find((x) => x.result.label.startsWith('szansa „odkrycia”'))!;
  expect(indep.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ')).toBe('1 − 0,95 do potęgi 48');
  expect(independentReadout(1 - 0.95 ** 288).text).toBe('ponad 99,9%');
  expect(independentReadout(1 - 0.95 ** 48).text).toBe('91,5%');
});

it('klucze odpowiedzi, pomyłki odrzucone', () => {
  const z1 = task('7.9-z1') as NumericTask;
  expect(z1.answer).toBe(336);
  expect(gradeTask(z1, '336').correct).toBe(true);
  for (const wrong of ['288', '252', '18']) expect(gradeTask(z1, wrong).correct).toBe(false);
  expect(z1.explanation).toContain('672');
  const z2 = task('7.9-z2') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(gradePredict(z2, 12, undefined, env).verdictKind).toBe('trafione');
  expect(gradePredict(z2, 5, undefined, env).verdictKind).toBe('daleko');
  expect(gradePredict(z2, 19, undefined, env).verdictKind).toBe('daleko');
  expect(gradeTask(task('7.9-z4') as never, ['s3', 's4'] as never).correct).toBe(true);
});

it('podpisy w kadrze: kroki (3 ziarna, każde lekarstwo), piaskownica, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { views, states, env } = run(seed);
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const lek of ['plan', 'bonf', 'nowy', 'brak']) {
      const e = makeEnv(seed, { lek, tydzien: 20 });
      expect(labelProblems(lesson.view(states[idx('lekarstwa') + 1], e), AREA.kroki.W, AREA.kroki.H, `${seed}/${lek}`)).toEqual([]);
    }
    lesson.steps.forEach((step, k) => {
      if (step.animate) expect(labelProblems(step.animate.frame(states[k], states[k + 1], 0.5, env), AREA.kroki.W, AREA.kroki.H, `${seed}/${step.id}/0,5`)).toEqual([]);
    });
  }
  for (const params of [{}, { strefy: 'wszystkie', n: 400 }, { n: 40, strona: 'po-danych' }] as Array<Record<string, string | number>>) {
    const env = makeEnv(DEFAULT, params), sb = lesson.sandbox;
    let st = sb.init(env);
    expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    if (Object.keys(params).length === 0) {
      const g = sb.actions![0].run(st, env);
      let r = g.next();
      while (!r.done) r = g.next();
      st = r.value;
      expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, 'po akcji')).toEqual([]);
    }
  }
  for (const trap of lesson.traps) {
    const def = trap.demo!.params[0];
    const values = def.kind === 'choice' ? def.options!.map((o) => o.value) : [def.min!, def.max!];
    for (const v of values) {
      const env = makeEnv(DEFAULT, { [def.id]: v });
      expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${String(v)}`)).toEqual([]);
    }
  }
});

it('piaskownica przy ustawieniach domyślnych = tydzień i symulacja z kroków', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const env = makeEnv(DEFAULT, {}), sb = lesson.sandbox;
  const st = sb.init(env);
  expect(Array.from(st.week)).toEqual(Array.from(weekState(DEFAULT).test!.p));
  const g = sb.actions![0].run(st, env);
  let r = g.next();
  while (!r.done) r = g.next();
  expect(Array.from(r.value.sim.p)).toEqual(Array.from(simState(DEFAULT).sim!.p));
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env, views } = run(DEFAULT);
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
  const { states, env } = run(DEFAULT);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
