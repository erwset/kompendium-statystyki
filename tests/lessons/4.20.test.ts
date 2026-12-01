import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, MethodTask, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_N50, PREDICT_TOKENS, type State } from '../../src/lessons/4.20/lesson';
import { fanTapes, serverSecond, serverTokens } from '../../src/lessons/4.20/model';
import type { SandboxState } from '../../src/lessons/4.20/sandbox';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_TOKENS]: 'nie', [PREDICT_N50]: 'dobrze' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const CLOCK_COMBOS = ['s', 'ms', 'us'].flatMap((zegar) => ['h', 'd', 'y'].map((okno) => ({ zegar, okno })));
const PER: Record<string, number> = { s: 1, ms: 1000, us: 1e6 };
const WIN: Record<string, number> = { h: 3600, d: 86400, y: 365 * 86400 };
const stepText = (seed: number, id: string, params = {}): string => {
  const { states, env } = runSteps(lesson, seed, params, ANSWERS);
  return plain(richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env)));
};
/** Spacje tysięcy (U+202F) jako zwykłe spacje — do porównań z literałami. */
const plain = (s: string): string => s.replace(/ /g, ' ');

describe('rachunki inną drogą', () => {
  it('entropia: log₂ liczby możliwych ziaren dla każdego ustawienia', () => {
    for (const p of CLOCK_COMBOS) {
      const { states, env } = runSteps(lesson, DEFAULT, p, ANSWERS);
      const f = formulasAt(idx('entropia'), states, env);
      expect(f[0].result.value).toBe(WIN[p.okno] * PER[p.zegar]);
      expect(f[1].result.value).toBeCloseTo(Math.log(WIN[p.okno] * PER[p.zegar]) / Math.log(2), 12);
    }
  });
  it('kolizje: pary, spodziewana liczba i szansa (wartości z Pythona)', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const [pairs, lam, p] = formulasAt(idx('kolizje'), states, env);
    expect(pairs.result.value).toBe(49_995_000);
    expect(lam.result.value).toBeCloseTo(49_995_000 / 4294967296, 15);
    expect(p.result.value).toBeCloseTo(0.011572881057089044, 12);
    expect(p.result.text).toBe('1,16%');
  });
  it('wzór par ma nawias; przycięcie do 32 bitów widać we wzorze i w odczycie; etykiety bitów odmienione', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const pairs = formulasAt(idx('kolizje'), states, env)[0];
    expect(`${pairs.result.label} = ${pairs.expr.map((t) => (typeof t === 'string' ? t : t.label)).join(' ')}`).toBe('liczba par procesów = procesy × (procesy − 1) / 2');
    const sb = lesson.sandbox as Demo<SandboxState>;
    const at = (params: Record<string, string>) => { const e = makeEnv(DEFAULT, { ...Object.fromEntries(sb.params.map((p) => [p.id, p.default])), ...params }); const s = sb.init(e); return { f: sb.formulas!(s, e), r: sb.readouts!(s, e) }; };
    const cut = at({ widok: 'entropia', zegar: 'us', okno: 'y', bityZiarna: '32' });
    const texts = cut.f.map((f) => plain(formulaText(f)));
    expect(texts).toContain('najwyżej 2 do potęgi 32 = 4 294 967 296');
    expect(texts).toContain('log₂( 4 294 967 296 ) = 32,0');
    expect(cut.f.map((f) => f.result.label)).toContain('liczba możliwych ziaren (ziarno 32-bitowe)');
    expect(plain(cut.r.find((r) => r.label === 'możliwe ziarna')!.text)).toBe('4 294 967 296 (przycięte: ziarno ma tylko 32 bity)');
    const free = at({ widok: 'entropia', zegar: 's', okno: 'd', bityZiarna: '32' });
    expect(free.f).toHaveLength(2);
    expect(plain(free.r.find((r) => r.label === 'możliwe ziarna')!.text)).toBe('86 400');
    const opts = (sb.params.find((p) => p.id === 'bity') as { options: Array<{ label: string }> }).options.map((o) => o.label);
    expect(opts).toEqual(['16 bitów', '32 bity', '48 bitów', '64 bity']);
    const answer = stepText(DEFAULT, 'odpowiedz');
    expect(answer).toContain('psuje wyniki');
    expect(answer).not.toContain('tylko niewygodne: procesy');
    expect(answer).toContain('to jest tylko niewygodne');
  });
  it('teksty kroków: liczby ze specyfikacji', () => {
    const t2 = stepText(DEFAULT, 'entropia');
    expect(t2).toContain('86 400 × 1 = 86 400');
    expect(t2).toContain('16,4 bitu');
    expect(stepText(DEFAULT, 'entropia', { zegar: 'ms', okno: 'h' })).toContain('21,8 bitu');
    const t3 = stepText(DEFAULT, 'kolizje');
    for (const s of ['1,16%', '68,8%', 'ok. 77 000 procesach', '10 000 × 9 999 / 2 = 49 995 000']) expect(t3).toContain(s);
  });
  it('pokazane składniki dają pokazany wynik (ziarna 1–20 i wszystkie ustawienia zegara)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const runs = [...Array.from({ length: 20 }, (_, i) => ({ seed: i + 1, p: {} })), ...CLOCK_COMBOS.map((p) => ({ seed: DEFAULT, p }))];
    for (const { seed, p } of runs) {
      const { states, env } = runSteps(lesson, seed, p, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(3);
    }
  });
});

