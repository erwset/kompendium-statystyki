import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, FindErrorTask, LiveFormula, MethodTask, NumericTask, OrderTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { reservoirSample, sampleIndices } from '../../src/stats/generators';
import { Rng } from '../../src/stats/rng';
import lesson, { PREDICT_FIRST, PREDICT_ONE, type State } from '../../src/lessons/4.15/lesson';
import { endChance, partialFisherYates, runHour, subsets } from '../../src/lessons/4.15/model';
import { WORK_CAP } from '../../src/lessons/4.15/sandbox';
import { Z1_ID } from '../../src/lessons/4.15/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_FIRST]: 'nie', [PREDICT_ONE]: 1 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const plain = (s: string): string => richToPlain(s).replace(/[   ]/g, ' ');

describe('rachunek dokładny (wartości ze specyfikacji i z Pythona)', () => {
  it('podzbiory, szanse na końcu, zła metoda 1/2', () => {
    expect(subsets(40, 5)).toBe(658_008);
    for (const i of [1, 500, 1000]) expect(endChance('zbiornik', 10, 1000, i)).toBeCloseTo(0.01, 15);
    expect(endChance('zbiornik', 10, 2000, 1000)).toBeCloseTo(0.005, 15);
    expect(endChance('polowa', 10, 1000, 1000)).toBe(0.5);
    expect(endChance('polowa', 10, 1000, 990)).toBeCloseTo(0.29937, 5);
    expect(endChance('polowa', 10, 1000, 950)).toBeCloseTo(0.038472, 6);
    expect(endChance('polowa', 10, 1000, 900)).toBeCloseTo(0.0029603, 7);
    expect(endChance('polowa', 10, 1000, 500)).toBeCloseTo(3.6372e-12, 15);
    expect(endChance('pierwsze', 10, 1000, 10)).toBe(1);
    expect(endChance('pierwsze', 10, 1000, 11)).toBe(0);
  });
  it('przerwany Fisher–Yates = sampleIndices; godzina zbiornika = reservoirSample (ta sama metoda losowania)', () => {
    for (const seed of [1, 7, 41, 999]) {
      expect(partialFisherYates(40, 5, new Rng(seed, 1)).picks).toEqual(sampleIndices(40, 5, new Rng(seed, 1)));
      const slots = new Int32Array(10);
      runHour('zbiornik', 10, 1000, new Rng(seed, 2), slots);
      expect([...slots]).toEqual(reservoirSample(Array.from({ length: 1000 }, (_, i) => i + 1), 10, new Rng(seed, 2)).sample);
    }
  });
});

it('przeliczenie inną drogą: zachowania z własnej pętli zbiornika (2 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const sim = states[idx('symulacja') + 1].sim!, rng = new Rng(seed, 3), own = new Array<number>(1000).fill(0);
    for (let h = 0; h < 2000; h++) {
      const zb = Array.from({ length: 10 }, (_, i) => i + 1);
      for (let i = 11; i <= 1000; i++) { const j = rng.int(0, i - 1); if (j < 10) zb[j] = i; }
      for (const x of zb) own[x - 1]++;
    }
    expect(sim.counts).toEqual(own);
    let first = 0; for (let i = 0; i < 10; i++) first += own[i];
    expect(formulasAt(idx('symulacja'), states, env)[1].result.value).toBeCloseTo(first / 10, 12);
    const total = own.reduce((a, b) => a + b, 0);
    expect(total).toBe(2000 * 10);
    // każdy koszyk 50 numerów: średnio 20, błąd standardowy średniej ok. 0,63 — próg 5 błędów
    for (let b = 0; b < 20; b++) { let s = 0; for (let i = b * 50; i < b * 50 + 50; i++) s += own[i]; expect(Math.abs(s / 50 - 20)).toBeLessThan(3.2); }
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–8, pojemność 1, 3 i 10)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 8; seed++) {
    const k = [1, 3, 10][seed % 3];
    const { states, env } = runSteps(lesson, seed, { k }, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, s) => {
      for (const f of formulasAt(s, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[s + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
  for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), t.id);
});

it('teksty kroków: liczby z rachunku i z danych', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const text = (id: string): string => plain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(text('kzn')).toContain('78 960 960 / 120 = 658 008');
  expect(text('kzn')).toContain('5 / 40 = 0,125');
  expect(text('rowno')).toContain('10/500 × 500/501 × 501/502 × … × 999/1 000');
  expect(text('odpowiedz')).toContain('10 / 2 000 = 0,5%');
  expect(text('odpowiedz')).toContain('2 000 / 10 = 200');
  const sim = states[idx('symulacja') + 1].sim!, min = Math.min(...sim.counts), max = Math.max(...sim.counts);
  expect(text('symulacja')).toContain(`najmniej ${min} (`);
  expect(text('symulacja')).toContain(`najwięcej ${max} (`);
  expect(text('symulacja')).toContain('2 000 × 10 / 1 000 = 20');
  // przebieg domyślny (kryteria wyboru ziarna): w kroku 3 weszło 6 zgłoszeń po zapełnieniu, w zbiorniku zostały 5, 17 i 28;
  // Fisher–Yates bierze sesje z obu rzędów; w pułapce 1 zbiornik ma 4 zgłoszenia po wdrożeniu; w pułapce 2 godziny nad i pod 10
  expect(text('zbiornik')).toContain('weszło 6 zgłoszeń');
  expect(text('zbiornik')).toContain('zostały zgłoszenia 5, 17 i 28');
  const picks = states[idx('kzn') + 1].fy!.picks;
  expect(picks.some((p) => p >= 20) && picks.some((p) => p < 20)).toBe(true);
  const t1 = lesson.traps[0].demo as Demo<{ kept: number[]; times: number[] }>, e1 = makeEnv(DEFAULT, { metoda: 'zbiornik' }), s1 = t1.init(e1);
  expect(s1.kept.filter((i) => s1.times[i] >= 50).length).toBe(4);
  const f1 = t1.init(makeEnv(DEFAULT, { metoda: 'pierwsze' }));
  expect(f1.kept.filter((i) => f1.times[i] >= 50).length).toBe(0);
  const t2 = lesson.traps[1].demo as Demo<{ counts: number[] }>, c1 = t2.init(makeEnv(DEFAULT, { n: 1000 })).counts, c2 = t2.init(makeEnv(DEFAULT, { n: 2000 })).counts;
  expect(c1.some((c) => c > 10) && c1.some((c) => c < 10)).toBe(true);
  expect(c2.filter((c) => c > 10).length).toBeGreaterThanOrEqual(11);
});

