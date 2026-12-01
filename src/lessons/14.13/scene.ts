/**
 * 14.13 — sceny: wykres kalibracji (oś pozioma: szansa według modelu, pionowa: odsetek, który odszedł; kulki = koszyki
 * z wąsami przedziału Wilsona, przekątna = idealna kalibracja) i pod nim histogram wyników modelu.
 * Dwa układy: wysoki (kroki, piaskownica) z tabelą w rogu, szeroki (pułapki, zadania).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec } from '../../engine/types';
import { D_AUC, D_COST, D_RATE, D_SCORE, T_COST, truthOfScore, type BinPt, type Result } from './model';

export interface Layout {
  cam: CameraSpec;
  x0: number; y0: number; size: number;
  histBase: number; histH: number;
  /** Lewy brzeg i wysokość legendy (tylko układ wysoki). */
  legendX: number; legendY: number;
  /** Położenie podpisu histogramu. */
  histLabel: [number, number];
  ballMax: number;
}
export const TALL: Layout = {
  cam: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 },
  x0: -8.2, y0: -5.7, size: 9.2, histBase: -10.7, histH: 2, legendX: -11.4, legendY: 10.3, histLabel: [1.5, -9.9], ballMax: 1.25,
};
export const WIDE: Layout = {
  cam: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 19 },
  x0: -7, y0: -1.9, size: 7.6, histBase: -6.7, histH: 2.1, legendX: 1.5, legendY: 5.3, histLabel: [1.2, -5.6], ballMax: 1.05,
};

export interface TableRowSpec { id: string; name: string; result: Result; strong?: boolean }
export interface TableCols { ece: boolean; auc: boolean; brier: boolean; cost: boolean }

export interface CalSpec {
  layout: Layout;
  bins: readonly BinPt[];
  /** Liczba wszystkich graczy (skala kulek). */
  n: number;
  /** 0…1: pojawianie się kulek, wąsów i słupków (animacja). */
  grow?: number;
  /** Legenda i nazwa modelu nad wykresem (układ wysoki). */
  legend?: { model: string };
  threshold?: { t: number; truth: number };
  table?: OverlaySpec;
  caption: string;
}

export const fr = (x: number): string => fmtFixed(x, D_RATE);
const ink = 'ink' as const;

/** Średnica kulki: pole proporcjonalne do liczby graczy, ale niepusty koszyk zawsze widać. */
export function ballSize(n: number, total: number, max: number, share = 0.3): number {
  if (!(n > 0)) return 0;
  return Math.min(max, 0.18 * Math.min(1, n) + max * Math.sqrt(n / (share * total)));
}

