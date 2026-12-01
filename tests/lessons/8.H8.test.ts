/**
 * Lekcja 8.H8 „Test Rayleigha (kierunki)” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe: python (numpy / scipy), skrypt z docs/specs/8.H8.md (rayleighTest, chi2.sf, wzór Zara dla 2D).
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { findTerm } from '../../src/content/glossary';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { BANDS, cardLayoutProblems } from '../../src/engine/testCard';
import type { ActorSpec, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, TableOverlay, Trap } from '../../src/engine/types';
import lesson from '../../src/lessons/8.H8/lesson';
import {
  ALPHA, DIRS, N, RANDOM_SETS, REF1, T3_REF, T3_SAMPLES, TRAP1_WORLD, TRAP2_MAX, addWorld, alarmsOver, countAtLeast, noAlarms, randomMeasure, randomWorld, summarize, summarizeFlat, unitOf,
} from '../../src/lessons/8.H8/model';
import { LESSON, keyImage, LOOK0 } from '../../src/lessons/8.H8/scene';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

/** Python: R̄, miara, p, suma, kierunek średni, wersja 2D. */
const REF = { rbar: 0.3480613495858812, stat: 10.903203276799049, p: 0.012260974102422353, sum: [1.22812312, 3.58947055, -9.72828081], length: 10.441840487576435, yaw: -7.195104, pitch: 20.106023, flat: { rbar: 0.3059801349160918, z: 2.808715288898092, p: 0.05911706375512015 } };
const ANSWERS = { '8.H8-p-losowe': 0.17 };
const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const textOf = (id: string, seed = 1, field: 'what' | 'why' = 'what'): string => {
  const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
  const k = idx(id);
  return richToPlain(resolveText(lesson.steps[k][field], states[k + 1], env));
};

describe('8.H8: liczby kroków', () => {
  it('wynik testu zgadza się z pythonem i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.stat, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.df).toBe(3);
      expect(r.effects[0].value).toBeCloseTo(REF.rbar, 9);
    }
  });

  it('inną drogą: strzałki z kątów, suma, długość, R̄ (pętla, bez funkcji modelu)', () => {
    let x = 0, y = 0, z = 0;
    for (const [yaw, pitch] of DIRS) {
      const a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180;
      x += -Math.sin(a) * Math.cos(b);
      y += Math.sin(b);
      z += -Math.cos(a) * Math.cos(b);
    }
    REF.sum.forEach((v, k) => expect([x, y, z][k]).toBeCloseTo(v, 6));
    expect(Math.hypot(x, y, z)).toBeCloseTo(REF.length, 9);
    expect(Math.hypot(x, y, z) / DIRS.length).toBeCloseTo(REF.rbar, 9);
    const s = summarize(LESSON.vectors);
    expect(s.yaw).toBeCloseTo(REF.yaw, 5);
    expect(s.pitch).toBeCloseTo(REF.pitch, 5);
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
    expect(found).toBeGreaterThan(25);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    expect(textOf('dane')).toContain('21 z 30 graczy patrzy w przednią połowę');
    const w = textOf('wypadkowa');
    expect(w).toContain('(1,23; 3,59; −9,73)');
    expect(w).toContain('(−9,73)²) = 10,44');
    expect(w).toContain('10,44 / 30 = 0,348');
    expect(w).toContain('7° w prawo i 20° w górę');
    expect(textOf('katy')).toContain('= 0°');
    const p = textOf('p');
    expect(p).toContain('3 × 30 × 0,1211 = 10,90');
    expect(p).toContain('p = 0,012');
    expect(p).toContain('3 stopniach swobody');
    expect(textOf('efekt')).toContain('R̄ = 0,348 to słabe skupienie na skali od 0');
    expect(textOf('efekt')).toContain('średnio 66° od niej');
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const f = lesson.steps[idx('dane')].formulas!(states[idx('dane') + 1], env).map(numbersLine);
    expect(f[0]).toBe('21 / 30 = 0,70');
    // wielkość efektu: średni kąt od tablicy (nie zależy od liczby graczy), nie iloraz R̄ danych / R̄ losowych
    const fe = lesson.steps[idx('efekt')].formulas!(states[idx('efekt') + 1], env);
    expect(fe.map(numbersLine)).toEqual(['1 992 / 30 = 66']);
    // wzór długości sumy: etykiety mówią o kwadratach
    const fw = lesson.steps[idx('wypadkowa')].formulas!(states[idx('wypadkowa') + 1], env)[0];
    const labels = fw.expr.filter((t) => typeof t !== 'string').map((t) => (t as { label: string }).label);
    expect(labels).toEqual(['(suma strzałek w prawo)²', '(suma strzałek w górę)²', '(suma strzałek do widza)²']);
    // ściąga: symulacja to losowanie, nie tasowanie
    const sim = lesson.sheet.words.find((w) => w.name === 'odpowiednik symulacyjny')!;
    expect(sim.formula).toContain('(liczba losowań + 1)');
    expect(sim.formula).not.toContain('tasowań');
  });

  it('pułapka 2 startuje od najmniejszej liczby graczy (polecenie „w prawo” wykonalne)', () => {
    const t2 = lesson.traps[1];
    const nParam = t2.demo!.params.find((q) => q.id === 'n')!;
    expect(nParam.default).toBe(Math.min(...(nParam.values as number[])));
    expect(t2.watch).toContain('w prawo');
  });

  it('kierunki w pionie niosą skupienie: 20 z 30 patrzy w górę, rzut na podłogę daje inne R̄ i p', () => {
    expect(LESSON.vectors.filter((v) => v[1] > 0).length).toBe(20);
    const flat = summarizeFlat(LESSON.vectors);
    expect(flat.rbar).toBeCloseTo(REF.flat.rbar, 9);
    expect(flat.z).toBeCloseTo(REF.flat.z, 9);
    expect(flat.p).toBeCloseTo(REF.flat.p, 9);
    expect(flat.rbar).toBeLessThan(REF.rbar);
  });
});

