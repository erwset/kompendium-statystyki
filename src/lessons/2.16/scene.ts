/**
 * Lekcja 2.16 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena przestrzenna: plan Stacji z przodu i z góry. Sześć stref to płyty podłogi w prawdziwym układzie
 * (ZONES), drzwi to pary strzałek (tam i z powrotem) z podpisem szansy przejścia; im większa szansa, tym
 * grubsza strzałka. Awatary to niebieskie klocki w stosach na środku płyt: wysokość stosu = liczba
 * awatarów. Klocków jest zawsze BLOCKS (przy 200 awatarach klocek = 1 awatar, przy 1 000 — 5 awatarów).
 * Po zmianie przejścia: zmieniona strzałka i przyrost stosu są pomarańczowe, ubytek — szara kreska na
 * dawnej wysokości. Tabela (przejść albo rozkładów) stoi w pasie u dołu sceny; kamera zostawia na nią miejsce.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { ZONES, ZONE_IDS, ZONE_NEIGHBORS, doorBetween, type ZoneId } from '../../world';
import { BLOCKS, NAMES, N_ZONES } from './model';

// ───────────────────────────── kamery ─────────────────────────────

/** Widok domyślny: z przodu i z góry (ok. 50°), cała Stacja w górnej części kadru — u dołu miejsce na tabelę. */
export const CAM: CameraSpec = { mode: 'persp', position: [0, 23.5, 22.5], target: [0, 0, 5.6], fov: 38, viewWidth: 25.5 };
/** Jak CAM, ale bez miejsca na tabelę u dołu (zadania). */
export const CAM_FULL: CameraSpec = { mode: 'persp', position: [0, 22, 19], target: [0, 0, 1.2], fov: 38, viewWidth: 23 };
/** Z góry: sam graf przejść. */
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0, 40, 0.3], target: [0, 0, 0.3], fov: 30, viewWidth: 22, orbit: false };

// ───────────────────────────── geometria ─────────────────────────────

/** Środek płyty strefy k na podłodze. */
export const centerOf = (k: number): Vec3 => {
  const d = STACK_SHIFT[ZONE_IDS[k]] ?? [0, 0];
  return [ZONES[k].center[0] + d[0], 0, ZONES[k].center[2] + d[1]];
};
/** Przesunięcia stosów względem środka płyty: w Tunelu bliżej Holu, w Warsztacie dalej od drzwi do Areny — żeby podpisy nad stosami nie wchodziły na podpisy drzwi. */
const STACK_SHIFT: Partial<Record<ZoneId, [number, number]>> = { tunel: [0, 0.4], warsztat: [-0.5, -0.6] };
const INSET = 0.12;

export function platesActor(dim: (k: number) => boolean = () => false): ActorSpec {
  const items: BlockItem[] = ZONES.map((z, k) => ({
    key: z.id,
    pos: [z.center[0], 0.02, z.center[2]],
    size: [z.size[0] - 2 * INSET, 0.04, z.size[2] - 2 * INSET],
    color: 'neutral',
    opacity: dim(k) ? 0.12 : 0.28,
    tags: ['strefy', `strefa-${z.id}`],
    info: `${z.name}: ${fmtInt(z.size[0])} × ${fmtInt(z.size[2])} m`,
  }));
  return { kind: 'blocks', id: 'plyty', shape: 'box', items };
}

/** Położenie podpisu z nazwą strefy (w wolnym miejscu płyty albo obok wąskiego Tunelu). */
const NAME_POS: Record<ZoneId, { pos: Vec3; anchor: 'left' | 'right' | 'center' }> = {
  hol: { pos: [0, 0.05, 8.3], anchor: 'center' },
  galeria: { pos: [-9.7, 0.05, 8.3], anchor: 'left' },
  warsztat: { pos: [-9.7, 0.05, -2.2], anchor: 'left' },
  taras: { pos: [9.7, 0.05, 8.3], anchor: 'right' },
  tunel: { pos: [1.3, 0.05, -0.2], anchor: 'left' },
  arena: { pos: [9.7, 0.05, -9.3], anchor: 'right' },
};

export function nameLabels(): LabelItem[] {
  return ZONE_IDS.map((id, k) => ({ key: `nazwa-${id}`, pos: NAME_POS[id].pos, text: NAMES[k], style: 'title', anchor: NAME_POS[id].anchor, keepLit: true, tags: [`strefa-${id}`] }));
}

// ───────────────────────────── strzałki przejść ─────────────────────────────

/** Strzałka skąd → dokąd: punkty i miejsce podpisu. */
interface ArrowGeom {
  shaft: [Vec3, Vec3];
  wings: [Vec3, Vec3];
  labelAt: Vec3;
}

const ARROW = { half: 1.05, side: 0.42, head: 0.36, wing: 0.22, label: 1.25, y: 0.08 };

