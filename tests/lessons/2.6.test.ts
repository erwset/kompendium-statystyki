/**
 * Lekcja 2.6 „Co najmniej raz” — kontrola ogólna (describeLesson) i sprawdzenia szczegółowe:
 * przeliczenie wzorów inną drogą, działania w tekstach na ziarnach 1–20, klucze ze specyfikacji,
 * twierdzenia zależne od losowania, manipulacja na wszystkich ustawieniach, animacje, układ podpisów, słownik.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, ChoiceTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_HALF, type State } from '../../src/lessons/2.6/lesson';
import { Z2_SETTINGS } from '../../src/lessons/2.6/tasks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonEnv, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const none = (p: number, n: number): number => Math.pow(1 - p, n);
const formulaByLabel = (fs: LiveFormula[], label: string): LiveFormula => {
  const f = fs.find((x) => x.result.label === label);
  expect(f, label).toBeDefined();
  return f!;
};
const zeros = (xs: readonly number[]): number => xs.reduce((a, x) => a + (x === 0 ? 1 : 0), 0);

/** Wszystkie teksty kroków (z notatkami wzorów i podpisami sceny) dla danego ziarna. */
function stepTexts(seed: number): string[] {
  const { states, env, views } = runSteps(lesson, seed, {}, { [PREDICT_HALF]: 500 });
  const out: string[] = [resolveText(lesson.question, states[0], env)];
  lesson.steps.forEach((step, k) => {
    const s = states[k + 1];
    out.push(resolveText(step.what, s, env), resolveText(step.why, s, env));
    for (const f of step.formulas?.(s, env) ?? []) if (f.note) out.push(f.note);
    if (step.animate?.lead) out.push(resolveText(step.animate.lead, states[k], env));
  });
  for (const v of views) {
    if (v.caption) out.push(v.caption);
    for (const a of v.actors) if (a.kind === 'labels') for (const l of a.items) out.push(l.text);
  }
  return out;
}

function otherTexts(): string[] {
  const out: string[] = [];
  if (lesson.sandbox.intro) out.push(lesson.sandbox.intro);
  for (const t of lesson.traps) out.push(t.claim, t.body, t.watch ?? '', t.fix?.text ?? '', t.demo?.intro ?? '');
  for (const t of lesson.tasks) {
    out.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) out.push(o.text, o.why);
    if (t.kind === 'znajdz-blad') out.push(t.context ?? '', t.correctReasoning, ...t.segments.flatMap((s) => [s.text, s.why]));
    if (t.kind === 'liczbowe') out.push(...t.solution, ...(t.mistakes ?? []).map((m) => m.message));
  }
  for (const s of lesson.steps) if (s.predict) out.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const w of lesson.sheet.words) out.push(w.formula, w.note ?? '');
  for (const c of [...lesson.sheet.python, ...lesson.sheet.sql]) out.push(c.note ?? '');
  return out.filter((t) => t !== '');
}

// ───────────────────────────── przeliczenie inną drogą ─────────────────────────────

