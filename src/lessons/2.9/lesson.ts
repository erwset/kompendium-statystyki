/**
 * LEKCJA 2.9 „Ile błędów średnio na sesję?” — zmienna losowa, rozkład prawdopodobieństwa i wartość oczekiwana
 * jako punkt równowagi belki z masami-szansami (docs/specs/2.9.md).
 *
 * Układ plików lekcji:
 *   model.ts   — stałe przebiegu i czyste obliczenia (tabela szans, wkłady, przechył belki, dane),
 *   scene.ts   — budowa obrazu: belka, podpora, stosy klocków, bloki-masy, słupki wkładów, wykres dni,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan to faza + surowe wyniki generatora (kolejka 1 000 sesji jako indeksy wartości, dzienne sumy z kroku 7)
 * i ustawienie suwaka z kroku 5. Liczby we wzorach, podpisach i tekstach są liczone z tych danych albo ze stałych.
 */
import { lerp, lerp3, lerpCamera, mixBlocks, mixLabels, ease, clamp01 } from '../../engine/anim';
import { fmtCount, fmtCountCase as fmtCountCaseEngine, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, FormulaTerm, LabelItem, Lesson, OverlaySpec, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  CRASH_P,
  DAYS,
  DAY_SESSIONS,
  EXTREME_ALT,
  EXTREME_INDEX,
  EXTREME_SLIDER,
  GUESS_SLIDER,
  LAYER_SIDE,
  SESSIONS,
  START_SUPPORT,
  STEP_ORDER,
  TABLE,
  VALUES,
  contributions,
  countsOf,
  dataMean,
  dataModes,
  drawDays,
  drawQueue,
  expected,
  exactCounts,
  guessVerdict,
  plainMean,
  tableOf,
  tiltDeg,
  totalProb,
  withExtreme,
  type StepId,
  type Table,
} from './model';
import {
  CAM_DAY,
  CAM_MAIN,
  bledow,
  beamScene,
  contribFormula,
  countLabels as countLabelsOf,
  dayChartActors,
  dayLineLabel,
  ev,
  evBledu,
  evLabel,
  expectedFormula,
  massSize,
  massBlocks,
  modeLabel,
  onBeam,
  pose,
  SUPPORT,
  pr,
  probLabels,
  queuePosition,
  QUEUE_FRONT,
  sesji,
  sessionBlocks,
  sessionInfo,
  sessionSize,
  stackHull,
  stackPositions,
  term,
  tiltText,
  xOf,
  type BeamOptions,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Kolejka sesji: indeks wartości w tabeli (0…3) dla każdej sesji; liczebności dokładne, kolejność z ziarna. */
  queue: Uint8Array;
  /** Wartość skrajna (seria przy awarii) — z suwaka w kroku 5, poza nim wartość z tabeli. */
  extreme: number;
  /** Krok 7 i dalej: dzienne sumy błędów z symulacji. */
  days: number[] | null;
}

/** Id predykcji z kroku 2 — pod tym kluczem w env.answers leży typ użytkownika (położenie podpory). */
export const PREDICT_SUPPORT = '2.9-p-podpora';

const AXIS = VALUES[VALUES.length - 1];
const X3 = VALUES[EXTREME_INDEX];
const AXIS_TITLE = 'liczba błędów w sesji';
const CRASH_TABLE: Table = { values: [0, 1], probs: [1 - CRASH_P, CRASH_P] };
/** Liczby bez losowania (tabela ze stałych) — do tytułów i predykcji, które muszą być napisami stałymi. */
const E0 = expected(TABLE);
const C0 = exactCounts(SESSIONS, TABLE.probs);

function setup(env: Env): State {
  return { phase: 'pytanie', queue: drawQueue(env), extreme: X3, days: null };
}

const extremeOf = (env: Env): number => {
  const v = env.params.extreme;
  return typeof v === 'number' ? v : X3;
};

