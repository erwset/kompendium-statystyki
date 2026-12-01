/**
 * Lekcja 13.S2 — sceny płaskie (ortho). Kroki i piaskownica: pasek etapów u góry; po lewej tablica wymagań
 * (kreska `accent` = wymaganie, pasek `blue` = mieści się, `orange` = nie), po prawej schemat samplera (pasy strumieni)
 * i klocki próby z wagami; na dole po lewej wykres kontroli (liczba graczy w próbie i udział nowych, pas „brak alarmu”
 * `blueSoft`), po prawej wyniki obu sprawdzianów.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec } from '../../engine/types';
import {
  ALPHA, BASE_RATE, BLOCKS, P99, TUNNEL_N, ROWS, SHARE_RAW, SHARE_W, WEEK_N, blockIsTunnel, compositionCheck, countBand, tunnelBlocks, weekSample,
  countCheck, exact, marginOf, meets, needOf, reqOf, shareBand, type Check, type Design, type RowId, type Week, rowOf,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 24, viewHeight: (24 * 631) / 684 };
export const CAM_SMALL: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 16, viewHeight: (16 * 450) / 667 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [-5, 4, 20], target: [-5, 4, 0], viewWidth: 14.4, viewHeight: (14.4 * 470) / 624 };

// ───────────── napisy wspólne ─────────────
export const pctRate = (r: number): string => `${fmtFixed(r * 100, 1)}%`;
export function marginText(id: RowId, v: number): string {
  const r = rowOf(id);
  return r.unit === '%' ? `±${fmtFixed(v, r.digits)}%` : `±${fmtFixed(v, r.digits)} ${r.unit}`;
}
export function reqText(id: RowId, v: number): string {
  const r = rowOf(id);
  return r.unit === '%' ? `±${fmtNum(v, 1)}%` : `±${fmtNum(v, 2)} ${r.unit}`;
}
export const pEq = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${fmtP(p)}`);

// ───────────── wygląd ─────────────
export interface Look {
  stage: number;              // 1…7, 0 = przed startem, −1 = bez paska (piaskownica)
  design: Design;
  rows: number;               // 0…1 — widoczność wierszy tablicy (wymagania)
  bars: number;               // 0…1 — paski dokładności i potrzebna częstość
  needs: boolean;             // czy pokazać kolumnę „potrzeba”
  streams: [number, number, number];   // liczniki, pełna telemetria, Tunel
  grow: number;               // 0…1 — klocki próby
  weighted: boolean;          // wysokość = waga
  chart: number;              // 0…1 — wykres kontroli
  weeks: readonly Week[];
  loss: number;
}
const STAGES = ['wymagania', 'dokładność', 'poziom', 'liczniki', 'wagi', 'kontrola', 'odpowiedź'];
const STAGE_Y = 10.4, X0 = -11.2, L = 7.0, CAP = 1.7, ROW_Y = [7.6, 5.6, 3.6, 1.6, -0.4];
const RX0 = 2.4, RX1 = 11.6;

function stageLabels(stage: number): LabelItem[] {
  const ppu = 631 / CAM.viewHeight!;
  let x = -11.6;
  return STAGES.map((name, i) => {
    const text = `${i + 1} ${name}`, cur = i + 1 === stage;
    const item: LabelItem = { key: `etap${i + 1}`, pos: [x, STAGE_Y, 0.3], text, style: cur ? 'normal' : 'muted', color: cur ? 'accent' : 'muted', anchor: 'left', keepLit: true };
    x += (text.length * 7 + 26) / ppu;
    return item;
  });
}

/** Tablica wymagań: cztery wiersze liczbowe i retencja. */
export function tableActors(look: Pick<Look, 'design' | 'rows' | 'bars' | 'needs'>, id = 'tab'): ActorSpec[] {
  const d = look.design, blocks: BlockItem[] = [], series: LineSeries[] = [], labels: LabelItem[] = [];
  const xReq = X0 + L;
  ROWS.forEach((row, i) => {
    const y = ROW_Y[i], req = reqOf(row.id, d), m = marginOf(row.id, d), ex = exact(row.id, d), ok = meets(row.id, d);
    const len = Math.max(0.001, Math.min(CAP, m / req) * L * look.bars), color: Color = ok ? 'blue' : 'orange';
    blocks.push({ key: row.id, pos: [X0 + len / 2, y, 0], size: [len, 0.38, 0.2], color, opacity: look.bars > 0 && !ex ? 1 : 0, tags: [ok ? 'spelnione' : 'niespelnione'], info: `${row.name}: ${marginText(row.id, m)} (wymóg ${reqText(row.id, req)})` });
    series.push({ key: row.id, points: [[xReq, y - 0.45, 0.25], [xReq, y + 0.45, 0.25]], color: 'accent', width: 3, opacity: look.rows });
    labels.push(
      { key: `n-${row.id}`, pos: [X0, y + 0.62, 0.3], text: row.name, style: 'normal', anchor: 'left', opacity: look.rows },
      { key: `w-${row.id}`, pos: [xReq, y - 0.62, 0.3], text: `wymóg ${reqText(row.id, req)}`, style: 'muted', color: 'accent', opacity: look.rows },
      { key: `m-${row.id}`, pos: [X0, y - 0.62, 0.3], text: ex ? '100% danych' : marginText(row.id, m), style: 'normal', color, anchor: 'left', opacity: look.bars },
    );
    if (look.needs) {
      const need = needOf(row.id, d);
      labels.push({ key: `p-${row.id}`, pos: [1.0, y + 0.62, 0.3], text: ex ? 'bez losowania' : `potrzeba ${pctRate(Math.min(1, need.rate))}`, style: 'normal', anchor: 'right', opacity: look.bars });
    }
  });
  const yR = ROW_Y[4];
  labels.push(
    { key: 'n-ret', pos: [X0, yR + 0.62, 0.3], text: 'retencja D7', style: 'normal', anchor: 'left', opacity: look.rows },
    { key: 'w-ret', pos: [1.0, yR + 0.62, 0.3], text: 'wymaga całych graczy', style: 'muted', color: 'accent', anchor: 'right', opacity: look.rows },
    { key: 'm-ret', pos: [X0, yR - 0.62, 0.3], text: d.players ? 'cali gracze w próbie' : 'losowanie sesji rozbija gracza', style: 'normal', color: d.players ? 'blue' : 'orange', anchor: 'left', opacity: look.bars },
    { key: 'tytul', pos: [-5.2, 9.0, 0.3], text: 'tablica wymagań', style: 'title' },
  );
  return [
    { kind: 'blocks', id: `${id}-paski`, shape: 'box', items: blocks },
    { kind: 'lines', id: `${id}-wymogi`, series },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Schemat samplera: trzy pasy strumieni z liczbą sesji tygodniowo. */
function streamActors(look: Look): ActorSpec[] {
  const d = look.design, full = Math.round(d.rate * WEEK_N);
  const names = ['liczniki lekkie, 100%', `pełna telemetria, ${fmtPct(d.rate)} ${d.players ? 'graczy' : 'sesji'}`, 'awarie w Tunelu, 100%'];
  const counts = [WEEK_N, full, TUNNEL_N];
  const ys = [7.2, 5.4, 3.6], items: BlockItem[] = [], labels: LabelItem[] = [];
  ys.forEach((y, i) => {
    const op = look.streams[i];
    items.push({ key: `s${i}`, pos: [(RX0 + RX1) / 2, y, -0.1], size: [RX1 - RX0, 1.2, 0.05], color: i === 2 ? 'accent' : 'blueSoft', opacity: op * 0.35, info: `${names[i]}: ${fmtInt(counts[i])} sesji tygodniowo` });
    labels.push(
      { key: `sn${i}`, pos: [RX0 + 0.1, y, 0.3], text: names[i], style: 'muted', color: 'ink', anchor: 'left', opacity: op },
      { key: `sv${i}`, pos: [RX1, y, 0.3], text: fmtInt(counts[i]), style: 'normal', anchor: 'right', opacity: op },
    );
  });
  labels.push(
    { key: 'sch-tytul', pos: [7, 9.0, 0.3], text: 'schemat samplera', style: 'title' },
    { key: 'sch-kol', pos: [RX1, 8.2, 0.3], text: 'sesji na tydzień', style: 'muted', anchor: 'right' },
  );
  return [{ kind: 'blocks', id: 'strumienie', shape: 'box', items }, { kind: 'labels', id: 'strumienie-podpisy', items: labels }];
}

/** Klocki próby tygodnia: Tunel (`accent`) i pozostałe; wysokość = waga albo równa (bez wag). */
export interface WeightLook { grow: number; weighted: boolean; rate: number; oversample: boolean }
/** Klocki próby tygodnia: Tunel (`accent`) i pozostałe; wysokość = waga (pozostałe sięgają hMax) albo równa (bez wag). */
export function weightActors(w: WeightLook, base: number, x0: number, x1: number, hMax: number, id = 'wagi'): ActorSpec[] {
  const s = weekSample(w.rate, w.oversample), k = tunnelBlocks(s.raw), dx = (x1 - x0) / BLOCKS, items: BlockItem[] = [];
  for (let i = 0; i < BLOCKS; i++) {
    const t = blockIsTunnel(i, k), rel = w.weighted ? (t ? s.wTunnel / s.wCommon : 1) : 0.3;
    const h = Math.max(0.001, rel * hMax * w.grow);
    items.push({ key: `k${i}`, pos: [x0 + dx * (i + 0.5), base + h / 2, 0], size: [dx * 0.78, h, 0.2], color: t ? 'accent' : 'blueSoft', opacity: w.grow > 0 ? 1 : 0,
      tags: [t ? 'tunel' : 'reszta'], info: t ? `sesja z awarią w Tunelu (waga ${fmtNum(s.wTunnel, 1)})` : `pozostała sesja (waga ${fmtNum(s.wCommon, 1)})` });
  }
  return [
    { kind: 'blocks', id: `${id}-klocki`, shape: 'box', items },
    { kind: 'lines', id: `${id}-podstawa`, series: [{ key: 'b', points: [[x0, base, 0.1], [x1, base, 0.1]], color: 'ink', width: 1.5, opacity: w.grow > 0 ? 1 : 0 }] },
  ];
}
export const shareText = (x: number): string => `${fmtFixed(x * 100, 1)}%`;
function weightLabels(look: Look): LabelItem[] {
  const op = look.grow > 0 ? 1 : 0, s = weekSample(look.design.rate, look.design.tunnel100);
  const biased = Math.abs(s.raw - s.weighted) > 1e-9;
  return [
    { key: 'w-tytul', pos: [7, 2.3, 0.3], text: look.weighted ? 'próba tygodnia: wysokość = waga' : 'próba tygodnia: każda sesja raz', style: 'title', opacity: op },
    { key: 'w-bez', pos: [RX0, -3.45, 0.3], text: `bez wag ${shareText(s.raw)}`, style: 'value', color: biased ? 'orange' : 'blue', anchor: 'left', opacity: op },
    { key: 'w-z', pos: [RX1, -3.45, 0.3], text: `z wagami ${shareText(s.weighted)}`, style: 'value', color: 'blue', anchor: 'right', opacity: look.weighted ? op : 0 },
  ];
}

// ───────────── wykres kontroli ─────────────
const CX0 = -7.8, CX1 = 0.8, AX = -8.4, CNT: [number, number] = [-5.5, -2.9], SHR: [number, number] = [-9.4, -7.3], WEEK_AXIS = -9.75;
function dom(vals: number[]): [number, number] {
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max(1e-9, (hi - lo) * 0.15);
  return [lo - pad, hi + pad];
}
export interface ChartData { weeks: readonly Week[]; rate: number }
export function chartActors(c: ChartData, op: number): { actors: ActorSpec[]; labels: LabelItem[] } {
  const K = c.weeks.length, dx = (CX1 - CX0) / Math.max(K, 1), x = (k: number): number => CX0 + dx * (k + 0.5);
  const [cl, ch] = countBand(c.rate);
  const shares = c.weeks.map((w) => (100 * w.inNew) / Math.max(w.n, 1));
  const sBands = c.weeks.map((w) => shareBand(w.n).map((v) => v * 100) as [number, number]);
  const dC = dom([cl, ch, ...c.weeks.map((w) => w.n)]), dS = dom([...sBands.flat(), ...shares]);
  const y = ([a, b]: [number, number], [lo, hi]: [number, number]) => (v: number): number => a + ((v - lo) / (hi - lo)) * (b - a);
  const yC = y(CNT, dC), yS = y(SHR, dS);
  const band: BlockItem[] = [], pts: BlockItem[] = [];
  c.weeks.forEach((w, k) => {
    const cOk = !countCheck([w], c.rate).alarm, sOk = !compositionCheck([w]).alarm, [sl, sh] = sBands[k];
    band.push({ key: `bc${k}`, pos: [x(k), (yC(cl) + yC(ch)) / 2, -0.2], size: [dx * 0.8, yC(ch) - yC(cl), 0.02], color: 'blueSoft', opacity: op * 0.5 });
    band.push({ key: `bs${k}`, pos: [x(k), (yS(sl) + yS(sh)) / 2, -0.2], size: [dx * 0.8, yS(sh) - yS(sl), 0.02], color: 'blueSoft', opacity: op * 0.5 });
    pts.push({ key: `pc${k}`, pos: [x(k), yC(w.n), 0.1], size: 0.3, color: cOk ? 'blue' : 'orange', opacity: op, tags: [cOk ? 'zgodne' : 'odchylenie'], info: `tydzień ${k + 1}: ${fmtInt(w.n)} graczy w próbie` });
    pts.push({ key: `ps${k}`, pos: [x(k), yS(shares[k]), 0.1], size: 0.3, color: sOk ? 'blue' : 'orange', opacity: op, tags: [sOk ? 'zgodne' : 'odchylenie'], info: `tydzień ${k + 1}: nowi ${fmtFixed(shares[k], 1)}% próby` });
  });
  const wTicks = c.weeks.map((_, k) => ({ t: (k + 0.5) / K, label: `${k + 1}` }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-liczba', from: [AX, CNT[0], 0], to: [AX, CNT[1], 0], ticks: axisTicks(dC, 2, fmtInt), tickDir: [-1, 0, 0], title: 'graczy w próbie', opacity: op },
    { kind: 'axis', id: 'os-udzial', from: [AX, SHR[0], 0], to: [AX, SHR[1], 0], ticks: axisTicks(dS, 2, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'nowi w próbie [%]', opacity: op },
    { kind: 'axis', id: 'os-tydzien', from: [CX0, WEEK_AXIS, 0], to: [CX1, WEEK_AXIS, 0], ticks: wTicks, opacity: op },
    { kind: 'blocks', id: 'pas', shape: 'box', items: band },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: pts },
  ];
  const labels: LabelItem[] = [{ key: 'tydzien', pos: [CX1 + 0.2, WEEK_AXIS, 0.3], text: 'tydzień', style: 'muted', anchor: 'left', opacity: op }];
  return { actors, labels };
}
export const checkColor = (c: Check): Color => (c.alarm ? 'orange' : 'blue');
function checkLabels(c: ChartData, op: number): LabelItem[] {
  const K = c.weeks.length, w1 = c.weeks.slice(0, 1), cc1 = countCheck(w1, c.rate), sc1 = compositionCheck(w1);
  const ccK = countCheck(c.weeks, c.rate), scK = compositionCheck(c.weeks);
  const span = K > 1 ? `tygodnie 1–${K}` : 'tydzień 1';
  const items: LabelItem[] = [
    { key: 'k-tytul', pos: [7, -4.6, 0.3], text: 'sprawdziany (w tym losowaniu)', style: 'title', opacity: op },
    { key: 'k-c1', pos: [RX0 - 0.1, -5.5, 0.3], text: `tydzień 1, liczebność: ${pEq(cc1.p)}`, style: 'normal', color: checkColor(cc1), anchor: 'left', opacity: op },
    { key: 'k-s1', pos: [RX0 - 0.1, -6.3, 0.3], text: `tydzień 1, skład: ${pEq(sc1.p)}`, style: 'normal', color: checkColor(sc1), anchor: 'left', opacity: op },
    { key: 'k-pas', pos: [RX0 - 0.1, -8.9, 0.3], text: `pas: brak alarmu (p ≥ ${fmtNum(ALPHA, 2)})`, style: 'muted', anchor: 'left', opacity: op },
  ];
  if (K > 1) items.push(
    { key: 'k-cK', pos: [RX0 - 0.1, -7.2, 0.3], text: `${span}, liczebność: ${pEq(ccK.p)}`, style: 'normal', color: checkColor(ccK), anchor: 'left', opacity: op },
    { key: 'k-sK', pos: [RX0 - 0.1, -8.0, 0.3], text: `${span}, skład: ${pEq(scK.p)}`, style: 'normal', color: checkColor(scK), anchor: 'left', opacity: op },
  );
  return items;
}

/** Główna scena kroków i piaskownicy. */
export function mainScene(look: Look, caption: string): SceneSpec {
  const chart = chartActors({ weeks: look.weeks, rate: look.design.rate }, look.chart);
  const labels: LabelItem[] = [
    ...(look.stage >= 0 ? stageLabels(look.stage) : []),
    ...weightLabels(look), ...chart.labels, ...checkLabels({ weeks: look.weeks, rate: look.design.rate }, look.chart),
  ];
  const actors: ActorSpec[] = [
    ...tableActors(look), ...streamActors(look),
    ...weightActors({ grow: look.grow, weighted: look.weighted, rate: look.design.rate, oversample: look.design.tunnel100 }, -2.9, RX0, RX1, 4.0),
    ...chart.actors,
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, caption };
}

// ───────────── kadry pułapek i zadań ─────────────
/** Pułapka 1: tygodniowe p99 z próby (`orange`) i z liczników 100% (`blue`), prawda modelu przerywana. */
export function p99Scene(weeks: readonly { sample: number; full: number }[], total: number, caption: string): SceneSpec {
  const x0 = -5.4, x1 = 6.0, y0 = -3.6, y1 = 3.4, n = Math.max(total, 1);
  const vals = weeks.flatMap((w) => [w.sample, w.full]);
  const d: [number, number] = [Math.min(P99 - 1.5, ...vals), Math.max(P99 + 1.5, ...vals)];
  const x = (k: number): number => x0 + ((x1 - x0) * (k + 0.5)) / n, y = (v: number): number => y0 + ((v - d[0]) / (d[1] - d[0])) * (y1 - y0);
  const pts: BlockItem[] = [];
  weeks.forEach((w, k) => {
    pts.push({ key: `s${k}`, pos: [x(k), y(w.sample), 0.1], size: 0.26, color: 'orange', tags: ['proba'], info: `tydzień ${k + 1}, próba ${fmtPct(BASE_RATE)}: ${fmtFixed(w.sample, 2)} s` });
    pts.push({ key: `f${k}`, pos: [x(k), y(w.full), 0.15], size: 0.26, color: 'blue', tags: ['liczniki'], info: `tydzień ${k + 1}, liczniki 100%: ${fmtFixed(w.full, 2)} s` });
  });
  const ticks = Array.from({ length: n }, (_, k) => ({ t: (k + 0.5) / n, label: (k + 1) % 5 === 0 || k === 0 ? `${k + 1}` : undefined }));
  return {
    camera: CAM_SMALL, caption,
    actors: [
      { kind: 'axis', id: 'os-y', from: [x0 - 0.4, y0, 0], to: [x0 - 0.4, y1, 0], ticks: axisTicks(d, 4, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'p99 ładowania [s]' },
      { kind: 'axis', id: 'os-x', from: [x0, y0 - 0.3, 0], to: [x1, y0 - 0.3, 0], ticks },
      { kind: 'lines', id: 'linie', series: [
        { key: 'prawda', points: [[x0, y(P99), 0.05], [x1, y(P99), 0.05]], color: 'muted', width: 2, dashed: true },
        { key: 'gora', points: [[x0, y(P99 + rowOf('p99').req), 0.05], [x1, y(P99 + rowOf('p99').req), 0.05]], color: 'accent', width: 1.5 },
        { key: 'dol', points: [[x0, y(P99 - rowOf('p99').req), 0.05], [x1, y(P99 - rowOf('p99').req), 0.05]], color: 'accent', width: 1.5 },
      ] },
      { kind: 'blocks', id: 'punkty', shape: 'sphere', items: pts },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'prawda', pos: [x1 + 0.1, y(P99), 0.3], text: 'model', style: 'muted', anchor: 'left' },
        { key: 'wymog', pos: [x1 + 0.1, y(P99 + rowOf('p99').req), 0.3], text: reqText('p99', rowOf('p99').req), style: 'muted', color: 'accent', anchor: 'left' },
        { key: 'tydzien', pos: [x1 + 0.1, y0 - 0.3, 0.3], text: 'tydzień', style: 'muted', anchor: 'left' },
      ] },
    ],
  };
}

/** Pułapka 2: klocki próby bez wag i z wagami. */
export function weightsScene(weighted: boolean, caption: string): SceneSpec {
  return {
    camera: CAM_SMALL, caption,
    actors: [
      ...weightActors({ grow: 1, weighted, rate: BASE_RATE, oversample: true }, -3.2, -6.5, 6.5, 5.2, 'pw'),
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'tytul', pos: [0, 3.6, 0.3], text: weighted ? 'wysokość = waga' : 'każda sesja liczy się raz', style: 'title' },
        { key: 'udzial', pos: [0, -4.1, 0.3], text: `udział awarii w Tunelu: ${shareText(weighted ? SHARE_W : SHARE_RAW)}`, style: 'value', color: weighted ? 'blue' : 'orange' },
      ] },
    ],
  };
}

