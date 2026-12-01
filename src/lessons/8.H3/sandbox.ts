/**
 * Lekcja 8.H3 — piaskownica: nowe przycięcia z wybranego układu (skupiska przy stołach + losowe, nierówny podział na
 * północ i południe), krzywa L − r z wybraną poprawką brzegową i akcja „koperta” (porcjami). Liczy ripleyKCorrected.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtRuns, gridRuns } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { Demo, Params, Readout, Vec3 } from '../../engine/types';
import { ripleyKCorrected } from '../../stats/spatial';
import type { Rng } from '../../stats/rng';
import { CLUSTER_Y, ENVELOPE_SIMS, R_FOCUS, R_MAX, RADII, SIDE, STREAM_SANDBOX, STREAM_SANDBOX_ENV, TABLE_XZ, WARSZTAT, ballVolume } from './model';
import { chartActors, fitScale, projector, zoneActors } from './scene';

const CAM = flatCamera(23.4, 13, [0, 0, 0]);
const AREA = SCENE_AREA.piaskownica;
const FRAME = bandFromPx(30, 654, 44, 292, CAM, AREA);
const PLOT = bandFromPx(100, 640, 352, 556, CAM, AREA);
const TITLE = bandFromPx(14, 15, 18, 19, CAM, AREA);
const NOTE = bandFromPx(639, 640, 320, 321, CAM, AREA);
const SCALE = fitScale(FRAME, WARSZTAT);
const PROJ = projector(FRAME, WARSZTAT, SCALE);
const CHUNK = 20;
const BOX = { min: WARSZTAT.min, max: WARSZTAT.max };

type Correction = 'translation' | 'border' | 'none';
const CORRECTIONS: Array<{ value: Correction; label: string }> = [
  { value: 'translation', label: 'przesunięciowa (wagi par)' },
  { value: 'border', label: 'pas (tylko środki z dala od ściany)' },
  { value: 'none', label: 'brak' },
];
const SIM_VALUES = [19, 39, 99, 199];
const DEFAULTS = { skupiska: 4, wSkupisku: 12, rozrzut: 0.6, losowe: 12, polnoc: 50 };

export interface SandboxState {
  points: Vec3[];
  correction: Correction;
  /** Krzywa danych: K i L − r przy każdym promieniu (NaN, gdy poprawka pasowa nie ma środków). */
  K: number[];
  lmr: number[];
  /** Koperta z dotąd policzonych rozsiań (null — jeszcze brak) i liczba rozsiań. */
  lower: number[] | null;
  upper: number[] | null;
  done: number;
  total: number;
}

const snap = (v: number): number => (Number.isFinite(v) ? RADII.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : R_FOCUS);
const inside = (p: number[]): boolean => p.every((v, k) => v >= WARSZTAT.min[k] && v <= WARSZTAT.max[k]);

/** Przycięcia: skupiska (pierwsze cztery przy stołach), dalsze w losowych miejscach, plus punkty losowe; `polnoc` — udział losowych w północnej połowie. */
export function samplePoints(p: Params, rng: Rng): Vec3[] {
  const k = Number(p.skupiska);
  const m = Number(p.wSkupisku);
  const sd = Number(p.rozrzut);
  const north = Number(p.polnoc) / 100;
  const zMid = (WARSZTAT.min[2] + WARSZTAT.max[2]) / 2;
  const half = (WARSZTAT.max[2] - WARSZTAT.min[2]) / 2;
  const randomZ = (): number => (rng.float() < north ? WARSZTAT.min[2] : zMid) + rng.float() * half;
  const out: Vec3[] = [];
  for (let c = 0; c < k; c++) {
    const centre: Vec3 = c < TABLE_XZ.length ? [TABLE_XZ[c][0], CLUSTER_Y, TABLE_XZ[c][1]] : [WARSZTAT.min[0] + rng.float() * SIDE[0], CLUSTER_Y, randomZ()];
    for (let i = 0; i < m; i++) {
      let q: Vec3 = centre;
      for (let t = 0; t < 50; t++) {
        const cand: Vec3 = [rng.normal(centre[0], sd), rng.normal(centre[1], sd / 2), rng.normal(centre[2], sd)];
        if (inside(cand)) {
          q = cand;
          break;
        }
      }
      out.push(q);
    }
  }
  for (let i = 0; i < Number(p.losowe); i++) out.push([WARSZTAT.min[0] + rng.float() * SIDE[0], WARSZTAT.min[1] + rng.float() * SIDE[1], randomZ()]);
  return out;
}

