/**
 * LEKCJA 2.15 „Paradoksy” — cztery wyniki, które wyglądają na błąd w danych (specyfikacja docs/specs/2.15.md).
 *
 * Układ plików: model.ts (stałe i rachunki), scene.ts (panele sceny), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe losowania: identyfikatory 76 sesji (a), 30 000 rund minigry (b), chwile ankiety
 * i długości 2 000 sesji (c), flagi 10 000 sesji (d). Wszystko, co widać, jest z nich liczone.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step, TreeNode } from '../../engine/types';
import {
  A_CHECK,
  A_GUESS,
  A_N,
  A_NAIVE,
  BERK,
  BITS_16,
  BOXES,
  C_GUESS,
  DAILY_SESSIONS,
  GRID_SIDE,
  HALF_16,
  ID_N,
  LONG_MIN,
  ROUNDS,
  SEED_BITS,
  STEP_ORDER,
  TOY,
  mainStreams,
  TOY_BIASED,
  TOY_DUR,
  TOY_LONG_SHARE,
  TOY_MEAN,
  TOY_MOMENTS,
  TOY_SQUARES,
  TOY_TOTAL,
  WORLD_MOMENTS,
  WORLD_SESSIONS,
  clipTotal,
  collisionChance,
  collisionStats,
  cross,
  drawBerk,
  drawDurations,
  drawIds,
  drawMoments,
  drawRounds,
  freeTotal,
  ID_BITS,
  leftBoxOf,
  lengthBiasedMean,
  longShare,
  pickOf,
  prizeOf,
  roundCount,
  switches,
  noCollisionExact,
  orMask,
  pairsOf,
  plainMean,
  share,
  stayTheory,
  stepNo,
  sums,
  switchTheory,
  tallyMoments,
  tallyRounds,
  valuesOf,
  worldTruth,
  type BerkFlags,
  type Cross,
  type RoundTally,
  type Rounds,
  type StepId,
} from './model';
import {
  F_STEP,
  barsParts,
  chartParts,
  chwil,
  compose,
  frac,
  gridParts,
  minut,
  par,
  pctOr,
  rund,
  sesji,
  squareParts,
  toyParts,
  worldParts,
  type Parts,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** (a) identyfikatory pierwszych A_N sesji (12 bitów). */
  ids: Uint32Array;
  /** (b) rundy minigry. */
  rounds: Rounds;
  /** (b) krok 4: gra otwiera losowo (przełącznik). */
  random: boolean;
  /** (c) chwile ankiety na osi przykładu (0…200 min). */
  toyMoments: Float64Array;
  /** (c) długości 2 000 sesji ze świata i chwile ankiety na ich osi. */
  dur: Float64Array;
  worldMoments: Float64Array;
  /** (d) flagi 10 000 sesji. */
  berk: BerkFlags;
}

export const PREDICT_A = '2.15-p-kolizje';
export const PREDICT_B = '2.15-p-skrzynie';
export const PREDICT_C = '2.15-p-chwila';
export const PREDICT_D = '2.15-p-zgloszenia';

function setup(env: Env): State {
  const { rA, rB, rC, rW, rM, rD } = mainStreams(env);
  const dur = drawDurations(rW);
  return {
    phase: 'pytanie',
    ids: drawIds(A_N, ID_BITS, rA),
    rounds: drawRounds(ROUNDS, BOXES, rB),
    random: false,
    toyMoments: drawMoments(TOY_TOTAL, TOY_MOMENTS, rC),
    dur,
    worldMoments: drawMoments(sums(dur).total, WORLD_MOMENTS, rM),
    berk: drawBerk(rD),
  };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
const p3 = (x: number): string => fmtFixed(x, 3);

// ───────────────────────────── pamięć podręczna (klatki animacji) ─────────────────────────────

const statsCache = new WeakMap<Uint32Array, { hit: Uint8Array; pairsUpTo: Int32Array; firstAt: number | null; distinct: number }>();

/** Kolizje wśród identyfikatorów kroku 1: trafienia i liczba par kolidujących po każdej sesji. */
export function aStats(ids: Uint32Array): { hit: Uint8Array; pairsUpTo: Int32Array; firstAt: number | null; distinct: number } {
  const hit = statsCache.get(ids);
  if (hit) return hit;
  const s = collisionStats(ids);
  const pairsUpTo = new Int32Array(ids.length + 1);
  const seen = new Map<number, number>();
  for (let i = 0; i < ids.length; i++) {
    const c = seen.get(ids[i]) ?? 0;
    pairsUpTo[i + 1] = pairsUpTo[i] + c;
    seen.set(ids[i], c + 1);
  }
  const out = { hit: s.hit, pairsUpTo, firstAt: s.firstAt, distinct: seen.size };
  statsCache.set(ids, out);
  return out;
}

const roundCache = new WeakMap<Rounds, Int32Array[]>();

/** Tally rund „gra wie” po m pierwszych rundach — z sum narastających (liczone raz). */
function prefixTally(r: Rounds, m: number): RoundTally {
  let cum = roundCache.get(r);
  if (!cum) {
    const n = roundCount(r);
    const st = new Int32Array(n + 1);
    const stW = new Int32Array(n + 1);
    const sw = new Int32Array(n + 1);
    const swW = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) {
      const s = switches(r, i);
      const hit = pickOf(r, i) === prizeOf(r, i);
      const win = s ? !hit : hit;
      st[i + 1] = st[i] + (s ? 0 : 1);
      stW[i + 1] = stW[i] + (!s && win ? 1 : 0);
      sw[i + 1] = sw[i] + (s ? 1 : 0);
      swW[i + 1] = swW[i] + (s && win ? 1 : 0);
    }
    cum = [st, stW, sw, swW];
    roundCache.set(r, cum);
  }
  return { stay: cum[0][m], stayWin: cum[1][m], sw: cum[2][m], swWin: cum[3][m], invalid: 0, missed: 0, valid: m };
}

const tallyCache = new WeakMap<Rounds, Map<string, RoundTally>>();
export function tallyOf(r: Rounds, random: boolean): RoundTally {
  let m = tallyCache.get(r);
  if (!m) {
    m = new Map();
    tallyCache.set(r, m);
  }
  const key = String(random);
  const hit = m.get(key);
  if (hit) return hit;
  const t = tallyRounds(r, random);
  m.set(key, t);
  return t;
}

const crossCache = new WeakMap<BerkFlags, { all: Cross; reported: Cross; mask: Uint8Array }>();
export function berkOf(f: BerkFlags): { all: Cross; reported: Cross; mask: Uint8Array } {
  const hit = crossCache.get(f);
  if (hit) return hit;
  const mask = orMask(f);
  const out = { all: cross(f), reported: cross(f, mask), mask };
  crossCache.set(f, out);
  return out;
}

const worldCache = new WeakMap<Float64Array, { mean: number; biased: number; total: number; squares: number; long: { count: number; time: number }; caught: number }>();
export function worldOf(s: Pick<State, 'dur' | 'worldMoments'>): { mean: number; biased: number; total: number; squares: number; long: { count: number; time: number }; caught: number } {
  const hit = worldCache.get(s.dur);
  if (hit) return hit;
  const sm = sums(s.dur);
  const out = {
    mean: plainMean(s.dur),
    biased: lengthBiasedMean(s.dur),
    total: sm.total,
    squares: sm.squares,
    long: longShare(s.dur),
    caught: tallyMoments(s.dur, s.worldMoments).caughtMean,
  };
  worldCache.set(s.dur, out);
  return out;
}

