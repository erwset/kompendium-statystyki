import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, Demo, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_SHARE, PREDICT_WINDOW, shareVerdict, type State } from '../../src/lessons/10.1/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_WINDOW]: 'tydzien', [PREDICT_SHARE]: 87 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => {
  for (const t of lesson.tasks) {
    if (t.id === id) return t;
    if (t.kind === 'studium') { const s = (t as CaseStudyTask).stages.find((x) => x.id === id); if (s) return s; }
  }
  throw new Error(id);
};
const plainWhat = (k: number, st: State[], env: ReturnType<typeof makeEnv>): string => richToPlain(resolveText(lesson.steps[k].what, st[k + 1], env));

// ───── przeliczenie inną drogą: pętle na surowym szeregu ─────
const P = 168, HALF = 84, T0 = 84, T1 = 587;
function trendLoop(y: readonly number[], t: number): number {
  let s = 0;
  for (let j = -HALF; j <= HALF; j++) s += (Math.abs(j) === HALF ? 0.5 : 1) * y[t + j];
  return s / P;
}
function rhythmsLoop(y: readonly number[]): { daily: number[]; weekly: number[]; trend: number[] } {
  const trend = y.map((_, t) => (t >= T0 && t <= T1 ? trendLoop(y, t) : NaN));
  const dS = new Array(24).fill(0), dN = new Array(24).fill(0);
  for (let t = T0; t <= T1; t++) { dS[t % 24] += y[t] - trend[t]; dN[t % 24]++; }
  const dRaw = dS.map((s, h) => s / dN[h]), dm = dRaw.reduce((a, b) => a + b, 0) / 24, daily = dRaw.map((v) => v - dm);
  const wS = new Array(7).fill(0), wN = new Array(7).fill(0);
  for (let t = T0; t <= T1; t++) { const k = Math.floor(t / 24) % 7; wS[k] += y[t] - trend[t] - daily[t % 24]; wN[k]++; }
  const wRaw = wS.map((s, k) => s / wN[k]), wm = wRaw.reduce((a, b) => a + b, 0) / 7;
  return { daily, weekly: wRaw.map((v) => v - wm), trend };
}

it('przeliczenie inną drogą (3 ziarna): trend, rytmy, reszta, nachylenie', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const y = states[idx('trend') + 1].y, ref = rhythmsLoop(y);
    expect(formulasAt(idx('trend'), states, env)[0].result.value).toBeCloseTo(ref.trend[336], 2);
    expect(formulasAt(idx('dobowy'), states, env)[0].result.value).toBeCloseTo(ref.daily[20], 2);
    expect(formulasAt(idx('dobowy'), states, env)[1].result.value).toBeCloseTo(ref.daily[3], 2);
    expect(formulasAt(idx('tygodniowy'), states, env)[0].result.value).toBeCloseTo(ref.weekly[5], 2);
    expect(formulasAt(idx('tygodniowy'), states, env)[1].result.value).toBeCloseTo(ref.weekly[0], 2);
    // reszta: szereg − składniki; suma składników odtwarza szereg co do joty
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let t = T0; t <= T1; t++) { const x = t / 24; sx += x; sy += ref.trend[t]; sxx += x * x; sxy += x * ref.trend[t]; }
    const n = T1 - T0 + 1, slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    const f = formulasAt(idx('odpowiedz'), states, env)[0];
    expect((f.expr[0] as { value: number }).value).toBeCloseTo(slope, 2);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(plainWhat(k, states, env), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(15);
  }
});

it('liczby na przekroju i w tekstach z tych samych zaokrągleń', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env, views } = runSteps(lesson, seed, {}, ANSWERS);
    const labelsOf = (i: number): Record<string, string> => {
      const a = views[i].actors.find((x) => x.id === 'podpisy');
      return Object.fromEntries((a && a.kind === 'labels' ? a.items : []).map((l) => [String(l.key), l.text]));
    };
    const kz = idx('zloz-prawde'), f2 = formulasAt(kz, states, env)[0];
    expect(labelsOf(kz + 1)['c-s']).toBe(f2.result.text);
    expect(labelsOf(kz + 1)['c-t']).toBe((f2.expr[0] as { text: string }).text);
    const kt = idx('trend'), ft = formulasAt(kt, states, env)[0];
    expect(labelsOf(kt + 1)['c-t']).toBe(ft.result.text);
    const kr = idx('reszta'), fr = formulasAt(kr, states, env)[0];
    expect(labelsOf(kr + 1)['c-s']).toBe(fr.expr[0] && (fr.expr[0] as { text: string }).text);
    const kd = idx('dobowy'), fd = formulasAt(kd, states, env)[0];
    expect(labelsOf(kr + 1)['c-d'].replace('+', '')).toBe(fd.result.text);
    // tabela udziałów zgodna ze wzorem
    const table = views[kr + 1].overlays?.[0];
    expect(table && table.kind === 'table' ? table.rows[0].cells[2].text : '').toBe(formulasAt(kr, states, env)[2].result.text);
  }
});

