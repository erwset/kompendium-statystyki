import { fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  DT_LIMIT, FRAME_STEP, STREAM_JITTER, TRAP_JITTER, aliasHz, apparentFreq, directionCounts, drawNoise, faithful, frameValues, limitOf, pointSamples, rangeOf,
  replayTurns, revPerSample, sampleTimes, windowAgg, type JoinMode,
} from './model';
import { chartScene, dirWord, fDeg, fDt, fHz, fLim, fMs, fRev, fSpeed, helixScene, type ChartLine } from './scene';

type Mode = 'punkt' | 'srednia' | 'maksimum';
/** Odstęp z intro: tuż nad granicą pół obrotu (0,56 s przy 0,9 Hz). */
export const DEMO_DT = Math.ceil(DT_LIMIT * 100) / 100;
interface SandboxState {
  view: 'karuzela' | 'wykres';
  f: number; dt: number; join: JoinMode; jitter: number; top: boolean;
  times: number[];
  period: number; mode: Mode; values: Float64Array;
}

const num = (env: Env, id: string, d: number): number => (typeof env.params[id] === 'number' ? Number(env.params[id]) : d);
const on = (env: Env, id: string): boolean => env.params[id] === true || env.params[id] === 1;

function readoutsCarousel(s: SandboxState): Readout[] {
  const rev = revPerSample(s.f, s.dt), v = apparentFreq(s.f, s.dt, s.join), ok = faithful(s.f, s.dt, s.join);
  const out: Readout[] = [
    { label: 'obrót między próbkami', text: `${fRev(rev)} obrotu = ${fDeg(Number(fRev(rev).replace(',', '.')) * 360)}°`, value: rev },
    { label: 'pozorna prędkość', text: `${fSpeed(v)} obrotu/s (${dirWord(v)})`, value: v, tag: 'odtworzenie' },
    { label: 'wierne?', text: ok ? 'tak' : 'nie', strong: true },
    { label: s.join === 'right' ? 'granica (odtwarzacz zna kierunek)' : 'granica z reguły', text: `odstęp < ${fLim(s.join === 'right' ? 1 / s.f : limitOf(s.f))} s`, tag: 'granica' },
  ];
  if (s.jitter > 0) {
    const c = directionCounts(replayTurns(s.f, s.times, s.join));
    out.push({ label: 'kroki odtworzenia z drżeniem', text: `w prawo ${fmtInt(c.right)}, w lewo ${fmtInt(c.left)}` });
  }
  return out;
}

