/**
 * SZABLON KARTY TESTU — fabryka lekcji: buildTestCard(opis karty) → Lesson.
 *
 * Co robi szablon (autor tego nie pisze):
 *   • stan: { index, data, result, sim, extra } — dane z `spec.data(env)`, wynik testu `spec.test(data)` liczony raz w setup,
 *     symulacja liczona raz w kroku etapu 'symulacja' (strumień SIM_STREAM), własny stan autora z `CardStep.apply`;
 *   • nakładka „karta testu” (TableOverlay, corner) — wiersze wypełniają się, gdy karta dochodzi do ich etapu;
 *   • pas BOTTOM: świat bez efektu (nullScene.ts) od pierwszego kroku etapu 'swiat', histogram symulacji z animacją;
 *   • domyślne „Co robimy” / „Po co” / wzory dla etapów 'swiat', 'zalozenia', 'efekt', 'symulacja' (gdy autor ich nie poda),
 *     brakujące kroki tych etapów wstawia sam, a bez kroków 'miara' — jeden krok z wzorami z TestResult.steps;
 *   • kolejność zadań (trzy stałe + dodatkowe), ściąga uzupełniona o założenia, rozkład i symulację.
 * Co pisze autor: dane, test, teksty kroków 'pytanie' / 'miara' / 'odpowiedz', wartości wierszy karty,
 * ewentualną scenę (`scene`), piaskownicę, pułapki, zadania, ściągę. Przewodnik: docs/KARTA-TESTU.md.
 */
import { DEFAULT_SEED, defaultParams, makeEnv } from '../env';
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtSigned } from '../format';
import type { ActorSpec, Env, Lesson, LiveFormula, RichText, SceneSpec, Sheet, Step, TableOverlay, Task } from '../types';
import { formula, formulasFromSteps, term } from './formulas';
import { BANDS, CARD_CAMERA } from './layout';
import { nullActors, observedOf, tailsOf } from './nullScene';
import { SIM_INTERVAL_STREAM, SIM_STREAM, runSimulation, shownCount, simActors } from './simulation';
import type { CardCtx, CardRow, CardRowId, CardStage, CardState, CardStep, CardText, TestCardSpec } from './types';

const ROWS: Array<{ id: CardRowId; label: string; stage: CardStage }> = [
  { id: 'pytanie', label: 'pytanie', stage: 'pytanie' },
  { id: 'dane', label: 'dane', stage: 'pytanie' },
  { id: 'miara', label: 'miara', stage: 'miara' },
  { id: 'swiat', label: 'bez efektu', stage: 'swiat' },
  { id: 'p', label: 'wartość p', stage: 'swiat' },
  { id: 'zalozenia', label: 'założenia', stage: 'zalozenia' },
  { id: 'efekt', label: 'efekt', stage: 'efekt' },
  { id: 'symulacja', label: 'symulacja', stage: 'symulacja' },
];
const EMPTY_ROW = '…';
const LETTERS = 'abcdefghij';

export const tailsText = (t: string): string => (t === 'two-sided' ? 'dwustronnie' : 'jednostronnie');

function resolve<D, X>(text: CardText<D, X> | undefined, c: CardCtx<D, X>): RichText {
  if (text === undefined) return '';
  return typeof text === 'function' ? text(c) : text;
}

function rowOf<D, X>(r: CardRow<D, X> | CardText<D, X> | undefined): CardRow<D, X> | undefined {
  if (r === undefined) return undefined;
  return typeof r === 'object' && r !== null && 'value' in r ? r : { value: r as CardText<D, X> };
}

