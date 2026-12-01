import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict, gradeTask } from '../../src/engine/tasks';
import type { Demo, Env, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_CHANCE, PREDICT_NEW, type State } from '../../src/lessons/14.20/lesson';
import { REPS, WINNERS, WINNER_P, drawCloud } from '../../src/lessons/14.20/model';
import type { SandboxState } from '../../src/lessons/14.20/sandbox';
import type { CloudState, WeakState } from '../../src/lessons/14.20/traps';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_NEW]: 'nie-wiemy', [PREDICT_CHANCE]: 10 };
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (id: string, st: State[], env: Env): LiveFormula[] => lesson.steps[idx(id)].formulas?.(st[idx(id) + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const study = (): Extract<Task, { kind: 'studium' }> => task('14.20-z1') as Extract<Task, { kind: 'studium' }>;
const stage = (id: string): Task => study().stages.find((s) => s.id === id)!;
const whatAt = (id: string, seed = DEFAULT): string => {
  const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
  return richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
};
const defaults = (d: Demo<any>): Record<string, string | number | boolean> => Object.fromEntries(d.params.map((p) => [p.id, p.default]));
const runAction = <D,>(d: Demo<D>, id: string, state: D, env: Env): D => {
  const it = d.actions!.find((a) => a.id === id)!.run(state, env);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
};
const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;
const weakDemo = (): Demo<WeakState> => trap('14.20-t1').demo as Demo<WeakState>;
const cloudDemo = (): Demo<CloudState> => trap('14.20-t2').demo as Demo<CloudState>;
const sandbox = lesson.sandbox as Demo<SandboxState>;
const mean = (xs: readonly number[]): number => { let t = 0; for (const v of xs) t += v; return t / xs.length; };

// Python: scipy / numpy (skrypt w scratchpadzie) — wartości z kroków 1–5
const EFEKT = [0.3, 1.4, 1.4, 2.6, 2.2, 3.6], GRACZY = [2000, 500, 3600, 900, 2400, 600];
const PY_P = [2.635e-5, 0.0047498, 0.0124193, 0.017549, 0.0230426, 0.0237033, 0.0352684, 0.0363471, 0.0381564, 0.0385493, 0.0402395, 0.0455003];

it('liczby kroków zgodne z Pythonem i specyfikacją', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = (id: string) => formulasAt(id, states, env);
  const t = (id: string, k: number): string => f(id)[k].result.text;
  expect(f('ogolny')[0].result.value).toBeCloseTo(1.612, 9);
  expect([t('ogolny', 0), t('ogolny', 1), t('ogolny', 2), t('ogolny', 3)]).toEqual(['1,612', '0,141', '1,34', '1,89']);
  expect([t('segmenty', 0), t('segmenty', 1), t('segmenty', 2)]).toEqual(['0,577', '2,47', '4,73']);
  expect([t('interakcja', 0), t('interakcja', 1), t('interakcja', 2), t('interakcja', 3)]).toEqual(['1,90', '0,428', '1,06', '2,74']);
  expect(f('interakcja')[1].result.value).toBeCloseTo(Math.hypot(0.289, 0.316), 3);
  expect([t('nowi-dawni', 0), t('nowi-dawni', 2), t('nowi-dawni', 3)]).toEqual(['1,10', '−0,29', '2,49']);
  expect(whatAt('nowi-dawni')).toContain('p = 0,120');
  expect(whatAt('interakcja')).toContain('z = 1,90 / 0,428 = 4,4');
  expect(f('przekroje')[0].result.text).toBe('10');
  expect([t('odpowiedz', 0), t('odpowiedz', 1), t('odpowiedz', 2), t('odpowiedz', 3)]).toEqual(['0,000125', '0,00025', '0,045', '0,13']);
  // krok 7: odpowiedź o nowych zgodna z tabelą we wszystkich klasach sprzętu (różnica nowi − dawni, błąd z pierwiastka sumy kwadratów)
  const cmp = (i: number): string => {
    const d = EFEKT[i + 1] - EFEKT[i], se = Math.round(Math.hypot(10 * Math.sqrt(2 / GRACZY[i]), 10 * Math.sqrt(2 / GRACZY[i + 1])) * 1000) / 1000;
    return `od ${(d - 1.96 * se).toFixed(2)} do ${(d + 1.96 * se).toFixed(2)}`.replace(/\./g, ',').replace(/-/g, '−');
  };
  const odp = whatAt('odpowiedz');
  expect(cmp(2)).toBe('od 0,17 do 2,23');
  expect(odp).toContain(`(przedziały: ${cmp(0)}; ${cmp(2)}; ${cmp(4)})`);
  expect(odp).toContain('różnice nowi − dawni na słabym, średnim i mocnym sprzęcie to 1,10; 1,20; 1,40 min');
  // trzy różnice połączone wagą 1 / błąd² (wagi z dwoma miejscami; Python: 1,235, błąd 0,354, przedział 0,54–1,93, z ≈ 3,5)
  const pw = [0, 2, 4].map((i) => Math.round(100 / (Math.hypot(10 * Math.sqrt(2 / GRACZY[i]), 10 * Math.sqrt(2 / GRACZY[i + 1])) ** 2)) / 100);
  expect(pw).toEqual([2, 3.6, 2.4]);
  expect(odp).toContain('suma wag × różnic = 2,00 × 1,10 + 3,60 × 1,20 + 2,40 × 1,40 = 9,88, suma wag = 2,00 + 3,60 + 2,40 = 8,00, średnia różnica = 9,88 / 8,00 = 1,235 min, błąd = 1 / pierwiastek z 8,00 = 0,354, przedział od 0,54 do 1,93, p < 0,001');
  expect(odp).toContain('Czy ta przewaga nowych zależy od sprzętu, z tych danych nie wiemy.');
  expect(odp).not.toMatch(/(^|\s)pewn/);
  expect(odp).toContain('0,13 nie jest oszacowaniem efektu (1)');
  expect(odp).toContain('Z listy wygranych na uwagę zasługuje');
  // krok 5: prostszy rachunek jak w 14.9 (wariancja przez (liczba segmentów − 1) minus średnia kwadratów błędów)
  const m6 = mean(EFEKT), vis = EFEKT.reduce((a, e) => a + (e - m6) ** 2, 0) / (EFEKT.length - 1), noi = mean(GRACZY.map((n) => 200 / n));
  expect([vis, noi].map((x) => x.toFixed(3))).toEqual(['1.306', '0.199']);
  expect(whatAt('sciaganie')).toContain('1,306 − 0,199 = 1,107, daje podobny wynik: odchylenie 1,05 zamiast 0,94');
  expect(whatAt('ogolny')).toContain('Błąd standardowy (dalej krótko: błąd)');
  expect(whatAt('odpowiedz')).toContain('tylko „Arena ulubiona × wieczór”');
  WINNER_P.forEach((p, i) => expect(p).toBeCloseTo(PY_P[i], 6));
});

it('ściąganie przeliczone inną drogą: rozrzut, wagi i efekty ściągnięte (2 ziarna)', () => {
  const se = GRACZY.map((n) => 10 * Math.sqrt(2 / n)), w = se.map((s) => 1 / (s * s));
  let sw = 0, sw2 = 0, swy = 0;
  w.forEach((x, i) => { sw += x; sw2 += x * x; swy += x * EFEKT[i]; });
  let q = 0; w.forEach((x, i) => { q += x * (EFEKT[i] - swy / sw) ** 2; });
  const tau2 = Math.max(0, (q - (EFEKT.length - 1)) / (sw - sw2 / sw));
  let s2 = 0, s2y = 0; se.forEach((s, i) => { const x = 1 / (s * s + tau2); s2 += x; s2y += x * EFEKT[i]; });
  const mu = s2y / s2, weight = (i: number): number => tau2 / (tau2 + se[i] ** 2);
  for (const seed of [DEFAULT, 2]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), f = formulasAt('sciaganie', states, env);
    expect(f[0].result.value).toBeCloseTo(tau2, 9);
    expect(f[1].result.value).toBeCloseTo(weight(1), 9);
    expect(f[2].result.value).toBeCloseTo(weight(1) * EFEKT[1] + (1 - weight(1)) * mu, 9);
  }
  expect(Math.sqrt(tau2)).toBeCloseTo(0.94, 2);
  expect(mu).toBeCloseTo(1.86, 2);
  const text = whatAt('sciaganie');
  expect(text).toContain('0,884 (odchylenie 0,94 min)');
  for (const x of ['0,46; 1,54; 1,43; 2,45; 2,17; 3,12']) expect(text).toContain(x);
});

