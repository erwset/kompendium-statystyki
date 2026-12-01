/**
 * Lekcja 8.G3 — piaskownica: nowy świat „gracze × czas klatki” z pamięcią o ustawianej sile.
 * Wykres z prostą, reszty w czasie, odczyt DW (tablica tylko dla 40 punktów, inaczej przybliżone p), akcja „1 000 światów”
 * pokazująca, o ile wzór na błąd nachylenia jest za mały przy tych ustawieniach.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import { durbinWatson } from '../../stats/htest';
import { DW_NO_MEMORY, LEVEL, N, WORLD, ZONE_TEXT, drawWorld, fitLine, lag1, olsFast, summarize, zoneOf, type Fit, type WorldSpec } from './model';
import { barsActors, scatterActors, zonesActors } from './scene';

const N_VALUES = [10, 20, 40, 80, 160];
const WORLDS = 1000;
const CHUNK = 50;
const STREAM_SANDBOX = 3;
const STREAM_WORLDS = 4;
const SLOPE_DEFAULT = 0.24;

interface Sums {
  done: number;
  sum: number;
  sumSq: number;
  seSum: number;
}

interface SandboxState {
  spec: WorldSpec;
  x: number[];
  y: number[];
  fit: Fit;
  dw: number;
  p: number;
  r1: number;
  worlds: Sums | null;
}

function specOf(env: Env): WorldSpec {
  const p = env.params;
  return { ...WORLD, n: Number(p.n), phiX: Number(p.phiX), phiE: Number(p.phiE), slope: Number(p.slope) };
}

const padDomain = (xs: readonly number[], step: number): [number, number] => [Math.floor((Math.min(...xs) - 0.01) / step) * step, Math.ceil((Math.max(...xs) + 0.01) / step) * step];

const BAND_SCATTER = { x0: -11.2, x1: -0.3, y0: 0.8, y1: 9.6 };
const BAND_BARS = { x0: 0.3, x1: 11.2, y0: 0.8, y1: 9.6 };
const BAND_ZONES = { x0: -11.2, x1: 11.2, y0: -5.8, y1: -2.5 };

export const sandbox: Demo<SandboxState> = {
  intro:
    `Piaskownica losuje nowy świat z pamięcią o sile z suwaków (liczba graczy i szum pamiętają poprzednią minutę), bez przeskalowania do liczb z kroków, więc nawet przy ustawieniach domyślnych liczby się różnią. Inne losowanie: pole „Ziarno” pod sceną. Zmniejsz pamięć szumu do zera i patrz, jak DW wraca w okolice ${fmtInt(DW_NO_MEMORY)} (przy małej liczbie minut mocno skacze). Przycisk „${fmtInt(WORLDS)} światów” pokazuje, ile razy wzór zaniża błąd nachylenia przy bieżących ustawieniach.`,
  params: [
    { id: 'n', label: 'minut', kind: 'slider', default: N, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'phiX', label: 'pamięć liczby graczy', kind: 'slider', default: WORLD.phiX, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'phiE', label: 'pamięć szumu', kind: 'slider', default: WORLD.phiE, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'slope', label: 'prawdziwe nachylenie (ms na gracza)', kind: 'slider', default: SLOPE_DEFAULT, min: 0, max: 0.4, step: 0.02, format: (v) => fmtFixed(v, 2) },
  ],
  init: (env) => {
    const spec = specOf(env);
    const d = drawWorld(spec, env.rng(STREAM_SANDBOX));
    const fit = fitLine(d.x, d.y);
    const t = durbinWatson(fit.residuals);
    return { spec, x: d.x, y: d.y, fit, dw: t.statistic, p: t.pValue, r1: lag1(fit.residuals), worlds: null };
  },
  view: (s) => {
    const e = s.fit.residuals;
    const yMax = Math.max(3, Math.ceil(Math.max(...e.map((v) => Math.abs(v)))));
    const labels: LabelItem[] = [];
    if (s.worlds) {
      const w = summarize(s.worlds.done, s.worlds.sum, s.worlds.sumSq, s.worlds.seSum);
      labels.push({ key: 'w1', pos: [-11.2, -8.2, 0], text: `${fmtInt(w.worlds)} światów: nachylenie skacze o ${fmtFixed(w.spread, 4)} ms na gracza`, style: 'value', anchor: 'left' });
      labels.push({ key: 'w2', pos: [-11.2, -9.1, 0], text: `wzór obiecywał średnio ${fmtFixed(w.naive, 4)}: ${fmtFixed(w.factor, 2)} raza za mało`, style: 'normal', anchor: 'left' });
    }
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors: [
        ...scatterActors({ id: 'pias-wykres', band: BAND_SCATTER, x: s.x, y: s.y, fit: s.fit, xDomain: padDomain(s.x, 5), yDomain: padDomain(s.y, 2), segments: 1 }),
        ...barsActors({ id: 'pias-reszty', band: BAND_BARS, e, xTitle: 'minuta (kolejność w czasie)', clamps: 1, yMax }),
        ...zonesActors('pias', BAND_ZONES, s.dw, { table: s.spec.n === N }),
        { kind: 'labels', id: 'pias-swiaty', items: labels },
      ],
      caption: s.spec.n === N ? 'Wykres z prostą, reszty w czasie i pasek DW z granicami tablicy.' : `Wykres z prostą, reszty w czasie i pasek DW (granice tablicy tylko dla ${fmtInt(N)} punktów).`,
    };
  },
  readouts: (s) => {
    // Pamięć reszt szkodzi nachyleniu tylko razem z pamięcią cechy: przybliżony mnożnik rozrzutu = √((1 + φx·φe) / (1 − φx·φe)).
    const approxReadout = (px: number, pe: number): Readout => {
      const k = Math.sqrt((1 + px * pe) / (1 - px * pe));
      return {
        label: 'mnożnik z przybliżenia: pierwiastek z (1 + pamięć graczy × pamięć szumu) / (1 − to samo)',
        text: `√((1 + ${fmtFixed(px, 2)} × ${fmtFixed(pe, 2)}) / (1 − ${fmtFixed(px, 2)} × ${fmtFixed(pe, 2)})) = ${fmtFixed(k, 2)}${px === 0 ? ' — bez pamięci graczy niskie DW nie zwęża przedziału' : ''}`,
        value: k,
      };
    };
    const f = s.fit;
    const out: Readout[] = [
      { label: 'nachylenie', text: `${fmtFixed(f.slope, 3)} ms na gracza`, value: f.slope },
      { label: `przedział ${fmtPct(LEVEL)} ze wzoru`, text: `${fmtFixed(f.lower, 3)} … ${fmtFixed(f.upper, 3)} ms na gracza` },
      { label: 'statystyka DW', text: fmtFixed(s.dw, 3), value: s.dw, strong: true },
      s.spec.n === N
        ? { label: 'odczyt z tablicy', text: ZONE_TEXT[zoneOf(s.dw)], strong: true }
        : { label: 'wartość p (przybliżona, bez granic tablicy)', text: fmtP(s.p), strong: true },
      { label: 'autokorelacja reszt przy opóźnieniu 1', text: fmtFixed(s.r1, 3), value: s.r1 },
      { label: '2 × (1 − autokorelacja)', text: fmtFixed(2 * (1 - s.r1), 3), value: 2 * (1 - s.r1) },
      approxReadout(s.spec.phiX, s.spec.phiE),
    ];
    if (s.worlds) {
      const w = summarize(s.worlds.done, s.worlds.sum, s.worlds.sumSq, s.worlds.seSum);
      out.push({ label: 'rozrzut nachylenia między światami', text: `${fmtFixed(w.spread, 4)} ms`, value: w.spread });
      out.push({ label: 'średni błąd standardowy ze wzoru', text: `${fmtFixed(w.naive, 4)} ms`, value: w.naive });
      out.push({ label: 'mnożnik (rozrzut / błąd ze wzoru)', text: fmtFixed(w.factor, 2), value: w.factor, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w: Sums = { done: 0, sum: 0, sumSq: 0, seSum: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawWorld(s.spec, rng);
          const o = olsFast(d.x, d.y);
          w = { done: w.done + 1, sum: w.sum + o.slope, sumSq: w.sumSq + o.slope * o.slope, seSum: w.seSum + o.se };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};
