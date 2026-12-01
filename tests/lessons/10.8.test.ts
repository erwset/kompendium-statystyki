import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, MethodTask, NumericTask, Params, PredictTask, Task } from '../../src/engine/types';
import { HOURLY_RHYTHM, WEEKLY_RHYTHM } from '../../src/world';
import lesson, { PREDICT_PARTIAL, type State } from '../../src/lessons/10.8/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_PARTIAL]: 'duzo' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const PARAM_SETS: Params[] = [{}, { odczyt: 0 }, { odczyt: 36 }, { doba: 'lokalna' }, { swieto: false }];

// ── przeliczenie niezależne (bez model.ts): rytmy, kompletność, okna ──
const SUM_H = HOURLY_RHYTHM.reduce((a, b) => a + b, 0), MEAN_W = WEEKLY_RHYTHM.reduce((a, b) => a + b, 0) / 7;
const dayRate = (wd: number): number => (2400 * WEEKLY_RHYTHM[wd]) / MEAN_W;
/** Część doby w bazie, gdy od jej początku minęło `sinceStart` godzin. */
function share(sinceStart: number): number {
  let s = 0;
  for (let h = 0; h < 24; h++) if (sinceStart >= h + 1) s += HOURLY_RHYTHM[h] * (0.85 + 0.15 * (1 - Math.exp(-(sinceStart - h - 0.5) / 24)));
  return s / SUM_H;
}
const round1 = (x: number): number => Math.round(x * 10) / 10;

it('przeliczenie inną drogą: liczby ze specyfikacji', () => {
  expect(dayRate(0)).toBeCloseTo(2024.096, 2);
  expect(share(24 + 10)).toBeCloseTo(0.92678, 4);
  expect(share(24 + 58)).toBeCloseTo(0.99009, 4);
  const before = round1(dayRate(0));
  const fri = round1(dayRate(4) * share(24 + 58)), sat = round1(dayRate(5) * share(24 + 34)), sun = round1(dayRate(6) * share(24 + 10)), mon = round1(dayRate(0) * share(10));
  expect([fri, sat, sun, mon]).toEqual([2404.8, 3151.3, 2813.8, 216.8]);
  const report = round1((fri + sat + sun + mon) / 4), after3 = round1((fri + sat + sun) / 3), same = round1((dayRate(4) + dayRate(5) + dayRate(6)) / 3);
  expect([before, report, after3, same]).toEqual([2024.1, 2146.7, 2790.0, 2901.2]);
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const q = (id: string): number => formulasAt(idx(id), states, env).at(-1)!.result.value;
  const ch = (a: number, b: number): number => Math.round((a / b) * 1000) / 1000 - 1;
  expect(q('raport')).toBeCloseTo(ch(report, before), 9);
  expect(q('niepelny')).toBeCloseTo(ch(after3, before), 9);
  expect(q('sklad')).toBeCloseTo(ch(after3, same), 9);
  expect(q('odpowiedz')).toBe(0);
  // ciąg z tablicy błędów: +6,1% → +37,8% → −3,8% → −0,2% → 0,0%
  const table = lesson.view(states[idx('swieto') + 1], env).overlays![0];
  if (table.kind !== 'table') throw new Error('brak tabeli');
  expect(table.rows.map((r) => r.cells[0].text)).toEqual(['+6,1%', '+37,8%', '−3,8%', '−0,2%', '0,0%', '+6,0%']);
  // czekanie: czwartek 10:00 = 72 h po raporcie
  const thu = round1((round1(dayRate(4) * share(24 + 130)) + round1(dayRate(5) * share(24 + 106)) + round1(dayRate(6) * share(24 + 82))) / 3);
  expect(thu).toBeCloseTo(2895.7, 9);
  expect(q('spoznione')).toBeCloseTo(ch(thu, same), 9);
});

it('strefa i święto: 37,3%, +18,7%, +1 012 sesji, +6,0%', () => {
  let eve = 0; for (let h = 19; h < 24; h++) eve += HOURLY_RHYTHM[h];
  expect(eve / SUM_H).toBeCloseTo(0.3732, 4);
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const fs = formulasAt(idx('strefa'), states, env), mon = fs[0], q = fs.at(-1)!;
  expect(mon.result.text).toBe('2 401,8');
  expect(q.result.text).toBe('+18,7%');
  const what = richToPlain(resolveText(lesson.steps[idx('swieto')].what, states[idx('swieto') + 1], env));
  expect(what).toContain('= 1 012 sesji');
  expect(what).toContain('= +6,0%');
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20 i położenia przełączników)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const params of seed <= 3 ? PARAM_SETS : [{}]) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(5);
    }
  }
});

