/**
 * Testy lekcji 6.10 „Która krzywa najlepiej tłumaczy nasze dane?”. Wartości liczone niezależnie od model.ts
 * (własna gęstość dzwonu i własne sumy), arytmetyka wzorów i tekstów, klucze odpowiedzi ze specyfikacji,
 * twierdzenia zależne od losowania na wielu ziarnach, manipulacja na siatce suwaków, animacje i podpisy sceny.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_PEAK, _test, dataOf, type State } from '../../src/lessons/6.10/lesson';
import { sandbox } from '../../src/lessons/6.10/sandbox';
import { _test as trapTest, traps } from '../../src/lessons/6.10/traps';
import { taskData } from '../../src/lessons/6.10/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_PEAK]: 16 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

const X = [12.9, 13.4, 14.7, 14.9, 15.9, 16.5, 16.7, 17.0, 18.3, 19.7];
const pdf = (x: number, m: number, s: number): number => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));
const ll = (xs: ArrayLike<number>, m: number, s: number): number => Array.from(xs).reduce((a, x) => a + Math.log(pdf(x, m, s)), 0);
const mean = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, b) => a + b, 0) / xs.length;
const sdN = (xs: ArrayLike<number>): number => Math.sqrt(Array.from(xs).reduce((a, x) => a + (x - mean(xs)) ** 2, 0) / xs.length);
const r2 = (v: number): number => Math.round(v * 100) / 100;

/** Wynik wzoru policzony z POKAZANYCH składników. */
function evalShown(f: LiveFormula): number {
  const map: Record<string, string> = { '×': '*', '/': '/', '+': '+', '−': '-', '(': '(', ')': ')', 'pierwiastek z (': 'Math.sqrt(' };
  const js = f.expr.map((t) => (typeof t === 'string' ? map[t] : `(${parseNumber(t.text)})`)).join(' ');
  return new Function(`return ${js};`)() as number;
}

describe('lekcja 6.10: liczby ze specyfikacji i wzory', () => {
  it('dane, wysokości, log-wiarygodności i spadki zgadzają się ze specyfikacją (przeliczenie inną drogą)', () => {
    expect(mean(X)).toBeCloseTo(16, 12);
    expect(sdN(X)).toBeCloseTo(2, 12);
    expect(X.map((x) => pdf(x, 16, 2)).reduce((a, b) => a * b, 1)).toBeCloseTo(6.7e-10, 11);
    const byMean: Array<[number, number]> = [[14, -26.12], [15, -22.37], [15.5, -21.43], [16, -21.12], [16.5, -21.43], [17, -22.37], [18, -26.12]];
    for (const [m, v] of byMean) expect(r2(ll(X, m, 2))).toBe(v);
    const bySd: Array<[number, number]> = [[1.5, -22.13], [1.8, -21.24], [2, -21.12], [2.108, -21.15], [2.2, -21.21], [2.5, -21.55], [3, -22.4]];
    for (const [s, v] of bySd) expect(r2(ll(X, 16, s))).toBe(v);
    expect(ll(X, 16, 2) - ll(X, 15, 2)).toBeCloseTo(1.25, 10);
    expect(r2(Math.sqrt((2 * 1.92 * 4) / 10))).toBe(1.24);
    expect(r2(1.96 * 2 / Math.sqrt(10))).toBe(1.24);
  });

  it('wzory kroków: wartości z niezależnego przeliczenia', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env } = runSteps(lesson, DEFAULT, { mean: 15.4, sd: 2.3 }, ANSWERS);
    const f2 = formulasAt(idx('liczba'), states, env);
    expect(f2[0].result.value).toBeCloseTo(ll(X, 15, 2), 2);
    expect(f2[0].result.text).toBe('−22,37');
    const f3 = formulasAt(idx('szczyt'), states, env);
    expect(f3.map((f) => f.result.text)).toEqual(['16,0', '1,25', expect.any(String)]);
    expect(f3[2].result.value).toBeCloseTo(r2(ll(X, 16, 2)) - r2(ll(X, 15.4, 2)), 9);
    const f5 = formulasAt(idx('wzgorze'), states, env);
    expect(f5.map((f) => f.result.text).slice(0, 3)).toEqual(['16,0', '2,00', '2,11']);
    expect(f5[3].result.value).toBeCloseTo(r2(ll(X, 16, 2)) - r2(ll(X, 15.4, 2.3)), 9);
    const f6 = formulasAt(idx('ostrosc'), states, env);
    expect(f6[0].result.text).toBe('1,24');
    // 40 sesji: te same 10 + 30 nowych
    const big = runSteps(lesson, DEFAULT, { wiecej: true }, ANSWERS);
    const s6 = big.states[idx('ostrosc') + 1];
    const xs = dataOf(s6);
    expect(Array.from(xs.slice(0, 10))).toEqual(X);
    expect(xs.length).toBe(40);
    const h = formulasAt(idx('ostrosc'), big.states, big.env)[0];
    expect(h.result.value).toBeCloseTo(Math.sqrt((2 * 1.92 * r2(sdN(xs) ** 2)) / 40), 2);
  });

  it('pokazane składniki dają pokazany wynik; działania w tekstach się zgadzają (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const params: Params = { mean: 13 + (seed % 7) * 0.9, sd: 1 + (seed % 5) * 0.65, wiecej: seed % 2 === 0, dane: seed % 3 === 0 ? 'przerwy' : 'odsetek' };
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const at = `ziarno ${seed}, krok ${step.id}`;
        for (const f of formulasAt(k, states, env)) {
          const d = (/,(\d+)/.exec(f.result.text)?.[1] ?? '').length;
          expect(Math.abs(evalShown(f) - parseNumber(f.result.text)!), `${at}: ${f.result.label}`).toBeLessThanOrEqual(0.5 * 10 ** -d * 1.001 + 1e-9);
          found++;
        }
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${at}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `${at}, po co`);
      });
    }
    for (const t of lesson.tasks) for (const text of [t.prompt, t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : [])]) found += expectArithmetic(richToPlain(text), `zadanie ${t.id}`);
    expect(found).toBeGreaterThan(150);
  });
});

