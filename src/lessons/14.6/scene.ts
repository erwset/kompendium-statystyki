/**
 * Scena 14.6 (płaska): u góry histogram kwot (słupek zer osobno, płacący na osi logarytmicznej),
 * u dołu „rozbicie”: prostokąt szerokość = odsetek płacących, wysokość = średnia na płacącego, pole = przychód na gracza.
 * Niebieski = przed, pomarańczowy = po; accent = średnia płacących, muted = mediana płacących.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, SceneSpec } from '../../engine/types';
import { BINS_PER_DECADE, LOG_MAX, LOG_MIN, N_BINS, WHALE, binOf, binPayers, type Group } from './model';

// ───────────────────────── formaty (jedna wielkość = jedna liczba miejsc) ─────────────────────────
export const fmtShare = (x: number): string => fmtFixed(x, 3); // 0,040
export const fmtSharePct = (x: number): string => fmtPct(x, 1); // 4,0%
export const fmtArpu = (x: number): string => fmtFixed(x, 2); // 1,20 (zł na gracza)
export const fmtArppu = (x: number): string => fmtFixed(x, 1); // 30,0 (zł na płacącego)
/** p-wartość: trzy miejsca, poniżej 0,001 cztery, poniżej 0,0001 „< 0,0001”. */
export const fmtPv = (p: number): string => (!Number.isFinite(p) ? '—' : p < 0.0001 ? '< 0,0001' : p < 0.001 ? fmtFixed(p, 4) : fmtFixed(p, 3));
export const pEq = (p: number): string => (p < 0.0001 ? `p ${fmtPv(p)}` : `p = ${fmtPv(p)}`);

// ───────────────────────── układ ─────────────────────────
const Y0 = 1.5, H = 7.5, XL = -8.6, XR = 9.8, DEC = (XR - XL) / (LOG_MAX - LOG_MIN), BW = DEC / BINS_PER_DECADE;
const ZX_A = -11, ZX_B = -10.3, ZW = 0.6;
const DX0 = -8.5, DY0 = -8.5, DW = 18, DH = 6.5;
export const xOfAmount = (v: number): number => XL + (Math.log10(v) - LOG_MIN) * DEC;
const binX = (i: number): number => XL + (i + 0.5) * BW;

export const CAM_FULL: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 };
export const CAM_HIST: CameraSpec = { mode: 'ortho', position: [0, 5.2, 30], target: [0, 5.2, 0], viewHeight: 13.5, viewWidth: 24.5 };
export const CAM_DECOMP: CameraSpec = { mode: 'ortho', position: [0, -5.6, 30], target: [0, -5.6, 0], viewHeight: 12.5, viewWidth: 24.5 };

export interface HistInput {
  a: Group | null;
  b: Group | null;
  /** Grupy, z których liczymy podziałkę (stała między fazami). */
  scale: readonly Group[];
  grow?: number;
  /** Znaczniki średniej i mediany płacących grupy „przed”. */
  markers?: { mean: number; median: number; opacity?: number } | null;
  /** Wieloryb: klocek nad słupkiem 2 000 zł; drop 0 = wysoko, 1 = na osi. Kwota wieloryba nie wchodzi wtedy do słupków. */
  whale?: { drop: number; color: Color; amount?: number; side?: 'a' | 'b' } | null;
  /** Próg ucięcia (pionowa linia). */
  cap?: number | null;
}

function payerMax(groups: readonly Group[]): number {
  let m = 1;
  for (const g of groups) for (const c of binPayers(g.payers).counts) m = Math.max(m, c);
  const ticks = niceTicks(0, m, 4);
  return Math.max(m, ticks[ticks.length - 1]);
}

