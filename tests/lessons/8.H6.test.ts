/**
 * Lekcja 8.H6 „Porównanie dwóch map gęstości” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe przeliczone w Pythonie (numpy, scipy, itertools.combinations po wszystkich podziałach 24 sesji na 12 i 12).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_NOISE } from '../../src/lessons/8.H6/lesson';
import { AFTER, BEFORE, FINE_CELLS, GAL, K, TAR } from '../../src/lessons/8.H6/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// python: chi2_contingency, wszystkie podziały (itertools), udziały
const REF = {
  tv: 0.14305555555555555, chi: 65.43575292314205, chiP: 9.10128665429716e-13, splits: 2704156, pExact: 0.01647759966510808, meanTv: 0.07994442217419732, q95: 0.12638888888888894,
  galUnc: 0.0003845931965463531, galMax: 0.0050011907597046915, tarUnc: 0.0006523292295266989, tarMax: 0.020028430312452387,
};
const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const whatAt = (seed: number, id: string): string => {
  const { env, states } = runSteps(lesson, seed);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/ /g, ' ');
};

describe('8.H6: liczby kroków', () => {
  it('dane: 24 sesje po 60 próbek, sumy stref jak w specyfikacji', () => {
    for (const g of [...BEFORE, ...AFTER]) expect(g.reduce((a, b) => a + b, 0)).toBe(60);
    const col = (g: readonly (readonly number[])[]): number[] => g[0].map((_, k) => g.reduce((a, r) => a + r[k], 0));
    expect(col(BEFORE)).toEqual([167, 146, 126, 68, 33, 180]);
    expect(col(AFTER)).toEqual([185, 60, 118, 143, 24, 190]);
  });

  it('wynik testu: przesunięty ruch i p dokładne = Python, niezależnie od ziarna', () => {
    for (const seed of [DEFAULT, 1, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic / 100).toBeCloseTo(REF.tv, 9);
      expect(Math.abs(r.statistic / 100 - 0.14306)).toBeLessThan(1e-5);
      expect(r.pValue).toBeCloseTo(REF.pExact, 12);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5 i domyślne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const seed of [1, 2, 3, 4, 5, DEFAULT]) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const t = (id: string): string => whatAt(DEFAULT, id);
    expect(t('dane')).toContain('65,4 przy 5 stopniach swobody, p = 9 × 10⁻¹³.');
    expect(t('udzialy')).toContain('146 / 720 = 20,3% przed i 60 / 720 = 8,3% po');
    expect(t('udzialy')).toContain('68 / 720 = 9,4% przed i 143 / 720 = 19,9% po');
    expect(t('miara')).toContain('206 / 720 = 28,6%');
    expect(t('miara')).toContain('0,5 × 28,6 = 14,3%.');
    expect(t('miara')).toContain('−11,9 pp');
    expect(t('miara')).toContain('+10,4 pp');
    expect(t('tasowanie')).toContain('wszystkie 2 704 156 podziałów (krzywa): średnio 8,0%, a 95% podziałów daje mniej niż 12,6%.');
    const { env: e0, states: s0 } = runSteps(lesson, DEFAULT);
    expect(lesson.steps.map((st, k) => richToPlain(resolveText(st.why, s0[k + 1], e0))).join(' ').replace(/\s/g, ' ')).toContain('mamy 24 obserwacje, nie 1 440');
    expect(t('p')).toContain('44 558 / 2 704 156 = 0,0165.');
    expect(t('strefy')).toContain('p bez poprawki 0,0004, z poprawką 0,0050');
    expect(t('strefy')).toContain('0,0007 bez poprawki, 0,0200 z poprawką');
    expect(t('strefy')).toContain('co najmniej 0,96.');
    expect(richToPlain(resolveText(lesson.question, runSteps(lesson, DEFAULT).states[0], makeEnv(DEFAULT, {})))).toContain('p ≈ 10⁻¹²');
    expect(REF.splits).toBe(2704156);
  });

  it('p z 1 999 tasowań sesji w [0,010; 0,024] na 20 ziarnach; średnia tasowań bliska 8,0%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(1999);
      expect(sim.pValue, `ziarno ${seed}`).toBeGreaterThanOrEqual(0.01);
      expect(sim.pValue, `ziarno ${seed}`).toBeLessThanOrEqual(0.024);
      const mean = sim.values.reduce((a, b) => a + b, 0) / sim.values.length;
      expect(Math.abs(mean - 100 * REF.meanTv)).toBeLessThan(0.3);
    }
  });

  it('przebieg domyślny: skupisko wzrostu z południowym rzędem Tarasu (p ≤ 0,01), ubytek bez istotnego skupiska, maksimum przechodzi 1 komórka', () => {
    const f = runSteps(lesson, DEFAULT).states.at(-1)!.extra!;
    const pos = f.clusters.find((c) => c.sign > 0)!;
    const neg = f.clusters.find((c) => c.sign < 0);
    expect(pos.cells.every((i) => FINE_CELLS[i].zone === TAR)).toBe(true);
    expect(pos.cells.filter((i) => FINE_CELLS[i].gz === 4).length).toBeGreaterThanOrEqual(2);
    expect(pos.p).toBeLessThanOrEqual(0.01);
    expect(!neg || neg.p > 0.05).toBe(true);
    expect(f.pMax.filter((p) => p <= 0.05).length).toBe(1);
    const t = whatAt(DEFAULT, 'odpowiedz');
    expect(t).toContain('przy nowym punkcie widokowym');
    expect(t).toContain('Ubytek w Galerii jest rozproszony');
  });

  it('zdania o skupiskach są zgodne ze stanem na wielu ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { env, states } = runSteps(lesson, seed);
      const f = states.at(-1)!.extra!;
      const t = richToPlain(resolveText(lesson.steps[idx('skupiska')].what, states[idx('skupiska') + 1], env));
      const neg = f.clusters.find((c) => c.sign < 0);
      if (neg && neg.p <= 0.05) expect(t).toContain('też przechodzi poprawkę');
      else expect(t).toMatch(/rozproszony/);
      const unc = f.pUnc.filter((p) => p <= 0.05).length;
      expect(t).toContain(`p ≤ 5% ma ${unc} `);
    }
  });

  it('poprawka maksimum stref: Galeria < 0,02, Taras < 0,05; obrys na scenie tylko przy nich', () => {
    const t = whatAt(DEFAULT, 'strefy');
    expect(REF.galMax).toBeLessThan(0.02);
    expect(REF.tarMax).toBeLessThan(0.05);
    const { env, states } = runSteps(lesson, DEFAULT);
    const v = lesson.view(states[idx('strefy') + 1], env);
    const lines = v.actors.find((a) => a.id === 'obrysy');
    const lit = lines && lines.kind === 'lines' ? lines.series.filter((s) => String(s.key).startsWith('z-') && (s.opacity ?? 1) > 0).map((s) => s.key) : [];
    expect(lit).toEqual(['z-galeria', 'z-taras']);
    expect(t).toContain('Galeria −11,9 pp');
  });

  it('układ: nakładka w rezerwie, nic pod nią (3 ziarna)', () => {
    for (const seed of [DEFAULT, 1, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {}))).toEqual([]);
  });
});

describe('8.H6: piaskownica, pułapki, zadania', () => {
  it('podpisy w kadrze: piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    const base = defaultParams(sb.params);
    for (const extra of <Params[]>[{}, { level: 'komorki' }, { n: 4, m: 20, shift: 0, eve: 100 }, { n: 48, m: 360, shift: 15, div: 'duza', level: 'komorki', thr: 3 }]) {
      const env = makeEnv(DEFAULT, { ...base, ...extra });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(extra))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      const env = makeEnv(DEFAULT, defaultParams(d.params));
      expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, trap.id)).toEqual([]);
    }
    const t4 = task<PredictTask>('8.H6-z4');
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(t4.demo!.view(t4.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
  });

  it('piaskownica: akcje „1 999 tasowań” (sesje, komórki) i „100 światów” działają', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    const run = (params: Params, id: string): unknown => {
      const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), ...params });
      const gen = sb.actions!.find((a) => a.id === id)!.run(sb.init(env), env);
      let r = gen.next();
      while (!r.done) r = gen.next();
      return { st: r.value, env };
    };
    const a = run({ level: 'komorki' }, 'tasowania') as { st: { scan: { pTv: number; clusters: unknown[] } } };
    expect(a.st.scan.pTv).toBeGreaterThan(0);
    const b = run({ shift: 0, unit: 'probki' }, 'swiaty') as { st: { worlds: { done: number; alarms: number } } };
    expect(b.st.worlds.done).toBe(100);
    const c = run({ shift: 0 }, 'swiaty') as { st: { worlds: { done: number; alarms: number } } };
    expect(c.st.worlds.alarms).toBeLessThan(b.st.worlds.alarms);
  });

  it('piaskownica, przebieg domyślny: przy przesunięciu 0 świat typowy (6–10%), szum z odczytu ok. 8%', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), shift: 0 });
    const r = sb.readouts!(sb.init(env), env);
    const tv = r.find((x) => x.label === 'przesunięty ruch')!.value!;
    expect(tv).toBeGreaterThan(0.06);
    expect(tv).toBeLessThan(0.1);
    const noise = r.find((x) => x.label.startsWith('średni przesunięty ruch bez zmiany'))!.value!;
    expect(noise).toBeGreaterThan(0.065);
    expect(noise).toBeLessThan(0.1);
    expect(sb.params.find((p) => p.id === 'shift')!.default).toBe(10);
  });

  it('piaskownica: przełącznik poziomu mapy nie zmienia świata (udziały stref te same, komórki sumują się do stref)', () => {
    const sb = lesson.sandbox;
    for (const seed of [DEFAULT, 1, 2]) {
      const zones = sb.init(makeEnv(seed, { ...defaultParams(sb.params), level: 'strefy' })) as { before: number[][]; after: number[][] };
      const cells = sb.init(makeEnv(seed, { ...defaultParams(sb.params), level: 'komorki' })) as { before: number[][]; after: number[][] };
      for (const g of ['before', 'after'] as const) {
        zones[g].forEach((row, i) => {
          const c = cells[g][i];
          const sumOf = (from: number): number => c.slice(K + from, K + from + 15).reduce((a, b) => a + b, 0);
          const merged = row.map((_, k) => (k === GAL ? sumOf(0) : k === TAR ? sumOf(15) : c[k]));
          expect(merged, `ziarno ${seed}, ${g} ${i}`).toEqual(row);
        });
      }
    }
  });

  it('pułapka 1: w świecie bez zmiany tasowanie próbek alarmuje dużo częściej niż tasowanie sesji', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const d = lesson.traps[0].demo!;
    const env = makeEnv(DEFAULT, {});
    const gen = d.actions![0].run(d.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const w = (r.value as { worlds: { done: number; sess: number; samp: number } }).worlds;
    expect(w.samp / w.done).toBeGreaterThan(0.35);
    expect(w.sess / w.done).toBeLessThan(0.12);
  });

  it('pułapka 2: szum maleje z liczbą sesji, a miara przy zmianie 10 pp jest wyższa niż 10', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const d = lesson.traps[1].demo!;
    const at = (n: number, shift: number): { noise: number; measured: number } => d.init(makeEnv(DEFAULT, { n, shift })) as { noise: number; measured: number };
    const n12 = at(12, 10);
    const n96 = at(96, 10);
    expect(n12.noise).toBeGreaterThan(6.5);
    expect(n12.noise).toBeLessThan(10);
    expect(n96.noise).toBeLessThan(4);
    expect(n12.measured).toBeGreaterThan(n96.measured);
    expect(n96.measured).toBeGreaterThan(10);
  });

  it('zadanie 1: 25%, p = 2 / 6; pomyłki 50 i 16,7 odrzucone', () => {
    const z = task<NumericTask>('8.H6-z1');
    expect(z.answer).toBeCloseTo(25, 9);
    expect(gradeTask(z, '25').correct).toBe(true);
    expect(gradeTask(z, '25,4%').correct).toBe(true);
    expect(gradeTask(z, '50').correct).toBe(false);
    expect(gradeTask(z, '16,7').correct).toBe(false);
    expect(z.explanation).toContain('p = 2 / 6 = 0,33');
  });

  it('zadanie 3: najmniejszy udział z alarmami > progu = 90% na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.H6-z3');
    for (const seed of [DEFAULT, 1, 2]) {
      const verdicts = [50, 60, 70, 80, 90, 100].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), wieczor: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, false, true, false]);
    }
    const env = makeEnv(DEFAULT, { wieczor: 50 });
    const r0 = t.demo.readouts!(t.demo.init(env), env)[0].value!;
    expect(r0).toBeGreaterThan(0.02);
    expect(r0).toBeLessThan(0.08);
  });

  it('predykcje: 8,0% przy tasowaniu (0 — daleko), 48 sesji — prawda między 10 a 14,4 (pomyłki daleko)', () => {
    const env = makeEnv(DEFAULT, {});
    const p = lesson.steps[idx('tasowanie')].predict!;
    expect(p.id).toBe(PREDICT_NOISE);
    const st = runSteps(lesson, DEFAULT).states[idx('tasowanie')];
    expect(p.reveal(8, st, env).verdict).toBe('trafione');
    expect(p.reveal(0, st, env).verdict).toBe('daleko');
    expect(p.reveal(14.3, st, env).verdict).toBe('daleko');
    const t4 = task<PredictTask>('8.H6-z4');
    const tt = gradePredict(t4, 0, t4.demo!.init(env), env).truthText;
    expect(tt).toMatch(/^w 200 światach średnio /);
    const truth = Number(tt.split(' ').at(-1)!.replace('%', '').replace(',', '.'));
    expect(truth).toBeGreaterThan(10.5);
    expect(truth).toBeLessThan(14);
    expect(t4.reveal(10, null, env).verdict).toBe('daleko');
    for (const seed of [DEFAULT, 1, 2]) {
      const e = makeEnv(seed, {});
      for (const g of [14, 14.3, 14.5]) expect(t4.reveal(g, null, e).verdict, `ziarno ${seed}, odpowiedź ${g}`).toBe('daleko');
      expect(t4.reveal(14.3, null, e).comment).toContain('Miara się zmienia');
    }
    expect(t4.reveal(truth, null, env).verdict).toBe('trafione');
  });

  it('odnośniki [[…]] trafiają w słownik (kroki, pułapki, zadania)', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });

  it('ściąga: bez C#, Python z danymi kroków, SQL na tabelach kompendium', () => {
    const sh = lesson.sheet as unknown as Record<string, unknown>;
    expect(sh.csharp).toBeUndefined();
    expect(lesson.sheet.python[0].code).toContain('[17, 8, 17, 9, 1, 8]');
    expect(lesson.sheet.sql[0].code).toContain('`projekt.stacja.probki_pozycji`');
  });
});