/** Pułapka 3: statystyki chi-kwadrat obu sprawdzianów wobec progu 0,01. */
export function checksScene(count: Check, comp: Check, crit: number, caption: string): SceneSpec {
  const x0 = -4.2, x1 = 6.6, maxV = Math.max(crit * 1.6, count.statistic, comp.statistic), k = (x1 - x0) / maxV;
  const bar = (key: string, c: Check, y: number): BlockItem => {
    const w = Math.max(0.001, c.statistic * k);
    return { key, pos: [x0 + w / 2, y, 0], size: [w, 0.9, 0.2], color: checkColor(c), info: `chi-kwadrat ${fmtFixed(c.statistic, 2)}` };
  };
  const xc = x0 + crit * k;
  return {
    camera: CAM_SMALL, caption,
    actors: [
      { kind: 'blocks', id: 'slupki', shape: 'box', items: [bar('liczebnosc', count, 1.2), bar('sklad', comp, -1.6)] },
      { kind: 'lines', id: 'prog', series: [{ key: 'prog', points: [[xc, -2.7, 0.2], [xc, 2.4, 0.2]], color: 'accent', width: 3 }] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'n-l', pos: [x0 - 0.15, 1.2, 0.3], text: 'liczebność', style: 'normal', anchor: 'right' },
        { key: 'n-s', pos: [x0 - 0.15, -1.6, 0.3], text: 'skład', style: 'normal', anchor: 'right' },
        { key: 'v-l', pos: [x0, 0.35, 0.3], text: `chi-kwadrat ${fmtFixed(count.statistic, 2)}, ${pEq(count.p)}`, style: 'value', color: checkColor(count), anchor: 'left' },
        { key: 'v-s', pos: [x0, -2.45, 0.3], text: `chi-kwadrat ${fmtFixed(comp.statistic, 2)}, ${pEq(comp.p)}`, style: 'value', color: checkColor(comp), anchor: 'left' },
        { key: 'prog', pos: [xc, 2.9, 0.3], text: `próg alarmu (p = ${fmtNum(ALPHA, 2)})`, style: 'muted', color: 'accent' },
      ] },
    ],
  };
}

/** Zadanie 3: sama tablica wymagań przy 5% sesji, bez kolumny „potrzeba”. */
export function taskTableScene(d: Design, caption: string): SceneSpec {
  return { camera: CAM_TASK, actors: tableActors({ design: d, rows: 1, bars: 1, needs: false }, 'zt'), caption };
}
