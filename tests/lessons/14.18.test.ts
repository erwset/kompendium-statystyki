import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { hashBucket } from '../../src/stats/generators';
import lesson, { PREDICT_DECISION, PREDICT_N, type State } from '../../src/lessons/14.18/lesson';
import { CRASH, PEEK_SIMS, RESULT, SRM_BAD, SRM_OK } from '../../src/lessons/14.18/model';
import { Q5, pText, ppN, ppS } from '../../src/lessons/14.18/scene';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_N]: 8400, [PREDICT_DECISION]: 'jeszcze-nie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...t.stages] : [t])).find((t) => t.id === id)!;
const whatAt = (id: string, seed = DEFAULT, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};
const Z975 = 1.959963984540054, Z80 = 0.8416212335729143;
const nBy = (pa: number, d: number): number => ((Z975 + Z80) ** 2 * (pa * (1 - pa) + (pa + d) * (1 - pa - d))) / (d * d);

it('przeliczenie inną drogą: przydział przez skrót (3 ziarna), liczebność, przedział', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const first = states[idx('przydzial') + 1].firstId;
    let b = 0;
    for (let i = 0; i < 10000; i++) if (hashBucket(first + i, 100, 1418) < 50) b++;
    expect(whatAt('przydzial', seed)).toContain(`w B ${fmtInt(b)}`);
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const plan = formulasAt(idx('liczebnosc'), states, env);
  expect(plan[0].result.value).toBeCloseTo(nBy(0.3, 0.02), 6);
  expect(Math.ceil(plan[0].result.value)).toBe(8391);
  expect(plan[2].result.value).toBe(21);
  const ci = formulasAt(idx('analiza'), states, env);
  const pa = 2577 / 8590, pb = 2725 / 8410, se = Math.sqrt((pa * (1 - pa)) / 8590 + (pb * (1 - pb)) / 8410);
  expect(ci[0].result.value).toBeCloseTo((pb - pa) * 100, 9);
  expect(ci[1].result.text).toBe('1,0');
  expect(ci[2].result.text).toBe('3,8');
  expect(se * 100).toBeCloseTo(0.711, 3);
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20 i każdy efekt minimalny)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const runs: Array<[number, Record<string, unknown>]> = [];
  for (let seed = 1; seed <= 20; seed++) runs.push([seed, {}]);
  for (const mde of lesson.params[0].values!) runs.push([DEFAULT, { mde }]);
  runs.push([DEFAULT, { srm: true }]);
  for (const [seed, params] of runs) {
    const { states, env } = runSteps(lesson, seed, params as Record<string, number>, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${JSON.stringify(params)}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(10);
  }
  for (const t of lesson.tasks.flatMap((x) => (x.kind === 'studium' ? x.stages : [x]))) {
    for (const h of t.hints) expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
    if (t.kind === 'liczbowe') for (const s of t.solution) expectArithmetic(richToPlain(s), `${t.id}: rozwiązanie`);
  }
});

it('teksty kroków: liczby ze specyfikacji i przełączniki', () => {
  expect(whatAt('liczebnosc')).toContain('8 391 na grupę');
  expect(whatAt('liczebnosc')).toContain('analiza w dniu 14 + 7 = 21');
  expect(whatAt('liczebnosc', DEFAULT, { mde: 1 })).toContain('33 272 na grupę');
  expect(whatAt('proporcje')).toContain('p = 0,167');
  expect(whatAt('proporcje', DEFAULT, { srm: true })).toContain('p = 0,0004');
  expect(whatAt('proporcje', DEFAULT, { srm: true })).toContain('STOP');
  expect(whatAt('analiza')).toContain('od 1,0 do 3,8 punktu procentowego');
  expect(whatAt('decyzja')).toContain('status „niejasny”');
  expect(whatAt('decyzja')).toContain('jeszcze nie');
});
it('wynik istotny nie jest nazywany „pewnym” (kroki, predykcja)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = lesson.steps.flatMap((s, k) => [richToPlain(resolveText(s.what, states[k + 1], env)), richToPlain(resolveText(s.why, states[k + 1], env))]);
  const pd = lesson.steps.find((s) => s.predict?.id === PREDICT_DECISION)!.predict as PredictTask;
  const k = lesson.steps.indexOf(lesson.steps.find((s) => s.predict?.id === PREDICT_DECISION)!);
  for (const a of ['jeszcze-nie', 'nie', 'tak']) texts.push(pd.reveal(a, states[k + 1], env).comment);
  for (const t of texts) expect(t).not.toMatch(/(^|[^\p{L}])pewn[yaei]([^\p{L}]|$)/u);
});

