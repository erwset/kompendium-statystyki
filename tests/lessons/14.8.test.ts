import { expect, it } from 'vitest';
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { fmtFixed } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { HORIZON_PARAM, PREDICT_NAIVE, PREDICT_SHAPE, derived, type State } from '../../src/lessons/14.8/lesson';
import { sandbox } from '../../src/lessons/14.8/sandbox';
import { traps } from '../../src/lessons/14.8/traps';
import { PREDICT_WIDTH } from '../../src/lessons/14.8/tasks';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonEnv, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_NAIVE]: 'wieksza', [PREDICT_SHAPE]: 'mniejsza' };
const SEEDS = [DEFAULT, 2, 12345, ...Array.from({ length: 20 }, (_, i) => i + 1)];
const PRICE = 0.15;
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;
const stage = (id: string): Task => (task('14.8-z1') as Extract<Task, { kind: 'studium' }>).stages.find((t) => t.id === id)!;
const sandboxEnv = (params: Record<string, number | string | boolean> = {}, seed = DEFAULT) => lessonEnv({ params: sandbox.params }, seed, params);

// ───────── niezależne rachunki (pętle, bez funkcji z model.ts) ─────────
const sumPow = (b: number, n: number): number => { let s = 0; for (let t = 1; t <= n; t++) s += t ** -b; return s; };
const daysLoop = (r: (t: number) => number, h: number): number => { let d = 1; for (let t = 1; t < h; t++) d += Math.min(1, Math.max(0, r(t))); return d; };
function countsLoop(s: State, today: number): { n: number[]; a: number[] } {
  const w = s.world, n = Array<number>(today).fill(0), a = Array<number>(today).fill(0);
  for (let i = 0; i < w.n; i++) {
    const obs = today - 1 - Math.floor(i / w.cfg.perDay);
    for (let t = 0; t <= obs; t++) n[t] += 1;
    for (let k = w.offset[i]; k < w.offset[i + 1]; k++) if (w.ages[k] <= obs) a[w.ages[k]] += 1;
  }
  return { n, a };
}
function powerFitCramer(n: number[], a: number[]): { a: number; b: number } {
  let s0 = 0, s1 = 0, s2 = 0, t0 = 0, t1 = 0;                        // sumy ważone: 1, x, x², y, x·y
  for (let t = 1; t < n.length; t++) {
    if (n[t] < 20 || a[t] === 0) continue;
    const x = Math.log(t), y = Math.log(a[t] / n[t]);
    s0 += n[t]; s1 += n[t] * x; s2 += n[t] * x * x; t0 += n[t] * y; t1 += n[t] * x * y;
  }
  const det = s0 * s2 - s1 * s1, slope = (s0 * t1 - s1 * t0) / det, icpt = (s2 * t0 - s1 * t1) / det;
  return { a: Math.exp(icpt), b: -slope };
}
const pctile = (xs: number[], p: number): number => { const s = [...xs].sort((x, y) => x - y), pos = ((s.length - 1) * p) / 100, lo = Math.floor(pos); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo); };
const intervalLoop = (b: State['boot'], kind: 'power' | 'exp', h: number): [number, number] => {
  const p = b![kind], v = p.a.map((a, i) => PRICE * daysLoop((t) => (kind === 'power' ? a * t ** -p.b[i] : a * Math.exp(-p.b[i] * t)), h));
  return [pctile(v, 2.5), pctile(v, 97.5)];
};
const after = (seed: number) => { const run = runSteps(lesson, seed, {}, ANSWERS), s = run.states[run.states.length - 1]; return { ...run, s, dv: derived(s.world) }; };
const ltvOfFit = (kind: 'power' | 'exp', f: { a: number; b: number }, h: number): number => PRICE * daysLoop((t) => (kind === 'power' ? f.a * t ** -f.b : f.a * Math.exp(-f.b * t)), h);

it('prawda świata i liczby ze specyfikacji, policzone inną drogą', () => {
  expect(1 + 0.4 * sumPow(0.5, 29)).toBeCloseTo(4.76, 2);
  expect(1 + 0.4 * sumPow(0.5, 89)).toBeCloseTo(7.98, 2);
  expect(1 + 0.4 * sumPow(0.5, 364)).toBeCloseTo(15.69, 2);
  expect(PRICE * (1 + 0.4 * sumPow(0.5, 89))).toBeCloseTo(1.2, 2);
  expect([sumPow(0.45, 89), sumPow(0.5, 89), sumPow(0.55, 89)].map((v) => Math.round(v * 100) / 100)).toEqual([20.25, 17.46, 15.11]);
  expect(1 + 0.4 + 0.283 + 0.231 + 0.2).toBeCloseTo(2.114, 9);
  const { states } = runSteps(lesson, DEFAULT, {}, ANSWERS), env = makeEnv(DEFAULT, {});
  const k = idx('piec-dni'), plain = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
  expect(plain).toContain('2,114');
  expect(plain).toContain('0,317');
});

