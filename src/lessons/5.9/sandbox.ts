/** Lekcja 5.9 — piaskownica: dowolne szanse dla zwykłych i błędów, liczba błędów dnia, wagi włączone albo nie. */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { Demo, Env, Readout } from '../../engine/types';
import { sd } from '../../stats/describe';
import { ERROR_COUNT, MS_DIGITS, NORMAL_COUNT, PCT_DIGITS, P_ERROR, P_NORMAL, SIM_DAYS, STREAM_DAY, STREAM_SIM, type Day, drawDay, estimates, simulateTotals } from './model';
import { LEN, X0, sceneOf } from './scene';

export interface SandboxState { day: Day; sims: number[] | null }
/** Pół szerokości osi „200 dni” wokół prawdy (zdarzeń). */
export const SIM_HALF = 30_000;
const CHUNK = 50;

const params = (env: Env) => ({
  pN: Number(env.params.pN ?? 100 * P_NORMAL) / 100,
  pE: Number(env.params.pE ?? 100 * P_ERROR) / 100,
  nError: Number(env.params.nError ?? ERROR_COUNT),
  weighted: env.params.weighted !== false,
});

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'pN', label: 'Szansa dla zwykłych', kind: 'slider', default: 100 * P_NORMAL, min: 1, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'pE', label: 'Szansa dla błędów', kind: 'slider', default: 100 * P_ERROR, min: 1, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'nError', label: 'Liczba błędów dnia', kind: 'slider', default: ERROR_COUNT, min: 300, max: 30_000, step: 100, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'weighted', label: 'Z wagami', kind: 'toggle', default: true },
  ],
  init: (env) => {
    const p = params(env);
    return { day: drawDay(env.rng(STREAM_DAY), p.pN, p.pE, p.nError), sims: null };
  },
  view: (s, env) => {
    const w = params(env).weighted;
    const spec = sceneOf({ day: s.day, stretch: w ? 1 : 0, weighted: w ? 1 : 0, mode: 'pasy', caption: w ? 'Szerokość klocka tabeli = wiersze × waga.' : 'Bez wag: każdy wiersz liczy się jako jedno zdarzenie.' });
    if (s.sims) {
      const total = NORMAL_COUNT + s.day.nError, lo = total - SIM_HALF, xOf = (v: number): number => X0 + (Math.min(Math.max(v, lo), total + SIM_HALF) - lo) / (2 * SIM_HALF) * LEN;
      spec.actors.push(
        { kind: 'axis', id: 'os-dni', from: [X0, -4.3, 0], to: [X0 + LEN, -4.3, 0], ticks: axisTicks([lo, total + SIM_HALF], 4, fmtInt), tickDir: [0, -1, 0], title: `suma z wag w ${fmtInt(s.sims.length)} dniach (prawda ${fmtInt(total)})` },
        { kind: 'blocks', id: 'dni', shape: 'sphere', items: s.sims.map((v, i) => ({ key: i, pos: [xOf(v), -4.05 + 0.12 * (i % 4), 0.3], size: 0.1, color: 'accent', tags: ['dni'] })) },
      );
    }
    return spec;
  },
  readouts: (s) => {
    const e = estimates(s.day);
    const out: Readout[] = [
      { label: 'wierszy w próbie', text: fmtInt(e.rows), value: e.rows },
      { label: 'suma wag', text: fmtInt(e.weightSum), value: Math.round(e.weightSum), strong: true, tag: 'wagi' },
      { label: 'odsetek błędów bez wag', text: fmtPct(e.naiveShare, PCT_DIGITS), value: e.naiveShare },
      { label: 'odsetek błędów z wagami', text: fmtPct(e.weightedShare, PCT_DIGITS), value: e.weightedShare, strong: true },
      { label: 'średnia bez wag', text: `${fmtFixed(e.naiveMean, MS_DIGITS)} ms`, value: e.naiveMean },
      { label: 'średnia z wagami', text: `${fmtFixed(e.weightedMean, MS_DIGITS)} ms`, value: e.weightedMean, strong: true },
      { label: 'efektywna liczebność Kisha', text: fmtInt(e.kish), value: Math.round(e.kish), tag: 'kish' },
      { label: 'wierszy na jeden efektywny', text: fmtFixed(e.rowsPerEffective, 2), value: e.rowsPerEffective },
    ];
    if (s.sims && s.sims.length > 1) {
      const r = sd(s.sims, 1);
      out.push({ label: `rozrzut sumy z wag (${fmtInt(s.sims.length)} dni)`, text: fmtInt(r), value: Math.round(r) });
    }
    return out;
  },
  actions: [{
    id: 'dni', label: `Losuj ${SIM_DAYS} dni`,
    *run(s, env) {
      const p = params(env), rng = env.rng(STREAM_SIM), sims: number[] = [];
      while (sims.length < SIM_DAYS) {
        sims.push(...simulateTotals(rng, p.pN, p.pE, p.nError, Math.min(CHUNK, SIM_DAYS - sims.length)));
        if (sims.length < SIM_DAYS) yield { ...s, sims: [...sims] };
      }
      return { ...s, sims };
    },
    progress: (s) => (s.sims?.length ?? 0) / SIM_DAYS,
  }],
  intro: `Ustaw równe szanse dla obu typów: wagi się wyrównają, wynik bez wag zrówna się z ważonym, a efektywna liczebność Kisha z liczbą wierszy. Przycisk „Losuj ${SIM_DAYS} dni” pokazuje, jak bardzo suma z wag skacze z dnia na dzień (więcej o tym w lekcji 5.22).`,
};
