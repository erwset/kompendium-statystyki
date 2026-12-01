import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ALARMS, PREDICT_UNITS, type State } from '../../src/lessons/12.1/lesson';
import { BASE, alarmCount, alarmRate, deffOf, effectiveOf, emptyWorlds, extendWorlds, type Design } from '../../src/lessons/12.1/model';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_UNITS]: 200, [PREDICT_ALARMS]: 90 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const plain = (t: string): string => richToPlain(t);

/** Liczone pętlą z surowego stanu: udziały graczy, różnica, błąd Welcha. */
function playerLevel(s: State): { d: number; se: number; w: [number, number] } {
  const { group, sessions, samples } = s.study.design;
  const shares: number[][] = [[], []];
  for (let i = 0; i < 2 * group; i++) {
    let c = 0;
    for (let j = 0; j < sessions; j++) c += s.study.counts[i * sessions + j];
    shares[i < group ? 0 : 1].push(c / (sessions * samples));
  }
  const m = shares.map((xs) => xs.reduce((a, b) => a + b, 0) / xs.length);
  const v = shares.map((xs, g) => xs.reduce((a, b) => a + (b - m[g]) ** 2, 0) / (xs.length - 1));
  return { d: (m[1] - m[0]) * 100, se: Math.sqrt(v[0] / group + v[1] / group) * 100, w: [m[0] * 100, m[1] * 100] };
}

describe('liczby', () => {
  it('kotwice ze specyfikacji (przeliczone w Pythonie)', () => {
    expect(deffOf(BASE)).toBeCloseTo(680.72, 2);
    expect(effectiveOf(BASE)).toBeCloseTo(734.516, 2);
    expect(effectiveOf({ ...BASE, samples: 10000 })).toBeCloseTo(735.216, 2);
    expect(alarmRate(BASE, 0)).toBeCloseTo(0.9401, 3);
    expect(alarmRate(BASE, 1)).toBeCloseTo(0.2082, 3);
    expect(alarmRate(BASE, 2)).toBeCloseTo(0.05, 3);
    const k = (n: number): Design => ({ ...BASE, sessions: n });
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => Math.round(alarmRate(k(n), 1) * 1000) / 10)).toEqual([5, 9.2, 13.4, 17.3, 20.8, 24, 26.8]);
    expect(alarmRate({ ...BASE, diff: 0.03 }, 2)).toBeCloseTo(0.2167, 3);
    expect(alarmRate({ ...BASE, group: 200, diff: 0.03 }, 2)).toBeCloseTo(0.3821, 3);
    expect(alarmRate({ ...BASE, samples: 2000, diff: 0.03 }, 2)).toBeCloseTo(0.2168, 3);
  });

  it('symulacja światów zgadza się ze wzorem (4 000 światów, 3 błędy standardowe)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const d of [BASE, { ...BASE, iccUser: 0 }, { ...BASE, sessions: 1 }, { ...BASE, group: 20, diff: 0.05 }]) {
      const w = extendWorlds(emptyWorlds(d), 4000, new Rng(77));
      for (const l of [0, 1, 2] as const) {
        const p = alarmRate(d, l), se = Math.sqrt((p * (1 - p)) / 4000);
        expect(Math.abs(alarmCount(w, l) / 4000 - p), `${JSON.stringify(d)} poziom ${l}`).toBeLessThan(3 * se + 0.01);
      }
    }
  });

  it('przeliczenie inną drogą (3 ziarna): udziały, test po graczach, przedział', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('gracze') + 1], r = playerLevel(s);
      const f = formulasAt(idx('gracze'), states, env)[0];
      // różnica z dokładnych udziałów (nie z zaokrąglonych), 2 miejsca
      expect(Math.abs((f.expr[0] as { value: number }).value - r.d)).toBeLessThan(0.005 + 1e-9);
      expect((f.expr[2] as { value: number }).value).toBeCloseTo(r.se, 2);
      const share = formulasAt(idx('pytanie'), states, env)[0].result.value;
      expect(Math.abs(share * 100 - r.w[0])).toBeLessThan(0.005 + 1e-9);
    }
  });

  it('ziarno domyślne: liczby zgodne z Pythonem (różnica 2,24, z 22,9, t 0,88, przedział −2,78…7,26)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const one = plain(resolveText(lesson.steps[idx('pytanie')].what, states[idx('pytanie') + 1], env));
    expect(one).toContain('39,21%');
    expect(one).toContain('41,45%');
    expect(one).toContain('2,24 / 0,098 = 22,9');
    const gr = plain(resolveText(lesson.steps[idx('gracze')].what, states[idx('gracze') + 1], env));
    expect(gr).toContain('2,24 / 2,56 = 0,88');
    const ans = plain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env));
    expect(ans).toContain('= −2,78');
    expect(ans).toContain('= 7,26');
    expect(ans).toContain('ok. 7,3');
    expect(ans).toContain('ok. 2,8');
  });

  it('przebieg domyślny: różnica 1,8–2,6, test po próbkach p < 10⁻⁵⁰, po graczach p 0,25–0,6, symulacja blisko wzoru', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const r = playerLevel(states[idx('gracze') + 1]);
    expect(r.d).toBeGreaterThan(1.8);
    expect(r.d).toBeLessThan(2.6);
    const q = plain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('p < 10⁻⁵⁰');
    expect(q).toContain('„słaby sprzęt wyraźnie unika Areny”');
    const gr = plain(resolveText(lesson.steps[idx('gracze')].what, states[idx('gracze') + 1], env));
    const p = Number(/p = 0,(\d{3})/.exec(gr)![1]) / 1000;
    expect(p).toBeGreaterThan(0.25);
    expect(p).toBeLessThan(0.6);
    const w = states[idx('swiaty') + 1].worlds!;
    expect(alarmCount(w, 0) / 1000).toBeGreaterThan(0.9);
    expect(alarmCount(w, 1) / 1000).toBeGreaterThan(0.17);
    expect(alarmCount(w, 1) / 1000).toBeLessThan(0.25);
    expect(alarmCount(w, 2) / 1000).toBeLessThan(0.08);
    expect(plain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env))).toContain('Nie widać');
  });
});

