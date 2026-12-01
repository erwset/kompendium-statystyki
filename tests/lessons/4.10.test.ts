import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, NumericTask, OrderTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_UNTEMPER, PREDICT_ZERO, type State } from '../../src/lessons/4.10/lesson';
import { attack, firstBatchAtLeast, lampCurve, resultsBefore, seedKey, startKey } from '../../src/lessons/4.10/model';
import { numpyFirst, pythonFuture } from '../../src/lessons/4.10/sheet';
import { traps } from '../../src/lessons/4.10/traps';
import { MersenneTwister } from '../../src/stats/generators';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!;
const ANSWERS = { [PREDICT_UNTEMPER]: 'tak', [PREDICT_ZERO]: 'p400000' };
const SEEDS_20 = Array.from({ length: 20 }, (_, i) => i + 1);
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const n = fmtInt;

// ───────────────────────────── niezależne kopie obliczeń ─────────────────────────────

/** Przekręcenie MT19937 napisane od zera (niezależnie od src/stats). */
function twistRef(mt: Uint32Array): Uint32Array {
  const out = Uint32Array.from(mt);
  for (let i = 0; i < 624; i++) {
    const y = (out[i] & 0x80000000) | (out[(i + 1) % 624] & 0x7fffffff);
    let v = out[(i + 397) % 624] ^ (y >>> 1);
    if (y & 1) v ^= 0x9908b0df;
    out[i] = v >>> 0;
  }
  return out;
}
const bitsOn = (x: number): number => x.toString(2).split('1').length - 1;
function temperRef(w: number): number[] {
  const s1 = (w ^ (w >>> 11)) >>> 0;
  const s2 = (s1 ^ ((s1 << 7) & 0x9d2c5680)) >>> 0;
  const s3 = (s2 ^ ((s2 << 15) & 0xefc60000)) >>> 0;
  const s4 = (s3 ^ (s3 >>> 18)) >>> 0;
  return [w, s1, s2, s3, s4];
}

// ───────────────────────────── liczby ze specyfikacji ─────────────────────────────

it('zgodność z kodem wzorcowym i z Pythonem', () => {
  const g = new MersenneTwister(5489);
  expect([g.nextOutput(), g.nextOutput(), g.nextOutput()]).toEqual([3499211612, 581869302, 3890346734]);
  expect(numpyFirst()).toEqual([3499211612, 581869302, 3890346734]);
  expect(pythonFuture()).toEqual([1095106304, 3378442704, 634295292, 980351187, 100339029]);
});
it('wygładzanie słowa 0x12345678: cztery kroki i liczby lampek', () => {
  const st = temperRef(0x12345678);
  expect(st.slice(1).map((v) => v.toString(16).toUpperCase())).toEqual(['123610F2', 'B3E40F2', '2B7E40F2', '2B7E4A2D']);
  expect(st[4]).toBe(729696813);
  expect([bitsOn(st[0]), bitsOn(st[4])]).toEqual([13, 17]);
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = lesson.steps[idx('wygladzanie')].formulas!(states[idx('wygladzanie') + 1], makeEnv(DEFAULT, {}, ANSWERS));
  expect(f.map((x) => x.result.value)).toEqual(st.slice(1));
});
it('stałe: lampki stanu, okres, pamięć', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const text = richToPlain(resolveText(lesson.steps[idx('przekrecenie')].why, states[idx('przekrecenie') + 1], env));
  expect(text).toContain(`${n(624)} × 32 − 31 = ${n(19937)}`);
  expect(text).toContain(`${n(6002)} cyfrach`);
  expect(richToPlain(resolveText(lesson.steps[0].what, states[1], env))).toContain(`${n(2496)} B`);
  expect(lesson.title).toContain(`2^${n(19937)} − 1`);
});
it('krzywa z jednej lampki: liczby ze specyfikacji i przeliczenie inną drogą', () => {
  const run = lampCurve();
  const pct = (b: number): number => Math.round(run.shares[b] * 1000) / 10;
  expect([1, 11, 51, 201, 501, 801, 3000].map(pct)).toEqual([0.1, 0.4, 2.4, 14.5, 33.2, 47.4, 50]);
  expect(firstBatchAtLeast(run.shares, 0.49)).toBe(671);
  expect(resultsBefore(671)).toBe(418080);
  expect(firstBatchAtLeast(run.shares, 0.25)).toBe(288);
  expect(resultsBefore(288)).toBe(179088);
  expect(run.shares[287]).toBeLessThan(0.25);
  expect(run.ones[11]).toBe(Math.round(run.shares[11] * 19968));
  // niezależnie: pierwsze 11 paczek z własnym przekręceniem
  let mt: Uint32Array = new Uint32Array(624);
  mt[0] = 0x80000000;
  const ones: number[] = [0];
  for (let b = 1; b <= 11; b++) {
    mt = twistRef(mt);
    ones.push(mt.reduce((c, w) => c + temperRef(w)[4].toString(2).split('1').length - 1, 0));
  }
  expect([ones[1], ones[11]]).toEqual([22, 83]);
  expect(Array.from(run.ones.slice(0, 12))).toEqual(ones);
});
it('stan startowy: „jedna lampka”, „dziesięć słów”, „ziarno”', () => {
  const lamp = startKey('lampka', 0);
  expect(lamp[0]).toBe(0x80000000);
  expect(lamp.slice(1).every((w) => w === 0)).toBe(true);
  const ten = startKey('dziesiec', 7);
  expect(Array.from(ten.slice(0, 10))).toEqual(Array.from(seedKey(7).slice(0, 10)));
  expect(ten.slice(10).every((w) => w === 0)).toBe(true);
  expect(startKey('ziarno', 7)).toEqual(seedKey(7));
});

