/**
 * Lekcja 13.S5 — sceny płaskie: fragment trasy z góry (prawda `muted`, zapis gęsty `blue`, rzadki `orange`;
 * kolor niesie krok zapisu, nie build), wykres kąta karuzeli i tablice miar w pasie u dołu.
 */
import { NO_VALUE, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, ColorRole, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { resampleTrackByTime } from '../../stats/spatial';
import { isSampledFastEnough } from '../../stats/sampling';
import {
  CAR_WINDOW, DIGITS, DURATION, FRAGMENT, N_SESS, STEP_A, STEP_B, angleSamples, apparent, at, fragmentSamples, rd, rel, sampleRate, sawPieces,
  type BuildData, type Data, type Facts, type Fragment,
} from './model';

export const camFor = (W: number, H: number): CameraSpec => ({ mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 22, viewHeight: Math.round(((22 * H) / W) * 100) / 100 });
export const CAM = camFor(684, 631);
export const CAM_TRAP = camFor(667, 450);
export const CAM_TASK = camFor(624, 470);

// ───────────── teksty liczb (jedna wielkość = jedna liczba miejsc) ─────────────
export const sec = (x: number): string => `${fmtNum(x)} s`;
export const mTxt = (x: number): string => fmtFixed(x, DIGITS.L);
export const sTxt = (x: number): string => fmtFixed(x, DIGITS.S);
export const vTxt = (x: number): string => fmtFixed(x, DIGITS.V);
export const visTxt = (x: number): string => fmtFixed(x, DIGITS.Vis);
export const rTxt = (x: number): string => fmtFixed(x, DIGITS.R);
/** Zmiana jako ułamek → „−10,9%” / „+5,1%” (znak też przy wzroście, jak w 13.S3 i 13.S4). */
export const pctTxt = (x: number): string => `${fmtSigned(x * 100, DIGITS.pct)}%`;
/** Wielkość zmiany bez znaku („zaniża o 15,2%”). */
export const pctAbs = (x: number): string => `${fmtFixed(Math.abs(x) * 100, DIGITS.pct)}%`;
/** Prędkość pokazywana = pokazana droga / długość sesji, zaokrąglona do 3 miejsc. */
export const speedOf = (L: number): number => rd(rd(L, DIGITS.L) / DURATION, DIGITS.V);
/** Zmiana z pokazanych liczb. */
export const change = (from: number, to: number, d: number): number => rel(rd(to, d), rd(from, d));

export interface Box { x0: number; x1: number; y0: number; y1: number }
/** Kroki/piaskownica: rysunek nad pasem tabeli (pas do ok. 237 px od dołu, tj. y > −2,5). */
export const BOX_MAIN: Box = { x0: -10.3, x1: 2.6, y0: -1.7, y1: 8.4 };
export const BOX_TRAP: Box = { x0: -10.3, x1: 2.6, y0: -6.6, y1: 5.6 };
export const BOX_TASK: Box = { x0: -10.3, x1: 2, y0: -2.2, y1: 6.4 };

// ───────────── fragment trasy z góry ─────────────
export interface TrackView {
  frag: Fragment;
  /** krok zapisu gęstego (niebieski) i rzadkiego (pomarańczowy); null = bez warstwy */
  blue: number | null;
  orange: number | null;
  thr: number;
  /** interpolacja rzadkiego zapisu do tego kroku (pułapka 3) */
  interp?: number;
  showLen: boolean;
  title: string;
}
type Mapper = (p: readonly number[]) => Vec3;
const boundsCache = new WeakMap<Fragment, [number, number, number, number]>();
function mapper(f: Fragment, box: Box): Mapper {
  let b = boundsCache.get(f);
  if (!b) {
    const xs = f.truth.map((p) => p[0]), zs = f.truth.map((p) => p[2]);
    b = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    boundsCache.set(f, b);
  }
  const [x0, x1, z0, z1] = b;
  const k = Math.min((box.x1 - box.x0) / Math.max(x1 - x0, 1), (box.y1 - box.y0) / Math.max(z1 - z0, 1));
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  return (p) => [cx + k * (p[0] - mx), cy - k * (p[2] - mz), 0];
}
const dist3 = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const polyLength = (pts: ReadonlyArray<readonly number[]>): number => pts.reduce((acc, p, i) => (i ? acc + dist3(pts[i - 1], p) : 0), 0);

function recordActors(f: Fragment, step: number, color: 'blue' | 'orange', thr: number, P: Mapper, id: string): { actors: ActorSpec[]; len: number } {
  const s = fragmentSamples(f, step), z = color === 'orange' ? 0.2 : 0.1, tag = color === 'blue' ? 'gesty' : 'rzadki';
  const pts = s.pos.map((p) => { const q = P(p); return [q[0], q[1], z] as Vec3; });
  const slow: Array<{ key: string; points: Vec3[]; color: ColorRole; width: number; opacity: number; tags: string[] }> = [];
  for (let i = 1; i < pts.length; i++) if (dist3(s.pos[i - 1], s.pos[i]) / step < thr) slow.push({ key: `p${i}`, points: [pts[i - 1], pts[i]], color, width: 8, opacity: 0.4, tags: [tag] });
  const dots: BlockItem[] = pts.map((p, i) => ({ key: `t${Math.round((s.times[i] - f.t0) * 4)}`, pos: p, size: color === 'blue' ? 0.16 : 0.3, color, tags: [tag], info: `zapis co ${sec(step)}: ${fmtNum(s.times[i] - f.t0, 2)} s od początku fragmentu` }));
  return {
    len: polyLength(s.pos),
    actors: [
      { kind: 'lines', id: `${id}-linia`, series: [{ key: 'l', points: pts, color, width: 2, tags: [tag] }, ...slow] },
      { kind: 'blocks', id: `${id}-kropki`, shape: 'sphere', items: dots },
    ],
  };
}

export function trackActors(v: TrackView, box: Box): ActorSpec[] {
  const f = v.frag, P = mapper(f, box);
  const actors: ActorSpec[] = [
    { kind: 'lines', id: 'prawda', series: [{ key: 'p', points: f.truth.map(P), color: 'muted', width: 1, tags: ['prawda'] }] },
    { kind: 'blocks', id: 'postoje', shape: 'sphere', items: f.pauses.map((q, i): BlockItem => ({ key: `q${i}`, pos: P(q.pos), size: 0.35 + 0.12 * Math.sqrt(q.dur), color: 'neutral', opacity: 0.35, tags: ['postoj'], info: `postój gracza: ${fmtNum(q.dur, 1)} s` })) },
  ];
  const lx = box.x1 + 0.6;
  let ly = box.y1 - 0.4;
  const legend: LabelItem[] = [
    { key: 'tytul', pos: [box.x0, box.y1 + 0.9, 0], text: v.title, style: 'title', anchor: 'left' },
    { key: 'kolor', pos: [lx, ly, 0], text: 'kolor = krok zapisu, nie build', style: 'muted', anchor: 'left' },
    { key: 'prawda', pos: [lx, (ly -= 0.8), 0], text: 'cienka linia: prawdziwa droga', color: 'muted', anchor: 'left', tags: ['prawda'] },
  ];
  for (const [step, color, id] of [[v.blue, 'blue', 'gesty'], [v.orange, 'orange', 'rzadki']] as const) {
    if (step === null) continue;
    const r = recordActors(f, step, color, v.thr, P, id);
    actors.push(...r.actors);
    legend.push({ key: id, pos: [lx, (ly -= 0.8), 0], text: v.showLen ? `zapis co ${sec(step)}: ${mTxt(r.len)} m` : `zapis co ${sec(step)}`, color, anchor: 'left', tags: [id] });
  }
  if (v.interp !== undefined && v.orange !== null) {
    const s = fragmentSamples(f, v.orange), r = resampleTrackByTime(s.times, s.pos, v.interp);
    const extra = r.positions.filter((_, i) => Math.abs(((r.times[i] - f.t0) / v.orange!) % 1) > 1e-6);
    actors.push({ kind: 'blocks', id: 'interp-kropki', shape: 'sphere', items: extra.map((p, i): BlockItem => { const q = P(p); return { key: `i${i}`, pos: [q[0], q[1], 0.25], size: 0.18, color: 'orangeSoft', tags: ['interp'] }; }) });
    legend.push({ key: 'interp', pos: [lx, (ly -= 0.8), 0], text: `po interpolacji: ${mTxt(polyLength(r.positions))} m`, color: 'orange', anchor: 'left', tags: ['interp'] });
  }
  legend.push(
    { key: 'kolka', pos: [lx, (ly -= 0.8), 0], text: 'kółka: postoje gracza', style: 'muted', anchor: 'left', tags: ['postoj'] },
    { key: 'grube', pos: [lx, (ly -= 0.8), 0], text: 'grube odcinki: postój w zapisie', style: 'muted', anchor: 'left' },
  );
  actors.push({ kind: 'labels', id: 'legenda', items: legend });
  return actors;
}
export const fragTitle = (build: string, f: Fragment): string => `build ${build}, sesja 1: sekundy ${fmtInt(f.t0)}–${fmtInt(f.t0 + FRAGMENT)}`;

// ───────────── karuzela: kąt w czasie ─────────────
const CX0 = -7.5, CX1 = 9;
export function carouselActors(freq: number, steps: ReadonlyArray<{ step: number; color: 'blue' | 'orange' }>, y0: number, y1: number, top: number): ActorSpec[] {
  const X = (t: number): number => CX0 + ((CX1 - CX0) * t) / CAR_WINDOW, Y = (a: number): number => y0 + (y1 - y0) * a;
  const pt = ([t, a]: [number, number], z = 0): Vec3 => [X(t), Y(a), z];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-t', from: [CX0, y0, 0], to: [CX1, y0, 0], ticks: axisTicks([0, CAR_WINDOW], 5, (v) => fmtInt(v)), title: 'czas [s]' },
    { kind: 'axis', id: 'os-kat', from: [CX0, y0, 0], to: [CX0, y1, 0], ticks: [0, 90, 180, 270, 360].map((d) => ({ t: d / 360, label: `${d}°` })), tickDir: [-1, 0, 0], title: 'kąt karuzeli' },
    { kind: 'lines', id: 'kat-prawda', series: sawPieces(freq, CAR_WINDOW).map((p, i) => ({ key: `p${i}`, points: p.map((q) => pt(q)), color: 'muted' as ColorRole, width: 1.5, tags: ['prawda'] })) },
  ];
  const legend: LabelItem[] = [{ key: 'prawda', pos: [-4, top, 0], text: `prawdziwy kąt: ${fmtNum(freq, 1)} obr/s w prawo`, color: 'muted', anchor: 'left', tags: ['prawda'] }];
  steps.forEach(({ step, color }, j) => {
    const tag = color === 'blue' ? 'gesty' : 'rzadki', fa = apparent(freq, step);
    actors.push(
      { kind: 'lines', id: `odtw-${tag}`, series: sawPieces(fa, CAR_WINDOW).map((p, i) => ({ key: `p${i}`, points: p.map((q) => pt(q, 0.1 + j * 0.1)), color, width: color === 'orange' ? 3 : 2, opacity: color === 'orange' ? 1 : 0.6, tags: [tag] })) },
      { kind: 'blocks', id: `zapis-${tag}`, shape: 'sphere', items: angleSamples(freq, step, CAR_WINDOW).map((q, i): BlockItem => ({ key: `k${i}`, pos: pt(q, 0.3), size: color === 'blue' ? 0.2 : 0.36, color, tags: [tag], info: `${fmtNum(q[0], 1)} s: ${fmtInt(q[1] * 360)}°` })) },
    );
    legend.push({ key: tag, pos: [-4, top - 0.7 * (j + 1), 0], text: `zapis co ${sec(step)} i odtworzenie: ${fmtFixed(fa, 2)} obr/s`, color, anchor: 'left', tags: [tag] });
  });
  actors.push({ kind: 'labels', id: 'legenda-kat', items: legend });
  return actors;
}

