import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, MethodTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_JOIN, PREDICT_USERS, type State } from '../../src/lessons/5.21/lesson';
import { population } from '../../src/lessons/5.21/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_USERS]: 2000, [PREDICT_JOIN]: 6300 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const plainAt = (id: string, seed = DEFAULT): string => {
  const r = runSteps(lesson, seed, {}, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, r.states[idx(id) + 1], r.env)).replace(/[  ]/g, ' ');
};

describe('kotwice ze specyfikacji (liczone inną drogą)', () => {
  it('unikalni, maksima, teleporty, złączenie, odsetek', () => {
    const groups: Array<[number, number]> = [[800, 1], [500, 3], [400, 6], [200, 12], [100, 29]];
    const vis = (s: number): number => 1 - 0.99 ** (63 * s);
    expect(vis(1)).toBeCloseTo(0.469, 3);
    let e = 0;
    for (const [u, s] of groups) e += u * Math.round(vis(s) * 1000) / 1000;
    expect(Math.round(e)).toBe(1491);
    const t3 = plainAt('unikalni');
    expect(t3).toContain('= 0,469');
    expect(t3).toContain('1 491 z 2 000');
    const t4 = plainAt('maksima');
    expect(t4).toContain('ma 110 min');
    expect(t4).toContain('— 370 min');
    expect(t4).toContain('6 300 × 0,001 = 6,3 wartości');
    const t5 = plainAt('rzadkie');
    expect(t5).toContain('40 × 0,01 = 0,4');
    expect(t5).toContain('= 67%');
    const t6 = plainAt('zlaczenie');
    expect(t6).toContain('630 000 × 0,01 × 0,01 = 63 zdarzenia średnio');
    const t2 = plainAt('srednie');
    expect(t2).toContain('3 000 / 630 000 = 0,476%');
    const p = 3000 / 630000;
    expect(Math.sqrt((p * (1 - p)) / 6300) * 100).toBeCloseTo(0.087, 3);
  });
  it('TABLESAMPLE: błąd z sesji ok. 0,17 ms', () => {
    const shares = [0.25, 0.45, 0.3], means = [25, 20, 16], sds = [8, 3, 1.5];
    let m = 0; for (let i = 0; i < 3; i++) m += shares[i] * means[i];
    let v = 0; for (let i = 0; i < 3; i++) v += shares[i] * (sds[i] ** 2 + (means[i] - m) ** 2);
    const se = (Math.sqrt(v) / Math.sqrt(1000)) * Math.sqrt(0.9);
    expect(se).toBeCloseTo(0.169, 3);
    const t7 = plainAt('bloki');
    expect(t7).toContain('5,64 / 31,62 × 0,949 = 0,17 ms');
    expect(t7).toContain('300 × 0,1 = 30 bloków');
  });
});

describe('dzień Stacji (populacja modelu)', () => {
  it('liczniki zgodne ze specyfikacją', () => {
    const pop = population();
    expect(pop.userOf.length).toBe(10000);
    let err = 0, tele = 0;
    for (let s = 0; s < 10000; s++) { err += pop.err[s]; tele += pop.tele[s]; }
    expect(err).toBe(3000);
    expect(tele).toBe(40);
    const perUser = new Map<number, number>();
    for (const u of pop.userOf) perUser.set(u, (perUser.get(u) ?? 0) + 1);
    expect(perUser.size).toBe(2000);
    for (const [u, n] of perUser) expect(pop.userSessions[u]).toBe(n);
    expect(Math.abs(pop.maxDur - 370)).toBeLessThan(40); // POP_SEED: maksimum bliskie typowemu
  });
});

