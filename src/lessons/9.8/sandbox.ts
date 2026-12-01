/**
 * Piaskownica 9.8: koszyki (240 graczy) albo generator (domyślnie 400 graczy, jak w kroku 6), suwaki krzywej,
 * przycisk „najlepsza krzywa”, przełączniki: prosta z 9.1, wykres logarytmu kursu, ukryte zaangażowanie
 * i wymuszenie +10 minut (te dwa ostatnie tylko w generatorze).
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Readout } from '../../engine/types';
import { simpleRegression } from '../../stats/models';
import {
  SHIFT, chance, drawEngagementWorld, drawModelWorld, fitCloud, gainPp, groupedCloud, logLik, oddsOf, rd, N_BIG,
  type Cloud, type CloudFit,
} from './model';
import { BIN_AUX, BIN_MARKS, SPLIT, TALL, binMarksOf, sceneOf } from './scene';

export interface SbState { cloud: Cloud; fit: CloudFit; lin: { a: number; b: number }; b0: number; b1: number; best: boolean; grouped: boolean; xMax: number; at: number; logChart: boolean; showLin: boolean }

const num = (v: unknown): number => Number(v);

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'zestaw', label: 'zestaw graczy', kind: 'choice', default: 'generator', options: [{ value: 'generator', label: 'generator (dokładne minuty)' }, { value: 'koszyki', label: '240 graczy w koszykach' }] },
    { id: 'n', label: 'liczba graczy (generator)', kind: 'slider', default: N_BIG, min: 50, max: 2000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'orRatio', label: 'prawdziwy iloraz szans na 10 minut (generator)', kind: 'slider', default: 2, min: 0.5, max: 4, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'p20', label: 'prawdziwa szansa powrotu przy 20 minutach (generator)', kind: 'slider', default: 50, min: 10, max: 90, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'przesuniecie', label: 'przesunięcie (logarytm kursu przy 0 minut)', kind: 'slider', default: 0, min: -3, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'wspolczynnik', label: 'współczynnik (przyrost logarytmu kursu na minutę)', kind: 'slider', default: 0, min: -0.05, max: 0.2, step: 0.005, format: (v) => fmtFixed(v, 3) },
    { id: 'czas', label: 'czas pierwszej sesji do odczytu (min)', kind: 'slider', default: 35, min: 0, max: 60, step: 1, format: (v) => `${fmtInt(v)} min` },
    { id: 'prosta', label: 'prosta z lekcji 9.1', kind: 'toggle', default: false },
    { id: 'logarytm', label: 'wykres logarytmu kursu', kind: 'toggle', default: false },
    { id: 'zaangazowanie', label: 'ukryte zaangażowanie (generator)', kind: 'toggle', default: false },
    { id: 'wymus', label: 'wymuś +10 minut każdemu graczowi (generator)', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const p = env.params, grouped = p.zestaw === 'koszyki', shift = p.wymus ? SHIFT : 0, n = Math.round(num(p.n));
    const cloud = grouped ? groupedCloud(env) : p.zaangazowanie ? drawEngagementWorld(env, n, shift)
      : drawModelWorld(env, n, { orRatio: num(p.orRatio), p20: num(p.p20) / 100 }, shift);
    const lin = simpleRegression(cloud.minutes, cloud.returned);
    return {
      cloud, fit: fitCloud(cloud), lin: { a: lin.intercept, b: lin.slope }, b0: rd(num(p.przesuniecie), 2), b1: rd(num(p.wspolczynnik), 3),
      best: false, grouped, xMax: !grouped && shift > 0 ? 70 : 60, at: num(p.czas), logChart: Boolean(p.logarytm), showLin: Boolean(p.prosta),
    };
  },
  view: (d) => {
    const xMax = d.xMax, bins = d.grouped ? { marks: BIN_MARKS, rows: BIN_AUX } : binMarksOf(d.cloud, xMax);
    const lay = { ...(d.logChart ? SPLIT : TALL), xMax };
    const aux = d.logChart && bins.marks.length ? { fly: 1, line: 1, b0: d.b0, b1: d.b1, rows: bins.rows, probe: d.at, probeLabel: false } : null;
    return sceneOf({
      lay, cloud: d.cloud, marks: bins.marks, lin: d.showLin ? { a: d.lin.a, b: d.lin.b, grow: 1, dashed: true } : undefined, strips: d.showLin ? 1 : 0,
      curves: [{ key: 'model', b0: d.b0, b1: d.b1, color: d.best ? 'orange' : 'accent' }], probes: { b0: d.b0, b1: d.b1, ms: [d.at], labels: false }, aux,
      caption: d.best ? 'Pomarańczowa krzywa ma największą log-wiarygodność dla tych graczy.' : 'Krzywa z suwaków; kwadraty to odsetki w przedziałach.',
    });
  },
  readouts: (d): Readout[] => {
    const cur = logLik(d.cloud, d.b0, d.b1), f = d.fit, best = logLik(d.cloud, f.b0, f.b1), b1r = rd(f.b1, 4), or = Math.exp(b1r * SHIFT);
    const p = chance(d.b0, d.b1, d.at), odds = oddsOf(d.b0, d.b1, d.at), gain = gainPp(d.b0, d.b1, d.at);
    const share = f.share;
    return [
      { label: 'log-wiarygodność krzywej', text: fmtFixed(cur.total, 1), value: cur.total, strong: true },
      { label: 'log-wiarygodność najlepszej krzywej', text: fmtFixed(best.total, 1), value: best.total },
      { label: 'współczynnik z danych (na minutę)', text: fmtFixed(b1r, 4), value: b1r },
      { label: 'iloraz szans na 10 minut z danych', text: `${fmtFixed(or, 2)} (przedział 95%: od ${fmtFixed(f.lo10, 2)} do ${fmtFixed(f.hi10, 2)})` },
      { label: `szansa powrotu przy ${fmtInt(d.at)} min (krzywa)`, text: fmtPct(p, 1), value: p, strong: true },
      { label: `kurs powrotu przy ${fmtInt(d.at)} min (krzywa)`, text: fmtFixed(odds, 2), value: odds },
      { label: `przyrost szansy za kolejne ${fmtInt(SHIFT)} minut`, text: `${gain >= 0 ? '+' : '−'}${fmtFixed(Math.abs(gain), 1)} punktu procentowego` },
      { label: 'odsetek powrotów w danych', text: fmtPct(share, 1), value: share },
    ];
  },
  actions: [{
    id: 'najlepsza', label: 'Najlepsza krzywa',
    run: function* (d) {
      const f = d.fit, steps = 24;
      for (let i = 1; i < steps; i++) yield { ...d, b0: lerp(d.b0, f.b0, i / steps), b1: lerp(d.b1, f.b1, i / steps) };
      return { ...d, b0: f.b0, b1: f.b1, best: true };
    },
    progress: (d) => (d.best ? 1 : 0.5),
  }],
  intro: `Domyślnie: ${fmtInt(N_BIG)} graczy z generatora, ten sam świat co w kroku 6. Ruszaj suwakami przesunięcia i współczynnika i patrz na log-wiarygodność; przycisk „Najlepsza krzywa” ustawia krzywą z dopasowania. Włącz „ukryte zaangażowanie” i porównaj odsetek powrotów z „wymuś +10 minut” i bez tego przełącznika: w świecie, w którym minuty działają, odsetek się zmienia, w świecie zaangażowania zostaje taki sam. Suwaki liczby graczy, ilorazu szans i szansy oraz oba przełączniki światów działają tylko w generatorze. Zmieniaj też ziarno (pole „Ziarno” pod sceną).`,
};
