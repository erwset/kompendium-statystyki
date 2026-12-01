import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { Env, LiveFormula, ManipulationTask, NumericTask, OrderTask, Params, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_ORDER, PREDICT_ZERO, type State } from '../../src/lessons/14.14/lesson';
import { DEFAULT_OPTS, GRID, studyOf, type Opts, type Study } from '../../src/lessons/14.14/model';
import { truthMatch } from '../../src/lessons/14.14/sandbox';
import { fourFeature } from '../../src/lessons/14.14/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_ZERO]: 'lasso', [PREDICT_ORDER]: 'arena-tele' };
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: Env): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const env0 = (seed: number, params: Params = {}): Env => makeEnv(seed, params);
const id = (s: Study, name: string): number => s.data.ids.indexOf(name);
/** Numer kary, przy której cecha wchodzi (pierwszy niezerowy współczynnik na ścieżce). */
const enters = (s: Study, name: string): number => s.lasso.findIndex((p) => Math.abs(p.pen[id(s, name)]) > 1e-9);

/** Wystandaryzowane kolumny liczone od zera (odchylenie przez n) i przesunięcie dopasowane tak, żeby średnia szans = odsetek odchodzących. */
function gradients(s: Study, pen: ArrayLike<number>, lambda: number, ridge: boolean): { g: number[]; viol: number[] } {
  const d = s.data, z = d.cols.map((c) => { const m = c.reduce((a, b) => a + b, 0) / d.n, sd = Math.sqrt(c.reduce((a, b) => a + (b - m) ** 2, 0) / d.n); return Array.from(c, (v) => (v - m) / sd); });
  const rate = d.y.reduce((a, b) => a + b, 0) / d.n;
  const prob = (b0: number): number[] => Array.from({ length: d.n }, (_, i) => 1 / (1 + Math.exp(-(b0 + z.reduce((a, col, j) => a + col[i] * pen[j], 0)))));
  let lo = -10, hi = 10;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (prob(mid).reduce((a, b) => a + b, 0) / d.n < rate) lo = mid; else hi = mid; }
  const p = prob((lo + hi) / 2);
  const g = z.map((col) => col.reduce((a, v, i) => a + v * (p[i] - d.y[i]), 0) / d.n);
  const viol = g.map((gj, j) => (ridge ? Math.abs(gj + lambda * pen[j]) : Math.abs(pen[j]) > 1e-9 ? Math.abs(gj + lambda * Math.sign(pen[j])) : Math.max(0, Math.abs(gj) - lambda)));
  return { g, viol };
}

it('rachunek ręczny z kroku 3 i zadań 2–3 (wzory, nie biblioteka)', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const v = formulasAt(idx('rachunek'), states, env).map((f) => f.result.value);
  expect(v[0]).toBeCloseTo(-(0.6 - 0.1), 12);
  expect(v[1]).toBeCloseTo(0.08 - 0.1, 12);
  expect(v[2]).toBeCloseTo(-0.6 / 1.1, 12);
  expect(v[3]).toBeCloseTo(0.08 / 1.1, 12);
  const z2 = task('14.14-z2') as NumericTask, z3 = task('14.14-z3') as NumericTask;
  expect(z2.answer).toBeCloseTo(0.2, 12);       // 0,35 − 0,15
  expect(z3.answer).toBeCloseTo(0.35 / 1.15, 12); // 0,3043
  expect(gradeTask(z2, '0,2').correct).toBe(true);
  expect(gradeTask(z2, '0,304').correct).toBe(false);
  expect(gradeTask(z2, '0').correct).toBe(false);
  expect(gradeTask(z3, '0,304').correct).toBe(true);
  expect(gradeTask(z3, '0,30').correct).toBe(true);   // wynik zaokrąglony po ludzku
  expect(gradeTask(z3, '0,2').correct).toBe(false);
});