function guessOf(env: Env): number | null {
  const v = env.answers[PREDICT_SUPPORT];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

const dataTable = (s: State): Table => tableOf(s.queue);

// ───────────────────────────── podpisy ─────────────────────────────

const countLabels = (s: State, t: Table, support: number, deg: number, axisMax: number, counts: number[] = countsOf(s.queue)): LabelItem[] =>
  countLabelsOf(t, counts, support, deg, axisMax);

function modeLabels(t: Table, support: number, axisMax: number): LabelItem[] {
  const top = Math.max(...t.probs);
  const k = t.probs.findIndex((p) => p === top);
  return [modeLabel(pose(support, tiltDeg(t, support), axisMax), t.values[k], axisMax, massSize(top, axisMax)[1], top)];
}

function guessLabel(env: Env, axisMax: number): LabelItem[] {
  const g = guessOf(env);
  if (g === null) return [];
  return [{ key: 'typ', pos: [xOf(Math.min(g, axisMax), axisMax), 0.02, QUEUE_FRONT - 0.6], text: `Twój typ: ${fmtFixed(g, 2)}`, style: 'muted', color: 'ink', anchor: 'top', tags: ['typ'] }];
}

const massInfo = (t: Table) => (k: number): string => `${bledow(t.values[k])} w sesji: szansa ${pr(t.probs[k])}`;
const crashInfo = (k: number): string => (k === 0 ? `bez awarii: szansa ${pr(CRASH_TABLE.probs[0])}` : `awaria: szansa ${pr(CRASH_TABLE.probs[1])}`);

function actorItemsOf(spec: SceneSpec, id: string): BlockItem[] {
  const a = spec.actors.find((x) => x.id === id);
  return a && a.kind === 'blocks' ? a.items : [];
}

function setItems(spec: SceneSpec, id: string, items: BlockItem[]): SceneSpec {
  return { ...spec, actors: spec.actors.map((a) => (a.id === id && a.kind === 'blocks' ? { ...a, items } : a)) };
}

function distributionTable(s: State): OverlaySpec {
  const t = dataTable(s);
  const c = countsOf(s.queue);
  return {
    kind: 'table',
    id: 'rozklad',
    title: 'rozkład prawdopodobieństwa',
    columns: ['liczba błędów', 'sesje', 'szansa'],
    rows: t.values.map((v, k) => ({ header: fmtInt(v), cells: [{ text: fmtInt(c[k]), tag: `w${k}` }, { text: pr(t.probs[k]), tag: `w${k}`, strong: true }] })),
    placement: 'corner',
  };
}

// ───────────────────────────── obraz dla każdej fazy ─────────────────────────────

/** Opis belki w danej fazie (bez kamery wykresu); `view` i klatki animacji z niego korzystają. */
function stage(s: State, env: Env): BeamOptions {
  const t = dataTable(s);
  const m = expected(t);
  const base = { table: t, axisMax: AXIS, axisTitle: AXIS_TITLE, camera: CAM_MAIN };
  const supportInfo = (x: number): string => `podpora w punkcie ${ev(x)}`;
  switch (s.phase) {
    case 'pytanie':
      return {
        ...base,
        support: START_SUPPORT,
        tilt: 0,
        supportInfo: supportInfo(START_SUPPORT),
        labels: [{ key: 'kolejka', pos: [0, 0.02, QUEUE_FRONT + 0.2], text: `${sesji(s.queue.length)} w kolejce`, style: 'title', anchor: 'top' }],
        caption: 'Szare klocki to sesje w kolejce: jeszcze nie wiemy, ile błędów miała każda z nich. Belka jest pusta, podpora stoi pośrodku podziałki.',
      };
    case 'liczba':
      return {
        ...base,
        support: START_SUPPORT,
        queue: s.queue,
        supportInfo: supportInfo(START_SUPPORT),
        labels: countLabels(s, t, START_SUPPORT, tiltDeg(t, START_SUPPORT), AXIS),
        caption: `Każda sesja stoi przy swojej liczbie błędów. Liczby nad stosami: ile sesji jest w stosie. Pomarańczowe klocki mają co najmniej jeden błąd, niebieskie — żadnego. Podpora stoi w ${fmtInt(START_SUPPORT)}, więc ${tiltText(tiltDeg(t, START_SUPPORT))}.`,
      };
    case 'rownowaga':
      return {
        ...base,
        support: m,
        queue: s.queue,
        supportInfo: supportInfo(m),
        labels: [...countLabels(s, t, m, tiltDeg(t, m), AXIS), evLabel(xOf(m, AXIS), `średnia: ${ev(m)}`), ...guessLabel(env, AXIS)],
        caption: `Podpora stoi w punkcie ${ev(m)} i belka jest pozioma: to średnia liczba błędów na sesję.`,
      };
    case 'szanse':
      return {
        ...base,
        support: m,
        masses: true,
        massInfo: massInfo(t),
        supportInfo: supportInfo(m),
        labels: [...probLabels(t, m, 0, AXIS), evLabel(xOf(m, AXIS), `wartość oczekiwana: ${ev(m)}`)],
        caption: 'Stosy zamienione w bloki-masy: wysokość bloku to szansa danej liczby błędów. Masy razem dają 1. Podpora nie musiała się ruszyć.',
      };
    case 'typowa':
    case 'odpowiedz':
      return {
        ...base,
        support: m,
        masses: true,
        contrib: s.phase === 'odpowiedz',
        massInfo: massInfo(t),
        supportInfo: supportInfo(m),
        labels: [...probLabels(t, m, 0, AXIS), ...modeLabels(t, m, AXIS), evLabel(xOf(m, AXIS), `wartość oczekiwana: ${ev(m)}`)],
        caption:
          s.phase === 'typowa'
            ? 'Podpis nad lewym blokiem: najczęstsza wartość. Podpis pod podporą: wartość oczekiwana. To dwa różne miejsca na tej samej belce.'
            : 'Cały obraz naraz: masy-szanse, punkt równowagi, najczęstsza wartość i słupki wkładów przed belką.',
      };
    case 'dzwignia': {
      const tx = withExtreme(t, s.extreme);
      const mx = expected(tx);
      return {
        ...base,
        table: tx,
        axisMax: EXTREME_ALT,
        support: mx,
        masses: true,
        contrib: true,
        massInfo: massInfo(tx),
        supportInfo: supportInfo(mx),
        labels: [evLabel(xOf(mx, EXTREME_ALT), `wartość oczekiwana: ${ev(mx)}`)],
        caption: `Słupki przed belką: wkład każdej wartości, czyli wartość × szansa. Podziałka sięga do ${fmtInt(EXTREME_ALT)}, żeby zmieścić dłuższą serię.`,
      };
    }
    case 'tak-nie': {
      const mc = expected(CRASH_TABLE);
      return {
        ...base,
        table: CRASH_TABLE,
        axisMax: 1,
        axisTitle: 'czy w sesji była awaria',
        axisLabel: (v) => (v === 0 ? '0 = nie' : '1 = tak'),
        support: mc,
        masses: true,
        massInfo: crashInfo,
        supportInfo: supportInfo(mc),
        labels: [...probLabels(CRASH_TABLE, mc, 0, 1), evLabel(xOf(mc, 1), `wartość oczekiwana: ${ev(mc)}`)],
        caption: 'Inna zmienna: 0 — sesja bez awarii (niebieski blok), 1 — z awarią (pomarańczowy). Podpora stoi tam, gdzie szansa awarii.',
      };
    }
    case 'dzien':
      return {
        ...base,
        support: m,
        masses: true,
        massInfo: massInfo(t),
        supportInfo: supportInfo(m),
        labels: [...probLabels(t, m, 0, AXIS), evLabel(xOf(m, AXIS), `na sesję: ${ev(m)}`)],
        camera: CAM_DAY,
        caption: `Nad belką: suma błędów każdego z ${fmtInt(DAYS)} symulowanych dni (kropki) i oczekiwana liczba błędów dziennie (linia).`,
      };
  }
}

const dayExpected = (s: State): number => DAY_SESSIONS * expected(dataTable(s));

function view(s: State, env: Env): SceneSpec {
  const o = stage(s, env);
  let spec = beamScene(o);
  if (s.phase === 'pytanie') spec = setItems(spec, 'sesje', queueItems(s));
  if (s.phase === 'szanse') spec = { ...spec, overlays: [distributionTable(s)] };
  if (s.phase === 'dzien' && s.days) spec = withDayChart(spec, s.days, dayExpected(s), s.days.length, 1, 1);
  return spec;
}

function queueItems(s: State): BlockItem[] {
  const size = sessionSize(AXIS);
  return Array.from(s.queue, (_, i) => ({ key: i, pos: queuePosition(i), size, color: 'neutral' as const, info: sessionInfo(i, null) }));
}

function withDayChart(spec: SceneSpec, days: number[], d: number, shown: number, fade: number, opacity: number): SceneSpec {
  const labels = spec.actors.map((a) => (a.kind === 'labels' && a.id === 'podpisy' ? { ...a, items: [...a.items, dayLineLabel(days, d, `oczekiwanie: ${fmtInt(d)}`, opacity)] } : a));
  return { ...spec, actors: [...labels, ...dayChartActors(days, d, shown, fade, opacity)] };
}

// ───────────────────────────── animacje kroków ─────────────────────────────

/** Mieszanka dwóch obrazów belki: klocki i podpisy jadą (wspólne klucze), osie przenikają się w połowie, kamera jedzie. */
function mixScenes(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const ids = [...new Set([...a.actors.map((x) => x.id), ...b.actors.map((x) => x.id)])];
  const actors: ActorSpec[] = [];
  for (const id of ids) {
    const x = a.actors.find((q) => q.id === id);
    const y = b.actors.find((q) => q.id === id);
    if (x && y && x.kind === 'blocks' && y.kind === 'blocks') actors.push({ ...y, items: mixBlocks(x.items, y.items, p) });
    else if (x && y && x.kind === 'labels' && y.kind === 'labels') actors.push({ ...y, items: mixLabels(x.items, y.items, p) });
    else if (x && y && x.kind === 'axis' && y.kind === 'axis') actors.push(p < 0.5 ? { ...x, opacity: 1 - 2 * p } : { ...y, opacity: 2 * p - 1 });
    else if (x && y) actors.push(p < 0.5 ? x : y);
    else if (x) actors.push(x.kind === 'blocks' ? { ...x, items: x.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * (1 - p) })) } : x);
    else if (y) actors.push(y.kind === 'blocks' ? { ...y, items: y.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * p })) } : y);
  }
  return { camera: lerpCamera(a.camera, b.camera, p), actors, caption: b.caption };
}

