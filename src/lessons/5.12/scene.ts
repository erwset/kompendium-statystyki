/**
 * Lekcja 5.12 — scena: z lewej prawda (niebieski, odrzucone szare), w środku lejek mechanizmu,
 * z prawej to, co w tabeli (pomarańczowy). Pod wykresami średnie (prawda `ink` przerywana) i przesunięcie.
 */
import { lerp } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, SceneSpec, Vec3 } from '../../engine/types';
import { BINS, BIN_MIN, HIST_MAX, N, crashBars, seenBins, truthBins, type Day, type MechId, type Outcome, type Settings } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0.7, 0, 20], target: [0.7, 0, 0], viewHeight: 20, viewWidth: 24 };
const Y0 = -4.4, H = 9;
const LX0 = -8.4, LX1 = -1.0, RX0 = 2.4, RX1 = 9.8, W = LX1 - LX0;
const BW = W / BINS;
const Y_STEPS = [0.3, 0.4, 0.5, 0.6, 0.8, 1];

// ───────── teksty mechanizmów ─────────
export const MECH_NAME: Record<MechId, string> = {
  brak: 'bez mechanizmu', logi: 'utrata logów przy awarii', przezywalnosc: 'przeżywalność', samodobor: 'samodobór',
  obciecie: 'obcięcie', cenzura: 'cenzurowanie', inspekcja: 'paradoks inspekcji', wygodna: 'próba wygodna',
};
export const HW_NAME = ['słaby', 'średni', 'mocny'] as const;
export function mechRule(m: MechId, s: Settings): string {
  switch (m) {
    case 'brak': return 'do tabeli trafia każda sesja';
    case 'logi': return `sesja z awarią traci log z szansą ${fmtPct(s.loss)}`;
    case 'przezywalnosc': return `brama: wchodzą sesje trwające ${fmtInt(s.reach)} min i dłużej`;
    case 'samodobor': return `ankieta: chętniej odpowiadają długie sesje (nachylenie ${fmtFixed(s.tilt, 1)})`;
    case 'obciecie': return `eksport ${fmtInt(s.exportMin)} min po premierze: tylko zakończone`;
    case 'cenzura': return `eksport ${fmtInt(s.exportMin)} min po premierze: trwające z długością do eksportu`;
    case 'inspekcja': return `${fmtCount(s.picks, 'losowa chwila', 'losowe chwile', 'losowych chwil')}: kogo zastaniemy w Stacji`;
    case 'wygodna': return `nagrania QA: tylko sprzęt ${HW_NAME[s.hwClass]}`;
  }
}

/** Obraz i prawda jako napis z jednostką. */
export const valueText = (o: Outcome, v: number): string => (o.crashMode ? fmtPct(v, 2) : `${fmtFixed(v, 1)} min`);
/** Przesunięcie liczone z pokazanych (zaokrąglonych) wartości — tak samo jak we wzorze kroku. */
export function shiftValue(o: Outcome): number {
  const k = o.crashMode ? 100 : 1, d = o.crashMode ? 2 : 1, r = (v: number): number => Math.round(v * k * 10 ** d) / 10 ** d;
  return Math.round((r(o.seen) - r(o.truth)) * 10 ** d) / 10 ** d;
}
export const shiftText = (o: Outcome): string =>
  o.crashMode ? `${fmtSigned(shiftValue(o), 2)} punktu procentowego` : `${fmtSigned(shiftValue(o), 1)} min`;

function yMax(vals: number[]): number {
  const m = Math.max(...vals);
  return Y_STEPS.find((s) => s >= m - 1e-12) ?? 1;
}

export interface SceneOpts {
  /** 0…1 — wysokość prawego wykresu (animacja). */
  grow?: number;
  /** odrzucone już szare (animacja: najpierw wszystkie niebieskie) */
  muted?: boolean;
  /** krycie podpisów z wynikiem */
  reveal?: number;
  /** ukryj podpisy przesunięcia (np. scena zadania przed odpowiedzią) */
  hideShift?: boolean;
}

const pct = (v: number): string => fmtPct(v);

