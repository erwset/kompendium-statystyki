import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, LiveFormula, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ARENA, PREDICT_FIRST, type State } from '../../src/lessons/13.S3/lesson';
import { DOORS_GALERIA_MEAN, HOL_BEFORE, TARAS_MEAN_AFTER, clean, drawData, permOf } from '../../src/lessons/13.S3/model';
import { unitsCase } from '../../src/lessons/13.S3/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_FIRST]: 'nietypowe', [PREDICT_ARENA]: 'nie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('13.S3-z1') as CaseStudyTask).stages.find((t) => t.id === id)!;
const TAR = 3, GAL = 1, WAR = 2, ARE = 5, HOL = 0;
const ZONES = ['hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena'];

/** Niezależne przeliczenie z surowego stanu: udział z pokazanych minut i odsetek wyjść z sekwencji. */
function shareFromRaw(zt: number[][], dur: number[], z: number): number {
  let a = 0, t = 0;
  for (let i = 0; i < zt.length; i++) { a += zt[i][z]; t += dur[i]; }
  return Math.round((1000 * Math.round(a / 60)) / Math.round(t / 60)) / 10;
}

it('przeliczenie inną drogą: udziały, odsetek wyjść, mediana z zakończonych (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const data = drawData(env), b = data.before, a = data.afterRaw;
    const n = a.n - 1;   // ostatnia sesja = tester
    const fs = formulasAt(idx('udzial'), states, env);
    expect(fs[0].result.value).toBeCloseTo(shareFromRaw(b.zt, b.dur, TAR) / 100, 12);
    expect(fs[1].result.value).toBeCloseTo(shareFromRaw(a.zt.slice(0, n), a.dur.slice(0, n), TAR) / 100, 12);
    let hol = 0, holTar = 0;
    for (const seq of a.seqs.slice(0, n)) for (let k = 1; k < seq.length; k++) if (seq[k - 1] === HOL) { hol++; if (seq[k] === TAR) holTar++; }
    expect(formulasAt(idx('przeplywy'), states, env)[0].result.value).toBeCloseTo(holTar / hol, 12);
    expect(a.zt[n]).toEqual([0, 0, 0, 21600, 0, 0]);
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
    // bilans: przyrost Tarasu = suma wkładów (z zaokrągleniami) — pokazane liczby
    const bal = formulasAt(idx('bilans'), states, env)[0];
    let v = 0, sign = 1;
    for (const t of bal.expr) { if (t === '−') sign = -1; else if (t === '+') sign = 1; else if (typeof t !== 'string') { v += sign * t.value; sign = 1; } }
    expect(v).toBeCloseTo(bal.result.value, 9);
  }
});

describe('twierdzenia na wielu ziarnach', () => {
  it('Taras zyskuje istotnie, Galeria traci; Arena w szumie w ≥ 18 z 20 ziaren; drzwi Galeria–Taras zawsze puste', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let arenaNoise = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const data = drawData(env), p = permOf(data, env);
      expect(p.rejected[TAR], `ziarno ${seed}`).toBe(true);
      expect(p.obs[TAR]).toBeGreaterThan(0);
      expect(p.obs[GAL]).toBeLessThan(0);
      if (!p.rejected[ARE]) arenaNoise++;
      expect(p.half[ARE]).toBeGreaterThan(p.half[TAR]);
      const seqs = clean(data.afterRaw).seqs.concat(data.before.seqs);
      for (const q of seqs) for (let k = 1; k < q.length; k++) expect(q[k - 1] === GAL && q[k] === TAR).toBe(false);
      // Hol → Taras rośnie, Hol → Galeria spada (zdania kroku 6 i odpowiedzi)
      const v = lesson.view(states[idx('przeplywy') + 1], makeEnv(seed, {}));
      expect(v.overlays?.length).toBe(1);
    }
    expect(arenaNoise).toBeGreaterThanOrEqual(18);
  });
  it('przebieg domyślny: kryteria ziarna', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const p = permOf(drawData(env), env);
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(p.rejected[TAR] && p.rejected[GAL] && !p.rejected[ARE]).toBe(true);
    const f = formulasAt(idx('bilans'), states, env)[0];
    expect(f.result.value).toBeGreaterThanOrEqual(4.5);
    expect(f.result.value).toBeLessThanOrEqual(5.7);
    expect(what('udzial')).toMatch(/Galeria \d+,\d% → \d+,\d%/);
    expect(what('mapa')).toContain('(ciemniejsza)');
    expect(what('przeplywy')).toContain('z Galerii na Taras: 0 przejść');
    // zasięg szumu Galerii mniejszy niż jej zmiana (zdanie zadania 5, fragment s2)
    expect(Math.abs(p.obs[GAL])).toBeGreaterThan(p.half[GAL]);
    expect(Math.abs(p.obs[ARE])).toBeLessThan(p.half[ARE]);
  });
});

