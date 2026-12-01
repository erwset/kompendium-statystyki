import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_KS, PREDICT_SKLAD, type State } from '../../src/lessons/5.23/lesson';
import { chartA, chartB, chartC, C_DAY, C_VALUE, T_CHARTS, T_KS } from '../../src/lessons/5.23/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SKLAD]: 'sygnal', [PREDICT_KS]: 'nie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

// niezależne przeliczenia (bez funkcji z model.ts)
const N = 10_000, P = 0.05, SH = [0.25, 0.45, 0.3], CR = [0.27, 0.14, 0.07];
const chi = (obs: number[]): number => { const n = obs.reduce((a, b) => a + b, 0); return obs.reduce((a, o, k) => a + (o - n * SH[k]) ** 2 / (n * SH[k]), 0); };
const ksDist = (sample: number[], pop: Float64Array): number => {
  const s = [...sample].sort((a, b) => a - b), xs = [...s, ...pop];
  const cnt = (arr: ArrayLike<number>, x: number): number => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= x) lo = m + 1; else hi = m; } return lo; };
  let d = 0; for (const x of xs) d = Math.max(d, Math.abs(cnt(s, x) / s.length - cnt(pop, x) / pop.length));
  return d;
};

describe('kotwice ze specyfikacji', () => {
  it('liczebność, skład A, zdrowy przykład, sampler C', () => {
    const sd = Math.sqrt(N * P * (1 - P));
    expect(sd).toBeCloseTo(21.79, 2);
    expect((500 - 450) / sd).toBeCloseTo(2.29, 2);
    expect(chi([75, 225, 150])).toBeCloseTo(16.67, 2);
    expect(chi([108, 232, 160])).toBeCloseTo(3.2, 2);
    const kept = SH.map((s, k) => N * s * (1 - CR[k] / 2)), lost = SH.reduce((a, s, k) => a + N * s * CR[k] / 2, 0);
    expect(lost / kept.reduce((a, b) => a + b, 0)).toBeCloseTo(0.082, 3);
    expect(chi(kept.map((v) => v * P))).toBeCloseTo(0.75, 2);
    expect((7360 - 8000) / Math.sqrt(16 * 475)).toBeCloseTo(-7.34, 2);
  });
  it('teksty kroków pokazują kotwice', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(what('liczebnosc')).toContain('2,29 rozrzutu');
    expect(what('liczebnosc')).toContain('2,2% dni');
    expect(what('sklad')).toContain('12,50 + 2,50 + 1,67 = 16,67');
    expect(what('sklad')).toContain('5,99');
    expect(what('rozklad')).toContain('3,69% całości');
    expect(what('rozklad')).toContain('= 18,');
    expect(what('awarie').replace(/\s/g, ' ')).toContain('757,5 / 9 242,5 = 8,20%');
    expect(what('awarie')).toContain('= 0,75');
    expect(what('kontrola')).toContain('od 435 do 565');
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('16,7%');
  });
});

it('przeliczenie inną drogą: odstęp schodków i z sumy (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s4 = states[idx('rozklad') + 1], f4 = formulasAt(idx('rozklad'), states, env);
    expect(s4.bSample!.length).toBe(500);
    expect(s4.bSample!.every((v) => v <= 60)).toBe(true);
    expect(f4[0].result.value).toBeCloseTo(1.36 / Math.sqrt(500), 9);
    const days = states[idx('kontrola') + 1].days!;
    let sum = 0; for (let i = 14; i < 30; i++) sum += days[i];
    expect(formulasAt(idx('kontrola'), states, env)[0].result.value).toBeCloseTo((sum - 8000) / Math.sqrt(16 * 475), 9);
  }
});

it('odstęp schodków: przeliczenie pętlą na populacji (ziarno domyślne)', async () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const { popOf } = await import('../../src/lessons/5.23/model');
  const pop = popOf(N).sorted, s = states[idx('rozklad') + 1].bSample!;
  const { bGap } = await import('../../src/lessons/5.23/lesson');
  expect(bGap(states[idx('rozklad') + 1]).d).toBeCloseTo(ksDist(s, pop), 9);
  // odstęp próby B nigdy nie jest mniejszy niż udział sesji ponad 60 min
  let above = 0; for (const v of pop) if (v > 60) above++;
  expect(ksDist(s, pop)).toBeGreaterThanOrEqual(above / N - 1e-12);
  expect(above / N).toBeCloseTo(0.0369, 4);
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
    expect(found).toBeGreaterThan(0);
    // wzory z nawiasami: przeliczenie z pokazanych liczb
    const z = formulasAt(idx('kontrola'), states, env)[0], nums = z.expr.filter((t) => typeof t !== 'string').map((t) => (t as { value: number }).value);
    expect(Math.abs((nums[0] - nums[1]) / Math.sqrt(nums[2] * nums[3]) - Number(z.result.text.replace(',', '.').replace('−', '-')))).toBeLessThanOrEqual(0.05 + 1e-9);
  }
});

