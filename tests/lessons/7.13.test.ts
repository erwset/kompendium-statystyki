import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtPct } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_CHANCE, SHOWN, type State } from '../../src/lessons/7.13/lesson';
import {
  DATA, DATA_BIG, DRAWS, FLAT, HISTORY, STRONG, TRAP1_VALUES, TRAP2_VALUES, bayesFactor, chanceBetter, chanceVerdict, countAbove, drawPairs, naiveChance, priorOfWeight, summarize,
} from '../../src/lessons/7.13/model';
import { SMALL, WEIGHT_VALUES } from '../../src/lessons/7.13/sandbox';
import { BIG_SUM } from '../../src/lessons/7.13/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_CHANCE]: 94 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const FLAT_SUM = summarize(FLAT, DATA);
const stepsDraws = (seed: number) => drawPairs(makeEnv(seed, {}), FLAT_SUM.postB, FLAT_SUM.postA, DRAWS);

// Wartości z Pythona (scipy.integrate.quad, scipy.special.betaln, scipy.stats.beta.ppf).
it('liczby dokładne zgadzają się z Pythonem', () => {
  expect(chanceBetter(FLAT_SUM.postB, FLAT_SUM.postA)).toBeCloseTo(0.9412417, 5);
  expect(FLAT_SUM.chanceAbove).toBeCloseTo(0.8740946, 5);
  expect(summarize(HISTORY, DATA).chance).toBeCloseTo(0.9182316, 5);
  expect(summarize(STRONG, DATA).chance).toBeCloseTo(0.7900948, 5);
  expect(bayesFactor(HISTORY, DATA)).toBeCloseTo(1.4788316, 4);
  expect(bayesFactor(FLAT, DATA)).toBeCloseTo(0.2037824, 4);
  expect(FLAT_SUM.meanB).toBeCloseTo(61 / 402, 12);
  expect(FLAT_SUM.meanA).toBeCloseTo(46 / 402, 12);
  expect(FLAT_SUM.ciB[0]).toBeCloseTo(0.1184008, 5);
  expect(FLAT_SUM.ciB[1]).toBeCloseTo(0.1883621, 5);
  expect(FLAT_SUM.ciA[0]).toBeCloseTo(0.0852195, 5);
  expect(FLAT_SUM.ciA[1]).toBeCloseTo(0.1472667, 5);
  expect(SHOWN.TEST.twoSided).toBeCloseTo(0.1162894, 5);
  expect(SHOWN.TEST.oneSided).toBeCloseTo(0.0581447, 5);
  expect(Math.abs(SHOWN.TEST.z)).toBeCloseTo(1.5705407, 5);
  expect(BIG_SUM.chance).toBeGreaterThan(0.9999);
  for (const [w, truth] of [[100, 0.9182316], [1000, 0.7900948]] as const) expect(summarize(priorOfWeight(w), DATA).chance).toBeCloseTo(truth, 5);
  const bfCurve = TRAP2_VALUES.map((w) => bayesFactor(priorOfWeight(w), DATA));
  expect(bfCurve[0]).toBeLessThan(1);
  expect(bfCurve[TRAP2_VALUES.indexOf(10)]).toBeLessThan(1);
  expect(bfCurve[TRAP2_VALUES.indexOf(50)]).toBeGreaterThan(1);
  expect(Math.max(...bfCurve)).toBe(bfCurve[TRAP2_VALUES.indexOf(100)]);
});

it('przeliczenie inną drogą (3 ziarna): liczniki z par losowań', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const d = states[idx('szansa') + 1].draws!;
    let better = 0, above = 0;
    for (let i = 0; i < d.before.length; i++) {
      if (d.after[i] < d.before[i]) better++;
      if ((d.before[i] - d.after[i]) * 100 > 1) above++;
    }
    expect(formulasAt(idx('szansa'), states, env)[0].result.value).toBeCloseTo(better / DRAWS, 12);
    expect(formulasAt(idx('o-ile'), states, env)[0].result.value).toBeCloseTo(above / DRAWS, 12);
    expect(d.before.length).toBe(DRAWS);
  }
});

