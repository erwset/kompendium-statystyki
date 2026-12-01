import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, FindErrorTask, LiveFormula, Params, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_SAME, PREDICT_SERVERS, PREDICT_SIZE, type State } from '../../src/lessons/4.12/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// ── własna kopia skrótu (inna droga niż src/stats/generators.ts) ──
const M32 = 0xffffffffn;
function mix(x: bigint): bigint {
  let h = x & M32;
  h ^= h >> 16n; h = (h * 0x85ebca6bn) & M32;
  h ^= h >> 13n; h = (h * 0xc2b2ae35n) & M32;
  h ^= h >> 16n; return h;
}
const skrot = (k: number, s: number): number => Number(mix(mix(BigInt(k)) ^ BigInt(s)));
const group = (n: number, pct: number, salt: number): Set<number> => {
  const out = new Set<number>();
  for (let g = 1; g <= n; g++) if (skrot(g, salt) % 100 < pct) out.add(g);
  return out;
};
const both = (a: Set<number>, b: Set<number>): number => [...a].filter((x) => b.has(x)).length;

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_SERVERS]: 'tak', [PREDICT_SIZE]: 500, [PREDICT_SAME]: 25 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const plainWhat = (id: string, seed = DEFAULT): string => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};
const n = fmtInt;

describe('liczby lekcji przeliczone inną drogą', () => {
  const tele = group(10_000, 5, 1), eksp = group(10_000, 5, 2), wide = group(10_000, 10, 1);
  it('przykłady skrótu i grupy 496 / 494 / 23 / 1 012 / 24', () => {
    expect([skrot(1, 1), skrot(2, 1), skrot(3, 1), skrot(1001, 1)]).toEqual([1_032_769_583, 924_828_731, 3_791_906_312, 2_417_442_969]);
    expect([tele.size, eksp.size, both(tele, eksp), wide.size, both(tele, wide)]).toEqual([496, 494, 23, 1012, 496]);
    expect(both(group(10_000, 5, 100), group(10_000, 5, 101))).toBe(24);
    expect([0, 1, 2, 3, 1_000_000].map((k) => skrot(42, k))).toEqual([3_118_121_311, 3_269_203_343, 3_059_423_427, 3_251_261_299, 867_338_448]);
  });
  it('kroki pokazują te liczby', () => {
    expect(plainWhat('skrot')).toContain(`${n(1_032_769_583)}`);
    expect(plainWhat('proba')).toContain('= 0,2405');
    expect(plainWhat('siatka')).toContain(`W próbie jest ${tele.size} graczy`);
    expect(plainWhat('licznik')).toContain(`= ${n(867_338_448)}, bez liczenia ${n(999_999)} poprzednich`);
    expect(plainWhat('sol')).toContain(`w obu jest ${both(tele, eksp)} (fioletowe)`);
    expect(plainWhat('ta-sama')).toContain(`ci sami ${tele.size} gracze`);
    expect(plainWhat('zagniezdzenie')).toContain(`ma ${n(wide.size)} graczy i zawiera wszystkich ${tele.size}`);
  });
  it('model „ze znakiem” i reszta z identyfikatora (pułapki)', () => {
    let wrong = 0, fixed = 0;
    for (let g = 1; g <= 10_000; g++) {
      const s = skrot(g, 1) | 0, r = s % 100;
      if (r < 5) wrong++;
      if (Math.abs(r) < 5) fixed++;
    }
    expect([wrong, fixed]).toEqual([5322, 471]);
    expect(Math.abs(500 - fixed)).toBeLessThan(2 * Math.sqrt(10_000 * 0.05 * 0.95));
    const pct = (step: number): number => { let c = 0; for (let k = 1; k <= 10_000; k++) if ((step * k) % 100 < 5) c++; return c; };
    expect([1, 2, 4, 10].map(pct)).toEqual([500, 600, 800, 1000]);
    const body = richToPlain(lesson.traps[0].body), body2 = richToPlain(lesson.traps[1].body);
    expect(body).toContain('przechodzi 5 322 graczy (53,2%');
    expect(body).toContain('tych samych 471 graczy (4,7%)');
    expect(body2).toContain('5,0%, 6,0%, 8,0% i 10,0%');
  });
});

