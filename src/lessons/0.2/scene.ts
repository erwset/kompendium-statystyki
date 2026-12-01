/**
 * Lekcja 0.2 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec. Scena płaska, trzy pasy:
 *   góra  — kartoteka: dziesięć kart kolumn w dwóch rzędach (nazwa, przykładowe wartości, po kroku — rodzaj),
 *   środek — „pracownia" kroku (osie z klockami-sesjami, tarcze kierunków, rzut Stacji),
 *   dół   — szafka z ośmioma szufladami = karta dozwolonych działań (wiersz rozpatrzonego rodzaju się zapala).
 * Szerokości kart i podział karty działań liczone w pikselach obszaru Kroków (684 × 631) — podpisy są w px.
 */
import { fmtCount, fmtNum, plural } from '../../engine/format';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { ZONES, zoneBounds } from '../../world';
import { COLUMNS, KINDS, KIND_NAME, OPS, RULES, type ColId, type KindId } from './model';

// ───────────────────────────── kamera i pasy ─────────────────────────────

/** Kamera kroków i piaskownicy: x ∈ [−12; 12], y ∈ [−11,1; 11,1]. */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 22.2, viewWidth: 24 };
/** Piksele na jednostkę sceny w obszarze Kroków (631 px / 22,2). */
export const PPU = 631 / 22.2;
/** Lewa krawędź treści (podpisy wyrównane do lewej). */
export const LEFT = -11.75;

/** Szerokość podpisu w jednostkach sceny (te same średnie szerokości znaku co tests/engine/sceneChecks). */
const CHAR: Record<string, number> = { normal: 7, value: 8.8, title: 8, muted: 6.6 };
export const textWidth = (text: string, style: keyof typeof CHAR = 'normal'): number => (text.length * CHAR[style] + 10) / PPU;

// ───────────────────────────── odmiana i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const przyciec = (x: number, digits = 1): string => `${fmtNum(x, digits)} ${plural(Number(fmtNum(x, digits).replace(',', '.')), 'przycięcie', 'przycięcia', 'przycięć', 'przycięcia')}`;
/**
 * Kąt w stopniach. Kierunek tuż pod 360° (np. 359,8° przy zera miejscach) zaokrągla się do „360°”, a takiego
 * kąta na kole nie ma — zawijamy go do „0°”. Różnice kątów (także ujemne) zostają bez zmian.
 */
export const deg = (x: number, digits = 1): string => {
  const t = fmtNum(x, digits);
  return `${t === fmtNum(360, digits) ? '0' : t}°`;
};
/** Wartość w dziesiątych częściach jako liczba z jednym miejscem („18,3"). */
export const tenths = (t: number): string => fmtNum(t / 10, 1);
export const fmtPosT = (p: Vec3): string => `(${tenths(p[0])}; ${tenths(p[1])}; ${tenths(p[2])})`;

// ───────────────────────────── kartoteka (góra) ─────────────────────────────

export interface CardText {
  col: ColId;
  values: string;
}

const CARD_ROWS = [
  { cols: [0, 1, 2, 3, 4], y: 9.75 },
  { cols: [5, 6, 7, 8, 9], y: 7.35 },
];
const CARD_LINE = 0.66;
const CARD_H = 2.15;
const CARD_GAP = 0.2;

/**
 * Karty kolumn. `filed` — rodzaje już rozpatrzone (karta dostaje trzecią linię „→ rodzaj"),
 * `active` — kolumny bieżącego kroku (karta wyróżniona kolorem `accent`).
 */