it('warunki optymalności (KKT): ścieżki lasso i grzbietowa spełniają je niezależnie od biblioteki (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const s = studyOf(env0(seed));
    for (const k of [0, 5, 10, 20, 29]) {
      const lasso = gradients(s, s.lasso[k].pen, s.lambdas[k], false), ridge = gradients(s, s.ridge()[k].pen, s.lambdas[k], true);
      expect(Math.max(...lasso.viol), `lasso, ziarno ${seed}, numer kary ${k}`).toBeLessThan(2e-4);
      expect(Math.max(...ridge.viol), `grzbietowa, ziarno ${seed}, numer kary ${k}`).toBeLessThan(2e-4);
    }
    expect(s.lasso[0].nonzero, 'przy λmax wszystko zerem').toBe(0);
    expect(s.lasso[GRID - 1].nonzero).toBeGreaterThan(3);
    expect(s.ridge().every((p) => p.nonzero === s.data.ids.length), 'grzbietowa niczego nie zeruje').toBe(true);
  }
});

it('λmax i pierwsza cecha: niezależny rachunek (ziarna 1–8)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const s = studyOf(env0(seed)), d = s.data, rate = d.y.reduce((a, b) => a + b, 0) / d.n;
    const score = d.cols.map((c) => { const m = c.reduce((a, b) => a + b, 0) / d.n, sd = Math.sqrt(c.reduce((a, b) => a + (b - m) ** 2, 0) / d.n); return Math.abs(c.reduce((a, v, i) => a + ((v - m) / sd) * (d.y[i] - rate), 0) / d.n); });
    expect(s.lmax).toBeCloseTo(Math.max(...score), 10);
    expect(s.order[0], `ziarno ${seed}`).toBe(score.indexOf(Math.max(...score)));
    expect(s.entry[s.order[0]]).toBe(s.lmax);
    expect(d.ids[s.order[0]]).toBe('sesja');          // „pierwsza w rankingu” to długość sesji: tekst kroku 4 nie nazywa jej na sztywno, ale tak jest
    expect(s.free.disp.every((b) => Math.abs(b) > 0), 'model bez kary: wszystkie współczynniki niezerowe').toBe(true);
    expect(d.corr).toBeGreaterThan(0.94);
    expect(d.corr).toBeLessThan(0.98);
    expect(d.payers / d.n).toBeGreaterThan(0.035);
    expect(d.payers / d.n).toBeLessThan(0.08);
  }
});

it('przebieg domyślny (ziarno domyślne): kolejność, model z reguły i klucze zadań', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const s = studyOf(env0(DEFAULT)), cv = s.cv('lasso'), kOf = (name: string): number => s.entry[id(s, name)];
  // arena < hol < płacący < sesja, każde o co najmniej 10% od sąsiada; teleporty wypadają po arenie
  expect(kOf('hol') / kOf('arena')).toBeGreaterThan(1.1);
  expect(kOf('platacy') / kOf('hol')).toBeGreaterThan(1.1);
  expect(kOf('sesja') / kOf('platacy')).toBeGreaterThan(1.1);
  expect(kOf('teleporty') / kOf('arena')).toBeGreaterThan(1.1);
  expect(enters(s, 'arena')).toBeGreaterThan(enters(s, 'hol') - 1);   // niezależnie od λ z oszacowania: numery siatki
  expect(enters(s, 'mecze')).toBeLessThan(enters(s, 'arena'));        // z pary zostaje „mecze”
  const z1 = task('14.14-z1') as OrderTask;
  expect(z1.items.map((i) => i.id)).toEqual(['arena', 'hol', 'platacy', 'sesja']);
  // model z reguły jednego błędu standardowego: dokładnie cztery cechy z opowieści kroku 7
  const kept = s.data.ids.filter((_, j) => Math.abs(s.lasso[cv.oneSe].pen[j]) > 1e-9);
  expect(kept.sort()).toEqual(['mecze', 'platacy', 'sesja', 'slaby']);
  const four = fourFeature(s), z4 = task('14.14-z4') as ManipulationTask;
  expect(four.idx.length).toBeGreaterThan(3);
  expect(four.bestIdx).toContain((z4.samples.correct as { kara: number }).kara);
  expect(four.best - cv.rows[cv.best].mean).toBeGreaterThanOrEqual(0);
  expect(four.best - cv.rows[cv.best].mean).toBeLessThan(cv.rows[cv.best].se);
  expect(cv.rows[0].mean).toBeGreaterThan(cv.rows[cv.best].mean + 0.04);   // bez cech wyraźnie gorzej niż minimum
  expect(cv.best).toBeLessThan(GRID - 1);
});

