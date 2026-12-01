/**
 * LEKCJA 3.6 „Proces Poissona w czasie i przestrzeni” — jak wygląda czysty przypadek.
 *
 * Układ plików: model.ts (stałe, generatory ze src/world, rachunki), scene.ts (obraz), lesson.ts (stan, kroki,
 * animacja), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe wyniki losowań: chwile zdarzeń minuty (krok 1–2), 60 punktów w Arenie (kroki 3, 4, 8),
 * trzy układy A/B/C (kroki 5–6), 20 losowych Aren (krok 7) + przełącznik „widok z góry”.
 * Woksele, przerwy, wskaźniki i odsetki liczone z tych danych; symulacje 2 000 minut i 2 000 układów — model.ts.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  DEFAULT_SEED,
  GAP_Q,
  GAP_SIMS,
  GAP_TYP,
  EXP_EMPTY,
  EXP_HOT,
  GRID,
  INTENSITY,
  K_HOT,
  MANY,
  N0,
  NVOX,
  PER_VOX,
  P_ANY_HOT,
  P_BELOW_HOT,
  P_EMPTY,
  P_HOT,
  P_NONE_HOT,
  RATE_T,
  REG_DIST,
  SIMS,
  STEP_ORDER,
  STREAM_MANY,
  STREAM_PTS,
  STREAM_TIME,
  STREAM_TRIO,
  TIGHT,
  VOLUME,
  VOX,
  VOX_VOLUME,
  WINDOW_T,
  ARENA,
  drawCsr,
  drawTimes,
  drawTrio,
  longestGap,
  round,
  simpleFraction,
  simulateGaps,
  simulateMax,
  stepNo,
  tightPairs,
  voxStats,
  voxelCounts,
  type StepId,
  type Trio,
} from './model';
import { poissonPmf } from '../../stats/dist';
import {
  BY,
  CAM_MAIN,
  CAM_TOP,
  LEFT,
  STEP_CAM,
  TITLE_Y,
  LEGEND_Y,
  ballItems,
  boardCam,
  buildScene,
  entranceLabel,
  f2,
  f3,
  f4,
  gridLines,
  hotLabels,
  kOverlay,
  label,
  miniCells,
  miniDots,
  miniFrame,
  miniH,
  miniW,
  orbitCamera,
  pmfActors,
  sec,
  term,
  timeActors,
  voxelItems,
  wokseli,
  zdarzen,
  zdarzeniami,
  PMF_BOX,
  type Mini,
  MANY_CAM,
  MANY_MINIS,
  manyStats,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  times: number[];
  pts: Vec3[];
  trio: Trio;
  many: Vec3[][];
  top: boolean;
}

export const PREDICT_GAP = '3.6-p-przerwa';
export const PREDICT_TYPE = '3.6-p-uklad';

function setup(env: Env): State {
  const r = env.rng(STREAM_MANY);
  return {
    phase: 'pytanie',
    times: drawTimes(env.rng(STREAM_TIME)),
    pts: drawCsr(env.rng(STREAM_PTS)),
    trio: drawTrio(env.rng(STREAM_TRIO)),
    many: Array.from({ length: MANY }, () => drawCsr(r.fork())),
    top: false,
  };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
const isTop = (env: Env): boolean => env.params.gora === true;

// ───────────────────────────── odczyty ze stanu ─────────────────────────────

export const stepCounts = (s: State): Float64Array => voxelCounts(s.pts);
export const gapOf = (s: State): { a: number; b: number; len: number } => {
  const [a, b] = longestGap(s.times);
  const ra = round(a, 2);
  const rb = round(b, 2);
  return { a: ra, b: rb, len: round(rb - ra, 2) };
};

/** Wskaźnik rozproszenia z POKAZANYCH liczb: wariancja i średnia do trzech miejsc. */
export function dispersionShown(c: ArrayLike<number>): { mean: number; variance: number; index: number } {
  const v = voxStats(c);
  const mean = round(v.mean, 3);
  const variance = round(v.variance, 3);
  return { mean, variance, index: mean > 0 ? round(variance / mean, 2) : 0 };
}

/** Przednia (bliżej wejścia) i tylna połowa Areny. */
export function halves(pts: readonly Vec3[]): { front: number; back: number } {
  const mid = (ARENA.min[2] + ARENA.max[2]) / 2;
  const front = pts.filter((p) => p[2] >= mid).length;
  return { front, back: pts.length - front };
}

const TYPES = [
  { id: 'A', key: 'clustered' as const, name: 'skupiony' },
  { id: 'B', key: 'random' as const, name: 'losowy' },
  { id: 'C', key: 'regular' as const, name: 'regularny' },
];
export const trioIndex = (s: State): Record<string, number> => Object.fromEntries(TYPES.map((t) => [t.id, dispersionShown(voxelCounts(s.trio[t.key])).index]));

// ───────────────────────────── obraz ─────────────────────────────

