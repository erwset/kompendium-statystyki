import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';
import { discreteFrechet, dynamicTimeWarping } from '../../src/stats/spatial';
import lesson, { PREDICT_MOST, session, tortuosityLuck, type State } from '../../src/lessons/12.5/lesson';
import { ANCHOR, ANCHOR_R21, ANCHOR_STOP_TRUE, ANCHOR_T_ALIGNED, ANCHOR_WHOLE, MANY, measures, resampled, showcaseWindow } from '../../src/lessons/12.5/model';import { TRAP_N } from '../../src/lessons/12.5/traps';
import {
  generateTrajectory, sampleEveryInterval, trackMeanSpeed, trackPathLength, trackStopTime, trackTimeInZones, trackTortuosity, vecDistance,
} from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_MOST]: 'kretosc' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const traj = (seed: number) => generateTrajectory({ dt: 4 }, new Rng(seed, 0));
const r1 = (x: number): number => Math.round(x * 10) / 10;

it('przeliczenie inną drogą (3 ziarna): droga, prędkość, postój, krętość z funkcji świata', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const t = traj(seed), a = sampleEveryInterval(t, { interval: 0.2 }), b = sampleEveryInterval(t, { interval: 1 });
    let la = 0; for (let i = 1; i < a.positions.length; i++) la += vecDistance(a.positions[i - 1], a.positions[i]);
    const f1 = formulasAt(idx('probki'), states, env)[0];
    expect(f1.result.value).toBeCloseTo(r1(la) - r1(trackPathLength(b)), 9);
    const f2 = formulasAt(idx('predkosc'), states, env);
    expect(f2[1].result.value).toBeCloseTo(r1(trackMeanSpeed(b) * 600) / 600, 9);
    const f4 = formulasAt(idx('postoj'), states, env);
    expect(f4[0].result.value).toBeCloseTo(trackStopTime(a, 0.2), 6);
    expect(f4[1].result.value).toBeCloseTo(trackStopTime(b, 0.2), 6);
    const s = session(seed);
    expect(measures(s.A).T).toBeCloseTo(trackTortuosity(a, 10), 9);
    expect(measures(s.B).T).toBeCloseTo(trackTortuosity(b, 10), 9);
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
    expect(found).toBeGreaterThan(5);
  }
});

it('po przepróbkowaniu do 1 s oba zapisy dają te same miary (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = session(seed), r = measures(s.Ar), b = measures(s.B);
    expect(r1(r.L), `ziarno ${seed}`).toBe(r1(b.L));
    expect(r.S, `ziarno ${seed}`).toBeCloseTo(b.S, 9);
    expect(r.T, `ziarno ${seed}`).toBeCloseTo(b.T, 6);
    const ta = trackTimeInZones(s.A).seconds.arena, tb = trackTimeInZones(s.B).seconds.arena;
    expect(Math.abs(ta - tb), `ziarno ${seed}: czas w Arenie`).toBeLessThan(3);
  }
});

it('pułapka 1: zapis 1 s zagęszczony do 0,2 s ma tę samą drogę i postój (ziarna 1–10)', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = session(seed), d = resampled(s.B, 0.2);
    expect(trackPathLength(d)).toBeCloseTo(trackPathLength(s.B), 6);
    expect(trackStopTime(d, 0.2)).toBeCloseTo(trackStopTime(s.B, 0.2), 6);
  }
});

it('predykcja kroku 3: krętość trafiona, pozostałe daleko; z3: nazwane pomyłki daleko (ziarna 1–20)', () => {
  const p = lesson.steps[idx('kretosc')].predict as PredictTask, z3 = task('12.5-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(p.reveal('kretosc', states[idx('kretosc') + 1], env).verdict).toBe('trafione');
    for (const w of ['droga', 'predkosc', 'arena']) expect(p.reveal(w, states[idx('kretosc') + 1], env).verdict).toBe('daleko');
    const e = makeEnv(seed, {}), st = z3.demo!.init(e);
    for (const g of [50, 100]) expect(z3.reveal(g, st, e).verdict).toBe('daleko');
  }
});

