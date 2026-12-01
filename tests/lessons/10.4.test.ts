import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { EXAMPLE_DAY, PREDICT_BIG, type State } from '../../src/lessons/10.4/lesson';
import { sandbox } from '../../src/lessons/10.4/sandbox';
import {
  BAND, DEFAULT_CFG, N_DAYS, OFFLINE, OFFLINE_RHYTHM, PAIRS, RHYTHM_DAYS, STREAM_TRAP1, STREAM_TRAP2, TRAP1_DAYS, TRAP1_LEVEL, TRAP1_SD, Z1, bigShareVerdict, corrOf, drawPair, drawRhythm,
  drawTriple, memorySeries, rCrit, simulatePairs, stepSimulation, summarize,
} from '../../src/lessons/10.4/model';
import { traps } from '../../src/lessons/10.4/traps';
import { tasks, triRows } from '../../src/lessons/10.4/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_BIG]: 40 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => tasks.find((t) => t.id === id)!;

// własne, niezależne od model.ts rachunki
function corr(x: readonly number[], y: readonly number[]): number {
  const n = x.length; let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}
const diffs = (xs: readonly number[], lag: number): number[] => { const out: number[] = []; for (let t = lag; t < xs.length; t++) out.push(xs[t] - xs[t - lag]); return out; };

describe('przebieg domyślny', () => {
  it('ziarno domyślne: para pozorna wysoka na poziomach, bliska zera na zmianach; para prawdziwa przeżywa; rytm przechodzi dzień do dnia', () => {
    const env = makeEnv(DEFAULT, {}), d = drawPair(env);
    expect(corr(d.a, d.b)).toBeGreaterThanOrEqual(0.7);
    expect(corr(d.a, d.b)).toBeLessThanOrEqual(0.8);
    expect(Math.abs(corr(diffs(d.a, 1), diffs(d.b, 1)))).toBeLessThanOrEqual(0.1);
    expect(corr(d.a, d.c)).toBeGreaterThanOrEqual(0.95);
    const rd = corr(diffs(d.a, 1), diffs(d.c, 1));
    expect(rd).toBeGreaterThan(0.55);
    expect(rd).toBeLessThan(0.75);
    const tri = drawTriple(env);
    const rows = triRows(tri, { tP: 'dzien', tR: 'poziomy', tS: 'tydzien' });
    expect(rows.map((r) => Math.abs(r.r) <= BAND)).toEqual([true, false, true]);
    expect(Math.abs(corr(diffs(tri.S[0], 1), diffs(tri.S[1], 1)))).toBeGreaterThan(0.2);
    expect(Math.abs(corr(tri.P[0], tri.P[1]))).toBeGreaterThan(BAND);
    expect(Math.abs(corr(diffs(tri.P[0], 7), diffs(tri.P[1], 7)))).toBeLessThanOrEqual(BAND);
  });
  it('tysiąc par z domyślnego ziarna: odsetki bliskie offline', () => {
    const sim = stepSimulation(makeEnv(DEFAULT, {})), lv = summarize(sim.level, N_DAYS), dd = summarize(sim.day, N_DAYS - 1);
    expect(Math.abs(lv.big - OFFLINE.big)).toBeLessThan(0.025);
    expect(Math.abs(lv.sig - OFFLINE.sig)).toBeLessThan(0.03);
    expect(Math.abs(lv.spread - OFFLINE.sdLevel)).toBeLessThan(0.02);
    expect(dd.sig).toBeLessThan(0.075);
    expect(dd.spread).toBeLessThan(0.12);
  });
});

