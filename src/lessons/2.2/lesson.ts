/**
 * LEKCJA 2.2 „Czy dwa awatary wystartują razem?” — wyniki, przestrzeń wyników, zdarzenie jako zbiór klocków.
 *
 * Układ plików lekcji:
 *   model.ts   — punkty startowe, zdarzenia, liczenie przez wypisanie, losowanie par,
 *   scene.ts   — układ siatki w pikselach, klocki, podpisy, ramki, pasek losowania,
 *   lesson.ts  — stan, siedem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan to faza + surowe pary z losowania sprawdzającego (krok 7). Rachunek „pasujące / wszystkie” nie zależy
 * od ziarna; liczby we wzorach i tekstach są liczone ze stałych model.ts i z par w stanie.
 */
import { lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtFraction, fmtInt, fmtList, fmtNum, fmtPct, plural, verbFor } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { BlockItem, Color, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import type { ZoneId } from '../../world';
import {
  A_HOL,
  A_TUNEL,
  DIAG,
  HOL,
  HOL_N,
  HOL_PAIRS,
  N,
  OTHER_ZONES,
  POINTS,
  P_SAME,
  SAME,
  SIM_EXPECTED,
  SIM_PAIRS,
  SIM_SD,
  SPACE,
  START_ZONES,
  STEP_ORDER,
  STREAM_SIM,
  TUNEL,
  drawSpawnPairs,
  guessVerdict,
  inEvent,
  stepNo,
  tallyPairs,
  zoneName,
  zonePairBlocks,
  type StepId,
} from './model';
import {
  barItems,
  blocksActor,
  bottomLabel,
  cellItem,
  cellLabel,
  eventColor,
  eventTag,
  frameSeries,
  gridGeo,
  pointHeaders,
  titleLabel,
  zoneHeaders,
  zonePairLabels,
  type Mode,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Krok 7: wylosowane pary [a0, b0, a1, b1, …] (indeksy punktów). Wcześniej null. */
  sim: Uint8Array | null;
}

export const PREDICT_COUNT = '2.2-p-wyniki';
export const PREDICT_SAME = '2.2-p-ta-sama';

function setup(): State {
  return { phase: 'pytanie', sim: null };
}

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

const HOL_NAME = zoneName(HOL);
const TUNEL_NAME = zoneName(TUNEL);
const ZONE2 = START_ZONES[1];
const wynikow = (n: number): string => fmtCount(n, 'wynik', 'wyniki', 'wyników');
const klockow = (n: number): string => fmtCount(n, 'klocek', 'klocki', 'klocków');
const par = (n: number): string => fmtCount(n, 'para', 'pary', 'par');
const krok = (id: StepId): string => fmtInt(stepNo(id));
const HOL_LABELS = POINTS.filter((p) => p.zone === HOL).map((p) => p.label);
/** Pary dwóch różnych punktów Holu, jako komórki i jako napis „(Hol-1, Hol-2) i (Hol-2, Hol-1)”. */
const HOL_CELLS: Array<[number, number]> = [];
POINTS.forEach((p, a) => POINTS.forEach((q, b) => a !== b && p.zone === HOL && q.zone === HOL && HOL_CELLS.push([a, b])));
const HOL_PAIR_TEXT = fmtList(HOL_CELLS.map(([a, b]) => `(${POINTS[a].label}, ${POINTS[b].label})`));
/** Przykład pary uporządkowanej: pierwszy punkt Holu i punkt na Tarasie. */
const EX_A = POINTS[0].label;
const EX_B = POINTS[POINTS.findIndex((p) => p.zone === 'taras')].label;
const GRID_TITLE = 'wiersz: punkt startowy A · kolumna: punkt startowy B';

// ───────────────────────────── obraz ─────────────────────────────

const GEO = gridGeo(POINTS, SCENE_AREA.kroki, { zoneGaps: true, bar: true });
const ALL: Array<[number, number]> = [];
for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) ALL.push([a, b]);

interface Look {
  mode?: Mode;
  cells?: Array<[number, number]>;
  color(a: number, b: number): Color;
  tags?(a: number, b: number): string[];
  labels: LabelItem[];
  frames?: Array<[number, number]>;
  bar?: BlockItem[];
  dots?: BlockItem[];
  caption: string;
}

/** Zawsze te same aktory (o stałych id), żeby przejścia i animacje nie gubiły niczego skokiem. */
function scene(o: Look): SceneSpec {
  const mode = o.mode ?? 'punkty';
  const items = (o.cells ?? ALL).map(([a, b]) => cellItem(GEO, POINTS, a, b, mode, { color: o.color(a, b), tags: o.tags?.(a, b) }));
  return {
    camera: GEO.cam,
    actors: [
      blocksActor('wyniki', items),
      blocksActor('pasek', o.bar ?? []),
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: o.dots ?? [] },
      { kind: 'lines', id: 'ramki', series: frameSeries(GEO, o.frames ?? [], mode) },
      { kind: 'labels', id: 'podpisy', items: o.labels },
    ],
    caption: o.caption,
  };
}

