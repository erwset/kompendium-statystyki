/**
 * Lekcja 8.D2 „Analiza wariancji Welcha” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy / numpy (wzory Welcha, f_oneway); liczone w Pythonie, patrz docs/specs/8.D2.md.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import { oneWayAnova, welchAnova } from '../../src/stats/htest';
import { Rng } from '../../src/stats/rng';
import lesson, { PREDICT_F } from '../../src/lessons/8.D2/lesson';
import { fastF, fastWelch, fixedRates, share } from '../../src/lessons/8.D2/model';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

/** Ze scipy / numpy: f_oneway na dokładnych danych oraz wzory Welcha (spec: 3,49; 0,039; 1,18; 12,2; 0,34). */
const REF = {
  F: 3.4883488769210547, p: 0.0394520279339012, Fw: 1.1796527109645076, df2: 12.163428333617679, pw: 0.3402157247743508,
  mw: 19.245447589900536, W: 18.152777777777786, A: 1.2443084247215765, lambda: 0.21923643511726432, B: 1.054809108779316,
  z1: { mw: 20.647058823529406, Fw: 5.767366720516967, df2: 9.398373983739837, pw: 0.023211977718280284, F: 9.705882352941186 },
};

const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.D2: liczby kroków', () => {
  it('dane dokładne: średnie, odchylenia, F zwykłe i F Welcha jak w scipy (ziarna 1–50)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { groups } = lesson.setup(makeEnv(seed, {})).data;
      expect(groups.map((g) => g.length)).toEqual([20, 20, 6]);
      groups.forEach((g, j) => {
        let m = 0;
        for (const v of g) m += v;
        m /= g.length;
        let ss = 0;
        for (const v of g) ss += (v - m) ** 2;
        expect(m, `ziarno ${seed}`).toBeCloseTo([19.0, 19.4, 21.4][j], 9);
        expect(Math.sqrt(ss / (g.length - 1)), `ziarno ${seed}`).toBeCloseTo([1.5, 1.5, 4.0][j], 9);
        expect(Math.min(...g)).toBeGreaterThan(12);
        expect(Math.max(...g)).toBeLessThan(30);
      });
      const a = oneWayAnova(groups);
      const w = welchAnova(groups);
      expect(a.statistic).toBeCloseTo(REF.F, 8);
      expect(a.pValue).toBeCloseTo(REF.p, 8);
      expect(w.statistic).toBeCloseTo(REF.Fw, 8);
      expect(w.df2).toBeCloseTo(REF.df2, 6);
      expect(w.pValue).toBeCloseTo(REF.pw, 8);
    }
  });

  it('szybkie F i F Welcha zgadzają się z htest na losowych danych', () => {
    const rng = new Rng(5, 1);
    for (let t = 0; t < 20; t++) {
      const groups = [8, 12, 5, 30].map((n, j) => Array.from({ length: n }, () => 20 + (1 + j) * rng.normal()));
      expect(fastF(groups)).toBeCloseTo(oneWayAnova(groups).statistic, 9);
      const w = welchAnova(groups);
      const f = fastWelch(groups);
      expect(f.F).toBeCloseTo(w.statistic, 9);
      expect(f.df2).toBeCloseTo(w.df2!, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, { [PREDICT_F]: 'mniejsze' });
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
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const why = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));
    expect(text('dane')).toContain('F = 3,49, p = 0,039');
    expect(text('dane')).toContain('tylko 6 sesji, średnia 21,4 ms');
    expect(text('szum')).toContain('165,5 / 43 = 3,85');
    expect(text('szum')).toContain('= 0,80 ms');
    expect(text('szum')).toContain('= 1,63 ms');
    expect(why('szum')).toContain('2 razy mniej pewna');
    expect(text('wagi')).toContain('20 / 2,25 = 8,889');
    expect(text('wagi')).toContain('6 / 16,00 = 0,375');
    expect(text('wagi')).toContain('/ 18,153 = 19,25');
    expect(text('wagi')).toContain('ogólna to 19,49');
    expect(text('miara')).toContain('= 1,244');
    expect(text('miara')).toContain('1,244 / 1,055 = 1,18.');
    expect(text('swiat')).toContain('2 i 12,2');
    expect(text('swiat')).toContain('0,219');
    expect(text('swiat')).toContain('= 0,340.');
    expect(text('efekt')).toContain('± 4,20 ms');
    expect(text('efekt')).toContain('= 64 sesji');
    expect(text('odpowiedz')).toContain('F Welcha = 1,18, p = 0,340');
    expect(text('odpowiedz')).toContain('p = 0,039');
    expect(text('odpowiedz')).toContain('średnia 21,4 ± 4,20 ms i 64 sesje potrzebne, żeby');
    // predykcja przed krokiem „miara” podaje liczbę do porównania wprost (szarego odczytu wtedy nie ma)
    const p = lesson.steps[idx('miara')].predict!;
    expect(p.prompt).toContain('Zwykła analiza wariancji dała F = 3,49 (krok 1).');
    expect(p.prompt).not.toContain('szarym odczycie');
    const labels = (id: string): string[] =>
      lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).flatMap((f) => [f.result.label, ...f.expr.flatMap((x) => (typeof x === 'string' ? [] : [x.label]))]);
    const all = ['szum', 'wagi', 'swiat', 'efekt'].flatMap(labels).join(' | ');
    expect(all).not.toMatch(/szum build |średnia build |odchylenie, build|pierwiastek z średni|suma: /);
    expect(all).toContain('szum średniej buildu 1.7-beta (wspólny)');
    expect(all).toContain('średnia buildu 1.7-beta');
    const lines = lesson.steps[idx('swiat')].formulas!(states[idx('swiat') + 1], env).map(numbersLine);
    expect(lines.some((l) => l.startsWith('( 8 ) / (3 ×'))).toBe(true);
    const zal = richToPlain(resolveText(lesson.steps[idx('zalozenia')].what, states[idx('zalozenia') + 1], env));
    expect(zal).toContain('jedną liczbę (zob. 12.1)');
    expect(lesson.sandbox.intro).toContain('paski szumu obu wersji się zbiegają; przy odchyleniu bety poniżej 1,5 ms');
  });

  it('wzory: waga bety 0,375, średnia ważona 19,25, wagi i F zgodne z rachunkiem na surowych liczbach', () => {
    const { env, states } = runSteps(lesson, 1);
    const k = idx('wagi');
    const f = lesson.steps[k].formulas!(states[k + 1], env);
    expect(f.map((x) => x.result.text)).toEqual(['8,889', '8,889', '0,375', '18,153', '19,25']);
    const m = idx('miara');
    const g = lesson.steps[m].formulas!(states[m + 1], env);
    expect(g.map((x) => x.result.text)).toEqual(['1,244', '1,18']);
    expect(g[1].result.value).toBeCloseTo(REF.Fw, 9);
    expect(g[0].result.value).toBeCloseTo(REF.A, 9);
    const w = idx('swiat');
    const h = lesson.steps[w].formulas!(states[w + 1], env);
    expect(h[0].result.value).toBeCloseTo(REF.df2, 9);
    expect(h[1].result.value).toBeCloseTo(REF.pw, 9);
  });

  it('karta testu wypełnia się krok po kroku, świat bez efektu od kroku „swiat”', () => {
    const { views } = runSteps(lesson, 1);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = idx('swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
    const rows = (views[views.length - 1].overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    expect(rows[2]).toBe('F Welcha = 1,18');
    expect(rows[6]).toBe('beta: 21,4 ± 4,20');
  });

  it('przełącznik „paski szumu” zmienia scenę tylko w kroku „szum”', () => {
    const k = idx('szum') + 1;
    const own = runSteps(lesson, 1, { szum: 'grupy' }).views;
    const common = runSteps(lesson, 1, { szum: 'wspolny' }).views;
    expect(own[k]).not.toEqual(common[k]);
    expect(own[k + 1]).toEqual(common[k + 1]);
    expect(own[k - 1]).toEqual(common[k - 1]);
  });

  it('symulacja: tasowanie daje p bliskie wzorowi (ziarna 1, 2, 3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2, 3]) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(9_999);
      expect(Math.abs(sim.pValue - REF.pw), `ziarno ${seed}`).toBeLessThan(0.05);
    }
  });

  it('odnośniki [[…]] w krokach trafiają w słownik', () => {
    const { env, states } = runSteps(lesson, 1);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.D2: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki (oba położenia przełącznika), piaskownica na skrajach, pułapki', () => {
    for (const seed of [1, 2, 12345]) {
      for (const szum of ['wspolny', 'grupy']) runSteps(lesson, seed, { szum }).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${szum}/${i}`)).toEqual([]));
    }
    const base = defaultParams(lesson.sandbox.params);
    const overrides: Array<Record<string, number | boolean>> = [{}, { n1: 3, n2: 3, n3: 3 }, { n1: 100, n2: 100, n3: 100 }, { sd1: 8, sd2: 8, sd3: 8, ogon: true }, { sd1: 0.5, sd2: 0.5, sd3: 0.5 }, { mean1: 16, mean2: 20, mean3: 24 }];
    for (const over of overrides) {
      const env = makeEnv(1, { ...base, ...over });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      const pbase = defaultParams(demo.params);
      const def = demo.params[0];
      for (const v of [pbase[def.id], def.values ? Math.min(...def.values) : def.min, def.values ? Math.max(...def.values) : def.max] as number[]) {
        const env = makeEnv(1, { ...pbase, [def.id]: v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${v}`)).toEqual([]);
      }
    }
  });
});