it('przeliczenie inną drogą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const d = states[idx('srednie') + 1].draws!.rand;
    const f = formulasAt(idx('srednie'), states, env);
    expect(f[0].result.value).toBeCloseTo(d.errors / d.events, 12);
    expect(f[1].result.value).toBeCloseTo(d.errors * 100, 9);
    const fj = formulasAt(idx('zlaczenie'), states, env);
    expect(fj[0].result.value).toBeCloseTo(63, 9);
    // odsetek w podpróbce blisko prawdy (4 typowe rozrzuty)
    expect(Math.abs(d.errors / d.events - 3000 / 630000)).toBeLessThan(4 * 0.00087);
    // osobne losowania: zdarzeń po złączeniu średnio 63
    expect(d.joined).toBeLessThan(150);
    const h = states[idx('zlaczenie') + 1].draws!.hash;
    expect(h.joined).toBe(h.sessions * 63);
  }
});

it('metody na wielu ziarnach: unikalni zawyżeni, rzadkie zwykle zero, skrót powtarzalny', () => {
  let zeros = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const ds = states[1].draws!;
    expect(ds.rand.users * 100).toBeGreaterThan(140000);
    expect(ds.rand.users * 100).toBeLessThan(158000);
    expect(ds.order.events).toBe(6300);
    if (ds.rand.teleports === 0) zeros++;
    expect(ds.hash.sessions).toBe(runSteps(lesson, seed + 100, {}, ANSWERS).states[1].draws!.hash.sessions);
    expect(ds.tablesample.rowsRead).toBeLessThan(630000);
    expect(ds.rand.rowsRead).toBe(630000);
  }
  expect(zeros).toBeGreaterThanOrEqual(3);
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

it('typowe pomyłki nigdy nie są „blisko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pu = lesson.steps[idx('unikalni')].predict as PredictTask;
  const pj = lesson.steps[idx('zlaczenie')].predict as PredictTask;
  const z3 = task('5.21-z3') as PredictTask;
  const fullMax = population().maxDur;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const su = states[idx('unikalni')], sj = states[idx('zlaczenie')];
    expect(pu.reveal(2000, su, env).verdict).toBe('daleko');
    expect(pu.reveal(su.draws!.rand.users * 100, su, env).verdict).toBe('trafione');
    expect(pj.reveal(6300, sj, env).verdict).toBe('daleko');
    expect(pj.reveal(63, sj, env).verdict).toBe('trafione');
    const denv = makeEnv(seed, {});
    const ds = z3.demo!.init(denv);
    const truth = (ds as { d: { maxDur: number } }).d.maxDur;
    if (Math.abs(truth - fullMax) > 0.25 * fullMax) expect(z3.reveal(Math.round(fullMax), ds, denv).verdict).toBe('daleko');
    expect(z3.reveal(Math.round(truth), ds, denv).verdict).toBe('trafione');
  }
});

it('przebieg domyślny: maksimum zaniżone, teleportów zero, odsetek blisko prawdy', () => {
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const d = states[1].draws!.rand;
  expect(d.maxDur!).toBeLessThan(0.6 * population().maxDur);
  expect(d.teleports).toBe(0);
  expect(Math.abs(d.errors / d.events - 3000 / 630000)).toBeLessThan(0.0006);
  expect(plainAt('odpowiedz')).toContain('zaniżona');
  const claim = lesson.traps.find((t) => t.id === 'wynik-sie-zmienia')!.claim;
  const shares = [...claim.matchAll(/(\d+,\d+)%/g)].map((m) => m[1]);
  expect(shares.length).toBe(2);
  expect(shares[0]).not.toBe(shares[1]);
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z1 = task('5.21-z1') as FindErrorTask;
  expect(z1.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's5']);
  const z2 = task('5.21-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(630, 9);
  expect(gradeTask(z2, '630').correct).toBe(true);
  expect(gradeTask(z2, '12 600').correct).toBe(false);
  expect(gradeTask(z2, '31500').correct).toBe(false);
  const z4 = task('5.21-z4') as MethodTask;
  expect(Object.fromEntries(z4.scenarios.map((s) => [s.id, s.correct]))).toEqual({ a: 'tablesample', b: 'skrot', c: 'order', d: 'pelna' });
  const z5 = task('5.21-z5') as ChoiceTask;
  expect(z5.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['bledy', 'arena']);
});

