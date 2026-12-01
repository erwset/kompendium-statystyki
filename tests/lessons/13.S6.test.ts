import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_BATTERY, PREDICT_COLL, PREDICT_EMPTY, type State } from '../../src/lessons/13.S6/lesson';
import {
  FIX_CFG, STEP_CFG, battery, batteryBase, chiOf, collisionVerdict, emptyCells, emptyVerdict, lcgStep, readBattery, rushVerdict, simulateDay,
} from '../../src/lessons/13.S6/model';
import { sandbox } from '../../src/lessons/13.S6/sandbox';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, SEEDS = [DEFAULT, 2, 12345];
const ANSWERS = { [PREDICT_COLL]: 0.023, [PREDICT_EMPTY]: 18, [PREDICT_BATTERY]: 'oczekiwane' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('13.S6-z1') as CaseStudyTask).stages.find((t) => t.id === id)!;

describe('przebieg domyślny (ziarno 27)', () => {
  const env = makeEnv(DEFAULT, {});
  const d = simulateDay(env, STEP_CFG), f = simulateDay(env, FIX_CFG), r = readBattery(battery('splitmix64', batteryBase(env)));
  it('kolizje ok. 90–100, prawie wszystkie w tłoku; histogram wyraźnie przechodzi', () => {
    expect(d.pairs).toBe(92);
    expect(d.rushPairs).toBe(91);
    expect(chiOf(d.counts).pValue).toBeGreaterThan(0.3);
  });
  it('po naprawie: zero kolizji, pełna tablica par; bateria: dokładnie jedno p < 0,05, Holm nic', () => {
    expect(f.pairs).toBe(0);
    expect(emptyCells(f.table)).toBe(0);
    expect(r.below).toBe(1);
    expect(r.minP).toBeGreaterThan(0.02);
    expect(r.minP).toBeLessThan(0.045);
    expect(r.holmAny).toBe(false);
    const text = richToPlain(resolveText(lesson.steps[idx('bateria')].what, runSteps(lesson, DEFAULT, {}, ANSWERS).states[idx('bateria') + 1], env));
    expect(text).toContain('Jeden test dał p < 0,05');
    expect(text).toContain('0,040 × 20 = 0,80');
  });
});

it('poprawki recenzji: nawiasy we wzorach par, chi-kwadrat tablicy bez miejsc, Holm z tych samych liczb, odmiana', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const sq = (t: string): string => t.replace(/[\s  ]+/g, ' ');
  for (const seed of [DEFAULT, 1, 8, 11, 12345]) {
    const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
    const what = (id: string): string => sq(richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)));
    if (seed === DEFAULT) {
      expect(formulasAt(idx('kolizje'), states, env).map((f) => sq(formulaText(f)))).toEqual(['10 000 × ( 10 000 − 1) / 2 = 49 995 000', '49 995 000 / 2 147 483 648 = 0,023']);
      expect(formulasAt(idx('zegar'), states, env).map((f) => sq(formulaText(f)))).toEqual(['600 × ( 600 − 1) / 2 = 179 700', '179 700 / 2 000 = 89,85']);
      const chiT = sq(formulaText(formulasAt(idx('pary'), states, env)[0]));
      expect(chiT).toMatch(/^[\d ]+ \/ \( 40 000 \/ 36 \) = [\d ]+$/);
      expect(what('pary')).toContain(`chi-kwadrat = ${chiT.split(' = ')[1]} przy`);
      expect(what('odpowiedz')).toContain('92 pary z tym samym ziarnem');
    }
    // krok 5: wariant przy p < 0,05 tablicy par po naprawie
    const fixP = chiOf(states[idx('naprawa') + 1].fix!.table).pValue;
    expect(what('naprawa').includes('Pojedynczy test raz na 20 razy'), `ziarno ${seed}`).toBe(fixP < 0.05);
    // Holm: tekst kroku 6 i tabela kroku 7 z tej samej liczby
    const m = what('bateria').match(/Poprawka Holma: (\d+,\d+) × 20 = (\d+,\d+)/)!;
    const table = views[views.length - 1].overlays![0] as { rows: { header: string; cells: { text: string }[] }[] };
    const cell = table.rows.find((r) => r.header.startsWith('bateria'))!.cells;
    const adj = Math.min(1, Number(m[2].replace(',', '.')));
    expect(cell[1].text, `ziarno ${seed}`).toBe(`najmniejsze poprawione p = ${adj.toFixed(2).replace('.', ',')}`);
    expect(cell[2].text).toBe('żadne poprawione p < 0,05 (w co najmniej 95% baterii)');
    expect(what('bateria')).not.toMatch(/\[0,\d/);
  }
  const p = lesson.steps[idx('kolizje')].predict as PredictTask, fmt = (p.input as { format: (v: number) => string }).format;
  expect(fmt(0.023)).toBe('0,023 pary');
  expect(fmt(5)).toBe('5 par');
  expect(fmt(2)).toBe('2 pary');
  const t2 = lesson.traps[1], d2 = t2.demo as Demo<unknown>;
  const ro = (params: Record<string, unknown>): string => { const e = makeEnv(DEFAULT, params as never); return d2.readouts!(d2.init(e), e)[1].text; };
  expect(ro({ sesje: 100_000, b64: false })).toBe('2,33');
  expect(ro({ sesje: 10_000, b64: false })).toBe('0,023');
  expect(t2.body).toContain('dziesiątki par');
  expect(lesson.steps[idx('bateria')].why as string).toContain('[[procedura holma|procedura Holma]]');
});

