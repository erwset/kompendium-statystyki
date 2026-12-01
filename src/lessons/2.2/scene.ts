/**
 * Lekcja 2.2 — budowa obrazu. Czyste funkcje: punkty i liczby → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna): siatka klocków, wiersz = punkt startowy awatara A, kolumna = punkt
 * awatara B. Układ liczony w pikselach obszaru sceny (podpisy mają stały rozmiar na ekranie): marginesy na podpisy
 * wierszy z lewej, na tytuł i podpisy kolumn u góry, na podpis wyniku u dołu i — gdy trzeba — na pasek losowania
 * z prawej. Podpisy kolumn, które by na siebie nachodziły, stoją piętrowo (co drugi wyżej).
 * Widok „po strefach”: klocki jednej pary stref stykają się w prostokąt, a między strefami jest szczelina.
 */
import { fmtCount, fmtInt } from '../../engine/format';
import type { PixelArea } from '../../engine/pixels';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { inEvent, zoneName, type EventId, type Point } from './model';

/** Piksele na jednostkę sceny przy obszarze nominalnym. */
export const PX = 50;

/** Kamera płaska dopasowana do obszaru (jednostka = PX pikseli). */
export function camFor(area: PixelArea): CameraSpec {
  return { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: area.H / PX, viewWidth: area.W / PX };
}

export type Mode = 'punkty' | 'strefy';

/** Szczelina między strefami w widoku „po strefach” (w podziałkach). */
const ZONE_GAP = 0.35;
/** Marginesy w pikselach. */
const M = { left: 86, right: 16, bar: 60, title: 38, level: 22, bottom: 44 };
/** Szacowana szerokość podpisu kolumny (styl 'muted', jak w tests/engine/sceneChecks.ts). */
const headerWidth = (text: string): number => text.length * 6.6 + 10;

export interface GridGeo {
  area: PixelArea;
  cam: CameraSpec;
  n: number;
  /** Podziałka (jednostki sceny). */
  pitch: number;
  /** Ile pięter podpisów kolumn. */
  levels: number;
  /** Jednostki sceny na piksel. */
  u: number;
  /** Środek komórki (a = wiersz, b = kolumna). */
  cell(a: number, b: number, mode: Mode): [number, number];
  /** Bok klocka. */
  size(mode: Mode): number;
  /** Brzegi siatki w danym widoku. */
  bounds(mode: Mode): { left: number; right: number; top: number; bottom: number };
  /** Grupy stref: indeks grupy każdego punktu. */
  group: number[];
  /** Brzegi kadru. */
  frame: { left: number; right: number; top: number; bottom: number };
}

function headersFit(pts: readonly Point[], pitchPx: number, levels: number): boolean {
  for (let j = 0; j + levels < pts.length; j++) {
    if (levels * pitchPx < (headerWidth(pts[j].label) + headerWidth(pts[j + levels].label)) / 2 + 4) return false;
  }
  return true;
}

/** Układ siatki n × n w obszarze. `zoneGaps` — zostaw miejsce na widok „po strefach”, `bar` — na pasek losowania. */
export function gridGeo(pts: readonly Point[], area: PixelArea, opts: { zoneGaps?: boolean; bar?: boolean } = {}): GridGeo {
  const n = pts.length;
  const group: number[] = [];
  pts.forEach((p, k) => group.push(k === 0 ? 0 : group[k - 1] + (p.zone === pts[k - 1].zone ? 0 : 1)));
  const groups = group[n - 1] + 1;
  const lenOf = (mode: Mode): number => n + (mode === 'strefy' ? ZONE_GAP * (groups - 1) : 0);
  const lenMax = opts.zoneGaps ? lenOf('strefy') : n;
  const R = opts.bar ? M.bar : M.right;
  let levels = 1;
  let pitchPx = 0;
  for (; levels <= 3; levels++) {
    pitchPx = Math.min((area.W - M.left - R) / lenMax, (area.H - M.title - M.level * levels - M.bottom) / lenMax);
    if (headersFit(pts, pitchPx, levels) || levels === 3) break;
  }
  const u = 1 / PX;
  const T = M.title + M.level * levels;
  const cx = ((M.left - R) / 2) * u;
  const cy = ((M.bottom - T) / 2) * u;
  const pitch = pitchPx * u;
  const offset = (k: number, mode: Mode): number => k + 0.5 + (mode === 'strefy' ? ZONE_GAP * group[k] : 0);
  const bounds = (mode: Mode) => {
    const half = (lenOf(mode) * pitch) / 2;
    return { left: cx - half, right: cx + half, top: cy + half, bottom: cy - half };
  };
  const W = area.W * u;
  const H = area.H * u;
  return {
    area,
    cam: camFor(area),
    n,
    pitch,
    levels,
    u,
    group,
    frame: { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2 },
    bounds,
    cell(a, b, mode) {
      const g = bounds(mode);
      return [g.left + offset(b, mode) * pitch, g.top - offset(a, mode) * pitch];
    },
    size: (mode) => pitch * (mode === 'strefy' ? 0.97 : 0.84),
  };
}

