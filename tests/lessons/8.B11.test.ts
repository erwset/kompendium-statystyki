/**
 * Lekcja 8.B11 „Test chi-kwadrat 2×2” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy: chi2_contingency (z poprawką i bez), fisher_exact; rzeczywiste alfa — wyliczenie wszystkich tabel.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, OrderTask, PredictTask } from '../../src/engine/types';
import lesson, { PREDICT_EXPECTED } from '../../src/lessons/8.B11/lesson';
import { actualAlpha } from '../../src/lessons/8.B11/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { chi: 5.305039787798409, p: 0.02126381399283794, chiY: 5.129678750368406, pY: 0.023520080503418774, fisher: 0.02347346026527763 };
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);

describe('8.B11: liczby kroków', () => {
  it('wynik testu = scipy (bez poprawki), niezależny od ziarna; przeliczenie inną drogą', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.chi, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      const d = states[0].data;
      const t = [[d.kBefore, d.nBefore - d.kBefore], [d.kAfter, d.nAfter - d.kAfter]];
      const n = d.nBefore + d.nAfter;
      let x = 0;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const e = ((t[i][0] + t[i][1]) * (t[0][j] + t[1][j])) / n;
        x += (t[i][j] - e) ** 2 / e;
      }
      expect(r.statistic).toBeCloseTo(x, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const seed of [1, 2, 3]) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/ /g, ' ');
    expect(text('oczekiwane')).toContain('3 000 × 780 / 6 000 = 390;');
    expect(text('oczekiwane')).toContain('3 000 × 5 220 / 6 000 = 2 610.');
    expect(text('wklady')).toContain('900 / 390 + 900 / 2 610 + 900 / 390 + 900 / 2 610 = 5,305.');
    expect(text('swiat')).toContain('= 0,0213.');
    expect(text('swiat')).toContain('= 5,305 —');
    expect(text('yates')).toContain('= 5,130, p = 0,0235.');
    expect(text('efekt')).toContain('o 2,0 punktu procentowego');
    expect(text('efekt')).toContain('= 0,86.');
    expect(text('efekt')).toContain('wyniosłaby 53,050.');
    expect(text('odpowiedz')).toContain('χ² = 5,305, czyli z do kwadratu, p = 0,0213 (scipy z poprawką Yatesa: 0,0235).');
    const yates = states.at(-1)!;
    expect(yates.result.statistic).toBeCloseTo(REF.chi, 9);
  });

  it('symulacja: tasowanie daje p bliskie Fisherowi (2 ziarna)', () => {
    for (const seed of [1, 2]) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(2000);
      expect(Math.abs(sim.pValue - REF.fisher)).toBeLessThan(0.012);
    }
  });

  it('predykcja kroku 2: 390 trafione, 360 i 420 daleko', () => {
    const p = lesson.steps[idx('oczekiwane')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_EXPECTED);
    const { env, states } = runSteps(lesson, 1);
    const st = states[idx('oczekiwane')];
    expect(p.reveal(390, st, env).verdict).toBe('trafione');
    expect(p.reveal(385, st, env).verdict).toBe('blisko');
    expect(p.reveal(360, st, env).verdict).toBe('daleko');
    expect(p.reveal(420, st, env).verdict).toBe('daleko');
  });

  it('rzeczywisty odsetek fałszywych alarmów (wyliczenie, specyfikacja)', () => {
    const want: Array<[number, number, number]> = [[10, 0.0371133113403923, 0.011876875166213859], [20, 0.05325606475086181, 0.021386683106125678], [40, 0.04836893389696349, 0.027642005256438514]];
    for (const [n, plain, yates] of want) {
      expect(actualAlpha(n, 0.3, false)).toBeCloseTo(plain, 6);
      expect(actualAlpha(n, 0.3, true)).toBeCloseTo(yates, 6);
    }
  });
});

describe('8.B11: zadania', () => {
  it('zadanie 1: χ² = 4, pomyłki rozpoznane', () => {
    const z1 = task<NumericTask>('8.B11-z1');
    expect(z1.answer).toBeCloseTo(4, 9);
    expect(gradeTask(z1, '4').correct).toBe(true);
    expect(gradeTask(z1, '4,0').correct).toBe(true);
    for (const w of ['3,2', '2', '1,6', '3,52']) expect(gradeTask(z1, w).correct, w).toBe(false);
    expect(z1.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([3.52, 3.2, 2, 1.6]);
  });

  it('zadanie 3: poprawne dokładnie tabele ze specyfikacji', () => {
    const z3 = task<ManipulationTask>('8.B11-z3');
    const ok: string[] = [];
    for (let a = 0; a <= 10; a++) for (let b = 0; b <= 10; b++) {
      const env = makeEnv(1, { ...defaultParams(z3.demo.params), kB: a, kA: b });
      if (gradeManipulation(z3, z3.demo.init(env), env).ok) ok.push(`${a},${b}`);
    }
    // 12 tabel łamie założenie; tabela 1 i 6 (i lustrzana) jest w pułapkach, więc zadanie jej nie przyjmuje
    expect(ok).toEqual(['0,4', '2,7', '3,8', '4,0', '4,9', '6,10', '7,2', '8,3', '9,4', '10,6']);
    expect(z3.prompt).toContain('inną niż 1 i 6 awarii z pułapek (jest ich jeszcze 10)');
    expect(z3.hints[2]).toContain('Na przykład 2 awarie przed i 7 po.');
    for (const [a, b] of [[1, 6], [6, 1]]) {
      const env = makeEnv(1, { ...defaultParams(z3.demo.params), kB: a, kA: b });
      expect(gradeManipulation(z3, z3.demo.init(env), env).status).toBe('Tę tabelę znasz z pułapki — znajdź inną.');
    }
    const trap3 = lesson.traps[2].demo!;
    expect(defaultParams(trap3.params)).toEqual(defaultParams(z3.demo.params));
  });

  it('zadanie 5: sześć kroków, warunek sprawdzany razem z oczekiwanymi', () => {
    const z5 = task<OrderTask>('8.B11-z5');
    expect(z5.items.map((i) => i.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'g']);
    expect(z5.explanation).not.toContain('na końcu');
  });

  it('jedna wielkość = jedna liczba miejsc: p z poprawką i p Fishera z 4 miejscami, χ² z 3', () => {
    const plain = (t: string): string => t.replace(/[\u00a0\u202f]/g, ' ');
    expect(plain(lesson.traps[1].body)).toContain('p = 0,0213 bez poprawki i 0,0235 z poprawką');
    const env = makeEnv(1, defaultParams(lesson.sandbox.params));
    const out = lesson.sandbox.readouts!(lesson.sandbox.init(env), env);
    expect(out.find((r) => r.label.startsWith('p Fishera'))!.text).toBe('0,0235');
    const yEnv = makeEnv(1, { ...defaultParams(lesson.traps[1].demo!.params), yates: true });
    const y = lesson.traps[1].demo!;
    expect(y.readouts!(y.init(yEnv), yEnv).find((r) => r.label === 'p z poprawką')!.text).toBe('0,0235');
    const times = task<ChoiceTask>('8.B11-z2');
    expect(times.options.find((o) => o.id === 'razy')!.why).toContain('5,305 → 53,050');
    expect(times.options.find((o) => o.id === 'pierwiastek')!.text).toBe('Wzrośnie mniej więcej 3,2 raza (pierwiastek z 10).');
  });
});

describe('8.B11: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [1, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const corners: Array<Record<string, number | boolean>> = [
      { kB: 0, nB: 1, kA: 0, nA: 1 },
      { kB: 5000, nB: 5000, kA: 0, nA: 5000, yates: true },
      { kB: 1, nB: 10, kA: 6, nA: 10, procenty: true },
      { kB: 420, nB: 3000, kA: 360, nA: 3000, procenty: true, yates: true },
      { kB: 4000, nB: 100, kA: 1, nA: 5000 },
    ];
    for (const c of corners) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...c });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(c))).toEqual([]);
      for (const r of sb.readouts!(sb.init(env), env)) expect(r.text, r.label).not.toMatch(/NaN|Infinity/);
    }
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      const grids: Array<Record<string, unknown>> = trap.id === 'procenty' ? [{ zapis: 'liczby' }, { zapis: 'procenty' }, { zapis: 'razy' }]
        : trap.id === 'yates' ? [{ yates: false, mala: false }, { yates: true, mala: true }, { yates: true, mala: false }]
        : [{ kB: 0, kA: 0 }, { kB: 10, kA: 10 }, { kB: 0, kA: 10 }, { kB: 1, kA: 6 }];
      for (const g of grids) {
        const env = makeEnv(1, { ...defaultParams(d.params), ...(g as Record<string, number | boolean | string>) });
        expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(g)}`)).toEqual([]);
        for (const r of d.readouts!(d.init(env), env)) expect(r.text, `${trap.id} ${r.label}`).not.toMatch(/NaN|Infinity/);
      }
    }
    const z3 = task<ManipulationTask>('8.B11-z3');
    for (const g of [{ kB: 0, kA: 10 }, { kB: 3, kA: 5 }]) {
      const env = makeEnv(1, { ...defaultParams(z3.demo.params), ...g });
      expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 ${JSON.stringify(g)}`)).toEqual([]);
    }
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
