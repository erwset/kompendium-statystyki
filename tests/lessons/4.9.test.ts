import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradePredict, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_PERIOD, type State } from '../../src/lessons/4.9/lesson';
import { simulateFarm } from '../../src/lessons/4.9/model';
import { sandbox, type SandboxState } from '../../src/lessons/4.9/sandbox';
import { Xoroshiro128Plus, Xoshiro256StarStar, seedXoroshiro128 } from '../../src/stats/generators';
import { Rng } from '../../src/stats/rng';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_PERIOD]: 'sek' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const run = () => runSteps(lesson, DEFAULT, {}, ANSWERS);
const sbx = (params: Params, seed = DEFAULT): { s: SandboxState; env: ReturnType<typeof makeEnv> } => {
  const env = makeEnv(seed, { ...defaultParams(sandbox.params), ...params });
  return { s: sandbox.init(env), env };
};

// ───────────────────────────── niezależny rachunek ─────────────────────────────
const YEAR = 365.25 * 86400, RATE = 1e9, PIECE = RATE * 86400, N = 1000;
const periodOf = (k: number): number => 2 ** k - 1;
const pairsRef = (n: number, piece: number, k: number): number => (n * (n - 1) * piece) / periodOf(k);
const M64 = (1n << 64n) - 1n;
const rot = (x: bigint, k: number): bigint => ((x << BigInt(k)) | (x >> BigInt(64 - k))) & M64;
type W4 = [bigint, bigint, bigint, bigint];
function refStep(s: W4): { s: W4; out: bigint } {
  let [s0, s1, s2, s3] = s;
  const out = (rot((s1 * 5n) & M64, 7) * 9n) & M64, t = (s1 << 17n) & M64;
  s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3; s2 ^= t; s3 = rot(s3, 45);
  return { s: [s0, s1, s2, s3], out };
}
const SUPD: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' };
/** Napis z liczbą (zwykłą, „a × 10ᵇ” albo „10ᵇ”) → log10 i liczba miejsc mantysy. */
function lgOf(text: string): { lg: number; decimals: number; mant: number } {
  const t = text.replace(/^\(|\)$/g, '');
  let m = /^(\d+(?:,\d+)?) × 10([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)/.exec(t);
  if (m) { const e = Number([...m[2]].map((c) => SUPD[c]).join('')), a = parseNumber(m[1])!; return { lg: Math.log10(a) + e, decimals: (m[1].split(',')[1] ?? '').length, mant: a }; }
  m = /^10([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)/.exec(t);
  if (m) return { lg: Number([...m[1]].map((c) => SUPD[c]).join('')), decimals: 0, mant: 1 };
  const minus = /^([\d  ]+) − 1$/.exec(t);
  if (minus) return lgOf(String(parseNumber(minus[1])! - 1));
  const num = /^[\d ]+(?:,\d+)?/.exec(t)!;
  const v = parseNumber(num[0])!;
  return { lg: v === 0 ? -Infinity : Math.log10(v), decimals: (num[0].split(',')[1] ?? '').length, mant: v };
}
/** Wynik wzoru policzony z POKAZANYCH składników (× i /) zgadza się z pokazanym wynikiem (do zaokrąglenia). */
function expectChain(f: LiveFormula, where: string): void {
  const toks = f.expr.map((t) => (typeof t === 'string' ? t : t.text));
  let lg = lgOf(toks[0]).lg;
  for (let i = 1; i < toks.length; i += 2) lg += toks[i] === '×' ? lgOf(toks[i + 1]).lg : -lgOf(toks[i + 1]).lg;
  const r = lgOf(f.result.text);
  if (r.lg === -Infinity || lg === -Infinity) { expect(lg === r.lg, `${where}: ${formulaText(f)}`).toBe(true); return; }
  const rel = (0.5 * 10 ** -r.decimals) / (r.decimals > 0 || r.mant > 1 ? r.mant : 1) + 3e-3;
  expect(Math.abs(10 ** (lg - r.lg) - 1), `${where}: ${formulaText(f)}`).toBeLessThanOrEqual(rel);
}
const sceneBlocks = (v: SceneSpec, id: string) => (v.actors.find((a) => a.kind === 'blocks' && a.id === id) as { items: Array<{ key: string; color: string; opacity?: number }> }).items;

describe('liczby lekcji (przeliczenie inną drogą)', () => {
  it('okresy, czasy i pary z niezależnego rachunku (zgodne z wyliczeniem w Pythonie)', () => {
    expect(PIECE).toBe(8.64e13);
    expect(periodOf(32) / RATE).toBeCloseTo(4.294967295, 9);
    expect(periodOf(64) / RATE / YEAR).toBeCloseTo(584.54, 1);
    expect(periodOf(128) / RATE / YEAR / 1e22).toBeCloseTo(1.0783, 3);
    expect(periodOf(256) / RATE / YEAR / 1e60).toBeCloseTo(3.669, 2);
    expect(periodOf(128) / (N * RATE) / YEAR / 1e19).toBeCloseTo(1.0783, 3);
    expect(pairsRef(N, PIECE, 64)).toBeCloseTo(4.6791, 3);
    expect(pairsRef(N, PIECE, 128) / 1e-19).toBeCloseTo(2.5365, 3);
    expect(pairsRef(N, PIECE, 256) / 1e-58).toBeCloseTo(7.454, 2);
    expect(periodOf(128) / (1.38e10 * YEAR * RATE) / 1e11).toBeGreaterThan(1);
    expect(Math.floor(19937 * Math.log10(2)) + 1).toBe(6002);
  });

  it('podkroki: stan po ostatnim podkroku = Xoshiro256StarStar.step = niezależny przepis; lampki sceny = bity stanu (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, views } = runSteps(lesson, seed, {}, ANSWERS);
      const gen = new Xoshiro256StarStar(seed), start = gen.getState();
      expect(states[0].words.map((h) => BigInt(`0x${h}`))).toEqual(start);
      const r = refStep(start);
      expect(gen.step(start).state).toEqual(r.s);
      expect(gen.step(start).output).toBe(r.out);
      // stan po kroku widać na scenie: bity rzędu s_r w obrazie po kroku 1
      r.s.forEach((w, i) => {
        const on = sceneBlocks(views[1], 'lampki').filter((b) => b.key.startsWith(`w${i}-`)).map((b) => (b.opacity === 1 ? 1 : 0));
        expect(on.join('')).toBe(w.toString(2).padStart(64, '0'));
      });
    }
    const g = new Xoshiro256StarStar(7), out: bigint[] = [];
    let s = g.getState();
    for (let i = 0; i < 50; i++) { const r = refStep(s); s = r.s; out.push(r.out); }
    expect(Array.from({ length: 50 }, () => g.nextOutput())).toEqual(out);
  });

  it('xoroshiro128+: najniższa lampka wyjścia to XOR najniższych lampek s0 i s1 (20 ziaren)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const [a, b] = seedXoroshiro128(seed), g = new Xoroshiro128Plus(seed);
      let [s0, s1] = [a, b];
      for (let i = 0; i < 10; i++) {
        expect(g.nextOutput() & 1n, `ziarno ${seed}, krok ${i}`).toBe((s0 ^ s1) & 1n);
        s1 ^= s0; s0 = rot(s0, 24) ^ s1 ^ ((s1 << 16n) & M64); s1 = rot(s1, 37);
      }
    }
  });

  it('wzory kroków: wartości i teksty wyników, składniki dają wynik (z pokazanych liczb)', () => {
    const { states, env } = run();
    const f2 = formulasAt(idx('okres'), states, env), f3 = formulasAt(idx('nakladanie'), states, env), f4 = formulasAt(idx('odpowiedz'), states, env);
    expect(f2.map((f) => f.result.text)).toEqual(['4,3 s', '585 lat', '1,1 × 10²² lat']);
    expect(f2[0].result.value).toBeCloseTo(periodOf(32) / RATE, 9);
    expect(f2[1].result.value).toBeCloseTo(periodOf(64) / RATE / YEAR, 6);
    expect(f3.map((f) => f.result.text)).toEqual(['8,64 × 10¹³', '4,7', '2,5 × 10⁻¹⁹', '7,5 × 10⁻⁵⁸']);
    expect(f3[1].result.value).toBeCloseTo(pairsRef(N, PIECE, 64), 9);
    expect(f4.map((f) => f.result.text)).toEqual(['4,3 s', '4,7']);
    for (const f of [...f2, ...f3, ...f4]) expectChain(f, f.result.label);
    expect(expectArithmetic(formulaText(f2[0]), 'xs32')).toBe(1);
    expect(formulaText(f3[1])).toMatch(/\(1.000 − 1\)/);
  });

  it('wzory i odczyty piaskownicy na siatce ustawień: składniki dają wynik, wartości skończone', () => {
    let checked = 0;
    for (const gen of ['xs32', 'xs64', 'xor128', 'xos256', 'mt']) for (const n of [1, 1000, 100_000]) for (const rate of [1e6, 1e10]) for (const secs of [60, 365 * 86400]) {
      const { s, env } = sbx({ gen, n, rate, secs });
      for (const f of sandbox.formulas!(s, env)) { expectChain(f, `${gen}/${n}/${rate}/${secs}: ${f.result.label}`); checked++; }
      for (const r of sandbox.readouts!(s, env)) expect(r.value === undefined || Number.isFinite(r.value), `${gen}: ${r.label}`).toBe(true);
    }
    expect(checked).toBe(5 * 3 * 2 * 2 * 3);
  });
});

