/**
 * LEKCJA-GALERIA — nie jest lekcją kompendium. Jej jedyny cel to sprawdzenie silnika:
 * każdy rodzaj aktora, 2000 klocków przechodzących między układami, linie wielu serii,
 * panel-tabela i panel-drzewo, wzór z podświetlaniem w obie strony, krok z animacją,
 * krok z predykcją, krok z suwakiem, piaskownica z długą akcją, pułapka z pokazem
 * i po jednym zadaniu każdego rodzaju. Działa pod adresem #/lekcja/_demo, poza spisem treści.
 *
 * Jest też wzorcem użycia kontraktu (src/engine/types.ts): stan to zwykłe dane, kroki i obraz
 * to czyste funkcje, cała losowość z env.rng(strumień), każda liczba policzona ze stanu.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, logScale } from '../../engine/scales';
import type {
  ActorSpec,
  BlockItem,
  CameraSpec,
  Color,
  Demo,
  Env,
  Lesson,
  LineSeries,
  LiveFormula,
  OverlaySpec,
  ParamDef,
  PredictTask,
  Readout,
  SceneSpec,
  Sheet,
  Step,
  Task,
  Trap,
  Vec3,
} from '../../engine/types';

// ───────────────────────────── stan ─────────────────────────────

type Phase = 'start' | 'kolory' | 'skaner' | 'grupy' | 'histogram' | 'linie' | 'panele' | 'drzewo';

interface GalleryState {
  phase: Phase;
  /** Szansa przycięcia użyta do losowania. */
  chance: number;
  /** 1 = sesja z przycięciem. */
  flags: Uint8Array;
  /** 1 = słaby sprzęt. */
  weak: Uint8Array;
  /** Czas klatki sesji w ms. */
  values: Float32Array;
  /** Częstość przycięć „do tej pory" w pięciu światach (punkty w LINE_POINTS). */
  worlds: number[][];
}

const N = 2000;
const COLS = 50;
const GAP = 0.42;
const SIZE = 0.3;

/** Strumienie generatora: osobny dla każdej niezależnej rzeczy. */
const STREAM_FLAGS = 1;
const STREAM_WEAK = 2;
const STREAM_VALUES = 3;
const STREAM_WORLDS = 10;

const HIST_MIN = 8;
const HIST_MAX = 32;
const HIST_BINS = 20;

const WORLDS = 5;
const WORLD_LEN = 2000;
/** Liczby wejść, przy których rysujemy punkt linii (równo na skali logarytmicznej, bez powtórek). */
const LINE_POINTS: number[] = (() => {
  const out: number[] = [];
  for (let k = 0; k <= 120; k++) {
    const n = Math.round(Math.exp((Math.log(WORLD_LEN) * k) / 120));
    if (out[out.length - 1] !== n) out.push(n);
  }
  return out;
})();

function num(env: Env, id: string, fallback: number): number {
  const v = env.params[id];
  return typeof v === 'number' ? v : fallback;
}

function drawFlags(env: Env, n: number, chance: number, stream: number): Uint8Array {
  const rng = env.rng(stream);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = rng.bool(chance) ? 1 : 0;
  return out;
}

function countOnes(a: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < a.length; i++) c += a[i];
  return c;
}

function setup(env: Env): GalleryState {
  const chance = num(env, 'chance', 0.3);
  const flags = drawFlags(env, N, chance, STREAM_FLAGS);
  const weak = drawFlags(env, N, 0.3, STREAM_WEAK);
  const rng = env.rng(STREAM_VALUES);
  const values = new Float32Array(N);
  for (let i = 0; i < N; i++) values[i] = rng.normal(16 + 6 * weak[i] + 3 * flags[i], 2.5);
  return { phase: 'start', chance, flags, weak, values, worlds: [] };
}

function computeWorlds(env: Env, chance: number): number[][] {
  const worlds: number[][] = [];
  for (let w = 0; w < WORLDS; w++) {
    const rng = env.rng(STREAM_WORLDS + w);
    const line: number[] = [];
    let hits = 0;
    let next = 0;
    for (let i = 1; i <= WORLD_LEN; i++) {
      if (rng.bool(chance)) hits += 1;
      if (i === LINE_POINTS[next]) {
        line.push(hits / i);
        next += 1;
      }
    }
    worlds.push(line);
  }
  return worlds;
}

// ───────────────────────────── układy klocków ─────────────────────────────

function gridPos(i: number, n: number, cols: number, gap: number, y: number): Vec3 {
  const rows = Math.ceil(n / cols);
  return [((i % cols) - (cols - 1) / 2) * gap, y, (Math.floor(i / cols) - (rows - 1) / 2) * gap];
}

/** Miejsce w grupie: `rank` to numer klocka wśród klocków tej grupy. */
function clusterPos(rank: number, cols: number, gap: number, cx: number, z0: number, dir: 1 | -1, y: number): Vec3 {
  return [cx + ((rank % cols) - (cols - 1) / 2) * gap, y, z0 + dir * Math.floor(rank / cols) * gap];
}

function histBin(v: number): number {
  return Math.min(HIST_BINS - 1, Math.max(0, Math.floor(((v - HIST_MIN) / (HIST_MAX - HIST_MIN)) * HIST_BINS)));
}

function histCounts(values: Float32Array): number[] {
  const counts = new Array<number>(HIST_BINS).fill(0);
  for (let i = 0; i < values.length; i++) counts[histBin(values[i])] += 1;
  return counts;
}

const HIST_STEP = 1.1;
const HIST_LEVEL = 0.2;
const HIST_PER_LEVEL = 10;

function blockTags(flag: number, weak: number): string[] {
  const a = flag ? 'przyciecie' : 'gladko';
  const b = weak ? 'slaby' : 'mocny';
  return ['wszystkie', a, b, `${b}-${a}`];
}

function blockInfo(s: GalleryState, i: number): string {
  return `sesja ${fmtInt(i + 1)}: ${s.flags[i] ? 'przycięcie' : 'gładko'}, ${s.weak[i] ? 'słaby' : 'mocny'} sprzęt, klatka ${fmtNum(s.values[i], 1)} ms`;
}

/** Wszystkie klocki-sesje w układzie właściwym dla danej fazy. `scanX` — położenie skanera (lampki za nim). */
function sessionBlocks(s: GalleryState, phase: Phase, scanX: number | null): BlockItem[] {
  const items: BlockItem[] = [];
  const ranks = [0, 0, 0, 0];
  const binRank = new Array<number>(HIST_BINS).fill(0);
  for (let i = 0; i < N; i++) {
    const flag = s.flags[i];
    const weak = s.weak[i];
    let pos: Vec3;
    let size = SIZE;
    if (phase === 'grupy') {
      const r = ranks[flag]++;
      pos = flag ? clusterPos(r, 16, GAP, 7.2, -8, 1, SIZE / 2) : clusterPos(r, 30, GAP, -3.6, -8, 1, SIZE / 2);
    } else if (phase === 'panele' || phase === 'drzewo') {
      const g = weak * 2 + flag;
      const r = ranks[g]++;
      size = 0.22;
      const cx = flag ? -5.2 : 3.6;
      pos = weak ? clusterPos(r, flag ? 16 : 24, 0.3, cx, 1.2, 1, size / 2) : clusterPos(r, flag ? 16 : 24, 0.3, cx, -0.6, -1, size / 2);
    } else if (phase === 'histogram') {
      const b = histBin(s.values[i]);
      const r = binRank[b]++;
      size = 0.17;
      pos = [
        (b - (HIST_BINS - 1) / 2) * HIST_STEP + ((r % 5) - 2) * HIST_LEVEL,
        size / 2 + Math.floor(r / HIST_PER_LEVEL) * HIST_LEVEL,
        (Math.floor(r / 5) % 2) * HIST_LEVEL - HIST_LEVEL / 2,
      ];
    } else {
      pos = gridPos(i, N, COLS, GAP, SIZE / 2);
    }
    const colored = phase !== 'start';
    const color: Color = !colored ? 'neutral' : flag ? 'orange' : 'blue';
    const lit = phase === 'skaner' || phase === 'grupy' ? scanX === null || pos[0] <= scanX : false;
    items.push({
      key: i,
      pos,
      size,
      color,
      tags: blockTags(flag, weak),
      glow: flag === 1 && lit,
      info: blockInfo(s, i),
    });
  }
  return items;
}

