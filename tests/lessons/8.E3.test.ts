/**
 * Lekcja 8.E3 „Test Andersona–Darlinga” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe: Python (numpy/scipy) — A², D i p KS z scipy, rozbicie A² z całkowania numerycznego wzoru całkowego,
 * moc i odsetki alarmów z symulacji (200 000 światów).
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { CardState } from '../../src/engine/testCard';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, TableOverlay, Task } from '../../src/engine/types';
import lesson from '../../src/lessons/8.E3/lesson';
import { sheet as authorSheet } from '../../src/lessons/8.E3/sheet';
import { normalCdf } from '../../src/stats/prob';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

type St = CardState<{ loads: number[] }>;
const REF = { a2: 3.215913835880343, d: 0.1485648023246008, pKs: 0.309059426906498, pieces: [0.0480591, 1.4379964, 1.7298584], pAd: 0.0216 };
const ANSWERS = { '8.E3-p-ogon': 'b' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const finish = <D,>(gen: Generator<D, D, void>): D => {
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
};
const textOf = (id: string, seed = 1): string => {
  const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
  const k = idx(id);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
};

describe('8.E3: liczby kroków', () => {
  it('A² z innej drogi (pętla po surowych danych) zgadza się z wynikiem i ze scipy; nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      const xs = [...(states[0] as St).data.loads].sort((a, b) => a - b);
      const n = xs.length;
      const u = xs.map((x) => normalCdf(Math.log(x), Math.log(3.5), 0.4));
      let s = 0;
      for (let i = 0; i < n; i++) s += (2 * (i + 1) - 1) * (Math.log(u[i]) + Math.log(1 - u[n - 1 - i]));
      expect(r.statistic).toBeCloseTo(-n - s / n, 9);
      expect(r.statistic).toBeCloseTo(REF.a2, 9);
      const pieces = (r.details as { pieces: number[] }).pieces;
      pieces.forEach((v, k) => expect(v).toBeCloseTo(REF.pieces[k], 5));
      expect(pieces[0] + pieces[1] + pieces[2]).toBeCloseTo(r.statistic, 9);
      expect(Math.abs(r.pValue - REF.pAd)).toBeLessThan(0.001);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    expect(textOf('dane')).toContain('D = 0,149 (14,9 punktu procentowego) w 6,2 s, p = 0,31');
    expect(textOf('dane')).toContain('4 z 40 (10%)');
    expect(textOf('waga')).toContain('1 / (0,5 × (1 − 0,5)) = 4, przy 90% to 11,1, przy 99% to 101.');
    const miara = textOf('miara');
    expect(miara).toContain('= 0,05 (dolne 10% osi dystrybuanty) + 1,44 (środek) + 1,73 (górne 10%) = 3,22.');
    expect(textOf('wzor')).toContain('= 3,22.');
    expect(textOf('swiat')).toContain('powyżej 2,49 tylko w 5% prób');
    expect(textOf('swiat')).toContain('A² = 3,22 leży za tą granicą');
    expect(textOf('swiat')).toContain('p = 0,021 (z rozkładu granicznego A², czyli krzywej dla bardzo wielu danych; przy 40 ładowaniach prawie takiej samej).');
    expect(textOf('odpowiedz')).toContain('4 z 40 ładowań trwają ponad 8,88 s zamiast 1%');
    expect(textOf('swiat')).toContain('D = 0,21');
    expect(textOf('efekt')).toContain('4 z 40 ładowań (10%) trwają ponad 8,88 s, a specyfikacja dopuszcza 1%, czyli 10 razy mniej');
    expect(textOf('efekt')).toContain('KS wykrywa to w ok. 15% prób, a AD w ok. 33%');
    expect(textOf('odpowiedz')).toContain('A² = 3,22, p = 0,021');
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const why = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));
    expect(why('waga')).toContain('25 razy większa');
    expect(why('miara')).toContain('54% całego wyniku');
    expect(why('dane')).toContain('10% − 1% = 9 punktów procentowych');
    expect(why('dane')).toContain('jakie przy 40 ładowaniach daje samo losowanie: typowe D to ok. 0,13, a nasz największy odstęp (14,9 punktu procentowego przy 6,2 s) mieści się w tym zakresie.');
    expect(lesson.traps[1].demo!.intro).toContain('Te same 40 ładowań co w krokach.');
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('mediana wyszła 3,95 s');
    expect(q).toContain('4 ładowania trwały 9,3; 11,0; 13,1 i 13,7 s');
    expect(q).toContain('p = 0,31');
  });

  it('wzór roboczy i wzory wag: wyniki z pokazanych składników', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const lines = (id: string): string[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map(numbersLine);
    expect(lines('waga')).toEqual(['1 / ( 0,5 × ( 1 − 0,5 ) ) = 4', '1 / ( 0,9 × ( 1 − 0,9 ) ) = 11,1', '1 / ( 0,99 × ( 1 − 0,99 ) ) = 101']);
    expect(lines('miara')[0]).toBe('0,05 + 1,44 + 1,73 = 3,22');
    expect(lines('wzor')[0]).toMatch(/^− 40 − \( −1.728,\d\d \) \/ 40 = 3,22$/);
    expect(lines('dane')[0]).toBe('0,924 − 0,775 = 0,149');
  });

  it('karta testu wypełnia się krok po kroku; wartości wierszy mają najwyżej 20 znaków', () => {
    for (const seed of [1, 2]) {
      const { views } = runSteps(lesson, seed, {}, ANSWERS);
      const rows = views.map((v) => (v.overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text));
      const filled = rows.map((r) => r.filter((t) => t !== '…').length);
      for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
      expect(filled[filled.length - 1]).toBe(8);
      for (const t of rows.flat()) expect(t.length, t).toBeLessThanOrEqual(20);
    }
    const last = (runSteps(lesson, 1, {}, ANSWERS).views.at(-1)!.overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    expect(last[1]).toBe('40 ład.; KS p = 0,31');
    expect(last[2]).toBe('A² = 3,22');
    expect(last[6]).toBe('4 z 40 > p99');
  });

  it('symulacja: 10 000 losowań, p bliskie dokładnemu (ziarna 1–3)', () => {
    for (const seed of [1, 2, 3]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(Math.abs(sim.pValue - REF.pAd)).toBeLessThan(0.007);
    }
  });
});

describe('8.E3: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: piaskownica na skrajach, pułapki, scena zadania 3', () => {
    const sb = lesson.sandbox as Demo<unknown>;
    for (const n of [10, 40, 2000]) {
      for (const fit of ['none', 'both']) for (const mult of [1, 5]) {
        const env = makeEnv(1, { ...defaultParams(sb.params), n, fit, mult, share: 0.3, shift: 0.3 });
        expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica n=${n} ${fit} ×${mult}`)).toEqual([]);
      }
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo as Demo<unknown>;
      const grids = trap.id === '8.E3-t1' ? [{ share: 0, shift: 0 }, { share: 0.3, shift: 0.3 }, { share: 0.1, shift: -0.3 }] : [{ rozbicie: false }, { rozbicie: true }];
      for (const g of grids) {
        const env = makeEnv(1, { ...defaultParams(demo.params), ...g });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(g)}`)).toEqual([]);
      }
    }
    const z3 = task<ManipulationTask>('8.E3-z3');
    for (const fit of [0, 1, 2, 3]) {
      const env = makeEnv(1, { fit });
      expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3 ${fit}`)).toEqual([]);
    }
  });
});

describe('8.E3: predykcja i zadania', () => {
  it('predykcja: ogon trafiony, środek (typowa pomyłka) „daleko”, najkrótsze „daleko”', () => {
    const p = lesson.steps[0].predict as PredictTask;
    for (const seed of [1, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      expect(p.reveal('b', states[1], env).verdict).toBe('trafione');
      expect(p.reveal('a', states[1], env).verdict).toBe('daleko');
      expect(p.reveal('c', states[1], env).verdict).toBe('daleko');
      expect(richToPlain(p.reveal('a', states[1], env).comment)).toContain('do 13 punktów procentowych');
      expect(richToPlain(p.reveal('a', states[1], env).comment)).toContain('największy odstęp całej osi: 14,9 punktu procentowego przy 6,2 s');
    }
  });

  it('zadanie 1: A² = 0,55, pomyłki −6,55 / 5,08 / 3,55 odrzucone z komunikatem', () => {
    const t = task<NumericTask>('8.E3-z1');
    expect(t.answer).toBeCloseTo(0.5494, 3);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([-6.55, 5.08, 3.55]);
    expect(gradeTask(t, '0,55').correct).toBe(true);
    expect(gradeTask(t, '0,56').correct).toBe(true);
    for (const w of ['−6,55', '5,08', '3,55']) expect(gradeTask(t, w).correct).toBe(false);
    expect(t.prompt).toContain('ln 0,03 = −3,507');
    expect(t.solution.join(' ')).toContain('Suma par = −5,810 + (−4,158) + (−0,675) = −10,643.');
  });

  it('zadanie 2: dwa błędne zdania — parametry z danych i wniosek o medianie', () => {
    const t = task<FindErrorTask>('8.E3-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's4']);
    expect(t.samples.correct).toEqual(['s1', 's4']);
  });

  it('zadanie 3: odpowiedź „tylko mediana” na kilku ziarnach, odsetki bliskie offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.E3-z3');
    for (const seed of [1, 2, 3, 12345]) {
      const verdicts = [0, 1, 2, 3].map((fit) => {
        const env = makeEnv(seed, { fit });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false]);
      const rates = [0, 1, 2, 3].map((fit) => {
        const env = makeEnv(seed, { fit });
        return t.demo.readouts!(t.demo.init(env), env)[0].value!;
      });
      expect(rates[0]).toBeGreaterThan(0.035);
      expect(rates[0]).toBeLessThan(0.065);
      expect(rates[1]).toBeGreaterThan(0.03);
      expect(rates[1]).toBeLessThan(0.065);
      expect(rates[2]).toBeLessThan(0.01);
      expect(rates[3]).toBeLessThan(0.01);
    }
  });
});

describe('8.E3: piaskownica i pułapki', () => {
  const sb = lesson.sandbox as Demo<{ trials: { done: number; ks: number; ad: number } | null; d: number; a2: number; pAd: number; pKs: number }>;
  const trials = (params: Params, seed = 1): { ks: number; ad: number } => {
    const env = makeEnv(seed, { ...defaultParams(sb.params), ...params });
    const t = finish(sb.actions![0].run(sb.init(env), env)).trials!;
    return { ks: t.ks / t.done, ad: t.ad / t.done };
  };

  it('akcja prób: doczyt 10% ×2,5 — KS ok. 15%, AD ok. 33%; bez doczytu — fałszywe alarmy ok. 5%; przesunięcie +20% — oba w większości prób', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2]) {
      const power = trials({}, seed);
      expect(power.ks).toBeGreaterThan(0.1);
      expect(power.ks).toBeLessThan(0.21);
      expect(power.ad).toBeGreaterThan(0.26);
      expect(power.ad).toBeLessThan(0.41);
      const none = trials({ share: 0 }, seed);
      expect(none.ks).toBeGreaterThan(0.025);
      expect(none.ks).toBeLessThan(0.08);
      expect(none.ad).toBeGreaterThan(0.025);
      expect(none.ad).toBeLessThan(0.08);
      const shift = trials({ share: 0, shift: 0.2 }, seed);
      expect(shift.ks).toBeGreaterThan(0.5);
      expect(shift.ad).toBeGreaterThan(0.5);
    }
    const fitted = trials({ share: 0, fit: 'median' });
    expect(fitted.ad).toBeLessThan(0.02);
  });

  it('odczyty piaskownicy: rozbicie A² sumuje się do A², skrajne suwaki bez NaN', () => {
    for (const n of [10, 2000]) for (const fit of ['none', 'spread', 'median', 'both']) for (const share of [0, 0.3]) {
      const env = makeEnv(3, { ...defaultParams(sb.params), n, fit, share, mult: 5, shift: -0.3 });
      const st = sb.init(env);
      const r = sb.readouts!(st, env);
      for (const x of r) if (x.value !== undefined) expect(Number.isFinite(x.value), `${x.label} n=${n} ${fit}`).toBe(true);
      const parts = r.filter((x) => x.label.startsWith('A²: ')).map((x) => x.value!);
      expect(parts[0] + parts[1] + parts[2]).toBeCloseTo(st.a2, 6);
      expect(st.pAd).toBeGreaterThanOrEqual(0);
      expect(st.pKs).toBeLessThanOrEqual(1);
    }
  });

  it('pułapka 2: rozbicie A² — górne 10% daje 54% całości, mediana danych blisko deklarowanej', () => {
    const trap = lesson.traps.find((t) => t.id === '8.E3-t2')!;
    const text = richToPlain(trap.body);
    expect(text).toContain('górne 10% osi daje 1,73 z 3,22');
    expect(text).toContain('Mediana danych (3,95 s) różni się od deklarowanych 3,5 s o 0,3 rozrzutu logarytmów');
    expect(text).toContain('10% ładowań zamiast 1%');
    const demo = trap.demo as Demo<unknown>;
    const env = makeEnv(1, { rozbicie: true });
    const labels = demo.readouts!(demo.init(env), env).map((r) => `${r.label}: ${r.text}`);
    expect(labels).toContain('mediana danych: 3,95 s');
    expect(labels).toContain('A²: górne 10%: 1,73');
  });
});

describe('8.E3: ściąga i słownik', () => {
  it('ściąga: Python i SQL bez C#, tabele z projekt.stacja, uruchomione wydruki w notatkach', () => {
    const s = lesson.sheet;
    expect(s.python!.length).toBeGreaterThanOrEqual(2);
    const code = s.python!.map((c) => c.code).join('\n');
    for (const printed of ['# 3.216 0.024', '# 0.149 0.31', '# 8.88 4 40', '# 0.00069']) expect(code).toContain(printed);
    expect(s.sql!.map((c) => c.code).join('\n')).toContain('`projekt.stacja.ladowania`');
    expect(JSON.stringify(s)).not.toMatch(/C#|csharp/i);
    expect(s.words.map((w) => w.name)).toContain('waga');
    expect(JSON.stringify(authorSheet.words)).not.toContain('= =');
  });
});
