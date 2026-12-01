import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_RANGE, type State } from '../../src/lessons/5.22/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_RANGE]: [7_700, 10_300] };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t])).find((t) => t.id === id)!;
const plainWhat = (k: number, st: State[], env: ReturnType<typeof makeEnv>): string => richToPlain(resolveText(lesson.steps[k].what, st[k + 1], env));
const sp = (t: string): string => t.replace(/\u202f/g, ' ');

it('przeliczenie inną drogą (3 ziarna): oszacowanie, błąd zdarzeń, błąd sesji', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = states[0].k;
    expect(formulasAt(idx('skalowanie'), states, env)[0].result.value).toBeCloseTo(k * 50, 6);
    expect(formulasAt(idx('wzor'), states, env)[0].result.value).toBeCloseTo(Math.sqrt(k * 0.98) * 50, 0);
    // rozkład 80/25/9/3 przeskalowany do k: większe sesje z zaokrąglenia, reszta po 1
    const c6 = Math.round((k * 3) / 184), c4 = Math.round((k * 9) / 184), c2 = Math.round((k * 25) / 184), c1 = k - 6 * c6 - 4 * c4 - 2 * c2;
    const sq = c1 + 4 * c2 + 16 * c4 + 36 * c6;
    const fs = formulasAt(idx('sesje'), states, env);
    expect(fs[0].result.value).toBe(sq);
    expect(fs[1].result.value).toBeCloseTo(Math.sqrt((0.98 / 0.0004) * sq), 6);
  }
});

it('przebieg domyślny: 184 w próbie, kotwice ze specyfikacji', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(states[0].k).toBe(184);
  const txt = (id: string): string => sp(plainWhat(idx(id), states, env));
  expect(txt('skalowanie')).toContain('184 / 0,02 = 9 200.');
  expect(txt('wzor')).toContain('= 13,428.');
  expect(txt('wzor')).toContain('2 × 671,4 = 1 343.');
  expect(txt('wzor')).toContain('od 7 857 do 10 543.');
  expect(txt('sesje')).toContain('80 sesji po 1, 25 sesji po 2, 9 sesji po 4 i 3 sesje po 6');
  expect(txt('sesje')).toContain(': 432.');
  expect(txt('sesje')).toContain('= 1 028,8, czyli 1,53 raza');
  expect(txt('odpowiedz')).toContain('ok. 9 200 błędów');
  expect(txt('odpowiedz')).toContain('od ok. 7 900 do 10 500)');
  expect(txt('odpowiedz')).toContain('od ok. 7 100 do 11 300.');
  const sims = states[idx('rozrzut') + 1].sims!;
  let s = 0, s2 = 0; for (const v of sims) { s += v; s2 += v * v; }
  const sdSim = Math.sqrt(s2 / sims.length - (s / sims.length) ** 2);
  expect(Math.abs(sdSim - 664.1) / 664.1).toBeLessThan(0.1);           // prawdziwy błąd √(9 000 × 0,98 / 0,02)
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(plainWhat(k, states, env), `ziarno ${seed}, ${step.id}, co robimy`);
      found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
    });
    expect(found).toBeGreaterThan(5);
  }
  const texts: string[] = [];
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const t of lesson.tasks.flatMap((t) => (t.kind === 'studium' ? (t as CaseStudyTask).stages : [t]))) texts.push(t.prompt, t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? (t as NumericTask).solution : []));
  let found = 0;
  for (const t of texts) found += expectArithmetic(richToPlain(t), 'pułapki i zadania');
  expect(found).toBeGreaterThan(5);
});

it('zakres zgodny ze wzorem: prawda w zakresie albo zdanie „poza zakresem” (ziarna 1–20)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = states[0].k, acc = Math.round(2 * Math.round((Math.round(Math.sqrt(k * 0.98) * 1000) / 1000 / 0.02) * 10) / 10);
    const inside = Math.abs(k * 50 - 9_000) <= acc;
    const why = richToPlain(resolveText(lesson.steps[idx('wzor')].why, states[idx('wzor') + 1], env));
    expect(why.includes('poza zakresem'), `ziarno ${seed}`).toBe(!inside);
  }
});