it('LCG na Math.imul = wzór na BigInt; ostatni bit przełącza się co krok, 18 pustych komórek (ziarna 1–20)', () => {
  for (const s of [0, 1, 12345, 0x7fffffff, 1_000_000_007 % 2 ** 31]) {
    expect(lcgStep(s)).toBe(Number((1103515245n * BigInt(s) + 12345n) % 2n ** 31n));
  }
  for (let seed = 1; seed <= 20; seed++) {
    const d = simulateDay(makeEnv(seed, {}), STEP_CFG);
    for (let i = 1; i < d.bits.length; i++) expect(d.bits[i]).toBe(1 - d.bits[i - 1]);
    expect(d.bits.length).toBe(16);
    expect(emptyCells(d.table)).toBe(18);
    for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) expect(d.table[a * 6 + b] === 0).toBe((a + b) % 2 === 0);
  }
});

it('przeliczenie inną drogą: pary z tym samym ziarnem z BigInt i sortowania; chi-kwadrat pętlą', () => {
  for (const seed of SEEDS) {
    const env = makeEnv(seed, {}), rng = env.rng(1), seeds: bigint[] = [];
    for (let i = 0; i < 10_000; i++) {
      const us = i < 600 ? 4 * 3_600_000_000 + rng.int(0, 1_999_999) : rng.int(0, 86_399_999) * 1000 + rng.int(0, 999);
      rng.int(1, 0x7fffffff);
      seeds.push((1103515245n * BigInt(Math.floor(us / 1000)) + 12345n) % 2n ** 31n);
    }
    seeds.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    let pairs = 0, run = 1;
    for (let i = 1; i <= seeds.length; i++) {
      if (i < seeds.length && seeds[i] === seeds[i - 1]) run++;
      else { pairs += (run * (run - 1)) / 2; run = 1; }
    }
    const d = simulateDay(env, STEP_CFG);
    expect(d.pairs).toBe(pairs);
    let chi = 0;
    for (const c of d.counts) chi += (c - 50_000 / 6) ** 2 / (50_000 / 6);
    expect(chiOf(d.counts).statistic).toBeCloseTo(chi, 9);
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
    expect(found).toBeGreaterThan(8);
  }
});

