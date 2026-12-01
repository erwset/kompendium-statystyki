/**
 * Lekcja 8.H1 „Test zliczeń w komórkach” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.H1.md, przeliczone: chi2.sf(93, 62), test w warstwach chi2.sf(60,402, 60)).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { cardLayoutProblems } from '../../src/engine/testCard';
import lesson from '../../src/lessons/8.H1/lesson';
import { describeLesson, demoVariants, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { chi2: 93, df: 62, p: 0.006592582023276295, layersChi2: 60.40230664857529, layersP: 0.46115833126658023 };
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.H1: liczby kroków', () => {
  it('wynik testu = scipy, liczony z 63 stałych liczebności (niezależnie od ziarna)', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.chi2, 9);
      expect(r.df).toBe(REF.df);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      const c = states[0].data.counts;
      let total = 0;
      for (const n of c) total += n;
      let ss = 0;
      for (const n of c) ss += (n - total / c.length) ** 2;
      expect(total).toBe(126);
      expect(ss).toBeCloseTo(186, 9);
      expect(states[0].data.points.length).toBe(126);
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
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('7 × 3 × 3 = 63 woksele, średnio 126 / 63 = 2 kolizje');
    expect(text('dane')).toContain('7 / 2 = 3,5 raza');
    expect(text('zliczenia')).toContain('13 / 16 / 13 / 10 / 6 / 2 / 1 / 2.');
    expect(text('zliczenia')).toContain('8,5 / 17,1 / 17,1 / 11,4 / 5,7 / 2,3 / 0,8 / 0,2.');
    expect(text('zliczenia')).toContain('5 zamiast 3,3)');
    expect(text('miara')).toContain('186 / 62 = 3,0.');
    expect(text('miara')).toContain('3,0 / 2 = 1,50.');
    expect(text('miara')).toContain('186 / 2 = 93,');
    expect(text('miara')).toContain('62 × 1,50 = 93.');
    expect(text('p')).toContain('= 0,0066.');
    expect(text('p')).toContain('2 × 0,0066 = 0,0132.');
    expect(text('p')).toMatch(/ (dało|dały) wskaźnik/);
    expect(text('odpowiedz')).toContain('p = 0,0132 dwustronnie');
    expect(text('odpowiedz')).toContain('nie widzi już odstępstwa');
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('daje 63 woksele,');
    expect(text('zalozenia')).toContain('3,19 / 2,10 / 0,71 kolizji');
    expect(text('zalozenia')).toContain('1,02 / 1,00 / 1,00.');
    expect(text('zalozenia')).toContain('= 60,40 przy 60 stopniach swobody, p = 0,461.');
    expect(text('efekt')).toContain('o 50% większa');
    expect(text('efekt')).toContain('3,19 / 0,71 = 4,5.');
    expect(text('odpowiedz')).toContain('4,5 raza więcej');
    const L = lesson.steps[idx('zalozenia')].formulas!(states[idx('zalozenia') + 1], env);
    expect(L[0].result.value).toBeCloseTo(REF.layersChi2, 9);
    expect(L[2].result.value).toBeCloseTo(REF.layersP, 9);
  });

  it('symulacja: 1 000 rozsiań, p blisko wzoru, środek wskaźników ok. 1', () => {
    for (const seed of [1, 2, 3]) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(1000);
      expect(sim.observed).toBeCloseTo(1.5, 9);
      expect(sim.pValue).toBeGreaterThan(0.001);
      expect(sim.pValue).toBeLessThan(0.025);
      const m = sim.values.reduce((a, b) => a + b, 0) / sim.values.length;
      expect(Math.abs(m - 1)).toBeLessThan(0.03);
    }
  });

  it('predykcje w krokach: typowe pomyłki „daleko”, poprawne „trafione”', () => {
    const { env, states } = runSteps(lesson, 1);
    const p3 = lesson.steps[idx('miara')].predict!;
    expect(p3.reveal(0, states[idx('miara') + 1], env).verdict).toBe('daleko');
    expect(p3.reveal(1, states[idx('miara') + 1], env).verdict).toBe('trafione');
    const p6 = lesson.steps[idx('zalozenia')].predict!;
    expect(p6.reveal('cale', states[idx('zalozenia') + 1], env).verdict).toBe('daleko');
    expect(p6.reveal('nic', states[idx('zalozenia') + 1], env).verdict).toBe('trafione');
  });
});

describe('8.H1: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica, pułapki, scena zadania 4', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { views, env, states } = runSteps(lesson, 1);
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const k6 = idx('zalozenia');
    for (const t of [0.3, 0.6]) expect(labelProblems(lesson.steps[k6].animate!.frame(states[k6], states[k6 + 1], t, env), AREA.kroki.W, AREA.kroki.H, `animacja ${t}`)).toEqual([]);
    for (const v of demoVariants(lesson.sandbox)) {
      const e = makeEnv(1, v.params);
      const st = lesson.sandbox.init(e);
      expect(labelProblems(lesson.sandbox.view(st, e), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${v.label}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      for (const v of demoVariants(trap.demo!)) {
        const e = makeEnv(1, v.params);
        expect(labelProblems(trap.demo!.view(trap.demo!.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v.label}`)).toEqual([]);
      }
    }
    const z4 = task<PredictTask>('8.H1-z4');
    for (const answers of [{}, { '8.H1-z4': 'mniejszy' }]) {
      const e = makeEnv(1, {}, answers);
      const view: SceneSpec = z4.demo!.view(z4.demo!.init(e), e);
      expect(labelProblems(view, AREA.zadania.W, AREA.zadania.H, 'zadanie 4')).toEqual([]);
    }
  });

  it('animacje: aktorzy ciągli, klatka obrotu szybka', () => {
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
    const { states, env } = runSteps(lesson, 1);
    const k6 = idx('zalozenia');
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) lesson.steps[k6].animate!.frame(states[k6], states[k6 + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
});

describe('8.H1: piaskownica i pułapki', () => {
  it('piaskownica: układ losowy ≈ 1, skupiony i zależny od wysokości > 1, regularny < 1', () => {
    const vmr = (uklad: string): number => {
      const vals = [1, 2, 3, 4, 5, 6, 7].map((seed) => {
        const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), uklad, n: 300 });
        const r = lesson.sandbox.readouts!(lesson.sandbox.init(e), e);
        return r.find((x) => x.label === 'wskaźnik rozproszenia')!.value!;
      });
      return vals.sort((a, b) => a - b)[3];
    };
    expect(Math.abs(vmr('losowy') - 1)).toBeLessThan(0.25);
    expect(vmr('skupiony')).toBeGreaterThan(1.5);
    expect(vmr('wysokosc')).toBeGreaterThan(1.2);
    expect(vmr('regularny')).toBeLessThan(0.8);
  });

  it('piaskownica, przebieg domyślny: układ zależny od wysokości — stosunek warstw = siła, wskaźnik wyraźnie > 1,2', () => {
    for (const seed of [1, 2, 3]) {
      const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), uklad: 'wysokosc' });
      const r = lesson.sandbox.readouts!(lesson.sandbox.init(e), e);
      expect(r.find((x) => x.label === 'wskaźnik rozproszenia')!.value!, `ziarno ${seed}`).toBeGreaterThan(1.2);
    }
    const e = makeEnv(1, { ...defaultParams(lesson.sandbox.params), uklad: 'wysokosc', sila: 4.5, n: 3000, rozmiar: '2' });
    const st = lesson.sandbox.init(e) as { counts: number[] };
    const L = [0, 1, 2].map((iy) => st.counts.filter((_, i) => Math.floor(i / 7) % 3 === iy).reduce((a, b) => a + b, 0));
    expect(L[0] / L[2]).toBeGreaterThan(3.8);
    expect(L[0] / L[2]).toBeLessThan(5.3);
  });

  it('pułapka 1: bot podnosi wskaźnik do ok. 4 (alarm prawie zawsze), liczenie sesji wraca do ok. 1', () => {
    const demo = lesson.traps[0].demo!;
    const read = (bot: boolean, sesje: boolean): number[] => {
      const e = makeEnv(1, { bot, sesje });
      return demo.readouts!(demo.init(e), e).map((r) => r.value!);
    };
    const [, medBot, alarmBot] = read(true, false);
    expect(medBot).toBeGreaterThan(3.4);
    expect(medBot).toBeLessThan(4.6);
    expect(alarmBot).toBeGreaterThan(0.97);
    const [, medSes, alarmSes] = read(true, true);
    expect(Math.abs(medSes - 1)).toBeLessThan(0.1);
    expect(alarmSes).toBeLessThan(0.09);
  });

  it('pułapka 2: wykrycie rośnie od 0,5 m do 2 m, plastry gorsze niż 2 m; bez skupisk ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[1].demo!;
    for (const seed of [1, 2]) {
      const e = makeEnv(seed, { rozmiar: '0' });
      const w = (demo.init(e) as { w: { detect: number[]; falseAlarm: number[] } }).w;
      expect(w.detect[0]).toBeLessThan(w.detect[1]);
      expect(w.detect[1]).toBeLessThan(w.detect[2]);
      expect(w.detect[3]).toBeLessThan(w.detect[2]);
      expect(w.detect[0]).toBeLessThan(0.45);
      for (const f of w.falseAlarm) expect(f).toBeLessThan(0.09);
    }
  });
});

describe('8.H1: zadania', () => {
  it('zadanie 1: chi-kwadrat = 9, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.H1-z1');
    expect(t.answer).toBeCloseTo(9, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 10) / 10).sort((a, b) => a - b)).toEqual([1.8, 7.5, 10.8]);
    expect(gradeTask(t, '9').correct).toBe(true);
    expect(gradeTask(t, '10,8').correct).toBe(false);
  });

  it('zadanie 3: odpowiedź 3 na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.H1-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [1, 2, 3, 4, 6].map((ruch) => {
        const e = makeEnv(seed, { ...defaultParams(t.demo.params), ruch });
        return gradeManipulation(t, t.demo.init(e), e).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
  });

  it('zadanie 4: przy wokselach 1 m wskaźnik mniejszy niż 1,5 na 200 ziarnach', () => {
    const t = task<PredictTask>('8.H1-z4');
    for (let seed = 1; seed <= 200; seed++) {
      const e = makeEnv(seed, {});
      const st = t.demo!.init(e);
      const g = gradePredict(t, 'mniejszy', st, e);
      expect(g.correct, `ziarno ${seed}`).toBe(true);
      const v = Number(g.truthText.split(':')[1].split('zamiast')[0].trim().replace(',', '.'));
      expect(v, `ziarno ${seed}`).toBeLessThan(1.5);
    }
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(String(tr.body), String(tr.claim));
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
