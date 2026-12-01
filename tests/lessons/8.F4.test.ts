/**
 * Lekcja 8.F4 „Korelacja punktowo-dwuseryjna” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.F4.md, przeliczone: pointbiserialr, ttest_ind, ttest_ind(equal_var=False)).
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec, TableOverlay } from '../../src/engine/types';
import { cardLayoutProblems } from '../../src/engine/testCard';
import lesson from '../../src/lessons/8.F4/lesson';
import { findTerm } from '../../src/content/glossary';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { r: 0.6918818401212311, p: 0.02664162992715606, t: 2.710399216161672, df: 8, welchT: 2.812886198750902, welchP: 0.02473249890525773, d: 1.7495551709612984, lo: 0.7559532428410902, hi: 9.377380090492249 };
const ANSWERS = { '8.F4-p-dwa': 'jeden' };
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const stepText = (id: string, seed = 1, field: 'what' | 'why' = 'what'): string => {
  const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
  const k = lesson.steps.findIndex((s) => s.id === id);
  return richToPlain(resolveText(lesson.steps[k][field], states[k + 1], env));
};

describe('8.F4: liczby kroków', () => {
  it('wynik testu = scipy, test t Studenta daje ten sam t i p, na kilku ziarnach', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.r, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.df).toBe(REF.df);
      const t = r.steps.find((s) => s.key === 't')!.value as number;
      expect(t).toBeCloseTo(REF.t, 9);
    }
  });

  it('przeliczenie inną drogą: t ze wzoru na korelację i r z t', () => {
    const t = REF.r * Math.sqrt(8 / (1 - REF.r * REF.r));
    expect(t).toBeCloseTo(REF.t, 9);
    expect(REF.t / Math.sqrt(REF.t * REF.t + 8)).toBeCloseTo(REF.r, 9);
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
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    expect(stepText('korelacja')).toContain('26,4 − 21,333 = 5,067 ms');
    expect(stepText('korelacja')).toContain('5,067 / 3,5875 × 0,4899 = 0,692.');
    expect(stepText('test-t')).toContain('0,692 × 3,9174 = 2,71,');
    expect(stepText('test-t')).toContain('p = 0,027');
    expect(stepText('test-t')).toContain('2,71 / 3,9174 = 0,692.');
    expect(stepText('swiat')).toContain('8 stopniach swobody');
    expect(stepText('efekt')).toContain('od 0,76 do 9,38 ms');
    expect(stepText('efekt')).toContain('5,067 / 2,896 = 1,75.');
    expect(stepText('odpowiedz')).toContain('o 5,1 ms');
    expect(stepText('odpowiedz', 1, 'why')).toContain('t = 2,81, p = 0,025');
  });

  it('wzory kroku 2: średnie, odchylenie wszystkich 3,5875 (przez liczbę sesji), udziały', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => s.id === 'korelacja');
    const lines = lesson.steps[k].formulas!(states[k + 1], env).map(numbersLine).join('\n');
    expect(lines).toContain('233,6 / 10 = 23,36');
    expect(lines).toContain('128,704 / 10 = 12,8704');
    expect(lines).toContain('pierwiastek z 12,8704 = 3,5875');
    expect(lines).toContain('4 / 10 = 0,4');
    expect(lines).toContain('6 / 10 = 0,6');
    expect(lines).toContain('5,067 / 3,5875 × 0,4899 = 0,692');
    const k1 = lesson.steps.findIndex((s) => s.id === 'dane');
    const means = lesson.steps[k1].formulas!(states[k1 + 1], env).map(numbersLine).join('\n');
    expect(means).toContain('105,6 / 4 = 26,4');
    expect(means).toContain('128 / 6 = 21,333');
  });

  it('karta testu wypełnia się krok po kroku; świat bez efektu od kroku „swiat”', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = lesson.steps.findIndex((s) => s.id === 'swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('symulacja: tasowanie kolumny 0/1 daje p bliskie dokładnemu (7 z 210 ułożeń = 0,0333)', () => {
    for (const seed of [1, 2, 3]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(10_000);
      expect(sim.observed).toBeCloseTo(REF.t, 9);
      expect(sim.pValue).toBeGreaterThan(0.025);
      expect(sim.pValue).toBeLessThan(0.042);
    }
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => s.id === 'symulacja');
    const f = lesson.steps[k].formulas!(states[k + 1], env);
    expect(f.map((x) => `${x.result.label} = ${x.expr.map((e) => (typeof e === 'string' ? e : e.label)).join(' ')}`)).toEqual(['wartość p z tasowań = (skrajne tasowania + 1) / (wszystkie tasowania + 1)']);
    expect(stepText('symulacja', 1, 'why')).toContain('Dokładnie: 7 z 210 ułożeń daje t co najmniej tak skrajne, czyli p = 0,033.');
  });

  it('krok 3: wynik nazwany „mnożnik”, odwrócenie rozpisane z podstawieniem pod pierwiastkiem', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => s.id === 'test-t');
    const f = lesson.steps[k].formulas!(states[k + 1], env);
    expect(f[0].result.label).toBe('mnożnik');
    expect(numbersLine(f[0])).toBe('pierwiastek z ( 8 / 0,5213 ) = 3,9174');
    expect(f.map(numbersLine)).toContain('pierwiastek z ( 7,3463 + 8 ) = 3,9174');
    expect(f.map(numbersLine)).toContain('2,7104 / 3,9174 = 0,692');
  });
});

describe('8.F4: scena i układ', () => {
  const labelsOf = (v: SceneSpec): string[] => v.actors.filter((a) => a.id === 'tabela-labels').flatMap((a) => (a.kind === 'labels' ? a.items.filter((i) => (i.opacity ?? 1) > 0.5).map((i) => i.text) : []));

  it('tabela „dwa zapisy”: pojawia się w kroku 3, liczby te same w obu kolumnach', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => s.id === 'test-t');
    expect(labelsOf(views[k])).toEqual([]);
    const after = labelsOf(views[k + 1]);
    expect(after).toEqual(expect.arrayContaining(['korelacja', 'test t Studenta', 'r = 0,692', 't = 2,71', '0,027', '8', 'd = 1,75']));
    expect(after.filter((t) => t === '0,027')).toHaveLength(2);
    expect(after.filter((t) => t === 't = 2,71')).toHaveLength(2);
    expect(after.filter((t) => t === 'r = 0,692')).toHaveLength(3);
  });

  it('prosta przez średnie od kroku 2', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const lineOpacity = (v: SceneSpec): number => {
      const a = v.actors.find((x) => x.id === 'wykres-marks')!;
      return a.kind === 'lines' ? (a.series.find((s) => s.key === 'line')!.opacity ?? 1) : -1;
    };
    expect(lineOpacity(views[1])).toBe(0);
    expect(lineOpacity(views[2])).toBe(1);
  });

  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, pułapka na skrajach udziału, scena zadania 3', () => {
    for (const seed of [1, 2]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const demo = lesson.traps[0].demo!;
    for (const share of [1, 5, 25, 50]) {
      const env = makeEnv(1, { share });
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `udział ${share}`)).toEqual([]);
    }
  });
});

describe('8.F4: pułapka', () => {
  it('ta sama różnica jednego odchylenia: korelacja 0,45 / 0,37 / 0,29 / 0,21 / 0,10, d Cohena stoi na 1,00', () => {
    const demo = lesson.traps[0].demo!;
    const read = (share: number): Record<string, string> => {
      const env = makeEnv(1, { share });
      return Object.fromEntries(demo.readouts!(demo.init(env), env).map((r) => [r.label, r.text]));
    };
    const exp: Array<[number, string]> = [[50, '0,45'], [20, '0,37'], [10, '0,29'], [5, '0,21'], [1, '0,10']];
    for (const [share, r] of exp) {
      const row = read(share);
      expect(row['korelacja punktowo-dwuseryjna'], `udział ${share}`).toBe(r);
      expect(row['d Cohena']).toBe('1,00');
      expect(row['różnica średnich']).toBe('3,0 ms');
    }
    expect(lesson.traps[0].claim).toContain('0,21');
  });
});

describe('8.F4: zadania', () => {
  it('pułapka: „co to naprawia” to sam temat, rada w treści, wstęp bez powtórzeń', () => {
    const t = lesson.traps[0];
    expect(t.fix).toEqual({ lessonId: '7.5', text: 'Wielkość efektu' });
    expect(t.body).toContain('korelację z kolumną tak/nie zawsze razem z udziałem „tak”');
    const intro = t.demo!.intro!;
    expect(intro.match(/odchylenie sesji/g)).toBeNull();
    expect(intro).toContain('o tym samym rozrzucie (odchylenie 3 ms)');
  });

  it('zadanie 1: r = 0,737 (t = 2,18, p = 0,095), pomyłki 1,564 / 0,903 / 0,231', () => {
    const t = task<NumericTask>('8.F4-z1');
    expect(t.answer).toBeCloseTo(0.7372097807744856, 9);
    expect(t.tolerance).toBe(0.01);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1000) / 1000)).toEqual([1.564, 0.903, 0.231]);
    expect(richToPlain(t.prompt)).toContain('3,197');
    expect(richToPlain(t.explanation)).toContain('t = 2,18');
    expect(richToPlain(t.explanation)).toContain('p = 0,095');
    expect(gradeTask(t, '0,737').correct).toBe(true);
    expect(gradeTask(t, '0,74').correct).toBe(true);
    for (const wrong of ['1,56', '0,903', '0,23']) expect(gradeTask(t, wrong).correct, wrong).toBe(false);
  });

  it('zadanie 2: błędne są zdania 1 i 3; na drugim serwerze ten sam efekt (d ≈ 1,78 wobec 1,75), więc wniosek „słabszy” jest fałszywy', () => {
    const t = task<FindErrorTask>('8.F4-z2');
    expect(t.segments.map((s) => s.isError)).toEqual([true, false, true, false]);
    expect(richToPlain(t.segments[2].text)).toContain('korelacja wyszła 0,29, więc tam związek jest 2,4 raza słabszy niż na Tarasie');
    const why = richToPlain(t.segments[2].why);
    expect(why).toContain('korelacja 0,29 odpowiada d Cohena ≈ 1,78');
    expect(why).toContain('na Tarasie (1,75)');
    expect(richToPlain(t.correctReasoning)).toContain('wcale nie jest słabszy');
    expect(richToPlain(t.segments[0].why)).toContain('2,71');
  });

  it('zadanie 3: odsetki bliskie wartościom z numpy, odpowiedź ×2 na kilku ziarnach, Welch blisko nominalnych', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.F4-z3');
    const refCorr = [0.0504, 0.1512, 0.2441, 0.3634, 0.4312];
    for (const seed of [1, 2, 3]) {
      const verdicts = [1, 1.5, 2, 3, 4].map((m, k) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), mnoznik: m });
        const state = t.demo.init(env);
        const [corr, welch] = t.demo.readouts!(state, env).map((r) => r.value!);
        expect(Math.abs(corr - refCorr[k]), `ziarno ${seed}, ×${m}`).toBeLessThan(0.025);
        expect(welch).toBeGreaterThan(0.04);
        expect(welch).toBeLessThan(0.075);
        return gradeManipulation(t, state, env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
  });

  it('zadanie 4: r = 0,688 z t = 3,00 przy 10 stopniach swobody', () => {
    const t = task<NumericTask>('8.F4-z4');
    expect(t.answer).toBeCloseTo(3 / Math.sqrt(19), 9);
    expect(gradeTask(t, '0,688').correct).toBe(true);
    expect(gradeTask(t, '0,69').correct).toBe(true);
    expect(gradeTask(t, '0,949').correct).toBe(false);
  });

  it('predykcja kroku 3: tylko „to ten sam rachunek” jest trafione', () => {
    const p = lesson.steps.find((s) => s.id === 'test-t')!.predict as PredictTask;
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const k = lesson.steps.findIndex((s) => s.id === 'test-t');
    expect(gradePredict(p, 'jeden', states[k + 1], env).correct).toBe(true);
    expect(gradePredict(p, 'dwa', states[k + 1], env).correct).toBe(false);
    expect(gradePredict(p, 'inne', states[k + 1], env).correct).toBe(false);
  });
});

describe('8.F4: piaskownica', () => {
  const sb = lesson.sandbox;
  const params = defaultParams(sb.params);
  const read = (over: Params, seed = 1): Record<string, number | undefined> => {
    const env = makeEnv(seed, { ...params, ...over });
    return Object.fromEntries(sb.readouts!(sb.init(env), env).map((r) => [r.label, r.value]));
  };

  it('t ze wzoru korelacji = t Studenta, trzy p; kodowanie odwraca tylko znaki', () => {
    for (const seed of [1, 2, 3]) {
      const a = read({}, seed);
      expect(a['t ze wzoru korelacji']).toBeCloseTo(a['t Studenta']!, 9);
      expect(a['wartość p korelacji']).toBeCloseTo(a['wartość p t Studenta']!, 9);
      const b = read({ coding: 'a0' }, seed);
      expect(b['korelacja punktowo-dwuseryjna']).toBeCloseTo(-a['korelacja punktowo-dwuseryjna']!, 9);
      expect(b['t Studenta']).toBeCloseTo(-a['t Studenta']!, 9);
      expect(b['wartość p korelacji']).toBeCloseTo(a['wartość p korelacji']!, 9);
      expect(Math.abs(b['d Cohena']!)).toBeCloseTo(Math.abs(a['d Cohena']!), 9);
    }
  });

  it('skrajne ustawienia: bez NaN, faktyczna liczba sesji z awarią w odczycie', () => {
    const extremes: Params[] = [{ n: 10, share: 1 }, { n: 2000, share: 50, mult: 4, sdOk: 5 }, { n: 10, share: 50, effect: 0 }];
    for (const over of extremes) {
      const env = makeEnv(1, { ...params, ...over });
      const rs = sb.readouts!(sb.init(env), env);
      for (const r of rs) expect(r.text, r.label).not.toMatch(/NaN|Infinity|undefined/);
    }
    const env = makeEnv(1, { ...params, n: 10, share: 1 });
    expect(sb.readouts!(sb.init(env), env)[0].text).toContain('2 z 10');
  });
});

describe('8.F4: akcja „1 000 światów”', () => {
  it('bez różnicy, mała grupa awarii z rozrzutem ×3: korelacja alarmuje wyraźnie częściej niż Welch', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(1, { ...defaultParams(sb.params), n: 45, share: 11, effect: 0, mult: 3 });
    const gen = sb.actions![0].run(sb.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const out = Object.fromEntries(sb.readouts!(r.value, env).map((x) => [x.label, x.value!]));
    expect(out['alarmy testu korelacji w światach']).toBeGreaterThan(0.25);
    expect(out['alarmy testu Welcha w światach']).toBeLessThan(0.09);
  });
});

describe('8.F4: słownik i ściąga', () => {
  it('hasło korelacji punktowo-dwuseryjnej jest w słowniku', () => {
    expect(findTerm('korelacja punktowo-dwuseryjna')).toBeDefined();
  });

  it('ściąga: Python z wydrukami, SQL na tabeli sesje, bez C#', () => {
    const py = lesson.sheet.python.map((p) => `${p.code}\n${p.note ?? ''}`).join('\n');
    expect(py).toContain('pointbiserialr');
    expect(py).toContain('0.692 0.0266');
    expect(py).toContain('2.81 0.0247');
    const sql = lesson.sheet.sql!.map((q) => q.code).join('\n');
    expect(sql).toContain('`projekt.stacja.sesje`');
    expect(sql).toContain("strefa = 'taras'");
    expect(JSON.stringify(lesson.sheet)).not.toMatch(/csharp|C#/);
  });
});
