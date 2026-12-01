/**
 * Lekcja 8.G1 — kluczowy obraz karty:
 *   TOP    — 40 klocków w rzędzie (kolejność wejść; pomarańczowy = przycięcie, niebieski = gładko), klamry serii z numerami,
 *            licznik serii; w kroku „liczby” — słupki czasu klatki pokolorowane względem mediany;
 *   MIDDLE — szary odczyt testu, który tu nie pasuje (krok 1), długości serii przycięć (efekt);
 *   BOTTOM — dodatki autora na pasie świata bez efektu: oś przed krokiem „p”, krzywa dzwonu, znacznik 13, podpisy ogonów.
 * Świat bez efektu (dokładny rozkład liczby serii) i histogram tasowań rysuje szablon.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { CARD_AREA, CARD_CAMERA, BANDS, nullFrame, valueAxis, type Band, type CardCtx, type DiscreteNull } from '../../engine/testCard';
import { unitsPerPixel } from '../../engine/pixels';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { N_CLIP, N_SMOOTH, P_USUAL, medianSplit, runMoments, runsOf, runsPmf, type Data } from './model';

export type C = CardCtx<Data>;
const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);
const MOM = runMoments(N_CLIP, N_SMOOTH);
/** Najwyższa liczba serii na osi (słupki co 1: 48 przedziałów histogramu szablonu = 48 liczb). */
const R_MAX_AXIS = 49;

/** Świat bez efektu: dokładny rozkład liczby serii przy losowej kolejności tych samych przycięć i gładkich wejść. */
export const nullDist: DiscreteNull = {
  kind: 'discrete',
  name: () => `losowa kolejność ${fmtInt(N_CLIP)} P i ${fmtInt(N_SMOOTH)} ·`,
  short: () => `losowo ${fmtInt(N_CLIP)} P + ${fmtInt(N_SMOOTH)} ·`,
  axisTitle: 'liczba serii',
  statLabel: 'R',
  digits: 0,
  center: MOM.mean,
  tails: 'two-sided',
  showFrom: 'pwartosc',
  pmf: () => {
    const p = runsPmf(N_CLIP, N_SMOOTH);
    return Array.from({ length: R_MAX_AXIS - 1 }, (_, i) => ({ x: i + 2, p: p[i + 2] ?? 0 }));
  },
};

// ───────────────────────────── górny pas: rząd wejść ─────────────────────────────

export interface TopOptions {
  /** Ile pierwszych pozycji (0…N) ma już klamry (animacja kroku 2); null = bez klamer. */
  bracketsUpTo: number | null;
  /** Słupki czasu klatki zamiast klocków P/·. */
  frames: number[] | null;
  band?: Band;
  title?: string;
}

