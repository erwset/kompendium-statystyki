/**
 * Lekcja 2.12 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena przestrzenna: sześć półprzezroczystych prostopadłościanów stref w szkieletowym obrysie 20 × 6 × 20 m,
 * podłoga, sondy jako małe kule (pomarańczowe — w badanym obszarze, niebieskie — w innej strefie,
 * szare i przezroczyste — poza strefami). Trzy kamery przestrzenne: z przodu i z góry, z góry (mapa)
 * i z boku (widać wysokości). Kroki 6–7 przenoszą kamerę na wykres lejka, który stoi daleko z prawej
 * strony tej samej sceny (stałe id aktorów we wszystkich krokach).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import { linearScale, logAxisTicks, logScale, axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, Vec3 } from '../../engine/types';
import {
  BOX,
  BOX_FLOOR,
  BOX_VOL,
  BOXES,
  CHECKS,
  FLOOR,
  HEIGHT,
  NAMES,
  N_MAX,
  N_MIN,
  RADIUS,
  SPEAKERS,
  VOL,
  ZONE_COUNT,
  ZONES_VOL,
  errReach,
  mapShare,
  pointAt,
  volShare,
  worldShare,
} from './model';

// ───────────────────────────── odmiany ─────────────────────────────

export const punktow = (n: number): string => fmtCount(n, 'punkt', 'punkty', 'punktów');
export const sond = (n: number): string => fmtCount(n, 'sonda', 'sondy', 'sond');
export const swiatow = (n: number): string => fmtCount(n, 'świat', 'światy', 'światów');
/** „1 punkt procentowy”, „2,6 punktu procentowego”, „5 punktów procentowych”. */
export function ppText(x: number, digits = 1): string {
  const text = fmtNum(x, digits);
  const shown = Number(text.replace(',', '.').replace(/\s/g, ''));
  return `${text} ${plural(shown, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')}`;
}
/** Dopełniacz: „poniżej 1 punktu procentowego”, „do 2,6 punktu procentowego”, „do 5 punktów procentowych”. */
export function ppGen(x: number, digits = 1): string {
  const text = fmtNum(x, digits);
  return `${text} ${text === '1' || text.includes(',') ? 'punktu procentowego' : 'punktów procentowych'}`;
}
/** Dopełniacz: „z 1 punktu”, „z 1 000 punktów”. */
export const punktowDop = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'punktu' : 'punktów'}`;
/** Miejscownik: „przy 1 punkcie”, „przy 1 000 punktach”. */
export const punktachMiejsc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'punkcie' : 'punktach'}`;
/** Udział jako ułamek z trzema miejscami („0,210”) — tak w tabelach i tekstach o objętości. */
export const share3 = (x: number): string => fmtFixed(x, 3);
/** Metry sześcienne. */
export const m3 = (x: number, d = 0): string => `${d === 0 ? fmtInt(x) : fmtFixed(x, d)} m³`;

// ───────────────────────────── kamery ─────────────────────────────

/** Widok domyślny: perspektywa z przodu i z góry, cała Stacja w kadrze. */
export const CAM_3D: CameraSpec = { mode: 'persp', position: [0, 17, 24], target: [0, 1.2, 0.6], fov: 40, viewWidth: 25 };
/** Z góry: mapa (kamera pionowo w dół, odrobinę przesunięta w stronę widza). */
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0, 64, 0.05], target: [0, 0, 0], fov: 22, viewWidth: 24, orbit: false };
/** Z boku (z przodu, na wysokości połowy obrysu): widać wysokości stref. */
export const CAM_SIDE: CameraSpec = { mode: 'persp', position: [0, 3, 70], target: [0, 3, 0], fov: 21, viewWidth: 24.5, orbit: false };
/** Krok 5: Arena z bliska. */
export const CAM_ARENA: CameraSpec = { mode: 'persp', position: [3, 12, 5], target: [3, 2.4, -7], fov: 40, viewWidth: 17 };

