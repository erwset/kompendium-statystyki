/**
 * Lekcja 9.2 — budowa obrazu. Dwa płaskie panele jeden nad drugim, wspólna oś x:
 *   górny — wykres punktowy (kulki `blue`), model `orange`, linia średniej `muted` („model bez x”);
 *   dolny — pasek „było / zostało” (kroki 2–5) albo wykres reszt z linią zera `ink` (od kroku 6).
 * Kwadraty odstępów (tylko pięć sesji): od średniej — obrys `neutral`, od prostej — wypełnienie `orangeSoft`.
 * Wszystko sterowane jednym opisem `Look` z wagami 0…1, więc klatki animacji to ten sam rysunek z innymi wagami.
 */
import { lerp } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { mean } from '../../stats/describe';
import { arenaTruth, predictAt, round, type Data, type Fit } from './model';

// ───────────────────────────── teksty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** R²: pięć sesji dokładnie (0,7225), pozostałe dane — dwa miejsca. */
export const r2Text = (r2: number, exact = false): string => (exact ? fmtNum(r2, 4) : fmtFixed(r2, 2));
/** Sumy kwadratów: pięć sesji dokładnie, pozostałe dane — jedno miejsce. */
export const ssText = (v: number, exact = false): string => (exact ? fmtNum(v, 4) : fmtFixed(v, 1));
/** Odchylenia (y i reszt) w ms — zawsze dwa miejsca. */
export const sdText = (v: number): string => fmtFixed(v, 2);
/** Odchylenie reszt liczone z POKAZANEJ sumy kwadratów reszt (jedno miejsce) — wzór i odczyty dają tę samą liczbę. */
export const shownResSd = (fit: Fit): number => Math.sqrt(round(fit.rss, 1) / fit.n);
/** R² liczone z POKAZANYCH sum kwadratów (jedno miejsce). */
export const shownR2 = (fit: Fit): number => 1 - round(fit.rss, 1) / round(fit.tss, 1);

// ───────────────────────────── układ ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const X0 = -6.2, X1 = 9.8, YAX = -7.0;
export const TOP: [number, number] = [2.4, 8.6];
export const BOT: [number, number] = [-8.6, -1.9];
const BAR_Y = -4.4, BAR_H = 0.8;
const CURVE_PTS = 41;

export type Kind = 'piec' | 'para' | 'arena' | 'daleko';
export interface Frame {
  xd: [number, number];
  yd: [number, number];
  rd: [number, number];
  xTitle: string;
  ball: number;
}
const X_OBJ = 'obiekty w kadrze (setki)', X_AV = 'liczba awatarów';

