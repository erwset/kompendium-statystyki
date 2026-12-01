// Lekcja 11.4 — scena płaska: lewo wykres dzienny (albo panel sektorów), prawo wodospad pozornych przesunięć.
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Env, FormulaTerm, LabelItem, LineSeries, LiveFormula, OverlaySpec, SceneSpec } from '../../engine/types';
import { mean } from '../../stats/describe';
import type { WorstZones } from '../../world';
import {
  ADOPTION, FAMILIES, FAST_MS, FRAME_MS, LEARN_RATE, LEVEL_MIN, LEVEL_MS, NEW_MIN, NEW_SHARE_AFTER, OUTAGE_DAYS, OUTAGE_MS, PER_FRAME_MS, PER_TIME_MS,
  SECTORS, SECTOR_EXCESS, SECTOR_RELIABILITY, SECTOR_SD, SECTOR_SHIFT, SLOW_MS, SWITCHES, SWITCH_METRIC, SWITCH_NAME, VET_MIN,
  centre, cfgWith, component, compositionMs, dailyOf, noveltyOn, rowsOf, sectorMeans, sectorsOf, sharesAfter, shiftOf, shownSum, truthOf,
  buildShare, survivalParts, weekday, windowMeans, windows,
  type Config, type DailyData, type SwitchId,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 2.7, 20], target: [0, 2.7, 0], viewHeight: 17.6, viewWidth: 26 };
/** Krok 9: tabela u dołu — kamera oddala się i schodzi, żeby wykres i wodospad zmieściły się nad panelem. */
export const CAM_TABLE: CameraSpec = { mode: 'ortho', position: [0, -2.7, 20], target: [0, -2.7, 0], viewHeight: 28, viewWidth: 26 };

const X0 = -9, X1 = 0.6, Y0 = -1.5, Y1 = 8;
const PANEL_X = 1.8, LX = 7.4, BX0 = 7.7, BX1 = 12.6, ROW_Y = Y1 + 1.5, ROW_H = 0.9;
const unitOf = (c: Config): string => (c.metric === 'minuty' ? 'min' : 'ms');
const domainOf = (c: Config): [number, number] => (c.hol ? [4, 10] : c.metric === 'minuty' ? [10, 20] : [15, 25]);
const SECTOR_DOMAIN: [number, number] = [14, 28];

export function shortName(id: SwitchId, c: Config): string {
  const names: Record<SwitchId, string> = {
    trend: 'trend', sezon: 'rytm (okno pn–cz)', sterowniki: 'sterowniki GPU', sektory: 'sektory', sklad: c.metric === 'minuty' ? 'nowi gracze' : 'skład sprzętu',
    pomiar: 'zapis co sekundę', nowosc: 'nowość', uczenie: 'uczenie się', moment: 'po awarii', przyjecie: 'niepełne przyjęcie', przezywalnosc: 'przeżywalność',
  };
  return names[id];
}

export interface SceneInput {
  cfg: Config;
  data: DailyData;
  means: { before: number; after: number; diff: number };
  sectors: WorstZones;
  sectorMeans: { before: number; after: number; change: number };
  /** 0 = wykres dzienny, 1 = panel sektorów (wartości pośrednie w animacji). */
  sectorVis: number;
  /** Położenie sektorów: 0 = tydzień przed, 1 = tydzień po. */
  sectorP: number;
  /** false = bez średnich, różnicy i wodospadu (pytanie lekcji, scena zadania przed odpowiedzią). */
  showResult: boolean;
  /** Postęp rysowania kolejnych wierszy wodospadu (animacja kroku 8); brak = wszystkie w całości. */
  grow?: (i: number, n: number) => number;
  table: boolean;
  caption?: string;
}

const clampTo = ([lo, hi]: [number, number], v: number): number => Math.min(hi, Math.max(lo, v));

