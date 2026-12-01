/**
 * Lekcja 8.A6 „Test z dla odsetka” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe przeliczone w Pythonie (numpy, scipy: norm.sf, binom.pmf, binomtest).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import { cardLayoutProblems } from '../../src/engine/testCard';
import lesson from '../../src/lessons/8.A6/lesson';
import { alphaZ, minNForDown, zScore, SCAN_N_VALUES } from '../../src/lessons/8.A6/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
/** scipy: z = (102/400 − 0,3) / √(0,3 × 0,7 / 400); p = 2 × norm.sf(|z|); binomtest(102, 400, 0,3); Wilson; poprawka na ciągłość. */
const MAIN = { z: -1.9639610121239308, se: 0.0229128784747792, p: 0.04953461343562726, exact: 0.04960562069842934, zc: -1.9094065395649327, pc: 0.05620966783119121, sym: 0.05601334590287827, lo: 0.21475670087938903, hi: 0.2999043233444163 };
/** Przypadek rzadki: 5 błędów na 200 sesji, norma 1%. */
const RARE = { z: 2.1320071635561044, p: 0.03300625766123251, exact: 0.05174626363078591, pc: 0.07562211699971225 };

const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.A6: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna; dane mają 102 z 400 i 5 z 200', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 7, 12345]) {
      const { states } = runSteps(lesson, seed);
      const s = states[0];
      const r = s.result;
      expect(r.statistic).toBeCloseTo(MAIN.z, 9);
      expect(r.pValue).toBeCloseTo(MAIN.p, 9);
      expect(r.ci!.lower).toBeCloseTo(MAIN.lo, 7);
      expect(r.ci!.upper).toBeCloseTo(MAIN.hi, 7);
      expect((r.details as { exact: number }).exact).toBeCloseTo(MAIN.exact, 9);
      let k = 0;
      for (const v of s.data.entries) k += v;
      let e = 0;
      for (const v of s.data.errors) e += v;
      expect([s.data.entries.length, k, s.data.errors.length, e]).toEqual([400, 102, 200, 5]);
    }
    expect(runSteps(lesson, 1).states[0].data.entries).not.toEqual(runSteps(lesson, 2).states[0].data.entries);
  });

  it('przeliczenie inną drogą: z, p i słupki dzwonu z surowych liczb (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const k = lesson.steps.findIndex((s) => s.id === 'miara');
      const fs = lesson.steps[k].formulas!(states[k + 1], env);
      const z = fs.find((f) => f.result.label === 'z')!;
      let cuts = 0;
      for (const v of states[k + 1].data.entries) cuts += v;
      expect(z.result.value).toBeCloseTo((cuts / 400 - 0.3) / Math.sqrt((0.3 * 0.7) / 400), 9);
      expect(fs.find((f) => f.result.label === 'błąd standardowy')!.result.value).toBeCloseTo(MAIN.se, 9);
      expect(fs.find((f) => f.result.label === 'wartość p z dzwonu')!.result.value).toBeCloseTo(MAIN.p, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(60);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, DEFAULT);
    const text = (id: string): string => {
      const k = lesson.steps.findIndex((s) => s.id === id);
      return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    };
    expect(text('dane')).toContain('102 / 400 = 25,5%');
    expect(text('dane')).toContain('400 × 0,3 = 120');
    expect(text('dzwon')).toContain('400 × 0,3 × 0,7 = 84');
    expect(text('dzwon')).toContain('√84 = 9,17.');
    expect(text('miara')).toContain('= 0,02291.');
    expect(text('miara')).toContain('= −1,96.');
    expect(text('miara')).toContain('= 0,0495.');
    expect(text('miara')).toContain('daje 0,0496.');
    expect(text('rzadki')).toContain('= 2,13,');
    expect(text('rzadki')).toContain('p = 0,0330,');
    expect(text('rzadki')).toContain('p = 0,0517,');
    expect(text('rzadki')).toContain('p = 0,0756.');
    expect(text('rzadki')).toContain('200 × 0,01 = 2 błędów');
    expect(text('rzadki')).toContain('200 × 0,99 = 198.');
    expect(text('efekt')).toContain('= −4,5 punktu procentowego');
    expect(text('efekt')).toContain('0,255 / 0,300 = 0,85:');
    expect(text('efekt')).toContain('21,48 … 29,99%.');
    expect(text('symulacja')).toContain('dzwon bez poprawki daje 0,0495, dzwon z poprawką na ciągłość 0,0562');
    expect(text('symulacja')).toContain('rachunek ze słupków dla tej samej reguły: 0,0560');
    expect(text('symulacja')).toContain('test dokładny z 8.A5 0,0496');
    expect(text('symulacja')).toContain('102 lub mniej albo 138 lub więcej');
    expect(text('symulacja')).toContain('(102 lub mniej albo 139 lub więcej)');
  });

  it('wartości zależne od danych: z poprawką, dokładnie i rzadkie zgodne ze scipy', () => {
    expect(zScore(102, 400, 0.3, { continuity: true }).z).toBeCloseTo(MAIN.zc, 9);
    expect(zScore(102, 400, 0.3, { continuity: true }).p).toBeCloseTo(MAIN.pc, 9);
    expect(zScore(5, 200, 0.01).z).toBeCloseTo(RARE.z, 9);
    expect(zScore(5, 200, 0.01).p).toBeCloseTo(RARE.p, 9);
    expect(zScore(5, 200, 0.01, { continuity: true }).p).toBeCloseTo(RARE.pc, 9);
    expect(zScore(102, 400, 0.3, { seFromResult: true }).z).toBeCloseTo(-2.064877456505093, 9);
    expect(zScore(0, 200, 0.01, { seFromResult: true }).z).toBe(-Infinity);
  });

  it('karta testu wypełnia się krok po kroku; dzwon dopiero od kroku „dzwon”', () => {
    const { views } = runSteps(lesson, DEFAULT);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const opac = (i: number): number => {
      const a = views[i].actors.find((x) => x.id === 'dzwon' && x.kind === 'lines')!;
      return a.kind === 'lines' ? (a.series[0].opacity ?? 1) : -1;
    };
    const dz = lesson.steps.findIndex((s) => s.id === 'dzwon') + 1;
    expect(opac(dz - 1)).toBe(0);
    expect(opac(dz)).toBe(1);
  });

  it('krok o przypadku rzadkim pokazuje słupki w górnym pasie i wraca do wejść w następnym', () => {
    const { views } = runSteps(lesson, DEFAULT);
    const rz = lesson.steps.findIndex((s) => s.id === 'rzadki') + 1;
    const has = (i: number, id: string): boolean => views[i].actors.some((a) => a.id === id);
    expect(has(rz, 'rzadkie-slupki')).toBe(true);
    expect(has(rz, 'wejscia')).toBe(false);
    expect(has(rz + 1, 'rzadkie-slupki')).toBe(false);
    expect(has(rz + 1, 'wejscia')).toBe(true);
    expect(has(rz, 'null-bars')).toBe(true);
  });

  it('symulacja: 200 000 tygodni, p bliskie rachunkowi „tak samo daleko od środka” (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const sim = runSteps(lesson, seed).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(200_000);
      expect(Math.abs(sim.pValue - MAIN.sym), `ziarno ${seed}`).toBeLessThan(0.0025);
      expect(sim.pValue).toBeGreaterThan(MAIN.p);
    }
  });
});

