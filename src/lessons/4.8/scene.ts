/**
 * Lekcja 4.8 — sceny płaskie. Każdy obraz składa się z czterech aktorów o stałych id: `lampki` (kule), `klocki`
 * (prostopadłościany: bramka, taśma, słupki), `linie` i `podpisy` — dzięki temu animacje między krokami nie migają.
 * Kolory części 4: niebieski = zwykły przebieg, pomarańczowy = różnica / wada, accent = zapalona lampka i bieżący podkrok.
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { formatBinary, toBits } from '../../stats/generators';
import { BOTS, PAIRS, WORD, EXP_ARENA, EXP_BOTH, LFSR_W, SD_ARENA, SD_BOTH, TAPS, TWO32, bothOff, type BotStats, type Trace } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.4, viewWidth: 22 };
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 22 };

// ───────────────────────────── składanie obrazu ─────────────────────────────

export interface Parts { lamps: BlockItem[]; boxes: BlockItem[]; lines: LineSeries[]; labels: LabelItem[] }
export const newParts = (): Parts => ({ lamps: [], boxes: [], lines: [], labels: [] });
export function compose(cam: CameraSpec, caption: string, p: Parts, overlays?: OverlaySpec[]): SceneSpec {
  return {
    camera: cam,
    actors: [
      { kind: 'blocks', id: 'lampki', shape: 'sphere', items: p.lamps },
      { kind: 'blocks', id: 'klocki', shape: 'box', items: p.boxes },
      { kind: 'lines', id: 'linie', series: p.lines },
      { kind: 'labels', id: 'podpisy', items: p.labels },
    ],
    overlays,
    caption,
  };
}
const label = (key: string, x: number, y: number, text: string, style: LabelItem['style'] = 'muted', extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos: [x, y, 0], text, style, ...extra });
const seg = (key: string, pts: Array<[number, number]>, color: Color, width = 2, extra: Partial<LineSeries> = {}): LineSeries => ({ key, points: pts.map(([x, y]): Vec3 => [x, y, 0]), color, width, ...extra });

/** Położenie lampki c (0 = lewa) w słowie o szerokości w między xl a xr; przerwa co 4 (8 lampek) albo co 8 lampek. */
export function lampX(c: number, w: number, xl: number, xr: number): number {
  const g = w <= 8 ? 4 : 8, gap = w <= 8 ? 0.35 : 0.3;
  const gaps = Math.max(0, Math.ceil(w / g) - 1);
  const dx = (xr - xl - gaps * gap) / Math.max(1, w - 1);
  return xl + c * dx + Math.floor(c / g) * gap;
}
const lampSize = (w: number, xl: number, xr: number, max: number): number => Math.min(max, ((xr - xl) / Math.max(1, w - 1)) * 0.78);

/** `1000 1000` — lampki w grupach po 4. */
export const nibbles = (x: number, w: number): string => formatBinary(x, w).replace(/(.{4})(?=.)/g, '$1 ');
export const BIG_SEP = ' ';
export function fmtBig(x: bigint): string {
  const s = x.toString();
  let out = '';
  for (let i = 0; i < s.length; i++) out += (i > 0 && (s.length - i) % 3 === 0 ? BIG_SEP : '') + s[i];
  return out;
}

// ───────────────────────────── rejestr 8 lampek (kroki 1–2) ─────────────────────────────

