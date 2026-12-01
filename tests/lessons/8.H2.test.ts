/**
 * Lekcja 8.H2 „Test najbliższego sąsiada (Clarka–Evansa)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe z numpy/scipy (cKDTree, gamma, norm.cdf) dla 30 stałych punktów; symulacje offline w docs/specs/8.H2.md.
 * Przebieg domyślny (ziarno 3): p z symulacji ≤ 0,003, średnia z rozsiań 1,055–1,075, R względem symulacji 0,74–0,75,
 * pułapka 1 w Warsztacie: wzór ogłasza „równomierne” w ≥ 40% dni, symulacja w ≤ 12%; zadanie 3: odpowiedź 2.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson from '../../src/lessons/8.H2/lesson';
import { POINTS, WARSZTAT, borderExpectedUsed, borderMinEvents } from '../../src/lessons/8.H2/model';
import { describeLesson, demoVariants, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { mean: 0.792410901251623, sum: 23.77232703754869, R: 0.8479913148842763, z: -2.2908071760092255, p: 0.010987284213660522, expected: 0.9344563881055336, tunnelR: 0.52 / 0.9344563881055336 };
const DEFAULT = lesson.defaultSeed!;
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const stepValue = (r: { steps: Array<{ key: string; value: unknown }> }, key: string): number => Number(r.steps.find((s) => s.key === key)!.value);

describe('8.H2: liczby kroków', () => {
  it('odległości liczone pętlą: suma 23,77, 14 odległości ≤ 0,45; wynik testu = scipy', () => {
    const nn = POINTS.map((p, i) => Math.min(...POINTS.filter((_, j) => j !== i).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))));
    let sum = 0;
    for (const d of nn) sum += d;
    expect(sum).toBeCloseTo(REF.sum, 9);
    expect(Math.abs(sum - 23.77)).toBeLessThan(0.01);
    expect(nn.filter((d) => d <= 0.45).length).toBe(14);
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.R, 9);
      expect(stepValue(r, 'z')).toBeCloseTo(REF.z, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(stepValue(r, 'expectedMean')).toBeCloseTo(REF.expected, 9);
      expect(stepValue(r, 'observedMean')).toBeCloseTo(REF.mean, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation, ...(t.kind === 'liczbowe' ? t.solution : [])]) found += expectArithmetic(richToPlain(String(h)), `zadanie ${t.id}`);
    expect(found).toBeGreaterThan(60);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, DEFAULT);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('6 × 3 × 8 = 144 m³');
    expect(text('dane')).toContain('chi-kwadrat = 11 × 1,27 = 14,0 przy 11 stopniach swobody, p = 0,23 —');
    expect(text('odpowiedz')).toContain('(p = 0,23)');
    expect(text('symulacja')).toContain('to efekt brzegu (zob. 5.18).');
    expect(text('odcinki')).toContain('= 23,77 / 30 = 0,792 m.');
    expect(text('odcinki')).toContain('14 z 30 zdarzeń');
    expect(text('oczekiwana')).toContain('30 / 144 = 0,208 zdarzenia');
    expect(text('oczekiwana')).toContain('0,554 / 0,593 = 0,934 m');
    expect(text('oczekiwana')).toContain('= 1,69 m');
    expect(text('r')).toContain('0,792 / 0,934 = 0,85.');
    expect(text('r')).toContain('0,363 × 0,934 = 0,339 m');
    expect(text('r')).toContain('0,339 / 5,477 = 0,062 m');
    expect(text('r')).toContain('/ 0,062 = −2,29.');
    expect(text('r')).toContain('= 0,011 (dwustronnie 0,022)');
    expect(richToPlain(resolveText(lesson.steps[idx('r')].why, states[idx('r') + 1], env))).toContain('ma 21 zdarzeń zamiast 14');
    expect(richToPlain(resolveText(lesson.steps[idx('r')].why, states[idx('r') + 1], env))).toContain('wychodzi tu podobne, 0,83,');
    expect(text('zalozenia')).toContain('pas ma 1,87 m, więcej niż pół wysokości (1,5 m), i nie zostaje żadne zdarzenie');
    expect(text('efekt')).toMatch(/0,792 \/ 1,0\d\d = 0,7[45] /);
  });

  it('symulacja: 999 rozsiań w bryle, średnia ok. 1,064, p z symulacji małe (ziarna 1–3 i domyślne)', () => {
    for (const seed of [1, 2, 3, DEFAULT]) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(999);
      expect(sim.observed).toBeCloseTo(REF.mean, 9);
      const m = sim.values.reduce((a, b) => a + b, 0) / sim.values.length;
      expect(Math.abs(m - 1.064), `ziarno ${seed}`).toBeLessThan(0.015);
      expect(sim.pValue).toBeLessThanOrEqual(0.006);
    }
    const sim = runSteps(lesson, DEFAULT).states.at(-1)!.sim!;
    const m = sim.values.reduce((a, b) => a + b, 0) / sim.values.length;
    expect(sim.pValue).toBeLessThanOrEqual(0.003);
    expect(m).toBeGreaterThan(1.055);
    expect(m).toBeLessThan(1.075);
  });

  it('predykcje w krokach: typowe pomyłki „daleko” (ziarna 1–20), poprawne „trafione”', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states } = runSteps(lesson, seed);
      const p3 = lesson.steps[idx('oczekiwana')].predict!;
      const s3 = states[idx('oczekiwana') + 1];
      expect(p3.reveal(1.69, s3, env).verdict).toBe('daleko');
      expect(p3.reveal(1.7, s3, env).verdict).toBe('daleko');
      expect(p3.reveal(0.93, s3, env).verdict).toBe('trafione');
      expect(p3.reveal(1.06, s3, env).verdict).toBe('trafione');
      const p5 = lesson.steps[idx('symulacja')].predict!;
      const s5 = states[idx('symulacja') + 1];
      expect(p5.reveal('przy', s5, env).verdict).toBe('daleko');
      expect(p5.reveal('wyzej', s5, env).verdict).toBe('trafione');
    }
  });
});

describe('8.H2: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica, pułapki, scena zadania 4', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { views, env, states } = runSteps(lesson, DEFAULT);
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const k2 = idx('odcinki');
    for (const t of [0.3, 0.5, 0.8]) expect(labelProblems(lesson.steps[k2].animate!.frame(states[k2], states[k2 + 1], t, env), AREA.kroki.W, AREA.kroki.H, `animacja ${t}`)).toEqual([]);
    for (const v of demoVariants(lesson.sandbox)) {
      const e = makeEnv(DEFAULT, v.params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${v.label}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      for (const v of demoVariants(trap.demo!)) {
        const e = makeEnv(DEFAULT, v.params);
        expect(labelProblems(trap.demo!.view(trap.demo!.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v.label}`)).toEqual([]);
      }
    }
    const z4 = task<PredictTask>('8.H2-z4');
    for (const answers of [{}, { '8.H2-z4': 2 }]) {
      const e = makeEnv(DEFAULT, {}, answers);
      const view: SceneSpec = z4.demo!.view(z4.demo!.init(e), e);
      expect(labelProblems(view, AREA.zadania.W, AREA.zadania.H, 'zadanie 4')).toEqual([]);
    }
  });

  it('animacje: t = 0 / 1, aktorzy ciągli, klatka < 8 ms', () => {
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
    const { states, env, views } = runSteps(lesson, DEFAULT);
    const k2 = idx('odcinki');
    const a = lesson.steps[k2].animate!;
    expect(a.frame(states[k2], states[k2 + 1], 0, env)).toEqual(views[k2]);
    expect(a.frame(states[k2], states[k2 + 1], 1, env)).toEqual(views[k2 + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) a.frame(states[k2], states[k2 + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
});

describe('8.H2: piaskownica i pułapki', () => {
  it('piaskownica: losowy R według wzoru > 1 (ściany), pary i skupiska < 1, regularny > losowy; z poprawką losowy ≈ 1', () => {
    const read = (params: Record<string, unknown>, label: string): number => {
      const vals = [1, 2, 3, 4, 5].map((seed) => {
        const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), n: 100, ...params });
        return lesson.sandbox.readouts!(lesson.sandbox.init(e), e).find((x) => x.label === label)!.value!;
      });
      return vals.sort((a, b) => a - b)[2];
    };
    const random = read({ uklad: 'losowy' }, 'R według wzoru');
    expect(random).toBeGreaterThan(1.03);
    expect(read({ uklad: 'pary' }, 'R według wzoru')).toBeLessThan(0.85);
    expect(read({ uklad: 'skupiska' }, 'R według wzoru')).toBeLessThan(0.85);
    expect(read({ uklad: 'regularny' }, 'R według wzoru')).toBeGreaterThan(random);
    expect(Math.abs(read({ uklad: 'losowy', brzeg: true }, 'R według wzoru') - 1)).toBeLessThan(0.1);
  });

  it('poprawka pasa brzegowego: przy 30 zdarzeniach pas > pół wysokości (wynik pusty), próg z modelu zgodny z piaskownicą', () => {
    expect(borderExpectedUsed(30, WARSZTAT)).toBe(0);
    const from = borderMinEvents(WARSZTAT);
    expect(from).toBe(125);
    const text = lesson.sandbox.intro as string;
    expect(text).toContain('dopiero od ok. 125 zdarzeń');
    const e30 = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), brzeg: true });
    expect(lesson.sandbox.readouts!(lesson.sandbox.init(e30), e30).some((r) => r.text === 'za mało — wynik pusty')).toBe(true);
    const used = [1, 2, 3, 4, 5].map((seed) => {
      const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), n: from, brzeg: true });
      const r = lesson.sandbox.readouts!(lesson.sandbox.init(e), e).find((x) => x.label.startsWith('zdarzenia dalej od ściany'))!;
      return Number(r.text.split(' z ')[0]);
    });
    expect(used.sort((a, b) => a - b)[2]).toBeGreaterThanOrEqual(8);
  });

  it('piaskownica: akcja 999 rozsiań daje R względem symulacji ≈ 1 dla układu losowego', () => {
    const e = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const gen = lesson.sandbox.actions![0].run(lesson.sandbox.init(e), e);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const ratio = lesson.sandbox.readouts!(r.value, e).find((x) => x.label === 'R względem symulacji (bez poprawki)')!.value!;
    expect(Math.abs(ratio - 1)).toBeLessThan(0.2);
  });

  it('pułapka 1: wzór ogłasza „równomierne” w ok. połowie dni (Taras częściej), symulacja w ok. 5%', () => {
    const demo = lesson.traps[0].demo!;
    for (const seed of [DEFAULT, 1, 2]) {
      const vals = (strefa: string): number[] => {
        const e = makeEnv(seed, { strefa, sym: false });
        return demo.readouts!(demo.init(e), e).map((x) => x.value!);
      };
      const [rW, formW, simW] = vals('0');
      const [rT, formT, simT] = vals('1');
      expect(rW).toBeGreaterThan(1.1);
      expect(rT).toBeGreaterThan(1.1);
      expect(formW).toBeGreaterThan(0.4);
      expect(formT).toBeGreaterThan(0.5);
      expect(simW).toBeLessThan(0.13);
      expect(simT).toBeLessThan(0.13);
    }
    expect(lesson.traps[0].title).toContain('R = 1,1');
  });

  it('pułapka 2: R względem symulacji maleje z k, alarm rośnie od ok. 5% do ok. 30%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[1].demo!;
    const e = makeEnv(DEFAULT, { k: 1 });
    const w = (demo.init(e) as { w: { ratio: number[]; alarm: number[] } }).w;
    expect(Math.abs(w.ratio[0] - 1)).toBeLessThan(0.02);
    expect(w.alarm[0]).toBeLessThan(0.08);
    expect(w.ratio[5]).toBeLessThan(0.93);
    expect(w.alarm[5]).toBeGreaterThan(0.22);
    for (let i = 1; i < w.ratio.length; i++) expect(w.ratio[i]).toBeLessThan(w.ratio[i - 1] + 0.005);
  });
});

describe('8.H2: zadania', () => {
  it('zadanie 1: R = 0,56, pomyłki 1,10 i 1,80', () => {
    const t = task<NumericTask>('8.H2-z1');
    expect(t.answer).toBeCloseTo(REF.tunnelR, 3);
    expect(t.answerText).toBe('0,56');
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100).sort((a, b) => a - b)).toEqual([1.1, 1.8]);
    expect(gradeTask(t, '0,56').correct).toBe(true);
    expect(gradeTask(t, '1,8').correct).toBe(false);
  });

  it('zadanie 2: wzór bez ścian ZANIŻA oczekiwaną odległość (0,934 < średnia z symulacji)', () => {
    const t = task<FindErrorTask>('8.H2-z2');
    const why = richToPlain(t.segments[0].why);
    expect(why).toContain('zaniża');
    expect(why).not.toContain('zawyża');
    const nums = [...why.matchAll(/(\d+,\d{3}) m/g)].map((m) => Number(m[1].replace(',', '.')));
    expect(nums[0]).toBeCloseTo(REF.expected, 3);
    expect(nums[1]).toBeGreaterThan(nums[0]);
  });

  it('zadanie 3: odpowiedź 2 duplikaty na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.H2-z3');
    for (const seed of [DEFAULT, 1, 2]) {
      const verdicts = [0, 1, 2, 3, 4, 5].map((duplikaty) => {
        const e = makeEnv(seed, { ...defaultParams(t.demo.params), duplikaty });
        return gradeManipulation(t, t.demo.init(e), e).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false, false]);
    }
  });

  it('zadanie 4: przypadek daje średnio ok. 2 bliskie pary; 2 trafione, 7 i 0 daleko', () => {
    const t = task<PredictTask>('8.H2-z4');
    for (const seed of [DEFAULT, 1, 2]) {
      const e = makeEnv(seed, {});
      const st = t.demo!.init(e) as { chance: number };
      expect(Math.abs(st.chance - 2.04)).toBeLessThan(0.25);
      expect(gradePredict(t, 2, st, e).correct).toBe(true);
      expect(t.reveal(7, st, e).verdict).toBe('daleko');
      expect(t.reveal(0, st, e).verdict).toBe('daleko');
    }
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(String(tr.body), String(tr.claim));
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
