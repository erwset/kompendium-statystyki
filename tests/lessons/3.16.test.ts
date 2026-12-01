import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_HALF, PREDICT_T, type State } from '../../src/lessons/3.16/lesson';
import { MU, SIGMA, TRAP1, TRAP2 } from '../../src/lessons/3.16/model';
import { sandbox } from '../../src/lessons/3.16/sandbox';
import { traps } from '../../src/lessons/3.16/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// Wartości wzorcowe z Pythona (scipy): t(4): 2,776 i 12,155%; chi2(4) < 1: 9,02%; F(9, 9): 3,179 i 31,65%; t(18), t(19): 2,1009, 2,0930.
const REF = { tOut: 0.12155, tLimit: 2.7764, zOut: 0.0500, chiSmall: 0.0902, fTwice: 0.31648, fLimit: 3.1789 };
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_HALF]: 9, [PREDICT_T]: 12 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const pc = (x: number): string => `${(Math.round(1000 * x + 1e-6) / 10).toFixed(1).replace('.', ',')}%`;
const plain = (k: number, st: State[], env: ReturnType<typeof makeEnv>): string => richToPlain(resolveText(lesson.steps[k].what, st[k + 1], env));

/** Niezależne liczenie z surowych sesji: średnia, odchylenie z próby (przez n − 1), t i wynik z każdego powtórzenia. */
function rawStats(x: Float64Array, n: number): { t: number[]; z: number[]; sd: number[] } {
  const t: number[] = [], z: number[] = [], sd: number[] = [];
  for (let r = 0; r < x.length / n; r++) {
    let sum = 0;
    for (let j = 0; j < n; j++) sum += x[r * n + j];
    const m = sum / n;
    let q = 0;
    for (let j = 0; j < n; j++) q += (x[r * n + j] - m) ** 2;
    const s = Math.sqrt(q / (n - 1));
    t.push((m - MU) / (s / Math.sqrt(n)));
    z.push((m - MU) / (SIGMA / Math.sqrt(n)));
    sd.push(s);
  }
  return { t, z, sd };
}
const countBeyond = (v: number[], lim: number): number => v.filter((a) => Math.abs(a) > lim).length;
const varOf = (x: Float64Array, r: number, n: number): number => {
  let s = 0;
  for (let j = 0; j < n; j++) s += x[r * n + j];
  const m = s / n;
  let q = 0;
  for (let j = 0; j < n; j++) q += (x[r * n + j] - m) ** 2;
  return q / (n - 1);
};

it('przeliczenie inną drogą: odsetki z surowych sesji zgadzają się z pokazanymi (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('odpowiedz') + 1];
    const raw = rawStats(s.x5, 5);
    const nReps = raw.t.length;
    expect(formulasAt(idx('z'), states, env)[3].result.value).toBeCloseTo(countBeyond(raw.z, 1.96) / nReps, 9);
    expect(formulasAt(idx('t'), states, env)[3].result.value).toBeCloseTo(countBeyond(raw.t, 1.96) / nReps, 9);
    expect(formulasAt(idx('odpowiedz'), states, env)[1].result.value).toBeCloseTo(countBeyond(raw.t, 2.776445) / nReps, 9);
    let twice = 0;
    const na = s.xa.length / 10;
    for (let r = 0; r < na; r++) {
      const q = varOf(s.xa, r, 10) / varOf(s.xb, r, 10);
      if (q >= 2 || q <= 0.5) twice++;
    }
    expect(plain(idx('f'), states, env)).toContain(`w tym losowaniu w ${pc(twice / na)}`);
    expect(plain(idx('chi2'), states, env)).toContain(`w tym losowaniu ${pc(raw.sd.filter((v) => v < 0.75).length / nReps)}`);
  }
});

