/**
 * Lekcja 0.1 „Jak czytać to kompendium” — testy szczegółowe.
 *
 *   1. Kontrole ogólne (describeLesson).
 *   2. Surowe dane stanu przeliczone wprost z generatora (Rng + zoneFrameMs), bez model.ts; przebieg domyślny.
 *   3. Wzory i teksty kroków liczone z surowych danych (na liczbach całkowitych w dziesiątych ms).
 *   4. „Pokazane składniki dają pokazany wynik” i działania w tekstach — ziarna 1–20.
 *   5. Predykcje, zadania (klucze ze specyfikacji), pułapki, piaskownica.
 *   6. Animacje, podpisy sceny w kadrze, odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict, gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, Demo, FindErrorTask, FormulaTerm, OrderTask, LiveFormula, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_HAT, PREDICT_JAM, type State } from '../../src/lessons/0.1/lesson';
import { Rng } from '../../src/stats/rng';
import { zoneFrameMs } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const stepIndex = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;

// ───────────────────────────── niezależny generator ─────────────────────────────

const FR = [0, 1, 2].map((k) => zoneFrameMs('arena', k as 0 | 1 | 2));
/** Sesje wprost z Rng: klasa (25/45/30%), czas klasy + dzwon (odchylenie 2), w dziesiątych ms (liczby całkowite). */
function tenths(r: Rng, n: number): number[] {
  return Array.from({ length: n }, () => {
    const u = r.float();
    const k = u < 0.25 ? 0 : u < 0.7 ? 1 : 2;
    return Math.round((FR[k] + r.normal(0, 2)) * 10);
  });
}
const logT = (seed: number, n = 10): number[] => tenths(new Rng(seed, 1), n);
const othersT = (seed: number, n = 10): number[][] => {
  const r = new Rng(seed, 2);
  return Array.from({ length: 20 }, () => tenths(r.fork(), n));
};
const sumT = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
/** Liczby po polsku do porównań tekstów. */
const pl1 = (t: number): string => (t / 10).toFixed(1).replace('.', ',');
const pl2 = (x: number): string => String(Math.round(x * 100) / 100).replace('.', ',');

const terms = (f: LiveFormula): FormulaTerm[] => f.expr.filter((t): t is FormulaTerm => typeof t !== 'string');
function text(id: string, seed: number, params: Params = {}): string {
  const { states, env } = runSteps(lesson, seed, params);
  const k = stepIndex(id);
  return richToPlain(resolveText(lesson.steps[k - 1].what, states[k], env)) + '\n' + richToPlain(resolveText(lesson.steps[k - 1].why, states[k], env));
}
function formulas(id: string, seed: number, params: Params = {}): LiveFormula[] {
  const { states, env } = runSteps(lesson, seed, params);
  const k = stepIndex(id);
  return lesson.steps[k - 1].formulas?.(states[k], env) ?? [];
}

/** Wartość wzoru z LICZB NA EKRANIE (+ − × / i nawiasy; napis-liczba to liczba). */
function evalShown(f: LiveFormula): number {
  const toks = f.expr;
  let k = 0;
  // „20,6 ms z logu” (krok 4) — liczba przed jednostką
  const val = (t: string | FormulaTerm): number => (typeof t === 'string' ? Number(t) : parseNumber(t.text.replace(/ ms.*$/, ''))!);
  const factor = (): number => {
    const t = toks[k++];
    if (t === '(') {
      const v = add();
      k++;
      return v;
    }
    return val(t);
  };
  const mul = (): number => {
    let v = factor();
    while (toks[k] === '×' || toks[k] === '/') v = toks[k++] === '×' ? v * factor() : v / factor();
    return v;
  };
  const add = (): number => {
    let v = mul();
    while (toks[k] === '+' || toks[k] === '−') v = toks[k++] === '+' ? v + mul() : v - mul();
    return v;
  };
  return add();
}
function expectShown(f: LiveFormula, where: string): void {
  const d = (/,(\d+)/.exec(f.result.text)?.[1] ?? '').length;
  const v = evalShown(f);
  expect(Math.round(v * 10 ** d * (1 + 1e-12)) / 10 ** d, `${where}: ${f.result.label}`).toBeCloseTo(parseNumber(f.result.text)!, 9);
}

