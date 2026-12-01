/**
 * LEKCJA 2.7 „Alarm zadzwonił" — wzór Bayesa na klockach (rozdz. 4.3 planu).
 *
 * Układ plików lekcji:
 *   model.ts   — stałe przebiegu i czyste obliczenia (tabela 2×2 z surowych tablic tak/nie),
 *   scene.ts   — budowa obrazu: siatka klocków, rdzenie, lampki, grupy po zawężeniu, drzewo i tabela,
 *   lesson.ts  — stan, dziewięć kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan to faza + surowe wyniki generatora (1 = problem / alarm). Wszystko, co widać — liczby we wzorach,
 * podpisy, teksty — jest liczone z tych tablic albo ze stałych z model.ts i src/world.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  FPR,
  GUESS_HIT,
  RATE,
  RATE_SLIDER,
  REF_RATES,
  SCANS,
  SENS,
  SESSIONS,
  blocksTheory,
  drawWorld,
  guessVerdict,
  STEP_ORDER,
  indicesWhere,
  posterior,
  stepNo,
  tally,
  theory,
  type Counts,
  type StepId,
} from './model';
import {
  CAM_MAIN,
  GROUPS,
  ROW,
  alarmowDop,
  SCAN,
  SLOTS,
  clamp01,
  ease,
  floorActor,
  gridLayout,
  groupLayout,
  klockow,
  krotnie,
  lerp,
  lerp3,
  pctPoints,
  scannerActor,
  sessionActors,
  sessionInfo,
  sessionItems,
  sessionTags,
  sesji,
  tableOverlay,
  treeOverlay,
  type Placement,
  type SessionLook,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | 'typ' | 'problemy' | 'skan-chore' | 'skan-zdrowe' | 'zawezenie' | 'dlaczego' | 'suwak' | 'drugi' | 'wzor';

export interface State {
  phase: Phase;
  /** Świat z ustawień domyślnych: czy sesja ma problem (1/0). */
  problem: Uint8Array;
  /** Pierwsze sprawdzenie: czy zadzwonił alarm (1/0). */
  alarm: Uint8Array;
  /** Drugie, niezależne sprawdzenie tych samych sesji (krok 8). */
  alarm2: Uint8Array;
  /** Krok 7: częstość problemu z suwaka i świat dla niej (ta sama kolejka sesji). Poza krokiem 7 — null. */
  slider: { rate: number; problem: Uint8Array; alarm: Uint8Array } | null;
}

/** Id predykcji z kroku 1 — pod tym kluczem w env.answers leży typ użytkownika (liczba 0…100, w procentach). */
export const PREDICT_GUESS = '2.7-p-typ';

function setup(env: Env): State {
  const w = drawWorld(env, { n: SESSIONS, rate: RATE, sens: SENS, fpr: FPR, scans: SCANS });
  return { phase: 'pytanie', problem: w.problem, alarm: w.alarms[0], alarm2: w.alarms[1], slider: null };
}

/** Częstość problemu ustawiona suwakiem (w krokach bez suwaka silnik podaje wartość domyślną). */
function sliderRate(env: Env): number {
  const v = env.params.rate;
  return typeof v === 'number' ? v : RATE;
}