const COLUMN: Array<[number, number]> = POINTS.map((_, a) => [a, 0]);
const sameTags = (a: number, b: number): string[] => [eventTag('ta-sama', POINTS, a, b), ...(a === b ? ['przekatna'] : inEvent('ta-sama', POINTS, a, b) ? ['hol-para'] : [])];
const sameColor = (a: number, b: number): Color => eventColor('ta-sama', POINTS, a, b);

function columnScene(title: string, caption: string): SceneSpec {
  return scene({
    cells: COLUMN,
    color: () => 'neutral',
    tags: (a) => (POINTS[a].zone === HOL ? ['hol'] : []),
    labels: [titleLabel(GEO, title), ...pointHeaders(GEO, POINTS, { rows: true })],
    caption,
  });
}

function gridLabels(extra: LabelItem[]): LabelItem[] {
  return [titleLabel(GEO, GRID_TITLE), ...pointHeaders(GEO, POINTS), ...extra];
}

function simLabels(s: State, upto: number): LabelItem[] {
  const t = tallyPairs(s.sim!, POINTS, 'ta-sama', upto);
  return [
    ...gridLabels([bottomLabel(GEO, `ta sama strefa: ${fmtInt(t.match)} z ${par(upto)}`)]),
    ...(upto > 0 ? ALL.map(([a, b]) => cellLabel(GEO, a, b, 'punkty', fmtInt(t.cells[a * N + b]))) : []),
  ];
}

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return columnScene(`punkty startowe Stacji: ${fmtInt(N)}`, `Każdy klocek to jeden punkt startowy; podpis mówi, w której strefie leży. ${fmtCount(HOL_N, 'punkt', 'punkty', 'punktów')} ${verbFor(HOL_N, 'jest', 'są', 'jest')} w strefie ${HOL_NAME}.`);
    case 'jeden':
      return columnScene(`awatar A: ${wynikow(N)}`, `Jeden awatar: ${klockow(N)}, po jednym na każdy punkt startowy. Najedź na składnik wzoru, a podświetlą się punkty strefy ${HOL_NAME}.`);
    case 'siatka':
      return scene({ color: () => 'neutral', labels: gridLabels([bottomLabel(GEO, `wszystkie wyniki: ${fmtInt(SPACE.all)}`, 'ink', ['wynik'])]), caption: 'Każdy klocek to para: wiersz mówi, gdzie startuje A, kolumna — gdzie B. Najedź na klocek, żeby zobaczyć jego parę.' });
    case 'rowne':
      return scene({
        color: () => 'neutral',
        labels: gridLabels([bottomLabel(GEO, `każdy wynik: szansa ${fmtFraction(1, SPACE.all)}`, 'ink', ['wynik']), ...ALL.map(([a, b]) => cellLabel(GEO, a, b, 'punkty', fmtFraction(1, SPACE.all).replace(/ /g, '')))]),
        caption: 'W każdym klocku ta sama szansa: żaden wynik nie jest wyróżniony.',
      });
    case 'zdarzenie':
      return scene({
        color: (a, b) => eventColor('a-hol', POINTS, a, b),
        tags: (a, b) => [eventTag('a-hol', POINTS, a, b)],
        labels: gridLabels([bottomLabel(GEO, `A w strefie ${HOL_NAME}: ${fmtInt(A_HOL.match)} z ${fmtInt(A_HOL.all)}`)]),
        caption: `Pomarańczowe klocki należą do zdarzenia „A startuje w strefie ${HOL_NAME}”, niebieskie nie.`,
      });
    case 'ta-sama':
      return scene({
        color: sameColor,
        tags: sameTags,
        frames: HOL_CELLS,
        labels: gridLabels([bottomLabel(GEO, `ta sama strefa: ${fmtInt(SAME.match)} z ${fmtInt(SAME.all)}`)]),
        caption: `Pomarańczowe: oba awatary w tej samej strefie. W ramkach dwa klocki spoza przekątnej — różne punkty strefy ${HOL_NAME}.`,
      });
    case 'strefy':
      return scene({
        mode: 'strefy',
        color: sameColor,
        tags: (a, b) => [eventTag('ta-sama', POINTS, a, b), `para-${POINTS[a].zone}-${POINTS[b].zone}`],
        labels: [titleLabel(GEO, 'wiersz: strefa A · kolumna: strefa B'), ...zoneHeaders(GEO, POINTS), ...zonePairLabels(GEO, POINTS), bottomLabel(GEO, `na przekątnej: ${fmtInt(START_ZONES.length)} z ${fmtInt(START_ZONES.length ** 2)} par stref, ale ${fmtInt(SAME.match)} z ${fmtInt(SAME.all)} klocków`)],
        caption: 'Klocki jednej pary stref stykają się w prostokąt. Liczba w prostokącie: ile ma klocków. Pomarańczowe prostokąty to ta sama strefa.',
      });
    case 'losowanie': {
      const t = tallyPairs(s.sim!, POINTS, 'ta-sama');
      return scene({
        color: sameColor,
        tags: (a, b) => [eventTag('ta-sama', POINTS, a, b)],
        labels: simLabels(s, SIM_PAIRS),
        bar: barItems(GEO, t.match, SIM_PAIRS, SIM_PAIRS),
        caption: `Liczba w klocku: ile z ${par(SIM_PAIRS)} tam wpadło. Pasek z prawej: wszystkie pary, pomarańczowa część — pary w tej samej strefie.`,
      });
    }
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 2: każdy klocek kolumny awatara A rozciąga się w rząd — klocki B wyjeżdżają w prawo. */
function gridFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const STAGGER = 0.1;
  const MOVE = 0.45;
  const items = ALL.map(([a, b]) => {
    const p = b === 0 ? 1 : phase(t, (b - 1) * STAGGER, (b - 1) * STAGGER + MOVE);
    const [x0, y0] = GEO.cell(a, 0, 'punkty');
    const [x1, y1] = GEO.cell(a, b, 'punkty');
    return cellItem(GEO, POINTS, a, b, 'punkty', { color: 'neutral', pos: [x0 + (x1 - x0) * p, y0 + (y1 - y0) * p], opacity: b === 0 ? 1 : Math.min(1, p * 3) });
  });
  const head = phase(t, 0.55, 0.95);
  return {
    camera: GEO.cam,
    actors: [
      blocksActor('wyniki', items),
      blocksActor('pasek', []),
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: [] },
      { kind: 'lines', id: 'ramki', series: [] },
      { kind: 'labels', id: 'podpisy', items: [titleLabel(GEO, GRID_TITLE), ...pointHeaders(GEO, POINTS, { rows: true }), ...pointHeaders(GEO, POINTS, { cols: true }, head)] },
    ],
    caption: 'Dla każdego punktu A dochodzi tyle klocków, ile punktów może wybrać B.',
  };
}

