/**
 * Lekcja 2.16 „Gdzie będzie tłok, gdy zmienimy jedno przejście?" — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson).
 *   2. Liczby ze specyfikacji przeliczone inną drogą (potęgowanie macierzy, bez funkcji z model.ts).
 *   3. „Pokazane składniki dają pokazany wynik": kalkulator wzoru z liczb na ekranie, ziarna 1–20.
 *   4. Ślad jednego awatara (jedyna losowość kroków) i symulacja w piaskownicy na wielu ziarnach.
 *   5. Zadania: klucze, pomyłki; piaskownica na siatce ustawień.
 *   6. Animacje, podpisy w kadrze, słownik, przebieg domyślny.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradePredict } from '../../src/engine/tasks';
import type { FormulaToken, LiveFormula, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { type State } from '../../src/lessons/2.16/lesson';
import { simShares } from '../../src/lessons/2.16/sandbox';
import { DEFAULT_ZONE_CHAIN, ZONE_IDS, ZONE_NEIGHBORS } from '../../src/world';
import { describeLesson, LESSON_TEST_TIMEOUT, lessonEnv, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

// ───────────────────────────── niezależny rachunek ─────────────────────────────

const N = 6;
const H = ZONE_IDS.indexOf('hol');
const T = ZONE_IDS.indexOf('taras');
const TU = ZONE_IDS.indexOf('tunel');
const A = ZONE_IDS.indexOf('arena');
const W = ZONE_IDS.indexOf('warsztat');
const G = ZONE_IDS.indexOf('galeria');

type M = number[][];
const matrix = (next: Record<string, Partial<Record<string, number>>>): M =>
  ZONE_IDS.map((a) => {
    const r = ZONE_IDS.map((b) => next[a][b] ?? 0);
    const s = r.reduce((x, y) => x + y, 0);
    return r.map((x) => x / s);
  });
const vecTimes = (v: number[], P: M): number[] => P[0].map((_, j) => v.reduce((s, x, i) => s + x * P[i][j], 0));
/** Rozkład stacjonarny potęgowaniem (średnia dwóch kolejnych kroków gasi kołysanie). */
function stationary(P: M): number[] {
  let v = new Array(N).fill(1 / N);
  for (let k = 0; k < 4000; k++) v = vecTimes(v, P);
  const w = vecTimes(v, P);
  return v.map((x, i) => (x + w[i]) / 2);
}
const DWELL = ZONE_IDS.map((z) => DEFAULT_ZONE_CHAIN.dwell[z].mean);
function crowd(P: M, dwell = DWELL, avatars = 200): { visits: number[]; time: number[]; av: number[]; sum: number } {
  const visits = stationary(P);
  const prods = visits.map((v, i) => v * dwell[i]);
  const sum = prods.reduce((a, b) => a + b, 0);
  const time = prods.map((x) => x / sum);
  return { visits, time, av: time.map((x) => x * avatars), sum };
}
const P = matrix(DEFAULT_ZONE_CHAIN.next as Record<string, Partial<Record<string, number>>>);
const C0 = crowd(P);
const r1 = (x: number): number => Math.round(x * 10) / 10;

