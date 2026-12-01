/**
 * Lekcja 12.9 — budowa scen. Świat: x w prawo, y w górę, „do przodu” (na widok) = −z.
 *   • tarcza kierunków na podłodze wejścia na Taras (persp, obracana myszą): kąt kompasu → punkt [sin, −cos],
 *   • „kołowy dzwon” — krzywa von Misesa nad okręgiem (wysokość = gęstość),
 *   • sfera kierunków wokół głowy obserwatora w Arenie.
 * Kolory: niebieski = dane (gracze); pomarańczowy = zła średnia; accent (fioletowy) = średni kierunek i wypadkowa;
 * blueSoft = łuk odchylenia i krzywa von Misesa.
 * Podpisy w kadrze są nieliczne (skala kątów, nazwy tarcz); legendę niesie podpis pod sceną (caption).
 */
import { lerp, lerp3, phase as phaseOf } from '../../engine/anim';
import { fmtDeg, fmtFixed, fmtInt } from '../../engine/format';
import type { ActorSpec, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { toRadians, vonMisesPdf } from '../../stats/circular';
import { ARENA_YAW, ARENA_YAWS, TARAS, ZESTAW2, circStats, wrap360, type Circ } from './model';

// ───────────────────────────── drobne działania na wektorach ─────────────────────────────

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(a[0], a[1], a[2]));

/** Kierunek kompasu na podłodze: 0° = na widok (−z), 90° = w prawo (+x). */
export const dirOf = (deg: number): Vec3 => [Math.sin(toRadians(deg)), 0, -Math.cos(toRadians(deg))];
export const onDisc = (c: Vec3, r: number, deg: number, y = 0): Vec3 => add([c[0], y, c[2]], scale(dirOf(deg), r));

