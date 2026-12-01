/**
 * Testy lekcji 6.1 „Gdyby sampler wylosował inne sesje?”. Wartości liczone niezależnie od model.ts
 * (własne pętle na surowych tablicach stanu), arytmetyka tekstów, klucze odpowiedzi ze specyfikacji,
 * twierdzenia zależne od losowania na wielu ziarnach, manipulacja na wszystkich ustawieniach suwaka,
 * animacje i podpisy sceny.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_RANGE, PREDICT_RATIO, idxOf, type State } from '../../src/lessons/6.1/lesson';
import { checkN, type NState } from '../../src/lessons/6.1/tasks';
import { HARDWARE_SHARES } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_RANGE]: [18.5, 21.5], [PREDICT_RATIO]: 2 };
const SAMPLE = 25;
const MAXN = 100;

// ───────────────────────────── niezależne przeliczenia ─────────────────────────────

const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const sdOf = (xs: number[]): number => {
  const m = avg(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};
const sampleNums = (s: State, j: number, n: number): number[] => Array.from(idxOf(s).slice(j * MAXN, j * MAXN + n));
const meansOf = (s: State, n: number): number[] => Array.from({ length: s.seeds.length }, (_, j) => avg(sampleNums(s, j, n).map((i) => s.pop[i])));
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const stepIdx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;

describe('lekcja 6.1: dane i wzory', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}: populacja, próby i wzory zgadzają się z przeliczeniem z surowych tablic`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[0];
      // populacja: 500 / 900 / 600 i czasy z 0,1 ms
      const counts = [0, 0, 0];
      for (const h of s.hw) counts[h]++;
      expect(counts).toEqual(HARDWARE_SHARES.map((x) => Math.round(x * 2000)));
      for (const v of s.pop) expect(Math.abs(v * 10 - Math.round(v * 10))).toBeLessThan(1e-9);
      // próby: różne sesje w każdej kolejce
      for (let j = 0; j < 50; j++) expect(new Set(sampleNums(s, j, MAXN)).size).toBe(MAXN);
      const truth = avg(Array.from(s.pop));
      expect(formulasAt(stepIdx('arena'), states, env)[0].result.value).toBeCloseTo(truth, 3);
      expect(formulasAt(stepIdx('proba'), states, env)[0].result.value).toBeCloseTo(avg(sampleNums(s, 0, SAMPLE).map((i) => s.pop[i])), 3);
      const means = meansOf(s, SAMPLE);
      const ratio = formulasAt(stepIdx('szerokosc'), states, env)[0];
      expect((ratio.expr[0] as { value: number }).value).toBeCloseTo(sdOf(Array.from(s.pop)), 2);
      expect((ratio.expr[2] as { value: number }).value).toBeCloseTo(sdOf(means), 2);
      expect(formulasAt(stepIdx('rozklad'), states, env)[0].result.value).toBeCloseTo(avg(means), 2);
      const near = means.filter((m) => Math.abs(m - truth) <= 1.5).length;
      expect(formulasAt(stepIdx('odpowiedz'), states, env)[1].expr[0]).toMatchObject({ value: near });
    });
  }

  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      {
        const measure = ['median', 'p90', 'mean'][seed % 3];
        const { states, env } = runSteps(lesson, seed, { measure, n: [4, 9, 25, 64, 100][seed % 5] }, ANSWERS);
        let found = 0;
        lesson.steps.forEach((step, k) => {
          const at = `ziarno ${seed}, krok ${step.id}`;
          for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `${at}, wzór`);
          found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${at}, co robimy`);
          found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `${at}, po co`);
          for (const f of formulasAt(k, states, env)) if (f.note) found += expectArithmetic(richToPlain(f.note), `${at}, uwaga`);
        });
        expect(found).toBeGreaterThan(10);
      }
    }
  });
});

// ───────────────────────────── przebieg domyślny i twierdzenia losowe ─────────────────────────────

describe('lekcja 6.1: przebieg domyślny i zdania na wielu ziarnach', () => {
  it('ziarno domyślne: liczby bliskie kotwic specyfikacji', () => {
    const s = lesson.setup(makeEnv(DEFAULT, {}));
    const truth = avg(Array.from(s.pop));
    const means = meansOf(s, SAMPLE);
    expect(Math.abs(truth - 20.05)).toBeLessThan(0.03);
    expect(sdOf(means)).toBeGreaterThanOrEqual(0.76);
    expect(sdOf(means)).toBeLessThanOrEqual(0.78);
    expect(Math.abs(avg(means) - truth)).toBeLessThan(0.02);
    expect(Math.abs(means[0] - truth)).toBeLessThan(0.15); // „19,9 ms” — pierwsza próba blisko prawdy
    expect(Math.max(...means.slice(0, 3)) - Math.min(...means.slice(0, 3))).toBeGreaterThan(1); // trzy wyraźnie różne średnie
    const sorted = [...means].sort((a, b) => a - b);
    expect(sorted[24]).toBeGreaterThan(18.4);
    expect(sorted[24]).toBeLessThan(18.7);
    expect(sorted[974]).toBeGreaterThan(21.4);
    expect(sorted[974]).toBeLessThan(21.7);
  });

  it('zdania o kształcie i szerokości są prawdziwe na 8 ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 100; seed < 108; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[0];
      const sdMean = sdOf(meansOf(s, SAMPLE));
      const ratio = sdOf(Array.from(s.pop)) / sdMean;
      // krok 6: „zwykle między 4,8 a 5,3”
      expect(ratio, `ziarno ${seed}`).toBeGreaterThan(4.75);
      expect(ratio, `ziarno ${seed}`).toBeLessThan(5.3);
      // krok 7: przy 100 histogram ok. 2 razy węższy
      const r100 = sdMean / sdOf(meansOf(s, 100));
      expect(r100).toBeGreaterThan(1.8);
      expect(r100).toBeLessThan(2.3);
      // krok 8: mediana i p90 szersze od średniej, p90 ze środkiem pod prawdą
      const k8 = stepIdx('miara');
      for (const measure of ['median', 'p90'] as const) {
        const st = runSteps(lesson, seed, { measure }).states[k8 + 1];
        const why = richToPlain(resolveText(lesson.steps[k8].why, st, env));
        expect(why, `ziarno ${seed}, ${measure}`).toMatch(/szerszy niż rozkład średnich/);
        if (measure === 'p90') expect(why).toMatch(/pod prawdziwą wartością/);
      }
      // predykcje: odpowiedzi wzorcowe trafione, typowe błędne — nie
      const p4 = lesson.steps[stepIdx('tysiac')].predict as PredictTask;
      expect(p4.reveal([18.5, 21.5], states[stepIdx('tysiac') + 1], env).verdict).toBe('trafione');
      expect(p4.reveal([13, 28], states[stepIdx('tysiac') + 1], env).verdict).toBe('daleko');
      const p7 = lesson.steps[stepIdx('liczebnosc')].predict as PredictTask;
      expect(p7.reveal(2, states[stepIdx('liczebnosc') + 1], env).verdict).toBe('trafione');
      expect(p7.reveal(4, states[stepIdx('liczebnosc') + 1], env).verdict).toBe('daleko');
    }
  });
});

// ───────────────────────────── zadania ─────────────────────────────

const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

describe('lekcja 6.1: zadania', () => {
  it('klucze odpowiedzi ze specyfikacji', () => {
    const z3 = task('6.1-z3') as NumericTask;
    expect(z3.answer).toBeCloseTo(0.39, 6);
    expect(gradeTask(z3, '0,39').correct).toBe(true);
    expect(gradeTask(z3, '0,195').correct).toBe(false);
    expect(gradeTask(task('6.1-z2') as ChoiceTask, ['b']).correct).toBe(true);
    expect(gradeTask(task('6.1-z4') as FindErrorTask, ['s2', 's3']).correct).toBe(true);
    expect((task('6.1-z5') as ManipulationTask).samples.correct).toEqual({ n: 64 });
  });

  it('zadanie 1: zakres 17,5–22,5 trafiony, zakres populacji daleko (3 ziarna)', () => {
    const t = task('6.1-z1') as PredictTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const env = makeEnv(seed, {});
      const st = t.demo!.init(env);
      expect(t.reveal([17.5, 22.5], st, env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(t.reveal([13, 27.5], st, env).verdict).toBe('daleko');
    }
  });

  it('zadanie 5: status prawdziwy przy każdym ustawieniu suwaka; zalicza tylko 64', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task('6.1-z5') as ManipulationTask;
    const ns = [4, 9, 16, 25, 36, 49, 64, 81, 100];
    for (const seed of [DEFAULT, 2, 12345]) {
      const st0 = t.demo.init(makeEnv(seed, { n: 25 })) as NState;
      // niezależnie: odsetki w ±1 ms rosną i próg 95% pierwszy raz przekracza 64
      const first = ns.find((_, i) => st0.within[i] >= 9500);
      expect(first, `ziarno ${seed}`).toBe(64);
      expect(st0.within[ns.indexOf(49)] / 10_000).toBeGreaterThan(0.9);
      for (const n of ns) {
        // stan liczy odsetki dla WSZYSTKICH liczebności — wystarczy podmienić bieżące ustawienie
        const env = makeEnv(seed, { n });
        const st = seed === DEFAULT ? (t.demo.init(env) as NState) : { ...st0, n };
        const r = gradeManipulation(t, st, env);
        expect(r.ok, `ziarno ${seed}, n = ${n}: ${r.status}`).toBe(n === 64);
        expect(checkN(st).status).toMatch(new RegExp(`Przy ${n} sesjach`));
      }
    }
  });
});

// ───────────────────────────── scena ─────────────────────────────

describe('lekcja 6.1: scena i animacje', () => {
  it('podpisy nie nachodzą na siebie i mieszczą się w kadrze (kroki, ziarna 17, 2, 12345)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const [params, guess] of [[{}, [18.5, 21.5]], [{ n: 4, measure: 'p90' }, [24, 32]], [{ n: 100, measure: 'mean' }, [10, 32]]] as const) {
        const { views } = runSteps(lesson, seed, params, { ...ANSWERS, [PREDICT_RANGE]: guess });
        views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)).toEqual([]));
      }
    }
  });

  it('podpisy w piaskownicy, pułapkach i zadaniach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(spec, area.W, area.H, where)).toEqual([]);
    for (const kind of ['arena', 'mocny', 'dlugosc']) {
      for (const measure of ['mean', 'p90', 'share']) {
        const env = makeEnv(DEFAULT, { kind, measure, n: 4, reps: 1000 });
        check(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica, `piaskownica ${kind}/${measure}`);
      }
    }
    for (const trap of lesson.traps) {
      for (const params of [{}, { reps: 10_000, n: 100 }] as Params[]) {
        const env = makeEnv(DEFAULT, params);
        check(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki, `pułapka ${trap.id}`);
      }
    }
    for (const t of lesson.tasks) {
      if ((t.kind === 'manipulacja' || t.kind === 'predykcja') && t.demo) {
        for (const n of [4, 100]) {
          const env = makeEnv(DEFAULT, { n });
          check(t.demo.view(t.demo.init(env), env), AREA.zadania, `zadanie ${t.id}`);
        }
      }
    }
  });

  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; ciągłość aktorów; klatka szybka', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.5, env); // rozgrzewka pamięci podręcznej
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `krok ${step.id}: ms na klatkę`).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

// ───────────────────────────── słownik ─────────────────────────────

describe('lekcja 6.1: słownik', () => {
  it('każdy odnośnik [[termin]] trafia w słownik; „rozkład z prób” podlinkowany z nazwą angielską', () => {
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
      if (t.kind === 'znajdz-blad') texts.push(t.correctReasoning, ...t.segments.map((s) => s.why));
    }
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    expect(texts.join('\n')).toContain('[[rozkład z prób]] (sampling distribution)');
    expect(findTerm('rozkład z prób')?.lessons).toContain('6.1');
  });
});

describe('lekcja 6.1: poprawki po przeglądzie', () => {
  it('SQL ściągi używa kolumn tabeli części (sredni_czas_klatki_ms, strefa Arena, dzien)', () => {
    const sql = lesson.sheet.sql.map((c) => c.code).join('\n');
    expect(sql).toContain('sredni_czas_klatki_ms');
    expect(sql).toContain("strefa = 'Arena'");
    expect(sql).toContain('dzien BETWEEN');
    expect(sql).not.toMatch(/[^_]czas_klatki_ms|czas_startu|'arena'/);
  });

  it('krok 4: liczba wyników na klocek w tekście = podpis na scenie (3 ziarna)', () => {
    const k = stepIdx('tysiac');
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const spec = JSON.stringify(lesson.view(states[k + 1], env));
      const unit = spec.match(/1 klocek = (\d+) wyników/)![1];
      const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
      expect(what).toContain(`jeden klocek oznacza teraz ${unit} wyników (podpis`);
      expect(what).not.toContain('kilka wyników');
    }
  });

  it('krok 9: „zwykle” odnosi się do metody, nie do jednej liczby', () => {
    const k = stepIdx('odpowiedz');
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    expect(why).toMatch(/tak liczona średnia z 25 sesji chybia prawdy zwykle o ok\. 0,\d ms/);
    expect(why).toContain('O ile chybiła ta jedna, nie wiemy.');
    expect(why).not.toContain('leży zwykle w odległości');
  });

  it('zadania 1 i 5: przypis z liczbami populacji wylosowanej w krokach', () => {
    const s = lesson.setup(makeEnv(DEFAULT, {}));
    const pop = Array.from(s.pop);
    const f2 = (x: number): string => x.toFixed(2).replace('.', ',');
    const h1 = task('6.1-z1').hints[2];
    expect(h1).toContain(`Populacja wylosowana w krokach dała ${f2(sdOf(pop))} ms i ${f2(avg(pop))} ms`);
    const z5 = task('6.1-z5');
    expect(z5.hints[2]).toContain(`Populacja wylosowana w krokach dała ${f2(sdOf(pop))} ms`);
    expect(z5.explanation).toContain('z przepisu generatora');
  });
});
