/**
 * Sceny lekcji 7.10: ścieżki wartości p dzień po dniu (oś p logarytmiczna), histogram dnia pierwszego alarmu,
 * słupki „liczba spojrzeń → odsetek fałszywych alarmów”.
 */
import { fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { axisTicks, logScale } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { ALPHA, type World, firstAlarm } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 22.2, viewWidth: 24 };

const XL = -8, XR = 10.5, YB = -8, YT = 7.5, TOP = 9.4;
const P_MIN = 0.001;
const yOfP = logScale([P_MIN, 1], [YB, YT]);
export const yP = (p: number): number => yOfP(Math.max(P_MIN, Math.min(1, p)));
const P_TICKS = [0.001, 0.01, 0.05, 0.1, 1];
const pTicks = (): AxisTick[] => P_TICKS.map((p) => ({ t: (yP(p) - YB) / (YT - YB), label: fmtNum(p, 3) }));

export const xDay = (d: number, days: number): number => (days <= 1 ? (XL + XR) / 2 : XL + 0.7 + ((d - 1) / (days - 1)) * (XR - XL - 1.2));

/** Kreski osi dni: 1 i co 5 (co 10 przy długich okresach). */
function dayTicks(days: number): AxisTick[] {
  const stepD = days <= 25 ? 5 : 10;
  const ds = [1];
  for (let d = stepD; d <= days; d += stepD) ds.push(d);
  if (ds[ds.length - 1] !== days) ds.push(days);
  const span = XR - XL;
  return ds.filter((d, i) => i === 0 || d - ds[i - 1] >= 2 || d === days).map((d) => ({ t: (xDay(d, days) - XL) / span, label: fmtInt(d) }));
}

function axesP(days: number): ActorSpec[] {
  return [
    { kind: 'axis', id: 'os-x', from: [XL, YB, 0], to: [XR, YB, 0], ticks: dayTicks(days), title: 'dzień po wdrożeniu' },
    { kind: 'axis', id: 'os-y', from: [XL, YB, 0], to: [XL, YT, 0], ticks: pTicks(), tickDir: [-1, 0, 0], title: 'wartość p' },
  ];
}

export interface Rule {
  /** Próg p, przy którym kropka świeci i ścieżka liczy się jako alarm. */
  value: number;
  label: string;
  dashed?: boolean;
  /** Ten próg decyduje o kolorach ścieżek. */
  decides?: boolean;
}

export interface PathsInput {
  worlds: readonly World[];
  days: number;
  /** Dni, w których analityk patrzy (kropki tylko tam). */
  looks: readonly number[];
  /** Pozioma linia progu(-ów). Kolory ścieżek liczy próg z `decides`; brak takiego = wszystkie niebieskie, bez alarmów. */
  rules: readonly Rule[];
  /** Ile dni ścieżki już narysowano (animacja); domyślnie wszystkie. */
  shown?: number;
  /** Jeden świat wyróżniony grubą linią (kroki 1–3). */
  single?: boolean;
  /** Kropki pokazane mimo `shown` (krok 1: tylko dzień 20). */
  extraDots?: readonly number[];
  /** Podpis przy kropce wyróżnionego dnia (tylko `single`). */
  markDay?: number;
  counters?: readonly string[];
  caption: string;
}

/** Wysokości punktów ścieżki liczone raz na świat (klatki animacji rysują te same ścieżki wiele razy). */
const yCache = new WeakMap<World, number[]>();
const ysOf = (w: World): number[] => {
  let ys = yCache.get(w);
  if (!ys) yCache.set(w, (ys = w.p.map(yP)));
  return ys;
};
const pointAt = (w: World, s: number, days: number): Vec3 => {
  const c = Math.max(1, Math.min(days, s));
  const i = Math.floor(c), f = c - i;
  const ys = ysOf(w);
  const lp = (d: number): number => ys[d - 1];
  const y = i >= days ? lp(days) : lp(i) + (lp(i + 1) - lp(i)) * f;
  return [xDay(c, days), y, 0];
};

