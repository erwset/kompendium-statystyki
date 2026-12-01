/**
 * Lekcja 6.3 — testy szczegółowe (poza testem dymnym z describeLesson):
 * przebieg domyślny, przeliczenie ogonów i wzorów z surowych średnich w stanie (inną drogą niż model.ts),
 * działania w tekstach, klucze odpowiedzi i liczby ze specyfikacji, zdania zależne od losowania,
 * suwak i przełącznik kroków, animacje, podpisy sceny, odnośniki do słownika.
 *
 * Symulacja to 10 000 średnich na liczebność (ok. 1 s na ziarno), więc testy wieloziarnowe biorą 4 ziarna (trzy z nich liczy i tak test dymny).
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks } from '../../src/engine/tasks';
import type { ChoiceTask, Demo, FindErrorTask, LiveFormula, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_ID, type State } from '../../src/lessons/6.3/lesson';
import { COVER200, DEFAULT_SEED_6_3, N_BELL, SHEET_PY, anchorAt } from '../../src/lessons/6.3/model';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const D = DEFAULT_SEED_6_3;
const SEEDS = [1, 2, 12345, D];
/** Prawda policzona niezależnie (scipy): średnia i odchylenie czasu sesji, Arena, klatki jednej sesji. */
const MU = 17.99163;
const SD = 20.09841;
const FRAME_MU = 20.05;
const FRAME_ALL = 5.572;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
const at = (states: State[], id: string): State => states[idx(id)];
const F = (states: State[], env: ReturnType<typeof makeEnv>, id: string): LiveFormula[] => lesson.steps[idx(id) - 1].formulas!(at(states, id), env);

/** Ogony liczone bezpośrednio z tablicy średnich. */
function tails(means: ArrayLike<number>, mu: number, se: number): { r: number; l: number; n: number } {
  let r = 0;
  let l = 0;
  for (let i = 0; i < means.length; i++) {
    if (means[i] > mu + 1.96 * se) r++;
    if (means[i] < mu - 1.96 * se) l++;
  }
  return { r, l, n: means.length };
}
function sdOf(xs: ArrayLike<number>): number {
  let s = 0;
  let q = 0;
  for (let i = 0; i < xs.length; i++) {
    s += xs[i];
    q += xs[i] * xs[i];
  }
  return Math.sqrt(q / xs.length - (s / xs.length) ** 2);
}
const medianOf = (xs: ArrayLike<number>): number => {
  const a = Array.from(xs).sort((x, y) => x - y);
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
};