describe('lekcja 2.6: wartości wzorów przeliczone z surowego stanu', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    it(`ziarno ${seed}`, () => {
      const { states, env } = runSteps(lesson, seed);
      const year = states[idx('rok')] as State;
      expect(year.days).toHaveLength(365);
      const fs = lesson.steps[idx('rok') - 1].formulas!(year, env);
      expect(formulaByLabel(fs, 'dni bez błędu w symulacji').result.value).toBe(zeros(year.days));
      expect(formulaByLabel(fs, 'szansa dnia bez błędu').result.value).toBeCloseTo(none(0.001, 5000), 12);
      expect(formulaByLabel(fs, 'dni bez błędu w roku (średnio)').result.value).toBeCloseTo(365 * none(0.001, 5000), 9);
      // „co najmniej raz” w kroku 4 (10 wejść do Tunelu, szansa 0,3)
      const rule = lesson.steps[idx('regula') - 1].formulas!(states[idx('regula')], env);
      expect(rule[1].result.value).toBeCloseTo(1 - none(0.3, 10), 12);
      // krok 6: 693 i 2 995 z przejścia po n
      let n50 = 1;
      while (1 - none(0.001, n50) < 0.5) n50++;
      let n95 = 1;
      while (1 - none(0.001, n95) < 0.95) n95++;
      const inv = resolveText(lesson.steps[idx('odwrocone') - 1].what, states[idx('odwrocone')], env);
      expect(richToPlain(inv)).toContain(`przy ${n50} sesjach`);
      expect(richToPlain(inv)).toContain(`przy 2 995 sesjach`);
      expect(n95).toBe(2995);
    });
  }

  it('losowanie dnia ma rozkład dwumianowy: średnio 5 błędów dziennie, ok. 0,67% dni bez błędu', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const all: number[] = [];
    for (let seed = 1; seed <= 10; seed++) all.push(...(runSteps(lesson, seed).states[idx('rok')] as State).days);
    const mean = all.reduce((a, b) => a + b, 0) / all.length;
    expect(Math.abs(mean - 5)).toBeLessThan(4 * Math.sqrt(5 / all.length));
    const z = zeros(all);
    const exp = all.length * none(0.001, 5000);
    expect(Math.abs(z - exp)).toBeLessThan(4 * Math.sqrt(exp));
  });
});

// ───────────────────────────── działania w tekstach ─────────────────────────────

describe('lekcja 2.6: pokazane składniki dają pokazany wynik', () => {
  it('teksty kroków na ziarnach 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) for (const t of stepTexts(seed)) found += expectArithmetic(richToPlain(t), `ziarno ${seed}`);
    expect(found).toBeGreaterThan(20);
  });
  it('pułapki, zadania, ściąga', () => {
    let found = 0;
    for (const t of otherTexts()) found += expectArithmetic(richToPlain(t), t.slice(0, 50));
    expect(found).toBeGreaterThan(5);
  });
});

// ───────────────────────────── klucze ze specyfikacji ─────────────────────────────

describe('lekcja 2.6: klucze odpowiedzi', () => {
  it('liczby z rachunków bez losowania', () => {
    expect(none(0.001, 5000)).toBeCloseTo(0.00672, 5);
    expect(Math.round(1 / none(0.001, 5000))).toBe(149);
    const texts = stepTexts(DEFAULT).map(richToPlain).join('\n');
    expect(texts).toContain('0,00672');
    expect(texts).toContain('0,99328');
    expect(texts).toContain('raz na 149 dni');
    expect(texts).toContain('0,7 × 0,7 = 0,49');
    expect(texts).toContain('0,3 + 0,3 + 0,3 = 0,9');
    const { states, env } = runSteps(lesson, DEFAULT);
    const two = lesson.steps[idx('dwa') - 1].formulas!(states[idx('dwa')], env);
    expect(two.map((f) => f.result.text)).toEqual(['0,51', '0,51']);
    const three = lesson.steps[idx('trzy') - 1].formulas!(states[idx('trzy')], env);
    expect(three.map((f) => f.result.text)).toEqual(['0,343', '0,657', '0,657']);
  });
  it('zadanie 1: 0,777; pomyłki 1,5 / 0,223 / 0,0005', () => {
    const t = lesson.tasks[0] as NumericTask;
    expect(t.answer).toBeCloseTo(1 - none(1 / 2000, 3000), 12);
    expect(t.answer).toBeCloseTo(0.777, 3);
    const want = [1.5, none(1 / 2000, 3000), 0.0005];
    expect(t.mistakes).toHaveLength(3);
    t.mistakes!.forEach((m, i) => expect(m.value).toBeCloseTo(want[i], 9));
  });
  it('zadanie 2: najmniejsze n co 50 to 3 000 (2 950 daje 0,9477)', () => {
    const t = lesson.tasks[1] as ManipulationTask;
    expect(t.samples.correct.n).toBe(3000);
    expect(1 - none(0.001, 2950)).toBeCloseTo(0.9477, 4);
  });
  it('zadanie 3: ok. 64%', () => {
    const t = lesson.tasks[2] as ChoiceTask;
    const ok = t.options.filter((o) => o.correct);
    expect(ok).toHaveLength(1);
    expect(richToPlain(ok[0].text)).toBe(`około ${Math.round(100 * (1 - 0.95 ** 20))}%`);
  });
  it('zadanie 5: 30 × 0,606 ≈ 18, trafione ±4', () => {
    const t = lesson.tasks[4] as PredictTask;
    expect(t.samples.correct).toBe(Math.round(30 * Math.round(1000 * none(0.001, 500)) / 1000));
    const env = makeEnv(DEFAULT, {});
    const st = t.demo!.init(env);
    expect(t.reveal(15, st, env).verdict).toBe('trafione');
    expect(t.reveal(13, st, env).verdict).toBe('blisko');
    expect(t.reveal(0, st, env).verdict).toBe('daleko');
  });
});