function arrowGeom(from: number, to: number): ArrowGeom {
  const a = ZONE_IDS[from];
  const b = ZONE_IDS[to];
  const door = doorBetween(a, b)!;
  const ax = door.axis; // 0: ściana w poprzek osi x
  const n: Vec3 = [0, 0, 0];
  n[ax] = Math.sign(ZONES[to].center[ax] - door.plane);
  const s: Vec3 = ax === 0 ? [0, 0, 1] : [1, 0, 0];
  // strzałka „w stronę dalszej strefy" (wcześniejsza w ZONE_IDS → późniejsza) po jednej stronie, powrót po drugiej
  const sign = from < to ? -1 : 1;
  const c: Vec3 = [door.center[0], ARROW.y, door.center[2]];
  const at = (along: number, side: number): Vec3 => [c[0] + n[0] * along + s[0] * side, ARROW.y, c[2] + n[2] * along + s[2] * side];
  const off = sign * ARROW.side;
  const head = at(ARROW.half, off);
  return {
    shaft: [at(-ARROW.half, off), head],
    wings: [at(ARROW.half - ARROW.head, off + ARROW.wing), at(ARROW.half - ARROW.head, off - ARROW.wing)],
    labelAt: at(0, sign * ARROW.label),
  };
}

/** Wszystkie pary skąd → dokąd przez drzwi (12). */
export const EDGES: ReadonlyArray<[number, number]> = ZONE_IDS.flatMap((a, i) => ZONE_NEIGHBORS[a].map((b) => [i, ZONE_IDS.indexOf(b)] as [number, number]));

export interface ArrowStyle {
  color: Color;
  opacity?: number;
  /** Podpis albo null (bez podpisu). */
  text: string | null;
  textColor?: Color;
  tags?: string[];
}

/** Grubość strzałki w pikselach: większa szansa — grubsza. */
export const arrowWidth = (p: number): number => 1 + 7 * p;

export function arrowParts(P: number[][], style: (from: number, to: number) => ArrowStyle): { series: LineSeries[]; labels: LabelItem[] } {
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  for (const [i, j] of EDGES) {
    const g = arrowGeom(i, j);
    const st = style(i, j);
    const p = P[i][j];
    const tags = st.tags ?? [`przejscie-${ZONE_IDS[i]}-${ZONE_IDS[j]}`];
    const op = (st.opacity ?? 1) * (p > 0 ? 1 : 0.25);
    series.push({ key: `${ZONE_IDS[i]}-${ZONE_IDS[j]}`, points: [g.shaft[0], g.shaft[1], g.wings[0], g.shaft[1], g.wings[1]], color: st.color, width: arrowWidth(p), opacity: op, tags });
    if (st.text !== null) {
      labels.push({ key: `p-${ZONE_IDS[i]}-${ZONE_IDS[j]}`, pos: g.labelAt, text: st.text, style: 'value', color: st.textColor ?? 'ink', tags });
    }
  }
  return { series, labels };
}

/** Szansa przejścia w podpisie strzałki i w tabeli: zawsze dwa miejsca („0,40", „1,00"). */
export const pText = (p: number): string => fmtFixed(p, 2);

// ───────────────────────────── stosy awatarów ─────────────────────────────

export const STACK = { cols: 5, pitch: 0.37, size: 0.3, layer: 0.24, h: 0.2, base: 0.06 };
const PER_LAYER = STACK.cols * STACK.cols;

/** Środek klocka numer k w stosie stojącym w punkcie c. */
export function stackPos(c: Vec3, k: number): Vec3 {
  const layer = Math.floor(k / PER_LAYER);
  const r = k % PER_LAYER;
  return [c[0] + ((r % STACK.cols) - (STACK.cols - 1) / 2) * STACK.pitch, STACK.base + layer * STACK.layer + STACK.h / 2, c[2] + (Math.floor(r / STACK.cols) - (STACK.cols - 1) / 2) * STACK.pitch];
}

/** Wysokość wierzchu stosu z `count` klocków. */
export const stackTop = (count: number): number => STACK.base + Math.ceil(count / PER_LAYER) * STACK.layer;

/** Przesunięcie stosu z symulacji (obok stosu dokładnego). */
export const SIM_DX = 1.95;

/**
 * Klocki stosów. `counts` — klocki w strefach; `base` (opcjonalnie) — stan przed zmianą: klocki ponad dawną
 * liczbą są pomarańczowe. Klucze `strefa-k` są stałe, więc silnik płynnie dobudowuje i rozbiera stosy.
 */