/** Zakres symetryczny wokół zera z listy okrągłych wartości. */
export function resDomain(res: readonly number[]): [number, number] {
  const m = Math.max(...res.map(Math.abs)) * 1.08;
  const b = [0.5, 1, 2, 3, 5, 8, 10, 15, 20, 30, 50].find((v) => v >= m) ?? Math.ceil(m);
  return [-b, b];
}
function yDomain(ys: readonly number[], step: number): [number, number] {
  return [Math.floor(Math.min(...ys) / step) * step, Math.ceil(Math.max(...ys) / step) * step];
}
export function frameOf(kind: Kind, d: Data, residuals: readonly number[]): Frame {
  if (kind === 'piec') return { xd: [0, 10], yd: [12, 24], rd: [-3, 3], xTitle: X_OBJ, ball: 0.36 };
  if (kind === 'para') return { xd: [0, 10], yd: yDomain(d.y, 5), rd: resDomain(residuals), xTitle: X_OBJ, ball: 0.15 };
  if (kind === 'arena') return { xd: [0, 65], yd: [5, Math.max(30, yDomain(d.y, 5)[1])], rd: resDomain(residuals), xTitle: X_AV, ball: 0.3 };
  return { xd: [0, 85], yd: [5, 40], rd: resDomain(residuals), xTitle: X_AV, ball: 0.3 };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const px = (f: Frame, x: number): number => X0 + clamp((x - f.xd[0]) / (f.xd[1] - f.xd[0]), 0, 1) * (X1 - X0);
export const py = (f: Frame, y: number): number => TOP[0] + clamp((y - f.yd[0]) / (f.yd[1] - f.yd[0]), 0, 1) * (TOP[1] - TOP[0]);
export const pr = (f: Frame, r: number): number => BOT[0] + clamp((r - f.rd[0]) / (f.rd[1] - f.rd[0]), 0, 1) * (BOT[1] - BOT[0]);
/** Jednostki sceny na 1 ms w górnym panelu (do boków kwadratów). */
const unitPerMs = (f: Frame): number => (TOP[1] - TOP[0]) / (f.yd[1] - f.yd[0]);

const tickFmt = (lo: number, hi: number): ((v: number) => string) => (hi - lo <= 4 ? (v: number) => fmtNum(v, 1) : (v: number) => fmtInt(v));

// ───────────────────────────── opis obrazu ─────────────────────────────

export interface Look {
  kind: Kind;
  data: Data;
  fit: Fit;
  /** Model narysowany w górnym panelu: prosta albo krzywa z awatary². */
  quad: boolean;
  /** Prosta (bez awatary²) przygaszona jako poprzedni model, gdy pokazujemy krzywą. */
  prior?: Fit;
  /** Kolumny szumu: model nie jest linią — pokazujemy przewidywania jako małe kropki. */
  scatterFit?: boolean;
  model: number;
  meanLine: number;
  /** Odcinki reszt w górnym panelu i ich podpisy (pięć sesji). */
  segments: number;
  /** Kwadraty od średniej (obrys), wzrost 0…1. */
  tssSquares: number;
  /** Kwadraty wypełnione: 0 — jeszcze przy średniej (rozmiar całkowity), 1 — przy prostej (rozmiar reszty); null — brak. */
  rssShrink: number | null;
  /** Pasek: krycie, długość całości (0…1), część pomarańczowa jako ułamek (1 = cały pasek). */
  bar: number;
  barGrow: number;
  barOrange: number;
  barR2: boolean;
  /** Pas ± odchylenie reszt wokół prostej. */
  band: number;
  /** Panel reszt: krycie osi i położenie kulek (0 — w górze, 1 — na wysokości reszty). */
  resid: number;
  drop: number;
  /** Krok 8: przedłużenie prostej i prawda generatora do 80 awatarów. */
  far?: { x: number; line: number; truth: number };
  /** Prawda generatora Areny w panelu reszt: łuk, którego prosta nie może złapać (pułapka 1). */
  truthArc?: boolean;
  caption: string;
  emphasize?: string[];
}

export const baseLook = (kind: Kind, data: Data, fit: Fit, caption: string): Look => ({
  kind, data, fit, quad: false, model: 1, meanLine: 0, segments: 0, tssSquares: 0, rssShrink: null,
  bar: 0, barGrow: 1, barOrange: 1, barR2: false, band: 0, resid: 0, drop: 0, caption,
});

function curve(f: Frame, fit: Fit, quad: boolean, lo: number, hi: number, shift = 0): Vec3[] {
  return Array.from({ length: CURVE_PTS }, (_, i) => {
    const x = lo + ((hi - lo) * i) / (CURVE_PTS - 1);
    return [px(f, x), py(f, predictAt(fit, x, quad) + shift), 0.1];
  });
}

export function sceneOf(l: Look): SceneSpec {
  const { data: d, fit } = l;
  const f = frameOf(l.kind, d, fit.residuals);
  const xMin = Math.min(...d.x), xMax = Math.max(...d.x);
  const my = mean(d.y);
  const actors: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  // podpisy paska i panelu reszt nie są widoczne naraz (w animacji kroku 6 jedne gasną, zanim zapalą się drugie)
  const lb = clamp((l.bar - 0.5) * 2, 0, 1), lr = clamp((l.resid - 0.5) * 2, 0, 1);

  // osie górnego panelu
  actors.push(
    { kind: 'axis', id: 'os-y', from: [YAX, TOP[0], 0], to: [YAX, TOP[1], 0], ticks: axisTicks(f.yd, 4, tickFmt(f.yd[0], f.yd[1])), tickDir: [-1, 0, 0], title: 'czas klatki (ms)' },
    { kind: 'axis', id: 'os-x', from: [X0, TOP[0] - 0.45, 0], to: [X1, TOP[0] - 0.45, 0], ticks: axisTicks(f.xd, 6, fmtInt), title: f.xTitle },
  );

  // linia średniej („model bez x”)
  if (l.meanLine > 0) {
    actors.push({ kind: 'lines', id: 'srednia', series: [{ key: 'm', points: [[X0, py(f, my), 0.05], [X1, py(f, my), 0.05]], color: 'muted', width: 2, dashed: true, opacity: l.meanLine, tags: ['srednia'] }] });
    labels.push({ key: 'srednia', pos: [X1, py(f, my) - 0.35, 0.3], text: 'średnia: model bez x', style: 'muted', anchor: 'right', opacity: l.meanLine, tags: ['srednia'] });
  }

  // model
  if (l.model > 0) {
    const series: LineSeries[] = [];
    if (l.scatterFit) {
      actors.push({ kind: 'blocks', id: 'przewidywania', shape: 'sphere', items: d.x.map((x, i) => ({ key: `p${i}`, pos: [px(f, x), py(f, fit.fitted[i]), 0.15], size: [f.ball * 0.6, f.ball * 0.6, f.ball * 0.6], color: 'orange', opacity: l.model, tags: ['model'] })) });
    } else {
      series.push({ key: 'model', points: curve(f, fit, l.quad, xMin, xMax), color: 'orange', width: 3, opacity: l.model, tags: ['model'] });
    }
    if (l.prior) series.push({ key: 'prosta', points: curve(f, l.prior, false, xMin, xMax), color: 'orangeSoft', width: 2, opacity: l.model, tags: ['prosta'] });
    if (l.far) {
      series.push({ key: 'dalej', points: curve(f, fit, false, xMax, l.far.x), color: 'orange', width: 2, dashed: true, tags: ['model'] });
      const truth: Vec3[] = Array.from({ length: CURVE_PTS }, (_, i) => {
        const x = f.xd[0] + 2 + ((l.far!.x - f.xd[0] - 2) * i) / (CURVE_PTS - 1);
        return [px(f, x), py(f, arenaTruth(x)), 0.08];
      });
      series.push({ key: 'prawda', points: truth, color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
      const xf = px(f, l.far.x);
      actors.push({ kind: 'blocks', id: 'daleko', shape: 'sphere', items: [
        { key: 'prosta', pos: [xf, py(f, l.far.line), 0.3], size: [0.34, 0.34, 0.34], color: 'accent', tags: ['model'], info: `prosta przy ${fmtInt(l.far.x)} awatarach` },
        { key: 'prawda', pos: [xf, py(f, l.far.truth), 0.3], size: [0.34, 0.34, 0.34], color: 'accent', tags: ['prawda'], info: `prawda generatora przy ${fmtInt(l.far.x)} awatarach` },
      ] });
      labels.push(
        { key: 'daleko-prosta', pos: [xf - 0.3, py(f, l.far.line) - 0.1, 0.3], text: `prosta: ${fmtFixed(l.far.line, 1)} ms`, style: 'value', color: 'orange', anchor: 'right', tags: ['model'] },
        { key: 'daleko-prawda', pos: [xf - 0.3, py(f, l.far.truth) + 0.1, 0.3], text: `prawda: ${fmtFixed(l.far.truth, 1)} ms (tylko w symulacji)`, style: 'normal', color: 'ink', anchor: 'right', tags: ['prawda'] },
      );
    }
    if (series.length > 0) actors.push({ kind: 'lines', id: 'model', series });
  }

  // kwadraty (pięć sesji)
  const k = unitPerMs(f);
  if (l.tssSquares > 0) {
    actors.push({ kind: 'lines', id: 'kwadraty-calosc', series: d.x.map((x, i) => {
      const dev = d.y[i] - my, s = Math.max(Math.abs(dev) * k * l.tssSquares, 0.001);
      const x0 = px(f, x), y0 = py(f, my), y1 = y0 + Math.sign(dev || 1) * s;
      return { key: `k${i}`, points: [[x0, y0, 0], [x0 + s, y0, 0], [x0 + s, y1, 0], [x0, y1, 0], [x0, y0, 0]] as Vec3[], color: 'neutral', width: 2, tags: ['calosc'] };
    }) });
  }
  if (l.rssShrink !== null) {
    const t = l.rssShrink;
    actors.push({ kind: 'blocks', id: 'kwadraty-reszt', shape: 'box', items: d.x.map((x, i): BlockItem => {
      const from = d.y[i] - my, to = fit.residuals[i];
      const ref = lerp(my, fit.fitted[i], t), dev = lerp(from, to, t);
      const s = Math.max(Math.abs(dev) * k, 0.001), sgn = Math.sign(dev || 1);
      const yc = py(f, ref) + (sgn * s) / 2;
      return { key: `q${i}`, pos: [px(f, x) + s / 2, yc, -0.05], size: [s, s, 0.02], color: 'orangeSoft', opacity: 0.85, tags: ['zostalo'] };
    }) });
  }

  // odcinki reszt
  if (l.segments > 0) {
    actors.push({ kind: 'lines', id: 'odcinki', series: d.x.map((x, i) => ({ key: `r${i}`, points: [[px(f, x), py(f, fit.fitted[i]), 0.12], [px(f, x), py(f, d.y[i]), 0.12]] as Vec3[], color: 'orange', width: 2, opacity: l.segments, tags: ['reszta'] })) });
    d.x.forEach((x, i) => labels.push({ key: `r${i}`, pos: [px(f, x) + 0.2, py(f, (d.y[i] + fit.fitted[i]) / 2), 0.3], text: fmtSigned(fit.residuals[i], 2), style: 'normal', color: 'orange', anchor: 'left', opacity: l.segments, tags: ['reszta'] }));
  }

  // pas ± odchylenie reszt
  if (l.band > 0) {
    const s = fit.sdRes;
    const shifted = (sgn: number): Vec3[] => curve(f, fit, false, xMin, xMax, sgn * s);
    actors.push({ kind: 'lines', id: 'pas', series: [
      { key: 'gora', points: shifted(1), color: 'orange', width: 2, dashed: true, opacity: l.band, tags: ['odchylenie'] },
      { key: 'dol', points: shifted(-1), color: 'orange', width: 2, dashed: true, opacity: l.band, tags: ['odchylenie'] },
    ] });
  }

  // kulki: od kroku z panelem reszt spadają; w górze zostaje ich ślad
  const up = (i: number): Vec3 => [px(f, d.x[i]), py(f, d.y[i]), 0.2];
  const down = (i: number): Vec3 => [px(f, d.x[i]), pr(f, fit.residuals[i]), 0.2];
  const b = f.ball;
  if (l.resid > 0) {
    actors.push({ kind: 'blocks', id: 'slady', shape: 'sphere', items: d.x.map((_, i) => ({ key: `s${i}`, pos: up(i), size: [b, b, b], color: 'blue', opacity: l.kind === 'para' ? 0.35 * l.resid : l.resid, tags: ['sesja'] })) });
  }
  actors.push({ kind: 'blocks', id: 'kulki', shape: 'sphere', items: d.x.map((x, i) => {
    const a = up(i), z = down(i), t = l.drop;
    const info = l.kind === 'arena' || l.kind === 'daleko' ? `${fmtInt(x)} awatarów: ${fmtFixed(d.y[i], 1)} ms, reszta ${fmtFixed(fit.residuals[i], 2)} ms` : `sesja: ${fmtFixed(d.y[i], 1)} ms, reszta ${fmtFixed(fit.residuals[i], 2)} ms`;
    return { key: `b${i}`, pos: [a[0], lerp(a[1], z[1], t), 0.2], size: [b, b, b], color: 'blue' as Color, tags: ['sesja'], info };
  }) });

  // panel reszt
  if (l.resid > 0) {
    actors.push(
      { kind: 'axis', id: 'os-reszt', from: [YAX, BOT[0], 0], to: [YAX, BOT[1], 0], ticks: axisTicks(f.rd, 4, tickFmt(f.rd[0], f.rd[1])), tickDir: [-1, 0, 0], title: 'reszta (ms)', opacity: l.resid },
      { kind: 'lines', id: 'zero', series: [{ key: 'z', points: [[X0, pr(f, 0), 0.05], [X1, pr(f, 0), 0.05]], color: 'ink', width: 2, opacity: l.resid, tags: ['zero'] }] },
    );
    labels.push({ key: 'zero', pos: [X1, pr(f, 0) + 0.35, 0.3], text: 'reszta 0', style: 'muted', anchor: 'right', opacity: lr, tags: ['zero'] });
    if (l.truthArc) {
      actors.push({ kind: 'lines', id: 'luk', series: [{ key: 'luk', points: curveTruthArc(f, fit, xMin, xMax), color: 'ink', width: 2, dashed: true, opacity: l.resid, tags: ['prawda'] }] });
      labels.push({ key: 'luk', pos: [X0, BOT[0] + 0.3, 0.3], text: 'prawda minus prosta (tylko w symulacji)', style: 'muted', anchor: 'left', opacity: lr, tags: ['prawda'] });
    }
  }

  // pasek „było / zostało”
  if (l.bar > 0) {
    const exact = l.kind === 'piec', W = (X1 - X0) * l.barGrow;
    const wo = W * l.barOrange, wb = W - wo;
    actors.push(
      { kind: 'lines', id: 'pasek-ramka', series: [{ key: 'r', points: [[X0, BAR_Y - BAR_H / 2, 0], [X0 + W, BAR_Y - BAR_H / 2, 0], [X0 + W, BAR_Y + BAR_H / 2, 0], [X0, BAR_Y + BAR_H / 2, 0], [X0, BAR_Y - BAR_H / 2, 0]], color: 'neutral', width: 2, opacity: l.bar, tags: ['calosc'] }] },
      { kind: 'blocks', id: 'pasek', shape: 'box', items: [
        { key: 'zostalo', pos: [X0 + wo / 2, BAR_Y, -0.05], size: [Math.max(wo, 0.001), BAR_H, 0.02], color: 'orangeSoft', opacity: l.bar, tags: ['zostalo'] },
        { key: 'wyjasnione', pos: [X0 + wo + wb / 2, BAR_Y, -0.05], size: [Math.max(wb, 0.001), BAR_H, 0.02], color: 'blueSoft', opacity: l.bar, tags: ['wyjasnione'] },
      ] },
    );
    labels.push({ key: 'pasek-calosc', pos: [X0, BAR_Y + BAR_H / 2 + 0.45, 0.3], text: `całkowita suma kwadratów: ${ssText(fit.tss, exact)}`, style: 'normal', color: 'neutral', anchor: 'left', opacity: lb, tags: ['calosc'] });
    if (l.barOrange < 1) {
      const shownRss = l.barOrange * fit.tss;
      labels.push(
        { key: 'pasek-zostalo', pos: [X0, BAR_Y - BAR_H / 2 - 0.45, 0.3], text: `zostało: ${ssText(shownRss, exact)}`, style: 'value', color: 'orange', anchor: 'left', opacity: lb, tags: ['zostalo'] },
        { key: 'pasek-wyjasnione', pos: [X1, BAR_Y - BAR_H / 2 - 0.45, 0.3], text: `wyjaśnione: ${ssText(fit.tss - shownRss, exact)}`, style: 'value', color: 'blue', anchor: 'right', opacity: lb, tags: ['wyjasnione'] },
      );
    }
    if (l.barR2) labels.push({ key: 'pasek-r2', pos: [(X0 + X1) / 2, BAR_Y - BAR_H / 2 - 1.45, 0.3], text: `R² = ${r2Text(exact ? fit.r2 : shownR2(fit), exact)}: tyle rozrzutu zniknęło`, style: 'value', color: 'blue', anchor: 'center', opacity: lb, tags: ['wyjasnione'] });
  }

  if (labels.length > 0) actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: CAM, actors, caption: l.caption, ...(l.emphasize ? { emphasize: l.emphasize } : {}) };
}

/** Prawda generatora minus prosta dopasowana do danych: systematyczna część reszt (łuk). */
function curveTruthArc(f: Frame, fit: Fit, lo: number, hi: number): Vec3[] {
  return Array.from({ length: CURVE_PTS }, (_, i) => {
    const x = lo + ((hi - lo) * i) / (CURVE_PTS - 1);
    return [px(f, x), pr(f, arenaTruth(x) - predictAt(fit, x, false)), 0.1];
  });
}