it('klucze odpowiedzi', () => {
  const z2 = task('12.5-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(10 / Math.sqrt(52), 12);
  expect(gradeTask(z2, '1,39').correct).toBe(true);
  for (const w of ['1,67', '0,72', '1']) expect(gradeTask(z2, w).correct).toBe(false);
  const z1 = task('12.5-z1') as ChoiceTask;
  expect(z1.options.filter((o) => o.correct).map((o) => o.id).sort()).toEqual(['arena', 'przem', 'wizyty']);
  const A = [[0, 0], [1, 0], [2, 0], [3, 0]], B = [[0, 1], [1, 1], [2, 2], [3, 1]];
  expect(discreteFrechet(A, B)).toBe(2);
  expect(dynamicTimeWarping(A, B)).toEqual({ distance: 5, pathLength: 4, meanDistance: 1.25 });
});

it('przebieg domyślny: wszystkie różnice w kierunku średnich, krętość traci więcej niż droga', () => {
  const s = session(DEFAULT), t = measures(s.T05), a = measures(s.A), b = measures(s.B);
  expect(t.L).toBeGreaterThan(a.L); expect(a.L).toBeGreaterThan(b.L);
  expect(t.T).toBeGreaterThan(a.T); expect(a.T).toBeGreaterThan(b.T);
  expect(t.S).toBeGreaterThan(a.S); expect(a.S).toBeGreaterThan(b.S);
  expect(b.T / a.T).toBeLessThan(b.L / a.L);
  expect(trackTimeInZones(s.A).seconds.arena).toBeGreaterThan(60);
});

describe('kotwice z 200 sesji', () => {
  it('średnie miar, postoje, krętość całej sesji, iloraz 2 s / 1 s', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const steps = [0.05, 0.2, 1, 2, 4];
    const acc = steps.map(() => ({ L: 0, V: 0, T: 0, S: 0, A: 0, D: 0 }));
    let stop = 0, aligned = 0; const whole: number[] = [], r21: number[] = [];
    for (let seed = 1; seed <= MANY; seed++) {
      const t = traj(seed); stop += t.truth.stopTime / MANY;
      const L: number[] = [];
      steps.forEach((h, k) => {
        const s = sampleEveryInterval(t, { interval: h }); L.push(trackPathLength(s));
        acc[k].L += L[k] / MANY; acc[k].V += trackMeanSpeed(s) / MANY; acc[k].T += trackTortuosity(s, 10) / MANY; acc[k].S += trackStopTime(s, 0.2) / MANY;
        acc[k].A += trackTimeInZones(s).seconds.arena / MANY; acc[k].D += vecDistance(s.positions[0], s.positions[s.positions.length - 1]) / MANY;
        if (h === 0.2) {
          whole.push(trackTortuosity(s));
          // okna kończą się na próbce k·10 + 9 s, jak w zapisie co 1 s
          const keep = Array.from(s.times, (tt, i) => (tt % 10 <= 9 + 1e-6 ? i : -1)).filter((i) => i >= 0);
          aligned += trackTortuosity({ ...s, times: Float64Array.from(keep.map((i) => s.times[i])), positions: keep.map((i) => s.positions[i]), zones: keep.map((i) => s.zones[i]) }, 10) / MANY;
        }
      });
      r21.push(L[3] / L[2]);
    }
    steps.forEach((h, k) => {
      const a = ANCHOR[h];
      expect(Math.abs(acc[k].L - a.L), `${h}: L`).toBeLessThan(0.051);
      expect(Math.abs(acc[k].V - a.V), `${h}: V`).toBeLessThan(0.00051);
      expect(Math.abs(acc[k].T - a.T), `${h}: T`).toBeLessThan(0.00051);
      expect(Math.abs(acc[k].S - a.S), `${h}: S`).toBeLessThan(0.051);
      expect(Math.abs(acc[k].A - a.A), `${h}: A`).toBeLessThan(0.051);
      expect(Math.abs(acc[k].D - a.D), `${h}: D`).toBeLessThan(0.0051);
    });
    expect(Math.abs(stop - ANCHOR_STOP_TRUE)).toBeLessThan(0.051);
    expect(Math.abs(aligned - ANCHOR_T_ALIGNED)).toBeLessThan(0.00051);
    const q = (xs: number[], p: number): number => { const s = [...xs].sort((x, y) => x - y), h = (s.length - 1) * p, lo = Math.floor(h); return s[lo] + (h - lo) * ((s[lo + 1] ?? s[lo]) - s[lo]); };
    expect(Math.abs(q(whole, 0.05) - ANCHOR_WHOLE.p5)).toBeLessThan(0.051);
    expect(Math.abs(q(whole, 0.5) - ANCHOR_WHOLE.median)).toBeLessThan(0.051);
    expect(Math.abs(q(whole, 0.95) - ANCHOR_WHOLE.p95)).toBeLessThan(0.051);
    expect(Math.abs(r21.reduce((x, y) => x + y, 0) / MANY - ANCHOR_R21.mean)).toBeLessThan(0.00051);
    expect(Math.abs(q(r21, 0.05) - ANCHOR_R21.p5)).toBeLessThan(0.00051);
    expect(Math.abs(q(r21, 0.95) - ANCHOR_R21.p95)).toBeLessThan(0.00051);
  });
});

