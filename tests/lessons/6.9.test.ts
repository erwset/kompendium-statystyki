/**
 * Testy lekcji 6.9 „Co losować, gdy wiersze nie są niezależne?”. Wartości liczone niezależnie od model.ts
 * (własne pętle na surowych tablicach stanu i własne odtworzenie losowań z env.rng), arytmetyka tekstów,
 * klucze odpowiedzi ze specyfikacji, twierdzenia zależne od losowania na wielu ziarnach, suwaki kroków,
 * pokazy pułapek, animacje i podpisy sceny, słownik.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_RATIO, type State } from '../../src/lessons/6.9/lesson';
import { _demos, type CoverState } from '../../src/lessons/6.9/traps';
import { sessionFramesTruth } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const G = 20;
const M = 50;
const N = G * M;
const B = 2000;
const TRUE = 20.05;

const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const at = (id: string): number => stepIdx(id) + 1;
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const sdOf = (xs: ArrayLike<number>): number => {
  const a = Array.from(xs);
  const m = a.reduce((x, y) => x + y, 0) / a.length;
  return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1));
};
/** Percentyl z interpolacją liniową (jak numpy). */
const pct = (xs: ArrayLike<number>, p: number): number => {
  const s = Array.from(xs).sort((a, b) => a - b);
  const h = (s.length - 1) * p;
  const lo = Math.floor(h);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (h - lo);
};

function stepTexts(run: ReturnType<typeof runSteps<State>>): string[] {
  const { states, env } = run;
  const out = [richToPlain(resolveText(lesson.question, states[0], env))];
  lesson.steps.forEach((step, k) => {
    out.push(richToPlain(resolveText(step.what, states[k + 1], env)), richToPlain(resolveText(step.why, states[k + 1], env)));
    for (const f of formulasAt(k, states, env)) out.push(formulaText(f));
  });
  return out;
}

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

