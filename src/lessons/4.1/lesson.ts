/**
 * LEKCJA 4.1 „Losowość z maszyny, która nie umie losować” — generator-zabawka: stan → przepis → nowy stan → wyjście.
 *
 * Układ plików lekcji:
 *   model.ts   — generator-zabawka (21 × stan + 7, dwie ostatnie cyfry) i stałe przebiegu,
 *   scene.ts   — maszyna, taśma, siatka 10 × 10, histogram punktów,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan to faza + dwa ziarna: drugiego przebiegu z suwaka (krok 5) i nowego przebiegu (krok 8, z ziarna
 * kompendium). Stany generatora liczymy z ziaren przepisem — są deterministyczne, to temat lekcji.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { ease, lerp, phase } from '../../engine/anim';
import type { ActorSpec, BlockItem, Color, Env, LabelItem, Lesson, LineSeries, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import { binomialDist } from '../../stats/dist';
import {
  HIST_BOTS,
  INC,
  LOG_POINTS,
  MAIN_RUN,
  MULT,
  PERIOD,
  PER_POINT,
  POINTS,
  QUESTION_BOTS,
  SEED,
  SEED_NEXT,
  STATES,
  STEP_ORDER,
  TAPE,
  freshSeed,
  pointCounts,
  pointOf,
  run,
  stepNo,
  traceStep,
  unitOf,
  type StepId,
} from './model';
import {
  CAM,
  EMPTY_MACHINE,
  M,
  T,
  brace,
  fairLevel,
  gridTape,
  histogram,
  machineActors,
  machineAfter,
  machineArrows,
  stateText,
  tapeRow,
  type MachineText,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Ziarno drugiego przebiegu z suwaka w kroku 5 (przed krokiem 5 — null). */
  replaySeed: number | null;
  /** Ziarno nowego przebiegu w kroku 8, wylosowane z ziarna kompendium (przed krokiem 8 — null). */
  freshSeed: number | null;
}

export const PREDICT_NEXT = '4.1-p-nastepny';
export const PREDICT_PERIOD = '4.1-p-okres';

function setup(): State {
  return { phase: 'pytanie', replaySeed: null, freshSeed: null };
}

const sliderSeed = (env: Env): number => {
  const v = env.params.ziarno;
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < STATES ? v : SEED;
};

// ───────────────────────────── liczby przebiegu ─────────────────────────────

/** Stany botów 1…n przebiegu z ziarnem SEED (z gotowej tablicy). */
const mainStates = (n: number): number[] => MAIN_RUN.slice(0, n);
/** Stan przed botem k (bot 1 → ziarno). */
const before = (k: number): number => (k <= 1 ? SEED : MAIN_RUN[k - 2]);
const TAPE_STATES = mainStates(TAPE);
const TAPE_POINTS = TAPE_STATES.map(pointOf);
const HIST_COUNTS = pointCounts(MAIN_RUN);
const BOTS_WORD = (n: number): string => fmtCount(n, 'bot', 'boty', 'botów');
/** Pierwszy przebieg na taśmie i tytuł z ziarnem. */
const runTitle = (no: number, seed: number): string => `przebieg ${fmtInt(no)}, ziarno ${fmtInt(seed)}`;
/** Pas, w którym zwykle (w BAND_LEVEL przebiegów) leży słupek przy prawdziwym losowaniu 1 000 botów. */
const TRUE_DIST = binomialDist(HIST_BOTS, 1 / POINTS);
export const BAND_LEVEL = 0.95;
export const TRUE_BAND: [number, number] = [TRUE_DIST.quantile((1 - BAND_LEVEL) / 2), TRUE_DIST.quantile(1 - (1 - BAND_LEVEL) / 2)];
const FAIR = HIST_BOTS / POINTS;
const HIST_TITLE = `${BOTS_WORD(HIST_BOTS)}: trafienia w punkty`;
/** Ile stanów leży na taśmie kroku 7 (pełny obieg). */
const GRID_N = PERIOD;
const GRID_STATES = mainStates(GRID_N);
const GRID_ROWS = Math.ceil(GRID_N / POINTS);
const BRACE_TEXT = `okres: ${fmtCount(PERIOD, 'stan', 'stany', 'stanów')}, potem powtórka`;

// ───────────────────────────── obraz ─────────────────────────────

interface Look {
  machine: MachineText;
  blocks: BlockItem[];
  labels: LabelItem[];
  lines?: LineSeries[];
  hist?: { counts: readonly number[]; opacity: number };
  overlays?: OverlaySpec[];
  caption: string;
}

function compose(o: Look): SceneSpec {
  const m = machineActors(o.machine);
  const lines: LineSeries[] = [...machineArrows(), ...(o.lines ?? [])];
  const labels: LabelItem[] = [...m.labels, ...o.labels];
  const bars: BlockItem[] = [];
  const actors: ActorSpec[] = [...m.planes];
  if (o.hist) {
    const h = histogram(o.hist.counts, HIST_TITLE, o.hist.opacity);
    const fair = fairLevel(FAIR, TRUE_BAND, o.hist.opacity);
    bars.push(...h.blocks);
    labels.push(...h.labels);
    lines.push(...h.lines, ...fair.lines);
    actors.push(fair.band);
  }
  actors.push(
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'blocks', id: 'tasma', shape: 'box', items: o.blocks },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'labels', id: 'podpisy', items: labels },
  );
  return { camera: CAM, actors, caption: o.caption, ...(o.overlays ? { overlays: o.overlays } : {}) };
}

