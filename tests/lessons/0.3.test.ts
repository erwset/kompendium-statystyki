/**
 * Lekcja 0.3 „Co jest jednym wierszem" — testy szczegółowe (poza testem dymnym z describeLesson).
 * Wartości liczone niezależnie od model.ts: próbki i reguła „któryś" przeliczane wprost z surowych wizyt.
 */
import { describe, expect, it } from 'vitest';
import { glossary } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtInt, parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask, type GradableTask } from '../../src/engine/tasks';
import type { FormulaToken, Lesson, LiveFormula, PredictTask, SceneSpec } from '../../src/engine/types';
import lesson, { type State } from '../../src/lessons/0.3/lesson';
import { drawWorld, STEP_INTERVALS, STREAM_WORLD, type World } from '../../src/lessons/0.3/model';
import { Rng } from '../../src/stats/rng';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonDemos, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson as Lesson);

const L = lesson as Lesson<State>;
const SEED = L.defaultSeed!;
const stepIndex = (id: string): number => L.steps.findIndex((s) => s.id === id) + 1;

// ───────────────────────────── niezależne przeliczenie ─────────────────────────────

interface Brute {
  samples: number;
  arenaSamples: number;
  sessionsArena: boolean[];
  usersArena: boolean[];
  errorsBySession: number[];
  eventsBySession: number[];
  samplesByUser: number[];
  sessionsByDay: number[];
}

/** Próbka po próbce: chwila kΔ, strefa z listy wizyt (pętla, bez wzorów z model.ts). */
function brute(w: World, interval: number): Brute {
  const users = Math.max(...w.sessions.map((s) => s.user)) + 1;
  const out: Brute = { samples: 0, arenaSamples: 0, sessionsArena: [], usersArena: new Array(users).fill(false), errorsBySession: [], eventsBySession: [], samplesByUser: new Array(users).fill(0), sessionsByDay: [0, 0, 0] };
  for (const s of w.sessions) {
    let arena = false;
    for (let t = 0; t < s.dur; t += interval) {
      const v = s.visits.find((x) => t >= x.from && t < x.to)!;
      out.samples += 1;
      out.samplesByUser[s.user] += 1;
      if (v.zone === 'arena') {
        out.arenaSamples += 1;
        arena = true;
      }
    }
    out.sessionsArena.push(arena);
    if (arena) out.usersArena[s.user] = true;
    out.errorsBySession.push(s.events.filter((e) => e.kind === 'blad').length);
    out.eventsBySession.push(s.events.length);
    out.sessionsByDay[s.day] += 1;
  }
  return out;
}

const count = (xs: boolean[]): number => xs.filter(Boolean).length;
const worldOf = (seed: number): World => drawWorld(new Rng(seed, STREAM_WORLD));

/** Wartość wyrażenia wzoru policzona z POKAZANYCH liczb (nawiasy, × i / przed + i −). */
function evalShown(tokens: FormulaToken[]): number {
  let i = 0;
  const atom = (): number => {
    const t = tokens[i++];
    if (t === '(') {
      const v = sumExpr();
      i++; // ')'
      return v;
    }
    return typeof t === 'string' ? parseNumber(t)! : parseNumber(t.text)!;
  };
  const prod = (): number => {
    let v = atom();
    while (tokens[i] === '×' || tokens[i] === '/') v = tokens[i++] === '×' ? v * atom() : v / atom();
    return v;
  };
  const sumExpr = (): number => {
    let v = prod();
    while (tokens[i] === '+' || tokens[i] === '−') v = tokens[i++] === '+' ? v + prod() : v - prod();
    return v;
  };
  return sumExpr();
}

function expectFormulaShown(f: LiveFormula, where: string): void {
  const text = f.result.text;
  const shown = parseNumber(text)!;
  const decimals = (/,(\d+)/.exec(text)?.[1] ?? '').length;
  const unit = (text.trim().endsWith('%') ? 0.01 : 1) * 10 ** -decimals;
  expect(Math.abs(evalShown(f.expr) - shown), `${where}: ${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${text}`).toBeLessThanOrEqual(unit * 0.5 + 1e-9);
}

