/**
 * Lekcja 8.A2 „Test t dla jednej próby” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.A2.md, przeliczone: stats.ttest_1samp(x, 12.5), stats.t, stats.chi2).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, TableOverlay } from '../../src/engine/types';
import lesson from '../../src/lessons/8.A2/lesson';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = { t: 2.0, p: 0.08051623795726323, lo: 12.346997932397915, hi: 14.653002067602081, crit: 2.306004135204166, d: 0.6666666666666654, zP: 0.04550026389635839 };
const ANSWERS = { '8.A2-p-ogony': 8.6 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

describe('8.A2: liczby kroków', () => {
  it('wynik testu = scipy, przeliczony pętlą z danych, niezależny od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const xs = states[0].data.xs;
      let s = 0;
      for (const v of xs) s += v;
      const m = s / xs.length;
      let ss = 0;
      for (const v of xs) ss += (v - m) ** 2;
      const t = (m - 12.5) / Math.sqrt(ss / (xs.length - 1) / xs.length);
      const r = states[0].result;
      expect(r.statistic).toBeCloseTo(t, 9);
      expect(r.statistic).toBeCloseTo(REF.t, 9);
      expect(r.df).toBe(8);
      expect(r.pValue).toBeCloseTo(REF.p, 9);
      expect(r.ci!.lower).toBeCloseTo(REF.lo, 7);
      expect(r.ci!.upper).toBeCloseTo(REF.hi, 7);
      expect(r.effects[0].value).toBeCloseTo(REF.d, 7);
    }
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5, suwak na skrajach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      for (const n of [3, 9, 62, 100]) {
        const { env, states } = runSteps(lesson, seed, { n }, ANSWERS);
        lesson.steps.forEach((step, k) => {
          const s = states[k + 1];
          found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, n ${n}, ${step.id}: co robimy`);
          for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
        });
      }
    }
    for (const t of lesson.tasks) for (const line of [...('solution' in t ? (t.solution as string[]) : []), ...t.hints]) found += expectArithmetic(richToPlain(line), `zadanie ${t.id}`);
    expect(found).toBeGreaterThan(40);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('dane')).toContain('18,00 / 8 = 2,25');
    expect(text('dane')).toContain('to 1,50 ms');
    expect(text('miara')).toContain('t = 1,0 / 0,500 = 2,00.');
    expect(text('swiaty')).toContain('(wzór: 8,57%)');
    expect(text('swiaty')).toContain('9 − 1 = 8.');
    expect(text('p')).toContain(': 0,081.');
    expect(text('p')).toContain('to 2,306, nie 1,96');
    expect(text('p')).toContain('p = 0,046.');
    expect(text('efekt')).toContain('od 12,35 do 14,65 ms');
    expect(text('efekt')).toContain('1,0 / 1,50 = 0,67.');
    expect(text('odpowiedz')).toContain('p = 0,081.');
    const n5 = (n: number): string => {
      const r = runSteps(lesson, 1, { n }, ANSWERS);
      return richToPlain(resolveText(lesson.steps[idx('liczba-sesji')].what, r.states[idx('liczba-sesji') + 1], r.env));
    };
    expect(n5(9)).toContain('p = 0,081, granica 5% to 2,306');
    expect(n5(5)).toContain('p = 0,116,');
    expect(n5(62)).toContain('p = 0,050,');
    expect(n5(9)).toContain('0,116; 0,081; 0,064; 0,055 i 0,048');
  });

  it('karta testu wypełnia się krok po kroku; świat bez efektu od kroku „swiaty”', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const rows = (k: number): string[] => (views[k].overlays![0] as TableOverlay).rows.map((r) => r.cells[0].text);
    const filled = views.map((_, k) => rows(k).filter((t) => t !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    for (const v of views) for (const r of (v.overlays![0] as TableOverlay).rows) expect(r.cells[0].text.length).toBeLessThanOrEqual(20);
    expect(rows(idx('p') + 1)[4]).toBe('p = 0,081 (z: 0,046)');
    const sw = idx('swiaty') + 1;
    expect(views[sw - 1].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[sw].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('światy bez efektu: |t| > 1,96 w ok. 8,6% (wzór 8,57%), p symulacji bliskie 0,081; bootstrap węższy niż przedział t', () => {
    for (const seed of [1, 2, 3]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(10_000);
      let past = 0;
      for (const v of sim.values) if (Math.abs(v) > 1.959963984540054) past++;
      // błąd standardowy odsetka przy 10 000 światów: ok. 0,28 punktu procentowego — próg 4 błędy
      expect(Math.abs(past / 10_000 - 0.08566)).toBeLessThan(0.0112);
      expect(Math.abs(sim.pValue - REF.p)).toBeLessThan(0.011);
      const iv = sim.interval!;
      expect(iv.lower).toBeGreaterThan(12.45);
      expect(iv.lower).toBeLessThan(12.8);
      expect(iv.upper).toBeGreaterThan(14.2);
      expect(iv.upper).toBeLessThan(14.55);
      expect(iv.upper - iv.lower).toBeLessThan(REF.hi - REF.lo);
      // offline (numpy): 12,61 … 14,44 — dolny koniec NAD normą 12,5 (specyfikacja mówiła „też obejmuje”); tekst kroku ma oba warianty
      const k = idx('bootstrap');
      const { env } = runSteps(lesson, seed, {}, ANSWERS);
      const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
      expect(text).toContain(iv.lower <= 12.5 ? 'mimo to obejmuje 12,5' : 'nie obejmuje 12,5');
    }
  });
});

describe('8.A2: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji, suwak na skrajach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [1, 2]) for (const n of [3, 9, 100]) expect(cardLayoutProblems(lesson, makeEnv(seed, { n })), `ziarno ${seed}, n ${n}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, pułapki i scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const n of [3, 9, 100]) runSteps(lesson, 1, { n }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `n=${n}/${i}`)).toEqual([]));
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      for (const p of demo.params) {
        const values = p.kind === 'toggle' ? [false, true] : (p.values ?? [p.default]);
        for (const v of values) {
          const env = makeEnv(1, { ...defaultParams(demo.params), [p.id]: v });
          expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${p.id}=${String(v)}`)).toEqual([]);
        }
      }
    }
    for (const t of lesson.tasks) {
      const demo = (t as { demo?: { params: unknown[]; init: (e: unknown) => unknown; view: (s: unknown, e: unknown) => never } }).demo;
      if (!demo) continue;
      const env = makeEnv(1, {});
      expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
    }
    for (const [ref, share] of [[10, 0], [15, 0.2], [12.5, 0]] as const) {
      const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), ref, share });
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ref ${ref}`)).toEqual([]);
    }
  });
});

describe('8.A2: zadania', () => {
  it('zadanie 1: t = 2,06, pomyłki 0,92 / 2,30 / 4,61', () => {
    const t = task<NumericTask>('8.A2-z1');
    expect(t.answer).toBeCloseTo(2.060488785479726, 9);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([0.92, 2.3, 4.61]);
    expect(gradeTask(t, '2,06').correct).toBe(true);
    expect(gradeTask(t, '2,30').correct).toBe(false);
  });

  it('zadanie 2: od ok. 60 sesji (62 sesje, p = 0,04996; 61 sesji: 0,05003); „ok. 30” daleko', () => {
    const t = task<PredictTask>('8.A2-z2');
    const env = makeEnv(1, {});
    const state = t.demo!.init(env);
    const ok = t.reveal('ok60', state, env);
    expect(ok.truthText).toContain('62 sesje: p = 0,04996');
    expect(ok.comment).toContain('przy 61 sesjach p wynosi jeszcze 0,05003, a przy 62 sesjach spada do 0,04996.');
    expect(ok.comment).not.toContain('suwak');
    expect(t.explanation).toContain('przy 62 sesjach (61 stopni swobody: p = 0,04996; przy 61 sesjach jeszcze 0,05003)');
    expect(gradePredict(t, 'ok30', state, env).correct).toBe(false);
  });

  it('krok 3 objaśnia p z symulacji, krok bootstrap ma wzory percentylowe', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const k3 = idx('swiaty');
    const sim = states[k3 + 1].sim!;
    const text = richToPlain(resolveText(lesson.steps[k3].what, states[k3 + 1], env));
    expect(text).toMatch(/Światów z \|t\| co najmniej 2,00 było [\d\s  ]+: wartość p z symulacji = \([\d\s  ]+ \+ 1\) \/ \(10[\s  ]000 \+ 1\) = 0,0\d\d — prawie tyle/);
    expect(Math.abs(sim.pValue - REF.p)).toBeLessThan(0.01);
    const kb = idx('bootstrap');
    const lines = lesson.steps[kb].formulas!(states[kb + 1], env).map((f) => `${(f.expr[0] as { label: string }).label}: ${numbersLine(f)}`);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^średnia na miejscu 2,5% wśród 10[\s  ]000 uporządkowanych średnich/);
    expect(lines[1]).toMatch(/^średnia na miejscu 97,5% wśród 10[\s  ]000 uporządkowanych średnich/);
    const d1 = richToPlain(resolveText(lesson.steps[idx('dane')].what, states[idx('dane') + 1], env));
    expect(d1).toContain('rozkład zerowy to rozkład miary testowej w świecie bez efektu');
  });

  it('zadanie 3: błędne zdania s2 i s3', () => {
    const t = task<FindErrorTask>('8.A2-z3');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
    expect(richToPlain(t.segments[1].why)).toContain('2,571');
  });

  it('zadanie 4: odsetki ze wzoru, odpowiedź 20 próbek', () => {
    const t = task<ManipulationTask>('8.A2-z4');
    const expected = [0.05, 0.0644, 0.1087, 0.1772, 0.2837, 0.4601, 0.5896, 0.782];
    [1, 2, 5, 10, 20, 50, 100, 400].forEach((v, i) => {
      const env = makeEnv(1, { probki: v });
      const st = t.demo.init(env);
      expect(t.demo.readouts!(st, env)[0].value!).toBeCloseTo(expected[i], 3);
      expect(gradeManipulation(t, st, env).ok, `${v}`).toBe(v === 20);
    });
  });
});

describe('8.A2: słownik i predykcja kroku', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });

  it('predykcja kroku 3: 5% zawsze „daleko”, 8,6% trafione', () => {
    const p = lesson.steps[idx('swiaty')].predict!;
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    expect(p.reveal(5, states[idx('swiaty') + 1], env).verdict).toBe('daleko');
    expect(p.reveal(8.6, states[idx('swiaty') + 1], env).verdict).toBe('trafione');
  });
});
