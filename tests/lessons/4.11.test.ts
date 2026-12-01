import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, FindErrorTask, LiveFormula, Params, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_PERIOD, PREDICT_PLANES, type State } from '../../src/lessons/4.11/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_PERIOD]: 2, [PREDICT_PLANES]: 'ok100' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const text = (k: number, seed = DEFAULT, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)).replace(/ /g, '');
};

// ───────────── niezależne przeliczenie PCG32, RANDU i SplitMix (BigInt / pętle, bez model.ts) ─────────────
const M64 = (1n << 64n) - 1n, MUL = 6364136223846793005n;
const step = (s: bigint, inc: bigint): bigint => (s * MUL + inc) & M64;
const start = (seed: number, stream: number): [bigint, bigint] => {
  const inc = BigInt(2 * stream + 1);
  return [step((step(0n, inc) + BigInt(seed)) & M64, inc), inc];
};
const out = (s: bigint): number => {
  const x = Number((((s >> 18n) ^ s) >> 27n) & 0xffffffffn), r = Number(s >> 59n);
  return ((x >>> r) | (x << (-r & 31))) >>> 0;
};
const runs = (b: number[]): number => b.reduce((n, v, i) => n + (i > 0 && v !== b[i - 1] ? 1 : 0), 1);
function randuShare(xor: boolean, rot: boolean, p: number): number {
  const st: number[] = [1];
  for (let i = 1; i < 30_002; i++) st.push(Number((BigInt(st[i - 1]) * 65539n) % 2147483648n));
  const t = st.map((s) => {
    const x = xor ? ((s >>> 7) ^ s) >>> 0 : s;
    let v = (x >>> p) & 0xffff;
    if (rot) { const r = s >>> 27; v = ((v >>> r) | (v << ((16 - r) % 16))) & 0xffff; }
    return v / 65536;
  });
  let near = 0;
  for (let i = 0; i + 2 < t.length; i++) { const v = 9 * t[i] - 6 * t[i + 1] + t[i + 2]; if (Math.abs(v - Math.round(v)) < 0.01) near++; }
  return near / (t.length - 2);
}

describe('liczby ze specyfikacji', () => {
  it('PCG32(42, 54): stan, rozpisanie wyjścia, kolejne wyniki, serie', () => {
    let [s, inc] = start(42, 54);
    expect(s).toBe(0x185706b82c2e03f8n);
    expect(inc).toBe(109n);
    expect(s >> 59n).toBe(3n);
    const o: number[] = [], sb: number[] = [], ob: number[] = [];
    for (let i = 0; i < 10_000; i++) { sb.push(Number(s & 1n)); const v = out(s); o.push(v); ob.push(v & 1); s = step(s, inc); }
    expect(o.slice(0, 6)).toEqual([0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e]);
    expect(runs(sb)).toBe(10_000);
    expect(runs(ob)).toBe(5007);
    expect(ob.reduce((a, b) => a + b, 0)).toBe(4900);
    const t = text(idx('obrot'));
    expect(t).toContain('0xA15C02B7');
    expect(t).toContain('5007 serii');
    expect(text(idx('xor'))).toContain('0x00000615C1AE0B0B XOR 0x185706B82C2E03F8 = 0x185700ADED8008F3');
    expect(text(idx('gora'))).toContain('0x0AE015BD');
  });
  it('model RANDU: 100% / 2,26% / 2,18% / 2,19%, a samo obcięcie zawsze 100%', () => {
    const t = text(idx('plaszczyzny'));
    for (const [xor, rot, shown] of [[false, false, '100,00%'], [false, true, '2,26%'], [true, false, '2,18%'], [true, true, '2,19%']] as const) {
      expect(randuShare(xor, rot, 11)).toBeCloseTo(Number(shown.replace(',', '.').replace('%', '')) / 100, 4);
      expect(t).toContain(shown);
    }
    expect(randuShare(false, false, 15)).toBe(1);
  });
  it('SplitMix64: ziarna 0–3 → 34, 24, 30 różnych lampek', () => {
    const sm = (k: bigint): bigint => {
      let z = (k + 0x9e3779b97f4a7c15n) & M64;
      z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & M64;
      z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & M64;
      return z ^ (z >> 31n);
    };
    const w = [0n, 1n, 2n, 3n].map(sm);
    expect(w[0]).toBe(0xe220a8397b1dcdafn);
    const pc = (x: bigint): number => x.toString(2).split('').filter((c) => c === '1').length;
    expect([pc(w[0] ^ w[1]), pc(w[1] ^ w[2]), pc(w[2] ^ w[3])]).toEqual([34, 24, 30]);
    expect(text(idx('splitmix'))).toContain('34, 24 i 30 z 64');
  });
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

it('strumienie: korelacja o tym samym ziarnie wyraźna, po streamSeed znika (8 ziaren)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 1, 2, 7, 100, 999, 12345, 400000]) {
    const t = text(idx('strumienie'), seed);
    const [raw, mixed] = [...t.matchAll(/wynosi (−?\d+,\d+)/g)].map((m) => Number(m[1].replace('−', '-').replace(',', '.')));
    expect(raw, `ziarno ${seed}`).toBeGreaterThan(0.2);
    expect(Math.abs(mixed), `ziarno ${seed}`).toBeLessThan(0.1);
  }
});

