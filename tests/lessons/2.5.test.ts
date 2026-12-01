/**
 * Lekcja 2.5 „Skąd się bierze ogólny odsetek awarii?” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Surowe dane = generator Stacji; liczby kontrolne ze specyfikacji.
 *   3. Wartości wzorów przeliczone z surowych tablic filtrowaniem (bez model.ts).
 *   4. „Pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   5. Predykcje, klucze zadań, manipulacja na każdym ustawieniu suwaka.
 *   6. Animacje, podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_MIX, PREDICT_SIMPLE, type State } from '../../src/lessons/2.5/lesson';
import { Rng } from '../../src/stats/rng';
import { CRASH_CHANCE, HARDWARE_SHARES, generateSessions } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const SEEDS = lessonSeeds(lesson);
const DEF = lesson.defaultSeed!;
const N = 2000;

function gen(seed: number, shares: number[]) {
  return generateSessions({ sessions: N, mode: 'exact', hardwareShares: shares as [number, number, number], crashChance: CRASH_CHANCE }, new Rng(seed, 0));
}
/** Liczebności i awarie w grupach — zwykłym filtrowaniem. */
function counts(hw: ArrayLike<number>, crash: ArrayLike<number>) {
  const idx = Array.from({ length: hw.length }, (_, i) => i);
  const sizes = [0, 1, 2].map((k) => idx.filter((i) => hw[i] === k).length);
  const crashes = [0, 1, 2].map((k) => idx.filter((i) => hw[i] === k && crash[i] === 1).length);
  return { sizes, crashes, total: crashes.reduce((a, b) => a + b, 0) };
}
const dot = (a: number[], b: number[]): number => a.reduce((s, x, k) => s + x * b[k], 0);
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const stepAt = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const formulasAt = (run: ReturnType<typeof runSteps<State>>, id: string): LiveFormula[] => lesson.steps[stepAt(id) - 1].formulas!(run.states[stepAt(id)], run.env);

describe('2.5: surowe dane i liczby kontrolne', () => {
  it('stan to wynik generatora; liczby 500/900/600, 135/126/42 i po kampanii 200/800/1000, 54/112/70', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      const g = gen(seed, HARDWARE_SHARES);
      expect(run.states[0].hw).toEqual(g.hardware);
      expect(run.states[0].crash).toEqual(g.crash);
      const c = counts(run.states[0].hw, run.states[0].crash);
      expect(c.sizes).toEqual([500, 900, 600]);
      expect(c.crashes).toEqual([135, 126, 42]);
      const last = run.states[run.states.length - 1].mix!;
      const after = gen(seed, [0.1, 0.4, 0.5]);
      expect(last.hw).toEqual(after.hardware);
      const ca = counts(last.hw, last.crash);
      expect(ca.sizes).toEqual([200, 800, 1000]);
      expect(ca.crashes).toEqual([54, 112, 70]);
    }
  });
});

describe('2.5: wzory przeliczone niezależnie', () => {
  it('każdy wynik wzoru zgadza się z rachunkiem z surowych tablic', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      const c = counts(run.states[0].hw, run.states[0].crash);
      const last = run.states[run.states.length - 1].mix!;
      const ca = counts(last.hw, last.crash);
      const S = [...HARDWARE_SHARES];
      const C = [...CRASH_CHANCE];
      const expected: Record<string, number[]> = {
        dashboard: [c.total / N],
        sklad: [...c.sizes, 1],
        szanse: [...c.crashes, S[0] * C[0]],
        zlozenie: [dot(S, C), c.total],
        wazona: [dot(S, C), (C[0] + C[1] + C[2]) / 3],
        zmiana: [dot([0.1, 0.4, 0.5], C), dot(S, [C[0], C[1], 0.05]), dot([0.1, 0.4, 0.5], C) - dot(S, C)],
        odpowiedz: [ca.total, ca.total / N, (c.total - ca.total) / N * 100],
      };
      for (const [id, values] of Object.entries(expected)) {
        const got = formulasAt(run, id).map((f) => f.result.value);
        expect(got.length, id).toBe(values.length);
        got.forEach((v, j) => expect(v, `${id}, wzór ${j + 1}, ziarno ${seed}`).toBeCloseTo(values[j], 9));
      }
      // liczby ze specyfikacji
      expect(c.total / N).toBeCloseTo(0.1515, 12);
      expect(ca.total / N).toBeCloseTo(0.118, 12);
    }
  });
});