describe('2.16: liczby ze specyfikacji, policzone inną drogą', () => {
  it('rozkład po 1 i 2 krokach, udział Holu w kolejnych krokach, „stoją” po 26 / 27 krokach', () => {
    const e = (z: number): number[] => ZONE_IDS.map((_, i) => (i === z ? 1 : 0));
    const d1 = vecTimes(e(H), P);
    const d2 = vecTimes(d1, P);
    expect(d1.map((x) => +x.toFixed(3))).toEqual([0, 0.35, 0, 0.25, 0.4, 0]);
    expect(d2.map((x) => +x.toFixed(3))).toEqual([0.605, 0, 0.175, 0, 0, 0.22]);
    let v = e(H);
    const hol: number[] = [];
    for (let k = 0; k <= 8; k++) {
      hol.push(+v[H].toFixed(3));
      v = vecTimes(v, P);
    }
    expect(hol).toEqual([1, 0, 0.605, 0, 0.47, 0.045, 0.399, 0.09, 0.353]);
    const pi = stationary(P);
    const settle = (z: number): number => {
      const ds: number[][] = [e(z)];
      for (let k = 0; k < 300; k++) ds.push(vecTimes(ds[k], P));
      let k = 300;
      while (k > 0 && ds[k - 1].every((x, j) => Math.abs(x - pi[j]) <= 0.01)) k--;
      return k;
    };
    expect([settle(H), settle(A)]).toEqual([26, 27]);
  });

  it('rozkład stacjonarny, udział czasu i awatary z 200', () => {
    expect(C0.visits.map((x) => +(x * 100).toFixed(1))).toEqual([23.0, 14.5, 14.3, 5.8, 22.3, 20.1]);
    expect(+C0.sum.toFixed(2)).toBe(45.63);
    expect(C0.time.map((x) => +(x * 100).toFixed(1))).toEqual([15.1, 14.3, 21.9, 5.0, 3.9, 39.7]);
    expect(C0.av.map(r1)).toEqual([30.3, 28.6, 43.8, 10.1, 7.8, 79.4]);
  });

  it('zmiana z pytania: Arena zyskuje najwięcej; różnice z pokazanych liczb jak w specyfikacji', () => {
    const P2 = P.map((r) => [...r]);
    P2[H] = [0, (0.35 / 0.75) * 0.95, 0, 0.05, (0.4 / 0.75) * 0.95, 0];
    const c = crowd(P2);
    expect(c.av.map(r1)).toEqual([25.8, 30.9, 47.4, 1.7, 8.4, 85.7]);
    expect(c.av.map((a, z) => r1(r1(a) - r1(C0.av[z])))).toEqual([-4.5, 2.3, 3.6, -8.4, 0.6, 6.3]);
    const step = runSteps(lesson, 1).states[7];
    const pred = lesson.steps[6].predict!;
    expect(gradePredict(pred, 'arena', step, lessonEnv(lesson, 1)).verdictKind).toBe('trafione');
    for (const z of ['galeria', 'tunel', 'hol']) expect(gradePredict(pred, z, step, lessonEnv(lesson, 1)).verdictKind).toBe('daleko');
  });

  it('zadania: klucze i pomyłki', () => {
    const tasks = flattenTasks(lesson.tasks);
    const t2 = tasks.find((t) => t.id === '2.16-z2') as NumericTask;
    expect(t2.answer).toBeCloseTo(P[A][TU] * P[TU][H], 12);
    expect(t2.answer).toBeCloseTo(0.2925, 12);
    expect(t2.mistakes!.map((m) => +m.value.toFixed(4))).toEqual([0.45, 0.65, +stationary(P)[H].toFixed(4)]);
    const t3 = tasks.find((t) => t.id === '2.16-z3') as NumericTask;
    const c3 = crowd(P, DWELL.map((d, z) => (z === TU ? 30 : d)));
    expect(t3.answer).toBeCloseTo(c3.time[TU] * 100, 9);
    expect(+t3.answer.toFixed(1)).toBe(13.2);
    expect(t3.mistakes!.map((m) => +m.value.toFixed(1))).toEqual([22.3, 14.7]);
    // zadanie 1: Arena → Tunel 0,35
    const P1 = P.map((r) => [...r]);
    P1[A] = [0, 0, 0.65, 0, 0.35, 0];
    const c1 = crowd(P1);
    expect(c1.av.map(r1)).toEqual([24.3, 30.1, 60.1, 8.1, 4.8, 72.5]);
    expect([+(c0visit(A) * 100).toFixed(1), +(c1.visits[A] * 100).toFixed(1)]).toEqual([20.1, 20.4]);
    const z1b = tasks.find((t) => t.id === '2.16-z1b') as PredictTask;
    expect(z1b.samples.correct).toBe('warsztat');
    const z1a = tasks.find((t) => t.id === '2.16-z1a');
    expect(z1a && z1a.kind === 'wybor' && z1a.options.find((o) => o.correct)?.id).toBe('mniej');
    // podpowiedzi 3: awatary liczone z pokazanego udziału
    const z1 = lesson.tasks.find((t) => t.id === '2.16-z1')!;
    const h1 = richToPlain(z1.hints[2]).replace(/ /g, ' ');
    expect(h1).toContain('30,05% czasu, czyli 200 × 0,3005 = 60,1 awatara');
    expect(h1).toContain('36,25%, czyli 200 × 0,3625 = 72,5');
    expect(richToPlain(z1b.hints[2])).toContain('21,9% → 30,05% czasu');
    // zadanie 3: tabela sprzed zmiany przed odpowiedzią, suma iloczynów w treści
    expect(t3.prompt).toContain('suma iloczynów „udział wizyt × średni czas” wynosi 45,63 s');
    const spec = t3.demo!.view(t3.demo!.init(makeEnv(1, {})), makeEnv(1, {}));
    const tab = spec.overlays?.[0];
    expect(tab?.kind === 'table' && tab.rows.map((r) => r.header)).toEqual(['udział wizyt', 'średni czas wizyty', 'udział czasu']);
    expect(tab?.kind === 'table' && tab.rows[0].cells[TU].text).toBe('22,3%');
  });

  it('wzory i podpisy kroków zgadzają się z niezależnym rachunkiem', () => {
    const { states, env } = runSteps(lesson, 2);
    const f = (k: number): LiveFormula[] => lesson.steps[k].formulas!(states[k + 1], env);
    expect(f(2)[0].result.value).toBeCloseTo(0.605, 12);
    expect(f(4)[0].result.value).toBeCloseTo(stationary(P)[H], 9);
    expect(f(5)[0].result.value).toBeCloseTo(C0.time[A], 9);
    expect(f(5)[1].result.value).toBeCloseTo(C0.sum, 9);
    const labels = (spec: SceneSpec): string[] => spec.actors.flatMap((a) => (a.kind === 'labels' ? a.items.filter((l) => String(l.key).startsWith('wartosc-')).map((l) => l.text) : []));
    expect(labels(lesson.view(states[6], env))).toEqual(C0.av.map((a) => a.toFixed(1).replace('.', ',')));
    expect(labels(lesson.view(states[7], env))[A]).toBe('85,7 (+6,3)');
  });
});

