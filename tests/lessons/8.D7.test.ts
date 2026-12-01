/**
 * Testy lekcji 8.D7 „Q Cochrana” (karta testu na wspólnym szablonie): Q i p względem scipy, dokładne p z wyliczenia ułożeń,
 * pary McNemara i Holm, liczby w tekstach, symulacja, układ kadru, zadania stałe, piaskownica i pułapka.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { cardLayoutProblems } from '../../src/engine/testCard';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, Task, Trap } from '../../src/engine/types';
import lesson, { PREDICT_WHO } from '../../src/lessons/8.D7/lesson';
import { drawWorld, exactQ, learnRates, LEARN_VALUES, pairResults, qParts, holmAdjusted, tableChi, type World } from '../../src/lessons/8.D7/model';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { findTerm } from '../../src/content/glossary';

describeLesson(lesson);

// wartości wzorcowe: scipy / skrypt w Pythonie (chk1.py)
const REF = { q: 28 / 3, df: 2, pChi: 0.009403562551495204, exactP: 6 / 729, total: 729, extreme: 6, tableChi: 6.241486068111455, tableP: 0.044124370326311696 };
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_WHO]: 'zmienni' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const textsAt = (seed: number): string[] => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  return lesson.steps.flatMap((step, k) => [richToPlain(resolveText(step.what, states[k + 1], env)), richToPlain(resolveText(step.why, states[k + 1], env))]);
};

// niezależne liczenie: pętle po surowych komórkach, bez funkcji z model.ts
const MATRIX = [[1, 1, 1], [1, 1, 1], [1, 1, 1], [0, 0, 0], [0, 0, 0], [0, 0, 0], [1, 1, 0], [1, 1, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]];
function qByHand(rows: number[][]): number {
  const k = rows[0].length;
  let sumC2 = 0, N = 0, sumR2 = 0;
  for (let j = 0; j < k; j++) {
    let c = 0;
    for (const r of rows) c += r[j];
    sumC2 += c * c;
    N += c;
  }
  for (const r of rows) {
    let s = 0;
    for (const v of r) s += v;
    sumR2 += s * s;
  }
  return ((k - 1) * (k * sumC2 - N * N)) / (k * N - sumR2);
}

describe('8.D7: rachunek', () => {
  it('tabela testerów i Q = scipy, na kilku ziarnach', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      expect(states[0].data.rows).toEqual(MATRIX);
      expect(states[0].result.statistic).toBeCloseTo(REF.q, 9);
      expect(states[0].result.df).toBe(REF.df);
      expect(states[0].result.pValue).toBeCloseTo(REF.pChi, 12);
      expect(Math.exp(-states[0].result.statistic / 2)).toBeCloseTo(REF.pChi, 12);
    }
  });

  it('sumy: C = 9 / 5 / 3, N = 17, suma R² = 39; tylko zmienni dają to samo Q', () => {
    const q = qParts(MATRIX);
    expect(q.C).toEqual([9, 5, 3]);
    expect(q.R).toEqual([3, 3, 3, 0, 0, 0, 2, 2, 1, 1, 1, 1]);
    expect([q.N, q.sumR2, q.sumC2, q.spread, q.numerator, q.denominator]).toEqual([17, 39, 115, 56, 112, 12]);
    const variable = MATRIX.slice(6);
    const v = qParts(variable);
    expect([v.C, v.N, v.sumR2, v.sumC2]).toEqual([[6, 2, 0], 8, 12, 40]);
    expect(qByHand(variable)).toBeCloseTo(REF.q, 12);
    expect(qByHand(MATRIX)).toBeCloseTo(REF.q, 12);
  });

  it('dokładne p = 6 / 729 (pełne wyliczenie 3⁶ tabel) i rozkład Q', () => {
    // wyliczenie wprost: wszystkie 3⁶ ułożeń zmiennych wierszy
    const sets = [[[1, 1, 0], [1, 0, 1], [0, 1, 1]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
    const variable = MATRIX.slice(6);
    let total = 0, extreme = 0;
    const walk = (i: number, acc: number[][]): void => {
      if (i === variable.length) {
        total++;
        if (qByHand([...MATRIX.slice(0, 6), ...acc]) >= REF.q - 1e-9) extreme++;
        return;
      }
      for (const o of sets[variable[i].reduce((a, b) => a + b, 0) === 2 ? 0 : 1]) walk(i + 1, [...acc, o]);
    };
    walk(0, []);
    expect([total, extreme]).toEqual([REF.total, REF.extreme]);
    const e = exactQ(MATRIX);
    expect([e.total, e.extreme]).toEqual([REF.total, REF.extreme]);
    expect(e.p).toBeCloseTo(REF.exactP, 12);
    expect(e.dist.map((d) => d.ways).reduce((a, b) => a + b, 0)).toBe(REF.total);
    expect(e.dist).toHaveLength(8);
  });

  it('exactQ zgadza się z wyliczeniem wprost na losowych tabelach 4–6 wierszy', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const rng = makeEnv(seed, {}).rng(1);
      const rows: number[][] = Array.from({ length: 4 + (seed % 3) }, () => Array.from({ length: 3 }, () => (rng.float() < 0.5 ? 1 : 0)));
      const parts = qParts(rows);
      if (!(parts.denominator > 0)) continue;
      let total = 0, extreme = 0;
      const walk = (i: number, acc: number[][]): void => {
        if (i === rows.length) {
          total++;
          if (qByHand(acc) >= parts.Q - 1e-9) extreme++;
          return;
        }
        const r = rows[i].reduce((a, b) => a + b, 0);
        const opts: number[][] = [];
        for (let mask = 0; mask < 8; mask++) {
          const o = [mask & 1, (mask >> 1) & 1, (mask >> 2) & 1];
          if (o[0] + o[1] + o[2] === r) opts.push(o);
        }
        for (const o of opts) walk(i + 1, [...acc, o]);
      };
      walk(0, []);
      const e = exactQ(rows);
      expect([e.total, e.extreme], `ziarno ${seed}`).toEqual([total, extreme]);
    }
  });

  it('pary McNemara i Holm', () => {
    const pairs = pairResults(MATRIX);
    expect(pairs.map((p) => [p.gone, p.fresh])).toEqual([[4, 0], [6, 0], [2, 0]]);
    expect(pairs[0].p).toBeCloseTo(0.125, 12);
    expect(pairs[1].p).toBeCloseTo(0.03125, 12);
    expect(pairs[2].p).toBeCloseTo(0.5, 12);
    const holm = holmAdjusted(pairs.map((p) => p.p));
    expect(holm[0]).toBeCloseTo(0.25, 12);
    expect(holm[1]).toBeCloseTo(0.09375, 12);
    expect(holm[2]).toBeCloseTo(0.5, 12);
  });

  it('szary odczyt: tabela build × przycięcie', () => {
    const t = tableChi([9, 5, 3], 12);
    expect(t.stat).toBeCloseTo(REF.tableChi, 9);
    expect(t.p).toBeCloseTo(REF.tableP, 9);
  });
});

describe('8.D7: teksty i wzory', () => {
  it('pokazane składniki dają pokazany wynik (ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of step.formulas?.(states[k + 1], env) ?? []) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(20);
    }
  });

  it('kluczowe liczby specyfikacji w tekstach', () => {
    const all = textsAt(DEFAULT).join('\n');
    for (const piece of ['9 + 5 + 3 = 17', '12 − 3 − 3 = 6', '9,33', '3 × 3 × 3 × 3 × 3 × 3 = 729', '6 / 729 = 0,0082', '0,0094', '−50 punktów procentowych', '25 − 75 = −50', 'p = 0,125', 'p = 0,031', 'p = 0,5', '0,094', '(zob. 8.D8)', '6,24', '0,044']) {
      expect(all, piece).toContain(piece);
    }
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('9 / 5 / 3 z 12 testerów (75% / 42% / 25%)');
    const swiat = lesson.steps[idx('swiat')].formulas!(states[idx('swiat') + 1], env).map(formulaText);
    expect(swiat).toContain('3 × 3 × 3 × 3 × 3 × 3 = 729');
    expect(swiat.some((t) => t.endsWith('6 / 729 = 0,0082'))).toBe(true);
    const miara = lesson.steps[idx('miara')].formulas!(states[idx('miara') + 1], env).map(formulaText);
    expect(miara).toContain('3 × 115 − 289 = 56');
    expect(miara).toContain('3 × 17 − 39 = 12');
    expect(miara.some((t) => t.endsWith('112 / 12 = 9,33'))).toBe(true);
    const kto = lesson.steps[idx('kto')].formulas!(states[idx('kto') + 1], env).map(formulaText);
    expect(kto.some((t) => t.endsWith('2 × 56 / 12 = 9,33'))).toBe(true);
  });

  it('poprawki recenzji: Q bez kierunku, podpis „Q = 9,33”, odmiana „buildu”, powtarzane pomiary', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const odp = what('odpowiedz');
    expect(odp).not.toContain('spójny spadek');
    expect(odp).toContain('O kierunku i kolejności Q nic nie mówi — dla odsetków 25% / 75% / 42% (te same liczby w innej kolejności) dałby to samo Q');
    expect(odp).toContain('od wszystkich 6 zmiennych testerów i wszystkich 3 buildów naraz');
    expect(odp).toContain('75% w buildzie 1.5');
    expect(odp).toContain('(od buildu 1.5 do buildu 1.7 −50 punktów procentowych)');
    const scene = JSON.stringify(views.slice(idx('swiat') + 1, idx('symulacja') + 1));
    expect(scene).toContain('Q = 9,33');
    expect(scene).not.toContain('chi-kwadrat = 9,33');
    expect(what('dane')).toContain('To powtarzane pomiary (repeated measures) z odpowiedzią tak/nie');
    const texts = textsAt(DEFAULT).join('\n');
    expect(texts).not.toMatch(/\b(w|od|do) build \d/);
    const miara = lesson.steps[idx('miara')].formulas!(states[idx('miara') + 1], env).map((f) => f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ')).join(' | ');
    expect(miara).toContain('testerzy z 1 przyciętym buildem');
    expect(miara).not.toContain('1 przyciętymi');
    const t1 = lesson.traps[0] as Trap;
    expect(t1.body).not.toContain('jak bardzo by testerzy się nie różnili');
    expect(t1.watch).toContain('a Q zostaje przy progu albo trochę poniżej.');
    const z3 = lesson.tasks.find((t) => t.id === '8.D7-z3')!;
    expect(z3.explanation).toContain('ustaw liczbę testerów 12, odsetek przycięć 50% we wszystkich buildach i „uczenie się na rundę” na 15, puść „1 000 światów”'.replace('1 000', '1\u202f000'));
  });

  it('odnośniki [[…]] trafiają w słownik (kroki, zadania, pułapki)', () => {
    const texts = [...textsAt(DEFAULT)];
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const raw = lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]);
    texts.push(...raw.map(String), String(resolveText(lesson.question, states[0], env)));
    for (const t of lesson.tasks) texts.push(String(t.prompt), String(t.explanation), ...t.hints.map(String));
    for (const t of lesson.traps) texts.push(String(t.claim), String(t.body), String(t.watch ?? ''));
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });

  it('karta testu: wiersze nakładki mają co najwyżej 20 znaków', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    for (const v of views) {
      const table = v.overlays?.find((o) => o.kind === 'table' && o.id === 'karta-testu');
      if (table && table.kind === 'table') for (const row of table.rows) for (const cell of row.cells) expect(richToPlain(cell.text).length, `${row.header}: ${cell.text}`).toBeLessThanOrEqual(20);
    }
  });
});

describe('8.D7: predykcja, symulacja, układ', () => {
  const predict = lesson.steps[idx('kto')].predict as PredictTask;
  it('wybór: poprawna zalicza, każda inna to „daleko”', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const st = states[idx('kto')];
    expect(predict.reveal('zmienni', st, env).verdict).toBe('trafione');
    for (const wrong of ['wszyscy', 'build', 'stali']) expect(predict.reveal(wrong, st, env).verdict, wrong).toBe('daleko');
    expect(gradePredict(predict, 'zmienni', st, env).verdictKind).toBe('trafione');
  });

  it('symulacja: p bliskie 6 / 729 i osiem różnych wartości Q (ziarna 1, 2, 12345)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[idx('symulacja') + 1].sim!;
      expect(sim.values).toHaveLength(9999);
      expect(sim.pValue, `ziarno ${seed}`).toBeGreaterThan(0.005);
      expect(sim.pValue, `ziarno ${seed}`).toBeLessThan(0.0115);
      expect(new Set(Array.from(sim.values, (v) => v.toFixed(4))).size).toBe(8);
      expect(Math.max(...sim.values)).toBeCloseTo(REF.q, 9);
    }
  });

  it('układ: nic pod nakładką; podpisy w kadrze (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, {}))).toEqual([]);
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  });
});

describe('8.D7: zadania stałe', () => {
  it('zadanie 1: Q = 6,0, pomyłki 3,0 i 4,0, p chi-kwadrat 0,050 i dokładne 81 ułożeń → 0,074', () => {
    const z1 = task('8.D7-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(6, 12);
    expect(gradeTask(z1, '6,0').correct).toBe(true);
    expect(gradeTask(z1, '6').correct).toBe(true);
    expect(gradeTask(z1, '3,0').correct).toBe(false);
    expect(gradeTask(z1, '4').correct).toBe(false);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([3, 4]);
    const rows = [[1, 1, 0], [1, 0, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]];
    expect(qByHand(rows)).toBeCloseTo(6, 12);
    expect(qByHand(rows.slice(0, 4))).toBeCloseTo(6, 12);
    const e = exactQ(rows);
    expect([e.total, e.extreme]).toEqual([81, 6]);
    expect(e.p).toBeCloseTo(6 / 81, 12);
    expect(Math.exp(-3)).toBeCloseTo(0.049787068, 8);
    const text = richToPlain(z1.explanation);
    expect(text).toContain('0,050');
    expect(text).toContain('6 / 81 = 0,074');
  });

  it('zadanie 2: błędne są s2 i s3', () => {
    const t = task('8.D7-z2');
    expect(t.kind).toBe('znajdz-blad');
    if (t.kind === 'znajdz-blad') expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
  });

  it('zadanie 3: odpowiedź 15 punktów na kilku ziarnach; losowa kolejność wraca w okolice 5%', { timeout: 4 * LESSON_TEST_TIMEOUT }, () => {
    const t = task('8.D7-z3') as ManipulationTask;
    for (const seed of [DEFAULT, 2, 12345]) {
      const verdicts = LEARN_VALUES.map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), uczenie: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
      const rates = learnRates(makeEnv(seed, {}).rng(9), false);
      expect(rates[0], `ziarno ${seed}`).toBeGreaterThan(0.035);
      expect(rates[0]).toBeLessThan(0.065);
      expect(rates[2]).toBeLessThan(0.2 - 0.05);
      expect(rates[3]).toBeGreaterThan(0.2 + 0.03);
      for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeGreaterThan(rates[i - 1]);
    }
    const random = learnRates(makeEnv(1, {}).rng(10), true);
    for (const r of random) {
      expect(r).toBeGreaterThan(0.03);
      expect(r).toBeLessThan(0.07);
    }
  });
});

describe('8.D7: piaskownica i pułapka', () => {
  const alarms = (demo: Demo<any>, params: Params, seed: number): { q: number; table: number } => {
    const env = makeEnv(seed, { ...defaultParams(demo.params), ...params });
    let st = demo.init(env);
    const run = demo.actions![0].run(st, env);
    for (;;) {
      const r = run.next();
      st = r.value;
      if (r.done) break;
    }
    return { q: st.worlds.q / st.worlds.done, table: st.worlds.table / st.worlds.done };
  };

  it('piaskownica: bez efektu Q alarmuje blisko 5%, a szara tabela przy dużym zróżnicowaniu prawie wcale', { timeout: 4 * LESSON_TEST_TIMEOUT }, () => {
    const none = { n: 24, r0: 40, r1: 40, r2: 40, learn: 0, random: true };
    const flat = alarms(lesson.sandbox, { ...none, spread: 0 }, 1);
    expect(flat.q).toBeGreaterThan(0.03);
    expect(flat.q).toBeLessThan(0.07);
    expect(flat.table).toBeGreaterThan(0.03);
    expect(flat.table).toBeLessThan(0.07);
    const wide = alarms(lesson.sandbox, { ...none, spread: 0.9 }, 1);
    expect(wide.table).toBeLessThan(0.02);
    expect(wide.q).toBeLessThan(0.07);
  });

  it('piaskownica na skrajach: bez NaN w odczytach, podpisy w kadrze', () => {
    for (const params of ([{ n: 6, r0: 0, r1: 0, r2: 0, spread: 1 }, { n: 60, r0: 100, r1: 100, r2: 100, spread: 0 }, { n: 60, r0: 75, r1: 40, r2: 25, spread: 0.5, learn: 20, random: false }, { n: 6, r0: 100, r1: 0, r2: 50, spread: 0 }] as Params[])) {
      const env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...params });
      const st = lesson.sandbox.init(env);
      for (const r of lesson.sandbox.readouts!(st, env)) expect(r.text, `${JSON.stringify(params)}: ${r.label}`).not.toMatch(/NaN|undefined|Infinity/);
      expect(labelProblems(lesson.sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
  });

  it('piaskownica: kolejność losowa kontra stała przy uczeniu się (rachunek wprost, 600 światów)', { timeout: 4 * LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(1, {});
    const rng = env.rng(33);
    const base: World = { n: 12, rates: [0.4, 0.4, 0.4], spread: 0, learn: 0.15, random: false };
    let fixed = 0, shuffled = 0;
    for (let i = 0; i < 600; i++) {
      if (qParts(drawWorld(base, rng)).Q > -2 * Math.log(0.05)) fixed++;
      if (qParts(drawWorld({ ...base, random: true }, rng)).Q > -2 * Math.log(0.05)) shuffled++;
    }
    expect(fixed / 600).toBeGreaterThan(0.2);
    expect(shuffled / 600).toBeLessThan(0.09);
  });

  it('zadanie 3 obiecuje: w piaskownicy przy ustawieniach z wyjaśnienia stała kolejność alarmuje często, losowa ok. 5%', { timeout: 4 * LESSON_TEST_TIMEOUT }, () => {
    const set = { n: 12, r0: 50, r1: 50, r2: 50, learn: 15 };
    const off = alarms(lesson.sandbox, { ...set, random: false }, DEFAULT);
    const on = alarms(lesson.sandbox, { ...set, random: true }, DEFAULT);
    expect(off.q).toBeGreaterThan(0.15);
    expect(on.q).toBeLessThan(0.08);
  });

  it('pułapka: ten sam wniosek na kilku ziarnach, sceny w kadrze', { timeout: 4 * LESSON_TEST_TIMEOUT }, () => {
    const trap = lesson.traps[0] as Trap;
    const demo = trap.demo!;
    for (const seed of [DEFAULT, 2]) {
      const flat = alarms(demo, { spread: 0 }, seed);
      const wide = alarms(demo, { spread: 0.9 }, seed);
      expect(flat.q, `ziarno ${seed}`).toBeGreaterThan(0.025);
      expect(flat.q).toBeLessThan(0.075);
      expect(flat.table).toBeGreaterThan(0.025);
      expect(flat.table).toBeLessThan(0.075);
      expect(wide.table, `ziarno ${seed}`).toBeLessThan(0.02);
      expect(wide.q).toBeLessThan(0.075);
    }
    for (const spread of [0, 0.3, 0.6, 0.9]) {
      const env = makeEnv(DEFAULT, { spread });
      const st = demo.init(env);
      expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `spread=${spread}`)).toEqual([]);
      for (const worlds of [{ done: 1000, q: 50, table: 0 }, { done: 1000, q: 120, table: 120 }, { done: 1000, q: 0, table: 0 }]) {
        expect(labelProblems(demo.view({ ...st, worlds }, env), AREA.pulapki.W, AREA.pulapki.H, `spread=${spread}, ${JSON.stringify(worlds)}`)).toEqual([]);
      }
    }
  });
});