describe('8.A6: rzeczywisty odsetek fałszywych alarmów (suma dwumianowa, scipy)', () => {
  it('norma 1%: w górę i w dół dla kolejnych liczb sesji', () => {
    const ref: Array<[number, number, number]> = [
      [50, 0.08943531309603067, 0], [100, 0.07937320225218036, 0], [200, 0.05174626363078593, 0], [300, 0.032750946402779084, 0],
      [400, 0.05023741578202477, 0.0179505532750452], [1000, 0.02639103540960788, 0.010072654772014359],
    ];
    for (const [n, up, down] of ref) {
      const a = alphaZ(n, 0.01);
      expect(a.up, `n=${n}`).toBeCloseTo(up, 9);
      expect(a.down, `n=${n}`).toBeCloseTo(down, 9);
    }
    expect(alphaZ(381, 0.01).down).toBeCloseTo(0.02172746913542614, 9);
    expect(alphaZ(380, 0.01).down).toBe(0);
    expect(alphaZ(300, 0.005).up).toBeCloseTo(0.065170183578687, 9);
    expect(minNForDown(0.01)).toBe(381);
  });
});

describe('8.A6: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sets: Array<Record<string, number | boolean>> = [{}, { n: 20, p0: 0.002, k: 0 }, { n: 5000, p0: 0.5, k: 2500 }, { n: 20, p0: 0.5, k: 10 }, { n: 5000, p0: 0.002, k: 40 }, { n: 400, p0: 0.01, k: 2, cont: true }];
    for (const q of sets) {
      const env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...q });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(q))).toEqual([]);
    }
    const t1 = lesson.traps[0].demo!;
    for (const n of SCAN_N_VALUES) {
      const env = makeEnv(DEFAULT, { n });
      expect(labelProblems(t1.view(t1.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 1, n=${n}`)).toEqual([]);
    }
    const t2 = lesson.traps[1].demo!;
    for (const dane of ['wejscia', 'zero']) for (const blad of [false, true]) {
      const env = makeEnv(DEFAULT, { dane, blad });
      expect(labelProblems(t2.view(t2.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 2, ${dane}/${blad}`)).toEqual([]);
    }
    const z3 = task<ManipulationTask>('8.A6-z3').demo;
    for (const sesje of SCAN_N_VALUES) {
      const env = makeEnv(DEFAULT, { sesje });
      expect(labelProblems(z3.view(z3.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3, ${sesje}`)).toEqual([]);
    }
  });

  it('animacje: ciągłość aktorów', () => {
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

describe('8.A6: predykcje, pułapki, piaskownica', () => {
  it('predykcja o dzwonie: „prawie idealnie” trafione, reszta daleko', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const p = lesson.steps.find((s) => s.id === 'dzwon')!.predict as PredictTask;
    const st = states[2];
    expect(p.reveal('ideal', st, env).verdict).toBe('trafione');
    expect(p.reveal('krzywo', st, env).verdict).toBe('daleko');
    expect(p.reveal('nie', st, env).verdict).toBe('daleko');
  });

  it('predykcja o rzadkim zdarzeniu: nazwana pomyłka („takie samo”) nigdy nie jest „blisko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps.find((s) => s.id === 'rzadki')!.predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const st = states[4];
      expect(p.reveal('takie', st, env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(p.reveal('wieksze', st, env).verdict).toBe('daleko');
      expect(p.reveal('mniejsze', st, env).verdict).toBe('trafione');
    }
    expect(gradePredict(p, 'mniejsze', undefined, makeEnv(1, {})).truthText).toContain('0,0330');
  });

  it('piaskownica: domyślne ustawienia = kroki; odczyty z i alarmy zgodne z rachunkiem', () => {
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const r = lesson.sandbox.readouts!(lesson.sandbox.init(env), env);
    const by = (label: string): string => r.find((x) => x.label === label)!.text;
    expect(by('z')).toBe('−1,96');
    expect(by('p z dzwonu')).toBe('0,0495');
    expect(by('p dokładne (słupki nie wyższe)')).toBe('0,0496');
    expect(by('wejścia × wartość odniesienia')).toContain('120');
    const env2 = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), n: 400, p0: 0.01, k: 2 });
    const r2 = lesson.sandbox.readouts!(lesson.sandbox.init(env2), env2);
    expect(r2.find((x) => x.label === 'rzeczywisty odsetek fałszywych alarmów testu z')!.text).toBe('6,8% (w górę 5,0%, w dół 1,8%)');
    expect(r2.find((x) => x.label === 'wejścia × wartość odniesienia')!.text).toContain('poniżej');
  });

  it('piaskownica: akcja „1 000 tygodni” kończy z 1 000 tygodniami, odsetek alarmów bliski rachunkowi', () => {
    const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
    const st = lesson.sandbox.init(env);
    const gen = lesson.sandbox.actions![0].run(st, env);
    let res = gen.next();
    while (!res.done) res = gen.next();
    const w = res.value.weeks!;
    expect(w.done).toBe(1000);
    expect(w.counts.reduce((a: number, b: number) => a + b, 0) + w.outside).toBe(1000);
    const a = alphaZ(400, 0.3);
    expect(Math.abs(w.alarms / 1000 - (a.up + a.down))).toBeLessThan(0.03);
  });

  it('pułapka 1: odczyty „w górę / w dół” przy 200 i 400 sesjach', () => {
    const d = lesson.traps[0].demo!;
    const at = (n: number): string[] => {
      const env = makeEnv(DEFAULT, { n });
      return d.readouts!(d.init(env), env).map((x) => x.text);
    };
    expect(at(200).slice(1, 4)).toEqual(['5,2%', '0,0%', '5,2%']);
    expect(at(400).slice(1, 4)).toEqual(['5,0%', '1,8%', '6,8%']);
  });

  it('pułapka 2: z z wyniku −2,06 i minus nieskończoność przy zerze błędów', () => {
    const d = lesson.traps[1].demo!;
    const read = (dane: string, blad: boolean): string[] => {
      const env = makeEnv(DEFAULT, { dane, blad });
      return d.readouts!(d.init(env), env).map((x) => x.text);
    };
    expect(read('wejscia', false)[0]).toBe('−1,96');
    expect(read('wejscia', true)[0]).toBe('−2,06');
    expect(read('zero', true)[0]).toBe('minus nieskończoność');
    expect(read('zero', false)[0]).toBe('−1,42');
  });
});

describe('8.A6: zadania', () => {
  it('zadanie 1: z = −1,85, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.A6-z1');
    expect(t.answer).toBeCloseTo(-1.851640199545103, 9);
    expect(Math.round(t.mistakes![0].value * 100) / 100).toBe(-1.99);
    expect(Math.round(t.mistakes![1].value * 100) / 100).toBe(-0.13);
    for (const ok of ['−1,85', '-1,85', '−1,851', '−1,86']) expect(gradeTask(t, ok).correct, ok).toBe(true);
    for (const bad of ['−1,99', '−0,13', '1,85', '−1,96']) expect(gradeTask(t, bad).correct, bad).toBe(false);
  });

  it('zadanie 2: błędne są zdania drugie i czwarte', () => {
    const t = task<FindErrorTask>('8.A6-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(gradeTask(t, ['s2', 's4']).correct).toBe(true);
    expect(gradeTask(t, ['s2']).correct).toBe(false);
    expect(richToPlain(t.segments[1].why)).toContain('= 1,5 błędu');
    expect(richToPlain(t.segments[1].why)).toContain('6,5%');
    expect(richToPlain(t.segments[3].why)).toContain('−1,23');
  });

  it('zadanie 3: odpowiedź 400 sesji na kilku ziarnach, każde ustawienie ma prawdziwy status', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.A6-z3');
    for (const seed of [DEFAULT, 2, 3]) {
      const verdicts = SCAN_N_VALUES.map((n) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), sesje: n });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts.map((v, i) => (v ? SCAN_N_VALUES[i] : 0)).filter(Boolean), `ziarno ${seed}`).toEqual([400]);
    }
    const env = makeEnv(DEFAULT, { sesje: 350 });
    const grade = gradeManipulation(t, t.demo.init(env), env);
    expect(grade.ok).toBe(false);
    expect(richToPlain(grade.status)).toContain('nie przekracza progu');
    const readout = t.demo.readouts!(t.demo.init(env), env);
    expect(readout.find((x) => x.label === 'z przy zerze błędów')!.text).toBe('−1,88');
  });

  it('zadanie 4: wybór — poprawna tylko opcja A', () => {
    const t = task<ChoiceTask>('8.A6-z4');
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a']);
    expect(gradeTask(t, ['a']).correct).toBe(true);
    expect(gradeTask(t, ['b']).correct).toBe(false);
    expect(richToPlain(t.options[0].why)).toContain('dzwon daje p = 0,0495, test dokładny 0,0496');
  });
});

describe('8.A6: słownik', () => {
  it('odnośniki [[…]] trafiają w słownik (kroki, predykcje, zadania, pułapki)', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => {
      texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env));
      if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    });
    for (const t of lesson.tasks) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    }
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(findTerm('test z dla odsetka')).toBeDefined();
  });
});

describe('8.A6: poprawki po kontroli', () => {
  it('pułapka 1 nie zdradza odpowiedzi zadania 3 (381 / 400 sesji)', () => {
    const t1 = lesson.traps[0];
    const text = `${t1.body} ${t1.watch ?? ''}`;
    expect(text).not.toContain(`${minNForDown(0.01)} sesji`);
    expect(text).not.toMatch(/\b400\b/);
    expect(text).toMatch(/Reguła 10 \/ 10 wymaga tu 1\s000 sesji\./);
  });
  it('odmiana po „w/przy” i „spodziewane … błędy”', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const rare = lesson.steps.find((s) => s.id === 'rzadki')!.predict!;
    expect(rare.prompt).toContain('W 200 sesjach padło 5 błędów');
    const z2 = task<FindErrorTask>('8.A6-z2');
    expect(z2.segments.map((s) => s.why).join(' ')).toContain('przy 300 sesjach 0 błędów');
    expect(z2.correctReasoning).toContain('i 300 sesjach spodziewamy się');
    expect(task<ManipulationTask>('8.A6-z3').explanation).toContain('Przy 350 sesjach z dla zera');
    const k = lesson.steps.length - 1;
    expect(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env))).toContain('spodziewane 2 błędy to za mało');
  });
  it('krok 3 zaczyna zdania wielką literą; krok 1 rozróżnia p skrótu i pole słupków', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const at = (id: string): string => { const k = lesson.steps.findIndex((s) => s.id === id); return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)); };
    expect(at('miara')).toMatch(/^Test z dla odsetka/);
    expect(at('miara')).toContain('. Błąd standardowy (standard error)');
    expect(at('miara')).toContain('. Test dokładny (zob. 8.A5)');
    expect(at('dane')).toMatch(/podpis „p = \d,\d{3}” pod słupkami/);
    expect(at('dane')).toContain('ich pole wynosi');
  });
  it('zadanie 4: poprawna opcja bez liczb; ściąga mówi o tygodniach, nie o tasowaniach', () => {
    expect(task<ChoiceTask>('8.A6-z4').options.find((o) => o.id === 'a')!.text).toBe('praktycznie to samo');
    const row = lesson.sheet.words.find((w) => w.name === 'odpowiednik symulacyjny')!;
    expect(row.formula).toContain('(liczba wylosowanych tygodni + 1)');
    expect(row.formula).not.toContain('tasowań');
  });
  it('pułapka 2: podpis „p < 0,0001” bez „=”', () => {
    const demo = lesson.traps[1].demo!;
    const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), dane: 'zero', blad: true });
    const v = demo.view(demo.init(env), env);
    const texts = v.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((it) => it.text) : []));
    expect(texts.some((t) => t.includes('p = <'))).toBe(false);
    for (const set of ['wejscia', 'zero']) for (const blad of [false, true]) {
      const e = makeEnv(DEFAULT, { ...defaultParams(demo.params), dane: set, blad });
      const all = demo.view(demo.init(e), e).actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((it) => it.text) : []));
      expect(all.filter((t) => t.includes('p = <'))).toEqual([]);
    }
  });
});