const PMF = Array.from({ length: PMF_BOX.hi - PMF_BOX.lo + 1 }, (_, i) => poissonPmf(PMF_BOX.lo + i, RATE_T * WINDOW_T));

function boardTitle(title: string, legend: string): ReturnType<typeof label>[] {
  return [label('tytul', [LEFT, TITLE_Y, 0], title, { style: 'title', anchor: 'left', keepLit: true }), label('legenda', [LEFT, LEGEND_Y, 0], legend, { style: 'muted', anchor: 'left' })];
}

function timeView(s: State, withPmf: boolean, until = WINDOW_T, gapOpacity = 1, pmfOpacity = 1): SceneSpec {
  const g = gapOf(s);
  const time = timeActors({ times: s.times, until, gap: s.phase === 'pytanie' ? null : [g.a, g.b], gapOpacity });
  const shown = s.times.filter((t) => t <= until).length;
  return buildScene({
    camera: STEP_CAM,
    time,
    pmf: withPmf ? pmfActors(PMF, s.times.length, pmfOpacity) : undefined,
    labels: boardTitle(withPmf ? 'Przepis: ile zdarzeń, potem kiedy' : 'Jedna minuta zdarzeń', s.phase === 'pytanie' ? 'kreski pojawią się po kliknięciu „Dalej”' : `kreska: zdarzenie · na osi: ${zdarzen(shown)}`),
    caption: withPmf
      ? `U góry: zdarzenia tej minuty. U dołu: jak często wypada każda liczba zdarzeń w minucie (rozkład Poissona o średniej ${fmtInt(RATE_T * WINDOW_T)}); kreska — liczba z tego losowania.`
      : s.phase === 'pytanie'
        ? 'Pusta oś czasu: jedna minuta. Rząd u góry to dla porównania zdarzenia równo co sekundę.'
        : 'Kreski: chwile zdarzeń. Klamra: najdłuższa przerwa w tej minucie.',
  });
}

/** Arena 3D: kulki, a w krokach z wokselami — siatka, woksele i tabela. */
function arenaView(s: State, withVoxels: boolean, scale?: (i: number) => number, camera?: SceneSpec['camera']): SceneSpec {
  const c = stepCounts(s);
  const hot = new Set<number>();
  c.forEach((v, i) => {
    if (v >= K_HOT) hot.add(i);
  });
  const cam = camera ?? (s.top ? CAM_TOP : CAM_MAIN);
  const st = voxStats(c);
  return buildScene({
    camera: cam,
    balls: ballItems(s.pts, { grid: GRID, hotCells: withVoxels ? hot : undefined, scale }),
    grid: withVoxels ? gridLines(GRID) : [],
    voxels: withVoxels ? voxelItems(GRID, c) : [],
    labels: [entranceLabel(), ...(withVoxels ? hotLabels(GRID, c) : [])],
    overlays: withVoxels ? [kOverlay(c, PER_VOX)] : undefined,
    caption: withVoxels
      ? `Kulki: ${zdarzen(N0)}. Pomarańczowe sześciany: woksele z co najmniej ${zdarzeniami(K_HOT)} (${fmtInt(st.hot)}); ledwie widoczne: puste (${fmtInt(st.empty)}).`
      : `Arena ${fmtInt(VOLUME)} m³ i ${zdarzen(N0)} rozsianych losowo. Obróć ją myszą albo włącz widok z góry.`,
  });
}

const THREE: Mini[] = [
  { key: 'A', ox: -8.75, oy: BY + 4.4, s: 1.25 },
  { key: 'B', ox: -8.75, oy: BY - 5.1, s: 1.25 },
  { key: 'C', ox: -8.75, oy: BY - 14.6, s: 1.25 },
];
export const THREE_CAM = boardCam(31, 21, 0, BY - 0.5);

function threeView(s: State, reveal: boolean): SceneSpec {
  const idx = trioIndex(s);
  const lines = THREE.flatMap(miniFrame);
  const dots = TYPES.flatMap((t, k) => miniDots(THREE[k], s.trio[t.key]));
  const labels = [label('tytul', [-10.3, BY + 14.2, 0], `Trzy Areny po ${zdarzen(N0)}, widok z góry`, { style: 'title', anchor: 'left', keepLit: true })];
  TYPES.forEach((t, k) => {
    const m = THREE[k];
    const y = m.oy + miniH(m) + 0.6;
    labels.push(label(`nazwa${t.id}`, [m.ox, y, 0], reveal ? `${t.id} — ${t.name}` : t.id, { style: 'title', anchor: 'left', keepLit: true }));
    if (reveal) labels.push(label(`wsk${t.id}`, [m.ox + miniW(m), y, 0], `wskaźnik ${f2(idx[t.id])}`, { style: 'value', color: 'accent', anchor: 'right' }));
  });
  return buildScene({
    camera: THREE_CAM,
    boardLines: lines,
    boardDots: dots,
    labels,
    caption: reveal ? `Te same trzy Areny z nazwami przepisów i wskaźnikiem rozproszenia wokseli ${fmtInt(VOX)} × ${fmtInt(VOX)} × ${fmtInt(VOX)} m. Gruba kreska u dołu każdej Areny: wejście.` : 'Kropki: zdarzenia z góry (wysokość niewidoczna). Gruba kreska u dołu każdej Areny: wejście.',
  });
}

