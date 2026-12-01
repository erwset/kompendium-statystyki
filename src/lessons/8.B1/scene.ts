/**
 * Lekcja 8.B1 — kluczowy obraz karty i wspólne kawałki scen:
 *   TOP    — dwa rzędy sesji (niebieski przed, pomarańczowy po), mediany (kreska), średnie (kreska przerywana), klamra różnicy miary,
 *   MIDDLE — licznik wyliczanych podziałów i podziałów co najmniej tak skrajnych,
 *   BOTTOM — rozkład permutacyjny (świat bez efektu) rysuje szablon z NULL_DIST; w animacji wyliczania słupki rosną porcjami.
 * histActors — histogram różnic z osią i wynikiem dla piaskownicy, pułapek i zadań (bez szablonu).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import { BANDS, dotRows, nullActors, nullFrame, valueAxis, type Band, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, BlockItem, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { MEASURES, binsOf, detailsOf, extremeAmong, partialCounts, statOf, type Bins, type MeasureId } from './model';

export const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;

const binMemo = new WeakMap<TestResult, Bins>();
export function binsFor(r: TestResult): Bins {
  let b = binMemo.get(r);
  if (!b) {
    b = binsOf(detailsOf(r).diffs, r.statistic);
    binMemo.set(r, b);
  }
  return b;
}

/** Świat bez efektu: rozkład permutacyjny w koszykach; wysokość = gęstość (udział / szerokość koszyka), jak histogram symulacji. */
export const NULL_DIST: DiscreteNull = {
  kind: 'discrete',
  name: () => 'rozkład permutacyjny',
  short: (r) => `${fmtInt(detailsOf(r).total)} podziałów`,
  axisTitle: 'różnica miary (ms)',
  statLabel: 'różnica',
  digits: 2,
  showFrom: 'wyliczenie',
  pmf: (r) => {
    const b = binsFor(r);
    return b.counts.map((c, i) => ({ x: b.start + (i + 0.5) * b.width, p: c / b.total / b.width }));
  },
  extreme: (x, r) => {
    const b = binsFor(r);
    return x < b.tL || x > b.tR;
  },
};

/** Rozkład permutacyjny w trakcie wyliczania: pierwsze k podziałów (te same koszyki i skala co całość), bez podpisu p. */
const fullMemo = new WeakMap<TestResult, { actors: ActorSpec[]; frame: ReturnType<typeof nullFrame> }>();
export function partialNull(r: TestResult, k: number): ActorSpec[] {
  const b = binsFor(r);
  let full = fullMemo.get(r);
  if (!full) {
    full = { actors: nullActors(NULL_DIST, r, BANDS.bottom), frame: nullFrame(NULL_DIST, r, BANDS.bottom) };
    fullMemo.set(r, full);
  }
  const f = full.frame;
  const part = partialCounts(b, detailsOf(r).diffs, k);
  return full.actors.map((a): ActorSpec => {
    if (a.kind === 'blocks' && a.id === 'null-bars') {
      return {
        ...a,
        items: a.items.map((it, i) => {
          const hh = Math.max(f.h(part[i] / b.total / b.width), 0.001);
          const size = it.size as Vec3;
          return { ...it, pos: [it.pos[0], f.axisY + hh / 2, it.pos[2]] as Vec3, size: [size[0], hh, size[2]] as Vec3 };
        }),
      };
    }
    if (a.kind === 'labels' && a.id === 'null-labels') return { ...a, items: a.items.map((l) => (l.key === 'p' ? { ...l, opacity: 0 } : l)) };
    return a;
  });
}

export interface DataBandOptions {
  /** Krycie znaczników median i średnich. */
  marks: number;
  /** Krycie klamry różnicy wybranej miary. */
  brace: number;
  band?: Band;
  id?: string;
}

/** Dziedzina osi: okrągłe granice co 5 ms, co najmniej 15–35 ms. */
export function domainOf(...groups: Array<readonly number[]>): [number, number] {
  let lo = 15;
  let hi = 35;
  for (const g of groups) for (const v of g) {
    lo = Math.min(lo, Math.floor(v / 5) * 5);
    hi = Math.max(hi, Math.ceil(v / 5) * 5);
  }
  return [lo, hi];
}