export function cardActors(cards: CardText[], filed: readonly KindId[], active: readonly ColId[], opacity = 1): ActorSpec[] {
  const planes: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  for (const row of CARD_ROWS) {
    const items = row.cols.map((k) => {
      const c = cards[k];
      const kind = COLUMNS[k].kind;
      const w = Math.max(textWidth(c.col), textWidth(c.values, 'muted'), textWidth(`→ ${KIND_NAME[kind]}`, 'muted')) + 0.25;
      return { c, kind, w };
    });
    const totalW = items.reduce((a, b) => a + b.w, 0) + CARD_GAP * (items.length - 1);
    let x = -totalW / 2;
    for (const { c, kind, w } of items) {
      const cx = x + w / 2;
      x += w + CARD_GAP;
      const on = active.includes(c.col);
      const done = filed.includes(kind);
      const tags = [`kol-${c.col}`, `rodzaj-${kind}`];
      planes.push({
        kind: 'plane',
        id: `karta-${c.col}`,
        center: [cx, row.y, -0.2],
        size: [w, CARD_H],
        normal: 'z',
        color: on ? 'accent' : done ? 'blueSoft' : 'floor',
        opacity: (on ? 0.22 : done ? 0.3 : 0.6) * opacity,
        outline: true,
        tags,
      });
      labels.push({ key: `n-${c.col}`, pos: [cx, row.y + CARD_LINE, 0], text: c.col, style: 'normal', tags, opacity });
      labels.push({ key: `v-${c.col}`, pos: [cx, row.y, 0], text: c.values, style: 'muted', tags, opacity });
      if (done) labels.push({ key: `r-${c.col}`, pos: [cx, row.y - CARD_LINE, 0], text: `→ ${KIND_NAME[kind]}`, style: 'muted', color: 'blue', tags, opacity });
    }
  }
  return [...planes, { kind: 'labels', id: 'karty-podpisy', items: labels }];
}

// ───────────────────────────── karta dozwolonych działań (dół) ─────────────────────────────

/** Środki sześciu kolumn karty (x) i położenia wierszy (y). */
export const OP_X: readonly number[] = OPS.map((_, k) => (185 + 90 * k - 342) / PPU);
export const DRAWER_HEAD_Y = -3.05;
export const drawerY = (k: number): number => -3.85 - 0.8 * k;

/** Szafka: osiem szuflad-wierszy. Rozpatrzone mają oceny; `active` — wiersze bieżącego kroku. */
export function drawerActors(filed: readonly KindId[], active: readonly KindId[]): ActorSpec[] {
  const labels: LabelItem[] = [{ key: 'naglowek', pos: [LEFT, DRAWER_HEAD_Y, 0], text: 'rodzaj', style: 'muted', anchor: 'left', keepLit: true }];
  OPS.forEach((op, k) => labels.push({ key: `op-${k}`, pos: [OP_X[k], DRAWER_HEAD_Y, 0], text: op, style: 'muted', keepLit: true }));
  const planes: ActorSpec[] = [];
  KINDS.forEach((kind, r) => {
    const y = drawerY(r);
    const done = filed.includes(kind);
    const on = active.includes(kind);
    const tags = [`rodzaj-${kind}`];
    planes.push({
      kind: 'plane',
      id: `szuflada-${kind}`,
      center: [0, y, -0.3],
      size: [23.6, 0.68],
      normal: 'z',
      color: on ? 'accent' : done ? 'blueSoft' : 'muted',
      opacity: on ? 0.2 : done ? 0.28 : 0.12,
      outline: true,
      tags,
    });
    labels.push({ key: `k-${kind}`, pos: [LEFT, y, 0], text: KIND_NAME[kind], style: done ? 'title' : 'muted', anchor: 'left', tags });
    if (done) RULES[kind].forEach((rule, k) => labels.push({ key: `c-${kind}-${k}`, pos: [OP_X[k], y, 0], text: rule.short, style: rule.mark === 'nie' ? 'muted' : 'normal', tags }));
  });
  return [...planes, { kind: 'labels', id: 'szafka-podpisy', items: labels }];
}

// ───────────────────────────── oś z klockami ─────────────────────────────

export interface StripItem {
  key: string;
  value: number;
  color: Color;
  tags?: string[];
  info?: string;
}

