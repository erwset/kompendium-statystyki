/**
 * 14.15 — obrazy: 12 graczy jako klocki na osiach „sesja × Arena” z cięciami (kroki 1–4), drzewo i tabela kandydatów
 * jako nakładki, wykres AUC w funkcji głębokości (kroki 5–6, pułapka 1, zadanie 3), słupki ważności cech (krok 7, pułapka 2),
 * piaskownica (oba wykresy jeden pod drugim). Układ liczony na obszar kroków 684 × 631; sceny pułapek i zadań są niższe,
 * dlatego ich wykresy mają własne, niższe prostokąty.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, TreeNode } from '../../engine/types';
import {
  ARENA12, BINARY12, N12, NAMES12, ODSZEDL12, ROWS_BRANCH, ROWS_LEAF, SESJA12, SLABY12, Q, splitStats, tree12,
  ALL12, BRANCH_CANDIDATES, LEAF_CANDIDATES, ROOT_CANDIDATES, type Curve, type Question,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14.8, viewWidth: 22 };
export const AUC_DIGITS = 2, GINI_DIGITS = 3;
export const fmtAuc = (v: number): string => fmtFixed(v, AUC_DIGITS);
export const fmtG = (v: number): string => fmtFixed(v, GINI_DIGITS);
const fin = (v: number): number => (Number.isFinite(v) ? v : 0.5);

// ═══════════════════════════ 12 graczy ═══════════════════════════

const PL = { x0: -7, x1: 9.8, y0: -3.1, y1: 0.9 };
const SESJA_MAX = 55, ARENA_MAX = 28;
const xS = (sesja: number): number => PL.x0 + (sesja / SESJA_MAX) * (PL.x1 - PL.x0);
const yA = (arena: number): number => PL.y0 + (arena / ARENA_MAX) * (PL.y1 - PL.y0);

export function playerInfo(i: number): string {
  return `gracz ${i + 1}: sesja ${fmtInt(SESJA12[i])} min, Arena ${fmtInt(ARENA12[i])} min, ${SLABY12[i] ? 'słaby sprzęt' : 'sprzęt nie jest słaby'}, ${ODSZEDL12[i] ? 'odszedł' : 'został'}`;
}

/** Drzewo z biblioteki jako nakładka: na poziomie maxLevel węzły są liśćmi (kolor = przewidywanie); korzeń bez cięć ma etykietę „wszyscy gracze”. */
function node12(id: number, maxLevel: number, edge?: string): TreeNode {
  const t = tree12(), nd = t.nodes[id];
  const value = `${fmtCount(nd.samples, 'gracz', 'graczy', 'graczy')}, ${fmtPct(nd.probabilities[1])}`;
  const base: TreeNode = edge ? { label: '', value, edge } : { label: '', value };
  if (nd.feature === undefined || nd.depth >= maxLevel) {
    if (maxLevel === 0) return { ...base, label: 'wszyscy gracze' };
    return { ...base, label: nd.prediction === 1 ? 'odchodzi' : 'zostaje', color: nd.prediction === 1 ? 'orange' : 'blue' };
  }
  const f = nd.feature, yesHigh = BINARY12[f];
  const label = `${yesHigh ? NAMES12[f] : `${NAMES12[f]} < ${fmtNum(nd.threshold as number, 1)}`}?`;
  const yes = (yesHigh ? nd.right : nd.left) as number, no = (yesHigh ? nd.left : nd.right) as number;
  return { ...base, label, children: [node12(yes, maxLevel, 'tak'), node12(no, maxLevel, 'nie')] };
}
export function treeOverlay12(maxLevel: number): OverlaySpec {
  return { kind: 'tree', id: 'drzewo', title: 'Drzewo: przy węźle liczba graczy i odsetek odchodzących', placement: 'corner-left', root: node12(0, maxLevel) };
}

/** Tabela kandydatów podziału w węźle: dla każdego pytania odeszli w grupie „tak” i „nie”, nieczystość po i spadek (najlepszy wiersz pogrubiony). */
export function candidatesTable(rows: readonly number[], qs: readonly Question[], title: string): OverlaySpec {
  const stats = qs.map((q) => splitStats(rows, q));
  const best = Math.max(...stats.map((s) => s.drop));
  return {
    kind: 'table', id: 'kandydaci', placement: 'bottom', title: `${title}: nieczystość przed podziałem ${fmtG(stats[0].before)}`,
    columns: ['tak: odeszło / razem', 'nie: odeszło / razem', 'nieczystość po', 'spadek'],
    rows: qs.map((q, k) => {
      const s = stats[k], top = s.drop === best;
      return { header: q.text, cells: [{ text: `${s.yesLeft} / ${s.yesN}` }, { text: `${s.noLeft} / ${s.noN}` }, { text: fmtG(s.after) }, { text: fmtG(s.drop), strong: top }] };
    }),
  };
}

