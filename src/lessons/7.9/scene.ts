/**
 * Lekcja 7.9 — sceny: drzewo ścieżek (kroki 1–4, 7, 8), pasek tygodni (krok 5, pułapka 1),
 * słupki „szansa, że coś wyjdzie” (krok 6), siatka ścieżek (piaskownica), kropki p (pułapka 2).
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { ALPHA, HARDWARE, MEASURES, NH, NM, NW, PATHS, WINDOWS, pathIndex, pathName, pathParts, type SimResult } from './model';

/** Wartość p zawsze z trzema miejscami (rozdzielczość 1/201 i 1/101). */
export const fmtPv = (p: number): string => fmtFixed(p, 3);

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 13, viewWidth: 14 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 9, viewWidth: 13.3 };

// ───────────────────────────── drzewo ─────────────────────────────

const ROOT: Vec3 = [-5.6, 0.3, 0];
const X_M = -3.9, X_H = -1.2, X_L = 1.2, TOP = 5.1, LEAF_GAP = 0.18, TRIPLE = 0.62;
const leafY = (k: number): number => {
  const [m, h, w] = pathParts(k);
  return TOP - (m * NH + h) * TRIPLE - w * LEAF_GAP;
};
const hwY = (m: number, h: number): number => leafY(pathIndex(m, h, 1));
const measureY = (m: number): number => (hwY(m, 0) + hwY(m, NH - 1)) / 2;

export type LeafState = 'unchecked' | 'checked' | 'alarm' | 'few';
export interface TreeOptions {
  /** Wartości p 48 ścieżek (NaN = za mało sesji). */
  p: Float64Array | null;
  /** Które ścieżki są już sprawdzone (pokazują kolor i p). */
  shown: (k: number) => boolean;
  threshold: number;
  /** Ścieżki pogrubione (droga raportu). */
  report: readonly number[];
  /** Ścieżki w centrum uwagi; reszta przygaszona (plan, nowy tydzień). Brak = wszystkie. */
  focus?: readonly number[];
  /** Podpis przy liściu. */
  leafLabel?: { k: number; text: string } | null;
  /** Napisy w prawym dolnym rogu (od góry). */
  counters: string[];
  /** Nadpisane p dla wybranych ścieżek (nowy tydzień). */
  override?: { k: number; p: number } | null;
  opacity?: number;
}

export function leafState(p: number | undefined, shown: boolean, threshold: number): LeafState {
  if (!shown || p === undefined) return 'unchecked';
  if (Number.isNaN(p)) return 'few';
  return p < threshold ? 'alarm' : 'checked';
}

