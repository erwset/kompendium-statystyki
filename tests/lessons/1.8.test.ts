/**
 * Lekcja 1.8 „Dystrybuanta empiryczna i wykres kwantyl–kwantyl” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone z surowych zestawów (filtrowanie i sortowanie, bez model.ts).
 *   3. Wzory kroków, piaskownicy i pułapek przeliczone z danych stanu; „pokazane składniki dają pokazany wynik”.
 *   4. Twierdzenia zależne od losowania (krok 6, pułapki) na wielu ziarnach.
 *   5. Predykcja, zadania (klucze, manipulacja na całej siatce suwaka), animacje, podpisy w kadrze, słownik.
 *   6. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_P95, type State } from '../../src/lessons/1.8/lesson';
import { logNormalDist, normalQuantile } from '../../src/stats/dist';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const B14 = [15, 13, 17, 41, 14, 16, 12, 18, 15, 22, 16, 19, 13, 24, 17, 15, 34, 14, 20, 18];
const B15 = [19, 17, 21, 16, 20, 18, 22, 15, 19, 21, 17, 20, 18, 14, 22, 19, 16, 21, 18, 20];
const sorted = (xs: ArrayLike<number>): number[] => Array.from(xs).sort((a, b) => a - b);
const atMost = (xs: ArrayLike<number>, x: number): number => Array.from(xs).filter((v) => v <= x + 1e-9).length;
/** Percentyl ze schodków: pierwszy pomiar w szeregu, przy którym odsetek ≤ x sięga p. */
const stepP = (xs: ArrayLike<number>, p: number): number => {
  const s = sorted(xs);
  return s.find((v) => atMost(s, v) / s.length >= p - 1e-12)!;
};
const median = (xs: ArrayLike<number>): number => {
  const s = sorted(xs);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const meanOf = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, v) => a + v, 0) / xs.length;
const sdOf = (xs: ArrayLike<number>): number => {
  const m = meanOf(xs);
  return Math.sqrt(Array.from(xs).reduce((a, v) => a + (v - m) ** 2, 0) / xs.length);
};
const TAIL = logNormalDist(Math.log(4), 0.6);
/** Odległość schodków próby z logu (0,1 ms) od prawdy generatora — sprawdzana na skokach. */
function distToTruth(xs: ArrayLike<number>): number {
  const s = sorted(xs);
  const F = (x: number): number => (x <= 12 ? 0 : TAIL.cdf(x - 12));
  return Math.max(...s.map((x) => Math.max(Math.abs(atMost(s, x) / s.length - F(x + 0.05)), Math.abs(s.filter((v) => v < x - 1e-9).length / s.length - F(x - 0.05)))));
}
const fmt = (x: number, d: number): string => x.toFixed(d).replace('.', ',').replace('-', '−');

/** Wzór jako tekst „a op b = wynik” do expectArithmetic. */
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
function checkFormulas(fs: LiveFormula[] | undefined, where: string): number {
  return (fs ?? []).reduce((n, f) => n + expectArithmetic(formulaText(f), where), 0);
}

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const formulasAt = (id: string, seed: number, params: Params = {}): { state: State; f: LiveFormula[] } => {
  const { states, env } = runSteps(lesson, seed, params);
  const k = stepIdx(id);
  return { state: states[k], f: lesson.steps[k - 1].formulas!(states[k], env) };
};
const demoEnv = (demo: Demo<unknown>, seed: number, over: Params = {}) => makeEnv(seed, { ...defaultParams(demo.params), ...over });

// ───────────────────────────── 1. liczby ze specyfikacji ─────────────────────────────

