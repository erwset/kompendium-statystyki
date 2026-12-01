/**
 * Lekcja 8.A4 „Test Wilcoxona rangowanych znaków” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.A4.md, przeliczone: stats.wilcoxon(d, method='exact'), binomtest, ttest_1samp).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, Env, LabelItem, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay, Task } from '../../src/engine/types';
import lesson from '../../src/lessons/8.A4/lesson';
import { wilcoxonAlarm } from '../../src/lessons/8.A4/model';
import { wilcoxonSignedRank } from '../../src/stats/htest';
import { Rng, streamSeed } from '../../src/stats/rng';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── wartości wzorcowe (scipy) ─────────────────────────────

const DEVS = [0.4, 0.9, -0.3, 1.2, 0.7, 1.6, -0.6, 1.0, 2.1, 9.0];
const REF = { wMinus: 4, wPlus: 51, p: 0.013671875, pseudo: 0.95, z: -2.39534179975684, pNormal: 0.016604878103722735, pSign: 0.109375, t: 1.8582888392475325, pT: 0.09607487299001635, mean: 1.6 };

const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const stepText = (seed: number, id: string, field: 'what' | 'why' = 'what'): string => {
  const { env, states } = runSteps(lesson, seed);
  const k = lesson.steps.findIndex((s) => s.id === id);
  return richToPlain(resolveText(lesson.steps[k][field], states[k + 1], env));
};
const runAction = <D>(demo: Demo<D>, state: D, env: Env, id = 'swiaty'): D => {
  const gen = demo.actions!.find((a) => a.id === id)!.run(state, env);
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
};
const labelsOf = (view: ReturnType<Demo<unknown>['view']>): LabelItem[] => view.actors.flatMap((a) => (a.kind === 'labels' ? (a.items as LabelItem[]) : []));

describe('8.A4: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.wPlus, 9);
      expect(r.steps.find((s) => s.key === 'wMinus')!.value).toBeCloseTo(REF.wMinus, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect(r.estimate!).toBeCloseTo(REF.pseudo, 9);
      expect(r.method).toBe('exact');
    }
  });

  it('inna droga: wszystkie 1 024 układy znaków policzone pętlą dają 14 skrajnych i p = 14 / 1 024', () => {
    let extreme = 0;
    let small = 0;
    for (let mask = 0; mask < 1 << 10; mask++) {
      let s = 0;
      for (let i = 0; i < 10; i++) if (mask & (1 << i)) s += i + 1;
      if (s <= REF.wMinus) small++;
      if (s <= REF.wMinus || s >= REF.wPlus) extreme++;
    }
    expect(small).toBe(7);
    expect(extreme).toBe(14);
    expect(extreme / 1024).toBeCloseTo(REF.p, 12);
    // rangi z surowych odchyleń, własną pętlą
    const abs = DEVS.map(Math.abs);
    const rank = abs.map((a) => abs.filter((b) => b < a).length + 1);
    expect(DEVS.reduce((acc, d, i) => acc + (d < 0 ? rank[i] : 0), 0)).toBe(REF.wMinus);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const run = runSteps(lesson, 1);
    const q = richToPlain(resolveText(lesson.question, run.states[0], run.env));
    expect(q).toContain('10 sesji');
    expect(q).toContain('21,5 ms');
    expect(q).toContain('8 z 10 sesji');
    expect(q).toContain('p = 0,109');
    expect(q).toContain('p = 0,096');
    expect(stepText(1, 'dane')).toContain('12,9 − 12,5 = 0,4 ms');
    expect(stepText(1, 'dane')).toContain('Wolniejszych od normy jest 8 sesji');
    expect(stepText(1, 'dane', 'why')).toContain('2,72 ms');
    expect(stepText(1, 'rangi')).toContain('ma rangę −1');
    expect(stepText(1, 'rangi')).toContain('rangę +10');
    expect(stepText(1, 'suma')).toContain('suma rang ujemnych = 1 + 3 = 4.');
    expect(stepText(1, 'suma')).toContain('55 − 4 = 51');
    expect(stepText(1, 'suma')).toContain('10 × 11 / 2 = 55');
    expect(stepText(1, 'suma', 'why')).toContain('27,5');
    expect(stepText(1, 'swiat')).toContain(`2 do potęgi 10 = ${fmtInt(1024)} równie możliwych`);
    expect(stepText(1, 'swiat')).toContain('ich dokładnie 7;');
    expect(stepText(1, 'swiat')).toContain(`2 × 7 / ${fmtInt(1024)} = 0,014`);
    expect(stepText(1, 'efekt')).toContain('średnich jest 10 × 11 / 2 = 55');
    expect(stepText(1, 'efekt')).toContain('środkowa z nich to 0,95 ms');
    expect(stepText(1, 'efekt')).toContain('12,5 + 0,95 = 13,45 ms');
    expect(stepText(1, 'efekt')).toContain('(1,60 ms)');
    expect(stepText(1, 'symulacja')).toContain('z = (4 − 27,5) / 9,81 = −2,40');
    expect(stepText(1, 'symulacja')).toContain('p z dzwonu = 0,017');
    expect(stepText(1, 'symulacja')).toContain('rachunek dokładny daje 1,37%');
    expect(stepText(1, 'odpowiedz')).toContain('typowo o ok. 1 ms');
    expect(stepText(1, 'odpowiedz')).toContain('pseudomediana 0,95 ms, p = 0,014');
    expect(stepText(1, 'odpowiedz')).toContain('p = 0,109');
    expect(stepText(1, 'odpowiedz')).toContain('p = 0,096');
  });

  it('dzwon, znaki i test t zgodne ze scipy (liczby z wyniku testu karty)', () => {
    expect(REF.z).toBeCloseTo((REF.wMinus - 27.5) / Math.sqrt((10 * 11 * 21) / 24), 12);
    const z = stepText(1, 'symulacja');
    expect(z).toContain(REF.pNormal.toFixed(3).replace('.', ','));
    expect((2 * (45 + 10 + 1)) / 1024).toBeCloseTo(REF.pSign, 12);
    expect(REF.t).toBeCloseTo(1.6 / (Math.sqrt(DEVS.reduce((acc, d) => acc + (d - 1.6) ** 2, 0) / 9) / Math.sqrt(10)), 9);
  });

  it('karta testu wypełnia się krok po kroku, świat bez efektu od kroku „swiat”', () => {
    const { views } = runSteps(lesson, 1);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = lesson.steps.findIndex((s) => s.id === 'swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-bars')).toBe(false);
    const bars = views[sw].actors.find((a) => a.id === 'null-bars')!;
    expect((bars as unknown as { items: unknown[] }).items.length).toBe(56);
  });

  it('scena: układy znaków wypisane od kroku „swiat”, kafelki z rangami ze znakiem', () => {
    const { views } = runSteps(lesson, 1);
    const sw = lesson.steps.findIndex((s) => s.id === 'swiat') + 1;
    const lab = (v: (typeof views)[number], key: string): LabelItem => labelsOf(v).find((l) => l.key === key)!;
    expect(lab(views[sw], 'uklady').text).toBe('{}   {1}   {2}   {3}   {1, 2}   {4}   {1, 3}');
    expect(lab(views[sw], 'uklady').opacity).toBe(1);
    expect(lab(views[sw - 1], 'uklady').opacity).toBe(0);
    const ranks = labelsOf(views[2]).filter((l) => String(l.key).startsWith('rank')).map((l) => l.text).sort();
    expect(ranks).toEqual(['+10', '+2', '+4', '+5', '+6', '+7', '+8', '+9', '−1', '−3'].sort());
    expect(lab(views[2], 'tytul').text).toBe('rangi ze znakiem');
    expect(lab(views[3], 'tytul').text).toBe('suma rang ujemnych = 1 + 3 = 4');
  });

  it('symulacja: 100 000 losowań znaków, p bliskie wzorowi (ziarna 1–6)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(100_000);
      expect(sim.pValue, `ziarno ${seed}`).toBeGreaterThan(0.0118);
      expect(sim.pValue, `ziarno ${seed}`).toBeLessThan(0.0158);
    }
  });

  it('predykcja: typowe pomyłki 1 i 4 nigdy nie są „blisko”, 7 trafione, 6 i 8 blisko', () => {
    const p = lesson.steps.find((s) => s.id === 'swiat')!.predict as PredictTask;
    const { env, states } = runSteps(lesson, 1, {}, { [p.id]: 7 });
    const st = states[lesson.steps.findIndex((s) => s.id === 'swiat') + 1];
    for (const wrong of [1, 4, 0, 100]) expect(p.reveal(wrong, st, env).verdict, `odpowiedź ${wrong}`).toBe('daleko');
    expect(p.reveal(7, st, env).verdict).toBe('trafione');
    expect(p.reveal(7, st, env).truthText).toBe('7');
    for (const near of [5, 6, 8, 9]) expect(p.reveal(near, st, env).verdict).toBe('blisko');
    expect(richToPlain(p.prompt)).not.toMatch(/\b7\b/);
  });
});

describe('8.A4: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const lekcja of [true, false]) {
      for (const n of [5, 200]) {
        for (const sigma of [0, 0.9]) {
          const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), lekcja, n, sigma, shift: 2, stutter: 0.2 });
          expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${lekcja}/${n}/${sigma}`)).toEqual([]);
        }
      }
    }
    lesson.traps.forEach((t) => {
      const demo = t.demo!;
      const combos: Array<Record<string, number | boolean>> =
        t.id === '8.A4-t1'
          ? [0.1, 0.9].flatMap((sigma) => [20, 300].flatMap((n) => [false, true].map((log) => ({ sigma, n, log }))))
          : [{ wielka: false }, { wielka: true }];
      for (const p of combos) {
        const env = makeEnv(1, { ...defaultParams(demo.params), ...p });
        const st = demo.init(env);
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
      }
    });
    for (const id of ['8.A4-z3', '8.A4-z4']) {
      const t = task<ManipulationTask | PredictTask>(id);
      const demo = t.demo!;
      const env = makeEnv(1, defaultParams(demo.params));
      expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, id)).toEqual([]);
    }
  });
});

describe('8.A4: zadania', () => {
  it('zadanie 1: suma rang ujemnych = 5, pomyłki 16, 1,9, 3 i 7', () => {
    const t = task<NumericTask>('8.A4-z1');
    expect(t.answer).toBe(5);
    expect(t.tolerance).toBe(0);
    expect(t.mistakes!.map((m) => Math.round(m.value * 10) / 10)).toEqual([16, 1.9, 3, 7]);
    expect(gradeTask(t, '5').correct).toBe(true);
    for (const wrong of ['16', '1,9', '3', '7', '4']) expect(gradeTask(t, wrong).correct, wrong).toBe(false);
    expect(richToPlain(t.explanation)).toContain('0,313');
    // niezależnie: 6 odchyleń, scipy: W− = 5, p dokładne 0,3125
    expect(wilcoxonSignedRank([1.1, -0.4, 2.3, 0.8, -1.5, 1.9], 0, { method: 'exact' }).pValue).toBeCloseTo(0.3125, 12);
  });

  it('zadanie 2: dwa błędne zdania — o zerach i o symetrii', () => {
    const t = task('8.A4-z2') as unknown as { segments: Array<{ id: string; isError: boolean }> };
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
  });

  it('zadanie 3: odpowiedź 0,5 na 20 ziarnach, odsetek po logarytmie ok. 5%', { timeout: 6 * LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.A4-z3');
    const values = t.demo.params[0].values!;
    expect(values).toEqual([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]);
    for (let seed = 1; seed <= 20; seed++) {
      const verdicts = values.map((sigma) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), sigma });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual(values.map((v) => v === 0.5));
      const env = makeEnv(seed, { sigma: 0.5 });
      const log = t.demo.readouts!(t.demo.init(env), env).find((r) => r.label.includes('logarytm'))!;
      expect(log.value!, `ziarno ${seed}`).toBeGreaterThan(0.035);
      expect(log.value!, `ziarno ${seed}`).toBeLessThan(0.065);
    }
  });

  it('zadanie 4: Wilcoxon bez zmian, test t rośnie (p 0,096 → 0,305)', () => {
    const t = task<PredictTask>('8.A4-z4');
    const env = makeEnv(1, {});
    const state = t.demo!.init(env);
    const g = gradePredict(t, 'a', state, env);
    expect(g.correct).toBe(true);
    expect(g.truthText).toBe('Wilcoxon: 0,014 → 0,014; test t: 0,096 → 0,305');
    for (const wrong of ['b', 'c', 'd']) expect(gradePredict(t, wrong, state, env).correct).toBe(false);
    const big = DEVS.map((d) => (d === 9 ? 90 : d));
    expect(wilcoxonSignedRank(big, 0).pValue).toBeCloseTo(REF.p, 12);
  });
});

describe('8.A4: szybki alarm i pułapki', () => {
  it('szybki test alarmu zgadza się z biblioteką (n = 10, 30, 50, 51, 100)', () => {
    const rng = new Rng(streamSeed(5, 1), 1);
    for (let w = 0; w < 500; w++) {
      const n = [10, 30, 50, 51, 100][w % 5];
      const d = Array.from({ length: n }, () => rng.normal(0.2, 1));
      expect(wilcoxonAlarm(d), `świat ${w}, n = ${n}`).toBe(wilcoxonSignedRank(d, 0).pValue < 0.05);
    }
  });

  it('pułapka 1: odsetek alarmów rośnie z długością ogona i z liczbą sesji, po logarytmie wraca do ok. 5%', { timeout: 3 * LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[0].demo as Demo<{ worlds: { done: number; raw: number; log: number } | null }>;
    const rate = (n: number, sigma: number): { raw: number; log: number } => {
      const env = makeEnv(1, { ...defaultParams(demo.params), n, sigma });
      const w = runAction(demo, demo.init(env), env).worlds!;
      return { raw: w.raw / w.done, log: w.log / w.done };
    };
    const r1 = rate(100, 0.1);
    const r5 = rate(100, 0.5);
    const r9 = rate(100, 0.9);
    expect(r1.raw).toBeLessThan(r5.raw);
    expect(r5.raw).toBeLessThan(r9.raw);
    expect(r9.raw).toBeGreaterThan(0.3);
    expect(r1.log).toBeGreaterThan(0.025);
    expect(r1.log).toBeLessThan(0.08);
    expect(rate(20, 0.5).raw).toBeLessThan(r5.raw);
    expect(rate(300, 0.5).raw).toBeGreaterThan(r5.raw);
  });

  it('pułapka 2: po zamianie 9,0 na 90 ms średnia 9,70, Wilcoxon i pseudomediana bez zmian, test t ≈ 0,31', () => {
    const demo = lesson.traps[1].demo!;
    const read = (wielka: boolean): Record<string, string> => {
      const env = makeEnv(1, { wielka });
      return Object.fromEntries(demo.readouts!(demo.init(env), env).map((r) => [r.label, r.text]));
    };
    const a = read(false);
    const b = read(true);
    expect(a['średnia']).toBe('1,60 ms');
    expect(b['średnia']).toBe('9,70 ms');
    expect(a['pseudomediana']).toBe('0,95 ms');
    expect(b['pseudomediana']).toBe(a['pseudomediana']);
    expect(b['wartość p: Wilcoxon']).toBe(a['wartość p: Wilcoxon']);
    expect(a['wartość p: test t']).toBe('0,096');
    expect(b['wartość p: test t']).toBe('0,305');
  });
});

describe('8.A4: piaskownica', () => {
  const sb = lesson.sandbox;
  const readouts = (params: Record<string, number | boolean>): Record<string, string> => {
    const env = makeEnv(1, { ...defaultParams(sb.params), ...params });
    return Object.fromEntries(sb.readouts!(sb.init(env), env).map((r) => [r.label, r.text]));
  };

  it('ustawienia domyślne = dane z kroków: suma 4, p 0,014 / 0,109 / 0,096, pseudomediana 0,95', () => {
    const r = readouts({});
    expect(r['suma rang ujemnych']).toBe('4');
    expect(r['wartość p: Wilcoxon']).toBe('0,014');
    expect(r['wartość p: test znaków']).toBe('0,109');
    expect(r['wartość p: test t']).toBe('0,096');
    expect(r['pseudomediana']).toBe('0,95 ms');
    expect(r['mediana']).toBe('0,95 ms');
    expect(r['średnia']).toBe('1,60 ms');
  });

  it('skrajne ustawienia nie dają NaN, a akcja liczy odsetki trzech testów', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const n of [5, 200]) {
      for (const sigma of [0, 0.9]) {
        const env = makeEnv(2, { ...defaultParams(sb.params), lekcja: false, n, sigma, shift: -1, stutter: 0.2 });
        const st = runAction(sb, sb.init(env), env);
        for (const r of sb.readouts!(st, env)) expect(r.text, `${n}/${sigma}/${r.label}`).not.toMatch(/NaN|Infinity/);
        expect(st.rates.done).toBe(1000);
      }
    }
  });

  it('bez efektu i bez ogona każdy test alarmuje w ok. 5% światów', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(3, { ...defaultParams(sb.params), lekcja: false, n: 30, sigma: 0, shift: 0, stutter: 0 });
    const r = runAction(sb, sb.init(env), env).rates as { done: number; wilcoxon: number; sign: number; t: number };
    for (const k of [r.wilcoxon, r.sign, r.t]) {
      expect(k / r.done).toBeGreaterThan(0.02);
      expect(k / r.done).toBeLessThan(0.08);
    }
  });
});

describe('8.A4: słownik i odnośniki', () => {
  it('nowe hasła w słowniku, odnośniki [[…]] w tekstach trafiają', () => {
    for (const term of ['test Wilcoxona rangowanych znaków', 'ranga ze znakiem', 'pseudomediana']) expect(findTerm(term), term).toBeDefined();
    const { env, states } = runSteps(lesson, 1);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.A4: poprawki recenzji', () => {
  it('kierunek zastępowania, rangi bez sprzeczności, cudzysłowy, filtr wersji, tytuł osi', () => {
    const { env, states } = runSteps(lesson, 1);
    const k = lesson.steps.findIndex((s) => s.id === 'symulacja');
    expect(resolveText(lesson.steps[k].what, states[k + 1], env)).toContain('Przy wielu sesjach dzwon zastępuje wypisywanie i losowanie:');
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    expect(lesson.traps[1].body).toContain('rangi pamiętają tylko kolejność odległości');
    expect(lesson.sheet.sql[0].code).toContain("AND build = '1.5'");
    const sb = lesson.sandbox;
    const e = makeEnv(1, defaultParams(sb.params));
    const titles = sb.view(sb.init(e), e).actors.flatMap((a) => (a.kind === 'axis' && a.title ? [a.title] : []));
    expect(titles).toContain('odchylenie od normy (ms)');
  });
});
