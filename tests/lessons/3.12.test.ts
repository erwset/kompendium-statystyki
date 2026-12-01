import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, MethodTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_RATIO, PREDICT_SHAPE, type State } from '../../src/lessons/3.12/lesson';
import { Z3_P } from '../../src/lessons/3.12/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_SHAPE]: 'prawo', [PREDICT_RATIO]: 3 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
/** Długości sesji liczone wprost z surowych logarytmów mnożników (bez funkcji lekcji). */
function lengths(w: Float64Array, med = 12, sig = 0.8): number[] {
  const out: number[] = [];
  const sd12 = (0.8 / Math.sqrt(12)) * Math.sqrt(12);
  for (let i = 0; i < w.length / 12; i++) {
    let s = 0;
    for (let j = 0; j < 12; j++) s += w[i * 12 + j];
    out.push(med * Math.exp((sig / sd12) * s));
  }
  return out;
}

it('przeliczenie inną drogą (3 ziarna): sesje ponad godzinę i stosunek średnia / mediana', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('odpowiedz');
    const xs = lengths(states[k + 1].w);
    const c = xs.filter((x) => x > 60).length;
    const f = formulasAt(k, states, env).find((x) => x.result.label.includes('w tym losowaniu'))!;
    expect(f.result.value).toBeCloseTo(c / xs.length, 9);
    const sorted = [...xs].sort((a, b) => a - b);
    const med = (sorted[4999] + sorted[5000]) / 2;
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const r = formulasAt(idx('ogon'), states, env)[0].result.value;
    expect(r).toBeCloseTo(Math.round(10 * mean) / 10 / (Math.round(10 * med) / 10), 2);
  }
});

it('liczby ze wzoru zgodne ze scipy', () => {
  const env = makeEnv(DEFAULT, {});
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('odpowiedz');
  const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(text).toContain('= 2,01.');
  expect(text).toContain('0,0221');
  expect(text).toContain('= 221 z 10');
  expect(text).toContain('= 44,7 min');
  expect(text).toContain('= 82 500 min');
  expect(text).toContain('o 27% za mało');
  const t5 = richToPlain(resolveText(lesson.steps[idx('srednia')].what, states[idx('srednia') + 1], env));
  expect(t5).toContain('12 × 1,377 = 16,5 min');
  expect(t5).toContain('= 3,080');
  expect(lesson.title).toBe('Ile trwa typowa sesja — 12 czy 16,5 minuty?');
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
});

it('krok 4: suwaki na skrajach — rachunek zgodny, bez NaN', () => {
  const k = idx('parametry');
  for (const mediana of [1, 12, 60]) for (const sigma of [0.1, 0.8, 1.5]) {
    const { states, env, views } = runSteps(lesson, DEFAULT, { mediana, sigma }, ANSWERS);
    const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(expectArithmetic(text, `${mediana}/${sigma}`)).toBeGreaterThan(3);
    for (const f of formulasAt(k, states, env)) expectArithmetic(formulaText(f), `${mediana}/${sigma}`);
    expect(text).not.toContain('NaN');
    expect(labelProblems(views[k + 1], AREA.kroki.W, AREA.kroki.H, `${mediana}/${sigma}`)).toEqual([]);
  }
});