const RG = { y: 5.6, x0: -7.9, dx: 1.3, gx: -1.4, gy: 1.8, tapeY: -3.4, tapeX0: -9.7, tapeDx: 1.85, tapeN: 11 };
export const regX = (c: number): number => RG.x0 + c * RG.dx;
export interface RegScene {
  value: number;
  tape: number[];
  caption: string;
  /** Tytuł taśmy. */
  tapeTitle: string;
  /** Lampki w ruchu (animacja). */
  ghosts?: BlockItem[];
  /** Statyczne lampki zgaszone (w trakcie ruchu). */
  blank?: boolean;
  /** Ziarno 0: dopisek o martwym stanie. */
  dead?: boolean;
  /** Linia przy bramce: nowa lampka. */
  showNew?: boolean;
}
export function registerScene(r: RegScene): SceneSpec {
  const p = newParts();
  const bits = toBits(r.value, LFSR_W);
  const tapCols = TAPS.map((t) => LFSR_W - 1 - t);
  bits.forEach((b, c) => {
    const on = b === 1 && !r.blank;
    p.lamps.push({ key: `rg${c}`, pos: [regX(c), RG.y, 0], size: 0.95, color: on ? 'accent' : 'muted', opacity: on ? 1 : 0.45, glow: on || undefined, info: `lampka ${LFSR_W - 1 - c}: ${b ? 'zapalona' : 'zgaszona'}` });
    p.labels.push(label(`no${c}`, regX(c), RG.y + 0.95, String(LFSR_W - 1 - c)));
  });
  // odczepy i bramka XOR
  tapCols.forEach((c, i) => {
    p.boxes.push({ key: `od${i}`, pos: [regX(c), RG.y - 0.75, 0], size: [0.95, 0.16, 0.1], color: 'blue' });
    p.lines.push(seg(`po${i}`, [[regX(c), RG.y - 0.85], [regX(c), 3.7], [RG.gx + (i - 1.5) * 0.6, RG.gy + 0.55]], 'blue', 2));
  });
  p.boxes.push({ key: 'bramka', pos: [RG.gx, RG.gy, 0], size: [3.0, 0.9, 0.2], color: 'blueSoft' });
  p.labels.push(label('xor', RG.gx, RG.gy, 'XOR', 'value'));
  p.lines.push(seg('zwrot', [[RG.gx, RG.gy - 0.55], [RG.gx, 0.4], [-10.0, 0.4], [-10.0, RG.y], [regX(0) - 0.6, RG.y]], 'blue', 2));
  if (r.showNew) p.labels.push(label('nowa', -5.7, 1.0, `nowa lampka: ${bits[0]}`, 'value', { color: 'accent' }));
  // strzałka przesunięcia
  const ay = 7.6;
  p.lines.push(seg('strzalka', [[regX(0), ay], [regX(LFSR_W - 1), ay]], 'muted', 2), seg('grot1', [[regX(LFSR_W - 1), ay], [regX(LFSR_W - 1) - 0.4, ay + 0.3]], 'muted', 2), seg('grot2', [[regX(LFSR_W - 1), ay], [regX(LFSR_W - 1) - 0.4, ay - 0.3]], 'muted', 2));
  p.labels.push(label('przes', (regX(0) + regX(LFSR_W - 1)) / 2, ay + 0.65, 'przesunięcie w prawo o jedną lampkę'));
  // odczyt po prawej
  p.labels.push(label('stan', 3.1, RG.y + 0.6, 'stan', 'muted', { anchor: 'left' }), label('wart', 3.1, RG.y - 0.05, fmtInt(r.value), 'value', { anchor: 'left' }), label('zapis', 3.1, RG.y - 0.65, nibbles(r.value, LFSR_W), 'muted', { anchor: 'left' }));
  if (r.dead) p.labels.push(label('martwy', 3.1, RG.y - 1.4, 'martwy stan: stoi w miejscu', 'normal', { anchor: 'left', color: 'orange' }));
  // taśma
  p.labels.push(label('tasma', -10.9, -1.9, r.tapeTitle, 'muted', { anchor: 'left' }));
  r.tape.slice(-RG.tapeN).forEach((v, i, arr) => {
    const cur = i === arr.length - 1;
    p.boxes.push({ key: `tp${i}`, pos: [RG.tapeX0 + i * RG.tapeDx, RG.tapeY, 0], size: [1.65, 1.0, 0.2], color: cur ? 'accent' : 'blueSoft', info: `stan ${v}` });
    p.labels.push(label(`tl${i}`, RG.tapeX0 + i * RG.tapeDx, RG.tapeY, fmtInt(v), 'normal', { keepLit: true }));
  });
  return compose(CAM, r.caption, { ...p, lamps: [...p.lamps, ...(r.ghosts ?? [])] });
}
/** Lampki w ruchu w kroku 1: każda zapalona lampka o jedno miejsce w prawo, nowa wchodzi z bramki. */
export function registerGhosts(from: number, p: number): BlockItem[] {
  const bits = toBits(from, LFSR_W);
  const nw = bits.reduce((a, b, c) => (TAPS.some((t) => LFSR_W - 1 - t === c) ? a ^ b : a), 0);
  const out: BlockItem[] = [];
  bits.forEach((b, c) => {
    if (!b) return;
    const lost = c === LFSR_W - 1;
    out.push({ key: `gh${c}`, pos: [lerp(regX(c), regX(c) + RG.dx, p), RG.y, 0.4], size: 0.95, color: lost ? 'orange' : 'accent', opacity: lost ? Math.max(0, 1 - p) : 1, glow: true });
  });
  if (nw) out.push({ key: 'ghn', pos: [lerp(RG.gx, regX(0), p), lerp(RG.gy, RG.y, p), 0.4], size: 0.95, color: 'accent', glow: true });
  return out;
}

