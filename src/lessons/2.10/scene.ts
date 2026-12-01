/**
 * Lekcja 2.10 — budowa obrazu (scena płaska, kamera ortograficzna). Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Układ kroków 2–4 i 6: u góry z lewej wykres rozrzutu wejść (zasoby × shadery), z prawej histogram sumy;
 * na dole kwadraty wariancji: niebieski (zasoby), pomarańczowy (shadery), pas „wkład wspólny” i fioletowy
 * kwadrat wyniku, którego bok to odchylenie sumy (podziałka pod nim). Krok 1: belka z lekcji 2.9 z kwadratami
 * odległości od wartości oczekiwanej. Krok 5: kropki 30 dni z pasem ± jedno odchylenie.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { pixelsPerUnit, SCENE_AREA, type PixelArea } from '../../engine/pixels';
import { linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { histogram } from '../../stats/describe';
import { sharedPart } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const wejsc = (n: number): string => fmtCount(n, 'wejście', 'wejścia', 'wejść');
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
/** Stała liczba miejsc („14,8 ms”, „15,0 ms”) — do zestawień liczb stojących obok siebie. */
export const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;
/** Bez zbędnych zer („15 ms”, „18,2 ms”) — do wyników rachunku. */
export const msn = (x: number, d = 1): string => `${fmtNum(x, d)} ms`;
export const num = (x: number, d = 1): string => fmtNum(x, d);
/** Szybkie „12,3 ms” dla tysięcy opisów kropek (liczby poniżej tysiąca, jedno miejsce po przecinku). */
export function msFast(x: number): string {
  const v = Math.round(x * 10) / 10;
  return `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1).replace('.', ',')} ms`;
}
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
/** „=” albo „≈” przed zaokrąglonym wynikiem. */
export const eq = (x: number, d = 1): string => (Math.abs(x - Number(x.toFixed(d))) < 1e-9 ? '=' : '≈');

// ───────────────────────────── kamery i obszary ─────────────────────────────

const cam = (viewHeight: number, viewWidth = 22): CameraSpec => ({ mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight, viewWidth });
/** Kroki i piaskownica (ok. 684 × 631 px): x ∈ [−11; 11], y ∈ [−10,15; 10,15]. */
export const CAM_MAIN = cam(20.3);
/** Pułapki (ok. 667 × 450 px): wysokość ok. 14,8. */
export const CAM_TRAP = cam(14.8);
/** Zadania (ok. 624 × 470 px): wysokość ok. 16,6. */
export const CAM_TASK = cam(16.6);

export const PPU_MAIN = pixelsPerUnit(CAM_MAIN, SCENE_AREA.kroki);

/** Szacowana szerokość podpisu w jednostkach sceny (jak tests/engine/sceneChecks.ts). */
export function textWidth(text: string, style: 'value' | 'normal' | 'muted' | 'title', ppu: number): number {
  const ch = style === 'value' ? 8.8 : style === 'title' ? 8 : style === 'muted' ? 6.6 : 7;
  return (text.length * ch + 10) / ppu;
}

