import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_W4, type State } from '../../src/lessons/14.19/lesson';
import { SEGMENT, WEEK1, WEEK1_TRUTH, WEEK4, WEEK4_TRUTH, evenMixTruth, analyze, fitCurve, week4Verdict, weekStat } from '../../src/lessons/14.19/model';
import { daysOf, widthShown } from '../../src/lessons/14.19/scene';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_W4]: 1.5 };
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, seed = DEFAULT, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};
const r2 = (x: number): number => Math.round(x * 100) / 100;

it('przeliczenie inną drogą: średnie tygodni z dziennych efektów (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const a = states[1].a;
    const mean = (r: readonly [number, number]): number => { let t = 0, n = 0; for (let d = r[0]; d <= r[1]; d++) { t += r2(a.exposure[d].effect); n++; } return t / n; };
    expect(formulasAt(idx('tydzien'), states, env)[0].result.value).toBeCloseTo(mean(WEEK1), 9);
    expect(formulasAt(idx('predykcja'), states, env)[0].result.value).toBeCloseTo(mean(WEEK4), 9);
    expect(whatAt('tydzien', seed)).toContain(`Efekt tygodnia 1 = `);
  }
});

it('przeliczenie inną drogą: dopasowanie krzywej to ważona prosta MNK na siatce półokresów (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('krzywa') + 1], pts = s.a.exposure.slice(0, 14), fit = s.fit!;
    let best = { sse: Infinity, lr: NaN, h: NaN };
    for (let h = 0.5; h <= 20; h += 0.5) {
      let sw = 0, sx = 0, sy = 0;
      pts.forEach((p) => { const w = 1 / (p.se * p.se), x = 0.5 ** (pts.indexOf(p) / h); sw += w; sx += w * x; sy += w * p.effect; });
      const mx = sx / sw, my = sy / sw;
      let sxx = 0, sxy = 0;
      pts.forEach((p, d) => { const w = 1 / (p.se * p.se), x = 0.5 ** (d / h); sxx += w * (x - mx) ** 2; sxy += w * (x - mx) * (p.effect - my); });
      const nov = sxy / sxx, lr = my - nov * mx;
      let sse = 0;
      pts.forEach((p, d) => { const w = 1 / (p.se * p.se); sse += w * (p.effect - lr - nov * 0.5 ** (d / h)) ** 2; });
      if (sse < best.sse) best = { sse, lr, h };
    }
    expect(fit.longRun).toBeCloseTo(best.lr, 6);
    expect(fit.halfLife).toBe(best.h);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, skrajne suwaki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    for (const params of (seed <= 10 ? [{}] : [{ days: 7 }, { days: 35, truth: true }]) as Array<Record<string, number | boolean>>) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(10);
    }
  }
});

it('twierdzenia o losowaniu prawdziwe przy każdym ziarnie 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS), s = states[idx('wstrzymana') + 1];
    const w1 = weekStat(s.a.exposure, WEEK1), w4 = weekStat(s.a.exposure, WEEK4), cal4 = weekStat(s.a.calendar, WEEK4);
    expect(w4.values.length, `ziarno ${seed}: dni tygodnia 4`).toBe(7);
    expect(cal4.mean, `ziarno ${seed}: kalendarz wyżej niż ekspozycja`).toBeGreaterThan(w4.mean);
    expect(w4.mean / w1.mean, `ziarno ${seed}: część z tygodnia 1`).toBeLessThan(0.7);
    expect(w4.mean, `ziarno ${seed}`).toBeGreaterThan(0);
    for (const f of [s.fit!, s.fit14!]) { expect(Number.isFinite(f.lower) && Number.isFinite(f.upper)).toBe(true); expect(f.lower).toBeLessThan(f.longRun); expect(f.upper).toBeGreaterThan(f.longRun); }
    expect(Number.isFinite(s.a.hold.effect) && s.a.hold.lower < s.a.hold.upper, `ziarno ${seed}: grupa wstrzymana`).toBe(true);
    expect(s.a.exposure[WEEK1[0]].n).toBeGreaterThan(5000);
  }
});

