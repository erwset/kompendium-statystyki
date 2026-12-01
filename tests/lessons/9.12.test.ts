import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtFixed, parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_SPAN, type State } from '../../src/lessons/9.12/lesson';
import { EDGE_OFFLINE, SPAN_OFFLINE, SPANS, SPLINE_OFFLINE, STREAM_DATA, WIGGLE_OFFLINE, drawTunnel, humpZone, loessCurve, splineCurve, truthAt } from '../../src/lessons/9.12/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, expectValidScene, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SPAN]: 'splaszczy' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const trap = (n: number) => lesson.traps[n].demo!;
const num = (text: string): number => parseNumber(text.replace(/\s*ms$/, ''))!;

// ───────────── własne obliczenia (bez importu z model.ts) ─────────────

/** Lokalna regresja przy x0: k najbliższych próbek, wagi trójkubiczne, ważona prosta (równania normalne); stopień 0 — średnia ważona. */
function local(x: readonly number[], y: readonly number[], x0: number, span: number, degree: 0 | 1 = 1): { value: number; k: number; w: number[]; meanY: number; sumW: number; sumWY: number } {
  const k = Math.floor(span * x.length + 1e-5);
  const near = x.map((_, i) => i).sort((a, b) => Math.abs(x[a] - x0) - Math.abs(x[b] - x0)).slice(0, k);
  const h = Math.max(...near.map((i) => Math.abs(x[i] - x0)));
  const w = near.map((i) => (1 - (Math.abs(x[i] - x0) / h) ** 3) ** 3);
  let s0 = 0, s1 = 0, s2 = 0, t0 = 0, t1 = 0;
  near.forEach((i, j) => { const u = x[i] - x0; s0 += w[j]; s1 += w[j] * u; s2 += w[j] * u * u; t0 += w[j] * y[i]; t1 += w[j] * u * y[i]; });
  const value = degree === 0 ? t0 / s0 : (t0 * s2 - t1 * s1) / (s0 * s2 - s1 * s1);
  return { value, k, w, meanY: t0 / s0, sumW: s0, sumWY: t0 };
}
const mseOf = (x: readonly number[], y: readonly number[], span: number): number => {
  let s = 0;
  for (let g = 0; g <= 200; g++) s += (local(x, y, g, span).value - truthAt(g)) ** 2;
  return s / 201;
};
function olsAt(x: readonly number[], y: readonly number[], at: number): number {
  const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  return my + (sxy / sxx) * (at - mx);
}
const labelText = (v: SceneSpec, key: string): string | undefined => v.actors.flatMap((a) => (a.kind === 'labels' ? a.items : [])).find((l) => l.key === key)?.text;

it('przeliczenie inną drogą (3 ziarna): okno, średnia ważona i wartość krzywej przy 130 m', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('punkt'), { x, y } = states[k + 1].data, ref = local(x, y, 130, 0.15), fs = formulasAt(k, states, env);
    expect(fs[0].result.value).toBe(ref.k);
    expect(ref.k).toBe(36);
    expect(fs[4].result.value).toBeCloseTo(ref.meanY, 1);
    expect(fs[3].result.value).toBeCloseTo((1 - 0.5 ** 3) ** 3, 2);
    expect(num(labelText(views[k + 1], 'punkt')!)).toBeCloseTo(ref.value, 1);
    expect(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env))).toContain(`${fmtFixed(ref.value, 1)} ms`.replace('.', ','));
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20 oraz skrajne suwaki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const check = (seed: number, params: Record<string, number | string | boolean>): void => {
    const { states, env } = runSteps(lesson, seed, params, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
  };
  for (let seed = 1; seed <= 20; seed++) check(seed, {});
  for (const szerokosc of [0.05, 0.35, 0.9]) for (const wezly of [0, 1, 6, 9]) check(DEFAULT, { szerokosc, wezly, metoda: wezly % 2 ? 'lokalna' : 'sklejana' });
});

