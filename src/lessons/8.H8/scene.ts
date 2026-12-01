/**
 * Lekcja 8.H8 — scena. Kamera szablonu karty jest ortograficzna, więc „widok 3D” robimy sami (jak w 8.H7): sfera kierunków
 * rzutowana z obracanego punktu widzenia (azymut `az`, stałe wzniesienie kamery). Strzałki, groty i łańcuch strzałek to
 * rzut jednej i tej samej funkcji `proj`, więc obrót kamery w kroku „wypadkowa” jest spójny.
 *   pas górny:   sfera z 30 strzałkami (dane), tablica jako szary znacznik, łańcuch kopii strzałek (suma), druga sfera z losowymi strzałkami;
 *   pas środkowy: odczyt „przednia połowa”, demonstracja 170° / −170°, skala R̄, histogram R̄ losowych zestawów.
 * Piaskownica ma prawdziwą scenę 3D (kamera perspektywiczna, obracana myszą); pułapki i zadania — widok z góry (płaski).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { ease, lerp, phase } from '../../engine/anim';
import { binCounts } from '../../engine/scales';
import { BANDS, flatCamera, valueAxis } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { BOARD, DEMO_YAW, N, RANDOM_SETS, boardVector, countFront, lessonData, summarize, unitOf, yawOf, type RandomWorld, type Summary, type Vec } from './model';

export const LESSON = lessonData();
export const S = summarize(LESSON.vectors);

const TOP = BANDS.top;
const MID = BANDS.middle;
const EL = (22 * Math.PI) / 180;
export const AZ0 = (-30 * Math.PI) / 180;
export const AZ1 = (-70 * Math.PI) / 180;
const RS = 1.9;
const CY = (TOP.y0 + TOP.y1) / 2 - 0.1;
const C1: [number, number] = [TOP.x0 + 2.6, CY];
const C2: [number, number] = [TOP.x0 + 8.1, CY];
/** Początek łańcucha strzałek i skala jednej strzałki w łańcuchu. */
const CHAIN0: [number, number] = [TOP.x0 + 6.2, CY - 1.2];
const CHAIN_K = 0.4;
const Z_GRID = 0, Z_ARROW = 0.2, Z_TIP = 0.3, Z_SUM = 0.6;

const cs = (a: number): number => Math.cos(a);
const sn = (a: number): number => Math.sin(a);

/** Rzut strzałki (x w prawo, y w górę, z do widza) na ekran: (w prawo, w górę) oraz głębokość (dodatnia = do widza). */
export function proj(v: readonly number[], az: number): { x: number; y: number; d: number } {
  const xr = v[0] * cs(az) + v[2] * sn(az);
  const zr = -v[0] * sn(az) + v[2] * cs(az);
  return { x: xr, y: v[1] * cs(EL) - zr * sn(EL), d: zr * cs(EL) + v[1] * sn(EL) };
}

/** Słowny opis kierunku z dwóch kątów: „7° w prawo i 20° w górę”. */
export function dirParts(yaw: number, pitch: number): { side: string; vert: string } {
  const y = Math.round(Math.abs(yaw)), p = Math.round(Math.abs(pitch));
  return {
    side: y === 0 ? 'na wprost' : y === 180 ? 'do tyłu' : `${fmtInt(y)}° w ${yaw > 0 ? 'lewo' : 'prawo'}`,
    vert: p === 0 ? 'na poziomie oczu' : `${fmtInt(p)}° w ${pitch > 0 ? 'górę' : 'dół'}`,
  };
}
export function dirText(yaw: number, pitch: number): string {
  const { side, vert } = dirParts(yaw, pitch);
  return `${side} i ${vert}`;
}

export type Pane = 'odczyt' | 'katy' | 'skala' | 'hist';
export interface Look {
  az: number;
  /** Postęp układania łańcucha 0…1 (kolejne kopie strzałek wyruszają jedna po drugiej). */
  chainT: number;
  /** Krycie łańcucha i jego sumy; wypadkowa łańcucha; krótka strzałka R̄ przy sferze danych; druga sfera. */
  chainOn: number;
  sum: number;
  mean: number;
  random: number;
  panes: Record<Pane, number>;
}
export const onlyPane = (p: Pane): Record<Pane, number> => ({ odczyt: p === 'odczyt' ? 1 : 0, katy: p === 'katy' ? 1 : 0, skala: p === 'skala' ? 1 : 0, hist: p === 'hist' ? 1 : 0 });
export const LOOK0: Look = { az: AZ0, chainT: 0, chainOn: 0, sum: 0, mean: 0, random: 0, panes: onlyPane('odczyt') };