export function treeActors(o: TreeOptions): ActorSpec[] {
  const op = o.opacity ?? 1;
  const focus = o.focus ? new Set(o.focus) : null;
  const report = new Set(o.report);
  const pOf = (k: number): number | undefined => (o.override && o.override.k === k ? o.override.p : o.p?.[k]);
  const dim = (k: number): number => (focus && !focus.has(k) ? 0.2 : 1);
  const leaves: BlockItem[] = [];
  for (let k = 0; k < PATHS; k++) {
    const st = leafState(pOf(k), o.shown(k), o.threshold);
    const p = pOf(k);
    leaves.push({
      key: k, pos: [X_L, leafY(k), 0], size: 0.16,
      color: st === 'alarm' ? 'accent' : st === 'checked' ? 'blue' : st === 'few' ? 'muted' : 'neutral',
      opacity: op * dim(k) * (st === 'unchecked' ? 0.5 : 1), glow: st === 'alarm' && dim(k) === 1 && op > 0.5,
      tags: st === 'alarm' ? ['alarm'] : st === 'checked' ? ['sprawdzona'] : [],
      info: `${pathName(k)}: ${st === 'unchecked' ? 'jeszcze nie sprawdzona' : st === 'few' ? 'za mało sesji' : `p = ${fmtPv(p as number)}`}`,
    });
  }
  // gałęzie: korzeń → miara (4), miara → sprzęt (16), sprzęt → okno (48); stała liczba serii
  const series: LineSeries[] = [];
  const anyIn = (ks: number[], f: (k: number) => boolean): boolean => ks.some(f);
  const branch = (key: string, a: Vec3, b: Vec3, ks: number[]): void => {
    const onReport = anyIn(ks, (k) => report.has(k));
    const checked = anyIn(ks, (k) => o.shown(k));
    const inFocus = !focus || anyIn(ks, (k) => focus.has(k));
    series.push({
      key, points: [a, b], color: onReport ? 'orange' : checked ? 'blueSoft' : 'grid',
      width: onReport ? 4 : checked ? 2 : 1, opacity: op * (inFocus ? 1 : 0.2), tags: onReport ? ['raport'] : [],
    });
  };
  for (let m = 0; m < NM; m++) {
    const ksM = Array.from({ length: NH * NW }, (_, i) => m * NH * NW + i);
    branch(`m${m}`, ROOT, [X_M, measureY(m), 0], ksM);
    for (let h = 0; h < NH; h++) {
      const ksH = [0, 1, 2].map((w) => pathIndex(m, h, w));
      branch(`h${m}-${h}`, [X_M, measureY(m), 0], [X_H, hwY(m, h), 0], ksH);
      for (let w = 0; w < NW; w++) branch(`w${pathIndex(m, h, w)}`, [X_H, hwY(m, h), 0], [X_L - 0.1, leafY(pathIndex(m, h, w)), 0], [pathIndex(m, h, w)]);
    }
  }
  const labels: LabelItem[] = [
    { key: 'korzen', pos: [ROOT[0], ROOT[1] + 0.25, 0], text: 'dane tygodnia', style: 'muted', anchor: 'bottom', opacity: op },
    { key: 'n-miara', pos: [X_M, TOP + 0.75, 0], text: 'miara', style: 'title', opacity: op },
    { key: 'n-sprzet', pos: [X_H, TOP + 0.75, 0], text: 'sprzęt', style: 'title', opacity: op },
    { key: 'n-okno', pos: [X_L, TOP + 0.75, 0], text: 'okno', style: 'title', opacity: op },
  ];
  for (let m = 0; m < NM; m++) {
    labels.push({ key: `m${m}`, pos: [X_M - 0.4, measureY(m) + 0.2, 0], text: MEASURES[m].name, anchor: 'bottom', opacity: op });
    for (let h = 0; h < NH; h++) labels.push({ key: `h${m}-${h}`, pos: [X_H - 0.15, hwY(m, h), 0], text: HARDWARE[h].name, style: 'muted', anchor: 'right', opacity: op * (focus && ![0, 1, 2].some((w) => focus.has(pathIndex(m, h, w))) ? 0.35 : 1) });
  }
  if (o.leafLabel) labels.push({ key: 'lisc', pos: [X_L + 0.2, leafY(o.leafLabel.k), 0], text: o.leafLabel.text, color: 'orange', anchor: 'left', opacity: op, tags: ['raport'] });
  o.counters.forEach((t, i) => labels.push({ key: `licznik${i}`, pos: [6.85, -5.35 - i * 0.55, 0], text: t, style: i === 0 ? 'value' : 'normal', anchor: 'right', opacity: op }));
  return [
    { kind: 'lines', id: 'galezie', series },
    { kind: 'blocks', id: 'liscie', shape: 'box', items: leaves, glowMinSize: 0.3 },
    { kind: 'labels', id: 'drzewo-podpisy', items: labels },
  ];
}

export const TREE_CAPTION = `Od lewej: miara, sprzęt, okno. W każdej trójce liści od góry: ${WINDOWS.map((w) => w.name).join(', ')}. Szary liść: jeszcze nie sprawdzony; niebieski: p ≥ próg; fioletowy świecący: p poniżej progu.`;

export function treeScene(o: TreeOptions, caption = TREE_CAPTION): SceneSpec {
  return { camera: CAM, actors: treeActors(o), caption };
}

// ───────────────────────────── pasek tygodni ─────────────────────────────

const COLS = 20;
export interface WeeksOptions {
  sim: SimResult;
  /** Czy tydzień j ma „odkrycie”. */
  find: (j: number) => boolean;
  /** Ile pierwszych tygodni już pokazano (reszta szara). */
  shown: number;
  title: string;
  counter: string;
  opacity?: number;
  /** Środek i odstęp siatki (piaskownica rysuje mniejszą). */
  center?: [number, number];
  pitch?: number;
  idPrefix?: string;
}

