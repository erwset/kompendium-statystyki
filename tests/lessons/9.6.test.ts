import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { parseNumber } from '../../src/engine/format';
import { gradeTask } from '../../src/engine/tasks';
import type { Demo, LiveFormula, NumericTask, PredictTask, SceneSpec, Task } from '../../src/engine/types';
import lesson, { PREDICT_INTER, type State } from '../../src/lessons/9.6/lesson';
import { MAIN_OPTS, STRONG, WEAK, classPredictions, drawMain, fitModel, predictAt } from '../../src/lessons/9.6/model';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_INTER]: 1.4 };
const SEEDS = [DEFAULT, 2, 12345];
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const defaults = (demo: Pick<Demo<unknown>, 'params'>): Record<string, number | boolean | string> => Object.fromEntries(demo.params.map((p) => [p.id, p.default]));

// ───────────── rachunek inną drogą: osobna prosta w każdej klasie, bez funkcji z model.ts ─────────────

interface Raw { obj: number[]; hw: number[]; ms: number[] }
function group(d: Raw, h: number): { n: number; mx: number; my: number; sxx: number; sxy: number; slope: number; intercept: number } {
  const xs = d.obj.filter((_, i) => d.hw[i] === h), ys = d.ms.filter((_, i) => d.hw[i] === h), n = xs.length;
  let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; } mx /= n; my /= n;
  let sxx = 0, sxy = 0; for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
  return { n, mx, my, sxx, sxy, slope: sxy / sxx, intercept: my - (sxy / sxx) * mx };
}
/** Proste równoległe: wspólne nachylenie z wnętrza grup, przesunięcie mocnego i przesunięcie słabego. */
function parallel(d: Raw): { slope: number; base: number; shift: number } {
  const w = group(d, WEAK), s = group(d, STRONG), slope = (w.sxy + s.sxy) / (w.sxx + s.sxx);
  return { slope, base: s.my - slope * s.mx, shift: w.my - s.my - slope * (w.mx - s.mx) };
}
const seeds20 = Array.from({ length: 20 }, (_, i) => i + 1);

it('przeliczenie inną drogą: współczynniki to różnice osobnych prostych (3 ziarna)', () => {
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const d = states[idx('interakcja') + 1].d, w = group(d, WEAK), s = group(d, STRONG), par = parallel(d);
    const slopeW = formulasAt(idx('interakcja'), states, env)[0].result.value;
    expect(Math.abs(slopeW - w.slope), `ziarno ${seed}: nachylenie słabego`).toBeLessThan(0.02);
    const diff = formulasAt(idx('odpowiedz'), states, env)[1].result.value;
    expect(Math.abs(diff - (w.slope - s.slope)), `ziarno ${seed}: różnica nachyleń`).toBeLessThan(0.02);
    // krok 3: przewidywanie dla sesji 1 (słaby) z prostych równoległych
    const o = d.obj[0], pred = formulasAt(idx('rownolegle'), states, env)[0].result.value;
    expect(d.hw[0]).toBe(WEAK);
    expect(Math.abs(pred - (par.base + par.shift + par.slope * o)), `ziarno ${seed}: sesja 1`).toBeLessThan(0.06);
    // krok 4: przewidywanie z osobnych prostych (sesja 1 słaba, sesja 2 mocna)
    const [f1, f2] = [formulasAt(idx('interakcja'), states, env)[1].result.value, w.intercept + w.slope * o];
    expect(Math.abs(f1 - f2), `ziarno ${seed}: sesja 1 z interakcją`).toBeLessThan(0.1);
  }
});