describe('lekcja 6.9: dane i wzory', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}: wzory i odczyty zgadzają się z przeliczeniem z surowych tablic`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const run = runSteps(lesson, seed);
      const { states, env } = run;
      const s = states[at('porazki')];
      const v = s.study.values;
      expect(v.length).toBe(N);
      for (const x of v) expect(Math.abs(x * 10 - Math.round(x * 10))).toBeLessThan(1e-9);
      // krok 1: średnia
      const mean = Array.from(v).reduce((a, b) => a + b, 0) / N;
      expect(formulasAt(stepIdx('tysiac'), states, env)[0].result.value).toBeCloseTo(mean, 9);
      // krok 2: pierwsze losowanie po wierszach odtworzone z env.rng(2), odchylenie i granice
      const r2 = env.rng(2);
      let t = 0;
      for (let i = 0; i < N; i++) t += v[r2.int(0, N - 1)];
      expect(s.rows!.dist[0]).toBeCloseTo(t / N, 9);
      expect(s.rows!.dist.length).toBe(B);
      expect(formulasAt(stepIdx('wiersze'), states, env)[0].result.value).toBeCloseTo(sdOf(s.rows!.dist), 3);
      expect(s.rows!.lo).toBeCloseTo(pct(s.rows!.dist, 0.025), 9);
      expect(s.rows!.hi).toBeCloseTo(pct(s.rows!.dist, 0.975), 9);
      // krok 5: pierwsze losowanie sesji z env.rng(3): średnia wszystkich próbek wylosowanych sesji
      const r3 = env.rng(3);
      let sum = 0;
      for (let k = 0; k < G; k++) {
        const g = r3.int(0, G - 1);
        for (let j = 0; j < M; j++) sum += v[g * M + j];
      }
      expect(s.sess!.dist[0]).toBeCloseTo(sum / N, 9);
      expect(formulasAt(stepIdx('grupowy'), states, env)[0].result.value).toBeCloseTo(sdOf(s.sess!.dist), 3);
      // krok 3: iloraz z odchyleń policzonych od nowa
      const ratio = formulasAt(stepIdx('prawda'), states, env)[0].result.value;
      expect(ratio).toBeCloseTo(sdOf(s.truth!) / sdOf(s.rows!.dist), 1);
      // krok 6: pierwsze losowanie blokowe = średnia sklejonych bloków od zapisanych początków
      const L = s.L;
      let filled = 0;
      let bs = 0;
      for (const a of s.starts!) for (let j = 0; j < L && filled < 480; j++, filled++) bs += s.series![a + j];
      expect(s.block!.dist[0]).toBeCloseTo(bs / 480, 9);
      // krok 7: maksimum i małe próby
      const mx = Math.max(...s.max!.sample);
      expect(s.max!.sampleMax).toBe(mx);
      expect(s.max!.withMax).toBe(Array.from(s.max!.maxima).filter((x) => x === mx).length);
      expect(s.max!.hi).toBe(mx);
      expect(s.max!.weekMax).toBeGreaterThanOrEqual(mx);
      expect(s.small!.filter((iv) => iv.lo <= TRUE && TRUE <= iv.hi).length).toBe(s.small!.filter((iv) => iv.hit).length);
    });
  }

  it('rachunki bez losowania zgodne ze specyfikacją (0,485 / 24,8 / 4,98 / 40 / 0,877 / 0,204 / 0,64)', () => {
    const truth = sessionFramesTruth();
    expect(truth.mean).toBeCloseTo(TRUE, 9);
    expect(truth.spreadSq).toBeCloseTo(15.05, 2);
    const { states, env } = runSteps(lesson, DEFAULT);
    const f = formulasAt(stepIdx('dlaczego'), states, env).map((x) => x.result.value);
    expect(f[0]).toBeCloseTo(15.05 / 31.05, 3);
    expect(f[1]).toBeCloseTo(24.8, 6);
    expect(f[2]).toBeCloseTo(N / 24.8, 6);
    expect(f[3]).toBeCloseTo(Math.sqrt(24.8), 2);
    expect(f[4]).toBeCloseTo(Math.sqrt(15.05 / 20 + 16 / 1000), 3);
    let extra = 0;
    for (let k = 1; k < 480; k++) extra += (480 - k) * 0.8 ** k;
    const neff = (480 * 480) / (480 + 2 * extra);
    expect(formulasAt(stepIdx('blokowy'), states, env)[1].expr[2]).toMatchObject({ value: expect.closeTo(1.5 / Math.sqrt(neff), 3) });
    const s = runSteps(lesson, DEFAULT, { caseC: 'max' });
    expect(formulasAt(stepIdx('porazki'), s.states, s.env)[0].result.value).toBeCloseTo(1 - (29 / 30) ** 30, 9);
  });
});

// ───────────────────────────── teksty, arytmetyka, wiele ziaren ─────────────────────────────

describe('lekcja 6.9: arytmetyka i twierdzenia na wielu ziarnach', () => {
  it('ziarna 1–12: pokazane składniki dają pokazany wynik; twierdzenia tekstów prawdziwe', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const run = runSteps(lesson, seed);
      let found = 0;
      for (const t of stepTexts(run)) found += expectArithmetic(t, `ziarno ${seed}`);
      expect(found).toBeGreaterThan(8);
      const s = run.states[at('porazki')];
      const rowSd = sdOf(s.rows!.dist);
      // „ok. 5 razy”: prawda / wiersze i sesje / wiersze w szerokim pasie
      expect(sdOf(s.truth!) / rowSd).toBeGreaterThan(3.8);
      expect(sdOf(s.truth!) / rowSd).toBeLessThan(6.5);
      expect(sdOf(s.sess!.dist) / rowSd).toBeGreaterThan(2.5);
      // blok 30 min bliżej prawdy niż minuty, ale nie ponad nią wyraźnie
      expect(sdOf(s.block!.dist)).toBeGreaterThan(sdOf(s.minute!.dist) * 1.5);
      expect(sdOf(s.minute!.dist)).toBeLessThan(0.205 / 2);
      // maksimum: słup przy maksimum próby
      expect(s.max!.withMax / B).toBeGreaterThan(0.58);
      expect(s.max!.withMax / B).toBeLessThan(0.7);
    }
  });

  it('przebieg domyślny: liczby jak w pytaniu specyfikacji', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states } = runSteps(lesson, DEFAULT);
    const s = states[at('porazki')];
    const mean = Array.from(s.study.values).reduce((a, b) => a + b, 0) / N;
    expect(Math.abs(mean - 19.9)).toBeLessThan(0.1);
    expect(s.rows!.lo).toBeGreaterThan(19.4);
    expect(s.rows!.hi).toBeLessThan(20.3);
    expect(Math.abs(s.sess!.lo - 18.2)).toBeLessThan(0.2);
    expect(Math.abs(s.sess!.hi - 21.6)).toBeLessThan(0.2);
    const q = sdOf(s.sess!.dist) / sdOf(s.truth!);
    expect(q).toBeGreaterThan(0.9);
    expect(q).toBeLessThan(1.1);
    expect(Math.abs(sdOf(s.minute!.dist) - 0.067)).toBeLessThan(0.006);
    expect(Math.abs(sdOf(s.block!.dist) - 0.175)).toBeLessThan(0.02);
    expect(s.max!.weekMax).toBeGreaterThan(s.max!.sampleMax * 2);
    const h = s.small!.filter((iv) => iv.hit).length;
    expect(h).toBeGreaterThanOrEqual(75);
    expect(h).toBeLessThanOrEqual(90);
  });

  it('suwaki kroków: każda długość bloku i oba przypadki dają poprawne teksty i wzory', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const kB = stepIdx('blokowy');
    for (const block of [1, 5, 15, 30, 60]) {
      const { states, env, views } = runSteps(lesson, DEFAULT, { block });
      const s = states[kB + 1];
      expect(s.L).toBe(block);
      expect(s.starts!.length).toBe(Math.ceil(480 / block));
      for (const t of [resolveText(lesson.steps[kB].what, s, env), resolveText(lesson.steps[kB].why, s, env)]) expectArithmetic(richToPlain(t), `blok ${block}`);
      for (const f of formulasAt(kB, states, env)) expectArithmetic(formulaText(f), `blok ${block}`);
      expect(labelProblems(views[kB + 1], AREA.kroki.W, AREA.kroki.H, `blok ${block}`)).toEqual([]);
      if (block === 1) expect(s.block).toEqual(s.minute);
    }
    const kC = stepIdx('porazki');
    const r = runSteps(lesson, DEFAULT, { caseC: 'small' });
    expect(r.states[kC + 1].caseC).toBe('small');
    const txt = richToPlain(resolveText(lesson.steps[kC].what, r.states[kC + 1], r.env));
    const h = r.states[kC + 1].small!.filter((iv) => iv.hit).length;
    expect(txt).toContain(`${h} z 100`);
    expect(labelProblems(r.views[kC + 1], AREA.kroki.W, AREA.kroki.H, 'mała próba')).toEqual([]);
  });
});

// ───────────────────────────── predykcje i zadania ─────────────────────────────

describe('lekcja 6.9: predykcje i klucze zadań', () => {
  it('predykcja kroku 3: „1” daleko, 5 trafione', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const p = lesson.steps[stepIdx('prawda')].predict!;
    expect(p.id).toBe(PREDICT_RATIO);
    expect(p.reveal(1, states[at('prawda')], env).verdict).toBe('daleko');
    expect(p.reveal(5, states[at('prawda')], env).verdict).toBe('trafione');
  });

  it('zadanie 2: odpowiedź √25,5 = 5,05; pomyłki 25,5 i 50 rozpoznane', () => {
    const t = lesson.tasks.find((x) => x.id === '6.9-z2') as NumericTask;
    expect(t.answer).toBeCloseTo(Math.sqrt(1 + 49 * 0.5), 2);
    expect(gradeTask(t, '5,05').correct).toBe(true);
    expect(gradeTask(t, '25,5').correct).toBe(false);
    expect(t.mistakes!.map((m) => m.value)).toEqual(expect.arrayContaining([25.5, 50]));
  });

  it('zadanie 1: klucz scenariuszy ze specyfikacji', () => {
    const t = lesson.tasks.find((x) => x.id === '6.9-z1') as Extract<Task, { kind: 'dobierz-metode' }>;
    expect(Object.fromEntries(t.scenarios.map((s) => [s.id, s.correct]))).toEqual({ a: 'uzytkownicy', b: 'blokowy', c: 'wiersze', d: 'sesje', e: 'brak' });
    const z5 = lesson.tasks.find((x) => x.id === '6.9-z5') as Extract<Task, { kind: 'znajdz-blad' }>;
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's4']);
  });

  it('zadanie 3: trafień po wierszach ok. 29 na 100 (pas 18–42 na kilku ziarnach), werdykt dla 95 — daleko', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = lesson.tasks.find((x) => x.id === '6.9-z3') as PredictTask;
    let total = 0;
    for (const seed of [DEFAULT, 2, 3]) {
      const env = makeEnv(seed, {});
      const st = t.demo!.init(env) as { intervals: Array<{ lo: number; hi: number }> };
      const h = st.intervals.filter((iv) => iv.lo <= TRUE && TRUE <= iv.hi).length;
      total += h;
      expect(t.reveal(95, st, env).verdict).toBe('daleko');
      expect(labelProblems(t.demo!.view(st, env), AREA.zadania.W, AREA.zadania.H, `z3 ${seed}`)).toEqual([]);
    }
    expect(total / 3).toBeGreaterThan(18);
    expect(total / 3).toBeLessThan(42);
  });
});

// ───────────────────────────── pułapki ─────────────────────────────

function runAction<S>(demo: { actions?: Array<{ run(s: S, e: ReturnType<typeof makeEnv>): Generator<S, S, void> }> }, s: S, env: ReturnType<typeof makeEnv>): S {
  const g = demo.actions![0].run(s, env);
  let x = g.next();
  while (!x.done) x = g.next();
  return x.value;
}

describe('lekcja 6.9: pułapki', () => {
  it('pułapka 1: po sesjach trafia wyraźnie częściej niż po wierszach; więcej próbek nie zmienia prawdy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const d = _demos.coverDemo;
    const hits = (unit: string): number => {
      const env = makeEnv(DEFAULT, { unit, m: M });
      const s = runAction(d, d.init(env), env) as CoverState;
      expect(labelProblems(d.view(s, env), AREA.pulapki.W, AREA.pulapki.H, `t1 ${unit}`)).toEqual([]);
      return s.intervals.filter((iv) => iv.hit).length;
    };
    const w = hits('wiersz');
    const g = hits('sesja');
    expect(w).toBeLessThan(45);
    expect(g).toBeGreaterThan(80);
    const r = (m: number): number[] => d.readouts!(d.init(makeEnv(DEFAULT, { unit: 'wiersz', m })), makeEnv(DEFAULT, {})).map((x) => x.value ?? 0);
    expect(r(200)[1]).toBeLessThan(r(50)[1] * 0.6);
    expect(r(200)[2]).toBeGreaterThan(r(50)[2] * 0.97);
  });

  it('pułapki 2 i 3: górna granica = maksimum próby; dłuższy blok bliżej prawdy; podpisy w kadrze', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 7]) {
      const env = makeEnv(seed, {});
      const c = _demos.maxDemo.init(env);
      expect(c.hi).toBe(c.sampleMax);
      expect(labelProblems(_demos.maxDemo.view(c, env), AREA.pulapki.W, AREA.pulapki.H, `t2 ${seed}`)).toEqual([]);
    }
    const sd = (block: number): number => {
      const env = makeEnv(DEFAULT, { block });
      const s = _demos.blockDemo.init(env);
      expect(labelProblems(_demos.blockDemo.view(s, env), AREA.pulapki.W, AREA.pulapki.H, `t3 ${block}`)).toEqual([]);
      return sdOf(s.block);
    };
    expect(sd(1)).toBeLessThan(sd(5));
    expect(sd(5)).toBeLessThan(sd(30));
  });
});

// ───────────────────────────── scena ─────────────────────────────

describe('lekcja 6.9: scena i animacje', () => {
  it('podpisy bez nachodzenia na każdym kroku i w klatkach; t=0 i t=1 to obrazy sąsiednich kroków; klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env, views } = runSteps(lesson, seed);
      views.forEach((v: SceneSpec, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)).toEqual([]));
      lesson.steps.forEach((step, k) => {
        if (!step.animate) return;
        expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
        expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
        for (const t of [0.2, 0.5, 0.8]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
        if (seed !== DEFAULT) return;
        step.animate.frame(states[k], states[k + 1], 0.5, env);
        const t0 = performance.now();
        for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
        expect((performance.now() - t0) / 19, `krok ${step.id}: ms na klatkę`).toBeLessThan(8);
      });
    }
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
    const sb = lesson.sandbox;
    for (const kind of ['sesje', 'uzytkownicy', 'minuty']) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), kind });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.kroki.W, AREA.kroki.H, `piaskownica ${kind}`)).toEqual([]);
    }
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('lekcja 6.9: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; nowe terminy z nazwą angielską', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((step, k) => {
      texts.push(resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env));
      if (step.predict) texts.push(step.predict.prompt, step.predict.explanation, ...step.predict.hints);
    });
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') for (const o of t.options) texts.push(o.why);
      if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((s) => s.why));
      if (t.kind === 'dobierz-metode') texts.push(...t.scenarios.map((s) => s.why));
    }
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    const joined = texts.join('\n');
    for (const [pl, en] of [['bootstrap grupowy', 'cluster bootstrap'], ['bootstrap blokowy', 'block bootstrap']]) {
      expect(joined).toContain(`[[${pl}]] (${en})`);
      expect(findTerm(pl)?.lessons).toContain('6.9');
    }
  });
});

// ───────────────────────────── konwencja kolorów i kresek ─────────────────────────────

describe('lekcja 6.9: kolory piaskownicy i kreski „100 prób”', () => {
  const blocksTagged = (v: SceneSpec, tag: string): Array<{ color: string; opacity?: number }> =>
    v.actors.flatMap((a) => (a.kind === 'blocks' ? a.items.filter((it) => it.tags?.includes(tag)) : []));
  it('bootstrap po wierszach szary, po sesjach pomarańczowy; prawda półprzezroczysta', () => {
    const sb = lesson.sandbox;
    const base = Object.fromEntries(sb.params.map((p) => [p.id, p.default]));
    for (const [unit, color] of [['wiersz', 'neutral'], ['sesja', 'orange']] as const) {
      const env = makeEnv(DEFAULT, { ...base, unit });
      const v = sb.view(sb.init(env), env);
      const boot = blocksTagged(v, 'bootstrap');
      expect(boot.length).toBeGreaterThan(0);
      for (const b of boot) expect(b.color, unit).toBe(color);
      const truth = blocksTagged(v, 'prawda');
      expect(truth.length).toBeGreaterThan(0);
      for (const b of truth) expect(b.opacity ?? 1).toBeLessThan(1);
    }
    expect(richToPlain(sb.intro ?? '')).toContain('(w krokach 48,5%)');
  });
});

describe('poprawki recenzji: blok 240 min i maksimum', () => {
  it('opcja „240 minut” mówi o zaniżonym odchyleniu, nie o niestabilności między uruchomieniami', () => {
    const t = lesson.tasks.find((x) => x.id === '6.9-z4')!;
    if (t.kind !== 'wybor') throw new Error('6.9-z4 nie jest wyborem');
    const why = richToPlain(t.options.find((o) => o.id === 'c')!.why);
    expect(why).toContain('zaniża odchylenie');
    expect(why).not.toContain('skacze');
  });
  it('krok „porazki” nie obiecuje przedziału dla maksimum z lekcji 6.7', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!, {}, { [PREDICT_RATIO]: 1 });
    const k = lesson.steps.findIndex((s) => s.id === 'porazki');
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    expect(why).not.toContain('skrajne percentyle i maksimum');
    expect(why).toContain('bez założeń o ogonie');
  });
});
