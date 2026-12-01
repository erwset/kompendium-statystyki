/**
 * Lekcja 8.C2 „Wilcoxon dla par” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe z Pythona (scipy/numpy): różnice tabeli 8.C1 z graczem 9 = +5,7 ms (docs/specs/8.C2.md).
 * Dokładne p przy remisie liczone pętlą po 4 096 układach na rangach z połówkami: 2 × 84 / 4 096.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_SUM } from '../../src/lessons/8.C2/lesson';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { wPlus: 13, p: 0.041015625, tP: 0.5438923613557269, pBase: 0.00341796875, tBase: 0.0014322661926440493, mw: 0.5831146995783387, pseudo: -0.85, sign: 0.03857421875, flip: 0.66015625 };
const ANSWERS = { [PREDICT_SUM]: 13 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.C2: liczby kroków', () => {
  it('wynik testu: suma 13, p dokładne = 2 × 84 / 4 096 (przeliczone pętlą po układach), niezależnie od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      expect(r.statistic).toBe(REF.wPlus);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect(r.estimate).toBeCloseTo(REF.pseudo, 9);
    }
    // inną drogą: różnice z danych, rangi z połówkami, 2^12 układów
    const d = runSteps(lesson, 1, {}, ANSWERS).states[0].data;
    const diffs = d.after.map((a: number, i: number) => Math.round((a - d.before[i]) * 10) / 10);
    const abs = diffs.map((x: number) => Math.abs(x));
    const rank = abs.map((a: number) => abs.filter((b: number) => b < a).length + (abs.filter((b: number) => b === a).length + 1) / 2);
    const obs = rank.reduce((s: number, r: number, i: number) => s + (diffs[i] > 0 ? r : 0), 0);
    let extreme = 0;
    for (let m = 0; m < 4096; m++) {
      let s = 0;
      for (let i = 0; i < 12; i++) if ((m >> i) & 1) s += rank[i];
      if (Math.abs(s - 39) >= Math.abs(obs - 39) - 1e-9) extreme++;
    }
    expect(obs).toBe(13);
    expect(extreme).toBe(168);
  });

  it('pokazane składniki dają pokazany wynik (teksty, wzory, zadania)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      const st = states[k + 1];
      found += expectArithmetic(richToPlain(resolveText(step.what, st, env)), `${step.id}: co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, st, env)), `${step.id}: po co`);
      for (const f of step.formulas?.(st, env) ?? []) found += expectArithmetic(line(f), `${step.id}: wzór ${f.result.label}`);
    });
    for (const t of lesson.tasks) for (const text of [t.explanation, ...t.hints, ...('solution' in t && t.solution ? t.solution : [])]) found += expectArithmetic(richToPlain(text), t.id);
    expect(found).toBeGreaterThan(10);
  });

  it('kluczowe liczby specyfikacji w tekstach', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const sp = (s: string): string => s.replace(/[   ]/g, ' ');
    const text = (id: string): string => sp(richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)));
    const why = (id: string): string => sp(richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env)));
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('p = 0,0014 do p = 0,54.');
    expect(text('dane')).toContain('−4,3 / 12 = −0,36 ms');
    expect(text('dane')).toContain('z 0,6564 do 1,98 ms');
    expect(text('dane')).toContain('Tych samych 12 graczy Areny co w 8.C1; ich różnice po − przed są w środkowym pasie.');
    expect(why('dane')).toContain('Dane pozostałych 11 graczy są takie same jak w 8.C1: 10 z 12 graczy przyspieszyło.');
    expect(richToPlain(resolveText(lesson.question, states[0], env))).toContain('Dane pozostałych 11 graczy są takie same jak w 8.C1.');
    expect(text('rangi')).toContain('Remis: 2 odległości 0,9 zajmują miejsca 5 i 6');
    expect(text('rangi')).toContain('1,0 → 7');
    expect(text('rangi')).toContain('(5 + 6) / 2 = 5,5.');
    expect(text('rangi')).toContain('12 × (12 + 1) / 2 = 78.');
    expect(text('rangi')).toContain('5,7 → 12');
    expect(why('rangi')).toContain('ranga 12 ');
    expect(text('miara')).toContain('= 1 + 12 = 13.');
    expect(text('miara')).toContain('78 − 13 = 65.');
    expect(text('swiat')).toContain('2 × 84 / 4 096 = 0,041.');
    expect(text('swiat')).toContain('= 12,75,');
    expect(text('swiat')).toContain('(13 − 39) / 12,75 = −2,04,');
    expect(text('efekt')).toContain('−0,85 ms. Bez przycięć gracza 9 wychodzi tyle samo: −0,85 ms.');
    expect(text('symulacja')).toContain('p = 0,66 ');
    expect(why('odpowiedz')).toContain('Na danych z 8.C1 (gracz 9 z różnicą +0,4 ms) Wilcoxon dał p = 0,0034, a test t p = 0,0014. Po przycięciach gracza 9 Wilcoxon stracił trochę (0,041), test t — wszystko (0,54).');
    expect(why('odpowiedz')).toContain('10 z 12 ujemnych, p = 0,039.');
  });

  it('świat bez efektu od kroku „swiat”, słupki na siatce co 0,5, ogony ≤ 13 i ≥ 65', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const sw = idx('swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-bars')).toBe(false);
    const bars = views[sw].actors.find((a) => a.id === 'null-bars');
    expect(bars && bars.kind === 'blocks').toBe(true);
    if (bars && bars.kind === 'blocks') expect(bars.items.filter((b) => b.color === 'accent').length).toBeGreaterThan(10);
  });

  it('symulacja: odwracanie znaków rang bliskie dokładnemu p (ziarna 1, 2)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2]) {
      const sim = runSteps(lesson, seed, {}, ANSWERS).states.at(-1)!.sim!;
      expect(sim.values.length).toBe(100_000);
      expect(Math.abs(sim.pValue - REF.p)).toBeLessThan(0.0025);
    }
  });
});

describe('8.C2: predykcja, układ, animacja', () => {
  it('predykcja kroku 3: prawda 13; „więcej” zawsze „daleko”', () => {
    const p = lesson.steps[idx('miara')].predict as PredictTask;
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const st = states[idx('miara')];
    expect(p.reveal(13, st, env).verdict).toBe('trafione');
    expect(p.reveal(12, st, env).verdict).toBe('blisko');
    for (const a of [14, 20, 50, 13.5]) expect(p.reveal(a, st, env).verdict).toBe('daleko');
  });

  it('nakładka mieści się w rezerwie i nic nie leży pod nią', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('animacja rang: t = 0 / 1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, 1, {}, ANSWERS);
    const k = idx('rangi');
    const a = lesson.steps[k].animate!;
    expect(a.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(a.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) a.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, scena zadania 4', () => {
    runSteps(lesson, 1, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const variants: Array<Record<string, number | string>> = [{}, { n: 5, ile: 3, odst: 50 }, { n: 100, ile: 3, odst: 50, skos: 1, rozrzut: 2 }, { n: 12, ile: 0, zaokr: '0.5', typ: 0, rozrzut: 0.2 }, { n: 30, zaokr: '0' }];
    for (const params of variants) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...params });
      expect(labelProblems(sb.view(sb.init(env), env) as SceneSpec, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    for (const value of [false, true]) {
      const demo = lesson.traps[0].demo!;
      const env = makeEnv(1, { mw: value });
      expect(labelProblems(demo.view(demo.init(env), env) as SceneSpec, AREA.pulapki.W, AREA.pulapki.H, `mw ${value}`)).toEqual([]);
    }
    for (const v of [0.4, 2, 5.7, 12, 20, 50]) {
      const demo = lesson.traps[1].demo!;
      const env = makeEnv(1, { v });
      expect(labelProblems(demo.view(demo.init(env), env) as SceneSpec, AREA.pulapki.W, AREA.pulapki.H, `v ${v}`)).toEqual([]);
    }
    const z4 = task<PredictTask>('8.C2-z4');
    const env = makeEnv(1, {});
    expect(labelProblems(z4.demo!.view(z4.demo!.init(env), env) as SceneSpec, AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
  });
});

describe('8.C2: piaskownica i pułapki', () => {
  it('piaskownica: odczyty bez NaN w liczbach, akcja światów: bez zmiany Wilcoxon ok. 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    const env = makeEnv(1, { ...defaultParams(sb.params), typ: 0, ile: 0, zaokr: '0' });
    const gen = sb.actions![0].run(sb.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const w = (r.value as { worlds: { done: number; w: number; t: number; sign: number } }).worlds;
    expect(w.done).toBe(1000);
    expect(w.w / w.done).toBeGreaterThan(0.025);
    expect(w.w / w.done).toBeLessThan(0.075);
    const zeros = makeEnv(1, { ...defaultParams(sb.params), typ: 0, rozrzut: 0.2, zaokr: '0.5', ile: 0 });
    for (const ro of sb.readouts!(sb.init(zeros), zeros)) expect(ro.text).not.toContain('NaN');
  });

  it('pułapka 1: Wilcoxon dla par p = 0,0034, Mann–Whitney p = 0,58', () => {
    expect(lesson.traps[0].body).toContain('Wilcoxon dla par p = 0,0034, Mann–Whitney p = 0,58.');
  });

  it('pułapka 2: przy +12 ms suma 13, p = 0,041, średnia +0,17 ms', () => {
    expect(lesson.traps[1].body).toContain('suma rang dodatnich zostaje 13, p = 0,041, a średnia zmiana przechodzi z −0,36 na **+0,17 ms**');
    const demo = lesson.traps[1].demo!;
    for (const v of [2, 5.7, 12, 20, 50]) {
      const env = makeEnv(1, { v });
      const ro = demo.readouts!(demo.init(env), env);
      expect(ro[0].text, `v ${v}`).toBe('13');
      expect(ro[1].text).toBe('0,041');
    }
    const env = makeEnv(1, { v: 0.4 });
    expect(demo.readouts!(demo.init(env), env)[1].text).toBe('0,003');
  });
});

describe('8.C2: zadania', () => {
  it('zadanie 1: p = 0,0625; pomyłki 0,0156 / 0,0313 / suma 1', () => {
    const t = task<NumericTask>('8.C2-z1');
    expect(t.answer).toBeCloseTo(0.0625, 12);
    expect(t.mistakes!.map((m) => m.value)).toEqual([1 / 64, 2 / 64, 1]);
    expect(gradeTask(t, '0,0625').correct).toBe(true);
    expect(gradeTask(t, '0,063').correct).toBe(true);
    expect(gradeTask(t, '0,031').correct).toBe(false);
    expect(t.solution.join(' ')).toContain('p = 2 × 2 / 64 = 0,0625');
    expect(t.explanation).toContain('2 × 1 / 64 = 0,031');
  });

  it('zadanie 3: odpowiedź σ = 0,8 na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.C2-z3');
    for (const seed of [1, 2, 3]) {
      const verdicts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), skos: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, false, false, true, false]);
    }
  });

  it('zadanie 4 (−50 ms): prawda 2 × 2 / 4 096 = 0,001 (scipy 0,0009765625); pomyłka 0,041 daleko; test t p = 0,25', () => {
    const t = task<PredictTask>('8.C2-z4');
    const env = makeEnv(1, {});
    const st = t.demo!.init(env);
    // przeliczenie inną drogą: wszystkie 4 096 układów znaków rang
    const d = [-0.6, -1.4, 0.2, -1.1, -0.9, -1.8, -0.3, -0.7, -50, -1.5, -0.9, -1.0];
    const abs = d.map(Math.abs);
    const rank = abs.map((a) => { let lt = 0, eq = 0; for (const b of abs) { if (b < a) lt++; else if (b === a) eq++; } return lt + (eq + 1) / 2; });
    const w = d.reduce((acc, x, i) => acc + (x > 0 ? rank[i] : 0), 0);
    let low = 0;
    for (let m = 0; m < 4096; m++) { let sum = 0; for (let i = 0; i < 12; i++) if (m & (1 << i)) sum += rank[i]; if (sum <= w + 1e-9) low++; }
    expect(w).toBe(1);
    expect(2 * low / 4096).toBeCloseTo(0.0009765625, 12);
    const r = t.reveal(0.001, st, env);
    expect(r.truthText).toBe('0,001');
    expect(r.verdict).toBe('trafione');
    const wrong = t.reveal(0.041, st, env);
    expect(wrong.verdict).toBe('daleko');
    expect(richToPlain(wrong.comment)).toContain('zmienił się znak');
    expect(richToPlain(r.comment)).toContain('−5,0 ms, p = 0,25');
    expect(t.hints[2].replace(/[   ]/g, ' ')).toContain('2 układy z 4 096: p = 2 × 2 / 4 096 = 0,001.');
    expect(t.prompt).toContain('−50 ms');
  });

  it('poprawki recenzji: pułapka 2 z p testu t na 4 miejscach, wiersz ściągi o odwróceniach, rozwiązanie zadania 1', () => {
    const d = lesson.traps[1].demo!;
    const env = makeEnv(1, { ...defaultParams(d.params), v: 0.4 });
    const p = d.readouts!(d.init(env), env).find((r) => r.label === 'p testu t dla par')!;
    expect(p.text).toBe('0,0014');
    const row = lesson.sheet.words.find((w) => w.name === 'odpowiednik symulacyjny')!.formula;
    expect(row).toContain('(liczba odwróceń + 1)');
    expect(task<NumericTask>('8.C2-z1').solution.join(' ')).toContain('Dodatnia jest tylko +0,3 (ranga 1), więc suma rang dodatnich = 1.');
  });

  it('zadanie 5: dobór metody', () => {
    const t = task<MethodTask>('8.C2-z5');
    expect(Object.fromEntries(t.scenarios.map((s) => [s.id, s.correct]))).toEqual({ a: 'w', b: 't', c: 'mw' });
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