export const toyTally = (s: Pick<State, 'toyMoments'>, upTo: number = TOY_MOMENTS): ReturnType<typeof tallyMoments> => tallyMoments(TOY_DUR, s.toyMoments, upTo);

export const TRUTH_C = worldTruth();

// ───────────────────────────── obraz ─────────────────────────────

const A_TITLE = `${fmtInt(GRID_SIDE)} × ${fmtInt(GRID_SIDE)} = ${fmtInt(ID_N)} wartości identyfikatora`;

function aCounter(shown: number, pairsColliding: number): string {
  return `sesji: ${fmtInt(shown)} · par: ${fmtInt(pairsOf(shown))} · kolizji: ${fmtInt(pairsColliding)}`;
}

function gridScene(s: State, shown: number, falling?: number): SceneSpec {
  const st = aStats(s.ids);
  return compose(
    F_STEP,
    gridParts(F_STEP, {
      ids: s.ids,
      hit: st.hit,
      shown,
      ...(falling !== undefined ? { falling } : {}),
      title: A_TITLE,
      counter: shown > 0 ? aCounter(shown, st.pairsUpTo[shown]) : null,
      legend: shown > 0 ? 'niebieski: pierwsza sesja na polu · pomarańczowy: kolizja' : 'jedno pole = jedna wartość identyfikatora',
      caption:
        shown > 0
          ? 'Każda sesja to klocek na polu swojego identyfikatora. Pomarańczowy klocek trafił w pole zajęte już przez wcześniejszą sesję.'
          : `Siatka ${fmtInt(GRID_SIDE)} × ${fmtInt(GRID_SIDE)}: każde pole to jedna z ${fmtInt(ID_N)} wartości krótkiego identyfikatora sesji.`,
    }),
  );
}

const CHART_A_MAX = 200;

function pairsScene(): SceneSpec {
  return compose(
    F_STEP,
    chartParts(F_STEP, {
      N: ID_N,
      domain: [1, CHART_A_MAX],
      log: false,
      n: A_N,
      show: 'any',
      title: `szansa co najmniej jednej kolizji przy ${fmtInt(ID_N)} wartościach`,
      caption: `Pomarańczowa krzywa: szansa, że wśród tylu sesji jakieś dwie mają ten sam identyfikator. Pionowa kreska: ${sesji(A_N)}; przerywana linia: 50%.`,
    }),
  );
}

const B_CAPACITY = (ROUNDS / 2) * 1.04;

function barsTitle(random: boolean, t: RoundTally): string {
  return random ? `gra otwiera losowo: ważnych rund ${fmtInt(t.valid)}, unieważnionych ${fmtInt(t.invalid)}` : `${rund(t.valid)} minigry ze skrzyniami w Arenie`;
}

function treeOf(s: State): OverlaySpec {
  const r = s.rounds;
  let hitN = 0;
  let missRevealed = 0;
  let missEmpty = 0;
  for (let i = 0; i < roundCount(r); i++) {
    if (pickOf(r, i) === prizeOf(r, i)) hitN++;
    else if (leftBoxOf(r, i) === prizeOf(r, i)) missEmpty++;
    else missRevealed++;
  }
  const miss = missRevealed + missEmpty;
  const k = r.k;
  const missChildren: TreeNode[] = s.random
    ? [
        { label: 'gra odkrywa nagrodę: runda unieważniona', value: rund(missRevealed), edge: `× ${frac(k - 2, k - 1)}`, color: 'neutral' },
        { label: 'gra odkrywa pustą: zmiana wygrywa', value: rund(missEmpty), edge: `× ${frac(1, k - 1)}`, color: 'orange', tag: 'zmienia-wygrana' },
      ]
    : [{ label: 'gra musi otworzyć jedyną pustą: zmiana wygrywa', value: rund(miss), edge: '× 1', color: 'orange', tag: 'zmienia-wygrana' }];
  return {
    kind: 'tree',
    id: 'drzewo',
    placement: 'bottom',
    title: s.random ? 'Gra otwiera losowo' : 'Gra wie, gdzie jest nagroda',
    root: {
      label: 'pierwszy wybór',
      value: rund(roundCount(r)),
      children: [
        {
          label: 'trafny',
          value: rund(hitN),
          edge: `× ${frac(1, k)}`,
          color: 'blue',
          children: [{ label: s.random ? 'gra otwiera pustą: zmiana przegrywa' : 'gra otwiera dowolną pustą: zmiana przegrywa', value: rund(hitN), edge: '× 1', color: 'blue' }],
        },
        { label: 'chybiony', value: rund(miss), edge: `× ${frac(k - 1, k)}`, color: 'orange', children: missChildren },
      ],
    },
  };
}

function barsScene(s: State, t: RoundTally, opts: { region: { top: number; bottom: number }; overlays?: OverlaySpec[]; random: boolean; caption: string }): SceneSpec {
  return compose(
    F_STEP,
    barsParts(
      F_STEP,
      { t, k: s.rounds.k, random: opts.random, region: opts.region, capacity: B_CAPACITY, title: barsTitle(opts.random, t), caption: opts.caption, ...(opts.overlays ? { overlays: opts.overlays } : {}) },
      { stay: stayTheory(s.rounds.k, opts.random), sw: switchTheory(s.rounds.k, opts.random) },
    ),
  );
}

const REGION_FULL = { top: F_STEP.h / 2, bottom: -F_STEP.h / 2 };
const REGION_UPPER = { top: F_STEP.h / 2, bottom: -F_STEP.h / 2 + 0.47 * F_STEP.h };
const REGION_TOY = { top: F_STEP.h / 2, bottom: 0.6 };
const REGION_WORLD = { top: 0.2, bottom: -F_STEP.h / 2 };

const TOY_TITLE = `${sesji(TOY_DUR.length)} jedna za drugą: ${fmtInt(TOY.shortCount)} po ${fmtInt(TOY.short)} min i jedna ${fmtInt(TOY.long)} min (oś: minuty)`;
const WORLD_TITLE = `${sesji(WORLD_SESSIONS)} ze świata jedna za drugą, ${chwil(WORLD_MOMENTS)} ankiety`;

function worldReadouts(s: State): [string, string] {
  const w = worldOf(s);
  return [`średnia z logów: ${minut(w.mean)}`, `średnia z ankiety: ${minut(w.biased)}`];
}

function chwilaScene(s: State, toyShown: number, falling: number | undefined, worldOpacity: number): SceneSpec {
  const toy = toyParts({ moments: s.toyMoments, shown: toyShown, ...(falling !== undefined ? { falling } : {}), region: REGION_TOY, title: TOY_TITLE });
  // przed pojawieniem się świata (animacja) jego klocków nie ma wcale — klatka zostaje lekka
  const world =
    worldOpacity > 0
      ? worldParts({ d: s.dur, moments: s.worldMoments, shown: s.worldMoments.length, region: REGION_WORLD, title: WORLD_TITLE, readouts: worldReadouts(s), opacity: worldOpacity })
      : { blocks: [], dots: [], labels: [] };
  const parts: Parts = {
    blocks: [...(toy.blocks ?? []), ...(world.blocks ?? [])],
    dots: [...(toy.dots ?? []), ...(world.dots ?? [])],
    labels: [...toy.labels, ...world.labels],
    ...(toy.axisX ? { axisX: toy.axisX } : {}),
    caption: `Na górze przykład z ${fmtCountCase(TOY_DUR.length, 'sesją', 'sesjami')}, na dole ${sesji(s.dur.length)} ze świata. Kropki to losowe chwile ankiety; sesja trafiona przez chwilę robi się pomarańczowa.`,
  };
  return compose(F_STEP, parts);
}