// ───────────────────────────── klocki ─────────────────────────────

/** Klucz klocka-wyniku (stały między krokami). */
export const cellKey = (a: number, b: number): string => `${a}-${b}`;

export const pairInfo = (pts: readonly Point[], a: number, b: number): string => `A: ${pts[a].label}, B: ${pts[b].label}`;

export interface CellOpts {
  color: Color;
  tags?: string[];
  opacity?: number;
  /** Położenie i bok zamiast tych z układu (animacje). */
  pos?: [number, number];
  size?: number;
}

export function cellItem(geo: GridGeo, pts: readonly Point[], a: number, b: number, mode: Mode, o: CellOpts): BlockItem {
  const [x, y] = o.pos ?? geo.cell(a, b, mode);
  const s = o.size ?? geo.size(mode);
  return {
    key: cellKey(a, b),
    pos: [x, y, 0],
    size: [s, s, 0.2],
    color: o.color,
    opacity: o.opacity ?? 1,
    tags: ['wynik', ...(o.tags ?? [])],
    info: pairInfo(pts, a, b),
  };
}

/** Kolor wyniku względem zdarzenia: pomarańczowy — należy, niebieski — nie. */
export const eventColor = (ev: EventId, pts: readonly Point[], a: number, b: number): Color => (inEvent(ev, pts, a, b) ? 'orange' : 'blue');
export const eventTag = (ev: EventId, pts: readonly Point[], a: number, b: number): string => (inEvent(ev, pts, a, b) ? 'pasuje' : 'nie-pasuje');

export const blocksActor = (id: string, items: BlockItem[]): ActorSpec => ({ kind: 'blocks', id, shape: 'box', items });

// ───────────────────────────── podpisy ─────────────────────────────

/** Podpisy wierszy (punkt A) i kolumn (punkt B) w widoku „po punktach”. */
export function pointHeaders(geo: GridGeo, pts: readonly Point[], which: { rows?: boolean; cols?: boolean } = { rows: true, cols: true }, opacity = 1): LabelItem[] {
  const out: LabelItem[] = [];
  const g = geo.bounds('punkty');
  pts.forEach((p, k) => {
    const [x, y] = geo.cell(k, k, 'punkty');
    if (which.rows) out.push({ key: `w-${k}`, pos: [g.left - 6 * geo.u, y, 0.3], text: p.label, style: 'muted', anchor: 'right', opacity, keepLit: true });
    if (which.cols) out.push({ key: `k-${k}`, pos: [x, g.top + (6 + 20 * (k % geo.levels)) * geo.u, 0.3], text: p.label, style: 'muted', anchor: 'bottom', opacity, keepLit: true });
  });
  return out;
}

/** Podpisy wierszy i kolumn w widoku „po strefach”: nazwa strefy nad środkiem jej grupy. */
export function zoneHeaders(geo: GridGeo, pts: readonly Point[]): LabelItem[] {
  const out: LabelItem[] = [];
  const g = geo.bounds('strefy');
  const seen = new Set<string>();
  pts.forEach((p) => {
    if (seen.has(p.zone)) return;
    seen.add(p.zone);
    const members = pts.map((q, j) => (q.zone === p.zone ? j : -1)).filter((j) => j >= 0);
    const first = geo.cell(members[0], members[0], 'strefy');
    const last = geo.cell(members[members.length - 1], members[members.length - 1], 'strefy');
    const x = (first[0] + last[0]) / 2;
    const y = (first[1] + last[1]) / 2;
    const name = zoneName(p.zone);
    out.push({ key: `ws-${p.zone}`, pos: [g.left - 6 * geo.u, y, 0.3], text: name, style: 'muted', anchor: 'right', keepLit: true });
    out.push({ key: `ks-${p.zone}`, pos: [x, g.top + 6 * geo.u, 0.3], text: name, style: 'muted', anchor: 'bottom', keepLit: true });
  });
  return out;
}

