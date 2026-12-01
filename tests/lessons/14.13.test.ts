import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradeTask } from '../../src/engine/tasks';
import type { ChoiceTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PARAM_MODEL, PARAM_PLATT, PREDICT_SHAPE, coincidence, type State } from '../../src/lessons/14.13/lesson';
import { anchorAuc, anchorOf, build, buildModel, drawWorld, truthOfScore, type ModelId } from '../../src/lessons/14.13/model';
import { sandbox, sandboxOpts } from '../../src/lessons/14.13/sandbox';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, SEEDS = [DEFAULT, 2, 12345], ANSWERS = { [PREDICT_SHAPE]: 'rozjazd' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const env = (seed: number, params = {}) => makeEnv(seed, params);

describe('liczby z Pythona i ze specyfikacji', () => {
  it('kotwice dużej populacji zgadzają się ze specyfikacją (z tolerancją próby)', () => {
    const cal = anchorOf(1), over = anchorOf(2), under = anchorOf(0.5);
    expect(anchorAuc()).toBeCloseTo(0.71, 1);
    expect(cal.ece).toBeLessThan(0.005);
    expect(over.ece).toBeCloseTo(0.106, 1);
    expect(under.ece).toBeCloseTo(0.086, 1);
    expect(cal.brier).toBeCloseTo(0.195, 2);
    expect(over.brier).toBeCloseTo(0.209, 2);
    expect(under.brier).toBeCloseTo(0.205, 2);
    expect([cal.cost, over.cost, under.cost].map((c) => Math.round(c * 10) / 10)).toEqual([8.8, 9.3, 9.6]);
    expect([cal.flagged, over.flagged, under.flagged].map((c) => Math.round(c * 100))).toEqual([63, 37, 95]);
    // koszyki zbyt pewnego: 0,05 → 0,17 i 0,84 → 0,70
    expect(over.bins[0].x).toBeCloseTo(0.05, 1);
    expect(over.bins[0].y).toBeCloseTo(0.17, 1);
    expect(over.bins[8].x).toBeCloseTo(0.84, 1);
    expect(over.bins[8].y).toBeCloseTo(0.7, 1);
  });
  it('rachunki ręczne: 0,90 → 0,75, 0,70 → 0,60, 0,30 → 0,40, 0,10 → 0,25, próg 0,25 → 0,37, 0,8 → 0,667', () => {
    const t = (p: number): number => truthOfScore(p, 2);
    expect([0.9, 0.7, 0.3, 0.1].map((p) => Math.round(t(p) * 100) / 100)).toEqual([0.75, 0.6, 0.4, 0.25]);
    expect(Math.round(t(0.25) * 100) / 100).toBe(0.37);
    expect(t(0.8)).toBeCloseTo(2 / 3, 3);
    // niezależnie od model.ts: logit(0,9) = ln 9
    expect(1 / (1 + Math.exp(-Math.log(9) / 2))).toBeCloseTo(0.75, 12);
  });
  it('wynik Briera czterech graczy: (0,01 + 0,81 + 0,01 + 0,01) / 4 = 0,21', () => {
    const p = [0.9, 0.9, 0.1, 0.1], y = [1, 0, 0, 0];
    let s = 0; p.forEach((v, i) => { s += (v - y[i]) ** 2; });
    expect(s / 4).toBeCloseTo(0.21, 12);
  });
});

describe('model na próbie', () => {
  it('to samo AUC w trzech modelach i po poprawce; błąd, Brier i koszt w oczekiwanej kolejności (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const e = env(seed), r = (['kal', 'pewny', 'ostrozny', 'platt'] as ModelId[]).map((m) => buildModel(e, m).result);
      for (const x of r) expect(x.auc, `ziarno ${seed}`).toBeCloseTo(r[0].auc, 9);
      expect(r[0].auc).toBeGreaterThan(0.66);
      expect(r[0].auc).toBeLessThan(0.76);
      expect(r[1].ece, `ziarno ${seed}`).toBeGreaterThan(r[0].ece);
      expect(r[2].ece, `ziarno ${seed}`).toBeGreaterThan(r[0].ece);
      expect(r[1].brier, `ziarno ${seed}`).toBeGreaterThan(r[0].brier);
      expect(r[1].cost, `ziarno ${seed}`).toBeGreaterThan(r[0].cost);
      expect(r[2].cost, `ziarno ${seed}`).toBeGreaterThan(r[0].cost);
      expect(r[3].ece, `ziarno ${seed}`).toBeLessThan(r[1].ece / 2);
      expect(r[3].brier, `ziarno ${seed}`).toBeLessThan(r[1].brier);
      const b = buildModel(e, 'platt');
      expect(Math.abs(truthOfScore(0.25, b.slope, b.shift) - 0.25), `ziarno ${seed}: prawda przy progu po poprawce`).toBeLessThan(0.05);
    }
  });
  it('przeliczenie inną drogą: błąd kalibracji, Brier i koszt z surowych graczy (3 ziarna)', () => {
    for (const seed of SEEDS) {
      const e = env(seed), w = drawWorld(e), r = buildModel(e, 'pewny').result;
      const s = Array.from(w.lp, (l) => 1 / (1 + Math.exp(-2 * l)));
      let brier = 0, flagged = 0, missed = 0;
      s.forEach((v, i) => { brier += (v - w.y[i]) ** 2; if (v >= 0.25) flagged++; else missed += w.truth[i]; });
      expect(r.brier).toBeCloseTo(brier / s.length, 9);
      expect(r.flaggedCount).toBe(flagged);
      expect(r.cost).toBeCloseTo((10 * flagged + 40 * Math.round(missed * 10) / 10) / s.length, 9);
      // błąd kalibracji ręcznie: koszyki (0, 0,1], … (granica do niższego)
      const cnt = new Array(10).fill(0), pos = new Array(10).fill(0), sum = new Array(10).fill(0);
      s.forEach((v, i) => { const b = Math.min(9, Math.max(0, Math.ceil(v * 10 - 1e-12) - 1)); cnt[b]++; pos[b] += w.y[i]; sum[b] += v; });
      let ece = 0; cnt.forEach((c, b) => { if (c) ece += (c / s.length) * Math.abs(pos[b] / c - sum[b] / c); });
      expect(r.ece).toBeCloseTo(ece, 9);
    }
  });
  it('poprawka Platta dopasowana na odłożonych graczach: a w okolicy 1/k, b w okolicy 0 (ziarna 1–20)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const fit = buildModel(env(seed), 'platt').fit!;
      expect(Math.abs(fit.a - 0.5), `ziarno ${seed}`).toBeLessThan(0.12);
      expect(Math.abs(fit.b), `ziarno ${seed}`).toBeLessThan(0.25);
    }
  });
  it('ziarno domyślne (przebieg domyślny): 9 niepustych koszyków zbyt pewnego, AUC 0,70–0,72, Platt a 0,45–0,55', () => {
    const e = env(DEFAULT), over = buildModel(e, 'pewny').result;
    expect(over.bins.filter((b) => b.n > 0).length).toBe(9);
    expect(over.auc).toBeGreaterThan(0.7);
    expect(over.auc).toBeLessThan(0.72);
    const fit = buildModel(e, 'platt').fit!;
    expect(fit.a).toBeGreaterThan(0.45);
    expect(fit.a).toBeLessThan(0.55);
    expect(over.ece).toBeGreaterThan(buildModel(e, 'ostrozny').result.ece);
  });
});