function squareScene(s: State, fade: number): SceneSpec {
  const b = berkOf(s.berk);
  const filtered = fade > 0;
  return compose(
    F_STEP,
    squareParts(F_STEP, {
      flags: s.berk,
      visible: filtered ? b.mask : null,
      fade,
      title: filtered ? `tylko zgłoszone: ${sesji(crossTotal(b.reported))} z przycięciem lub awarią` : `wszystkie sesje: ${fmtInt(BERK.sessions)}`,
      side: filtered ? b.reported : b.all,
      table: true,
      tableTitle: filtered ? 'Zgłoszone sesje' : 'Wszystkie sesje',
      caption: filtered
        ? 'Sesje bez przycięcia i bez awarii są wygaszone. Z prawej pasa bez przycięcia zostały same sesje z lampką.'
        : 'Pomarańczowy pas: sesje z przycięciem. Lampka: awaria — w obu pasach w tym samym górnym pasku rzędów.',
    }),
  );
}

const crossTotal = (c: Cross): number => clipTotal(c) + freeTotal(c);

function summaryScene(s: State): SceneSpec {
  const st = aStats(s.ids);
  const t = tallyOf(s.rounds, false);
  const w = worldOf(s);
  const b = berkOf(s.berk).reported;
  const spec = gridScene(s, 0);
  return {
    ...spec,
    actors: spec.actors.map((a) => (a.kind === 'labels' ? { ...a, items: [] } : a)),
    overlays: [
      {
        kind: 'table',
        id: 'zestawienie',
        title: 'Cztery „błędy” i co naprawdę liczyliśmy',
        placement: 'full',
        columns: ['wynik', 'pułapka intuicji', 'pytanie kontrolne'],
        rows: [
          { header: '(a) kolizje', cells: [{ text: `${fmtInt(A_N)} sesji: ${par(pairsOf(A_N))}, w tym losowaniu kolizji: ${fmtInt(st.pairsUpTo[A_N])}` }, { text: 'liczyłem sesje zamiast par' }, { text: 'ile jest par?', strong: true }] },
          { header: '(b) skrzynie', cells: [{ text: `zmiana wygrywa w ${pctOr(share(t.swWin, t.sw))} rund` }, { text: 'pominąłem, kto i jak wybrał pokazaną informację' }, { text: 'jak powstała informacja?', strong: true }] },
          { header: '(c) ankieta', cells: [{ text: `logi ${minut(w.mean)}, ankieta ${minut(w.biased)}` }, { text: 'losowa chwila waży sesje długością' }, { text: 'jak przypadek trafił do danych?', strong: true }] },
          { header: '(d) zgłoszenia', cells: [{ text: `awaria: ${pctOr(share(b.clipCrash, clipTotal(b)))} z przycięciem, ${pctOr(share(b.freeCrash, freeTotal(b)))} bez` }, { text: 'filtr „lub” tworzy zależność' }, { text: 'jak przypadek trafił do danych?', strong: true }] },
        ],
      },
    ],
    caption: 'Cztery wyniki z pytania lekcji: żaden nie jest błędem w danych.',
  };
}

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return gridScene(s, 0);
    case 'kolizje-typ':
      return gridScene(s, A_N);
    case 'pary':
      return pairsScene();
    case 'skrzynie-typ':
      return barsScene(s, tallyOf(s.rounds, false), {
        region: REGION_FULL,
        random: false,
        caption: 'Każda kolumna to jedna grupa graczy. Dół pomarańczowy: wygrane, góra niebieska: przegrane. Przerywana kreska: wynik z rachunku.',
      });
    case 'gra-wie':
      return barsScene(s, tallyOf(s.rounds, s.random), {
        region: REGION_UPPER,
        random: s.random,
        overlays: [treeOf(s)],
        caption: s.random
          ? 'Gra otwiera losowo: rundy, w których odkryła nagrodę, nie liczą się. W ważnych rundach obie kolumny wygrywają mniej więcej po połowie.'
          : 'Drzewo pod kolumnami: pierwszy wybór, potem to, co musi zrobić gra, która wie, gdzie jest nagroda.',
      });
    case 'chwila':
      return chwilaScene(s, TOY_MOMENTS, undefined, 1);
    case 'zgloszenia':
      return squareScene(s, 1);
    case 'odpowiedz':
      return summaryScene(s);
  }
}

// ───────────────────────────── animacje ─────────────────────────────

function dropFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const x = t * A_N;
  const shown = Math.min(A_N, Math.max(1, Math.ceil(x)));
  return gridScene(next, shown, Math.min(1, 1 - (shown - x)));
}

function roundsFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const m = Math.max(1, Math.round(ease(t) * ROUNDS));
  return barsScene(next, prefixTally(next.rounds, m), { region: REGION_FULL, random: false, caption: 'Rundy przybywają: każda dokłada wygraną albo przegraną do kolumny swojej grupy.' });
}

const TOY_END = 0.72;

function momentsFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const p = Math.min(1, t / TOY_END);
  const x = p * TOY_MOMENTS;
  const shown = Math.min(TOY_MOMENTS, Math.max(1, Math.ceil(x)));
  const worldOp = t <= TOY_END ? 0 : ease((t - TOY_END) / (1 - TOY_END));
  return chwilaScene(next, shown, Math.min(1, 1 - (shown - x)), worldOp);
}

// ───────────────────────────── wzory ─────────────────────────────

const nTerm = (n: number, label = 'liczba sesji') => ({ label, value: n, text: fmtInt(n), tag: 'sesje' });

/** Szansa braku kolizji przy A_N sesjach, zaokrąglona tak, jak ją pokazujemy. */
const NO_A = Number(noCollisionExact(A_N, ID_N).toFixed(3));
const SEED_N = valuesOf(SEED_BITS);
const SEED_PAIRS = pairsOf(DAILY_SESSIONS);
const SEED_EXPECTED = Number((SEED_PAIRS / SEED_N).toFixed(2));
const SEED_AT_LEAST = -Math.expm1(-SEED_EXPECTED);

function pairsFormulas(): LiveFormula[] {
  const pairs = pairsOf(A_N);
  return [
    {
      result: { label: 'liczba par', value: pairs, text: fmtInt(pairs), tag: 'sesje' },
      expr: [nTerm(A_N), '×', '(', nTerm(A_N), '−', '1', ')', '/', '2'],
      note: 'Każda sesja tworzy parę z każdą inną; dzielimy przez 2, bo para (A, B) to ta sama para co (B, A).',
    },
    {
      result: { label: 'oczekiwana liczba kolizji', value: pairs / ID_N, text: fmtFixed(pairs / ID_N, 2), tag: 'jakakolwiek' },
      expr: [{ label: 'liczba par', value: pairs, text: fmtInt(pairs) }, '/', { label: 'liczba wartości', value: ID_N, text: fmtInt(ID_N) }],
      note: `Każda para trafia w to samo pole z szansą 1 / ${fmtInt(ID_N)}. Średnio niecała jedna kolizja, a i tak co druga taka siatka ma co najmniej jedną.`,
    },
    {
      result: { label: 'szansa co najmniej jednej kolizji', value: 1 - NO_A, text: p3(1 - NO_A), tag: 'jakakolwiek' },
      expr: ['1', '−', { label: 'szansa braku kolizji', value: NO_A, text: p3(NO_A) }],
      note: `Szansa braku kolizji = (1 − 0/${fmtInt(ID_N)}) × (1 − 1/${fmtInt(ID_N)}) × … × (1 − ${fmtInt(A_N - 1)}/${fmtInt(ID_N)}) = ${p3(NO_A)}: każda następna sesja musi ominąć wszystkie pola zajęte przed nią.`,
    },
    {
      result: { label: `kolizje dziennie przy ${fmtInt(SEED_BITS)}-bitowym ziarnie`, value: SEED_EXPECTED, text: fmtFixed(SEED_EXPECTED, 2) },
      expr: [{ label: 'pary sesji z jednego dnia', value: SEED_PAIRS, text: fmtInt(SEED_PAIRS) }, '/', { label: 'liczba wartości ziarna', value: SEED_N, text: fmtInt(SEED_N) }],
      note: `Pary: ${fmtInt(DAILY_SESSIONS)} × ${fmtInt(DAILY_SESSIONS - 1)} / 2 = ${fmtInt(SEED_PAIRS)}. Szansa co najmniej jednej kolizji w ciągu dnia: 1 − e do potęgi (−${fmtFixed(SEED_EXPECTED, 2)}) = ${fmtFixed(SEED_AT_LEAST, 2)}, gdzie e ≈ ${fmtFixed(Math.E, 3)}. To przybliżenie działa, gdy wartości jest dużo więcej niż sesji.`,
    },
  ];
}

