/**
 * Lekcja 2.7 „Alarm zadzwonił" — testy szczegółowe.
 *
 *   1. Komplet kontroli ogólnych (describeLesson z lessonHarness).
 *   2. Surowe dane stanu to wyniki generatora Stacji (ziarno, strumień 0); liczby kontrolne z planu.
 *   3. KAŻDA wartość we wzorach, odczytach i podpisach przeliczona jeszcze raz wprost z surowych tablic,
 *      bez funkcji z src/lessons/2.7/model.ts (krok po kroku, piaskownica, pułapki, scena zadania 2).
 *   4. „Pokazane składniki dają pokazany wynik" — ogólny kalkulator wzoru z liczb na ekranie, ziarna 1–50.
 *   5. Predykcja z kroku 1 (bez zdradzania wyniku) i powrót do niej w kroku 5.
 *   6. Zadania: klucze z src/stats, manipulacja sprawdzona na każdym ustawieniu suwaka.
 *   7. Animacje (t = 0 i t = 1 to obrazy kroków, bez skoków), układ podpisów w kadrze, słownik, teksty.
 *   8. Przebieg domyślny: kryteria wyboru ziarna.
 */
import { describe, expect, it } from 'vitest';
import { defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { richToPlain } from '../../src/engine/rich';
import { gradeManipulation, gradePredict, gradeTask } from '../../src/engine/tasks';
import type {
  BlockItem,
  CameraSpec,
  CaseStudyTask,
  ChoiceTask,
  Demo,
  FindErrorTask,
  FormulaTerm,
  LabelItem,
  LiveFormula,
  ManipulationTask,
  NumericTask,
  Params,
  PredictTask,
  Readout,
  SceneSpec,
  Vec3,
} from '../../src/engine/types';
import { findTerm } from '../../src/content/glossary';
import lesson, { PREDICT_GUESS, type State } from '../../src/lessons/2.7/lesson';
import { bayes, naturalFrequencies, probAtLeastOnce } from '../../src/stats/prob';
import { Rng } from '../../src/stats/rng';
import { DEFAULT_DETECTOR, generateDetector } from '../../src/world';
import { LESSON_TEST_TIMEOUT, describeLesson, lessonSeeds, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);

// ───────────────────────────── niezależne narzędzia ─────────────────────────────

const SEEDS = lessonSeeds(lesson);
const DEFAULT = lesson.defaultSeed!;
const { sessions: N, problemRate: P, sensitivity: SE, falseAlarmRate: FA } = DEFAULT_DETECTOR;

/** Dane z generatora wprost: te same ustawienia, co w lekcji, strumień 0. */
function world(seed: number, over: Record<string, number> = {}, stream = 0) {
  return generateDetector({ scans: 2, ...over }, new Rng(seed, stream));
}

/** Tabela 2×2 policzona filtrowaniem zwykłych tablic. */
function cells(problem: ArrayLike<number>, alarm: ArrayLike<number>, among?: ArrayLike<number>) {
  const idx = Array.from({ length: problem.length }, (_, i) => i).filter((i) => !among || among[i] === 1);
  const tp = idx.filter((i) => problem[i] === 1 && alarm[i] === 1).length;
  const fn = idx.filter((i) => problem[i] === 1 && alarm[i] === 0).length;
  const fp = idx.filter((i) => problem[i] === 0 && alarm[i] === 1).length;
  const tn = idx.filter((i) => problem[i] === 0 && alarm[i] === 0).length;
  return { all: idx.length, sick: tp + fn, healthy: fp + tn, tp, fn, fp, tn, alarms: tp + fp };
}

const shown = (text: string): number => parseNumber(text)!;
const pct0 = (x: number): string => `${Math.round(x * 100 * (1 + Number.EPSILON))}%`;
/** Zaokrąglenie do d miejsc z przecinkiem. */
const fixed = (x: number, d: number): string => (Math.round(x * 10 ** d * (1 + Number.EPSILON)) / 10 ** d).toFixed(d).replace('.', ',');
const decimals = (text: string): number => (/,(\d+)/.exec(text)?.[1] ?? '').length;
/** Liczba całkowita z wąską spacją między tysiącami — tak, jak ją pokazuje aplikacja. */
const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

const terms = (f: LiveFormula): FormulaTerm[] => f.expr.filter((t): t is FormulaTerm => typeof t !== 'string');
const termValues = (f: LiveFormula): number[] => terms(f).map((t) => t.value);

function stepIndex(id: string): number {
  return lesson.steps.findIndex((s) => s.id === id) + 1;
}

function lessonEnvFor(seed: number, params: Params = {}) {
  return makeEnv(seed, { ...defaultParams(lesson.params), ...params });
}

function formulasAt(id: string, seed: number, params: Params = {}): { state: State; formulas: LiveFormula[] } {
  const { states } = runSteps(lesson, seed, params);
  const k = stepIndex(id);
  return { state: states[k] as State, formulas: lesson.steps[k - 1].formulas?.(states[k], lessonEnvFor(seed, params)) ?? [] };
}

function stepText(id: string, seed: number, params: Params = {}, answers?: Record<string, unknown>): { what: string; why: string } {
  const { states, env } = runSteps(lesson, seed, params, answers);
  const k = stepIndex(id);
  return { what: richToPlain(resolveText(lesson.steps[k - 1].what, states[k], env)), why: richToPlain(resolveText(lesson.steps[k - 1].why, states[k], env)) };
}

function readout(list: Readout[], label: RegExp): Readout {
  const r = list.find((x) => label.test(x.label));
  expect(r, `brak odczytu ${String(label)}`).toBeDefined();
  return r!;
}

function labelsOf(spec: SceneSpec): LabelItem[] {
  return spec.actors.flatMap((a) => (a.kind === 'labels' ? a.items : []));
}

function blocksOf(spec: SceneSpec, id: string): BlockItem[] {
  const a = spec.actors.find((x) => x.id === id);
  return a && a.kind === 'blocks' ? a.items : [];
}

/**
 * Wartość wzoru policzona z LICZB NA EKRANIE (teksty składników), operatory: + − × / i nawiasy.
 * Napis '1' to liczba 1.
 */
function evalShown(f: LiveFormula): number {
  const toks = f.expr;
  let k = 0;
  const value = (t: string | FormulaTerm): number => (typeof t === 'string' ? Number(t) : shown(t.text));
  function factor(): number {
    const t = toks[k++];
    if (t === '(') {
      const v = sum();
      expect(toks[k++]).toBe(')');
      return v;
    }
    const v = value(t);
    expect(Number.isFinite(v), `nieznany składnik ${JSON.stringify(t)}`).toBe(true);
    return v;
  }
  function product(): number {
    let v = factor();
    while (toks[k] === '×' || toks[k] === '/') {
      const op = toks[k++];
      const w = factor();
      v = op === '×' ? v * w : v / w;
    }
    return v;
  }
  function sum(): number {
    let v = product();
    while (toks[k] === '+' || toks[k] === '−') {
      const op = toks[k++];
      const w = product();
      v = op === '+' ? v + w : v - w;
    }
    return v;
  }
  const v = sum();
  expect(k, 'wzór nie został odczytany do końca').toBe(toks.length);
  return v;
}

/**
 * Pokazany wynik = wynik działania na pokazanych składnikach, zaokrąglony tak, jak jest zapisany.
 * Gdy uwaga pod wzorem mówi o zaokrąglaniu do całych klocków/sesji — połówki w górę do liczby całkowitej.
 */
function expectShownConsistent(f: LiveFormula, where: string): void {
  const v = evalShown(f);
  const r = f.result.text;
  const isPct = r.trim().endsWith('%');
  const target = isPct ? v * 100 : v;
  const shownR = shown(r) * (isPct ? 100 : 1);
  const blocks = /nie da się dzielić|zaokrąglamy do całych/.test(f.note ?? '');
  const d = decimals(r);
  const rounded = blocks ? Math.floor(target + 0.5 + 1e-9) : Math.round(target * 10 ** d * (1 + Number.EPSILON)) / 10 ** d;
  expect(Math.abs(rounded - shownR), `${where}: „${f.result.label}” — z pokazanych liczb wychodzi ${target}, a pokazano ${r}`).toBeLessThan(1e-9);
}

// ───────────────────────────── surowe dane i liczby kontrolne ─────────────────────────────

describe('lekcja 2.7: surowe dane stanu i liczby kontrolne z planu', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: stan to wyniki generatora Stacji; 20 problemów, 19 prawdziwych alarmów, 99 fałszywych`, () => {
      const { states } = runSteps(lesson, seed);
      const w = world(seed);
      for (const s of states as State[]) {
        expect(Array.from(s.problem)).toEqual(Array.from(w.problem));
        expect(Array.from(s.alarm)).toEqual(Array.from(w.alarms[0]));
        expect(Array.from(s.alarm2)).toEqual(Array.from(w.alarms[1]));
      }
      const c = cells(w.problem, w.alarms[0]);
      expect([c.all, c.sick, c.tp, c.fp, c.alarms]).toEqual([2000, 20, 19, 99, 118]);
      // drugie sprawdzenie wśród sesji z pierwszym alarmem: 19 × 0,95 → 18, 99 × 0,05 → 5
      const c2 = cells(w.problem, w.alarms[1], w.alarms[0]);
      expect([c2.sick, c2.tp, c2.healthy, c2.fp]).toEqual([19, 18, 99, 5]);
      // fazy po kolei; suwak tylko w kroku 7
      expect((states as State[]).map((s) => s.phase)).toEqual(['pytanie', 'typ', 'problemy', 'skan-chore', 'skan-zdrowe', 'zawezenie', 'dlaczego', 'suwak', 'drugi', 'wzor']);
      expect((states as State[]).map((s) => s.slider !== null)).toEqual([false, false, false, false, false, false, false, true, false, false]);
    });
  }

  it('liczby z planu nie zależą od ziarna (ziarna 1–40): 20 / 19 / 99 i 19 / 118 ≈ 16%', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const w = world(seed);
      const c = cells(w.problem, w.alarms[0]);
      expect([c.sick, c.tp, c.fp], `ziarno ${seed}`).toEqual([20, 19, 99]);
    }
    expect(pct0(19 / 118)).toBe('16%');
    // ta sama liczba ze wzoru Bayesa i z częstości naturalnych (src/stats/prob.ts)
    expect(bayes({ prior: 0.01, sensitivity: 0.95, falseAlarmRate: 0.05 }).posterior).toBeCloseTo(19 / 118, 12);
    expect(naturalFrequencies({ n: 2000, prior: 0.01, sensitivity: 0.95, falseAlarmRate: 0.05 })).toMatchObject({ sick: 20, truePositives: 19, falsePositives: 99, alarms: 118 });
  });

  it('suwak w kroku 7: 1% → 16%, 10% → 68%, 50% → 95% — wzorem Bayesa i na klockach', () => {
    const plan: Array<[number, string]> = [
      [0.01, '16%'],
      [0.1, '68%'],
      [0.5, '95%'],
    ];
    for (const [rate, want] of plan) {
      expect(pct0(bayes({ prior: rate, sensitivity: 0.95, falseAlarmRate: 0.05 }).posterior), `wzór, ${rate}`).toBe(want);
      for (const seed of SEEDS) {
        const { formulas } = formulasAt('suwak', seed, { rate });
        expect(formulas[3].result.text, `klocki, ${rate}, ziarno ${seed}`).toBe(want);
      }
    }
    const why = stepText('suwak', DEFAULT).why;
    expect(why).toContain('przy 1% — 16%, przy 10% — 68%, przy 50% — 95%');
  });

  it('suwak w kroku 7 na każdym ustawieniu: świat z generatora; klocki dają dokładnie wynik wzoru Bayesa', () => {
    const def = lesson.params.find((p) => p.id === 'rate')!;
    for (let k = Math.round(def.min! / def.step!); k <= Math.round(def.max! / def.step!); k++) {
      const rate = Number((k * def.step!).toFixed(6));
      const { state, formulas } = formulasAt('suwak', DEFAULT, { rate });
      const w = world(DEFAULT, { problemRate: rate, scans: 1 });
      expect(state.slider!.rate).toBe(rate);
      expect(Array.from(state.slider!.problem)).toEqual(Array.from(w.problem));
      expect(Array.from(state.slider!.alarm)).toEqual(Array.from(w.alarms[0]));
      const c = cells(w.problem, w.alarms[0]);
      expect(termValues(formulas[0])).toEqual([2000, rate]);
      expect(formulas[0].result.value).toBe(c.sick);
      expect(termValues(formulas[1])).toEqual([c.sick, SE]);
      expect(formulas[1].result.value).toBe(c.tp);
      expect(termValues(formulas[2])).toEqual([c.healthy, FA]);
      expect(formulas[2].result.value).toBe(c.fp);
      expect(termValues(formulas[3])).toEqual([c.tp, c.alarms]);
      expect(formulas[3].result.value).toBeCloseTo(bayes({ prior: rate, sensitivity: SE, falseAlarmRate: FA }).posterior, 12);
      // chore sesje przy większej częstości to chore przy mniejszej plus nowe (ta sama kolejka sesji)
      const base = world(DEFAULT);
      for (let i = 0; i < N; i++) if (base.problem[i] === 1) expect(w.problem[i], `sesja ${i}, ${rate}`).toBe(1);
    }
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── wzory kroków ─────────────────────────────

describe('lekcja 2.7: wzory kroków przeliczone niezależnie z surowych danych', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: kroki 2–6, 8 i 9`, () => {
      const w = world(seed);
      const c = cells(w.problem, w.alarms[0]);
      const c2 = cells(w.problem, w.alarms[1], w.alarms[0]);

      expect(lesson.steps[0].formulas).toBeUndefined();

      let f = formulasAt('problemy', seed).formulas;
      expect(termValues(f[0])).toEqual([2000, P]);
      expect(f[0].result.value).toBe(c.sick);
      expect(termValues(f[1])).toEqual([2000, c.sick]);
      expect(f[1].result.value).toBe(c.healthy);

      f = formulasAt('skan-chore', seed).formulas;
      expect(termValues(f[0])).toEqual([c.sick, SE]);
      expect(f[0].result.value).toBe(c.tp);
      expect(termValues(f[1])).toEqual([c.sick, c.tp]);
      expect(f[1].result.value).toBe(c.fn);

      f = formulasAt('skan-zdrowe', seed).formulas;
      expect(termValues(f[0])).toEqual([c.healthy, FA]);
      expect(f[0].result.value).toBe(c.fp);
      expect(termValues(f[1])).toEqual([c.tp, c.fp]);
      expect(f[1].result.value).toBe(c.alarms);

      f = formulasAt('zawezenie', seed).formulas;
      expect(termValues(f[0])).toEqual([c.tp, c.alarms]);
      expect(f[0].result.value).toBeCloseTo(c.tp / c.alarms, 12);
      expect(f[0].result.text).toBe('16%');
      expect(richToPlain(f[0].note!)).toContain(`Dokładniej: ${fixed(c.tp / c.alarms, 3)}.`);

      f = formulasAt('dlaczego', seed).formulas;
      expect(termValues(f[0])).toEqual([c.fp, c.sick]);
      expect(f[0].result.text).toBe(fixed(c.fp / c.sick, 2));
      expect(termValues(f[1])).toEqual([c.sick, c.all]);
      expect(f[1].result.value).toBeCloseTo(0.01, 12);

      f = formulasAt('drugi', seed).formulas;
      expect(termValues(f[0])).toEqual([c.tp, c.alarms]);
      expect(termValues(f[1])).toEqual([c2.sick, SE]);
      expect(f[1].result.value).toBe(c2.tp);
      expect(termValues(f[2])).toEqual([c2.healthy, FA]);
      expect(f[2].result.value).toBe(c2.fp);
      expect(termValues(f[3])).toEqual([c2.tp, c2.alarms]);
      expect(f[3].result.text).toBe(pct0(c2.tp / c2.alarms));
      expect(f[3].result.text).toBe('78%');
      // rachunek bez zaokrągleń: wzór Bayesa dwa razy, wynik pierwszego jako nowa częstość
      const once = bayes({ prior: P, sensitivity: SE, falseAlarmRate: FA }).posterior;
      const twice = bayes({ prior: once, sensitivity: SE, falseAlarmRate: FA }).posterior;
      // procent z jednym miejscem: „0,785, czyli 78,5%" — przy „78%" wyglądało to na błąd zaokrąglenia
      expect(richToPlain(f[3].note!)).toContain(`${fixed(once, 3)}, potem ${fixed(twice, 3)}, czyli ${fixed(twice * 100, 1)}%.`);
      expect(richToPlain(f[1].note!)).toContain(`${c2.sick} × 0,95 = ${fixed(c2.sick * SE, 2)}`);
      expect(richToPlain(f[2].note!)).toContain(`${c2.healthy} × 0,05 = ${fixed(c2.healthy * FA, 2)}`);

      f = formulasAt('wzor', seed).formulas;
      expect(termValues(f[0])).toEqual([P, SE, P, SE, P, FA]);
      const direct = (P * SE) / (P * SE + (1 - P) * FA);
      expect(f[0].result.value).toBeCloseTo(direct, 12);
      expect(f[0].result.text).toBe(fixed(direct, 3));
      expect(richToPlain(f[0].note!)).toContain(`Na klockach: ${c.tp} / ${c.alarms} = ${fixed(c.tp / c.alarms, 3)}`);
    });

    it(`ziarno ${seed}: teksty kroków podają liczby z surowych danych`, () => {
      const w = world(seed);
      const c = cells(w.problem, w.alarms[0]);
      const c2 = cells(w.problem, w.alarms[1], w.alarms[0]);
      expect(stepText('problemy', seed).what).toContain(`pomarańczowy rdzeń dostaje ${c.sick} z ${grouped(c.all)} klocków. Pozostałe ${grouped(c.healthy)} to sesje zdrowe`);
      expect(stepText('skan-chore', seed).what).toContain(`Lampka zapala się nad ${c.tp} z ${c.sick} rdzeni. Jeden rdzeń zostaje bez lampki`);
      expect(stepText('skan-zdrowe', seed).what).toContain(`Lampka zapala się nad ${c.fp} niebieskimi klockami. Razem świeci ${c.alarms} lampek.`);
      expect(stepText('zawezenie', seed).what).toContain(`Zostaje ${c.alarms} klocków.`);
      expect(stepText('zawezenie', seed).why).toContain(`Wychodzi 16%: prawdziwych jest tylko ${c.tp} z ${c.alarms} alarmów.`);
      expect(stepText('zawezenie', seed).why).not.toContain('prawdziwych alarmów jest tylko');
      // krok 6: przeoczone sesje wracają — forma zdania zależy od liczby przeoczonych
      expect(stepText('dlaczego', seed).what).toContain(c.fn === 1 ? 'Przeoczona sesja z problemem wraca' : `Przeoczone sesje z problemem (${c.fn}) wracają`);
      expect(formulasAt('zawezenie', seed).formulas[0].note).toContain(`Mniej więcej jeden alarm na ${Math.round(c.alarms / c.tp)} jest prawdziwy.`);
      // „detektor, który łapie każdy problem": 20 prawdziwych na 20 + 99
      expect(stepText('dlaczego', seed).why).toContain(`dałby najwyżej ${c.sick} prawdziwych alarmów na ${c.sick + c.fp} — wciąż tylko ${pct0(c.sick / (c.sick + c.fp))}`);
      expect(stepText('dlaczego', seed).why).toContain(`zdrowych sesji jest ${c.healthy / c.sick} razy więcej niż chorych`);
      expect(stepText('drugi', seed).what).toContain(`Drugi alarm dostaje ${c2.tp} z ${c2.sick} sesji z problemem i ${c2.fp} z ${c2.healthy} zdrowych.`);
      expect(stepText('drugi', seed).why).toContain(`Wychodzi ${pct0(c2.tp / c2.alarms)}.`);
    });
  }

  it('podpisy sceny w kolejnych krokach to te same liczby co we wzorach', () => {
    const { views } = runSteps(lesson, DEFAULT);
    const texts = (k: number): string[] => labelsOf(views[k]).map((l) => l.text);
    expect(texts(stepIndex('problemy'))).toEqual(expect.arrayContaining(['z problemem: 20', `bez problemu: ${grouped(1980)}`]));
    expect(texts(stepIndex('skan-chore'))).toEqual(expect.arrayContaining(['prawdziwe alarmy: 19', 'przeoczone: 1']));
    expect(texts(stepIndex('skan-zdrowe'))).toEqual(expect.arrayContaining(['prawdziwe alarmy: 19', 'fałszywe alarmy: 99', 'wszystkie alarmy: 118']));
    expect(texts(stepIndex('zawezenie'))).toEqual(expect.arrayContaining(['prawdziwe alarmy: 19', 'fałszywe alarmy: 99', 'świat zawężony do sesji z alarmem: 118']));
    expect(texts(stepIndex('dlaczego'))).toEqual(expect.arrayContaining(['wszystkie sesje z problemem: 20', 'fałszywe alarmy: 99']));
    expect(texts(stepIndex('drugi'))).toEqual(expect.arrayContaining(['dwa alarmy, problem jest: 18', 'dwa alarmy, problemu nie ma: 5', 'problem po dwóch alarmach: 18 / 23 ≈ 78%']));
  });
});