// ───────────────────────────── słowo 32 lampek: trzy podkroki (krok 3) ─────────────────────────────

export interface WordRow { name: string; value: number; against?: number }
/** Rzędy 32 lampek jeden pod drugim. `against` — wcześniejszy stan: lampki przełączone XOR-em są pomarańczowe. */
export function wordScene(rows: WordRow[], caption: string, visible: number): SceneSpec {
  const p = newParts();
  const xl = -9.0, xr = 1.6, w = 32, top = 8.0, pitch = 2.45;
  rows.forEach((r, i) => {
    if (i >= visible) return;
    const y = top - i * pitch;
    const bits = toBits(r.value, w), prev = r.against === undefined ? null : toBits(r.against, w);
    bits.forEach((b, c) => {
      const flipped = prev !== null && prev[c] !== b;
      const color: Color = flipped ? 'orange' : b ? 'accent' : 'muted';
      p.lamps.push({ key: `w${i}-${c}`, pos: [lampX(c, w, xl, xr), y, 0], size: lampSize(w, xl, xr, 0.5), color, opacity: b || flipped ? 1 : 0.45, glow: b === 1 || undefined, info: `${r.name}, lampka ${w - 1 - c}: ${b ? 'zapalona' : 'zgaszona'}` });
    });
    p.labels.push(label(`wn${i}`, 2.6, y + 0.45, r.name, 'muted', { anchor: 'left' }), label(`wv${i}`, 2.6, y - 0.2, fmtInt(r.value), 'value', { anchor: 'left' }));
  });
  p.labels.push(label('w31', lampX(0, w, xl, xr), top + 0.95, '31'), label('w0', lampX(w - 1, w, xl, xr), top + 0.95, '0'));
  return compose(CAM, caption, p);
}

// ───────────────────────────── diagram lawiny (kroki 4–5, piaskownica, zadania) ─────────────────────────────

const DG = { xl: -8.4, xr: 2.6, labelX: -11.0, countX: 3.35, barX: 4.9, barW: 5.2, top: 8.0 };
export type DiagMode = 'states' | 'diff';
interface Prepared { rowsPerK: number; K: number; lamps: BlockItem[][]; boxes: BlockItem[][]; labels: LabelItem[][]; bottom: number; width: number }
const uids = new WeakMap<object, number>();
let nextUid = 1;
const uid = (o: object): number => { if (!uids.has(o)) uids.set(o, nextUid++); return uids.get(o)!; };
const prepared = new Map<string, Prepared>();

