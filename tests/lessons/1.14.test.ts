/**
 * Lekcja 1.14 — testy szczegółowe: przeliczenie liczebności i średnich wprost z surowych sesji stanu (bez model.ts),
 * „pokazane składniki dają pokazany wynik” we wszystkich wzorach i tekstach, klucze odpowiedzi ze specyfikacji,
 * manipulacje na każdym ustawieniu suwaka, pułapka drobnych warstw na wielu ziarnach, animacja, podpisy sceny, słownik.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { flattenTasks, gradeTask } from '../../src/engine/tasks';
import type { CaseStudyTask, Demo, FormulaToken, LiveFormula, ManipulationTask, NumericTask, PredictTask, SceneSpec } from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_SPLIT, type State } from '../../src/lessons/1.14/lesson';
import { LESSON_TEST_TIMEOUT, demoVariants, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';
import { AREA, expectArithmetic, labelProblems } from '../engine/sceneChecks';

describeLesson(lesson);

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const plain = (t: string): string => richToPlain(t).replace(/ /g, ' ');
const at = (id: string): number => lesson.steps.findIndex((s) => s.id === id) + 1;

/** Liczebności i średnie wprost z sesji: [okres][0 = słaby, 1 = mocny, 2 = razem]. */
function direct(s: State): Array<Array<{ n: number; mean: number }>> {
  const d = s.slider?.data ?? s.data;
  const acc = [0, 1].map(() => [0, 1, 2].map(() => ({ n: 0, sum: 0 })));
  for (let i = 0; i < d.ms.length; i++) {
    const p = i < d.nB ? 0 : 1;
    for (const k of [d.weak[i] ? 0 : 1, 2]) {
      acc[p][k].n++;
      acc[p][k].sum += d.ms[i];
    }
  }
  return acc.map((row) => row.map((c) => ({ n: c.n, mean: c.sum / c.n })));
}

function shown(text: string): number {
  const v = parseNumber(text.replace('%', ''));
  if (v === null) throw new Error(`nie liczba: ${text}`);
  return text.trim().endsWith('%') ? v / 100 : v;
}