it('predykcje: typowa pomyłka „daleko”, poprawna trafiona', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const pn = lesson.steps[idx('liczebnosc')].predict as PredictTask, pd = lesson.steps[idx('decyzja')].predict as PredictTask;
  for (const g of [1000, 1500, 2000]) expect(pn.reveal(g, states[idx('liczebnosc') + 1], env).verdict).toBe('daleko');
  expect(pn.reveal(8400, states[idx('liczebnosc') + 1], env).verdict).toBe('trafione');
  expect(pn.reveal(11000, states[idx('liczebnosc') + 1], env).verdict).toBe('blisko');
  expect(pd.reveal('wdrazamy', states[idx('decyzja') + 1], env).verdict).toBe('daleko');
  expect(pd.reveal('jeszcze-nie', states[idx('decyzja') + 1], env).verdict).toBe('trafione');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const c = task('14.18-z1c') as NumericTask, d = task('14.18-z1d') as NumericTask, lo = task('14.18-z2a') as NumericTask, hi = task('14.18-z2b') as NumericTask, z3 = task('14.18-z3') as NumericTask;
  expect(c.answer).toBeCloseTo(8390.45, 1);
  expect(gradeTask(c, '8400').correct).toBe(true);
  expect(gradeTask(c, '16781').correct).toBe(false);
  expect(d.answer).toBe(21);
  expect(gradeTask(d, '14').correct).toBe(false);
  expect(lo.answer).toBeCloseTo(0.43, 2);
  expect(hi.answer).toBeCloseTo(3.57, 2);
  expect(gradeTask(lo, '0,43').correct).toBe(true);
  expect(gradeTask(hi, '3,57').correct).toBe(true);
  expect(gradeTask(lo, '1,2').correct).toBe(false);
  expect(z3.answer).toBeCloseTo(15, 9);
  expect(gradeTask(z3, '7,5').correct).toBe(false);
  expect((lesson.tasks[0] as CaseStudyTask).stages).toHaveLength(5);
});

describe('świat: pokazy pułapek i piaskownica', () => {
  const ship = lesson.traps[0].demo!, srm = lesson.traps[1].demo!;
  it('przebieg domyślny (ziarno 3): zysk istotny; stabilność psuje decyzję; błąd zbierania włącza alarm', () => {
    const off = ship.init(makeEnv(DEFAULT, { crash: false })).run, on = ship.init(makeEnv(DEFAULT, { crash: true })).run;
    expect(off.lower).toBeGreaterThan(0);
    expect(off.decision).toBe('ship');
    expect(on.lower).toBeGreaterThan(0);
    expect(on.guards[0].status).toBe('harm');
    expect(on.decision).toBe('dont-ship');
    const sb = lesson.sandbox.init(makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default]))));
    expect(sb.plan.nA).toBe(8391);
  });
  it('błąd w zbieraniu: alarm i większa różnica przy każdym ziarnie 1–6; „szkoda” zawsze daje „nie wdrażamy”', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const ok = srm.init(makeEnv(seed, { srm: false })).run, bad = srm.init(makeEnv(seed, { srm: true })).run;
      expect(ok.srmMismatch).toBe(false);
      expect(bad.srmMismatch).toBe(true);
      expect(bad.decision).toBe('fix-assignment');
      expect(bad.diff).toBeGreaterThan(ok.diff);
      const on = ship.init(makeEnv(seed, { crash: true })).run;
      if (on.guards.some((g: { status: string }) => g.status === 'harm')) expect(on.decision).toBe('dont-ship');
    }
  });
  it('akcja piaskownicy w najcięższym ustawieniu kończy się w rozsądnym czasie', () => {
    const params = { base: 5, mde: 0.5, power: 95, alpha: 1, daily: 10000, shareB: 10, srm: true, peek: true, crash: true };
    const env = makeEnv(DEFAULT, params);
    const t0 = performance.now();
    const gen = lesson.sandbox.actions![0].run(lesson.sandbox.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(r.value.run!.limited).toBe(true);
    expect(labelProblems(lesson.sandbox.view(r.value, env), AREA.piaskownica.W, AREA.piaskownica.H, 'najciężej')).toEqual([]);
  });
});

it('podpisy w kadrze: kroki (3 ziarna, suwaki), piaskownica, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const check = (v: SceneSpec, W: number, H: number, where: string): void => expect(labelProblems(v, W, H, where)).toEqual([]);
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => check(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`));
  for (const mde of lesson.params[0].values!) runSteps(lesson, DEFAULT, { mde }, ANSWERS).views.forEach((v, i) => check(v, AREA.kroki.W, AREA.kroki.H, `mde ${mde}/${i}`));
  runSteps(lesson, DEFAULT, { srm: true }, ANSWERS).views.forEach((v, i) => check(v, AREA.kroki.W, AREA.kroki.H, `srm/${i}`));
  const sb = lesson.sandbox, base = Object.fromEntries(sb.params.map((p) => [p.id, p.default]));
  const variants: Array<Record<string, unknown>> = [base, { ...base, mde: 0.5, base: 5 }, { ...base, mde: 10, base: 60 }, { ...base, daily: 100 }, { ...base, daily: 10000 }, { ...base, shareB: 10 }, { ...base, shareB: 90 }];
  for (const p of variants) {
    const env = makeEnv(DEFAULT, p as Record<string, number>);
    const s = sb.init(env);
    check(sb.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(p)}`);
    const gen = sb.actions![0].run(s, env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    check(sb.view(r.value, env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica po teście ${JSON.stringify(p)}`);
  }
  lesson.traps.forEach((t) => {
    const id = t.demo!.params[0].id;
    for (const v of [false, true]) {
      const env = makeEnv(DEFAULT, { [id]: v });
      check(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${v}`);
    }
  });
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks.flatMap((x) => (x.kind === 'studium' ? [x, ...x.stages] : [x]))) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((s) => s.why), t.correctReasoning);
    if (t.kind === 'dobierz-metode') texts.push(...t.scenarios.map((s) => s.why));
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

