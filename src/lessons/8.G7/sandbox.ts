/**
 * Lekcja 8.G7 — piaskownica: własny świat przed/po (liczebności, zmiana przesunięcia i nachylenia, szum, kształt, zakres graczy),
 * wybór daty podziału, odczyty dwóch prostych i jednej, akcje „1 000 światów” i „szukaj najlepszej daty”.
 * Ustawienia domyślne to świat kroków (przed 12 + 0,25 × gracze, po 13 + 0,15 × gracze, szum 1 ms), ale z nowym losowaniem.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { ActorSpec, Demo, Env, LabelItem, Readout } from '../../engine/types';
import { fSf } from '../../stats/dist';
import {
  ALPHA, PARAMS, Prefix, RANGES, STREAM_SANDBOX, STREAM_WORLDS, critF, fillWorld, fitsOf, sandboxSpec, scanDates, valueAt,
  type Data, type Fits, type RangeId, type SandboxSettings,
} from './model';
import { barsActors, plotActors } from './scene';

const CAM = flatCamera(22, 20.3, [0, 0, 0]);
const AREA = SCENE_AREA.piaskownica;
const N_VALUES = [5, 8, 10, 15, 20, 30, 40, 60, 80, 100, 150, 200];
const WORLDS = 1000;
const CHUNK = 100;
const SCAN_FROM = 5;
export const SANDBOX_LOW = 10;
export const SANDBOX_HIGH = 40;

const RANGE_OPTIONS = (Object.keys(RANGES) as RangeId[]).map((v) => ({ value: v, label: `${RANGES[v][0]}–${RANGES[v][1]} graczy` }));

interface SandboxState {
  s: SandboxSettings;
  x: number[];
  y: number[];
  fits: Fits;
  worlds: { done: number; alarms: number } | null;
  best: { at: number; F: number; p: number } | null;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function sandboxSettings(env: Env): SandboxSettings {
  const p = env.params;
  const nBefore = Number(p.nBefore);
  const nAfter = Number(p.nAfter);
  return {
    nBefore, nAfter, dIntercept: Number(p.dIntercept), dSlope: Number(p.dSlope), sdBefore: Number(p.sdBefore), sdAfter: Number(p.sdAfter),
    curved: p.curved === true, rangeBefore: p.rangeBefore as RangeId, rangeAfter: p.rangeAfter as RangeId,
    at: clamp(nBefore + Number(p.dateOffset), 3, nBefore + nAfter - 3),
  };
}

function drawSandbox(s: SandboxSettings, env: Env): Data {
  const n = s.nBefore + s.nAfter;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  fillWorld(sandboxSpec(s), env.rng(STREAM_SANDBOX), x, y);
  return { x: Array.from(x), y: Array.from(y) };
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;
const pText = (p: number): string => (p < 0.001 ? `p ${fmtP(p)}` : `p = ${fmtP(p)}`);
const eq = (l: { a: number; b: number }): string => `${fmtFixed(l.a, 2)} + ${fmtFixed(l.b, 3)} × gracze`;

function view(st: SandboxState) {
  const n = st.x.length;
  const lo = Math.floor(Math.min(...st.x)) - 1;
  const hi = Math.ceil(Math.max(...st.x)) + 1;
  const ylo = Math.floor(Math.min(...st.y)) - 1;
  const yhi = Math.max(ylo + 4, Math.ceil(Math.max(...st.y)) + 1);
  const plot = plotActors({
    id: 'pias', cam: CAM, area: AREA, frame: { left: 14, right: 670, top: 30, bottom: 430 }, x: st.x, y: st.y, trueSplit: st.s.nBefore, fitSplit: st.s.at,
    xDomain: [lo, hi], yDomain: [ylo, yhi], resid: 'none', pooled: 0.7, two: 1, legend: true, titles: { x: 'gracze w Arenie', y: 'czas klatki (ms)' }, dot: n > 100 ? 5 : n > 40 ? 7 : 9,
  });
  const bars = barsActors({
    id: 'pias-rss', cam: CAM, area: AREA, frame: { left: 14, right: 670, top: 442, bottom: 566 },
    rss: { pooled: st.fits.pooled.rss, before: st.fits.before.rss, after: st.fits.after.rss }, pooled: 1, two: 1, gap: 1, numbers: true,
  });
  const band = bandFromPx(14, 670, 572, 624, CAM, AREA);
  const unit = (band.y1 - band.y0) / 52;
  const labels: LabelItem[] = [];
  if (st.worlds) labels.push({ key: 'swiaty', pos: [band.x0, band.y1 - 10 * unit, 0], text: `${fmtInt(st.worlds.done)} światów: alarm (p < ${fmtNum(ALPHA, 2)}) w ${fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1)}`, style: 'value', anchor: 'left' });
  if (st.best) labels.push({ key: 'data', pos: [band.x0, band.y1 - 36 * unit, 0], text: `najlepsza data: po ${fmtInt(st.best.at)} sesjach, F = ${fmtFixed(st.best.F, 2)}, ${pText(st.best.p)}`, style: 'value', anchor: 'left' });
  const actors: ActorSpec[] = [...plot, ...bars, { kind: 'labels', id: 'pias-akcje', items: labels }];
  return { camera: CAM, actors, caption: 'Kropki: sesje (niebieskie przed, pomarańczowe po). Szara prosta: jedna wspólna; niebieska i pomarańczowa: dwie osobne, podzielone w wybranej dacie.' };
}

export const sandbox: Demo<SandboxState> = {
  intro: `Piaskownica losuje nowe sesje z prawdziwą zmianą z suwaków, więc przy ustawieniach domyślnych liczby różnią się od kroków. Inne losowanie: pole „Ziarno” pod sceną. Ustaw zmianę przesunięcia i nachylenia na zero: prawdziwej zmiany nie ma, a test i tak czasem alarmuje. Przesuwaj datę podziału i patrz, jak skacze F. Akcja „${fmtInt(WORLDS)} światów” liczy odsetek alarmów przy bieżących ustawieniach.`,
  params: [
    { id: 'nBefore', label: 'sesji przed', kind: 'slider', default: 20, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'nAfter', label: 'sesji po', kind: 'slider', default: 20, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'dIntercept', label: 'zmiana przesunięcia (ms)', kind: 'slider', default: 1, min: -3, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'dSlope', label: 'zmiana nachylenia (ms na gracza)', kind: 'slider', default: -0.1, min: -0.2, max: 0.2, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'sdBefore', label: 'szum przed (ms)', kind: 'slider', default: 1, min: 0.3, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'sdAfter', label: 'szum po (ms)', kind: 'slider', default: 1, min: 0.3, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'curved', label: 'zależność krzywa (zamiast prostej)', kind: 'toggle', default: false },
    { id: 'rangeBefore', label: 'zakres graczy przed', kind: 'choice', default: '10-40', options: RANGE_OPTIONS },
    { id: 'rangeAfter', label: 'zakres graczy po', kind: 'choice', default: '10-40', options: RANGE_OPTIONS },
    { id: 'dateOffset', label: 'data podziału: przesunięcie względem prawdziwej (sesji)', kind: 'slider', default: 0, min: -15, max: 15, step: 1, format: (v) => (v > 0 ? `+${fmtInt(v)}` : fmtInt(v)) },
  ],
  init: (env) => {
    const s = sandboxSettings(env);
    const d = drawSandbox(s, env);
    return { s, x: d.x, y: d.y, fits: fitsOf(d, s.at), worlds: null, best: null };
  },
  view,
  readouts: (st) => {
    const f = st.fits;
    const n = st.x.length;
    const at10 = valueAt(f.after, SANDBOX_LOW) - valueAt(f.before, SANDBOX_LOW);
    const at40 = valueAt(f.after, SANDBOX_HIGH) - valueAt(f.before, SANDBOX_HIGH);
    const out: Readout[] = [
      { label: 'jedna prosta', text: `czas klatki = ${eq(f.pooled)}` },
      { label: 'prosta przed', text: `czas klatki = ${eq(f.before)}` },
      { label: 'prosta po', text: `czas klatki = ${eq(f.after)}` },
      { label: 'suma kwadratów reszt: jedna prosta', text: fmtFixed(f.pooled.rss, 3), value: f.pooled.rss },
      { label: 'suma kwadratów reszt: dwie proste', text: `${fmtFixed(f.before.rss, 3)} + ${fmtFixed(f.after.rss, 3)} = ${fmtFixed(round3(f.before.rss) + round3(f.after.rss), 3)}`, value: f.two },
      { label: 'zysk dwóch prostych', text: fmtFixed(f.pooled.rss - f.two, 3), value: f.pooled.rss - f.two },
      { label: `F (${fmtInt(PARAMS)} i ${fmtInt(n - 2 * PARAMS)} stopni swobody)`, text: fmtFixed(f.F, 2), value: f.F, strong: true },
      { label: `granica ${fmtPct(ALPHA)} dla F`, text: fmtFixed(critF(f.df2), 2) },
      { label: 'wartość p', text: fmtP(f.p), strong: true },
      { label: `różnica przewidywań (po − przed) przy ${fmtInt(SANDBOX_LOW)} graczach`, text: `${fmtFixed(at10, 2)} ms`, value: at10 },
      { label: `różnica przewidywań (po − przed) przy ${fmtInt(SANDBOX_HIGH)} graczach`, text: `${fmtFixed(at40, 2)} ms`, value: at40 },
    ];
    if (st.worlds) out.push({ label: 'odsetek alarmów w światach', text: fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1), value: st.worlds.alarms / Math.max(1, st.worlds.done) });
    if (st.best) out.push({ label: 'p dla najlepszej daty (bez poprawki na szukanie)', text: fmtP(st.best.p) });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const spec = sandboxSpec(st.s);
        const n = st.x.length;
        const x = new Float64Array(n);
        const y = new Float64Array(n);
        const pf = new Prefix(n);
        const crit = critF(n - 2 * PARAMS);
        const rng = env.rng(STREAM_WORLDS);
        let alarms = 0;
        for (let i = 0; i < WORLDS; i++) {
          fillWorld(spec, rng, x, y);
          pf.load(x, y);
          if (pf.chowF(st.s.at) > crit) alarms++;
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: { done: i + 1, alarms } };
        }
        return { ...st, worlds: { done: WORLDS, alarms } };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
    {
      id: 'najlepsza-data',
      label: 'szukaj najlepszej daty',
      run: function* (st) {
        const n = st.x.length;
        const from = Math.min(SCAN_FROM, n - SCAN_FROM);
        const scan = scanDates({ x: st.x, y: st.y }, from, n - from);
        let best = scan[0];
        for (const r of scan) if (r.F > best.F) best = r;
        return { ...st, best: { at: best.at, F: best.F, p: fSf(best.F, PARAMS, n - 2 * PARAMS) } };
      },
    },
  ],
};
