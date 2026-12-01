/**
 * LEKCJA 2.12 „Gdzie trafi losowa sonda?” — prawdopodobieństwo geometryczne i metoda Monte Carlo.
 *
 * Układ plików: model.ts (stałe, losowanie punktów, światy lejka), scene.ts (Stacja, sondy, wykres lejka),
 * lesson.ts (stan, siedem kroków, obraz i animacje — ten plik), sandbox/traps/tasks/sheet, glossary.ts.
 *
 * Stan = faza + surowe punkty z losowania: jedna sonda (krok 1), 1 000 sond w obrysie (krok 4), 10 000 punktów
 * w Arenie (krok 5) i trafienia w Arenę 20 światów w miejscach pomiaru (kroki 6–7). Wszystko, co widać,
 * jest liczone z tych tablic albo ze stałych geometrii Stacji.
 */
import { lerpCamera, mixLabels, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { ActorSpec, Env, FormulaTerm, LabelItem, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { zoneIndexAt, type Vec3 } from '../../world';
import {
  ARENA,
  ARENA_P,
  BALL_VOL,
  BOX_FLOOR,
  BOX_H,
  BOX_SIZE,
  BOX_VOL,
  CHECKS,
  COVER,
  ERR1000_PP,
  FLOOR,
  FUNNEL_N,
  HEIGHT,
  IN_ZONES,
  LENS_VOL,
  NAMES,
  NEED_EXACT,
  NEED_ROUGH,
  NEED_TUNNEL,
  N_MAX,
  N_SLIDER,
  N_SPK,
  N_THROW,
  RADIUS,
  SE_MULT,
  SMALL_REL,
  SPK_TRUE,
  STEP_ORDER,
  S_PROBE,
  S_SPK,
  S_THROW,
  TARAS,
  TARGET_ERR,
  TUNNEL_P,
  VOL,
  WORLDS,
  ZONES_VOL,
  BOX,
  BOXES,
  drawWorlds,
  errReach,
  neededPoints,
  guessVerdict,
  inRange,
  mapShare,
  pointAt,
  pointsInBox,
  stepNo,
  volShare,
  worldsInside,
  zoneCounts,
  zonesOf,
  type StepId,
} from './model';
import {
  CAM_3D,
  CAM_ARENA,
  CAM_CHART,
  CAM_SIDE,
  CAM_TOP,
  boxHeightLabel,
  chartActors,
  floorActor,
  frontLabel,
  m3,
  mapTable,
  outlineActor,
  pointItems,
  pointsActor,
  ppGen,
  ppText,
  punktow,
  share3,
  sond,
  speakersActor,
  swiatow,
  volumeTable,
  zoneLabels,
  zonesActor,
  type PointClass,
  type Target,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Krok 1: jedna sonda. */
  probe: Vec3;
  /** Krok 4: N_THROW sond w obrysie (x, y, z kolejno). */
  pts: Float64Array;
  /** Krok 5: N_SPK punktów w Arenie. */
  spk: Float64Array;
  /** Kroki 6–7: trafienia w Arenę, WORLDS × CHECKS.length. */
  worlds: Int32Array;
  /** Krok 7: liczba punktów z suwaka (poza krokiem 7 — 0). */
  n7: number;
}

export const PREDICT_TARAS = '2.12-p-taras';
export const PREDICT_POINTS = '2.12-p-punkty';

function setup(env: Env): State {
  const probe = pointAt(pointsInBox(1, BOX, env.rng(S_PROBE)), 0);
  return {
    phase: 'pytanie',
    probe,
    pts: pointsInBox(N_THROW, BOX, env.rng(S_THROW)),
    spk: pointsInBox(N_SPK, BOXES[ARENA], env.rng(S_SPK)),
    worlds: drawWorlds(env),
    n7: 0,
  };
}

const sliderN = (env: Env): number => {
  const v = env.params.n;
  return typeof v === 'number' && CHECKS.includes(v) ? v : NEED_EXACT;
};

// ───────────────────────────── liczby ze stanu ─────────────────────────────

/** Pamięć podręczna liczb liczonych z tablic punktów (klucz: sama tablica — stan jej nie zmienia). */
const throwCache = new WeakMap<Float64Array, ReturnType<typeof computeThrow>>();
const speakerCache = new WeakMap<Float64Array, { hits: number; est: number }>();

function computeThrow(pts: Float64Array) {
  const zones = zonesOf(pts);
  const c = zoneCounts(zones);
  const arena = c[ARENA];
  const out = c[c.length - 1];
  const freq = arena / N_THROW;
  return { zones, arena, other: N_THROW - arena - out, out, freq, est: freq * BOX_VOL };
}

/** Liczby kroku 4: trafienia w Arenę, w inne strefy i poza strefy (oraz strefa każdej sondy). */
export function throwCounts(s: State): { zones: Int8Array; arena: number; other: number; out: number; freq: number; est: number } {
  let v = throwCache.get(s.pts);
  if (!v) throwCache.set(s.pts, (v = computeThrow(s.pts)));
  return v;
}

/** Liczby kroku 5: punkty w zasięgu głośników. */
export function speakerCounts(s: State): { hits: number; est: number } {
  let v = speakerCache.get(s.spk);
  if (!v) {
    let hits = 0;
    for (let i = 0; i < N_SPK; i++) if (inRange(pointAt(s.spk, i))) hits += 1;
    speakerCache.set(s.spk, (v = { hits, est: (hits / N_SPK) * VOL[ARENA] }));
  }
  return v;
}

const c1000 = CHECKS.indexOf(FUNNEL_N[0]);
const c4000 = CHECKS.indexOf(FUNNEL_N[1]);
const reachAt = (n: number): number => errReach(ARENA_P, n);
/** Arena mierzona z tą samą względną dokładnością co Tunel (±10% własnej objętości). */
const NEED_ARENA_SMALL = Math.round(neededPoints(ARENA_P, SMALL_REL * ARENA_P));
/** Zasięg błędu zaokrąglony tak, jak stoi w tekście (3 miejsca: „0,026”). */
const reach3 = (n: number): number => Math.round(reachAt(n) * 1000) / 1000;

const probeZone = (s: State): number => zoneIndexAt(s.probe);
const krok = (id: StepId): string => fmtInt(stepNo(id));

// ───────────────────────────── obraz ─────────────────────────────

interface StationOpts {
  cam: typeof CAM_3D;
  target: Target;
  labels: LabelItem[];
  points?: ActorSpec;
  speakers?: boolean;
  overlays?: OverlaySpec[];
  caption: string;
}

function stationScene(o: StationOpts): SceneSpec {
  return {
    camera: o.cam,
    actors: [
      floorActor(),
      outlineActor(),
      zonesActor(o.target),
      speakersActor(o.speakers ?? false),
      o.points ?? pointsActor([]),
      { kind: 'labels', id: 'podpisy', items: o.labels },
    ],
    ...(o.overlays ? { overlays: o.overlays } : {}),
    caption: o.caption,
  };
}

const zoneClass = (target: number | null) => (k: number): PointClass => (k < 0 ? 'poza' : k === target ? 'traf' : 'inna');

function throwPoints(s: State): ActorSpec {
  const zones = throwCounts(s).zones;
  return pointsActor(pointItems(s.pts, N_THROW, (i) => zoneClass(ARENA)(zones[i])));
}

function speakerPoints(s: State): ActorSpec {
  return pointsActor(pointItems(s.spk, N_SPK, (i) => (inRange(pointAt(s.spk, i)) ? 'traf' : 'inna')));
}

const where = (k: number): string => (k < 0 ? 'poza strefami' : `w strefie ${NAMES[k]}`);

function questionView(): SceneSpec {
  return stationScene({
    cam: CAM_3D,
    target: null,
    labels: zoneLabels('3d', null),
    caption: `Stacja: sześć stref wewnątrz obrysu ${fmtInt(BOX_SIZE[0])} × ${fmtInt(BOX_SIZE[1])} × ${fmtInt(BOX_SIZE[2])} m (przerywane krawędzie). Między strefami jest pusta przestrzeń.`,
  });
}

function probeView(s: State): SceneSpec {
  const k = probeZone(s);
  return stationScene({
    cam: CAM_3D,
    target: null,
    labels: [...zoneLabels('3d', null), frontLabel('licznik', `sonda: ${where(k)}`, k < 0 ? 'ink' : 'blue', ['sonda'])],
    points: pointsActor(pointItems(s.probe, 1, () => (k < 0 ? 'poza' : 'inna')).map((it) => ({ ...it, tags: ['sonda'] }))),
    caption: `Jedna sonda w losowym miejscu obrysu. Wylądowała ${where(k)}.`,
  });
}

function chanceView(): SceneSpec {
  return stationScene({
    cam: CAM_3D,
    target: ARENA,
    labels: [...zoneLabels('3d', ARENA), frontLabel('licznik', `Arena: ${fmtInt(VOL[ARENA])} z ${m3(BOX_VOL)}`, 'orange', ['badana'])],
    overlays: [volumeTable(ARENA)],
    caption: 'Arena podświetlona na pomarańczowo. Tabela: objętość każdej strefy i szansa, że losowa sonda w nią trafi.',
  });
}

function mapView(): SceneSpec {
  return stationScene({
    cam: CAM_SIDE,
    target: TARAS,
    labels: [...zoneLabels('side', TARAS, [TARAS]), boxHeightLabel()],
    overlays: [mapTable([TARAS, ARENA])],
    caption: `Widok z boku: Taras (pomarańczowy, z przodu po prawej) ma ${fmtInt(HEIGHT[TARAS])} m wysokości, obrys ${fmtInt(BOX_H)} m. Z góry wyglądał na duży.`,
  });
}

function throwView(s: State): SceneSpec {
  const c = throwCounts(s);
  return stationScene({
    cam: CAM_3D,
    target: ARENA,
    labels: [...zoneLabels('3d', ARENA), frontLabel('licznik', `w Arenie: ${fmtInt(c.arena)} z ${fmtInt(N_THROW)}`, 'orange', ['traf'])],
    points: throwPoints(s),
    caption: 'Pomarańczowe sondy trafiły do Areny, niebieskie do innych stref, szare (przezroczyste) w pustą przestrzeń.',
  });
}

function speakerView(s: State): SceneSpec {
  const c = speakerCounts(s);
  const a = BOXES[ARENA];
  return stationScene({
    cam: CAM_ARENA,
    target: 'speakers',
    labels: [
      { key: 'nazwa-arena', pos: [(a.min[0] + a.max[0]) / 2, a.max[1] + 0.2, a.min[2]], text: 'Arena', style: 'muted', anchor: 'bottom', tags: [`strefa-${ARENA}`] },
      { key: 'licznik', pos: [(a.min[0] + a.max[0]) / 2, 0.05, a.max[2] + 1.2], text: `w zasięgu: ${fmtInt(c.hits)} z ${fmtInt(N_SPK)}`, style: 'value', color: 'orange', tags: ['traf'] },
    ],
    points: speakerPoints(s),
    speakers: true,
    caption: `Dwie kule zasięgu głośników (promień ${fmtInt(RADIUS)} m) w Arenie. Pomarańczowe punkty są w zasięgu któregoś głośnika, niebieskie — poza nim.`,
  });
}

function chartView(s: State, env: Env): SceneSpec {
  const base = stationScene({ cam: CAM_CHART, target: ARENA, labels: [], caption: '' });
  if (s.phase === 'dokladnosc') {
    return {
      ...base,
      actors: [
        ...base.actors,
        ...chartActors({
          worlds: s.worlds,
          count: WORLDS,
          p: ARENA_P,
          band: null,
          theory: true,
          marks: [
            { n: FUNNEL_N[0], label: `${fmtInt(FUNNEL_N[0])}: ${fmtInt(worldsInside(s.worlds, c1000, ARENA_P, reachAt(FUNNEL_N[0])))} z ${fmtInt(WORLDS)} w zasięgu` },
            { n: FUNNEL_N[1], label: `${fmtInt(FUNNEL_N[1])}: ${fmtInt(worldsInside(s.worlds, c4000, ARENA_P, reachAt(FUNNEL_N[1])))} z ${fmtInt(WORLDS)} w zasięgu` },
          ],
        }),
      ],
      caption: `${swiatow(WORLDS)}: każda niebieska linia to częstość trafień w Arenę w miarę dorzucania punktów. Przerywane krzywe: prawda ± zasięg błędu. Kropki przy kreskach: pomarańczowe wypadły poza zasięg.`,
    };
  }
  const n = s.n7 || sliderN(env);
  const c = CHECKS.indexOf(n);
  const k = worldsInside(s.worlds, c, ARENA_P, TARGET_ERR);
  return {
    ...base,
    actors: [
      ...base.actors,
      ...chartActors({ worlds: s.worlds, count: WORLDS, p: ARENA_P, band: TARGET_ERR, theory: false, marks: [{ n, label: `${punktow(n)}: ${fmtInt(k)} z ${fmtInt(WORLDS)} w pasie` }] }),
    ],
    caption: `Zaznaczony pas: ${fmtNum(ARENA_P, 3)} ± ${fmtNum(TARGET_ERR, 3)}. Kreska stoi przy liczbie punktów z suwaka; pomarańczowe kropki to światy poza pasem.`,
  };
}

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return questionView();
    case 'jedna':
      return probeView(s);
    case 'szansa':
      return chanceView();
    case 'mapa':
      return mapView();
    case 'rzut':
      return throwView(s);
    case 'glosniki':
      return speakerView(s);
    case 'dokladnosc':
    case 'ile':
      return chartView(s, env);
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 3: kamera z widoku 3D przejeżdża nad Stację (mapa), chwilę stoi, potem zjeżdża na widok z boku. */
function mapFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const up = phase(t, 0, 0.3);
  const down = phase(t, 0.55, 1);
  const cam = t < 0.55 ? lerpCamera(CAM_3D, CAM_TOP, up) : lerpCamera(CAM_TOP, CAM_SIDE, down);
  // podpisy stref jadą razem z kamerą (z widoku 3D na mapę), potem gasną; podpisy widoku z boku pojawiają się na końcu
  const top = t < 0.55 ? mixLabels(zoneLabels('3d', TARAS), zoneLabels('top', TARAS), up) : zoneLabels('top', TARAS).map((l) => ({ ...l, opacity: Math.max(0, 1 - 3 * down) }));
  const side = down > 0.7 ? [...zoneLabels('side', TARAS, [TARAS]), boxHeightLabel()].map((l) => ({ ...l, opacity: (down - 0.7) / 0.3 })) : [];
  return stationScene({
    cam,
    target: TARAS,
    labels: [...top.filter((l) => (l.opacity ?? 1) > 0), ...side],
    overlays: [mapTable([TARAS, ARENA])],
    caption: t < 0.55 ? 'Widok z góry, jak na mapie: Taras zajmuje sporą część podłogi.' : 'Kamera zjeżdża na widok z boku.',
  });
}

const FALL = { cam: 0.2, start: 0.15, spread: 0.6, dur: 0.25, height: 9 };

/** Krok 4: kamera wraca do widoku 3D, sondy spadają po kolei i barwią się po wylądowaniu. */
function throwFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const zones = throwCounts(next).zones;
  const startOf = (i: number): number => FALL.start + (FALL.spread * i) / N_THROW;
  const q = (i: number): number => Math.min(1, Math.max(0, (t - startOf(i)) / FALL.dur));
  let shown = 0;
  while (shown < N_THROW && t >= startOf(shown)) shown++;
  let arena = 0;
  for (let i = 0; i < shown; i++) if (q(i) >= 1 && zones[i] === ARENA) arena += 1;
  const items = pointItems(next.pts, shown, (i) => zoneClass(ARENA)(zones[i]), { drop: (i) => FALL.height * (1 - q(i)) ** 2, landed: (i) => q(i) >= 1 });
  return stationScene({
    cam: lerpCamera(CAM_SIDE, CAM_3D, phase(t, 0, FALL.cam)),
    target: ARENA,
    labels: [...zoneLabels('3d', ARENA), frontLabel('licznik', `w Arenie: ${fmtInt(arena)} z ${fmtInt(shown)}`, 'orange', ['traf'])],
    points: pointsActor(items),
    caption: 'Sondy spadają w losowe miejsca obrysu i barwią się po wylądowaniu.',
  });
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const intTerm = (label: string, value: number, tag?: string): FormulaTerm => term(label, value, fmtInt(value), tag);
const boxVolTerm = (): FormulaTerm => intTerm('objętość obrysu', BOX_VOL, 'obrys');

function boxFormula(): LiveFormula {
  return {
    result: intTerm('objętość obrysu (m³)', BOX_VOL, 'obrys'),
    expr: [intTerm('szerokość', BOX_SIZE[0]), '×', intTerm('wysokość', BOX_SIZE[1]), '×', intTerm('głębokość', BOX_SIZE[2])],
  };
}

function zoneVolFormula(k: number, tag: string): LiveFormula {
  const b = BOXES[k];
  return {
    result: intTerm(`objętość strefy ${NAMES[k]} (m³)`, VOL[k], tag),
    expr: [intTerm('szerokość', b.max[0] - b.min[0]), '×', intTerm('wysokość', b.max[1] - b.min[1]), '×', intTerm('głębokość', b.max[2] - b.min[2])],
  };
}

function chanceFormula(k: number, tag: string): LiveFormula {
  return {
    result: term(`szansa trafienia w strefę ${NAMES[k]}`, volShare(k), fmtNum(volShare(k), 3), tag),
    expr: [intTerm(`objętość strefy ${NAMES[k]}`, VOL[k], tag), '/', boxVolTerm()],
  };
}

/** „trafienia w zasięg / punkty × objętość” itp.: szacunek objętości z częstości. */
function estimateFormula(label: string, hits: number, n: number, vol: FormulaTerm, tag: string): LiveFormula {
  const est = (hits / n) * vol.value;
  return {
    result: term(label, est, fmtFixed(est, 1), tag),
    expr: [intTerm('trafienia', hits, tag), '/', intTerm('wszystkie punkty', n), '×', vol],
  };
}

/** Zasięg błędu: 2 × pierwiastek z (udział × (1 − udział) / liczba punktów). */
function reachFormula(p: number, n: number, label: string, tag?: string): LiveFormula {
  const r = errReach(p, n);
  const pTerm = term('udział', p, fmtNum(p, 3));
  return {
    result: term(label, r, fmtFixed(r, 3), tag),
    expr: [intTerm(`${fmtInt(SE_MULT)} typowe rozrzuty (${fmtInt(COVER.k)} z ${fmtInt(COVER.of)} światów)`, SE_MULT), '×', 'pierwiastek z (', pTerm, '×', '(', '1', '−', pTerm, ')', '/', intTerm('liczba punktów', n), ')'],
  };
}

/** Dokładny rachunek liczby punktów: 4 × udział × (1 − udział) / (żądany błąd × żądany błąd). */
function neededFormula(p: number, err: number, label: string, digits: number): LiveFormula {
  const pTerm = term('udział', p, fmtNum(p, 3));
  const eTerm = term('żądany błąd', err, fmtNum(err, digits));
  const v = (SE_MULT * SE_MULT * p * (1 - p)) / (err * err);
  return {
    result: intTerm(label, v),
    expr: [intTerm(`${fmtInt(SE_MULT)} × ${fmtInt(SE_MULT)} (kwadrat liczby typowych rozrzutów)`, SE_MULT * SE_MULT), '×', pTerm, '×', '(', '1', '−', pTerm, ')', '/', '(', eTerm, '×', eTerm, ')'],
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

const pctPoints = (v: number): string => `${fmtNum(v, 1)}%`;

const predictTaras: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TARAS,
  title: 'ile sond trafi na Taras',
  prompt: `Taras zajmuje **${fmtPct(mapShare(TARAS))} mapy Stacji** oglądanej z góry. **Jaka część losowych sond trafi na Taras?** Ustaw suwak tam, gdzie podpowiada intuicja.`,
  input: { type: 'slider', min: 0, max: 30, step: 1, format: pctPoints },
  hints: [
    'Sonda może wylądować na każdej wysokości obrysu, nie tylko przy podłodze.',
    `Obrys ma ${fmtInt(BOX_H)} m wysokości. Czy Taras sięga aż do sufitu obrysu?`,
    `Taras ma ${fmtInt(HEIGHT[TARAS])} m wysokości, więc zajmuje tylko część słupa nad swoją podłogą. Pomnóż udział na mapie przez tę część.`,
  ],
  explanation: 'Sondy wypełniają objętość. Udział na mapie trzeba jeszcze pomnożyć przez to, jaką część wysokości obrysu zajmuje strefa.',
  reveal(answer) {
    const g = Number(answer);
    const truth = volShare(TARAS);
    const verdict = guessVerdict(g, truth);
    const fromMap = Math.abs(g - mapShare(TARAS) * 100) < 0.5;
    const comment =
      verdict === 'trafione'
        ? `Trafione: uwzględniłeś wysokość. ${fmtPct(mapShare(TARAS))} mapy × ${fmtInt(HEIGHT[TARAS])} / ${fmtInt(BOX_H)} wysokości = ${fmtPct(truth)}.`
        : fromMap
          ? `${fmtPct(mapShare(TARAS))} to udział Tarasu na mapie — najczęstsza odpowiedź. Ale sondy lądują w całej objętości obrysu, a Taras ma tylko ${fmtInt(HEIGHT[TARAS])} z ${fmtInt(BOX_H)} m wysokości. Nad nim jest pusta przestrzeń.`
          : `Prawda to ${fmtPct(truth)}: udział na mapie ${fmtPct(mapShare(TARAS))} razy część wysokości ${fmtInt(HEIGHT[TARAS])} / ${fmtInt(BOX_H)}.`;
    return { truthText: `${fmtPct(truth)} (${fmtInt(VOL[TARAS])} z ${fmtInt(BOX_VOL)} m³)`, verdict, comment };
  },
  samples: { correct: Math.round(volShare(TARAS) * 100), wrong: Math.round(mapShare(TARAS) * 100) },
};

/** Ocena typu liczby punktów: stosunek do dokładnej odpowiedzi. */
export function pointsVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const r = g / NEED_EXACT;
  return r >= 0.85 && r <= 1.2 ? 'trafione' : r >= 0.5 && r <= 2 ? 'blisko' : 'daleko';
}

const predictPoints: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_POINTS,
  title: `ile punktów na błąd ${ppGen(TARGET_ERR * 100)}`,
  prompt: `Przy ${punktachText(FUNNEL_N[0])} ${fmtInt(COVER.k)} z ${fmtInt(COVER.of)} światów trafia w ${fmtNum(ARENA_P, 3)} ± ${fmtNum(reach3(FUNNEL_N[0]), 3)}. **Ile punktów trzeba, żeby ${fmtInt(COVER.k)} z ${fmtInt(COVER.of)} światów trafiło w ${fmtNum(ARENA_P, 3)} ± ${fmtNum(TARGET_ERR, 3)}?** Wpisz liczbę.`,
  input: { type: 'number', min: 1, max: 10_000_000, step: 1, format: (v) => punktow(v) },
  hints: [
    `Przypomnij lejek: ${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} razy więcej punktów daje błąd ${fmtInt(Math.sqrt(FUNNEL_N[1] / FUNNEL_N[0]))} razy mniejszy.`,
    'Najpierw policz, ile razy ma zmaleć błąd. Liczba punktów rośnie jak kwadrat tej krotności.',
    `Błąd ma zmaleć ${krotnie(ERR1000_PP / (TARGET_ERR * 100))}. Liczbę punktów ${fmtInt(FUNNEL_N[0])} trzeba pomnożyć przez ${fmtNum(ERR1000_PP, 1)} × ${fmtNum(ERR1000_PP, 1)}.`,
  ],
  explanation: 'Błąd Monte Carlo maleje jak pierwiastek z liczby punktów, więc żeby zmniejszyć go k razy, trzeba k × k razy więcej punktów.',
  revealAt: 'ile',
  reveal(answer) {
    const g = Number(answer);
    const v = pointsVerdict(g);
    const prop = FUNNEL_N[0] * (ERR1000_PP / (TARGET_ERR * 100));
    const comment =
      v === 'trafione'
        ? `Trafione: błąd ma zmaleć ${krotnie(ERR1000_PP / (TARGET_ERR * 100))}, więc liczbę punktów trzeba pomnożyć przez ${fmtNum(ERR1000_PP, 1)} × ${fmtNum(ERR1000_PP, 1)}.`
        : Math.abs(g - prop) / prop < 0.15
          ? `Tyle wychodzi, gdy punktów przybywa tyle razy, ile ma zmaleć błąd (${krotnie(ERR1000_PP / (TARGET_ERR * 100))}). Ale błąd maleje jak pierwiastek z liczby punktów: ${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} razy więcej punktów to tylko ${fmtInt(Math.sqrt(FUNNEL_N[1] / FUNNEL_N[0]))} razy mniejszy błąd. Krotność trzeba podnieść do kwadratu.`
          : g < NEED_EXACT
            ? 'Za mało: błąd maleje wolno, jak pierwiastek z liczby punktów. Krotność, o jaką ma zmaleć błąd, trzeba podnieść do kwadratu.'
            : 'Za dużo: wystarczy podnieść do kwadratu krotność, o jaką ma zmaleć błąd.';
    return { truthText: `ok. ${fmtInt(Math.round(NEED_EXACT / 100) * 100)} (dokładnie ${fmtInt(NEED_EXACT)})`, verdict: v, comment };
  },
  samples: { correct: Math.round(NEED_ROUGH / 100) * 100, wrong: Math.round(FUNNEL_N[0] * (ERR1000_PP / (TARGET_ERR * 100))) },
};