describe('stałe offline zgadzają się z symulacją w TypeScripcie', () => {
  it('4 000 par: rozrzut, |r| > 0,5, test „istotny”, zmiany dzień do dnia', () => {
    const sim = simulatePairs(DEFAULT_CFG, makeEnv(5, {}).rng(77), 4000);
    const lv = summarize(sim.level, N_DAYS), dd = summarize(sim.day, N_DAYS - 1);
    expect(Math.abs(lv.big - OFFLINE.big)).toBeLessThan(3 * Math.sqrt(0.24 / 4000) + 0.004);
    expect(Math.abs(lv.sig - OFFLINE.sig)).toBeLessThan(3 * Math.sqrt(0.18 / 4000) + 0.004);
    expect(Math.abs(lv.spread - OFFLINE.sdLevel)).toBeLessThan(0.012);
    expect(Math.abs(dd.spread - OFFLINE.sdDiff)).toBeLessThan(0.006);
    expect(Math.abs(dd.sig - OFFLINE.sigDiff)).toBeLessThan(0.012);
    expect(rCrit(N_DAYS)).toBeCloseTo(0.1966, 3);
  });
});

it('przeliczenie inną drogą: korelacje, efektywna liczebność i zmiana z przykładu (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), d = states[1].d;
    const f1 = formulasAt(idx('dwa'), states, env);
    for (const [k, xs] of [d.a, d.b].entries()) {
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      let den = 0; for (const v of xs) den += (v - m) ** 2;
      let sum = 0;
      for (let lag = 1; lag <= 25; lag++) { let num = 0; for (let t = lag; t < xs.length; t++) num += (xs[t] - m) * (xs[t - lag] - m); const r = num / den; if (!(r > 0)) break; sum += r; }
      const deff = 1 + 2 * (Math.round(sum * 100) / 100);
      expect(f1[k].result.value, `ziarno ${seed}`).toBeCloseTo(N_DAYS / deff, 9);
    }
    const f3 = formulasAt(idx('roznicowanie'), states, env);
    expect(f3[0].result.value).toBeCloseTo(d.a[EXAMPLE_DAY] - d.a[EXAMPLE_DAY - 1], 9);
    expect(f3[1].result.value).toBeCloseTo(d.b[EXAMPLE_DAY] - d.b[EXAMPLE_DAY - 1], 9);
    expect(corrOf(d.a, d.b, 'poziomy')).toBeCloseTo(corr(d.a, d.b), 9);
    expect(corrOf(d.a, d.b, 'dzien')).toBeCloseTo(corr(diffs(d.a, 1), diffs(d.b, 1)), 9);
    expect(corrOf(d.a, d.c, 'tydzien')).toBeCloseTo(corr(diffs(d.a, 7), diffs(d.c, 7)), 9);
    const sim = states[2].sim!;
    const k = sim.level.filter((r) => Math.abs(r) > 0.5).length;
    expect(f3.length).toBe(2);
    expect(formulasAt(idx('tysiac'), states, env)[0].result.value).toBeCloseTo(k / PAIRS, 9);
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
    expect(found).toBeGreaterThan(5);
    const real = runSteps(lesson, seed, { para: 'prawdziwa' }, ANSWERS);
    expectArithmetic(richToPlain(resolveText(lesson.steps[idx('prawdziwy')].what, real.states[idx('prawdziwy') + 1], real.env)), `ziarno ${seed}, para prawdziwa`);
  }
});

it('szeregi błądzące: sąsiednie dni silnie zależne, efektywna liczebność rzędu kilku (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS), d = states[1].d;
    for (const xs of [d.a, d.b]) {
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      let num = 0, den = 0; for (let t = 0; t < xs.length; t++) { den += (xs[t] - m) ** 2; if (t > 0) num += (xs[t] - m) * (xs[t - 1] - m); }
      expect(num / den, `ziarno ${seed}`).toBeGreaterThan(0.7);
    }
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  for (const f of formulasAt(idx('dwa'), states, env)) { expect(f.result.value).toBeLessThan(10); expect(f.result.value).toBeGreaterThan(1); }
});

it('para prawdziwa: korelacja zmian poza pasem, poziomów wysoka (ziarna 1–20); model 0,65', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const d = drawPair(makeEnv(seed, {}));
    expect(Math.abs(corrOf(d.a, d.c, 'dzien')), `ziarno ${seed}`).toBeGreaterThan(BAND);
    expect(corrOf(d.a, d.c, 'poziomy'), `ziarno ${seed}`).toBeGreaterThan(0.85);
  }
  const { env, states } = runSteps(lesson, DEFAULT, { para: 'prawdziwa' }, ANSWERS);
  const f = formulasAt(idx('prawdziwy'), states, env)[0];
  expect(f.result.text).toBe('0,65');
  expect(Math.abs(f.result.value - 0.6 / Math.sqrt(0.86))).toBeLessThan(1e-12);
});

