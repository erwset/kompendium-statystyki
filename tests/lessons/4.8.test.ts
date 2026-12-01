import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, LiveFormula, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import { Xorshift64 } from '../../src/stats/generators';
import { fmtFixed } from '../../src/engine/format';
import { SD_BOTH, bothOff } from '../../src/lessons/4.8/model';
import lesson, { PREDICT_ONE_STEP, PREDICT_PAIRS, PREDICT_REGISTER, type State } from '../../src/lessons/4.8/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_REGISTER]: 136, [PREDICT_ONE_STEP]: 4, [PREDICT_PAIRS]: 995 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const SEEDS = [DEFAULT, 2, 12345];

// ───────────── niezależne rachunki na BigInt (bez model.ts) ─────────────
const M32 = 0xffffffffn, M64 = (1n << 64n) - 1n;
const xs = (x: bigint): bigint => { x ^= (x << 13n) & M32; x ^= x >> 17n; x ^= (x << 5n) & M32; return x; };
const pop = (x: bigint): number => x.toString(2).split('').filter((c) => c === '1').length;
const nth = (seed: bigint, d: number): bigint => { let x = seed; for (let i = 0; i <= d; i++) x = xs(x); return x; };
const sm = (s: bigint): bigint => {
  let z = (s + 0x9e3779b97f4a7c15n) & M64;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & M64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & M64;
  return z ^ (z >> 31n);
};
const lfsr = (s: number): number => (s >> 1) | (((s ^ (s >> 2) ^ (s >> 3) ^ (s >> 4)) & 1) << 7);
/** Liczby różnych lampek po krokach 0…8 dla zmienionej lampki (liczone na dwóch stanach). */
const avalanche = (base: bigint, lamp: number): number[] => {
  let a = base, b = base ^ (1n << BigInt(lamp));
  const out = [pop(a ^ b)];
  for (let k = 1; k <= 8; k++) { a = xs(a); b = xs(b); out.push(pop(a ^ b)); }
  return out;
};
interface Bots { arena: number; t: number[][]; same: number; both: number }
const bots = (seedOf: (n: number) => bigint, d: number): Bots => {
  const first = Array.from({ length: 1000 }, (_, i) => nth(seedOf(i + 1), d));
  const lim = 0.2 * 2 ** 32, t = [[0, 0], [0, 0]];
  let arena = 0, both = 0;
  first.forEach((v, i) => {
    if (Number(v) < lim) arena++;
    if (i < 999) { t[Number(v >> 31n)][Number(first[i + 1] >> 31n)]++; if (Number(v) < lim && Number(first[i + 1]) < lim) both++; }
  });
  return { arena, t, same: t[0][0] + t[1][1], both };
};
const plain = (n: number): bigint => BigInt(n);
const mixed = (n: number): bigint => { const v = sm(BigInt(n)) & M32; return v === 0n ? 1n : v; };

it('rejestr 8 lampek: ciąg, okres 255, zero stoi, wszystkie niezerowe stany', () => {
  const seq = [1]; for (let i = 0; i < 10; i++) seq.push(lfsr(seq[i]));
  expect(seq).toEqual([1, 128, 64, 32, 16, 136, 196, 226, 113, 56, 28]);
  const seen = new Set<number>(); let s = 1, steps = 0;
  do { seen.add(s); s = lfsr(s); steps++; } while (s !== 1);
  expect(steps).toBe(255);
  expect(seen.size).toBe(255);
  expect(lfsr(0)).toBe(0);
});

it('xorshift32: podkroki od 1, pierwsze liczby ziaren 1–3', () => {
  expect(1 ^ 8192).toBe(8193);
  expect(8193 >> 17).toBe(0);
  expect(8193 ^ (8193 << 5)).toBe(270369);
  expect([1n, 2n, 3n].map(xs)).toEqual([270369n, 540738n, 811107n]);
  expect(lesson.question).toContain('270 369');
});

it('lawina 2026/2027, średnie po wszystkich lampkach (dwie różne bazy), lampka 31', () => {
  expect(avalanche(2026n, 0)).toEqual([1, 4, 5, 16, 15, 18, 17, 14, 16]);
  expect(avalanche(2026n, 31).slice(1)).toEqual([3, 8, 11, 13, 15, 16, 12, 13]);
  for (const base of [2026n, 987654321n]) {
    const sums = Array.from({ length: 9 }, (_, k) => Array.from({ length: 32 }, (_, j) => avalanche(base, j)[k]).reduce((a, b) => a + b, 0));
    expect(sums.slice(1, 6)).toEqual([152, 222, 418, 446, 504]);
    expect(sums[5] / 32).toBe(15.75);
    expect(sums.map((v) => v / 32).findIndex((m) => m >= 15)).toBe(5);
    expect(Math.min(...Array.from({ length: 32 }, (_, j) => avalanche(base, j)[5]))).toBe(11);
    expect(Math.max(...Array.from({ length: 32 }, (_, j) => avalanche(base, j)[5]))).toBe(22);
  }
});