export interface Strip {
  id: string;
  y: number;
  x0: number;
  x1: number;
  domain: [number, number];
  ticks: AxisTick[];
  items: StripItem[];
  /** Rozmiar klocka i najwyższa wysokość stosu (jednostki sceny). */
  block?: number;
  maxH?: number;
}

/** Położenie wartości na osi paska. */
export const stripX = (s: Strip, v: number): number => s.x0 + ((v - s.domain[0]) / (s.domain[1] - s.domain[0])) * (s.x1 - s.x0);

/**
 * Klocki paska ułożone w stosy (wykres kropkowy): wartości bliższe niż szerokość klocka trafiają
 * do jednego stosu. Zwraca też środek każdego klocka (do strzałek między paskami).
 */
export function stripBlocks(s: Strip): { blocks: BlockItem[]; at: Map<string, Vec3> } {
  const b = s.block ?? 0.3;
  const order = s.items.map((it, i) => ({ it, x: stripX(s, it.value), i })).sort((p, q) => p.x - q.x || p.i - q.i);
  const stacks: Array<{ x: number; n: number }> = [];
  const level: number[] = [];
  for (const o of order) {
    const last = stacks[stacks.length - 1];
    if (last && o.x - last.x < b * 0.9) {
      level.push(last.n);
      last.n += 1;
    } else {
      stacks.push({ x: o.x, n: 1 });
      level.push(0);
    }
  }
  const tallest = Math.max(1, ...stacks.map((q) => q.n));
  const pitch = Math.min(b * 1.08, (s.maxH ?? 1.6) / tallest);
  const size = Math.min(b, pitch * 0.92);
  const at = new Map<string, Vec3>();
  const blocks = order.map((o, k) => {
    const pos: Vec3 = [o.x, s.y + pitch * level[k] + size / 2 + 0.06, 0.1];
    at.set(o.it.key, pos);
    return { key: o.it.key, pos, size: [size, size, 0.1] as Vec3, color: o.it.color, tags: o.it.tags, info: o.it.info };
  });
  return { blocks, at };
}

/** Strzałki (cienkie linie) między odpowiadającymi sobie klockami dwóch pasków: z dołu górnego do góry dolnego. */
export function arrowsBetween(key: string, from: Map<string, Vec3>, to: Map<string, Vec3>, pairs: Array<[string, string]>, yFrom: number, yTo: number): LineSeries[] {
  return pairs
    .filter(([a, b]) => from.has(a) && to.has(b))
    .map(([a, b]) => ({
      key: `${key}-${a}`,
      points: [
        [from.get(a)![0], yFrom - 0.05, 0],
        [to.get(b)![0], yTo + 0.08, 0],
      ] as Vec3[],
      color: 'grid' as Color,
      width: 1.2,
    }));
}

/** Pionowa kreska wyniku działania (np. średniej) nad osią paska. */
export function meanLine(key: string, x: number, y: number, h: number, color: Color = 'accent', tags: string[] = []): LineSeries {
  return {
    key,
    points: [
      [x, y - 0.1, 0.2],
      [x, y + h, 0.2],
    ],
    color,
    width: 3,
    tags,
  };
}

/** Podpis wyrównany do lewej (domyślnie drugiego planu). */
export const lab = (key: string, x: number, y: number, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos: [x, y, 0.3], text, style: 'muted', anchor: 'left', ...extra });