it('predykcja: pomyłki „pas istotności” i „prawie nigdy” są „daleko”, rachunek trafiony (ziarna 1–20)', () => {
  const p = lesson.steps[idx('tysiac')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('tysiac') + 1];
    for (const g of [0, 1, 5, 10, 15]) expect(p.reveal(g, st, env).verdict, `${g}`).toBe('daleko');
    expect(p.reveal(Math.round(OFFLINE.big * 100), st, env).verdict).toBe('trafione');
    expect(p.reveal(Math.round(OFFLINE.big * 100), st, env).comment).toContain('rachunku');
    expect(p.reveal(100, st, env).verdict).toBe('daleko');
  }
  expect(bigShareVerdict(58)).toBe('blisko');
  expect(bigShareVerdict(61)).toBe('daleko');
  expect(bigShareVerdict(25)).toBe('blisko');
  expect(p.samples).toEqual({ correct: 40, wrong: 5 });
});

it('klucze odpowiedzi: zadanie 1 (zero), pomyłki i zaokrąglony wpis', () => {
  const z1 = task('10.4-z1') as NumericTask;
  expect(z1.answer).toBe(0);
  expect(corr(diffs(Z1.a, 1), diffs(Z1.b, 1))).toBeCloseTo(0, 12);
  expect(corr(Z1.a, Z1.b)).toBeCloseTo(0.9389, 3);
  expect(gradeTask(z1, '0').correct).toBe(true);
  expect(gradeTask(z1, '0,00').correct).toBe(true);
  expect(gradeTask(z1, '−0,01').correct).toBe(true);
  expect(gradeTask(z1, '0,94').correct).toBe(false);
  expect(gradeTask(z1, '1').correct).toBe(false);
  expect(gradeTask(z1, '0,94').details.join(' ')).toContain('korelacja poziomów');
  // odchylenia i iloczyny jak w specyfikacji
  const dA = diffs(Z1.a, 1), dB = diffs(Z1.b, 1);
  expect(dA).toEqual([2, -1, 3, 2, -1, 3]);
  expect(dB.map((v) => Math.round(v * 10) / 10)).toEqual([0.1, 0.2, 0.1, 0.2, 0.1, 0.2]);
});

it('zadanie 2: rozwiązanie istnieje i jest dokładnie takie, jak w treści (siatka 27 ustawień)', () => {
  const z2 = task('10.4-z2') as ManipulationTask;
  const views = ['poziomy', 'dzien', 'tydzien'];
  const okSets: string[] = [];
  for (const tP of views) for (const tR of views) for (const tS of views) {
    const env = makeEnv(DEFAULT, { tP, tR, tS });
    if (z2.check(z2.demo.init(env), env).ok) okSets.push(`${tP}/${tR}/${tS}`);
  }
  expect(okSets).toContain('dzien/poziomy/tydzien');
  expect(okSets).toContain('dzien/dzien/tydzien');
  for (const s of okSets) { const [tP, , tS] = s.split('/'); expect(['dzien', 'tydzien']).toContain(tP); expect(tS).toBe('tydzien'); }
  const env = makeEnv(DEFAULT, { tP: 'dzien', tR: 'poziomy', tS: 'tydzien' });
  expect(richToPlain(z2.check(z2.demo.init(env), env).status as string)).toContain('Warunek spełniony');
  const bad = makeEnv(DEFAULT, {});
  expect(richToPlain(z2.check(z2.demo.init(bad), bad).status as string)).toContain('poza pasem');
});

it('zadanie 3: jedna poprawna, trzy kuszące z „Kusi, bo… Ale…”', () => {
  const z3 = task('10.4-z3') as ChoiceTask;
  expect(z3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['roznice']);
  for (const o of z3.options.filter((x) => !x.correct)) expect(o.why).toMatch(/^Kusi, bo .* Ale /);
  expect(z3.options.find((o) => o.id === 'p')!.why).toContain('76%');
});

