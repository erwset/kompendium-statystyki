/**
 * LEKCJA 1.10 „Czy więcej obiektów w kadrze znaczy wolniejszą klatkę?” — wykres punktowy, kowariancja
 * z prostokątów, korelacja = średni iloczyn wyników z, „góra gęstości” w 3D, czwórka Anscombe’a.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe przebiegu i czyste obliczenia (pola, kowariancja, korelacja, dane z generatora),
 *   scene.ts   — wykres na podłodze, prostokąty, waga, słupki „góry”, przenikanie obrazów,
 *   lesson.ts  — stan, dziewięć kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + surowe losowanie: 200 sesji z generatora przy prawdziwej sile 0,7 (pytanie, krok 9) oraz
 * chmura dla siły z suwaka w kroku 7. Kroki 1–6 liczą wszystko ze stałych pięciu sesji (SMALL).
 */
import { ease, lerp, lerpCamera, phase as phaseOf } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, FormulaTerm, LabelItem, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ANSCOMBE,
  BIG_N,
  BIG_STRENGTH,
  BIG_X_DOMAIN,
  BIG_Y_DOMAIN,
  BINS,
  DEFAULT_SEED_1_10,
  SMALL,
  SMALL_UNITS,
  SMALL_X,
  SMALL_Y,
  STEP_ORDER,
  STREAM_BIG,
  STRENGTH_SLIDER,
  UNIT,
  drawPair,
  grid2d,
  inHundreds,
  pairStats,
  shownR,
  truePearson,
  withoutFarthest,
  withoutOutlierY,
  type Pair,
  type PairStats,
  type StepId,
} from './model';
import {
  CAM_3D,
  CAM_TOP,
  MAIN,
  SCALE_BASE_Z,
  SCALE_K,
  SCALE_X,
  X_TITLE,
  Y_TITLE,
  axesActors,
  axisTitleLabels,
  ballsActor,
  barItems,
  barsActor,
  cachedView,
  corrFormula,
  crossfade,
  f2,
  floorActor,
  meanLines,
  num,
  pileActor,
  pileItems,
  plotOf,
  pointItems,
  rectActors,
  sesji,
  setek,
  sideLabel,
  type Plot,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** 200 sesji przy prawdziwej sile BIG_STRENGTH (obiekty w sztukach, czas klatki w ms). */
  big: Pair;
  /** Krok 7: siła z suwaka i chmura dla niej (te same ukryte losowania). Poza krokiem 7 — null. */
  slider: { strength: number; pair: Pair } | null;
}

export const PREDICT_UNITS = '1.10-p-jednostki';

function setup(env: Env): State {
  return { phase: 'pytanie', big: drawPair(env.rng(STREAM_BIG), { n: BIG_N, strength: BIG_STRENGTH, shape: 'linear' }), slider: null };
}

function sliderStrength(env: Env): number {
  const v = env.params.sila;
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : BIG_STRENGTH;
}

// ───────────────────────────── liczby kroków ─────────────────────────────

const N = SMALL_X.length;
const SUM_X = SMALL_X.reduce((a, v) => a + v, 0);
const SUM_Y = SMALL_Y.reduce((a, v) => a + v, 0);
const POS = SMALL.areas.filter((a) => a > 0);
const NEG = SMALL.areas.filter((a) => a < 0);
const ZERO = SMALL.areas.map((a, i) => (a === 0 ? i + 1 : 0)).filter((k) => k > 0);
/** „(9 + (−1) + 0 + 0 + 9)” — suma pól na ekranie. */
const sumText = (xs: readonly number[], fmt: (v: number) => string = (v) => num(v)): string =>
  xs.map((v, k) => (k > 0 && v < 0 ? `(${fmt(v)})` : fmt(v))).join(' + ');

/** Statystyki 200 sesji w setkach (pamięć podręczna na tablicę). */
const statsCache = new WeakMap<Float64Array, PairStats>();
function bigStats(p: Pair): PairStats {
  let s = statsCache.get(p.x);
  if (!s) {
    s = pairStats(inHundreds(p.x), p.y);
    statsCache.set(p.x, s);
  }
  return s;
}

// ───────────────────────────── obraz: pięć sesji ─────────────────────────────

type SmallStage = 'sesje' | 'srodek' | 'prostokaty' | 'kowariancja' | 'jednostki' | 'korelacja';

const RAW_PLOT = plotOf([0, 10], [13, 23]);
const UNITS_PLOT = plotOf([0, 10 * UNIT], [13, 23], 'obiekty w kadrze (sztuki)');
/** Wyniki z: ta sama podziałka sceny co dane surowe, środek w tym samym miejscu. */
const Z_PLOT = plotOf([-5, 5], [-5, 5], 'wynik z: obiekty', 'wynik z: czas');

interface SmallLook {
  plot: Plot;
  xs: readonly number[];
  ys: readonly number[];
  mx: number;
  my: number;
  areas: readonly number[];
  /** Mnożnik wysokości wagi (jednostki sceny na jednostkę pola). */
  k: number;
  fmtArea: (a: number) => string;
}