describe('lekcja 1.8: liczby ze specyfikacji z surowych zestawów', () => {
  it('sumy, średnie, mediany, odchylenia', () => {
    expect([B14, B15].map((x) => x.reduce((a, v) => a + v, 0))).toEqual([373, 373]);
    expect(meanOf(B14)).toBeCloseTo(18.65, 10);
    expect([median(B14), median(B15)]).toEqual([16.5, 19]);
    expect(fmt(sdOf(B14), 2)).toBe('7,03');
    expect(fmt(sdOf(B15), 2)).toBe('2,24');
  });
  it('krok QQ podaje odchylenie standardowe tak jak 1.4 i 1.6 (dzielone przez liczbę pomiarów): 2,24 i 7,03 ms', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const why = richToPlain(resolveText(lesson.steps[stepIdx('qq') - 1].why, states[stepIdx('qq')], env));
    expect(why).toMatch(new RegExp(`${fmt(sdOf(B15), 2)}\\sms zamiast ${fmt(sdOf(B14), 2)}\\sms`));
  });
  it('schodki przy 16,7 / 20 / 21 / 33,3 ms, p95 ze schodków i pary QQ', () => {
    const at = (x: number) => [atMost(B14, x) / 20, atMost(B15, x) / 20];
    expect(at(16.7)).toEqual([0.5, 0.2]);
    expect(at(20)).toEqual([0.8, 0.75]);
    expect(at(21)).toEqual([0.8, 0.9]);
    expect(at(33.3)).toEqual([0.9, 1]);
    expect([stepP(B14, 0.95), stepP(B15, 0.95)]).toEqual([34, 22]);
    const d = sorted(B14).map((x, i) => sorted(B15)[i] - x);
    expect(d.slice(0, 16).every((v) => v >= 1 && v <= 3)).toBe(true);
    expect(d.slice(16)).toEqual([-1, -3, -12, -19]);
  });
});

// ───────────────────────────── 2. wzory kroków ─────────────────────────────

describe('lekcja 1.8: wzory kroków przeliczone z danych stanu', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: kroki 1–7`, () => {
      const { states, env } = runSteps(lesson, seed);
      const F = (id: string) => lesson.steps[stepIdx(id) - 1].formulas!(states[stepIdx(id)], env);
      expect(F('buildy').map((f) => f.result.text)).toEqual(['18,65', '18,65']);
      expect(F('schodki').map(formulaText)).toEqual(['18 / 20 = 0,90', '2 / 20 = 10%']);
      expect(F('odwrotnie').map((f) => f.result.text)).toEqual(['19', '34', '0,95']);
      expect(F('qq').map(formulaText)).toEqual(['19 − 16 = 3', '22 − 34 = −12', '22 − 41 = −19']);
      expect(F('odpowiedz').map((f) => f.result.text)).toEqual(['16,5', '19']);
      // krok 6: z surowego losowania w stanie
      const gen = sorted(states[stepIdx('dzwon')].gen);
      expect(gen.length).toBe(1000);
      const m = meanOf(gen);
      const s = sdOf(gen);
      const bellMax = normalQuantile((1000 - 0.5) / 1000, m, s);
      const f6 = F('dzwon');
      expect(f6[0].result.text).toBe('950');
      expect(formulaText(f6[1])).toBe(`${fmt(gen[999], 1)} − ${fmt(bellMax, 1)} = ${fmt(Math.round(gen[999] * 10) / 10 - Math.round(bellMax * 10) / 10, 1)}`);
      const what = richToPlain(resolveText(lesson.steps[stepIdx('dzwon') - 1].what, states[stepIdx('dzwon')], env));
      expect(what).toContain(`p95 ze schodków = ${fmt(stepP(gen, 0.95), 1)} ms`);
      expect(what).toContain(`największy pomiar to ${fmt(gen[999], 1)} ms, a dzwon przewiduje ${fmt(bellMax, 1)} ms`);
    });
  }

  it('krok 4: suwak progu na siatce co 0,5 ms — odsetki ponad budżetem z filtrowania', () => {
    for (let k = 0; k <= 70; k += 5) {
      const t = 10 + k * 0.5;
      const { f } = formulasAt('dwa', DEFAULT, { prog: t });
      expect(f.map((x) => x.result.text), `próg ${t}`).toEqual([B14, B15].map((b) => `${Math.round((100 * (20 - atMost(b, t))) / 20)}%`));
    }
  });

  it('pokazane składniki dają pokazany wynik: kroki (ziarna 1–20), piaskownica, pułapki', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((st, i) => {
        found += checkFormulas(st.formulas?.(states[i + 1], env), `ziarno ${seed}, krok ${st.id}`);
        found += expectArithmetic(richToPlain(resolveText(st.what, states[i + 1], env)), `ziarno ${seed}, krok ${st.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(st.why, states[i + 1], env)), `ziarno ${seed}, krok ${st.id}, po co`);
      });
    }
    const demos: Array<[string, Demo<unknown>, Params[]]> = [
      ['piaskownica', lesson.sandbox as Demo<unknown>, [{}, { zbior: 'gen20' }, { zbior: 'gen1000', poziom: 0.57 }, { prog: 10 }, { prog: 45, poziom: 0.99 }]],
      ...lesson.traps.map((t) => [t.id, t.demo as Demo<unknown>, [{}, ...(t.demo!.params.length ? [{ n: '1000' }] : [])]] as [string, Demo<unknown>, Params[]]),
    ];
    for (const [name, demo, variants] of demos) {
      for (const over of variants) {
        for (const seed of [1, 2, 12345]) {
          const env = demoEnv(demo, seed, over);
          found += checkFormulas(demo.formulas?.(demo.init(env), env), `${name} ${JSON.stringify(over)} ziarno ${seed}`);
        }
      }
    }
    expect(found).toBeGreaterThan(200);
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── 3. twierdzenia zależne od losowania ─────────────────────────────