export type ViewKind = '3d' | 'top' | 'side';
export const camFor = (v: ViewKind): CameraSpec => (v === 'top' ? CAM_TOP : v === 'side' ? CAM_SIDE : CAM_3D);

// ───────────────────────────── Stacja ─────────────────────────────

/** Badany obszar: numer strefy, „dowolna strefa”, „zasięg głośników” albo nic. */
export type Target = number | 'any' | 'speakers' | null;

/** Czy strefa k jest badana (pomarańczowy prostopadłościan). */
const isTargetZone = (t: Target, k: number): boolean => t === k || t === 'any';

export function floorActor(): ActorSpec {
  const c: Vec3 = [(BOX.min[0] + BOX.max[0]) / 2, 0, (BOX.min[2] + BOX.max[2]) / 2];
  return { kind: 'plane', id: 'podloga', center: c, size: [BOX.max[0] - BOX.min[0], BOX.max[2] - BOX.min[2]], normal: 'y', color: 'floor', opacity: 0.6 };
}

/** Dwanaście krawędzi obrysu. */
export function outlineActor(): ActorSpec {
  const [x0, y0, z0] = BOX.min;
  const [x1, y1, z1] = BOX.max;
  const c: Vec3[] = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y0, z1],
    [x0, y0, z1],
    [x0, y1, z0],
    [x1, y1, z0],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  const edges: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const series: LineSeries[] = edges.map(([a, b], i) => ({ key: `e${i}`, points: [c[a], c[b]], color: 'ink', width: 1.5, opacity: 0.45, dashed: true, tags: ['obrys'] }));
  return { kind: 'lines', id: 'obrys', series };
}

/** Prostopadłościany stref; badane pomarańczowe, pozostałe niebieskie, wszystkie półprzezroczyste. */
export function zonesActor(t: Target, opacity = 1): ActorSpec {
  const items: BlockItem[] = BOXES.map((b, k) => ({
    key: `strefa-${k}`,
    pos: [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2],
    size: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]],
    color: isTargetZone(t, k) ? 'orangeSoft' : 'blueSoft',
    opacity: (isTargetZone(t, k) ? 0.3 : 0.13) * opacity,
    tags: ['strefy', `strefa-${k}`, ...(isTargetZone(t, k) ? ['badana'] : [])],
    info: `${NAMES[k]}: ${fmtInt(b.max[0] - b.min[0])} × ${fmtInt(b.max[1] - b.min[1])} × ${fmtInt(b.max[2] - b.min[2])} m = ${m3(VOL[k])}`,
  }));
  return { kind: 'blocks', id: 'strefy', shape: 'box', items };
}

/** Kule zasięgu głośników (krok 5, piaskownica). */
export function speakersActor(show: boolean, opacity = 1): ActorSpec {
  const items: BlockItem[] = show
    ? SPEAKERS.map((c, i) => ({ key: `kula-${i}`, pos: c, size: 2 * RADIUS, color: 'orangeSoft', opacity: 0.16 * opacity, tags: ['zasieg'], info: `zasięg głośnika ${i + 1}: kula o promieniu ${fmtInt(RADIUS)} m` }))
    : [];
  return { kind: 'blocks', id: 'glosniki', shape: 'sphere', items };
}

/** Jak pokazać sondę i: kolor (pomarańczowy / niebieski / szary) i etykieta logiczna. */
export type PointClass = 'traf' | 'inna' | 'poza';
export const CLASS_COLOR: Record<PointClass, Color> = { traf: 'orange', inna: 'blue', poza: 'muted' };

/** Średnica kulki-sondy: mniejsza, gdy sond jest dużo. */
export const pointSize = (n: number): number => (n <= 1 ? 0.45 : n <= 1200 ? 0.17 : n <= 4000 ? 0.12 : 0.085);

/**
 * Kulki-sondy (pierwsze `n` punktów). `cls(i)` — klasa punktu; `drop(i)` — o ile punkt wisi nad swoim miejscem
 * (animacja spadania), `fresh(i)` — czy punkt już wylądował i ma kolor (inaczej szary).
 */