const correctionOf = (p: Params): Correction => (p.poprawka === 'border' || p.poprawka === 'none' ? p.poprawka : 'translation');

/** Jedno rozsianie n punktów w bryle: L − r przy każdym promieniu (ta sama poprawka co dla danych). */
function fakeCurve(n: number, correction: Correction, rng: Rng): number[] {
  const pts = Array.from({ length: n }, () => [0, 1, 2].map((k) => WARSZTAT.min[k] + rng.float() * SIDE[k]));
  return ripleyKCorrected(pts, BOX, RADII, { correction }).LminusR;
}

const fix = (v: number | undefined, d = 2): string => (v !== undefined && Number.isFinite(v) ? fmtFixed(v, d) : '—');
const metry = (list: number[]): string => (list.length > 0 ? `${fmtRuns(gridRuns(list, RADII), { fmt: (v) => fmtNum(v, 2) })} m` : 'żaden promień');
const rdn = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

export function readOf(st: SandboxState): { above: number[]; below: number[]; peakR: number; peakV: number } {
  const above: number[] = [];
  const below: number[] = [];
  let peakR = NaN;
  let peakV = -Infinity;
  RADII.forEach((r, k) => {
    const v = st.lmr[k];
    if (!Number.isFinite(v)) return;
    if (v > peakV) {
      peakV = v;
      peakR = r;
    }
    if (st.upper && st.lower && Number.isFinite(st.upper[k]) && Number.isFinite(st.lower[k])) {
      if (v > st.upper[k]) above.push(r);
      if (v < st.lower[k]) below.push(r);
    }
  });
  return { above, below, peakR, peakV };
}

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe przycięcia (inne niż w krokach): skupiska przy stołach, dalsze w losowych miejscach i punkty losowe; „udział w północnej połowie” dotyczy punktów losowych i dalszych skupisk. Wybierz poprawkę brzegową i kliknij „koperta”: ${fmtInt(ENVELOPE_SIMS)} rozsiań w tej samej bryle zbuduje pas przypadku. Odczyty liczą się dla promienia z suwaka „promień r”. Inne losowanie: pole „Ziarno” pod sceną.`,
  params: [
    { id: 'skupiska', label: 'liczba skupisk', kind: 'slider', default: DEFAULTS.skupiska, min: 1, max: 8, step: 1, format: (v) => fmtInt(v) },
    { id: 'wSkupisku', label: 'przycięć w skupisku', kind: 'slider', default: DEFAULTS.wSkupisku, min: 3, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'rozrzut', label: 'rozrzut skupisk [m]', kind: 'slider', default: DEFAULTS.rozrzut, min: 0.2, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'losowe', label: 'punkty losowe', kind: 'slider', default: DEFAULTS.losowe, min: 0, max: 60, step: 1, format: (v) => fmtInt(v) },
    { id: 'polnoc', label: 'udział w północnej połowie [%]', kind: 'slider', default: DEFAULTS.polnoc, min: 50, max: 90, step: 10, format: (v) => `${fmtInt(v)}%` },
    { id: 'poprawka', label: 'poprawka brzegowa', kind: 'choice', default: 'translation', options: CORRECTIONS.map((c) => ({ value: c.value, label: c.label })) },
    { id: 'symulacje', label: 'liczba rozsiań w kopercie', kind: 'slider', default: ENVELOPE_SIMS, values: SIM_VALUES, format: (v) => fmtInt(v) },
    { id: 'r', label: 'promień r [m]', kind: 'slider', default: R_FOCUS, min: RADII[0], max: R_MAX, step: RADII[1] - RADII[0], format: (v) => fmtNum(v, 2) },
  ],
  init: (env) => {
    const points = samplePoints(env.params, env.rng(STREAM_SANDBOX));
    const correction = correctionOf(env.params);
    const res = ripleyKCorrected(points, BOX, RADII, { correction });
    const total = SIM_VALUES.includes(Number(env.params.symulacje)) ? Number(env.params.symulacje) : ENVELOPE_SIMS;
    return { points, correction, K: res.K, lmr: res.LminusR, lower: null, upper: null, done: 0, total };
  },
  view: (st, env) => {
    const r = snap(Number(env.params.r));
    const n = st.points.length;
    const actors = zoneActors({ id: 'pias', box: WARSZTAT, proj: PROJ, scale: SCALE, points: st.points, tables: true, ballSize: 0.14, info: (i) => `przycięcie ${fmtInt(i + 1)}: wysokość ${fmtFixed(st.points[i][1], 1)} m` });
    const finite = [...st.lmr, ...(st.lower ?? []), ...(st.upper ?? [])].filter((v) => Number.isFinite(v));
    const lo = Math.min(-0.5, Math.floor((Math.min(...finite) - 0.05) * 4) / 4);
    const hi = Math.max(0.8, Math.ceil((Math.max(...finite) + 0.05) * 4) / 4);
    const have = st.lower !== null && st.upper !== null && st.done > 0;
    const chart = chartActors({
      id: 'pias-wykres',
      plot: PLOT,
      domain: [lo, hi],
      curve: st.lmr,
      reveal: RADII.length,
      band: have ? { lower: st.lower!, upper: st.upper!, opacity: 0.7 } : null,
      above: RADII.map((_, k) => have && Number.isFinite(st.upper![k]) && st.lmr[k] > st.upper![k]),
      marker: r,
    });
    actors.push(...chart.actors);
    actors.push({
      kind: 'labels',
      id: 'pias-podpisy',
      items: [
        { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `Warsztat: ${fmtCount(n, 'przycięcie', 'przycięcia', 'przycięć')}, poprawka ${st.correction === 'none' ? 'brak' : st.correction === 'border' ? 'pasowa' : 'przesunięciowa'}`, style: 'title', anchor: 'left' },
        { key: 'notka', pos: [NOTE.x1, NOTE.y1, 0], text: have ? `krzywa — dane; pas — koperta z ${fmtCount(st.done, 'rozsiania', 'rozsiań', 'rozsiań')}` : 'krzywa — dane; linia przerywana — przypadek', style: 'muted', anchor: 'right' },
        { key: 'przekroj', pos: [chart.x(r), PLOT.y1 + 0.35, 0], text: `r = ${fmtNum(r, 2)} m`, style: 'muted', color: 'accent', anchor: 'center' },
      ],
    });
    return { camera: CAM, actors, caption: 'Góra — przycięcia w Warsztacie; dół — L(r) − r; przerywany znacznik — promień z suwaka.' };
  },
  readouts: (st, env) => {
    const r = snap(Number(env.params.r));
    const k = RADII.indexOf(r);
    const out: Readout[] = [
      { label: 'liczba przycięć', text: fmtInt(st.points.length) },
      { label: `K przy r = ${fmtNum(r, 2)} m [m³]`, text: fix(st.K[k], 2), ...(Number.isFinite(st.K[k]) ? { value: rdn(st.K[k], 2) } : {}) },
      { label: 'K przy przypadku (objętość kuli) [m³]', text: fix(ballVolume(r), 2), value: rdn(ballVolume(r), 2) },
      { label: `L − r przy r = ${fmtNum(r, 2)} m [m]`, text: fix(st.lmr[k]), ...(Number.isFinite(st.lmr[k]) ? { value: rdn(st.lmr[k], 2) } : {}), strong: true },
    ];
    const rd = readOf(st);
    if (Number.isFinite(rd.peakR)) out.push({ label: 'szczyt L − r [m]', text: `${fix(rd.peakV)} przy r = ${fmtNum(rd.peakR, 2)} m` });
    if (st.lower && st.upper && st.done > 0) {
      out.push({ label: `koperta przy r = ${fmtNum(r, 2)} m [m]`, text: Number.isFinite(st.lower[k]) && Number.isFinite(st.upper[k]) ? `od ${fix(st.lower[k])} do ${fix(st.upper[k])}` : '—' });
      out.push({ label: 'promienie nad kopertą', text: metry(rd.above), strong: true });
      out.push({ label: 'promienie pod kopertą', text: metry(rd.below) });
    }
    return out;
  },
  actions: [
    {
      id: 'koperta',
      label: 'koperta',
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX_ENV);
        const n = st.points.length;
        const lower = RADII.map(() => Infinity);
        const upper = RADII.map(() => -Infinity);
        let done = 0;
        while (done < st.total) {
          const upto = Math.min(st.total, done + CHUNK);
          for (; done < upto; done++) {
            fakeCurve(n, st.correction, rng).forEach((v, k) => {
              if (!Number.isFinite(v)) return;
              if (v < lower[k]) lower[k] = v;
              if (v > upper[k]) upper[k] = v;
            });
          }
          const snapState: SandboxState = { ...st, lower: [...lower], upper: [...upper], done };
          if (done < st.total) yield snapState;
          else return snapState;
        }
        return st;
      },
      progress: (st) => (st.total > 0 ? st.done / st.total : 0),
    },
  ],
};
