import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_EAGER, PREDICT_PER_SESSION, bestRateZones, eagerReveal, facts, type State } from '../../src/lessons/12.2/lesson';
import { worldOf } from '../../src/lessons/12.2/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_PER_SESSION]: 'bez', [PREDICT_EAGER]: 'warsztat' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const whatAt = (id: string, seed: number, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};

/** Niezależne przeliczenie z surowych danych (pętle, bez funkcji map z modelu). */
function recount(seed: number) {
  const w = worldOf(makeEnv(seed, {}));
  const S = w.points.length;
  const cellOf = (p: number[]): number => Math.min(9, Math.floor((p[0] + 10) / 2)) + 10 * Math.min(9, Math.floor((p[1] + 10) / 2));
  const total = new Float64Array(100), eq = new Float64Array(100), seen = new Float64Array(100);
  const perSession = w.points.map((pts) => {
    const m = new Float64Array(100);
    for (const p of pts) m[cellOf(p)]++;
    return m;
  });
  perSession.forEach((m, s) => m.forEach((v, c) => {
    total[c] += v;
    eq[c] += v / w.points[s].length / S;
    if (v > 0) seen[c]++;
  }));
  let taras = 0, all = 0, tarasNormal = 0;
  w.zones.forEach((zs, s) => zs.forEach((z) => {
    all++;
    if (z === 3) {
      taras++;
      if (s !== w.afk) tarasNormal++;
    }
  }));
  const ev = [0, 0, 0, 0, 0, 0], sm = [0, 0, 0, 0, 0, 0];
  w.zones.forEach((zs, s) => zs.forEach((z, i) => {
    ev[z] += w.events[s][i];
    sm[z]++;
  }));
  return { S, total, eq, seen, taras, all, tarasNormal, ev, sm, afk: w.afk, perSession };
}

it('przeliczenie inną drogą (3 ziarna): udział Tarasu, każda sesja tyle samo, tempo stref', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const r = recount(seed);
    expect(formulasAt(idx('surowa'), states, env)[0].result.value).toBeCloseTo(r.taras / r.all, 12);
    expect(formulasAt(idx('rowno'), states, env)[0].result.value).toBeCloseTo((r.tarasNormal / 300 + 1) / r.S, 12);
    const rates = formulasAt(idx('tempo'), states, env);
    [2, 1, 5].forEach((k, i) => expect(rates[i].result.value).toBeCloseTo((r.ev[k] / (r.sm[k] * 2)) * 3600, 9));
    expect(r.S).toBe(61);
    expect(r.all).toBe(60 * 300 + 14400);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–12)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

describe('zdania kroków prawdziwe na wielu ziarnach', () => {
  it('najwyższy słupek surowej mapy stoi na Tarasie, a rządzi nim sesja AFK (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = recount(seed);
      let hot = 0;
      r.total.forEach((v, c) => (v > r.total[hot] ? (hot = c) : 0));
      const afkPart = r.perSession[r.afk][hot];
      expect(afkPart / r.total[hot], `ziarno ${seed}`).toBeGreaterThan(0.9);
      expect(whatAt('surowa', seed), `ziarno ${seed}`).toContain('stoi na Tarasie');
    }
  });
  it('„na sesję” daje ten sam udział Tarasu co suma', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const f1 = formulasAt(idx('surowa'), states, env)[0];
      expect(whatAt('na-sesje', seed)).toContain(f1.result.text);
    }
  });
});