describe('teksty', () => {
  it('pokazane składniki dają pokazany wynik; wnioski zgodne z danymi (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(plain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(10);
      const s = states[idx('odpowiedz') + 1], f = formulasAt(idx('odpowiedz'), states, env);
      const lo = f[0].result.value, hi = f[1].result.value, ans = plain(resolveText(lesson.steps[idx('odpowiedz')].what, s, env));
      if (lo > 0) expect(ans).toContain('powyżej zera');
      else if (hi < 0) expect(ans).toContain('poniżej zera');
      else expect(ans).toContain('Nie widać');
    }
  });

  it('typowe pomyłki w predykcjach nigdy nie są „blisko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const pu = lesson.steps[idx('hierarchia')].predict as PredictTask, pa = lesson.steps[idx('swiaty')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      for (const g of [1000, 1_000_000]) expect(pu.reveal(g, states[idx('hierarchia') + 1], env).verdict).toBe('daleko');
      expect(pu.reveal(200, states[idx('hierarchia') + 1], env).verdict).toBe('trafione');
      for (const g of [5, 10]) expect(pa.reveal(g, states[idx('swiaty') + 1], env).verdict).toBe('daleko');
      expect(pa.reveal(94, states[idx('swiaty') + 1], env).verdict).toBe('trafione');
    }
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'dobierz-metode') for (const sc of (t as MethodTask).scenarios) texts.push(sc.text, sc.why);
    }
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('zadania', () => {
  it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z2 = task('12.1-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(977.1, 1);
    expect(gradeTask(z2, '977').correct).toBe(true);
    for (const wrong of ['288 000', '1910', '480', '120']) expect(gradeTask(z2, wrong).correct).toBe(false);
    const z1 = task('12.1-z1') as MethodTask;
    expect(Object.fromEntries(z1.scenarios.map((s) => [s.id, s.correct]))).toEqual({ a: 'gracz', b: 'sesja', c: 'dzien', d: 'gracz', e: 'probka' });
    const z4 = task('12.1-z4') as PredictTask, env = makeEnv(DEFAULT, {});
    const st = z4.demo!.init(env);
    expect(z4.reveal(735, st, env).verdict).toBe('trafione');
    expect(z4.reveal(7345, st, env).verdict).toBe('daleko');
    expect(z4.reveal(734.5, st, env).truthText).toBe('735,2');
    // scena jest ukryta do odpowiedzi — dane stoją w treści, bez odsyłania do wykresu
    expect(z4.prompt).toContain('664,9');
    expect(z4.prompt).toContain('727,6');
    expect(z4.prompt).toContain('734,5');
    expect(z4.prompt + z4.hints[0]).not.toMatch(/wykres|krzyw/i);
  });

  it('manipulacja: zalicza tylko 3 sesje na gracza (siatka 1–10 × 3 ziarna)', () => {
    const z3 = task('12.1-z3') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      for (let k = 1; k <= 10; k++) {
        const env = makeEnv(seed, { k });
        expect(z3.check(z3.demo.init(env), env).ok, `k=${k}`).toBe(k === 3);
      }
    }
  });
});

