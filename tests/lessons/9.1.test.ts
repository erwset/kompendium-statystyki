import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_600, PREDICT_POINT, type State } from '../../src/lessons/9.1/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, expectValidScene, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_POINT]: 'srodek', [PREDICT_600]: 22.8 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const X5 = [2, 4, 5, 6, 8], Y5 = [15, 19, 17, 18, 21];
const ols = (x: number[], y: number[]): { b: number; a: number; sse: number } => {
  let mx = 0, my = 0;
  for (let i = 0; i < x.length; i++) { mx += x[i] / x.length; my += y[i] / y.length; }
  let sxy = 0, sxx = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  const b = sxy / sxx, a = my - b * mx;
  let sse = 0;
  for (let i = 0; i < x.length; i++) sse += (y[i] - a - b * x[i]) ** 2;
  return { b, a, sse };
};

it('pięć sesji: liczby ze specyfikacji (0,85; 13,75; 5,55; prosta pozioma 20)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(idx('dno'), states, env);
  expect(f[0].result.value).toBeCloseTo(0.85, 12);
  expect(f[1].result.value).toBeCloseTo(13.75, 12);
  expect(f[2].result.value).toBeCloseTo(5.55, 12);
  expect(formulasAt(idx('kwadraty'), states, env)[0].result.value).toBeCloseTo(20, 12);
  expect(formulasAt(idx('korelacja'), states, env)[0].result.value).toBeCloseTo(0.85, 12);
});

it('miska: suma = 5,55 + 5 × (Δa + 5 × Δb)² + 20 × Δb² (siatka ustawień)', () => {
  for (const a of [6, 9.5, 13.75, 17, 21]) for (const b of [-0.5, 0, 0.85, 1.4, 2]) {
    const da = a - 13.75, db = b - 0.85;
    let s = 0; for (let i = 0; i < 5; i++) s += (Y5[i] - a - b * X5[i]) ** 2;
    expect(s).toBeCloseTo(5.55 + 5 * (da + 5 * db) ** 2 + 20 * db * db, 9);
    const env = makeEnv(DEFAULT, { nachylenie: b, przesuniecie: a });
    const f = lesson.steps[idx('suwaki')].formulas!(runSteps(lesson, DEFAULT).states[idx('suwaki') + 1], env);
    expect(f[1].result.value).toBeCloseTo(s, 9);
  }
});

it('przeliczenie inną drogą: 200 sesji (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const big = states[idx('duze') + 1].big!;
    const o = ols(big.x, big.y);
    const f = formulasAt(idx('duze'), states, env);
    expect(Math.abs(f[0].result.value - o.b)).toBeLessThanOrEqual(0.005 + 1e-12);
    expect(Math.abs(f[1].result.value - o.a)).toBeLessThan(0.06);
    expect(big.x.length).toBe(200);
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
  }
  const texts = [...lesson.traps.map((t) => t.body), ...lesson.sheet.words.map((w) => w.note ?? ''), ...lesson.tasks.flatMap((t) => [...t.hints, t.explanation])];
  const t5 = task('9.1-z5') as FindErrorTask;
  texts.push(...t5.segments.map((s) => s.text));
  let n = 0; for (const t of texts) n += expectArithmetic(richToPlain(t), 'teksty stałe');
  expect(n).toBeGreaterThan(5);
});

it('predykcja 600 obiektów: średnia i samo nachylenie × 6 nigdy nie są „blisko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('duze')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('duze') + 1], o = ols(st.big!.x, st.big!.y);
    let my = 0; for (const v of st.big!.y) my += v / st.big!.y.length;
    for (const g of [20, my, 16.8, o.b * 6]) expect(p.reveal(g, st, env).verdict, `ziarno ${seed}, ${g}`).toBe('daleko');
    expect(p.reveal(22.8, st, env).verdict).toBe('trafione');
  }
  const q = lesson.steps[idx('suwaki')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT);
  expect(q.revealAt).toBe('dno');
  expect(q.reveal('zero', states[idx('dno') + 1], env).verdict).toBe('daleko');
  expect(q.reveal('srodek', states[idx('dno') + 1], env).verdict).toBe('trafione');
});