/** Typ użytkownika z kroku 1 (w punktach procentowych) albo null. */
function guessOf(env: Env): number | null {
  const v = env.answers[PREDICT_GUESS];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

const countsOf = (s: State): Counts => tally(s.problem, s.alarm);
/** Drugie sprawdzenie liczone tylko wśród sesji z pierwszym alarmem. */
const secondCounts = (s: State): Counts => tally(s.problem, s.alarm2, s.alarm);

// ───────────────────────────── obraz: siatka ─────────────────────────────

const GRID_PLACE = gridLayout(SESSIONS);
const ALL = Array.from({ length: SESSIONS }, (_, i) => i);

/** Co już wiadomo o sesjach w danej fazie. */
interface Known {
  sick: boolean;
  /** Wynik pierwszego sprawdzenia znany dla: nikogo / chorych / wszystkich. */
  alarm: 'nikt' | 'chore' | 'wszyscy';
  second?: boolean;
}

function look(s: State, known: Known, lit: (i: number) => boolean, extra: Partial<SessionLook> = {}): SessionLook {
  const sickOf = (i: number): boolean | null => (known.sick ? s.problem[i] === 1 : null);
  const alarmOf = (i: number): boolean | null =>
    known.alarm === 'wszyscy' || (known.alarm === 'chore' && s.problem[i] === 1) ? s.alarm[i] === 1 : null;
  const secondOf = (i: number): boolean | null => (known.second ? s.alarm2[i] === 1 : null);
  return {
    reveal: known.sick,
    lit,
    tags: (i) => sessionTags(sickOf(i), alarmOf(i), secondOf(i)),
    info: (i) => sessionInfo(i, sickOf(i), alarmOf(i), secondOf(i)),
    ...extra,
  };
}

function label(key: string, x: number, z: number, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  return { key, pos: [x, 0.05, z], text, style: 'value', ...extra };
}

/** Podpis z typem użytkownika (i wynikiem, gdy już policzony) — przy przedniej krawędzi. */
function guessLabel(env: Env, result?: number): LabelItem[] {
  const g = guessOf(env);
  if (g === null) return [];
  const text = result === undefined ? `Twój typ: ${pctPoints(g)}` : `Twój typ: ${pctPoints(g)}, wynik: ${fmtPct(result)}`;
  return [label('typ', SLOTS[1], ROW.bottom, text, { color: 'accent', tags: ['typ'] })];
}

interface GridOptions {
  known: Known;
  lit: (i: number) => boolean;
  labels: LabelItem[];
  caption: string;
  scanX?: number;
}

function gridScene(s: State, o: GridOptions): SceneSpec {
  const items = sessionItems(ALL, GRID_PLACE, s.problem, look(s, o.known, o.lit));
  const actors: ActorSpec[] = [floorActor(), ...sessionActors(items), { kind: 'labels', id: 'podpisy', items: o.labels }];
  if (o.scanX !== undefined) actors.push(scannerActor(o.scanX));
  return { camera: CAM_MAIN, actors, caption: o.caption };
}

const titleLabel = (text: string): LabelItem => label('tytul', 0, ROW.title, text, { style: 'title' });

/** Podpisy przy przedniej krawędzi siatki dla faz od rozdania problemów do drugiego skanu. */
function gridCountLabels(s: State, phase: Phase, partial?: { tp: number; fp: number; fn: number }): LabelItem[] {
  const c = countsOf(s);
  const tp = partial?.tp ?? c.tp;
  const fp = partial?.fp ?? c.fp;
  const fn = partial?.fn ?? c.fn;
  if (phase === 'problemy') {
    return [
      label('lewy', SLOTS[0], ROW.bottom, `z problemem: ${fmtInt(c.sick)}`, { color: 'orange', tags: ['problem'] }),
      label('prawy', SLOTS[2], ROW.bottom, `bez problemu: ${fmtInt(c.healthy)}`, { color: 'blue', tags: ['zdrowe'] }),
    ];
  }
  if (phase === 'skan-chore') {
    return [
      label('lewy', SLOTS[0], ROW.bottom, `prawdziwe alarmy: ${fmtInt(tp)}`, { color: 'orange', tags: ['alarm-prawdziwy'] }),
      label('srodek', SLOTS[1], ROW.bottom, `przeoczone: ${fmtInt(fn)}`, { style: 'normal', tags: ['przeoczony'] }),
      label('prawy', SLOTS[2], ROW.bottom, `bez problemu: ${fmtInt(c.healthy)}`, { color: 'blue', tags: ['zdrowe'] }),
    ];
  }
  return [
    label('lewy', SLOTS[0], ROW.bottom, `prawdziwe alarmy: ${fmtInt(tp)}`, { color: 'orange', tags: ['alarm-prawdziwy'] }),
    label('srodek', SLOTS[1], ROW.bottom, `fałszywe alarmy: ${fmtInt(fp)}`, { color: 'blue', tags: ['alarm-falszywy'] }),
    label('prawy', SLOTS[2], ROW.bottom, `wszystkie alarmy: ${fmtInt(tp + fp)}`, { style: 'normal', tags: ['alarm'] }),
  ];
}

const DAY_TITLE = `${sesji(SESSIONS)} z jednego dnia`;

// ───────────────────────────── obraz: grupy po zawężeniu ─────────────────────────────

interface GroupOptions {
  problem: ArrayLike<number>;
  groups: [number[], number[]];
  look: SessionLook;
  labels: [string, string];
  labelTags: [string[], string[]];
  extraLabels: LabelItem[];
  caption: string;
  overlays?: OverlaySpec[];
  scanX?: number;
}

function groupPlaces(groups: [number[], number[]]): Map<number, Placement> {
  return groupLayout(groups).place;
}

function groupLabels(o: Pick<GroupOptions, 'labels' | 'labelTags'>): LabelItem[] {
  return [
    label('grupa-0', -GROUPS.gap, ROW.group, o.labels[0], { anchor: 'right', color: 'orange', tags: o.labelTags[0] }),
    label('grupa-1', GROUPS.gap, ROW.group, o.labels[1], { anchor: 'left', color: 'blue', tags: o.labelTags[1] }),
  ];
}

function groupScene(o: GroupOptions): SceneSpec {
  const place = groupPlaces(o.groups);
  const items = sessionItems([...o.groups[0], ...o.groups[1]], (i) => place.get(i)!, o.problem, o.look);
  const actors: ActorSpec[] = [floorActor(), ...sessionActors(items), { kind: 'labels', id: 'podpisy', items: [...groupLabels(o), ...o.extraLabels] }];
  if (o.scanX !== undefined) actors.push(scannerActor(o.scanX));
  return { camera: CAM_MAIN, actors, caption: o.caption, ...(o.overlays ? { overlays: o.overlays } : {}) };
}

/** Prawdziwe alarmy i fałszywe pierwszego sprawdzenia (indeksy sesji rosnąco). */
function alarmGroups(problem: ArrayLike<number>, alarm: ArrayLike<number>): [number[], number[]] {
  const n = problem.length;
  return [indicesWhere(n, (i) => alarm[i] === 1 && problem[i] === 1), indicesWhere(n, (i) => alarm[i] === 1 && problem[i] === 0)];
}

const narrowTitle = (c: Counts): LabelItem => titleLabel(`świat zawężony do sesji z alarmem: ${fmtInt(c.alarms)}`);

function narrowScene(s: State, env: Env): SceneSpec {
  const c = countsOf(s);
  const post = posterior(c);
  const guess = guessLabel(env, post);
  return groupScene({
    problem: s.problem,
    groups: alarmGroups(s.problem, s.alarm),
    look: look(s, { sick: true, alarm: 'wszyscy' }, (i) => s.alarm[i] === 1),
    labels: [`prawdziwe alarmy: ${fmtInt(c.tp)}`, `fałszywe alarmy: ${fmtInt(c.fp)}`],
    labelTags: [['alarm-prawdziwy'], ['alarm-falszywy']],
    extraLabels: [
      narrowTitle(c),
      ...(guess.length > 0
        ? guess
        : [label('wynik', SLOTS[1], ROW.bottom, `problem pod warunkiem alarmu: ${fmtInt(c.tp)} / ${fmtInt(c.alarms)} ≈ ${fmtPct(post)}`, { color: 'accent', tags: ['alarm'] })]),
    ],
    caption: `Zostały tylko sesje z alarmem. Z lewej prawdziwe alarmy (pomarańczowy rdzeń), z prawej fałszywe. Ta sama podziałka: pole grupy odpowiada liczbie klocków.`,
  });
}

function whyScene(s: State, env: Env): SceneSpec {
  const c = countsOf(s);
  const n = s.problem.length;
  const sick = [...indicesWhere(n, (i) => s.problem[i] === 1 && s.alarm[i] === 1), ...indicesWhere(n, (i) => s.problem[i] === 1 && s.alarm[i] === 0)];
  const fp = indicesWhere(n, (i) => s.problem[i] === 0 && s.alarm[i] === 1);
  const guess = guessLabel(env, posterior(c));
  return groupScene({
    problem: s.problem,
    groups: [sick, fp],
    look: look(s, { sick: true, alarm: 'wszyscy' }, (i) => s.alarm[i] === 1),
    labels: [`wszystkie sesje z problemem: ${fmtInt(c.sick)}`, `fałszywe alarmy: ${fmtInt(c.fp)}`],
    labelTags: [['problem'], ['alarm-falszywy']],
    extraLabels: guess,
    overlays: [tableOverlay(c, 'corner', `Cały dzień: ${sesji(c.all)}`)],
    caption: `Z lewej wszystkie sesje z problemem (bez lampki, czyli przeoczone: ${fmtInt(c.fn)}), z prawej fałszywe alarmy. Tabela w rogu: cały dzień w czterech polach.`,
  });
}

function sliderScene(s: State): SceneSpec {
  const w = s.slider ?? { rate: RATE, problem: s.problem, alarm: s.alarm };
  const c = tally(w.problem, w.alarm);
  const post = posterior(c);
  const known = (i: number): boolean => w.problem[i] === 1;
  return groupScene({
    problem: w.problem,
    groups: alarmGroups(w.problem, w.alarm),
    look: {
      reveal: true,
      lit: (i) => w.alarm[i] === 1,
      tags: (i) => sessionTags(known(i), w.alarm[i] === 1),
      info: (i) => sessionInfo(i, known(i), w.alarm[i] === 1),
    },
    labels: [`prawdziwe alarmy: ${fmtInt(c.tp)}`, `fałszywe alarmy: ${fmtInt(c.fp)}`],
    labelTags: [['alarm-prawdziwy'], ['alarm-falszywy']],
    extraLabels: [
      titleLabel(`częstość problemu: ${fmtPct(w.rate)} — sesji z problemem: ${fmtInt(c.sick)}`),
      label('wynik', SLOTS[1], ROW.bottom, `problem pod warunkiem alarmu: ${fmtInt(c.tp)} / ${fmtInt(c.alarms)} ≈ ${fmtPct(post)}`, { color: 'accent', tags: ['alarm'] }),
    ],
    caption: `Częstość problemu ${fmtPct(w.rate)}, detektor bez zmian. Tylko sesje z alarmem: z lewej prawdziwe, z prawej fałszywe.`,
  });
}

/** Krok 8: sesje z dwoma alarmami — z problemem (lewa) i bez (prawa). */
function secondGroups(s: State): [number[], number[]] {
  const n = s.problem.length;
  return [
    indicesWhere(n, (i) => s.alarm[i] === 1 && s.alarm2[i] === 1 && s.problem[i] === 1),
    indicesWhere(n, (i) => s.alarm[i] === 1 && s.alarm2[i] === 1 && s.problem[i] === 0),
  ];
}

function secondScene(s: State): SceneSpec {
  const c2 = secondCounts(s);
  return groupScene({
    problem: s.problem,
    groups: secondGroups(s),
    look: look(s, { sick: true, alarm: 'wszyscy', second: true }, (i) => s.alarm2[i] === 1),
    labels: [`dwa alarmy, problem jest: ${fmtInt(c2.tp)}`, `dwa alarmy, problemu nie ma: ${fmtInt(c2.fp)}`],
    labelTags: [['alarm2-prawdziwy'], ['alarm2-falszywy']],
    extraLabels: [
      titleLabel(`drugie sprawdzenie ${fmtInt(c2.all)} sesji z pierwszym alarmem`),
      label('wynik', SLOTS[1], ROW.bottom, `problem po dwóch alarmach: ${fmtInt(c2.tp)} / ${fmtInt(c2.alarms)} ≈ ${fmtPct(posterior(c2))}`, { color: 'accent', tags: ['alarm2'] }),
    ],
    caption: 'Zostały sesje, przy których alarm zadzwonił dwa razy. Z lewej te z problemem, z prawej bez.',
  });
}

function formulaScene(s: State, env: Env): SceneSpec {
  const spec = narrowScene(s, env);
  const c = countsOf(s);
  return {
    ...spec,
    overlays: [treeOverlay(c, { rate: RATE, sens: SENS, fpr: FPR }, 'full', 'Cały rachunek jako drzewo'), tableOverlay(c, 'full', 'Te same liczby jako tabela 2×2')],
    caption: 'Drzewo: każda gałąź to mnożenie przez szansę z jej podpisu. Ścieżka „z problemem → alarm” daje licznik wzoru, obie ścieżki kończące się alarmem razem — mianownik.',
  };
}

// ───────────────────────────── obraz dla dowolnego stanu ─────────────────────────────

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return gridScene(s, {
        known: { sick: false, alarm: 'nikt' },
        lit: () => false,
        labels: [titleLabel(DAY_TITLE)],
        caption: `${sesji(SESSIONS)} jako szare klocki. Nie wiadomo jeszcze, które mają problem ani które dostaną alarm.`,
      });
    case 'typ':
      return gridScene(s, {
        known: { sick: false, alarm: 'nikt' },
        lit: () => false,
        labels: [titleLabel(DAY_TITLE), ...guessLabel(env)],
        caption: 'Twój typ jest zapisany. Klocki są jeszcze szare: nic nie wiemy o problemach i alarmach.',
      });
    case 'problemy':
      return gridScene(s, {
        known: { sick: true, alarm: 'nikt' },
        lit: () => false,
        labels: [titleLabel(DAY_TITLE), ...gridCountLabels(s, 'problemy')],
        caption: 'Klocki z pomarańczowym rdzeniem to sesje z prawdziwym problemem. Niebieskie są zdrowe.',
      });
    case 'skan-chore':
      return gridScene(s, {
        known: { sick: true, alarm: 'chore' },
        lit: (i) => s.problem[i] === 1 && s.alarm[i] === 1,
        labels: [titleLabel(DAY_TITLE), ...gridCountLabels(s, 'skan-chore')],
        caption: 'Lampka nad rdzeniem: detektor zgłosił problem, który naprawdę jest. Rdzeń bez lampki: problem przeoczony.',
      });
    case 'skan-zdrowe':
      return gridScene(s, {
        known: { sick: true, alarm: 'wszyscy' },
        lit: (i) => s.alarm[i] === 1,
        labels: [titleLabel(DAY_TITLE), ...gridCountLabels(s, 'skan-zdrowe')],
        caption: 'Lampka nad niebieskim klockiem: alarm przy zdrowej sesji, czyli fałszywy. Lampek nad niebieskimi jest dużo więcej niż nad rdzeniami.',
      });
    case 'zawezenie':
      return narrowScene(s, env);
    case 'dlaczego':
      return whyScene(s, env);
    case 'suwak':
      return sliderScene(s);
    case 'drugi':
      return secondScene(s);
    case 'wzor':
      return formulaScene(s, env);
  }
}

