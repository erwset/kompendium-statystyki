import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_BUILD, analysisOf, compareDay, type State } from '../../src/lessons/12.10/lesson';
import type { Player } from '../../src/lessons/12.10/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_BUILD]: 'niewiadomo' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('12.10-z1') as CaseStudyTask).stages.find((t) => t.id === id)!;
const textAt = (seed: number, id: string, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

/** Niezależne przeliczenie z surowych graczy: okno, powrót widoczny, Kaplan–Meier pętlą po dniach. */
function recount(players: readonly Player[], exportDay: number, horizon: number) {
  const rows = players.map((p) => {
    const w = exportDay - p.start, back = p.returnAfter !== null && p.returnAfter <= w;
    return { w, back, t: back ? (p.returnAfter as number) : w };
  });
  let s = 1;
  for (let d = 1; d <= horizon; d++) {
    const atRisk = rows.filter((r) => r.t >= d).length, ret = rows.filter((r) => r.back && r.t === d).length;
    if (atRisk > 0) s *= 1 - ret / atRisk;
  }
  const mature = rows.filter((r) => r.w >= horizon);
  return {
    today: rows.filter((r) => r.back).length / rows.length,
    km: 1 - s,
    mature: mature.filter((r) => r.back && r.t <= horizon).length / mature.length,
    matureN: mature.length,
  };
}

it('przeliczenie inną drogą (3 ziarna): do dziś, dojrzali, Kaplan–Meier w dniu 7', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('krzywa') + 1], a = analysisOf(s);
    const r15 = recount(s.p15, 38, 7), r16 = recount(s.p16, 38, 7);
    expect(a.today15).toBeCloseTo(r15.today, 12);
    expect(a.today16).toBeCloseTo(r16.today, 12);
    expect(a.curve15[7].retention).toBeCloseTo(r15.km, 12);
    expect(a.curve16[7].retention).toBeCloseTo(r16.km, 12);
    expect(a.mature16.value).toBeCloseTo(r16.mature, 12);
    expect(a.mature16.count).toBe(r16.matureN);
    expect(a.mature15.count).toBe(600);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const params of [{}, { dzien: 3 }, { dzien: 14 }] as Params[]) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of step.formulas?.(states[k + 1], env) ?? []) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(10);
    }
  }
});

it('twierdzenia kroków prawdziwe na ziarnach 1–30', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let worse = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const a = analysisOf(states[0]);
    if (a.today16 < a.today15) worse++;
    // dzień porównania: ≥ 30 narażonych w 1.6 do lastOk16, dzień później już nie (albo koniec osi)
    expect(a.curve16[a.lastOk16].atRisk).toBeGreaterThanOrEqual(30);
    if (a.lastOk16 < 14) expect(a.curve16[a.lastOk16 + 1].atRisk).toBeLessThan(30);
    expect(a.lastOk16).toBeGreaterThanOrEqual(7);
    expect(compareDay(a, { ...env, params: { ...env.params, dzien: 14 } }).day).toBe(a.lastOk16);
    // „Krzywa 1.6 kończy się w dniu …: dalej nikt nie był obserwowany”
    expect(a.curve16[a.last16].atRisk).toBeGreaterThan(0);
    if (a.last16 < 14) expect(a.curve16[a.last16 + 1].atRisk).toBe(0);
    // krok 2: liczba dojrzałych 1.6 = gracze ze startem do dnia 31
    expect(a.mature16.count).toBe(states[0].p16.filter((p) => p.start <= 31).length);
  }
  expect(worse).toBeGreaterThanOrEqual(25);
});

it('przebieg domyślny: „do dziś” daje 1.6 co najmniej 8 punktów mniej, krzywa w dniu 7 — więcej, przedział obejmuje zero', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const a = analysisOf(states[states.length - 1]);
  expect(a.today16 - a.today15).toBeLessThanOrEqual(-0.08);
  const c16 = a.curve16[7], c15 = a.curve15[7];
  expect(c16.retention).toBeGreaterThan(c15.retention);
  expect(c16.upper - c16.lower).toBeLessThan(a.mature16.upper - a.mature16.lower);
  const text = textAt(DEFAULT, 'odpowiedz');
  expect(text).toContain('przedział obejmuje zero');
  expect(text).toContain('75%');
  expect(textAt(DEFAULT, 'krzywa')).not.toContain('nie wyszedł węższy');
});

