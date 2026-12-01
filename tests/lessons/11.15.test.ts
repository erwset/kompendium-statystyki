import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_DAYS, type State } from '../../src/lessons/11.15/lesson';
import { DEFAULT_SEED_X, EFFECT, WORLD0, covers, detects, leakShare, runWith, switchFactor } from '../../src/lessons/11.15/model';
import { simSwitch } from '../../src/lessons/11.15/traps';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_DAYS]: 26 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const allTasks = (ts: Task[]): Task[] => ts.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t]));
const task = (id: string): Task => allTasks(lesson.tasks).find((t) => t.id === id)!;

it('przeliczenie inną drogą: błędy, dni, przełączanie', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const se = 4 * Math.sqrt(1 / 840 + 1 / 7560);                     // 10%, 14 dni × 600 sesji
  const f2 = formulasAt(idx('wstrzymana'), states, env);
  expect(f2[0].result.value).toBeCloseTo(Math.round(se * 10000) / 10000, 9);
  expect(f2[1].result.text).toBe('0,29 ms');
  const f3 = formulasAt(idx('cena'), states, env);
  expect(f3[0].result.value).toBeCloseTo(Math.round(((2.8 * 4) / 0.3) ** 2 * (1 / 0.1 + 1 / 0.9)) / 600, 9);
  expect(f3[0].result.text).toBe('25,8 dnia');
  expect(f3[1].result.text).toBe('9,3 dnia');
  expect(f3[2].result.text).toBe('2,78');
  const f5 = formulasAt(idx('serwery'), states, env);
  expect(f5[1].result.text).toBe('0,41 ms');
  expect(f5[0].result.value).toBeGreaterThan(f2[1].result.value * 0.5);   // schodkowe ok. ±0,24
  expect(f5[0].result.text).toBe('0,24 ms');
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
  for (const p of [5, 25, 50]) {
    const { states, env } = runSteps(lesson, DEFAULT, { p }, ANSWERS);
    const k = idx('wstrzymana');
    for (const f of formulasAt(k, states, env)) expectArithmetic(formulaText(f), `p=${p}`);
    expectArithmetic(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)), `p=${p}, co robimy`);
  }
  for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), t.id);
  for (const t of allTasks(lesson.tasks)) for (const h of [...t.hints, ...(t.kind === 'liczbowe' ? (t as NumericTask).solution : [])]) expectArithmetic(richToPlain(h), t.id);
});

it('predykcja dni: typowa pomyłka „jak 50/50” zawsze daleko, 26 i 28 trafione', () => {
  const p = lesson.steps[idx('cena')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('cena')];
    expect(p.reveal(14, st, env).verdict).toBe('daleko');
    expect(p.reveal(9.3, st, env).verdict).toBe('daleko');
    expect(p.reveal(26, st, env).verdict).toBe('trafione');
    expect(p.reveal(28, st, env).verdict).toBe('trafione');
    expect(p.reveal(20, st, env).verdict).toBe('blisko');
    expect(p.reveal(55, st, env).verdict).toBe('daleko');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z1b = task('11.15-z1b') as NumericTask;
  expect(z1b.answer).toBe(1);
  expect(gradeTask(z1b, '1').correct).toBe(true);
  for (const w of ['3', '6', '5,9', '16,3']) expect(gradeTask(z1b, w).correct).toBe(false);
  const z3 = task('11.15-z3') as NumericTask;
  expect(z3.answer).toBeCloseTo(8.96, 9);
  expect(gradeTask(z3, '9').correct).toBe(true);
  expect(gradeTask(z3, '8,96').correct).toBe(true);
  for (const w of ['11,2', '5,04', '14']) expect(gradeTask(z3, w).correct).toBe(false);
});

it('przebieg domyślny: naraz chybia prawdy, grupa wstrzymana, A/A i plan trafiają', () => {
  expect(DEFAULT).toBe(DEFAULT_SEED_X);
  const r = lesson.setup(makeEnv(DEFAULT, {})).r;
  expect(covers(r.naraz!, EFFECT)).toBe(false);
  for (const k of ['w10', 'w10x28', 'w50', 'stopniowe', 'schodkowe', 'przelaczanie', 'plan'] as const) expect(covers(r[k]!, EFFECT), k).toBe(true);
  expect(covers(r.aa!, 0)).toBe(true);
  expect(detects(r.plan!)).toBe(true);
});