export function pointItems(
  pts: ArrayLike<number>,
  n: number,
  cls: (i: number) => PointClass,
  anim?: { drop(i: number): number; landed(i: number): boolean },
): BlockItem[] {
  const size = pointSize(n);
  const out: BlockItem[] = [];
  for (let i = 0; i < n; i++) {
    const p = pointAt(pts, i);
    const landed = anim ? anim.landed(i) : true;
    const c = landed ? cls(i) : 'poza';
    out.push({
      key: i,
      pos: anim ? [p[0], p[1] + anim.drop(i), p[2]] : p,
      size,
      color: landed ? CLASS_COLOR[c] : 'neutral',
      opacity: !landed ? 0.6 : c === 'poza' ? 0.35 : 1,
      tags: [landed ? c : 'leci'],
    });
  }
  return out;
}

export const pointsActor = (items: BlockItem[]): ActorSpec => ({ kind: 'blocks', id: 'sondy', shape: 'sphere', items });

/** Środek górnej ściany strefy k (nad nią stoi podpis). */
const topOf = (k: number): Vec3 => {
  const b = BOXES[k];
  return [(b.min[0] + b.max[0]) / 2, b.max[1], (b.min[2] + b.max[2]) / 2];
};

/**
 * Podpisy nazw stref dla danego widoku. Z boku strefy zasłaniają się nawzajem, więc podpisane są tylko
 * strefy z listy `only` (domyślnie: wszystkie w widokach 3D i z góry, żadna z boku).
 */
export function zoneLabels(view: ViewKind, t: Target, only?: number[]): LabelItem[] {
  const ks = only ?? (view === 'side' ? [] : Array.from({ length: ZONE_COUNT }, (_, k) => k));
  return ks.map((k) => {
    const top = topOf(k);
    const color: Color = isTargetZone(t, k) ? 'orange' : 'ink';
    if (view === 'top') return { key: `nazwa-${k}`, pos: [top[0], top[1] + 0.05, top[2]], text: NAMES[k], style: 'muted', color, tags: [`strefa-${k}`] };
    // z boku: podpis na przedniej ścianie strefy, w połowie wysokości (nad strefami stoi podpis obrysu)
    if (view === 'side') return { key: `nazwa-${k}`, pos: [top[0], top[1] / 2 + BOXES[k].min[1] / 2, BOXES[k].max[2]], text: `${NAMES[k]}: ${fmtInt(HEIGHT[k])} m wysokości`, style: 'muted', color, tags: [`strefa-${k}`] };
    return { key: `nazwa-${k}`, pos: [top[0], top[1] + 0.2, top[2]], text: NAMES[k], style: 'muted', color, anchor: 'bottom', tags: [`strefa-${k}`] };
  });
}

/** Podpis wysokości obrysu w widoku z boku (przy lewej krawędzi). */
export function boxHeightLabel(): LabelItem {
  return { key: 'wys-obrysu', pos: [BOX.min[0], BOX.max[1] + 1.3, BOX.max[2]], text: `obrys: ${fmtInt(BOX.max[1] - BOX.min[1])} m wysokości`, style: 'muted', anchor: 'left', tags: ['obrys'] };
}

/** Podpis z liczbą przy przedniej krawędzi obrysu (widok 3D). */
export function frontLabel(key: string, text: string, color: Color = 'ink', tags: string[] = []): LabelItem {
  return { key, pos: [0, 0.05, BOX.max[2] + 1.6], text, style: 'value', color, tags };
}

// ───────────────────────────── tabele ─────────────────────────────