describe('8.D2: predykcja w kroku „miara”', () => {
  it('prawda: F Welcha mniejsze; typowa pomyłka „takie samo” i odwrotny kierunek to „daleko”', () => {
    const k = idx('miara');
    const p = lesson.steps[k].predict as PredictTask;
    expect(p.id).toBe(PREDICT_F);
    for (const seed of [1, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[k + 1];
      expect(gradePredict(p, 'mniejsze', st, env).truthText).toBe('1,18 przy zwykłym 3,49');
      expect(p.reveal('mniejsze', st, env).verdict).toBe('trafione');
      expect(p.reveal('takie', st, env).verdict).toBe('daleko');
      expect(p.reveal('wieksze', st, env).verdict).toBe('daleko');
    }
  });
});

describe('8.D2: światy bez efektu', () => {
  it('układ z lekcji: zwykła alarmuje wyraźnie za często, Welch blisko 5%; układ odwrócony: zwykła za rzadko', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const g = fixedRates('glowny');
    expect(share(g.ordinary, g.worlds)).toBeGreaterThan(0.17);
    expect(share(g.ordinary, g.worlds)).toBeLessThan(0.3);
    expect(share(g.welch, g.worlds)).toBeGreaterThan(0.035);
    expect(share(g.welch, g.worlds)).toBeLessThan(0.07);
    const r = fixedRates('zamiana');
    expect(share(r.ordinary, r.worlds)).toBeLessThan(0.02);
    expect(share(r.welch, r.worlds)).toBeGreaterThan(0.035);
    expect(share(r.welch, r.worlds)).toBeLessThan(0.065);
  });

  it('pułapka 1: procedura dwuetapowa wyraźnie powyżej 5%, zawsze Welch blisko 5% (ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[0].demo!;
    for (let seed = 1; seed <= 5; seed++) {
      const env = makeEnv(seed, defaultParams(demo.params));
      let st = demo.init(env);
      const run = demo.actions![0].run(st, env);
      let s = run.next();
      while (!s.done) s = run.next();
      st = s.value;
      const w = (st as { worlds: { worlds: number; twoStage: number; welch: number; ordinary: number } }).worlds;
      expect(share(w.twoStage, w.worlds), `ziarno ${seed}`).toBeGreaterThan(0.075);
      expect(share(w.welch, w.worlds), `ziarno ${seed}`).toBeLessThan(0.09);
      expect(share(w.twoStage, w.worlds)).toBeLessThan(share(w.ordinary, w.worlds));
    }
  });

  it('pułapka 2: długi ogon przy małej grupie podnosi alarmy Welcha, ale nie powyżej zwykłej; dzwon — blisko 5% (ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps[1].demo!;
    const rate = (seed: number, ogon: number): { welch: number; ordinary: number } => {
      const env = makeEnv(seed, { ogon });
      const run = demo.actions![0].run(demo.init(env), env);
      let s = run.next();
      while (!s.done) s = run.next();
      const w = (s.value as { worlds: { worlds: number; welch: number; ordinary: number } }).worlds;
      return { welch: share(w.welch, w.worlds), ordinary: share(w.ordinary, w.worlds) };
    };
    for (const seed of [1, 2, 3]) {
      const tail = rate(seed, 0.8);
      expect(tail.welch, `ziarno ${seed}`).toBeGreaterThan(0.09);
      expect(tail.welch).toBeLessThan(tail.ordinary);
      expect(rate(seed, 0).welch, `ziarno ${seed}`).toBeLessThan(0.09);
    }
  });
});

