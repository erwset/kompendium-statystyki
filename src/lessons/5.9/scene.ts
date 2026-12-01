/**
 * Lekcja 5.9 — scena płaska (widok z przodu). U góry pas „Stacja”: klocek = 1 000 zdarzeń, błędy dwa razy wyższe
 * z lampką. Pod nim pas tabeli `zdarzenia_proba`: klocek = do 1 000 wierszy próby, szerokość = liczba wierszy × waga
 * (przed krokiem 3 waga 1, czyli „wiersz to wiersz”). Pod pasami paski-liczniki i przerywana kreska prawdy.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, OverlaySpec, SceneSpec } from '../../engine/types';
import { BLOCK, MS_DIGITS, NORMAL_COUNT, STRATA, STRATA_TOTAL, type Day, estimates } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 13, viewWidth: 14 };
export const X0 = -6, LEN = 12;
const Y_ST = 4.3, Y_TAB = 2.1, H_BLK = 0.5, Y_ROWS = -0.6, Y_W = -2.1, H_BAR = 0.45;
const GLOW = 0.22;

export const TABLE = 'zdarzenia_proba';
export const wierszy = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'wiersz' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'wiersze' : 'wierszy'}`;

/** Klocki pasa: grupy po 1 000 (ostatnia niepełna), najpierw zwykłe, potem błędy; szerokość = sztuk × skala. */
function stripItems(prefix: string, normal: number, errors: number, wN: number, wE: number, unit: number, y: number, color: 'blue' | 'orange', tag: string, what: string): BlockItem[] {
  const out: BlockItem[] = [];
  let x = X0;
  const push = (kind: 'n' | 'e', count: number, w: number): void => {
    for (let i = 0; i * BLOCK < count; i++) {
      const c = Math.min(BLOCK, count - i * BLOCK), width = Math.max(1e-4, c * w * unit), h = kind === 'e' ? 2 * H_BLK : H_BLK;
      out.push({
        key: `${prefix}${kind}${i}`, pos: [x + width / 2, y + h / 2, 0], size: [width, h, 0.2], color, glow: kind === 'e',
        tags: [kind === 'e' ? 'blad' : 'zwykle', tag],
        info: `${kind === 'e' ? 'błędy' : 'zwykłe'}: ${fmtInt(c)} ${what}${w !== 1 ? `, waga ${fmtFixed(w, w % 1 === 0 ? 0 : 1)}` : ''}`,
      });
      x += width;
    }
  };
  push('n', normal, wN);
  push('e', errors, wE);
  return out;
}

const stationCache = new Map<number, BlockItem[]>();
function stationItems(nError: number): BlockItem[] {
  let items = stationCache.get(nError);
  if (!items) {
    items = stripItems('s', NORMAL_COUNT, nError, 1, 1, LEN / (NORMAL_COUNT + nError), Y_ST, 'blue', 'stacja', 'zdarzeń');
    stationCache.set(nError, items);
  }
  return items;
}

export interface ViewOpts {
  day: Day | null;
  /** 0 — szerokość = liczba wierszy, 1 — szerokość = wiersze × waga. */
  stretch: number;
  /** Licznik „zdarzeń odtworzonych z wag”: 0…1 (wzrost paska). */
  weighted: number;
  mode: 'pasy' | 'warstwy' | 'kish';
  /** W trybie 'kish': czy pokazać pasek efektywnej liczebności. */
  showKish?: boolean;
  caption: string;
}