const emptyTapeTitle = (): LabelItem => ({ key: 'a-tytul', pos: [T.titleX, T.rowA.title, 0], text: 'taśma: jeszcze pusta', style: 'title', anchor: 'left', tags: ['tasma'], keepLit: true });

/** Rząd A: pierwsze n stanów przebiegu z ziarnem SEED; najnowszy klocek w kolorze accent. */
function rowA(n: number, title: string, newest: boolean, extra: { opacityLast?: number; pointsOpacity?: number } = {}): { blocks: BlockItem[]; labels: LabelItem[] } {
  return tapeRow({
    id: 'a',
    title,
    states: mainStates(n),
    bots: true,
    color: (i) => (newest && i === n - 1 ? 'accent' : 'blueSoft'),
    opacity: (i) => (i === n - 1 ? (extra.opacityLast ?? 1) : 1),
    pointsOpacity: extra.pointsOpacity ?? 1,
  });
}

const TAPE_TITLE = 'taśma: stany kolejnych botów';

function view(s: State, _env: Env): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return compose({ machine: EMPTY_MACHINE, blocks: [], labels: [emptyTapeTitle()], caption: 'Maszyna generatora: pole stanu, przepis i wyjście. Taśma z prawej jest jeszcze pusta.' });
    case 'maszyna':
      return compose({
        machine: EMPTY_MACHINE,
        blocks: [],
        labels: [
          emptyTapeTitle(),
          { key: 'zasada-1', pos: [T.titleX, T.rowA.y, 0], text: 'komputer wykonuje tylko przepisy:', style: 'normal', anchor: 'left' },
          { key: 'zasada-2', pos: [T.titleX, T.rowA.points, 0], text: 'te same dane → ten sam wynik', style: 'value', color: 'orange', anchor: 'left' },
        ],
        caption: 'Pole stanu jest puste. Przepis jest gotowy, ale nie ma na czym liczyć.',
      });
    case 'przepis':
      return compose({
        machine: machineAfter(SEED, false),
        blocks: [],
        labels: [emptyTapeTitle()],
        caption: `Stan ${fmtInt(SEED)} przeszedł przez przepis. Wyszło ${fmtInt(traceStep(SEED).raw)}, zostały dwie ostatnie cyfry: ${stateText(traceStep(SEED).to)} to nowy stan.`,
      });
    case 'wyjscie': {
      const r = rowA(1, TAPE_TITLE, true);
      return compose({ machine: machineAfter(SEED, true), ...r, caption: 'Wyjście odczytuje ze stanu punkt odrodzenia i liczbę od 0 do 1. Pierwszy klocek na taśmie to bot 1.' });
    }
    case 'nastepny': {
      const r = rowA(TAPE, TAPE_TITLE, true);
      return compose({ machine: machineAfter(before(TAPE), true), ...r, caption: `Dziesięć kroków przepisu: stany botów 1–${fmtInt(TAPE)} i ich punkty. Najnowszy klocek ma kolor wyróżnienia.` });
    }
    case 'ziarno': {
      const seed = s.replaySeed ?? SEED;
      const a = rowA(TAPE, runTitle(1, SEED), false);
      const states = run(seed, TAPE);
      const same = seed === SEED;
      const b = tapeRow({ id: 'b', title: runTitle(2, seed), states, color: () => (same ? 'orangeSoft' : 'blueSoft'), tags: same ? ['tasma', 'powtorka'] : ['tasma'] });
      return compose({
        machine: machineAfter(before(TAPE), true),
        blocks: [...a.blocks, ...b.blocks],
        labels: [...a.labels, ...b.labels],
        caption: same
          ? 'Druga taśma z tym samym ziarnem: każdy klocek taki sam jak nad nim (pomarańczowe — powtórka).'
          : `Druga taśma z ziarnem ${fmtInt(seed)}: od pierwszego bota inne stany niż z ziarnem ${fmtInt(SEED)}.`,
      });
    }
    case 'wyglad': {
      const a = rowA(TAPE, runTitle(1, SEED), false);
      return compose({
        machine: machineAfter(before(HIST_BOTS), true),
        blocks: a.blocks,
        labels: [...a.labels, counterLabel(HIST_BOTS)],
        hist: { counts: HIST_COUNTS, opacity: 1 },
        caption: `Histogram punktów z ${fmtInt(HIST_BOTS)} botów. Przerywana kreska: równy podział. Pas w kolorze wyróżnienia: tam zwykle leżą słupki przy prawdziwym losowaniu.`,
      });
    }
    case 'okres':
      return periodScene(1, 1, 1, 1);
    case 'odpowiedz': {
      const fresh = s.freshSeed ?? SEED_NEXT;
      const a = rowA(TAPE, runTitle(1, SEED), false);
      const b = tapeRow({ id: 'b', title: runTitle(2, fresh), states: run(fresh, TAPE) });
      return compose({
        machine: machineAfter(run(fresh, TAPE - 1)[TAPE - 2] ?? fresh, true),
        blocks: [...a.blocks, ...b.blocks],
        labels: [...a.labels, ...b.labels],
        overlays: [logTable(fresh)],
        caption: 'Dwa przebiegi z różnymi ziarnami: różne taśmy. Pod spodem log przebiegów z ziarnem każdego z nich.',
      });
    }
  }
}

