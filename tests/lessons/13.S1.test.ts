import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ITS, PREDICT_SPURIOUS, type State } from '../../src/lessons/13.S1/lesson';
import { BASE_CONFIG, analyze, covers, dayNoiseSe, drawWorld, itsJudge, methodsAgree, truthOf } from '../../src/lessons/13.S1/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SPURIOUS]: 'tak', [PREDICT_ITS]: -0.8 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('13.S1-z1') as CaseStudyTask).stages.find((t) => t.id === id)!;
const SB = [0.25, 0.45, 0.3];

/** Przeliczenie z surowego stanu: średnie ważone liczbą sesji, średnie klas, luka Arena − Hol. */
function recompute(s: State) {
  const w = s.world, t0 = w.t0, n = w.days;
  const wmean = (z: typeof w.arena, a: number, b: number): number => {
    let num = 0, den = 0;
    for (let t = a; t < b; t++) for (let k = 0; k < 3; k++) { num += z.n[t][k] * z.m[t][k]; den += z.n[t][k]; }
    return num / den;
  };
  const cls = (z: typeof w.arena, k: number): number => { let x = 0; for (let t = t0; t < n; t++) x += z.m[t][k]; return x / (n - t0); };
  let gb = 0, ga = 0;
  for (let t = 0; t < n; t++) {
    let g = 0;
    for (let k = 0; k < 3; k++) g += SB[k] * (w.arena.m[t][k] - w.hol.m[t][k]);
    if (t < t0) gb += g / t0; else ga += g / (n - t0);
  }
  return { naive: wmean(w.arena, t0, n) - wmean(w.arena, 0, t0), std: SB.reduce((acc, v, k) => acc + v * cls(w.arena, k), 0), did: ga - gb };
}

it('kotwice bez losowania (wartości oczekiwane ze specyfikacji)', () => {
  const t = truthOf(BASE_CONFIG);
  expect(t.compA).toBeCloseTo(-0.9, 9); expect(t.trendA).toBeCloseTo(-0.56, 9); expect(t.naiveA).toBeCloseTo(-2.26, 9);
  expect(t.adjA).toBeCloseTo(-1.36, 9); expect(t.compH).toBeCloseTo(-0.45, 9); expect(t.naiveH).toBeCloseTo(-1.01, 9);
  expect(t.adjH).toBeCloseTo(-0.56, 9); expect(t.didAdj).toBeCloseTo(-0.8, 9); expect(t.didRaw).toBeCloseTo(-1.25, 9);
});

it('uczciwy błąd różnicy: szum dni (scipy/numpy: 0,1496 ms), rozrzut naiwnej różnicy w 300 światach zgodny z nim, nie z błędem na sesjach', () => {
  expect(dayNoiseSe(28)).toBeCloseTo(0.149617, 5);
  const xs: number[] = [], honest: number[] = [], naive: number[] = [];
  for (let seed = 1; seed <= 300; seed++) {
    const a = analyze(drawWorld(makeEnv(seed, {})));
    xs.push(a.naive); honest.push(a.honestSe); naive.push(a.se);
  }
  const m = xs.reduce((s, v) => s + v, 0) / xs.length, sdv = Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / (xs.length - 1));
  const mh = honest.reduce((s, v) => s + v, 0) / honest.length, mn = naive.reduce((s, v) => s + v, 0) / naive.length;
  expect(sdv / mh).toBeGreaterThan(0.8); expect(sdv / mh).toBeLessThan(1.25);
  expect(sdv / mn).toBeGreaterThan(2);
});

it('krok „naiwnie”: zastrzeżenie o niezależności sesji, uczciwa odległość daleko od zera (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const a = analyze(states[idx('naiwnie') + 1].world);
    expect(a.honestZ).toBeGreaterThanOrEqual(5);
    expect(a.honestSe / a.se).toBeGreaterThan(2); expect(a.honestSe / a.se).toBeLessThan(4);
    const what = richToPlain(resolveText(lesson.steps[idx('naiwnie')].what, states[idx('naiwnie') + 1], env));
    expect(what).toContain('traktuje wszystkie sesje jak niezależne');
  }
  expect(lesson.steps[idx('naiwnie')].why as string).toContain('szum dnia zmniejsza dopiero liczba dni');
});

it('przeliczenie inną drogą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const r = recompute(states[idx('naiwnie') + 1]);
    expect(Math.abs(formulasAt(idx('naiwnie'), states, env)[0].result.value - r.naive)).toBeLessThan(0.011);
    expect(Math.abs(formulasAt(idx('sklad'), states, env)[0].result.value - r.std)).toBeLessThan(0.011);
    expect(Math.abs(formulasAt(idx('hol'), states, env)[0].result.value - r.did)).toBeLessThan(0.021);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f).replace(/[()]/g, ''), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
});

