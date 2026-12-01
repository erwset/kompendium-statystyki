import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_POWER, PREDICT_SHAPE, type State } from '../../src/lessons/7.2/lesson';
import { STATEMENTS } from '../../src/lessons/7.2/scene';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_SHAPE]: 'B', [PREDICT_POWER]: 55 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const below = (ps: ArrayLike<number>, a: number, n = ps.length): number => { let c = 0; for (let i = 0; i < n; i++) if (ps[i] < a) c++; return c; };
const SEEDS = [DEFAULT, 2, 12345];

describe('7.2 — liczby', () => {
  it('kotwice z dzwonu zgodne ze scipy (odchylenie 3,88; moc 0,546; mediana p 0,038; pułapka 1)', async () => {
    const m = await import('../../src/lessons/7.2/model');
    expect(m.SD_SESSION).toBeCloseTo(3.8791, 3);
    expect(m.seDiff(40)).toBeCloseTo(0.8674, 3);
    expect(m.POWER).toBeCloseTo(0.5459, 3);
    expect(m.POWER_LOW).toBeCloseTo(0.3083, 3);
    expect(m.MEDIAN_P).toBeCloseTo(0.038, 3);
    expect(m.P_REPORTED).toBe(0.04);
    expect([0.05, 0.1, 0.3, 0.5].map((x) => Math.round(m.nullShareBand(x) * 100))).toEqual([76, 60, 28, 14]);
    expect(m.ppv(0.1, m.POWER, 0.05)).toBeCloseTo(0.548, 3);
    expect(m.SIZES.map((n) => m.bellP(-0.2, n))).toEqual([expect.closeTo(0.8176, 3), expect.closeTo(0.4659, 3), expect.closeTo(0.02112, 4), expect.any(Number)]);
    expect(m.bellP(-0.2, 40000)).toBeLessThan(1e-12);
    expect(m.sizeRow(40000).p).toBeGreaterThan(1e-13);
  });

  it('przeliczenie inną drogą: odsetki i wartość predykcyjna z surowych wartości p (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('mieszanka') + 1];
      const f0 = formulasAt(idx('bez-efektu'), states, env)[0];
      expect(f0.result.value).toBeCloseTo(below(s.nul!.pValues, 0.05) / 1000, 9);
      const f6 = formulasAt(idx('mieszanka'), states, env)[0];
      const tp = below(s.eff!.pValues, 0.05, 100), fp = below(s.nul!.pValues, 0.05, 900);
      expect(f6.result.value).toBeCloseTo(tp / (tp + fp), 9);
      const e = states[idx('definicja') + 1].first!;
      let ex = 0; for (const d of e.diffs) if (Math.abs(d) >= Math.abs(e.observed) - 1e-9) ex++;
      expect(ex).toBe(e.extreme);
      expect(e.pValue).toBeCloseTo((ex + 1) / 201, 12);
    }
  });

  it('przebieg domyślny: wynik z 7.1 (−1,8 ms, p ≈ 0,04), symulacje bliskie kotwic', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[states.length - 1];
    expect(s.first!.observed).toBeGreaterThan(-1.85);
    expect(s.first!.observed).toBeLessThan(-1.75);
    expect(s.first!.pValue).toBeGreaterThan(0.035);
    expect(s.first!.pValue).toBeLessThan(0.05);
    const nb = below(s.nul!.pValues, 0.05), eb = below(s.eff!.pValues, 0.05);
    expect(nb).toBeGreaterThanOrEqual(35); expect(nb).toBeLessThanOrEqual(65);
    expect(eb).toBeGreaterThanOrEqual(500); expect(eb).toBeLessThanOrEqual(580);
    const db = below(s.dance!.pValues, 0.05);
    expect(db).toBeGreaterThanOrEqual(8); expect(db).toBeLessThanOrEqual(13);
  });

  it('twierdzenia losowe na wielu ziarnach: płasko bez efektu, tłok przy zerze z efektem', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[states.length - 1];
      const nb = below(s.nul!.pValues, 0.05), eb = below(s.eff!.pValues, 0.05);
      // 1000 eksperymentów: typowy rozrzut liczby w koszyku ≈ 7; progi ±4 rozrzuty
      expect(Math.abs(nb - 50)).toBeLessThan(28);
      expect(Math.abs(eb - 546)).toBeLessThan(70);
      let max = 0; for (const p of s.eff!.pValues) max = Math.max(max, p);
      expect(max).toBeGreaterThan(0.5); // „ogon sięga daleko w prawo”
    }
  });

  it('pokazane składniki dają pokazany wynik (ziarna 1–6 i domyślne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 1, 2, 3, 4, 5, 6]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(5);
    }
    // suwaki kroków na skrajach
    for (const czesc of [5, 50]) for (const n of ['40', '40000']) {
      const { states, env } = runSteps(lesson, DEFAULT, { czesc, n }, ANSWERS);
      for (const id of ['mieszanka', 'wielkosc']) expectArithmetic(richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)), `${id} ${czesc}/${n}`);
    }
  });

  it('krok 8: p z dzwonu dla 40 / 400 / 4 000 / 40 000 sesji', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = richToPlain(resolveText(lesson.steps[idx('wielkosc')].what, states[idx('wielkosc') + 1], env));
    expect(text).toContain('p = 0,818 / 0,465 / 0,021 / 0,0000000000003');
  });
});

