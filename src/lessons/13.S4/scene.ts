/**
 * Lekcja 13.S4 — sceny płaskie (ortho). Układ główny (kroki, piaskownica): u góry tygodniowe D7 (albo „wrócił do dziś”)
 * PC i VR z kreską „samouczek”; na dole po lewej krzywe „wrócili do dnia” (etapy 1–2), lista zagrożeń (3–4) albo sprawdziany
 * (5–6); na dole po prawej klocki 2 × 2 (PC/VR × przed/po) z różnicami i klockiem różnicy w różnicach.
 * Układ zwarty (pułapki, zadania): wykres tygodni po lewej, klocki po prawej.
 * Kolory: `blue` = przed, `orange` = po (PC), `neutral` = VR (bez zmiany), `accent` = „PC bez samouczka” i wynik, `muted` = tło.
 */
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { FAKE_WEEK, WEEKS, stepNo, type DiD, type Facts, type Week } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 24, viewHeight: (24 * 631) / 684 };
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 18, viewHeight: 13.6 };

export const pct1 = (v: number): string => `${fmtFixed(v, 1)}%`;
export const sgn1 = (v: number): string => fmtSigned(v, 1);
export const STAGE_NAMES = ['panel „wrócił do dziś”', 'retencja D7 na dojrzałych kohortach', 'co jeszcze się zmieniło', 'różnica w różnicach', 'równoległość i sprawdziany', 'odpowiedź'];

interface Box { x0: number; x1: number; y0: number; y1: number }
const UP: Box = { x0: -8.6, x1: 11.2, y0: 1.7, y1: 8.4 };
const UP_SMALL: Box = { x0: -6, x1: 2.8, y0: -4.4, y1: 4.2 };
const CURVES: Box = { x0: -8.6, x1: -1.2, y0: -8.6, y1: -3.6 };
const lab = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, ...extra });
const ceil10 = (v: number): number => 10 * Math.ceil(v / 10 - 1e-9);
const floor10 = (v: number): number => 10 * Math.floor(v / 10 + 1e-9);
const pctTick = (v: number): string => `${fmtInt(v)}%`;

// ───────────── wykres tygodni ─────────────
export interface WeeklyLook { metric: 'none' | 'today' | 'd7'; vr: boolean; cf: number | null; gaps: boolean; small?: boolean }
const valueOf = (w: Week, metric: WeeklyLook['metric']): number | null => (metric === 'today' ? w.today : w.d);