// ───────────────────────────── stan, przekręcenie, atak ─────────────────────────────

it('tablica po przekręceniu zgadza się z niezależnym przekręceniem (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states } = runSteps(lesson, seed, {}, ANSWERS);
    const first = twistRef(seedKey(seed));
    expect(Array.from(states[1].key)).toEqual(Array.from(first));
    expect(Array.from(states[2].key)).toEqual(Array.from(twistRef(first)));
    // pierwsze wyniki generatora = wygładzone słowa pierwszej tablicy
    const g = new MersenneTwister(seed);
    for (let i = 0; i < 5; i++) expect(g.nextOutput()).toBe(temperRef(first[i])[4]);
  }
});
it('tekst o stałej w przekręceniu zgadza się z najniższą lampką sklejki (20 ziaren)', () => {
  for (const seed of SEEDS_20) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('przekrecenie');
    const old = states[k + 1].old!;
    const joined = ((old[0] & 0x80000000) | (old[1] & 0x7fffffff)) >>> 0;
    const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(text.includes('jest zgaszona, więc stałej nie dokładamy'), `ziarno ${seed}`).toBe((joined & 1) === 0);
    expect(text.includes('świeci, więc stałą dokładamy'), `ziarno ${seed}`).toBe((joined & 1) === 1);
  }
});
it('atak: 624 i więcej wyników daje 10 z 10 (ziarna 1–20, 2026, 12345)', () => {
  for (const seed of [...SEEDS_20, DEFAULT, 12345]) {
    for (const k of [624, 700]) expect(attack(seed, k).hits, `ziarno ${seed}, k = ${k}`).toBe(10);
    const g = new MersenneTwister(seed);
    const outs = Array.from({ length: 634 }, () => g.nextOutput());
    const a = attack(seed, 624);
    expect(a.predicted).toEqual(outs.slice(624, 634));
    expect(a.actual).toEqual(outs.slice(624, 634));
  }
});
it('atak: przy 600 i mniej wynikach praktycznie nic nie trafia, tuż przed 624 liczba trafień rośnie', () => {
  for (const seed of SEEDS_20) {
    for (const k of [100, 590, 600, 610]) expect(attack(seed, k).hits, `ziarno ${seed}, k = ${k}`).toBe(0);
    const hits = [615, 620, 622, 623, 624].map((k) => attack(seed, k).hits);
    for (let i = 1; i < hits.length; i++) expect(hits[i], `ziarno ${seed}`).toBeGreaterThanOrEqual(hits[i - 1]);
    expect(hits[0]).toBeGreaterThanOrEqual(1);
    expect(hits[0]).toBeLessThan(5);
    expect(hits[4]).toBe(10);
  }
});
it('krok 5: stan odtworzony = tablica z kroku 1, przewidziane = następne wyniki (ziarna 1–20)', () => {
  for (const seed of SEEDS_20) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const k = idx('przewidywanie');
    const s = states[k + 1];
    expect(Array.from(s.recovered!)).toEqual(Array.from(states[1].key));
    expect(s.predicted).toEqual(s.actual);
    const text = richToPlain(resolveText(lesson.steps[k].what, s, env));
    expect(text).toContain(`${n(10)} z ${n(10)}`);
    expect(text).toContain(`ziarnem ${seed}`);
  }
});