it('predykcje: nazwana pomyłka zawsze „daleko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('okno')].predict as PredictTask, z3 = task('12.10-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(p.reveal('15', states[idx('okno') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('niewiadomo', states[idx('okno') + 1], env).verdict).toBe('trafione');
    const e = makeEnv(seed, {}), st = z3.demo!.init(e), a = analysisOf({ phase: 0, ...(st as Omit<State, 'phase'>) });
    expect(z3.reveal(Math.round(100 * a.today16), st, e).verdict).toBe('daleko');
    expect(z3.reveal(39, st, e).verdict).toBe('daleko');
  }
});

describe('klucze odpowiedzi', () => {
  it('studium i lejek', () => {
    const e1 = stage('12.10-z1-e1') as NumericTask, e2 = stage('12.10-z1-e2') as NumericTask, z2 = task('12.10-z2') as NumericTask;
    expect(e1.answer).toBeCloseTo(40, 9);
    expect(e2.answer).toBeCloseTo(50, 9);
    expect(z2.answer).toBeCloseTo(18, 9);
    expect(gradeTask(e1, '40%').correct).toBe(true);
    expect(gradeTask(e2, '50').correct).toBe(true);
    expect(gradeTask(e2, '57,1').correct).toBe(false);
    expect(gradeTask(e2, '40').correct).toBe(false);
    expect(gradeTask(z2, '18%').correct).toBe(true);
    expect(gradeTask(z2, '58,3').correct).toBe(false);
    const e3 = stage('12.10-z1-e3') as ChoiceTask;
    expect(richToPlain(e3.options.find((o) => o.id === 'wdrazamy')!.why)).toContain('6,5 punktu');
  });
  it('znajdź błąd: przedział z pokazanych liczb', () => {
    const z5 = task('12.10-z5');
    expect(JSON.stringify(z5)).toContain('od −1,8 do 11,2');
  });
});