describe('predykcja, zadania', () => {
  it('predykcja przed krokiem 2: tylko „kilka sekund” trafione, „nigdy” (nazwana pomyłka) daleko', () => {
    const p = lesson.steps[idx('okres')].predict as PredictTask, { states, env } = run();
    const v = (a: string) => p.reveal(a, states[idx('okres') + 1], env);
    expect(v('sek').verdict).toBe('trafione');
    for (const a of ['dni', 'lata', 'nigdy']) expect(v(a).verdict, a).toBe('daleko');
    expect(richToPlain(v('nigdy').comment)).toContain('4,3 s');
    expect(v('sek').truthText).toBe('4,3 s');
  });

  it('zadanie 1: odpowiedź 19, pomyłki 26 / 22 / 38 rozpoznane, wynik jest wykładnikiem', () => {
    const z1 = task('4.9-z1') as NumericTask;
    expect(z1.answer).toBe(19);
    expect(Math.floor(Math.log10(periodOf(128) / (N * RATE) / YEAR))).toBe(19);
    expect(Math.floor(Math.log10(periodOf(128) / (N * RATE)))).toBe(26);
    expect(Math.floor(Math.log10(periodOf(128) / RATE / YEAR))).toBe(22);
    expect(Math.floor(Math.log10(periodOf(128)))).toBe(38);
    expect(gradeTask(z1, '19').correct).toBe(true);
    for (const [v, word] of [['26', 'sekundach'], ['22', 'jednej maszyny'], ['38', 'okresu']] as const) {
      const g = gradeTask(z1, v);
      expect(g.correct).toBe(false);
      expect(richToPlain(g.details.join(' ')), v).toContain(word);
      expect(richToPlain(g.details.join(' ')), v).not.toContain('19');
    }
  });

  it('zadanie 2 (predykcja na scenie): „prawie pewne” trafione, „zero” daleko, komentarz z liczbą par', () => {
    const z2 = task('4.9-z2') as PredictTask, demo = z2.demo as Demo<SandboxState>;
    const env = makeEnv(DEFAULT, {}), s = demo.init(env);
    const g = (a: string) => gradePredict(z2, a, s, env);
    expect(g('pewne').verdictKind).toBe('trafione');
    expect(g('spore').verdictKind).toBe('blisko');
    for (const a of ['zero', 'male']) expect(g(a).verdictKind, a).toBe('daleko');
    expect(richToPlain(g('zero').details.join(' '))).toContain('4,7');
    expect(richToPlain(z2.prompt)).not.toContain('4,7');
  });

  it('zadanie 3: dokładnie a i c poprawne', () => {
    const z3 = task('4.9-z3') as ChoiceTask;
    expect(z3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a', 'c']);
    expect(gradeTask(z3, ['a', 'c']).correct).toBe(true);
    expect(gradeTask(z3, ['a']).correct).toBe(false);
    expect(gradeTask(z3, ['a', 'b', 'c']).correct).toBe(false);
  });
});

describe('symulacja farmy i pierścień', () => {
  it('przebieg domyślny: kilka par przy okresie 2^64, zero przy 2^128, pierścień losowy z nałożeniem, po skokach bez', () => {
    const a = sbx({}).s, b = sbx({ gen: 'xor128' }).s;
    expect(a.sim.pairs).toBeGreaterThanOrEqual(2);
    expect(a.sim.pairs).toBeLessThanOrEqual(10);
    expect(a.sim.shown.some((p) => p.hit)).toBe(true);
    expect(b.sim.pairs).toBe(0);
    expect(b.sim.shown.some((p) => p.hit)).toBe(false);
    for (let seed = 1; seed <= 30; seed++) {
      const st = lesson.setup(makeEnv(seed, {}));
      const overlaps = (xs: readonly number[]): number => { let c = 0; for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) { const d = Math.abs(xs[i] - xs[j]); if (Math.min(d, 1 - d) < 0.1) c++; } return c; };
      expect(overlaps(st.ring), `ziarno ${seed}`).toBeGreaterThanOrEqual(1);
      expect(overlaps(st.jumps), `ziarno ${seed}`).toBe(0);
    }
  });

  it('liczenie par zgodne z pełnym przeglądem (mała farma, różne długości kawałka, losowe i skoki)', () => {
    const brute = (xs: number[], f: number): number => { let c = 0; for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) { const d = Math.abs(xs[i] - xs[j]); if (Math.min(d, 1 - d) < f) c++; } return c; };
    for (const f of [0, 1e-4, 0.0113, 0.0517, 0.3017, 0.49, 0.6, 2]) {
      const r = new Rng(5, 3), xs = Array.from({ length: 150 }, () => r.float());
      const jump = Array.from({ length: 40 }, (_, i) => (0.123 + i / 40) % 1);
      expect(simulateFarm(Float64Array.from(xs), f).pairs, `losowe f=${f}`).toBe(brute(xs, f));
      expect(simulateFarm(Float64Array.from(jump), f).pairs, `skoki f=${f}`).toBe(brute(jump, f));
    }
  });

  it('średnia liczba par przy okresie 2^64 w 200 losowaniach ≈ 4,68 (błąd standardowy ≈ 0,15)', () => {
    let total = 0;
    for (let seed = 1; seed <= 200; seed++) total += sbx({}, seed).s.sim.pairs;
    expect(Math.abs(total / 200 - 4.6791)).toBeLessThan(0.7);
    for (let seed = 1; seed <= 20; seed++) expect(sbx({ gen: 'xor128' }, seed).s.sim.pairs).toBe(0);
  });

  it('skrajne ustawienia: jedna maszyna, kawałek dłuższy niż okres, 100 000 maszyn w czasie < 300 ms', () => {
    const one = sbx({ n: 1 }).s;
    expect(one.sim.pairs).toBe(0);
    expect(one.lgPairs).toBe(-Infinity);
    const long = sbx({ gen: 'xs32' }), r = sandbox.readouts!(long.s, long.env);
    expect(long.s.sim.pairs).toBe((N * (N - 1)) / 2);
    expect(r.map((x) => x.text).join(' ')).toContain('dłuższy niż cały okres');
    const t0 = performance.now();
    const big = sbx({ n: 100_000, gen: 'xs64', secs: 365 * 86400, rate: 1e10 }).s;
    expect(performance.now() - t0).toBeLessThan(300);
    expect(big.sim.pairs).toBeGreaterThan(0);
    const jumped = sbx({ ring: 'skok' }).s;
    expect(jumped.sim.pairs).toBe(0);
    expect(sbx({ ring: 'skok', gen: 'xs32' }).s.sim.pairs).toBeGreaterThan(0);
  });
});
describe('sceny i teksty', () => {
  it('podpisy w kadrze: kroki (3 ziarna), piaskownica na siatce, pułapki, scena zadania', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const gen of ['xs32', 'xs64', 'xor128', 'xos256', 'mt']) for (const ring of ['los', 'skok']) for (const [n, rate, secs] of [[1, 1e6, 60], [1000, 1e9, 86400], [100_000, 1e10, 365 * 86400]]) {
      const { s, env } = sbx({ gen, ring, n, rate, secs });
      expect(labelProblems(sandbox.view(s, env), AREA.piaskownica.W, AREA.piaskownica.H, `${gen}/${ring}/${n}`)).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const demo = trap.demo!;
      for (const def of demo.params) for (const o of def.options!) for (const seed of [DEFAULT, 2, 12345]) {
        const env = makeEnv(seed, { ...defaultParams(demo.params), [def.id]: o.value });
        expect(labelProblems(demo.view(demo.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${trap.id}/${o.value}/${seed}`)).toEqual([]);
      }
    }
    const z2 = (task('4.9-z2') as PredictTask).demo!, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z2.view(z2.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
  });

  it('animacja podkroków: t=0 / t=1, ciągłość, klatka < 8 ms, osiem różnych podkroków', () => {
    const { states, env, views } = run(), step = lesson.steps[0].animate!;
    expect(step.frame(states[0], states[1], 0, env)).toEqual(views[0]);
    expect(step.frame(states[0], states[1], 1, env)).toEqual(views[1]);
    const t0 = performance.now();
    const headers = new Set<string>();
    for (let i = 1; i < 40; i++) {
      const f = step.frame(states[0], states[1], i / 40, env);
      headers.add(JSON.stringify(f.actors.find((a) => a.id === 'podpisy')));
    }
    expect((performance.now() - t0) / 39).toBeLessThan(8);
    expect(headers.size).toBeGreaterThanOrEqual(8);
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });

  it('teksty: liczby z rachunku, każde zdanie prawdziwe przy każdym ziarnie (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
      const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
      expect(what('okres')).toContain('= 4,3 s');
      expect(what('okres')).toContain('585 lat');
      expect(what('okres')).toContain('1,1 × 10²²');
      expect(what('okres')).toContain('ponad 10¹¹ razy');
      expect(what('okres')).toContain('1,38 × 10¹⁰ lat');
      expect(what('nakladanie')).toContain('8,64 × 10¹³');
      expect(what('nakladanie')).toMatch(/499.500/);
      expect(what('nakladanie')).toContain('≈ 4,7 (prawie na pewno');
      expect(what('odpowiedz')).toContain('4,3 s');
      expect(what('stan')).toContain('256 lampek');
      expect(what('stan')).toContain('wyjście = obróć(s1 × 5, 7) × 9');
    }
    expect(richToPlain(resolveText(lesson.question, run().states[0], run().env))).toContain('2¹²⁸');
  });

  it('poprawki recenzji: farma zużywa 2⁶⁴ w ok. 7 miesięcy, bez numpy przy xoshiro, nawias w słowach wzoru par', () => {
    const { states, env } = run();
    const why = richToPlain(resolveText(lesson.steps[idx('okres')].why, states[idx('okres') + 1], env));
    const days = 2 ** 64 / (N * RATE) / 86_400;                       // 213,5 dnia (Python: 213.50)
    expect(days).toBeCloseTo(213.5, 1);
    expect(why).toContain('585 lat');
    expect(why).toContain('10¹² liczb na sekundę');
    expect(why).toContain(`ok. ${days.toFixed(1).replace('.', ',')} dnia (ok. 7 miesięcy)`);
    expect(why).not.toMatch(/nikt go nie wyczerpie/);
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).not.toContain('numpy');
    expect(q).toContain('2¹²⁸ − 1 albo 2²⁵⁶ − 1');
    const pf = lesson.steps[idx('nakladanie')].formulas!(states[idx('nakladanie') + 1], env)[1];
    expect(pf.expr.map((t) => (typeof t === 'string' ? t : t.label))).toContain('(liczba maszyn − 1)');
    expect(lesson.sheet.symbols?.[0].tex).toBe('2^{128} - 1');
    expect(lesson.sheet.sql.map((s) => s.note ?? '').join(' ')).toContain('584,5 roku przy 10⁹');
    expect(lesson.traps[1].watch).toContain('ok. 10¹⁸ długości kawałka');
  });

  it('odnośniki [[…]] trafiają w słownik; hasła tej lekcji są w słowniku', () => {
    const { states, env } = run();
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints, ...(t.kind === 'wybor' ? t.options.map((o) => o.why) : []));
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    for (const id of ['xoshiro', 'mieszanie wyjścia', 'nakładanie się strumieni']) expect(findTerm(id)?.lessons, id).toContain('4.9');
    for (const id of ['okres', 'skala logarytmiczna', 'paradoks urodzin']) expect(findTerm(id)?.lessons, id).toContain('4.9');
  });

  it('ściąga: wydruki z Pythona zgodne z rachunkiem, bez C#', () => {
    const notes = lesson.sheet.python.map((p) => p.note ?? '').join(' ');
    expect(notes).toContain('1.08e+19');
    expect(notes).toContain(pairsRef(N, PIECE, 64).toExponential(2).replace('e+0', 'e+00'));
    expect(notes).toContain(pairsRef(N, PIECE, 128).toExponential(2));
    expect(notes).toContain(pairsRef(N, PIECE, 256).toExponential(2));
    expect((periodOf(128) / (N * RATE) / YEAR).toExponential(2)).toBe('1.08e+19');
    expect(lesson.sheet.csharp).toBeUndefined();
    expect(lesson.sheet.sql.map((q) => q.code).join('\n')).toContain('CAST(COUNT(*) AS FLOAT64)');
    expect(2 ** 64 / 1e9 / YEAR).toBeCloseTo(584.54, 1);
  });
});