describe('8.H8: świat bez efektu i symulacja', () => {
  it('losowe zestawy: średnie R̄ blisko 0,92 / pierwiastek z n, 95% poniżej ok. 0,29 (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = randomWorld(makeEnv(seed, {}));
      expect(w.mean, `ziarno ${seed}`).toBeGreaterThan(0.16);
      expect(w.mean, `ziarno ${seed}`).toBeLessThan(0.178);
      expect(w.q95, `ziarno ${seed}`).toBeGreaterThan(0.27);
      expect(w.q95, `ziarno ${seed}`).toBeLessThan(0.315);
      expect(w.rbars.length).toBe(RANDOM_SETS);
    }
  });

  it('predykcja: zero zawsze „daleko”, wartość zgodna z rachunkiem „trafione” (ziarna 1–20)', () => {
    const p = lesson.steps[idx('losowe')].predict as PredictTask;
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const st = states[idx('losowe') + 1];
      expect(p.reveal(0, st, env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(p.reveal(0.03, st, env).verdict, `ziarno ${seed}`).toBe('daleko');
      expect(p.reveal(0.17, st, env).verdict, `ziarno ${seed}`).toBe('trafione');
      expect(p.reveal(0.9, st, env).verdict, `ziarno ${seed}`).toBe('daleko');
    }
  });

  it('przebieg domyślny: p z symulacji i odsetek losowych zestawów blisko wzoru, kroki 4–5 zgodne', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(2000);
      expect(sim.pValue, `ziarno ${seed}`).toBeGreaterThan(0.004);
      expect(sim.pValue, `ziarno ${seed}`).toBeLessThan(0.025);
      const share = countAtLeast(randomWorld(env), REF.rbar) / RANDOM_SETS;
      expect(share, `ziarno ${seed}`).toBeGreaterThan(0.003);
      expect(share, `ziarno ${seed}`).toBeLessThan(0.027);
    }
  });

  it('losowanie symulacji to miara 3 × n × R̄² (średnia bliska 3 stopniom swobody)', () => {
    const rng = makeEnv(3, {}).rng(9);
    let s = 0;
    for (let i = 0; i < 4000; i++) s += randomMeasure(rng, N);
    expect(s / 4000).toBeGreaterThan(2.85);
    expect(s / 4000).toBeLessThan(3.15);
  });

  it('karta testu wypełnia się krok po kroku; rozkład chi-kwadrat dopiero od kroku „p”', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const k = idx('p') + 1;
    expect(views[k - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[k].actors.some((a) => a.id === 'null-curve')).toBe(true);
    const rows = (views[k] .overlays![0] as TableOverlay).rows.map((r) => `${r.header}: ${r.cells[0].text}`);
    expect(rows.join(' | ')).toContain('wartość p: p = 0,012');
  });
});