describe('lekcja 6.3 — rachunki', () => {
  it('przebieg domyślny jest typowy (kryteria wyboru ziarna)', () => {
    const { states } = runSteps(lesson, D);
    const end = states[states.length - 1];
    const t30 = tails(end.slide!.means, MU, SD / Math.sqrt(30));
    expect(t30.r / t30.n).toBeGreaterThan(0.038);
    expect(t30.r / t30.n).toBeLessThan(0.042);
    expect(t30.l / t30.n).toBeGreaterThan(0.004);
    expect(t30.l / t30.n).toBeLessThan(0.007);
    const [c100, c200] = end.closer!.map((s) => tails(s.means, MU, SD / Math.sqrt(s.n)));
    expect(Math.round((1000 * c100.l) / c100.n) / 10).toBeLessThan(1.5);
    for (const v of [c200.r, c200.l]) {
      expect(Math.round((1000 * v) / c200.n) / 10).toBeGreaterThanOrEqual(1.5);
      expect(Math.round((1000 * v) / c200.n) / 10).toBeLessThanOrEqual(3.5);
    }
    let above = 0;
    for (let k = 0; k < end.rule.means.length; k++) if (end.rule.means[k] + (2 * end.rule.sds![k]) / Math.sqrt(30) < MU) above++;
    expect(above / end.rule.means.length).toBeGreaterThan(0.098);
    expect(above / end.rule.means.length).toBeLessThan(0.112);
  }, LESSON_TEST_TIMEOUT);

  it('wzory kroków zgadzają się z przeliczeniem z surowych średnich (3 ziarna)', () => {
    for (const seed of [D, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed);
      const end = states[states.length - 1];
      const t2 = tails(end.pair.means, MU, SD / Math.SQRT2);
      const og = F(states, env, 'ogony').map((f) => f.result.value);
      expect(og[0]).toBeCloseTo(45.84, 9);
      expect(og[1]).toBeCloseTo(t2.r / t2.n, 9);
      expect(og[3]).toBeCloseTo(t2.l / t2.n, 9);
      expect(F(states, env, 'pary')[0].result.value).toBeCloseTo(14.21, 9);
      const t30 = tails(end.slide!.means, MU, SD / Math.sqrt(30));
      expect(F(states, env, 'trzydziesci')[1].result.value).toBeCloseTo(t30.r / t30.n, 9);
      expect(F(states, env, 'blizej').map((f) => f.result.value)).toEqual(end.closer!.map((s) => tails(s.means, MU, SD / Math.sqrt(s.n))).map((t) => t.l / t.n));
      // symulacja: środek i szerokość średnich zgodne z prawdą (do szumu)
      expect(Math.abs(sdOf(end.slide!.means) / (SD / Math.sqrt(30)) - 1)).toBeLessThan(0.06);
      expect(Math.abs(sdOf(end.one!.means) - Math.sqrt(15.0475 + 0.16))).toBeLessThan(0.12);
      expect(F(states, env, 'zalezne')[1].result.value).toBeCloseTo(3.9, 9);
      expect(F(states, env, 'zalezne')[0].result.value).toBeCloseTo(0.557, 9);
      let a = 0;
      let b = 0;
      for (let k = 0; k < end.rule.means.length; k++) {
        const h = (2 * end.rule.sds![k]) / Math.sqrt(30);
        if (end.rule.means[k] + h < MU) a++;
        if (end.rule.means[k] - h > MU) b++;
      }
      const odp = F(states, env, 'odpowiedz');
      expect(odp[0].result.value).toBeCloseTo(a / 10000, 9);
      expect(odp[1].result.value).toBeCloseTo(b / 10000, 9);
    }
  }, LESSON_TEST_TIMEOUT);

  it('pokazane składniki dają pokazany wynik (teksty kroków, pułapek, zadań, ściągi)', () => {
    let found = 0;
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((s, i) => {
        for (const t of [s.what, s.why]) found += expectArithmetic(richToPlain(resolveText(t, states[i + 1], env)), `ziarno ${seed}, krok ${s.id}`);
      });
    }
    expect(found).toBeGreaterThan(25);
    const statics = [
      ...lesson.traps.map((t) => t.body),
      ...flattenTasks(lesson.tasks).flatMap((t) => [t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : []), ...(t.kind === 'wybor' ? t.options.map((o) => o.why) : [])]),
      ...lesson.sheet.words.map((w) => w.note ?? ''),
    ];
    statics.forEach((t, i) => expectArithmetic(richToPlain(t), `teksty stałe ${i}`));
  }, LESSON_TEST_TIMEOUT);

  it('klucze odpowiedzi i liczby ze specyfikacji', () => {
    const tasks = flattenTasks(lesson.tasks);
    const z3 = tasks.find((t) => t.id === '6.3-z3') as NumericTask;
    expect(z3.answer).toBeCloseTo(3.92, 2);
    expect(z3.mistakes![0].value).toBeCloseTo(0.559, 3);
    const z2 = tasks.find((t) => t.id === '6.3-z2') as ChoiceTask;
    expect(z2.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['awaria']);
    expect(richToPlain(z2.options[3].why)).toContain('7,9% / 0,0%');
    expect(richToPlain(z2.options[1].why)).toContain('4,0% / 3,0%');
    const z4 = tasks.find((t) => t.id === '6.3-z4') as FindErrorTask;
    expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's2']);
    expect(richToPlain(z4.segments[1].why)).toContain('ok. 90% sesji');
    expect(richToPlain(z4.segments[2].text)).toContain('= 0,28 min');
    const z1 = tasks.find((t) => t.id === '6.3-z1') as PredictTask;
    const env = makeEnv(D, defaultParams(z1.demo!.params));
    const st = z1.demo!.init(env);
    expect(z1.reveal(200, st, env).verdict).toBe('trafione');
    expect(z1.reveal(30, st, env).verdict).toBe('daleko');
    expect(richToPlain(z1.reveal(30, st, env).comment)).toMatch(/prawy ogon ma 4,[01]%, a lewy 0,5%/);
    expect(z1.reveal(100, st, env).verdict).toBe('blisko');
    expect(z1.reveal(5000, st, env).verdict).toBe('daleko');
    const q = richToPlain(resolveText(lesson.question, runSteps(lesson, D).states[0], makeEnv(D, {})));
    expect(q).toContain('mediana 12 min, średnia 18 min, a 3,7% sesji');
    const w1 = richToPlain(resolveText(lesson.steps[0].what, runSteps(lesson, D).states[1], makeEnv(D, {})));
    expect(w1).toContain('średnia 17,99 min');
    expect(w1).toContain('odchylenie 20,10 min');
    expect(richToPlain(lesson.traps[2].body)).toContain('= 3,90 ms');
    expect(richToPlain(lesson.traps[2].body)).toContain('5,57 / 10 = 0,56 ms');
  });

  it('poprawki po kontroli: kotwice, strona chybień, kształt czasu klatki, ściąga', () => {
    // kotwice: 150 sesji tuż pod progiem (pokazane z dwoma miejscami), 200 pierwsza w kryterium
    expect(N_BELL).toBe(200);
    expect(anchorAt(150).left).toBeLessThan(1.5);
    expect(COVER200.n).toBe(N_BELL);
    const z1 = flattenTasks(lesson.tasks).find((t) => t.id === '6.3-z1') as PredictTask;
    const env = makeEnv(D, defaultParams(z1.demo!.params));
    const c = richToPlain(z1.reveal(200, z1.demo!.init(env), env).comment);
    expect(c).toContain('przy 150 sesjach 3,38% / 1,45% (lewy tuż pod progiem)');
    expect(c).toContain('przy 100 sesjach ogony 3,53% / 1,26%');
    // teksty kroków: strona chybień wyjaśniona, chybienia przy 200 sesjach, „w tym losowaniu” przy Pareto
    const { states } = runSteps(lesson, D);
    const what = (id: string) => richToPlain(resolveText(lesson.steps.find((s) => s.id === id)!.what, states[lesson.steps.findIndex((s) => s.id === id) + 1], makeEnv(D, {})));
    const why = (id: string) => richToPlain(resolveText(lesson.steps.find((s) => s.id === id)!.why, states[lesson.steps.findIndex((s) => s.id === id) + 1], makeEnv(D, {})));
    expect(what('odpowiedz')).toContain('Skąd ta strona, skoro za gruby jest prawy ogon średnich?');
    expect(why('odpowiedz')).toContain('chybia ok. 6 razy na 100 (zamiast ok. 5)');
    expect(why('ogony')).toContain('z której strony częściej, pokaże krok 9');
    expect(what('pareto')).toContain('Szerokość środkowej połowy średnich w tym losowaniu');
    // czas klatki Areny ma jeden nierówny garb, nie trzy
    const all = [
      ...lesson.steps.map((s) => why(s.id)),
      what('zalezne'),
      ...flattenTasks(lesson.tasks).flatMap((t) => [t.explanation, ...t.hints, ...(t.kind === 'wybor' ? t.options.flatMap((o) => [o.text, o.why]) : [])]),
    ].map((t) => richToPlain(t)).join('\n');
    expect(all).not.toMatch(/garb/);
    for (const pop of ['klatka']) {
      const st = runSteps(lesson, D, { pop }).states;
      const i = lesson.steps.findIndex((s) => s.id === 'inne');
      expect(richToPlain(resolveText(lesson.steps[i].what, st[i + 1], makeEnv(D, { pop })))).toContain('trzy grupy sprzętu (słaby, średni, mocny) nałożone na siebie');
    }
    const z2 = flattenTasks(lesson.tasks).find((t) => t.id === '6.3-z2') as ChoiceTask;
    expect(richToPlain(z2.explanation)).toMatch(/a nawet przy 1\s000 sesjach lewy ogon ma dopiero 1,0%/);
    // ściąga: wynik kodu Pythona dla tego ziarna (uruchomiony w numpy)
    const note = lesson.sheet.python.map((p) => p.note ?? '').join('\n');
    expect(SHEET_PY.seed).toBe(7);
    expect(note).toContain('`0.0395` i `0.0058` przy 30, `0.0331` i `0.016` przy 200');
  });

  it('zdania zależne od losowania są prawdziwe na wielu ziarnach', () => {
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_ID)!.predict!;
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      const end = states[states.length - 1];
      expect(medianOf(end.pair.means), `ziarno ${seed}`).toBeLessThan(MU);
      expect(medianOf(end.pareto!.means)).toBeLessThan(3);
      const iqr = (xs: Float64Array): number => {
        const a = Array.from(xs).sort((x, y) => x - y);
        return a[Math.round(0.75 * (a.length - 1))] - a[Math.round(0.25 * (a.length - 1))];
      };
      const ratio = iqr(end.pareto!.means) / iqr(end.paretoBig!.means);
      expect(ratio).toBeGreaterThan(1.6);
      expect(ratio).toBeLessThan(2.5);
      expect(sdOf(end.one!.means)).toBeGreaterThan(3.6);
      // „prawie zawsze z zaniżeniem”
      let a = 0;
      let b = 0;
      for (let k = 0; k < end.rule.means.length; k++) {
        const h = (2 * end.rule.sds![k]) / Math.sqrt(30);
        if (end.rule.means[k] + h < MU) a++;
        if (end.rule.means[k] - h > MU) b++;
      }
      expect(a).toBeGreaterThan(10 * b);
      expect(p.reveal(200, at(states, 'blizej'), env).verdict).toBe('trafione');
      expect(p.reveal(30, at(states, 'blizej'), env).verdict).toBe('daleko');
      const txt = lesson.steps.map((s, i) => richToPlain(resolveText(s.what, states[i + 1], env)) + richToPlain(resolveText(s.why, states[i + 1], env))).join(' ');
      expect(/NaN|undefined|Infinity/.test(txt)).toBe(false);
    }
  }, LESSON_TEST_TIMEOUT);

  it('suwak w kroku 4 i przełącznik w kroku 6: każde ustawienie', () => {
    for (const n of [2, 5, 10, 30, 50, 100, 200, 400]) {
      const { states, env } = runSteps(lesson, D, { n });
      const st = at(states, 'trzydziesci');
      expect(st.slide!.n).toBe(n);
      const t = tails(st.slide!.means, MU, SD / Math.sqrt(n));
      const what = richToPlain(resolveText(lesson.steps[idx('trzydziesci') - 1].what, st, env));
      const ok = [t.r, t.l].every((v) => Math.round((1000 * v) / t.n) / 10 >= 1.5 && Math.round((1000 * v) / t.n) / 10 <= 3.5);
      expect(what.includes('przechodzi sprawdzian'), `n = ${n}`).toBe(ok);
    }
    const truth = { klatka: [FRAME_MU, 3.879111 / Math.sqrt(5)], przyciecie: [0.3, Math.sqrt(0.21 / 30)], awaria: [0.01, Math.sqrt(0.0099 / 100)] } as const;
    for (const pop of ['klatka', 'przyciecie', 'awaria'] as const) {
      const { states, env } = runSteps(lesson, D, { pop });
      const st = at(states, 'inne');
      expect(st.other!.pop).toBe(pop);
      const t = tails(st.other!.means, truth[pop][0], truth[pop][1]);
      expect(F(states, env, 'inne')[0].result.value).toBeCloseTo(t.r / t.n, 9);
      expect(Math.abs(medianOf(st.other!.means) - truth[pop][0])).toBeLessThan(pop === 'klatka' ? 0.2 : 0.02);
    }
    expect(FRAME_ALL).toBeCloseTo(Math.sqrt(3.879 ** 2 + 16), 2);
  }, LESSON_TEST_TIMEOUT);
});