describe('kroki', () => {
  it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { states, env: e } = runSteps(lesson, seed, {}, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, e)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], e)), `ziarno ${seed}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(8);
    }
  });
  it('teksty: odchylenia z kotwic i z próby opisane poprawnie (3 ziarna)', () => {
    for (const seed of SEEDS) {
      const { states, env: e } = runSteps(lesson, seed, {}, ANSWERS);
      const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], e));
      expect(what('pewny')).toContain('krzywa S(1,099) = 0,75');
      expect(what('pewny')).toContain('0,70 → 0,60');
      expect(what('brier')).toContain('0,01 + 0,81 + 0,01 + 0,01 = 0,84');
      expect(what('brier')).toContain('0,84 / 4 = 0,21');
      expect(what('decyzja')).toContain('0,37');
      expect(what('decyzja')).toMatch(/Takich graczy jest 37%, a przy modelu skalibrowanym bonus dostaje 6[23]% \(to, że obie liczby to 37, jest przypadkiem tej populacji\)\. Koszt decyzji/);
      expect(what('decyzja')).not.toMatch(/Bonus dostaje więc/);
      expect(what('decyzja')).toContain('W tym losowaniu, dla modelu zbyt pewnego: ');
      expect(what('odpowiedz')).toContain('(AUC w dużej populacji ');
      expect(what('auc')).toContain(`${(buildModel(e, 'kal').result.auc).toFixed(2).replace('.', ',')}`);
      const q = richToPlain(resolveText(lesson.question, states[0], e));
      expect(q).toContain('ok. 85%');
      expect(q).toContain('odeszło tylko ok. 70%');
      expect(q).toContain('aż 17%');
      expect(lesson.title).toBe('Model mówi „70% szans na odejście”. Czy odchodzi 7 na 10 takich graczy?');
    }
  });
  it('krok Platta: przykład 0,90 liczony z pokazanych a i b', () => {
    for (const seed of SEEDS) {
      const { states, env: e } = runSteps(lesson, seed, {}, ANSWERS);
      const text = richToPlain(resolveText(lesson.steps[idx('platt')].what, states[idx('platt') + 1], e));
      expect(expectArithmetic(text, `ziarno ${seed}`)).toBeGreaterThan(0);
      expect(text).toMatch(/Szansa 0,90: [\d,]+ × 2,197 [+−] [\d,]+ = [\d,]+/);
    }
  });
  it('predykcja: kształt — odpowiedź nazwana pomyłka nigdy „trafiona”', () => {
    const p = lesson.steps[idx('pewny')].predict as PredictTask;
    const { states, env: e } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const st = states[idx('pewny') + 1];
    expect(p.reveal('rozjazd', st, e).verdict).toBe('trafione');
    expect(p.reveal('pod', st, e).verdict).toBe('daleko');
    expect(p.reveal('nad', st, e).verdict).toBe('daleko');
  });
  it('przełącznik modelu zmienia wykres, a poprawka wraca do modelu zbyt pewnego', () => {
    const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const at = (k: string, params: Record<string, unknown>) => lesson.view(states[idx(k) + 1], env(DEFAULT, { [PARAM_MODEL]: 'pewny', [PARAM_PLATT]: true, ...params }));
    expect(at('pewny', { [PARAM_MODEL]: 'kal' })).not.toEqual(at('pewny', { [PARAM_MODEL]: 'ostrozny' }));
    expect(at('platt', { [PARAM_PLATT]: false }).actors).toEqual(at('decyzja', {}).actors);
  });
});

describe('zadania', () => {
  it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone', () => {
    const z2 = task('14.13-z2') as NumericTask;
    expect(z2.answer).toBeCloseTo(2 / 3, 10);
    expect(gradeTask(z2, '0,667').correct).toBe(true);
    expect(gradeTask(z2, '0,67').correct).toBe(true);
    expect(gradeTask(z2, '2/3').correct).toBe(true);
    for (const wrong of ['0,4', '0,8', '0,693']) expect(gradeTask(z2, wrong).correct).toBe(false);
    expect(gradeTask(z2, '0,4').details.join(' ')).toContain('połowa samej szansy');
    expect(gradeTask(z2, '0,693').details.join(' ')).toContain('krzywej S');
    // niezależnie: ln 4 = 1,386; połowa 0,693; 1 / (1 + 0,5)
    expect(1 / (1 + Math.exp(-Math.log(4) / 2))).toBeCloseTo(0.6667, 4);
  });
  it('wybór: tabele B i C wynikają z krzywej S, A jest skalibrowana', () => {
    const z1 = task('14.13-z1') as ChoiceTask;
    const text = richToPlain(z1.prompt);
    expect(text).toContain('Model B: 0,10 → 0,25; 0,30 → 0,40; 0,50 → 0,50; 0,70 → 0,60; 0,90 → 0,75.');
    expect(text).toContain('Model C: 0,10 → 0,01; 0,30 → 0,16; 0,50 → 0,50; 0,70 → 0,84; 0,90 → 0,99.');
    expect(gradeTask(z1, ['B']).correct).toBe(true);
    expect(gradeTask(z1, ['A']).correct).toBe(false);
    expect(gradeTask(z1, ['C']).correct).toBe(false);
  });
  it('manipulacja: warunek k w [0,9; 1,1] prawdziwy na całej siatce, a minimum błędu kalibracji leży w tym przedziale (ziarna 1–6)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const z3 = task('14.13-z3') as ManipulationTask;
    const grid: number[] = [];
    for (let k = 0.25; k <= 4.0001; k += 0.05) grid.push(Math.round(k * 100) / 100);
    for (let seed = 1; seed <= 6; seed++) {
      const eces = grid.map((k) => {
        const e = env(seed, { k });
        const r = gradeManipulation(z3, z3.demo.init(e), e);
        expect(r.ok, `k ${k}`).toBe(k >= 0.9 - 1e-9 && k <= 1.1 + 1e-9);
        return build(e, { k, shift: 0, platt: 'none', n: 2000, bins: 10, strategy: 'uniform' }).result.ece;
      });
      const best = grid[eces.indexOf(Math.min(...eces))];
      expect(best, `ziarno ${seed}`).toBeGreaterThanOrEqual(0.9);
      expect(best, `ziarno ${seed}`).toBeLessThanOrEqual(1.1);
    }
  });
  it('znajdź błąd: dokładnie dwa błędne fragmenty', () => {
    const z4 = task('14.13-z4');
    if (z4.kind !== 'znajdz-blad') throw new Error('zły rodzaj');
    expect(z4.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s1', 's2']);
    expect(gradeTask(z4, ['s1', 's2']).correct).toBe(true);
    expect(gradeTask(z4, ['s1']).correct).toBe(false);
  });
});

describe('pułapki i piaskownica', () => {
  it('pułapka 1: AUC stoi, błąd kalibracji i koszt rosną z k (ziarna 1–10)', () => {
    const demo = lesson.traps[0].demo!;
    for (let seed = 1; seed <= 10; seed++) {
      const rs = [1, 1.4, 2, 2.8, 4].map((k) => demo.readouts!(demo.init(env(seed, { k })), env(seed, { k })));
      const val = (i: number, label: string): number => rs[i].find((r) => r.label.startsWith(label))!.value!;
      for (let i = 1; i < rs.length; i++) {
        expect(val(i, 'AUC'), `ziarno ${seed}`).toBeCloseTo(val(0, 'AUC'), 9);
        expect(val(i, 'średni'), `ziarno ${seed}`).toBeGreaterThan(val(i - 1, 'średni'));
        expect(val(i, 'koszt'), `ziarno ${seed}`).toBeGreaterThan(val(i - 1, 'koszt'));
      }
    }
  });
  it('pułapka 2: przy 200 graczach wąsy najwyższego koszyka są szersze niż przy 20 000 (ziarna 1–10)', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const width = (n: number): number => {
        const bins = build(env(seed), { k: 1, shift: 0, platt: 'none', n, bins: 10, strategy: 'uniform' }).result.bins.filter((b) => b.n > 0);
        const top = bins[bins.length - 1];
        return top.hi - top.lo;
      };
      expect(width(200), `ziarno ${seed}`).toBeGreaterThan(width(20_000));
    }
  });
  it('piaskownica: k = 1 daje błąd kalibracji mniejszy niż k = 4; Platt na odłożonych gubi błąd, a wynik jest skończony na skrajach', () => {
    const run = (p: Record<string, unknown>) => { const e = env(DEFAULT, { ...Object.fromEntries(sandbox.params.map((d) => [d.id, d.default])), ...p }); return sandbox.init(e).built.result; };
    expect(run({ k: 1 }).ece).toBeLessThan(run({ k: 4 }).ece);
    expect(run({ k: 4, poprawka: true }).ece).toBeLessThan(run({ k: 4 }).ece / 2);
    for (const p of [{ n: 200, koszyki: 20, rodzaj: 'quantile' }, { n: 200, koszyki: 5 }, { k: 0.25, przesuniecie: 1 }, { k: 4, przesuniecie: -1, poprawka: true }]) {
      const r = run(p);
      for (const v of [r.auc, r.ece, r.brier, r.cost]) expect(Number.isFinite(v)).toBe(true);
    }
    expect(sandboxOpts({ k: 2, przesuniecie: 0, n: 2000, koszyki: 10, rodzaj: 'uniform', poprawka: true, dane: 'same' }).platt).toBe('same');
  });
  it('piaskownica: czasy przeliczenia (najwięksi gracze z poprawką)', () => {
    const e = env(5, { ...Object.fromEntries(sandbox.params.map((d) => [d.id, d.default])), n: 20_000, poprawka: true, k: 2.5, przesuniecie: 0.3 });
    const t0 = performance.now();
    const d = sandbox.init(e);
    expect(performance.now() - t0).toBeLessThan(900);
    const t1 = performance.now();
    sandbox.view(d, e);
    expect(performance.now() - t1).toBeLessThan(30);
  });
});

describe('sceny', () => {
  it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki i zadanie z demo', () => {
    for (const seed of SEEDS) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
    const defaults = Object.fromEntries(sandbox.params.map((d) => [d.id, d.default]));
    for (const p of [{}, { n: 200 }, { n: 20_000, koszyki: 20 }, { k: 0.25 }, { k: 4, przesuniecie: 1, poprawka: true }, { rodzaj: 'quantile', koszyki: 5 }]) {
      const e = env(DEFAULT, { ...defaults, ...p });
      expect(labelProblems(sandbox.view(sandbox.init(e), e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(p))).toEqual([]);
    }
    for (const t of lesson.traps) {
      const demo = t.demo!, base = Object.fromEntries(demo.params.map((d) => [d.id, d.default]));
      for (const def of demo.params) {
        const vals = def.kind === 'slider' ? (def.values ?? [def.min, def.max]) : (def.options ?? []).map((o) => o.value);
        for (const v of vals) { const e = env(DEFAULT, { ...base, [def.id]: v }); expect(labelProblems(demo.view(demo.init(e), e), AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${def.id}=${String(v)}`)).toEqual([]); }
      }
    }
    const z3 = task('14.13-z3') as ManipulationTask;
    for (const k of [0.25, 1, 2, 4]) { const e = env(DEFAULT, { k }); expect(labelProblems(z3.demo.view(z3.demo.init(e), e), AREA.zadania.W, AREA.zadania.H, `z3/${k}`)).toEqual([]); }
  });
  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env: e, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, e)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, e)).toEqual(views[k + 1]);
      const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, e);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
  });
});