it('predykcja kroku 3: szerokie okno spłaszcza garb, typowa pomyłka nigdy nie jest trafiona (ziarna 1–20)', () => {
  const p = lesson.steps[idx('szerokosc')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('szerokosc') + 1], { x, y } = st.data;
    const base = local(x, y, 130, 0.15).value, wide = local(x, y, 130, 0.9).value, line = olsAt(x, y, 130);
    expect(base - wide, `ziarno ${seed}`).toBeGreaterThan(2.5);
    expect(Math.abs(wide - line), `ziarno ${seed}: blisko prostej z kroku 1`).toBeLessThan(1.2);
    expect(p.reveal('splaszczy', st, env).verdict).toBe('trafione');
    for (const wrong of ['zostanie', 'urosnie', 'przesunie']) expect(p.reveal(wrong, st, env).verdict).toBe('daleko');
  }
});

it('klucze odpowiedzi: waga próbki, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('9.12-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.669921875, 9);
  for (const ok of ['0,67', '0,670', '0,66']) expect(gradeTask(z2, ok).correct, ok).toBe(true);
  for (const bad of ['0,5', '0,875', '0,125', '0,42']) expect(gradeTask(z2, bad).correct, bad).toBe(false);
  expect(z2.mistakes!.map((m) => m.value)).toEqual([0.5, 0.875, 0.125]);
});

it('zadanie 1: warunek zgodny z własnym rachunkiem na wszystkich 18 położeniach suwaka (4 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const z1 = task('9.12-z1') as ManipulationTask;
  for (const seed of [DEFAULT, 2, 3, 12345]) {
    const env0 = makeEnv(seed, { szerokosc: 0.15 }), state = z1.demo.init(env0), { x, y } = state.data as { x: number[]; y: number[] };
    const mses = SPANS.map((s) => mseOf(x, y, s)), min = Math.min(...mses), best = SPANS[mses.indexOf(min)];
    expect(mses.some((m) => m <= min * 1.15)).toBe(true);
    SPANS.forEach((s, i) => {
      const r = z1.check(state, makeEnv(seed, { szerokosc: s }));
      expect(r.ok, `ziarno ${seed}, szerokość ${s}`).toBe(mses[i] <= min * 1.15);
      const text = richToPlain(r.status);
      if (r.ok) expect(text).toContain('Trafione');
      else expect(text).toContain(s < best ? 'zygzakuje' : 'rozmywa');
    });
  }
  const env = makeEnv(DEFAULT, {}), start = z1.demo.init(env), mses = SPANS.map((s) => { const { x, y } = start.data as { x: number[]; y: number[] }; return mseOf(x, y, s); });
  const best = SPANS[mses.indexOf(Math.min(...mses))];
  expect([0.15, 0.2]).toContain(best);                       // przebieg domyślny
  expect(z1.check(start, env).ok).toBe(false);               // start suwaka (0,50) nie zalicza zadania
  expect(z1.samples.correct.szerokosc).toBe(best);
});

it('zadanie 3: 7 → 9 węzłów prawie nie zmienia krzywej przy 130 m (ziarna 1–20)', () => {
  const z3 = task('9.12-z3') as PredictTask;
  let small = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {}), st = z3.demo!.init(env), d = st as { data: { x: number[]; y: number[] } };
    const change = splineCurve(d.data, 9).grid[130] - splineCurve(d.data, 7).grid[130];
    if (Math.abs(change) < 0.5) small++;
    const r = z3.reveal('prawie-bez-zmian', st, env);
    expect(r.verdict).toBe('trafione');
    expect(r.comment.startsWith(Math.abs(change) < 0.5 ? 'Tak:' : 'Przy takich próbkach')).toBe(true);
    for (const wrong of ['spadnie', 'wzrosnie', 'prosta']) expect(z3.reveal(wrong, st, env).verdict).toBe('daleko');
  }
  expect(small).toBeGreaterThanOrEqual(19);
  expect(z3.prompt.startsWith('Nowe próbki z Tunelu.')).toBe(true);
  // odpowiedź nie pada w krokach: lekcja pokazuje tylko 3 i 7 węzłów
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const steps = lesson.steps.map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env))).join(' ');
  expect(steps).not.toMatch(/9 węzł/);
});

