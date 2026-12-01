import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LineSeries, LinesSpec, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_CONE, PREDICT_NAIVE, type State } from '../../src/lessons/4.17/lesson';
import { pointInTriangle } from '../../src/stats/generators';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_NAIVE]: 50, [PREDICT_CONE]: 'ok' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const last = (seed: number): State => runSteps(lesson, seed, {}, ANSWERS).states[lesson.steps.length];
const C30 = Math.cos(Math.PI / 6);
const inCone = (pts: number[][]): number => pts.filter((p) => p[1] >= C30).length;
const near = (pts: number[][], r: number): number => pts.filter((p) => Math.hypot(p[0], p[1], p[2]) < r).length;
const hist = (pts: number[][], axis: number[]): number[] => {
  const h = new Array(10).fill(0);
  for (const p of pts) h[Math.min(9, Math.floor(((p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2] + 1) / 2) * 10))]++;
  return h;
};
/** Trójkąt środkowy liczony inną drogą: współrzędne u, v po odbiciu. */
const midUV = (uv: Array<{ u: number; v: number }>): number =>
  uv.map((q) => (q.u + q.v > 1 ? { u: 1 - q.u, v: 1 - q.v } : q)).filter((q) => q.u < 0.5 && q.v < 0.5 && q.u + q.v > 0.5).length;

it('przeliczenie inną drogą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[lesson.steps.length];
    const val = (step: string, i: number): number => formulasAt(idx(step), states, env)[i].result.value;
    const acc = s.thrown!.pts.filter((_, i) => s.thrown!.inside[i]);
    expect(acc.length).toBe(2000);
    expect(val('odrzucanie', 2)).toBeCloseTo(2000 / s.thrown!.pts.length, 12);
    expect(val('promien', 2)).toBeCloseTo(near(s.naive, 2.5) / 2000, 12);
    expect(val('promien', 3)).toBeCloseTo(near(acc, 2.5) / 2000, 12);
    expect(val('katy', 0)).toBeCloseTo(inCone(s.angles) / 2000, 12);
    expect(val('wysokosc', 2)).toBeCloseTo(inCone(s.sphere) / 2000, 12);
    expect(val('trojkat', 2)).toBeCloseTo(midUV(s.uv) / 2000, 12);
    for (const p of [...s.angles, ...s.sphere, ...s.cube]) expect(Math.hypot(p[0], p[1], p[2])).toBeCloseTo(1, 9);
  }
});

it('stałe rachunku (Python): 6,70%, 16,67%, 2,49 raza, 52,4%, 13,6%, 14,64%', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = lesson.steps.flatMap((_, k) => formulasAt(k, states, env).map(formulaText)).join(' | ').replace(/ /g, ' ');
  for (const t of ['0,134 / 2 = 6,70%', '30 / 180 = 16,67%', '16,67 / 6,70 = 2,49', '523,6 / 1 000 = 52,4%', '8 × 0,0341 / 2 = 13,6%', '0,5 × 0,5 × 0,5 = 12,5%', '2,5 / 5 = 50,0%', '1 / 4 = 25%']) expect(texts).toContain(t);
  expect((task('4.17-z2') as NumericTask).answer).toBeCloseTo(14.6447, 4);
});

it('u, v z odbiciem = pointInTriangle z tego samego strumienia', () => {
  const s = last(DEFAULT);
  const env = makeEnv(DEFAULT, {});
  const src = env.rng(7);
  const tri: Array<[number, number]> = [[-3.5, 2.2], [3.5, 2.6], [0.6, -3]];
  for (let i = 0; i < 50; i++) {
    const p = pointInTriangle(tri[0], tri[1], tri[2], src);
    const q = s.uv[i].u + s.uv[i].v > 1 ? { u: 1 - s.uv[i].u, v: 1 - s.uv[i].v } : s.uv[i];
    expect(tri[0][0] + q.u * (tri[1][0] - tri[0][0]) + q.v * (tri[2][0] - tri[0][0])).toBeCloseTo(p[0], 12);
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
    expect(found).toBeGreaterThan(15);
  }
  for (const t of lesson.tasks) for (const h of t.hints) expectArithmetic(richToPlain(h), `${t.id}, podpowiedź`);
  for (const line of (task('4.17-z2') as NumericTask).solution) expectArithmetic(richToPlain(line), 'z2, rozwiązanie');
});

