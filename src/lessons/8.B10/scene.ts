/**
 * Lekcja 8.B10 — kluczowy obraz karty (pasy TOP i MIDDLE; pas BOTTOM — świat bez efektu — rysuje szablon):
 *   TOP    — dwa poziome słupki odsetka awarii (niebieski przed, pomarańczowy po), wąsy Wilsona (`ink`),
 *            zakładka wąsów (`highlight`), przerywana kreska wspólnego odsetka;
 *   MIDDLE — oś różnicy przed − po (pp): kropka `accent`, kreska zera, miarka co jedną szerokość dzwonu, wąsy przedziału;
 *   w kroku „Założenia” z przełącznikiem „cały sprzęt” obie części zastępuje wykres trzech klas sprzętu.
 * Te same funkcje rysują sceny piaskownicy, pułapek i zadań (inny pas, inna kamera).
 */
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import { BANDS, flatCamera, valueAxis, type Band, type CardCtx } from '../../engine/testCard';
import { linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { CRASH_CHANCE, HARDWARE } from '../../world';
import { SHARES_AFTER, SHARES_BEFORE, mixRate, numsData, numsOf, type Data, type Nums } from './model';

/** Odsetek (ułamek) jako procenty z jednym miejscem: „14,0%”. */
export const pct1 = (x: number): string => `${fmtFixed(x * 100, 1)}%`;
/** Końce przedziałów Wilsona: dwa miejsca, „12,80”. */
export const pct2 = (x: number): string => fmtFixed(x * 100, 2);
/** Punkty procentowe (ułamek → pp) z jednym miejscem: „2,0”. */
export const pp1 = (x: number): string => fmtFixed(x * 100, 1);
/** Końce przedziału różnicy w pp ze znakiem: „+0,30”. */
export const pp2 = (x: number): string => fmtSigned(x * 100, 2);

export interface Counts {
  kB: number;
  nB: number;
  kA: number;
  nA: number;
}

export const countsOf = (d: Data): Counts => ({ kB: d.kBefore, nB: d.nBefore, kA: d.kAfter, nA: d.nAfter });

export interface BarsOpts {
  /** 0…1 — wzrost słupków (animacja kroku 1); 0 = słupki niewidoczne. */
  grow: number;
  whiskers: number;
  overlap: number;
  pooled: number;
  id?: string;
}

/** Górna granica osi odsetka: 20%, a gdy wąsy sięgają dalej — 30% albo pełne dziesiątki. */
export function pctMax(n: Nums): number {
  const top = Math.max(n.wBefore[1], n.wAfter[1]) * 100;
  return top <= 20 ? 20 : top <= 30 ? 30 : Math.min(100, Math.ceil(top / 10) * 10);
}

/** Dwa poziome słupki odsetka z wąsami Wilsona nad wspólną osią 0…max%. */
export function pctBars(band: Band, c: Counts, n: Nums, o: BarsOpts): ActorSpec[] {
  const id = o.id ?? 'odsetki';
  const max = pctMax(n);
  const axisY = band.y0 + 0.9;
  const x = linearScale([0, max], [band.x0, band.x1]);
  const rows = [
    { key: 'przed', y: axisY + 2.1, p: n.pBefore, w: n.wBefore, k: c.kB, nn: c.nB, color: 'blue' as const, name: 'przed' },
    { key: 'po', y: axisY + 0.75, p: n.pAfter, w: n.wAfter, k: c.kA, nn: c.nA, color: 'orange' as const, name: 'po' },
  ];
  const th = 0.55;
  const show = o.grow > 0 ? 1 : 0;
  const blocks: BlockItem[] = rows.map((r) => {
    const len = Math.max(0.001, x(r.p * 100 * o.grow) - band.x0);
    return { key: r.key, pos: [band.x0 + len / 2, r.y, 0], size: [len, th, 0.05], color: r.color, opacity: show, tags: [r.key], info: `${r.name}: ${fmtInt(r.k)} z ${fmtInt(r.nn)} sesji z awarią` };
  });
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  rows.forEach((r) => {
    const [lo, hi] = [x(r.w[0] * 100), x(r.w[1] * 100)];
    series.push(
      { key: `w-${r.key}`, points: [[lo, r.y, 0.1], [hi, r.y, 0.1]], color: 'ink', width: 3, opacity: o.whiskers, tags: ['wasy'] },
      { key: `wl-${r.key}`, points: [[lo, r.y - 0.22, 0.1], [lo, r.y + 0.22, 0.1]], color: 'ink', width: 3, opacity: o.whiskers, tags: ['wasy'] },
      { key: `wh-${r.key}`, points: [[hi, r.y - 0.22, 0.1], [hi, r.y + 0.22, 0.1]], color: 'ink', width: 3, opacity: o.whiskers, tags: ['wasy'] },
    );
    const text = o.whiskers > 0.5 ? `${pct1(r.p)} (${pct2(r.w[0])} … ${pct2(r.w[1])}%)` : `${fmtInt(r.k)} / ${fmtInt(r.nn)} = ${pct1(r.p)}`;
    labels.push(
      { key: `n-${r.key}`, pos: [band.x0, r.y + 0.65, 0], text: r.name, style: 'title', color: r.color, anchor: 'left', keepLit: true, opacity: show },
      { key: `v-${r.key}`, pos: [band.x1, r.y + 0.65, 0], text, style: 'value', anchor: 'right', opacity: o.grow, tags: [r.key] },
    );
  });
  const pooledX = x(n.pooled * 100);
  series.push({ key: 'pooled', points: [[pooledX, axisY, 0.12], [pooledX, rows[0].y + 0.4, 0.12]], color: 'ink', width: 2, dashed: true, opacity: o.pooled, tags: ['wspolny'] });
  labels.push({ key: 'pooled', pos: [pooledX, rows[0].y + 1.4, 0], text: `wspólny ${pct1(n.pooled)}`, style: 'value', anchor: 'center', opacity: o.pooled, tags: ['wspolny'] });
  const ovLo = Math.max(n.wBefore[0], n.wAfter[0]) * 100;
  const ovHi = Math.min(n.wBefore[1], n.wAfter[1]) * 100;
  const has = ovHi > ovLo;
  const ovW = has ? Math.max(0.001, x(ovHi) - x(ovLo)) : 0.001;
  const yMid = (rows[0].y + rows[1].y) / 2;
  return [
    { kind: 'plane', id: `${id}-zakladka`, center: [has ? (x(ovLo) + x(ovHi)) / 2 : band.x0, yMid, -0.05], size: [ovW, rows[0].y - rows[1].y + 0.7], normal: 'z', color: 'highlight', opacity: has ? 0.45 * o.overlap : 0, tags: ['zakladka'] },
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items: blocks },
    { kind: 'lines', id: `${id}-kreski`, series },
    valueAxis(`${id}-os`, [0, max], band.x0, band.x1, axisY, 'odsetek sesji z awarią (%)', (v) => fmtInt(v), 5),
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

export interface DiffOpts {
  show: number;
  /** 0…1 — miarka „ile szerokości dzwonu” (animacja kroku 4). */
  ruler: number;
  ci: number;
  id?: string;
}

const RULER_KEYS = 7;

/** Oś różnicy przed − po w punktach procentowych: dziedzina co najmniej −2 … +6, poszerzana do przedziału. */
export function diffDomain(n: Nums): [number, number] {
  const lo = Math.min(-2, Math.floor(Math.min(n.lo, n.diff) * 100) - 1);
  const hi = Math.max(6, Math.ceil(Math.max(n.hi, n.diff) * 100) + 1);
  return [lo, hi];
}

/** Kropka różnicy z kreską zera, miarką co jedną szerokość dzwonu i wąsami przedziału 95%. */
export function diffPanel(band: Band, n: Nums, o: DiffOpts): ActorSpec[] {
  const id = o.id ?? 'roznica';
  const dom = diffDomain(n);
  const axisY = band.y0 + 0.9;
  const x = linearScale(dom, [band.x0, band.x1]);
  const y = axisY + 0.6;
  const d = n.diff * 100;
  const se = n.se0 * 100;
  const whole = Math.min(RULER_KEYS - 1, Math.floor(Math.abs(n.z)));
  const sign = d >= 0 ? 1 : -1;
  const series: LineSeries[] = [
    { key: 'zero', points: [[x(0), axisY, 0.05], [x(0), axisY + 1.4, 0.05]], color: 'ink', width: 2, opacity: o.show },
    { key: 'ci', points: [[x(n.lo * 100), y, 0.1], [x(n.hi * 100), y, 0.1]], color: 'accent', width: 4, opacity: o.ci, tags: ['przedzial'] },
    { key: 'ci-l', points: [[x(n.lo * 100), y - 0.2, 0.1], [x(n.lo * 100), y + 0.2, 0.1]], color: 'accent', width: 3, opacity: o.ci, tags: ['przedzial'] },
    { key: 'ci-h', points: [[x(n.hi * 100), y - 0.2, 0.1], [x(n.hi * 100), y + 0.2, 0.1]], color: 'accent', width: 3, opacity: o.ci, tags: ['przedzial'] },
  ];
  for (let i = 0; i < RULER_KEYS; i++) {
    const xi = x(sign * i * se);
    const on = i <= whole && o.ruler * (whole + 1) > i ? 1 : 0;
    series.push({ key: `r${i}`, points: [[xi, y - 0.32, 0.08], [xi, y + 0.32, 0.08]], color: 'ink', width: 2, opacity: on * o.show, tags: ['miarka'] });
  }
  series.push({ key: 'ruler', points: [[x(0), y - 0.32, 0.08], [x(sign * whole * se), y - 0.32, 0.08]], color: 'ink', width: 2, opacity: o.ruler >= 1 ? o.show : 0, tags: ['miarka'] });
  const text = o.ci > 0.5 ? `${pp2(n.lo)} … ${pp2(n.hi)} pp` : o.ruler >= 1 ? `${fmtFixed(Math.abs(n.z), 2)} szerokości dzwonu` : `różnica ${pp1(n.diff)} pp`;
  const labels: LabelItem[] = [
    { key: 'title', pos: [band.x0, band.y1 - 0.4, 0], text: 'różnica przed − po (pp)', style: 'title', anchor: 'left', keepLit: true, opacity: o.show },
    { key: 'value', pos: [band.x1, band.y1 - 1.1, 0], text, style: 'value', color: 'accent', anchor: 'right', opacity: o.show, tags: ['roznica'] },
  ];
  return [
    { kind: 'lines', id: `${id}-kreski`, series },
    { kind: 'blocks', id: `${id}-kropka`, shape: 'sphere', items: [{ key: 'dot', pos: [x(d), y, 0.15], size: 0.3, color: 'accent', opacity: o.show, tags: ['roznica'], info: `różnica ${pp1(n.diff)} pp` }] },
    { ...valueAxis(`${id}-os`, dom, band.x0, band.x1, axisY, '', (v) => fmtSigned(v, 0), 6), opacity: o.show },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/**
 * Skład sprzętu: pary słupków (przed / po) dla każdej klasy i ogółem. Wysokość = szansa awarii; udziały klas podpisem.
 * `classes = false` — sama para „ogółem” (tak wygląda raport bez podziału).
 */
export function hardwareChart(band: Band, sharesB: readonly number[], sharesA: readonly number[], classes: boolean, id = 'sklad'): ActorSpec[] {
  const base = band.y0 + 1.6;
  const top = band.y1 - 1.6;
  const scale = (top - base) / 0.3;
  const groups = [
    ...HARDWARE.map((h, i) => ({ key: h.id, name: h.name, b: CRASH_CHANCE[i], a: CRASH_CHANCE[i], share: `${fmtInt(sharesB[i] * 100)}% → ${fmtInt(sharesA[i] * 100)}%`, on: classes ? 1 : 0 })),
    { key: 'ogolem', name: 'ogółem', b: mixRate(sharesB), a: mixRate(sharesA), share: '', on: 1 },
  ];
  const gw = (band.x1 - band.x0) / groups.length;
  const bw = 1.0;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  groups.forEach((g, i) => {
    const gx = band.x0 + gw * (i + 0.5);
    ([['b', g.b, -0.62, 'blue'], ['a', g.a, 0.62, 'orange']] as const).forEach(([k, v, dx, color]) => {
      const h = Math.max(0.001, v * scale);
      items.push({ key: `${g.key}-${k}`, pos: [gx + dx, base + h / 2, 0], size: [bw, h, 0.05], color, opacity: g.on, tags: [g.key], info: `${g.name}, ${k === 'b' ? 'przed' : 'po'}: ${pct1(v)}` });
      if (g.key !== 'ogolem') labels.push({ key: `${g.key}-${k}`, pos: [gx + dx, base + h + 0.4, 0], text: `${fmtInt(v * 100)}%`, style: 'normal', anchor: 'center', opacity: g.on, tags: [g.key] });
    });
    labels.push({ key: `${g.key}-n`, pos: [gx, base - 0.45, 0], text: g.name, style: 'title', anchor: 'center', keepLit: true, opacity: g.on });
    if (g.share) labels.push({ key: `${g.key}-s`, pos: [gx, base - 1.1, 0], text: g.share, style: 'normal', anchor: 'center', opacity: g.on });
  });
  const all = groups[groups.length - 1];
  labels.push({ key: 'sum', pos: [band.x0, band.y1 - 0.45, 0], text: `ogółem ${pct2(all.b)}% → ${pct2(all.a)}%`, style: 'value', anchor: 'left', tags: ['ogolem'] });
  labels.push({ key: 'legend', pos: [band.x0, band.y1 - 1.15, 0], text: classes ? 'udział klasy: przed → po' : 'bez podziału na klasy', style: 'muted', anchor: 'left' });
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}-baza`, series: [{ key: 'base', points: [[band.x0, base, 0], [band.x1, base, 0]], color: 'grid', width: 2 }] },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Lewa kolumna kroków: TOP od góry pasu TOP do dołu pasu MIDDLE (wykres sprzętu w kroku „Założenia”). */
export const LEFT_COLUMN: Band = { x0: BANDS.top.x0, x1: BANDS.top.x1, y0: BANDS.middle.y0, y1: BANDS.top.y1 };

export interface KeyState {
  grow: number;
  whiskers: number;
  pooled: number;
  ruler: number;
  ci: number;
  hardware: boolean;
}

/** Stan obrazu kroków z miejsca w karcie. */
export function keyStateOf(c: CardCtx<Data>): KeyState {
  return {
    grow: c.index >= 1 ? 1 : 0,
    whiskers: c.reached('przedzialy') ? 1 : 0,
    pooled: c.reached('swiat') ? 1 : 0,
    ruler: c.reached('miara') ? 1 : 0,
    ci: c.reached('efekt') ? 1 : 0,
    hardware: c.stepId === 'zalozenia' && c.env.params.caly === true,
  };
}

/** Kadr płaski (piaskownica, pułapki, zadania): odsetki u góry, różnica na dole. */
export const FLAT_CAM = flatCamera(23.4, 13);
const FLAT_TOP: Band = { x0: -10.6, x1: 10.6, y0: 0.4, y1: 5.6 };
const FLAT_MID: Band = { x0: -10.6, x1: 10.6, y0: -5.4, y1: -1.6 };
export const FLAT_ALL: Band = { x0: -10.6, x1: 10.6, y0: -5.0, y1: 5.6 };

export interface PairOpts {
  whiskers: number;
  pooled: number;
  ruler: number;
  ci: number;
}

export function flatPair(c: Counts, o: PairOpts, id = 'para'): ActorSpec[] {
  const n = numsOf(c.kB, c.nB, c.kA, c.nA);
  return [
    ...pctBars(FLAT_TOP, c, n, { grow: 1, whiskers: o.whiskers, overlap: o.whiskers, pooled: o.pooled, id: `${id}-o` }),
    ...diffPanel(FLAT_MID, n, { show: 1, ruler: o.ruler, ci: o.ci, id: `${id}-r` }),
  ];
}

export function keyImage(d: Data, k: KeyState): ActorSpec[] {
  if (k.hardware) return hardwareChart(LEFT_COLUMN, SHARES_BEFORE, SHARES_AFTER, true);
  const n = numsData(d);
  return [
    ...pctBars(BANDS.top, countsOf(d), n, { grow: k.grow, whiskers: k.whiskers, overlap: k.whiskers, pooled: k.pooled }),
    ...diffPanel(BANDS.middle, n, { show: k.grow > 0 ? 1 : 0, ruler: k.ruler, ci: k.ci }),
  ];
}
