/**
 * Lekcja 6.14 — testy szczegółowe (poza testem dymnym z describeLesson): przebieg domyślny (kryteria ziarna),
 * rachunki trzech granic i mnożnika k inną drogą, granica z pozycji, działania w tekstach i wzorach (ziarna 1–20),
 * predykcje i zdania zależne od losowania, klucze zadań, manipulacja na całej siatce, pokazy piaskownicy i pułapek
 * (kotwice ze specyfikacji), podpisy w kadrze, animacja, odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_HUNDRED, PREDICT_NARROW, counts, usualRange, type State } from '../../src/lessons/6.14/lesson';
import { DEFAULT_SEED_6_14, N, STEP_N_VALUES, boundsOf, kExact, kOf, minPosN, posRank, smallestN, tolFine } from '../../src/lessons/6.14/model';
import { sbBounds, sandbox } from '../../src/lessons/6.14/sandbox';
import { traps } from '../../src/lessons/6.14/traps';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const D = DEFAULT_SEED_6_14;
const ANSWERS = { [PREDICT_NARROW]: 'wcale', [PREDICT_HUNDRED]: 57 };
const SEEDS20 = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const at = (states: State[], id: string): State => states[idx(id)];
const stepOf = (id: string) => lesson.steps[idx(id) - 1];
const plain = (t: unknown): string => richToPlain(t as string);
const task = (id: string): Task => flattenTasks(lesson.tasks).find((t) => t.id === id)!;
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const mean = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, b) => a + b, 0) / xs.length;
const sdOf = (xs: ArrayLike<number>): number => {
  const m = mean(xs);
  return Math.sqrt(Array.from(xs).reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};

describe('przebieg domyślny (kryteria ziarna)', () => {
  it('średnia 16,2, odchylenie 2,0, p95 populacji pod wymaganiem, liczniki pokazu bliskie kotwicom', () => {
    const { states, env } = runSteps(lesson, D, {}, ANSWERS);
    const s = at(states, 'odpowiedz');
    const first = Array.from(s.d.raw.subarray(0, N));
    expect(mean(first)).toBeGreaterThan(16.15);
    expect(mean(first)).toBeLessThan(16.25);
    expect(sdOf(first)).toBeGreaterThan(1.95);
    expect(sdOf(first)).toBeLessThan(2.05);
    expect(s.pop.values.length).toBe(600);
    expect(s.pop.p95).toBeGreaterThan(19);
    expect(s.pop.p95).toBeLessThan(19.6);
    const c = counts(s);
    expect(c.ci).toBe(0);
    expect(c.pred).toBeGreaterThanOrEqual(50);
    expect(c.pred).toBeLessThanOrEqual(66);
    expect(c.naive).toBeGreaterThanOrEqual(40);
    expect(c.naive).toBeLessThanOrEqual(60);
    expect(c.tol).toBeGreaterThanOrEqual(91);
    expect(c.tol).toBeLessThanOrEqual(98);
    const txt = plain(resolveText(stepOf('odpowiedz').what, s, env));
    expect(txt).toContain('20,45 > 20');
    expect(txt).toContain('nie potwierdza');
    expect(txt).toContain('120 sesjach');
  });
});

describe('rachunki inną drogą', () => {
  it('trzy granice przy 16,2 / 2,0 / 40 (scipy: 16,73 / 19,61 / 20,45)', () => {
    const b = boundsOf(16.2, 2.0, 40);
    expect([b.t, b.se, b.ci, b.spread, b.pred, b.k, b.tol, b.naive]).toEqual([1.685, 0.316, 16.73, 2.025, 19.61, 2.125, 20.45, 19.49]);
  });
  it('trzy granice w funkcji liczebności (tabela ze specyfikacji, ±0,011)', () => {
    const want: Record<number, [number, number, number]> = { 10: [17.36, 20.05, 22.02], 20: [16.97, 19.74, 20.99], 40: [16.73, 19.61, 20.45], 120: [16.5, 19.53, 20.0], 1000: [16.3, 19.49, 19.65] };
    for (const [n, w] of Object.entries(want)) {
      const b = boundsOf(16.2, 2.0, Number(n));
      [b.ci, b.pred, b.tol].forEach((v, i) => expect(Math.abs(v - w[i]), `n=${n}, granica ${i}`).toBeLessThan(0.011));
    }
  });
  it('mnożnik k: tabela ze scipy i zgodność z upperToleranceBound', () => {
    const table: Record<number, number> = { 10: 2.911, 20: 2.396, 40: 2.125, 59: 2.026, 100: 1.927, 120: 1.899, 200: 1.837, 1000: 1.727 };
    for (const [n, k] of Object.entries(table)) expect(Math.abs(kOf(Number(n)) - k), `n=${n}`).toBeLessThan(0.0006);
    for (const n of [10, 40, 120]) expect(Math.abs(kOf(n) - kExact(n))).toBeLessThan(1e-6);
  });
  it('najmniejsza liczebność dla 20 ms: 120 (119 → 20,001)', () => {
    expect(smallestN(16.2, 2.0, 20)).toBe(120);
    expect(tolFine(16.2, 2.0, 119).tol).toBeGreaterThan(20);
    expect(tolFine(16.2, 2.0, 120).tol).toBeLessThanOrEqual(20);
  });
  it('granica z pozycji: 59, druga największa ze 100, piąta ze 200 (pętla z potęgą)', () => {
    let first = 0;
    for (let n = 1; n < 200 && !first; n++) if (0.95 ** n <= 0.05) first = n;
    expect(first).toBe(59);
    expect(minPosN()).toBe(59);
    expect(0.95 ** 58).toBeGreaterThan(0.05);
    expect(Number.isNaN(posRank(40).rank)).toBe(true);
    expect(posRank(59).rank).toBe(59);
    expect(posRank(100).rank).toBe(99);
    expect(posRank(200).rank).toBe(196);
    expect(1 - 0.95 ** 40).toBeCloseTo(0.871, 3);
  });
  it('sbBounds na danych o dokładnej średniej 16,2 i odchyleniu 2,0 (n = 40, 100)', () => {
    const raw = Array.from({ length: 40 }, (_, i) => i);
    const z = raw.map((v) => (v - mean(raw)) / sdOf(raw));
    const x = Float64Array.from(z, (v) => 16.2 + 2 * v);
    const one = sbBounds(x, 0.95, 0.95, false, 'dzwon');
    expect([one.ci.hi, one.pred.hi, one.tol.hi]).toEqual([16.73, 19.61, 20.45]);
    const two = sbBounds(x, 0.95, 0.95, true, 'dzwon');
    // zaokrąglone mnożniki (2,023 × 2,00 × 1,012) dają o 0,01 inaczej niż pełny rachunek (12,10–20,30)
    expect([two.pred.lo, two.pred.hi]).toEqual([12.11, 20.29]);
    [two.pred.lo!, two.pred.hi, two.tol.lo!, two.tol.hi].forEach((v, i) => expect(Math.abs(v - [12.1, 20.3, 11.31, 21.09][i])).toBeLessThan(0.011));
    const pos = sbBounds(Float64Array.from({ length: 100 }, (_, i) => i + 1), 0.95, 0.95, false, 'pozycja');
    expect([pos.tol.hi, pos.rank]).toEqual([99, 99]);
    expect(Number.isNaN(sbBounds(x, 0.95, 0.95, false, 'pozycja').tol.hi)).toBe(true);
  });
});

describe('teksty i wzory na wielu ziarnach', () => {
  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS20) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of step.formulas?.(states[k + 1], env) ?? []) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(plain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(10);
    }
  });
  it('wzory kroków 2–4 i 7 z liczb pokazanych na ekranie (3 ziarna)', () => {
    for (const seed of [D, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = at(states, 'nastepna');
      const x = Array.from(s.d.raw.subarray(0, N));
      const m = Math.round(mean(x) * 10) / 10, sd = Math.round(sdOf(x) * 10) / 10;
      const f = stepOf('srednia').formulas!(at(states, 'srednia'), env);
      expect(f[1].result.value).toBeCloseTo(m + 1.685 * (sd / Math.sqrt(40)), 1);
      const t = stepOf('populacja').formulas!(at(states, 'populacja'), env);
      expect(t[1].result.value).toBeCloseTo(m + 2.125 * sd, 1);
      expect(t[3].result.value).toBeCloseTo(counts(at(states, 'populacja')).tol / 100, 9);
    }
  });
  it('zdania zależne od losowania: liczniki w kroku 4 i werdykt w kroku 7 (ziarna 1–20)', () => {
    for (const seed of SEEDS20) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s4 = at(states, 'populacja');
      const c = counts(s4);
      const txt4 = plain(resolveText(stepOf('populacja').what, s4, env));
      expect(txt4, `ziarno ${seed}`).toContain(`nad p95 w ${c.tol} `);
      expect(txt4).toMatch(new RegExp(`w ${c.pred} prób\\w* na 100`));
      const s7 = at(states, 'odpowiedz');
      const txt7 = plain(resolveText(stepOf('odpowiedz').what, s7, env));
      const b = boundsOf(Math.round(mean(s7.d.raw.subarray(0, N)) * 10) / 10, Math.round(sdOf(s7.d.raw.subarray(0, N)) * 10) / 10, N);
      if (b.tol > 20) expect(txt7, `ziarno ${seed}`).toContain('nie potwierdza');
      else expect(txt7, `ziarno ${seed}`).toContain('już potwierdza');
      expect(txt7).not.toContain('NaN');
    }
  });
  it('predykcje: typowa pomyłka nigdy nie jest „blisko”, trafiony typ i zakres zawsze trafione (ziarna 1–20)', () => {
    const narrow = stepOf('nastepna').predict as PredictTask;
    const hundred = stepOf('populacja').predict as PredictTask;
    const [lo, hi] = usualRange(0.58);
    for (const seed of SEEDS20) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s3 = at(states, 'nastepna');
      expect(narrow.reveal('dziesiec', s3, env).verdict).toBe('daleko');
      expect(narrow.reveal('trzy', s3, env).verdict).toBe('daleko');
      expect(narrow.reveal('wcale', s3, env).verdict).toBe('trafione');
      const s4 = at(states, 'populacja');
      expect(hundred.reveal(95, s4, env).verdict).toBe('daleko');
      expect(hundred.reveal(100, s4, env).verdict).toBe('daleko');
      expect(hundred.reveal(lo, s4, env).verdict).toBe('trafione');
      expect(hundred.reveal(hi, s4, env).verdict).toBe('trafione');
      expect(hundred.reveal(counts(s4).pred, s4, env).verdict).toBe('trafione');
    }
  });
  it('krok 3: odstęp predykcji 3,41 → 3,29 ms (kotwice ze specyfikacji, dane 16 / 2)', () => {
    expect(boundsOf(16, 2, 40).predGap).toBeCloseTo(3.41, 2);
    expect(boundsOf(16, 2, 4000).predGap).toBeCloseTo(3.29, 2);
  });
  it('suwaki kroków 3 i 5: wszystkie liczebności, teksty bez NaN', () => {
    for (const n of STEP_N_VALUES) {
      const { states, env } = runSteps(lesson, D, { n }, ANSWERS);
      for (const id of ['nastepna', 'liczebnosc']) {
        const s = at(states, id);
        expect(s.n).toBe(n);
        const t = plain(resolveText(stepOf(id).what, s, env));
        expect(t).not.toMatch(/NaN|Infinity|undefined/);
        expect(expectArithmetic(t, `n=${n}, ${id}`)).toBeGreaterThan(0);
        for (const f of stepOf(id).formulas!(s, env)) expectArithmetic(formulaText(f), `n=${n}, ${id}`);
      }
    }
  });
  it('krok 6: przełącznik 40 / 59 / 100 — ufność 87%, 95,2%, 96,3%', () => {
    const texts = [40, 59, 100].map((nPos) => {
      const { states, env } = runSteps(lesson, D, { nPos: String(nPos) }, ANSWERS);
      return plain(resolveText(stepOf('pozycja').what, at(states, 'pozycja'), env));
    });
    expect(texts[0]).toContain('87%');
    expect(texts[1]).toContain('95,2%');
    expect(texts[2]).toContain('druga');
    expect(texts[2]).toContain('96,3%');
    for (const t of texts) expect(t).toContain('0,05');
  });
});

describe('zadania', () => {
  it('klucze: 20,15 (nowa próba 59 sesji); pomyłki; 178; 45; 99', () => {
    const z2a = task('6.14-z2a') as NumericTask;
    expect(z2a.answer).toBe(20.15);
    expect(gradeTask(z2a, '20,15 ms').correct).toBe(true);
    expect(gradeTask(z2a, '20,45').correct).toBe(false);
    for (const [v, part] of [['19,46', 'zapas'], ['19,53', 'predykcji'], ['16,89', 'ufności'], ['16,97', 'błąd standardowy']] as const) {
      const g = gradeTask(z2a, v);
      expect(g.correct).toBe(false);
      expect(g.details.map(plain).join(' ')).toContain(part);
    }
    const z4a = task('6.14-z4a') as NumericTask;
    expect(z4a.answer).toBe(45);
    for (const v of ['20', '72', '40', '44', '59']) expect(gradeTask(z4a, v).correct).toBe(false);
    expect(gradeTask(z4a, '59').details.map(plain).join(' ')).toContain('ufności 95%');
    expect(gradeTask(task('6.14-z4b') as never, ['drugi']).correct).toBe(true);
    expect(gradeTask(task('6.14-z2b') as never, ['nie']).correct).toBe(true);
    expect(gradeTask(task('6.14-z2b') as never, ['tak-szacunek']).correct).toBe(false);
  });
  it('zadania nie powtarzają odpowiedzi z pytania lekcji i kroków (20,45 / 120 / 59)', () => {
    const z2a = task('6.14-z2a') as NumericTask;
    expect(plain(z2a.prompt)).toContain('59 sesji');
    expect(plain(z2a.prompt)).toContain('16,5');
    const z3 = task('6.14-z3') as ManipulationTask;
    expect(plain(z3.prompt)).toContain('19,9 ms');
    const z4a = task('6.14-z4a') as NumericTask;
    expect(plain(z4a.prompt)).toContain('ufnością 90%');
    expect(plain((task('6.14-z4b') as NumericTask).prompt)).toContain('najniższą granicą');
    expect(smallestN(16.2, 2.0, 19.9)).toBe(178);
    expect(tolFine(16.2, 2.0, 177).tol).toBeGreaterThan(19.9);
  });
  it('manipulacja: ok tylko dla n = 178 na całej siatce 10–300 (ziarna domyślne i 2)', { timeout: LESSON_TEST_TIMEOUT * 3 }, () => {
    const z3 = task('6.14-z3') as ManipulationTask;
    for (const seed of [D, 2]) {
      for (let n = 10; n <= 300; n++) {
        const env = makeEnv(seed, { n });
        const r = z3.check(z3.demo.init(env), env);
        expect(r.ok, `n=${n}: ${plain(r.status)}`).toBe(n === 178);
      }
    }
  });
});

describe('pokazy i kotwice', () => {
  const finish = <D2,>(demo: Demo<D2>, id: string, params: Record<string, string | number>, seed = D): D2 => {
    const env = makeEnv(seed, params);
    const gen = demo.actions!.find((a) => a.id === id)!.run(demo.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    return r.value;
  };
  it('pułapka 1: liczniki 64% → 56% (ufność) i 99% → 97% (tolerancja)', () => {
    const demo = traps[0].demo as Demo<{ n: number }>;
    const rd = (n: number): string[] => {
      const env = makeEnv(D, { n });
      return demo.readouts!(demo.init(env), env).map((r) => r.text);
    };
    expect(rd(40)).toEqual(['16,73', '64%', '20,45', '99%']);
    expect(rd(1000)).toEqual(['16,30', '56%', '19,65', '97%']);
  });
  it('pułapka 2: granica z dzwonu na czasie ładowania nad p95 ok. 65 / 53 / 39 na 100, z pozycji ok. 96; na dzwonie ok. 95', { timeout: LESSON_TEST_TIMEOUT * 3 }, () => {
    const demo = traps[1].demo as Demo<{ hits?: unknown; many: { done: number; bell: number; pos: number } }>;
    const many = (dane: string, n: number) => finish(demo, 'tysiac', { dane, n }).many;
    const want: Record<number, number> = { 40: 0.65, 100: 0.53, 200: 0.39 };
    for (const n of [40, 100, 200]) expect(Math.abs(many('ladowanie', n).bell / 1000 - want[n]), `n=${n}`).toBeLessThan(0.07);
    const p100 = many('ladowanie', 100);
    expect(Math.abs(p100.pos / 1000 - 0.96)).toBeLessThan(0.04);
    expect(many('ladowanie', 40).pos).toBe(0);
    expect(Math.abs(many('mocny', 40).bell / 1000 - 0.95)).toBeLessThan(0.04);
  });
  it('piaskownica „10 000 prób” (domyślnie): ufność 0%, predykcja ok. 57%, tolerancja ok. 95%', { timeout: LESSON_TEST_TIMEOUT * 3 }, () => {
    const s = finish(sandbox, 'duzo', {});
    const big = s.big!;
    expect(big.done).toBe(10000);
    expect(big.ci).toBe(0);
    expect(Math.abs(big.pred / 10000 - 0.575)).toBeLessThan(0.035);
    expect(Math.abs(big.tol / 10000 - 0.95)).toBeLessThan(0.02);
  });
});

describe('scena', () => {
  const noProblems = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(spec, area.W, area.H, where)).toEqual([]);
  it('podpisy w kadrze: kroki (3 ziarna i wszystkie liczebności)', () => {
    for (const seed of [D, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => noProblems(v, AREA.kroki, `${seed}/${i}`));
    for (const n of STEP_N_VALUES) runSteps(lesson, D, { n }, ANSWERS).views.forEach((v, i) => noProblems(v, AREA.kroki, `n=${n}/${i}`));
    for (const nPos of ['40', '59', '100']) runSteps(lesson, D, { nPos }, ANSWERS).views.forEach((v, i) => noProblems(v, AREA.kroki, `nPos=${nPos}/${i}`));
  });
  it('podpisy w kadrze: piaskownica na skrajach ustawień', { timeout: LESSON_TEST_TIMEOUT * 2 }, () => {
    for (const n of [5, 59, 1000]) {
      for (const dane of ['mocny', 'arena', 'ladowanie']) {
        for (const strony of ['jedna', 'dwie']) {
          for (const metoda of ['dzwon', 'pozycja']) {
            const env = makeEnv(D, { n, dane, strony, metoda });
            noProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica, `${n}/${dane}/${strony}/${metoda}`);
          }
        }
      }
    }
    for (const [pokrycie, ufnosc] of [[80, 90], [99, 99]]) {
      const env = makeEnv(D, { n: 5, pokrycie, ufnosc });
      const st = sandbox.init(env);
      noProblems(sandbox.view(st, env), AREA.piaskownica, `${pokrycie}/${ufnosc}`);
      expect(sandbox.readouts!(st, env).length).toBeGreaterThan(3);
    }
  });
  it('podpisy w kadrze: pułapki (przy każdym położeniu przełączników, także po pokazie) i sceny zadań', () => {
    const t1 = traps[0].demo as Demo<unknown>;
    for (const n of [40, 100, 200, 500, 1000]) {
      const env = makeEnv(D, { n });
      noProblems(t1.view(t1.init(env), env), AREA.pulapki, `t1 n=${n}`);
    }
    const t2 = traps[1].demo as Demo<unknown>;
    for (const dane of ['ladowanie', 'mocny']) {
      for (const n of [40, 100, 200]) {
        const env = makeEnv(D, { dane, n });
        const st = t2.init(env);
        noProblems(t2.view(st, env), AREA.pulapki, `t2 ${dane}/${n}`);
        const gen = t2.actions![0].run(st, env);
        let r = gen.next();
        while (!r.done) r = gen.next();
        noProblems(t2.view(r.value, env), AREA.pulapki, `t2 po stu ${dane}/${n}`);
      }
    }
    const z3 = task('6.14-z3') as ManipulationTask;
    for (const n of [10, 59, 177, 178, 300]) {
      const env = makeEnv(D, { n });
      noProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania, `z3 n=${n}`);
    }
  });
  it('animacja: t = 0 / t = 1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, D, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      for (let i = 1; i < 20; i++) noProblems(step.animate.frame(states[k], states[k + 1], i / 20, env), AREA.kroki, `klatka ${i}`);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, D)).toEqual([]);
  });
});

describe('słownik', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, D, {}, ANSWERS);
    const texts: string[] = [plain(resolveText(lesson.question, states[0], env))];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), String(s.animate?.lead ?? '')));
    for (const t of flattenTasks(lesson.tasks)) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') t.options.forEach((o) => texts.push(o.text, o.why));
      if (t.kind === 'dobierz-metode') t.scenarios.forEach((o) => texts.push(o.text, o.why));
      if (t.kind === 'liczbowe') t.mistakes?.forEach((m) => texts.push(m.message));
    }
    for (const tr of traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
    texts.push(...lesson.steps.flatMap((s) => (s.predict ? [s.predict.prompt, s.predict.explanation, ...s.predict.hints] : [])));
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    for (const id of ['przedział predykcji', 'przedział tolerancji', 'przedział jednostronny', 'granica tolerancji z pozycji']) expect(findTerm(id), id).toBeDefined();
  });
});

describe('poprawki po recenzji', () => {
  it('teksty: Arena bez „trzech garbów”; krok 4 i 5; pułapka 1; wstęp piaskownicy', () => {
    const all = JSON.stringify(lesson.sandbox.params) + plain(lesson.sandbox.intro);
    expect(all).not.toContain('trzy garby');
    expect(all).toContain('wszystkie klasy sprzętu');
    expect(plain(lesson.sandbox.intro)).toContain('losuje nowe próby');
    expect(plain(lesson.sandbox.intro)).toContain('19,29 ms');
    const { states, env } = runSteps(lesson, D, {}, ANSWERS);
    const i5 = lesson.steps.findIndex((s) => s.id === 'liczebnosc');
    expect(plain(resolveText(lesson.steps[i5].why, states[i5 + 1], env))).toContain('do szacunku p95 (19,49 ms)');
    const i4 = lesson.steps.findIndex((s) => s.id === 'populacja');
    expect(plain(resolveText(lesson.steps[i4].what, states[i4 + 1], env))).toContain('zależy już tylko od liczebności');
    const t1 = lesson.traps[0];
    expect(plain(t1.demo!.intro ?? '')).not.toContain('±');
    expect(plain(t1.watch ?? '')).toContain('wciąż ponad 95%');
    expect(plain(t1.watch ?? '')).not.toContain('zostaje');
  });
  it('krok 7: liczba sesji ponad tydzień gry dostaje dopisek o kilku tygodniach (ziarno 2), a 120 — nie', () => {
    const at = (seed: number): string => {
      const r = runSteps(lesson, seed, {}, ANSWERS);
      const i = lesson.steps.findIndex((s) => s.id === 'odpowiedz');
      return plain(resolveText(lesson.steps[i].what, r.states[i + 1], r.env));
    };
    expect(at(2)).toContain('więcej, niż gra w jednym tygodniu');
    expect(at(D)).not.toContain('kilka tygodni');
  });
});
