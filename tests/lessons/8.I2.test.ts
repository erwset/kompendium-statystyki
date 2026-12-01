/**
 * Lekcja 8.I2 „Test log-rank” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (scipy.stats.logrank na danych 8 + 8; przeliczone w Pythonie).
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { PREDICT_SMALL } from '../../src/lessons/8.I2/lesson';
import { S_A, S_B, T_A, T_B, E_A, E_B } from '../../src/lessons/8.I2/model';
import { M_ANSWER } from '../../src/lessons/8.I2/tasks';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const SCIPY = { z: 1.6485385878805943, p: 0.09924219902700257, E: 3.657967032967033, V: 2.0183095422587183 };
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_SMALL]: 'nie' };
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;

/** Log-rank liczony inną drogą: pętla po dniach z odejściem (bez funkcji lekcji). */
function logrank(tA: number[], eA: number[], tB: number[], eB: number[]): { O: number; E: number; V: number; z: number } {
  const days = [...new Set([...tA.filter((_, i) => eA[i] === 1), ...tB.filter((_, i) => eB[i] === 1)])].sort((a, b) => a - b);
  let O = 0, E = 0, V = 0;
  for (const t of days) {
    const na = tA.filter((x) => x >= t).length, nb = tB.filter((x) => x >= t).length;
    const da = tA.filter((x, i) => x === t && eA[i] === 1).length, d = da + tB.filter((x, i) => x === t && eB[i] === 1).length;
    const n = na + nb;
    O += da; E += (d * na) / n; if (n > 1) V += (d * na * nb * (n - d)) / (n * n * (n - 1));
  }
  return { O, E, V, z: (O - E) / Math.sqrt(V) };
}