// ───────────────────────────── twierdzenia ─────────────────────────────

describe('lekcja 6.10: twierdzenia', () => {
  it('wzgórze 10 sesji: stromo w stronę małych odchyleń, łagodnie w stronę dużych; wspinaczka dochodzi do szczytu', () => {
    for (const d of [0.3, 0.5, 0.8]) expect(ll(X, 16, 2) - ll(X, 16, 2 - d)).toBeGreaterThan(ll(X, 16, 2) - ll(X, 16, 2 + d));
    const end = _test.CLIMB[_test.CLIMB.length - 1];
    expect(Math.abs(end[0] - 16)).toBeLessThan(0.02);
    expect(Math.abs(end[1] - 2)).toBeLessThan(0.02);
    expect(_test.SD_BAND[0]).toBeLessThan(2.108 - 0.5);
    expect(_test.SD_BAND[1]).toBeGreaterThan(2.108 + 0.5);
  });

  it('40 sesji: przedział średniej ok. 2 razy węższy (ziarna 1–15)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 15; seed++) {
      const { states } = runSteps(lesson, seed, { wiecej: true }, ANSWERS);
      const xs = dataOf(states[idx('ostrosc') + 1]);
      const ratio = (2 / Math.sqrt(10)) / (sdN(xs) / Math.sqrt(40));
      expect(ratio, `ziarno ${seed}`).toBeGreaterThan(1.5);
      expect(ratio).toBeLessThan(2.7);
    }
  });

  it('przebieg domyślny: 40 sesji ma szczyt blisko prawdy (16 i 2 ms), dane zadania 1 typowe', () => {
    const { states } = runSteps(lesson, DEFAULT, { wiecej: true }, ANSWERS);
    const xs = dataOf(states[idx('ostrosc') + 1]);
    // kryteria wyboru ziarna (skrypt po ziarnach 1–200): 40 sesji blisko prawdy, dane zadania 1 typowe, ale szczyt nie w 16,0
    expect(Math.abs(mean(xs) - 16)).toBeLessThan(0.1);
    expect(Math.abs(sdN(xs) - 2)).toBeLessThan(0.1);
    const t = taskData(makeEnv(DEFAULT, {}));
    expect(Math.abs(mean(t) - 16)).toBeLessThan(0.5);
    expect(Math.abs(mean(t) - 16)).toBeGreaterThan(0.1);
    expect(Math.abs(sdN(t) - 2)).toBeLessThan(0.15);
  });

  it('pułapka 2: średnie odchylenie ze szczytu ok. 1,68 / 1,85 / 2,0 ms przy 5 / 10 / 200 sesjach', () => {
    expect(trapTest.expectedMleSd(5)).toBeCloseTo(1.68, 2);
    expect(trapTest.expectedMleSd(10)).toBeCloseTo(1.85, 2);
    expect(trapTest.expectedMleSd(200)).toBeGreaterThan(1.99);
    const demo = traps[1].demo!;
    for (const n of [5, 10]) {
      const env = makeEnv(DEFAULT, { n });
      const r = demo.readouts!(demo.init(env), env);
      expect(Math.abs(r[0].value! - trapTest.expectedMleSd(n))).toBeLessThan(0.05);
      expect(r[1].value!).toBeGreaterThan(r[0].value!);
    }
  });
});