// ───────────────────────────── twierdzenia zależne od losowania ─────────────────────────────

describe('lekcja 2.6: losowanie na wielu ziarnach', () => {
  it('rok: dni bez błędu „zwykle od 0 do 5” — w ok. 96% lat', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let inside = 0;
    const N = 40;
    for (let seed = 1; seed <= N; seed++) if (zeros((runSteps(lesson, seed).states[idx('rok')] as State).days) <= 5) inside++;
    expect(inside / N).toBeGreaterThan(0.85);
  });
  it('pułapka 2: przy paczkach po 10 dni bez błędu mieszczą się w zapowiedzianym zakresie', () => {
    const demo = lesson.traps[1].demo!;
    const text = richToPlain(lesson.traps[1].watch!);
    const m = /zwykle od (\d+) do (\d+) dni/.exec(text)!;
    for (let seed = 1; seed <= 8; seed++) {
      const env = makeEnv(seed, { k: 10 });
      const blue = zeros(demo.init(env).days);
      expect(blue).toBeGreaterThanOrEqual(Number(m[1]) - 5);
      expect(blue).toBeLessThanOrEqual(Number(m[2]) + 5);
    }
  });
  it('przebieg domyślny: rok typowy (1–4 dni bez błędu), miesiąc zadania 5 blisko rachunku', () => {
    const blue = zeros((runSteps(lesson, DEFAULT).states[idx('rok')] as State).days);
    expect(blue).toBeGreaterThanOrEqual(1);
    expect(blue).toBeLessThanOrEqual(4);
    const t = lesson.tasks[4] as PredictTask;
    const env = makeEnv(DEFAULT, {});
    expect(Math.abs(zeros(t.demo!.init(env).days) - 18.18)).toBeLessThanOrEqual(4);
    const k10 = zeros(lesson.traps[1].demo!.init(makeEnv(DEFAULT, { k: 10 })).days) / 365;
    expect(Math.abs(k10 - none(0.001, 500))).toBeLessThan(0.06);
  });
});

// ───────────────────────────── manipulacja ─────────────────────────────

describe('lekcja 2.6: zadanie-manipulacja na wszystkich ustawieniach', () => {
  it('zaliczone wyłącznie przy 3 000 sesji; status zgodny z wartością', () => {
    const t = lesson.tasks[1] as ManipulationTask;
    for (const n of Z2_SETTINGS) {
      const env = makeEnv(DEFAULT, { n });
      const st = t.demo.init(env);
      const r = t.check(st, env);
      expect(r.ok, `n = ${n}`).toBe(n === 3000);
      expect(gradeManipulation(t, st, env).ok).toBe(n === 3000);
      const shown = (1 - none(0.001, n)).toFixed(4).replace('.', ',');
      expect(richToPlain(r.status)).toContain(shown);
    }
  });
});