it('walidacja: reguła jednego błędu liczona od nowa z wierszy (ziarna 1–8)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const s = studyOf(env0(seed)), cv = s.cv('lasso'), rows = cv.rows;
    expect(rows).toHaveLength(GRID);
    let best = 0;
    rows.forEach((r, i) => { if (r.mean < rows[best].mean) best = i; });
    const bound = rows[best].mean + rows[best].se;
    const first = rows.findIndex((r) => r.mean <= bound);
    expect(cv.best).toBe(best);
    expect(cv.oneSe).toBe(first);
    expect(first).toBeLessThanOrEqual(best);
    expect(rows.every((r) => r.se > 0 && Number.isFinite(r.mean))).toBe(true);
    expect(rows[0].mean).toBeGreaterThan(rows[best].mean);
  }
});

it('typowa pomyłka nigdy nie jest „blisko” (ziarna 1–20); sesja zawsze wypada ostatnia', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const p = lesson.steps[idx('kolejnosc')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const env = env0(seed), s = studyOf(env);
    expect(s.entry[id(s, 'sesja')]).toBeGreaterThan(Math.max(s.entry[id(s, 'platacy')], s.entry[id(s, 'arena')], s.entry[id(s, 'teleporty')]));
    for (const named of ['platacy-ostatni', 'odwrotnie']) expect(p.reveal(named, undefined, env).verdict, `ziarno ${seed}, ${named}`).toBe('daleko');
    // opcje z długością sesji na końcu: typ rozumowania zgodny z rachunkiem → „trafione” przy każdym ziarnie
    for (const o of ['tele-arena', 'arena-tele']) {
      const r = p.reveal(o, undefined, env);
      expect(r.verdict, `ziarno ${seed}, ${o}`).toBe('trafione');
      expect(r.comment, `ziarno ${seed}, ${o}`).not.toMatch(/ostatnia, a nie pierwsza/);
      const arenaLate = s.entry[id(s, 'arena')] > s.entry[id(s, 'platacy')];
      if (arenaLate && s.entry[id(s, 'arena')] > s.entry[id(s, 'mecze')]) expect(r.comment).toContain('zostawiło dłużej minuty w Arenie, a wyrzuciło mecze');
    }
    expect(p.reveal('odwrotnie', undefined, env).comment).toContain('długość sesji jest ostatnia, a nie pierwsza');
    expect(p.reveal('platacy-ostatni', undefined, env).comment).toContain('−1 × 0,23 = −0,23');
  }
  const env = env0(DEFAULT);
  expect(p.reveal('arena-tele', undefined, env).comment).toBe('Tak: najpierw wypada to, co nic nie dodaje, a rzadka cecha 0/1 odpada przed długością sesji.');
  expect(p.reveal('tele-arena', undefined, env).comment).toContain('teleporty i minuty w Arenie wypadły w odwrotnej kolejności');
  expect(p.hints[2]).toContain('Która kopia jest słabsza, zależy od próby');
});

