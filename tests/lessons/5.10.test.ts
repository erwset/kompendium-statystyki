import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt, fmtNum } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_SAMPLE, PREDICT_ZERO, sampleVerdict, zeroVerdict, type State } from '../../src/lessons/5.10/lesson';
import { N_BETA, classOf, drawHangs, drawOver, drawSrs, exactBound, hypergeomZero, ruleBound, sessionsExact, zeroChance } from '../../src/lessons/5.10/model';
import { RATIO_NO_WEIGHTS, RATIO_WEIGHTED, demoShares, demoZero, REPS } from '../../src/lessons/5.10/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SAMPLE]: 1, [PREDICT_ZERO]: 30 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
/** Tekst bez znakowania; wąska spacja tysięcy zamieniona na zwykłą. */
const norm = (text: string): string => text.replace(/ /g, ' ');
const plain = (st: State[], env: ReturnType<typeof makeEnv>, id: string, field: 'what' | 'why'): string => {
  const k = idx(id);
  return norm(richToPlain(resolveText(lesson.steps[k][field], st[k + 1], env)));
};

it('liczby ze specyfikacji (przeliczone w Pythonie: numpy, scipy)', () => {
  expect(ruleBound(400)).toBeCloseTo(0.0075, 12);
  expect(exactBound(400)).toBeCloseTo(0.0074613555288, 11);
  expect(exactBound(20)).toBeCloseTo(0.13910834066826516, 10);
  expect(ruleBound(20)).toBeCloseTo(0.15, 12);
  expect(zeroChance(0.003, 400)).toBeCloseTo(0.3006514651843862, 12);
  expect(zeroChance(0.003, 200)).toBeCloseTo(0.5483169386261801, 12);
  expect(hypergeomZero(200)).toBeCloseTo(0.5449993143941969, 9);
  expect(zeroChance(0.0075, 400)).toBeCloseTo(0.04922731786982748, 12);
  expect(zeroChance(0.003, 1000)).toBeCloseTo(0.04956308282315543, 12);
  expect(zeroChance(0.01, 400)).toBeCloseTo(0.017950553275045137, 12);
  expect(sessionsExact(0.003)).toBe(998);
  expect(sessionsExact(0.001)).toBe(2995);
});

it('populacja i próby: 20 / 8 / 2 zawieszeń, próba 200 sesji, nadpróbkowanie bierze wszystkie zawieszenia (ziarna 1–20)', () => {
  let commons = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {}), hangs = drawHangs(env);
    expect(hangs).toHaveLength(30);
    expect(new Set(hangs).size).toBe(30);
    const byClass = [0, 0, 0];
    for (const i of hangs) byClass[classOf(i)]++;
    expect(byClass).toEqual([20, 8, 2]);
    const srs = drawSrs(env);
    expect(srs).toHaveLength(200);
    expect(new Set(srs).size).toBe(200);
    const over = drawOver(env, hangs), set = new Set(over);
    for (const h of hangs) expect(set.has(h)).toBe(true);
    commons += over.length - 30;
  }
  // zwykłych sesji w próbie średnio 9 970 × 0,02 = 199,4; odchylenie jednej próby ok. 14, średniej z 20 prób ok. 3,1
  expect(Math.abs(commons / 20 - 199.4)).toBeLessThan(4 * 3.2);
});

it('przeliczenie inną drogą (3 ziarna): odsetki z wagami i bez z surowych numerów sesji', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('nadprobkowanie'), s = states[k + 1], hangSet = new Set(s.hangs);
    let hang = 0;
    for (const i of s.over) if (hangSet.has(i)) hang++;
    const rows = s.over.length, weights = hang * 1 + (rows - hang) * 50;
    const [naive, weighted] = formulasAt(k, states, env);
    expect(naive.result.value).toBeCloseTo(hang / rows, 12);
    expect(weighted.result.value).toBeCloseTo(hang / weights, 12);
    expect(hang).toBe(30);
  }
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
    expect(found).toBeGreaterThan(10);
  }
});

it('zdania zależne od losowania mają warianty (ziarna 1–60)', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 60; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('rzadkie'), s = states[k + 1], hangSet = new Set(s.hangs);
    const n = s.srs.filter((i) => hangSet.has(i)).length, what = plain(states, env, 'rzadkie', 'what');
    if (n === 0) expect(what).toContain('w próbie nie ma ani jednego zawieszenia');
    else if (n === 1) expect(what).toContain('w próbie jest 1 zawieszenie.');
    else if (n <= 4) expect(what).toMatch(new RegExp(`w próbie są ${n} zawieszenia\\.`));
    else expect(what).toMatch(new RegExp(`w próbie jest ${n} zawieszeń\\.`));
    seen.add(n === 0 ? '0' : n === 1 ? '1' : '2+');
  }
  expect(seen.size).toBe(3);
});