it('teksty zależne od losowania: warianty zgodne z danymi (ziarna 1–30)', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s5 = states[idx('kontrola') + 1], days = s5.days!, txt = richToPlain(resolveText(lesson.steps[idx('kontrola')].what, s5, env));
    const inBand = days.filter((v) => v >= 500 - 3 * Math.sqrt(475) && v <= 500 + 3 * Math.sqrt(475)).length;
    expect(txt.includes('wszystkie 30 dni leżą w pasie')).toBe(inBand === 30);
    const below = days.slice(14).filter((v) => v < 500).length;
    expect(txt.includes('wszystkie 16 dni od 15. dnia leżą poniżej środka')).toBe(below === 16);
    const s4 = states[idx('rozklad') + 1], t4 = richToPlain(resolveText(lesson.steps[idx('rozklad')].what, s4, env));
    const d = ksDist(s4.bSample!, (await_pop()));
    expect(t4.includes('ponad granicę')).toBe(d > 1.36 / Math.sqrt(500));
  }
});
let popCache: Float64Array | null = null;
function await_pop(): Float64Array {
  if (!popCache) {
    // populacja: siatka kwantyli rozkładu log-normalnego (mediana 12, σ 0,9) — niezależnie od model.ts
    const inv = (p: number): number => { // odwrotna dystrybuanta normalna (Acklam), wystarczająca do 1e-9
      const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
      const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
      const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
      const dd = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
      const lo = 0.02425;
      if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((dd[0] * q + dd[1]) * q + dd[2]) * q + dd[3]) * q + 1); }
      if (p > 1 - lo) return -inv(1 - p);
      const q = p - 0.5, r = q * q;
      return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    };
    popCache = Float64Array.from({ length: N }, (_, i) => 12 * Math.exp(0.9 * inv((i + 0.5) / N)));
  }
  return popCache;
}

it('predykcje kroków: nazwane pomyłki dostają „daleko” (ziarna 1–20)', () => {
  const pS = lesson.steps[idx('sklad')].predict as PredictTask, pK = lesson.steps[idx('rozklad')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(pS.reveal('przypadek', states[idx('sklad') + 1], env).verdict).toBe('daleko');
    expect(pS.reveal('sygnal', states[idx('sklad') + 1], env).verdict).toBe('trafione');
    expect(pK.reveal('tak', states[idx('rozklad') + 1], env).verdict).toBe('daleko');
    expect(pK.reveal('nie', states[idx('rozklad') + 1], env).verdict).toBe('trafione');
  }
});

it('przebieg domyślny: próba B pod granicą, cały miesiąc w pasie, 16 dni pod środkiem, z ≈ −7,3', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s5 = states[idx('kontrola') + 1];
  expect(ksDist(states[idx('rozklad') + 1].bSample!, await_pop())).toBeLessThan(1.36 / Math.sqrt(500));
  expect(s5.days!.every((v) => Math.abs(v - 500) <= 3 * Math.sqrt(475))).toBe(true);
  expect(s5.days!.slice(14).every((v) => v < 500)).toBe(true);
  expect(Math.abs(formulasAt(idx('kontrola'), states, env)[0].result.value + 7.3)).toBeLessThan(0.5);
});

it('zadanie 1: wykresy zgodne z treścią', () => {
  const sd = Math.sqrt(475), inBand = (xs: number[]) => xs.every((v) => Math.abs(v - 500) <= 3 * sd);
  expect(inBand(chartA) && inBand(chartB)).toBe(true);
  expect(chartA.every((v) => Math.abs(v - 500) / sd < 2.5)).toBe(true);
  expect(chartB.slice(14).every((v) => v < 500)).toBe(true);
  expect(chartC[C_DAY - 1]).toBe(C_VALUE);
  expect(chartC.filter((v) => Math.abs(v - 500) / sd >= 2.5)).toEqual([C_VALUE]);
  let sum = 0; for (let i = 14; i < 30; i++) sum += chartB[i];
  expect(Math.abs((sum - 8000) / Math.sqrt(16 * 475) + 7.3)).toBeLessThan(0.4);
  const t = task(T_CHARTS) as PredictTask, env = makeEnv(DEFAULT, {});
  expect(t.reveal('b', {}, env).verdict).toBe('trafione');
  for (const w of ['a', 'c', 'bc', 'zaden']) expect(t.reveal(w, {}, env).verdict).toBe('daleko');
  expect(richToPlain(t.explanation)).toContain('30 × 0,0124 = 0,37');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('5.23-z2') as NumericTask, z3 = task('5.23-z3') as NumericTask;
  expect(z2.answer).toBeCloseTo(8.037, 3);
  expect(gradeTask(z2, '8,04').correct).toBe(true);
  expect(gradeTask(z2, '1400').correct).toBe(false);
  expect(gradeTask(z2, '0,049').correct).toBe(false);
  expect(z3.answer).toBeCloseTo(-2.464, 3);
  expect(gradeTask(z3, '−2,46').correct).toBe(true);
  expect(gradeTask(z3, '-2,5').correct).toBe(false);
  expect(gradeTask(z3, '-0,086').correct).toBe(false);
  const z4 = task(T_KS) as PredictTask, env = makeEnv(DEFAULT, {});
  expect(z4.reveal(1350, {}, env).verdict).toBe('trafione');
  expect(z4.reveal(300, {}, env).verdict).toBe('daleko');
  expect(z4.reveal(500, {}, env).verdict).toBe('daleko');
  const z5 = task('5.23-z5') as FindErrorTask;
  expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
});