it('oceny predykcji: nazwane pomyłki zawsze „daleko”', () => {
  expect(collisionVerdict(0)).toBe('daleko');
  expect(collisionVerdict(300)).toBe('daleko');
  expect(collisionVerdict(0.023)).toBe('trafione');
  expect(emptyVerdict(0, 18)).toBe('daleko');
  expect(emptyVerdict(18, 18)).toBe('trafione');
  for (const g of [80, 120, 180]) expect(rushVerdict(g)).toBe('daleko');
  expect(rushVerdict(240)).toBe('trafione');
  const p = lesson.steps[idx('bateria')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(p.reveal('odrzucamy', states[idx('bateria') + 1], env).verdict).toBe('daleko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const e1 = stage('13.S6-z1-e1') as NumericTask, e3 = stage('13.S6-z1-e3') as NumericTask, z2 = task('13.S6-z2') as NumericTask;
  expect(e1.answer).toBeCloseTo(6.3564, 3);
  expect(gradeTask(e1, '6,36').correct).toBe(true);
  expect(gradeTask(e1, '200').correct).toBe(false);
  expect(e3.answer).toBeCloseTo(0.3178, 3);
  expect(gradeTask(e3, '0,32').correct).toBe(true);
  expect(z2.answer).toBeCloseTo(0.58206, 4);
  expect(gradeTask(z2, '0,58').correct).toBe(true);
  expect(gradeTask(z2, '1,16').correct).toBe(false);
  expect(gradeTask(stage('13.S6-z1-e2') as ChoiceTask, ['dup']).correct).toBe(true);
  expect(gradeTask(task('13.S6-z5') as FindErrorTask, ['s1', 's2', 's4']).correct).toBe(true);
  const z3 = task('13.S6-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(z3.reveal(240, z3.demo!.init(env), env).truthText).toContain('239,8');
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const check = (demo: Demo<unknown>, W: number, H: number, where: string): void => {
    for (const v of demoVariants(demo)) {
      const env = makeEnv(DEFAULT, v.params);
      expect(labelProblems(demo.view(demo.init(env), env), W, H, `${where} ${v.label}`)).toEqual([]);
    }
  };
  check(sandbox as Demo<unknown>, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica');
  const env = makeEnv(DEFAULT, {});
  let s = sandbox.init(env);
  const run = sandbox.actions![0].run(s, env);
  for (let st = run.next(); ; st = run.next()) { s = st.value; if (st.done) break; }
  expect(s.ps.length).toBe(20);
  expect(labelProblems(sandbox.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica z baterią')).toEqual([]);
  for (const t of lesson.traps) check(t.demo as Demo<unknown>, AREA.pulapki.W, AREA.pulapki.H, t.id);
  check((task('13.S6-z3') as PredictTask).demo as Demo<unknown>, AREA.zadania.W, AREA.zadania.H, 'zadanie 3');
});

it('piaskownica: domyślne ustawienia = dane kroków; skrót i 64 bity usuwają kolizje; LCG górne bity zapełniają tablicę', () => {
  const env = makeEnv(DEFAULT, {});
  const d0 = sandbox.init(makeEnv(DEFAULT, { zrodlo: 'zegar-ms', gen: 'lcg-mod', tlok: 600, dlugosc: 2, sesje: 10_000, bity: 31 })).day;
  expect(d0.pairs).toBe(simulateDay(env, STEP_CFG).pairs);
  expect(sandbox.init(makeEnv(DEFAULT, { zrodlo: 'skrot', gen: 'lcg-mod', tlok: 600, dlugosc: 2, sesje: 10_000, bity: 64 })).day.pairs).toBe(0);
  expect(emptyCells(sandbox.init(makeEnv(DEFAULT, { zrodlo: 'zegar-ms', gen: 'lcg-top', tlok: 600, dlugosc: 2, sesje: 10_000, bity: 31 })).day.table)).toBe(0);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  const add = (t: Task): void => {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'studium') t.stages.forEach(add);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
  };
  lesson.tasks.forEach(add);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