/** Punkty całej ścieżki (dni 1…days) i dzień pierwszego alarmu, liczone raz na świat; klatka tylko ucina ścieżkę. */
const pathCache = new WeakMap<World, { days: number; pts: Vec3[]; fa: Map<string, number> }>();
const cachedPath = (w: World, days: number): { days: number; pts: Vec3[]; fa: Map<string, number> } => {
  let c = pathCache.get(w);
  if (!c || c.days !== days) pathCache.set(w, (c = { days, pts: Array.from({ length: days }, (_, k) => pointAt(w, k + 1, days)), fa: new Map() }));
  return c;
};
const cachedFirstAlarm = (w: World, days: number, looks: readonly number[], key: string, value: number): number => {
  const fa = cachedPath(w, days).fa;
  let v = fa.get(key);
  if (v === undefined) fa.set(key, (v = firstAlarm(w, looks, value)));
  return v;
};
/** Wylicza z góry punkty ścieżek (dla animacji 200 światów). */
export function warmPaths(worlds: readonly World[], days: number): void {
  for (const w of worlds) cachedPath(w, days);
}
/** Ścieżka ucięta w dniu `shown` (także ułamkowym): dni ≤ shown z pamięci, reszta w punkcie ucięcia. */
const cutPath = (w: World, days: number, shown: number): Vec3[] => {
  const pts = cachedPath(w, days).pts;
  if (shown >= days) return pts.slice();
  const n = Math.max(1, Math.floor(shown)), out = pts.slice(0, n), tail = pointAt(w, shown, days);
  for (let d = n + 1; d <= days; d++) out.push([tail[0], tail[1], tail[2]]);
  return out;
};

export function pathsScene(inp: PathsInput): SceneSpec {
  const { worlds, days, looks } = inp;
  const shown = inp.shown ?? days;
  const decide = inp.rules.find((r) => r.decides);
  const actors: ActorSpec[] = [...axesP(days)];
  actors.push({
    kind: 'lines', id: 'progi',
    series: inp.rules.map((r, i) => ({ key: `r${i}`, points: [[XL, yP(r.value), 0.05], [XR, yP(r.value), 0.05]] as Vec3[], color: 'accent' as Color, width: 2, dashed: r.dashed, tags: ['prog'] })),
  });
  const labels: LabelItem[] = inp.rules.map((r, i) => ({ key: `r${i}`, pos: [XR, yP(r.value) + (r.dashed ? -0.55 : 0.55), 0.1] as Vec3, text: r.label, style: 'normal' as const, color: 'accent' as Color, anchor: 'right' as const, tags: ['prog'] }));
  const series: LineSeries[] = [];
  const dots: BlockItem[] = [];
  const idx = Array.from({ length: days }, (_, k) => k + 1);
  const faKey = decide ? `${looks.join(',')}|${decide.value}` : '';
  worlds.forEach((w, wi) => {
    const fa = decide ? cachedFirstAlarm(w, days, looks, faKey, decide.value) : 0;
    const alarm = fa > 0 && fa <= shown;
    if (inp.single) {
      const cut = fa > 0 ? fa : days;
      series.push(
        { key: 'main', points: idx.map((d) => pointAt(w, Math.min(d, cut, shown), days)), color: 'blue', width: 3, tags: ['sciezka'] },
        { key: 'rest', points: idx.map((d) => pointAt(w, Math.min(Math.max(d, cut), shown), days)), color: 'blue', width: 2, opacity: 0.3, tags: ['sciezka'] },
      );
      for (const d of looks) {
        if (d > shown + 1e-9 && !(inp.extraDots ?? []).includes(d)) continue;
        const lit = decide !== undefined && d === fa && alarm;
        const after = fa > 0 && d > fa;
        dots.push({ key: `d${d}`, pos: [xDay(d, days), yP(w.p[d - 1]), 0.15], size: [0.42, 0.42, 0.42], color: lit ? 'accent' : 'blue', opacity: after ? 0.35 : 1, glow: lit, tags: lit ? ['alarm'] : ['sciezka'], info: `dzień ${fmtInt(d)}: p = ${fmtP(w.p[d - 1])}` });
      }
      if (inp.markDay !== undefined && inp.markDay <= shown) {
        const d = inp.markDay;
        labels.push({ key: 'mark', pos: [xDay(d, days) + 0.4, yP(w.p[d - 1]) - 0.7, 0.2], text: `dzień ${fmtInt(d)}: p = ${fmtP(w.p[d - 1])}`, style: 'value', color: alarm && d === fa ? 'accent' : 'blue', anchor: 'left', tags: ['alarm'] });
      }
    } else {
      series.push({ key: `w${wi}`, points: cutPath(w, days, shown), color: alarm ? 'orange' : 'blue', width: 1, opacity: alarm ? 0.55 : 0.22, tags: [alarm ? 'alarm' : 'sciezka'] });
      if (alarm) dots.push({ key: `a${wi}`, pos: [xDay(fa, days), yP(w.p[fa - 1]), 0.15], size: [0.26, 0.26, 0.26], color: 'accent', glow: true, tags: ['alarm'], info: `świat ${fmtInt(wi + 1)}: alarm w dniu ${fmtInt(fa)}, p = ${fmtP(w.p[fa - 1])}` });
    }
  });
  actors.push({ kind: 'lines', id: 'sciezki', series });
  actors.push({ kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots, glowMinSize: 0.3 });
  (inp.counters ?? []).forEach((t, i) => labels.push({ key: `c${i}`, pos: [XR, TOP - i * 0.95, 0.1], text: t, style: 'value', color: i === 0 ? 'orange' : 'ink', anchor: 'right', tags: ['licznik'] }));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: inp.caption };
}

