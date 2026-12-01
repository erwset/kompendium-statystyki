// Lekcja 10.7 — piaskownica: własny szereg, podział binarny, przedziały dat, akcja „1 000 szeregów”.
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  CONF, NOISE_SD, PENALTY_DEFAULT, SANDBOX_DEFAULT, SEG_MIN, SIM_COUNT, STREAM_SANDBOX, STREAM_SIM, bestRejected, changeDays, changeInterval, countChanges,
  defaultPenalty, makeSeries, round2, segment, type SegResult, type SeriesCfg,
} from './model';
import { chartScene, fmtDays, fmtV } from './scene';

export interface SandboxState {
  cfg: SeriesCfg;
  xs: number[];
  truth: number[];
  minSize: number;
  seg: SegResult;
  auto: boolean;
  intervals: Array<{ best: number; lo: number; hi: number; p: number }>;
  sim: { done: number; exact: number; hist: number[] } | null;
}

export const cfgOf = (env: Env): SeriesCfg => ({
  n: Number(env.params.n ?? SANDBOX_DEFAULT.n), changes: Number(env.params.zmiany ?? SANDBOX_DEFAULT.changes), size: Number(env.params.wielkosc ?? SANDBOX_DEFAULT.size),
  noise: Number(env.params.szum ?? NOISE_SD), memory: Number(env.params.pamiec ?? 0), trend: Boolean(env.params.trend ?? false), slope: Number(env.params.nachylenie ?? SANDBOX_DEFAULT.slope),
});
const penaltyOf = (env: Env, xs: readonly number[]): number => (env.params.karaAuto === false ? Number(env.params.kara ?? PENALTY_DEFAULT) : defaultPenalty(xs));

function init(env: Env): SandboxState {
  const cfg = cfgOf(env), minSize = Number(env.params.odcinek ?? SEG_MIN);
  const { xs, days } = makeSeries(cfg, env.rng(STREAM_SANDBOX));
  const seg = segment(xs, penaltyOf(env, xs), minSize);
  return { cfg, xs, truth: days, minSize, seg, auto: env.params.karaAuto !== false, intervals: seg.changes.map((_, i) => changeInterval(xs, seg.changes, i, minSize)), sim: null };
}