function manyView(s: State): SceneSpec {
  const st = manyStats(s.many);
  const hits = st.filter((x) => x.max >= K_HOT).length;
  const labels = [label('tytul', [-16, BY + 14.2, 0], `${fmtInt(MANY)} losowych Aren po ${zdarzen(N0)}: najgęstszy woksel`, { style: 'title', anchor: 'left', keepLit: true })];
  MANY_MINIS.forEach((m, i) => {
    labels.push(label(`max${i}`, [m.ox + miniW(m), m.oy + miniH(m) + 0.45, 0], `najwięcej: ${fmtInt(st[i].max)}`, { style: st[i].max >= K_HOT ? 'value' : 'muted', color: st[i].max >= K_HOT ? 'orange' : undefined, anchor: 'right', tags: st[i].max >= K_HOT ? ['goracy'] : undefined }));
  });
  return buildScene({
    camera: MANY_CAM,
    boardLines: MANY_MINIS.flatMap(miniFrame),
    boardDots: MANY_MINIS.flatMap((m, i) => miniDots(m, s.many[i])),
    boardCells: MANY_MINIS.flatMap((m, i) => miniCells(m, GRID, st[i].argmax, st[i].max >= K_HOT ? 'orange' : 'neutral', st[i].max >= K_HOT ? 0.4 : 0.25)),
    labels,
    caption: `Kwadrat: kolumna najgęstszego woksela (przy remisie wszystkie). Pomarańczowe: co najmniej ${zdarzen(K_HOT)} — w ${fmtInt(hits)} z ${fmtInt(MANY)} Aren.`,
  });
}

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return timeView(s, false, -1);
    case 'czas':
      return timeView(s, false);
    case 'przepis':
      return timeView(s, true);
    case 'objetosc':
      return arenaView(s, false);
    case 'trzy':
      return threeView(s, false);
    case 'typy':
      return threeView(s, true);
    case 'odpowiedz':
      return manyView(s);
    default:
      return arenaView(s, true);
  }
}

// ───────────────────────────── animacje ─────────────────────────────

function timeFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  return timeView(next, false, phase(t, 0, 0.85) * WINDOW_T, phase(t, 0.88, 1));
}

function arenaFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const n = next.pts.length;
  const scale = (i: number): number => {
    const a = (0.5 * i) / n;
    return phase(t, a, a + 0.08);
  };
  const cam = next.top ? CAM_TOP : orbitCamera(phase(t, 0.2, 1));
  return arenaView(next, false, scale, cam);
}

// ───────────────────────────── predykcje ─────────────────────────────

/** Podpowiedź 3: ile przerw dłuższych niż HINT_T s na minutę. */
const HINT_T = 4;
const HINT_P = round(Math.exp(-HINT_T), 4);
const HINT_N = round(WINDOW_T * HINT_P, 1);