// ───────────────────────────── teksty i wzory ─────────────────────────────

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let found = 0;
  for (const seed of SEEDS_20) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      for (const f of step.formulas?.(states[k + 1], env) ?? []) found += expectArithmetic(`${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`, `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
  }
  expect(found).toBeGreaterThan(0);
});
it('wzory: pamięć, sklejka XOR i zgodność liczone inną drogą', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const formulas = (id: string): LiveFormula[] => lesson.steps[idx(id)].formulas!(states[idx(id) + 1], env);
  expect(formulas('slowa')[0].result.value).toBe(624 * 4);
  const old = states[idx('przekrecenie') + 1].old!;
  const [joined, fresh, lamps] = formulas('przekrecenie');
  expect(joined.result.value).toBe(((old[0] & 0x80000000) | (old[1] & 0x7fffffff)) >>> 0);
  expect(fresh.result.value).toBe(states[idx('przekrecenie') + 1].key[0]);
  expect(lamps.result.value).toBe(624 * 32 - 31);
  const [share, threshold] = formulas('zera');
  expect(share.result.value).toBeCloseTo((share.expr[0] as { value: number }).value / (624 * 32), 12);
  expect(threshold.result.value).toBe(670 * 624);
  const [need, agree] = formulas('przewidywanie');
  expect(need.result.value).toBe(624);
  expect(agree.result.value).toBe(1);
});
it('krok „zera” podaje liczby z krzywej', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const k = idx('zera');
  const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  for (const part of ['w paczce 1 — 0,1%', 'w paczce 51 — 2,4%', 'w paczce 201 — 14,5%', 'w paczce 801 — 47,4%', `${n(671)}`, `${n(670)} × ${n(624)} = ${n(418080)}`]) expect(text, part).toContain(part);
});
it('predykcje w krokach: wybór prawdy, nazwana pomyłka daleko', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const untemper = lesson.steps[idx('wygladzanie')].predict as PredictTask;
  const zero = lesson.steps[idx('zera')].predict as PredictTask;
  const at = (id: string): State => states[idx(id) + 1];
  expect(untemper.reveal('tak', at('wygladzanie'), env).verdict).toBe('trafione');
  for (const wrong of ['nie', 'czasem']) expect(untemper.reveal(wrong, at('wygladzanie'), env).verdict).toBe('daleko');
  expect(zero.reveal('p400000', at('zera'), env).verdict).toBe('trafione');
  for (const wrong of ['p600', 'p6000', 'p40000']) expect(zero.reveal(wrong, at('zera'), env).verdict).toBe('daleko');
  expect(String(zero.reveal('p600', at('zera'), env).comment)).toContain('0,1%');
});

// ───────────────────────────── zadania ─────────────────────────────

it('zadanie 1: klucz 156, pomyłki, zaokrąglenia', () => {
  const z1 = task('4.10-z1') as NumericTask;
  expect(z1.answer).toBe(156);
  expect(2496 / 16).toBe(156);
  expect(gradeTask(z1, '156').correct).toBe(true);
  expect(gradeTask(z1, '156 razy').correct).toBe(true);
  for (const wrong of ['39', '1248', '2496000', '2496']) expect(gradeTask(z1, wrong).correct).toBe(false);
  expect(z1.mistakes!.map((m) => m.value)).toEqual([39, 1248, 2496000]);
  for (const m of z1.mistakes!) expect(Math.abs(m.value - z1.answer)).toBeGreaterThan(z1.tolerance);
});
it('zadanie 2: kolejność ataku', () => {
  const z2 = task('4.10-z2') as OrderTask;
  expect(z2.items.map((i) => i.id)).toEqual(['zbierz', 'odwroc', 'tablica', 'przekrec', 'wygladz', 'porownaj']);
  expect(gradeTask(z2, z2.items.map((i) => i.id)).correct).toBe(true);
  expect(gradeTask(z2, ['zbierz', 'tablica', 'odwroc', 'przekrec', 'wygladz', 'porownaj']).correct).toBe(false);
});
it('zadanie 3: progi trafione / blisko / daleko i prawda 179 088', () => {
  const z3 = task('4.10-z3') as PredictTask;
  const env = makeEnv(DEFAULT, {});
  const verdict = (v: number): string => z3.reveal(v, undefined, env).verdict;
  expect(z3.reveal(179000, undefined, env).truthText).toContain(n(179088));
  expect([120000, 179000, 260000].map(verdict)).toEqual(['trafione', 'trafione', 'trafione']);
  expect([60000, 100000, 300000, 500000].map(verdict)).toEqual(['blisko', 'blisko', 'blisko', 'blisko']);
  expect([0, 600, 59999, 500001, 1000000].map(verdict)).toEqual(['daleko', 'daleko', 'daleko', 'daleko', 'daleko']);
});
it('zadanie 4: poprawne a, d, e; każda opcja ma uzasadnienie', () => {
  const z4 = task('4.10-z4') as ChoiceTask;
  expect(z4.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a', 'd', 'e']);
  expect(gradeTask(z4, ['a', 'd', 'e']).correct).toBe(true);
  expect(gradeTask(z4, ['a', 'd']).correct).toBe(false);
  expect(gradeTask(z4, ['a', 'b', 'd', 'e']).correct).toBe(false);
  for (const o of z4.options.filter((x) => !x.correct)) expect(String(o.why)).toMatch(/^Kusi, bo/);
});

// ───────────────────────────── piaskownica i pułapki ─────────────────────────────

describe('piaskownica', () => {
  const readout = (params: Record<string, unknown>, label: string): string => {
    const env = makeEnv(DEFAULT, { ...Object.fromEntries(lesson.sandbox.params.map((d) => [d.id, d.default])), ...params } as never);
    return lesson.sandbox.readouts!(lesson.sandbox.init(env), env).find((r) => r.label === label)!.text;
  };
  it('atak: granica 624', () => {
    expect(readout({ narzedzie: 'atak', wyniki: 623 }, 'stan')).toBe('niepełny');
    expect(readout({ narzedzie: 'atak', wyniki: 624 }, 'stan')).toBe('odtworzony');
    expect(readout({ narzedzie: 'atak', wyniki: 624 }, 'przewidziane poprawnie')).toBe('10 z 10');
    expect(readout({ narzedzie: 'atak', wyniki: 700 }, 'przewidziane poprawnie')).toBe('10 z 10');
    expect(readout({ narzedzie: 'atak', wyniki: 1 }, 'przewidziane poprawnie')).toBe('0 z 10');
  });
  it('wychodzenie z zer: domyślne ustawienia dają liczby z kroku 4', () => {
    expect(readout({}, 'udział jedynek w tej paczce')).toBe('14,5%');
    expect(readout({ start: 'ziarno' }, 'udział jedynek w tej paczce')).toMatch(/^(49|50|51),\d%$/);
    expect(readout({ paczka: 1 }, 'udział jedynek w tej paczce')).toBe('0,1%');
  });
  it('wygładzanie: kierunek tam i z powrotem', () => {
    expect(readout({ narzedzie: 'wygladzanie', slowo: 0x12345678 }, 'wynik po wygładzeniu')).toBe(`0x2B7E_4A2D`);
    expect(readout({ narzedzie: 'wygladzanie', kierunek: 'odwroc', slowo: 0x2b7e4a2d }, 'odtworzone słowo stanu')).toBe(`0x1234_5678`);
    for (const w of [0, 1, 0xffffffff, 0xdeadbeef]) {
      const there = readout({ narzedzie: 'wygladzanie', slowo: w }, 'wynik po wygładzeniu');
      const back = readout({ narzedzie: 'wygladzanie', kierunek: 'odwroc', slowo: parseInt(there.slice(2).replace('_', ''), 16) }, 'odtworzone słowo stanu');
      expect(parseInt(back.slice(2).replace('_', ''), 16)).toBe(w);
    }
  });
});
it('pułapka 1: 600 → 0 z 10, 624 → 10 z 10 (ziarna 1–20)', () => {
  const demo = traps[0].demo!;
  for (const seed of SEEDS_20) {
    const out = (k: number): string => { const env = makeEnv(seed, { wyniki: k }); return demo.readouts!(demo.init(env), env).find((r) => r.label === 'przewidziane poprawnie')!.text; };
    expect(out(600)).toBe('0 z 10');
    expect(out(624)).toBe('10 z 10');
  }
});
it('pułapka 2: po 1 000 wynikach stan prawie pusty ma kilka procent, stan z ziarna około połowy (ziarna 1–20)', () => {
  const demo = traps[1].demo!;
  for (const seed of SEEDS_20) {
    const first = (start: string): number => { const env = makeEnv(seed, { start }); return Number(demo.readouts!(demo.init(env), env)[0].value); };
    expect(first('dziesiec'), `ziarno ${seed}`).toBeGreaterThan(0.01);
    expect(first('dziesiec'), `ziarno ${seed}`).toBeLessThan(0.06);
    expect(first('ziarno'), `ziarno ${seed}`).toBeGreaterThan(0.48);
    expect(first('ziarno'), `ziarno ${seed}`).toBeLessThan(0.52);
  }
});
it('podpisy w kadrze: kroki (3 ziarna), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sets: Array<Record<string, unknown>> = [{}, { start: 'ziarno' }, { start: 'dziesiec', paczka: 500 }, { paczka: 1 }, { narzedzie: 'atak', wyniki: 1 }, { narzedzie: 'atak', wyniki: 623 }, { narzedzie: 'atak', wyniki: 700 }, { narzedzie: 'wygladzanie', slowo: 0 }, { narzedzie: 'wygladzanie', slowo: 4294967295, kierunek: 'odwroc' }];
  for (const p of sets) { const env = makeEnv(DEFAULT, { ...Object.fromEntries(lesson.sandbox.params.map((d) => [d.id, d.default])), ...p } as never); expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]); }
  for (const k of [590, 600, 615, 623, 624, 640]) { const d = traps[0].demo!, env = makeEnv(DEFAULT, { wyniki: k }); expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 1, ${k}`)).toEqual([]); }
  for (const start of ['dziesiec', 'ziarno']) { const d = traps[1].demo!, env = makeEnv(DEFAULT, { start }); expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `pułapka 2, ${start}`)).toEqual([]); }
  const z3 = task('4.10-z3') as PredictTask;
  for (const show of [false, true]) { const env = makeEnv(DEFAULT, { show }); expect(labelProblems(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, `z3, ${show}`)).toEqual([]); }
});
it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now();
    for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});
