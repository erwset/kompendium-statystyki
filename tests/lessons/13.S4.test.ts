import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_CENSOR, PREDICT_DID, didVerdict, type State } from '../../src/lessons/13.S4/lesson';
import { DEFAULT_CONFIG, TAU, dataOf, expectedToday, factsOf, lessonFacts, range } from '../../src/lessons/13.S4/model';
import { Z2_ANSWER, Z3_TRUTH, z3Verdict } from '../../src/lessons/13.S4/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_CENSOR]: 'zaniza', [PREDICT_DID]: 4 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const r1 = (v: number): number => Math.round(10 * v) / 10;

it('model: stała 5,59 i oczekiwane „wrócił do dziś” ze specyfikacji (numpy)', () => {
  expect(TAU).toBeCloseTo(5.5876, 3);
  expect(expectedToday(30, range(29, 56))).toBeCloseTo(41.949, 2);
  expect(expectedToday(36, range(1, 28))).toBeCloseTo(41.277, 2);
  expect(expectedToday(24, range(29, 56))).toBeCloseTo(33.559, 2);
  expect(expectedToday(26, range(1, 28))).toBeCloseTo(29.811, 2);
  expect(Z3_TRUTH).toBeCloseTo(33.530, 2);
});

it('poprawki recenzji: prawda zależna od horyzontu, odmiana, pułapka 1 nie zdradza zadania 3', () => {
  const sb = lesson.sandbox;
  const truthAt = (h: number): string => {
    const env = makeEnv(DEFAULT, { horizon: h });
    return sb.readouts!(sb.init(env), env).map((r) => `${r.label}: ${r.text}`).find((t) => t.startsWith('prawda'))!;
  };
  // 4 × 1,4 × (1 − e^(−h / 5,59)): h = 1 → 0,92; h = 7 → 4,0; h = 14 → 5,14
  expect(truthAt(1)).toBe('prawda: efekt samouczka na D1 (punkty procentowe): +0,9');
  expect(truthAt(7)).toBe('prawda: efekt samouczka na D7 (punkty procentowe): +4,0');
  expect(truthAt(14)).toBe('prawda: efekt samouczka na D14 (punkty procentowe): +5,1');
  const hz = sb.params.find((p) => p.id === 'horizon')!;
  expect(hz.format!(1)).toBe('1 dzień');
  expect(hz.format!(7)).toBe('7 dni');
  const pd = lesson.steps.find((s) => s.predict?.id === PREDICT_DID)!.predict as PredictTask;
  const fmt = (pd.input as { format: (v: number) => string }).format;
  expect(fmt(4)).toBe('4 punkty procentowe');
  expect(fmt(5)).toBe('5 punktów procentowych');
  expect(fmt(1)).toBe('1 punkt procentowy');
  expect(fmt(3.5)).toBe('3,5 punktu procentowego');
  const t1 = lesson.traps[0];
  expect(t1.body).toContain('24,2% przy eksporcie z dnia 7');
  expect(t1.body + (t1.watch ?? '')).not.toMatch(/dnia 14|na 14\b|33,5/);
  const pc = lesson.steps[0].predict as PredictTask;
  expect(pc.hints.join(' ')).not.toMatch(/kohort/);
  expect(task('13.S4-z3').explanation).toContain('ten sam wskaźnik dla graczy „po”');
});

it('przeliczenie inną drogą: D7 i różnica w różnicach pętlą z surowych graczy (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const data = dataOf(DEFAULT_CONFIG, env), pct: number[] = [], ns: number[] = [];
    for (const p of [data.pc, data.vr]) for (const after of [false, true]) {
      let x = 0, n = 0;
      for (let i = 0; i < p.day.length; i++) {
        const d = p.day[i];
        if (after ? d < 0 || d > 20 : d >= 0) continue;
        n++; if (p.t[i] <= 7) x++;
      }
      pct.push(r1((100 * x) / n)); ns.push(n);
    }
    const did = r1(r1(pct[1] - pct[0]) - r1(pct[3] - pct[2]));
    const fs = formulasAt(idx('roznica'), states, env);
    expect(fs[0].result.value).toBeCloseTo(did, 9);
    let v = 0; pct.forEach((q, i) => { v += ((q / 100) * (1 - q / 100)) / ns[i]; });
    const sePts = Math.round(1e4 * Math.sqrt(v)) / 100, se = fs[1].expr[2];
    expect(typeof se === 'string' ? NaN : se.value).toBeCloseTo(sePts, 9);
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
});

