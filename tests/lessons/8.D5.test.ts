/**
 * Lekcja 8.D5 „Dwuczynnikowa i interakcje” (karta na szablonie src/engine/testCard) — testy szczegółowe.
 * Wartości wzorcowe ze scipy (układ 2 × 3 po 8 sesji, średnie 25/20/16 i 22/19/16, odchylenie 1,5; reszty 94,5 = 42 × 2,25):
 * SS build 21,3333, sprzęt 450,6667, interakcja 18,6667; F 9,4815 / 100,1481 / 4,1481; p interakcji 0,0226975;
 * t(0,975; 42) = 2,01808, margines 1,51356. Pułapka 1 (−10% wszędzie): F 0,3615 / 1,1296 / 2,2593 / 4,5185 / 9,0370 dla 8/25/50/100/200 sesji,
 * p przy 100 sesjach 0,011283.
 */
import { describe, expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { frameBounds, SCENE_AREA, type PixelArea } from '../../src/engine/pixels';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import { cardLayoutProblems } from '../../src/engine/testCard';
import type { FindErrorTask, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec, TableOverlay } from '../../src/engine/types';
import lesson, { PREDICT_PARALLEL, STEP_IDS, parallelVerdict, shown } from '../../src/lessons/8.D5/lesson';
import { BASE_MS, PROP_SESSIONS, SHARES_STATION, analyse, drawCells, interactionShuffle, meansOf, logCells } from '../../src/lessons/8.D5/model';
import { CARD_REGION, CARD_UPP } from '../../src/lessons/8.D5/scene';
import { propAnalyses } from '../../src/lessons/8.D5/traps';
import { Rng } from '../../src/stats/rng';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const REF = { ssB: 21.333333333333332, ssH: 450.6666666666667, ssI: 18.666666666666668, ssW: 94.5, FB: 9.481481481481481, FH: 100.14814814814815, FI: 4.148148148148149, pI: 0.022697549759069627, pB: 0.003650899554949762, tCrit: 2.018081702818444, margin: 1.513561277113833 };
const ANSWERS = { [PREDICT_PARALLEL]: 'rownolegle' };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const line = (f: LiveFormula): string => `${f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ')} = ${f.result.text}`;
const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as T;
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Elementy sceny poza prostokątem [region] albo poza kadrem (w jednostkach sceny, tolerancja 3 px). */
function outside(spec: SceneSpec, b: { left: number; right: number; top: number; bottom: number }, tol: number, where: string): string[] {
  const out: string[] = [];
  const chk = (x: number, y: number, what: string): void => {
    if (x < b.left - tol || x > b.right + tol || y < b.bottom - tol || y > b.top + tol) out.push(`${where}: ${what} poza kadrem (${x.toFixed(2)}, ${y.toFixed(2)})`);
  };
  for (const a of spec.actors) {
    if (a.kind === 'blocks') for (const it of a.items) {
      if ((it.opacity ?? 1) < 0.05) continue;
      const s = typeof it.size === 'number' ? [it.size, it.size] : it.size;
      chk(it.pos[0] - s[0] / 2, it.pos[1] - s[1] / 2, `klocek ${a.id}/${it.key}`);
      chk(it.pos[0] + s[0] / 2, it.pos[1] + s[1] / 2, `klocek ${a.id}/${it.key}`);
    }
    else if (a.kind === 'lines') for (const s of a.series) { if ((s.opacity ?? 1) >= 0.05) s.points.forEach((p) => chk(p[0], p[1], `linia ${a.id}/${s.key}`)); }
    else if (a.kind === 'axis') { chk(a.from[0], a.from[1], `oś ${a.id}`); chk(a.to[0], a.to[1], `oś ${a.id}`); }
    else if (a.kind === 'labels') for (const l of a.items) { if ((l.opacity ?? 1) >= 0.05) chk(l.pos[0], l.pos[1], `podpis ${a.id}/${l.key}`); }
  }
  return out;
}
const regionBox = { left: CARD_REGION.x0, right: CARD_REGION.x1, top: CARD_REGION.y1, bottom: CARD_REGION.y0 };
const frameOf = (spec: SceneSpec, area: PixelArea) => frameBounds(spec.camera, area);

describe('8.D5: liczby kroków', () => {
  it('wynik = scipy niezależnie od ziarna; sumy kwadratów przeliczone pętlą z surowych sesji', () => {
    for (const seed of [1, 2, 12345]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const s = states[0];
      expect(s.result.statistic).toBeCloseTo(REF.FI, 9);
      expect(s.result.pValue).toBeCloseTo(REF.pI, 9);
      expect(s.result.df).toBe(2);
      expect(s.result.df2).toBe(42);
      const cells = s.data.cells;
      const cm = cells.map((r) => r.map(mean));
      const gm = mean(cm.flat());
      const rowM = cm.map(mean);
      const colM = [0, 1, 2].map((k) => (cm[0][k] + cm[1][k]) / 2);
      let ssI = 0;
      let ssW = 0;
      cells.forEach((r, b) => r.forEach((c, k) => {
        ssI += 8 * (cm[b][k] - rowM[b] - colM[k] + gm) ** 2;
        for (const v of c) ssW += (v - cm[b][k]) ** 2;
      }));
      const ssB = 24 * rowM.reduce((a, m) => a + (m - gm) ** 2, 0);
      const ssH = 16 * colM.reduce((a, m) => a + (m - gm) ** 2, 0);
      expect(ssB).toBeCloseTo(REF.ssB, 9);
      expect(ssH).toBeCloseTo(REF.ssH, 9);
      expect(ssI).toBeCloseTo(REF.ssI, 9);
      expect(ssW).toBeCloseTo(REF.ssW, 9);
      const a = analyse(cells);
      expect([a.ss.build, a.ss.hw, a.ss.inter, a.ss.within]).toEqual([REF.ssB, REF.ssH, REF.ssI, REF.ssW].map((v) => expect.closeTo(v, 8)));
      expect(a.F.build).toBeCloseTo(REF.FB, 8);
      expect(a.F.hw).toBeCloseTo(REF.FH, 8);
      expect(a.p.build).toBeCloseTo(REF.pB, 8);
      expect(a.tCrit).toBeCloseTo(REF.tCrit, 8);
      expect(a.margin).toBeCloseTo(REF.margin, 8);
      expect(a.main).toBeCloseTo(-4 / 3, 9);
    }
  });

  it('baza buildu 1.4 to 25 / 20 / 16 ms (świat Stacji)', () => {
    expect([...BASE_MS]).toEqual([25, 20, 16]);
  });

  it('liczby tekstów i wzorów ze specyfikacji', () => {
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    const what = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].what, states[idx(id) + 1], env));
    const why = (id: string): string => richToPlain(resolveText(lesson.steps[idx(id)].why, states[idx(id) + 1], env));
    const q = richToPlain(resolveText(lesson.question, states[0], env));
    expect(q).toContain('słaby 25,0, średni 20,0, mocny 16,0');
    expect(q).toContain('słaby 22,0, średni 19,0, mocny 16,0');
    expect(q).toContain('o 1,33 ms.');
    expect(q).not.toContain('1,333');
    expect(q).toContain('o 1,3 ms');
    for (const s of ['22,0 − 25,0 = −3,0', '19,0 − 20,0 = −1,0', '16,0 − 16,0 = 0,0']) expect(what('dane')).toContain(s);
    for (const s of ['−3,0 − 1,0 + 0,0 = −4,0', '−4,0 / 3 = −1,33', '19,000 − 20,333 = −1,33', 'słaby 23,500, średni 19,500, mocny 16,000']) expect(what('efekty-glowne')).toContain(s);
    for (const s of ['25,0 − 20,333 − 23,500 + 19,667 = 0,83', '+0,83 / −0,17 / −0,67 ms', 'build 21,33, sprzęt 450,67', '8 × 2,3333 = 18,67', 'wewnątrz 94,50.', '18,67 / 2 = 9,34,', '94,50 / 42 = 2,25.', '9,34 / 2,25 = 4,15, p = 0,023 przy 2 i 42 stopniach swobody', 'dla buildu 1.4 i sprzętu słabego: 19,667 + 0,667 + 3,833 = 24,17, więc reszta = 25,0 − 24,17 = 0,83)']) expect(what('interakcja')).toContain(s);
    expect(what('swiat')).toContain('rozkładu F o 2 i 42 stopniach swobody');
    expect(what('swiat')).toContain('wartość p = 0,023.');
    expect(what('swiat')).toContain('Nasz wynik 4,15 leży');
    for (const s of ['2,018 × 0,75 = 1,5 ms', '−3,0 − 1,5 = −4,5 oraz −3,0 + 1,5 = −1,5', '−1,0 − 1,5 = −2,5 oraz −1,0 + 1,5 = 0,5', '0,0 − 1,5 = −1,5 oraz 0,0 + 1,5 = 1,5', 'tylko dla sprzętu słabego;']) expect(what('raport')).toContain(s);
    expect(what('odpowiedz')).toContain('F interakcji = 4,15 przy 2 i 42 stopniach swobody, p = 0,023.');
    expect(what('odpowiedz')).toContain('0,25 × (−3,0) + 0,45 × (−1,0) + 0,30 × (0,0) = −1,20 ms');
    expect(what('interakcja')).not.toContain('efekt buildu + efekt sprzętu');
    expect(what('efekty-glowne')).toContain('Efekt główny sprzętu odczytujemy ze średnich klas po obu buildach:');
    const words = lesson.sheet.words.map((w) => `${w.name} = ${w.formula} ${w.note ?? ''}`).join(' | ');
    expect(words).toContain('Inaczej: średnia ogólna + (średnia buildu − średnia ogólna) + (średnia sprzętu − średnia ogólna).');
    expect(words).toContain('średni kwadrat wewnątrz / liczba sesji w komórce + średni kwadrat wewnątrz / liczba sesji w komórce)');
    const f1 = (lesson.steps[idx('dane')].formulas?.(states[idx('dane') + 1], env) ?? []).map((f) => f.expr.map((x) => (typeof x === 'string' ? x : x.label)).join(' '));
    expect(f1[0]).toBe('średnia buildu 1.5, słaby − średnia buildu 1.4, słaby');
    expect(what('odpowiedz')).toContain('słaby sprzęt to 25%');
    expect(what('odpowiedz')).toContain('przedział −2,5 … 0,5');
    expect(why('swiat')).toContain('poniżej granicy 5%');
  });

  it('tabela analizy wariancji i sumy pokazane: składniki dają wynik; F pokazane = F dokładne do 2 miejsc', () => {
    const a = analyse(runSteps(lesson, 1, {}, ANSWERS).states[0].data.cells);
    const s = shown(a);
    expect([s.ss.build, s.ss.hw, s.ss.inter, s.ss.within, s.total]).toEqual([21.33, 450.67, 18.67, 94.5, 585.17]);
    expect([s.F.build, s.F.hw, s.F.inter]).toEqual([9.48, 100.15, 4.15]);
    for (const k of ['build', 'hw', 'inter'] as const) expect(Math.abs(s.F[k] - a.F[k])).toBeLessThan(0.0051);
  });

  it('pokazane składniki dają pokazany wynik (teksty i wzory, ziarna 1–3)', { timeout: LESSON_TEST_TIMEOUT }, () => {
    let found = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const { env, states } = runSteps(lesson, seed, {}, ANSWERS);
      lesson.steps.forEach((step, k) => {
        const s = states[k + 1];
        found += expectArithmetic(richToPlain(resolveText(step.what, s, env)), `ziarno ${seed}, ${step.id}: co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, s, env)), `ziarno ${seed}, ${step.id}: po co`);
        for (const f of step.formulas?.(s, env) ?? []) found += expectArithmetic(line(f), `ziarno ${seed}, ${step.id}: wzór ${f.result.label}`);
      });
    }
    expect(found).toBeGreaterThan(60);
  });

  it('karta wypełnia się krok po kroku; tabela średnich w krokach 1–3, tabela analizy tylko w kroku interakcji', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const card = (v: SceneSpec): TableOverlay => v.overlays!.find((o) => o.id === 'karta-testu') as TableOverlay;
    const filled = views.map((v) => card(v).rows.filter((r) => r.cells[0].text !== '…').length);
    for (let i = 1; i < filled.length; i++) expect(filled[i]).toBeGreaterThanOrEqual(filled[i - 1]);
    expect(filled[filled.length - 1]).toBe(8);
    expect(card(views[idx('interakcja')]).rows[2].cells[0].text).toBe('…');
    expect(card(views[idx('interakcja') + 1]).rows[2].cells[0].text).toBe('F = 4,15');
    views.forEach((v, i) => {
      expect(v.overlays!.some((o) => o.id === 'tabela-anova'), `anova ${i}`).toBe(i === idx('interakcja') + 1);
      expect(v.overlays!.some((o) => o.id === 'tabela-srednich'), `średnie ${i}`).toBe(i >= 1 && i <= idx('interakcja'));
    });
    const t = views[idx('interakcja') + 1].overlays!.find((o) => o.id === 'tabela-anova') as TableOverlay;
    expect(t.rows.map((r) => r.cells[0].text)).toEqual(['21,33', '450,67', '18,67', '94,50', '585,17']);
    expect(t.rows[2].cells.map((c) => c.text)).toEqual(['18,67', '2', '9,34', '4,15', '0,023']);
    expect(t.rows.map((r) => r.cells[2].text)).toEqual(['21,33', '225,34', '9,34', '2,25', '']);
    const m = views[idx('efekty-glowne') + 1].overlays!.find((o) => o.id === 'tabela-srednich') as TableOverlay;
    expect(m.rows.map((r) => r.header)).toEqual(['build 1.4', 'build 1.5', 'efekt buildu', 'średnia sprzętu']);
    expect(m.rows[2].cells.map((c) => c.text)).toEqual(['−3,0', '−1,0', '0,0', '−1,33']);
    expect(m.rows[3].cells.map((c) => c.text)).toEqual(['23,500', '19,500', '16,000', '19,667']);
    expect(views[idx('swiat')].actors.some((a) => a.id === 'null-curve')).toBe(false);
    expect(views[idx('swiat') + 1].actors.some((a) => a.id === 'null-curve')).toBe(true);
  });

  it('widok z boku w krokach profili i interakcji: słupki obu buildów nad klasą stoją w tym samym x; z przodu — klasy się zlewają', () => {
    const { views } = runSteps(lesson, 1, {}, ANSWERS);
    const bars = (v: SceneSpec) => {
      const a = v.actors.find((x) => x.id === 'slupki');
      return a && a.kind === 'blocks' ? a.items : [];
    };
    const side = bars(views[idx('profile') + 1]);
    for (let k = 0; k < 3; k++) expect(side.find((b) => b.key === `b0${k}`)!.pos[0]).toBeCloseTo(side.find((b) => b.key === `b1${k}`)!.pos[0], 6);
    const front = bars(views[idx('raport') + 1]);
    expect(front.find((b) => b.key === 'b00')!.pos[0]).toBeCloseTo(front.find((b) => b.key === 'b02')!.pos[0], 6);
    const skos = bars(views[idx('dane') + 1]);
    expect(Math.abs(skos.find((b) => b.key === 'b00')!.pos[0] - skos.find((b) => b.key === 'b10')!.pos[0])).toBeGreaterThan(0.5);
  });

  it('przełącznik „model bez interakcji” przesuwa profile do równoległej kopii', () => {
    const prof = (bez: boolean) => {
      const { views } = runSteps(lesson, 1, { bez }, ANSWERS);
      const a = views[idx('interakcja') + 1].actors.find((x) => x.id === 'profile')!;
      if (a.kind !== 'lines') throw new Error('profile');
      return a.series.map((s) => s.points.map((p) => p[1]));
    };
    const gaps = (p: number[][]) => [0, 1, 2].map((k) => p[0][k] - p[1][k]);
    const data = gaps(prof(false));
    const model = gaps(prof(true));
    expect(Math.abs(data[0] - data[2])).toBeGreaterThan(0.5); // dane: różne odstępy
    expect(Math.abs(model[0] - model[1])).toBeLessThan(1e-9); // model: ten sam odstęp wszędzie
    expect(Math.abs(model[1] - model[2])).toBeLessThan(1e-9);
  });

  it('symulacja: tasowanie odchyleń od modelu daje p bliskie wzorowi', () => {
    for (const seed of [1, 2]) {
      const { states } = runSteps(lesson, seed, {}, ANSWERS);
      const sim = states[states.length - 1].sim!;
      expect(sim.values.length).toBe(9999);
      expect(sim.observed).toBeCloseTo(REF.FI, 9);
      expect(sim.pValue).toBeGreaterThan(0.012);
      expect(sim.pValue).toBeLessThan(0.04);
    }
  });

  it('tasowanie bez interakcji: F średnio ok. 1 (pula ma wariancję wewnątrz i interakcję, więc trochę ponad 1)', () => {
    const cells = drawCells(new Rng(5), { means: meansOf([0, 0, 0]), n: 8, sd: 1.5, exact: true });
    const draw = interactionShuffle(cells);
    const r = new Rng(9);
    let s = 0;
    for (let i = 0; i < 3000; i++) s += draw(r);
    expect(s / 3000).toBeGreaterThan(0.9);
    expect(s / 3000).toBeLessThan(1.15);
  });

  it('predykcja przed krokiem profili: „równoległe” trafione, pozostałe zawsze „daleko”', () => {
    expect(parallelVerdict('rownolegle')).toBe('trafione');
    for (const id of ['zbiezne', 'przecinajace']) expect(parallelVerdict(id)).toBe('daleko');
    const p = lesson.steps[idx('profile')].predict as PredictTask;
    const { env, states } = runSteps(lesson, 1, {}, ANSWERS);
    expect(p.reveal('rownolegle', states[idx('profile') + 1], env).truthText).toBe('równoległe');
    expect(String(p.reveal('przecinajace', states[idx('profile') + 1], env).comment)).toContain('stały odstęp');
  });
});

describe('8.D5: układ i animacje', () => {
  it('nakładka mieści się w rezerwie i nic nie leży pod nią (kroki i klatki animacji)', () => {
    for (const seed of [1, 2]) expect(cardLayoutProblems(lesson, makeEnv(seed, {})), `ziarno ${seed}`).toEqual([]);
  });

  it('cała scena trójwymiarowa mieści się w lewej kolumnie kadru we wszystkich krokach i klatkach animacji', () => {
    const { states, env, views } = runSteps(lesson, 1, { bez: true }, ANSWERS);
    views.forEach((v, i) => {
      // krok z przełącznikiem „bez” sprawdzamy też z włączonym modelem
      expect(outside({ ...v, actors: v.actors.filter((a) => !a.id.startsWith('null-') && !a.id.startsWith('sim-')) }, regionBox, 3 * CARD_UPP, `widok ${i}`)).toEqual([]);
    });
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      for (const t of [0.25, 0.5, 0.75]) {
        const f = step.animate.frame(states[k], states[k + 1], t, env);
        expect(outside({ ...f, actors: f.actors.filter((a) => !a.id.startsWith('null-') && !a.id.startsWith('sim-')) }, regionBox, 3 * CARD_UPP, `${step.id} t=${t}`)).toEqual([]);
      }
    });
  });

  it('podpisy w kadrze: kroki (także z modelem bez interakcji), piaskownica na skrajach, pułapki, zadania ze sceną', () => {
    for (const seed of [1, 2]) for (const bez of [false, true]) runSteps(lesson, seed, { bez }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${bez}/${i}`)).toEqual([]));
    const sb = lesson.sandbox;
    const base = defaultParams(sb.params);
    const variants: Array<Record<string, number | boolean | string>> = [
      {}, { widok: 'bok' }, { widok: 'przod' }, { widok: 'bok', log: true, n: 200 }, { efSlaby: -5, efSredni: 2, efMocny: -5, sd: 4, n: 200, losowo: true }, { widok: 'przod', efSlaby: 2, efSredni: 2, efMocny: 2, sd: 0.5, n: 4 },
    ];
    for (const over of variants) {
      const env = makeEnv(1, { ...base, ...over });
      const v = sb.view(sb.init(env), env);
      expect(labelProblems(v, AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(over))).toEqual([]);
      expect(outside(v, frameOf(v, SCENE_AREA.piaskownica), 0.05, JSON.stringify(over))).toEqual([]);
    }
    for (const trap of lesson.traps) {
      const d = trap.demo!;
      const def = d.params[0];
      const settings = def.values ? def.values.flatMap((n) => [{ [def.id]: n }, { [def.id]: n, log: true }]) : (def.options ?? []).map((o) => ({ [def.id]: o.value }));
      for (const set of settings) {
        const env = makeEnv(1, { ...defaultParams(d.params), ...set });
        const v = d.view(d.init(env), env);
        expect(labelProblems(v, AREA.pulapki.W, AREA.pulapki.H, `${trap.id} ${JSON.stringify(set)}`)).toEqual([]);
        expect(outside(v, frameOf(v, SCENE_AREA.pulapki), 0.05, `${trap.id} ${JSON.stringify(set)}`)).toEqual([]);
      }
    }
    for (const id of ['8.D5-z3', '8.D5-z4']) {
      const t = task<ManipulationTask>(id);
      for (const set of [{}, ...(id === '8.D5-z3' ? PROP_SESSIONS.map((n) => ({ sesji: n, log: n > 50 })) : [{ efSlaby: -5, efSredni: 2, efMocny: 2 }])]) {
        const env = makeEnv(1, { ...defaultParams(t.demo.params), ...(set as Record<string, number | boolean>) });
        const v = t.demo.view(t.demo.init(env), env);
        expect(labelProblems(v, AREA.zadania.W, AREA.zadania.H, `${id} ${JSON.stringify(set)}`)).toEqual([]);
        expect(outside(v, frameOf(v, SCENE_AREA.zadania), 0.05, `${id} ${JSON.stringify(set)}`)).toEqual([]);
      }
    }
  });

  it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
    const { states, env, views } = runSteps(lesson, 1, {}, ANSWERS);
    lesson.steps.forEach((step, k) => {
      if (!step.animate) return;
      expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
      const t0 = performance.now();
      for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
      expect((performance.now() - t0) / 19).toBeLessThan(8);
    });
    expect(animationContinuityProblems(lesson, 1)).toEqual([]);
    expect(STEP_IDS.length).toBe(lesson.steps.length);
  });
});