it('krok 3: granica okna i przemieszczenie ze stanu, spadek przy wspólnym końcu okna (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const why = richToPlain(resolveText(lesson.steps[idx('kretosc')].why, states[idx('kretosc') + 1], env));
    const w = showcaseWindow(session(seed).traj), end = (w.k + 1) * 10;
    expect(why).toContain(`na próbce ${String(end - 1)} s, a z zapisu co 0,2 s na ${String(end - 0.2).replace('.', ',')} s`);
    expect(why).toContain(`(${(Math.round(w.a.straight * 100) / 100).toFixed(2).replace('.', ',')} m → ${(Math.round(w.b.straight * 100) / 100).toFixed(2).replace('.', ',')} m)`);
    expect(why).toContain('straciłaby ok. 9%');
    expect(why).not.toMatch(/prawie nie zależy/);
  }
  expect(lesson.question).not.toMatch(/%/); // predykcja kroku 3 nie ma odpowiedzi w pytaniu lekcji
});

it('komentarz predykcji: krętość wzrosła / straciła nie więcej / więcej niż droga', () => {
  expect(tortuosityLuck({ T: 4, L: 600 }, { T: 4.5, L: 550 })).toContain('krętość wzrosła');
  expect(tortuosityLuck({ T: 4, L: 600 }, { T: 3.9, L: 550 })).toContain('nie więcej niż droga');
  expect(tortuosityLuck({ T: 4, L: 600 }, { T: 3, L: 550 })).not.toContain('Akurat');
});

it('piaskownica: uwaga przy krętości B > A, krętość 1 przy dwóch próbkach w oknie, tytuł tabeli', () => {
  const sb = lesson.sandbox, labels = (p: Params) => { const env = makeEnv(DEFAULT, p); return sb.readouts!(sb.init(env), env).map((r) => r.text).join(' | '); };
  expect(labels({ szansa: 0 })).toContain('krętość B wyższa niż A');
  expect(labels({})).not.toContain('krętość B wyższa niż A');
  expect(labels({ krokB: 8 })).toContain('jego krętość zawsze wynosi 1');
  const env = makeEnv(DEFAULT, { okno: 2 }), st = sb.init(env) as { mB: { T: number } };
  expect(st.mB.T).toBeCloseTo(1, 9);
});

it('czas w Arenie: wiersz „co 1 s” w kroku 5 = wiersz „B, co 1 s” po akcji „200 sesji”', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const t5 = views[idx('tabela') + 1].overlays!.find((o) => o.id === 'kroki') as { rows: Array<{ header: string; cells: Array<{ text: string }> }> };
  const row5 = t5.rows.find((r) => r.header === 'co 1 s')!.cells.map((c) => c.text);
  const sb = lesson.sandbox, env = makeEnv(DEFAULT, {});
  const gen = sb.actions![0].run(sb.init(env), env);
  let r = gen.next(); while (!r.done) r = gen.next();
  const tab = sb.view(r.value, env).overlays!.find((o) => o.id === 'wiele') as { title: string; rows: Array<{ header: string; cells: Array<{ text: string }> }> };
  expect(tab.title).toBe('Średnie z 200 sesji');
  expect(tab.rows.find((x) => x.header === 'B, co 1 s')!.cells.map((c) => c.text)).toEqual(row5);
});

it('czas: setup, piaskownica, pokazy pułapek, scena zadania < 300 ms', () => {
  const t0 = performance.now(); lesson.setup(makeEnv(4242, {})); expect(performance.now() - t0).toBeLessThan(300);
  const t1 = performance.now(); const env = makeEnv(4243, { krokA: 0.05, krokB: 8, wspolny: '0.5' }); lesson.sandbox.view(lesson.sandbox.init(env), env); expect(performance.now() - t1).toBeLessThan(300);
  const t2 = performance.now(); const e2 = makeEnv(DEFAULT, {}); lesson.traps[1].demo!.init(e2); expect(performance.now() - t2, `${TRAP_N} sesji`).toBeLessThan(300);
});

it('podpisy w kadrze: kroki (3 ziarna, oba widoki), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const zgory of [false, true]) runSteps(lesson, seed, { zgory }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${zgory}/${i}`)).toEqual([]));
  for (const p of [{}, { zgory: true }, { wspolny: '1' }] as Params[]) { const env = makeEnv(DEFAULT, p); expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]); }
  lesson.traps.forEach((t) => {
    for (const p of [{}, { gestszy: false }, { po: true }] as Params[]) { const env = makeEnv(DEFAULT, p); expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]); }
  });
  for (const t of lesson.tasks) {
    const demo = (t as { demo?: PredictTask['demo'] }).demo;
    if (demo) { const env = makeEnv(DEFAULT, {}); expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]); }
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
    expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
