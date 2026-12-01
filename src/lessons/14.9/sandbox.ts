/**
 * 14.9 — piaskownica: własny świat wyzwań, ściąganie z siłą z danych albo ręczną, 10× danych, 1 000 powtórzeń.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { median, spearman } from '../../stats/describe';
import { G, MORE, N_MAX, N_MIN, PRIOR_STRENGTH, STREAM_SAND, STREAM_SAND_MORE, TRUE_SD, autoStrength, drawSand, more10, outside, rates, rmse, shrunk, winnerOf, placeOf, type SandWorld } from './model';
import { fr, linAxis, logAxis, meanLabel, plotScene, xLin, xLog, type Dot } from './scene';

export const REPEATS = 1000;
const SD_MAX = 0.15;
const CHUNK = 100;
export interface SandState { w: SandWorld; k10: number[] | null; rep: { done: number; stays: number; winnerN: number[] } | null }

const p = (env: Env, id: string): number => Number(env.params[id]);
/** Bieżące dane: po akcji „10× danych” porażki i podejścia dziesięciokrotne. */
const current = (d: SandState): { k: number[]; n: number[] } => (d.k10 ? { k: d.k10, n: d.w.n.map((v) => MORE * v) } : { k: d.w.k, n: d.w.n });
function estimate(d: SandState, env: Env): { center: number; strength: number } {
  const { k, n } = current(d), auto = autoStrength(k, n);
  return env.params.auto ? auto : { center: auto.center, strength: p(env, 'sila') };
}
const fmtStrength = (s: number): string => (Number.isFinite(s) ? fmtInt(Math.round(s)) : '∞ (rozrzut prawdziwy ≤ 0: wszystko do średniej)');