export interface Frame {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/** Kroki: wykres rozrzutu i histogram sumy u góry. */
export const SC: Frame = { x0: -9.0, x1: -1.6, y0: 2.3, y1: 8.6 };
export const HG: Frame = { x0: 1.7, x1: 10.2, y0: 2.3, y1: 8.6 };
/** Kroki: dolny pas kwadratów — podstawa, lewa krawędź, dostępna szerokość i wysokość. */
export const BOT = { yb: -8.6, x0: -10.4, w: 21, h: 7.0 };

// ───────────────────────────── osie ─────────────────────────────

function ticksOf(domain: [number, number], count: number, fmt: (v: number) => string = (v) => fmtInt(v)): AxisTick[] {
  const [lo, hi] = domain;
  return niceTicks(lo, hi, count).map((v) => ({ t: (v - lo) / (hi - lo), label: fmt(v) }));
}

/** Kreski osi poziomej: najgęstsza podziałka (do `count`), przy której podpisy o szerokości tekstu mieszczą się obok siebie. */
function fittedTicks(domain: [number, number], count: number, px: number): AxisTick[] {
  for (let c = count; c >= 2; c--) {
    const ticks = ticksOf(domain, c);
    if (ticks.length < 2) return ticks;
    const gap = (ticks[1].t - ticks[0].t) * px;
    const widest = Math.max(...ticks.map((t) => (t.label ?? '').length)) * 6.6 + 10;
    if (gap >= widest + 6) return ticks;
  }
  return ticksOf(domain, 2);
}

export function xAxis(id: string, f: Frame, domain: [number, number], title: string, count = 4, ppu = PPU_MAIN): ActorSpec {
  return { kind: 'axis', id, from: [f.x0, f.y0, 0], to: [f.x1, f.y0, 0], ticks: fittedTicks(domain, count, (f.x1 - f.x0) * ppu), title };
}
export function yAxis(id: string, f: Frame, domain: [number, number], title: string, count = 4): ActorSpec {
  return { kind: 'axis', id, from: [f.x0, f.y0, 0], to: [f.x0, f.y1, 0], ticks: ticksOf(domain, count), title, tickDir: [-1, 0, 0] };
}

// ───────────────────────────── wykres rozrzutu ─────────────────────────────

export interface ScatterOpts {
  id: string;
  titleX: string;
  titleY: string;
  infoOf: (i: number) => string;
  maxDots: number;
  /** Klamry ± jedno odchylenie na osiach: niebieska (pozioma) i pomarańczowa (pionowa). */
  brackets?: { muX: number; sdX: number; muY: number; sdY: number };
}

export function scatterActors(a: ArrayLike<number>, b: ArrayLike<number>, f: Frame, dx: [number, number], dy: [number, number], o: ScatterOpts): ActorSpec[] {
  const x = linearScale(dx, [f.x0, f.x1]);
  const y = linearScale(dy, [f.y0, f.y1]);
  const items: BlockItem[] = [];
  const n = Math.min(a.length, o.maxDots);
  for (let i = 0; i < n; i++) {
    if (!(a[i] >= dx[0] && a[i] <= dx[1] && b[i] >= dy[0] && b[i] <= dy[1])) continue;
    items.push({ key: i, pos: [x(a[i]), y(b[i]), 0.1], size: [0.09, 0.09, 0.05], color: 'neutral', tags: ['wejscia'], info: o.infoOf(i) });
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${o.id}-kropki`, shape: 'box', items },
    xAxis(`${o.id}-osx`, f, dx, o.titleX),
    yAxis(`${o.id}-osy`, f, dy, o.titleY),
  ];
  if (o.brackets) {
    const k = o.brackets;
    const cx = (v: number): number => Math.max(f.x0, Math.min(f.x1, x(v)));
    const cy = (v: number): number => Math.max(f.y0, Math.min(f.y1, y(v)));
    actors.push({
      kind: 'lines',
      id: `${o.id}-klamry`,
      series: [
        { key: 'a', points: [[cx(k.muX - k.sdX), f.y0 + 0.14, 0.2], [cx(k.muX + k.sdX), f.y0 + 0.14, 0.2]], color: 'blue', width: 6, tags: ['zasoby'] },
        { key: 'b', points: [[f.x0 + 0.14, cy(k.muY - k.sdY), 0.2], [f.x0 + 0.14, cy(k.muY + k.sdY), 0.2]], color: 'orange', width: 6, tags: ['shadery'] },
      ],
    });
  }
  return actors;
}

// ───────────────────────────── histogram ─────────────────────────────

export interface HistOpts {
  id: string;
  title: string;
  binW: number;
  /** Środek i pół szerokości pasa (rachunek); band = null — bez pasa. */
  mean: number;
  band: number | null;
  /** Podpis przy linii średniej. */
  label: string;
  ppu: number;
  /** Odmiana jednostki w opisach słupków i tytuł osi pionowej (domyślnie wejścia). */
  forms?: [string, string, string];
  yTitle?: string;
  bandOpacity?: number;
  labelOpacity?: number;
  /** Najwyższy słupek zajmuje taką część wysokości obszaru. */
  fill?: number;
}

const FORMS_WEJSCIE: [string, string, string] = ['wejście', 'wejścia', 'wejść'];

export function histActors(values: ArrayLike<number>, f: Frame, domain: [number, number], o: HistOpts): ActorSpec[] {
  const bins = Math.max(1, Math.round((domain[1] - domain[0]) / o.binW));
  const h = histogram(values, { min: domain[0], max: domain[1], bins });
  const top = Math.max(1, ...h.counts);
  const fill = o.fill ?? 0.78;
  const yTop = top / fill;
  const x = linearScale(domain, [f.x0, f.x1]);
  const u = (f.y1 - f.y0) / yTop;
  const w = (x(domain[0] + o.binW) - x(domain[0])) * 0.88;
  const bars: BlockItem[] = [];
  h.counts.forEach((c, j) => {
    if (c <= 0) return;
    const lo = h.edges[j];
    bars.push({
      key: `h${j}`,
      pos: [x(lo + o.binW / 2), f.y0 + (c * u) / 2, 0.05],
      size: [w, c * u, 0.05],
      color: 'neutral',
      tags: ['slupki'],
      info: `${num(lo)}–${num(lo + o.binW)} ms: ${fmtCount(c, ...(o.forms ?? FORMS_WEJSCIE))}`,
    });
  });
  const clampX = (v: number): number => Math.max(f.x0, Math.min(f.x1, x(v)));
  const xm = clampX(o.mean);
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${o.id}-slupki`, shape: 'box', items: bars },
    xAxis(`${o.id}-osx`, f, domain, o.title, 5, o.ppu),
    { kind: 'axis', id: `${o.id}-osy`, from: [f.x0, f.y0, 0], to: [f.x0, f.y1, 0], ticks: niceTicks(0, yTop, 3).map((v) => ({ t: v / yTop, label: fmtInt(v) })), title: o.yTitle ?? 'liczba wejść', tickDir: [-1, 0, 0] },
    { kind: 'lines', id: `${o.id}-srednia`, series: [{ key: 'm', points: [[xm, f.y0, 0.15], [xm, f.y1, 0.15]], color: 'accent', width: 3, tags: ['suma'] }] },
  ];
  if (o.band !== null) {
    const l = clampX(o.mean - o.band);
    const r = clampX(o.mean + o.band);
    actors.push({ kind: 'plane', id: `${o.id}-pas`, center: [(l + r) / 2, (f.y0 + f.y1) / 2, 0.02], size: [Math.max(0.01, r - l), f.y1 - f.y0], normal: 'z', color: 'accent', opacity: 0.16 * (o.bandOpacity ?? 1), tags: ['suma'] });
  }
  // podpis przy linii średniej: w prawo od niej, a gdy się nie mieści — w lewo
  const tw = textWidth(o.label, 'value', o.ppu);
  const right = xm + 0.15 + tw <= f.x1 + 0.6;
  const lab: LabelItem = { key: `${o.id}-sr`, pos: [right ? xm + 0.15 : xm - 0.15, f.y1 - 0.3, 0.3], text: o.label, style: 'value', color: 'accent', anchor: right ? 'left' : 'right', tags: ['suma'], keepLit: true, opacity: o.labelOpacity ?? 1 };
  actors.push({ kind: 'labels', id: `${o.id}-podpisy`, items: [lab] });
  return actors;
}