it('losowania zgadzają się z rachunkiem dokładnym (ziarna 1–20, 4 błędy standardowe)', () => {
  const se = (p: number): number => Math.sqrt((p * (1 - p)) / DRAWS);
  for (let seed = 1; seed <= 20; seed++) {
    const d = stepsDraws(seed);
    expect(Math.abs(countAbove(d.diff, 0) / DRAWS - FLAT_SUM.chance), `ziarno ${seed}`).toBeLessThan(4 * se(FLAT_SUM.chance));
    expect(Math.abs(countAbove(d.diff, 1) / DRAWS - FLAT_SUM.chanceAbove), `ziarno ${seed}`).toBeLessThan(4 * se(FLAT_SUM.chanceAbove));
  }
});

it('przebieg domyślny: liczby z losowania równe zaokrąglonym liczbom dokładnym', () => {
  const d = stepsDraws(DEFAULT);
  expect(fmtPct(countAbove(d.diff, 0) / DRAWS, 1)).toBe(fmtPct(FLAT_SUM.chance, 1));
  expect(fmtPct(countAbove(d.diff, 1) / DRAWS, 1)).toBe(fmtPct(FLAT_SUM.chanceAbove, 1));
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const plain = (k: number): string => richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(plain(idx('szansa'))).toContain('94,1%');
  expect(plain(idx('o-ile'))).toContain('87,4%');
  expect(plain(idx('odpowiedz'))).toContain('94,1%');
  expect(plain(idx('odpowiedz'))).toContain('87,4%');
  expect(plain(idx('czynnik'))).toContain('4,61 / 3,12 = 1,48');
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
});

it('predykcja: nazwane pomyłki („1 − p”, 99%) nigdy nie są „blisko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('szansa')].predict as PredictTask;
  expect(naiveChance()).toBeCloseTo(0.884, 3);
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('szansa') + 1];
    for (const guess of [86, 87, 88, 89, 90, 99, 100]) expect(p.reveal(guess, st, env).verdict, `ziarno ${seed}, ${guess}`).toBe('daleko');
    expect(p.reveal(94, st, env).verdict).toBe('trafione');
    expect(p.reveal(93, st, env).verdict).toBe('trafione');
    expect(p.reveal(96, st, env).verdict).toBe('blisko');
    expect(richToPlain(p.reveal(88, st, env).comment)).toContain('1 − p');
  }
  expect(chanceVerdict(0.97, 0.94, [0.88, 0.99])).toBe('daleko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('7.13-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo((31 / 302) * 100, 9);
  for (const ok of ['10,3', '10,3%', '10,26', '10.3 %']) expect(gradeTask(z1, ok).correct, ok).toBe(true);
  for (const bad of ['10', '9,93', '10,5', '31']) expect(gradeTask(z1, bad).correct, bad).toBe(false);
  expect(gradeTask(z1, '10').details.map((x) => richToPlain(x)).join(' ')).toContain('zwykły odsetek');
  expect(gradeTask(z1, '9,93').details.map((x) => richToPlain(x)).join(' ')).toContain('wirtualnej');
  expect(z1.tolerance).toBe(0.05);
  expect(gradeTask(z1, '10,33').correct).toBe(false);
  expect(gradeTask(z1, '10,33').details.map((x) => richToPlain(x)).join(' ')).toContain('do sesji nie dodano wirtualnych');
  const z2 = task('7.13-z2') as ChoiceTask;
  expect(z2.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a']);
  expect(richToPlain(z2.options[0].text)).toContain('94%');
  expect(richToPlain(z2.options[2].text)).toContain('0,06');
  expect(richToPlain(z2.options[3].why)).toContain('88,6%');
  const z3 = task('7.13-z3') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  const state = z3.demo!.init(env);
  expect(countAbove(state.draws.diff, 0)).toBeGreaterThan(DRAWS - 3);
  for (const g of [99, 100]) expect(z3.reveal(g, state, env).verdict).toBe('trafione');
  for (const g of [50, 80, 94, 96]) expect(z3.reveal(g, state, env).verdict, String(g)).toBe('daleko');
  expect(z3.reveal(98, state, env).verdict).toBe('blisko');
  expect(DATA_BIG.kB / DATA_BIG.nB).toBe(DATA.kB / DATA.nB);
  expect(DATA_BIG.kA / DATA_BIG.nA).toBe(DATA.kA / DATA.nA);
});