// ───────────────────────────── surowe dane ─────────────────────────────

describe('lekcja 0.1: surowe dane i przebieg domyślny', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: log i inne zestawy to wyniki generatora; stan kroków 3 i 4 wraca do null`, () => {
      const { states } = runSteps(lesson, seed);
      for (const s of states as State[]) {
        expect(s.x.map((v) => Math.round(v * 10))).toEqual(logT(seed));
        expect(s.others.map((o) => o.map((v) => Math.round(v * 10)))).toEqual(othersT(seed));
      }
      expect((states as State[]).map((s) => s.delta !== null)).toEqual([false, false, false, true, false, false, false, false, false]);
      expect((states as State[]).map((s) => s.sel !== null)).toEqual([false, false, false, false, true, false, false, false, false]);
    });
  }

  it('przebieg domyślny: suma 204,0, wszystkie różne, 15–27 ms, x₃ ≠ trzecia najmniejsza', () => {
    const t = logT(DEFAULT);
    expect(sumT(t)).toBe(2040);
    expect(new Set(t).size).toBe(10);
    expect(t.every((v) => v >= 150 && v <= 270)).toBe(true);
    expect([...t].sort((a, b) => a - b)[2]).not.toBe(t[2]);
    expect(text('wzor', DEFAULT)).toContain('204,0 / 10 = 20,4');
  });

  it('prawda generatora: μ = 20,05 ms; typowy rozrzut średniej z 10 sesji ≈ 1,2 ms; 95% w 17,6–22,5 ms', () => {
    const mu = 0.25 * 25 + 0.45 * 20 + 0.3 * 16;
    expect(mu).toBeCloseTo(20.05, 12);
    const v = 4 + 0.25 * (25 - mu) ** 2 + 0.45 * (20 - mu) ** 2 + 0.3 * (16 - mu) ** 2;
    expect(Math.sqrt(v / 10)).toBeCloseTo(1.227, 3);
    const why = text('daszek', DEFAULT);
    expect(why).toContain('około 1,2 ms, więc mniej więcej 95% takich średnich wypada między 17,6 a 22,5 ms');
    expect(why).toContain('prawdziwa średnia całej Areny, 20,05 ms');
    // średnia z 10 sesji: przez 200 ziaren (generator) — około 95% w przedziale z rachunku
    let inside = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const m = sumT(logT(seed)) / 100;
      if (m >= 17.6 && m <= 22.5) inside++;
    }
    expect(inside / 200).toBeGreaterThan(0.9);
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── wzory i teksty kroków ─────────────────────────────

describe('lekcja 0.1: wzory i teksty kroków z surowych danych', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}`, () => {
      const t = logT(seed);
      const T = sumT(t);
      let f = formulas('wzor', seed);
      expect(terms(f[0]).map((x) => x.value)).toEqual([T / 10, 10]);
      expect(f[0].result.value).toBeCloseTo(T / 100, 12);
      f = formulas('suma', seed);
      expect(terms(f[0]).map((x) => Math.round(x.value * 10))).toEqual(t);
      expect(f[0].result.text).toBe(pl1(T));
      // licznik nad wieżą: sumy narastające
      expect(text('suma', seed)).toContain(`${pl1(t[0])} → ${pl1(t[0] + t[1])} → … → ${pl1(T)} ms`);
      f = formulas('srednia', seed);
      expect(f[0].result.text).toBe(pl2(T / 100));
      for (const i of [1, 3, 10]) {
        const fi = formulas('indeks', seed, { i })[0];
        expect(fi.result.label).toBe(`x${'₀₁₂₃₄₅₆₇₈₉'[i % 10]}`.replace('x₀', 'x₁₀'));
        expect(Math.round(fi.result.value * 10)).toBe(t[i - 1]);
      }
      // krok 7: najmniejsza i największa z 20 średnich innych zestawów
      const means = othersT(seed).map((o) => sumT(o) / 100);
      const plain = text('daszek', seed);
      // stała liczba miejsc (2): „21,80”, a nie „21,8”
      const pl2f = (x: number): string => x.toFixed(2).replace('.', ',');
      expect(plain).toContain(`najmniejsza ${pl2f(Math.min(...means))} ms, największa ${pl2f(Math.max(...means))} ms`);
    });
  }

  it('krok 3 na każdym ustawieniu suwaka: zmiana średniej = zmiana sesji 7 / 10 (ziarno domyślne i 2)', () => {
    for (const seed of [DEFAULT, 2]) {
      const t = logT(seed);
      for (let k = -20; k <= 80; k++) {
        const d = k / 2;
        const f = formulas('zmiana', seed, { zmiana: d });
        expect(f[0].result.value, `${d}`).toBeCloseTo(d / 10, 12);
        const t2 = t.map((v, i) => (i === 6 ? v + d * 10 : v));
        expect(f[1].result.value).toBeCloseTo(sumT(t2) / 100, 12);
        expect(f[1].result.value - sumT(t) / 100).toBeCloseTo(d / 10, 9);
        expectShown(f[0], `zmiana ${d}`);
        expectShown(f[1], `nowa średnia ${d}`);
      }
    }
  }, LESSON_TEST_TIMEOUT);
});