// ───────────────────────────── kwadraty wariancji ─────────────────────────────

export interface SqGeom {
  u: number;
  /** Piksele na jednostkę sceny (do gęstości podziałki). */
  ppu: number;
  yb: number;
  xBlue: number;
  xOrange: number;
  xShared: number;
  xResult: number;
  /** Środki przerw na znaki działań. */
  op1: number;
  op2: number;
  op3: number;
}

const GAP = 0.8;
export const areaLabel = (s: number): string => `${num(s, 0)} × ${num(s, 0)} = ${num(s * s, 0)}`;
export const sharedLabel = (v: number): string => `wkład wspólny: ${num(v, 1)}`;
export const sideLabel = (v: number): string => {
  const s = Math.sqrt(v);
  return `bok √${num(v, 1)} ${eq(s)} ${num(s, 1)}`;
};

/**
 * Położenia pól (stałe przy każdej korelacji: miejsce na pas i wynik liczone dla k = ±1, więc suwak nie przesuwa kwadratów).
 * Jednostka u — bok klocka 1 × 1 ms² — dobrana tak, żeby największy możliwy wynik zmieścił się w pasie.
 */
export function sqGeom(s1: number, s2: number, ppu: number, area = BOT): SqGeom {
  const maxSide = s1 + s2;
  const sharedMax = Math.max(sharedPart(s1, s2, 1), 1);
  const w1 = textWidth(areaLabel(s1), 'value', ppu);
  const w2 = textWidth(areaLabel(s2), 'value', ppu);
  const wS = textWidth(sharedLabel(-sharedMax), 'muted', ppu);
  // najdłuższy możliwy podpis boku: z przecinkiem w obu liczbach
  const wR = textWidth(`bok √${num(maxSide * maxSide, 0)},0 ≈ ${num(maxSide, 0)},0`, 'value', ppu) + 0.15;
  let u = Math.min(0.3, area.h / maxSide, area.w / (s1 + s2 + 2 * s1 + maxSide + 3 * GAP / 0.3));
  // szerokości przedziałów: kwadrat albo jego podpis, co szersze
  const slots = (uu: number): number[] => [Math.max(s1 * uu, w1), Math.max(s2 * uu, w2), Math.max(2 * s1 * uu, wS), Math.max(maxSide * uu, wR)];
  while (slots(u).reduce((a, b) => a + b, 0) + 3 * GAP > area.w && u > 0.05) u *= 0.95;
  const [a, b, c] = slots(u);
  const xBlue = area.x0 + (a - s1 * u) / 2;
  const xOrange = area.x0 + a + GAP + (b - s2 * u) / 2;
  const xShared = area.x0 + a + GAP + b + GAP;
  const xResult = xShared + c + GAP;
  return { u, ppu, yb: area.yb, xBlue, xOrange, xShared, xResult, op1: area.x0 + a + GAP / 2, op2: area.x0 + a + GAP + b + GAP / 2, op3: xShared + c + GAP / 2 };
}

