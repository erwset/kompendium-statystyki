import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, Params, FindErrorTask, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_RATIO, PREDICT_SHAPE, crossOf, lineOf, ratioVerdict, type State } from '../../src/lessons/10.3/lesson';
import { halfVerdict } from '../../src/lessons/10.3/tasks';
import { calm, noiseSim } from '../../src/lessons/10.3/model';
import { W_WAVE } from '../../src/lessons/10.3/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SHAPE]: 'w-p', [PREDICT_RATIO]: 4 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stepText = (id: string, seed = DEFAULT, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

// ───────────── przeliczenie inną drogą ─────────────
/** Odpowiedź na skok liczona pętlą: wygładzamy „zera, potem jedynki”. */
function stepDelay(kind: 'ma' | 'ew', p: number, frac: number): number {
  const xs = [...Array(200).fill(0), ...Array(400).fill(1)];
  let e = 0;
  for (let t = 0; t < xs.length; t++) {
    let v: number;
    if (kind === 'ma') { let s = 0; for (let k = 0; k < p; k++) s += xs[t - k] ?? 0; v = s / p; } else { e = t === 0 ? xs[0] : p * xs[t] + (1 - p) * e; v = e; }
    if (t >= 200 && v >= frac - 1e-12) return t - 200;
  }
  return NaN;
}
it('liczby ze specyfikacji (przeliczone pętlą i w Pythonie)', () => {
  expect([stepDelay('ma', 16, 0.5), stepDelay('ma', 16, 0.9), stepDelay('ew', 2 / 17, 0.5), stepDelay('ew', 2 / 17, 0.9)]).toEqual([7, 14, 5, 18]);
  const t3 = stepText('skok'), t4 = stepText('wykladnicze'), t5 = stepText('kompromis'), t6 = stepText('widac');
  expect(t3).toContain('po 7 minutach'); expect(t3).toContain('90% po 14 minutach'); expect(t3).toContain('= 7,5 minuty');
  expect(t4).toContain('2 / 17 = 0,118'); expect(t4).toContain('= 0,250'); expect(t4).toContain('po 5 minutach'); expect(t4).toContain('po 18 minutach');
  expect(t4).toContain('0,882 / 0,118 = 7,5 minuty');
  expect(t5).toContain('0,5 → 1,5 min'); expect(t5).toContain('0,125 → 31,5 min'); expect(t5).toContain('31,5 / 7,5 = 4,2');
  expect(t6).toContain('20 + 3 × 0,250 = 20,75 ms');
  expect(stepText('odpowiedz')).toContain('wynosi już 0,253');
});
it('odchylenie linii z danych: pętla zgadza się z tekstem kroku 2 (3 ziarna, 3 okna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const okno of [1, 16, 64]) {
    const { states } = runSteps(lesson, seed, { okno }, ANSWERS);
    const raw = states[idx('spokoj') + 1].raw, xs: number[] = [];
    for (let m = 20; m <= 110; m++) { let s = 0; for (let k = 0; k < okno; k++) s += raw[64 + m - k]; xs.push(s / okno); }
    const mu = xs.reduce((a, b) => a + b, 0) / xs.length, sdv = Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / xs.length);
    expect(stepText('spokoj', seed, { okno })).toContain(`odchylenie ${sdv.toFixed(3).replace('.', ',')} ms`);
  }
});
it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
  }
});

// ───────────── przebieg domyślny i zdania zależne od losowania ─────────────
it('przebieg domyślny: rozrzut ok. 0,25, przekroczenia blisko wzorów, bez fałszywych alarmów', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const raw = states[idx('widac') + 1].raw, a = crossOf(raw, 'ma'), b = crossOf(raw, 'ew');
  expect(a.delay).toBeGreaterThanOrEqual(6); expect(a.delay).toBeLessThanOrEqual(9);
  expect(b.delay).toBeGreaterThanOrEqual(4); expect(b.delay).toBeLessThanOrEqual(6);
  expect(b.delay!).toBeLessThan(a.delay!);
  expect(a.falseBefore + b.falseBefore).toBe(0);
  expect(stepText('widac')).toContain('Przed wdrożeniem żadna linia nie wyszła ponad próg.');
  expect(lineOf(raw, 'ma', 16).length).toBe(240);
});
it('teksty kroku 6 zgodne z losowaniem (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const raw = states[idx('widac') + 1].raw, t = stepText('widac', seed);
    for (const k of ['ma', 'ew'] as const) {
      const c = crossOf(raw, k);
      if (c.delay !== null) expect(t).toMatch(new RegExp(`przekracza próg po ${c.delay} minu`));
    }
    expect(t.includes('żadna linia') === (crossOf(raw, 'ma').falseBefore + crossOf(raw, 'ew').falseBefore === 0)).toBe(true);
  }
});