const circle = (cx: number, cy: number, r: number, z = 0, n = 49): Vec3[] => Array.from({ length: n }, (_, i) => [cx + r * cs((2 * Math.PI * i) / (n - 1)), cy + r * sn((2 * Math.PI * i) / (n - 1)), z]);

/** Trzy wielkie koła sfery (poziome i dwa pionowe) oraz zarys. */
function sphereLines(prefix: string, c: [number, number], r: number, az: number, opacity: number): LineSeries[] {
  const ring = (f: (t: number) => Vec): Vec3[] =>
    Array.from({ length: 49 }, (_, i) => {
      const p = proj(f((2 * Math.PI * i) / 48), az);
      return [c[0] + r * p.x, c[1] + r * p.y, Z_GRID];
    });
  return [
    { key: `${prefix}o`, points: circle(c[0], c[1], r, Z_GRID), color: 'grid', width: 2, opacity },
    { key: `${prefix}r`, points: ring((t) => [cs(t), 0, sn(t)]), color: 'grid', width: 1, opacity },
    { key: `${prefix}a`, points: ring((t) => [0, cs(t), sn(t)]), color: 'grid', width: 1, opacity },
    { key: `${prefix}b`, points: ring((t) => [cs(t), sn(t), 0]), color: 'grid', width: 1, opacity },
  ];
}

/** Strzałki ze środka sfery i ich groty (kulki na sferze). Dalsza strona sfery jest przygaszona. */
function arrowActors(prefix: string, vs: readonly Vec[], c: [number, number], r: number, az: number, color: Color, opacity: number, tag: string, info?: (i: number) => string): ActorSpec[] {
  const series: LineSeries[] = [];
  const tips: BlockItem[] = [];
  vs.forEach((v, i) => {
    const p = proj(v, az);
    const o = opacity * (p.d >= 0 ? 1 : 0.55);
    series.push({ key: `${prefix}${i}`, points: [[c[0], c[1], Z_ARROW], [c[0] + r * p.x, c[1] + r * p.y, Z_ARROW]], color, width: 2, opacity: o, tags: [tag] });
    const item: BlockItem = { key: `${prefix}g${i}`, pos: [c[0] + r * p.x, c[1] + r * p.y, Z_TIP + 0.01 * p.d], size: 0.17, color, opacity: o, tags: [tag] };
    if (info) item.info = info(i);
    tips.push(item);
  });
  return [
    { kind: 'lines', id: `${prefix}-strzalki`, series },
    { kind: 'blocks', id: `${prefix}-groty`, shape: 'sphere', items: tips },
  ];
}

const label = (key: string, pos: [number, number], text: string, o: Partial<LabelItem> = {}): LabelItem => ({ key, pos: [pos[0], pos[1], 0.9], text, ...o });