describe('7.2 — predykcje i zadania', () => {
  it('predykcja mocy: „95%” zawsze daleko, kotwica trafiona', () => {
    const p = lesson.steps[idx('efekt')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const st = states[idx('efekt') + 1];
    for (const g of [85, 90, 95, 100]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
    expect(p.reveal(55, st, env).verdict).toBe('trafione');
    const shape = lesson.steps[idx('bez-efektu')].predict as PredictTask;
    for (const a of ['A', 'C', 'D']) expect(shape.reveal(a, states[idx('bez-efektu') + 1], env).verdict).toBe('daleko');
  });

  it('zadanie 1: dwanaście zdań, pięć prawdziwych, jedna stała z krokiem 9', () => {
    const z1 = task('7.2-z1') as ChoiceTask;
    expect(STATEMENTS).toHaveLength(12);
    expect(z1.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['s1', 's7', 's8', 's11', 's12']);
    expect(gradeTask(z1, ['s1', 's7', 's8', 's11', 's12']).correct).toBe(true);
    expect(gradeTask(z1, ['s1', 's7', 's8', 's11']).correct).toBe(false);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const last = lesson.view(states[states.length - 1], env);
    const table = last.overlays?.find((o) => o.kind === 'table');
    expect(table && table.kind === 'table' ? table.rows.map((r) => r.header) : []).toEqual(STATEMENTS.map((s, i) => `${i + 1}. ${s.text}`));
  });

  it('zadanie 2: 100 trafione, „prawie nic” daleko', () => {
    const z2 = task('7.2-z2') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    expect(z2.reveal(100, undefined, env).verdict).toBe('trafione');
    for (const g of [0, 5, 10]) expect(z2.reveal(g, undefined, env).verdict).toBe('daleko');
  });

  it('zadanie 3: 28,6%, pomyłki odrzucone', () => {
    const z3 = task('7.2-z3') as NumericTask;
    expect(z3.answer).toBeCloseTo((100 * 8) / 28, 9);
    expect(gradeTask(z3, '28,6%').correct).toBe(true);
    expect(gradeTask(z3, '29').correct).toBe(true);
    for (const w of ['5', '71,4', '4']) expect(gradeTask(z3, w).correct).toBe(false);
  });

  it('zadanie 4: tylko 30% spełnia warunek; status zgodny z decyzją przy każdym ustawieniu', () => {
    const z4 = task('7.2-z4') as ManipulationTask;
    const oks: number[] = [];
    for (let v = 5; v <= 50; v += 5) {
      const env = makeEnv(DEFAULT, { czesc: v });
      const st = z4.demo.init(env);
      const r = z4.check(st, env);
      if (r.ok) oks.push(v);
      const pct = Number(/→ (\d+)%/.exec(richToPlain(r.status))![1]);
      expect(pct >= 80, `${v}%`).toBe(v >= 30);
    }
    expect(oks).toEqual([30]);
    expect(richToPlain(z4.check(z4.demo.init(makeEnv(DEFAULT, { czesc: 25 })), makeEnv(DEFAULT, { czesc: 25 })).status)).toContain('prawdziwe 136, fałszywe 38 → 78%');
  });
});

describe('7.2 — sceny i teksty', () => {
  it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const n of ['40', '40000']) {
      const { views } = runSteps(lesson, DEFAULT, { n }, ANSWERS);
      expect(labelProblems(views[idx('wielkosc') + 1], AREA.kroki.W, AREA.kroki.H, `n=${n}`)).toEqual([]);
    }
    const sb = lesson.sandbox;
    const env = makeEnv(DEFAULT, { efekt: -1.8, n: 40, czesc: 10, alfa: '0.05' });
    let st = sb.init(env);
    expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica start')).toEqual([]);
    for (const a of sb.actions!) {
      const g = a.run(st, env); let r = g.next(); while (!r.done) r = g.next(); st = r.value;
      expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${a.id}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      const variants = demo.params.length === 0 ? [{}] : (demo.params[0].kind === 'toggle' ? [false, true] : demo.params[0].options!.map((o) => o.value)).map((v) => ({ [demo.params[0].id]: v }));
      for (const p of variants) {
        const e = makeEnv(DEFAULT, p);
        let s = demo.init(e);
        for (const a of demo.actions ?? []) { const g = a.run(s, e); let r = g.next(); while (!r.done) r = g.next(); s = r.value; }
        expect(labelProblems(demo.view(s, e), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(p)}`)).toEqual([]);
      }
    }
    const z4 = task('7.2-z4') as ManipulationTask;
    for (const v of [5, 50]) { const e = makeEnv(DEFAULT, { czesc: v }); expect(labelProblems(z4.demo.view(z4.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `z4 ${v}`)).toEqual([]); }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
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

  it('teksty zależne od stanu: odmiana, najmniejsze możliwe p, „zmierzona różnica” a „prawdziwy efekt”', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const form = (n: number, one: string, few: string, many: string): string => {
      const d = n % 10, t = n % 100;
      return n === 1 ? one : d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
    };
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const at = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/[\u00a0\u202f\u2009]/g, ' ');
      const e = states[idx('definicja') + 1].first!;
      expect(at('definicja')).toContain(`${form(e.extreme, 'leży', 'leżą', 'leży')} ${e.extreme} z 200 tasowań`);
      expect(at('definicja')).toMatch(/w ok\. \d+,\d% powtórzeń/);
      const c = below(states[idx('bez-efektu') + 1].nul!.pValues, 0.05);
      expect(at('bez-efektu')).toContain(`${form(c, 'leży', 'leżą', 'leży')} w tym losowaniu ${c} ${form(c, 'klocek', 'klocki', 'klocków')}.`);
      expect(at('mieszanka')).toContain('są klocki pomarańczowe (');
      const ps = states[idx('taniec') + 1].dance!.pValues;
      const k = Array.from(ps).filter((p) => p <= 1 / 2001 + 1e-12).length;
      expect(at('taniec')).toContain('Najmniejsze możliwe p przy 2 000 tasowaniach to 1 / 2 001 ≈ 0,0005.');
      if (k > 0) expect(at('taniec')).toContain(`${k} ${form(k, 'powtórzenie', 'powtórzenia', 'powtórzeń')}: żadne tasowanie`);
      expect(at('taniec')).toContain('każdy podpis to sto razy mniej niż sąsiedni po prawej');
    }
    const p = lesson.steps[idx('efekt')].predict as PredictTask;
    expect(p.hints[1]).toContain('≈ 0,868 ms');
    expect(p.hints[2]).toContain('Prawdziwy efekt leży ok. 2,1 rozrzutu od zera, czyli tuż za granicą');
    expect(p.hints[2]).not.toContain('spycha');
    expect(lesson.traps.find((t) => t.id === 'powtorzenie')!.body).toContain('zmierzona różnica w nowej próbie');
    expect(task('7.2-z5').explanation).toContain('Wartość p 0,44 przy');
  });

  it('pułapka 2 przed kliknięciem nie pokazuje „0 z 0”; podpisy osi tańca co dwie potęgi dziesiątki', () => {
    const demo = lesson.traps.find((t) => t.id === 'powtorzenie')!.demo!;
    const e = makeEnv(DEFAULT, {});
    const texts = JSON.stringify(demo.view(demo.init(e), e));
    expect(texts).not.toContain('0 z 0');
    expect(texts).toContain('p < 0,05: —');
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const axis = JSON.stringify(views[idx('taniec') + 1]);
    for (const lab of ['"0,0001"', '"0,01"', '"1"']) expect(axis).toContain(lab);
    for (const lab of ['"0,001"', '"0,1"']) expect(axis).not.toContain(lab);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const s of STATEMENTS) texts.push(s.why);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