describe('8.H8: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki i sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    for (const n of [5, 2000]) for (const k of [1, 15]) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), n, k });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `n=${n}, k=${k}`)).toEqual([]);
    }
    for (const t of lesson.traps as Trap[]) {
      const demo = t.demo!;
      const toggles = demo.params.filter((p) => p.kind === 'toggle');
      const variants = toggles.length > 0 ? [true, false] : [undefined];
      for (const value of variants) {
        const params = { ...defaultParams(demo.params), ...(toggles[0] && value !== undefined ? { [toggles[0].id]: value } : {}) };
        const env = makeEnv(DEFAULT, params);
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${String(value)}`)).toEqual([]);
      }
      if (demo.params[0]?.values) for (const v of demo.params[0].values) {
        const env = makeEnv(DEFAULT, { [demo.params[0].id]: v });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}`)).toEqual([]);
      }
    }
    const z4 = task<PredictTask>('8.H8-z4');
    const e4 = makeEnv(DEFAULT, {});
    expect(labelProblems(z4.demo!.view(z4.demo!.init(e4), e4), AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
    const z3 = task<ManipulationTask>('8.H8-z3');
    for (const k of T3_SAMPLES) {
      const env = makeEnv(DEFAULT, { k });
      expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3/${k}`)).toEqual([]);
    }
  });

  it('obraz górny i środkowy mieści się w swoich pasach (kroki i klatki animacji łańcucha)', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('wypadkowa');
    const frames: SceneSpec[] = [...views];
    for (let i = 0; i <= 20; i++) frames.push(lesson.steps[k].animate!.frame(states[k], states[k + 1], i / 20, env));
    const own = (a: ActorSpec): boolean => !a.id.startsWith('null-') && !a.id.startsWith('sim-');
    const x0 = BANDS.top.x0 - 0.05, x1 = BANDS.top.x1 + 0.05, y0 = BANDS.middle.y0 - 0.3, y1 = BANDS.top.y1 + 0.05;
    frames.forEach((v, i) => {
      for (const a of v.actors.filter(own)) {
        const pts: Array<[number, number]> = [];
        if (a.kind === 'lines') a.series.forEach((s) => s.points.forEach((p) => pts.push([p[0], p[1]])));
        if (a.kind === 'blocks') a.items.forEach((b) => pts.push([b.pos[0], b.pos[1]]));
        for (const [x, y] of pts) {
          if (a.id === 'bars' || a.id === 'bars-os') continue;
          expect(x >= x0 && x <= x1 && y >= y0 && y <= y1, `klatka ${i}, ${a.id}: (${x.toFixed(2)}; ${y.toFixed(2)}) poza pasem`).toBe(true);
        }
      }
    });
    // łańcuch w stanie końcowym: ten sam, co w ostatniej klatce animacji
    const last = frames[frames.length - 1];
    expect(JSON.stringify(last.actors.find((a) => a.id === 'suma'))).toBe(JSON.stringify(views[k + 1].actors.find((a) => a.id === 'suma')));
    expect(keyImage(LOOK0, randomWorld(env)).length).toBeGreaterThan(5);
  });
});

describe('8.H8: zadania', () => {
  it('zadanie 1: R̄ = 0,53, pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.H8-z1');
    expect(t.answer).toBeCloseTo(Math.sqrt(10) / 6, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([0.67, 0.5, 3.16]);
    expect(gradeTask(t, '0,53').correct).toBe(true);
    expect(gradeTask(t, '0,527').correct).toBe(true);
    expect(gradeTask(t, '0,67').correct).toBe(false);
    expect(t.explanation).toContain('= 5,00');
    expect(t.explanation).toContain('p = 0,17');
  });

  it('zadanie 2: błędne są zdania 1 i 3', () => {
    const t = task<FindErrorTask>('8.H8-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
    expect(richToPlain(t.segments[2].text)).toContain('R̄ = 0,07');
  });

  it('zadanie 3: odpowiedź 5 próbek na gracza na kilku ziarnach, odsetki bliskie offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.H8-z3');
    for (const seed of [1, 2, 3, 12345]) {
      const verdicts = T3_SAMPLES.map((k) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), k });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
      T3_SAMPLES.forEach((k, i) => {
        const env = makeEnv(seed, { k });
        const rate = t.demo.readouts!(t.demo.init(env), env)[0].value!;
        expect(Math.abs(rate - T3_REF[i]), `ziarno ${seed}, k = ${k}`).toBeLessThan(0.04);
      });
    }
  });

  it('zadanie 4: „mniejsze” trafione, „podobne” blisko, „większe” daleko; prawda z danych', () => {
    const t = task<PredictTask>('8.H8-z4');
    const env = makeEnv(1, {});
    const state = t.demo!.init(env);
    expect(gradePredict(t, 'mniejsze', state, env).truthText).toBe('0,306 zamiast 0,348');
    expect(gradePredict(t, 'mniejsze', state, env).correct).toBe(true);
    expect(gradePredict(t, 'wieksze', state, env).correct).toBe(false);
    expect(t.reveal('podobne', state, env).verdict).toBe('blisko');
    expect(t.reveal('wieksze', state, env).verdict).toBe('daleko');
    expect(richToPlain(t.reveal('mniejsze', state, env).comment)).toContain('p = 0,059 zamiast 0,012');
  });
});

describe('8.H8: pułapki, piaskownica, odsetki offline', () => {
  it('pułapka 1: dwa przeciwne zwroty — R̄, brak wykrycia i wykrycie po podwojeniu kątów (świeża symulacja)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const a = alarmsOver(TRAP1_WORLD, makeEnv(5, {}).rng(3), 1500);
    expect(Math.abs(a.rbarSum / a.done - REF1.rbar)).toBeLessThan(0.012);
    expect(a.rayleigh / a.done).toBeLessThan(REF1.rayleighBelow + 0.002);
    expect(a.doubled / a.done).toBeGreaterThan(REF1.doubled - 0.03);
    const single = alarmsOver({ ...TRAP1_WORLD, layout: 'jeden' }, makeEnv(5, {}).rng(4), 300);
    expect(single.rayleigh / single.done).toBeGreaterThan(0.95);
    expect(addWorld(noAlarms(), [unitOf(0, 0), unitOf(180, 0)]).rayleigh).toBe(0);
  });

  it('pułapka 1: pokaz — pokazane odsetki z akcji mają sens', () => {
    const demo = (lesson.traps[0] as Trap).demo!;
    const env = makeEnv(DEFAULT, defaultParams(demo.params));
    const start = demo.init(env);
    const g = demo.actions![0].run(start, env);
    let r = g.next();
    while (!r.done) r = g.next();
    const rows = demo.readouts!(r.value, env);
    const by = (label: string): number => rows.find((x) => x.label.includes(label))!.value!;
    expect(by('test Rayleigha')).toBeLessThan(0.02);
    expect(by('podwojone kąty')).toBeGreaterThan(0.93);
  });

  it('pułapka 2: przy dużej liczbie graczy p małe (zwykle poniżej 0,001), R̄ blisko modelu, przy 30 graczach p zwykle duże (ziarna 1–20)', () => {
    const demo = (lesson.traps[1] as Trap).demo!;
    let tiny = 0, smallBig = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const big = demo.init(makeEnv(seed, { n: TRAP2_MAX }));
      const small = demo.init(makeEnv(seed, { n: 30 }));
      if (big.s.p < 0.001) tiny++;
      expect(big.s.p, `ziarno ${seed}`).toBeLessThan(0.05);
      expect(big.s.rbar, `ziarno ${seed}`).toBeLessThan(0.1);
      expect(big.s.rbar, `ziarno ${seed}`).toBeGreaterThan(0.03);
      if (small.s.p > 0.05) smallBig++;
    }
    expect(tiny).toBeGreaterThanOrEqual(12);
    expect(smallBig).toBeGreaterThanOrEqual(15);
  });

  it('piaskownica: układ „dwa zwroty” — po podwojeniu kątów wersja 2D wykrywa kierunek, a 3D nie (ziarna 1–5)', () => {
    const sb = lesson.sandbox;
    let seen = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const env = makeEnv(seed, { ...defaultParams(sb.params), layout: 'dwa', kappa: 4, pitch: 0, double: true });
      const s = sb.init(env);
      if (s.flat.p < ALPHA && s.s.p > ALPHA) seen++;
    }
    expect(seen).toBeGreaterThanOrEqual(4);
  });

  it('piaskownica: akcje dobiegają końca, odczyty zawierają p i R̄', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(DEFAULT, defaultParams(sb.params));
    const s = sb.init(env);
    const labels = sb.readouts!(s, env).map((r) => r.label);
    expect(labels).toContain('R̄');
    expect(labels).toContain('wartość p (3D)');
    for (const a of sb.actions!) {
      const g = a.run(s, env);
      let r = g.next();
      while (!r.done) r = g.next();
      expect(sb.readouts!(r.value, env).length).toBeGreaterThan(labels.length);
    }
  });
});

describe('8.H8: słownik i teksty', () => {
  it('odnośniki [[…]] trafiają w słownik (kroki, zadania, pułapki, predykcje)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, s.predict.explanation, ...s.predict.hints] : [])));
    for (const t of lesson.tasks) texts.push(t.prompt as string, t.explanation as string, ...(t.hints as string[]));
    for (const t of lesson.traps) texts.push(t.claim as string, t.body as string, t.watch as string);
    texts.push(lesson.sandbox.intro as string);
    let found = 0;
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) {
      expect(findTerm(m[1]), m[1]).toBeDefined();
      found++;
    }
    expect(found).toBeGreaterThan(10);
  });

  it('kolory i słowa: bez motywu, bez C# w ściądze', () => {
    const all = JSON.stringify({ steps: lesson.steps.map((s) => [s.title]), sheet: lesson.sheet });
    expect(all).not.toMatch(/csharp|C#/);
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const text = lesson.steps.map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env))).join(' ');
    expect(text).not.toMatch(/ciemn|jasn(?!oniebiesk)|czarn/);
  });
});
