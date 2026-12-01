/**
 * Lekcja 3.6 — pułapki (sceny płaskie z góry, obszar ok. 667 × 450 px):
 *   1. „najgęstsze miejsce = problem” — jeden dzień czystego przypadku (60 kolizji), kolumna najgęstszego woksela;
 *      akcja „100 losowych dni” układa słupki: w ilu dniach najgęstszy woksel miał 2, 3, 4… zdarzeń;
 *   2. „więcej zdarzeń tam, gdzie problem” — przełącznik „intensywność zależna od ruchu”: tydzień kolizji
 *      w kolumnach 2 × 2 m (z lewej) i te same kolizje na godzinę obecności awatarów (z prawej).
 */
import { fmtCountCase, fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { AxisSpec, BlockItem, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap, Vec3 } from '../../engine/types';
import { voxelBox } from '../../world';
import { COLS, GRID, K_HOT, N0, PER_VOX, P_ANY_HOT, STREAM_TRAP_CROWD, STREAM_TRAP_DAYS, TRAP_DAYS, WEEK_DAYS, WEEK_EVENTS, WEEK_HOURS, columnCounts, columnHours, stepNo, drawCrowd, drawCsr, round, voxStats, voxelCounts } from './model';
import { BY, buildScene, boardCam, label, miniCells, miniDots, miniFrame, miniH, miniW, miniX, miniY, term, zdarzen, zdarzeniami, dni, type Mini } from './scene';

const CAM = boardCam(15.5, 23, 0, BY);
const LEFT = -11.2;
const TITLE_Y = BY + 7.05;
const LEGEND_Y = BY + 6.4;

// ───────────────────────────── 1. najgęstsze miejsce ─────────────────────────────

export interface DaysState {
  /** Kolizje bieżącego dnia (ostatniego policzonego). */
  pts: Vec3[];
  /** Najwięcej zdarzeń w jednym wokselu — w każdym z policzonych dni (null: akcja jeszcze nie ruszyła). */
  maxes: number[] | null;
}

/** Kategorie słupków: „2 lub mniej”, 3, 4, 5, „6 lub więcej”. */
export const MAX_CATS = [2, 3, 4, 5, 6];
export const catOf = (m: number): number => Math.min(MAX_CATS.length - 1, Math.max(0, m - MAX_CATS[0]));
const catLabel = (k: number): string => (k === 0 ? `${fmtInt(MAX_CATS[0])} lub mniej` : k === MAX_CATS.length - 1 ? `${fmtInt(MAX_CATS[k])} lub więcej` : fmtInt(MAX_CATS[k]));

export function catCounts(maxes: readonly number[]): number[] {
  const out = MAX_CATS.map(() => 0);
  for (const m of maxes) out[catOf(m)]++;
  return out;
}

const DAY_MINI: Mini = { key: 'd-', ox: LEFT, oy: BY + 1.25, s: 0.72 };
const BARS = { x0: -9.5, x1: 10.5, y0: BY - 5.6, h: 4.2 };

function daysView(s: DaysState): SceneSpec {
  const c = voxelCounts(s.pts);
  const v = voxStats(c);
  const hot = v.max >= K_HOT;
  const xRight = DAY_MINI.ox + miniW(DAY_MINI) + 0.7;
  const labels: LabelItem[] = [
    label('tytul', [LEFT, TITLE_Y, 0], `Jeden dzień czystego przypadku: ${zdarzen(N0)} w ${fmtCountCase(GRID.count, 'wokselu', 'wokselach')}`, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, LEGEND_Y, 0], 'kropka: kolizja (widok z góry) · kwadrat: kolumna najgęstszego woksela', { style: 'muted', anchor: 'left' }),
    label('dzien', [xRight, BY + 4.6, 0], `${s.maxes ? `dzień ${fmtInt(s.maxes.length)}: ` : ''}najwięcej w wokselu — ${fmtInt(v.max)}`, { style: 'value', color: hot ? 'orange' : 'ink', anchor: 'left', tags: hot ? ['goracy'] : undefined }),
    label('srednia', [xRight, BY + 3.75, 0], `średnio w wokselu: ${fmtFixed(v.mean, 2)}`, { style: 'muted', anchor: 'left' }),
  ];
  const bars: BlockItem[] = [];
  const n = MAX_CATS.length;
  const w = (BARS.x1 - BARS.x0) / n;
  const counts = s.maxes ? catCounts(s.maxes) : MAX_CATS.map(() => 0);
  const top = Math.max(0.6 * TRAP_DAYS, ...counts) * 1.08;
  counts.forEach((k, i) => {
    const x = BARS.x0 + (i + 0.5) * w;
    const h = (BARS.h * k) / top;
    const isHot = MAX_CATS[i] >= K_HOT;
    if (k > 0) bars.push({ key: `b${i}`, pos: [x, BARS.y0 + h / 2, 0], size: [w * 0.62, h, 0.05], color: isHot ? 'orange' : 'blue', opacity: 0.8, tags: [isHot ? 'goracy' : 'zwykly'], info: `${dni(k)}: najwięcej w wokselu ${catLabel(i)}` });
    if (s.maxes) labels.push(label(`n${i}`, [x, BARS.y0 + h + 0.15, 0], fmtInt(k), { style: 'value', color: isHot ? 'orange' : 'ink', anchor: 'bottom', tags: isHot ? ['goracy'] : undefined }));
  });
  if (!s.maxes) labels.push(label('pusto', [(BARS.x0 + BARS.x1) / 2, BARS.y0 + BARS.h / 2, 0], `słupki pojawią się po kliknięciu „${fmtInt(TRAP_DAYS)} losowych dni”`, { style: 'muted' }));
  else {
    const hits = s.maxes.filter((m) => m >= K_HOT).length;
    labels.push(label('licznik', [xRight, BY + 2.6, 0], `dni z co najmniej ${fmtInt(K_HOT)}: ${fmtInt(hits)} z ${fmtInt(s.maxes.length)}`, { style: 'value', color: 'orange', anchor: 'left', tags: ['goracy'] }));
  }
  const axis: AxisSpec = {
    kind: 'axis',
    id: 'os-maksimum',
    from: [BARS.x0, BARS.y0, 0],
    to: [BARS.x1, BARS.y0, 0],
    ticks: MAX_CATS.map((_, i) => ({ t: (i + 0.5) / n, label: catLabel(i) })),
    title: 'najwięcej zdarzeń w jednym wokselu danego dnia',
  };
  const spec = buildScene({
    camera: CAM,
    boardLines: miniFrame(DAY_MINI),
    boardDots: miniDots(DAY_MINI, s.pts),
    boardCells: [...miniCells(DAY_MINI, GRID, v.argmax, hot ? 'orange' : 'neutral', 0.4), ...bars],
    labels,
    caption: s.maxes
      ? `Słupki: w ilu dniach najgęstszy woksel miał tyle zdarzeń. Pomarańczowe: co najmniej ${fmtInt(K_HOT)} — bez żadnej przyczyny, sam przypadek.`
      : `Mapa jednego dnia: ${zdarzen(N0)}, każde w losowym miejscu Areny. Najgęstszy woksel zawsze gdzieś jest.`,
  });
  return { ...spec, actors: [...spec.actors, axis] };
}