it('zadanie 4: od ok. 1 360 sesji odstęp próby B przekracza granicę prawie zawsze, przy 500 rzadko', async () => {
  const { Rng } = await import('../../src/stats/rng');
  const pop = await_pop(), elig = Array.from(pop).filter((v) => v <= 60), rng = new Rng(5);
  const rate = (n: number, reps: number): number => {
    let hit = 0;
    for (let r = 0; r < reps; r++) {
      const idx2 = elig.map((_, i) => i);
      for (let i = 0; i < n; i++) { const j = rng.int(i, idx2.length - 1); [idx2[i], idx2[j]] = [idx2[j], idx2[i]]; }
      if (ksDist(idx2.slice(0, n).map((i) => elig[i]), pop) > 1.36 / Math.sqrt(n)) hit++;
    }
    return hit / reps;
  };
  expect(rate(1500, 60)).toBeGreaterThan(0.95);
  expect(rate(500, 60)).toBeLessThan(0.45);
}, 30_000);

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  for (const widok of ['liczebnosc', 'sklad', 'rozklad', 'kontrola']) for (const sampler of ['zdrowy', 'A', 'B', 'C']) for (const sesje of [1_000, 100_000]) {
    const env = makeEnv(DEFAULT, { widok, sampler, sesje, szansa: 0.2 });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${widok}/${sampler}/${sesje}`)).toEqual([]);
  }
  for (const t of lesson.traps) for (const on of [false, true]) {
    const p = Object.fromEntries((t.demo?.params ?? []).map((x) => [x.id, on])), env = makeEnv(DEFAULT, p);
    if (t.demo) expect(labelProblems(t.demo.view(t.demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${on}`)).toEqual([]);
  }
  for (const t of lesson.tasks) {
    const demo = (t as { demo?: PredictTask['demo'] }).demo;
    if (!demo) continue;
    for (const on of [false, true]) {
      const env = makeEnv(DEFAULT, Object.fromEntries(demo.params.map((x) => [x.id, x.kind === 'toggle' ? on : x.default])));
      expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `${t.id}/${on}`)).toEqual([]);
    }
  }
});

it('piaskownica: akcja 90 dni, skrajne ustawienia bez NaN w odczytach', () => {
  const sb = lesson.sandbox, env = makeEnv(DEFAULT, { sampler: 'B', progB: 10, sesje: 1_000, szansa: 0.01 });
  let d = sb.init(env);
  const it90 = sb.actions![1].run(d, env);
  let r = it90.next(); while (!r.done) r = it90.next();
  d = r.value;
  expect(d.days.length).toBe(90);
  for (const ro of sb.readouts!(d, env)) expect(ro.text).not.toContain('NaN');
  const def = makeEnv(DEFAULT, {}), s0 = sb.init(def);
  expect(s0.sample.n).toBeGreaterThan(400);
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
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: znak odległości, nawias, miejscownik, awarie C widać w liczebności', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const sp = (t: string): string => t.replace(/[  ]/g, ' ');
  const what = (id: string): string => sp(richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)));
  const why = (id: string): string => sp(richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env)));
  const f2 = formulasAt(idx('liczebnosc'), states, env).map(formulaText).map(sp);
  expect(f2[0]).toContain('0,95 ) = 21,8');
  expect(f2[1]).toMatch(/^\( 450 − 500 \) \/ 21,8 = −2,29$/);
  expect(formulasAt(idx('liczebnosc'), states, env)[0].expr.some((t) => typeof t !== 'string' && t.label === '(1 − szansa)')).toBe(true);
  expect(what('liczebnosc')).toContain('odległość −2,29 rozrzutu');
  expect(what('sklad')).toContain('przy 450 sesjach oczekiwalibyśmy');
  expect(what('kontrola')).toContain('± 3 rozrzuty sumy');
  expect(what('awarie')).toContain('ok. 462 sesje zamiast 500');
  expect(what('awarie')).toContain('bez szumu losowania');
  expect(why('awarie')).toContain('brakuje ok. 8% sesji');
  const z1 = task(T_CHARTS) as PredictTask;
  expect(richToPlain(z1.explanation)).toContain('co najmniej 2,5 rozrzutu');
  expect(JSON.stringify(z1.reveal('c', {}, makeEnv(DEFAULT, {})))).not.toContain('wraca do zera');
});

it('krok „cechy”: reprezentatywność dotyczy cech badanych, zgodność na pomocniczych to tylko warunek konieczny', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('cechy');
  const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
  expect(what).toContain('odtwarza całość w cechach, które badamy');
  expect(what).not.toContain('gdy na cechach znanych dla wszystkich zgadza się');
  expect(why).toContain('warunek konieczny, nie dowód');
});