it('twierdzenia losowe na wielu ziarnach: naiwnie ok. −2,26, różnica w różnicach ok. −0,8, Hol w składzie ok. trendu', () => {
  let did = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const nv = formulasAt(idx('naiwnie'), states, env)[0].result.value, d = formulasAt(idx('hol'), states, env)[0].result.value;
    expect(Math.abs(nv + 2.26)).toBeLessThan(0.6);        // ok. 4 rozrzuty między światami (0,16)
    expect(nv).toBeLessThan(d);                             // naiwnie zawsze bardziej ujemne
    if (Math.abs(d + 0.8) < 0.3) did++;                     // rozrzut 0,12
  }
  expect(did).toBeGreaterThanOrEqual(7);
});

it('typowe pomyłki nigdy nie są „blisko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('szereg')].predict as PredictTask, z3 = task('13.S1-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('szereg') + 1], adj = formulasAt(idx('sklad'), states, env)[1].result.value;
    expect(p.reveal(adj, st, env).verdict).toBe('daleko');
    const denv = makeEnv(seed, {});
    expect(z3.reveal(0, z3.demo!.init(denv), denv).verdict).toBe('daleko');
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const sp = lesson.steps[idx('naiwnie')].predict as PredictTask;
  expect(sp.reveal('tak', states[idx('hol') + 1], env).verdict).toBe('trafione');
  expect(sp.reveal('nie', states[idx('hol') + 1], env).verdict).toBe('daleko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const e2 = stage('13.S1-z1-e2') as NumericTask, e3 = stage('13.S1-z1-e3') as NumericTask, z2 = task('13.S1-z2') as NumericTask;
  expect(e2.answer).toBeCloseTo(-0.45, 9); expect(e3.answer).toBeCloseTo(-0.7, 9); expect(z2.answer).toBeCloseTo(18.65, 9);
  expect(gradeTask(e2, '−0,45 ms').correct).toBe(true); expect(gradeTask(e2, '-0,35').correct).toBe(false);
  expect(gradeTask(e3, '-0,7').correct).toBe(true); expect(gradeTask(e3, '-0,8').correct).toBe(false); expect(gradeTask(e3, '-1,05').correct).toBe(false);
  expect(gradeTask(z2, '18,65').correct).toBe(true); expect(gradeTask(z2, '17,75').correct).toBe(false); expect(gradeTask(z2, '18,93').correct).toBe(false);
  expect(gradeTask(stage('13.S1-z1-e1') as ChoiceTask, ['sklad', 'trend']).correct).toBe(true);
});

it('przebieg domyślny: naiwnie −2,26 ± 0,1; przerwany szereg w [−1,1; −0,5] z połową przedziału w [0,35; 0,55] i co najmniej 1,8 raza szerszy od różnicy w różnicach; różnica w różnicach w [−0,95; −0,65]; sprawdziany przechodzą', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const nv = formulasAt(idx('naiwnie'), states, env)[0].result.value;
  const its = formulasAt(idx('szereg'), states, env)[0].expr[0] as { value: number };
  const did = formulasAt(idx('hol'), states, env)[0].result.value;
  expect(Math.abs(nv + 2.26)).toBeLessThanOrEqual(0.1);
  expect(its.value).toBeGreaterThanOrEqual(-1.1); expect(its.value).toBeLessThanOrEqual(-0.5);
  expect(did).toBeGreaterThanOrEqual(-0.95); expect(did).toBeLessThanOrEqual(-0.65);
  const a = analyze(drawWorld(makeEnv(DEFAULT, {})));
  const half = (a.its.upper - a.its.lower) / 2;
  expect(half).toBeGreaterThanOrEqual(0.35); expect(half).toBeLessThanOrEqual(0.55);
  expect((a.its.upper - a.its.lower) / (a.didCI.upper - a.didCI.lower)).toBeGreaterThanOrEqual(1.8);
  expect(covers(a.parallel, 0)).toBe(true);
  expect(methodsAgree(a)).toBe(true);
  const end = richToPlain(resolveText(lesson.steps[idx('wniosek')].what, states[idx('wniosek') + 1], env));
  expect(end).toContain('„sugeruje”');
  expect(end).toContain('fałszywa data i metryka placebo bez efektu, obie metody zgodne');
  expect(end).toContain('w symulacji obejmuje prawdę rzadziej niż 95 razy na 100');
  expect(end).toContain('wynik dotyczy Areny i tych 8 tygodni');
  const checks = richToPlain(resolveText(lesson.steps[idx('sprawdziany')].what, states[idx('sprawdziany') + 1], env));
  expect(checks).toContain('metody są zgodne');
});