export const daysDemo: Demo<DaysState> = {
  params: [],
  intro: `Każdy dzień to ${zdarzen(N0)} w losowych miejscach Areny, bez żadnej wadliwej geometrii. Uruchom ${fmtInt(TRAP_DAYS)} dni i policz, jak często najgęstszy woksel ma co najmniej ${zdarzen(K_HOT)}.`,
  init: (env) => ({ pts: drawCsr(env.rng(STREAM_TRAP_DAYS).fork()), maxes: null }),
  view: daysView,
  readouts(s): Readout[] {
    const v = voxStats(voxelCounts(s.pts));
    const out: Readout[] = [
      { label: 'najwięcej zdarzeń w jednym wokselu (ten dzień)', text: fmtInt(v.max), value: v.max, tag: 'goracy' },
      { label: 'średnio w wokselu', text: fmtFixed(v.mean, 2), value: round(v.mean, 2) },
    ];
    if (s.maxes) {
      const hits = s.maxes.filter((m) => m >= K_HOT).length;
      out.push({ label: `dni z wokselem, który ma co najmniej ${zdarzen(K_HOT)}`, text: `${fmtInt(hits)} z ${fmtInt(s.maxes.length)}`, strong: true, tag: 'goracy' });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    if (!s.maxes) return [];
    const hits = s.maxes.filter((m) => m >= K_HOT).length;
    const share = round(hits / s.maxes.length, 2);
    return [{ result: term(`odsetek dni z wokselem ≥ ${fmtInt(K_HOT)}`, share, fmtFixed(share, 2), 'goracy'), expr: [term(`dni z wokselem ≥ ${fmtInt(K_HOT)}`, hits, fmtInt(hits), 'goracy'), '/', term('policzone dni', s.maxes.length, fmtInt(s.maxes.length))], note: `Przybliżenie bez losowania: ${fmtFixed(P_ANY_HOT, 2)}.` }];
  },
  actions: [
    {
      id: 'dni',
      label: `${fmtInt(TRAP_DAYS)} losowych dni`,
      *run(_start, env) {
        const r = env.rng(STREAM_TRAP_DAYS);
        const maxes: number[] = [];
        let pts: Vec3[] = [];
        for (let i = 0; i < TRAP_DAYS; i++) {
          pts = drawCsr(r.fork());
          maxes.push(voxStats(voxelCounts(pts)).max);
          if (i % 10 === 9 && i < TRAP_DAYS - 1) yield { pts, maxes: [...maxes] };
        }
        return { pts, maxes };
      },
      progress: (s) => (s.maxes ? s.maxes.length / TRAP_DAYS : 0),
    },
  ],
};

// ───────────────────────────── 2. ruch ─────────────────────────────

export interface CrowdState {
  crowd: boolean;
  pts: Vec3[];
}

const L_MINI: Mini = { key: 'l-', ox: LEFT, oy: BY - 2.6, s: 0.75 };
const R_MINI: Mini = { key: 'r-', ox: 0.8, oy: BY - 2.6, s: 0.75 };
/** Rząd kolumn przy wejściu (największe z) i rząd przy tylnej ścianie. */
export const FRONT_ROW = COLS.dims[2] - 1;
export const BACK_ROW = 0;
export const rowOf = (c: number): number => Math.floor(c / COLS.dims[0]);

export function rowSums(values: ArrayLike<number>, row: number): number {
  let s = 0;
  for (let c = 0; c < values.length; c++) if (rowOf(c) === row) s += values[c];
  return s;
}

export function crowdRates(s: CrowdState): { counts: Float64Array; hours: Float64Array; rates: number[] } {
  const counts = columnCounts(s.pts);
  const hours = columnHours(s.crowd);
  return { counts, hours, rates: Array.from(counts, (n, c) => n / hours[c]) };
}

function shadeCells(m: Mini, values: ArrayLike<number>, avg: number, text: (c: number) => string, tag: string): { cells: BlockItem[]; labels: LabelItem[] } {
  const cells: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (let c = 0; c < values.length; c++) {
    const b = voxelBox(COLS, c);
    const cx = miniX(m, (b.min[0] + b.max[0]) / 2);
    const cy = miniY(m, (b.min[2] + b.max[2]) / 2);
    const op = avg > 0 ? Math.min(0.85, 0.3 * (values[c] / avg)) : 0;
    cells.push({ key: `${m.key}c${c}`, pos: [cx, cy, 0.1], size: [COLS.size * m.s * 0.96, COLS.size * m.s * 0.96, 0.05], color: 'orange', opacity: Math.max(0.02, op), tags: [tag] });
    labels.push(label(`${m.key}t${c}`, [cx, cy, 0], text(c), { style: 'normal', tags: [tag] }));
  }
  return { cells, labels };
}

function crowdView(s: CrowdState): SceneSpec {
  const { counts, rates } = crowdRates(s);
  const avgCount = s.pts.length / COLS.count;
  const avgRate = s.pts.length / WEEK_HOURS;
  const left = shadeCells(L_MINI, counts, avgCount, (c) => fmtInt(counts[c]), 'zdarzenia');
  const right = shadeCells(R_MINI, rates, avgRate, (c) => fmtFixed(rates[c], 2), 'na-godzine');
  const headY = L_MINI.oy + miniH(L_MINI) + 0.45;
  const doorY = L_MINI.oy - 0.55;
  const labels: LabelItem[] = [
    label('tytul', [LEFT, TITLE_Y, 0], s.crowd ? 'Intensywność zależna od ruchu: tydzień kolizji' : 'Intensywność stała w całej Arenie: tydzień kolizji', { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, LEGEND_Y, 0], `widok z góry, kolumny ${fmtInt(COLS.size)} × ${fmtInt(COLS.size)} m · im mocniejszy pomarańczowy, tym więcej względem średniej`, { style: 'muted', anchor: 'left' }),
    label('lewa', [L_MINI.ox, headY, 0], 'liczba kolizji w kolumnie', { style: 'title', anchor: 'left', keepLit: true }),
    label('prawa', [R_MINI.ox, headY, 0], 'kolizje na godzinę obecności', { style: 'title', anchor: 'left', keepLit: true }),
    label('drzwiL', [L_MINI.ox + miniW(L_MINI) / 2, doorY, 0], 'wejście ↓ (dolna krawędź)', { style: 'muted' }),
    label('drzwiR', [R_MINI.ox + miniW(R_MINI) / 2, doorY, 0], 'wejście ↓ (dolna krawędź)', { style: 'muted' }),
    ...left.labels,
    ...right.labels,
  ];
  return buildScene({
    camera: CAM,
    boardLines: [...miniFrame(L_MINI), ...miniFrame(R_MINI)],
    boardCells: [...left.cells, ...right.cells],
    labels,
    caption: s.crowd
      ? `Z lewej skupisko kolizji przy wejściu — tam też stoi najwięcej awatarów. Z prawej kolizje podzielone przez godziny obecności: wyrównane.`
      : 'Ruch jest wszędzie taki sam, więc obie mapy pokazują to samo: czysty przypadek, bez wyraźnego skupiska.',
  });
}

export const crowdDemo: Demo<CrowdState> = {
  params: [{ id: 'ruch', label: 'Intensywność zależna od ruchu', kind: 'toggle', default: false }],
  intro: `Tydzień w Arenie: średnio ${zdarzen(WEEK_EVENTS)} (${fmtInt(WEEK_DAYS)} dni po ${fmtInt(N0)}) i ${fmtInt(WEEK_HOURS)} godzin obecności awatarów. Przełącznik sprawia, że awatary tłoczą się przy wejściu, a każda kolizja jest tak samo prawdopodobna na godzinę obecności.`,
  init: (env) => {
    const crowd = env.params.ruch === true;
    return { crowd, pts: drawCrowd(WEEK_EVENTS, crowd, env.rng(STREAM_TRAP_CROWD)) };
  },
  view: crowdView,
  readouts(s): Readout[] {
    const { counts, hours } = crowdRates(s);
    const nf = rowSums(counts, FRONT_ROW);
    const nb = rowSums(counts, BACK_ROW);
    const hf = round(rowSums(hours, FRONT_ROW), 1);
    const hb = round(rowSums(hours, BACK_ROW), 1);
    return [
      { label: 'kolizje w rzędzie kolumn przy wejściu', text: fmtInt(nf), value: nf, tag: 'zdarzenia', strong: true },
      { label: 'kolizje w rzędzie przy tylnej ścianie', text: fmtInt(nb), value: nb, tag: 'zdarzenia' },
      { label: 'na godzinę obecności — przy wejściu', text: fmtFixed(round(nf / hf, 2), 2), value: round(nf / hf, 2), tag: 'na-godzine', strong: true },
      { label: 'na godzinę obecności — przy tylnej ścianie', text: fmtFixed(round(nb / hb, 2), 2), value: round(nb / hb, 2), tag: 'na-godzine' },
    ];
  },
  formulas(s): LiveFormula[] {
    const { counts, hours } = crowdRates(s);
    return [
      { row: FRONT_ROW, name: 'przy wejściu' },
      { row: BACK_ROW, name: 'przy tylnej ścianie' },
    ].map(({ row, name }) => {
      const n = rowSums(counts, row);
      const h = round(rowSums(hours, row), 1);
      const r = round(n / h, 2);
      return { result: term(`kolizje na godzinę obecności ${name}`, r, fmtFixed(r, 2), 'na-godzine'), expr: [term(`kolizje w rzędzie ${name}`, n, fmtInt(n), 'zdarzenia'), '/', term(`godziny obecności w tym rzędzie`, h, fmtFixed(h, 1))] };
    });
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'najgestsze',
    title: 'Najgęstsze miejsce na mapie = problem',
    claim: `„W tym wokselu są ${fmtInt(K_HOT)} kolizje, ${krotnie(K_HOT / PER_VOX)} więcej niż średnio — tam jest błąd geometrii.”`,
    body: `Średnio na woksel przypada niecałe jedno zdarzenie, ale wokseli jest ${fmtInt(GRID.count)}. Wśród tylu liczb z rozkładu Poissona największa prawie zawsze odstaje od średniej: sam przypadek daje gdzieś woksel z co najmniej ${zdarzeniami(K_HOT)} w ok. ${fmtInt(Math.round(P_ANY_HOT * 100))}% dni (rachunek z kroku ${fmtInt(stepNo('odpowiedz'))}). Kto szuka najgęstszego miejsca na mapie, zawsze coś znajdzie — to problem wielu porównań naraz (lekcja 7.8): z wielu liczb wybieramy najbardziej skrajną.\n\nNajgęstszy woksel trzeba porównać z najgęstszymi wokselami z wielu symulacji czystego przypadku, a nie ze średnią. Taki test zliczeń w komórkach buduje lekcja 8.H1.`,
    watch: `Kliknij „${fmtInt(TRAP_DAYS)} losowych dni”. Policz pomarańczowe słupki: w tylu dniach najgęstszy woksel ma co najmniej ${zdarzen(K_HOT)}, choć geometria jest wszędzie taka sama.`,
    demo: daysDemo,
    fix: { lessonId: '7.8', text: 'Wiele porównań: szukanie najbardziej skrajnego wyniku' },
  },
  {
    id: 'ruch',
    title: 'Więcej zdarzeń tam, gdzie problem',
    claim: '„Przy wejściu do Areny kolizji jest najwięcej, więc tam jest coś nie tak.”',
    body: `Kolizje biorą się z ruchu: gdzie stoi więcej awatarów, tam więcej się zderza. Gdy intensywność jest proporcjonalna do obecności awatarów, mapa zdarzeń to po prostu mapa ruchu. Skupisko przy wejściu mówi wtedy tylko, że tam jest tłok.\n\nZanim szukasz przyczyny, podziel liczbę zdarzeń w komórce przez czas spędzony w niej przez awatary (ekspozycję, lekcja 1.12). Dopiero kolizje na godzinę obecności porównuje się z czystym przypadkiem.`,
    watch: 'Włącz przełącznik. Na lewej mapie przy dolnej krawędzi (wejście) pomarańczowy zrobi się wyraźnie mocniejszy, a prawa mapa zostanie wyrównana. Porównaj odczyty „na godzinę obecności” przy wejściu i przy tylnej ścianie.',
    demo: crowdDemo,
    fix: { lessonId: '12.7', text: 'Skupiska zdarzeń na jednostkę ekspozycji' },
  },
];