it('predykcje: typowe pomyłki „daleko”', () => {
  const p1 = lesson.steps[idx('wada')].predict as PredictTask, p2 = lesson.steps[idx('plaszczyzny')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(p1.reveal(2, states[idx('wada') + 1], env).verdict).toBe('trafione');
  expect(p1.reveal(2 ** 64, states[idx('wada') + 1], env).verdict).toBe('daleko');
  expect(p2.reveal('ok2', states[idx('plaszczyzny') + 1], env).verdict).toBe('daleko');
  const z3 = task('4.11-z3') as PredictTask;
  const r = z3.reveal(z3.samples.correct, {}, env);
  expect(r.verdict).toBe('trafione');
  expect(z3.reveal(10_000, {}, env).verdict).toBe('daleko');
});

it('klucze odpowiedzi', () => {
  const z1 = task('4.11-z1') as ChoiceTask;
  expect(z1.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['gora']);
  const z2 = task('4.11-z2') as NumericTask;
  expect(z2.answer).toBe(20);
  expect(gradeTask(z2, '20').correct).toBe(true);
  for (const w of ['10', '163', '3']) expect(gradeTask(z2, w).correct).toBe(false);
  const z5 = task('4.11-z5') as FindErrorTask;
  expect(z5.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['b', 'c']);
  // zadanie 3: inny strumień niż kroki — prawda liczona niezależnie
  let [s, inc] = start(42, 7);
  const b: number[] = [];
  for (let i = 0; i < 10_000; i++) { b.push(out(s) & 1); s = step(s, inc); }
  expect((task('4.11-z3') as PredictTask).samples.correct).toBe(runs(b));
});

it('manipulacja: check na całej siatce ustawień', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const z4 = task('4.11-z4') as ManipulationTask;
  for (const xor of [false, true]) for (const rot of [false, true]) for (let p = 0; p <= 15; p++) {
    const env = makeEnv(DEFAULT, { xor, rot, p });
    const ok = z4.check(z4.demo.init(env), env).ok;
    const expected = Number(xor) + Number(rot) === 1 && randuShare(xor, rot, p) < 0.03;
    expect(ok, `xor=${xor} rot=${rot} p=${p}`).toBe(expected);
    if (rot && !xor) expect(ok).toBe(true);   // sam obrót działa przy każdym p
  }
});

it('manipulacja: wyjaśnienie i podpowiedź zgodne z check (sam XOR tylko przy oknie w środku)', () => {
  const z4 = task('4.11-z4') as ManipulationTask;
  const okP = Array.from({ length: 16 }, (_, p) => p).filter((p) => randuShare(true, false, p) < 0.03);
  // przedział ciągły w środku: ani dół, ani góra nie zaliczają
  expect(okP[0]).toBeGreaterThan(0);
  expect(okP[okP.length - 1]).toBeLessThan(15);
  expect(okP.length).toBe(okP[okP.length - 1] - okP[0] + 1);
  const expl = richToPlain(z4.explanation);
  expect(expl).toContain(`p od ${okP[0]} do ${okP[okP.length - 1]}`);
  expect(expl).not.toContain('gdy okno nie sięga');
  expect(richToPlain(z4.hints[2])).toContain(`p = 0–${okP[0] - 1}`);
});

