/**
 * Lekcja 8.D4 „Porównania po fakcie” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy 1.x: stats.studentized_range, stats.tukey_hsd, stats.ttest_ind, stats.norm (docs/specs/8.D4.md, przeliczone).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, TableOverlay } from '../../src/engine/types';
import { studentTTest, studentizedRangeCdf, tukeyHSD } from '../../src/stats/htest';
import lesson, { PREDICT_PAIRS } from '../../src/lessons/8.D4/lesson';
import { DUNN_DATA, GH_GROUPS, GROUPS, dunnPairs, ghPairs, pairsVerdict, rangeCdf, rangeQuantile, summarize, tPairs, tukeyPairs } from '../../src/lessons/8.D4/model';
import { t1Pairs } from '../../src/lessons/8.D4/traps';
import { z5Verdict } from '../../src/lessons/8.D4/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const ANSWERS = { [PREDICT_PAIRS]: 28 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.D4: liczby', () => {
  it('rozstęp studentyzowany = scipy (mnożniki, p) i = dokładna funkcja htest', () => {
    expect(rangeQuantile(0.95, 4, 36)).toBeCloseTo(3.8087983812761887, 5);
    expect(rangeQuantile(0.95, 3, 21)).toBeCloseTo(3.564624799059298, 5);
    expect(rangeQuantile(0.95, 4, 156)).toBeCloseTo(3.672626048017592, 5);
    expect(1 - rangeCdf(4.919349550499536, 4, 36)).toBeCloseTo(0.006997837044634303, 6);
    for (const [q, k, df] of [[1.2, 3, 5.43], [2.5, 4, 36], [3.7, 8, 72], [0.4, 2, 10]]) expect(rangeCdf(q, k, df)).toBeCloseTo(studentizedRangeCdf(q, k, df), 6);
  });

  it('Tukey = tukeyHSD z htest (znak odwrócony) i = scipy.tukey_hsd', () => {
    const mine = tukeyPairs(summarize(GROUPS));
    const lib = tukeyHSD(GROUPS);
    mine.pairs.forEach((p, i) => {
      expect(p.diff).toBeCloseTo(-lib.pairs[i].difference, 9);
      expect(p.p).toBeCloseTo(lib.pairs[i].pValue, 6);
      expect(p.lower!).toBeCloseTo(-lib.pairs[i].upper!, 5);
    });
    expect(mine.pairs.map((p) => Math.round(p.p * 1e4) / 1e4)).toEqual([0.4018, 0.2471, 0.9889, 0.007, 0.2471, 0.4018]);
    expect(mine.msw).toBeCloseTo(2, 9);
  });

  it('testy t, Games–Howell, Dunn = scipy', () => {
    const t = tPairs(summarize(GROUPS));
    t.forEach((p) => expect(p.p).toBeCloseTo(studentTTest(GROUPS[p.a], GROUPS[p.b]).pValue, 9));
    expect(t.map((p) => Math.round(p.p * 1e4) / 1e4)).toEqual([0.1134, 0.0799, 0.757, 0.0025, 0.068, 0.1485]);
    const gh = ghPairs(summarize(GH_GROUPS));
    expect(gh[1].stat).toBeCloseTo(2.0359586037741173, 6);
    expect(gh[1].df).toBeCloseTo(5.428231534752239, 6);
    expect(gh[1].p).toBeCloseTo(0.38660279830263733, 4);
    expect(tukeyPairs(summarize(GH_GROUPS)).pairs[1].p).toBeCloseTo(0.03119767687680952, 5);
    const d = dunnPairs(DUNN_DATA);
    expect(d.raw).toEqual([expect.closeTo(0.03054484997647522, 9), expect.closeTo(0.0024606960413544768, 9), expect.closeTo(0.3869395000164386, 9)]);
    expect(d.pairs.map((p) => Math.round(p.p * 1e4) / 1e4)).toEqual([0.0611, 0.0074, 0.3869]);
  });

  it('wynik karty: q = 4,92, p = 0,0070, przedział 0,50 … 3,90 — niezależnie od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed, {}, ANSWERS).states[0].result;
      expect(r.statistic).toBeCloseTo(4.919349550499536, 6);
      expect(r.pValue).toBeCloseTo(0.006997837044634303, 6);
      expect(r.ci!.lower).toBeCloseTo(0.4967, 3);
      expect(r.ci!.upper).toBeCloseTo(3.9033, 3);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–4)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('4 × 3 / 2 = 6.');
    expect(text('dane')).toContain('F = 4,07, p = 0,014');
    expect(text('testy-t')).toContain('build 1.5 − build 1.6 (p = 0,0025)');
    expect(text('testy-t')).toContain('(p = 0,068) i build 1.4 − build 1.6 (p = 0,080)');
    expect(text('rozstep')).toContain('= 0,447 ms, więc q = 2,2 / 0,447 = 4,92.');
    expect(text('rozstep')).toContain(' to 3,81.');
    expect(text('tukey')).toContain('3,81 × 0,447 = 1,70 ms.');
    expect(text('tukey')).toContain('od −3,90 do −0,50 ms.');
    expect(text('games-howell')).toContain('(p = 0,031)');
    expect(text('games-howell')).toContain('= 2,4 / 1,179 = 2,04, 5,4 stopnia swobody, p = 0,387.');
    expect(text('dunn')).toContain('z = 9,33 / 3,08 = 3,03, p = 0,0025.');
    expect(text('dunn')).toContain('razy 3 → 0,0074;');
    expect(text('dunn')).toContain('razy 2 → 0,061;');
    expect(text('odpowiedz')).toContain('build 1.6 ma dłuższy czas klatki niż build 1.5, o 2,2 ms (przedział od 0,50 do 3,90 ms');
  });

  it('poprawki recenzji: nawiasy we wzorach, bez liter N i n₁, „istotna” zamiast „pewna”, q Tukeya rozpisane, wzory odpowiedzi', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const why = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));
    const fs = (id: string): LiveFormula[] => lesson.steps[idx(id)].formulas?.(states[idx(id) + 1], env) ?? [];
    const names = (f: LiveFormula): string => f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ');
    expect(names(fs('dane')[0])).toBe('liczba grup × (liczba grup − 1) / 2');
    expect(line(fs('dane')[0])).toBe('4 × 3 / 2 = 6');
    expect(fs('dane')[0].note).toContain('każdą parę dwa razy');
    expect(text('dunn')).not.toMatch(/\bN\b|n₁|n₂/);
    expect(text('dunn')).toContain('√(liczba wszystkich sesji × (liczba wszystkich sesji + 1) / 12 × (1 / liczba sesji pierwszej strefy');
    const dunn = fs('dunn');
    expect(line(dunn[0])).toBe('18 × ( 18 + 1 ) / 12 = 28,50');
    for (const f of dunn) expect(`${f.result.label} ${names(f)}`).not.toMatch(/\bN\b|n₁|n₂|dwanaście/);
    expect(why('tukey')).toContain('ms jest istotna (rozstrzygnięta), mniejsza — nierozstrzygnięta.');
    expect(text('odpowiedz')).toMatch(/^Rozstrzygnięta jest tylko jedna para: /);
    const gh = fs('games-howell');
    const qT = gh.find((f) => f.result.label === 'q Tukeya')!;
    expect(line(qT)).toBe('2,4 / 0,646 = 3,72');
    expect(line(gh.find((f) => f.result.label === 'wspólny szum pary (Tukey)')!)).toBe('√( 3,85 / 2 × ( 1 / 20 + 1 / 6 ) ) = 0,646');
    expect(gh.find((f) => f.result.label === 'wartość p Tukeya ze wspólnym szumem')!.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ')).toMatch(/za q Tukeya$/);
    expect(fs('odpowiedz').map(line)).toEqual(['21,2 − 19,0 = 2,2', '2,2 − 1,70 = 0,50', '2,2 + 1,70 = 3,90']);
    const zal = text('zalozenia');
    expect(zal).toContain('(b) Tukey zakłada podobne rozrzuty grup; przy nierównych liczebnościach liczy szum pary wzorem dla nierównych grup');
    expect(zal).not.toContain('podobne liczebności');
    expect(lesson.sheet.words.map((w) => `${w.name} = ${w.formula}`).join('\n')).not.toContain('rozrzuty i liczebności');
  });

  it('krok 2: choć jeden alarm sześciu testów t w ok. 20% światów; symulacja bliska wzorowi (ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2, 3]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const rate = states[idx('testy-t') + 1].extra!.alarms / 1000;
      expect(rate).toBeGreaterThan(0.16);
      expect(rate).toBeLessThan(0.245);
      const sim = states[states.length - 1].sim!;
      expect(sim.pValue).toBeGreaterThan(0.003);
      expect(sim.pValue).toBeLessThan(0.013);
    }
  });

  it('karta wypełnia się krok po kroku; rozkład rozstępu od kroku „rozstep”', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const k = idx('rozstep') + 1;
    expect(views[k - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[k].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });
});

describe('8.D4: predykcje i zadania', () => {
  it('predykcja kroku 1: 28 trafione; 8, 12, 56 zawsze „daleko”', () => {
    expect(pairsVerdict(28)).toBe('trafione');
    for (const g of [8, 12, 56]) expect(pairsVerdict(g)).toBe('daleko');
    expect(pairsVerdict(26)).toBe('blisko');
  });

  it('zadanie 1: próg 2,52 ms, pomyłki 1,78 i 3,56', () => {
    const t = task<NumericTask>('8.D4-z1');
    expect(t.answerText).toBe('2,52');
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([1.78, 3.56]);
    expect(gradeTask(t, '2,52 ms').correct).toBe(true);
    expect(gradeTask(t, '2,5').correct).toBe(true);
    expect(gradeTask(t, '1,78').correct).toBe(false);
    expect(t.mistakes![1].message).toContain('To sam mnożnik');
    expect(t.mistakes![1].message).toContain('który tu akurat wynosi 1.');
  });

  it('zadanie 3: odpowiedź 3 ms na ziarnach 1–5; Games–Howell blisko 5%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.D4-z3');
    for (const seed of [1, 2, 3, 4, 5]) {
      const verdicts = [1.5, 3, 4, 6].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), sdBeta: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, true, false, false]);
    }
    for (const v of [1.5, 3, 4, 6]) {
      const env = makeEnv(1, { sdBeta: v });
      const gh = t.demo.readouts!(t.demo.init(env), env)[1].value!;
      expect(gh).toBeGreaterThan(0.03);
      expect(gh).toBeLessThan(0.075);
    }
  });

  it('zadanie 5: próg 0,82 ms; pomyłka 0,43 „daleko”, 0,85 „blisko”', () => {
    const t = task<PredictTask>('8.D4-z5');
    const env = makeEnv(1, {});
    expect(gradePredict(t, 0.82, null, env).truthText).toBe('0,82 ms');
    expect(z5Verdict(0.82)).toBe('trafione');
    expect(z5Verdict(0.43)).toBe('daleko');
    expect(z5Verdict(0.85)).toBe('blisko');
    expect(richToPlain(t.reveal(0.82, null, env).comment)).toContain('nierozstrzygnięta zostaje tylko build 1.4 − build 1.7.');
  });

  it('pułapka 1: przy 10 / 20 / 40 sesjach rozstrzygnięte 1 / 3 / 5 par', () => {
    expect([10, 20, 40].map((n) => t1Pairs(n).pairs.filter((p) => p.p <= 0.05).length)).toEqual([1, 3, 5]);
  });

  it('pułapka 2: „max − min jednym testem t” alarmuje kilka razy częściej niż 5%, Tukey ok. 5%', () => {
    const demo = lesson.traps[1].demo!;
    for (const k of [4, 8]) {
      const env = makeEnv(lesson.defaultSeed!, { k });
      const r = demo.readouts!(demo.init(env), env).map((x) => x.value!);
      expect(r[1]).toBeGreaterThan(0.15);
      expect(r[2]).toBeGreaterThan(0.03);
      expect(r[2]).toBeLessThan(0.07);
      const title = demo.view(demo.init(env), env).actors.flatMap((x) => (x.kind === 'labels' ? x.items : [])).find((l) => l.key === 'tytul')!.text;
      expect(title).toContain(k === 4 ? '(4 buildy × 10 sesji)' : '(8 buildów × 10 sesji)');
    }
  });

  it('piaskownica: akcja światów bez efektu — bez poprawki ok. 20%, Tukey ok. 5%', () => {
    const env = makeEnv(1, defaultParams(lesson.sandbox.params));
    const gen = lesson.sandbox.actions![0].run(lesson.sandbox.init(env), env);
    let r = gen.next();
    while (!r.done) r = gen.next();
    const s = r.value as { hits: number[]; done: number };
    expect(s.done).toBe(1000);
    expect(s.hits[0] / s.done).toBeGreaterThan(0.15);
    expect(s.hits[3] / s.done).toBeLessThan(0.08);
    expect(s.hits[1]).toBe(s.hits[2]);
  });
});

describe('8.D4: układ i teksty', () => {
  it('nakładka w rezerwie, nic pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, zadanie 3', { timeout: LESSON_TEST_TIMEOUT }, () => {
    runSteps(lesson, 1, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const cases: Array<Record<string, number | string | boolean>> = [{ k: 3, n: 5 }, { k: 8, n: 100, spread: true }, { k: 8, n: 5, gap: 3, method: 'dunn' }, { k: 5, n: 20, method: 'holm' }];
    for (const p of cases) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...p });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const [i, vals] of [[0, [10, 20, 40]], [1, [4, 8]]] as const) {
      const d = lesson.traps[i].demo!;
      for (const v of vals) {
        const env = makeEnv(1, { ...defaultParams(d.params), [d.params[0].id]: v });
        expect(labelProblems(d.view(d.init(env), env) as SceneSpec, AREA.pulapki.W, AREA.pulapki.H, `pułapka ${i} ${v}`)).toEqual([]);
      }
    }
  });

  it('animacje: t = 0 / t = 1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, 1, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