it('zdania o danych prawdziwe przy każdym ziarnie (1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const f = lessonFacts(makeEnv(seed, {}));
    // najmłodsza kohorta ma mniej „do dziś” niż najstarsza
    expect(f.weeks.pc[7].today!).toBeLessThan(f.weeks.pc[0].today!);
    // „Krzywa Kaplana–Meiera daje bliski wynik”
    expect(Math.abs(f.km.pc.a! - f.cells!.pc.a.pct)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(f.km.pc.b! - f.cells!.pc.b.pct)).toBeLessThanOrEqual(1.5);
    // przedział różnicy w różnicach szerszy niż sam PC
    expect(f.did!.half).toBeGreaterThan(f.naive!.half);
    expect(f.trends!.gaps).toHaveLength(4);
  }
});

it('przebieg domyślny: ziarno spełnia kryteria specyfikacji', () => {
  const f = lessonFacts(makeEnv(DEFAULT, {})), d = f.did!;
  expect(d.did).toBeGreaterThanOrEqual(3); expect(d.did).toBeLessThanOrEqual(5);
  expect(Math.abs(f.fake!.did)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(f.vet!.did)).toBeLessThanOrEqual(1.5);
  expect(f.trends!.lo).toBeLessThanOrEqual(0); expect(f.trends!.hi).toBeGreaterThanOrEqual(0);
  expect(f.today.pc.a.pct).toBeLessThan(f.today.pc.b.pct);          // panel: „bez zmian / mały spadek”
  expect(f.today.vr.a.pct).toBeLessThan(f.today.vr.b.pct);
  expect(d.chC).toBeGreaterThanOrEqual(1);                           // VR wyraźnie zyskał (ferie)
  expect(Math.abs(f.adShare.ch)).toBeLessThanOrEqual(1.5);
  expect(d.half).toBeCloseTo(2.6, 1);
});

it('predykcje: nazwane pomyłki zawsze „daleko” (ziarna 1–20)', () => {
  const pc = lesson.steps[idx('panel')].predict as PredictTask, pd = lesson.steps[idx('roznica')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), f = lessonFacts(env), d = f.did!;
    expect(pc.reveal('nic', states[idx('panel') + 1], env).verdict).toBe('daleko');
    expect(pc.reveal('zaniza', states[idx('panel') + 1], env).verdict).toBe('trafione');
    if (Math.abs(d.chT - d.did) > 0.5) expect(pd.reveal(d.chT, states[idx('roznica') + 1], env).verdict).toBe('daleko');
    expect(pd.reveal(d.did, states[idx('roznica') + 1], env).verdict).toBe('trafione');
  }
  expect(didVerdict(5.5, 4, 6)).toBe('daleko');
  expect(didVerdict(5, 4, 7)).toBe('blisko');
  for (const g of [36, 41, 41.5]) expect(z3Verdict(g)).toBe('daleko');
  expect(z3Verdict(34)).toBe('trafione');
  expect(z3Verdict(30.5)).toBe('blisko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const study = task('13.S4-z1') as CaseStudyTask;
  const [s1, s2] = study.stages as NumericTask[];
  expect(s1.answer).toBe(4);
  expect(gradeTask(s1, '4').correct).toBe(true);
  expect(gradeTask(s1, '7').correct).toBe(false);
  expect(s2.answer).toBeCloseTo(2.6617, 3);
  expect(gradeTask(s2, '2,66').correct).toBe(true);
  expect(gradeTask(s2, '1,36').correct).toBe(false);
  const z2 = task('13.S4-z2') as NumericTask;
  expect(Z2_ANSWER).toBeCloseTo(6285.714, 2);
  expect(gradeTask(z2, '6286').correct).toBe(true);
  expect(gradeTask(z2, '6000').correct).toBe(false);
  expect(gradeTask(z2, '8000').correct).toBe(false);
});

