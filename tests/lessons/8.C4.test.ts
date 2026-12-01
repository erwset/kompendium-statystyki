import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Env, LiveFormula, Params, ManipulationTask, NumericTask, PredictTask, Trap } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';
import lesson, { PREDICT_WORLDS } from '../../src/lessons/8.C4/lesson';
import { CLEAN, DIRTY, LEARN_VALUES, flipValues, learningRates, meanExtremeCount, medianS, meanS, trimS } from '../../src/lessons/8.C4/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const ANSWERS = { [PREDICT_WORLDS]: 4096 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const whatAt = (seed: number, id: string, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

/** Wzorzec ze scipy/numpy (scratchpad: wszystkie 4 096 układów). */
const REF = { clean: 14, mean: 2704, median: 288, trim: 90, tClean: 0.001432266192644056, trimStat: -0.8625, meanStat: -0.3583333333 };

/** Liczenie wprost, bez funkcji lekcji: wszystkie układy, |miara| ≥ |prawdziwej|. */
function brute(d: readonly number[], f: (v: number[]) => number): number {
  const obs = Math.abs(f([...d]));
  let k = 0;
  for (let m = 0; m < 2 ** d.length; m++) if (Math.abs(f(d.map((v, i) => ((m >> i) & 1 ? -v : v)))) >= obs - 1e-9) k++;
  return k;
}
const sortedOf = (f: (s: Float64Array) => number) => (v: number[]): number => f(Float64Array.from(v).sort());

