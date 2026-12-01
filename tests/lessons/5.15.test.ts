import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_HW, PREDICT_MIN, type State } from '../../src/lessons/5.15/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_MIN]: 2.5, [PREDICT_HW]: 'wiecej' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): NumericTask => (task('5.15-z1') as CaseStudyTask).stages.find((t) => t.id === id) as NumericTask;
const run = runSteps(lesson, DEFAULT, {}, ANSWERS);

describe('kotwice sesji wzorcowej (przeliczone pętlą, Python: 25%, 240 s, 12,5 / 14,0 ms, 87,5 / 80, 19,5 / 43,9 / 36,6%)', () => {
  // sesja: 240 s po 20 ms, 360 s po 10 ms
  const frames: number[] = [];
  for (let i = 0; i < 240 / 0.02; i++) frames.push(20);
  for (let i = 0; i < 360 / 0.01; i++) frames.push(10);
  let sumMs = 0, sumSq = 0, sumFps = 0, arenaRows = 0, arenaMs = 0;
  for (const [i, ms] of frames.entries()) { sumMs += ms; sumSq += ms * ms; sumFps += 1000 / ms; if (i < 12000) { arenaRows++; arenaMs += ms; } }
  it('wzory kroków', () => {
    const { states, env } = run;
    const val = (step: string, k = 0): number => formulasAt(idx(step), states, env)[k].result.value;
    expect(frames.length).toBe(48000);
    expect(val('wiersze')).toBeCloseTo((arenaRows / frames.length) * 10, 9);
    expect(val('waga')).toBeCloseTo(arenaMs / 1000, 9);
    expect(val('waga', 1)).toBeCloseTo(arenaMs / sumMs, 9);
    expect(val('srednie')).toBeCloseTo(sumMs / frames.length, 9);
    expect(val('srednie', 1)).toBeCloseTo(sumSq / sumMs, 9);
    expect(val('sprzet')).toBeCloseTo((0.3 / 16) / (0.25 / 25 + 0.45 / 20 + 0.3 / 16), 9);
    expect(sumFps / frames.length).toBeCloseTo(87.5, 9);
  });
  it('teksty: pytanie, odpowiedź', () => {
    const { states, env } = run;
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('12,50 ms');
    expect(q).toContain('87,5');
    expect(q).not.toContain('2,5 min');
    expect(lesson.title).toBe('2,5 minuty czy 4 minuty w Arenie?');
    const w = richToPlain(resolveText(lesson.steps[idx('sprzet')].what, states[idx('sprzet') + 1], env));
    for (const s of ['36,6%', '19,5%', '19,51 ms', '20,05 ms', '51,25']) expect(w).toContain(s);
    const a = richToPlain(resolveText(lesson.steps[idx('srednie')].what, states[idx('srednie') + 1], env)).replace(/\s/g, ' ');
    expect(a).toContain('8 400 000 / 600 000 = 14,00 ms');
  });
});

it('pokazane składniki dają pokazany wynik (ziarna 1–4)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 4; seed++) {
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

it('realistyczne trajektorie: udział wierszy Areny poniżej ważonego czasem (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const r = states[idx('sprzet') + 1].real!;
    expect(r.sessions).toBe(5);
    expect(r.rowShare).toBeLessThan(r.timeShare);
    expect(Math.abs(r.timeShare - r.truthShare)).toBeLessThan(0.02);
  }
});

it('predykcje kroków: nazwana pomyłka zawsze „daleko”', () => {
  const { states, env } = run;
  const pm = lesson.steps[idx('wiersze')].predict as PredictTask, st = states[idx('wiersze') + 1];
  expect(pm.prompt).toContain('na Tarasie');                       // odpowiedź (Arena 2,5) stoi w tytule — pytamy o Taras
  expect(pm.reveal(7.5, st, env).verdict).toBe('trafione');
  expect(pm.reveal(7.5, st, env).truthText).toBe('7,5 min');
  expect(pm.reveal(7.5, st, env).comment).toBe('Tak liczy analityk: Taras 7,5 min, Arena 2,5 min. Liczenie wierszy przesuwa 1,5 min z wolnej Areny na szybki Taras.');
  for (const g of [5.5, 5.75, 6, 6.25, 6.5, 2.5]) expect(pm.reveal(g, st, env).verdict).toBe('daleko');
  expect(pm.reveal(7, st, env).verdict).toBe('blisko');
  expect(pm.hints[1]).toMatch(/Taras zaczyna się na wierszu 12\s001 i kończy na 48\s000: ma 36\s000 wierszy\./);
  const ph = lesson.steps[idx('sprzet')].predict as PredictTask, sh = states[idx('sprzet') + 1];
  expect(ph.reveal('wiecej', sh, env).verdict).toBe('trafione');
  expect(ph.reveal('rowny', sh, env).verdict).toBe('daleko');
  expect(ph.reveal('wiecej', sh, env).truthText).toBe('36,6%');
});