function rect(key: string, x: number, y: number, w: number, h: number, color: Color, opacity: number, tags: string[], info: string): BlockItem {
  return { key, pos: [x + w / 2, y + h / 2, 0], size: [Math.max(w, 0.001), Math.max(h, 0.001), 0.04], color, opacity, tags, info };
}
function outline(key: string, x: number, y: number, w: number, h: number, color: Color, tags: string[], dashed = false, opacity = 1): LineSeries {
  const z = 0.12;
  return { key, points: [[x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], [x, y, z]], color, width: 2, tags, dashed, opacity };
}

export interface SquaresOpts {
  s1: number;
  s2: number;
  k: number;
  /** 1 — suma, −1 — różnica (wkład wspólny ze znakiem minus). */
  sign: 1 | -1;
  shared: boolean;
  result: 'none' | 'question' | 'plane' | 'blocks';
  /** Klocki wyniku (Pitagoras) — gdy result = 'blocks'. */
  blocks?: BlockItem[];
  geom: SqGeom;
  /** Krycie warstw (animacje): źródła, pas, wynik. */
  fade?: { sources?: number; result?: number };
  names?: [string, string];
}

/** Kwadraty wariancji, pas wkładu wspólnego, kwadrat wyniku z podziałką. */
export function squaresActors(o: SquaresOpts): ActorSpec[] {
  const g = o.geom;
  const u = g.u;
  const [n1, n2] = o.names ?? ['zasoby', 'shadery'];
  const src = o.fade?.sources ?? 1;
  const res = o.fade?.result ?? 1;
  const v1 = o.s1 * o.s1;
  const v2 = o.s2 * o.s2;
  const sh = o.sign * sharedPart(o.s1, o.s2, o.k);
  const total = Math.max(0, v1 + v2 + sh);
  const side = Math.sqrt(total);
  const fills: BlockItem[] = [
    rect('a', g.xBlue, g.yb, o.s1 * u, o.s1 * u, 'blue', 0.45 * src, ['zasoby'], `wariancja (${n1}): ${areaLabel(o.s1)} klocków 1 × 1`),
    rect('b', g.xOrange, g.yb, o.s2 * u, o.s2 * u, 'orange', 0.45 * src, ['shadery'], `wariancja (${n2}): ${areaLabel(o.s2)} klocków 1 × 1`),
  ];
  const lines: LineSeries[] = [outline('a', g.xBlue, g.yb, o.s1 * u, o.s1 * u, 'blue', ['zasoby'], false, src), outline('b', g.xOrange, g.yb, o.s2 * u, o.s2 * u, 'orange', ['shadery'], false, src)];
  const labels: LabelItem[] = [
    { key: 'pole-a', pos: [g.xBlue + (o.s1 * u) / 2, g.yb + o.s1 * u + 0.3, 0.3], text: areaLabel(o.s1), style: 'value', color: 'blue', anchor: 'bottom', tags: ['zasoby'], opacity: src },
    { key: 'pole-b', pos: [g.xOrange + (o.s2 * u) / 2, g.yb + o.s2 * u + 0.3, 0.3], text: areaLabel(o.s2), style: 'value', color: 'orange', anchor: 'bottom', tags: ['shadery'], opacity: src },
    { key: 'op1', pos: [g.op1, g.yb + 0.5, 0.3], text: '+', style: 'value', opacity: src },
  ];
  if (o.shared) {
    const wu = Math.abs(sh) / o.s2; // szerokość w jednostkach (wysokość = s2)
    const neg = sh < 0;
    fills.push(rect('wsp', g.xShared, g.yb, wu * u, o.s2 * u, neg ? 'muted' : 'blueSoft', neg ? 0.45 : 0.75, ['wspolny'], `wkład wspólny: ${num(sh, 1)} klocków${neg ? ' — odejmujemy' : ''}`));
    if (!neg && wu > 0) {
      // pomarańczowo-niebieski pas: co drugi pasek pomarańczowy
      const stripes = Math.max(1, Math.round((o.s2 * u) / 0.35));
      for (let j = 0; j < stripes; j += 2) fills.push(rect(`wsp${j}`, g.xShared, g.yb + (j * o.s2 * u) / stripes, wu * u, (o.s2 * u) / stripes, 'orangeSoft', 0.85, ['wspolny'], `wkład wspólny: ${num(sh, 1)} klocków`));
    }
    lines.push(outline('wsp', g.xShared, g.yb, wu * u, o.s2 * u, neg ? 'muted' : 'ink', ['wspolny'], neg));
    labels.push(
      { key: 'op2', pos: [g.op2, g.yb + 0.5, 0.3], text: neg ? '−' : '+', style: 'value' },
      { key: 'pole-wsp', pos: [g.xShared, g.yb + o.s2 * u + 0.3, 0.3], text: sharedLabel(sh), style: 'muted', color: neg ? 'muted' : 'ink', anchor: 'left', tags: ['wspolny'] },
    );
  }
  const actors: ActorSpec[] = [];
  if (o.result !== 'none') {
    const shown = o.result === 'question' ? o.s1 + o.s2 : side;
    labels.push({ key: 'op3', pos: [g.op3, g.yb + 0.5, 0.3], text: '=', style: 'value', opacity: res });
    if (o.result === 'plane') fills.push(rect('wynik', g.xResult, g.yb, side * u, side * u, 'accent', 0.22 * res, ['wynik'], `wariancja sumy: ${num(total, 1)} klocków; bok ${num(side, 1)}`));
    lines.push(outline('wynik', g.xResult, g.yb, shown * u, shown * u, 'accent', ['wynik'], o.result === 'question', res));
    labels.push({
      key: 'bok',
      pos: [g.xResult, g.yb + shown * u + 0.3, 0.3],
      text: o.result === 'question' ? 'bok = ?' : sideLabel(total),
      style: 'value',
      color: 'accent',
      anchor: 'left',
      tags: ['wynik'],
      opacity: res,
    });
    const maxSide = o.s1 + o.s2;
    // podziałka boku: tyle podpisanych kresek, ile mieści się co ok. 45 px; przy bardzo krótkiej osi tylko koniec
    const px = maxSide * u * g.ppu;
    const ticks: AxisTick[] = px < 30 ? [{ t: 1, label: fmtInt(maxSide) }] : niceTicks(0, maxSide, Math.max(1, Math.floor(px / 45))).map((v) => ({ t: v / maxSide, label: fmtInt(v) }));
    actors.push({ kind: 'axis', id: 'os-bok', from: [g.xResult, g.yb, 0.2], to: [g.xResult + maxSide * u, g.yb, 0.2], ticks, opacity: res });
  }
  actors.unshift(
    { kind: 'blocks', id: 'pola', shape: 'box', items: fills },
    { kind: 'lines', id: 'obrysy', series: lines },
    { kind: 'blocks', id: 'klocki', shape: 'box', items: o.result === 'blocks' ? (o.blocks ?? []) : [] },
    { kind: 'labels', id: 'pola-podpisy', items: labels },
  );
  return actors;
}

