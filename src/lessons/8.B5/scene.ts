/**
 * Lekcja 8.B5 — kluczowy obraz karty (lewa kolumna kadru: pasy TOP i MIDDLE razem, x 14–368 px, y 40–336 px):
 *   • po lewej dwie kolumny sesji na pionowej osi czasu ładowania w skali logarytmicznej (niebieska przed, pomarańczowa po),
 *   • po prawej macierz par 12 × 12: wiersz = sesja przed (rosnąco), kolumna = sesja po (rosnąco);
 *     kratka pomarańczowa = „po” krótsza (wygrana „po”), blada niebieska = „przed” krótsza; licznik wygranych,
 *   • pod macierzą (od kroku 3): wszystkie sesje w jednym szeregu z numerami rang i sumy rang.
 * Układ liczony w „pikselach lokalnych” obszaru (354 × 296) i przeliczany na jednostki — ten sam rysunek w piaskownicy.
 * Pas BOTTOM (świat bez efektu) rysuje szablon.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { bandFromPx, type Band } from '../../engine/testCard';
import type { ActorSpec, AxisTick, BlockItem, Color, LabelItem } from '../../engine/types';
import { jointRanks, sumOf, winsAfter } from './model';

/** Obszar autora w kadrze kroków (lewa kolumna obok nakładki, nad pasem świata bez efektu). */
export const REGION_PX = { left: 14, right: 368, top: 40, bottom: 336 };
export const CARD_REGION: Band = bandFromPx(REGION_PX.left, REGION_PX.right, REGION_PX.top, REGION_PX.bottom);
const LW = REGION_PX.right - REGION_PX.left;
const LH = REGION_PX.bottom - REGION_PX.top;

export const CARD_DOMAIN: [number, number] = [2, 12];
const TICK_CANDIDATES = [1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48];
/** Największa macierz rysowana kratka po kratce (powyżej — sam licznik). */
export const MATRIX_MAX = 30;

export const sec = (x: number, d = 1): string => `${fmtNum(x, d)} s`;

export interface KeyImageOptions {
  before: ArrayLike<number>;
  after: ArrayLike<number>;
  region?: Band;
  domain?: [number, number];
  /** Ile kratek macierzy widać (0…1 w kolejności wierszami); 0 = macierz ukryta. */
  matrix: number;
  /** Rangi: 0 = ukryte, 0…1 = przelot z kolumn do szeregu, 1 = szereg z numerami i sumami. */
  ranks: number;
  id?: string;
}

const sortedIdx = (xs: ArrayLike<number>): number[] => Array.from({ length: xs.length }, (_, i) => i).sort((i, j) => xs[i] - xs[j]);

