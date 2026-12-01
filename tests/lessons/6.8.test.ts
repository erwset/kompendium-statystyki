/**
 * Testy lekcji 6.8 „Jak zrobić tysiąc prób, mając jedną?”. Wartości liczone niezależnie od model.ts
 * (własne sortowanie i pętle na surowych tablicach stanu), arytmetyka tekstów, klucze odpowiedzi ze specyfikacji,
 * twierdzenia zależne od losowania na wielu ziarnach, pokazy pułapek, animacje i podpisy sceny, słownik.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, LiveFormula, NumericTask, OrderTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_DISTINCT, idxOf, type State } from '../../src/lessons/6.8/lesson';
import { _demos, coverHits, type CoverState, type ReplaceState } from '../../src/lessons/6.8/traps';
import type { WidthState } from '../../src/lessons/6.8/tasks';
import { widthRatio } from '../../src/lessons/6.8/tasks';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_DISTINCT]: 25 };
const N = 40;
const B = 10_000;

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

const sorted = (xs: ArrayLike<number>): number[] => Array.from(xs).sort((a, b) => a - b);
const med = (xs: ArrayLike<number>): number => {
  const s = sorted(xs);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
const sdOf = (xs: number[]): number => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};
const drawMedians = (s: State): number[] => Array.from({ length: B }, (_, j) => med(Array.from(idxOf(s).subarray(j * N, (j + 1) * N), (i) => s.sample[i])));
const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;

describe('lekcja 6.8: dane i wzory', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}: próba, losowania i wzory zgadzają się z przeliczeniem z surowych tablic`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[0];
      expect(s.sample.length).toBe(N);
      for (const v of s.sample) expect(Math.abs(v * 10 - Math.round(v * 10))).toBeLessThan(1e-9);
      // losowania: numery 0…39, B × 40; pierwsze losowanie z potomka strumienia 2 (rng.int)
      expect(idxOf(s).length).toBe(B * N);
      const r = env.rng(2).fork();
      for (let k = 0; k < N; k++) expect(idxOf(s)[k]).toBe(r.int(0, N - 1));
      expect(formulasAt(stepIdx('proba'), states, env)[0].result.value).toBeCloseTo(med(s.sample), 9);
      const distinct = new Set(idxOf(s).subarray(0, N)).size;
      expect(formulasAt(stepIdx('jedno'), states, env)[2].result.value).toBe(distinct);
      const meds = drawMedians(s);
      expect(formulasAt(stepIdx('odloz'), states, env)[0].result.value).toBeCloseTo(meds[2], 9);
      expect(formulasAt(stepIdx('tysiace'), states, env)[0].result.value).toBeCloseTo(sdOf(meds), 2);
      const srt = sorted(meds);
      const w = formulasAt(stepIdx('przedzial'), states, env)[2];
      expect((w.expr[2] as { value: number }).value).toBeCloseTo(srt[249], 6);
      expect((w.expr[0] as { value: number }).value).toBeCloseTo(srt[9749], 6);
    });
  }

  it('maszyna z lekcji 6.1 (krok 7): mediany nowych prób z prawdziwego rozkładu', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const st = states[stepIdx('prawda') + 1];
    const parent = env.rng(3);
    let r: Rng = parent;
    const own: number[] = [];
    for (let j = 0; j < 2000; j++) {
      if (j % 1000 === 0) r = parent.fork();
      own.push(med(Array.from({ length: N }, () => Math.round(12 * Math.exp(0.9 * r.normal()) * 10) / 10)));
    }
    for (let j = 0; j < 2000; j++) expect(st.machine![j]).toBeCloseTo(own[j], 9);
  });

  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const measure = ['p90', 'share', 'mean', 'median'][seed % 4];
      const { states, env } = runSteps(lesson, seed, { measure }, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        const at = `ziarno ${seed}, krok ${step.id}`;
        for (const f of formulasAt(k, states, env)) {
          found += expectArithmetic(formulaText(f), `${at}, wzór`);
          if (f.note) found += expectArithmetic(richToPlain(f.note), `${at}, uwaga`);
        }
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${at}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `${at}, po co`);
      });
      expect(found).toBeGreaterThan(5);
    }
  });
});

// ───────────────────────────── przebieg domyślny i twierdzenia losowe ─────────────────────────────

describe('lekcja 6.8: przebieg domyślny i zdania na wielu ziarnach', () => {
  it('ziarno domyślne: liczby bliskie kotwic specyfikacji', () => {
    const s = lesson.setup(makeEnv(DEFAULT, {}));
    expect(Math.abs(med(s.sample) - 11.2)).toBeLessThan(0.3);
    const meds = drawMedians(s);
    expect(sdOf(meds)).toBeGreaterThan(2.1);
    expect(sdOf(meds)).toBeLessThan(2.4);
    const srt = sorted(meds);
    expect(srt[9749] - srt[249]).toBeGreaterThan(8);
    expect(srt[9749] - srt[249]).toBeLessThan(10);
    const d = new Set(idxOf(s).subarray(0, N)).size;
    expect(Math.abs(d - 25.5)).toBeLessThanOrEqual(2);
    expect(Math.max(...meds.slice(0, 3)) - Math.min(...meds.slice(0, 3))).toBeGreaterThan(1);
  });

  it(`krok 7: iloraz odchyleń w zakresie „zwykle” na ≥ 6 z 8 ziaren; środek przy medianie próby`, { timeout: LESSON_TEST_TIMEOUT }, () => {
    const k7 = stepIdx('prawda');
    let inside = 0;
    for (let seed = 200; seed < 208; seed++) {
      const env = makeEnv(seed, {});
      let s = lesson.setup(env);
      for (let k = 0; k <= k7; k++) s = lesson.steps[k].apply(s, env);
      const meds = drawMedians(s);
      const q = sdOf(meds) / sdOf(Array.from(s.machine!));
      if (q >= 0.6 && q <= 1.6) inside++;
      // środek rozkładu bootstrapowego bliżej mediany próby niż prawdy (gdy próba chybia o ponad 2 min)
      const center = meds.reduce((a, b) => a + b, 0) / B;
      if (Math.abs(med(s.sample) - 12) > 2) expect(Math.abs(center - med(s.sample))).toBeLessThan(Math.abs(center - 12));
    }
    expect(inside).toBeGreaterThanOrEqual(6);
    const why = richToPlain(resolveText(lesson.steps[k7].why, runSteps(lesson, DEFAULT).states[k7 + 1], makeEnv(DEFAULT, {})));
    expect(why).toContain('od ok. 0,6 do 1,6');
  });

  it('predykcja w kroku 3: 25 trafione, 40 daleko (5 ziaren)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[stepIdx('jedno')].predict as PredictTask;
    for (const seed of [DEFAULT, 2, 3, 4, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[stepIdx('jedno') + 1];
      expect(p.reveal(25, st, env).verdict).toBe('trafione');
      expect(p.reveal(40, st, env).verdict).toBe('daleko');
    }
  });
});

// ───────────────────────────── zadania i pułapki ─────────────────────────────

const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

describe('lekcja 6.8: zadania i pułapki', () => {
  it('klucze odpowiedzi ze specyfikacji', () => {
    const z1 = task('6.8-z1') as OrderTask;
    expect(gradeTask(z1, z1.items.map((i) => i.id)).correct).toBe(true);
    const z2 = task('6.8-z2') as CaseStudyTask;
    const [a, b, c] = z2.stages as [NumericTask, NumericTask, ChoiceTask];
    expect(a.answer).toBe(9);
    expect(gradeTask(a, '9').correct).toBe(true);
    expect(gradeTask(a, '12').correct).toBe(false);
    expect(b.answer).toBe(50);
    expect(gradeTask(b, '100').correct).toBe(false);
    expect(gradeTask(c, ['dobrze']).correct).toBe(true);
    expect(c.options.find((o) => o.correct)!.text).toContain('12 min');
    expect(gradeTask(task('6.8-z4') as ChoiceTask, ['blad']).correct).toBe(true);
    expect(gradeTask(task('6.8-z5') as FindErrorTask, ['s3', 's4']).correct).toBe(true);
  });

  it('zadanie 3: przedział węższy przy 160 sesjach; odpowiedź 2 trafiona, 4 daleko (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task('6.8-z3') as PredictTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, {});
      const st = t.demo!.init(env) as WidthState;
      const r = widthRatio(st);
      expect(r, `ziarno ${seed}`).toBeGreaterThan(1.2);
      expect(t.reveal(2, st, env).verdict).toBe('trafione');
      expect(t.reveal(4, st, env).verdict).toBe('daleko');
    }
  });

  it('pułapki: bez zwracania szerokość zero; średnia z 10 sesji trafia rzadziej niż obiecane 95 na 100', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2]) {
      const off = _demos.replaceDemo.init(makeEnv(seed, { replace: false })) as ReplaceState;
      expect(Math.max(...off.results) - Math.min(...off.results)).toBe(0);
      expect(off.distinct).toBe(N);
      const on = _demos.replaceDemo.init(makeEnv(seed, { replace: true })) as ReplaceState;
      expect(Math.max(...on.results)).toBeGreaterThan(Math.min(...on.results));
    }
    const c = _demos.coverDemo.init(makeEnv(DEFAULT, {})) as CoverState;
    expect(coverHits(c)).toBeLessThan(91);
    expect(coverHits(c)).toBeGreaterThan(70);
    // pułapka 1: przy B = 100 granice skaczą bardziej niż przy 10 000; 160 sesji — wyraźnie węziej
    const sdW = (p: Params): number => _demos.repsDemo.readouts!(_demos.repsDemo.init(makeEnv(DEFAULT, p)), makeEnv(DEFAULT, p))[1].value!;
    const meanW = (p: Params): number => _demos.repsDemo.readouts!(_demos.repsDemo.init(makeEnv(DEFAULT, p)), makeEnv(DEFAULT, p))[0].value!;
    expect(sdW({ b: 100, n: 40 })).toBeGreaterThan(sdW({ b: 10_000, n: 40 }));
    expect(meanW({ b: 1000, n: 40 }) / meanW({ b: 1000, n: 160 })).toBeGreaterThan(1.5);
  });
});

// ───────────────────────────── scena ─────────────────────────────

describe('lekcja 6.8: scena i animacje', () => {
  it('podpisy nie nachodzą na siebie i mieszczą się w kadrze (kroki, 3 ziarna, 2 miary)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const measure of ['p90', 'share']) {
        const { views } = runSteps(lesson, seed, { measure }, ANSWERS);
        views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${measure}, pozycja ${i}`)).toEqual([]));
      }
    }
  });

  it('podpisy w piaskownicy, pułapkach i zadaniach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(spec, area.W, area.H, where)).toEqual([]);
    for (const p of [{}, { n: 10, measure: 'share', b: 100 }, { n: 320, measure: 'p90', b: 1000, level: 99 }, { replace: false, measure: 'sd', b: 100 }] as Params[]) {
      const env = makeEnv(DEFAULT, p);
      check(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica, `piaskownica ${JSON.stringify(p)}`);
    }
    for (const trap of lesson.traps) {
      for (const params of [{}, { b: 10_000, n: 160, replace: false, measure: 'median' }] as Params[]) {
        const env = makeEnv(DEFAULT, params);
        check(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki, `pułapka ${trap.id}`);
      }
    }
    const t3 = task('6.8-z3') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    check(t3.demo!.view(t3.demo!.init(env), env), AREA.zadania, 'zadanie 6.8-z3');
  });

  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; ciągłość aktorów; klatka szybka', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `krok ${step.id}: ms na klatkę`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('lekcja 6.8: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; nowe terminy z nazwą angielską', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((step, k) => {
      texts.push(resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env));
      for (const f of formulasAt(k, states, env)) if (f.note) texts.push(f.note);
      if (step.predict) texts.push(step.predict.prompt, step.predict.explanation, ...step.predict.hints);
    });
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    const all = (t: Task): void => {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
      if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((s) => s.why));
      if (t.kind === 'studium') t.stages.forEach(all);
    };
    lesson.tasks.forEach(all);
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    const joined = texts.join('\n');
    for (const [pl, en] of [['próba bootstrapowa', 'bootstrap resample'], ['rozkład bootstrapowy', 'bootstrap distribution'], ['bootstrap', 'bootstrap'], ['przedział percentylowy', 'percentile interval']]) {
      expect(joined).toContain(`[[${pl}]] (${en})`);
      expect(findTerm(pl)?.lessons).toContain('6.8');
    }
  });
});