export interface DiagramInput {
  mode: DiagMode;
  a: Trace;
  /** Drugi stan bazowy (tylko tryb różnic: drugi wiersz każdego kroku). */
  b?: Trace;
}
function prepare(inp: DiagramInput): Prepared {
  const key = `${inp.mode}|${uid(inp.a)}|${inp.b ? uid(inp.b) : 0}`;
  const hit = prepared.get(key);
  if (hit) return hit;
  const w = inp.a.width, K = inp.a.rows.length;
  const rowsPerK = inp.mode === 'states' || inp.b ? 2 : 1;
  const pitch = rowsPerK === 2 ? 1.75 : 0.85, inner = 0.5, size = Math.min(0.42, ((DG.xr - DG.xl) / Math.max(1, w - 1)) * 0.78);
  const lamps: BlockItem[][] = [], boxes: BlockItem[][] = [], labels: LabelItem[][] = [];
  for (let k = 0; k < K; k++) {
    const yk = DG.top - k * pitch, ra = inp.a.rows[k];
    const lines: Array<{ bits: number[]; diff: number[]; state: boolean; tag: string }> = [];
    const xor = (x: number[], y: number[]): number[] => x.map((v, i) => v ^ y[i]);
    if (inp.mode === 'states') {
      const d = xor(ra.a, ra.b);
      lines.push({ bits: ra.a, diff: d, state: true, tag: 'stan A' }, { bits: ra.b, diff: d, state: true, tag: 'stan B' });
    } else {
      const d = xor(ra.a, ra.b);
      lines.push({ bits: d, diff: d, state: false, tag: 'para A' });
      if (inp.b) { const rb = inp.b.rows[k]; lines.push({ bits: xor(rb.a, rb.b), diff: xor(rb.a, rb.b), state: false, tag: 'para B' }); }
    }
    const kl: BlockItem[] = [], ll: LabelItem[] = [];
    lines.forEach((ln, j) => {
      const y = yk - j * inner;
      ln.bits.forEach((bit, c) => {
        const differs = ln.diff[c] === 1;
        const color: Color = differs ? 'orange' : ln.state && bit ? 'blue' : 'muted';
        kl.push({ key: `d${k}-${j}-${c}`, pos: [lampX(c, w, DG.xl, DG.xr), y, 0], size, color, opacity: differs || (ln.state && bit) ? 1 : 0.4, info: `krok ${k}, ${ln.tag}, lampka ${w - 1 - c}: ${inp.mode === 'diff' ? (differs ? 'różna' : 'taka sama') : `${bit ? 'zapalona' : 'zgaszona'}${differs ? ', różna' : ''}`}` });
      });
    });
    const yc = yk - (rowsPerK - 1) * inner / 2;
    ll.push(label(`kr${k}`, DG.labelX, yc, `krok ${k}`, 'muted', { anchor: 'left' }));
    ll.push(label(`n${k}`, DG.countX, yc, fmtInt(ra.count), 'value', { anchor: 'left' }));
    const L = Math.max(0.001, (ra.count / w) * DG.barW);
    boxes.push([{ key: `b${k}`, pos: [DG.barX + L / 2, yc, 0], size: [L, 0.28, 0.1], color: 'orange', info: `krok ${k}: ${ra.count} różnych lampek` }]);
    lamps.push(kl); labels.push(ll);
  }
  const pr = { rowsPerK, K, lamps, boxes, labels, bottom: DG.top - (K - 1) * pitch - (rowsPerK - 1) * inner, width: w };
  if (prepared.size > 200) prepared.clear();
  prepared.set(key, pr);
  return pr;
}
/** Diagram: widoczne `shown` wierszy (ułamek = ostatni wiersz jeszcze blaknie). */
export function diagramScene(inp: DiagramInput, shown: number, caption: string, cam: CameraSpec = CAM): SceneSpec {
  const pr = prepare(inp), p = newParts();
  const full = Math.min(pr.K, Math.floor(shown + 1e-9)), frac = shown - full;
  const fade = <T extends { opacity?: number }>(items: T[], f: number): T[] => items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * f }));
  for (let k = 0; k < full; k++) { p.lamps.push(...pr.lamps[k]); p.boxes.push(...pr.boxes[k]); p.labels.push(...pr.labels[k]); }
  if (full < pr.K && frac > 0.001) { p.lamps.push(...fade(pr.lamps[full], frac)); p.boxes.push(...fade(pr.boxes[full], frac)); p.labels.push(...fade(pr.labels[full], frac)); }
  const w = pr.width, xh = DG.barX + DG.barW / 2;
  p.lines.push(seg('polowa', [[xh, DG.top + 0.55], [xh, pr.bottom - 0.5]], 'accent', 2, { dashed: true }));
  p.labels.push(label('h0', DG.barX, DG.top + 1.25, '0'), label('hh', xh, DG.top + 1.25, `połowa = ${fmtInt(w / 2)}`, 'muted', { color: 'accent' }), label('hw', DG.barX + DG.barW, DG.top + 1.25, fmtInt(w)));
  return compose(cam, caption, p);
}

// ───────────────────────────── wykres średniej (krok 5) ─────────────────────────────