// ───────────────────────────── obraz kroków ─────────────────────────────

describe('lekcja 2.7: klocki, rdzenie i lampki odpowiadają danym', () => {
  for (const seed of SEEDS) {
    it(`ziarno ${seed}: rdzenie dokładnie nad sesjami z problemem, lampki nad alarmami, po zawężeniu — tylko alarmy`, () => {
      const { states, views } = runSteps(lesson, seed);
      const s = states[0] as State;
      const sick = new Set(Array.from(s.problem).flatMap((v, i) => (v ? [i] : [])));
      const alarmed = new Set(Array.from(s.alarm).flatMap((v, i) => (v ? [i] : [])));
      const lit = (spec: SceneSpec): Set<number> => new Set([...blocksOf(spec, 'sesje'), ...blocksOf(spec, 'rdzenie')].filter((b) => b.glow).map((b) => Number(b.key)));
      // przed rozdaniem: 2000 szarych klocków, bez rdzeni i lampek
      for (const k of [0, 1]) {
        expect(blocksOf(views[k], 'sesje')).toHaveLength(2000);
        expect(blocksOf(views[k], 'rdzenie')).toHaveLength(0);
        expect(blocksOf(views[k], 'sesje').every((b) => b.color === 'neutral' && !b.glow)).toBe(true);
      }
      const k2 = stepIndex('problemy');
      expect(new Set(blocksOf(views[k2], 'rdzenie').map((b) => Number(b.key)))).toEqual(sick);
      expect(lit(views[k2]).size).toBe(0);
      // rdzeń wystaje ponad skorupę — 20 chorych widać wśród 2000 także bez kolorów
      const shell = blocksOf(views[k2], 'sesje').find((b) => sick.has(Number(b.key)))!;
      const core = blocksOf(views[k2], 'rdzenie')[0];
      const top = (b: BlockItem): number => b.pos[1] + (typeof b.size === 'number' ? b.size : b.size[1]) / 2;
      expect(top(core)).toBeGreaterThan(top(shell) * 1.8);
      expect(lit(views[stepIndex('skan-chore')])).toEqual(new Set([...sick].filter((i) => alarmed.has(i))));
      expect(lit(views[stepIndex('skan-zdrowe')])).toEqual(alarmed);
      // lampka sesji z problemem świeci nad rdzeniem, nie nad skorupą
      for (const b of blocksOf(views[stepIndex('skan-zdrowe')], 'sesje')) if (sick.has(Number(b.key))) expect(b.glow).toBeFalsy();
      const k5 = stepIndex('zawezenie');
      expect(new Set(blocksOf(views[k5], 'sesje').map((b) => Number(b.key)))).toEqual(alarmed);
      const k8 = stepIndex('drugi');
      const twice = new Set([...alarmed].filter((i) => s.alarm2[i] === 1));
      expect(new Set(blocksOf(views[k8], 'sesje').map((b) => Number(b.key)))).toEqual(twice);
    });
  }

  it('po zawężeniu obie grupy mają tę samą podziałkę: prawdziwe z lewej, fałszywe z prawej, bez nakładania', () => {
    const { states, views } = runSteps(lesson, DEFAULT);
    const s = states[0] as State;
    for (const k of [stepIndex('zawezenie'), stepIndex('dlaczego'), stepIndex('suwak'), stepIndex('drugi')]) {
      const items = blocksOf(views[k], 'sesje');
      const sizes = new Set(items.map((b) => (typeof b.size === 'number' ? b.size : b.size[0]).toFixed(6)));
      expect(sizes.size, `pozycja ${k}`).toBe(1);
      for (const b of items) {
        if (s.problem[Number(b.key)] === 1) expect(b.pos[0], `pozycja ${k}`).toBeLessThan(0);
        else expect(b.pos[0], `pozycja ${k}`).toBeGreaterThan(0);
      }
      const keys = new Set(items.map((b) => `${b.pos[0].toFixed(4)},${b.pos[2].toFixed(4)}`));
      expect(keys.size, `pozycja ${k}: dwa klocki w jednym miejscu`).toBe(items.length);
    }
  });

  it('krok 7 przy częstości 50%: 950 prawdziwych alarmów mieści się w kadrze grupy', () => {
    const { states, env } = runSteps(lesson, DEFAULT, { rate: 0.5 });
    const spec = lesson.view(states[stepIndex('suwak')], env);
    const items = blocksOf(spec, 'sesje');
    expect(items).toHaveLength(1000);
    for (const b of items) {
      expect(Math.abs(b.pos[0])).toBeLessThan(9.6);
      expect(b.pos[2]).toBeGreaterThan(-1.7);
      expect(b.pos[2]).toBeLessThan(7);
    }
  });
});