// ───────────────────────────── obraz ─────────────────────────────

const CAM_GRID: CameraSpec = { mode: 'persp', position: [0, 17, 25], target: [0, 0, 1], fov: 40, viewWidth: 27 };
const CAM_HIST: CameraSpec = { mode: 'persp', position: [-0.6, 5, 27], target: [-0.6, 3, 0], fov: 40, viewWidth: 27 };
const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [-0.6, -0.3, 30], target: [-0.6, -0.3, 0], viewHeight: 14, viewWidth: 25 };
const CAM_PANELS: CameraSpec = { mode: 'persp', position: [-2, 19, 22], target: [-1, 0, 0], fov: 40, viewWidth: 30 };

const SCAN_FROM = -11.2;
const SCAN_TO = 11.2;

function floor(size: [number, number]): ActorSpec {
  return { kind: 'plane', id: 'podloga', center: [0, 0, 0], size, normal: 'y', color: 'floor', opacity: 1 };
}

function markers(): ActorSpec[] {
  const corners: Vec3[] = [
    [-11.4, 0.6, -9.4],
    [11.4, 0.6, -9.4],
    [-11.4, 0.6, 9.4],
    [11.4, 0.6, 9.4],
  ];
  return [
    {
      kind: 'blocks',
      id: 'slupki',
      shape: 'cylinder',
      items: corners.map((pos, k) => ({ key: k, pos, size: [0.5, 1.2, 0.5] as Vec3, color: 'accent' as Color, info: `słupek narożny ${k + 1} (walec)` })),
    },
    {
      kind: 'blocks',
      id: 'awatary',
      shape: 'sphere',
      items: [0, 1, 2, 3, 4, 5].map((k) => ({
        key: k,
        pos: [(k - 2.5) * 1.6, 0.35, 10.2] as Vec3,
        size: 0.7,
        color: (k % 2 ? 'blueSoft' : 'orangeSoft') as Color,
        info: `awatar ${k + 1} (kula)`,
      })),
    },
  ];
}

function scannerPlane(x: number, opacity: number): ActorSpec {
  return { kind: 'plane', id: 'skaner', center: [x, 1.4, 0], size: [18, 2.8], normal: 'x', color: 'accent', opacity, outline: true, tags: ['skaner'] };
}

function gridView(s: GalleryState, phase: Phase, scanX: number | null, caption: string): SceneSpec {
  const actors: ActorSpec[] = [
    floor([24, 20]),
    { kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(s, phase, scanX) },
    ...markers(),
    {
      kind: 'axis',
      id: 'os-kolumn',
      from: [-10.5, 0, 9.2],
      to: [10.5, 0, 9.2],
      ticks: axisTicks([0, COLS], 5, fmtInt),
      title: 'numer kolumny',
      tickDir: [0, 0, 1],
    },
    {
      kind: 'labels',
      id: 'podpisy',
      items: [
        { key: 'tytul', pos: [0, 2.6, -9.6], text: `${fmtInt(N)} sesji`, style: 'title' },
        { key: 'opis', pos: [-11.4, 1.6, 9.4], text: 'walec', style: 'muted', anchor: 'bottom' },
        { key: 'kule', pos: [5.4, 0.4, 10.2], text: 'kule', style: 'normal', anchor: 'left' },
      ],
    },
  ];
  if (scanX !== null) actors.push(scannerPlane(scanX, 0.22));
  return { camera: CAM_GRID, actors, caption };
}

function groupsView(s: GalleryState): SceneSpec {
  const hits = countOnes(s.flags);
  return {
    camera: CAM_GRID,
    actors: [
      floor([24, 20]),
      { kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(s, 'grupy', null) },
      ...markers(),
      {
        kind: 'labels',
        id: 'podpisy',
        items: [
          { key: 'tytul', pos: [0, 2.6, -9.6], text: 'dwie grupy', style: 'title' },
          { key: 'gladko', pos: [-3.6, 1.4, -8.6], text: `${fmtInt(N - hits)} gładko`, style: 'value', color: 'blue', tags: ['gladko'] },
          { key: 'przyciecie', pos: [7.2, 1.4, -8.6], text: `${fmtInt(hits)} z przycięciem`, style: 'value', color: 'orange', tags: ['przyciecie'] },
        ],
      },
    ],
    emphasize: ['przyciecie'],
    caption: 'Te same klocki w dwóch grupach. Grupa z przycięciem jest wyróżniona na stałe (emphasize), reszta przygasa.',
    transition: { duration: 0.9, stagger: 0.0006 },
  };
}

function histogramView(s: GalleryState, env: Env): SceneSpec {
  const counts = histCounts(s.values);
  const top = Math.max(...counts);
  const topBin = counts.indexOf(top);
  const x = linearScale([HIST_MIN, HIST_MAX], [(-HIST_BINS / 2) * HIST_STEP, (HIST_BINS / 2) * HIST_STEP]);
  const levelsToY = (count: number): number => (count / HIST_PER_LEVEL) * HIST_LEVEL;
  const yMax = Math.ceil(top / 50) * 50;
  const actors: ActorSpec[] = [
    floor([26, 6]),
    { kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(s, 'histogram', null) },
    {
      kind: 'axis',
      id: 'os-wartosci',
      from: [x(HIST_MIN), 0, 0.6],
      to: [x(HIST_MAX), 0, 0.6],
      ticks: axisTicks([HIST_MIN, HIST_MAX], 6, (v) => fmtNum(v)),
      title: 'czas klatki [ms]',
    },
    {
      kind: 'axis',
      id: 'os-liczby',
      from: [x(HIST_MIN) - 0.4, 0, 0],
      to: [x(HIST_MIN) - 0.4, levelsToY(yMax), 0],
      ticks: axisTicks([0, yMax], 5, fmtInt),
      title: 'liczba sesji',
      tickDir: [-1, 0, 0],
      grid: { dir: [1, 0, 0], length: HIST_BINS * HIST_STEP + 0.4 },
    },
    {
      kind: 'labels',
      id: 'podpisy',
      items: [
        {
          key: 'szczyt',
          pos: [(topBin - (HIST_BINS - 1) / 2) * HIST_STEP, levelsToY(top) + 0.3, 0],
          text: fmtInt(top),
          style: 'value',
          anchor: 'bottom',
        },
      ],
    },
  ];
  // Przewidywanie użytkownika (jeśli jest) — tylko do rysowania: pas między zaznaczonymi liczbami.
  const guess = env.answers['demo-p-slupek'];
  if (Array.isArray(guess) && typeof guess[0] === 'number' && typeof guess[1] === 'number') {
    const lo = levelsToY(Math.min(guess[0], guess[1]));
    const hi = levelsToY(Math.max(guess[0], guess[1]));
    actors.push({
      kind: 'plane',
      id: 'przewidywanie',
      center: [0, (lo + hi) / 2, -0.4],
      size: [HIST_BINS * HIST_STEP, Math.max(hi - lo, 0.02)],
      normal: 'z',
      color: 'accent',
      opacity: 0.16,
      outline: true,
      tags: ['przewidywanie'],
    });
  }
  return {
    camera: CAM_HIST,
    actors,
    caption: 'Klocki spadły do koszyków według czasu klatki. Fioletowy pas to Twoje przewidywanie.',
    transition: { duration: 1.1, stagger: 0.0005 },
  };
}

const LINE_COLORS: Color[] = ['blue', 'orange', 'accent', 'blueSoft', 'orangeSoft'];

