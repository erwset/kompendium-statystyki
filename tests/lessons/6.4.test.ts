/**
 * Testy lekcji 6.4 „Który przepis lepiej trafia w wadliwy fragment podłogi?”. Wartości liczone niezależnie
 * od model.ts (własne losowanie dni z Rng, własne pętle na strzałach), arytmetyka wzorów i tekstów, klucze
 * odpowiedzi ze specyfikacji, twierdzenia zależne od losowania na wielu ziarnach, animacja i podpisy sceny.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';
import lesson, { PREDICT_BEST, _test, type State } from '../../src/lessons/6.4/lesson';
import { sandbox } from '../../src/lessons/6.4/sandbox';
import { z3Verdict } from '../../src/lessons/6.4/tasks';
import { meanBiasLimit } from '../../src/lessons/6.4/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_BEST]: 'B' };
const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

/** Arena: x −4…10, z −10…−4; usterka (4; −7), środek Areny (3; −7). */
const TRUTH = [4, -7];
const CENTER = [3, -7];

/** Własne losowanie jednego dnia (reguły ze specyfikacji): 70% dzwon 0,5 m, 30% dzwon 2,5 m w granicach Areny. */
function myDay(day: Rng, n: number): number[][] {
  const main = day.fork();
  const sc = day.fork();
  const pair = (r: Rng, sd: number): number[] => {
    const rad = sd * Math.sqrt(-2 * Math.log(1 - r.float()));
    const ang = 2 * Math.PI * r.float();
    return [rad * Math.cos(ang), rad * Math.sin(ang)];
  };
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    const far = main.float() < 0.3;
    let p = pair(main, 0.5);
    while (far) {
      p = pair(sc, 2.5);
      const x = TRUTH[0] + p[0];
      const z = TRUTH[1] + p[1];
      if (x >= -4 && x <= 10 && z >= -10 && z <= -4) break;
    }
    out.push(p);
  }
  return out;
}
const med = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
/** Obciążenie, rozrzut i błąd łączny (wprost: pierwiastek ze średniego kwadratu odległości od prawdy). */
function measures(shots: number[][]): { bias: number; spread: number; rmse: number } {
  const cx = shots.reduce((a, p) => a + p[0], 0) / shots.length;
  const cz = shots.reduce((a, p) => a + p[1], 0) / shots.length;
  const spread = Math.sqrt(shots.reduce((a, p) => a + (p[0] - cx) ** 2 + (p[1] - cz) ** 2, 0) / shots.length);
  const rmse = Math.sqrt(shots.reduce((a, p) => a + p[0] ** 2 + p[1] ** 2, 0) / shots.length);
  return { bias: Math.hypot(cx, cz), spread, rmse };
}
const pairs = (a: Float64Array): number[][] => Array.from({ length: a.length / 2 }, (_, i) => [a[2 * i], a[2 * i + 1]]);
const shotsC = (a: Float64Array): number[][] => pairs(a).map(([x, z]) => [0.5 * x + 0.5 * (CENTER[0] - TRUTH[0]), 0.5 * z + 0.5 * (CENTER[1] - TRUTH[1])]);
const scoresOf = (s: State) => ({ A: measures(pairs(s.a)), B: measures(pairs(s.b)), C: measures(shotsC(s.a)) });
/** Liczba z napisu „błąd łączny 0,37 m” pod tarczą. */
function labelValue(spec: SceneSpec, key: string): number {
  const l = spec.actors.flatMap((a) => (a.kind === 'labels' ? a.items : [])).find((i) => i.key === key);
  return parseNumber(l!.text.replace(/^[^\d−-]+/, '').replace(/ m$/, ''))!;
}

