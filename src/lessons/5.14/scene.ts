/**
 * Lekcja 5.14 — sceny: model Stacji ze ścianami i drzwiami, prawdziwa droga (ink), próbki i odtworzenie
 * (pomarańczowe), przejścia przez ściany (accent), pasek wizyt pod Stacją; płaska wstawka z okręgiem.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks, binCounts } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, SceneSpec, Vec3 } from '../../engine/types';
import { DOORS, ZONES, zoneBox, type WallCrossing, type ZoneId, type ZoneVisit } from '../../world';
import { CIRCLE_R, DIGITS_RATIO, DURATION, WALK, chordRatio, circleAngle } from './model';

export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [0, 27, 24.5], target: [0, 0.5, 2.2], fov: 36, viewWidth: 25 };
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0, 42, 1.5], target: [0, 0, 1.5], fov: 36, viewWidth: 25 };
export const CAM_TUNNEL: CameraSpec = { mode: 'persp', position: [5, 9, 6], target: [0, 1, -1.5], fov: 36, viewWidth: 11 };
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };
export type View = 'skos' | 'gora' | 'tunel';
export const CAMS: Record<View, CameraSpec> = { skos: CAM_MAIN, gora: CAM_TOP, tunel: CAM_TUNNEL };

const WALL_T = 0.12, WALL_MAX = 3;
const ZONE_NAME = Object.fromEntries(ZONES.map((z) => [z.id, z.name])) as Record<ZoneId, string>;

/** Ściany każdej strefy jako cienkie klocki z przerwami na drzwi (liczone raz). */
const WALLS: BlockItem[] = (() => {
  const out: BlockItem[] = [];
  for (const z of ZONES) {
    const b = zoneBox(z.id), h = Math.min(WALL_MAX, b.max[1] - b.min[1]);
    for (const axis of [0, 2] as const) {
      const side = axis === 0 ? 2 : 0;
      for (const plane of [b.min[axis], b.max[axis]]) {
        let spans: Array<[number, number]> = [[b.min[side], b.max[side]]];
        for (const d of DOORS) {
          if (d.axis !== axis || Math.abs(d.plane - plane) > 1e-9 || !d.zones.includes(z.id)) continue;
          spans = spans.flatMap(([lo, hi]) => [[lo, Math.min(hi, d.min[side])], [Math.max(lo, d.max[side]), hi]] as Array<[number, number]>).filter(([lo, hi]) => hi - lo > 1e-6);
        }
        spans.forEach(([lo, hi], i) => {
          const pos: Vec3 = [0, h / 2, 0], size: Vec3 = [0, h, 0];
          pos[axis] = plane; size[axis] = WALL_T;
          pos[side] = (lo + hi) / 2; size[side] = hi - lo;
          out.push({ key: `${z.id}-${axis}-${plane}-${i}`, pos, size, color: 'neutral', opacity: 0.22 });
        });
      }
    }
  }
  return out;
})();

export function stationActors(): ActorSpec[] {
  const floors: ActorSpec[] = ZONES.map((z) => {
    const b = zoneBox(z.id);
    return { kind: 'plane', id: `podloga-${z.id}`, center: [(b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2], size: [b.max[0] - b.min[0], b.max[2] - b.min[2]], normal: 'y', color: 'floor', outline: true };
  });
  const names: LabelItem[] = ZONES.map((z) => {
    const b = zoneBox(z.id);
    const pos: Vec3 = z.id === 'tunel' ? [0, 0.05, -1] : z.id === 'arena' ? [6.5, 0.05, -8.6] : [(b.min[0] + b.max[0]) / 2, 0.05, b.max[2] - 1.2];
    return { key: z.id, pos, text: z.name, style: 'muted' };
  });
  return [...floors, { kind: 'blocks', id: 'sciany', shape: 'box', items: WALLS }, { kind: 'labels', id: 'strefy', items: names }];
}

export interface TrajLayers {
  truth?: readonly Vec3[];
  samples?: readonly Vec3[];
  /** chwile próbek (s) — klucze kulek, wspólne dla różnych odstępów */
  sampleTimes?: ArrayLike<number>;
  /** przezroczystość każdej kulki (animacja przerzedzania) */
  sampleOpacity?: (i: number) => number;
  line?: readonly Vec3[];
  crossings?: readonly WallCrossing[];
  visits?: { truth: readonly ZoneVisit[]; seen: readonly ZoneVisit[]; label: string };
}

export function trajActors(L: TrajLayers): ActorSpec[] {
  const out: ActorSpec[] = [];
  if (L.truth) out.push({ kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [...L.truth], color: 'ink', width: 1, opacity: 0.75, tags: ['prawda'] }] });
  if (L.line) out.push({ kind: 'lines', id: 'odtworzenie', series: [{ key: 'o', points: [...L.line], color: 'orange', width: 2, tags: ['zapis'] }] });
  if (L.samples) {
    out.push({ kind: 'blocks', id: 'probki', shape: 'sphere',
      items: L.samples.map((p, i) => {
        const t = L.sampleTimes ? L.sampleTimes[i] : i;
        const item: BlockItem = { key: `t${Math.round(t * 20)}`, pos: p, size: 0.22, color: 'orange', tags: ['zapis'], info: `próbka: ${fmtNum(t, 2)} s` };
        if (L.sampleOpacity) item.opacity = L.sampleOpacity(i);
        return item;
      }) });
  }
  if (L.crossings && L.line) {
    const line = L.line;
    out.push(
      { kind: 'lines', id: 'przez-sciane', series: L.crossings.map((c, i) => ({ key: `c${i}`, points: [line[c.segment], line[c.segment + 1]], color: 'accent', width: 5, tags: ['sciana'] })) },
      { kind: 'blocks', id: 'lampki', shape: 'sphere',
        items: L.crossings.map((c, i) => ({ key: `c${i}`, pos: c.point, size: 0.4, color: 'accent', glow: true, tags: ['sciana'],
          info: c.to === null || c.from === null ? 'odcinek wychodzi poza Stację' : `odcinek ${ZONE_NAME[c.from]} → ${ZONE_NAME[c.to]} przez ścianę` })) },
    );
  }
  if (L.visits) out.push(...visitActors(L.visits.truth, L.visits.seen, L.visits.label));
  return out;
}