it('pokazane składniki dają pokazany wynik (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(step.id, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(30);
  }
});

it('chmura przekrojów: czterysta kropek, dokładnie dwanaście wygranych z listy (ziarna 1–20)', () => {
  for (const seed of SEEDS) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS), cloud = states[idx('przekroje') + 1].cloud;
    expect(cloud.length).toBe(400);
    let winners = 0; cloud.forEach((s, i) => { const win = s.excess / s.se > 1.96; if (win) winners++; expect(win, `ziarno ${seed}, przekrój ${i}`).toBe(i < WINNERS.length); });
    expect(winners).toBe(12);
    expect(cloud.filter((s) => s.truth !== 0).map((s) => s.excess)).toEqual([2.9]);
  }
  expect(drawCloud(makeEnv(1, {}).rng(1))).toHaveLength(400);
});

it('powtórzenia świata bez prawdziwych przekrojów: średnio 10 wygranych, odczyty w tekście (ziarna 1–20)', () => {
  for (const seed of SEEDS) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS), reps = states[idx('przekroje') + 1].reps, m = mean(reps);
    expect(reps.length).toBe(REPS);
    expect(Math.abs(m - 10)).toBeLessThan(0.6);
    expect(whatAt('przekroje', seed)).toContain(`wygranych było średnio ${(Math.round(m * 10 + 1e-9) / 10).toFixed(1).replace('.', ',')}`);
  }
});