function allStepTexts(seed: number, params = {}): { texts: string[]; formulas: LiveFormula[] } {
  const { env, states } = runSteps(L, seed, params);
  const texts: string[] = [richToPlain(resolveText(L.question, states[0], env))];
  const formulas: LiveFormula[] = [];
  L.steps.forEach((step, k) => {
    texts.push(richToPlain(resolveText(step.what, states[k + 1], env)), richToPlain(resolveText(step.why, states[k + 1], env)));
    for (const f of step.formulas?.(states[k + 1], env) ?? []) {
      formulas.push(f);
      if (f.note) texts.push(richToPlain(f.note));
    }
  });
  return { texts, formulas };
}

describe('lekcja 0.3 — liczby', () => {
  it('przebieg domyślny spełnia kryteria specyfikacji', () => {
    const b = brute(worldOf(SEED), 10);
    expect(count(b.usersArena)).toBe(4);
    expect(count(b.sessionsArena)).toBe(9);
    expect(b.sessionsArena.length).toBe(18);
    const share = b.arenaSamples / b.samples;
    expect(share).toBeGreaterThanOrEqual(0.25);
    expect(share).toBeLessThanOrEqual(0.35);
    expect(Math.max(...b.samplesByUser) / b.samples).toBeGreaterThanOrEqual(0.3);
    expect(b.eventsBySession.every((n) => n >= 1)).toBe(true);
    expect(b.errorsBySession.filter((n) => n === 0).length).toBeGreaterThanOrEqual(5);
    expect(b.sessionsByDay.every((n) => n >= 4)).toBe(true);
    // krok 8: przy każdym odstępie z suwaka gracze i sesje w Arenie stoją
    for (const iv of STEP_INTERVALS) {
      const x = brute(worldOf(SEED), iv);
      expect([count(x.usersArena), count(x.sessionsArena)], `odstęp ${iv} s`).toEqual([4, 9]);
    }
  });

  it('struktura świata nie zależy od ziarna: 6 graczy, 18 sesji (5, 4, 3, 3, 2, 1), 3 dni', () => {
    for (const seed of [1, 2, 3, 99]) {
      const w = worldOf(seed);
      const per = [0, 1, 2, 3, 4, 5].map((u) => w.sessions.filter((s) => s.user === u).length);
      expect(per).toEqual([5, 4, 3, 3, 2, 1]);
      expect(w.sessions.every((s) => s.day >= 0 && s.day <= 2 && s.visits[0].from === 0 && s.visits[s.visits.length - 1].to === s.dur)).toBe(true);
    }
  });

  it('wzory kroku 7 zgadzają się z przeliczeniem próbka po próbce (3 ziarna)', () => {
    for (const seed of [SEED, 2, 12345]) {
      const { env, states } = runSteps(L, seed);
      const k = stepIndex('odsetki');
      const s = states[k];
      const b = brute(s.world, 10);
      const [fp, fs, fu] = L.steps[k - 1].formulas!(s, env);
      const vals = (f: LiveFormula) => f.expr.filter((t): t is Exclude<FormulaToken, string> => typeof t !== 'string').map((t) => t.value);
      expect(vals(fp)).toEqual([b.arenaSamples, b.samples]);
      expect(vals(fs)).toEqual([count(b.sessionsArena), b.sessionsArena.length]);
      expect(vals(fu)).toEqual([count(b.usersArena), b.usersArena.length]);
      // krok 2: łączny czas sesji
      const f2 = L.steps[stepIndex('probki') - 1].formulas!(states[stepIndex('probki')], env)[0];
      expect(vals(f2)[0]).toBe(s.world.sessions.reduce((a, x) => a + x.dur, 0));
    }
  });

  it('pokazane składniki dają pokazany wynik; działania w tekstach się zgadzają (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { texts, formulas } = allStepTexts(seed);
      formulas.forEach((f, i) => expectFormulaShown(f, `ziarno ${seed}, wzór ${i + 1}`));
      for (const t of texts) found += expectArithmetic(t, `ziarno ${seed}`);
    }
    for (const task of flattenTasks(L.tasks)) {
      const parts = [task.prompt, task.explanation, ...task.hints, ...('solution' in task ? task.solution : [])];
      for (const p of parts) found += expectArithmetic(richToPlain(p), `zadanie ${task.id}`);
    }
    for (const demo of lessonDemos(L as Lesson)) {
      const env = makeEnv(SEED, Object.fromEntries(demo.demo.params.map((p) => [p.id, p.default])));
      for (const f of demo.demo.formulas?.(demo.demo.init(env), env) ?? []) expectFormulaShown(f, demo.where);
    }
    expect(found).toBeGreaterThan(0);
  });

  it('predykcja odsetka graczy stoi przed zwinięciem do graczy (krok 5), a nie po nim', () => {
    const at = L.steps.filter((s) => s.predict).map((s) => s.id);
    expect(at).toEqual(['gracze']);
    const p = L.steps[stepIndex('gracze') - 1].predict as PredictTask;
    const h3 = richToPlain(p.hints[2]);
    expect(h3).toContain('gracze w Arenie / wszyscy gracze');
    expect(h3).toMatch(/\d+ \/ 6 = \d+%/);
  });

  it('krok 9: dopisek o zbiegu liczb tylko wtedy, gdy odsetek próbek i graczy różnią się o mniej niż 5 pkt proc. (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let seen = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { env, states } = runSteps(L, seed);
      const k = stepIndex('algorytm');
      const b = brute(states[k].world, 10);
      const gap = Math.abs(count(b.usersArena) / b.usersArena.length - b.arenaSamples / b.samples) * 100;
      const what = richToPlain(resolveText(L.steps[k - 1].what, states[k], env));
      expect(what.includes('obie liczby wyszły prawie równe'), `ziarno ${seed}`).toBe(gap < 5);
      if (gap < 5) seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('krok 8 przy każdym ustawieniu suwaka: teksty, wzory i liczba wierszy z przeliczenia', () => {
    for (const seed of [SEED, 5]) {
      for (const iv of STEP_INTERVALS) {
        const { env, states } = runSteps(L, seed, { odstep: iv });
        const k = stepIndex('udzialy');
        const s = states[k];
        expect(s.interval).toBe(iv);
        const b = brute(s.world, iv);
        const what = richToPlain(resolveText(L.steps[k - 1].what, s, env));
        expect(what).toContain(`tabela ma ${fmtInt(b.samples)} wiersz`);
        for (const f of L.steps[k - 1].formulas!(s, env)) expectFormulaShown(f, `odstęp ${iv}`);
        expect(labelProblems(L.view(s, env), AREA.kroki.W, AREA.kroki.H, `odstęp ${iv}`)).toEqual([]);
      }
    }
  });

  it('teksty przy skrajnych światach: 0 i 6 graczy w Arenie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const extremes = new Map<number, number>();
    for (let seed = 1; seed <= 300 && extremes.size < 2; seed++) {
      const n = count(brute(worldOf(seed), 10).usersArena);
      if ((n === 0 || n === 6) && !extremes.has(n)) extremes.set(n, seed);
    }
    expect(extremes.size).toBeGreaterThan(0);
    for (const [n, seed] of extremes) {
      const { texts } = allStepTexts(seed);
      const joined = texts.join('\n');
      expect(joined, `ziarno ${seed}`).not.toMatch(/NaN|undefined|Infinity/);
      expect(joined).toContain(`${n} z 6`);
    }
  });
});

