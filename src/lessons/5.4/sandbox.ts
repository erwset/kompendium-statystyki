/**
 * Lekcja 5.4 — piaskownica: okres rytmu, wysokość skoku, szum, krok, start, łagodny trend, okno wykresu.
 * Akcja „porównaj z prostą próbą losową”: 1 000 prostych prób tej samej liczebności (bez zwracania) — poziomy
 * histogram ich średnich obok słupków startów, na tej samej osi.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { simpleRandomSample } from '../../stats/sampling';
import { N_FRAMES, NOISE_SD, PERIOD, SPIKE_MS, STREAM_SANDBOX, TREND, WINDOW, allStarts, drawNoise, frameValues, meanOf, shown, spreadOf, type LogConfig, type StartResult } from './model';
import { msF, prob, probek, stage } from './scene';

const REPS = 1000;
const CHUNK = 100;
const WINDOWS = N_FRAMES / WINDOW;

export interface SandboxState {
  cfg: LogConfig;
  k: number;
  start: number;
  from: number;
  noise: Float64Array;
  values: Float64Array;
  results: StartResult[];
  /** Średnie prostych prób losowych (po akcji) i ile z nich gotowych. */
  srs: Float64Array | null;
  done: number;
}

const num = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && v >= lo && v <= hi ? v : d);

function init(env: Env): SandboxState {
  const cfg: LogConfig = {
    period: Math.round(num(env.params.okres, 5, 60, PERIOD)),
    spike: num(env.params.skok, 0, 20, SPIKE_MS),
    noiseSd: num(env.params.szum, 0, 3, NOISE_SD),
    trend: env.params.trend === true,
  };
  const k = Math.round(num(env.params.krok, 2, 100, PERIOD));
  const start = Math.min(k, Math.round(num(env.params.start, 1, 100, 1)));
  const from = (Math.round(num(env.params.okno, 1, WINDOWS, 1)) - 1) * WINDOW + 1;
  const noise = drawNoise(env.rng(STREAM_SANDBOX));
  return { cfg, k, start, from, noise, values: frameValues(noise, cfg), results: allStarts(noise, k, cfg), srs: null, done: 0 };
}

const current = (s: SandboxState): StartResult => s.results[s.start - 1];

/** Start najdalej od prawdy (z szumem) i ile startów ma tę samą odległość. */
function worst(s: SandboxState): { r: StartResult; ties: number } {
  const truth = meanOf(s.values);
  let best = s.results[0];
  for (const r of s.results) if (Math.abs(r.mean - truth) > Math.abs(best.mean - truth)) best = r;
  const d = Math.abs(best.mean - truth);
  return { r: best, ties: s.results.filter((r) => Math.abs(Math.abs(r.mean - truth) - d) < 1e-9).length };
}