it('piaskownica: klucz „gracz” przywraca unikalnych, maksimum dalej nie działa', () => {
  const env = makeEnv(DEFAULT, { metoda: 'hash', procent: 0.01, klucz: 'gracz', blok: 33, metryka: 'unikalni' });
  const s = lesson.sandbox.init(env) as { draw: { users: number; maxDur: number | null } };
  expect(s.draw.users * 100).toBeGreaterThan(1000);
  expect(s.draw.users * 100).toBeLessThan(3500);
  expect(s.draw.maxDur!).toBeLessThan(0.8 * population().maxDur);
  // ustawienia domyślne = podpróbka kroków
  const d0 = (lesson.sandbox.init(makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])))) as { draw: unknown }).draw;
  expect(d0).toEqual(runSteps(lesson, DEFAULT, {}, ANSWERS).states[1].draws!.rand);
});

it('podpisy w kadrze: kroki (3 ziarna, każda metoda), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const metoda of ['order', 'tablesample', 'hash']) {
    const r = runSteps(lesson, DEFAULT, { metoda }, ANSWERS);
    expect(labelProblems(r.views[1], AREA.kroki.W, AREA.kroki.H, metoda)).toEqual([]);
  }
  const sb = lesson.sandbox as Demo<unknown>;
  for (const metoda of ['rand', 'order', 'tablesample', 'hash']) for (const procent of [0.001, 0.5]) {
    const env = makeEnv(DEFAULT, { metoda, procent, klucz: 'gracz', blok: 1, metryka: 'maksimum' });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${metoda}/${procent}`)).toEqual([]);
  }
  for (const t of lesson.traps) {
    const demo = t.demo as Demo<unknown>;
    for (const params of [{ skaluj: false }, { skaluj: true }, { skrot: false, uruchomienie: 1 }, { skrot: true, uruchomienie: 5 }] as Array<Record<string, boolean | number>>) {
      const env = makeEnv(DEFAULT, params);
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}`)).toEqual([]);
    }
  }
  const z3 = task('5.21-z3') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
});

it('animacje: ciągłość', () => {
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: odmiana po liczbach, nawiasy we wzorach, CAST w skrócie', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const all = lesson.steps.map((s) => plainAt(s.id, seed)).join('\n');
    expect(all).not.toMatch(/(?<!(?:z|ze) )\b([2-4]|[2-9][2-4]) zdarzeń/);
    expect(all).not.toMatch(/\b([2-4]|[2-9][2-4]) sesji w\b/);
    expect(all).toMatch(/zostało \d[\d ]* zdarzeń|zostały \d[\d ]* zdarzenia|zostało 1 zdarzenie/);
  }
  expect(plainAt('przepisy')).toMatch(/wziął [\d ]+ zdarze/);
  const r = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('rzadkie');
  const f = formulasAt(k, r.states, r.env).map(formulaText).join('\n');
  expect(f).toContain('0,99 do potęgi 40 =');
  const labels = formulasAt(k, r.states, r.env).flatMap((x) => x.expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label));
  expect(labels).toContain('(1 − szansa)');
  const k2 = idx('srednie');
  const labels2 = formulasAt(k2, r.states, r.env).flatMap((x) => x.expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label));
  expect(labels2).toContain('(1 − odsetek)');
  expect(labels2).toContain('oczekiwana liczba zdarzeń w podpróbce');
  const z1 = task('5.21-z1') as FindErrorTask;
  const sql = JSON.stringify(z1);
  expect(sql).toContain('FARM_FINGERPRINT(CAST(sesja_id AS STRING))');
  expect(sql).not.toContain('RAND() * 100');
  expect(JSON.stringify(lesson.sheet)).not.toMatch(/FARM_FINGERPRINT\(sesja_id\)/);
});