it('suwak „Godzina odczytu”: im później, tym bliżej zera (monotonicznie)', () => {
  let prev = -Infinity;
  for (let h = 0; h <= 72; h += 2) {
    const { states, env } = runSteps(lesson, DEFAULT, { odczyt: h }, ANSWERS);
    const q = formulasAt(idx('spoznione'), states, env).at(-1)!.result.value;
    expect(q).toBeLessThan(0);
    expect(q).toBeGreaterThanOrEqual(prev);
    prev = q;
  }
});

it('predykcje: nazwane pomyłki nigdy nie są „blisko”', () => {
  const p = lesson.steps[idx('niepelny')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(p.reveal('mniejszy', states[idx('niepelny') + 1], env).verdict).toBe('daleko');
  expect(p.reveal('duzo', states[idx('niepelny') + 1], env).verdict).toBe('trafione');
  const z5 = task('10.8-z5') as PredictTask;
  for (let g = 0; g <= 100; g++) {
    const v = z5.reveal(g, {}, env).verdict;
    if (Math.abs(g - 500 / 24) < Math.abs(g - 37.32)) expect(v, `odpowiedź ${g}`).toBe('daleko');
    if (g >= 30 && g <= 45) expect(v).toBe('trafione');
  }
  expect(z5.reveal(21, {}, env).verdict).toBe('daleko');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('10.8-z2') as NumericTask, z3 = task('10.8-z3') as NumericTask;
  expect(z2.answer).toBeCloseTo((0 + 0.8 + 0.8) / 3 + 0.4, 9);
  expect(gradeTask(z2, '0,93 ms').correct).toBe(true);
  expect(gradeTask(z2, '0,53').correct).toBe(false);
  expect(gradeTask(z2, '1,2').correct).toBe(false);
  expect(z3.answer).toBeCloseTo(2590 / 0.9268, 9);
  expect(z3.prompt).toContain('92,68% (jak w kroku 4)');
  expect(gradeTask(z3, '2795').correct).toBe(true);
  expect(gradeTask(z3, '2 400').correct).toBe(false);
  expect(gradeTask(z3, '2780').correct).toBe(false);
  const rate = (d: number): number => WEEKLY_RHYTHM[d];
  const ratio = ((rate(5) + rate(6)) / 2) / ((rate(0) + rate(1) + rate(2) + rate(3) + rate(4)) / 5);
  expect(Math.round((ratio - 1) * 100)).toBe(49);
  expect((task('10.8-z4') as MethodTask).scenarios[1].why).toContain('o 49% więcej sesji niż średni dzień od poniedziałku do piątku');
  const z1 = task('10.8-z1') as FindErrorTask;
  expect(z1.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's2', 's3']);
  expect(richToPlain(z1.context!)).toContain('przed (sob–pn) 20,4 ms, po (wt–czw) 19,6 ms; poprawa o 0,8 ms');
  const z4 = task('10.8-z4') as MethodTask;
  expect(z4.scenarios.map((s) => s.correct)).toEqual(['pelne-dni', 'tygodnie', 'kompletnosc', 'strefa', 'swieto']);
  expect(lesson.title).toBe('+6%, +38%, −4% czy 0%? Ten sam build, cztery okna');
});