it('wzory: wartości zgodne z przeliczeniem (3 ziarna — kroki 2–9 nie zależą od ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(formulasAt(idx('skrot'), states, env)[0].result.value).toBe(skrot(1, 1));
    expect(formulasAt(idx('proba'), states, env)[0].result.value).toBeCloseTo(skrot(1, 1) / 2 ** 32, 12);
    expect(formulasAt(idx('proba'), states, env)[1].result.value).toBe(skrot(1, 1) % 100);
    expect(formulasAt(idx('licznik'), states, env)[0].result.value).toBe(skrot(42, 1_000_000));
    expect(formulasAt(idx('sol'), states, env)[0].result.value).toBeCloseTo(10_000 * 0.05 * 0.05, 9);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
  for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation]) expectArithmetic(richToPlain(h), `zadanie ${t.id}`);
});

it('krok 1: zdania o graczu 17 zgodne z kolejkami (ziarna 1–40)', () => {
  const p = lesson.steps[idx('serwery')].predict as PredictTask;
  for (let seed = 1; seed <= 40; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('serwery') + 1].servers;
    const posA = s.queueA.indexOf(17), posB = s.queueB.indexOf(17);
    const text = richToPlain(resolveText(lesson.steps[0].what, states[1], env));
    expect(text).toContain(`na A liczbę numer ${posA + 1} (reszta ${s.draws[posA]}), na B numer ${posB + 1} (reszta ${s.draws[posB]})`);
    const inA = s.draws[posA] < 5, inB = s.draws[posB] < 5;
    if (posA !== posB && inA !== inB) expect(text).toContain(`Na serwerze ${inA ? 'A' : 'B'} jest w próbie`);
    if (posA === posB) expect(text).toContain('na tym samym miejscu');
    let flips = 0;
    for (const g of s.queueA) if ((s.draws[s.queueA.indexOf(g)] < 5) !== (s.draws[s.queueB.indexOf(g)] < 5)) flips++;
    if (flips === 0) expect(text).toContain('nikt nie zmienił');
    else expect(text).toMatch(new RegExp(`u ${flips} gracz(a|y) z 8`));
    expect(p.reveal('tak', states[1], env).verdict).toBe('daleko');
    expect(p.reveal('nie-zawsze', states[1], env).verdict).toBe('trafione');
  }
});

it('krok 1: różne miejsca, ta sama reszta — zdanie nie mówi „z różnymi resztami”', () => {
  let found = 0;
  for (const seed of [336, 425, 596, 746, 975]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[1].servers, a = s.queueA.indexOf(17), b = s.queueB.indexOf(17);
    const text = richToPlain(resolveText(lesson.steps[0].what, states[1], env));
    if (a !== b && s.draws[a] === s.draws[b]) {
      found++;
      expect(text).toContain('tę samą resztę');
      expect(text).not.toContain('z różnymi resztami');
    }
  }
  expect(found).toBeGreaterThan(0);
});

it('krok 2: lawina średnio na połowie lampek; krok 3: „prawie równe” miejsca', () => {
  let sum = 0;
  for (let k = 1; k < 10_000; k++) sum += ((skrot(k, 1) ^ skrot(k + 1, 1)) >>> 0).toString(2).split('').filter((c) => c === '1').length;
  const mean = Math.round(sum / 9_999);
  expect(mean).toBe(16);
  const t = plainWhat('skrot');
  expect(t).toContain(`gracz 3 — ${n(3_791_906_312)}`);
  expect(t).toContain(`to ${[1, 2, 3].map((k) => skrot(k, 1) % 100).join(', ').replace(/, (\d+)$/, ' i $1')}:`);
  expect(t).toContain(`${mean} z 32`);
  expect(t).not.toContain('zupełnie różne');
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(richToPlain(resolveText(lesson.steps[idx('proba')].why, states[idx('proba') + 1], env))).toContain('prawie równych miejscach');
});

it('zadanie 3: komentarz „ta sama sól” tylko przy odpowiedzi bliskiej całej próbie', () => {
  const z3 = task('4.12-z3') as PredictTask, env = makeEnv(DEFAULT, {}), st = z3.demo!.init(env);
  expect(z3.reveal(100, st, env).comment).not.toContain('tej samej soli');
  expect(z3.reveal(100, st, env).comment).toContain('iloczyn szans');
  expect(z3.reveal(250, st, env).comment).not.toContain('tej samej soli');
  expect(z3.reveal(496, st, env).comment).toContain('tej samej soli');
});