// ───────────────────────────── „pokazane składniki dają pokazany wynik" ─────────────────────────────

describe('lekcja 2.7: liczby pokazane we wzorach dają pokazany wynik', () => {
  it('wszystkie kroki, ziarna 1–50 (także suwak w kroku 7)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const params: Params = { rate: [0.01, 0.07, 0.13, 0.5][seed % 4] };
      const withSlider = runSteps(lesson, seed, params);
      const plain = runSteps(lesson, seed);
      lesson.steps.forEach((step, i) => {
        const run = step.controls ? withSlider : plain;
        for (const f of step.formulas?.(run.states[i + 1], run.env) ?? []) expectShownConsistent(f, `ziarno ${seed}, krok ${step.id}`);
      });
    }
  }, LESSON_TEST_TIMEOUT);

  it('piaskownica, pokazy pułapek i scena zadania 2 — na wielu ustawieniach', () => {
    const demos: Array<{ name: string; demo: Demo<unknown>; settings: Params[] }> = [
      {
        name: 'piaskownica',
        demo: lesson.sandbox,
        settings: [{}, { n: 100, rate: 0.005 }, { n: 500, rate: 0.002, sens: 0.73, fpr: 0.115 }, { n: 5000, rate: 0.9, sens: 0.5, fpr: 0.3 }, { n: 200, rate: 0.3, sens: 0.81, fpr: 0.035 }],
      },
      ...lesson.traps.map((t) => ({ name: `pułapka ${t.id}`, demo: t.demo!, settings: (t.demo!.params[0].values ?? []).map((v) => ({ [t.demo!.params[0].id]: v })) })),
    ];
    for (const { name, demo, settings } of demos) {
      for (const seed of [DEFAULT, 2, 31]) {
        for (const over of settings) {
          const env = makeEnv(seed, { ...defaultParams(demo.params), ...over });
          for (const f of demo.formulas?.(demo.init(env), env) ?? []) expectShownConsistent(f, `${name}, ziarno ${seed}, ${JSON.stringify(over)}`);
        }
      }
    }
    const z2 = lesson.tasks.find((t) => t.id === '2.7-z2') as ManipulationTask;
    const slider = z2.demo.params[0];
    for (let k = Math.round(slider.min! / slider.step!); k <= Math.round(slider.max! / slider.step!); k++) {
      const env = makeEnv(DEFAULT, { fpr: Number((k * slider.step!).toFixed(6)) });
      for (const f of z2.demo.formulas!(z2.demo.init(env), env)) expectShownConsistent(f, `zadanie 2, ${k}`);
    }
  }, LESSON_TEST_TIMEOUT);
});

// ───────────────────────────── predykcja z kroku 1 ─────────────────────────────

describe('lekcja 2.7: predykcja przed czymkolwiek i powrót do niej w kroku 5', () => {
  const predict = lesson.steps[0].predict as PredictTask;

  it('pierwszy krok ma pytanie-predykcję z suwakiem 0–100%', () => {
    expect(predict.id).toBe(PREDICT_GUESS);
    expect(predict.input).toMatchObject({ type: 'slider', min: 0, max: 100, step: 1 });
    expect(lesson.steps.slice(1).every((s) => !s.predict)).toBe(true);
  });

  it('wynik predykcji jest odłożony do kroku 5 (revealAt) — krok 1 go nie zdradza', () => {
    // bez revealAt silnik pisał przy pytaniu „Następny krok („Twój typ”) pokaże wynik”, a krok 1 dawał ocenę „daleko” bez liczby
    expect(predict.revealAt).toBe('zawezenie');
    expect(stepIndex('zawezenie')).toBeGreaterThan(1);
  });

  for (const seed of SEEDS) {
    it(`ziarno ${seed}: ocena każdego typu 0–100 na stanie po kroku 5; wynik i jego składniki w zestawieniu`, () => {
      const { states, env } = runSteps(lesson, seed);
      const s = states[stepIndex('zawezenie')] as State;
      const c = cells(s.problem, s.alarm);
      const truth = Math.round((100 * c.tp) / c.alarms);
      for (let g = 0; g <= 100; g++) {
        const r = gradePredict(predict, g, s, env);
        const miss = Math.abs(g - truth);
        expect(r.verdictKind, `typ ${g}`).toBe(miss <= 5 ? 'trafione' : miss <= 15 ? 'blisko' : 'daleko');
        expect(r.truthText).toBe(`${truth}% (${c.tp} z ${c.alarms} alarmów)`);
        // komentarz nie powtarza typu ani wyniku — stoją w zestawieniu nad nim
        expect(richToPlain(r.details[0])).not.toContain('Twój typ');
      }
    });
  }

  it('komentarz w kroku 5 do typu; krok 5 sam nie mówi o typie', () => {
    const { states, env } = runSteps(lesson, DEFAULT);
    const s5 = states[stepIndex('zawezenie')];
    const comment = (g: number): string => richToPlain(gradePredict(predict, g, s5, env).details[0]);
    for (const [g, frag] of [
      [95, 'tyle wynosi czułość detektora'],
      [16, 'Trafiłeś'],
      [50, 'Typ był za wysoki o 34 punkty procentowe'],
      [30, 'Typ był za wysoki o 14 punktów procentowych'],
      [100, 'Typ był za wysoki o 84 punkty procentowe'],
      [38, 'Typ był za wysoki o 22 punkty procentowe'],
      [2, 'Typ był za niski o 14 punktów procentowych'],
    ] as Array<[number, string]>) {
      expect(comment(g), `typ ${g}`).toContain(frag);
    }
    // odmiana przy każdym typie 0–100: końcówka 2–4 (bez 12–14) → „punkty procentowe”, inaczej „punktów procentowych”
    for (let g = 0; g <= 100; g++) {
      const m = /za (?:wysoki|niski) o (\d+) (punkty procentowe|punktów procentowych|punkt procentowy)/.exec(comment(g));
      if (!m) continue;
      const n = Number(m[1]);
      expect(n, `typ ${g}`).toBe(Math.abs(g - 16));
      const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
      expect(m[2], `typ ${g}`).toBe(n === 1 ? 'punkt procentowy' : few ? 'punkty procentowe' : 'punktów procentowych');
    }
    expect(stepText('zawezenie', DEFAULT, {}, { [PREDICT_GUESS]: 95 }).why).not.toContain('Twój typ');
    expect(stepText('zawezenie', DEFAULT).why).not.toContain('Twój typ');
    const { views } = runSteps(lesson, DEFAULT, {}, { [PREDICT_GUESS]: 95 });
    expect(labelsOf(views[1]).map((l) => l.text)).toContain('Twój typ: 95%');
    expect(labelsOf(views[stepIndex('zawezenie')]).map((l) => l.text)).toContain('Twój typ: 95%, wynik: 16%');
    expect(labelsOf(views[stepIndex('dlaczego')]).map((l) => l.text)).toContain('Twój typ: 95%, wynik: 16%');
    expect(predict.samples).toEqual({ correct: 16, wrong: 95 });
  });
});