describe('8.I2: liczby', () => {
  it('mały przykład = scipy; teksty kroków mają liczby specyfikacji', () => {
    const r = logrank([...T_A], [...E_A], [...T_B], [...E_B]);
    expect(r.z).toBeCloseTo(SCIPY.z, 10);
    expect(r.E).toBeCloseTo(SCIPY.E, 10);
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const text = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    expect(text('oczekiwane')).toContain('= 2 × 7 / 15 = 0,933.');
    expect(text('suma')).toContain('= 3,658.');
    expect(text('suma')).toContain('6 − 3,658 = 2,342.');
    expect(text('z-p')).toContain('2,342 / 1,421 = 1,65;');
    expect(text('z-p')).toContain('= 0,099.');
    const why = richToPlain(resolveText(lesson.steps[idx('z-p')].why, states[idx('z-p') + 1], env));
    expect(why).toContain('1,64 w v1.5 i 0,63 w v1.6');
  });

  it('wielkość efektu: stosunki O/E z trzema miejscami, iloraz z pokazanych liczb (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      const k = idx('efekt');
      const fs = lesson.steps[k].formulas!(states[k + 1], env);
      const [a, b, ratio] = fs;
      const ra = Number(a.result.text.replace(',', '.')), rb = Number(b.result.text.replace(',', '.'));
      expect(a.result.text).toMatch(/^\d,\d{3}$/);
      expect(ratio.result.text).toBe((Math.round((rb / ra) * 1000) / 1000).toFixed(3).replace('.', ','));
      const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
      expect(what).toContain(`to ok. ${(Math.round((rb / ra) * 100) / 100).toFixed(2).replace('.', ',')} ryzyka`);
    }
  });

  it('symulacja: własny tekst o założeniu tasowania (różne okna), wielka litera', () => {
    const { env, states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('symulacja');
    const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    const why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
    expect(what).toMatch(/^Tasowanie etykiet buildów: 1.000 razy losowo przestawiamy/); // separator tysięcy: twarda spacja
    expect(why).toContain('Tu okna są różne (40 i 20 dni)');
    expect(why).not.toContain('któreś założenie nie stoi');
  });

  it('piaskownica: dzień za najdłuższą obserwacją grupy — „—” zamiast liczby, krzywa urwana', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), windowB: 10 });
    const st = sb.init(env) as { a: { times: number[] }; b: { times: number[] } };
    const r = sb.readouts!(st as never, env);
    const d14 = r.find((x) => x.label === 'przetrwanie w dniu 14')!;
    expect(Math.max(...st.b.times)).toBeLessThan(14);
    expect(d14.text).toMatch(/^\d+% i — \(v1\.6 obserwowana najwyżej \d+,\d dnia\)$/);
    const lines = sb.view(st as never, env).actors.find((a) => a.id === 'pias-km-krzywe');
    if (!lines || lines.kind !== 'lines') throw new Error('brak krzywych');
    const maxX = (key: string): number => Math.max(...lines.series.find((x) => x.key === key)!.points.map((q) => q[0]));
    expect(maxX('kmB')).toBeLessThan(maxX('kmA'));
    // ustawienia domyślne: obie liczby w dniu 14 są liczbami
    const env0 = makeEnv(DEFAULT, defaultParams(sb.params));
    expect(sb.readouts!(sb.init(env0), env0).find((x) => x.label === 'przetrwanie w dniu 14')!.text).toMatch(/^\d+% i \d+%$/);
  });

  it('pułapka 2: „p < 0,001” bez podwójnego znaku przy wielu bliźniakach', () => {
    const small = lesson.traps[1].demo!;
    const k = small.params[0].values!.at(-1)!;
    const env = makeEnv(DEFAULT, { k });
    const v = small.view(small.init(env), env);
    const lab = v.actors.find((a) => a.id === 'p2-podpisy');
    const text = lab && lab.kind === 'labels' ? lab.items[0].text : '';
    expect(text).toContain('p < 0,001');
    expect(text).not.toContain('= <');
  });

  it('kohorty: wynik karty = log-rank liczony pętlą (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const d = states[0].data;
      const r = logrank(d.a.times, d.a.events, d.b.times, d.b.events);
      expect(states[0].result.statistic).toBeCloseTo(r.z, 9);
    }
  });

  it('przebieg domyślny: p kohort między 0,005 a 0,03, krzywa 1.6 wyżej w dniu 7', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(states[0].result.pValue).toBeGreaterThan(0.005);
    expect(states[0].result.pValue).toBeLessThan(0.03);
    const t = richToPlain(resolveText(lesson.question, states[0], env));
    expect(t).toContain('66,5%');
    expect(t).toContain('42,5%');
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(60);
  });

  it('symulacja (tasowanie etykiet) bliska wzorowi', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const sim = states[states.length - 1].sim!;
    expect(sim.pValue).toBeGreaterThan(0.008);
    expect(sim.pValue).toBeLessThan(0.045);
  });

  it('predykcja kroku 2: „tak” jest daleko, „nie” trafione', () => {
    const p = lesson.steps[idx('maly')].predict as PredictTask;
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(p.reveal('tak', states[idx('z-p') + 1], env).verdict).toBe('daleko');
    expect(p.reveal('nie', states[idx('z-p') + 1], env).verdict).toBe('trafione');
  });
});