describe('poprawki po recenzji', () => {
  it('jeden test: liczebności kroków 5 i 7 zgodne; błąd w zbieraniu gubi graczy B', () => {
    expect([RESULT.nA, RESULT.nB]).toEqual([...SRM_OK]);
    expect(SRM_BAD[0]).toBe(SRM_OK[0]);
    expect(SRM_BAD[1]).toBeLessThan(SRM_OK[1]);
    expect(whatAt('proporcje', DEFAULT, { srm: true })).toContain('chi² = suma');
    expect(whatAt('proporcje', DEFAULT, { srm: true })).toContain('= 12,66');
    expect(whatAt('analiza')).toContain(`${fmtInt(2577)} / ${fmtInt(8590)}`);
  });

  it('awarie liczone na graczach: przedział od −0,30 do +0,90, status niejasny', () => {
    expect([CRASH.nA, CRASH.nB]).toEqual([...SRM_OK]);
    const w = whatAt('decyzja');
    expect(w).toContain('od −0,30 do +0,90 punktu procentowego');
    expect(w).toContain('status „niejasny”');
    expect(w).toContain('Gracze z co najmniej jedną awarią');
  });

  it('kwantyle: pokazane składniki dają pokazany kwadrat sumy; wiersz słowny z nawiasem', () => {
    expect(Q5).toBe('1,95996 + 0,84162');
    const sum = 1.95996 + 0.84162;
    expect((sum * sum).toFixed(4)).toBe('7,8489'.replace(',', '.'));
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f = formulasAt(idx('liczebnosc'), states, env)[0];
    const labels = f.expr.filter((e) => typeof e !== 'string').map((e) => (e as { label: string }).label);
    expect(labels[0]).toBe('kwadrat sumy kwantyli (1,95996 + 0,84162)²');
    expect(labels[1]).toBe('(odsetek A × (1 − odsetek A) + odsetek B × (1 − odsetek B))');
    const all = JSON.stringify([lesson.steps.map((s) => s.predict), lesson.tasks, lesson.sheet]);
    expect(all).not.toContain('(1,96 + 0,84)');
    expect(all).not.toContain('niezaokrąglonych');
  });

  it('„punkt procentowy” zawsze w pełni; „p < 0,001” bez „p = <”', () => {
    expect(ppS(2.4, 1)).toBe('+2,4 punktu procentowego');
    expect(ppS(2, 0)).toBe('+2 punkty procentowe');
    expect(ppN(1.5, 1)).toBe('1,5 punktu procentowego');
    expect(ppN(5, 1)).toBe('5 punktów procentowych');
    expect(pText(0.00001)).toBe('p < 0,001');
    expect(pText(0.0007)).toBe('p = 0,0007');
    const texts: string[] = [];
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((st, k) => {
        texts.push(resolveText(st.what, states[k + 1], env), resolveText(st.why, states[k + 1], env), JSON.stringify(st.formulas?.(states[k + 1], env) ?? []), JSON.stringify(lesson.view(states[k + 1], env)));
      });
      const d = lesson.sandbox.init(env);
      texts.push(JSON.stringify(lesson.sandbox.readouts?.(d, env) ?? []), JSON.stringify(lesson.sandbox.view(d, env)));
      for (const t of lesson.traps) if (t.demo) { const x = t.demo.init(env); texts.push(JSON.stringify(t.demo.view(x, env)), JSON.stringify(t.demo.readouts?.(x, env) ?? [])); }
    }
    texts.push(JSON.stringify(lesson.tasks), JSON.stringify(lesson.sheet), JSON.stringify(lesson.traps.map((t) => [t.claim, t.body, t.watch])));
    const all = texts.join(' ');
    expect(all).not.toMatch(/\d pp\b|\[pp\]/);
    expect(all).not.toContain('p = <');
    expect(all).toContain(`Pokaz to ${fmtInt(PEEK_SIMS)} testów`);
  });

  it('komentarz do 1 000 graczy mówi o rozrzucie różnicy', () => {
    const pn = lesson.steps[idx('liczebnosc')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(pn.reveal(1000, states[idx('liczebnosc') + 1], env).comment).toContain('rozrzut różnicy między grupami');
  });
});