describe('atak na ziarno z zegara i taśmy', () => {
  it('tokeny MT zgodne z Pythonem: random.Random(41233).getrandbits(32) × 4', () => {
    expect(serverTokens('mt', 41233, makeEnv(1, {}))).toEqual([2916118603, 3559168387, 3696340061, 3965692863]);
  });
  it('akcja „Atakuj” znajduje sekundę startu i przewiduje czwarty token', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(DEFAULT, { widok: 'atak' });
    const demo = lesson.sandbox as Demo<SandboxState>;
    const run = demo.actions![0].run(demo.init(env), env);
    let step = run.next(), yields = 0;
    while (!step.done) { yields++; step = run.next(); }
    const a = step.value.attack;
    expect(a.progress.found).toBe(serverSecond(env));
    expect(a.progress.tried).toBe(serverSecond(env) + 1);
    expect(a.predicted).toBe(a.tokens[3]);
    expect(yields).toBeGreaterThanOrEqual(Math.floor(serverSecond(env) / 2000));
  });
  it('pułapka 1: PCG z zegara — znalezione; secrets — nic po 86 400 próbach (3 ziarna)', () => {
    const demo = lesson.traps[0].demo!;
    for (const seed of [DEFAULT, 2, 12345]) {
      const pcg = demo.init(makeEnv(seed, { zrodlo: 'pcg' })) as SandboxState['attack'];
      expect(pcg.progress.found).toBe(serverSecond(makeEnv(seed, {})));
      expect(pcg.predicted).toBe(pcg.tokens[3]);
      const sec = demo.init(makeEnv(seed, { zrodlo: 'secrets' })) as SandboxState['attack'];
      expect(sec.progress.found).toBeNull();
      expect(sec.progress.tried).toBe(86_400);
    }
  });
  it('taśmy: klony identyczne, spawn różne, numer — stała różnica 21, 41, 61, 81, 1, 21 (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const klon = fanTapes('klon', seed), spawn = fanTapes('spawn', seed);
      expect(new Set(klon.map((t) => t.join())).size).toBe(1);
      expect(new Set(spawn.map((t) => t.join())).size).toBe(8);
    }
    const num = fanTapes('numer', 1);
    for (let i = 0; i + 1 < num.length; i++) expect(num[i + 1].map((v, j) => (v - num[i][j] + 100) % 100)).toEqual([21, 41, 61, 81, 1, 21]);
  });
  it('symulacja 50 000 ziaren: zwykle 0 zdublowanych (≥ 10 z 20 ziaren), nigdy więcej niż 4', () => {
    const demo = lesson.traps[1].demo!;
    const dups = Array.from({ length: 20 }, (_, i) => (demo.init(makeEnv(i + 1, { procesy: '50000' })) as { dup: number }).dup);
    expect(dups.filter((d) => d === 0).length).toBeGreaterThanOrEqual(10);
    expect(Math.max(...dups)).toBeLessThanOrEqual(4);
  });
});