it('pułapki: ferie tylko na PC zawyżają wynik, reklamy go zaniżają (8 ziaren)', () => {
  let up = 0, flagged = 0, down = 0, shareUp = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const env = makeEnv(seed, {}), base = factsOf(DEFAULT_CONFIG, env);
    const hol = factsOf({ ...DEFAULT_CONFIG, holidayPcOnly: true }, env), ads = factsOf({ ...DEFAULT_CONFIG, ads: true }, env);
    const dh = hol.did!.did - base.did!.did, da = ads.did!.did - base.did!.did;
    if (dh >= 0.5 && dh <= 3.5) up++;
    if (hol.vet!.lo > 0) flagged++;
    if (da <= -0.5 && da >= -3.5) down++;
    if (ads.adShare.a - ads.adShare.b >= 15) shareUp++;
  }
  expect(up).toBeGreaterThanOrEqual(6); expect(flagged).toBeGreaterThanOrEqual(5);
  expect(down).toBeGreaterThanOrEqual(6); expect(shareUp).toBe(8);
  // pokaz 1: eksport 28 → 14 obniża „do dziś” PC po
  const env = makeEnv(DEFAULT, {}), e14 = factsOf({ ...DEFAULT_CONFIG, exportDay: 14 }, env), e28 = factsOf(DEFAULT_CONFIG, env);
  expect(e14.today.pc.a.pct).toBeLessThan(e28.today.pc.a.pct - 4);
});

it('piaskownica: domyślne ustawienia dają liczby kroków; skraje bez NaN', () => {
  const env = makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])));
  const st = lesson.sandbox.init(env), r = lesson.sandbox.readouts!(st, env);
  const f = lessonFacts(makeEnv(DEFAULT, {}));
  expect(r.find((x) => x.label.startsWith('różnica w różnicach'))!.text).toContain(`± ${f.did!.half.toFixed(1).replace('.', ',')}`);
  for (const params of <Params[]>[{ exportDay: 7, horizon: 7 }, { exportDay: 7, horizon: 14 }, { exportDay: 56, horizon: 1 }, { volume: 0.25, tutorial: -4, holiday: -3 }, { volume: 2, tutorial: 10, holiday: 5, ads: true }]) {
    const e = makeEnv(DEFAULT, params), s = lesson.sandbox.init(e);
    for (const x of lesson.sandbox.readouts!(s, e)) expect(x.text, JSON.stringify(params)).not.toMatch(/NaN|undefined|Infinity/);
  }
});

describe('podpisy w kadrze', () => {
  it('kroki (3 ziarna), piaskownica, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const params of <Params[]>[{}, { exportDay: 7 }, { exportDay: 56, horizon: 14 }, { horizon: 1 }, { tutorial: 10, holiday: 5, volume: 0.25 }, { tutorial: -4, holiday: -3 }]) {
      const env = makeEnv(DEFAULT, params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const p = trap.demo!.params[0];
      const values = p.kind === 'toggle' ? [false, true] : [7, 14, 28, 56];
      for (const v of values) {
        const env = makeEnv(DEFAULT, { [p.id]: v });
        expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}=${v}`)).toEqual([]);
      }
    }
    const z3 = task('13.S4-z3') as PredictTask, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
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

it('teksty: bez „pkt”, odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts: string[] = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  const addTask = (t: Task): void => {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
    if (t.kind === 'dobierz-metode') for (const s of t.scenarios) texts.push(s.text, s.why);
    if (t.kind === 'znajdz-blad') for (const s of t.segments) texts.push(s.text, s.why);
    if (t.kind === 'studium') { texts.push(t.intro); t.stages.forEach(addTask); }
  };
  lesson.tasks.forEach(addTask);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const text of texts) {
    expect(text).not.toMatch(/\bpkt\b|p\.p\./);
    for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  }
  expect(richToPlain(resolveText(lesson.steps[idx('roznica')].what, states[idx('roznica') + 1], env))).toContain('1,96 × ');
});