it('predykcje: werdykty, nazwane pomyłki nigdy „blisko” (ziarna 1–20)', () => {
  const pNew = lesson.steps[idx('nowi-dawni')].predict as PredictTask, pCh = lesson.steps[idx('przekroje')].predict as PredictTask;
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), st = states[idx('przekroje') + 1];
    expect(pNew.reveal('nie-wiemy', st, env).verdict).toBe('trafione');
    expect(pNew.reveal('tak', st, env).verdict).toBe('daleko');
    expect(pNew.reveal('nie', st, env).verdict).toBe('daleko');
    for (const g of [9, 10, 11]) expect(pCh.reveal(g, st, env).verdict, `${seed}/${g}`).toBe('trafione');
    for (const g of [0, 20, 400]) expect(pCh.reveal(g, st, env).verdict, `${seed}/${g}`).toBe('daleko');
    expect(pCh.reveal(13, st, env).verdict).toBe('blisko');
    expect(pCh.reveal(10, st, env).truthText).toContain('400 × 0,025');
  }
});

it('klucze odpowiedzi studium i zadań, zaokrąglone wpisy przyjęte, pomyłki rozpoznane', () => {
  const a = stage('14.20-z1a') as NumericTask, b = stage('14.20-z1b') as NumericTask, z2 = task('14.20-z2') as NumericTask;
  expect([a.answer, b.answer]).toEqual([10, 0.00025]);
  expect(gradeTask(a, '10').correct).toBe(true);
  expect(gradeTask(a, '11').correct).toBe(true);
  for (const w of ['0', '12', '20']) expect(gradeTask(a, w).correct).toBe(false);
  expect(richToPlain(gradeTask(a, '20').details.join(' '))).toContain('po stronie „lepiej”');
  for (const ok of ['0,00025', '2,5e-4', '0,000250']) expect(gradeTask(b, ok).correct, ok).toBe(true);
  for (const w of ['0,000125', '0,0083', '0,0042', '0,05']) expect(gradeTask(b, w).correct, w).toBe(false);
  expect(richToPlain(gradeTask(b, '0,0083').details.join(' '))).toContain('liczbę wygranych');
  expect(gradeTask(stage('14.20-z1c') as never, ['pierwszy']).correct).toBe(true);
  for (const w of ['wszystkie', 'zaden', 'dwa']) expect(gradeTask(stage('14.20-z1c') as never, [w]).correct).toBe(false);
  expect(gradeTask(stage('14.20-z1d') as never, ['test']).correct).toBe(true);
  expect(gradeTask(stage('14.20-z1d') as never, ['wdroz']).correct).toBe(false);
  expect(z2.answer).toBeCloseTo(1.2 - 1.96 * 0.528, 9);
  for (const ok of ['0,17', '0,165', '0,15', '0,19']) expect(gradeTask(z2, ok).correct, ok).toBe(true);
  for (const w of ['-0,19', '0,28', '1,68']) expect(gradeTask(z2, w).correct, w).toBe(false);
  expect(richToPlain(gradeTask(z2, '-0,19').details.join(' '))).toContain('sumy ich kwadratów');
  expect(richToPlain(gradeTask(z2, '0,28').details.join(' '))).toContain('większy z dwóch błędów');
  expect(gradeTask(task('14.20-z4') as never, ['s2', 's4']).correct).toBe(true);
  expect(gradeTask(task('14.20-z4') as never, ['s2']).correct).toBe(false);
});

