/**
 * 14.9 — budowa scen: wykres rankingu i wykres lejkowy (kulki = wyzwania), tabele w rogu, pomocniki tekstów.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks, logAxisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { MEAN, RATE_D, WEIGHT_D, funnelHalf, type Row } from './model';

export const fr = (r: number): string => fmtFixed(r, RATE_D);
export const fw = (w: number): string => fmtFixed(w, WEIGHT_D);
export const fm = (m: number): string => fmtFixed(m, 2);

export const CAM: CameraSpec = { mode: 'ortho', position: [0, -0.5, 20], target: [0, -0.5, 0], viewHeight: 20.4, viewWidth: 22 };
export const X0 = -7.6, X1 = 9.6, Y0 = -7.6, Y_TOP = 0.7, H = 14;
export const yOf = (r: number): number => Y0 + (Math.min(Y_TOP, Math.max(0, r)) / Y_TOP) * H;
export const STEP_DOMAIN: [number, number] = [10, 200000];
export type XOf = (n: number) => number;
export const xLog = (dom: [number, number]): XOf => (n) => X0 + (Math.log(n / dom[0]) / Math.log(dom[1] / dom[0])) * (X1 - X0);
export const xLin = (dom: [number, number]): XOf => (n) => X0 + ((n - dom[0]) / (dom[1] - dom[0])) * (X1 - X0);
export const xRank = (i: number, count: number): number => X0 + ((i + 0.5) / count) * (X1 - X0);

export interface Dot { key: string; x: number; y: number; color: Color; info: string; glow?: boolean; label?: string; ghost?: { x: number; y: number }; truth?: number; ci?: [number, number] }
export interface XAxis { id: string; ticks: AxisTick[]; title: string; opacity?: number }
export interface Plot {
  dots: Dot[];
  axes: XAxis[];
  center?: { rate: number; label: string; opacity?: number };
  funnel?: { xOf: XOf; dom: [number, number]; center: number; opacity?: number };
  ghostOpacity?: number;
  /** Dodatkowe poziome linie z podpisem przy prawym końcu (prawda A, połowa drogi). */
  hlines?: Array<{ id: string; rate: number; label: string; color: Color; dashed?: boolean }>;
  overlays?: OverlaySpec[];
  caption: string;
  camera?: CameraSpec;
}

export const rankAxis = (count: number, opacity?: number): XAxis => ({
  id: 'os-miejsce', title: 'miejsce w rankingu', opacity,
  ticks: [1, ...[10, 20, 30, 40, 50, 100, 150, 200].filter((m) => m <= count)].map((m) => ({ t: (m - 0.5) / count, label: fmtInt(m) })),
});
const logTickCache = new Map<string, AxisTick[]>();
const logTicks = (dom: [number, number]): AxisTick[] => {
  const key = dom.join('/');
  if (!logTickCache.has(key)) logTickCache.set(key, logAxisTicks(dom, 5, fmtInt));
  return logTickCache.get(key)!;
};
export const logAxis = (dom: [number, number], opacity?: number): XAxis => ({ id: 'os-podejscia', title: 'liczba podejść (skala logarytmiczna)', ticks: logTicks(dom), opacity });
export const linAxis = (dom: [number, number]): XAxis => ({ id: 'os-podejscia', title: 'liczba podejść', ticks: axisTicks(dom, 4, fmtInt) });

const FUNNEL_POINTS = 48;
function funnelLines(f: NonNullable<Plot['funnel']>): ActorSpec {
  const pts = (sign: number): Vec3[] => Array.from({ length: FUNNEL_POINTS }, (_, i) => {
    const n = f.dom[0] * (f.dom[1] / f.dom[0]) ** (i / (FUNNEL_POINTS - 1));
    return [f.xOf(n), yOf(f.center + sign * funnelHalf(n, f.center)), 0.05];
  });
  return { kind: 'lines', id: 'lejek', series: [-1, 1].map((sign) => ({ key: sign < 0 ? 'dol' : 'gora', points: pts(sign), color: 'ink' as Color, width: 1.5, dashed: true, opacity: f.opacity, tags: ['lejek'] })) };
}