interface ArrivalCache {
  table: Table;
  finalTilt: number;
  from: Vec3[];
  /** Położenia w stosach przy poziomej belce (obracane w każdej klatce o bieżący kąt). */
  level: Vec3[];
  /** Klocki gotowe do podmiany położenia: po zejściu z kolejki i jeszcze w kolejce. */
  done: BlockItem[];
  waiting: BlockItem[];
}
const arrivalCache = new WeakMap<State, ArrivalCache>();
const SPAN = 0.7;
const FLY = 0.3;

function arrivalParts(prev: State, next: State): ArrivalCache {
  let c = arrivalCache.get(next);
  if (!c) {
    const table = dataTable(next);
    const queueBlocks = queueItems(prev);
    const level = stackPositions(next.queue, table, pose(START_SUPPORT, 0, AXIS), AXIS);
    const done = sessionBlocks(next.queue, table, level, AXIS);
    c = { table, finalTilt: tiltDeg(table, START_SUPPORT), from: queueBlocks.map((b) => b.pos), level, done, waiting: queueBlocks };
    arrivalCache.set(next, c);
  }
  return c;
}

/** Krok 1: klocki po kolei schodzą z kolejki na belkę; belka przechyla się w miarę przybywania sesji. */
function arrivalFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const c = arrivalParts(prev, next);
  const n = next.queue.length;
  const qs = new Float64Array(n);
  const arrivedCounts = new Array<number>(c.table.values.length).fill(0);
  let arrived = 0;
  for (let i = 0; i < n; i++) {
    qs[i] = clamp01((t - (SPAN * i) / n) / FLY);
    if (qs[i] >= 1) {
      arrived++;
      arrivedCounts[next.queue[i]]++;
    }
  }
  const deg = c.finalTilt * ease(arrived / n);
  const p = pose(START_SUPPORT, deg, AXIS);
  const items: BlockItem[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const q = ease(qs[i]);
    const l = c.level[i];
    const pos = lerp3(c.from[i], onBeam(p, l[0], l[1] - SUPPORT.top, l[2]), q);
    pos[1] += 1.2 * Math.sin(Math.PI * q);
    items[i] = { ...(q > 0 ? c.done[i] : c.waiting[i]), pos };
  }
  const o = stage(next, env);
  const spec = beamScene({ ...o, queue: undefined, tilt: deg, labels: countLabels(next, c.table, START_SUPPORT, deg, AXIS, arrivedCounts), caption: 'Sesje schodzą z kolejki i stają przy swojej liczbie błędów.' });
  return setItems(spec, 'sesje', items);
}