it('boty 1–1000: Arena, tabele par, SplitMix, „obaj w Arenie”', () => {
  expect(bots(plain, 0)).toMatchObject({ arena: 1000, same: 999 });
  expect(bots(plain, 1).arena).toBe(207);
  expect([2, 3, 4].map((d) => bots(plain, d).arena)).toEqual([201, 198, 199]);
  const one = bots(plain, 1), five = bots(plain, 5), split = bots(mixed, 0);
  expect(one).toMatchObject({ same: 968, both: 173 });
  expect(one.t[0][0] + one.t[1][1]).toBe(495 + 473);
  expect(five.t).toEqual([[485, 2], [2, 510]]);
  expect(five).toMatchObject({ same: 995, both: 120, arena: 195 });
  expect(split.t).toEqual([[253, 251], [252, 243]]);
  expect(split).toMatchObject({ same: 496, both: 28, arena: 166 });
});

it('zadanie 3: nawet ziarna 1 000 000+ nie rozprzęgają sąsiadów, xorshift64 też ma małe pierwsze liczby', () => {
  const big = (n: number): bigint => BigInt(999_999 + n);
  expect(bots(big, 0).same).toBeGreaterThanOrEqual(995);
  expect(bots(big, 5).same).toBeGreaterThanOrEqual(990);
  for (let s = 1; s <= 1000; s++) expect(new Xorshift64(s).next() / 2 ** 32).toBeLessThan(0.2);
});

it('przeliczenie inną drogą: pokazane liczby kroków i wzory (3 ziarna)', () => {
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const f5 = formulasAt(idx('mieszanie'), states, env)[0];
    expect(f5.result.value).toBeCloseTo(504 / 32, 9);
    expect(formulasAt(idx('sasiedzi'), states, env)[0].result.value).toBe(995);
    expect(formulasAt(idx('odpowiedz'), states, env).map((f) => f.result.value)).toEqual([995, 496]);
    expect(formulasAt(idx('lawina'), states, env)[0].result.value).toBe(4);
    expect(formulasAt(idx('rejestr'), states, env).map((f) => f.result.value)).toEqual([1, 136]);
    expect(formulasAt(idx('okres'), states, env)[0].result.value).toBe(255);
    expect(formulasAt(idx('xorshift'), states, env).map((f) => f.result.value)).toEqual([8193, 8193, 270369]);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, dwa położenia suwaka)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const params of [{}, { lamp: 31, avg: false, zero: true }] as Params[]) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThanOrEqual(6);
    }
  }
});

it('drugi stan bazowy zależy od ziarna, a wzory różnic obu stanów są identyczne', () => {
  const bases = new Set<number>();
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env, views } = runSteps(lesson, seed, { avg: false }, ANSWERS);
    const base = states[idx('mieszanie') + 1].base!;
    expect(base).toBeGreaterThan(0);
    expect(base).not.toBe(2026);
    bases.add(base);
    const rows = (views[idx('mieszanie') + 1].actors.find((a) => a.id === 'lampki') as { items: Array<{ key: string; color: string }> }).items;
    for (let k = 0; k <= 8; k++) for (let c = 0; c < 32; c++) {
      const a = rows.find((i) => i.key === `d${k}-0-${c}`)!, b = rows.find((i) => i.key === `d${k}-1-${c}`)!;
      expect(a.color).toBe(b.color);
    }
    const text = richToPlain(resolveText(lesson.steps[idx('mieszanie')].what, states[idx('mieszanie') + 1], env));
    expect(text).toContain('identyczne');
    const diff = (b: bigint): number[] => avalanche(b, 7);
    expect(diff(BigInt(base))).toEqual(diff(2026n));
  }
  expect(bases.size).toBeGreaterThan(15);
});

it('predykcje: nazwane pomyłki to „daleko”, trafienia i „blisko” tak, jak w karcie', () => {
  const p = (id: string): PredictTask => lesson.steps.find((s) => s.predict?.id === id)!.predict as PredictTask;
  const env = makeEnv(DEFAULT, defaultParams(lesson.params));
  const v = (id: string, a: number | string): string => p(id).reveal(a, {}, env).verdict;
  expect([136, 8, 9, 137, 140, 0, 255].map((a) => v(PREDICT_REGISTER, a))).toEqual(['trafione', 'daleko', 'daleko', 'blisko', 'blisko', 'daleko', 'daleko']);
  expect([4, 16, 3, 6, 2, 7, 0, 32].map((a) => v(PREDICT_ONE_STEP, a))).toEqual(['trafione', 'daleko', 'blisko', 'blisko', 'blisko', 'daleko', 'daleko', 'daleko']);
  for (const a of [400, 450, 500, 550, 600]) expect(v(PREDICT_PAIRS, a)).toBe('daleko');
  expect([995, 990, 999, 989, 900, 899, 0].map((a) => v(PREDICT_PAIRS, a))).toEqual(['trafione', 'trafione', 'trafione', 'blisko', 'blisko', 'daleko', 'daleko']);
  const z2 = task('4.8-z2') as PredictTask;
  expect(['same', 'podobne', 'rozne'].map((a) => z2.reveal(a, {}, env).verdict)).toEqual(['trafione', 'blisko', 'daleko']);
});