/** Tabela objętości: strefy, „poza strefami”, obrys; kolumny objętość i szansa. */
export function volumeTable(t: Target, placement: OverlaySpec['placement'] = 'corner-left'): OverlaySpec {
  const rows = BOXES.map((_, k) => ({
    header: NAMES[k],
    cells: [
      { text: fmtInt(VOL[k]), tag: `strefa-${k}` },
      { text: share3(volShare(k)), tag: `strefa-${k}`, strong: isTargetZone(t, k) },
    ],
  }));
  rows.push({ header: 'poza strefami', cells: [{ text: fmtInt(BOX_VOL - ZONES_VOL), tag: 'poza' }, { text: share3(1 - ZONES_VOL / BOX_VOL), tag: 'poza', strong: false }] });
  rows.push({ header: 'obrys', cells: [{ text: fmtInt(BOX_VOL), tag: 'obrys' }, { text: share3(1), tag: 'obrys', strong: false }] });
  return { kind: 'table', id: 'tabela', title: 'Objętość i szansa trafienia', columns: ['m³', 'szansa'], rows, placement };
}

/** Tabela „pole na mapie / objętość” dla wybranych stref. */
export function mapTable(ks: number[], placement: OverlaySpec['placement'] = 'corner-left'): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title: `Udział: mapa z góry (${fmtInt(BOX_FLOOR)} m²) i objętość (${fmtInt(BOX_VOL)} m³)`,
    columns: ['mapa', 'objętość'],
    rows: ks.map((k) => ({
      header: NAMES[k],
      cells: [
        { text: share3(mapShare(k)), tag: `strefa-${k}` },
        { text: share3(volShare(k)), tag: `strefa-${k}`, strong: true },
      ],
    })),
    placement,
  };
}

/** Pole na mapie każdej strefy (m²) — do tekstów. */
export const floorOf = (k: number): number => FLOOR[k];

// ───────────────────────────── wykres lejka (kroki 6–7, piaskownica) ─────────────────────────────

/** Prostokąt wykresu daleko z prawej strony sceny i zakres osi pionowej (częstość trafień). */
export const CH = { x0: 93.2, x1: 107.6, y0: -4.6, y1: 4.8, yDomain: [0.1, 0.32] as [number, number] };
export const CAM_CHART: CameraSpec = { mode: 'persp', position: [100.2, 0.2, 62], target: [100.2, 0.2, 0], fov: 22, viewWidth: 22.5, orbit: false };
export const chX = logScale([N_MIN, N_MAX], [CH.x0, CH.x1]);
export const chY = linearScale(CH.yDomain, [CH.y0, CH.y1]);
const clampY = (v: number): number => Math.min(CH.yDomain[1], Math.max(CH.yDomain[0], v));

export interface ChartOptions {
  worlds: Int32Array;
  count: number;
  p: number;
  /** Pionowe kreski pomiaru (liczby punktów z CHECKS) z podpisami. */
  marks: Array<{ n: number; label: string }>;
  /** Pas wokół prawdy: zasięg (ułamek) albo nic; 'teoria' — krzywe prawda ± zasięg błędu dla każdego n. */
  band: number | null;
  theory: boolean;
  /** Ile pierwszych miejsc pomiaru narysować (animacja). */
  upTo?: number;
  /** Krycie całego wykresu (przejście). */
  opacity?: number;
}