it('krok 3: tabela klas i teksty (ziarno domyślne, przebieg domyślny)', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const s = states[idx('klasy') + 1];
  const st = [0, 1, 2].map((c) => ({ hang: 0, common: 0, c }));
  const hangSet = new Set(s.hangs);
  for (const i of s.over) st[classOf(i)][hangSet.has(i) ? 'hang' : 'common']++;
  // kryteria ziarna: w próbie 1 zawieszenie z 200 (typowo 0–1), liczby zwykłych sesji blisko oczekiwań 49,6 / 89,84 / 59,96
  expect(states[idx('rzadkie') + 1].srs.filter((i) => hangSet.has(i))).toHaveLength(1);
  expect(Math.abs(st[0].common - 49.6)).toBeLessThan(6);
  expect(Math.abs(st[1].common - 89.84)).toBeLessThan(9);
  expect(Math.abs(st[2].common - 59.96)).toBeLessThan(7);
  expect(st.map((x) => x.hang)).toEqual([20, 8, 2]);
  const what = plain(states, env, 'klasy', 'what');
  expect(what).toContain(`20 / (20 + ${st[0].common} × 50)`);
  expect(what).toContain('20 / 2 500 = 0,80%');
  expect(what).toContain('8 / 4 500 = 0,18%');
  expect(what).toContain('2 / 3 000 = 0,07%');
  const table = views[idx('klasy') + 1].overlays?.[0];
  expect(table?.kind).toBe('table');
  if (table?.kind === 'table') {
    expect(table.rows).toHaveLength(4);
    expect(table.rows[0].cells[1].text).toBe(String(st[0].common));
    expect(table.rows[3].cells[0].text).toBe('30');
  }
});

it('kroki 4–7: liczby dokładne (niezależne od ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(plain(states, env, 'zero', 'what')).toContain('30,07%');
    const rule = plain(states, env, 'regula', 'what');
    expect(rule).toContain('0,746%');
    expect(rule).toContain('3 / 400 = 0,75%');
    expect(rule).toContain('4,92%');
    const ile = plain(states, env, 'ile', 'what');
    expect(ile).toContain('3 / 0,003 = 1 000');
    expect(ile).toContain('dokładnie 998');
    expect(ile).toContain('4,96%');
    expect(plain(states, env, 'odpowiedz', 'what')).toContain('poniżej 0,75%');
  }
});

it('suwak liczby sesji (krok 6): szansa zera przy 0,3% z żywego rachunku', () => {
  for (const n of [200, 700, 1000, 3000]) {
    const { states, env, views } = runSteps(lesson, DEFAULT, { n }, ANSWERS);
    const k = idx('ile'), f = formulasAt(k, states, env);
    expect(f[1].result.value).toBeCloseTo(0.997 ** n, 10);
    expect(plain(states, env, 'ile', 'what')).toContain(`teraz ${norm(fmtInt(n))} sesji`);
    expect(views[k + 1].actors.some((a) => a.id === 'znaczniki')).toBe(true);
  }
});

it('predykcje: oceny i pomyłki nazwane przez specyfikację nigdy nie są „blisko”', () => {
  const p1 = lesson.steps[idx('rzadkie')].predict as PredictTask, p2 = lesson.steps[idx('zero')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(p1.reveal(6, states[idx('rzadkie') + 1], env).verdict).toBe('daleko');
    expect(p1.reveal(30, states[idx('rzadkie') + 1], env).verdict).toBe('daleko');
    expect(p1.reveal(0.6, states[idx('rzadkie') + 1], env).verdict).toBe('trafione');
    expect(p2.reveal(1, states[idx('zero') + 1], env).verdict).toBe('daleko');
    expect(p2.reveal(30, states[idx('zero') + 1], env).verdict).toBe('trafione');
  }
  expect([0, 1, 2, 4].map(sampleVerdict)).toEqual(['trafione', 'trafione', 'blisko', 'daleko']);
  expect([28, 21, 5, 100].map(zeroVerdict)).toEqual(['trafione', 'blisko', 'daleko', 'daleko']);
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const r = p1.reveal(0.6, states[1], env);
  expect(r.truthText).toBe('średnio 0,6; w tym losowaniu 1');
  expect(norm(richToPlain(r.comment))).toContain('W tym losowaniu jest 1 zawieszenie');
  expect(p2.reveal(30, states[4], env).truthText).toBe('30,07%');
});