const CH = { x0: -6.4, dx: 1.6, y0: -6.0, ky: 12 / 32 };
const chX = (k: number): number => CH.x0 + k * CH.dx;
const chY = (v: number): number => CH.y0 + v * CH.ky;
export interface ChartInput { counts: number[][]; mean: number[]; lamp: number; threshold: number; fmix: number; strongK: number }
export function chartScene(c: ChartInput, caption: string): SceneSpec {
  const p = newParts(), n = c.mean.length - 1, xEnd = chX(n);
  p.lines.push(seg('os-y', [[CH.x0 - 0.6, CH.y0], [CH.x0 - 0.6, chY(32)]], 'ink', 2), seg('os-x', [[CH.x0 - 0.6, CH.y0], [xEnd + 0.4, CH.y0]], 'ink', 2));
  [0, 8, 16, 24, 32].forEach((v) => p.labels.push(label(`ty${v}`, CH.x0 - 0.95, chY(v), fmtInt(v), 'muted', { anchor: 'right' })));
  for (let k = 0; k <= n; k++) p.labels.push(label(`tx${k}`, chX(k), CH.y0 - 0.55, fmtInt(k)));
  p.labels.push(label('ty-t', CH.x0 - 0.6, chY(32) + 0.9, `różnych lampek (z ${fmtInt(WORD)})`, 'muted'), label('tx-t', (chX(0) + xEnd) / 2, CH.y0 - 1.4, 'liczba kroków xorshift32', 'muted'));
  c.counts.forEach((cnt, j) => {
    if (j !== c.lamp) p.lines.push(seg(`l${j}`, cnt.map((v, k) => [chX(k), chY(v)] as [number, number]), 'muted', 1, { opacity: 0.4 }));
  });
  p.lines.push(seg(`l${c.lamp}`, c.counts[c.lamp].map((v, k) => [chX(k), chY(v)] as [number, number]), 'orange', 3));
  p.lines.push(seg('prog', [[CH.x0 - 0.6, chY(c.threshold)], [xEnd + 0.4, chY(c.threshold)]], 'accent', 2, { dashed: true }));
  // podpis linii połowy z prawej, pod linią: z lewej, na tej samej wysokości, stoi podpis fmix32 (ok. 16 lampek)
  p.labels.push(label('prog-t', xEnd + 0.4, chY(c.threshold) - 0.45, `połowa = ${fmtInt(c.threshold)}`, 'muted', { anchor: 'right', color: 'accent' }));
  p.lines.push(seg('srednia', c.mean.map((v, k) => [chX(k), chY(v)] as [number, number]), 'blue', 4));
  c.mean.forEach((v, k) => {
    p.lamps.push({ key: `m${k}`, pos: [chX(k), chY(v), 0.2], size: k === c.strongK ? 0.45 : 0.28, color: 'blue', info: `po ${k} krokach: średnio ${fmtFixed(v, 2)} różnych lampek` });
    if (k > 0) p.labels.push(label(`mv${k}`, chX(k), chY(v) + 0.55, fmtFixed(v, 2), k === c.strongK ? 'value' : 'muted'));
  });
  p.lamps.push({ key: 'fmix', pos: [chX(1), chY(c.fmix), 0.2], size: 0.4, color: 'orange', info: `fmix32 po jednym wywołaniu: średnio ${fmtFixed(c.fmix, 1)} różnych lampek` });
  p.labels.push(label('fmix-t', chX(1) + 0.4, chY(c.fmix) + 0.6, `fmix32: ${fmtFixed(c.fmix, 1)}`, 'muted', { anchor: 'left', color: 'orange' }));
  p.labels.push(label('lg1', -5.2, 5.85, 'niebieska: średnia po wszystkich lampkach', 'muted', { anchor: 'left', color: 'blue' }), label('lg2', -5.2, 5.2, `pomarańczowa: zmieniona lampka ${fmtInt(c.lamp)}`, 'muted', { anchor: 'left', color: 'orange' }), label('lg3', -5.2, 4.55, 'szare: pozostałe lampki', 'muted', { anchor: 'left' }));
  return compose(CAM, caption, p);
}

// ───────────────────────────── boty: rozrzut pierwszych liczb i tabela par ─────────────────────────────