it('predykcja zakresu: zbyt wąski zakres zawsze „daleko”, środek symulacji „trafione” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('rozrzut')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('rozrzut') + 1], sorted = [...st.sims!].sort((a, b) => a - b);
    const lo = sorted[24], hi = sorted[975], k = st.k * 50;
    expect(p.reveal([9_100, 9_300], st, env).verdict).toBe('daleko');
    expect(p.reveal([k - 100, k + 100], st, env).verdict).toBe('daleko');
    expect(p.reveal([Math.round(lo / 100) * 100, Math.round(hi / 100) * 100], st, env).verdict).toBe('trafione');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const a = task('5.22-z1a') as NumericTask, b = task('5.22-z1b') as NumericTask, c = task('5.22-z1c') as NumericTask;
  expect(a.answer).toBe(9_200);
  expect(gradeTask(a, '9200').correct).toBe(true);
  expect(gradeTask(a, '3,68').correct).toBe(false);
  expect(b.answer).toBeCloseTo(671.416, 2);
  for (const v of ['671', '671,4', '670']) expect(gradeTask(b, v).correct, v).toBe(true);
  for (const v of ['678', '13,4']) expect(gradeTask(b, v).correct, v).toBe(false);
  expect(c.answer).toBeCloseTo(7_857.17, 1);
  expect(gradeTask(c, '7857').correct).toBe(true);
  expect(gradeTask(c, '8529').correct).toBe(false);
  expect(gradeTask(task('5.22-z1d') as ChoiceTask, ['szerszy']).correct).toBe(true);
  const z2 = task('5.22-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(495.71, 1);
  expect(gradeTask(z2, '495,7').correct).toBe(true);
  expect(gradeTask(z2, '247,9').correct).toBe(false);
  const z3 = task('5.22-z3') as NumericTask;
  for (const v of ['150', '148']) expect(gradeTask(z3, v).correct, v).toBe(true);
  for (const v of ['0', '50']) expect(gradeTask(z3, v).correct, v).toBe(false);
  expect(gradeTask(task('5.22-z4') as ChoiceTask, ['zdarzenia', 'hll', 'kwantyle']).correct).toBe(true);
  const z5 = task('5.22-z5') as FindErrorTask;
  expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
  expect(z5.segments[2].text).toContain('= 678,');
  expect(sp(z5.segments[3].text)).toContain('= 4 150.');
});

