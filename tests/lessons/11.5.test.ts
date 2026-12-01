import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_CORR, PREDICT_LAYERS, type State } from '../../src/lessons/11.5/lesson';
import { CFG3_TASK, reportedOf, stats3, worldsOf } from '../../src/lessons/11.5/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_LAYERS]: 'spowalniaja', [PREDICT_CORR]: -0.6 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const avg = (xs: number[]): number => { let s = 0; for (const x of xs) s += x; return s / xs.length; };
function corrOf(x: number[], y: number[]): number {
  const mx = avg(x), my = avg(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}

describe('światy: liczby ze specyfikacji', () => {
  it('świat 1: −0,95 bez kontroli i +2,00 po kontroli (przeliczenie pętlą, 3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { w1 } = worldsOf(makeEnv(seed, {}));
      const hi: number[] = [], lo: number[] = [];
      w1.ms.forEach((v, i) => (w1.high[i] ? hi : lo).push(v));
      expect(hi.length).toBe(618); expect(lo.length).toBe(582);
      expect(avg(hi) - avg(lo)).toBeCloseTo(12744 / 618 - 12552 / 582, 9);
      let adj = 0;
      for (let h = 0; h < 3; h++) {
        const a = w1.ms.filter((_, i) => w1.hw[i] === h && w1.high[i]), b = w1.ms.filter((_, i) => w1.hw[i] === h && !w1.high[i]);
        adj += ((a.length + b.length) / w1.ms.length) * (avg(a) - avg(b));
      }
      expect(adj).toBeCloseTo(2, 9);
    }
  });
  it('świat 2: efekt całkowity −2,00; plaster i model blisko 0 (ziarna 1–300)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { s2 } = worldsOf(makeEnv(seed, {}));
      expect(s2.total).toBeCloseTo(-2, 9);
      expect(Math.abs(s2.slice.diff)).toBeLessThan(1);
      expect(Math.abs(s2.direct)).toBeLessThan(0.3);
    }
  });
  it('świat 3: korelacja zgłoszonych od −0,70 do −0,56, w całości bliska 0; filtr „i” blisko 0 (ziarna 1–300)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 300; seed++) {
      const d = worldsOf(makeEnv(seed, {}));
      const xs: number[] = [], ys: number[] = [];
      d.rep.forEach((r, i) => { if (r) { xs.push(d.w3.load[i]); ys.push(d.w3.ms[i]); } });
      const c = corrOf(xs, ys);
      expect(d.s3.rep.corr).toBeCloseTo(c, 9);
      expect(c).toBeGreaterThan(-0.705); expect(c).toBeLessThan(-0.555);
      expect(Math.abs(d.s3.all.corr)).toBeLessThan(0.1);
      expect(Math.abs(stats3(d.w3, reportedOf(d.w3, CFG3_TASK)).rep.corr)).toBeLessThan(0.3);
    }
  });
  it('przebieg domyślny: korelacja ok. −0,63, efekt bezpośredni i filtr „i” blisko 0', () => {
    const d = worldsOf(makeEnv(DEFAULT, {}));
    expect(Math.abs(d.s3.rep.corr + 0.63)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(d.s2.slice.diff)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(d.s2.direct)).toBeLessThanOrEqual(0.08);
    expect(Math.abs(stats3(d.w3, reportedOf(d.w3, CFG3_TASK)).rep.corr)).toBeLessThanOrEqual(0.05);
  });
});