export function histActors(h: HistInput): ActorSpec[] {
  const grow = h.grow ?? 1, yMax = payerMax(h.scale);
  const items: NonNullable<Extract<ActorSpec, { kind: 'blocks' }>['items']> = [];
  const labels: LabelItem[] = [];
  const groups: Array<[Group | null, 'a' | 'b']> = [[h.a, 'a'], [h.b, 'b']];
  for (const [g, side] of groups) {
    if (!g) continue;
    const name = side === 'a' ? 'przed' : 'po', color: Color = side === 'a' ? 'blue' : 'orange';
    const zeros = g.n - g.payers.length, zh = Math.max(0.001, (zeros / g.n) * H * grow), zx = side === 'a' ? ZX_A : ZX_B;
    items.push({ key: `z-${side}`, pos: [zx, Y0 + zh / 2, 0], size: [ZW, zh, 0.2], color: side === 'a' ? 'blueSoft' : 'orangeSoft', tags: [`zera-${side}`], info: `${name}: ${fmtInt(zeros)} graczy bez zakupu` });
    labels.push({ key: `z-${side}`, pos: [zx, Y0 + H + (side === 'a' ? 0.45 : 1.15), 0.3], text: fmtInt(zeros), style: 'muted', color, opacity: grow, tags: [`zera-${side}`] });
    const payers = h.whale && (h.whale.side ?? 'a') === side ? g.payers.slice(0, g.payers.length - 1) : g.payers;
    const counts = binPayers(payers).counts;
    counts.forEach((c, i) => {
      const bh = Math.max(0.001, (c / yMax) * H * grow);
      items.push({ key: `${side}${i}`, pos: [binX(i) + (side === 'a' ? -0.29 : 0.29), Y0 + bh / 2, 0], size: [0.52, bh, 0.2], color, tags: [`placacy-${side}`], info: `${name}: ${fmtInt(c)} płacących` });
    });
  }
  const decTicks = Array.from({ length: LOG_MAX - LOG_MIN + 1 }, (_, k) => ({ t: k / (LOG_MAX - LOG_MIN), label: fmtNum(10 ** (LOG_MIN + k), 1) }));
  const actors: ActorSpec[] = [
    { kind: 'lines', id: 'h-zera-os', series: [{ key: 'z', points: [[ZX_A - 0.45, Y0, 0], [ZX_B + 0.45, Y0, 0]], color: 'ink', width: 2 }] },
    { kind: 'axis', id: 'h-os-x', from: [XL, Y0, 0], to: [XR, Y0, 0], ticks: decTicks, title: 'kwota płacącego [zł], skala logarytmiczna' },
    { kind: 'axis', id: 'h-os-y', from: [XR, Y0, 0], to: [XR, Y0 + H, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [1, 0, 0], title: 'płacący' },
    { kind: 'blocks', id: 'h-slupki', shape: 'box', items },
  ];
  labels.push(
    { key: 'zero', pos: [(ZX_A + ZX_B) / 2, Y0 - 0.43, 0], text: '0 zł', style: 'muted', anchor: 'top' },
    { key: 'przerwa', pos: [(ZX_B + XL) / 2 + 0.1, Y0, 0], text: '//', style: 'muted' },
  );
  if (h.a) labels.push({ key: 'leg-a', pos: [2.4, Y0 + H + 1.3, 0], text: 'przed', color: 'blue', anchor: 'left' });
  if (h.b) labels.push({ key: 'leg-b', pos: [5.2, Y0 + H + 1.3, 0], text: 'po', color: 'orange', anchor: 'left' });
  if (h.markers) {
    const o = h.markers.opacity ?? 1, xm = xOfAmount(h.markers.mean), xd = xOfAmount(h.markers.median);
    actors.push({ kind: 'lines', id: 'h-znaczniki', series: [
      { key: 'srednia', points: [[xm, Y0, 0.3], [xm, Y0 + H + 0.2, 0.3]], color: 'accent', width: 3, opacity: o, tags: ['srednia-placacych'] },
      { key: 'mediana', points: [[xd, Y0, 0.3], [xd, Y0 + H + 0.2, 0.3]], color: 'muted', width: 2, dashed: true, opacity: o, tags: ['mediana-placacych'] },
    ] });
    labels.push(
      { key: 'srednia', pos: [xm, Y0 + H + 0.25, 0.3], text: `średnia płacących ${fmtArppu(h.markers.mean)} zł`, color: 'accent', anchor: 'left', opacity: o, tags: ['srednia-placacych'] },
      { key: 'mediana', pos: [xd, Y0 + H + 0.25, 0.3], text: `mediana płacących ${fmtArppu(h.markers.median)} zł`, style: 'muted', anchor: 'right', opacity: o, tags: ['mediana-placacych'] },
    );
  }
  if (h.whale) {
    const x = binX(binOf(h.whale.amount ?? WHALE)) + ((h.whale.side ?? 'a') === 'a' ? -0.29 : 0.29), y = Y0 + 0.3 + (1 - h.whale.drop) * (H - 1);
    actors.push({ kind: 'blocks', id: 'h-wieloryb', shape: 'box', items: [{ key: 'w', pos: [x, y, 0.2], size: [0.6, 0.6, 0.3], color: h.whale.color, glow: true, tags: ['wieloryb'], info: `wieloryb: ${fmtInt(WHALE)} zł` }] });
    labels.push({ key: 'wieloryb', pos: [x, y + 0.75, 0.3], text: h.whale.amount === undefined ? `wieloryb ${fmtInt(WHALE)} zł` : `wieloryb → ${fmtArppu(h.whale.amount)} zł`, style: 'value', color: h.whale.color, tags: ['wieloryb'] });
  }
  if (h.cap != null && Number.isFinite(h.cap)) {
    const xc = xOfAmount(h.cap);
    actors.push({ kind: 'lines', id: 'h-prog', series: [{ key: 'prog', points: [[xc, Y0, 0.3], [xc, Y0 + H * 0.75, 0.3]], color: 'highlight', width: 3, dashed: true, tags: ['prog'] }] });
    labels.push({ key: 'prog', pos: [xc, Y0 + H * 0.75 + 0.35, 0.3], text: `próg ${fmtArppu(h.cap)} zł`, color: 'highlight', anchor: xc > 2 ? 'right' : 'left', tags: ['prog'] });
  }
  actors.push({ kind: 'labels', id: 'h-podpisy', items: labels });
  return actors;
}

// ───────────────────────── rozbicie ─────────────────────────
export interface Part { share: number; arppu: number }
export interface DecompInput { a: Part | null; b: Part | null; shareMax: number; meanMax: number; grow?: number }

/** Zakresy osi rozbicia: z zapasem, żeby prostokąt nie dochodził do podpisów. */
export function decompRange(parts: readonly Part[]): { shareMax: number; meanMax: number } {
  const s = Math.max(...parts.map((p) => p.share)) * 1.2, m = Math.max(...parts.map((p) => (Number.isFinite(p.arppu) ? p.arppu : 0)), 1) * 1.4;
  const ts = niceTicks(0, s, 4), tm = niceTicks(0, m, 4);
  return { shareMax: Math.max(s, ts[ts.length - 1]), meanMax: Math.max(m, tm[tm.length - 1]) };
}

export function decompActors(d: DecompInput): ActorSpec[] {
  const grow = d.grow ?? 1;
  const planes: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  const sides: Array<[Part | null, 'a' | 'b']> = [[d.a, 'a'], [d.b, 'b']];
  for (const [p, side] of sides) {
    if (!p) continue;
    const arppu = Number.isFinite(p.arppu) ? p.arppu : 0;
    const w = Math.max(0.001, (p.share / d.shareMax) * DW * grow), hh = Math.max(0.001, (arppu / d.meanMax) * DH * grow);
    planes.push({ kind: 'plane', id: `d-${side}`, center: [DX0 + w / 2, DY0 + hh / 2, side === 'a' ? 0.02 : 0.04], size: [w, hh], normal: 'z', color: side === 'a' ? 'blue' : 'orange', opacity: 0.3, outline: true, tags: [`rozbicie-${side}`] });
    labels.push({ key: `d-${side}`, pos: [DX0 + DW, DY0 + DH - (side === 'a' ? 0.35 : 1.05), 0.3], text: `${side === 'a' ? 'przed' : 'po'}: ${fmtShare(p.share)} × ${fmtArppu(arppu)} zł = ${fmtArpu(p.share * arppu)} zł`, color: side === 'a' ? 'blue' : 'orange', anchor: 'right', opacity: grow, tags: [`rozbicie-${side}`] });
  }
  const pctDigits = d.shareMax < 0.04 ? 1 : 0;
  return [
    { kind: 'axis', id: 'd-os-x', from: [DX0, DY0, 0], to: [DX0 + DW, DY0, 0], ticks: axisTicks([0, d.shareMax], 4, (v) => fmtPct(v, pctDigits)), title: 'odsetek płacących (szerokość)' },
    { kind: 'axis', id: 'd-os-y', from: [DX0, DY0, 0], to: [DX0, DY0 + DH, 0], ticks: axisTicks([0, d.meanMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'średnia na płacącego [zł]' },
    ...planes,
    { kind: 'labels', id: 'd-podpisy', items: labels },
  ];
}

export const partOf = (g: Group): Part => ({ share: g.payers.length / g.n, arppu: g.payers.length ? g.payers.reduce((s, v) => s + v, 0) / g.payers.length : NaN });

export function sceneFull(h: HistInput, d: DecompInput, caption: string): SceneSpec {
  return { camera: CAM_FULL, actors: [...histActors(h), ...decompActors(d)], caption };
}
export const sceneHist = (h: HistInput, caption: string): SceneSpec => ({ camera: CAM_HIST, actors: histActors(h), caption });
export const sceneDecomp = (d: DecompInput, caption: string): SceneSpec => ({ camera: CAM_DECOMP, actors: decompActors(d), caption });

export const HIST_CAPTION = 'Słupek „0 zł” ma własną podziałkę (cała wysokość = wszyscy gracze). Słupki płacących liczą płacących.';
export const clipNote = (groups: readonly Group[]): string => (groups.some((g) => binPayers(g.payers).clipped > 0) ? ' Kwoty spoza osi wliczamy do skrajnych słupków.' : '');
export { N_BINS };