/** Rzędy sesji z medianami (kreska), średnimi (przerywana) i klamrą różnicy wybranej miary. */
export function dataBand(before: readonly number[], after: readonly number[], measure: MeasureId, o: DataBandOptions): ActorSpec[] {
  const id = o.id ?? 'dane';
  const band = o.band ?? BANDS.top;
  const rows = dotRows({
    id,
    groups: [
      { values: before, color: 'blue', name: 'przed' },
      { values: after, color: 'orange', name: 'po' },
    ],
    domain: domainOf(before, after),
    band,
    axisTitle: 'czas klatki sesji (ms)',
  });
  const groups = [before, after];
  const series: LineSeries[] = [];
  groups.forEach((g, gi) => {
    const lo = rows.rowBase[gi] - 0.1;
    const hi = rows.rowTop[gi] + 0.25;
    const med = rows.x(statOf(g, 'mediana'));
    const avg = rows.x(statOf(g, 'srednia'));
    series.push({ key: `med${gi}`, points: [[med, lo, 0.05], [med, hi, 0.05]], color: 'ink', width: 3, opacity: o.marks, tags: ['mediana'] });
    series.push({ key: `avg${gi}`, points: [[avg, lo, 0.05], [avg, hi, 0.05]], color: 'muted', width: 2, dashed: true, opacity: o.marks, tags: ['srednia'] });
  });
  const mB = statOf(before, measure);
  const mA = statOf(after, measure);
  const by = rows.rowBase[0] - 0.35;
  series.push({ key: 'brace', points: [[rows.x(mB), by, 0.07], [rows.x(mA), by, 0.07]], color: 'accent', width: 4, opacity: o.brace, tags: ['roznica'] });
  const plural = measure === 'mediana' ? 'mediany' : measure === 'srednia' ? 'średnie' : MEASURES[measure].name;
  const labels: LabelItem[] = [
    { key: 'summary', pos: [band.x1, band.y1 + 0.2, 0], text: `${plural} ${fmtFixed(mB, 2)} → ${fmtFixed(mA, 2)} ms`, style: 'value', anchor: 'right', opacity: o.marks, tags: ['mediana', 'srednia'] },
    { key: 'brace', pos: [band.x1, by, 0], text: `różnica ${fmtFixed(mA - mB, 2)} ms`, style: 'value', color: 'accent', anchor: 'right', opacity: o.brace, tags: ['roznica'] },
  ];
  return [...rows.actors, { kind: 'lines', id: `${id}-marks`, series }, { kind: 'labels', id: `${id}-labels`, items: labels }];
}

/** Licznik w pasie MIDDLE: ile podziałów już wyliczono (k) i ile z nich jest co najmniej tak skrajnych. */
export function counterActors(r: TestResult, k: number | null, show: number): ActorSpec[] {
  const band = BANDS.middle;
  const d = detailsOf(r);
  const counted = k === null ? 0 : k;
  const ext = extremeAmong(d.diffs, r.statistic, counted);
  const labels: LabelItem[] = [
    { key: 'count', pos: [band.x0, band.y1 - 0.45, 0], text: k === null ? `podziałów do wyliczenia: ${fmtInt(d.total)}` : `podziały: ${fmtInt(counted)} z ${fmtInt(d.total)}`, style: 'value', anchor: 'left', opacity: show, tags: ['podzialy'] },
    { key: 'tail', pos: [band.x0, band.y1 - 1.25, 0], text: `co najmniej tak skrajne: ${fmtInt(ext)}`, style: 'value', color: 'accent', anchor: 'left', opacity: k === null ? 0 : show, tags: ['ogon'] },
  ];
  return [{ kind: 'labels', id: 'licznik', items: labels }];
}

/** Histogram różnic (własna oś, symetryczna wokół zera) z wynikiem i ogonami — piaskownica, pułapki, zadania. */
export function histActors(diffs: ArrayLike<number>, obs: number, band: Band, id: string, title = 'różnica miary: po − przed (ms)'): ActorSpec[] {
  const b = binsOf(diffs, obs);
  const end = b.start + b.width * b.counts.length;
  const m = Math.max(1, Math.ceil(Math.max(Math.abs(b.start), Math.abs(end), Math.abs(obs))));
  const domain: [number, number] = [-m, m];
  const axisY = band.y0 + 0.9;
  const top = band.y1 - 0.9;
  const x = linearScale(domain, [band.x0, band.x1]);
  const max = Math.max(1, ...b.counts);
  const w = ((band.x1 - band.x0) * b.width) / (2 * m);
  const items: BlockItem[] = b.counts.map((c, i) => {
    const mid = b.start + (i + 0.5) * b.width;
    const hh = Math.max((c / max) * (top - axisY), 0.001);
    return { key: `${id}${i}`, pos: [x(mid), axisY + hh / 2, 0], size: [w * 0.9, hh, 0.05], color: mid < b.tL || mid > b.tR ? 'accent' : 'blueSoft', opacity: c > 0 ? 1 : 0, tags: ['rozklad'] };
  });
  const ox = x(obs);
  return [
    { kind: 'blocks', id: `${id}-bars`, shape: 'box', items },
    valueAxis(`${id}-axis`, domain, band.x0, band.x1, axisY, title, (v) => fmtNum(v)),
    { kind: 'lines', id: `${id}-obs`, series: [{ key: 'obs', points: [[ox, axisY, 0.06], [ox, top + 0.2, 0.06]], color: 'accent', width: 3, tags: ['wynik'] }] },
    { kind: 'labels', id: `${id}-labels`, items: [{ key: 'obs', pos: [ox, top + 0.55, 0], text: `wynik ${fmtFixed(obs, 2)}`, style: 'value', color: 'accent', anchor: 'center', tags: ['wynik'] }] },
  ];
}