export function sceneOf(day: Day, o: Outcome, set: Settings, opts: SceneOpts = {}): SceneSpec {
  const grow = opts.grow ?? 1, muted = opts.muted ?? true, rev = opts.reveal ?? 1;
  const left: BlockItem[] = [], right: BlockItem[] = [];
  const box = (arr: BlockItem[], key: string, x: number, y0: number, h: number, w: number, color: Color, info: string, opacity = 1): number => {
    if (h > 1e-6) arr.push({ key, pos: [x, y0 + h / 2, 0], size: [w, h, 0.2], color, info, opacity });
    return y0 + h;
  };
  let top: number, yTitle: string;
  const lines: { key: string; points: Vec3[]; color: Color; width: number; dashed?: boolean; opacity?: number }[] = [];
  const labels: LabelItem[] = [];
  let xTicksL: ActorSpec | null = null, xTicksR: ActorSpec | null = null;
  if (o.crashMode) {
    const b = crashBars(day, o);
    top = 1;
    yTitle = '% sesji';
    const yOf = (v: number): number => Y0 + (v / top) * H;
    const names = ['bez awarii', 'awaria'];
    for (let c = 0; c < 2; c++) {
      const xl = LX0 + W * (c === 0 ? 0.3 : 0.72), xr = RX0 + W * (c === 0 ? 0.3 : 0.72);
      const yk = box(left, `k${c}`, xl, Y0, (b.kept[c] / top) * H, 2, 'blue', `${names[c]}: ${pct(b.kept[c])} wszystkich sesji, w tabeli`);
      box(left, `d${c}`, xl, yk, (b.dropped[c] / top) * H, 2, muted ? 'muted' : 'blue', `${names[c]}: ${pct(b.dropped[c])} wszystkich sesji, poza tabelą`);
      box(right, `k${c}`, xr, Y0, (b.seen[c] / top) * H * grow, 2, 'orange', `${names[c]}: ${fmtPct(b.seen[c], 2)} sesji w tabeli`);
      labels.push({ key: `nl${c}`, pos: [xl, Y0 - 0.55, 0], text: names[c], style: 'muted' }, { key: `nr${c}`, pos: [xr, Y0 - 0.55, 0], text: names[c], style: 'muted' });
    }
    const xa = LX0 + W * 0.72, xb = RX0 + W * 0.72;
    lines.push(
      { key: 'pl', points: [[xa - 1.4, yOf(o.truth), 0.3], [xa + 1.4, yOf(o.truth), 0.3]], color: 'ink', width: 2, dashed: true },
      { key: 'pr', points: [[xb - 1.4, yOf(o.truth), 0.3], [xb + 1.4, yOf(o.truth), 0.3]], color: 'ink', width: 2, dashed: true },
      { key: 'o', points: [[xb - 1.4, yOf(o.seen * grow), 0.35], [xb + 1.4, yOf(o.seen * grow), 0.35]], color: 'orange', width: 3, opacity: rev },
    );
  } else {
    const tb = truthBins(day, o), sb = seenBins(o);
    top = yMax([...tb.kept.map((k, i) => k + tb.dropped[i]), ...sb.full.map((f, i) => f + sb.cut[i])]);
    yTitle = '% sesji';
    const xOf = (x0: number, minutes: number): number => x0 + (Math.min(minutes, HIST_MAX + BIN_MIN) / (BIN_MIN * BINS)) * W;
    const binLabel = (i: number): string => (i === BINS - 1 ? `${fmtInt(HIST_MAX)} min i więcej` : `${fmtInt(i * BIN_MIN)}–${fmtInt((i + 1) * BIN_MIN)} min`);
    for (let i = 0; i < BINS; i++) {
      const xl = LX0 + (i + 0.5) * BW, xr = RX0 + (i + 0.5) * BW;
      const yk = box(left, `k${i}`, xl, Y0, (tb.kept[i] / top) * H, BW * 0.86, 'blue', `${binLabel(i)}: ${fmtPct(tb.kept[i], 1)} wszystkich sesji, w tabeli`);
      box(left, `d${i}`, xl, yk, (tb.dropped[i] / top) * H, BW * 0.86, muted ? 'muted' : 'blue', `${binLabel(i)}: ${fmtPct(tb.dropped[i], 1)} wszystkich sesji, poza tabelą`);
      const yf = box(right, `k${i}`, xr, Y0, (sb.full[i] / top) * H * grow, BW * 0.86, 'orange', `${binLabel(i)}: ${fmtPct(sb.full[i], 1)} wartości w tabeli`);
      box(right, `d${i}`, xr, yf, (sb.cut[i] / top) * H * grow, BW * 0.86, 'orangeSoft', `${binLabel(i)}: ${fmtPct(sb.cut[i], 1)} wartości w tabeli, długość ucięta`);
    }
    const ticks = [0, 24, 48, 72].map((m) => ({ t: m / (BIN_MIN * BINS), label: m === HIST_MAX ? `${fmtInt(m)}+` : fmtInt(m) }));
    xTicksL = { kind: 'axis', id: 'os-x-l', from: [LX0, Y0, 0], to: [LX1, Y0, 0], ticks, title: 'długość sesji [min]' };
    xTicksR = { kind: 'axis', id: 'os-x-r', from: [RX0, Y0, 0], to: [RX1, Y0, 0], ticks, title: 'długość sesji [min]' };
    const yTop = Y0 + H;
    lines.push(
      { key: 'pl', points: [[xOf(LX0, o.truth), Y0, 0.3], [xOf(LX0, o.truth), yTop, 0.3]], color: 'ink', width: 2, dashed: true },
      { key: 'pr', points: [[xOf(RX0, o.truth), Y0, 0.3], [xOf(RX0, o.truth), yTop, 0.3]], color: 'ink', width: 2, dashed: true },
      { key: 'o', points: [[xOf(RX0, o.seen), Y0, 0.35], [xOf(RX0, o.seen), yTop, 0.35]], color: 'orange', width: 3, opacity: rev },
    );
  }
  // osie: brak osi x w trybie awarii — zamiast niej podpisy słupków; aktorzy osi zawsze obecni (oś bez kresek)
  const flatX = (id: string, x0: number, x1: number): ActorSpec => ({ kind: 'axis', id, from: [x0, Y0, 0], to: [x1, Y0, 0], ticks: [] });
  const yTicks = axisTicks([0, top], 4, pct);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y-l', from: [LX0, Y0, 0], to: [LX0, Y0 + H, 0], ticks: yTicks, tickDir: [-1, 0, 0], title: yTitle },
    { kind: 'axis', id: 'os-y-r', from: [RX0, Y0, 0], to: [RX0, Y0 + H, 0], ticks: yTicks.map((t) => ({ t: t.t })), tickDir: [-1, 0, 0] },
    xTicksL ?? flatX('os-x-l', LX0, LX1),
    xTicksR ?? flatX('os-x-r', RX0, RX1),
    { kind: 'blocks', id: 'prawda', shape: 'box', items: left },
    { kind: 'blocks', id: 'tabela', shape: 'box', items: right },
    { kind: 'lines', id: 'srednie', series: lines.map((l) => ({ ...l, tags: [l.key === 'o' ? 'obraz' : 'prawda'] })) },
    { kind: 'lines', id: 'lejek', series: [
      { key: 'a', points: [[-2.4, 7.5, 0], [-0.5, 7.5, 0]], color: 'neutral', width: 2 },
      { key: 'f', points: [[-0.5, 7.9, 0], [1.9, 7.9, 0], [1.1, 7.1, 0], [0.3, 7.1, 0], [-0.5, 7.9, 0]], color: 'accent', width: 2 },
      { key: 'b', points: [[1.9, 7.5, 0], [3.8, 7.5, 0]], color: 'neutral', width: 2 },
    ] },
  ];
  const cx = (LX0 + LX1) / 2, rx = (RX0 + RX1) / 2;
  const unit = o.crashMode ? 'awarie' : 'średnio';
  labels.push(
    { key: 'mech', pos: [0.7, 9.4, 0], text: MECH_NAME[o.mech], style: 'title', color: 'accent', keepLit: true },
    { key: 'zasada', pos: [0.7, 8.5, 0], text: mechRule(o.mech, set), style: 'normal' },
    { key: 'tl', pos: [cx, 6.9, 0], text: `prawda: ${fmtInt(N)} sesji`, style: 'title', color: 'blue', keepLit: true },
    { key: 'tr', pos: [rx, 6.9, 0], text: `w tabeli: ${o.mech === 'inspekcja' ? fmtCount(o.den, 'trafienie', 'trafienia', 'trafień') : fmtCount(o.den, 'sesja', 'sesje', 'sesji')}`, style: 'title', color: 'orange', keepLit: true, opacity: rev },
    { key: 'vl', pos: [cx, -7.6, 0], text: `prawda: ${unit} ${valueText(o, o.truth)}`, style: 'value', color: 'ink', tags: ['prawda'] },
    { key: 'vr', pos: [rx, -7.6, 0], text: `w tabeli: ${unit} ${valueText(o, o.seen)}`, style: 'value', color: 'orange', tags: ['obraz'], opacity: rev },
  );
  if (!opts.hideShift) labels.push({ key: 'shift', pos: [0.7, -8.6, 0], text: `przesunięcie = obraz − prawda = ${shiftText(o)}`, style: 'normal', opacity: rev });
  const legend: string[] = [];
  if (o.keptCount < N && o.mech !== 'cenzura') legend.push('szare: poza tabelą');
  if (o.cutCount > 0) legend.push('drugi odcień pomarańczu: długość ucięta');
  if (o.mech === 'inspekcja') legend.push('jedna sesja może być trafiona kilka razy');
  if (legend.length) labels.push({ key: 'legenda', pos: [0.7, -9.5, 0], text: legend.join(' · '), style: 'muted', opacity: lerp(0, 1, rev) });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: 'Z lewej prawda, z prawej to, co trafiło do tabeli. Przerywana kreska to prawda.' };
}
