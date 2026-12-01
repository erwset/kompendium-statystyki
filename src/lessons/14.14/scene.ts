/**
 * 14.14 — sceny: ścieżka współczynników (oś pozioma: siła kary λ w skali logarytmicznej, malejąca w prawo; pionowa:
 * współczynnik na 1 odchylenie cechy), pod nią błąd walidacji krzyżowej, tabela w pasie u dołu.
 * Układ wysoki (kroki, piaskownica) i szeroki (pułapki, zadania: sama ścieżka).
 */
import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Color, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import type { Penalty } from '../../stats/predict';
import { EPS, GRID, labelOf, kindOf, lambdaAt, pathOf, type Cv, type PathPoint, type Study } from './model';

export interface Layout { cam: CameraSpec; x0: number; x1: number; pTop: number; pBot: number; cTop: number; cBot: number; titleY: number; cTitleY: number; xTitleY: number; labelX: number }
export const TALL: Layout = {
  cam: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 22, viewWidth: 24 },
  x0: -8.2, x1: 5, pTop: 9.9, pBot: 4.6, cTop: 3.1, cBot: 0.3, titleY: 10.65, cTitleY: 3.75, xTitleY: -1.3, labelX: 5.25,
};
export const WIDE_CV: Layout = {
  cam: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 19 },
  x0: -7.5, x1: 3.2, pTop: 5.7, pBot: 1.3, cTop: -1.5, cBot: -4.6, titleY: 6.4, cTitleY: -0.6, xTitleY: -6.2, labelX: 3.45,
};
export const WIDE: Layout = {
  cam: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 19 },
  x0: -7.5, x1: 3.2, pTop: 4.9, pBot: -3.7, cTop: 0, cBot: 0, titleY: 6.2, cTitleY: 0, xTitleY: -5.6, labelX: 3.45,
};

export const fLam = (x: number): string => fmtFixed(x, 4);
export const fCoef = (x: number): string => (Math.abs(x) <= EPS ? '0' : fmtSigned(x, 3));
export const fLoss = (x: number): string => fmtFixed(x, 4);

const STYLE: Record<string, { color: Color; dashed?: boolean; width?: number }> = {
  sesja: { color: 'blue', width: 3 }, slaby: { color: 'blue', dashed: true, width: 3 }, platacy: { color: 'blueSoft', width: 3 },
  arena: { color: 'orange', width: 3 }, mecze: { color: 'orangeSoft', width: 3 }, teleporty: { color: 'orange', dashed: true, width: 3 }, hol: { color: 'orangeSoft', dashed: true, width: 3 },
};
export const styleOf = (id: string): { color: Color; dashed?: boolean; width?: number } => STYLE[id] ?? { color: 'muted', width: 1.5 };

/** Podpisy przy końcach linii: od góry w dół, odstęp co najmniej `gap`, w granicach [lo, hi]. */
export function spread(ys: readonly number[], gap: number, lo: number, hi: number): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[b] - ys[a]);
  const out = new Array<number>(ys.length);
  let prev = Infinity;
  order.forEach((i) => { prev = Math.min(ys[i], prev - gap, hi); out[i] = prev; });
  const shift = Math.max(0, lo - Math.min(...out));
  return out.map((v) => v + shift);
}

export interface PathSpec {
  study: Study;
  layout: Layout;
  penalty: Penalty;
  /** Bieżąca kara (ułamkowy numer na siatce); uchwyt rysowany pionową linią. */
  idx: number;
  /** Do którego numeru siatki ścieżka jest narysowana (ułamkowo); < 0 = ścieżki nie ma, są tylko kropki „bez kary”. */
  reveal: number;
  cv?: Cv;
  table?: OverlaySpec;
  caption: string;
  /** Cechy rysowane grubiej. */
  focus?: string[];
  handle?: boolean;
}