it('klucze odpowiedzi: Tunel (tylko 3 ustawienia), Taras 14,8, szósta sesja, wybór, znajdź błąd', () => {
  const t1 = task('9.1-z1') as ManipulationTask;
  const hits: string[] = [];
  for (let i = 0; i <= 30; i++) for (let j = 0; j <= 160; j++) {
    const params = { nachylenie: Math.round(i * 5) / 100, przesuniecie: Math.round(600 + j * 5) / 100 };
    const env = makeEnv(DEFAULT, params);
    if (gradeManipulation(t1, t1.demo.init(env), env).ok) hits.push(`${params.nachylenie}/${params.przesuniecie}`);
  }
  expect(hits).toEqual(['0.6/9.95', '0.6/10', '0.6/10.05']);
  const env0 = makeEnv(DEFAULT, { nachylenie: 0, przesuniecie: 13 });
  expect(richToPlain(t1.check(t1.demo.init(env0), env0).status)).toContain('Suma teraz 10,00');
  expect(richToPlain(t1.check(t1.demo.init(env0), env0).status)).not.toContain('2,80');

  const t2 = task('9.1-z2') as NumericTask;
  expect(t2.answer).toBeCloseTo(14.8, 9);
  expect(gradeTask(t2, '14,8 ms').correct).toBe(true);
  for (const w of ['0,9', '13', '5,4']) expect(gradeTask(t2, w).correct).toBe(false);

  const t3 = task('9.1-z3') as PredictTask;
  const e3 = makeEnv(DEFAULT, { x6: 5 });
  expect(t3.reveal('bez', t3.demo!.init(e3), e3).verdict).toBe('trafione');
  expect(t3.reveal('spadnie', t3.demo!.init(e3), e3).verdict).toBe('daleko');
  const far = makeEnv(DEFAULT, { x6: 9 });
  expect(t3.demo!.readouts!(t3.demo!.init(far), far)[1].value).toBeLessThan(0.85);

  const t4 = task('9.1-z4') as ChoiceTask;
  expect(t4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['srednio']);
  const t5 = task('9.1-z5') as FindErrorTask;
  expect(t5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's4']);
  expect(t5.segments[2].text).toContain('6 + 2,8 × 25 = 76 ms');
});

it('pułapki: Arena 8,971 + 0,1513 × awatary → 18,4 ms przy 62 (prawda 25,4); bot przechyla prostą', () => {
  const arena = lesson.traps[1];
  expect(richToPlain(arena.body)).toContain('8,971 + 0,1513 × awatary');
  expect(richToPlain(arena.body)).toContain('8,971 + 0,1513 × 62 = 18,4 ms');
  const e = makeEnv(DEFAULT, { reszta: true });
  const r = arena.demo!.readouts!(arena.demo!.init(e), e);
  expect(r.map((x) => x.text)).toEqual(['18,4 ms', '25,4 ms', '26,4 ms']);
  const rev = lesson.traps[0];
  expect(richToPlain(rev.body)).toContain('4 / (0,7 × 1) = 5,7');
  const bot = lesson.traps[2];
  for (const seed of [DEFAULT, 2, 12345]) {
    const at = (x: number): number => { const env = makeEnv(seed, { bot: x }); return bot.demo!.readouts!(bot.demo!.init(env), env)[1].value!; };
    const base = (() => { const env = makeEnv(seed, { bot: 500 }); return bot.demo!.readouts!(bot.demo!.init(env), env)[0].value!; })();
    const mid = Math.max(at(800), at(900), at(1000));
    expect(mid, `ziarno ${seed}`).toBeGreaterThan(base + 1);
    expect(at(1500), `ziarno ${seed}`).toBeLessThan(mid);
  }
});

it('przebieg domyślny (ziarno 100): nachylenie 2,7–2,9, przewidywanie 600 blisko 22,8, druga prosta ok. 5,7', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(idx('duze'), states, env);
  expect(f[0].result.value).toBeGreaterThanOrEqual(2.7);
  expect(f[0].result.value).toBeLessThanOrEqual(2.9);
  expect(Math.abs(f[2].result.value - 22.8)).toBeLessThan(0.3);
  const rev = lesson.traps[0];
  const r = rev.demo!.readouts!(rev.demo!.init(env), env);
  expect(r[2].value!).toBeGreaterThan(5.4);
  expect(r[2].value!).toBeLessThan(6);
  expect(richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env))).toContain('średnio o 2,82 ms');
  expect(views[idx('miska') + 1].camera.mode).toBe('persp');
  expect(views[idx('suwaki') + 1].camera.mode).toBe('ortho');
});

