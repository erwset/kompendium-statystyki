// Lekcja 10.4 — piaskownica: pamięć szeregów, siła związku, szum, rytm tygodniowy, widok, akcja „1 000 par”.
import { NO_VALUE, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, Readout } from '../../engine/types';
import { pearsonTest } from '../../stats/htest-assoc';
import {
  ALPHA, BAND, BIG, CHUNK, C_SLOPE, DEFAULT_CFG, EMPTY_STATS, LAG_OF, N_DAYS, PAIRS, STREAM_DATA, STREAM_SAND, VIEW_OPTIONS, asView, corrOf, drawSim, joinStats, pointsOf,
  seriesInfo, shown, simulatePairs, statsOf, summarize, type PairStats, type SeriesInfo, type SimConfig, type View,
} from './model';
import { BL, CAM_STEPS, HI, SC, TL, changesPanel, fmtR, histCounts, histPanel, linesPanel, scatterPanel } from './scene';

export interface SandboxState { c: SimConfig; a: number[]; y: number[]; sim: PairStats | null }
const cfgOf = (params: Record<string, unknown>): SimConfig => ({
  n: Math.round(Number(params.n)), memory: Number(params.memory), strength: Number(params.strength), noise: Number(params.noise), rhythm: Boolean(params.rhythm),
});
const MIN_FOR_INFO = 8;

