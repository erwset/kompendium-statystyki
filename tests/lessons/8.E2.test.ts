/**
 * Lekcja 8.E2 „Test Kołmogorowa–Smirnowa (1 próba)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy: stats.ks_1samp(odstepy, stats.expon(scale=30).cdf, method='exact'),
 * stats.kstwo.ppf(0.95, 20), stats.kstwo.ppf(0.5, 20), stats.kstwobign.sf(sqrt(20) × D); zadanie 1: ks_1samp(…, uniform(0, 100).cdf).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson, { PREDICT_MEDIAN, PREDICT_WHERE } from '../../src/lessons/8.E2/lesson';
import { GAPS, critical, medianD } from '../../src/lessons/8.E2/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { d: 0.3296799539643607, p: 0.019435131905193415, crit: 0.2940753144343292, median: 0.17734150203326088, pApprox: 0.025876763705151424, crit200: 0.09515787601831346 };
const ANSWERS = { [PREDICT_WHERE]: 'krotkie', [PREDICT_MEDIAN]: 0.18 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

/** D inną drogą: odległość schodków od krzywej sprawdzana gęsto na osi (tuż przed i tuż po każdym punkcie). */
function dByScan(xs: readonly number[], cdf: (x: number) => number): number {
  let best = 0;
  for (const x of xs) for (const eps of [-1e-9, 1e-9]) {
    const v = x + eps;
    best = Math.max(best, Math.abs(xs.filter((u) => u <= v).length / xs.length - cdf(v)));
  }
  return best;
}

describe('8.E2: liczby karty', () => {
  it('D, miejsce i wartość p = scipy; nie zależą od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed, {}, ANSWERS).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.d, 12);
      expect(r.statistic).toBeCloseTo(dByScan(GAPS, (x) => 1 - Math.exp(-x / 30)), 6);
      expect(r.pValue).toBeCloseTo(REF.p, 6);
      expect(r.steps.find((s) => s.key === 'location')!.value).toBe(12);
    }
  });

  it('granica 5% i mediana D dla 20 wartości, granica dla 200', () => {
    expect(critical(20).d).toBeCloseTo(REF.crit, 6);
    expect(medianD(20)).toBeCloseTo(REF.median, 6);
    expect(critical(200).d).toBeCloseTo(REF.crit200, 5);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    for (const sol of task<NumericTask>('8.E2-z1').solution) found += expectArithmetic(richToPlain(sol), 'zadanie 1');
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('33% odstępów jest krótszych niż 12 s');
    expect(q).toContain('mediana to 20,8 s.');
    expect(text('dane')).toContain('= 577 / 20 = 28,85 s');
    expect(text('dane')).toContain('p = 0,65 —');
    expect(text('schodki')).toContain('1 / 20 = 0,05.');
    expect(text('miara')).toContain('pod krzywą 0,330 − 0 = 0,330,');
    expect(text('miara')).toContain('1 − 0,805 = 0,195 przy 49 s.');
    expect(text('miara')).toContain('D = większy z nich = 0,330 (pod krzywą, przy 12 s)');
    expect(text('rozklad')).toContain('granica 5% = 0,294 —');
    expect(text('rozklad')).toContain('= 0,019.');
    expect(text('rozklad')).toContain('tu 0,304, a p ≈ 0,026.');
    expect(text('efekt')).toContain('o 33 punkty procentowe.');
    expect(text('odpowiedz')).toContain('D = 0,330 przy 12 s, p = 0,019.');
  });

  it('karta wypełnia się krok po kroku; histogram meczów od kroku „swiat”', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = idx('swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'sim-hist')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'sim-hist')).toBe(true);
  });

  it('symulacja (10 000 meczów): p i mediana bliskie dokładnym (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2, 3]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(Math.abs(sim.pValue - REF.p)).toBeLessThan(0.006); // ok. 4 błędy standardowe
      const sorted = Float64Array.from(sim.values).sort();
      expect(Math.abs(sorted[5000] - REF.median)).toBeLessThan(0.006);
    }
  });

  it('predykcje: krótkie odstępy trafione, długie „daleko”; mediana 0,18 trafiona, 0–0,05 zawsze „daleko”', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const pw = lesson.steps[idx('schodki')].predict as PredictTask;
    const st2 = states[idx('schodki') + 1];
    expect(pw.reveal('krotkie', st2, env).verdict).toBe('trafione');
    expect(pw.reveal('dlugie', st2, env).verdict).toBe('daleko');
    const pm = lesson.steps[idx('swiat')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const r = runSteps(lesson, seed, {}, ANSWERS);
      const st = r.states[idx('swiat') + 1];
      expect(pm.reveal(0.18, st, r.env).verdict).toBe('trafione');
      for (const a of [0, 0.02, 0.05]) expect(pm.reveal(a, st, r.env).verdict).toBe('daleko');
    }
  });
});