it('predykcje: nazwane pomyłki zawsze „daleko”', () => {
  const p = lesson.steps[idx('srednia')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('srednia')];
  for (const g of [1.5, 1.4, 1.6, 2]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
  expect(p.reveal(3.08, st, env).verdict).toBe('trafione');
  const shape = lesson.steps[idx('ogon')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const r = runSteps(lesson, seed, {}, ANSWERS);
    expect(shape.reveal('dzwon', r.states[idx('ogon')], r.env).verdict).toBe('daleko');
  }
  const z3 = task('3.12-z3') as PredictTask;
  const d = z3.demo!;
  const ds = d.init(makeEnv(DEFAULT, {}));
  for (const g of [27, 162, 700]) expect(z3.reveal(g, ds, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
  for (const g of [221, 500]) expect(z3.reveal(g, ds, makeEnv(DEFAULT, {})).verdict).toBe('blisko');
  expect(z3.reveal(372, ds, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
});

it('poprawki recenzji: zadanie 3 z progiem 50 min, wzory kroków 3–4, format predykcji, uzasadnienie „serwer”', () => {
  const z3 = task('3.12-z3') as PredictTask;
  // scipy: lognorm(0,8, scale = 12).sf(50) = 0,03722; dzwon o tej samej średniej i odchyleniu: 162 z 10 000
  expect(Z3_P).toBeCloseTo(0.03722, 4);
  expect(z3.prompt).toContain('dłuższych niż 50 min');
  expect(z3.hints[2]).toContain('ln 4,17 = 1,427, wynik z ≈ 1,78; pole dzwonu na prawo ≈ 0,0372, więc ok. 372 sesje');
  for (const seed of [DEFAULT, 1, 2, 3]) {
    const ds = z3.demo!.init(makeEnv(seed, {}));
    for (const g of [27, 250, 372, 520, 900]) {
      const r = z3.reveal(g, ds, makeEnv(seed, {}));
      // zdanie o losowaniu tylko raz (w truthText), komentarz bez powtórzenia
      expect(`${r.truthText} ${r.comment}`.match(/w tym losowaniu/gi)?.length).toBe(1);
      expect(r.comment).not.toContain('kilka procent');
    }
    // przy każdym z kilku ziaren wynik z danych mieści się w przedziale „trafione”
    expect(z3.reveal(Number(/(\d+) sesj/.exec(z3.reveal(0, ds, makeEnv(seed, {})).truthText.split(';')[1])![1]), ds, makeEnv(seed, {})).verdict).toBe('trafione');
  }
  expect(z3.reveal(50, z3.demo!.init(makeEnv(DEFAULT, {})), makeEnv(DEFAULT, {})).comment).toContain('ok. 162');
  // krok 3: uwagi o 12 ze wzoru płaskiego rozkładu i o pierwiastku z liczby mnożników
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const log = lesson.steps[idx('log')].formulas!(states[idx('log') + 1], env);
  expect(log[0].note).toContain('nie ma związku z liczbą mnożników');
  expect(log[1].note).toContain('lekcja 2.10');
  expect(log[0].expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ')).toContain('szerokość przedziału logarytmów mnożnika');
  // krok 4: „mnożnik e^σ = e do potęgi σ”
  const par = lesson.steps[idx('parametry')].formulas!(states[idx('parametry') + 1], env);
  expect(par[0].result.label).toBe('mnożnik e^σ');
  expect(par[0].expr[0]).toBe('e do potęgi');
  // krok 2: kwartyle ze wzoru nazwane środkową połową
  expect(richToPlain(resolveText(lesson.steps[idx('ogon')].what, states[idx('ogon') + 1], env))).toContain('Środkowa połowa sesji (ze wzoru)');
  // predykcja: odmiana „raz/razy/raza”
  const ratio = lesson.steps.map((s) => s.predict).find((p) => p?.id === PREDICT_RATIO)!;
  const fmt = (ratio.input as { format: (v: number) => string }).format;
  expect([1, 2, 3.08, 30].map(fmt)).toEqual(['1 raz', '2 razy', '3,08 raza', '30 razy']);
  // zadanie 5: serwer — czynniki działają razy, bez „etapy się mnożą”
  const z5 = lesson.tasks.find((t) => t.kind === 'dobierz-metode') as MethodTask | undefined;
  const serwer = z5?.scenarios.find((x) => x.id === 'serwer');
  expect(serwer!.why).toContain('działają razy');
  expect(serwer!.why).not.toContain('etapach mnożą');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('3.12-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(4.4505, 3);
  for (const ok of ['4,4', '4,5', '4,0']) expect(gradeTask(z1, ok).correct).toBe(true);
  for (const bad of ['2,3', '95,6', '0', '5']) expect(gradeTask(z1, bad).correct).toBe(false);
  const z2 = task('3.12-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(20.657, 2);
  expect(gradeTask(z2, '20,7 min').correct).toBe(true);
  for (const bad of ['15', '33,4', '28,4']) expect(gradeTask(z2, bad).correct).toBe(false);
});

describe('zadanie 4: dopasowanie', () => {
  it('check prawdziwy na siatce wokół danych (3 ziarna)', () => {
    const z4 = task('3.12-z4') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const env0 = makeEnv(seed, {});
      const v = Array.from(z4.demo.init(env0).v as Float64Array);
      const logs = v.map(Math.log);
      const m = logs.reduce((a, b) => a + b, 0) / logs.length;
      const sdl = Math.sqrt(logs.reduce((a, b) => a + (b - m) ** 2, 0) / logs.length);
      const s = [...v].sort((a, b) => a - b);
      const med = (s[999] + s[1000]) / 2;
      for (const dm of [-0.3, -0.1, 0, 0.1, 0.3]) for (const ds of [-0.05, -0.02, 0, 0.02, 0.05]) {
        const mediana = Math.round((med + dm) / 0.05) * 0.05;
        const sigma = Math.round((sdl + ds) * 100) / 100;
        const env = makeEnv(seed, { mediana, sigma });
        const ok = Math.abs(mediana - med) <= 0.15 + 1e-9 && Math.abs(sigma - sdl) <= 0.03 + 1e-9;
        expect(z4.check(z4.demo.init(env), env).ok, `${seed} ${mediana} ${sigma}`).toBe(ok);
      }
    }
  });
});

it('przebieg domyślny: ziarno spełnia kryteria', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const xs = lengths(states[1].w);
  const c = xs.filter((x) => x > 60).length;
  expect(c).toBeGreaterThanOrEqual(211);
  expect(c).toBeLessThanOrEqual(231);
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  expect(Math.abs(mean - 16.53)).toBeLessThan(0.3);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sbParams: Params[] = [{}, { mediana: 1, sigma: 0.1, mnozniki: 1, prog: 5, log: true, dzwon: true }, { mediana: 60, sigma: 1.5, mnozniki: 12, prog: 120, log: false, dzwon: true }, { mediana: 60, sigma: 1.5, log: true }];
  for (const p of sbParams) {
    const env = makeEnv(DEFAULT, p);
    const sb = lesson.sandbox;
    const st = sb.init(env);
    expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    for (const r of sb.readouts!(st, env)) expect(r.text).not.toContain('NaN');
  }
  for (const t of lesson.traps) for (const sigma of [0.1, 0.8, 1.5]) {
    const env = makeEnv(DEFAULT, { sigma });
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${sigma}`)).toEqual([]);
  }
  for (const t of lesson.tasks) {
    const demo = 'demo' in t ? t.demo : undefined;
    if (!demo) continue;
    for (const log of [false, true]) {
      const env = makeEnv(DEFAULT, { log });
      expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `${t.id} ${log}`)).toEqual([]);
    }
  }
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
