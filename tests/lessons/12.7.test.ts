import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_ENVELOPE, PREDICT_ZONE, scaleText, type State } from '../../src/lessons/12.7/lesson';
import { allOnStairs, radiiText } from '../../src/lessons/12.7/scene';
import { BASE, RADII, makeWorld, presenceShares, voxelOnStairs } from '../../src/lessons/12.7/model';
import { expectedRows } from '../../src/lessons/12.7/traps';
import { makeGrid } from '../../src/stats/spatial';
import { zoneBox } from '../../src/world';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_ZONE]: 'arena', [PREDICT_ENVELOPE]: 'rownomierna' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('12.7-z1') as CaseStudyTask).stages.find((t) => t.id === id)!;
const ARENA = zoneBox('arena');

/** L(r) bez poprawki, liczone pętlą po parach (inna droga niż ripleyKCorrected). */
function lNaive(pts: readonly number[][], r: number): number {
  const vol = (ARENA.max[0] - ARENA.min[0]) * (ARENA.max[1] - ARENA.min[1]) * (ARENA.max[2] - ARENA.min[2]), n = pts.length;
  let pairs = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1], pts[i][2] - pts[j][2]) <= r) pairs++;
  return Math.cbrt((vol * pairs) / (n * (n - 1)) / ((4 * Math.PI) / 3));
}

it('przeliczenie inną drogą: tempo, ryzyko względne, L(r), liczebności wokseli (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const w = makeWorld(makeEnv(seed, {}));
    let ev = 0, h = 0;
    for (const r of w.week.rows) { ev += r.events; h += r.hours; expect(r.rate).toBeCloseTo(r.events / r.hours, 9); expect(r.perVolume).toBeCloseTo(r.events / r.volume, 9); }
    expect(w.week.overall).toBeCloseTo(ev / Math.round(h * 100) * 100, 9);
    const arena = w.week.rows.find((r) => r.id === 'arena')!;
    expect(arena.events).toBe(w.arena.points.length);
    for (const r of [0.5, 1, 2]) expect(w.ripley.L[[0.25, 0.5, 1, 1.5, 2, 2.5, 3].indexOf(r)]).toBeCloseTo(lNaive(w.arena.points, r), 9);
    let inGrid = 0; for (const c of w.vox.obs) inGrid += c;
    expect(inGrid).toBe(w.arena.points.length);
    let exp = 0; for (const e of w.vox.expected) exp += e;
    expect(exp).toBeCloseTo(w.arena.points.length, 6);
  }
});

it('udziały obecności w wokselach sumują się do 1 (każdy bok i tłum)', () => {
  for (const side of [0.5, 1, 2]) for (const crowd of [0, 0.475, 0.9]) {
    let s = 0; for (const v of presenceShares(makeGrid(ARENA, side), crowd)) s += v;
    expect(s, `bok ${side}, tłum ${crowd}`).toBeCloseTo(1, 4);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(10);
  }
});

it('nazwane pomyłki predykcji zawsze „daleko” (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const pz = lesson.steps[idx('tempo')].predict as PredictTask, pe = lesson.steps[idx('skale')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    expect(pz.reveal('tunel', states[idx('tempo') + 1], env).verdict).toBe('daleko');
    expect(pz.reveal('arena', states[idx('tempo') + 1], env).verdict).toBe('trafione');
    expect(pe.reveal('obie', states[idx('skale') + 1], env).verdict).toBe('daleko');
    expect(pe.reveal('rownomierna', states[idx('skale') + 1], env).verdict).toBe('trafione');
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const a = stage('12.7-z1a') as NumericTask, b = stage('12.7-z1b') as NumericTask, z2 = task('12.7-z2') as NumericTask;
  expect(a.answer).toBe(2.5); expect(gradeTask(a, '2,5').correct).toBe(true); expect(gradeTask(a, '1,25').correct).toBe(false); expect(gradeTask(a, '0,4').correct).toBe(false);
  expect(b.answer).toBe(1.25); expect(gradeTask(b, '1,25').correct).toBe(true); expect(gradeTask(b, '3').correct).toBe(false);
  expect(b.explanation).toContain('0,59–2,87');
  expect(z2.answer).toBeCloseTo(3.44, 9); expect(gradeTask(z2, '3,44').correct).toBe(true); expect(gradeTask(z2, '0,17').correct).toBe(false); expect(gradeTask(z2, '6').correct).toBe(false);
  expect(z2.explanation).toContain('0,135');
});