describe('lekcja 0.3 — zadania i pułapki', () => {
  const task = (id: string) => flattenTasks(L.tasks).find((t) => t.id === id)! as GradableTask;

  it('klucze odpowiedzi ze specyfikacji', () => {
    const z1 = task('0.3-z1');
    expect(gradeTask(z1, { a: 'gracz', b: 'zdarzenie', c: 'sesja', d: 'probka', e: 'dzien' }).correct).toBe(true);
    const z2 = flattenTasks(L.tasks).find((t) => t.id === '0.3-z2') as PredictTask;
    const st = z2.demo!.init(makeEnv(SEED, {}));
    expect(z2.reveal(65, st, makeEnv(SEED, {})).verdict).toBe('trafione');
    expect(z2.reveal(30, st, makeEnv(SEED, {})).verdict).toBe('daleko');
    expect(z2.reveal(65, st, makeEnv(SEED, {})).truthText).toContain('2 808 z 4 320');
    const z3 = task('0.3-z3');
    expect(gradeTask(z3, '270').correct).toBe(true);
    expect(gradeTask(z3, '60').correct).toBe(false);
    expect(gradeTask(z3, '900').correct).toBe(false);
    expect(gradeTask(task('0.3-z4'), ['s1', 's2', 's4']).correct).toBe(true);
    expect(gradeTask(task('0.3-z5'), ['jednostka', 'sesje', 'gracze', 'dziel', 'n']).correct).toBe(true);
  });

  it('pułapki: złączenie zawyża sumę, brak zera zawyża średnią (kilka ziaren)', () => {
    const [rows, join, gap] = L.traps.map((t) => t.demo!);
    for (const seed of [SEED, 2, 7, 11]) {
      const w = worldOf(seed);
      const truth = w.sessions.reduce((a, s) => a + s.dur / 60, 0);
      const joined = w.sessions.reduce((a, s) => a + (s.dur / 60) * s.events.length, 0);
      expect(joined).toBeGreaterThan(truth * 3);
      const r = (mode: string) => join.readouts!(join.init(makeEnv(seed, { tryb: mode })), makeEnv(seed, {}));
      expect(Math.abs((r('zlaczone')[1].value as number) - joined)).toBeLessThan(0.11);
      expect(r('najpierw')[1].value).toBe(r('sesje')[1].value);
      const errors = w.sessions.map((s) => s.events.filter((e) => e.kind === 'blad').length);
      const g = (mode: string) => gap.formulas!(gap.init(makeEnv(seed, { tryb: mode })), makeEnv(seed, {}))[0]?.result.value;
      const total = errors.reduce((a, b) => a + b, 0);
      if (total > 0) {
        expect(g('wszystkie')).toBeCloseTo(total / errors.length, 9);
        expect(g('obecne')).toBeCloseTo(total / errors.filter((e) => e > 0).length, 9);
      }
      // pułapka 1: graczy w Arenie tyle samo przy 1 s i 60 s? — liczba wierszy maleje ok. 60 razy
      const a = rows.readouts!(rows.init(makeEnv(seed, { odstep: 1 })), makeEnv(seed, {}));
      const z = rows.readouts!(rows.init(makeEnv(seed, { odstep: 60 })), makeEnv(seed, {}));
      expect((a[0].value as number) / (z[0].value as number)).toBeGreaterThan(50);
    }
  });
});

