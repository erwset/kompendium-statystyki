import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_SUSPECT, srmWhy, type State } from '../../src/lessons/12.11/lesson';
import { ANCHOR_CRASH, ANCHOR_FRAME, ANCHOR_MISS, ANCHOR_RAW_CRASH, ANCHOR_SHARE, NO_FIXES, report } from '../../src/lessons/12.11/model';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_SUSPECT]: 'wszystkie' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const last = (seed: number) => runSteps(lesson, seed, {}, ANSWERS);

it('przeliczenie inną drogą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = last(seed);
    const d = states[0].data;
    let crashes = 0, rows = 0, crashRows = 0, skewed = 0, empty = 0;
    for (let i = 0; i < d.crash.length; i++) {
      crashes += d.crash[i]; rows += 1 + d.extra[i]; crashRows += d.crash[i] * (1 + d.extra[i]);
      if (Math.abs(d.offsetMin[i]) > 5) skewed++;
      if (Number.isNaN(d.frameObs[i])) empty++;
    }
    const tests = d.botDur.length + d.testerDur.length;
    const [dupF, crashDedup] = formulasAt(idx('duplikaty'), states, env);
    expect(dupF.result.value).toBe(rows - d.crash.length);
    expect(crashDedup.result.value).toBeCloseTo(crashes / (d.crash.length + tests), 12);
    expect(report(d, NO_FIXES).crashRate).toBeCloseTo((crashRows) / (rows + tests), 12);
    expect(formulasAt(idx('testowy'), states, env)[0].result.value).toBeCloseTo(crashes / 10000, 12);
    expect(formulasAt(idx('zegary'), states, env)[0].result.value).toBeCloseTo(skewed / 10000, 12);
    expect(formulasAt(idx('braki'), states, env)[0].result.value).toBeCloseTo(empty / 10000, 12);
    const share = Math.round((d.dayShare.reduce((a, b) => a + b, 0) / 7) * 1000) / 1000;
    expect(formulasAt(idx('wersje'), states, env)[0].result.value).toBeCloseTo(-2 * share, 12);
    const e = (d.control + d.treatment) / 2;
    expect(formulasAt(idx('srm'), states, env)[0].result.value).toBeCloseTo(((d.control - e) ** 2 + (d.treatment - e) ** 2) / e, 12);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = last(seed);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(8);
  }
});

it('kotwice ze specyfikacji', () => {
  expect(ANCHOR_CRASH).toBeCloseTo(0.1515, 12);
  expect(ANCHOR_FRAME).toBeCloseTo(20.05, 12);
  expect(ANCHOR_MISS).toBeCloseTo(0.117, 12);
  expect(ANCHOR_SHARE).toBeCloseTo(0.694118, 5);
  expect(ANCHOR_RAW_CRASH).toBeCloseTo(0.18042, 4);
  const { states } = last(DEFAULT);
  const r = report(states[0].data, NO_FIXES);
  // odstępstwo od specyfikacji (5 120 / 4 880, p = 0,016): próg SRM 0,001 jak w 14.18, więc przechył 4% (scipy: 16,0, p = 6,33e-5)
  expect(r.chi2).toBeCloseTo(16, 10);
  expect(r.p).toBeCloseTo(6.334248e-5, 9);
  expect([r.control, r.treatment]).toEqual([5200, 4800]);
  expect(report(states[0].data, { ...NO_FIXES, srm: true }).srmHold).toBe(true);
});

it('SRM: próg wstrzymania 0,001, przy p między 0,001 a 0,05 tylko sygnał; pułapka bez progu 5%', () => {
  expect(srmWhy(0.00006)).toContain('poniżej 0,001');
  expect(srmWhy(0.00006)).toContain('Wyniku testu A/B nie analizujemy');
  expect(srmWhy(0.016)).toContain('nie powód do wstrzymania testu');
  expect(srmWhy(0.016)).not.toContain('nie analizujemy');
  expect(srmWhy(0.3)).toBe('Tu podział mieści się w przypadku.');
  const trap = lesson.traps.find((t) => t.id === 'srm')!;
  expect(trap.claim.replace(/[  ]/g, ' ')).toContain('5 200 / 4 800 — 4% różnicy');
  expect(trap.body).toContain('wartość p poniżej 0,001');
  expect(trap.body).not.toMatch(/Zwykle znaczy/);
});