function winFormulas(t: RoundTally): LiveFormula[] {
  const sw = share(t.swWin, t.sw);
  const st = share(t.stayWin, t.stay);
  return [
    {
      result: { label: 'wygrane zmieniających', value: sw, text: pctOr(sw), tag: 'zmienia-wygrana' },
      expr: [{ label: 'wygrane rundy zmieniających', value: t.swWin, text: fmtInt(t.swWin), tag: 'zmienia-wygrana' }, '/', { label: 'rundy zmieniających', value: t.sw, text: fmtInt(t.sw), tag: 'zmienia' }],
    },
    {
      result: { label: 'wygrane zostających', value: st, text: pctOr(st), tag: 'zostaje-wygrana' },
      expr: [{ label: 'wygrane rundy zostających', value: t.stayWin, text: fmtInt(t.stayWin), tag: 'zostaje-wygrana' }, '/', { label: 'rundy zostających', value: t.stay, text: fmtInt(t.stay), tag: 'zostaje' }],
    },
  ];
}

const THIRD = Number((1 / BOXES).toFixed(3));
const TWO_THIRDS = Number(((BOXES - 1) / BOXES).toFixed(3));

function knowsFormulas(s: State): LiveFormula[] {
  const k = s.rounds.k;
  const t = tallyOf(s.rounds, s.random);
  const data = winFormulas(t)[0];
  if (!s.random) {
    return [
      {
        result: { label: 'szansa wygranej przy zmianie', value: (k - 1) / k, text: p3((k - 1) / k), tag: 'zmienia-wygrana' },
        expr: [
          '(',
          { label: 'skrzynie', value: k, text: fmtInt(k) },
          '−',
          '1',
          ')',
          '/',
          { label: 'skrzynie', value: k, text: fmtInt(k) },
        ],
        note: `To szansa chybionego pierwszego wyboru: ${frac(k - 1, k)}. Przy chybionym wyborze gra musi zostawić zamkniętą skrzynię z nagrodą.`,
      },
      { ...data, note: 'To samo policzone na rundach z symulacji.' },
    ];
  }
  const missHalf = TWO_THIRDS * 0.5;
  const v = missHalf / (THIRD + missHalf);
  return [
    {
      result: { label: 'szansa wygranej przy zmianie w ważnych rundach', value: v, text: p3(v), tag: 'zmienia-wygrana' },
      expr: [
        '(',
        { label: 'szansa chybionego wyboru', value: TWO_THIRDS, text: p3(TWO_THIRDS) },
        '×',
        { label: 'szansa, że gra odkryje pustą', value: 0.5, text: fmtFixed(0.5, 1) },
        ')',
        '/',
        '(',
        { label: 'szansa trafnego wyboru', value: THIRD, text: p3(THIRD) },
        '+',
        { label: 'szansa chybionego wyboru', value: TWO_THIRDS, text: p3(TWO_THIRDS) },
        '×',
        { label: 'szansa, że gra odkryje pustą', value: 0.5, text: fmtFixed(0.5, 1) },
        ')',
      ],
      note: 'W mianowniku wszystkie ważne rundy: trafny wybór (gra zawsze odkryje pustą) i chybiony, w którym gra przypadkiem odkryła pustą. Obie gałęzie są równe, więc wychodzi pół na pół.',
    },
    { ...data, note: `Na rundach z symulacji (ważne rundy; unieważnionych: ${fmtInt(t.invalid)}).` },
  ];
}

function toyFormulas(s: State): LiveFormula[] {
  const short = TOY.short * TOY.short * TOY.shortCount;
  const long = TOY.long * TOY.long;
  const tt = toyTally(s);
  const inLong = tt.perSession[TOY.longAt];
  const w = worldOf(s);
  const tot = Math.round(w.total);
  const sq = Math.round(w.squares);
  return [
    {
      result: { label: 'średnia z logów', value: TOY_MEAN, text: `${fmtInt(TOY_MEAN)} min`, tag: 'sesje' },
      expr: [{ label: 'suma długości', value: TOY_TOTAL, text: fmtInt(TOY_TOTAL) }, '/', { label: 'liczba sesji', value: TOY_DUR.length, text: fmtInt(TOY_DUR.length) }],
    },
    {
      result: { label: 'średnia z losowej chwili', value: TOY_BIASED, text: `${fmtInt(TOY_BIASED)} min`, tag: 'dluga' },
      expr: [
        '(',
        { label: `krótkie: ${fmtInt(TOY.shortCount)} × ${fmtInt(TOY.short)} × ${fmtInt(TOY.short)}`, value: short, text: fmtInt(short), tag: 'krotkie' },
        '+',
        { label: `długa: ${fmtInt(TOY.long)} × ${fmtInt(TOY.long)}`, value: long, text: fmtInt(long), tag: 'dluga' },
        ')',
        '/',
        { label: 'suma długości', value: TOY_TOTAL, text: fmtInt(TOY_TOTAL) },
      ],
      note: `W liczniku suma długość × długość wszystkich sesji (${fmtInt(TOY_SQUARES)}): każda sesja liczy się tyle razy, ile czasu zajmuje.`,
    },
    {
      result: { label: 'chwile w długiej sesji', value: inLong / TOY_MOMENTS, text: fmtPct(inLong / TOY_MOMENTS), tag: 'dluga' },
      expr: [{ label: 'chwile, które trafiły w długą sesję', value: inLong, text: fmtInt(inLong), tag: 'dluga' }, '/', { label: 'wszystkie chwile', value: TOY_MOMENTS, text: fmtInt(TOY_MOMENTS), tag: 'chwile' }],
      note: `Rachunek: ${fmtInt(TOY.long)} / ${fmtInt(TOY_TOTAL)} = ${fmtFixed(TOY_LONG_SHARE, 2)} — tyle osi czasu zajmuje długa sesja. Średnia długość sesji złapanych przez te ${chwil(TOY_MOMENTS)}: ${minut(tt.caughtMean)}.`,
    },
    {
      result: { label: 'średnia z ankiety w świecie', value: sq / tot, text: minut(sq / tot), tag: 'trafione' },
      expr: [{ label: 'suma kwadratów długości', value: sq, text: fmtInt(sq) }, '/', { label: 'suma długości', value: tot, text: fmtInt(tot), tag: 'sesje' }],
      note: `Średnia z logów: ${fmtInt(tot)} / ${fmtInt(s.dur.length)} = ${minut(tot / s.dur.length)}. Średnia długość sesji złapanych przez ${chwil(s.worldMoments.length)} ankiety: ${minut(w.caught)} — przy tak małej liczbie chwil z wyraźnym rozrzutem losowania.`,
    },
  ];
}