describe('lekcja 1.8: twierdzenia zależne od losowania', () => {
  it('krok 6 (ziarna 1–30): prawy koniec odbija w górę, lewy koniec nad przekątną, p95 blisko prawdy 22,7 ms', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const gen = sorted(lesson.setup(makeEnv(seed, {})).gen);
      const m = meanOf(gen);
      const s = sdOf(gen);
      expect(gen[999] - normalQuantile(0.9995, m, s), `ziarno ${seed}`).toBeGreaterThan(3);
      expect(normalQuantile(0.0005, m, s)).toBeLessThan(12);
      expect(gen[0]).toBeGreaterThanOrEqual(12);
      expect(Math.abs(stepP(gen, 0.95) - 22.7), `ziarno ${seed}`).toBeLessThan(1.5);
    }
  });

  it('pułapka 1: typowa odległość od prawdy ok. 0,17 przy 20 i ok. 0,02 przy 1 000 pomiarach', () => {
    const demo = lesson.traps[0].demo as Demo<{ sample: Float64Array }>;
    const med = (n: string, seeds: number) => median(Array.from({ length: seeds }, (_, i) => distToTruth(demo.init(demoEnv(demo as Demo<unknown>, i + 1, { n })).sample)));
    expect(fmt(med('20', 60), 2)).toMatch(/^0,1[5-9]$/);
    expect(fmt(med('1000', 15), 2)).toMatch(/^0,0[23]$/);
    const body = richToPlain(lesson.traps[0].body);
    expect(body.replace(/\s/g, ' ')).toContain('zwykle ok. 0,17, przy 1 000 pomiarach — ok. 0,02');
  });

  it('pułapka 2 (ziarna 1–120): największe pomiary dwóch prób różnią się zwykle o ok. 3,5 ms, co dziesiąte o ponad 10 ms; mediany o ok. 0,6 ms', () => {
    const demo = lesson.traps[1].demo as Demo<{ a: Float64Array; b: Float64Array }>;
    const maxD: number[] = [];
    const medD: number[] = [];
    for (let seed = 1; seed <= 120; seed++) {
      const s = demo.init(demoEnv(demo as Demo<unknown>, seed));
      maxD.push(Math.abs(Math.max(...s.a) - Math.max(...s.b)));
      medD.push(Math.abs(median(s.a) - median(s.b)));
    }
    expect(median(maxD)).toBeGreaterThan(2.5);
    expect(median(maxD)).toBeLessThan(4.5);
    const share = maxD.filter((d) => d > 10).length / maxD.length;
    expect(share).toBeGreaterThan(0.03);
    expect(share).toBeLessThan(0.2);
    expect(median(medD)).toBeGreaterThan(0.35);
    expect(median(medD)).toBeLessThan(0.9);
  });
});

// ───────────────────────────── 4. predykcja i zadania ─────────────────────────────