/** Licznik botów pod taśmą w krokach 6–7. */
function counterLabel(n: number, opacity = 1): LabelItem {
  return { key: 'licznik', pos: [T.titleX, T.rowB.title, 0], text: `… i dalej, aż do bota ${fmtInt(n)}`, style: 'muted', anchor: 'left', tags: ['tasma'], opacity };
}

/** Log przebiegów w kroku 8: ziarno i pierwsze punkty każdego przebiegu. */
function logTable(fresh: number): OverlaySpec {
  const pts = (seed: number): string => run(seed, LOG_POINTS).map((x) => fmtInt(pointOf(x))).join(', ');
  return {
    kind: 'table',
    id: 'log',
    title: 'Log przebiegów',
    placement: 'bottom',
    columns: ['ziarno', `punkty botów 1–${fmtInt(LOG_POINTS)}`],
    rows: [
      { header: 'przebieg 1', cells: [{ text: fmtInt(SEED), strong: true }, { text: pts(SEED) }] },
      { header: 'przebieg 2', cells: [{ text: fmtInt(fresh), strong: true }, { text: pts(fresh) }] },
    ],
  };
}

/**
 * Scena kroku 7 i jej klatki: `fade` — znikanie numerów botów i punktów pod rzędem A (1 = już zniknęły),
 * `grow` — ile z 90 dalszych stanów już stoi (0…1), `mark` — pomarańczowy koniec obiegu i klamra (0…1),
 * `counter` — 1 minus krycie licznika z kroku 6.
 */
function periodScene(fade: number, grow: number, mark: number, counter: number): SceneSpec {
  const shown = TAPE + (GRID_N - TAPE) * grow;
  const n = Math.max(TAPE, Math.min(GRID_N, Math.ceil(shown - 1e-9)));
  const frac = shown - Math.floor(shown);
  const last = GRID_N - 1;
  const title = mark > 0.5 ? `${runTitle(1, SEED)}: ${BOTS_WORD(GRID_N)}` : runTitle(1, SEED);
  let blocks: BlockItem[];
  let labels: LabelItem[];
  if (fade < 1) {
    const r = rowA(TAPE, title, false, { pointsOpacity: 1 - fade });
    blocks = r.blocks;
    labels = r.labels;
  } else {
    const g = gridTape(
      GRID_STATES.slice(0, n),
      (i) => (i === last && mark > 0.5 ? 'orange' : 'blueSoft'),
      (i) => (i === n - 1 && i >= TAPE && frac > 1e-9 ? frac : 1),
      title,
    );
    blocks = g.blocks;
    labels = g.labels;
  }
  const lines: LineSeries[] = [];
  if (mark > 0) {
    const b = brace(GRID_ROWS, mark, BRACE_TEXT);
    lines.push(...b.lines);
    labels.push(...b.labels);
  }
  if (counter < 1) labels.push(counterLabel(HIST_BOTS, 1 - counter));
  return compose({
    machine: machineAfter(before(n), true),
    blocks,
    labels,
    lines,
    hist: { counts: HIST_COUNTS, opacity: 1 },
    caption:
      mark >= 1
        ? `Sto kolejnych stanów, rzędami po ${fmtInt(POINTS)} botów. Ostatni klocek (pomarańczowy) to znowu ${fmtInt(SEED)} — od niego wszystko się powtórzy. Klamra obejmuje cały okres.`
        : 'Taśma rośnie rzędami po dziesięć botów.',
  });
}

// ───────────────────────────── animacje ─────────────────────────────

/** Punkt na łamanej w chwili p (po długości). */
function along(points: Vec3[], p: number): Vec3 {
  const seg = points.slice(1).map((b, i) => Math.hypot(b[0] - points[i][0], b[1] - points[i][1]));
  const total = seg.reduce((a, b) => a + b, 0);
  let d = Math.min(1, Math.max(0, p)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i] || i === seg.length - 1) {
      const q = seg[i] > 0 ? Math.min(1, d / seg[i]) : 1;
      const a = points[i];
      const b = points[i + 1];
      return [lerp(a[0], b[0], q), lerp(a[1], b[1], q), 0.5];
    }
    d -= seg[i];
  }
  return points[points.length - 1];
}

const stanAt: Vec3 = [M.x, M.stan.y - 0.45, 0.5];
const przepisAt: Vec3 = [M.x, M.przepis.y + 0.05, 0.5];
/** Droga liczby wracającej do stanu: wzdłuż pętli zwrotnej, tuż po jej wewnętrznej stronie (podpis nie wychodzi z kadru). */
const LOOP_PATH: Vec3[] = [
  [M.x - M.przepis.w / 2 + 0.6, M.przepis.y - 0.8, 0],
  [M.loopX + 0.6, M.przepis.y - 0.8, 0],
  [M.loopX + 0.6, M.stan.y - 0.45, 0],
  stanAt,
];

