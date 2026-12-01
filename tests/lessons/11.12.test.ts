import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import { compositionDecomposition } from '../../src/stats/causal';
import lesson, { PREDICT_COMP, type State } from '../../src/lessons/11.12/lesson';
import { sandbox } from '../../src/lessons/11.12/sandbox';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_COMP]: 49 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('11.12-z1') as CaseStudyTask).stages.find((t) => t.id === id)!;

/** Wiersz = 1/400 czasu gry: compositionDecomposition liczy udziały z liczby wierszy, więc to udziały w czasie gry. */
function rows(shares: number[], fps: number[]): { y: number[]; g: number[] } {
  const y: number[] = [], g: number[] = [];
  shares.forEach((s, k) => { for (let i = 0; i < Math.round(s * 400); i++) { y.push(fps[k]); g.push(k); } });
  return { y, g };
}
const GAL = { pB: [0.25, 0.45, 0.3], pA: [0.35, 0.45, 0.2], fB: [40, 50, 62.5], fA: [38, 49, 62.5] };

describe('liczby ze specyfikacji', () => {
  it('Kitagawa inną drogą (compositionDecomposition na wierszach = minutach)', () => {
    const b = rows(GAL.pB, GAL.fB), a = rows(GAL.pA, GAL.fA);
    const ref = compositionDecomposition(b.y, b.g, a.y, a.g);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const [comp, within, total] = formulasAt(idx('kolejnosci'), states, env);
    expect(comp.result.value).toBeCloseTo(ref.composition, 9);
    expect(within.result.value).toBeCloseTo(ref.within, 9);
    expect(total.result.value).toBeCloseTo(ref.totalChange, 9);
    expect([comp.result.text, within.result.text, total.result.text]).toEqual(['−2,35', '−1,05', '−3,40']);
  });
  it('dwie kolejności, sam skład, wyrównanie (pętla z surowych liczb)', () => {
    let compB = 0, withinA = 0, withinB = 0, compA = 0, onlyComp = 0;
    for (let k = 0; k < 3; k++) {
      const dp = GAL.pA[k] - GAL.pB[k], df = GAL.fA[k] - GAL.fB[k];
      compB += dp * GAL.fB[k]; withinA += df * GAL.pA[k]; withinB += df * GAL.pB[k]; compA += dp * GAL.fA[k]; onlyComp += GAL.pA[k] * GAL.fB[k];
    }
    expect([compB, withinA, withinB, compA, onlyComp].map((v) => Math.round(v * 100) / 100)).toEqual([-2.25, -1.15, -0.95, -2.45, 49]);
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const sam = formulasAt(idx('sam-sklad'), states, env);
    expect(sam[0].result.value).toBeCloseTo(onlyComp, 9);
    expect(sam[1].result.value).toBeCloseTo(compB, 9);
    const adj = formulasAt(idx('wyrownanie'), states, env);
    expect(adj[0].result.value).toBeCloseTo(withinB, 9);
    expect(adj[1].result.value).toBeCloseTo(withinA, 9);
    const odp = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env));
    expect(odp).toContain('−2,35 (69%)');
    expect(odp).toContain('−1,05 (31%)');
    expect(lesson.title).toContain('spadł o 3,4 ');
  });
  it('po grupach: +3,90, −6,25, −0,60, −0,45', () => {
    const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const what = richToPlain(resolveText(lesson.steps[idx('grupy')].what, states[idx('grupy') + 1], env));
    for (const s of ['słaby +3,90', 'mocny −6,25', 'słaby −0,60', 'średni −0,45', '(39 FPS)']) expect(what).toContain(s);
  });
  it('pułapki: 4 grupy (−2,95 / −0,45) i poziomy względne (−1,225 / −1,125, suma −2,35)', () => {
    const [t1, t2] = lesson.traps;
    const r = (demo: NonNullable<typeof t1.demo>, params: Record<string, boolean>) => { const env = makeEnv(DEFAULT, params); return demo.readouts!(demo.init(env), env).map((x) => x.text); };
    expect(r(t1.demo!, { cztery: false })).toEqual(['−2,35', '−1,05']);
    expect(r(t1.demo!, { cztery: true })).toEqual(['−2,95', '−0,45']);
    expect(r(t2.demo!, { wzgledne: true })).toEqual(['−1,225', '−1,125', '−2,350']);
    expect(r(t2.demo!, { wzgledne: false })).toEqual(['3,90', '−6,25', '−2,35']);
    expect(richToPlain(t1.body)).toContain('razem 40 FPS');
    expect(richToPlain(t1.body)).toContain('razem 38 FPS');
  });
});

it('pokazane składniki dają pokazany wynik (kroki, przełącznik w obu położeniach)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  let found = 0;
  for (const wypedza of [false, true]) {
    const { states, env } = runSteps(lesson, DEFAULT, { wypedza }, ANSWERS);
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `${step.id}, co robimy`);
    });
  }
  const texts: string[] = [];
  for (const t of lesson.tasks) {
    const all = t.kind === 'studium' ? t.stages : [t];
    for (const s of all) { texts.push(...s.hints, s.explanation); if (s.kind === 'liczbowe') texts.push(...s.solution); }
  }
  for (const tr of lesson.traps) texts.push(tr.body);
  for (const w of lesson.sheet.words) if (w.note) texts.push(w.note);
  for (const t of texts) found += expectArithmetic(richToPlain(t), 'teksty');
  expect(found).toBeGreaterThan(10);
});

