/**
 * Lekcja 11.12 — sceny płaskie.
 * fullScene (kroki, piaskownica): z lewej tablica grup (paski udziału czasu gry przed/po, znaczniki FPS na osi 30–70),
 * z prawej wodospad: słupek „przed”, klocki części (dwie części albo po grupach), słupek „po”; oś FPS z przerwaniem.
 * compactScene (pułapki, zadania): sam wodospad, tablica grup jako nakładka w lewym górnym rogu.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPctPair, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec } from '../../engine/types';
import { clean, type Parts, type Table } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_C: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14.84, viewWidth: 22 };

/** Średnie i części: zawsze dwa miejsca (FPS). */
export const f2 = (x: number): string => fmtFixed(clean(x), 2);
export const sgn = (x: number, d = 2): string => fmtSigned(clean(x), d);
/** FPS grupy i udziały w tablicy. */
export const fpsG = (x: number): string => fmtNum(x, 2);
export const pct = (p: number): string => `${fmtNum(p * 100, 1)}%`;

/** Udział procentowy obu części w całej zmianie albo null (zmiana zero lub części o przeciwnych znakach). */
export function partPcts(p: Parts): [string, string] | null {
  if (p.total === 0 || p.compSum * p.total < 0 || p.withinSum * p.total < 0) return null;
  return fmtPctPair(p.compSum / p.total);
}

// ───────────── wodospad ─────────────
export type WfMode = 'ends' | 'gap' | 'first' | 'two' | 'groups';
export interface WfOpts {
  parts: Parts; names: readonly string[]; mode: WfMode; domain: [number, number];
  split?: number;              // animacja: 0 = dwie części, 1 = po grupach
  digits?: number;             // miejsca przy klockach (pułapka z poziomami względnymi: 3)
  pctLabels?: boolean;         // „−2,35 (69%)”
  causal?: boolean | null;     // krok 7: czy skład też jest skutkiem buildu
  compact?: boolean;
}
interface Layout { x0: number; x1: number; axisX: number; yLo: number; yHi: number; nameY: [number, number, number]; catY: number; noteY: number; topY: number }
const FULL: Layout = { x0: 1.1, x1: 10.6, axisX: 0.5, yLo: -6.5, yHi: 5, nameY: [-7.1, -7.7, -8.3], catY: -9.0, noteY: -9.7, topY: 7.2 };
const COMPACT: Layout = { x0: -0.6, x1: 10.6, axisX: -1.3, yLo: -3.6, yHi: 4.6, nameY: [-4.2, -4.8, -5.4], catY: -6.1, noteY: -6.8, topY: 5.9 };
const H_LABEL = 0.75;

/** Poziomy, przez które przechodzi wodospad (dwie części i po grupach). */
export function levelsOf(p: Parts): number[] {
  const out = [p.mB, p.mA, p.mB + p.compSum];
  let lv = p.mB;
  for (const v of [...p.comp, ...p.within]) { lv += v; out.push(lv); }
  return out;
}
/** Zakres osi: co najmniej 12 FPS, parzyste końce, zapas z obu stron (scenariusz Galerii: 44–56). */
export function domainOf(parts: readonly Parts[]): [number, number] {
  const ls = parts.flatMap(levelsOf), lo0 = Math.min(...ls), hi0 = Math.max(...ls);
  let span = Math.max(12, 2 * Math.ceil(((hi0 - lo0) * 1.25 + 2) / 2));
  const lo = 2 * Math.floor(((lo0 + hi0) / 2 - span / 2) / 2);
  while (lo + span < hi0 + 0.5) span += 2;
  return [lo, lo + span];
}

interface Col { key: string; x: number; a: number; b: number; color: Color; text: string; name: string; info: string; kind: 'end' | 'part'; opacity: number; row: number }