export function calScene(c: CalSpec): SceneSpec {
  const L = c.layout, S = L.size, g = c.grow ?? 1;
  const X = (v: number): number => L.x0 + v * S, Y = (v: number): number => L.y0 + v * S;
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => ({ t: v, label: fmtNum(v, 1) }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [X(0), Y(0), 0], to: [X(1), Y(0), 0], ticks, tickDir: [0, -1, 0], title: 'szansa według modelu', grid: { dir: [0, 1, 0], length: S } },
    { kind: 'axis', id: 'os-y', from: [X(0), Y(0), 0], to: [X(0), Y(1), 0], ticks, tickDir: [-1, 0, 0], title: 'odsetek, który odszedł', grid: { dir: [1, 0, 0], length: S } },
    { kind: 'lines', id: 'przekatna', series: [{ key: 'd', points: [[X(0), Y(0), 0.05], [X(1), Y(1), 0.05]], color: 'accent', width: 2, tags: ['przekatna'] }] },
  ];
  // histogram wyników modelu (te same koszyki, ta sama oś pozioma)
  const maxN = Math.max(1, ...c.bins.map((b) => b.n));
  const bars: BlockItem[] = c.bins.map((b, i) => {
    const h = Math.max(0.001, (b.n / maxN) * L.histH * g);
    return { key: `h${i}`, pos: [X((b.x0 + b.x1) / 2), L.histBase + h / 2, 0], size: [Math.max(0.02, (b.x1 - b.x0) * S * 0.88), h, 0.1], color: 'blue', opacity: 0.85, tags: ['gracze'],
      info: `szansa ${fr(b.x0)}–${fr(b.x1)}: ${fmtInt(Math.round(b.n))} graczy` };
  });
  actors.push(
    { kind: 'axis', id: 'os-hist', from: [X(0), L.histBase, 0], to: [X(1), L.histBase, 0], ticks: [{ t: 0 }, { t: 1 }], tickDir: [0, -1, 0] },
    { kind: 'blocks', id: 'histogram', shape: 'box', items: bars },
  );
  // kulki, wąsy, linia łącząca
  const whisk: LineSeries[] = c.bins.map((b, i) => ({ key: `w${i}`, points: [[X(b.x), Y(b.y + (b.lo - b.y) * g), 0.12], [X(b.x), Y(b.y + (b.hi - b.y) * g), 0.12]], color: 'orange', width: 2, opacity: 0.6, tags: ['koszyk'] }));
  actors.push(
    { kind: 'lines', id: 'wasy', series: whisk },
    { kind: 'lines', id: 'laczy', series: [{ key: 'l', points: c.bins.map((b) => [X(b.x), Y(b.y), 0.1] as [number, number, number]), color: 'orange', width: 2, opacity: 0.5 * g, tags: ['koszyk'] }] },
    { kind: 'blocks', id: 'kulki', shape: 'sphere', items: c.bins.map((b, i) => {
      const d = ballSize(b.n, c.n, L.ballMax) * g;
      return { key: `k${i}`, pos: [X(b.x), Y(b.y), 0.2], size: [d, d, d], color: 'orange', tags: ['koszyk'],
        info: b.n > 0 ? `szansa ${fr(b.x0)}–${fr(b.x1)}: ${fmtInt(Math.round(b.n))} graczy, model mówi średnio ${fr(b.x)}, odeszło ${fr(b.y)}` : `szansa ${fr(b.x0)}–${fr(b.x1)}: brak graczy` };
    }) },
  );
  const labels: LabelItem[] = [
    { key: 'ideal', pos: [X(0.02), Y(0.97), 0.2], text: 'przekątna: idealnie', style: 'muted', color: 'accent', anchor: 'left' },
    { key: 'hist', pos: [L.histLabel[0], L.histLabel[1], 0], text: 'ilu graczy w koszyku', style: 'muted', color: 'blue', anchor: 'left' },
  ];
  if (c.legend) {
    const lx = L.legendX, ly = L.legendY;
    labels.push(
      { key: 'model', pos: [lx, ly, 0], text: `model: ${c.legend.model}`, style: 'title', anchor: 'left' },
      { key: 'l1', pos: [lx, ly - 0.9, 0], text: 'kulka = jeden koszyk graczy', style: 'muted', color: 'orange', anchor: 'left' },
      { key: 'l2', pos: [lx, ly - 1.6, 0], text: 'wąsy = przedział Wilsona', style: 'muted', color: 'orange', anchor: 'left' },
    );
  }
  if (c.threshold) {
    const t = c.threshold.t;
    actors.push(
      { kind: 'lines', id: 'prog', series: [{ key: 'p', points: [[X(t), Y(0), 0.15], [X(t), Y(1), 0.15]], color: ink, width: 2, dashed: true, tags: ['prog'] }] },
      { kind: 'blocks', id: 'prog-punkt', shape: 'sphere', items: [{ key: 'p', pos: [X(t), Y(c.threshold.truth), 0.3], size: [0.4, 0.4, 0.4], color: 'accent', tags: ['prog'], info: `próg ${fr(t)} w modelu to prawdziwa szansa ${fr(c.threshold.truth)}` }] },
    );
    labels.push(
      { key: 'prog', pos: [X(t) + 0.05, Y(0.04), 0.2], text: `próg ${fr(t)}`, style: 'muted', anchor: 'left' },
      { key: 'prawda', pos: [X(t) + 0.3, c.threshold.truth < 0.85 ? Y(Math.max(c.threshold.truth, 0.1)) + 0.35 : Y(c.threshold.truth) - 0.45, 0.3], text: `prawda ${fr(c.threshold.truth)}`, style: 'normal', color: 'accent', anchor: 'left' },
    );
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: L.cam, actors, overlays: c.table ? [c.table] : undefined, caption: c.caption };
}

/** Tabela modeli: kolumny odsłaniają się z kolejnymi krokami; wiersz aktualnego modelu jest wyróżniony. */
export function modelTable(rows: readonly TableRowSpec[], cols: TableCols, n: number): OverlaySpec {
  const columns: string[] = [];
  if (cols.auc) columns.push('AUC');
  if (cols.ece) columns.push('błąd kalibracji');
  if (cols.brier) columns.push('wynik Briera');
  if (cols.cost) columns.push('koszt decyzji');
  return {
    kind: 'table', id: 'modele', placement: 'corner', title: `W tym losowaniu (${fmtInt(n)} graczy)`, columns,
    rows: rows.map((r) => {
      const cells: Array<{ text: string; strong?: boolean }> = [];
      if (cols.auc) cells.push({ text: fmtFixed(r.result.auc, D_AUC), strong: r.strong });
      if (cols.ece) cells.push({ text: fmtFixed(r.result.ece, D_SCORE), strong: r.strong });
      if (cols.brier) cells.push({ text: fmtFixed(r.result.brier, D_SCORE), strong: r.strong });
      if (cols.cost) cells.push({ text: `${fmtFixed(r.result.cost, D_COST)} zł`, strong: r.strong });
      return { header: r.name, cells };
    }),
  };
}

/** Płynne przejście między dwoma zestawami koszyków (stała liczba koszyków, puste mają położenie sąsiada). */
export function mixBins(a: readonly BinPt[], b: readonly BinPt[], p: number): BinPt[] {
  const m = (x: number, y: number): number => x + (y - x) * p;
  return a.map((u, i) => {
    const v = b[i];
    return { x0: m(u.x0, v.x0), x1: m(u.x1, v.x1), n: m(u.n, v.n), pos: m(u.pos, v.pos), x: m(u.x, v.x), y: m(u.y, v.y), lo: m(u.lo, v.lo), hi: m(u.hi, v.hi) };
  });
}

/** Scena jednego modelu (piaskownica, pułapki, zadania): wykres, próg z kosztów i prawda przy progu. */
export function resultScene(layout: Layout, built: { result: Result; slope: number; shift: number }, model: string | undefined, caption: string): SceneSpec {
  return calScene({
    layout, bins: built.result.bins, n: built.result.n, legend: model === undefined ? undefined : { model },
    threshold: { t: T_COST, truth: truthOfScore(T_COST, built.slope, built.shift) }, caption,
  });
}
