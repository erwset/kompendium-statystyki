import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, Demo, LiveFormula, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { interruptedTimeSeries, itsPlaceboDates } from '../../src/stats/causal';
import lesson, { PREDICT_BUILD, PREDICT_TRAIT, type State } from '../../src/lessons/11.14/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_BUILD]: -0.4, [PREDICT_TRAIT]: '60' };
const SEEDS = [DEFAULT, 2, 12345];
const VARIANTS: Params[] = [{}, { sterowniki: true, kontr: true }];
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => {
  for (const t of lesson.tasks) {
    if (t.id === id) return t;
    if (t.kind === 'studium') { const s = t.stages.find((x) => x.id === id); if (s) return s; }
  }
  throw new Error(id);
};
const plainAt = (id: string, seed: number, params: Params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};
const arena = [
  20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7, 20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
  19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2, 18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0,
];

describe('liczby z biblioteki i z Pythona', () => {
  it('wynik główny, fałszywa data i siatka okien liczone inną drogą', () => {
    const lib = interruptedTimeSeries(arena, 35, { seasonPeriod: 7 }), r = lib.residualLag1, se = lib.levelChange.standardError * Math.sqrt((1 + r) / (1 - r));
    const t1 = plainAt('wniosek', DEFAULT);
    expect(lib.levelChange.estimate).toBeCloseTo(-1.2015, 4);
    expect(se).toBeCloseTo(0.2985, 4);
    expect(t1).toContain('skok −1,20 ms w dniu 35 (95%: od −1,80 do −0,60, błąd z poprawką 0,30 ms)');
    const pl = itsPlaceboDates(arena, 35, { seasonPeriod: 7 });
    expect(pl.dates.length).toBe(26);
    expect(pl.pValue).toBeCloseTo(1 / 27, 12);
    const t2 = plainAt('falszywa-data', DEFAULT);
    expect(t2).toContain('w każdym z 26 dni od 5 do 30');
    expect(t2).toContain('takich dat jest 0. Wartość p wynosi 0,037, karta przechodzi.');
    const t5 = plainAt('okno', DEFAULT);   // numpy (scratchpad c.py): −1,12 … −1,40, tylko 14 / 7 z zerem; naiwne −1,41 / −1,45 / −1,67
    expect(t5).toContain('Skoki leżą od −1,12 do −1,40 ms, karta przechodzi. Tylko jeden przedział obejmuje zero (14 / 7 dni)');
    expect(t5).toContain('−1,41 / −1,45 / −1,67 ms');
  });
  it('ukryta cecha i dawka (scipy): 0,60 ms, 20 i 60 punktów, 0,07 ms, nachylenie −1,19 [−1,30; −1,07]', () => {
    const t6 = plainAt('cecha', DEFAULT);
    expect(t6).toContain('1,20 − 2,01 × 0,30 = 0,60 ms');
    expect(t6).toContain('0,60 / 3 = 0,20, czyli 20 punktów procentowych');
    expect(t6).toContain('potrzebowałaby 60 punktów');
    expect(t6).toContain('6,6 × 0,01 = 0,07 ms');
    const t7 = plainAt('dawka', DEFAULT, { kontr: true });
    expect(t7).toContain('nachylenie −1,19 ms na 100% wdrożenia (przedział od −1,30 do −1,07), a przy 0% wdrożenia −0,01 ms');
    expect(t7).toContain('Nachylenie −0,11 (przedział od −0,37 do +0,16), a przy 0% aż −0,90 ms');
  });
  it('szeregi placebo: skok z biblioteki (3 ziarna) zgadza się z tekstem kroku', () => {
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const k = idx('hol'), f = formulasAt(k, states, env)[0];
      const h = f.expr.find((t) => typeof t !== 'string' && t.label === 'skok Holu') as { value: number };
      expect(Math.abs(h.value)).toBeLessThan(2);
      expect(f.result.value).toBeCloseTo(Math.round((-1.2 - h.value) * 100) / 100, 9);
    }
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, oba światy)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) for (const params of VARIANTS) {
    const { states, env } = runSteps(lesson, seed, params, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

it('teksty zależne od losowania mają warianty (ziarna 1–40)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let failMetrics = 0, holPassDrivers = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const m = plainAt('metryki', seed), h = plainAt('hol', seed, { sterowniki: true }), end = plainAt('teczka', seed);
    if (m.includes('karta zawodzi')) failMetrics++;
    if (h.includes('karta przechodzi')) holPassDrivers++;
    expect(m.includes('karta przechodzi') !== m.includes('karta zawodzi')).toBe(true);
    expect(end.includes('przetrwał') !== end.includes('W tym losowaniu zawiodło')).toBe(true);
  }
  expect(failMetrics).toBeGreaterThan(0);          // wariant „zawodzi” naprawdę występuje
  expect(holPassDrivers).toBeLessThan(40);
});

it('przebieg domyślny: metryki i Hol przechodzą, ze sterownikami Hol zawodzi, efekt ≈ −0,4', () => {
  expect(plainAt('metryki', DEFAULT)).toContain('karta przechodzi');
  expect(plainAt('hol', DEFAULT)).toContain('karta przechodzi');
  const h = plainAt('hol', DEFAULT, { sterowniki: true });
  expect(h).toContain('karta zawodzi');
  expect(h).toMatch(/= −0,3\d ms w tym losowaniu \(prawda: −0,40 ms\)/);
  expect(plainAt('teczka', DEFAULT)).toContain('przetrwał próby obalenia na pięciu frontach');
});

it('predykcje: nazwane pomyłki zawsze „daleko”', () => {
  const pb = lesson.steps[idx('hol')].predict as PredictTask, pt = lesson.steps[idx('cecha')].predict as PredictTask;
  const env = makeEnv(DEFAULT, {});
  expect(pb.reveal(-0.4, {}, env).verdict).toBe('trafione');
  expect(pb.reveal(-1.2, {}, env).verdict).toBe('daleko');
  expect(pb.reveal(-0.55, {}, env).verdict).toBe('blisko');
  expect(pt.reveal('60', {}, env).verdict).toBe('trafione');
  expect(pt.reveal('20', {}, env).verdict).toBe('daleko');
  const z3 = task('11.14-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const e = makeEnv(seed, {}), st = z3.demo!.init(e);
    expect(z3.reveal(0, st, e).verdict, `ziarno ${seed}`).toBe('daleko');
    expect(z3.reveal(0.4, st, e).verdict, `ziarno ${seed}`).not.toBe('daleko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z2 = task('11.14-z2') as NumericTask, z4 = task('11.14-z4') as NumericTask, z1c = task('11.14-z1c') as NumericTask;
  expect(z2.answer).toBe(25);
  expect(gradeTask(z2, '25%').correct).toBe(true);
  expect(gradeTask(z2, '45').correct).toBe(false);
  expect(z4.answer).toBe(-1.5);
  expect(gradeTask(z4, '-1,5').correct).toBe(true);
  expect(gradeTask(z4, '-0,9').correct).toBe(false);
  expect(z1c.answer).toBe(-1.3);
  expect(gradeTask(z1c, '−1,3 min').correct).toBe(true);
  expect(gradeTask(z1c, '-2,7').correct).toBe(false);
  expect((lesson.tasks[0] as CaseStudyTask).stages.length).toBe(3);
});

const demoViews = (demo: Demo<unknown>, paramsList: Array<Record<string, unknown>>, seed = DEFAULT): SceneSpec[] =>
  paramsList.map((p) => { const env = makeEnv(seed, p as never); return demo.view(demo.init(env), env); });
const finish = (demo: Demo<unknown>, env: ReturnType<typeof makeEnv>): unknown => {
  const it = demo.actions![0].run(demo.init(env), env);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
};

it('podpisy w kadrze: kroki, piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) for (const params of VARIANTS) {
    runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  }
  const sb = lesson.sandbox as Demo<unknown>;
  const variants = ['data', 'ladowanie', 'sesje', 'hol', 'okno'].flatMap((karta) => [
    { karta }, { karta, sterowniki: true, pomiar: true, kampania: true, efekt: 0, sila: 5, nierownowaga: 40, prog: 1.5 }, { karta, efekt: -2, prog: 3 },
  ]);
  for (const seed of [DEFAULT, 2]) demoViews(sb, variants, seed).forEach((v, i) => expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${i}`)).toEqual([]));
  const env = makeEnv(DEFAULT, {});
  expect(labelProblems(sb.view(finish(sb, env), env), AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica po akcji')).toEqual([]);
  for (const t of lesson.traps) {
    const d = t.demo as Demo<unknown>;
    const ps = d.params.length ? [{}, { [d.params[0].id]: true }] : [{}];
    demoViews(d, ps).forEach((v, i) => expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${i}`)).toEqual([]));
    if (d.actions) expect(labelProblems(d.view(finish(d, env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} po akcji`)).toEqual([]);
  }
  const z3 = task('11.14-z3') as PredictTask;
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
});

it('pułapki: cecha nie zmienia kart, 100 światów liczy się szybko, 3 z 10 metryk przechodzi', () => {
  const [t1, t2, t3] = lesson.traps.map((t) => t.demo as Demo<any>);
  const env0 = makeEnv(DEFAULT, {}), env1 = makeEnv(DEFAULT, { cecha: true });
  const a = t1.init(env0), b = t1.init(env1);
  expect(b.s.ch.pass).toEqual(a.s.ch.pass);
  expect(Object.values(a.s.ch.pass).every(Boolean)).toBe(true);
  expect(b.s.ch.main.level).toBeCloseTo(a.s.ch.main.level, 9);
  expect(b.s.cfg.effect).toBeCloseTo(-0.45, 9);
  const t0 = performance.now(), done = finish(t2, env0) as { tally: { done: number; any: number } };
  expect(performance.now() - t0).toBeLessThan(2000);
  expect(done.tally.done).toBe(100);
  expect(done.tally.any).toBeGreaterThan(10);
  const r3 = t3.readouts!(t3.init(env0), env0);
  expect(r3[0].text).toBe('3 z 10');
});

it('animacje: ciągłość (lekcja bez własnych animacji)', () => {
  expect(lesson.steps.some((s) => s.animate)).toBe(false);
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const texts: string[] = [];
  for (const params of VARIANTS) {
    const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS);
    texts.push(resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]));
  }
  const all = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
  for (const t of lesson.tasks.flatMap(all)) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.flatMap((o) => [o.text, o.why]));
    if (t.kind === 'studium') texts.push(t.intro);
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints, s.predict.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: granice z liczbą miejsc skoku i werdykt z pokazanych liczb, odmiana „błędy”, zadanie 3 z danymi', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const num = (s: string): number => Number(s.replace('−', '-').replace('+', '').replace(',', '.'));
  for (let seed = 1; seed <= 40; seed++) {
    const m = plainAt('metryki', seed);
    const g = m.match(/ładowanie ([+−]?\d+,\d{2}) s przy granicy (\d+,\d{2}) s, sesje ([+−]?\d+,\d) sesji dziennie przy granicy (\d+,\d)\. /);
    expect(g, m).not.toBeNull();
    const ok = Math.abs(num(g![1])) <= num(g![2]) && Math.abs(num(g![3])) <= num(g![4]);
    expect(m.includes('karta przechodzi'), m).toBe(ok);
  }
  for (const k of [1.5, 2, 2.5, 3]) {
    const env = makeEnv(DEFAULT, { ...Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])), prog: k });
    const text = JSON.stringify(lesson.sandbox.view(lesson.sandbox.init(env), env));
    expect(text).not.toMatch(/\b[23] błędu\b/);
    if (Number.isInteger(k)) expect(text).toContain(`(próg ${k} błędy)`);
  }
  const z3 = task('11.14-z3') as PredictTask;
  expect(richToPlain(z3.prompt)).toContain('dłuższy o 0,4 s');
  for (const t of [z3.prompt, ...z3.hints]) expect(richToPlain(t)).not.toMatch(/scen|kropk/i);
  expect(richToPlain((task('11.14-z2') as NumericTask).explanation)).toContain('−0,9 + 2 × 0,2 = −0,5 ms');
});

it('poprawki merytoryczne: kryterium fałszywej daty zgodne z regułą p ≤ 0,05 i z pułapką', () => {
  const t = plainAt('falszywa-data', DEFAULT);
  expect(t).toContain('choć jedna fałszywa data ze skokiem');
  expect(t).toContain('p = (1 + 1) / (1 + 26) = 0,074, więcej niż 0,05');
  expect(t).not.toMatch(/wiele fałszywych dat/);
  const z1b = JSON.stringify(task('11.14-z1b'));
  expect(z1b).not.toMatch(/wiele (udawanych )?dat/);
  expect(z1b).toContain('choć jedna data ze skokiem');
});
