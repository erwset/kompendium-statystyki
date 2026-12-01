/**
 * LEKCJA 2.1 „Co to znaczy 30% szans?" — prawdopodobieństwo jako częstość (rozdz. 4.1 planu).
 *
 * Układ plików lekcji:
 *   model.ts   — stałe przebiegu i czyste obliczenia (bez sceny i tekstów),
 *   scene.ts   — budowa obrazu: wykres, wieże, kolejka, układ dziesiątek,
 *   lesson.ts  — stan, sześć kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga.
 *
 * Stan to zwykłe dane: faza + surowe wyniki losowań (1 = przycięcie, 0 = gładko). Każda liczba
 * w tekstach, wzorach i podpisach jest liczona z tych surowych wyników albo ze stałych z model.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Env, LabelItem, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { binomialExactly, frequencyStandardError } from '../../stats/prob';
import { SPAWN_POINTS, ZONES, spawnChance, zoneById } from '../../world';
import {
  CHANCE,
  FUNNEL_AT,
  LONG_RUN,
  MILESTONES,
  MORE_ENTRIES,
  NARROWER,
  SPAWN_DRAWS,
  TEN,
  TENS,
  TENS_TOTAL,
  WORLDS,
  batchCounts,
  countHits,
  drawSpawns,
  drawWorlds,
  freqDigits,
  frequency,
  frequencyAt,
  mainWorld,
  spawnCounts,
  spreadAt,
  tally,
  widthDigits,
} from './model';
import {
  CAM_CHART,
  CAM_MAIN,
  CAM_STATION,
  CHART_MAIN,
  CHART_ZOOM,
  LANE_Z,
  QUEUE,
  SE_WORDS,
  TENS_LAYOUT,
  TUNNEL,
  chartActors,
  chartPos,
  clamp01,
  ease,
  entryDots,
  floorActor,
  krotnie,
  lerp,
  lerp3,
  lerpFrame,
  lista,
  mixBlocks,
  mniejNiz,
  przyciec,
  queueItems,
  runningLine,
  seCalc,
  seFormula,
  swiatow,
  tensPositions,
  tickFactor,
  towerItems,
  towerLabels,
  towerPlace,
  towerUnit,
  tunnelActor,
  wejsc,
  wejscGen,
  wejscLoc,
  type ChartFrame,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | 'jedno' | 'dziesiec' | 'dziesiatki' | 'duzo' | 'swiaty' | 'start';

export interface State {
  phase: Phase;
  /** Prawdziwa szansa przycięcia przy jednym wejściu. */
  chance: number;
  /** Świat 1: wyniki wejść, które już się odbyły (1 = przycięcie, 0 = gładko). */
  entries: Uint8Array;
  /** Krok 5: wszystkie światy (pierwszy to świat 1), każdy po LONG_RUN wejść. Wcześniej pusta lista. */
  worlds: Uint8Array[];
  /** Krok 6: numery punktów startowych (0…5) wylosowanych kolejnym awatarom. Wcześniej pusta. */
  spawns: Uint8Array;
}

/** Id predykcji — pod tymi kluczami w env.answers leżą odpowiedzi użytkownika (tylko do rysowania). */
export const PREDICT_TEN = '2.1-p-dziesiatka';
export const PREDICT_FUNNEL = '2.1-p-lejek';

/** Strefa, o którą pytamy w kroku 6. */
const START_ZONE = zoneById('hol');

function setup(): State {
  return { phase: 'pytanie', chance: CHANCE, entries: new Uint8Array(0), worlds: [], spawns: new Uint8Array(0) };
}

const razy = (n: number): string => `${fmtInt(n)} ${plural(n, 'raz', 'razy', 'razy')}`;

// ───────────────────────────── obraz: scena z wieżami ─────────────────────────────

interface MainOptions {
  entries: Uint8Array;
  /** Tyle wejść jest już policzonych (wieże, wykres, podpisy). */
  shown: number;
  chance: number;
  caption: string;
  /** Kulki awatarów — gdy trzeba je narysować inaczej niż „wieże + kolejka" (animacja). */
  avatars?: BlockItem[];
  /** Zaznacz na wykresie częstość po 100, 1 000 i 10 000 wejściach. */
  milestones?: boolean;
  /** Krycie Tunelu (animacja pojawiania się). */
  tunnelOpacity?: number;
  /** Tytuł osi pionowej, gdy ma być inny niż domyślny („częstość przycięć”). */
  fTitle?: string;
}

/** Tytuł osi pionowej w krokach 1–2, zanim padnie słowo „częstość” (krótki, żeby nie wyszedł poza kadr). */
const PLAIN_F_TITLE = 'część wejść z przycięciem';

function mainScene(o: MainOptions): SceneSpec {
  const n = o.shown;
  const hits = countHits(o.entries, n);
  const labels: LabelItem[] = [];
  const dots = entryDots(CHART_MAIN, o.entries, n);
  if (o.milestones) {
    for (const m of MILESTONES) {
      if (m > n) continue;
      const f = frequencyAt(o.entries, m);
      const p = chartPos(CHART_MAIN, m, f, 0.1);
      dots.push({ key: `m${m}`, pos: p, size: 0.32, color: 'ink', tags: [`po-${m}`], info: `po ${wejscLoc(m)}: częstość ${fmtFixed(f, freqDigits(m))}` });
      labels.push({ key: `m${m}`, pos: [p[0], p[1] + 0.28, p[2]], text: fmtFixed(f, freqDigits(m)), style: 'value', color: 'orange', anchor: 'bottom', tags: [`po-${m}`] });
    }
  }
  // bieżąca częstość na końcu linii — pomijana, gdy zasłaniałaby podpis zaznaczonego punktu
  const tipX = n >= 1 ? chartPos(CHART_MAIN, n, 0)[0] : 0;
  const crowded = !!o.milestones && MILESTONES.some((m) => m <= n && Math.abs(chartPos(CHART_MAIN, m, 0)[0] - tipX) < 1.8);
  if (n >= 1 && !crowded) {
    const f = frequency(hits, n);
    const p = chartPos(CHART_MAIN, n, f, 0.1);
    labels.push({ key: 'teraz', pos: [p[0], p[1] + 0.28, p[2]], text: fmtFixed(f, freqDigits(n)), style: 'value', color: 'orange', anchor: 'bottom', tags: ['czestosc'] });
  }
  const line: LineSeries = { key: 'swiat-0', points: runningLine(CHART_MAIN, o.entries, n), color: 'orange', width: 3, tags: ['czestosc', 'swiaty'] };
  return {
    camera: CAM_MAIN,
    actors: [
      floorActor(),
      tunnelActor(o.tunnelOpacity ?? 1),
      { kind: 'blocks', id: 'awatary', shape: 'sphere', items: o.avatars ?? [...towerItems(o.entries, n), ...queueItems(n)] },
      { kind: 'labels', id: 'podpisy', items: towerLabels(hits, n) },
      ...chartActors(CHART_MAIN, { series: [line], labels, dots }, { chance: o.chance, fTitle: o.fTitle }),
    ],
    caption: o.caption,
  };
}

// ───────────────────────────── obraz: trzydzieści dziesiątek ─────────────────────────────