it('przebieg domyślny: Arena ma więcej interakcji niż Warsztat, Warsztat najwyższe tempo, krótka komórka wygrywa bez progu', () => {
  const r = recount(DEFAULT);
  expect(r.ev[5]).toBeGreaterThan(r.ev[2]);
  const rate = r.ev.map((e, k) => (r.sm[k] > 0 ? e / r.sm[k] : -1));
  expect(rate.indexOf(Math.max(...rate))).toBe(2);
  expect(rate[2]).toBeGreaterThan(rate[5]);
  const q = richToPlain(resolveText(lesson.question, runSteps(lesson, DEFAULT).states[0], makeEnv(DEFAULT, {})));
  expect(q).toContain('w Arenie');
  expect(q).toContain('tylko');
  const z4 = task('12.2-z4') as PredictTask;
  expect(z4.reveal('krotko', undefined, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
});

it('predykcje: „nie zmieni się” trafione, typowe pomyłki daleko (ziarna 1–20)', () => {
  const p3 = lesson.steps[idx('na-sesje')].predict as PredictTask;
  const p6 = lesson.steps[idx('zdarzenia')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(p3.reveal('bez', states[idx('na-sesje') + 1], env).verdict).toBe('trafione');
    expect(p3.reveal('piec', states[idx('na-sesje') + 1], env).verdict).toBe('daleko');
    const r = recount(seed);
    const rate = r.ev.map((e, k) => e / r.sm[k]);
    if (rate[5] < Math.max(...rate)) expect(p6.reveal('arena', states[idx('tempo') + 1], env).verdict, `ziarno ${seed}`).toBe('daleko');
    // podpowiedź: „Arena ma najwięcej czasu zwykłych graczy”
    const normal = [0, 0, 0, 0, 0, 0];
    worldOf(makeEnv(seed, {})).zones.forEach((zs, s) => s !== r.afk && zs.forEach((z) => normal[z]++));
    expect(normal.indexOf(Math.max(...normal)), `ziarno ${seed}`).toBe(5);
  }
});

it('klucze odpowiedzi: zadanie liczbowe i manipulacja na wszystkich ustawieniach', () => {
  const z2 = task('12.2-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(120, 9);
  expect(gradeTask(z2, '120').correct).toBe(true);
  expect(gradeTask(z2, '120,4').correct).toBe(true);
  for (const wrong of ['0,067', '2', '240']) expect(gradeTask(z2, wrong).correct).toBe(false);
  const z1 = task('12.2-z1') as ManipulationTask;
  const expected: Record<string, boolean> = {
    'suma|0': false, 'suma|1200': false, 'suma|600': false, 'suma|300': true,
    'sesja|0': false, 'sesja|1200': false, 'sesja|600': false, 'sesja|300': true,
    'rowno|0': true, 'rowno|1200': true, 'rowno|600': true, 'rowno|300': true,
    'obecnosc|0': true, 'obecnosc|1200': true, 'obecnosc|600': true, 'obecnosc|300': true,
  };
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const [key, ok] of Object.entries(expected)) {
      const [laczenie, limit] = key.split('|');
      const env = makeEnv(seed, { laczenie, limit });
      expect(z1.check(z1.demo.init(env), env).ok, `ziarno ${seed}, ${key}`).toBe(ok);
    }
  }
});

it('podpisy w kadrze: kroki (3 ziarna, oba widoki), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const zGory of [false, true]) {
      runSteps(lesson, seed, { zGory }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}/${zGory}`)).toEqual([]));
    }
  }
  for (const v of demoVariants(lesson.sandbox)) {
    const env = makeEnv(DEFAULT, v.params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, v.label)).toEqual([]);
  }
  for (const trap of lesson.traps) {
    for (const v of demoVariants(trap.demo!)) {
      const env = makeEnv(DEFAULT, v.params);
      expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${v.label}`)).toEqual([]);
    }
  }
  for (const t of lesson.tasks) {
    if (!('demo' in t) || !t.demo) continue;
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(t.demo.view(t.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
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
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['mapa gęstości', 'dominacja sesji', 'mapa obecności', 'limit na sesję', 'mapa tempa', 'próg obecności']) expect(findTerm(id)?.lessons).toContain('12.2');
});

describe('warianty zależne od ziarna', () => {
  it('predykcja „gdzie najchętniej”: Warsztat (zgodny z modelem) zawsze trafiony; komentarz do Areny zgodny z liczbą interakcji (ziarna 1–40)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let shuffled = 0, notMost = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const env = makeEnv(seed, {});
      const f = facts(env);
      const w = eagerReveal('warsztat', f);
      expect(w.verdict, `ziarno ${seed}`).toBe('trafione');
      if (!bestRateZones(f).includes(2)) {
        shuffled++;
        expect(w.comment).toContain('W modelu Warsztat ma najwyższe tempo');
        expect(w.comment).toContain('szum');
      }
      const a = eagerReveal('arena', f).comment;
      const ev = f.zoneEvents, A = 5;
      const most = ev.every((e, k) => k === A || e < ev[A]);
      if (!most) notMost++;
      expect(a.startsWith(most ? 'Arena ma najwięcej interakcji' : 'Arena ma najwięcej czasu graczy, ale'), `ziarno ${seed}: ${a}`).toBe(true);
      expect(a).not.toContain('..');
    }
    expect(shuffled).toBeGreaterThan(0);
    expect(notMost).toBeGreaterThan(0);
  });

  it('krok „tempo”: wariant, gdy najwyższa komórka przechodzi próg; czas w sekundach; jedna kropka (ziarna 1–40)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let survives = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const t = richToPlain(resolveText(lesson.steps[idx('tempo')].what, states[idx('tempo') + 1], env));
      expect(t).not.toContain('..');
      expect(t).not.toMatch(/\d min obecności/);
      if (t.includes('próg jej nie usuwa')) { survives++; expect(t).not.toContain('Bez progu najwyższa'); } else expect(t).toContain('Bez progu najwyższa byłaby');
      expectArithmetic(t, `ziarno ${seed}, tempo`);
    }
    expect(survives).toBeGreaterThan(0);
  });

  it('odpowiedź: udział Areny ze zwykłych sesji — ta sama liczba co w kroku „zdarzenia”', () => {
    for (const seed of [DEFAULT, 4, 12345]) {
      const z = whatAt('zdarzenia', seed), o = whatAt('odpowiedz', seed);
      const share = /Na Arenę przypada ([\d,]+%)/.exec(z)![1];
      if (o.includes('w Arenie (')) expect(o).toContain(`w Arenie (${share})`);
      expect(o).toContain('zwykła sesja spędza');
    }
  });
});