describe('pułapki', () => {
  it('nadmierne różnicowanie: autokorelacja zmian ok. −0,5 i rozrzut × 1,41 (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const xs = memorySeries(TRAP1_DAYS, 0, 0.5, 20, makeEnv(seed, {}).rng(STREAM_TRAP1));
      const d = diffs(xs, 1), r1 = corr(d.slice(0, -1), d.slice(1));
      expect(r1, `ziarno ${seed}`).toBeLessThan(-0.3);
      expect(r1).toBeGreaterThan(-0.7);
      const sd = (v: number[]): number => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
      expect(sd(d) / sd(xs)).toBeGreaterThan(1.2);
      expect(sd(d) / sd(xs)).toBeLessThan(1.65);
    }
  });
  it('błądzenie: zmiany nie mają pamięci, poziomy mają (pamięć 1)', () => {
    const xs = memorySeries(TRAP1_DAYS, 1, 0.5, 20, makeEnv(DEFAULT, {}).rng(STREAM_TRAP1)), d = diffs(xs, 1);
    expect(Math.abs(corr(d.slice(0, -1), d.slice(1)))).toBeLessThan(0.3);
    expect(corr(xs.slice(0, -1), xs.slice(1))).toBeGreaterThan(0.9);
  });
  it('wspólny rytm: poziomy wysoko, dzień do dnia nadal wysoko, tydzień do tygodnia przy zerze (ziarna 1–20)', () => {
    let weekSum = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = drawRhythm(makeEnv(seed, {}).rng(STREAM_TRAP2), RHYTHM_DAYS, true);
      expect(corr(s.time, s.sessions), `ziarno ${seed}`).toBeGreaterThan(0.65);
      expect(corr(diffs(s.time, 1), diffs(s.sessions, 1)), `ziarno ${seed}`).toBeGreaterThan(0.5);
      const w = corr(diffs(s.time, 7), diffs(s.sessions, 7));
      expect(Math.abs(w)).toBeLessThan(0.5);
      weekSum += w;
      const off = drawRhythm(makeEnv(seed, {}).rng(STREAM_TRAP2), RHYTHM_DAYS, false);
      expect(Math.abs(corr(off.time, off.sessions))).toBeLessThan(0.5);
    }
    expect(Math.abs(weekSum / 20)).toBeLessThan(0.1);
    expect(OFFLINE_RHYTHM.week).toBe(0);
  });
  it('włączenie rytmu nie zmienia szumu (te same dane po odjęciu rytmu)', () => {
    const on = drawRhythm(makeEnv(3, {}).rng(STREAM_TRAP2), RHYTHM_DAYS, true), off = drawRhythm(makeEnv(3, {}).rng(STREAM_TRAP2), RHYTHM_DAYS, false);
    const dOn = diffs(on.time, 7), dOff = diffs(off.time, 7);
    dOn.forEach((v, i) => expect(Math.abs(v - dOff[i])).toBeLessThan(0.011));
  });
  it('pułapki mają polecenie, pokaz i odnośnik do lekcji z registry', () => {
    expect(traps.map((t) => t.id)).toEqual(['nadmierne-roznicowanie', 'rytm-zostaje']);
    for (const t of traps) { expect(t.watch).toBeTruthy(); expect(t.demo).toBeDefined(); expect(t.fix?.lessonId).toBeTruthy(); }
  });
});