/** Krok 2: podpora jedzie do punktu równowagi; belka poziomieje, gdy momenty się wyrównują. */
function balanceFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const o = stage(next, env);
  const support = lerp(START_SUPPORT, o.support, ease(t));
  const deg = tiltDeg(o.table, support);
  const ev0 = evLabel(xOf(o.support, AXIS), `średnia: ${ev(o.support)}`);
  return beamScene({
    ...o,
    support,
    tilt: deg,
    labels: [...countLabels(next, o.table, support, deg, AXIS), { ...ev0, opacity: clamp01((t - 0.8) / 0.2) }, ...guessLabel(env, AXIS)],
    supportInfo: `podpora w punkcie ${ev(support)}`,
    caption: 'Podpora jedzie wzdłuż belki.',
  });
}

interface MeltCache {
  env: Env;
  nv: SceneSpec;
  stacks: BlockItem[];
  hulls: BlockItem[];
  masses: BlockItem[];
  labelsBefore: LabelItem[];
  labelsAfter: LabelItem[];
}
const meltCache = new WeakMap<State, MeltCache>();

const labelItemsOf = (spec: SceneSpec): LabelItem[] => {
  const a = spec.actors.find((x) => x.id === 'podpisy');
  return a && a.kind === 'labels' ? a.items : [];
};

/** Krok 3: klocki gasną, a w ich miejscu stoją bryły stosów, które zmieniają się w bloki-masy. */
function meltFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const A = 0.4;
  let c = meltCache.get(next);
  if (!c || c.env !== env) {
    const pv = view(prev, env);
    const nv = view(next, env);
    const t0 = dataTable(next);
    const p = pose(expected(t0), 0, AXIS);
    const counts = countsOf(next.queue);
    c = {
      env,
      nv: { ...nv, overlays: undefined, caption: 'Każdy stos zamienia się w jeden blok o objętości proporcjonalnej do liczby sesji.' },
      stacks: actorItemsOf(pv, 'sesje'),
      hulls: t0.values.map((_, k) => stackHull(k, counts[k], t0, p, AXIS)),
      masses: massBlocks(t0, p, AXIS, massInfo(t0)),
      labelsBefore: labelItemsOf(pv),
      labelsAfter: labelItemsOf(nv),
    };
    meltCache.set(next, c);
  }
  const fadeIn = clamp01(t / A);
  const sessions = t < A ? c.stacks.map((it) => ({ ...it, opacity: 1 - fadeIn })) : [];
  const masses = t < A ? c.hulls.map((h) => ({ ...h, opacity: fadeIn })) : mixBlocks(c.hulls, c.masses, ease((t - A) / (1 - A)));
  const spec = setItems(setItems(c.nv, 'sesje', sessions), 'masy', masses);
  const labels = t < 0.5 ? c.labelsBefore : c.labelsAfter;
  return { ...spec, actors: spec.actors.map((a) => (a.id === 'podpisy' && a.kind === 'labels' ? { ...a, items: labels } : a)) };
}

const dayCache = new WeakMap<State, { pv: SceneSpec; base: SceneSpec }>();

/** Krok 7: belka wraca do liczby błędów, kamera jedzie wyżej, potem kropki dni pojawiają się po kolei. */
function dayFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const days = next.days!;
  const d = dayExpected(next);
  const A = 0.3;
  let c = dayCache.get(next);
  if (!c) {
    c = { pv: view(prev, env), base: beamScene(stage(next, env)) };
    dayCache.set(next, c);
  }
  const base = c.base;
  if (t < A) {
    const p = ease(t / A);
    return withDayChart(mixScenes(c.pv, base, p), days, d, 0, 1, p);
  }
  const shown = ((t - A) / (1 - A)) * days.length;
  const whole = Math.ceil(shown);
  return withDayChart(base, days, d, whole, shown - Math.floor(shown) || 1, 1);
}

// ───────────────────────────── predykcja (krok 2) ─────────────────────────────

const C0_SUM = C0.reduce((a, n, k) => a + n * VALUES[k], 0);
const PLAIN = plainMean(VALUES);

function balanceComment(g: number, truth: number): string {
  if (guessVerdict(g, truth) === 'trafione') return 'Trafione: podpora stoi tam, gdzie średnia liczba błędów.';
  const ratio = C0[0] / C0[EXTREME_INDEX];
  if (Math.abs(g - PLAIN) <= 0.15) {
    return `${fmtNum(PLAIN, 2)} to środek między samymi wartościami ${fmtList(VALUES.map((v) => fmtInt(v)))}. Tak stanęłaby podpora, gdyby każdy stos ważył tyle samo. A stos przy 0 jest ${krotnie(ratio)} cięższy niż stos przy ${fmtInt(X3)}.`;
  }
  return g > truth
    ? `Za daleko w prawo. Stos przy ${fmtInt(X3)} ciągnie mocno, bo stoi daleko, ale jest na nim tylko ${sesji(C0[EXTREME_INDEX])}, a przy 0 — ${sesji(C0[0])}.`
    : `Za daleko w lewo. Najwięcej sesji stoi przy 0, ale stosy przy ${fmtList(VALUES.slice(1).map((v) => fmtInt(v)))} ciągną w prawo — tym mocniej, im dalej stoją.`;
}