const LOOK: Record<'raw' | 'units' | 'z', SmallLook> = {
  raw: { plot: RAW_PLOT, xs: SMALL_X, ys: SMALL_Y, mx: SMALL.mx, my: SMALL.my, areas: SMALL.areas, k: SCALE_K, fmtArea: (a) => num(a) },
  units: {
    plot: UNITS_PLOT,
    xs: SMALL_X.map((v) => v * UNIT),
    ys: SMALL_Y,
    mx: SMALL_UNITS.mx,
    my: SMALL_UNITS.my,
    areas: SMALL_UNITS.areas,
    k: SCALE_K / UNIT,
    fmtArea: (a) => fmtInt(a),
  },
  z: { plot: Z_PLOT, xs: SMALL.zx, ys: SMALL.zy, mx: 0, my: 0, areas: SMALL.zprod, k: SCALE_K, fmtArea: (a) => num(a) },
};

const lookOf = (stage: SmallStage): SmallLook => (stage === 'jednostki' ? LOOK.units : stage === 'korelacja' ? LOOK.z : LOOK.raw);
const stageRank: Record<SmallStage, number> = { sesje: 0, srodek: 1, prostokaty: 2, kowariancja: 3, jednostki: 4, korelacja: 5 };

const cell = (text: string, tag?: string, strong = false) => ({ text, ...(tag ? { tag } : {}), ...(strong ? { strong } : {}) });

function smallTable(stage: SmallStage): OverlaySpec {
  const rows = SMALL_X.map((_, i) => {
    const tag = `pole-${i}`;
    const cells =
      stage === 'sesje' || stage === 'srodek'
        ? [cell(num(SMALL_X[i]), tag), cell(num(SMALL_Y[i]), tag)]
        : stage === 'jednostki'
          ? [cell(fmtInt(SMALL_X[i] * UNIT), tag), cell(fmtInt(SMALL_UNITS.dx[i]), tag), cell(fmtInt(SMALL_UNITS.areas[i]), tag)]
          : stage === 'korelacja'
            ? [cell(num(SMALL.zx[i]), tag), cell(num(SMALL.zy[i]), tag), cell(num(SMALL.zprod[i]), tag)]
            : [cell(num(SMALL.dx[i]), tag), cell(num(SMALL.dy[i]), tag), cell(num(SMALL.areas[i]), tag)];
    return { header: `sesja ${i + 1}`, cells };
  });
  const columns =
    stage === 'sesje' || stage === 'srodek'
      ? ['', 'obiekty (setki)', 'czas klatki (ms)']
      : stage === 'jednostki'
        ? ['', 'obiekty', 'x − średnia', 'pole']
        : stage === 'korelacja'
          ? ['', 'wynik z x', 'wynik z y', 'iloczyn']
          : ['', 'x − średnia', 'y − średnia', 'pole'];
  if (stageRank[stage] >= stageRank.kowariancja) {
    const total = stage === 'jednostki' ? fmtInt(SMALL_UNITS.sumAreas) : stage === 'korelacja' ? num(SMALL.sumZ) : num(SMALL.sumAreas);
    rows.push({ header: 'suma', cells: [cell(''), cell(''), cell(total, undefined, true)] });
  }
  return { kind: 'table', id: 'sesje', placement: 'corner', columns, rows };
}

interface SmallOpts {
  /** Krok 3: jaka część każdego prostokąta jest już rozpięta. */
  grow?: (i: number) => number;
}

function smallScene(stage: SmallStage, o: SmallOpts = {}): SceneSpec {
  const L = lookOf(stage);
  const p = L.plot;
  const rank = stageRank[stage];
  const actors: ActorSpec[] = [floorActor(p), ...axesActors(p)];
  const balls = pointItems(p, L.xs, L.ys, 's', {
    tags: (i) => ['sesje', `pole-${i}`],
    info: (i) => `sesja ${i + 1}: ${setek(SMALL_X[i])} obiektów, ${num(SMALL_Y[i])} ms`,
  });
  actors.push(ballsActor(balls));
  const labels: LabelItem[] = [];
  if (rank >= stageRank.srodek) {
    actors.push(meanLines(p, L.mx, L.my));
    labels.push(
      { key: 'sr-x', pos: [MAIN.cx, 0.05, MAIN.cz - MAIN.h / 2 - 0.25], text: `średnia: ${stage === 'jednostki' ? fmtInt(L.mx) : num(L.mx)}`, anchor: 'bottom', color: 'accent', tags: ['srodek'] },
      { key: 'sr-y', pos: [MAIN.cx + MAIN.w / 2 + 0.3, 0.05, MAIN.cz], text: `średnia: ${num(L.my)}`, anchor: 'left', color: 'accent', tags: ['srodek'] },
    );
  }
  if (rank >= stageRank.prostokaty) {
    const rects = rectActors(p, L.xs, L.ys, L.mx, L.my, { grow: o.grow, opacity: rank >= stageRank.kowariancja ? 0.25 : 0.35 });
    actors.push(...rects);
    L.xs.forEach((x, i) => {
      const g = o.grow ? Math.min(1, Math.max(0, o.grow(i))) : 1;
      labels.push(sideLabel(p, `a-${i}`, x, L.ys[i], L.mx, L.my, L.fmtArea(L.areas[i]), { tags: [`pole-${i}`], opacity: g >= 1 ? 1 : g * 0.9 }));
    });
    // waga: przed krokiem 4 kawałki leżą niewidoczne na prostokątach (start animacji)
    actors.push(pileActor(pileItems(L.areas, L.k, rank >= stageRank.kowariancja ? undefined : rects)));
    if (rank >= stageRank.kowariancja) {
      const pos = L.areas.filter((a) => a > 0).reduce((a, v) => a + v, 0);
      const neg = L.areas.filter((a) => a < 0).reduce((a, v) => a + v, 0);
      labels.push(
        { key: 'w-plus', pos: [SCALE_X.pos, 0.05, SCALE_BASE_Z + 0.3], text: `dodatnie: ${L.fmtArea(pos)}`, anchor: 'top', color: 'blue', tags: ['dodatnie'] },
        { key: 'w-minus', pos: [SCALE_X.neg, 0.05, SCALE_BASE_Z + 0.3], text: `ujemne: ${L.fmtArea(neg)}`, anchor: 'top', color: 'orange', tags: ['ujemne'] },
      );
    }
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM_TOP, actors, overlays: [smallTable(stage)], caption: SMALL_CAPTION[stage] };
}