it('zadania: klucze odpowiedzi, wpisy, pomyłki', () => {
  const z1 = task('4.8-z1') as NumericTask;
  // średnie po krokach 2 i 3 (przeliczone w Pythonie): 6,9375 i 13,0625; próg 0,4 × 32 = 12,8
  expect(z1.answer).toBe(3);
  expect(z1.tolerance).toBe(0.5);
  expect(gradeTask(z1, '3').correct).toBe(true);
  expect(gradeTask(z1, '3 kroki').correct).toBe(true);
  for (const wrong of ['2', '4', '5', '13']) expect(gradeTask(z1, wrong).correct).toBe(false);
  expect(z1.mistakes!.map((m) => m.value)).toEqual([4, 5, 13]);
  expect(z1.hints[1]).toContain('0,4 × 32 = 12,8');
  expect(z1.hints[2]).toContain('6,94 < 12,8 ≤ 13,06');
  // krok 5 nie podaje odpowiedzi zadania: bez progu 15, z linią połowy słowa
  const { states: st, env: e5, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k5 = lesson.steps.findIndex((s) => s.id === 'mieszanie');
  const what5 = richToPlain(resolveText(lesson.steps[k5].what, st[k5 + 1], e5));
  expect(what5).toContain('blisko połowy słowa (16)');
  expect(what5).not.toContain('próg');
  const labels5 = views[k5 + 1].actors.flatMap((a) => (a.kind === 'labels' ? a.items.map((i) => i.text) : []));
  expect(labels5).toContain('połowa = 16');
  expect(labels5.join(' ')).not.toContain('próg');
  // z4: obcięcie wcielone w przesunięcia w lewo
  const z4 = task('4.8-z4') as Task & { items: { id: string; text: string }[] };
  expect(z4.items.map((i) => i.id)).toEqual(['stan', 'lewo13', 'prawo17', 'lewo5', 'zapisz']);
  expect(z4.items[1].text).toContain('obetnij do 32 lampek i zrób XOR');
  expect(z4.items[3].text).toContain('obetnij do 32 lampek i zrób z nim XOR');
  // klucz z4 daje poprawny xorshift32 w arytmetyce bez stałej szerokości (BigInt)
  const M32 = (1n << 32n) - 1n;
  const byKey = (x: bigint): bigint => { x ^= (x << 13n) & M32; x ^= x >> 17n; x ^= (x << 5n) & M32; return x; };
  const ref = (x: number): number => { x = (x ^ (x << 13)) >>> 0; x = (x ^ (x >>> 17)) >>> 0; return (x ^ (x << 5)) >>> 0; };
  for (const x of [1, 2026, 2 ** 31, 4294967295, 123456789]) expect(Number(byKey(BigInt(x)))).toBe(ref(x));
  // okres: „największy możliwy”, nie „pełny okres”
  const what2 = richToPlain(resolveText(lesson.steps[1].what, st[2], e5));
  expect(what2).toContain('obejmuje wszystkie stany oprócz zera');
  const sbEnv = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
  const ro = lesson.sandbox.readouts!(lesson.sandbox.init(sbEnv), sbEnv).map((r) => r.text).join(' ');
  expect(ro).not.toContain('pełny okres');
  expect(lesson.sheet.words.map((w) => w.name)).toContain('największy możliwy okres rejestru lub xorshift');
  const z3 = task('4.8-z3') as ChoiceTask;
  expect(z3.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['b']);
  expect(gradeTask(z3, ['b']).correct).toBe(true);
  expect(gradeTask(z3, ['b', 'c']).correct).toBe(false);
  expect(gradeTask(z3, ['c']).correct).toBe(false);
});

it('podpisy w kadrze: kroki (3 ziarna × położenia suwaków), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of SEEDS) {
    for (const params of [{}, { lamp: 31, avg: false, zero: true }, { lamp: 17, avg: true, zero: false }] as Params[]) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${JSON.stringify(params)}/${i}`)).toEqual([]));
    }
  }
  const check = (demo: Demo<unknown>, area: { W: number; H: number }, where: string): void => {
    for (const variant of demoVariants(demo)) {
      const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...variant.params });
      expect(labelProblems(demo.view(demo.init(env), env), area.W, area.H, `${where} ${variant.label}`)).toEqual([]);
    }
  };
  check(lesson.sandbox as Demo<unknown>, AREA.piaskownica, 'piaskownica');
  for (const gen of ['lfsr8', 'xs32', 'xs64', 'fmix32']) for (const steps of [1, 8, 9, 20]) for (const view of ['lawina', 'boty']) {
    const env = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), gen, steps, view });
    expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${gen}/${steps}/${view}`)).toEqual([]);
  }
  lesson.traps.forEach((t) => t.demo && check(t.demo, AREA.pulapki, `pułapka ${t.id}`));
  lesson.tasks.forEach((t) => 'demo' in t && t.demo && check(t.demo as Demo<unknown>, AREA.zadania, `zadanie ${t.id}`));
});