/** Oś wyników: obejmuje wszystkie średnie startów, prawdę i (po akcji) średnie prób losowych. */
function domainOf(s: SandboxState): [number, number] {
  const xs = [...s.results.map((r) => r.mean), meanOf(s.values)];
  if (s.srs) for (let i = 0; i < s.done; i++) xs.push(s.srs[i]);
  let lo = Math.min(...xs);
  let hi = Math.max(...xs);
  const pad = Math.max(0.2, (hi - lo) * 0.12);
  lo -= pad;
  hi += pad;
  const step = hi - lo > 6 ? 1 : 0.1;
  return [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
}

function view(s: SandboxState): SceneSpec {
  const c = current(s);
  const domain = domainOf(s);
  const caption =
    s.done > 0
      ? `Szare poziome słupki: średnie z ${prob(s.done)} losowych po ${probek(c.size)} — ta sama oś co słupki startów.`
      : `Krok ${fmtInt(s.k)}, start ${fmtInt(s.start)}, rytm co ${fmtInt(s.cfg.period)} klatek. Słupek nad kwadratem = średnia przy tym starcie.`;
  return stage({
    values: s.values,
    from: s.from,
    k: s.k,
    start: s.start,
    starts: { results: s.results, k: s.k, count: s.k, current: s.start, domain },
    truth: meanOf(s.values),
    title: `Czas klatki (ms): klatki ${fmtInt(s.from)}–${fmtInt(s.from + WINDOW - 1)} z ${fmtInt(N_FRAMES)}`,
    startsTitle: `Średnia (ms) przy każdym starcie (krok ${fmtInt(s.k)})`,
    read: `start ${fmtInt(s.start)}: ${msF(c.mean, 2)}`,
    caption,
    side: s.srs ? { values: s.srs.subarray(0, s.done), title: 'proste próby losowe' } : null,
  });
}

function formulas(s: SandboxState): LiveFormula[] {
  const c = current(s);
  const total = shown(c.mean * c.size, 1);
  return [
    {
      result: { label: 'średnia z próby', value: total / c.size, text: fmtFixed(total / c.size, 2), tag: 'zapisane' },
      expr: [{ label: 'suma zapisanych czasów (ms)', value: total, text: fmtFixed(total, 1), tag: 'zapisane' }, '/', { label: 'liczba próbek', value: c.size, text: fmtInt(c.size) }],
    },
  ];
}

function readouts(s: SandboxState): Readout[] {
  const c = current(s);
  const truth = meanOf(s.values);
  const avg = meanOf(s.results.map((r) => r.mean));
  const w = worst(s);
  const share = c.spikes / c.size;
  const out: Readout[] = [
    { label: 'liczba próbek', text: fmtInt(c.size), value: c.size },
    { label: 'udział skoków w próbie', text: `${fmtInt(c.spikes)} z ${fmtInt(c.size)} (${fmtPct(share, 1)})` },
    { label: 'średnia z próby', text: msF(c.mean, 2), value: shown(c.mean, 2), tag: 'zapisane', strong: true },
    { label: 'prawda (cały log)', text: msF(truth, 2), value: shown(truth, 2), tag: 'prawda', strong: true },
    { label: 'średnia po wszystkich startach', text: msF(avg, 2), value: shown(avg, 2) },
    { label: w.ties > 1 ? `najgorszy start (jeden z ${fmtInt(w.ties)} o tym samym wyniku)` : 'najgorszy start', text: `${fmtInt(w.r.start)}: ${msF(w.r.mean, 2)}` },
    { label: `rozrzut wyników po ${fmtInt(s.k)} startach`, text: msF(spreadOf(s.results.map((r) => r.mean)), 3), value: shown(spreadOf(s.results.map((r) => r.mean)), 3), tag: 'starty' },
  ];
  if (s.done > 1) {
    const sd = spreadOf(s.srs!.subarray(0, s.done));
    out.push({ label: `rozrzut ${prob(s.done)} losowych`, text: msF(sd, 3), value: shown(sd, 3), tag: 'losowe' });
  } else out.push({ label: 'rozrzut prostych prób losowych', text: 'jeszcze nie policzony' });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'okres', label: 'Okres rytmu (klatki)', kind: 'slider', default: PERIOD, min: 5, max: 60, step: 1, format: (v) => `co ${fmtInt(v)} klatek` },
    { id: 'skok', label: 'Wysokość skoku', kind: 'slider', default: SPIKE_MS, min: 0, max: 20, step: 1, format: (v) => msF(v, 0) },
    { id: 'szum', label: 'Szum (odchylenie)', kind: 'slider', default: NOISE_SD, min: 0, max: 3, step: 0.5, format: (v) => msF(v, 1) },
    { id: 'krok', label: 'Krok', kind: 'slider', default: PERIOD, min: 2, max: 100, step: 1, format: (v) => `co ${fmtInt(v)}. klatka` },
    { id: 'start', label: 'Start', help: 'Od 1 do kroku; większa wartość jest przycinana do kroku.', kind: 'slider', default: 1, min: 1, max: 100, step: 1, format: (v) => `klatka ${fmtInt(v)}` },
    { id: 'trend', label: `Łagodny trend (${fmtInt(TREND[0])} → ${msF(TREND[1], 0)} w ciągu minuty)`, kind: 'toggle', default: false },
    { id: 'okno', label: 'Okno wykresu', kind: 'slider', default: 1, min: 1, max: WINDOWS, step: 1, format: (v) => `klatki ${fmtInt((v - 1) * WINDOW + 1)}–${fmtInt(v * WINDOW)}` },
  ],
  init,
  view,
  formulas,
  readouts,
  actions: [
    {
      id: 'porownaj',
      label: `Porównaj z prostą próbą losową (${fmtNum(REPS)})`,
      *run(s, env) {
        const n = current(s).size;
        const parent = env.rng(STREAM_SANDBOX + 1);
        const srs = new Float64Array(REPS);
        let done = 0;
        while (done < REPS) {
          const to = Math.min(REPS, done + CHUNK);
          for (let j = done; j < to; j++) {
            const idx = simpleRandomSample(N_FRAMES, n, parent.fork()).indices;
            let sum = 0;
            for (let i = 0; i < idx.length; i++) sum += s.values[idx[i]];
            srs[j] = sum / idx.length;
          }
          done = to;
          if (done < REPS) yield { ...s, srs: srs.slice(), done };
        }
        return { ...s, srs, done };
      },
      progress: (s) => s.done / REPS,
    },
  ],
  intro: `Sprawdź: krok równy okresowi i start na skoku — wynik ucieka daleko od prawdy. Potem ustaw skok i szum na 0, włącz trend i porównaj z prostą próbą losową: słupki startów leżą dużo ciaśniej niż jej wyniki.`,
};