/** Zakres pionowy ścieżki: z ścieżki lasso, modelu bez kary i zera. */
export function yRange(s: Study): [number, number] {
  let lo = 0, hi = 0;
  for (const p of [...s.lasso, s.free]) for (const v of p.disp) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const pad = Math.max(0.05, (hi - lo) * 0.08);
  return [lo - pad, hi + pad];
}

const point = (a: PathPoint[], k: number, j: number): number => a[k].disp[j];
/** Wartość linii dla ułamkowego numeru siatki. */
function valueAt(a: PathPoint[], j: number, r: number): number {
  const k = Math.min(a.length - 1, Math.max(0, Math.floor(r))), f = Math.min(1, r - k);
  return k + 1 < a.length ? point(a, k, j) + (point(a, k + 1, j) - point(a, k, j)) * f : point(a, k, j);
}

export function pathScene(c: PathSpec): SceneSpec {
  const L = c.layout, s = c.study, d = s.data, path = pathOf(s, c.penalty);
  const X = (k: number): number => L.x0 + ((L.x1 - L.x0) * k) / (GRID - 1);
  const [ymin, ymax] = yRange(s);
  const Y = (v: number): number => L.pBot + ((Math.min(ymax, Math.max(ymin, v)) - ymin) / (ymax - ymin)) * (L.pTop - L.pBot);
  const wide = L !== TALL, hasCv = c.cv !== undefined;
  const lamTicks = [0, 1, 2, 3].map((q) => ({ t: q / 3, label: fLam(lambdaAt(s, (q / 3) * (GRID - 1))) }));
  const plain = lamTicks.map((t) => ({ t: t.t }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [L.x0, L.pBot, 0], to: [L.x0, L.pTop, 0], ticks: axisTicks([ymin, ymax], 4, (v) => fmtNum(v, 2)), tickDir: [-1, 0, 0], grid: { dir: [1, 0, 0], length: L.x1 - L.x0 } },
    { kind: 'axis', id: 'os-x', from: [L.x0, L.pBot, 0], to: [L.x1, L.pBot, 0], ticks: !hasCv ? lamTicks : plain, tickDir: [0, -1, 0] },
    { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[L.x0, Y(0), 0.02], [L.x1, Y(0), 0.02]], color: 'ink', width: 1.5, opacity: 0.6 }] },
  ];
  // linie współczynników (zawsze GRID punktów; dalej niż „reveal” stoją w miejscu)
  const shownIdx = d.ids.map((_, j) => j);
  const series: LineSeries[] = shownIdx.map((j) => {
    const id = d.ids[j], st = styleOf(id), r = Math.max(0, c.reveal);
    const pts: Vec3[] = Array.from({ length: GRID }, (_, k) => [X(Math.min(k, r)), Y(valueAt(path, j, Math.min(k, r))), 0.1]);
    return { key: id, points: pts, color: st.color, width: c.focus?.includes(id) ? (st.width ?? 2) + 2 : st.width, dashed: st.dashed, opacity: c.reveal < 0 ? 0 : kindOf(id) === 'noise' && !(id in STYLE) ? 0.6 : 1, tags: [id] };
  });
  actors.push({ kind: 'lines', id: 'sciezki', series });
  // kropki: model bez kary na prawym brzegu
  actors.push({ kind: 'blocks', id: 'bez-kary', shape: 'sphere', items: shownIdx.map((j) => {
    const id = d.ids[j];
    return { key: id, pos: [L.x1, Y(s.free.disp[j]), 0.2], size: 0.34, color: styleOf(id).color, opacity: c.reveal === -1 ? 1 : 0, tags: [id], info: `${labelOf(id)} bez kary: ${fCoef(s.free.disp[j])}` };
  }) });
  // podpisy przy prawym końcu: siedem nazwanych cech, reszta szumu jednym podpisem
  const named = shownIdx.filter((j) => d.ids[j] in STYLE);
  const extra = shownIdx.filter((j) => !(d.ids[j] in STYLE));
  const endVal = (j: number): number => (c.reveal < 0 ? s.free.disp[j] : valueAt(path, j, Math.max(0, c.reveal)));
  const ends = [...named.map((j) => Y(endVal(j))), ...(extra.length ? [Y(extra.reduce((a, j) => a + endVal(j), 0) / extra.length)] : [])];
  const ys = spread(ends, wide ? 0.55 : 0.62, L.pBot, L.pTop);
  const names = [...named.map((j) => labelOf(d.ids[j])), ...(extra.length ? [`szum ×${fmtInt(extra.length)}`] : [])];
  const items: LabelItem[] = names.map((text, i) => ({ key: `n${i}`, pos: [L.labelX, ys[i], 0.3], text, style: 'muted', anchor: 'left', color: i < named.length ? styleOf(d.ids[named[i]]).color : 'muted', tags: i < named.length ? [d.ids[named[i]]] : undefined, opacity: c.reveal < -1.5 ? 0 : 1 }));
  items.push({ key: 'tytul', pos: [L.x0 - 0.1, L.titleY, 0], text: 'współczynnik (na 1 odchylenie cechy)', style: 'muted', anchor: 'left', keepLit: true });
  if (wide && !hasCv) items.push({ key: 'xtytul', pos: [(L.x0 + L.x1) / 2, L.xTitleY, 0], text: 'siła kary λ: największa po lewej, maleje w prawo', style: 'muted', anchor: 'center', keepLit: true });
  // uchwyt: bieżąca kara
  if (c.handle !== false) {
    const hx = X(Math.min(c.idx, GRID - 1));
    actors.push({ kind: 'lines', id: 'uchwyt', series: [{ key: 'u', points: [[hx, hasCv ? L.cBot : L.pBot, 0.3], [hx, L.pTop, 0.3]], color: 'accent', width: 2.5, tags: ['kara'] }] });
  }
  if (hasCv && c.cv) {
    const cv = c.cv, rows = cv.rows;
    const lo = Math.min(...rows.map((r) => r.mean - r.se)), hi = Math.max(...rows.map((r) => r.mean + r.se)), pad = (hi - lo) * 0.08;
    const CY = (v: number): number => L.cBot + ((v - (lo - pad)) / (hi - lo + 2 * pad)) * (L.cTop - L.cBot);
    const best = rows[cv.best], bound = best.mean + best.se;
    actors.push(
      { kind: 'axis', id: 'cv-y', from: [L.x0, L.cBot, 0], to: [L.x0, L.cTop, 0], ticks: axisTicks([lo - pad, hi + pad], 3, (v) => fmtFixed(v, 2)), tickDir: [-1, 0, 0], grid: { dir: [1, 0, 0], length: L.x1 - L.x0 } },
      { kind: 'axis', id: 'cv-x', from: [L.x0, L.cBot, 0], to: [L.x1, L.cBot, 0], ticks: lamTicks, tickDir: [0, -1, 0] },
      { kind: 'lines', id: 'cv-wasy', series: rows.map((r, k) => ({ key: `w${k}`, points: [[X(k), CY(r.mean - r.se), 0.1], [X(k), CY(r.mean + r.se), 0.1]] as Vec3[], color: 'blueSoft' as Color, width: 2, tags: ['cv'] })) },
      { kind: 'lines', id: 'cv-linia', series: [
        { key: 'm', points: rows.map((r, k) => [X(k), CY(r.mean), 0.15] as Vec3), color: 'blue', width: 3, tags: ['cv'] },
        { key: 'b', points: [[L.x0, CY(bound), 0.12], [L.x1, CY(bound), 0.12]], color: 'neutral', width: 1.5, dashed: true, tags: ['cv'] },
      ] },
      { kind: 'blocks', id: 'cv-znaczniki', shape: 'sphere', items: [
        { key: 'min', pos: [X(cv.best), CY(best.mean), 0.3], size: 0.42, color: 'orange', tags: ['cv'], info: `najmniejszy błąd walidacji: ${fLoss(best.mean)}, kara ${fLam(best.lambda)}` },
        { key: 'se', pos: [X(cv.oneSe), CY(rows[cv.oneSe].mean), 0.3], size: 0.42, color: 'ink', tags: ['cv'], info: `kara z reguły jednego błędu standardowego: ${fLam(rows[cv.oneSe].lambda)}` },
      ] },
    );
    items.push(
      { key: 'cvtytul', pos: [L.x0 - 0.1, L.cTitleY, 0], text: 'błąd na odłożonych częściach (strata logarytmiczna)', style: 'muted', anchor: 'left', keepLit: true },
      { key: 'xtytul', pos: [(L.x0 + L.x1) / 2, L.xTitleY, 0], text: 'siła kary λ: największa po lewej, maleje w prawo (skala log)', style: 'muted', anchor: 'center', keepLit: true },
      { key: 'minimum', pos: [X(cv.best), CY(best.mean) - 0.55, 0.3], text: 'minimum', style: 'muted', anchor: cv.best < 3 ? 'left' : 'center', color: 'orange' },
      { key: 'jedense', pos: [X(cv.oneSe), CY(rows[cv.oneSe].mean) + 0.5, 0.3], text: '1 błąd stand.', style: 'muted', anchor: cv.oneSe < 3 ? 'left' : 'center' },
    );
  } else if (!wide) {
    items.push({ key: 'xtytul', pos: [(L.x0 + L.x1) / 2, L.pBot - 1.5, 0], text: 'siła kary λ: największa po lewej, maleje w prawo (skala log)', style: 'muted', anchor: 'center', keepLit: true });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items });
  return { camera: L.cam, actors, overlays: c.table ? [c.table] : undefined, caption: c.caption };
}