describe('8.D2: zadania', () => {
  it('zadanie 1: średnia ważona 20,65, pomyłki 21,0 / 21,33 / 22,5, wyjaśnienie z liczbami ze specyfikacji', () => {
    const t = task<NumericTask>('8.D2-z1');
    expect(t.answer).toBeCloseTo(REF.z1.mw, 9);
    expect(t.answerText).toBe('20,65');
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([21, 21.33, 22.5]);
    expect(gradeTask(t, '20,65').correct).toBe(true);
    expect(gradeTask(t, '20,65 ms').correct).toBe(true);
    for (const wrong of ['21', '21,33', '22,5']) expect(gradeTask(t, wrong).correct, wrong).toBe(false);
    const ex = richToPlain(t.explanation);
    expect(ex).toContain('F Welcha = 5,77');
    expect(ex).toContain('9,4');
    expect(ex).toContain('p = 0,023');
    expect(ex).toContain('F = 9,71');
    expect(ex).toContain('p < 0,001');
    expect(richToPlain(t.solution.join(' '))).toContain('438,75 / 21,25 = 20,65');
  });

  it('zadanie 2: błędne zdania s2 i s3; stopnie swobody Welcha ok. 30 zamiast 403', () => {
    const t = task<{ segments: Array<{ id: string; text: string; isError: boolean; why: string }>; samples: { correct: string[] } }>('8.D2-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
    expect(t.segments[1].text).toContain('F = 4,2, p = 0,006');
    expect(t.segments[2].text).toContain('407 − 4 = 403');
    expect(t.segments[2].why).toContain('ok. 30');
  });

  it('zadanie 3: odpowiedź 3 ms na ziarnach 1–20, Welch przy 3 ms blisko 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.D2-z3');
    for (let seed = 1; seed <= 20; seed++) {
      const verdicts = [1.5, 2, 3, 4, 6].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), sdBeta: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const env = makeEnv(1, { sdBeta: 3 });
    const r = t.demo.readouts!(t.demo.init(env), env);
    expect(r[1].value!).toBeGreaterThan(0.035);
    expect(r[1].value!).toBeLessThan(0.07);
    expect(r[0].value!).toBeGreaterThan(0.12);
    expect(t.prompt).toContain('alarmuje w ponad 12% światów');
  });

  it('zadanie 4: poprawna opcja A, pozostałe z „Kusi, bo…”; liczby odwróconego układu w wyjaśnieniu', () => {
    const t = task<ChoiceTask>('8.D2-z4');
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['duza-duzy']);
    for (const o of t.options.filter((x) => !x.correct)) expect(o.why).toContain('Kusi, bo');
    expect(t.options[0].why).toMatch(/alarmuje w \d+(,\d)?% światów, a Welch w \d(,\d)?%/);
    expect(gradeTask(t, ['duza-duzy']).correct).toBe(true);
    expect(gradeTask(t, ['mala-duzy']).correct).toBe(false);
  });
});

describe('8.D2: ściąga i słownik', () => {
  it('ściąga bez C#, z wzorami słownymi i uruchomionym Pythonem; słownik ma nowe hasło', () => {
    const json = JSON.stringify(lesson.sheet);
    expect(json).not.toContain('csharp');
    expect(lesson.sheet.words.some((w) => w.name === 'waga grupy' && w.formula.startsWith('liczba sesji'))).toBe(true);
    expect(lesson.sheet.python.map((p) => p.code).join(' ')).toContain('# wydruk: F = 1.18, stopnie swobody 2 i 12.2, p = 0.340');
    expect(lesson.sheet.sql[0].code).toContain('`projekt.stacja.sesje`');
    expect(findTerm('analiza wariancji Welcha')).toBeDefined();
  });
});