it('predykcja: nazwane pomyłki (efekt tygodnia 1, zero) nigdy nie są „blisko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const p = lesson.steps[idx('predykcja')].predict as PredictTask;
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('predykcja') + 1], w1 = weekStat(st.a.exposure, WEEK1).mean;
    for (const g of [0, Math.round(w1 * 10) / 10, Math.round(WEEK1_TRUTH * 10) / 10]) expect(p.reveal(g, st, env).verdict, `ziarno ${seed}, odpowiedź ${g}`).toBe('daleko');
    expect(p.reveal(Math.round(WEEK4_TRUTH * 10) / 10, st, env).verdict).toBe('trafione');
  }
  expect(week4Verdict(0.8, 3.7)).toBe('blisko');
  expect(week4Verdict(2.9, 3.7)).toBe('daleko');
});

it('przebieg domyślny: kryteria ziarna', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), s = states[idx('wstrzymana') + 1];
  const w1 = weekStat(s.a.exposure, WEEK1).mean, w4 = weekStat(s.a.exposure, WEEK4).mean, cal4 = weekStat(s.a.calendar, WEEK4).mean, f = s.fit14!, h = s.a.hold;
  expect(Math.abs(w1 - WEEK1_TRUTH)).toBeLessThan(0.2);
  expect(Math.abs(w4 - WEEK4_TRUTH)).toBeLessThan(0.3);
  expect(cal4 - w4).toBeGreaterThan(1);
  expect(f.lower).toBeLessThan(SEGMENT.sustained); expect(f.upper).toBeGreaterThan(SEGMENT.sustained);
  expect(f.halfLife).toBeGreaterThanOrEqual(2); expect(f.halfLife).toBeLessThanOrEqual(4);
  expect(h.lower).toBeGreaterThan(0); expect(h.lower).toBeLessThan(SEGMENT.sustained); expect(h.upper).toBeGreaterThan(SEGMENT.sustained);
  expect(widthShown(s.fit14!.lower, s.fit14!.upper)).toBeLessThan(widthShown(h.lower, h.upper));
});

it('liczby ze specyfikacji: prawda w segmencie bazowym', () => {
  expect(WEEK1_TRUTH).toBeCloseTo(3.72028, 4);
  expect(WEEK4_TRUTH).toBeCloseTo(1.51735, 4);
  expect(evenMixTruth(SEGMENT, 28)).toBeCloseTo(2.1914, 4);
  expect(lesson.title).toContain('+3,7 minuty');
  expect(whatAt('os')).toContain('15 − 12 = 3');
});

it('krok 4: suwak „Dni ekspozycji w dopasowaniu” zmienia dopasowanie, a przykład rachunku się zgadza', () => {
  const a = runSteps(lesson, DEFAULT, { days: 7 }, ANSWERS), b = runSteps(lesson, DEFAULT, { days: 21 }, ANSWERS), k = idx('krzywa') + 1;
  expect(a.states[k].fit!.days).toBe(7);
  expect(b.states[k].fit!.days).toBe(21);
  expect(widthShown(a.states[k].fit!.lower, a.states[k].fit!.upper)).toBeGreaterThan(widthShown(b.states[k].fit!.lower, b.states[k].fit!.upper));
  expect(a.states[k + 1].fit14!.days).toBe(14);
  const text = whatAt('krzywa');
  expect(text).toContain('0,5 do potęgi 2,40');
  expect(text).toContain('z całego, 36-dniowego testu');
  expect(text).toContain(`w dniu ekspozycji 13 to ${fmtInt(a.states[k].a.exposure[13].n)}`);
  expect(lesson.params.find((p) => p.id === 'days')!.label).toBe('Dni ekspozycji w dopasowaniu');
});