it('poprawki recenzji: nawiasy we wzorze, czynnik Bayesa na skrajach, punkty procentowe w pełni, wagi sformatowane', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(idx('przekonania'), states, env)[0];
  expect(f.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ')).toBe('(awarie + 1) / (sesje + 2)');
  // skraje suwaków: bez zapisu wykładniczego i pozornej dokładności
  for (const p of [{ nB: 50 }, { nA: 50 }, { kB: 100, nB: 2000, kA: 0, nA: 2000 }, { kB: 0, nB: 2000, kA: 100, nA: 50 }] as Params[]) {
    const e = makeEnv(DEFAULT, p), sb = lesson.sandbox;
    const bf = sb.readouts!(sb.init(e), e).find((x) => x.label.startsWith('czynnik Bayesa'))!;
    expect(bf.text, JSON.stringify(p)).not.toMatch(/e[+-]|\d{4,}/);
    expect(bf.text, JSON.stringify(p)).toMatch(/^(ponad 1\s000|poniżej 0,001|\d{1,3},\d\d)$/u);
  }
  // „pkt” nigdzie w krokach, piaskownicy ani pułapkach
  const all = JSON.stringify([views, lesson.steps.map((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)]),
    lesson.sandbox.readouts!(lesson.sandbox.init(env), env), lesson.sandbox.params.map((p) => p.format?.(5))]);
  expect(all).not.toMatch(/\bpkt\b/);
  expect(all).toContain('1 punkt procentowy');
  expect(all).toContain('5 punktów procentowych');
  expect(richToPlain(resolveText(lesson.steps[idx('o-ile')].what, states[idx('o-ile') + 1], env))).toMatch(/\d,\d punktu procentowego, a środkowe/);
  // pułapki: liczby wag sformatowane, bez „zbiegu okoliczności”
  const d1 = lesson.traps[0].demo as Demo<unknown>, e1 = makeEnv(DEFAULT, { waga: 1000 });
  expect(d1.view(d1.init(e1), e1).caption).toMatch(/waga 1\s000 sesji/u);
  expect(JSON.stringify(lesson.traps) + richToPlain(resolveText(lesson.steps[idx('odpowiedz')].why, states.at(-1)!, env))).not.toMatch(/zbieg okoliczności|przypadkiem/);
  // krok 4 uzasadnia przekonanie z historii i podaje czynnik przy płaskim
  expect(richToPlain(resolveText(lesson.steps[idx('czynnik')].why, states[idx('czynnik') + 1], env))).toContain('Przy płaskim czynnik spada do 0,20');
});

it('zadanie 3: wynik ponad 99,99% także dla przekonania z historii i mocnego', () => {
  for (const prior of [FLAT, HISTORY, STRONG]) expect(summarize(prior, DATA_BIG).chance).toBeGreaterThan(0.9999);
});

it('piaskownica: ustawienia domyślne = kroki, brak NaN, przycięcie opisane', () => {
  const env = makeEnv(DEFAULT, {});
  const s = lesson.sandbox.init(env) as ReturnType<typeof lesson.sandbox.init>;
  const d = stepsDraws(DEFAULT);
  expect(Array.from(s.draws.diff.slice(0, 50))).toEqual(Array.from(d.diff.slice(0, 50)));
  const r = lesson.sandbox.readouts!(s, env).map((x) => richToPlain(x.text));
  expect(r.some((t) => t.includes('94,1%'))).toBe(true);
  const zero = lesson.sandbox.init(makeEnv(DEFAULT, { kB: 0, kA: 0, nB: 50, nA: 50 }));
  for (const x of lesson.sandbox.readouts!(zero, env)) {
    expect(richToPlain(x.text)).not.toMatch(/NaN|Infinity/);
    if (x.value !== undefined) expect(Number.isFinite(x.value), x.label).toBe(true);
  }
  expect(lesson.sandbox.readouts!(zero, env).some((x) => richToPlain(x.text).startsWith('brak'))).toBe(true);
  const clamp = lesson.sandbox.init(makeEnv(DEFAULT, { kB: 100, nB: 50 }));
  expect(clamp.c.kB).toBe(50);
  expect(lesson.sandbox.readouts!(clamp, env).some((x) => x.label === 'uwaga')).toBe(true);
});