interface TensInfo {
  counts: number[];
  min: number;
  max: number;
}

function tensInfo(s: State): TensInfo {
  const counts = batchCounts(s.entries, TEN);
  return { counts, min: Math.min(...counts), max: Math.max(...counts) };
}

function tenTags(info: TensInfo, col: number): string[] {
  const tags = [`dz-${col}`];
  if (info.counts[col] === info.min) tags.push('dz-min');
  if (info.counts[col] === info.max) tags.push('dz-max');
  return tags;
}

/** Kulki wszystkich wejść w układzie dziesiątek. */
function tensItems(s: State, info: TensInfo): BlockItem[] {
  const pos = tensPositions(s.entries, s.entries.length, TEN);
  const out: BlockItem[] = [];
  for (let i = 0; i < pos.length; i++) {
    const col = Math.floor(i / TEN);
    const isHit = s.entries[i] === 1;
    out.push({
      key: `e${i}`,
      pos: pos[i],
      size: TENS_LAYOUT.size,
      color: isHit ? 'orange' : 'blue',
      tags: ['wszystkie', isHit ? 'przyciecie' : 'gladko', ...tenTags(info, col)],
      info: `dziesiątka ${fmtInt(col + 1)}, wejście ${fmtInt(i + 1)}: ${isHit ? 'przycięcie' : 'gładko'}`,
    });
  }
  return out;
}

const tenX = (col: number): number => TENS_LAYOUT.x0 + col * TENS_LAYOUT.pitch;
const TEN_TOP = TENS_LAYOUT.size / 2 + (TEN - 1) * TENS_LAYOUT.rise + TENS_LAYOUT.size / 2;

/**
 * Scena kroku 3. `landed` — ile dziesiątek już stoi (animacja); `avatars` — kulki narysowane inaczej.
 * Przewidywanie użytkownika (jeśli jest) pojawia się nad drugą dziesiątką — to o nią pytaliśmy.
 */
function tensScene(s: State, env: Env, landed: number = TENS, avatars?: BlockItem[]): SceneSpec {
  const info = tensInfo(s);
  const shown = landed * TEN;
  const hits = countHits(s.entries, shown);
  const labels: LabelItem[] = [];
  for (let col = 0; col < landed; col++) {
    const extreme = info.counts[col] === info.min || info.counts[col] === info.max;
    labels.push({
      key: `dz${col}`,
      pos: [tenX(col), 0.02, LANE_Z + 0.8],
      text: fmtInt(info.counts[col]),
      style: extreme && landed === TENS ? 'value' : 'normal',
      tags: tenTags(info, col),
    });
  }
  const guess = env.answers[PREDICT_TEN];
  if (landed >= 2) {
    labels.push({
      key: 'typ',
      pos: [tenX(1), TEN_TOP + 0.2, LANE_Z],
      text: typeof guess === 'number' ? `typ: ${fmtInt(guess)}, wyszło: ${fmtInt(info.counts[1])}` : 'druga dziesiątka',
      style: 'muted',
      anchor: 'bottom',
      color: 'accent',
      tags: ['dz-1'],
    });
  }
  const chartLabels: LabelItem[] = [];
  if (shown >= 1) {
    const f = frequency(hits, shown);
    const p = chartPos(CHART_MAIN, shown, f, 0.1);
    chartLabels.push({ key: 'teraz', pos: [p[0], p[1] + 0.28, p[2]], text: fmtFixed(f, freqDigits(shown)), style: 'value', color: 'orange', anchor: 'bottom', tags: ['czestosc'] });
  }
  const line: LineSeries = { key: 'swiat-0', points: runningLine(CHART_MAIN, s.entries, shown), color: 'orange', width: 3, tags: ['czestosc', 'swiaty'] };
  const actors: ActorSpec[] = [
    floorActor(),
    { kind: 'blocks', id: 'awatary', shape: 'sphere', items: avatars ?? tensItems(s, info) },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  if (landed >= 2) {
    actors.push({
      kind: 'plane',
      id: 'ramka-typu',
      center: [tenX(1), TEN_TOP / 2, LANE_Z - 0.3],
      size: [TENS_LAYOUT.pitch * 0.96, TEN_TOP + 0.1],
      normal: 'z',
      color: 'accent',
      opacity: 0.16,
      outline: true,
      tags: ['dz-1'],
    });
  }
  actors.push(...chartActors(CHART_MAIN, { series: [line], labels: chartLabels, dots: [] }, { chance: s.chance }));
  return {
    camera: CAM_MAIN,
    actors,
    caption: `Każda kolumna to ${fmtInt(TEN)} kolejnych wejść, przycięcia na dole. Liczba pod kolumną: ile było przycięć. Ramka: dziesiątka, o którą pytaliśmy.`,
  };
}

// ───────────────────────────── obraz: dwadzieścia światów ─────────────────────────────

interface FunnelOptions {
  frame: ChartFrame;
  /** Dotąd narysowane są linie światów 2…20 (świat 1 zawsze w całości). */
  upTo: number;
}

function funnelActors(s: State, o: FunnelOptions): ActorSpec[] {
  const series: LineSeries[] = [];
  s.worlds.forEach((w, k) => {
    if (k === 0) return;
    const points = runningLine(o.frame, w, o.upTo);
    if (points.length === 0) return;
    series.push({ key: `swiat-${k}`, points, color: 'orange', width: 1.5, opacity: 0.5, tags: ['swiaty'] });
  });
  const labels: LabelItem[] = [];
  for (const n of FUNNEL_AT) {
    if (n > o.upTo || s.worlds.length < 2) continue;
    const sp = spreadAt(s.worlds, n);
    const top = chartPos(o.frame, n, sp.max, 0.08);
    series.push({ key: `lejek-${n}`, points: [chartPos(o.frame, n, sp.min, 0.08), top], color: 'accent', width: 4, tags: [`lejek-${n}`] });
    labels.push({ key: `lejek-${n}`, pos: [top[0], top[1] + 0.25, top[2]], text: fmtFixed(sp.width, widthDigits(n)), style: 'value', color: 'accent', anchor: 'bottom', tags: [`lejek-${n}`] });
  }
  // świat 1 na wierzchu
  series.push({ key: 'swiat-0', points: runningLine(o.frame, s.entries, s.entries.length), color: 'orange', width: 3, tags: ['czestosc', 'swiaty'] });
  return chartActors(o.frame, { series, labels, dots: [] }, { chance: s.chance });
}

function funnelScene(s: State): SceneSpec {
  return {
    camera: CAM_CHART,
    actors: funnelActors(s, { frame: CHART_ZOOM, upTo: LONG_RUN }),
    caption: `${swiatow(s.worlds.length)}, w każdym ${wejsc(LONG_RUN)}. Gruba linia: świat 1. Fioletowe kreski: szerokość lejka, od najniższej do najwyższej linii. Wykres powiększony: częstości od ${fmtNum(CHART_ZOOM.fDomain[0])} do ${fmtNum(CHART_ZOOM.fDomain[1])}.`,
  };
}

// ───────────────────────────── obraz: plan Stacji ─────────────────────────────

const BAR_UNIT = 3.2 / (SPAWN_DRAWS / SPAWN_POINTS.length);

function stationScene(s: State): SceneSpec {
  const counts = spawnCounts(s.spawns);
  const actors: ActorSpec[] = [];
  const names: LabelItem[] = [];
  for (const zone of ZONES) {
    const isStart = zone.id === START_ZONE.id;
    actors.push({
      kind: 'plane',
      id: `strefa-${zone.id}`,
      center: [zone.center[0], 0.01, zone.center[2]],
      size: [zone.size[0] - 0.12, zone.size[2] - 0.12],
      normal: 'y',
      color: isStart ? 'accent' : 'neutral',
      opacity: isStart ? 0.24 : 0.14,
      outline: true,
      tags: isStart ? ['strefa-start'] : undefined,
    });
    // nazwa w bliższym lewym rogu strefy — z dala od słupków; w wąskiej strefie pośrodku
    const narrow = zone.size[0] < 3;
    names.push({
      key: `nazwa-${zone.id}`,
      pos: [narrow ? zone.center[0] : zone.center[0] - zone.size[0] / 2 + 0.35, 0.05, zone.center[2] + zone.size[2] / 2 - 0.7],
      text: zone.name,
      style: isStart ? 'title' : 'muted',
      color: isStart ? 'accent' : undefined,
      anchor: narrow ? 'center' : 'left',
      tags: isStart ? ['strefa-start'] : undefined,
    });
  }
  const markers: BlockItem[] = [];
  const bars: BlockItem[] = [];
  const barLabels: LabelItem[] = [];
  SPAWN_POINTS.forEach((sp, k) => {
    const inZone = sp.zone === START_ZONE.id;
    const zoneName = zoneById(sp.zone).name;
    markers.push({
      key: sp.id,
      pos: [sp.pos[0], 0.08, sp.pos[2]],
      size: [1.3, 0.16, 1.3],
      color: inZone ? 'accent' : 'neutral',
      tags: inZone ? ['start', 'start-pasuje'] : ['start'],
      info: `punkt startowy ${fmtInt(k + 1)} (${zoneName})`,
    });
    const height = counts[k] * BAR_UNIT;
    if (counts[k] > 0) {
      bars.push({
        key: sp.id,
        pos: [sp.pos[0], 0.16 + height / 2, sp.pos[2]],
        size: [0.7, height, 0.7],
        color: inZone ? 'accent' : 'neutral',
        tags: inZone ? ['awatary', 'awatary-pasuja'] : ['awatary'],
        info: `${fmtInt(counts[k])} z ${fmtInt(s.spawns.length)} awatarów wystartowało w punkcie ${fmtInt(k + 1)} (${zoneName})`,
      });
    }
    barLabels.push({
      key: `ile-${sp.id}`,
      pos: [sp.pos[0], 0.16 + height + 0.3, sp.pos[2]],
      text: fmtInt(counts[k]),
      style: 'value',
      anchor: 'bottom',
      color: inZone ? 'accent' : undefined,
      tags: inZone ? ['awatary', 'awatary-pasuja'] : ['awatary'],
    });
  });
  actors.push(
    { kind: 'blocks', id: 'punkty-startowe', shape: 'cylinder', items: markers },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'labels', id: 'podpisy', items: [...names, ...barLabels] },
  );
  return {
    camera: CAM_STATION,
    actors,
    caption: `Plan Stacji z góry. Krążki: ${fmtInt(SPAWN_POINTS.length)} punktów startowych, fioletowe leżą w strefie ${START_ZONE.name}. Słupek nad krążkiem: ilu z ${fmtInt(s.spawns.length)} awatarów tam wystartowało.`,
    transition: { duration: 0.9 },
  };
}

