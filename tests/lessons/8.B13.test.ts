/**
 * Lekcja 8.B13 „Test ilorazu temp Poissona” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (stats.binomtest, stats.binom, stats.nbinom, stats.poisson_means_test; przeliczone dla docs/specs/8.B13.md).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { Demo, Env, FindErrorTask, LiveFormula, ManipulationTask, MethodTask, NumericTask, PredictTask, SceneSpec, TableOverlay, Task } from '../../src/engine/types';
import lesson, { PREDICT_EXPECTED, expectedVerdict } from '../../src/lessons/8.B13/lesson';
import { CV_VALUES, SHARE, TOTAL, dispersion, falseAlarm, mirrorCenter, pValueSplit } from '../../src/lessons/8.B13/model';
import { poissonRatioTest } from '../../src/stats/htest';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = {
  p2: 0.007834632796396974, p1: 0.006048482677060989, pm15: 0.0038903566592884873, ciLo: 1.2194744991887079, ciHi: 4.964779367568063,
  alarms: [0.03908398040788656, 0.053160320614537376, 0.07490093288986659, 0.11031908918252481, 0.17385413127638255],
  z1p: 0.0063693824000000026, bell: 0.005371106641041465,
};
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_EXPECTED]: 7.8 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;
const plain = (id: string, seed = DEFAULT, which: 'what' | 'why' = 'what'): string => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  const k = idx(id);
  return richToPlain(resolveText(lesson.steps[k][which], states[k + 1], env));
};

function runAction<D>(demo: Demo<D>, env: Env, id = 'swiaty'): D {
  const gen = demo.actions!.find((a) => a.id === id)!.run(demo.init(env), env);
  let st = gen.next();
  while (!st.done) st = gen.next();
  return st.value;
}

describe('8.B13: liczby kroków', () => {
  it('wynik testu = scipy, nie zależy od ziarna; tabela p = test; odsetki fałszywych alarmów = rachunek ze scipy', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed, {}, ANSWERS).states[0].result;
      expect(r.statistic).toBe(15);
      expect(r.pValue).toBeCloseTo(REF.p2, 12);
      expect(r.estimate).toBeCloseTo(2.5, 12);
      expect(r.ci!.lower).toBeCloseTo(REF.ciLo, 9);
      expect(r.ci!.upper).toBeCloseTo(REF.ciHi, 9);
    }
    for (const [k, n, share] of [[15, 39, 0.2], [0, 5, 0.2], [6, 10, 0.2], [30, 100, 0.5], [3, 40, 0.01]]) {
      expect(pValueSplit(k, n, share), `${k}/${n}`).toBeCloseTo(poissonRatioTest(n - k, 1 - share, k, share).pValue, 12);
    }
    expect(mirrorCenter(15, TOTAL, SHARE)).toBe(8);
    CV_VALUES.forEach((cv, i) => expect(falseAlarm(cv)).toBeCloseTo(REF.alarms[i], 9));
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: ${f.result.label}`);
      });
    }
    for (const t of lesson.tasks) for (const h of [...t.hints, t.explanation]) found += expectArithmetic(richToPlain(h), t.id);
    for (const t of lesson.traps) found += expectArithmetic(richToPlain(t.body), t.id);
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    expect(plain('dane')).toContain('przed 24 / 80 = 0,30 na godzinę gry, po 15 / 20 = 0,75');
    expect(plain('dane')).toContain('0,75 / 0,30 = 2,50');
    expect(plain('dane', DEFAULT, 'why')).toContain('4 razy mniej');
    expect(plain('swiat')).toContain('udział czasu po = 20 / 100 = 0,2 (100 = 80 + 20)');
    expect(plain('swiat')).toContain('39 × 0,2 = 7,8');
    expect(plain('miara')).toContain('0,8 do potęgi 39 = 0,0002');
    expect(plain('miara')).toContain('0,0093 × 25 / 15 × 0,2 / 0,8 = 0,0039');
    expect(plain('p')).toContain('suma słupków od 15 w prawo = 0,0060: słupek 15 ma 0,0039, słupek 16 ma 0,0015');
    expect(plain('p')).toContain('0–1');
    expect(plain('p')).toContain('słupek 2 (0,0077) jest już wyższy');
    expect(plain('p')).toContain('0,0018 + 0,0060 = 0,0078, czyli ok. 0,008');
    expect(plain('efekt')).toContain('15 / 39 = 0,3846');
    expect(plain('efekt')).toContain('0,2336 / 0,7664 × 80 / 20 = 1,22');
    expect(plain('efekt')).toContain('0,5538 / 0,4462 × 80 / 20 = 4,96');
    expect(plain('efekt')).toContain('0,75 − 0,30 = 0,45');
    expect(plain('efekt')).toContain(`0,45 × ${fmtInt(5000)} = ${fmtInt(2250)}`);
    expect(plain('efekt')).toContain('nie obejmuje 1 (brak zmiany), zgodnie z p < 0,05');
    expect(plain('symulacja')).toContain('0,916 / 0,329 = 2,78');
    expect(plain('symulacja')).toContain('ok. 0,005');
    expect(plain('odpowiedz')).toContain('wzrosło 2,5 raza (z 0,30 do 0,75 na godzinę gry)');
    expect(plain('odpowiedz')).toContain('wartość p dwustronna = 0,008');
    expect(plain('odpowiedz')).toContain('1,22 … 4,96');
    expect(plain('odpowiedz')).toContain('(oczekiwane z tempa każdego okresu osobno) wynosi 0,76, czyli bez śladu skupienia (najwięcej błędów u jednego gracza: 3 w okresie przed i 3 w okresie po)');
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('20 graczy po 4 godziny = 80 godzin gry');
    expect(q).toContain('10 graczy po 2 godziny = 20 godzin gry');
    expect(q).toContain('24 błędy');
    expect(q).toContain('15 błędów');
    expect(lesson.title).toBe('24 błędy przed, 15 po — czyli więcej czy mniej?');
  });

  it('karta wypełnia się krok po kroku; świat bez efektu z szablonu od kroku „Wartość p”', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    for (const v of views) for (const r of (v.overlays![0] as TableOverlay).rows) expect(r.cells[0].text.length).toBeLessThanOrEqual(20);
    const last = (views[views.length - 1].overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    expect(last[1]).toBe('24 / 80 h, 15 / 20 h');
    expect(last[2]).toBe('błędy po = 15');
    expect(last[4]).toBe('p = 0,008');
    expect(last[6]).toBe('2,50 (1,22 … 4,96)');
    const lit = (v: SceneSpec): number[] => {
      const bars = v.actors.find((a) => a.id === 'null-bars') as { items: Array<{ color: string }> } | undefined;
      return bars ? bars.items.flatMap((b, i) => (b.color === 'accent' ? [i] : [])) : [];
    };
    expect(lit(views[idx('swiat') + 1])).toEqual([]);
    expect(lit(views[idx('miara') + 1])).toEqual([15]);
    expect(lit(views[idx('p') + 1])).toEqual([0, 1, ...Array.from({ length: 11 }, (_, i) => 15 + i)]);
  });

  it('rozsypania kroku 2 i symulacja: blisko rachunku (ziarna 1–6)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const rounds = states[idx('swiat') + 1].extra!.rounds;
      expect(rounds.length).toBe(10);
      for (const u of rounds) {
        expect(u.length).toBe(39);
        for (const x of u) expect(x >= 0 && x < 100).toBe(true);
      }
      const mean = rounds.reduce((s, u) => s + u.filter((x) => x >= 80).length, 0) / rounds.length;
      expect(Math.abs(mean - 7.8), `ziarno ${seed}`).toBeLessThan(4 * Math.sqrt((39 * 0.2 * 0.8) / 10));
      const sim = states[idx('symulacja') + 1].sim!;
      expect(sim.values.length).toBe(10_000);
      expect(Math.abs(sim.pValue - REF.p2), `ziarno ${seed}`).toBeLessThan(5 * Math.sqrt(REF.p2 / 10_000));
      const up = Array.from(sim.values).filter((v) => v >= 15).length / 10_000;
      expect(Math.abs(up - REF.p1)).toBeLessThan(5 * Math.sqrt(REF.p1 / 10_000));
    }
  });

  it('predykcja przed krokiem 2: nazwana pomyłka (połowa) zawsze „daleko”, przebieg domyślny', () => {
    const p = lesson.steps[idx('swiat')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const s = states[idx('swiat') + 1];
    for (const g of [19.5, 19, 20, 9.75, 15, 0, 39]) expect(p.reveal(g, s, env).verdict, String(g)).toBe('daleko');
    expect(p.reveal(7.8, s, env).verdict).toBe('trafione');
    expect(expectedVerdict(8)).toBe('trafione');
    expect(expectedVerdict(8.8)).toBe('blisko');
    expect(richToPlain(p.reveal(19.5, s, env).comment)).toContain('połowa');
    expect(p.reveal(7.8, s, env).truthText).toBe('7,8 błędu');
    // przebieg domyślny: na ziarnie domyślnym każde rozsypanie ma od 1 do 20 błędów po
    for (const u of s.extra!.rounds) {
      const n = u.filter((x) => x >= 80).length;
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThan(21);
    }
  });
});

describe('8.B13: zadania', () => {
  it('liczbowe: oczekiwane 2, pomyłki odrzucone', () => {
    const z1 = task<NumericTask>('8.B13-z1');
    expect(z1.answer).toBeCloseTo(2, 12);
    expect(gradeTask(z1, '2').correct).toBe(true);
    expect(gradeTask(z1, '2,0').correct).toBe(true);
    for (const w of ['5', '1', '6', '8']) expect(gradeTask(z1, w).correct, w).toBe(false);
    const ex = richToPlain(z1.explanation);
    expect(ex).toContain('= 1,2 / 0,2 = 6');
    expect(ex).toContain('p dwustronna = 0,006');
    expect(poissonRatioTest(4, 20, 6, 5).pValue).toBeCloseTo(REF.z1p, 12);
    expect(poissonRatioTest(4, 20, 6, 5).estimate).toBeCloseTo(6, 12);
  });

  it('znajdź błąd: zdania 1, 3 i 4 błędne, poprawne zdanie jest prawdziwe', () => {
    const z2 = task<FindErrorTask>('8.B13-z2');
    expect(z2.segments.map((s) => s.isError)).toEqual([true, false, true, true]);
    expect(z2.samples.correct).toEqual(['s1', 's3', 's4']);
    expect(richToPlain(z2.segments[0].text)).toContain('spadek o 37,5%');
    expect(richToPlain(z2.segments[1].text)).toContain('0,30 i 0,75 na godzinę gry; test warunkowy daje p = 0,008');
  });

  it('złam założenie: odpowiedź 1 na kilku ziarnach, każde ustawienie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task<ManipulationTask>('8.B13-z3');
    for (const seed of [DEFAULT, 2, 12345]) {
      for (const v of CV_VALUES) {
        const env = makeEnv(seed, { cv: v });
        expect(gradeManipulation(z3, z3.demo.init(env), env).ok, `ziarno ${seed}, ${v}`).toBe(v === 1);
      }
    }
    const env = makeEnv(DEFAULT, { cv: 1 });
    const out = z3.demo.readouts!(z3.demo.init(env), env);
    expect(out.find((r) => r.label.startsWith('wskaźnik rozproszenia'))!.text).toBe('2,20');
  });

  it('dobierz metodę: iloraz, tempo, odsetki, Welch', () => {
    const z4 = task<MethodTask>('8.B13-z4');
    expect(z4.scenarios.map((s) => s.correct)).toEqual(['iloraz', 'tempo', 'odsetki', 'welch']);
    expect(z4.options.map((o) => o.id).sort()).toEqual(['iloraz', 'odsetki', 'tempo', 'welch']);
  });
});

describe('8.B13: piaskownica i pułapki', () => {
  const BASE = { hPrzed: 80, hPo: 20, rPrzed: 0.3, rPo: 0.75, nPrzed: 20, nPo: 10, cv: 0 };

  it('domyślne ustawienia piaskownicy dają liczby kroków', () => {
    const env = makeEnv(DEFAULT, BASE);
    const out = lesson.sandbox.readouts!(lesson.sandbox.init(env), env);
    const get = (label: string): string => out.find((r) => r.label.startsWith(label))!.text;
    expect(get('tempo przed')).toBe('24 / 80 = 0,30 na godzinę');
    expect(get('tempo po')).toBe('15 / 20 = 0,75 na godzinę');
    expect(get('iloraz temp')).toBe('2,50 (przedział 95%: 1,22 … 4,96)');
    expect(get('udział czasu po')).toBe('0,2');
    expect(get('oczekiwane błędy po')).toBe('7,8');
    expect(get('wartość p')).toBe('0,008');
    expect(get('wskaźnik rozproszenia')).toBe('0,76');
    // dane zależą od ustawień, nie od ziarna, gdy ustawienia są startowe
    const env2 = makeEnv(2, BASE);
    expect(lesson.sandbox.readouts!(lesson.sandbox.init(env2), env2).find((r) => r.label.startsWith('wartość p'))!.text).toBe('0,008');
  });

  it('akcja światów: jednakowe tempa dają odsetek fałszywych alarmów z rachunku, zmienność go podnosi', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox as Demo<{ worlds: { done: number; alarms: number; disp: number; dispN: number } | null }>;
    for (const [cv, i] of [[0, 0], [1, 3]] as const) {
      const st = runAction(sb, makeEnv(DEFAULT, { ...BASE, rPo: 0.3, cv }));
      expect(st.worlds!.done).toBe(1000);
      const rate = st.worlds!.alarms / 1000;
      expect(Math.abs(rate - REF.alarms[i]), `cv ${cv}`).toBeLessThan(4.5 * Math.sqrt((REF.alarms[i] * (1 - REF.alarms[i])) / 1000));
    }
    const power = runAction(sb, makeEnv(DEFAULT, BASE));
    expect(power.worlds!.alarms / 1000).toBeGreaterThan(0.5);
  });

  it('pułapka 1: tempo po zrówna się z tempem przed przy 50 godzinach', () => {
    const d = trap('8.B13-t1').demo!;
    const read = (h: number, tapes = false): Record<string, string> => {
      const env = makeEnv(DEFAULT, { tasmy: tapes, hPo: h });
      return Object.fromEntries(d.readouts!(d.init(env), env).map((r) => [r.label, r.text]));
    };
    expect(read(20)['wartość p']).toBe('0,008');
    expect(read(20)['kierunek zmiany tempa']).toBe('tempo wzrosło');
    expect(read(50)['kierunek zmiany tempa']).toBe('tempo bez zmiany');
    expect(read(120)['kierunek zmiany tempa']).toBe('tempo spadło');
    expect(read(50)['tempo po zrówna się z tempem przed przy czasie']).toBe('15 × 80 / 24 = 50 h');
    expect(read(20)['iloraz temp (tempo po / tempo przed)']).toBe('2,50');
  });

  it('pułapka 2: akcja światów zgodna z rachunkiem, wskaźnik rozproszenia rośnie ze zmiennością', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t2 = trap('8.B13-t2').demo as Demo<{ worlds: { done: number; alarms: number; disp: number; dispN: number } | null }>;
    const disp: number[] = [];
    CV_VALUES.forEach((cv, i) => {
      const env = makeEnv(DEFAULT, { cv });
      const st = runAction(t2, env);
      const rate = st.worlds!.alarms / st.worlds!.done;
      expect(Math.abs(rate - REF.alarms[i]), `cv ${cv}`).toBeLessThan(4.5 * Math.sqrt((REF.alarms[i] * (1 - REF.alarms[i])) / 1000));
      disp.push(st.worlds!.disp / st.worlds!.dispN);
      expect(t2.readouts!(st, env).find((r) => r.label === 'alarmy dokładnie (z rachunku)')!.text).toBe(`${(REF.alarms[i] * 100).toFixed(1).replace('.', ',')}%`);
    });
    for (let i = 1; i < disp.length; i++) expect(disp[i]).toBeGreaterThan(disp[i - 1]);
  });

  it('wskaźnik rozproszenia nie łapie różnicy temp między okresami (identyczni gracze → średnio ok. 1, bez ostrzeżenia)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    // przeliczenie inną drogą na danych lekcji: oczekiwane z tempa własnego okresu, dzielnik (liczba graczy − 2)
    const before = [1, 2, 0, 1, 3, 1, 0, 2, 1, 1, 2, 0, 1, 1, 3, 0, 2, 1, 2, 0];
    const after = [2, 1, 0, 3, 1, 2, 1, 2, 0, 3];
    const chi = (xs: number[]): number => { const e = xs.reduce((a, b) => a + b, 0) / xs.length; return xs.reduce((s, y) => s + (y - e) ** 2 / e, 0); };
    expect(dispersion(before, 4, after, 2)).toBeCloseTo((chi(before) + chi(after)) / 28, 12);
    expect(dispersion([0, 0, 0], 4, [1, 2, 0], 2)).toBeCloseTo(chi([1, 2, 0]) / 2, 12);   // okres bez błędów pominięty
    expect(Number.isNaN(dispersion([0, 0], 4, [0, 0], 2))).toBe(true);
    const sb = lesson.sandbox as Demo<{ worlds: { done: number; alarms: number; disp: number; dispN: number } | null }>;
    for (const rPo of [0.75, 2]) {
      const env = makeEnv(DEFAULT, { ...BASE, rPo, cv: 0 });
      const st = runAction(sb, env);
      const m = st.worlds!.disp / st.worlds!.dispN;
      expect(Math.abs(m - 1), `tempo po ${rPo}`).toBeLessThan(0.08);
      const own = sb.readouts!(sb.init(env), env).find((r) => r.label.startsWith('wskaźnik rozproszenia'))!;
      if ((own.value ?? 0) <= 1.5) expect(own.text).not.toContain('skupiają');
    }
  });

  it('piaskownica: wstęp z odmianą, iloraz przy 0 błędów przed nieokreślony', () => {
    expect(lesson.sandbox.intro).toContain('24 błędy w 80 godzinach gry przed i 15 w 20 godzinach po.');
    let found = false;
    for (let seed = 1; seed <= 40 && !found; seed++) {
      const env = makeEnv(seed, { ...BASE, hPrzed: 1, rPrzed: 0.05 });
      const st = lesson.sandbox.init(env) as { k1: number; k2: number };
      if (st.k1 !== 0 || st.k2 === 0) continue;
      found = true;
      const text = lesson.sandbox.readouts!(st, env).find((r) => r.label.startsWith('iloraz temp'))!.text;
      expect(text.startsWith('nieokreślony (0 błędów przed) (przedział 95%: 0,00 … bez górnej granicy)') || text.startsWith('nieokreślony (0 błędów przed) (przedział 95%:'), text).toBe(true);
      expect(text).toMatch(/… bez górnej granicy\)$/);
    }
    expect(found).toBe(true);
  });

  it('pułapka 2: wyliczenie odsetków alarmów gramatyczne', () => {
    expect(trap('8.B13-t2').body).toContain('przy zmienności tempa między graczami 0 test alarmuje w 3,9% światów, przy 0,71 — w 7,5%, przy 1 — w 11,0%, a przy 1,41 — w 17,4%.');
  });
});

describe('8.B13: sceny', () => {
  it('układ: nic pod nakładką', () => {
    expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, {}))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const base = { hPrzed: 80, hPo: 20, rPrzed: 0.3, rPo: 0.75, nPrzed: 20, nPo: 10, cv: 0 };
    const cases = [{}, { hPrzed: 1, hPo: 1, rPrzed: 0.05, rPo: 0.05 }, { hPrzed: 500, hPo: 500, rPrzed: 2, rPo: 2 }, { hPrzed: 500, hPo: 1, rPo: 2 }, { hPrzed: 1, hPo: 500, nPrzed: 2, nPo: 50, cv: 1.5 }, { nPrzed: 50, nPo: 50, cv: 1.5 }];
    for (const params of cases) {
      const env = makeEnv(DEFAULT, { ...base, ...params });
      const st = runAction(sb, env);
      expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
      expect(sb.view(sb.init(env), env).actors.length).toBeGreaterThan(0);
      for (const r of sb.readouts!(st, env)) expect(r.text, `${JSON.stringify(params)} ${r.label}`).not.toMatch(/NaN|undefined/);
    }
    for (const seed of [1, 2, 3, 4, 5]) {
      const env = makeEnv(seed, { ...base, hPrzed: 1, hPo: 1, rPrzed: 0.05, rPo: 0.05 });
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `zero błędów ${seed}`)).toEqual([]);
    }
    for (const t of lesson.traps) {
      const demo = t.demo!;
      const toggles = demo.params.find((p) => p.kind === 'toggle');
      const slider = demo.params.find((p) => p.kind === 'slider')!;
      const values = slider.values ?? [slider.min!, slider.default as number, slider.max!];
      for (const v of values)
        for (const on of toggles ? [false, true] : [false]) {
          const env = makeEnv(DEFAULT, { ...(toggles ? { [toggles.id]: on } : {}), [slider.id]: v });
          const st = demo.actions ? runAction(demo, env) : demo.init(env);
          expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}/${on}`)).toEqual([]);
        }
    }
    const z3 = task<ManipulationTask>('8.B13-z3');
    for (const v of CV_VALUES) {
      const env = makeEnv(DEFAULT, { cv: v });
      expect(labelProblems(z3.demo.view(z3.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3/${v}`)).toEqual([]);
    }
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

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(findTerm('iloraz temp')?.lessons).toContain('8.B13');
    expect(findTerm('test ilorazu temp poissona')?.lessons).toContain('8.B13');
  });
});

describe('8.B13: drobiazgi', () => {
  it('kusząca myśl w „…”, podpis wyniku symulacji bez „,00”, ściąga bez C# i bez tasowań', () => {
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const obs = views.flatMap((v) => v.actors.flatMap((a) => (a.kind === 'labels' && a.id === 'sim-labels' ? a.items.filter((it) => it.key === 'obs').map((it) => it.text) : [])));
    expect(obs.length).toBeGreaterThan(0);
    for (const t of obs) expect(t).toBe('15');
    const row = lesson.sheet.words.find((w) => w.name === 'odpowiednik symulacyjny')!;
    expect(row.formula).toContain('liczba rozsypań');
    expect(row.formula).not.toContain('tasowań');
    expect(JSON.stringify(lesson.sheet)).not.toMatch(/csharp|C#/i);
    expect(lesson.sheet.python.map((p) => p.note ?? '').join(' ')).toContain('0,0078');
  });

  it('zdanie o spadku w raporcie nie wprowadza w błąd: spadek o 37,5% dotyczy liczb, nie temp', () => {
    const t1 = richToPlain(trap('8.B13-t1').body);
    expect(t1).toContain('tempo wzrosło 2,5 raza');
    expect(t1).toContain('15 × 80 / 24 = 50 godzin gry');
  });
});