// ───────────── predykcje ─────────────
it('predykcje: typowe pomyłki „daleko”, poprawne trafione', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const p4 = lesson.steps[idx('wykladnicze')].predict as PredictTask, p5 = lesson.steps[idx('kompromis')].predict as PredictTask;
  expect(p4.reveal('w-p', states[idx('wykladnicze') + 1], env).verdict).toBe('trafione');
  for (const w of ['w-w', 'p-p', 't-t', 'p-w']) expect(p4.reveal(w, states[idx('wykladnicze') + 1], env).verdict).toBe('daleko');
  expect(ratioVerdict(4)).toBe('trafione'); expect(ratioVerdict(4.2)).toBe('trafione');
  expect(ratioVerdict(2)).toBe('daleko'); expect(ratioVerdict(2.4)).toBe('daleko'); expect(ratioVerdict(3)).toBe('blisko');
  expect(p5.reveal(2, states[idx('kompromis') + 1], env).verdict).toBe('daleko');
  expect([14, 15].map(halfVerdict)).toEqual(['trafione', 'trafione']);
  expect([30, 1].map(halfVerdict)).toEqual(['daleko', 'daleko']);
  expect([10, 20, 13].map(halfVerdict)).toEqual(['blisko', 'blisko', 'blisko']);
});

// ───────────── zadania ─────────────
describe('zadania', () => {
  it('zadanie 1: siatka wszystkich ustawień — spełniają tylko okna 16, 17, 18', () => {
    const z1 = task('10.3-z1') as ManipulationTask, good: string[] = [];
    for (let okno = 1; okno <= 64; okno++) {
      const env = makeEnv(DEFAULT, { metoda: 'ma', okno, alfa: 0.3 });
      if (z1.check(z1.demo.init(env), env).ok) good.push(`ma${okno}`);
    }
    for (let a = 1; a <= 100; a++) {
      const env = makeEnv(DEFAULT, { metoda: 'ew', okno: 16, alfa: a / 100 });
      if (z1.check(z1.demo.init(env), env).ok) good.push(`ew${a}`);
    }
    expect(good).toEqual(['ma16', 'ma17', 'ma18']);
    const env = makeEnv(DEFAULT, { metoda: 'ew', okno: 16, alfa: 0.11 });
    expect(richToPlain(z1.check(z1.demo.init(env), env).status)).toContain('długi ogon');
    const env12 = makeEnv(DEFAULT, { metoda: 'ew', okno: 16, alfa: 0.12 });
    expect(z1.check(z1.demo.init(env12), env12).ok).toBe(false);
  });
  it('zadanie 2: α = 0,2; pomyłki 1/9 i 1/3 rozpoznane', () => {
    const z2 = task('10.3-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(0.2, 12);
    expect(gradeTask(z2, '0,2').correct).toBe(true); expect(gradeTask(z2, '2/10').correct).toBe(true);
    expect(gradeTask(z2, '0,111').correct).toBe(false); expect(gradeTask(z2, '0,333').correct).toBe(false);
  });
  it('zadanie 4 i 5: klucze', () => {
    const z4 = task('10.3-z4') as MethodTask, z5 = task('10.3-z5') as FindErrorTask;
    expect(Object.fromEntries(z4.scenarios.map((s) => [s.id, s.correct]))).toEqual({ alarm: 'ew', raport: 'ma16', poczatek: 'surowe', zarzad: 'ma60' });
    expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
    expect(z5.segments[0].text).toContain('0,18 ms'); expect(z5.segments[3].text).toContain('α = 0,07');
  });
});

// ───────────── pułapki ─────────────
it('pułapki: liczby z symulacji i wzoru', () => {
  const [t1, t2] = lesson.traps;
  expect(t1.body).toContain('= 0,97');
  const m = /od (\d+,\d+) do (\d+,\d+) ms \(mediana (\d+,\d+)\)/.exec(t1.body)!;
  const [lo, hi, med] = m.slice(1).map((v) => Number(v.replace(',', '.')));
  expect(lo).toBeGreaterThan(0.5); expect(hi).toBeLessThan(1.1); expect(med).toBeGreaterThan(0.72); expect(med).toBeLessThan(0.8);
  const cr = Number(/średnio (\d+,\d) raza/.exec(t1.body)![1].replace(',', '.'));
  expect(cr).toBeGreaterThan(18); expect(cr).toBeLessThan(22);
  expect(t2.body).toContain('pamięć 0 → 0,250 ms'); expect(t2.body).toContain('→ 0,415 ms'); expect(t2.body).toContain('→ 0,784 ms');
  expect(t2.body).toContain('do 295 minut');
});
it('pułapka 2: wzór z pamięcią zgadza się z symulacją (odchylenie linii z wielu przebiegów)', () => {
  const demo = lesson.traps[1].demo as Demo<{ line: number[] }>;
  let ss = 0, n = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const line = demo.init(makeEnv(seed, { pamiec: 0.9, okno: 16 })).line;
    for (const v of line) { ss += (v - 20) ** 2; n++; }
  }
  expect(Math.sqrt(ss / n)).toBeGreaterThan(0.68); expect(Math.sqrt(ss / n)).toBeLessThan(0.9);
});