it('typowa pomyłka („po równo”, 30–50%) nigdy nie jest „blisko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('reszta')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    for (const g of [25, 30, 40, 50]) expect(p.reveal(g, states[idx('reszta') + 1], env).verdict, `ziarno ${seed}, ${g}`).toBe('daleko');
  }
  expect(shareVerdict(87, 87)).toBe('trafione');
  expect(shareVerdict(77, 87)).toBe('blisko');
  const w = lesson.steps[idx('trend')].predict as PredictTask;
  expect(w.reveal('doba', null, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
  expect(w.reveal('czesc', null, makeEnv(DEFAULT, {})).verdict).toBe('daleko');
});

it('przebieg domyślny: oszacowania blisko prawdy (kryteria ziarna)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const v = (id: string, i = 0): number => formulasAt(idx(id), states, env)[i].result.value;
  expect(Math.abs(v('dobowy') - 72.7)).toBeLessThanOrEqual(1);
  expect(Math.abs(v('dobowy', 1) + 45.1)).toBeLessThanOrEqual(1);
  expect(Math.abs(v('tygodniowy') - 16)).toBeLessThanOrEqual(0.7);
  expect(Math.abs(v('tygodniowy', 1) + 8)).toBeLessThanOrEqual(0.7);
  expect(Math.abs(v('trend') - 114)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(v('odpowiedz') - 24)).toBeLessThanOrEqual(0.75);
  expect(formulasAt(idx('reszta'), states, env)[2].result.text).toBe('87%');
});

it('prawda bez losowania: przekrój w sobotę dnia 26 o 20:00 i udziały', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(idx('zloz-prawde'), states, env)[0], t = f.expr.filter((x) => typeof x !== 'string').map((x) => (x as { text: string }).text);
  expect(t.slice(0, 3)).toEqual(['126,8', '16,0', '72,7']);
  const what = plainWhat(idx('zloz-prawde'), states, env);
  expect(what).toMatch(/126,8 \+ 16,0 \+ 72,7 [+−] \d/);
  const table = runSteps(lesson, DEFAULT, {}, ANSWERS).views[idx('reszta') + 1].overlays?.[0];
  expect(table && table.kind === 'table' ? table.rows.slice(0, 4).map((r) => r.cells[3].text) : []).toEqual(['87%', '7%', '2%', '4%']);
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const a = task('10.1-z1a') as NumericTask, b = task('10.1-z1b') as NumericTask, c = task('10.1-z1c') as NumericTask;
  expect(a.answer).toBe(2600);
  expect(gradeTask(a, '2600').correct).toBe(true);
  expect(gradeTask(a, '2545,7').correct).toBe(false);
  expect(gradeTask(a, '2624,3').correct).toBe(false);
  expect(b.answer).toBeCloseTo(398.571, 3);
  expect(gradeTask(b, '398,6').correct).toBe(true);
  expect(gradeTask(b, '399').correct).toBe(true);
  expect(gradeTask(b, '430').correct).toBe(false);
  expect(gradeTask(b, '443,8').correct).toBe(false);
  expect(c.answer).toBeCloseTo(31.4, 9);
  expect(gradeTask(c, '31').correct).toBe(true);
  expect(gradeTask(c, '430').correct).toBe(false);
  const ch = task('10.1-z4') as ChoiceTask;
  expect(richToPlain(ch.options[0].text)).toContain('126,8 + 16,0 + 72,7 = 215,5');
});

it('manipulacja: warunek spełniony tylko przy 1; 20; 50 (cała siatka, 2 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const m = task('10.1-z2') as ManipulationTask;
  for (const seed of [DEFAULT, 7]) {
    for (const nachylenie of [0, 0.5, 1, 1.5, 2]) for (const tydzien of [0, 10, 20, 30, 40]) for (const doba of [0, 10, 20, 30, 40, 50, 60, 70, 80]) {
      const env = makeEnv(seed, { nachylenie, tydzien, doba });
      expect(m.check(m.demo.init(env), env).ok, `${seed}: ${nachylenie}/${tydzien}/${doba}`).toBe(nachylenie === 1 && tydzien === 20 && doba === 50);
    }
  }
});