export function weeklyActors(f: Facts, look: WeeklyLook): ActorSpec[] {
  const b = look.small ? UP_SMALL : UP, dx = (b.x1 - b.x0) / WEEKS.length, xOf = (i: number): number => b.x0 + (i + 0.5) * dx;
  const vals: number[] = [];
  for (const pl of look.vr ? (['pc', 'vr'] as const) : (['pc'] as const)) for (const w of f.weeks[pl]) {
    const v = look.metric === 'none' ? null : valueOf(w, look.metric) ?? (look.metric === 'd7' ? w.partial : null);
    if (v !== null) vals.push(v);
  }
  if (look.cf !== null && f.gap !== null) for (const w of f.weeks.vr) if (w.d !== null) vals.push(w.d + f.gap);
  const lo = Math.min(10, floor10(Math.min(...vals, 10))), hi = Math.max(50, ceil10(Math.max(...vals, 50)));
  const yOf = (v: number): number => b.y0 + ((v - lo) / (hi - lo)) * (b.y1 - b.y0);
  const title = look.metric === 'today' ? 'wrócili do dziś [%]' : `D${f.c.horizon} kohorty [%]`;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'tyg-os-y', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: axisTicks([lo, hi], 4, pctTick), tickDir: [-1, 0, 0], title, grid: { dir: [1, 0, 0], length: b.x1 - b.x0 } },
    { kind: 'axis', id: 'tyg-os-x', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: WEEKS.map((w, i) => ({ t: (i + 0.5) / WEEKS.length, label: fmtInt(w) })), tickDir: [0, -1, 0], title: 'tydzień pierwszej sesji' },
    { kind: 'lines', id: 'samouczek', series: [{ key: 's', points: [[b.x0 + 4 * dx, b.y0, 0.05], [b.x0 + 4 * dx, b.y1, 0.05]], color: 'muted', width: 2, dashed: true }] },
  ];
  const labels: LabelItem[] = [lab('samouczek', [b.x0 + 4 * dx, b.y1 + 0.35, 0.1], 'samouczek', { style: 'muted' })];
  if (look.metric === 'none') return [...actors, { kind: 'labels', id: 'tyg-podpisy', items: labels }];
  const series: LineSeries[] = [], dots: BlockItem[] = [], rings: LineSeries[] = [];
  let ringLabelled = false;
  for (const pl of look.vr ? (['pc', 'vr'] as const) : (['pc'] as const)) {
    const pts: Vec3[] = [];
    f.weeks[pl].forEach((w, i) => {
      const v = valueOf(w, look.metric);
      const color: Color = pl === 'vr' ? 'neutral' : w.w < 0 ? 'blue' : 'orange';
      if (v !== null) {
        pts.push([xOf(i), yOf(v), 0.1]);
        dots.push({ key: `${pl}${w.w}`, pos: [xOf(i), yOf(v), 0.2], size: look.small ? 0.28 : 0.34, color, tags: [pl], info: `${pl.toUpperCase()}, tydzień ${fmtInt(w.w)}: ${pct1(v)} (${fmtInt(w.n)} graczy)` });
      } else if (look.metric === 'd7' && w.partial !== null) {
        const r = look.small ? 0.16 : 0.2, cx = xOf(i), cy = yOf(w.partial);
        rings.push({ key: `${pl}${w.w}`, points: Array.from({ length: 17 }, (_, k) => [cx + r * Math.cos((k * Math.PI) / 8), cy + r * Math.sin((k * Math.PI) / 8), 0.2] as Vec3), color, width: 2, tags: [pl] });
        if (!ringLabelled && !look.small && pl === 'pc') { ringLabelled = true; labels.push(lab('mloda', [cx - 0.3, cy, 0.3], 'za młoda kohorta', { style: 'muted', anchor: 'right' })); }
      }
    });
    if (pts.length >= 2) series.push({ key: pl, points: pts, color: pl === 'vr' ? 'neutral' : 'blueSoft', width: 2, tags: [pl] });
    const first = f.weeks[pl].findIndex((w) => valueOf(w, look.metric) !== null);
    if (first >= 0) {
      const v = valueOf(f.weeks[pl][first], look.metric) as number;
      const up = pl === 'pc' ? (f.weeks.vr[first].d ?? -Infinity) <= v || !look.vr : (f.weeks.pc[first].d ?? Infinity) < v;
      labels.push(lab(`n-${pl}`, [xOf(first), yOf(v) + (up ? 0.5 : -0.5), 0.3], pl.toUpperCase(), { style: 'title', color: pl === 'vr' ? 'neutral' : 'blue' }));
    }
  }
  actors.push({ kind: 'lines', id: 'tyg-linie', series }, { kind: 'blocks', id: 'tyg-kropki', shape: 'sphere', items: dots });
  if (rings.length) actors.push({ kind: 'lines', id: 'tyg-mlode', series: rings });
  if (look.gaps) {
    const gs: LineSeries[] = [];
    f.weeks.pc.forEach((w, i) => { const v = f.weeks.vr[i]; if (w.w < 0 && w.d !== null && v.d !== null) gs.push({ key: `g${w.w}`, points: [[xOf(i), yOf(v.d), 0.15], [xOf(i), yOf(w.d), 0.15]], color: 'accent', width: 3 }); });
    actors.push({ kind: 'lines', id: 'tyg-luki', series: gs });
  }
  if (look.cf !== null && f.gap !== null) {
    const pts: Vec3[] = [], gap = f.gap, t = look.cf;
    f.weeks.vr.forEach((w, i) => { if (w.d !== null) pts.push([xOf(i), yOf(w.d + t * gap), 0.12]); });
    if (pts.length >= 2) actors.push({ kind: 'lines', id: 'bez-samouczka', series: [{ key: 'cf', points: pts, color: 'accent', width: 3, dashed: true, tags: ['bez-samouczka'] }] });
    if (!look.small && pts.length && t >= 1) { const p = pts[Math.min(4, pts.length - 1)]; labels.push(lab('cf', [p[0], p[1] - 0.45, 0.3], 'PC bez samouczka', { style: 'muted', color: 'accent' })); }
  }
  actors.push({ kind: 'labels', id: 'tyg-podpisy', items: labels });
  return actors;
}

