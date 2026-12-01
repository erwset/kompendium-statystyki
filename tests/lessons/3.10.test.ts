import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_MODE, PREDICT_REST, type State } from '../../src/lessons/3.10/lesson';
import { traps } from '../../src/lessons/3.10/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_MODE]: 'zero', [PREDICT_REST]: 'tyle' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

/** Przerwy liczone niezależnie od model.ts: −ln(1 − u) × średnia. */
const gapsFrom = (u: Float64Array, mean: number): number[] => Array.from(u, (x) => -Math.log(1 - x) * mean);

describe('rachunki inną drogą', () => {
  it('średnie dalsze czekanie po 60 s i średnia z doby (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const g = gapsFrom(states[idx('pamiec') + 1].u, 30);
      let n = 0;
      let ex = 0;
      for (const x of g) if (x > 60) { n++; ex += x - 60; }
      const f = formulasAt(idx('pamiec'), states, env)[0];
      expect(f.result.value).toBeCloseTo(Math.round(ex) / n, 9);
      const total = g.reduce((a, b) => a + b, 0);
      const fr = formulasAt(idx('rozrzut'), states, env)[3];
      expect(fr.result.value).toBeCloseTo(Math.round(total) / g.length, 9);
    }
  });
  it('stałe rachunków: 0,135; 0,0183; 52,7; 20,8 s', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const doba = formulasAt(idx('doba'), states, env);
    expect(doba[1].result.text).toBe('0,135');
    expect(doba[2].result.text).toBe('0,717');
    const alarm = formulasAt(idx('alarm'), states, env);
    expect(alarm[0].result.text).toBe('0,0183');
    expect(alarm[1].result.text).toBe('52,7');
    expect(formulasAt(idx('rozrzut'), states, env)[2].result.text).toBe('20,8');
  });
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

it('typowe pomyłki predykcji są „daleko” (ziarna 1–20)', () => {
  const pm = lesson.steps[idx('doba')].predict as PredictTask;
  const pr = lesson.steps[idx('pamiec')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(pm.reveal('ok30', states[idx('doba') + 1], env).verdict).toBe('daleko');
    expect(pm.reveal('zero', states[idx('doba') + 1], env).verdict).toBe('trafione');
    expect(pr.reveal('mniej', states[idx('pamiec') + 1], env).verdict).toBe('daleko');
    expect(pr.reveal('tyle', states[idx('pamiec') + 1], env).verdict).toBe('trafione');
  }
});

it('przebieg domyślny: kryteria ziarna', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const g = gapsFrom(states[idx('doba') + 1].u, 30);
  let t = 0;
  const ten: number[] = [];
  for (const x of g) { t += x; if (t > 600) break; ten.push(x); }
  expect(ten.length).toBeGreaterThanOrEqual(17);
  expect(ten.length).toBeLessThanOrEqual(23);
  const bins = new Array(18).fill(0);
  for (const x of ten) if (x < 180) bins[Math.floor(x / 10)]++;
  expect(bins[0]).toBe(Math.max(...bins));
  const over = g.filter((x) => x > 120).length;
  expect(over).toBeGreaterThanOrEqual(46);
  expect(over).toBeLessThanOrEqual(60);
  const m = g.reduce((a, b) => a + b, 0) / g.length;
  expect(m).toBeGreaterThan(29);
  expect(m).toBeLessThan(31);
  const rest = formulasAt(idx('pamiec'), states, env)[0].result.value;
  expect(rest).toBeGreaterThan(28.5);
  expect(rest).toBeLessThan(31.5);
});

it('brak pamięci na danych: reszta po 60 s ma średnią w 3 błędach standardowych od 30 s (ziarna 1–12)', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('pamiec') + 1];
    const m = gapsFrom(s.u, 30).filter((x) => x > 60).length;
    const v = formulasAt(idx('pamiec'), states, env)[0].result.value;
    expect(Math.abs(v - 30)).toBeLessThan((3 * 30) / Math.sqrt(m) + 0.5);
  }
});

it('suwak tempa w kroku 2: średnia przerwa = 60 / tempo', () => {
  for (const tempo of [0.2, 0.7, 2, 10]) {
    const { states, env } = runSteps(lesson, DEFAULT, { tempo }, ANSWERS);
    const f = formulasAt(idx('doba'), states, env)[0];
    expect(f.result.value).toBeCloseTo(Math.round((60 / tempo) * 10) / 10, 9);
  }
});