it('odpowiedź i bilans zgodne z wynikiem testu Holma (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const names: Record<number, string> = { [GAL]: 'Galerii', [WAR]: 'Warsztatu' };
  let noiseSeen = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const p = permOf(drawData(env), env);
    const answer = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env));
    for (const z of [GAL, WAR]) {
      if (!p.rejected[z]) { expect(answer, `ziarno ${seed}`).toMatch(new RegExp(`Zmiana ${names[z]} \\([^)]*\\) mieści się w szumie`)); noiseSeen++; }
      else expect(answer, `ziarno ${seed}`).toMatch(new RegExp(`(${z === GAL ? 'Galeria' : 'Warsztat'}) (traci|zyskał\\w*) istotnie`));
      if (p.rejected[z]) expect(answer.includes(`Zmiana ${names[z]} (`)).toBe(false);
    }
    const bilans = richToPlain(resolveText(lesson.steps[idx('bilans')].what, states[idx('bilans') + 1], env));
    expect(bilans.includes('choć z Tarasu nie ma do niego'), `ziarno ${seed}`).toBe(p.obs[WAR] < 0);
    const bal = formulasAt(idx('bilans'), states, env)[0];
    expect(bal.expr.some((t) => typeof t !== 'string' && t.label === 'zaokrąglenia')).toBe(false);
    expect(bal.result.value).toBeCloseTo(Math.round(100 * p.obs[TAR]) / 100, 9);
    // wkłady w kolejności Galeria, Warsztat, Arena, Tunel, Hol; każdy różni się od dokładnej straty o mniej niż 0,01
    let sign = 1, k = 0;
    for (const t of bal.expr) {
      if (t === '−') sign = -1; else if (t === '+') sign = 1;
      else if (typeof t !== 'string') { expect(Math.abs(sign * t.value + p.obs[[GAL, WAR, ARE, 4, HOL][k]])).toBeLessThan(0.01 + 1e-9); k++; sign = 1; }
    }
    expect(k).toBe(5);
  }
  expect(noiseSeen).toBeGreaterThan(0);
});

it('poprawki recenzji: pułapka 1 przy domyślnym ziarnie, odmiana wizyt, studium 1,0', () => {
  const t1 = lesson.traps[0], demo = t1.demo as Demo<unknown>;
  const gal = (open: boolean): string => { const env = makeEnv(DEFAULT, { drzwi: open }); return demo.readouts!(demo.init(env), env)[0].text; };
  const num = (t: string): number => Number(t.split(' ')[0].replace('−', '-').replace('+', '').replace(',', '.'));
  expect(num(gal(true)) - num(gal(false))).toBeGreaterThan(1);
  const t3 = lesson.traps[2], d3 = t3.demo as Demo<unknown>, env3 = makeEnv(DEFAULT, { jednostka: 'wizyty' });
  expect(d3.readouts!(d3.init(env3), env3)[0].text).toMatch(/\d (wizyta|wizyty|wizyt)$/);
  expect(d3.readouts!(d3.init(env3), env3)[0].text).not.toMatch(/[234] wizyt$/);
  const intro = (task('13.S3-z1') as CaseStudyTask).intro;
  expect(intro).toContain('błąd różnicy 1,0 punktu procentowego');
  expect((stage('13.S3-z1-e3') as NumericTask).hints[2]).toContain('1,96 × 1,0 = 4,36');
});

it('predykcje: werdykty i typowa pomyłka nigdy „blisko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const first = lesson.steps[idx('mapa')].predict as PredictTask, arena = lesson.steps[idx('test')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s2 = states[idx('tester') + 1], s4 = states[idx('test') + 1];
    expect(first.reveal('nietypowe', s2, env).verdict).toBe('trafione');
    expect(first.reveal('test', s2, env).verdict).toBe('daleko');
    expect(first.reveal('jednostki', s2, env).verdict).toBe('blisko');
    const truth = permOf(drawData(env), env).rejected[ARE] ? 'tak' : 'nie';
    expect(arena.reveal(truth, s4, env).verdict).toBe('trafione');
    expect(arena.reveal(truth === 'tak' ? 'nie' : 'tak', s4, env).verdict).toBe('daleko');
  }
});