describe('lekcja 0.1: pokazane liczby dają pokazany wynik (ziarna 1–20)', () => {
  it('wzory, teksty kroków, pytanie', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const params = { zmiana: [-10, 0.5, 20, 40][seed % 4], i: (seed % 10) + 1 };
      const { states, env } = runSteps(lesson, seed, params);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        for (const f of step.formulas?.(s, env) ?? []) {
          expectShown(f, `ziarno ${seed}, ${step.id}`);
          if (f.note) found += expectArithmetic(richToPlain(f.note), `ziarno ${seed}, ${step.id}, uwaga`);
        }
        for (const tx of [step.what, step.why]) found += expectArithmetic(richToPlain(resolveText(tx, s, env)), `ziarno ${seed}, ${step.id}`);
      });
    }
    expect(found).toBeGreaterThan(40);
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── predykcje ─────────────────────────────

describe('lekcja 0.1: predykcje w krokach 3 i 7', () => {
  const pJam = lesson.steps[stepIndex('zmiana') - 1].predict as PredictTask;
  const pHat = lesson.steps[stepIndex('daszek') - 1].predict as PredictTask;

  it('krok 3: 2 ms trafione, 20 i 10 — z komentarzem do typowego błędu', () => {
    expect(pJam.id).toBe(PREDICT_JAM);
    const { states, env } = runSteps(lesson, DEFAULT);
    const s = states[stepIndex('zmiana')];
    expect(gradePredict(pJam, 2, s, env).verdictKind).toBe('trafione');
    expect(gradePredict(pJam, 2.4, s, env).verdictKind).toBe('blisko');
    const c20 = gradePredict(pJam, 20, s, env);
    expect(c20.verdictKind).toBe('daleko');
    expect(richToPlain(c20.details[0])).toContain('najczęstsza odpowiedź');
    expect(richToPlain(gradePredict(pJam, 10, s, env).details[0])).toContain('Połowa');
    expect(gradePredict(pJam, 2, s, env).truthText).toBe('2 ms (średnia: 20,4 → 22,4 ms)');
  });

  it('krok 7: (b) trafione na każdym ziarnie; na 200 ziarnach zwykle ≥ 80% innych średnich w granicach 3 ms', () => {
    expect(pHat.id).toBe(PREDICT_HAT);
    let within = 0;
    let all = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const m = sumT(logT(seed)) / 100;
      for (const o of othersT(seed)) {
        all++;
        if (Math.abs(sumT(o) / 100 - m) <= 3) within++;
      }
    }
    expect(within / all).toBeGreaterThan(0.85);
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      const s = states[stepIndex('daszek')];
      expect(gradePredict(pHat, 'b', s, env).verdictKind).toBe('trafione');
      expect(gradePredict(pHat, 'a', s, env).verdictKind).toBe('daleko');
    }
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 0.1: zadania — klucze ze specyfikacji', () => {
  const byId = (id: string): Task => {
    const all = lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t]));
    return all.find((t) => t.id === id)!;
  };

  it('rodzaje zadań i trzy podpowiedzi', () => {
    expect(lesson.tasks.map((t) => t.kind)).toEqual(['studium', 'liczbowe', 'predykcja', 'znajdz-blad', 'kolejnosc']);
    expect((byId('0.1-z1') as CaseStudyTask).stages.map((s) => s.kind)).toEqual(['wybor', 'wybor', 'wybor', 'liczbowe']);
  });

  it('1d: Σ (xᵢ − x̄) dla 18, 20, 22, 24 = 0; 63 to „Σxᵢ − x̄”', () => {
    const t = byId('0.1-z1d') as NumericTask;
    expect(t.answer).toBeCloseTo(0, 12);
    expect(gradeTask(t, '0').correct).toBe(true);
    expect(gradeTask(t, '63').correct).toBe(false);
    expect(t.mistakes!.map((m) => m.value)).toEqual([63, 8]);
    expect(richToPlain(t.hints[2])).toContain('−3 − 1 + 1 + 3 = 0');
  });

  it('2: Σᵢ₌₂⁴ xᵢ = 63,8; pomyłki 82,0 / 58,8 / 44,2', () => {
    const t = byId('0.1-z2') as NumericTask;
    expect(t.answer).toBeCloseTo(21.0 + 19.6 + 23.2, 9);
    expect(gradeTask(t, '63,8').correct).toBe(true);
    for (const [v, want] of [[82, 82], [58.8, 58.8], [44.2, 44.2]]) expect(t.mistakes!.some((m) => Math.abs(m.value - want) < 1e-9), `${v}`).toBe(true);
  });

  it('3: (204,0 + 42,4) / 11 = 22,4; 31,4 daleko', () => {
    const t = byId('0.1-z3') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    const s = t.demo!.init(env);
    expect(gradePredict(t, 22.4, s, env).verdictKind).toBe('trafione');
    expect(gradePredict(t, 23.5, s, env).verdictKind).toBe('blisko');
    expect(gradePredict(t, 31.4, s, env).verdictKind).toBe('daleko');
    expect((246.4 / 11).toFixed(1)).toBe('22.4');
    expectShown(t.demo!.formulas!(s, env)[0], 'zadanie 3');
  });

  it('4 i 5: błędy w s2 i s4; kolejność od xᵢ do nazwy wyniku', () => {
    const z4 = byId('0.1-z4') as FindErrorTask;
    expect(gradeTask(z4, ['s2', 's4']).correct).toBe(true);
    expect(gradeTask(z4, ['s2']).correct).toBe(false);
    expect(gradeTask(byId('0.1-z5') as OrderTask, ['jedno', 'zakres', 'dodaj', 'podziel', 'nazwij']).correct).toBe(true);
  });

  it('w treściach zadań działania się zgadzają', () => {
    const all = lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t]));
    let found = 0;
    for (const t of all) for (const h of [...t.hints, t.explanation, ...('solution' in t ? t.solution : [])]) found += expectArithmetic(richToPlain(h), t.id);
    expect(found).toBeGreaterThan(5);
  });
});

