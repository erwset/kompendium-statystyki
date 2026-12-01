/**
 * Lekcja 8.E1 „Test chi-kwadrat zgodności” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy: stats.chisquare (z ddof), chi2.ppf; offline 20 000 światów numpy (docs/specs/8.E1.md).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask } from '../../src/engine/types';
import lesson, { PREDICT_DF, PREDICT_MEAN } from '../../src/lessons/8.E1/lesson';
import { respawnRates } from '../../src/lessons/8.E1/model';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = {
  chi: 15.96,
  p: 0.003073310014185053,
  crit: 9.487729036781154,
  res: [0.98994949, -0.5, 2.8, -1.7, -2],
  w: 0.16309506430300091,
  tunnelChi: 8.44014077380613,
  p3: 0.03773945392586584,
  p4: 0.07672255845431006,
  z1p: 0.26146412994911117,
  z2chi: 0.5231111111111111,
  z2p: 0.7698531046193509,
};
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const plain = (t: string): string => t.replace(/[  ]/g, ' ');

describe('8.E1: liczby kroków', () => {
  it('wynik testu = scipy, niezależny od ziarna; przeliczenie inną drogą z surowych liczb', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(REF.chi, 9);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect(r.df).toBe(4);
      const { obs, shares } = states[0].data;
      const n = obs.reduce((a, b) => a + b, 0);
      const st = shares.reduce((a, b) => a + b, 0);
      let x = 0;
      obs.forEach((o, i) => {
        const e = (n * shares[i]) / st;
        x += (o - e) ** 2 / e;
        expect((o - e) / Math.sqrt(e)).toBeCloseTo(REF.res[i], 6);
      });
      expect(x).toBeCloseTo(REF.chi, 9);
      expect(Math.sqrt(x / n)).toBeCloseTo(REF.w, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3; zadania)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const seed of [1, 2, 3]) {
      const { env, states } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
        if (step.predict) for (const h of step.predict.hints) found += expectArithmetic(richToPlain(h), `${step.id}: podpowiedź predykcji`);
      });
    }
    for (const t of lesson.tasks) {
      for (const h of t.hints) found += expectArithmetic(richToPlain(h), `${t.id}: podpowiedź`);
      found += expectArithmetic(richToPlain(t.explanation), `${t.id}: wyjaśnienie`);
    }
    for (const s of task<NumericTask>('8.E1-z1').solution) found += expectArithmetic(richToPlain(s), 'z1: rozwiązanie');
    for (const seg of task<FindErrorTask>('8.E1-z2').segments) found += expectArithmetic(richToPlain(seg.why), 'z2: why');
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1);
    const text = (id: string): string => plain(richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)));
    expect(text('oczekiwane')).toContain('600 × 2 / 6 = 200;');
    expect(text('oczekiwane')).toContain('600 × 1 / 6 = 100.');
    expect(text('statystyka')).toContain('Taras 28 × 28 / 100 = 7,84;');
    expect(text('statystyka')).toContain('0,98 + 0,25 + 7,84 + 2,89 + 4,00 = 15,96.');
    expect(text('swiat')).toContain('5 − 1 = 4');
    expect(text('swiat')).toContain('wynosi 9,49;');
    expect(text('swiat')).toContain('= 0,0031.');
    expect(text('reszty')).toContain('Taras 28 / 10,00 = +2,80;');
    expect(text('reszty')).toContain('Hol 14 / 14,14 = +0,99;');
    expect(text('reszty')).toContain('w = √0,0266 = 0,16.');
    expect(text('reszty')).toContain('128 / 600 = 21,3% startów zamiast 16,7%, czyli o 4,7 punktu');
    expect(text('reszty')).toContain('niedoboru w strefach Arena (−2,00) i Warsztat (−1,70)');
    expect(text('parametry')).toContain('1 × 64 + 2 × 38 + 3 × 18 + 4 × 14 = 250 przycięć, 250 / 200 = 1,25.');
    expect(text('parametry')).toContain('200 × 0,2865 = 57,3;');
    expect(text('parametry')).toContain('200 × 0,0383 = 7,7.');
    expect(text('parametry')).toContain('1,321 + 0,812 + 1,023 + 0,023 + 5,262 = 8,44.');
    expect(text('parametry')).toContain('5 − 1 − 1 = 3, więc p = 0,038 (z 4 stopniami wyszłoby 0,077)');
    expect(text('parametry')).toContain('Wariancja przycięć 1,45 jest większa niż średnia 1,25');
    expect(text('odpowiedz')).toContain('chi-kwadrat = 15,96 przy 4 stopniach swobody, p = 0,0031, w = 0,16.');
    expect(text('odpowiedz')).toContain('kosztem Areny i Warsztatu');
  });

  it('część 2: chi-kwadrat i p = scipy', async () => {
    const m = await import('../../src/lessons/8.E1/model');
    const t3 = m.tunnelTest(m.TUNNEL_FIT, 1);
    const t4 = m.tunnelTest(m.TUNNEL_FIT, 0);
    expect(t3.statistic).toBeCloseTo(REF.tunnelChi, 9);
    expect(t3.df).toBe(3);
    expect(t3.pValue).toBeCloseTo(REF.p3, 10);
    expect(t4.pValue).toBeCloseTo(REF.p4, 10);
    expect(m.chiCritical(4)).toBeCloseTo(REF.crit, 9);
  });

  it('symulacja: 10 000 dni, średnia ≈ 4, p z symulacji bliskie 0,0031 (3 ziarna)', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(10000);
      let m = 0;
      for (const v of sim.values) m += v;
      expect(m / sim.values.length).toBeGreaterThan(3.88);
      expect(m / sim.values.length).toBeLessThan(4.12);
      expect(sim.pValue).toBeGreaterThan(0.0012);
      expect(sim.pValue).toBeLessThan(0.0055);
    }
  });

  it('predykcje w krokach: „4” i „3” trafione, nazwane pomyłki daleko', () => {
    const { env, states } = runSteps(lesson, 1);
    const p = lesson.steps[idx('oczekiwane')].predict as PredictTask;
    expect(p.id).toBe(PREDICT_MEAN);
    const st = states[idx('oczekiwane')];
    expect(p.reveal('b', st, env).verdict).toBe('trafione');
    expect(p.reveal('a', st, env).verdict).toBe('daleko');
    expect(p.reveal('c', st, env).verdict).toBe('daleko');
    const q = lesson.steps[idx('parametry')].predict as PredictTask;
    expect(q.id).toBe(PREDICT_DF);
    expect(q.reveal('b', st, env).verdict).toBe('trafione');
    expect(q.reveal('b', st, env).truthText).toBe('3');
    expect(q.reveal('a', st, env).verdict).toBe('daleko');
  });

  it('nakładka: wiersze karty ≤ 20 znaków na końcu', () => {
    const { views } = runSteps(lesson, 1);
    const last = views[views.length - 1].overlays![0] as { rows: Array<{ cells: Array<{ text: string }> }> };
    const texts = last.rows.map((r) => plain(r.cells[0].text));
    for (const t of texts) expect(t.length, t).toBeLessThanOrEqual(20);
    expect(texts).toContain('chi² = 15,96');
    expect(texts).toContain('p = 0,0031');
    expect(texts).toContain('w = 0,16');
    expect(texts).toContain('Hol 2/6, reszta 1/6?');
  });
});

describe('8.E1: zadania', () => {
  it('zadanie 1: chi-kwadrat 4,00, pomyłki 40 / 0 / 1 odrzucone', () => {
    const z1 = task<NumericTask>('8.E1-z1');
    expect(z1.answer).toBeCloseTo(4, 9);
    expect(gradeTask(z1, '4').correct).toBe(true);
    expect(gradeTask(z1, '4,0').correct).toBe(true);
    for (const w of ['40', '0', '1']) expect(gradeTask(z1, w).correct, w).toBe(false);
    expect(z1.mistakes!.map((m) => m.value)).toEqual([40, 0, 1]);
    expect(plain(z1.explanation)).toContain('p = 0,26');
  });

  it('zadanie 2: chi-kwadrat 0,52, p = 0,77, błędy s2 i s4', () => {
    const z2 = task<FindErrorTask>('8.E1-z2');
    expect(z2.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(plain(z2.segments[2].text)).toContain(`Chi-kwadrat ${REF.z2chi.toFixed(2).replace('.', ',')} z 2 stopniami`);
    expect(plain(z2.segments[3].text)).toContain(`p = ${REF.z2p.toFixed(2).replace('.', ',')},`);
    expect(plain(z2.segments[1].why)).toContain('500 × 0,25 = 125');
  });

  it('zadanie 3: odpowiedź 3 na dwóch ziarnach; przy 1 odrodzeniu ok. 5%; init < 300 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task<ManipulationTask>('8.E1-z3');
    for (const seed of [1, 2]) {
      const t0 = performance.now();
      const rates = respawnRates(makeEnv(seed, {}));
      expect(performance.now() - t0).toBeLessThan(300);
      expect(rates[0], `ziarno ${seed}`).toBeGreaterThan(0.04);
      expect(rates[0]).toBeLessThan(0.062);
      expect(rates[1]).toBeLessThan(0.36);
      expect(rates[2]).toBeGreaterThan(0.505);
      const ok = [1, 2, 3, 5, 10].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(z3.demo.params), odrodzenia: v });
        return gradeManipulation(z3, z3.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
  });

  it('zadanie 4: dwa parametry z danych → 2 stopnie, p mniejsze (0,015 kontra 0,038); odpowiedzi nie ma w krokach', () => {
    const z4 = task<PredictTask>('8.E1-z4');
    const env = makeEnv(1, {});
    expect(z4.reveal('a', null, env).verdict).toBe('trafione');
    for (const w of ['b', 'c']) expect(z4.reveal(w, null, env).verdict).toBe('daleko');
    expect(plain(z4.reveal('a', null, env).truthText)).toBe('mniejsza (0,015 kontra 0,038)');
    expect(plain(z4.hints[1])).toBe('5 − 1 − 2 = 2; krzywa o 2 stopniach ma średnią 2.');
    const { env: e1, states } = runSteps(lesson, 1);
    const steps = lesson.steps.map((st, k) => plain(richToPlain(resolveText(st.what, states[k + 1], e1)))).join(' ');
    expect(steps).not.toContain('0,015');
  });

  it('odpowiedź mówi o Tunelu; piaskownica: liczba przycięć / sesje = średnia', () => {
    const { env, states } = runSteps(lesson, 1);
    const last = lesson.steps.length - 1;
    const ans = plain(richToPlain(resolveText(lesson.steps[last].what, states[last + 1], env)));
    expect(ans).toContain('Przycięcia w Tunelu nie pasują do rozkładu Poissona: chi-kwadrat = 8,44 przy 3 stopniach swobody, p = 0,038.');
    expect(ans).toMatch(/wariancja 1,\d\d > średnia 1,\d\d/);
    for (const seed of [1, 2, 12345]) {
      const e = makeEnv(seed, { ...defaultParams(lesson.sandbox.params), plansza: 'tunel' });
      const ro = lesson.sandbox.readouts!(lesson.sandbox.init(e), e);
      const get = (l: string): string => ro.find((r) => r.label === l)!.text;
      const clips = Number(plain(get('liczba przycięć (surowa)')).replace(/ /g, ''));
      const n = Number(plain(get('liczba sesji')).replace(/ /g, ''));
      const shown = Number(get('średnia przycięć z danych').replace(',', '.'));
      expect(Math.abs(shown - clips / n), `ziarno ${seed}`).toBeLessThanOrEqual(0.005 + 1e-9);
    }
  });
});

describe('8.E1: układ, animacje i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('animacje: ciągłość, klatka < 8 ms', () => {
    const { states, env } = runSteps(lesson, 1);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
  });

  it('podpisy w kadrze: kroki, klatki animacji, piaskownica na skrajach, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const { states, env, views } = runSteps(lesson, 1);
    views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `krok ${i}`)).toEqual([]));
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      for (const t of [0.05, 0.5, 0.95]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`)).toEqual([]);
    });
    const sb = lesson.sandbox;
    const corners: Array<Record<string, number | boolean | string>> = [
      {},
      { n: 30, odrodzenia: 10, taras: 0.05 },
      { n: 60000, taras: 0.3, scal: true },
      { n: 30, scal: true },
      { plansza: 'tunel' },
      { plansza: 'tunel', nadmiar: 1, stopnie: '4' },
    ];
    for (const c of corners) {
      const e = makeEnv(1, { ...defaultParams(sb.params), ...c });
      const s = sb.init(e);
      expect(labelProblems(sb.view(s, e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(c))).toEqual([]);
      for (const r of sb.readouts!(s, e)) expect(r.text, r.label).not.toMatch(/NaN|Infinity|undefined/);
    }
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      const grids: Array<Record<string, number | boolean | string>> = [{}, ...d.params.map((p) => ({ [p.id]: (p.values ? p.values[p.values.length - 1] : p.max) ?? p.default }))];
      for (const g of grids) {
        const e = makeEnv(1, { ...defaultParams(d.params), ...g });
        expect(labelProblems(d.view(d.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(g)}`)).toEqual([]);
      }
    }
  });

  it('akcje piaskownicy i pułapek: liczniki bez NaN, pułapka 1 ok. 28%', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    for (const c of [{}, { plansza: 'tunel' }] as Array<Record<string, string>>) {
      const e = makeEnv(1, { ...defaultParams(sb.params), ...c });
      let s = sb.init(e);
      for (const a of sb.actions!) {
        const g = a.run(s, e);
        let r = g.next();
        while (!r.done) r = g.next();
        s = r.value;
      }
      for (const r of sb.readouts!(s, e)) expect(r.text, r.label).not.toMatch(/NaN|Infinity|undefined/);
    }
    const d = lesson.traps[0].demo!;
    const e = makeEnv(1, defaultParams(d.params));
    const g = d.actions![0].run(d.init(e), e);
    let r = g.next();
    while (!r.done) r = g.next();
    const st = r.value as { done: number; hits: number };
    expect(Math.abs(st.hits / st.done - 0.28)).toBeLessThan(0.05);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => {
      texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env));
      if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    });
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body);
    let n = 0;
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) { expect(findTerm(m[1]), m[1]).toBeDefined(); n++; }
    expect(n).toBeGreaterThan(10);
  });
});
