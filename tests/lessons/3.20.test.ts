import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, OverlaySpec, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_LOG, TITLE, type State } from '../../src/lessons/3.20/lesson';
import { traps } from '../../src/lessons/3.20/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_LOG]: 'mniejsza' };
const N = 1000;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const pl = (x: number, d: number): string => x.toFixed(d).replace('.', ',').replace('-', '−');
/** Ładowania liczone wprost z z-wyników: mediana × e^(σ × z). */
const loads = (z: ArrayLike<number>, med: number, sig: number): number[] => Array.from({ length: z.length }, (_, i) => med * Math.exp(sig * z[i]));
const avg = (xs: number[]): number => { let t = 0; for (const v of xs) t += v; return t / xs.length; };
const tableOf = (v: SceneSpec): Extract<OverlaySpec, { kind: 'table' }> => v.overlays!.find((o) => o.kind === 'table') as Extract<OverlaySpec, { kind: 'table' }>;
const cellsOf = (v: SceneSpec, header: string): string[] => tableOf(v).rows.find((r) => r.header === header)!.cells.map((c) => c.text);

it('tytuł i pytanie: liczby ze specyfikacji', () => {
  expect(TITLE).toBe('Średnia +12%, logarytmy −5% — szybciej czy wolniej?');
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const q = richToPlain(resolveText(lesson.question, states[0], env));
  for (const t of ['5,42 s', '6,07 s', '+12%', '1,609', '1,558', '5%', '52,5%']) expect(q, t).toContain(t);
  const a = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[6], env));
  for (const t of ['+12%', '−5%', '52,5%', '9,65 s', '15,02 s', '+56%']) expect(a, t).toContain(t);
});

it('krok 3: suwak rozrzutu po buildzie — przy rozrzucie sprzed buildu średnia mówi to samo co typowe ładowanie', () => {
  const k = idx('log');
  for (const [sig, same, change] of [[0.4, true, '−5%'], [0.7, false, '+12%'], [1.2, false, '+']] as const) {
    const { states, env } = runSteps(lesson, DEFAULT, { sigmaPo: sig }, ANSWERS);
    const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(text.includes('mówi to samo'), `σ po = ${sig}`).toBe(same);
    expect(text).toContain(`jej zmiana to ${change}`);
    expect(text).toContain('Typowe ładowanie zmieniło się o −5%.');
  }
});

it('przeliczenie inną drogą (3 ziarna): średnia geometryczna i średnia w tabeli reguły', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, views } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('regula') + 1];
    const xs = loads(st.zB, 5, 0.4);
    let ln = 0; for (const v of xs) ln += Math.log(v);
    expect(cellsOf(views[idx('regula') + 1], 'e do potęgi średniej logarytmów')[0], `ziarno ${seed}`).toBe(`${pl(Math.exp(ln / N), 2)} s`);
    expect(cellsOf(views[idx('regula') + 1], 'zwykła średnia w sekundach')[0], `ziarno ${seed}`).toBe(`${pl(avg(xs), 2)} s`);
    // mediana przechodzi przez logarytm: odwrócona mediana logarytmów = mediana w sekundach
    const sorted = [...xs].sort((a, b) => a - b), med = (sorted[N / 2 - 1] + sorted[N / 2]) / 2;
    expect(cellsOf(views[idx('regula') + 1], 'e do potęgi mediany logarytmów')[0]).toBe(`${pl(Math.exp((Math.log(sorted[N / 2 - 1]) + Math.log(sorted[N / 2])) / 2), 2)} s`);
    expect(Math.abs(Math.exp(ln / N) - med)).toBeLessThan(0.5); // średnia geometryczna ≈ mediana (log-normalny)
  }
});