// ───────────────────────────── piaskownica ─────────────────────────────

describe('lekcja 2.7: piaskownica — odczyty i wzory z surowych danych', () => {
  type SB = { n: number; rate: number; sens: number; fpr: number; view: string; problem: Uint8Array; alarm: Uint8Array };
  const demo = lesson.sandbox as Demo<SB>;
  const settings: Params[] = [
    {},
    { n: 100, rate: 0.001, fpr: 0 },
    { n: 100, rate: 0.005 },
    { n: 5000, rate: 0.9, sens: 1, fpr: 0.3 },
    { n: 500, rate: 0.2, sens: 0.5, fpr: 0.005, widok: 'drzewo' },
    { widok: 'tabela', rate: 0.05 },
  ];
  for (const seed of SEEDS) {
    for (const over of settings) {
      it(`ziarno ${seed}, ustawienia ${JSON.stringify(over)}`, () => {
        const params = { ...defaultParams(demo.params), ...over };
        const env = makeEnv(seed, params);
        const s = demo.init(env);
        const w = generateDetector(
          { sessions: params.n as number, problemRate: params.rate as number, sensitivity: params.sens as number, falseAlarmRate: params.fpr as number },
          new Rng(seed, 0),
        );
        expect(Array.from(s.problem)).toEqual(Array.from(w.problem));
        expect(Array.from(s.alarm)).toEqual(Array.from(w.alarms[0]));
        const c = cells(w.problem, w.alarms[0]);
        const f = demo.formulas!(s, env);
        expect(termValues(f[0])).toEqual([params.n, params.rate]);
        expect(f[0].result.value).toBe(c.sick);
        expect(termValues(f[1])).toEqual([c.sick, params.sens]);
        expect(f[1].result.value).toBe(c.tp);
        expect(termValues(f[2])).toEqual([c.healthy, params.fpr]);
        expect(f[2].result.value).toBe(c.fp);
        const r = demo.readouts!(s, env);
        expect(readout(r, /^sesje z problemem/).text).toBe(`${grouped(c.sick)} z ${grouped(c.all)}`);
        expect(readout(r, /^wszystkie alarmy/).text).toBe(`${grouped(c.alarms)} (prawdziwe ${grouped(c.tp)}, fałszywe ${grouped(c.fp)})`);
        if (c.alarms > 0) {
          expect(f).toHaveLength(4);
          expect(termValues(f[3])).toEqual([c.tp, c.tp, c.fp]);
          expect(f[3].result.value).toBeCloseTo(c.tp / c.alarms, 12);
          expect(readout(r, /\(klocki\)/).value).toBeCloseTo(c.tp / c.alarms, 12);
          // „alarmów na jeden prawdziwy” — zwykła liczba, bez liczebnika porządkowego („co 6,2. alarm”)
          const per = readout(r, /^alarmów na jeden prawdziwy/);
          if (c.tp > 0) {
            expect(per.value).toBeCloseTo(c.alarms / c.tp, 12);
            expect(per.text).toBe(String(Math.round((c.alarms / c.tp) * 10) / 10).replace('.', ','));
          } else expect(per.text).toContain('żaden alarm nie jest prawdziwy');
          for (const x of r) expect(x.text, x.label).not.toMatch(/co [\d,]+\./);
          const t = bayes({ prior: params.rate as number, sensitivity: params.sens as number, falseAlarmRate: params.fpr as number }).posterior;
          expect(richToPlain(f[3].note!)).toContain(`${fixed(t * 100, 1)}%`);
        } else {
          // żaden alarm nie zadzwonił: nie ma czego zawężać, wzór na szansę znika, odczyt mówi to słowami
          expect(f).toHaveLength(3);
          expect(readout(r, /\(klocki\)/).text).toContain('żaden alarm nie zadzwonił');
        }
        // uwaga o zaokrąglaniu tylko tam, gdzie iloczyn nie jest liczbą całkowitą
        const product = (params.n as number) * (params.rate as number);
        expect(!!f[0].note, `iloczyn ${product}`).toBe(Math.abs(product - Math.round(product)) > 1e-9);
        const spec = demo.view(s, env);
        expect(blocksOf(spec, 'sesje')).toHaveLength(params.n as number);
        expect(blocksOf(spec, 'rdzenie')).toHaveLength(c.sick);
        expect(blocksOf(spec, 'sesje').filter((b) => b.glow).length + blocksOf(spec, 'rdzenie').filter((b) => b.glow).length).toBe(c.alarms);
        const kinds = (spec.overlays ?? []).map((o) => `${o.kind}:${o.placement}`);
        expect(kinds).toEqual(params.widok === 'drzewo' ? ['tree:full'] : params.widok === 'tabela' ? ['table:full'] : []);
      });
    }
  }

  it('wstęp i tytuł sceny: liczby z ustawień, ten sam zapis procentów co gdzie indziej („5%”, nie „5,0%”)', () => {
    expect(richToPlain(demo.intro!)).toContain('co bardziej pomaga przy częstości 1% — czułość 100% czy fałszywe alarmy 1%; co się dzieje z wynikiem na klockach przy 100 sesjach.');
    // wartości z wstępu da się ustawić suwakami
    const byId = Object.fromEntries(demo.params.map((p) => [p.id, p]));
    expect(byId.rate.values).toContain(0.01);
    expect(byId.n.values).toContain(100);
    expect(byId.sens.max).toBe(1);
    expect(Math.abs(0.01 / byId.fpr.step! - Math.round(0.01 / byId.fpr.step!))).toBeLessThan(1e-9);
    for (const [fpr, text] of [
      [0.05, 'fałszywe alarmy 5%'],
      [0.005, 'fałszywe alarmy 0,5%'],
    ] as Array<[number, string]>) {
      const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), fpr });
      const title = labelsOf(demo.view(demo.init(env), env)).find((l) => l.key === 'tytul')!.text;
      expect(title.endsWith(text), title).toBe(true);
      expect(byId.fpr.format!(fpr)).toBe(text.replace('fałszywe alarmy ', ''));
    }
  });

  it('przy ustawieniach domyślnych to te same klocki co w krokach lekcji', () => {
    const env = makeEnv(DEFAULT, defaultParams(demo.params));
    const s = demo.init(env);
    const { states } = runSteps(lesson, DEFAULT);
    expect(Array.from(s.problem)).toEqual(Array.from((states[0] as State).problem));
    expect(Array.from(s.alarm)).toEqual(Array.from((states[0] as State).alarm));
  });
});

// ───────────────────────────── pułapki ─────────────────────────────