it('liczniki, dopasowanie i LTV z kroków zgadzają się z rachunkiem pętlami (3 ziarna)', () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { s, dv, env, states } = after(seed), c = countsLoop(s, 30);
    expect(dv.counts.atRisk).toEqual(c.n); expect(dv.counts.active).toEqual(c.a);
    expect([c.n[1], c.n[25], c.n[29]]).toEqual([580, 100, 20]);
    const f = powerFitCramer(c.n, c.a);
    expect(dv.power.a).toBeCloseTo(f.a, 8); expect(dv.power.b).toBeCloseTo(f.b, 8);
    const k = idx('przedluzenie'), ltv = formulasAt(k, states, env)[1].result.value;
    expect(ltv).toBeCloseTo(ltvOfFit('power', f, 90), 3);
    const [lo, hi] = intervalLoop(s.boot, 'power', 90), plain = richToPlain(resolveText(lesson.steps[k].what, states[k + 1], env));
    expect(plain).toContain(`[${lo.toFixed(2).replace('.', ',')}; ${hi.toFixed(2).replace('.', ',')}]`);
  }
});

it('pokazane składniki dają pokazany wynik (ziarna 1–20, horyzonty 30 i 365)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const h of seed <= 3 ? [30, 90, 365] : [90]) {
      const { states, env } = runSteps(lesson, seed, { [HORIZON_PARAM]: h }, ANSWERS);
      let found = 0;
      lesson.steps.forEach((step, k) => {
        for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, h ${h}, ${step.id}`);
        found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, h ${h}, ${step.id}, co robimy`);
      });
      expect(found).toBeGreaterThan(0);
    }
  }
});

it('twierdzenia tekstów prawdziwe przy każdym ziarnie: dopasowanie, szerokość przedziału, naiwna średnia', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of SEEDS) {
    const { s, dv, states, env } = after(seed), w30 = intervalLoop(s.boot, 'power', 30), w90 = intervalLoop(s.boot, 'power', 90), w365 = intervalLoop(s.boot, 'power', 365);
    expect(w30[1] - w30[0], `rośnie 30→90, ziarno ${seed}`).toBeLessThan(w90[1] - w90[0]);
    expect(w90[1] - w90[0], `rośnie 90→365, ziarno ${seed}`).toBeLessThan(w365[1] - w365[0]);
    const l90 = intervalLoop(s.later, 'power', 90);
    expect(l90[1] - l90[0], `zwęża się po 30 dniach, ziarno ${seed}`).toBeLessThan(w90[1] - w90[0]);
    const c = countsLoop(s, 30), f = powerFitCramer(c.n, c.a);
    let gp = 0, ge = 0, nn = 0;
    for (let t = 1; t < 30; t++) { if (c.n[t] < 20) continue; const r = c.a[t] / c.n[t]; gp += c.n[t] * Math.abs(dv.power.a * t ** -dv.power.b - r); ge += c.n[t] * Math.abs(dv.exp.a * Math.exp(-dv.exp.b * t) - r); nn += c.n[t]; }
    expect((100 * gp) / nn, `odstęp potęgowej, ziarno ${seed}`).toBeLessThan(4); expect((100 * ge) / nn, `odstęp wykładniczej, ziarno ${seed}`).toBeLessThan(4);
    expect(f.b).toBeGreaterThan(0.3); expect(f.b).toBeLessThan(0.7);
    const naive = (PRICE * c.a.reduce((x, y) => x + y, 0)) / 600;
    expect(naive).toBeGreaterThan(0.44); expect(naive).toBeLessThan(0.56);
    const kN = idx('naiwnie'), txt = richToPlain(resolveText(lesson.steps[kN].what, states[kN + 1], env));
    expect(txt).toContain(`${fmtFixed(naive, 2)} zł na gracza`);
  }
});