// ───────────── tablice ─────────────
const cellsOf = (b: BuildData, st: number, tag: string, traj = true): Array<{ text: string; tag: string }> => {
  const j = at(st);
  return [
    { text: traj ? mTxt(b.L[j]) : NO_VALUE, tag }, { text: traj ? vTxt(speedOf(b.L[j])) : NO_VALUE, tag },
    { text: traj ? sTxt(b.S[j]) : NO_VALUE, tag }, { text: visTxt(b.V[j]), tag },
  ];
};
const changesOf = (from: BuildData, sf: number, to: BuildData, st: number, tag: string, strong = false): Array<{ text: string; tag: string; strong: boolean }> => {
  const i = at(sf), j = at(st);
  return [
    change(from.L[i], to.L[j], DIGITS.L), rel(speedOf(to.L[j]), speedOf(from.L[i])), change(from.S[i], to.S[j], DIGITS.S), change(from.V[i], to.V[j], DIGITS.Vis),
  ].map((x) => ({ text: pctTxt(x), tag, strong }));
};
const ROWS = ['droga [m]', 'prędkość [m/s]', 'postój [s]', 'wizyty w strefach'];
const PLACEBO = ['sesje', 'długość sesji [s]'];

/** Tablica miar w krokach 1–4: kolumny dochodzą w etapach; `krok` — kolumna przepróbkowanego 1.7 (od etapu 3). */
export function mainTable(phase: number, d: Data, krok: number): OverlaySpec {
  const cols: string[] = [`build 1.7 co ${sec(STEP_B)}`];
  const colCells: Array<Array<{ text: string; tag?: string; strong?: boolean }>> = [cellsOf(d.b, STEP_B, 'gesty')];
  if (phase >= 2) { cols.push(`build 1.7 co ${sec(phase >= 3 ? krok : STEP_A)}`); colCells.push(cellsOf(d.b, phase >= 3 ? krok : STEP_A, 'przeprobkowane', phase >= 3)); }
  cols.push(`build 1.8 co ${sec(STEP_A)}`, 'zmiana: panel'); colCells.push(cellsOf(d.a, STEP_A, 'rzadki'), changesOf(d.b, STEP_B, d.a, STEP_A, 'panel'));
  if (phase >= 4) { cols.push('zmiana: wspólny krok'); colCells.push(changesOf(d.b, STEP_A, d.a, STEP_A, 'wspolny', true)); }
  const rows = ROWS.map((header, r) => ({ header, cells: colCells.map((c) => c[r]) }));
  if (phase >= 2) {
    const fixed = (v: string): Array<{ text: string; tag?: string; strong?: boolean }> => cols.map((c) => ({ text: c.startsWith('zmiana') ? pctTxt(0) : v, tag: 'placebo' }));
    rows.unshift({ header: PLACEBO[0], cells: fixed(fmtInt(N_SESS)) }, { header: PLACEBO[1], cells: fixed(fmtInt(DURATION)) });
  }
  return { kind: 'table', id: 'miary', title: `Średnio na sesję (${fmtInt(N_SESS)} sesji na build)`, columns: cols, rows, placement: 'bottom' };
}