const c0visit = (z: number): number => C0.visits[z];

// ───────────────────────────── pokazane liczby dają pokazany wynik ─────────────────────────────

/** Wartość wzoru policzona z NAPISÓW składników (× i / przed + i −, nawiasy). */
function evalShown(expr: FormulaToken[]): number {
  const toks = expr.map((t) => (typeof t === 'string' ? t : parseNumber(t.text)!));
  let pos = 0;
  const atom = (): number => {
    const t = toks[pos++];
    if (t === '(') {
      const v = sum();
      pos++;
      return v;
    }
    return typeof t === 'number' ? t : Number(String(t).replace(',', '.'));
  };
  const prod = (): number => {
    let v = atom();
    while (toks[pos] === '×' || toks[pos] === '/') v = toks[pos++] === '×' ? v * atom() : v / atom();
    return v;
  };
  const sum = (): number => {
    let v = prod();
    while (toks[pos] === '+' || toks[pos] === '−') v = toks[pos++] === '+' ? v + prod() : v - prod();
    return v;
  };
  return sum();
}

function expectShownFormula(f: LiveFormula, where: string): void {
  if (f.expr.length === 1) return;
  const text = f.result.text;
  const shown = parseNumber(text)!;
  const d = (/,(\d+)/.exec(text)?.[1] ?? '').length;
  const v = evalShown(f.expr) * (text.endsWith('%') ? 100 : 1);
  expect(Math.abs(Math.round(v * 10 ** d) / 10 ** d - shown), `${where}: „${f.result.label}” = ${text}, z pokazanych składników ${v}`).toBeLessThan(1e-9);
}