/** Kroki karty z dopełnionymi etapami (brakujące 'miara', 'swiat', 'zalozenia', 'efekt', 'symulacja' wstawia szablon). */
export function completeSteps<D, X>(spec: TestCardSpec<D, X>): Array<CardStep<D, X>> {
  const steps = [...spec.steps];
  if (steps.length === 0 || steps[0].stage !== 'pytanie') throw new Error(`Karta ${spec.id}: pierwszy krok musi mieć etap 'pytanie'.`);
  if (steps[steps.length - 1].stage !== 'odpowiedz') throw new Error(`Karta ${spec.id}: ostatni krok musi mieć etap 'odpowiedz'.`);
  const ids = new Set<string>();
  for (const s of steps) {
    if (ids.has(s.id)) throw new Error(`Karta ${spec.id}: powtórzone id kroku „${s.id}”.`);
    ids.add(s.id);
    if ((s.stage === 'pytanie' || s.stage === 'miara' || s.stage === 'odpowiedz') && (s.what === undefined || s.why === undefined)) {
      throw new Error(`Karta ${spec.id}, krok ${s.id}: etap '${s.stage}' wymaga własnych what i why.`);
    }
  }
  const has = (st: CardStage): boolean => steps.some((s) => s.stage === st);
  const before = steps.length - 1; // wstawiamy przed odpowiedzią
  const inserts: Array<CardStep<D, X>> = [];
  if (!has('miara')) inserts.push({ id: 'algorytm', stage: 'miara', title: 'Algorytm krok po kroku', what: (c) => `Liczymy test „${c.result.name}” krok po kroku: każda wielkość pośrednia ma nazwę i wzór słowny.`, why: 'Na końcu zostaje jedna liczba — miara testowa — którą porównamy ze światem bez efektu.', formulas: (c) => formulasFromSteps(c.result) });
  if (!has('swiat')) inserts.push({ id: 'swiat', stage: 'swiat', title: 'Świat bez efektu' });
  if (!has('zalozenia')) inserts.push({ id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' });
  if (!has('efekt')) inserts.push({ id: 'efekt', stage: 'efekt', title: 'Wielkość efektu' });
  if (!has('symulacja')) inserts.push({ id: 'symulacja', stage: 'symulacja', title: 'Odpowiednik symulacyjny' });
  steps.splice(before, 0, ...inserts);
  return steps;
}

export function buildTestCard<D, X = null>(spec: TestCardSpec<D, X>): Lesson<CardState<D, X>> {
  const steps = completeSteps(spec);
  const firstOf = (st: CardStage): number => steps.findIndex((s) => s.stage === st);
  const lastOf = (st: CardStage): number => steps.map((s) => s.stage).lastIndexOf(st);
  /** Pozycja (1 = po pierwszym kroku), od której rzecz jest „osiągnięta”. */
  const positionOf = (key: CardStage | string): number => {
    const byId = steps.findIndex((s) => s.id === key);
    const k = byId >= 0 ? byId : firstOf(key as CardStage);
    return k < 0 ? Infinity : k + 1;
  };
  const simIndex = firstOf('symulacja');
  const nullFrom = positionOf(spec.nullDist.showFrom ?? 'swiat');

  const ctx = (s: CardState<D, X>, env: Env): CardCtx<D, X> => {
    const step = s.index > 0 ? steps[s.index - 1] : null;
    return {
      data: s.data,
      result: s.result,
      sim: s.sim,
      extra: s.extra,
      index: s.index,
      stage: step ? step.stage : 'pytanie',
      stepId: step ? step.id : null,
      env,
      reached: (key) => s.index >= positionOf(key),
    };
  };

  // ───────── wiersze karty ─────────
  const rowPosition = (id: CardRowId, stage: CardStage): number => {
    const own = rowOf(spec.card[id])?.at;
    if (own) return positionOf(own);
    if (id === 'pytanie') return 0;
    if (id === 'dane') return 1;
    if (id === 'miara') return lastOf('miara') + 1;
    return positionOf(stage);
  };
  const defaultRow = (id: CardRowId, c: CardCtx<D, X>): RichText => {
    const r = c.result;
    switch (id) {
      case 'swiat':
        return spec.nullDist.short ? spec.nullDist.short(r) : spec.nullDist.name(r);
      case 'p':
        return `p = ${fmtP(r.pValue)}`;
      case 'zalozenia':
        return fmtCount(spec.assumptions.length, 'warunek', 'warunki', 'warunków');
      case 'efekt':
        return r.estimate === undefined ? '—' : fmtSigned(r.estimate, 2);
      case 'symulacja':
        if (!c.sim) return EMPTY_ROW;
        return spec.simulation.kind === 'permutation' ? `p ≈ ${fmtP(c.sim.pValue)}` : c.sim.interval ? `${fmtFixed(c.sim.interval.lower, 2)} … ${fmtFixed(c.sim.interval.upper, 2)}` : fmtFixed(c.sim.observed, 2);
      default:
        return EMPTY_ROW;
    }
  };
  const overlay = (c: CardCtx<D, X>): TableOverlay & { placement: 'corner' } => ({
    kind: 'table',
    id: 'karta-testu',
    placement: 'corner',
    title: `Karta testu: ${spec.cardName ?? spec.title}`,
    columns: ['u nas'],
    rows: ROWS.map((row) => {
      const at = rowPosition(row.id, row.stage);
      const filled = c.index >= at;
      const custom = rowOf(spec.card[row.id]);
      const text = filled ? (custom ? resolve(custom.value, c) : defaultRow(row.id, c)) : EMPTY_ROW;
      return { header: row.label, cells: [{ text, strong: filled && c.index === at && c.index > 0 }] };
    }),
  });

  // ───────── obraz ─────────
  interface Parts {
    author?: ActorSpec[];
    simCount?: number;
    overlayFrom?: CardCtx<D, X>;
  }
  const compose = (c: CardCtx<D, X>, parts: Parts = {}): SceneSpec => {
    const step = c.index > 0 ? steps[c.index - 1] : null;
    const actors: ActorSpec[] = [...(parts.author ?? spec.scene?.(c) ?? [])];
    const simShown = c.sim !== null && c.index > simIndex;
    const ownAxis = spec.simulation.axis !== 'null';
    if (c.index >= nullFrom) actors.push(...nullActors(spec.nullDist, c.result, BANDS.bottom, { opacity: simShown && ownAxis ? 0 : 1 }));
    if (simShown && c.sim) actors.push(...simActors(spec.simulation, c.sim, spec.nullDist, c.result, BANDS.bottom, parts.simCount ?? c.sim.values.length));
    const view: SceneSpec = { camera: CARD_CAMERA, actors, overlays: [overlay(parts.overlayFrom ?? c)] };
    const caption = resolve(step?.caption ?? spec.caption, c);
    if (caption) view.caption = caption;
    const emph = step?.emphasize?.(c);
    if (emph && emph.length > 0) view.emphasize = emph;
    return view;
  };
  const view = (s: CardState<D, X>, env: Env): SceneSpec => compose(ctx(s, env));

  // ───────── kroki ─────────
  const defaults = stageDefaults(spec);
  const toStep = (cs: CardStep<D, X>, k: number): Step<CardState<D, X>> => {
    const d = defaults[cs.stage];
    const what = cs.what ?? d?.what;
    const why = cs.why ?? d?.why;
    const formulas = cs.formulas ?? d?.formulas;
    const step: Step<CardState<D, X>> = {
      id: cs.id,
      title: cs.title,
      what: (s, env) => resolve(what, ctx(s, env)),
      why: (s, env) => resolve(why, ctx(s, env)),
      apply: (s, env) => {
        const next: CardState<D, X> = { ...s, index: s.index + 1 };
        if (k === simIndex && s.sim === null) {
          next.sim = runSimulation(spec.simulation, s.data, s.result, env.rng(SIM_STREAM), env.rng(SIM_INTERVAL_STREAM));
        }
        if (cs.apply) next.extra = cs.apply(ctx(next, env));
        return next;
      },
    };
    if (formulas) step.formulas = (s, env) => formulas(ctx(s, env));
    if (cs.predict) step.predict = cs.predict;
    if (cs.controls) step.controls = cs.controls;
    const custom = cs.animate;
    if (custom) {
      step.animate = {
        duration: custom.duration,
        frame: (prev, next, t, env) => {
          if (t <= 0) return view(prev, env);
          if (t >= 1) return view(next, env);
          const cp = ctx(prev, env);
          return compose(cp, { author: custom.frame(cp, ctx(next, env), t) });
        },
      };
      if (custom.lead !== undefined) step.animate.lead = (s, env) => resolve(custom.lead, ctx(s, env));
    } else if (k === simIndex) {
      step.animate = {
        duration: 4,
        lead: spec.simulation.lead ?? `${spec.simulation.name}: budujemy nowe zbiory z tych samych danych i liczymy miarę od nowa — patrz, jak rośnie histogram.`,
        frame: (prev, next, t, env) => {
          if (t <= 0) return view(prev, env);
          if (t >= 1) return view(next, env);
          const cn = ctx(next, env);
          return compose(cn, { simCount: shownCount(next.sim?.values.length ?? 0, t), overlayFrom: ctx(prev, env) });
        },
      };
    }
    return step;
  };

  const tasksById = new Map<string, Task>();
  for (const t of [spec.fixedTasks.byHand, spec.fixedTasks.findError, spec.fixedTasks.breakAssumption, ...(spec.tasks ?? [])]) tasksById.set(t.id, t);
  const order = spec.taskOrder ?? [...tasksById.keys()];
  const tasks = order.map((id) => {
    const t = tasksById.get(id);
    if (!t) throw new Error(`Karta ${spec.id}: taskOrder wymienia nieznane zadanie „${id}”.`);
    return t;
  });
  if (tasks.length !== tasksById.size) throw new Error(`Karta ${spec.id}: taskOrder musi wymienić wszystkie zadania (${tasksById.size}).`);

  return {
    id: spec.id,
    title: spec.title,
    part: 8,
    level: spec.level,
    requires: spec.requires,
    ...(spec.defaultSeed === undefined ? {} : { defaultSeed: spec.defaultSeed }),
    question: (s, env) => resolve(spec.question, ctx(s, env)),
    params: spec.params ?? [],
    setup: (env) => {
      const data = spec.data(env);
      return { index: 0, data, result: spec.test(data), sim: null, extra: null };
    },
    steps: steps.map(toStep),
    view,
    sandbox: spec.sandbox,
    traps: spec.traps,
    tasks,
    sheet: buildSheet(spec),
  };
}

// ───────────────────────────── treści domyślne etapów ─────────────────────────────

type StageDefaults<D, X> = Partial<Record<CardStage, { what: CardText<D, X>; why: CardText<D, X>; formulas?: (c: CardCtx<D, X>) => LiveFormula[] }>>;

export function stageDefaults<D, X>(spec: TestCardSpec<D, X>): StageDefaults<D, X> {
  const statLabel = (c: CardCtx<D, X>): string => spec.nullDist.statLabel ?? c.result.statisticName;
  return {
    swiat: {
      what: (c) =>
        `Wyobrażamy sobie świat, w którym efektu nie ma ([[hipoteza zerowa]]). Miara testowa skakałaby w nim według rozkładu: ${spec.nullDist.name(c.result)}. Nasz wynik ${statLabel(c)} = ${fmtFixed(observedOf(spec.nullDist, c.result), spec.nullDist.digits ?? 2)}; pole ogonów dalej od środka to [[wartość p]] = ${fmtP(c.result.pValue)}.`,
      why: 'Wartość p mówi, jak często świat bez efektu dawałby wynik co najmniej tak skrajny jak nasz. Nie jest szansą, że efekt istnieje.',
      formulas: (c) => [formula(term('wartość p', c.result.pValue, 3, 'p'), [term(`pole ${tailsText(tailsOf(spec.nullDist, c.result)) === 'dwustronnie' ? 'obu ogonów' : 'ogona'} rozkładu bez efektu za wynikiem`, c.result.pValue, 3, 'ogon')])],
    },
    zalozenia: {
      what: () => `Karta wymienia, kiedy wynikowi wierzyć: ${spec.assumptions.map((a, i) => `(${LETTERS[i]}) ${a.text}`).join(' ')}`,
      why: 'Wartość p jest uczciwa tylko wtedy, gdy założenia stoją; skutki złamania pokazują pułapki i zadania karty.',
    },
    efekt: {
      what: (c) => {
        const r = c.result;
        const est = r.estimate === undefined ? '' : ` Oszacowanie: ${fmtSigned(r.estimate, 2)}${r.ci ? `, przedział ${fmtInt(r.ci.level * 100)}%: ${fmtFixed(r.ci.lower, 2)} … ${fmtFixed(r.ci.upper, 2)}` : ''}.`;
        const eff = r.effects.length > 0 ? ` ${r.effects.map((e) => `${e.name}: ${fmtFixed(e.value, 2)}`).join('; ')}.` : '';
        return `Sama wartość p nie mówi, jak duża jest zmiana.${est}${eff}`;
      },
      why: 'Raport podaje wielkość zmiany w jednostkach danych i jej niepewność — „istotne” nie znaczy „duże”.',
    },
    symulacja: {
      what: (c) => {
        const sim = c.sim;
        if (!sim) return 'Symulacja jeszcze nie ruszyła.';
        const n = sim.values.length;
        const base = `${spec.simulation.name}: ${fmtInt(n)} razy budujemy nowy zbiór z tych samych danych i liczymy miarę od nowa.`;
        return spec.simulation.kind === 'permutation'
          ? `${base} Wyników co najmniej tak skrajnych jak nasz było ${fmtInt(sim.extreme)}, więc wartość p z symulacji to ok. ${fmtP(sim.pValue)} (wzór: ${fmtP(c.result.pValue)}).`
          : `${base}${sim.interval ? ` Przedział z losowań: ${fmtFixed(sim.interval.lower, 2)} … ${fmtFixed(sim.interval.upper, 2)}.` : ''}`;
      },
      why: 'Symulacja nie potrzebuje wzoru na rozkład. Gdy daje ten sam wniosek, wzór był dobrym skrótem; gdy nie — któreś założenie nie stoi.',
      formulas: (c) =>
        c.sim && spec.simulation.kind === 'permutation'
          ? [formula(term('wartość p z symulacji', c.sim.pValue, 4, 'symulacja'), [term('skrajne wyniki plus jeden', c.sim.extreme + 1, 0), '/', term('wszystkie losowania plus jeden', c.sim.values.length + 1, 0)])]
          : [],
    },
  };
}

// ───────────────────────────── ściąga ─────────────────────────────

/** Ściąga autora uzupełniona o założenia, świat bez efektu i odpowiednik symulacyjny (z danych karty przy ziarnie domyślnym). */
export function buildSheet<D, X>(spec: TestCardSpec<D, X>): Sheet {
  const env = makeEnv(spec.defaultSeed ?? DEFAULT_SEED, defaultParams(spec.params ?? []));
  const r = spec.test(spec.data(env));
  const sim = spec.simulation;
  const words: Sheet['words'] = [
    ...spec.sheet.words,
    { name: 'świat bez efektu i wartość p', formula: `pole ${tailsText(tailsOf(spec.nullDist, r)) === 'dwustronnie' ? 'obu ogonów' : 'ogona'} rozkładu bez efektu (${spec.nullDist.name(r)}) za wynikiem` },
    { name: 'założenia', formula: spec.assumptions.map((a) => a.short).join('; ') },
    {
      name: 'odpowiednik symulacyjny',
      formula:
        sim.kind === 'permutation'
          ? `${sim.name}: ${fmtInt(sim.resamples)} razy → wartość p = (liczba co najmniej tak skrajnych + 1) / (liczba tasowań + 1)`
          : `${sim.name}: ${fmtInt(sim.resamples)} losowań ze zwracaniem → przedział z percentyli wyników`,
    },
  ];
  const sheet: Sheet = { words, english: spec.sheet.english, python: spec.sheet.python, sql: spec.sheet.sql, links: spec.sheet.links };
  if (spec.sheet.symbols) sheet.symbols = spec.sheet.symbols;
  return sheet;
}
