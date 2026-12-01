import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { BlocksSpec, Demo, LiveFormula, NumericTask, Params, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_AXIS, type State } from '../../src/lessons/13.3/lesson';
import { dualLook } from '../../src/lessons/13.3/sandbox';
import { pVerdict } from '../../src/lessons/13.3/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_AXIS]: 87 };
const PARAM_SETS: Params[] = [{}, { axisStart: 4.5, whisker: 'sd', window: 'pelne' }, { axisStart: 5.5, whisker: 'se' }];
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const blocks = (v: SceneSpec, id: string): BlocksSpec => v.actors.find((a) => a.kind === 'blocks' && a.id === id) as BlocksSpec;
const demoView = (d: Demo<unknown>, params: Record<string, unknown>, seed = DEFAULT): SceneSpec => { const env = makeEnv(seed, params as never); return d.view(d.init(env), env); };

it('przeliczenie inną drogą: przedział efektu, „wygląda na” z geometrii sceny, mediany graczy', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const f = formulasAt(idx('liczba'), states, env), half = 1.96 * 5 * Math.sqrt(2 / 1000);
  expect(f[0].result.value).toBeCloseTo(-1.3, 9);
  expect(f[3].result.value).toBeCloseTo(-1.3 - half, 9);
  expect(f[4].result.value).toBeCloseTo(-1.3 + half, 9);
  expect(f[3].result.text).toBe('−1,74');
  expect(f[4].result.text).toBe('−0,86');
  // „wygląda na” odczytane z wysokości klocków na scenie przy osi od 4,5
  const r = runSteps(lesson, DEFAULT, { axisStart: 4.5 }, ANSWERS);
  const bars = blocks(r.views[idx('os') + 1], 'b-slupki').items;
  const h = (k: string): number => (bars.find((b) => b.key === k)!.size as number[])[1];
  expect(1 - h('b17') / h('b16')).toBeCloseTo(1 - 0.2 / 1.5, 9);
  // mediany i ogon z punktów graczy na scenie kroku 7
  const pts = blocks(r.views[idx('gracze') + 1], 's-gracze').items;
  expect(pts.length).toBe(2000);
  const vals = pts.filter((p) => String(p.key).startsWith('g16')).map((p) => ((p.pos[1] + 6.6) / 13.6) * 40).sort((a, b) => a - b);
  expect((vals[499] + vals[500]) / 2).toBeCloseTo(4.6825, 2);
  expect(vals.filter((v) => v > 15).length / vals.length).toBeCloseTo(0.06, 9);
  const text = richToPlain(resolveText(lesson.steps[idx('gracze')].what, states[idx('gracze') + 1], env));
  expect(text).toContain('z 4,68 do 3,67');
  expect(text).toContain('6,0% → 2,4%');
});

it('pokazane składniki dają pokazany wynik (ziarna 1–5, wszystkie przełączniki)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 5; seed++) {
    for (const params of PARAM_SETS) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(10);
    }
  }
  for (const t of lesson.traps) expectArithmetic(richToPlain(t.body), `pułapka ${t.id}`);
  for (const t of lesson.tasks) for (const hint of t.hints) expectArithmetic(richToPlain(hint), `zadanie ${t.id}`);
});

it('predykcja obciętej osi: prawdziwy spadek (22%) zawsze „daleko”, odczyt z rysunku trafiony', () => {
  const p = lesson.steps[idx('os')].predict as PredictTask;
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  for (const g of [20, 21, 22, 23, 25]) expect(p.reveal(g, states[idx('os') + 1], env).verdict).toBe('daleko');
  for (const g of [86, 87, 88]) expect(p.reveal(g, states[idx('os') + 1], env).verdict).toBe('trafione');
  expect(p.reveal(80, states[idx('os') + 1], env).verdict).toBe('blisko');
  expect(p.reveal(87, states[idx('os') + 1], env).truthText).toBe('86,7%');
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
  const z1 = task('13.3-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo((1 - 1.1 / 2.4) * 100, 9);
  expect(gradeTask(z1, '54,2').correct).toBe(true);
  expect(gradeTask(z1, '54%').correct).toBe(true);
  expect(gradeTask(z1, '6,4').correct).toBe(false);
  expect(gradeTask(z1, '45,8').correct).toBe(false);
  const z3 = task('13.3-z3') as PredictTask;
  expect(z3.reveal(0.015, {}, makeEnv(DEFAULT, {})).truthText).toBe('0,014');
  expect(pVerdict(0.06)).toBe('daleko');
  expect(pVerdict(0.2)).toBe('daleko');
  expect(pVerdict(0.014)).toBe('trafione');
  for (const g of [0.01, 0.015, 0.02]) expect(pVerdict(g), String(g)).toBe('trafione');
  for (const g of [0, 0.005, 0.025, 0.03, 0.045]) expect(pVerdict(g), String(g)).toBe('blisko');
  const env = makeEnv(DEFAULT, {});
  expect(z3.reveal(0.03, {}, env).comment).toContain('Rachunek daje jednak mniejsze p');
  expect(z3.reveal(0, {}, env).comment).toContain('p jest większe');
});

it('poprawki recenzji: raport, okno czasu, ściąga', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
  expect(what('raport')).toContain('poprawa jest pewna, a próg 1,0 leży w przedziale');
  expect(what('raport')).not.toContain('Spełnia regułę wydania (próg');
  expect(JSON.stringify(lesson.view(states[idx('raport') + 1], env))).toContain('spełnia regułę wydania (próg 1 w przedziale)');
  const t2 = what('liczba');
  expect(t2).toMatch(/^Efekt = /);
  expect(t2).toContain('. Błąd różnicy = ');
  expect(t2).toContain('. Połowa przedziału = ');
  expect(t2).toContain('przedział Welcha z planu 13.2');
  const f8 = formulasAt(idx('okno'), states, env).map(formulaText);
  expect(f8).toEqual(['6,0 − 2,0 = 4,0', '( 6,0 − 4,7 ) / 4,0 = 0,325', '4,7 / 2,0 = 2,35']);
  // szkic raportu: jedno miejsce po przecinku
  expect(JSON.stringify(lesson.view(states[idx('liczba') + 1], env))).toContain('−1,3 na godzinę (95%: −1,7 … −0,9), ok. −22%');
  const plot = lesson.sheet.python.find((c) => c.title.includes('matplotlib'))!.code;
  expect(plot).toContain('a1.errorbar([0], [efekt]');
  expect(plot).not.toContain('-1.30');
  expect(lesson.sheet.words.some((w) => w.name === 'warunek zachodzenia przedziałów grup')).toBe(true);
});