describe('2.16: pokazane składniki dają pokazany wynik', () => {
  it('kroki na ziarnach 1–20, piaskownica i teksty', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        const fs = step.formulas?.(s, env) ?? [];
        fs.forEach((f, i) => {
          expectShownFormula(f, `ziarno ${seed}, krok ${step.id}, wzór ${i + 1}`);
          if (f.note) expectArithmetic(richToPlain(f.note), `ziarno ${seed}, krok ${step.id}, uwaga ${i + 1}`);
        });
        for (const t of [step.what, step.why]) expectArithmetic(richToPlain(resolveText(t, s, env)), `ziarno ${seed}, krok ${step.id}`);
      });
    }
    // piaskownica: siatka stref i czasów
    for (const strefa of ZONE_IDS) {
      for (const czas of [0, 5, 60, 120]) {
        const env = makeEnv(1, { ...defaultParams(lesson.sandbox.params), strefa, czas, przejscie: 'hol-taras' });
        const s = lesson.sandbox.init(env);
        lesson.sandbox.formulas!(s, env).forEach((f) => expectShownFormula(f, `piaskownica ${strefa} ${czas}`));
      }
    }
    // zadania, pułapki, ściąga
    const texts: string[] = [];
    for (const t of flattenTasks(lesson.tasks)) {
      texts.push(t.prompt, t.explanation, ...t.hints);
      if (t.kind === 'liczbowe') texts.push(...t.solution, ...(t.mistakes ?? []).map((m) => m.message));
      if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    }
    for (const tr of lesson.traps) texts.push(tr.body, tr.claim);
    for (const w of lesson.sheet.words) texts.push(w.note ?? '');
    let found = 0;
    texts.forEach((t, i) => (found += expectArithmetic(richToPlain(t), `tekst ${i}`)));
    expect(found).toBeGreaterThan(5);
  });
});

// ───────────────────────────── losowość ─────────────────────────────

describe('2.16: ślad awatara i symulacja', () => {
  it('ślad idzie tylko przez drzwi, a tekst kroku 1 opisuje właśnie ten ślad (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env } = runSteps(lesson, seed);
      const s = states[1] as State;
      expect(s.walk[0]).toBe(H);
      for (let k = 1; k < s.walk.length; k++) expect(ZONE_NEIGHBORS[ZONE_IDS[s.walk[k - 1]]]).toContain(ZONE_IDS[s.walk[k]]);
      const what = richToPlain(resolveText(lesson.steps[0].what, s, env));
      const names = ['Hol', 'Galeria', 'Warsztat', 'Taras', 'Tunel', 'Arena'];
      expect(what).toContain(s.walk.map((z) => names[z]).join(' → '));
      const back = s.walk.slice(1).filter((z) => z === H).length;
      expect(what).toContain(back === 0 ? 'ani razu nie wrócił do Holu' : `do Holu wrócił ${back} ${back === 1 ? 'raz' : 'razy'}`);
    }
  });

  it('pierwsze przejście ma rozkład z wiersza Holu (200 ziaren, 4 błędy standardowe)', () => {
    const counts = new Array(N).fill(0);
    for (let seed = 1; seed <= 200; seed++) counts[(lesson.setup(lessonEnv(lesson, seed)) as State).walk[1]]++;
    for (let z = 0; z < N; z++) expect(Math.abs(counts[z] / 200 - P[H][z])).toBeLessThanOrEqual(4 * Math.sqrt((P[H][z] * (1 - P[H][z])) / 200) + 1e-9);
  });

  it('symulacja 1 000 awatarów przez 50 kroków: udziały w ±4 błędach standardowych (24 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const sb = lesson.sandbox;
    const action = sb.actions![0];
    let v = [1, 0, 0, 0, 0, 0];
    for (let k = 0; k < 50; k++) v = vecTimes(v, P);
    for (let seed = 1; seed <= 24; seed++) {
      const env = makeEnv(seed, defaultParams(sb.params));
      const run = action.run(sb.init(env), env);
      let step = run.next();
      while (!step.done) step = run.next();
      const sim = (step.value as { sim: { counts: number[]; done: number } }).sim;
      expect(sim.done).toBe(1000);
      sim.counts.forEach((c, z) => expect(Math.abs(c / 1000 - v[z]), `ziarno ${seed}, strefa ${z}`).toBeLessThanOrEqual(4 * Math.sqrt((v[z] * (1 - v[z])) / 1000)));
    }
  });
});

// ───────────────────────────── piaskownica: siatka ustawień ─────────────────────────────