export function weeksActors(o: WeeksOptions): ActorSpec[] {
  const op = o.opacity ?? 1, pitch = o.pitch ?? 0.55, [cx, cy] = o.center ?? [0, 0.4], pre = o.idPrefix ?? '';
  const rows = Math.ceil(o.sim.weeks / COLS);
  const items: BlockItem[] = [];
  for (let j = 0; j < o.sim.weeks; j++) {
    const r = Math.floor(j / COLS), c = j % COLS, on = j < o.shown, hit = on && o.find(j);
    items.push({
      key: j, pos: [cx + (c - (COLS - 1) / 2) * pitch, cy + ((rows - 1) / 2 - r) * pitch, 0], size: pitch * 0.62,
      color: !on ? 'neutral' : hit ? 'accent' : 'blue', opacity: op * (on ? 1 : 0.35), glow: hit && op > 0.5,
      tags: hit ? ['odkrycie'] : [], info: `tydzień ${j + 1}: ${!on ? 'jeszcze nie policzony' : hit ? '„odkrycie”' : 'nic nie wyszło'}`,
    });
  }
  const top = cy + ((rows - 1) / 2) * pitch + pitch * 0.9, bottom = cy - ((rows - 1) / 2) * pitch - pitch * 0.9;
  return [
    { kind: 'blocks', id: `${pre}tygodnie`, shape: 'sphere', items, glowMinSize: pitch * 0.5 },
    { kind: 'labels', id: `${pre}tygodnie-podpisy`, items: [
      { key: 'tytul', pos: [cx, top, 0], text: o.title, style: 'title', anchor: 'bottom', opacity: op },
      { key: 'licznik', pos: [cx, bottom, 0], text: o.counter, style: 'value', color: 'accent', anchor: 'top', opacity: op, tags: ['odkrycie'] },
    ] },
  ];
}

// ───────────────────────────── słupki: szansa, że coś wyjdzie ─────────────────────────────

const BX = [-3.3, -0.8, 1.7, 4.2], B_Y0 = -3.6, B_H = 7.6, B_LEFT = -4.9, B_RIGHT = 5.6;
const byOf = (r: number): number => B_Y0 + r * B_H;

export function barsScene(rates: ReadonlyArray<{ k: number; rate: number }>, caption: string): SceneSpec {
  const indep = rates.map((r) => 1 - (1 - ALPHA) ** r.k);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [B_LEFT, B_Y0, 0], to: [B_LEFT, B_Y0 + B_H, 0], tickDir: [-1, 0, 0], title: 'szansa, że coś wyjdzie',
      ticks: [0, 0.25, 0.5, 0.75, 1].map((v) => ({ t: v, label: `${fmtInt(v * 100)}%` })), grid: { dir: [1, 0, 0], length: B_RIGHT - B_LEFT } },
    { kind: 'axis', id: 'os-x', from: [B_LEFT, B_Y0, 0], to: [B_RIGHT, B_Y0, 0], tickDir: [0, -1, 0], title: 'liczba sprawdzanych ścieżek',
      ticks: rates.map((r, i) => ({ t: (BX[i] - B_LEFT) / (B_RIGHT - B_LEFT), label: fmtCount(r.k, 'ścieżka', 'ścieżki', 'ścieżek') })) },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: rates.map((r, i) => {
      const h = Math.max(0.001, r.rate * B_H);
      return { key: r.k, pos: [BX[i], B_Y0 + h / 2, 0], size: [1, h, 0.2], color: 'orange', tags: ['symulacja'], info: `${fmtCount(r.k, 'ścieżka', 'ścieżki', 'ścieżek')}: ${fmtPct(r.rate, 1)} tygodni z „odkryciem”` };
    }) },
    { kind: 'lines', id: 'krzywe', series: [
      { key: 'niezalezne', points: rates.map((_, i) => [BX[i], byOf(indep[i]), 0.2] as Vec3), color: 'ink', width: 2, dashed: true, tags: ['niezalezne'] },
      { key: 'piec', points: [[B_LEFT, byOf(ALPHA), 0.15], [B_RIGHT, byOf(ALPHA), 0.15]], color: 'muted', width: 2, tags: ['prog'] },
    ] },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: rates.map((r, i) => ({ key: r.k, pos: [BX[i], byOf(indep[i]), 0.25] as Vec3, size: 0.18, color: 'ink', tags: ['niezalezne'] })) },
    { kind: 'labels', id: 'wartosci', items: [
      ...rates.map((r, i) => ({ key: `s${r.k}`, pos: [BX[i] - 0.1, byOf(r.rate) + 0.12, 0.3] as Vec3, text: fmtPct(r.rate, 1), style: 'value' as const, color: 'orange' as const, anchor: 'bottom' as const, tags: ['symulacja'] })),
      ...rates.map((r, i) => ({ key: `n${r.k}`, pos: [BX[i] + 0.55, byOf(indep[i]), 0.3] as Vec3, text: fmtPct(indep[i], 1), style: 'muted' as const, anchor: 'left' as const, tags: ['niezalezne'] })),
      { key: 'opis-n', pos: [BX[3] - 0.3, byOf(indep[3]) + 0.35, 0.3], text: 'gdyby ścieżki były niezależne', style: 'muted', anchor: 'right', tags: ['niezalezne'] },
      { key: 'opis-5', pos: [B_RIGHT, byOf(ALPHA) - 0.15, 0.3], text: `jeden test: ${fmtPct(ALPHA)}`, style: 'muted', anchor: 'top', tags: ['prog'] },
    ] },
  ];
  return { camera: CAM, actors, caption };
}