const predictSupport: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SUPPORT,
  title: 'gdzie belka stanie poziomo',
  prompt: `Podpora stoi w punkcie ${fmtInt(START_SUPPORT)} i belka przechyla się w lewo.\n\n**Gdzie trzeba przesunąć podporę, żeby belka stanęła poziomo?** Nie licz — ustaw suwak tam, gdzie podpowiada intuicja.`,
  input: { type: 'slider', min: GUESS_SLIDER.min, max: GUESS_SLIDER.max, step: GUESS_SLIDER.step, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Belka stoi poziomo, gdy masy po obu stronach podpory ciągną tak samo mocno. Klocek daleko od podpory ciągnie mocniej niż bliski.',
    `Najwięcej klocków stoi przy 0. Stos przy ${fmtInt(X3)} jest mały, ale stoi najdalej.`,
    `Punkt równowagi to średnia: suma błędów / liczba sesji = (${C0.map((n, k) => `${fmtInt(VALUES[k])} × ${fmtInt(n)}`).join(' + ')}) / ${fmtInt(SESSIONS)} = ${fmtInt(C0_SUM)} / ${fmtInt(SESSIONS)} = ${ev(C0_SUM / SESSIONS)}.`,
  ],
  explanation: 'Punkt równowagi belki to średnia liczba błędów na sesję — tak jak w lekcji 1.1.',
  reveal(answer, state) {
    const s = state as State;
    const truth = dataMean(s.queue);
    const g = Number(answer);
    return { truthText: ev(truth), verdict: guessVerdict(g, truth), comment: balanceComment(g, truth) };
  },
  samples: { correct: Math.round(E0 / GUESS_SLIDER.step) * GUESS_SLIDER.step, wrong: PLAIN },
};

// ───────────────────────────── kroki ─────────────────────────────

const valuesList = (t: Table, f: (k: number) => string): string => fmtList(t.values.map((v, k) => `${f(k)} przy ${fmtInt(v)}`));