it('rangi: szansa z rang = zliczenie par, średnie rangi liczone wprost (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('rangi') + 1];
    const before = loads(st.zB, 5, 0.4), after = loads(st.zA, 4.75, 0.7);
    let wins = 0;
    for (const a of after) for (const b of before) if (a < b) wins++;
    const pooled = [...before.map((v) => ({ v, g: 0 })), ...after.map((v) => ({ v, g: 1 }))].sort((a, b) => a.v - b.v);
    const sum = [0, 0];
    pooled.forEach((p, i) => { sum[p.g] += i + 1; });
    const [fd, fc] = formulasAt(idx('rangi'), states, env);
    expect(fc.result.value).toBeCloseTo(wins / (N * N), 9);
    expect(fd.result.value).toBeCloseTo((sum[0] - sum[1]) / N, 6);
    expect(fc.result.value).toBeCloseTo(0.5 + fd.result.value / (2 * N), 9);
  }
});

it('pierwiastek: odchylenia ze wzoru i z zliczeń (3 ziarna)', () => {
  const exact = [0.55, 0.51, 0.5]; // scipy: dokładne odchylenie pierwiastka z Poissona o średniej 4 / 16 / 64
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, views } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('pierwiastek');
    const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], makeEnv(seed, {})));
    expect(text).toContain(exact.map((v) => pl(v, 2)).join(' / '));
    states[k + 1].counts.forEach((c, i) => {
      const r = Array.from(c, Math.sqrt), m = avg(r);
      const sd = Math.sqrt(avg(r.map((v) => (v - m) * (v - m))));
      expect(Math.abs(sd - exact[i]), `strefa ${i}, ziarno ${seed}`).toBeLessThan(0.05);
      const labels = views[k + 1].actors.find((a) => a.kind === 'labels' && a.id === 'podpisy-zliczen');
      const hit = labels && labels.kind === 'labels' && labels.items.find((l) => l.key === `s${i}`);
      expect(hit && hit.text).toBe(`± ${pl(sd, 2)}`);
    });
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

it('dane w tym losowaniu zgadzają się z kierunkami z tekstu (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, views } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[6], b = loads(st.zB, 5, 0.4), a = loads(st.zA, 4.75, 0.7);
    expect(avg(a) / avg(b), `średnia, ziarno ${seed}`).toBeGreaterThan(1);                  // łączny czas rośnie
    const p95 = (xs: number[]): number => [...xs].sort((x, y) => x - y)[Math.round(0.95 * (xs.length - 1))];
    expect(p95(a) / p95(b), `p95, ziarno ${seed}`).toBeGreaterThan(1.3);                     // długie ładowania wydłużają się mocno
    const t = cellsOf(views[idx('rangi') + 1], 'szansa, że losowe po jest krótsze od losowego przed')[2];
    const chance = Number(t.replace('%', '').replace(',', '.').replace('−', '-')) / 100;
    expect(chance, `szansa, ziarno ${seed}`).toBeGreaterThan(0.46);                          // „prawie remis” w obu stronach
    expect(chance).toBeLessThan(0.59);
  }
});

it('predykcja: średnia logarytmów jest mniejsza niż logarytm średniej (ziarna 1–20)', () => {
  const p = lesson.steps[idx('regula')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('regula') + 1], xs = loads(st.zB, 5, 0.4);
    let ln = 0; for (const v of xs) ln += Math.log(v);
    expect(ln / N).toBeLessThan(Math.log(avg(xs)));                                          // niezależnie od losowania
    expect(p.reveal('mniejsza', st, env).verdict).toBe('trafione');
    expect(p.reveal('tak', st, env).verdict).toBe('daleko');                                  // typowa pomyłka
    expect(p.reveal('wieksza', st, env).verdict).toBe('daleko');
  }
});

