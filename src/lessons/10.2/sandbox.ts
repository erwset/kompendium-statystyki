// Lekcja 10.2 — piaskownica: pamięć, rozrzut, długość, bloki, przerzedzanie, skok, rytm; akcja „1 000 dób”.
import { NO_VALUE, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, Demo, Readout } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import { acfBands } from '../../stats/timeseries';
import {
  CHUNK, DAYS, MAX_LAG, N_MIN, PHI, STREAM_DAY, STREAM_SIM, TOTAL_SD, type DayStats, type SimConfig, type SimDay, blockCov, covered,
  dayStats, drawSeries, expectedAt, halfWidth, processSeries, processedNeffSteps, r2, shortcut, share, simulateDays,
} from './model';
import { CAM_STEPS, CORR, HIST, TOP, correlogramActors, fmtHalf, fmtR, histogramActors, seriesActors } from './scene';

export interface SandboxState {
  c: SimConfig;
  xs: number[];
  p: number[];
  st: DayStats | null;
  truthNeff: number;
  truthMean: number;
  days: SimDay[];
}
const MIN_POINTS = 8;
const cfgOf = (params: Record<string, unknown>): SimConfig => ({
  n: Math.round(Number(params.n)), phi: Number(params.phi), total: Number(params.spread), jump: Number(params.jump),
  rhythm: Boolean(params.rhythm), block: Math.round(Number(params.block)), thin: Math.round(Number(params.thin)),
});
const stepMin = (c: SimConfig): number => c.block * c.thin;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'liczba punktów (minut)', kind: 'slider', default: N_MIN, min: 60, max: 2 * N_MIN, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'phi', label: 'pamięć (autokorelacja przy opóźnieniu 1)', kind: 'slider', default: PHI, min: -0.5, max: 0.99, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'spread', label: 'rozrzut (ms)', kind: 'slider', default: TOTAL_SD, min: 0.2, max: 2, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'thin', label: 'co który punkt zapisujemy', kind: 'slider', default: 1, min: 1, max: 60, step: 1, format: (v) => fmtInt(v) },
    { id: 'block', label: 'długość bloku (minuty)', kind: 'slider', default: 1, min: 1, max: 60, step: 1, format: (v) => fmtInt(v) },
    { id: 'jump', label: 'skok w połowie (ms)', kind: 'slider', default: 0, min: 0, max: 2, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'rhythm', label: 'rytm dobowy', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const c = cfgOf(env.params);
    const xs = drawSeries(c, env.rng(STREAM_DAY));
    const p = processSeries(xs, c);
    const expected = processSeries(Array.from({ length: c.n }, (_, t) => expectedAt(c, t)), c);
    const ok = p.length >= MIN_POINTS;
    return { c, xs, p, st: ok ? dayStats(p, Math.min(MAX_LAG, Math.floor(p.length / 2))) : null, truthNeff: processedNeffSteps(c.phi, c.block, c.thin, p.length), truthMean: mean(expected), days: [] };
  },
  view: (s) => {
    const c = s.c, m = s.p.length, step = stepMin(c);
    const lo = Math.floor(Math.min(...s.xs) * 2) / 2, hi = Math.max(Math.ceil(Math.max(...s.xs) * 2) / 2, lo + 1);
    const pSd = s.st ? s.st.sd : 0;
    const actors: ActorSpec[] = seriesActors('', s.p, TOP, {
      span: c.n, stepMin: step, domain: [lo, hi], mode: step === 1 ? 'line' : m <= 300 ? 'dots' : 'line', faint: step === 1 ? null : s.xs,
      mean: s.st ? s.st.mean : null, naive: s.st ? halfWidth(pSd, m) : null, honest: s.st ? halfWidth(pSd, s.st.neff) : null,
    });
    if (s.st) {
      const K = s.st.r.length - 1;
      const g0 = blockCov(c.phi, c.block, 0);
      actors.push(...correlogramActors('', s.st.r, CORR, {
        maxLag: K, rDomain: [-0.6, 1], band: acfBands(m), truth: (k) => blockCov(c.phi, c.block, k * c.thin * c.block) / g0,
        accentUntil: Math.min(K, s.st.lagsUsed), lagTicks: niceTicks(0, K, 4).filter((t) => Number.isInteger(t) && t <= K),
        lagTitle: step === 1 ? 'opóźnienie (minuty)' : `opóźnienie (punkty co ${fmtInt(step)} min)`, yAxis: true,
      }));
    }
    if (s.days.length > 0) {
      const ms = s.days.map((d) => d.pMean), sdm = ms.length > 1 ? sd(ms, 1) : 0;
      const half = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20].find((h) => h >= 4 * sdm) ?? 50;
      const meanPSd = mean(s.days.map((d) => d.pSd));
      const domain: [number, number] = [s.truthMean - half, s.truthMean + half];
      actors.push(...histogramActors('', ms, HIST, {
        domain, bins: 30, truth: s.truthMean, naive: halfWidth(meanPSd, m), honest: halfWidth(meanPSd, s.truthNeff), scaleMax: 0, labels: false,
      }).map((a) => (a.kind === 'axis' ? { ...a, ticks: axisTicks(domain, 2, (v) => fmtFixed(v, half < 0.5 ? 2 : 1)) } : a)));
    }
    return { camera: CAM_STEPS, actors, caption: s.st ? 'Na górze szereg po przetworzeniu, na dole jego korelogram (przerywana krzywa: prawda samej pamięci).' : 'Za mało punktów po przetworzeniu — zmniejsz blok albo zapisuj częściej.' };
  },
  readouts: (s): Readout[] => {
    const m = s.p.length;
    if (!s.st) return [{ label: 'punkty po przetworzeniu', text: `${fmtInt(m)} — za mało (potrzeba co najmniej ${fmtInt(MIN_POINTS)})`, strong: true }];
    const st = s.st, naive = halfWidth(st.sd, m), honest = halfWidth(st.sd, st.neff);
    const out: Readout[] = [
      { label: 'punkty po przetworzeniu', text: fmtInt(m), value: m },
      { label: 'autokorelacja(1) z danych', text: fmtR(st.r[1]), value: st.r[1] },
      { label: 'efekt schematu z danych', text: fmtFixed(st.deff, 2), value: st.deff, tag: 'suma' },
      { label: 'efekt schematu z prawdy (sama pamięć)', text: fmtFixed(m / s.truthNeff, 2), value: m / s.truthNeff },
      { label: 'efektywna liczebność (pełna suma)', text: fmtFixed(st.neff, 1), value: st.neff, strong: true },
      { label: 'efektywna liczebność (skrót z autokorelacji(1))', text: fmtFixed(shortcut(m, st.r[1]), 1), value: shortcut(m, st.r[1]) },
      { label: 'przedział naiwny', text: `±${fmtHalf(naive)} ms`, tag: 'naiwny' },
      { label: 'przedział uczciwy (efektywna liczebność z danych)', text: `±${fmtHalf(honest)} ms`, tag: 'uczciwy' },
      // jak w kroku „Odpowiedź”: z odchylenia (2 miejsca) i efektywnej liczebności (1 miejsce) w pokazanej postaci
      { label: 'przedział uczciwy (z prawdziwej pamięci)', text: `±${fmtHalf(halfWidth(r2(st.sd), Math.round(s.truthNeff * 10) / 10))} ms`, tag: 'uczciwy' },
      { label: 'uczciwy / naiwny', text: fmtFixed(honest / naive, 1), value: honest / naive },
    ];
    if (s.days.length > 0) {
      const ms = s.days.map((d) => d.pMean);
      out.push(
        { label: `odchylenie średnich (${fmtInt(s.days.length)} dób)`, text: ms.length > 1 ? `${fmtFixed(sd(ms, 1), 3)} ms` : NO_VALUE },
        { label: 'naiwny łapie prawdę', text: fmtPct(share(s.days.map((d) => covered(d.pMean, s.truthMean, halfWidth(d.pSd, m))))), tag: 'naiwny' },
        { label: 'uczciwy (z prawdziwej pamięci) łapie prawdę', text: fmtPct(share(s.days.map((d) => covered(d.pMean, s.truthMean, halfWidth(d.pSd, s.truthNeff))))), tag: 'uczciwy' },
      );
    }
    return out;
  },
  actions: [{
    id: 'doby', label: `${fmtInt(DAYS)} dób`,
    *run(s, env) {
      const rng = env.rng(STREAM_SIM);
      let days: SimDay[] = [];
      while (days.length < DAYS) {
        days = [...days, ...simulateDays(rng, Math.min(CHUNK, DAYS - days.length), s.c)];
        if (days.length < DAYS) yield { ...s, days };
      }
      return { ...s, days };
    },
    progress: (s) => s.days.length / DAYS,
  }],
  intro: `Domyślnie to doba z kroków: ${fmtInt(N_MIN)} minut, pamięć ${fmtFixed(PHI, 2)}. Zmniejsz pamięć do zera i patrz, jak przedział uczciwy zbiega do naiwnego. Włącz skok albo rytm przy pamięci 0: efekt schematu z danych rośnie, choć minuty są niezależne. Akcja „${fmtInt(DAYS)} dób” sprawdza pokrycie przedziałów.`,
};