it('poprawki recenzji: teksty kroków 2–7, pułapka 1, zadanie 1, ściąga', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const at = (sid: string): string => richToPlain(resolveText(lesson.steps[idx(sid)].what, states[idx(sid) + 1], env));
    expect(at('koszt')).toContain('wzory poniżej liczą koszt dwóch modeli dopasowanych przy tej karze, lasso i grzbietowego');
    expect(resolveText(lesson.steps[idx('koszt')].why, states[idx('koszt') + 1], env)).toContain('grzbietowa do jego kwadratu');
    expect(at('rachunek')).toContain('połowę średniego kwadratu reszt');
    expect(at('sciezka')).toContain('(λmax to największa po cechach wartość |średnia z (cecha wystandaryzowana × (wynik − odsetek odchodzących))|)');
    const w = at('walidacja');
    if (!w.includes('Tutaj reguła wskazuje')) expect(w).toContain('Model z reguły jednego błędu standardowego (λ = ');
    expect(at('kolejnosc')).toMatch(/Kolumna 0\/1 ma wtedy odchylenie tylko 0,2\d, więc wpływ liczony na jedno odchylenie wynosi około −1 × 0,2\d = −0,2\d/);
    expect(at('kolejnosc')).not.toContain('po standaryzacji ta cecha 0/1 ma odchylenie');
    expect(at('odpowiedz')).not.toMatch(/w modelu zostaje [2-4] \(para/);
  }
  const body = lesson.traps[0].body;
  expect(body).toContain('kolumna 0/1 ma małe odchylenie (około 0,23)');
  expect(body).toContain('aż o 1, bardziej niż słaby sprzęt go podnosi (+0,7)');
  expect(body).not.toContain('największy ze wszystkich');
  const z1 = task('14.14-z1') as OrderTask, s = studyOf(env0(DEFAULT));
  expect(z1.prompt).toContain('W tej próbie lasso z pary minuty i mecze w Arenie trzyma dłużej mecze w Arenie.');
  expect(s.entry[id(s, 'mecze')]).toBeGreaterThan(s.entry[id(s, 'arena')]);   // zdanie z treści zgodne z ziarnem domyślnym
  const sql = lesson.sheet.sql.map((q) => `${q.code} ${q.note ?? ''}`).join(' ');
  expect(sql).not.toMatch(/platacy|gracze_cechy/);
  expect(sql).toContain('projekt.stacja.cechy_graczy');
});

it('zadanie 4: warunek prawdziwy tylko tam, gdzie trzeba (cała siatka)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const z4 = task('14.14-z4') as ManipulationTask, s = studyOf(env0(DEFAULT)), rows = s.cv('lasso').rows;
  const four = s.lasso.map((p, k) => (p.nonzero === 4 ? k : -1)).filter((k) => k >= 0);
  const best = Math.min(...four.map((k) => rows[k].mean));
  for (let k = 0; k < GRID; k++) {
    const env = env0(DEFAULT, { kara: k });
    const r = z4.check(z4.demo.init(env), env);
    expect(r.ok, `numer kary ${k}`).toBe(four.includes(k) && rows[k].mean === best);
    expect(richToPlain(r.status)).not.toMatch(/NaN|undefined/);
  }
});

it('pułapka 1: przy większym udziale płacących wchodzą do modelu wcześniej (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const small = studyOf(env0(seed)), big = studyOf(env0(seed), { ...DEFAULT_OPTS, payer: 0.3 });
    expect(big.entry[id(big, 'platacy')], `ziarno ${seed}`).toBeGreaterThan(small.entry[id(small, 'platacy')] * 1.15);
    expect(big.order.indexOf(id(big, 'platacy'))).toBeLessThanOrEqual(small.order.indexOf(id(small, 'platacy')));
    expect(big.data.payers / big.data.n).toBeGreaterThan(0.25);
  }
});

it('pułapka 2: bez standaryzacji kolejność się przestawia (3 ziarna, minuty i sekundy)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const orderOf = (s: Study): string => s.order.map((j) => s.data.ids[j]).join();
  for (const seed of [DEFAULT, 2, 12345]) {
    const base = orderOf(studyOf(env0(seed)));
    for (const o of [{ ...DEFAULT_OPTS, standardize: false }, { ...DEFAULT_OPTS, standardize: false, seconds: true }] as Opts[]) {
      expect(orderOf(studyOf(env0(seed), o)), `ziarno ${seed}, ${JSON.stringify(o)}`).not.toBe(base);
    }
  }
});