describe('lekcja 0.3 — scena', () => {
  it('animacje: t = 0 to obraz przed krokiem, t = 1 — po kroku; bez skoków aktorów', () => {
    const { env, states, views } = runSteps(L, SEED);
    L.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env), `krok ${step.id}, t = 0`).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env), `krok ${step.id}, t = 1`).toEqual(views[k + 1]);
      for (const t of [0.25, 0.5, 0.75]) expect(labelProblems(step.animate.frame(states[k], states[k + 1], t, env), AREA.kroki.W, AREA.kroki.H, `krok ${step.id}, t = ${t}`)).toEqual([]);
    });
    expect(animationContinuityProblems(L, SEED)).toEqual([]);
  });

  it('podpisy bez nachodzenia i w kadrze: kroki, piaskownica, pułapki, zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const problems: string[] = [];
    for (const seed of [SEED, 2, 12345]) {
      const { views } = runSteps(L, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
    }
    const area = (where: string) => (where.startsWith('piaskownica') ? AREA.piaskownica : where.startsWith('pułapka') ? AREA.pulapki : AREA.zadania);
    for (const { where, demo } of lessonDemos(L as Lesson)) {
      const combos: Array<Record<string, unknown>> = [{}];
      for (const p of demo.params) {
        const vals = p.kind === 'choice' ? p.options!.map((o) => o.value) : p.values ?? [p.default];
        for (const v of vals) combos.push({ [p.id]: v });
      }
      if (where === 'piaskownica') for (const j of ['probka', 'zdarzenie', 'sesja', 'uzytkownik', 'dzien']) for (const q of ['arena', 'bledy', 'czas']) combos.push({ jednostka: j, pytanie: q, odstep: 1 });
      for (const c of combos) {
        const env = makeEnv(SEED, { ...Object.fromEntries(demo.params.map((p) => [p.id, p.default])), ...c } as Record<string, never>);
        const spec: SceneSpec = demo.view(demo.init(env), env);
        const { W, H } = area(where);
        problems.push(...labelProblems(spec, W, H, `${where} ${JSON.stringify(c)}`));
      }
    }
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const ids = new Set(glossary.map((g) => g.id));
    const raw: string[] = [];
    const { env, states } = runSteps(L, SEED);
    L.steps.forEach((s, k) => raw.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of L.traps) raw.push(t.claim, t.body, t.watch ?? '');
    for (const t of flattenTasks(L.tasks)) raw.push(t.prompt, t.explanation, ...t.hints);
    const links = raw.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(0);
    for (const id of links) expect(ids.has(id), `brak hasła „${id}”`).toBe(true);
    for (const id of ['jednostka analizy', 'próbka', 'poziom szczegółowości tabeli', 'agregacja']) expect(links).toContain(id);
  });
});
