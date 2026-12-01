/**
 * Lekcja 1.13 — testy szczegółowe: przeliczenie średnich wprost z surowych próbek stanu (bez model.ts),
 * „pokazane składniki dają pokazany wynik” we wszystkich wzorach, klucze odpowiedzi ze specyfikacji,
 * manipulacja na każdym ustawieniu suwaka, podpisy sceny i odnośniki do słownika.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { Demo, FormulaToken, LiveFormula, ManipulationTask, NumericTask, Params, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_SECOND, PREDICT_SESSIONS, type State } from '../../src/lessons/1.13/lesson';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
/** Gracz każdej sesji s1…s7 (Ala, Bartek, Bartek, Celina ×3, Ala) — przepisane ze specyfikacji. */
const PLAYER = [0, 1, 1, 2, 2, 2, 0];

/** Trzy średnie wprost z próbek: po próbkach, po sesjach, po użytkownikach. */
function direct(s: State, sessions: number): { p: number; s: number; u: number; n: number[] } {
  const sum = new Array(sessions).fill(0);
  const n = new Array(sessions).fill(0);
  s.session.forEach((k, i) => {
    if (k < sessions) {
      sum[k] += s.times[i];
      n[k]++;
    }
  });
  const tot = sum.reduce((a, b) => a + b, 0);
  const cnt = n.reduce((a, b) => a + b, 0);
  const means = sum.map((x, k) => x / n[k]);
  const ps = [0, 1, 2].map((p) => {
    let a = 0;
    let b = 0;
    for (let k = 0; k < sessions; k++) if (PLAYER[k] === p) (a += sum[k]), (b += n[k]);
    return a / b;
  });
  return { p: tot / cnt, s: means.reduce((a, b) => a + b, 0) / sessions, u: ps.reduce((a, b) => a + b, 0) / 3, n };
}

/** Wartość składnika tak, jak stoi na ekranie („1/2” → 0,5; „20 500” → 20500). */
function shown(text: string): number {
  const f = /^(\d+)\/(\d+)$/.exec(text.trim());
  if (f) return Number(f[1]) / Number(f[2]);
  const v = parseNumber(text);
  if (v === null) throw new Error(`nie liczba: ${text}`);
  return v;
}

/** Wyrażenie wzoru policzone z POKAZANYCH liczb (× i / przed + i −, nawiasy). */
function evalExpr(expr: FormulaToken[]): number {
  let i = 0;
  const atom = (): number => {
    const t = expr[i++];
    if (t === '(') {
      const v = sumExpr();
      i++; // ')'
      return v;
    }
    if (typeof t === 'string') throw new Error(`nieoczekiwany znak ${t}`);
    return shown(t.text);
  };
  const prod = (): number => {
    let v = atom();
    while (expr[i] === '×' || expr[i] === '/') v = expr[i++] === '×' ? v * atom() : v / atom();
    return v;
  };
  const sumExpr = (): number => {
    let v = prod();
    while (expr[i] === '+' || expr[i] === '−') v = expr[i++] === '+' ? v + prod() : v - prod();
    return v;
  };
  return sumExpr();
}

function expectFormulaShown(f: LiveFormula, where: string): void {
  const text = f.result.text.trim();
  const isPct = text.endsWith('%');
  const res = shown(text.replace('%', '')) / (isPct ? 100 : 1);
  const d = (/,(\d+)/.exec(text)?.[1] ?? '').length + (isPct ? 2 : 0);
  expect(Math.abs(evalExpr(f.expr) - res), `${where}: ${f.result.label} = ${text}`).toBeLessThanOrEqual(0.5 * 10 ** -d + 1e-9);
}

const plain = (t: string): string => richToPlain(t);
/** Tekst do por\u00f3wna\u0144 z napisami w te\u015bcie: w\u0105ska spacja tysi\u0119cy jako zwyk\u0142a. */
const spaced = (t: string): string => plain(t).replace(/\u202f/g, ' ');