/** Strzałka: kreska i cztery skosy grotu (zawsze 9 punktów). */
export function arrow(key: string, from: Vec3, to: Vec3, color: Color, width: number, o: { opacity?: number; tags?: string[] } = {}): LineSeries {
  const d = sub(to, from);
  const len = Math.hypot(d[0], d[1], d[2]);
  const u: Vec3 = len > 1e-9 ? scale(d, 1 / len) : [0, 0, -1];
  const head = Math.min(0.34, 0.3 * len);
  const a = unit(cross(u, Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const b = cross(u, a);
  const back = sub(to, scale(u, head));
  const barb = (v: Vec3, s: number): Vec3 => add(back, scale(v, s * 0.4 * head));
  return { key, points: [from, to, barb(a, 1), to, barb(a, -1), to, barb(b, 1), to, barb(b, -1)], color, width, opacity: o.opacity, tags: o.tags };
}

/** Kierunek 0…360° z jednym miejscem po przecinku (liczby zależne od suwaków i ziarna). */
export function angFixed(x: number): string {
  if (!Number.isFinite(x)) return '—';
  const t = fmtFixed(wrap360(x), 1);
  return `${t === fmtFixed(360, 1) ? fmtFixed(0, 1) : t}°`;
}

/** Znacznik „to samo, co zero skali”: kąt przesunięty o `shift`, 0…360 w pełnych stopniach. */
const tickText = (phi: number, shift: number): string => `${fmtInt(wrap360(phi + shift))}°`;

// ───────────────────────────── tarcza ─────────────────────────────

export interface BlockOpts {
  /** Podpisy skali: wszystkie cztery strony, tylko „0° (widok)” albo żadne. */
  ticks?: 'all' | 'zero' | 'none';
  /** Zero skali leży o tyle stopni dalej (pułapka 1, piaskownica). */
  shift?: number;
  seam?: boolean;
  name?: string;
  value?: string;
  arc?: boolean;
  /** Kąt zwykłej średniej (pomarańczowa strzałka); null — bez niej. */
  naive?: number | null;
  mean?: boolean;
  /** Strzałki graczy rysowane (0…1 = długość względem promienia). */
  grow?: number;
  /** Gracze jako kropki na obrzeżu tarczy (piaskownica: do 500 punktów) zamiast strzałek. */
  dots?: boolean;
}

const C0: Vec3 = [0, 0, 0.6];

/** Podłoga, okrąg z podziałką, strzałki graczy, średnia strzałka, zwykła średnia, łuk odchylenia i podpisy jednej tarczy. */
export function discBlock(id: string, c: Vec3, r: number, angles: readonly number[], o: BlockOpts = {}): ActorSpec[] {
  const st: Circ = circStats(angles);
  const shift = o.shift ?? 0;
  const ring: Vec3[] = Array.from({ length: 73 }, (_, k) => onDisc(c, r, k * 5, 0.03));
  const spokes: LineSeries[] = [0, 90, 180, 270].map((phi) => ({ key: `p${phi}`, points: [onDisc(c, 0, phi, 0.03), onDisc(c, r, phi, 0.03)] as Vec3[], color: 'grid', width: 1, opacity: 0.6 }));
  const lines: LineSeries[] = [{ key: 'okrag', points: ring, color: 'grid', width: 1.5 }, ...spokes];
  if (o.seam) lines.push({ key: 'szew', points: [onDisc(c, 0, -shift, 0.04), onDisc(c, r * 1.08, -shift, 0.04)], color: 'ink', width: 2.5 });
  const grow = o.grow ?? 1;
  const from = add(c, [0, 0.05, 0]);
  const players: LineSeries[] = grow > 0 && !o.dots ? angles.map((a, i) => arrow(`a${i}`, from, add(from, scale(dirOf(a), r * grow)), 'blue', 2.5, { tags: ['gracze'] })) : [];
  const marks: LineSeries[] = [];
  if (o.naive !== undefined && o.naive !== null) marks.push(arrow('naiwna', from, add(from, scale(dirOf(o.naive), r)), 'orange', 3.5, { tags: ['zla'] }));
  if (o.mean && st.rbar > 0) marks.push(arrow('srednia', from, add(from, scale(dirOf(st.meanDeg), r * st.rbar)), 'accent', 4.5, { tags: ['srednia'] }));
  const arc: LineSeries[] = [];
  if (o.arc && st.rbar > 0) {
    arc.push({ key: 'luk', points: Array.from({ length: 41 }, (_, k) => onDisc(c, r * 1.1, st.meanDeg - st.sdDeg + (k * 2 * st.sdDeg) / 40, 0.04)), color: 'blueSoft', width: 7, tags: ['rozrzut'] });
  }
  const labels: LabelItem[] = [];
  const tickAt = (phi: number): void => {
    labels.push({ key: `t${phi}`, pos: onDisc(c, r * 1.2, phi, 0.05), text: phi === 0 ? `${tickText(phi, shift)} (widok)` : tickText(phi, shift), style: 'muted' });
  };
  if (o.ticks === 'all' || o.ticks === undefined) [0, 90, 180, 270].forEach(tickAt);
  else if (o.ticks === 'zero' && !o.name) tickAt(0);
  if (o.name) labels.push({ key: 'nazwa', pos: onDisc(c, r * 1.3, 0, 0.05), text: o.name, style: 'title', keepLit: true });
  if (o.value) labels.push({ key: 'wartosc', pos: onDisc(c, r * 1.3, 180, 0.05), text: o.value, style: 'normal', keepLit: true });
  const actors: ActorSpec[] = [
    { kind: 'plane', id: `${id}-podloga`, center: [c[0], c[1] - 0.02, c[2]], size: [r * 2.6, r * 2.6], normal: 'y', color: 'floor', opacity: 0.55, outline: true },
    { kind: 'lines', id: `${id}-tarcza`, series: lines },
    { kind: 'lines', id: `${id}-gracze`, series: players },
    { kind: 'lines', id: `${id}-znaczniki`, series: [...arc, ...marks] },
    { kind: 'labels', id: `${id}-opisy`, items: labels },
  ];
  if (o.dots) actors.push({ kind: 'blocks', id: `${id}-kropki`, shape: 'sphere', items: angles.map((a, i) => ({ key: `k${i}`, pos: onDisc(c, r, a, 0.1), size: 0.14, color: 'blue' as Color, opacity: 0.75, tags: ['gracze'] })) });
  return actors;
}

export const CAM_DISC: CameraSpec = { mode: 'persp', position: [0, 9.5, 8.6], target: [0, 0, 0.5], fov: 34, viewWidth: 9.8, orbit: true };
export const cameraShifted = (cam: CameraSpec, dx: number): CameraSpec => ({ ...cam, position: [cam.position[0] + dx, cam.position[1], cam.position[2]], target: [cam.target[0] + dx, cam.target[1], cam.target[2]] });

/** Tarcza z samymi strzałkami graczy (zadania) albo z dodatkowymi znacznikami. */
export function discScene(angles: readonly number[], o: BlockOpts & { caption: string; cam?: CameraSpec; overlays?: OverlaySpec[]; r?: number }): SceneSpec {
  return { camera: o.cam ?? CAM_DISC, actors: discBlock('t', C0, o.r ?? 2.4, angles, o), overlays: o.overlays, caption: o.caption };
}

// ───────────────────────────── krok 1: strzałki i łańcuch ─────────────────────────────

const C1: Vec3 = [0, 0, 1.4];
const R1 = 2.1;
/** Skala strzałek w łańcuchu (łańcuch z ośmiu strzałek ma ok. 5 jednostek). */
const UC = 0.5;
export const CAM1: CameraSpec = { mode: 'persp', position: [0, 10.5, 7.6], target: [0, 0, -0.3], fov: 34, viewWidth: 10.4, orbit: true };

export interface TarasOpts {
  /** Długość strzałek na tarczy 0…1 (0 — strzałek jeszcze nie ma). */
  grow: number;
  /** 0 — strzałki na tarczy, 1 — ułożone w łańcuch głowa do ogona. */
  chain: number;
  /** Krycie wypadkowej i jej długość w jednostkach sceny. */
  sum: number;
  sumLen: number;
  /** Krycie średniej strzałki i zwykłej średniej z panelu. */
  mean: number;
  naive: number;
  caption: string;
}

export function tarasScene(angles: readonly number[], o: TarasOpts): SceneSpec {
  const st = circStats(angles);
  const from = add(C1, [0, 0.05, 0]);
  const base = discBlock('t', C1, R1, angles, { grow: 0 });
  const players: LineSeries[] = [];
  let acc: Vec3 = [0, 0, 0];
  if (o.grow > 0) {
    angles.forEach((a, i) => {
      const d = dirOf(a);
      const start = lerp3(from, add(from, scale(acc, UC)), o.chain);
      const len = o.grow * lerp(R1, UC, o.chain);
      players.push(arrow(`a${i}`, start, add(start, scale(d, len)), 'blue', 2.5, { tags: ['gracze'] }));
      acc = add(acc, d);
    });
  }
  const marks: LineSeries[] = [];
  if (o.sum > 0.01) marks.push(arrow('wypadkowa', from, add(from, scale(dirOf(st.meanDeg), o.sumLen)), 'accent', 3, { opacity: o.sum, tags: ['wypadkowa'] }));
  if (o.naive > 0.01) marks.push(arrow('naiwna', from, add(from, scale(dirOf(st.plainMean), R1)), 'orange', 3.5, { opacity: o.naive, tags: ['zla'] }));
  if (o.mean > 0.01) marks.push(arrow('srednia', from, add(from, scale(dirOf(st.meanDeg), R1 * st.rbar)), 'accent', 4.5, { opacity: o.mean, tags: ['srednia'] }));
  const actors = base.map((a): ActorSpec => {
    if (a.kind !== 'lines') return a;
    return a.id === 't-gracze' ? { ...a, series: players } : a.id === 't-znaczniki' ? { ...a, series: marks } : a;
  });
  return { camera: CAM1, actors, caption: o.caption };
}

/** Obrazy kroku 1: przed (sama tarcza) i po (strzałki, średnia strzałka, zwykła średnia z panelu). */
export function tarasView(angles: readonly number[], phase: number, caption: string): SceneSpec {
  const done = phase >= 1;
  return tarasScene(angles, { grow: done ? 1 : 0, chain: 0, sum: 0, sumLen: 0, mean: done ? 1 : 0, naive: done ? 1 : 0, caption });
}

/** Klatka animacji kroku 1: strzałki rosną, ustawiają się w łańcuch, wypadkowa kurczy się do średniej strzałki. */
export function tarasFrame(angles: readonly number[], t: number, captionDone: string): SceneSpec {
  const st = circStats(angles);
  const grow = phaseOf(t, 0, 0.2);
  const away = phaseOf(t, 0.8, 1);
  return tarasScene(angles, {
    grow,
    chain: phaseOf(t, 0.2, 0.5) * (1 - away),
    sum: phaseOf(t, 0.5, 0.62) * (1 - phaseOf(t, 0.95, 1)),
    sumLen: lerp(st.len * UC, st.rbar * R1, away),
    mean: phaseOf(t, 0.95, 1),
    naive: phaseOf(t, 0.9, 1),
    caption: captionDone,
  });
}

// ───────────────────────────── krok 2: dwie tarcze z łukiem odchylenia ─────────────────────────────

export const CAM2: CameraSpec = { mode: 'persp', position: [0, 10.2, 8.6], target: [0, 0, 0.4], fov: 34, viewWidth: 15, orbit: true };

export function rozrzutScene(tarasName: string, drugiName: string, caption: string, valueText: (s: Circ) => string): SceneSpec {
  const a = circStats(TARAS);
  const b = circStats(ZESTAW2);
  const opts = { ticks: 'zero' as const, arc: true, mean: true };
  return {
    camera: CAM2,
    actors: [
      ...discBlock('d1', [-3.5, 0, 0.5], 2.2, TARAS, { ...opts, name: tarasName, value: valueText(a) }),
      ...discBlock('d2', [3.5, 0, 0.5], 2.2, ZESTAW2, { ...opts, name: drugiName, value: valueText(b) }),
    ],
    caption,
  };
}

// ───────────────────────────── krok 3: kołowy dzwon ─────────────────────────────

const C3: Vec3 = [0, 0, 0.3];
const R3 = 3.1;
const HEIGHT_PER_DENSITY = 0.95;
export const CAM3: CameraSpec = { mode: 'persp', position: [0, 9.2, 9.6], target: [0, 0.7, 0.3], fov: 34, viewWidth: 10.8, orbit: true };

/** Krzywa gęstości von Misesa nad okręgiem o promieniu R3: wysokość = gęstość × HEIGHT_PER_DENSITY. */
export function bellPoints(mu: number, kappa: number): Vec3[] {
  return Array.from({ length: 121 }, (_, k) => {
    const deg = k * 3;
    const p = onDisc(C3, R3, deg, 0.04);
    return [p[0], 0.04 + HEIGHT_PER_DENSITY * vonMisesPdf(toRadians(deg), toRadians(mu), kappa), p[2]] as Vec3;
  });
}
export const bellPeak = (mu: number, kappa: number): number => HEIGHT_PER_DENSITY * vonMisesPdf(toRadians(mu), toRadians(mu), kappa);

export function dzwonScene(mu: number, kappa: number, sim: readonly number[], caption: string): SceneSpec {
  const st = circStats(TARAS);
  const ticks: LabelItem[] = [0, 90, 180, 270].map((phi) => ({ key: `t${phi}`, pos: onDisc(C3, R3 + 0.55, phi, 0.05), text: phi === 0 ? '0° (widok)' : `${fmtInt(phi)}°`, style: 'muted' as const }));
  const from = add(C3, [0, 0.05, 0]);
  const dots = sim.map((a, i) => ({ key: `k${i}`, pos: onDisc(C3, R3, a, 0.12), size: 0.17, color: 'blue' as Color, opacity: 0.85, tags: ['kropki'] }));
  return {
    camera: CAM3,
    actors: [
      { kind: 'plane', id: 'podloga', center: [C3[0], -0.02, C3[2]], size: [R3 * 2.5, R3 * 2.5], normal: 'y', color: 'floor', opacity: 0.55, outline: true },
      { kind: 'lines', id: 'okrag', series: [{ key: 'okrag', points: Array.from({ length: 73 }, (_, k) => onDisc(C3, R3, k * 5, 0.03)), color: 'grid', width: 1.5 }, { key: 'tarcza', points: Array.from({ length: 73 }, (_, k) => onDisc(C3, 1.5, k * 5, 0.03)), color: 'grid', width: 1.5 }] },
      { kind: 'lines', id: 'gracze', series: TARAS.map((a, i) => arrow(`a${i}`, from, add(from, scale(dirOf(a), 1.5)), 'blue', 2, { opacity: 0.8, tags: ['gracze'] })) },
      { kind: 'lines', id: 'dzwon', series: [{ key: 'krzywa', points: bellPoints(mu, kappa), color: 'blueSoft', width: 5, tags: ['dzwon'] }, { key: 'slup', points: [onDisc(C3, R3, mu, 0.04), add(onDisc(C3, R3, mu, 0.04), [0, bellPeak(mu, kappa), 0])], color: 'accent', width: 3.5, tags: ['srednia'] }] },
      { kind: 'lines', id: 'srednia', series: [arrow('srednia', from, add(from, scale(dirOf(st.meanDeg), 1.5 * st.rbar)), 'accent', 4, { tags: ['srednia'] })] },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
      { kind: 'labels', id: 'skala', items: ticks },
    ],
    caption,
  };
}

// ───────────────────────────── krok 4: sfera kierunków ─────────────────────────────

const C4: Vec3 = [0, 3.2, 0];
const R4 = 3;
export const CAM4: CameraSpec = { mode: 'persp', position: [8.4, 7.4, 10.4], target: [0, 3.1, 0], fov: 34, viewWidth: 15.6, orbit: true };

/** Okrąg o środku c i promieniu r w płaszczyźnie prostopadłej do n. */
function circle(c: Vec3, n: Vec3, r: number, k = 48): Vec3[] {
  const a = unit(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const b = cross(unit(n), a);
  return Array.from({ length: k + 1 }, (_, i) => {
    const t = (2 * Math.PI * i) / k;
    return add(c, add(scale(a, r * Math.cos(t)), scale(b, r * Math.sin(t))));
  });
}

export interface SphereOpts {
  /** Strzałki graczy (kierunki jednostkowe); przy wielu punktach rysujemy same kropki. */
  arrows: boolean;
  naive?: Vec3 | null;
  mean?: Vec3 | null;
  rbar?: number;
  caption: string;
  overlays?: OverlaySpec[];
}

export function sphereScene(dirs: readonly Vec3[], o: SphereOpts): SceneSpec {
  const tip = (d: Vec3): Vec3 => add(C4, scale(d, R4));
  const grid: LineSeries[] = [{ key: 'rownik', points: circle(C4, [0, 1, 0], R4), color: 'grid', width: 1.5, opacity: 0.8 }];
  for (let i = 0; i < 4; i++) {
    const t = (i * Math.PI) / 4;
    grid.push({ key: `p${i}`, points: circle(C4, [Math.cos(t), 0, Math.sin(t)], R4), color: 'grid', width: 1, opacity: 0.5 });
  }
  const marks: LineSeries[] = [];
  if (o.naive) marks.push(arrow('naiwna', C4, tip(o.naive), 'orange', 5, { tags: ['zla'] }));
  if (o.arrows) dirs.forEach((d, i) => marks.push(arrow(`g${i}`, C4, tip(d), 'blue', 2.5, { tags: ['gracze'] })));
  if (o.mean) marks.push(arrow('srednia', C4, add(C4, scale(o.mean, R4 * (o.rbar ?? 1))), 'accent', 4.5, { tags: ['srednia'] }));
  const size = o.arrows ? 0.26 : 0.16;
  return {
    camera: CAM4,
    actors: [
      { kind: 'plane', id: 'podloga', center: [0, 0, 0], size: [12, 12], normal: 'y', color: 'floor', opacity: 0.5, outline: true },
      { kind: 'blocks', id: 'kula', shape: 'sphere', items: [{ key: 'kula', pos: C4, size: R4 * 2, color: 'blueSoft', opacity: 0.1 }] },
      { kind: 'lines', id: 'siatka', series: grid },
      { kind: 'lines', id: 'strzalki', series: marks },
      { kind: 'blocks', id: 'punkty', shape: 'sphere', items: dirs.map((d, i) => ({ key: `k${i}`, pos: tip(d), size, color: 'blue' as Color, opacity: o.arrows ? 1 : 0.75, tags: ['gracze'] })) },
      { kind: 'labels', id: 'opisy', items: [{ key: 'poziom', pos: add(C4, [R4 + 0.2, 0, 0]), text: 'poziom (0°)', style: 'muted', anchor: 'left' }] },
    ],
    overlays: o.overlays,
    caption: o.caption,
  };
}

/** Panel z kątami trzech graczy Areny i zwykłą średnią (krok 4). */
export function arenaTable(pitch: number): OverlaySpec {
  const naiveYaw = ARENA_YAW.plainMean;
  return {
    kind: 'table',
    id: 'gracze-areny',
    title: 'Kierunki graczy',
    columns: ['odchylenie', 'pochylenie'],
    rows: [
      ...ARENA_YAWS.map((y, i) => ({ header: `gracz ${i + 1}`, cells: [{ text: `${fmtInt(y)}°` }, { text: `${fmtInt(pitch)}°` }] })),
      { header: 'zwykła średnia', cells: [{ text: fmtDeg(naiveYaw, 1), tag: 'zla', strong: true }, { text: fmtDeg(pitch, 1), tag: 'zla', strong: true }] },
    ],
    placement: 'corner-left',
  };
}