/** Krok 2: 42 wchodzi do pola stanu, jedzie do przepisu, wychodzi 889, odcina się 8, 89 wraca pętlą do stanu. */
function recipeFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const tr = traceStep(SEED);
  const seedText = fmtInt(SEED);
  const moving: LabelItem[] = [];
  let machine: MachineText;
  if (t < 0.2) {
    machine = { ...EMPTY_MACHINE, stan: seedText, stanOpacity: phase(t, 0, 0.2) };
  } else if (t < 0.45) {
    machine = { ...EMPTY_MACHINE, stan: seedText };
    const p = phase(t, 0.2, 0.45);
    moving.push({ key: 'wedrowka', pos: [M.x + 1.9, lerp(stanAt[1], przepisAt[1] + 0.9, p), 0.5], text: seedText, style: 'value', color: 'accent' });
  } else if (t < 0.8) {
    machine = { ...EMPTY_MACHINE, stan: seedText, active: true, rachunek: `${fmtInt(MULT)} × ${seedText} + ${fmtInt(INC)} = ${fmtInt(tr.raw)}` };
    if (t >= 0.62) machine.wynik = `odcinamy ${fmtInt(tr.cut)}, zostaje ${stateText(tr.to)}`;
  } else {
    const p = ease((t - 0.8) / 0.2);
    machine = { ...machineAfter(SEED, false), stan: seedText, stanOpacity: 1 - phase(p, 0.6, 0.85) };
    moving.push({ key: 'wedrowka', pos: along(LOOP_PATH, p), text: stateText(tr.to), style: 'value', color: 'accent' });
  }
  return compose({ machine, blocks: [], labels: [emptyTapeTitle(), ...moving], caption: 'Stan przechodzi przez przepis i wraca jako nowy stan.' });
}

/** Krok 4: maszyna liczy boty 2…10, taśma rośnie. */
function tapeFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const kf = 1 + (TAPE - 1) * t;
  const k = Math.floor(kf);
  const frac = kf - k;
  const n = Math.min(TAPE, k + 1);
  const r = rowA(n, TAPE_TITLE, true, { opacityLast: frac });
  return compose({ machine: machineAfter(before(frac > 0.3 ? n : k), true), ...r, caption: `Bot ${fmtInt(n)}: przepis liczy następny stan z poprzedniego.` });
}

/** Krok 6: 1 000 botów, histogram rośnie. */
function histFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const n = Math.max(1, Math.round(HIST_BOTS * t));
  const counts = pointCounts(MAIN_RUN.slice(0, n));
  const a = rowA(TAPE, runTitle(1, SEED), false);
  const b = tapeRow({ id: 'b', title: runTitle(2, prev.replaySeed ?? SEED), states: run(prev.replaySeed ?? SEED, TAPE) });
  const fadeB = 1 - phase(t, 0, 0.1);
  const bBlocks = b.blocks.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * fadeB }));
  const bLabels = b.labels.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * fadeB })).filter((x) => (x.opacity ?? 1) > 0.01);
  return compose({
    machine: machineAfter(before(n), true),
    blocks: [...a.blocks, ...(fadeB > 0.01 ? bBlocks : [])],
    labels: [...a.labels, ...bLabels, { ...counterLabel(n), text: `bot ${fmtInt(n)} z ${fmtInt(HIST_BOTS)}`, opacity: phase(t, 0.05, 0.15) }],
    hist: { counts, opacity: phase(t, 0, 0.1) },
    caption: `Bot ${fmtInt(n)} z ${fmtInt(HIST_BOTS)}: każdy dokłada jedno trafienie do swojego punktu.`,
  });
}

/** Krok 7: punkty pod rzędem znikają, taśma rośnie do 100 stanów, koniec obiegu robi się pomarańczowy. */
function periodFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const fade = phase(t, 0, 0.12);
  return periodScene(fade, t < 0.12 ? 0 : (Math.min(t, 0.8) - 0.12) / 0.68, phase(t, 0.8, 0.95), phase(t, 0, 0.12));
}

// ───────────────────────────── wzory ─────────────────────────────

const multTerm = (a: number = MULT) => ({ label: 'mnożnik', value: a, text: fmtInt(a), tag: 'przepis' });
const incTerm = (c: number = INC) => ({ label: 'przyrost', value: c, text: fmtInt(c), tag: 'przepis' });