it('pokazane składniki dają pokazany wynik, typowa pomyłka nigdy nie jest „blisko”, prawdy o rozkładach w granicach 5 błędów (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(plain(k, states, env), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
    const half = lesson.steps[idx('chi2')].predict as PredictTask;
    const pt = lesson.steps[idx('t')].predict as PredictTask;
    const sh = states[idx('chi2') + 1], st = states[idx('t') + 1];
    for (const g of [0, 1, 2]) expect(half.reveal(g, sh, env).verdict, `połowa ${g}, ziarno ${seed}`).toBe('daleko');
    expect(half.reveal(9, sh, env).verdict).toBe('trafione');
    for (const g of [0, 5, 7]) expect(pt.reveal(g, st, env).verdict, `t ${g}, ziarno ${seed}`).toBe('daleko');
    expect(pt.reveal(12, st, env).verdict).toBe('trafione');
    expect(pt.reveal(12, st, env).truthText).toContain('12,2%');
    const s = states[idx('odpowiedz') + 1];
    const raw = rawStats(s.x5, 5);
    const R = raw.t.length;
    expect(Math.abs(countBeyond(raw.z, 1.96) / R - REF.zOut), `z, ziarno ${seed}`).toBeLessThan(5 * Math.sqrt((REF.zOut * (1 - REF.zOut)) / R));
    expect(Math.abs(countBeyond(raw.t, 1.96) / R - REF.tOut), `t, ziarno ${seed}`).toBeLessThan(5 * Math.sqrt((REF.tOut * (1 - REF.tOut)) / R));
    expect(Math.abs(countBeyond(raw.t, REF.tLimit) / R - 0.05), `t za granicą z tablicy, ziarno ${seed}`).toBeLessThan(5 * Math.sqrt((0.05 * 0.95) / R));
    expect(Math.abs(raw.sd.filter((v) => v < 0.75).length / R - REF.chiSmall), `chi2 mała, ziarno ${seed}`).toBeLessThan(5 * Math.sqrt((REF.chiSmall * (1 - REF.chiSmall)) / R));
  }
});

it('przebieg domyślny (ziarno domyślne): odsetki z kroków mieszczą się w pasach wokół prawdy', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const raw = rawStats(states[idx('odpowiedz') + 1].x5, 5);
  const R = raw.t.length;
  expect(countBeyond(raw.z, 1.96) / R).toBeGreaterThan(0.04);
  expect(countBeyond(raw.z, 1.96) / R).toBeLessThan(0.06);
  expect(countBeyond(raw.t, 1.96) / R).toBeGreaterThan(0.105);
  expect(countBeyond(raw.t, 1.96) / R).toBeLessThan(0.14);
  expect(plain(idx('t'), states, env)).toContain('12,2%');
  expect(plain(idx('t'), states, env)).toContain('2,776');
  expect(plain(idx('f'), states, env)).toContain(`${pc(REF.fTwice)}`);
  expect(plain(idx('f'), states, env)).toContain('3,18');
  expect(plain(idx('chi2'), states, env)).toContain('0,42');
  expect(plain(idx('chi2'), states, env)).toContain('1,54');
});

it('krok 4: liczby ze wzorów (5, 10, 30, 100 sesji) i suwak zmienia stan', () => {
  const ref: Record<number, [string, string]> = { 5: ['2,776', '12,2%'], 10: ['2,262', '8,2%'], 30: ['2,045', '6,0%'], 100: ['1,984', '5,3%'] };
  for (const n of [5, 10, 30, 100]) {
    const { states, env } = runSteps(lesson, DEFAULT, { sesje: n }, ANSWERS);
    const k = idx('swobody');
    expect(states[k + 1].n).toBe(n);
    const text = plain(k, states, env);
    expect(text).toContain(ref[n][0]);
    expect(text).toContain(ref[n][1]);
  }
  const { states, env } = runSteps(lesson, DEFAULT, { sesje: 5 }, ANSWERS);
  expect(plain(idx('swobody'), states, env)).toContain('√(4 / 2) = 1,41');
  const k2 = runSteps(lesson, DEFAULT, { skladniki: 4 }, ANSWERS);
  expect(plain(idx('chi2'), k2.states, k2.env)).toContain('√(2 × 4) = 2,83');
  expect(k2.states[idx('chi2') + 1].k).toBe(4);
}, 30_000);

