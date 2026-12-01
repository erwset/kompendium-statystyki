/**
 * Lekcja 8.B4 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — dwa rzędy klocków-sesji (niebieski przed, pomarańczowy po), znaczniki średnich i klamra różnicy,
 *   MIDDLE — szum dwoma drogami: słupki wariancji (szerokość = stopnie swobody) zlewają się w wariancję łączną (szary, Student);
 *            dwa trójkąty szumu: Studenta (szary, oba odcinki z wspólnego rozrzutu) i Welcha (odcinki osobno),
 *   BOTTOM — „świat bez efektu”: poziome słupki odsetka fałszywych alarmów (Student szary, Welch pomarańczowa obwódka) z linią 5%.
 * Te same funkcje rysują piaskownicę i pułapki w innych pasach.
 */
import { lerp } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { BANDS, valueAxis, dotRows, type Band, type CardCtx } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, LabelItem, LineSeries, Vec3 } from '../../engine/types';
import { ALPHA, BIT, FIXED, fixedWorlds, meanOf, numsOf, rateBit, EFFECT, type Data, type FixedKey, type Nums, type WorldCfg } from './model';

export const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;
export const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

/** Opis układu grup do podpisów: liczebności i odchylenia (kolejność: grupa „przed”, grupa „po”). */
export function groupsText(cfg: WorldCfg): string {
  return `${sessions(cfg.n1)} (odchylenie ${fmtNum(cfg.sd1, 1)} ms) + ${sessions(cfg.n2)} (odchylenie ${fmtNum(cfg.sd2, 1)} ms)`;
}
/** Ten sam opis zdaniem, bez zagnieżdżonych nawiasów. */
export const groupsSentence = (cfg: WorldCfg): string => `${sessions(cfg.n1)} z odchyleniem ${fmtNum(cfg.sd1, 1)} ms i ${sessions(cfg.n2)} z odchyleniem ${fmtNum(cfg.sd2, 1)} ms`;
export const effectText = (effect: number): string => (effect === 0 ? 'prawdziwy efekt: brak' : `prawdziwy efekt: ${fmtNum(effect, 1)} ms`);

// ───────────────────────────── górny pas: dane ─────────────────────────────

export interface DataBandOptions {
  marks: boolean;
  band?: Band;
  id?: string;
}

/** Rzędy sesji ze znacznikami średnich i klamrą różnicy. */
export function dataBand(before: ArrayLike<number>, after: ArrayLike<number>, o: DataBandOptions): ActorSpec[] {
  const id = o.id ?? 'dane';
  const band = o.band ?? BANDS.top;
  let lo = 5;
  let hi = 35;
  for (const g of [before, after]) for (let i = 0; i < g.length; i++) {
    lo = Math.min(lo, Math.floor(g[i] / 5) * 5);
    hi = Math.max(hi, Math.ceil(g[i] / 5) * 5);
  }
  const rows = dotRows({
    id,
    groups: [
      { values: before, color: 'blue', name: `przed: ${sessions(before.length)}` },
      { values: after, color: 'orange', name: `po: ${sessions(after.length)}` },
    ],
    domain: [lo, hi],
    band,
    axisTitle: 'średni czas klatki sesji (ms)',
  });
  const means = [meanOf(before), meanOf(after)];
  const series: LineSeries[] = [];
  means.forEach((m, g) => {
    const x = rows.x(m);
    series.push({ key: `mean${g}`, points: [[x, rows.rowBase[g] - 0.1, 0.05], [x, rows.rowTop[g] + 0.25, 0.05]], color: 'ink', width: 3, opacity: o.marks ? 1 : 0, tags: [`srednia${g}`] });
  });
  const by = rows.rowBase[0] - 0.35;
  series.push({ key: 'signal', points: [[rows.x(means[0]), by, 0.07], [rows.x(means[1]), by, 0.07]], color: 'accent', width: 4, opacity: o.marks ? 1 : 0, tags: ['sygnal'] });
  const labels: LabelItem[] = [
    { key: 'means', pos: [band.x1, band.y1 + 0.2, 0], text: `średnie ${fmtNum(means[0], 1)} → ${fmtNum(means[1], 1)} ms`, style: 'value', anchor: 'right', opacity: o.marks ? 1 : 0, tags: ['srednia0', 'srednia1'] },
    { key: 'signal', pos: [band.x1, by, 0], text: `różnica ${fmtFixed(means[1] - means[0], 1)} ms`, style: 'value', color: 'accent', anchor: 'right', opacity: o.marks ? 1 : 0, tags: ['sygnal'] },
  ];
  return [...rows.actors, { kind: 'lines', id: `${id}-marks`, series }, { kind: 'labels', id: `${id}-labels`, items: labels }];
}

