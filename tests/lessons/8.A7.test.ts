/**
 * Lekcja 8.A7 „Test tempa Poissona” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (stats.poisson, stats.chi2, stats.nbinom; przeliczone dla docs/specs/8.A7.md).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { ChoiceTask, Demo, Env, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, TableOverlay, Task } from '../../src/engine/types';
import lesson, { PREDICT_TAIL, tailVerdict } from '../../src/lessons/8.A7/lesson';
import { CV_VALUES, alarmChance, dispersion, pValueOf, rejectRegion, regionRuns, splitErrors } from '../../src/lessons/8.A7/model';
import { poissonRateTest } from '../../src/stats/htest';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = {
  p2: 0.028880160064093628, p1: 0.02127976938302662, bar20: 0.00968203216821916, ciLo: 0.3054129896350986, ciHi: 0.7722094475668649,
  alarms: [0.041620798799955, 0.0493266059402399, 0.07333873272573566, 0.1134854242785718, 0.1657696494655287, 0.2837483929959592],
  p60: 0.6357367595132679, z1One: 0.041466325472903715, z1Two: 0.06269281177581261, p80: 0.4748968914515239, e18Two: 0.006553669292048447,
};
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_TAIL]: 2.1 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;

function runAction<D>(demo: Demo<D>, env: Env, id = 'swiaty'): D {
  const gen = demo.actions!.find((a) => a.id === id)!.run(demo.init(env), env);
  let st = gen.next();
  while (!st.done) st = gen.next();
  return st.value;
}

describe('8.A7: liczby kroków', () => {
  it('wynik testu = scipy (rachunek ze słupków i chi-kwadrat), nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const r = runSteps(lesson, seed, {}, ANSWERS).states[0].result;
      expect(r.statistic).toBe(20);
      expect(r.pValue).toBeCloseTo(REF.p2, 12);
      expect(r.ci!.lower).toBeCloseTo(REF.ciLo, 9);
      expect(r.ci!.upper).toBeCloseTo(REF.ciHi, 9);
    }
    expect(pValueOf(20, 12, 'greater')).toBeCloseTo(REF.p1, 12);
  });

  it('szybka tabela obszaru odrzucenia = poissonRateTest, rzeczywisty poziom i odsetki dla zróżnicowania = scipy', () => {
    for (const mu of [0.25, 3, 9, 12, 24, 60]) {
      const reg = rejectRegion(mu, 'two');
      for (let x = 0; x < Math.min(reg.length, 150); x++) expect(reg[x], `mu=${mu}, x=${x}`).toBe(poissonRateTest(x, 1, mu, 'two-sided').pValue <= 0.05);
    }
    expect(regionRuns(rejectRegion(12, 'two'))).toEqual([[0, 5], [20, null]]);
    CV_VALUES.forEach((cv, i) => expect(alarmChance(12, 12, 'two', 10, cv)).toBeCloseTo(REF.alarms[i], 9));
    expect(alarmChance(12, 0, 'two')).toBe(1);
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
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('20 / 40 = 0,5 na godzinę');
    expect(text('dane')).toContain('0,3 × 40 = 12 błędów');
    expect(text('miara')).toContain('0,0161 × 12 / 20 = 0,0097');
    expect(text('miara')).toContain('ma 22 cyfry');
    expect(text('p')).toContain('0,0097 + 0,0055 + 0,0061 = 0,0213');
    expect(text('p')).toContain('0–4');
    expect(text('p')).toContain('słupek 5 (0,0127) jest już wyższy');
    expect(text('p')).toContain('0,0076 + 0,0213 = 0,0289, czyli ok. 0,029');
    expect(text('p')).toContain('2 × 0,0213 = 0,0426');
    expect(text('efekt')).toContain('0,305 … 0,772 na godzinę — nie obejmuje normy 0,3, zgodnie z p < 0,05');
    expect(text('efekt')).toContain('0,5 / 0,3 = 1,67');
    expect(text('efekt')).toContain('0,305 / 0,3 = 1,02');
    expect(text('efekt')).toContain('0,772 / 0,3 = 2,57');
    expect(richToPlain(resolveText(lesson.steps[idx('efekt')].why, states[idx('efekt') + 1], env))).toContain('do wzrostu o 2%, jak i o 157%');
    expect(text('symulacja')).toContain('8 / 3,46 = 2,31');
    expect(text('symulacja')).toContain('(rachunek: 2,13%)');
    expect(text('symulacja')).toContain('zamiast 0,029');
    expect(text('odpowiedz')).toContain('wartość p dwustronna = 0,029, jednostronna = 0,021');
    expect(text('odpowiedz')).toContain('wynosi 0,67');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('0,3 błędu klienta na godzinę gry');
    expect(q).toContain('10 graczy po 4 godziny');
    expect(q).toContain('40 godzin gry');
    expect(q).toContain('20 błędów');
    expect(q).toContain('spodziewalibyśmy się 12');
    expect(lesson.title).toBe('20 błędów w 40 godzin gry — więcej niż zwykle?');
  });

  it('karta wypełnia się krok po kroku; świat bez efektu z szablonu od kroku „Wartość p”', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    for (const v of views) for (const r of (v.overlays![0] as TableOverlay).rows) expect(r.cells[0].text.length).toBeLessThanOrEqual(20);
    const last = (views[views.length - 1].overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    expect(last[1]).toBe('40 h gry, 20 błędów');
    expect(last[4]).toBe('p = 0,029');
    expect(last[6]).toBe('0,5/h; 0,305 … 0,772');
    const lit = (v: SceneSpec): number[] => {
      const bars = v.actors.find((a) => a.id === 'null-bars') as { items: Array<{ color: string }> } | undefined;
      return bars ? bars.items.flatMap((b, i) => (b.color === 'accent' ? [i] : [])) : [];
    };
    expect(lit(views[idx('swiat') + 1])).toEqual([]);
    expect(lit(views[idx('miara') + 1])).toEqual([20]);
    expect(lit(views[idx('p') + 1])).toEqual([0, 1, 2, 3, 4, ...Array.from({ length: 11 }, (_, i) => 20 + i)]);
  });

  it('taśmy kroku 2 i symulacja: blisko rachunku (ziarna 1–6)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const tapes = states[idx('swiat') + 1].extra!.tapes;
      expect(tapes.length).toBe(1000);
      for (const t of tapes) {
        expect(t.every((h, i) => h >= 0 && h <= 40 && (i === 0 || h >= t[i - 1]))).toBe(true);
      }
      const mean = tapes.reduce((a, t) => a + t.length, 0) / tapes.length;
      expect(Math.abs(mean - 12)).toBeLessThan(4 * Math.sqrt(12 / 1000));
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(100_000);
      let up = 0;
      let two = 0;
      for (const v of sim.values) {
        if (v >= 20) up++;
        if (v <= 4 || v >= 20) two++;
      }
      expect(sim.extreme).toBe(two);
      expect(Math.abs(up / 1e5 - REF.p1)).toBeLessThan(4 * Math.sqrt((REF.p1 * (1 - REF.p1)) / 1e5));
      expect(Math.abs(sim.pValue - REF.p2)).toBeLessThan(4 * Math.sqrt((REF.p2 * (1 - REF.p2)) / 1e5));
    }
  });

  it('predykcja przed krokiem 2: nazwana pomyłka (10%) zawsze „daleko”, przebieg domyślny', () => {
    const p = lesson.steps[idx('swiat')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    for (const g of [5, 8, 10, 15, 20]) expect(p.reveal(g, states[idx('swiat') + 1], env).verdict).toBe('daleko');
    expect(tailVerdict(2.1)).toBe('trafione');
    expect(tailVerdict(3)).toBe('blisko');
    expect(tailVerdict(0)).toBe('daleko');
    // przebieg domyślny: na ziarnie domyślnym animacja ma ponad jedną taśmę z 20 i więcej błędami (wynik zależy od ziarna, nie od dat)
    const tapes = states[idx('swiat') + 1].extra!.tapes;
    expect(tapes.filter((t) => t.length >= 20).length).toBeGreaterThan(5);
    expect(tapes.filter((t) => t.length >= 20).length).toBeLessThan(50);
  });
});

describe('8.A7: zadania', () => {
  it('liczbowe: z = 2, pomyłki odrzucone', () => {
    const z1 = task<NumericTask>('8.A7-z1');
    expect(z1.answer).toBeCloseTo(2, 12);
    expect(gradeTask(z1, '2').correct).toBe(true);
    expect(gradeTask(z1, '2,01').correct).toBe(true);
    for (const w of ['0,67', '6', '1,55']) expect(gradeTask(z1, w).correct, w).toBe(false);
    const ex = richToPlain(z1.explanation);
    expect(ex).toContain('jednostronna 0,041');
    expect(ex).toContain('dwustronna 0,063');
    expect(pValueOf(15, 9, 'greater')).toBeCloseTo(REF.z1One, 12);
    expect(pValueOf(15, 9, 'two')).toBeCloseTo(REF.z1Two, 12);
  });

  it('znajdź błąd: zdania 2 i 3 błędne, poprawne zdania są prawdziwe', () => {
    const z2 = task<FindErrorTask>('8.A7-z2');
    expect(z2.segments.map((s) => s.isError)).toEqual([false, true, true, false]);
    expect(z2.samples.correct).toEqual(['s2', 's3']);
    expect(richToPlain(z2.segments[3].why)).toContain('0,007');
    expect(pValueOf(18, 9, 'two')).toBeCloseTo(REF.e18Two, 12);
    expect(richToPlain(z2.segments[3].text)).toContain('0,356 … 0,948');
  });

  it('złam założenie: odpowiedź 0,75 na kilku ziarnach, każde ustawienie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task<ManipulationTask>('8.A7-z3');
    for (const seed of [1, 2, 3, 4, 5, 12345]) {
      for (const v of CV_VALUES) {
        const env = makeEnv(seed, { cv: v });
        expect(gradeManipulation(z3, z3.demo.init(env), env).ok, `ziarno ${seed}, ${v}`).toBe(v === 0.75);
      }
    }
  });

  it('wybór: 20 błędów w 80 h — brak wzrostu', () => {
    const z4 = task<ChoiceTask>('8.A7-z4');
    expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['brak']);
    expect(richToPlain(z4.options[0].text)).toContain('oczekiwane 24');
    expect(richToPlain(z4.options[0].text)).toContain('0,475');
    expect(pValueOf(20, 24, 'two')).toBeCloseTo(REF.p80, 12);
  });
});

describe('8.A7: piaskownica i pułapki', () => {
  it('domyślne ustawienia piaskownicy dają liczby kroków', () => {
    const env = makeEnv(DEFAULT, { czas: 40, bledy: 20, norma: 0.3, prawda: 0.3, gracze: 10, cv: 0, strona: 'two' });
    const out = lesson.sandbox.readouts!(lesson.sandbox.init(env), env);
    const get = (label: string): string => out.find((r) => r.label.startsWith(label))!.text;
    expect(get('wartość p dokładna')).toBe('0,029');
    expect(get('oczekiwane przy normie')).toBe('0,3 × 40 = 12');
    expect(get('wartość p z dzwonu')).toBe('0,021 (z = 2,31)');
    expect(get('tempo')).toBe('0,5 na godzinę');
    expect(get('iloraz do normy')).toBe('1,67 (1,02 … 2,57)');
    expect(get('wskaźnik rozproszenia')).toBe('0,67');
    expect(get('rzeczywista szansa')).toBe('4,2%');
  });

  it('podział błędów między graczy: suma się zgadza, a większe zróżnicowanie podnosi wskaźnik rozproszenia', () => {
    const avg = (cv: number): number => {
      const rng = new Rng(7, 1);
      let s = 0;
      for (let i = 0; i < 300; i++) s += dispersion(splitErrors(60, 10, cv, rng));
      return s / 300;
    };
    expect(splitErrors(37, 10, 0.5, new Rng(1, 1)).reduce((a, b) => a + b, 0)).toBe(37);
    expect(avg(1.5)).toBeGreaterThan(avg(0.75));
    expect(avg(0.75)).toBeGreaterThan(avg(0));
  });

  it('pułapka 1: akcja światów zgodna z rachunkiem', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t1 = trap('8.A7-t1').demo as Demo<{ worlds: { done: number; alarms: number; disp: number; dispN: number } | null }>;
    const disp: number[] = [];
    CV_VALUES.forEach((cv, i) => {
      const st = runAction(t1, makeEnv(DEFAULT, { cv }));
      const rate = st.worlds!.alarms / st.worlds!.done;
      expect(Math.abs(rate - REF.alarms[i]), `cv ${cv}`).toBeLessThan(4 * Math.sqrt((REF.alarms[i] * (1 - REF.alarms[i])) / 1000));
      disp.push(st.worlds!.disp / st.worlds!.dispN);
    });
    for (let i = 1; i < disp.length; i++) expect(disp[i]).toBeGreaterThan(disp[i - 1]);
  });

  it('pułapka 2: czas 60 h daje oczekiwane 18 i p = 0,636', () => {
    const t2 = trap('8.A7-t2').demo!;
    const env0 = makeEnv(DEFAULT, { klient: false });
    const env1 = makeEnv(DEFAULT, { klient: true });
    const r0 = t2.readouts!(t2.init(env0), env0);
    const r1 = t2.readouts!(t2.init(env1), env1);
    expect(r0.find((r) => r.label === 'oczekiwane przy normie')!.text).toBe('12');
    expect(r1.find((r) => r.label === 'oczekiwane przy normie')!.text).toBe('18');
    expect(r0.find((r) => r.label === 'wartość p dwustronna')!.text).toBe('0,029');
    expect(r1.find((r) => r.label === 'wartość p dwustronna')!.text).toBe('0,636');
    expect(pValueOf(20, 18, 'two')).toBeCloseTo(REF.p60, 12);
    expect(r1.find((r) => r.label.startsWith('przedział dokładny'))!.text).toContain('— obejmuje normę');
  });
});

describe('8.A7: sceny', () => {
  it('układ: nic pod nakładką', () => {
    expect(cardLayoutProblems(lesson, makeEnv(DEFAULT, {}))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const base = { czas: 40, bledy: 20, norma: 0.3, prawda: 0.3, gracze: 10, cv: 0, strona: 'two' };
    for (const params of [{}, { czas: 5, bledy: 500 }, { czas: 500, bledy: 0, norma: 2 }, { czas: 500, bledy: 150, norma: 0.3, strona: 'greater' }, { czas: 5, bledy: 0, norma: 0.05 }, { gracze: 50, cv: 1.5, prawda: 2 }]) {
      const env = makeEnv(DEFAULT, { ...base, ...params });
      const st = runAction(sb, env, 'testy');
      expect(labelProblems(sb.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
      expect(sb.view(sb.init(env), env).actors.length).toBeGreaterThan(0);
    }
    for (const t of lesson.traps) {
      const demo = t.demo!;
      const values = demo.params[0].kind === 'toggle' ? [false, true] : demo.params[0].values!;
      for (const v of values) {
        const env = makeEnv(DEFAULT, { [demo.params[0].id]: v });
        const st = demo.actions ? runAction(demo, env) : demo.init(env);
        expect(labelProblems(demo.view(st, env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v}`)).toEqual([]);
      }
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
    expect(findTerm('test tempa poissona')?.lessons).toContain('8.A7');
  });
});

describe('8.A7: poprawki po kontroli', () => {
  const at = (id: string): string => {
    const { states, env } = runSteps(lesson, 1);
    const k = lesson.steps.findIndex((s) => s.id === id);
    return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  };
  it('zdania od wielkiej litery, „obejmuje normę”, dwa powody zaniżenia, szacunek z ilorazem', () => {
    expect(at('dane')).toContain('. Tempo (rate) = błędy');
    expect(at('efekt')).toContain('. Przedział dokładny dla tempa 95%');
    expect(at('symulacja')).toContain('z dwóch powodów: bierze tylko pół słupka wyniku');
    expect(at('symulacja')).toContain('rośnie z 0,0105 do 0,0152) i ma krótszy prawy ogon niż słupki (dokładnie 0,0213)');
    expect(at('odpowiedz')).toContain('0,5 błędu na godzinę (1,67 normy), przedział 0,305 … 0,772.');
    expect(at('p')).toContain('jeśli pytanie „czy tempo wzrosło” zapisano przed testem, wolno liczyć');
    expect(at('p')).toContain('Karta i odpowiedź podają wersję dwustronną');
  });
  it('rozrzut Poissona z podstawieniem √12', () => {
    const { states, env } = runSteps(lesson, 1);
    const k = lesson.steps.findIndex((s) => s.id === 'symulacja');
    const f = lesson.steps[k].formulas!(states[k + 1], env).find((x) => x.result.label === 'rozrzut Poissona')!;
    expect(f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join('')).toBe('√12');
    expect(f.result.text).toBe('3,46');
  });
  it('kusząca myśl w „…”; podpis wyniku symulacji bez „,00”; ściąga bez tasowań', () => {
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    const { views } = runSteps(lesson, 1);
    const obs = views.flatMap((v) => v.actors.flatMap((a) => (a.kind === 'labels' && a.id === 'sim-labels' ? a.items.filter((it) => it.key === 'obs').map((it) => it.text) : [])));
    expect(obs.length).toBeGreaterThan(0);
    for (const t of obs) expect(t).toBe('20');
    const row = lesson.sheet.words.find((w) => w.name === 'odpowiednik symulacyjny')!;
    expect(row.formula).toContain('(liczba wylosowanych taśm + 1)');
  });
});