export const sandbox: Demo<SandState> = {
  params: [
    { id: 'g', label: 'liczba wyzwań', kind: 'slider', default: G, min: 10, max: 200, step: 10, format: (v) => fmtInt(v) },
    { id: 'nMin', label: 'najmniej podejść', kind: 'slider', default: N_MIN, min: 5, max: 200, step: 5, format: (v) => fmtInt(v) },
    { id: 'nMax', label: 'najwięcej podejść', kind: 'slider', default: N_MAX, values: [1000, 2000, 5000, 10000, 20000, 50000, 100000], format: (v) => fmtInt(v) },
    { id: 'sd', label: 'odchylenie prawdziwych odsetków', kind: 'slider', default: Number(TRUE_SD.toFixed(3)), min: 0, max: SD_MAX, step: 0.001, format: (v) => fmtFixed(v, 3) },
    { id: 'auto', label: 'siła przekonania z danych', kind: 'toggle', default: true },
    { id: 'sila', label: 'siła przekonania (ręcznie)', help: 'Działa, gdy „siła przekonania z danych” jest wyłączona.', kind: 'slider', default: PRIOR_STRENGTH, min: 0, max: 2000, step: 10, format: (v) => fmtInt(v) },
    { id: 'sciaganie', label: 'ściąganie', kind: 'toggle', default: false },
    { id: 'prawda', label: 'pokaż prawdę', kind: 'toggle', default: false },
    { id: 'os', label: 'oś pozioma', kind: 'choice', default: 'log', options: [{ value: 'log', label: 'logarytmiczna' }, { value: 'lin', label: 'liniowa' }] },
  ],
  init: (env) => ({ w: drawSand(env.rng(STREAM_SAND), p(env, 'g'), p(env, 'nMin'), p(env, 'nMax'), p(env, 'sd')), k10: null, rep: null }),
  view: (d, env) => {
    const { k, n } = current(d), est = estimate(d, env), shrinkOn = Boolean(env.params.sciaganie), log = env.params.os !== 'lin';
    const dom: [number, number] = log ? [p(env, 'nMin') / 1.25, p(env, 'nMax') * MORE * 1.25] : [0, p(env, 'nMax') * MORE];
    const xOf = log ? xLog(dom) : xLin(dom), raw = rates(k, n), win = winnerOf(k, n);
    const dots: Dot[] = raw.map((r, i) => {
      const sh = shrunk(k[i], n[i], est.strength, est.center), x = xOf(n[i]);
      return {
        key: `w${i}`, x, y: shrinkOn ? sh : r, color: shrinkOn || outside(r, n[i], est.center) ? 'orange' : 'blue', glow: i === win,
        ghost: shrinkOn ? { x, y: r } : undefined, truth: env.params.prawda ? d.w.truth[i] : undefined,
        info: `wyzwanie ${i + 1}: ${fmtInt(k[i])} / ${fmtInt(n[i])} = ${fr(r)}${shrinkOn ? `, ściągnięty ${fr(sh)}` : ''}`,
      };
    });
    return plotScene({ dots, axes: [log ? logAxis(dom) : linAxis(dom)], center: { rate: est.center, label: meanLabel(est.center) }, funnel: { xOf, dom: log ? dom : [p(env, 'nMin') / 1.25, dom[1]], center: est.center },
      caption: `${shrinkOn ? 'Pomarańczowe — wyniki ściągnięte, szare — surowe.' : 'Pomarańczowe kulki leżą poza lejkiem.'} Świeci zwycięzca rankingu surowego.${d.k10 ? ` Dane po ${fmtInt(MORE)}× więcej podejściach.` : ''}` });
  },
  readouts: (d, env) => {
    const { k, n } = current(d), est = estimate(d, env), raw = rates(k, n), sh = k.map((v, i) => shrunk(v, n[i], est.strength, est.center)), t = d.w.truth;
    const flat = t.every((v) => v === t[0]);
    const out: Readout[] = [
      { label: 'siła przekonania (porażki + sukcesy wirtualne)', text: fmtStrength(est.strength), value: Number.isFinite(est.strength) ? est.strength : undefined, strong: true },
      { label: 'średnia (łączny odsetek porażek)', text: fr(est.center), value: est.center, tag: 'srednia' },
      { label: 'błąd surowy względem prawdy', text: fr(rmse(raw, t)), value: rmse(raw, t), tag: 'surowo' },
      { label: 'błąd ściągnięty względem prawdy', text: fr(rmse(sh, t)), value: rmse(sh, t), tag: 'sciagniety' },
      flat
        ? { label: 'zgodność rankingu z prawdą (korelacja Spearmana)', text: 'brak — wszystkie prawdy są równe' }
        : { label: 'zgodność rankingu z prawdą (korelacja Spearmana)', text: `surowo ${fmtFixed(spearman(raw, t), 2)}, ściągnięte ${fmtFixed(spearman(sh, t), 2)}` },
    ];
    if (d.rep) out.push(
      { label: `zwycięzca zostaje pierwszy po ${fmtInt(MORE)}× danych`, text: `${fmtInt(d.rep.stays)} z ${fmtInt(d.rep.done)} (${fmtPct(d.rep.stays / d.rep.done)})` },
      { label: 'mediana liczby podejść zwycięzcy', text: fmtInt(Math.round(median(d.rep.winnerN))), value: Math.round(median(d.rep.winnerN)) },
    );
    return out;
  },
  actions: [
    {
      id: 'wiecej', label: `${fmtInt(MORE)}× danych`,
      *run(d, env) { return { ...d, k10: d.k10 ?? more10(d.w, env.rng(STREAM_SAND_MORE)) }; },
    },
    {
      id: 'powtorz', label: `powtórz ${fmtInt(REPEATS)} razy`,
      *run(d, env) {
        const rng = env.rng(STREAM_SAND + 10);
        let rep = { done: 0, stays: 0, winnerN: [] as number[] };
        while (rep.done < REPEATS) {
          const winnerN = [...rep.winnerN];
          let stays = rep.stays;
          for (let r = 0; r < CHUNK; r++) {
            const w = drawSand(rng, p(env, 'g'), p(env, 'nMin'), p(env, 'nMax'), p(env, 'sd')), win = winnerOf(w.k, w.n);
            const k10 = more10(w, rng);
            if (placeOf(win, k10.map((v, i) => v / w.n[i])) === 1) stays++;
            winnerN.push(w.n[win]);
          }
          rep = { done: rep.done + CHUNK, stays, winnerN };
          if (rep.done < REPEATS) yield { ...d, rep };
        }
        return { ...d, rep };
      },
      progress: (d) => (d.rep ? d.rep.done / REPEATS : 0),
    },
  ],
  intro: `Nowe, w pełni losowe wyzwania (bez A–F z kroków). Włącz „ściąganie” i porównaj błąd surowy ze ściągniętym; „pokaż prawdę” rysuje prawdziwy odsetek każdego wyzwania. Przesuń „odchylenie prawdziwych odsetków” do 0 albo do ${fmtFixed(SD_MAX, 2)} i patrz na siłę przekonania. „Powtórz ${fmtInt(REPEATS)} razy” sprawdza, jak często zwycięzca rankingu surowego zostaje pierwszy po ${fmtInt(MORE)}× danych.`,
};