export interface HandOpts { phase: number; grow?: number; overlays?: OverlaySpec[]; caption?: string }
const HAND_CAPTION = [
  'Każdy klocek to gracz (numer nad klockiem). Pomarańczowy odszedł, niebieski został; obwódka oznacza słaby sprzęt.',
  'Korzeń drzewa: wszyscy gracze w jednej grupie.',
  'Tabela pod klockami: spadek nieczystości dla czterech pytań.',
  'Linia to pierwsze cięcie. Wyblakłe klocki są już w czystych grupach.',
  `Drugie cięcie rozdziela ostatnią mieszaną grupę. Gracz ${fmtInt(ROWS_LEAF[2] + 1)} jest jedynym, na którym stoi ta reguła.`,
];

/** Osie „sesja × Arena”, 12 klocków, linie cięć (phase ≥ 3: sesja < 16,5; phase ≥ 4: Arena < 9) i nakładki drzewa oraz tabeli. */
export function handScene(o: HandOpts): SceneSpec {
  const g = Math.min(1, Math.max(0, o.grow ?? 1)), ph = o.phase;
  const dim = ph === 3 ? 1 - 0.6 * g : 1;
  const focus = new Set(ph === 3 ? ROWS_LEAF : ALL12);
  const opacityOf = (i: number): number => (focus.has(i) ? 1 : dim);
  const blocks: BlockItem[] = [], rims: BlockItem[] = [], labels: LabelItem[] = [];
  for (let i = 0; i < N12; i++) {
    const x = xS(SESJA12[i]), y = yA(ARENA12[i]), op = opacityOf(i);
    if (SLABY12[i]) rims.push({ key: `o${i}`, pos: [x, y, -0.05], size: [0.78, 0.78, 0.1], color: 'ink', opacity: op, info: playerInfo(i) });
    blocks.push({ key: `g${i}`, pos: [x, y, 0], size: [0.54, 0.54, 0.25], color: ODSZEDL12[i] ? 'orange' : 'blue', opacity: op, tags: [ODSZEDL12[i] ? 'odszedl' : 'zostal'], info: playerInfo(i) });
    labels.push({ key: `n${i}`, pos: [x, y + 0.45, 0.3], text: String(i + 1), style: 'muted', anchor: 'bottom', opacity: op });
  }
  labels.push({ key: 'os-x', pos: [PL.x1 - 0.1, PL.y0 + 0.45, 0.3], text: 'sesja (min)', style: 'muted', anchor: 'right' });
  const cuts: LineSeries[] = [];
  const cutS = ph >= 3 ? (ph === 3 ? g : 1) : 0, cutA = ph >= 4 ? (ph === 4 ? g : 1) : 0;
  if (cutS > 0) {
    cuts.push({ key: 'sesja', color: 'accent', width: 3, points: [[xS(Q.sesja.threshold), PL.y0, 0.1], [xS(Q.sesja.threshold), PL.y0 + (PL.y1 - PL.y0) * cutS, 0.1]] });
    labels.push({ key: 'ciecie-sesja', pos: [xS(Q.sesja.threshold) + 0.15, PL.y1 - 0.3, 0.3], text: Q.sesja.text, style: 'muted', anchor: 'left', opacity: cutS });
  }
  if (cutA > 0) {
    const xa = xS(Q.sesja.threshold);
    cuts.push({ key: 'arena', color: 'accent', width: 3, points: [[xa, yA(Q.arena9.threshold), 0.1], [xa + (PL.x1 - xa) * cutA, yA(Q.arena9.threshold), 0.1]] });
    labels.push({ key: 'ciecie-arena', pos: [6.72, yA(Q.arena9.threshold) + 0.3, 0.3], text: Q.arena9.text, style: 'muted', anchor: 'bottom', opacity: cutA });
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-sesja', from: [PL.x0, PL.y0, 0], to: [PL.x1, PL.y0, 0], ticks: [0, 10, 20, 30, 40, 50].map((v) => ({ t: v / SESJA_MAX, label: fmtInt(v) })) },
    { kind: 'axis', id: 'os-arena', from: [PL.x0, PL.y0, 0], to: [PL.x0, PL.y1, 0], tickDir: [-1, 0, 0], title: 'Arena (min)', ticks: [0, 5, 10, 15, 20, 25].map((v) => ({ t: v / ARENA_MAX, label: fmtInt(v) })) },
    { kind: 'blocks', id: 'obwodki', shape: 'box', items: rims },
    { kind: 'blocks', id: 'gracze', shape: 'box', items: blocks },
    { kind: 'lines', id: 'ciecia', series: cuts },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  const overlays = o.overlays ?? handOverlays(ph);
  return { camera: CAM, actors, ...(overlays.length ? { overlays } : {}), caption: o.caption ?? HAND_CAPTION[Math.min(ph, HAND_CAPTION.length - 1)] };
}
export function handOverlays(ph: number): OverlaySpec[] {
  if (ph <= 0) return [];
  if (ph === 1) return [treeOverlay12(0)];
  if (ph === 2) return [treeOverlay12(0), candidatesTable(ALL12, ROOT_CANDIDATES, `Korzeń: ${fmtInt(N12)} graczy`)];
  if (ph === 3) return [treeOverlay12(2), candidatesTable(ROWS_BRANCH, BRANCH_CANDIDATES, `Prawa gałąź: ${fmtInt(ROWS_BRANCH.length)} graczy`)];
  return [treeOverlay12(3), candidatesTable(ROWS_LEAF, LEAF_CANDIDATES, 'Liść z trzema graczami')];
}

// ═══════════════════════════ wykres AUC ═══════════════════════════

const CX0 = -7, CX1 = 7.6, AUC_LO = 0.4, AUC_HI = 1;
export interface ChartRect { y0: number; y1: number }
export interface ChartOpts extends ChartRect { curve: Curve; dMax: number; marker: number | null; forest: number | null; showBest?: boolean; best?: number }
export const CHART_STEPS: ChartRect = { y0: -6, y1: 5.4 };
export const CHART_SMALL: ChartRect = { y0: -5, y1: 4.6 };
export const CHART_SANDBOX: ChartRect = { y0: 1.4, y1: 8.6 };

/** AUC uczące (niebieski) i testowe (pomarańczowy) dla głębokości 1…dMax, znacznik wybranej głębokości, pozioma linia lasu. */
export function aucActors(o: ChartOpts): ActorSpec[] {
  const { y0, y1, dMax } = o;
  const xOf = (d: number): number => CX0 + ((d - 1) / (dMax - 1)) * (CX1 - CX0);
  const yOf = (v: number): number => y0 + ((Math.min(AUC_HI, Math.max(AUC_LO, fin(v))) - AUC_LO) / (AUC_HI - AUC_LO)) * (y1 - y0);
  const tr = o.curve.train.slice(0, dMax), te = o.curve.test.slice(0, dMax);
  const series: LineSeries[] = [
    { key: 'uczace', color: 'blue', width: 3, points: tr.map((v, k) => [xOf(k + 1), yOf(v), 0.1]) },
    { key: 'testowe', color: 'orange', width: 3, points: te.map((v, k) => [xOf(k + 1), yOf(v), 0.1]) },
  ];
  const dots: BlockItem[] = [];
  tr.forEach((v, k) => dots.push({ key: `u${k}`, pos: [xOf(k + 1), yOf(v), 0.15], size: 0.28, color: 'blue', tags: ['uczace'], info: `głębokość ${k + 1}: AUC uczące ${fmtAuc(v)}` }));
  te.forEach((v, k) => dots.push({ key: `t${k}`, pos: [xOf(k + 1), yOf(v), 0.15], size: 0.28, color: 'orange', tags: ['testowe'], info: `głębokość ${k + 1}: AUC testowe ${fmtAuc(v)}` }));
  const ya = yOf(tr[dMax - 1]), yb = yOf(te[dMax - 1]), apart = Math.abs(ya - yb) < 0.8, mid = (ya + yb) / 2;
  const labels: LabelItem[] = [
    { key: 'leg-u', pos: [CX1 + 0.3, apart ? mid + (ya >= yb ? 0.4 : -0.4) : ya, 0.3], text: 'uczące', style: 'value', color: 'blue', anchor: 'left' },
    { key: 'leg-t', pos: [CX1 + 0.3, apart ? mid + (ya >= yb ? -0.4 : 0.4) : yb, 0.3], text: 'testowe', style: 'value', color: 'orange', anchor: 'left' },
  ];
  if (o.marker !== null) {
    const m = Math.min(dMax, Math.max(1, o.marker)), x = xOf(m), a = tr[m - 1], b = te[m - 1], upperIsTrain = fin(a) >= fin(b);
    series.push({ key: 'znacznik', color: 'ink', width: 1.5, dashed: true, opacity: 0.55, points: [[x, y0, 0.05], [x, y1, 0.05]] });
    labels.push({ key: 'm-u', pos: [x, yOf(a) + (upperIsTrain ? 0.3 : -0.3), 0.3], text: fmtAuc(a), style: 'value', color: 'blue', anchor: upperIsTrain ? 'bottom' : 'top' });
    labels.push({ key: 'm-t', pos: [x, yOf(b) + (upperIsTrain ? -0.3 : 0.3), 0.3], text: fmtAuc(b), style: 'value', color: 'orange', anchor: upperIsTrain ? 'top' : 'bottom' });
  }
  if (o.forest !== null) {
    series.push({ key: 'las', color: 'accent', width: 3, points: [[CX0 - 0.4, yOf(o.forest), 0.12], [CX1, yOf(o.forest), 0.12]] });
    labels.push({ key: 'las', pos: [CX1 - 0.1, yOf(o.forest) + 0.35, 0.3], text: `las: ${fmtAuc(o.forest)}`, style: 'value', color: 'accent', anchor: 'right' });
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'auc-os-x', from: [CX0, y0, 0], to: [CX1, y0, 0], title: 'największa głębokość drzewa', ticks: Array.from({ length: dMax }, (_, k) => ({ t: k / (dMax - 1), label: fmtInt(k + 1) })) },
    { kind: 'axis', id: 'auc-os-y', from: [CX0 - 0.4, y0, 0], to: [CX0 - 0.4, y1, 0], tickDir: [-1, 0, 0], title: 'AUC', ticks: axisTicks([AUC_LO, AUC_HI], 6, (v) => fmtFixed(v, 1)) },
    { kind: 'lines', id: 'auc-linie', series },
    { kind: 'blocks', id: 'auc-punkty', shape: 'sphere', items: dots },
  ];
  if (o.showBest !== false && o.best !== undefined) {
    actors.push({ kind: 'blocks', id: 'auc-szczyt', shape: 'sphere', items: [{ key: 'szczyt', pos: [xOf(o.best), yOf(te[o.best - 1]), 0.1], size: 0.62, color: 'accent', opacity: 0.55, info: `najwyższe AUC testowe: głębokość ${o.best}` }] });
  }
  actors.push({ kind: 'labels', id: 'auc-podpisy', items: labels });
  return actors;
}