it('model z interakcją = osobne proste; wyśrodkowanie przesuwa tylko współczynnik kategorii (ziarna 1–20)', () => {
  for (const seed of seeds20) {
    const d = drawMain(makeEnv(seed, {})), w = group(d, WEAK), s = group(d, STRONG);
    const m = fitModel(d, MAIN_OPTS), c = fitModel(d, { ...MAIN_OPTS, centered: true }), p = fitModel(d, { ...MAIN_OPTS, inter: false }), par = parallel(d);
    expect(m.bx).toBeCloseTo(s.slope, 8);
    expect(m.xd[WEAK]).toBeCloseTo(w.slope - s.slope, 8);
    expect(m.d[WEAK]).toBeCloseTo(w.intercept - s.intercept, 8);
    expect(m.b0).toBeCloseTo(s.intercept, 8);
    expect(c.d[WEAK]).toBeCloseTo(m.d[WEAK] + 5 * m.xd[WEAK], 8);
    expect(c.xd[WEAK]).toBeCloseTo(m.xd[WEAK], 8);
    expect(p.bx).toBeCloseTo(par.slope, 8);
    expect(p.d[WEAK]).toBeCloseTo(par.shift, 8);
    // zmiana odniesienia i zera osi nie zmienia przewidywań
    for (const o of [{ ...MAIN_OPTS, ref: WEAK }, { ...MAIN_OPTS, centered: true }, { ...MAIN_OPTS, ref: WEAK, centered: true }]) {
      const alt = fitModel(d, o);
      for (const h of [WEAK, STRONG]) for (const x of [0, 2, 5, 8]) expect(predictAt(alt, h, x)).toBeCloseTo(predictAt(m, h, x), 7);
    }
  }
});

it('przebieg domyślny: liczby ziarna domyślnego bliskie opisowi lekcji', () => {
  const d = drawMain(makeEnv(DEFAULT, {})), w = group(d, WEAK), s = group(d, STRONG), par = parallel(d);
  expect(d.obj.length).toBe(240);
  expect(w.slope - s.slope).toBeGreaterThan(1.3); expect(w.slope - s.slope).toBeLessThan(1.5);
  expect(s.slope).toBeGreaterThan(0.5); expect(s.slope).toBeLessThan(0.7);
  expect(w.slope).toBeGreaterThan(1.9); expect(w.slope).toBeLessThan(2.2);
  expect(par.slope).toBeGreaterThan(1.2); expect(par.slope).toBeLessThan(1.4);
  expect(par.shift).toBeGreaterThan(8.8); expect(par.shift).toBeLessThan(9.3);
  const at800 = par.base + par.shift + par.slope * 8;
  expect(at800).toBeGreaterThan(28.5); expect(at800).toBeLessThan(29.3);
  const centered = fitModel(d, { ...MAIN_OPTS, centered: true }).d[WEAK];
  expect(centered).toBeGreaterThan(8.9); expect(centered).toBeLessThan(9.4);
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, także z zerem od 500)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of seeds20) {
    for (const params of [{}, { od500: true }] as Array<Record<string, boolean>>) {
      const { states, env } = runSteps(lesson, seed, params, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
        found += expectArithmetic(richToPlain(resolveText(step.why, states[k + 1], env)), `ziarno ${seed}, ${step.id}, po co`);
      });
      expect(found).toBeGreaterThan(8);
    }
  }
});

it('krok 5: współczynnik „słaby” w tabeli = wynik wzoru przy zerze osi; zero od 500 zmienia tylko ten współczynnik', () => {
  for (const seed of seeds20) {
    for (const od500 of [false, true]) {
      const { states, env, views } = runSteps(lesson, seed, { od500 }, ANSWERS);
      const k = idx('zero'), f = formulasAt(k, states, env), table = views[k + 1].overlays!.find((o) => o.id === 'wspolczynniki')!;
      const cell = table.kind === 'table' ? table.rows.find((r) => r.header === 'słaby')!.cells[0].text : '';
      expect(od500 ? f[0].result.text : f[1].result.text, `ziarno ${seed}, od500=${od500}`).toBe(cell);
      const text = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
      expect(text.includes('obiekty − 5')).toBe(od500);
      const rows = table.kind === 'table' ? table.rows.map((r) => r.header) : [];
      expect(rows).toEqual(['przesunięcie', od500 ? 'obiekty − 5' : 'obiekty', 'słaby', 'obiekty × słaby']);
    }
  }
});