describe('8.D5: zadania, pułapki i piaskownica', () => {
  it('zadanie 1: różnica efektów −2,0; pomyłki −2,8, −1,4 i +2,0 odrzucone z komunikatem', () => {
    const t = task<NumericTask>('8.D5-z1');
    expect(t.answer).toBeCloseTo(-2, 9);
    expect(t.answerText).toBe('−2,0');
    expect(t.mistakes!.map((m) => Math.round(m.value * 10) / 10)).toEqual([-2.8, -1.4, 2]);
    for (const ok of ['−2', '-2,0', '−2,0 ms', '-2.0']) expect(gradeTask(t, ok).correct, ok).toBe(true);
    for (const w of ['−2,8', '−1,4', '2', '2,0']) expect(gradeTask(t, w).correct, w).toBe(false);
    expect(t.prompt).toContain('Ile wynosi efekt buildu na słabym sprzęcie **minus** efekt buildu na mocnym sprzęcie (w ms)?');
    expect(t.explanation).toContain('Na słabym sprzęcie build skraca klatkę o 2,0 ms bardziej niż na mocnym.');
    const z2 = task<FindErrorTask>('8.D5-z2');
    expect(z2.segments.map((x) => x.text).join(' ')).toContain('W Tunelu były 3 sesje, w Arenie 90');
  });

  it('zadanie 2: błędne s3 i s4, poprawne s1 i s2', () => {
    const t = task<FindErrorTask>('8.D5-z2');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s3', 's4']);
    expect(t.segments[0].text).toContain('6 stref × 2 buildy, średnio po 30 sesji');
    expect(t.segments[1].text).toContain('Interakcja F = 5,8, p < 0,001; efekt główny buildu −0,9 ms, p = 0,010.');
  });

  it('zadanie 3: dokładnie przy 100 sesjach w ms; na logarytmach F = 0,00 przy każdej liczbie sesji i ziarnie', { timeout: LESSON_TEST_TIMEOUT }, () => {
    const t = task<ManipulationTask>('8.D5-z3');
    const F = [0.3615, 1.1296, 2.2593, 4.5185, 9.037];
    for (const seed of [1, 2, 3]) {
      const ok = PROP_SESSIONS.map((n) => {
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), sesji: n });
        return gradeManipulation(t, t.demo.init(env), env).ok;
      });
      expect(ok, `ziarno ${seed}`).toEqual([false, false, false, true, false]);
      PROP_SESSIONS.forEach((n, i) => {
        const { ms, lg } = propAnalyses(n, seed);
        expect(ms.F.inter, `F w ms, n = ${n}`).toBeCloseTo(F[i], 3);
        expect(lg.F.inter, `F na logarytmach, n = ${n}, ziarno ${seed}`).toBeLessThan(0.005);
        const env = makeEnv(seed, { ...defaultParams(t.demo.params), sesji: n, log: true });
        expect(gradeManipulation(t, t.demo.init(env), env).ok).toBe(false);
      });
    }
    expect(propAnalyses(100).ms.p.inter).toBeCloseTo(0.011282627340420934, 8);
    expect(propAnalyses(8).ms.p.inter).toBeCloseTo(0.698789612273813, 8);
  });

  it('zadanie 4: wszystkie trzy efekty w −1,33 ± 0,1; domyślne ustawienie nie zalicza', () => {
    const t = task<ManipulationTask>('8.D5-z4');
    const ok = (a: number, b: number, c: number): boolean => {
      const env = makeEnv(1, { efSlaby: a, efSredni: b, efMocny: c });
      return gradeManipulation(t, t.demo.init(env), env).ok;
    };
    expect(ok(-3, -1, 0)).toBe(false);
    expect(ok(-1.3, -1.3, -1.3)).toBe(true);
    expect(ok(-1.3, -1.3, -1.4)).toBe(true);
    expect(ok(-1.4, -1.4, -1.4)).toBe(true);
    expect(ok(-1.2, -1.3, -1.3)).toBe(false);
    expect(ok(-1.5, -1.3, -1.3)).toBe(false);
    expect(ok(-4, -1, 1.7)).toBe(false); // średnia −1,33, ale profile nierównoległe
    const env = makeEnv(1, { efSlaby: -1.3, efSredni: -1.3, efMocny: -1.3 });
    expect(t.demo.init(env).F).toBeLessThan(1e-6);
    expect(t.prompt).toContain('−1,33 ms');
  });

  it('pułapka 1: liczby w treści (F 4,52 przy 100 sesjach, 0,36 przy 8; logarytmy 0,00)', () => {
    const tr = lesson.traps[0];
    const body = String(tr.body);
    for (const s of ['−2,5 / −2,0 / −1,6 ms', 'F = 4,52, p = 0,011', 'F wynosi 0,00', 'F = 0,36, p = 0,699', '100 sesjach w komórce', '8 sesjach w komórce', '10%']) expect(body, s).toContain(s);
    const env = makeEnv(1, { n: 100, log: true });
    const d = tr.demo!;
    const r = d.readouts!(d.init(env), env);
    expect(r.map((x) => x.text)).toEqual(['4,52', '0,011', '0,00', '0,999']);
  });

  it('pułapka 2: efekt dla gracza −1,33 / −1,20 / −0,70 ms', () => {
    const tr = lesson.traps[1];
    const d = tr.demo!;
    const text = ['rowne', 'stacja', 'zmiana'].map((sklad) => {
      const env = makeEnv(1, { sklad });
      return d.readouts!(d.init(env), env)[1].text;
    });
    expect(text).toEqual(['−1,33 ms', '−1,20 ms', '−0,70 ms']);
    expect(SHARES_STATION).toEqual([0.25, 0.45, 0.3]);
    expect(String(tr.body)).toContain('równe klasy (po jednej trzeciej): −1,33 ms');
    expect(String(tr.claim)).toContain('−1,33 ms');
  });

  it('piaskownica: ustawienia domyślne dają liczby kroków; zmiana n, rozrzutu i skali działa', () => {
    const sb = lesson.sandbox;
    const readout = (params: Record<string, number | boolean | string>, label: string): string => {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...params });
      return sb.readouts!(sb.init(env), env).find((r) => r.label.startsWith(label))!.text;
    };
    expect(readout({}, 'interakcja czynników: F')).toBe('4,15');
    expect(readout({}, 'interakcja czynników: wartość p')).toBe('0,023');
    expect(readout({}, 'efekt główny buildu')).toBe('−1,33 ms');
    expect(readout({}, 'reszty interakcji')).toBe('+0,83 / −0,17 / −0,67');
    expect(readout({}, 'efekt buildu, sprzęt słaby')).toBe('−3,00 ms (−4,51 … −1,49)');
    expect(readout({ efSlaby: -1, efSredni: -1, efMocny: -1 }, 'interakcja czynników: F')).toBe('0,00');
    expect(Number(readout({ n: 100 }, 'interakcja czynników: F').replace(',', '.'))).toBeGreaterThan(30);
    expect(readout({ log: true, n: 100 }, 'efekt główny buildu')).toMatch(/^−?\d+,\d%$/);
    // tryb losowy zależy od ziarna, dokładny — nie
    const env1 = makeEnv(1, { ...defaultParams(sb.params), losowo: true });
    const env2 = makeEnv(2, { ...defaultParams(sb.params), losowo: true });
    expect(sb.init(env1).an.F.inter).not.toBeCloseTo(sb.init(env2).an.F.inter, 3);
    expect(sb.init(makeEnv(1, defaultParams(sb.params))).an.F.inter).toBeCloseTo(sb.init(makeEnv(2, defaultParams(sb.params))).an.F.inter, 9);
  });

  it('dane: początek komórki nie zależy od liczby sesji; logarytmy dodatnie', () => {
    const a = drawCells(new Rng(3), { means: meansOf([-3, -1, 0]), n: 4, sd: 1, exact: false });
    const b = drawCells(new Rng(3), { means: meansOf([-3, -1, 0]), n: 50, sd: 1, exact: false });
    expect(b[1][2].slice(0, 4)).toEqual(a[1][2]);
    expect(logCells(a).flat(2).every(Number.isFinite)).toBe(true);
  });

  it('odnośniki [[…]] trafiają w słownik', () => {
    const { states, env } = runSteps(lesson, 1, {}, ANSWERS);
    const texts: string[] = [resolveText(lesson.question, states[0], env)];
    lesson.steps.forEach((s, k) => texts.push(resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)));
    for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints.map(String));
    for (const t of lesson.traps) texts.push(t.claim, t.body);
    const z2 = task<FindErrorTask>('8.D5-z2');
    texts.push(...z2.segments.map((s) => s.why));
    for (const text of texts) for (const m of String(text).matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
    expect(gradePredict(lesson.steps[idx('profile')].predict as PredictTask, 'rownolegle', states[idx('profile') + 1], env).verdictKind).toBe('trafione');
  });
});