it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.body, t.claim);
  for (const t of lesson.tasks) if (t.kind === 'wybor') for (const o of t.options) texts.push(String(o.text), String(o.why));
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation, ...s.predict.hints);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: odmiana przy 624, ziarno jak RandomState, wielka litera, zapis szesnastkowy z podkreśleniem', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  const why = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));
  const all = [...lesson.steps.flatMap((s) => [what(s.id), why(s.id)]), ...lesson.traps.map((t) => t.body), ...lesson.tasks.flatMap((t) => [t.prompt, t.explanation, ...t.hints, ...(t.kind === 'kolejnosc' ? (t as OrderTask).items.map((i) => i.text) : [])])].join('\n');
  // dopełniacz po „624” bez przyimka „z/o/tablica” to błąd odmiany (624 kończy się na 4)
  expect(all).not.toMatch(/(?<!\bz |\bo |tablicę )624 (kolejnych |wyników|słów|identyfikatorów)/);
  expect(what('slowa')).toContain('624 słowa po 4 bajty');
  expect(what('slowa')).toContain('np.random.RandomState(2026)');
  expect(what('slowa')).toContain('random.seed(2026)');
  expect(what('przewidywanie')).toContain('Tester zebrał 624 kolejne identyfikatory z generatora zasianego ziarnem 2026 (jak w kroku 1)');
  expect(why('przewidywanie')).toContain('Skoro 624 wyniki dają cały stan');
  expect(what('odpowiedz')).toContain('Okres 2^');
  expect(richToPlain(lesson.traps[0].body)).toContain('Okres mówi tylko');
  expect(what('zera')).toMatch(/w paczce 1 — \d/);
  expect(lesson.sheet.python.map((p) => p.note ?? '').join(' ')).toContain('wszystkie 5 przewidzianych liczb zgadza się');
  // RandomState(2026) i init_genrand dają ten sam pierwszy wynik (Python: 0x38270901), random.seed(2026) inny (0x1e7ea419)
  expect(new MersenneTwister(2026).nextOutput()).toBe(0x38270901);
  expect(what('wygladzanie')).toMatch(/0x[0-9A-F]{4}_[0-9A-F]{4}/);
});