describe('lekcja 6.3 — scena', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 po kroku; klatki szybkie; bez znikania aktorów', () => {
    const { states, env, views } = runSteps(lesson, D);
    lesson.steps.forEach((s, k) => {
      if (!s.animate) return;
      expect(s.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(s.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      expect(s.animate.lead).toBeDefined();
      s.animate.frame(states[k], states[k + 1], 0.5, env);
      const t0 = performance.now();
      for (const t of [0.2, 0.4, 0.6, 0.8]) s.animate.frame(states[k], states[k + 1], t, env);
      expect((performance.now() - t0) / 4).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, D)).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('podpisy nie nachodzą na siebie i nie wychodzą poza kadr', () => {
    const problems: string[] = [];
    const check = (spec: SceneSpec, area: { W: number; H: number }, where: string): void => {
      problems.push(...labelProblems(spec, area.W, area.H, where));
    };
    for (const seed of [D, 2, 12345]) {
      const { states, env, views } = runSteps(lesson, seed);
      views.forEach((v, i) => check(v, AREA.kroki, `ziarno ${seed}, pozycja ${i}`));
      lesson.steps.forEach((s, k) => {
        if (s.animate) for (const t of [0.1, 0.5, 0.9]) check(s.animate.frame(states[k], states[k + 1], t, env), AREA.kroki, `krok ${s.id}, t = ${t}`);
      });
    }
    for (const p of [{ n: 2 }, { n: 400 }, { pop: 'przyciecie' }, { pop: 'awaria' }] as Array<Record<string, number | string>>) check(runSteps(lesson, D, p).views[idx('pop' in p ? 'inne' : 'trzydziesci')], AREA.kroki, JSON.stringify(p));
    const demoCheck = (demo: Demo<unknown>, area: { W: number; H: number }, where: string, variants: Array<Record<string, unknown>>): void => {
      for (const p of variants) {
        const env = makeEnv(D, { ...defaultParams(demo.params), ...(p as object) });
        check(demo.view(demo.init(env), env), area, `${where} ${JSON.stringify(p)}`);
      }
    };
    demoCheck(lesson.sandbox, AREA.piaskownica, 'piaskownica', [{}, ...['klatka', 'przyciecie', 'awaria', 'pareto', 'jedna'].map((pop) => ({ pop })), { n: 2 }, { n: 1000 }, { pop: 'awaria', n: 1000 }, { pop: 'pareto', n: 1000 }]);
    demoCheck(lesson.traps[0].demo!, AREA.pulapki, 'pułapka 1', [{}]);
    demoCheck(lesson.traps[1].demo!, AREA.pulapki, 'pułapka 2', [{ dane: '5000' }, { dane: '50' }]);
    demoCheck(lesson.traps[2].demo!, AREA.pulapki, 'pułapka 3', [{ klatki: '100' }, { klatki: '1000' }]);
    for (const t of flattenTasks(lesson.tasks)) {
      const demo = 'demo' in t ? (t.demo as Demo<unknown> | undefined) : undefined;
      if (demo) demoCheck(demo, AREA.zadania, `zadanie ${t.id}`, [{}, { n: 2 }, { n: 400 }]);
    }
    expect(problems).toEqual([]);
  }, LESSON_TEST_TIMEOUT);

  it('odnośniki [[…]] trafiają w słownik; hasło lekcji ma lekcję 6.3', () => {
    const { states, env } = runSteps(lesson, D);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links).toEqual(expect.arrayContaining(['centralne twierdzenie graniczne']));
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    expect(findTerm('centralne twierdzenie graniczne')?.lessons).toContain('6.3');
  });
});