it('teksty zależne od suwaków: pojemność 1 w kroku 3, piaskownica przy pojemności ≥ długości strumienia', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env } = runSteps(lesson, DEFAULT, { k: 1 }, ANSWERS);
  const t = plain(resolveText(lesson.steps[idx('zbiornik')].what, states[idx('zbiornik') + 1], env));
  expect(t).toContain('Przepis dla pamięci na 1 przegródkę: zgłoszenie 1 wchodzi wprost na wolne miejsce.');
  const t3 = plain(resolveText(lesson.steps[idx('zbiornik')].what, runSteps(lesson, DEFAULT, { k: 3 }, ANSWERS).states[idx('zbiornik') + 1], env));
  expect(t3).toContain('na 3 przegródki: zgłoszenia 1–3 wchodzą wprost na wolne miejsca.');
  const sb = lesson.sandbox as Demo<unknown>;
  for (const [k, n, big] of [[50, 10, true], [50, 20, true], [10, 1000, false]] as const) {
    const e = makeEnv(DEFAULT, { metoda: 'zbiornik', k, n, powtorzenia: 100 });
    const f = sb.formulas!(sb.init(e), e).find((x) => x.result.label.startsWith('szansa na końcu (każdy'))!;
    const txt = formulaText(f);
    expect(txt.startsWith('mniejsza z'), txt).toBe(big);
    expectArithmetic(txt, `piaskownica k=${k} n=${n}`);
  }
  expect(plain(lesson.traps[0].body)).toContain('z pierwszych minut godziny');
  expect(plain(lesson.traps[0].body)).not.toContain('pierwszej minuty');
});

it('pułapka 1 przy „pierwszych 10” nigdy nie ma zgłoszeń po wdrożeniu (ziarna 1–20)', () => {
  const t1 = lesson.traps[0].demo as Demo<{ kept: number[]; times: number[] }>;
  for (let seed = 1; seed <= 20; seed++) { const s = t1.init(makeEnv(seed, { metoda: 'pierwsze' })); expect(s.kept.every((i) => s.times[i] < 50)).toBe(true); }
});