describe('lekcja 2.7: pułapki', () => {
  const trap = (id: string) => lesson.traps.find((t) => t.id === id)!;

  it('są trzy, każda ma kuszącą myśl w cudzysłowie, wyjaśnienie, „na co patrzeć”, pokaz i odnośnik', () => {
    expect(lesson.traps.map((t) => t.id)).toEqual(['czestosc-bazowa', 'odwrocony-warunek', 'wartosc-p']);
    for (const t of lesson.traps) {
      expect(t.claim.startsWith('„') && t.claim.endsWith('”'), t.id).toBe(true);
      expect(t.body.trim(), t.id).not.toBe('');
      expect(t.watch?.trim(), t.id).toBeTruthy();
      expect(t.demo, t.id).toBeDefined();
      expect(t.fix?.lessonId, t.id).toBeTruthy();
      expect(t.demo!.view(t.demo!.init(makeEnv(DEFAULT, defaultParams(t.demo!.params))), makeEnv(DEFAULT, {})).camera.mode, t.id).toBe('ortho');
    }
    expect(trap('wartosc-p').fix?.lessonId).toBe('7.2');
  });

  it('ignorowanie częstości bazowej: na każdym ustawieniu wynik z klocków, krzywa ze wzoru, czułość stoi w miejscu', () => {
    const demo = trap('czestosc-bazowa').demo as Demo<{ rate: number; problem: Uint8Array; alarm: Uint8Array }>;
    const values = demo.params[0].values!;
    let last = -1;
    for (const rate of values) {
      for (const seed of [DEFAULT, 2]) {
        const env = makeEnv(seed, { rate });
        const s = demo.init(env);
        const w = generateDetector({ sessions: 100_000, problemRate: rate }, new Rng(seed, 200));
        expect(Array.from(s.problem.slice(0, 500))).toEqual(Array.from(w.problem.slice(0, 500)));
        const c = cells(w.problem, w.alarms[0]);
        const r = demo.readouts!(s, env);
        expect(readout(r, /^szansa problemu/).value).toBeCloseTo(c.tp / c.alarms, 12);
        expect(readout(r, /prawdziwe \/ fałszywe/).text).toBe(`${grouped(c.tp)} / ${grouped(c.fp)}`);
        const f = demo.formulas!(s, env)[0];
        expect(termValues(f)).toEqual([c.tp, c.alarms]);
        const t = bayes({ prior: rate, sensitivity: SE, falseAlarmRate: FA }).posterior;
        // jeden format wyniku w całym pokazie: poniżej 10% z jednym miejscem („1,9%”), wyżej bez („95%”)
        const pp = (x: number): string => (x < 0.1 ? `${fixed(x * 100, 1)}%` : pct0(x));
        const rateText = rate < 0.01 ? `${fixed(rate * 100, 1)}%` : pct0(rate);
        expect(richToPlain(f.note!)).toContain(`dla częstości ${rateText}: ${pp(t)}.`);
        const shownP = pp(c.tp / c.alarms);
        expect(readout(r, /^szansa problemu/).text).toBe(shownP);
        expect(f.result.text).toBe(shownP);
        const texts = labelsOf(demo.view(s, env)).map((l) => l.text);
        expect(texts).toContain(shownP);
        expect(texts).toContain(`prawdziwe: ${grouped(c.tp)} (${shownP})`);
        // na 100 000 sesjach klocki prawie nie różnią się od wzoru
        expect(Math.abs(c.tp / c.alarms - t)).toBeLessThan(0.002);
        expect(readout(r, /czułość/).value).toBe(SE);
      }
      const t = bayes({ prior: rate, sensitivity: SE, falseAlarmRate: FA }).posterior;
      expect(t).toBeGreaterThan(last);
      last = t;
    }
    // treść: przy 0,1% — 1,9%, przy 50% — 95% (z rachunku); mianownikiem są alarmy, nie wszystkie sesje
    const body = richToPlain(trap('czestosc-bazowa').body);
    const low = fixed(bayes({ prior: 0.001, sensitivity: SE, falseAlarmRate: FA }).posterior * 100, 1);
    expect(body).toContain(`Przy częstości problemu 0,1% prawdziwych jest tylko ${low}% alarmów tego samego detektora, a przy 50% — 95%.`);
    expect(body).not.toMatch(/prawdziwy alarm w [\d,]+% przypadków/);
  });

  it('odwrócenie warunku: licznik wspólny, mianowniki różne; „alarm przy problemie” stoi na 95% przy każdej częstości', () => {
    const demo = trap('odwrocony-warunek').demo as Demo<{ rate: number; problem: Uint8Array; alarm: Uint8Array }>;
    for (const rate of demo.params[0].values!) {
      for (const seed of SEEDS) {
        const env = makeEnv(seed, { rate });
        const s = demo.init(env);
        const w = world(seed, { problemRate: rate, scans: 1 });
        expect(Array.from(s.alarm)).toEqual(Array.from(w.alarms[0]));
        const c = cells(w.problem, w.alarms[0]);
        const [a, b] = demo.formulas!(s, env);
        expect(termValues(a)).toEqual([c.tp, c.sick]);
        expect(termValues(b)).toEqual([c.tp, c.alarms]);
        expect(a.result.text, `${rate}`).toBe('95%');
        expect(b.result.text).toBe(pct0(c.tp / c.alarms));
        const labels = labelsOf(demo.view(s, env)).map((l) => l.text);
        expect(labels).toContain(`alarm: ${c.tp} z ${grouped(c.sick)} = 95%`);
        expect(labels).toContain(`problem: ${c.tp} z ${grouped(c.alarms)} = ${pct0(c.tp / c.alarms)}`);
        // „inny mianownik” tylko wtedy, gdy mianowniki naprawdę są różne
        const same = c.sick === c.alarms;
        expect(same, `${rate}`).toBe(rate === 0.5);
        const common = labels.find((l) => l.startsWith('ten sam licznik'))!;
        expect(common.includes('inny mianownik'), `${rate}`).toBe(!same);
        expect(common.includes('i ten sam mianownik'), `${rate}`).toBe(same);
        expect(b.note!.includes('mianownik inny'), `${rate}`).toBe(!same);
      }
    }
    // „na co patrzeć”: zrównanie przy częstości FPR / (FPR + 1 − czułość) = 50%
    const watch = richToPlain(trap('odwrocony-warunek').watch!);
    expect(FA / (FA + 1 - SE)).toBeCloseTo(0.5, 12);
    expect(watch).toContain('Zrównują się dopiero przy częstości 50%');
    expect(watch).not.toContain('szczególnych przypadkach');
  });

  it('wartość p: wśród wyników istotnych udział zmian bez efektu — z surowych danych; przy 10% działających to 36%, nie 5%', () => {
    const demo = trap('wartosc-p').demo as Demo<{ share: number; works: Uint8Array; significant: Uint8Array }>;
    for (const share of demo.params[0].values!) {
      for (const seed of SEEDS) {
        const env = makeEnv(seed, { share });
        const s = demo.init(env);
        const w = generateDetector({ sessions: 1000, problemRate: share, sensitivity: 0.8, falseAlarmRate: 0.05 }, new Rng(seed, 400));
        expect(Array.from(s.works)).toEqual(Array.from(w.problem));
        expect(Array.from(s.significant)).toEqual(Array.from(w.alarms[0]));
        const c = cells(w.problem, w.alarms[0]);
        const f = demo.formulas!(s, env)[0];
        expect(termValues(f)).toEqual([c.fp, c.alarms]);
        expect(f.result.value).toBeCloseTo(c.fp / c.alarms, 12);
      }
    }
    const env = makeEnv(DEFAULT, { share: 0.1 });
    expect(demo.formulas!(demo.init(env), env)[0].result.text).toBe('36%');
    const body = richToPlain(trap('wartosc-p').body);
    expect(body).toContain('aż 36% istotnych wyników jest fałszywych — 7,2 raza więcej niż 5%');
    // wartość p: wynik CO NAJMNIEJ tak skrajny — tak samo jak w słowniku
    expect(body).toContain('wynik co najmniej tak skrajny jak ten wychodziłby w 3% przypadków');
    expect(findTerm('wartość p')!.definition).toContain('co najmniej tak skrajny');
    expect(richToPlain(trap('wartosc-p').claim)).toContain('p = 0,03');
    // bez niewyjaśnionej „hipotezy”
    for (const t of lesson.traps) for (const text of [t.title, t.claim, t.body, t.watch ?? '']) expect(text, t.id).not.toMatch(/hipotez/);
    expect(trap('wartosc-p').title).toBe('Wartość p to nie szansa, że zmiana nic nie dała');
  });
});

// ───────────────────────────── zadania ─────────────────────────────