it('piaskownica z logarytmem: udziały w wariancji niezerowe i sumują się do ok. 100%', () => {
  const sb = lesson.sandbox as Demo<unknown>;
  const env = makeEnv(DEFAULT, { ...defaultParams(sb.params), mnozy: true, log: true });
  const shares = (sb.readouts?.(sb.init(env), env) ?? []).filter((r) => r.label.endsWith('udział w wariancji')).map((r) => Number(r.text.replace('%', '').replace(',', '.')));
  expect(shares).toHaveLength(4);
  expect(shares[0]).toBeGreaterThan(0);
  expect(Math.abs(shares.reduce((a, b) => a + b, 0) - 100)).toBeLessThanOrEqual(2);
});

it('zadanie 10.1-z2: status przy zaliczeniu nie mówi, że „zostało”', () => {
  const m = task('10.1-z2') as ManipulationTask, env = makeEnv(DEFAULT, { nachylenie: 1, tydzien: 20, doba: 50 });
  const st = m.check(m.demo.init(env), env);
  expect(st.ok).toBe(true);
  expect(st.status).toMatch(/^W reszcie nie został żaden wzór: .* to już tylko szum/);
  expect(st.status).not.toContain('zostało');
  const bad = makeEnv(DEFAULT, { nachylenie: 1, tydzien: 20, doba: 40 });
  expect(m.check(m.demo.init(bad), bad).status).toMatch(/^W reszcie zostało:/);
});

it('zadanie 10.1-z4: składniki z generatora, nie z rozkładu; pułapka mnożnika względem średniej geometrycznej', () => {
  const ch = task('10.1-z4') as ChoiceTask, p = richToPlain(resolveText(ch.prompt, null, makeEnv(DEFAULT, {})));
  expect(p).toContain('Inne losowanie');
  expect(p).toContain('Składniki z generatora (prawda)');
  expect(p).toContain('ostatnie 3,5 dnia');
  expect(p).not.toContain('Rozkład daje');
  const body = lesson.traps!.find((t) => t.id === 'mnoznik')!.body;
  const plain = richToPlain(resolveText(body, null, makeEnv(DEFAULT, {})));
  expect(plain).toMatch(/×3,7, o 3:00 ×0,15, więc wieczorem ruchu jest 25 razy więcej/);
  expect(plain).toMatch(/przebija ok\. 2,[45] raza/);
});

describe('podpisy w kadrze', () => {
  it('kroki (3 ziarna)', () => {
    for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  });
  it('piaskownica na skrajach, pułapki, scena zadania', () => {
    const check = (demo: Demo<unknown>, W: number, Hh: number, where: string, variants = demoVariants(demo)): void => {
      for (const v of variants) {
        const env = makeEnv(DEFAULT, v.params);
        expect(labelProblems(demo.view(demo.init(env), env), W, Hh, `${where} ${v.label}`)).toEqual([]);
      }
    };
    check(lesson.sandbox as Demo<unknown>, AREA.piaskownica.W, AREA.piaskownica.H, 'piaskownica');
    for (const tr of lesson.traps) {
      const base = defaultParams(tr.demo!.params), toggles = tr.demo!.params.filter((p) => p.kind === 'toggle').map((p) => p.id);
      const combos = toggles.length === 2 ? [[false, false], [false, true], [true, false], [true, true]] : [[false], [true]];
      const variants = toggles.length ? combos.map((c) => ({ label: c.join('/'), params: { ...base, ...Object.fromEntries(toggles.map((id, i) => [id, c[i]])) } })) : demoVariants(tr.demo!);
      check(tr.demo!, AREA.pulapki.W, AREA.pulapki.H, `pułapka ${tr.id}`, variants);
    }
    check((task('10.1-z2') as ManipulationTask).demo, AREA.zadania.W, AREA.zadania.H, 'zadanie 2');
  });
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19, step.id).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  const all = lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...(t as CaseStudyTask).stages] : [t]));
  for (const t of all) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const tr of lesson.traps) texts.push(tr.body, tr.claim);
  for (const s of lesson.steps) if (s.predict) texts.push(s.predict.prompt, s.predict.explanation);
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
