import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, Params, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_HALF, type State } from '../../src/lessons/7.7/lesson';
import { sandbox, calcOf } from '../../src/lessons/7.7/sandbox';
import { traps } from '../../src/lessons/7.7/traps';
import { beforeAfterTruth } from '../../src/world';
import { experimentFast, planSimulation } from '../../src/lessons/7.7/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_HALF]: 4 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
/** Mnożniki z tablic (scipy: norm.ppf(0,975), norm.ppf(0,8)) — niezależnie od normalQuantile. */
const Z975 = 1.959963984540054, Z80 = 0.8416212335729143;
const TRUTH = beforeAfterTruth({});

it('rachunek planu inną drogą: 1 469 sesji, 7,0 dnia, najmniejszy wykrywalny efekt 2,43 ms', () => {
  const sd = TRUTH.sdBefore, eff = 0.02 * Math.round(TRUTH.meanBefore * 100) / 100;
  expect(sd).toBeCloseTo(3.8791, 4);
  const n = Math.ceil((2 * (Z975 + Z80) ** 2 * sd * sd) / (eff * eff));
  expect(n).toBe(1469);
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const nf = formulasAt(idx('liczebnosc'), states, env);
  expect(Math.ceil(nf[0].result.value)).toBe(n);
  expect(nf[1].result.text).toBe('7,0');
  const mde = formulasAt(idx('odpowiedz'), states, env)[0];
  expect(mde.result.text).toBe('2,43');
  expect(richToPlain(resolveText(lesson.steps[idx('liczebnosc')].what, states[idx('liczebnosc') + 1], env))).toContain(`${fmtInt(1469)} sesji na grupę`);
});

it('symulacja kroku 7 inną drogą: liczba alarmów = liczba miar testowych za ±1,96 (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const sim = states[idx('symulacja') + 1].sim!;
    let hits = 0;
    for (const z of sim.zs) if (Math.abs(z) > Z975) hits++;
    expect(sim.zs.length).toBe(200);
    expect(sim.hits).toBe(hits);
    expect(formulasAt(idx('symulacja'), states, env)[0].result.value).toBeCloseTo(hits / 200, 9);
  }
});

it('przebieg domyślny: odsetek alarmów 74–86% (kotwica specyfikacji)', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const h = states[idx('symulacja') + 1].sim!.hits / 200;
  expect(h).toBeGreaterThanOrEqual(0.74);
  expect(h).toBeLessThanOrEqual(0.86);
});

it('pokazane składniki dają pokazany wynik (ziarna 1–4, suwaki na skrajach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const variants: Params[] = [{}, { efekt: 0.5, n: 20 }, { efekt: 10, n: 5000 }];
  for (let seed = 1; seed <= 4; seed++) {
    for (const params of variants) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(0);
    }
  }
});

it('predykcja „połowa efektu”: 4 trafione, nazwana pomyłka 2 zawsze „daleko”', () => {
  const p = lesson.steps[idx('polowa')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('polowa') + 1];
  expect(p.reveal(4, st, env).verdict).toBe('trafione');
  for (const g of [1.8, 2, 2.2]) expect(p.reveal(g, st, env).verdict).toBe('daleko');
  expect(p.reveal(4, st, env).truthText).toContain(`${fmtInt(5876)} zamiast ${fmtInt(1469)}`);
});