it('przebieg domyślny: prawda w przedziale potęgowej, przedziały obu krzywych rozdzielne, przedział po 30 dniach poniżej połowy', () => {
  const { s, dv } = after(DEFAULT), truth = PRICE * (1 + 0.4 * sumPow(0.5, 89));
  const [pl, pu] = intervalLoop(s.boot, 'power', 90), [, eu] = intervalLoop(s.boot, 'exp', 90), [ll, lu] = intervalLoop(s.later, 'power', 90);
  expect(pl).toBeLessThanOrEqual(truth); expect(pu).toBeGreaterThanOrEqual(truth);
  expect(eu).toBeLessThan(pl); expect(truth).toBeGreaterThan(eu);
  expect((lu - ll) / (pu - pl)).toBeLessThan(0.5); expect((lu - ll) / (pu - pl)).toBeGreaterThan(0.3);
  expect(ltvOfFit('exp', dv.exp, 90) / ltvOfFit('power', dv.power, 90)).toBeLessThan(0.8);
  const [pl30, pu30] = intervalLoop(s.boot, 'power', 30), [el30, eu30] = intervalLoop(s.boot, 'exp', 30);
  expect(el30 <= pu30 && pl30 <= eu30).toBe(true);                    // przy 30 dniach pasy się pokrywają
});

it('predykcje w krokach: typowe pomyłki zawsze „daleko”, trafienie zawsze „trafione” (ziarna 1–20, 2, 12345)', () => {
  const pn = lesson.steps[idx('naiwnie')].predict as PredictTask, ps = lesson.steps[idx('ksztalt')].predict as PredictTask;
  for (const seed of SEEDS) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS), sN = states[idx('przedluzenie') + 1], sK = states[idx('ksztalt') + 1];
    expect(pn.reveal('podobna', sN, env).verdict, `naiwnie/podobna ${seed}`).toBe('daleko');
    expect(pn.reveal('mniejsza', sN, env).verdict).toBe('daleko');
    expect(pn.reveal('wieksza', sN, env).verdict).toBe('trafione');
    expect(ps.reveal('podobna', sK, env).verdict, `kształt/podobna ${seed}`).toBe('daleko');
    expect(ps.reveal('wieksza', sK, env).verdict).toBe('daleko');
    expect(ps.reveal('mniejsza', sK, env).verdict).toBe('trafione');
  }
});

it('klucze odpowiedzi zadań, zaokrąglone wpisy przyjęte, pomyłki rozpoznane', () => {
  const a = stage('14.8-z1a') as NumericTask, b = stage('14.8-z1b') as NumericTask, z2 = task('14.8-z2') as NumericTask;
  expect(a.answer).toBeCloseTo(1 + 0.35 * 17.46, 9);
  expect(a.answer).toBeCloseTo(7.11, 2);
  for (const ok of ['7,11', '7,1', '7.111']) expect(gradeTask(a, ok).correct, ok).toBe(true);
  expect(gradeTask(a, '6,11').details.join(' ')).toContain('Dzień 0');
  expect(b.answer).toBeCloseTo(0.2 * (1 + 0.35 * 17.46), 9);
  for (const ok of ['1,42', '1,4', '1.422']) expect(gradeTask(b, ok).correct, ok).toBe(true);
  expect(gradeTask(b, '1,22').correct).toBe(false);
  expect(gradeTask(b, '1,22').details.join(' ')).toContain('dzień 0');
  expect(z2.answer).toBeCloseTo(0.3 * (1 + 0.5 + 0.3 + 0.2), 9);
  expect(gradeTask(z2, '0,6').correct).toBe(true);
  expect(gradeTask(z2, '0,60 zł').correct).toBe(true);
  expect(gradeTask(z2, '0,3').details.join(' ')).toContain('Brakuje dnia 0');
  expect(gradeTask(z2, '0,1').details.join(' ')).toContain('średnia');
  const c = stage('14.8-z1c') as Extract<Task, { kind: 'wybor' }>, pl = c.options.map((o) => richToPlain(o.text)).join(' | ');
  for (const v of ['1,62', '1,26', '1,42', '1,4']) expect(pl).toContain(v);
  expect(0.2 * (1 + 0.35 * sumPow(0.45, 89))).toBeCloseTo(1.62, 2);
  expect(0.2 * (1 + 0.35 * sumPow(0.55, 89))).toBeCloseTo(1.26, 2);
  expect(gradeTask(c, ['ok']).correct).toBe(true);
  expect(gradeTask(c, ['pewne']).correct).toBe(false);
});

