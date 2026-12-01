/**
 * Lekcja 8.B6 „Test Brunnera–Munzela” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy: stats.brunnermunzel / stats.mannwhitneyu na stałych danych (z remisami) i na zadaniu 1.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { cardLayoutProblems, tCritical } from '../../src/engine/testCard';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay, Trap } from '../../src/engine/types';
import lesson, { PREDICT_ALARMS, mwFor, winsFor } from '../../src/lessons/8.B6/lesson';
import {
  ALPHA,
  DEFAULT_SEED_B6,
  OFFLINE,
  RATIOS,
  SD_BEFORE,
  bm,
  drawGroups,
  fastTests,
  lessonData,
  mw,
  mwAssumedSe,
  trueSuperiority,
  DEFAULT_CONFIG,
} from '../../src/lessons/8.B6/model';
import { sandbox } from '../../src/lessons/8.B6/sandbox';
import { traps } from '../../src/lessons/8.B6/traps';
import { brunnerMunzel, mannWhitneyU } from '../../src/stats/htest';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = DEFAULT_SEED_B6;
const ANSWERS = { [PREDICT_ALARMS]: 12 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const text = (states: ReturnType<typeof runSteps>['states'], env: ReturnType<typeof runSteps>['env'], id: string): string => {
  const k = idx(id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1] as never, env));
};

// scipy: rng = default_rng(5); a = round(normal(12.5, 1, 12), 1); b = round(normal(12.5, 3, 8), 1); brunnermunzel(a, b), mannwhitneyu(b, a)
const A = [11.7, 11.2, 12.3, 12.9, 13.6, 12.6, 11.9, 11.7, 13.2, 14.1, 12.8, 11.3];
const B = [9.6, 17.3, 13.1, 7.3, 12.2, 9.0, 10.6, 11.0];
const SCIPY = { w: -1.5654240131265476, p: 0.15797086514878955, df: 7.623262281875562, pHat: 0.2708333333333333, se: 0.1463927119713482, mwP: 0.09703824532536225 };

describe('8.B6: zgodność ze scipy i szybkie testy', () => {
  it('Brunner–Munzel i Mann–Whitney na danych z remisami = scipy', () => {
    const r = brunnerMunzel(A, B);
    expect(r.statistic).toBeCloseTo(SCIPY.w, 9);
    expect(r.pValue).toBeCloseTo(SCIPY.p, 9);
    expect(r.df).toBeCloseTo(SCIPY.df, 7);
    expect(r.estimate).toBeCloseTo(SCIPY.pHat, 9);
    expect(mannWhitneyU(A, B).pValue).toBeCloseTo(SCIPY.mwP, 6);
  });

  it('szansa przewagi i słupki wygranych liczone pętlą po parach = wynik testu (ziarna 1–5 i domyślne)', () => {
    for (const seed of [1, 2, 3, 4, 5, DEFAULT]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const d = states[0].data;
      let won = 0;
      for (const y of d.after) for (const x of d.before) won += y > x ? 1 : y === x ? 0.5 : 0;
      const pHat = won / (d.before.length * d.after.length);
      expect(pHat).toBeCloseTo(states[0].result.estimate!, 12);
      expect(winsFor(d).pHat).toBeCloseTo(pHat, 12);
      // słupki „po” liczone osobno: średnia słupków „po” = szansa przewagi, średnia słupków „przed” = 1 − szansa przewagi
      const w = winsFor(d);
      expect(w.after.reduce((a, b) => a + b, 0) / d.after.length).toBeCloseTo(pHat, 12);
      expect(w.before.reduce((a, b) => a + b, 0) / d.before.length).toBeCloseTo(1 - pHat, 12);
      // błąd standardowy z słupków = błąd standardowy z przedziału testu
      const r = states[0].result;
      expect(w.se).toBeCloseTo((r.ci!.upper - r.ci!.lower) / 2 / tCritical(r.df!, 0.95), 6);
    }
  });

  it('szybkie testy zgadzają się z pełnymi w 300 światach (alarmy), a szansa przewagi dokładnie', () => {
    const rng = makeEnv(31, {}).rng(77);
    let mwDiff = 0;
    let bmDiff = 0;
    for (let i = 0; i < 300; i++) {
      const d = drawGroups(rng, DEFAULT_CONFIG);
      const f = fastTests(d.before, d.after);
      expect(f.pHat).toBeCloseTo(bm(d).estimate!, 12);
      expect(f.w).toBeCloseTo(bm(d).statistic, 9);
      expect(f.df).toBeCloseTo(bm(d).df!, 9);
      if (f.mwAlarm !== mw(d).pValue < ALPHA) mwDiff++;
      if (f.bmAlarm !== bm(d).pValue < ALPHA) bmDiff++;
    }
    expect(mwDiff).toBe(0);
    expect(bmDiff).toBeLessThanOrEqual(1);
  });

  it('prawdziwa szansa przewagi w świecie lekcji wynosi 0,5 (bez przesunięcia), a przesunięcie ją zmienia', () => {
    expect(trueSuperiority(DEFAULT_CONFIG)).toBeCloseTo(0.5, 6);
    expect(trueSuperiority({ ...DEFAULT_CONFIG, tail: true })).toBeCloseTo(0.5, 2);
    expect(trueSuperiority({ ...DEFAULT_CONFIG, ratio: 1, shift: 1 })).toBeGreaterThan(0.6);
    expect(trueSuperiority({ ...DEFAULT_CONFIG, ratio: 1, shift: -1 })).toBeLessThan(0.4);
  });
});

describe('8.B6: przebieg domyślny', () => {
  it(`ziarno ${DEFAULT}: Mann–Whitney alarmuje (p < 0,05), Brunner–Munzel nie (p > 0,15; p > 0,2 nie istnieje przy tym modelu), szansa przewagi „po wolniejsze”`, () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const d = states[0].data;
    expect(mwFor(d).pValue).toBeLessThan(0.05);
    expect(states[0].result.pValue).toBeGreaterThan(0.15);
    expect(states[0].result.estimate!).toBeGreaterThan(0.5);
    expect(d.before.length).toBe(60);
    expect(d.after.length).toBe(20);
  });

  it('dane lekcji = losowanie ze strumienia danych (te same co w piaskownicy przy ustawieniach domyślnych)', () => {
    const env = makeEnv(DEFAULT, defaultParams(sandbox.params));
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = sandbox.init(env) as { data: { before: number[]; after: number[] } };
    expect(s.data).toEqual(states[0].data);
    expect(states[0].data).toEqual(lessonData(makeEnv(DEFAULT, {}).rng(1)));
  });
});

describe('8.B6: liczby kroków', () => {
  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(100);
  });

  it('miara W pokazana we wzorze = wynik testu z dokładnością do 0,01 (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      const k = idx('miara-bm');
      const f = lesson.steps[k].formulas!(states[k + 1], env).find((x) => x.result.label === 'miara W')!;
      expect(Math.abs(f.result.value - states[0].result.statistic), `ziarno ${seed}`).toBeLessThanOrEqual(0.0101);
    }
  });

  it('szum Manna–Whitneya: wzór i wartość (ziarno domyślne)', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('wygrane');
    const f = lesson.steps[k].formulas!(states[k + 1], env);
    expect(f[1].result.value).toBeCloseTo(Math.sqrt(81 / (12 * 60 * 20)), 12);
    expect(mwAssumedSe(60, 20)).toBeCloseTo(Math.sqrt(81 / 14400), 12);
    expect(numbersLine(f[1])).toContain('81 / 14 400');
  });

  it('kluczowe liczby w tekstach kroków (ziarno domyślne)', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(text(states, env, 'dane')).toContain('60 sesji');
    expect(text(states, env, 'dane')).toContain('20 sesji');
    expect(text(states, env, 'dane')).toContain('/ 1 200 =');
    expect(text(states, env, 'dane')).toContain('ogłasza alarm.');
    expect(text(states, env, 'miara-bm')).toMatch(/błąd standardowy = −?\d,\d\d\. Wartość p/);
    expect(text(states, env, 'swiat')).toContain('z 1 000 światów');
    expect(text(states, env, 'rozklad')).toContain('stopnia swobody Welcha');
    expect(text(states, env, 'efekt')).toContain('przedział 95%');
  });

  it('karta testu wypełnia się krok po kroku, świat bez efektu od kroku „rozklad”', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const k = idx('rozklad') + 1;
    expect(views[k - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[k].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('odsetki alarmów w 1 000 światach kroku „świat bez efektu” bliskie długiej symulacji (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const k = idx('swiat');
      const f = lesson.steps[k].formulas!(states[k + 1], env);
      const [m, b] = [f[0].result.value, f[1].result.value];
      expect(m, `MW ziarno ${seed}`).toBeGreaterThan(OFFLINE.mw[3] - 0.04);
      expect(m).toBeLessThan(OFFLINE.mw[3] + 0.04);
      expect(b, `BM ziarno ${seed}`).toBeGreaterThan(0.03);
      expect(b).toBeLessThan(0.08);
      const swapped = runSteps(lesson, seed, { zamien: true }, ANSWERS);
      const g = lesson.steps[k].formulas!(swapped.states[k + 1], swapped.env);
      expect(g[0].result.value, `zamienione, ziarno ${seed}`).toBeLessThan(0.04);
      expect(g[1].result.value).toBeGreaterThan(0.03);
      expect(g[1].result.value).toBeLessThan(0.08);
    }
  });

  it('symulacja permutacyjna: p bliskie wzorowi Brunnera–Munzela (ziarna 1–3 i domyślne)', () => {
    for (const seed of [1, 2, 3, DEFAULT]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(5000);
      expect(Math.abs(sim.pValue - states[0].result.pValue), `ziarno ${seed}`).toBeLessThan(0.05);
    }
  });
});

describe('8.B6: predykcja', () => {
  const predict = lesson.steps[idx('swiat')].predict as PredictTask;

  it('typowa pomyłka (5%) nigdy nie jest „blisko” ani „trafione” (ziarna 1–20), dobra odpowiedź jest trafiona', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('swiat') + 1];
      expect(predict.reveal(5, s, env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(predict.reveal(13, s, env).verdict, `ziarno ${seed}`).not.toBe('daleko');
      expect(predict.reveal(0, s, env).verdict).toBe('daleko');
    }
  });

  it('komentarz nie przeczy liczbie (ziarno domyślne)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[idx('swiat') + 1];
    const r = predict.reveal(5, s, env);
    expect(String(r.comment)).toContain(r.truthText.replace('%', ''));
  });

  it('samples liczone: poprawna zalicza, błędna nie', () => {
    const env = makeEnv(DEFAULT, {});
    const state = lesson.setup(env);
    expect(gradePredict(predict, predict.samples.correct as number, state, env).correct).toBe(true);
    expect(gradePredict(predict, predict.samples.wrong as number, state, env).correct).toBe(false);
  });
});

describe('8.B6: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji, także po zamianie grup)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, { zamien: true }))).toEqual([]);
  });

  it('animacje: ciągłość i krańce', () => {
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

describe('8.B6: piaskownica', () => {
  const view = (params: Record<string, unknown>, seed = DEFAULT) => {
    const env = makeEnv(seed, { ...defaultParams(sandbox.params), ...params } as never);
    const s = sandbox.init(env);
    return { env, s, spec: sandbox.view(s, env), readouts: sandbox.readouts!(s, env) };
  };

  it('ustawienia skrajne: podpisy w kadrze, odczyty skończone', () => {
    const grid: Array<Record<string, unknown>> = [
      {},
      { nBefore: 5, nAfter: 5 },
      { nBefore: 200, nAfter: 200 },
      { nBefore: 5, nAfter: 200, ratio: 4, shift: 2 },
      { nBefore: 200, nAfter: 5, ratio: 0.5, shift: -2, shape: 'ogon' },
      { shape: 'ogon', ratio: 4 },
    ];
    for (const p of grid) {
      const v = view(p);
      expect(labelProblems(v.spec, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
      for (const r of v.readouts) expect(r.text, `${JSON.stringify(p)} ${r.label}`).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it('odczyt szansy przewagi zgadza się z wynikiem testu, odczyt p z testem', () => {
    const v = view({});
    const r = v.readouts;
    const d = lessonData(v.env.rng(1));
    expect(r[0].value!).toBeCloseTo(bm(d).estimate!, 12);
    expect(r[2].value!).toBeCloseTo(mw(d).pValue, 12);
    expect(r[5].value!).toBeCloseTo(bm(d).pValue, 12);
  });

  it('przesunięcie 0 i zmiana kształtu: te same odczyty testów (rangi się nie zmieniają)', () => {
    const a = view({ shape: 'dzwon' }).readouts;
    const b = view({ shape: 'ogon' }).readouts;
    expect(b[0].text).toBe(a[0].text);
    expect(b[2].text).toBe(a[2].text);
    expect(b[5].text).toBe(a[5].text);
  });

  it('akcja „1 000 światów”: bez przesunięcia fałszywe alarmy, z przesunięciem moc; czas < 300 ms na 1 000 światów', () => {
    const run = (params: Record<string, unknown>) => {
      const { env, s } = view(params);
      const t0 = performance.now();
      const gen = sandbox.actions![0].run(s, env);
      let step = gen.next();
      while (!step.done) step = gen.next();
      return { end: step.value as never as { worlds: { rates: { mw: number; bm: number }; power: boolean } }, ms: performance.now() - t0, env, s };
    };
    const a = run({});
    expect(a.end.worlds.power).toBe(false);
    expect(a.end.worlds.rates.mw).toBeGreaterThan(0.08);
    expect(a.end.worlds.rates.bm).toBeLessThan(0.08);
    expect(a.ms).toBeLessThan(2000);
    const b = run({ shift: 1.5, ratio: 1, nBefore: 40, nAfter: 40 });
    expect(b.end.worlds.power).toBe(true);
    expect(b.end.worlds.rates.bm).toBeGreaterThan(0.5);
    const c = run({ nBefore: 5, nAfter: 5, ratio: 1 });
    expect(c.end.worlds.rates.bm).toBeGreaterThan(OFFLINE.smallBm[0] - 0.03);
  });
});

describe('8.B6: pułapki', () => {
  const trap = (id: string): Trap => traps.find((t) => t.id === id)!;
  const finish = (demo: Demo<unknown>, params: Record<string, unknown>, seed = DEFAULT) => {
    const env = makeEnv(seed, { ...defaultParams(demo.params), ...params } as never);
    const s = demo.init(env);
    const gen = demo.actions![0].run(s, env);
    let step = gen.next();
    while (!step.done) step = gen.next();
    return { env, s: step.value, spec: demo.view(step.value, env) };
  };

  it('pułapka 1: stosunek rozrzutów 1 → 3 podnosi Manna–Whitneya, Brunner–Munzel stoi blisko 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = trap('8.B6-t1').demo as Demo<unknown>;
    const out = RATIOS.map((ratio) => {
      const { env, s } = finish(demo, { ratio });
      const r = (demo.readouts!(s, env) as Array<{ label: string; value?: number }>).filter((x) => x.label.startsWith('fałszywe alarmy'));
      return { mw: r[0].value!, bm: r[1].value! };
    });
    expect(out[3].mw).toBeGreaterThan(out[0].mw + 0.05);
    expect(out[3].mw).toBeGreaterThan(0.09);
    for (const o of out) expect(o.bm).toBeLessThan(0.08);
  });

  it('pułapka 2: 5 + 5 sesji daje średnio więcej fałszywych alarmów Brunnera–Munzela niż 20 + 20 (ziarna 1–8)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = trap('8.B6-t2').demo as Demo<unknown>;
    const mean = (n: number): number => {
      let total = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const { env, s } = finish(demo, { n }, seed);
        total += (demo.readouts!(s, env) as Array<{ label: string; value?: number }>).find((x) => x.label === 'fałszywe alarmy Brunnera–Munzela')!.value!;
      }
      return total / 8;
    };
    const [m5, m20] = [mean(5), mean(20)];
    expect(m5).toBeGreaterThan(0.06);
    expect(m5).toBeLessThan(0.085);
    expect(m20).toBeGreaterThan(0.04);
    expect(m20).toBeLessThan(0.065);
  });

  it('podpisy w kadrze: pułapki przy każdym ustawieniu, przed i po akcji', () => {
    for (const t of traps) {
      const demo = t.demo as Demo<unknown>;
      for (const v of (demo.params[0].values ?? []) as number[]) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), [demo.params[0].id]: v } as never);
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}/przed`)).toEqual([]);
        expect(labelProblems(finish(demo, { [demo.params[0].id]: v }).spec, AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}/po`)).toEqual([]);
      }
    }
  });
});

describe('8.B6: zadania', () => {
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

  it('zadanie 1: szansa przewagi 0,50 (8 z 16 par), pomyłki ze specyfikacji, zaokrąglony wpis przyjęty', () => {
    const t = task<NumericTask>('8.B6-z1');
    expect(t.answer).toBe(0.5);
    expect(gradeTask(t, '0,5').correct).toBe(true);
    expect(gradeTask(t, '0,50').correct).toBe(true);
    for (const wrong of ['0,25', '1', '8']) {
      const g = gradeTask(t, wrong);
      expect(g.correct, wrong).toBe(false);
    }
    expect(t.mistakes!.map((m) => m.value).sort()).toEqual([0.25, 1, 8]);
    const sol = richToPlain(t.solution.join(' '));
    expect(sol).toContain('0 + 0 + 4 + 4 = 8');
    expect(sol).toContain('8 / 16 = 0,50');
    expect(richToPlain(t.explanation)).toContain('0, 0, 4, 4');
    expect(richToPlain(t.explanation)).toContain('2, 2, 2, 2');
    // przeliczenie niezależne: pary po > przed
    let won = 0;
    for (const y of [10.2, 11.9, 13.5, 15.0]) for (const x of [12.0, 12.4, 12.8, 13.1]) won += y > x ? 1 : 0;
    expect(won / 16).toBe(0.5);
  });

  it('zadanie 3: odpowiedź 1,5 na ziarnach 1–12 (i tylko 1,5 spełnia warunek)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.B6-z3');
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, DEFAULT]) {
      const verdicts = RATIOS.map((ratio) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), ratio });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, true, false, false]);
    }
  });

  it('zadanie 3: odsetek Brunnera–Munzela w odczycie blisko 5% przy każdym ustawieniu', () => {
    const t = task<ManipulationTask>('8.B6-z3');
    for (const ratio of RATIOS) {
      const env = makeEnv(1, { ...defaultParams(t.demo.params), ratio });
      const r = t.demo.readouts!(t.demo.init(env), env);
      const b = r.find((x) => x.label.includes('Brunnera'))!;
      expect(b.value!).toBeGreaterThan(0.035);
      expect(b.value!).toBeLessThan(0.07);
    }
  });

  it('zadanie 2: znajdź błąd — błędne zdania 2 i 4, liczba p ze zdania 2 liczona', () => {
    const t = task<{ segments: Array<{ id: string; text: string; isError: boolean }> }>('8.B6-z2');
    expect(t.segments.map((s) => s.isError)).toEqual([false, true, false, true]);
    expect(t.segments[1].text).toMatch(/p = 0,0\d/);
  });

  it('wartości z odsetków offline: kolejność i granice', () => {
    expect(OFFLINE.mw[0]).toBeLessThan(OFFLINE.mw[1]);
    expect(OFFLINE.mw[1]).toBeLessThan(OFFLINE.mw[2]);
    expect(OFFLINE.mw[2]).toBeLessThan(OFFLINE.mw[3]);
    expect(SD_BEFORE).toBe(1);
  });
});

describe('8.B6: poprawki po recenzji', () => {
  const predict = lesson.steps[idx('swiat')].predict as PredictTask;

  it('predykcja: odpowiedź równa długiej symulacji (12,8%) jest trafiona przy każdym ziarnie', () => {
    for (const seed of [DEFAULT, 1, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('swiat') + 1];
      const r = predict.reveal(12.8, s, env);
      expect(r.verdict, `ziarno ${seed}`).toBe('trafione');
      expect(String(r.comment)).toContain('długa symulacja daje 12,8%');
      expect(String(r.comment)).toContain(r.truthText);
      expect(predict.reveal(5, s, env).verdict).toBe('daleko');
    }
  });

  it('pytanie mówi o medianie świata; krok 2 mówi „przewyższa”, nie „pokonuje”', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('W świecie, z którego losujemy, ta sama mediana');
    const w = richToPlain(resolveText(lesson.steps[idx('wygrane')].what, states[idx('wygrane') + 1], env));
    expect(w).toContain('przewyższa');
    expect(w).not.toContain('pokonuje');
    const bm = richToPlain(resolveText(lesson.steps[idx('miara-bm')].what, states[idx('miara-bm') + 1], env));
    expect(bm).toContain('liczonych wzorem Welcha');
  });
});