function linesView(s: GalleryState): SceneSpec {
  const x = logScale([1, WORLD_LEN], [-10, 10]);
  const y = linearScale([0, 1], [-5.5, 5.5]);
  const series: LineSeries[] = s.worlds.map((line, w) => ({
    key: `swiat-${w}`,
    points: line.map((f, k) => [x(LINE_POINTS[k]), y(f), 0] as Vec3),
    color: LINE_COLORS[w % LINE_COLORS.length],
    width: w === 0 ? 3 : 2,
    opacity: w === 0 ? 1 : 0.85,
    tags: [`swiat-${w}`, 'swiaty'],
  }));
  series.push({
    key: 'prawda',
    points: [
      [x(1), y(s.chance), 0],
      [x(WORLD_LEN), y(s.chance), 0],
    ],
    color: 'ink',
    width: 1.5,
    dashed: true,
    tags: ['prawda'],
  });
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'plane', id: 'tlo', center: [0, 0, -0.5], size: [20, 11], normal: 'z', color: 'floor', opacity: 0.5 },
      { kind: 'lines', id: 'swiaty', series },
      {
        kind: 'axis',
        id: 'os-x',
        from: [x(1), y(0), 0],
        to: [x(WORLD_LEN), y(0), 0],
        ticks: axisTicks([1, WORLD_LEN], 4, fmtInt, 'log'),
        title: 'liczba wejść (skala logarytmiczna)',
      },
      {
        kind: 'axis',
        id: 'os-y',
        from: [x(1), y(0), 0],
        to: [x(1), y(1), 0],
        ticks: axisTicks([0, 1], 5, (v) => fmtFixed(v, 1)),
        title: 'częstość',
        tickDir: [-1, 0, 0],
        grid: { dir: [1, 0, 0], length: 20 },
      },
      {
        kind: 'labels',
        id: 'podpisy',
        items: [
          { key: 'prawda', pos: [x(WORLD_LEN), y(s.chance), 0], text: `prawdziwa szansa ${fmtPct(s.chance)}`, style: 'muted', anchor: 'bottom', tags: ['prawda'] },
          ...s.worlds.slice(0, 1).map((line) => ({
            key: 'swiat-0',
            pos: [x(WORLD_LEN), y(line[line.length - 1]), 0] as Vec3,
            text: fmtFixed(line[line.length - 1], 2),
            style: 'value' as const,
            anchor: 'left' as const,
            color: 'blue' as Color,
            tags: ['swiat-0'],
          })),
        ],
      },
    ],
    caption: 'Pięć światów: częstość przycięć po kolejnych wejściach. Linia przerywana to prawdziwa szansa.',
    transition: { duration: 0.8 },
  };
}

interface Counts {
  weakHit: number;
  weakOk: number;
  strongHit: number;
  strongOk: number;
}

function crossCounts(s: GalleryState): Counts {
  const c: Counts = { weakHit: 0, weakOk: 0, strongHit: 0, strongOk: 0 };
  for (let i = 0; i < N; i++) {
    if (s.weak[i]) {
      if (s.flags[i]) c.weakHit += 1;
      else c.weakOk += 1;
    } else if (s.flags[i]) c.strongHit += 1;
    else c.strongOk += 1;
  }
  return c;
}

function panels(s: GalleryState, full: boolean): OverlaySpec[] {
  const c = crossCounts(s);
  const weak = c.weakHit + c.weakOk;
  const strong = c.strongHit + c.strongOk;
  const table: OverlaySpec = {
    kind: 'table',
    id: 'tabela',
    title: 'Te same liczby jako tabela 2×2',
    columns: ['przycięcie', 'gładko', 'razem'],
    rows: [
      {
        header: 'słaby sprzęt',
        cells: [
          { text: fmtInt(c.weakHit), tag: 'slaby-przyciecie' },
          { text: fmtInt(c.weakOk), tag: 'slaby-gladko' },
          { text: fmtInt(weak), tag: 'slaby', strong: true },
        ],
      },
      {
        header: 'mocny sprzęt',
        cells: [
          { text: fmtInt(c.strongHit), tag: 'mocny-przyciecie' },
          { text: fmtInt(c.strongOk), tag: 'mocny-gladko' },
          { text: fmtInt(strong), tag: 'mocny', strong: true },
        ],
      },
      {
        header: 'razem',
        cells: [
          { text: fmtInt(c.weakHit + c.strongHit), tag: 'przyciecie', strong: true },
          { text: fmtInt(c.weakOk + c.strongOk), tag: 'gladko', strong: true },
          { text: fmtInt(N), tag: 'wszystkie', strong: true },
        ],
      },
    ],
    placement: full ? 'full' : 'corner',
  };
  const tree: OverlaySpec = {
    kind: 'tree',
    id: 'drzewo',
    title: 'Te same liczby jako drzewo',
    root: {
      label: 'wszystkie sesje',
      value: fmtInt(N),
      tag: 'wszystkie',
      children: [
        {
          label: 'słaby sprzęt',
          value: fmtInt(weak),
          edge: `× ${fmtFixed(weak / N, 2)}`,
          tag: 'slaby',
          color: 'neutral',
          children: [
            { label: 'przycięcie', value: fmtInt(c.weakHit), edge: `× ${fmtFixed(c.weakHit / Math.max(weak, 1), 2)}`, tag: 'slaby-przyciecie', color: 'orange' },
            { label: 'gładko', value: fmtInt(c.weakOk), edge: `× ${fmtFixed(c.weakOk / Math.max(weak, 1), 2)}`, tag: 'slaby-gladko', color: 'blue' },
          ],
        },
        {
          label: 'mocny sprzęt',
          value: fmtInt(strong),
          edge: `× ${fmtFixed(strong / N, 2)}`,
          tag: 'mocny',
          color: 'neutral',
          children: [
            { label: 'przycięcie', value: fmtInt(c.strongHit), edge: `× ${fmtFixed(c.strongHit / Math.max(strong, 1), 2)}`, tag: 'mocny-przyciecie', color: 'orange' },
            { label: 'gładko', value: fmtInt(c.strongOk), edge: `× ${fmtFixed(c.strongOk / Math.max(strong, 1), 2)}`, tag: 'mocny-gladko', color: 'blue' },
          ],
        },
      ],
    },
    placement: full ? 'full' : 'corner',
  };
  return full ? [tree, table] : [table];
}

function panelsView(s: GalleryState, full: boolean): SceneSpec {
  return {
    camera: CAM_PANELS,
    actors: [
      floor([24, 34]),
      { kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(s, 'panele', null) },
      {
        kind: 'labels',
        id: 'podpisy',
        items: [
          { key: 'slaby', pos: [-10.2, 0.4, 3], text: 'słaby sprzęt', style: 'title', anchor: 'right', tags: ['slaby'] },
          { key: 'mocny', pos: [-10.2, 0.4, -3], text: 'mocny sprzęt', style: 'title', anchor: 'right', tags: ['mocny'] },
          { key: 'przyciecie', pos: [-5.2, 0.4, 0.3], text: 'przycięcie', style: 'normal', color: 'orange', tags: ['przyciecie'] },
          { key: 'gladko', pos: [3.6, 0.4, 0.3], text: 'gładko', style: 'normal', color: 'blue', tags: ['gladko'] },
        ],
      },
    ],
    overlays: panels(s, full),
    caption: full
      ? 'Panele „zamiast sceny”: drzewo i tabela zajmują cały obszar. Najedź na węzeł albo komórkę.'
      : 'Cztery grupy klocków i tabela w rogu. Najedź na komórkę tabeli — podświetli się jej grupa.',
    transition: { duration: 0.9, stagger: 0.0004 },
  };
}

function view(s: GalleryState, env: Env): SceneSpec {
  switch (s.phase) {
    case 'start':
      return gridView(s, 'start', null, `${fmtInt(N)} szarych klocków-sesji, cztery walce w rogach i sześć kul z przodu. Najedź na klocek.`);
    case 'kolory':
      return gridView(s, 'kolory', null, 'Pomarańczowe: sesje z przycięciem. Niebieskie: gładkie. Najedź na składnik wzoru.');
    case 'skaner':
      return gridView(s, 'skaner', SCAN_TO, 'Skaner przejechał: nad każdym klockiem z przycięciem świeci lampka.');
    case 'grupy':
      return groupsView(s);
    case 'histogram':
      return histogramView(s, env);
    case 'linie':
      return linesView(s);
    case 'panele':
      return panelsView(s, false);
    case 'drzewo':
      return panelsView(s, true);
  }
}

// ───────────────────────────── wzory ─────────────────────────────