describe('8.C4: liczby', () => {
  it('karta = scipy: 14, 2 704, 288, 90 układów', () => {
    const { states } = runSteps(lesson, 1, {}, ANSWERS);
    expect(states[0].result.statistic).toBeCloseTo(REF.trimStat, 9);
    expect(states[0].result.pValue).toBeCloseTo(REF.trim / 4096, 12);
    expect(runSteps(lesson, 1, { miara: 'srednia' }, ANSWERS).states[0].result.pValue).toBeCloseTo(REF.mean / 4096, 12);
    expect(runSteps(lesson, 1, { miara: 'mediana' }, ANSWERS).states[0].result.pValue).toBeCloseTo(REF.median / 4096, 12);
  });

  it('szybkie odwracanie znaków = liczenie wprost', () => {
    expect(brute(CLEAN, sortedOf(meanS))).toBe(REF.clean);
    const fns = [meanS, medianS, trimS(0.2)];
    const { obs, values } = flipValues(DIRTY, fns, { exact: true });
    const counts = values.map((v, j) => v.filter((x) => Math.abs(x) >= Math.abs(obs[j]) - 1e-9).length);
    expect(counts).toEqual([REF.mean, REF.median, REF.trim]);
    expect(meanExtremeCount(CLEAN)).toBe(REF.clean);
    const rng = new Rng(7);
    for (let r = 0; r < 5; r++) {
      const d = Array.from({ length: 10 }, () => Math.round((rng.float() - 0.6) * 30) / 10);
      expect(meanExtremeCount(d)).toBe(brute(d, sortedOf(meanS)));
    }
  });

  it('kluczowe liczby specyfikacji w tekstach', () => {
    expect(whatAt(1, 'dane')).toContain(`p = 0,0014 `);
    expect(whatAt(1, 'swiaty')).toContain(`= ${fmtInt(4096)} (zob. 2.8)`);
    expect(whatAt(1, 'uklady')).toContain(`14 / ${fmtInt(4096)} = 0,0034.`);
    const miary = whatAt(1, 'miary');
    expect(miary).toContain('−6,9 / 8 = −0,8625 ms');
    expect(miary).toContain('mediana −0,9 ms, p = 0,0703');
    expect(miary).toContain('średnia −0,3583 ms, p = 0,6602');
    expect(whatAt(1, 'odpowiedz')).toContain(`p = 90 / ${fmtInt(4096)} = 0,0220`);
    expect(REF.tClean).toBeLessThan(0.0015);
  });

  it('pokazane składniki dają pokazany wynik (ziarna 1–5, trzy miary)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const miara of ['ucinana', 'srednia', 'mediana']) {
      for (let seed = 1; seed <= 5; seed++) {
        const { states, env } = runSteps(lesson, seed, { miara }, ANSWERS);
        let found = 0;
        lesson.steps.forEach((step, k) => {
          for (const f of step.formulas?.(states[k + 1], env) ?? []) found += expectArithmetic(formulaText(f), `${miara}/${seed}, ${step.id}`);
          found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${miara}/${seed}, ${step.id}, co robimy`);
        });
        expect(found).toBeGreaterThan(8);
      }
    }
  });

  it('krok 3: pięciu różnych graczy, nowa średnia zawsze bliżej zera niż prawdziwa (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const flips = states[idx('odwrocenie') + 1].extra!.flips;
      expect(new Set(flips).size).toBe(5);
      const nd = CLEAN.map((d, i) => (flips.includes(i) ? -d : d));
      expect(Math.abs(nd.reduce((a, b) => a + b, 0) / 12)).toBeLessThan(0.8);
    }
  });

  it('krok 3: przy nowej średniej 0,00 ms „Po co” nie mówi o średniej różnej od zera (ziarna z zerem i bez)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let zeros = 0;
    for (const seed of [1, 2, 10, 48, 81, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const k = idx('odwrocenie');
      const nd = CLEAN.map((d, i) => (states[k + 1].extra!.flips.includes(i) ? -d : d));
      const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
      if (Math.abs(nd.reduce((a, b) => a + b, 0) / 12) < 0.005) {
        zeros++;
        expect(why, `ziarno ${seed}`).toContain('średnia wyszła dokładnie 0,00 ms');
        expect(why).not.toContain('Sam przypadek daje średnie różne od zera');
      } else expect(why, `ziarno ${seed}`).toContain('Sam przypadek daje średnie różne od zera');
      const f = lesson.steps[k].formulas!(states[k + 1], env)[0];
      expect((f.expr[0] as { label: string }).label).toBe('nowa suma różnic');
    }
    expect(zeros).toBeGreaterThan(0);
  });

  it('krok „Sceptyk” nie ma wzoru (bez p szablonu przed jego policzeniem); teksty bez żargonu', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const k = idx('sceptyk');
    expect(lesson.steps[k].formulas?.(states[k + 1], env) ?? []).toEqual([]);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('Ci sami gracze co w 8.C2 (12 osób)');
    expect(whatAt(1, 'dane')).toContain('Dla porównania: test t dla par dał');
    const all = lesson.steps.map((s, i) => `${richToPlain(resolveText(s.what, states[i + 1], env))} ${richToPlain(resolveText(s.why, states[i + 1], env))}`).join(' ');
    expect(all).not.toMatch(/pilot|kolor akcentu/);
    expect(lesson.sheet.links.map((l) => l.label)).toContain('Test permutacyjny');
    expect(lesson.sandbox.intro).toContain('Piaskownica losuje nowe pary');
  });

  it('symulacja bliska dokładnemu p (3 ziarna)', () => {
    for (const seed of [1, 2, 12345]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(Math.abs(sim.pValue - REF.trim / 4096)).toBeLessThan(0.006);
    }
  });

  it('predykcja: 24 i 144 to „daleko”, 4 096 trafione', () => {
    const p = lesson.steps[idx('swiaty')].predict as PredictTask;
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const at = (a: number): string => p.reveal(a, states[idx('swiaty') + 1], env).verdict;
    expect([at(4096), at(24), at(144), at(2048), at(100)]).toEqual(['trafione', 'daleko', 'daleko', 'blisko', 'daleko']);
  });
});

describe('8.C4: układ', () => {
  it('nakładka w rezerwie, nic pod nią (trzy ziarna, trzy miary)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, { miara: 'ucinana' })), `ziarno ${seed}`).toEqual([]);
    for (const miara of ['srednia', 'mediana']) expect(cardLayoutProblems(lesson, makeEnv(1, { miara })), miara).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, scena zadania 4', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const base = defaultParams(sb.params);
    for (const p of [{}, { n: 4 }, { n: 200, flips: 999 }, { n: 16, outlier: 20, change: 1 }, { learning: 1, change: -2, measure: 'u40' }] as Params[]) {
      const env = makeEnv(1, { ...base, ...p });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const trap of lesson.traps as Trap[]) {
      const demo = trap.demo!;
      for (const p of [{}, { learn: 0.5, random: true }] as Params[]) {
        const env = makeEnv(1, { ...defaultParams(demo.params), ...p });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, trap.id)).toEqual([]);
      }
    }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, 1, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
  });
});

describe('8.C4: zadania i pułapki', () => {
  it('zadanie 1: p = 6 / 16 = 0,375; pomyłki odrzucone', () => {
    const t = task<NumericTask>('8.C4-z1');
    expect(t.answer).toBeCloseTo(0.375, 12);
    expect(gradeTask(t, '0,375').correct).toBe(true);
    expect(gradeTask(t, '0,38').correct).toBe(true);
    expect(gradeTask(t, '0,1875').correct).toBe(false);
    expect(gradeTask(t, '0,41').correct).toBe(false);
  });

  it('zadanie 4: odpowiedź 0,3 ms na trzech ziarnach; losowa kolejność trzyma ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.C4-z4');
    for (const seed of [1, 2, 3]) {
      const ok = LEARN_VALUES.map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), learn: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual(LEARN_VALUES.map((v) => v === 0.3));
    }
    const r = learningRates(makeEnv(1, {}).rng(41));
    expect(r.fixed[0]).toBeLessThan(0.07);
    expect(r.fixed[3]).toBeGreaterThan(0.27);
    for (const v of r.random) expect(Math.abs(v - 0.05)).toBeLessThan(0.015);
  });

  it('pułapka 1: „najmniejsze z trzech p” alarmuje wyraźnie częściej niż 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = (lesson.traps as Trap[])[0].demo!;
    const env: Env = makeEnv(1, {});
    const run = demo.actions![0].run(demo.init(env), env);
    let step = run.next();
    while (!step.done) step = run.next();
    const s = step.value as { done: number; hits: number[] };
    expect(s.hits[3] / s.done).toBeGreaterThan(0.065);
    for (let k = 0; k < 3; k++) expect(s.hits[k] / s.done).toBeLessThan(0.06);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