export function waterfall(o: WfOpts): ActorSpec[] {
  const L = o.compact ? COMPACT : FULL, [lo, hi] = o.domain, d = o.digits ?? 2, p = o.parts, G = o.names.length;
  const y = (f: number): number => L.yLo + ((f - lo) / (hi - lo)) * (L.yHi - L.yLo);
  const n6 = 2 + 2 * G, W = L.x1 - L.x0;
  const x4 = (i: number): number => L.x0 + ((i + 0.5) * W) / 4, x6 = (i: number): number => L.x0 + ((i + 0.5) * W) / n6;
  const rows = G > 3 ? 3 : 2, groups = o.mode === 'groups', split = groups ? (o.split ?? 1) : 0, moving = split > 0 && split < 1;
  const bw4 = (W / 4) * 0.55, bw6 = (W / n6) * 0.62, bw = groups ? lerp(bw4, bw6, split) : bw4;
  const pcts = o.pctLabels ? partPcts(p) : null;
  const build = (part: 'c' | 'w'): Color => (o.causal === undefined || o.causal === null ? 'orangeSoft' : part === 'w' || o.causal ? 'accent' : 'orangeSoft');
  const cols: Col[] = [];
  const endX = (i4: number, i6: number): number => (groups ? lerp(x4(i4), x6(i6), split) : x4(i4));
  cols.push({ key: 'start', x: endX(0, 0), a: lo, b: p.mB, color: 'blue', text: f2(p.mB), name: 'przed', info: `przed: ${f2(p.mB)} FPS`, kind: 'end', opacity: 1, row: 0 });
  let lv = p.mB;
  const partCol = (key: string, x: number, v: number, name: string, part: 'c' | 'w', extra: string, opacity: number, row: number): void => {
    cols.push({ key, x, a: lv, b: lv + v, color: build(part), text: `${sgn(v, d)}${extra}`, name, info: `${name}: ${sgn(v, d)} FPS`, kind: 'part', opacity, row });
    lv += v;
  };
  if (o.mode === 'first') { partCol('p-c', x4(1), p.compSum, 'sam skład', 'c', '', 1, 0); cols[cols.length - 1].text = ''; }
  if (o.mode === 'two' || moving) {
    const op = moving ? 1 - split : 1;
    partCol('p-c', x4(1), p.compSum, 'skład', 'c', pcts ? ` (${pcts[0]})` : '', op, 0);
    partCol('p-w', x4(2), p.withinSum, 'wewnątrz', 'w', pcts ? ` (${pcts[1]})` : '', op, 0);
  }
  if (groups) {
    lv = p.mB;
    const op = moving ? Math.min(1, split * 3) : 1;
    p.comp.forEach((v, g) => partCol(`g-c${g}`, lerp(x4(1), x6(1 + g), split), v, o.names[g], 'c', '', op, (1 + g) % rows));
    p.within.forEach((v, g) => partCol(`g-w${g}`, lerp(x4(2), x6(1 + G + g), split), v, o.names[g], 'w', '', op, (1 + G + g) % rows));
  }
  cols.push({ key: 'end', x: endX(3, n6 - 1), a: lo, b: p.mA, color: 'orange', text: f2(p.mA), name: 'po', info: `po: ${f2(p.mA)} FPS`, kind: 'end', opacity: 1, row: groups ? (n6 - 1) % rows : 0 });

  const blocks: BlockItem[] = cols.map((c) => ({
    key: c.key, pos: [c.x, (y(c.a) + y(c.b)) / 2, 0], size: [bw, Math.max(Math.abs(y(c.b) - y(c.a)), 0.05), 0.1], color: c.color,
    opacity: c.opacity, info: c.info, tags: [c.kind === 'end' ? c.key : c.key.includes('-c') ? 'sklad' : 'wewnatrz'],
  }));
  const labels: LabelItem[] = [];
  const links: LineSeries[] = [];
  if (!moving) {
    const shown = cols.filter((c) => c.opacity > 0.5);
    const placed: Array<{ x: number; y: number; w: number }> = [];
    for (const c of shown) {
      labels.push({ key: `n-${c.key}`, pos: [c.x, L.nameY[c.row], 0], text: c.name, style: 'muted' });
      if (c.text === '') continue;
      const w = (c.text.length * 8.8 + 14) / 30;   // szerokość podpisu w jednostkach sceny (z zapasem)
      const place = (up: boolean): number => {
        let ly = up ? Math.max(y(c.a), y(c.b)) + 0.5 : Math.min(y(c.a), y(c.b)) - 0.5;
        for (let guard = 0; guard < 8; guard++) {
          const hit = placed.find((q) => Math.abs(q.x - c.x) < (q.w + w) / 2 && Math.abs(q.y - ly) < H_LABEL);
          if (!hit) break;
          ly = up ? hit.y + H_LABEL : hit.y - H_LABEL;
        }
        return ly;
      };
      let ly = place(c.kind === 'end' || c.b > c.a);
      if (ly < L.yLo + 0.1) ly = place(true);       // pod spodem brak miejsca (podpisy grup) — podpis nad klockiem
      placed.push({ x: c.x, y: ly, w });
      labels.push({ key: `v-${c.key}`, pos: [c.x, ly, 0.2], text: c.text, style: 'value', color: c.kind === 'end' ? c.color : 'ink' });
    }
    for (let i = 0; i + 1 < shown.length; i++) {
      const a = shown[i], b = shown[i + 1], level = a.b;
      if (b.kind === 'end' && Math.abs(level - b.b) > 1e-9) continue;
      links.push({ key: `k-${a.key}`, points: [[a.x + bw / 2, y(level), 0.05], [b.x - bw / 2, y(level), 0.05]], color: 'muted', width: 1, dashed: true });
    }
    if (groups) {
      const xc = (from: number): number => (x6(from) + x6(from + G - 1)) / 2;
      labels.push({ key: 'kat-c', pos: [xc(1), L.catY, 0], text: 'część skład', style: 'title' });
      labels.push({ key: 'kat-w', pos: [xc(1 + G), L.catY, 0], text: 'część wewnątrz', style: 'title' });
    }
  } else {
    for (const c of cols.filter((k) => k.kind === 'end')) labels.push({ key: `v-${c.key}`, pos: [c.x, y(c.b) + 0.5, 0.2], text: c.text, style: 'value', color: c.color });
  }
  if (o.mode === 'gap') {
    const xm = (x4(1) + x4(2)) / 2;
    links.push({ key: 'luka', points: [[xm, y(p.mB), 0.05], [xm, y(p.mA), 0.05]], color: 'ink', width: 2 });
    links.push({ key: 'luka-g', points: [[x4(0) + bw / 2, y(p.mB), 0.05], [xm, y(p.mB), 0.05]], color: 'muted', width: 1, dashed: true });
    labels.push({ key: 'luka', pos: [xm + 0.25, (y(p.mB) + y(p.mA)) / 2, 0.2], text: `zmiana ${f2(p.total)}`, style: 'value', anchor: 'left' });
  }
  if (o.mode === 'first') {
    const yl = y(p.mB + p.compSum);
    links.push({ key: 'poziom', points: [[x4(1) + bw / 2, yl, 0.05], [L.x1, yl, 0.05]], color: 'accent', width: 2, dashed: true });
    labels.push({ key: 'poziom', pos: [L.x1, yl + 0.5, 0.2], text: `sam skład: ${f2(p.mB + p.compSum)} (${sgn(p.compSum)})`, style: 'value', anchor: 'right', color: 'accent' });
  }
  if (o.causal !== undefined && o.causal !== null) {
    labels.push({ key: 'build', pos: [(L.x0 + L.x1) / 2, L.topY, 0], text: `build odpowiada za: ${o.causal ? `do ${f2(p.total)}` : f2(p.withinSum)} FPS`, style: 'value', color: 'accent' });
  }
  labels.push({ key: 'przerwa', pos: [L.x1, L.noteY, 0], text: lo > 0 ? `oś FPS zaczyna się od ${fmtInt(lo)}, nie od zera` : `oś FPS od ${fmtInt(lo)}`, style: 'muted', anchor: 'right' });
  const zig: LineSeries[] = lo > 0 ? [0, 0.3].map((dy, i) => ({ key: `z${i}`, points: [[L.axisX - 0.25, L.yLo + 0.2 + dy, 0.05], [L.axisX + 0.25, L.yLo + 0.4 + dy, 0.05]], color: 'ink', width: 2 })) : [];
  return [
    { kind: 'axis', id: 'os-wf', from: [L.axisX, L.yLo, 0], to: [L.axisX, L.yHi, 0], ticks: axisTicks([lo, hi], 6, fmtInt), tickDir: [-1, 0, 0], title: 'średni FPS' },
    { kind: 'lines', id: 'przerwa', series: zig },
    { kind: 'blocks', id: 'wodospad', shape: 'box', items: blocks },
    { kind: 'lines', id: 'laczniki', series: links },
    { kind: 'labels', id: 'podpisy-wf', items: labels },
  ];
}