// ───────────────────────────── słupki ─────────────────────────────

export interface Bar {
  key: string;
  label: string;
  value: number;
  color: Color;
  top?: string;
  info?: string;
}

/** Słupki na osi kategorii: wartość 0…yMax; `ref` — pozioma linia odniesienia. */
export function barsScene(o: { bars: readonly Bar[]; yMax: number; yTitle: string; xTitle: string; yFmt: (v: number) => string; ticks: number; ref?: { value: number; label: string }; counters?: readonly string[]; caption: string }): SceneSpec {
  const n = o.bars.length, slot = (XR - XL) / n, w = Math.min(1.6, slot * 0.7);
  const yOf = (v: number): number => YB + (Math.min(v, o.yMax) / o.yMax) * (YT - YB);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [XL, YB, 0], to: [XR, YB, 0], ticks: o.bars.map((b, i) => ({ t: (i + 0.5) / n, label: b.label })), title: o.xTitle },
    { kind: 'axis', id: 'os-y', from: [XL, YB, 0], to: [XL, YT, 0], ticks: axisTicks([0, o.yMax], o.ticks, o.yFmt), tickDir: [-1, 0, 0], title: o.yTitle },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: o.bars.map((b, i) => {
      const h = Math.max(0.001, yOf(b.value) - YB);
      return { key: b.key, pos: [XL + (i + 0.5) * slot, YB + h / 2, 0], size: [w, h, 0.2], color: b.color, tags: ['slupek'], info: b.info };
    }) },
  ];
  const labels: LabelItem[] = o.bars.filter((b) => b.top).map((b) => ({ key: b.key, pos: [XL + (o.bars.indexOf(b) + 0.5) * slot, yOf(b.value) + 0.55, 0.2] as Vec3, text: b.top!, style: 'value' as const, color: b.color === 'orange' ? 'orange' : 'ink', anchor: 'center' as const, tags: ['slupek'] }));
  if (o.ref) {
    actors.push({ kind: 'lines', id: 'odniesienie', series: [{ key: 'ref', points: [[XL, yOf(o.ref.value), 0.3], [XR, yOf(o.ref.value), 0.3]], color: 'ink', width: 2, dashed: true, tags: ['prog'] }] });
    labels.push({ key: 'ref', pos: [XR, yOf(o.ref.value) + 0.55, 0.3], text: o.ref.label, style: 'normal', color: 'ink', anchor: 'right', tags: ['prog'] });
  }
  (o.counters ?? []).forEach((t, i) => labels.push({ key: `c${i}`, pos: [XR, TOP - i * 0.95, 0.1], text: t, style: 'value', color: 'ink', anchor: 'right', tags: ['licznik'] }));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: o.caption };
}

export const pctText = (x: number): string => fmtPct(x, 1);
export const ALPHA_TXT = fmtNum(ALPHA);