const SMALL_CAPTION: Record<SmallStage, string> = {
  sesje: 'Każda kulka to jedna sesja: w prawo obiekty w kadrze, w górę czas klatki. Tabela w rogu: te same liczby.',
  srodek: 'Przerywane linie to średnie obu kolumn. Przecinają się w środku chmury.',
  prostokaty: 'Prostokąt od środka chmury do każdej sesji: niebieski — pole dodatnie, pomarańczowy — ujemne.',
  kowariancja: 'Z prawej waga: kolumna pól dodatnich (niebieska) i ujemnych (pomarańczowa).',
  jednostki: `Ten sam wykres, tylko oś x podpisana w sztukach obiektów. Pola w tabeli są ${krotnie(UNIT)} większe.`,
  korelacja: 'Obie osie w wynikach z: punkty zbliżyły się do środka, prostokąty skurczyły.',
};

// ───────────────────────────── obraz: 200 sesji ─────────────────────────────

const BIG_PLOT = plotOf(BIG_X_DOMAIN, BIG_Y_DOMAIN);

interface BigOpts {
  camera: SceneSpec['camera'];
  /** Słupki: 0 — brak (płaskie, niewidoczne), 1 — pełna wysokość. */
  grow: number;
  /** Podpis z korelacją. */
  showR: boolean;
  caption: string;
}

function bigScene(pair: Pair, o: BigOpts): SceneSpec {
  const st = bigStats(pair);
  const xs = inHundreds(pair.x);
  const p = BIG_PLOT;
  const three = o.grow > 0;
  const actors: ActorSpec[] = [
    floorActor(p),
    ...axesActors(p, { bare: three }),
    ballsActor(pointItems(p, xs, pair.y, 'b', { tags: () => ['sesje'], info: (i) => `${fmtInt(pair.x[i])} obiektów, ${fmtFixed(pair.y[i], 1)} ms` })),
    meanLines(p, st.mx, st.my),
    barsActor(barItems(p, grid2d(xs, pair.y, p.xd, p.yd, BINS), xs.length, o.grow)),
  ];
  const labels: LabelItem[] = three ? axisTitleLabels(p) : [];
  if (o.showR) labels.push({ key: 'r', pos: [MAIN.cx, 0.05, MAIN.cz - MAIN.h / 2 - 0.25], text: `korelacja z danych: ${f2(shownR(st))}`, anchor: 'bottom', style: 'value', tags: ['korelacja'] });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: o.camera, actors, caption: o.caption };
}

// ───────────────────────────── obraz: czwórka Anscombe’a ─────────────────────────────

const ANS_FRAMES = [
  { cx: -5.2, cz: -3.4 },
  { cx: 5.6, cz: -3.4 },
  { cx: -5.2, cz: 5.6 },
  { cx: 5.6, cz: 5.6 },
].map((f) => ({ ...f, w: 8.4, h: 5.6 }));

function anscombeScene(): SceneSpec {
  const actors: ActorSpec[] = [];
  const balls: BlockItem[] = [];
  const labels: LabelItem[] = [];
  ANSCOMBE.forEach((set, k) => {
    const p = plotOf([2, 20], [12, 24], X_TITLE, Y_TITLE, ANS_FRAMES[k]);
    actors.push(floorActor(p, `plansza-${k}`), ...axesActors(p, { idPrefix: `os${k}`, bare: true, xCount: 4, yCount: 3 }));
    balls.push(...pointItems(p, set.x, set.y, `a${k}-`, { size: 0.32, tags: () => [`zbior-${k}`] }));
    labels.push({ key: `t-${k}`, pos: [p.cx, 0.05, p.cz - p.h / 2 - 0.25], text: `${set.name} · korelacja ${f2(set.r)}`, anchor: 'bottom', style: 'title', tags: [`zbior-${k}`] });
  });
  actors.push(ballsActor(balls), { kind: 'labels', id: 'podpisy', items: labels });
  return {
    camera: CAM_TOP,
    actors,
    caption: `Cztery zbiory po ${sesji(ANSCOMBE[0].x.length)}. W każdym wykresie w prawo obiekty w kadrze (setki), w górę czas klatki (ms).`,
  };
}

// ───────────────────────────── obraz dla dowolnego stanu ─────────────────────────────