/** „z 1 000 punktów”. */
function punktowGen(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'punktu' : 'punktów'}`;
}

/** „1 000 punktach” — do treści predykcji (stałej). */
function punktachText(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'punkcie' : 'punktach'}`;
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'jedna',
    title: 'Nieskończenie wiele wyników',
    what: (s) => {
      const k = probeZone(s);
      const p = s.probe;
      return `Silnik oświetlenia stawia jedną sondę w losowym miejscu obrysu Stacji — prostopadłościanu ${fmtInt(BOX_SIZE[0])} × ${fmtInt(BOX_SIZE[1])} × ${fmtInt(BOX_SIZE[2])} m. Sonda wylądowała ${where(k)}, w punkcie (${fmtFixed(p[0], 2)}; ${fmtFixed(p[1], 2)}; ${fmtFixed(p[2], 2)}).`;
    },
    why: () =>
      `Możliwych miejsc nie da się wypisać jak wyników w lekcji 2.2: między dwoma punktami zawsze leży trzeci. Zamiast liczyć wyniki, mierzymy przestrzeń. Zakładamy, że każdy fragment obrysu o tej samej objętości ma tę samą szansę dostać sondę. Taki punkt to [[punkt jednostajnie losowy]] (uniformly random point). Wtedy szansa trafienia w obszar zależy tylko od tego, ile miejsca obszar zajmuje. Najpierw potrzebna jest objętość całego obrysu — wzór pod kartą. W następnym kroku liczymy szansę dla Areny.`,
    formulas: () => [boxFormula()],
    apply: (s) => ({ ...s, phase: 'jedna' }),
  },
  {
    id: 'szansa',
    title: 'Szansa = objętość',
    what: () => {
      const a = BOXES[ARENA];
      return `Podświetlamy Arenę. Ma ${fmtInt(a.max[0] - a.min[0])} × ${fmtInt(a.max[1] - a.min[1])} × ${fmtInt(a.max[2] - a.min[2])} m, czyli ${m3(VOL[ARENA])}. Tabela w rogu zbiera wszystkie strefy: objętość i szansę, że losowa sonda w nią trafi.`;
    },
    why: () =>
      `To ten sam wzór co w lekcji 2.2 — pasujące przez wszystkie — tylko zamiast liczby wyników stoi objętość. Szansę liczoną jako stosunek objętości nazywamy [[prawdopodobieństwo geometryczne|prawdopodobieństwem geometrycznym]] (geometric probability). Strefy zajmują razem ${m3(ZONES_VOL)}, więc szansa trafienia w którąkolwiek strefę to ${share3(IN_ZONES)}, a w pustą przestrzeń między nimi — ${share3(1 - IN_ZONES)}. Prawie połowa sond wyląduje poza strefami. Następny krok sprawdza, czy to samo da się odczytać z mapy z góry.`,
    formulas: () => [
      zoneVolFormula(ARENA, 'badana'),
      chanceFormula(ARENA, 'badana'),
      {
        result: term('szansa trafienia poza strefy', 1 - IN_ZONES, fmtFixed(1 - IN_ZONES, 3), 'poza'),
        expr: ['1', '−', intTerm('objętość wszystkich stref', ZONES_VOL), '/', boxVolTerm()],
      },
    ],
    apply: (s) => ({ ...s, phase: 'szansa' }),
  },
  {
    id: 'mapa',
    title: 'Mapa z góry kłamie',
    what: () =>
      `Kamera patrzy najpierw z góry, jak na mapę. Taras zajmuje ${fmtInt(FLOOR[TARAS])} z ${fmtInt(BOX_FLOOR)} m² podłogi obrysu, czyli ${fmtNum(mapShare(TARAS), 3)}. Potem kamera zjeżdża na widok z boku: Taras ma tylko ${fmtInt(HEIGHT[TARAS])} m wysokości, a obrys ${fmtInt(BOX_H)} m.`,
    why: () =>
      `Sondy wypełniają objętość, nie podłogę. Nad Tarasem zostaje ${fmtInt(BOX_H - HEIGHT[TARAS])} m pustej przestrzeni, a sondy, które tam spadną, lądują poza strefami. Dlatego szansa trafienia na Taras to ${fmtNum(volShare(TARAS), 3)} — ${krotnie(mapShare(TARAS) / volShare(TARAS))} mniej niż jego udział na mapie. Pole z mapy daje dobrą odpowiedź tylko wtedy, gdy strefa sięga do sufitu obrysu. Arena ma pełne ${fmtInt(HEIGHT[ARENA])} m, więc u niej mapa i objętość dają to samo: ${fmtNum(volShare(ARENA), 3)}. Dotąd szanse dawał wzór; w następnym kroku sprawdzimy je losowaniem.`,
    formulas: () => [
      chanceFormula(TARAS, 'badana'),
      {
        result: term('udział Tarasu na mapie', mapShare(TARAS), fmtNum(mapShare(TARAS), 3), 'badana'),
        expr: [intTerm('pole podłogi Tarasu (m²)', FLOOR[TARAS], 'badana'), '/', intTerm('pole podłogi obrysu (m²)', BOX_FLOOR, 'obrys')],
      },
      {
        result: term('szansa trafienia na Taras', volShare(TARAS), fmtNum(volShare(TARAS), 3), 'badana'),
        expr: [term('udział na mapie', mapShare(TARAS), fmtNum(mapShare(TARAS), 3)), '×', intTerm('wysokość Tarasu', HEIGHT[TARAS]), '/', intTerm('wysokość obrysu', BOX_H, 'obrys')],
        note: 'Ten sam wynik inną drogą: udział na mapie razy część wysokości obrysu, którą zajmuje strefa.',
      },
    ],
    predict: predictTaras,
    apply: (s) => ({ ...s, phase: 'mapa' }),
    animate: { duration: 4.5, frame: mapFrame, lead: 'Kamera patrzy na Stację z góry, potem zjeżdża na widok z boku.' },
  },
  {
    id: 'rzut',
    title: 'Rzucamy punkty',
    what: (s) => {
      const c = throwCounts(s);
      return `Do obrysu spada ${sond(N_THROW)} w losowych miejscach. Pomarańczowe trafiły do Areny (${fmtInt(c.arena)}), niebieskie — do innych stref (${fmtInt(c.other)}), szare — w pustą przestrzeń (${fmtInt(c.out)}).`;
    },
    why: (s) => {
      const c = throwCounts(s);
      const diff = c.est - VOL[ARENA];
      const exact = Math.abs(diff) < 0.05;
      const side = exact ? 'dokładnie tyle, ile wynosi prawda' : `${fmtFixed(Math.abs(diff), 1)} m³ ${diff > 0 ? 'więcej' : 'mniej'} niż prawdziwe ${fmtInt(VOL[ARENA])}`;
      const err = exact
        ? `Tym razem los trafił idealnie; zwykle szacunek z ${punktowGen(N_THROW)} odchodzi od prawdy o ok. ${m3((BOX_VOL * errReach(ARENA_P, N_THROW)) / SE_MULT)} w jedną albo drugą stronę.`
        : 'Dla Areny znamy prawdę, więc widać błąd szacunku.';
      return `Częstość trafień w Arenę wyszła ${fmtFixed(c.freq, 3)} przy prawdziwej szansie ${fmtFixed(ARENA_P, 3)}. Pomnożona przez objętość obrysu daje szacunek objętości Areny: ${m3(c.est, 1)}, czyli ${side}. Takie szacowanie losowaniem to [[metoda Monte Carlo]] (Monte Carlo method): rzucamy losowe punkty i z części, która trafiła, odczytujemy objętość. Działa w drugą stronę niż krok ${krok('szansa')}: tam z objętości liczyliśmy szansę, tu z trafień szacujemy objętość. ${err} W następnym kroku zmierzymy kształt, dla którego prostego wzoru nie ma.`;
    },
    formulas: (s) => {
      const c = throwCounts(s);
      return [
        {
          result: term('częstość trafień w Arenę', c.freq, fmtFixed(c.freq, 3), 'traf'),
          expr: [intTerm('trafienia w Arenę', c.arena, 'traf'), '/', intTerm('wszystkie punkty', N_THROW)],
        },
        {
          result: term('szacunek objętości Areny (m³)', c.est, fmtFixed(c.est, 1), 'traf'),
          expr: [term('częstość', c.freq, fmtFixed(c.freq, 3), 'traf'), '×', boxVolTerm()],
          note: `Prawda: ${m3(VOL[ARENA])}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'rzut' }),
    animate: { duration: 5, frame: throwFrame, lead: `Do obrysu spada ${sond(N_THROW)} w losowych miejscach.` },
  },
  {
    id: 'glosniki',
    title: 'Kształt bez wzoru',
    what: (s) => {
      const c = speakerCounts(s);
      return `W Arenie stoją dwa głośniki, każdy słychać do ${fmtInt(RADIUS)} m. Ich zasięg to dwie przenikające się kule. Losujemy ${punktow(N_SPK)} w samej Arenie (${m3(VOL[ARENA])}) i dla każdego sprawdzamy: czy jest bliżej niż ${fmtInt(RADIUS)} m od któregoś głośnika? W zasięgu ${verbFor(c.hits, 'jest', 'są', 'jest')} ${punktow(c.hits)} — to pomarańczowe.`;
    },
    why: (s) => {
      const c = speakerCounts(s);
      return `Szacunek wynosi ${m3(c.est, 1)}, a prawda z geometrii ${m3(SPK_TRUE, 2)} (dwie kule po ${m3(BALL_VOL, 2)} minus ich [[część wspólna]] ${m3(LENS_VOL, 2)}). Monte Carlo potrzebuje tylko testu „w środku czy nie”: wzoru na objętość nie trzeba znać. Część wspólna kul policzyła się sama — punkt w obu kulach liczymy raz, bez [[reguła dodawania|reguły dodawania]] z lekcji 2.3. Tu obszar otoczyliśmy Areną, bo kule się w niej mieszczą; im ciaśniejsza bryła wokół obszaru, tym mniej punktów idzie na marne. Ale ile taki szacunek jest wart? Następny krok powtarza losowanie w wielu światach.`;
    },
    formulas: (s) => {
      const c = speakerCounts(s);
      return [
        estimateFormula('szacunek objętości zasięgu (m³)', c.hits, N_SPK, intTerm('objętość Areny', VOL[ARENA], 'badana'), 'traf'),
        {
          result: term('prawda z geometrii (m³)', SPK_TRUE, fmtFixed(SPK_TRUE, 2), 'zasieg'),
          expr: ['2', '×', term('objętość kuli', BALL_VOL, fmtFixed(BALL_VOL, 2), 'zasieg'), '−', term('część wspólna kul', LENS_VOL, fmtFixed(LENS_VOL, 2), 'zasieg')],
          note: 'Objętość kuli i część wspólną dwóch kul (soczewkę) daje wzór z geometrii. Monte Carlo tych wzorów nie potrzebuje.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'glosniki' }),
  },
  {
    id: 'dokladnosc',
    title: 'Jak dokładnie?',
    what: (s) => {
      const k1 = worldsInside(s.worlds, c1000, ARENA_P, reachAt(FUNNEL_N[0]));
      const k2 = worldsInside(s.worlds, c4000, ARENA_P, reachAt(FUNNEL_N[1]));
      return `Powtarzamy rzucanie w ${fmtInt(WORLDS)} niezależnych światach, w każdym do ${punktow(N_MAX)}. Każda niebieska linia to częstość trafień w Arenę jednego świata w miarę dorzucania punktów. Przerywane krzywe to zasięg błędu wokół prawdy ${fmtNum(ARENA_P, 3)}. Przy ${punktachText(FUNNEL_N[0])} w zasięgu ± ${fmtFixed(reach3(FUNNEL_N[0]), 3)} mieści się ${fmtInt(k1)} z ${fmtInt(WORLDS)} światów, przy ${punktachText(FUNNEL_N[1])} w zasięgu ± ${fmtFixed(reach3(FUNNEL_N[1]), 3)} — ${fmtInt(k2)} z ${fmtInt(WORLDS)}.`;
    },
    why: (s) => {
      const k1 = worldsInside(s.worlds, c1000, ARENA_P, reachAt(FUNNEL_N[0]));
      const k2 = worldsInside(s.worlds, c4000, ARENA_P, reachAt(FUNNEL_N[1]));
      const luck = k1 === COVER.k && k2 === COVER.k ? 'Tym razem wyszło dokładnie tyle.' : `Tym razem wyszło ${fmtInt(k1)} i ${fmtInt(k2)} — tyle dał los.`;
      return `Linie zbiegają się jak lejek z lekcji 2.1. Zasięg błędu to ${fmtInt(SE_MULT)} typowe rozrzuty częstości ([[błąd standardowy]]). Liczba punktów stoi w nim pod pierwiastkiem, więc ${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} razy więcej punktów daje błąd ${fmtInt(Math.sqrt(FUNNEL_N[1] / FUNNEL_N[0]))} razy mniejszy. Rachunek mówi, że w zasięgu mieści się mniej więcej ${fmtInt(COVER.k)} z ${fmtInt(COVER.of)} światów. ${luck} Wniosek: dokładność Monte Carlo rośnie wolno, jak pierwiastek z liczby punktów. Następny krok odwraca pytanie: ile punktów trzeba na zadany błąd?`;
    },
    formulas: () => [
      reachFormula(ARENA_P, FUNNEL_N[0], `zasięg błędu przy ${fmtInt(FUNNEL_N[0])} punktach`, 'pomiar-0'),
      reachFormula(ARENA_P, FUNNEL_N[1], `zasięg błędu przy ${fmtInt(FUNNEL_N[1])} punktach`, 'pomiar-1'),
      {
        result: term('ile razy węższy', reach3(FUNNEL_N[0]) / reach3(FUNNEL_N[1]), fmtNum(reach3(FUNNEL_N[0]) / reach3(FUNNEL_N[1]), 2)),
        expr: [term(`zasięg przy ${fmtInt(FUNNEL_N[0])}`, reach3(FUNNEL_N[0]), fmtFixed(reach3(FUNNEL_N[0]), 3), 'pomiar-0'), '/', term(`zasięg przy ${fmtInt(FUNNEL_N[1])}`, reach3(FUNNEL_N[1]), fmtFixed(reach3(FUNNEL_N[1]), 3), 'pomiar-1')],
        note: `${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} razy więcej punktów, a pierwiastek z ${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} to ${fmtInt(Math.sqrt(FUNNEL_N[1] / FUNNEL_N[0]))}.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'dokladnosc' }),
  },
  {
    id: 'ile',
    title: `Ile punktów na błąd ${ppGen(TARGET_ERR * 100)}?`,
    what: (s) => {
      const c = CHECKS.indexOf(s.n7);
      const k = worldsInside(s.worlds, c, ARENA_P, TARGET_ERR);
      return `Liczba punktów jest teraz na suwaku pod kartą. Zaznaczony pas to ${fmtNum(ARENA_P, 3)} ± ${fmtNum(TARGET_ERR, 3)}, czyli ± ${ppText(TARGET_ERR * 100, 0)}. Przy ${punktachText(s.n7)} w pasie mieści się ${fmtInt(k)} z ${fmtInt(WORLDS)} światów; rachunek daje zasięg błędu ${fmtFixed(reachAt(s.n7), 3)}.`;
    },
    why: () =>
      `Błąd ma zmaleć z ${ppText(ERR1000_PP)} do ${ppGen(TARGET_ERR * 100)}, czyli ${krotnie(ERR1000_PP / (TARGET_ERR * 100))}. Błąd maleje jak pierwiastek z liczby punktów, więc punktów musi przybyć ${fmtNum(ERR1000_PP, 1)} × ${fmtNum(ERR1000_PP, 1)} = ${fmtNum(ERR1000_PP * ERR1000_PP, 2)} raza: ${fmtInt(FUNNEL_N[0])} × ${fmtNum(ERR1000_PP * ERR1000_PP, 2)} = ${fmtInt(NEED_ROUGH)}. Bez zaokrąglania ${fmtNum(ERR1000_PP, 1)} wychodzi ${fmtInt(NEED_EXACT)}, czyli ok. ${fmtInt(Math.round(NEED_EXACT / 100) * 100)} — to odpowiedź na pytanie z początku lekcji.\n\nPrzestroga: mały obszar wymaga dużo więcej losowania. Tunel zajmuje ${fmtNum(TUNNEL_P, 3)} obrysu. Żeby zmierzyć go z dokładnością ±${fmtPct(SMALL_REL)} jego objętości (± ${fmtNum(SMALL_REL * TUNNEL_P, 4)}), trzeba ok. ${punktow(Math.round(NEED_TUNNEL / 100) * 100)}. Arenie na taką samą dokładność (±${fmtPct(SMALL_REL)} jej objętości, ± ${fmtNum(SMALL_REL * ARENA_P, 3)}) wystarcza ok. ${punktow(Math.round(NEED_ARENA_SMALL / 100) * 100)} — ${krotnie(NEED_TUNNEL / NEED_ARENA_SMALL, 0)} mniej. Jak obniżyć ten koszt, pokaże lekcja 5.24.`,
    formulas: (s) => [
      {
        result: intTerm('potrzebne punkty (reguła)', NEED_ROUGH),
        expr: [
          intTerm('obecne punkty', FUNNEL_N[0]),
          '×',
          '(',
          term('obecny błąd (punkty procentowe)', ERR1000_PP, fmtNum(ERR1000_PP, 1)),
          '/',
          term('żądany błąd (punkty procentowe)', TARGET_ERR * 100, fmtNum(TARGET_ERR * 100, 1)),
          ')',
          '×',
          '(',
          term('obecny błąd', ERR1000_PP, fmtNum(ERR1000_PP, 1)),
          '/',
          term('żądany błąd', TARGET_ERR * 100, fmtNum(TARGET_ERR * 100, 1)),
          ')',
        ],
        note: `Krotność, o jaką ma zmaleć błąd, podniesiona do kwadratu.`,
      },
      { ...neededFormula(ARENA_P, TARGET_ERR, 'potrzebne punkty (dokładnie)', 3), note: `Ten sam rachunek bez zaokrąglania błędu przy ${punktachText(FUNNEL_N[0])}.` },
      reachFormula(ARENA_P, s.n7, `zasięg błędu przy ${fmtInt(s.n7)} punktach`, 'pomiar-0'),
      { ...neededFormula(TUNNEL_P, SMALL_REL * TUNNEL_P, `punkty dla Tunelu (±${fmtPct(SMALL_REL)} jego objętości)`, 4), note: 'Mały obszar: udział mały, ale żądany błąd jeszcze mniejszy.' },
    ],
    predict: predictPoints,
    controls: ['n'],
    apply: (s, env) => ({ ...s, phase: 'ile', n7: sliderN(env) }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.12: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (kryteria w tests/lessons/2.12.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_2_12 = 51;

const lesson: Lesson<State> = {
  id: '2.12',
  title: 'Gdzie trafi losowa sonda?',
  part: 2,
  level: 'rdzeń',
  requires: ['2.2', '2.1'],
  defaultSeed: DEFAULT_SEED_2_12,
  question: () =>
    `Silnik oświetlenia rozmieszcza sondy w losowych punktach wewnątrz obrysu Stacji — prostopadłościanu ${fmtInt(BOX_SIZE[0])} × ${fmtInt(BOX_SIZE[1])} × ${fmtInt(BOX_SIZE[2])} m. **Jaka część sond trafi do Areny, a jaka w pustą przestrzeń między strefami?** I jak zmierzyć objętość obszaru, dla którego nie znasz wzoru — na przykład zasięgu dwóch głośników w Arenie? **Ile losowych punktów trzeba, żeby błąd był poniżej ${ppGen(TARGET_ERR * 100)}?**`,
  params: [
    {
      id: 'n',
      label: 'Liczba punktów w każdym świecie',
      help: `Pas ${fmtNum(ARENA_P, 3)} ± ${fmtNum(TARGET_ERR, 3)}: ile z ${fmtInt(WORLDS)} światów mieści się w nim przy tej liczbie punktów.`,
      kind: 'slider',
      default: NEED_EXACT,
      values: N_SLIDER,
      format: (v) => fmtInt(v),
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
