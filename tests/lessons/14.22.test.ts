import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtFixed, fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, Env, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_NAIVE, PREDICT_SUM, rootChain, type State } from '../../src/lessons/14.22/lesson';
import { sandboxReadouts } from '../../src/lessons/14.22/sandbox';
import { BAND_RATIO, BAND_RATIO_SQRT, SAT, analyze } from '../../src/lessons/14.22/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_NAIVE]: 1650, [PREDICT_SUM]: 'pierwiastek' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: Env): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const allTasks = (): Task[] => lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t]));
const task = (id: string): Task => allTasks().find((t) => t.id === id)!;
const whatAt = (id: string, seed = DEFAULT, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};
const RHYTHM = [1, 1, 1, 1, 1.2, 1.6, 1.5];
/** Szereg bez szumu ze specyfikacji (suma mnożników serwerów = 6). */
const expectedDaily = Array.from({ length: 140 }, (_, d) => 6 * (400 + 1.2 * d) * RHYTHM[d % 7]);

it('przeliczenie inną drogą: prosta, pas i mnożniki z surowych dni (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[states.length - 1], a = s.f.a;
    const ys: number[] = [];
    for (let w = 0; w < 20; w++) { let t = 0; for (let d = 0; d < 7; d++) t += s.total[w * 7 + d]; ys.push(t); }
    let my = 0; for (const y of ys) my += y / 20;
    let sxy = 0, sxx = 0; ys.forEach((y, w) => { sxy += (w - 9.5) * (y - my); sxx += (w - 9.5) ** 2; });
    const b = sxy / sxx, a0 = my - b * 9.5;
    let rss = 0; ys.forEach((y, w) => { rss += (y - a0 - b * w) ** 2; });
    expect(sxx).toBe(665);
    expect(a.slopeR).toBeCloseTo(Math.round(b * 10) / 10, 9);
    expect(a.levelR).toBe(Math.round(a0));
    expect(a.sdR).toBe(Math.round(Math.sqrt(rss / 18)));
    expect(a.t).toBe(2.1);
    // niedobór naiwnej = prognoza ostatniego tygodnia − suma tygodnia 19
    expect(formulasAt(idx('naiwna'), states, env)[0].result.value).toBe(a.fc[3] - ys[19]);
    // mnożnik soboty: średnia z (sobota / średnia dnia jej tygodnia)
    let m = 0; for (let w = 0; w < 20; w++) m += s.total[w * 7 + 5] / (ys[w] / 7) / 20;
    expect(a.mult[5]).toBeCloseTo(Math.round(m * 1000) / 1000, 9);
    // pas sumy serwerów = pierwiastek z sumy kwadratów pasów
    const h = s.f.srv.half;
    expect(s.f.srv.halfOfSum).toBe(Math.round(Math.sqrt(h.reduce((x, y) => x + y * y, 0))));
  }
});

it('kotwice ze specyfikacji (szereg bez szumu)', () => {
  const a = analyze(expectedDaily);
  expect(a.levelR).toBe(20120);
  expect(a.slopeR).toBeCloseTo(418.3, 9);
  // prognozy z pokazanych współczynników 20 120 + 418,3 × tydzień
  [28486, 28905, 29323, 29741].forEach((v, i) => expect(Math.abs(a.fc[i] - v)).toBeLessThanOrEqual(1));
  // mnożniki z danych zawierają trend wewnątrz tygodnia, więc odbiegają od rytm × 7 / 8,3 o mniej niż 0,01
  [0.843, 0.843, 0.843, 0.843, 1.012, 1.349, 1.265].forEach((m, i) => expect(Math.abs(a.mult[i] - m)).toBeLessThan(0.01));
  expect(a.mult).toEqual([0.836, 0.838, 0.841, 0.843, 1.014, 1.355, 1.273]);
  // sobota tygodnia 20: prawda 5 510 (spec: 5 490 z mnożnika teoretycznego), błąd < 0,5%
  expect(a.sat).toBe(5514);
  expect(Math.abs(a.sat - 5510) / 5510).toBeLessThan(0.005);
  expect(Math.abs(a.short[3] - 1673)).toBeLessThan(1.5);
  // pas dla odchylenia 160: ±371 / ±387
  const root = (w: number): number => Math.round(Math.sqrt(1 + 1 / 20 + (w - 9.5) ** 2 / 665) * 1000) / 1000;   // jak na ekranie: 3 miejsca
  expect(Math.round(2.1 * 160 * root(20))).toBe(371);
  expect(Math.round(2.1 * 160 * root(23))).toBe(387);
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
});