// ───────────────────────────── pułapki i piaskownica ─────────────────────────────

describe('lekcja 0.1: pułapki i piaskownica', () => {
  const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;
  const ro = (demo: Demo<unknown>, p: Params, seed = DEFAULT) => {
    const env = makeEnv(seed, { ...defaultParams(demo.params), ...p });
    return demo.readouts!(demo.init(env), env);
  };

  it('pułapka 1: x₃ i x₍₃₎ z surowych danych; suma i średnia te same po sortowaniu', () => {
    const demo = trap('indeks-miejsce').demo!;
    for (const seed of SEEDS) {
      const t = logT(seed);
      for (const sorted of [false, true]) {
        const r = ro(demo, { posortowane: sorted }, seed);
        expect(Math.round(r[0].value! * 10)).toBe(t[2]);
        expect(Math.round(r[1].value! * 10)).toBe([...t].sort((a, b) => a - b)[2]);
        expect(Math.round(r[2].value! * 10)).toBe(sumT(t));
      }
    }
  });

  it('pułapka 1: tytuł osi poziomej zależy od trybu; pułapka 2: „przy 10 sesjach”; nagłówek to tytuł-pytanie', () => {
    const demo = trap('indeks-miejsce').demo!;
    const axisTitle = (sorted: boolean): string | undefined => {
      const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), posortowane: sorted });
      const ax = demo.view(demo.init(env), env).actors.find((a) => a.id === 'os-x');
      return ax && ax.kind === 'axis' ? ax.title : undefined;
    };
    expect(axisTitle(false)).toBe('numer sesji w logu');
    expect(axisTitle(true)).toBe('miejsce w szeregu (od najmniejszego)');
    const body = richToPlain(trap('daszek-prawda').body);
    expect(body).toContain('przy 10 sesjach mniej więcej 95% średnich');
    expect(lesson.title).toMatch(/^Co każe policzyć x̄ = \(1\/n\) · Σ xᵢ\?$/);
  });

  it('pułapka 3: range(1, n) — suma spada o x₁, średnia dzielona dalej przez 10', () => {
    const demo = trap('range-1-n').demo!;
    for (const seed of SEEDS) {
      const t = logT(seed);
      const r = ro(demo, { range: true }, seed);
      expect(Math.round(r[0].value! * 10)).toBe(sumT(t) - t[0]);
      expect(r[1].value!).toBeCloseTo((sumT(t) - t[0]) / 100, 12);
    }
  });

  it('pułapka 2 i piaskownica: akcja daje 20 zestawów z generatora', () => {
    for (const demo of [trap('daszek-prawda').demo!, lesson.sandbox] as Array<Demo<{ sets: number[][] }>>) {
      const env = makeEnv(DEFAULT, defaultParams(demo.params));
      const gen = demo.actions![0].run(demo.init(env), env);
      let st = gen.next();
      while (!st.done) st = gen.next();
      expect(st.value.sets.map((o) => o.map((v) => Math.round(v * 10)))).toEqual(othersT(DEFAULT));
    }
  });

  it('piaskownica: n = 2…30, sesja i zmiana — odczyty z surowych danych', () => {
    for (const p of [{}, { n: 2 }, { n: 30, sesja: 30, zmiana: 40 }, { n: 5, sesja: 9, zmiana: -10 }, { widok: 'symbole' }, { widok: 'slowa' }] as Params[]) {
      const params = { ...defaultParams(lesson.sandbox.params), ...p };
      const n = params.n as number;
      const t = logT(DEFAULT, n);
      const sel = Math.min(n, params.sesja as number);
      t[sel - 1] = Math.max(1, t[sel - 1] + Math.round((params.zmiana as number) * 10));
      const r = ro(lesson.sandbox, p);
      expect(r[0].value).toBe(n);
      expect(Math.round(r[1].value! * 10)).toBe(sumT(t));
      expect(r[2].value!).toBeCloseTo(sumT(t) / 10 / n, 12);
    }
  });
});