/**
 * Pitagoras: komórki kwadratu wyniku. Komórka (wiersz, kolumna) kwadratu s × s jest niebieska, gdy leży w rogu s1 × s1,
 * a pomarańczowa w pozostałej „literze L” (s² − s1² = s2² komórek). Zwraca, z której komórki źródła pochodzi każda komórka wyniku.
 */
export function pythagorasCells(s1: number, s2: number): Array<{ from: 'a' | 'b'; src: [number, number]; dst: [number, number] }> {
  const s = Math.round(Math.sqrt(s1 * s1 + s2 * s2));
  const out: Array<{ from: 'a' | 'b'; src: [number, number]; dst: [number, number] }> = [];
  let j = 0;
  for (let r = 0; r < s; r++) {
    for (let c = 0; c < s; c++) {
      if (r < s1 && c < s1) out.push({ from: 'a', src: [r, c], dst: [r, c] });
      else {
        out.push({ from: 'b', src: [Math.floor(j / s2), j % s2], dst: [r, c] });
        j++;
      }
    }
  }
  return out;
}

/** Klocki Pitagorasa w chwili p (0 = w kwadratach źródłowych, 1 = w kwadracie wyniku). */
export function pythagorasBlocks(s1: number, s2: number, g: SqGeom, p: (i: number) => number): BlockItem[] {
  const u = g.u;
  return pythagorasCells(s1, s2).map((cell, i) => {
    const x0 = cell.from === 'a' ? g.xBlue : g.xOrange;
    const sx = x0 + (cell.src[1] + 0.5) * u;
    const sy = g.yb + (cell.src[0] + 0.5) * u;
    const dx = g.xResult + (cell.dst[1] + 0.5) * u;
    const dy = g.yb + (cell.dst[0] + 0.5) * u;
    const q = p(i);
    const lift = Math.sin(Math.PI * q) * 1.2;
    return {
      key: i,
      pos: [sx + (dx - sx) * q, sy + (dy - sy) * q + lift, 0.08] as Vec3,
      size: [u * 0.86, u * 0.86, 0.05] as Vec3,
      color: (cell.from === 'a' ? 'blue' : 'orange') as Color,
      tags: [cell.from === 'a' ? 'zasoby' : 'shadery', 'wynik'],
      info: cell.from === 'a' ? 'klocek wariancji zasobów (1 × 1)' : 'klocek wariancji shaderów (1 × 1)',
    };
  });
}