describe('lekcja 6.4: dane i wzory', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}: dni, strzały i odczyty zgadzają się z przeliczeniem inną drogą`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[stepIdx('laczny') + 1];
      // pierwsze dni: własne losowanie → średnia i mediana
      const parent = env.rng(1);
      for (let d = 0; d < 5; d++) {
        const ev = myDay(parent.fork(), 10);
        const ax = ev.reduce((a, p) => a + p[0], 0) / 10;
        expect(s.a[2 * d]).toBeCloseTo(ax, 10);
        expect(s.b[2 * d + 1]).toBeCloseTo(med(ev.map((p) => p[1])), 10);
        if (d === 0) expect(Array.from(s.day0)).toEqual(ev.flat());
      }
      const sc = scoresOf(s);
      const v = views[stepIdx('laczny') + 1];
      for (const e of ['A', 'B', 'C'] as const) {
        expect(Math.abs(labelValue(v, `obc-${e}`) - sc[e].bias)).toBeLessThan(0.0051);
        expect(Math.abs(labelValue(v, `roz-${e}`) - sc[e].spread)).toBeLessThan(0.0051);
        expect(Math.abs(labelValue(v, `lacz-${e}`) - sc[e].rmse)).toBeLessThan(0.0125);
      }
      // krok 1: średnia x zdarzeń pierwszego dnia
      const f1 = formulasAt(stepIdx('dzien'), states, env);
      expect(f1[0].result.value).toBeCloseTo(TRUTH[0] + pairs(s.day0).reduce((a, p) => a + p[0], 0) / 10, 2);
    });
  }

  it('pokazane składniki dają pokazany wynik (ziarna 1–20): wzory, rachunki w tekstach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const at = `ziarno ${seed}, krok ${step.id}`;
        for (const f of formulasAt(k, states, env)) {
          // wynik policzony z POKAZANYCH składników
          const js = f.expr.map((t) => (typeof t === 'string' ? ({ '×': '*', '/': '/', '+': '+', '−': '-', '(': '(', ')': ')', 'pierwiastek z (': 'Math.sqrt(' } as Record<string, string>)[t] : `(${parseNumber(t.text)})`)).join(' ');
          const val = new Function(`return ${js};`)() as number;
          const d = (/,(\d+)/.exec(f.result.text)?.[1] ?? '').length;
          expect(Math.abs(val - parseNumber(f.result.text)!), `${at}: ${f.result.label}`).toBeLessThanOrEqual(0.5 * 10 ** -d * 1.001 + 1e-12);
          found++;
        }
        const what = richToPlain(resolveText(step.what, states[k + 1], env));
        expectArithmetic(what, `${at}, co robimy`);
        expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `${at}, po co`);
        // „√(0,51² + 0,27²) = √(0,2601 + 0,0729) = √0,3330 = 0,58 m”
        for (const mm of what.matchAll(/√\(([\d,]+)² \+ ([\d,]+)²\) = √\(([\d,]+) \+ ([\d,]+)\) = √([\d,]+) = ([\d,]+) m/g)) {
          const [b, sp, b2, s2, tot, r] = mm.slice(1).map((x) => parseNumber(x)!);
          expect(b2).toBeCloseTo(b * b, 9);
          expect(s2).toBeCloseTo(sp * sp, 9);
          expect(tot).toBeCloseTo(b2 + s2, 9);
          expect(Math.abs(Math.sqrt(tot) - r)).toBeLessThanOrEqual(0.005001);
          found++;
        }
      });
    }
    expect(found).toBeGreaterThan(200);
  });
});

// ───────────────────────────── twierdzenia ze specyfikacji ─────────────────────────────

describe('lekcja 6.4: twierdzenia zależne od losowania', () => {
  it('przy 10 zdarzeniach (ziarna 1–8): B ma najmniejszy błąd łączny, C najmniejszy rozrzut, A i B prawie nieobciążone, C o ok. 0,5 m', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sc = scoresOf(states[stepIdx('laczny') + 1]);
      expect(sc.B.rmse, `ziarno ${seed}`).toBeLessThan(Math.min(sc.A.rmse, sc.C.rmse) - 0.08);
      expect(sc.C.spread).toBeLessThan(Math.min(sc.A.spread, sc.B.spread));
      expect(Math.max(sc.A.bias, sc.B.bias)).toBeLessThan(0.07);
      expect(Math.abs(sc.C.bias - 0.507)).toBeLessThan(0.06);
      // kotwice ze specyfikacji ±6%
      for (const [e, r] of [['A', 0.531], ['B', 0.367], ['C', 0.572]] as const) expect(Math.abs(sc[e].rmse / r - 1), `ziarno ${seed}, ${e}`).toBeLessThan(0.07);
    }
  });

  it('przebieg domyślny: liczby blisko kotwic, w kroku 5 suwak 5 i 1 000 — zgodność A i B, C stoi na ok. 0,5 m', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const at = (n: number) => scoresOf(runSteps(lesson, DEFAULT, { n }, ANSWERS).states[stepIdx('liczebnosc') + 1]);
    const s5 = at(5);
    expect(s5.C.rmse).toBeLessThan(s5.A.rmse);
    expect(s5.B.rmse).toBeLessThan(s5.C.rmse);
    const s1000 = at(1000);
    expect(s1000.A.rmse).toBeLessThan(0.08);
    expect(s1000.B.rmse).toBeLessThan(0.06);
    expect(s1000.C.rmse).toBeGreaterThan(0.45);
    const run = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s10 = scoresOf(run.states[stepIdx('laczny') + 1]);
    for (const [e, r] of [['A', 0.531], ['B', 0.367], ['C', 0.572]] as const) expect(Math.abs(s10[e].rmse - r)).toBeLessThan(0.015);
    // kryteria wyboru ziarna: pokazane A 0,54 / B 0,37 / C 0,57 (jak w specyfikacji), C: 0,50 i 0,27;
    // pierwszy dzień: co najmniej 2 zdarzenia dalej niż 1,5 m, co najwyżej 2 poza wycinkiem, najbliżej trafia B
    const v = run.views[stepIdx('laczny') + 1];
    expect([labelValue(v, 'lacz-A'), labelValue(v, 'lacz-B'), labelValue(v, 'lacz-C'), labelValue(v, 'obc-C'), labelValue(v, 'roz-C')]).toEqual([0.54, 0.37, 0.57, 0.5, 0.27]);
    const day0 = pairs(run.states[1].day0);
    expect(day0.filter(([x, z]) => Math.hypot(x, z) > 1.5).length).toBeGreaterThanOrEqual(2);
    expect(day0.filter(([x, z]) => Math.abs(x) >= 2 || Math.abs(z) >= 2).length).toBeLessThanOrEqual(2);
    const s1 = run.states[1];
    const miss = (p: number[]) => Math.hypot(p[0], p[1]);
    expect(miss(pairs(s1.b)[0])).toBeLessThan(Math.min(miss(pairs(s1.a)[0]), miss(shotsC(s1.a)[0])));
  });

  it('piaskownica: bez rozproszonych A wygrywa z B; usterka w środku — C wygrywa (ziarno domyślne i 2)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2]) {
      const r = (params: Record<string, number>) => sandbox.readouts!(sandbox.init(makeEnv(seed, { n: 10, share: 0.3, offset: 1, weight: 0.5, which: 'C', top: false, ...params })), makeEnv(seed, {}));
      const v = (rs: ReturnType<typeof r>, i: number) => rs[i].value!;
      const none = r({ share: 0 });
      expect(v(none, 0)).toBeLessThan(v(none, 1));
      const mid = r({ offset: 0 });
      expect(v(mid, 2)).toBeLessThan(Math.min(v(mid, 0), v(mid, 1)));
      expect(v(mid, 3)).toBeLessThan(0.05);
    }
  });
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 6.4: zadania', () => {
  const task = (id: string) => lesson.tasks.find((t) => t.id === id)!;

  it('zadanie 1: B (0,50), A 0,60 i C 0,61 kuszą', () => {
    const t = task('6.4-z1') as ChoiceTask;
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['B']);
    expect(_test).toBeDefined();
    const text = t.options.map((o) => richToPlain(o.why)).join(' ');
    expect(text).toContain('√0,36 = 0,60 m');
    expect(text).toContain('√0,37 = 0,61 m');
    expect(text).toContain('√0,25 = 0,50 m');
    for (const o of t.options) if (!o.correct) expect(o.why.startsWith('Kusi, bo')).toBe(true);
  });

  it('zadanie 2: 0,5 m; 0,7 to pomyłka „bez kwadratów”', () => {
    const t = task('6.4-z2') as NumericTask;
    expect(t.answer).toBeCloseTo(0.5, 12);
    expect(gradeTask(t, '0,5').correct).toBe(true);
    expect(gradeTask(t, '0,7').correct).toBe(false);
    expect(t.mistakes!.some((m) => Math.abs(m.value - 0.7) < 1e-9)).toBe(true);
    for (const line of t.solution) expectArithmetic(richToPlain(line), 'zadanie 2, rozwiązanie');
    for (const h of t.hints) expectArithmetic(richToPlain(h), 'zadanie 2, podpowiedź');
  });

  it('zadanie 3: przy 1 000 zdarzeń C ok. 0,51 m; werdykty 0,45–0,56 trafione, 0,03 daleko', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task('6.4-z3') as PredictTask;
    for (const seed of [DEFAULT, 2]) {
      const env = makeEnv(seed, {});
      const st = t.demo!.init(env);
      const r = t.reveal(0.51, st, env);
      expect(r.verdict).toBe('trafione');
      const truth = parseNumber(r.truthText.split(' m')[0])!;
      expect(truth).toBeGreaterThan(0.48);
      expect(truth).toBeLessThan(0.54);
      expect(t.reveal(0.03, st, env).verdict).toBe('daleko');
      expect(richToPlain(t.reveal(0.03, st, env).comment)).toContain('przesunięcie zostaje');
    }
    expect(z3Verdict(0.45, 0.51)).toBe('trafione');
    expect(z3Verdict(0.56, 0.51)).toBe('trafione');
    expect(z3Verdict(0.6, 0.51)).toBe('blisko');
  });

  it('predykcja w kroku 2: B trafione, C i A nie (ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[stepIdx('tysiac')].predict!;
    for (let seed = 1; seed <= 3; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[stepIdx('laczny') + 1];
      expect(p.reveal('B', st, env).verdict).toBe('trafione');
      expect(p.reveal('C', st, env).verdict).toBe('daleko');
      expect(p.reveal('A', st, env).verdict).not.toBe('trafione');
    }
  });
});

// ───────────────────────────── scena ─────────────────────────────

describe('lekcja 6.4: scena', () => {
  it('podpisy bez nachodzenia i wychodzenia poza kadr: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2]) {
      for (const params of [{}, { n: 5 }, { n: 1000 }] as Params[]) {
        const { views } = runSteps(lesson, seed, params, ANSWERS);
        views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)).toEqual([]));
      }
    }
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(spec, area.W, area.H, where)).toEqual([]);
    for (const top of [false, true]) {
      const env = makeEnv(DEFAULT, { n: 10, share: 0.3, offset: 3, weight: 1, which: 'C', top });
      check(sandbox.view(sandbox.init(env), env), AREA.piaskownica, `piaskownica, z góry: ${top}`);
    }
    for (const t of lesson.traps) {
      for (const p of t.demo!.params) {
        for (const value of p.kind === 'toggle' ? [false, true] : (p.values ?? [])) {
          const env = makeEnv(DEFAULT, { [p.id]: value });
          check(t.demo!.view(t.demo!.init(env), env), AREA.pulapki, `pułapka ${t.id}, ${p.id} = ${String(value)}`);
        }
      }
    }
    const z3 = lesson.tasks.find((t) => t.id === '6.4-z3') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    check(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania, 'zadanie 3');
  });

  it('animacja: t = 0 to obraz przed krokiem, t = 1 po kroku; ciągłość aktorów; klatka szybka', { timeout: LESSON_TEST_TIMEOUT }, () => {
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
    expect(_test.daysAt(0.01)).toBe(1);
    expect(_test.daysAt(1)).toBe(1000);
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('lekcja 6.4: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; trzy nowe terminy z nazwą angielską', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((step, k) => {
      texts.push(resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env));
      for (const f of formulasAt(k, states, env)) if (f.note) texts.push(f.note);
      if (step.predict) texts.push(step.predict.prompt, step.predict.explanation, ...step.predict.hints);
    });
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
    }
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    const all = texts.join('\n');
    expect(all).toContain('[[estymator]] (estimator)');
    expect(all).toContain('[[błąd łączny]] (root mean squared error, RMSE');    expect(all).toContain('[[zgodność]] (consistency)');
    for (const id of ['estymator', 'błąd łączny', 'zgodność']) expect(findTerm(id)?.lessons).toContain('6.4');
  });
});

describe('obciążenie A od uciętych rozproszonych (poprawka recenzji)', () => {
  it('stałe obciążenie A ok. 0,015 m (Python: 0,3 × średnia dzwonu 2,5 m uciętego do −8…6 m = −0,0151) i opisane w tekstach', () => {
    expect(meanBiasLimit()).toBeCloseTo(0.01514, 4);
    expect(meanBiasLimit({ share: 0, offset: 1 })).toBe(0);
    expect(meanBiasLimit({ share: 0.3, offset: 0 })).toBeCloseTo(0, 9);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    for (const id of ['skladniki', 'liczebnosc']) {
      const k = stepIdx(id);
      expect(richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env))).toContain('0,015 m');
    }
    const zg = lesson.sheet.words.find((w) => w.name === 'zgodność')!;
    expect(zg.formula).not.toContain('→ 0');
    expect(lesson.sheet.python.map((p) => p.note ?? '').join(' ')).not.toContain('A schodzi do zera');
  });
});
