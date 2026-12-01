/**
 * Lekcja 8.A8 „Test chi-kwadrat dla wariancji” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.A8.md, przeliczone: stats.chi2.sf / ppf).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { cardLayoutProblems } from '../../src/engine/testCard';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson, { PREDICT_WORLD, predictVerdict, toggleRates } from '../../src/lessons/8.A8/lesson';
import { OFFLINE_MIX, OFFLINE_SHARES, SESSIONS, TASK_SHARES, TOGGLE_N, TOGGLE_SHARE, TOGGLE_WORLDS, alarmRates } from '../../src/lessons/8.A8/model';
import { Rng } from '../../src/stats/rng';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { stat: 19.36, df: 9, pTwo: 0.04460012393621965, pUpper: 0.022300061968109824, lo: 2.7003895, hi: 19.0227678, sdLo: 1.51323745, sdHi: 4.0163424 };
const ANSWERS = { [PREDICT_WORLD]: 2.2 };
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.A8: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 7, 12345]) {
      const r = runSteps(lesson, seed, {}, ANSWERS).states[0].result;
      expect(r.statistic).toBeCloseTo(REF.stat, 9);
      expect(r.df).toBe(REF.df);
      expect(r.pValue).toBeCloseTo(REF.pTwo, 9);
      expect(Math.sqrt(r.ci!.lower)).toBeCloseTo(REF.sdLo, 6);
      expect(Math.sqrt(r.ci!.upper)).toBeCloseTo(REF.sdHi, 6);
    }
  });

  it('przeliczenie inną drogą: suma kwadratów z surowych sesji', () => {
    let total = 0;
    for (const v of SESSIONS) total += v;
    const m = total / SESSIONS.length;
    let ss = 0;
    for (const v of SESSIONS) ss += (v - m) * (v - m);
    expect(ss).toBeCloseTo(43.56, 9);
    expect(runSteps(lesson, 1, {}, ANSWERS).states[0].result.statistic).toBeCloseTo(ss / (1.5 * 1.5), 9);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5, przełącznik wyłączony i włączony)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      for (const przyciecia of [false, true]) {
        const { env, states } = runSteps(lesson, seed, { przyciecia }, ANSWERS);
        lesson.steps.forEach((step, k) => {
          const s = states[k + 1];
          found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
          for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
        });
      }
    }
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string, field: 'what' | 'why' = 'what'): string => {
      const k = idx(id);
      return richToPlain(resolveText(lesson.steps[k][field], states[k + 1], env));
    };
    expect(text('dane')).toContain('średnia 12,5 ms');
    expect(text('dane')).toContain('Odchylenie z próby wynosi 2,2 ms, norma 1,5 ms');
    expect(text('miara')).toContain('= 9 × 4,84 = 43,56 ms²');
    expect(text('miara')).toContain('43,56 / 2,25 = 19,36.');
    expect(text('swiat')).toContain('od 2,70 do 19,02');
    expect(text('swiat')).toContain('o 9 stopniach swobody');
    expect(text('swiat')).toContain('to 0,0223, czyli 2,2% zestawów');
    expect(text('efekt')).toContain('2 × 0,0223 = 0,0446');
    expect(text('efekt')).toContain('(43,56 / 19,02) = 1,51');
    expect(text('efekt')).toContain('(43,56 / 2,70) = 4,02 ms');
    expect(text('odpowiedz')).toContain('p = 0,045');
    expect(text('odpowiedz')).toContain('1,51 … 4,02 ms');
  });

  it('karta testu wypełnia się krok po kroku; rozkład od kroku „swiat”, histogram od kroku „symulacja”', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const filled = views.map((v) => (v.overlays![0] as TableOverlay).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    const sw = idx('swiat') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
    const rows = (views[views.length - 1].overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    for (const t of rows) expect(String(t).length).toBeLessThanOrEqual(20);
  });
});

describe('8.A8: predykcja przed krokiem „Świat bez efektu”', () => {
  const p = (): PredictTask => lesson.steps[idx('swiat')].predict as PredictTask;

  it('prawda 2,2%; nazwana pomyłka (poniżej 0,5%) zawsze „daleko”; trafienie i skrajności', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('swiat')];
      expect(p().reveal(2.2, s, env).truthText).toBe('2,2%');
      expect(p().reveal(2.2, s, env).verdict).toBe('trafione');
      for (const wrong of [0, 0.1, 0.3, 0.49]) expect(p().reveal(wrong, s, env).verdict, `odpowiedź ${wrong}`).toBe('daleko');
      expect(p().reveal(20, s, env).verdict).toBe('daleko');
    }
    expect(predictVerdict(0.5, 2.23)).toBe('blisko');
    expect(predictVerdict(4, 2.23)).toBe('blisko');
    expect(predictVerdict(5, 2.23)).toBe('daleko');
  });
});

describe('8.A8: symulacja i przełącznik', () => {
  it('odpowiednik symulacyjny: p blisko wzoru, prawy ogon blisko 2,2% (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(10_000);
      expect(Math.abs(sim.pValue - REF.pTwo), `ziarno ${seed}`).toBeLessThan(0.009);
      let right = 0;
      for (const v of sim.values) if (v >= REF.stat) right++;
      expect(Math.abs(right / sim.values.length - REF.pUpper), `ziarno ${seed}`).toBeLessThan(0.006);
    }
  });

  it('przełącznik: z przycięciami alarmów wyraźnie więcej niż bez, liczby blisko offline (ziarna 1–20)', () => {
    const offPlain = OFFLINE_MIX[TOGGLE_N][OFFLINE_SHARES.indexOf(0)];
    const offStutter = OFFLINE_MIX[TOGGLE_N][OFFLINE_SHARES.indexOf(TOGGLE_SHARE)];
    for (let seed = 1; seed <= 20; seed++) {
      const r = toggleRates(makeEnv(seed, {}));
      expect(r.stutter - r.plain, `ziarno ${seed}`).toBeGreaterThan(0.02);
      expect(Math.abs(r.plain - offPlain), `ziarno ${seed}`).toBeLessThan(5 * Math.sqrt((offPlain * (1 - offPlain)) / TOGGLE_WORLDS));
      expect(Math.abs(r.stutter - offStutter), `ziarno ${seed}`).toBeLessThan(5 * Math.sqrt((offStutter * (1 - offStutter)) / TOGGLE_WORLDS));
    }
  });

  it('krótka symulacja zgadza się z tabelą offline (30 sesji, wszystkie udziały)', () => {
    const rates = alarmRates(30, OFFLINE_SHARES, 20_000, new Rng(99, 1));
    OFFLINE_SHARES.forEach((_, k) => expect(Math.abs(rates[k] - OFFLINE_MIX[30][k])).toBeLessThan(0.012));
  });

  it('krok „Założenia”: scena pokazuje słupek zgodny z przełącznikiem', () => {
    for (const przyciecia of [false, true]) {
      const { env, views } = runSteps(lesson, 3, { przyciecia }, ANSWERS);
      const r = toggleRates(env);
      const bar = views[idx('zalozenia') + 1].actors.find((a) => a.id === 'alarmy');
      expect(bar).toBeDefined();
      const item = (bar as { items: Array<{ size: [number, number, number]; color: string }> }).items[0];
      expect(item.color).toBe(przyciecia ? 'orange' : 'blue');
      const shown = (item.size[0] / (item.size[0] / (przyciecia ? r.stutter : r.plain)));
      expect(shown).toBeCloseTo(przyciecia ? r.stutter : r.plain, 9);
      expect(item.size[0]).toBeGreaterThan(0.1);
    }
  });
});

describe('8.A8: układ i podpisy', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
    expect(cardLayoutProblems(lesson, makeEnv(1, { przyciecia: true }))).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica i pułapka na skrajach', () => {
    for (const seed of [1, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const n of [5, 200]) for (const share of [0, 10]) {
      const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), n, share });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica n=${n} share=${share}`)).toEqual([]);
    }
    const demo = lesson.traps[0].demo!;
    for (const n of [10, 100]) for (const ksztalt of ['przyciecia', 'ogon-t']) {
      const env = makeEnv(1, { ...defaultParams(demo.params), n, ksztalt });
      expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka n=${n} ${ksztalt}`)).toEqual([]);
    }
  });
});

describe('8.A8: zadania', () => {
  it('zadanie 1: miara 4,22, pomyłki 6,33 / 1,06 / 5,28, wpis zaokrąglony przyjęty', () => {
    const t = task<NumericTask>('8.A8-z1');
    expect(t.answer).toBeCloseTo(9.5 / 2.25, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([6.33, 1.06, 5.28]);
    expect(gradeTask(t, '4,22').correct).toBe(true);
    expect(gradeTask(t, '4,2222').correct).toBe(true);
    for (const wrong of ['6,33', '1,06', '5,28', '9,5']) expect(gradeTask(t, wrong).correct, wrong).toBe(false);
  });

  it('zadanie 2: błędne są zdania drugie i trzecie; poprawka 19,6', () => {
    const t = task<FindErrorTask>('8.A8-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
    expect(richToPlain(t.segments[1].text)).toContain('= 14,7');
    expect(richToPlain(t.segments[1].why)).toContain('= 19,6');
  });

  it('zadanie 3: odpowiedź 2% na 20 ziarnach, status zgodny z ustawieniem', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.A8-z3');
    for (let seed = 1; seed <= 20; seed++) {
      const verdicts = TASK_SHARES.map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), udzial: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false, false]);
    }
    const env = makeEnv(1, { udzial: 5 });
    expect(gradeManipulation(t, t.demo.init(env), env).status).toContain('mniejsze ustawienie');
  });
});

describe('8.A8: słownik', () => {
  it('odnośniki [[…]] w tekstach lekcji trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(tr.body, tr.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});

describe('8.A8: poprawki po kontroli', () => {
  it('wzór sumy kwadratów z nawiasem; „odchyleniu tej sesji od średniej”; „w tym losowaniu”; bez „offline”', () => {
    const { states, env } = runSteps(lesson, lesson.defaultSeed!);
    const k = lesson.steps.findIndex((s) => s.id === 'miara');
    const f = lesson.steps[k].formulas!(states[k + 1], env).find((x) => x.result.label === 'suma kwadratów odchyleń')!;
    expect(f.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ')).toBe('(liczba sesji − 1) × wariancja z próby');
    const what = (id: string): string => { const i = lesson.steps.findIndex((s) => s.id === id); return richToPlain(resolveText(lesson.steps[i].what, states[i + 1], env)); };
    expect(what('miara')).toContain('o boku równym odchyleniu tej sesji od średniej');
    expect(what('zalozenia')).toMatch(/^.*W tym losowaniu \(1\s000 światów po 30 sesji\) test alarmuje w/);
    expect(what('zalozenia')).toContain('(rachunek na milionie światów:');
    const all = [...lesson.steps.flatMap((s, i) => [resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)]), ...lesson.tasks.map((t) => t.explanation)];
    for (const t of all) expect(t).not.toContain('offline');
  });
  it('pułapka 1 w „…”, ściąga bez tasowań', () => {
    expect(lesson.traps[0].claim).toMatch(/^„.*”$/);
    expect(lesson.sheet.words.find((w) => w.name === 'odpowiednik symulacyjny')!.formula).toContain('(liczba wylosowanych światów + 1)');
  });
  it('piaskownica: „obiecane 5%” tylko, gdy prawdziwe odchylenie = norma', () => {
    const sb = lesson.sandbox;
    for (const [sd, norm, promise] of [[2.2, 1.5, false], [1.5, 1.5, true]] as const) {
      const env = makeEnv(lesson.defaultSeed!, { ...defaultParams(sb.params), sd, norm });
      const st = { ...(sb.init(env) as object), worlds: { done: 1000, alarms: 474 } };
      const labels = sb.view(st, env).actors.flatMap((a) => (a.kind === 'labels' ? a.items : []));
      const lim = labels.find((it) => it.text.startsWith('obiecane'))!;
      expect(lim.opacity ?? 1, `sd=${sd}`).toBe(promise ? 1 : 0);
      const txt = labels.find((it) => it.text.includes('światów: alarmy'))!.text;
      expect(txt.includes('trafne wykrycia')).toBe(!promise);
      const ro = sb.readouts!(st, env).map((r) => `${r.label}: ${r.text}`).join(' | ');
      expect(ro.includes('alarm = trafne wykrycie')).toBe(!promise);
    }
  });
});