it('teksty poprawione po recenzji: XOR w zadaniu 1, okres 2^32, etap płaszczyzn', () => {
  const z1 = task('4.11-z1') as ChoiceTask;
  const xorWhy = z1.options.find((o) => o.id === 'xor')!.why;
  expect(xorWhy).toContain('lampka 0 XOR lampka 18');
  expect(xorWhy).toContain('2^19');
  expect(z1.hints[2]).not.toContain('nadal słabe');
  const p1 = lesson.steps[idx('wada')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect(p1.reveal(2 ** 32, states[idx('wada') + 1], env).comment).not.toContain('okres całego stanu');
  expect(resolveText(lesson.steps[idx('plaszczyzny')].why, states[idx('plaszczyzny') + 1], env)).not.toContain('Drugi etap');
  expect(resolveText(lesson.steps[idx('odpowiedz')].why, states[idx('odpowiedz') + 1], env)).toContain(`kroki ${idx('xor') + 1}–`);
  expect(formulasAt(idx('splitmix'), states, env).map((f) => f.result.text)).toEqual(['34', '24', '30']);
});

it('pułapki: liczby pokazów', () => {
  const [t1, t2, t3] = lesson.traps;
  const sh = (d: typeof t1.demo, params: Record<string, string | boolean>): number => {
    const env = makeEnv(DEFAULT, params);
    return d!.readouts!(d!.init(env), env)[0].value!;
  };
  expect(sh(t1.demo, { zrodlo: 'randu' })).toBe(1);
  expect(sh(t1.demo, { zrodlo: 'silnik' })).toBeLessThan(0.04);
  expect(sh(t1.demo, { zrodlo: 'pcg' })).toBeLessThan(0.04);
  expect(sh(t2.demo, { etap: 'obciecie' })).toBe(1);
  expect(sh(t2.demo, { etap: 'obrot' })).toBeLessThan(0.03);
  expect(sh(t2.demo, { etap: 'xor' })).toBeGreaterThan(0.1);
  expect(sh(t3.demo, { mieszaj: false })).toBeGreaterThan(0.2);
  expect(Math.abs(sh(t3.demo, { mieszaj: true }))).toBeLessThan(0.1);
});

it('piaskownica: domyślnie te same liczby co kroki; RANDU bez mieszania 100%', () => {
  const sb = lesson.sandbox, env = makeEnv(DEFAULT, {});
  const r = sb.readouts!(sb.init(env), env);
  expect(r.find((x) => x.label === 'wynik')!.text.replace(/ /g, '')).toBe('0xA15C02B7');
  expect(r.find((x) => x.label.startsWith('serie'))!.value).toBe(5007);
  const e2 = makeEnv(DEFAULT, { zrodlo: 'randu', xsh: 0, p: 11, rot: false });
  expect(sb.readouts!(sb.init(e2), e2).find((x) => x.label === 'trójki przy płaszczyznach')!.value).toBe(1);
});

it('podpisy w kadrze: kroki (3 ziarna × przełączniki), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const params of [{ xor: true, rot: false }, { xor: true, rot: true }]) {
    const v = runSteps(lesson, DEFAULT, params, ANSWERS).views[idx('plaszczyzny') + 1];
    expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, JSON.stringify(params))).toEqual([]);
  }
  for (const params of [{}, { zrodlo: 'randu', p: 32, xsh: 31, rot: false }, { zrodlo: 'pcg', p: 0, xsh: 0, strumien: 0 }] as Params[]) {
    const env = makeEnv(DEFAULT, params);
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  const trapParams = [[{ zrodlo: 'randu' }, { zrodlo: 'silnik' }, { zrodlo: 'pcg' }], [{ etap: 'obciecie' }, { etap: 'xor' }, { etap: 'obrot' }], [{ mieszaj: false }, { mieszaj: true }]];
  lesson.traps.forEach((t, i) => trapParams[i].forEach((p) => {
    const env = makeEnv(DEFAULT, p);
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
  }));
  for (const t of lesson.tasks) {
    const demo = 'demo' in t ? t.demo : undefined;
    if (!demo) continue;
    const env = makeEnv(DEFAULT, {});
    expect(labelProblems(demo.view(demo.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
  }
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
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints);
  for (const t of texts) for (const m of t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['pcg', 'obrót zależny od stanu', 'strumień generatora', 'splitmix']) expect(findTerm(id)?.lessons).toContain('4.11');
});

it('ściąga SQL: korelacja strumieni po przebiegach na jednej pozycji, nie po kolejnych losowaniach', () => {
  const q = lesson.sheet.sql.find((s) => s.title.includes('skorelowane'))!;
  expect(q.code).toContain('a.przebieg = b.przebieg AND a.nr_losowania = b.nr_losowania');
  expect(q.code).toContain('GROUP BY a.nr_losowania');
  expect(q.note).not.toMatch(/0,3/);
  expect(q.note).toContain('tej wady nie pokazuje');
});
