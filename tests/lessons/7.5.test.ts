import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { CI_A, CI_B, PREDICT_BIG, PREDICT_SUP, P_A_SHOWN, P_B_SHOWN, P_RATIO, type State } from '../../src/lessons/7.5/lesson';
import { DURATION_SD, MEAN_BEFORE, SD } from '../../src/lessons/7.5/model';
import { sheet } from '../../src/lessons/7.5/sheet';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_SUP]: 60, [PREDICT_BIG]: 'c' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const PARAM_SETS: Array<Record<string, number>> = [{},{ p0: 0.01, n: 40 }, { p0: 0.5, n: 200_000 }];

/** Niezależnie: średnie, odchylenie (średnia dwóch wariancji przez n − 1), pary wygrane przez „po” (remis = pół). */
function recompute(s: State): { drop: number; sd: number; sup: number } {
  const m = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const v = (xs: readonly number[]): number => { const mu = m(xs); let q = 0; for (const x of xs) q += (x - mu) ** 2; return q / (xs.length - 1); };
  let won = 0;
  for (const b of s.s.before) for (const a of s.s.after) won += a < b ? 1 : a === b ? 0.5 : 0;
  return { drop: m(s.s.before) - m(s.s.after), sd: Math.sqrt((v(s.s.before) + v(s.s.after)) / 2), sup: won / (s.s.before.length * s.s.after.length) };
}

describe('7.5 — liczby', () => {
  it('stałe raportów zgodne ze specyfikacją (dzwon, przeliczone w scipy)', () => {
    expect(MEAN_BEFORE).toBeCloseTo(20.05, 2);
    expect(SD).toBeCloseTo(3.88, 2);
    expect(DURATION_SD).toBeCloseTo(20.1, 1);
    expect(P_A_SHOWN).toBe(0.04);
    expect(P_B_SHOWN).toBe(0.00005);
    expect(P_RATIO).toBe(800);
    expect(CI_A[0]).toBeCloseTo(-3.5, 2);
    expect(CI_A[1]).toBeCloseTo(-0.1, 2);
    expect(CI_B[0]).toBeCloseTo(-0.074, 3);
    expect(CI_B[1]).toBeCloseTo(-0.026, 3);
  });

  it('przeliczenie inną drogą: d i szansa przewagi z par (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const r = recompute(states[idx('pary') + 1]);
      const fr = formulasAt(idx('rozrzut'), states, env)[1];
      // różnica z pokazanych (zaokrąglonych) średnich: najwyżej o 0,01 ms od dokładnej
      expect(Math.abs((fr.expr[0] as { value: number }).value - r.drop)).toBeLessThanOrEqual(0.0100001);
      expect((fr.expr[2] as { value: number }).value).toBeCloseTo(r.sd, 2);
      expect(formulasAt(idx('pary'), states, env)[0].result.value).toBeCloseTo(r.sup, 9);
    }
  });

  it('przebieg domyślny: te same sesje co w 7.1, szansa przewagi z par 0,6–0,7, d dodatnie', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[idx('pary') + 1];
    expect(s.s.before.length).toBe(40);
    expect(s.s.after.length).toBe(40);
    const r = recompute(s);
    expect(r.sup).toBeGreaterThan(0.6);
    expect(r.sup).toBeLessThan(0.7);
    expect(r.drop).toBeGreaterThan(0);
  });

  it('pokazane składniki dają pokazany wynik (ziarna 1–20, skrajne suwaki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const params = PARAM_SETS[seed % PARAM_SETS.length];
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(10);
    }
  });

  it('krok 5: iloraz szans 0,80 przy 1% i 0,67 przy 50%; krok 6: p maleje z liczbą sesji, d stoi', () => {
    const k5 = idx('rzadkie'), k6 = idx('proba');
    const at = (params: Record<string, number>) => runSteps(lesson, DEFAULT, params, ANSWERS);
    const rare = at({ p0: 0.01 }), common = at({ p0: 0.5 });
    expect(formulasAt(k5, rare.states, rare.env)[0].result.text).toBe('0,80');
    expect(formulasAt(k5, common.states, common.env)[0].result.text).toBe('0,67');
    const small = at({ n: 40 }), big = at({ n: 200_000 });
    const fs = formulasAt(k6, small.states, small.env), fb = formulasAt(k6, big.states, big.env);
    expect(fs[0].result.text).toBe(fb[0].result.text);
    expect(fs[0].result.text).toBe('0,013');
    expect(fb[2].result.value).toBeGreaterThan(4);
    expect(fs[2].result.value).toBeLessThan(0.1);
  });
});