// ───────────── krzywe „wrócili do dnia” ─────────────
export const CURVES_SMALL: Box = { x0: -6, x1: 8.5, y0: -4.4, y1: 3.6 };
export function curveActors(f: Facts, horizon: number | null, b: Box = CURVES): ActorSpec[] {
  const all = [...f.curves.b, ...f.curves.a], hi = Math.max(60, ceil10(Math.max(...all, 0)));
  const xOf = (d: number): number => b.x0 + (d / 56) * (b.x1 - b.x0), yOf = (v: number): number => b.y0 + (v / hi) * (b.y1 - b.y0);
  const line = (key: string, ys: number[], color: Color): LineSeries => ({ key, points: ys.map((v, d) => [xOf(d), yOf(v), 0.1] as Vec3), color, width: 2.5, tags: [key] });
  const series: LineSeries[] = [];
  if (f.curves.b.length >= 2) series.push(line('przed', f.curves.b, 'blue'));
  if (f.curves.a.length >= 2) series.push(line('po', f.curves.a, 'orange'));
  const bars: LineSeries[] = [{ key: 'wiek-przed', points: [[xOf(Math.min(56, f.ages.before[0])), b.y0 + 0.75, 0.1], [xOf(Math.min(56, f.ages.before[1])), b.y0 + 0.75, 0.1]], color: 'blue', width: 7, opacity: 0.6 }];
  if (f.ages.after) bars.push({ key: 'wiek-po', points: [[xOf(Math.min(56, f.ages.after[0])), b.y0 + 0.4, 0.1], [xOf(Math.min(56, f.ages.after[1])), b.y0 + 0.4, 0.1]], color: 'orange', width: 7, opacity: 0.6 });
  if (horizon !== null) bars.push({ key: 'horyzont', points: [[xOf(horizon), b.y0, 0.12], [xOf(horizon), b.y1, 0.12]], color: 'accent', width: 3 });
  const range = (r: [number, number]): string => `${fmtInt(r[0])}–${fmtInt(r[1])} dni`;
  const items: LabelItem[] = [lab('przed', [b.x0 + 2.7, b.y1 + 0.55, 0.3], `kohorty przed: wiek ${range(f.ages.before)}`, { style: 'muted', anchor: 'left', color: 'blue' })];
  if (f.ages.after) items.push(lab('po', [b.x0 + 2.7, b.y1 - 0.05, 0.3], `kohorty po: wiek ${range(f.ages.after)}`, { style: 'muted', anchor: 'left', color: 'orange' }));
  return [
    { kind: 'axis', id: 'kr-os-y', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks: axisTicks([0, hi], 3, pctTick), tickDir: [-1, 0, 0], title: 'wrócili do dnia [%]' },
    { kind: 'axis', id: 'kr-os-x', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: [0, 14, 28, 42, 56].map((d) => ({ t: d / 56, label: fmtInt(d) })), tickDir: [0, -1, 0], title: 'dzień od pierwszej sesji' },
    { kind: 'lines', id: 'kr-linie', series }, { kind: 'lines', id: 'kr-wiek', series: bars }, { kind: 'labels', id: 'kr-podpisy', items },
  ];
}