/** Obraz kroków: pas górny i środkowy (szablon dokłada świat bez efektu pod spodem). */
export function keyImage(look: Look, rw: RandomWorld): ActorSpec[] {
  const { az } = look;
  const actors: ActorSpec[] = [];

  // ── sfera danych: siatka, strzałki, tablica, krótka strzałka R̄
  actors.push({ kind: 'lines', id: 'sfera', series: sphereLines('s', C1, RS, az, 1) });
  actors.push(...arrowActors('d', LESSON.vectors, C1, RS, az, 'blue', 1, 'kierunki', (i) => `gracz ${i + 1}: ${dirText(LESSON.degrees[i][0], LESSON.degrees[i][1])}`));
  const bp = proj(boardVector(), az);
  actors.push({ kind: 'blocks', id: 'tablica', shape: 'box', items: [{ key: 't', pos: [C1[0] + RS * bp.x, C1[1] + RS * bp.y, Z_TIP + 0.05], size: [0.62, 0.38, 0.06], color: 'neutral', tags: ['tablica'], info: `tablica wyników: ${dirText(BOARD.yaw, BOARD.pitch)}` }] });
  const mp = proj(S.meanVector, az);
  actors.push({ kind: 'lines', id: 'srednia', series: [{ key: 'm', points: [[C1[0], C1[1], Z_SUM], [C1[0] + RS * S.rbar * mp.x, C1[1] + RS * S.rbar * mp.y, Z_SUM]], color: 'accent', width: 6, opacity: look.mean, tags: ['wypadkowa'] }] });
  actors.push({ kind: 'blocks', id: 'srednia-grot', shape: 'sphere', items: [{ key: 'm', pos: [C1[0] + RS * S.rbar * mp.x, C1[1] + RS * S.rbar * mp.y, Z_SUM + 0.01], size: 0.26, color: 'accent', opacity: look.mean, tags: ['wypadkowa'] }] });

  // ── łańcuch kopii strzałek (suma składowa po składowej)
  const tails: Array<[number, number]> = [CHAIN0];
  const pr = LESSON.vectors.map((v) => proj(v, az));
  pr.forEach((p, i) => tails.push([tails[i][0] + CHAIN_K * p.x, tails[i][1] + CHAIN_K * p.y]));
  const chain: LineSeries[] = pr.map((p, i) => {
    const t = ease(phase(look.chainT, 0.15 + (0.5 * i) / (N - 1), 0.35 + (0.5 * i) / (N - 1)));
    const tail: [number, number] = [lerp(C1[0], tails[i][0], t), lerp(C1[1], tails[i][1], t)];
    const k = lerp(RS, CHAIN_K, t);
    return { key: `c${i}`, points: [[tail[0], tail[1], Z_ARROW], [tail[0] + k * p.x, tail[1] + k * p.y, Z_ARROW]], color: 'blue', width: 3, opacity: t > 0 ? look.chainOn : 0, tags: ['lancuch'] };
  });
  actors.push({ kind: 'lines', id: 'lancuch', series: chain });
  const end = tails[N];
  actors.push({ kind: 'lines', id: 'suma', series: [{ key: 's', points: [[CHAIN0[0], CHAIN0[1], Z_SUM], [end[0], end[1], Z_SUM]], color: 'accent', width: 5, opacity: look.sum * look.chainOn, tags: ['wypadkowa'] }] });
  actors.push({ kind: 'blocks', id: 'suma-grot', shape: 'sphere', items: [{ key: 's', pos: [end[0], end[1], Z_SUM + 0.01], size: 0.24, color: 'accent', opacity: look.sum * look.chainOn, tags: ['wypadkowa'] }] });

  // ── druga sfera: losowe kierunki
  actors.push({ kind: 'lines', id: 'sfera2', series: sphereLines('q', C2, RS, az, look.random) });
  actors.push(...arrowActors('r', rw.example, C2, RS, az, 'blueSoft', look.random, 'losowe'));
  const rp = proj(summarize(rw.example).meanVector, az);
  const rr = rw.exampleRbar;
  actors.push({ kind: 'lines', id: 'losowa-wypadkowa', series: [{ key: 'm', points: [[C2[0], C2[1], Z_SUM], [C2[0] + RS * rr * rp.x, C2[1] + RS * rr * rp.y, Z_SUM]], color: 'accent', width: 4, opacity: look.random, tags: ['wypadkowa'] }] });

  // ── podpisy pasa górnego
  const top: LabelItem[] = [
    label('tablica', [C1[0] + RS * bp.x, C1[1] + RS * bp.y + 0.3], 'tablica', { style: 'muted', anchor: 'bottom', tags: ['tablica'] }),
    label('r1', [C1[0], TOP.y0 + 0.35], `R̄ = ${fmtFixed(S.rbar, 3)}`, { style: 'value', color: 'accent', anchor: 'center', opacity: look.mean, tags: ['wypadkowa'] }),
    label('suma', [CHAIN0[0] - 0.8, TOP.y1 - 0.45], `suma strzałek: ${fmtFixed(S.length, 2)}`, { style: 'value', color: 'accent', anchor: 'left', opacity: look.sum * look.chainOn, tags: ['wypadkowa'] }),
    label('r2', [C2[0], TOP.y0 + 0.35], `losowe: R̄ = ${fmtFixed(rr, 2)}`, { style: 'value', color: 'ink', anchor: 'center', opacity: look.random, tags: ['losowe'] }),
  ];
  actors.push({ kind: 'labels', id: 'podpisy', items: top });
  actors.push(...midActors(look, rw));
  return actors;
}