it('zadanie 1: klucz, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('3.20-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo((Math.exp(1.386 - 1.609) - 1) * 100, 6);
  expect(z1.answer).toBeCloseTo(-20, 1);
  for (const ok of ['-20', '−20%', '-20 %', '-19,99', '−20,0']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
  for (const bad of ['-22,3', '−13,9', '20', '25', '-5']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
  for (const m of z1.mistakes!) expect(Math.abs(m.value - z1.answer)).toBeGreaterThan(z1.tolerance + (m.tolerance ?? 0));
});

it('zadanie 2: poprawne są mediana, p95, najmniejsza; średnia i odchylenie nie', () => {
  const z2 = task('3.20-z2') as Extract<Task, { kind: 'wybor' }>;
  expect(z2.options.filter((o) => o.correct).map((o) => o.id).sort()).toEqual(['mediana', 'min', 'p95']);
  // sprawdzenie liczbowe na danych: mediana przechodzi przez logarytm, średnia nie
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const xs = loads(states[1].zB, 5, 0.4), lx = xs.map(Math.log);
  expect(Math.min(...lx)).toBeCloseTo(Math.log(Math.min(...xs)), 12);
  expect(Math.exp(avg(lx))).toBeLessThan(avg(xs));
});

it('zadanie 3 (predykcja na scenie): trafione 0,4–0,6, nazwane pomyłki „daleko” (ziarna)', () => {
  const z3 = task('3.20-z3') as PredictTask;
  const demo = z3.demo as Demo<unknown>;
  for (const seed of [DEFAULT, 2, 12345, 1, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const env = makeEnv(seed, {}), state = demo.init(env);
    expect(z3.reveal(0.5, state, env).verdict, `ziarno ${seed}`).toBe('trafione');
    expect(z3.reveal(Math.sqrt(20), state, env).verdict).toBe('daleko');  // pierwiastek z odchylenia (4,47)
    expect(z3.reveal(20, state, env).verdict).toBe('daleko');             // odchylenie sprzed pierwiastka
    expect(z3.reveal(0.35, state, env).verdict).toBe('blisko');
    expect(z3.reveal(20, state, env).comment).toContain('sprzed pierwiastka');
  }
  // strefa 400 / 20 (krok 4 pokazuje 64 / 8): podpowiedź 3 i scena do 500
  expect(z3.prompt).toContain('średnio 400 przycięciami na sesję ma odchylenie 20');
  expect(z3.hints[2]).toContain('20 / (2 × 20) = 20 / 40 = 0,5');
  const env = makeEnv(DEFAULT, {});
  expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
});

it('zadanie 5 (manipulacja): zalicza tylko najmniejszy rozrzut, przy którym średnia rośnie (0,55)', () => {
  const z5 = task('3.20-z5') as ManipulationTask;
  const demo = z5.demo as Demo<unknown>;
  // średnia po / średnia przed − 1 = 0,95 × e do potęgi ((s² − 0,16) / 2) − 1: 0,50 → −0,6%, 0,55 → +2,0% (Python)
  const meanChange = (sig: number): number => 0.95 * Math.exp((sig * sig - 0.16) / 2) - 1;
  for (const seed of [DEFAULT, 2]) {
    for (let k = 0; k <= 20; k++) {
      const sig = Math.round((0.2 + 0.05 * k) * 100) / 100, env = makeEnv(seed, { sigmaPo: sig });
      const r = z5.check(demo.init(env), env);
      expect(r.ok, `σ po = ${sig}`).toBe(Math.abs(sig - 0.55) < 1e-9);
      if (meanChange(sig) <= 0) expect(r.status).toContain('jeszcze nie rośnie');
      else if (sig > 0.55 + 1e-9) expect(r.status).toContain('Spełnione, ale da się mniejszym rozrzutem.');
    }
  }
  expect(z5.hints[2]).toContain('0,16 + 2 × 0,0513 = 0,263, czyli rozrzut po > 0,51 → najbliższe ustawienie 0,55');
});

it('poprawki recenzji: nawiasy w wykładniku, oś logarytmiczna w sekundach, pułapka 2, pokrewne', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = lesson.steps.findIndex((s) => s.id === 'log');
  const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(what).toContain('e do potęgi (różnica średnich logarytmów) − 1 = e do potęgi (−0,051) − 1 = −5%');
  const fl = (lesson.steps[k].formulas?.(states[k + 1], env) ?? []).map((f) => f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')).join('\n');
  expect(fl).toContain('e do potęgi ( −0,051 ) − 1');
  const kr = lesson.steps.findIndex((s) => s.id === 'regula');
  expect(richToPlain(resolveText(lesson.steps[kr].what, states[kr + 1], env))).toContain('średnia geometryczna przed = e do potęgi (średnia logarytmów przed) = e do potęgi 1,609 = 5,00 s');
  // oś logarytmiczna kroków 1–3: podpisane 2, 5, 10 i 20 s
  for (let i = 1; i <= 3; i++) {
    const axis = views[i].actors.find((a) => a.kind === 'axis' && a.id === 'os-log');
    if (!axis || axis.kind !== 'axis') continue;
    const labels = axis.ticks.map((t) => t.label).filter(Boolean);
    for (const want of ['2', '5', '10', '20']) expect(labels, `krok ${i}`).toContain(want);
  }
  const t2 = traps[1];
  expect(t2.watch).toContain('spada najwyżej o odsetek zawieszonych ładowań');
  expect(t2.watch).not.toContain('spada tylko o');
  const last = lesson.steps[lesson.steps.length - 1];
  expect(String(resolveText(last.why, states[states.length - 1], env))).toContain('porównania na rangach (8.B i 8.C), wielkość efektu (lekcja 7.5) i uśrednianie FPS (lekcja 12.8)');
});

describe('pułapki', () => {
  const t1 = traps[0].demo as Demo<unknown>, t2 = traps[1].demo as Demo<unknown>;
  type T1 = { log: { s: [number, number]; ms: [number, number] }; share: [number, number]; stall: [number, number] };
  it('1: w sekundach poprawa, w milisekundach pogorszenie, odsetek rośnie, przestój skraca się (200 ziaren)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = t1.init(makeEnv(seed, { unit: 's' })) as T1;
      expect(s.log.s[1] < s.log.s[0], `s, ziarno ${seed}`).toBe(true);
      expect(s.log.ms[1] > s.log.ms[0], `ms, ziarno ${seed}`).toBe(true);
      expect(s.share[1]).toBeGreaterThan(s.share[0]);
      expect(s.stall[1]).toBeLessThan(s.stall[0]);
    }
  });
  it('opisy: liczby z całkowania i wzorów (scipy / symulacja 2 mln)', () => {
    for (const t of ['0,25', '0,14', '3,11', '3,52', '50%', '70%', '0,41', '0,17']) expect(traps[0].body, t).toContain(t);
    for (const t of ['0,588', '5,42', '7,33', '35%', '20%']) expect(traps[1].body, t).toContain(t);
    expect(traps[1].claim).toContain('59%');
  });
  it('2: przy 10% zawieszeń 30 s szansa ok. 0,59, a p95 i średnia rosną mocno (ziarna)', () => {
    type S2 = { prep: { stB: { mean: number; p95: number }; stA: { mean: number; p95: number } }; chance: number };
    for (const seed of [DEFAULT, 2, 12345, 1, 3, 4]) {
      const s = t2.init(makeEnv(seed, { hang: 0.1, hangLen: 30 })) as S2;
      expect(s.chance, `ziarno ${seed}`).toBeGreaterThan(0.55);
      expect(s.chance).toBeLessThan(0.62);
      expect(s.prep.stA.mean / s.prep.stB.mean).toBeGreaterThan(1.2);
      expect(s.prep.stA.p95 / s.prep.stB.p95).toBeGreaterThan(2);
    }
  });
});

