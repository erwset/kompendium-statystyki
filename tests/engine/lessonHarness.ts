/**
 * Pomocnik testu dymnego lekcji. Każda funkcja `check…` rzuca (przez expect), gdy lekcja łamie kontrakt
 * z src/engine/types.ts. Używa go tests/lessons.smoke.test.ts dla wszystkich lekcji naraz; testy
 * pojedynczych lekcji mogą wołać `describeLesson(lekcja)` albo wybrane funkcje.
 *
 *   import lesson from '../../src/lessons/2.1/lesson';
 *   import { describeLesson, runSteps } from '../engine/lessonHarness';
 *   describeLesson(lesson);                       // komplet kontroli ogólnych
 *   const { states } = runSteps(lesson, 1);       // stany do własnych, szczegółowych asercji
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SEED, defaultParams, makeEnv } from '../../src/engine/env';
import { parseNumber } from '../../src/engine/format';
import { renderRichHtml, richToPlain } from '../../src/engine/rich';
import { createStepper } from '../../src/engine/stepper';
import { predictRevealPosition } from '../../src/engine/stepsModel';
import { flattenTasks, gradeManipulation, gradePredict, gradeTask, isGradable } from '../../src/engine/tasks';
import type { TaskAnswer } from '../../src/engine/tasks';
import type {
  Demo,
  Dyn,
  Env,
  FormulaTerm,
  Lesson,
  LiveFormula,
  ParamDef,
  ParamValue,
  Params,
  PredictTask,
  Readout,
  RichText,
  SceneSpec,
  Task,
} from '../../src/engine/types';
import { validateLesson, validateScene } from '../../src/engine/validate';

/** Czas na pojedynczy test lekcji (akcje typu „100 eksperymentów" potrafią chwilę trwać). */
export const LESSON_TEST_TIMEOUT = 120_000;
/** Bezpiecznik: akcja, która odda więcej stanów pośrednich, uznawana jest za niekończącą się. */
const MAX_ACTION_YIELDS = 200_000;
/** Ślady nieudanego formatowania w tekście. */
const BROKEN_TEXT = /\bNaN\b|\bundefined\b|\bInfinity\b|\[object /;

// ───────────────────────────── narzędzia ─────────────────────────────

/**
 * Zamraża obiekt w głąb, żeby każda próba zmiany stanu „w miejscu" skończyła się wyjątkiem.
 * Tablic typowanych (Float64Array…) nie da się zamrozić — są pomijane; ich nietykalność
 * sprawdza osobno porównanie z kopią zrobioną zaraz po policzeniu (patrz runSteps).
 */
export function deepFreeze<T>(value: T, seen: WeakSet<object> = new WeakSet()): T {
  if (typeof value !== 'object' || value === null) return value;
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value;
  if (seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    deepFreeze((value as Record<PropertyKey, unknown>)[key], seen);
  }
  return Object.freeze(value);
}

/** Tekst stały albo wyliczany ze stanu → napis. */
export function resolveText<S>(text: Dyn<S, RichText>, state: S, env: Env): RichText {
  return typeof text === 'function' ? text(state, env) : text;
}

/** Ziarna, na których sprawdzana jest każda lekcja: domyślne lekcji oraz dwa inne. */
export function lessonSeeds(lesson: Pick<Lesson, 'defaultSeed'>): number[] {
  return [...new Set([lesson.defaultSeed ?? DEFAULT_SEED, 2, 12345])];
}

export function lessonEnv(lesson: Pick<Lesson, 'params'>, seed: number, params: Params = {}, answers?: Record<string, unknown>): Env {
  return makeEnv(seed, { ...defaultParams(lesson.params), ...params }, answers);
}

// ───────────────────────────── asercje na pojedynczych rzeczach ─────────────────────────────

export function expectValidScene(spec: SceneSpec, where: string): void {
  expect(validateScene(spec), `${where}: problemy z obrazem`).toEqual([]);
}

/** Tekst dla człowieka: niepusty, bez „NaN"/„undefined", dający się wyrenderować. */
export function expectGoodText(text: unknown, where: string): void {
  expect(typeof text, `${where}: tekst ma być napisem`).toBe('string');
  const plain = richToPlain(text as string);
  expect(plain.trim(), `${where}: pusty tekst`).not.toBe('');
  expect(BROKEN_TEXT.test(plain), `${where}: tekst wygląda na nieudane formatowanie („${plain}”)`).toBe(false);
  expect(renderRichHtml(text as string), `${where}: tekst nie renderuje się do HTML`).not.toBe('');
}

/**
 * Czy napis pokazany na ekranie zgadza się z wartością, którą ma przedstawiać (z dokładnością do
 * pokazanych miejsc po przecinku). Napisy, których nie da się odczytać jako jednej liczby
 * („19 / 118", „20 klocków", „< 0,001"), są pomijane.
 */
function expectTextMatchesValue(text: string, value: number, where: string): void {
  if (text.includes('/')) return;
  const shown = parseNumber(text);
  if (shown === null) return;
  const decimals = (/[.,](\d+)/.exec(text)?.[1] ?? '').length;
  const unit = (text.trim().endsWith('%') ? 0.01 : 1) * 10 ** -decimals;
  expect(
    Math.abs(shown - value),
    `${where}: na ekranie „${text}”, a wartość to ${value} — tekst i liczba się rozjechały`,
  ).toBeLessThanOrEqual(unit * 0.5 * 1.001 + 1e-12);
}

function expectValidTerm(term: FormulaTerm, where: string): void {
  expect(typeof term.label === 'string' && term.label.trim() !== '', `${where}: składnik bez nazwy`).toBe(true);
  expect(Number.isFinite(term.value), `${where}, „${term.label}”: wartość ${term.value} nie jest skończoną liczbą`).toBe(true);
  expect(typeof term.text === 'string' && term.text.trim() !== '', `${where}, „${term.label}”: pusty tekst`).toBe(true);
  expect(BROKEN_TEXT.test(term.text), `${where}, „${term.label}”: tekst „${term.text}”`).toBe(false);
  expectTextMatchesValue(term.text, term.value, `${where}, „${term.label}”`);
}

export function expectValidFormulas(formulas: LiveFormula[] | undefined, where: string): void {
  if (formulas === undefined) return;
  expect(Array.isArray(formulas), `${where}: formulas ma zwracać listę`).toBe(true);
  formulas.forEach((f, i) => {
    const at = `${where}, wzór ${i + 1}`;
    expectValidTerm(f.result, `${at}, wynik`);
    expect(Array.isArray(f.expr) && f.expr.length > 0, `${at}: puste wyrażenie`).toBe(true);
    for (const token of f.expr) {
      if (typeof token === 'string') expect(token.trim(), `${at}: pusty operator`).not.toBe('');
      else expectValidTerm(token, at);
    }
    if (f.note !== undefined) expectGoodText(f.note, `${at}, uwaga`);
  });
}

export function expectValidReadouts(readouts: Readout[] | undefined, where: string): void {
  if (readouts === undefined) return;
  expect(Array.isArray(readouts), `${where}: readouts ma zwracać listę`).toBe(true);
  readouts.forEach((r, i) => {
    const at = `${where}, odczyt ${i + 1}`;
    expect(typeof r.label === 'string' && r.label.trim() !== '', `${at}: brak nazwy`).toBe(true);
    expect(typeof r.text === 'string' && r.text.trim() !== '', `${at} („${r.label}”): pusty tekst`).toBe(true);
    expect(BROKEN_TEXT.test(r.text), `${at} („${r.label}”): tekst „${r.text}”`).toBe(false);
    if (r.value !== undefined) {
      expect(Number.isFinite(r.value), `${at} („${r.label}”): wartość ${r.value} nie jest skończoną liczbą`).toBe(true);
      expectTextMatchesValue(r.text, r.value, `${at} („${r.label}”)`);
    }
  });
}

// ───────────────────────────── kroki ─────────────────────────────

export interface StepRun<S> {
  env: Env;
  /** states[i] = stan na pozycji i (0 = po setup). Zamrożone. */
  states: S[];
  /** views[i] = obraz stanu i. */
  views: SceneSpec[];
}

/**
 * Niezależne od steppera przeliczenie lekcji od zera: setup, potem kroki po kolei.
 * Każdy stan jest zamrażany przed przekazaniem dalej, a po całym przebiegu porównywany z kopią
 * zrobioną zaraz po jego policzeniu — tak wychodzi na jaw modyfikacja „w miejscu".
 */
export function runSteps<S>(lesson: Lesson<S>, seed: number, params: Params = {}, answers?: Record<string, unknown>): StepRun<S> {
  const env = lessonEnv(lesson, seed, params, answers);
  const states: S[] = [];
  const copies: S[] = [];
  const push = (state: S, where: string): void => {
    expect(state, `${where}: brak stanu`).toBeDefined();
    let copy: S;
    try {
      copy = structuredClone(state);
    } catch (e) {
      throw new Error(`${where}: stan nie jest zwykłymi danymi (funkcje, klasy z metodami…): ${String(e)}`);
    }
    states.push(deepFreeze(state));
    copies.push(copy);
  };

  push(lesson.setup(env), 'setup');
  lesson.steps.forEach((step, i) => push(step.apply(states[i], env), `krok ${step.id}`));
  const views = states.map((s) => lesson.view(s, env));
  states.forEach((s, i) => {
    expect(s, `pozycja ${i}: stan został zmieniony w miejscu przez późniejszy krok albo przez view`).toEqual(copies[i]);
  });
  return { env, states, views };
}

/** Lekcja „opakowana": setup i apply zamrażają wyniki — do sprawdzania steppera. */
function frozenLesson<S>(lesson: Lesson<S>): Pick<Lesson<S>, 'setup' | 'steps'> {
  return {
    setup: (env) => deepFreeze(lesson.setup(env)),
    steps: lesson.steps.map((step) => ({ ...step, apply: (state: S, env: Env) => deepFreeze(step.apply(state, env)) })),
  };
}

export function checkLessonStatic(lesson: Lesson): void {
  expect(validateLesson(lesson), `lekcja ${lesson?.id}: kontrola statyczna`).toEqual([]);
}

/** Przejście naprzód: w każdej pozycji poprawny obraz, teksty, wzory i klatki animacji. */
export function checkLessonSteps<S>(lesson: Lesson<S>, seed: number): void {
  const { env, states, views } = runSteps(lesson, seed);
  const tag = `lekcja ${lesson.id}, ziarno ${seed}`;

  expectGoodText(resolveText(lesson.question, states[0], env), `${tag}: pytanie`);
  views.forEach((view, i) => expectValidScene(view, `${tag}, pozycja ${i}`));

  lesson.steps.forEach((step, k) => {
    const at = `${tag}, krok ${step.id}`;
    const prev = states[k];
    const state = states[k + 1];
    expectGoodText(resolveText(step.what, state, env), `${at}: „Co robimy”`);
    expectGoodText(resolveText(step.why, state, env), `${at}: „Po co”`);
    expectValidFormulas(step.formulas?.(state, env), at);
    if (step.animate) {
      for (const t of [0, 0.5, 1]) {
        expectValidScene(step.animate.frame(prev, state, t, env), `${at}, animacja t = ${t}`);
      }
      // zapowiedź na karcie w trakcie animacji liczona jest ze stanu PRZED krokiem
      if (step.animate.lead !== undefined) expectGoodText(resolveText(step.animate.lead, prev, env), `${at}: zapowiedź animacji (lead)`);
    }
  });
}

/** Naprzód – wstecz – naprzód na stepperze: stany identyczne z niezależnym przeliczeniem. */
export function checkBackAndForth<S>(lesson: Lesson<S>, seed: number): void {
  const reference = runSteps(lesson, seed);
  const count = lesson.steps.length;
  const tag = `lekcja ${lesson.id}, ziarno ${seed}`;
  const stepper = createStepper(frozenLesson(lesson), lessonEnv(lesson, seed));

  expect(stepper.count).toBe(count);
  expect(stepper.index).toBe(0);
  expect(stepper.state, `${tag}: stan początkowy`).toEqual(reference.states[0]);

  // naprzód
  for (let i = 1; i <= count; i++) {
    const moved = stepper.next();
    expect(moved?.index).toBe(i);
    expect(moved?.prev, `${tag}: stan przed krokiem ${i}`).toEqual(reference.states[i - 1]);
    expect(moved?.state, `${tag}: stan po kroku ${i}`).toEqual(reference.states[i]);
  }
  expect(stepper.next(), `${tag}: za ostatnim krokiem nie ma następnego`).toBeNull();

  // wstecz
  for (let i = count - 1; i >= 0; i--) {
    const moved = stepper.back();
    expect(moved?.index).toBe(i);
    expect(moved?.state, `${tag}: stan po cofnięciu do ${i}`).toEqual(reference.states[i]);
    expect(lesson.view(moved!.state, reference.env), `${tag}: obraz po cofnięciu do ${i}`).toEqual(reference.views[i]);
  }
  expect(stepper.back(), `${tag}: przed pytaniem nie ma nic`).toBeNull();
  for (let i = 0; i <= count; i++) {
    expect(stepper.stateAt(i), `${tag}: stateAt(${i}) po powrocie`).toEqual(reference.states[i]);
  }

  // i znowu naprzód
  for (let i = 1; i <= count; i++) {
    expect(stepper.next()?.state, `${tag}: stan po ponownym kroku ${i}`).toEqual(reference.states[i]);
  }

  // przeliczenie od zera po „zmianie" środowiska na takie samo
  expect(stepper.setEnv(lessonEnv(lesson, seed)), `${tag}: stan po setEnv`).toEqual(reference.states[count]);
  for (let i = 0; i <= count; i++) {
    expect(stepper.stateAt(i), `${tag}: stateAt(${i}) po setEnv`).toEqual(reference.states[i]);
  }
}

/** To samo ziarno → te same stany i obrazy; inne ziarno → przynajmniej jeden stan inny. */
export function checkDeterminism<S>(lesson: Lesson<S>): void {
  const seeds = lessonSeeds(lesson);
  const runs = seeds.map((seed) => runSteps(lesson, seed));
  seeds.forEach((seed, i) => {
    const again = runSteps(lesson, seed);
    expect(again.states, `lekcja ${lesson.id}, ziarno ${seed}: drugi przebieg dał inne stany`).toEqual(runs[i].states);
    expect(again.views, `lekcja ${lesson.id}, ziarno ${seed}: drugi przebieg dał inne obrazy`).toEqual(runs[i].views);
  });
  for (let i = 1; i < seeds.length; i++) {
    expect(
      runs[i].states,
      `lekcja ${lesson.id}: ziarna ${seeds[0]} i ${seeds[i]} dają identyczne stany — losowość nie zależy od ziarna`,
    ).not.toEqual(runs[0].states);
  }
}

/** Predykcje nie wpływają na stan: z odpowiedziami w env stany są te same, a obrazy nadal poprawne. */
export function checkPredictionsDoNotChangeState<S>(lesson: Lesson<S>, seed: number): void {
  const predicts = lesson.steps.flatMap((s) => (s.predict ? [s.predict] : []));
  if (predicts.length === 0) return;
  const plain = runSteps(lesson, seed);
  for (const key of ['correct', 'wrong'] as const) {
    const answers = Object.fromEntries(predicts.map((p) => [p.id, p.samples[key]]));
    const withAnswers = runSteps(lesson, seed, {}, answers);
    expect(withAnswers.states, `lekcja ${lesson.id}: odpowiedź na predykcję zmieniła stan`).toEqual(plain.states);
    withAnswers.views.forEach((v, i) => expectValidScene(v, `lekcja ${lesson.id}, pozycja ${i}, z odpowiedzią na predykcję`));
  }
}

function expectPredictOutcome(
  task: PredictTask,
  state: unknown,
  env: Env,
  where: string,
  strict: boolean,
): void {
  for (const key of ['correct', 'wrong'] as const) {
    const result = gradePredict(task, task.samples[key], state, env);
    expect(['trafione', 'blisko', 'daleko'], `${where}: nieznany werdykt`).toContain(result.verdictKind);
    expectGoodText(result.truthText, `${where}: prawdziwy wynik`);
    expectGoodText(result.details[0], `${where}: komentarz`);
    expect(result.correct).toBe(result.verdictKind === 'trafione');
    if (!strict) continue;
    if (key === 'correct') {
      expect(result.verdictKind, `${where}: samples.correct (${JSON.stringify(task.samples.correct)}) powinno być trafione; prawda: ${result.truthText}`).toBe('trafione');
    } else {
      expect(result.verdictKind, `${where}: samples.wrong (${JSON.stringify(task.samples.wrong)}) nie powinno być trafione; prawda: ${result.truthText}`).not.toBe('trafione');
    }
  }
}

/**
 * Predykcje w krokach: stan = stan PO kroku (albo po kroku `revealAt`, gdy wynik jest odłożony).
 * Zgodność samples sprawdzana na ziarnie domyślnym lekcji.
 */
export function checkStepPredictions<S>(lesson: Lesson<S>): void {
  const seeds = lessonSeeds(lesson);
  seeds.forEach((seed, n) => {
    const { env, states } = runSteps(lesson, seed);
    lesson.steps.forEach((step, k) => {
      if (!step.predict) return;
      const at = predictRevealPosition(lesson, k);
      expectPredictOutcome(step.predict, states[at], env, `lekcja ${lesson.id}, ziarno ${seed}, predykcja ${step.predict.id}`, n === 0);
    });
  });
}

// ───────────────────────────── sceny sterowane suwakami ─────────────────────────────

/** Wartości skrajne jednego parametru: suwak — minimum i maksimum; lista — każda opcja; przełącznik — obie. */
export function paramExtremes(def: ParamDef): ParamValue[] {
  switch (def.kind) {
    case 'toggle':
      return [false, true];
    case 'choice':
      return (def.options ?? []).map((o) => o.value);
    case 'slider':
      if (def.values && def.values.length > 0) return [Math.min(...def.values), Math.max(...def.values)];
      return [def.min, def.max].filter((v): v is number => typeof v === 'number');
  }
}

/** Zestawy ustawień do sprawdzenia: domyślne oraz każdy parametr OSOBNO na każdej z wartości skrajnych. */
export function demoVariants(demo: Pick<Demo<unknown>, 'params'>): Array<{ label: string; params: Params }> {
  const base = defaultParams(demo.params);
  const variants = [{ label: 'wartości domyślne', params: base }];
  for (const def of demo.params) {
    for (const value of paramExtremes(def)) {
      if (value === base[def.id]) continue;
      variants.push({ label: `${def.id} = ${String(value)}`, params: { ...base, [def.id]: value } });
    }
  }
  return variants;
}

function checkDemoState<D>(demo: Demo<D>, state: D, env: Env, where: string): void {
  expectValidScene(demo.view(state, env), where);
  expectValidFormulas(demo.formulas?.(state, env), where);
  expectValidReadouts(demo.readouts?.(state, env), where);
}

/** init + view + formulas + readouts: wartości domyślne na każdym ziarnie, skrajne na pierwszym. */
export function checkDemo<D>(demo: Demo<D>, where: string, seeds: number[] = [DEFAULT_SEED]): void {
  const variants = demoVariants(demo);
  seeds.forEach((seed, n) => {
    for (const variant of n === 0 ? variants : variants.slice(0, 1)) {
      const at = `${where}, ziarno ${seed}, ${variant.label}`;
      const env = makeEnv(seed, variant.params);
      const state = deepFreeze(demo.init(env));
      expect(state, `${at}: init nie zwróciło stanu`).toBeDefined();
      checkDemoState(demo, state, env, at);
      expect(demo.init(makeEnv(seed, variant.params)), `${at}: drugie init dało inny stan`).toEqual(state);
    }
  });
  if (demo.intro !== undefined) expectGoodText(demo.intro, `${where}: instrukcja`);
  for (const def of demo.params) {
    if (def.kind === 'slider' && def.format) {
      for (const v of paramExtremes(def)) expectGoodText(def.format(v as number), `${where}, suwak ${def.id}: format(${String(v)})`);
    }
  }
}

/** Każda akcja dobiega końca, a jej stany pośrednie (pierwsze 25 i potem co 25.) dają poprawne obrazy. */
export function checkDemoActions<D>(
  demo: Demo<D>,
  where: string,
  seed: number = DEFAULT_SEED,
  maxYields: number = MAX_ACTION_YIELDS,
): void {
  for (const action of demo.actions ?? []) {
    const at = `${where}, akcja ${action.id}`;
    const env = makeEnv(seed, defaultParams(demo.params));
    const start = deepFreeze(demo.init(env));
    const run = action.run(start, env);
    let yields = 0;
    let step = run.next();
    while (!step.done) {
      const mid = deepFreeze(step.value);
      if (yields < 25 || yields % 25 === 0) checkDemoState(demo, mid, env, `${at}, stan pośredni ${yields + 1}`);
      yields += 1;
      if (yields > maxYields) throw new Error(`${at}: akcja nie dobiega końca (ponad ${maxYields} stanów pośrednich)`);
      step = run.next();
    }
    const final = deepFreeze(step.value);
    expect(final, `${at}: akcja nie zwróciła stanu końcowego`).toBeDefined();
    checkDemoState(demo, final, env, `${at}, stan końcowy`);
    // Akcja nie może zepsuć stanu wyjściowego ani zależeć od czegoś poza (stan, env).
    expect(demo.init(makeEnv(seed, defaultParams(demo.params))), `${at}: stan wyjściowy został zmieniony`).toEqual(start);
  }
}

/** Wszystkie sceny sterowane suwakami w lekcji: piaskownica, pokazy pułapek, sceny zadań (bez powtórek). */
export function lessonDemos(lesson: Lesson): Array<{ where: string; demo: Demo<unknown> }> {
  const out: Array<{ where: string; demo: Demo<unknown> }> = [];
  const seen = new Set<unknown>();
  const add = (where: string, demo: Demo<unknown> | undefined): void => {
    if (!demo || seen.has(demo)) return;
    seen.add(demo);
    out.push({ where, demo });
  };
  add('piaskownica', lesson.sandbox);
  for (const trap of lesson.traps ?? []) add(`pułapka ${trap.id}`, trap.demo);
  for (const task of flattenTasks(lesson.tasks ?? [])) {
    if (task.kind === 'manipulacja' || task.kind === 'predykcja' || task.kind === 'liczbowe') add(`zadanie ${task.id}`, task.demo);
  }
  for (const step of lesson.steps ?? []) add(`predykcja ${step.predict?.id}`, step.predict?.demo);
  return out;
}

// ───────────────────────────── zadania ─────────────────────────────

const EMPTY_ANSWERS: Record<string, TaskAnswer> = {
  wybor: [],
  liczbowe: '',
  kolejnosc: [],
  'znajdz-blad': [],
  'dobierz-metode': {},
};

/** Jedno zadanie: odpowiedź wzorcowa zaliczona, błędna i pusta — nie. Studium: etapy po kolei. */
export function checkTask(task: Task, seed: number = DEFAULT_SEED): void {
  const at = `zadanie ${task.id}`;
  expectGoodText(task.prompt, `${at}: treść`);
  expectGoodText(task.explanation, `${at}: wyjaśnienie`);
  task.hints.forEach((h, i) => expectGoodText(h, `${at}: podpowiedź ${i + 1}`));

  if (task.kind === 'studium') {
    expectGoodText(task.intro, `${at}: wprowadzenie`);
    for (const stage of task.stages) checkTask(stage, seed);
    return;
  }

  if (isGradable(task)) {
    const good = gradeTask(task, task.samples.correct);
    expect(good.correct, `${at}: samples.correct (${JSON.stringify(task.samples.correct)}) powinno być zaliczone`).toBe(true);
    const bad = gradeTask(task, task.samples.wrong);
    expect(bad.correct, `${at}: samples.wrong (${JSON.stringify(task.samples.wrong)}) nie powinno być zaliczone`).toBe(false);
    const none = gradeTask(task, EMPTY_ANSWERS[task.kind]);
    expect(none.correct, `${at}: pusta odpowiedź nie może być zaliczona`).toBe(false);
    for (const grade of [good, bad, none]) {
      expect(grade.verdict.trim(), `${at}: pusty werdykt`).not.toBe('');
      expect(grade.details.length, `${at}: brak szczegółów oceny`).toBeGreaterThan(0);
      grade.details.forEach((d, i) => expectGoodText(d, `${at}: szczegół oceny ${i + 1}`));
    }
    return;
  }

  if (task.kind === 'manipulacja') {
    const defaults = defaultParams(task.demo.params);
    for (const key of ['correct', 'wrong'] as const) {
      const env = makeEnv(seed, { ...defaults, ...task.samples[key] });
      const state = deepFreeze(task.demo.init(env));
      const result = gradeManipulation(task, state, env);
      expectGoodText(result.status, `${at}: informacja zwrotna (samples.${key})`);
      expect(
        result.ok,
        `${at}: ustawienia samples.${key} ${JSON.stringify(task.samples[key])} ${key === 'correct' ? 'powinny' : 'nie powinny'} spełniać warunek („${richToPlain(result.status)}”)`,
      ).toBe(key === 'correct');
    }
    return;
  }

  // predykcja jako samodzielne zadanie: prawda liczona na scenie zadania z wartościami domyślnymi
  const env = makeEnv(seed, task.demo ? defaultParams(task.demo.params) : {});
  const state = task.demo ? deepFreeze(task.demo.init(env)) : undefined;
  expectPredictOutcome(task, state, env, at, true);
}

export function checkLessonTasks(lesson: Lesson): void {
  const seed = lesson.defaultSeed ?? DEFAULT_SEED;
  for (const task of lesson.tasks) checkTask(task, seed);
}

// ───────────────────────────── komplet ─────────────────────────────

/** Rejestruje pełny zestaw testów dymnych jednej lekcji. */
export function describeLesson(lesson: Lesson, label: string = lesson?.id ?? '(bez id)'): void {
  describe(`lekcja ${label}`, () => {
    const seeds = lessonSeeds(lesson);

    it('kontrola statyczna (validateLesson) bez zastrzeżeń', () => {
      checkLessonStatic(lesson);
    });

    for (const seed of seeds) {
      it(`ziarno ${seed}: kroki naprzód — obrazy, teksty, wzory, animacje`, { timeout: LESSON_TEST_TIMEOUT }, () => {
        checkLessonSteps(lesson, seed);
      });
      it(`ziarno ${seed}: naprzód–wstecz–naprzód daje identyczne stany`, { timeout: LESSON_TEST_TIMEOUT }, () => {
        checkBackAndForth(lesson, seed);
      });
    }

    it('to samo ziarno → ten sam przebieg; inne ziarno → inny', { timeout: LESSON_TEST_TIMEOUT }, () => {
      checkDeterminism(lesson);
    });

    it('predykcje w krokach: ocena i brak wpływu na stan', { timeout: LESSON_TEST_TIMEOUT }, () => {
      checkStepPredictions(lesson);
      checkPredictionsDoNotChangeState(lesson, seeds[0]);
    });

    for (const { where, demo } of lessonDemos(lesson)) {
      it(`${where}: wartości domyślne i skrajne każdego parametru`, { timeout: LESSON_TEST_TIMEOUT }, () => {
        checkDemo(demo, where, seeds);
      });
      if (demo.actions && demo.actions.length > 0) {
        it(`${where}: każda akcja dobiega końca`, { timeout: LESSON_TEST_TIMEOUT }, () => {
          checkDemoActions(demo, where, seeds[0]);
        });
      }
    }

    it('zadania: odpowiedź poprawna zaliczona, błędna i pusta — nie', { timeout: LESSON_TEST_TIMEOUT }, () => {
      checkLessonTasks(lesson);
    });
  });
}
