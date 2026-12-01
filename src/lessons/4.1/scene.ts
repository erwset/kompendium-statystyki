/**
 * Lekcja 4.1 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec (scena płaska, kamera ortograficzna).
 *
 * Układ (obszar kroków ok. 684 × 631 px, widoczne x od −12,5 do 12,5, y od −11,5 do 11,5):
 *   - z lewej MASZYNA: pole „stan” u góry, pod nim pole „przepis” (strzałka w dół), pętla zwrotna lewą
 *     stroną z powrotem do stanu, z prawej strzałka ze stanu w dół do pola „wyjście”;
 *   - z prawej TAŚMA: kolejne stany jako klocki w rzędzie (nad nimi numery botów, pod nimi punkty),
 *     drugi rząd pod spodem (drugi przebieg), w kroku 7 — siatka 10 × 10 (sto stanów);
 *   - na dole HISTOGRAM punktów 0–9 (kroki 6–7), słupki pod kolumnami taśmy.
 * Kolory części 4: niebieski = zwykły przebieg, pomarańczowy = powtórka, accent = bieżący krok przepisu.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { INC, MULT, POINTS, PER_POINT, STATES, pointOf, traceStep, unitOf } from './model';

// ───────────────────────────── kamera i odmiany ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 23, viewWidth: 25 };

/** Liczba dwucyfrowa stanu tak, jak na taśmie: „3” jako „03”, żeby było widać cyfrę dziesiątek. */
export const stateText = (x: number): string => (x < PER_POINT ? `0${fmtInt(x)}` : fmtInt(x));

// ───────────────────────────── maszyna ─────────────────────────────

export const M = {
  x: -8.5,
  stan: { y: 7.3, w: 4.4, h: 2.4 },
  przepis: { y: 2.1, w: 6.2, h: 2.8 },
  wyjscie: { y: -3.4, w: 5, h: 2.8 },
  loopX: -12.1,
  outX: -5,
};

/** Teksty w polach maszyny. */
export interface MachineText {
  stan: string;
  rachunek: string;
  wynik: string;
  punkt: string;
  liczba: string;
  /** Przepis właśnie liczy (pole w kolorze accent). */
  active: boolean;
  /** Wyjście ma już wartości (pole wyróżnione). */
  output: boolean;
  /** Krycie liczby w polu stanu (animacja kroku 2); domyślnie 1. */
  stanOpacity?: number;
}

/** Maszyna przed pierwszym rachunkiem: same przepisy, bez liczb. */
export const EMPTY_MACHINE: MachineText = {
  stan: '?',
  rachunek: `${fmtInt(MULT)} × stan + ${fmtInt(INC)}`,
  wynik: 'dwie ostatnie cyfry',
  punkt: 'punkt: ?',
  liczba: 'liczba 0–1: ?',
  active: false,
  output: false,
};

/** Maszyna po rachunku „stan from → nowy stan”: przepis rozpisany, wyjście z nowego stanu (albo puste). */
export function machineAfter(from: number, output: boolean, a: number = MULT, c: number = INC): MachineText {
  const t = traceStep(from, a, c);
  return {
    stan: stateText(t.to),
    rachunek: `${fmtInt(a)} × ${fmtInt(from)} + ${fmtInt(c)} = ${fmtInt(t.raw)}`,
    wynik: `zostaje ${stateText(t.to)}`,
    punkt: output ? `punkt ${fmtInt(pointOf(t.to))}` : EMPTY_MACHINE.punkt,
    liczba: output ? `liczba 0–1: ${fmtFixed(unitOf(t.to), 2)}` : EMPTY_MACHINE.liczba,
    active: true,
    output,
  };
}

const box = (id: string, y: number, w: number, h: number, color: Color, opacity: number, tags: string[]): ActorSpec => ({
  kind: 'plane',
  id,
  center: [M.x, y, -0.2],
  size: [w, h],
  normal: 'z',
  color,
  opacity,
  outline: true,
  tags,
});