it('teksty: potęga słownie, wielkie litery po kropce, półokres „tyle samo”, nowe hasło (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const kinds = new Set<string>();
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const texts = lesson.steps.map((st, k) => richToPlain(resolveText(st.what, states[k + 1], env)) + ' ' + richToPlain(resolveText(st.why, states[k + 1], env)));
    for (const t of texts) { expect(t).not.toContain('^'); expect(t).not.toMatch(/(min|zmianą|miesiąc|\d,\d\d)\. [a-ząćęłńóśźż]/); }
    const f = states[idx('odpowiedz') + 1].fit14!, t = texts[idx('odpowiedz')];
    if (daysOf(f.halfLife) === daysOf(SEGMENT.half)) { expect(t).toContain('(tyle samo co naprawdę)'); kinds.add('ten sam'); }
    else { expect(t).toContain(`(naprawdę co ${daysOf(SEGMENT.half)})`); kinds.add('inny'); }
  }
  expect(kinds.size).toBe(2);
  expect(findTerm('efekt oswajania się')?.definition).toContain('przyzwyczaić');
});

it('klucze zadań: odpowiedzi, zaokrąglenia i pomyłki', () => {
  const z1 = task('14.19-z1') as NumericTask;
  expect(z1.answer).toBe(25);
  for (const ok of ['25%', '25', '25,0', '24,5']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
  for (const bad of ['0', '50', '75', '8', '2']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
  expect(gradeTask(z1, '0').details.map((d) => richToPlain(d)).join(' ')).toContain('część stała');
  const z2 = task('14.19-z2') as ChoiceTask;
  expect(z2.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['b']);
  const z4 = task('14.19-z4') as FindErrorTask;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
  expect(z4.hints[1]).not.toContain('s4');
});

it('zadanie 3: szerokość przedziału zależy od długości testu (ziarno domyślne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const z3 = task('14.19-z3') as ManipulationTask, demo = z3.demo as Demo<any>;
  const run = (length: number) => { const env = makeEnv(DEFAULT, { length }); return z3.check(demo.init(env), env); };
  expect(run(7).ok).toBe(false);
  expect(run(14).ok).toBe(false);
  for (const n of [25, 28, 40, 50, 60]) expect(run(n).ok, `długość ${n}`).toBe(true);   // podpowiedź 3: „od mniej więcej 25 dni”
  expect(run(21).ok).toBe(false);
  const env = makeEnv(DEFAULT, { length: 28 }), s = SEGMENT, a = analyze(env, { ...s, length: 28 }), f = fitCurve(env, { ...s, length: 28 }, a, 28);
  expect(richToPlain(z3.check(demo.init(env), env).status)).toContain(`${widthShown(f.lower, f.upper)}`.replace('.', ','));
});

it('piaskownica: odczyty, przełączniki i obietnice z tekstu', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const sb = lesson.sandbox, base = { sustained: 1.5, novelty: 4, half: 3, length: 28, newShare: 10, holdShare: 5, kalendarz: false, fit: true, truth: false, lift: false };
  const read = (over: object) => { const env = makeEnv(DEFAULT, { ...base, ...over }); return { d: sb.init(env), env }; };
  const d0 = read({}), out = sb.readouts!(d0.d, d0.env);
  expect(out.map((o) => o.label)).toContain('dopasowany efekt trwały');
  expect(out.some((o) => o.label === 'uwaga')).toBe(false);
  expect(sb.readouts!(read({ lift: true }).d, read({ lift: true }).env).some((o) => o.label === 'uwaga')).toBe(true);
  // „Dodatek nowości = 0: efekt tygodnia 1 zbliża się do trwałego”; „test tygodniowy: przedział bardzo szeroki”
  for (const seed of [DEFAULT, 2]) {
    const env = makeEnv(seed, { ...base, novelty: 0 }), d = sb.init(env), w1 = weekStat(d.a.exposure, WEEK1).mean;
    expect(Math.abs(w1 - d.a.truthLongRun), `ziarno ${seed}`).toBeLessThan(0.6);
    const env7 = makeEnv(seed, { ...base, length: 7 }), d7 = sb.init(env7), env28 = makeEnv(seed, base), d28 = sb.init(env28);
    expect(widthShown(d7.fit.lower, d7.fit.upper), `ziarno ${seed}`).toBeGreaterThan(widthShown(d28.fit.lower, d28.fit.upper));
  }
});