// ───────────────────────────── animacje kroków ─────────────────────────────

/** Kroki 3 i 4: skaner przejeżdża przez siatkę i zapala lampki nad klockami, które już minął. */
function scanFrame(which: 'chore' | 'zdrowe') {
  return (prev: State, next: State, t: number, env: Env): SceneSpec => {
    if (t <= 0) return view(prev, env);
    if (t >= 1) return view(next, env);
    const x = lerp(SCAN.from, SCAN.to, t);
    const passed = (i: number): boolean => GRID_PLACE(i).at[0] <= x;
    const target = (i: number): boolean => next.alarm[i] === 1 && (which === 'chore' ? next.problem[i] === 1 : true);
    const before = (i: number): boolean => which === 'zdrowe' && next.alarm[i] === 1 && next.problem[i] === 1;
    const lit = (i: number): boolean => before(i) || (target(i) && passed(i));
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const i of ALL) {
      if (lit(i)) {
        if (next.problem[i] === 1) tp += 1;
        else fp += 1;
      } else if (next.problem[i] === 1 && (which === 'zdrowe' || passed(i))) fn += 1;
    }
    return gridScene(next, {
      known: { sick: true, alarm: which === 'chore' ? 'nikt' : 'chore' },
      lit,
      labels: [titleLabel(DAY_TITLE), ...gridCountLabels(next, which === 'chore' ? 'skan-chore' : 'skan-zdrowe', { tp, fp, fn })],
      caption: which === 'chore' ? 'Skaner sprawdza sesje z problemem.' : 'Skaner sprawdza zdrowe sesje.',
      scanX: x,
    });
  };
}