it('twierdzenia losowe na 20 ziarnach: koperty i woksele', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let motCl = 0, motNo = 0, uniNo = 0, bhStairs = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const env = makeEnv(seed, {}), w = makeWorld(env), w0 = makeWorld(env, { ...BASE, clusterN: 0 });
    if (w.ripley.aboveMot.includes(0.5) && w.ripley.aboveMot.includes(1)) motCl++;
    if (w0.ripley.aboveMot.length === 0) motNo++;
    if (w0.ripley.aboveUni.filter((r) => r >= 1).length === 5) uniNo++;
    if (w.vox.hot.bh.length > 0 && w.vox.hot.bh.some((c) => voxelOnStairs(w.vox.grid, c))) bhStairs++;
  }
  expect(motCl).toBeGreaterThanOrEqual(18);
  expect(motNo).toBeGreaterThanOrEqual(15);
  expect(uniNo).toBeGreaterThanOrEqual(18);
  expect(bhStairs).toBeGreaterThanOrEqual(18);
});

it('pułapka 1: oba światy dają tyle samo oczekiwanych błędów w Tunelu, tempo 6 kontra 2', () => {
  const env = makeEnv(DEFAULT, {});
  const r = expectedRows(env, 'riskier').find((x) => x.id === 'tunel')!, b = expectedRows(env, 'busier').find((x) => x.id === 'tunel')!;
  expect(r.events).toBeCloseTo(b.events, 9);
  expect(r.rate).toBeCloseTo(6, 9); expect(b.rate).toBeCloseTo(2, 9);
});

it('przebieg domyślny: kryteria ziarna', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const w = states[0].w, t = w.week.rows.find((r) => r.id === 'tunel')!, a = w.week.rows.find((r) => r.id === 'arena')!;
  expect(t.events).toBeGreaterThanOrEqual(18); expect(t.events).toBeLessThanOrEqual(24);
  expect(a.events).toBeGreaterThanOrEqual(80);
  expect(w.ratio.lo).toBeLessThan(1); expect(w.ratio.hi).toBeGreaterThan(1);
  expect(w.ripley.aboveMot).toEqual(expect.arrayContaining([0.5, 1])); expect(w.ripley.aboveMot.every((r) => r < 2)).toBe(true);
  expect(w.vox.hot.bh.length).toBe(2); expect(w.vox.hot.bh.every((c) => voxelOnStairs(w.vox.grid, c))).toBe(true);
  expect(makeWorld(env, { ...BASE, clusterN: 0 }).ripley.aboveMot).toEqual([]);
  const q = richToPlain(resolveText(lesson.question, states[0], env));
  expect(q).toContain(`${t.events} błędów fizyki`); expect(q).toContain('najmocniej w całej Stacji');
  expect(richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[8], env))).toContain('Tunel nie okazał się bardziej awaryjny');
});