describe('piaskownica', () => {
  it('domyślne ustawienia: te same dane graczy co w krokach (ta sama funkcja i strumień)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, { n: 100, memory: 1, strength: 0, noise: 0.5, rhythm: false, widok: 'poziomy' });
      expect(sandbox.init(env).a).toEqual(drawPair(makeEnv(seed, {})).a);
    }
  });
  it('siła związku: korelacja zmian zostaje, pamięć 0 usuwa pozorną korelację poziomów (średnio, 12 ziaren)', () => {
    let linked = 0, walkLevels = 0, ar0Levels = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const mk = (o: object) => { const env = makeEnv(seed, { n: 200, memory: 1, strength: 0, noise: 0.5, rhythm: false, widok: 'dzien', ...o }); const s = sandbox.init(env); return s; };
      const a = mk({ strength: 0.04 }); linked += corrOf(a.a, a.y, 'dzien');
      const b = mk({}); walkLevels += Math.abs(corrOf(b.a, b.y, 'poziomy'));
      const c = mk({ memory: 0 }); ar0Levels += Math.abs(corrOf(c.a, c.y, 'poziomy'));
    }
    expect(linked / 12).toBeGreaterThan(0.6);
    expect(walkLevels / 12).toBeGreaterThan(0.3);
    expect(ar0Levels / 12).toBeLessThan(0.15);
  });
  it('wspólny rytm: zmiany dzień do dnia korelują, tydzień do tygodnia słabiej (średnio, 12 ziaren)', () => {
    let day = 0, week = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const env = makeEnv(seed, { n: 200, memory: 0, strength: 0, noise: 0.5, rhythm: true, widok: 'dzien' }), s = sandbox.init(env);
      day += corrOf(s.a, s.y, 'dzien'); week += Math.abs(corrOf(s.a, s.y, 'tydzien'));
    }
    expect(day / 12).toBeGreaterThan(0.3);
    expect(week / 12).toBeLessThan(0.2);
  });
  it('akcja „1 000 par” daje tyle par, ile obiecuje, i odsetek „istotnych” zgodny z histogramem', () => {
    const env = makeEnv(DEFAULT, sandbox.params.reduce((o, p) => ({ ...o, [p.id]: p.default }), {}));
    const run = sandbox.actions![0].run(sandbox.init(env), env);
    let step = run.next(); while (!step.done) step = run.next();
    const s = step.value;
    expect(s.sim!.level.length).toBe(PAIRS);
    expect(s.sim!.day.length).toBe(PAIRS);
    const sm = summarize(s.sim!.level, N_DAYS);
    expect(sm.sig).toBeGreaterThan(0.6);
    const out = sandbox.readouts!(s, env).find((r) => r.label.startsWith('pary „istotne”'))!;
    expect(out.value).toBeCloseTo(sm.sig, 12);
  });
});