// pamięć podręczna: odczyty wołają testy i autokorelację przy każdym rysowaniu
interface Calc { r: Record<View, number>; p: Record<View, number>; info: Record<View, [SeriesInfo | null, SeriesInfo | null]> }
const calcCache = new WeakMap<SandboxState, Calc>();
function calcOf(s: SandboxState): Calc {
  let c = calcCache.get(s);
  if (!c) {
    const views: View[] = ['poziomy', 'dzien', 'tydzien'];
    const r = {} as Calc['r'], p = {} as Calc['p'], info = {} as Calc['info'];
    for (const v of views) {
      r[v] = corrOf(s.a, s.y, v);
      p[v] = pearsonTest(shown(s.a, v), shown(s.y, v)).pValue;
      const xs = shown(s.a, v), ys = shown(s.y, v);
      info[v] = xs.length >= MIN_FOR_INFO ? [seriesInfo(xs), seriesInfo(ys)] : [null, null];
    }
    c = { r, p, info };
    calcCache.set(s, c);
  }
  return c;
}
const pText = (p: number): string => (p < 0.001 ? `p ${fmtP(p)}` : `p = ${fmtP(p)}`);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'liczba dni', kind: 'slider', default: N_DAYS, min: 20, max: 500, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'memory', label: 'pamięć szeregów (1 = błądzenie)', kind: 'slider', default: DEFAULT_CFG.memory, min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'strength', label: 'siła prawdziwego związku (ms na gracza)', kind: 'slider', default: DEFAULT_CFG.strength, min: 0, max: 0.08, step: 0.005, format: (v) => `${fmtFixed(v, 3)} ms` },
    { id: 'noise', label: 'szum drugiej metryki (ms)', kind: 'slider', default: DEFAULT_CFG.noise, min: 0.1, max: 2, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'rhythm', label: 'wspólny rytm tygodniowy', kind: 'toggle', default: false },
    { id: 'widok', label: 'widok', kind: 'choice', default: 'poziomy', options: VIEW_OPTIONS },
  ],
  init: (env) => {
    const c = cfgOf(env.params), { a, y } = drawSim(c, env.rng(STREAM_DATA));
    return { c, a, y, sim: null };
  },
  view: (s, env) => {
    const v = asView(env.params.widok), c = calcOf(s), lag = LAG_OF[v], link = s.c.strength > 0;
    const color2 = link ? 'orange' : 'blueSoft', lab2 = link ? 'orange' : 'blue';
    const actors: ActorSpec[] = linesPanel('g-', s.a, s.y, TL, { n: s.c.n, titleA: 'gracze', titleB: 'druga metryka (ms)', color2, labelColor2: lab2 });
    const xs = shown(s.a, v), ys = shown(s.y, v);
    actors.push(...scatterPanel('s-', xs, ys, SC, {
      xTitle: v === 'poziomy' ? 'gracze' : 'zmiana graczy', yTitle: v === 'poziomy' ? 'druga metryka (ms)' : 'zmiana drugiej', color: link ? 'orange' : 'blue',
      sym: v !== 'poziomy', lag, label: `korelacja ${fmtR(c.r[v])}`, r: c.r[v],
    }));
    if (v !== 'poziomy') actors.push(...changesPanel('z-', xs, ys, BL, { n: s.c.n, lag, titleA: 'zmiana graczy', titleB: 'zmiana drugiej (ms)', color2, labelColor2: lab2 }));
    else actors.push({ kind: 'labels', id: 'z-wskazowka', items: [{ key: 'w', pos: [-3.4, -5.6, 0], text: 'Przełącz „widok” na zmiany, żeby zobaczyć je tutaj.', style: 'muted', anchor: 'center' }] });
    if (s.sim) {
      const rs = statsOf(s.sim, v);
      actors.push(...histPanel('h-', rs, HI, { shown: rs.length, scaleMax: Math.max(...histCounts(rs)), marker: c.r[v], title: `${fmtInt(rs.length)} par: ${v === 'poziomy' ? 'poziomy' : 'zmiany'}` }));
    }
    return { camera: CAM_STEPS, actors, caption: s.sim ? `Niebieskie słupki: korelacje z ${fmtInt(s.sim.level.length)} par o tych samych ustawieniach. Pas ±${fmtNum(BAND)}: rozrzut dla szeregów bez pamięci. Fioletowa kreska: bieżąca para.` : 'Cienka linia: gracze (oś po lewej). Gruba linia: druga metryka (oś po prawej). Kropki: jeden dzień.' };
  },
  readouts: (s, env): Readout[] => {
    const v = asView(env.params.widok), c = calcOf(s), [ia, ib] = c.info[v];
    const out: Readout[] = [
      { label: 'korelacja poziomów', text: `${fmtR(c.r.poziomy)}, ${pText(c.p.poziomy)}`, tag: 'korelacja', strong: v === 'poziomy' },
      { label: 'korelacja zmian dzień do dnia', text: `${fmtR(c.r.dzien)}, ${pText(c.p.dzien)}`, tag: 'korelacja', strong: v === 'dzien' },
      { label: 'korelacja zmian tydzień do tygodnia', text: `${fmtR(c.r.tydzien)}, ${pText(c.p.tydzien)}`, tag: 'korelacja', strong: v === 'tydzien' },
      { label: 'autokorelacja(1) graczy (w widoku)', text: ia ? fmtR(ia.r1) : NO_VALUE, ...(ia ? { value: ia.r1 } : {}) },
      { label: 'autokorelacja(1) drugiej metryki (w widoku)', text: ib ? fmtR(ib.r1) : NO_VALUE, ...(ib ? { value: ib.r1 } : {}) },
      { label: 'efektywna liczebność graczy (w widoku)', text: ia ? fmtFixed(ia.neff, 1) : NO_VALUE, ...(ia ? { value: ia.neff } : {}) },
      { label: 'efektywna liczebność drugiej metryki (w widoku)', text: ib ? fmtFixed(ib.neff, 1) : NO_VALUE, ...(ib ? { value: ib.neff } : {}) },
    ];
    if (s.sim) {
      const sm = summarize(statsOf(s.sim, v), pointsOf(s.c.n, v));
      out.push(
        { label: `rozrzut korelacji (${fmtInt(sm.count)} par)`, text: sm.count > 1 ? fmtFixed(sm.spread, 2) : NO_VALUE },
        { label: `pary z |korelacją| > ${fmtNum(BIG)}`, text: fmtPct(sm.big, 1), value: sm.big },
        { label: `pary z |korelacją| > ${fmtNum(BAND)}`, text: fmtPct(sm.band, 1), value: sm.band },
        { label: `pary „istotne” (p < ${fmtNum(ALPHA)})`, text: fmtPct(sm.sig, 1), value: sm.sig, strong: true },
      );
    }
    return out;
  },
  actions: [{
    id: 'pary', label: `${fmtInt(PAIRS)} par`,
    *run(s, env) {
      const rng = env.rng(STREAM_SAND);
      let sim = EMPTY_STATS;
      while (sim.level.length < PAIRS) {
        sim = joinStats(sim, simulatePairs(s.c, rng, Math.min(CHUNK, PAIRS - sim.level.length)));
        if (sim.level.length < PAIRS) yield { ...s, sim };
      }
      return { ...s, sim };
    },
    progress: (s) => (s.sim ? s.sim.level.length / PAIRS : 0),
  }],
  intro: `Domyślnie: dwa niezależne błądzenia po ${fmtInt(N_DAYS)} dni, czyli gracze i druga metryka bez żadnego związku. Zmieniaj ziarno (pole „Ziarno” pod sceną): korelacja poziomów skacze, a zmian dzień do dnia zwykle zostaje blisko zera. Przełącz „widok” na zmiany. Przesuń „pamięć szeregów” w stronę 0: szereg wraca do poziomu i pozorna korelacja poziomów zwykle znika. Ustaw „siłę prawdziwego związku” na ${fmtNum(C_SLOPE)}: korelacja zmian zostaje. Przy „pamięci szeregów” 0 włącz „wspólny rytm tygodniowy”: zmiany dzień do dnia wciąż korelują, a zmiany tydzień do tygodnia już nie. Akcja „${fmtInt(PAIRS)} par” pokazuje rozkład korelacji dla bieżących ustawień i odsetek „istotnych” par.`,
};