/** Krok 5: zapala się przekątna, potem migają dwa klocki z różnymi punktami Holu. */
function sameFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const DIAG_END = 0.45;
  const FLASH_END = 0.9;
  const holPair = (a: number, b: number): boolean => a !== b && inEvent('ta-sama', POINTS, a, b);
  const color = (a: number, b: number): Color => {
    if (a === b) return t >= 0.05 + (a / N) * (DIAG_END - 0.05) ? 'orange' : 'neutral';
    if (holPair(a, b)) {
      if (t < DIAG_END) return 'neutral';
      if (t < FLASH_END) return Math.floor((t - DIAG_END) / 0.075) % 2 === 0 ? 'orange' : 'neutral';
      return 'orange';
    }
    return t >= FLASH_END ? 'blue' : 'neutral';
  };
  const spec = scene({
    color,
    tags: sameTags,
    labels: gridLabels([]),
    caption: t < DIAG_END ? 'Przekątna: A i B w tym samym punkcie.' : `Dwa klocki spoza przekątnej: różne punkty, ta sama strefa ${HOL_NAME}.`,
  });
  const frames = frameSeries(GEO, HOL_CELLS, 'punkty', phase(t, DIAG_END, DIAG_END + 0.1));
  return { ...spec, actors: spec.actors.map((x) => (x.id === 'ramki' ? { kind: 'lines', id: 'ramki', series: t < DIAG_END ? [] : frames } : x)) };
}

/** Pseudolosowe, ale stałe przesunięcie kropki w komórce (z numeru pary). */
const jitter = (i: number, k: number): number => (((i + 1) * (k === 0 ? 0.6180339887 : 0.7548776662)) % 1) - 0.5;
const DOTS = 30;

/** Krok 7, początek: prostokąty stref rozsuwają się z powrotem w siatkę punktów. */
const BACK = 0.15;
function backFrame(prev: State, p: number): SceneSpec {
  const from = view(prev);
  const fromLabels = from.actors.find((x) => x.kind === 'labels');
  const spec = scene({ color: sameColor, tags: (a, b) => [eventTag('ta-sama', POINTS, a, b)], labels: [], caption: 'Wracamy do siatki punktów.' });
  const items = ALL.map(([a, b]) => {
    const [x0, y0] = GEO.cell(a, b, 'strefy');
    const [x1, y1] = GEO.cell(a, b, 'punkty');
    const size = lerp(GEO.size('strefy'), GEO.size('punkty'), p);
    return cellItem(GEO, POINTS, a, b, 'punkty', { color: sameColor(a, b), tags: [eventTag('ta-sama', POINTS, a, b)], pos: [lerp(x0, x1, p), lerp(y0, y1, p)], size });
  });
  // stare podpisy gasną w pierwszej połowie, nowe pojawiają się w drugiej — nie stoją na sobie
  const old = fromLabels && fromLabels.kind === 'labels' ? fromLabels.items : [];
  const labels: LabelItem[] = [
    ...old.map((l) => ({ ...l, key: `z-${l.key}`, opacity: Math.max(0, 1 - 2 * p) })),
    ...gridLabels([]).map((l) => ({ ...l, opacity: Math.max(0, 2 * p - 1) })),
  ];
  return { ...spec, actors: spec.actors.map((x) => (x.id === 'wyniki' ? blocksActor('wyniki', items) : x.id === 'podpisy' ? { kind: 'labels', id: 'podpisy', items: labels } : x)) };
}