it('twierdzenia na wielu ziarnach (1–20): pas sumy < suma pasów, pas rośnie z horyzontem, naiwna zaniża coraz bardziej', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[states.length - 1], a = s.f.a;
    expect(s.f.srv.halfOfSum, `${seed}`).toBeLessThan(s.f.srv.sumOfHalves);
    for (let i = 1; i < 4; i++) {
      expect(a.half[i], `${seed}`).toBeGreaterThanOrEqual(a.half[i - 1]);
      expect(a.short[i], `${seed}`).toBeGreaterThan(a.short[i - 1]);
    }
    for (let w = 0; w < 20; w++) {   // krok 1: „dwa najwyższe dni każdego tygodnia to sobota i niedziela”
      const wk = s.total.slice(w * 7, w * 7 + 7);
      expect(Math.min(wk[5], wk[6]), `${seed}/${w}`).toBeGreaterThan(Math.max(...wk.slice(0, 5)));
    }
    expect(a.half[0]).toBeGreaterThan(Math.round(a.t * a.sdR));
    expect(a.sumHalf).toBeLessThan(a.half.reduce((x, y) => x + y, 0));
    expect(a.mult[5]).toBeGreaterThan(a.mult[4]);
    expect(a.mult[6]).toBeGreaterThan(a.mult[4]);
    expect(Math.abs(s.f.hwRel), `${seed}`).toBeLessThan(0.05);
  }
});

it('przebieg domyślny: odchylenie reszt typowe, Holt–Winters blisko, kotwice z tolerancją', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[states.length - 1], a = s.f.a;
  expect(a.sdR).toBeGreaterThanOrEqual(120);
  expect(a.sdR).toBeLessThanOrEqual(200);
  expect(Math.abs(s.f.hwRel)).toBeLessThan(0.01);
  expect(Math.abs(a.slopeR - 418.3)).toBeLessThan(60);
  expect(Math.abs(a.sumFc - 116456) / 116456).toBeLessThan(0.06);
  expect(s.f.srv.sumOfHalves / s.f.srv.halfOfSum).toBeGreaterThan(1.8);
});

it('typowe pomyłki predykcji naiwnej nigdy nie są „blisko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('naiwna')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('naiwna')], a = st.f.a, truth = a.short[3];
    expect(p.reveal(Math.round(truth / 50) * 50, st, env).verdict).toBe('trafione');
    for (const g of [0, Math.round(a.slopeR / 50) * 50]) expect(p.reveal(g, st, env).verdict, `${seed}: ${g}`).toBe('daleko');
  }
  const ps = lesson.steps[idx('serwery')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(ps.reveal('pierwiastek', states[idx('serwery')], env).verdict).toBe('trafione');
  expect(ps.reveal('suma', states[idx('serwery')], env).verdict).toBe('daleko');
});