const changesText = (ch: readonly number[]): string => (ch.length ? `przed ${ch.length === 1 ? 'dniem' : 'dniami'} ${fmtList(ch.map((c) => fmtInt(c)))}` : 'brak');

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczba dni', kind: 'slider', default: SANDBOX_DEFAULT.n, min: 30, max: 200, step: 1, format: (v) => fmtInt(v) },
    { id: 'zmiany', label: 'Liczba zmian', help: `Przy ${fmtInt(SANDBOX_DEFAULT.n)} dniach zmiany wypadają przed dniami ${fmtList(changeDays(SANDBOX_DEFAULT.n, 3).map((d) => fmtInt(d)))} (w dół, w górę, w dół); przy innej długości w tych samych miejscach względem długości.`, kind: 'slider', default: SANDBOX_DEFAULT.changes, min: 0, max: 3, step: 1, format: (v) => fmtInt(v) },
    { id: 'wielkosc', label: 'Wielkość zmian', kind: 'slider', default: SANDBOX_DEFAULT.size, min: 0, max: 2, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'szum', label: 'Szum dnia', kind: 'slider', default: NOISE_SD, min: 0.2, max: 1.5, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'pamiec', label: 'Pamięć szumu', help: 'Korelacja szumu sąsiednich dni (zob. 10.2).', kind: 'slider', default: 0, min: 0, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'trend', label: 'Trend zamiast skoków', kind: 'toggle', default: false },
    { id: 'nachylenie', label: 'Trend na dzień', help: 'Działa przy włączonym „Trend zamiast skoków”.', kind: 'slider', default: SANDBOX_DEFAULT.slope, min: -0.05, max: 0.05, step: 0.01, format: (v) => `${fmtFixed(v, 2)} ms` },
    { id: 'karaAuto', label: 'Kara ze wzoru', help: '3 × wariancja szumu z różnic × ln(liczba dni).', kind: 'toggle', default: true },
    { id: 'kara', label: 'Kara ręczna', help: 'Działa przy wyłączonym „Kara ze wzoru”.', kind: 'slider', default: round2(PENALTY_DEFAULT), min: 0.1, max: 20, step: 0.01, scale: 'log', format: (v) => fmtNum(v, 2) },
    { id: 'odcinek', label: 'Najmniejszy odcinek', kind: 'slider', default: SEG_MIN, min: 2, max: 10, step: 1, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') },
  ],
  init,
  view(s) {
    let lo = Infinity, hi = -Infinity;
    for (const v of s.xs) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const hist = s.sim ? { p: s.sim.hist.map((c) => c / Math.max(1, s.sim!.done)), title: 'szeregi ze zmianą w dniu' } : null;
    return chartScene({
      xs: s.xs, axisDays: s.cfg.n, changes: s.seg.changes, meanLabels: s.seg.changes.length <= 4, truth: s.truth, probs: hist,
      yDomain: [Math.floor(lo - 0.3), Math.ceil(hi + 0.3)],
      caption: s.sim ? `Dolne słupki: w jakiej części z ${fmtInt(s.sim.done)} szeregów algorytm wskazał zmianę w danym dniu.` : 'Kreski pionowe: znalezione zmiany. Przerywane: prawdziwe zmiany z generatora.',
    });
  },
  readouts(s) {
    const rej = bestRejected(s.seg);
    const out: Readout[] = [
      { label: s.auto ? 'kara (ze wzoru)' : 'kara (ręczna)', text: fmtV(s.seg.penalty), value: s.seg.penalty },
      { label: 'znalezione zmiany', text: changesText(s.seg.changes), strong: true },
      { label: 'średnie odcinków', text: s.seg.means.map((m) => `${fmtV(m)} ms`).join(' · ') },
      ...s.intervals.map((r, i): Readout => ({ label: `przedział ${fmtPct(CONF)}, zmiana ${i + 1}`, text: `${fmtDays(r.lo, r.hi)} (najpewniej ${fmtInt(r.best)}, ${fmtPct(r.p)})` })),
      { label: 'zyski przyjętych podziałów', text: s.seg.accepted.length ? s.seg.accepted.map((n) => fmtV(n.gain)).join(' · ') : 'brak' },
      { label: 'zysk najlepszego odrzuconego', text: rej ? `${fmtV(rej.gain)} (przed dniem ${fmtInt(rej.tau!)})` : 'brak' },
      { label: 'prawdziwe zmiany', text: s.cfg.trend ? 'brak (równy trend)' : changesText(s.truth) },
    ];
    if (s.sim) out.push({ label: `dokładnie ${fmtCount(s.cfg.trend ? 0 : s.cfg.changes, 'zmiana', 'zmiany', 'zmian')} (z ${fmtInt(s.sim.done)})`, text: fmtPct(s.sim.exact / Math.max(1, s.sim.done), 1), value: s.sim.exact / Math.max(1, s.sim.done), strong: true });
    return out;
  },
  actions: [{
    id: 'tysiac', label: `${fmtInt(SIM_COUNT)} szeregów`,
    *run(s, env) {
      const rng = env.rng(STREAM_SIM), hist = new Array<number>(s.cfg.n).fill(0);
      const manual = env.params.karaAuto === false ? Number(env.params.kara ?? PENALTY_DEFAULT) : null;
      let done = 0, exact = 0;
      while (done < SIM_COUNT) {
        const k = Math.min(50, SIM_COUNT - done);
        const r = countChanges(s.cfg, rng, k, manual, s.minSize);
        done += k; exact += r.exact;
        for (const d of r.dates) hist[d]++;
        const next = { ...s, sim: { done, exact, hist: [...hist] } };
        if (done < SIM_COUNT) yield next; else return next;
      }
      return s;
    },
    progress: (s) => (s.sim ? s.sim.done / SIM_COUNT : 0),
  }],
  intro: `Każde ziarno (pole „Ziarno” pod sceną) to nowe losowanie szeregu. Ustawienia domyślne odpowiadają lekcji: ${fmtInt(SANDBOX_DEFAULT.n)} dni, zmiany przed dniami ${fmtList(changeDays(SANDBOX_DEFAULT.n, SANDBOX_DEFAULT.changes).map((d) => fmtInt(d)))} o ${fmtFixed(SANDBOX_DEFAULT.size, 1)} ms, szum ${fmtFixed(NOISE_SD, 1)} ms. Sprawdź, jak liczba znalezionych zmian zależy od kary, pamięci szumu i trendu, a akcją „${fmtInt(SIM_COUNT)} szeregów” — jak często algorytm trafia w prawdziwą liczbę zmian.`,
};