function frequencyFormula(s: GalleryState): LiveFormula {
  const hits = countOnes(s.flags);
  return {
    result: { label: 'częstość', value: hits / N, text: fmtFixed(hits / N, 2) },
    expr: [
      { label: 'liczba klocków z przycięciem', value: hits, text: fmtInt(hits), tag: 'przyciecie' },
      '/',
      { label: 'liczba wszystkich klocków', value: N, text: fmtInt(N), tag: 'wszystkie' },
    ],
    note: 'Najedź na składnik: w scenie zostaną podświetlone klocki, które liczy. Działa też w drugą stronę.',
  };
}

function meanFormula(s: GalleryState): LiveFormula {
  let sum = 0;
  for (let i = 0; i < N; i++) sum += s.values[i];
  return {
    result: { label: 'średni czas klatki', value: sum / N, text: `${fmtFixed(sum / N, 1)} ms` },
    expr: [
      { label: 'suma czasów klatek', value: sum, text: fmtFixed(sum, 1) },
      '/',
      { label: 'liczba sesji', value: N, text: fmtInt(N), tag: 'wszystkie' },
    ],
  };
}

function conditionalFormulas(s: GalleryState): LiveFormula[] {
  const c = crossCounts(s);
  const weak = c.weakHit + c.weakOk;
  const hits = c.weakHit + c.strongHit;
  const safe = (a: number, b: number): number => (b > 0 ? a / b : 0);
  return [
    {
      result: { label: 'szansa przycięcia wśród słabych', value: safe(c.weakHit, weak), text: fmtFixed(safe(c.weakHit, weak), 2) },
      expr: [
        { label: 'sesje słabe z przycięciem', value: c.weakHit, text: fmtInt(c.weakHit), tag: 'slaby-przyciecie' },
        '/',
        { label: 'wszystkie sesje słabe', value: weak, text: fmtInt(weak), tag: 'slaby' },
      ],
    },
    {
      result: { label: 'szansa (słaby lub przycięcie)', value: safe(weak + hits - c.weakHit, N), text: fmtFixed(safe(weak + hits - c.weakHit, N), 2) },
      expr: [
        '(',
        { label: 'sesje słabe', value: weak, text: fmtInt(weak), tag: 'slaby' },
        '+',
        { label: 'sesje z przycięciem', value: hits, text: fmtInt(hits), tag: 'przyciecie' },
        '−',
        { label: 'część wspólna, liczona dwa razy', value: c.weakHit, text: fmtInt(c.weakHit), tag: 'slaby-przyciecie' },
        ')',
        '/',
        { label: 'wszystkie sesje', value: N, text: fmtInt(N), tag: 'wszystkie' },
      ],
      note: 'Długi wzór zawija się całymi kolumnami: nazwa zostaje nad swoją liczbą.',
    },
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const predictTop: PredictTask = {
  kind: 'predykcja',
  id: 'demo-p-slupek',
  title: 'najwyższy słupek',
  prompt: `Za chwilę ${fmtInt(N)} klocków spadnie do ${HIST_BINS} koszyków według czasu klatki. **Ile klocków trafi do najwyższego słupka?** Zaznacz zakres dwoma uchwytami.`,
  input: { type: 'range', min: 0, max: 600, step: 10, unit: 'klocków' },
  hints: [
    `Gdyby klocki rozłożyły się równo, w każdym koszyku byłoby ${fmtInt(N / HIST_BINS)}.`,
    'Rozkład ma garb pośrodku, więc środkowe koszyki są kilka razy pełniejsze niż średnia.',
    'W najwyższym koszyku ląduje zwykle od 200 do 280 klocków.',
  ],
  explanation: 'To pytanie sprawdza pole zakresu z dwoma uchwytami i rysowanie przewidywania w scenie (fioletowy pas).',
  reveal(answer, state) {
    const s = state as GalleryState;
    const top = Math.max(...histCounts(s.values));
    const [lo, hi] = Array.isArray(answer) ? [Math.min(answer[0], answer[1]), Math.max(answer[0], answer[1])] : [Number(answer), Number(answer)];
    const inside = top >= lo && top <= hi;
    const width = hi - lo;
    const miss = inside ? 0 : Math.min(Math.abs(top - lo), Math.abs(top - hi));
    const verdict = inside && width <= 120 ? 'trafione' : inside || miss <= 40 ? 'blisko' : 'daleko';
    const comment = inside
      ? width <= 120
        ? 'Wynik mieści się w Twoim zakresie, a zakres jest wąski.'
        : `Wynik mieści się w zakresie, ale zakres o szerokości ${fmtInt(width)} mówi niewiele — spróbuj węziej.`
      : `Wynik leży ${fmtInt(miss)} klocków poza Twoim zakresem.`;
    return { truthText: `${fmtInt(top)} klocków`, verdict, comment };
  },
  samples: { correct: [200, 300], wrong: [0, 50] },
};

const steps: Array<Step<GalleryState>> = [
  {
    id: 'kolory',
    title: 'Kolory i wzór',
    what: 'Malujemy klocki: **pomarańczowe** to sesje z przycięciem, **niebieskie** — gładkie. Położenie się nie zmienia, zmienia się tylko kolor.',
    why: 'Sprawdzamy płynną zmianę koloru 2000 klocków oraz [[częstość]] jako żywy wzór: najedź na składnik wzoru albo na klocek.',
    formulas: (s) => [frequencyFormula(s)],
    apply: (s) => ({ ...s, phase: 'kolory' }),
  },
  {
    id: 'skaner',
    title: 'Skaner z lampkami',
    what: 'Półprzezroczysta płaszczyzna przejeżdża przez scenę i zapala **lampkę** nad każdym klockiem z przycięciem.',
    why: 'Sprawdzamy animację kroku (`animate`): obraz jest liczony w każdej klatce z chwili t. Kliknij „Dalej” w trakcie, żeby ją pominąć.',
    formulas: (s) => [frequencyFormula(s)],
    apply: (s) => ({ ...s, phase: 'skaner' }),
    animate: {
      duration: 3,
      frame(prev, next, t) {
        const x = SCAN_FROM + (SCAN_TO - SCAN_FROM) * t;
        const spec = gridView(next, 'skaner', x, `Skaner w drodze: ${fmtPct(t)} sceny za nim.`);
        // t = 0 musi wyglądać jak stan przed krokiem: bez lampek i ze skanerem dopiero pojawiającym się
        return t <= 0 ? { ...gridView(prev, 'kolory', null, ''), caption: spec.caption } : spec;
      },
    },
  },
  {
    id: 'grupy',
    title: 'Przegrupowanie',
    what: 'Klocki rozjeżdżają się na dwie grupy: gładkie po lewej, z przycięciem po prawej. Ruszają jeden po drugim.',
    why: 'Sprawdzamy przejście między układami z opóźnieniem startu (`stagger`), podpisy z liczbami i stałe wyróżnienie (`emphasize`).',
    formulas: (s) => [frequencyFormula(s)],
    apply: (s) => ({ ...s, phase: 'grupy' }),
  },
  {
    id: 'histogram',
    title: 'Histogram',
    what: 'Każdy klocek spada do koszyka odpowiadającego jego czasowi klatki. Kamera zjeżdża niżej.',
    why: 'Sprawdzamy pytanie-predykcję przed krokiem, przejazd kamery, osie z siatką i podpis z liczbą.',
    formulas: (s) => [meanFormula(s)],
    predict: predictTop,
    apply: (s) => ({ ...s, phase: 'histogram' }),
  },
  {
    id: 'linie',
    title: 'Linie i suwak',
    what: (s) =>
      `Klocki znikają, a kamera przechodzi w widok płaski. Pięć linii to częstość przycięć w pięciu światach przy szansie **${fmtPct(s.chance)}**. Przesuń suwak.`,
    why: 'Sprawdzamy znikanie 2000 klocków, przejście z kamery przestrzennej na płaską, linie wielu serii, linię przerywaną i suwak w kroku.',
    formulas: (s) => {
      const last = s.worlds[0]?.[s.worlds[0].length - 1] ?? 0;
      const hits = Math.round(last * WORLD_LEN);
      return [
        {
          result: { label: 'częstość w świecie 1', value: hits / WORLD_LEN, text: fmtFixed(hits / WORLD_LEN, 2), tag: 'swiat-0' },
          expr: [
            { label: 'wejścia z przycięciem w świecie 1', value: hits, text: fmtInt(hits), tag: 'swiat-0' },
            '/',
            { label: 'wszystkie wejścia', value: WORLD_LEN, text: fmtInt(WORLD_LEN), tag: 'swiaty' },
          ],
        },
      ];
    },
    controls: ['chance'],
    apply: (s, env) => ({ ...s, phase: 'linie', worlds: computeWorlds(env, s.chance) }),
  },
  {
    id: 'panele',
    title: 'Tabela w rogu',
    what: 'Klocki wracają w czterech grupach: sprzęt słaby i mocny, z przycięciem i bez. W rogu sceny ta sama informacja jako tabela.',
    why: 'Sprawdzamy pojawianie się 2000 klocków, panel HTML w rogu i podświetlanie między tabelą, wzorem i sceną.',
    formulas: (s) => conditionalFormulas(s),
    apply: (s) => ({ ...s, phase: 'panele' }),
  },
  {
    id: 'drzewo',
    title: 'Drzewo zamiast sceny',
    what: 'Panele zajmują cały obszar sceny: drzewo z gałęziami i tabela pod spodem.',
    why: 'Sprawdzamy panel w trybie „zamiast sceny”. To ostatni krok — niżej są odnośniki do pozostałych zakładek.',
    formulas: (s) => conditionalFormulas(s).slice(0, 1),
    apply: (s) => ({ ...s, phase: 'drzewo' }),
  },
];

// ───────────────────────────── piaskownica ─────────────────────────────

interface SandboxState {
  n: number;
  chance: number;
  layout: string;
  lamps: boolean;
  flags: Uint8Array;
  /** Liczba eksperymentów w każdym koszyku częstości. */
  bins: number[];
  runs: number;
  /** Suma częstości ze wszystkich eksperymentów (do średniej). */
  sum: number;
}

const EXPERIMENTS = 3000;
const EXPERIMENT_DRAWS = 20000;
const EXP_BINS = 25;
const EXP_HALF_WIDTH = 0.0125;

const sandboxParams: ParamDef[] = [
  { id: 'n', label: 'Liczba klocków', kind: 'slider', default: 2000, values: [100, 500, 2000, 5000, 10000], scale: 'log', format: fmtInt },
  { id: 'chance', label: 'Szansa przycięcia', kind: 'slider', default: 0.3, min: 0.05, max: 0.95, step: 0.05, format: (v) => fmtPct(v) },
  {
    id: 'layout',
    label: 'Układ',
    kind: 'choice',
    default: 'siatka',
    options: [
      { value: 'siatka', label: 'siatka' },
      { value: 'grupy', label: 'dwie grupy' },
    ],
  },
  { id: 'lamps', label: 'Lampki nad przycięciami', kind: 'toggle', default: false, help: 'Sprawdza lampki przy dużej liczbie klocków.' },
];

function sandboxView(s: SandboxState): SceneSpec {
  const cols = Math.ceil(Math.sqrt(s.n * 1.25));
  const gap = 20 / cols;
  const size = gap * 0.72;
  const rows = Math.ceil(s.n / cols);
  const depth = rows * gap;
  const items: BlockItem[] = [];
  const ranks = [0, 0];
  const hits = countOnes(s.flags);
  const leftCols = Math.max(1, Math.round(cols * 0.68));
  const rightCols = Math.max(1, cols - leftCols - 2);
  for (let i = 0; i < s.n; i++) {
    const flag = s.flags[i];
    let pos: Vec3;
    if (s.layout === 'grupy') {
      const r = ranks[flag]++;
      pos = flag
        ? clusterPos(r, rightCols, gap, 10 - (rightCols * gap) / 2, -depth / 2, 1, size / 2)
        : clusterPos(r, leftCols, gap, -10 + (leftCols * gap) / 2, -depth / 2, 1, size / 2);
    } else {
      pos = gridPos(i, s.n, cols, gap, size / 2);
    }
    items.push({
      key: i,
      pos,
      size,
      color: flag ? 'orange' : 'blue',
      tags: ['wszystkie', flag ? 'przyciecie' : 'gladko'],
      glow: s.lamps && flag === 1,
      info: `klocek ${fmtInt(i + 1)}: ${flag ? 'przycięcie' : 'gładko'}`,
    });
  }
  // histogram wyników eksperymentów: słupki za siatką
  const backZ = -depth / 2 - 2.6;
  const barW = 20 / EXP_BINS;
  const peak = Math.max(1, ...s.bins);
  const unit = 6 / Math.max(peak, 40);
  const bars: BlockItem[] = [];
  s.bins.forEach((count, b) => {
    if (count === 0) return;
    bars.push({
      key: b,
      pos: [(b - (EXP_BINS - 1) / 2) * barW, (count * unit) / 2, backZ],
      size: [barW * 0.86, count * unit, 0.4],
      color: 'accent',
      tags: ['eksperymenty'],
      info: `${fmtInt(count)} eksperymentów z częstością około ${fmtFixed(s.chance - EXP_HALF_WIDTH + ((b + 0.5) / EXP_BINS) * 2 * EXP_HALF_WIDTH, 4)}`,
    });
  });
  const lo = s.chance - EXP_HALF_WIDTH;
  const hi = s.chance + EXP_HALF_WIDTH;
  return {
    camera: { mode: 'persp', position: [0, 16, 27], target: [0, 1.5, -1.5], fov: 40, viewWidth: 27 },
    actors: [
      { kind: 'plane', id: 'podloga', center: [0, 0, 0], size: [21.5, depth + 1], normal: 'y', color: 'floor', opacity: 1 },
      { kind: 'blocks', id: 'klocki', shape: 'box', items },
      { kind: 'blocks', id: 'wyniki', shape: 'box', items: bars },
      {
        kind: 'axis',
        id: 'os-wynikow',
        from: [-10, 0, backZ + 0.4],
        to: [10, 0, backZ + 0.4],
        ticks: axisTicks([lo, hi], 5, (v) => fmtFixed(v, 3)),
        title: `częstość w eksperymencie (${fmtInt(EXPERIMENT_DRAWS)} wejść)`,
        tickDir: [0, 0, 1],
      },
      {
        kind: 'labels',
        id: 'podpisy',
        items: [
          { key: 'runs', pos: [-10, 6.6, backZ], text: `eksperymentów: ${fmtInt(s.runs)}`, style: 'title', anchor: 'left', tags: ['eksperymenty'] },
          { key: 'hits', pos: [10, 0.2, depth / 2 + 1], text: `${fmtInt(hits)} z ${fmtInt(s.n)} z przycięciem`, style: 'value', anchor: 'right', color: 'orange', tags: ['przyciecie'] },
        ],
      },
    ],
    caption: 'Z przodu klocki, z tyłu histogram częstości z eksperymentów.',
  };
}

const sandbox: Demo<SandboxState> = {
  params: sandboxParams,
  intro: 'Zmień liczbę klocków (do 10 000) i układ. Przycisk uruchamia długie obliczenie liczone porcjami — można je przerwać.',
  init(env) {
    const n = num(env, 'n', 2000);
    const chance = num(env, 'chance', 0.3);
    return {
      n,
      chance,
      layout: String(env.params.layout ?? 'siatka'),
      lamps: env.params.lamps === true,
      flags: drawFlags(env, n, chance, STREAM_FLAGS),
      bins: new Array<number>(EXP_BINS).fill(0),
      runs: 0,
      sum: 0,
    };
  },
  view: (s) => sandboxView(s),
  readouts(s): Readout[] {
    const hits = countOnes(s.flags);
    return [
      { label: 'klocków', text: fmtInt(s.n), value: s.n, tag: 'wszystkie' },
      { label: 'z przycięciem', text: fmtInt(hits), value: hits, tag: 'przyciecie' },
      { label: 'eksperymentów', text: fmtInt(s.runs), value: s.runs, tag: 'eksperymenty' },
      {
        label: 'średnia częstość z eksperymentów',
        text: s.runs > 0 ? fmtFixed(s.sum / s.runs, 4) : 'jeszcze brak',
        ...(s.runs > 0 ? { value: s.sum / s.runs } : {}),
        strong: true,
        tag: 'eksperymenty',
      },
    ];
  },
  formulas(s): LiveFormula[] {
    const hits = countOnes(s.flags);
    return [
      {
        result: { label: 'częstość', value: hits / s.n, text: fmtFixed(hits / s.n, 3) },
        expr: [
          { label: 'klocki z przycięciem', value: hits, text: fmtInt(hits), tag: 'przyciecie' },
          '/',
          { label: 'wszystkie klocki', value: s.n, text: fmtInt(s.n), tag: 'wszystkie' },
        ],
      },
    ];
  },
  actions: [
    {
      id: 'eksperymenty',
      label: `Uruchom ${fmtInt(EXPERIMENTS)} eksperymentów`,
      *run(start, env) {
        let state: SandboxState = { ...start, bins: new Array<number>(EXP_BINS).fill(0), runs: 0, sum: 0 };
        for (let k = 0; k < EXPERIMENTS; k++) {
          const rng = env.rng(1000 + k);
          let hits = 0;
          for (let i = 0; i < EXPERIMENT_DRAWS; i++) if (rng.bool(state.chance)) hits += 1;
          const freq = hits / EXPERIMENT_DRAWS;
          const b = Math.min(EXP_BINS - 1, Math.max(0, Math.floor(((freq - (state.chance - EXP_HALF_WIDTH)) / (2 * EXP_HALF_WIDTH)) * EXP_BINS)));
          const bins = state.bins.slice();
          bins[b] += 1;
          state = { ...state, bins, runs: k + 1, sum: state.sum + freq };
          if (k + 1 < EXPERIMENTS) yield state;
        }
        return state;
      },
      progress: (s) => s.runs / EXPERIMENTS,
    },
  ],
};

// ───────────────────────────── pułapka z pokazem ─────────────────────────────

interface SmallState {
  n: number;
  /** Częstości w 20 światach. */
  freqs: number[];
}

const BAND: [number, number] = [0.25, 0.35];

const smallSample: Demo<SmallState> = {
  params: [{ id: 'n', label: 'Liczba wejść w każdym świecie', kind: 'slider', default: 10, values: [10, 30, 100, 300, 1000, 3000], scale: 'log', format: fmtInt }],
  intro: 'Dwadzieścia światów z tą samą szansą 30%. Każda kula to częstość zmierzona w jednym świecie.',
  init(env) {
    const n = num(env, 'n', 10);
    const freqs: number[] = [];
    for (let w = 0; w < 20; w++) freqs.push(countOnes(drawFlags(env, n, 0.3, 200 + w)) / n);
    return { n, freqs };
  },
  view(s) {
    const x = linearScale([0, 1], [-9, 9]);
    const slots = s.freqs.map((f) => Math.round(f * 40));
    const tallest = Math.max(...slots.map((slot) => slots.filter((other) => other === slot).length));
    // wysoki stos (wszystkie światy w jednym miejscu) ściska się, żeby nie wyjść poza obraz
    const rise = Math.min(0.62, 7.2 / tallest);
    const stack = new Map<number, number>();
    const items: BlockItem[] = s.freqs.map((f, w) => {
      const slot = slots[w];
      const level = stack.get(slot) ?? 0;
      stack.set(slot, level + 1);
      const inside = f >= BAND[0] && f <= BAND[1];
      return {
        key: w,
        pos: [x(slot / 40), -3.6 + level * rise, 0],
        size: Math.min(0.56, rise * 1.5),
        color: inside ? 'blue' : 'orange',
        tags: [inside ? 'wpasie' : 'pozapasem', 'swiaty'],
        info: `świat ${w + 1}: częstość ${fmtFixed(f, 2)}`,
      };
    });
    return {
      camera: { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 11, viewWidth: 21 },
      actors: [
        { kind: 'plane', id: 'pas', center: [x((BAND[0] + BAND[1]) / 2), 0, -0.5], size: [x(BAND[1]) - x(BAND[0]), 8], normal: 'z', color: 'blueSoft', opacity: 0.35, outline: true, tags: ['wpasie'] },
        { kind: 'blocks', id: 'swiaty', shape: 'sphere', items },
        { kind: 'axis', id: 'os', from: [x(0), -4, 0], to: [x(1), -4, 0], ticks: axisTicks([0, 1], 10, (v) => fmtFixed(v, 1)), title: 'częstość przycięć w jednym świecie' },
        { kind: 'labels', id: 'podpisy', items: [{ key: 'pas', pos: [x(0.3), 4.2, 0], text: 'pas 0,25–0,35', style: 'muted', tags: ['wpasie'] }] },
      ],
      caption: 'Niebieskie kule mieszczą się w pasie wokół prawdziwej szansy, pomarańczowe — nie.',
    };
  },
  readouts(s): Readout[] {
    const inside = s.freqs.filter((f) => f >= BAND[0] && f <= BAND[1]).length;
    const min = Math.min(...s.freqs);
    const max = Math.max(...s.freqs);
    return [
      { label: 'światów w pasie', text: `${fmtInt(inside)} z ${fmtInt(s.freqs.length)}`, tag: 'wpasie', strong: true },
      { label: 'najmniejsza częstość', text: fmtFixed(min, 2), value: min },
      { label: 'największa częstość', text: fmtFixed(max, 2), value: max },
    ];
  },
};

const traps: Trap[] = [
  {
    id: 'mala-proba',
    title: 'Mała próba',
    claim: '„W dziesięciu wejściach były dwa przycięcia, czyli szansa to 20%.”',
    body: 'Przy małej liczbie wejść częstość skacze od świata do świata, choć prawdziwa szansa jest wszędzie taka sama. Jedna mała próba mówi niewiele.',
    watch: 'Przesuń suwak w prawo: kule zbiegają się do pasa wokół 0,30.',
    demo: smallSample,
    fix: { lessonId: '5.20', text: 'ile próbek potrzeba, żeby wynik był stabilny' },
  },
  {
    id: 'bez-pokazu',
    title: 'Pułapka bez pokazu',
    claim: '„Skoro scena wygląda dobrze, to liczby też są dobre.”',
    body: 'Ta pozycja sprawdza pułapkę bez sceny i odnośnik do lekcji, której moduł może już istnieć.',
    fix: { lessonId: '2.1', text: 'od czego zacząć' },
  },
];

// ───────────────────────────── zadania ─────────────────────────────

interface BlocksState {
  n: number;
  chance: number;
  flags: Uint8Array;
}

function simpleBlocksDemo(n: number, withSlider: boolean): Demo<BlocksState> {
  return {
    params: withSlider
      ? [{ id: 'chance', label: 'Szansa przycięcia', kind: 'slider', default: 0.3, min: 0.05, max: 0.95, step: 0.05, format: (v) => fmtPct(v) }]
      : [],
    init(env) {
      const chance = num(env, 'chance', 0.3);
      return { n, chance, flags: drawFlags(env, n, chance, STREAM_FLAGS) };
    },
    view(s) {
      const cols = Math.ceil(Math.sqrt(s.n * 1.6));
      const gap = 18 / cols;
      return {
        camera: { mode: 'persp', position: [0, 13, 17], target: [0, 0, 0.5], fov: 40, viewWidth: 23 },
        actors: [
          { kind: 'plane', id: 'podloga', center: [0, 0, 0], size: [21, 14], normal: 'y', color: 'floor', opacity: 1 },
          {
            kind: 'blocks',
            id: 'klocki',
            shape: 'box',
            items: Array.from(s.flags, (flag, i) => ({
              key: i,
              pos: gridPos(i, s.n, cols, gap, gap * 0.36),
              size: gap * 0.72,
              color: (flag ? 'orange' : 'blue') as Color,
              tags: ['wszystkie', flag ? 'przyciecie' : 'gladko'],
            })),
          },
        ],
        caption: `${fmtInt(s.n)} klocków przy szansie przycięcia ${fmtPct(s.chance)}.`,
      };
    },
    readouts(s) {
      const hits = countOnes(s.flags);
      return [
        { label: 'pomarańczowych', text: `${fmtInt(hits)} z ${fmtInt(s.n)}`, tag: 'przyciecie' },
        { label: 'częstość', text: fmtPct(hits / s.n, 1), value: hits / s.n, strong: true },
      ];
    },
  };
}

const HINTS_NOTE = 'To zadanie tylko sprawdza silnik.';

const tasks: Task[] = [
  {
    kind: 'wybor',
    id: 'demo-wybor',
    title: 'Jedna odpowiedź',
    prompt: 'Które zdanie poprawnie opisuje [[częstość]]?',
    options: [
      { id: 'a', text: 'Liczba pasujących wyników podzielona przez liczbę wszystkich.', correct: true, why: 'Tak: to wzór słowny z kroku 1.' },
      { id: 'b', text: 'Liczba wszystkich wyników podzielona przez liczbę pasujących.', correct: false, why: 'Odwrócone dzielenie: wynik byłby większy od 1.' },
      { id: 'c', text: 'Liczba pasujących wyników.', correct: false, why: 'Sama liczba nie mówi, z ilu prób pochodzi.' },
    ],
    hints: ['Częstość to część całości.', 'Część całości jest zawsze między 0 a 1.', 'Poprawna jest pierwsza odpowiedź: pasujące / wszystkie.'],
    explanation: `Częstość = liczba pasujących / liczba wszystkich. ${HINTS_NOTE}`,
    samples: { correct: ['a'], wrong: ['b'] },
  },
  {
    kind: 'liczbowe',
    id: 'demo-liczbowe',
    title: 'Policz częstość',
    prompt: 'Na 60 wejść było 18 przycięć. Jaka to częstość? Wpisz jako ułamek, procent albo dzielenie.',
    answer: 0.3,
    tolerance: 0.005,
    answerText: '0,30 (czyli 30%)',
    // Znane pomyłki (NumericTask.mistakes): wpis trafiający w jedną z nich dostaje własny komunikat, bez wyniku.
    mistakes: [
      { value: 60 / 18, tolerance: 0.01, message: 'Wygląda na odwrócone dzielenie: wszystkie wejścia przez przycięcia. Częstość to część całości, więc w liczniku stoi to, co liczymy.' },
      { value: 42 / 60, message: 'To częstość wejść **bez** przycięcia. Pytanie jest o wejścia z przycięciem.' },
      { value: 18, tolerance: 0, message: 'To sama liczba przycięć. Częstość mówi, jaka to część wszystkich wejść.' },
    ],
    solution: ['częstość = liczba wejść z przycięciem / liczba wszystkich wejść', '= 18 / 60', '= 0,30'],
    hints: ['Użyj wzoru słownego z kroku 1.', 'Podziel 18 przez 60.', '18 / 60 = 0,30, czyli 30%.'],
    explanation: `Pole przyjmuje „0,3”, „30%” i „18/60”. ${HINTS_NOTE}`,
    samples: { correct: '18/60', wrong: '0,18' },
  },
  {
    kind: 'predykcja',
    id: 'demo-predykcja',
    title: 'Ile będzie pomarańczowych',
    prompt: `Szansa przycięcia to 30%. Jaki **odsetek** z ${fmtInt(N)} klocków okaże się pomarańczowy? Ustaw suwak, potem zobacz scenę.`,
    input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%' },
    demo: simpleBlocksDemo(N, false),
    hints: ['Przy dużej liczbie prób częstość jest blisko szansy.', 'Szukaj w okolicach 30%.', 'Zwykle wychodzi od 28% do 32%.'],
    explanation: 'Scena pokazuje się dopiero po odpowiedzi, żeby nie zdradzić wyniku. Po zmianie ziarna prawda jest liczona od nowa.',
    reveal(answer, state) {
      const s = state as BlocksState;
      const truth = (countOnes(s.flags) / s.n) * 100;
      const miss = Math.abs(Number(answer) - truth);
      return {
        truthText: `${fmtFixed(truth, 1)}%`,
        verdict: miss <= 3 ? 'trafione' : miss <= 8 ? 'blisko' : 'daleko',
        comment: `Różnica między przewidywaniem a wynikiem: ${fmtFixed(miss, 1)} punktu procentowego.`,
      };
    },
    samples: { correct: 30, wrong: 70 },
  },
  {
    kind: 'manipulacja',
    id: 'demo-manipulacja',
    title: 'Połowa na pół',
    prompt: 'Ustaw suwak tak, żeby **mniej więcej połowa** klocków była pomarańczowa (od 45% do 55%).',
    demo: simpleBlocksDemo(400, true),
    hints: ['Częstość idzie za szansą.', 'Ustaw szansę blisko 50%.', 'Szansa 50% daje częstość między 45% a 55%.'],
    explanation: `Warunek jest sprawdzany na żywo na stanie sceny. ${HINTS_NOTE}`,
    check(state) {
      const s = state as BlocksState;
      const f = countOnes(s.flags) / s.n;
      const ok = f >= 0.45 && f <= 0.55;
      return { ok, status: `Pomarańczowych jest **${fmtPct(f, 1)}** — ${ok ? 'mieści się w zakresie 45–55%' : 'poza zakresem 45–55%'}.` };
    },
    samples: { correct: { chance: 0.5 }, wrong: { chance: 0.3 } },
  },
  {
    kind: 'kolejnosc',
    id: 'demo-kolejnosc',
    title: 'Ułóż kroki',
    prompt: 'Ułóż kroki liczenia częstości w kolejności wykonania.',
    items: [
      { id: 'zbierz', text: 'Zbierz wszystkie wejścia.', why: 'Bez danych nie ma czego liczyć.' },
      { id: 'policz', text: 'Policz wejścia z przycięciem.', why: 'To licznik ułamka.' },
      { id: 'podziel', text: 'Podziel przez liczbę wszystkich wejść.', why: 'Dopiero dzielenie daje część całości.' },
      { id: 'zapisz', text: 'Zapisz wynik razem z liczbą wejść.', why: 'Częstość bez liczebności niewiele mówi.' },
    ],
    hints: ['Zacznij od danych.', 'Licznik przed dzieleniem.', 'Zbierz → policz → podziel → zapisz.'],
    explanation: `Kroki można przestawiać strzałkami i przeciąganiem. ${HINTS_NOTE}`,
    samples: { correct: ['zbierz', 'policz', 'podziel', 'zapisz'], wrong: ['policz', 'zbierz', 'podziel', 'zapisz'] },
  },
  {
    kind: 'znajdz-blad',
    id: 'demo-blad',
    title: 'Znajdź błąd',
    prompt: 'Wskaż fragment wniosku, w którym rozumowanie się psuje.',
    context: 'Wczoraj 2 z 4 sesji miały przycięcie. Wcześniej szansę oceniano na 30%.',
    segments: [
      { id: 's1', text: 'Wczoraj przycięcie miały 2 z 4 sesji,', isError: false, why: 'To sam opis danych.' },
      { id: 's2', text: 'czyli częstość wyniosła 50%,', isError: false, why: 'Rachunek się zgadza: 2 / 4 = 0,5.' },
      { id: 's3', text: 'więc szansa przycięcia wzrosła z 30% do 50%.', isError: true, why: 'Cztery sesje to za mało: przy szansie 30% taki wynik zdarza się często.' },
    ],
    correctReasoning: 'Częstość z czterech sesji skacze. Żeby mówić o zmianie szansy, trzeba dużo więcej sesji.',
    hints: ['Dane i rachunek są w porządku.', 'Problemem jest wniosek z małej próby.', 'Błędny jest ostatni fragment.'],
    explanation: `Fragmenty zaznacza się kliknięciem albo spacją. ${HINTS_NOTE}`,
    samples: { correct: ['s3'], wrong: ['s2'] },
  },
  {
    kind: 'dobierz-metode',
    id: 'demo-metoda',
    title: 'Dobierz aktora',
    prompt: 'Do każdej potrzeby dobierz rodzaj aktora sceny.',
    options: [
      { id: 'blocks', label: 'klocki' },
      { id: 'lines', label: 'linie' },
      { id: 'labels', label: 'podpisy' },
    ],
    scenarios: [
      { id: 'a', text: 'Dwa tysiące sesji, każda jako osobny obiekt.', correct: 'blocks', why: 'Klocki są rysowane jako instancje jednej siatki.' },
      { id: 'b', text: 'Częstość „do tej pory” w funkcji liczby wejść.', correct: 'lines', why: 'Przebieg w czasie to łamana.' },
      { id: 'c', text: 'Liczba nad słupkiem histogramu.', correct: 'labels', why: 'Tekst przypięty do punktu sceny.' },
    ],
    hints: ['Policz, ile obiektów trzeba narysować.', 'Przebieg to linia, napis to podpis.', 'Kolejno: klocki, linie, podpisy.'],
    explanation: `Każdy scenariusz ma własne wyjaśnienie. ${HINTS_NOTE}`,
    samples: { correct: { a: 'blocks', b: 'lines', c: 'labels' }, wrong: { a: 'lines', b: 'lines', c: 'labels' } },
  },
  {
    kind: 'studium',
    id: 'demo-studium',
    title: 'Studium w trzech etapach',
    prompt: 'Trzy krótkie etapy odblokowywane po kolei.',
    intro: 'Detektor przycięć sprawdza 2000 sesji dziennie. Szansa przycięcia w sesji to 30%.',
    hints: ['Każdy etap ma własne podpowiedzi.', 'Etapy idą od najprostszego.', 'Odpowiedzi: 600, „więcej”, pierwsza opcja.'],
    explanation: 'Studium zalicza się, gdy wszystkie etapy mają odpowiedź; jest „rozwiązane”, gdy wszystkie są poprawne.',
    stages: [
      {
        kind: 'predykcja',
        id: 'demo-studium-1',
        title: 'Ile przycięć dziennie',
        prompt: `Ilu sesji z przycięciem spodziewasz się dziennie, jeśli sesji jest ${fmtInt(N)}, a szansa to 30%? Wpisz liczbę.`,
        input: { type: 'number', min: 0, max: N, unit: 'sesji' },
        hints: ['Weź 30% z całości.', `30% z ${fmtInt(N)} to 0,3 × ${fmtInt(N)}.`, `0,3 × ${fmtInt(N)} = ${fmtInt(0.3 * N)}.`],
        explanation: 'Predykcja bez sceny: prawda jest liczona wprost.',
        reveal(answer) {
          const truth = 0.3 * N;
          const miss = Math.abs(Number(answer) - truth);
          return {
            truthText: `${fmtInt(truth)} sesji`,
            verdict: miss <= 20 ? 'trafione' : miss <= 100 ? 'blisko' : 'daleko',
            comment: `oczekiwana liczba = szansa × liczba sesji = 0,3 × ${fmtInt(N)} = ${fmtInt(truth)}.`,
          };
        },
        samples: { correct: 600, wrong: 60 },
      },
      {
        kind: 'predykcja',
        id: 'demo-studium-2',
        title: 'A przy większej szansie',
        prompt: 'Szansa rośnie z 30% do 40%. Co stanie się z oczekiwaną liczbą przycięć?',
        input: {
          type: 'choice',
          options: [
            { id: 'mniej', text: 'Będzie ich mniej.' },
            { id: 'tyle', text: 'Zostanie tyle samo.' },
            { id: 'wiecej', text: 'Będzie ich więcej.' },
          ],
        },
        hints: ['Oczekiwana liczba to szansa razy liczba sesji.', 'Liczba sesji się nie zmienia, szansa rośnie.', 'Większa szansa daje więcej przycięć.'],
        explanation: 'Predykcja z wyborem z listy.',
        reveal(answer) {
          return {
            truthText: `więcej: ${fmtInt(0.4 * N)} zamiast ${fmtInt(0.3 * N)}`,
            verdict: answer === 'wiecej' ? 'trafione' : 'daleko',
            comment: `0,4 × ${fmtInt(N)} = ${fmtInt(0.4 * N)}.`,
          };
        },
        samples: { correct: 'wiecej', wrong: 'mniej' },
      },
      {
        kind: 'wybor',
        id: 'demo-studium-3',
        title: 'Co zapisać w raporcie',
        prompt: 'Zaznacz **wszystko**, co warto podać obok częstości.',
        multiple: true,
        options: [
          { id: 'n', text: 'Liczbę sesji, z których ją policzono.', correct: true, why: 'Bez liczebności nie wiadomo, jak bardzo częstość może skakać.' },
          { id: 'okres', text: 'Okres, z którego pochodzą dane.', correct: true, why: 'Te same liczby z innego tygodnia mogą znaczyć co innego.' },
          { id: 'kolor', text: 'Kolor klocków w scenie.', correct: false, why: 'Kolor to tylko sposób rysowania.' },
        ],
        hints: ['Pomyśl, czego potrzebuje czytelnik raportu.', 'Dwie odpowiedzi dotyczą danych, jedna rysunku.', 'Poprawne: liczba sesji i okres.'],
        explanation: 'Wybór wielokrotny wewnątrz studium.',
        samples: { correct: ['n', 'okres'], wrong: ['n'] },
      },
    ],
  },
];

// ───────────────────────────── ściąga ─────────────────────────────

const sheet: Sheet = {
  words: [
    { name: 'częstość', formula: 'liczba pasujących / liczba wszystkich', note: 'Zawsze między 0 a 1; razy 100 daje procent.' },
    { name: 'średnia', formula: 'suma wszystkich wartości / liczba wartości' },
  ],
  symbols: [
    { tex: '\\hat{p} = \\frac{k}{n}', words: 'częstość = liczba pasujących (k) podzielona przez liczbę wszystkich (n)' },
    { tex: '\\bar{x} = \\frac{1}{n}\\sum_{i=1}^{n} x_i', words: 'średnia = dodaj wszystkie wartości i podziel przez ich liczbę' },
  ],
  english: [
    { pl: 'częstość', en: 'relative frequency' },
    { pl: 'średnia', en: 'mean' },
    { pl: 'ziarno', en: 'seed' },
  ],
  python: [
    {
      title: 'Częstość z listy wyników',
      code: 'import numpy as np\n\nrng = np.random.default_rng(seed=1)\nprzyciecia = rng.random(2000) < 0.30   # True = przycięcie\nczestosc = przyciecia.sum() / przyciecia.size\nprint(f"częstość = {przyciecia.sum()} / {przyciecia.size} = {czestosc:.2f}")',
      note: 'Bardzo długi wiersz sprawdza przewijanie w poziomie: `wynik = [funkcja(argument_pierwszy, argument_drugi, argument_trzeci) for argument_pierwszy in zakres]`.',
    },
  ],
  sql: [
    {
      title: 'Częstość przycięć na sesję (BigQuery)',
      code: 'SELECT\n  COUNTIF(mial_przyciecie) AS z_przycieciem,\n  COUNT(*) AS wszystkie,\n  SAFE_DIVIDE(COUNTIF(mial_przyciecie), COUNT(*)) AS czestosc\nFROM `projekt.stacja.sesje`\nWHERE strefa = "Tunel";',
    },
  ],
  csharp: [
    {
      title: 'Częstość w pętli z jawnym ziarnem',
      code: 'var rng = new System.Random(1);\nint przyciecia = 0;\nconst int wszystkie = 2000;\nfor (int i = 0; i < wszystkie; i++)\n{\n    if (rng.NextDouble() < 0.30) przyciecia++;\n}\ndouble czestosc = (double)przyciecia / wszystkie;\nConsole.WriteLine($"częstość = {przyciecia} / {wszystkie} = {czestosc:F2}");',
    },
  ],
  links: [
    { label: 'Lekcja zbudowana albo nie', lessonId: '2.1' },
    { label: 'Lekcja zaplanowana', lessonId: '5.20' },
    { label: 'Dokumentacja Three.js', url: 'https://threejs.org/docs/' },
  ],
};

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<GalleryState> = {
  id: '_demo',
  title: 'Galeria silnika',
  part: 0,
  level: 'dodatek',
  requires: [],
  question: (s) =>
    `Czy silnik poradzi sobie z ${fmtInt(s.flags.length)} klockami, z których ${fmtInt(countOnes(s.flags))} ma przycięcie? Ta lekcja nie uczy statystyki — sprawdza scenę, kroki, wzory i zadania.`,
  params: [{ id: 'chance', label: 'Szansa przycięcia', kind: 'slider', default: 0.3, min: 0.05, max: 0.95, step: 0.05, format: (v) => fmtPct(v) }],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