describe('twierdzenia o chmurach (ziarna 1–20)', () => {
  const sd = (n: number, p: number): number => Math.sqrt(n * p * (1 - p));
  it('odsetki z chmur w granicach 4 typowych rozrzutów od rachunku; histogramy jak w tekstach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = last(seed);
      const acc = s.thrown!.pts.filter((_, i) => s.thrown!.inside[i]);
      const check = (k: number, p: number, what: string): void => expect(Math.abs(k - 2000 * p), `${seed}: ${what}`).toBeLessThan(4 * sd(2000, p));
      check(near(acc, 2.5), 0.125, 'kula');
      check(near(s.naive, 2.5), 0.5, 'R × u');
      check(inCone(s.angles), 1 / 6, 'losowe kąty');
      check(inCone(s.sphere), (1 - C30) / 2, 'wysokość');
      check(midUV(s.uv), 0.25, 'odbicie');
      const corners = s.cube.filter((p) => Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) >= Math.cos(Math.PI / 12) * Math.sqrt(3)).length;
      expect(corners / 2000, `${seed}: narożniki`).toBeGreaterThan(0.2);
      // „histogram płaski” (żaden słupek nie pomarańczowy) i „skrajne słupki wysokie” (oba pomarańczowe)
      const hs = hist(s.sphere, [0, 1, 0]);
      expect(Math.max(...hs), `${seed}: płaski`).toBeLessThanOrEqual(300);
      const ha = hist(s.angles, [0, 1, 0]);
      expect(Math.min(ha[0], ha[9]), `${seed}: skrajne`).toBeGreaterThan(300);
      expect(Math.max(...ha.slice(1, 9)), `${seed}: środkowe`).toBeLessThanOrEqual(300);
    }
  });
  it('trójkąt: wagi przez sumę — ok. połowa w środkowym (scena liczy to samo, co tekst)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const v = formulasAt(idx('trojkat'), states, env)[1].result.value;
      expect(Math.abs(v - 0.5), `${seed}`).toBeLessThan(4 * sd(2000, 0.5) / 2000);
    }
  });
});

it('predykcje: nazwane pomyłki „daleko”, prawda „trafione” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pN = lesson.steps[idx('promien')].predict as PredictTask;
  const pC = lesson.steps[idx('katy')].predict as PredictTask;
  const z3 = task('4.17-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[lesson.steps.length];
    for (const g of [12, 12.5, 13, 20]) expect(pN.reveal(g, s, env).verdict).toBe('daleko');
    expect(pN.reveal(50, s, env).verdict).toBe('trafione');
    expect(pN.reveal(51, s, env).verdict).toBe('trafione');
    expect(pN.reveal(53, s, env).verdict).toBe('blisko');
    expect(pN.reveal(56, s, env).verdict).toBe('daleko');
    expect(pC.reveal('katy', s, env).verdict).toBe('daleko');
    expect(pC.reveal('ok', s, env).verdict).toBe('trafione');
    const d = z3.demo!.init(makeEnv(seed, {}));
    expect(z3.reveal(1.27, d, env).verdict).toBe('daleko');
    expect(z3.reveal(1.91, d, env).verdict).toBe('trafione');
    expect(z3.reveal(2.3, d, env).verdict).toBe('blisko');
    expect(Math.abs(d.thrown / 1000 - 6 / Math.PI)).toBeLessThan(0.2);
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('4.17-z2') as NumericTask;
  expect(gradeTask(z2, '14,64').correct).toBe(true);
  expect(gradeTask(z2, '14,6%').correct).toBe(true);
  for (const w of ['25', '29,29', '12,5', '16,67']) expect(gradeTask(z2, w).correct).toBe(false);
  expect(gradeTask(task('4.17-z4') as FindErrorTask, ['a', 'c', 'd']).correct).toBe(true);
  expect(gradeTask(task('4.17-z4') as FindErrorTask, ['a', 'c']).correct).toBe(false);
});

it('manipulacja: tylko C, werdykt C i patrzenie wzdłuż osi biegunów (siatka ustawień × 3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const z1 = task('4.17-z1') as ManipulationTask;
  const pole = [0.75, 0.5, -Math.sqrt(3) / 4];
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const gen of ['A', 'B', 'C']) for (const werdykt of ['-', 'A', 'B', 'C']) for (let az = 0; az <= 360; az += 15) for (let el = -75; el <= 75; el += 15) {
      const env = makeEnv(seed, { gen, az, el, werdykt });
      const st = z1.demo.init(env);
      const a = (az * Math.PI) / 180;
      const e = (el * Math.PI) / 180;
      const d = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
      const dev = Math.round((Math.acos(Math.min(1, Math.abs(d[0] * pole[0] + d[1] * pole[1] + d[2] * pole[2]))) * 1800) / Math.PI) / 10;
      expect(z1.check(st, env).ok, `${gen} ${werdykt} ${az} ${el}`).toBe(gen === 'C' && werdykt === 'C' && dev <= 15);
    }
    for (const [az, el] of [[120, 30], [300, -30]]) expect(z1.check(z1.demo.init(makeEnv(seed, { gen: 'C', az, el, werdykt: 'C' })), makeEnv(seed, {})).ok).toBe(true);
    expect(z1.check(z1.demo.init(makeEnv(seed, { gen: 'C', az: 30, el: 20, werdykt: 'C' })), makeEnv(seed, {})).ok).toBe(false);
    // status nie zdradza wadliwego generatora: ta sama postać dla A, B, C; odchylenie dopiero przy werdykcie C
    for (const gen of ['A', 'B', 'C']) for (const werdykt of ['-', 'A']) {
      const st = String(z1.check(z1.demo.init(makeEnv(seed, { gen, az: 30, el: 20, werdykt })), makeEnv(seed, {})).status);
      expect(st, `${gen} ${werdykt}`).toMatch(new RegExp(`^oglądasz ${gen}; skrajne słupki histogramu wzdłuż kierunku patrzenia: \\d+,\\d raza tyle, ile przy równych szansach; `));
      expect(st).not.toContain('odchylenie');
    }
    expect(String(z1.check(z1.demo.init(makeEnv(seed, { gen: 'C', az: 30, el: 20, werdykt: 'C' })), makeEnv(seed, {})).status)).toContain('odchylenie od kierunku największego zagęszczenia');
  }
});

