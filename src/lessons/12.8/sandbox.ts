/** Lekcja 12.8 — piaskownica: własny przelot (odcinki, sprzęt, drganie, przycięcia) i warstwy sprzętu. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, ParamDef, Readout, SceneSpec } from '../../engine/types';
import { ZONES, type HardwareIndex, type ZoneId } from '../../world';
import {
  FLIGHT_CFG, SEGMENTS, SHARES_AFTER, SHARES_BEFORE, IMPROVE_FPS, STUTTER_MS, THRESHOLD_MS,
  type Layers, type Methods, type Series, type Smooth, countAbove, layers, makeSeries, methods, sharesOf, smoothness,
} from './model';
import { LAYERS_CAPTION, METHOD_TAG, type Method, arenaScene, flightScene, fps1, layersScene, segmentTable } from './scene';

const zoneOpts = ZONES.map((z) => ({ value: z.id, label: z.name }));
const pct = (v: number): string => fmtPct(v / 100);
const segParams: ParamDef[] = SEGMENTS.flatMap((s, k) => [
  { id: `z${k + 1}`, label: `Odcinek ${k + 1}: strefa`, kind: 'choice', default: s.zone, options: zoneOpts },
  { id: `t${k + 1}`, label: `Odcinek ${k + 1}: długość`, kind: 'slider', default: s.seconds, min: 10, max: 300, step: 10, format: (v) => `${fmtInt(v)} s` },
] as ParamDef[]);

export interface SandboxState { s: Series; m: Methods; sm: Smooth; count: number; minutes: number; L: Layers; thr: number; widok: string; method: Method }

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'widok', label: 'Widok', kind: 'choice', default: 'przelot', options: [{ value: 'przelot', label: 'przelot i trzy średnie' }, { value: 'klatki', label: 'czasy klatek i przycięcia' }, { value: 'warstwy', label: 'warstwy sprzętu' }] },
    { id: 'metoda', label: 'Wyróżniona średnia', kind: 'choice', default: 'czas', options: [{ value: 'odcinki', label: 'średnia odcinków' }, { value: 'czas', label: 'klatki przez czas' }, { value: 'chwilowe', label: 'średnia chwilowych' }] },
    ...segParams,
    { id: 'sprzet', label: 'Klasa sprzętu', kind: 'choice', default: String(FLIGHT_CFG.hardware), options: [{ value: '0', label: 'słaby' }, { value: '1', label: 'średni' }, { value: '2', label: 'mocny' }] },
    { id: 'drganie', label: 'Drganie czasu klatki', kind: 'slider', default: 0, min: 0, max: 0.3, step: 0.05, format: (v) => `±${fmtPct(v)}` },
    { id: 'szansa', label: 'Szansa przycięcia na klatkę', kind: 'slider', default: 0, min: 0, max: 5, step: 0.5, format: (v) => fmtPct(v / 100, 1) },
    { id: 'dlugosc', label: 'Długość przycięcia', kind: 'slider', default: STUTTER_MS, min: 20, max: 300, step: 10, format: (v) => `+${fmtInt(v)} ms` },
    { id: 'prog', label: 'Próg przycięcia', kind: 'slider', default: THRESHOLD_MS, min: 30, max: 100, step: 5, format: (v) => `${fmtInt(v)} ms` },
    { id: 'slabyPrzed', label: 'Udział czasu gry przed: słaby', kind: 'slider', default: SHARES_BEFORE[0] * 100, min: 0, max: 60, step: 5, format: pct },
    { id: 'mocnyPrzed', label: 'Udział czasu gry przed: mocny', kind: 'slider', default: SHARES_BEFORE[2] * 100, min: 0, max: 60, step: 5, format: pct },
    { id: 'slabyPo', label: 'Udział czasu gry po: słaby', kind: 'slider', default: SHARES_AFTER[0] * 100, min: 0, max: 60, step: 5, format: pct },
    { id: 'mocnyPo', label: 'Udział czasu gry po: mocny', kind: 'slider', default: SHARES_AFTER[2] * 100, min: 0, max: 60, step: 5, format: pct },
    { id: 'poprawa', label: 'Poprawa FPS w każdej klasie', kind: 'slider', default: IMPROVE_FPS, min: 0, max: 10, step: 0.5, format: (v) => `+${fmtNum(v, 1)} FPS` },
  ],
  init: (env: Env) => {
    const p = env.params;
    const segments = SEGMENTS.map((_, k) => ({ zone: String(p[`z${k + 1}`]) as ZoneId, seconds: Number(p[`t${k + 1}`]) }));
    const s = makeSeries({ segments, hardware: Number(p.sprzet) as HardwareIndex, jitter: Number(p.drganie), chance: Number(p.szansa) / 100, stutterMs: Number(p.dlugosc) }, env);
    const thr = Number(p.prog);
    const b = sharesOf(Number(p.slabyPrzed) / 100, Number(p.mocnyPrzed) / 100), a = sharesOf(Number(p.slabyPo) / 100, Number(p.mocnyPo) / 100);
    return {
      s, m: methods(s), sm: smoothness(s.ms), count: countAbove(s.ms, thr), minutes: segments.reduce((x, g) => x + g.seconds, 0) / 60,
      L: layers(b.shares, a.shares, Number(p.poprawa), b.scaled || a.scaled), thr, widok: String(p.widok), method: String(p.metoda) as Method,
    };
  },
  view: (d): SceneSpec => {
    if (d.widok === 'warstwy') return layersScene(d.L, { caption: LAYERS_CAPTION + (d.L.scaled ? ' Udziały słabego i mocnego przekroczyły razem 100% — przeskalowane, średni dostaje 0%.' : '') });
    if (d.widok === 'klatki') {
      return arenaScene(d.s.ms, { threshold: d.thr, showThreshold: true, median: d.sm.median, worstMs: d.sm.worstMs, caption: `Czas każdej klatki całego przelotu (długie serie przerzedzone; klatki ponad progiem zawsze widać). Pomarańczowe kropki: przycięcia ponad ${fmtInt(d.thr)} ms.` });
    }
    return flightScene(d.s, d.m, { bars: 3, comb: 1, table: segmentTable(d.m, true), emphasize: [METHOD_TAG[d.method]], caption: 'Kreski: chwilowy FPS co którejś klatki. Słupki: trzy średnie z tych samych klatek.' });
  },
  readouts: (d): Readout[] => [
    { label: 'średnia odcinków', text: fps1(d.m.segMean), value: d.m.segMean, tag: 'srednia-odcinkow', strong: d.method === 'odcinki' },
    { label: 'średni FPS (klatki / czas)', text: fps1(d.m.overall), value: d.m.overall, tag: 'srednia-dobra', strong: d.method === 'czas' },
    { label: 'średnia chwilowych FPS', text: fps1(d.m.instant), value: d.m.instant, tag: 'srednia-chwilowych', strong: d.method === 'chwilowe' },
    { label: 'średni czas klatki', text: `${fmtFixed(d.sm.meanMs, 2)} ms`, value: d.sm.meanMs },
    { label: 'mediana / p95 / p99 czasu klatki', text: `${fmtFixed(d.sm.median, 1)} / ${fmtFixed(d.sm.p95, 1)} / ${fmtFixed(d.sm.p99, 1)} ms` },
    { label: '1% najgorszych', text: `${fps1(d.sm.low)} (${fmtFixed(d.sm.worstMs, 1)} ms)`, value: d.sm.low, tag: 'najgorsze' },
    { label: 'przycięcia na minutę gry', text: fmtFixed(d.count / d.minutes, 1), value: d.count / d.minutes, tag: 'przyciecia' },
    { label: 'przycięcia na 1 000 klatek', text: fmtFixed((d.count / d.sm.frames) * 1000, 1), value: (d.count / d.sm.frames) * 1000, tag: 'przyciecia' },
    { label: 'średni FPS całości: przed / po', text: `${fmtFixed(d.L.mBefore, 2)} / ${fmtFixed(d.L.mAfter, 2)}`, tag: 'calosc' },
    { label: 'po, przy składzie sprzed', text: fmtFixed(d.L.mFixed, 2), value: d.L.mFixed },
  ],
  intro: 'Ułóż własny przelot: strefy, długości odcinków, sprzęt, drganie i przycięcia. Ustaw trzy odcinki tej samej długości — średnia odcinków zrówna się wtedy z „klatki przez czas” (z dokładnością do ułamka ostatniej klatki odcinka), a średnia chwilowych dalej zawyża, dopóki strefy mają różny FPS albo klatki drgają. Widok „warstwy sprzętu” pokazuje średni FPS całości przy udziałach z suwaków; średni sprzęt dostaje resztę do 100%.',
};