describe('zadania i predykcje', () => {
  it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z2 = task('4.20-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(21.779565475879124, 9);
    expect(gradeTask(z2, '21,8').correct).toBe(true);
    expect(gradeTask(z2, '21,8 bitu').correct).toBe(true);
    for (const w of ['26,4', '11,8', '3600000']) expect(gradeTask(z2, w).correct).toBe(false);
  });
  it('predykcja z3: 25,3%; 0% daleko, 25% trafione, 15% blisko', () => {
    const z3 = task('4.20-z3') as PredictTask, env = makeEnv(DEFAULT, {});
    const st = z3.demo!.init(env);
    expect(z3.reveal(25, st, env).verdict).toBe('trafione');
    expect(z3.reveal(15, st, env).verdict).toBe('blisko');
    expect(z3.reveal(0, st, env).verdict).toBe('daleko');
    expect(z3.reveal(0, st, env).truthText).toBe('ok. 25,3%');
  });
  it('predykcje kroków: typowa pomyłka zawsze „daleko”', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const p1 = lesson.steps[idx('wymagania')].predict!, p3 = lesson.steps[idx('kolizje')].predict!;
    expect(p1.reveal('tak', states[1], env).verdict).toBe('daleko');
    expect(p1.reveal('nie', states[1], env).verdict).toBe('trafione');
    expect(p3.reveal('polowa', states[3], env).verdict).toBe('daleko');
    expect(plain(p3.reveal('dobrze', states[3], env).truthText)).toBe('ok. 77 000');
  });
});

describe('sceny', () => {
  const sandboxViews = (): Array<[string, SceneSpec]> => {
    const out: Array<[string, SceneSpec]> = [];
    const combos = [
      ...CLOCK_COMBOS.flatMap((p) => ['32', '64'].map((b) => ({ widok: 'entropia', ...p, bityZiarna: b }))),
      ...[10, 1000, 77_000, 1e7].flatMap((procesy) => ['16', '32', '48', '64'].map((bity) => ({ widok: 'kolizje', procesy, bity }))),
      { widok: 'atak' },
      ...['klon', 'spawn', 'numer'].map((tryb) => ({ widok: 'strumienie', tryb })),
    ];
    for (const c of combos) {
      const env = makeEnv(DEFAULT, { ...Object.fromEntries(lesson.sandbox.params.map((d) => [d.id, d.default])), ...c });
      out.push([JSON.stringify(c), lesson.sandbox.view(lesson.sandbox.init(env), env)]);
    }
    return out;
  };
  it('podpisy w kadrze: kroki (3 ziarna i ustawienia zegara), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    for (const p of CLOCK_COMBOS) {
      const v = runSteps(lesson, DEFAULT, p, ANSWERS).views[idx('entropia') + 1];
      expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, JSON.stringify(p))).toEqual([]);
    }
    for (const [where, v] of sandboxViews()) expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, where)).toEqual([]);
    const trapSettings: Array<Record<string, string>[]> = [[{ zrodlo: 'pcg' }, { zrodlo: 'secrets' }], [{ procesy: '10000' }, { procesy: '50000' }, { procesy: '100000' }], [{ tryb: 'klon' }, { tryb: 'spawn' }]];
    lesson.traps.forEach((t, i) => {
      for (const p of trapSettings[i]) {
        const env = makeEnv(DEFAULT, p);
        expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([]);
      }
    });
    const z3 = task('4.20-z3') as PredictTask, env = makeEnv(DEFAULT, {});
    expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z3')).toEqual([]);
  });
  it('akcja ataku: stany pośrednie mieszczą podpisy', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const env = makeEnv(DEFAULT, { widok: 'atak' });
    const demo = lesson.sandbox as Demo<SandboxState>;
    const run = demo.actions![0].run(demo.init(env), env);
    const first = run.next();
    if (!first.done) expect(labelProblems(demo.view(first.value, env), AREA.piaskownica.W, AREA.piaskownica.H, 'atak w toku')).toEqual([]);
    let s = first;
    while (!s.done) s = run.next();
    expect(labelProblems(demo.view(s.value, env), AREA.piaskownica.W, AREA.piaskownica.H, 'atak koniec')).toEqual([]);
  });
  it('ciągłość animacji', () => {
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
  it('setup i kroki szybkie (< 300 ms), dema < 300 ms', () => {
    const t0 = performance.now();
    runSteps(lesson, DEFAULT, {}, ANSWERS);
    expect(performance.now() - t0).toBeLessThan(300 * lesson.steps.length);
    for (const d of [lesson.sandbox, ...lesson.traps.map((t) => t.demo!)]) {
      const t1 = performance.now();
      d.init(makeEnv(DEFAULT, Object.fromEntries(d.params.map((p) => [p.id, p.default]))));
      expect(performance.now() - t1).toBeLessThan(300);
    }
  });
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, ...s.predict.hints);
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('zadanie 1: GENERATE_UUID nie stoi wśród generatorów kryptograficznych', () => {
  const z1 = lesson.tasks.find((t) => t.id === '4.20-z1') as MethodTask;
  const krypto = z1.options.find((o) => o.id === 'krypto')!;
  expect(krypto.label).not.toContain('UUID');
  expect(krypto.label).toContain('secrets');
});