it('piaskownica: ustawienia domyślne = krok lawiny, skrajne suwaki bez NaN, ziarno 0 ostrzega', () => {
  const env = makeEnv(DEFAULT, defaultParams(lesson.sandbox.params));
  const d = lesson.sandbox.init(env);
  const ro = lesson.sandbox.readouts!(d, env);
  expect(ro[0].text).toBe('16 z 32'); // krok 8, lampka 0
  expect(ro[0].value).toBe(avalanche(2026n, 0)[8]);
  expect(ro[1].text).toContain('15,34');
  expect(ro.find((r) => r.label.startsWith('ta sama'))!.text).toContain('999');
  for (const params of [{ gen: 'xs64', lamp: 63, steps: 20 }, { gen: 'lfsr8', lamp: 63, steps: 1, seed: '0' }, { gen: 'fmix32', a: 1, b: 31, c: 31, steps: 20 }, { a: 31, b: 1, c: 1, d: 10, split: true, view: 'boty' }] as Params[]) {
    const e = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), ...params });
    const s = lesson.sandbox.init(e);
    const text = JSON.stringify([lesson.sandbox.readouts!(s, e), lesson.sandbox.formulas!(s, e)]);
    expect(text).not.toMatch(/NaN|undefined|Infinity/);
    expect(expectArithmetic(richToPlain(formulaText(lesson.sandbox.formulas!(s, e)[0])), 'piaskownica, wzór')).toBe(1);
  }
  const zero = makeEnv(DEFAULT, { ...defaultParams(lesson.sandbox.params), seed: '0' });
  expect(JSON.stringify(lesson.sandbox.readouts!(lesson.sandbox.init(zero), zero))).toContain('martwy stan');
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

it('odnośniki [[…]] trafiają w słownik, a hasła lekcji są wprowadzone w kroku', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  const first = (term: string): number => texts.slice(1, 1 + 2 * lesson.steps.length).findIndex((t) => t.includes(`[[${term}]]`));
  expect(Math.floor(first('rejestr przesuwny') / 2)).toBe(idx('rejestr'));
  expect(Math.floor(first('xorshift') / 2)).toBe(idx('xorshift'));
  expect(Math.floor(first('lawina') / 2)).toBe(idx('lawina'));
});

it('teksty: pułapki z liczbami z modelu, bez zdań o „zniknięciu problemu” po odrzuceniu', () => {
  const [t1, t2] = lesson.traps;
  expect(t1.body).toContain('1 000 z 1 000');
  expect(t1.body).not.toMatch(/problem znika|problem zniknął|naprawia/);
  expect(t2.claim).toContain('207');
  expect(t2.body).toContain('173');
  expect(t2.body).toContain('120');
  expect(t2.body).toContain('28');
  const six: SceneSpec[] = lesson.traps.map((t) => t.demo!.view(t.demo!.init(makeEnv(DEFAULT, defaultParams(t.demo!.params))), makeEnv(DEFAULT, {})));
  expect(six).toHaveLength(2);
});

it('typowy rozrzut par „obaj w Arenie” uwzględnia wspólnego bota w sąsiednich parach', () => {
  // 999 par, p = 0,2: wariancja = 999 × 0,04 × 0,96 + 2 × 998 × (0,008 − 0,0016) = 51,136
  expect(SD_BOTH).toBeCloseTo(Math.sqrt(999 * 0.04 * 0.96 + 2 * 998 * (0.008 - 0.0016)), 9);
  expect(fmtFixed(SD_BOTH, 1)).toBe('7,2');
  const trap = lesson.traps.map((t) => t.body).join(' ');
  expect(trap).toContain('(typowy rozrzut 7,2)');
  // wnioski pułapki bez zmian: 173 i 120 poza pasem, 28 w pasie
  expect([173, 120, 28].map(bothOff)).toEqual([true, true, false]);
});
