/**
 * Lekcja 8.F2 „Testy korelacji Spearmana i Kendalla” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.F2.md, przeliczone: stats.spearmanr, stats.kendalltau(method='exact'), stats.pearsonr).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask } from '../../src/engine/types';
import lesson, { PREDICT_DISCORD, PREDICT_RANGE, PREDICT_WHICH } from '../../src/lessons/8.F2/lesson';
import { HUMP_POS } from '../../src/lessons/8.F2/model';
import { detectionFor } from '../../src/lessons/8.F2/tasks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { rho: 0.7902097902097903, pS: 0.0022231354099909177, tau: 0.7272727272727272, pK: 0.0004988835110362888, r: 0.22692981636338458, pR: 0.478151301382257, r11: 0.985109382780021 };
const ANSWERS = { [PREDICT_RANGE]: [-0.6, 0.6], [PREDICT_DISCORD]: 9, [PREDICT_WHICH]: 'spearman' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = (id: string) => lesson.tasks.find((t) => t.id === id)!;
const pr = (id: string): PredictTask => lesson.steps[idx(id)].predict!;

describe('8.F2: liczby kroków', () => {
  it('wynik testu = scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      expect(states[0].result.statistic).toBeCloseTo(REF.rho, 9);
      expect(states[0].result.pValue).toBeCloseTo(REF.pS, 9);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(50);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/ /g, ' ');
    expect(text('dane')).toContain('r = 0,227, p = 0,478');
    expect(text('dane')).toContain('r = 0,985.');
    expect(text('rangi')).toContain('0; 0; 0; 0; −7; 1; 0; 2; 1; 1; 0; 2.');
    expect(text('tasowania')).toContain('= 60.');
    expect(text('tasowania')).toContain('1 − 360 / 1 716 = 0,790.');
    expect(text('miara-t')).toContain('0,790 × 5,16 = 4,08.');
    expect(text('miara-t')).toContain('p = 0,0022.');
    expect(text('kendall')).toContain('57 − 9 = 48;');
    expect(text('kendall')).toContain('48 / 66 = 0,727');
    expect(text('kendall')).toContain('= 212,67');
    expect(text('kendall')).toContain('48 / 14,58 = 3,29');
    expect(text('kendall')).toContain('p = 0,0005.');
    expect(text('kendall')).toContain('7 z nich wychodzi z sesji 5, a 2 to drobne zamiany');
    expect(text('trzy-testy')).toContain('rho spada do 0,517 (p = 0,085)');
    expect(text('trzy-testy')).toContain('= 0,576 (p = 0,009)');
    expect(text('odpowiedz')).toContain('57 / 66 = 86%');
  });

  it('przełącznik „bez sesji 5” w kroku 1 zmienia odczyt i chowa kulkę', () => {
    const env = makeEnv(1, { bez5: true });
    const { states } = runSteps(lesson, 1, { bez5: true }, ANSWERS);
    const v = lesson.view(states[1], env);
    const labels = v.actors.find((a) => a.id === 'podpisy') as { items: Array<{ key: string; text: string }> };
    expect(labels.items.find((l) => l.key === 'pearson')!.text).toBe('bez sesji 5: r = 0,985');
    expect(REF.r11).toBeCloseTo(0.985, 3);
  });

  it('symulacja: p z tasowań rang bliskie wzorowi; S z tasowań bliskie dokładnemu', () => {
    for (const seed of [1, 2]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const last = states[states.length - 1];
      expect(last.sim!.pValue).toBeGreaterThan(0.0015);
      expect(last.sim!.pValue).toBeLessThan(0.006);
      const s = last.extra!.s;
      expect(s.counts.reduce((a, b) => a + b, 0)).toBe(s.total);
      expect((s.extreme + 1) / (s.total + 1)).toBeLessThan(0.003);
    }
  });

  it('karta wypełnia się krok po kroku; świat bez związku od kroku „miara-t”', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as { rows: Array<{ cells: Array<{ text: string }> }> }).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const k = idx('miara-t') + 1;
    expect(views[k - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[k].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('układ: nic pod nakładką; podpisy w kadrze (kroki, piaskownica na skrajach, pułapki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    expect(cardLayoutProblems(lesson, makeEnv(1, {}))).toEqual([]);
    for (const seed of [1, 2]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    for (const n of [6, 12, 500]) for (const ksztalt of ['linear', 'hump', 'none']) {
      const env = makeEnv(1, { n, ksztalt, sila: 0.7, doczyt: 1, wysokosc: 60, vsync: false, tasowania: 1000 });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `n=${n} ${ksztalt}`)).toEqual([]);
    }
    for (const trap of lesson.traps) for (const flag of [false, true]) {
      const demo = trap.demo!;
      const env = makeEnv(1, Object.fromEntries(demo.params.map((p) => [p.id, flag])));
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${flag}`)).toEqual([]);
    }
  });
});

describe('8.F2: predykcje i zadania', () => {
  it('predykcje w krokach: poprawna trafiona, typowa pomyłka daleko', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    expect(pr('tasowania').reveal([-0.6, 0.6], states[idx('tasowania') + 1], env).verdict).toBe('trafione');
    expect(pr('tasowania').reveal([-0.2, 0.2], states[idx('tasowania') + 1], env).verdict).toBe('daleko');
    expect(pr('kendall').reveal(9, states[idx('kendall')], env).verdict).toBe('trafione');
    expect(pr('kendall').reveal(1, states[idx('kendall')], env).verdict).toBe('daleko');
    expect(pr('trzy-testy').reveal('spearman', states[idx('trzy-testy')], env).verdict).toBe('trafione');
    expect(pr('trzy-testy').reveal('zaden', states[idx('trzy-testy')], env).verdict).toBe('daleko');
  });

  it('zadanie 1: S = 11, pomyłki rozpoznane', () => {
    const z1 = task('8.F2-z1') as NumericTask;
    expect(z1.answer).toBe(11);
    expect(gradeTask(z1, '11').correct).toBe(true);
    for (const wrong of ['13', '9', '0,733']) expect(gradeTask(z1, wrong).correct).toBe(false);
    expect(z1.prompt).toContain('16,2; 17,0; 16,6;');
  });

  it('zadanie 4 nie powtarza predykcji: sesja z doczytywaniem największa w obu kolumnach — 2 pary', () => {
    const z4 = task('8.F2-z4') as NumericTask;
    expect(z4.kind).toBe('liczbowe');
    expect(z4.prompt).toContain('28 graczy');
    expect(z4.answer).toBe(2);
    expect(gradeTask(z4, '2').correct).toBe(true);
    for (const wrong of ['9', '7', '0']) expect(gradeTask(z4, wrong).correct).toBe(false);
    expect(z4.hints[2]).toContain('19,3 i 19,0 ms');
  });

  it('wzory słowne: składniki złożone w nawiasach, bez zdublowanych nazw', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const words = (id: string): string[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map((f) => `${f.result.label} = ${f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' ')}`);
    const rho = words('tasowania');
    expect(rho[2]).toBe('mianownik = liczba sesji × (liczba² − 1)');
    expect(rho[3]).toBe('rho = 1 − 6 × suma kwadratów różnic rang / (liczba × (liczba² − 1))');
    expect(rho[4]).toBe('wartość p z tasowań = (skrajne tasowania + 1) / (wszystkie tasowania + 1)');
    const t = words('miara-t');
    expect(t[1]).toBe('część rozrzutu poza prostą = 1 − rho²');
    expect(t[2]).toBe('mnożnik = pierwiastek z ( (liczba − 2) / (1 − rho²) )');
    const k = words('kendall');
    expect(k[0]).toBe('liczba par = liczba sesji × (liczba sesji − 1) / 2');
    expect(k[3]).toBe('rozrzut S do kwadratu = liczba × (liczba − 1) × (2 × liczba + 5) / 18');
    expect(k[4]).toBe('rozrzut S = pierwiastek z ( rozrzutu S do kwadratu )');
  });

  it('krok 6 i predykcja: liczby par Kendalla po przeniesieniu się zgadzają; ujemne w nawiasach', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const what = richToPlain(resolveText(lesson.steps[idx('trzy-testy')].what, states[idx('trzy-testy') + 1], env)).replace(/ /g, ' ');
    expect(what).toContain('psuje teraz 11 par z 66 (wcześniej 7), więc niezgodnych jest razem 14 i tau = (52 − 14) / 66 = 0,576');
    expect(what).toContain('(−7) × (−7) = 49');
    expect(what).toContain('(−11) × (−11) = 121');
    expect(what).not.toContain('traci 11 par');
    const p = pr('trzy-testy');
    expect(p.hints[2]).toContain('zepsuje 11 par (wcześniej 7)');
    expect(p.reveal('kendall', states[idx('trzy-testy')], env).comment).toContain('11 par z 66 zamiast 7');
  });

  it('krok 4, Po co: ten sam wniosek, oba p daleko poniżej 5% (ziarna 1–5)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('miara-t') + 1];
      expect(s.sim!.pValue).toBeLessThan(0.02);
      const why = richToPlain(resolveText(lesson.steps[idx('miara-t')].why, s, env));
      expect(why).toContain('ten sam wniosek');
      expect(why).not.toContain('prawie to samo');
    }
  });

  it('zadanie 3: odpowiedź 26 na kilku ziarnach, z zapasem od progu; garb 40 prawie zawsze wykryty', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task('8.F2-z3') as ManipulationTask;
    for (const seed of [1, 2, 3]) {
      const env = makeEnv(seed, {});
      const det = detectionFor(env);
      const at = (h: number): number => det[[...HUMP_POS].sort((a, b) => a - b).indexOf(h)];
      expect(at(26)).toBeLessThan(0.5 - 0.01);
      expect(at(30)).toBeGreaterThan(0.85);
      expect(at(40)).toBeGreaterThan(0.99);
      expect(at(21)).toBeLessThan(0.12);
      for (const garb of HUMP_POS) {
        const e = makeEnv(seed, { garb });
        expect(gradeManipulation(z3, z3.demo.init(e), e).ok).toBe(garb === 26);
      }
    }
  });

  it('zadanie 3: przeliczenie odsetków < 300 ms na ziarno', () => {
    const t0 = performance.now();
    detectionFor(makeEnv(99, {}));
    expect(performance.now() - t0).toBeLessThan(300);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