it('zadanie 3 i znajdź błąd: klasy wyników przy każdym ziarnie, fragmenty zgodne z danymi', () => {
  const p = task(PREDICT_WIDTH) as PredictTask, d = p.demo!;
  for (const seed of SEEDS) {
    const env = lessonEnv({ params: d.params }, seed), st = d.init(env);
    expect(p.reveal('wyraznie', st, env).verdict, `szerokość, ziarno ${seed}`).toBe('trafione');
    expect(p.reveal('wcale', st, env).verdict).toBe('daleko'); expect(p.reveal('zero', st, env).verdict).toBe('daleko');
  }
  const fe = task('14.8-z4') as Extract<Task, { kind: 'znajdz-blad' }>, txt = Object.fromEntries(fe.segments.map((s) => [s.id, s.text]));
  const { s, dv } = after(DEFAULT), [lo, hi] = intervalLoop(s.boot, 'power', 365), yearP = ltvOfFit('power', dv.power, 365), yearE = ltvOfFit('exp', dv.exp, 365);
  const f2 = (v: number): string => v.toFixed(2).replace('.', ',');
  expect(txt.s3).toContain(`${f2(yearP)} zł`); expect(txt.s3).toContain(`${f2(lo)}–${f2(hi)}`);
  expect(yearE).toBeLessThan(lo);                                     // „krzywa wykładnicza daje mniej niż dolny kraniec przedziału”
  const c = countsLoop(s, 30), naive = (PRICE * c.a.reduce((x, y) => x + y, 0)) / 600, l30 = ltvOfFit('power', dv.power, 30);
  expect(naive).toBeLessThan(l30); expect(txt.s4).toContain(`${f2(naive)} zł`); expect(txt.s4).toContain(`${f2(l30)} zł`);
  expect(gradeTask(fe, ['s3', 's4']).correct).toBe(true);
  expect(gradeTask(fe, ['s1', 's3']).correct).toBe(false);
});

it('pułapka 1: średnia do dziś rośnie z czasem i przekracza LTV 30 dni, prawy słupek nie (ziarna 1–20)', () => {
  const d = traps[0].demo!, truth30 = PRICE * (1 + 0.4 * sumPow(0.5, 29));
  const bars = (seed: number, extra: number) => { const env = lessonEnv({ params: d.params }, seed, { dodatkowe: extra }); const r = d.readouts!(d.init(env), env); return r.map((x) => x.value as number); };
  for (let seed = 1; seed <= 20; seed++) {
    const v0 = bars(seed, 0), v30 = bars(seed, 30), v60 = bars(seed, 60);
    expect(v0[0]).toBeLessThan(v30[0]); expect(v30[0]).toBeLessThan(v60[0]);
    expect(v0[0], `ziarno ${seed}`).toBeLessThan(truth30); expect(v60[0], `ziarno ${seed}`).toBeGreaterThan(truth30);
    expect(v30[1]).toBeCloseTo(v60[1], 9);                           // gracze z pełnymi 30 dniami: te same pierwsze 30 dni, ci sami gracze
    expect(Math.abs(v30[1] - truth30)).toBeLessThan(0.1);
  }
});

it('pułapka 2: pasy rozdzielają się z horyzontem, prawda ponad pasem wykładniczej przy roku', () => {
  const d = traps[1].demo!, row = (seed: number, h: number) => { const env = lessonEnv({ params: d.params }, seed, { horyzont: h }); return d.readouts!(d.init(env), env).find((r) => r.label.startsWith('przedziały'))!.text; };
  for (let seed = 1; seed <= 20; seed++) {
    expect(row(seed, 30), `30 dni, ziarno ${seed}`).toBe('zachodzą na siebie');
    expect(row(seed, 90)).toBe('nie mają punktu wspólnego'); expect(row(seed, 365)).toBe('nie mają punktu wspólnego');
  }
  const { s, dv } = after(DEFAULT);
  for (const t of [100, 200, 300]) expect(0.4 * t ** -0.5).toBeGreaterThan(Math.max(...s.boot!.exp.a.map((a, i) => a * Math.exp(-s.boot!.exp.b[i] * t))));
  expect(PRICE * (1 + 0.4 * sumPow(0.5, 364))).toBeGreaterThan(intervalLoop(s.boot, 'exp', 365)[1]);
  expect(dv.exp.b).toBeGreaterThan(0);
});