describe('piaskownica', () => {
  const sb = lesson.sandbox as Demo<{ chance: number; secB: { mean: number; p95: number }; secA: { mean: number; p95: number } }>;
  const sbEnv = (seed: number, over: Record<string, number | string> = {}): ReturnType<typeof makeEnv> => makeEnv(seed, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), ...over });
  it('domyślne ustawienia dają te same dane co kroki', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const env = sbEnv(DEFAULT), s = sb.init(env);
    expect(s.secB.mean).toBeCloseTo(avg(loads(states[1].zB, 5, 0.4)), 9);
    expect(s.secA.mean).toBeCloseTo(avg(loads(states[1].zA, 4.75, 0.7)), 9);
  });
  it('zawieszenia: szansa spada najwyżej o ich odsetek, średnia i p95 rosną (ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345, 1, 3]) {
      const base = sb.init(sbEnv(seed)), h = sb.init(sbEnv(seed, { hang: 0.1, hangLen: 30 }));
      const drop = base.chance - h.chance;
      expect(drop, `ziarno ${seed}`).toBeGreaterThan(0);
      expect(drop).toBeLessThanOrEqual(0.1);
      expect(h.secA.mean / base.secA.mean).toBeGreaterThan(1.3);
      expect(h.secA.p95 / base.secA.p95).toBeGreaterThan(2);
    }
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const mode of ['sek', 'log', 'pierw', 'log1p', 'rangi']) {
    for (const n of [100, 10000]) {
      for (const unit of mode === 'log1p' ? ['s', 'ms'] : ['s']) {
        const env = lessonSb({ n, mode, unit, hang: 0.2, hangLen: 60, medA: 20, sigA: 1.2 });
        expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${mode}/${n}/${unit}`)).toEqual([]);
      }
    }
  }
  const sbEnv2 = lessonSb({ medB: 1, sigB: 0.1, medA: 20, sigA: 0.1, n: 100 });
  expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(sbEnv2), sbEnv2), AREA.piaskownica.W, AREA.piaskownica.H, 'skrajne mediany')).toEqual([]);
  for (const unit of ['s', 'ms']) {
    const env = makeEnv(DEFAULT, { unit });
    expect(labelProblems(t1View(env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 1/${unit}`)).toEqual([]);
  }
  for (const [hang, hangLen] of [[0.1, 30], [0, 0], [0.2, 60], [0, 60], [0.2, 0]]) {
    const env = makeEnv(DEFAULT, { hang, hangLen });
    expect(labelProblems(traps[1].demo!.view(traps[1].demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 2/${hang}/${hangLen}`)).toEqual([]);
  }
  const cases: Array<[string, Array<Record<string, number>>]> = [['3.20-z1', [{}]], ['3.20-z3', [{}]], ['3.20-z5', [{ sigmaPo: 0.2 }, { sigmaPo: 0.4 }, { sigmaPo: 1.2 }]]];
  for (const [id, ps] of cases) {
    for (const p of ps) {
      const env = makeEnv(DEFAULT, p), d = (task(id) as unknown as { demo: Demo<unknown> }).demo;
      expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, `${id}/${JSON.stringify(p)}`)).toEqual([]);
    }
  }
});
const lessonSb = (over: Record<string, number | string>): ReturnType<typeof makeEnv> => makeEnv(DEFAULT, { ...Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])), ...over });
function t1View(env: ReturnType<typeof makeEnv>): SceneSpec {
  const d = traps[0].demo as Demo<unknown>;
  return d.view(d.init(env), env);
}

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
  for (const t of traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('ściąga: bez C#, kod Pythona bez przecinków dziesiętnych w liczbach', () => {
  const sheet = lesson.sheet as unknown as { python: Array<{ code: string }>; sql: Array<{ code: string }>; csharp?: unknown };
  expect(sheet.csharp).toBeUndefined();
  for (const s of sheet.python) expect(s.code.replace(/#.*$/gm, '')).not.toMatch(/\d,\d/);
  expect(sheet.sql.length).toBeGreaterThan(0);
});

describe('3.20: reguła percentyli tylko dla przekształceń rosnących', () => {
  it('przy malejącym (1 000 / FPS) najdłuższy czas klatki pochodzi z najniższego FPS', () => {
    const fps = [30, 45, 60, 90, 120], ms = fps.map((f) => 1000 / f);
    expect(Math.max(...ms)).toBeCloseTo(1000 / Math.min(...fps), 9);
    expect([...ms].sort((a, b) => a - b)[2]).toBeCloseTo(1000 / [...fps].sort((a, b) => a - b)[2], 9); // mediana zostaje medianą
  });
  it('krok „regula” i słownik mówią o przekształceniu rosnącym i odwróceniu przy malejącym', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => s.id === 'regula');
    const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(what).toContain('Reguła dla przekształcenia rosnącego');
    expect(what).toContain('p95 czasu klatki odpowiada p5 FPS');
    const def = findTerm('przekształcenie monotoniczne')?.definition ?? '';
    expect(def).toContain('rosnące');
    expect(def).toContain('malejące');
  });
});