export function stackItems(counts: readonly number[], perBlock: number, base?: readonly number[], what = 'awatar'): BlockItem[] {
  const out: BlockItem[] = [];
  for (let z = 0; z < N_ZONES; z++) {
    const c = centerOf(z);
    const id = ZONE_IDS[z];
    for (let k = 0; k < counts[z]; k++) {
      const extra = base !== undefined && k >= base[z];
      out.push({
        key: `${id}-${k}`,
        pos: stackPos(c, k),
        size: [STACK.size, STACK.h, STACK.size],
        color: extra ? 'orange' : 'blue',
        tags: ['awatary', `stos-${id}`, ...(extra ? ['przyrost'] : [])],
        info: `${NAMES[z]}: klocek ${fmtInt(k + 1)} z ${fmtInt(counts[z])}${perBlock === 1 ? '' : ` (1 klocek = ${fmtInt(perBlock)} ${what}ów)`}`,
      });
    }
  }
  return out;
}

/** Stosy z symulacji (półprzezroczyste, obok stosów dokładnych). */
export function simItems(counts: readonly number[]): BlockItem[] {
  const out: BlockItem[] = [];
  for (let z = 0; z < N_ZONES; z++) {
    const c = centerOf(z);
    const at: Vec3 = [c[0] + SIM_DX, 0, c[2]];
    for (let k = 0; k < counts[z]; k++) {
      out.push({ key: `sim-${ZONE_IDS[z]}-${k}`, pos: stackPos(at, k), size: [STACK.size, STACK.h, STACK.size], color: 'neutral', opacity: 0.7, tags: ['symulacja'] });
    }
  }
  return out;
}

/** Szare kreski na dawnej wysokości stosów, które zmalały. */
export function lossSeries(counts: readonly number[], base: readonly number[]): LineSeries[] {
  const out: LineSeries[] = [];
  for (let z = 0; z < N_ZONES; z++) {
    if (counts[z] >= base[z]) continue;
    const c = centerOf(z);
    const y = stackTop(base[z]);
    const w = (STACK.cols * STACK.pitch) / 2 + 0.15;
    out.push({ key: `ubytek-${ZONE_IDS[z]}`, points: [[c[0] - w, y, c[2] + w], [c[0] + w, y, c[2] + w], [c[0] + w, y, c[2] - w]], color: 'muted', width: 3, tags: ['ubytek', `stos-${ZONE_IDS[z]}`] });
  }
  return out;
}

/** Podpisy nad stosami. */
export function valueLabels(counts: readonly number[], texts: readonly string[], color: Color = 'ink', base?: readonly number[]): LabelItem[] {
  return texts.map((text, z) => {
    const c = centerOf(z);
    const top = stackTop(Math.max(counts[z], base?.[z] ?? 0));
    return { key: `wartosc-${ZONE_IDS[z]}`, pos: [c[0], top + 0.12, c[2]], text, style: 'value', color, anchor: 'bottom', tags: [`stos-${ZONE_IDS[z]}`] };
  });
}

// ───────────────────────────── jeden awatar ─────────────────────────────

/** Liczba punktów śladu (stała między obrazami): start + po dwa punkty na przejście. */
export const tracePointCount = (steps: number): number => 1 + 2 * steps;

const jitter = (v: number): [number, number] => [((v % 3) - 1) * 0.45, ((Math.floor(v / 3) % 3) - 1) * 0.45];

/** Punkty śladu awatara: środek strefy → drzwi → środek następnej strefy… (lekko rozsunięte przy powrotach). */
export function tracePoints(walk: readonly number[]): Vec3[] {
  const y = 0.18;
  const pts: Vec3[] = [];
  const center = (z: number, v: number): Vec3 => {
    const c = centerOf(z);
    const [dx, dz] = jitter(v);
    return [c[0] + dx, y, c[2] + dz];
  };
  pts.push(center(walk[0], 0));
  for (let s = 1; s < walk.length; s++) {
    const d = doorBetween(ZONE_IDS[walk[s - 1]], ZONE_IDS[walk[s]])!;
    const side = d.axis === 0 ? 2 : 0;
    const p: Vec3 = [d.center[0], y, d.center[2]];
    p[side] += ((s % 3) - 1) * 0.3;
    pts.push(p, center(walk[s], s));
  }
  return pts;
}

/** Ślad do punktu `upTo` (liczba rzeczywista, 0…ostatni); reszta punktów stoi w miejscu awatara. */
export function traceUpTo(pts: readonly Vec3[], upTo: number): { points: Vec3[]; head: Vec3 } {
  const last = pts.length - 1;
  const u = Math.min(Math.max(upTo, 0), last);
  const i = Math.floor(u);
  const f = u - i;
  const a = pts[i];
  const b = pts[Math.min(i + 1, last)];
  const head: Vec3 = [a[0] + (b[0] - a[0]) * f, a[1], a[2] + (b[2] - a[2]) * f];
  const points = pts.map((p, k) => (k <= i ? p : head));
  return { points, head };
}