/** Dwa wzory jednego kroku przepisu: rachunek i obcięcie do dwóch ostatnich cyfr. */
function recipeFormulas(from: number, stateLabel: string, resultLabel: string): LiveFormula[] {
  const tr = traceStep(from);
  const raw = { label: 'wynik rachunku', value: tr.raw, text: fmtInt(tr.raw), tag: 'przepis' };
  return [
    { result: raw, expr: [multTerm(), '×', { label: stateLabel, value: from, text: fmtInt(from), tag: 'stan' }, '+', incTerm()] },
    {
      result: { label: resultLabel, value: tr.to, text: fmtInt(tr.to), tag: 'stan' },
      expr: ['dwie ostatnie cyfry (', raw, ')'],
      note:
        tr.raw >= STATES
          ? `Odcinamy wszystko przed dwiema ostatnimi cyframi: z ${fmtInt(tr.raw)} zostaje ${stateText(tr.to)}. Stan ma zawsze dwie cyfry, od ${stateText(0)} do ${fmtInt(STATES - 1)}.`
          : `Wynik ma najwyżej dwie cyfry, więc nic nie odcinamy: nowy stan to ${stateText(tr.to)}.`,
    },
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

const NEXT = traceStep(MAIN_RUN[0]);

const predictNext: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NEXT,
  title: 'następny stan',
  prompt: `Stan wynosi ${fmtInt(NEXT.from)}. **Jaki będzie następny stan?** Wpisz liczbę. Jeśli uważasz, że tego nie da się przewidzieć, wpisz swój typ.`,
  input: { type: 'number', min: 0, max: 9999, step: 1 },
  hints: [
    `Zrób to samo, co przepis zrobił w kroku ${fmtInt(stepNo('przepis'))}, tylko na bieżącym stanie.`,
    `${fmtInt(MULT)} × ${fmtInt(NEXT.from)} = ${fmtInt(MULT * NEXT.from)}. Teraz dodaj ${fmtInt(INC)} i zostaw dwie ostatnie cyfry.`,
    `${fmtInt(MULT)} × ${fmtInt(NEXT.from)} + ${fmtInt(INC)} = ${fmtInt(MULT * NEXT.from)} + ${fmtInt(INC)} = ${fmtInt(NEXT.raw)}. Dwie ostatnie cyfry liczby ${fmtInt(NEXT.raw)} to ${stateText(NEXT.to)}.`,
  ],
  explanation: 'Następny stan nie jest niespodzianką: przepis liczy go z bieżącego. Tak samo pewne są wszystkie dalsze stany.',
  reveal(answer) {
    const a = Math.round(Number(answer));
    const truth = `${stateText(NEXT.to)} (${fmtInt(MULT)} × ${fmtInt(NEXT.from)} + ${fmtInt(INC)} = ${fmtInt(NEXT.raw)}, zostają dwie ostatnie cyfry)`;
    if (a === NEXT.to) return { truthText: truth, verdict: 'trafione', comment: 'Dobrze. Dla maszyny ten wynik jest pewny, tak jak każdy następny. Taśma pokazuje dalsze stany policzone tym samym przepisem.' };
    if (a === NEXT.raw) {
      return { truthText: truth, verdict: 'blisko', comment: `Rachunek dobry, zabrakło obcięcia. Stan ma tylko dwie cyfry, więc z ${fmtInt(NEXT.raw)} zostaje ${stateText(NEXT.to)}.` };
    }
    if (a === NEXT.from) return { truthText: truth, verdict: 'daleko', comment: `${fmtInt(NEXT.from)} to bieżący stan. Następny wychodzi z przepisu, a przepis zmienia liczbę.` };
    return { truthText: truth, verdict: 'daleko', comment: 'Następny stan da się policzyć co do cyfry: to ten sam rachunek co w kroku z przepisem, zastosowany do bieżącego stanu.' };
  },
  samples: { correct: NEXT.to, wrong: NEXT.raw },
};

const PERIOD_OPTIONS = [
  { id: 'sto', text: `najwyżej ${fmtInt(STATES)}` },
  { id: 'tysiac', text: `najwyżej ${fmtInt(HIST_BOTS)}` },
  { id: 'nieskonczenie', text: 'nieskończenie wiele' },
  { id: 'nie-wiadomo', text: 'nie da się powiedzieć' },
];

const predictPeriod: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PERIOD,
  title: 'ile różnych stanów',
  prompt: '**Ile różnych stanów może się pojawić, zanim któryś się powtórzy?** Pomyśl o tym, co maszyna pamięta między krokami.',
  input: { type: 'choice', options: PERIOD_OPTIONS },
  hints: [
    'Maszyna pamięta jedną liczbę. Jakie wartości ta liczba może mieć?',
    `Stan to liczba od 0 do ${fmtInt(STATES - 1)}. Ile jest takich liczb?`,
    `Możliwych stanów jest ${fmtInt(STATES)}. Po ${fmtInt(STATES)} krokach mamy ${fmtInt(STATES + 1)} stanów licząc ziarno, więc co najmniej jeden musiał się powtórzyć. Różnych stanów przed powtórką jest więc najwyżej ${fmtInt(STATES)}.`,
  ],
  explanation: 'Skończona pamięć oznacza skończenie wiele stanów, a więc powtórkę najpóźniej po przejściu przez wszystkie.',
  reveal(answer) {
    const truth = `najwyżej ${fmtInt(STATES)}; ten przepis z ziarnem ${fmtInt(SEED)} przechodzi przez wszystkie ${fmtInt(PERIOD)}`;
    if (answer === 'sto') return { truthText: truth, verdict: 'trafione', comment: `Tak: liczba od 0 do ${fmtInt(STATES - 1)} ma tylko ${fmtInt(STATES)} wartości. Taśma pokazuje, że ten przepis wykorzystuje je wszystkie, zanim wróci do ${fmtInt(SEED)}.` };
    if (answer === 'tysiac') return { truthText: truth, verdict: 'blisko', comment: `To prawda, ale za słabo powiedziane: stanów jest tylko ${fmtInt(STATES)}, więc powtórka przychodzi dużo wcześniej niż po ${fmtInt(HIST_BOTS)}.` };
    if (answer === 'nieskonczenie') return { truthText: truth, verdict: 'daleko', comment: `Ciąg wygląda na pomieszany, ale maszyna pamięta tylko jedną liczbę od 0 do ${fmtInt(STATES - 1)}. Po ${fmtInt(STATES)} krokach zabraknie nowych wartości.` };
    return { truthText: truth, verdict: 'daleko', comment: `Da się, bez liczenia: stanów jest ${fmtInt(STATES)}, więc najpóźniej po ${fmtInt(STATES)} krokach któryś musi wrócić.` };
  },
  samples: { correct: 'sto', wrong: 'nieskonczenie' },
};

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