export interface ScatterLayout { cam: CameraSpec; xl: number; xr: number; yb: number; yt: number; axisY: number; tickY: number; titleY: number; topY: number }
export const SC_BIG: ScatterLayout = { cam: CAM, xl: -6.6, xr: 9.4, yb: -2.0, yt: 7.4, axisY: -2.5, tickY: -3.05, titleY: -3.7, topY: 8.7 };
export const SC_SMALL: ScatterLayout = { cam: CAM_SMALL, xl: -6.6, xr: 9.4, yb: -5.1, yt: 5.3, axisY: -5.6, tickY: -6.2, titleY: -6.85, topY: 5.95 };
export interface ScatterSet { stats: BotStats; color: Color; name: string }
/** Pierwsza liczba każdego bota (oś pozioma, jako ułamek 0…1) i numer bota (oś pionowa). */
export function scatterScene(sets: ScatterSet[], L: ScatterLayout, caption: string, overlays?: OverlaySpec[]): SceneSpec {
  const p = newParts();
  const sx = (f: number): number => L.xl + f * (L.xr - L.xl), sy = (n: number): number => L.yb + ((n - 1) / (BOTS - 1)) * (L.yt - L.yb);
  const arenaW = 0.2 * (L.xr - L.xl);
  p.boxes.push({ key: 'arena', pos: [L.xl + arenaW / 2, (L.yb + L.yt) / 2, -0.2], size: [arenaW, L.yt - L.yb + 0.4, 0.05], color: 'accent', opacity: 0.16 });
  p.lines.push(seg('os-x', [[L.xl, L.axisY], [L.xr, L.axisY]], 'ink', 2), seg('os-y', [[L.xl - 0.2, L.yb - 0.2], [L.xl - 0.2, L.yt + 0.2]], 'ink', 2));
  [0, 0.2, 0.5, 1].forEach((f, i) => p.labels.push(label(`tx${i}`, sx(f), L.tickY, fmtNum(f, 1))));
  [1, 500, 1000].forEach((n, i) => p.labels.push(label(`ty${i}`, L.xl - 0.5, sy(n), fmtInt(n), 'muted', { anchor: 'right' })));
  p.labels.push(label('tx-t', (L.xl + L.xr) / 2, L.titleY, 'pierwsza liczba / 2^32', 'muted'), label('ty-t', L.xl - 0.2, L.topY, 'numer bota', 'muted'), label('arena-t', sx(0.2) + 0.2, L.topY, 'Arena: ułamek < 0,2', 'normal', { anchor: 'left', color: 'accent' }));
  sets.forEach((s, i) => {
    s.stats.first.forEach((v, n) => p.lamps.push({ key: `s${i}-${n}`, pos: [sx(v / TWO32), sy(n + 1), 0], size: 0.13, color: s.color, opacity: 0.85 }));
  });
  const legendX = [L.xl - 0.2, L.xl + 7.0];
  sets.forEach((s, i) => p.labels.push(label(`lg${i}`, legendX[i] ?? legendX[0], L.topY + 0.8, s.name, 'muted', { anchor: 'left', color: s.color })));
  return compose(L.cam, caption, p, overlays);
}

/** Tabela 2 × 2: najwyższa lampka bota n (wiersze) i bota n + 1 (kolumny). `grow` — ułamek napełnienia (animacja). */
export function topLampTable(st: BotStats, grow = 1, title = 'Najwyższa lampka liczby: bot n i bot n + 1'): OverlaySpec {
  const g = (v: number): string => fmtInt(Math.floor(v * grow + 1e-9));
  return {
    kind: 'table', id: 'pary', title, placement: 'bottom', columns: ['', 'bot n + 1: zgaszona', 'bot n + 1: zapalona'],
    rows: [
      { header: 'bot n: zgaszona', cells: [{ text: g(st.table[0][0]), strong: true, tag: 'taka-sama' }, { text: g(st.table[0][1]) }] },
      { header: 'bot n: zapalona', cells: [{ text: g(st.table[1][0]) }, { text: g(st.table[1][1]), strong: true, tag: 'taka-sama' }] },
    ],
  };
}