it('przebieg domyślny: gracz 17 zmienia przydział między serwerami', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[1].servers, a = s.queueA.indexOf(17), b = s.queueB.indexOf(17);
  expect(a).not.toBe(b);
  expect(s.draws[a] < 5).not.toBe(s.draws[b] < 5);
});

it('predykcje: nazwane pomyłki daleko, rachunek trafiony', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const size = lesson.steps[idx('siatka')].predict as PredictTask, same = lesson.steps[idx('ta-sama')].predict as PredictTask;
  expect(size.reveal(500, states[idx('siatka') + 1], env).verdict).toBe('trafione');
  expect(size.reveal(496, states[idx('siatka') + 1], env).verdict).toBe('trafione');
  expect(size.reveal(5, states[idx('siatka') + 1], env).verdict).toBe('daleko');
  expect(same.reveal(496, states[idx('ta-sama') + 1], env).verdict).toBe('trafione');
  expect(same.reveal(25, states[idx('ta-sama') + 1], env).verdict).toBe('daleko');
  const z3 = task('4.12-z3') as PredictTask, st = z3.demo!.init(makeEnv(DEFAULT, {}));
  expect(z3.reveal(24, st, makeEnv(DEFAULT, {})).verdict).toBe('trafione');
  for (const wrong of [0, 496]) expect(z3.reveal(wrong, st, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
});

it('klucze odpowiedzi, pomyłki odrzucone', () => {
  const z2 = task('4.12-z2') as NumericTask;
  expect(z2.answer).toBe(1000);
  expect(gradeTask(z2, '1 000').correct).toBe(true);
  for (const w of ['5000', '15000', '10000']) expect(gradeTask(z2, w).correct).toBe(false);
  expect((task('4.12-z1') as ChoiceTask).options.filter((o) => o.correct).map((o) => o.id)).toEqual(['te-same']);
  expect((task('4.12-z4') as FindErrorTask).segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['a', 'b', 'd']);
});

it('scena zadania 3 nie zdradza wyniku przed odpowiedzią', () => {
  const z3 = task('4.12-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  const before = JSON.stringify(z3.demo!.view(z3.demo!.init(env), env));
  expect(before).not.toContain('oba dni');
  const after = makeEnv(DEFAULT, {}, { '4.12-z3': 20 });
  expect(JSON.stringify(z3.demo!.view(z3.demo!.init(after), after))).toContain('oba dni: 24');
});

it('podpisy w kadrze: kroki, piaskownica, pułapki, zadania', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  for (const params of [{}, { n: '1000' }, { n: '50000' }, { metoda: 'znak' }, { metoda: 'reszta', krok: 4 }, { pA: 50, pB: 1 }] as Params[]) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  const trapParams: Array<Record<string, unknown>> = [{ wariant: 'zle' }, { wariant: 'abs-mod' }, { krok: 1 }, { krok: 10, skrot: true }, { sep: true }];
  for (const trap of lesson.traps) for (const params of trapParams) {
    const env = makeEnv(DEFAULT, params as never), d = trap.demo!;
    expect(labelProblems(d.view(d.init(env), env) as SceneSpec, AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(params)}`)).toEqual([]);
  }
  const z3 = task('4.12-z3') as PredictTask;
  for (const env of [makeEnv(DEFAULT, {}), makeEnv(DEFAULT, {}, { '4.12-z3': 20 })]) expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
});

it('piaskownica: domyślnie te same liczby co kroki; ta sama sól zagnieżdża', () => {
  const sb = lesson.sandbox, s = sb.init(makeEnv(DEFAULT, {})) as { a: number; b: number; ab: number };
  expect([s.a, s.b, s.ab]).toEqual([496, 494, 23]);
  const same = sb.init(makeEnv(DEFAULT, { sB: 1, pB: 10 })) as { a: number; ab: number; aInB: boolean };
  expect(same.aInB).toBe(true);
  expect(same.ab).toBe(same.a);
  const t0 = performance.now();
  sb.init(makeEnv(DEFAULT, { n: '50000', sA: 7, sB: 9 }));
  expect(performance.now() - t0).toBeLessThan(300);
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
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