describe('2.16: piaskownica na każdym przejściu i każdej szansie', () => {
  it('każde przejście × szansa 0…1 co 0,05: rozkład stacjonarny istnieje, udziały sumują się do 1, brak NaN', () => {
    const sb = lesson.sandbox;
    const edges = sb.params.find((p) => p.id === 'przejscie')!.options!.map((o) => o.value);
    for (const przejscie of edges) {
      for (let k = 0; k <= 20; k++) {
        const env = makeEnv(1, { ...defaultParams(sb.params), przejscie, p: k / 20 });
        const s = sb.init(env) as unknown as { crowd: { time: number[]; visits: number[] }; P: number[][] };
        expect(s.crowd.time.reduce((a, b) => a + b, 0), `${przejscie} ${k / 20}`).toBeCloseTo(1, 9);
        expect(s.P.every((r) => Math.abs(r.reduce((a, b) => a + b, 0) - 1) < 1e-9)).toBe(true);
        for (const r of sb.readouts!(s as never, env)) expect(r.text).not.toMatch(/NaN|undefined/);
      }
    }
    expect(edges).not.toContain('taras-hol');
  });

  it('pytanie lekcji w piaskownicy (Hol → Taras 0,05): te same liczby co krok 7', () => {
    const sb = lesson.sandbox;
    const env = makeEnv(1, { ...defaultParams(sb.params), przejscie: 'hol-taras', p: 0.05 });
    const r = sb.readouts!(sb.init(env), env);
    const stacks = r.find((x) => x.label.startsWith('awatary w stosach'))!.text;
    const diff = r.find((x) => x.label.startsWith('różnica'))!.text;
    expect(stacks).toContain('Arena 85,7');
    expect(stacks).toContain('Warsztat 47,4');
    expect(diff).toContain('Arena +6,3');
    expect(diff).toContain('Warsztat +3,6');
    // przy kilku krokach rozkład jeszcze nie stoi — stosy liczone z rozkładu po k krokach (start Hol, 2 kroki: Hol 0,605)
    const e2 = makeEnv(1, { ...defaultParams(sb.params), stosy: 'wizyty', kroki: 2 });
    expect(sb.readouts!(sb.init(e2), e2).find((x) => x.label.startsWith('awatary w stosach'))!.text).toContain('Hol 121,0');
  });

  it('symulacja: szare stosy w tej samej mierze co stosy rachunku (czas albo wizyty)', () => {
    const sb = lesson.sandbox;
    const action = sb.actions![0];
    for (const stosy of ['czas', 'wizyty']) {
      const env = makeEnv(1, { ...defaultParams(sb.params), stosy });
      const run = action.run(sb.init(env), env);
      let step = run.next();
      while (!step.done) step = run.next();
      const s = step.value as unknown as { sim: { counts: number[]; done: number }; dwell: number[] };
      const visits = s.sim.counts.map((c: number) => c / s.sim.done);
      const prods = visits.map((v, z) => v * s.dwell[z]);
      const tot = prods.reduce((a, b) => a + b, 0);
      const want = stosy === 'wizyty' ? visits : prods.map((x) => x / tot);
      const got = simShares(step.value);
      want.forEach((w, z) => expect(got[z], `${stosy}, strefa ${z}`).toBeCloseTo(w, 12));
      // Tunel: według czasu kilka procent, według wizyt kilkadziesiąt procent
      expect(stosy === 'czas' ? got[TU] < 0.1 : got[TU] > 0.15, stosy).toBe(true);
      const spec = sb.view(step.value, env);
      expect(spec.caption).toContain(`awatarów po 50 krokach, według ${stosy === 'wizyty' ? 'wizyt' : 'czasu'}.`);
      expect(spec.caption).toContain(`Stosy według ${stosy === 'wizyty' ? 'wizyt' : 'czasu'} po 60 krokach`);
    }
  });
});

// ───────────────────────────── animacje, podpisy, słownik ─────────────────────────────