/** Krok 5: klocki bez lampki zapadają się pod podłogę, potem klocki z alarmem zbierają się w dwie grupy. */
function narrowFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const SINK = 0.4;
  const MOVE = 0.5;
  const c = countsOf(next);
  const alarmed = (i: number): boolean => next.alarm[i] === 1;
  const lk = look(next, { sick: true, alarm: 'wszyscy' }, alarmed);
  if (t < MOVE) {
    const p = ease(clamp01(t / SINK));
    const shown = p >= 1 ? ALL.filter(alarmed) : ALL;
    const items = sessionItems(shown, GRID_PLACE, next.problem, {
      ...lk,
      lift: (i) => (alarmed(i) ? 0 : -1.2 * p),
      opacity: (i) => (alarmed(i) ? 1 : 1 - p),
    });
    return {
      camera: CAM_MAIN,
      actors: [floorActor(), ...sessionActors(items), { kind: 'labels', id: 'podpisy', items: [narrowTitle(c), ...gridCountLabels(next, 'skan-zdrowe')] }],
      caption: 'Klocki bez lampki zapadają się pod podłogę.',
    };
  }
  const q = ease(clamp01((t - MOVE) / (1 - MOVE)));
  const groups = alarmGroups(next.problem, next.alarm);
  const place = groupPlaces(groups);
  const mixed = (i: number): Placement => {
    const a = GRID_PLACE(i);
    const b = place.get(i)!;
    return { at: lerp3(a.at, b.at, q), pitch: lerp(a.pitch, b.pitch, q) };
  };
  const items = sessionItems([...groups[0], ...groups[1]], mixed, next.problem, lk);
  return {
    camera: CAM_MAIN,
    actors: [
      floorActor(),
      ...sessionActors(items),
      {
        kind: 'labels',
        id: 'podpisy',
        items: [narrowTitle(c), ...groupLabels({ labels: [`prawdziwe alarmy: ${fmtInt(c.tp)}`, `fałszywe alarmy: ${fmtInt(c.fp)}`], labelTags: [['alarm-prawdziwy'], ['alarm-falszywy']] })],
      },
    ],
    caption: 'Klocki z alarmem zbierają się w dwie grupy: prawdziwe z lewej, fałszywe z prawej.',
  };
}

/** Krok 8: skaner sprawdza drugi raz sesje z alarmem; bez drugiego alarmu — gasną i się zapadają; reszta się zbiera. */
function secondFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const SCAN_END = 0.5;
  const SINK_END = 0.7;
  const first = alarmGroups(next.problem, next.alarm);
  const place1 = groupPlaces(first);
  const c2 = secondCounts(next);
  const known: Known = { sick: true, alarm: 'wszyscy', second: true };
  const labels = [
    titleLabel(`drugie sprawdzenie ${fmtInt(c2.all)} sesji z pierwszym alarmem`),
    ...groupLabels({ labels: [`dwa alarmy, problem jest: ${fmtInt(c2.tp)}`, `dwa alarmy, problemu nie ma: ${fmtInt(c2.fp)}`], labelTags: [['alarm2-prawdziwy'], ['alarm2-falszywy']] }),
  ];
  if (t < SCAN_END) {
    const x = lerp(SCAN.from, SCAN.to, t / SCAN_END);
    const passed = (i: number): boolean => place1.get(i)!.at[0] <= x;
    const items = sessionItems([...first[0], ...first[1]], (i) => place1.get(i)!, next.problem, look(next, known, (i) => !passed(i) || next.alarm2[i] === 1));
    return {
      camera: CAM_MAIN,
      actors: [floorActor(), ...sessionActors(items), { kind: 'labels', id: 'podpisy', items: labels }, scannerActor(x)],
      caption: 'Skaner sprawdza drugi raz każdą sesję z alarmem. Lampka gaśnie, gdy drugi alarm nie zadzwonił.',
    };
  }
  const twice = (i: number): boolean => next.alarm2[i] === 1;
  if (t < SINK_END) {
    const p = ease(clamp01((t - SCAN_END) / (SINK_END - SCAN_END)));
    const items = sessionItems([...first[0], ...first[1]], (i) => place1.get(i)!, next.problem, {
      ...look(next, known, twice),
      lift: (i) => (twice(i) ? 0 : -1.2 * p),
      opacity: (i) => (twice(i) ? 1 : 1 - p),
    });
    return {
      camera: CAM_MAIN,
      actors: [floorActor(), ...sessionActors(items), { kind: 'labels', id: 'podpisy', items: labels }],
      caption: 'Sesje bez drugiego alarmu zapadają się pod podłogę.',
    };
  }
  const q = ease(clamp01((t - SINK_END) / (1 - SINK_END)));
  const groups = secondGroups(next);
  const place2 = groupPlaces(groups);
  const mixed = (i: number): Placement => {
    const a = place1.get(i)!;
    const b = place2.get(i)!;
    return { at: lerp3(a.at, b.at, q), pitch: lerp(a.pitch, b.pitch, q) };
  };
  const items = sessionItems([...groups[0], ...groups[1]], mixed, next.problem, look(next, known, twice));
  return {
    camera: CAM_MAIN,
    actors: [floorActor(), ...sessionActors(items), { kind: 'labels', id: 'podpisy', items: labels }],
    caption: 'Sesje z dwoma alarmami zbierają się w dwie grupy.',
  };
}

// ───────────────────────────── wzory ─────────────────────────────

