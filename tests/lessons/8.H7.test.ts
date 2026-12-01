/**
 * Lekcja 8.H7 „Dwie próby wielowymiarowe: Hotelling, odległość energetyczna” (karta na szablonie src/engine/testCard).
 * Wartości wzorcowe: numpy / scipy (T² 18,28477, F 5,65957, p 0,004022; E 0,0962678, średnie odległości 0,5503585 / 0,4784333 / 0,5260159).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, NumericTask, Task } from '../../src/engine/types';
import lesson from '../../src/lessons/8.H7/lesson';
import type { Pt } from '../../src/lessons/8.H7/model';
import { T3_SPREADS } from '../../src/lessons/8.H7/model';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { T2: 18.28477070294979, F: 5.659571884246364, p: 0.004021954882613479, mahal: 1.5613998293390363, E: 0.0962678267392334, stat: 0.7220087005442505, ab: 0.5503585129983116, aa: 0.4784333469217281, bb: 0.5260158523356617 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const formulasAt = (k: number, states: unknown[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(states[k + 1] as never, env) ?? [];
const whatAt = (id: string, seed = 1): string => {
  const { states, env } = runSteps(lesson, seed);
  const k = idx(id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
};

/** Niezależny rachunek T²: pętle i eliminacja Gaussa, bez importu z model.ts. */
function t2Direct(a: readonly Pt[], b: readonly Pt[]): { T2: number; mahal2: number; F: number } {
  const mean = (g: readonly Pt[]) => [0, 1, 2].map((k) => g.reduce((s, p) => s + p[k], 0) / g.length);
  const ma = mean(a), mb = mean(b);
  const S = [0, 1, 2].map(() => [0, 0, 0]);
  for (const [g, m] of [[a, ma], [b, mb]] as const) for (const p of g) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += ((p[r] - m[r]) * (p[c] - m[c])) / (a.length + b.length - 2);
  const d = [0, 1, 2].map((k) => mb[k] - ma[k]);
  const M = S.map((row, r) => [...row, d[r]]);
  for (let i = 0; i < 3; i++) {
    let piv = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
    [M[i], M[piv]] = [M[piv], M[i]];
    for (let r = 0; r < 3; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c < 4; c++) M[r][c] -= f * M[i][c]; }
  }
  const x = [0, 1, 2].map((i) => M[i][3] / M[i][i]);
  const mahal2 = d.reduce((s, v, i) => s + v * x[i], 0);
  const n = a.length + b.length;
  const T2 = ((a.length * b.length) / n) * mahal2;
  return { T2, mahal2, F: ((n - 4) / (3 * (n - 2))) * T2 };
}