describe('obrazy', () => {
  it('kroki przy skrajnych suwakach: poprawne obrazy i wzory bez NaN', () => {
    for (const nachylenie of [-0.5, 2]) for (const przesuniecie of [6, 21]) {
      const { states, env, views } = runSteps(lesson, DEFAULT, { nachylenie, przesuniecie });
      views.forEach((v, i) => expectValidScene(v, `${nachylenie}/${przesuniecie}/${i}`));
      for (const id of ['suwaki', 'miska']) for (const f of formulasAt(idx(id), states, env)) expect(Number.isFinite(f.result.value)).toBe(true);
    }
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const bad: string[] = [];
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => bad.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)));
    const sb = lesson.sandbox as Demo<unknown>;
    for (const zestaw of ['piec', 'tunel', 'duze']) for (const miska of [false, true]) for (const srodek of [false, true]) for (const nachylenie of [-1, 0, 4.5]) {
      const env = makeEnv(DEFAULT, { zestaw, miska, srodek, nachylenie, przesuniecie: 18, kwadraty: true, sila: 0.7 });
      bad.push(...labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${zestaw}/${miska}/${srodek}/${nachylenie}`));
    }
    for (const t of lesson.traps) {
      const d = t.demo as Demo<unknown>, p = d.params[0];
      const values = p.kind === 'toggle' ? [false, true] : [p.min!, 1000, p.max!];
      for (const v of values) { const env = makeEnv(DEFAULT, { [p.id]: v }); bad.push(...labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${String(v)}`)); }
    }
    for (const t of lesson.tasks) {
      const d = (t as { demo?: Demo<unknown> }).demo;
      if (!d) continue;
      for (const params of [{}, { nachylenie: 1.5, przesuniecie: 6 }, { x6: 9 }] as Params[]) {
        const env = makeEnv(DEFAULT, params);
        bad.push(...labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id));
      }
    }
    expect(bad).toEqual([]);
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms; kroki < 300 ms', () => {
    const t0 = performance.now();
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(performance.now() - t0).toBeLessThan(300 * lesson.steps.length);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t1 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t1) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
    const sb = lesson.sandbox as Demo<unknown>, e = makeEnv(DEFAULT, { zestaw: 'duze', miska: true, srodek: false, nachylenie: 0, przesuniecie: 18, kwadraty: true, sila: 0.95 });
    const t2 = performance.now(); sb.view(sb.init(e), e); expect(performance.now() - t2).toBeLessThan(300);
  });
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), s.predict?.prompt ?? '', ...(s.predict?.hints ?? [])])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((s) => s.why), t.correctReasoning);
  }
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  let n = 0;
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); n++; }
  expect(n).toBeGreaterThanOrEqual(11);
});

it('sceny: brak NaN w obrazach przy każdym zestawie piaskownicy', () => {
  const sb = lesson.sandbox as Demo<unknown>;
  for (const sila of [0, 0.95]) for (const srodek of [false, true]) {
    const env = makeEnv(DEFAULT, { zestaw: 'duze', sila, srodek, miska: true, nachylenie: 4.5, przesuniecie: -4, kwadraty: false });
    const v: SceneSpec = sb.view(sb.init(env), env);
    expectValidScene(v, `${sila}/${srodek}`);
  }
});

it('piaskownica: Tunel liczy w awatarach, nie w setkach obiektów', () => {
  const sb = lesson.sandbox as Demo<unknown>;
  const env = makeEnv(DEFAULT, { zestaw: 'tunel' });
  const st = sb.init(env);
  const r = sb.readouts!(st, env).find((x) => x.label === 'nachylenie z rachunku')!;
  expect(r.text).toMatch(/ms na awatara$/);
  const v = sb.view(st, env);
  const osX = v.actors.find((a) => a.kind === 'axis' && a.id === 'os-x') as { title?: string };
  expect(osX.title).toBe('awatary w kadrze');
  const env5 = makeEnv(DEFAULT, { zestaw: 'piec' });
  expect(sb.readouts!(sb.init(env5), env5).find((x) => x.label === 'nachylenie z rachunku')!.text).toMatch(/na 100 obiektów$/);
});

it('krok 8: przesunięcie z zaokrągleń ma notkę z dokładną liczbą z piaskownicy', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(idx('duze'), states, env);
  const sb = lesson.sandbox as Demo<unknown>;
  const se = makeEnv(DEFAULT, { zestaw: 'duze' });
  const exact = sb.readouts!(sb.init(se), se).find((x) => x.label === 'przesunięcie z rachunku')!.text;
  if (exact !== `${f[1].result.text} ms`) expect(f[1].note).toBe(`Liczone z zaokrąglonych liczb; bez zaokrągleń ${exact} (tyle pokaże piaskownica).`);
  else expect(f[1].note).toBeUndefined();
});