describe('piaskownica', () => {
  const sb = lesson.sandbox as Demo<{ truth: { q: number }; q: number[]; factors: number[] }>;
  const at = (p: Params, seed = DEFAULT): { truth: { q: number }; q: number[]; factors: number[] } => {
    const defaults = Object.fromEntries(sb.params.map((d) => [d.id, d.default]));
    return sb.init(makeEnv(seed, { ...defaults, ...p }));
  };
  it('ustawienia domyślne ≈ raport z kroków; czynniki mnożą się do całości', () => {
    const d = at({});
    expect(d.truth.q).toBeGreaterThan(0.055);
    expect(d.truth.q).toBeLessThan(0.07);
    const prod = d.factors.reduce((a, b) => a * b, 1);
    expect(prod * (1 + d.q[d.q.length - 1])).toBeCloseTo(1 + d.truth.q, 9);
  });
  it('po wszystkich naprawach zostaje prawdziwy efekt (różne ustawienia)', () => {
    const sets: Params[] = [{}, { efekt: 10, swieto: '2', doba: 'utc' }, { wd: '0', odczyt: 100, okna: 'te-same', efekt: -15 }, { od_razu: 50, opoznienie: 72, strefa: 9, doba: 'utc', efekt: 5 }];
    for (const p of sets) {
      const d = at(p), eff = Number(p.efekt ?? 0) / 100;
      expect(d.q[d.q.length - 1], JSON.stringify(p)).toBeCloseTo(eff, 6);
    }
  });
  it('pełne tygodnie przy oknach krótszych niż tydzień: odczyt wyjaśnia brak dni', () => {
    const defaults = Object.fromEntries(sb.params.map((d) => [d.id, d.default]));
    for (const p of [{ okna: 'tygodnie' }, { okna: 'tygodnie', dlugosc: 7 }] as Params[]) {
      const env = makeEnv(DEFAULT, { ...defaults, ...p }), d = sb.init(env);
      const texts = (sb.readouts!(d, env) as Array<{ text: string }>).map((r) => r.text).join(' | ');
      if (p.dlugosc === 7) expect(texts).not.toContain('Pełne tygodnie wymagają');
      else expect(texts).toContain('Pełne tygodnie wymagają okien porównania o długości 7, 14, 21 albo 28 dni');
    }
  });
  it('pełne tygodnie bez innych błędów: wynik = efekt', () => {
    const d = at({ odczyt: 168, okna: 'tygodnie', dlugosc: 7, przelicz: true, efekt: 7 });
    expect(d.truth.q).toBeCloseTo(0.07, 6);
  });
});

it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const params of PARAM_SETS) {
    runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${JSON.stringify(params)}/${i}`)).toEqual([]));
  }
  const sb = lesson.sandbox, defaults = Object.fromEntries(sb.params.map((d) => [d.id, d.default]));
  const variants: Params[] = [{}, { okna: 'tygodnie' }, { odczyt: 0 }, { odczyt: 168 }, { odczyt: 168, okna: 'tygodnie', dlugosc: 28 }, { dlugosc: 1 }, { okna: 'te-same' }, { swieto: '3', mnoznik: 2, efekt: 20 }, { doba: 'utc', strefa: 9 }, { wd: '6', odczyt: 30 }];
  for (const p of variants) {
    const env = makeEnv(DEFAULT, { ...defaults, ...p });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
  }
  for (const trap of lesson.traps) {
    const demo = trap.demo!, base = Object.fromEntries(demo.params.map((d) => [d.id, d.default]));
    const sets: Params[] = [base];
    for (const d of demo.params) sets.push({ ...base, [d.id]: d.kind === 'toggle' ? !d.default : d.max! }, { ...base, [d.id]: d.kind === 'toggle' ? d.default : d.min! });
    for (const p of sets) { const env = makeEnv(DEFAULT, p); expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(p)}`)).toEqual([]); }
  }
  const z5 = task('10.8-z5') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z5.demo!.view(z5.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z5')).toEqual([]);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('pułapki: liczby w tekście zgodne z pokazem', () => {
  const [t1, t2] = lesson.traps;
  expect(richToPlain(t1.body)).toContain('o 1:00 daje +7,8%');
  expect(richToPlain(t2.body)).toContain('92,68% swoich sesji');
  expect(richToPlain(t2.body)).toContain('o 7,3% bez żadnej przyczyny');
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'znajdz-blad') texts.push(t.context ?? '', t.correctReasoning, ...t.segments.map((s) => s.why));
    if (t.kind === 'dobierz-metode') texts.push(...t.scenarios.map((s) => s.why));
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  const p = lesson.steps[idx('niepelny')].predict!;
  texts.push(p.prompt, ...p.hints, p.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('krok 2: braki z opóźnienia objaśnione; „Po co” wymienia też dane spóźnione', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = lesson.steps.findIndex((s) => s.id === 'niepelny');
  const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)), why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
  expect(what).toContain('12,3% sesji doby. Części z nich nie ma jeszcze w bazie, więc jest tam 216,8 sesji (10,7% doby) zamiast');
  expect(why).toContain('Następny błąd (skład dni, krok 3) działa w przeciwną stronę, a dane spóźnione (krok 4) dokładają swoje. Razem dały niewinne +6,1%.');
});