describe('słownik', () => {
  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env: e } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const texts = [resolveText(lesson.question, states[0], e), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], e), resolveText(s.why, states[k + 1], e)])];
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
    for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
    const z1 = task('14.13-z1');
    if (z1.kind === 'wybor') for (const o of z1.options) texts.push(o.why);
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  });
  it('nowe terminy: dopiero od kroku, który je wprowadza', () => {
    const { states, env: e } = runSteps(lesson, DEFAULT, {}, ANSWERS);
    const intro: Record<string, string> = { 'wynik Briera': 'brier', 'skalowanie Platta': 'platt', 'model zbyt pewny': 'pewny', 'średni błąd kalibracji': 'pewny' };
    const q = richToPlain(resolveText(lesson.question, states[0], e)).toLowerCase();
    for (const term of Object.keys(intro)) expect(q.includes(term.toLowerCase()), `pytanie: ${term}`).toBe(false);
    lesson.steps.forEach((s, k) => {
      const text = (richToPlain(resolveText(s.what, states[k + 1], e)) + ' ' + richToPlain(resolveText(s.why, states[k + 1], e))).toLowerCase();
      for (const [term, first] of Object.entries(intro)) if (k < idx(first)) expect(text.includes(term.toLowerCase()), `krok ${s.id}: ${term}`).toBe(false);
    });
  });
});

it('poprawki recenzji: dopisek o zbieżności tylko przy równych cyfrach, odmiana w pułapce 2', () => {
  expect(coincidence(0.372, 0.37)).toBe(' (to, że obie liczby to 37, jest przypadkiem tej populacji)');
  expect(coincidence(0.42, 0.37)).toBe('');
  const t = lesson.traps.map((x) => x.body).join(' ');
  expect(t).not.toMatch(/jest 4 graczy/);
  expect(t).toContain('w koszyku są 4 gracze i wszyscy odeszli');
  const pr = lesson.steps.map((x) => x.predict?.prompt ?? '').join(' ');
  expect(pr).toContain('małe szanse podaje jeszcze mniejsze, niż są naprawdę, a duże jeszcze większe');
});