// ───────────────────────────── animacje ─────────────────────────────

describe('lekcja 2.6: animacje kroków', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; klatka szybka', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      step.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now();
      for (let i = 1; i <= 20; i++) step.animate.frame(states[k], states[k + 1], i / 21, env);
      expect((performance.now() - t0) / 20, step.id).toBeLessThan(8);
    });
  });
});

// ───────────────────────────── układ podpisów ─────────────────────────────

describe('lekcja 2.6: podpisy w kadrze i bez nachodzenia', () => {
  const check = (spec: SceneSpec, area: { W: number; H: number }, where: string) => expect(labelProblems(spec, area.W, area.H, where)).toEqual([]);

  it('kroki (trzy ziarna, wszystkie ustawienia suwaka n)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed).views.forEach((v, k) => check(v, AREA.kroki, `ziarno ${seed}, pozycja ${k}`));
    const nDef = lesson.params.find((p) => p.id === 'n')!;
    for (const n of nDef.values!) {
      const { views } = runSteps(lesson, DEFAULT, { n });
      check(views[idx('krzywa')], AREA.kroki, `krok 5, n = ${n}`);
    }
  });

  it('piaskownica (siatka ustawień, z kalendarzem i bez)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const d = lesson.sandbox;
    for (const p of [0.0001, 0.001, 0.05, 0.5])
      for (const n of [1, 100, 1000, 10000])
        for (const paczki of [false, true]) {
          const env = lessonEnv({ params: d.params }, DEFAULT, { p, n, paczki });
          check(d.view(d.init(env), env), AREA.piaskownica, `piaskownica p=${p} n=${n} paczki=${paczki}`);
        }
    const env = lessonEnv({ params: d.params }, DEFAULT, {});
    const gen = d.actions![0].run(d.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    expect(r.value.days).toHaveLength(365);
    check(d.view(r.value, env), AREA.piaskownica, 'piaskownica po symulacji');
  });

  it('pułapki i zadania przy każdym ustawieniu suwaka', () => {
    for (const t of lesson.traps) {
      const d = t.demo!;
      const vals = d.params[0].values!;
      for (const v of vals) {
        const env = makeEnv(DEFAULT, { [d.params[0].id]: v });
        check(d.view(d.init(env), env), AREA.pulapki, `${t.id}, ${v}`);
      }
    }
    const z2 = lesson.tasks[1] as ManipulationTask;
    for (const n of [50, 500, 1000, 3000, 6000]) {
      const env = makeEnv(DEFAULT, { n });
      check(z2.demo.view(z2.demo.init(env), env), AREA.zadania, `zadanie 2, ${n}`);
    }
    const z5 = lesson.tasks[4] as PredictTask;
    const env = makeEnv(DEFAULT, {});
    check(z5.demo!.view(z5.demo!.init(env), env), AREA.zadania, 'zadanie 5');
  });
});

// ───────────────────────────── słownik i styl ─────────────────────────────