function chartActors(inp: SceneInput, vis: number): ActorSpec[] {
  const { cfg: c, data } = inp, W = c.window, dom = domainOf(c), u = unitOf(c);
  const xOf = (d: number): number => X0 + ((d + W + 0.5) / (2 * W)) * (X1 - X0);
  const yOf = (v: number): number => Y0 + ((clampTo(dom, v) - dom[0]) / (dom[1] - dom[0])) * (Y1 - Y0);
  const dayW = (X1 - X0) / (2 * W);
  const stepT = W === 28 ? 14 : 7;
  const tickDays = [...data.days.filter((d) => d % stepT === 0), W - 1];
  const res = inp.showResult ? vis : 0;
  const w = windows(c);
  const weekend = data.days.filter((d) => weekday(d) === 5); // sobota (pas obejmuje sobotę i niedzielę)
  const before = data.days.filter((d) => d < 0), after = data.days.filter((d) => d >= 0);
  const pt = (d: number, arr: number[]): [number, number, number] => [xOf(d), yOf(arr[d + W]), 0.05];
  const mB = yOf(inp.means.before), mA = yOf(inp.means.after);
  const xB0 = xOf(w.before[0]) - dayW / 2, xB1 = xOf(w.before[w.before.length - 1]) + dayW / 2;
  const xA0 = xOf(w.after[0]) - dayW / 2, xA1 = xOf(w.after[w.after.length - 1]) + dayW / 2, xBr = X1 + 0.25;
  const yTitle = c.hol ? `Arena − Hol [${u}]` : c.metric === 'minuty' ? 'czas w Arenie [min]' : 'czas klatki [ms]';
  const labels: LabelItem[] = [
    { key: 'roznica', pos: [X1, Y1 + 2.6, 0.2], text: `różnica okien (z danych): ${fmtSigned(inp.means.diff, 2)} ${u}`, color: 'accent', anchor: 'right', opacity: res, tags: ['srednie'] },
    { key: 'przed', pos: [xB0, mB + 0.45, 0.2], text: `przed: ${fmtFixed(inp.means.before, 2)}`, color: 'blue', anchor: 'left', opacity: res, tags: ['srednie'] },
    { key: 'po', pos: [xA0 + 0.1, mA + 0.45, 0.2], text: `po: ${fmtFixed(inp.means.after, 2)}`, color: 'orange', anchor: 'left', opacity: res, tags: ['srednie'] },
    { key: 'build', pos: [xOf(-0.5), Y1 + 0.45, 0.2], text: 'build 1.6', style: 'muted', opacity: vis },
    { key: 'legenda1', pos: [X0 - 1, Y0 - 3.1, 0.2], text: 'przerywana: świat bez zmiany', style: 'muted', anchor: 'left', opacity: inp.table ? 0 : vis, tags: ['bez-zmiany'] },
    { key: 'legenda2', pos: [X0 - 1, Y0 - 3.85, 0.2], text: '(tylko w symulacji)', style: 'muted', anchor: 'left', opacity: inp.table ? 0 : vis, tags: ['bez-zmiany'] },
  ];
  const series: LineSeries[] = [
    { key: 'przed', points: before.map((d) => pt(d, data.observed)), color: 'blue', width: 2, opacity: vis, tags: ['przed'] },
    { key: 'po', points: after.map((d) => pt(d, data.observed)), color: 'orange', width: 2, opacity: vis, tags: ['po'] },
  ];
  const dots: BlockItem[] = data.days.map((d) => ({
    key: `d${d}`, pos: pt(d, data.observed), size: 0.2, color: d < 0 ? 'blue' : 'orange', opacity: vis, tags: [d < 0 ? 'przed' : 'po'],
    info: `dzień ${fmtInt(d)}: ${fmtFixed(data.observed[d + W], 2)} ${u}`,
  }));
  return [
    { kind: 'blocks', id: 'weekendy', shape: 'box', items: weekend.map((d) => ({ key: `w${d}`, pos: [xOf(d) + dayW / 2, (Y0 + Y1) / 2, -0.3], size: [2 * dayW, Y1 - Y0, 0.05], color: 'grid', opacity: 0.5 * vis })) },
    { kind: 'axis', id: 'os-y', from: [X0 - 0.4, Y0, 0], to: [X0 - 0.4, Y1, 0], ticks: axisTicks(dom, 5, fmtInt), tickDir: [-1, 0, 0], title: yTitle, opacity: vis },
    { kind: 'axis', id: 'os-x', from: [X0, Y0, 0], to: [X1, Y0, 0], ticks: tickDays.map((d) => ({ t: (d + W + 0.5) / (2 * W), label: fmtInt(d) })), tickDir: [0, -1, 0], title: inp.table ? undefined : 'dzień (0 = wdrożenie, poniedziałek)', opacity: vis },
    { kind: 'lines', id: 'bez-zmiany', series: [{ key: 'b', points: data.days.map((d) => pt(d, data.noChange)), color: 'muted', width: 1.5, dashed: true, opacity: vis, tags: ['bez-zmiany'] }] },
    { kind: 'lines', id: 'szereg', series },
    { kind: 'blocks', id: 'dni', shape: 'sphere', items: dots },
    { kind: 'lines', id: 'build', series: [{ key: 'b', points: [[xOf(-0.5), Y0, 0.1], [xOf(-0.5), Y1, 0.1]], color: 'muted', width: 1.5, dashed: true, opacity: vis }] },
    { kind: 'lines', id: 'srednie', series: [
      { key: 'przed', points: [[xB0, mB, 0.15], [xB1, mB, 0.15]], color: 'accent', width: 3, opacity: res, tags: ['srednie'] },
      { key: 'przedluzenie', points: [[xB1, mB, 0.15], [xBr, mB, 0.15]], color: 'accent', width: 1, dashed: true, opacity: res, tags: ['srednie'] },
      { key: 'po', points: [[xA0, mA, 0.15], [xA1, mA, 0.15]], color: 'accent', width: 3, opacity: res, tags: ['srednie'] },
      { key: 'klamra', points: [[xBr, mB, 0.15], [xBr, mA, 0.15]], color: 'accent', width: 3, opacity: res, tags: ['srednie'] },
    ] },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}

function sectorActors(inp: SceneInput, vis: number): ActorSpec[] {
  const s = inp.sectors, Z = s.week1.length, p = inp.sectorP;
  const xs = (v: number): number => X0 + ((clampTo(SECTOR_DOMAIN, v) - SECTOR_DOMAIN[0]) / (SECTOR_DOMAIN[1] - SECTOR_DOMAIN[0])) * (X1 - X0);
  const order = Array.from({ length: Z }, (_, z) => z).sort((a, b) => s.week1[b] - s.week1[a] || a - b);
  const yRank = (r: number): number => Y1 - 0.3 - (r * (Y1 - Y0 - 0.6)) / (Z - 1);
  const items: BlockItem[] = [], arrows: LineSeries[] = [];
  order.forEach((z, r) => {
    const worst = s.isWorst[z] === 1, y = yRank(r);
    items.push({ key: `s${z}`, pos: [xs(s.week1[z]), y, 0], size: [0.22, 0.22, 0.1], color: worst ? 'accent' : 'blueSoft', opacity: vis, tags: worst ? ['najgorsze'] : ['sektor'],
      info: `sektor ${z + 1}: tydzień przed ${fmtFixed(s.week1[z], 2)} ms, tydzień po ${fmtFixed(s.week2[z], 2)} ms` });
    if (!worst) return;
    const x2 = xs(lerp(s.week1[z], s.week2[z], p));
    items.push({ key: `p${z}`, pos: [x2, y, 0.05], size: 0.24, color: 'orange', opacity: vis * (p > 0 ? 1 : 0), tags: ['najgorsze'] });
    arrows.push({ key: `a${z}`, points: [[xs(s.week1[z]), y, 0.02], [x2, y, 0.02]], color: 'orange', width: 2, opacity: vis * (p > 0 ? 1 : 0), tags: ['najgorsze'] });
  });
  const m = inp.sectorMeans, done = p >= 1 ? 1 : 0;
  return [
    { kind: 'axis', id: 'os-sektory', from: [X0, Y0, 0], to: [X1, Y0, 0], ticks: axisTicks(SECTOR_DOMAIN, 7, fmtInt), tickDir: [0, -1, 0], title: 'czas klatki sektora w tygodniu [ms]', opacity: vis },
    { kind: 'blocks', id: 'sektory', shape: 'box', items },
    { kind: 'lines', id: 'sektory-strzalki', series: arrows.length ? arrows : [{ key: 'brak', points: [[X0, Y0, 0], [X0, Y0, 0]], color: 'orange', opacity: 0 }] },
    { kind: 'lines', id: 'sektory-srodek', series: [{ key: 'm', points: [[xs(SECTORS.meanMs), Y0, -0.1], [xs(SECTORS.meanMs), Y1, -0.1]], color: 'muted', width: 1.5, dashed: true, opacity: vis }] },
    { kind: 'labels', id: 'sektory-podpisy', items: [
      { key: 'przed', pos: [-12.3, Y1 + 2.6, 0.2], text: `${SECTORS.worstCount} najgorszych, tydzień przed: ${fmtFixed(m.before, 2)} ms`, color: 'accent', anchor: 'left', opacity: vis },
      { key: 'po', pos: [-12.3, Y1 + 1.85, 0.2], text: `tydzień po: ${fmtFixed(m.after, 2)} ms (w tym losowaniu)`, color: 'orange', anchor: 'left', opacity: vis * done },
      { key: 'srodek', pos: [xs(SECTORS.meanMs), Y1 + 0.45, 0.2], text: `średnia ${fmtInt(SECTORS.meanMs)} ms`, style: 'muted', opacity: vis },
    ] },
  ];
}

function waterfallActors(inp: SceneInput): ActorSpec[] {
  const c = inp.cfg, u = unitOf(c), { rows, sectors } = rowsOf(c), tau = truthOf(c);
  type Entry = { key: string; kind: 'truth' | 'row' | 'sum' | 'header' | 'sector'; text: string; from: number; to: number; i: number };
  const entries: Entry[] = [];
  let cum = 0;
  if (tau !== 0) { entries.push({ key: 'prawda', kind: 'truth', text: `prawdziwy efekt ${fmtSigned(tau, 2)}`, from: 0, to: tau, i: -1 }); cum = tau; }
  let idx = 0;
  for (const f of FAMILIES) {
    const mine = rows.filter((r) => f.members.includes(r.id));
    if (!mine.length) continue;
    entries.push({ key: `h-${f.id}`, kind: 'header', text: f.name, from: 0, to: 0, i: -1 });
    for (const r of mine) { entries.push({ key: r.id, kind: 'row', text: `${shortName(r.id, c)} ${fmtSigned(r.value, 2)}`, from: cum, to: cum + r.value, i: idx++ }); cum += r.value; }
  }
  if (rows.length || tau !== 0) entries.push({ key: 'razem', kind: 'sum', text: `razem ${fmtSigned(shownSum(c), 2)}`, from: 0, to: cum, i: -1 });
  if (sectors) {
    entries.push({ key: 'h-sektory', kind: 'header', text: `osobno: ${SECTORS.worstCount} z ${SECTORS.zones} sektorów`, from: 0, to: 0, i: -1 });
    entries.push({ key: 'sektory', kind: 'sector', text: `sektory ${fmtSigned(sectors.value, 2)}`, from: 0, to: sectors.value, i: -1 });
  }
  const ends = entries.flatMap((e) => [e.from, e.to]);
  const lo = Math.min(0, ...ends), hi = Math.max(0, ...ends), span = hi - lo;
  const scale = span > 0 ? Math.min(1.5, (BX1 - BX0) / span) : 1.5;
  const x0 = span > 0 ? BX0 + (0 - lo) * scale : (BX0 + BX1) / 2;
  const n = idx, grow = inp.grow;
  const blocks: BlockItem[] = [], labels: LabelItem[] = [];
  labels.push({ key: 'tytul', pos: [PANEL_X, Y1 + 2.6, 0.2], text: `pozorne przesunięcia [${u}]`, style: 'title', anchor: 'left' });
  if (!inp.showResult) labels.push({ key: 'pytajnik', pos: [PANEL_X, ROW_Y, 0.2], text: 'kto to zrobił? jeszcze nie wiemy', style: 'muted', anchor: 'left' });
  const color = { truth: 'orange', row: 'orangeSoft', sum: 'accent', sector: 'orangeSoft', header: 'muted' } as const;
  // przy wielu przełącznikach wiersze ściskamy tak, by wodospad nie schodził niżej niż 16 wierszy (miejsce na oś sektorów)
  const rowH = Math.min(ROW_H, (ROW_H * 15) / Math.max(1, entries.length - 1));
  if (inp.showResult) entries.forEach((e, k) => {
    const y = ROW_Y - k * rowH, g = e.kind === 'row' && grow ? grow(e.i, n) : e.kind === 'sum' && grow ? grow(n, n) : 1;
    if (e.kind === 'header') { labels.push({ key: e.key, pos: [PANEL_X, y, 0.2], text: e.text, style: 'muted', anchor: 'left' }); return; }
    const a = x0 + e.from * scale, b = x0 + lerp(e.from, e.to, g) * scale;
    blocks.push({ key: e.key, pos: [(a + b) / 2, y, 0], size: [Math.max(0.02, Math.abs(b - a)), 0.5, 0.1], color: color[e.kind], opacity: e.kind === 'sector' ? 0.7 : 1,
      tags: [e.kind === 'sum' ? 'razem' : e.key], info: e.text });
    labels.push({ key: e.key, pos: [LX, y, 0.2], text: e.text, anchor: 'right', color: e.kind === 'sum' ? 'accent' : undefined, opacity: g > 0 ? 1 : 0, tags: [e.kind === 'sum' ? 'razem' : e.key] });
  });
  const yTop = ROW_Y + 0.45, yBot = ROW_Y - Math.max(0, entries.length - 1) * rowH - 0.45;
  return [
    { kind: 'blocks', id: 'wodospad', shape: 'box', items: blocks },
    { kind: 'lines', id: 'wodospad-zero', series: [{ key: 'z', points: [[x0, yTop, -0.1], [x0, yBot, -0.1]], color: 'muted', width: 1.5, opacity: inp.showResult ? 1 : 0 }] },
    { kind: 'labels', id: 'wodospad-podpisy', items: labels },
  ];
}

export const CAPTION_CHART = 'Lewo: dni przed (niebieskie) i po (pomarańczowe), kreski średnich okien i klamra różnicy. Prawo: wodospad pozornych przesunięć.';
export const CAPTION_SECTORS = `Lewo: ${SECTORS.zones} sektorów Areny; ${SECTORS.worstCount} najgorszych w tygodniu przed wyróżnione, strzałki prowadzą do tygodnia po. Prawo: wodospad.`;

/** Wejście sceny dla ustawień `c` (dane z ziarna env). */
export function inputFor(c: Config, env: Env, opts: Partial<SceneInput> = {}): SceneInput {
  const data = opts.data ?? dailyOf(c, env), sectorVis = c.on.includes('sektory') ? 1 : 0;
  return {
    cfg: c, data, means: windowMeans(c, data), sectors: sectorsOf(env), sectorMeans: sectorMeans(env), sectorVis, sectorP: 1, showResult: true, table: false,
    caption: sectorVis ? CAPTION_SECTORS : CAPTION_CHART, ...opts,
  };
}

export function sceneOf(inp: SceneInput): SceneSpec {
  const v = inp.sectorVis;
  return {
    camera: inp.table ? CAM_TABLE : CAM,
    actors: [...chartActors(inp, 1 - v), ...sectorActors(inp, v), ...waterfallActors(inp)],
    overlays: inp.table ? [checklistTable()] : undefined,
    caption: inp.caption,
  };
}

// ───── wzory słowne przesunięć ─────
const T = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const S2 = (label: string, value: number, tag?: string): FormulaTerm => T(label, value, fmtSigned(value, 2), tag);

export function rowFormulas(id: SwitchId, c: Config): LiveFormula[] {
  const v = shiftOf(id, c), res = S2(`przesunięcie: ${shortName(id, c)}`, v, id), w = windows(c);
  const gap = centre(w.after) - centre(w.before);
  switch (id) {
    case 'trend':
    case 'uczenie': {
      const rate = id === 'trend' ? c.trendRate : LEARN_RATE;
      return [{ result: res, expr: [T('zmiana na dzień', rate, fmtFixed(rate, 2)), '×', T('odstęp środków okien (dni)', gap, fmtNum(gap, 1))] }];
    }
    case 'sezon': {
      const a = mean(w.after.map((d) => component('rytm', c, d))), b = mean(w.before.map((d) => component('rytm', c, d)));
      return [{ result: res, expr: [T('średni rytm w oknie po', a, fmtFixed(a, 2)), '−', T('średni rytm w oknie przed', b, fmtFixed(b, 2))] }];
    }
    case 'sklad': {
      if (c.metric === 'minuty') {
        const m = (1 - NEW_SHARE_AFTER) * VET_MIN + NEW_SHARE_AFTER * NEW_MIN;
        return [
          { result: T('średni pobyt po zmianie składu', m, fmtFixed(m, 2)), expr: [T('udział weteranów po', 1 - NEW_SHARE_AFTER, fmtFixed(1 - NEW_SHARE_AFTER, 2)), '×', T('pobyt weterana', VET_MIN, fmtInt(VET_MIN)), '+', T('udział nowych po', NEW_SHARE_AFTER, fmtFixed(NEW_SHARE_AFTER, 2)), '×', T('pobyt nowego gracza', NEW_MIN, fmtInt(NEW_MIN))] },
          { result: res, expr: [T('średni pobyt po zmianie składu', m, fmtFixed(m, 2)), '−', T('średni pobyt przed', LEVEL_MIN, fmtFixed(LEVEL_MIN, 2))] },
        ];
      }
      const sh = sharesAfter(c.strong), m = compositionMs(c.strong), names = ['słaby', 'średni', 'mocny'];
      const expr: Array<string | FormulaTerm> = [];
      sh.forEach((s, h) => { if (h) expr.push('+'); expr.push(T(`udział: ${names[h]} po`, s, fmtFixed(s, 2)), '×', T(`czas klatki: ${names[h]}`, FRAME_MS[h], fmtInt(FRAME_MS[h]))); });
      return [{ result: T('średnia po zmianie składu', m, fmtFixed(m, 2)), expr },
        { result: res, expr: [T('średnia po zmianie składu', m, fmtFixed(m, 2)), '−', T('średnia przy dawnym składzie', LEVEL_MS, fmtFixed(LEVEL_MS, 2))] }];
    }
    case 'pomiar':
      return [
        { result: T('średnia po klatkach', PER_FRAME_MS, fmtFixed(PER_FRAME_MS, 2)), expr: ['2', '/', '(', '1 /', T('szybka klatka', FAST_MS, fmtInt(FAST_MS)), '+', '1 /', T('wolna klatka', SLOW_MS, fmtInt(SLOW_MS)), ')'] },
        { result: T('średnia ważona czasem', PER_TIME_MS, fmtFixed(PER_TIME_MS, 2)), expr: ['(', T('szybka klatka', FAST_MS, fmtInt(FAST_MS)), '+', T('wolna klatka', SLOW_MS, fmtInt(SLOW_MS)), ')', '/', '2'] },
        buildShare(c) < 1
          ? { result: res, expr: [T('część sesji z buildem 1.6', buildShare(c), fmtFixed(buildShare(c), 1)), '×', '(', T('średnia ważona czasem', PER_TIME_MS, fmtFixed(PER_TIME_MS, 2)), '−', T('średnia po klatkach', PER_FRAME_MS, fmtFixed(PER_FRAME_MS, 2)), ')'] }
          : { result: res, expr: [T('średnia ważona czasem', PER_TIME_MS, fmtFixed(PER_TIME_MS, 2)), '−', T('średnia po klatkach', PER_FRAME_MS, fmtFixed(PER_FRAME_MS, 2))] },
      ];
    case 'nowosc': {
      const total = w.after.reduce((a, d) => a + noveltyOn(d), 0);
      return [{ result: res, expr: [T('suma dodatków w dniach po', total, fmtFixed(total, 3)), '/', T('dni okna po', w.after.length, fmtInt(w.after.length))] }];
    }
    case 'moment': {
      const extra = (OUTAGE_MS * OUTAGE_DAYS) / w.before.length;
      return [{ result: T('o tyle wyższa średnia okna przed', extra, fmtFixed(extra, 2)), expr: [T('nadwyżka w tygodniu awarii', OUTAGE_MS, fmtNum(OUTAGE_MS, 1)), '×', T('dni awarii', OUTAGE_DAYS, fmtInt(OUTAGE_DAYS)), '/', T('dni okna przed', w.before.length, fmtInt(w.before.length))], note: `wynik przed/po przesuwa się o ${fmtSigned(v, 2)} ms` }];
    }
    case 'przyjecie': {
      const vis = c.adoption * c.tau;
      return [
        { result: S2('widoczny efekt', vis), expr: [T('odsetek przyjęcia', c.adoption, fmtFixed(c.adoption, 1)), '×', T('prawdziwy efekt', c.tau, fmtFixed(c.tau, 1), 'prawda')] },
        { result: res, expr: [S2('widoczny efekt', vis), '−', '(', T('prawdziwy efekt', c.tau, fmtFixed(c.tau, 2), 'prawda'), ')'] },
      ];
    }
    case 'przezywalnosc': {
      const v = survivalParts(c), keep = 1 - v.crash, rest = FRAME_MS[0] - v.gapMs;
      const weakT = (): FormulaTerm => T('udział słabego wśród sesji', v.weak, fmtFixed(v.weak, 2)), keepT = (): FormulaTerm => T('część jego sesji z logiem', keep, fmtFixed(keep, 2));
      return [
        { result: T('udział słabego w logach', v.inLogs, fmtFixed(v.inLogs, 4)), expr: [weakT(), '×', keepT(), '/', '(', weakT(), '×', keepT(), '+', T('udział reszty', 1 - v.weak, fmtFixed(1 - v.weak, 2)), ')'] },
        { result: res, expr: ['(', T('udział słabego w logach', v.inLogs, fmtFixed(v.inLogs, 4)), '−', weakT(), ')', '×', '(', T('czas klatki słabego', FRAME_MS[0], fmtInt(FRAME_MS[0])), '−', T('średni czas klatki reszty', rest, fmtFixed(rest, 2)), ')'] },
      ];
    }
    case 'sektory': {
      const b = SECTORS.betweenSd, nz = SECTORS.noiseSd, k = SECTOR_EXCESS / SECTOR_SD;
      const sdT = (): FormulaTerm => T('rozrzut pomiaru sektora', SECTOR_SD, fmtFixed(SECTOR_SD, 4));
      const exT = (): FormulaTerm => T(`nadwyżka ${SECTORS.worstCount} najgorszych nad średnią (ms)`, SECTOR_EXCESS, fmtFixed(SECTOR_EXCESS, 4));
      return [
        { result: sdT(), expr: ['pierwiastek z', '(', T('rozrzut prawdziwych poziomów', b, fmtInt(b)), '² +', T('rozrzut szumu tygodnia', nz, fmtInt(nz)), '²', ')'] },
        { result: T('część nadwyżki, która była szumem', 1 - SECTOR_RELIABILITY, fmtFixed(1 - SECTOR_RELIABILITY, 1)), expr: [T('rozrzut szumu tygodnia', nz, fmtInt(nz)), '² / (', T('rozrzut prawdziwych poziomów', b, fmtInt(b)), '² +', T('rozrzut szumu tygodnia', nz, fmtInt(nz)), '²', ')'] },
        { result: exT(), expr: [sdT(), '×', T(`średnia z ${SECTORS.worstCount} największych spośród ${SECTORS.zones} wartości dzwonu (w rozrzutach)`, k, fmtFixed(k, 4))],
          note: `${fmtFixed(k, 4)} = średnia z ${SECTORS.worstCount} największych spośród ${SECTORS.zones} wartości dzwonu, w jednostkach rozrzutu (z symulacji)` },
        { result: T('oczekiwana „poprawa” (ms)', -SECTOR_SHIFT, fmtFixed(-SECTOR_SHIFT, 2), 'najgorsze'), expr: [T('część nadwyżki, która była szumem', 1 - SECTOR_RELIABILITY, fmtFixed(1 - SECTOR_RELIABILITY, 1)), '×', exT()] },
      ];
    }
    default:
      return [];
  }
}

/** Suma wodospadu: prawdziwy efekt + przesunięcia (z pokazanych liczb). */
export function sumFormula(c: Config): LiveFormula | null {
  const { rows } = rowsOf(c), tau = truthOf(c);
  const parts: Array<{ label: string; v: number; tag?: string }> = [...(tau !== 0 ? [{ label: 'prawdziwy efekt', v: tau, tag: 'prawda' }] : []), ...rows.map((r) => ({ label: shortName(r.id, c), v: r.value, tag: r.id }))];
  if (parts.length < 2) return null;
  const expr: Array<string | FormulaTerm> = [];
  // po pierwszym składniku najpierw nieujemne, potem ujemne (w nawiasach) — zapis „a + b + (−c)” czyta się bez zgadywania nawiasów
  const rest = parts.slice(1);
  const ordered = [parts[0], ...rest.filter((p) => p.v >= 0), ...rest.filter((p) => p.v < 0)];
  ordered.forEach((p, i) => {
    if (i === 0) expr.push(S2(p.label, p.v, p.tag));
    // w wierszu słownym zawsze „+”, ujemny składnik w nawiasie: „−0,42 + (−0,60)”
    else if (p.v < 0) expr.push('+', '(', T(p.label, p.v, fmtFixed(p.v, 2), p.tag), ')');
    else expr.push('+', T(p.label, p.v, fmtFixed(p.v, 2), p.tag));
  });
  return { result: S2('oczekiwany wynik przed/po', shownSum(c), 'razem'), expr };
}

/** Różnica okien z danych: średnia po − średnia przed. */
export function diffFormula(c: Config, m: { before: number; after: number; diff: number }): LiveFormula {
  const u = c.metric === 'minuty' ? 'min' : 'ms';
  return { result: S2(`różnica okien z danych (${u})`, m.diff, 'srednie'), expr: [T('średnia okna po', m.after, fmtFixed(m.after, 2), 'po'), '−', T('średnia okna przed', m.before, fmtFixed(m.before, 2), 'przed')] };
}

// ───── tabela kontrolna (krok 9) ─────
const CHECKS: Record<SwitchId, [string, string]> = {
  trend: ['dłuższa historia, przerwany szereg, fałszywa data', '11.7, 11.14'],
  sezon: ['pełne tygodnie w obu oknach', '10.8'],
  sterowniki: ['dziennik zmian w Stacji, grupa porównawcza, metryka, która nie powinna drgnąć', '11.8, 11.14'],
  sektory: ['nie wybierać jednostek ani dat po wyniku; grupa porównawcza wybrana tą samą regułą', '9.7'],
  sklad: ['tablica składu przed/po, wyrównanie, rozkład zmiany', '11.11, 11.12'],
  pomiar: ['dziennik zmian telemetrii, okres podwójnego zapisu', '5.11, 5.15'],
  nowosc: ['efekt według dnia od pierwszego kontaktu, dłuższe okno', '14.19'],
  uczenie: ['nowi gracze przed i po osobno', '11.12'],
  moment: ['dłuższa historia, przerwany szereg', '11.7'],
  przyjecie: ['odsetek sesji na nowej wersji, analiza według wersji klienta, dawka–efekt', '11.14'],
  przezywalnosc: ['liczba sesji i odsetek awarii przed/po, braki logów', '5.12, 12.11'],
};
/** „W którą stronę” — przesunięcie przełącznika w scenariuszu lekcji (każdy osobno). */
export function directionText(id: SwitchId): string {
  if (id === 'przyjecie') return `rozmywa: ${fmtFixed(ADOPTION, 1)} × prawdziwy efekt`;
  if (id === 'sektory') return `${fmtSigned(SECTOR_SHIFT, 2)} ms`;
  if (SWITCH_METRIC[id] === 'obie') return `${fmtSigned(shiftOf(id, cfgWith([id])), 2)} ms, ${fmtSigned(shiftOf(id, cfgWith([id], { metric: 'minuty' })), 2)} min`;
  const m = SWITCH_METRIC[id] === 'minuty' ? 'minuty' : 'klatka';
  return `${fmtSigned(shiftOf(id, cfgWith([id], { metric: m })), 2)} ${m === 'minuty' ? 'min' : 'ms'}`;
}
export function checklistTable(): OverlaySpec {
  return {
    kind: 'table', id: 'lista', placement: 'bottom', title: 'Lista kontrolna porównania przed/po',
    columns: ['zagrożenie', 'tu (osobno)', 'sprawdzian', 'lekcja'],
    rows: SWITCHES.map((id) => ({ header: SWITCH_NAME[id], cells: [{ text: directionText(id) }, { text: CHECKS[id][0] }, { text: `${CHECKS[id][1].includes(',') ? 'lekcje' : 'lekcja'} ${CHECKS[id][1]}` }] })),
  };
}