// ───────────── obraz ─────────────
it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const params of <Params[]>[{}, { okno: 1, spokoj: 0.12, metoda: 'ew' }, { okno: 64, spokoj: 1 }])
    runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const metoda of ['ma', 'ew', 'obie']) for (const skok of [-3, 0, 3]) {
    const env = makeEnv(DEFAULT, { metoda, skok, szum: 3, minuta: 30 });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${metoda}/${skok}`)).toEqual([]);
  }
  for (const t of lesson.traps) for (const p of <Params[]>[{}, { bez_skoku: false, okno: 2, pamiec: 0.95 }, { okno: 64 }]) {
    const env = makeEnv(DEFAULT, p);
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}`)).toEqual([]);
  }
  for (const t of lesson.tasks) {
    const demo = (t as ManipulationTask).demo;
    if (!demo) continue;
    for (const p of <Params[]>[{}, { metoda: 'ma', okno: 64 }, { metoda: 'ew', alfa: 0.01 }]) {
      const env = makeEnv(DEFAULT, p);
      expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
    }
  }
});
it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});
it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...(t as ChoiceTask).options.map((o) => o.why));
    if (t.kind === 'dobierz-metode') texts.push(...(t as MethodTask).scenarios.map((s) => s.why));
    if (t.kind === 'znajdz-blad') texts.push(...(t as FindErrorTask).segments.map((s) => s.why), (t as FindErrorTask).correctReasoning);
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('pułapka „fale z szumu”: mediana rozstępu szumu przekracza 4 odchylenia linii, więc „w ponad połowie” jest prawdą', () => {
  const sim = noiseSim(W_WAVE);
  expect(sim.med).toBeGreaterThan(4 * calm('ma', W_WAVE));
  const body = richToPlain(lesson.traps.find((t) => t.id === 'fale-z-szumu')!.body as string);
  expect(body).toContain('W ponad połowie przebiegów czystego szumu');
  expect(body).not.toContain('to zwykle szum;');
});

it('etykieta odpowiedzi na skok w miejscowniku („po 7 minutach”)', () => {
  const { states, env } = runSteps(lesson, lesson.defaultSeed!, {}, ANSWERS);
  const k = lesson.steps.findIndex((s) => s.id === 'skok');
  const labels = (lesson.steps[k].formulas?.(states[k + 1], env) ?? []).map((f) => (f.result as { label: string }).label);
  expect(labels.some((l) => /część skoku po \d+ minutach?$|część skoku po 1 minucie$/.test(l))).toBe(true);
  expect(labels.every((l) => !/część skoku po \d+ minut$/.test(l))).toBe(true);
});