describe('lekcja 2.7: zadania', () => {
  const task = <T>(id: string): T => lesson.tasks.find((t) => t.id === id) as unknown as T;

  it('jest ich pięć, w rodzajach z planu, każde z trzema podpowiedziami; trzecia to pełny rachunek', () => {
    expect(lesson.tasks.map((t) => t.kind)).toEqual(['liczbowe', 'manipulacja', 'wybor', 'znajdz-blad', 'studium']);
    for (const t of lesson.tasks) {
      expect(t.hints).toHaveLength(3);
      expect(t.hints[2].length, t.id).toBeGreaterThan(t.hints[0].length * 0.6);
    }
  });

  it('zadanie 1: problem 2%, czułość 90%, fałszywe 3% — klucz z prob.ts i z rachunku na 10 000 sesji', () => {
    const t = task<NumericTask>('2.7-z1');
    const key = bayes({ prior: 0.02, sensitivity: 0.9, falseAlarmRate: 0.03 }).posterior;
    expect(t.answer).toBeCloseTo(key, 12);
    // 10 000 sesji: 200 z problemem → 180 prawdziwych alarmów; 9 800 zdrowych → 294 fałszywe
    expect(t.answer).toBeCloseTo(180 / 474, 12);
    for (const good of ['0,38', '38%', '180/474', '0.38']) expect(gradeTask(t, good).correct, good).toBe(true);
    for (const bad of ['90%', '0,9', '0,02', '18%', '0,6']) expect(gradeTask(t, bad).correct, bad).toBe(false);
    const hint = richToPlain(t.hints[2]);
    expect(hint).toContain('prawdziwe alarmy = 200 × 0,9 = 180');
    expect(hint).toContain(`fałszywe alarmy = ${grouped(9800)} × 0,03 = 294`);
    expect(hint).toContain('= 180 / 474 = 0,380');
  });

  describe('zadanie 2: największy odsetek fałszywych alarmów, przy którym 4 na 5 alarmów są prawdziwe', () => {
    const t = task<ManipulationTask>('2.7-z2');
    type Z2 = { fpr: number; problem: Uint8Array; alarm: Uint8Array; tpBySetting: number[]; fpBySetting: number[] };
    const demo = t.demo as Demo<Z2>;
    const slider = demo.params[0];
    const settings: number[] = [];
    for (let k = Math.round(slider.min! / slider.step!); k <= Math.round(slider.max! / slider.step!); k++) settings.push(Number((k * slider.step!).toFixed(6)));
    const enough = (tp: number, fp: number): boolean => 5 * tp >= 4 * (tp + fp);

    it('próg dokładny 0,24% leży między 0,2% a 0,3%; krok suwaka 0,1% daje jednoznaczną odpowiedź 0,2%', () => {
      const exact = (0.01 * 0.95) / (4 * 0.99);
      expect(exact).toBeCloseTo(0.002399, 6);
      expect(slider.step).toBeCloseTo(0.001, 12);
      // wzór Bayesa i klocki zgadzają się po obu stronach odpowiedzi
      expect(bayes({ prior: 0.01, sensitivity: 0.95, falseAlarmRate: 0.002 }).posterior).toBeGreaterThanOrEqual(0.8);
      expect(bayes({ prior: 0.01, sensitivity: 0.95, falseAlarmRate: 0.003 }).posterior).toBeLessThan(0.8);
      expect(enough(19, Math.floor(1980 * 0.002 + 0.5))).toBe(true);
      expect(enough(19, Math.floor(1980 * 0.003 + 0.5))).toBe(false);
      expect(t.samples.correct).toEqual({ fpr: 0.002 });
      expect(richToPlain(t.explanation)).toContain('0,0024, czyli 0,24%');
      const hint = richToPlain(t.hints[2]);
      // jedno miejsce po przecinku, jak w odczycie i statusie zadania („82,6%"), a nie „83%"
      expect(hint).toContain(`${grouped(1980)} × 0,002 = 3,96, czyli 4 — dobrze (19 / 23 = 82,6%)`);
      expect(hint).toContain(`${grouped(1980)} × 0,003 = 5,94, czyli 6 — za dużo (19 / 25 = 76,0%)`);
    });

    for (const seed of SEEDS) {
      it(`ziarno ${seed}: zaliczone jest dokładnie jedno ustawienie — największe spełniające warunek; status prawdziwy wszędzie`, () => {
        const counts = settings.map((v) => {
          const w = world(seed, { falseAlarmRate: v, scans: 1 }, 500);
          return cells(w.problem, w.alarms[0]);
        });
        const okAt = settings.map((_, k) => enough(counts[k].tp, counts[k].fp));
        const best = settings.filter((_, k) => okAt[k]).pop();
        expect(best).toBe(0.002);
        for (let k = 0; k < settings.length; k++) {
          const env = makeEnv(seed, { fpr: settings[k] });
          const s = demo.init(env);
          expect(s.tpBySetting).toEqual(counts.map((c) => c.tp));
          expect(s.fpBySetting).toEqual(counts.map((c) => c.fp));
          const r = gradeManipulation(t, s, env);
          expect(r.ok, `${settings[k]}`).toBe(settings[k] === best);
          const status = richToPlain(r.status);
          expect(status).toContain(`${counts[k].tp} prawdziwych na ${counts[k].alarms} alarm`);
          if (!okAt[k]) {
            expect(status).toContain('za mało');
            const higherOk = okAt.some((ok, j) => j > k && ok);
            expect(status.includes('Zmniejsz'), `${settings[k]}`).toBe(!higherOk);
          } else if (settings[k] !== best) expect(status).toContain('Przesuń suwak wyżej');
          else expect(status).toContain('To największy odsetek');
          // scena: kwadraty to dokładnie sesje z alarmem
          const spec = demo.view(s, env);
          expect(blocksOf(spec, 'alarmy')).toHaveLength(counts[k].alarms);
          // odczyty nie zdradzają rachunku z podpowiedzi („fałszywych może być najwyżej …”)
          expect(demo.readouts!(s, env).map((x) => x.label)).toEqual(['prawdziwe / fałszywe alarmy', 'prawdziwe wśród wszystkich alarmów']);
        }
      }, LESSON_TEST_TIMEOUT);
    }

    it('nawrót: gdy przy większym odsetku warunek był spełniony, a przy bieżącym nie, status nie każe zmniejszać', () => {
      const s: Z2 = { ...demo.init(makeEnv(DEFAULT, { fpr: 0.004 })) };
      const tp = s.tpBySetting.slice();
      const fp = s.fpBySetting.slice();
      // sztuczny świat: przy 0,4% za dużo fałszywych, przy 0,5% znów mało (los)
      fp[settings.indexOf(0.005)] = 1;
      const env = makeEnv(DEFAULT, { fpr: 0.004 });
      const status = richToPlain(gradeManipulation(t, { ...s, tpBySetting: tp, fpBySetting: fp }, env).status);
      expect(status).toContain('za mało');
      expect(status).not.toContain('Zmniejsz');
      expect(status).toContain('Przy większym odsetku warunek już był spełniony');
    });
  });

  it('zadanie 3: wybór liczony na 10 000 sesjach; każda błędna opcja: „Kusi, bo… Ale…”', () => {
    const t = task<ChoiceTask>('2.7-z3');
    const nf = (sens: number, fpr: number) => naturalFrequencies({ n: 10_000, prior: 0.01, sensitivity: sens, falseAlarmRate: fpr });
    const base = nf(0.95, 0.05);
    const a = nf(0.99, 0.05);
    const b = nf(0.95, 0.01);
    expect([base.truePositives, base.falsePositives, a.truePositives, a.falsePositives, b.truePositives, b.falsePositives]).toEqual([95, 495, 99, 495, 95, 99]);
    expect(b.posterior).toBeGreaterThan(a.posterior);
    const right = t.options.filter((o) => o.correct);
    expect(right.map((o) => o.id)).toEqual(['falszywe']);
    expect(richToPlain(right[0].why)).toContain(`95 / 194 = ${fixed(b.posterior * 100, 1)}%`);
    expect(richToPlain(t.options.find((o) => o.id === 'czulosc')!.why)).toContain(`99 / 594 = ${fixed(a.posterior * 100, 1)}% zamiast ${fixed(base.posterior * 100, 1)}%`);
    for (const o of t.options.filter((x) => !x.correct)) {
      expect(o.why.startsWith('Kusi, bo'), o.id).toBe(true);
      expect(o.why, o.id).toContain('Ale');
      expect(gradeTask(t, [o.id]).correct).toBe(false);
    }
    expect(gradeTask(t, ['falszywe']).correct).toBe(true);
    // treść: 16% to udział wśród ALARMÓW, nie wśród wszystkich sesji
    expect(richToPlain(t.prompt)).toContain(`prawdziwych jest tylko ${pct0(base.posterior)} jego alarmów`);
    expect(richToPlain(t.prompt)).not.toMatch(/prawdziwy alarm w [\d,]+% przypadków/);
    const zadna = richToPlain(t.options.find((o) => o.id === 'zadna')!.why);
    expect(zadna).toContain(`prawdziwych jest ${pct0(b.posterior)} alarmów — mniej więcej jeden na ${Math.round(1 / b.posterior)}, a nie jeden na ${Math.round(1 / base.posterior)}.`);
    // odmiana przy liczbach liczonych: 4 → „punkty”, „prawdziwe alarmy”
    expect(richToPlain(t.options.find((o) => o.id === 'tak-samo')!.text)).toContain('o 4 punkty procentowe');
    const same = richToPlain(t.options.find((o) => o.id === 'tak-samo')!.why);
    expect(same).toContain('4 punkty czułości');
    expect(same).toContain(`(+${a.truePositives - base.truePositives} prawdziwe alarmy)`);
    expect(same).toContain('to spadek 5 razy');
  });

  it('zadanie 1: detektor problemów z wydajnością (ten sam rodzaj problemu co w lekcji)', () => {
    const t = task<NumericTask>('2.7-z1');
    expect(richToPlain(t.prompt)).toMatch(/^Inny detektor problemów z wydajnością łapie 90% sesji z prawdziwym problemem/);
    expect(richToPlain(t.prompt)).not.toMatch(/przycię/);
  });

  it('zadanie 4: błędne są fragmenty 2, 3 i 4; liczby z rachunku', () => {
    const t = task<FindErrorTask>('2.7-z4');
    expect(t.segments.filter((s) => s.isError).map((s) => s.id)).toEqual(['s2', 's3', 's4']);
    expect(gradeTask(t, ['s2', 's3', 's4']).correct).toBe(true);
    expect(gradeTask(t, ['s2']).correct).toBe(false);
    expect(gradeTask(t, ['s1', 's2', 's3', 's4']).correct).toBe(false);
    const text = t.segments.map((s) => s.text).join(' ');
    expect(text).toContain('zadzwonił 118 razy');
    // 0,95 × 118 = 112,1 → „około 112” — więcej niż wszystkich sesji z problemem (20)
    expect(text).toContain(`około ${Math.round(0.95 * 118)} z tych 118`);
    expect(richToPlain(t.correctReasoning)).toContain('19 / 118 ≈ 16%. Mniej więcej jeden alarm na 6 jest prawdziwy.');
    // porównanie z częstą wersją problemu: 50% (najwyższa częstość z kroku 7) — z rachunku
    const s4 = richToPlain(t.segments.find((s) => s.id === 's4')!.why);
    expect(s4).toContain(`a przy problemie w 50% sesji — ${pct0(bayes({ prior: 0.5, sensitivity: SE, falseAlarmRate: FA }).posterior)}`);
  });

  describe('zadanie 5: studium — doba z detektorem', () => {
    const t = task<CaseStudyTask>('2.7-z5');
    it('cztery etapy po kolei; klucze z rachunku (50 × 24, × 5%, 1 − 0,95^50)', () => {
      expect(t.stages.map((s) => s.kind)).toEqual(['liczbowe', 'liczbowe', 'liczbowe', 'wybor']);
      const [a, b, c, d] = t.stages as [NumericTask, NumericTask, NumericTask, ChoiceTask];
      expect(a.answer).toBe(50 * 24);
      expect(b.answer).toBeCloseTo(1200 * 0.05, 9);
      expect(c.answer).toBeCloseTo(1 - 0.95 ** 50, 12);
      expect(c.answer).toBeCloseTo(probAtLeastOnce(0.05, 50), 12);
      expect(gradeTask(a, '1200').correct).toBe(true);
      expect(gradeTask(a, '74').correct).toBe(false);
      expect(gradeTask(b, '60').correct).toBe(true);
      expect(gradeTask(b, '3').correct).toBe(false);
      expect(gradeTask(c, '92%').correct).toBe(true);
      expect(gradeTask(c, '5%').correct).toBe(false);
      expect(d.options.filter((o) => o.correct).map((o) => o.id)).toEqual(['szum']);
      for (const o of d.options.filter((x) => !x.correct)) expect(o.why.startsWith('Kusi, bo'), o.id).toBe(true);
      expect(richToPlain(c.hints[2])).toContain(`0,95 do potęgi 50 = ${fixed(0.95 ** 50, 3)}`);
      expect(richToPlain(t.explanation)).toContain('lekcja 7.8');
      expect(richToPlain(t.explanation)).toContain('średnio 2,5 strefy');
    });
  });
});

// ───────────────────────────── animacje ─────────────────────────────

describe('lekcja 2.7: animacje kroków', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, { [PREDICT_GUESS]: 95 });
  const glowCount = (spec: SceneSpec): number => [...blocksOf(spec, 'sesje'), ...blocksOf(spec, 'rdzenie')].filter((b) => b.glow).length;

  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    const frame = step.animate.frame;

    it(`krok ${step.id}: klatka t = 0 to obraz sprzed kroku, t = 1 — obraz po kroku`, () => {
      expect(frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
      expect(frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    });

    it(`krok ${step.id}: tuż przy końcach klocki stoją prawie tam, gdzie w obrazach kroków`, () => {
      for (const [t, target] of [
        [0.002, views[k]],
        [0.998, views[k + 1]],
      ] as Array<[number, SceneSpec]>) {
        const got = new Map(blocksOf(frame(states[k], states[k + 1], t, env), 'sesje').map((b) => [String(b.key), b] as const));
        let compared = 0;
        for (const it of blocksOf(target, 'sesje')) {
          const g = got.get(String(it.key));
          if (!g) continue;
          compared += 1;
          expect(Math.hypot(g.pos[0] - it.pos[0], g.pos[1] - it.pos[1], g.pos[2] - it.pos[2]), `t = ${t}, klocek ${it.key}`).toBeLessThan(0.1);
        }
        expect(compared, `t = ${t}`).toBeGreaterThan(blocksOf(target, 'sesje').length * 0.9);
      }
    });
  });

  it('kroki 3 i 4: skaner jedzie w prawo, lampek przybywa, a liczby w podpisach rosną razem z nimi', () => {
    for (const id of ['skan-chore', 'skan-zdrowe']) {
      const k = stepIndex(id);
      const frame = lesson.steps[k - 1].animate!.frame;
      let lastLit = -1;
      let lastX = -Infinity;
      for (let i = 1; i < 40; i++) {
        const spec = frame(states[k - 1], states[k], i / 40, env);
        const scanner = spec.actors.find((a) => a.id === 'skaner');
        expect(scanner?.kind).toBe('plane');
        const x = scanner!.kind === 'plane' ? scanner!.center[0] : NaN;
        expect(x).toBeGreaterThan(lastX);
        lastX = x;
        const lit = glowCount(spec);
        expect(lit, `${id}, t = ${i / 40}`).toBeGreaterThanOrEqual(lastLit);
        lastLit = lit;
        // lampki zapalają się tylko za skanerem (nowe w tym kroku)
        const all = [...blocksOf(spec, 'sesje'), ...blocksOf(spec, 'rdzenie')];
        for (const b of all) if (b.glow && (id === 'skan-chore' || blocksOf(spec, 'rdzenie').every((r) => r.key !== b.key))) expect(b.pos[0]).toBeLessThanOrEqual(x + 1e-9);
        const labels = labelsOf(spec).map((l) => l.text);
        const tp = all.filter((b) => b.glow && blocksOf(spec, 'rdzenie').includes(b)).length;
        expect(labels).toContain(`prawdziwe alarmy: ${tp}`);
      }
      expect(glowCount(views[k])).toBe(id === 'skan-chore' ? 19 : 118);
    }
  });

  it('krok 8: podczas drugiego skanu lampek ubywa, potem zostają tylko sesje z dwoma alarmami', () => {
    const k = stepIndex('drugi');
    const frame = lesson.steps[k - 1].animate!.frame;
    let last = Infinity;
    for (let i = 1; i < 40; i++) {
      const lit = glowCount(frame(states[k - 1], states[k], i / 40, env));
      expect(lit).toBeLessThanOrEqual(last);
      last = lit;
    }
    expect(glowCount(views[k])).toBe(23);
  });

  it('kroki 3, 4, 5 i 8 mają animację; pozostałe korzystają z płynnego przejścia silnika', () => {
    expect(lesson.steps.map((s) => !!s.animate)).toEqual([false, false, true, true, true, false, false, true, false]);
    expect(lesson.steps.map((s) => s.controls ?? [])).toEqual([[], [], [], [], [], [], ['rate'], [], []]);
  });
});