it('pułapki: liczby w treści i zachowanie pokazów', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const [t1, t2] = lesson.traps;
  expect(richToPlain(t1.claim)).toContain('ponad 2 minuty');
  expect(richToPlain(t2.body)).toContain('Efekt oswajania się (primacy effect)');
  expect(richToPlain(t1.body)).toContain('2,19 zamiast 1,52');
  for (const seed of [DEFAULT, 2, 12345]) {
    const env = makeEnv(seed, { kalendarz: true }), d = t1.demo!.init(env);
    expect(weekStat(d.a.calendar, WEEK4).mean, `ziarno ${seed}`).toBeGreaterThan(weekStat(d.a.exposure, WEEK4).mean + 0.5);
    expect(weekStat(d.a.calendar, WEEK4).mean).toBeGreaterThan(evenMixTruth(SEGMENT, 28) - 0.2);
    expect(weekStat(d.a.calendar, WEEK4).mean, `ziarno ${seed}: myśl „ponad 2 minuty” zgodna z pokazem`).toBeGreaterThan(2);
  }
  for (const seed of [DEFAULT, 2, 12345]) {
    const env = makeEnv(seed, { novelty: -3 }), d = t2.demo!.init(env);
    expect(r2(d.a.truth[0])).toBe(-1.5);
    expect(Math.abs(d.a.truth[28] - 1.5)).toBeLessThan(0.01);
    const calc = (day: number): number => d.line.intercept + d.line.slope * day;
    expect(calc(28), `ziarno ${seed}: prosta z pierwszych dni ucieka ponad prawdę`).toBeGreaterThan(d.a.truth[28] + 1);
    expect(d.a.truth[27]).toBeGreaterThan(d.a.truth[0]);
  }
});

it('podpisy w kadrze: kroki (3 ziarna i skrajne suwaki), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const params of [{ days: 7, truth: true }, { days: 35, truth: true }]) runSteps(lesson, DEFAULT, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)).toEqual([]));
  const base = { sustained: 1.5, novelty: 4, half: 3, length: 28, newShare: 10, holdShare: 5, kalendarz: false, fit: true, truth: true, lift: false };
  for (const over of [{}, { length: 7 }, { length: 60 }, { kalendarz: true }, { novelty: -4, sustained: -2 }, { novelty: 8, sustained: 4, half: 14 }]) {
    const env = makeEnv(DEFAULT, { ...base, ...over });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
  }
  for (const [i, trap] of lesson.traps.entries()) {
    for (const params of (i === 0 ? [{ kalendarz: false }, { kalendarz: true }] : [{ novelty: -4 }, { novelty: -3 }, { novelty: 8 }]) as Array<Record<string, number | boolean>>) {
      const env = makeEnv(DEFAULT, params);
      expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${i + 1} ${JSON.stringify(params)}`)).toEqual([]);
    }
  }
  const z1 = (task('14.19-z1') as NumericTask).demo!, z3d = (task('14.19-z3') as ManipulationTask).demo as Demo<any>;
  const e1 = makeEnv(DEFAULT, {});
  expect(labelProblems(z1.view(z1.init(e1), e1) as SceneSpec, AREA.zadania.W, AREA.zadania.H, 'z1')).toEqual([]);
  for (const length of [7, 14, 60]) { const env = makeEnv(DEFAULT, { length }); expect(labelProblems(z3d.view(z3d.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 ${length}`)).toEqual([]); }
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
  expect(lesson.steps.some((s) => s.animate)).toBe(true);
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

describe('teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    const z2 = task('14.19-z2') as ChoiceTask;
    for (const o of z2.options) texts.push(o.text, o.why);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
  it('terminy wprowadzane w krokach nie padają wcześniej', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const plain = (k: number): string => richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)) + richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    for (let k = 0; k < idx('krzywa'); k++) for (const w of ['efekt trwały', 'półokres']) expect(plain(k).toLowerCase(), `krok ${k + 1}: ${w}`).not.toContain(w);
    expect(richToPlain(resolveText(lesson.question, states[0], env)).toLowerCase()).not.toContain('dzień ekspozycji');
    for (const k of [0]) expect(plain(k).toLowerCase()).not.toContain('dzień ekspozycji');
  });
});