// ───────────────────────────── zadania i predykcja ─────────────────────────────

describe('lekcja 6.10: zadania', () => {
  const task = (id: string) => lesson.tasks.find((t) => t.id === id)!;

  it('predykcja kroku 3: 16,0 trafione; mediana 16,2 (nazwana pomyłka) „daleko” z komentarzem o medianie (ziarna 1–20)', () => {
    const p = lesson.steps[idx('szczyt')].predict!;
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, {});
      expect(p.reveal(16, null, env).verdict).toBe('trafione');
      const med = p.reveal(16.2, null, env);
      expect(med.verdict, `ziarno ${seed}`).toBe('daleko');
      expect(richToPlain(med.comment)).toContain('mediana');
      expect(p.reveal(16.4, null, env).verdict).toBe('blisko');
      expect(p.reveal(13.5, null, env).verdict).toBe('daleko');
    }
  });

  it('ściąga: SQL zgodny ze schematem z karty (sredni_czas_klatki_ms, klasa_sprzetu = 2, zdarzenia.czas)', () => {
    const sql = lesson.sheet.sql.map((q) => q.code).join('\n');
    expect(sql).not.toMatch(/(?<!sredni_)czas_klatki_ms/);
    expect(sql).not.toContain("'mocny'");
    expect(sql).toContain('klasa_sprzetu = 2');
    expect(sql).not.toMatch(/\bts\b/);
    expect(sql).toContain('LAG(czas) OVER (ORDER BY czas)');
  });

  it('zadanie 1: status prawdziwy na siatce suwaków (3 ziarna); szczyt spełnia warunek, róg nie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task('6.10-z1') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const xs = taskData(makeEnv(seed, {}));
      const top = ll(xs, mean(xs), sdN(xs));
      let hits = 0;
      for (let m = 13; m <= 19.001; m += 0.3) {
        for (let s = 1; s <= 4.001; s += 0.25) {
          const params = { mean: Math.round(m * 10) / 10, sd: Math.round(s * 100) / 100 };
          const env = makeEnv(seed, params);
          const r = t.check(t.demo.init(env), env);
          const gap = Math.round((top - ll(xs, params.mean, params.sd)) * 1000) / 1000;
          expect(r.ok, `ziarno ${seed}, ${JSON.stringify(params)}`).toBe(gap <= 0.05);
          expect(richToPlain(r.status)).toContain(`brakuje ${String(gap.toFixed(3)).replace('.', ',')}`);
          if (r.ok) hits++;
        }
      }
      expect(hits).toBeLessThan(5);
      const at = { mean: Math.round(mean(xs) * 10) / 10, sd: Math.round(sdN(xs) * 20) / 20 };
      const env = makeEnv(seed, at);
      expect(t.check(t.demo.init(env), env).ok, `ziarno ${seed}: szczyt na siatce`).toBe(true);
    }
  });

  it('zadanie 2: 0,2 na godzinę; 5 to pomyłka „średnia przerwa”', () => {
    const t = task('6.10-z2') as NumericTask;
    expect(t.answer).toBeCloseTo(0.2, 12);
    expect(gradeTask(t, '0,2').correct).toBe(true);
    expect(gradeTask(t, '5').correct).toBe(false);
    expect(t.mistakes!.find((m) => Math.abs(m.value - 5) < 1e-9)?.message).toContain('odwrotność');
  });

  it('zadanie 3: prawda 0%; 0,5% trafione; 3,3% to „jedna awaria”, 10% to reguła trzech', () => {
    const t = task('6.10-z3') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    expect(t.reveal(0, null, env).truthText).toBe('0,0%');
    expect(t.reveal(0.5, null, env).verdict).toBe('trafione');
    const r = t.reveal(3.3, null, env);
    expect(r.verdict).toBe('daleko');
    expect(richToPlain(r.comment)).toContain('jedna awaria na 30 sesji');
    expect(richToPlain(t.reveal(10, null, env).comment)).toContain('reguła trzech');
  });

  it('zadanie 4: dobra opcja o obciążeniu; błędne zaczynają się od „Kusi, bo”', () => {
    const t = task('6.10-z4') as ChoiceTask;
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['obciazenie']);
    for (const o of t.options) if (!o.correct) expect(o.why.startsWith('Kusi, bo')).toBe(true);
    expect(richToPlain(t.prompt)).toContain('2,00 ms');
    expect(richToPlain(t.prompt)).toContain('2,11 ms');
  });
});