/** Krok 7: pary wpadają do komórek, liczniki i pasek rosną. */
function simFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  if (t < BACK) return backFrame(prev, phase(t, 0, BACK));
  const upto = Math.round(((t - BACK) / (1 - BACK)) * SIM_PAIRS);
  const pairs = next.sim!;
  const tally = tallyPairs(pairs, POINTS, 'ta-sama', upto);
  const dots: BlockItem[] = [];
  for (let i = Math.max(0, upto - DOTS); i < upto; i++) {
    const [x, y] = GEO.cell(pairs[2 * i], pairs[2 * i + 1], 'punkty');
    const age = (upto - i) / DOTS;
    dots.push({ key: `d-${i}`, pos: [x + jitter(i, 0) * GEO.pitch * 0.6, y + jitter(i, 1) * GEO.pitch * 0.6, 0.5], size: GEO.pitch * 0.14, color: 'accent', opacity: 1 - age * 0.8 });
  }
  return scene({
    color: sameColor,
    tags: (a, b) => [eventTag('ta-sama', POINTS, a, b)],
    labels: simLabels(next, upto),
    bar: barItems(GEO, tally.match, upto, SIM_PAIRS),
    dots,
    caption: `Wylosowane pary: ${fmtInt(upto)} z ${fmtInt(SIM_PAIRS)}.`,
  });
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string = fmtInt(value), tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const allTerm = (label = 'wszystkie wyniki') => term(label, SPACE.all, fmtInt(SPACE.all), 'wynik');