describe('zadania', () => {
  it('z1: 1 469 (reguła 16 też), pomyłki rozpoznane', () => {
    const z = task('7.7-z1') as NumericTask;
    expect(z.answer).toBe(1469);
    for (const ok of ['1469', '1 470', '1497', '1498']) expect(gradeTask(z, ok).correct, ok).toBe(true);
    for (const bad of ['735', '2938', '59']) expect(gradeTask(z, bad).correct, bad).toBe(false);
  });
  it('z2: √(160 / 40) = 2, pomyłka 4 daleko', () => {
    const z = task('7.7-z2') as PredictTask;
    expect(z.reveal(2, null, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
    expect(z.reveal(4, null, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
    expect(z.reveal(2, null, makeEnv(DEFAULT, {})).truthText).toContain('2,43 → 1,22 ms');
  });
  it('z3: najkrótsze są 2 tygodnie (moc 84%, przy 1 tygodniu 56%), check na całej siatce', () => {
    const z = task('7.7-z3') as ManipulationTask;
    const okWeeks: number[] = [];
    for (let w = 1; w <= 6; w++) {
      const env = makeEnv(DEFAULT, { ...defaultParams(z.demo.params), tygodnie: w });
      if (z.check(z.demo.init(env), env).ok) okWeeks.push(w);
      if (w === 1) expect(richToPlain(z.check({}, env).status)).toContain(`${fmtInt(1470)} sesji na grupę, moc 56%`);
      if (w === 2) expect(richToPlain(z.check({}, env).status)).toContain(`${fmtInt(2940)} sesji na grupę, moc 84%`);
    }
    expect(okWeeks).toEqual([2]);
    // moc nigdy 100%: przy 6 tygodniach (8 820 sesji, moc 0,9993) „ponad 99%”
    const env6 = makeEnv(DEFAULT, { ...defaultParams(z.demo.params), tygodnie: 6 });
    expect(richToPlain(z.check({}, env6).status)).toContain(`${fmtInt(8820)} sesji na grupę, moc ponad 99%`);
    expect(z.demo.readouts!({}, env6).find((r) => r.label === 'moc')!.text).toBe('ponad 99%');
  });
  it('z1: podpowiedź 3 — pokazane składniki dają pokazany wynik; wyjaśnienie: 2,8 błędu mieści się w efekcie', () => {
    const z = task('7.7-z1') as NumericTask;
    // 15,68 × 15,0544 / 0,160801 = 1 467,98 → w górę 1 468
    expect(Math.ceil((15.68 * 15.0544) / 0.160801)).toBe(1468);
    expect(z.hints[2]).toContain(`= 15,68 × 15,0544 / 0,160801 ≈ ${fmtInt(1468)} (z dokładniejszymi mnożnikami ${fmtInt(1469)})`);
    expect(z.explanation).toContain('w efekcie muszą zmieścić się 2,8 błędu standardowego różnicy');
  });
  it('z2 i predykcja kroku 5: pole odpowiedzi odmienia krotność', () => {
    const z = task('7.7-z2') as PredictTask;
    const p = lesson.steps.find((s) => s.predict)!.predict!;
    for (const input of [z.input, p.input]) {
      const f = (input as { format: (v: number) => string }).format;
      expect(f(1)).toBe('1 raz');
      expect(f(1.5)).toBe('1,5 raza');
      expect(f(4)).toBe('4 razy');
    }
  });
  it('z5: okna przed i po mają różne dni tygodnia', () => {
    const z = task('7.7-z5') as { segments: Array<{ id: string; text: string }>; hints: string[] };
    const s3 = z.segments.find((s) => s.id === 's3')!.text;
    expect(s3).toContain('przed wdrożeniem od poniedziałku do czwartku, po wdrożeniu od piątku do poniedziałku');
    expect(z.hints[2]).toContain('weekend tylko w grupie „po”');
  });
  it('z4: 4 716 (pełna dokładność 4 722 też), pomyłka 2 499 odrzucona', () => {
    const z = task('7.7-z4') as NumericTask;
    expect(z.answer).toBe(4716);
    for (const ok of ['4716', '4721', '4722']) expect(gradeTask(z, ok).correct, ok).toBe(true);
    expect(gradeTask(z, '2499').correct).toBe(false);
  });
});

it('piaskownica przy ustawieniach domyślnych daje liczby kroków', () => {
  const c = calcOf(makeEnv(DEFAULT, defaultParams(sandbox.params)));
  expect(c.n).toBe(1469);
  expect(c.mde).toBeCloseTo(2.43, 2);
  const props = calcOf(makeEnv(DEFAULT, { ...defaultParams(sandbox.params), tryb: 'odsetek' }));
  expect(props.n).toBe(4722);
});

it('piaskownica: tyle miejsc co w krokach; niemożliwy spadek odsetka nazwany; odczyt próbek opisany', () => {
  const base = defaultParams(sandbox.params);
  const env = makeEnv(DEFAULT, base);
  const st = sandbox.init(env);
  const rs = sandbox.readouts!(st, env);
  const se = rs.find((r) => r.label === 'potrzebny błąd standardowy różnicy')!.text;
  expect(se).toMatch(/^\d+,\d{4} ms$/);
  expect(rs.find((r) => r.label.startsWith('najmniejszy wykrywalny efekt'))!.text).toBe('2,43 ms');
  const pe = makeEnv(DEFAULT, { ...base, tryb: 'odsetek', n: 40 });
  const pr = sandbox.readouts!(sandbox.init(pe), pe).find((r) => r.label.startsWith('najmniejszy wykrywalny efekt'))!.text;
  expect(calcOf(pe).mde).toBeGreaterThanOrEqual(calcOf(pe).p1);
  expect(pr).toContain('więcej niż cały odsetek przed (15%): przy 40 sesjach na grupę żadnego spadku nie da się wykryć');
  const de = makeEnv(DEFAULT, { ...base, schemat: 20 });
  const dr = sandbox.readouts!(sandbox.init(de), de).find((r) => r.label.startsWith('próbek na grupę'))!;
  expect(dr.label).toContain('rozrzut pojedynczych próbek');
});

it('krok 7 bez losowania sesji: model komórek ma średnią i odchylenie prawdy świata; szybki', () => {
  // średnia i wariancja grupy „przed” ze 100 000 sesji modelu komórek ≈ prawda (20,05 ms; 3,879 ms)
  const rng = makeEnv(7, {}).rng(9);
  const n = 100000;
  const e = experimentFast(rng, n, 0);
  expect(Math.abs(e.diff)).toBeLessThan(0.1);
  expect(e.se * Math.sqrt(n / 2)).toBeCloseTo(TRUTH.sdBefore, 1);
  const t0 = performance.now();
  planSimulation(987654, () => makeEnv(987654, {}).rng(1));
  expect(performance.now() - t0).toBeLessThan(300);
});

it('pułapka 2: efektywna liczebność to niezależne próbki, nie sesje; podpis odmieniony', () => {
  const t = traps.find((x) => x.id === 'probki-zamiast-sesji')!;
  expect(t.body).toContain('ok. 124 niezależne próbki');
  expect(t.body).not.toContain('tyle, ile sesji');
  const env2 = makeEnv(DEFAULT, { schemat: 2 }), env404 = makeEnv(DEFAULT, { schemat: 404 });
  expect(t.demo!.view(t.demo!.init(env2), env2).caption).toContain('2 próbki niosą tyle informacji co jedna niezależna próbka');
  expect(t.demo!.view(t.demo!.init(env404), env404).caption).toContain('404 próbki niosą');
  expect(t.demo!.readouts!(t.demo!.init(env2), env2).some((r) => r.label.startsWith('niezależnych próbek'))).toBe(true);
});

it('pułapki: moc po fakcie leży na jednej krzywej; piloty z alarmem zawyżają efekt (3 ziarna)', () => {
  const ph = traps[0].demo! as Demo<{ points: Array<{ p: number; power: number }> }>;
  const pil = traps[2].demo! as Demo<{ pilots: Array<{ diff: number; significant: boolean }> }>;
  for (const seed of [DEFAULT, 2, 12345]) {
    const env = makeEnv(seed, defaultParams(ph.params));
    for (const q of ph.init(env).points) if (Math.abs(q.p - 0.05) < 0.005) expect(q.power).toBeGreaterThan(0.45), expect(q.power).toBeLessThan(0.55);
    const ps = pil.init(makeEnv(seed, defaultParams(pil.params))).pilots, sig = ps.filter((q) => q.significant);
    expect(sig.length / ps.length).toBeLessThan(0.16);
    if (sig.length) expect(sig.reduce((a, q) => a + q.diff, 0) / sig.length).toBeGreaterThan(3 * 0.401);
  }
});

it('podpisy w kadrze: kroki (3 ziarna, suwaki na skrajach), piaskownica, pułapki, zadanie 3', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const params of [{ efekt: 0.5, n: 20 }, { efekt: 10, n: 5000 }]) runSteps(lesson, DEFAULT, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${JSON.stringify(params)}/${i}`)).toEqual([]));
  const base = defaultParams(sandbox.params);
  for (const extra of <Params[]>[{}, { tryb: 'odsetek' }, { odchylenie: 10, efektPct: 0.5 }, { wProcentach: false, efektMs: 2, odchylenie: 1 }, { strony: '1', alfa: '0.01', moc: 95 }, { strony: '1', alfa: '0.1' }, { alfa: '0.1', moc: 50 }]) {
    const env = makeEnv(DEFAULT, { ...base, ...extra });
    expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(extra))).toEqual([]);
  }
  for (const t of traps) {
    const d = t.demo!, p = d.params[0];
    const values = p.kind === 'toggle' ? [false, true] : (p.values ?? []);
    for (const v of values) {
      const env = makeEnv(DEFAULT, { ...defaultParams(d.params), [p.id]: v });
      expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${String(v)}`)).toEqual([]);
    }
  }
  const z3 = task('7.7-z3') as ManipulationTask;
  for (let w = 1; w <= 6; w++) {
    const env = makeEnv(DEFAULT, { tygodnie: w });
    expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3/${w}`)).toEqual([]);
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
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