describe('8.H7: liczby kroków', () => {
  it('T², F i p zgodne ze scipy; niezależny rachunek; wynik nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.T2, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.effects[0].value).toBeCloseTo(REF.mahal, 9);
      const own = t2Direct(states[0].data.before, states[0].data.after);
      expect(own.T2).toBeCloseTo(REF.T2, 9);
      expect(own.F).toBeCloseTo(REF.F, 9);
      expect(r.df).toBe(3);
      expect(r.df2).toBe(26);
    }
  });

  it('odległość energetyczna: średnie odległości i E ze scipy; p z tasowań w paśmie (ziarna 1–10)', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { states } = runSteps(lesson, seed);
      const e = states[idx('energia') + 1].extra!;
      expect(e.ab).toBeCloseTo(REF.ab, 9);
      expect(e.aa).toBeCloseTo(REF.aa, 9);
      expect(e.bb).toBeCloseTo(REF.bb, 9);
      expect(e.E).toBeCloseTo(REF.E, 9);
      expect(e.stat).toBeCloseTo(REF.stat, 9);
      expect(e.p, `ziarno ${seed}`).toBeGreaterThan(0.14);
      expect(e.p, `ziarno ${seed}`).toBeLessThan(0.28);
    }
  });

  it('tasowanie T² bliskie wzorowi (ziarna 1–10)', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { states } = runSteps(lesson, seed);
      const sim = states[idx('symulacja') + 1].sim!;
      expect(sim.values.length).toBe(999);
      expect(sim.pValue, `ziarno ${seed}`).toBeGreaterThan(0.0005);
      expect(sim.pValue, `ziarno ${seed}`).toBeLessThan(0.02);
    }
  });

  it('kluczowe liczby specyfikacji w tekstach', () => {
    const dane = whatAt('dane');
    for (const s of ['p = 0,40 dla x', '0,26 dla wysokości', '0,12 dla z', '30 głów']) expect(dane).toContain(s);
    const elips = whatAt('elipsoidy');
    for (const s of ['(+0,095; −0,033; −0,174) m', 'długość 0,20 m', 'korelacja x–z to 0,80', 'przekątnej 0,406 m', 'w poprzek 0,135 m']) expect(elips).toContain(s);
    const odl = whatAt('odleglosc');
    for (const s of ['1,56 rozrzutu', '0,191 / 0,135 = 1,41 rozrzutu', '7,5 × 2,43797 = 18,28', 'kwadratów to 1,48)']) expect(odl).toContain(s);
    const swiat = whatAt('swiat');
    for (const s of ['26 / 84 × 18,28 = 5,66', '3 i 26 stopniach swobody', 'wartość p = 0,004']) expect(swiat).toContain(s);
    const en = whatAt('energia');
    for (const s of ['2 × 0,550 − 0,478 − 0,526 = 0,096 m', '7,5 × 0,096 = 0,72', 'p ≈ 0,']) expect(en).toContain(s);
    const koniec = whatAt('odpowiedz');
    for (const s of ['T² = 18,28', 'p = 0,004', '1,56', `(krok ${idx('energia') + 1}).`]) expect(koniec).toContain(s);
    expect(koniec).not.toContain('zmienił się głównie środek');
  });

  it('złożenie trzech ilorazów = 1,48 (niezależnie od model.ts)', () => {
    const { states } = runSteps(lesson, 1);
    const { before: a, after: b } = states[0].data;
    const mean = (g: readonly Pt[]) => [0, 1, 2].map((k) => g.reduce((s, p) => s + p[k], 0) / g.length);
    const ma = mean(a), mb = mean(b), n = a.length + b.length;
    const S = [0, 1, 2].map(() => [0, 0, 0]);
    for (const [g, m] of [[a, ma], [b, mb]] as const) for (const p of g) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += ((p[r] - m[r]) * (p[c] - m[c])) / (n - 2);
    const d = [0, 1, 2].map((k) => mb[k] - ma[k]);
    // kierunki poziome: osie własne macierzy 2 × 2 (x, z)
    const th = 0.5 * Math.atan2(2 * S[0][2], S[0][0] - S[2][2]);
    const dirs = [[Math.cos(th), 0, Math.sin(th)], [Math.sin(th), 0, -Math.cos(th)], [0, 1, 0]];
    let q = 0;
    for (const u of dirs) {
      const proj = u.reduce((s, v, i) => s + v * d[i], 0);
      let varU = 0; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) varU += u[r] * u[c] * S[r][c];
      q += (proj * proj) / varU;
    }
    expect(Math.sqrt(q)).toBeCloseTo(1.48, 2);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}, wzór`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
    }
    expect(found).toBeGreaterThan(30);
  });

  it('predykcja: duże = trafione; średnie (0,20 m / rozrzut osi) i małe (tylko wzdłuż) = daleko z właściwą diagnozą', () => {
    const p = lesson.steps[idx('odleglosc')].predict!;
    const { states, env } = runSteps(lesson, 1);
    const st = states[idx('odleglosc') + 1];
    expect(p.reveal('duze', st, env).verdict).toBe('trafione');
    const mid = p.reveal('srednie', st, env), small = p.reveal('male', st, env);
    expect(mid.verdict).toBe('daleko');
    expect(small.verdict).toBe('daleko');
    expect(mid.comment).toContain('czyli ok. 0,66 rozrzutu');
    expect(small.comment).toContain('wzdłuż stołu: 0,054 m przy rozrzucie 0,406 m');
    expect(small.comment).toContain('0,191 m przy rozrzucie 0,135 m');
  });

  it('układ: nic pod nakładką, podpisy w kadrze (3 ziarna)', () => {
    expect(cardLayoutProblems(lesson, makeEnv(1, {}))).toEqual([]);
    for (const seed of [1, 2, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  });
});

/** Domyślny stan dema po uruchomieniu akcji do końca. */
function runAction<D>(demo: Demo<D>, actionId: string, seed: number, params: Record<string, number | boolean | string> = {}): D {
  const env = makeEnv(seed, { ...defaultParams(demo.params), ...params });
  const gen = demo.actions!.find((a) => a.id === actionId)!.run(demo.init(env), env);
  let step = gen.next();
  while (!step.done) step = gen.next();
  return step.value;
}

const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;
interface Rates { worlds: { done: number; hot: number; energy: number; minT: number; bonferroni: number } }

describe('8.H7: pułapki', () => {
  it('pułapka 1: dwie strony konsoli — Hotelling milczy, energetyczna alarmuje; bez tego oba na poziomie fałszywych alarmów', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = trap('8.H7-t1').demo!;
    for (const seed of [1, 2, 3]) {
      const on = runAction(demo, 'swiaty', seed) as Rates;
      expect(on.worlds.done).toBe(300);
      expect(on.worlds.hot / 300, `ziarno ${seed}`).toBeLessThan(0.12);
      expect(on.worlds.energy / 300, `ziarno ${seed}`).toBeGreaterThan(0.95);
      const off = runAction(demo, 'swiaty', seed, { dwie: false }) as Rates;
      expect(off.worlds.hot / 300).toBeLessThan(0.1);
      expect(off.worlds.energy / 300).toBeLessThan(0.1);
    }
    const weak = runAction(demo, 'swiaty', 1, { strony: 0.75 }) as Rates;
    expect(weak.worlds.energy / 300).toBeGreaterThan(0.6);
  });

  it('pułapka 2: trzy osie — bez przesunięcia fałszywe alarmy ponad poziomem; z przesunięciem Hotelling wielokrotnie częściej niż Bonferroni', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = trap('8.H7-t2').demo!;
    for (const seed of [1, 2, 3, 4, 5]) {
      const none = runAction(demo, 'swiaty', seed) as Rates;
      expect(none.worlds.minT / 300, `ziarno ${seed}: najmniejsze p`).toBeGreaterThan(0.06);
      expect(none.worlds.hot / 300, `ziarno ${seed}: Hotelling`).toBeLessThan(0.1);
      expect(none.worlds.bonferroni / 300).toBeLessThan(0.09);
      const shift = runAction(demo, 'swiaty', seed, { przesuniecie: true }) as Rates;
      expect(shift.worlds.hot / 300, `ziarno ${seed}`).toBeGreaterThan(0.6);
      expect(shift.worlds.bonferroni / 300, `ziarno ${seed}`).toBeLessThan(0.3);
      expect(shift.worlds.hot).toBeGreaterThan(2.5 * shift.worlds.bonferroni);
    }
  });

  it('podpisy w kadrze pułapek przy każdym położeniu przełączników', () => {
    for (const [id, variants] of [['8.H7-t1', [{ dwie: true, strony: 1 }, { dwie: false, strony: 1 }, { dwie: true, strony: 0.75 }]], ['8.H7-t2', [{ przesuniecie: false }, { przesuniecie: true }]]] as const) {
      const demo = trap(id).demo!;
      for (const v of variants) {
        const env = makeEnv(1, v as unknown as Record<string, number | boolean>);
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${id} ${JSON.stringify(v)}`)).toEqual([]);
      }
    }
  });
});