describe('lekcja 2.6: słownik i styl', () => {
  const texts = [...stepTexts(DEFAULT), ...otherTexts()];

  it('każdy odnośnik [[termin]] prowadzi do hasła; terminy lekcji podlinkowane z nazwą angielską', () => {
    const used = new Set<string>();
    for (const t of texts) for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}”`).toBeDefined();
    const all = texts.join('\n');
    for (const [id, en] of [
      ['co najmniej raz', 'at least once'],
      ['przybliżenie rzadkiego zdarzenia', 'rare event approximation'],
    ]) {
      expect(findTerm(id)?.lessons).toContain('2.6');
      expect(all).toContain(`[[${id}]] (${en})`);
    }
  });

  it('bez wykrzykników, wypełniaczy, monet, urn i kostek', () => {
    for (const t of texts) {
      expect(t, t.slice(0, 60)).not.toMatch(/!/);
      expect(t.toLowerCase(), t.slice(0, 60)).not.toMatch(/warto zauważyć|kluczowe jest|należy podkreślić/);
      const words = t.toLowerCase().split(/[^a-ząćęłńóśźż]+/);
      expect(words.filter((w) => /^(monet|kostk)/.test(w) || /^(urn[ayęąo]?|urnie|kość|kości)$/.test(w)), t.slice(0, 60)).toEqual([]);
    }
  });

  it('„powtórzenie” w sensie trial (jak w 2.1); „próba” najwyżej w sensie sample', () => {
    const glossary = (findTerm('co najmniej raz')?.definition ?? '') + ' ' + (findTerm('przybliżenie rzadkiego zdarzenia')?.definition ?? '');
    const sheetTexts = [...lesson.sheet.words.map((w) => w.name), ...(lesson.sheet.symbols ?? []).map((s) => s.words), ...lesson.sheet.english.map((e) => e.pl), ...lesson.sheet.links.map((l) => l.label)];
    for (const t of [...texts, ...sheetTexts, glossary]) {
      const words = t.toLowerCase().split(/[^a-ząćęłńóśźż]+/);
      expect(words.filter((w) => /^(prób|próby|próbach|próbami)$/.test(w)), t.slice(0, 80)).toEqual([]);
      expect(t, t.slice(0, 80)).not.toMatch(/jednej próbie/);
    }
    expect(lesson.sheet.words[0].name).toBe('ani razu w n powtórzeniach');
    expect(lesson.sheet.words[0].formula).toBe('(1 − szansa w jednym powtórzeniu) do potęgi n');
  });

  it('zadanie 4: czwarty fragment to prawdziwy rachunek (około 3 000 sesji dla 95%)', () => {
    const t = lesson.tasks[3];
    if (t.kind !== 'znajdz-blad') throw new Error('zadanie 4 to znajdź błąd');
    const s4 = t.segments.find((s) => s.id === 's4')!;
    expect(s4.isError).toBe(false);
    expect(richToPlain(s4.text).replace(/\s/g, ' ')).toBe('Żeby mieć 95% szansy zobaczyć istniejący błąd, musiałbym przejrzeć około 3 000 sesji.');
    // niezależnie: najmniejsze n z 0,999^n ≤ 0,05
    let n = 1;
    while (0.999 ** n > 0.05) n++;
    expect(n).toBe(2995);
    expect(s4.why.replace(/\s/g, ' ')).toContain('przy 2 995 sesjach');
    expect(t.hints[2]).toContain('czwarty to poprawny rachunek');
  });

  it('piaskownica: przy paczkach dodawanie liczy paczki (500 × 0,001 = 0,5), nie sesje', () => {
    const d = lesson.sandbox;
    const env = makeEnv(DEFAULT, { p: 0.001, n: 5000, paczki: true, k: 10, prosta: true });
    const st = d.init(env);
    const r = d.readouts!(st, env).find((x) => x.tag === 'dodawanie')!;
    expect(r.value).toBeCloseTo(0.5, 12);
    const f = d.formulas!(st, env).find((x) => x.result.tag === 'dodawanie')!;
    expect(f.expr.filter((x) => typeof x !== 'string').map((x) => (x as { text: string }).text)).toEqual(['500', '0,001']);
    expect(f.note).not.toMatch(/większy niż 1/);
    const env1 = makeEnv(DEFAULT, { p: 0.001, n: 5000, paczki: false, k: 10, prosta: true });
    const f1 = d.formulas!(d.init(env1), env1).find((x) => x.result.tag === 'dodawanie')!;
    expect(f1.result.value).toBeCloseTo(5, 12);
    expect(f1.note).toContain('błąd trafił dwie albo więcej sesji');
  });

  it('ściąga bez C#, kod SQL na projekt.stacja.*', () => {
    expect(lesson.sheet.csharp).toBeUndefined();
    for (const c of lesson.sheet.sql) expect(c.code).toMatch(/`projekt\.stacja\.sesje`/);
  });
});