/** Kluczowy obraz lekcji w obszarze `region` (domyślnie lewa kolumna karty). */
export function keyImage(o: KeyImageOptions): ActorSpec[] {
  const id = o.id ?? 'b5';
  const R = o.region ?? CARD_REGION;
  const sx = (R.x1 - R.x0) / LW;
  const sy = (R.y1 - R.y0) / LH;
  const X = (lx: number): number => R.x0 + lx * sx;
  const Y = (ly: number): number => R.y1 - ly * sy;
  const [d0, d1] = o.domain ?? CARD_DOMAIN;
  const yTop = 40;
  const yBot = LH - 18;
  const yOf = (v: number): number => {
    const c = Math.min(d1, Math.max(d0, v));
    return Y(yBot - (Math.log(c / d0) / Math.log(d1 / d0)) * (yBot - yTop));
  };
  const axisX = 44;
  const colX = [64, 98];
  const m = o.before.length;
  const n = o.after.length;
  const groups = [o.before, o.after];
  const colors: Color[] = ['blue', 'orange'];
  const names = ['przed', 'po'];

  // ── kolumny danych ──
  const ticks: AxisTick[] = TICK_CANDIDATES.filter((v) => v >= d0 && v <= d1).map((v) => ({ t: Math.log(v / d0) / Math.log(d1 / d0), label: fmtNum(v) }));
  const dataItems: BlockItem[] = [];
  groups.forEach((g, gi) => {
    for (let i = 0; i < g.length; i++) {
      dataItems.push({ key: `${id}d${gi}-${i}`, pos: [X(colX[gi]), yOf(g[i]), 0], size: [18 * sx, 2.4 * sy, 0.05], color: colors[gi], tags: [names[gi]], info: `${names[gi]}: ${sec(g[i])}` });
    }
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${id}-os`, from: [X(axisX), Y(yBot), 0], to: [X(axisX), Y(yTop), 0], ticks, tickDir: [-1, 0, 0] },
    { kind: 'blocks', id: `${id}-dane`, shape: 'box', items: dataItems },
  ];
  const labels: LabelItem[] = [
    { key: 'os', pos: [X(0), Y(yTop - 18), 0], text: 'czas ładowania (s)', style: 'muted', anchor: 'left' },
    { key: 'n0', pos: [X(colX[0]), Y(LH - 3), 0], text: names[0], style: 'normal', color: 'blue', anchor: 'center', keepLit: true },
    { key: 'n1', pos: [X(colX[1] + 8), Y(LH - 3), 0], text: names[1], style: 'normal', color: 'orange', anchor: 'center', keepLit: true },
  ];

  // ── macierz par ──
  const mx0 = 136;
  const my0 = 30;
  const size = 180;
  const big = m > MATRIX_MAX || n > MATRIX_MAX;
  const cw = size / Math.max(m, n, 1);
  const bi = sortedIdx(o.before);
  const ai = sortedIdx(o.after);
  const cells: BlockItem[] = [];
  const total = m * n;
  const shown = o.matrix <= 0 ? 0 : o.matrix >= 1 ? total : Math.floor(o.matrix * total);
  let won = 0;
  if (!big) {
    for (let r = 0; r < m; r++) {
      for (let c = 0; c < n; c++) {
        const k = r * n + c;
        const pv = o.before[bi[r]];
        const av = o.after[ai[c]];
        const win = av < pv;
        const tie = av === pv;
        const vis = k < shown;
        if (vis) won += win ? 1 : tie ? 0.5 : 0;
        cells.push({
          key: `${id}k${r}-${c}`,
          pos: [X(mx0 + (c + 0.5) * cw), Y(my0 + (r + 0.5) * cw), 0],
          size: [cw * 0.86 * sx, cw * 0.86 * sy, 0.04],
          color: win ? 'orange' : tie ? 'neutral' : 'blueSoft',
          opacity: vis ? 1 : 0,
          tags: [win ? 'wygrana' : 'przegrana'],
          info: `przed ${sec(pv)}, po ${sec(av)}: ${win ? 'po krótsza' : tie ? 'remis' : 'przed krótsza'}`,
        });
      }
    }
  } else if (o.matrix > 0) {
    won = o.matrix >= 1 ? winsAfter(o.before, o.after) : 0;
  }
  actors.push({ kind: 'blocks', id: `${id}-macierz`, shape: 'box', items: cells });
  const mOp = o.matrix > 0 ? 1 : 0;
  labels.push({ key: 'licznik', pos: [X(mx0), Y(10), 0], text: `wygrane po: ${fmtNum(won, 1)} / ${fmtInt(total)}`, style: 'value', anchor: 'left', opacity: mOp, tags: ['licznik'] });
  if (!big && n > 0) {
    const lastCol = ai[n - 1];
    labels.push({ key: 'kolumna', pos: [X(mx0 + (n - 0.5) * cw), Y(my0 + size + 10), 0], text: sec(o.after[lastCol]), style: 'normal', color: 'orange', anchor: 'center', opacity: mOp, tags: ['kolumna'] });
  }

  // ── szereg rang ──
  const N = m + n;
  const rk = jointRanks(o.before, o.after);
  const rx0 = 60; // kolumny danych zjeżdżają do szeregu, więc szereg może zacząć się pod nimi
  const rx1 = LW - 10;
  const ry = LH - 44;
  const step = N > 1 ? (rx1 - rx0) / (N - 1) : 0;
  const fly = ease(phase(o.ranks, 0, 0.8));
  const lit = o.ranks <= 0 ? 0 : phase(o.ranks, 0, 0.08);
  const done = o.ranks >= 1 ? 1 : phase(o.ranks, 0.8, 1);
  const rankItems: BlockItem[] = [];
  const rankLabels: LabelItem[] = [];
  const bs = Math.min(8, step * 0.85);
  const showNumbers = N <= 40;
  groups.forEach((g, gi) => {
    const rr = gi === 0 ? rk.before : rk.after;
    for (let i = 0; i < g.length; i++) {
      const tx = rx0 + (rr[i] - 1) * step;
      const x = lerp(X(colX[gi]), X(tx), fly);
      const y = lerp(yOf(g[i]), Y(ry), fly);
      rankItems.push({ key: `${id}r${gi}-${i}`, pos: [x, y, 0.06], size: [bs * sx, bs * sy, 0.05], color: colors[gi], opacity: lit, tags: ['rangi'], info: `${names[gi]}: ${sec(g[i])}, ranga ${fmtNum(rr[i], 1)}` });
      if (showNumbers) {
        const up = Math.round(rr[i] * 2) % 4 === 2; // ranga nieparzysta nad szeregiem, parzysta pod nim
        rankLabels.push({ key: `rl${gi}-${i}`, pos: [X(tx), Y(ry + (up ? -13 : 13)), 0], text: fmtNum(rr[i], 1), style: 'normal', color: colors[gi], anchor: 'center', opacity: done, tags: ['rangi'] });
      }
    }
  });
  actors.push({ kind: 'blocks', id: `${id}-rangi`, shape: 'box', items: rankItems });
  const sb = sumOf(rk.before);
  const sa = sumOf(rk.after);
  labels.push({ key: 'sumy', pos: [X(LW - 4), Y(LH - 6), 0], text: `suma rang: przed ${fmtNum(sb, 1)}, po ${fmtNum(sa, 1)}`, style: 'normal', anchor: 'right', opacity: done, tags: ['suma'] });
  actors.push({ kind: 'labels', id: `${id}-podpisy`, items: [...labels, ...rankLabels] });
  return actors;
}

/** Domena osi pionowej dla dowolnych danych: od okrągłej wartości ≤ minimum do ≥ maksimum (najwyżej 48 s). */
export function domainFor(...groups: Array<ArrayLike<number>>): [number, number] {
  let lo = 2;
  let hi = 12;
  for (const g of groups) for (let i = 0; i < g.length; i++) {
    lo = Math.min(lo, g[i]);
    hi = Math.max(hi, g[i]);
  }
  const loT = [...TICK_CANDIDATES].reverse().find((v) => v <= lo) ?? 1;
  const hiT = TICK_CANDIDATES.find((v) => v >= hi) ?? 48;
  return [loT, hiT];
}

export const pct = (x: number): string => fmtFixed(x, 2);