/** Tytuł u góry kadru. */
export const titleLabel = (geo: GridGeo, text: string): LabelItem => ({ key: 'tytul', pos: [geo.frame.left + (geo.frame.right - geo.frame.left) / 2, geo.frame.top - 6 * geo.u, 0.3], text, style: 'title', anchor: 'top', keepLit: true });

/** Podpis wyniku u dołu kadru. */
export function bottomLabel(geo: GridGeo, text: string, color: Color = 'orange', tags: string[] = ['pasuje']): LabelItem {
  const g = geo.bounds('punkty');
  return { key: 'wynik', pos: [(g.left + g.right) / 2, geo.frame.bottom + 8 * geo.u, 0.3], text, style: 'value', color, anchor: 'bottom', tags };
}

/** Napis w środku komórki (liczba par, „1/36”). */
export function cellLabel(geo: GridGeo, a: number, b: number, mode: Mode, text: string, opacity = 1): LabelItem {
  const [x, y] = geo.cell(a, b, mode);
  return { key: `n-${a}-${b}`, pos: [x, y, 0.4], text, style: 'muted', opacity };
}

/** Ramki (accent) wokół wybranych komórek — „na to patrz”. */
export function frameSeries(geo: GridGeo, cells: Array<[number, number]>, mode: Mode, opacity = 1): LineSeries[] {
  const h = (geo.pitch * 0.98) / 2;
  return cells.map(([a, b]) => {
    const [x, y] = geo.cell(a, b, mode);
    const pts: Vec3[] = [
      [x - h, y - h, 0.3],
      [x + h, y - h, 0.3],
      [x + h, y + h, 0.3],
      [x - h, y + h, 0.3],
      [x - h, y - h, 0.3],
    ];
    return { key: `ramka-${a}-${b}`, points: pts, color: 'accent', width: 3, opacity, tags: ['ramka'] };
  });
}

/** Pasek losowania z prawej strony siatki: dół pomarańczowy (pary w zdarzeniu), góra niebieska; wysokość ∝ done / total. */
export function barItems(geo: GridGeo, match: number, done: number, total: number): BlockItem[] {
  if (done <= 0 || total <= 0) return [];
  const g = geo.bounds('punkty');
  const x = g.right + 28 * geo.u;
  const w = 14 * geo.u;
  const H = g.top - g.bottom;
  const hm = (H * match) / total;
  const hr = (H * (done - match)) / total;
  const out: BlockItem[] = [];
  if (match > 0) out.push({ key: 'pasek-a', pos: [x, g.bottom + hm / 2, 0], size: [w, hm, 0.2], color: 'orange', tags: ['pasuje'], info: `${fmtCount(match, 'para', 'pary', 'par')} w zdarzeniu` });
  if (done > match) out.push({ key: 'pasek-b', pos: [x, g.bottom + hm + hr / 2, 0], size: [w, hr, 0.2], color: 'blue', tags: ['nie-pasuje'], info: `${fmtCount(done - match, 'para', 'pary', 'par')} poza zdarzeniem` });
  return out;
}

/** Wszystkie pary stref (gA, gB) z komórkami — do podpisów prostokątów w widoku „po strefach”. */
export function zonePairCells(pts: readonly Point[]): Array<{ za: string; zb: string; cells: Array<[number, number]> }> {
  const zones = [...new Set(pts.map((p) => p.zone))];
  const out: Array<{ za: string; zb: string; cells: Array<[number, number]> }> = [];
  for (const za of zones) {
    for (const zb of zones) {
      const cells: Array<[number, number]> = [];
      pts.forEach((p, a) => pts.forEach((q, b) => p.zone === za && q.zone === zb && cells.push([a, b])));
      out.push({ za, zb, cells });
    }
  }
  return out;
}

/** Podpisy prostokątów „po strefach”: liczba klocków w środku prostokąta. */
export function zonePairLabels(geo: GridGeo, pts: readonly Point[]): LabelItem[] {
  return zonePairCells(pts).map(({ za, zb, cells }) => {
    const xs = cells.map(([a, b]) => geo.cell(a, b, 'strefy'));
    const x = xs.reduce((s, p) => s + p[0], 0) / xs.length;
    const y = xs.reduce((s, p) => s + p[1], 0) / xs.length;
    return { key: `p-${za}-${zb}`, pos: [x, y, 0.4], text: fmtInt(cells.length), style: 'value', color: 'ink', tags: [`para-${za}-${zb}`] } as LabelItem;
  });
}
