/**
 * Lekcja 8.A5 „Test dwumianowy dokładny” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (stats.binomtest, stats.binom, stats.betabinom; przeliczone dla docs/specs/8.A5.md).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, Env, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, TableOverlay, Task } from '../../src/engine/types';
import lesson, { PREDICT_TAIL, tailVerdict } from '../../src/lessons/8.A5/lesson';
import { PER_SESSION, clusterAlarmExact, pValueOf, rejectChance, rejectRegion, regionRuns } from '../../src/lessons/8.A5/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { p2: 0.014954515462960984, p1: 0.008960527879142479, bar2: 0.0073895617818218375, ciLo: 0.009839590018797513, ciHi: 0.26030584210521424, wLo: 0.022220401284847605, wHi: 0.24966108950395316 };
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_TAIL]: 0.9 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;

function runAction<D>(demo: Demo<D>, env: Env, id = 'swiaty'): D {
  const gen = demo.actions!.find((a) => a.id === id)!.run(demo.init(env), env);
  let st = gen.next();
  while (!st.done) st = gen.next();
  return st.value;
}

describe('8.A5: liczby kroków', () => {
  it('wynik testu = scipy (binomtest), nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed, {}, ANSWERS).states[0].result;
      expect(r.statistic).toBe(2);
      expect(r.pValue).toBeCloseTo(REF.p2, 12);
      expect(r.ci!.lower).toBeCloseTo(REF.ciLo, 8);
      expect(r.ci!.upper).toBeCloseTo(REF.ciHi, 8);
    }
    expect(pValueOf(2, 25, 0.3, 'less')).toBeCloseTo(REF.p1, 12);
    expect(pValueOf(2, 25, 0.3, 'double')).toBeCloseTo(2 * REF.p1, 12);
  });

  it('obszar odrzucenia, rzeczywisty poziom i moc = scipy', () => {
    expect(regionRuns(rejectRegion(25, 0.3, 'minlike'))).toEqual([[0, 2], [13, 25]]);
    expect(rejectChance(25, 0.3, 0.3, 'minlike')).toBeCloseTo(0.026430268405200158, 10);
    expect([10, 25, 50].map((n) => rejectChance(n, 0.3, 0.1, 'minlike'))).toEqual([expect.closeTo(0.3486875617, 8), expect.closeTo(0.5370942121343575, 8), expect.closeTo(0.9421327948180713, 8)]);
    expect(PER_SESSION.map((m) => clusterAlarmExact(m))).toEqual([expect.closeTo(0.026430268405200262, 9), expect.closeTo(0.15346795880655706, 9), expect.closeTo(0.5696923903592156, 9)]);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation]) found += expectArithmetic(richToPlain(h), t.id);
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('2 / 25 = 8%');
    expect(text('dane')).toContain('25 × 0,3 = 7,5 przycięcia');
    expect(text('miara')).toContain('25 × 24 / 2 = 300');
    expect(text('miara')).toContain('300 × 0,09 × 0,00027369 = 0,00739.');
    expect(text('jednostronnie')).toContain('0,00013 + 0,00144 + 0,00739 = 0,00896, czyli ok. 0,009.');
    expect(text('dwustronnie')).toContain('0–2 oraz 14–25');
    expect(text('dwustronnie')).toContain('słupek 13 (0,01148) jest wyższy');
    expect(text('dwustronnie')).toContain('0,00896 + 0,00599 = 0,01495, czyli ok. 0,015.');
    expect(text('dwustronnie')).toContain('2 × 0,00896 = 0,01792.');
    expect(text('efekt')).toContain('8 − 30 = −22 punkty procentowe');
    expect(text('efekt')).toContain('0,08 / 0,30 = 0,27');
    expect(text('efekt')).toContain('2,2 … 25,0%.');
    expect(text('odpowiedz')).toContain('p dwustronne = 0,015, jednostronne = 0,009');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('25 wejść');
    expect(q).toContain('2 razy (8%)');
    expect(q).toContain('7–8 przycięć');
    expect(lesson.title).toBe('Poprawka w Tunelu: 2 przycięcia na 25 wejść — wystarczy?');
  });

  it('karta wypełnia się krok po kroku; świat bez efektu z szablonu od kroku „Dwustronnie”', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    for (const v of views) for (const r of (v.overlays![0] as TableOverlay).rows) expect(r.cells[0].text.length).toBeLessThanOrEqual(20);
    const lit = (v: SceneSpec): number[] => {
      const bars = v.actors.find((a) => a.id === 'null-bars') as { items: Array<{ color: string }> } | undefined;
      return bars ? bars.items.flatMap((b, i) => (b.color === 'accent' ? [i] : [])) : [];
    };
    expect(lit(views[idx('swiat') + 1])).toEqual([]);
    expect(lit(views[idx('miara') + 1])).toEqual([2]);
    expect(lit(views[idx('jednostronnie') + 1])).toEqual([0, 1, 2]);
    expect(lit(views[idx('dwustronnie') + 1])).toEqual([0, 1, 2, ...Array.from({ length: 12 }, (_, i) => 14 + i)]);
  });

  it('serie kroku 2 i symulacja: blisko rachunku (ziarna 1–6)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const series = states[idx('swiat') + 1].extra!.series;
      expect(series.length).toBe(1000);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(100_000);
      let low = 0;
      let two = 0;
      for (const v of sim.values) {
        if (v <= 2) low++;
        if (v <= 2 || v >= 14) two++;
      }
      expect(sim.extreme).toBe(two);
      expect(Math.abs(low / 1e5 - REF.p1)).toBeLessThan(4 * Math.sqrt((REF.p1 * (1 - REF.p1)) / 1e5));
      expect(Math.abs(sim.pValue - REF.p2)).toBeLessThan(4 * Math.sqrt((REF.p2 * (1 - REF.p2)) / 1e5));
    }
  });

  it('predykcja przed krokiem 2: nazwana pomyłka (3–5%) zawsze „daleko”', () => {
    const p = lesson.steps[idx('swiat')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    for (const g of [3, 3.5, 4, 5]) expect(p.reveal(g, states[idx('swiat') + 1], env).verdict).toBe('daleko');
    expect(tailVerdict(0.9)).toBe('trafione');
    expect(tailVerdict(1.5)).toBe('blisko');
  });
});

describe('8.A5: zadania', () => {
  it('liczbowe: 0,7 do potęgi 10, pomyłki odrzucone', () => {
    const z1 = task<NumericTask>('8.A5-z1');
    expect(z1.answer).toBeCloseTo(0.7 ** 10, 12);
    expect(gradeTask(z1, '0,0282').correct).toBe(true);
    for (const w of ['0,7', '0', '0,0388']) expect(gradeTask(z1, w).correct).toBe(false);
  });

  it('predykcja: prawda 3, „5” daleko', () => {
    const z2 = task<PredictTask>('8.A5-z2');
    const env = makeEnv(DEFAULT, {});
    expect(z2.reveal(3, null, env).verdict).toBe('trafione');
    expect(z2.reveal(4, null, env).verdict).toBe('blisko');
    for (const w of [5, 6, 7, 0]) expect(z2.reveal(w, null, env).verdict).toBe('daleko');
  });

  it('złam założenie: odpowiedź 5 na kilku ziarnach, każde ustawienie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task<ManipulationTask>('8.A5-z3');
    for (const seed of [1, 2, 3, 12345]) {
      for (const v of PER_SESSION) {
        const env = makeEnv(seed, { sesja: v });
        expect(gradeManipulation(z3, z3.demo.init(env), env).ok, `ziarno ${seed}, ${v}`).toBe(v === 5);
      }
    }
  });
});

describe('8.A5: sceny', () => {
  it('układ: nic pod nakładką', () => {
    expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, {}))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    for (const params of [{}, { n: 5, k: 500, strona: 'less' }, { n: 500, k: 0, p0: 0.01 }, { n: 500, k: 150, p0: 0.6, strona: 'double' }]) {
      const env = makeEnv(DEFAULT, { n: 25, k: 2, p0: 0.3, prawda: 0.3, sesja: 1, strona: 'minlike', ...params });
      const st = runAction(sb, env, 'serie');
      expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    for (const t of lesson.traps) {
      const demo = t.demo!;
      const values = demo.params[0]?.values ?? [undefined];
      for (const v of values) {
        const env = makeEnv(DEFAULT, v === undefined ? {} : { [demo.params[0].id]: v });
        const st = demo.actions ? runAction(demo, env) : demo.init(env);
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}`)).toEqual([]);
      }
    }
    const z2 = task<PredictTask>('8.A5-z2');
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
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

  it('pułapki: rachunek zgodny z akcją światów', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t1 = trap('8.A5-t1').demo as Demo<{ worlds: { done: number; alarms: number } | null }>;
    const st = runAction(t1, makeEnv(DEFAULT, { sesja: 5 }));
    expect(st.worlds!.alarms / st.worlds!.done).toBeGreaterThan(0.11);
    const t2 = trap('8.A5-t2').demo as Demo<{ worlds: { done: number; any: number; final: number } | null }>;
    const s2 = runAction(t2, makeEnv(DEFAULT, {}));
    expect(s2.worlds!.any / s2.worlds!.done).toBeGreaterThan(0.11);
    expect(s2.worlds!.any / s2.worlds!.done).toBeLessThan(0.2);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.A5: poprawki recenzji', () => {
  it('kotwica przy losowaniu serii, przedział dokładny, przepis na piaskownicę, odmiana, cudzysłowy', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
      expect(text('swiat')).toContain('lub mniej przycięć (rachunek ze słupków: 0,9%, czyli średnio ok. 9 serii na 1 000; reszta to szum losowania).'.replace('1 000', fmtInt(1000)));
      expect(text('efekt')).toContain('końce to szanse 1,0% i 26,0%, przy których 2 przycięcia na 25 wejść leżą akurat na granicy ogona 2,5%');
      expect(text('efekt')).toContain('Nie obejmuje 30%, zgodnie z p < 0,05.');
      expect(text('odpowiedz')).toContain('(piaskownica: ustaw np. 125 wejść i 10 przycięć — ten sam odsetek 8% — a górny koniec przedziału dokładnego spadnie do 14,2%).');
    }
    expect(task('8.A5-z2').explanation).toContain('4 przycięcia dają p powyżej');
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    const sb = lesson.sandbox;
    for (const [sesja, word] of [[1, '1 wejście na sesję'], [5, '5 wejść na sesję']] as const) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), sesja });
      const gen = sb.actions![0].run(sb.init(env), env);
      let r = gen.next();
      while (!r.done) r = gen.next();
      expect(sb.readouts!(r.value, env).map((x) => x.label).join(' | ')).toContain(word);
    }
  });
});