/** Etap 5: iloraz drogi przy 2 s / przy 0,5 s w pojedynczych sesjach. */
export function ratioTable(f: Facts): OverlaySpec {
  const row = (header: string, b: number, a: number, tag?: string) => ({ header, cells: [{ text: rTxt(b), tag: 'gesty' }, { text: rTxt(a), tag: tag ?? 'rzadki' }] });
  return {
    kind: 'table', id: 'mnoznik', title: `Iloraz drogi: zapis co ${sec(STEP_A)} / zapis co ${sec(STEP_B)}, sesja po sesji`, columns: ['build 1.7', 'build 1.8 (symulacja)'], placement: 'bottom',
    rows: [row('średnio', f.ratioB, f.ratioA), row('najmniejszy', f.rMin, f.aMin), row('10% sesji poniżej', f.r10, f.a10), row('10% sesji powyżej', f.r90, f.a90), row('największy', f.rMax, f.aMax)],
  };
}

/** Etap 6: karuzela przy obu krokach. */
export function carouselTable(freq: number, steps: readonly number[]): OverlaySpec {
  return {
    kind: 'table', id: 'karuzela', title: `Karuzela: ${fmtNum(freq, 1)} obrotu na sekundę w prawo`, columns: ['zapisy na sekundę', 'pozorna prędkość [obr/s]', 'odtworzenie'], placement: 'bottom',
    rows: steps.map((st) => ({ header: `zapis co ${sec(st)}`, cells: [{ text: fmtNum(sampleRate(st), 2) }, { text: fmtFixed(apparent(freq, st), 2), strong: true }, { text: isSampledFastEnough(freq, sampleRate(st)) ? 'wierne' : 'fałszywe' }].map((c) => ({ ...c, tag: st === STEP_B ? 'gesty' : 'rzadki' })) })),
  };
}