/** Pasek wizyt pod Stacją: wiersz prawdy (niebieski) i wiersz zapisu (pomarańczowy); Tunel pełnym kolorem. */
const STRIP_X0 = -7, STRIP_W = 15, ROW_TRUE = 11.1, ROW_SEEN = 12.1;
const xOfT = (t: number): number => STRIP_X0 + (Math.min(t, DURATION) / DURATION) * STRIP_W;
function visitActors(truth: readonly ZoneVisit[], seen: readonly ZoneVisit[], label: string): ActorSpec[] {
  const row = (vs: readonly ZoneVisit[], z: number, color: 'blue' | 'orange', pre: string): BlockItem[] =>
    vs.map((v, i) => {
      const a = xOfT(v.enter), b = xOfT(v.exit), w = Math.max(0.03, b - a - 0.04);
      return { key: `${pre}${i}`, pos: [(a + b) / 2, 0.08, z], size: [w, 0.16, 0.8], color, opacity: v.zone === 'tunel' ? 1 : 0.3, tags: v.zone === 'tunel' ? ['tunel'] : [],
        info: `${ZONE_NAME[v.zone]}: od ${fmtNum(v.enter, 0)} s do ${fmtNum(v.exit, 0)} s` };
    });
  return [
    { kind: 'blocks', id: 'wizyty', shape: 'box', items: [...row(truth, ROW_TRUE, 'blue', 't'), ...row(seen, ROW_SEEN, 'orange', 's')] },
    { kind: 'labels', id: 'wizyty-podpisy', items: [
      { key: 'p', pos: [STRIP_X0 - 0.3, 0.1, ROW_TRUE], text: 'prawda', anchor: 'right', color: 'blue' },
      { key: 's', pos: [STRIP_X0 - 0.3, 0.1, ROW_SEEN], text: label, anchor: 'right', color: 'orange' },
      { key: 'l', pos: [STRIP_X0 + STRIP_W, 0.1, ROW_TRUE - 0.75], text: 'pełny kolor = wizyta w Tunelu', anchor: 'right', style: 'muted' },
    ] },
  ];
}

export function stationScene(L: TrajLayers, caption: string, camera: CameraSpec = CAM_MAIN): SceneSpec {
  return { camera, actors: [...stationActors(), ...trajActors(L)], caption };
}

// ───────────────────────────── wstawka: okrąg wokół filaru ─────────────────────────────

const CIRCLE_CX = [-5.5, 5.5] as const;
export const CIRCLE_INTERVALS = [1, 4] as const;