// ───────────── klocki 2 × 2 ─────────────
interface TileLayout { cols: [number, number, number]; rows: [number, number]; header: number; rowX: number; size: [number, number]; didTitle: number; did: number; ci: number; style: LabelItem['style'] }
const TILES: TileLayout = { cols: [4.4, 7.2, 9.9], rows: [-3.9, -5.6], header: -2.6, rowX: 2.8, size: [2.5, 1.4], didTitle: -6.9, did: -8.0, ci: -9.1, style: 'value' };
const TILES_SMALL: TileLayout = { cols: [4.6, 6.55, 8.25], rows: [3.6, 2.2], header: 4.6, rowX: 3.65, size: [1.8, 1.1], didTitle: 0.9, did: -0.1, ci: -1.05, style: 'normal' };
export interface TileLook { rows: Array<{ name: 'PC' | 'VR'; b: number; a: number }>; did: DiD | null; truth?: number | null; small?: boolean }

export function tileActors(look: TileLook): ActorSpec[] {
  const L = look.small ? TILES_SMALL : TILES, z = 0;
  const items: BlockItem[] = [], labels: LabelItem[] = [
    lab('h-przed', [L.cols[0], L.header, 0.3], 'przed', { style: 'muted' }), lab('h-po', [L.cols[1], L.header, 0.3], 'po', { style: 'muted' }),
    lab('h-zmiana', [L.cols[2], L.header, 0.3], 'zmiana', { style: 'muted' })];
  look.rows.forEach((r) => {
    const y = L.rows[r.name === 'PC' ? 0 : 1], pc = r.name === 'PC';
    items.push({ key: `${r.name}-przed`, pos: [L.cols[0], y, z], size: [...L.size, 0.1], color: pc ? 'blue' : 'neutral', opacity: pc ? 0.75 : 0.45, info: `${r.name} przed: ${pct1(r.b)}` },
      { key: `${r.name}-po`, pos: [L.cols[1], y, z], size: [...L.size, 0.1], color: pc ? 'orange' : 'neutral', opacity: pc ? 0.75 : 0.6, info: `${r.name} po: ${pct1(r.a)}` });
    labels.push(lab(`r-${r.name}`, [L.rowX, y, 0.3], r.name, { style: 'title', anchor: 'right' }),
      lab(`v-${r.name}-b`, [L.cols[0], y, 0.3], pct1(r.b), { style: L.style, keepLit: true }), lab(`v-${r.name}-a`, [L.cols[1], y, 0.3], pct1(r.a), { style: L.style, keepLit: true }),
      lab(`ch-${r.name}`, [L.cols[2], y, 0.3], sgn1(Math.round(10 * (r.a - r.b)) / 10), { style: L.style }));
  });
  if (look.did) {
    const d = look.did;
    items.push({ key: 'did', pos: [L.cols[1], L.did, z], size: [...L.size, 0.1], color: 'accent', opacity: 0.8, info: `różnica w różnicach: ${sgn1(d.did)} ± ${fmtFixed(d.half, 1)}` });
    labels.push(lab('did-t', [L.cols[1], L.didTitle, 0.3], 'różnica w różnicach', { style: 'muted' }), lab('did-v', [L.cols[1], L.did, 0.3], sgn1(d.did), { style: L.style, keepLit: true }),
      lab('did-ci', [L.cols[1], L.ci, 0.3], `95%: od ${fmtFixed(d.lo, 1)} do ${fmtFixed(d.hi, 1)}`, { style: 'muted' }));
  }
  return [{ kind: 'blocks', id: 'klocki', shape: 'box', items }, { kind: 'labels', id: 'klocki-podpisy', items: labels }];
}