describe('2.16: animacje i podpisy', () => {
  it('t = 0 to obraz przed krokiem, t = 1 po kroku; klatka szybka', () => {
    const { states, env, views } = runSteps(lesson, lesson.defaultSeed!);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19, `krok ${step.id}: czas klatki`).toBeLessThan(8);
    });
  });

  it('podpisy w kadrze i bez nachodzenia: kroki, klatki, piaskownica, pułapki, zadania', () => {
    const problems: string[] = [];
    for (const seed of [lesson.defaultSeed!, 2, 12345]) {
      const { states, env, views } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
      lesson.steps.forEach((step, k) => {
        if (!step.animate) return;
        for (const t of [0.2, 0.5, 0.8]) problems.push(...labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${step.id}, t = ${t}`));
      });
    }
    const arena = runSteps(lesson, 1, { start: 'arena' });
    problems.push(...labelProblems(arena.views[4], AREA.kroki.W, AREA.kroki.H, 'krok 4, start Arena'));
    const sb = lesson.sandbox;
    for (const extra of <Params[]>[{}, { przejscie: 'hol-taras' }, { przejscie: 'arena-tunel', p: 0.35, awatary: '1000' }, { stosy: 'wizyty', start: 'arena', kroki: 3 }, { widok: 'gora' }, { kroki: 0 }]) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...extra });
      problems.push(...labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `piaskownica ${JSON.stringify(extra)}`));
    }
    for (const tr of lesson.traps) {
      for (const opt of tr.demo!.params[0].options!) {
        const env = makeEnv(1, { [tr.demo!.params[0].id]: opt.value });
        problems.push(...labelProblems(tr.demo!.view(tr.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${tr.id} ${opt.value}`));
      }
    }
    for (const t of flattenTasks(lesson.tasks)) {
      const demo = (t as { demo?: { init: (e: unknown) => unknown; view: (s: unknown, e: unknown) => SceneSpec } }).demo;
      if (demo) problems.push(...labelProblems(demo.view(demo.init(makeEnv(1, {})), makeEnv(1, {})), AREA.zadania.W, AREA.zadania.H, `zadanie ${t.id}`));
    }
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik; terminy lekcji są w słowniku', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts: string[] = [];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(tr.body);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(5);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['błądzenie losowe', 'łańcuch Markowa', 'własność Markowa', 'tabela przejść', 'rozkład stacjonarny']) expect(findTerm(id)?.lessons).toContain('2.16');
  });

  it('przebieg domyślny: ślad odwiedza wszystkie strefy i zawiera pętlę Hol → Tunel → Arena → Warsztat → Galeria → Hol', () => {
    const w = (lesson.setup(lessonEnv(lesson, lesson.defaultSeed!)) as State).walk;
    expect(new Set(w).size).toBe(N);
    expect(w.join(',')).toContain([H, TU, A, W, G, H].join(','));
    expect(w).toContain(T);
  });
});

describe('2.16: warunki „nie zależy od startu” są spełnione i nazwane', () => {
  it('tabela domyślna: z każdej strefy do każdej, długości powrotów do Holu mają NWD 1', () => {
    const n = P.length;
    // osiągalność: potęgi macierzy sąsiedztwa
    for (let i = 0; i < n; i++) {
      const seen = new Set([i]); let front = [i];
      while (front.length) { const nx: number[] = []; for (const a of front) for (let b = 0; b < n; b++) if (P[a][b] > 0 && !seen.has(b)) { seen.add(b); nx.push(b); } front = nx; }
      expect(seen.size).toBe(n);
    }
    // okres stanu 0: NWD długości k ≤ 12, dla których powrót w k krokach jest możliwy
    let reach = P.map((_, j) => (j === 0 ? 1 : 0)), g = 0;
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    for (let k = 1; k <= 12; k++) { reach = reach.map((_, j) => (reach.some((v, a) => v > 0 && P[a][j] > 0) ? 1 : 0)); if (reach[0]) g = gcd(g, k); }
    expect(g).toBe(1);
  });
  it('słownik, ściąga i krok „wiele” podają warunek osiągalności', () => {
    expect(findTerm('rozkład stacjonarny')?.definition).toContain('o ile z każdego stanu da się dojść do każdego');
    expect(findTerm('błądzenie losowe')?.definition).toContain('nowe położenie = poprzednie położenie + losowy krok');
    const note = lesson.sheet.words.find((w) => w.name === 'rozkład stacjonarny')?.note ?? '';
    expect(note).toContain('o ile z każdej strefy da się dojść do każdej');
    const { states, env } = runSteps(lesson, lesson.defaultSeed!, {}, {});
    const k = lesson.steps.findIndex((s) => s.id === 'wiele');
    expect(resolveText(lesson.steps[k].why, states[k + 1], env)).toContain('z każdej strefy da się dojść do każdej');
  });
});
