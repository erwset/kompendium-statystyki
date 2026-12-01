import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { AdjustResult } from '../../stats/htest-multiple';
import { ZONES, type ZoneId } from '../../world';
import { P_FLOOR, ZONE_LETTER } from './model';

/** Widok domyślny: z ukosa, ok. 35° nad podłogą, cała plansza w kadrze. */
export const CAM: CameraSpec = { mode: 'persp', position: [0, 21.5, 31.5], target: [0, 1.5, 0.5], fov: 40, viewWidth: 25 };
/** Płaska kamera dla pokazów pułapek (wykres słupkowy). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 11, viewWidth: 20 };

export const HD = 1.4; // wysokość jednej dziesiątki p (p = 0,1 → 1,4; p = 0,0001 → 5,6)
const DECADES = Math.round(-Math.log10(P_FLOOR));
export const heightOf = (p: number): number => HD * Math.min(DECADES, -Math.log10(Math.max(p, P_FLOOR)));

/** p z trzema cyframi znaczącymi: 0,0210 · 0,000833 · 0,340. */
export function fmtPv(p: number): string {
  if (p >= 1) return fmtFixed(1, 2);
  return fmtFixed(p, Math.max(3, Math.ceil(-Math.log10(p)) + 2));
}

// ───────────────────────────── układ sektorów ─────────────────────────────

export interface Cell { zone: ZoneId; k: number; x: number; z: number; foot: number }
const layoutCache = new Map<number, Cell[]>();
/** Komórki sektorów: każda strefa pocięta na `perZone` sektorów (5 w rzędzie wzdłuż dłuższego boku). */
export function cells(perZone: number): Cell[] {
  const hit = layoutCache.get(perZone);
  if (hit) return hit;
  const out: Cell[] = [];
  for (const zn of ZONES) {
    const [cx, , cz] = zn.center, [sx, , sz] = zn.size;
    const cols = Math.min(5, perZone), rows = Math.ceil(perZone / cols), alongX = sx >= sz;
    const longL = alongX ? sx : sz, shortL = alongX ? sz : sx;
    const cl = longL / cols, cs = shortL / rows, foot = Math.min(0.9, 0.55 * Math.min(cl, cs));
    for (let k = 0; k < perZone; k++) {
      const a = -longL / 2 + cl * ((k % cols) + 0.5), b = -shortL / 2 + cs * (Math.floor(k / cols) + 0.5);
      out.push({ zone: zn.id, k, x: cx + (alongX ? a : b), z: cz + (alongX ? b : a), foot });
    }
  }
  layoutCache.set(perZone, out);
  return out;
}
export const sectorName = (c: Cell): string => `${ZONE_LETTER[c.zone]}${c.k + 1}`;

// ───────────────────────────── plansza ─────────────────────────────

export interface BoardOptions {
  ps: readonly number[];
  perZone?: number;
  grow?: number;
  /** Prawda o sektorach (true = efekt) albo null — wszystkie szare. */
  truth?: readonly boolean[] | null;
  glow?: readonly boolean[];
  /** Wysokość płaszczyzny surowego progu (wartość p) albo null. */
  rawPlane?: number | null;
  /** Płaszczyzna po poprawce (wartość p) albo null. */
  bonfPlane?: number | null;
  bonfLabel?: string;
  counter?: string | null;
  overlays?: OverlaySpec[];
  caption: string;
  camera?: CameraSpec;
}

const FLOOR_Y = 0, X_AX = -10.6, Z_AX = -10.4, PLANE: [number, number] = [21, 21];