// ───────────────────────────── pas środkowy ─────────────────────────────

const MIDY = (MID.y0 + MID.y1) / 2;
const AXIS_Y = MID.y0 + 0.9;
const HIST_BINS = 50;

function midActors(look: Look, rw: RandomWorld): ActorSpec[] {
  const out: ActorSpec[] = [];
  const o = look.panes;
  const front = countFront(LESSON.vectors);

  // odczyt: 30 pól, tyle zapełnionych, ilu graczy patrzy w przednią połowę
  out.push({
    kind: 'blocks', id: 'odczyt-pola', shape: 'box',
    items: Array.from({ length: N }, (_, i) => ({ key: `f${i}`, pos: [MID.x0 + 0.3 + i * 0.38, MIDY - 0.1, 0] as Vec3, size: 0.3, color: (i < front ? 'blue' : 'neutral') as Color, opacity: o.odczyt, tags: ['odczyt'] })),
  });
  out.push({ kind: 'labels', id: 'odczyt-podpisy', items: [label('t', [MID.x0 + 0.1, MIDY + 0.75], `${fmtInt(front)} z ${fmtInt(N)} patrzy w przednią połowę`, { style: 'value', color: 'neutral', anchor: 'left', opacity: o.odczyt, tags: ['odczyt'] })] });

  // dwóch graczy: 170° w lewo i 170° w prawo
  const R = 1.1;
  const cx = MID.x0 + 1.5;
  const cyk = MIDY - 0.2;
  const topV = (yaw: number, len = 1): Vec3 => [cx + R * len * -sn((yaw * Math.PI) / 180), cyk + R * len * cs((yaw * Math.PI) / 180), 0.3];
  const mid = (unitOf(DEMO_YAW, 0)[2] + unitOf(-DEMO_YAW, 0)[2]) / 2; // składowa „na wprost” średniej strzałek: ujemna = do tyłu
  const arrow = (key: string, to: Vec3, color: Color, extra: Partial<LineSeries> = {}): LineSeries => ({ key, points: [[cx, cyk, 0.3], to], color, width: 3, opacity: o.katy, tags: ['katy'], ...extra });
  out.push({
    kind: 'lines', id: 'katy-linie',
    series: [
      { key: 'kolo', points: circle(cx, cyk, R, 0.1), color: 'grid', width: 1, opacity: o.katy },
      arrow('g1', topV(DEMO_YAW), 'blue'),
      arrow('g2', topV(-DEMO_YAW), 'blue'),
      arrow('nai', topV(0), 'neutral', { dashed: true }),
      arrow('sr', [cx, cyk - R * mid, 0.5], 'accent', { width: 5 }),
    ],
  });
  const kl = (key: string, k: number, text: string, color: Color): LabelItem => label(key, [MID.x0 + 3.1, MID.y1 - 0.35 - k * 0.68], text, { style: 'normal', color, anchor: 'left', opacity: o.katy, tags: ['katy'] });
  out.push({
    kind: 'labels', id: 'katy-podpisy',
    items: [
      label('wprost', [cx, cyk + R + 0.3], 'na wprost', { style: 'muted', anchor: 'bottom', opacity: o.katy, tags: ['katy'] }),
      kl('k1', 0, `gracz 1: ${fmtInt(DEMO_YAW)}° w lewo`, 'blue'),
      kl('k2', 1, `gracz 2: ${fmtInt(DEMO_YAW)}° w prawo`, 'blue'),
      kl('k3', 2, 'średnia kątów: 0° (na wprost)', 'neutral'),
      kl('k4', 3, 'średnia strzałek: 180° (do tyłu)', 'accent'),
    ],
  });

  // skala R̄ i histogram losowych zestawów (wspólna oś 0…1)
  const x = (v: number): number => MID.x0 + 0.4 + (MID.x1 - MID.x0 - 0.8) * v;
  const scale = o.skala + o.hist > 0 ? 1 : 0;
  out.push({ ...valueAxis('skala-os', [0, 1], MID.x0 + 0.4, MID.x1 - 0.4, AXIS_Y, '', (v) => fmtNum(v, 1)), opacity: Math.max(o.skala, o.hist) });
  const counts = binCounts(rw.rbars, { min: 0, max: 1, bins: HIST_BINS });
  const peak = Math.max(1, ...counts);
  const hTop = MID.y1 - 0.5;
  const w = ((MID.x1 - MID.x0 - 0.8) / HIST_BINS) * 0.92;
  out.push({
    kind: 'blocks', id: 'hist', shape: 'box',
    items: counts.map((c, i) => {
      const hh = Math.max(0.001, (c / peak) * (hTop - AXIS_Y) * 0.92);
      return { key: `h${i}`, pos: [x((i + 0.5) / HIST_BINS), AXIS_Y + hh / 2, 0], size: [w, hh, 0.02] as Vec3, color: 'blueSoft' as Color, opacity: c > 0 ? o.hist * 0.9 : 0, tags: ['losowe'] };
    }),
  });
  const obsTop = AXIS_Y + 0.9 + (hTop - AXIS_Y - 0.9) * o.hist;
  out.push({
    kind: 'lines', id: 'znak',
    series: [
      { key: 'obs', points: [[x(S.rbar), AXIS_Y, 0.1], [x(S.rbar), obsTop, 0.1]], color: 'accent', width: 3, opacity: scale, tags: ['wynik'] },
      { key: 'q95', points: [[x(rw.q95), AXIS_Y, 0.1], [x(rw.q95), AXIS_Y + 0.55, 0.1]], color: 'ink', width: 2, dashed: true, opacity: o.hist, tags: ['losowe'] },
    ],
  });
  const sl = (key: string, k: number, text: string, extra: Partial<LabelItem>): LabelItem => label(key, [x(S.rbar) + 0.35, MID.y1 - 0.4 - k * 0.66], text, { anchor: 'left', opacity: o.hist, ...extra });
  out.push({
    kind: 'labels', id: 'skala-podpisy',
    items: [
      label('s0', [MID.x0 + 0.1, MID.y1 - 0.3], '0 — strzałki się znoszą', { style: 'normal', color: 'neutral', anchor: 'left', opacity: o.skala }),
      label('s1', [MID.x1 - 0.1, AXIS_Y + 0.5], '1 — wszystkie w jedną stronę', { style: 'normal', color: 'neutral', anchor: 'right', opacity: o.skala }),
      label('sobs', [x(S.rbar) + 0.15, AXIS_Y + 1.3], `R̄ = ${fmtFixed(S.rbar, 3)}`, { style: 'value', color: 'accent', anchor: 'left', opacity: o.skala, tags: ['wynik'] }),
      sl('h1', 0, `dane: R̄ = ${fmtFixed(S.rbar, 3)}`, { style: 'value', color: 'accent', tags: ['wynik'] }),
      sl('h2', 1, `${fmtInt(RANDOM_SETS)} losowych zestawów:`, { style: 'normal', color: 'neutral', tags: ['losowe'] }),
      sl('h3', 2, `średnio ${fmtFixed(rw.mean, 2)}, 95% poniżej ${fmtFixed(rw.q95, 2)}`, { style: 'normal', color: 'neutral', tags: ['losowe'] }),
    ],
  });
  return out;
}