describe('lekcja 1.8: predykcja i zadania', () => {
  it('predykcja w kroku 3: 34 trafione, 34,35 i 41 nie; treść bez wyniku', () => {
    const step = lesson.steps[stepIdx('odwrotnie') - 1];
    const p = step.predict!;
    expect(p.id).toBe(PREDICT_P95);
    const { states, env } = runSteps(lesson, DEFAULT);
    const r = (a: number) => p.reveal(a, states[stepIdx('odwrotnie')], env).verdict;
    expect(r(34)).toBe('trafione');
    expect(r(34.35)).not.toBe('trafione');
    expect(r(41)).toBe('daleko');
    expect(richToPlain(p.prompt)).not.toMatch(/\b34\b/);
    expect(richToPlain(p.hints[0])).not.toMatch(/\b34\b/);
  });

  it('zadanie 1: 43 ms; pomyłki 43,75 / 33 / 58 z diagnozą', () => {
    const t = lesson.tasks.find((x) => x.id === '1.8-z1') as NumericTask;
    const W = [26, 31, 22, 58, 24, 27, 29, 21, 33, 25, 28, 43, 22, 26, 24, 30, 27, 23, 29, 25];
    expect(stepP(W, 0.95)).toBe(43);
    expect(t.answer).toBe(43);
    expect(gradeTask(t, '43').correct).toBe(true);
    for (const bad of ['43,75', '33', '58']) {
      expect(gradeTask(t, bad).correct, bad).toBe(false);
      expect(t.mistakes!.some((m) => Math.abs(m.value - Number(bad.replace(',', '.'))) < 0.01), bad).toBe(true);
    }
  });

  it('zadanie 2: długi prawy ogon ma wykres 2; zbiory z pokazu mają opisane kształty', () => {
    const t = lesson.tasks.find((x) => x.id === '1.8-z2') as NumericTask;
    expect(gradeTask(t, '2').correct).toBe(true);
    for (const bad of ['1', '3', '4']) expect(gradeTask(t, bad).correct).toBe(false);
    for (const seed of [DEFAULT, 2, 12345]) {
      const d = (t.demo as Demo<{ data: Record<string, Float64Array> }>).init(makeEnv(seed, {})).data;
      const z = (xs: Float64Array) => {
        const s = sorted(xs);
        const m = meanOf(s);
        const sd = sdOf(s);
        return { top: (s[s.length - 1] - m) / sd, bottom: (s[0] - m) / sd };
      };
      expect(z(d.ogon).top, `ziarno ${seed}`).toBeGreaterThan(5);
      expect(z(d.dzwon).top).toBeLessThan(4.2);
      expect(Math.max(...d.przyciete)).toBeLessThanOrEqual(60);
      expect(Math.min(...d.przyciete)).toBeGreaterThanOrEqual(50);
      expect(Array.from(d.zaokraglone).every((v) => Number.isInteger(v))).toBe(true);
    }
  });

  it('zadanie 3: na całej siatce 10–45 ms zaliczone tylko 21 ms; status podaje prawdziwe odsetki', () => {
    const t = lesson.tasks.find((x) => x.id === '1.8-z3') as ManipulationTask;
    const passed: number[] = [];
    for (let k = 0; k <= 70; k++) {
      const v = 10 + k * 0.5;
      const env = demoEnv(t.demo as Demo<unknown>, DEFAULT, { prog: v });
      const r = gradeManipulation(t, t.demo.init(env), env);
      const above = (b: number[]) => `${Math.round((100 * (20 - atMost(b, v))) / 20)}%`;
      const holds = Array.from({ length: 71 }, (_, j) => 10 + j * 0.5).filter((u) => u >= v).every((u) => atMost(B15, u) >= atMost(B14, u));
      const status = richToPlain(r.status);
      expect(status, `próg ${v}`).toContain(`build 1.4 — ${above(B14)}, build 1.5 — ${above(B15)}`);
      expect(status, `próg ${v}`).toContain(`w górę: ${holds ? 'tak' : 'nie'}.`);
      if (r.ok) passed.push(v);
    }
    expect(passed).toEqual([21]);
  });

  it('zadanie 4: błędne zdania 2 i 4', () => {
    const t = lesson.tasks.find((x) => x.id === '1.8-z4') as FindErrorTask;
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(gradeTask(t, ['s2', 's4']).correct).toBe(true);
    expect(gradeTask(t, ['s2']).correct).toBe(false);
  });
});

// ───────────────────────────── 5. animacje, kadr, słownik ─────────────────────────────