/** Pasek z tytułem i podpisem wyniku z lewej strony oraz kreską wyniku nad osią. */
export function stripPiece(id: string, strip: Strip, title: string, sub: string, mean: number | null, opacity = 1, meanTags: string[] = [], left = LEFT): ActorSpec[] {
  const { blocks } = stripBlocks(strip);
  const items: BlockItem[] = blocks.map((b) => ({ ...b, opacity }));
  const out: ActorSpec[] = [
    { kind: 'axis', id: `${id}-os`, from: [strip.x0, strip.y, 0], to: [strip.x1, strip.y, 0], ticks: strip.ticks, opacity },
    { kind: 'blocks', id: `${id}-klocki`, shape: 'box', items },
    {
      kind: 'labels',
      id: `${id}-podpisy`,
      items: [lab(`${id}-t`, left, strip.y + 0.33, title, { style: 'normal', opacity }), lab(`${id}-w`, left, strip.y - 0.33, sub, { color: 'accent', opacity, tags: meanTags })],
    },
  ];
  if (mean !== null && Number.isFinite(mean)) out.push({ kind: 'lines', id: `${id}-linie`, series: [{ ...meanLine(`${id}-srednia`, stripX(strip, mean), strip.y, strip.maxH ?? 1.5, 'accent', meanTags), opacity }] });
  return out;
}

/** Zakres osi zaokrąglony do wielokrotności kroku (zawsze niezerowej szerokości). */
export const niceDomain = (lo: number, hi: number, step: number): [number, number] => {
  const a = Math.floor(lo / step) * step;
  const b = Math.ceil(hi / step) * step;
  return [a, b > a ? b : a + step];
};

// ───────────────────────────── tarcza kierunków ─────────────────────────────

/** Punkt na tarczy: kąt jak na kompasie (0 = góra, zgodnie z ruchem wskazówek zegara). */
export const onDial = (c: [number, number], r: number, degrees: number): Vec3 => [
  c[0] + r * Math.sin((degrees * Math.PI) / 180),
  c[1] + r * Math.cos((degrees * Math.PI) / 180),
  0,
];

export function dialCircle(key: string, c: [number, number], r: number): LineSeries {
  const pts: Vec3[] = [];
  for (let k = 0; k <= 72; k++) pts.push(onDial(c, r, k * 5));
  return { key, points: pts, color: 'grid', width: 1.5 };
}

export function arrow(key: string, c: [number, number], r: number, degrees: number, color: Color, width = 2, tags: string[] = [], dashed = false): LineSeries {
  const tip = onDial(c, r, degrees);
  const head = (side: number): Vec3 => onDial([tip[0], tip[1]], r * 0.16, degrees + 180 + side * 28);
  return { key, points: [[c[0], c[1], 0.1], tip, head(1), tip, head(-1)], color, width, tags, dashed };
}

// ───────────────────────────── rzut Stacji z góry ─────────────────────────────

export interface MapFrame {
  cx: number;
  cy: number;
  /** Jednostki sceny na metr. */
  s: number;
}

/** Punkt świata (x, z) na rzucie z góry (północ = −z = góra ekranu). */
export const onMap = (m: MapFrame, x: number, z: number, depth = 0.1): Vec3 => [m.cx + x * m.s, m.cy - z * m.s, depth];

export function mapActors(id: string, m: MapFrame, opacity = 1): ActorSpec[] {
  const planes: ActorSpec[] = ZONES.map((z) => {
    const { min, max } = zoneBounds(z);
    const c = onMap(m, (min[0] + max[0]) / 2, (min[2] + max[2]) / 2, -0.2);
    return {
      kind: 'plane' as const,
      id: `${id}-${z.id}`,
      center: c,
      size: [(max[0] - min[0]) * m.s, (max[2] - min[2]) * m.s] as [number, number],
      normal: 'z' as const,
      color: 'floor' as Color,
      opacity: 0.7 * opacity,
      outline: true,
    };
  });
  const labels: LabelItem[] = ZONES.map((z) => {
    // podpis Tunelu w jego górnej części — środek wypada przy podpisie Holu
    const p = onMap(m, z.center[0], z.id === 'tunel' ? z.center[2] - 1.6 : z.center[2]);
    return { key: `${id}-n-${z.id}`, pos: [p[0], p[1], 0.3], text: z.name, style: 'muted', opacity };
  });
  return [...planes, { kind: 'labels', id: `${id}-podpisy`, items: labels }];
}