it('podpisy w kadrze: kroki (3 ziarna, obie pary), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const para of ['pozorna', 'prawdziwa']) runSteps(lesson, seed, { para }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${para}/${i}`)).toEqual([]));
  }
  const base = sandbox.params.reduce((o, p) => ({ ...o, [p.id]: p.default }), {} as Record<string, number | boolean | string>);
  for (const v of ['poziomy', 'dzien', 'tydzien']) {
    const variants: Array<Record<string, number | boolean | string>> = [{}, { n: 20 }, { n: 500 }, { strength: 0.08, memory: 0, rhythm: true }];
    for (const o of variants) {
      const env = makeEnv(DEFAULT, { ...base, ...o, widok: v });
      const st = sandbox.init(env);
      expect(labelProblems(sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, `${v}/${JSON.stringify(o)}`)).toEqual([]);
    }
  }
  const env = makeEnv(DEFAULT, base), run = sandbox.actions![0].run(sandbox.init(env), env);
  let step = run.next(); while (!step.done) step = run.next();
  expect(labelProblems(sandbox.view(step.value, env), AREA.piaskownica.W, AREA.piaskownica.H, 'po akcji')).toEqual([]);
  for (const t of traps) {
    for (const p of t.demo!.params) {
      const opts = p.kind === 'toggle' ? [false, true] : p.kind === 'choice' ? p.options!.map((x) => x.value) : [p.min!, p.max!, p.default];
      for (const val of opts) {
        const e = makeEnv(DEFAULT, { ...t.demo!.params.reduce((o, q) => ({ ...o, [q.id]: q.default }), {}), [p.id]: val, ...(t.id === 'rytm-zostaje' ? { rytm: true } : {}) });
        expect(labelProblems(t.demo!.view(t.demo!.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${p.id}=${String(val)}`)).toEqual([]);
      }
    }
  }
  const z2 = task('10.4-z2') as ManipulationTask;
  const tri: Array<Record<string, string>> = [{}, { tP: 'dzien', tR: 'dzien', tS: 'dzien' }, { tP: 'tydzien', tR: 'tydzien', tS: 'tydzien' }];
  for (const o of tri) {
    const e = makeEnv(DEFAULT, o);
    expect(labelProblems(z2.demo.view(z2.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `z2/${JSON.stringify(o)}`)).toEqual([]);
  }
  const z1 = task('10.4-z1') as NumericTask;
  expect(labelProblems(z1.demo!.view(z1.demo!.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {})), AREA.zadania.W, AREA.zadania.H, 'z1')).toEqual([]);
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

it('setup i krok z tysiącem par mieszczą się w czasie', () => {
  const t0 = performance.now();
  const { states } = runSteps(lesson, 777, {}, ANSWERS);
  expect(states.length).toBe(lesson.steps.length + 1);
  expect(performance.now() - t0).toBeLessThan(5000);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(findTerm('różnicowanie')?.lessons).toContain('10.4');
  expect(findTerm('pozorna korelacja')?.lessons).toContain('10.4');
});

describe('pułapki: pokaz przy domyślnym ziarnie zgodny z treścią', () => {
  const sdPop = (v: readonly number[]): number => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
  it('nadmierne różnicowanie: przed różnicowaniem pamięci brak, po ok. −0,5 i rozrzut ok. × 1,41', () => {
    const xs = memorySeries(TRAP1_DAYS, 0, TRAP1_SD, TRAP1_LEVEL, makeEnv(DEFAULT, {}).rng(STREAM_TRAP1)), d = diffs(xs, 1);
    expect(Math.abs(corr(xs.slice(0, -1), xs.slice(1)))).toBeLessThan(0.05);
    const r1 = corr(d.slice(0, -1), d.slice(1));
    expect(r1).toBeGreaterThan(-0.56);
    expect(r1).toBeLessThan(-0.44);
    expect(sdPop(d) / sdPop(xs)).toBeGreaterThan(1.33);
    expect(sdPop(d) / sdPop(xs)).toBeLessThan(1.49);
  });
  it('wspólny rytm: tydzień do tygodnia ok. 0 (|r| < 0,1), poziomy i dzień do dnia wysoko', () => {
    const s = drawRhythm(makeEnv(DEFAULT, {}).rng(STREAM_TRAP2), RHYTHM_DAYS, true);
    expect(Math.abs(corrOf(s.time, s.sessions, 'tydzien'))).toBeLessThan(0.1);
    expect(corrOf(s.time, s.sessions, 'poziomy')).toBeGreaterThan(0.7);
    expect(corrOf(s.time, s.sessions, 'dzien')).toBeGreaterThan(0.6);
  });
});

describe('zastrzeżenie: różnicowanie gubi związek opóźniony', () => {
  it('serwer reagujący dzień później: korelacja zmian tego samego dnia ok. 0, przesuniętych o dzień wysoka', () => {
    const rng = makeEnv(DEFAULT, {}).rng(97);
    const n = 2000, x: number[] = [0];
    for (let t = 1; t < n; t++) x.push(x[t - 1] + rng.normal(0, 1));
    const y = x.map((_, t) => (t === 0 ? 0 : 2 * x[t - 1]) + rng.normal(0, 0.5));
    const dx = diffs(x, 1).slice(1), dy = diffs(y, 1).slice(1);
    expect(Math.abs(corr(dx, dy))).toBeLessThan(0.1);
    expect(corr(dx.slice(0, -1), dy.slice(1))).toBeGreaterThan(0.8);
  });
  it('teksty nie podają przeżycia różnicowania jako reguły ogólnej', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('prawdziwy');
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    expect(why).toContain('Brak korelacji zmian nie wyklucza więc związku opóźnionego albo powolnego');
    const all = [why, lesson.steps[k].title, ...tasks.flatMap((t) => [t.explanation, ...(t.kind === 'wybor' ? t.options.map((o) => o.why) : [])])].join(' ');
    expect(all).not.toMatch(/Jeśli związek jest prawdziwy, przeżyje|przeżywa każde przekształcenie|nie niszczy związku/);
    expect(task('10.4-z3').explanation).toContain('zmiany przesunięte o dzień');
  });
});