it('piaskownica: obietnice z tekstu — mniej danych obniża szansę, mocniejsze przekonanie też', () => {
  expect(summarize(FLAT, SMALL).chance).toBeLessThan(FLAT_SUM.chance);
  let prev = 1;
  for (const w of WEIGHT_VALUES) {
    const c = summarize(priorOfWeight(w), DATA).chance;
    expect(c).toBeLessThan(prev);
    prev = c;
  }
  const trap1 = TRAP1_VALUES.map((w) => summarize(priorOfWeight(w), DATA).chance);
  trap1.slice(1).forEach((c, i) => expect(c).toBeLessThanOrEqual(trap1[i] + 1e-9));
  expect(trap1[0]).toBeGreaterThan(0.94 - 0.001);
  expect(trap1[TRAP1_VALUES.indexOf(1000)]).toBeLessThan(0.8);
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  const variants: Params[] = [
    {}, { kB: 0, kA: 0, nB: 50, nA: 50 }, { kB: 100, nB: 2000, kA: 0, nA: 2000 }, { nB: 2000, nA: 2000 }, { kB: 100, nB: 50, kA: 100, nA: 50 },
    { prior: 'historia', waga: 2000, srednia: 30 }, { prior: 'historia', waga: 10, srednia: 5, kB: 0, kA: 0 }, { prog: 5 }, { prog: 0 }, { kB: 0, nB: 2000, kA: 100, nA: 50 }, { kB: 0, nB: 2000, kA: 100, nA: 100, prog: 5 }, { prior: 'historia', waga: 2000 },
  ];
  variants.forEach((p, i) => {
    const env = makeEnv(DEFAULT, p);
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${i}`)).toEqual([]);
  });
  for (const t of lesson.traps) {
    const demo = t.demo as Demo<unknown>;
    for (const w of t.id === 'jeden-minus-p' ? TRAP1_VALUES : TRAP2_VALUES) {
      const env = makeEnv(DEFAULT, { waga: w });
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${w}`)).toEqual([]);
    }
  }
  const z3 = task('7.13-z3') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
});

it('pułapka 1: szansa poprawy zależy od przekonania, p stoi', () => {
  const demo = lesson.traps[0].demo as Demo<{ sum: { chance: number } }>;
  const read = (w: number) => {
    const env = makeEnv(DEFAULT, { waga: w });
    return demo.readouts!(demo.init(env), env).map((x) => richToPlain(x.text));
  };
  const flat = read(0), strong = read(1000);
  expect(flat[0]).toBe('94,1%');
  expect(strong[0]).toBe('79,0%');
  expect(flat[1]).toBe(strong[1]);
  expect(flat[1]).toBe('0,058');
  const body = richToPlain(lesson.traps[0].body as string);
  expect(body).toContain('1 − 0,058 = 0,942');
  expect(body).toContain('91,8%');
  expect(body).toContain('79,0%');
});

it('pułapka 2: czynnik Bayesa przechodzi przez 1', () => {
  const demo = lesson.traps[1].demo as Demo<unknown>;
  const read = (w: number) => {
    const env = makeEnv(DEFAULT, { waga: w });
    return demo.readouts!(demo.init(env), env).map((x) => richToPlain(x.text));
  };
  expect(read(0)[0]).toBe('0,20');
  expect(read(0)[1]).toContain('wyraźnie za „takie same”');
  expect(read(100)[0]).toBe('1,48');
  expect(read(100)[1]).toContain('ledwie za „różne”');
  const body = richToPlain(lesson.traps[1].body as string);
  expect(body).toContain('0,20');
  expect(body).toContain('1,48');
  expect(body).toContain('1,12');
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('teksty: terminy przed wprowadzeniem, bez nazw przed krokiem, odnośniki trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt as string, t.explanation as string, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim as string, t.body as string, t.watch as string);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  // Terminy wprowadzone w krokach 2 i 4 nie padają wcześniej (pytanie, predykcja, krok 1, krok 3).
  const early = [texts[0], richToPlain(resolveText((lesson.steps[0].what), states[1], env)), richToPlain(resolveText(lesson.steps[0].why, states[1], env)), (lesson.steps[idx('szansa')].predict as PredictTask).prompt as string];
  for (const text of early) expect(richToPlain(text)).not.toMatch(/czynnik Bayesa|szansa, że zmiana jest poprawą/);
  expect(richToPlain(resolveText(lesson.steps[idx('o-ile')].what, states[idx('o-ile') + 1], env))).not.toMatch(/czynnik Bayesa/);
  expect(richToPlain(texts[0])).toContain('0,116');
});