it('liczby z numpy zgadzają się z generatorem (60 ziaren)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const R = 60, acc = { h05: 0, h15: 0, h90: 0, mse15: 0, mse90: 0, k3: 0, k7: 0, e0: 0, e1: 0, wMean: 0, wMax: 0 };
  for (let seed = 1; seed <= R; seed++) {
    const d = drawTunnel(makeEnv(seed, {}).rng(STREAM_DATA));
    const c05 = loessCurve(d, 0.05), c15 = loessCurve(d, 0.15), c90 = loessCurve(d, 0.9);
    acc.h05 += c05[130]; acc.h15 += c15[130]; acc.h90 += c90[130];
    acc.mse15 += c15.reduce((s, v, g) => s + (v - truthAt(g)) ** 2, 0) / 201; acc.mse90 += c90.reduce((s, v, g) => s + (v - truthAt(g)) ** 2, 0) / 201;
    acc.k3 += splineCurve(d, 3).grid[130]; acc.k7 += splineCurve(d, 7).grid[130];
    acc.e0 += loessCurve(d, 0.3, 0)[200]; acc.e1 += loessCurve(d, 0.3, 1)[200];
    let sum = 0, cnt = 0, mx = 0;
    for (let g = 0; g <= 200; g++) if (g < 100 || g > 160) { const dev = Math.abs(c05[g] - truthAt(g)); sum += dev; cnt++; mx = Math.max(mx, dev); }
    acc.wMean += sum / cnt; acc.wMax += mx;
  }
  const row = (span: number) => SPAN_OFFLINE.find((r) => r.span === span)!, knots = (k: number) => SPLINE_OFFLINE.find((r) => r.knots === k)!;
  expect(acc.h05 / R).toBeCloseTo(row(0.05).h130, 0);
  expect(Math.abs(acc.h15 / R - row(0.15).h130)).toBeLessThan(0.2);
  expect(Math.abs(acc.h90 / R - row(0.9).h130)).toBeLessThan(0.2);
  expect(Math.abs(acc.mse15 / R - row(0.15).mse)).toBeLessThan(0.05);
  expect(Math.abs(acc.mse90 / R - row(0.9).mse)).toBeLessThan(0.2);
  expect(Math.abs(acc.k3 / R - knots(3).h130)).toBeLessThan(0.25);
  expect(Math.abs(acc.k7 / R - knots(7).h130)).toBeLessThan(0.25);
  expect(Math.abs(acc.e0 / R - EDGE_OFFLINE.degree0)).toBeLessThan(0.25);
  expect(Math.abs(acc.e1 / R - EDGE_OFFLINE.degree1)).toBeLessThan(0.3);
  expect(Math.abs(acc.wMean / R - WIGGLE_OFFLINE.narrow.mean)).toBeLessThan(0.15);
  expect(Math.abs(acc.wMax / R - WIGGLE_OFFLINE.narrow.max)).toBeLessThan(0.4);
});

it('twierdzenia kroków 1 i 5 prawdziwe na ziarnach 1–20: garb widać w krzywych, w pasie 110–150 m większość próbek nad prostą', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS), { x, y } = states[1].data;
    const line = (m: number): number => olsAt(x, y, m);
    const inside = x.flatMap((m, i) => (m >= 110 && m <= 150 ? [y[i] > line(m)] : [])), outside = x.flatMap((m, i) => (m >= 150 && m <= 200 ? [y[i] > line(m)] : []));
    expect(inside.filter(Boolean).length / inside.length, `ziarno ${seed}`).toBeGreaterThan(0.6);
    expect(outside.filter(Boolean).length / outside.length, `ziarno ${seed}`).toBeLessThan(0.5);
    for (const grid of [loessCurve(states[5].data, 0.15), splineCurve(states[5].data, 7).grid]) {
      const z = humpZone(grid)!;
      expect(z, `ziarno ${seed}`).not.toBeNull();
      expect(z.lo).toBeGreaterThanOrEqual(98); expect(z.lo).toBeLessThanOrEqual(118);
      expect(z.hi).toBeGreaterThanOrEqual(140); expect(z.hi).toBeLessThanOrEqual(165);
      expect(z.peak).toBeGreaterThanOrEqual(120); expect(z.peak).toBeLessThanOrEqual(140);
      expect(z.height).toBeGreaterThan(3.5); expect(z.height).toBeLessThan(8);
    }
  }
});