/** Etap 7: podsumowanie zmian. */
export function answerTable(d: Data, f: Facts): OverlaySpec {
  const { b, a } = d;
  const trueS = change(b.trueS, a.trueS, DIGITS.S);
  const row = (header: string, loss: number, panel: number, common: number, truth: number) => ({ header, cells: [
    { text: pctTxt(loss), tag: 'przeprobkowane' }, { text: pctTxt(panel), tag: 'panel' }, { text: pctTxt(common), tag: 'wspolny', strong: true }, { text: pctTxt(truth), tag: 'prawda' }] });
  return {
    kind: 'table', id: 'odpowiedz', title: 'Kto zmienił metryki: zapis czy gracze', columns: ['ile zjada zapis (build 1.7)', 'zmiana: panel', 'zmiana: wspólny krok', 'prawda (symulacja)'], placement: 'bottom',
    rows: [
      row('droga', f.loss[at(STEP_A)], f.panelL, f.commonL, f.trueChange),
      row('prędkość', rel(speedOf(b.L[at(STEP_A)]), speedOf(b.L[at(STEP_B)])), rel(speedOf(a.L[at(STEP_A)]), speedOf(b.L[at(STEP_B)])), rel(speedOf(a.L[at(STEP_A)]), speedOf(b.L[at(STEP_A)])), f.trueChange),
      row('postój', f.lossS, f.panelS, f.commonS, trueS),
    ],
  };
}

export function sceneOf(actors: ActorSpec[], table: OverlaySpec | null, caption: string, camera: CameraSpec = CAM): SceneSpec {
  return { camera, actors, overlays: table ? [table] : undefined, caption };
}