describe('twierdzenia pułapek', () => {
  it('pułapka 1: w pasie przedziały grup zachodzą, a przedział różnicy jest bez zera; poza pasem nie', () => {
    const d = lesson.traps[0].demo!;
    for (let e = -70; e <= -30; e++) {
      const r = d.readouts!(d.init(makeEnv(DEFAULT, { effect: e / 100 })), makeEnv(DEFAULT, { effect: e / 100 }));
      const inBand = r.find((x) => x.label === 'w pasie sprzeczności')!.text === 'tak';
      if (inBand) {
        expect(r[0].text, `efekt ${e / 100}`).toBe('zachodzą');
        expect((r[2].value ?? 1) < 0.05, `efekt ${e / 100}`).toBe(true);
      }
    }
  });
  it('pułapka 2: korelacja nie zależy od zakresu osi, a wszystkie trzy wrażenia są osiągalne (ziarna 1–20)', () => {
    const d = lesson.traps[1].demo! as Demo<{ daily: never }>;
    for (let seed = 1; seed <= 20; seed++) {
      const looks = new Set<string>(), cors = new Set<string>();
      for (let lo = -12; lo <= 4; lo += 2) for (let hi = 5; hi <= 24; hi += 1) {
        const env = makeEnv(seed, { rightLo: lo, rightHi: hi }), s = d.init(env);
        looks.add(dualLook(s.daily, lo, hi));
        cors.add(d.readouts!(s, env)[1].text);
      }
      expect(cors.size, `ziarno ${seed}`).toBe(1);
      expect([...looks].sort(), `ziarno ${seed}`).toEqual(['idą razem', 'krzyżują się', 'rozjechane']);
    }
  });
  it('pułapka 3: ta sama średnia, mediana i dolny kwartyl stoją', () => {
    const d = lesson.traps[2].demo!;
    const on = d.readouts!(d.init(makeEnv(DEFAULT, { top: true })), makeEnv(DEFAULT, { top: true }));
    const off = d.readouts!(d.init(makeEnv(DEFAULT, { top: false })), makeEnv(DEFAULT, { top: false }));
    expect(on[0].text).toBe(off[0].text);
    const [m16, m17] = on[1].text.split(' → ');
    expect(m17).toBe(m16);
    const [q16, q17] = on[2].text.split(' → ');
    expect(q17).toBe(q16);
    expect(off[1].text.split(' → ')[1]).not.toBe(m16);
  });
});

it('podpisy w kadrze: kroki (3 ziarna × przełączniki), piaskownica, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    for (const params of PARAM_SETS) {
      runSteps(lesson, seed, params, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}/${JSON.stringify(params)}`)).toEqual([]));
    }
  }
  const sb = lesson.sandbox as Demo<unknown>;
  for (const chart of ['slupki', 'naklad', 'okno', 'osie']) {
    for (const extra of [{}, { n: 100 }, { n: 100, whisker: 'se', axisStart: 5.5 }, { axisStart: 5.5, whisker: 'sd', effect: -1.5, n: 100, week: -1, rightLo: -12, rightHi: 24 }, { axisStart: 0, whisker: 'se', effect: 0, n: 2000, week: -8, rightLo: 4, rightHi: 5 }]) {
      const params = { chart, ...extra };
      expect(labelProblems(demoView(sb, params), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
    }
  }
  const trapParams = [[{ effect: -0.7 }, { effect: -0.5 }, { effect: -0.3 }], [{ rightLo: -12, rightHi: 5 }, { rightLo: 4, rightHi: 24 }, {}], [{ top: true }, { top: false }]];
  lesson.traps.forEach((t, i) => trapParams[i].forEach((p) => expect(labelProblems(demoView(t.demo!, p), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(p)}`)).toEqual([])));
  for (const t of lesson.tasks) {
    const d = (t as { demo?: Demo<unknown> }).demo;
    if (d) expect(labelProblems(demoView(d, {}), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
  }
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

it('przebieg domyślny: od ziarna zależą tylko rozsunięcie punktów i szum dzienny', () => {
  const a = runSteps(lesson, DEFAULT, {}, ANSWERS), b = runSteps(lesson, 2, {}, ANSWERS);
  lesson.steps.forEach((s, k) => {
    expect(richToPlain(resolveText(s.what, b.states[k + 1], b.env))).toBe(richToPlain(resolveText(s.what, a.states[k + 1], a.env)));
    expect(JSON.stringify(s.formulas?.(b.states[k + 1], b.env) ?? [])).toBe(JSON.stringify(s.formulas?.(a.states[k + 1], a.env) ?? []));
  });
  expect(a.states[1].jit).not.toEqual(b.states[1].jit);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') texts.push(...t.options.map((o) => o.why));
    if (t.kind === 'znajdz-blad') texts.push(...t.segments.map((x) => x.why), t.correctReasoning);
  }
  for (const t of lesson.traps) texts.push(t.body, t.claim, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