function berkFormulas(s: State): LiveFormula[] {
  const b = berkOf(s.berk);
  const all = b.all;
  const rep = b.reported;
  const clips = clipTotal(all);
  const crashes = all.clipCrash + all.freeCrash;
  const both = all.clipCrash;
  const union = clips + crashes - both;
  const zc = share(rep.clipCrash, clipTotal(rep));
  const zb = share(rep.freeCrash, freeTotal(rep));
  const wb = share(all.freeCrash, freeTotal(all));
  return [
    {
      result: { label: 'zgłoszone sesje', value: union, text: fmtInt(union), tag: 'zgloszone' },
      expr: [
        { label: 'z przycięciem', value: clips, text: fmtInt(clips), tag: 'przyciecie' },
        '+',
        { label: 'z awarią', value: crashes, text: fmtInt(crashes), tag: 'awaria' },
        '−',
        { label: 'z obiema', value: both, text: fmtInt(both), tag: 'awaria-z' },
      ],
      note: 'Reguła dodawania z lekcji 2.3: sesje z obiema wadami policzyliśmy dwa razy, więc odejmujemy je raz.',
    },
    {
      result: { label: 'awaria wśród zgłoszonych z przycięciem', value: zc, text: pctOr(zc), tag: 'awaria-z' },
      expr: [{ label: 'zgłoszone z przycięciem i awarią', value: rep.clipCrash, text: fmtInt(rep.clipCrash), tag: 'awaria-z' }, '/', { label: 'zgłoszone z przycięciem', value: clipTotal(rep), text: fmtInt(clipTotal(rep)), tag: 'przyciecie' }],
    },
    {
      result: { label: 'awaria wśród zgłoszonych bez przycięcia', value: zb, text: pctOr(zb), tag: 'awaria-bez' },
      expr: [{ label: 'zgłoszone bez przycięcia, z awarią', value: rep.freeCrash, text: fmtInt(rep.freeCrash), tag: 'awaria-bez' }, '/', { label: 'zgłoszone bez przycięcia', value: freeTotal(rep), text: fmtInt(freeTotal(rep)), tag: 'bez-przyciecia' }],
      note: `W całej Stacji, bez filtra: ${fmtInt(all.freeCrash)} / ${fmtInt(freeTotal(all))} = ${pctOr(wb)} — tyle samo co z przycięciem.`,
    },
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

const ratioVerdict = (g: number, truth: number): 'trafione' | 'blisko' | 'daleko' => {
  if (!(g > 0)) return 'daleko';
  const r = Math.max(g / truth, truth / g);
  return r <= A_GUESS.hit ? 'trafione' : r <= A_GUESS.near ? 'blisko' : 'daleko';
};

function firstCollisionText(s: State): string {
  const st = aStats(s.ids);
  if (st.firstAt === null) {
    return `Tym razem żadne dwie z ${fmtInt(A_N)} sesji nie trafiły w to samo pole. Przy ${fmtInt(A_N)} sesjach zdarza się to prawie co drugi raz (szansa ${p3(NO_A)}).`;
  }
  return `W tym losowaniu pierwsza sesja trafiła w zajęte pole jako sesja numer ${fmtInt(st.firstAt)}, a na siatce zostało jeszcze ${fmtCount(ID_N - st.distinct, 'wolne pole', 'wolne pola', 'wolnych pól')}.`;
}

/** Podpowiedź 2 predykcji kroku 1: liczby sesji, dla których podajemy liczbę par. */
const HINT_N = [10, 100] as const;

const predictA: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_A,
  title: 'ile sesji do pierwszej kolizji',
  prompt: `Identyfikator sesji ma ${fmtInt(ID_N)} wartości, każda sesja dostaje losową. **Ile sesji trzeba, żeby szansa, że jakieś dwie dostały ten sam identyfikator, przekroczyła 50%?** Nie licz — wpisz to, co podpowiada intuicja.`,
  input: { type: 'number', min: 2, max: ID_N, step: 1, unit: 'sesji', format: (v) => sesji(v) },
  hints: [
    'Pytanie nie dotyczy jednej konkretnej sesji, tylko dowolnych dwóch. Ile jest różnych dwójek wśród kilkudziesięciu sesji?',
    `Przy ${fmtCountCase(HINT_N[0], 'sesji', 'sesjach')} dwójek jest ${fmtInt(pairsOf(HINT_N[0]))}, przy ${fmtInt(HINT_N[1])} — już ${fmtInt(pairsOf(HINT_N[1]))}. Każda dwójka może trafić w to samo pole.`,
    `Przybliżenie: dwie sesje na jednym polu stają się prawdopodobne, gdy liczba par zbliża się do liczby wartości. Szukamy n, przy którym n × (n − 1) / 2 jest rzędu kilku tysięcy — to kilkadziesiąt sesji, nie tysiące. Dokładnie policzy to krok ${krok('pary')}.`,
  ],
  explanation: 'Dwie sesje na jednym polu to zawsze para sesji, a par przybywa znacznie szybciej niż sesji. Dlatego wystarcza kilkadziesiąt sesji.',
  reveal(answer, state) {
    const s = state as State;
    const g = Math.round(Number(answer));
    const verdict = ratioVerdict(g, A_N);
    const head =
      verdict === 'trafione'
        ? 'Dobra intuicja: rząd wielkości się zgadza.'
        : Math.abs(g - A_NAIVE) <= A_NAIVE * 0.1
          ? `${fmtInt(A_NAIVE)} to połowa wartości — tak wychodzi, gdy liczymy pojedyncze sesje. Dwie sesje na jednym polu to jednak para sesji, a par jest dużo więcej niż sesji.`
          : g > A_N
            ? `Typ jest ${krotnie(g / A_N)} za duży. Dwie sesje na jednym polu pojawiają się wcześniej, bo liczą się pary sesji.`
            : `Typ jest ${krotnie(A_N / g)} za mały: przy tak małej liczbie sesji par jest jeszcze za mało.`;
    return {
      truthText: `${sesji(A_N)} (szansa ${p3(collisionChance(A_N, ID_N))})`,
      verdict,
      comment: `${head} ${firstCollisionText(s)}`,
    };
  },
  samples: { correct: A_N, wrong: A_NAIVE },
};

const B_OPTIONS = [
  { id: 'trzecia', text: frac(1, BOXES) },
  { id: 'polowa', text: frac(1, 2) },
  { id: 'dwie-trzecie', text: frac(BOXES - 1, BOXES) },
];

const predictB: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_B,
  title: 'szansa wygranej przy zmianie',
  prompt: `Nagroda leży w jednej z ${fmtInt(BOXES)} skrzyń. Gracz wybiera skrzynię, a gra — która wie, gdzie jest nagroda — otwiera jedną z dwóch pozostałych, zawsze pustą, i proponuje zmianę. **Jaka jest szansa wygranej, jeśli gracz zmieni wybór?**`,
  input: { type: 'choice', options: B_OPTIONS },
  hints: [
    'Zanim gra cokolwiek otworzyła, jaka była szansa, że pierwszy wybór jest chybiony?',
    'Gdy pierwszy wybór jest chybiony, z dwóch pozostałych skrzyń jedna ma nagrodę, druga jest pusta. Którą otworzy gra, która wie?',
    'Zmiana wygrywa dokładnie wtedy, gdy pierwszy wybór był chybiony. Policz szansę chybionego wyboru przy trzech skrzyniach.',
  ],
  explanation: 'Gra, która wie, przy chybionym wyborze zostawia zamkniętą skrzynię z nagrodą. Zmiana wygrywa więc zawsze wtedy, gdy pierwszy wybór był chybiony.',
  reveal(answer, state) {
    const s = state as State;
    const t = tallyOf(s.rounds, false);
    const sw = share(t.swWin, t.sw);
    const ok = answer === 'dwie-trzecie';
    const comment = ok
      ? `Tak: w symulacji zmieniający wygrali ${pctOr(sw)} rund, zostający ${pctOr(share(t.stayWin, t.stay))}.`
      : answer === 'polowa'
        ? `Odpowiedź „${frac(1, 2)}” bierze się z myśli „zostały dwie skrzynie”. Ale skrzynie nie są równoprawne: gra wybierała, którą otworzyć. W symulacji zmieniający wygrali ${pctOr(sw)} rund.`
        : `${frac(1, BOXES)} to szansa wygranej przy zostaniu, nie przy zmianie. W symulacji zmieniający wygrali ${pctOr(sw)} rund.`;
    return { truthText: `${frac(BOXES - 1, BOXES)} (w symulacji ${pctOr(sw)})`, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'dwie-trzecie', wrong: 'polowa' },
};

const predictC: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_C,
  title: 'średnia z ankiety w losowej chwili',
  prompt: `${sesji(TOY_DUR.length)} jedna po drugiej: ${fmtInt(TOY.shortCount)} po ${fmtInt(TOY.short)} min i jedna ${fmtInt(TOY.long)} min. Średnia z logów: ${fmtInt(TOY_MEAN)} min. Ankieta wyświetla się w losowej chwili, a do jej wyniku zapisujemy pełną długość sesji, w której się wyświetliła (od wejścia do wyjścia). **Jaką średnią długość sesji da ankieta?**`,
  input: { type: 'number', min: 0, max: TOY.long * 2, step: 1, unit: 'min', format: (v) => `${fmtInt(v)} min` },
  hints: [
    'Losowa chwila to punkt na osi czasu. Jaką część osi zajmuje długa sesja?',
    `Długa sesja zajmuje ${fmtInt(TOY.long)} z ${fmtInt(TOY_TOTAL)} minut, czyli ponad połowę osi. Tak często ankieta trafi na gracza w długiej sesji.`,
    `Policz średnią ważoną: szansa długiej × jej długość + szansa krótkiej × jej długość = ${fmtFixed(TOY_LONG_SHARE, 2)} × ${fmtInt(TOY.long)} + ${fmtFixed(1 - TOY_LONG_SHARE, 2)} × ${fmtInt(TOY.short)} = ${fmtFixed(TOY_LONG_SHARE * TOY.long, 1)} + ${fmtFixed((1 - TOY_LONG_SHARE) * TOY.short, 1)} = ${fmtInt(TOY_BIASED)} min.`,
  ],
  explanation: 'Losowa chwila wybiera sesję z szansą proporcjonalną do jej długości, więc ankieta częściej pyta graczy z długich sesji.',
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const miss = Math.abs(g - TOY_BIASED);
    const verdict = miss <= C_GUESS.hit ? 'trafione' : miss <= C_GUESS.near ? 'blisko' : 'daleko';
    const tt = toyTally(s);
    const head =
      verdict === 'trafione'
        ? 'Trafione: ankieta waży sesje długością.'
        : Math.abs(g - TOY_MEAN) <= C_GUESS.hit
          ? `${fmtInt(TOY_MEAN)} min to średnia z logów — każda sesja liczona raz. Ankieta liczy sesję tyle razy, ile czasu zajmuje.`
          : g < TOY_BIASED
            ? 'Za mało: długa sesja łapie więcej niż połowę chwil.'
            : 'Za dużo: krótkie sesje też łapią część chwil.';
    return {
      truthText: `${fmtInt(TOY_BIASED)} min`,
      verdict,
      comment: `${head} W tym losowaniu ${fmtInt(tt.perSession[TOY.longAt])} z ${chwil(TOY_MOMENTS)} trafiło w długą sesję, a średnia długość złapanych sesji wyszła ${minut(tt.caughtMean)}.`,
    };
  },
  samples: { correct: TOY_BIASED, wrong: TOY_MEAN },
};