it('predykcje: nazwane pomyłki zawsze „daleko”', () => {
  const p = lesson.steps[idx('sam-sklad')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const st = states[idx('sam-sklad') + 1];
  expect(p.reveal(51.25, st, env).verdict).toBe('daleko');
  expect(p.reveal(47.85, st, env).verdict).toBe('daleko');
  expect(p.reveal(49, st, env).verdict).toBe('trafione');
  expect(p.reveal(49.5, st, env).verdict).toBe('blisko');
  const z2 = task('11.12-z2') as PredictTask, envZ = makeEnv(DEFAULT, {}), sZ = z2.demo!.init(envZ);
  expect(z2.reveal(-4.5, sZ, envZ).verdict).toBe('daleko');
  expect(z2.reveal(-4, sZ, envZ).verdict).toBe('daleko');
  expect(z2.reveal(0, sZ, envZ).verdict).toBe('trafione');
  expect(z2.reveal(-0.3, sZ, envZ).verdict).toBe('blisko');
  expect(z2.reveal(0, sZ, envZ).truthText).toBe('0,00 FPS');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const keys: Array<[Task, number, string, string[]]> = [
    [stage('11.12-z1-a'), -3.3, '−3,3', ['3,3', '-2']],
    [stage('11.12-z1-b'), -2.6, '-2,60 FPS', ['-2,5', '-2,7', '3,4']],
    [stage('11.12-z1-c'), -0.7, '−0,7', ['-0,6', '-0,8', '-3,3']],
    [task('11.12-z3'), -0.75, '-0,75 min', ['-0,8', '-0,7', '-1,5']],
  ];
  for (const [t, ans, ok, bad] of keys) {
    const nt = t as NumericTask;
    expect(nt.answer).toBeCloseTo(ans, 9);
    expect(gradeTask(nt, ok).correct, `${nt.id}: ${ok}`).toBe(true);
    for (const b of bad) expect(gradeTask(nt, b).correct, `${nt.id}: ${b}`).toBe(false);
  }
  expect((stage('11.12-z1-d') as ChoiceTask).options.filter((o) => o.correct).map((o) => o.id)).toEqual(['a']);
  expect((task('11.12-z4') as FindErrorTask).segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3']);
});

it('podpisy w kadrze: kroki, klatki animacji, piaskownica (wszystkie skraje), pułapki, scena zadania', () => {
  for (const wypedza of [false, true]) runSteps(lesson, DEFAULT, { wypedza }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${String(wypedza)}/${i}`)).toEqual([]));
  for (const variant of demoVariants(sandbox)) {
    for (const extra of [{}, { widok: 'grupy' }, { podzial: '4', widok: 'grupy' }] as Array<Record<string, string>>) {
      const env = makeEnv(DEFAULT, { ...variant.params, ...extra });
      expect(labelProblems(sandbox.view(sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `${variant.label} ${JSON.stringify(extra)}`)).toEqual([]);
    }
  }
  for (const tr of lesson.traps) for (const on of [false, true]) {
    const id = tr.demo!.params[0].id, env = makeEnv(DEFAULT, { [id]: on });
    expect(labelProblems(tr.demo!.view(tr.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${tr.id} ${String(on)}`)).toEqual([]);
  }
  const z2 = task('11.12-z2') as PredictTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z2.demo!.view(z2.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z2')).toEqual([]);
});

it('piaskownica: ustawienia domyślne = kroki; tryb losowy blisko prawdy', () => {
  const env = makeEnv(DEFAULT, demoVariants(sandbox)[0].params);
  expect(sandbox.readouts!(sandbox.init(env), env).slice(0, 3).map((r) => r.text)).toEqual(['−3,40', '−2,35', '−1,05']);
  const envR = makeEnv(DEFAULT, { ...demoVariants(sandbox)[0].params, losowo: true });
  const rd = sandbox.readouts!(sandbox.init(envR), envR), { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  expect([rd[1].value, rd[2].value]).toEqual([states[0].sample.comp, states[0].sample.within]);
  let close = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const e = makeEnv(seed, { ...demoVariants(sandbox)[0].params, losowo: true });
    const within = sandbox.readouts!(sandbox.init(e), e)[2].value!;
    if (Math.abs(within - -1.05) < 0.6) close++;
  }
  expect(close).toBeGreaterThanOrEqual(6);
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    const all = t.kind === 'studium' ? [t, ...t.stages] : [t];
    for (const s of all) texts.push(s.prompt, s.explanation, ...s.hints);
  }
  for (const tr of lesson.traps) texts.push(tr.claim, tr.body, tr.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: zdania od wielkiej litery, zadanie 2 bez odwołań do ukrytej sceny', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((s, k) => {
    const plain = richToPlain(resolveText(s.what, states[k + 1], env)).replace(/\b(?:np|ok|tzn|tj)\./g, '');
    expect(plain, s.id).not.toMatch(/(?:^|\n\s*|[.?!]\s+)[a-ząćęłńóśźż]/);
  });
  const z2 = task('11.12-z2') as PredictTask;
  expect(richToPlain(z2.prompt)).toContain('mocny 62,5)');
  for (const t of [z2.prompt, ...z2.hints]) expect(richToPlain(t)).not.toMatch(/tabel|scen/i);
});