/** Dwa okręgi o promieniu 3 m: zapis co 1 s i co 4 s; próbki na okręgu i cięciwy między nimi. */
export function circleScene(intervals: readonly number[] = CIRCLE_INTERVALS, withRatio = true): SceneSpec {
  const actors: ActorSpec[] = [];
  const ring: Vec3[][] = [], chords: Vec3[][] = [], samples: BlockItem[] = [], labels: LabelItem[] = [], pillars: BlockItem[] = [];
  intervals.forEach((h, c) => {
    const cx = intervals.length === 1 ? 0 : CIRCLE_CX[c], th = circleAngle(h), at = (a: number): Vec3 => [cx + CIRCLE_R * Math.cos(a), CIRCLE_R * Math.sin(a), 0];
    ring.push(Array.from({ length: 97 }, (_, i) => at((i / 96) * 2 * Math.PI)));
    const pts: Vec3[] = [];
    for (let k = 0; k * th < 2 * Math.PI; k++) pts.push(at(k * th));
    chords.push(pts);
    pts.forEach((p, i) => samples.push({ key: `${h}-${i}`, pos: p, size: 0.3, color: 'orange', tags: ['zapis'] }));
    pillars.push({ key: `f${h}`, pos: [cx, 0, -0.2], size: 1.2, color: 'neutral', info: 'filar' });
    labels.push(
      { key: `t${h}`, pos: [cx, CIRCLE_R + 1.1, 0], text: `zapis co ${fmtNum(h)} s`, style: 'title' },
      { key: `a${h}`, pos: [cx, -CIRCLE_R - 1.9, 0], text: `łuk między próbkami ${fmtNum(WALK * h, 1)} m`, style: 'muted' },
    );
    if (withRatio) labels.push({ key: `r${h}`, pos: [cx, -CIRCLE_R - 1.0, 0], text: `cięciwa / łuk = ${fmtFixed(chordRatio(h), DIGITS_RATIO)}`, style: 'value', color: 'orange' });
  });
  actors.push(
    { kind: 'lines', id: 'okrag', series: ring.map((pts, i) => ({ key: `o${i}`, points: pts, color: 'ink', width: 1, tags: ['prawda'] })) },
    { kind: 'lines', id: 'cieciwy', series: chords.map((pts, i) => ({ key: `c${i}`, points: pts, color: 'orange', width: 2, tags: ['zapis'] })) },
    { kind: 'blocks', id: 'filary', shape: 'sphere', items: pillars },
    { kind: 'blocks', id: 'okrag-probki', shape: 'sphere', items: samples },
    { kind: 'labels', id: 'okrag-podpisy', items: labels },
  );
  return { camera: CAM_FLAT, actors, caption: `Gracz okrąża filar po okręgu o promieniu ${fmtNum(CIRCLE_R)} m z prędkością ${fmtNum(WALK, 1)} m/s. Pomarańczowe odcinki to droga z zapisu.` };
}

// ───────────────────────────── histogram ilorazu z wielu sesji ─────────────────────────────

const HX0 = -7.4, HX1 = 9, HY0 = -4, HH = 7.4;
export interface HistMarker { key: string; value: number; text: string; color: 'orange' | 'blue' | 'accent' | 'ink' }

/** Zakres osi: od zaokrąglonego w dół minimum do zaokrąglonego w górę maksimum, co najmniej 0,1 szerokości. */
export function histDomain(values: readonly number[], extra: readonly number[] = []): { lo: number; hi: number; w: number } {
  const all = [...values, ...extra];
  const w = 0.01;
  let lo = Math.floor(Math.min(...all) / 0.05 + 1e-9) * 0.05, hi = Math.ceil(Math.max(...all) / 0.05 - 1e-9) * 0.05;
  if (hi - lo < 0.1) hi = lo + 0.1;
  if (hi > 1 && lo > 0.9) { hi = 1; lo = 0.9; }
  return { lo, hi, w };
}

/** Histogram ilorazu „zmierzona / prawdziwa droga" (płasko, ortho); znaczniki: pionowe linie z podpisem. */
export function histScene(values: readonly number[], title: string, markers: readonly HistMarker[], caption: string): SceneSpec {
  const { lo, hi, w } = histDomain(values, markers.map((k) => k.value));
  const bins = Math.round((hi - lo) / w);
  const counts = values.length ? binCounts(values, { min: lo, max: hi, bins }) : new Array<number>(bins).fill(0);
  const top = Math.max(5, ...counts);
  const yMax = Math.ceil(top / 5) * 5;
  const xOf = (v: number): number => HX0 + ((v - lo) / (hi - lo)) * (HX1 - HX0);
  const yOf = (c: number): number => HY0 + (c / yMax) * HH;
  const bw = (HX1 - HX0) / bins;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [HX0, HY0, 0], to: [HX1, HY0, 0], ticks: axisTicks([lo, hi], 5, (v) => fmtNum(v, 2)), title: 'zmierzona / prawdziwa droga' },
    { kind: 'axis', id: 'os-y', from: [HX0, HY0, 0], to: [HX0, HY0 + HH, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'liczba sesji' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: counts.map((c, i) => {
      const h = Math.max(0.001, yOf(c) - HY0);
      return { key: `b${i}`, pos: [HX0 + (i + 0.5) * bw, HY0 + h / 2, 0], size: [bw * 0.9, h, 0.1], color: 'orange', tags: ['zapis'],
        info: `${fmtNum(lo + i * w, 2)}–${fmtNum(lo + (i + 1) * w, 2)}: ${fmtInt(c)} sesji` };
    }) },
    { kind: 'lines', id: 'znaczniki', series: markers.map((k) => ({ key: k.key, points: [[xOf(k.value), HY0, 0.1], [xOf(k.value), HY0 + HH, 0.1]], color: k.color, width: 2, dashed: true })) },
    { kind: 'labels', id: 'hist-podpisy', items: [
      { key: 'tytul', pos: [(HX0 + HX1) / 2, HY0 + HH + 0.8, 0], text: title, style: 'title' },
      ...markers.map((k, i): LabelItem => ({ key: k.key, pos: [xOf(k.value) + (i % 2 === 0 ? 0.15 : -0.15), HY0 + HH - 0.4 - i * 0.7, 0.1], text: k.text, anchor: i % 2 === 0 ? 'left' : 'right', color: k.color, style: 'value' })),
    ] },
  ];
  return { camera: CAM_FLAT, actors, caption };
}