it('klucze zadań i pomyłki', () => {
  const a = stage('5.15-z1a'), b = stage('5.15-z1b');
  expect(a.answer).toBeCloseTo(7200 / 31200 * 480, 9);
  expect(gradeTask(a, '110,8').correct).toBe(true);
  expect(gradeTask(a, '111 s').correct).toBe(true);
  expect(gradeTask(a, '180').correct).toBe(false);
  expect(b.answer).toBe(180);
  expect(gradeTask(b, '180 s').correct).toBe(true);
  expect(gradeTask(b, '120').correct).toBe(false);
  const z3 = task('5.15-z3') as NumericTask;
  // nowe liczby: 9 000 × 0,025 + 30 000 × 0,0125 = 600 s; 39 000 / 600 = 65 (odpowiedź lekcji 80 tu nie pasuje)
  let frames = 0, seconds = 0, fpsSum = 0;
  for (const [n, ms] of [[9000, 25], [30000, 12.5]]) { frames += n; seconds += (n * ms) / 1000; fpsSum += n * (1000 / ms); }
  expect(z3.answer).toBeCloseTo(frames / seconds, 9);
  expect(z3.answer).toBeCloseTo(65, 9);
  expect(gradeTask(z3, '65').correct).toBe(true);
  expect(gradeTask(z3, '65,4').correct).toBe(true);
  for (const w of ['80', '70,8', '60']) expect(gradeTask(z3, w).correct).toBe(false);
  expect(fpsSum / frames).toBeCloseTo(70.77, 2);
  expect(z3.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([70.77, 60]);
  expect(z3.prompt).toContain('po 25 ms');
  const trap = lesson.traps.find((t) => t.body.includes('AVG(czas_klatki_ms)'))!;
  expect(trap.body).toContain('`1000 / AVG(czas_klatki_ms)`');
  expect(trap.body).toMatch(/1\s000 \/ 12,50 = 80\./);
  const z2 = task('5.15-z2') as PredictTask, env = makeEnv(DEFAULT, {});
  const st = z2.demo!.init(env);
  expect(z2.reveal(42, st, env).verdict).toBe('trafione');
  expect(z2.reveal(42, st, env).truthText).toBe('42,1%');
  for (const g of [48, 50, 52]) expect(z2.reveal(g, st, env).verdict).toBe('daleko');
  const z4 = task('5.15-z4') as ChoiceTask;
  expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['strefy', 'chwila', 'sprzet']);
  const z5 = task('5.15-z5') as FindErrorTask;
  expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
  expect(z5.segments[0].text).toContain('36,6%');
});

it('piaskownica: równe czasy klatek i zapis co 0,1 s wyrównują metody; skraje bez NaN', () => {
  const sb = lesson.sandbox;
  const at = (p: Record<string, unknown>): ReturnType<typeof sb.init> => sb.init(makeEnv(DEFAULT, p as never));
  const eq = at({ msA: 15, msT: 15 }).sess;
  expect(eq.rowShareA).toBeCloseTo(eq.timeShareA, 9);
  expect(eq.meanMsRows).toBeCloseTo(eq.meanMsTime, 9);
  const iv = at({ interval: true }).sess;
  expect(iv.rowShareA).toBeCloseTo(iv.truthShareA, 9);
  const def = at({}).sess;
  expect(def.wTimeA).toBeCloseTo(240, 9);
  expect(def.rowTimeA).toBeCloseTo(150, 9);
  for (const arenaMin of [0, 10]) for (const ms of [5, 50]) for (const interval of [false, true]) {
    const d = at({ arenaMin, msA: ms, msT: 55 - ms, interval, hw: '0' });
    for (const r of sb.readouts!(d, makeEnv(DEFAULT, {}))) expect(r.text, r.label).not.toMatch(/NaN|Infinity/);
  }
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, scena zadania', () => {
  const out: string[] = [];
  run.views.forEach((v, i) => out.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)));
  for (const arenaMin of [0, 4, 10]) for (const interval of [false, true]) for (const weighted of [false, true]) for (const [msA, msT] of [[50, 5], [5, 50], [20, 10]]) {
    const env = makeEnv(DEFAULT, { arenaMin, interval, weighted, msA, msT });
    out.push(...labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${arenaMin}/${interval}/${weighted}/${msA}`));
  }
  for (const t of lesson.traps) for (const fix of [false, true]) {
    const env = makeEnv(DEFAULT, { fix });
    out.push(...labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${fix}`));
  }
  const z2 = task('5.15-z2') as PredictTask, env = makeEnv(DEFAULT, {});
  out.push(...labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2'));
  expect(out).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env, views } = run;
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
  const { states, env } = run;
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