// ───────────────────────────── obraz dla dowolnego stanu ─────────────────────────────

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return mainScene({
        entries: s.entries,
        shown: 0,
        chance: s.chance,
        fTitle: PLAIN_F_TITLE,
        caption: 'Szare kulki to awatary czekające na wejście do Tunelu. Z tyłu pusty wykres: przerywana linia to obiecana szansa przycięcia.',
      });
    case 'jedno':
      return mainScene({
        entries: s.entries,
        shown: s.entries.length,
        chance: s.chance,
        fTitle: PLAIN_F_TITLE,
        caption: 'Pierwszy awatar przeszedł przez Tunel i stanął na swojej wieży. Kropka na wykresie: jaka część wejść miała przycięcie po tym jednym wejściu.',
      });
    case 'dziesiec':
      return mainScene({
        entries: s.entries,
        shown: s.entries.length,
        chance: s.chance,
        caption: 'Dwie wieże: pomarańczowa zbiera wejścia z przycięciem, niebieska — gładkie. Każda kropka na wykresie to częstość przycięć po kolejnym wejściu.',
      });
    case 'dziesiatki':
      return tensScene(s, env);
    case 'duzo':
      return mainScene({
        entries: s.entries,
        shown: s.entries.length,
        chance: s.chance,
        milestones: true,
        caption: `Wieże po ${wejscLoc(s.entries.length)}. Kropki z liczbami na wykresie: częstość po ${MILESTONES.map((m) => fmtInt(m)).join(', ')} wejściach.`,
      });
    case 'swiaty':
      return funnelScene(s);
    case 'start':
      return stationScene(s);
  }
}

// ───────────────────────────── animacje kroków ─────────────────────────────

/** Na ile „okienek czasu" rozciąga się droga jednego awatara (większe = awatary bardziej zachodzą na siebie). */
const ENTRY_SPAN = 1.9;
/** Ułamek drogi, w którym awatar wychodzi z Tunelu; kolor (wynik) widać tuż przedtem. */
const EXIT_AT = 0.42;
const REVEAL_AT = 0.3;

/** Kroki 1 i 2: awatary po kolei wchodzą do Tunelu, wychodzą z kolorem i lecą na wieżę. */
function entriesFrame(prev: State, next: State, t: number, captionOf: (exited: number) => string): SceneSpec {
  const a = prev.entries.length;
  const b = next.entries.length;
  const e = next.entries;
  const clock = t * (b - a + ENTRY_SPAN - 1);
  const advanced = Math.min(Math.max(clock, 0), b - a);
  const settled = towerItems(e, b, b);
  const avatars: BlockItem[] = settled.slice(0, a);
  let exited = a;
  const exitPoint: [number, number, number] = [TUNNEL.x1 + 0.35, QUEUE.size / 2, LANE_Z];
  for (let i = a; i < b; i++) {
    const u = (clock - (i - a)) / ENTRY_SPAN;
    if (u <= 0) break; // ten i dalsze stoją jeszcze w kolejce
    if (u >= 1) {
      avatars.push(settled[i]);
      exited += 1;
      continue;
    }
    const final = settled[i];
    const place = towerPlace(e, i, b);
    let pos: [number, number, number];
    let size = QUEUE.size;
    if (u < EXIT_AT) {
      pos = [lerp(QUEUE.headX, exitPoint[0], u / EXIT_AT), QUEUE.size / 2, LANE_Z];
    } else {
      exited += 1;
      const p = ease((u - EXIT_AT) / (1 - EXIT_AT));
      pos = lerp3(exitPoint, place.pos, p);
      pos[1] += Math.sin(Math.PI * p) * 1.5;
      size = lerp(QUEUE.size, place.size, p);
    }
    avatars.push({ ...final, pos, size, color: u >= REVEAL_AT ? final.color : 'neutral' });
  }
  avatars.push(...queueItems(a, advanced));
  // kroki 1–2: słowo „częstość” pada dopiero w tekście kroku 2, więc w trakcie animacji oś ma jeszcze opis potoczny
  return mainScene({ entries: e, shown: exited, chance: next.chance, avatars, caption: captionOf(exited), fTitle: PLAIN_F_TITLE });
}