describe('lekcja 1.13 — szczegóły', () => {
  it('średnie w krokach zgadzają się z przeliczeniem wprost z próbek (ziarna 1, 2, 7)', () => {
    for (const seed of [1, 2, 7]) {
      const { states, env } = runSteps(lesson, seed);
      const at = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;
      const base = direct(states[at('probki')] as State, 6);
      expect(base.n).toEqual([400, 150, 150, 100, 100, 100]);
      expect(base.p).toBeCloseTo(20.5, 9);
      expect(base.s).toBeCloseTo(18.5, 9);
      expect(base.u).toBeCloseTo(20, 9);
      const f = (id: string): LiveFormula[] => lesson.steps[at(id) - 1].formulas!(states[at(id)], env);
      expect(f('probki')[0].result.value).toBeCloseTo(base.p, 9);
      expect(f('sesje')[0].result.value).toBeCloseTo(base.s, 9);
      expect(f('uzytkownicy')[0].result.value).toBeCloseTo(base.u, 9);
      expect(f('probki')[1].result.value).toBeCloseTo(20500, 6);
      const two = direct(states[at('druga')] as State, 7);
      const fd = f('druga');
      expect(fd[0].result.value).toBeCloseTo(two.p, 9);
      expect(fd[1].result.value).toBeCloseTo(two.s, 9);
      expect(fd[2].result.value).toBeCloseTo(two.u, 9);
      expect(fd.map((x) => x.result.text)).toEqual(['21,79', '19,43', '20,00']);
      // szum próbek naprawdę jest (stan zależy od ziarna), a średnie sesji zostają dokładne
      const s1 = Array.from((states[0] as State).times.slice(0, 400));
      expect(Math.max(...s1) - Math.min(...s1)).toBeGreaterThan(4);
    }
  });

  it('pokazane składniki dają pokazany wynik: wzory kroków i teksty na ziarnach 1–20', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (const seed of SEEDS) {
      const { states, env } = runSteps(lesson, seed);
      expectArithmetic(plain(resolveText(lesson.question, states[0], env)), `ziarno ${seed}: pytanie`);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        const where = `ziarno ${seed}, krok ${step.id}`;
        expectArithmetic(plain(resolveText(step.what, s, env)), `${where}: co robimy`);
        expectArithmetic(plain(resolveText(step.why, s, env)), `${where}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) {
          expectFormulaShown(f, where);
          if (f.note) expectArithmetic(plain(f.note), `${where}: uwaga`);
        }
      });
    }
  });

  it('pytanie lekcji podaje trzy liczby ze specyfikacji', () => {
    const { states, env } = runSteps(lesson, 1);
    const q = spaced(resolveText(lesson.question, states[0], env));
    for (const t of ['1 000 próbek', '20,5 ms', '18,5 ms', '20,0 ms']) expect(q).toContain(t);
  });

  it('predykcje w krokach: typowe odpowiedzi i werdykty', () => {
    const { states, env } = runSteps(lesson, 1);
    const pS = lesson.steps.find((s) => s.predict?.id === PREDICT_SESSIONS)!.predict as PredictTask;
    const after = states[lesson.steps.findIndex((s) => s.predict?.id === PREDICT_SESSIONS) + 1];
    expect(pS.reveal(18.5, after, env).verdict).toBe('trafione');
    expect(pS.reveal(19.2, after, env).verdict).toBe('blisko');
    for (const g of [20.5, 21]) {
      const r = pS.reveal(g, after, env);
      expect(r.verdict).toBe('daleko');
      expect(plain(r.comment).length).toBeGreaterThan(40);
    }
    expect(plain(pS.reveal(20.5, after, env).comment)).toContain('po próbkach');
    const p2 = lesson.steps.find((s) => s.predict?.id === PREDICT_SECOND)!.predict as PredictTask;
    const after2 = states[lesson.steps.findIndex((s) => s.predict?.id === PREDICT_SECOND) + 1];
    expect(p2.reveal('uzytkownicy', after2, env).verdict).toBe('trafione');
    for (const a of ['probki', 'sesje', 'wszystkie']) expect(p2.reveal(a, after2, env).verdict).toBe('daleko');
    expect(plain(p2.reveal('wszystkie', after2, env).truthText)).toContain('20,50 ms → 21,79 ms');
  });

  it('klucze zadań ze specyfikacji', () => {
    const all = flattenTasks(lesson.tasks);
    const num = (id: string): NumericTask => all.find((t) => t.id === id) as NumericTask;
    expect(num('1.13-z1-probki').answer).toBeCloseTo(10.8, 9);
    expect(num('1.13-z1-sesje').answer).toBeCloseTo(9.6, 9);
    expect(num('1.13-z1-gracze').answer).toBeCloseTo(10.5, 9);
    expect(num('1.13-z3').answer).toBeCloseTo(17.4, 9);
    expect(num('1.13-z3').mistakes!.map((m) => Math.round(m.value * 100) / 100)).toEqual([23, 15.33]);
    for (const [id, wrong] of [['1.13-z1-probki', '9,6'], ['1.13-z1-probki', '10,5'], ['1.13-z1-sesje', '10,8'], ['1.13-z1-gracze', '9,6'], ['1.13-z3', '23']] as const) {
      expect(gradeTask(num(id), wrong).correct, `${id}: ${wrong}`).toBe(false);
    }
    const fe = all.find((t) => t.id === '1.13-z4');
    expect(fe?.kind === 'znajdz-blad' && fe.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's2']);
    expect(fe?.kind === 'znajdz-blad' && plain(fe.segments[0].text)).toContain('19,9 ms');
    expect(fe?.kind === 'znajdz-blad' && spaced(fe.segments[1].why)).toContain('(90 + 40) / 10 000 = 1,3%');
    const texts = all.flatMap((t) => [t.prompt, t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : [])]);
    texts.forEach((t, i) => expectArithmetic(plain(t), `zadanie, tekst ${i}`));
    for (const t of lesson.traps) expectArithmetic(plain(t.body), `pułapka ${t.id}`);
  });

  it('manipulacja: warunek spełniony dokładnie przy 300 próbkach Ali, status prawdziwy na każdym ustawieniu', () => {
    const task = lesson.tasks.find((t) => t.id === '1.13-z2') as ManipulationTask;
    const ok: number[] = [];
    for (let n = 50; n <= 1000; n += 50) {
      const env = makeEnv(1, { ...defaultParams(task.demo.params), n });
      const st = task.demo.init(env);
      const r = task.check(st, env);
      const pm = (25 * n + 10500) / (n + 600);
      if (r.ok) ok.push(n);
      const txt = plain(r.status);
      expect(txt).toContain(`po próbkach ${pm.toFixed(2).replace('.', ',')} ms`);
      if (!r.ok) expect(txt).toContain(pm > 20 ? 'jest wyżej' : 'jest niżej');
      for (const f of task.demo.formulas!(st, env)) expectFormulaShown(f, `manipulacja n = ${n}`);
    }
    expect(ok).toEqual([300]);
  });

  it('manipulacja: wyjaśnienie mówi, że przy 300 próbkach Ali gracze mają równe próbki (to nie przypadek)', () => {
    const task = lesson.tasks.find((t) => t.id === '1.13-z2') as ManipulationTask;
    const txt = plain(task.explanation).replace(/\s/g, ' ');
    expect(txt).toContain('każdy gracz ma po 300 próbek: Ala 300, Bartek 150 + 150 i Celina 3 × 100.');
    expect(txt).toContain('po 1/3.');
    expect(txt).toContain('To warunek z kroku 7:');
    expect(lesson.steps[6].id).toBe('grupy');
    expect(txt).toContain('(400 próbek wobec 300)');
    expect(txt).not.toContain('zbieg okoliczności');
  });

  it('pułapka 3: etykiety wzorów bez znaku „=”, pułapka 2 podaje zwykłą średnią odsetków', () => {
    const p3 = lesson.traps.find((t) => t.id === '1.13-p3')!.demo!;
    for (const perFrame of [false, true]) {
      const env = makeEnv(1, { ...defaultParams(p3.params), ...(perFrame ? { [p3.params[0].id]: true } : {}) });
      const st = p3.init(env);
      for (const f of p3.formulas!(st, env)) for (const tok of f.expr) if (typeof tok !== 'string') expect(tok.label).not.toContain('=');
    }
    const p2 = lesson.traps.find((t) => t.id === '1.13-p2')!;
    expect(plain(p2.watch ?? '')).toMatch(/odsetków, \d+,\d%: takiego odsetka nie ma ani w całości/);
  });

  it('pułapki: liczby ze specyfikacji', () => {
    const val = (id: string, params: Params, label: string): number => {
      const demo = lesson.traps.find((t) => t.id === id)!.demo!;
      const env = makeEnv(1, { ...defaultParams(demo.params), ...params });
      return demo.readouts!(demo.init(env), env).find((r) => r.label.startsWith(label))!.value!;
    };
    expect(val('1.13-p1', {}, 'średnia ze średnich')).toBeCloseTo(139.6 / 7, 9);
    expect(val('1.13-p1', {}, 'średnia wszystkich')).toBeCloseTo(181200 / 9000, 9);
    expect(val('1.13-p1', { weekend: 1000 }, 'różnica')).toBe(0);
    expect(val('1.13-p2', {}, 'zwykła')).toBeCloseTo(0.5 / 3, 9);
    expect(val('1.13-p2', {}, 'odsetek całości')).toBeCloseTo(0.15, 9);
    expect(val('1.13-p3', {}, 'średnia po próbkach, zapis co klatkę')).toBeCloseTo(1000 / (16 + 150 / 18 + 7.5 + 100 / 15 + 6.25 + 100 / 17), 9);
  });

  it('wzory piaskownicy, pułapek i scen zadań: składniki dają wynik na wszystkich wariantach suwaków', () => {
    const demos: Array<[string, Demo<unknown>]> = [['piaskownica', lesson.sandbox], ...lesson.traps.map((t) => [t.id, t.demo!] as [string, Demo<unknown>])];
    for (const [name, demo] of demos) {
      for (const v of demoVariants(demo)) {
        for (const seed of [1, 2, 12345]) {
          const env = makeEnv(seed, v.params);
          for (const f of demo.formulas?.(demo.init(env), env) ?? []) expectFormulaShown(f, `${name}, ${v.label}, ziarno ${seed}`);
        }
      }
    }
  });

  it('podpisy sceny nie nachodzą na siebie ani nie wychodzą poza kadr', () => {
    const problems: string[] = [];
    for (const seed of [1, 2, 12345]) {
      const { views } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
    }
    const check = (demo: Demo<unknown>, area: { W: number; H: number }, name: string, variants = demoVariants(demo)): void => {
      for (const v of variants) {
        const env = makeEnv(1, v.params);
        const spec: SceneSpec = demo.view(demo.init(env), env);
        problems.push(...labelProblems(spec, area.W, area.H, `${name}, ${v.label}`));
      }
    };
    check(lesson.sandbox, AREA.piaskownica, 'piaskownica', demoVariants(lesson.sandbox).filter((v) => !/^w\d/.test(v.label)));
    for (const t of lesson.traps) check(t.demo!, AREA.pulapki, t.id);
    const z2 = lesson.tasks.find((t) => t.id === '1.13-z2') as ManipulationTask;
    for (const n of [50, 300, 1000]) check(z2.demo, AREA.zadania, `zadanie z2, n = ${n}`, [{ label: `n = ${n}`, params: { ...defaultParams(z2.demo.params), n } }]);
    expect(problems).toEqual([]);
  });

  it('przebieg domyślny: generator w piaskownicy daje 6 graczy i wyraźny rozjazd trzech średnich', () => {
    const env = makeEnv(lesson.defaultSeed!, { ...defaultParams(lesson.sandbox.params), generator: true });
    const st = lesson.sandbox.init(env) as { sessions: Array<{ player: number; n: number; mean: number }> };
    expect(new Set(st.sessions.map((x) => x.player)).size).toBe(6);
    const r = lesson.sandbox.readouts!(st, env);
    expect(r.find((x) => x.label.startsWith('największa'))!.value!).toBeGreaterThanOrEqual(1);
    const three = r.slice(0, 3).map((x) => x.value!);
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(Math.abs(three[i] - three[j])).toBeGreaterThanOrEqual(0.4);
  });

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.13', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts: string[] = [];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    expect(links.length).toBeGreaterThan(3);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['średnia ważona', 'waga', 'średnia ze średnich']) expect(findTerm(id)?.lessons, id).toContain('1.13');
  });
});