it('zadanie 3: szansa „dokładnie jeden istotny” = 0,341 z rachunku i z symulacji', () => {
  const z3 = task('14.20-z3') as PredictTask, env = makeEnv(DEFAULT, {}), state = (z3.demo as Demo<WeakState>).init(env);
  const g = (x: number) => gradePredict(z3, x, state, env);
  expect(g(34).verdictKind).toBe('trafione');
  for (const x of [24, 44]) expect(g(x).verdictKind, String(x)).toBe('trafione');
  for (const x of [5, 0, 50, 90]) expect(g(x).verdictKind, String(x)).toBe('daleko');
  expect(g(34).truthText).toContain('0,296 × 0,890 + 0,704 × 0,110 = 0,341');
  // symulacja z surowych liczb: prawda 0,45; błędy 0,316 i 0,632
  const rng = makeEnv(7, {}).rng(1);
  let one = 0; const N = 20_000;
  for (let i = 0; i < N; i++) {
    const a = Math.abs((0.45 + 0.3162 * rng.normal()) / 0.3162) > 1.96, b = Math.abs((0.45 + 0.6325 * rng.normal()) / 0.6325) > 1.96;
    if (a !== b) one++;
  }
  expect(one / N).toBeGreaterThan(0.32); expect(one / N).toBeLessThan(0.36);
});

it('pułapka 1: jeden segment istotny, drugi nie, w około jednej trzeciej testów; przedział różnicy obejmuje zero', () => {
  const d = weakDemo();
  for (const seed of [DEFAULT, 2, 3, 4, 5, 6]) {
    const env = makeEnv(seed, defaults(d)), s = runAction(d, 'powtorz', d.init(env), env);
    expect(s.tests).toBe(200);
    expect(s.exactlyOne / s.tests, `ziarno ${seed}`).toBeGreaterThan(0.2); expect(s.exactlyOne / s.tests).toBeLessThan(0.5);
    expect(s.coversZero / s.tests).toBeGreaterThan(0.88);
    const again = runAction(d, 'powtorz', s, env);
    expect(again.tests).toBe(400);
  }
  const env = makeEnv(DEFAULT, { rowny: false }), s = d.init(env);
  expect(s.pair.truths[1]).toBeCloseTo(0.675, 9);
  d.init(makeEnv(DEFAULT, defaults(d))).pair.truths.forEach((t) => expect(t).toBeCloseTo(0.45, 9));
  expect(d.readouts!(runAction(d, 'powtorz', s, env), env).map((r) => r.label).join('|')).toContain('rachunek z mocy');
});