describe('sceny', () => {
  const demoViews = (demo: Demo<unknown>, grid: Array<Record<string, number | string>>, W: number, H: number, where: string): string[] =>
    grid.flatMap((p) => {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(demo.params.map((d) => [d.id, d.default])), ...p });
      return labelProblems(demo.view(demo.init(env), env), W, H, `${where} ${JSON.stringify(p)}`);
    });

  it('podpisy w kadrze: kroki (3 ziarna × 3 widoki), piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const widok of ['ukos', 'gora', 'bok']) {
        runSteps(lesson, seed, { widok }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${widok}/${i}`)).toEqual([]));
      }
    }
    const sb = lesson.sandbox as Demo<unknown>;
    expect(demoViews(sb, [{}, { graczy: 10, sesji: 1, probek: 10, kGracz: 0, kSesja: 0 }, { graczy: 500, sesji: 10, probek: 10000, kGracz: 0.5, kSesja: 0.6, roznica: 10, poziom: 'gracze' }], AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica')).toEqual([]);
    const t = lesson.traps;
    expect(demoViews(t[0].demo!, [{ k: 1 }, { k: 4 }, { k: 7 }], AREA.pulapki.W, AREA.pulapki.H, 'pułapka 1')).toEqual([]);
    expect(demoViews(t[1].demo!, [{ m: 10 }, { m: 1000 }, { m: 10000 }], AREA.pulapki.W, AREA.pulapki.H, 'pułapka 2')).toEqual([]);
    expect(demoViews(t[2].demo!, [{ uklad: 'g100' }, { uklad: 'g200' }, { uklad: 'g100m2000' }], AREA.pulapki.W, AREA.pulapki.H, 'pułapka 3')).toEqual([]);
    const z3 = task('12.1-z3') as ManipulationTask, z4 = task('12.1-z4') as PredictTask;
    expect(demoViews(z3.demo, [{ k: 1 }, { k: 3 }, { k: 10 }], AREA.zadania.W, AREA.zadania.H, 'zadanie 3')).toEqual([]);
    expect(demoViews(z4.demo!, [{}], AREA.zadania.W, AREA.zadania.H, 'zadanie 4')).toEqual([]);
  });

  it('piaskownica: domyślna akcja daje te same światy co krok 5', () => {
    const env = makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])));
    const gen = lesson.sandbox.actions![0].run(lesson.sandbox.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const w = states[idx('swiaty') + 1].worlds!;
    expect((r.value as { worlds: typeof w }).worlds.diff).toEqual(w.diff);
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});