it('wzory: etykiety bez „=”, nawiasy w wierszu słownym', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const all = lesson.steps.flatMap((_, k) => formulasAt(k, states, env));
  for (const f of all) for (const t of [f.result, ...f.expr]) if (typeof t !== 'string') expect(t.label, t.label).not.toContain('=');
  const words = all.map((f) => `${f.result.label} = ${f.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ')}`);
  expect(words).toContain('część kierunków w świetliku = (1 − cos 30°) / 2');
  expect(words).toContain('przy narożnikach, gdyby równo = 8 × (1 − cos 15°) / 2');
  expect(words).toContain('grubość czapy świetlika = 1 − wysokość brzegu świetlika (cos 30°)');
  expect(words).toContain('część pola w trójkącie środkowym = pole środkowego / pole całego');
  const trap = lesson.traps[0].demo!, cap = (p: Record<string, boolean>) => { const e = makeEnv(DEFAULT, p); return String(trap.view(trap.init(e), e).caption); };
  expect(cap({ hist: true, katy: false })).toContain('Słupki są równe');
  expect(cap({ hist: true, katy: true })).toContain('Pomarańczowe słupki');
});

it('podpowiedź 2 zadania 1: wzdłuż osi C skrajne słupki pomarańczowe, u A i B żaden (ziarna 1–20)', () => {
  const z1 = task('4.17-z1') as ManipulationTask;
  const orange = (v: SceneSpec): number => (v.actors.find((a) => a.id === 'hist-slupki') as LinesSpec).series.filter((s: LineSeries) => s.color === 'orange').length;
  for (let seed = 1; seed <= 20; seed++) {
    for (const gen of ['A', 'B', 'C']) {
      const env = makeEnv(seed, { gen, az: 120, el: 30, werdykt: '-' });
      expect(orange(z1.demo.view(z1.demo.init(env), env)), `${seed} ${gen}`).toBe(gen === 'C' ? 2 : 0);
    }
  }
});

it('podpisy w kadrze: kroki (3 ziarna i skrajne kamery), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const [az, el] of [[0, -89], [90, 89], [200, 0], [360, 45]]) {
    runSteps(lesson, DEFAULT, { az, el }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${az}/${el}/${i}`)).toEqual([]));
  }
  for (const obiekt of ['kula', 'sfera', 'kolo', 'trojkat']) for (const przepis of ['ok', 'zly', 'szescian', 'odrzucanie']) for (const [n, el] of [[500, -89], [2000, 20], [20000, 89]]) {
    const env = makeEnv(DEFAULT, { obiekt, przepis, n, kat: 90, bok: n === 500, az: 30, el, mysz: false });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${obiekt}/${przepis}/${n}`)).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo!;
    const toggles = demo.params.filter((p) => p.kind === 'toggle').map((p) => p.id);
    for (let mask = 0; mask < 1 << toggles.length; mask++) {
      for (const az of [0, 90, 355]) {
        const ps: Record<string, unknown> = { az };
        toggles.forEach((id, i) => (ps[id] = Boolean(mask & (1 << i))));
        const env = makeEnv(DEFAULT, ps as never);
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${mask}/${az}`)).toEqual([]);
      }
    }
  }
  const z1 = task('4.17-z1') as ManipulationTask;
  for (const [az, el] of [[0, -89], [120, 30], [250, 89]]) {
    const env = makeEnv(DEFAULT, { gen: 'C', az, el, werdykt: '-' });
    expect(labelProblems(z1.demo.view(z1.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z1 ${az}/${el}`)).toEqual([]);
  }
  const z3 = task('4.17-z3') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  expect(findTerm('losowy kierunek')?.lessons).toContain('4.17');
  expect(findTerm('kąt bryłowy')?.lessons).toContain('4.17');
});

it('przebieg domyślny: liczniki blisko rachunku (kryteria wyboru ziarna)', () => {
  const s = last(DEFAULT);
  const acc = s.thrown!.pts.filter((_, i) => s.thrown!.inside[i]);
  expect(Math.abs(near(acc, 2.5) / 2000 - 0.125)).toBeLessThan(0.01);
  expect(Math.abs(near(s.naive, 2.5) / 2000 - 0.5)).toBeLessThan(0.015);
  expect(Math.abs(inCone(s.angles) - 333.3)).toBeLessThan(17);
  expect(Math.abs(inCone(s.sphere) - 134)).toBeLessThan(12);
});