function viewRaw(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return bigScene(s.big, { camera: CAM_TOP, grow: 0, showR: false, caption: `Wykres grafika: ${sesji(s.big.x.length)} z Areny, każda kulka to jedna sesja.` });
    case 'sesje':
    case 'srodek':
    case 'prostokaty':
    case 'kowariancja':
    case 'jednostki':
    case 'korelacja':
      return smallScene(s.phase);
    case 'gora': {
      const pair = s.slider?.pair ?? s.big;
      return bigScene(pair, { camera: CAM_3D, grow: 1, showR: true, caption: 'Słupki: ile sesji leży w każdej kratce. Obracaj scenę myszą; suwak zmienia siłę zależności w generatorze.' });
    }
    case 'anscombe':
      return anscombeScene();
    case 'odpowiedz':
      return bigScene(s.big, { camera: CAM_TOP, grow: 0, showR: true, caption: `Chmura: ${sesji(s.big.x.length)} z góry. Przerywane linie: średnie obu kolumn.` });
  }
}

const view = cachedView((s: State, _env: Env) => viewRaw(s));

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: chmura grafika gaśnie, pięć kulek spada na płaszczyznę jedna po drugiej. */
function dropFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const base = crossfade(view(prev, env), view(next, env), phaseOf(t, 0, 0.35));
  const actors = base.actors.map((a) => {
    if (a.kind !== 'blocks' || a.id !== 'kulki') return a;
    return {
      ...a,
      items: a.items.map((it) => {
        const m = /^s(\d+)$/.exec(String(it.key));
        if (!m) return it;
        const i = Number(m[1]);
        const q = phaseOf(t, 0.25 + i * 0.1, 0.5 + i * 0.1);
        const fin = view(next, env).actors.find((x) => x.kind === 'blocks' && x.id === 'kulki') as { items: BlockItem[] };
        const target = fin.items.find((x) => x.key === it.key)!;
        return { ...target, pos: [target.pos[0], lerp(6, target.pos[1], q), target.pos[2]] as [number, number, number], opacity: q > 0 ? 1 : 0 };
      }),
    };
  });
  return { ...base, actors };
}

/** Krok 3: prostokąty rozpinają się kolejno od środka chmury do sesji. */
function growFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const spec = smallScene('prostokaty', { grow: (i) => phaseOf(t, 0.05 + i * 0.16, 0.3 + i * 0.16) });
  return t < 0.5 ? { ...spec, overlays: view(prev, env).overlays } : spec;
}

/** Kroki 4 i 6: płynne przejście (kawałki wagi, punkty i prostokąty jadą po prostej). */
function slideFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  return crossfade(view(prev, env), view(next, env), ease(t));
}

/** Krok 7: pięć sesji ustępuje chmurze 200, potem wyrastają słupki, a kamera wjeżdża w perspektywę. */
const SPLIT = 0.35;
function mountainFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const pair = next.slider?.pair ?? next.big;
  if (t < SPLIT) {
    const flat = bigScene(pair, { camera: CAM_TOP, grow: 0, showR: false, caption: `Na płaszczyznę wchodzi ${sesji(pair.x.length)}.` });
    return crossfade(view(prev, env), flat, ease(t / SPLIT));
  }
  const q = ease((t - SPLIT) / (1 - SPLIT));
  const spec = bigScene(pair, { camera: lerpCamera(CAM_TOP, CAM_3D, q), grow: q, showR: true, caption: 'Nad płaszczyzną wyrastają słupki: ile sesji w każdej kratce.' });
  return {
    ...spec,
    actors: spec.actors.map((a) => (a.kind === 'labels' ? { ...a, items: a.items.map((l) => ({ ...l, opacity: q })) } : a)),
  };
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const t = (label: string, value: number, tag?: string): FormulaTerm => term(label, value, num(value), tag);
const nTerm = (n: number): FormulaTerm => term('liczba sesji', n, fmtInt(n), 'sesje');

/** „( a + b + … ) / liczba”. */
function meanExpr(values: readonly number[], label: (i: number) => string, fmt: (v: number) => string = (v) => num(v)) {
  const expr: Array<string | FormulaTerm> = ['('];
  values.forEach((v, i) => {
    if (i > 0) expr.push('+');
    expr.push(term(label(i), v, fmt(v), `pole-${i}`));
  });
  expr.push(')', '/', nTerm(values.length));
  return expr;
}

function areaFormula(i: number): LiveFormula {
  return {
    result: t(`pole sesji ${i + 1}`, SMALL.areas[i], `pole-${i}`),
    expr: ['(', t(`obiekty, sesja ${i + 1}`, SMALL_X[i]), '−', t('średnia obiektów', SMALL.mx, 'srodek'), ')', '×', '(', t(`czas klatki, sesja ${i + 1}`, SMALL_Y[i]), '−', t('średnia czasu klatki', SMALL.my, 'srodek'), ')'],
  };
}

const covFormula: LiveFormula = {
  result: t('kowariancja (setki × ms)', SMALL.cov, 'sesje'),
  expr: meanExpr(SMALL.areas, (i) => `pole sesji ${i + 1}`),
};