describe('lekcja 1.8: animacje, podpisy w kadrze, słownik', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków aktorów; klatka szybka', () => {
    const { states, views, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((st, k) => {
      if (!st.animate) return;
      expect(st.animate.frame(states[k], states[k + 1], 0, env), st.id).toEqual(views[k]);
      expect(st.animate.frame(states[k], states[k + 1], 1, env), st.id).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) st.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `${st.id}: czas klatki`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('podpisy bez nachodzenia i w kadrze: kroki (z klatkami animacji), piaskownica, pułapki, zadania', () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string) => problems.push(...labelProblems(spec, area.W, area.H, where));
    for (const seed of SEEDS) {
      const { states, views, env } = runSteps(lesson, seed);
      views.forEach((v, i) => check(v, AREA.kroki, `ziarno ${seed}, pozycja ${i}`));
      lesson.steps.forEach((st, k) => {
        if (st.animate) for (const t of [0.5, 0.9]) check(st.animate.frame(states[k], states[k + 1], t, env), AREA.kroki, `${st.id} t=${t}`);
      });
      for (const prog of [10, 16.7, 45]) check(runSteps(lesson, seed, { prog }).views[stepIdx('dwa')], AREA.kroki, `dwa, próg ${prog}`);
      const sb = lesson.sandbox as Demo<unknown>;
      for (const over of <Params[]>[{}, { zbior: 'gen20' }, { zbior: 'gen1000' }, { widok: 'qq' }, { widok: 'dzwon', zbior: 'gen1000' }, { prog: 10, poziom: 0.5 }, { prog: 45, poziom: 0.99 }]) {
        const env2 = demoEnv(sb, seed, over);
        check(sb.view(sb.init(env2), env2), AREA.piaskownica, `piaskownica ${JSON.stringify(over)}`);
      }
      for (const t of lesson.traps) {
        const env2 = demoEnv(t.demo as Demo<unknown>, seed);
        check(t.demo!.view(t.demo!.init(env2), env2), AREA.pulapki, `pułapka ${t.id}`);
      }
      for (const t of lesson.tasks) {
        const demo = (t as { demo?: Demo<unknown> }).demo;
        if (!demo) continue;
        const env2 = demoEnv(demo, seed);
        check(demo.view(demo.init(env2), env2), AREA.zadania, `zadanie ${t.id}`);
      }
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] w krokach trafiają w słownik; hasła lekcji mają nazwę angielską przy pierwszym użyciu', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const text = lesson.steps.map((st, i) => `${resolveText(st.what, states[i + 1], env)} ${resolveText(st.why, states[i + 1], env)}`).join(' ');
    const links = [...text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(5);
    for (const l of links) expect(findTerm(l), l).toBeDefined();
    for (const [id, en] of [
      ['dystrybuanta empiryczna', 'empirical cumulative distribution function, ECDF'],
      ['wykres kwantyl–kwantyl', 'quantile–quantile plot, QQ plot'],
      ['krótki ogon', 'light tail'],
    ]) {
      expect(findTerm(id)!.en).toBe(en);
      expect(text).toContain(`[[${id}]] (${en})`);
    }
  });
});

// ───────────────────────────── 6. przebieg domyślny ─────────────────────────────

describe('lekcja 1.8: przebieg domyślny (kryteria wyboru ziarna)', () => {
  it(`ziarno ${DEFAULT}: p95 kroku 6 w 22,5–22,9 ms, wyraźny ogon; pułapka 2 pokazuje typowe końce`, () => {
    const gen = sorted(lesson.setup(makeEnv(DEFAULT, {})).gen);
    expect(stepP(gen, 0.95)).toBeGreaterThanOrEqual(22.5);
    expect(stepP(gen, 0.95)).toBeLessThanOrEqual(22.9);
    expect(gen[999] - normalQuantile(0.9995, meanOf(gen), sdOf(gen))).toBeGreaterThan(6);
    const demo = lesson.traps[1].demo as Demo<{ a: Float64Array; b: Float64Array }>;
    const s = demo.init(demoEnv(demo as Demo<unknown>, DEFAULT));
    const dMax = Math.abs(Math.max(...s.a) - Math.max(...s.b));
    expect(dMax).toBeGreaterThanOrEqual(3);
    expect(dMax).toBeLessThanOrEqual(8);
    expect(Math.abs(median(s.a) - median(s.b))).toBeLessThanOrEqual(0.8);
  });
});