describe('2.5: pokazane składniki dają pokazany wynik', () => {
  it('ziarna 1–20: wzory, uwagi i teksty kroków', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const run = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = run.states[k + 1];
        const where = `ziarno ${seed}, krok ${step.id}`;
        for (const f of step.formulas?.(s, run.env) ?? []) {
          if (!f.expr.includes('(')) found += expectArithmetic(formulaText(f), where);
          if (f.note) found += expectArithmetic(richToPlain(f.note), `${where}, uwaga`);
        }
        found += expectArithmetic(richToPlain(resolveText(step.what, s, run.env)), `${where}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, run.env)), `${where}, po co`);
        for (const a of run.views[k + 1].actors) if (a.kind === 'labels') for (const l of a.items) found += expectArithmetic(l.text, `${where}, podpis`);
      });
    }
    expect(found).toBeGreaterThan(200);
  });

  it('pułapki, zadania i ściąga: działania w tekstach', () => {
    let found = 0;
    for (const t of lesson.traps) found += expectArithmetic(richToPlain(`${t.claim} ${t.body} ${t.watch ?? ''}`), `pułapka ${t.id}`);
    for (const t of flattenTasks(lesson.tasks)) {
      const parts = [t.prompt, ...t.hints, t.explanation, ...(t.kind === 'liczbowe' ? t.solution : []), ...(t.kind === 'znajdz-blad' ? [t.correctReasoning, ...t.segments.map((s) => `${s.text} ${s.why}`)] : [])];
      for (const p of parts) found += expectArithmetic(richToPlain(p), `zadanie ${t.id}`);
    }
    for (const w of lesson.sheet.words) found += expectArithmetic(w.note ?? '', 'ściąga');
    expect(found).toBeGreaterThan(15);
  });
});

describe('2.5: predykcje', () => {
  const pick = (id: string) => lesson.steps.find((s) => s.predict?.id === id)!.predict!;
  it('średnia prosta: 16 trafione, 15,15 nie; treść nie zdradza wyniku', () => {
    const p = pick(PREDICT_SIMPLE);
    const run = runSteps(lesson, DEF);
    const s = run.states[stepAt('wazona')];
    expect(gradePredict(p, 16, s, run.env).verdictKind).toBe('trafione');
    expect(gradePredict(p, 15.15, s, run.env).verdictKind).not.toBe('trafione');
    expect(gradePredict(p, 25, s, run.env).verdictKind).toBe('daleko');
    expect(p.prompt).not.toMatch(/16\s?%/);
    expect(p.hints[0]).not.toMatch(/16/);
  });
  it('zmiana składu: „spadnie” trafione, pozostałe nie', () => {
    const p = pick(PREDICT_MIX);
    const run = runSteps(lesson, DEF);
    const s = run.states[stepAt('zmiana')];
    expect(gradePredict(p, 'spadnie', s, run.env).verdictKind).toBe('trafione');
    for (const a of ['wzrosnie', 'bez-zmian']) expect(gradePredict(p, a, s, run.env).verdictKind).toBe('daleko');
  });
});

describe('2.5: zadania', () => {
  const all = flattenTasks(lesson.tasks);
  const task = <T>(id: string) => all.find((t) => t.id === id) as T;
  it('klucze liczbowe ze specyfikacji i pomyłki', () => {
    const keys: Record<string, [number, string[], string[]]> = {
      '2.5-z1a': [0.135, ['0,135', '13,5%'], ['0,157', '0,075', '0,12']],
      '2.5-z1b': [0.103, ['0,103', '10,3%'], ['0,135', '0,157']],
      '2.5-z3': [0.07, ['0,07', '7%'], ['0,021', '0,0445', '0,505']],
    };
    for (const [id, [answer, good, bad]] of Object.entries(keys)) {
      const t = task<NumericTask>(id);
      expect(t.answer, id).toBeCloseTo(answer, 12);
      for (const g of good) expect(gradeTask(t, g).correct, `${id}: ${g}`).toBe(true);
      for (const b of bad) {
        expect(gradeTask(t, b).correct, `${id}: ${b}`).toBe(false);
        expect(t.mistakes!.some((m) => Math.abs(m.value - Number(b.replace(',', '.'))) <= (m.tolerance ?? t.tolerance)), `${id}: diagnoza dla ${b}`).toBe(true);
      }
    }
  });

  it('manipulacja: każde ustawienie suwaka, warunek tylko przy 0,40 (0,35 → 17,15%, 0,40 → 18,15%)', () => {
    const t = task<ManipulationTask>('2.5-z2');
    const ok: number[] = [];
    for (let j = 0; j <= 11; j++) {
      const w = Math.round(j * 5) / 100;
      const env = makeEnv(DEF, { ...defaultParams(t.demo.params), slaby: w });
      const st = t.demo.init(env);
      const g = gradeManipulation(t, st, env);
      expect(richToPlain(g.status)).toMatch(/^Teraz \d+,\d{2}%/);
      if (g.ok) ok.push(w);
      const r = 0.27 * w + 0.14 * 0.45 + 0.07 * (0.55 - w);
      expect(t.demo.readouts!(st, env)[0].value!).toBeCloseTo(r, 12);
    }
    expect(ok).toEqual([0.4]);
  });

  it('wybór i znajdź błąd: poprawne odpowiedzi ze specyfikacji', () => {
    expect(gradeTask(task('2.5-z1c'), ['sklad']).correct).toBe(true);
    expect(gradeTask(task('2.5-z4'), ['sklad']).correct).toBe(true);
    expect(gradeTask(task('2.5-z5'), ['s2', 's3']).correct).toBe(true);
    expect(gradeTask(task('2.5-z5'), ['s1', 's2', 's3']).correct).toBe(false);
  });
});

describe('2.5: piaskownica i pułapki', () => {
  it('suwaki składu: średni to reszta, mocny przycinany do reszty; pułapki dają liczby ze specyfikacji', () => {
    const env = makeEnv(DEF, { ...defaultParams(lesson.sandbox.params), slaby: 0.6, mocny: 0.6 });
    const s = lesson.sandbox.init(env) as { shares: number[]; clipped: boolean };
    expect(s.shares).toEqual([0.6, 0, 0.4]);
    expect(s.clipped).toBe(true);
    const trap = (id: string) => lesson.traps.find((t) => t.id === id)!.demo! as Demo<unknown>;
    const r = (d: Demo<unknown>, params: Record<string, unknown>) => {
      const e = makeEnv(DEF, { ...defaultParams(d.params), ...(params as Record<string, string | boolean>) });
      return d.readouts!(d.init(e), e);
    };
    expect(r(trap('srednia-odsetkow'), { sklad: 'mocny' })[0].value).toBeCloseTo(0.0835, 12);
    expect(r(trap('srednia-odsetkow'), { sklad: 'mocny' })[1].value).toBeCloseTo(0.16, 12);
    expect(r(trap('pominieta-galaz'), { pomin: true })[1].value).toBeCloseTo(0.0885, 12);
    expect(r(trap('pominieta-galaz'), { pomin: true })[0].value).toBeCloseTo(0.55, 12);
    expect(r(trap('spadek-poprawa'), {})[1].value).toBeCloseTo(0.118, 12);
  });

  it('teksty po przeglądzie: pułapka 1 bez „im bardziej…”, manipulacja nie zdradza metody w 1. podpowiedzi, uwaga do kodu z wynikiem', () => {
    const body = lesson.traps.find((t) => t.id === 'srednia-odsetkow')!.body;
    expect(body).not.toMatch(/Im bardziej/);
    expect(body).toContain('na pewno zgadza się z wynikiem ogólnym tylko przy równych grupach');
    // przy składzie 45% / 0% / 55% średnia prosta naprawdę równa się wynikowi ogólnemu — stąd „najwyżej przypadkiem”
    expect(0.45 * 0.27 + 0.55 * 0.07).toBeCloseTo((0.27 + 0.14 + 0.07) / 3, 12);
    const z2 = flattenTasks(lesson.tasks).find((t) => t.id === '2.5-z2')!;
    expect(z2.hints[0]).toContain('wynik to 15,15%. Przesuń suwak');
    expect(z2.hints[0]).not.toContain('×');
    expect(z2.hints[1]).toContain('= 0,01. Ile brakuje od 0,1515 do 0,18?');
    expect(lesson.sheet.python[0].note).toContain('obie liczby w ostatnim wierszu to 0,1695 (w lekcji 0,1515)');
  });
});

describe('2.5: animacje i obraz', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; bez skoków; klatka szybka', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEF, 2]) {
      const run = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        if (!step.animate) return;
        expect(step.animate.frame(run.states[k], run.states[k + 1], 0, run.env)).toEqual(run.views[k]);
        expect(step.animate.frame(run.states[k], run.states[k + 1], 1, run.env)).toEqual(run.views[k + 1]);
        step.animate.frame(run.states[k], run.states[k + 1], 0.5, run.env);
        const t0 = performance.now();
        for (let j = 1; j <= 10; j++) step.animate.frame(run.states[k], run.states[k + 1], j / 11, run.env);
        expect((performance.now() - t0) / 10, `krok ${step.id}: czas klatki (ms)`).toBeLessThan(8);
      });
      expect(animationContinuityProblems(lesson, seed)).toEqual([]);
    }
  });

  it('podpisy bez nachodzenia i w kadrze: kroki, klatki animacji, pułapki, zadania, piaskownica', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string) => problems.push(...labelProblems(spec, area.W, area.H, where));
    for (const seed of SEEDS) {
      const run = runSteps(lesson, seed);
      run.views.forEach((v, i) => check(v, AREA.kroki, `ziarno ${seed}, pozycja ${i}`));
      lesson.steps.forEach((step, k) => {
        if (step.animate) for (const t of [0.3, 0.6]) check(step.animate.frame(run.states[k], run.states[k + 1], t, run.env), AREA.kroki, `krok ${step.id}, t = ${t}`);
      });
    }
    // krok 6 przy skrajnych ustawieniach suwaków
    for (const [slaby, mocny] of [[0, 0], [1, 0], [0, 1], [0.05, 0.9], [0.5, 0.5]]) {
      const run = runSteps(lesson, DEF, { slaby, mocny });
      check(run.views[stepAt('zmiana')], AREA.kroki, `krok 6, słaby ${slaby}, mocny ${mocny}`);
    }
    const demoCheck = (d: Demo<unknown>, area: { W: number; H: number }, where: string, variants: Record<string, unknown>[]) => {
      for (const p of variants) {
        const env = makeEnv(DEF, { ...defaultParams(d.params), ...(p as Record<string, number>) });
        check(d.view(d.init(env), env), area, `${where} ${JSON.stringify(p)}`);
      }
    };
    demoCheck(lesson.sandbox, AREA.piaskownica, 'piaskownica', [{}, { slaby: 0.05, mocny: 0.05 }, { szSlaby: 0.14, szSredni: 0.14 }, { n: 10000 }, { n: 1000, slaby: 0.35, mocny: 0.15 }]);
    for (const t of lesson.traps) demoCheck(t.demo!, AREA.pulapki, `pułapka ${t.id}`, t.demo!.params.flatMap((p): Record<string, unknown>[] => (p.options ? p.options.map((o) => ({ [p.id]: o.value })) : p.kind === 'toggle' ? [{ [p.id]: true }, { [p.id]: false }] : [{}])));
    const z2 = flattenTasks(lesson.tasks).find((t) => t.id === '2.5-z2') as ManipulationTask;
    demoCheck(z2.demo, AREA.zadania, 'zadanie 2', [0, 0.25, 0.4, 0.55].map((slaby) => ({ slaby })));
    expect(problems).toEqual([]);
  });
});

describe('2.5: słownik i przebieg domyślny', () => {
  it('każdy odnośnik [[…]] trafia w słownik', () => {
    const run = runSteps(lesson, DEF);
    const texts: string[] = [resolveText(lesson.question, run.states[0], run.env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, run.states[k + 1], run.env), resolveText(s.why, run.states[k + 1], run.env)));
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(4);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['prawdopodobieństwo całkowite', 'podział na grupy', 'efekt składu']) expect(findTerm(id)?.lessons).toContain('2.5');
  });

  it('przebieg domyślny: awarie w pasie wszystkich sesji rozłożone równo (porcje po 200 sesji: rozrzut ≤ 10)', () => {
    const { crash } = runSteps(lesson, DEF).states[0];
    const bins = Array.from({ length: 10 }, (_, b) => Array.from(crash.slice(b * 200, b * 200 + 200)).reduce((a, x) => a + x, 0));
    expect(Math.max(...bins) - Math.min(...bins)).toBeLessThanOrEqual(10);
  });
});