// ───────────────────────────── układ podpisów w kadrze ─────────────────────────────

/** Rzut punktu sceny na piksele obszaru W × H — ten sam rachunek co w src/engine/stage.ts (kamera z viewWidth). */
function project(cam: CameraSpec, p: Vec3, W: number, H: number): [number, number] {
  const aspect = W / H;
  if (cam.mode === 'ortho') {
    const vh = Math.max(cam.viewHeight ?? 12, (cam.viewWidth ?? 0) / aspect);
    return [W / 2 + ((p[0] - cam.target[0]) / (vh * aspect)) * W, H / 2 - ((p[1] - cam.target[1]) / vh) * H];
  }
  const fov = ((cam.fov ?? 40) * Math.PI) / 180;
  const t = cam.target;
  let pos = cam.position.slice() as Vec3;
  const dist = Math.hypot(pos[0] - t[0], pos[1] - t[1], pos[2] - t[2]);
  const visible = 2 * dist * Math.tan(fov / 2) * aspect;
  if (cam.viewWidth && visible < cam.viewWidth) pos = pos.map((v, i) => t[i] + (v - t[i]) * (cam.viewWidth! / visible)) as Vec3;
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a: Vec3): Vec3 => {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const f = norm(sub(t, pos));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const d = sub(p, pos);
  const th = Math.tan(fov / 2);
  return [((dot(d, r) / (dot(d, f) * th * aspect) + 1) / 2) * W, ((1 - dot(d, u) / (dot(d, f) * th)) / 2) * H];
}

/** Przybliżony prostokąt podpisu w pikselach (szerokość z liczby znaków i stylu, wysokość jednej linii). */
function labelBox(l: LabelItem, at: [number, number]): [number, number, number, number] {
  const perChar = l.style === 'value' ? 8.6 : l.style === 'title' ? 8.2 : l.style === 'muted' ? 6.6 : 7.2;
  const w = l.text.length * perChar + 10;
  const h = 20;
  const [x, y] = at;
  switch (l.anchor ?? 'center') {
    case 'left':
      return [x + 4, y - h / 2, x + 4 + w, y + h / 2];
    case 'right':
      return [x - 4 - w, y - h / 2, x - 4, y + h / 2];
    case 'bottom':
      return [x - w / 2, y - 3 - h, x + w / 2, y - 3];
    case 'top':
      return [x - w / 2, y + 3, x + w / 2, y + 3 + h];
    default:
      return [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
  }
}

function expectLayout(spec: SceneSpec, W: number, H: number, where: string, reserved: Array<[number, number, number, number]> = []): void {
  const boxes = labelsOf(spec).map((l) => ({ l, b: labelBox(l, project(spec.camera, l.pos, W, H)) }));
  for (const { l, b } of boxes) {
    expect(b[0], `${where}: „${l.text}” wychodzi w lewo`).toBeGreaterThanOrEqual(2);
    expect(b[2], `${where}: „${l.text}” wychodzi w prawo`).toBeLessThanOrEqual(W - 2);
    expect(b[1], `${where}: „${l.text}” wychodzi w górę`).toBeGreaterThanOrEqual(2);
    expect(b[3], `${where}: „${l.text}” wychodzi w dół`).toBeLessThanOrEqual(H - 2);
    for (const r of reserved) {
      const hit = b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1];
      expect(hit, `${where}: „${l.text}” wchodzi pod panel w rogu`).toBe(false);
    }
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i].b, boxes[j].b];
      const overlap = a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
      expect(overlap, `${where}: „${boxes[i].l.text}” nachodzi na „${boxes[j].l.text}”`).toBe(false);
    }
  }
}

describe('lekcja 2.7: podpisy mieszczą się w kadrze i nie nachodzą na siebie (rachunek w pikselach)', () => {
  const STEPS = { w: 684, h: 631 };
  const TRAPS = { w: 667, h: 450 };
  const TASKS = { w: 624, h: 470 };
  /** Panel w prawym górnym rogu (tabela 2×2 w kroku 6): ok. 370 × 160 px. */
  const CORNER: [number, number, number, number] = [STEPS.w - 380, 0, STEPS.w, 170];

  it('kroki: wszystkie obrazy i klatki animacji, z typem i bez, także suwak na skrajach', () => {
    for (const answers of [{}, { [PREDICT_GUESS]: 95 }]) {
      for (const params of [{}, { rate: 0.5 }, { rate: 0.37 }] as Params[]) {
        const { states, env, views } = runSteps(lesson, DEFAULT, params, answers);
        views.forEach((v, k) => expectLayout(v, STEPS.w, STEPS.h, `pozycja ${k}`, v.overlays?.some((o) => (o.placement ?? 'corner') === 'corner') ? [CORNER] : []));
        lesson.steps.forEach((step, k) => {
          if (!step.animate) return;
          for (const t of [0.1, 0.3, 0.45, 0.6, 0.8, 0.95]) expectLayout(step.animate.frame(states[k], states[k + 1], t, env), STEPS.w, STEPS.h, `krok ${step.id}, t = ${t}`);
        });
      }
    }
  });

  it('piaskownica na ustawieniach skrajnych', () => {
    const demo = lesson.sandbox;
    for (const over of [{}, { n: 100, rate: 0.001 }, { n: 5000, rate: 0.9, sens: 0.5, fpr: 0.3 }, { rate: 0.002, fpr: 0.005 }] as Params[]) {
      const env = makeEnv(DEFAULT, { ...defaultParams(demo.params), ...over });
      expectLayout(demo.view(demo.init(env), env), STEPS.w, STEPS.h, `piaskownica ${JSON.stringify(over)}`);
    }
  });

  it('pułapki i zadanie 2 na każdym ustawieniu suwaka', () => {
    for (const t of lesson.traps) {
      const p = t.demo!.params[0];
      for (const v of p.values!) {
        const env = makeEnv(DEFAULT, { [p.id]: v });
        expectLayout(t.demo!.view(t.demo!.init(env), env), TRAPS.w, TRAPS.h, `pułapka ${t.id}, ${v}`);
      }
    }
    const z2 = lesson.tasks.find((t) => t.id === '2.7-z2') as ManipulationTask;
    for (const v of [0.001, 0.002, 0.01, 0.025, 0.05]) {
      const env = makeEnv(DEFAULT, { fpr: v });
      expectLayout(z2.demo.view(z2.demo.init(env), env), TASKS.w, TASKS.h, `zadanie 2, ${v}`);
    }
  });

  it('siatka 2000 klocków mieści się w kadrze kroków', () => {
    const { views } = runSteps(lesson, DEFAULT);
    for (const b of blocksOf(views[0], 'sesje')) {
      const [x, y] = project(views[0].camera, b.pos, STEPS.w, STEPS.h);
      expect(x).toBeGreaterThan(5);
      expect(x).toBeLessThan(STEPS.w - 5);
      expect(y).toBeGreaterThan(5);
      expect(y).toBeLessThan(STEPS.h - 5);
    }
  });
});

// ───────────────────────────── teksty, słownik, ściąga ─────────────────────────────