describe('zadania', () => {
  it('studium: klucze, pomyłki, zaokrąglony wpis', () => {
    const e1 = stage('13.S3-z1-e1') as NumericTask, e3 = stage('13.S3-z1-e3') as NumericTask;
    expect(e1.answer).toBeCloseTo(-2.864, 9);
    expect(gradeTask(e1, '-2,86').correct).toBe(true);
    expect(gradeTask(e1, '-2,0').correct).toBe(false);
    expect(e3.answer).toBeCloseTo(4.36, 9);
    expect(gradeTask(e3, '4,36').correct).toBe(true);
    expect(gradeTask(e3, '3,4').correct).toBe(false);
    expect((stage('13.S3-z1-e2') as ChoiceTask).options.filter((o) => o.correct).map((o) => o.id)).toEqual(['szum']);
    expect((stage('13.S3-z1-e4') as ChoiceTask).options.filter((o) => o.correct).map((o) => o.id)).toEqual(['warsztat']);
  });
  it('tester w udziale: 17,1%', () => {
    const z2 = task('13.S3-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo((100 * 1250) / 7300, 9);
    expect(gradeTask(z2, '17,1%').correct).toBe(true);
    expect(gradeTask(z2, '13,6').correct).toBe(false);
    expect(gradeTask(z2, '17,9').correct).toBe(false);
  });
  it('drzwi Galeria–Taras: średnia z 16 światów zgodna ze stałą, ziarno domyślne dodatnie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task('13.S3-z3') as PredictTask, demo = z3.demo as Demo<unknown>;
    const env = makeEnv(DEFAULT, {}), st = demo.init(env);
    expect(z3.reveal('mniej', st, env).verdict).toBe('trafione');
    expect(z3.reveal('wiecej', st, env).verdict).toBe('daleko');
    expect(richToPlain(z3.reveal('mniej', st, env).truthText)).toMatch(/średnio −0,4 → \+1,0 punktu procentowego \(w tym losowaniu −?\+?\d,\d → \+\d,\d\)/);
    expect(z3.prompt).toContain('W tym samym świecie bez drzwi');
    expect(z3.hints.join(' ')).not.toMatch(/wybor\w* w Holu|tyle co przed buildem/);
    const share = (p: { zt: number[][]; dur: number[] }, z: number): number => shareFromRaw(p.zt, p.dur, z);
    let sum = 0;
    const W = 16;
    for (let seed = 900; seed < 900 + W; seed++) {
      const d = drawData(makeEnv(seed, {}), 400, HOL_BEFORE.taras, TARAS_MEAN_AFTER, true), a = clean(d.afterRaw);
      sum += share(a, GAL) - share(d.before, GAL);
    }
    expect(Math.abs(sum / W - DOORS_GALERIA_MEAN)).toBeLessThan(3 * (1.18 / Math.sqrt(W)));
  });
  it('dobierz metodę i znajdź błąd', () => {
    const z4 = task('13.S3-z4') as MethodTask, z5 = task('13.S3-z5') as FindErrorTask;
    expect(z4.scenarios.map((s) => s.correct)).toEqual(['sesje', 'km', 'sesje', 'sesje']);
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3', 's5']);
    expect(z5.segments[0].text).toMatch(/urósł \d,\d raza/);
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox as Demo<unknown>;
  for (const params of [{}, { n: 100, holTaras: 0.25, tarasMean: 30, tester: true, drzwi: true, mapa: 'minuty' }, { n: 800, holTaras: 0.45, tarasMean: 80, mapa: 'udzial' }]) {
    const env = makeEnv(DEFAULT, { holTaras: 0.33, tarasMean: 48, n: 400, tester: false, drzwi: false, mapa: 'roznica', ...params });
    const t0 = performance.now(), st = sb.init(env);
    expect(performance.now() - t0).toBeLessThan(600);
    expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo as Demo<unknown>;
    const p0 = demo.params[0];
    const values = p0.kind === 'toggle' ? [false, true] : p0.options!.map((o) => o.value);
    for (const v of values) for (const w of demo.params.length > 1 ? [false, true] : [false]) {
      const params: Record<string, unknown> = { [p0.id]: v };
      if (demo.params[1]) params[demo.params[1].id] = w;
      const env = makeEnv(DEFAULT, params as never), t0 = performance.now(), st = demo.init(env);
      expect(performance.now() - t0, `${trap.id} ${String(v)}`).toBeLessThan(600);
      expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${String(v)}`)).toEqual([]);
    }
  }
  const demo = (task('13.S3-z3') as PredictTask).demo as Demo<unknown>, env = makeEnv(DEFAULT, {});
  expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, 'zadanie 3')).toEqual([]);
});

it('pułapka 3: tasowanie wizyt daje węższy zasięg szumu Areny niż tasowanie sesji', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const h = (units: string): number => unitsCase({ seed: DEFAULT, units }).perm.half[ARE];
  expect(h('wizyty')).toBeLessThan(0.7 * h('sesje'));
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

it('odpowiedź nie przypisuje zmiany decyzji w Holu jednej z dwóch zmian buildu', () => {
  const why = lesson.steps[idx('odpowiedz')].why as string;
  expect(why).toContain('te dane nie rozstrzygają');
  expect(why).not.toMatch(/wpływa drogowskaz/);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const all = (t: Task): void => {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
    if (t.kind === 'dobierz-metode') for (const s of t.scenarios) texts.push(s.text, s.why);
    if (t.kind === 'studium') { texts.push(t.intro); t.stages.forEach(all); }
  };
  lesson.tasks.forEach(all);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(ZONES.length).toBe(6);
  expect(WAR).toBe(2);
});