// ───────────── tablica grup (lewa część kadru) ─────────────
const TX = -7.0, TW = 4.4, F_LO = 30, F_HI = 70;
const xF = (f: number): number => TX + ((Math.min(F_HI, Math.max(F_LO, f)) - F_LO) / (F_HI - F_LO)) * TW;

export function tableActors(t: Table): ActorSpec[] {
  const bars: BlockItem[] = [], dots: BlockItem[] = [], tracks: LineSeries[] = [];
  const labels: LabelItem[] = [
    { key: 'leg-b', pos: [-10.9, 9.55, 0], text: 'przed', style: 'title', color: 'blue', anchor: 'left' },
    { key: 'leg-a', pos: [-8.9, 9.55, 0], text: 'po', style: 'title', color: 'orange', anchor: 'left' },
    { key: 'tyt-u', pos: [-10.9, 8.75, 0], text: 'udział w czasie gry', style: 'title', anchor: 'left' },
    { key: 'tyt-f', pos: [-10.9, 2.3, 0], text: 'FPS w grupie', style: 'title', anchor: 'left' },
  ];
  t.forEach((g, k) => {
    const yu = 7.7 - k * 1.45, yf = 1.1 - k * 1.5;
    labels.push({ key: `nu${k}`, pos: [-10.9, yu, 0], text: g.name, style: 'title', anchor: 'left', tags: [`g${k}`] });
    labels.push({ key: `nf${k}`, pos: [-10.9, yf, 0], text: g.name, style: 'title', anchor: 'left', tags: [`g${k}`] });
    ([['b', g.pB, 0.3, 'blue'], ['a', g.pA, -0.3, 'orange']] as const).forEach(([s, share, dy, color]) => {
      const len = Math.max(share * TW, 0.02);
      bars.push({ key: `u${s}${k}`, pos: [TX + len / 2, yu + dy, 0], size: [len, 0.42, 0.1], color, tags: [`g${k}`], info: `${g.name}, ${s === 'b' ? 'przed' : 'po'}: ${pct(share)} czasu gry` });
      labels.push({ key: `p${s}${k}`, pos: [TX + len, yu + dy, 0], text: pct(share), style: 'muted', anchor: 'left', color });
    });
    tracks.push({ key: `t${k}`, points: [[TX, yf, 0], [TX + TW, yf, 0]], color: 'grid', width: 1 });
    ([['b', g.fB, 0.42, 'blue'], ['a', g.fA, -0.42, 'orange']] as const).forEach(([s, f, dy, color]) => {
      dots.push({ key: `f${s}${k}`, pos: [xF(f), yf, 0.1], size: [0.34, 0.34, 0.34], color, tags: [`g${k}`], info: `${g.name}, ${s === 'b' ? 'przed' : 'po'}: ${fpsG(f)} FPS` });
      labels.push({ key: `f${s}${k}`, pos: [xF(f), yf + dy, 0.2], text: fpsG(f), style: 'muted', color });
    });
  });
  return [
    { kind: 'blocks', id: 'udzialy', shape: 'box', items: bars },
    { kind: 'lines', id: 'tory', series: tracks },
    { kind: 'blocks', id: 'znaczniki', shape: 'sphere', items: dots },
    { kind: 'axis', id: 'os-fps', from: [TX, -4.3, 0], to: [TX + TW, -4.3, 0], ticks: axisTicks([F_LO, F_HI], 4, fmtInt), tickDir: [0, -1, 0] },
    { kind: 'labels', id: 'tablica', items: labels },
  ];
}

export function fullScene(t: Table, wf: Omit<WfOpts, 'compact' | 'names'>, caption: string, overlay?: OverlaySpec): SceneSpec {
  return { camera: CAM, actors: [...tableActors(t), ...waterfall({ ...wf, names: t.map((g) => g.name) })], overlays: overlay ? [overlay] : [], caption };
}

export function groupTable(t: Table): OverlaySpec {
  return {
    kind: 'table', id: 'grupy', placement: 'corner-left', columns: ['', 'udział czasu gry', 'FPS'],
    rows: t.map((g) => ({ header: g.name, cells: [{ text: `${pct(g.pB)} → ${pct(g.pA)}` }, { text: `${fpsG(g.fB)} → ${fpsG(g.fA)}` }] })),
  };
}

export function compactScene(t: Table, wf: Omit<WfOpts, 'compact' | 'names'>, caption: string): SceneSpec {
  return { camera: CAM_C, actors: waterfall({ ...wf, names: t.map((g) => g.name), compact: true }), overlays: [groupTable(t)], caption };
}