// ═══════════════════════════ słupki ważności ═══════════════════════════

const XA0 = -6.2, XB0 = 2.4, BAR_W = 4.4, NAMES_X = -6.5;
export interface BarsOpts extends ChartRect { names: readonly string[]; gini: readonly number[]; perm: readonly number[] }
export const BARS_STEPS: ChartRect = { y0: -6.4, y1: 3.2 };
export const BARS_SMALL: ChartRect = { y0: -5.2, y1: 3.6 };
export const BARS_SANDBOX: ChartRect = { y0: -8.7, y1: -3.0 };
const upTo = (v: number, steps: readonly number[]): number => steps.find((s) => s >= v - 1e-12) ?? steps[steps.length - 1];

/** Dwa panele obok siebie: ważność z nieczystości (udział, niebieski) i ważność permutacyjna (spadek AUC na testowych, pomarańczowy). */
export function barsActors(o: BarsOpts): ActorSpec[] {
  const m = o.names.length, top = o.y1, rowH = (top - o.y0 - 0.7) / m, h = Math.min(0.9, rowH * 0.62);
  const aMax = upTo(Math.max(...o.gini, 0), [0.2, 0.4, 0.6, 0.8, 1]);
  const bMax = upTo(Math.max(...o.perm.map(fin), 0), [0.02, 0.04, 0.08, 0.1, 0.2, 0.4]);
  const items = (vals: readonly number[], x0: number, max: number, color: Color, tag: string): BlockItem[] =>
    vals.map((v, i) => {
      const w = Math.max(0.001, (Math.min(max, Math.max(0, fin(v))) / max) * BAR_W);
      return { key: `${tag}${i}`, pos: [x0 + w / 2, top - (i + 0.5) * rowH, 0.1], size: [w, h, 0.2], color, tags: [tag], info: `${o.names[i]}: ${tag === 'g' ? fmtPct(v, 1) : fmtFixed(v, 3)}` };
    });
  const labels: LabelItem[] = [
    { key: 'tytul-a', pos: [XA0 + BAR_W / 2, top + 0.15, 0.3], text: 'z nieczystości (% sumy)', style: 'title', anchor: 'bottom', keepLit: true },
    { key: 'tytul-b', pos: [XB0 + BAR_W / 2, top + 0.15, 0.3], text: 'permutacyjna (spadek AUC)', style: 'title', anchor: 'bottom', keepLit: true },
  ];
  o.names.forEach((name, i) => {
    const y = top - (i + 0.5) * rowH;
    labels.push({ key: `n${i}`, pos: [NAMES_X, y, 0.3], text: name, style: 'normal', anchor: 'right' });
    labels.push({ key: `a${i}`, pos: [XA0 + Math.max(0.001, (Math.min(aMax, o.gini[i]) / aMax) * BAR_W) + 0.15, y, 0.3], text: fmtPct(o.gini[i]), style: 'normal', anchor: 'left' });
    labels.push({ key: `b${i}`, pos: [XB0 + Math.max(0.001, (Math.min(bMax, Math.max(0, fin(o.perm[i]))) / bMax) * BAR_W) + 0.15, y, 0.3], text: fmtFixed(fin(o.perm[i]), 3), style: 'normal', anchor: 'left' });
  });
  return [
    { kind: 'axis', id: 'imp-os-a', from: [XA0, o.y0, 0], to: [XA0 + BAR_W, o.y0, 0], ticks: [0, 0.5, 1].map((t) => ({ t, label: fmtPct(t * aMax) })) },
    { kind: 'axis', id: 'imp-os-b', from: [XB0, o.y0, 0], to: [XB0 + BAR_W, o.y0, 0], ticks: [0, 0.5, 1].map((t) => ({ t, label: fmtFixed(t * bMax, 2) })) },
    { kind: 'blocks', id: 'imp-a', shape: 'box', items: items(o.gini, XA0, aMax, 'blue', 'g') },
    { kind: 'blocks', id: 'imp-b', shape: 'box', items: items(o.perm, XB0, bMax, 'orange', 'p') },
    { kind: 'labels', id: 'imp-podpisy', items: labels },
  ];
}