export function sceneOf(o: ViewOpts): SceneSpec {
  const nError = o.day?.nError ?? 3_000, total = NORMAL_COUNT + nError, unit = LEN / total;
  const actors: ActorSpec[] = [{ kind: 'blocks', id: 'stacja', shape: 'box', items: stationItems(nError), glowMinSize: GLOW }];
  const labels: LabelItem[] = [
    { key: 'tyt-st', pos: [X0, Y_ST + 1.4, 0.2], text: `Stacja: ${fmtInt(total)} zdarzeń`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'tyt-bl', pos: [X0 + LEN, Y_ST + 1.4, 0.2], text: `klocek = ${fmtInt(BLOCK)}; wyższe = błędy`, style: 'muted', anchor: 'right' },
  ];
  const truthBottom = o.mode === 'warstwy' ? Y_TAB - 0.4 : Y_W - 0.5;
  actors.push({ kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[X0 + LEN, Y_ST + 1.0, 0.3], [X0 + LEN, truthBottom, 0.3]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] });
  const overlays: OverlaySpec[] = [];
  if (o.day) {
    const d = o.day, e = estimates(d);
    const wN = lerp(1, e.wN, o.stretch), wE = lerp(1, e.wE, o.stretch);
    actors.push({ kind: 'blocks', id: 'tabela', shape: 'box', items: stripItems('t', d.kN, d.kE, wN, wE, unit, Y_TAB, 'orange', 'proba', 'wierszy'), glowMinSize: GLOW });
    labels.push({ key: 'tyt-tab', pos: [X0, Y_TAB + 1.4, 0.2], text: `tabela ${TABLE}: ${wierszy(e.rows)}${o.stretch > 0.5 ? ' (szerokość × waga)' : ''}`, style: 'title', color: 'orange', anchor: 'left', keepLit: true });
    if (o.mode === 'pasy') {
      const bars: BlockItem[] = [{ key: 'r', pos: [X0 + (e.rows * unit) / 2, Y_ROWS, 0], size: [Math.max(1e-4, e.rows * unit), H_BAR, 0.2], color: 'orangeSoft', tags: ['wiersze'] }];
      labels.push({ key: 'l-r', pos: [X0, Y_ROWS + 0.6, 0.2], text: `wierszy w tabeli: ${fmtInt(e.rows)}`, style: 'normal', anchor: 'left', tags: ['wiersze'] });
      if (o.weighted > 0) {
        const w = Math.max(1e-4, e.weightSum * unit * o.weighted);
        bars.push({ key: 'w', pos: [X0 + w / 2, Y_W, 0], size: [w, H_BAR, 0.2], color: 'orange', tags: ['wagi'] });
        labels.push({ key: 'l-w', pos: [X0, Y_W + 0.6, 0.2], text: `zdarzeń odtworzonych z wag: ${fmtInt(Math.round(e.weightSum))}`, style: 'value', color: 'orange', anchor: 'left', tags: ['wagi'], opacity: o.weighted });
      }
      actors.push({ kind: 'blocks', id: 'liczniki', shape: 'box', items: bars });
      labels.push({ key: 'l-p', pos: [X0 + LEN, Y_W - 0.95, 0.2], text: `kreska: prawda, ${fmtInt(total)} zdarzeń`, style: 'muted', anchor: 'right', tags: ['prawda'] });
    } else if (o.mode === 'kish') {
      const k = e.kish / e.rows;
      const bars: BlockItem[] = [{ key: 'r', pos: [X0 + LEN / 2, Y_ROWS, 0], size: [LEN, H_BAR, 0.2], color: 'orangeSoft', tags: ['wiersze'] }];
      labels.push({ key: 'l-r', pos: [X0, Y_ROWS + 0.6, 0.2], text: `wierszy w tabeli: ${fmtInt(e.rows)}`, style: 'normal', anchor: 'left', tags: ['wiersze'] });
      if (o.showKish !== false) {
        bars.push({ key: 'k', pos: [X0 + (LEN * k) / 2, Y_W, 0], size: [Math.max(1e-4, LEN * k), H_BAR, 0.2], color: 'orange', tags: ['kish'] });
        labels.push({ key: 'l-k', pos: [X0, Y_W + 0.6, 0.2], text: `efektywna liczebność Kisha: ${fmtInt(Math.round(e.kish))}`, style: 'value', color: 'orange', anchor: 'left', tags: ['kish'] });
      }
      actors.push({ kind: 'blocks', id: 'kish-paski', shape: 'box', items: bars });
      if (o.showKish !== false) labels.push({ key: 'l-p', pos: [X0 + LEN, Y_W - 0.95, 0.2], text: 'dolny pasek: ilu wierszom o równych wagach odpowiada próba', style: 'muted', anchor: 'right' });
    } else {
      overlays.push(strataTable());
    }
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, overlays: overlays.length ? overlays : undefined, caption: o.caption };
}

/** Krok 6: przydział z 5.7 i wagi warstw. */
export function strataTable(): OverlaySpec {
  return {
    kind: 'table', id: 'warstwy', title: `Warstwy z lekcji 5.7 (Arena, ${fmtInt(STRATA_TOTAL)} sesji)`, placement: 'bottom',
    columns: ['sesji w warstwie', 'w próbie', 'waga', 'średnia w warstwie (prawda) [ms]'],
    rows: STRATA.map((s) => ({ header: s.name, cells: [{ text: fmtInt(s.size) }, { text: fmtInt(s.n) }, { text: fmtFixed(s.size / s.n, 1), strong: true }, { text: fmtFixed(s.meanMs, MS_DIGITS) }] })),
  };
}