// ───────────────────────────── tabele ─────────────────────────────

/** Tabela przejść 6 × 6 (wiersz = skąd, kolumna = dokąd); `row` — wiersz wyróżniony. */
export function transitionTable(P: number[][], title: string, row?: number): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title,
    placement: 'bottom',
    columns: [...NAMES],
    rows: P.map((r, i) => ({
      header: `z: ${NAMES[i]}`,
      cells: r.map((p, j) => ({ text: p > 0 ? pText(p) : '—', strong: i === row, ...(p > 0 ? { tag: `przejscie-${ZONE_IDS[i]}-${ZONE_IDS[j]}` } : {}) })),
    })),
  };
}

/** Tabela wierszy po sześć liczb (kolumny = strefy). */
export function zoneTable(title: string, rows: Array<{ header: string; values: string[]; strong?: boolean }>): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title,
    placement: 'bottom',
    columns: [...NAMES],
    rows: rows.map((r) => ({ header: r.header, cells: r.values.map((text, z) => ({ text, tag: `stos-${ZONE_IDS[z]}`, ...(r.strong ? { strong: true } : {}) })) })),
  };
}

/** Udział jako ułamek z trzema miejscami („0,350"). */
export const share3 = (x: number): string => fmtFixed(x, 3);
/** Awatary z jednym miejscem po przecinku („79,4"). */
export const av1 = (x: number): string => fmtFixed(x, 1);
/** Udział w procentach z jednym miejscem („23,0%"). */
export const pct1 = (x: number): string => fmtPct(x, 1);

// ───────────────────────────── cała scena planu ─────────────────────────────

export interface PlanOptions {
  P: number[][];
  arrow: (from: number, to: number) => ArrowStyle;
  /** Klocki w strefach (puste stosy: same zera). */
  counts: readonly number[];
  perBlock: number;
  base?: readonly number[];
  values?: readonly string[];
  valueColor?: Color;
  sim?: readonly number[];
  avatar?: { trace: Vec3[]; head: Vec3; opacity?: number };
  overlay?: OverlaySpec;
  caption: string;
  camera?: CameraSpec;
  extraLabels?: LabelItem[];
  emphasize?: string[];
  /** Gotowe klocki stosów i podpisy nad nimi (klatki animacji) zamiast liczonych z `counts`. */
  items?: BlockItem[];
  valueItems?: LabelItem[];
}

/** Zwykły styl strzałek: niebieskie, podpis = szansa. */
export const plainArrow =
  (P: number[][]) =>
  (i: number, j: number): ArrowStyle => ({ color: 'blue', text: pText(P[i][j]) });

/** Scena planu Stacji — stałe id aktorów we wszystkich krokach. */
export function planScene(o: PlanOptions): SceneSpec {
  const arrows = arrowParts(o.P, o.arrow);
  const blocks = o.items ?? stackItems(o.counts, o.perBlock, o.base);
  const labels: LabelItem[] = [...nameLabels(), ...arrows.labels];
  if (o.valueItems) labels.push(...o.valueItems);
  else if (o.values) labels.push(...valueLabels(o.counts, o.values, o.valueColor, o.base));
  if (o.extraLabels) labels.push(...o.extraLabels);
  const av = o.avatar;
  const actors: ActorSpec[] = [
    platesActor(),
    { kind: 'lines', id: 'drzwi', series: arrows.series },
    { kind: 'blocks', id: 'awatary', shape: 'box', items: blocks },
    { kind: 'blocks', id: 'symulacja', shape: 'box', items: o.sim ? simItems(o.sim) : [] },
    { kind: 'lines', id: 'ubytki', series: o.base ? lossSeries(o.counts, o.base) : [] },
    {
      kind: 'lines',
      id: 'slad',
      series: av ? [{ key: 'slad', points: av.trace, color: 'accent', width: 3, opacity: av.opacity ?? 1, tags: ['slad'] }] : [],
    },
    {
      kind: 'blocks',
      id: 'awatar',
      shape: 'sphere',
      items: av ? [{ key: 'awatar', pos: [av.head[0], 0.45, av.head[2]], size: 0.7, color: 'blue', opacity: av.opacity ?? 1, tags: ['slad'], info: 'jeden awatar' }] : [],
    },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return {
    camera: o.camera ?? CAM,
    actors,
    ...(o.overlay ? { overlays: [o.overlay] } : {}),
    caption: o.caption,
    ...(o.emphasize ? { emphasize: o.emphasize } : {}),
  };
}

/** Pusta lista klocków (stosy zniknęły). */
export const NO_BLOCKS: readonly number[] = new Array<number>(N_ZONES).fill(0);
/** Klocek = tylu awatarów przy danej liczbie awatarów. */
export const perBlockOf = (avatars: number): number => avatars / BLOCKS;
