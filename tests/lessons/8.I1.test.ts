/**
 * Lekcja 8.I1 „Krzywa Kaplana–Meiera” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wzorce: scipy.stats.ecdf(CensoredData) na 12 graczach (0,917 / 0,833 / 0,741 / 0,635 / 0,508 / 0,339;
 * przedział log-log w dniu 7: 0,2887–0,8470), zadanie 1 i pomyłki z numpy (docs/specs/8.I1.md).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_DROP } from '../../src/lessons/8.I1/lesson';
import { E12, T12, kmTable, pointAt } from '../../src/lessons/8.I1/model';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
type St = ReturnType<typeof lesson.setup>;
const stepText = (states: St[], env: ReturnType<typeof makeEnv>, id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));

describe('8.I1: liczby', () => {
  it('12 graczy: wiersze, mediana i przedział = scipy', () => {
    const rows = kmTable({ times: [...T12], events: [...E12] });
    expect(rows.map((r) => r.time)).toEqual([2, 3, 5, 7, 10, 12]);
    expect(rows.map((r) => r.atRisk)).toEqual([12, 11, 9, 7, 5, 3]);
    expect(rows.map((r) => r.censoredAfter)).toEqual([0, 1, 1, 1, 1, 2]);
    expect(rows.map((r) => Math.round(r.survival * 1000) / 1000)).toEqual([0.917, 0.833, 0.741, 0.635, 0.508, 0.339]);
    const p = pointAt({ times: [...T12], events: [...E12] }, 7);
    expect(p.lower).toBeCloseTo(0.2887326561438051, 9);
    expect(p.upper).toBeCloseTo(0.8469550915545572, 9);
  });

  it('kluczowe liczby specyfikacji w tekstach kroków', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    expect(stepText(states, env, 'naiwnie-odszedl')).toContain('6 / 12 = 50%.');
    expect(stepText(states, env, 'naiwnie-wyrzuc')).toContain('6 / 10 = 60%.');
    expect(stepText(states, env, 'lancuch')).toContain('1 − 1 / 12 = 0,917.');
    expect(stepText(states, env, 'iloczyn')).toContain('11 / 12 × 10 / 11 × 8 / 9 × 6 / 7 = 0,635.');
    expect(stepText(states, env, 'urwani')).toContain('jest ich 7, nie 8');
    expect(stepText(states, env, 'urwani')).toContain('dzień 12.');
  });

  it('przeliczenie inną drogą: odsetek kohorty w dniu 7 pętlą (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed);
      const { times, events } = states[0].data.cohort;
      const ev = [...new Set(times.filter((_, i) => events[i] === 1 && times[i] <= 7))].sort((a, b) => a - b);
      let s = 1;
      for (const t of ev) {
        const n = times.filter((x) => x >= t).length;
        const d = times.filter((x, i) => x === t && events[i] === 1).length;
        s *= 1 - d / n;
      }
      expect(states[0].result.estimate).toBeCloseTo(s, 12);
    }
  });

  it('przebieg domyślny: 140–165 urwanych, odsetek w dniu 7 w 0,49–0,56, arkusze poniżej', () => {
    const { states } = runSteps(lesson, DEFAULT);
    const c = states[0].data.cohort;
    const cens = c.events.filter((e) => e === 0).length;
    expect(cens).toBeGreaterThanOrEqual(140);
    expect(cens).toBeLessThanOrEqual(165);
    const km = states[0].result.estimate!;
    expect(km).toBeGreaterThan(0.49);
    expect(km).toBeLessThan(0.56);
    const alive = c.times.filter((t) => t > 7).length;
    expect(alive / c.times.length).toBeLessThan(km - 0.05);
  });

  it('pokazane składniki dają pokazany wynik (ziarna 1–5 i domyślne)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (const seed of [1, 2, 3, DEFAULT, 5]) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(40);
  });

  it('bootstrap: przedział bliski Greenwoodowi', () => {
    for (const seed of [DEFAULT, 2]) {
      const { states } = runSteps(lesson, seed);
      const last = states[states.length - 1];
      const iv = last.sim!.interval!;
      expect(Math.abs(iv.lower - last.result.ci!.lower)).toBeLessThan(0.02);
      expect(Math.abs(iv.upper - last.result.ci!.upper)).toBeLessThan(0.02);
    }
  });
});

describe('8.I1: układ', () => {
  it('nakładka w rezerwie, nic pod nią (kroki i klatki animacji)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 12345]) runSteps(lesson, seed).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const base = defaultParams(sb.params);
    for (const p of [base, { ...base, day: 30 }, { ...base, day: 1, n: 2000 }, { ...base, n: 12, window: 60 }, { ...base, method: 'lost' }, { ...base, window: 7, shape: 2 }]) {
      const env = makeEnv(DEFAULT, p);
      expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      for (const on of [false, true]) {
        const env = makeEnv(DEFAULT, { ...defaultParams(d.params), utrata: on, narazeni: on });
        expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${on}`)).toEqual([]);
      }
    }
    const z4 = task<PredictTask>('8.I1-z4');
    for (const later of [false, true]) {
      const env = makeEnv(DEFAULT, { later });
      expect(labelProblems(z4.demo!.view(z4.demo!.init(env), env) as SceneSpec, AREA.zadania.W, AREA.zadania.H, `z4/${later}`)).toEqual([]);
    }
  });

  it('animacje kurtyny: klatka < 8 ms', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
  });
});

describe('8.I1: zadania i predykcje', () => {
  it('zadanie 1: 0,583 i pomyłki ze specyfikacji', () => {
    const t = task<NumericTask>('8.I1-z1');
    expect(t.answer).toBeCloseTo(0.875 * (5 / 6) * (4 / 5), 12);
    expect(t.mistakes!.map((m) => Math.round(m.value * 1000) / 1000)).toEqual([0.375, 0.5, 0.547, 0.625]);
    expect(gradeTask(t, '0,583').correct).toBe(true);
    expect(gradeTask(t, '0,547').correct).toBe(false);
  });

  it('zadanie 3: odpowiedź 20% na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.I1-z3');
    for (const seed of [DEFAULT, 2, 3]) {
      const ok = [0, 0.1, 0.2, 0.3, 0.5].map((v) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), utrata: v });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual([false, false, true, false, false]);
    }
  });

  it('zadanie 4: odsetek z krzywej prawie się nie zmienia, arkusz rośnie (ziarna 1–8)', () => {
    const t = task<PredictTask>('8.I1-z4');
    for (let seed = 1; seed <= 8; seed++) {
      const env = makeEnv(seed, { later: false });
      const st = t.demo!.init(env);
      const r = t.demo!.readouts!(st, env);
      expect(Math.abs(r[0].value! - r[1].value!)).toBeLessThan(0.03);
      expect(r[3].value! - r[2].value!).toBeGreaterThan(0.06);
      expect(t.reveal('stala', st, env).verdict).toBe('trafione');
      expect(t.reveal('wzrosnie', st, env).verdict).toBe('daleko');
    }
  });

  it('zadanie 4: przy późniejszym eksporcie arkusz i krzywa dają tę samą liczbę, komentarz to wyjaśnia (ziarna 1–5)', () => {
    const t = task<PredictTask>('8.I1-z4');
    for (let seed = 1; seed <= 5; seed++) {
      const env = makeEnv(seed, { later: true });
      const st = t.demo!.init(env);
      const r = t.demo!.readouts!(st, env);
      expect(r[1].value!).toBeCloseTo(r[3].value!, 12);
      for (const a of ['stala', 'wzrosnie', 'spadnie']) expect(t.reveal(a, st, env).comment).toContain('nikt nie jest urwany przed dniem 7 i arkusz oraz krzywa liczą wtedy dokładnie to samo.');
    }
  });

  it('piaskownica: przy 0 narażonych „brak danych” zamiast liczby, krzywa urwana na najdłuższej obserwacji', () => {
    const sb = lesson.sandbox;
    const base = defaultParams(sb.params);
    for (const p of [{ ...base, day: 30 }, { ...base, window: 7 }]) {
      const env = makeEnv(DEFAULT, p);
      const st = sb.init(env);
      const r = sb.readouts!(st, env);
      const atRisk = r.find((x) => x.label === 'narażeni')!.value!;
      const last = Math.max(...(st as { obs: { times: number[] } }).obs.times);
      if (atRisk === 0) {
        expect(r[0].text).toContain('brak danych — nikt nie jest obserwowany tak długo (najdłuższa obserwacja: ');
        expect(r[0].value).toBeUndefined();
        expect(r[1].text).toBe('—');
      } else expect(r[0].text).toMatch(/%$/);
      const line = sb.view(st, env).actors.find((a) => a.id === 'krzywa');
      if (!line || line.kind !== 'lines') throw new Error('brak krzywej');
      const maxX = (key: string): number => Math.max(...line.series.find((x) => x.key === key)!.points.map((q) => q[0]));
      expect(last).toBeLessThan(30);
      expect(maxX('km')).toBeLessThan(maxX('prawda') - 1e-6); // prawda sięga końca osi, krzywa — najdłuższej obserwacji
    }
    // ziarno domyślne, dzień 30: nikt nie jest obserwowany tak długo
    const env = makeEnv(DEFAULT, { ...base, day: 30 });
    expect(sb.readouts!(sb.init(env), env)[0].text).toContain('brak danych');
  });

  it('krok „świat bez efektu”: pytanie dwustronne, p jako pole obu ogonów', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const t = stepText(states, env, 'swiat');
    expect(t).toContain('czy tydzień zostaje dokładnie połowa nowych graczy, czy inny odsetek?');
    expect(t).toContain('wartość p (pole obu ogonów) = ');
    expect(t).not.toContain('co najmniej połowa');
  });

  it('predykcja w kroku 3: „taki sam” jest daleko, „niższy” trafione', () => {
    const p = lesson.steps[idx('naiwnie-wyrzuc')].predict!;
    expect(p.id).toBe(PREDICT_DROP);
    const { states, env } = runSteps(lesson, DEFAULT);
    expect(p.reveal('prawdziwy', states[idx('iloczyn') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('nizszy', states[idx('iloczyn') + 1], env).verdict).toBe('trafione');
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), s.predict?.prompt ?? ''));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
