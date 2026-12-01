/**
 * Lekcja 8.G6 „Cichy hotfix — czy i kiedy klatka przyspieszyła?” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe z Pythona (numpy/scipy): cumsum, kstwobign.sf, Pettitt pętlą, ttest_ind(equal_var=False).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { cardLayoutProblems } from '../../src/engine/testCard';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson from '../../src/lessons/8.G6/lesson';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { mean: 19.6875, sd: 0.6653271799725732, peak: 8.425, stat: 2.0021870508895256, pKolm: 0.000659282264323385, K: 297, pPett: 0.0006268839257258175, before: 20.01153846153846, after: 19.08571428571429, tHalves: 4.160153264534871 };
const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.G6: liczby kroków', () => {
  it('wynik testu i liczby pomocnicze = Python, niezależnie od ziarna', () => {
    for (const seed of [DEFAULT, 2]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.stat, 9);
      expect(r.pValue).toBeCloseTo(REF.pKolm, 9);
    }
    // przeliczenie inną drogą: pętla po surowych danych (bez funkcji z model.ts)
    const xs = runSteps(lesson, DEFAULT).states[0].data.x;
    let total = 0;
    for (const v of xs) total += v;
    const m = total / xs.length;
    let s = 0;
    let peak = 0;
    let at = 0;
    xs.forEach((v, i) => {
      s += v - m;
      if (Math.abs(s) > peak) [peak, at] = [Math.abs(s), i + 1];
    });
    expect(m).toBeCloseTo(REF.mean, 12);
    expect(peak).toBeCloseTo(REF.peak, 9);
    expect(at).toBe(26);
    let K = 0;
    for (let t = 0; t < xs.length - 1; t++) {
      let u = 0;
      for (let i = 0; i <= t; i++) for (let j = t + 1; j < xs.length; j++) u += Math.sign(xs[i] - xs[j]);
      K = Math.max(K, Math.abs(u));
    }
    expect(K).toBe(REF.K);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, 3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const seed of [DEFAULT, 2, 12345]) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(20);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, DEFAULT);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('787,5 / 40 = 19,6875 ms');
    expect(text('dane')).toContain('t = 4,16,');
    expect(text('suma')).toContain('(19,7 − 19,6875) = 0,0125;');
    expect(text('wierzcholek')).toContain('8,425 ms po dniu 26.');
    expect(text('tasowanie')).toContain('8,425 / (0,665 × 6,325) = 2,00.');
    expect(text('cusum')).toContain('= 0,00066.');
    expect(text('pettitt')).toContain('K = 326 − 29 = 297 po dniu 26');
    expect(text('pettitt')).toContain('(−8,068) = 0,00063;');
    expect(text('odpowiedz')).toContain('19,086 − 20,012 = −0,926 ms');
    expect(text('odpowiedz')).toContain('(330,5 / 364)');
  });

  it('karta wypełnia się krok po kroku; rozkład Kołmogorowa od kroku „cusum”', () => {
    const { views } = runSteps(lesson, DEFAULT);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled.at(-1)).toBe(8);
    const k = idx('cusum') + 1;
    expect(views[k - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[k].actors.some((a) => a.id === 'null-curve')).toBe(true);
    for (const r of (views.at(-1)!.overlays![0] as TableOverlay).rows) expect(r.cells[0].text.length, r.header).toBeLessThanOrEqual(20);
  });

  it('symulacja: p z tasowań małe (≤ 0,001) na kilku ziarnach; przebieg domyślny: 1 skrajne tasowanie, zakres dni 21–27', () => {
    for (const seed of [DEFAULT, 2, 3]) {
      const { states } = runSteps(lesson, seed);
      const last = states.at(-1)!;
      expect(last.sim!.values.length).toBe(10_000);
      expect(last.sim!.pValue).toBeLessThanOrEqual(0.001);
    }
    const { env, states } = runSteps(lesson, DEFAULT);
    expect(states.at(-1)!.sim!.extreme).toBe(1);
    const k = idx('data');
    const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(what).toContain('środkowe 90% wskazań mieści się w dniach 21–27 (dni są całe, więc w tym zakresie wypada aż 95% wskazań);');
    expect(what).not.toMatch(/90% wskazań leży/);
  });

  it('predykcja zakresu: „dzień to dzień” (25–27) zawsze daleko; zakres z przebiegu trafiony (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const p = lesson.steps[idx('data')].predict as PredictTask;
    for (let seed = 1; seed <= 6; seed++) {
      const { env, states } = runSteps(lesson, seed);
      const st = states[idx('data') + 1];
      expect(gradePredict(p, [25, 27], st, env).verdictKind, `ziarno ${seed}`).toBe('daleko');
      expect(gradePredict(p, [26, 26], st, env).verdictKind, `ziarno ${seed}`).toBe('daleko');
    }
    const q = lesson.steps[idx('wierzcholek')].predict as PredictTask;
    const { env, states } = runSteps(lesson, DEFAULT);
    expect(gradePredict(q, 'brak', states[idx('wierzcholek') + 1], env).verdictKind).toBe('daleko');
  });
});

describe('8.G6: układ', () => {
  it('nakładka w rezerwie, nic pod nią (kroki i klatki animacji)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: piaskownica na skrajach, pułapki przy obu położeniach, scena zadania 4', () => {
    const sb = lesson.sandbox;
    for (const n of [20, 200]) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), n });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `n=${n}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      for (const on of [false, true]) {
        const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), [demo.params[0].id]: on });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${on}`)).toEqual([]);
      }
    }
    const z4 = task<PredictTask>('8.G6-z4');
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(z4.demo!.view(z4.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
  });
});

describe('8.G6: pułapki i zadania', () => {
  it('pułapka 1: szereg bez zmiany ma wierzchołek, a akcja 1 000 szeregów alarmuje rzadko (≤ 5%)', () => {
    const demo = lesson.traps[0].demo!;
    const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), bez: true });
    let st = demo.init(env);
    const gen = demo.actions![0].run(st, env);
    for (let r = gen.next(); ; r = gen.next()) if (r.done) { st = r.value; break; }
    const out = demo.readouts!(st, env);
    const alarm = out.find((o) => o.label.includes('alarm Pettitta'))!.value!;
    expect(alarm).toBeLessThanOrEqual(0.05);
  });

  it('zadanie 1: wierzchołek 4,0; pomyłki (6 od okrągłych 20 ms, 1,5, 86) odrzucone z komunikatem', () => {
    const t = task<NumericTask>('8.G6-z1');
    expect(t.answer).toBeCloseTo(4, 9);
    expect(gradeTask(t, '4,0').correct).toBe(true);
    for (const w of ['6', '1,5', '86']) {
      expect(gradeTask(t, w).correct, w).toBe(false);
      expect(t.mistakes!.some((m) => Math.abs(m.value - Number(w.replace(',', '.'))) < 1e-9), w).toBe(true);
    }
    // błędna metoda (odchylenia od 20 ms) nie trafia w odpowiedź
    let s = 0, best = 0;
    for (const v of [21, 22, 21, 22, 20, 19, 20, 19]) { s += v - 20; best = Math.max(best, Math.abs(s)); }
    expect(Math.abs(best - t.answer)).toBeGreaterThan(t.tolerance);
    expect(t.solution.join(' ')).toContain('164 / 8 = 20,5');
  });

  it('zadanie 2: błędne zdania s1 i s3', () => {
    expect(task<FindErrorTask>('8.G6-z2').segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's3']);
  });

  it('zadanie 3: najmniejsze T = 1,0 ms na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.G6-z3');
    for (const seed of [DEFAULT, 2]) {
      const ok = [0, 0.5, 1, 1.5, 2].map((T) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), T });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
  });

  it('zadanie 4: „zwęzi się” trafione, „bez zmian” nie', () => {
    const t = task<PredictTask>('8.G6-z4');
    const env = makeEnv(DEFAULT, {});
    const st = t.demo!.init(env);
    expect(gradePredict(t, 'wezej', st, env).correct).toBe(true);
    expect(gradePredict(t, 'bez', st, env).correct).toBe(false);
  });
});

describe('8.G6: teksty', () => {
  it('odnośniki [[…]] trafiają w słownik; brak C# w ściądze', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, s.predict.explanation, ...s.predict.hints] : [])));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(JSON.stringify(lesson.sheet)).not.toMatch(/csharp|C#/);
  });
});

describe('8.G6: poprawki po recenzji', () => {
  it('„364 pary”, podpowiedź o środku szeregu, wstęp piaskownicy zgodny z akcjami', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const k = idx('pettitt');
    expect(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env))).toContain('(364 pary, 9 remisów)');
    expect(lesson.steps[k].formulas!(states[k + 1], env)[0].note).toContain('364 pary = 26 × 14;');
    const hint = (lesson.steps[idx('data')].predict as PredictTask).hints[2];
    expect(hint).toContain('Pettitt najchętniej dzieli szereg blisko środka');
    expect(hint).toContain('po dniu 26 z 40');
    expect(hint).not.toContain('szybszych dni');
    const intro = lesson.sandbox.intro ?? '';
    expect(intro).toContain('Włącz trend zamiast skoku i uruchom „1 000 szeregów z tą zmianą”');
    expect(intro).not.toMatch(/trend zamiast skoku i sprawdź akcją „1 000 szeregów bez zmiany”/);
  });

  it('wzór zakresu dat: uwaga o percentylach', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const k = idx('data');
    const f = lesson.steps[k].formulas!(states[k + 1], env)[0];
    expect(f.result.text).toBe('0,949');
    expect(f.note).toContain('Co najmniej 90%: zakres liczony od 5% do 95%');
  });

  it('scena: bez „p = < …” i „p ≈ < …” w żadnym kroku ani klatce', () => {
    const { states, env, views } = runSteps(lesson, DEFAULT);
    const texts = (v: (typeof views)[number]): string[] => v.actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((l) => l.text) : []));
    const all = views.flatMap(texts);
    lesson.steps.forEach((s, k) => { if (s.animate) all.push(...texts(s.animate.frame(states[k], states[k + 1], 0.9, env))); });
    expect(all.filter((t) => /p [=≈] </.test(t))).toEqual([]);
    expect(all.some((t) => t.includes('p < 0,001'))).toBe(true);
  });

  it('piaskownica: p bliskie zeru jako „< 0,00001”, nie „0,00000”', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), n: 200, step: 2, noise: 0.2, memory: 0.9 });
    const out = sb.readouts!(sb.init(env), env);
    for (const label of ['p CUSUM z rozkładu granicznego', 'p Pettitta']) {
      const r = out.find((o) => o.label === label)!;
      expect(r.text, label).not.toBe('0,00000');
    }
    expect(out.find((o) => o.label === 'p Pettitta')!.text).toBe('< 0,00001');
  });

  it('zadanie 3: 1 000 światów, init < 300 ms', () => {
    const t = task<ManipulationTask>('8.G6-z3');
    const env = makeEnv(777, { ...defaultParams(t.demo.params) });
    const t0 = performance.now();
    t.demo.init(env);
    expect(performance.now() - t0).toBeLessThan(300);
    expect(t.demo.intro).toContain('Każde ustawienie to 1 000 światów');
  });
});