it('pułapka 2: wygrani z pierwszego testu wracają ku zeru po powtórzeniu (ziarna 1–20)', () => {
  const d = cloudDemo();
  for (const seed of SEEDS) {
    const env = makeEnv(seed, defaults(d)), s = d.init(env);
    if (s.first.length < 3) continue;
    const first = mean(s.first.map((i) => s.secs[i].excess)), again = runAction(d, 'powtorz', s, env), second = mean(s.first.map((i) => again.re![i].excess));
    expect(second, `ziarno ${seed}`).toBeLessThan(first - 0.8);
    expect(second).toBeLessThan(1.3);
    expect(s.first.length).toBeGreaterThan(2); expect(s.first.length).toBeLessThan(25);
  }
  const env = makeEnv(DEFAULT, { prawda: true }), s = d.init(env), r = d.readouts!(s, env).map((x) => x.label).join('|');
  expect(r).toContain('prawdziwa nadwyżka');
});

it('piaskownica: odczyty bez NaN na skrajach, powtórzenia 1 000 razy zgodne z rachunkiem', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const base = defaults(sandbox);
  const variants: Array<Record<string, string | number | boolean>> = [
    {}, { widok: 'przekroje' }, { widok: 'przekroje', prawda: true, metoda: 'none' }, { sciaganie: true, prawda: true }, { mnozSlaby: 0, mnozSredni: 0, mnozMocny: 0 }, { mnozSlaby: 2, mnozSredni: 2, mnozMocny: 2, mnozNowi: 3 },
    { gracze: 1000, przekroje: 10 }, { gracze: 50000, przekroje: 1000, nadwyzka: 5 }, { nadwyzka: 0, metoda: 'holm' }, { mnozNowi: 0.5, metoda: 'bonferroni', widok: 'przekroje' },
  ];
  for (const v of variants) for (const seed of [DEFAULT, 2]) {
    const env = makeEnv(seed, { ...base, ...v }), s = sandbox.init(env);
    const text = sandbox.readouts!(s, env).map((r) => `${r.label} ${r.text}`).join(' ');
    expect(text, JSON.stringify(v)).not.toMatch(/NaN|undefined|Infinity/);
    expect(JSON.stringify(sandbox.view(s, env))).not.toMatch(/NaN|null/);
  }
  // świat bez prawdziwych przekrojów, poprawka BH: wszystkie wygrane są fałszywe, poprawka prawie nic nie przepuszcza
  const env = makeEnv(DEFAULT, { ...base, nadwyzka: 0, metoda: 'bh' }), s = runAction(sandbox, 'powtorz', sandbox.init(env), env);
  expect(s.acc.done).toBe(1000);
  expect(Math.abs(s.acc.winnersNone / 1000 - 10)).toBeLessThan(0.6);
  expect(s.acc.falseNone).toBe(s.acc.winnersNone);
  expect(s.acc.winnersCorr / 1000).toBeLessThan(0.2);
  expect(s.acc.mseRaw).toBeGreaterThan(0); expect(s.acc.mseShrunk).toBeGreaterThan(s.acc.mseRaw); // domyślne, bardzo różne efekty: ściąganie nie pomaga
  const envEq = makeEnv(DEFAULT, { ...base, mnozSlaby: 1, mnozSredni: 1, mnozMocny: 1, mnozNowi: 1 }), eq = runAction(sandbox, 'powtorz', sandbox.init(envEq), envEq);
  expect(eq.acc.mseShrunk).toBeLessThan(eq.acc.mseRaw * 0.8); // równe efekty: ściąganie wyraźnie pomaga
  // z prawdziwym przekrojem 2,9: część powtórzeń przepuszcza go przez BH, ale nie wszystkie
  const env2 = makeEnv(DEFAULT, base), s2 = runAction(sandbox, 'powtorz', sandbox.init(env2), env2);
  expect(s2.acc.truePass / 1000).toBeGreaterThan(0.05); expect(s2.acc.truePass / 1000).toBeLessThan(0.9);
  expect(s2.acc.falseCorr / Math.max(1, s2.acc.winnersCorr)).toBeLessThan(s2.acc.falseNone / s2.acc.winnersNone);
  expect(runAction(sandbox, 'nowy', s2, env2).gen).toBe(1);
});