describe('8.I2: układ i animacja', () => {
  it('nakładka mieści się i nic nie leży pod nią', () => {
    for (const seed of [DEFAULT, 2, 12345]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });
  it('podpisy w kadrze: kroki, piaskownica na skrajach, pułapki, zadania', () => {
    for (const seed of [DEFAULT, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    for (const over of [{}, { n: 8, sheet: true }, { n: 1000, cross: true, m: 2.5, windowB: 10, risk: 1.5, holiday: 1.5 }] as Array<Record<string, number | boolean>>) {
      const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), ...over });
      expect(labelProblems(sb.view(sb.init(env), env) as SceneSpec, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
    }
    for (const trap of lesson.traps) for (const v of trap.demo!.params[0].values ?? [0, 1]) {
      const env = makeEnv(DEFAULT, { ...defaultParams(trap.demo!.params), [trap.demo!.params[0].id]: v });
      expect(labelProblems(trap.demo!.view(trap.demo!.init(env), env) as SceneSpec, AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${v}`)).toEqual([]);
    }
    const p = task<PredictTask>('8.I2-z4');
    for (const v of [0, 1]) {
      const env = makeEnv(DEFAULT, { dlugie: v });
      expect(labelProblems(p.demo!.view(p.demo!.init(env), env) as SceneSpec, AREA.zadania.W, AREA.zadania.H, `z4/${v}`)).toEqual([]);
    }
  });
  it('animacja kurtyny: ciągłość i klatka < 8 ms', () => {
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const k = idx('oczekiwane');
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) lesson.steps[k].animate!.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
});

describe('8.I2: zadania i pułapki', () => {
  it('zadanie 1: nadwyżka 1,18, pomyłki 1,00 / 3 / 1,63', () => {
    const t = task<NumericTask>('8.I2-z1');
    expect(t.answer).toBeCloseTo(3 - (0.5 + 8 / 9 + 3 / 7), 10);
    expect(t.mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([1, 3, 1.63]);
    expect(gradeTask(t, '1,18').correct).toBe(true);
    expect(gradeTask(t, '1,63').correct).toBe(false);
  });

  it(`zadanie 3: odpowiedź ${M_ANSWER} na kilku ziarnach`, { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.I2-z3');
    const values = t.demo.params[0].values!;
    for (const seed of [DEFAULT, 1, 2]) {
      const ok = values.map((m) => {
        const env = makeEnv(seed, { m });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual(values.map((m) => m === M_ANSWER));
    }
  });

  it('zadanie 4: arkusz rośnie wyraźnie, krzywa w dniu 7 prawie stoi (ziarna 1–8)', () => {
    const p = task<PredictTask>('8.I2-z4');
    for (let seed = 1; seed <= 8; seed++) {
      const env = makeEnv(seed, { dlugie: 0 });
      const s = p.demo!.init(env) as { short: { times: number[]; events: number[] }; long: { times: number[]; events: number[] } };
      const left = (x: { events: number[] }): number => x.events.reduce((a, b) => a + b, 0) / x.events.length;
      const r = p.demo!.readouts!(s, env);
      expect(left(s.long) - left(s.short), `ziarno ${seed}`).toBeGreaterThan(0.08);
      const km = r[1].text.split(' / ').map((x) => Number(x.replace('%', '')));
      expect(Math.abs(km[1] - km[0]), `ziarno ${seed}`).toBeLessThan(((left(s.long) - left(s.short)) * 100) / 2);
      expect(gradePredict(p, 'arkusz', s, env).correct).toBe(true);
      expect(gradePredict(p, 'obie-bez', s, env).correct).toBe(false);
    }
  });

  it('pułapki: święta dają około połowy alarmów, bez świąt blisko 5%; powielanie nie zmienia ilorazu O/E', () => {
    const [holiday, small] = lesson.traps;
    for (const seed of [DEFAULT, 2]) {
      const on = holiday.demo!.init(makeEnv(seed, { swieta: 1 })) as { rate: number };
      const off = holiday.demo!.init(makeEnv(seed, { swieta: 0 })) as { rate: number };
      expect(on.rate).toBeGreaterThan(0.4);
      expect(on.rate).toBeLessThan(0.65);
      expect(off.rate).toBeLessThan(0.1);
    }
    const ps = [1, 25].map((k) => {
      const env = makeEnv(DEFAULT, { k });
      return small.demo!.readouts!(small.demo!.init(env), env);
    });
    expect(ps[0][1].text).toBe(ps[1][1].text);
    expect(ps[1][3].value!).toBeLessThan(0.001);
    expect(S_A.times.length + S_B.times.length).toBe(16);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
});