describe('twierdzenia losowe (wiele światów)', () => {
  it('grupa wstrzymana: przedziały obejmują prawdę ok. 95%; naraz ze sterownikami prawie nigdy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const rng = new Rng(11, 0), n = 200;
    let cw = 0, cn = 0;
    for (let i = 0; i < n; i++) {
      if (covers(runWith('wstrzymana', WORLD0, rng.fork()).res, EFFECT)) cw++;
      if (covers(runWith('naraz', WORLD0, rng.fork()).res, EFFECT)) cn++;
    }
    expect(cw / n).toBeGreaterThan(0.89);
    expect(cw / n).toBeLessThan(0.99);
    expect(cn / n).toBeLessThan(0.3);
  });
  it('przełączanie z przeniesieniem 50%: średni wynik ok. 0,75 × efekt (Uwagi)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const rng = new Rng(12, 0), w = { ...WORLD0, days: 28, carry: 0.5, drivers: false }, n = 300;
    let s = 0;
    for (let i = 0; i < n; i++) s += runWith('przelaczanie', w, rng.fork()).res.est;
    expect(Math.abs(s / n - EFFECT * switchFactor(0, 0.5))).toBeLessThan(4 * 0.2 / Math.sqrt(n));
  });
  it('przeciek sesji 40 min przy przełączaniu co godzinę: symulacja startów sesji daje ok. 1/3', () => {
    const rng = new Rng(13, 0);
    let prev = 0, all = 0;
    for (let i = 0; i < 200000; i++) {
      const start = rng.float() * 60, end = start + 40;   // sesja zaczyna się w godzinie 0 (minuty)
      all += 40; prev += Math.max(0, end - 60);           // klatki w godzinie 1 z sesji godziny 0
    }
    // w stanie ustalonym godzina ma tyle klatek, ile sesje jednej godziny razem, więc udział = przeciek / wszystkie klatki
    expect(prev / all).toBeCloseTo(leakShare(40, 60), 2);
    expect(leakShare(40, 60)).toBeCloseTo(1 / 3, 9);
  });
  it('pułapka 2: co godzinę z przeniesieniem 50% daje ok. połowę prawdy', () => {
    let s = 0;
    for (let seed = 1; seed <= 20; seed++) s += simSwitch(true, 0.5, new Rng(seed, 4)).res.est;
    expect(Math.abs(s / 20 - EFFECT * 0.5)).toBeLessThan(0.05);
  });
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const p of [5, 50]) runSteps(lesson, DEFAULT, { p }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `p=${p}/${i}`)).toEqual([]));
  const base = Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default]));
  for (const design of ['naraz', 'wstrzymana', 'stopniowe', 'schodkowe', 'przelaczanie']) for (const days of [7, 56]) for (const p of [1, 50]) {
    const env = makeEnv(DEFAULT, { ...base, design, days, p });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${design}/${days}/${p}`)).toEqual([]);
  }
  for (const t of lesson.traps) {
    const d = t.demo!, ps = d.params;
    const variants = ps[0].values ? ps[0].values.map((v) => ({ [ps[0].id]: v })) : ps[0].options!.flatMap((o) => [0, 100].map((c) => ({ [ps[0].id]: o.value, [ps[1].id]: c })));
    for (const v of variants) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(ps.map((p) => [p.id, p.default])), ...v });
      expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}`)).toEqual([]);
    }
  }
});

it('czas: setup < 300 ms, przeliczenie piaskownicy przy 56 dniach < 300 ms', () => {
  let t0 = performance.now(); lesson.setup(makeEnv(DEFAULT, {})); expect(performance.now() - t0).toBeLessThan(300);
  const base = Object.fromEntries(lesson.sandbox.params.map((p) => [p.id, p.default]));
  for (const design of ['naraz', 'schodkowe']) { t0 = performance.now(); lesson.sandbox.init(makeEnv(DEFAULT, { ...base, design, days: 56 })); expect(performance.now() - t0).toBeLessThan(300); }
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of allTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('teksty: liczby z wariantów i odmiana', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const t = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)).replace(/ /g, ' ');
  expect(t('wstrzymana')).toContain('840 sesji wstrzymanych kontra 7 560');
  expect(t('cena')).toContain('25,8 dnia → 4 pełne tygodnie');
  expect(t('cena')).toContain('9,3 dnia → 2 pełne tygodnie');
  expect(t('naraz')).toContain('−0,3 + (−0,8) = −1,1');
  expect(t('odpowiedz')).toContain('2 pełne tygodnie');
});

it('poprawki recenzji: zadanie 3, pułapka 2 (wzór i odmiana), połowa przedziału schodkowego ze składnikami', () => {
  const z3 = task('11.15-z3') as NumericTask;
  expect(richToPlain(z3.prompt)).toContain('0,8 dotychczasowej szerokości');
  expect(richToPlain(z3.prompt)).not.toContain('raza');
  const g = gradeTask(z3, '21,875');
  expect(g.correct).toBe(false);
  expect(JSON.stringify(g)).toContain('Węższy przedział oznacza mniej dni');
  const trap = lesson.traps.find((x) => x.id === 'co-godzine')!;
  const body = richToPlain(trap.body), claim = richToPlain(trap.claim);
  expect(body).toContain('= −0,3 × (1 − 0,333) × (1 − 0,50 / 2) = −0,3 × 0,667 × 0,75 = −0,15 ms');
  expect(expectArithmetic(body, 'pułapka 2')).toBeGreaterThan(0);
  expect(claim.replace(/ /g, ' ')).toContain('672 jednostki zamiast');
  const env = makeEnv(DEFAULT, { ...Object.fromEntries(trap.demo!.params.map((p) => [p.id, p.default])), okres: 'godzina' });
  expect(JSON.stringify(trap.demo!.view(trap.demo!.init(env), env)).replace(/ /g, ' ')).toContain('co godzinę (672 okresy)');
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env: e } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('serwery'), f = formulasAt(k, states, e).find((x) => x.result.label === 'połowa przedziału, schodkowe')!;
    expect(f.expr.length).toBe(3);
    expect(richToPlain(resolveText(lesson.steps[k].what, states[k + 1], e))).toContain(`ze wzoru ± ${f.result.text}`);
  }
});

it('poprawki merytoryczne: zastrzeżenie o jednostce losowania (gracz) we wzorze błędu, liczbie dni i kontroli proporcji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('wstrzymana')).toContain('licz na średnich graczy');
  expect(what('cena')).toContain('przy kilku sesjach na gracza dni potrzeba więcej');
  const words = lesson.sheet.words.find((w) => w.name === 'błąd różnicy grup')!;
  expect(words.note).toContain('z grupowaniem po graczu');
  const srm = lesson.sheet.python.find((p) => p.title === 'Kontrola proporcji grup po tygodniu A/A')!;
  expect(srm.code).toContain('# GRACZE w grupach');
  expect(srm.note).toContain('Liczymy graczy, nie sesje');
});