export interface TableSpec {
  study: Study;
  penalty: Penalty;
  /** Kolumna „przy karze”: numer na siatce (ułamkowy) albo brak. */
  idx?: number;
  atTitle?: string;
  truth?: boolean;
}
/** Tabela: cecha — współczynnik bez kary — przy wybranej karze — prawda świata. Szum ponad pierwszą cechę to jeden wiersz zbiorczy. */
export function coefTable(t: TableSpec): OverlaySpec {
  const s = t.study, d = s.data, path = pathOf(s, t.penalty);
  const k = t.idx === undefined ? undefined : Math.min(path.length - 1, Math.max(0, Math.round(t.idx)));
  const columns = ['bez kary']; if (k !== undefined) columns.push(t.atTitle ?? `przy λ = ${fLam(path[k].lambda)}`); if (t.truth) columns.push('prawda świata');
  type Cell = { text: string; tag?: string; strong?: boolean };
  const nonzeroOf = (pen: ArrayLike<number>, js: number[]): number => js.filter((q) => Math.abs(pen[q]) > EPS).length;
  const cells = (js: number[]): Cell[] => {
    const one = js.length === 1, j = js[0], id = d.ids[j];
    const out: Cell[] = [{ text: one ? fCoef(s.free.disp[j]) : `${fmtInt(nonzeroOf(s.free.pen, js))} z ${fmtInt(js.length)} niezerowych`, tag: id }];
    if (k !== undefined) {
      const nz = nonzeroOf(path[k].pen, js);
      out.push({ text: one ? fCoef(path[k].disp[j]) : `${fmtInt(nz)} z ${fmtInt(js.length)} niezerowych`, tag: id, strong: nz === 0 });
    }
    if (t.truth) out.push({ text: one ? fCoef(d.truth[j]) : '0', tag: id });
    return out;
  };
  const named = d.ids.map((id, j) => ({ id, j })).filter((x) => x.id in STYLE), extra = d.ids.map((_, j) => j).filter((j) => !(d.ids[j] in STYLE));
  const order = ['sesja', 'arena', 'mecze', 'teleporty', 'hol', 'slaby', 'platacy'];
  const rows = order.flatMap((id) => { const x = named.find((q) => q.id === id); return x ? [{ header: labelOf(id), cells: cells([x.j]) }] : []; });
  if (extra.length) rows.push({ header: `szum ×${fmtInt(extra.length)}`, cells: cells(extra) });
  return { kind: 'table', id: 'wspolczynniki', placement: 'bottom', columns, rows };
}