/** Krok 3: pierwsza dziesiątka przenosi się z wież do kolumny, potem kolejne dziesiątki spadają na miejsca. */
function tensFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const MOVE = 0.14;
  const info = tensInfo(next);
  const target = tensItems(next, info);
  const first = target.slice(0, TEN);
  const p1 = ease(clamp01(t / MOVE));
  const avatars = mixBlocks([...towerItems(prev.entries, TEN), ...queueItems(TEN)], first, p1);
  let landed = 1;
  if (t > MOVE) {
    const DROP = 0.1;
    for (let col = 1; col < TENS; col++) {
      const start = MOVE + ((col - 1) / (TENS - 2)) * (1 - MOVE - DROP);
      const q = clamp01((t - start) / DROP);
      if (q <= 0) break;
      if (q >= 1) landed += 1;
      const fall = (1 - ease(q)) * 3;
      for (let i = col * TEN; i < (col + 1) * TEN; i++) {
        const it = target[i];
        avatars.push({ ...it, pos: [it.pos[0], it.pos[1] + fall, it.pos[2]], opacity: ease(q) });
      }
    }
  }
  const spec = tensScene(next, env, landed, avatars);
  if (p1 < 1) {
    // Tunel i podpisy wież znikają, zanim pierwsza dziesiątka dojedzie na miejsce
    spec.actors.splice(1, 0, tunnelActor(1 - p1));
  }
  return { ...spec, caption: `Wpuszczamy dziesiątkę za dziesiątką: stoi ich już ${fmtInt(landed)} z ${fmtInt(TENS)}.` };
}

/** Krok 4: kulki wracają na wieże, potem liczba wejść rośnie (w równym tempie na skali logarytmicznej). */
function longFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const MOVE = 0.14;
  const a = prev.entries.length;
  const b = next.entries.length;
  if (t < MOVE) {
    const p = ease(t / MOVE);
    const from = tensItems(prev, tensInfo(prev));
    const to = [...towerItems(next.entries, a), ...queueItems(a)];
    return mainScene({
      entries: next.entries,
      shown: a,
      chance: next.chance,
      milestones: true,
      avatars: mixBlocks(from, to, p),
      tunnelOpacity: p,
      caption: 'Kulki wracają na wieże: pomarańczowe na lewą, niebieskie na prawą.',
    });
  }
  const q = (t - MOVE) / (1 - MOVE);
  const n = Math.min(b, Math.max(a, Math.round(a * Math.pow(b / a, q))));
  return mainScene({
    entries: next.entries,
    shown: n,
    chance: next.chance,
    milestones: true,
    caption: `Wejść przybywa coraz szybciej: jest ich już ${fmtInt(n)}. Linia częstości przestaje skakać.`,
  });
}

function lerpCamera(a: CameraSpec, b: CameraSpec, p: number): CameraSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  return {
    mode: b.mode,
    position: lerp3(a.position, b.position, p),
    target: lerp3(a.target, b.target, p),
    fov: lerp(a.fov ?? 40, b.fov ?? 40, p),
    viewWidth: lerp(a.viewWidth ?? 24, b.viewWidth ?? 24, p),
  };
}

/** Krok 5: wykres powiększa się i zajmuje scenę, potem linie pozostałych światów rosną od lewej do prawej. */
function funnelFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const ZOOM = 0.24;
  if (t < ZOOM) {
    const p = ease(t / ZOOM);
    const frame = lerpFrame(CHART_MAIN, CHART_ZOOM, p);
    const fade = 1 - p;
    const n = prev.entries.length;
    const avatars = [...towerItems(prev.entries, n), ...queueItems(n)].map((it) => ({ ...it, opacity: (it.opacity ?? 1) * fade }));
    return {
      camera: lerpCamera(CAM_MAIN, CAM_CHART, p),
      actors: [
        floorActor(fade),
        tunnelActor(fade),
        { kind: 'blocks', id: 'awatary', shape: 'sphere', items: avatars },
        ...funnelActors(next, { frame, upTo: 0 }),
      ],
      caption: 'Wykres rośnie i powiększa okolice obiecanej szansy. Linia to dalej świat 1.',
    };
  }
  const q = (t - ZOOM) / (1 - ZOOM);
  const from = CHART_ZOOM.nDomain[0];
  const upTo = Math.min(LONG_RUN, Math.round(from * Math.pow(LONG_RUN / from, q)));
  return {
    camera: CAM_CHART,
    actors: funnelActors(next, { frame: CHART_ZOOM, upTo }),
    caption: `Pozostałe światy dobiegają do ${wejscGen(upTo)}. Wiązka linii zwęża się jak lejek.`,
  };
}

// ───────────────────────────── wzory ─────────────────────────────

/** częstość = liczba wejść z przycięciem / liczba wszystkich wejść — dla pierwszych n wejść świata 1. */
function frequencyFormula(s: State, n: number, name: string, tag?: string): LiveFormula {
  const hits = countHits(s.entries, n);
  const f = frequency(hits, n);
  const whole = n === s.entries.length;
  return {
    result: { label: name, value: f, text: fmtFixed(f, freqDigits(n)), tag: tag ?? 'czestosc' },
    expr: [
      { label: whole ? 'liczba wejść z przycięciem' : `przycięcia w pierwszych ${fmtInt(n)} wejściach`, value: hits, text: fmtInt(hits), tag: whole ? 'przyciecie' : tag },
      '/',
      { label: whole ? 'liczba wszystkich wejść' : 'liczba tych wejść', value: n, text: fmtInt(n), tag: whole ? 'wszystkie' : tag },
    ],
  };
}

function widthFormula(s: State, n: number): LiveFormula {
  const sp = spreadAt(s.worlds, n);
  const tag = `lejek-${n}`;
  // tyle miejsc, żeby odejmowanie zgadzało się co do cyfry (przy 400 wejściach częstości to wielokrotności 0,0025)
  const d = widthDigits(n);
  return {
    result: { label: `szerokość lejka przy ${fmtInt(n)} wejściach`, value: sp.width, text: fmtFixed(sp.width, d), tag },
    expr: [
      { label: 'największa częstość wśród światów', value: sp.max, text: fmtFixed(sp.max, d), tag },
      '−',
      { label: 'najmniejsza częstość wśród światów', value: sp.min, text: fmtFixed(sp.min, d), tag },
    ],
  };
}

/** Ile razy lejek jest węższy przy `to` wejściach niż przy `from`. */
function narrowing(s: State, from: number, to: number): number {
  return spreadAt(s.worlds, from).width / spreadAt(s.worlds, to).width;
}

// ───────────────────────────── predykcje ─────────────────────────────