it('predykcja: nazwane pomyłki są „daleko”, odczyt z danych „trafione” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('interakcja')].predict as PredictTask;
  for (const seed of seeds20) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const st = states[idx('interakcja') + 1], w = group(st.d, WEAK), s = group(st.d, STRONG), truth = w.slope - s.slope;
    expect(p.reveal(0, st, env).verdict, `ziarno ${seed}: zero`).toBe('daleko');
    expect(p.reveal(Math.round(w.slope * 10) / 10, st, env).verdict, `ziarno ${seed}: nachylenie słabego`).toBe('daleko');
    expect(p.reveal(Math.round(s.slope * 10) / 10, st, env).verdict, `ziarno ${seed}: nachylenie mocnego`).toBe('daleko');
    expect(p.reveal(Math.round(truth * 10) / 10, st, env).verdict, `ziarno ${seed}: prawda`).toBe('trafione');
    for (const g of [Math.round(truth * 10) / 10 + 0.3, Math.round(truth * 10) / 10 - 0.3]) {   // błąd o ok. 0,3: „blisko”, chyba że to nazwana pomyłka
      const near = [0, w.slope, s.slope].some((v) => Math.abs(g - v) <= 0.15 && Math.abs(g - v) < Math.abs(g - truth));
      expect(p.reveal(g, st, env).verdict, `ziarno ${seed}: odpowiedź ${g}`).toBe(near ? 'daleko' : 'blisko');
    }
    expect(p.reveal(4, st, env).verdict).toBe('daleko');
  }
});

it('teksty o danych są prawdziwe przy każdym ziarnie (ziarna 1–20 i 12345)', () => {
  for (const seed of [...seeds20, 12345]) {
    const d = drawMain(makeEnv(seed, {})), w = group(d, WEAK), s = group(d, STRONG), par = parallel(d), m = fitModel(d, MAIN_OPTS);
    expect(par.shift, 'słaby leży wyżej').toBeGreaterThan(0);
    expect(w.slope, 'słaby kosztuje więcej').toBeGreaterThan(s.slope);
    expect(par.slope, 'wspólne nachylenie między grupami').toBeGreaterThan(s.slope);
    expect(par.slope).toBeLessThan(w.slope);
    expect(m.rows[3].lower, 'przedział interakcji nie obejmuje zera').toBeGreaterThan(0);
    expect(Math.min(...d.ms), 'dane mieszczą się w osi czasu').toBeGreaterThan(8.5);
    expect(Math.max(...d.ms)).toBeLessThan(35.5);
    expect(d.clipped).toBe(0);
  }
});

it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłki odrzucone z wyjaśnieniem', () => {
  const z1 = task('9.6-z1') as NumericTask;
  expect(z1.answer).toBeCloseTo(29, 9);                       // 13 + 0,6 × 7 + 2 + 1,4 × 7
  expect(13 + 0.6 * 7 + 2.0 * 1 + 1.4 * 7 * 1).toBeCloseTo(29, 9);
  expect(2.0 + 1.4 * 5).toBeCloseTo(9, 9);
  expect(gradeTask(z1, '29 ms').correct).toBe(true);
  expect(gradeTask(z1, '29,0').correct).toBe(true);
  const g = gradeTask(z1, '19,2');                            // bez interakcji
  expect(g.correct).toBe(false);
  expect(g.details.join(' ')).toContain('interakcji');
  expect(gradeTask(z1, '17,2').details.join(' ')).toContain('mocnego');
  expect(gradeTask(z1, '27').details.join(' ')).toContain('„słaby”');
  expect(z1.mistakes!.map((m) => Math.round(m.value * 10) / 10).sort()).toEqual([17.2, 19.2, 27]);
  for (const m of z1.mistakes!) expect(m.message).not.toContain('29');
});

it('pułapka 1: przewidywania z kolumny 0/1/2 liczone z wag udziałów klas', () => {
  const shares = [0.25, 0.45, 0.3], means = [25, 20, 16];
  const wls = (codes: number[]): number[] => {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    codes.forEach((c, h) => { sw += shares[h]; sx += shares[h] * c; sy += shares[h] * means[h]; sxx += shares[h] * c * c; sxy += shares[h] * c * means[h]; });
    const b = (sw * sxy - sx * sy) / (sw * sxx - sx * sx), a = (sy - b * sx) / sw;
    return codes.map((c) => a + b * c);
  };
  const pred = classPredictions('wg-sprzetu');
  pred.forEach((v, h) => expect(v).toBeCloseTo(wls([0, 1, 2])[h], 9));
  expect(pred.map((v) => Math.round(v * 10) / 10)).toEqual([24.8, 20.3, 15.8]);
  classPredictions('inna').forEach((v, h) => expect(v).toBeCloseTo(wls([1, 0, 2])[h], 9));
  expect(Math.max(...classPredictions('inna').map((v, h) => Math.abs(v - means[h])))).toBeGreaterThan(1.5);
  expect(classPredictions('dwie')).toEqual(means);
  const body = lesson.traps[0].body;
  expect(body).toContain('24,8 / 20,3 / 15,8');
  expect(body).toContain('25% / 45% / 30%');
});

