import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LabelsSpec, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_COMBINE, type State } from '../../src/lessons/11.17/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_COMBINE]: 90 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const allTasks = (ts: Task[]): Task[] => ts.flatMap((t) => (t.kind === 'studium' ? [t, ...t.stages] : [t]));
const task = (id: string): Task => allTasks(lesson.tasks).find((t) => t.id === id)!;
const labelTexts = (v: SceneSpec): string[] => v.actors.filter((a): a is LabelsSpec => a.kind === 'labels').flatMap((a) => a.items.filter((l) => (l.opacity ?? 1) > 0.05).map((l) => l.text));

it('przeliczenie inną drogą: łańcuch klocków 400/600 przez trzy sprawdziany', () => {
  let w = 400, n = 600;
  const shares: number[] = [];
  for (const [s, f] of [[0.9, 0.2], [0.9, 0.5], [0.75, 0.25]]) { w *= s; n *= f; shares.push(w / (w + n)); }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const fs = formulasAt(idx('laczenie'), states, env);
  expect(fs.map((f) => f.result.value)).toEqual(shares.map((x) => expect.closeTo(x, 12)));
  expect(fs.map((f) => f.result.text)).toEqual(['75,0%', '84,4%', '94,2%']);
});

it('pokazane składniki dają pokazany wynik (kroki, oba położenia przełącznika)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const zalezny of [false, true]) {
    const { states, env } = runSteps(lesson, DEFAULT, { zalezny }, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `${step.id}, wzór`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
  const p = lesson.steps[idx('laczenie')].predict as PredictTask;
  for (const h of p.hints) expectArithmetic(richToPlain(h), 'podpowiedź predykcji');
  const z3 = task('11.17-z3') as NumericTask;
  expect([...z3.hints, ...z3.solution].reduce((a, h) => a + expectArithmetic(richToPlain(h), 'z3'), 0)).toBeGreaterThan(3);
});

it('ziarno zmienia tylko ułożenie klocków, nie liczby', () => {
  const texts = (seed: number): string[] => runSteps(lesson, seed, {}, ANSWERS).views.flatMap(labelTexts);
  expect(texts(12345)).toEqual(texts(DEFAULT));
  const slots = runSteps(lesson, 2, {}, ANSWERS).states[0].slots;
  expect([...slots].sort((x, y) => x - y)).toEqual(Array.from({ length: 1000 }, (_, i) => i));
});
/** Środowisko dema z wartościami domyślnymi parametrów (makeEnv ich nie uzupełnia). */
const denv = (demo: { params: Array<{ id: string; default: unknown }> }, params: Record<string, unknown> = {}): ReturnType<typeof makeEnv> =>
  makeEnv(DEFAULT, { ...Object.fromEntries(demo.params.map((p) => [p.id, p.default])), ...params } as Record<string, number | boolean | string>);

it('predykcja: prawda 94,2%, „słabe dowody dają słaby wynik” zawsze daleko', () => {
  const p = lesson.steps[idx('laczenie')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), st = states[idx('laczenie') + 1];
  expect(p.reveal(94.2, st, env).truthText).toBe('94,2%');
  expect(p.reveal(94, st, env).verdict).toBe('trafione');
  for (let g = 60; g <= 75; g += 0.5) expect(p.reveal(g, st, env).verdict).toBe('daleko');
  expect(p.reveal(88, st, env).verdict).toBe('blisko');
  expect(p.reveal(40, st, env).verdict).toBe('daleko');
});

it('poprawki recenzji: sprawdzian 3 to test fałszywej daty, A/A podane uczciwie, liczby A z dwoma miejscami, podpowiedzi studium', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('laczenie')).toContain('Sprawdzian 3, test fałszywej daty');
  expect(what('laczenie')).not.toMatch(/dawka/);
  expect(what('laczenie')).toContain('22% szeregów, a z poprawką w 9%');
  expect(what('zalezne')).toContain('(sprawdzian 3)');
  expect(what('zdania')).toContain('skok −1,20 ms, przedział od −1,80 do −0,60 ms');
  expect(richToPlain((lesson.steps[idx('laczenie')].predict as PredictTask).prompt)).toContain('0,9 i 0,2; 0,9 i 0,5; 0,75 i 0,25');
  const ch = (id: string): ChoiceTask => task(id) as ChoiceTask;
  expect(ch('11.17-z2a').options.find((o) => o.correct)!.text).toContain('wynik dotyczy trzech tygodni po wdrożeniu');
  expect(ch('11.17-z2c').hints[1]).not.toMatch(/bez eksperymentu/);
  // podpowiedź 2 nie rozstrzyga wszystkiego: zostają co najmniej dwie opcje (sprawdzone ręcznie: 2a zostawia 3, 2b 3, 2c 3)
  for (const id of ['11.17-z2a', '11.17-z2b']) expect(ch(id).hints[1]).not.toMatch(/Odrzuć też/);
});