// ───────────────────────────── słupki średnich (krok 2) ─────────────────────────────

export function meanBarsActors(muA: number, muB: number, opacity = 1): ActorSpec[] {
  const x0 = -6.2;
  const s = 0.16;
  const rows = [-3.4, -5.2, -7.0];
  const h = 0.9;
  const items: BlockItem[] = [
    rect('m-a', x0, rows[0] - h / 2, muA * s, h, 'blue', opacity, ['zasoby'], `średnia zasobów: ${msn(muA)}`),
    rect('m-b', x0, rows[1] - h / 2, muB * s, h, 'orange', opacity, ['shadery'], `średnia shaderów: ${msn(muB)}`),
    rect('m-sa', x0, rows[2] - h / 2, muA * s, h, 'blue', opacity, ['zasoby', 'suma'], `część sumy od zasobów: ${msn(muA)}`),
    rect('m-sb', x0 + muA * s, rows[2] - h / 2, muB * s, h, 'orange', opacity, ['shadery', 'suma'], `część sumy od shaderów: ${msn(muB)}`),
  ];
  const end = x0 + (muA + muB) * s;
  const lab = (key: string, y: number, text: string, color: Color, tags: string[]): LabelItem => ({ key, pos: [x0 - 0.2, y, 0.3], text, style: 'value', color, anchor: 'right', tags, opacity });
  return [
    { kind: 'blocks', id: 'srednie', shape: 'box', items },
    { kind: 'lines', id: 'srednie-kreska', series: [{ key: 's', points: [[end, rows[2] - 0.8, 0.2], [end, rows[2] + 0.8, 0.2]], color: 'accent', width: 3, tags: ['suma'], opacity }] },
    {
      kind: 'labels',
      id: 'srednie-podpisy',
      items: [lab('l-a', rows[0], `zasoby: ${msn(muA)}`, 'blue', ['zasoby']), lab('l-b', rows[1], `shadery: ${msn(muB)}`, 'orange', ['shadery']), lab('l-s', rows[2], `suma: ${msn(muA + muB)}`, 'accent', ['suma'])],
    },
  ];
}