const pointsList = (states: readonly number[]): string => fmtList(states.map((x) => fmtInt(pointOf(x))));
/** „ (na przykład punkt 7 pada 3 razy)” — najczęstszy punkt na taśmie, gdy któryś się powtarza. */
function repeatNote(): string {
  const counts = pointCounts(TAPE_STATES);
  const top = Math.max(...counts);
  if (top < 2) return '';
  const p = counts.indexOf(top);
  return ` (na przykład punkt ${fmtInt(p)} pada ${fmtCount(top, 'raz', 'razy', 'razy')})`;
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna bez losowości',
    what: 'Na scenie stoi pusta maszyna: pole stanu, pole przepisu i pole wyjścia. Komputer wykonuje tylko przepisy. Ten sam rachunek na tych samych liczbach daje zawsze ten sam wynik: dziś, jutro i na innym komputerze.',
    why: 'Najpierw nazywamy problem. Maszyna, która tylko liczy, nie ma skąd wziąć przypadku. Każda „losowa” liczba z komputera musi więc wynikać z jakiegoś rachunku. Następny krok pokaże ten rachunek i liczbę, na której pracuje.',
    apply: (s) => ({ ...s, phase: 'maszyna' }),
  },
  {
    id: 'przepis',
    title: 'Stan i przepis',
    what: () => {
      const tr = traceStep(SEED);
      return `Maszyna pamięta jedną liczbę od 0 do ${fmtInt(STATES - 1)}. To jej [[stan generatora|stan]] (state). Startujemy ze stanem ${fmtInt(SEED)}. Stan wchodzi do przepisu: pomnóż przez ${fmtInt(MULT)} (to mnożnik), dodaj ${fmtInt(INC)} (to przyrost), zostaw dwie ostatnie cyfry. Wychodzi ${fmtInt(tr.raw)}, odcinamy ${fmtInt(tr.cut)}, zostaje ${stateText(tr.to)}. To jest nowy stan i wraca do pola stanu. Taki rachunek to [[przepis przejścia]] (transition function), a cała maszyna to [[generator liczb pseudolosowych]] (pseudorandom number generator, PRNG).`;
    },
    why: () =>
      `Cała „losowość” to powtarzany rachunek na pamiętanej liczbie. W przepisie nie ma nic przypadkowego: z ${fmtInt(SEED)} zawsze wyjdzie ${stateText(traceStep(SEED).to)}. Sam stan nie wystarcza jednak symulatorowi: bot potrzebuje punktu odrodzenia. Jak dostać go ze stanu, pokazuje następny krok.`,
    formulas: () => recipeFormulas(SEED, 'stan', 'nowy stan'),
    apply: (s) => ({ ...s, phase: 'przepis' }),
    animate: { duration: 5, frame: recipeFrame, lead: `Wkładamy do pola stanu liczbę ${fmtInt(SEED)} i puszczamy ją przez przepis.` },
  },
  {
    id: 'wyjscie',
    title: 'Wyjście',
    what: () => {
      const x = MAIN_RUN[0];
      return `Ze stanu ${stateText(x)} liczymy to, czego potrzebuje symulator. Punkt odrodzenia to cyfra dziesiątek stanu, czyli ${fmtInt(pointOf(x))}. Ten sam stan daje też liczbę od 0 do 1: ${fmtInt(x)} / ${fmtInt(STATES)} = ${fmtFixed(unitOf(x), 2)}. Taki rachunek to [[wyjście generatora]] (output function). Na taśmie z prawej staje pierwszy klocek: bot 1, stan ${stateText(x)}, punkt ${fmtInt(pointOf(x))}.`;
    },
    why: 'Użytkownik generatora widzi wyjście, a nie stan. Tu wyjście tylko odczytuje stan, więc kto zobaczy punkt, zna już pierwszą cyfrę stanu. W lekcji 4.11 wyjście będzie mieszać stan tak, żeby go nie zdradzać. Następny bot dostanie punkt z następnego stanu — spróbuj go policzyć sam.',
    formulas: () => {
      const x = MAIN_RUN[0];
      const st = { label: 'stan', value: x, text: fmtInt(x), tag: 'stan' };
      return [
        { result: { label: 'punkt odrodzenia', value: pointOf(x), text: fmtInt(pointOf(x)), tag: 'punkt' }, expr: ['cyfra dziesiątek (', st, ')'] },
        {
          result: { label: 'liczba 0–1', value: unitOf(x), text: fmtFixed(unitOf(x), 2), tag: 'wyjscie' },
          expr: [st, '/', { label: 'liczba możliwych stanów', value: STATES, text: fmtInt(STATES) }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'wyjscie' }),
  },
  {
    id: 'nastepny',
    title: 'Następny krok — Twoja kolej',
    what: () =>
      `Maszyna liczy dalej: ${fmtInt(MULT)} × ${fmtInt(NEXT.from)} + ${fmtInt(INC)} = ${fmtInt(NEXT.raw)}, zostaje ${stateText(NEXT.to)}. To stan bota 2. Tym samym przepisem powstają stany kolejnych botów, aż taśma ma ich ${fmtInt(TAPE)}. Punkty botów 1–${fmtInt(TAPE)}: ${pointsList(TAPE_STATES)}.`,
    why: () =>
      `Każdy kolejny stan wynika z poprzedniego — nic tu nie jest przypadkiem. Kto zna przepis i jeden stan, policzy wszystkie następne. A jednak punkty wyglądają na pomieszane: skaczą i się powtarzają${repeatNote()}. Zostaje pytanie, skąd wziął się pierwszy stan, ${fmtInt(SEED)}. O tym następny krok.`,
    formulas: () => [...recipeFormulas(NEXT.from, 'stan bota 1', 'stan bota 2')],
    predict: predictNext,
    apply: (s) => ({ ...s, phase: 'nastepny' }),
    animate: { duration: 6, frame: tapeFrame, lead: `Maszyna liczy kolejne stany, bot po bocie, aż do bota ${fmtInt(TAPE)}.` },
  },
  {
    id: 'ziarno',
    title: 'Ziarno',
    what: (s) => {
      const seed = s.replaySeed ?? SEED;
      if (seed === SEED) {
        return `Uruchamiamy maszynę od nowa ze stanem ${fmtInt(SEED)}. Druga taśma pod pierwszą jest identyczna, bot po bocie. Pierwszy stan, od którego maszyna rusza, nazywa się [[ziarno]] (seed). Przesuń suwak „Ziarno drugiego przebiegu” pod kartą, na przykład na ${fmtInt(SEED_NEXT)}.`;
      }
      const states = run(seed, 3);
      return `Druga taśma rusza z ziarnem ${fmtInt(seed)}. Jej stany: ${states.map(stateText).join(', ')}… — od pierwszego bota inne niż z ziarnem ${fmtInt(SEED)}. Pierwszy stan, od którego maszyna rusza, nazywa się [[ziarno]] (seed). Wróć suwakiem do ${fmtInt(SEED)}, a druga taśma znów będzie kopią pierwszej.`;
    },
    why: 'Ziarno to pierwszy stan, a przepis wyznacza całą resztę. Dlatego to samo ziarno daje zawsze ten sam ciąg. To wyjaśnia identyczne przebiegi symulatora: oba ruszyły z tym samym ziarnem zapisanym w ustawieniach. Inne ziarno daje inny ciąg. Czy jednak taki ciąg wygląda jak losowanie? Sprawdzimy na tysiącu botów.',
    formulas: (s) => {
      const seed = s.replaySeed ?? SEED;
      return recipeFormulas(seed, 'ziarno', 'stan bota 1');
    },
    controls: ['ziarno'],
    apply: (s, env) => ({ ...s, phase: 'ziarno', replaySeed: sliderSeed(env) }),
  },
  {
    id: 'wyglad',
    title: 'Czy to wygląda losowo?',
    what: () => {
      const min = Math.min(...HIST_COUNTS);
      const max = Math.max(...HIST_COUNTS);
      const result = min === max ? `Każdy z ${fmtInt(POINTS)} punktów wypadł dokładnie ${fmtCount(min, 'raz', 'razy', 'razy')}.` : `Punkty wypadły od ${fmtInt(min)} do ${fmtInt(max)} razy.`;
      return `Puszczamy ${fmtInt(HIST_BOTS)} botów z ziarnem ${fmtInt(SEED)} i zliczamy, ile razy wypadł każdy punkt. ${result} Prawdziwe losowanie dałoby słupki nierówne: pojedynczy słupek w ${fmtPct(BAND_LEVEL)} przebiegów wypada między ${fmtInt(TRUE_BAND[0])} a ${fmtInt(TRUE_BAND[1])}. To pas w kolorze wyróżnienia w tle histogramu.`;
    },
    why: 'W takim sprawdzianie ciąg wygląda jak uczciwe losowanie: każdy punkt ma tę samą [[częstość]]. Stąd słowo „pseudolosowy”: wygląda jak losowanie, ale jest wyliczony. Idealnie równe słupki to jednak wynik za dobry — prawdziwy los tak równo nie dzieli. Taka równość też jest śladem maszyny; jak bada się takie ślady, pokazuje lekcja 4.19. Skąd ta równość, wyjaśni następny krok.',
    formulas: () => {
      const p = pointOf(MAIN_RUN[0]);
      const c = HIST_COUNTS[p];
      return [
        {
          result: { label: `udział punktu ${fmtInt(p)}`, value: c / HIST_BOTS, text: fmtFixed(c / HIST_BOTS, 2), tag: `punkt-${p}` },
          expr: [{ label: `trafienia w punkt ${fmtInt(p)}`, value: c, text: fmtInt(c), tag: `punkt-${p}` }, '/', { label: 'liczba botów', value: HIST_BOTS, text: fmtInt(HIST_BOTS), tag: 'histogram' }],
          note: `Przy równym podziale na ${fmtInt(POINTS)} punktów każdy dostaje ${fmtInt(HIST_BOTS)} / ${fmtInt(POINTS)} = ${fmtInt(FAIR)} — przerywana kreska.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'wyglad' }),
    animate: { duration: 6, frame: histFrame, lead: `Puszczamy ${fmtInt(HIST_BOTS)} botów i zliczamy, ile razy wypadł każdy punkt.` },
  },
  {
    id: 'okres',
    title: 'Musi się powtórzyć',
    what: () => {
      const b = traceStep(SEED);
      const c = traceStep(b.to);
      return `Taśma rośnie do ${fmtInt(GRID_N)} botów, rzędami po ${fmtInt(POINTS)}. Bot ${fmtInt(GRID_N)} dostaje stan ${fmtInt(MAIN_RUN[GRID_N - 1])} — ten sam, od którego maszyna ruszyła. Pomarańczowa klamra obejmuje cały kawałek, który teraz się powtórzy: bot ${fmtInt(GRID_N + 1)} dostanie ${stateText(b.to)}, bot ${fmtInt(GRID_N + 2)} — ${stateText(c.to)} i tak dalej. Długość tego kawałka to [[okres]] (period). Tu wynosi ${fmtInt(PERIOD)}.`;
    },
    why: `Stanów jest tylko ${fmtInt(STATES)}, więc najpóźniej po ${fmtInt(STATES)} krokach któryś musi się powtórzyć. Od tej chwili maszyna powtarza wszystko, bo z tego samego stanu przepis daje te same następne. ${PERIOD === STATES ? `Ten przepis przechodzi przez wszystkie ${fmtInt(STATES)} stanów, zanim wróci.` : `Ten przepis wraca po ${fmtInt(PERIOD)} stanach.`} Dlatego w ${fmtInt(HIST_BOTS)} botach każdy punkt wypadł równo: to pełne obiegi, a w każdym każda cyfra dziesiątek pojawia się ${fmtCount(PER_POINT, 'raz', 'razy', 'razy')}. Okres innych przepisów liczą lekcje 4.2 i 4.4.`,
    formulas: () => {
      const cycles = HIST_BOTS / PERIOD;
      return [
        {
          result: { label: 'pełne obiegi', value: cycles, text: fmtInt(cycles), tag: 'powtorka' },
          expr: [{ label: 'liczba botów', value: HIST_BOTS, text: fmtInt(HIST_BOTS), tag: 'histogram' }, '/', { label: 'okres', value: PERIOD, text: fmtInt(PERIOD), tag: 'powtorka' }],
        },
        {
          result: { label: 'trafienia w każdy punkt', value: cycles * PER_POINT, text: fmtInt(cycles * PER_POINT), tag: 'histogram' },
          expr: [{ label: 'pełne obiegi', value: cycles, text: fmtInt(cycles), tag: 'powtorka' }, '×', { label: 'stany z tą samą cyfrą dziesiątek', value: PER_POINT, text: fmtInt(PER_POINT) }],
          note: `Okres nie może być dłuższy niż liczba możliwych stanów (${fmtInt(STATES)}).`,
        },
      ];
    },
    predict: predictPeriod,
    apply: (s) => ({ ...s, phase: 'okres' }),
    animate: { duration: 7, frame: periodFrame, lead: `Taśma rośnie do ${fmtInt(GRID_N)} botów. Patrz na ostatni klocek.` },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const fresh = s.freshSeed ?? SEED_NEXT;
      return `Symulator nie jest zepsuty. Oba nocne przebiegi ruszyły z tym samym ziarnem, więc dały ten sam ciąg. Na scenie: przebieg 1 z ziarnem ${fmtInt(SEED)} i przebieg 2 z nowym ziarnem ${fmtInt(fresh)} — od pierwszego bota inne stany. Ziarno ${fmtInt(fresh)} wylosował generator tego kompendium z jego własnego ziarna: przycisk „Nowe ziarno” pod sceną da inne. Oba ziarna stoją w logu przebiegów pod taśmami.`;
    },
    why: 'Identyczne przebiegi to cecha, nie błąd. Dzięki niej da się odtworzyć przebieg, w którym coś poszło nie tak, i obejrzeć go jeszcze raz. To kompendium działa tak samo: ta sama lekcja z tym samym ziarnem pokazuje te same liczby. Reguła praktyczna: każdy przebieg dostaje nowe ziarno, a ziarno trafia do logu przebiegu. Jak z jednego ziarna zrobić osobne ciągi dla wielu botów, pokażą lekcje 4.11 i 4.20.',
    formulas: (s) => recipeFormulas(s.freshSeed ?? SEED_NEXT, 'nowe ziarno', 'stan bota 1 w przebiegu 2'),
    apply: (s, env) => ({ ...s, phase: 'odpowiedz', freshSeed: freshSeed(env) }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 4.1: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno kompendium dobrane skryptem: nowe ziarno w kroku 8 nie jest sąsiadem 42 (test „przebieg domyślny”). */
export const DEFAULT_SEED_4_1 = 1;

const questionPoints = (): string =>
  TAPE_POINTS.slice(0, QUESTION_BOTS)
    .map((p, i) => `bot ${fmtInt(i + 1)} w punkcie ${fmtInt(p)}`)
    .join(', ');

const lesson: Lesson<State> = {
  id: '4.1',
  title: 'Dlaczego dwa przebiegi symulatora dały to samo?',
  part: 4,
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_4_1,
  question: () =>
    `Nocny symulator obciążenia Stacji wypuszcza boty testowe. Każdy bot dostaje „losowy” punkt odrodzenia w Holu — jeden z ${fmtInt(POINTS)} punktów o numerach 0–${fmtInt(POINTS - 1)}. Dwa przebiegi z tymi samymi ustawieniami dały identyczny wynik co do bota: ${questionPoints()}… **Czy symulator jest zepsuty?** Skąd maszyna, która tylko wykonuje przepisy, bierze losowość — i co zmienić, żeby przebiegi się różniły?`,
  params: [
    {
      id: 'ziarno',
      label: 'Ziarno drugiego przebiegu',
      help: `Pierwszy stan maszyny w drugim przebiegu. Pierwszy przebieg zawsze rusza z ${fmtInt(SEED)}.`,
      kind: 'slider',
      default: SEED,
      min: 0,
      max: STATES - 1,
      step: 1,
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

/** Do testów: kolor bloku w danym rzędzie. */
export function blockColor(spec: SceneSpec, key: string): Color | undefined {
  for (const a of spec.actors) if (a.kind === 'blocks') for (const it of a.items) if (it.key === key) return it.color;
  return undefined;
}
