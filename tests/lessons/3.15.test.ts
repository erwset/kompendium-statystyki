import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { THIN_NBSP } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask, flattenTasks } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ABOVE, type State } from '../../src/lessons/3.15/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// Dane z Pythona (scipy.stats.beta), liczone niezależnie od modelu.
const SEQ = [0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0];
const REF = { mean: 0.181818, mode: 0.15, sd: 0.080423, below: 0.808318, lo: 0.067806, hi: 0.329211, above: 0.191682 };
const REF_N: Record<number, { below: number; lo: number; hi: number }> = {
  20: { below: 0.808318, lo: 0.067806, hi: 0.329211 },
  40: { below: 0.917013, lo: 0.082979, hi: 0.268544 },
  60: { below: 0.960821, lo: 0.091728, hi: 0.243343 },
  80: { below: 0.980760, lo: 0.097626, hi: 0.228955 },
  100: { below: 0.990332, lo: 0.101964, hi: 0.219437 },
};
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_ABOVE]: 0.19 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const text = (s: string): string => richToPlain(s);
const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, THIN_NBSP);
const whatAt = (id: string, seed = DEFAULT, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return text(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

describe('maszyna światów', () => {
  it('zlicza wszystkie światy, a zachowane zgadzają się z krzywą beta (ziarna 1–20, do 5 odchyleń)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const m = runSteps(lesson, seed, {}, ANSWERS).states[1].machine!;
      expect(m.all.reduce((a, b) => a + b, 0)).toBe(100_000);
      expect(m.kept.reduce((a, b) => a + b, 0)).toBe(m.keptN);
      expect(Math.abs(m.keptN - 100_000 / 21), `ziarno ${seed}`).toBeLessThan(5 * Math.sqrt((100_000 * 20) / 441));
      expect(Math.abs(m.keptMean - REF.mean), `ziarno ${seed}: średnia`).toBeLessThan(5 * (REF.sd / Math.sqrt(m.keptN)));
      expect(Math.abs(m.keptAbove / m.keptN - REF.above), `ziarno ${seed}: powyżej progu`).toBeLessThan(5 * Math.sqrt((REF.above * (1 - REF.above)) / m.keptN));
    }
  });
  it('przebieg domyślny: liczby w tekstach są blisko wartości z krzywej', () => {
    const m = runSteps(lesson, DEFAULT, {}, ANSWERS).states[1].machine!;
    expect(Math.abs(m.keptN - 4762)).toBeLessThanOrEqual(100);
    expect(Math.abs(m.keptAbove / m.keptN - REF.above)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(m.keptMean - REF.mean)).toBeLessThanOrEqual(0.003);
  });
  it('piaskownica z ustawieniami kroków daje te same światy i te same liczby co kroki', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const m = states[1].machine!;
    const e = makeEnv(DEFAULT, { przyciecia: 3, gladkie: 17, prog: 0.25, hol: false, maszyna: true, swiaty: 100_000 });
    const s = lesson.sandbox.init(e);
    expect(s.machine!.keptN).toBe(m.keptN);
    const r = Object.fromEntries(lesson.sandbox.readouts!(s, e).map((x) => [x.label, x]));
    expect(r['a'].text).toBe('4');
    expect(r['b'].text).toBe('18');
    expect(r['średnia'].text).toBe('0,182');
    expect(r['szczyt'].text).toBe('0,150');
    expect(r['odchylenie'].text).toBe('0,080');
    expect(r['szansa poniżej progu 25%'].text).toBe('0,808');
    expect(r['środkowe 90% pola'].text).toBe('6,8% – 32,9%');
    expect(r['światy zachowane przez maszynę'].text).toBe(`${grouped(m.keptN)} z ${grouped(100_000)}`);
    expect(formulasAt(idx('srednia'), states, env)[0].result.text).toBe(r['średnia'].text);
  });
});