it('pułapka 1: przy wąskim oknie garb zostaje, a poza nim krzywa mija prawdę (ziarna 1–20)', () => {
  const demo = trap(0);
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {}), r = demo.readouts!(demo.init(env), env);
    expect(r[0].value, `ziarno ${seed}`).toBeGreaterThan(21);
    expect(r[1].value, `ziarno ${seed}`).toBeGreaterThan(1.2);
  }
});

it('pułapka 2: średnia z 200 losowań — lokalna średnia poniżej lokalnej prostej, obie poniżej prawdy; liczby jak z numpy', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const demo = trap(1), env = makeEnv(DEFAULT, {}), start = demo.init(env), action = demo.actions![0];
  const gen = action.run(start, env);
  let step = gen.next(), yields = 0, last = 0;
  while (!step.done) { yields++; const runs = step.value.repeat.runs; expect(runs).toBeGreaterThan(last); last = runs; expect(action.progress!(step.value, env)).toBeGreaterThan(0); step = gen.next(); }
  const final = step.value;
  expect(yields).toBeGreaterThanOrEqual(5);
  expect(final.repeat.runs).toBe(200);
  expect(final.repeat.degree0[200]).toBeLessThan(final.repeat.degree1[200]);
  expect(final.repeat.degree1[200]).toBeLessThan(truthAt(200));
  expect(Math.abs(final.repeat.degree0[200] - EDGE_OFFLINE.degree0)).toBeLessThan(0.15);
  expect(Math.abs(final.repeat.degree1[200] - EDGE_OFFLINE.degree1)).toBeLessThan(0.2);
  expect(truthAt(200)).toBeCloseTo(20, 6);
});

it('przebieg domyślny: kryteria ziarna', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS), d = states[1].data;
  const h = (span: number): number => loessCurve(d, span)[130];
  expect(h(0.15)).toBeGreaterThan(22.2); expect(h(0.15)).toBeLessThan(22.8);
  expect(h(0.9)).toBeGreaterThan(18.2); expect(h(0.9)).toBeLessThan(18.9);
  expect(splineCurve(d, 3).grid[130]).toBeGreaterThan(20.1); expect(splineCurve(d, 3).grid[130]).toBeLessThan(21.1);
  expect(splineCurve(d, 7).grid[130]).toBeGreaterThan(21.9); expect(splineCurve(d, 7).grid[130]).toBeLessThan(22.6);
  expect(env.seed).toBe(DEFAULT);
});

it('piaskownica: domyślne ustawienia dają liczby z kroku 2; skrajne ustawienia bez NaN i z podpisami w kadrze', () => {
  const env = makeEnv(DEFAULT, {}), d = lesson.sandbox.init(env), r = lesson.sandbox.readouts!(d, env);
  const { states, env: lenv } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const m = /wartość tej prostej przy 130 m to (\d+,\d) ms/.exec(richToPlain(resolveText(lesson.steps[idx('punkt')].what, states[idx('punkt') + 1], lenv)));
  expect(r[0].text).toBe(`${m![1]} ms`);
  const base = { metoda: 'obie', szerokosc: 0.05, stopien: '0', wezly: 9, n: 60, szum: 4, garb: 10, prawda: true, prosta: true, okno: true, metr: 0 };
  for (const extra of [{}, { n: 2000, szerokosc: 0.9, stopien: '1', metr: 200 }, { metoda: 'sklejana', wezly: 0 }, { metoda: 'lokalna', szum: 0.5, garb: 0, n: 2000 }]) {
    const e = makeEnv(DEFAULT, { ...base, ...extra }), st = lesson.sandbox.init(e), v = lesson.sandbox.view(st, e);
    expectValidScene(v, JSON.stringify(extra));
    expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(extra))).toEqual([]);
    for (const read of lesson.sandbox.readouts!(st, e)) expect(read.text).not.toMatch(/NaN|undefined|Infinity/);
  }
});