export function topBand(seq: readonly number[], o: TopOptions): ActorSpec[] {
  const b = o.band ?? BANDS.top;
  const n = seq.length;
  const pitch = (b.x1 - b.x0) / n;
  const size = pitch * 0.8;
  const xOf = (i: number): number => b.x0 + (i + 0.5) * pitch;
  const rowY = b.y1 - 58 * U;
  const base = rowY - size / 2;
  const items: BlockItem[] = [];
  let signs: number[];
  let runsIdx: Array<{ from: number; to: number }>;
  if (o.frames) {
    const ms = medianSplit(o.frames);
    const lo = Math.min(...o.frames);
    const hi = Math.max(...o.frames);
    const hOf = (v: number): number => (6 + ((v - lo) / Math.max(hi - lo, 1e-9)) * 34) * U;
    o.frames.forEach((v, i) => {
      const h = hOf(v);
      const color: Color = ms.signs[i] === 1 ? 'orange' : ms.signs[i] === 0 ? 'blue' : 'neutral';
      items.push({ key: `w${i}`, pos: [xOf(i), base + h / 2, 0], size: [size, h, 0.05], color, info: `wejście ${i + 1}: ${fmtFixed(v, 1)} ms` });
    });
    signs = ms.signs;
    const keptIdx = signs.map((s, i) => (s >= 0 ? i : -1)).filter((i) => i >= 0);
    runsIdx = runsOf(keptIdx.map((i) => signs[i])).map((r) => ({ from: keptIdx[r.start], to: keptIdx[r.start + r.len - 1] }));
  } else {
    seq.forEach((v, i) => items.push({ key: `w${i}`, pos: [xOf(i), rowY, 0], size: [size, size, 0.05], color: v === 1 ? 'orange' : 'blue', info: `wejście ${i + 1}: ${v === 1 ? 'przycięcie' : 'gładko'}` }));
    signs = [...seq];
    runsIdx = runsOf(seq).map((r) => ({ from: r.start, to: r.start + r.len - 1 }));
  }
  const by = base - 7 * U;
  const tick = 4 * U;
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  let shown = 0;
  runsIdx.forEach((r, j) => {
    const visible = o.bracketsUpTo !== null && r.to + 1 <= o.bracketsUpTo + 1e-9;
    if (visible) shown++;
    const x0 = xOf(r.from) - size / 2;
    const x1 = xOf(r.to) + size / 2;
    series.push({ key: `k${j}`, points: [[x0, by + tick, 0.02], [x0, by, 0.02], [x1, by, 0.02], [x1, by + tick, 0.02]], color: 'ink', width: 2, opacity: visible ? 1 : 0, tags: ['serie'] });
    // numery serii tylko w rzędzie P/· (przy czasach klatki serie po jednym wejściu są za wąskie na podpis)
    if (!o.frames) labels.push({ key: `n${j}`, pos: [(x0 + x1) / 2, by - (j % 2 === 0 ? 11 : 29) * U, 0], text: fmtInt(j + 1), style: 'muted', anchor: 'center', opacity: visible ? 1 : 0, tags: ['serie'] });
  });
  const counted = o.bracketsUpTo !== null;
  labels.push(
    { key: 'title', pos: [b.x0, b.y1 - 10 * U, 0], text: o.title ?? (o.frames ? 'czas klatki (ms), kolejno →' : `${fmtInt(n)} wejść do Tunelu, kolejno →`), style: 'title', anchor: 'left', keepLit: true },
    { key: 'count', pos: [b.x1, b.y1 - 10 * U, 0], text: `serie: ${fmtInt(shown)}`, style: 'value', anchor: 'right', opacity: counted ? 1 : 0, tags: ['serie'] },
    {
      key: 'legend',
      pos: [b.x0, by - 50 * U, 0],
      text: o.frames ? 'pomarańczowe: powyżej mediany · niebieskie: poniżej' : 'pomarańczowe: przycięcie · niebieskie: gładko',
      style: 'muted',
      anchor: 'left',
    },
  );
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'wejscia', shape: 'box', items },
    { kind: 'lines', id: 'klamry', series },
    { kind: 'labels', id: 'wejscia-podpisy', items: labels },
  ];
  if (o.frames) {
    const ms = medianSplit(o.frames);
    const lo = Math.min(...o.frames);
    const hi = Math.max(...o.frames);
    const my = base + (6 + ((ms.median - lo) / Math.max(hi - lo, 1e-9)) * 34) * U;
    actors.push({ kind: 'lines', id: 'mediana', series: [{ key: 'm', points: [[b.x0, my, 0.06], [b.x1, my, 0.06]], color: 'ink', width: 2, dashed: true }] });
  }
  return actors;
}

// ───────────────────────────── środkowy pas ─────────────────────────────

function middleBand(c: C): ActorSpec {
  const b = BANDS.middle;
  const chi = !c.reached('serie');
  const eff = c.reached('efekt');
  const clipRuns = runsOf(c.data.seq).filter((r) => r.value === 1);
  const expectedClipRuns = (N_CLIP * (N_SMOOTH + 1)) / (N_CLIP + N_SMOOTH);
  const framesOn = c.stepId === 'liczby' && c.env.params.kolumna !== false;
  const items: LabelItem[] = [
    { key: 'liczby', pos: [b.x0, b.y1 - 14 * U, 0], text: `niżej nadal przycięcia (R = ${fmtInt(c.result.statistic)})`, style: 'muted', anchor: 'left', opacity: framesOn ? 1 : 0 },
    { key: 'chi1', pos: [b.x0, b.y1 - 14 * U, 0], text: 'test zgodności (nie pasuje):', style: 'muted', color: 'neutral', anchor: 'left', opacity: chi ? 1 : 0 },
    { key: 'chi2', pos: [b.x0, b.y1 - 36 * U, 0], text: `przycięcia ${fmtInt(N_CLIP)} / ${fmtInt(N_CLIP + N_SMOOTH)} = ${fmtPct(N_CLIP / (N_CLIP + N_SMOOTH))}, zwykle ${fmtPct(P_USUAL)}`, style: 'muted', color: 'neutral', anchor: 'left', opacity: chi ? 1 : 0 },
    { key: 'eff1', pos: [b.x0, b.y1 - 14 * U, 0], text: `u nas: ${fmtInt(clipRuns.length)} serii przycięć po ${fmtNum(N_CLIP / clipRuns.length, 1)} wejścia`, style: 'normal', color: 'orange', anchor: 'left', opacity: eff ? 1 : 0, tags: ['efekt'] },
    { key: 'eff2', pos: [b.x0, b.y1 - 36 * U, 0], text: `losowo: średnio ${fmtNum(expectedClipRuns, 1)} serii po ${fmtNum(N_CLIP / expectedClipRuns, 1)} wejścia`, style: 'normal', color: 'blue', anchor: 'left', opacity: eff ? 1 : 0, tags: ['efekt'] },
  ];
  return { kind: 'labels', id: 'srodek', items };
}

