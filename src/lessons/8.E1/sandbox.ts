/**
 * Lekcja 8.E1 — piaskownica. Plansza „starty”: generator o zadanym udziale Tarasu, liczba startów, odrodzenia
 * w tej samej strefie, scalenie Warsztatu i Areny. Plansza „Tunel”: przycięcia z nadmierną zmiennością, stopnie 4 / 3.
 * Odczyty: wkłady, chi-kwadrat, stopnie, p (krzywa i symulacja), w Cohena, reszty; akcje: 1 000 światów, symulacja dni.
 */
import { NO_VALUE, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Band } from '../../engine/testCard';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import { chiSquareGoodnessOfFit } from '../../stats/htest';
import {
  ALPHA,
  MIN_EXPECTED,
  RES_LIMIT,
  SHARES,
  TARAS,
  TUNNEL_N,
  chiCritical,
  chiOf,
  clipsAlarm,
  cohenW,
  contribsOf,
  drawClips,
  drawStarts,
  expectedOf,
  fitRaw,
  mergeWA,
  residualsOf,
  sampleMultinomial,
  startsAlarm,
  total,
  type PoissonFit,
  type StartOptions,
} from './model';
import { CLIP_NAMES, FLAT_CAM, ZONE_NAMES, ZONE_NAMES_MERGED, bars, flatNull, fmtRes, pText } from './scene';

const STREAM_SB = 41;
const STREAM_WORLDS = 42;
const STREAM_SIM = 43;
export const SB_WORLDS = 1000;
export const SB_DAYS = 2000;
const N_VALUES = [30, 60, 120, 300, 600, 1200, 3000, 6000, 15000, 30000, 60000];
export const TARAS_VALUES = [0.05, 0.08, 0.1, 0.12, 0.13, 0.14, 0.15, SHARES[TARAS], 0.18, 0.2, 0.22, 0.25, 0.3];

interface Counter {
  done: number;
  hits: number;
}
export interface SandboxState {
  board: 'starty' | 'tunel';
  opts: StartOptions;
  merged: boolean;
  counts: number[];
  over: number;
  df: number;
  fit: PoissonFit;
  worlds: Counter | null;
  sim: Counter | null;
}

const BARS_BAND: Band = { x0: -9.4, x1: 9.4, y0: 1.0, y1: 8.4 };
const NULL_BAND: Band = { x0: -9, x1: 9, y0: -7.7, y1: -0.6 };

/** Liczebności, udziały, nazwy planszy „starty” (po ewentualnym scaleniu). */
function startsView(s: SandboxState) {
  const obs = s.merged ? mergeWA(s.counts) : s.counts;
  const shares = s.merged ? mergeWA(SHARES) : [...SHARES];
  const exp = expectedOf(obs, shares);
  return { obs, shares, exp, names: s.merged ? ZONE_NAMES_MERGED : ZONE_NAMES };
}
const tunnelResult = (s: SandboxState) => (s.fit.lambda > 0 ? chiSquareGoodnessOfFit(s.fit.counts, s.fit.exp, s.df === s.fit.counts.length - 2 ? 1 : 0) : null);