describe('zadania', () => {
  it('z1: 0,393; pomyłki 0,5 i 0,607 odrzucone', () => {
    const z1 = task('3.10-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(0.3935, 4);
    expect(gradeTask(z1, '0,393').correct).toBe(true);
    expect(gradeTask(z1, '39%').correct).toBe(true);
    expect(gradeTask(z1, '0,5').correct).toBe(false);
    expect(gradeTask(z1, '0,607').correct).toBe(false);
  });
  it('z2: prawda 63%, „50%” daleko, 58–68 trafione', () => {
    const z2 = task('3.10-z2') as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const env = makeEnv(seed, {});
      const st = z2.demo!.init(env);
      expect(z2.reveal(50, st, env).verdict).toBe('daleko');
      expect(z2.reveal(63, st, env).verdict).toBe('trafione');
      expect(z2.reveal(58, st, env).verdict).toBe('trafione');
      expect(z2.reveal(68, st, env).verdict).toBe('trafione');
    }
  });
  it('z3: warunek prawdziwy dokładnie przy ±0,3 s od średniej z danych (siatka × 3 ziarna)', () => {
    const z3 = task('3.10-z3') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      for (let k = 20; k <= 200; k++) {
        const v = k / 10;
        const env = makeEnv(seed, { srednia: v });
        const st = z3.demo.init(env) as { g: Float64Array; mean: number };
        const dm = Array.from(st.g).reduce((a, b) => a + b, 0) / st.g.length;
        expect(z3.check(st, env).ok, `${seed}/${v}`).toBe(Math.abs(v - dm) <= 0.3 + 1e-9);
      }
    }
  });
  it('z5: poprawne zdanie o 7 ciszach na dobę', () => {
    const z5 = task('3.10-z5') as FindErrorTask;
    expect(z5.segments.find((s) => s.id === 'doba')!.text).toContain('ok. 7 razy');
    expect(2880 * Math.exp(-6)).toBeCloseTo(7.14, 2);
  });
});