// ═══════════════════════════ sceny złożone ═══════════════════════════

export function chartScene(o: ChartOpts, caption: string, overlays?: OverlaySpec[]): SceneSpec {
  return { camera: CAM, actors: aucActors(o), ...(overlays?.length ? { overlays } : {}), caption };
}
export function barsScene(o: BarsOpts, caption: string, overlays?: OverlaySpec[]): SceneSpec {
  return { camera: CAM, actors: barsActors(o), ...(overlays?.length ? { overlays } : {}), caption };
}
export function stackedScene(c: ChartOpts, b: BarsOpts, caption: string): SceneSpec {
  return { camera: CAM, actors: [...aucActors(c), ...barsActors(b)], caption };
}

/** Tekst importance12 do nakładki w kroku 7: gracze × spadek w każdym podziale cechy, suma i udział. */
export function importanceTable(rows: Array<{ name: string; parts: Array<{ n: number; gain: number }>; sum: number; share: number }>, total: number): OverlaySpec {
  const shareSum = rows.reduce((a, r) => a + Math.round(r.share * 100), 0);
  const note = shareSum === 100 ? '' : ` (udziały: ${fmtInt(shareSum)}% przez zaokrąglenia)`;
  return {
    kind: 'table', id: 'waznosc12', placement: 'corner-left', title: `Drzewo z ${fmtInt(N12)} graczy: suma ${fmtFixed(total, 2)}${note}`,
    columns: ['gracze × spadek', 'razem', 'udział'],
    rows: rows.map((r) => ({ header: r.name, cells: [{ text: r.parts.map((p) => `${fmtInt(p.n)} × ${fmtG(p.gain)}`).join(' + ') }, { text: fmtFixed(r.sum, 2) }, { text: fmtPct(r.share), strong: true }] })),
  };
}