const predictGap: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_GAP,
  title: 'najdłuższa przerwa',
  prompt: `Zdarzenia przychodzą średnio ${fmtInt(RATE_T)} na sekundę, w losowych chwilach. Puścimy jedną minutę (${fmtInt(WINDOW_T)} s).\n\n**Ile sekund potrwa najdłuższa przerwa — najdłuższa cisza bez żadnego zdarzenia?**`,
  input: { type: 'number', min: 0, max: WINDOW_T, step: 0.1, unit: 's', format: (v) => `${fmtNum(v, 1)} s` },
  hints: [
    'Średnio jedno zdarzenie na sekundę nie znaczy, że zdarzenia stoją w równych odstępach. Czy coś pilnuje, żeby po zdarzeniu następne przyszło szybko?',
    `Przerw w minucie jest ok. ${fmtInt(WINDOW_T)}. Większość jest krótka, ale wśród tylu losowych przerw zwykle trafia się kilka długich. Pytamy o najdłuższą, nie o typową.`,
    `Szansa, że jedna przerwa trwa dłużej niż t sekund, to e do potęgi (−t). Dla t = ${fmtInt(HINT_T)}: e^(−${fmtInt(HINT_T)}) = ${f4(HINT_P)}. Przerw jest ok. ${fmtInt(WINDOW_T)}, więc dłuższych niż ${fmtInt(HINT_T)} s spodziewamy się ${fmtInt(WINDOW_T)} × ${f4(HINT_P)} = ${fmtNum(HINT_N, 1)} — mniej więcej jednej na minutę. Najdłuższa ma więc zwykle ok. ${fmtInt(HINT_T)} s, czasem mniej, czasem więcej.`,
  ],
  explanation: `Przerwy w czystym przypadku są w większości krótkie, ale niektóre długie: nic nie pilnuje równych odstępów. Wśród ok. ${fmtInt(WINDOW_T)} przerw najdłuższa ma zwykle od ${fmtInt(GAP_TYP[0])} do ${fmtInt(GAP_TYP[1])} s, choć średnia przerwa to ok. ${fmtInt(1 / RATE_T)} s.`,
  reveal(answer, state, env) {
    const s = state as State;
    const g = Number(answer);
    const sim = simulateGaps(env);
    const gp = gapOf(s);
    const truthText = `w tej minucie ${sec(gp.len)}; w ${fmtInt(GAP_SIMS)} symulowanych minutach średnio ${sec(sim.mean, 1)}, zwykle od ${sec(sim.lo, 1)} do ${sec(sim.hi, 1)}`;
    const range = `Typowo (środkowe ${fmtPct(GAP_Q[1] - GAP_Q[0])} minut) najdłuższa przerwa ma od ${sec(sim.lo, 1)} do ${sec(sim.hi, 1)}, średnio ${sec(sim.mean, 1)}; w tej minucie wyszło ${sec(gp.len)}.`;
    if (g <= 2) return { truthText, verdict: 'daleko', comment: `„Średnio co sekundę” podpowiada przerwy po ok. 1 s. Ale zdarzenia są niezależne i nic nie trzyma ich w równych odstępach: krótkich przerw jest dużo, a wśród ok. ${fmtInt(WINDOW_T)} trafia się kilka długich. ${range}` };
    if ((g >= sim.lo && g <= sim.hi) || Math.abs(g - gp.len) <= 0.5) return { truthText, verdict: 'trafione', comment: `Trafione. ${range}` };
    if (g >= sim.lo - 1 && g <= sim.hi + 2) return { truthText, verdict: 'blisko', comment: `Blisko. ${range}` };
    return { truthText, verdict: 'daleko', comment: g > sim.hi ? `Za dużo: tak długa cisza przy tempie 1 na sekundę zdarza się rzadko. ${range}` : range };
  },
  samples: { correct: 4.5, wrong: 1 },
};