function sdFormula(which: 'x' | 'y'): LiveFormula {
  const ss = which === 'x' ? SMALL.ssx : SMALL.ssy;
  const sd = which === 'x' ? SMALL.sx : SMALL.sy;
  return {
    result: t(which === 'x' ? 'odchylenie standardowe obiektów' : 'odchylenie standardowe czasu klatki', sd),
    expr: ['pierwiastek z (', t(`suma kwadratów odchyleń ${which === 'x' ? 'obiektów' : 'czasu klatki'}`, ss), '/', nTerm(N), ')'],
  };
}

const zFormula: LiveFormula = {
  result: t('korelacja', SMALL.r, 'sesje'),
  expr: meanExpr(SMALL.zprod, (i) => `iloczyn wyników z, sesja ${i + 1}`),
  note: 'Średni iloczyn wyników z: to samo co kowariancja, tylko policzona na wynikach z.',
};

const ratioFormula: LiveFormula = {
  result: t('korelacja (drugą drogą)', SMALL.r),
  expr: [t('kowariancja', SMALL.cov), '/', '(', t('odchylenie standardowe obiektów', SMALL.sx), '×', t('odchylenie standardowe czasu klatki', SMALL.sy), ')'],
};

// ───────────────────────────── teksty zależne od chmury ─────────────────────────────

/** Opis kształtu „góry” dla korelacji z danych. */
function ridgeText(r: number): string {
  const a = Math.abs(r);
  const dir = r > 0 ? 'więcej obiektów — dłuższa klatka' : 'więcej obiektów — krótsza klatka';
  if (a >= 0.5) return `Góra ma wyraźny grzbiet biegnący po przekątnej wykresu (${dir}).`;
  if (a >= 0.2) return `Góra jest lekko wydłużona wzdłuż przekątnej (${dir}), ale grzbiet jest szeroki.`;
  return 'Góra jest prawie okrągła: grzbietu nie widać.';
}

// ───────────────────────────── predykcja (krok 5) ─────────────────────────────

const COV_UNITS = SMALL_UNITS.cov;