// ───────────────────────────── dolny pas: dodatki autora ─────────────────────────────

const BELL_POINTS = 121;

function bottomExtras(r: TestResult, c: C): ActorSpec[] {
  const f = nullFrame(nullDist, r, BANDS.bottom);
  const before = c.reached('tasowanie') && !c.reached('pwartosc');
  const bell = c.reached('srednia');
  const mark = c.reached('srednia') && !c.reached('pwartosc');
  const tailsOn = c.reached('pwartosc');
  const [d0, d1] = f.domain;
  const pdf = (v: number): number => Math.exp(-0.5 * ((v - MOM.mean) / MOM.sd) ** 2) / (MOM.sd * Math.sqrt(2 * Math.PI));
  const pts = Array.from({ length: BELL_POINTS }, (_, i) => {
    const v = d0 + ((d1 - d0) * i) / (BELL_POINTS - 1);
    return [f.x(v), f.axisY + f.h(pdf(v)), 0.04] as [number, number, number];
  });
  const obs = r.statistic;
  const markTop = f.top + 0.35;
  const out: ActorSpec[] = [];
  if (before) out.push(valueAxis('serie-os', f.domain, f.band.x0, f.band.x1, f.axisY, nullDist.axisTitle, (v) => fmtNum(v)));
  out.push(
    {
      kind: 'lines',
      id: 'dzwon',
      series: [
        { key: 'dzwon', points: pts, color: 'ink', width: 2, opacity: bell ? 1 : 0, tags: ['dzwon'] },
        { key: 'znacznik', points: [[f.x(obs), f.axisY, 0.05], [f.x(obs), markTop, 0.05]], color: 'accent', width: 3, opacity: mark ? 1 : 0, tags: ['wynik'] },
      ],
    },
    {
      kind: 'labels',
      id: 'dol-podpisy',
      items: [
        { key: 'tytul', pos: [f.band.x0, f.band.y1, 0], text: `tasowania tych samych ${fmtInt(N_CLIP)} P i ${fmtInt(N_SMOOTH)} ·`, style: 'title', anchor: 'left', opacity: before ? 1 : 0, keepLit: true },
        { key: 'dzwon', pos: [f.band.x1, f.top + 0.2, 0], text: `dzwon: średnia ${fmtNum(MOM.mean, 1)}, rozrzut ${fmtFixed(MOM.sd, 2)}`, style: 'normal', anchor: 'right', opacity: bell ? 1 : 0, tags: ['dzwon'] },
        { key: 'znacznik', pos: [f.x(obs), markTop + 0.35, 0], text: `R = ${fmtInt(obs)}`, style: 'value', color: 'accent', anchor: 'center', opacity: mark ? 1 : 0, tags: ['wynik'] },
        { key: 'malo', pos: [f.band.x0, f.axisY + 2.2, 0], text: 'za mało = skupianie', style: 'normal', color: 'accent', anchor: 'left', opacity: tailsOn ? 1 : 0, tags: ['ogon'] },
        { key: 'duzo', pos: [f.x(2 * MOM.mean - obs + 0.6), f.axisY + 2.2, 0], text: 'za dużo serii = naprzemienność', style: 'normal', color: 'accent', anchor: 'left', opacity: tailsOn ? 1 : 0, tags: ['ogon'] },
      ],
    },
  );
  return out;
}

/** Scena autora dla kroku karty. */
export function keyImage(c: C, bracketsUpTo?: number | null): ActorSpec[] {
  const framesOn = c.stepId === 'liczby' && c.env.params.kolumna !== false;
  const upTo = bracketsUpTo !== undefined ? bracketsUpTo : c.reached('serie') ? c.data.seq.length : null;
  return [
    ...topBand(c.data.seq, { bracketsUpTo: framesOn ? c.data.frames.length : upTo, frames: framesOn ? c.data.frames : null }),
    middleBand(c),
    ...bottomExtras(c.result, c),
  ];
}