const rateTerm = (rate: number, tag?: string) => ({ label: 'częstość problemu', value: rate, text: fmtNum(rate, 3), ...(tag ? { tag } : {}) });
const sensTerm = { label: 'czułość', value: SENS, text: fmtNum(SENS, 3) };
const fprTerm = { label: 'odsetek fałszywych alarmów', value: FPR, text: fmtNum(FPR, 3) };

function sickFormula(c: Counts, rate: number): LiveFormula {
  return {
    result: { label: 'klocki z problemem', value: c.sick, text: fmtInt(c.sick), tag: 'problem' },
    expr: [{ label: 'wszystkie klocki', value: c.all, text: fmtInt(c.all), tag: 'sesje' }, '×', rateTerm(rate)],
  };
}

function tpFormula(c: Counts, label = 'prawdziwe alarmy', tag = 'alarm-prawdziwy', sickLabel = 'klocki z problemem'): LiveFormula {
  return {
    result: { label, value: c.tp, text: fmtInt(c.tp), tag },
    expr: [{ label: sickLabel, value: c.sick, text: fmtInt(c.sick), tag: 'problem' }, '×', sensTerm],
  };
}

function fpFormula(c: Counts, label = 'fałszywe alarmy', tag = 'alarm-falszywy', healthyLabel = 'klocki bez problemu'): LiveFormula {
  return {
    result: { label, value: c.fp, text: fmtInt(c.fp), tag },
    expr: [{ label: healthyLabel, value: c.healthy, text: fmtInt(c.healthy), tag: 'zdrowe' }, '×', fprTerm],
  };
}

function posteriorFormula(c: Counts, label = 'szansa problemu pod warunkiem alarmu', tags: [string, string] = ['alarm-prawdziwy', 'alarm']): LiveFormula {
  const p = posterior(c);
  return {
    result: { label, value: p, text: fmtPct(p), tag: tags[0] },
    expr: [
      { label: 'prawdziwe alarmy', value: c.tp, text: fmtInt(c.tp), tag: tags[0] },
      '/',
      { label: 'wszystkie alarmy', value: c.alarms, text: fmtInt(c.alarms), tag: tags[1] },
    ],
  };
}

/**
 * Komentarz do typu z kroku 1, gdy w kroku 5 wychodzi wynik (predykcja z `revealAt`). Typ i wynik stoją
 * w zestawieniu nad komentarzem, więc komentarz ich nie powtarza.
 */
function guessComment(guess: number, result: number): string {
  const g = Math.round(guess);
  const miss = g - Math.round(result * 100);
  if (Math.abs(miss) <= GUESS_HIT) return 'Trafiłeś: intuicja uwzględniła, że problem jest rzadki.';
  if (g === Math.round(SENS * 100) || g === Math.round((1 - FPR) * 100)) {
    return `${pctPoints(g)} to najczęstsza odpowiedź: tyle wynosi ${g === Math.round(SENS * 100) ? 'czułość detektora' : 'szansa ciszy przy zdrowej sesji'}. Ale czułość to szansa alarmu pod warunkiem problemu, a pytanie dotyczyło odwrotnego warunku. Następny krok pokazuje, skąd ta różnica.`;
  }
  return miss > 0
    ? `Typ był za wysoki o ${pointsText(miss)}. Następny krok pokazuje, co ściąga wynik w dół.`
    : `Typ był za niski o ${pointsText(-miss)} — detektor jest lepszy, niż się wydawało, ale przy tak rzadkim problemie większość alarmów i tak jest fałszywa.`;
}