it('klucze zadań: t = 2,37, pomyłki, predykcja, manipulacja, dopasowanie', () => {
  const z1 = task('3.16-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(0.9 / (1.2 / Math.sqrt(10)), 9);
  expect(z1.answer).toBeCloseTo(2.3717, 4);
  for (const ok of ['2,37', '2.37', '2,372']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
  for (const bad of ['0,75', '7,5', '0,24', '2,5']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
  expect(gradeTask(z1, '0,75').details.join(' ')).toContain('pierwiastek');
  for (const m of z1.mistakes ?? []) expect(Math.abs(m.value - z1.answer)).toBeGreaterThan(z1.tolerance + (m.tolerance ?? 0));

  const z2 = task('3.16-z2') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  const state = (z2.demo as Demo<unknown>).init(env);
  // 10 sesji: 2 × pole t(9) za 1,96 = 0,0816 (scipy) → 82 z 1 000
  expect(z2.reveal(82, state, env).verdict).toBe('trafione');
  for (const g of [65, 100]) expect(z2.reveal(g, state, env).verdict).toBe('trafione');
  for (const g of [50, 0, 122, 125, 200]) expect(z2.reveal(g, state, env).verdict).toBe('daleko');
  for (const g of [60, 105]) expect(z2.reveal(g, state, env).verdict).toBe('blisko');
  expect(z2.reveal(82, state, env).truthText).toContain('82 z 1');
  expect(z2.reveal(122, state, env).comment).toContain('5 sesji');
  expect(z2.prompt).toContain('10 sesji');

  const z3 = task('3.16-z3') as ManipulationTask;
  const demo = z3.demo as Demo<{ n: number }>;
  const at = (n: number) => z3.check(demo.init(makeEnv(DEFAULT, { sesje: n })), makeEnv(DEFAULT, { sesje: n }));
  expect(at(20).ok).toBe(true);
  expect(richToPlain(at(20).status)).toContain('2,093');
  expect(at(19).ok).toBe(false);
  expect(richToPlain(at(19).status)).toContain('2,101');
  for (const n of [21, 50, 100]) {
    expect(at(n).ok).toBe(false);
    expect(richToPlain(at(n).status)).toContain('da się mniejszą');
  }
  for (const n of [3, 5, 10]) expect(at(n).ok).toBe(false);

  const z4 = task('3.16-z4') as MethodTask;
  const key = Object.fromEntries(z4.scenarios.map((s) => [s.id, s.correct]));
  expect(key).toEqual({ s1: 'normalny', s2: 't', s3: 'chi2', s4: 'f', s5: 'chi2' });
});

describe('piaskownica', () => {
  const run = (params: Record<string, number | string | boolean>) => {
    const env = makeEnv(DEFAULT, params);
    return { sim: sandbox.init(env), env };
  };
  it('ustawienia domyślne dają te same sesje i ten sam odsetek co krok z t', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const raw = rawStats(states[idx('t') + 1].x5, 5);
    const { sim } = run({});
    expect(sim.reps).toBe(10_000);
    expect(sim.values.length).toBe(raw.t.length);
    let c = 0;
    for (const v of sim.values) if (Math.abs(v) > 1.96) c++;
    expect(c).toBe(countBeyond(raw.t, 1.96));
  });
  it('odchylenie prawdziwe nie zmienia histogramu miary (z, t, chi-kwadrat, F)', () => {
    for (const miara of ['z', 't', 'chi2', 'f']) {
      const a = run({ miara, odchylenie: 0.5 }).sim.values;
      const b = run({ miara, odchylenie: 4 }).sim.values;
      for (let i = 0; i < 50; i++) expect(a[i]).toBeCloseTo(b[i], 6);
    }
  });
  it('rozkłady miar zgadzają się z teorią (n = 5, grupa B = 10)', () => {
    const z = run({ miara: 'z' }).sim.values;
    const t = run({ miara: 't' }).sim.values;
    const c = run({ miara: 'chi2' }).sim.values;
    const f = run({ miara: 'f' }).sim.values;
    const mean = (v: Float64Array): number => v.reduce((a, b) => a + b, 0) / v.length;
    const share = (v: Float64Array, lim: number, abs: boolean): number => v.filter((x) => (abs ? Math.abs(x) > lim : x > lim)).length / v.length;
    expect(Math.abs(mean(z))).toBeLessThan(0.05);
    expect(Math.abs(mean(c) - 4)).toBeLessThan(0.15);
    expect(Math.abs(share(z, 1.96, true) - 0.05)).toBeLessThan(0.012);
    expect(Math.abs(share(t, 2.7764, true) - 0.05)).toBeLessThan(0.012);
    expect(Math.abs(share(c, 9.4877, false) - 0.05)).toBeLessThan(0.012);
    expect(Math.abs(share(f, 3.6331, false) - 0.05)).toBeLessThan(0.012);
  });
  it('dane log-normalne: wyniki za granicą t głównie z dołu', () => {
    for (const sesje of [5, 10, 30]) {
      const { sim } = run({ miara: 't', dane: 'lognormalne', sesje });
      const lim = { 5: 2.7764, 10: 2.2622, 30: 2.0452 }[sesje]!;
      let below = 0, above = 0;
      for (const v of sim.values) {
        if (v < -lim) below++;
        else if (v > lim) above++;
      }
      expect(below, `sesje ${sesje}`).toBeGreaterThan(3 * above);
      expect(below / sim.reps).toBeGreaterThan(0.07);
    }
  });
  it('skrajne ustawienia: przycięcie liczby powtórzeń jest opisane w odczycie, czas init < 400 ms', () => {
    const t0 = performance.now();
    const { sim, env } = run({ miara: 'f', sesje: 100, sesjeB: 100, powtorzenia: 50_000 });
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(400);
    expect(sim.reps).toBeLessThan(50_000);
    const readouts = sandbox.readouts!(sim, env).map((r) => `${r.label}: ${r.text}`).join('\n');
    expect(readouts).toContain(`suwak: ${fmtInt(50_000)}`);
    const t1 = performance.now();
    run({ miara: 'z', sesje: 100, powtorzenia: 50_000 });
    expect(performance.now() - t1).toBeLessThan(400);
    for (const miara of ['z', 'chi2', 't', 'f']) for (const sesje of [2, 3]) {
      const r = run({ miara, sesje, sesjeB: 2 });
      expect(sandbox.readouts!(r.sim, r.env).length).toBeGreaterThan(3);
    }
  });
  it('podpisy w kadrze: wszystkie miary i skrajne liczby sesji', () => {
    for (const miara of ['z', 'chi2', 't', 'f']) {
      for (const sesje of [2, 5, 100]) {
        const { sim, env } = run({ miara, sesje, sesjeB: sesje === 5 ? 10 : sesje });
        expect(labelProblems(sandbox.view(sim, env), AREA.piaskownica.W, AREA.piaskownica.H, `${miara}/${sesje}`)).toEqual([]);
      }
    }
  });
});

describe('pułapki', () => {
  const share = (demo: Demo<any>, params: Record<string, number | string | boolean>, from: number, to: number): { all: number; below: number; above: number } => {
    let all = 0, below = 0, above = 0, reps = 0;
    for (let seed = from; seed <= to; seed++) {
      const s = demo.init(makeEnv(seed, params)) as { sim: { values: Float64Array; reps: number }; rows?: number };
      const limit = params.limit as number;
      for (const v of s.sim.values) {
        if (Math.abs(v) > limit) all++;
        if (v < -limit) below++;
        else if (v > limit) above++;
      }
      reps += s.sim.reps;
    }
    return { all: all / reps, below: below / reps, above: above / reps };
  };
  it('pułapka 1: 12,3% przy 10 sesjach i 9,0% przy 30 (log-normalne), 5% przy danych normalnych; z dołu', () => {
    const d = traps[0].demo as Demo<any>;
    const a = share(d, { lognormalne: true, sesje: TRAP1.n, limit: 2.262157 }, 1, 12);
    expect(Math.abs(a.all - TRAP1.lognormalAlarm)).toBeLessThan(0.005);
    expect(a.below).toBeGreaterThan(20 * a.above);
    const b = share(d, { lognormalne: true, sesje: TRAP1.nBig, limit: 2.045230 }, 1, 12);
    expect(Math.abs(b.all - TRAP1.lognormalAlarmBig)).toBeLessThan(0.006);
    expect(b.below).toBeGreaterThan(10 * b.above);
    const c = share(d, { lognormalne: false, sesje: TRAP1.n, limit: 2.262157 }, 1, 12);
    expect(Math.abs(c.all - 0.05)).toBeLessThan(0.005);
  });
  it('pułapka 2: 9,0% przy wpisanych 400 i 5% przy 8; wzór w odczycie', () => {
    const d = traps[1].demo as Demo<any>;
    const lim400 = 1.965927, lim8 = 2.364624;
    expect(Math.abs(share(d, { liczebnosc: 400, limit: lim400 }, 1, 12).all - 0.09)).toBeLessThan(0.005);
    expect(Math.abs(share(d, { liczebnosc: 8, limit: lim8 }, 1, 12).all - 0.05)).toBeLessThan(0.005);
    const env = makeEnv(DEFAULT, { liczebnosc: 400 });
    const text = d.readouts!(d.init(env), env).map((r: { text: string }) => r.text).join(' | ');
    expect(text).toContain('1,966');
    expect(text).toContain('2,365');
    expect(text).toContain('9,0%');
    const lowEnv = makeEnv(DEFAULT, { liczebnosc: 8 });
    expect(d.readouts!(d.init(lowEnv), lowEnv).map((r: { text: string }) => r.text).join(' | ')).toContain('5,0%');
    expect(TRAP2.rows).toBe(400);
  });
  it('podpisy w kadrze pokazów pułapek przy każdym położeniu przełączników', () => {
    for (const [i, trap] of traps.entries()) {
      const d = trap.demo as Demo<unknown>;
      for (const v of demoVariants(d)) {
        const env = makeEnv(DEFAULT, v.params);
        expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${i + 1}/${v.label}`)).toEqual([]);
      }
    }
  });
});

it('podpisy w kadrze: kroki (3 ziarna z suwakami) i sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of [{}, { skladniki: 1, sesje: 3 }, { skladniki: 30, sesje: 100 }] as Array<Record<string, number>>) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${JSON.stringify(params)}/${i}`)).toEqual([]));
    }
  }
  for (const id of ['3.16-z2', '3.16-z3']) {
    const t = task(id) as PredictTask | ManipulationTask;
    const d = t.demo as Demo<unknown>;
    for (const v of demoVariants(d)) {
      const env = makeEnv(DEFAULT, v.params);
      expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, `${id}/${v.label}`)).toEqual([]);
    }
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    step.animate.frame(states[k], states[k + 1], 0.5, env);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
    // pojedyncza klatka w fazie wolnych powtórzeń (t = 0,25), jak w sicie
    const t1 = performance.now();
    for (let i = 0; i < 5; i++) step.animate.frame(states[k], states[k + 1], 0.25, env);
    expect((performance.now() - t1) / 5).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik, wszystkie nowe hasła mają wpis', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const tr of lesson.traps) texts.push(tr.claim as string, tr.body as string);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['rozkład chi-kwadrat', 'rozkład t', 'rozkład F']) expect(findTerm(id)?.lessons, id).toContain('3.16');
});