function ratio(label: string, match: number, matchLabel: string, all = SPACE.all, allLabel = 'wszystkie wyniki', digits = 2, tag = 'pasuje'): LiveFormula {
  const v = match / all;
  return {
    result: term(label, v, Number.isInteger(v) ? fmtInt(v) : fmtFixed(v, digits)),
    expr: [term(matchLabel, match, fmtInt(match), tag), '/', term(allLabel, all, fmtInt(all), 'wynik')],
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

const pts = (v: number): string => fmtPct(v / 100);

const predictCount: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_COUNT,
  title: 'ile wyników ma para startów',
  prompt: `Awatar A ląduje w jednym z ${fmtInt(N)} punktów startowych, awatar B też — niezależnie od A. **Ile różnych wyników ma para startów, czyli „kto gdzie”?** Jeden wynik to na przykład „A w punkcie ${EX_A}, B w punkcie ${EX_B}”.`,
  input: { type: 'number', min: 1, max: 100, step: 1, format: wynikow },
  hints: [
    `Wypisz wszystkie wyniki, w których A startuje w punkcie ${EX_A}. Ile ich jest? A ile jest punktów, w których może wystartować A?`,
    `Dla każdego punktu A jest tyle wyników, ile punktów może wybrać B, czyli ${fmtInt(N)}. Punktów A też jest ${fmtInt(N)}.`,
    `liczba wyników = wyniki awatara A × wyniki awatara B = ${fmtInt(N)} × ${fmtInt(N)} = ${fmtInt(N * N)}: ${fmtInt(N)} rzędów po ${klockow(N)}.`,
  ],
  explanation: 'Przy dwóch częściach wynikiem jest para punktów, więc liczby wyników obu części się mnożą.',
  reveal(answer) {
    const g = Math.round(Number(answer));
    const truth = SPACE.all;
    const verdict = g === truth ? 'trafione' : Math.abs(g - truth) <= N ? 'blisko' : 'daleko';
    let comment: string;
    if (g === truth) comment = `Dokładnie: ${fmtInt(N)} rzędów po ${klockow(N)}. Każdy punkt A łączy się z każdym punktem B.`;
    else if (g === N + N) comment = `${fmtInt(N)} + ${fmtInt(N)} to wyniki obu awatarów dodane do siebie. Ale wynikiem jest para — do każdego punktu A dochodzi każdy z ${fmtInt(N)} punktów B, więc się mnoży.`;
    else if (g === (N * (N + 1)) / 2) comment = `${fmtInt(g)} to pary bez kolejności. Tymczasem „A w punkcie ${EX_A}, B w punkcie ${EX_B}” i odwrotnie to dwa różne starty — dwa różne klocki.`;
    else if (g === N * (N - 1)) comment = `${fmtInt(g)} pomija pary, w których oba awatary trafiają w ten sam punkt. Nic tego nie zabrania — to klocki na przekątnej.`;
    else comment = `Policz klocki na scenie: ${fmtInt(N)} rzędów (punkty A) po ${klockow(N)} (punkty B).`;
    return { truthText: wynikow(truth), verdict, comment };
  },
  samples: { correct: SPACE.all, wrong: N + N },
};

const predictSame: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SAME,
  title: 'szansa, że oba w tej samej strefie',
  prompt: `Dwa awatary startują niezależnie, każdy w losowym z ${fmtInt(N)} punktów: ${fmtInt(HOL_N)} w strefie ${HOL_NAME}, po jednym w strefach ${fmtList(OTHER_ZONES.map(zoneName))}. **Jaka jest szansa, że wylądują w tej samej strefie?** Najpierw ustaw suwak tam, gdzie podpowiada intuicja; podpowiedzi pokażą, jak to policzyć na klockach.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: pts },
  hints: [
    'Pomyśl, które klocki siatki pasują. Czy to tylko te, w których A i B lądują w tym samym punkcie?',
    `Przekątna to ${klockow(DIAG)}. W strefie ${HOL_NAME} są ${fmtInt(HOL_N)} punkty — sprawdź pary, w których A i B są w różnych punktach tej strefy.`,
    `pasujące wyniki = przekątna + pary różnych punktów strefy ${HOL_NAME} = ${fmtInt(DIAG)} + ${fmtInt(HOL_PAIRS)} = ${fmtInt(SAME.match)}; szansa = ${fmtInt(SAME.match)} / ${fmtInt(SAME.all)} ≈ ${fmtFixed(P_SAME, 2)}, czyli ok. ${fmtPct(P_SAME)}.`,
  ],
  explanation: 'Na siatce wystarczy zaznaczyć pasujące klocki i je policzyć — także te spoza przekątnej.',
  reveal(answer) {
    const g = Math.round(Number(answer));
    const verdict = guessVerdict(g, P_SAME);
    let comment: string;
    if (g === Math.round(100 / N)) comment = `${pts(g)} to ${fmtFraction(1, N)}: szansa, że B trafi w ten sam *punkt* co A — sama przekątna. Ta sama *strefa* to więcej klocków: dochodzą ${fmtInt(HOL_PAIRS)} pary różnych punktów strefy ${HOL_NAME}.`;
    else if (g === Math.round(100 / START_ZONES.length)) comment = `${pts(g)} to ${fmtFraction(1, START_ZONES.length)}: ${fmtInt(START_ZONES.length)} stref potraktowanych jak ${fmtInt(START_ZONES.length)} równie możliwych wyników. Ale w strefie ${HOL_NAME} są ${fmtInt(HOL_N)} punkty, więc strefy nie są równie prawdopodobne. Krok ${krok('strefy')} pokaże to na klockach.`;
    else if (verdict === 'trafione') comment = `Trafiłeś: policzone zostały też pary różnych punktów strefy ${HOL_NAME}.`;
    else if (g * SAME.all > SAME.match * 100) comment = 'Typ był za wysoki. Policz pomarańczowe klocki: przekątna i dwa klocki w ramkach — reszta siatki nie pasuje.';
    else comment = `Typ był za niski. Poza przekątną pasują jeszcze ${klockow(HOL_PAIRS)} w ramkach: różne punkty, ta sama strefa ${HOL_NAME}.`;
    return { truthText: `${fmtPct(P_SAME)} (${fmtInt(SAME.match)} z ${wynikow(SAME.all)})`, verdict, comment };
  },
  samples: { correct: Math.round(P_SAME * 100), wrong: Math.round(100 / N) },
};

// ───────────────────────────── kroki ─────────────────────────────

const ZONE_N = START_ZONES.length;
const HOLxHOL = zonePairBlocks(POINTS, HOL, HOL);
const HOLxZ2 = zonePairBlocks(POINTS, HOL, ZONE2);
const Z2xZ2 = zonePairBlocks(POINTS, ZONE2, ZONE2);
const DIAG_BLOCKS = START_ZONES.map((z) => zonePairBlocks(POINTS, z, z));
const pairName = (z: ZoneId): string => `${zoneName(z)} × ${zoneName(z)}`;

function simCounts(s: State): { match: number; f: number } {
  const t = tallyPairs(s.sim!, POINTS, 'ta-sama');
  return { match: t.match, f: t.match / t.all };
}

const steps: Array<Step<State>> = [
  {
    id: 'jeden',
    title: `Jeden awatar: ${wynikow(N)}`,
    what: () =>
      `Na scenie ${klockow(N)} w jednej kolumnie — po jednym na każdy punkt startowy Stacji. Awatar A pojawia się w jednym z nich. Jak pod koniec lekcji 2.1: każdy punkt to jeden możliwy [[wynik]] (outcome), a lista wszystkich wyników naraz to [[przestrzeń wyników]] (sample space). ${fmtCount(HOL_N, 'punkt', 'punkty', 'punktów')} ${verbFor(HOL_N, 'leży', 'leżą', 'leży')} w strefie ${HOL_NAME}, więc szansa startu w tej strefie to punkty w niej podzielone przez wszystkie punkty.`,
    why: () =>
      `Nazywamy dwie rzeczy, które za chwilę się rozrosną: pojedynczy wynik i całą listę wyników. Przy jednym awatarze lista ma ${fmtInt(N)} pozycji. Gdy dojdzie drugi awatar, wynikiem stanie się para punktów, a lista urośnie.`,
    formulas: () => [
      {
        ...ratio(`szansa startu w strefie ${HOL_NAME}`, HOL_N, `punkty w strefie ${HOL_NAME}`, N, 'wszystkie punkty', 2, 'hol'),
        note: 'Najedź na składnik wzoru: na scenie podświetlą się punkty, które liczy.',
      },
    ],
    apply: (s) => ({ ...s, phase: 'jeden' }),
  },
  {
    id: 'siatka',
    title: 'Dwa awatary: każdy z każdym',
    what: () =>
      `Dokładamy awatara B. Każdy klocek awatara A rozciągnął się w rząd ${klockow(N)} — po jednym na każdy punkt, w którym może wylądować B. Wiersz to punkt A, kolumna to punkt B. Klocek to jeden wynik: para „gdzie A, gdzie B”. Najedź na klocek, żeby zobaczyć jego parę.`,
    why: () =>
      `Przy dwóch częściach wynikiem jest para, więc liczba wyników się mnoży, a nie dodaje: każdy z ${fmtInt(N)} punktów A łączy się z każdym z ${fmtInt(N)} punktów B. W parze liczy się kolejność — to [[para uporządkowana]] (ordered pair): (${EX_A}, ${EX_B}) znaczy „A w punkcie ${EX_A}, B w punkcie ${EX_B}”, a (${EX_B}, ${EX_A}) to inny klocek. Zanim zaczniemy liczyć na tej siatce, trzeba sprawdzić, czy wszystkie klocki są równie możliwe.`,
    formulas: () => [
      {
        result: allTerm('liczba wyników'),
        expr: [term('wyniki awatara A', N), '×', term('wyniki awatara B', N)],
      },
    ],
    predict: predictCount,
    apply: (s) => ({ ...s, phase: 'siatka' }),
    animate: { duration: 3.5, frame: gridFrame, lead: 'Dokładamy awatara B. Każdy klocek awatara A rozciąga się w rząd: jeden klocek na każdy punkt, w którym może wylądować B.' },
  },
  {
    id: 'rowne',
    title: `Czy wszystkie ${fmtInt(SPACE.all)} są równie możliwe?`,
    what: () =>
      `Sprawdzamy warunek, bez którego dalsze liczenie nie ma sensu. Każdy awatar wybiera punkt sam, każdy punkt z szansą ${fmtFraction(1, N)}. Wybór A nic nie mówi o wyborze B — to [[niezależność]] z lekcji 2.1. Dlatego żadna para nie jest wyróżniona: każdy z ${klockow(SPACE.all)} ma tę samą szansę, ${fmtFraction(1, SPACE.all)}. Na scenie ta szansa stoi w każdym klocku.`,
    why: () =>
      `Wzór „pasujące / wszystkie” działa tylko wtedy, gdy wyniki są [[wyniki jednakowo prawdopodobne|jednakowo prawdopodobne]] (equally likely outcomes). Tu są, bo punkty są równie prawdopodobne, a awatary wybierają niezależnie. Skoro każdy klocek waży tyle samo, szansę dowolnego pytania o starty policzymy, licząc klocki.`,
    formulas: () => [
      {
        result: term('szansa jednego wyniku', 1 / SPACE.all, fmtFixed(1 / SPACE.all, 3)),
        expr: [term('jeden wynik', 1), '/', allTerm('liczba wszystkich wyników')],
        note: `Tak samo dla każdego z ${klockow(SPACE.all)}.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'rowne' }),
  },
  {
    id: 'zdarzenie',
    title: 'Zdarzenie to zbiór klocków',
    what: () =>
      `Pytamy: czy awatar A startuje w strefie ${HOL_NAME}? Pasują wszystkie klocki z wierszy ${fmtList(HOL_LABELS)} — są pomarańczowe, reszta niebieska. Takie wybrane klocki to [[zdarzenie]] (event): zachodzi, gdy wypadnie którykolwiek z nich. Pasujących jest ${fmtInt(A_HOL.match)} z ${fmtInt(A_HOL.all)} — to ta sama część całości co ${fmtInt(HOL_N)} z ${fmtInt(N)} w kroku ${krok('jeden')}, choć teraz liczymy na parach.\n\nDwa skrajne przypadki. „A startuje w strefie ${TUNEL_NAME}” nie ma ani jednego klocka, bo w tej strefie nie ma punktu startowego: to [[zdarzenie niemożliwe]] (impossible event), szansa ${fmtInt(A_TUNEL.match / SPACE.all)}. „A startuje gdziekolwiek” to cała siatka: [[zdarzenie pewne]] (certain event), szansa ${fmtInt(SPACE.all / SPACE.all)}.`,
    why: () =>
      `Zdarzenie to po prostu wybrane klocki przestrzeni wyników, a jego szansa to liczba tych klocków podzielona przez ${fmtInt(SPACE.all)}. Każde pytanie o starty da się więc zamienić w zaznaczanie klocków. Tak policzymy pytanie projektanta: najpierw zaznaczymy klocki „ta sama strefa”, potem je policzymy.`,
    formulas: () => [
      {
        result: term('pasujące wyniki', A_HOL.match, fmtInt(A_HOL.match), 'pasuje'),
        expr: [term(`wiersze strefy ${HOL_NAME}`, HOL_N), '×', term('klocki w wierszu', N)],
      },
      { ...ratio(`szansa „A w strefie ${HOL_NAME}”`, A_HOL.match, 'pasujące wyniki'), note: `Ta sama szansa co ${fmtInt(HOL_N)} / ${fmtInt(N)} w kroku ${krok('jeden')}.` },
      ratio(`szansa „A w strefie ${TUNEL_NAME}”`, A_TUNEL.match, 'pasujące wyniki'),
      ratio('szansa „A gdziekolwiek”', SPACE.all, 'pasujące wyniki'),
    ],
    apply: (s) => ({ ...s, phase: 'zdarzenie' }),
  },
  {
    id: 'ta-sama',
    title: 'Oba w tej samej strefie',
    what: () =>
      `Zaznaczamy zdarzenie z pytania: oba awatary w tej samej strefie. Najpierw zapala się przekątna — ${klockow(DIAG)}, w których A i B lądują w tym samym punkcie. Potem ${verbFor(HOL_PAIRS, 'dochodzi', 'dochodzą', 'dochodzi')} ${klockow(HOL_PAIRS)} w ramkach: ${HOL_PAIR_TEXT} — różne punkty, ale ta sama strefa ${HOL_NAME}. Pasujących jest ${fmtInt(SAME.match)} z ${fmtInt(SAME.all)}.`,
    why: () =>
      `Wypisanie wszystkich wyników łapie przypadki, które umykają intuicji: dwa różne punkty w tej samej strefie. Kto liczy tylko „B trafia w punkt A”, gubi klocki w ramkach i dostaje ${fmtFraction(1, N)}. Kto liczy strefy jak równe wyniki, dostaje ${fmtFraction(1, ZONE_N)}. Klocki dają ${fmtFraction(SAME.match, SAME.all)} — więcej niż jedno i drugie. Skąd się bierze ${fmtFraction(1, ZONE_N)} i czemu jest zły, pokazuje następny krok.`,
    formulas: () => [
      {
        result: term('pasujące wyniki', SAME.match, fmtInt(SAME.match), 'pasuje'),
        expr: [term('przekątna (ten sam punkt)', DIAG, fmtInt(DIAG), 'przekatna'), '+', term(`różne punkty strefy ${HOL_NAME}`, HOL_PAIRS, fmtInt(HOL_PAIRS), 'hol-para')],
      },
      ratio('szansa tej samej strefy', SAME.match, 'pasujące wyniki'),
    ],
    predict: predictSame,
    apply: (s) => ({ ...s, phase: 'ta-sama' }),
    animate: { duration: 4, frame: sameFrame, lead: 'Zapalamy wyniki, w których oba awatary startują w tej samej strefie.' },
  },
  {
    id: 'strefy',
    title: `Dlaczego nie ${fmtFraction(1, ZONE_N)}`,
    what: () =>
      `Zmieniamy widok: klocki tej samej pary stref zsuwają się w jeden prostokąt. Wychodzi siatka ${fmtInt(ZONE_N)} × ${fmtInt(ZONE_N)} = ${fmtInt(ZONE_N * ZONE_N)} prostokątów. Na przekątnej stoi ${fmtInt(ZONE_N)} par stref, więc kusi rachunek ${fmtInt(ZONE_N)} / ${fmtInt(ZONE_N * ZONE_N)} = ${fmtFixed(1 / ZONE_N, 2)}. Ale prostokąty mają różne pola: ${pairName(HOL)} ma ${klockow(HOLxHOL)}, ${zoneName(HOL)} × ${zoneName(ZONE2)} — ${fmtInt(HOLxZ2)}, ${pairName(ZONE2)} — ${fmtInt(Z2xZ2)}. Liczba w prostokącie mówi, ile ma klocków.`,
    why: () =>
      `Liczyć można tylko wyniki jednakowo prawdopodobne. Pary stref takie nie są: prostokąt ${pairName(HOL)} zbiera ${klockow(HOLxHOL)}, a ${pairName(ZONE2)} — ${klockow(Z2xZ2)}, i każdy klocek waży tyle samo. Na przekątnej leży ${DIAG_BLOCKS.map(fmtInt).join(' + ')} = ${fmtInt(SAME.match)} klocków z ${fmtInt(SAME.all)} — ten sam wynik co w kroku ${krok('ta-sama')}. Został sprawdzian: czy losowanie startów daje to samo?`,
    formulas: () => [
      {
        ...ratio('szansa, gdyby pary stref były równie możliwe', ZONE_N, 'pary stref na przekątnej', ZONE_N * ZONE_N, 'wszystkie pary stref'),
        note: 'Błędny skrót: każdy prostokąt liczy się tu jak jeden wynik, a prostokąty mają różne pola.',
      },
      {
        result: term('szansa tej samej strefy', P_SAME, fmtFixed(P_SAME, 2)),
        expr: ['(', ...START_ZONES.flatMap((z, k) => [...(k > 0 ? ['+'] : []), term(`klocki ${pairName(z)}`, DIAG_BLOCKS[k], fmtInt(DIAG_BLOCKS[k]), `para-${z}-${z}`)]), ')', '/', allTerm('wszystkie klocki')],
      },
    ],
    apply: (s) => ({ ...s, phase: 'strefy' }),
  },
  {
    id: 'losowanie',
    title: 'Sprawdzian losowaniem i odpowiedź',
    what: (s) => {
      const c = simCounts(s);
      return `Losujemy ${par(SIM_PAIRS)} startów z generatora Stacji i każdą wrzucamy do jej komórki. Liczba w klocku mówi, ile par tam wpadło — średnio ${fmtInt(SIM_PAIRS / SPACE.all)} na komórkę (${fmtInt(SIM_PAIRS)} / ${fmtInt(SPACE.all)}). Pasek z prawej zbiera wszystkie pary: pomarańczowa część to pary w tej samej strefie. Takich par wyszło ${fmtInt(c.match)}, czyli [[częstość]] (relative frequency) ${fmtFixed(c.f, 3)} — obok rachunku ${fmtFixed(P_SAME, 3)}.`;
    },
    why: (s) => {
      const c = simCounts(s);
      const dev = Math.abs(c.match - SIM_EXPECTED);
      const spread = dev <= SIM_SD ? 'mieści się w typowym rozrzucie' : dev <= 2 * SIM_SD ? 'odbiega trochę bardziej niż typowo, ale to wciąż zwykły los' : 'odbiega wyjątkowo mocno, choć częstość dalej jest blisko rachunku';
      return `Rachunek bez losowania i losowanie dają prawie to samo — tak działa [[prawo wielkich liczb]] z lekcji 2.1. Spodziewamy się ${par(SIM_EXPECTED)}, a typowy rozrzut przy ${fmtInt(SIM_PAIRS)} parach to ±${fmtInt(SIM_SD)}; wynik ${fmtInt(c.match)} ${spread}. Rachunek jest szybszy i dokładny, losowanie tylko go potwierdza.\n\nOdpowiedź dla projektanta: szansa, że dwa awatary od pierwszej sekundy będą w tej samej strefie, wynosi ${fmtFraction(SAME.match, SAME.all)} ≈ ${fmtPct(P_SAME)} — mniej więcej raz na ${fmtNum(1 / P_SAME, 1)} ${plural(1 / P_SAME, 'logowanie', 'logowania', 'logowań', 'logowania')} dwóch awatarów w tej samej sekundzie.`;
    },
    formulas: (s) => {
      const c = simCounts(s);
      return [
        {
          result: term('częstość tej samej strefy', c.f, fmtFixed(c.f, 3)),
          expr: [term('pary w tej samej strefie', c.match, fmtInt(c.match), 'pasuje'), '/', term('wszystkie pary', SIM_PAIRS, fmtInt(SIM_PAIRS))],
        },
        {
          ...ratio('szansa z rachunku', SAME.match, 'pasujące wyniki', SPACE.all, 'wszystkie wyniki', 3),
          note: `Oczekiwana liczba par: ${fmtInt(SIM_PAIRS)} × ${fmtInt(SAME.match)} / ${fmtInt(SAME.all)} = ${fmtInt(SIM_EXPECTED)}, typowy rozrzut ±${fmtInt(SIM_SD)}.`,
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'losowanie', sim: drawSpawnPairs(env, STREAM_SIM, SIM_PAIRS) }),
    animate: { duration: 5, frame: simFrame, lead: `Losujemy ${par(SIM_PAIRS)} startów i wrzucamy każdą do jej komórki.` },
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.2: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem: 812 par w tej samej strefie — typowo (oczekiwanie 800 ± 25), jak w przykładzie specyfikacji (test „przebieg domyślny”). */
export const DEFAULT_SEED_2_2 = 8;

const lesson: Lesson<State> = {
  id: '2.2',
  title: 'Czy dwa awatary wystartują razem?',
  part: 2,
  level: 'rdzeń',
  requires: ['2.1'],
  defaultSeed: DEFAULT_SEED_2_2,
  question: `Dwa awatary logują się w tej samej sekundzie. Każdy pojawia się w losowym z ${fmtInt(N)} punktów startowych Stacji (${fmtInt(HOL_N)} w strefie ${HOL_NAME}, po jednym w strefach ${fmtList(OTHER_ZONES.map(zoneName))}), niezależnie od drugiego. Projektant pyta: **jaka jest szansa, że od pierwszej sekundy będą w tej samej strefie i zobaczą się nawzajem?**`,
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