it('przeliczenie wzorów inną drogą (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(formulasAt(idx('zaklocajaca'), states, env)[1].result.value).toBeCloseTo(-0.95, 9);
    expect(formulasAt(idx('rachunek'), states, env)[0].result.value).toBeCloseTo(2, 9);
    expect(formulasAt(idx('posrednik'), states, env)[0].result.value).toBeCloseTo(-2, 9);
    expect(formulasAt(idx('posrednik'), states, env)[1].result.value).toBeCloseTo(-2, 9);
    const d = worldsOf(env), xs: number[] = [], ys: number[] = [];
    d.rep.forEach((r, i) => { if (r) { xs.push(d.w3.load[i]); ys.push(d.w3.ms[i]); } });
    const mx = avg(xs), my = avg(ys);
    let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
    expect(Math.abs(formulasAt(idx('zderzak'), states, env)[0].result.value - sxy / sxx)).toBeLessThan(1e-3);
  }
});
it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
  }
});
it('predykcje: nazwane pomyłki zawsze „daleko” (ziarna 1–20)', () => {
  const pl = lesson.steps[idx('zaklocajaca')].predict as PredictTask, pc = lesson.steps[idx('zderzak')].predict as PredictTask;
  const z3 = task('11.5-z3') as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(pl.reveal('przyspieszaja', states[idx('zaklocajaca') + 1], env).verdict).toBe('daleko');
    expect(pl.reveal('spowalniaja', states[idx('zaklocajaca') + 1], env).verdict).toBe('trafione');
    for (const g of [-0.2, -0.1, 0, 0.1, 0.2]) expect(pc.reveal(g, states[idx('zderzak') + 1], env).verdict).toBe('daleko');
    const c = worldsOf(env).s3.rep.corr;
    expect(pc.reveal(Math.round(c * 20) / 20, states[idx('zderzak') + 1], env).verdict).toBe('trafione');
    const st = z3.demo!.init(env);
    for (const g of [-0.6, -0.5]) expect(z3.reveal(g, st, env).verdict).toBe('daleko');
    expect(z3.reveal(0, st, env).verdict).not.toBe('daleko');
  }
});
it('klucze odpowiedzi', () => {
  const z2 = task('11.5-z2') as NumericTask;
  expect(z2.answer).toBeCloseTo(1.32, 9);
  expect(gradeTask(z2, '1,32 ms').correct).toBe(true);
  expect(gradeTask(z2, '1,35').correct).toBe(false);
  expect(gradeTask(z2, '1,38').correct).toBe(false);
  const st = (task('11.5-z1') as CaseStudyTask).stages as ChoiceTask[];
  expect(st.map((s) => s.options.filter((o) => o.correct).map((o) => o.id))).toEqual([['staz'], ['nic-sprzet'], ['sprzet']]);
});
it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const swiat of ['1', '2', '3']) for (const kontrola of [false, true]) for (const n of [300, 3000]) {
    const env = makeEnv(DEFAULT, { swiat, kontrola, n, wplyw: 2, roznica: 60, pamiec: 1, wplyw_pamieci: 2, bezposredni: 0, prog_ladowania: 8, prog_klatki: 24, regula: 'lub' });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${swiat}/${kontrola}/${n}`)).toEqual([]);
  }
  for (const t of lesson.traps) for (const on of [false, true]) {
    const env = makeEnv(DEFAULT, { kontrola: on, tylko: on });
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${on}`)).toEqual([]);
  }
  const z3 = task('11.5-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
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
  const all = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
  for (const t of lesson.tasks.flatMap(all)) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
it('teksty: liczby w krokach przy ziarnie domyślnym', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('zaklocajaca')).toContain('20,62 ms');
  expect(what('zaklocajaca')).toContain('21,57 ms');
  expect(what('zaklocajaca')).toContain('−0,95 ms');
  expect(what('rachunek')).toContain('0,25 × 2,00 + 0,45 × 2,00 + 0,30 × 2,00 = 2,00 ms');
  expect(what('posrednik')).toContain('−2,00 ms');
});

it('poprawki recenzji: definicja zderzaka, role w tabeli przed/po, szum w plastrze', () => {
  expect(findTerm('zderzak')!.definition).toBe('Zmienna, na którą wpływają obie badane zmienne; kontrola albo filtr po niej może stworzyć fałszywy związek między nimi.');
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k7 = idx('przed-po'), what7 = richToPlain(resolveText(lesson.steps[k7].what, states[k7 + 1], env));
  expect(what7).toContain('Skład nie wpływa na build');
  expect(what7).not.toMatch(/skład sprzętu \(zmienna zakłócająca/);
  const table = JSON.stringify(views[k7 + 1].overlays);
  expect(table).toContain('druga droga od wspólnej przyczyny (kalendarza)');
  expect(table).toContain('policzyć awarie i braki logów przed/po');
  expect(table).not.toContain('brać wszystkie sesje');
  const k4 = idx('posrednik'), what4 = richToPlain(resolveText(lesson.steps[k4].what, states[k4 + 1], env));
  const s2 = worldsOf(env).s2, n = s2.slice.nOld + s2.slice.nNew;
  expect(what4).toContain(`w plastrze jest tylko ${n} sesji, a model liczy ze wszystkich`);
});

it('brak strzałki = brak bezpośredniego wpływu (świat 2: build działa przez pamięć, efekt całkowity ≠ 0)', () => {
  expect(findTerm('diagram przyczynowy')!.definition).toContain('brak bezpośredniego wpływu');
  const { states, env } = runSteps(lesson, lesson.defaultSeed!, {}, ANSWERS);
  const what = lesson.steps.map((s, k) => richToPlain(resolveText(s.what, states[k + 1], env))).join(' ');
  expect(what).toContain('brak bezpośredniego wpływu');
  expect(what).not.toMatch(/brak strzałki znaczy brak wpływu/);
  const d = worldsOf(makeEnv(lesson.defaultSeed!, {}));
  expect(Math.abs(d.s2.total)).toBeGreaterThan(0.1);
});
