/**
 * Lekcja 8.D1 „Analiza wariancji jednoczynnikowa” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy: stats.f_oneway(*grupy) → F = 4,0667, p = 0,013796; f.ppf(0,95; 3; 36) = 2,8663;
 * zadanie 1: F = 6, p = 0,037; zadanie 4: F = 1,5458; pułapka 1: tukey_hsd — tylko para 1.5–1.6 (p = 0,007).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, TableOverlay } from '../../src/engine/types';
import lesson, { PREDICT_NULL_F, nullFVerdict } from '../../src/lessons/8.D1/lesson';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { F: 4.066666666666664, p: 0.013796451217275196, total: 96.4, between: 24.4, within: 72.0, eta: 0.2531120331950205 };
const ANSWERS = { [PREDICT_NULL_F]: 1 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.D1: liczby kroków', () => {
  it('wynik = scipy, niezależnie od ziarna; sumy kwadratów przeliczone pętlą', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[0];
      expect(s.result.statistic).toBeCloseTo(REF.F, 9);
      expect(s.result.pValue).toBeCloseTo(REF.p, 9);
      const all = s.data.groups.flat();
      const gm = all.reduce((a, b) => a + b, 0) / all.length;
      let total = 0;
      let within = 0;
      for (const g of s.data.groups) {
        const m = g.reduce((a, b) => a + b, 0) / g.length;
        for (const v of g) (total += (v - gm) ** 2), (within += (v - m) ** 2);
      }
      expect(total).toBeCloseTo(REF.total, 9);
      expect(within).toBeCloseTo(REF.within, 9);
      expect(total - within).toBeCloseTo(REF.between, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(30);
  });

  it('kluczowe liczby specyfikacji w tekstach', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('190,0 / 10 = 19,0 ms');
    expect(text('dane')).toContain('21,2 − 19,0 = 2,2 ms');
    expect(text('calkowita')).toContain('= 96,4.');
    expect(text('wewnatrz')).toContain('17,30 + 15,20 + 20,32 + 19,18 = 72,0.');
    expect(text('miedzy')).toContain('10 × 2,44 = 24,4.');
    expect(text('miedzy')).toContain('24,4 + 72,0 = 96,4.');
    expect(text('srednie-kwadraty')).toContain('24,4 / 3 = 8,133;');
    expect(text('srednie-kwadraty')).toContain('72,0 / 36 = 2,000.');
    expect(text('f')).toContain('8,133 / 2,000 = 4,07: średni kwadrat między jest ok. 4 razy większy, niż dałby sam szum sesji (F liczy kwadraty; w zwykłych ms rozrzut średnich torów jest ok. 2 razy większy od szumu).');
    expect(richToPlain(resolveText(lesson.steps[idx('calkowita')].why, states[idx('calkowita') + 1], env))).toContain('przed podzieleniem przez liczbę sesji, a przy szacowaniu z próby przez (liczba sesji − 1) (zob. 1.5)');
    expect(lesson.traps[1].title).toBe('Zamiast analizy wariancji — test t dla każdej pary grup');
    expect(String(lesson.traps[2].body)).toContain('4 sesje w buildzie dają p = 0,228, a 40 sesji — p < 0,001.');
    expect(findTerm('statystyka F')!.definition).toContain('bez efektu wynosi średnio około 1');
    expect(text('f')).toContain('= 0,014;');
    expect(text('f')).toContain('wynosi 2,87.');
    expect(text('efekt')).toContain('24,4 / 96,4 = 0,25:');
    expect(text('efekt')).toContain('ok. 25%');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('20,0 / 19,0 / 21,2 / 20,2 ms');
    expect(q).toContain('ok. 1,4 ms');
  });

  it('karta wypełnia się krok po kroku; tabela analizy wariancji tylko w kroku średnich kwadratów', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const card = (v: SceneSpec): TableOverlay => v.overlays!.find((o) => o.id === 'karta-testu') as TableOverlay;
    const filled = views.map((v) => card(v).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    expect(card(views[idx('srednie-kwadraty') + 1]).rows[2].cells[0].text).toBe('…');
    expect(card(views[idx('f') + 1]).rows[2].cells[0].text).toBe('F = 4,07');
    views.forEach((v, i) => expect(v.overlays!.some((o) => o.id === 'tabela-anova'), `widok ${i}`).toBe(i === idx('srednie-kwadraty') + 1));
    const t = views[idx('srednie-kwadraty') + 1].overlays!.find((o) => o.id === 'tabela-anova') as TableOverlay;
    expect(t.rows.map((r) => r.cells[0].text)).toEqual(['24,4', '72,0', '96,4']);
    expect(views[idx('f')].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[idx('f') + 1].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('widok z przodu tylko w kroku rozrzutu całkowitego: tory zlewają się (te same wysokości klocków)', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const ys = (v: SceneSpec): Set<number> => {
      const a = v.actors.find((x) => x.id === 'tory-sesje');
      return new Set(a && a.kind === 'blocks' ? a.items.map((b) => Math.round(b.pos[1] * 1000)) : []);
    };
    expect(ys(views[idx('calkowita') + 1]).size).toBe(1);
    expect(ys(views[idx('wewnatrz') + 1]).size).toBeGreaterThan(3);
    expect(ys(views[0]).size).toBeGreaterThan(3);
  });

  it('symulacja: tasowanie daje p bliskie wzorowi', () => {
    for (const seed of [1, 2]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(9999);
      expect(sim.pValue).toBeGreaterThan(0.009);
      expect(sim.pValue).toBeLessThan(0.022);
    }
  });

  it('predykcja przed krokiem F: ok. 1 trafione, „0” zawsze daleko', () => {
    expect(nullFVerdict(1)).toBe('trafione');
    expect(nullFVerdict(1.06)).toBe('trafione');
    for (const a of [0, 0.1, 0.3]) expect(nullFVerdict(a)).toBe('daleko');
    const p = lesson.steps[idx('f')].predict as PredictTask;
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    expect(p.reveal(1, states[idx('f')], env).truthText).toContain('36 / 34 = 1,06');
  });
});

describe('8.D1: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, zadanie ze sceną', () => {
    runSteps(lesson, 1, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    for (const over of [{}, { k: 8, n: 100, sd: 4, ogon: true, osobne: true }, { k: 2, n: 3, sd: 0.5, spread: 4 }] as Array<Record<string, number | boolean>>) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...over });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      const settings = d.params.length > 0 && d.params[0].values ? d.params[0].values.map((v) => ({ [d.params[0].id]: v })) : [{ [d.params[0]?.id ?? 'x']: false }, { [d.params[0]?.id ?? 'x']: true }];
      for (const set of settings) {
        const env = makeEnv(1, { ...defaultParams(d.params), ...set });
        expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(set)}`)).toEqual([]);
      }
    }
    const z4 = task<PredictTask>('8.D1-z4');
    for (const answers of [{}, { '8.D1-z4': 1.5 }]) {
      const env = makeEnv(1, {}, answers);
      expect(labelProblems(z4.demo!.view(z4.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
    }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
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
});

describe('8.D1: zadania i pułapki', () => {
  it('zadanie 1: F = 6,0, pomyłki 2, 9, 4 odrzucone', () => {
    const t = task<NumericTask>('8.D1-z1');
    expect(t.answer).toBeCloseTo(6, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([2, 9, 4]);
    expect(gradeTask(t, '6').correct).toBe(true);
    expect(gradeTask(t, '6,0').correct).toBe(true);
    for (const w of ['2', '9', '4']) expect(gradeTask(t, w).correct).toBe(false);
  });

  it('zadanie 3: odpowiedź 3 ms na kilku ziarnach, odsetki bliskie offline', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.D1-z3');
    const values = [1.5, 2, 3, 4, 6];
    for (const seed of [1, 2, 3]) {
      const ok = values.map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), sdMala: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const offline = [0.053, 0.087, 0.158, 0.215, 0.3];
    values.forEach((v, i) => {
      const env = makeEnv(1, { sdMala: v });
      const r = t.demo.readouts!(t.demo.init(env), env)[0].value!;
      expect(Math.abs(r - offline[i]), `odchylenie ${v}`).toBeLessThan(0.025);
    });
  });

  it('zadanie 4: F = 1,55; „zero” daleko; scena po odpowiedzi pokazuje przesunięte dane', () => {
    const t = task<PredictTask>('8.D1-z4');
    const env = makeEnv(1, {});
    const st = t.demo!.init(env);
    expect(gradePredict(t, 1.55, st, env).truthText).toBe('1,55');
    expect(gradePredict(t, 1.55, st, env).correct).toBe(true);
    expect(t.reveal(0, st, env).verdict).toBe('daleko');
    expect(t.reveal(4.07, st, env).verdict).toBe('daleko');
    expect(String(t.hints[2])).toContain('= 9,275;');
    // po przesunięciu średnia ogólna spada do 19,825, a tor 1.6 stoi na 20,1: kwadraty prawie (nie całkiem) znikają
    expect(t.title).toBe('Build 1.6 przesunięty na 20,1 ms');
    const c = t.reveal(1.55, st, env).comment;
    expect(c).toContain('prawie znikają: średnia ogólna spadła do 19,825, więc zostaje im bok 0,275 ms.');
    const after = makeEnv(1, {}, { '8.D1-z4': 1.55 });
    expect(t.demo!.view(t.demo!.init(after), after).caption).toContain('prawie znikły');
    const z1 = task<NumericTask>('8.D1-z1');
    expect(String(z1.explanation)).toContain('Średni kwadrat między jest 6,0 raza większy niż średni kwadrat wewnątrz.');
  });

  it('zadanie 5: t = ±2,5', () => {
    const t = task<ChoiceTask>('8.D1-z5');
    expect(t.options.find((o) => o.correct)!.text).toContain('±2,5');
  });

  it('pułapka 1: tylko para 1.5–1.6 ponad progiem 1,70', () => {
    const tr = lesson.traps[0];
    expect(tr.body).toContain('porównanie build 1.5 – build 1.6 (2,2 ms przy progu 1,70)');
    const env = makeEnv(1, { macierz: true });
    const v = tr.demo!.view(tr.demo!.init(env), env);
    const t = v.overlays![0] as TableOverlay;
    expect(t.rows.filter((r) => r.cells[1].text === 'tak').map((r) => r.header)).toEqual(['build 1.5 – build 1.6']);
  });

  it('pułapka 2: akcja światów — choć jedna para częściej niż analiza wariancji', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const d = lesson.traps[1].demo!;
    for (const k of [4, 8]) {
      const env = makeEnv(1, { k });
      const gen = d.actions![0].run(d.init(env), env);
      let r = gen.next();
      while (!r.done) r = gen.next();
      const w = (r.value as { worlds: { done: number; anova: number; pairs: number } }).worlds;
      const pairs = w.pairs / w.done;
      const anova = w.anova / w.done;
      expect(anova).toBeLessThan(0.08);
      if (k === 4) expect(Math.abs(pairs - 0.2)).toBeLessThan(0.04);
      else expect(Math.abs(pairs - 0.51)).toBeLessThan(0.05);
    }
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints.map(String));
    for (const t of lesson.traps) texts.push(t.claim, t.body);
    const z2 = task<{ segments: Array<{ why: string }> }>('8.D1-z2');
    texts.push(...z2.segments.map((s) => s.why));
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