it('predykcje: prawda „trafione”, nazwane pomyłki „daleko”', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const pFirst = lesson.steps[idx('strumien')].predict as PredictTask, pOne = lesson.steps[idx('rowno')].predict as PredictTask;
  expect(pFirst.reveal('nie', states[idx('strumien') + 1], env).verdict).toBe('trafione');
  expect(pFirst.reveal('tak', states[idx('strumien') + 1], env).verdict).toBe('daleko');
  expect(pOne.reveal(1, states[idx('rowno') + 1], env).verdict).toBe('trafione');
  for (const g of [0, 0.1, 50, 100]) expect(pOne.reveal(g, states[idx('rowno') + 1], env).verdict, String(g)).toBe('daleko');
  expect(pOne.reveal(1.5, states[idx('rowno') + 1], env).verdict).toBe('blisko');
  const z1 = task(Z1_ID) as PredictTask, d = z1.demo as Demo<{ hits: number }>;
  for (let seed = 1; seed <= 20; seed++) {
    const e = makeEnv(seed, {}), s = d.init(e);
    expect(Math.abs(s.hits - 250)).toBeLessThan(60); // 10 000 godzin, szansa 10 / 400 = 2,5%: rozrzut ok. 16
    expect(z1.reveal(2.5, s, e).verdict).toBe('trafione');
    for (const g of [10, 0, 1, 50]) expect(z1.reveal(g, s, e).verdict, String(g)).toBe('daleko');
    for (const g of [1.6, 3.5]) expect(z1.reveal(g, s, e).verdict, String(g)).toBe('blisko');
  }
  const e1 = makeEnv(DEFAULT, {}), s1 = d.init(e1);
  expect(z1.reveal(1, s1, e1).comment).toContain('tu dzielimy przez 400');
  expect(plain(z1.prompt as string)).toContain('numer 400');
  // odpowiedź zadania 1 nie pada wcześniej w lekcji
  const all = lesson.steps.map((st, k) => plain(resolveText(st.what, states[k + 1], env))).join(' ');
  expect(all).not.toContain('2,5%');
  expect(all).not.toContain('0,4%');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z2 = task('4.15-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.4, 12);
  expect(gradeTask(z2, '0,4%').correct).toBe(true);
  expect(gradeTask(z2, '0,4').correct).toBe(true);
  for (const w of ['1', '0,04', '40', '0,5']) expect(gradeTask(z2, w).correct, w).toBe(false);
  expect(gradeTask(task('4.15-z3') as FindErrorTask, ['b', 'c', 'd']).correct).toBe(true);
  expect(gradeTask(task('4.15-z3') as FindErrorTask, ['a', 'b', 'c', 'd']).correct).toBe(false);
  expect(gradeTask(task('4.15-z4') as MethodTask, { i: 'fy', ii: 'zb', iii: 'p', iv: 'skrot' }).correct).toBe(true);
  expect((task('4.15-z5') as OrderTask).items.map((i) => i.id)).toEqual(['licznik', 'wolne', 'los', 'wstaw', 'policz']);
});

const checkLabels = (v: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(v, area.W, area.H, where)).toEqual([]);

it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const [seed, k] of [[DEFAULT, 3], [2, 1], [12345, 10]]) runSteps(lesson, seed, { k }, ANSWERS).views.forEach((v, i) => checkLabels(v, AREA.kroki, `${seed}/k=${k}/${i}`));
  const sb = lesson.sandbox as Demo<unknown>;
  for (const metoda of ['zbiornik', 'pierwsze', 'kazdy', 'polowa']) for (const [k, n] of [[1, 10], [50, 5000], [10, 1000]]) {
    const env = makeEnv(DEFAULT, { metoda, k, n, powtorzenia: 100, nOcz: 10, numer: 5000 });
    let s = sb.init(env);
    checkLabels(sb.view(s, env), AREA.piaskownica, `${metoda} k=${k} n=${n}`);
    const act = sb.actions![0];
    for (let c = 0; c < 12; c++) { const g = act.run(s, env); let r = g.next(); while (!r.done) r = g.next(); s = r.value; }
    checkLabels(sb.view(s, env), AREA.piaskownica, `${metoda} k=${k} n=${n} po 12 zgłoszeniach`);
  }
  for (const trap of lesson.traps) {
    const d = trap.demo as Demo<unknown>;
    for (const p of [{ metoda: 'pierwsze', n: 500 }, { metoda: 'zbiornik', n: 2000 }, { metoda: 'polowa', n: 1000 }]) { const env = makeEnv(DEFAULT, p); checkLabels(d.view(d.init(env), env), AREA.pulapki, `${trap.id} ${JSON.stringify(p)}`); }
  }
  const d1 = (task(Z1_ID) as PredictTask).demo as Demo<unknown>;
  for (const answers of [{}, { [Z1_ID]: 0 }, { [Z1_ID]: 20 }]) { const env = makeEnv(DEFAULT, {}, answers); checkLabels(d1.view(d1.init(env), env), AREA.zadania, `z1 ${JSON.stringify(answers)}`); }
});

it('piaskownica: domyślnie liczy zbiornik; limit pracy; „każde z szansą” przepełnia pamięć przy dwa razy większym ruchu', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const sb = lesson.sandbox as Demo<{ hours: number; asked: number; sim: { counts: number[]; lastKept: number[] } }>;
  const big = sb.init(makeEnv(DEFAULT, { k: 50, n: 5000, powtorzenia: 10_000 }));
  expect(big.hours * 5000).toBeLessThanOrEqual(WORK_CAP);
  expect(big.hours).toBeLessThan(big.asked);
  let over = 0;
  for (let seed = 1; seed <= 8; seed++) if (sb.init(makeEnv(seed, { metoda: 'kazdy', k: 10, n: 2000, nOcz: 1000, powtorzenia: 100 })).sim.lastKept.length > 10) over++;
  expect(over).toBeGreaterThanOrEqual(6);
  const t0 = performance.now(); sb.init(makeEnv(777, { metoda: 'polowa', k: 1, n: 5000, powtorzenia: 10_000 }));
  expect(performance.now() - t0).toBeLessThan(300);
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, ...s.predict.hints, s.predict.explanation] : [])])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['strumień danych', 'próbkowanie zbiornikowe', 'zbiornik']) expect(findTerm(id)?.lessons).toContain('4.15');
});