// ───────────────────────────── piaskownica: prawdziwe 3D ─────────────────────────────

const R3 = 3;
export function sandboxCamera(): CameraSpec {
  return { mode: 'persp', position: [0, 4.6, 9.2], target: [0, 0, 0], fov: 40, viewWidth: 9, orbit: true };
}
/** Ile strzałek rysujemy w piaskownicy (liczby i wynik liczone ze wszystkich). */
export const SHOWN_ARROWS = 150;

export interface SandboxView {
  vs: readonly Vec[];
  s: Summary;
  boardPitch: number;
  /** Poziomy kierunek średni wersji 2D w stopniach (dodatni = w lewo) i jej R̄, gdy włączona. */
  flat: { yaw: number; rbar: number } | null;
}

const ringPts = (f: (t: number) => Vec3): Vec3[] => Array.from({ length: 65 }, (_, i) => f((2 * Math.PI * i) / 64));

export function sandboxActors(v: SandboxView): ActorSpec[] {
  const shown = v.vs.slice(0, SHOWN_ARROWS);
  const P = (u: readonly number[], k = R3): Vec3 => [k * u[0], k * u[1], k * u[2]];
  const grid: LineSeries[] = [
    { key: 'r', points: ringPts((t) => [R3 * cs(t), 0, R3 * sn(t)]), color: 'grid', width: 2 },
    { key: 'a', points: ringPts((t) => [0, R3 * cs(t), R3 * sn(t)]), color: 'grid', width: 1 },
    { key: 'b', points: ringPts((t) => [R3 * cs(t), R3 * sn(t), 0]), color: 'grid', width: 1 },
  ];
  const bv = boardVector(v.boardPitch);
  const lines: LineSeries[] = shown.map((u, i) => ({ key: `a${i}`, points: [[0, 0, 0], P(u)], color: 'blue', width: 2, opacity: 0.8 }));
  const tips: BlockItem[] = shown.map((u, i) => ({ key: `g${i}`, pos: P(u), size: 0.16, color: 'blue', info: `kierunek ${i + 1}: ${dirText(yawOf(u), (Math.asin(u[1]) * 180) / Math.PI)}` }));
  tips.push({ key: 'tablica', pos: P(bv), size: 0.5, color: 'neutral', info: 'tablica wyników' });
  const sumLen = v.s.rbar * R3;
  lines.push({ key: 'wyp', points: [[0, 0, 0], P(v.s.meanVector, sumLen)], color: 'accent', width: 6 });
  tips.push({ key: 'wyp-grot', pos: P(v.s.meanVector, sumLen), size: 0.3, color: 'accent', info: `wypadkowa: R̄ = ${fmtFixed(v.s.rbar, 3)}` });
  if (v.flat) {
    const a = (v.flat.yaw * Math.PI) / 180;
    const tip: Vec3 = [-sn(a) * v.flat.rbar * R3, 0, -cs(a) * v.flat.rbar * R3];
    lines.push({ key: 'poziom', points: [[0, 0, 0], tip], color: 'orange', width: 5 });
  }
  const labels: LabelItem[] = [{ key: 'tablica', pos: [bv[0] * R3, bv[1] * R3 + 0.55, bv[2] * R3], text: 'tablica', style: 'muted', anchor: 'bottom' }];
  return [
    { kind: 'lines', id: 'sfera', series: grid },
    { kind: 'lines', id: 'strzalki', series: lines },
    { kind: 'blocks', id: 'groty', shape: 'sphere', items: tips },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}

// ───────────────────────────── widoki płaskie: pułapki i zadania ─────────────────────────────

export const PLAN_CAM = flatCamera(22, 12, [0, 0, 0]);
export interface PlanSpec {
  vs: readonly Vec[];
  /** Kolor strzałki o numerze i (domyślnie niebieski). */
  colorOf?: (i: number) => Color;
  /** Środek i promień koła na scenie. */
  at: { cx: number; cy: number; r: number };
  front: string;
  back: string;
  /** Wypadkowa (średnie składowe x i z) liczona z wszystkich kierunków, gdy rysujemy tylko część strzałek. */
  resultant?: readonly [number, number];
  /** Rzut „cienia” na podłogę (strzałki skrócone o cosinus kąta w pionie) zamiast samych kierunków poziomych. */
  shadow?: boolean;
}

/** Widok z góry: „na wprost” u góry ekranu, x w prawo; strzałki ze środka koła, wypadkowa pogrubiona. */
export function planActors(id: string, p: PlanSpec): ActorSpec[] {
  const { cx, cy, r } = p.at;
  const flat = (u: readonly number[]): [number, number] => {
    const l = p.shadow ? 1 : Math.hypot(u[0], u[2]) || 1;
    return [u[0] / l, u[2] / l];
  };
  const flats = p.vs.map(flat);
  const lines: LineSeries[] = flats.map(([x, z], i) => ({ key: `${id}a${i}`, points: [[cx, cy, 0.2], [cx + r * x, cy - r * z, 0.2]], color: p.colorOf ? p.colorOf(i) : 'blue', width: 2, opacity: 0.85, tags: ['kierunki'] }));
  const sx = p.resultant ? p.resultant[0] : flats.reduce((a, f) => a + f[0], 0) / Math.max(1, flats.length);
  const sz = p.resultant ? p.resultant[1] : flats.reduce((a, f) => a + f[1], 0) / Math.max(1, flats.length);
  lines.push({ key: `${id}wyp`, points: [[cx, cy, 0.6], [cx + r * sx, cy - r * sz, 0.6]], color: 'accent', width: 6, tags: ['wypadkowa'] });
  const tips: BlockItem[] = [{ key: `${id}wyp-grot`, pos: [cx + r * sx, cy - r * sz, 0.65], size: 0.28, color: 'accent', tags: ['wypadkowa'] }];
  return [
    { kind: 'lines', id: `${id}-linie`, series: [{ key: `${id}kolo`, points: circle(cx, cy, r, 0), color: 'grid', width: 2 }, ...lines] },
    { kind: 'blocks', id: `${id}-groty`, shape: 'sphere', items: tips },
    {
      kind: 'labels', id: `${id}-podpisy`,
      items: [
        { key: `${id}p`, pos: [cx, cy + r + 0.5, 0.9], text: p.front, style: 'muted', anchor: 'center' },
        { key: `${id}t`, pos: [cx, cy - r - 0.5, 0.9], text: p.back, style: 'muted', anchor: 'center' },
      ],
    },
  ];
}

export interface Bar {
  key: string;
  name: string;
  /** 0…1; null — jeszcze nie policzony. */
  value: number | null;
  text: string;
  color: Color;
  /** Poziom odniesienia (0…1) rysowany jako przerywana kreska nad słupkiem. */
  ref?: { value: number; text: string };
}

/** Słupki w prawej części kadru: wysokość = wartość (0…1) w skali `at`. */
export function barsActors(bars: readonly Bar[], at: { x0: number; x1: number; y0: number; y1: number }, title: string): ActorSpec[] {
  const step = (at.x1 - at.x0) / bars.length;
  const hMax = at.y1 - at.y0 - 1.6;
  const items: BlockItem[] = bars.map((b, i) => {
    const h = Math.max(0.001, (b.value ?? 0) * hMax);
    return { key: `b-${b.key}`, pos: [at.x0 + step * (i + 0.5), at.y0 + h / 2, 0.1], size: [Math.min(1.6, step * 0.55), h, 0.1], color: b.color, opacity: b.value === null ? 0 : 1 };
  });
  const labels: LabelItem[] = bars.flatMap((b, i) => [
    { key: `bv-${b.key}`, pos: [at.x0 + step * (i + 0.5), at.y0 + (b.value ?? 0) * hMax + 0.4, 0.2] as Vec3, text: b.value === null ? '—' : b.text, style: 'value' as const, anchor: 'center' as const },
    { key: `bn-${b.key}`, pos: [at.x0 + step * (i + 0.5), at.y0 - 0.45, 0.2] as Vec3, text: b.name, style: 'normal' as const, anchor: 'center' as const },
  ]);
  labels.push({ key: 'bt', pos: [(at.x0 + at.x1) / 2, at.y1 + 0.1, 0.2], text: title, style: 'title', anchor: 'center', keepLit: true });
  const refs: LineSeries[] = bars.flatMap((b, i) => {
    if (!b.ref) return [];
    const y = at.y0 + b.ref.value * hMax;
    const cxb = at.x0 + step * (i + 0.5);
    return [{ key: `br-${b.key}`, points: [[cxb - step * 0.4, y, 0.3], [cxb + step * 0.4, y, 0.3]] as Vec3[], color: 'ink' as Color, width: 2, dashed: true }];
  });
  bars.forEach((b, i) => {
    if (b.ref) labels.push({ key: `bf-${b.key}`, pos: [at.x0 + step * (i + 0.5) + step * 0.42, at.y0 + b.ref.value * hMax, 0.2], text: b.ref.text, style: 'muted', anchor: 'left' });
  });
  return [
    { kind: 'blocks', id: 'bars', shape: 'box', items },
    { kind: 'lines', id: 'bars-os', series: [{ key: 'o', points: [[at.x0, at.y0, 0], [at.x1, at.y0, 0]], color: 'grid', width: 2 }, ...refs] },
    { kind: 'labels', id: 'bars-podpisy', items: labels },
  ];
}