it('podpisy w kadrze: kroki (3 ziarna, przełączniki), piaskownica na skrajach, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of [{}, { dojrzali: false, dzien: 14 }, { dzien: 1 }] as Params[]) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    }
  }
  const sb = lesson.sandbox;
  const variants: Array<Record<string, number | string>> = [{}, { eksport: 30 }, { eksport: 60, dolaczenia: 20 }, { n: 100 }, { n: 5000 }, { horyzont: 1 }, { horyzont: 14 },
    { share15: 0.8, share16: 0.8, mean: 1 }, { mean: 10 }, { metoda: 'today' }, { metoda: 'within' }, { metoda: 'mature', eksport: 30 }];
  for (const p of variants) {
    const env = makeEnv(DEFAULT, p);
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const settings = trap.id === 'do-dzis' ? [{ eksport: 38 }, { eksport: 60 }] : [{ odwiedziny: false, inne: 0 }, { odwiedziny: true, inne: 300 }];
    for (const p of settings) {
      const env = makeEnv(DEFAULT, p);
      expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(p)}`)).toEqual([]);
    }
  }
  const z3 = task('12.10-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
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

it('piaskownica: ustawienia domyślne = dane kroków; dzień 60 — trzy metody „w ciągu N” zgodne', () => {
  const sb = lesson.sandbox, { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const d = sb.init(makeEnv(DEFAULT, {})) as { p15: Player[]; p16: Player[] };
  expect(d.p15).toEqual(states[0].p15);
  expect(d.p16).toEqual(states[0].p16);
  const env60 = makeEnv(DEFAULT, { eksport: 60 }), r = sb.readouts!(sb.init(env60), env60);
  for (const b of ['build 1.5', 'build 1.6']) {
    const v = (m: string): string => r.find((x) => x.label === `${b}: ${m}`)!.text;
    expect(v('tylko dojrzali')).toBe(v('Kaplan–Meier'));
    expect(v('w ciągu N dni, urwani jako niepowracający')).toBe(v('Kaplan–Meier'));
  }
  const env30 = makeEnv(DEFAULT, { eksport: 30 }), r30 = sb.readouts!(sb.init(env30), env30);
  expect(r30.find((x) => x.label === 'build 1.6: Kaplan–Meier')!.text).toBe('brak danych');
  expect(r30.find((x) => x.label === 'build 1.6: tylko dojrzali')!.text).toBe('brak danych');
});

it('pułapka 1: przy dniu 45 ranking „do dziś” się odwraca (ziarno domyślne)', () => {
  const demo = lesson.traps[0].demo!;
  const rank = (e: number): string => { const env = makeEnv(DEFAULT, { eksport: e }); return demo.readouts!(demo.init(env), env).find((x) => x.label === 'ranking „do dziś”')!.text; };
  expect(rank(38)).toBe('build 1.5 wyżej');
  expect(rank(45)).toBe('build 1.6 wyżej');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const all = lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...t.stages] : [t]));
  for (const t of all) texts.push(t.prompt, t.explanation, ...t.hints);
  let n = 0;
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); n++; }
  expect(n).toBeGreaterThanOrEqual(10);
});

it('werdykt kroku 8 zgodny z przedziałem na ziarnach 1–20', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const a = analysisOf(states[states.length - 1]);
    const t = textAt(seed, 'odpowiedz');
    const c16 = Math.round(1000 * a.curve16[7].retention) / 10, c15 = Math.round(1000 * a.curve15[7].retention) / 10;
    expect(t).toContain(`1.6 — ${c16.toFixed(1).replace('.', ',')}%`);
    expect(t).toContain(`1.5 — ${c15.toFixed(1).replace('.', ',')}%`);
  }
});

it('poprawki po recenzji: odmiana, scena predykcji, kotwice, błędy z kroku 6', () => {
  const e3 = stage('12.10-z1-e3') as ChoiceTask;
  expect(e3.options.find((o) => o.id === 'wdrazamy')!.text).toContain('o 5 punktów procentowych, wdrażamy');
  expect(e3.hints[2]).toContain('różnica 5 punktów procentowych nie rozstrzyga');
  const z3 = task('12.10-z3') as PredictTask;
  expect(z3.prompt).not.toMatch(/Scena pokazuje/);
  expect(z3.prompt).toContain('ok. 41,6%');
  expect(z3.prompt).toContain('Scenę zobaczysz po odpowiedzi');
  const z5 = JSON.stringify(task('12.10-z5'));
  expect(z5).toContain('ma 41,6% powrotów do dziś, build 1.5 — 49,7%');
  expect(z5).not.toContain('39,1%');
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const a = analysisOf(states[states.length - 1]);
    const se15 = (Math.round(1000 * a.curve15[7].se) / 10).toFixed(1).replace('.', ',');
    const se16 = (Math.round(1000 * a.curve16[7].se) / 10).toFixed(1).replace('.', ',');
    expect(textAt(seed, 'krzywa')).toContain(`build 1.5 — ${se15}, build 1.6 — ${se16} punktu procentowego`);
    const k = idx('horyzont'), f = lesson.steps[k].formulas!(states[k + 1], env)[1];
    expect(f.expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label)).toEqual(['błąd buildu 1.5 (z kroku 6)', 'błąd buildu 1.6 (z kroku 6)']);
  }
  expect(textAt(DEFAULT, 'dojrzali')).not.toMatch(/\. build/);
  expect(textAt(DEFAULT, 'horyzont')).not.toContain('nie działa');
});

it('piaskownica: odmiana dni przy horyzoncie 1 i podpis linii przy 100 graczach', () => {
  const env1 = makeEnv(DEFAULT, { horyzont: 1, n: 100 });
  const d = lesson.sandbox.init(env1);
  const labels = (lesson.sandbox.readouts!(d, env1) as { label: string }[]).map((r) => r.label).join(' | ');
  expect(labels).toContain('prawda modelu (1 dzień)');
  expect(labels).toContain('dojrzali (≥ 1 dzień)');
  expect(labels).not.toContain('1 dni');
  expect(lesson.sandbox.view(d, env1).caption).toContain('Linie: 40 z 100 graczy, wybranych równomiernie.');
});
