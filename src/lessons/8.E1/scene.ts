/**
 * Lekcja 8.E1 — kluczowy obraz karty i sceny pomocnicze.
 *   lewa kolumna (TOP + MIDDLE), plansza 1 — pięć słupków stref: zaobserwowane pomarańczowe, oczekiwane jako obrys `ink`
 *       tej samej szerokości; nad słupkiem liczba startów, wkład (`accent`) i od kroku reszt — reszta ze znakiem
 *       (nadmiar pomarańczowy, niedobór niebieski).
 *   lewa kolumna, plansza 2 (krok „parametry”) — przycięcia 0–4 w Tunelu i obrysy Poissona(1,25) + kafle stopni swobody.
 *   pas BOTTOM przed światem bez efektu — „termometr” chi-kwadrat 0–25 z granicą 5%; wkłady spływają do niego w kroku 3.
 *       Od kroku „swiat” pas należy do szablonu (aktorzy zostają, bez elementów).
 * Sceny bez nakładki (piaskownica, pułapki, zadania): te same słupki w zadanym pasie i świat bez efektu.
 */
import { clamp01, ease, lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import { BANDS, chi2Null, nullActors, type Band } from '../../engine/testCard';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { ALPHA, CHI_MAX, chiCritical, contribsOf, expectedOf, residualsOf, type PoissonFit } from './model';

export const ZONE_NAMES = ['Hol', 'Galeria', 'Taras', 'Warsztat', 'Arena'];
export const ZONE_NAMES_MERGED = ['Hol', 'Galeria', 'Taras', 'Warsztat + Arena'];
export const CLIP_NAMES = ['0', '1', '2', '3', '4 lub więcej'];

/** Reszta ze znakiem, 2 miejsca („+2,80”). */
export const fmtRes = (r: number): string => fmtSigned(r, 2);
/** Wartość p części 1 (4 miejsca: krzywa i symulacja w tej samej skali). */
export const fmtP4 = (p: number): string => fmtFixed(p, 4);
/** p w piaskownicy i pułapkach: 4 miejsca, poniżej 0,0001 — „< 0,0001”. */
export const pText = (p: number): string => (p < 1e-4 ? `< ${fmtFixed(1e-4, 4)}` : fmtP4(p));
export const resColor = (r: number): Color => (r >= 0 ? 'orange' : 'blue');

// ───────────────────────────── słupki: zaobserwowane i obrys oczekiwanych ─────────────────────────────

export interface BarsOptions {
  id: string;
  names: readonly string[];
  obs: readonly number[];
  exp: readonly number[];
  band: Band;
  /** wysokość w jednostkach sceny dla wartości `vmax` */
  height: number;
  vmax: number;
  /** podpis nad słupkami (muted) */
  title: string;
  /** wkłady: krycie (0 = ukryte) i liczba miejsc */
  contribOpacity: number;
  contribDigits: number;
  /** reszty: krycie (0 = ukryte) */
  resOpacity: number;
  /** podpis kategorii pod osią */
  axisTitle?: string;
}

const BAR_W = 0.5;

/** Rząd par słupek–obrys. Zwraca też pozycje nad słupkami (do animacji wkładów). */
export function bars(o: BarsOptions): { actors: ActorSpec[]; above: Array<[number, number]> } {
  const k = o.obs.length;
  const sw = (o.band.x1 - o.band.x0) / k;
  const base = o.band.y0;
  const h = (v: number): number => (Math.max(0, v) / o.vmax) * o.height;
  const contribs = contribsOf(o.obs, o.exp);
  const res = residualsOf(o.obs, o.exp);
  const items: BlockItem[] = [];
  const outlines: LineSeries[] = [];
  const labels: LabelItem[] = [{ key: 'title', pos: [o.band.x0, base + o.height + 2.6, 0], text: o.title, style: 'muted', anchor: 'left' }];
  const above: Array<[number, number]> = [];
  const bw = Math.min(sw * BAR_W, 1.3);
  o.obs.forEach((v, i) => {
    const x = o.band.x0 + (i + 0.5) * sw;
    const ho = Math.max(0.001, h(v));
    items.push({ key: `o${i}`, pos: [x, base + ho / 2, 0], size: [bw, ho, 0.05], color: 'orange', tags: ['obs'], info: `${o.names[i]}: ${fmtInt(v)}` });
    const he = h(o.exp[i]);
    const x0 = x - bw / 2 - 0.04;
    const x1 = x + bw / 2 + 0.04;
    outlines.push({ key: `e${i}`, points: [[x0, base, 0.1], [x1, base, 0.1], [x1, base + he, 0.1], [x0, base + he, 0.1], [x0, base, 0.1]], color: 'ink', width: 2, tags: ['oczekiwane'] });
    const top = base + Math.max(ho, he);
    above.push([x, top + 1.2]);
    labels.push(
      { key: `n${i}`, pos: [x, base - 0.45, 0], text: o.names[i], style: 'normal', anchor: 'center', keepLit: true },
      { key: `v${i}`, pos: [x, top + 0.45, 0], text: fmtInt(v), style: 'value', anchor: 'center', tags: ['obs'] },
      { key: `w${i}`, pos: [x, top + 1.2, 0], text: fmtFixed(contribs[i], o.contribDigits), style: 'normal', color: 'accent', anchor: 'center', opacity: o.contribOpacity, tags: ['wklad'] },
      { key: `r${i}`, pos: [x, top + 1.9, 0], text: fmtRes(res[i]), style: 'normal', color: resColor(res[i]), anchor: 'center', opacity: o.resOpacity, tags: ['reszta'] },
    );
  });
  if (o.axisTitle) labels.push({ key: 'axis', pos: [o.band.x0 + (o.band.x1 - o.band.x0) / 2, base - 1.05, 0], text: o.axisTitle, style: 'muted', anchor: 'center' });
  return {
    above,
    actors: [
      { kind: 'lines', id: `${o.id}-baza`, series: [{ key: 'b', points: [[o.band.x0, base, 0], [o.band.x1, base, 0]], color: 'grid', width: 1 }] },
      { kind: 'blocks', id: `${o.id}-slupki`, shape: 'box', items },
      { kind: 'lines', id: `${o.id}-obrysy`, series: outlines },
      { kind: 'labels', id: `${o.id}-podpisy`, items: labels },
    ],
  };
}

// ───────────────────────────── kluczowy obraz karty ─────────────────────────────

const LEFT_X0 = BANDS.top.x0;
const LEFT_X1 = BANDS.top.x1;
/** Plansza 1: podstawa słupków nad dołem pasa MIDDLE, Hol (214) ok. 6,3 jednostki. */
const BOARD1: Band = { x0: LEFT_X0, x1: LEFT_X1, y0: BANDS.middle.y0 + 0.9, y1: BANDS.top.y1 };
const H1 = 6.3;
const V1 = 214;
/** Plansza 2: słupki w pasie TOP, kafle stopni swobody w pasie MIDDLE. */
const BOARD2: Band = { x0: LEFT_X0, x1: LEFT_X1, y0: BANDS.top.y0 + 0.5, y1: BANDS.top.y1 };
const H2 = 3.0;
const V2 = 72;
/** Termometr (pas BOTTOM). */
const TH_X0 = BANDS.bottom.x0 + 1.2;
const TH_X1 = BANDS.bottom.x1 - 1.2;
const TH_Y = BANDS.bottom.y0 + 3.2;
const thX = (v: number): number => TH_X0 + (Math.min(Math.max(v, 0), CHI_MAX) / CHI_MAX) * (TH_X1 - TH_X0);

export interface KeyOptions {
  board: 1 | 2;
  contrib: number;
  res: number;
  /** postęp spływu wkładów do termometru (0 = klocki ukryte nad słupkami, 1 = w termometrze) */
  flow: number;
  /** termometr widoczny */
  thermo: boolean;
}

export function keyImage(obs: readonly number[], shares: readonly number[], fit: PoissonFit, o: KeyOptions): ActorSpec[] {
  const exp = expectedOf(obs, shares);
  const one = bars({
    id: 'starty', names: ZONE_NAMES, obs, exp, band: BOARD1, height: H1, vmax: V1, contribDigits: 2,
    title: `starty: słupek — zaobserwowane, obrys — oczekiwane`, contribOpacity: o.contrib, resOpacity: o.res,
  });
  const two = bars({
    id: 'tunel', names: CLIP_NAMES, obs: fit.counts, exp: fit.exp, band: BOARD2, height: H2, vmax: V2, contribDigits: 3,
    title: `Tunel: słupek — sesje, obrys — Poisson (${fmtNum(fit.lambda)})`, contribOpacity: 1, resOpacity: 0, axisTitle: 'przycięcia w sesji',
  });
  const hide = (actors: ActorSpec[]): ActorSpec[] => actors.map((a) => ('items' in a ? { ...a, items: [] } : 'series' in a ? { ...a, series: [] } : a)) as ActorSpec[];
  return [
    ...(o.board === 1 ? one.actors : hide(one.actors)),
    ...(o.board === 2 ? [...two.actors, ...degreesTiles(fit)] : hide([...two.actors, ...degreesTiles(fit)])),
    ...thermometer(obs, exp, one.above, o.flow, o.thermo),
  ];
}

/** Kafle stopni swobody planszy 2: 5 kategorii, jeden zabiera suma, drugi — λ z danych. */
function degreesTiles(fit: PoissonFit): ActorSpec[] {
  const k = fit.counts.length;
  const y = BANDS.middle.y1 - 0.7;
  const x0 = LEFT_X0 + 0.4;
  const colors: Color[] = [...Array<Color>(k - 2).fill('blueSoft'), 'neutral', 'accent'];
  const items: BlockItem[] = colors.map((color, i) => ({ key: `k${i}`, pos: [x0 + i * 0.9, y, 0], size: [0.7, 0.7, 0.05], color, tags: i === k - 1 ? ['lambda'] : [] }));
  const free = k - 1 - 1;
  const left = x0 + k * 0.9 - 0.2;
  const labels: LabelItem[] = [
    { key: 'free', pos: [left, y, 0], text: `stopnie swobody: ${fmtInt(free)}`, style: 'value', anchor: 'left', tags: ['lambda'] },
    { key: 'rule', pos: [LEFT_X0, y - 0.9, 0], text: `${fmtInt(k)} kategorii − 1 (suma ${fmtInt(fit.counts.reduce((a, b) => a + b, 0))}) − 1 (λ z danych) = ${fmtInt(free)}`, style: 'normal', anchor: 'left' },
    { key: 'note', pos: [LEFT_X0, y - 1.65, 0], text: 'ostatni kafel zabiera średnia policzona z tych sesji', style: 'muted', anchor: 'left' },
  ];
  return [
    { kind: 'blocks', id: 'stopnie-kafle', shape: 'box', items },
    { kind: 'labels', id: 'stopnie-podpisy', items: labels },
  ];
}

/** Termometr: oś 0–25, wkłady jako klocki (kolejno), kreska granicy 5%. `flow` < 1 — klocki w locie znad słupków. */
function thermometer(obs: readonly number[], exp: readonly number[], above: Array<[number, number]>, flow: number, show: boolean): ActorSpec[] {
  const contribs = contribsOf(obs, exp);
  const items: BlockItem[] = [];
  const crit = chiCritical(obs.length - 1);
  let acc = 0;
  let shown = 0;
  contribs.forEach((c, i) => {
    const p = ease(phase(clamp01(flow), i * 0.15, i * 0.15 + 0.4));
    const w = thX(acc + c) - thX(acc);
    const tx = thX(acc) + w / 2;
    const ty = TH_Y + 0.5;
    items.push({
      key: `s${i}`,
      pos: [lerp(above[i][0], tx, p), lerp(above[i][1], ty, p), 0.2],
      size: [Math.max(0.001, lerp(0.35, w - 0.04, p)), lerp(0.35, 0.6, p), 0.05],
      color: 'accent',
      opacity: p > 0 ? (i % 2 === 0 ? 1 : 0.6) : 0,
      tags: ['wklad'],
    });
    acc += c;
    shown += p >= 1 ? c : 0;
  });
  const vis = show ? 1 : 0;
  const labels: LabelItem[] = show
    ? [
        { key: 'title', pos: [BANDS.bottom.x0, BANDS.bottom.y1 - 0.4, 0], text: 'termometr: suma wkładów', style: 'title', anchor: 'left', keepLit: true },
        { key: 'g', pos: [thX(crit), TH_Y + 2.3, 0], text: `granica ${fmtPct(ALPHA)}: ${fmtFixed(crit, 2)}`, style: 'muted', anchor: 'center' },
        { key: 'v', pos: [Math.max(thX(shown), TH_X0 + 6), TH_Y + 1.4, 0], text: `chi-kwadrat = ${fmtFixed(shown, 2)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['chi'] },
      ]
    : [];
  return [
    { kind: 'axis', id: 'termometr-os', from: [TH_X0, TH_Y, 0], to: [TH_X1, TH_Y, 0], ticks: show ? axisTicks([0, CHI_MAX], 5, (v) => fmtInt(v)) : [], opacity: vis },
    { kind: 'blocks', id: 'termometr', shape: 'box', items: show ? items : [] },
    { kind: 'lines', id: 'termometr-granica', series: show ? [{ key: 'g', points: [[thX(crit), TH_Y, 0.1], [thX(crit), TH_Y + 1.9, 0.1]], color: 'ink', width: 2, dashed: true }] : [] },
    { kind: 'labels', id: 'termometr-podpisy', items: labels },
  ];
}

// ───────────────────────────── sceny bez nakładki ─────────────────────────────

export const FLAT_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 13, viewWidth: 20 };

const FLAT_NULL = chi2Null({
  domain: (r) => [0, Math.max(15, 5 * Math.ceil((1.15 * (Number.isFinite(r.statistic) ? r.statistic : 0)) / 5))],
  axisTitle: 'miara chi-kwadrat',
});
/** Świat bez efektu w scenie bez nakładki (gdy wynik istnieje). */
export const flatNull = (r: TestResult, band: Band): ActorSpec[] => (Number.isFinite(r.statistic) ? nullActors(FLAT_NULL, r, band) : []);