it('poprawki recenzji: teksty kroków, nawiasy we wzorach, ściąga z kodem z kropką', async () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const chi = plain(idx('chi2'), states, env);
  expect(chi).toContain('Zostają 4 stopnie swobody');
  const t = plain(idx('t'), states, env);
  expect(t).toContain('podzielony przez prawdziwą wariancję to chi-kwadrat o 4 stopniach swobody');
  expect(t).toContain('(przez (liczba sesji − 1))');
  const all = lesson.steps.flatMap((_, k) => formulasAt(k, states, env)).map((f) => [f.result.label, ...f.expr.map((e) => (typeof e === 'string' ? e : e.label))].join(' ')).join('\n');
  expect(all).not.toMatch(/(^|[^(])stopnie swobody( grupy „po”)? − 2/);
  expect(all).not.toMatch(/(^|[^(])średnia − norma/);
  const { sheet } = await import('../../src/lessons/3.16/sheet');
  const code = [...sheet.python, ...sheet.sql].map((c) => c.code).join('\n');
  expect(code).not.toMatch(/\d,\d/);
  expect(code).toContain('rng.normal(12.5, 1.5');
  expect(sheet.python[1].note).toContain('0,124 i 0,05.');
  expect(sheet.python[0].note).toContain('30 sesji granica 2,045 i szansa 0,06');
});