// ───────────────────────────── belka z lekcji 2.9 (krok 1) ─────────────────────────────

const BEAM = { x0: -9.8, x1: 9.8, dom: [-1, 9] as [number, number], y: -6.4, massH: 4, sqGap: 3.0 };
export const beamX = linearScale(BEAM.dom, [BEAM.x0, BEAM.x1]);
const UNIT = (BEAM.x1 - BEAM.x0) / (BEAM.dom[1] - BEAM.dom[0]);

/** Belka: masy-szanse, kwadraty odległości od wartości oczekiwanej (część wypełniona = szansa), znacznik wartości oczekiwanej. */
export function beamActors(values: readonly number[], probs: readonly number[], ev: number): ActorSpec[] {
  const base = BEAM.y + BEAM.sqGap;
  const fills: BlockItem[] = [];
  const outl: LineSeries[] = [];
  const labels: LabelItem[] = [];
  values.forEach((v, i) => {
    const x = beamX(v);
    const p = probs[i];
    const d = Math.abs(v - ev);
    const side = d * UNIT;
    fills.push(rect(`masa${i}`, x - 0.45, BEAM.y + 0.06, 0.9, p * BEAM.massH, 'neutral', 1, [`w${i}`], `${fmtCount(v, 'błąd', 'błędy', 'błędów')} w sesji: szansa ${fmtFixed(p, 2)}`));
    fills.push(rect(`kw${i}`, x - side / 2, base, side, side * p, 'accent', 0.55, [`w${i}`], `wkład: szansa × kwadrat = ${fmtFixed(p, 2)} × ${fmtFixed(d * d, 2)} = ${num(p * d * d, 4)}`));
    outl.push(outline(`kw${i}`, x - side / 2, base, side, side, 'ink', [`w${i}`]));
    labels.push(
      { key: `p${i}`, pos: [x, BEAM.y + p * BEAM.massH + 0.12, 0.3], text: fmtFixed(p, 2), style: 'normal', anchor: 'bottom', tags: [`w${i}`] },
      { key: `d${i}`, pos: [x, base + side + 0.25, 0.3], text: fmtFixed(d * d, 2), style: 'value', anchor: 'bottom', tags: [`w${i}`] },
    );
  });
  const xe = beamX(ev);
  labels.push({ key: 'ev', pos: [xe + 0.15, base + 10.6, 0.3], text: `wartość oczekiwana: ${num(ev, 2)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['ev'], keepLit: true });
  const ticks: AxisTick[] = [];
  for (let v = 0; v <= 8; v++) ticks.push({ t: (v - BEAM.dom[0]) / (BEAM.dom[1] - BEAM.dom[0]), label: fmtInt(v) });
  return [
    { kind: 'blocks', id: 'belka', shape: 'box', items: [rect('belka', BEAM.x0, BEAM.y - 0.12, BEAM.x1 - BEAM.x0, 0.12, 'neutral', 1, [], 'belka')] },
    { kind: 'blocks', id: 'pola', shape: 'box', items: fills },
    { kind: 'lines', id: 'obrysy', series: outl },
    { kind: 'lines', id: 'ev-linia', series: [{ key: 'ev', points: [[xe, BEAM.y - 0.12, 0.2], [xe, base + 10.4, 0.2]], color: 'accent', width: 2, dashed: true, tags: ['ev'] }] },
    { kind: 'axis', id: 'belka-os', from: [BEAM.x0, BEAM.y - 0.12, 0], to: [BEAM.x1, BEAM.y - 0.12, 0], ticks, title: 'liczba błędów w sesji' },
    { kind: 'labels', id: 'belka-podpisy', items: labels },
  ];
}

// ───────────────────────────── dni (krok 5) ─────────────────────────────

export const DAYF: Frame = { x0: -8.4, x1: 9.4, y0: -6.6, y1: 6.4 };

export function dayDomain(days: readonly number[], center: number): [number, number] {
  const lo = Math.min(center - 300, ...days);
  const hi = Math.max(center + 300, ...days);
  return [Math.floor(lo / 100) * 100, Math.ceil(hi / 100) * 100];
}

export function dayActors(days: readonly number[], center: number, half: number, label: string): ActorSpec[] {
  const f = DAYF;
  const dom = dayDomain(days, center);
  const x = linearScale([0.5, days.length + 0.5], [f.x0, f.x1]);
  const y = linearScale(dom, [f.y0, f.y1]);
  const dots: BlockItem[] = days.map((d, i) => ({
    key: `d${i}`,
    pos: [x(i + 1), y(d), 0.2],
    size: 0.32,
    color: Math.abs(d - center) <= half ? 'neutral' : 'orange',
    tags: ['dni'],
    info: `dzień ${fmtInt(i + 1)}: ${fmtCount(d, 'błąd', 'błędy', 'błędów')}`,
  }));
  const xTicks: AxisTick[] = [1, 10, 20, days.length].map((d) => ({ t: (x(d) - f.x0) / (f.x1 - f.x0), label: fmtInt(d) }));
  const yTicks: AxisTick[] = niceTicks(dom[0], dom[1], 5).map((v) => ({ t: (v - dom[0]) / (dom[1] - dom[0]), label: fmtInt(v) }));
  return [
    { kind: 'plane', id: 'dni-pas', center: [(f.x0 + f.x1) / 2, (y(center - half) + y(center + half)) / 2, 0.02], size: [f.x1 - f.x0, y(center + half) - y(center - half)], normal: 'z', color: 'accent', opacity: 0.18, tags: ['pas'] },
    { kind: 'lines', id: 'dni-linia', series: [{ key: 'c', points: [[f.x0, y(center), 0.1], [f.x1, y(center), 0.1]], color: 'accent', width: 3, tags: ['pas'] }] },
    { kind: 'blocks', id: 'dni', shape: 'sphere', items: dots },
    { kind: 'axis', id: 'dni-osx', from: [f.x0, f.y0, 0], to: [f.x1, f.y0, 0], ticks: xTicks, title: 'dzień' },
    { kind: 'axis', id: 'dni-osy', from: [f.x0, f.y0, 0], to: [f.x0, f.y1, 0], ticks: yTicks, title: 'błędy w ciągu dnia', tickDir: [-1, 0, 0] },
    { kind: 'labels', id: 'dni-podpisy', items: [{ key: 'pas', pos: [f.x0 + 0.3, f.y1 - 0.4, 0.3], text: label, style: 'value', color: 'accent', anchor: 'left', tags: ['pas'], keepLit: true }] },
  ];
}

/** Kadr do testów i ustawień: obszar zadań. */
export const AREA_TASK: PixelArea = SCENE_AREA.zadania;