/** „4 punkty procentowe", „14 punktów procentowych". */
const pointsText = (n: number): string => fmtCount(n, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');

/** Numer kroku jako napis. */
const krok = (id: StepId): string => fmtInt(stepNo(id));

/** Wyniki z rachunku bez losowania dla częstości z planu: „przy 1% — 16%, przy 10% — 68%, przy 50% — 95%". */
function refList(): string {
  return REF_RATES.map((r) => `przy ${fmtPct(r)} — ${fmtPct(theory(r).posterior)}`).join(', ');
}

// ───────────────────────────── predykcja (krok 1) ─────────────────────────────

const predictGuess: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_GUESS,
  title: 'szansa, że problem jest prawdziwy',
  prompt: `Detektor łapie ${fmtPct(SENS)} prawdziwych problemów z wydajnością i alarmuje przy ${fmtPct(FPR)} zdrowych sesji. Problem ma ${fmtPct(RATE)} sesji.\n\n**Alarm właśnie zadzwonił. Jaka jest szansa, że ta sesja naprawdę ma problem?** Nie licz — ustaw suwak tam, gdzie podpowiada intuicja.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: pctPoints },
  hints: [
    'Pierwsza myśl to zwykle liczba z treści. Zanim ją wybierzesz, zapytaj: do jakich sesji odnosi się każda z trzech liczb?',
    `${fmtPct(SENS)} dotyczy sesji z problemem, ${fmtPct(FPR)} — sesji zdrowych. Zdrowych jest dużo więcej: ${fmtPct(1 - RATE)} wszystkich.`,
    `Wyobraź sobie ${sesji(SESSIONS)} i policz, ile alarmów da każda grupa: chore i zdrowe. Dokładnie to zrobią kroki ${krok('problemy')}–${krok('zawezenie')}.`,
  ],
  explanation: `Wynik policzyliśmy na klockach, bez wzoru: tylko sesje z alarmem i to, ile z nich ma problem. Typ zapisany przed rachunkiem pokazuje, ile była warta intuicja.`,
  // Wynik wychodzi dopiero z rachunku w kroku 5 — tam karta zestawia go z typem (reveal dostaje stan PO kroku 5).
  revealAt: 'zawezenie',
  reveal(answer, state) {
    const s = state as State;
    const guess = Math.round(Number(answer));
    const c = countsOf(s);
    const truth = posterior(c);
    return {
      truthText: `${fmtPct(truth)} (${fmtInt(c.tp)} z ${alarmowDop(c.alarms)})`,
      verdict: guessVerdict(guess, truth),
      comment: guessComment(guess, truth),
    };
  },
  samples: { correct: Math.round(blocksTheory(SESSIONS, RATE).posterior * 100), wrong: Math.round(SENS * 100) },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'typ',
    title: 'Twój typ',
    what: (s, env) => {
      const g = guessOf(env);
      return `Zanim cokolwiek policzymy, zapisujemy Twój typ. Na scenie stoi ${fmtInt(s.problem.length)} szarych klocków — każdy to jedna sesja z jednego dnia. Nie wiemy jeszcze, które mają problem ani które dostaną alarm.${g === null ? '' : ` Twój typ stoi pod siatką: **${pctPoints(g)}**.`}`;
    },
    why: (s) =>
      `Typ zapisany przed rachunkiem to uczciwy punkt odniesienia: po rachunku zobaczysz, ile była warta intuicja. Liczyć będziemy na klockach, nie na ułamkach. ${sesji(s.problem.length)} to jeden dzień ruchu, a liczby całych sesji łatwiej śledzić niż mnożenie procentów przez procenty. Taki sposób liczenia ma nazwę: [[częstości naturalne]] (natural frequencies).`,
    predict: predictGuess,
    apply: (s) => ({ ...s, phase: 'typ' }),
  },
  {
    id: 'problemy',
    title: `Problem ma ${fmtPct(RATE)} sesji`,
    what: (s) => {
      const c = countsOf(s);
      return `Rozdajemy problemy. ${fmtPct(RATE)} sesji ma prawdziwy problem z wydajnością, więc pomarańczowy rdzeń dostaje ${fmtInt(c.sick)} z ${fmtInt(c.all)} klocków. Pozostałe ${fmtInt(c.healthy)} to sesje zdrowe — ich klocki są niebieskie. Generator losuje, *które* sesje są chore; *ile* ich jest, wynika z [[częstość|częstości]] (relative frequency).`;
    },
    why: (s) => {
      const c = countsOf(s);
      return `Ta częstość to [[częstość bazowa]] (base rate): jaka część wszystkich sesji ma problem, zanim spojrzymy na detektor. Zapamiętaj proporcję: ${fmtInt(c.sick)} chorych na ${fmtInt(c.healthy)} zdrowych. Od niej zależy odpowiedź na pytanie z początku.\n\nTeraz puścimy detektor osobno na chore i osobno na zdrowe sesje, bo na każdej z tych grup myli się inaczej.`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      return [
        { ...sickFormula(c, RATE), note: 'Najedź na składnik wzoru: w scenie podświetlą się klocki, które liczy. Działa też w drugą stronę.' },
        {
          result: { label: 'klocki bez problemu', value: c.healthy, text: fmtInt(c.healthy), tag: 'zdrowe' },
          expr: [{ label: 'wszystkie klocki', value: c.all, text: fmtInt(c.all), tag: 'sesje' }, '−', { label: 'klocki z problemem', value: c.sick, text: fmtInt(c.sick), tag: 'problem' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'problemy' }),
  },
  {
    id: 'skan-chore',
    title: 'Skaner na chorych',
    what: (s) => {
      const c = countsOf(s);
      return `Skaner przejeżdża przez scenę i sprawdza sesje z problemem. Detektor łapie ${fmtPct(SENS)} prawdziwych problemów — to jego [[czułość]] (sensitivity). Lampka zapala się nad ${fmtInt(c.tp)} z ${fmtInt(c.sick)} rdzeni. ${c.fn === 1 ? 'Jeden rdzeń zostaje' : `${fmtCount(c.fn, 'rdzeń zostaje', 'rdzenie zostają', 'rdzeni zostaje')}`} bez lampki: to problem przeoczony.`;
    },
    why: () =>
      `Lampki nad rdzeniami to [[prawdziwy alarm|prawdziwe alarmy]] (true positives): problem jest i detektor go zgłosił. Czułość mówi, jaka część chorych sesji dostaje alarm — czyli jaka jest szansa alarmu *pod warunkiem*, że problem jest. O sesjach zdrowych nie mówi nic. Te skaner sprawdzi w następnym kroku.`,
    formulas: (s) => {
      const c = countsOf(s);
      return [
        tpFormula(c),
        {
          result: { label: 'problemy przeoczone', value: c.fn, text: fmtInt(c.fn), tag: 'przeoczony' },
          expr: [{ label: 'klocki z problemem', value: c.sick, text: fmtInt(c.sick), tag: 'problem' }, '−', { label: 'prawdziwe alarmy', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'skan-chore' }),
    animate: { duration: 3.5, frame: scanFrame('chore') },
  },
  {
    id: 'skan-zdrowe',
    title: 'Skaner na zdrowych',
    what: (s) => {
      const c = countsOf(s);
      return `Skaner jedzie drugi raz, teraz przez zdrowe sesje. Detektor alarmuje przy ${fmtPct(FPR)} z nich — to [[odsetek fałszywych alarmów]] (false positive rate). Lampka zapala się nad ${fmtInt(c.fp)} niebieskimi klockami. Razem świeci ${fmtInt(c.alarms)} lampek.`;
    },
    why: (s) => {
      const c = countsOf(s);
      return `Każda lampka nad niebieskim klockiem to [[fałszywy alarm]] (false positive): alarm bez problemu. ${fmtPct(FPR)} brzmi jak rzadka pomyłka, ale liczy się od ${fmtInt(c.healthy)} zdrowych sesji, a nie od ${fmtInt(c.sick)} chorych.\n\nPytanie z początku dotyczy tylko sesji, przy których alarm zadzwonił. Dlatego w następnym kroku zostawimy na scenie tylko ${fmtCount(c.alarms, 'sesję', 'sesje', 'sesji')} z alarmem.`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      return [
        fpFormula(c),
        {
          result: { label: 'wszystkie alarmy', value: c.alarms, text: fmtInt(c.alarms), tag: 'alarm' },
          expr: [{ label: 'prawdziwe alarmy', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' }, '+', { label: 'fałszywe alarmy', value: c.fp, text: fmtInt(c.fp), tag: 'alarm-falszywy' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'skan-zdrowe' }),
    animate: { duration: 4, frame: scanFrame('zdrowe') },
  },
  {
    id: 'zawezenie',
    title: 'Zawężamy świat do alarmów',
    what: (s) => {
      const c = countsOf(s);
      return `Zawężamy świat do sesji z alarmem: klocki bez lampki zapadają się pod podłogę. Zostaje ${klockow(c.alarms)}. Ustawiamy je w dwie grupy o tej samej podziałce: z lewej ${fmtInt(c.tp)} prawdziwych alarmów, z prawej ${fmtInt(c.fp)} fałszywych.`;
    },
    why: (s) => {
      const c = countsOf(s);
      const p = posterior(c);
      return `Alarm zadzwonił — wiemy więc tylko tyle, że sesja jest jedną z tych ${fmtInt(c.alarms)}. Szansę problemu liczymy wyłącznie wśród nich. To [[prawdopodobieństwo warunkowe]] (conditional probability): szansa problemu *pod warunkiem* alarmu. Ma też własną nazwę: [[wartość predykcyjna dodatnia]] (positive predictive value). Wychodzi ${fmtPct(p)}: prawdziwych jest tylko ${fmtInt(c.tp)} z ${alarmowDop(c.alarms)}.`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      return [{ ...posteriorFormula(c), note: `Dokładniej: ${fmtFixed(posterior(c), 3)}. Mniej więcej jeden alarm na ${fmtInt(Math.round(c.alarms / c.tp))} jest prawdziwy.` }];
    },
    apply: (s) => ({ ...s, phase: 'zawezenie' }),
    animate: { duration: 4.5, frame: narrowFrame },
  },
  {
    id: 'dlaczego',
    title: 'Dlaczego tak mało',
    what: (s) => {
      const c = countsOf(s);
      const back = c.fn === 1 ? 'Przeoczona sesja z problemem wraca spod podłogi i dołącza' : `Przeoczone sesje z problemem (${fmtInt(c.fn)}) wracają spod podłogi i dołączają`;
      return `${back} do lewej grupy. Teraz z lewej stoją wszystkie sesje z problemem — ${fmtInt(c.sick)}, z prawej ${fmtInt(c.fp)} fałszywych alarmów. [[tabela 2×2|Tabela 2×2]] (contingency table) w rogu zbiera cały dzień w czterech polach: problem jest albo nie, alarm zadzwonił albo nie.`;
    },
    why: (s) => {
      const c = countsOf(s);
      const perfect = blocksTheory(c.all, RATE, 1, FPR);
      return `Fałszywych alarmów jest więcej niż wszystkich problemów razem. Nawet detektor, który łapie każdy problem, dałby najwyżej ${fmtInt(perfect.truePositives)} prawdziwych alarmów na ${fmtInt(perfect.alarms)} — wciąż tylko ${fmtPct(perfect.posterior)}. Powód: zdrowych sesji jest ${krotnie(c.healthy / c.sick)} więcej niż chorych (${fmtInt(c.healthy)} na ${fmtInt(c.sick)}). Rzadka pomyłka na ogromnej grupie daje więcej alarmów niż częste trafienie na malutkiej.\n\nTak działa częstość bazowa: gdy problem jest rzadki, większość alarmów jest fałszywa, choć detektor jest dobry. Stąd częsta odpowiedź ${fmtPct(SENS)}: to czułość, czyli szansa alarmu pod warunkiem problemu. Pytanie brzmiało odwrotnie — o szansę problemu pod warunkiem alarmu. W następnym kroku zmienisz częstość bazową sam.`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      return [
        {
          result: { label: 'fałszywe alarmy na jedną sesję z problemem', value: c.fp / c.sick, text: fmtNum(c.fp / c.sick, 2) },
          expr: [{ label: 'fałszywe alarmy', value: c.fp, text: fmtInt(c.fp), tag: 'alarm-falszywy' }, '/', { label: 'wszystkie sesje z problemem', value: c.sick, text: fmtInt(c.sick), tag: 'problem' }],
        },
        {
          result: { label: 'częstość bazowa', value: c.sick / c.all, text: fmtNum(c.sick / c.all, 3), tag: 'problem' },
          expr: [{ label: 'sesje z problemem', value: c.sick, text: fmtInt(c.sick), tag: 'problem' }, '/', { label: 'wszystkie sesje', value: c.all, text: fmtInt(c.all), tag: 'sesje' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'dlaczego' }),
  },
  {
    id: 'suwak',
    title: 'Inna częstość problemu',
    what: (s) => {
      const w = s.slider!;
      const c = tally(w.problem, w.alarm);
      return `Zmieniamy tylko częstość problemu — suwakiem pod kartą. Detektor zostaje ten sam: czułość ${fmtPct(SENS)}, fałszywe alarmy ${fmtPct(FPR)}. Przy częstości ${fmtPct(w.rate)} problem ma ${fmtInt(c.sick)} z ${fmtInt(c.all)} sesji. Alarmów prawdziwych jest ${fmtInt(c.tp)}, fałszywych ${fmtInt(c.fp)}. Na scenie widać tylko sesje z alarmem.`;
    },
    why: () =>
      `Ten sam detektor daje bardzo różną wiarygodność alarmu — tak będziemy krótko nazywać szansę problemu pod warunkiem alarmu — zależnie od tego, jak częsty jest problem. Rachunek dla trzech częstości: ${refList()}. Sprawdź je suwakiem. Wniosek do pracy: zanim zaufasz alarmowi, zapytaj, jak często problem w ogóle występuje.\n\nW następnym kroku wracamy do ${fmtPct(RATE)} i sprawdzamy, co daje drugi alarm.`,
    formulas: (s) => {
      const w = s.slider!;
      const c = tally(w.problem, w.alarm);
      return [sickFormula(c, w.rate), tpFormula(c), fpFormula(c), { ...posteriorFormula(c), note: `Rachunek bez losowania (wzór z kroku ${krok('wzor')}): ${refList()}.` }];
    },
    controls: ['rate'],
    apply: (s, env) => {
      const rate = sliderRate(env);
      const w = drawWorld(env, { n: SESSIONS, rate, sens: SENS, fpr: FPR });
      return { ...s, phase: 'suwak', slider: { rate, problem: w.problem, alarm: w.alarms[0] } };
    },
  },
  {
    id: 'drugi',
    title: 'Drugi alarm',
    what: (s) => {
      const c = countsOf(s);
      const c2 = secondCounts(s);
      return `Wracamy do częstości ${fmtPct(RATE)} i do ${fmtInt(c.alarms)} sesji z alarmem. Detektor sprawdza każdą z nich drugi raz, niezależnie od pierwszego razu. Drugi alarm dostaje ${fmtInt(c2.tp)} z ${fmtInt(c2.sick)} sesji z problemem i ${fmtInt(c2.fp)} z ${fmtInt(c2.healthy)} zdrowych. Pozostałe sesje zapadają się pod podłogę.`;
    },
    why: (s) => {
      const p1 = posterior(countsOf(s));
      const c2 = secondCounts(s);
      return `Po pierwszym alarmie szansa problemu wynosi ${fmtPct(p1)}. W zawężonym świecie to jest nowa częstość problemu — punkt wyjścia drugiego rachunku. Liczymy dokładnie tak samo jak wcześniej, tylko na mniejszym świecie: prawdziwe alarmy z ${fmtInt(c2.sick)}, fałszywe z ${fmtInt(c2.healthy)}. Wychodzi ${fmtPct(posterior(c2))}.\n\nTak wygląda [[aktualizacja przekonania]] (belief update): wynik jednego rachunku staje się częstością bazową następnego. Warunek: drugie sprawdzenie myli się niezależnie od pierwszego. Gdyby powtarzało ten sam błąd, nic by nie dodało.`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      const c2 = secondCounts(s);
      const round = 'Klocków nie da się dzielić: wynik mnożenia zaokrąglamy do całych sesji.';
      return [
        { ...posteriorFormula(c, 'częstość problemu w zawężonym świecie (punkt wyjścia)'), note: `To wynik z kroku ${krok('zawezenie')}.` },
        { ...tpFormula(c2, 'drugi alarm przy sesji z problemem', 'alarm2-prawdziwy', 'sesje z problemem i pierwszym alarmem'), note: `${fmtInt(c2.sick)} × ${fmtNum(SENS, 3)} = ${fmtNum(c2.sick * SENS, 2)}. ${round}` },
        { ...fpFormula(c2, 'drugi alarm przy sesji bez problemu', 'alarm2-falszywy', 'sesje bez problemu z pierwszym alarmem'), note: `${fmtInt(c2.healthy)} × ${fmtNum(FPR, 3)} = ${fmtNum(c2.healthy * FPR, 2)}. ${round}` },
        {
          ...posteriorFormula(c2, 'szansa problemu po dwóch alarmach', ['alarm2-prawdziwy', 'alarm2']),
          // trzy miejsca po przecinku i procent z jednym miejscem: „0,785, czyli 78,5%" (nie „78%", które wygląda na błąd zaokrąglenia)
          note: `Rachunek bez zaokrągleń (wzór Bayesa dwa razy z rzędu): ${fmtFixed(theory(RATE).posterior, 3)}, potem ${fmtFixed(theory(theory(RATE).posterior).posterior, 3)}, czyli ${fmtPct(theory(theory(RATE).posterior).posterior, 1)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'drugi', slider: null }),
    animate: { duration: 5, frame: secondFrame },
  },
  {
    id: 'wzor',
    title: 'Jeden wzór',
    what: () =>
      `Zbieramy cały rachunek w jeden wzór. Na scenie drzewo: od wszystkich sesji, przez problem albo jego brak, do alarmu albo ciszy. Każda gałąź to mnożenie przez szansę z jej podpisu. Pod drzewem ta sama tabela co w kroku ${krok('dlaczego')}.`,
    why: (s) => {
      const c = countsOf(s);
      return `Wzór robi to samo co klocki, tylko na szansach zamiast na sesjach. W liczniku stoją prawdziwe alarmy: częstość problemu × czułość. W mianowniku wszystkie alarmy, czyli prawdziwe plus fałszywe: częstość problemu × czułość + (1 − częstość problemu) × odsetek fałszywych alarmów. „1 − częstość problemu” to część sesji bez problemu. To jest [[wzór Bayesa]] (Bayes' theorem). Gdy licznik i mianownik pomnożysz przez ${fmtInt(c.all)}, dostaniesz liczby klocków: ${fmtInt(c.tp)} i ${fmtInt(c.alarms)}. Pomnożenie obu przez tę samą liczbę nie zmienia wyniku dzielenia, dlatego ${fmtInt(c.tp)} / ${fmtInt(c.alarms)} daje ten sam wynik.\n\nPo co jeden wzór: przy innym detektorze albo innej częstości problemu nie musisz układać klocków. Podstawiasz trzy szanse i liczysz. Ten sam wzór w symbolach jest w zakładce Ściąga.`;
    },
    formulas: (s) => {
      const t = theory(RATE);
      const c = countsOf(s);
      return [
        {
          result: { label: 'szansa problemu pod warunkiem alarmu', value: t.posterior, text: fmtFixed(t.posterior, 3), tag: 'alarm-prawdziwy' },
          expr: [
            '(',
            rateTerm(RATE, 'problem'),
            '×',
            sensTerm,
            ')',
            '/',
            '(',
            rateTerm(RATE, 'problem'),
            '×',
            sensTerm,
            '+',
            '(',
            '1',
            '−',
            rateTerm(RATE, 'problem'),
            ')',
            '×',
            fprTerm,
            ')',
          ],
          note: `Na klockach: ${fmtInt(c.tp)} / ${fmtInt(c.alarms)} = ${fmtFixed(posterior(c), 3)} — ten sam wynik. Licznik ${fmtNum(RATE, 3)} × ${fmtNum(SENS, 3)} = ${fmtNum(t.pTrueAlarm, 4)} to ${fmtInt(c.tp)} z ${fmtInt(c.all)}, mianownik ${fmtNum(t.pAlarm, 4)} to ${fmtInt(c.alarms)} z ${fmtInt(c.all)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'wzor' }),
  },
];

// Teksty liczą numery kroków z STEP_ORDER (model.ts) — kolejność musi się zgadzać z listą kroków.
if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.7: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem tak, żeby przebieg domyślny był czytelny: żadne dwa rdzenie nie stoją obok siebie,
 * w każdej ćwiartce siatki są co najmniej 3 sesje z problemem, a przeoczony rdzeń nie stoi przy krawędzi
 * (patrz tests/lessons/2.7.test.ts: „przebieg domyślny"). Liczby (20, 19, 99) od ziarna nie zależą.
 */
export const DEFAULT_SEED_2_7 = 5;

const lesson: Lesson<State> = {
  id: '2.7',
  title: 'Alarm zadzwonił',
  part: 2,
  level: 'rdzeń',
  requires: ['2.4'],
  defaultSeed: DEFAULT_SEED_2_7,
  question: () =>
    `Detektor problemów z wydajnością wykrywa **${fmtPct(SENS)}** prawdziwych problemów i fałszywie alarmuje przy **${fmtPct(FPR)}** zdrowych sesji. Problem dotyczy **${fmtPct(RATE)}** sesji. Alarm właśnie zadzwonił — jaka jest szansa, że problem jest prawdziwy?`,
  params: [
    {
      id: 'rate',
      label: 'Częstość problemu',
      help: 'Jaka część wszystkich sesji ma prawdziwy problem. Czułość i fałszywe alarmy zostają bez zmian.',
      kind: 'slider',
      default: RATE,
      min: RATE_SLIDER.min,
      max: RATE_SLIDER.max,
      step: RATE_SLIDER.step,
      format: (v) => fmtPct(v),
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

/** Do testów: położenie klocka sesji i w siatce kroków. */
export const gridPlacement = (i: number): Vec3 => GRID_PLACE(i).at;
/** Do testów: klocki aktora o podanym id. */
export function actorItems(spec: SceneSpec, id: string): BlockItem[] {
  const a = spec.actors.find((x) => x.id === id);
  return a && a.kind === 'blocks' ? a.items : [];
}