it('pułapka 2: model równoległy zaniża słabego przy 800 obiektach, interakcja jest blisko prawdy (ziarna 1–20)', () => {
  const demo = lesson.traps[1].demo as Demo<{ d: Raw }>;
  for (const seed of seeds20) {
    const read = (inter: boolean): number => {
      const env = makeEnv(seed, { inter, x: 8 }), s = demo.init(env);
      return demo.readouts!(s, env)[0].value!;
    };
    const d = drawMain(makeEnv(seed, {})), par = parallel(d), w = group(d, WEAK);
    expect(read(false), `ziarno ${seed}`).toBeCloseTo(par.base + par.shift + par.slope * 8, 7);
    expect(read(true)).toBeCloseTo(w.intercept + w.slope * 8, 7);
    expect(31 - read(false)).toBeGreaterThan(1);
    expect(Math.abs(read(true) - 31)).toBeLessThan(1);
  }
  expect(lesson.traps[1].body).toContain('31,0 ms');
});

it('piaskownica: domyślne ustawienia dają dane kroków, trzecia klasa i skrajne suwaki', () => {
  const sb = lesson.sandbox, env = makeEnv(DEFAULT, defaults(sb)), ref = runSteps(lesson, DEFAULT, {}, ANSWERS).states[1].d;
  const s = sb.init(env);
  expect(s.d.ms).toEqual(ref.ms); expect(s.d.obj).toEqual(ref.obj);
  const slopes = sb.readouts!(s, env).filter((r) => r.label.startsWith('nachylenie'));
  expect(slopes.length).toBe(2);
  const env3 = makeEnv(DEFAULT, { ...defaults(sb), sredni: true }), s3 = sb.init(env3);
  expect(new Set(s3.d.hw).size).toBe(3);
  const table = sb.view(s3, env3).overlays![0];
  expect(table.kind === 'table' ? table.rows.length : 0).toBe(6);
  for (const off of ([{ inter: false }, { refWeak: true }, { od500: true }, { n: 20 }, { n: 500 }, { slopeS: 0, slopeW: 3, diff: 15, noise: 3 }, { slopeS: 3, slopeW: 0, diff: 0, noise: 0.3, sredni: true }] as Array<Record<string, number | boolean>>)) {
    const e = makeEnv(DEFAULT, { ...defaults(sb), ...off }), st = sb.init(e);
    expect(labelProblems(sb.view(st, e), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(off))).toEqual([]);
    for (const r of sb.readouts!(st, e)) expect(Number.isFinite(r.value ?? 0), r.label).toBe(true);
  }
});