const scenes = (): Array<[string, SceneSpec, { W: number; H: number }]> => {
  const out: Array<[string, SceneSpec, { W: number; H: number }]> = [];
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => out.push([`kroki ${seed}/${i}`, v, AREA.kroki]));
  for (const shrink of [true, false]) runSteps(lesson, DEFAULT, { sciaganie: shrink }, ANSWERS).views.forEach((v, i) => out.push([`kroki sciaganie=${shrink}/${i}`, v, AREA.kroki]));
  const sb = defaults(sandbox);
  for (const v of ([{}, { widok: 'przekroje' }, { sciaganie: true, prawda: true }, { widok: 'przekroje', prawda: true }, { gracze: 1000, przekroje: 10, nadwyzka: 5 }, { przekroje: 1000, widok: 'przekroje', metoda: 'none' }] as Array<Record<string, string | number | boolean>>)) {
    const env = makeEnv(DEFAULT, { ...sb, ...v }); out.push([`piaskownica ${JSON.stringify(v)}`, sandbox.view(sandbox.init(env), env), AREA.piaskownica]);
  }
  for (const rowny of [true, false]) { const env = makeEnv(DEFAULT, { rowny }), s = weakDemo().init(env); out.push([`pulapka1 rowny=${rowny}`, weakDemo().view(s, env), AREA.pulapki]); }
  for (const prawda of [true, false]) {
    const env = makeEnv(DEFAULT, { prawda }), s = cloudDemo().init(env), re = runAction(cloudDemo(), 'powtorz', s, env);
    out.push([`pulapka2 prawda=${prawda}`, cloudDemo().view(s, env), AREA.pulapki], [`pulapka2 powtorzony prawda=${prawda}`, cloudDemo().view(re, env), AREA.pulapki]);
  }
  for (const id of ['14.20-z2', '14.20-z3']) { const d = (task(id) as NumericTask).demo!, env = makeEnv(DEFAULT, defaults(d)); out.push([id, d.view(d.init(env), env), AREA.zadania]); }
  return out;
};
it('podpisy w kadrze: kroki, piaskownica, pułapki, sceny zadań', () => {
  for (const [where, spec, a] of scenes()) expect(labelProblems(spec, a.W, a.H, where), where).toEqual([]);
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

describe('teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt as string, s.predict.explanation as string, ...(s.predict.hints as string[]));
    for (const t of lesson.tasks) { texts.push(t.prompt as string, t.explanation as string, ...(t.hints as string[])); if (t.kind === 'studium') for (const st of t.stages) texts.push(st.prompt as string, st.explanation as string); }
    for (const t of lesson.traps) texts.push(t.claim as string, t.body as string, t.watch as string);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
  it('terminy nowe pojawiają się dopiero w krokach, które je wprowadzają', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const at = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)) + richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));
    const before = (term: string, lastStep: string): string => lesson.steps.slice(0, idx(lastStep)).map((s) => at(s.id)).join(' ').toLowerCase().includes(term) ? term : '';
    expect(before('klątwa zwycięzcy', 'przekroje')).toBe('');
    expect(before('przekrój po fakcie', 'przekroje')).toBe('');
    expect(before('efekt zróżnicowany', 'segmenty')).toBe('');
    expect(before('efekt w segmencie', 'segmenty')).toBe('');
    expect(richToPlain(resolveText(lesson.question, states[0], env))).not.toMatch(/klątw|po fakcie|zróżnicowan/);
  });
  it('ściąga: bez C#, wzory bez „=” na początku, linki w rejestrze', () => {
    const s = lesson.sheet;
    expect(JSON.stringify(s)).not.toMatch(/csharp|C#/);
    for (const w of s.words) expect(w.formula).not.toMatch(/^\s*[=≈]/);
    expect(s.python.length).toBe(3); expect(s.sql.length).toBe(1);
    expect(s.sql[0].code).toContain('`projekt.stacja.');
  });
});
