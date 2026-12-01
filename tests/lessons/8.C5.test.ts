/**
 * Lekcja 8.C5 „Test McNemara” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (docs/specs/8.C5.md, przeliczone: stats.binomtest, stats.chi2.sf, stats.norm.sf).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { BlockItem, ChoiceTask, Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, TableOverlay, Task } from '../../src/engine/types';
import lesson, { PREDICT_WHO } from '../../src/lessons/8.C5/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const REF = {
  b: 38, c: 18, m: 56, n: 400,
  tail: 0.005227409160946, p: 0.01045481832189218,
  chi: 6.446428571428571, pChi: 0.011117560716106999, chiRaw: 7.142857142857143, pChiRaw: 0.007526315166457882,
  pooled: 0.145, seGroups: 0.02489728900904675, zGroups: -2.0082507770959266, pGroups: 0.04461664965803901,
  se: 0.018540496217739157, delta: -0.05, lo: -0.08633937258676874, hi: -0.013660627413231256,
  ratio: 0.47368421052631576, ratioLo: 0.27035144515302517, ratioHi: 0.8299446343811353,
};
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_WHO]: 'zmiana' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const numbersLine = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T extends Task>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;
const finish = <D>(gen: Generator<D, D, void>): D => {
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
};

describe('8.C5: liczby kroków', () => {
  it('wynik testu zgadza się ze scipy i nie zależy od ziarna', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const r = states[0].result;
      expect(r.statistic).toBe(REF.c);
      expect(r.pValue).toBeCloseTo(REF.p, 12);
      expect(r.steps.find((s) => s.key === 'discordant')!.value).toBe(REF.m);
      const ratio = r.effects.find((e) => e.key === 'changeRatio')!;
      expect(ratio.value).toBeCloseTo(REF.ratio, 12);
      expect(ratio.lower).toBeCloseTo(REF.ratioLo, 4);
      expect(ratio.upper).toBeCloseTo(REF.ratioHi, 4);
    }
  });

  it('ziarno zmienia układ klocków, nie liczby pól tabeli', () => {
    const a = runSteps(lesson, 1, {}, ANSWERS).states[0].data.players;
    const b = runSteps(lesson, 2, {}, ANSWERS).states[0].data.players;
    expect(a).not.toEqual(b);
    const count = (xs: readonly number[], v: number): number => xs.filter((x) => x === v).length;
    for (const xs of [a, b]) expect([count(xs, 0), count(xs, 1), count(xs, 2), count(xs, 3)]).toEqual([30, 38, 18, 314]);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–5)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(numbersLine(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(100);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków i wzorach', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (id: string, which: 'what' | 'why' = 'what'): string => {
      const k = idx(id);
      return richToPlain(resolveText(lesson.steps[k][which], states[k + 1], env));
    };
    const formulas = (id: string): string[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env).map(numbersLine);
    expect(lesson.title).toBe('Awaria tak/nie u tych samych graczy — kto się liczy?');
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('400 stałych graczy');
    expect(q).toContain('68 z nich (17%)');
    expect(q).toContain('w tygodniu po 48 (12%)');
    expect(q).toContain('p = 0,045');
    expect(text('dane')).toContain('przed 68 / 400 = 17%, po 48 / 400 = 12%');
    expect(text('dane')).toContain('tak → tak 30, tak → nie 38, nie → tak 18, nie → nie 314');
    expect(text('kto')).toContain('38 + 18 = 56');
    expect(text('kto')).toContain('30 + 314 = 344');
    expect(text('kto')).toContain('pary niezgodne (discordant pairs)');
    expect(text('swiat')).toContain('56 × 0,5 = 28');
    expect(text('swiat')).toContain('rozkład dwumianowy (binomial distribution)');
    expect(text('swiat')).toContain("test McNemara (McNemar's test)");
    expect(text('p-wartosc')).toContain('od 0 do 18: 0,00523.');
    expect(text('p-wartosc')).toContain('2 × 0,00523 = 0,0105.');
    expect(text('p-wartosc')).toContain('361 / 56 = 6,45');
    expect(text('p-wartosc')).toContain('p = 0,0111');
    expect(text('p-wartosc')).toContain('400 / 56 = 7,14 i p = 0,0075');
    expect(text('efekt')).toContain('(18 − 38) / 400 = −0,05, czyli −5,0 punktu procentowego (17% → 12%)');
    expect(text('efekt')).toContain('od −8,6 do −1,4');
    expect(text('efekt')).toContain('18 / 38 = 0,47: awarie znikały ok. 2 razy częściej, niż się pojawiały.');
    expect(text('efekt')).not.toContain('0,27');
    expect(text('dane')).toContain('Klocki układają się w tabelę zmian (paired 2 × 2 table)');
    expect(text('odpowiedz')).toContain('spadł z 17% do 12% (−5,0 punktu procentowego, przedział −8,6 … −1,4)');
    expect(text('odpowiedz')).toContain('p = 0,0105 (przybliżenie chi-kwadrat 0,0111)');
    expect(text('odpowiedz')).toContain('dałby p = 0,045');
    expect(text('odpowiedz')).toContain('0,0249 zamiast 0,0185');
    expect(formulas('dane')).toEqual(['30 + 38 + 18 + 314 = 400', '30 + 38 = 68', '30 + 18 = 48']);
    expect(formulas('kto')).toEqual(['38 + 18 = 56', '30 + 314 = 344']);
    expect(formulas('swiat')).toEqual(expect.arrayContaining(['56 × 0,5 = 28', '28 − 18 = 10', '10 / 3,74 = 2,67']));
    expect(formulas('p-wartosc')).toEqual(expect.arrayContaining(['2 × 0,00523 = 0,0105', '20 − 1 = 19', '19 × 19 / 56 = 6,45', '20 × 20 / 56 = 7,14']));
    expect(formulas('efekt')).toEqual(
      expect.arrayContaining(['18 − 38 = −20', '−20 / 400 = −0,05', '−0,05 × 100 = −5,0', '56 − (−20)² / 400 = 55', '7,416 / 400 = 0,0185', '1,96 × 1,85 = 3,63', '−5,0 − 3,63 = −8,6', '−5,0 + 3,63 = −1,4', '18 / 38 = 0,47']),
    );
    expect(formulas('odpowiedz')).toEqual(expect.arrayContaining(['116 / 800 = 0,145', '−0,05 / 0,0249 = −2,01']));
    const all = (id: string): LiveFormula[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env);
    const under = all('efekt').find((f) => f.result.label === 'pod pierwiastkiem')!;
    expect(richToPlain(under.note as string)).toContain('56 − 400 / 400 = 55. Każdy gracz ma zmianę −1 (awaria zniknęła), 0 albo +1 (pojawiła się).');
    expect(richToPlain(under.note as string)).not.toContain('pomniejsza szum');
    const labels = all('p-wartosc').flatMap((f) => [f.result.label, ...f.expr.flatMap((x) => (typeof x === 'string' ? [] : [x.label]))]);
    expect(labels).toContain('różnica zmian bez znaku');
    expect(labels).not.toContain('różnica zmian');
  });

  it('rachunek inną drogą: pola tabeli z surowych graczy, p i przedział (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const players = states[0].data.players;
      let b = 0, c = 0, a = 0, d = 0;
      for (const k of players) {
        if (k === 0) a++;
        else if (k === 1) b++;
        else if (k === 2) c++;
        else d++;
      }
      expect([a, b, c, d]).toEqual([30, 38, 18, 314]);
      const delta = (c - b) / (a + b + c + d);
      const se = Math.sqrt(b + c - ((b - c) * (b - c)) / (a + b + c + d)) / (a + b + c + d);
      expect(delta).toBeCloseTo(REF.delta, 12);
      expect(se).toBeCloseTo(REF.se, 12);
      expect(delta - 1.96 * se).toBeCloseTo(REF.lo, 4);
      expect(delta + 1.96 * se).toBeCloseTo(REF.hi, 4);
    }
  });

  it('karta testu wypełnia się krok po kroku, wiersze ≤ 20 znaków, świat bez efektu: podgląd lewego ogona, potem dwa ogony', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const rowsOf = (i: number) => (views[i].overlays![0] as TableOverlay).rows;
    const filled = views.map((_, i) => rowsOf(i).filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    for (const r of rowsOf(views.length - 1)) expect(r.cells[0].text.length, `${r.header}: ${r.cells[0].text}`).toBeLessThanOrEqual(20);
    const last = rowsOf(views.length - 1).map((r) => r.cells[0].text);
    expect(last[0]).toBe('kto niesie zmianę?');
    expect(last[1]).toBe('400 graczy, tak/nie');
    expect(last[2]).toBe('zmiany 38 : 18');
    expect(last[3]).toBe('dwumianowy (56; 0,5)');
    expect(last[4]).toBe('p = 0,0105');
    expect(last[6]).toBe('−5,0 pkt, −8,6…−1,4');
    const sw = idx('swiat') + 1;
    const ids = (i: number): string[] => views[i].actors.map((a) => a.id);
    expect(ids(sw - 1)).not.toContain('null-bars');
    expect(ids(sw)).toEqual(expect.arrayContaining(['gracze', 'null-bars']));
    expect(ids(sw)).toContain('null-marks');
    const marks = (i: number) => views[i].actors.find((a) => a.id === 'null-marks') as { series: Array<{ key: string; opacity?: number }> };
    expect(marks(sw).series.find((s) => s.key === 'mirror')!.opacity).toBe(0);
    expect(marks(sw + 1).series.find((s) => s.key === 'mirror')!.opacity).toBeGreaterThan(0);
  });

  it('symulacja: 20 000 losowań na własnej osi, p bliskie rachunkowi (ziarna 1–8)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(20_000);
      expect(sim.observed).toBe(REF.c);
      expect(Math.abs(sim.pValue - REF.p), `ziarno ${seed}`).toBeLessThan(0.003);
    }
  });
});

describe('8.C5: predykcja', () => {
  const p = lesson.steps[idx('kto')].predict as PredictTask;
  it('poprawna jest „56 zmieniło stan”, każda inna odpowiedź jest daleko, z wyjaśnieniem (ziarna 1–20)', () => {
    expect(p.input).toMatchObject({ type: 'choice' });
    const options = (p.input as { options: Array<{ id: string; text: string }> }).options;
    expect(options.map((o) => o.text)).toEqual(['wszyscy 400', '68 z awarią w tygodniu przed', '56, którzy zmienili stan między tygodniami', '86 z awarią w którymkolwiek tygodniu']);
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[idx('kto') + 1];
      const reveal = (v: string) => p.reveal(v, s, env);
      expect(reveal('zmiana').verdict).toBe('trafione');
      expect(reveal('zmiana').truthText).toBe('56, którzy zmienili stan między tygodniami');
      for (const id of ['wszyscy', 'przed', 'ktorykolwiek']) {
        expect(reveal(id).verdict).toBe('daleko');
        expect(richToPlain(reveal(id).comment).length).toBeGreaterThan(40);
      }
      expect(richToPlain(reveal('wszyscy').comment)).toContain('344 graczy');
      expect(richToPlain(reveal('ktorykolwiek').comment)).toContain('30 + 38 + 18)');
    }
  });

  it('podpowiedzi: trzeci poziom ma pełny rachunek', () => {
    expect(p.hints[2]).toContain('30 + 314 = 344');
    expect(p.hints[2]).toContain('38 + 18 = 56');
  });
});

describe('8.C5: układ', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('klocki-gracze: nie nachodzą na siebie ani na pola, w każdej fazie', () => {
    const { views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    for (const i of [0, 1, idx('swiat') + 1]) {
      const blocks = (views[i].actors.find((a) => a.id === 'gracze') as { items: BlockItem[] }).items;
      expect(blocks.length).toBe(800);
      const tops = blocks.filter((b) => String(b.key).startsWith('u'));
      const size = (b: BlockItem): [number, number] => (Array.isArray(b.size) ? [b.size[0], b.size[1]] : [b.size, b.size]);
      for (let a = 0; a < tops.length; a++) {
        const [wa, ha] = size(tops[a]);
        for (let b = a + 1; b < tops.length; b++) {
          const [wb, hb] = size(tops[b]);
          const dx = Math.abs(tops[a].pos[0] - tops[b].pos[0]);
          const dy = Math.abs(tops[a].pos[1] - tops[b].pos[1]);
          const overlap = dx < (wa + wb) / 2 - 1e-6 && dy < (ha + hb) / 2 - 1e-6;
          if (overlap) throw new Error(`widok ${i}: klocki ${tops[a].key} i ${tops[b].key} nachodzą na siebie`);
        }
      }
    }
  });

  it('podpisy w kadrze: kroki (3 ziarna), klatki animacji, piaskownica na skrajach, pułapki, sceny zadań', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      for (const t of [0.25, 0.5, 0.75]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `${step.id} t=${t}`), `${step.id} t=${t}`).toEqual([]);
    });
    const base = defaultParams(lesson.sandbox.params);
    const variants: Params[] = [base];
    for (const def of lesson.sandbox.params) {
      const vals = def.kind === 'toggle' ? [false, true] : def.kind === 'choice' ? def.options!.map((o) => o.value) : [def.min!, def.max!];
      for (const v of vals) variants.push({ ...base, zrodlo: 'swiat', [def.id]: v });
    }
    variants.push(
      { ...base, zrodlo: 'swiat', n: 20, przed: 2, zmiana: 0, stalosc: 1, brak: 0 },
      { ...base, zrodlo: 'swiat', n: 5000, przed: 40, zmiana: -10, stalosc: 0, brak: 0 },
      { ...base, zrodlo: 'swiat', n: 5000, przed: 40, zmiana: 5, stalosc: 0, brak: 4 },
      { ...base, zrodlo: 'swiat', n: 20, przed: 40, zmiana: -10, stalosc: 0, brak: 4 },
      { ...base, zrodlo: 'swiat', n: 400, przed: 17, zmiana: -5, stalosc: 0.55, brak: 0 },
    );
    for (const params of variants) {
      const e = makeEnv(DEFAULT, params);
      expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    for (const params of [{ n: 60, przed: 40, zmiana: -10, stalosc: 0 }, { n: 60, przed: 40, zmiana: 5, stalosc: 0 }, { n: 200, przed: 30, zmiana: -10, stalosc: 0.5 }]) {
      for (let seed = 1; seed <= 10; seed++) {
        const e = makeEnv(seed, { ...base, zrodlo: 'swiat', ...params });
        expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, `${seed} ${JSON.stringify(params)}`)).toEqual([]);
      }
    }
    for (const t of lesson.traps) {
      const demo = t.demo!;
      const b = defaultParams(demo.params);
      for (const def of demo.params) {
        const vals = def.kind === 'toggle' ? [false, true] : def.values ?? [def.min!, def.max!];
        for (const v of vals) {
          const e = makeEnv(DEFAULT, { ...b, [def.id]: v });
          expect(labelProblems(demo.view(demo.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${def.id}=${String(v)}`)).toEqual([]);
        }
      }
    }
    const t2 = trap('8.C5-t2').demo!;
    for (const sesje of [false, true]) for (const k of [1, 10]) {
      const e = makeEnv(DEFAULT, { sesje, k });
      expect(labelProblems(t2.view(t2.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `t2 ${sesje}/${k}`)).toEqual([]);
    }
    for (const t of lesson.tasks) if (t.kind === 'manipulacja') for (const dni of [0, 1, 2, 3, 4]) {
      const e = makeEnv(DEFAULT, { dni });
      expect(labelProblems(t.demo.view(t.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `${t.id} dni=${dni}`)).toEqual([]);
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
});

describe('8.C5: zadania', () => {
  it('zadanie 1: p = 0,039 (2 × 10 / 512), pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.C5-z1');
    expect(t.answer).toBeCloseTo(20 / 512, 12);
    expect(gradeTask(t, '0,039').correct).toBe(true);
    expect(gradeTask(t, '0,04').correct).toBe(true);
    expect(gradeTask(t, '0,0195').correct).toBe(false);
    expect(gradeTask(t, '0,0039').correct).toBe(false);
    expect(gradeTask(t, '0').correct).toBe(false);
    expect(richToPlain(gradeTask(t, '0,0195').details.join(' '))).toContain('jeden ogon');
    expect(richToPlain(gradeTask(t, '0,0039').details.join(' '))).toContain('żadna zmiana');
    expect(richToPlain(gradeTask(t, '0').details.join(' '))).toContain('pary niezgodne');
    expect(richToPlain(t.solution.join(' '))).toContain('1 + 9 = 10');
    expect(richToPlain(t.solution.join(' '))).toContain('2 × 10 / 512 = 0,039');
    expect(t.hints[2]).toContain('2 × 10 / 512 = 0,039');
    for (const m of t.mistakes!) expect(Math.abs(m.value - t.answer)).toBeGreaterThan((m.tolerance ?? 0) + t.tolerance);
    const sorted = t.mistakes!.map((m) => m.value).sort((x, y) => x - y);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThan(0.002);
    expect(t.tolerance).toBeGreaterThanOrEqual(0.0005);
  });

  it('zadanie 2: błędne zdania s2 i s3; liczby brzegów 410 i 440', () => {
    const t = task<FindErrorTask>('8.C5-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3']);
    expect(t.segments[0].text).toContain('41% graczy, po 44%');
    expect(t.segments[1].text).toContain('410 i 440');
    expect(gradeTask(t, ['s2', 's3']).correct).toBe(true);
    expect(gradeTask(t, ['s2']).correct).toBe(false);
    expect(gradeTask(t, ['s1']).correct).toBe(false);
  });

  it('zadanie 3: odpowiedź 2 na 20 ziarnach, odsetki bliskie dokładnym (3,8 / 11,1 / 38,5 / 77,9 / 97,8%)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.C5-z3');
    const days = [0, 1, 2, 3, 4];
    for (let seed = 1; seed <= 20; seed++) {
      const verdicts = days.map((dni) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), dni });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(verdicts, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
    const exact = [0.0383, 0.111, 0.3846, 0.7792, 0.9776];
    days.forEach((dni, i) => {
      const env = makeEnv(1, { dni });
      const rate = t.demo.readouts!(t.demo.init(env), env)[0].value as number;
      expect(Math.abs(rate - exact[i]), `dni = ${dni}`).toBeLessThan(0.03);
    });
    const env = makeEnv(1, { dni: 3 });
    expect(t.demo.readouts!(t.demo.init(env), env)[1].text).toBe('4 dni');
    const ex = richToPlain(t.explanation as string);
    expect(ex).toContain('test naprawdę alarmuje w 3,8% światów');
    expect(ex).toContain('słupki z symulacji pokazują wartości bliskie tym');
    expect(t.hints[2]).toContain('rachunek bez losowania daje 11,1% przy 1 i 38,5% przy 2');
    expect(t.hints[2]).not.toContain('dokładnie');
    expect(ex).toContain('już w 38,5%');
    expect(ex).toContain('w 97,8%');
  });

  it('zadanie 4: jedna poprawna opcja (ci sami 200 testerów), pozostałe z „Kusi, bo… Ale…”', () => {
    const t = task<ChoiceTask>('8.C5-z4');
    expect(t.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a']);
    expect(t.options[0].text).toContain('200 testerów');
    for (const o of t.options.filter((x) => !x.correct)) {
      expect(richToPlain(o.why)).toMatch(/^Kusi, bo .*Ale /);
    }
    expect(gradeTask(t, ['a']).correct).toBe(true);
    expect(gradeTask(t, ['b']).correct).toBe(false);
  });

  it('kolejność zadań: trzy stałe, potem wybór', () => {
    expect(lesson.tasks.map((t) => t.id)).toEqual(['8.C5-z1', '8.C5-z2', '8.C5-z3', '8.C5-z4']);
  });
});

describe('8.C5: pułapki i piaskownica', () => {
  it('pułapka 1: brzegi stałe, p testu dwóch odsetków 0,045, p McNemara zależy od nakładania', () => {
    const demo = trap('8.C5-t1').demo as Demo<{ both: number; t: { both: number; gone: number; fresh: number; neither: number } }>;
    const at = (obie: number) => demo.init(makeEnv(DEFAULT, { obie }));
    for (const v of [0, 4, 8, 15, 22, 30, 38, 48]) {
      const t = at(v).t;
      expect(t.both + t.gone).toBe(68);
      expect(t.both + t.fresh).toBe(48);
      expect(t.both + t.gone + t.fresh + t.neither).toBe(400);
    }
    const p = (obie: number): number => demo.readouts!(at(obie), makeEnv(DEFAULT, { obie }))[3].value as number;
    const pg = (obie: number): number => demo.readouts!(at(obie), makeEnv(DEFAULT, { obie }))[4].value as number;
    expect(p(30)).toBeCloseTo(REF.p, 12);
    expect(p(0)).toBeCloseTo(0.07726, 4);
    expect(p(8)).toBeCloseTo(0.05689, 4);
    expect(p(22)).toBeCloseTo(0.02446, 4);
    expect(p(48)).toBeLessThan(0.0001);
    for (const v of [0, 8, 30, 48]) expect(pg(v)).toBeCloseTo(REF.pGroups, 10);
    const verdict = (obie: number): string => String(demo.readouts!(at(obie), makeEnv(DEFAULT, { obie }))[5].text);
    expect(verdict(0)).toContain('zbyt pochopny');
    expect(verdict(15)).toContain('podobne');
    expect(verdict(30)).toContain('zbyt ostrożny');
    const body = richToPlain(trap('8.C5-t1').body as string);
    expect(body).toContain('p = 0,045');
    expect(body).toContain('68 × 48 / 400 = 8,16');
    expect(body).toContain('Przy 30 takich graczach (nasze dane) p = 0,0105');
    expect(body).toContain('p McNemara wynosiłoby 0,0773');
    expect(body).toContain('Test McNemara patrzy na pola tabeli: przy tych samych brzegach liczba graczy z awarią w obu tygodniach wyznacza, ilu graczy zmieniło stan w każdą stronę, a test liczy tylko te zmiany.');
    expect(richToPlain(trap('8.C5-t1').watch as string)).toContain('od 0,0773 przy 0 do 0,0105 przy 30 i poniżej 0,0001 przy 48');
    expectArithmetic(body, 'pułapka 1');
  });

  it('pułapka 2: te same zmiany w obie strony, p maleje z liczbą sesji, przedział się zwęża', () => {
    const demo = trap('8.C5-t2').demo as Demo<{ bySessions: boolean; t: { gone: number; fresh: number } }>;
    const at = (sesje: boolean, k: number) => demo.init(makeEnv(DEFAULT, { sesje, k }));
    expect(at(false, 8).t).toMatchObject({ gone: 38, fresh: 18 });
    expect(at(true, 1).t).toMatchObject({ gone: 38, fresh: 18 });
    expect(at(true, 8).t).toMatchObject({ gone: 304, fresh: 144 });
    const p = (sesje: boolean, k: number): number => demo.readouts!(at(sesje, k), makeEnv(DEFAULT, { sesje, k }))[2].value as number;
    expect(p(false, 8)).toBeCloseTo(REF.p, 12);
    expect(p(true, 1)).toBeCloseTo(REF.p, 12);
    expect(p(true, 8)).toBeCloseTo(3.1195707803579906e-14, 20);
    const ps = [1, 2, 4, 6, 8, 10].map((k) => p(true, k));
    for (let i = 1; i < ps.length; i++) expect(ps[i]).toBeLessThan(ps[i - 1]);
    const body = richToPlain(trap('8.C5-t2').body as string);
    expect(body).toContain('(56 → 448)');
    expect(body).toContain('p spada z 0,0105 do poniżej 0,0001');
    expect(body).toContain('z ± 3,6 do ± 1,3 pkt');
  });

  it('piaskownica na ustawieniach domyślnych = kroki; świat z suwaków; akcja światów; skrajne bez NaN', () => {
    const sb = lesson.sandbox as Demo<{ t: unknown }>;
    const env = makeEnv(DEFAULT, defaultParams(sb.params));
    const out = sb.readouts!(sb.init(env), env);
    const val = (label: string): string => out.find((r) => r.label.startsWith(label))!.text;
    expect(val('tak → tak')).toBe('30');
    expect(val('tak → nie')).toBe('38');
    expect(val('nie → tak')).toBe('18');
    expect(val('nie → nie')).toBe('314');
    expect(val('pary niezgodne')).toBe('56 (14,0% graczy)');
    expect(val('wartość p McNemara (dokładnie)')).toBe('0,0105');
    expect(val('wartość p McNemara (chi-kwadrat')).toBe('0,0111');
    expect(val('wartość p testu dwóch odsetków')).toBe('0,045');
    expect(val('zmiana odsetka')).toBe('−5,0 pkt (−8,6 … −1,4)');
    // oś liczby zmian zaczyna się od 0, jak w krokach (bez ujemnych kresek)
    const axes = sb.view(sb.init(env), env).actors.filter((a) => a.kind === 'axis') as Array<{ ticks: Array<{ label?: string }> }>;
    const tickLabels = axes.flatMap((a) => a.ticks.map((t) => t.label ?? ''));
    expect(tickLabels).toContain('0');
    expect(tickLabels.filter((l) => l.startsWith('−'))).toEqual([]);
    // świat z suwaków: oczekiwana tabela bliska danym lekcji
    const e2 = makeEnv(DEFAULT, { ...defaultParams(sb.params), zrodlo: 'swiat' });
    const o2 = sb.readouts!(sb.init(e2), e2);
    expect(Number(o2.find((r) => r.label === 'tak → nie')!.value)).toBeGreaterThan(20);
    // akcja: tysiąc światów o ustawieniach bez efektu i niezależnych tygodniach — alarmy obu testów blisko progu
    const e3 = makeEnv(DEFAULT, { ...defaultParams(sb.params), zrodlo: 'swiat', zmiana: 0, stalosc: 0 });
    const s3 = finish(sb.actions![0].run(sb.init(e3), e3));
    const o3 = sb.readouts!(s3, e3);
    const mc = Number(o3.find((r) => r.label.startsWith('alarmy McNemara'))!.value);
    const gr = Number(o3.find((r) => r.label.startsWith('alarmy testu dwóch odsetków'))!.value);
    expect(mc).toBeLessThan(0.07);
    expect(gr).toBeGreaterThan(0.02);
    expect(gr).toBeLessThan(0.08);
    // przy dużej stałości graczy test dla par jest mocniejszy niż test grup
    const e4 = makeEnv(DEFAULT, { ...defaultParams(sb.params), zrodlo: 'swiat', stalosc: 0.9 });
    const o4 = sb.readouts!(finish(sb.actions![0].run(sb.init(e4), e4)), e4);
    expect(Number(o4.find((r) => r.label.startsWith('alarmy McNemara'))!.value)).toBeGreaterThan(Number(o4.find((r) => r.label.startsWith('alarmy testu dwóch odsetków'))!.value));
    for (const params of [{ n: 20, przed: 2, zmiana: 0, stalosc: 1, brak: 0 }, { n: 5000, przed: 40, zmiana: -10, stalosc: 0, brak: 4 }, { n: 20, przed: 40, zmiana: 5, stalosc: 1, brak: 0 }]) {
      for (const seed of [1, 2, 12345]) {
        const e = makeEnv(seed, { ...defaultParams(sb.params), zrodlo: 'swiat', ...params });
        const s = sb.init(e);
        for (const r of sb.readouts!(s, e)) expect(`${r.text}`).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });
});

describe('8.C5: teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) {
      texts.push(t.prompt as string, t.explanation as string, ...(t.hints as string[]));
      if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text as string, o.why as string);
    }
    for (const t of lesson.traps) texts.push(t.claim as string, t.body as string, (t.watch as string) ?? '');
    const p = lesson.steps[idx('kto')].predict!;
    texts.push(p.prompt as string, p.explanation as string, ...(p.hints as string[]));
    let found = 0;
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) {
      expect(findTerm(m[1]), m[1]).toBeDefined();
      found++;
    }
    expect(found).toBeGreaterThan(8);
  });

  it('nowe hasła są w słowniku z lekcją 8.C5; pierwsze użycie z angielską nazwą; cudzysłowy w pułapkach', () => {
    for (const id of ['tabela zmian', 'pary niezgodne', 'test McNemara']) expect(findTerm(id)!.lessons).toContain('8.C5');
    for (const t of lesson.traps) expect(t.claim).toMatch(/^„.*”$/);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(lesson.view(states[0], env).overlays).toHaveLength(1);
  });

  it('ściąga: bez C#, wzory słowne, Python z wydrukiem, odnośniki z registry', () => {
    const s = lesson.sheet;
    expect(s.python.length).toBeGreaterThanOrEqual(3);
    expect(s.python[0].note).toContain('0,0105');
    expect(s.python[1].note).toContain('6,45');
    expect(s.python[2].note).toContain('z = −2,01 i p = 0,045');
    expect(JSON.stringify(s)).not.toMatch(/C#|csharp/i);
    for (const w of s.words) expect(w.formula.startsWith('=') || w.formula.startsWith('≈')).toBe(false);
    expect(s.sql.every((q) => q.code.includes('projekt.stacja.'))).toBe(true);
    expect(s.links.map((l) => l.lessonId)).toEqual(['8.C3', '8.B10', '8.B11', '8.B12', '8.D7', '1.12', '10.8', '12.1']);
  });
});