describe('sceny', () => {
  it('podpisy w kadrze: kroki (3 ziarna, oba widoki), piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) for (const surowo of [false, true])
      runSteps(lesson, seed, { surowo }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${surowo}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const extremes: Params[] = [{}, { efekt: -2, trend: -0.05, mocny: 0.5, tygodnie: 2 }, { efekt: 0.5, trend: 0.02, mocny: 0.3, trendArena: true, holPromo: true, surowo: true }];
    for (const p of extremes) {
      const env = makeEnv(DEFAULT, p);
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>, id = demo.params[0].id;
      for (const v of [false, true]) { const env = makeEnv(DEFAULT, { [id]: v }); expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${v}`)).toEqual([]); }
    }
    const z3 = (task('13.S1-z3') as PredictTask).demo!, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z3.view(z3.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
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

  it('akcja „100 światów”: pokrycie różnicy w różnicach wysokie, testu naiwnego zerowe', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox, env = makeEnv(DEFAULT, {});
    const gen = sb.actions![0].run(sb.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const c = (r.value as { cover: { done: number; naive: number; its: number; did: number } }).cover;
    expect(c.done).toBe(100);
    expect(c.naive).toBe(0);
    expect(c.did).toBeGreaterThan(75);
    expect(c.its).toBeLessThan(c.did + 10);
  });
});

it('predykcja etapu 4: trzy liczby zgodne z rachunkiem trafione, pomyłka z etapu 3 daleko, komentarz „blisko” zależny od strony (ziarna 1–20)', () => {
  const p = lesson.steps[idx('szereg')].predict as PredictTask, T = truthOf(BASE_CONFIG);
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('szereg') + 1], a = analyze(st.world);
    for (const g of [a.its.est, T.build, a.adjChange - T.trendA]) expect(p.reveal(g, st, env).verdict, `ziarno ${seed}, ${g}`).toBe('trafione');
    expect(p.reveal(a.adjChange, st, env).verdict).toBe('daleko');
    expect(itsJudge(a.adjChange, a).named).toBe(true);
    // „blisko” po stronie zbyt ujemnej mówi „za mało”, po stronie bliższej zera — „za dużo”
    const lo = Math.min(a.its.est, T.build, a.adjChange - T.trendA) - 0.25, hi = Math.max(a.its.est, T.build, a.adjChange - T.trendA) + 0.25;
    const rl = p.reveal(lo, st, env), rh = p.reveal(hi, st, env);
    if (rl.verdict === 'blisko') expect(String(rl.comment)).toContain('za mało');
    if (rh.verdict === 'blisko') expect(String(rh.comment)).toContain('za dużo');
  }
  // kotwica bez szumu: komentarz mówi o szumie
  const { states, env } = runSteps(lesson, 2, {}, ANSWERS);
  const a2 = analyze(states[idx('szereg') + 1].world);
  if (Math.abs(a2.its.est - T.build) > 0.3) expect(String(p.reveal(T.build, states[idx('szereg') + 1], env).comment)).toContain('tyle daje rachunek bez szumu');
});

it('sprawdzian „dwie metody”: oszacowanie każdej metody w przedziale drugiej (ziarna 1–30); niezgodność obniża szczebel', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('sprawdziany') + 1], a = analyze(s.world);
    const agree = covers(a.didCI, a.its.est) && covers(a.its, a.did);
    const checks = richToPlain(resolveText(lesson.steps[idx('sprawdziany')].what, s, env));
    expect(checks).toContain(agree ? 'wynik każdej metody leży w przedziale drugiej' : 'metody się rozjeżdżają');
    const end = richToPlain(resolveText(lesson.steps[idx('wniosek')].what, states[idx('wniosek') + 1], env));
    if (!agree) expect(end).toContain('„zgodne z”');
    // granica przedziału bliska zera nie wygląda jak „0,00”
    expect(checks).not.toMatch(/od −?0,00 do|do −?0,00 (ms|s)/);
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const ff = formulasAt(idx('sprawdziany'), states, env)[0];
  expect(ff.expr.filter((t) => typeof t !== 'string').every((t) => (t as { label: string }).label.startsWith('(luka'))).toBe(true);
  const std = formulasAt(idx('sklad'), states, env)[0];
  expect((std.expr[0] as { label: string }).label).toBe('udział słabego sprzętu przed');
  expect((std.expr[2] as { label: string }).label).toBe('średnia słabego sprzętu po');
  const why5 = richToPlain(resolveText(lesson.steps[idx('hol')].why, states[idx('hol') + 1], env));
  expect(why5).toContain('a nie pełne pokrycie');
  const why4 = richToPlain(resolveText(lesson.steps[idx('szereg')].why, states[idx('szereg') + 1], env));
  expect(why4).toContain('z innym zastępstwem świata bez zmiany');
  expect(why4).not.toContain('niezależny');
  const t1 = lesson.traps[0].demo!;
  const e1 = makeEnv(DEFAULT, {});
  expect(t1.readouts!(t1.init(e1), e1).find((r) => r.label === 'wartość p')!.text).toBe('< 0,000001');
  expect(lesson.sheet.english).toContainEqual({ pl: 'metryka placebo', en: 'placebo metric (placebo outcome)' });
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  const all = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
  for (const t of lesson.tasks.flatMap(all)) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