export const sandbox: Demo<SandboxState> = {
  intro: `Dane piaskownicy to nowe losowanie z generatora (nie log z kroków). Plansza „starty”: ustaw prawdziwy udział Tarasu i liczbę startów — przy małym logu niewielka usterka umyka, przy dużym prawie zawsze ją widać. Przy udziale ${fmtPct(SHARES[TARAS], 1)} (generator zgodny ze specyfikacją) zwiększ odrodzenia i kliknij „${fmtInt(SB_WORLDS)} światów”. Plansza „Tunel”: porównaj odsetek alarmów przy 3 i 4 stopniach swobody.`,
  params: [
    { id: 'plansza', label: 'plansza', kind: 'choice', default: 'starty', options: [{ value: 'starty', label: 'starty w strefach' }, { value: 'tunel', label: 'przycięcia w Tunelu' }] },
    { id: 'n', label: 'liczba startów', kind: 'slider', default: 600, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'taras', label: 'prawdziwy udział Tarasu (Hol jak w specyfikacji, reszta po równo)', kind: 'slider', default: SHARES[TARAS], values: TARAS_VALUES, format: (v) => fmtPct(v, 1) },
    { id: 'odrodzenia', label: 'odrodzeń w tej samej strefie po jednym losowaniu', kind: 'slider', default: 1, min: 1, max: 10, step: 1, format: (v) => fmtInt(v) },
    { id: 'scal', label: 'scal Warsztat i Arenę', kind: 'toggle', default: false },
    { id: 'nadmiar', label: 'nadmierna zmienność przycięć (0 = czysty Poisson, 1 = silne serie)', kind: 'slider', default: 0, min: 0, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'stopnie', label: 'stopnie swobody (Tunel)', kind: 'choice', default: '3', options: [{ value: '3', label: '3 (średnia z danych odjęta)' }, { value: '4', label: '4 (bez odjęcia)' }] },
  ],
  init: (env: Env) => {
    const p = env.params;
    const opts: StartOptions = { n: Number(p.n), taras: Number(p.taras), respawns: Number(p.odrodzenia) };
    const over = Number(p.nadmiar);
    return {
      board: p.plansza === 'tunel' ? 'tunel' : 'starty',
      opts,
      merged: p.scal === true,
      counts: drawStarts(opts, env.rng(STREAM_SB)),
      over,
      df: Number(p.stopnie),
      fit: fitRaw(drawClips(TUNNEL_N, over, env.rng(STREAM_SB + 1))),
      worlds: null,
      sim: null,
    };
  },
  view: (s): SceneSpec => {
    if (s.board === 'tunel') {
      const r = tunnelResult(s);
      const b = bars({ id: 'sb', names: CLIP_NAMES, obs: s.fit.counts, exp: s.fit.exp, band: BARS_BAND, height: 4.5, vmax: Math.max(...s.fit.counts, ...s.fit.exp, 1), title: `Tunel: słupek — sesje, obrys — Poisson (${fmtFixed(s.fit.lambda, 2)})`, contribOpacity: 1, contribDigits: 2, resOpacity: 0 });
      return { camera: FLAT_CAM, actors: [...b.actors, ...(r ? flatNull(r, NULL_BAND) : [])], caption: `${fmtInt(TUNNEL_N)} sesji; nad słupkami liczba sesji i wkład. Dół: chi-kwadrat na tle rozkładu o wybranej liczbie stopni.` };
    }
    const v = startsView(s);
    const r = chiSquareGoodnessOfFit(v.obs, v.shares);
    const b = bars({ id: 'sb', names: v.names, obs: v.obs, exp: v.exp, band: BARS_BAND, height: 4.5, vmax: Math.max(...v.obs, ...v.exp, 1), title: 'starty: słupek — zaobserwowane, obrys — oczekiwane', contribOpacity: 1, contribDigits: 2, resOpacity: 1 });
    return { camera: FLAT_CAM, actors: [...b.actors, ...flatNull(r, NULL_BAND)], caption: 'Nad słupkami: liczba startów, wkład i reszta. Dół: chi-kwadrat na tle świata bez efektu.' };
  },
  readouts: (s) => {
    const out: Readout[] = [];
    if (s.board === 'tunel') {
      const f = s.fit;
      const r = tunnelResult(s);
      const raw = Math.round(f.lambda * total(f.counts)); // średnia liczona z surowych liczb (z wartościami 5+)
      out.push({ label: 'średnia przycięć z danych', text: fmtFixed(f.lambda, 2) }, { label: 'liczba sesji', text: fmtInt(total(f.counts)) });
      if (!r) {
        out.push({ label: 'uwaga', text: 'same zera — średnia 0, testu nie da się policzyć', strong: true });
        return out;
      }
      const minE = Math.min(...f.exp);
      if (minE < MIN_EXPECTED) out.push({ label: 'uwaga', text: `najmniejsze oczekiwane ${fmtFixed(minE, 1)} — poniżej ${fmtInt(MIN_EXPECTED)}, krzywa zawodzi`, strong: true });
      out.push(
        { label: `wkłady (${CLIP_NAMES.join(' / ')})`, text: contribsOf(f.counts, f.exp).map((c) => fmtFixed(c, 2)).join(' / ') },
        { label: 'chi-kwadrat', text: fmtFixed(r.statistic, 2), strong: true },
        { label: 'stopnie swobody', text: fmtInt(s.df) },
        { label: 'wartość p (krzywa)', text: pText(r.pValue), strong: true },
        { label: 'liczba przycięć (surowa)', text: fmtInt(raw) },
      );
    } else {
      const v = startsView(s);
      const r = chiSquareGoodnessOfFit(v.obs, v.shares);
      const n = total(v.obs);
      const res = residualsOf(v.obs, v.exp);
      const draws = Math.max(1, Math.round(s.opts.n / s.opts.respawns));
      out.push({ label: 'starty w logu (losowania × odrodzenia)', text: `${fmtInt(n)} (${fmtInt(draws)} × ${fmtInt(s.opts.respawns)})` });
      const minE = Math.min(...v.exp);
      if (minE < MIN_EXPECTED) out.push({ label: 'uwaga', text: `najmniejsze oczekiwane ${fmtFixed(minE, 1)} — poniżej ${fmtInt(MIN_EXPECTED)}, krzywa zawodzi; licz p z symulacji`, strong: true });
      out.push(
        { label: `wkłady (${v.names.join(' / ')})`, text: contribsOf(v.obs, v.exp).map((c) => fmtFixed(c, 2)).join(' / ') },
        { label: 'chi-kwadrat', text: fmtFixed(r.statistic, 2), strong: true },
        { label: 'stopnie swobody', text: fmtInt(r.df ?? NaN) },
        { label: `granica ${fmtPct(ALPHA)} dla ${fmtInt(r.df ?? NaN)} stopni`, text: fmtFixed(chiCritical(r.df ?? NaN), 2) },
        { label: 'wartość p (krzywa)', text: pText(r.pValue), strong: true },
        { label: 'w Cohena', text: fmtFixed(cohenW(r.statistic, n), 2), strong: true },
        { label: 'reszty', text: v.names.map((z, i) => `${z} ${fmtRes(res[i])}`).join(', ') },
        { label: 'odsetek startów na Tarasie', text: fmtPct(v.obs[TARAS] / n, 1) },
      );
      const big = v.names.filter((_, i) => Math.abs(res[i]) > RES_LIMIT);
      out.push({ label: `reszty poza ±${fmtInt(RES_LIMIT)}`, text: big.length ? fmtList(big) : NO_VALUE });
      if (s.sim) out.push({ label: `p z symulacji (${fmtInt(s.sim.done)} dni)`, text: pText((s.sim.hits + 1) / (s.sim.done + 1)), strong: true });
    }
    if (s.worlds) out.push({ label: `alarmy testu w ${fmtInt(s.worlds.done)} światach o tych ustawieniach`, text: fmtPct(s.worlds.hits / s.worlds.done, 1), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(SB_WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w: Counter = { done: 0, hits: 0 };
        for (let i = 0; i < SB_WORLDS; i++) {
          const hit = s.board === 'tunel' ? clipsAlarm(fitRaw(drawClips(TUNNEL_N, s.over, rng)), s.df) : startsAlarm(drawStarts(s.opts, rng), s.merged);
          w = { done: w.done + 1, hits: w.hits + (hit ? 1 : 0) };
          if ((i + 1) % 50 === 0 && i + 1 < SB_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / SB_WORLDS : 0),
    },
    {
      id: 'symulacja',
      label: `p z symulacji: ${fmtInt(SB_DAYS)} dni (starty)`,
      run: function* (s, env) {
        if (s.board === 'tunel') return s;
        const v = startsView(s);
        const n = total(v.obs);
        const obsChi = chiOf(v.obs, v.exp);
        const probs = v.exp.map((e) => e / n);
        const rng = env.rng(STREAM_SIM);
        let w: Counter = { done: 0, hits: 0 };
        for (let i = 0; i < SB_DAYS; i++) {
          const x = chiOf(sampleMultinomial(n, probs, rng), v.exp);
          w = { done: w.done + 1, hits: w.hits + (x >= obsChi * (1 - 1e-12) ? 1 : 0) };
          if ((i + 1) % 200 === 0 && i + 1 < SB_DAYS) yield { ...s, sim: w };
        }
        return { ...s, sim: w };
      },
      progress: (s) => (s.sim ? s.sim.done / SB_DAYS : 0),
    },
  ],
};