/** Wzory różnic po k krokach dla wybranych układów zmienionych lampek (krok 6): jeden rząd 32 lampek na układ. */
export interface PatternRow { diff: number; pairs: number; lampsChanged: number }
export function patternScene(rows: PatternRow[], caption: string, overlays?: OverlaySpec[], shown = rows.length): SceneSpec {
  const p = newParts(), w = 32, xl = -9.0, xr = 1.6;
  rows.forEach((r, i) => {
    if (i >= shown) return;
    const y = 6.4 - i * 3.0, bits = toBits(r.diff, w);
    bits.forEach((b, c) => p.lamps.push({ key: `p${i}-${c}`, pos: [lampX(c, w, xl, xr), y, 0], size: lampSize(w, xl, xr, 0.5), color: b ? 'orange' : 'muted', opacity: b ? 1 : 0.4, info: `lampka ${w - 1 - c}: ${b ? 'różna' : 'taka sama'}` }));
    const top = bits[0] === 1;
    p.boxes.push({ key: `ram${i}`, pos: [lampX(0, w, xl, xr), y, -0.3], size: 0.72, color: 'accent', opacity: 0.55 });
    p.labels.push(
      label(`pv${i}`, 2.6, y + 0.35, `${fmtInt(r.pairs)} ${r.pairs === 1 ? 'para' : r.pairs < 5 ? 'pary' : 'par'}`, 'value', { anchor: 'left' }),
      label(`pn${i}`, 2.6, y - 0.3, r.lampsChanged === 1 ? 'różnią się lampką 0' : `różnią się lampkami 0–${fmtInt(r.lampsChanged - 1)}`, 'muted', { anchor: 'left' }),
      label(`pt${i}`, lampX(0, w, xl, xr) - 0.4, y - 0.85, top ? 'najwyższa lampka: różna' : 'najwyższa lampka: taka sama', 'muted', { anchor: 'left', color: top ? 'orange' : 'blue' }),
    );
  });
  p.labels.push(label('p31', lampX(0, w, xl, xr), 8.2, '31'), label('p0', lampX(w - 1, w, xl, xr), 8.2, '0'));
  return compose(CAM, caption, p, overlays);
}

/** Dwa wskaźniki pułapki 2: ile botów w Arenie i ile par sąsiadów obu w Arenie (słupek, oczekiwana, ±3 typowe rozrzuty). */
export function gaugeScene(st: BotStats, caption: string, overlays?: OverlaySpec[]): SceneSpec {
  const p = newParts();
  const gauges = [
    { id: 'a', y: 4.4, title: `boty w Arenie (z ${fmtInt(BOTS)})`, max: 300, value: st.arena, exp: EXP_ARENA, sd: SD_ARENA, off: Math.abs(st.arena - EXP_ARENA) > 3 * SD_ARENA },
    { id: 'b', y: 0.4, title: `pary sąsiadów, obaj w Arenie (z ${fmtInt(PAIRS)})`, max: 200, value: st.both, exp: EXP_BOTH, sd: SD_BOTH, off: bothOff(st.both) },
  ];
  const x0 = -8.0, x1 = 8.0, sx = (g: { max: number }, v: number): number => x0 + (v / g.max) * (x1 - x0);
  gauges.forEach((g) => {
    p.labels.push(label(`gt${g.id}`, x0, g.y + 1.65, g.title, 'normal', { anchor: 'left' }));
    p.boxes.push({ key: `gp${g.id}`, pos: [(sx(g, g.exp - 3 * g.sd) + sx(g, g.exp + 3 * g.sd)) / 2, g.y, -0.2], size: [sx(g, g.exp + 3 * g.sd) - sx(g, g.exp - 3 * g.sd), 1.3, 0.05], color: 'accent', opacity: 0.18 });
    const L = Math.max(0.001, sx(g, g.value) - x0);
    p.boxes.push({ key: `gs${g.id}`, pos: [x0 + L / 2, g.y, 0], size: [L, 0.7, 0.1], color: g.off ? 'orange' : 'blue', info: `${g.title}: ${g.value}` });
    p.lines.push(seg(`ge${g.id}`, [[sx(g, g.exp), g.y - 0.85], [sx(g, g.exp), g.y + 0.85]], 'accent', 3), seg(`gx${g.id}`, [[x0, g.y - 0.85], [x1, g.y - 0.85]], 'ink', 1));
    p.labels.push(
      label(`gv${g.id}`, x0 + L + 0.3, g.y, fmtInt(g.value), 'value', { anchor: 'left', color: g.off ? 'orange' : 'blue' }),
      label(`gm${g.id}`, sx(g, g.exp), g.y - 1.45, `spodziewane ${fmtInt(Math.round(g.exp))}`, 'muted', { color: 'accent' }),
      label(`g0${g.id}`, x0, g.y - 1.45, '0'),
    );
  });
  return compose(CAM_SMALL, caption, p, overlays);
}