// ───────────────────────────── animacje, kadr, słownik ─────────────────────────────

describe('lekcja 0.1: animacje, podpisy, słownik', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; bez znikania aktorów', () => {
    for (const seed of SEEDS) {
      const { states, views, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        if (!step.animate) return;
        expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
        expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      });
      expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    }
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki animacji, pułapki, zadanie 3, piaskownica', () => {
    const problems: string[] = [];
    for (const seed of SEEDS) {
      const { states, views, env } = runSteps(lesson, seed, { zmiana: 40 });
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((step, k) => {
        for (const t of [0.15, 0.5, 0.8]) if (step.animate) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, ${step.id} t=${t}`));
      });
    }
    const demoView = (demo: Demo<unknown>, p: Params): SceneSpec => {
      const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...p });
      return demo.view(demo.init(env), env);
    };
    for (const tr of lesson.traps) for (const p of [{}, { posortowane: true }, { range: true }] as Params[]) problems.push(...labelProblems(demoView(tr.demo!, p), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${tr.id}`));
    const z3 = lesson.tasks.find((t) => t.id === '0.1-z3') as PredictTask;
    problems.push(...labelProblems(demoView(z3.demo!, {}), AREA.zadania.W, AREA.zadania.H, 'zadanie 3'));
    for (const p of [{}, { n: 2 }, { n: 30, zmiana: 40 }] as Params[]) problems.push(...labelProblems(demoView(lesson.sandbox, p), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(p)}`));
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji należą do 0.1', () => {
    const texts: string[] = [];
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    const ids = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(6);
    for (const id of ids) expect(findTerm(id), id).toBeDefined();
    for (const id of ['wzór słowny', 'średnia', 'suma', 'indeks', 'liczebność', 'oszacowanie', 'ziarno']) expect(findTerm(id)!.lessons, id).toContain('0.1');
    expect(findTerm('średnia')!.symbol?.tex).toBe('\\bar{x}');
  });
});
