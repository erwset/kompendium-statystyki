/**
 * Lekcja 8.D9 „Test trendu Cochrana–Armitage’a” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy / numpy (docs/specs/8.D9.md, przeliczone w Pythonie: T = 20, wariancja 67,5, z = 2,4343, p = 0,01492).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { cardLayoutProblems } from '../../src/engine/testCard';
import { formulaTermTexts } from '../../src/engine/formula';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, Params, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson from '../../src/lessons/8.D9/lesson';
import { U_AMPLITUDES, alarms, drawCounts, trendRates } from '../../src/lessons/8.D9/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { T: 20, variance: 67.5, z: 2.434322477800738, p: 0.014919696305821871, slope: 0.02666666666666667, chi: 6.222222222222222, chiP: 0.10128520246221875 };
const EVENTS = [10, 12, 16, 22];
const SCORES = [1, 2, 3, 4];
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.D9: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.z, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.estimate).toBeCloseTo(REF.slope, 9);
    }
  });

  it('przeliczenie inną drogą: T, wariancja, z, nachylenie i rozkład chi-kwadrat z surowych liczb', () => {
    const { env, states } = runSteps(lesson, 1);
    const n = 150, N = 4 * n;
    let E = 0; for (const x of EVENTS) E += x;
    const p = E / N;
    let T = 0, snt = 0, sntt = 0, chi = 0;
    EVENTS.forEach((x, i) => { T += SCORES[i] * (x - n * p); snt += n * SCORES[i]; sntt += n * SCORES[i] * SCORES[i]; chi += (x - n * p) ** 2 / (n * p * (1 - p)); });
    const spread = sntt - (snt * snt) / N, variance = p * (1 - p) * spread, z = T / Math.sqrt(variance);
    expect([T, variance, z]).toEqual([REF.T, expect.closeTo(REF.variance, 9), expect.closeTo(REF.z, 9)]);
    expect(chi).toBeCloseTo(REF.chi, 9);
    const f = (id: string): LiveFormula[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env);
    expect(f('nadwyzki').at(-1)!.result.value).toBeCloseTo(T, 9);
    expect(f('szum').at(-1)!.result.value).toBeCloseTo(z, 9);
    expect(f('nachylenie')[2].result.value).toBeCloseTo(T / spread, 9);
    expect(f('moc')[1].result.value).toBeCloseTo(chi, 9);
    expect(f('moc')[3].result.value).toBeCloseTo(REF.chi - z * z, 9);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/[   ]/g, ' ');
    expect(text('dane')).toContain('10 / 12 / 16 / 22, czyli 6,7 / 8,0 / 10,7 / 14,7%');
    expect(text('dane')).toContain('p = 0,101');
    expect(text('nadwyzki')).toContain('= 60 / 600 = 0,10');
    expect(text('nadwyzki')).toContain('150 × 0,10 = 15 awarii');
    expect(text('nadwyzki')).toContain('1 × (−5) = −5, 2 × (−3) = −6, 3 × 1 = 3, 4 × 7 = 28');
    expect(text('nadwyzki')).toContain('T = −5 − 6 + 3 + 28 = 20');
    expect(text('szum')).toContain('4 500 − 3 750 = 750');
    expect(text('szum')).toContain('0,10 × 0,90 × 750 = 67,5');
    expect(text('szum')).toContain('20 / 8,22 = 2,43');
    expect(text('swiat')).toContain('= 0,015.');
    expect(text('nachylenie')).toContain('20 / 750 = 0,0267');
    expect(text('nachylenie')).toContain('2,7 punktu procentowego na poziom');
    expect(text('moc')).toContain('trend = z do kwadratu = 5,926');
    expect(text('moc')).toContain('6,222 − 5,926 = 0,296');
    expect(text('moc')).toContain('45% światów');
    expect(text('moc')).toContain('30%');
    expect(text('odpowiedz')).toContain('o około 2,7 punktu procentowego na poziom (z = 2,43, p = 0,015)');
    // punktacja wprowadzona, zanim padnie „mnożymy przez punktację”
    expect(text('nadwyzki').indexOf('punktacja poziomów')).toBeLessThan(text('nadwyzki').indexOf('mnożymy przez punktację'));
  });

  it('wzór T: zawsze „+”, wkład ze znakiem; pytanie i założenia; pułapki', () => {
    const { env, states } = runSteps(lesson, 1);
    const k = idx('nadwyzki');
    const fT = lesson.steps[k].formulas!(states[k + 1], env).find((f) => f.result.label.startsWith('T '))!;
    expect(fT.expr.filter((x) => typeof x === 'string')).toEqual(['+', '+', '+']);
    expect(numbersLine(fT)).toBe('28 + 3 + −6 + −5 = 20');
    expect(formulaTermTexts(fT.expr).join(' + ')).toBe('28 + 3 + (−6) + (−5)');
    expect(fT.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ')).toBe('wkład: ultra + wkład: wysoki + wkład: średni + wkład: niski');
    const q = richToPlain(resolveText(lesson.question, states[0], env)).replace(/[   ]/g, ' ');
    expect(q).toContain('na każdym z 4 poziomów ustawień grafiki');
    const [t1, t2] = lesson.traps;
    for (const t of [t1, t2]) expect(t.claim).toMatch(/^„.*”$/);
    expect(t1.watch).toContain('Zostaw wzrost o 2 punkty procentowe na poziom');
    expect(t2.watch).toContain('najlepsza możliwa daje p ok. 0,013');
    expect(t2.watch).toContain('z 5% do ok. 28%');
    const all = [t1.watch, t2.watch, ...lesson.steps.map((s, i) => richToPlain(resolveText(s.what, states[i + 1], env)))].join(' ');
    expect(all).not.toContain('pkt proc');
  });

  it('karta testu wypełnia się krok po kroku, świat bez trendu od kroku „swiat”', () => {
    const { views } = runSteps(lesson, 1);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled.at(-1)).toBe(8);
    const sw = idx('swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('scena: strzałki nadwyżek od kroku 2, prosta trendu od kroku „nachylenie”', () => {
    const { views } = runSteps(lesson, 1);
    const has = (i: number, id: string): boolean => views[i].actors.some((a) => a.id === id);
    expect(has(idx('dane') + 1, 'strzalki')).toBe(false);
    expect(has(idx('nadwyzki') + 1, 'strzalki')).toBe(true);
    expect(has(idx('szum') + 1, 'trend')).toBe(false);
    expect(has(idx('nachylenie') + 1, 'trend')).toBe(true);
  });

  it('symulacja: tasowanie etykiet daje p bliskie wzorowi', () => {
    for (const seed of [1, 2]) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(10_000);
      expect(Math.abs(sim.pValue - REF.p)).toBeLessThan(0.006);
    }
  });

  it('predykcja: B trafione, C („te same dane”) daleko, A daleko', () => {
    const p = lesson.steps[idx('dane')].predict as PredictTask;
    const { env, states } = runSteps(lesson, 1, {}, { [p.id]: 'b' });
    const s = states[idx('swiat') + 1];
    expect(p.reveal('b', s, env).verdict).toBe('trafione');
    expect(p.reveal('c', s, env).verdict).toBe('daleko');
    expect(p.reveal('a', s, env).verdict).toBe('daleko');
    expect(p.reveal('c', s, env).comment).toContain('0,015');
  });
});

describe('8.D9: moc i układ', () => {
  it('moc offline: trend ok. 45%, chi-kwadrat ok. 30% (20 000 światów, tolerancja 2 punkty procentowe)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const rng = makeEnv(5, {}).rng(77);
    let tr = 0, chi = 0;
    const W = 20_000, totals = [150, 150, 150, 150];
    for (let i = 0; i < W; i++) {
      const a = alarms(drawCounts(rng, trendRates(2), 150), totals, SCORES);
      if (a.trend) tr++;
      if (a.chi) chi++;
    }
    expect(Math.abs(tr / W - 0.45)).toBeLessThan(0.02);
    expect(Math.abs(chi / W - 0.3)).toBeLessThan(0.02);
  });

  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });
});

describe('8.D9: piaskownica i pułapki', () => {
  const sb = lesson.sandbox;
  const run = (params: Params): { d: ReturnType<typeof sb.init>; env: ReturnType<typeof makeEnv> } => {
    const env = makeEnv(1, { ...defaultParams(sb.params), ...params });
    return { d: sb.init(env), env };
  };

  it('ustawienia domyślne dają liczby z kroków (10 / 12 / 16 / 22, z = 2,43)', () => {
    const { d, env } = run({});
    const r = sb.readouts!(d, env);
    expect(r[0].text).toBe('10 / 12 / 16 / 22');
    expect(r.find((x) => x.label === 'z')!.text).toBe('2,43');
    expect(r.find((x) => x.label === 'wartość p testu trendu')!.text).toBe('0,015');
    expect(r.find((x) => x.label === 'chi-kwadrat 4 × 2')!.text).toBe('6,222');
  });

  it('skrajne ustawienia: bez NaN w tekstach, podpisy mieszczą się w kadrze', () => {
    const cases: Params[] = [{ n: 20 }, { n: 2000 }, { r0: 0, r1: 0, r2: 0, r3: 0 }, { r0: 0.3, r1: 0.3, r2: 0.3, r3: 0.3 }, { punktacja: 'wlasna', s0: 5, s1: 5, s2: 5, s3: 5 }, { punktacja: 'prog' }, { losuj: true, n: 20 }];
    cases.forEach((c, i) => {
      const { d, env } = run(c);
      expect(labelProblems(sb.view(d, env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${i}`)).toEqual([]);
      for (const r of sb.readouts!(d, env)) expect(r.text, `${i}: ${r.label}`).not.toContain('NaN');
    });
  });

  it('akcja światów: przy braku trendu oba testy alarmują blisko 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { d, env } = run({ r0: 0.1, r1: 0.1, r2: 0.1, r3: 0.1 });
    const gen = sb.actions![0].run(d, env);
    let res = gen.next();
    while (!res.done) res = gen.next();
    const w = (res.value as { worlds: { done: number; trend: number; chi: number } }).worlds;
    expect(w.done).toBe(1000);
    expect(w.trend / w.done).toBeGreaterThan(0.03);
    expect(w.trend / w.done).toBeLessThan(0.08);
    expect(w.chi / w.done).toBeGreaterThan(0.03);
    expect(w.chi / w.done).toBeLessThan(0.08);
  });

  it('pułapki: obraz w kadrze przy każdym ustawieniu, pułapka 2 podaje z = 2,43 / 2,47 / 1,57', () => {
    for (const t of lesson.traps) {
      const demo = t.demo!;
      for (const params of [{}, ...demo.params.filter((p) => p.values).flatMap((p) => p.values!.map((v) => ({ [p.id]: v })))]) {
        const env = makeEnv(1, { ...defaultParams(demo.params), ...params });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(params)}`)).toEqual([]);
      }
    }
    const body = richToPlain(lesson.traps[1].body);
    expect(body).toContain('z = 2,43');
    expect(body).toContain('daje 2,47');
    expect(body).toContain('z = 1,57 i p = 0,116');
    const env = makeEnv(1, { ...defaultParams(lesson.traps[1].demo!.params), punktacja: 'wlasna', s0: 3, s1: 3, s2: 3, s3: 3 });
    const d = lesson.traps[1].demo!;
    expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, 'równa punktacja')).toEqual([]);
  });
});

describe('8.D9: zadania', () => {
  it('zadanie 1: z = 2,12, pomyłki rozpoznane, zaokrąglony wpis przyjęty', () => {
    const t = task<NumericTask>('8.D9-z1');
    expect(t.answer).toBeCloseTo(2.1213203435596424, 9);
    expect(gradeTask(t, '2,12').correct).toBe(true);
    expect(gradeTask(t, '2,1').correct).toBe(true);
    expect(gradeTask(t, '0,8').correct).toBe(false);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([0.8, 0.9, 4.5]);
    expect(richToPlain(t.explanation)).toContain('0,034');
    expect(richToPlain(t.solution.join(' '))).toContain('5,56');
  });

  it('zadanie 2: błędne s1 i s3, poprawne s2 i s4', () => {
    const t = task<FindErrorTask>('8.D9-z2');
    expect(t.segments.map((s) => s.isError)).toEqual([true, false, true, false]);
    expect(t.samples.correct).toEqual(['s1', 's3']);
  });

  it('zadanie 3: odpowiedź 4 punkty procentowe na kilku ziarnach, alarmy zbliżone do offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.D9-z3');
    for (const seed of [1, 2, 12345]) {
      const verdicts = U_AMPLITUDES.map((a) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), a });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const OFFLINE = { chi: [0.051, 0.249, 0.798, 0.995, 1], trend: [0.051, 0.069, 0.086, 0.102, 0.11] };
    const env0 = makeEnv(1, {});
    U_AMPLITUDES.forEach((a, k) => {
      const env = makeEnv(1, { ...defaultParams(t.demo.params), a });
      const s = t.demo.init(env);
      const r = t.demo.readouts!(s, env);
      expect(Math.abs(r[0].value! - OFFLINE.chi[k]), `chi a=${a}`).toBeLessThan(0.02);
      expect(Math.abs(r[1].value! - OFFLINE.trend[k]), `trend a=${a}`).toBeLessThan(0.02);
    });
    expect(env0.seed).toBe(1);
  });

  it('wszystkie [[…]] w tekstach lekcji trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.traps) texts.push(t.claim, t.body);
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