it('pułapka 2: szansa końca ładowania 0,13 → 0,55, zostaje 1,2 s', () => {
  const body = richToPlain(traps[1].body);
  expect(body).toContain('z 13% na starcie do 55%');
  expect(body).toContain('ok. 1,2 s');
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345])
    for (const log of [false, true])
      runSteps(lesson, seed, { log }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${log}/${i}`)).toEqual([]));
  for (const tempo of [0.2, 2, 10])
    for (const czekanie of [0, 300])
      for (const prog of [10, 600]) {
        const env = makeEnv(DEFAULT, { tempo, czekanie, prog, log: tempo === 2 });
        expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${tempo}/${czekanie}/${prog}`)).toEqual([]);
      }
  const demos: Array<[Demo<unknown>, Record<string, unknown>[]]> = [
    [traps[0].demo as Demo<unknown>, [{ prog: 30 }, { prog: 120 }, { prog: 600 }]],
    [traps[1].demo as Demo<unknown>, [{ ladowanie: false }, { ladowanie: true }]],
  ];
  for (const [d, ps] of demos)
    for (const p of ps) {
      const env = makeEnv(DEFAULT, p as Record<string, number | boolean>);
      expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, JSON.stringify(p))).toEqual([]);
    }
  const z2 = (task('3.10-z2') as PredictTask).demo!;
  const e2 = makeEnv(DEFAULT, {});
  expect(labelProblems(z2.view(z2.init(e2), e2), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
  const z3 = (task('3.10-z3') as ManipulationTask).demo;
  for (const srednia of [2, 8, 20]) {
    const e3 = makeEnv(DEFAULT, { srednia });
    expect(labelProblems(z3.view(z3.init(e3), e3), AREA.zadania.W, AREA.zadania.H, `z3/${srednia}`)).toEqual([]);
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    step.animate.frame(states[k], states[k + 1], 0.5, env);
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
  for (const t of traps) texts.push(t.claim, t.body);
  const pr = lesson.steps[idx('pamiec')].predict as PredictTask;
  for (const a of ['nic', 'mniej', 'tyle', 'wiecej']) texts.push(pr.reveal(a, states[idx('pamiec') + 1], env).comment);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

describe('3.10 — poprawki po recenzji', () => {
  it('krok „dlaczego”: etykieta „szansa 10 s ciszy” bez „=”, rachunek e^ w uwadze', () => {
    const run = runSteps(lesson, DEFAULT);
    const k = lesson.steps.findIndex((s) => s.id === 'dlaczego') + 1;
    const f = lesson.steps[k - 1].formulas!(run.states[k], run.env)[0];
    for (const t of f.expr) if (typeof t !== 'string') expect(t.label).not.toContain('=');
    expect(richToPlain(f.note ?? '')).toBe('szansa 10 s ciszy = e^(−10 / 30) = 0,717');
  });
  it('pułapka 1 i piaskownica: szansa z 5 miejscami, wzór i odczyt „wzór” z tej samej szansy', () => {
    const d = traps[0].demo!;
    for (const prog of [30, 60, 120, 300]) {
      const env = makeEnv(DEFAULT, { prog });
      const s = d.init(env);
      const f = d.formulas!(s, env)[1];
      expect(f.result.text).toBe(d.readouts!(s, env)[0].text);
    }
    const env30 = makeEnv(DEFAULT, { prog: 30 });
    expect(d.formulas!(d.init(env30), env30)[1].expr.some((t) => typeof t !== 'string' && t.text === '0,36788')).toBe(true);
    const sb = lesson.sandbox;
    for (const p of [{}, { prog: 10 }, { tempo: 0.2, prog: 120 }, { tempo: 0.2, prog: 10 }] as Params[]) {
      const env = makeEnv(DEFAULT, p);
      const s = sb.init(env);
      const fs = sb.formulas!(s, env);
      const rd = sb.readouts!(s, env).find((r) => r.label.includes('— wzór') && r.label.startsWith('fałszywe alarmy'))!;
      expect(fs[fs.length - 1].result.text, JSON.stringify(p)).toBe(rd.text);
    }
    expect(richToPlain(traps[0].body)).toContain('× 0,01832 =');
  });
  it('pułapka 2: odczyt „wzór: 30 s” i rozrzut w podpisie (przerwy); etykiety bez „najbliższych 1 s”', () => {
    const d = traps[1].demo!;
    const env = makeEnv(DEFAULT, {});
    const s = d.init(env);
    const r = d.readouts!(s, env);
    expect(r.find((x) => x.label === 'średnio zostaje po 60 s — wzór')?.text).toBe('30 s');
    expect(r[0].label).toBe('szansa końca w ciągu następnych 10 s — na starcie (wzór)');
    expect(String(d.view(s, env).caption)).toMatch(/Z \d+ przerw średnia reszty skacze o ok\. 1,\d s w każdą stronę \(tu \d+,\d s\); ze wzoru dokładnie 30 s/);
    const envL = makeEnv(DEFAULT, { ladowanie: true });
    const rl = d.readouts!(d.init(envL), envL);
    expect(rl[0].label).toBe('szansa końca w ciągu następnej sekundy — na starcie (wzór)');
    expect(rl[1].label).toBe('szansa końca w ciągu następnej sekundy — po 3 s czekania (wzór)');
    expect(rl.some((x) => x.label.endsWith('— wzór') && x.label.startsWith('średnio zostaje'))).toBe(false);
    expect(richToPlain(traps[1].body)).toContain('przy sesjach szansa końca z czasem maleje');
    expect(richToPlain(traps[1].body)).not.toContain('Odwrotnie');
  });
  it('zadanie 3: podpowiedź 3 bez „sumy przerw”, z rachunkiem pierwszego koszyka', () => {
    const z3 = lesson.tasks.find((t) => t.id === '3.10-z3') as ManipulationTask;
    expect(richToPlain(z3.hints[2])).toContain('przy średniej 8 s to 1 − 0,779 = 0,221, czyli ok. 177 z 800');
    expect(richToPlain(lesson.sandbox.intro ?? '')).toContain('Nowa doba — inne losowanie niż w krokach.');
    expect(richToPlain(traps[0].demo!.intro ?? '')).toContain('Nowa doba — inne losowanie niż w krokach.');
  });
});