describe('lekcja 2.7: teksty, słownik i ściąga', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, { [PREDICT_GUESS]: 95 });
  const texts: string[] = [resolveText(lesson.question, states[0], env)];
  lesson.steps.forEach((step, k) => {
    texts.push(resolveText(step.what, states[k + 1], env), resolveText(step.why, states[k + 1], env), step.title);
    for (const f of step.formulas?.(states[k + 1], env) ?? []) if (f.note) texts.push(f.note);
    if (step.predict) texts.push(step.predict.prompt, step.predict.explanation, ...step.predict.hints);
  });
  if (lesson.sandbox.intro) texts.push(lesson.sandbox.intro);
  for (const t of lesson.traps) texts.push(t.claim, t.body, t.watch ?? '', t.fix?.text ?? '', t.demo?.intro ?? '');
  const allTasks = lesson.tasks.flatMap((t) => (t.kind === 'studium' ? [t, ...t.stages] : [t]));
  for (const t of allTasks) {
    texts.push(t.prompt, t.explanation, ...t.hints);
    if (t.kind === 'wybor') for (const o of t.options) texts.push(o.text, o.why);
    if (t.kind === 'znajdz-blad') texts.push(t.context ?? '', t.correctReasoning, ...t.segments.flatMap((s) => [s.text, s.why]));
    if (t.kind === 'liczbowe') texts.push(...t.solution);
    if (t.kind === 'studium') texts.push(t.intro);
  }

  it('każdy odnośnik [[termin]] prowadzi do hasła w słowniku; terminy lekcji są podlinkowane', () => {
    const used = new Set<string>();
    for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) used.add(m[1]);
    for (const id of used) expect(findTerm(id), `brak hasła „${id}” w słowniku`).toBeDefined();
    for (const id of ['częstości naturalne', 'częstość bazowa', 'czułość', 'odsetek fałszywych alarmów', 'prawdziwy alarm', 'fałszywy alarm', 'prawdopodobieństwo warunkowe', 'wartość predykcyjna dodatnia', 'wzór Bayesa', 'aktualizacja przekonania', 'wartość p']) {
      expect(used.has(id), `termin „${id}” powinien być podlinkowany`).toBe(true);
      expect(findTerm(id)?.lessons, id).toContain('2.7');
    }
  });

  it('pierwsze użycie terminu ma nazwę angielską w nawiasie', () => {
    const all = texts.join('\n');
    for (const [id, en] of [
      ['czułość', 'sensitivity'],
      ['częstość bazowa', 'base rate'],
      ['odsetek fałszywych alarmów', 'false positive rate'],
      ['wartość predykcyjna dodatnia', 'positive predictive value'],
      ['wzór Bayesa', "Bayes' theorem"],
    ]) {
      expect(all, id).toMatch(new RegExp(`\\[\\[${id}(\\|[^\\]]*)?\\]\\] \\(${en.replace(/'/g, "'")}\\)`));
    }
  });

  it('bez wykrzykników, zwrotów-wypełniaczy, monet, urn i kostek', () => {
    for (const text of texts) {
      expect(text, text.slice(0, 60)).not.toMatch(/!/);
      expect(text.toLowerCase(), text.slice(0, 60)).not.toMatch(/warto zauważyć|kluczowe jest|należy podkreślić/);
      const words = text.toLowerCase().split(/[^a-ząćęłńóśźż]+/);
      expect(words.filter((w) => /^(monet|kostk)/.test(w) || /^(urn[ayęąo]?|urnie|urnach|kość|kości|kośćmi)$/.test(w)), text.slice(0, 60)).toEqual([]);
    }
  });

  it('liczby pisane słownie i numery kroków nie są wpisane ręcznie; bez zwrotów z listy zakazanych', () => {
    for (const text of texts) {
      const plain = richToPlain(text);
      expect(plain, plain.slice(0, 60)).not.toMatch(/co (drugi|trzeci|szósty)|jedna bez lampki|na każdych|[Kk]luczow/);
    }
    // każde „krok N” / „kroki N–M” w tekstach wskazuje na krok o właściwej treści
    const all = texts.map((t) => richToPlain(t)).join('\n');
    expect(all).toContain(`kroki ${stepIndex('problemy')}–${stepIndex('zawezenie')}`);
    expect(all).toContain(`wzór z kroku ${stepIndex('wzor')}`);
    expect(all).toContain(`To wynik z kroku ${stepIndex('zawezenie')}.`);
    expect(all).toContain(`ta sama tabela co w kroku ${stepIndex('dlaczego')}`);
    expect(lesson.steps[stepIndex('wzor') - 1].title).toBe('Jeden wzór');
    expect(lesson.steps[stepIndex('dlaczego') - 1].title).toBe('Dlaczego tak mało');
    const z5 = lesson.tasks.find((t) => t.id === '2.7-z5') as CaseStudyTask;
    const szum = (z5.stages[3] as ChoiceTask).options.find((o) => o.id === 'szum')!;
    expect(richToPlain(szum.why)).toContain(`drugi niezależny alarm z kroku ${stepIndex('drugi')}`);
  });

  it('krok 9 „Po co”: mianownik słownie w całości, „1 − częstość” wyjaśnione, powód jednego wzoru', () => {
    const why = all9();
    expect(why).toContain('W mianowniku wszystkie alarmy, czyli prawdziwe plus fałszywe: częstość problemu × czułość + (1 − częstość problemu) × odsetek fałszywych alarmów.');
    expect(why).toContain('„1 − częstość problemu” to część sesji bez problemu.');
    expect(why).toContain('Gdy licznik i mianownik pomnożysz przez 2 000, dostaniesz liczby klocków: 19 i 118.'.replace('2 000', grouped(2000)));
    expect(why).toContain('Po co jeden wzór:');
    function all9(): string {
      return stepText('wzor', DEFAULT).why;
    }
  });

  it('krok 7 wprowadza „wiarygodność alarmu” jako krótką nazwę szansy problemu pod warunkiem alarmu', () => {
    expect(stepText('suwak', DEFAULT).why).toContain('wiarygodność alarmu — tak będziemy krótko nazywać szansę problemu pod warunkiem alarmu');
  });

  it('słownik: przykład w haśle „częstości naturalne” liczony z danych lekcji', () => {
    const nf = naturalFrequencies({ n: N, prior: P, sensitivity: SE, falseAlarmRate: FA });
    // bez ułamków w definicji („0,0095 / 0,059” było niezrozumiałe bez matematyki)
    expect(findTerm('częstości naturalne')!.definition).toContain(`na przykład „${nf.truePositives} z ${nf.alarms} alarmów” zamiast małych ułamków.`);
  });

  it('kolory sceny: tylko paleta niebieski/pomarańczowy (bez czerwonego i zielonego)', () => {
    const { views } = runSteps(lesson, DEFAULT);
    const json = JSON.stringify([views, lesson.traps.map((t) => t.demo!.view(t.demo!.init(makeEnv(DEFAULT, defaultParams(t.demo!.params))), makeEnv(DEFAULT, {})))]);
    expect(json).not.toMatch(/"#[0-9a-fA-F]{6}"/);
    expect(json).not.toMatch(/"(red|green)"/);
  });

  it('ściąga: wzory słowne, symbole z objaśnieniem, terminy, trzy języki kodu, odnośniki', () => {
    const sheet = lesson.sheet;
    expect(sheet.words.map((w) => w.name)).toEqual(expect.arrayContaining(['prawdziwe alarmy', 'fałszywe alarmy', 'wzór Bayesa (jeden wzór)']));
    expect(sheet.words.find((w) => w.name === 'wzór Bayesa (jeden wzór)')!.formula).toBe(
      '(częstość problemu × czułość) / (częstość problemu × czułość + (1 − częstość problemu) × odsetek fałszywych alarmów)',
    );
    for (const s of sheet.symbols ?? []) expect(s.words.length).toBeGreaterThan(30);
    expect(sheet.english.map((e) => e.en)).toEqual(expect.arrayContaining(['sensitivity (true positive rate, recall)', 'false positive rate', 'base rate (prevalence)', 'positive predictive value (precision)']));
    expect(sheet.sql.map((s) => s.code).join('\n')).toContain('COUNTIF(problem AND alarm)');
    expect(sheet.sql.map((s) => s.code).join('\n')).toContain('SAFE_DIVIDE');
    for (const id of ['2.4', '2.6', '7.2', '7.8']) expect(sheet.links.map((l) => l.lessonId), id).toContain(id);
    for (const s of [...sheet.python, ...sheet.sql, ...sheet.csharp!]) {
      expect(s.code, s.title).not.toMatch(/\t/);
      expect(s.code, s.title).not.toMatch(/[ ]+$/m);
    }
    // wyniki wpisane w uwagach do kodu zgadzają się z rachunkiem
    const notes = sheet.python.map((s) => s.note ?? '').join(' ');
    const r = (p: number): number => bayes({ prior: p, sensitivity: 0.95, falseAlarmRate: 0.05 }).posterior;
    expect(notes).toContain(`${fixed(r(0.01), 3)} / ${fixed(r(0.1), 3)} / ${fixed(r(0.5), 3)}`);
    expect(notes).toContain(`po dwóch alarmach ${fixed(r(r(0.01)), 3)}`);
    expect(notes).toContain(`szansa ${fixed(1 - 0.95 ** 50, 3)}`);
    expect(notes).toContain(`Wynik: ${grouped(1200)} sprawdzeń, średnio 60 fałszywych alarmów`);
    // notka do pandas opisuje tabelę, która naprawdę wychodzi przy ziarnie 23 (uruchomione: 1 882 / 99 / 0 / 19)
    expect(notes).toContain(`Przy ziarnie 23 wynik wychodzi jak w lekcji, 19 / 118 = 0,161, choć tabela jest trochę inna: problem ma 19 sesji, przeoczonych jest 0, a zdrowych ${grouped(1981)}.`);
    expect(notes).not.toContain('akurat jak w lekcji');
    const sqlNotes = sheet.sql.map((s) => s.note ?? '').join(' ');
    expect(sqlNotes).toContain(`Wynik: ${fixed(r(0.01), 3)}; ${fixed(r(0.1), 3)}; 0,95.`);
    expect(sheet.csharp![0].note).toContain(`${fixed(r(0.01), 3)} / ${fixed(r(0.1), 3)} / ${fixed(r(0.5), 3)}, a po dwóch alarmach ${fixed(r(r(0.01)), 3)}`);
    expect(sheet.csharp![1].note).toContain('przy ziarnie 16 wychodzi 121 alarmów, z czego prawdziwych 20 (0,165)');
    // kod budowany ze stałych lekcji ma dokładnie tę postać, którą uruchomiono
    const py = sheet.python[0].code;
    expect(py).toContain('for czestosc in (0.01, 0.10, 0.50):\n    tp, fp = na_klockach(2000, czestosc, 0.95, 0.05)\n');
    expect(py).toContain('wzór: {bayes(czestosc, 0.95, 0.05):.3f}")\n\npo_pierwszym = bayes(0.01, 0.95, 0.05)\npo_drugim = bayes(po_pierwszym, 0.95, 0.05)   # wynik');
    expect(sheet.python[2].code.startsWith('strefy, godziny, falszywe = 50, 24, 0.05\n\nsprawdzenia = strefy * godziny\n')).toBe(true);
    expect(sheet.sql[2].code).toBe(
      'SELECT\n  czestosc,\n  ROUND(czestosc * 0.95 / (czestosc * 0.95 + (1 - czestosc) * 0.05), 3) AS szansa_problemu_przy_alarmie\nFROM UNNEST([0.01, 0.10, 0.50]) AS czestosc\nORDER BY czestosc;',
    );
    expect(sheet.csharp![0].code).toContain(
      'foreach (double czestosc in new[] { 0.01, 0.10, 0.50 })\n            Console.WriteLine($"częstość {czestosc:F2}: {PoAlarmie(czestosc, 0.95, 0.05):F3}");\n\n        double poPierwszym = PoAlarmie(0.01, 0.95, 0.05);\n        double poDrugim = PoAlarmie(poPierwszym, 0.95, 0.05);   // wynik pierwszego = nowa częstość\n        Console.WriteLine($"po jednym alarmie: {poPierwszym:F3}, po dwóch: {poDrugim:F3}");\n    }\n}',
    );
  });
});

// ───────────────────────────── przebieg domyślny ─────────────────────────────

describe('lekcja 2.7: przebieg domyślny (ziarno lekcji) jest czytelny', () => {
  const w = world(DEFAULT);
  const sick = Array.from(w.problem).flatMap((v, i) => (v ? [i] : []));
  const cell = (i: number): [number, number] => [i % 50, Math.floor(i / 50)];

  it('siatka ma 50 kolumn — kryteria liczone w tym samym układzie', () => {
    const { views } = runSteps(lesson, DEFAULT);
    const items = blocksOf(views[0], 'sesje');
    expect(items[1].pos[0] - items[0].pos[0]).toBeCloseTo(items[50].pos[2] - items[0].pos[2], 9);
    expect(items[49].pos[2]).toBeCloseTo(items[0].pos[2], 9);
  });

  it('żadne dwa rdzenie nie stoją obok siebie (także po skosie) — każdy da się policzyć', () => {
    for (let a = 0; a < sick.length; a++) {
      for (let b = a + 1; b < sick.length; b++) {
        const [ca, ra] = cell(sick[a]);
        const [cb, rb] = cell(sick[b]);
        expect(Math.abs(ca - cb) <= 1 && Math.abs(ra - rb) <= 1, `sesje ${sick[a]} i ${sick[b]}`).toBe(false);
      }
    }
  });

  it('w każdej ćwiartce siatki są co najmniej 3 sesje z problemem', () => {
    const quad = [0, 0, 0, 0];
    for (const i of sick) {
      const [c, r] = cell(i);
      quad[(c < 25 ? 0 : 1) + (r < 20 ? 0 : 2)] += 1;
    }
    expect(Math.min(...quad)).toBeGreaterThanOrEqual(3);
  });

  it('przeoczony rdzeń (bez lampki) nie stoi przy krawędzi siatki', () => {
    const missed = sick.filter((i) => w.alarms[0][i] === 0);
    expect(missed).toHaveLength(1);
    const [c, r] = cell(missed[0]);
    expect(c >= 2 && c <= 47 && r >= 2 && r <= 37).toBe(true);
  });
});