// ───────────── sprawdziany (etapy 5–6) ─────────────
export function checksActors(f: Facts): ActorSpec[] {
  const rows: Array<{ key: string; name: string; d: DiD | null; color: Color }> = [
    { key: 'did', name: 'efekt samouczka', d: f.did, color: 'accent' },
    { key: 'fake', name: `fałszywa data (tydzień ${fmtInt(FAKE_WEEK)})`, d: f.fake, color: 'muted' },
    { key: 'vet', name: 'weterani: PC kontra VR', d: f.vet, color: 'muted' }];
  const ext = Math.max(8, ...rows.map((r) => (r.d ? Math.ceil(Math.max(Math.abs(r.d.lo), Math.abs(r.d.hi))) : 0)));
  const x0 = -10.4, x1 = -1.6, yAxis = -8.3, xOf = (v: number): number => x0 + ((v + ext) / (2 * ext)) * (x1 - x0);
  const series: LineSeries[] = [{ key: 'zero', points: [[xOf(0), yAxis, 0.05], [xOf(0), -2.6, 0.05]], color: 'muted', width: 1.5, dashed: true }];
  const dots: BlockItem[] = [], labels: LabelItem[] = [];
  rows.forEach((r, i) => {
    const y = -3.0 - 1.6 * i;
    labels.push(lab(`n-${r.key}`, [-11.5, y + 0.45, 0.3], r.name, { style: 'normal', anchor: 'left' }));
    if (!r.d) { labels.push(lab(`v-${r.key}`, [-0.8, y + 0.45, 0.3], 'brak danych', { style: 'muted', anchor: 'right' })); return; }
    series.push({ key: r.key, points: [[xOf(r.d.lo), y - 0.15, 0.1], [xOf(r.d.hi), y - 0.15, 0.1]], color: r.color, width: 4 });
    dots.push({ key: r.key, pos: [xOf(r.d.did), y - 0.15, 0.2], size: 0.3, color: r.color, info: `${r.name}: ${sgn1(r.d.did)} ± ${fmtFixed(r.d.half, 1)}` });
    labels.push(lab(`v-${r.key}`, [-0.8, y + 0.45, 0.3], `${sgn1(r.d.did)} ± ${fmtFixed(r.d.half, 1)}`, { style: 'normal', anchor: 'right' }));
  });
  labels.push(lab('sklad', [-11.5, -7.5, 0.3], `skład: udział z reklam na PC ${pct1(f.adShare.b)} → ${pct1(f.adShare.a)}`, { style: 'normal', anchor: 'left' }));
  const tickVals = [-ext, -ext / 2, 0, ext / 2, ext];
  return [
    { kind: 'axis', id: 'spr-os', from: [x0, yAxis, 0], to: [x1, yAxis, 0], ticks: tickVals.map((v) => ({ t: (v + ext) / (2 * ext), label: fmtSigned(v, Number.isInteger(v) ? 0 : 1) })), tickDir: [0, -1, 0], title: 'punkty procentowe' },
    { kind: 'lines', id: 'spr-linie', series }, { kind: 'blocks', id: 'spr-kropki', shape: 'sphere', items: dots }, { kind: 'labels', id: 'spr-podpisy', items: labels },
  ];
}

export function threatActors(): ActorSpec[] {
  const lines = ['Co jeszcze zmieniło się w dniu 0?', '• ferie: więcej czasu na granie, obie platformy', `• skład graczy: kampania reklamowa? (etap ${stepNo('sprawdziany')})`, '• VR: bez samouczka (osobny klient)'];
  return [{ kind: 'labels', id: 'zagrozenia', items: lines.map((t, i) => lab(`z${i}`, [-11.5, -3.0 - 0.8 * i, 0.3], t, { style: i === 0 ? 'title' : 'normal', anchor: 'left' })) }];
}

export function stageBar(stage: number): ActorSpec[] {
  const items: BlockItem[] = STAGE_NAMES.map((_, i) => ({ key: `e${i + 1}`, pos: [7.6 + i * 0.75, 10.4, 0], size: [0.55, 0.3, 0.1], color: (i + 1 === stage ? 'accent' : i + 1 < stage ? 'blueSoft' : 'grid') as Color }));
  const text = stage >= 1 ? `etap ${stage} z ${STAGE_NAMES.length}: ${STAGE_NAMES[stage - 1]}` : 'Panel retencji nowych graczy';
  return [{ kind: 'blocks', id: 'etapy', shape: 'box', items }, { kind: 'labels', id: 'etap-tytul', items: [lab('t', [-11.5, 10.4, 0], text, { style: 'title', anchor: 'left', keepLit: true })] }];
}

export const scene = (actors: ActorSpec[], caption: string, camera: CameraSpec = CAM): SceneSpec => ({ camera, actors, caption });