describe('piaskownica i pułapki', () => {
  const sb = lesson.sandbox;
  const run = (params: Record<string, unknown>) => {
    const env = makeEnv(DEFAULT, { p: 0.02, total: 9_000, schemat: 'zdarzenia', m: 1.7, ...params } as never);
    let st = sb.init(env);
    const gen = sb.actions![0].run(st, env);
    for (let r = gen.next(); ; r = gen.next()) { st = r.value; if (r.done) break; }
    return { st, env, ro: sb.readouts!(st, env) };
  };
  const ro = (r: ReturnType<typeof run>, label: string): string => sp(r.ro.find((x) => x.label === label)!.text);
  it('domyślnie te same liczby co kroki; szansa 100% → błąd 0; skupienie 1 → oba schematy równe', () => {
    const r = run({});
    expect(ro(r, 'liczba w próbie')).toBe('184');
    expect(ro(r, 'oszacowanie')).toBe('9 200');
    expect(ro(r, 'błąd standardowy ze wzoru')).toBe('671,4');
    expect(ro(r, 'dokładność')).toBe('± 1 343');
    const full = run({ p: 1 });
    expect(ro(full, 'błąd standardowy ze wzoru')).toBe('0,0');
    expect(ro(full, 'oszacowanie')).toBe('9 000');
    for (const total of [500, 9_000, 100_000]) {
      const e = run({ m: 1, total }), s = run({ m: 1, total, schemat: 'sesje' });
      expect(ro(s, 'błąd standardowy ze wzoru')).toBe(ro(e, 'błąd standardowy ze wzoru'));
    }
    const cov = (x: ReturnType<typeof run>): number => (x.st as { covered: number }).covered;
    expect(cov(r)).toBeGreaterThan(925);
    expect(cov(run({ schemat: 'sesje', m: 5 }))).toBeGreaterThan(925);
    expect(cov(run({ total: 0 }))).toBe(1000);
  });
  it('pułapka 2: wzór po zdarzeniach obejmuje prawdę w ok. 80%, po sesjach w ok. 95% (5 ziaren)', () => {
    const d = lesson.traps[1].demo!;
    for (const seed of [DEFAULT, 1, 2, 3, 12345]) {
      const st = d.init(makeEnv(seed, { wzor: false }));
      const naive = d.formulas!(st, makeEnv(seed, { wzor: false }))[0].result.value, good = d.formulas!(st, makeEnv(seed, { wzor: true }))[0].result.value;
      expect(naive).toBeGreaterThan(0.75); expect(naive).toBeLessThan(0.86);
      expect(good).toBeGreaterThan(0.92); expect(good).toBeLessThan(0.98);
    }
  });
  it('pułapka 3: × 50 za dużo przy wielu błędach na gracza, ok przy jednym', () => {
    const d = lesson.traps[2].demo!;
    const ratio = (b: number): number => { const env = makeEnv(DEFAULT, { b }); const st = d.init(env) as { users: number; inSub: number }; return (st.inSub * 50) / st.users; };
    expect(Math.abs(ratio(1) - 1)).toBeLessThan(0.15);
    expect(ratio(50)).toBeGreaterThan(25);
  });
  it('podpisy w kadrze: kroki (3 ziarna, oba schematy), piaskownica, pułapki', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) for (const sesje of [true, false])
      runSteps(lesson, seed, { sesje }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${sesje}/${i}`)).toEqual([]));
    for (const params of [{}, { p: 0.001, total: 0 }, { p: 1, total: 100_000, schemat: 'sesje', m: 10 }, { p: 0.5, total: 500, schemat: 'sesje', m: 1 }]) {
      const r = run(params);
      expect(labelProblems(sb.view(r.st, r.env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
    const trapParams: Array<Array<Record<string, unknown>>> = [[{ total: 0 }, { total: 100 }, { total: 300 }], [{ wzor: false }, { wzor: true }], [{ b: 1 }, { b: 10 }, { b: 50 }]];
    lesson.traps.forEach((t, i) => {
      for (const p of trapParams[i]) {
        const env = makeEnv(DEFAULT, p as never);
        expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
      }
    });
  });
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t]))) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...(t as ChoiceTask).options.map((o) => o.why));
  }
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  const p = lesson.steps[idx('rozrzut')].predict!;
  texts.push(p.prompt, ...p.hints, p.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: odmiana „184 błędy”, nawiasy w pułapkach, szkic nie jest dokładny', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const t = sp(plainWhat(idx('sesje'), states, env));
    const k = states[0].k;
    const form = k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 12 || k % 100 > 14) ? 'błędy rozkładają' : 'błędów rozkłada';
    expect(t).toContain(`${sp(String(k))} ${form} się`);
  }
  const all = sp(JSON.stringify(lesson.tasks));
  expect(all).not.toMatch(/184 (błędów|zdarzeń)/);
  expect(all).toContain('są 184 zdarzenia');
  expect(all).toContain('nadal 184 błędy');
  expect(all).toContain('184 błędy w próbie sesji dają');
  expect(all).not.toContain('odtwarza go dokładnie');
  const trapLabels = JSON.stringify(lesson.traps.map((tr) => {
    const d = tr.demo;
    if (!d?.formulas) return [];
    const env = makeEnv(DEFAULT, Object.fromEntries(d.params.map((q) => [q.id, q.default])) as never);
    return d.formulas(d.init(env), env);
  }));
  expect(trapLabels).not.toContain('"1 − szansa wylosowania"');
  expect(trapLabels).toContain('(1 − szansa wylosowania)');
  expect(trapLabels).toContain('jeden prawdziwy gracz');
});