// ───────────────────────────── środkowy pas: dwa szumy ─────────────────────────────

/** Postęp rysowania wariancji łącznej: pojawienie się słupków, wyrównanie wysokości, zlanie w jeden szary słupek. */
export interface PoolView {
  appear: number;
  eq: number;
  merged: number;
}
export const POOL_HIDDEN: PoolView = { appear: 0, eq: 0, merged: 0 };
export const POOL_DONE: PoolView = { appear: 1, eq: 1, merged: 1 };

export interface MiddleOptions {
  pool: PoolView;
  /** 0 albo 1: trójkąty szumu i wiersze wyników. */
  tri: number;
  band?: Band;
  id?: string;
}

type MiddleNums = Pick<Nums, 'nA' | 'nB' | 'varA' | 'varB' | 'pooledVar' | 'pooledSd' | 'seS' | 'seW' | 'tS' | 'tW'>;

/** Środek pasa: słupki wariancji (szerokość = stopnie swobody, pole = wkład grupy) i dwa trójkąty szumu. */
export function middleBand(n: MiddleNums, o: MiddleOptions): ActorSpec[] {
  const id = o.id ?? 'szum';
  const band = o.band ?? BANDS.middle;
  const X0 = band.x0;
  const Y0 = band.y0;
  const yb = Y0 + 1.5;
  const dfA = n.nA - 1;
  const dfB = n.nB - 1;
  const kw = 3.1 / (dfA + dfB);
  const kh = 1.1 / Math.max(n.varA, n.varB);
  const xA = X0 + 0.2;
  const w1 = dfA * kw;
  const w2 = dfB * kw;
  const e = o.pool.eq;
  const h1 = lerp(n.varA * kh, n.pooledVar * kh, e);
  const h2 = lerp(n.varB * kh, n.pooledVar * kh, e);
  const hp = n.pooledVar * kh;
  const vis = o.pool.appear * (1 - o.pool.merged);
  const items: BlockItem[] = [
    { key: 'v0', pos: [xA + w1 / 2, yb + h1 / 2, 0], size: [w1 * 0.98, Math.max(h1, 0.001), 0.1], color: 'blue', opacity: 0.85 * vis, tags: ['pula'] },
    { key: 'v1', pos: [xA + w1 + w2 / 2, yb + h2 / 2, 0], size: [w2 * 0.98, Math.max(h2, 0.001), 0.1], color: 'orange', opacity: 0.85 * vis, tags: ['pula'] },
    { key: 'vp', pos: [xA + (w1 + w2) / 2, yb + hp / 2, 0], size: [(w1 + w2) * 0.98, Math.max(hp, 0.001), 0.1], color: 'neutral', opacity: 0.9 * o.pool.merged, tags: ['pula'] },
  ];
  const poolLabels: LabelItem[] = [
    { key: 'v0', pos: [xA + w1 / 2, yb - 0.36, 0], text: `${fmtNum(n.varA, 2)} × ${fmtInt(dfA)}`, style: 'muted', color: 'blue', anchor: 'center', opacity: vis, tags: ['pula'] },
    { key: 'v1', pos: [xA + w1 + w2 / 2, yb + h2 + 0.32, 0], text: `${fmtNum(n.varB, 2)} × ${fmtInt(dfB)}`, style: 'muted', color: 'orange', anchor: 'center', opacity: vis, tags: ['pula'] },
    { key: 'vp', pos: [xA + (w1 + w2) / 2, yb + hp + 0.32, 0], text: fmtFixed(n.pooledVar, 2), style: 'value', color: 'neutral', anchor: 'center', opacity: o.pool.merged, tags: ['pula'] },
    { key: 'wl', pos: [xA, Y0 + 0.3, 0], text: `wariancja łączna ${fmtFixed(n.pooledVar, 2)}`, style: 'normal', anchor: 'left', opacity: o.pool.merged * (1 - o.tri), tags: ['pula'] },
  ];
  const poolLines: LineSeries[] = [{ key: 'base', points: [[xA, yb, 0.02], [xA + w1 + w2, yb, 0.02]], color: 'muted', width: 2, opacity: o.pool.appear }];

  // trójkąty szumu: odcinek poziomy = szum średniej „przed”, pionowy = szum średniej „po”, przeciwprostokątna = szum różnicy
  const legs = {
    s: [n.pooledSd / Math.sqrt(n.nA), n.pooledSd / Math.sqrt(n.nB)] as const,
    w: [Math.sqrt(n.varA / n.nA), Math.sqrt(n.varB / n.nB)] as const,
  };
  const kt = Math.min(0.9, 1.1 / Math.max(...legs.s, ...legs.w));
  const triLines: LineSeries[] = [];
  const triLabels: LabelItem[] = [];
  const tri = (kind: 's' | 'w', x0: number, colors: [Color, Color], se: number, tag: string): void => {
    const [a, b] = legs[kind];
    const p0: Vec3 = [x0, yb, 0.03];
    const p1: Vec3 = [x0 + a * kt, yb, 0.03];
    const p2: Vec3 = [p1[0], yb + b * kt, 0.03];
    triLines.push(
      { key: `${kind}a`, points: [p0, p1], color: colors[0], width: 5, opacity: o.tri, tags: [tag] },
      { key: `${kind}b`, points: [p1, p2], color: colors[1], width: 5, opacity: o.tri, tags: [tag] },
      { key: `${kind}h`, points: [p0, p2], color: 'ink', width: 3, opacity: o.tri, tags: [tag] },
    );
    const legsShown = b * kt >= 0.45 ? o.tri : 0; // przy krótkim odcinku pionowym podpisy odcinków nachodziłyby na siebie
    triLabels.push(
      { key: `${kind}a`, pos: [x0 + (a * kt) / 2, yb - 0.36, 0], text: fmtFixed(a, 3), style: 'muted', color: colors[0], anchor: 'center', opacity: legsShown, tags: [tag] },
      { key: `${kind}b`, pos: [p1[0] + 0.12, yb + (b * kt) / 2, 0], text: fmtFixed(b, 3), style: 'muted', color: colors[1], anchor: 'left', opacity: legsShown, tags: [tag] },
      { key: `${kind}h`, pos: [p2[0], p2[1] + 0.4, 0], text: fmtFixed(se, 3), style: 'value', anchor: 'center', opacity: o.tri, tags: [tag] },
    );
  };
  tri('s', X0 + 3.8, ['neutral', 'neutral'], n.seS, 'student');
  tri('w', X0 + 7.2, ['blue', 'orange'], n.seW, 'welch');
  triLabels.push(
    { key: 'sres', pos: [X0 + 0.2, Y0 + 0.3, 0], text: `Student ${fmtFixed(n.seS, 3)} → t ${fmtFixed(n.tS, 2)}`, style: 'normal', color: 'neutral', anchor: 'left', opacity: o.tri, tags: ['student'] },
    { key: 'wres', pos: [X0 + 6.7, Y0 + 0.3, 0], text: `Welch ${fmtFixed(n.seW, 3)} → t ${fmtFixed(n.tW, 2)}`, style: 'normal', color: 'orange', anchor: 'left', opacity: o.tri, tags: ['welch'] },
  );
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}-lines`, series: [...poolLines, ...triLines] },
    { kind: 'labels', id: `${id}-labels`, items: [...poolLabels, ...triLabels] },
  ];
}

// ───────────────────────────── dolny pas: odsetki alarmów ─────────────────────────────

export interface RateRow {
  name: string;
  rate: number;
  color: Color;
  /** Pomarańczowa obwódka zamiast wypełnienia (Welch — żeby nie mylić z grupą „po”). */
  outline?: boolean;
}

export interface RateBarsOptions {
  id: string;
  band: Band;
  rows: RateRow[];
  /** Dziedzina osi w punktach procentowych. */
  domain: [number, number];
  axisTitle: string;
  head: string;
  /** 0…1: przezroczystość całości. */
  opacity: number;
  /** Linia odniesienia w punktach procentowych (np. 5) i jej podpis; null — brak. */
  ref: number | null;
  /** Szerokość miejsca na nazwy wierszy (jednostki sceny). */
  nameW?: number;
  pitch?: number;
  thick?: number;
  /** Dodatkowy podpis pod nagłówkiem (np. moc). */
  extra?: { text: string; opacity: number };
}

/** Poziome słupki odsetków (rosnące od zera) nad osią w procentach, linia odniesienia, podpisy. */
export function rateBars(o: RateBarsOptions): ActorSpec[] {
  const band = o.band;
  const axisY = band.y0 + 0.9;
  const xo = band.x0 + (o.nameW ?? 2.9);
  const xe = band.x1 - 1.9;
  const pitch = o.pitch ?? 2;
  const thick = o.thick ?? 1.2;
  const n = o.rows.length;
  const x = (pct: number): number => xo + (Math.min(Math.max(pct, 0), o.domain[1]) / o.domain[1]) * (xe - xo);
  const items: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  o.rows.forEach((r, i) => {
    const yc = axisY + 0.5 + thick / 2 + 0.3 + (n - 1 - i) * pitch;
    const len = Math.max(x(r.rate * 100) - xo, 0.001);
    const top = yc + thick / 2;
    const bot = yc - thick / 2;
    items.push({ key: `b${i}`, pos: [xo + len / 2, yc, 0], size: [len, thick, 0.1], color: r.outline ? 'orangeSoft' : r.color, opacity: (r.outline ? 0.45 : 0.9) * o.opacity, tags: ['alarmy'] });
    lines.push({ key: `o${i}`, points: [[xo, bot, 0.05], [xo + len, bot, 0.05], [xo + len, top, 0.05], [xo, top, 0.05], [xo, bot, 0.05]], color: 'orange', width: 3, opacity: r.outline ? o.opacity : 0, tags: ['alarmy'] });
    labels.push(
      { key: `n${i}`, pos: [xo - 0.2, yc, 0], text: r.name, style: 'title', color: r.outline ? 'orange' : r.color, anchor: 'right', opacity: o.opacity, tags: ['alarmy'] },
      { key: `v${i}`, pos: [xo + len + 0.15, yc, 0], text: fmtPct(r.rate, 1), style: 'value', anchor: 'left', opacity: o.opacity, tags: ['alarmy'] },
    );
  });
  const refTop = axisY + 0.5 + 0.3 + thick + (n - 1) * pitch + 0.4;
  if (o.ref !== null) {
    lines.push({ key: 'ref', points: [[x(o.ref), axisY, 0.06], [x(o.ref), refTop, 0.06]], color: 'ink', width: 2, dashed: true, opacity: o.opacity, tags: ['alarmy'] });
    labels.push({ key: 'ref', pos: [x(o.ref), refTop + 0.3, 0], text: `nominalnie ${fmtPct(ALPHA, 0)}`, style: 'muted', anchor: 'center', opacity: o.opacity, tags: ['alarmy'] });
  }
  labels.push({ key: 'head', pos: [band.x0, band.y1 - 0.3, 0], text: o.head, style: 'normal', anchor: 'left', opacity: o.opacity, keepLit: true });
  labels.push({ key: 'extra', pos: [band.x0, band.y1 - 1.1, 0], text: o.extra?.text ?? '–', style: 'value', anchor: 'left', opacity: o.extra ? o.extra.opacity * o.opacity : 0, tags: ['alarmy'] });
  const axis = valueAxis(`${o.id}-oś`, o.domain, xo, xe, axisY, o.axisTitle, (v) => `${fmtNum(v)}%`, 6);
  return [
    { kind: 'blocks', id: `${o.id}-slupki`, shape: 'box', items },
    { ...axis, opacity: o.opacity },
    { kind: 'lines', id: `${o.id}-lines`, series: lines },
    { kind: 'labels', id: `${o.id}-labels`, items: labels },
  ];
}

/** Ile światów pokazać w klatce animacji: na początku powoli, potem szybciej (t ≥ 1 → wszystkie). */
export function shownWorlds(total: number, t: number): number {
  if (t >= 1) return total;
  if (t <= 0) return 0;
  return Math.max(1, Math.round(total * Math.pow(t, 2.2)));
}

/** Słupki Student/Welch dla stałego układu z modelu; k — ile pierwszych światów liczyć (domyślnie wszystkie). */
export function fixedRateBars(key: FixedKey, opacity: number, k?: number, band: Band = BANDS.bottom): ActorSpec[] {
  const masks = fixedWorlds(key);
  const kk = k === undefined ? masks.length : Math.max(0, Math.min(Math.round(k), masks.length));
  const warm = Math.min(1, kk / 100);
  const cfg = FIXED[key].cfg;
  const power = key === 'zamiana' ? fixedWorlds('zamianaMoc') : null;
  return rateBars({
    id: 'alarmy',
    band,
    rows: [
      { name: 'Student', rate: rateBit(masks, BIT.student, kk) * warm, color: 'neutral' },
      { name: 'Welch', rate: rateBit(masks, BIT.welch, kk) * warm, color: 'orange', outline: true },
    ],
    domain: [0, 12],
    axisTitle: `odsetek światów z p poniżej ${fmtPct(ALPHA, 0)} — ${fmtCount(kk, 'świat', 'światy', 'światów')}`,
    head: `${groupsText(cfg)}; ${effectText(cfg.effect)}`,
    opacity,
    ref: ALPHA * 100,
    extra: power ? { text: `moc przy prawdziwym efekcie ${fmtNum(EFFECT, 1)} ms: Student ${fmtPct(rateBit(power, BIT.student), 0)}, Welch ${fmtPct(rateBit(power, BIT.welch), 0)}`, opacity: kk >= masks.length ? 1 : 0 } : undefined,
  });
}

// ───────────────────────────── obraz karty ─────────────────────────────

export type Uklad = 'glowny' | 'zamiana' | 'rowne';
export const ukladOf = (c: CardCtx<Data>): Uklad => {
  const v = c.env.params.uklad;
  return v === 'zamiana' || v === 'rowne' ? v : 'glowny';
};

export interface CardOptions {
  pool?: PoolView;
  /** Ile światów pokazać na słupkach (animacja kroku „koszt”); domyślnie wszystkie. */
  k?: number;
}

/** Aktorzy autora karty: dane, szum dwoma drogami, słupki alarmów (od kroku „koszt” do symulacji). */
export function cardActors(c: CardCtx<Data>, o: CardOptions = {}): ActorSpec[] {
  const n = numsOf(c.data);
  const pool = o.pool ?? (c.reached('laczna') ? POOL_DONE : POOL_HIDDEN);
  const barsOn = c.reached('koszt') && !c.reached('symulacja');
  return [
    ...dataBand(c.data.before, c.data.after, { marks: c.reached('dane') }),
    ...middleBand(n, { pool, tri: c.reached('student-welch') ? 1 : 0 }),
    ...fixedRateBars(ukladOf(c), barsOn ? 1 : 0, o.k),
  ];
}