describe('krzywa beta: liczby z Pythona', () => {
  it('kroki 2–5: parametry, średnia, szczyt, odchylenie, pole (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const ab = formulasAt(idx('ksztalt'), states, env);
      expect(ab.map((f) => f.result.value)).toEqual([1 + 3, 1 + 17]);
      const [mean, mode, sd] = formulasAt(idx('srednia'), states, env);
      expect(mean.result.value).toBeCloseTo(REF.mean, 5);
      expect(mode.result.value).toBeCloseTo(REF.mode, 9);
      expect(sd.result.value).toBeCloseTo(REF.sd, 5);
      const [below, lo, hi] = formulasAt(idx('odpowiedz'), states, env);
      expect(below.result.value).toBeCloseTo(REF.below, 5);
      expect(lo.result.value).toBeCloseTo(REF.lo, 5);
      expect(hi.result.value).toBeCloseTo(REF.hi, 5);
    }
  });
  it('krok 3: a i b po każdej liczbie obejrzanych sesji liczone pętlą z taśmy', () => {
    for (let seen = 0; seen <= 20; seen++) {
      const { states, env } = runSteps(lesson, DEFAULT, { seen }, ANSWERS);
      let a = 1, b = 1;
      for (let i = 0; i < seen; i++) { a += SEQ[i]; b += 1 - SEQ[i]; }
      expect(formulasAt(idx('aktualizacja'), states, env).map((f) => f.result.value), `obejrzane ${seen}`).toEqual([a, b]);
    }
  });
  it('krok 5: suwak liczby sesji (ten sam odsetek z danych) zgadza się z Pythonem', () => {
    for (const n of [20, 40, 60, 80, 100]) {
      const { states, env } = runSteps(lesson, DEFAULT, { sesje: n }, ANSWERS);
      const [below, lo, hi] = formulasAt(idx('odpowiedz'), states, env);
      expect(below.result.value, `n = ${n}`).toBeCloseTo(REF_N[n].below, 5);
      expect(lo.result.value).toBeCloseTo(REF_N[n].lo, 5);
      expect(hi.result.value).toBeCloseTo(REF_N[n].hi, 5);
    }
  });
  it('na taśmie krzywa się zwęża; odchylenie rośnie tylko po przycięciu, a na końcu jest mniejsze niż po 10 sesjach', () => {
    const sdOf = (a: number, b: number): number => Math.sqrt((a * b) / ((a + b) ** 2 * (a + b + 1)));
    let a = 1, b = 1, prev = sdOf(a, b), sd10 = 0;
    SEQ.forEach((x, i) => {
      a += x; b += 1 - x;
      const sd = sdOf(a, b);
      if (sd > prev) expect(x, `sesja ${i + 1}`).toBe(1);
      if (i === 9) sd10 = sd;
      prev = sd;
    });
    expect(prev).toBeLessThan(sd10);
    expect(sdOf(1 + 1, 1 + 2)).toBeGreaterThan(sdOf(1, 1 + 2)); // trzecia sesja: przycięcie po dwóch gładkich rozszerza krzywą
  });
  it('teksty kroków 4 i 5 zawierają pełne liczby (znak po liczbie)', () => {
    const w4 = whatAt('srednia'), w5 = whatAt('odpowiedz');
    for (const s of ['4 / 22 = 0,182', '3 / 20 = 0,150', '0,080', '0,00647']) expect(w4).toContain(s);
    for (const s of ['0,808', '6,8%', '32,9%', '0,981', '9,8%–22,9%']) expect(w5).toContain(s);
  });
});