export function boardScene(o: BoardOptions): SceneSpec {
  const perZone = o.perZone ?? 10, grow = o.grow ?? 1, cs = cells(perZone);
  const items: BlockItem[] = cs.map((c, i) => {
    const p = o.ps[i] ?? 1, h = Math.max(0.02, heightOf(p) * grow);
    const color: Color = o.truth ? (o.truth[i] ? 'orange' : 'blue') : 'neutral';
    return { key: `s${i}`, pos: [c.x, FLOOR_Y + h / 2, c.z], size: [c.foot, h, c.foot], color, glow: !!o.glow?.[i] && grow >= 1,
      tags: [o.truth?.[i] ? 'efekt' : 'sektor', ...(o.glow?.[i] ? ['alarm'] : [])],
      info: `sektor ${sectorName(c)} (${ZONES.find((z) => z.id === c.zone)!.name}): p = ${fmtPv(p)}` };
  });
  const actors: ActorSpec[] = ZONES.map((zn) => ({
    kind: 'plane', id: `podloga-${zn.id}`, center: [zn.center[0], 0, zn.center[2]] as Vec3, size: [zn.size[0] - 0.15, zn.size[2] - 0.15] as [number, number],
    normal: 'y', color: 'floor', opacity: 0.9, outline: true,
  }));
  actors.push(
    { kind: 'labels', id: 'strefy', items: ZONES.map((zn) => ({ key: zn.id, pos: [zn.center[0], 0, zn.center[2] + zn.size[2] / 2] as Vec3, text: zn.name, style: 'muted', anchor: 'top' })) },
    { kind: 'axis', id: 'os-p', from: [X_AX, 0, Z_AX], to: [X_AX, HD * DECADES, Z_AX], tickDir: [-1, 0, 0], title: 'wartość p',
      ticks: Array.from({ length: DECADES + 1 }, (_, d) => ({ t: d / DECADES, label: d === 0 ? 'p = 1' : fmtFixed(10 ** -d, d) })) },
    { kind: 'blocks', id: 'slupki', shape: 'box', items, glowMinSize: 0.5 },
  );
  const planeLabels: Array<{ key: string; pos: Vec3; text: string; style: 'value'; color: Color; anchor: 'right' }> = [];
  if (o.rawPlane != null) {
    const y = heightOf(o.rawPlane);
    actors.push({ kind: 'plane', id: 'prog-surowy', center: [0, y, 0], size: PLANE, normal: 'y', color: 'neutral', opacity: 0.22, tags: ['prog'] });
    planeLabels.push({ key: 'surowy', pos: [3, y, Z_AX], text: `p = ${fmtPv(o.rawPlane)}`, style: 'value', color: 'neutral', anchor: 'right' });
  }
  if (o.bonfPlane != null) {
    const y = heightOf(o.bonfPlane);
    actors.push({ kind: 'plane', id: 'prog-bonf', center: [0, y, 0], size: PLANE, normal: 'y', color: 'accent', opacity: 0.2, tags: ['bonferroni'] });
    planeLabels.push({ key: 'bonf', pos: [10.5, y, Z_AX], text: o.bonfLabel ?? `p = ${fmtPv(o.bonfPlane)}`, style: 'value', color: 'accent', anchor: 'right' });
  }
  if (o.counter) planeLabels.push({ key: 'licznik', pos: [10.5, HD * DECADES + 1.2, Z_AX], text: o.counter, style: 'value', color: 'accent', anchor: 'right' });
  if (planeLabels.length) actors.push({ kind: 'labels', id: 'progi', items: planeLabels });
  return { camera: o.camera ?? CAM, actors, overlays: o.overlays, caption: o.caption };
}

// ───────────────────────────── wersja płaska (pułapki) ─────────────────────────────

export const CAM_FLAT_BARS: CameraSpec = { mode: 'ortho', position: [-1.2, -0.6, 20], target: [-1.2, -0.6, 0], viewHeight: 10.5, viewWidth: 24 };
const FX0 = -9, FY0 = -4, FHD = 1.45, PITCH = 0.28, GAP = 0.3;

/** Las słupków rozłożony w rzędzie: sektory strefa po strefie, wysokość jak na planszy. */
export function flatScene(o: { ps: readonly number[]; truth: readonly boolean[] | null; glow: readonly boolean[]; rawPlane: number; bonfPlane?: number | null; bonfLabel?: string; caption: string }): SceneSpec {
  const per = o.ps.length / ZONES.length, xOf = (i: number): number => FX0 + i * PITCH + Math.floor(i / per) * GAP;
  const right = xOf(o.ps.length - 1) + PITCH, yOf = (p: number): number => FY0 + (heightOf(p) / HD) * FHD;
  const items: BlockItem[] = o.ps.map((p, i) => {
    const h = Math.max(0.02, yOf(p) - FY0);
    return { key: `s${i}`, pos: [xOf(i), FY0 + h / 2, 0], size: [PITCH * 0.75, h, 0.1], color: o.truth ? (o.truth[i] ? 'orange' : 'blue') : 'neutral', glow: o.glow[i],
      tags: [o.truth?.[i] ? 'efekt' : 'sektor'], info: `sektor ${ZONE_LETTER[ZONES[Math.floor(i / per)].id]}${(i % per) + 1}: p = ${fmtPv(p)}` };
  });
  const lines = [{ key: 'surowy', points: [[FX0 - 0.3, yOf(o.rawPlane), 0.1], [right, yOf(o.rawPlane), 0.1]] as Vec3[], color: 'neutral' as Color, width: 2, dashed: true, tags: ['prog'] }];
  const labels = [{ key: 'surowy', pos: [right, yOf(o.rawPlane) + 0.28, 0.1] as Vec3, text: `p = ${fmtPv(o.rawPlane)}`, style: 'value' as const, color: 'neutral' as Color, anchor: 'right' as const }];
  if (o.bonfPlane != null) {
    lines.push({ key: 'bonf', points: [[FX0 - 0.3, yOf(o.bonfPlane), 0.1], [right, yOf(o.bonfPlane), 0.1]], color: 'accent', width: 2, dashed: true, tags: ['bonferroni'] });
    labels.push({ key: 'bonf', pos: [right, yOf(o.bonfPlane) + 0.28, 0.1], text: o.bonfLabel ?? `p = ${fmtPv(o.bonfPlane)}`, style: 'value', color: 'accent', anchor: 'right' });
  }
  return {
    camera: CAM_FLAT_BARS,
    actors: [
      { kind: 'axis', id: 'os-p', from: [FX0 - 0.4, FY0, 0], to: [FX0 - 0.4, FY0 + DECADES * FHD, 0], tickDir: [-1, 0, 0], title: 'wartość p',
        ticks: Array.from({ length: DECADES + 1 }, (_, d) => ({ t: d / DECADES, label: d === 0 ? '1' : fmtFixed(10 ** -d, d) })) },
      { kind: 'blocks', id: 'slupki', shape: 'box', items, glowMinSize: 0.3 },
      { kind: 'lines', id: 'progi', series: lines },
      { kind: 'labels', id: 'podpisy', items: [...labels, ...ZONES.map((zn, z) => ({ key: zn.id, pos: [xOf(z * per) + (per - 1) * PITCH / 2, FY0 - 0.35, 0] as Vec3, text: zn.name, style: 'muted' as const, anchor: 'top' as const }))] },
    ],
    caption: o.caption,
  };
}