it('dowód zależny nie zmienia klocków ani licznika', () => {
  const k = idx('zalezne') + 1;
  const off = runSteps(lesson, DEFAULT, { zalezny: false }, ANSWERS), on = runSteps(lesson, DEFAULT, { zalezny: true }, ANSWERS);
  const grid = (v: SceneSpec): unknown => v.actors.find((a) => a.id === 'klocki');
  expect(grid(on.views[k])).toEqual(grid(off.views[k]));
  expect(labelTexts(on.views[k])).toContain('działa: 243 z 258 = 94,2%');
  expect(formulasAt(k - 1, on.states, on.env)[0].result.text).toBe('94,2%');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z3 = task('11.17-z3') as NumericTask;
  expect(z3.answer).toBeCloseTo(83.72093, 4);   // Python: 216 / 258
  expect(gradeTask(z3, '83,7%').correct).toBe(true);
  expect(gradeTask(z3, '84').correct).toBe(false);
  for (const v of ['63,2', '72', '30', '92,3']) {
    const g = gradeTask(z3, v);
    expect(g.correct).toBe(false);
    expect(g.details.join(' ')).not.toContain('83,7');
  }
  expect(z3.mistakes!.some((m) => Math.abs(m.value - 92.3077) < 0.001 && m.message.includes('Pominięte przekonanie'))).toBe(true);
  for (const id of ['11.17-z2a', '11.17-z2b', '11.17-z2c']) expect(gradeTask(task(id) as ChoiceTask, ['ok']).correct).toBe(true);
});

it('pułapki: p nie przesuwa znacznika; dwa niezależne 93,1%, zależne 75,0%', () => {
  const [t1, t2] = lesson.traps;
  const marker = (strong: boolean): unknown => {
    const env = denv(t1.demo!, { mocne: strong });
    return t1.demo!.view(t1.demo!.init(env), env).actors.find((a) => a.id === 'znaczniki');
  };
  expect(marker(true)).toEqual(marker(false));
  const texts = (dep: boolean): string[] => { const env = denv(t2.demo!, { zalezny: dep }); return labelTexts(t2.demo!.view(t2.demo!.init(env), env)); };
  expect(texts(false)).toContain('szansa: 93,1%');
  expect(texts(false)).toContain('działające: 400 × 0,9 × 0,9 = 324');
  expect(texts(false)).toContain('niedziałające: 600 × 0,2 × 0,2 = 24');
  expect(texts(true)).toContain('szansa: 75,0%');
  for (const dep of [false, true]) for (const t of texts(dep)) expectArithmetic(t, 'pułapka 2');
});

it('piaskownica: ustawienia domyślne = kroki; skrajne bez NaN', () => {
  const sb = lesson.sandbox, env = denv(sb);
  const r = sb.readouts!(sb.init(env), env);
  expect(r.map((x) => x.text).slice(0, 6)).toEqual(['75,0%', '84,4%', '94,2%', '4,5', '1,8', '3,0']);
  const wz = denv(sb, { tryb: 'wzor', prior: 5, s1: 0.5, f1: 0, s2: 0.5, s3: 0.5, f3: 0.8 });
  for (const x of sb.readouts!(sb.init(wz), wz)) expect(x.text).not.toMatch(/NaN|Infinity/);
  const dep = denv(sb, { zalezny: true });
  expect(sb.readouts!(sb.init(dep), dep)[1].text).toBe('75,0%');
});

it('podpisy w kadrze: kroki, piaskownica, pułapki', () => {
  for (const zalezny of [false, true]) runSteps(lesson, DEFAULT, { zalezny }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${zalezny}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  for (const tryb of ['klocki', 'wzor']) for (const k of [1, 2, 3]) for (const prior of [5, 95]) {
    const env = denv(sb, { tryb, k, prior, losowy: k === 1, zastepstwo: k !== 2 });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${tryb}/${k}/${prior}`)).toEqual([]);
  }
  lesson.traps.forEach((t) => {
    for (const v of [false, true]) {
      const env = denv(t.demo!, { mocne: v, zalezny: v });
      expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}`)).toEqual([]);
    }
  });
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
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const t of allTasks(lesson.tasks)) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.flatMap((o) => [o.text, o.why]));
    if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((s) => s.why));
  }
  let n = 0;
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); n++; }
  expect(n).toBeGreaterThan(10);
});

it('poprawki merytoryczne: zdanie C mówi o tym, co wyklucza przedział, nie o szansie położenia efektu', async () => {
  const { SENT_C_NEW } = await import('../../src/lessons/11.17/scene');
  expect(SENT_C_NEW).toMatch(/przedział 95% wyklucza wpływ większy niż \d+,\d{2} ms, mniejszego nie wykluczamy\./);
  const z2c = JSON.stringify(task('11.17-z2c'));
  for (const t of [SENT_C_NEW, z2c]) expect(t).not.toMatch(/prawdopodob/);
  expect(z2c).toContain('przedział 95% wyklucza wpływ większy niż ok.');
});