it('podpisy w kadrze: kroki (3 ziarna, r skrajne), piaskownica, pułapki, sceny zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const check = (v: SceneSpec, area: { W: number; H: number }, where: string): void => expect(labelProblems(v, area.W, area.H, where)).toEqual([]);
  for (const seed of [DEFAULT, 2, 12345]) for (const r of [0.25, 1, 3]) runSteps(lesson, seed, { r }, ANSWERS).views.forEach((v, i) => check(v, AREA.kroki, `${seed}/r=${r}/${i}`));
  for (const widok of ['stacja', 'arena']) for (const extra of [{}, { sesje: 1000, skupisko: 50, rozrzut: 1.5 }, { sesje: 100, skupisko: 0, tlum: 0.9, bok: 0.5 }, { bok: 2, tlum: 0 }] as Array<Record<string, number>>) {
    const p = { ...Object.fromEntries(lesson.sandbox.params.map((d) => [d.id, d.default])), widok, ...extra }, env = makeEnv(DEFAULT, p);
    check(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica, `piaskownica ${JSON.stringify(extra)} ${widok}`);
  }
  for (const trap of lesson.traps) {
    const d = trap.demo!, def = d.params[0];
    const values = def.kind === 'toggle' ? [false, true] : def.options!.map((o) => o.value);
    for (const v of values) { const env = makeEnv(DEFAULT, { [def.id]: v }); check(d.view(d.init(env), env), AREA.pulapki, `${trap.id}=${String(v)}`); }
  }
  const z3 = task('12.7-z3') as PredictTask, env = makeEnv(DEFAULT, {});
  check(z3.demo!.view(z3.demo!.init(env), env), AREA.zadania, 'z3');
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

describe('teksty', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
    const all = (t: Task): Task[] => (t.kind === 'studium' ? [t, ...t.stages] : [t]);
    for (const t of lesson.tasks.flatMap(all)) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const tr of lesson.traps) texts.push(tr.body, tr.watch ?? '');
    for (const p of [PREDICT_ZONE, PREDICT_ENVELOPE]) { const s = lesson.steps.find((x) => x.predict?.id === p)!.predict!; texts.push(s.prompt, ...s.hints, s.explanation); }
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
  it('zakres promieni: poprawna składnia; krok 6 objaśnia L(r) − r i nie czyta końca zakresu jako rozmiaru', () => {
    expect(radiiText([0.25, 0.5, 1])).toBe('przy promieniach od 0,25 do 1 m');
    expect(radiiText([0.5])).toBe('przy promieniu 0,5 m');
    expect(radiiText([])).toBe('przy żadnym promieniu');
    expect(radiiText(RADII)).toBe('przy każdym promieniu (od 0,25 do 3 m)');
    expect(scaleText([0.25, 0.5, 1])).toContain('Koniec zakresu (tu 1 m) nie jest jednak rozmiarem skupiska');
    expect(scaleText(RADII)).not.toContain('Koniec zakresu');
    expect(scaleText([])).toBe('Tu nadwyżki ponad ruch nie ma w żadnej skali.');
    expect(allOnStairs(1)).toBe(', na schodach');
    expect(allOnStairs(2)).toBe(', oba na schodach');
    expect(allOnStairs(3)).toBe(', wszystkie na schodach');
    for (const seed of [DEFAULT, 2, 12345]) {
      const { states, env } = runSteps(lesson, seed, {}, ANSWERS), k = idx('skale');
      const what = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)), why = richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
      expect(what).toContain('Zero znaczy tyle sąsiadów, ile przy losowym rozsianiu');
      expect(what).toContain(`tyle punktów, ile jest błędów (${states[k + 1].w.vox.n})`);
      expect(what).not.toMatch(/przy od /);
      expect(why).not.toMatch(/to rozmiar/);
    }
    expect(lesson.steps[idx('skale')].predict!.prompt).toContain('powyżej 0 = więcej sąsiadów');
  });
  it('pułapka „Koperta”: oba liczniki tym samym kryterium; równomierna w większości światów, z ruchu rzadko', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const demo = lesson.traps.find((t) => t.id === 'koperta')!.demo!, env = makeEnv(DEFAULT, { skupisko: false });
    const gen = demo.actions![0].run(demo.init(env), env);
    let r = gen.next(); while (!r.done) r = gen.next();
    const out = demo.readouts!(r.value, env), lab = out.map((x) => x.label);
    expect(lab).toContain('Światy ponad kopertą równomierną przy choć jednym r');
    expect(lab).toContain('Światy ponad kopertą z ruchu przy choć jednym r');
    const st = r.value as { uni: number; mot: number; done: number };
    expect(st.uni).toBeGreaterThan(st.done / 2);
    expect(st.mot).toBeLessThanOrEqual(st.done / 4);
  });
  it('terminy wprowadzone w krokach 5–6 nie padają wcześniej', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    for (let k = 0; k < idx('kontrolne'); k++) {
      const t = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env)) + richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env));
      expect(t).not.toMatch(/punkty kontrolne|intensywność odniesienia/);
    }
  });
});