function readoutsChart(s: SandboxState): Readout[] {
  const a = aliasHz(s.period, s.dt), ok = s.dt < s.period / 2;
  const series = s.mode === 'punkt' ? pointSamples(s.values, s.dt).map((p) => p.v)
    : windowAgg(s.values, s.dt).map((w) => (s.mode === 'srednia' ? w.mean : w.max));
  const r = series.length > 0 ? rangeOf(series) : null;
  return [
    { label: 'pozorna częstotliwość zapisu punktowego', text: a < 1e-9 ? '0 Hz (rytm „zamrożony”)' : `${fRev(a)} Hz (fala co ${fmtNum(1 / a, 1)} s)`, value: a },
    { label: 'zapis punktowy wierny?', text: ok ? 'tak' : 'nie', strong: true },
    { label: 'granica z reguły', text: `odstęp < ${fLim(s.period / 2)} s`, tag: 'granica' },
    { label: 'zapisane wartości', text: r ? `od ${fMs(r.lo)} do ${fMs(r.hi)} ms` : 'odstęp dłuższy niż wykres' },
  ];
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'widok', label: 'Scena', kind: 'choice', default: 'karuzela', options: [{ value: 'karuzela', label: 'karuzela' }, { value: 'wykres', label: 'wykres wydajności' }] },
    { id: 'dt', label: 'Odstęp zapisu', kind: 'slider', default: 1, min: 0.05, max: 3, step: 0.01, format: (v) => `${fDt(v)} s` },
    { id: 'f', label: 'Częstotliwość obrotu', help: 'Karuzela.', kind: 'slider', default: 0.9, min: 0.1, max: 3, step: 0.05, format: (v) => `${fHz(v)} Hz` },
    { id: 'zawszeWPrawo', label: 'Odtwarzacz zna kierunek (zawsze w prawo)', help: 'Karuzela.', kind: 'toggle', default: false },
    { id: 'drzenie', label: 'Drżenie zegara', help: 'Karuzela: każda chwila zapisu przesunięta losowo o najwyżej tyle.', kind: 'slider', default: 0, min: 0, max: 0.1, step: 0.01, format: (v) => `± ${fDt(v)} s` },
    { id: 'gora', label: 'Widok z góry', help: 'Karuzela.', kind: 'toggle', default: false },
    { id: 'okres', label: 'Okres rytmu doczytu', help: 'Wykres wydajności.', kind: 'slider', default: 2, min: 0.5, max: 10, step: 0.5, format: (v) => `${fmtNum(v, 1)} s` },
    { id: 'tryb', label: 'Zapis', help: 'Wykres wydajności.', kind: 'choice', default: 'punkt', options: [{ value: 'punkt', label: 'punkt' }, { value: 'srednia', label: 'średnia z okna' }, { value: 'maksimum', label: 'maksimum z okna' }] },
  ],
  init: (env) => {
    const f = num(env, 'f', 0.9), dt = num(env, 'dt', 1), jitter = num(env, 'drzenie', 0), period = num(env, 'okres', 2);
    const view = env.params.widok === 'wykres' ? 'wykres' : 'karuzela';
    const mode: Mode = env.params.tryb === 'srednia' || env.params.tryb === 'maksimum' ? env.params.tryb : 'punkt';
    return {
      view, f, dt, jitter, period, mode, top: on(env, 'gora'), join: on(env, 'zawszeWPrawo') ? 'right' : 'shortest',
      times: sampleTimes(dt, undefined, jitter, env.rng(STREAM_JITTER)),
      values: view === 'wykres' ? frameValues(drawNoise(env), period) : new Float64Array(0),
    };
  },
  view: (s) => {
    if (s.view === 'karuzela') {
      return helixScene({ f: s.f, times: s.times, mode: s.join, samples: true, replay: true, top: s.top,
        caption: `Cienka helisa: karuzela w grze (${fHz(s.f)} Hz). Pomarańczowa: odtworzenie z próbek co ${fDt(s.dt)} s.` });
    }
    const dense: [number, number][] = Array.from(s.values, (v, i) => [i * FRAME_STEP, v]);
    const pts: [number, number][] = s.mode === 'punkt' ? pointSamples(s.values, s.dt).map((p) => [p.t, p.v])
      : windowAgg(s.values, s.dt).map((w) => [w.t, s.mode === 'srednia' ? w.mean : w.max]);
    const label = s.mode === 'punkt' ? 'zapis punktowy' : s.mode === 'srednia' ? 'średnia z okna' : 'maksimum z okna';
    const lines: ChartLine[] = [{ key: 'gra', pts: dense, color: 'ink', width: 1, opacity: 0.55, tags: ['prawda'] }, { key: 'zapis', pts, color: 'orange', width: 3, tags: ['zapis'] }];
    return chartScene({ x: [0, 24], y: [14, 28], xTicks: 6, yTicks: 7, yFmt: (v) => fmtInt(v), yTitle: 'czas klatki [ms]', lines,
      dots: [{ key: 'z', pts, color: 'orange', tags: ['zapis'] }],
      legend: [{ key: 'gra', text: 'czas klatki w grze', color: 'ink' }, { key: 'zapis', text: `${label} co ${fDt(s.dt)} s`, color: 'orange' }],
      caption: `Rytm doczytu co ${fmtNum(s.period, 1)} s. Pomarańczowe: to, co zapisane.` });
  },
  readouts: (s) => (s.view === 'karuzela' ? readoutsCarousel(s) : readoutsChart(s)),
  intro: `Dwie sceny: karuzela (helisa czasu) i wykres wydajności — przełącznik „Scena”. Sprawdź: przy włączonym „Odtwarzacz zna kierunek” odtworzenie jest wierne aż do prawie pełnego obrotu między próbkami, czyli reguła zależy od tego, co odtwarzacz wie z góry. Ustaw „Odstęp zapisu” na ${fDt(DEMO_DT)} s i „Drżenie zegara” na ± ${fDt(TRAP_JITTER)} s: przy obrocie bliskim pół obrotu kierunek przełącza się z próbki na próbkę (odczyt „kroki odtworzenia z drżeniem”). Na wykresie porównaj tryb „punkt” z „maksimum z okna”.`,
};