it('teksty kroków: liczby ze stanu, z jednostką', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const a = states[states.length - 1].f.a;
  expect(whatAt('trend')).toContain(`= ${fmtInt(a.fc[0])}, dalej`);
  expect(whatAt('pas')).toContain(`= ${fmtInt(a.half[3])}.`);
  expect(whatAt('dni')).toContain(`= ${fmtInt(a.sat)}.`);
  expect(whatAt('odpowiedz')).toContain(`= ${fmtInt(a.sumFc)} sesji`);
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1a = task('14.22-z1a') as NumericTask, z1b = task('14.22-z1b') as NumericTask, z2 = task('14.22-z2') as NumericTask;
  expect(z1a.answer).toBe(29323);
  expect(gradeTask(z1a, '29 323').correct).toBe(true);
  expect(gradeTask(z1a, '28487').correct).toBe(false);
  expect(z1b.answer).toBe(381);
  expect(gradeTask(z1b, '381 sesji').correct).toBe(true);
  for (const w of ['336', '371']) expect(gradeTask(z1b, w).correct).toBe(false);
  expect(z2.answer).toBe(5299);
  expect(gradeTask(z2, '5300').correct).toBe(true);
  for (const w of ['4189', '37094', '6283']) expect(gradeTask(z2, w).correct).toBe(false);
  const z3 = task('14.22-z3') as ChoiceTask;
  expect(z3.options.find((o) => o.correct)!.text).toBe('±392');
  const z4 = task('14.22-z4') as NumericTask;
  // historia = 6 OSTATNICH tygodni (14–19): 2,78 × 1,892 = 5,25 wobec 2,10 × 1,151 = 2,42 → 2,17 raza
  expect(z4.kind).toBe('liczbowe');
  expect(BAND_RATIO).toBe(2.17);
  expect(gradeTask(z4, '2,17').correct).toBe(true);
  expect(gradeTask(z4, '2,2').correct).toBe(true);
  const g = gradeTask(z4, fmtFixed(BAND_RATIO_SQRT, 2));
  expect(g.correct).toBe(false);
  expect(g.details.join(' ')).toContain('pierwiastek z (20 / 6)');
  // scena widoczna od razu: odczyt mnożnika przy obu położeniach suwaka daje stosunek z klucza
  const mult = (n: number): number => { const env = makeEnv(DEFAULT, { tygodnie: n }); return z4.demo!.readouts!(z4.demo!.init(env), env)[0].value!; };
  expect(Math.abs(Number(fmtFixed(mult(6), 2).replace(',', '.')) / Number(fmtFixed(mult(20), 2).replace(',', '.')) - BAND_RATIO)).toBeLessThan(0.01);
});

const flatDemos = (): Array<{ where: string; demo: Demo<unknown> }> => [
  ...lesson.traps.filter((t) => t.demo).map((t) => ({ where: `pułapka ${t.id}`, demo: t.demo as Demo<unknown> })),
  ...allTasks().filter((t) => 'demo' in t && t.demo).map((t) => ({ where: `zadanie ${t.id}`, demo: (t as { demo: Demo<unknown> }).demo })),
];
const variants = (demo: Demo<unknown>): Array<Record<string, string | number | boolean>> => {
  const out: Array<Record<string, string | number | boolean>> = [{}];
  for (const p of demo.params) {
    if (p.kind === 'choice') for (const o of p.options!) out.push({ [p.id]: o.value });
    else if (p.kind === 'toggle') out.push({ [p.id]: true }, { [p.id]: false });
    else out.push({ [p.id]: p.min! }, { [p.id]: p.max! });
  }
  return out;
};

describe('podpisy w kadrze', () => {
  it('kroki (3 ziarna, z przełącznikami)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) for (const params of [{}, { naiwna: false, hw: true }] as Array<Record<string, boolean>>) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    }
  });
  it('piaskownica na skrajach i po odsłonięciu', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const params of variants(lesson.sandbox as Demo<unknown>)) {
      const env = makeEnv(DEFAULT, params);
      let s = lesson.sandbox.init(env);
      expect(labelProblems(lesson.sandbox.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
      const gen = lesson.sandbox.actions![0].run(s, env);
      for (let r = gen.next(); ; r = gen.next()) { s = r.value; if (r.done) break; }
      expect(labelProblems(lesson.sandbox.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, `odsłonięte ${JSON.stringify(params)}`)).toEqual([]);
    }
  });
  it('pułapki i sceny zadań', () => {
    for (const { where, demo } of flatDemos()) for (const params of variants(demo)) {
      const env = makeEnv(DEFAULT, params);
      const area = where.startsWith('pułapka') ? AREA.pulapki : AREA.zadania;
      const spec: SceneSpec = demo.view(demo.init(env), env);
      expect(labelProblems(spec, area.W, area.H, `${where} ${JSON.stringify(params)}`)).toEqual([]);
    }
  });
});