/** Wyrażenie wzoru policzone z POKAZANYCH liczb. */
function evalExpr(expr: FormulaToken[]): number {
  let i = 0;
  const atom = (): number => {
    const t = expr[i++];
    if (t === '(') {
      const v = sumExpr();
      i++;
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
  const d = (/,(\d+)/.exec(text)?.[1] ?? '').length + (text.endsWith('%') ? 2 : 0);
  expect(Math.abs(evalExpr(f.expr) - shown(text)), `${where}: ${f.result.label} = ${text}`).toBeLessThanOrEqual(0.5 * 10 ** -d + 1e-9);
}

describe('lekcja 1.14 — szczegóły', () => {
  it('liczebności i średnie warstw z surowych sesji: dokładne przy każdym ziarnie (1, 2, 7)', () => {
    for (const seed of [1, 2, 7]) {
      const { states, env } = runSteps(lesson, seed);
      const c = direct(states[at('calosc')]);
      expect(c.map((r) => r.map((x) => x.n))).toEqual([
        [40, 160, 200],
        [120, 80, 200],
      ]);
      const means = c.map((r) => r.map((x) => x.mean));
      [25, 16, 17.8, 24, 15, 20.4].forEach((v, k) => expect(means[Math.floor(k / 3)][k % 3]).toBeCloseTo(v, 9));
      // szum naprawdę jest: rozrzut w komórce kilka ms
      const d = states[0].data;
      const weakMs = Array.from(d.ms.slice(0, d.nB)).filter((_, i) => d.weak[i] === 1);
      expect(Math.max(...weakMs) - Math.min(...weakMs)).toBeGreaterThan(6);
      const f = (id: string): LiveFormula[] => lesson.steps[at(id) - 1].formulas!(states[at(id)], env);
      expect(f('calosc')[0].result.value).toBeCloseTo(means[1][2] - means[0][2], 9);
      expect(f('rachunek').map((x) => x.result.value)).toEqual([expect.closeTo(means[0][2], 9), expect.closeTo(means[1][2], 9)]);
      expect(f('warstwy').map((x) => x.result.value)).toEqual([expect.closeTo(-1, 9), expect.closeTo(-1, 9)]);
      expect(f('rozklad').map((x) => x.result.value)).toEqual([expect.closeTo(3.6, 9), expect.closeTo(-1, 9), expect.closeTo(2.6, 9)]);
      expect(f('staly-sklad')[0].result.value).toBeCloseTo(0.2 * means[1][0] + 0.8 * means[1][1], 9);
      expect(f('prog')[0].result.value).toBeCloseTo(1 / 9, 9);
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

  it('teksty kroków podają liczby ze specyfikacji', () => {
    const { states, env } = runSteps(lesson, 2);
    const txt = (id: string): string => plain(resolveText(lesson.steps[at(id) - 1].what, states[at(id)], env) + ' ' + resolveText(lesson.steps[at(id) - 1].why, states[at(id)], env));
    const q = plain(resolveText(lesson.question, states[0], env));
    for (const t of ['z 17,8 do 20,4 ms', '200 sesji przed, 200 po', 'o 1,0 ms']) expect(q).toContain(t);
    expect(txt('warstwy')).toContain('Słaby sprzęt: 25,0 → 24,0 ms, mocny: 16,0 → 15,0 ms');
    expect(txt('sklad')).toContain('40 z 200 sesji (20%), po wdrożeniu 120 z 200 (60%)');
    expect(txt('sklad')).toContain('3 razy więcej');
    expect(txt('rachunek')).toContain('0,2 × 25,0 + 0,8 × 16,0 = 17,8 ms');
    expect(txt('rachunek')).toContain('0,6 × 24,0 + 0,4 × 15,0 = 20,4 ms');
    expect(txt('rozklad')).toContain('3,6 + (−1,0) = 2,6 ms');
    expect(txt('staly-sklad')).toContain('= 16,8 ms');
    expect(txt('prog')).toContain('11,1 punktu procentowego');
    expect(txt('prog')).toContain('pierwszy taki udział to 35%');
    expect(txt('odpowiedz')).toContain('z 20% do 60%');
  });

  it('krok 8: suwak udziału po — werdykt paradoksu zgodny z rachunkiem na całej siatce', () => {
    for (let k = 0; k <= 20; k++) {
      const w = k / 20;
      const { states, env } = runSteps(lesson, 3, { udzialPo: w });
      const s = states[at('prog')];
      const c = direct(s);
      const total = c[1][2].mean - c[0][2].mean;
      expect(total).toBeCloseTo(w * 24 + (1 - w) * 15 - 17.8, 9);
      const what = plain(resolveText(lesson.steps[at('prog') - 1].what, s, env));
      const empty = k === 0 || k === 20;
      expect(what.includes('Paradoks: nie da się ocenić: jedna warstwa nie ma sesji w którymś okresie.'), `udział ${w}`).toBe(empty);
      expect(what.includes('paradoks jest'), `udział ${w}`).toBe(!empty && total > 1e-9);
      expect(what.includes('paradoksu nie ma'), `udział ${w}`).toBe(!empty && total < -1e-9);
      // krok 9 wraca do danych przebiegu
      expect(direct(states[at('odpowiedz')])[1][0].n).toBe(120);
    }
  });

  it('predykcja: poprawa w obu klasach trafiona, pozostałe nie', () => {
    const { states, env } = runSteps(lesson, 1);
    const p = lesson.steps.find((s) => s.predict?.id === PREDICT_SPLIT)!.predict as PredictTask;
    const after = states[at('warstwy')];
    expect(p.reveal('obie-lepiej', after, env).verdict).toBe('trafione');
    expect(p.reveal('nie-wiadomo', after, env).verdict).toBe('blisko');
    for (const a of ['obie-gorzej', 'jedna-gorzej']) expect(p.reveal(a, after, env).verdict).toBe('daleko');
  });

  it('manipulacje: paradoks od 35% w górę, likwidacja od 50% w górę; status prawdziwy na każdym ustawieniu', () => {
    const z1 = lesson.tasks.find((t) => t.id === '1.14-z1') as ManipulationTask;
    const z2 = lesson.tasks.find((t) => t.id === '1.14-z2') as ManipulationTask;
    for (const seed of [1, 2]) {
      for (let k = 0; k <= 20; k++) {
        const w = k / 20;
        const e1 = makeEnv(seed, { ...defaultParams(z1.demo.params), udzialPo: w });
        const r1 = z1.check(z1.demo.init(e1), e1);
        const t1 = w * 24 + (1 - w) * 15 - 17.8;
        expect(r1.ok, `z1 ${w}`).toBe(w >= 0.35 - 1e-9 && k < 20);
        expect(plain(r1.status)).toContain(`Zmiana razem: ${t1 < 0 ? '−' : '+'}${Math.abs(t1).toFixed(2).replace('.', ',')} ms`);
        if (k === 0 || k === 20) expect(plain(r1.status)).toContain('paradoks: nie da się ocenić: jedna warstwa nie ma sesji w którymś okresie');
        else expect(plain(r1.status)).toContain(`paradoks: ${t1 > 0 ? 'tak' : 'nie'}`);
        const e2 = makeEnv(seed, { ...defaultParams(z2.demo.params), udzialPrzed: w });
        const s2 = z2.demo.init(e2);
        const r2 = z2.check(s2, e2);
        const t2 = 20.4 - (w * 25 + (1 - w) * 16);
        expect(r2.ok, `z2 ${w}`).toBe(t2 < 0);
        expect(r2.ok).toBe(w >= 0.5 - 1e-9);
        for (const f of [...z1.demo.formulas!(z1.demo.init(e1), e1), ...z2.demo.formulas!(s2, e2)]) expectFormulaShown(f, `zadania 1–2, udział ${w}`);
      }
    }
    expect(z1.samples).toEqual({ correct: { udzialPo: 0.35 }, wrong: { udzialPo: 0.3 } });
  });

  it('pusta warstwa: piaskownica nie ogłasza paradoksu; teksty zadania 2, studium, słownika i kroku 9', () => {
    const sb = lesson.sandbox;
    for (const p of [{ udzialPrzed: 0 }, { udzialPo: 1 }] as Array<Record<string, number>>) {
      const env = makeEnv(1, { ...defaultParams(sb.params), ...p });
      const r = sb.readouts!(sb.init(env), env);
      expect(r.find((x) => x.label === 'paradoks')!.text, JSON.stringify(p)).toBe('nie da się ocenić: jedna warstwa nie ma sesji w którymś okresie');
    }
    const z2 = lesson.tasks.find((t) => t.id === '1.14-z2') as ManipulationTask;
    expect(plain(z2.explanation)).toContain('rośnie między okresami o mniej niż 11,1 punktu procentowego, a od 60% przed wcale nie rośnie, tylko maleje.');
    const why = JSON.stringify(lesson.tasks.filter((t): t is CaseStudyTask => t.kind === 'studium'));
    expect(why).toContain('takiego składu w Galerii nie było ani przed (30%/70%), ani po (70%/30%)');
    expect(findTerm('efekt składu')!.definition).toContain('Część zmiany ogólnej liczby');
    const run = runSteps(lesson, lesson.defaultSeed ?? 1);
    const k = lesson.steps.findIndex((x) => x.id === 'odpowiedz');
    expect(plain(resolveText(lesson.steps[k].what, run.states[k + 1], run.env))).toContain('Zmiana czasu klatki przez build 1.5: w obu klasach −1,0 ms.');
  });

  it('klucze zadań ze specyfikacji', () => {
    const all = flattenTasks(lesson.tasks);
    const num = (id: string): NumericTask => all.find((t) => t.id === id) as NumericTask;
    expect(num('1.14-z3a').answer).toBeCloseTo(1.84, 9);
    expect(num('1.14-z3a').mistakes![0].value).toBeCloseTo(-0.6, 9);
    expect(num('1.14-z3b').answer).toBeCloseTo(-0.56, 9);
    expect(num('1.14-z3b').mistakes![0].value).toBeCloseTo(-0.64, 9);
    for (const [id, wrong] of [['1.14-z3a', '-0,6'], ['1.14-z3a', '2,6'], ['1.14-z3b', '-0,64'], ['1.14-z3b', '0,56']] as const) {
      expect(gradeTask(num(id), wrong).correct, `${id}: ${wrong}`).toBe(false);
    }
    expect(gradeTask(num('1.14-z3a'), '1,84').correct).toBe(true);
    expect(gradeTask(num('1.14-z3b'), '-0,56').correct).toBe(true);
    const study = lesson.tasks.find((t) => t.id === '1.14-z3') as CaseStudyTask;
    expect(plain(study.intro)).toContain('30% sesji na słabym sprzęcie (średnio 17,2 ms), 70% na mocnym (11,0 ms)');
    expect(plain(study.intro)).toContain('70% słabych (16,5 ms), 30% mocnych (10,5 ms)');
    const fe = all.find((t) => t.id === '1.14-z4');
    expect(fe?.kind === 'znajdz-blad' && fe.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's4']);
    expect(fe?.kind === 'znajdz-blad' && plain(fe.segments[4].text)).toContain('16,8 ms');
    const texts = all.flatMap((t) => [t.prompt, t.explanation, ...t.hints, ...(t.kind === 'liczbowe' ? t.solution : []), ...(t.kind === 'znajdz-blad' ? [t.correctReasoning, ...t.segments.map((s) => s.why)] : [])]);
    texts.forEach((t, i) => expectArithmetic(plain(t), `zadanie, tekst ${i}`));
    for (const t of lesson.traps) expectArithmetic(plain(t.body), `pułapka ${t.id}`);
  });

  it('pułapka 1: odsetki awarii 2,8% → 5,4%, w klasach spadek', () => {
    const demo = lesson.traps[0].demo!;
    const env = makeEnv(1, defaultParams(demo.params));
    const r = demo.readouts!(demo.init(env), env).map((x) => plain(x.text));
    expect(r).toEqual(['10,0% → 8,0%', '2,0% → 1,5%', '2,8% → 5,4%']);
    expect(plain(lesson.traps[0].body)).toContain('1,9 raza więcej');
  });

  it('pułapka 2: przy 84 warstwach „pogorszenie” pokazuje zwykle 20–40% warstw; przy 2 warstwach — żadna', () => {
    const demo = lesson.traps[1].demo!;
    const shares: number[] = [];
    for (const seed of [...SEEDS.slice(0, 15), lesson.defaultSeed!]) {
      const all = demo.init(makeEnv(seed, { rozbicie: 'wszystko' })) as { f: { strata: number; diffs: number[]; sizes: Array<[number, number]> } };
      expect(all.f.strata).toBe(84);
      expect(all.f.sizes.every(([a, b]) => a > 0 && b > 0)).toBe(true);
      shares.push(all.f.diffs.filter((d) => d > 0).length / all.f.diffs.length);
      const hw = demo.init(makeEnv(seed, { rozbicie: 'sprzet' })) as { f: { diffs: number[] } };
      expect(hw.f.diffs.length).toBe(2);
      expect(hw.f.diffs.every((d) => d < 0)).toBe(true);
    }
    const sorted = [...shares].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    expect(med).toBeGreaterThanOrEqual(0.2);
    expect(med).toBeLessThanOrEqual(0.4);
    expect(shares.filter((x) => x >= 0.2 && x <= 0.4).length).toBeGreaterThanOrEqual(Math.ceil(shares.length * 0.7));
    // przebieg domyślny: typowy
    const def = shares[shares.length - 1];
    expect(def).toBeGreaterThanOrEqual(0.22);
    expect(def).toBeLessThanOrEqual(0.38);
  });

  it('wzory piaskownicy i pułapek: składniki dają wynik na wariantach suwaków; rozkład sumuje się do zmiany całości', () => {
    const demos: Array<[string, Demo<unknown>]> = [['piaskownica', lesson.sandbox as Demo<unknown>], ...lesson.traps.map((t) => [t.id, t.demo!] as [string, Demo<unknown>])];
    for (const [name, demo] of demos) {
      for (const v of demoVariants(demo)) {
        for (const seed of [1, 12345]) {
          const env = makeEnv(seed, v.params);
          for (const f of demo.formulas?.(demo.init(env), env) ?? []) expectFormulaShown(f, `${name}, ${v.label}, ziarno ${seed}`);
        }
      }
    }
    const sb = lesson.sandbox;
    const env = makeEnv(1, { ...defaultParams(sb.params), poprawaSlaby: 2, poprawaMocny: 0.5 });
    const r = sb.readouts!(sb.init(env), env);
    const val = (l: string): number => r.find((x) => x.label.startsWith(l))!.value!;
    expect(val('efekt składu') + val('zmiana wewnątrz')).toBeCloseTo(val('zmiana całości'), 9);
    expect(val('zmiana: słaby')).toBeCloseTo(-2, 9);
    expect(val('zmiana: mocny')).toBeCloseTo(-0.5, 9);
  });

  it('animacja warstw: t = 0 to obraz przed krokiem, t = 1 po kroku; złożenie warstw zsuwa klocki na z = 0', () => {
    const { states, views, env } = runSteps(lesson, lesson.defaultSeed!);
    const k = at('warstwy');
    const anim = lesson.steps[k - 1].animate!;
    expect(anim.frame(states[k - 1], states[k], 0, env)).toEqual(views[k - 1]);
    expect(anim.frame(states[k - 1], states[k], 1, env)).toEqual(views[k]);
    const zs = (v: SceneSpec): Set<number> => new Set(v.actors.flatMap((a) => (a.kind === 'blocks' && a.id === 'sesje' ? a.items.map((it) => it.pos[2]) : [])));
    expect([...zs(views[k - 1])]).toEqual([0]);
    expect([...zs(views[k])].sort()).toEqual([-3, 3]);
    const folded = runSteps(lesson, 1, { zloz: true });
    expect([...zs(folded.views[k])]).toEqual([0]);
  });

  it('podpisy sceny nie nachodzą na siebie ani nie wychodzą poza kadr', () => {
    const problems: string[] = [];
    for (const seed of [lesson.defaultSeed!, 2, 12345]) {
      const { views } = runSteps(lesson, seed);
      views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `ziarno ${seed}, pozycja ${i}`)));
    }
    for (const w of [0, 0.35, 1]) runSteps(lesson, 1, { udzialPo: w }).views.forEach((v, i) => problems.push(...labelProblems(v, AREA.kroki.W, AREA.kroki.H, `udział po ${w}, pozycja ${i}`)));
    const check = (demo: Demo<unknown>, area: { W: number; H: number }, name: string): void => {
      for (const v of demoVariants(demo)) {
        const env = makeEnv(1, v.params);
        problems.push(...labelProblems(demo.view(demo.init(env), env), area.W, area.H, `${name}, ${v.label}`));
      }
    };
    check(lesson.sandbox as Demo<unknown>, AREA.piaskownica, 'piaskownica');
    for (const t of lesson.traps) check(t.demo!, AREA.pulapki, t.id);
    for (const t of lesson.tasks) if (t.kind === 'manipulacja') check(t.demo, AREA.zadania, t.id);
    expect(problems).toEqual([]);
  });

  it('odnośniki [[…]] trafiają w słownik; hasła lekcji są w słowniku z lekcją 1.14', () => {
    const { states, env } = runSteps(lesson, 1);
    const texts: string[] = [];
    lesson.steps.forEach((s, i) => texts.push(resolveText(s.what, states[i + 1], env), resolveText(s.why, states[i + 1], env)));
    for (const t of lesson.traps) texts.push(t.body, t.claim);
    for (const t of flattenTasks(lesson.tasks)) texts.push(t.prompt, t.explanation, ...t.hints);
    const links = texts.flatMap((t) => [...t.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
    for (const id of ['warstwa', 'efekt składu', 'paradoks Simpsona']) expect(links, id).toContain(id);
    for (const id of links) expect(findTerm(id), id).toBeDefined();
    for (const id of ['warstwa', 'efekt składu', 'paradoks Simpsona']) expect(findTerm(id)?.lessons, id).toContain('1.14');
  });
});