it('piaskownica: domyślne ustawienia dają liczby z kroków; 90 dni danych zbliża obie krzywe; za mało graczy ostrzega', { timeout: LESSON_TEST_TIMEOUT }, () => {
  const { s, dv } = after(DEFAULT), env = sandboxEnv(), st = sandbox.init(env);
  expect(st.power!.a).toBeCloseTo(dv.power.a, 12); expect(st.power!.b).toBeCloseTo(dv.power.b, 12);
  const done = sandbox.actions![0].run(st, env); let r = done.next(); while (!r.done) r = done.next();
  const last = r.value;
  expect(last.boot!.power.a).toEqual(s.boot!.power.a); expect(last.boot!.exp.b).toEqual(s.boot!.exp.b);
  const ratios: number[] = [];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const e = sandboxEnv({ dni: 90 }, seed), x = sandbox.init(e);
    ratios.push(ltvOfFit('exp', x.exp!, 90) / ltvOfFit('power', x.power!, 90));
    expect(Math.abs(ltvOfFit('power', x.power!, 90) - 1.2), `90 dni danych, ziarno ${seed}`).toBeLessThan(0.08);
  }
  expect(Math.min(...ratios)).toBeGreaterThan(0.9); expect(Math.max(...ratios)).toBeLessThan(1.03);
  let warned = 0;
  for (let seed = 1; seed <= 20; seed++) { const e = sandboxEnv({ gracze: 5 }, seed); warned += sandbox.readouts!(sandbox.init(e), e).filter((x) => x.label.startsWith('uwaga')).length; }
  expect(warned).toBeGreaterThan(0);
});

it('podpisy w kadrze: kroki (3 ziarna, horyzonty), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) for (const h of [30, 90, 365]) runSteps(lesson, seed, { [HORIZON_PARAM]: h }, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${h}/${i}`)).toEqual([]));
  const variants: Array<Record<string, number | string | boolean>> = [{}, { gracze: 5, dni: 10, horyzont: 30, model: 'power' }, { gracze: 200, dni: 90, horyzont: 365, prawda: true }, { ksztalt: 'exponential', a: 0.6, b: 1, horyzont: 365, prawda: true }];
  for (const params of variants) {
    const env = sandboxEnv(params), st = sandbox.init(env);
    expect(labelProblems(sandbox.view(st, env), AREA.piaskownica.W, AREA.piaskownica.H, JSON.stringify(params))).toEqual([]);
  }
  const trapVariants: Array<Record<string, number | boolean>> = [{}, { prawda: true, dodatkowe: 60, horyzont: 365 }, { horyzont: 30 }];
  for (const t of traps) for (const params of trapVariants) {
    const d = t.demo!, env = lessonEnv({ params: d.params }, DEFAULT, params);
    expect(labelProblems(d.view(d.init(env), env), AREA.pulapki.W, AREA.pulapki.H, `${t.id} ${JSON.stringify(params)}`)).toEqual([]);
  }
  for (const t of [task('14.8-z2') as NumericTask, task(PREDICT_WIDTH) as PredictTask]) {
    const d = t.demo!, env = lessonEnv({ params: d.params }, DEFAULT);
    expect(labelProblems(d.view(d.init(env), env), AREA.zadania.W, AREA.zadania.H, t.id)).toEqual([]);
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

it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);
  for (const t of traps) texts.push(richToPlain(t.claim), richToPlain(t.body), richToPlain(t.watch ?? ''));
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});

it('poprawki recenzji: widełki raportu z końców przedziałów; odsetek szerokości zgodny z pokazanymi liczbami (3 ziarna)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const t = richToPlain(resolveText(lesson.steps[idx('odpowiedz')].what, states[idx('odpowiedz') + 1], env));
    expect(t).toMatch(/jest między \d+,\d\d zł a \d+,\d\d zł”: od dolnego końca przedziału krzywej (wykładniczej|potęgowej) do górnego końca przedziału krzywej (wykładniczej|potęgowej)\./);
    const p = task(PREDICT_WIDTH) as PredictTask, d = p.demo!;
    const denv = lessonEnv({ params: d.params }, seed), r = p.reveal('wyraznie', d.init(denv), denv).truthText;
    const m = r.match(/z (\d+,\d{3}) zł do (\d+,\d{3}) zł, czyli do (\d+)%/)!;
    expect(m, r).not.toBeNull();
    const num = (x: string): number => Number(x.replace(',', '.'));
    expect(Math.abs((100 * num(m[2])) / num(m[1]) - Number(m[3]))).toBeLessThanOrEqual(0.5);
  }
});