it('piaskownica: ustawienia domyślne dają liczby kroków', () => {
  const env = makeEnv(DEFAULT, {});
  const s = lesson.sandbox.init(env), { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const a = states[states.length - 1].f.a;
  expect(s.a.fc).toEqual(a.fc);
  expect(s.a.half).toEqual(a.half);
  expect(s.srv!.halfOfSum).toBe(states[states.length - 1].f.srv.halfOfSum);
});

it('pułapka 1: pas sumy obejmuje prawdę rzadziej niż suma pasów (100 światów)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const demo = lesson.traps[0].demo as Demo<{ cov: { runs: number; inSum: number; inSumOfHalves: number } | null }>;
  const env = makeEnv(DEFAULT, {});
  const gen = demo.actions![0].run(demo.init(env), env);
  let s = demo.init(env);
  for (let r = gen.next(); ; r = gen.next()) { s = r.value; if (r.done) break; }
  expect(s.cov!.runs).toBe(100);
  expect(s.cov!.inSumOfHalves).toBeGreaterThanOrEqual(97);
  expect(s.cov!.inSum).toBeGreaterThanOrEqual(85);
  expect(s.cov!.inSum).toBeLessThanOrEqual(s.cov!.inSumOfHalves);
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
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of allTasks()) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
  }
  for (const t of lesson.traps) texts.push(t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

describe('poprawki po recenzji', () => {
  it('krok 4: pierwiastek pasu z pełnym podstawieniem (9,5 i 665 objaśnione)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, {});
    const st = lesson.steps[idx('pas')];
    const s = states[states.length - 1];
    const a = s.f.a;
    expect(rootChain(a, 0)).toBe('pierwiastek z (1 + 0,05 + 10,5² / 665) = pierwiastek z (1 + 0,05 + 0,166) = pierwiastek z 1,216 = 1,103');
    expect(rootChain(a, 3)).toBe('pierwiastek z (1 + 0,05 + 13,5² / 665) = pierwiastek z (1 + 0,05 + 0,274) = pierwiastek z 1,324 = 1,151');
    const what = resolveText(st.what, s, env);
    expect(what).toContain('665 = suma (tydzień − 9,5)²');
    const labels = st.formulas!(s, env).flatMap((f) => f.expr.filter((e) => typeof e !== 'string').map((e) => (e as { label: string }).label));
    expect(labels.join(' ')).not.toContain('odległość');
    expect(labels).toContain('pierwiastek z (1 + 1/20 + (tydzień − 9,5)² / 665)');
  });

  it('piaskownica: ujemne nachylenie bez „+ −”', () => {
    for (const trend of [0, undefined]) {
      const env = makeEnv(DEFAULT, trend === undefined ? {} : { trend });
      const r = sandboxReadouts(lesson.sandbox.init(env) as never).find((x) => x.label === 'równanie trendu')!;
      expect(r.text).not.toContain('+ −');
    }
  });

  it('pułapka 3: wariant mnożnikowy daje tę samą sobotę co krok 6 i jest bliżej prawdy', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, {});
    const sat = states[states.length - 1].f.a.sat;
    const trap = lesson.traps.find((t) => t.id === 'stala-roznica')!;
    const env = makeEnv(DEFAULT, { rytm: 'mnoznik' });
    const d = trap.demo!.init(env) as { fits: Record<string, { forecast: number[] }>; truthSat: number };
    expect(Math.round(d.fits.mnoznik.forecast[SAT])).toBe(sat);
    for (const seed of [1, 2, 3, 4, 5, 12345]) {
      const e = makeEnv(seed, {});
      const x = trap.demo!.init(e) as typeof d;
      expect(Math.abs(x.fits.mnoznik.forecast[SAT] - x.truthSat), `ziarno ${seed}`).toBeLessThan(Math.abs(x.fits.roznica.forecast[SAT] - x.truthSat));
    }
  });
});