const steps: Array<Step<State>> = [
  {
    id: 'liczba',
    title: 'Liczba przypisana sesji',
    what: (s) => {
      const c = countsOf(s.queue);
      return `${sesji(s.queue.length)} schodzi po kolei z kolejki na belkę. Każda sesja staje w stosie przy swojej liczbie błędów: ${valuesList(dataTable(s), (k) => fmtInt(c[k]))}. Klocki z co najmniej jednym błędem są pomarańczowe, bez błędu — niebieskie. Stosy mają podstawę ${fmtInt(LAYER_SIDE)} × ${fmtInt(LAYER_SIDE)} klocków, więc wysokość stosu pokazuje, ile w nim sesji.\n\nReguła „sesja → liczba błędów w niej” to [[zmienna losowa]] (random variable): liczba, której wartość poznajemy dopiero po sesji.`;
    },
    why: (s) =>
      `Do tej pory pytaliśmy o zdarzenia tak/nie, np. „czy sesja miała błąd”. Zmienna losowa daje każdej sesji liczbę, a na liczbach można liczyć: dodawać je i uśredniać. Podpora stoi w punkcie ${fmtInt(START_SUPPORT)}, a większość klocków jest na lewo od niej — dlatego ${tiltText(tiltDeg(dataTable(s), START_SUPPORT))}. Następny krok szuka miejsca, w którym belka się zrównoważy.`,
    formulas: (s) => {
      const c = countsOf(s.queue);
      const expr: Array<string | FormulaTerm> = [];
      c.forEach((n, k) => {
        if (k > 0) expr.push('+');
        expr.push(term(`sesje z liczbą błędów ${fmtInt(VALUES[k])}`, n, fmtInt(n), `w${k}`));
      });
      return [{ result: term('wszystkie sesje', s.queue.length, fmtInt(s.queue.length)), expr }];
    },
    apply: (s) => ({ ...s, phase: 'liczba' }),
    animate: { duration: 5, frame: arrivalFrame, lead: (s) => `${sesji(s.queue.length)} schodzi z kolejki na belkę.` },
  },
  {
    id: 'rownowaga',
    title: 'Gdzie belka stanie poziomo?',
    what: (s) => {
      const m = dataMean(s.queue);
      return `Podpora jedzie z punktu ${fmtInt(START_SUPPORT)} do ${ev(m)} i belka staje poziomo. Ten punkt to [[średnia]] liczba błędów na sesję: suma błędów wszystkich sesji podzielona przez liczbę sesji.`;
    },
    why: (s) => {
      const c = countsOf(s.queue);
      return `To przypomnienie z lekcji 1.1: średnia to punkt równowagi belki. Klocek daleko od podpory ciągnie mocniej niż bliski, dlatego mały stos przy ${fmtInt(X3)} (${sesji(c[EXTREME_INDEX])}) przesuwa podporę wyraźnie w prawo od 0, choć przy 0 stoi ${sesji(c[0])}. W następnym kroku zamienimy liczby sesji na szanse i sprawdzimy, czy podpora musi się ruszyć.`;
    },
    formulas: (s) => {
      const c = countsOf(s.queue);
      const total = c.reduce((a, n, k) => a + n * VALUES[k], 0);
      const expr: Array<string | FormulaTerm> = [];
      c.forEach((n, k) => {
        if (k > 0) expr.push('+');
        expr.push(term('liczba błędów', VALUES[k], fmtInt(VALUES[k])), '×', term(`sesje z liczbą błędów ${fmtInt(VALUES[k])}`, n, fmtInt(n), `w${k}`));
      });
      return [
        { result: term('suma błędów', total, fmtInt(total)), expr },
        {
          result: term('średnia liczba błędów na sesję', total / s.queue.length, ev(total / s.queue.length), 'podpora'),
          expr: [term('suma błędów', total, fmtInt(total)), '/', term('liczba sesji', s.queue.length, fmtInt(s.queue.length))],
        },
      ];
    },
    predict: predictSupport,
    apply: (s) => ({ ...s, phase: 'rownowaga' }),
    animate: { duration: 3.5, frame: balanceFrame, lead: 'Podpora jedzie wzdłuż belki.' },
  },
  {
    id: 'szanse',
    title: 'Z liczebności na szanse',
    what: (s) => {
      const t = dataTable(s);
      const m = expected(t);
      return `Każdy stos zamieniamy w jeden blok-masę: liczbę sesji w stosie dzielimy przez ${fmtInt(s.queue.length)}. Wychodzi ${valuesList(t, (k) => pr(t.probs[k]))}; razem ${pr(totalProb(t))}. Podpora zostaje w ${ev(m)}, belka dalej stoi poziomo.\n\nTabela „wartość → szansa” w rogu to [[rozkład prawdopodobieństwa]] (probability distribution) liczby błędów. Suma „wartość × szansa” daje punkt równowagi; ta liczba to [[wartość oczekiwana]] (expected value).`;
    },
    why: (s) =>
      `Do policzenia punktu równowagi nie potrzeba listy ${fmtInt(s.queue.length)} sesji — wystarczy tabela szans. Wynik jest ten sam, bo wszystkie stosy podzieliliśmy przez tę samą liczbę, a belka reaguje tylko na proporcje mas. Dzięki temu wartość oczekiwaną da się policzyć także wtedy, gdy znamy same szanse, np. z dokumentacji modułu. W następnym kroku sprawdzimy, co ta liczba mówi o pojedynczej sesji.`,
    formulas: (s) => {
      const t = dataTable(s);
      const c = countsOf(s.queue);
      const sumExpr: Array<string | FormulaTerm> = [];
      t.probs.forEach((p, k) => {
        if (k > 0) sumExpr.push('+');
        sumExpr.push(term(`szansa: ${bledow(t.values[k])}`, p, pr(p), `w${k}`));
      });
      return [
        {
          result: term(`szansa: ${bledow(t.values[1])}`, t.probs[1], pr(t.probs[1]), 'w1'),
          expr: [term(`sesje z liczbą błędów ${fmtInt(t.values[1])}`, c[1], fmtInt(c[1]), 'w1'), '/', term('wszystkie sesje', s.queue.length, fmtInt(s.queue.length))],
          note: 'Tak samo dla każdej wartości: liczba sesji w stosie podzielona przez liczbę wszystkich sesji.',
        },
        { result: term('suma szans', totalProb(t), pr(totalProb(t))), expr: sumExpr },
        { ...expectedFormula(t), note: 'Najedź na składnik: podświetli się blok, z którego pochodzi szansa.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 'szanse' }),
    animate: { duration: 3.5, frame: meltFrame, lead: 'Każdy stos zamieniamy w jeden blok.' },
  },
  {
    id: 'typowa',
    title: `${evBledu(E0)} — takiej sesji nie ma`,
    what: (s) => {
      const t = dataTable(s);
      const m = expected(t);
      const md = dataModes(s.queue);
      const top = Math.max(...t.probs);
      return `Na belce stoją dwa podpisy. Nad lewym blokiem: [[dominanta|najczęstsza wartość]] (mode) — ${fmtList(md.map((v) => bledow(v)))}, tak jest w ${fmtPct(top)} sesji. Pod podporą: wartość oczekiwana, ${ev(m)}. Żadna sesja nie ma ${evBledu(m)}: liczba błędów w sesji to zawsze liczba całkowita.`;
    },
    why: () =>
      `Wartość oczekiwana to średnia „na dłuższą metę”: ile błędów przypada na sesję, gdy zsumujemy wiele sesji. Nie jest przepowiednią dla jednej sesji, bo ta ma ${fmtList(VALUES.map((v) => fmtInt(v)), 'albo')} błędów. Najczęstsza wartość i wartość oczekiwana odpowiadają na różne pytania: „jaka sesja zdarza się najczęściej” i „ile błędów średnio na sesję”. Skąd się bierze tak duża różnica między nimi, pokaże następny krok.`,
    formulas: (s) => {
      const t = dataTable(s);
      const c = countsOf(s.queue);
      const k = t.probs.indexOf(Math.max(...t.probs));
      return [
        {
          result: term(`szansa najczęstszej wartości (${bledow(t.values[k])})`, t.probs[k], pr(t.probs[k]), `w${k}`),
          expr: [term(`sesje z liczbą błędów ${fmtInt(t.values[k])}`, c[k], fmtInt(c[k]), `w${k}`), '/', term('wszystkie sesje', s.queue.length, fmtInt(s.queue.length))],
        },
        { ...expectedFormula(t), note: 'Wynik nie jest liczbą całkowitą, więc żadna sesja nie ma dokładnie tylu błędów.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 'typowa' }),
  },
  {
    id: 'dzwignia',
    title: 'Dźwignia daleko od środka',
    what: (s) => {
      const t = withExtreme(dataTable(s), s.extreme);
      const c = contributions(t);
      const same = Math.abs(c[EXTREME_INDEX] - c[1]) < 1e-9;
      const cmp = same
        ? `${fmtPct(t.probs[EXTREME_INDEX])} sesji z serią daje tyle samo co ${fmtPct(t.probs[1])} sesji z jednym błędem.`
        : `Wkład serii jest ${krotnie(c[EXTREME_INDEX] / c[1])} większy niż wkład wszystkich sesji z jednym błędem.`;
      return `Przed belką stoją słupki wkładów: wkład = wartość × szansa. Wkłady to ${valuesList(t, (k) => ev(c[k]))}. ${cmp}\n\nSuwak „seria przy awarii” zmienia, ile błędów ma sesja z serią; jej szansa zostaje ${pr(t.probs[EXTREME_INDEX])}. Teraz seria ma ${bledow(s.extreme)}, a podpora stoi w ${ev(expected(t))}.`;
    },
    why: (s) => {
      const t = dataTable(s);
      const alt = withExtreme(t, EXTREME_ALT);
      return `Rzadkie, ale duże wartości mocno przesuwają wartość oczekiwaną — jak daleki klocek, który przechylał belkę w lekcji 1.1. Szansa serii zostaje ta sama, a wkład rośnie razem z liczbą błędów: przy serii ${bledow(EXTREME_ALT)} wkład to ${fmtInt(EXTREME_ALT)} × ${pr(alt.probs[EXTREME_INDEX])} = ${ev(contributions(alt)[EXTREME_INDEX])}, a podpora jedzie do ${ev(expected(alt))}. Dlatego przy rzadkich seriach błędów nie wystarczy patrzeć na typową sesję. W następnym kroku na chwilę bierzemy prostszą zmienną.`;
    },
    formulas: (s) => {
      const t = withExtreme(dataTable(s), s.extreme);
      const k = EXTREME_INDEX;
      return [
        {
          result: term('wkład serii', t.values[k] * t.probs[k], ev(t.values[k] * t.probs[k]), `c${k}`),
          expr: [term('błędy w serii', t.values[k], fmtInt(t.values[k])), '×', term('szansa serii', t.probs[k], pr(t.probs[k]), `w${k}`)],
        },
        { ...contribFormula(t), note: 'Wartość oczekiwana to suma wkładów — tyle, ile razem wnoszą słupki przed belką.' },
      ];
    },
    controls: ['extreme'],
    apply: (s, env) => ({ ...s, phase: 'dzwignia', extreme: extremeOf(env) }),
  },
  {
    id: 'tak-nie',
    title: 'Zmienna tak/nie',
    what: () =>
      `Na chwilę inna zmienna: „czy w sesji była awaria” — 0 znaczy nie, 1 znaczy tak. Szansa awarii to ${pr(CRASH_P)}, więc na belce stoją dwie masy: ${pr(CRASH_TABLE.probs[0])} przy 0 i ${pr(CRASH_TABLE.probs[1])} przy 1. Podpora staje w ${ev(expected(CRASH_TABLE))}.`,
    why: () =>
      `Dla zmiennej tak/nie wartość oczekiwana to po prostu szansa „tak”: składnik z zerem znika, zostaje 1 × szansa awarii. To łącznik z [[częstość|częstością]] z lekcji 2.1: średnia z zer i jedynek to odsetek jedynek. Taką zmienną nazywa się zero-jedynkową; jej rozkład opisze lekcja 3.1. W następnym kroku wracamy do liczby błędów i liczymy cały dzień.`,
    formulas: () => [expectedFormula(CRASH_TABLE, 'wartość oczekiwana', (v) => (v === 0 ? 'bez awarii' : 'awaria'))],
    apply: (s) => ({ ...s, phase: 'tak-nie', extreme: X3 }),
  },
  {
    id: 'dzien',
    title: 'Skalowanie na dzień',
    what: (s) => {
      const m = expected(dataTable(s));
      const days = s.days!;
      const avg = days.reduce((a, b) => a + b, 0) / days.length;
      return `Wracamy do liczby błędów. Jeden dzień to ${sesji(DAY_SESSIONS)}, więc oczekiwana liczba błędów dziennie to ${fmtInt(DAY_SESSIONS)} × ${ev(m)} = ${fmtInt(DAY_SESSIONS * m)}. Nad belką wykres ${fmtCount(days.length, 'dnia', 'dni', 'dni')} z symulacji: każda kropka to suma błędów z ${fmtCount(DAY_SESSIONS, 'sesji', 'sesji', 'sesji')} losowanych z tabeli szans. Wyszło od ${fmtInt(Math.min(...days))} do ${fmtInt(Math.max(...days))} błędów dziennie, średnio ${fmtInt(avg)}.`;
    },
    why: (s) => {
      const d = dayExpected(s);
      const days = s.days!;
      const above = days.filter((x) => x > d).length;
      const below = days.filter((x) => x < d).length;
      return `Wartości oczekiwane się sumują: oczekiwana suma z ${fmtCount(DAY_SESSIONS, 'sesji', 'sesji', 'sesji')} to ${fmtInt(DAY_SESSIONS)} razy wartość oczekiwana jednej sesji. Na tym opiera się planowanie pojemności logów i progów alarmowych. Kropki nie leżą na linii, tylko wokół niej — powyżej: ${fmtCount(above, 'dzień', 'dni', 'dni')}, poniżej: ${fmtCount(below, 'dzień', 'dni', 'dni')}. O tym, jak bardzo dni odbiegają od oczekiwania, mówi lekcja 2.10.`;
    },
    formulas: (s) => {
      const m = expected(dataTable(s));
      const days = s.days!;
      const sum = days.reduce((a, b) => a + b, 0);
      return [
        {
          result: term('oczekiwana liczba błędów dziennie', DAY_SESSIONS * m, fmtInt(DAY_SESSIONS * m), 'dzien'),
          expr: [term('sesje dziennie', DAY_SESSIONS, fmtInt(DAY_SESSIONS)), '×', term('wartość oczekiwana na sesję', m, ev(m), 'podpora')],
        },
        {
          result: term(`średnia z ${fmtCount(days.length, 'dnia', 'dni', 'dni')} symulacji`, sum / days.length, fmtInt(sum / days.length), 'dni'),
          expr: [term('suma błędów ze wszystkich dni', sum, fmtInt(sum), 'dni'), '/', term('liczba dni', days.length, fmtInt(days.length))],
          note: 'Średnia z wielu dni wypada blisko oczekiwania — to prawo wielkich liczb z lekcji 2.1.',
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'dzien', days: drawDays(env) }),
    animate: { duration: 5, frame: dayFrame, lead: `Symulujemy ${fmtCount(DAYS, 'dzień', 'dni', 'dni')} po ${fmtCount(DAY_SESSIONS, 'sesji', 'sesji', 'sesji')}.` },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const t = dataTable(s);
      const m = expected(t);
      const c = contributions(t);
      const k = EXTREME_INDEX;
      return `Odpowiedź: średnio ${evBledu(m)} na sesję i około ${fmtInt(DAY_SESSIONS * m)} błędów dziennie przy ${fmtCountCase(DAY_SESSIONS)}. Wkład serii to ${fmtInt(t.values[k])} × ${pr(t.probs[k])} = ${ev(c[k])}, czyli ${fmtPct(c[k] / m)} wartości oczekiwanej: ${fmtPct(t.probs[k])} sesji daje ${fmtPct(c[k] / m)} wszystkich błędów.`;
    },
    why: (s) => {
      const md = dataModes(s.queue);
      return `Wartość oczekiwana dobrze odpowiada na pytanie „ile błędów w sumie”. Do opisu przeciętnej sesji nie wystarcza: najczęstsza sesja ma ${fmtList(md.map((v) => bledow(v)), 'albo')}. Pełniejszy obraz daje para liczb: wartość oczekiwana i najczęstsza wartość albo mediana (lekcja 1.3).`;
    },
    formulas: (s) => {
      const t = dataTable(s);
      const m = expected(t);
      const k = EXTREME_INDEX;
      const ck = contributions(t)[k];
      return [
        {
          result: term('udział serii w błędach', ck / m, fmtPct(ck / m), `c${k}`),
          expr: [term('wkład serii', ck, ev(ck), `c${k}`), '/', term('wartość oczekiwana', m, ev(m), 'podpora')],
        },
        {
          result: term('błędy z serii dziennie', DAY_SESSIONS * ck, fmtInt(DAY_SESSIONS * ck), `c${k}`),
          expr: [term('sesje dziennie', DAY_SESSIONS, fmtInt(DAY_SESSIONS)), '×', term('wkład serii', ck, ev(ck), `c${k}`)],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

/** „5 000 sesjach” — miejscownik. */
const fmtCountCase = (n: number): string => fmtCountCaseEngine(n, 'sesji', 'sesjach');

// Kolejność kroków musi się zgadzać z listą STEP_ORDER (model.ts), z której liczone są numery kroków.
if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.9: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem (przegląd ziaren 1–60): dzienne sumy z kroku 7 leżą w typowym pasie (żaden dzień dalej niż 230
 * od oczekiwania, po każdej stronie linii 12–18 dni, średnia z 30 dni w odległości do 12 od oczekiwania),
 * a losowanie 1 000 sesji w piaskownicy kończy się średnią w odległości do 0,04 od wartości oczekiwanej
 * (tests/lessons/2.9.test.ts: „przebieg domyślny”). Liczebności stosów od ziarna nie zależą.
 */
export const DEFAULT_SEED_2_9 = 16;

const lesson: Lesson<State> = {
  id: '2.9',
  title: 'Ile błędów średnio na sesję?',
  part: 2,
  level: 'rdzeń',
  requires: ['1.1', '2.1'],
  defaultSeed: DEFAULT_SEED_2_9,
  question: () =>
    `Z logów wiadomo: **${fmtPct(TABLE.probs[0])}** sesji nie ma żadnego błędu, **${fmtPct(TABLE.probs[1])}** ma ${bledow(VALUES[1])}, **${fmtPct(TABLE.probs[2])}** ma ${bledow(VALUES[2])}, a **${fmtPct(TABLE.probs[3])}** ma serię ${bledow(VALUES[3])} (padł moduł sieci i każda strefa zgłasza błąd). Ile błędów przypada średnio na sesję i ilu błędów spodziewać się przy **${fmtCountCase(DAY_SESSIONS)}** dziennie?`,
  params: [
    {
      id: 'extreme',
      label: 'Seria przy awarii',
      help: 'Ile błędów ma sesja z serią. Szansa serii zostaje ta sama.',
      kind: 'slider',
      default: X3,
      min: EXTREME_SLIDER.min,
      max: EXTREME_SLIDER.max,
      step: EXTREME_SLIDER.step,
      format: (v) => bledow(v),
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów: klocki aktora o podanym id. */
export function actorItems(spec: SceneSpec, id: string): BlockItem[] {
  const a = spec.actors.find((x) => x.id === id);
  return a && a.kind === 'blocks' ? a.items : [];
}