// ───────────────────────────── kropki p (pułapka 2) ─────────────────────────────

const P_LEFT = -5.2, P_RIGHT = 5.8, P_Y = -2.6;
export function pDotsScene(ps: readonly number[], title: string, counter: string): SceneSpec {
  const xOf = (p: number): number => P_LEFT + p * (P_RIGHT - P_LEFT);
  const stack = new Map<number, number>();
  const items: BlockItem[] = ps.map((p, j) => {
    const bin = Math.min(19, Math.floor(p * 20)), lvl = stack.get(bin) ?? 0;
    stack.set(bin, lvl + 1);
    const hit = p < ALPHA;
    return { key: j, pos: [xOf((bin + 0.5) / 20), P_Y + 0.3 + lvl * 0.42, 0], size: 0.36, color: hit ? 'accent' : 'blue', glow: hit, tags: hit ? ['alarm'] : [], info: `tydzień ${j + 1}: p = ${fmtPv(p)}` };
  });
  return {
    camera: CAM_TRAP,
    actors: [
      { kind: 'axis', id: 'os-p', from: [P_LEFT, P_Y, 0], to: [P_RIGHT, P_Y, 0], tickDir: [0, -1, 0], title: 'wartość p tej samej ścieżki w kolejnych tygodniach',
        ticks: [0, 0.25, 0.5, 0.75, 1].map((v) => ({ t: v, label: fmtFixed(v, 2) })) },
      { kind: 'lines', id: 'prog', series: [{ key: 'a', points: [[xOf(ALPHA), P_Y, 0.1], [xOf(ALPHA), P_Y + 5.6, 0.1]], color: 'ink', dashed: true, width: 2 }] },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items, glowMinSize: 0.25 },
      { kind: 'labels', id: 'p-podpisy', items: [
        { key: 'tytul', pos: [0.3, 3.75, 0], text: title, style: 'title' },
        { key: 'licznik', pos: [P_RIGHT, 3.1, 0], text: counter, style: 'value', color: 'accent', anchor: 'right', tags: ['alarm'] },
        { key: 'prog', pos: [xOf(ALPHA) + 0.1, P_Y + 5.4, 0.1], text: `p = ${fmtFixed(ALPHA, 2)}`, style: 'muted', anchor: 'left' },
      ] },
    ],
    caption: `Każda kropka to ta sama ścieżka w innym tygodniu bez efektu. Fioletowe świecące: p < ${fmtFixed(ALPHA, 2)}.`,
  };
}