export function chartActors(o: ChartOptions): ActorSpec[] {
  const op = o.opacity ?? 1;
  const upTo = o.upTo ?? CHECKS.length;
  const series: LineSeries[] = [];
  for (let w = 0; w < o.count; w++) {
    const points: Vec3[] = [];
    for (let c = 0; c < CHECKS.length; c++) {
      const cc = Math.min(c, upTo - 1);
      points.push([chX(CHECKS[cc]), chY(clampY(worldShare(o.worlds, w, cc))), 0.02 * (w % 5)]);
    }
    series.push({ key: `swiat-${w}`, points, color: 'blue', width: w === 0 ? 2.2 : 1.3, opacity: (w === 0 ? 0.95 : 0.5) * op, tags: ['swiaty'] });
  }
  series.push({
    key: 'prawda',
    points: [
      [CH.x0, chY(o.p), 0.2],
      [CH.x1, chY(o.p), 0.2],
    ],
    color: 'accent',
    width: 2.5,
    opacity: op,
    tags: ['prawda'],
  });
  const theoryPts = (sign: number): Vec3[] => CHECKS.map((n) => [chX(n), chY(clampY(o.p + sign * errReach(o.p, n))), 0.25]);
  series.push({ key: 'teoria-gora', points: theoryPts(1), color: 'ink', width: 1.5, dashed: true, opacity: o.theory ? 0.75 * op : 0, tags: ['zasieg'] });
  series.push({ key: 'teoria-dol', points: theoryPts(-1), color: 'ink', width: 1.5, dashed: true, opacity: o.theory ? 0.75 * op : 0, tags: ['zasieg'] });
  const dots: BlockItem[] = [];
  const labels: LabelItem[] = [
    { key: 'prawda', pos: [CH.x1 - 0.1, chY(o.p) - 0.35, 0.3], text: `prawda: ${fmtNum(o.p, 3)}`, style: 'muted', color: 'accent', anchor: 'right', tags: ['prawda'], opacity: op },
  ];
  o.marks.forEach((m, j) => {
    const c = CHECKS.indexOf(m.n);
    const x = chX(m.n);
    series.push({
      key: `kreska-${j}`,
      points: [
        [x, CH.y0, 0.3],
        [x, CH.y1, 0.3],
      ],
      color: 'neutral',
      width: 2,
      opacity: op,
      tags: [`pomiar-${j}`],
    });
    labels.push({ key: `kreska-${j}`, pos: [x, CH.y1 + 1.8 + 0.85 * j, 0.3], text: m.label, style: 'muted', anchor: 'bottom', tags: [`pomiar-${j}`], opacity: op, keepLit: true });
    if (c < 0 || c >= upTo) return;
    const reach = o.band ?? errReach(o.p, m.n);
    for (let w = 0; w < o.count; w++) {
      const s = worldShare(o.worlds, w, c);
      const inside = Math.abs(o.worlds[w * CHECKS.length + c] - o.p * m.n) <= reach * m.n + 1e-9;
      dots.push({ key: `${j}-${w}`, pos: [x, chY(clampY(s)), 0.4], size: 0.26, color: inside ? 'blue' : 'orange', opacity: op, tags: [inside ? 'w-pasie' : 'poza-pasem', `pomiar-${j}`], info: `świat ${w + 1}: ${fmtFixed(s, 3)}` });
    }
  });
  if (o.band !== null) labels.push({ key: 'pas', pos: [CH.x0 + 0.2, chY(o.p + o.band) + 0.3, 0.3], text: `pas ${fmtNum(o.p, 3)} ± ${fmtNum(o.band, 3)}`, style: 'muted', color: 'accent', anchor: 'left', tags: ['pas'], opacity: op });
  const bandH = o.band === null ? 0.001 : chY(o.p + o.band) - chY(o.p - o.band);
  return [
    { kind: 'axis', id: 'os-x', from: [CH.x0, CH.y0, 0], to: [CH.x1, CH.y0, 0], ticks: logAxisTicks([N_MIN, N_MAX], 3, fmtInt), title: 'liczba punktów (skala logarytmiczna)', opacity: op },
    {
      kind: 'axis',
      id: 'os-y',
      from: [CH.x0, CH.y0, 0],
      to: [CH.x0, CH.y1, 0],
      ticks: axisTicks(CH.yDomain, 5, (v) => fmtFixed(v, 2)),
      title: 'częstość trafień w Arenę',
      tickDir: [-1, 0, 0],
      grid: { dir: [1, 0, 0], length: CH.x1 - CH.x0 },
      opacity: op,
    },
    { kind: 'plane', id: 'pas', center: [(CH.x0 + CH.x1) / 2, chY(o.p), -0.05], size: [CH.x1 - CH.x0, bandH], normal: 'z', color: 'accent', opacity: o.band === null ? 0 : 0.16 * op, tags: ['pas'] },
    { kind: 'lines', id: 'linie', series },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'wykres-podpisy', items: labels },
  ];
}