it('klucze odpowiedzi zadań, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z1 = task('5.10-z1') as ChoiceTask;
  expect(z1.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['b', 'd']);
  const z2 = task('5.10-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.2, 12);            // 3 / 1 500 = 0,2%
  for (const ok of ['0,2', '0,2%', '0,2 %']) expect(gradeTask(z2, ok).correct, ok).toBe(true);
  for (const bad of ['0,067', '0', '2', '0,75']) expect(gradeTask(z2, bad).correct, bad).toBe(false);
  const z3 = task('5.10-z3') as NumericTask;
  expect(z3.answer).toBeCloseTo(0.06553079947575361, 12);   // 100 × 2 / 3 052
  for (const ok of ['0,0655', '0,0655%', '0,066', '0,07']) expect(gradeTask(z3, ok).correct, ok).toBe(true);
  for (const bad of ['3,17', '3,2', '0,2']) expect(gradeTask(z3, bad).correct, bad).toBe(false);
  expect(richToPlain((z3.mistakes ?? [])[0].message)).not.toMatch(/\d/);
  const z4 = task('5.10-z4') as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(z4.reveal(3000, states[0], env).verdict).toBe('trafione');
  expect(z4.reveal(2995, states[0], env).verdict).toBe('trafione');
  expect(z4.reveal(1000, states[0], env).verdict).toBe('daleko');
  expect(z4.reveal(300, states[0], env).verdict).toBe('daleko');
  expect(z4.reveal(2500, states[0], env).verdict).toBe('blisko');
  expect(norm(z4.reveal(3000, states[0], env).truthText)).toBe('3 000 sesji (dokładnie 2 995)');
});

it('pułapka 1: 1 000 testów po 400 sesji, zero w ok. 30% (ziarna 1–10), na skrajach suwaka bez usterek', () => {
  let zeros = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const env = makeEnv(seed, {}), d = demoZero.init(env);
    expect(d.counts.reduce((a, b) => a + b, 0)).toBe(REPS);
    expect(d.tests).toHaveLength(REPS);
    zeros += d.counts[0];
    expect(Math.abs(d.counts[0] - 1000 * zeroChance(0.003, N_BETA))).toBeLessThan(4.5 * 14.5);
  }
  expect(Math.abs(zeros / 10 - 300.65)).toBeLessThan(4 * 14.5 / Math.sqrt(10));
  for (const szansa of [0.05, 0.3, 1]) {
    const env = makeEnv(DEFAULT, { szansa }), d = demoZero.init(env);
    expect(labelProblems(demoZero.view(d, env), AREA.pulapki.W, AREA.pulapki.H, `szansa ${szansa}`)).toEqual([]);
    expect(norm(demoZero.readouts!(d, env)[0].text)).toContain('z 1 000');
  }
});

it('pułapka 2: ta sama próba co w kroku 3; z wagami blisko prawdy, bez wag wielokrotnie za dużo (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {}), d = demoShares.init(env);
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const s = states[idx('klasy') + 1];
    expect(d.st.rows).toBe(s.over.length);
    const naive = d.st.hang / d.st.rows, weighted = d.st.hang / (d.st.hang + d.st.common * 50);
    expect(weighted).toBeLessThan(0.005);
    expect(naive / weighted).toBeGreaterThan(25);
    // kolejność klas zostaje przy obu sposobach liczenia
    const sh = (w: boolean) => d.st.byClass.map((c) => (w ? c.hang / (c.hang + c.common * 50) : c.hang / (c.hang + c.common)));
    for (const w of [false, true]) { const v = sh(w); expect(v[0] > v[1] && v[1] > v[2]).toBe(true); }
  }
  for (const wagi of [false, true]) {
    const env = makeEnv(DEFAULT, { wagi }), d = demoShares.init(env);
    expect(labelProblems(demoShares.view(d, env), AREA.pulapki.W, AREA.pulapki.H, `wagi ${wagi}`)).toEqual([]);
  }
});