it('wersja z rekordu: zastrzeżenie o samowolnej aktualizacji (krok, zadanie, ściąga)', () => {
  const { states, env } = last(DEFAULT);
  const why = resolveText(lesson.steps[idx('wersje')].why, states[idx('wersje') + 1], env);
  expect(why).toContain('gracze sami wybierają moment aktualizacji');
  expect(why).not.toContain('przywraca pełny efekt');
  expect(task('12.11-z3').explanation).toContain('w warstwach sprzętu');
  const sql = lesson.sheet.sql.find((q) => q.title === 'Wersja z rekordu zamiast daty wdrożenia')!;
  expect(sql.code).toContain('GROUP BY dzien, klasa_sprzetu, build');
});

it('przebieg domyślny: liczby pytania jak w specyfikacji', () => {
  const { states, env } = last(DEFAULT);
  const q = richToPlain(resolveText(lesson.question, states[0], env));
  for (const s of ['18,06%', '19,72 ms', '−1,39 ms', '5 200 / 4 800', '3 punkty procentowe']) expect(q.replace(/ /g, ' ')).toContain(s);
  const braki = richToPlain(resolveText(lesson.steps[idx('braki')].what, states[idx('braki') + 1], env));
  expect(braki).toContain('20,05 ms');
});

describe('twierdzenia losowe (ziarna 1–8)', () => {
  it('surowe awarie ok. 18%, po deduplikacji zawsze 15,03%, udziały wersji ±1 pkt od kotwic, braki obciążają średnią w dół', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const d = last(seed).states[0].data, raw = report(d, NO_FIXES);
      expect(Math.abs(raw.crashRate - ANCHOR_RAW_CRASH)).toBeLessThan(0.006);
      expect(raw.crashRate).toBeGreaterThan(report(d, { ...NO_FIXES, dedup: true }).crashRate);
      expect(report(d, { ...NO_FIXES, dedup: true, test: true }).crashRate).toBeGreaterThan(report(d, { ...NO_FIXES, dedup: true }).crashRate);
      d.dayShare.forEach((v, k) => expect(Math.abs(v - (1 - 0.7 ** (k + 1)))).toBeLessThan(0.015));
      const nonEmpty = report(d, { ...NO_FIXES, dedup: true, test: true, server: true }).frameMean;
      const strata = report(d, { ...NO_FIXES, dedup: true, test: true, server: true, strata: true }).frameMean;
      const truth = d.frame.reduce((a, b) => a + b, 0) / d.frame.length;
      expect(nonEmpty).toBeLessThan(truth - 0.2);
      expect(Math.abs(strata - truth)).toBeLessThan(0.1);
      expect(report(d, { ...NO_FIXES, server: true, dedup: true, test: true }).peakHours).toEqual([20]);
    }
  });
});

it('predykcja: typowe pomyłki są „daleko”', () => {
  const p = lesson.steps[idx('raport')].predict as PredictTask;
  const { states, env } = last(DEFAULT);
  expect(p.reveal('awarie', states[1], env).verdict).toBe('daleko');
  expect(p.reveal('zadna', states[1], env).verdict).toBe('daleko');
  expect(p.reveal('wszystkie', states[1], env).verdict).toBe('trafione');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z3 = task('12.11-z3') as NumericTask;
  expect(z3.answer).toBeCloseTo((-2 * 486) / 700, 10);
  expect(gradeTask(z3, '-1,39 ms').correct).toBe(true);
  for (const w of ['-2', '-1,84', '-0,6', '1,39']) expect(gradeTask(z3, w).correct, w).toBe(false);
});

it('manipulacja: tylko sama deduplikacja jest najmniejszym zestawem (64 ustawienia × 3 ziarna)', () => {
  const z4 = task('12.11-z4') as ManipulationTask;
  const keys = ['dedup', 'test', 'server', 'strata', 'version', 'srm'] as const;
  for (const seed of [DEFAULT, 2, 12345]) {
    const env = makeEnv(seed, {});
    const s0 = z4.demo.init(env);
    for (let m = 0; m < 64; m++) {
      const f = Object.fromEntries(keys.map((c, k) => [c, ((m >> k) & 1) === 1]));
      expect(z4.check({ ...s0, f }, env).ok, `ziarno ${seed}, maska ${m}`).toBe(m === 1);
    }
  }
});