describe('7.5 — predykcje i zadania', () => {
  it('„90% i więcej” nigdy nie jest „blisko” (ziarna 1–20)', () => {
    const p = lesson.steps[idx('pary')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[idx('pary') + 1];
      for (const g of [85, 90, 95, 100]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
      const truth = Math.round(recompute(st).sup * 100);
      expect(p.reveal(truth, st, env).verdict).toBe('trafione');
    }
  });

  it('predykcja kroku 6: tylko „d(B) 36 razy mniejsze” trafione', () => {
    const p = lesson.steps[idx('proba')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const st = states[idx('proba')];
    expect(p.reveal('c', st, env).verdict).toBe('trafione');
    for (const id of ['a', 'b', 'd']) expect(p.reveal(id, st, env).verdict).toBe('daleko');
  });

  it('zadanie 1: werdykty i przedziały jak w specyfikacji', () => {
    const z1 = task('7.5-z1') as MethodTask;
    const want = { a: 'niepewna', b: 'za-male', c: 'warte', d: 'za-male', e: 'warte' } as Record<string, string>;
    for (const s of z1.scenarios) expect(s.correct, s.id).toBe(want[s.id]);
    const text = z1.scenarios.map((s) => s.text).join(' ');
    for (const frag of ['od −3,50 do −0,10 ms', 'od −0,07 do −0,03 ms', 'od −1,35 do −1,05 ms', 'od −0,6 do −0,2 punktu', 'od −4,5 do −1,5 punktu']) expect(text).toContain(frag);
  });

  it('zadania 2–3: klucze, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z2 = task('7.5-z2') as NumericTask, z3 = task('7.5-z3') as NumericTask;
    expect(z2.answer).toBeCloseTo(0.4, 9);
    expect(gradeTask(z2, '0,4').correct).toBe(true);
    expect(gradeTask(z2, '0,21').correct).toBe(false);
    expect(z3.answer).toBeCloseTo(0.5935, 4);
    expect(gradeTask(z3, '0,59').correct).toBe(true);
    for (const w of ['0,67', '-9', '1,69']) expect(gradeTask(z3, w).correct, w).toBe(false);
  });

  it('zadanie 4: prawda 61%, „trafione” w 57–65, 80–90 daleko', () => {
    const z4 = task('7.5-z4') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    const st = z4.demo!.init(env);
    for (const g of [57, 61, 65]) expect(z4.reveal(g, st, env).verdict, String(g)).toBe('trafione');
    for (const g of [80, 85, 90]) expect(z4.reveal(g, st, env).verdict, String(g)).toBe('daleko');
    expect(z4.reveal(61, st, env).truthText).toContain('61%');
  });

  it('zadanie 5: błędne s2 i s3', () => {
    const z5 = task('7.5-z5') as FindErrorTask;
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
  });
});

describe('7.5 — sceny i teksty', () => {
  it('podpisy w kadrze: kroki (3 ziarna × suwaki), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const params of PARAM_SETS) runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${JSON.stringify(params)}/${i}`)).toEqual([]));
    }
    const demoProblems = (demo: Demo<unknown>, W: number, H: number, where: string): string[] =>
      demoVariants(demo).flatMap(({ label, params }) => {
        const env = makeEnv(DEFAULT, params);
        return labelProblems(demo.view(demo.init(env), env), W, H, `${where}: ${label}`);
      });
    expect(demoProblems(lesson.sandbox as Demo<unknown>, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica')).toEqual([]);
    for (const n of [10, 200, 201, 5000]) {
      const env = makeEnv(DEFAULT, { n });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `n=${n}`)).toEqual([]);
    }
    for (const t of lesson.traps) if (t.demo) expect(demoProblems(t.demo as Demo<unknown>, AREA.pulapki.W, AREA.pulapki.H, t.id)).toEqual([]);
    for (const t of lesson.tasks) if ('demo' in t && t.demo) expect(demoProblems(t.demo as Demo<unknown>, AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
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

  it('piaskownica: szansa przewagi z par tylko do 200 sesji; ustawienia domyślne = raport A', () => {
    const at = (params: Record<string, number>) => { const env = makeEnv(DEFAULT, params); return lesson.sandbox.readouts!(lesson.sandbox.init(env), env); };
    const def = at({});
    expect(def.find((r) => r.label === 'd Cohena')!.text).toBe('0,464');
    expect(def.find((r) => r.label === 'przedział 95% (ms)')!.text).toBe('−3,50 … −0,10');
    expect(at({ n: 201 }).some((r) => r.label === 'szansa przewagi z par')).toBe(true);
    expect(at({ n: 200 }).some((r) => r.label.startsWith('szansa przewagi z par (nowe'))).toBe(true);
  });

  it('odnośniki [[…]] trafiają w słownik; ściąga bez C#', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect('csharp' in sheet).toBe(false);
  });
});

describe('7.5 — po recenzji', () => {
  it('jedna wartość na wielkość: d z trzema miejscami, błąd 0,8676, p 0,952 w kroku i pułapce, 60 000 sesji na suwaku', async () => {
    const m = await import('../../src/lessons/7.5/model');
    expect(m.bigSample(40).se).toBe(0.8676);
    expect(m.bigSample(40).root).toBe(4.472);
    expect(m.N_CLEAR).toBe(60_000);
    const c = m.bigSample(m.N_CLEAR);
    expect(c.z).toBe(2.23);
    expect(c.hi).toBeLessThan(-0.005);
    const k6 = idx('proba');
    const { states, env } = runSteps(lesson, DEFAULT, { n: 40 }, ANSWERS);
    const what = richToPlain(resolveText(lesson.steps[k6].what, states[k6 + 1], env)).replace(/[\u00a0\u202f\u2009]/g, ' ');
    expect(what).toContain('3,88 / 4,472 = 0,8676 ms');
    expect(what).toContain('p = 0,952');
    const why = richToPlain(resolveText(lesson.steps[k6].why, states[k6 + 1], env)).replace(/[\u00a0\u202f\u2009]/g, ' ');
    expect(why).toContain('przy 60 000 p = 0,026');
    expect(why).toContain('−0,01 ms, przed zerem');
    const trap = lesson.traps.find((t) => t.id === '7.5-pulapka-p')!;
    expect(trap.body).toContain('Przy 40 sesjach na grupę p = 0,952');
    expect(trap.body).toContain('d = 0,013');
    const pr = lesson.steps[k6].predict as PredictTask;
    const truth = pr.reveal('c', states[k6 + 1], env).truthText;
    expect(truth).toContain('d(A) = 1,80 / 3,88 = 0,464, d(B) = 0,05 / 3,88 = 0,013, czyli 36 razy mniej');
    const t3 = lesson.traps.find((t) => t.id === '7.5-pulapka-tabelka')!.body;
    expect(t3).toContain('0,464 odchylenia czasu klatki to 1,80 ms');
    expect(t3).toContain('to 9,3 min');
  });

  it('wiersz słowny z nawiasami, „punkt procentowy” w pełni, poprawny przypadek po „niż”', () => {
    const k5 = idx('rzadkie');
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f = lesson.steps[k5].formulas!(states[k5 + 1], env)[0];
    const labels = f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ');
    expect(labels).toBe('ryzyko względne × (1 − odsetek przed) / (1 − odsetek po)');
    const all = JSON.stringify([runSteps(lesson, DEFAULT, {}, ANSWERS).views, lesson.sandbox.readouts!(lesson.sandbox.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {}))]);
    expect(all).not.toMatch(/pkt/);
    const z1 = JSON.stringify(task('7.5-z1'));
    expect(z1).not.toContain('niż 1 punktu');
    expect(z1).toContain('niż 1 punkt procentowy');
  });
});