describe('wzór kroku 1 i ściąga', () => {
  it('średnio zostaje wszystkie światy / (liczba sesji + 1)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const f = formulasAt(idx('maszyna'), states, env)[0];
    expect(f.result.value).toBeCloseTo(100_000 / 21, 9);
    expect(formulaText(f)).toBe(`100${THIN_NBSP}000 / ( 20 + 1 ) = 4${THIN_NBSP}762`);
  });
  it('kod w ściądze ma wydruki z Pythona (komentarze) i bez C#', () => {
    const code = lesson.sheet.python.map((p) => p.code).join('\n');
    for (const s of ['0.182', '0.08', '0.808', '[0.068 0.329]', '0.15', '4869 0.183 0.194', '# 4 18']) expect(code).toContain(s);
    expect(lesson.sheet.csharp).toBeUndefined();
    expect(lesson.sheet.sql.map((p) => p.code).join('\n')).toContain('COUNTIF(przyciecie)');
  });
});

describe('predykcja i zadania', () => {
  it('pomyłka „0–5%” nigdy nie jest „blisko” ani trafiona (ziarna 1–20); dobra odpowiedź trafiona', () => {
    const p = lesson.steps[idx('ksztalt')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      for (const g of [0, 0.02, 0.05]) expect(p.reveal(g, states[idx('ksztalt') + 1], env).verdict, `ziarno ${seed}, ${g}`).toBe('daleko');
      expect(p.reveal(0.19, states[idx('ksztalt') + 1], env).verdict).toBe('trafione');
      expect(p.reveal(0.5, states[idx('ksztalt') + 1], env).verdict).toBe('daleko');
    }
  });
  it('z1: klucz, zaokrąglony wpis przyjęty, trzy pomyłki rozpoznane', () => {
    const z1 = task('3.15-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo((100 * 13) / 62, 9);
    for (const ok of ['21', '21,0%', '20,9']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
    expect(gradeTask(z1, '0,21').correct).toBe(false);
    for (const bad of ['20', '19,4', '21,3']) {
      const g = gradeTask(z1, bad);
      expect(g.correct, bad).toBe(false);
      expect(text(g.details.join(' ')), bad).not.toContain('21,0%');
    }
    expect(text(gradeTask(z1, '19,4').details.join(' '))).toContain('licznik');
    expect(text(gradeTask(z1, '21,3').details.join(' '))).toContain('mianownik');
    expect(text(gradeTask(z1, '20').details.join(' '))).toContain('szczyt');
  });
  it('z2: 60–73% trafione, 100% i 50% daleko', () => {
    const z2 = task('3.15-z2') as PredictTask;
    const env = makeEnv(DEFAULT, {});
    const v = (g: number): string => z2.reveal(g, z2.demo!.init(env), env).verdict;
    for (const g of [0.6, 0.67, 0.73]) expect(v(g), String(g)).toBe('trafione');
    for (const g of [1, 0.9, 0.5, 0]) expect(v(g), String(g)).toBe('daleko');
    expect(v(0.57)).toBe('blisko');
    expect(z2.reveal(0.67, undefined, env).truthText).toContain('67%');
  });
  it('z3: spełnia dokładnie najmniejsza liczba sesji z siatki (60), na wielu ziarnach', () => {
    const z3 = task('3.15-z3') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const got: Record<number, boolean> = {};
      for (const n of [20, 40, 60, 80, 100]) {
        const e = makeEnv(seed, { sesje: n });
        const r = z3.check(z3.demo.init(e), e);
        got[n] = r.ok;
        expect(text(r.status)).toContain(String(n));
      }
      expect(got).toEqual({ 20: false, 40: false, 60: true, 80: false, 100: false });
    }
    const e80 = makeEnv(DEFAULT, { sesje: 80 });
    expect(text(z3.check(z3.demo.init(e80), e80).status)).toContain('da się mniejszą');
    const e40 = makeEnv(DEFAULT, { sesje: 40 });
    expect(text(z3.check(z3.demo.init(e40), e40).status)).toContain('0,917');
    const e60 = makeEnv(DEFAULT, { sesje: 60 });
    expect(text(z3.check(z3.demo.init(e60), e60).status)).toContain('0,961');
  });
  it('z4: pięć scenariuszy, dwa razy beta', () => {
    const z4 = task('3.15-z4') as MethodTask;
    expect(z4.scenarios.map((s) => s.correct)).toEqual(['beta', 'dwumianowy', 'zero-jedynkowy', 'beta', 'normalny']);
    expect(gradeTask(z4, { s1: 'beta', s2: 'dwumianowy', s3: 'zero-jedynkowy', s4: 'beta', s5: 'normalny' }).correct).toBe(true);
    expect(gradeTask(z4, { s1: 'beta', s2: 'dwumianowy', s3: 'zero-jedynkowy', s4: 'beta', s5: 'beta' }).correct).toBe(false);
  });
});

describe('pułapki', () => {
  const demoOf = (i: number): Demo<unknown> => lesson.traps[i].demo as Demo<unknown>;
  it('pułapka 1: te same szczyty, Taras szerszy; szansa ok. 0,59; przy równej liczbie sesji pół na pół', () => {
    const body = text(lesson.traps[0].body);
    for (const s of ['6,8%', '32,9%', '11,4%', '19,7%', '0,595']) expect(body).toContain(s);
    const read = (n: number, seed = DEFAULT): Record<string, string> => {
      const e = makeEnv(seed, { sesje: n });
      return Object.fromEntries(demoOf(0).readouts!(demoOf(0).init(e), e).map((r) => [r.label.slice(0, 20), r.text]));
    };
    const r20 = read(20), r200 = read(200);
    expect(r20['szansa, że Taras ma ']).toBe('0,595');
    expect(r200['szansa, że Taras ma ']).toBe('0,500');
    for (const seed of [1, 2, 3, 12345]) expect(Math.abs(Number(read(20, seed)['to samo w tym losowa'].replace(',', '.')) - 0.5946)).toBeLessThan(0.025);
  });
  it('pułapka 2: granica 95% i szansa powyżej 5% z Pythona; reguła trzech blisko', () => {
    const body = text(lesson.traps[1].body);
    for (const s of ['9,2%', '0,204', '3 / 30 = 10,0%']) expect(body).toContain(s);
    const read = (n: number): Record<string, string> => {
      const e = makeEnv(DEFAULT, { sesje: n });
      return Object.fromEntries(demoOf(1).readouts!(demoOf(1).init(e), e).map((r) => [r.label.slice(0, 12), r.text]));
    };
    expect(read(30)['95% pola pon']).toBe('9,2%');
    expect(read(100)['95% pola pon']).toBe('2,9%');
    expect(read(300)['95% pola pon']).toBe('1,0%');
    expect(read(10)['szansa, że o']).toBe('0,569');
    expect(read(300)['szansa, że o']).toBe('< 0,001');
  });
});

describe('sceny', () => {
  it('podpisy w kadrze: kroki (3 ziarna i wszystkie położenia suwaków), piaskownica, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (let seen = 0; seen <= 20; seen++) expect(labelProblems(runSteps(lesson, DEFAULT, { seen }, ANSWERS).views[idx('aktualizacja') + 1], AREA.kroki.W, AREA.kroki.H, `seen=${seen}`)).toEqual([]);
    for (const n of [20, 40, 60, 80, 100]) expect(labelProblems(runSteps(lesson, DEFAULT, { sesje: n }, ANSWERS).views[idx('odpowiedz') + 1], AREA.kroki.W, AREA.kroki.H, `n=${n}`)).toEqual([]);
    const sb = lesson.sandbox;
    const variants = [...demoVariants(sb), { label: 'wszystko duże', params: { przyciecia: 200, gladkie: 800, prog: 1, hol: true } }, { label: 'mało', params: { przyciecia: 0, gladkie: 0, prog: 0, maszyna: true } }, { label: 'maszyna z Holu', params: { hol: true, maszyna: true } }];
    for (const v of variants) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), ...v.params });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, v.label), v.label).toEqual([]);
    }
    for (const t of lesson.traps) for (const v of demoVariants(t.demo!)) {
      const env = makeEnv(DEFAULT, v.params);
      expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v.label}`)).toEqual([]);
    }
    for (const t of flattenTasks(lesson.tasks)) {
      const d = (t as { demo?: Demo<unknown> }).demo;
      if (!d) continue;
      for (const v of demoVariants(d)) {
        const env = makeEnv(DEFAULT, v.params);
        expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, `${t.id}/${v.label}`)).toEqual([]);
      }
    }
  });
  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

describe('teksty', () => {
  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(text(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(0);
    }
  });
  it('krok 1 i 2: liczby z maszyny są ze stanu (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const m = runSteps(lesson, seed, {}, ANSWERS).states[1].machine!;
      const fmt = grouped;
      expect(whatAt('maszyna', seed)).toContain(`${fmt(m.keptN)} z ${fmt(100_000)}`);
      expect(whatAt('ksztalt', seed)).toContain(`${fmt(m.keptAbove)} z ${fmt(m.keptN)}`);
      expect(whatAt('maszyna', seed)).toContain(`${fmt(100_000)} / 21 ≈ ${fmt(4762)} światy`);
    }
  });
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    const p = lesson.steps[idx('ksztalt')].predict!;
    texts.push(p.prompt, ...p.hints, p.explanation);
    for (const t of flattenTasks(lesson.tasks)) if (t.kind === 'wybor' || t.kind === 'dobierz-metode') texts.push(...(t.kind === 'wybor' ? t.options.map((o) => o.why) : t.scenarios.map((o) => o.why)));
    for (const x of texts) for (const m of x.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(findTerm('rozkład beta')?.lessons).toContain('3.15');
  });
  it('termin „rozkład beta” nie pada przed krokiem 2 (pytanie, krok 1, predykcja)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const p = lesson.steps[idx('ksztalt')].predict!;
    const before = [resolveText(lesson.question, states[0], env), whatAt('maszyna'), text(resolveText(lesson.steps[0].why, states[1], env)), p.prompt, ...p.hints];
    for (const t of before) expect(text(t)).not.toMatch(/beta/i);
  });
});

it('poprawki recenzji: światy „średnio” z odmianą, nawias we wzorze, szczyt bez „płaskiego startu”, dwumianowy, pułapki', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('maszyna');
  const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(what).toContain(`średnio zostają ${grouped(100000)} / 21 ≈ ${grouped(4762)} światy.`);
  expect(what).not.toContain('zwykle zostaje');
  expect(formulasAt(k, states, env).map(formulaText)).toContain(`${grouped(100000)} / ( 20 + 1 ) = ${grouped(4762)}`);
  const shapeWhat = richToPlain(resolveText(lesson.steps[idx('ksztalt')].what, states[idx('ksztalt') + 1], env));
  expect(shapeWhat).toContain('to ten iloczyn razy liczba możliwych kolejności');
  const peaks = lesson.steps.flatMap((_s, j) => formulasAt(j, states, env)).filter((f) => f.result.label === 'szczyt krzywej');
  expect(peaks.length).toBeGreaterThan(0);
  for (const f of peaks) {
    expect(f.expr.some((t) => typeof t !== 'string' && /płask/.test(t.label))).toBe(false);
    expect(formulaText(f)).toMatch(/^\( \d+ − 1 \) \/ \( \d+ \+ \d+ − 2 \) = /);
  }
  expect((task('3.15-z1') as NumericTask).explanation).toContain('Średnia krzywej (21%) leży nieco bliżej 50% niż odsetek z danych (20%)');
  expect(lesson.traps[0].watch).toContain('dane nie wskazują, która strefa ma wyższy odsetek');
  expect(lesson.traps[1].body).toContain('poniżej 3 podzielonych przez liczbę sesji');
  expect(lesson.sheet.python.map((p) => p.note).join(' ')).toContain('średnio zostaje 1 / (liczba sesji + 1)');
});