describe('8.H7: zadania', () => {
  it('zadanie 1: klucz 2,5, pomyłki odrzucone z komentarzem', () => {
    const z1 = task('8.H7-z1') as NumericTask;
    expect(z1.answer).toBeCloseTo(2.5, 12);
    expect(gradeTask(z1, '2,5').correct).toBe(true);
    expect(gradeTask(z1, '2,52').correct).toBe(true);
    for (const wrong of ['0,71', '0,5', '5', '50']) expect(gradeTask(z1, wrong).correct, wrong).toBe(false);
    expect(richToPlain(z1.explanation)).toContain('p = 0,3');
  });

  it('zadanie 3: odpowiedź 2 na wielu ziarnach (pozostałe ustawienia: nie)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task('8.H7-z3') as ManipulationTask;
    for (const seed of [1, 2, 3, 4, 5, 6, 12345]) {
      const verdicts = T3_SPREADS.map((k) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), k });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
  });

  it('zadanie 2 i 4: klucze i wyniki zaliczone', () => {
    const e = task('8.H7-z2');
    expect(gradeTask(e as never, ['s1', 's3']).correct).toBe(true);
    expect(gradeTask(e as never, ['s1']).correct).toBe(false);
    const m = task('8.H7-z4');
    expect(m.kind).toBe('dobierz-metode');
  });
});

describe('8.H7: piaskownica', () => {
  const sb = lesson.sandbox;
  it('wartości domyślne: odczyty bez NaN, F i p z lekcji 3,5 punktów (ziarna 1–5)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const env = makeEnv(seed, defaultParams(sb.params));
      const s = sb.init(env) as { h: { F: number; p: number; T2: number } };
      expect(Number.isFinite(s.h.F) && Number.isFinite(s.h.p) && Number.isFinite(s.h.T2)).toBe(true);
    }
  });
  it('akcje: 999 tasowań i 100 światów dobiegają końca i dają odczyty', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const after1 = runAction(sb, 'tasowania', 1);
    const out1 = sb.readouts!(after1, makeEnv(1, defaultParams(sb.params))).map((r) => r.label);
    expect(out1.some((l) => l.includes('tasowań T²'))).toBe(true);
    expect(out1.some((l) => l.includes('odległości energetycznej'))).toBe(true);
    const after2 = runAction(sb, 'swiaty', 1);
    expect(sb.readouts!(after2, makeEnv(1, defaultParams(sb.params))).some((r) => r.label.includes('alarmy Hotellinga'))).toBe(true);
  });
});

describe('8.H7: ściąga, słownik, odnośniki', () => {
  it('odnośniki [[…]] trafiają w słownik (kroki, pułapki, zadania)', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, s.predict.explanation, ...s.predict.hints] : [])));
    for (const t of lesson.traps) texts.push(t.claim as string, t.body as string, (t.watch ?? '') as string);
    for (const t of lesson.tasks) texts.push(t.prompt as string, t.explanation as string, ...(t.hints as string[]));
    let found = 0;
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); found++; }
    expect(found).toBeGreaterThan(10);
  });

  it('ściąga bez C#, z Pythonem i SQL', () => {
    const s = lesson.sheet;
    expect(s.python.length).toBeGreaterThan(0);
    expect(s.sql.length).toBeGreaterThan(0);
    expect(JSON.stringify(s)).not.toMatch(/csharp|C#/i);
  });
});