/** Najbardziej prawdopodobna liczba przycięć w dziesiątce: szansa × liczba wejść. */
const EXPECTED_IN_TEN = Math.round(CHANCE * TEN);

const predictTen: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TEN,
  title: 'następna dziesiątka',
  prompt: `W kolejce stoi następnych ${fmtInt(TEN)} awatarów. Tunel jest ten sam, szansa przycięcia też: ${fmtPct(CHANCE)}.\n\n**Ile z tych ${fmtInt(TEN)} wejść będzie miało przycięcie?** Ustaw jedną liczbę — tę, na którą byś postawił.`,
  input: { type: 'slider', min: 0, max: TEN, step: 1, format: (v) => przyciec(v) },
  hints: [
    `Policz, ile przycięć „przypada” na ${fmtInt(TEN)} wejść przy szansie ${fmtPct(CHANCE)}. Potem zapytaj sam siebie: czy los musi się tego trzymać w każdej dziesiątce?`,
    `${fmtPct(CHANCE)} z ${fmtInt(TEN)} wejść to ${fmtNum(CHANCE)} × ${fmtInt(TEN)} = ${fmtInt(EXPECTED_IN_TEN)}. To najbardziej prawdopodobny pojedynczy wynik, ale nie jedyny możliwy: pierwsza dziesiątka też nie musiała dać ${fmtInt(EXPECTED_IN_TEN)}.`,
    `Najlepszy typ to ${fmtInt(EXPECTED_IN_TEN)}. Mimo to wynik ${fmtInt(EXPECTED_IN_TEN)} wypada tylko w około ${fmtPct(binomialExactly(EXPECTED_IN_TEN, TEN, CHANCE))} dziesiątek. W pozostałych wychodzi coś innego — najczęściej ${fmtInt(EXPECTED_IN_TEN - 1)} albo ${fmtInt(EXPECTED_IN_TEN + 1)}.`,
  ],
  explanation: `Pojedynczej dziesiątki nie da się przewidzieć co do sztuki — nawet znając szansę dokładnie. Przewidzieć da się tylko to, jak często który wynik pojawia się w wielu dziesiątkach.`,
  reveal(answer, state) {
    const s = state as State;
    const counts = batchCounts(s.entries, TEN);
    const truth = counts[1];
    const guess = Math.round(Number(answer));
    const miss = Math.abs(guess - truth);
    const seen = tally(counts, TEN);
    const pBest = binomialExactly(EXPECTED_IN_TEN, TEN, s.chance);
    const guessSeen = seen[guess] ?? 0;
    // wszystkie wyniki, które padły najwięcej razy (bywa remis)
    const top = Math.max(...seen);
    const tops = seen.map((c, v) => (c === top ? v : -1)).filter((v) => v >= 0);
    const others = tops.filter((v) => v !== guess);
    const wyniki = (list: number[]): string => `${list.length === 1 ? 'padał wynik' : 'padały wyniki'} ${lista(list)}`;
    const base = `W ${fmtInt(counts.length)} dziesiątkach na scenie wynik ${fmtInt(guess)} padł ${razy(guessSeen)}`;
    let onScene: string;
    if (guessSeen === top && others.length === 0) onScene = `${base} — częściej niż każdy inny.`;
    else if (guessSeen === top) onScene = `${base} — najczęściej, na równi z ${lista(others)}.`;
    else onScene = `${base}, a najczęściej ${wyniki(tops)}: ${tops.length === 1 ? '' : 'po '}${razy(top)}.`;
    // gdy na scenie wygrał inny wynik niż najbardziej prawdopodobny — powiedz wprost, że to los
    const luck = tops.includes(EXPECTED_IN_TEN)
      ? ''
      : ` Że na scenie częściej ${wyniki(tops)} niż ${fmtInt(EXPECTED_IN_TEN)}, to znów przypadek: ${fmtInt(counts.length)} dziesiątek to wciąż mała [[próba]] (sample).`;
    const own =
      guess === EXPECTED_IN_TEN
        ? `Twój typ był najlepszy z możliwych: ${fmtInt(EXPECTED_IN_TEN)} to wynik najbardziej prawdopodobny. A jednak trafia tylko w około ${fmtPct(pBest)} dziesiątek — częściej wychodzi coś innego.`
        : `Najlepszy możliwy typ to ${fmtInt(EXPECTED_IN_TEN)} (${fmtNum(s.chance)} × ${fmtInt(TEN)}), ale nawet on trafia tylko w około ${fmtPct(pBest)} dziesiątek.`;
    return {
      truthText: `${przyciec(truth)} w drugiej dziesiątce`,
      verdict: miss === 0 ? 'trafione' : miss === 1 ? 'blisko' : 'daleko',
      comment: `${onScene} ${own}${luck}`,
    };
  },
  samples: { correct: 4, wrong: 9 },
};

/** Rachunek bez losowania: typowy rozrzut częstości przy dwóch pierwszych miejscach pomiaru lejka. */
function seComparison(chance: number): string {
  const [n1, n2] = FUNNEL_AT;
  const ratio = frequencyStandardError(chance, n1) / frequencyStandardError(chance, n2);
  return `Przy ${wejscLoc(n1)}: ${seCalc(chance, n1)}. Przy ${wejscLoc(n2)}: ${seCalc(chance, n2)} — równo ${krotnie(ratio)} mniej.`;
}