const predictD: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_D,
  title: 'gdzie awaria jest częstsza wśród zgłoszonych',
  prompt: `W całej Stacji przycięcia i awarie są niezależne: awaria zdarza się w ${fmtPct(BERK.crash)} sesji z przycięciem i w ${fmtPct(BERK.crash)} bez. Zgłoszenie trafia do zespołu jakości, gdy sesja miała przycięcie lub awarię. **Wśród zgłoszonych sesji — u których awaria jest częstsza?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'z', text: 'u sesji z przycięciem' },
      { id: 'bez', text: 'u sesji bez przycięcia' },
      { id: 'tak-samo', text: 'tak samo w obu grupach' },
    ],
  },
  hints: [
    'Zastanów się, dlaczego sesja bez przycięcia w ogóle znalazła się w zgłoszeniach.',
    'Sesja z przycięciem trafia do zgłoszeń zawsze, z awarią czy bez. Sesja bez przycięcia — tylko z jednego powodu.',
    'Wśród zgłoszonych bez przycięcia każda musiała mieć awarię. Wśród zgłoszonych z przycięciem awarię ma tyle, ile w całej Stacji.',
  ],
  explanation: 'Filtr „przycięcie lub awaria” wpuszcza sesję bez przycięcia tylko wtedy, gdy miała awarię. Wśród zgłoszonych powstaje zależność, której w całej Stacji nie ma.',
  reveal(answer, state) {
    const s = state as State;
    const r = berkOf(s.berk).reported;
    const zc = pctOr(share(r.clipCrash, clipTotal(r)));
    const zb = pctOr(share(r.freeCrash, freeTotal(r)));
    const ok = answer === 'bez';
    const comment = ok
      ? `Tak: ${zb} wśród zgłoszonych bez przycięcia, ${zc} z przycięciem.`
      : answer === 'tak-samo'
        ? `„Tak samo” jest prawdą w całej Stacji, ale nie wśród zgłoszonych: filtr wybiera sesje według tych samych dwóch cech. Wyszło ${zc} z przycięciem i ${zb} bez.`
        : `Odwrotnie: z przycięciem awarię ma ${zc} zgłoszonych, bez przycięcia — ${zb}.`;
    return { truthText: `bez przycięcia: ${zb}, z przycięciem: ${zc}`, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'bez', wrong: 'tak-samo' },
};

// ───────────────────────────── kroki ─────────────────────────────

const checkList = (): string => A_CHECK.map((n) => `${fmtInt(n)} — ${p3(collisionChance(n, ID_N))}`).join('; ');

const steps: Array<Step<State>> = [
  {
    id: 'kolizje-typ',
    title: 'Kolizje: zgadnij',
    predict: predictA,
    what: (s) => {
      const st = aStats(s.ids);
      const collided = st.pairsUpTo[A_N];
      const tail =
        st.firstAt === null
          ? `Tym razem żadna sesja nie trafiła w zajęte pole.`
          : `Pierwsza [[kolizja]] (collision) — sesja na polu zajętym już przez wcześniejszą sesję — padła przy sesji numer ${fmtInt(st.firstAt)}. Razem par z tym samym identyfikatorem: ${fmtInt(collided)}.`;
      return `Na siatkę spadło ${sesji(A_N)}. Każda dostała losowy identyfikator z ${fmtInt(ID_N)} wartości, czyli losowe pole siatki. ${tail}`;
    },
    why: (s) => {
      const st = aStats(s.ids);
      const base =
        st.firstAt === null
          ? `Dwie sesje z tym samym identyfikatorem to [[kolizja]] (collision). Tym razem jej nie było, ale przy ${fmtInt(A_N)} sesjach to prawie pół na pół: szansa braku kolizji to ${p3(NO_A)}.`
          : `Wolnych pól zostało ${fmtInt(ID_N - st.distinct)} z ${fmtInt(ID_N)}, a kolizja i tak padła.`;
      return `Zderzamy intuicję z obrazem, zanim cokolwiek policzymy. Intuicja podpowiada „połowa wartości, czyli ok. ${fmtInt(A_NAIVE)} sesji”. ${base} Następny krok pokaże, że liczy się nie liczba sesji, tylko liczba par sesji.`;
    },
    apply: (s) => ({ ...s, phase: 'kolizje-typ' }),
    animate: { duration: 5, frame: dropFrame, lead: `Na siatkę spadają kolejne sesje. Patrz, kiedy pierwszy klocek trafi w zajęte pole.` },
  },
  {
    id: 'pary',
    title: 'Dlaczego: liczą się pary',
    what: () =>
      `Liczymy pary. Każda sesja może zderzyć się z każdą inną, więc przy ${fmtInt(A_N)} sesjach par jest ${fmtInt(A_N)} × ${fmtInt(A_N - 1)} / 2 = ${fmtInt(pairsOf(A_N))} (liczenie par z lekcji 2.8). Każda para trafia w to samo pole z szansą 1 / ${fmtInt(ID_N)}. Wykres pokazuje szansę co najmniej jednej kolizji w zależności od liczby sesji; kreska stoi przy ${fmtInt(A_N)}.`,
    why: () =>
      `Par przybywa jak kwadrat liczby sesji: dwa razy więcej sesji to mniej więcej cztery razy więcej par. Dlatego kolizja przychodzi tak wcześnie. To [[paradoks urodzin]] (birthday paradox). Dokładny rachunek idzie przez brak kolizji: każda następna sesja musi ominąć wszystkie zajęte pola, więc mnożymy szanse kolejnych ominięć ([[reguła łańcuchowa]], lekcja 2.4) i odejmujemy wynik od 1 ([[co najmniej raz]], lekcja 2.6). Liczba sesji i szansa kolizji: ${checkList()}. Przy ${fmtInt(BITS_16)} bitach (${fmtInt(valuesOf(BITS_16))} wartości) 50% wypada przy ${fmtCountCase(HALF_16, 'sesji', 'sesjach')}.\n\nOdpowiedź na (a): przy ${fmtInt(SEED_BITS)}-bitowym ziarnie i ${fmtInt(DAILY_SESSIONS)} sesjach dziennie spodziewamy się ${fmtFixed(SEED_EXPECTED, 2)} kolizji na dzień, a co najmniej jedna zdarza się w ${fmtPct(SEED_AT_LEAST)} dni. Generator działa poprawnie, ziarno jest za krótkie. Teraz drugi wynik z listy: skrzynie w Arenie.`,
    formulas: () => pairsFormulas(),
    apply: (s) => ({ ...s, phase: 'pary' }),
  },
  {
    id: 'skrzynie-typ',
    title: 'Skrzynie: zgadnij',
    predict: predictB,
    what: (s) => {
      const t = tallyOf(s.rounds, false);
      return `Rozgrywamy ${rund(ROUNDS)} minigry ze skrzyniami w Arenie. Nagroda leży w jednej z ${fmtInt(BOXES)} skrzyń, gracz wybiera, a gra otwiera jedną z pozostałych — zawsze pustą — i proponuje zmianę. Połowa graczy (losowo) zostaje przy swoim wyborze, połowa zmienia. Zmieniający wygrali ${fmtInt(t.swWin)} z ${fmtCountCase(t.sw, 'rundy', 'rund')} (${pctOr(share(t.swWin, t.sw))}), zostający ${fmtInt(t.stayWin)} z ${fmtInt(t.stay)} (${pctOr(share(t.stayWin, t.stay))}).`;
    },
    why: () =>
      `To [[zagadka Monty'ego Halla]] (Monty Hall problem) przebrana za minigrę. Symulacja daje to samo co dane z pytania (b): zmiana wygrywa w ok. ${frac(BOXES - 1, BOXES)} rund, zostanie — w ok. ${frac(1, BOXES)} (przerywane kreski na kolumnach to rachunek). Gra działa poprawnie. Zawodzi myśl „zostały dwie skrzynie, więc pół na pół”. Następny krok pokazuje, skąd ${frac(BOXES - 1, BOXES)}.`,
    formulas: (s) => winFormulas(tallyOf(s.rounds, false)),
    apply: (s) => {
      const next: State = { ...s, phase: 'skrzynie-typ' };
      prefixTally(next.rounds, 0); // sumy narastające dla klatek animacji liczone od razu (pamięć podręczna)
      return next;
    },
    animate: { duration: 4, frame: roundsFrame, lead: `Rozgrywamy ${rund(ROUNDS)}. Patrz, jak rosną kolumny obu grup.` },
  },
  {
    id: 'gra-wie',
    title: 'Dlaczego: gra wie',
    what: (s) => {
      const t = tallyOf(s.rounds, s.random);
      if (s.random) {
        return `Gra otwiera teraz skrzynię losowo, nie patrząc, gdzie jest nagroda. W ${fmtCountCase(t.invalid, 'rundzie', 'rundach')} odkryła nagrodę — te rundy unieważniamy i znikają z kolumn. W pozostałych ${fmtInt(t.valid)} zmieniający wygrali ${pctOr(share(t.swWin, t.sw))}, zostający ${pctOr(share(t.stayWin, t.stay))}. Drzewo pod kolumnami pokazuje nowy mechanizm.`;
      }
      return `Rozpisujemy rundę na [[drzewo prawdopodobieństwa]] (lekcja 2.4). Pierwszy wybór jest trafny w ${frac(1, BOXES)} rund — wtedy gra otwiera dowolną pustą skrzynię, a zmiana przegrywa. W ${frac(BOXES - 1, BOXES)} rund wybór jest chybiony — wtedy gra **musi** otworzyć jedyną pustą skrzynię spośród pozostałych, więc zamknięta zostaje skrzynia z nagrodą i zmiana wygrywa. Przełącznik pod kartą każe grze otwierać losowo.`;
    },
    why: (s) =>
      s.random
        ? `Gra losowa nie przekazuje żadnej wiedzy: pusta skrzynia otwarta przypadkiem nie wskazuje, gdzie jest nagroda. W ważnych rundach obie gałęzie drzewa są równe, więc zmiana wygrywa w połowie rund. Ta sama obserwacja („gra otworzyła pustą skrzynię”) znaczy co innego zależnie od mechanizmu, który ją wytworzył. Następny wynik z listy, (c), też zależy od tego, jak powstały dane.`
        : `Szansa wygranej przy zmianie to po prostu szansa chybionego pierwszego wyboru: ${frac(BOXES - 1, BOXES)}. Pusta skrzynia otwarta przez grę, która wie, niesie informację, bo przy chybionym wyborze gra nie miała wyboru. Przełącz na „gra otwiera losowo” i porównaj: ta sama obserwacja („otwarta pusta skrzynia”) da inny wynik, bo powstała inaczej. Liczy się mechanizm, który wytworzył informację. Następny wynik z listy, (c), też zależy od tego, jak powstały dane.`,
    formulas: (s) => knowsFormulas(s),
    controls: ['losowo'],
    apply: (s, env) => ({ ...s, phase: 'gra-wie', random: env.params.losowo === true }),
  },
  {
    id: 'chwila',
    title: 'Losowa chwila: zgadnij',
    predict: predictC,
    what: (s) => {
      const tt = toyTally(s);
      const inLong = tt.perSession[TOY.longAt];
      return `Przykład na ${fmtCountCase(TOY_DUR.length, 'sesji', 'sesjach')} ułożonych jedna za drugą na osi czasu. Losujemy ${chwil(TOY_MOMENTS)}: każda chwila to moment, w którym ankieta trafia na gracza; zapisujemy pełną długość jego sesji. W długą sesję ${verbFor(inLong, 'trafiła', 'trafiły', 'trafiło')} ${fmtInt(inLong)} (${fmtPct(inLong / TOY_MOMENTS)}), w krótkie — ${fmtInt(TOY_MOMENTS - inLong)}. Pod spodem ten sam pomiar na ${fmtCountCase(s.dur.length, 'sesji', 'sesjach')} ze świata.`;
    },
    why: (s) => {
      const w = worldOf(s);
      return `Losowa chwila wybiera sesję z szansą proporcjonalną do jej długości: długa sesja zajmuje ${fmtInt(TOY.long)} / ${fmtInt(TOY_TOTAL)} = ${fmtFixed(TOY_LONG_SHARE, 2)} osi czasu, więc łapie ok. ${fmtPct(TOY_LONG_SHARE)} chwil. To [[paradoks inspekcji]] (inspection paradox). Średnia z ankiety jest średnią ważoną długością: suma kwadratów długości / suma długości.\n\nW świecie: logi ${minut(w.mean)}, ankieta ${minut(w.biased)}, czyli ${krotnie(w.biased / w.mean)} więcej (rachunek bez losowania: ${minut(TRUTH_C.mean)} i ${minut(TRUTH_C.biased)}). Sesje dłuższe niż ${fmtInt(LONG_MIN)} min to ${fmtPct(w.long.count)} sesji, ale ${fmtPct(w.long.time)} czasu gry. Odpowiedź na (c): obie liczby są poprawne. Logi mówią o typowej sesji, ankieta — o sesji gracza złapanego w losowej chwili.`;
    },
    formulas: (s) => toyFormulas(s),
    apply: (s) => {
      const next: State = { ...s, phase: 'chwila' };
      // pamięć podręczna obrazu świata (czysta funkcja) liczona od razu — klatki animacji tylko przenikają
      for (let k = 1; k <= 10; k++) chwilaScene(next, TOY_MOMENTS, undefined, k / 10);
      return next;
    },
    animate: { duration: 6, frame: momentsFrame, lead: `Na oś czasu spadają losowe chwile ankiety. Patrz, ile z nich trafia w długą sesję.` },
  },
  {
    id: 'zgloszenia',
    title: 'Zgłoszenia: zgadnij',
    predict: predictD,
    what: (s) => {
      const b = berkOf(s.berk);
      const none = b.all.freeOk;
      return `Kwadrat to ${fmtInt(BERK.sessions)} sesji. Pomarańczowy pas z lewej to ${fmtInt(clipTotal(b.all))} sesji z przycięciem, lampka (awaria) świeci w ${fmtPct(BERK.crash)} klocków w obu pasach — w całej Stacji przycięcia i awarie są niezależne ([[niezależność]], lekcja 2.4). Włączamy filtr zgłoszeń: zostają sesje z przycięciem lub awarią, a ${fmtInt(none)} sesji bez wad gaśnie.`;
    },
    why: (s) => {
      const r = berkOf(s.berk).reported;
      return `Wśród zgłoszonych awarię ma ${pctOr(share(r.clipCrash, clipTotal(r)))} sesji z przycięciem i ${pctOr(share(r.freeCrash, freeTotal(r)))} bez przycięcia. Sesja bez przycięcia trafiła do zgłoszeń tylko dlatego, że miała awarię. Filtr „jedno albo drugie” tworzy ujemną zależność, której w całości nie ma. To [[paradoks Berksona]] (Berkson's paradox), szczególny przypadek [[obciążenie doboru|obciążenia doboru]] (lekcja 2.4).\n\nOdpowiedź na (d): przycięcia nie chronią przed awarią. Zostało zebrać cztery odpowiedzi w jedną regułę.`;
    },
    formulas: (s) => berkFormulas(s),
    apply: (s) => ({ ...s, phase: 'zgloszenia' }),
  },
  {
    id: 'odpowiedz',
    title: 'Co sprawdzać, zanim uznasz dane za błędne',
    what: () =>
      'Zestawiamy cztery panele w jednej tabeli. (a) Liczyłem pojedyncze sesje zamiast par. (b) Pominąłem, kto i jak wybrał pokazaną informację. (c) i (d) Dane powstały przez wybór: losowa chwila waży sesje długością, a filtr „lub” tworzy zależność. Żaden z czterech wyników nie jest błędem w danych.',
    why: () =>
      'Jedna procedura na każdy „dziwny” wynik: najpierw zapytaj, **ile jest par** i **jak przypadek trafił do danych**. Dopiero gdy obie odpowiedzi nie tłumaczą wyniku, szukaj błędu w generatorze albo w potoku danych. Szczegóły obciążeń doboru rozwija lekcja 5.12, filtr „lub” jako zderzak — lekcja 11.5.',
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.15: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (kryteria: tests/lessons/2.15.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_2_15 = 12;

const lesson: Lesson<State> = {
  id: '2.15',
  title: 'Błąd w danych czy błąd w intuicji?',
  part: 2,
  level: 'pogłębienie',
  requires: ['2.4'],
  defaultSeed: DEFAULT_SEED_2_15,
  question: (s) => {
    const t = tallyOf(s.rounds, false);
    const w = worldOf(s);
    const r = berkOf(s.berk).reported;
    return `W jednym tygodniu telemetrii pojawiły się cztery wyniki, które wyglądają na błąd.\n\n(a) Przy ${fmtInt(DAILY_SESSIONS)} sesjach dziennie z losowym ${fmtInt(SEED_BITS)}-bitowym ziarnem (${fmtInt(SEED_N)} wartości) dwie sesje dostały to samo ziarno — „generator jest zepsuty?”\n\n(b) W minigrze ze skrzyniami w Arenie gracze, którzy zmieniają wybór, wygrywają w ${pctOr(share(t.swWin, t.sw))} rund, a nie w połowie.\n\n(c) Ankieta wyświetlana w losowej chwili gry podaje średnią długość sesji ok. ${fmtInt(w.biased)} min, a logi — ok. ${fmtInt(w.mean)} min.\n\n(d) Wśród sesji zgłoszonych do zespołu jakości awaria zdarza się w ${pctOr(share(r.clipCrash, clipTotal(r)))} sesji z przycięciem i w ${pctOr(share(r.freeCrash, freeTotal(r)))} sesji bez przycięcia — „przycięcia chronią przed awarią?”\n\n**Błąd w danych czy błąd w intuicji?**`;
  },
  params: [{ id: 'losowo', label: 'Gra otwiera skrzynię losowo', help: 'Wyłączone: gra wie, gdzie jest nagroda, i otwiera pustą. Włączone: otwiera losową; rundy z odkrytą nagrodą są unieważniane.', kind: 'toggle', default: false }],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
