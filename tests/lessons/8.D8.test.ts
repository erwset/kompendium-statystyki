/**
 * Lekcja 8.D8 „Test chi-kwadrat niezależności (tabela dowolna)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy: chi2_contingency(correction=False), contingency.association('cramer'), norm.ppf;
 * światy bez związku — 100 000 tabel scipy.stats.random_table (28,8% / 4,0%).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask } from '../../src/engine/types';
import lesson, { PREDICT_EXPECTED, PREDICT_RESIDUALS } from '../../src/lessons/8.D8/lesson';
import { alarmRates, shuffleTable } from '../../src/lessons/8.D8/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = {
  chi: 35.4,
  p: 3.844406269652035e-7,
  v: 0.17175564037317667,
  crit: 9.487729036781154,
  bonf: 2.7729212946086634,
  adj: [5, -3.2733, -2.5, -1, 1.0911, 0, -4.899, 2.6726, 3.0619],
};
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const plain = (t: string): string => t.replace(/[  ]/g, ' ');

describe('8.D8: liczby kroków', () => {
  it('wynik testu = scipy, niezależny od ziarna; przeliczenie inną drogą (z surowej tabeli)', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.chi, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect(r.df).toBe(4);
      const t = states[0].data.table;
      const rows = t.map((row) => row.reduce((a, b) => a + b, 0));
      const cols = t[0].map((_, j) => t.reduce((a, row) => a + row[j], 0));
      const n = rows.reduce((a, b) => a + b, 0);
      let x = 0;
      const adj: number[] = [];
      for (let i = 0; i < t.length; i++) for (let j = 0; j < t[0].length; j++) {
        const e = (rows[i] * cols[j]) / n;
        x += (t[i][j] - e) ** 2 / e;
        adj.push((t[i][j] - e) / Math.sqrt(e * (1 - rows[i] / n) * (1 - cols[j] / n)));
      }
      expect(x).toBeCloseTo(REF.chi, 9);
      adj.forEach((a, k) => expect(a).toBeCloseTo(REF.adj[k], 3));
      expect(Math.sqrt(x / (n * 2))).toBeCloseTo(REF.v, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3; podpowiedzi)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const seed of [1, 2, 3]) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) {
      for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
      found += expectArithmetic(richToPlain(t.explanation), `${t.id}: wyjaśnienie`);
    }
    const z1 = task<NumericTask>('8.D8-z1');
    for (const s of z1.solution) found += expectArithmetic(richToPlain(s), 'z1: rozwiązanie');
    for (const seg of task<FindErrorTask>('8.D8-z2').segments) found += expectArithmetic(richToPlain(seg.why), 'z2: why');
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => plain(richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)));
    expect(text('dane')).toContain('słaby 62,5% / 22,5% / 15,0%');
    expect(text('oczekiwane')).toContain('240 × 300 / 600 = 120;');
    expect(text('oczekiwane')).toContain('120 × 300 / 600 = 60.');
    expect(text('oczekiwane')).toContain('słaby 120 / 72 / 48; średni 120 / 72 / 48; mocny 60 / 36 / 24.');
    expect(text('wklady')).toContain('7,5 + 4,5 + 3,0 + 0,3 + 0,5 + 0,0 + 9,6 + 4,0 + 6,0 = 35,4.');
    expect(text('stopnie')).toContain('(wiersze − 1) × (kolumny − 1) = (3 − 1) × (3 − 1) = 4.');
    expect(text('stopnie')).not.toContain('= 2 × 2 = 4');
    expect(text('swiat')).toContain('9,49;');
    expect(text('swiat')).toContain('p = 3,8 × 10⁻⁷,');
    expect(text('swiat')).toContain('najmniejsza to 24.');
    expect(text('reszty')).toContain('30 / 6,00 = 5,00.');
    expect(text('reszty')).toContain('−24 / 4,90 = −4,90.');
    expect(text('reszty')).toContain('to 2,77.');
    expect(text('reszty')).toContain('Przekraczają go: słaby/pamięć (+5,00), mocny/pamięć (−4,90), słaby/GPU (−3,27) i mocny/sieć (+3,06).');
    expect(text('sila')).toContain('V = √0,0295 = 0,17.');
    expect(text('odpowiedz')).toContain('słaby sprzęt ma nadmiar awarii pamięci (+5,00) i niedobór awarii GPU (−3,27); mocny sprzęt ma niedobór awarii pamięci (−4,90) i nadmiar awarii sieci (+3,06)');
    expect(text('odpowiedz')).not.toContain('mocny/GPU');
  });

  it('symulacja: 9 999 tasowań, średnia ≈ 4, nic nie dochodzi do 35,4 (3 ziarna)', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(9999);
      let m = 0;
      for (const v of sim.values) m += v;
      expect(m / sim.values.length).toBeGreaterThan(3.85);
      expect(m / sim.values.length).toBeLessThan(4.15);
      expect(sim.extreme).toBe(0);
      expect(sim.pValue).toBeCloseTo(1e-4, 12);
    }
  });

  it('światy bez związku: odsetek tabel z resztą ponad 1,96 i 2,77 bliski offline (2 000 tasowań)', () => {
    const rng = makeEnv(7, {}).rng(99);
    let plainHits = 0;
    let bonf = 0;
    const W = 2000;
    for (let w = 0; w < W; w++) {
      const t = shuffleTable([240, 240, 120], [300, 180, 120], rng);
      const rows = t.map((r) => r.reduce((a, b) => a + b, 0));
      const cols = t[0].map((_, j) => t.reduce((a, r) => a + r[j], 0));
      let top = 0;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const e = (rows[i] * cols[j]) / 600;
        top = Math.max(top, Math.abs((t[i][j] - e) / Math.sqrt(e * (1 - rows[i] / 600) * (1 - cols[j] / 600))));
      }
      if (top > 1.959964) plainHits++;
      if (top > REF.bonf) bonf++;
    }
    expect(Math.abs(plainHits / W - 0.288)).toBeLessThan(0.035);
    expect(Math.abs(bonf / W - 0.04)).toBeLessThan(0.017);
  });

  it('predykcje w krokach: 60 trafione, nazwane pomyłki daleko; reszty — „ok. 29%”', () => {
    const p = lesson.steps[idx('oczekiwane')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_EXPECTED);
    const { env, states } = runSteps(lesson, 1);
    const st = states[idx('oczekiwane')];
    expect(p.reveal(60, st, env).verdict).toBe('trafione');
    expect(p.reveal(57, st, env).verdict).toBe('blisko');
    for (const w of [36, 40, 67, 100]) expect(p.reveal(w, st, env).verdict, String(w)).toBe('daleko');
    const q = lesson.steps[idx('reszty')].predict as PredictTask;
    expect(q.id).toBe(PREDICT_RESIDUALS);
    expect(q.reveal('b', st, env).verdict).toBe('trafione');
    expect(q.reveal('a', st, env).verdict).toBe('daleko');
    expect(plain(q.reveal('a', st, env).truthText)).toBe('ok. 29% tabel');
  });

  it('nakładka: wiersze karty ≤ 20 znaków na końcu', () => {
    const { views } = runSteps(lesson, 1);
    const last = views[views.length - 1].overlays![0] as { rows: Array<{ cells: Array<{ text: string }> }> };
    const texts = last.rows.map((r) => plain(r.cells[0].text));
    for (const t of texts) expect(t.length, t).toBeLessThanOrEqual(20);
    expect(texts).toContain('chi² = 35,4');
    expect(texts).toContain('p = 3,8 × 10⁻⁷');
    expect(texts).toContain('V = 0,17');
    expect(texts).toContain('p ≤ 0,0001');
  });
});

describe('8.D8: zadania', () => {
  it('zadanie 1: chi-kwadrat 6,25, pomyłki rozpoznane', () => {
    const z1 = task<NumericTask>('8.D8-z1');
    expect(z1.answer).toBeCloseTo(6.25, 9);
    expect(gradeTask(z1, '6,25').correct).toBe(true);
    expect(gradeTask(z1, '6,3').correct).toBe(true);
    for (const w of ['5', '10', '12,5']) expect(gradeTask(z1, w).correct, w).toBe(false);
    expect(z1.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([10, 5]);
    expect(plain(z1.explanation)).toContain('p = 0,044, a V Craméra = 0,20.');
  });

  it('zadanie 2: V ≈ 0,04 i próg 2,87 dla 12 komórek', () => {
    const z2 = task<FindErrorTask>('8.D8-z2');
    expect(z2.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
    expect(plain(z2.segments[2].why)).toContain('= 0,04');
    expect(plain(z2.segments[3].why)).toContain('ok. 2,87');
    expect(plain(z2.segments[1].text)).toContain('p = 0,001.');
  });

  it('zadanie 3: odpowiedź 5 na dwóch ziarnach; przy 1 awarii na gracza ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task<ManipulationTask>('8.D8-z3');
    for (const seed of [1, 2]) {
      const rates = alarmRates(makeEnv(seed, {}));
      expect(rates[0], `ziarno ${seed}`).toBeGreaterThan(0.035);
      expect(rates[0]).toBeLessThan(0.065);
      expect(rates[1]).toBeLessThan(0.085);
      expect(rates[2]).toBeGreaterThan(0.12);
      const ok = [1, 2, 5, 10, 20].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(z3.demo.params), naGracza: v });
        return gradeManipulation(z3, z3.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
  });

  it('zadanie 4: nowe dane (Taras × mocny = 18), nazwane pomyłki daleko, odpowiedzi nie ma w krokach', () => {
    const z4 = task<PredictTask>('8.D8-z4');
    const env = makeEnv(1, {});
    const st = z4.demo!.init(env);
    expect(z4.reveal(18, st, env).verdict).toBe('trafione');
    expect(z4.reveal(16, st, env).verdict).toBe('blisko');
    for (const w of [33.3, 20, 30]) expect(z4.reveal(w, st, env).verdict, String(w)).toBe('daleko');
    expect(plain(z4.prompt)).toContain('słaby 120, średni 120, mocny 60 sesji; na Tarasie startowało 90 z 300 sesji.');
    expect(plain(z4.hints[2])).toBe('0,3 × 60 = 18');
    const { env: e1, states } = runSteps(lesson, 1);
    const stepTexts = lesson.steps.map((s, k) => plain(richToPlain(resolveText(s.what, states[k + 1], e1)))).join(' ');
    expect(stepTexts).not.toContain('Taras');
  });

  it('odczyt p przy p = 0 nie psuje napisu', () => {
    const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), n: 60000, sila: 1 });
    const ro = lesson.sandbox.readouts!(lesson.sandbox.init(env), env).find((r) => r.label === 'wartość p (krzywa)')!;
    expect(ro.text).toBe('< 10⁻³⁰⁰');
  });
});

describe('8.D8: układ, animacje i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('animacje: ciągłość, klatka < 8 ms', () => {
    const { states, env } = runSteps(lesson, 1);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
  });

  it('podpisy w kadrze: kroki, klatki animacji, piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env, views } = runSteps(lesson, 1);
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      for (const t of [0.05, 0.5, 0.95]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
    });
    const sb = lesson.sandbox;
    const corners: Array<Record<string, number | boolean>> = [
      {},
      { n: 60, naGracza: 20, mocny: 0.1 },
      { n: 60000, sila: 1, mocny: 0.6 },
      { n: 60000, scal: true, sila: 0 },
      { n: 150, rho: 0.5, naGracza: 10, scal: true },
    ];
    for (const c of corners) {
      const e = makeEnv(1, { ...defaultParams(sb.params), ...c });
      const s = sb.init(e);
      expect(labelProblems(sb.view(s, e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(c))).toEqual([]);
      for (const r of sb.readouts!(s, e)) expect(r.text, r.label).not.toMatch(/NaN|Infinity|undefined/);
    }
    const grids: Record<string, Array<Record<string, number | boolean | string>>> = {
      'male-p': [{ tabela: 'awarie', razy: 1 }, { tabela: 'strefy', razy: 20 }, { tabela: 'awarie', razy: 20 }],
      reszty: [{}],
      gracze: [{ naGracza: 1 }, { naGracza: 20 }],
    };
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      for (const g of grids[trap.id]) {
        const e = makeEnv(1, { ...defaultParams(d.params), ...g });
        expect(labelProblems(d.view(d.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(g)}`)).toEqual([]);
      }
    }
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: { init: (e: ReturnType<typeof makeEnv>) => unknown; view: (s: unknown, e: ReturnType<typeof makeEnv>) => never; params: never[] } }).demo;
      if (!demo) continue;
      const e = makeEnv(1, defaultParams(demo.params));
      expect(labelProblems(demo.view(demo.init(e), e), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
    }
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => {
      texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env));
      if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    });
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body);
    let n = 0;
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); n++; }
    expect(n).toBeGreaterThan(10);
  });
});