const predictUnits: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_UNITS,
  title: 'kowariancja po zmianie jednostek',
  prompt: `Kowariancja pięciu sesji wyszła ${num(SMALL.cov)}, gdy obiekty liczyliśmy w setkach. Teraz zapisujemy obiekty w sztukach: zamiast ${num(SMALL_X[0])} setek — ${fmtInt(SMALL_X[0] * UNIT)} obiektów. Czas klatki zostaje w ms.\n\n**Ile wyniesie kowariancja?**`,
  input: { type: 'number', min: -1_000_000, max: 1_000_000, step: 0.1 },
  hints: [
    'Kowariancja to średnie pole prostokąta. Zastanów się, co się dzieje z poziomym bokiem prostokąta, gdy zmieniasz jednostkę obiektów.',
    `Odchylenie obiektów sesji 1 było ${num(SMALL.dx[0])} (setki). W sztukach: ${fmtInt(SMALL_UNITS.dx[0])}. Pionowy bok się nie zmienia.`,
    `Każde pole rośnie ${krotnie(UNIT)}: sesja 1 — z ${num(SMALL.areas[0])} na ${fmtInt(SMALL_UNITS.areas[0])}. Średnia pól też: ${num(SMALL.cov)} × ${fmtInt(UNIT)} = ${fmtInt(COV_UNITS)}.`,
  ],
  explanation: `Zmiana jednostki jednej kolumny mnoży kowariancję przez ten sam czynnik: ${num(SMALL.cov)} × ${fmtInt(UNIT)} = ${fmtInt(COV_UNITS)}. Siła związku się nie zmieniła.`,
  reveal(answer) {
    const a = Number(answer);
    const truthText = `${num(SMALL.cov)} × ${fmtInt(UNIT)} = ${fmtInt(COV_UNITS)}`;
    if (Math.abs(a - COV_UNITS) < 0.5) return { truthText, verdict: 'trafione', comment: 'Tak: każdy prostokąt jest tyle razy szerszy, ile razy mniejsza jest jednostka. Ta sama siła związku, a liczba zupełnie inna.' };
    if (Math.abs(a - SMALL.cov) < 0.05)
      return {
        truthText,
        verdict: 'daleko',
        comment: `To najczęstsza odpowiedź: „to te same dane”. Dane są te same, ale odchylenia obiektów są teraz w sztukach, ${krotnie(UNIT)} większe — i tyle razy rośnie każde pole.`,
      };
    if (Math.abs(a - COV_UNITS * UNIT) < 1)
      return { truthText, verdict: 'daleko', comment: `Za dużo ${krotnie(UNIT)}. W sztukach mierzymy tylko obiekty; czas klatki zostaje w ms, więc pole rośnie raz, nie dwa razy.` };
    return {
      truthText,
      verdict: Math.abs(a - COV_UNITS) <= 0.1 * COV_UNITS ? 'blisko' : 'daleko',
      comment: `Każde odchylenie obiektów jest ${krotnie(UNIT)} większe, odchylenia czasu klatki bez zmian. Więc każde pole i ich średnia rosną dokładnie ${krotnie(UNIT)}.`,
    };
  },
  samples: { correct: COV_UNITS, wrong: SMALL.cov },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'sesje',
    title: `${sesji(N)} na wykresie`,
    what: `Zaczynamy od ${sesji(N)} z Areny. Dla każdej mamy dwie liczby: średnią liczbę obiektów w kadrze (w setkach) i średni czas klatki w ms. Każda sesja to kulka na płaszczyźnie: w prawo obiekty, w górę czas klatki. Taki rysunek to [[wykres punktowy]] (scatter plot). Tabela w rogu podaje te same liczby.`,
    why: `Pięć punktów da się policzyć ręcznie, krok po kroku. Ten sam przepis zadziała potem na ${fmtCountCase(BIG_N, 'sesji', 'sesjach')}, tylko rachunek zrobi komputer. Na oko punkty idą w górę w prawo. Potrzebna jest liczba, która to zmierzy, a zaczniemy od punktu odniesienia.`,
    apply: (s) => ({ ...s, phase: 'sesje', slider: null }),
    animate: { duration: 2.6, lead: `Chmura grafika gaśnie. Na płaszczyznę spada ${sesji(N)}, które policzymy ręcznie.`, frame: dropFrame },
  },
  {
    id: 'srodek',
    title: 'Środek chmury',
    what: `Liczymy [[średnia|średnią]] każdej kolumny osobno. Średnia = suma / liczba sesji. Obiekty: ${num(SUM_X)} / ${fmtInt(N)} = ${setek(SMALL.mx)}. Czas klatki: ${num(SUM_Y)} / ${fmtInt(N)} = ${num(SMALL.my)} ms. Przez te dwie wartości prowadzimy przerywane linie. Przecinają się w środku chmury (centroid) i dzielą wykres na cztery ćwiartki.`,
    why: `Środek chmury to punkt odniesienia, jak średnia w lekcji 1.1, tylko w dwóch wymiarach. Sesja w prawej górnej ćwiartce ma i więcej obiektów, i dłuższą klatkę niż przeciętnie, a w lewej dolnej — obu mniej. W następnym kroku zmierzymy, jak daleko i w którą stronę każda sesja odstaje od środka.`,
    formulas: () => [
      { result: t('średnia obiektów (setki)', SMALL.mx, 'srodek'), expr: meanExpr(SMALL_X, (i) => `obiekty, sesja ${i + 1}`) },
      { result: t('średnia czasu klatki (ms)', SMALL.my, 'srodek'), expr: meanExpr(SMALL_Y, (i) => `czas klatki, sesja ${i + 1}`) },
    ],
    apply: (s) => ({ ...s, phase: 'srodek' }),
  },
  {
    id: 'prostokaty',
    title: 'Prostokąty od środka',
    what: `Od środka chmury do każdej sesji rozpinamy prostokąt. Bok poziomy to [[odchylenie od średniej]] obiektów, pionowy — odchylenie czasu klatki. Liczymy pole ze znakiem: pole = odchylenie x × odchylenie y. Sesja 1: (${num(SMALL_X[0])} − ${num(SMALL.mx)}) × (${num(SMALL_Y[0])} − ${num(SMALL.my)}) = (${num(SMALL.dx[0])}) × (${num(SMALL.dy[0])}) = ${num(SMALL.areas[0])}, prostokąt ${SMALL.areas[0] > 0 ? 'niebieski' : 'pomarańczowy'}. Sesja 2: (${num(SMALL_X[1])} − ${num(SMALL.mx)}) × (${num(SMALL_Y[1])} − ${num(SMALL.my)}) = ${num(SMALL.areas[1])}, prostokąt ${SMALL.areas[1] > 0 ? 'niebieski' : 'pomarańczowy'}. ${ZERO.length > 0 ? `${ZERO.length === 1 ? 'Sesja' : 'Sesje'} ${fmtList(ZERO.map((k) => fmtInt(k)))} ${ZERO.length === 1 ? 'leży' : 'leżą'} na linii średniej, więc ${ZERO.length === 1 ? 'jej pole jest zerowe' : 'ich pola są zerowe'}.` : ''}`,
    why: 'Znak pola mówi, czy sesja idzie „w parze”. Oba odchylenia dodatnie albo oba ujemne (prawa górna i lewa dolna ćwiartka) dają pole dodatnie. Jedno dodatnie, drugie ujemne: sesja idzie „pod prąd” i daje pole ujemne. Duże pole znaczy, że sesja odstaje daleko w obu kolumnach naraz. Teraz sprawdzimy, która strona przeważa.',
    formulas: () => [areaFormula(0), areaFormula(1)],
    apply: (s) => ({ ...s, phase: 'prostokaty' }),
    animate: { duration: 3.4, lead: 'Od środka chmury do każdej sesji rozpina się prostokąt.', frame: growFrame },
  },
  {
    id: 'kowariancja',
    title: 'Kowariancja',
    what: `Prostokąty zsuwają się na wagę z prawej: niebieskie do jednej kolumny, pomarańczowe do drugiej. Pola dodatnie razem: ${POS.map((v) => num(v)).join(' + ')} = ${num(SMALL.posSum)}. Ujemne: ${NEG.map((v) => num(v)).join(' + ')}${NEG.length > 1 ? ` = ${num(SMALL.negSum)}` : ''}. Średnie pole ze znakiem to [[kowariancja]] (covariance): kowariancja = suma pól / liczba sesji = (${sumText(SMALL.areas)}) / ${fmtInt(N)} = ${num(SMALL.sumAreas)} / ${fmtInt(N)} = ${num(SMALL.cov)}. Jednostka: setki obiektów × ms.`,
    why: `Jedna liczba mówi, która strona przeważa. Dodatnia kowariancja: sesje częściej idą w parze, więc więcej obiektów zwykle idzie z dłuższą klatką. Ujemna: odwrotnie. Bliska zera: pola się znoszą. Ale czy ${num(SMALL.cov)} to dużo? Sprawdzimy, co się stanie, gdy zmienimy jednostkę obiektów.`,
    formulas: () => [covFormula],
    apply: (s) => ({ ...s, phase: 'kowariancja' }),
    animate: { duration: 2.6, lead: 'Prostokąty zsuwają się na wagę: niebieskie na jedną szalkę, pomarańczowe na drugą.', frame: slideFrame },
  },
  {
    id: 'jednostki',
    title: 'Zmiana jednostek',
    predict: predictUnits,
    what: `Zapisujemy obiekty w sztukach zamiast w setkach: sesja 1 ma ${fmtInt(SMALL_X[0] * UNIT)} obiektów, a nie ${setek(SMALL_X[0])}. Wykres wygląda tak samo, zmieniły się tylko podpisy osi x. Ale każde odchylenie obiektów jest teraz ${krotnie(UNIT)} większe, więc każde pole też: sesja 1 — ${fmtInt(SMALL_UNITS.areas[0])}, sesja 2 — ${fmtInt(SMALL_UNITS.areas[1])}. Kowariancja = ${num(SMALL.cov)} × ${fmtInt(UNIT)} = ${fmtInt(COV_UNITS)} (obiekty × ms).`,
    why: `Te same dane, ta sama siła związku, a liczba urosła ${krotnie(UNIT)}. Kowariancja ma jednostkę (iloczyn jednostek obu kolumn), więc jej wielkość zależy od tego, w czym mierzysz. Nie da się z niej odczytać, czy związek jest silny. Potrzebna jest liczba bez jednostki: tę da standaryzacja z lekcji 1.9.`,
    formulas: () => [
      { result: t('kowariancja w sztukach (obiekty × ms)', COV_UNITS, 'sesje'), expr: [t('kowariancja w setkach', SMALL.cov), '×', term('obiektów w setce', UNIT, fmtInt(UNIT))] },
      { result: t('kowariancja w sztukach (z pól)', COV_UNITS), expr: meanExpr(SMALL_UNITS.areas, (i) => `pole sesji ${i + 1}`, (v) => fmtInt(v)) },
    ],
    apply: (s) => ({ ...s, phase: 'jednostki' }),
  },
  {
    id: 'korelacja',
    title: 'Korelacja',
    what: `Standaryzujemy obie kolumny jak w lekcji 1.9: każdą wartość zamieniamy na [[wynik z]], czyli liczbę odchyleń standardowych od średniej. [[odchylenie standardowe|Odchylenie standardowe]] (przez liczbę sesji, jak w lekcji 1.4) obiektów = pierwiastek z (${num(SMALL.ssx)} / ${fmtInt(N)}) = ${setek(SMALL.sx)}, czasu klatki = pierwiastek z (${num(SMALL.ssy)} / ${fmtInt(N)}) = ${num(SMALL.sy)} ms. Sesja 1: (${num(SMALL_X[0])} − ${num(SMALL.mx)}) / ${num(SMALL.sx)} = ${num(SMALL.zx[0])} oraz (${num(SMALL_Y[0])} − ${num(SMALL.my)}) / ${num(SMALL.sy)} = ${num(SMALL.zy[0])}. Punkty zbliżają się do środka, prostokąty kurczą się: ich boki liczymy teraz w odchyleniach standardowych.\n\nŚrednie pole na wynikach z to [[korelacja]] (Pearson correlation coefficient): korelacja = (${sumText(SMALL.zprod)}) / ${fmtInt(N)} = ${num(SMALL.r)}. To samo wychodzi bez przeliczania punktów: korelacja = kowariancja / (odchylenie standardowe x × odchylenie standardowe y) = ${num(SMALL.cov)} / (${num(SMALL.sx)} × ${num(SMALL.sy)}) = ${num(SMALL.r)}.`,
    why: `Korelacja nie ma jednostki: w setkach czy w sztukach, w ms czy w sekundach — zawsze wyjdzie ${num(SMALL.r)}. Leży między −1 a 1, a ±1 wychodzi tylko wtedy, gdy wszystkie punkty leżą dokładnie na jednej pochyłej prostej. Dlatego korelacje różnych par kolumn da się porównywać. Na pięciu punktach wszystko widać. Co ta liczba znaczy dla ${sesji(BIG_N)}, pokaże następny krok.`,
    formulas: () => [sdFormula('x'), sdFormula('y'), zFormula, ratioFormula],
    apply: (s) => ({ ...s, phase: 'korelacja' }),
    animate: { duration: 3, lead: 'Obie osie przeliczamy na wyniki z. Patrz, co dzieje się z prostokątami.', frame: slideFrame },
  },
  {
    id: 'gora',
    title: `${sesji(BIG_N)} i góra gęstości`,
    what: (s) => {
      const pair = s.slider?.pair ?? s.big;
      const st = bigStats(pair);
      return `Wracamy do pytania: ${sesji(pair.x.length)} z generatora Stacji. Kulki się nakładają, więc nad płaszczyzną stawiamy słupki. Płaszczyznę dzielimy na ${fmtInt(BINS)} × ${fmtInt(BINS)} kratek, a wysokość słupka to liczba sesji w kratce. Kamera obraca się w perspektywę. ${ridgeText(st.r)} Korelacja z danych: ${f2(shownR(st))}, prawdziwa w generatorze: ${f2(truePearson(s.slider?.strength ?? BIG_STRENGTH))}. Przesuń suwak „siła zależności” i patrz, jak grzbiet się zwęża, rozszerza i obraca.`;
    },
    why: 'Korelacja mierzy, jak mocno punkty skupiają się wokół jednej pochyłej linii. Im węższy grzbiet, tym bliżej −1 albo 1. Przy korelacji 0 góra jest okrągła. Znak mówi tylko, w którą stronę biegnie grzbiet. Z góry tego nie widać, bo kulki się nakładają, dlatego słupki. Kształt chmury to jednak nie wszystko, co trzeba wiedzieć o korelacji: następny krok pokazuje, kiedy ta liczba myli.',
    formulas: (s) => {
      const pair = s.slider?.pair ?? s.big;
      return [corrFormula(bigStats(pair), 'Ten sam przepis co na pięciu sesjach: średni iloczyn wyników z.')];
    },
    controls: ['sila'],
    apply: (s, env) => {
      const strength = sliderStrength(env);
      return { ...s, phase: 'gora', slider: { strength, pair: drawPair(env.rng(STREAM_BIG), { n: BIG_N, strength, shape: 'linear' }) } };
    },
    animate: { duration: 4, lead: `Na płaszczyznę wchodzi ${sesji(BIG_N)}, a nad nią wyrastają słupki.`, frame: mountainFrame },
  },
  {
    id: 'anscombe',
    title: 'Ta sama liczba, różne światy',
    what: (() => {
      const n = ANSCOMBE[0].x.length;
      return `Cztery zbiory po ${sesji(n)}, znana czwórka Anscombe’a (Anscombe’s quartet) przebrana na obiekty i czas klatki. W każdym korelacja wynosi ${f2(ANSCOMBE[0].r)}. I: zwykła chmura wokół pochyłej linii. II: punkty leżą równo na łuku. III: ${fmtInt(n - 1)} punktów na prostej i jeden odstający. IV: ${fmtInt(n - 1)} sesji z tą samą liczbą obiektów i jedna daleko w prawo.`;
    })(),
    why: `Korelacja streszcza tylko to, jak blisko jednej prostej leżą punkty. Łuk w II to silna zależność, której prosta nie oddaje. W III jeden punkt zaniża korelację: bez niego wynosi ${fmtFixed(withoutOutlierY(ANSCOMBE[2]), 3)}. W IV całą korelację robi jeden punkt — bez niego nie da się jej policzyć${Number.isFinite(withoutFarthest(ANSCOMBE[3])) ? '' : ', bo liczba obiektów jest wszędzie ta sama'}. Zanim uwierzysz korelacji, obejrzyj wykres.`,
    apply: (s) => ({ ...s, phase: 'anscombe', slider: null }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const st = bigStats(s.big);
      return `W ${fmtCountCase(st.n, 'sesji', 'sesjach')} z Areny korelacja obiektów w kadrze z czasem klatki wynosi ${f2(shownR(st))}. Więcej obiektów idzie w parze z dłuższą klatką — wyraźnie, ale z dużym rozrzutem: chmura to szeroka smuga, a nie linia. Grafik ma rację co do kierunku.`;
    },
    why: `Czego ta liczba nie mówi. Nie mówi, że obiekty powodują spowolnienie: obie kolumny mogą zależeć od trzeciej, na przykład od ustawień grafiki (pierwsza pułapka). Nie mówi, o ile milisekund rośnie klatka na każde sto obiektów — to nachylenie linii z lekcji 9.1. I nie widzi zależności wygiętych (lekcja 1.11).`,
    formulas: (s) => [corrFormula(bigStats(s.big))],
    apply: (s) => ({ ...s, phase: 'odpowiedz', slider: null }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.10: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '1.10',
  title: 'Czy więcej obiektów w kadrze znaczy wolniejszą klatkę?',
  part: 1,
  level: 'rdzeń',
  requires: ['1.9'],
  defaultSeed: DEFAULT_SEED_1_10,
  question: `W ${fmtInt(BIG_N)} sesjach w Arenie zapisano średnią liczbę obiektów w kadrze i średni czas klatki. Grafik twierdzi: „im więcej obiektów, tym wolniej — widać to na wykresie”. Jak jedną liczbą powiedzieć, jak mocno te dwie kolumny idą w parze? I kiedy ta liczba kłamie?`,
  params: [
    {
      id: 'sila',
      label: 'siła zależności (prawdziwa korelacja)',
      kind: 'slider',
      default: BIG_STRENGTH,
      min: STRENGTH_SLIDER.min,
      max: STRENGTH_SLIDER.max,
      step: STRENGTH_SLIDER.step,
      format: (v) => fmtNum(v, 1),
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

/** Do testów: odczyt chmury w setkach. */
export { bigStats };
