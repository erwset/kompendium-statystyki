/**
 * Lekcja 4.1 „Losowość z maszyny, która nie umie losować” — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone własnym przepisem testu (bez model.ts): 42 → 89 → 76 → 03…, punkty,
 *      ziarno 43, okres 100, histogram 10 × 100, różnice sąsiednich ziaren.
 *   3. Wzory kroków przeliczone z surowego stanu; „pokazane składniki dają pokazany wynik” na ziarnach 1–20.
 *   4. Predykcje, zadania (klucze ze specyfikacji), piaskownica, pułapki.
 *   5. Animacje (t = 0 i t = 1), podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, OrderTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/4.1/lesson';
import glossary from '../../src/lessons/4.1/glossary';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// ───────────────────────────── niezależny generator testu ─────────────────────────────

const A = 21;
const C = 7;
const M = 100;
const step = (x: number, a = A, c = C): number => (a * x + c) % M;
function seq(seed: number, n: number, a = A, c = C): number[] {
  const out: number[] = [];
  let x = seed;
  for (let i = 0; i < n; i++) out.push((x = step(x, a, c)));
  return out;
}
function period(seed: number, a = A, c = C): number {
  const seen = new Map<number, number>();
  let x = seed;
  for (let i = 0; ; i++) {
    if (seen.has(x)) return i - seen.get(x)!;
    seen.set(x, i);
    x = step(x, a, c);
  }
}

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const ids = lesson.steps.map((s) => s.id);
const at = (id: string): number => ids.indexOf(id) + 1;
const formulaText = (f: LiveFormula): string =>
  `${f.result.label} = ${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const labelsOf = (spec: SceneSpec): string[] => spec.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((l) => l.text) : []));
const demoEnv = (demo: Demo<unknown>, over: Record<string, unknown> = {}, seed = DEFAULT) => makeEnv(seed, { ...defaultParams(demo.params), ...(over as Record<string, number>) });

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

describe('lekcja 4.1: liczby ze specyfikacji', () => {
  it('ziarno 42: 89, 76, 3, 70, 77, 24, 11, 38, 5, 12, 59, 46; punkty botów 1–10; rachunki 889 i 1 876', () => {
    expect(seq(42, 12)).toEqual([89, 76, 3, 70, 77, 24, 11, 38, 5, 12, 59, 46]);
    expect(seq(42, 10).map((x) => Math.floor(x / 10))).toEqual([8, 7, 0, 7, 7, 2, 1, 3, 0, 1]);
    expect([21 * 42 + 7, 21 * 89 + 7]).toEqual([889, 1876]);
  });

  it('ziarno 43: 10, 17, 64, 51, 78, 45; różnica stanów 1, 21, 41, 61, 81 co 5 kroków przy każdym ziarnie', () => {
    expect(seq(43, 6)).toEqual([10, 17, 64, 51, 78, 45]);
    for (const s of [0, 7, 42, 98]) {
      const a = [s, ...seq(s, 10)];
      const b = [s + 1, ...seq(s + 1, 10)];
      expect(a.map((x, k) => (((b[k] - x) % M) + M) % M)).toEqual([1, 21, 41, 61, 81, 1, 21, 41, 61, 81, 1]);
    }
  });

  it('okres z każdego ziarna 100; w 1 000 liczbach każdy punkt dokładnie 100 razy; 13 i 5 z ziarna 42 — okres 20', () => {
    for (let s = 0; s < M; s += 7) expect(period(s)).toBe(100);
    for (const s of [0, 42, 99]) {
      const counts = new Array(10).fill(0);
      for (const x of seq(s, 1000)) counts[Math.floor(x / 10)] += 1;
      expect(counts).toEqual(new Array(10).fill(100));
    }
    expect(period(42, 13, 5)).toBe(20);
  });
});

// ───────────────────────────── kroki ─────────────────────────────

describe('lekcja 4.1: kroki przeliczone z surowego stanu', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: wzory kroków 2–7 i teksty z liczbami`, { timeout: LESSON_TEST_TIMEOUT }, () => {
      const { states, env } = runSteps(lesson, seed, { ziarno: 43 });
      const f = (id: string): LiveFormula[] => lesson.steps[at(id) - 1].formulas!(states[at(id)], env);
      expect(f('przepis').map((x) => x.result.value)).toEqual([889, 89]);
      expect(f('wyjscie').map((x) => x.result.value)).toEqual([8, 0.89]);
      expect(f('nastepny').map((x) => x.result.value)).toEqual([1876, 76]);
      const replay = (states[at('ziarno')] as State).replaySeed!;
      expect(replay).toBe(43);
      expect(f('ziarno').map((x) => x.result.value)).toEqual([21 * replay + 7, step(replay)]);
      expect(f('wyglad')[0].result.value).toBeCloseTo(0.1, 12);
      expect(f('okres').map((x) => x.result.value)).toEqual([10, 100]);
      const what5 = richToPlain(resolveText(lesson.steps[at('ziarno') - 1].what, states[at('ziarno')], env));
      expect(what5).toContain(seq(43, 3).map((x) => String(x).padStart(2, '0')).join(', '));
      const fresh = (states[at('odpowiedz')] as State).freshSeed!;
      expect(fresh).not.toBe(42);
      expect(richToPlain(resolveText(lesson.steps[at('odpowiedz') - 1].what, states[at('odpowiedz')], env))).toContain(`nowym ziarnem ${fresh} `);
    });
  }

  it('suwak ziarna w kroku 5: przy 42 druga taśma identyczna (pomarańczowa), przy innym — inna od pierwszego bota', () => {
    for (const z of [0, 41, 42, 43, 99]) {
      const { states, env } = runSteps(lesson, DEFAULT, { ziarno: z });
      const spec = lesson.view(states[at('ziarno')], env);
      const blocks = spec.actors.flatMap((a) => (a.kind === 'blocks' && a.id === 'tasma' ? a.items : []));
      const rowB = blocks.filter((b) => String(b.key).startsWith('b-'));
      expect(rowB.length).toBe(10);
      expect(rowB.every((b) => b.color === (z === 42 ? 'orangeSoft' : 'blueSoft'))).toBe(true);
      const labels = labelsOf(spec);
      seq(z, 10).forEach((x) => expect(labels).toContain(String(x).padStart(2, '0')));
    }
  });

  it('pokazane składniki dają pokazany wynik: wszystkie teksty i wzory, ziarna 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env, views } = runSteps(lesson, seed, { ziarno: seed % M });
      lesson.steps.forEach((s, k) => {
        const st = states[k + 1];
        const where = `ziarno ${seed}, krok ${s.id}`;
        found += expectArithmetic(richToPlain(resolveText(s.what, st, env)), `${where}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(s.why, st, env)), `${where}: po co`);
        for (const f of s.formulas?.(st, env) ?? []) {
          found += expectArithmetic(formulaText(f), where);
          if (f.note) found += expectArithmetic(richToPlain(f.note), `${where}: uwaga`);
        }
      });
      views.forEach((v, i) => labelsOf(v).forEach((t) => (found += expectArithmetic(t, `ziarno ${seed}, obraz ${i}`))));
    }
    expect(found).toBeGreaterThan(100);
  });
});

// ───────────────────────────── predykcje ─────────────────────────────

describe('lekcja 4.1: predykcje w krokach', () => {
  const { states, env } = runSteps(lesson, DEFAULT);
  it('krok 4: 76 trafione, 1 876 blisko (bez obcięcia), 89 i 0 daleko; prompt bez wyniku', () => {
    const p = lesson.steps[at('nastepny') - 1].predict!;
    const st = states[at('nastepny')];
    expect(gradePredict(p, 76, st, env).verdictKind).toBe('trafione');
    expect(gradePredict(p, 1876, st, env).verdictKind).toBe('blisko');
    for (const v of [89, 0, 77]) expect(gradePredict(p, v, st, env).verdictKind).toBe('daleko');
    expect(richToPlain(p.prompt)).not.toMatch(/\b76\b/);
    expect(richToPlain(p.hints[0])).not.toMatch(/\b76\b/);
  });

  it('krok 7: „najwyżej 100” trafione, „nieskończenie wiele” nie', () => {
    const p = lesson.steps[at('okres') - 1].predict!;
    const st = states[at('okres')];
    expect(gradePredict(p, 'sto', st, env).verdictKind).toBe('trafione');
    for (const o of ['tysiac', 'nieskonczenie', 'nie-wiadomo']) expect(gradePredict(p, o, st, env).verdictKind).not.toBe('trafione');
  });
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 4.1: zadania', () => {
  const task = (id: string) => lesson.tasks.find((t) => t.id === id)!;

  it('pięć zadań w rodzajach ze specyfikacji, każde z trzema podpowiedziami', () => {
    expect(lesson.tasks.map((t) => t.kind)).toEqual(['liczbowe', 'predykcja', 'wybor', 'znajdz-blad', 'kolejnosc']);
    for (const t of lesson.tasks) expect(t.hints.length).toBe(3);
  });

  it('zadanie 1: 17 → 26 → 43 → 64; pomyłki 43, 564, 26 rozpoznane bez zdradzania wyniku', () => {
    const t = task('4.1-z1') as NumericTask;
    expect(seq(17, 3, 13, 5)).toEqual([26, 43, 64]);
    expect(t.answer).toBe(64);
    expect(t.tolerance).toBe(0);
    const mistakes = t.mistakes!.map((m) => m.value);
    expect(mistakes).toEqual(expect.arrayContaining([43, 564, 26]));
    for (const m of t.mistakes!) expect(richToPlain(m.message)).not.toMatch(/\b64\b/);
    expect(gradeTask(t, '64').correct).toBe(true);
    expect(gradeTask(t, '564').correct).toBe(false);
    expect(richToPlain(t.hints[0])).not.toMatch(/\b64\b/);
  });

  it('zadanie 2: prawda 100 kroków; 100 trafione, 90–110 blisko, 10 daleko', () => {
    const t = task('4.1-z2') as PredictTask;
    const env = demoEnv(t.demo!);
    const st = t.demo!.init(env);
    expect(gradePredict(t, 100, st, env).verdictKind).toBe('trafione');
    for (const v of [90, 95, 110]) expect(gradePredict(t, v, st, env).verdictKind).toBe('blisko');
    for (const v of [10, 1, 89, 111, 1000]) expect(gradePredict(t, v, st, env).verdictKind).toBe('daleko');
  });

  it('zadanie 3: prawdziwe a, b, d; każda błędna opcja „Kusi, bo… Ale…”', () => {
    const t = task('4.1-z3') as ChoiceTask;
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a', 'b', 'd']);
    for (const o of t.options.filter((x) => !x.correct)) expect(richToPlain(o.why)).toMatch(/^Kusi, bo .+ Ale /);
  });

  it('zadanie 4: błędne fragmenty 1 i 2; zadanie 5: kolejność ze specyfikacji', () => {
    const t4 = task('4.1-z4') as FindErrorTask;
    expect(t4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's2']);
    const t5 = task('4.1-z5') as OrderTask;
    expect(t5.items.map((i) => i.id)).toEqual(['stan', 'rachunek', 'obciecie', 'zapis', 'dziesiatki', 'punkt']);
  });
});

// ───────────────────────────── piaskownica i pułapki ─────────────────────────────

describe('lekcja 4.1: piaskownica', () => {
  const demo = lesson.sandbox as Demo<unknown>;
  it('okres i bieżący stan z własnego przepisu na siatce ustawień; akcja dokłada 100 kroków', () => {
    for (const [z, a, c, n] of [[42, 21, 7, 20], [42, 13, 5, 50], [0, 1, 0, 1], [99, 99, 99, 200], [17, 10, 3, 37], [5, 50, 0, 9]]) {
      const env = demoEnv(demo, { ziarno: z, a, c, kroki: n });
      const s = demo.init(env);
      const r = demo.readouts!(s, env);
      const states = seq(z, n, a, c);
      expect(r.find((x) => x.label === 'bieżący stan')!.value).toBe(states[n - 1]);
      expect(r.find((x) => x.label.startsWith('okres'))!.text).toMatch(new RegExp(`^${period(z, a, c)} `));
      const f = demo.formulas!(s, env);
      expect(f[1].result.value).toBe(states[n - 1]);
      expect(f[2].result.value).toBeCloseTo(new Set(states).size / M, 12);
    }
    const env = demoEnv(demo);
    const run = demo.actions![0].run(demo.init(env), env);
    let r = run.next();
    while (!r.done) r = run.next();
    expect(demo.readouts!(r.value, env).find((x) => x.label === 'kroki')!.value).toBe(120);
  });
});

describe('lekcja 4.1: pułapki', () => {
  const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;

  it('trzy pułapki z kuszącą myślą w cudzysłowie, pokazem i odnośnikiem', () => {
    expect(lesson.traps.map((t) => t.id)).toEqual(['zegar', 'sasiednie', 'przewidywalny']);
    for (const t of lesson.traps) {
      expect(t.claim).toMatch(/^„.+”$/);
      expect(t.demo && t.fix && t.watch).toBeTruthy();
    }
  });

  it('zegar: sekunda startu → jedno ziarno i jedna taśma dla 8 botów; licznik → 8 różnych (wiele ziaren)', () => {
    const demo = trap('zegar').demo! as Demo<{ seeds: number[]; starts: number[] }>;
    for (const seed of [1, 2, 3, 12345]) {
      const sec = demo.init(demoEnv(demo, { tryb: 'sekunda' }, seed));
      expect(new Set(sec.starts.map(Math.floor)).size).toBe(1);
      expect(sec.starts[sec.starts.length - 1] - sec.starts[0]).toBeLessThanOrEqual(0.4);
      expect(new Set(sec.seeds.map((s) => seq(s, 8).join())).size).toBe(1);
      const cnt = demo.init(demoEnv(demo, { tryb: 'licznik' }, seed));
      expect(new Set(cnt.seeds.map((s) => seq(s, 8).join())).size).toBe(8);
    }
  });

  it('sąsiednie: rząd różnic 1, 21, 41, 61, 81 przy każdym ziarnie; wzór „bot 2 = bot 1 + różnica” się zgadza', () => {
    const demo = trap('sasiednie').demo! as Demo<{ diff: number[] }>;
    for (const z of [0, 42, 77, 98]) {
      const env = demoEnv(demo, { ziarno: z });
      const s = demo.init(env);
      expect(s.diff.slice(0, 6)).toEqual([1, 21, 41, 61, 81, 1]);
      const f = demo.formulas!(s, env)[0];
      expect(f.result.value).toBe(seq(z + 1, 3)[2]);
      expect(f.result.value).toBe(((f.expr[1] as { value: number }).value + (f.expr[3] as { value: number }).value) % M);
    }
  });

  it('przewidywanie: po akcji 5 z 5 zgodnych z taśmą gry (100%)', () => {
    const demo = trap('przewidywalny').demo! as Demo<unknown>;
    const env = demoEnv(demo);
    const run = demo.actions![0].run(demo.init(env), env);
    let r = run.next();
    while (!r.done) r = run.next();
    expect(demo.readouts!(r.value, env).find((x) => x.label === 'zgodność z grą')!.value).toBe(1);
    expect(labelsOf(demo.view(r.value, env))).toEqual(expect.arrayContaining(seq(89, 5).map((x) => String(x).padStart(2, '0'))));
  });
});

// ───────────────────────────── scena, animacje, słownik ─────────────────────────────

describe('lekcja 4.1: scena i animacje', () => {
  it('animacje: t = 0 to obraz sprzed kroku, t = 1 — po kroku; klatka szybka', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((s, k) => {
      if (!s.animate) return;
      expect(s.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(s.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) s.animate.frame(states[k], states[k + 1], t, env);
      expect((performance.now() - t0) / 5, `krok ${s.id}`).toBeLessThan(20);
    });
  });

  it('podpisy bez nachodzenia i w kadrze: kroki, klatki animacji, piaskownica, pułapki, zadanie 2', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const z of [42, 43, 0]) {
      const { states, env, views } = runSteps(lesson, DEFAULT, { ziarno: z });
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `pozycja ${i}`)));
      lesson.steps.forEach((s, k) => {
        if (!s.animate) return;
        for (const t of [0.1, 0.3, 0.5, 0.7, 0.85, 0.97]) problems.push(...labelProblems(s.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${s.id}, t = ${t}`));
      });
    }
    const sb = lesson.sandbox as Demo<unknown>;
    for (const over of [{}, { kroki: 1 }, { kroki: 200 }, { a: 13, c: 5 }, { a: 10, c: 0, ziarno: 7 }]) {
      const env = demoEnv(sb, over);
      problems.push(...labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(over)}`));
    }
    for (const t of lesson.traps) {
      const demo = t.demo as Demo<unknown>;
      for (const over of [{}, { tryb: 'licznik' }, { ziarno: 0 }, { ziarno: 98 }]) {
        const env = demoEnv(demo, over);
        let s = demo.init(env);
        problems.push(...labelProblems(demo.view(s, env), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${t.id}`));
        if (demo.actions) {
          const run = demo.actions[0].run(s, env);
          let r = run.next();
          while (!r.done) r = run.next();
          s = r.value;
          problems.push(...labelProblems(demo.view(s, env), AREA.pulapki.W, AREA.pulapki.H, `pułapka ${t.id} po akcji`));
        }
      }
    }
    const z2 = (lesson.tasks[1] as PredictTask).demo!;
    problems.push(...labelProblems(z2.view(z2.init(demoEnv(z2)), demoEnv(z2)), AREA.zadania.W, AREA.zadania.H, 'zadanie 2'));
    expect([...new Set(problems)]).toEqual([]);
  });
});

describe('lekcja 4.1: słownik i przebieg domyślny', () => {
  it('odnośniki [[…]] w krokach trafiają w słownik; hasła lekcji istnieją po scaleniu', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts = lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]);
    for (const t of [...texts, ...lesson.traps.map((x) => x.body)]) {
      for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    }
    for (const e of glossary) expect(findTerm(e.id)?.lessons).toContain('4.1');
  });

  it('nowe ziarno w kroku 8: nigdy 42, zależy od ziarna kompendium; przy domyślnym nie jest sąsiadem 42', () => {
    const fresh = (seed: number): number => (runSteps(lesson, seed).states[at('odpowiedz')] as State).freshSeed!;
    const values = Array.from({ length: 30 }, (_, i) => fresh(i + 1));
    expect(values).not.toContain(42);
    expect(new Set(values).size).toBeGreaterThan(15);
    expect(new Set(SEEDS.map(fresh)).size).toBe(SEEDS.length);
    expect(Math.abs(fresh(DEFAULT) - 42)).toBeGreaterThan(1);
  });
});

describe('4.1 — poprawki po recenzji', () => {
  it('pułapka 2 mówi, jak liczyć ujemną różnicę, liczbami z danych (10 − 89 + 100 = 21)', () => {
    const body = lesson.traps.find((t) => t.id === 'sasiednie')!.body;
    expect(body).toContain('dodajemy 100 (w kroku 1: 10 − 89 + 100 = 21)');
  });

  it('fix.text pułapek nie powtarza „— lekcja”', () => {
    for (const t of lesson.traps) expect(t.fix!.text).not.toMatch(/— lekcja/);
  });

  it('hasło „okres” to długość powtarzanego kawałka, nie liczba losowań do powtórki', () => {
    expect(glossary.find((e) => e.id === 'okres')!.definition).toBe('Długość kawałka ciągu, który generator powtarza bez końca.');
  });
});