// ───────────────────────────── nakładki ─────────────────────────────

export const TOP_ROWS = 10;
const mark = (ok: boolean): string => (ok ? 'alarm ✓' : '✗');

/**
 * Tabela posortowanych p: miejsce, p, próg Holma, (próg BH), decyzja.
 * `decide` — która metoda decyduje (Holm zatrzymuje się na pierwszym niepowodzeniu, BH bierze największe k).
 */
export function pTable(holm: AdjustResult, bh: AdjustResult | null, decide: 'holm' | 'bh', names: readonly string[]): OverlaySpec {
  const rows = holm.rows.slice(0, TOP_ROWS).map((r, j) => {
    const b = bh?.rows[j];
    const ok = decide === 'holm' ? r.rejected : !!b?.rejected;
    return {
      header: fmtInt(r.rank),
      cells: [
        { text: names[r.index] },
        { text: fmtPv(r.pValue), tag: ok ? 'alarm' : undefined },
        { text: fmtPv(r.threshold), strong: decide === 'holm' },
        ...(b ? [{ text: fmtPv(b.threshold), strong: decide === 'bh' }] : []),
        { text: mark(ok), strong: ok },
      ],
    };
  });
  return {
    kind: 'table', id: 'tabela-p', placement: 'corner-left',
    title: decide === 'holm' ? 'Holm: od najmniejszego p' : 'Benjamini–Hochberg: największe k pod progiem',
    columns: ['miejsce k', 'sektor', 'p', 'próg Holma', ...(bh ? ['próg BH'] : []), 'decyzja'],
    rows,
  };
}

/** Rozkład liczby alarmów przy 60 testach bez efektu (dwumianowy) — słupki z kresek. */
export function binomTable(probs: readonly number[], tail: number, title: string): OverlaySpec {
  const all = [...probs, tail];
  const bar = (p: number): string => '▇'.repeat(Math.max(1, Math.round(p * 40)));
  return {
    kind: 'table', id: 'tabela-dwumian', placement: 'corner-left', title,
    columns: ['alarmów', 'szansa', ''],
    rows: all.map((p, k) => ({ header: k < probs.length ? fmtInt(k) : `${fmtInt(probs.length)} lub więcej`, cells: [{ text: fmtPct(p, 1) }, { text: bar(p) }] })),
  };
}

export function decisionTable(): OverlaySpec {
  return {
    kind: 'table', id: 'tabela-wybor', placement: 'corner-left', title: 'Którą poprawkę wybrać',
    columns: ['sytuacja', 'poprawka', 'pilnuje'],
    rows: [
      { header: 'każdy fałszywy alarm kosztuje', cells: [{ text: 'Holm', strong: true }, { text: 'szansy choć jednego' }] },
      { header: 'to samo, liczone na kartce', cells: [{ text: 'Bonferroni' }, { text: 'szansy choć jednego' }] },
      { header: 'przegląd kandydatów do sprawdzenia', cells: [{ text: 'Benjamini–Hochberg', strong: true }, { text: 'odsetka fałszywych wśród ogłoszonych' }] },
      { header: 'jedno pytanie zapisane przed badaniem', cells: [{ text: 'bez poprawki' }, { text: 'jeden test' }] },
    ],
  };
}