it('podpisy w kadrze: kroki (3 ziarna, zero od 500), pułapki, sceny zadań', () => {
  for (const seed of SEEDS) for (const od500 of [false, true]) {
    runSteps(lesson, seed, { od500 }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${od500}/${i}`)).toEqual([]));
  }
  for (const t of lesson.traps) {
    for (const v of demoVariants(t.demo!)) for (const seed of SEEDS) {
      const env = makeEnv(seed, { ...defaults(t.demo!), ...v.params }), sc: SceneSpec = t.demo!.view(t.demo!.init(env), env);
      expect(labelProblems(sc, AREA.pulapki.W, AREA.pulapki.H, `${t.id}/${v.label}/${seed}`)).toEqual([]);
    }
  }
  const z1 = task('9.6-z1') as NumericTask, env = makeEnv(DEFAULT, {});
  expect(labelProblems(z1.demo!.view(z1.demo!.init(env), env), AREA.zadania.W, AREA.zadania.H, 'z1')).toEqual([]);
});

it('tagi tabel i wzorów mają odpowiedniki na scenie', () => {
  for (const seed of SEEDS) for (const od500 of [false, true]) {
    const { states, env, views } = runSteps(lesson, seed, { od500 }, ANSWERS);
    lesson.steps.forEach((_, k) => {
      const spec = views[k + 1], scene = new Set<string>();
      for (const a of spec.actors) {
        if (a.kind === 'blocks') a.items.forEach((i) => i.tags?.forEach((t) => scene.add(t)));
        if (a.kind === 'lines') a.series.forEach((i) => i.tags?.forEach((t) => scene.add(t)));
        if (a.kind === 'labels') a.items.forEach((i) => i.tags?.forEach((t) => scene.add(t)));
      }
      for (const o of spec.overlays ?? []) if (o.kind === 'table') for (const r of o.rows) for (const c of r.cells) if (c.tag) expect(scene.has(c.tag), `krok ${k + 1}: tag tabeli ${c.tag}`).toBe(true);
      for (const f of formulasAt(k, states, env)) for (const t of [f.result, ...f.expr.filter((x) => typeof x !== 'string')]) {
        const tag = (t as { tag?: string }).tag;
        if (tag) expect(scene.has(tag), `krok ${k + 1}: tag wzoru ${tag}`).toBe(true);
      }
    });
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
  expect(lesson.steps[idx('interakcja')].animate).toBeDefined();
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});

it('terminy wprowadzane po kolei: nie padają przed krokiem, który je wprowadza', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const text = (k: number): string => `${richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env))} ${richToPlain(resolveText(lesson.steps[k].why, states[k + 1], env))}`;
  const before = (k: number): string => [richToPlain(resolveText(lesson.question, states[0], env)), ...Array.from({ length: k }, (_, i) => text(i))].join(' ');
  expect(text(idx('kategoria'))).toContain('zmienna zero-jedynkowa');
  expect(text(idx('klasy'))).toContain('kategoria odniesienia');
  expect(before(idx('klasy'))).not.toContain('kategoria odniesienia');
  expect(text(idx('interakcja'))).toMatch(/kolumn\S* interakcji/);
  const pre = `${before(idx('interakcja'))} ${(lesson.steps[idx('interakcja')].predict as PredictTask).prompt}`;
  expect(pre).not.toMatch(/kolumn\S* interakcji/);
  expect(pre).not.toMatch(/interakcj/);
});

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const id of ['zmienna zero-jedynkowa', 'kategoria odniesienia', 'kolumna interakcji']) expect(findTerm(id)!.lessons).toContain('9.6');
});

it('współczynniki we wzorach mają znak z tabeli: „+ (−1,5) × 1”, nigdy „− współczynnik” (3 ziarna, zero od 500)', () => {
  for (const seed of SEEDS) for (const od500 of [false, true]) {
    const { states, env } = runSteps(lesson, seed, { od500 }, ANSWERS);
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) {
        f.expr.forEach((t, j) => {
          if (typeof t === 'string' || !t.label.startsWith('współczynnik')) return;
          if (j > 0) expect(f.expr[j - 1], `${seed}/${step.id}: ${t.label}`).toBe('+');
          const shown = parseNumber(t.text.replace(/[()]/g, ''))!;
          expect(Math.sign(shown) === Math.sign(t.value) || shown === 0, `${seed}/${step.id}: ${t.label} ${t.text}`).toBe(true);
          if (t.value < 0) expect(t.text.startsWith('(')).toBe(true);
        });
        expectArithmetic(formulaText(f).replace(/\(([^()]+)\)/g, '$1'), `${seed}/${step.id} bez nawiasów`);
      }
    });
    const cat = formulasAt(idx('kategoria'), states, env), b1 = cat[0].result.value;
    for (const f of cat.slice(1)) expect((f.expr.find((t) => typeof t !== 'string' && t.label === 'współczynnik „nowy build”') as { value: number }).value).toBe(b1);
  }
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = formulasAt(idx('kategoria'), states, env).slice(1).map(formulaText);
  expect(texts[0]).toContain('+ (−1,5) × 1 = 19,0');
  expect(texts[1]).toContain('+ (−1,5) × 0 = 20,5');
  expect(formulasAt(idx('klasy'), states, env).map(formulaText)[0]).toContain('20,0 + 5,0 × 0 + (−4,0) × 1 = 16,0');
});

it('pułapka 2: „przewidywanie − prawda” liczone z pokazanych liczb (jedno miejsce)', () => {
  const demo = lesson.traps[1].demo as Demo<{ d: Raw }>;
  for (const seed of SEEDS) for (const inter of [false, true]) for (const x of [2, 5, 8]) {
    const env = makeEnv(seed, { ...defaults(demo), inter, x }), r = demo.readouts!(demo.init(env), env);
    const num = (i: number): number => parseNumber(r[i].text.replace(' ms', ''))!;
    expect(num(2)).toBeCloseTo(num(0) - num(1), 9);
    expect(r[2].text).toMatch(/^([+−]\d+,\d|0,0) ms$/);
  }
});