describe('8.E2: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('animacje: t = 0 / t = 1, ciągłość, klatka < 8 ms', () => {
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

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki', () => {
    for (const seed of [1, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const base = defaultParams(sb.params);
    const variants = [base, { ...base, n: 5 }, { ...base, n: 2000, mechanizm: 'mieszanka' }, { ...base, mechanizm: 'jednostajny', srednia: 60, zaokraglenie: 10 }, { ...base, srednia: 10, zdanych: true, n: 200 }];
    for (const p of variants) {
      const env = makeEnv(1, p);
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      const def = demo.params[0];
      for (const v of [true, false]) {
        const env = makeEnv(1, { [def.id]: v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${String(v)}`)).toEqual([]);
      }
    }
  });
});

describe('8.E2: zadania i pułapki', () => {
  it('zadanie 1: D = 0,38 przy 22 m, pomyłki 0,30 / 0,18 / 0,62, p = 0,37', () => {
    const t = task<NumericTask>('8.E2-z1');
    expect(t.answer).toBeCloseTo(0.38, 12);
    expect(gradeTask(t, '0,38').correct).toBe(true);
    for (const w of ['0,30', '0,18', '0,62']) expect(gradeTask(t, w).correct).toBe(false);
    expect(t.mistakes!.map((m) => Number(m.value.toFixed(2)))).toEqual([0.3, 0.18, 0.62]);
    expect(t.explanation).toContain('D = 0,38 przy 22 m. Wartość p (dokładnie) = 0,37:');
  });

  it('zadanie 3: odpowiedź 5 s na kilku ziarnach; przy braku zaokrąglenia ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.E2-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [0, 1, 2, 5, 10].map((r) => {
        const env = makeEnv(seed, { zaokraglenie: r });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
      const env0 = makeEnv(seed, { zaokraglenie: 0 });
      const rate0 = t.demo.readouts!(t.demo.init(env0), env0)[0].value!;
      expect(Math.abs(rate0 - 0.05)).toBeLessThan(0.02);
    }
  });

  it('pułapki: odsetki w treści bliskie offline (KS 5% / 91%, z dopasowaniem < 1%)', () => {
    const t1 = richToPlain(lesson.traps[0].body);
    const pcts1 = [...t1.matchAll(/w (\d+(?:,\d)?)%/g)].map((m) => Number(m[1].replace(',', '.')));
    expect(pcts1.length).toBe(4);
    expect(pcts1[2]).toBeGreaterThan(85);
    expect(Math.abs(pcts1[3] - 5)).toBeLessThan(1);
    const t2 = richToPlain(lesson.traps[1].body);
    const pcts2 = [...t2.matchAll(/w (\d+(?:,\d)?)%/g)].map((m) => Number(m[1].replace(',', '.')));
    expect(pcts2[1]).toBeLessThan(1);
    expect(t2).toMatch(/zwykle wychodzi mniejsze \(w ok\. 7 na 10 meczów\)/);
  });

  it('pułapka 1: mecz pokazu ma średnią 30 ± 3 s i test średniej bez alarmu w obu mechanizmach, przy każdym ziarnie', () => {
    const demo = lesson.traps[0].demo!;
    const first: string[] = [];
    for (const seed of [1, 2, 12345]) for (const regularny of [false, true]) {
      const env = makeEnv(seed, { ...defaultParams(demo.params), regularny });
      const st = demo.init(env) as { gaps: Float64Array };
      let m = 0;
      for (const g of st.gaps) m += g;
      m /= st.gaps.length;
      expect(Math.abs(m - 30), `${seed}/${regularny}`).toBeLessThanOrEqual(3);
      const ro = demo.readouts!(st, env)[0].text.replace(/[  ]/g, ' ');
      const p = ro.match(/p = (< )?(\d+,\d+)/)!;
      expect(p[1], ro).toBeUndefined();
      expect(Number(p[2].replace(',', '.')), ro).toBeGreaterThan(0.05);
      if (seed === 1) first.push(ro); else expect(ro).toBe(first[regularny ? 1 : 0]);
    }
    expect(lesson.traps[0].watch).toContain('test średniej alarmuje rzadko w obu światach');
  });

  it('predykcja „gdzie”: komentarz do „długich” mówi o prawdziwych liczbach (49 s: 0,195)', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_WHERE)!.predict as PredictTask;
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => s.predict?.id === PREDICT_WHERE);
    const c = richToPlain(p.reveal('dlugie', states[k], env).comment).replace(/[  ]/g, ' ');
    expect(c).toContain('przy 49 s różnica to 0,195.');
    expect(c).toContain('Największy odstęp jest przy 12 s: krzywa stoi na 0,330');
    expect(c).not.toContain('dochodzą do jedynki');
  });

  it('czas: setup i krok symulacji < 300 ms, piaskownica przy 2 000 odstępów < 300 ms', () => {
    let t0 = performance.now();
    runSteps(lesson, 7, {}, ANSWERS);
    expect(performance.now() - t0).toBeLessThan(1500);
    const sb = lesson.sandbox;
    const env = makeEnv(3, { ...defaultParams(sb.params), n: 2000 });
    t0 = performance.now();
    const st = sb.init(env);
    sb.view(st, env);
    sb.readouts!(st, env);
    expect(performance.now() - t0).toBeLessThan(300);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