it('podpisy w kadrze: kroki (3 ziarna, przełączniki), pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const variants: Array<Record<string, number | string | boolean>> = [{}, { szerokosc: 0.9, prawda: true, wezly: 9, metoda: 'lokalna' }, { szerokosc: 0.05, wezly: 0, prawda: true }];
    for (const params of variants) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    }
  }
  for (const [n, t] of lesson.traps.entries()) {
    for (const prawda of [false, true]) {
      const env = makeEnv(DEFAULT, { prawda }), st = t.demo!.init(env), v = t.demo!.view(st, env);
      expectValidScene(v, `pułapka ${n}`);
      expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `pułapka ${n}/${prawda}`)).toEqual([]);
    }
  }
  const z1 = task('9.12-z1') as ManipulationTask, z3 = task('9.12-z3') as PredictTask;
  for (const szerokosc of [0.05, 0.5, 0.9]) { const env = makeEnv(DEFAULT, { szerokosc }); expect(labelProblems(z1.demo.view(z1.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z1 ${szerokosc}`)).toEqual([]); }
  for (const answers of [undefined, { '9.12-z3': 'prawie-bez-zmian' }]) { const env = makeEnv(DEFAULT, {}, answers); expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 ${!!answers}`)).toEqual([]); }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
    for (let i = 1; i < 20; i++) expectValidScene(step.animate.frame(states[k], states[k + 1], i / 20, env), `${step.id} t=${i / 20}`);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('teksty zależne od suwaków: węzły (0 i 9), szerokość (0,05 i 0,9)', () => {
  const plain = (params: Record<string, number | string | boolean>, id: string): string => {
    const { states, env } = runSteps(lesson, DEFAULT, params, ANSWERS), k = idx(id);
    return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  };
  expect(plain({ wezly: 0 }, 'sklejana')).toContain('0 węzłów dzieli Tunel na 1 kawałek po 200 m');
  expect(plain({ wezly: 3 }, 'sklejana')).toContain('3 węzły dzielą Tunel na 4 kawałki po 50 m');
  expect(plain({ wezly: 9 }, 'sklejana')).toContain('9 węzłów dzieli Tunel na 10 kawałków po 20 m');
  expect(plain({ wezly: 1 }, 'sklejana')).toContain('1 węzeł dzieli Tunel na 2 kawałki po 100 m');
  expect(plain({ szerokosc: 0.05 }, 'szerokosc')).toContain('0,05 × 240 = 12 próbek');
  expect(plain({ szerokosc: 0.9 }, 'szerokosc')).toContain('0,90 × 240 = 216 próbek');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  const p = lesson.steps[idx('szerokosc')].predict as PredictTask;
  texts.push(p.prompt, p.explanation, ...p.hints);
  for (const t of lesson.tasks) if (t.kind === 'predykcja' || t.kind === 'wybor') texts.push(...('options' in t ? t.options.map((o) => richToPlain(o.why)) : []));
  for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki po recenzji: odmiana, granice okna z jednym miejscem, ściąga', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    for (const id of ['punkt', 'szerokosc']) {
      const k = idx(id); if (k < 0) continue;
      const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
      for (const m of text.matchAll(/od (\S+) do (\S+) m\b/g)) for (const v of [m[1], m[2]]) if (/^\d/.test(v)) expect(v, `${seed}/${id}: ${m[0]}`).toMatch(/^\d+,\d$/);
    }
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const whys = lesson.steps.map((s, k) => richToPlain(resolveText(s.why, states[k + 1], env))).join(' ');
  expect(whys).toContain('o liczbie zakrętów');
  const bodies = lesson.traps.map((t) => `${t.body} ${t.watch ?? ''}`).join(' ');
  expect(bodies).toMatch(/2.000 losowaniach lokalna średnia/);
  expect(bodies).toContain('lokalna średnia o ok. 0,3 ms, lokalna prosta o ok. 0,6 ms');
  expect(bodies).toContain('w najgorszym miejscu każdego losowania średnio o');
  expect(lesson.sheet.sql[0].code).toContain('CAST(FLOOR(metr_od_wejscia / 5) * 5 AS INT64)');
  expect(lesson.sheet.words.map((w) => w.formula).join(' ')).not.toMatch(/\bx\b/);
  // węzły scipy (linspace(0, 200, 9)[1:-1]) = węzły statsmodels (25, 50, …, 175); wydruk sprawdzony w Pythonie
  expect(lesson.sheet.python[0].code).toContain('np.linspace(0, 200, 9)[1:-1]');
  expect(lesson.sheet.python[1].code).toContain('knots=(25, 50, 75, 100, 125, 150, 175)');
  expect(lesson.sheet.python[0].note).toContain('`23.1` i `22.6`');
});