/** Rachunek na jednej cesze (krok 3): słupki „bez kary / lasso / grzbietowa” dla dwóch cech. */
export interface CalcBar { id: string; group: number; slot: number; value: number; text: string }
export function calcScene(bars: readonly CalcBar[], names: readonly string[], caption: string, lam: string, table: OverlaySpec): SceneSpec {
  const L = TALL, slotX = (g: number, k: number): number => -6.4 + g * 6.8 + k * 2.2;
  const zeroY = 7.3, unit = 6.2; // wartość 1 = 6,2 jednostki sceny; sesja −0,60 sięga w dół o 3,7
  const slots = ['bez kary', 'lasso', 'grzbietowa'];
  const actors: ActorSpec[] = [
    { kind: 'lines', id: 'c-zero', series: [{ key: 'z', points: [[L.x0, zeroY, 0.02], [L.x1 + 0.4, zeroY, 0.02]], color: 'ink', width: 1.5, opacity: 0.6 }] },
    { kind: 'blocks', id: 'c-slupki', shape: 'box', items: bars.map((b) => {
      const h = Math.max(0.04, Math.abs(b.value) * unit), cy = zeroY + (b.value >= 0 ? h / 2 : -h / 2);
      return { key: b.id, pos: [slotX(b.group, b.slot), cy, 0], size: [1.6, h, 0.2], color: b.group === 0 ? 'blue' : 'orange', opacity: b.slot === 0 ? 0.45 : b.slot === 1 ? 1 : 0.75, tags: [b.id], info: `${names[b.group]}, ${slots[b.slot]}: ${b.text}` };
    }) },
  ];
  const labels: LabelItem[] = [];
  bars.forEach((b) => {
    const h = Math.abs(b.value) * unit, below = b.value < 0;
    labels.push({ key: `w-${b.id}`, pos: [slotX(b.group, b.slot), zeroY + (below ? -h - 0.45 : h + 0.45), 0.3], text: b.text, style: 'value', color: b.group === 0 ? 'blue' : 'orange' });
  });
  names.forEach((nm, g) => labels.push({ key: `g${g}`, pos: [slotX(g, 1), 10.4, 0], text: nm, style: 'title', anchor: 'center', keepLit: true }));
  [0, 1].forEach((g) => slots.forEach((sl, k) => labels.push({ key: `s${g}${k}`, pos: [slotX(g, k), 9.7, 0], text: sl, style: 'muted', anchor: 'center', keepLit: true })));
  labels.push({ key: 'kara', pos: [L.x0 + 0.1, 8.5, 0], text: `kara λ = ${lam}`, style: 'normal', anchor: 'left', keepLit: true });
  actors.push({ kind: 'labels', id: 'c-podpisy', items: labels });
  return { camera: L.cam, actors, overlays: [table], caption };
}

/** Mnoży przezroczystość wszystkich elementów obrazu (płynne gaszenie poprzedniego obrazu w klatkach animacji). */
export function fade(spec: SceneSpec, p: number): ActorSpec[] {
  return spec.actors.map((a): ActorSpec => {
    if (a.kind === 'blocks') return { ...a, items: a.items.map((i) => ({ ...i, opacity: (i.opacity ?? 1) * p })) };
    if (a.kind === 'lines') return { ...a, series: a.series.map((q) => ({ ...q, opacity: (q.opacity ?? 1) * p })) };
    if (a.kind === 'labels') return { ...a, items: a.items.map((i) => ({ ...i, opacity: (i.opacity ?? 1) * p })) };
    return { ...a, opacity: (a.opacity ?? 1) * p };
  });
}
