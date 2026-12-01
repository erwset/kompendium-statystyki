import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { BlocksSpec, FormulaTerm, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_SHARE, type State } from '../../src/lessons/14.2/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SHARE]: 70 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const SEEDS_20 = Array.from({ length: 20 }, (_, i) => i + 1);

const positions = (view: SceneSpec, id: string): number[][] => (view.actors.find((a) => a.id === id) as BlocksSpec).items.map((it) => [...(it.pos as number[])]);
const varOf = (xs: number[]): number => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; let s = 0; for (const x of xs) s += (x - m) ** 2; return s / (xs.length - 1); };
const covOf = (xs: number[], ys: number[]): number => { const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length; let s = 0; xs.forEach((x, i) => (s += (x - mx) * (ys[i] - my))); return s / (xs.length - 1); };
const col = (pts: number[][], j: number): number[] => pts.map((p) => p[j]);

it('przeliczenie inną drogą: rozrzuty składowych ze współrzędnych graczy na scenie (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
    const feat = positions(views[1], 'gracze'), comp = positions(views[5], 'gracze');
    for (let j = 0; j < 3; j++) expect(varOf(col(feat, j)), `cecha ${j}`).toBeCloseTo(1, 9);   // po standaryzacji rozrzut 1
    const lam = [0, 1, 2].map((j) => varOf(col(comp, j)));
    expect(lam[0] + lam[1] + lam[2], 'rozrzut całości zostaje 3').toBeCloseTo(3, 9);
    expect(lam[0] >= lam[1] && lam[1] >= lam[2]).toBe(true);
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) expect(Math.abs(covOf(col(comp, a), col(comp, b)))).toBeLessThan(1e-9);
    const fs = formulasAt(idx('osypisko'), states, env);
    fs.forEach((f, i) => {
      expect(Math.abs((f.expr[0] as FormulaTerm).value - lam[i])).toBeLessThan(0.0006);
      expect(Math.abs(f.result.value * 100 - (100 * lam[i]) / 3)).toBeLessThan(0.08);
    });
  }
});
it('przykład 2D: rozrzut cieni na prostej liczony ze współrzędnych kulek', () => {
  const { views, env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const pts = positions(views[3], 'punkty2d');
  const along = (deg: number): number => varOf(pts.map((p) => p[0] * Math.cos((deg * Math.PI) / 180) + p[1] * Math.sin((deg * Math.PI) / 180)));
  expect(along(45)).toBeCloseTo(1.8, 9);
  expect(along(135)).toBeCloseTo(0.2, 9);
  expect(along(0)).toBeCloseTo(1, 9);
  expect(covOf(col(pts, 0), col(pts, 1))).toBeCloseTo(0.8, 9);
  const text = richToPlain(resolveText(lesson.steps[idx('dwa-wymiary')].what, states[idx('dwa-wymiary') + 1], env));
  for (const piece of ['1 + 0,8 = 1,8', '1 − 0,8 = 0,2', '1,8 + 0,2 = 2', '1,8 / 2 = 90%', 'wzdłuż przekątnej (45°) 1,80']) expect(text, piece).toContain(piece);
});
it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS_20) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(15);
  }
});
it('wynik gracza z kroku 6: pokazane wagi × wyniki z, suma i ładunek', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const text = richToPlain(resolveText(lesson.steps[idx('przepis')].what, states[idx('przepis') + 1], env));
    expect(text).toMatch(/ × 1,5 \+ \d,\d\d × 1,0 \+ \d,\d\d × 0,5 = \d,\d\d/);
    expect(text).toContain('„ogólnym zaangażowaniem”');
    expect(text).toContain('„szeroko, ale krótko”');
  }
});
it('kroki 7 i 8 dla k = 1, 2, 3: wzory i teksty', () => {
  for (const k of [1, 2, 3]) {
    const { states, env } = runSteps(lesson, DEFAULT, { k }, ANSWERS);
    const j = idx('ile'), fs = formulasAt(j, states, env);
    expect(fs.length).toBe(k === 2 ? 2 : 1);
    expect(fs[fs.length - 1].result.text).toMatch(k === 3 ? /^100%$/ : /^\d\d,\d%$/);
    expect(richToPlain(resolveText(lesson.steps[j].what, states[j + 1], env))).toContain(`teraz k = ${k}`);
  }
  const { states, env } = runSteps(lesson, DEFAULT, { k: 3 }, ANSWERS);
  expect(richToPlain(resolveText(lesson.steps[idx('ile')].what, states[idx('ile') + 1], env))).toContain('3 / 3 = 100%');
});
it('typowa pomyłka nigdy nie jest „blisko”; trafiona odpowiedź jest trafiona (ziarna 1–20)', () => {
  const p = lesson.steps[idx('osypisko')].predict as PredictTask, z3 = task('14.2-z3') as PredictTask;
  for (const seed of SEEDS_20) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('osypisko') + 1];
    const comp = positions(runSteps(lesson, seed, {}, ANSWERS).views[5], 'gracze'), share = (100 * varOf(col(comp, 0))) / 3;
    for (const g of [30, 33, 34, 35]) expect(p.reveal(g, st, env).verdict, `ziarno ${seed}, odp. ${g}`).toBe('daleko');
    expect(p.reveal(Math.round(share), st, env).verdict).toBe('trafione');
    expect(p.reveal(Math.round(share) - 7, st, env).verdict).toBe('blisko');
    expect(z3.reveal(90, undefined, env).verdict, `z3, ziarno ${seed}`).toBe('daleko');
    expect(z3.reveal(93, undefined, env).verdict, `z3, ziarno ${seed}`).toBe('trafione');
  }
});
it('klucze odpowiedzi, wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('14.2-z1') as NumericTask;
  expect(z1.answer).toBe(3);                      // 2,6 / 5 = 52%, 3,8 / 5 = 76%, 4,4 / 5 = 88%
  expect(gradeTask(z1, '3').correct).toBe(true);
  expect(gradeTask(z1, '2').correct).toBe(false);
  expect(gradeTask(z1, '4').correct).toBe(false);
  expect(z1.mistakes!.map((m) => m.value)).toEqual([2, 4]);
  const z2 = task('14.2-z2') as Extract<Task, { kind: 'wybor' }>;
  expect(z2.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['ogolne']);
  const z4 = task('14.2-z4') as Extract<Task, { kind: 'znajdz-blad' }>;
  expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
  expect(z4.segments[1].text).toContain('73%');
  expect(z4.segments[2].text).toContain('91%');
  // przepis z zadania 2 ma długość 1 (to kierunek)
  expect(Math.abs(Math.hypot(0.6, 0.56, 0.57, 0.06) - 1)).toBeLessThan(0.01);
});
it('przebieg domyślny: udziały blisko prawdy, przepisy czytelne', () => {
  const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const comp = positions(views[5], 'gracze'), lam = [0, 1, 2].map((j) => varOf(col(comp, j)));
  expect(100 * lam[0] / 3).toBeGreaterThan(72); expect(100 * lam[0] / 3).toBeLessThan(75.5);
  expect(100 * (lam[0] + lam[1]) / 3).toBeGreaterThan(89.5);
});
it('twierdzenia losowe (ziarna 1–20): udział 1. składowej blisko 73,5%, przepisy, pułapka z odejściami', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const trap = lesson.traps[1].demo!;
  for (const seed of SEEDS_20) {
    const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
    const comp = positions(views[5], 'gracze'), share = (100 * varOf(col(comp, 0))) / 3;
    expect(Math.abs(share - 73.5), `ziarno ${seed}`).toBeLessThan(5);
    const text = richToPlain(resolveText(lesson.steps[idx('przepis')].what, states[idx('przepis') + 1], env));
    expect(text, `ziarno ${seed}`).toContain('„ogólnym zaangażowaniem”');
    // odejścia: rozstęp koszyków 2. składowej wyraźnie większy niż 1. (odczyt: „rozstęp między skrajnymi koszykami”)
    const rows = trap.readouts!(trap.init(env), env), range = rows.find((r) => r.label.startsWith('rozstęp'))!.text;
    const [r1, r2] = range.split('/').map((x) => parseInt(x.replace(/\D/g, ''), 10));
    expect(r2, `ziarno ${seed}: ${range}`).toBeGreaterThan(2.5 * r1);
    expect(r2).toBeGreaterThan(40);
  }
});
it('obrót chmury jest sztywny w każdej klatce, cienie leżą na zostawionych osiach', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS), a = lesson.steps[idx('obrot')].animate!;
  const dist = (pts: number[][], i: number, j: number): number => Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1], pts[i][2] - pts[j][2]);
  const start = positions(views[1], 'gracze');
  for (const t of [0.2, 0.5, 0.8]) {
    const mid = positions(a.frame(states[idx('obrot')], states[idx('obrot') + 1], t, env), 'gracze');
    for (const [i, j] of [[0, 1], [5, 77], [100, 700]]) expect(dist(mid, i, j)).toBeCloseTo(dist(start, i, j), 9);
  }
  for (const k of [1, 2, 3]) {
    const v = runSteps(lesson, DEFAULT, { k }, ANSWERS).views[7], pts = positions(v, 'gracze'), sh = positions(v, 'cienie');
    sh.forEach((s, i) => {
      expect(s[0]).toBeCloseTo(pts[i][0], 9);
      expect(k >= 2 ? s[1] : 0).toBeCloseTo(k >= 2 ? pts[i][1] : 0, 9);
      expect(k >= 3 ? s[2] : 0).toBeCloseTo(k >= 3 ? pts[i][2] : 0, 9);
    });
  }
});
it('piaskownica: domyślne ustawienia = kroki; korelacje 0 → ok. 33%; niemożliwa kombinacja opisana', () => {
  const sb = lesson.sandbox, text = (p: Record<string, number | boolean>, seed = DEFAULT) => { const env = makeEnv(seed, p); return sb.readouts!(sb.init(env), env); };
  const steps = runSteps(lesson, DEFAULT, {}, ANSWERS), stepText = richToPlain(resolveText(lesson.steps[idx('osypisko')].what, steps.states[idx('osypisko') + 1], steps.env));
  const def = text({});
  expect(def.some((r) => r.label === 'uwaga')).toBe(false);
  const shares = def.find((r) => r.label === 'udział składowych (z próby)')!.text.split(' / ');
  for (const s of shares) expect(stepText, s).toContain(s);
  for (const seed of [1, 2, 3, 4, 5]) {
    const zero = text({ r12: 0, r13: 0, r23: 0 }, seed).find((r) => r.label === 'udział składowych (z próby)')!.text.split(' / ').map((x) => parseFloat(x.replace(',', '.')));
    for (const x of zero) { expect(x).toBeGreaterThan(28); expect(x).toBeLessThan(40); }
  }
  const bad = text({ r12: 0.9, r13: 0.9, r23: -0.9 }), note = bad.find((r) => r.label === 'uwaga')!;
  expect(note).toBeDefined();
  const [a, b, c] = (note.text.split(': ')[1].match(/−?\d,\d\d/g) ?? []).map((x) => parseFloat(x.replace('−', '-').replace(',', '.')));
  expect(1 + 2 * a * b * c - a * a - b * b - c * c).toBeGreaterThan(0);          // wyznacznik > 0 (a nie ujemny)
  const kept = text({ k: 1 }).find((r) => r.label.startsWith('zachowany'))!;
  expect(kept.text).toBe(shares[0]);
  const noStd = text({ std: false, sdmin: 10 }).find((r) => r.label === 'udział składowych (prawdziwy)')!.text;
  expect(noStd.startsWith('98,8%')).toBe(true);
});
it('podpisy w kadrze: kroki (3 ziarna, k = 1…3), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const k of [1, 2, 3]) runSteps(lesson, seed, { k }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/k${k}/${i}`)).toEqual([]));
    for (const kat of [0, 90, 180]) expect(labelProblems(runSteps(lesson, seed, { kat }, ANSWERS).views[3], AREA.kroki.W, AREA.kroki.H, `kat ${kat}`)).toEqual([]);
  }
  const variants: Array<Record<string, number | boolean>> = [{ n: 50 }, { n: 2000 }, { std: false, sdmin: 20 }, { std: false, sdmin: 1 }, { r12: 0.9, r13: 0.9, r23: -0.9 }, { r12: -0.9, r13: -0.9, r23: -0.9 }, { r12: 0, r13: 0, r23: 0 }, { k: 1 }, { k: 3 }];
  for (const p of variants) { const env = makeEnv(DEFAULT, p); expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]); }
  for (const trap of lesson.traps) for (const v of demoVariants(trap.demo!)) {
    const env = makeEnv(DEFAULT, v.params);
    expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${v.label}`)).toEqual([]);
  }
  for (const t of lesson.tasks) {
    const demo = (t as NumericTask | PredictTask).demo;
    if (!demo) continue;
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
  }
});
it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});
it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((s) => s.why));
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
it('terminy z lekcji nie padają przed wprowadzeniem', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const first = (re: RegExp): number => lesson.steps.findIndex((s, k) => re.test(richToPlain(resolveText(s.what, states[k + 1], env))));
  expect(first(/składow/)).toBe(idx('dwa-wymiary'));
  expect(first(/PCA/)).toBe(idx('obrot'));
  expect(first(/osypisko/)).toBe(idx('osypisko'));
  expect(first(/ładunek/)).toBe(idx('przepis'));
  for (let k = 0; k < idx('dwa-wymiary'); k++) expect(richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env))).not.toMatch(/składow|PCA/);
});

it('reguła łokcia kończy się liczbą składowych (ziarna 1–3 i domyślne); z3 nie opisuje sceny przed odpowiedzią', () => {
  for (const seed of [DEFAULT, 1, 2, 3]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const t = richToPlain(resolveText(lesson.steps[idx('ile')].what, states[idx('ile') + 1], env));
    expect(t).toMatch(/łokieć wskazuje (1 albo 2|2) składowe/);
    expect(t).toContain('największy');
  }
  expect(richToPlain((task('14.2-z3') as PredictTask).prompt)).toContain('zobaczysz po odpowiedzi');
});