it('podpisy w kadrze: kroki (3 ziarna, skraje suwaka), piaskownica na skrajach, scena zadania', () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const n of [200, 1000, 3000]) runSteps(lesson, seed, { n }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${n}/${i}`)).toEqual([]));
  for (const p of [0.01, 0.3, 5]) for (const n of [10, 20, 400, 10000]) for (const level of ['1', '5', '10']) for (const wagi of [true, false]) {
    const env = makeEnv(DEFAULT, { p, n, level, wagi }), spec = lesson.sandbox.view(lesson.sandbox.init(env), env);
    expect(labelProblems(spec, AREA.piaskownica.W, AREA.piaskownica.H, `p=${p} n=${n} poziom=${level}`)).toEqual([]);
    for (const r of lesson.sandbox.readouts!(lesson.sandbox.init(env), env)) expect(r.text, r.label).not.toMatch(/NaN|Infinity/);
  }
  const z4 = task('5.10-z4') as PredictTask;
  for (const n of [100, 1000, 6000]) {
    const env = makeEnv(DEFAULT, { n });
    expect(labelProblems(z4.demo!.view(z4.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, `zadanie n=${n}`)).toEqual([]);
  }
});

it('piaskownica: domyślne ustawienia = krok 4, skrajny przypadek n = 20 (reguła zawyża)', () => {
  const read = (params: Record<string, unknown>) => {
    const env = makeEnv(DEFAULT, params as never);
    return Object.fromEntries(lesson.sandbox.readouts!(lesson.sandbox.init(env), env).map((r) => [r.label, r.text]));
  };
  const def = read({});
  expect(def['szansa zera w 400 sesjach']).toBe('30,07%');
  expect(def['granica z reguły (3 / liczba sesji)']).toBe('0,750%');
  expect(def['granica dokładna']).toBe('0,746%');
  expect(def['oczekiwana liczba zdarzeń w teście']).toBe('1,20');
  expect(def['odsetek w nadpróbkowaniu z wagami']).toBe('0,30%');
  expect(def['odsetek w nadpróbkowaniu bez wag']).toBe('13,08%');
  const small = read({ n: 20 });
  expect(small['granica z reguły (3 / liczba sesji)']).toBe('15,000%');
  expect(small['granica dokładna']).toBe('13,911%');
  const lv = read({ level: '1' });
  expect(lv['granica z reguły (4,6 / liczba sesji)']).toBe('1,150%');
});

it('pułapka 2 podaje stosunek słaby/mocny z danych kroku 3; komentarz do 6; ściąga i słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(RATIO_NO_WEIGHTS).toBeGreaterThan(5);
  expect(RATIO_WEIGHTED).toBeGreaterThan(RATIO_NO_WEIGHTS);
  const body = lesson.traps.find((t) => t.id === 'nadprobkowanie-bez-wag')!.body as string;
  expect(body).toContain(`${fmtNum(RATIO_NO_WEIGHTS, 1)} raza bez wag, ${fmtNum(RATIO_WEIGHTED, 1)} raza z wagami`);
  expect(body).not.toContain('większe niż w rzeczywistości');
  const p = lesson.steps.flatMap((s) => (s.predict ? [s.predict] : [])).find((q) => q.id === PREDICT_SAMPLE)!;
  const k = lesson.steps.findIndex((s) => s.predict?.id === PREDICT_SAMPLE);
  expect(p.reveal(6, states[k + 1], env).comment).toContain('jak 3%');
  expect(p.reveal(30, states[k + 1], env).comment).not.toContain('jak 3%');
  expect(JSON.stringify(lesson.sheet)).toContain('górna granica szansy po zerze w n próbach (reguła trzech)');
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim as string, t.body as string);
  const ch = lesson.tasks.find((t) => t.kind === 'wybor') as ChoiceTask;
  for (const o of ch.options) texts.push(o.why as string);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('terminy nie padają przed wprowadzeniem: „nadpróbkowanie” i „reguła trzech” dopiero w krokach 2 i 5', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const first = (word: string): number => lesson.steps.findIndex((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), richToPlain((s.predict?.prompt ?? '') as string)].some((t) => t.toLowerCase().includes(word)));
  expect(first('nadpróbkowanie')).toBe(idx('nadprobkowanie'));
  expect(first('reguła trzech')).toBe(idx('regula'));
  expect(richToPlain(resolveText(lesson.question, states[0], env)).toLowerCase()).not.toMatch(/nadpróbkowanie|reguła trzech/);
});