const predictFunnel: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_FUNNEL,
  title: `${fmtInt(NARROWER)} razy węższy lejek`,
  prompt: `Za chwilę puścimy ten sam Tunel ${fmtInt(WORLDS)} razy od nowa: ${fmtInt(WORLDS)} „światów”, w każdym ${wejsc(LONG_RUN)} i ta sama szansa ${fmtPct(CHANCE)}. Linie częstości utworzą wiązkę, która zwęża się jak lejek.\n\nZmierz w myślach szerokość lejka przy jakiejś liczbie wejść. **Ile razy więcej wejść trzeba, żeby lejek był ${fmtInt(NARROWER)} razy węższy?**`,
  input: { type: 'number', min: 1, max: 1000, step: 1, unit: 'razy' },
  hints: [
    `Odruch podpowiada: ${fmtInt(NARROWER)} razy więcej danych, ${fmtInt(NARROWER)} razy dokładniej. Gdyby tak było, po ${wejscLoc(LONG_RUN)} częstość leżałaby ${fmtInt(LONG_RUN / MILESTONES[0])} razy bliżej obietnicy niż po ${fmtInt(MILESTONES[0])}. Sprawdź to na wykresie: odczytaj liczby przy kropkach po ${fmtInt(MILESTONES[0])} i po ${wejscLoc(LONG_RUN)} i policz, jak daleko każda leży od ${fmtFixed(CHANCE, 2)}. To tylko jedna linia, więc wynik jest orientacyjny — ale zwykle wychodzi dużo mniej niż ${fmtInt(LONG_RUN / MILESTONES[0])} razy.`,
    `Rozrzut maleje wolniej, niż przybywa wejść. Żeby zmniejszyć go ${fmtInt(NARROWER)} razy, trzeba zwiększyć liczbę wejść więcej niż ${fmtInt(NARROWER)} razy.`,
    `typowy rozrzut częstości = ${SE_WORDS}. ${seComparison(CHANCE)} Liczba wejść stoi pod pierwiastkiem, więc żeby rozrzut zmalał ${fmtInt(NARROWER)} razy, wejść musi być ${fmtInt(NARROWER)} × ${fmtInt(NARROWER)} = ${fmtInt(MORE_ENTRIES)} razy więcej.`,
  ],
  explanation: `Dokładność kosztuje coraz więcej: żeby zmniejszyć rozrzut ${fmtInt(NARROWER)} razy, trzeba ${fmtInt(MORE_ENTRIES)} razy więcej wejść, a żeby zmniejszyć go ${fmtInt(TEN)} razy — ${fmtInt(TEN * TEN)} razy więcej. Miarą tego rozrzutu jest [[błąd standardowy]] (standard error; lekcja 6.2); ta sama reguła wróci przy pytaniu, ile danych trzeba zebrać (lekcja 5.20).`,
  reveal(answer, state) {
    const s = state as State;
    const guess = Number(answer);
    const [n1, n2] = FUNNEL_AT;
    const w1 = spreadAt(s.worlds, n1).width;
    const w2 = spreadAt(s.worlds, n2).width;
    const measured = `W tym przebiegu lejek ma przy ${fmtInt(n1)} wejściach szerokość ${fmtFixed(w1, widthDigits(n1))}, a przy ${fmtInt(n2)} wejściach (${fmtInt(n2 / n1)} razy więcej) — ${fmtFixed(w2, widthDigits(n2))}, czyli ${mniejNiz(w1 / w2)} przy ${fmtInt(n1)}. To pomiar z dwóch skrajnych linii z ${fmtInt(s.worlds.length)}, więc w jednym przebiegu bywa daleko od ${fmtInt(NARROWER)}; średnio z wielu przebiegów wychodzi około ${fmtInt(NARROWER)}. Rachunek bez losowania (ostatni wzór pod sceną): typowy rozrzut częstości przy ${wejscLoc(n1)} to ${fmtFixed(frequencyStandardError(s.chance, n1), 3)}, przy ${fmtInt(n2)} — ${fmtFixed(frequencyStandardError(s.chance, n2), 3)}, równo ${krotnie(frequencyStandardError(s.chance, n1) / frequencyStandardError(s.chance, n2))} mniej.`;
    let own = '';
    if (guess === NARROWER) {
      own = ` ${fmtInt(NARROWER)} razy więcej wejść zwęża lejek tylko około ${krotnie(Math.sqrt(NARROWER))} (pierwiastek z ${fmtInt(NARROWER)}).`;
    } else if (guess > MORE_ENTRIES) {
      own = ` Przy ${fmtInt(guess)} razy większej liczbie wejść lejek byłby węższy około ${krotnie(Math.sqrt(guess))} — więcej, niż trzeba.`;
    } else if (guess < NARROWER) {
      own = ' Bez dodatkowych wejść lejek się nie zwęzi.';
    }
    return {
      truthText: `${fmtInt(MORE_ENTRIES)} razy więcej wejść`,
      verdict: guess === MORE_ENTRIES ? 'trafione' : guess > NARROWER && guess < MORE_ENTRIES * 2 ? 'blisko' : 'daleko',
      comment: measured + own,
    };
  },
  samples: { correct: MORE_ENTRIES, wrong: NARROWER },
};

// ───────────────────────────── kroki ─────────────────────────────

/** Ile razy więcej wejść oznacza każda następna kreska osi poziomej wykresu głównego (z samych kresek). */
const AXIS_FACTOR = tickFactor(CHART_MAIN.nDomain);