// ───────────────────────────── scena ─────────────────────────────

describe('lekcja 6.10: scena', () => {
  it('podpisy bez nachodzenia i wychodzenia poza kadr: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const variants: Params[] = [{}, { mean: 13, sd: 1 }, { mean: 19, sd: 4, dane: 'przerwy', wiecej: true }, { top: true, wiecej: true, mean: 16, sd: 2 }];
    for (const seed of [DEFAULT, 2]) {
      for (const params of variants) {
        const { views } = runSteps(lesson, seed, params, ANSWERS);
        views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${JSON.stringify(params)}, pozycja ${i}`)).toEqual([]));
      }
    }
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(spec, area.W, area.H, where)).toEqual([]);
    for (const fam of ['normalny', 'zerojedynkowy', 'wykladniczy', 'lognormalny']) {
      for (const seed of [DEFAULT, 2, 12345]) {
        for (const extra of [{}, { top: true, n: 200 }, { n: 5 }] as Params[]) {
          const env = makeEnv(seed, { fam, ...extra });
          check(sandbox.view(sandbox.init(env), env), AREA.piaskownica, `piaskownica ${fam}, ziarno ${seed}, ${JSON.stringify(extra)}`);
        }
      }
    }
    for (const t of traps) {
      for (const p of t.demo!.params) {
        for (const value of p.values ?? []) {
          const env = makeEnv(DEFAULT, { [p.id]: value });
          check(t.demo!.view(t.demo!.init(env), env), AREA.pulapki, `pułapka ${t.id}, ${p.id} = ${String(value)}`);
        }
      }
    }
    for (const t of lesson.tasks) {
      if (t.kind !== 'manipulacja' && t.kind !== 'predykcja') continue;
      for (const params of [{}, { mean: 13, sd: 4 }, { mean: 19, sd: 1 }] as Params[]) {
        const env = makeEnv(DEFAULT, params);
        check(t.demo!.view(t.demo!.init(env), env), AREA.zadania, `zadanie ${t.id} ${JSON.stringify(params)}`);
      }
    }
  });

  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; ciągłość aktorów; klatka poniżej 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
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

describe('lekcja 6.10: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; trzy nowe terminy z nazwą angielską', () => {
    const { states, env } = runSteps(lesson, DEFAULT, { dane: 'przerwy' }, ANSWERS);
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
    expect(all).toContain('[[wiarygodność]] (likelihood)');
    expect(all).toContain('[[log-wiarygodność]] (log-likelihood)');
    expect(all).toContain('[[estymator największej wiarygodności]] (maximum likelihood estimator, MLE)');
    for (const id of ['wiarygodność', 'log-wiarygodność', 'estymator największej wiarygodności']) expect(findTerm(id)?.lessons).toContain('6.10');
  });
});

describe('pokrycie przedziału 1,92 przy małej próbie (poprawka recenzji)', () => {
  it('krok „ostrosc”: 10 sesji → ok. 90 na 100 i przedział t 1,51 ms; 40 sesji → ok. 94 (scipy: 0,904 / 0,940)', () => {
    const k = lesson.steps.findIndex((s) => s.id === 'ostrosc');
    const small = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const w10 = richToPlain(resolveText(lesson.steps[k].why, small.states[k + 1], small.env));
    expect(w10).toContain('przy dużej próbie');
    expect(w10).toContain('ok. 90 razy na 100');
    expect(w10).toContain('2,26 × 2,11 / 3,162 = 1,51 ms');
    expect(w10).not.toContain('praktycznie ten sam');
    const big = runSteps(lesson, DEFAULT, { wiecej: true }, ANSWERS);
    const w40 = richToPlain(resolveText(lesson.steps[k].why, big.states[k + 1], big.env));
    expect(w40).toContain('ok. 94 razy na 100');
    const note = lesson.sheet.words.find((w) => w.name.startsWith('kandydaci'))!;
    expect(note.name).toContain('przy dużej próbie');
    expect(note.note).toContain('ok. 90 razy na 100');
  });
});