it('piaskownica: odczyty zgodności z prawdą są spójne na skrajach', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const [p, label] of [[{ gracze: 200 }, 'mało graczy'], [{ szum: 20 }, 'dużo szumu'], [{ szum: 0 }, 'bez szumu'], [{ rho: 0 }, 'bez bliźniaka']] as Array<[Params, string]>) {
    const o = { ...DEFAULT_OPTS, players: Number(p.gracze ?? DEFAULT_OPTS.players), noise: Number(p.szum ?? DEFAULT_OPTS.noise), rho: Number(p.rho ?? DEFAULT_OPTS.rho) };
    const s = studyOf(env0(DEFAULT), o);
    for (const k of [0, 10, GRID - 1]) {
      const m = truthMatch(s, 'lasso', k);
      expect(m.noiseKept, label).toBeLessThanOrEqual(m.noiseAll);
      expect(m.realKept, label).toBeLessThanOrEqual(m.realAll);
    }
    expect(truthMatch(s, 'lasso', 0).noiseKept).toBe(0);
    expect(truthMatch(s, 'lasso', 0).realKept).toBe(0);
  }
});

it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, scena zadania', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  const sb = lesson.sandbox;
  for (const extra of [{ gracze: 200 }, { szum: 20 }, { szum: 0 }, { platacy: 50 }, { rho: 0 }, { kara: 0 }, { kara: GRID - 1 }, { metoda: 'grzbietowa' }, { standaryzacja: false }, { prawda: true }] as Params[]) {
    const env = env0(DEFAULT, { kara: 10, metoda: 'lasso', standaryzacja: true, gracze: 2000, rho: 0.96, platacy: 5.5, szum: 1, podzial: 'wiersze', prawda: false, ...extra });
    expect(labelProblems(sb.view(sb.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(extra))).toEqual([]);
  }
  for (const t of lesson.traps) for (const p of t.demo!.params) for (const v of p.kind === 'toggle' ? [false, true] : [p.min, p.max]) {
    const env = env0(DEFAULT, { ...Object.fromEntries(t.demo!.params.map((q) => [q.id, q.default])), [p.id]: v as number | boolean });
    expect(labelProblems(t.demo!.view(t.demo!.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${p.id}=${String(v)}`)).toEqual([]);
  }
  const z4 = task('14.14-z4') as ManipulationTask;
  for (const k of [0, 15, GRID - 1]) { const env = env0(DEFAULT, { kara: k }); expect(labelProblems(z4.demo.view(z4.demo.init(env), env), AREA.zadania.W, AREA.zadania.H, `z4 ${k}`)).toEqual([]); }
});

it('przeliczenie z pokazanych liczb: koszt i granica jednego błędu (ziarna 1–8)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(6);
    const s = studyOf(env), cv = s.cv('lasso');
    const f = formulasAt(idx('walidacja'), states, env);
    expect(f[0].result.value).toBeCloseTo(Math.round(cv.rows[cv.best].mean * 1e4) / 1e4 + Math.round(cv.rows[cv.best].se * 1e4) / 1e4, 9);
    const cost = formulasAt(idx('koszt'), states, env)[0], row = s.lasso[10];
    expect(cost.result.value).toBeCloseTo(row.loss + s.lambdas[10] * row.penalty, 3);
  }
});

it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', { timeout: LESSON_TEST_TIMEOUT }, () => {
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

it('odnośniki [[…]] trafiają w słownik', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env), ...(s.predict ? [s.predict.prompt, s.predict.explanation, ...s.predict.hints] : [])])];
  for (const t of lesson.tasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'kolejnosc') for (const i of t.items) texts.push(i.text, i.why);
    if (t.kind === 'znajdz-blad') for (const g of t.segments) texts.push(g.text, g.why);
  }
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '');
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
  for (const term of ['regularyzacja', 'lasso', 'kara grzbietowa', 'ścieżka współczynników']) expect(findTerm(term)?.lessons).toContain('14.14');
});