const steps: Array<Step<State>> = [
  {
    id: 'jedno',
    title: 'Jedno wejście',
    what: (s) => {
      const hit = s.entries[0] === 1;
      return `Wpuszczamy do Tunelu jednego awatara. Wyszedł **${hit ? 'pomarańczowy' : 'niebieski'}**: ${hit ? 'obraz się przyciął' : 'przeszedł gładko'}. Staje na swojej wieży, a na wykresie z tyłu pojawia się pierwsza kropka — na wysokości ${fmtInt(hit ? 1 : 0)}, bo z przycięciem jest na razie ${fmtInt(hit ? 1 : 0)} z ${fmtInt(1)} wejścia.`;
    },
    why: (s) =>
      `Jedno wejście kończy się na jeden z dwóch sposobów: przycięcie albo gładko. Nie istnieje wynik „${fmtPct(s.chance)} przycięcia”. Te ${fmtPct(s.chance)} nie opisują więc pojedynczego wejścia, tylko skłonność Tunelu — a skłonność widać dopiero wtedy, gdy wejść jest dużo. Dlatego wpuszczamy następne.`,
    apply: (s, env) => ({ ...s, phase: 'jedno', entries: mainWorld(env, 1, s.chance) }),
    animate: {
      lead: 'Wpuszczamy do Tunelu jednego awatara. Patrz, w jakim kolorze wyjdzie i gdzie na wykresie stanie pierwsza kropka.',
      duration: 2.6,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : entriesFrame(prev, next, t, () => 'Awatar wchodzi do Tunelu. Kolor, w jakim wyjdzie, to wynik wejścia.')),
    },
  },
  {
    id: 'dziesiec',
    title: wejsc(TEN),
    what: (s) =>
      `Wpuszczamy kolejnych ${fmtInt(TEN - 1)} awatarów — razem jest ich ${fmtInt(s.entries.length)}. Każdy staje na wieży swojego koloru. Po każdym wejściu wykres dostaje kropkę: jaka część dotychczasowych wejść miała przycięcie. Pomarańczowa kropka (przycięcie) podnosi linię, niebieska (gładko) ją opuszcza — chyba że linia leży już na zerze, bo niżej się nie da.`,
    why: (s) => {
      const hits = countHits(s.entries);
      const f = frequency(hits, s.entries.length);
      const same = fmtFixed(f, 2) === fmtFixed(s.chance, 2);
      return `Skłonności nie widać wprost — widać tylko wyniki wejść. Dlatego liczymy z nich [[częstość]] (relative frequency): jaką część wszystkich wejść stanowią wejścia z przycięciem. Częstość to to, co da się policzyć z danych; ile mówi o skłonności, pokażą następne kroki. Ten wzór będzie wracał w całym kompendium.\n\n${
        same
          ? `Tym razem wyszło równo ${fmtFixed(f, 2)} — ale to w dużej części przypadek. Za chwilę zobaczysz, jak bardzo wynik z ${fmtInt(TEN)} wejść potrafi skakać.`
          : `Wyszło ${fmtFixed(f, 2)}, a nie ${fmtFixed(s.chance, 2)}. To nie błąd w rachunku ani w Tunelu. Za chwilę zobaczysz, jak bardzo wynik z ${fmtInt(TEN)} wejść potrafi skakać.`
      }`;
    },
    formulas: (s) => [
      {
        ...frequencyFormula(s, s.entries.length, 'częstość'),
        note: 'Najedź na składnik wzoru: w scenie podświetlą się kulki, które liczy. Działa też w drugą stronę — najedź na kulkę.',
      },
    ],
    apply: (s, env) => ({ ...s, phase: 'dziesiec', entries: mainWorld(env, TEN, s.chance) }),
    animate: {
      lead: () => `Wpuszczamy kolejnych ${fmtInt(TEN - 1)} awatarów, jednego po drugim. Patrz, jak po każdym wejściu kropka na wykresie idzie w górę albo w dół.`,
      duration: 6.5,
      frame: (prev, next, t, env) =>
        t <= 0
          ? view(prev, env)
          : t >= 1
            ? view(next, env)
            : entriesFrame(prev, next, t, (exited) => `Z Tunelu wyszło już ${fmtInt(exited)} z ${fmtInt(next.entries.length)} awatarów.`),
    },
  },
  {
    id: 'dziesiatki',
    title: fmtCount(TENS, 'dziesiątka', 'dziesiątki', 'dziesiątek'),
    what: (s) => {
      const info = tensInfo(s);
      return `Wpuszczamy od razu ${fmtInt(s.entries.length - TEN)} kolejnych awatarów i ustawiamy wszystkie ${wejsc(s.entries.length)} dziesiątkami: każda kolumna to ${fmtInt(TEN)} wejść po kolei, przycięcia na dole. Pod kolumną stoi liczba przycięć w tej dziesiątce. Wyniki rozciągają się od **${fmtInt(info.min)}** do **${fmtInt(info.max)}**.`;
    },
    why: (s) => {
      const info = tensInfo(s);
      const all = frequency(countHits(s.entries), s.entries.length);
      return `Wszystkie dziesiątki powstały w tym samym Tunelu, z tą samą szansą ${fmtPct(s.chance)}. Mimo to w jednej częstość wyszła ${fmtFixed(info.min / TEN, 2)}, a w innej ${fmtFixed(info.max / TEN, 2)}. Wniosek: częstość z małej [[próba|próby]] (sample) — tu z ${fmtInt(TEN)} wejść — mocno skacze, więc z ${fmtInt(TEN)} wejść nie da się zmierzyć szansy.\n\nTe same wejścia policzone razem dają już ${fmtFixed(all, freqDigits(s.entries.length))}. Im więcej wejść w jednym rachunku, tym spokojniejszy wynik — i tym tropem pójdzie następny krok.`;
    },
    formulas: (s) => {
      const info = tensInfo(s);
      return [
        {
          result: { label: 'rozrzut między dziesiątkami', value: info.max - info.min, text: przyciec(info.max - info.min) },
          expr: [
            { label: 'najwięcej przycięć w dziesiątce', value: info.max, text: fmtInt(info.max), tag: 'dz-max' },
            '−',
            { label: 'najmniej przycięć w dziesiątce', value: info.min, text: fmtInt(info.min), tag: 'dz-min' },
          ],
        },
        frequencyFormula(s, s.entries.length, 'częstość ze wszystkich wejść'),
      ];
    },
    predict: predictTen,
    apply: (s, env) => ({ ...s, phase: 'dziesiatki', entries: mainWorld(env, TENS_TOTAL, s.chance) }),
    animate: {
      lead: () => `Wpuszczamy od razu ${fmtInt(TENS_TOTAL - TEN)} kolejnych awatarów i ustawiamy wszystkie wejścia dziesiątkami. Patrz na liczby przycięć pod kolumnami.`,
      duration: 6,
      frame: tensFrame,
    },
  },
  {
    id: 'duzo',
    title: `${MILESTONES.map((m) => fmtInt(m)).join(', ')} wejść`,
    what: (s) =>
      `Kulki wracają na wieże i wpuszczamy kolejne awatary, aż wejść będzie ${fmtInt(s.entries.length)}. Tylu kulek nie da się narysować, więc jedna kulka oznacza teraz ${wejsc(towerUnit(s.entries.length))}. Na wykresie zaznaczamy częstość po ${MILESTONES.map((m) => fmtInt(m)).join(', ')} wejściach.\n\nOś pozioma jest ściśnięta ([[skala logarytmiczna]], logarithmic scale): ${AXIS_FACTOR === null ? 'równe odstępy oznaczają równe krotności liczby wejść' : `każda kreska to ${fmtInt(AXIS_FACTOR)} razy więcej wejść niż poprzednia`}. Na zwykłej osi pierwsze ${fmtInt(MILESTONES[0])} wejść zajęłoby ${fmtPct(MILESTONES[0] / LONG_RUN)} szerokości.`,
    why: (s) =>
      `Linia częstości na początku skacze, potem się uspokaja i trzyma tuż przy ${fmtFixed(s.chance, 2)}. To jest treść zdania „szansa przycięcia to ${fmtPct(s.chance)}”: szansa, fachowo [[prawdopodobieństwo]] (probability), to wartość, do której zmierza częstość, gdy wejść jest coraz więcej. Ta prawidłowość nazywa się [[prawo wielkich liczb]] (law of large numbers).\n\nZdanie nie obiecuje nic o jednym wejściu, o jednej dziesiątce ani o jednej setce. Obiecuje, że na długim dystansie blisko ${fmtPct(s.chance)} wszystkich wejść będzie miało przycięcie.`,
    formulas: (s) => {
      const gaps = MILESTONES.map((m) => `po ${fmtInt(m)} wejściach — ${fmtNum(Math.abs(frequencyAt(s.entries, m) - s.chance), 4)}`);
      return MILESTONES.map((m, i) => ({
        ...frequencyFormula(s, m, `częstość po ${fmtInt(m)} wejściach`, `po-${m}`),
        ...(i === MILESTONES.length - 1 ? { note: `Odległość częstości od obiecanych ${fmtFixed(s.chance, 2)}: ${gaps.join(', ')}.` } : {}),
      }));
    },
    apply: (s, env) => ({ ...s, phase: 'duzo', entries: mainWorld(env, LONG_RUN, s.chance) }),
    animate: {
      lead: () => `Kulki wracają na wieże, a wejść przybywa, aż będzie ich ${fmtInt(LONG_RUN)}. Patrz, co przez ten czas robi linia częstości.`,
      duration: 8,
      frame: longFrame,
    },
  },
  {
    id: 'swiaty',
    title: swiatow(WORLDS),
    what: (s) =>
      `Puszczamy Tunel ${fmtInt(s.worlds.length)} razy od nowa. Każda linia to jeden „świat”: ${wejsc(LONG_RUN)} z tą samą szansą ${fmtPct(s.chance)}. Gruba linia to świat, który oglądaliśmy do tej pory.\n\nWykres jest powiększony: oś pionowa pokazuje tylko częstości od ${fmtNum(CHART_ZOOM.fDomain[0])} do ${fmtNum(CHART_ZOOM.fDomain[1])}, pozioma zaczyna się od ${wejscGen(CHART_ZOOM.nDomain[0])}. Fioletowe kreski mierzą szerokość lejka: od najniższej do najwyższej linii.`,
    why: (s) => {
      const [n1, n2] = FUNNEL_AT;
      return `Jeden świat mógł mieć szczęście. ${fmtInt(s.worlds.length)} światów naraz pokazuje, jak daleko od ${fmtFixed(s.chance, 2)} potrafi wylądować częstość przy danej liczbie wejść — czyli ile jest warta jedna próba tej wielkości.\n\nLejek się zwęża, ale powoli: przy ${fmtInt(n2 / n1)} razy większej liczbie wejść jest węższy średnio około ${fmtInt(NARROWER)} razy, a nie ${fmtInt(n2 / n1)}. W jednym przebiegu ten pomiar bywa niedokładny, bo szerokość lejka wyznaczają tylko dwie skrajne linie z ${fmtInt(s.worlds.length)}.\n\nDlatego ostatni wzór liczy rozrzut bez losowania: typowy rozrzut częstości, fachowo [[błąd standardowy]] (standard error). Według niego rozrzut maleje równo ${krotnie(frequencyStandardError(s.chance, n1) / frequencyStandardError(s.chance, n2))}. Ten wzór wróci w lekcji 6.2 i przy pytaniu, ile danych trzeba zebrać.`;
    },
    formulas: (s) => {
      const [n1, n2] = FUNNEL_AT;
      const w1 = spreadAt(s.worlds, n1).width;
      const w2 = spreadAt(s.worlds, n2).width;
      const further = FUNNEL_AT.slice(2).map((n, i) => {
        const before = FUNNEL_AT[i + 1];
        return `przy ${fmtInt(n)} wejściach szerokość ${fmtFixed(spreadAt(s.worlds, n).width, widthDigits(n))} (${mniejNiz(narrowing(s, before, n))} przy ${fmtInt(before)})`;
      });
      return [
        widthFormula(s, n1),
        widthFormula(s, n2),
        {
          result: { label: 'ile razy węższy lejek', value: w1 / w2, text: fmtNum(w1 / w2, 1) },
          expr: [
            { label: `szerokość przy ${fmtInt(n1)} wejściach`, value: w1, text: fmtFixed(w1, widthDigits(n1)), tag: `lejek-${n1}` },
            '/',
            { label: `szerokość przy ${fmtInt(n2)} wejściach`, value: w2, text: fmtFixed(w2, widthDigits(n2)), tag: `lejek-${n2}` },
          ],
          note: `Dalej tak samo, za każdym razem ${fmtInt(n2 / n1)} razy więcej wejść: ${further.join('; ')}. Pojedynczy iloraz potrafi wyjść daleko od ${fmtInt(NARROWER)}, bo o szerokości lejka decydują tylko dwie skrajne linie z ${fmtInt(s.worlds.length)}. Średnio z wielu przebiegów wychodzi około ${fmtInt(NARROWER)} — kliknij kilka razy „Nowe ziarno” i porównaj. [[ziarno|Ziarno]] (seed) to liczba startowa losowania: nowe ziarno daje nowe losowanie.`,
        },
        seFormula(
          s.chance,
          n1,
          `typowy rozrzut częstości przy ${fmtInt(n1)} wejściach`,
          `To rachunek bez losowania, więc nie zależy od ziarna. Przy ${wejscLoc(n2)}: ${seCalc(s.chance, n2)} — równo ${krotnie(frequencyStandardError(s.chance, n1) / frequencyStandardError(s.chance, n2))} mniej. Liczba wejść stoi pod pierwiastkiem, a pierwiastek z ${fmtInt(n2 / n1)} to ${fmtNum(Math.sqrt(n2 / n1))}.`,
        ),
      ];
    },
    predict: predictFunnel,
    apply: (s, env) => ({ ...s, phase: 'swiaty', worlds: drawWorlds(env, WORLDS, LONG_RUN, s.chance) }),
    animate: {
      lead: () => `Puszczamy Tunel ${fmtInt(WORLDS)} razy od nowa — każda linia to osobny „świat” z tą samą szansą. Patrz, jak układa się cała wiązka linii.`,
      duration: 7,
      frame: funnelFrame,
    },
  },
  {
    id: 'start',
    title: 'Szansa bez losowania',
    what: (s) => {
      const c = spawnChance(START_ZONE.id);
      return `Zmieniamy miejsce: plan Stacji z góry. Nowy awatar pojawia się w jednym z ${fmtInt(c.all)} punktów startowych i każdy punkt jest tak samo prawdopodobny. ${fmtInt(c.matching)} z nich leżą w strefie ${START_ZONE.name}. Dla sprawdzenia losujemy start ${fmtInt(s.spawns.length)} awatarów: słupki pokazują, ilu trafiło do którego punktu.`;
    },
    why: (s) => {
      const outcomes = 2;
      return `Czasem szansę da się policzyć bez jednego losowania. Warunek: każdy wynik jest tak samo prawdopodobny. Wtedy wystarczy policzyć wyniki pasujące i podzielić przez liczbę wszystkich.\n\nLosowanie nie jest tu potrzebne — służy za sprawdzian. Częstość z ${fmtInt(s.spawns.length)} losowań wychodzi blisko policzonej szansy, tak jak obiecuje prawo wielkich liczb.\n\nPilnuj warunku. Wejście do Tunelu też ma ${fmtInt(outcomes)} możliwe wyniki, ale nie są tak samo prawdopodobne — ten skrót dałby tam ${fmtInt(1)} / ${fmtInt(outcomes)} = ${fmtFixed(1 / outcomes, 2)} zamiast ${fmtFixed(s.chance, 2)}.`;
    },
    formulas: (s) => {
      const c = spawnChance(START_ZONE.id);
      const counts = spawnCounts(s.spawns);
      const inZone = SPAWN_POINTS.reduce((sum, sp, k) => sum + (sp.zone === START_ZONE.id ? counts[k] : 0), 0);
      const f = frequency(inZone, s.spawns.length);
      return [
        {
          result: { label: `szansa startu w strefie ${START_ZONE.name}`, value: c.chance, text: fmtFixed(c.chance, 3) },
          expr: [
            { label: `liczba punktów startowych w strefie ${START_ZONE.name}`, value: c.matching, text: fmtInt(c.matching), tag: 'start-pasuje' },
            '/',
            { label: 'liczba wszystkich punktów startowych', value: c.all, text: fmtInt(c.all), tag: 'start' },
          ],
          note: 'Ogólnie: szansa = liczba pasujących wyników / liczba wszystkich wyników — o ile każdy wynik jest tak samo prawdopodobny.',
        },
        {
          result: { label: 'częstość z losowania (sprawdzian)', value: f, text: fmtFixed(f, 3) },
          expr: [
            { label: `awatary, które wystartowały w strefie ${START_ZONE.name}`, value: inZone, text: fmtInt(inZone), tag: 'awatary-pasuja' },
            '/',
            { label: 'wszystkie wylosowane awatary', value: s.spawns.length, text: fmtInt(s.spawns.length), tag: 'awatary' },
          ],
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'start', spawns: drawSpawns(env, SPAWN_DRAWS) }),
  },
];

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane tak, żeby przebieg domyślny był typowy (patrz tests/lessons/2.1.test.ts: „przebieg domyślny"). */
export const DEFAULT_SEED_2_1 = 2763;

const lesson: Lesson<State> = {
  id: '2.1',
  title: `Co to znaczy ${fmtPct(CHANCE)} szans?`,
  part: 2,
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_2_1,
  question: (s) =>
    `Przy wejściu do Tunelu obraz czasem się przycina. Ktoś z zespołu mówi: „szansa przycięcia to **${fmtPct(s.chance)}**”. Co to zdanie właściwie obiecuje — a czego nie?`,
  params: [],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