/** Strzałka: łamana + grot w ostatnim punkcie. */
export function arrow(key: string, points: Vec3[], color: Color, tags: string[] = [], opacity = 1, width = 2): LineSeries[] {
  const tip = points[points.length - 1];
  const prev = points[points.length - 2];
  const dx = tip[0] - prev[0];
  const dy = tip[1] - prev[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const s = 0.35;
  const head: Vec3[] = [
    [tip[0] - ux * s - uy * s * 0.7, tip[1] - uy * s + ux * s * 0.7, 0],
    tip,
    [tip[0] - ux * s + uy * s * 0.7, tip[1] - uy * s - ux * s * 0.7, 0],
  ];
  return [
    { key, points, color, width, opacity, tags },
    { key: `${key}-grot`, points: head, color, width, opacity, tags },
  ];
}

const top = (b: { y: number; h: number }): number => b.y + b.h / 2;
const bottom = (b: { y: number; h: number }): number => b.y - b.h / 2;

/** Strzałki maszyny: stan → przepis, pętla zwrotna, stan → wyjście. */
export function machineArrows(opacity = 1): LineSeries[] {
  const sLeft = M.x - M.stan.w / 2;
  const sRight = M.x + M.stan.w / 2;
  const pLeft = M.x - M.przepis.w / 2;
  const wRight = M.x + M.wyjscie.w / 2;
  return [
    ...arrow('do-przepisu', [[M.x, bottom(M.stan), 0], [M.x, top(M.przepis), 0]], 'ink', ['przepis'], opacity),
    ...arrow('petla', [[pLeft, M.przepis.y, 0], [M.loopX, M.przepis.y, 0], [M.loopX, M.stan.y, 0], [sLeft, M.stan.y, 0]], 'ink', ['przepis'], opacity),
    ...arrow('do-wyjscia', [[sRight, M.stan.y, 0], [M.outX, M.stan.y, 0], [M.outX, M.wyjscie.y, 0], [wRight, M.wyjscie.y, 0]], 'ink', ['wyjscie'], opacity),
  ];
}

/** Pola maszyny (trzy prostokąty) i ich podpisy. */
export function machineActors(m: MachineText): { planes: ActorSpec[]; labels: LabelItem[] } {
  const planes = [
    box('pole-stan', M.stan.y, M.stan.w, M.stan.h, 'blueSoft', 0.35, ['stan']),
    box('pole-przepis', M.przepis.y, M.przepis.w, M.przepis.h, m.active ? 'accent' : 'grid', m.active ? 0.22 : 0.3, ['przepis']),
    box('pole-wyjscie', M.wyjscie.y, M.wyjscie.w, M.wyjscie.h, m.output ? 'blueSoft' : 'grid', m.output ? 0.35 : 0.3, ['wyjscie']),
  ];
  const at = (y: number): Vec3 => [M.x, y, 0];
  const labels: LabelItem[] = [
    { key: 'm-stan-t', pos: at(M.stan.y + 0.7), text: 'stan', style: 'title', tags: ['stan'], keepLit: true },
    { key: 'm-stan', pos: at(M.stan.y - 0.45), text: m.stan, style: 'value', color: 'blue', tags: ['stan'], ...(m.stanOpacity !== undefined ? { opacity: m.stanOpacity } : {}) },
    { key: 'm-przepis-t', pos: at(M.przepis.y + 0.9), text: 'przepis', style: 'title', tags: ['przepis'], keepLit: true },
    { key: 'm-rachunek', pos: at(M.przepis.y + 0.05), text: m.rachunek, style: 'normal', tags: ['przepis'] },
    { key: 'm-wynik', pos: at(M.przepis.y - 0.8), text: m.wynik, style: 'normal', tags: ['przepis'] },
    { key: 'm-wyjscie-t', pos: at(M.wyjscie.y + 0.9), text: 'wyjście', style: 'title', tags: ['wyjscie'], keepLit: true },
    { key: 'm-punkt', pos: at(M.wyjscie.y + 0.05), text: m.punkt, style: 'value', color: m.output ? 'blue' : 'neutral', tags: ['wyjscie', 'punkt'] },
    { key: 'm-liczba', pos: at(M.wyjscie.y - 0.8), text: m.liczba, style: 'normal', tags: ['wyjscie'] },
  ];
  return { planes, labels };
}

// ───────────────────────────── taśma ─────────────────────────────

export const T = {
  x0: -1.6,
  pitch: 1.4,
  size: 1.12,
  /** Prawy brzeg tytułów rzędów („bot”, „stan”, „punkt”). */
  rowTitleX: -2.45,
  /** Lewy brzeg tytułów taśm. */
  titleX: -2.3,
  rowA: { title: 10.75, bots: 9.85, y: 8.75, points: 7.65 },
  rowB: { title: 6.6, y: 5.5, points: 4.4 },
  /** Siatka 10 × 10 w kroku 7: rzędy co tyle w dół od rzędu A. */
  gridPitch: 1.25,
  gridSize: 1.0,
};

export const colX = (c: number): number => T.x0 + c * T.pitch;

export interface TapeRow {
  id: 'a' | 'b';
  title: string;
  states: readonly number[];
  /** Kolor klocka numer i (od 0); domyślnie niebieski. */
  color?: (i: number) => Color;
  /** Krycie klocka numer i (pojawianie się w animacji). */
  opacity?: (i: number) => number;
  /** Pokaż numery botów nad rzędem (tylko rząd A). */
  bots?: boolean;
  /** Krycie podpisów punktów pod klockami (znikają w animacji kroku 7). */
  pointsOpacity?: number;
  tags?: string[];
}

/** Klocki i podpisy jednego rzędu taśmy (najwyżej 10 stanów). */
export function tapeRow(r: TapeRow): { blocks: BlockItem[]; labels: LabelItem[] } {
  const row = r.id === 'a' ? T.rowA : T.rowB;
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const tags = r.tags ?? ['tasma'];
  const pOp = r.pointsOpacity ?? 1;
  labels.push({ key: `${r.id}-tytul`, pos: [T.titleX, row.title, 0], text: r.title, style: 'title', anchor: 'left', tags, keepLit: true });
  labels.push({ key: `${r.id}-r-stan`, pos: [T.rowTitleX, row.y, 0], text: 'stan', style: 'muted', anchor: 'right', tags });
  if (pOp > 0.01) labels.push({ key: `${r.id}-r-punkt`, pos: [T.rowTitleX, row.points, 0], text: 'punkt', style: 'muted', anchor: 'right', tags: ['punkt'], opacity: pOp });
  if (r.bots) labels.push({ key: 'a-r-bot', pos: [T.rowTitleX, T.rowA.bots, 0], text: 'bot', style: 'muted', anchor: 'right', opacity: pOp });
  r.states.forEach((x, i) => {
    const op = r.opacity?.(i) ?? 1;
    const color = r.color?.(i) ?? 'blueSoft';
    const info = `${r.title}, bot ${fmtInt(i + 1)}: stan ${stateText(x)}, punkt ${fmtInt(pointOf(x))}`;
    blocks.push({ key: `${r.id}-${i + 1}`, pos: [colX(i), row.y, 0], size: [T.size, T.size, 0.2], color, opacity: op, tags, info });
    labels.push({ key: `${r.id}-v-${i + 1}`, pos: [colX(i), row.y, 0.3], text: stateText(x), style: 'value', tags, opacity: op });
    if (pOp > 0.01) labels.push({ key: `${r.id}-p-${i + 1}`, pos: [colX(i), row.points, 0], text: fmtInt(pointOf(x)), style: 'muted', tags: ['punkt'], opacity: op * pOp });
    if (r.bots) labels.push({ key: `a-b-${i + 1}`, pos: [colX(i), T.rowA.bots, 0], text: fmtInt(i + 1), style: 'muted', opacity: op * pOp });
  });
  return { blocks, labels };
}

/** Wiersz siatki i kolumna dla bota numer i (od 0) w siatce 10 × 10 kroku 7. */
export const gridPos = (i: number): Vec3 => [colX(i % POINTS), T.rowA.y - Math.floor(i / POINTS) * T.gridPitch, 0];

/**
 * Siatka 10 × 10: sto kolejnych stanów, rzędami po 10 botów. Klucze klocków jak w rzędzie A taśmy,
 * więc pierwsze 10 klocków stoi w tym samym miejscu.
 */
export function gridTape(states: readonly number[], color: (i: number) => Color, opacity: (i: number) => number, title: string): { blocks: BlockItem[]; labels: LabelItem[] } {
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [
    { key: 'a-tytul', pos: [T.titleX, T.rowA.title, 0], text: title, style: 'title', anchor: 'left', tags: ['tasma'], keepLit: true },
  ];
  states.forEach((x, i) => {
    const op = opacity(i);
    const c = color(i);
    const tags = c === 'orange' ? ['tasma', 'powtorka'] : ['tasma'];
    const pos = gridPos(i);
    blocks.push({ key: `a-${i + 1}`, pos, size: [T.gridSize, T.gridSize, 0.2], color: c, opacity: op, tags, info: `bot ${fmtInt(i + 1)}: stan ${stateText(x)}` });
    labels.push({ key: `a-v-${i + 1}`, pos: [pos[0], pos[1], 0.3], text: stateText(x), style: 'normal', tags, opacity: op });
    if (i % POINTS === 0) {
      labels.push({
        key: `g-r-${i / POINTS}`,
        pos: [T.rowTitleX, pos[1], 0],
        text: `${fmtInt(i + 1)}–${fmtInt(i + POINTS)}`,
        style: 'muted',
        anchor: 'right',
        opacity: op,
      });
    }
  });
  return { blocks, labels };
}

/** Pomarańczowa klamra na prawo od siatki: obejmuje cały powtarzający się kawałek. */
export function brace(rows: number, opacity: number, text: string): { lines: LineSeries[]; labels: LabelItem[] } {
  const x = colX(POINTS - 1) + T.gridSize / 2 + 0.35;
  const y0 = T.rowA.y + T.gridSize / 2;
  const y1 = T.rowA.y - (rows - 1) * T.gridPitch - T.gridSize / 2;
  const tags = ['powtorka'];
  return {
    lines: [
      {
        key: 'klamra',
        points: [
          [x - 0.25, y0, 0],
          [x, y0, 0],
          [x, y1, 0],
          [x - 0.25, y1, 0],
        ],
        color: 'orange',
        width: 3,
        opacity,
        tags,
      },
    ],
    labels: [{ key: 'klamra-t', pos: [x, y1 - 0.7, 0], text, style: 'value', color: 'orange', anchor: 'right', tags, opacity }],
  };
}

// ───────────────────────────── histogram ─────────────────────────────

export const H = { base: -9.9, maxH: 3.4, width: 1.0, scaleMax: 100 };

/** Wysokość słupka dla liczby trafień. */
export const barHeight = (count: number, max: number = H.scaleMax): number => (count / max) * H.maxH;

/** Histogram punktów 0–9: słupki pod kolumnami taśmy, liczby nad słupkami, punkty pod spodem. */
export function histogram(counts: readonly number[], title: string, opacity = 1, max: number = H.scaleMax): { blocks: BlockItem[]; labels: LabelItem[]; lines: LineSeries[] } {
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [
    { key: 'h-tytul', pos: [T.titleX, H.base + H.maxH + 1.35, 0], text: title, style: 'title', anchor: 'left', tags: ['histogram'], opacity, keepLit: true },
    { key: 'h-r-traf', pos: [T.rowTitleX, H.base + H.maxH / 2, 0], text: 'trafienia', style: 'muted', anchor: 'right', tags: ['histogram'], opacity },
    { key: 'h-r-punkt', pos: [T.rowTitleX, H.base - 0.6, 0], text: 'punkt', style: 'muted', anchor: 'right', tags: ['punkt'], opacity },
  ];
  counts.forEach((c, p) => {
    const h = Math.max(barHeight(c, max), 0.001);
    blocks.push({ key: `h-${p}`, pos: [colX(p), H.base + h / 2, 0], size: [H.width, h, 0.2], color: 'blue', opacity, tags: ['histogram', `punkt-${p}`], info: `punkt ${fmtInt(p)}: ${fmtInt(c)}` });
    labels.push({ key: `h-v-${p}`, pos: [colX(p), H.base + h + 0.42, 0], text: fmtInt(c), style: 'muted', tags: ['histogram', `punkt-${p}`], opacity });
    labels.push({ key: `h-p-${p}`, pos: [colX(p), H.base - 0.6, 0], text: fmtInt(p), style: 'muted', tags: ['punkt'], opacity });
  });
  const x0 = colX(0) - T.pitch / 2;
  const x1 = colX(POINTS - 1) + T.pitch / 2;
  const lines: LineSeries[] = [{ key: 'h-os', points: [[x0, H.base, 0.1], [x1, H.base, 0.1]], color: 'ink', width: 1.5, opacity }];
  return { blocks, labels, lines };
}

/** Kreska poziomu równego podziału (accent) i pas, w którym zwykle leżą słupki przy prawdziwym losowaniu. */
export function fairLevel(level: number, band: [number, number], opacity: number, max: number = H.scaleMax): { lines: LineSeries[]; band: ActorSpec } {
  const x0 = colX(0) - T.pitch / 2;
  const x1 = colX(POINTS - 1) + T.pitch / 2;
  const y = H.base + barHeight(level, max);
  const b0 = H.base + barHeight(band[0], max);
  const b1 = H.base + barHeight(band[1], max);
  return {
    lines: [{ key: 'poziom', points: [[x0, y, 0.25], [x1, y, 0.25]], color: 'accent', width: 2, dashed: true, opacity, tags: ['poziom'] }],
    band: { kind: 'plane', id: 'pas', center: [(x0 + x1) / 2, (b0 + b1) / 2, -0.1], size: [x1 - x0, b1 - b0], normal: 'z', color: 'accent', opacity: 0.12 * opacity, tags: ['poziom'] },
  };
}

/** Wszystkie stany 0–99 — do sprawdzeń, że punkt to cyfra dziesiątek. */
export const ALL_STATES = Array.from({ length: STATES }, (_, i) => i);