const predictType: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TYPE,
  title: 'który układ jest przypadkiem',
  prompt: `Trzy Areny z poprzedniego kroku, w każdej ${zdarzen(N0)}. Jedna powstała z przepisu czystego przypadku.\n\n**Który układ jest czystym przypadkiem?**`,
  input: { type: 'choice', options: TYPES.map((t) => ({ id: t.id, text: t.id })) },
  hints: [
    'Czysty przypadek nie pilnuje odstępów i nie zbiera zdarzeń w grupy. Który układ ma i pustki, i zbitki, ale bez wyraźnych chmurek?',
    'Układ „najrówniejszy” wygląda porządnie, ale porządek też trzeba czymś wymusić. Układ z kilkoma gęstymi chmurkami i pustką wokół — tak samo.',
    'Szukaj układu pośrodku: z kilkoma przypadkowymi zbitkami i dziurami, bez chmurek i bez równego rozstawienia.',
  ],
  explanation: 'Czysty przypadek to B: pustki i zbitki, ale bez chmurek (A) i bez pilnowania odstępów (C). Wskaźnik rozproszenia wokseli to potwierdza: B ok. 1, A wiele razy więcej, C mniej niż 1.',
  reveal(answer, state) {
    const s = state as State;
    const idx = trioIndex(s);
    const truthText = `B — losowy (wskaźnik ${f2(idx.B)})`;
    const all = `Wskaźniki rozproszenia: A ${f2(idx.A)}, B ${f2(idx.B)}, C ${f2(idx.C)}.`;
    if (answer === 'B') return { truthText, verdict: 'trafione', comment: `Trafione: B ma i pustki, i przypadkowe zbitki. ${all}` };
    if (answer === 'C') return { truthText, verdict: 'daleko', comment: `C kusi, bo wygląda najrówniej. Ale czysty przypadek nie pilnuje odstępów: zostawia pustki i zbitki. W C żadne dwa zdarzenia nie są bliżej niż ${fmtNum(REG_DIST, 1)} m, a wskaźnik ${f2(idx.C)} jest mniejszy od 1. ${all}` };
    return { truthText, verdict: 'daleko', comment: `A kusi, bo przypadek też robi skupiska. Ale w A zdarzenia siedzą w chmurkach wokół kilku ośrodków, a wskaźnik ${f2(idx.A)} jest wyraźnie większy od 1. ${all}` };
  },
  samples: { correct: 'B', wrong: 'C' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'czas',
    title: 'Czas: zdarzenia rozsiane losowo',
    predict: predictGap,
    what: (s) => {
      const g = gapOf(s);
      const tight = tightPairs(s.times, TIGHT);
      return `Na oś czasu padają zdarzenia. Każda chwila minuty jest równie możliwa, a jedno zdarzenie nie wpływa na następne ([[niezależność]]). Średnio przychodzi ${fmtInt(RATE_T)} na sekundę — to [[tempo]]. Rząd u góry pokazuje dla porównania ${zdarzen(WINDOW_T)} równo co sekundę.\n\nW tej minucie: ${zdarzen(s.times.length)}. Najdłuższa przerwa (liczymy też ciszę od początku minuty do pierwszego zdarzenia i od ostatniego do końca) trwa ${sec(g.len)}. ${tight > 0 ? `Zbitki też są: ${fmtCount(tight, 'raz', 'razy', 'razy')} dwa kolejne zdarzenia dzieli mniej niż ${fmtNum(TIGHT, 1)} s.` : `Akurat żadne dwa kolejne zdarzenia nie są bliżej niż ${fmtNum(TIGHT, 1)} s — to rzadkie.`}`;
    },
    why: (s) =>
      `Przypadek sam robi zbitki i długie dziury: nic nie pilnuje równych odstępów. Długa cisza (tu ${sec(gapOf(s).len)}) nie znaczy, że coś przestało działać, a ciasna zbitka — że coś się wydarzyło. W następnym kroku zapiszemy ten mechanizm jako przepis, który da się przenieść z osi czasu do przestrzeni.`,
    formulas: (s) => {
      const g = gapOf(s);
      const n = s.times.length;
      const out: LiveFormula[] = [
        { result: term('najdłuższa przerwa (s)', g.len, fmtFixed(g.len, 2), 'przerwa'), expr: [term(g.b >= WINDOW_T ? 'koniec minuty' : 'chwila zdarzenia po przerwie', g.b, fmtFixed(g.b, 2), 'przerwa'), '−', term(g.a <= 0 ? 'początek minuty' : 'chwila zdarzenia przed przerwą', g.a, fmtFixed(g.a, 2), 'przerwa')] },
      ];
      const mean = round(WINDOW_T / (n + 1), 2);
      out.push({ result: term('średnia przerwa (s)', mean, fmtFixed(mean, 2)), expr: [term('długość minuty (s)', WINDOW_T, fmtInt(WINDOW_T)), '/', term('liczba przerw (zdarzenia + 1)', n + 1, fmtInt(n + 1))] });
      return out;
    },
    apply: (s) => ({ ...s, phase: 'czas', top: false }),
    animate: { duration: 8, frame: timeFrame, lead: `Puszczamy minutę zdarzeń w tempie ${fmtInt(RATE_T)} na sekundę. Patrz na odstępy między kreskami.` },
  },
  {
    id: 'przepis',
    title: 'Przepis na czysty przypadek',
    what: (s) =>
      `Ten mechanizm to [[proces Poissona]] (Poisson process). Przepis ma dwa kroki.\n\n(1) **Ile zdarzeń** — liczba z [[rozkład Poissona|rozkładu Poissona]] (lekcja 3.5) ze średnią = intensywność × wielkość obszaru. [[intensywność|Intensywność]] (intensity) to średnia liczba zdarzeń na jednostkę czasu albo objętości. Tu: ${fmtInt(RATE_T)} na sekundę × ${fmtInt(WINDOW_T)} s = ${fmtInt(RATE_T * WINDOW_T)}. Słupki u dołu pokazują, jak często wypada każda liczba; w tym losowaniu wypadło ${fmtInt(s.times.length)}.\n\n(2) **Gdzie** — każde zdarzenie osobno i niezależnie, każde miejsce okna równie możliwe.\n\nW przestrzeni przepis jest ten sam: średnia = intensywność na m³ × objętość, a miejscem jest punkt obszaru.`,
    why: () => `Ten przepis to wzorzec czystego przypadku — z nim porównujemy dane. Jeśli zdarzenia wyglądają jak z przepisu, nie ma powodu szukać przyczyny w konkretnej chwili ani miejscu. W następnym kroku stosujemy go do objętości Areny.`,
    formulas: () => [{ result: term('średnia liczba zdarzeń w minucie', RATE_T * WINDOW_T, fmtInt(RATE_T * WINDOW_T), 'liczba'), expr: [term('intensywność (na sekundę)', RATE_T, fmtInt(RATE_T)), '×', term('długość okna (s)', WINDOW_T, fmtInt(WINDOW_T))], note: 'Liczba z jednego losowania skacze wokół tej średniej — słupki u dołu pokazują, jak bardzo.' }],
    apply: (s) => ({ ...s, phase: 'przepis', top: false }),
  },
  {
    id: 'objetosc',
    title: 'Ten sam przepis w objętości',
    controls: ['gora'],
    what: () =>
      `Arena ma ${fmtInt(ARENA.max[0] - ARENA.min[0])} × ${fmtInt(ARENA.max[1] - ARENA.min[1])} × ${fmtInt(ARENA.max[2] - ARENA.min[2])} m = ${fmtInt(VOLUME)} m³. Bierzemy dokładnie ${zdarzen(N0)} — tyle, ile na mapie z pytania — więc krok (1) przepisu pomijamy: losujemy tylko miejsca. To proces „pod warunkiem liczby”. Każda kulka to zdarzenie, każdy punkt Areny jest równie możliwy, kulki nie wiedzą o sobie nawzajem.\n\nintensywność = liczba zdarzeń / objętość = ${fmtInt(N0)} / ${fmtInt(VOLUME)} m³ = ${f3(INTENSITY)} zdarzenia na m³. Obróć Arenę myszą albo włącz widok z góry.`,
    why: (s) => {
      const h = halves(s.pts);
      return `Przestrzeń zachowuje się jak oś czasu: są zbitki i pustki, choć nikt ich nie ustawił. W przedniej połowie Areny (bliżej wejścia) ${verbFor(h.front, 'jest', 'są', 'jest')} ${zdarzen(h.front)}, w tylnej ${fmtInt(h.back)} — przy tej samej objętości. Z góry kulki z różnych wysokości nakładają się w pozorne skupiska; po obrocie się rozchodzą. Ile tłoku i pustki daje sam przypadek, policzymy w następnym kroku, dzieląc Arenę na jednakowe sześcienne komórki.`;
    },
    formulas: () => [{ result: term('intensywność (zdarzeń na m³)', INTENSITY, f3(INTENSITY), 'zdarzenia'), expr: [term('liczba zdarzeń', N0, fmtInt(N0), 'zdarzenia'), '/', term('objętość Areny (m³)', VOLUME, fmtInt(VOLUME))] }],
    apply: (s, env) => ({ ...s, phase: 'objetosc', top: isTop(env) }),
    animate: { duration: 9, frame: arenaFrame, lead: `Wpuszczamy ${zdarzen(N0)} do Areny: każde w losowym miejscu, niezależnie od pozostałych.` },
  },
  {
    id: 'woksele',
    title: 'Woksele i zliczenia',
    controls: ['gora'],
    what: (s) => {
      const v = voxStats(stepCounts(s));
      return `Dzielimy Arenę na ${wokseli(NVOX)} — sześciany ${fmtInt(VOX)} × ${fmtInt(VOX)} × ${fmtInt(VOX)} m (${fmtInt(GRID.dims[0])} × ${fmtInt(GRID.dims[1])} × ${fmtInt(GRID.dims[2])}), jak [[woksel|woksele]] z lekcji 1.15. Liczymy: średnia na woksel = intensywność × objętość woksela = ${f3(INTENSITY)} × ${fmtInt(VOX_VOLUME)} = ${fmtNum(PER_VOX, 2)}. Liczba zdarzeń w jednym wokselu ma rozkład Poissona z tą średnią.\n\nZe wzoru: pustych ≈ ${fmtInt(NVOX)} × e^(−${fmtNum(PER_VOX, 2)}) = ${fmtInt(NVOX)} × ${f4(P_EMPTY)} = ${fmtNum(EXP_EMPTY, 1)}; z co najmniej ${zdarzeniami(K_HOT)} ≈ ${fmtInt(NVOX)} × ${f4(P_HOT)} = ${fmtFixed(EXP_HOT, 1)}. W tym układzie: pustych ${fmtInt(v.empty)}, z co najmniej ${zdarzeniami(K_HOT)} — ${fmtInt(v.hot)} (pomarańczowe), najwięcej w jednym wokselu: ${fmtInt(v.max)}. Tabela pod Areną zestawia liczby wokseli z k zdarzeniami z oczekiwanymi z rozkładu Poissona.`;
    },
    why: (s) => {
      const v = voxStats(stepCounts(s));
      const hot = v.hot === 0 ? `żaden woksel nie ma co najmniej ${fmtInt(K_HOT)} zdarzeń` : `${wokseli(v.hot)} ${verbFor(v.hot, 'ma', 'mają', 'ma')} co najmniej ${zdarzen(K_HOT)}`;
      return `Sam przypadek daje ok. ${fmtInt(Math.round(EXP_EMPTY))} pustych wokseli i średnio ok. ${fmtInt(Math.round(EXP_HOT))} woksel z co najmniej ${zdarzeniami(K_HOT)}, choć średnia to niecałe jedno zdarzenie na woksel. W tym układzie ${hot}, pustych jest ${fmtInt(v.empty)} — tak wygląda przypadek, nie przyczyna. Liczba w wokselu ma rozkład Poissona, więc wiemy, ile tłoku i pustki wolno się spodziewać. W następnym kroku postawimy obok dwa układy, które przypadkiem nie są.`;
    },
    formulas: () => [
      { result: term('średnia na woksel', PER_VOX, fmtNum(PER_VOX, 2)), expr: [term('intensywność (na m³)', INTENSITY, f3(INTENSITY)), '×', term('objętość woksela (m³)', VOX_VOLUME, fmtInt(VOX_VOLUME))] },
      { result: term('szansa, że woksel jest pusty', P_EMPTY, f4(P_EMPTY), 'puste'), expr: ['e do potęgi (', '−', term('średnia na woksel', PER_VOX, fmtNum(PER_VOX, 2)), ')'], note: 'Z kalkulatora: przycisk eˣ — jak szansa ciszy w lekcji 3.5.' },
      { result: term('oczekiwana liczba pustych wokseli', EXP_EMPTY, fmtNum(EXP_EMPTY, 1), 'puste'), expr: [term('liczba wokseli', NVOX, fmtInt(NVOX)), '×', term('szansa pustego', P_EMPTY, f4(P_EMPTY), 'puste')] },
      { result: term(`szansa co najmniej ${fmtInt(K_HOT)} w wokselu`, P_HOT, f4(P_HOT), 'goracy'), expr: ['1', '−', term(`suma słupków od 0 do ${fmtInt(K_HOT - 1)}`, P_BELOW_HOT, f4(P_BELOW_HOT))] },
      { result: term(`oczekiwana liczba wokseli z co najmniej ${fmtInt(K_HOT)}`, EXP_HOT, fmtFixed(EXP_HOT, 1), 'goracy'), expr: [term('liczba wokseli', NVOX, fmtInt(NVOX)), '×', term(`szansa co najmniej ${fmtInt(K_HOT)}`, P_HOT, f4(P_HOT), 'goracy')] },
    ],
    apply: (s, env) => ({ ...s, phase: 'woksele', top: isTop(env) }),
  },
  {
    id: 'trzy',
    title: 'Trzy układy',
    what: () =>
      `Trzy Areny, w każdej ${zdarzen(N0)}, widok z góry (wysokości nie widać). Jedna powstała z przepisu czystego przypadku, dwie inaczej. Przyjrzyj się pustkom i zbitkom: gdzie zdarzenia trzymają się razem, gdzie trzymają odstęp.`,
    why: () => `Zanim zobaczysz liczby, złap pierwszą intuicję — w następnym kroku zapytamy, który układ jest czystym przypadkiem, i sprawdzimy odpowiedź jedną liczbą z lekcji 3.5.`,
    apply: (s) => ({ ...s, phase: 'trzy', top: false }),
  },
  {
    id: 'typy',
    title: 'Skupianie, przypadek, regularność',
    predict: predictType,
    what: (s) => {
      const idx = trioIndex(s);
      return `Odsłaniamy przepisy. A — [[skupianie]] (clustering): kilka ośrodków w losowych miejscach, wokół każdego chmurka zdarzeń (jak seria błędów w jednym miejscu). B — [[pełna losowość przestrzenna]] (complete spatial randomness): nasz przepis, każde zdarzenie niezależnie i w dowolnym miejscu. C — [[regularność]] (regularity): zdarzenia odpychają się, żadne dwa nie są bliżej niż ${fmtNum(REG_DIST, 1)} m.\n\n[[wskaźnik rozproszenia|Wskaźnik rozproszenia]] wokseli (lekcja 3.5) = wariancja liczby zdarzeń w wokselu / średnia: A — ${f2(idx.A)}, B — ${f2(idx.B)}, C — ${f2(idx.C)}.`;
    },
    why: () =>
      'Czysty przypadek daje wskaźnik ok. 1, skupianie — wyraźnie więcej, regularność — mniej. Równomierność jest tak samo podejrzana jak skupiska: układ zbyt porządny też ma przyczynę (kolejka, rozstawione sondy). Odstępstwo w każdą stronę mierzy ta sama liczba. W następnym kroku wracamy do pytania: ile tłoku daje sam przypadek.',
    formulas: (s) =>
      TYPES.map((t) => {
        const d = dispersionShown(voxelCounts(s.trio[t.key]));
        return { result: term(`wskaźnik rozproszenia ${t.id} (${t.name})`, d.index, f2(d.index)), expr: [term(`wariancja liczby zdarzeń w wokselu (${t.id})`, d.variance, f3(d.variance)), '/', term('średnia na woksel', d.mean, f3(d.mean))] };
      }),
    apply: (s) => ({ ...s, phase: 'typy', top: false }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na pytanie',
    what: (s, env) => {
      const st = manyStats(s.many);
      const hits = st.filter((x) => x.max >= K_HOT).length;
      const sim = simulateMax(env);
      const share = round(sim.hits / SIMS, 2);
      const [p, q] = simpleFraction(share);
      return `${fmtInt(MANY)} losowych Aren po ${zdarzen(N0)}, każda z przepisu czystego przypadku. W każdej podświetlona kolumna najgęstszego woksela, nad miniaturą liczba zdarzeń w nim. W ${fmtInt(hits)} z ${fmtInt(MANY)} Aren najgęstszy woksel ma co najmniej ${zdarzen(K_HOT)}. W symulacji ${fmtInt(SIMS)} układów takich było ${fmtInt(sim.hits)}, czyli ${f2(share)} — mniej więcej ${fmtInt(p)} na ${fmtInt(q)}.\n\nBez symulacji, w przybliżeniu (jakby woksele były niezależne, jak „co najmniej raz” z lekcji 2.6): szansa, że żaden z ${fmtInt(NVOX)} wokseli nie ma co najmniej ${fmtInt(K_HOT)} = (1 − ${f4(P_HOT)}) do potęgi ${fmtInt(NVOX)} = ${f2(P_NONE_HOT)}, więc któryś ma ≈ 1 − ${f2(P_NONE_HOT)} = ${f2(P_ANY_HOT)}.`;
    },
    why: (_s, env) => {
      const share = round(simulateMax(env).hits / SIMS, 2);
      const [p, q] = simpleFraction(share);
      return `Odpowiedź projektantowi z liczbą: woksel z ${zdarzeniami(K_HOT)} i ok. ${fmtInt(Math.round(EXP_EMPTY))} pustych wokseli to zwykły wygląd przypadku — w ok. ${fmtInt(p)} na ${fmtInt(q)} dni gdzieś pojawi się taki woksel, nawet gdy nic nie jest zepsute. Kto szuka najgęstszego miejsca na mapie, prawie zawsze coś znajdzie. Żeby mówić o przyczynie, trzeba porównać mapę z wieloma symulacjami czystego przypadku (test zliczeń w komórkach, lekcja 8.H1) albo z ruchem w strefie (zakładka Pułapki). W ostatnim kroku zbieramy, gdzie ten wzorzec się przydaje.`;
    },
    formulas: (s, env) => {
      const sim = simulateMax(env);
      const hits = manyStats(s.many).filter((x) => x.max >= K_HOT).length;
      return [
        { result: term(`odsetek układów z wokselem ≥ ${fmtInt(K_HOT)} (symulacja)`, sim.hits / SIMS, f2(sim.hits / SIMS), 'goracy'), expr: [term(`układy z wokselem ≥ ${fmtInt(K_HOT)}`, sim.hits, fmtInt(sim.hits), 'goracy'), '/', term('wszystkie układy', SIMS, fmtInt(SIMS))] },
        { result: term('odsetek w tych miniaturach', hits / MANY, f2(hits / MANY), 'goracy'), expr: [term(`Areny z wokselem ≥ ${fmtInt(K_HOT)}`, hits, fmtInt(hits), 'goracy'), '/', term('liczba miniatur', MANY, fmtInt(MANY))] },
        { result: term(`szansa, że żaden woksel nie ma co najmniej ${fmtInt(K_HOT)} (przybliżenie)`, P_NONE_HOT, f2(P_NONE_HOT)), expr: ['(', '1', '−', term(`szansa co najmniej ${fmtInt(K_HOT)} w wokselu`, P_HOT, f4(P_HOT)), ')', 'do potęgi', term('liczba wokseli', NVOX, fmtInt(NVOX))] },
        { result: term(`szansa, że któryś ma co najmniej ${fmtInt(K_HOT)} (przybliżenie)`, P_ANY_HOT, f2(P_ANY_HOT)), expr: ['1', '−', term('szansa, że żaden', P_NONE_HOT, f2(P_NONE_HOT))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', top: false }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie, jak rozpoznać, pokrewne',
    controls: ['gora'],
    what: () =>
      `**Gdzie w telemetrii:** błędy w czasie, teleporty, kolizje i przycięcia z pozycją, interakcje z obiektami.\n\n**Jak rozpoznać czysty przypadek w danych:** (1) zliczenia w komórkach (wokselach albo oknach czasu) — wskaźnik rozproszenia ok. 1, a liczby pustych i zatłoczonych komórek jak z rozkładu Poissona (tabela pod Areną); (2) odległości do najbliższego sąsiada — przy skupianiu mniejsze, przy regularności większe niż w przypadku (sam test — lekcja 8.H2). Warunek wzorca: ta sama intensywność w całym obszarze. Gdy ruch jest nierówny, najpierw dzielimy zdarzenia przez czas obecności (zakładka Pułapki).`,
    why: () =>
      `Pokrewne: rozkład Poissona (liczba zdarzeń w komórce, lekcja 3.5), wykładniczy (przerwy między zdarzeniami w czasie, lekcja 3.10), Erlanga (czas do k-tego zdarzenia, lekcja 3.11), jednostajny (położenie zdarzenia przy znanej liczbie zdarzeń, lekcja 3.8). Na pytanie projektanta: skupiska i pusta przestrzeń na mapie ${zdarzen(N0)} to wygląd czystego przypadku, dopóki nie wychodzą poza to, co daje symulacja (krok ${krok('odpowiedz')}).`,
    apply: (s, env) => ({ ...s, phase: 'gdzie', top: isTop(env) }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.6: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.6',
  title: 'Jak wygląda czysty przypadek?',
  part: 3,
  level: 'rdzeń',
  requires: ['3.5'],
  defaultSeed: DEFAULT_SEED,
  question: `Mapa ${zdarzen(N0)} fizyki (kolizji obiektów) w Arenie z jednego dnia pokazuje kilka zbitych skupisk i dużą pustą przestrzeń przy wejściu. Projektant pyta, co jest nie tak w tych miejscach. Zanim ktoś zacznie szukać przyczyn: czy tak nie wygląda po prostu przypadek?`,
  params: [{ id: 'gora', label: 'Widok z góry', kind: 'toggle', default: false }],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