export function plotScene(p: Plot): SceneSpec {
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [X0 - 0.3, Y0, 0], to: [X0 - 0.3, Y0 + H, 0], ticks: axisTicks([0, Y_TOP], 7, (v) => fmtFixed(v, 1)), tickDir: [-1, 0, 0], title: 'odsetek porażek', grid: { dir: [1, 0, 0], length: X1 - X0 + 0.3 } },
    ...p.axes.map((a): ActorSpec => ({ kind: 'axis', id: a.id, from: [X0, Y0 - 0.3, 0], to: [X1, Y0 - 0.3, 0], ticks: a.ticks, tickDir: [0, -1, 0], title: a.title, opacity: a.opacity })),
  ];
  if (p.funnel) actors.push(funnelLines(p.funnel));
  if (p.center) {
    const o = p.center.opacity;
    actors.push(
      { kind: 'lines', id: 'srednia', series: [{ key: 'm', points: [[X0 - 0.3, yOf(p.center.rate), 0.05], [X1, yOf(p.center.rate), 0.05]], color: 'accent', width: 2.5, opacity: o, tags: ['srednia'] }] },
      { kind: 'labels', id: 'podpisy', items: [{ key: 'm', pos: [X0 + 0.1, yOf(p.center.rate) - 0.25, 0.3], text: p.center.label, style: 'value', color: 'accent', anchor: 'left', opacity: o, tags: ['srednia'] }] },
    );
  }
  for (const h of p.hlines ?? []) {
    actors.push(
      { kind: 'lines', id: h.id, series: [{ key: 'l', points: [[X0 - 0.3, yOf(h.rate), 0.05], [X1, yOf(h.rate), 0.05]], color: h.color, width: 2, dashed: h.dashed }] },
      { kind: 'labels', id: `${h.id}-podpis`, items: [{ key: 'l', pos: [X1, yOf(h.rate) + 0.25, 0.3], text: h.label, style: 'value', color: h.color, anchor: 'right' }] },
    );
  }
  const ghosts = p.dots.filter((d) => d.ghost !== undefined);
  if (ghosts.length > 0) {
    const go = p.ghostOpacity ?? 1;
    actors.push(
      { kind: 'blocks', id: 'slady', shape: 'sphere', items: ghosts.map((d): BlockItem => ({ key: d.key, pos: [d.ghost!.x, yOf(d.ghost!.y), 0], size: 0.3, color: 'muted', opacity: 0.8 * go, info: `${d.info} — przed` })) },
      { kind: 'lines', id: 'kreski', series: ghosts.map((d) => ({ key: d.key, points: [[d.ghost!.x, yOf(d.ghost!.y), 0], [d.x, yOf(d.y), 0]] as Vec3[], color: 'muted' as Color, width: 1, opacity: go })) },
    );
  }
  const truths = p.dots.filter((d) => d.truth !== undefined);
  if (truths.length > 0) actors.push({ kind: 'lines', id: 'prawda', series: truths.map((d) => ({ key: d.key, points: [[d.x - 0.22, yOf(d.truth!), 0.2], [d.x + 0.22, yOf(d.truth!), 0.2]] as Vec3[], color: 'accent' as Color, width: 2.5, tags: ['prawda'] })) });
  const cis = p.dots.filter((d) => d.ci !== undefined);
  if (cis.length > 0) actors.push({ kind: 'lines', id: 'przedzialy', series: cis.map((d) => ({ key: d.key, points: [[d.x, yOf(d.ci![0]), 0.1], [d.x, yOf(d.ci![1]), 0.1]] as Vec3[], color: 'orange' as Color, width: 2, opacity: 0.7, tags: ['przedzial'] })) });
  actors.push({ kind: 'blocks', id: 'kulki', shape: 'sphere', items: p.dots.map((d): BlockItem => ({ key: d.key, pos: [d.x, yOf(d.y), 0.15], size: 0.36, color: d.color, glow: d.glow, info: d.info, tags: ['wyzwanie'] })) });
  const labeled = p.dots.filter((d) => d.label !== undefined);
  if (labeled.length > 0) actors.push({ kind: 'labels', id: 'litery', items: labeled.map((d): LabelItem => ({ key: d.key, pos: [d.x, yOf(d.y) + 0.3, 0.3], text: d.label!, style: 'title', anchor: 'bottom' })) });
  return { camera: p.camera ?? CAM, actors, overlays: p.overlays, caption: p.caption };
}

/** Pozycja kulki przy płynnym przejściu (x i y osobno). */
export const mixDot = (a: Dot, b: Dot, t: number): Dot => ({ ...b, x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

// ── tabele w rogu ──
export function topTable(names: readonly string[], k: readonly number[], n: readonly number[], order: readonly number[], top: number): OverlaySpec {
  return {
    kind: 'table', id: 'tabela', title: `${fmtInt(top)} pierwszych w rankingu`, placement: 'corner', columns: ['wyzwanie', 'porażki / podejścia', 'odsetek'],
    rows: order.slice(0, top).map((i, r) => ({ header: `${fmtInt(r + 1)}.`, cells: [{ text: names[i] }, { text: `${fmtInt(k[i])} / ${fmtInt(n[i])}` }, { text: fr(k[i] / n[i]), strong: r === 0 }] })),
  };
}
/**
 * Tabela sześciu wyzwań. `reveal` chroni predykcję „które miejsce zajmie A” (przed krokiem „nowy ranking”):
 * 'a' — waga i wynik ściągnięty tylko dla A, 'wagi' — wagi wszystkich, ściągnięty tylko A; w obu miejsce tylko surowe.
 * 'pelne' — wszystko, z miejscem „surowe → ściągnięte”.
 */
export function sixTable(rows: readonly Row[], withShrunk: boolean, title: string, reveal: 'pelne' | 'a' | 'wagi' = 'pelne'): OverlaySpec {
  const DASH = '—';
  return {
    kind: 'table', id: 'tabela', title, placement: 'corner',
    columns: withShrunk ? ['porażki / podejścia', 'surowo', 'waga', 'ściągnięte', 'miejsce'] : ['porażki / podejścia', 'surowo', 'miejsce'],
    rows: rows.map((r, i) => {
      const full = reveal === 'pelne', showW = full || reveal === 'wagi' || i === 0, showSh = full || i === 0;
      return {
        header: r.key,
        cells: withShrunk
          ? [{ text: `${fmtInt(r.k)} / ${fmtInt(r.n)}` }, { text: fr(r.raw), tag: 'surowo' }, showW ? { text: fw(r.w), tag: 'waga' } : { text: DASH }, showSh ? { text: fr(r.sh), tag: 'sciagniety', strong: full && r.placeSh === 1 } : { text: DASH }, { text: full ? `${fmtInt(r.placeRaw)} → ${fmtInt(r.placeSh)}` : fmtInt(r.placeRaw) }]
          : [{ text: `${fmtInt(r.k)} / ${fmtInt(r.n)}` }, { text: fr(r.raw), tag: 'surowo' }, { text: fmtInt(r.placeRaw) }],
      };
    }),
  };
}
export const meanLabel = (m: number = MEAN): string => `średnia ${fm(m)}`;