it('piaskownica z ustawieniami domyślnymi daje te same liczby co kroki', () => {
  const env = makeEnv(DEFAULT, Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default])));
  const s = lesson.sandbox.init(env) as { d: State['data'] };
  const d = last(DEFAULT).states[0].data;
  expect(report(s.d, NO_FIXES)).toEqual(report(d, NO_FIXES));
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) last(seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  for (const side of ['min', 'max'] as const) {
    const params = Object.fromEntries(sb.params.map((p) => [p.id, p.kind === 'toggle' ? side === 'max' : side === 'min' ? p.min! : p.max!]));
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${side}`)).toEqual([]);
  }
  for (const t of lesson.traps) {
    const p = t.demo!.params[0];
    for (const v of p.kind === 'toggle' ? [false, true] : [p.min!, p.default, p.max!]) {
      const env = makeEnv(DEFAULT, { [p.id]: v });
      expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${String(v)}`)).toEqual([]);
    }
  }
  const z4 = task('12.11-z4') as ManipulationTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z4.demo.view(z4.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z4')).toEqual([]);
});

it('kroki liczą się szybko', () => {
  const t0 = performance.now();
  last(DEFAULT);
  expect(performance.now() - t0).toBeLessThan(1500);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = last(DEFAULT);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki po recenzji: krok 5 mówi, co psuje zły zegar, z liczbami z danych (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pct1 = (x: number): string => `${(Math.round(1000 * x) / 10).toFixed(1).replace('.', ',')}%`;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = last(seed), k = idx('zegary');
    const d = states[k + 1].data;
    const cl = report(d, { ...NO_FIXES, dedup: true, test: true }), sv = report(d, { ...NO_FIXES, dedup: true, test: true, server: true });
    const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    const h = sv.peakHours[0];
    if (cl.peakHours.join() === sv.peakHours.join()) expect(text, `ziarno ${seed}`).toContain('według obu zegarów szczyt wypada o');
    else expect(text, `ziarno ${seed}`).toContain('szczyt według klienta wypada o');
    expect(text, `ziarno ${seed}`).toContain(`w godzinie ${h}:00 zaczyna się ${pct1(cl.hourly[h])} sesji według klienta i ${pct1(sv.hourly[h])} według serwera`);
    expect(text).not.toContain('Profil według czasu klienta ma szczyt');
  }
});

it('poprawki po recenzji: piaskownica pokazuje zegary, teksty i ściąga', () => {
  const base = Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default]));
  const readout = (params: Record<string, unknown>, label: string): string => {
    const env = makeEnv(DEFAULT, params as never);
    const rs = lesson.sandbox.readouts!(lesson.sandbox.init(env), env) as { label: string; text: string }[];
    return rs.find((r) => r.label.startsWith(label))!.text;
  };
  expect(readout({ ...base, skew: 0 }, 'sesje z rozjazdem zegara')).toMatch(/^0 /);
  expect(readout({ ...base, skew: 30 }, 'sesje z rozjazdem zegara')).not.toMatch(/^0 /);
  const [c0, s0] = readout({ ...base, skew: 0 }, 'sesje startujące o 20:00').split(' / ');
  expect(c0).toBe(s0);
  const [c30, s30] = readout({ ...base, skew: 30 }, 'sesje startujące o 20:00').split(' / ');
  expect(c30).not.toBe(s30);
  const p = lesson.steps[0].predict as PredictTask;
  expect(p.hints[2]).toContain('profil — boty o 3:00 i zegary klienta');
  expect(p.explanation).toContain('boty o 3:00 i zegary klienta (profil)');
  const { states, env } = last(DEFAULT);
  const q = richToPlain(resolveText(lesson.question, states[0], env));
  expect(q).toContain('siódmy dzień po wdrożeniu buildu 1.7');
  expect(q).toContain('(tydzień po wdrożeniu wobec tygodnia przed)');
  expect(findTerm('ruch testowy')!.definition).not.toContain('którzy');
  expect(JSON.stringify(lesson.sheet)).not.toContain('dni od wdrożenia + 1');
  expect(JSON.stringify(lesson.sheet.sql)).toContain('-- zakładamy kolumnę czy_test');
  const t6 = richToPlain(resolveText(lesson.steps[idx('braki')].what, states[idx('braki') + 1], env));
  expect(t6).toContain('0,30 × 0,25 + 0,08 × 0,45 + 0,02 × 0,30');
});
