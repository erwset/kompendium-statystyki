/**
 * Lekcja 1.16 — piaskownica: okno i współczynnik wygładzania, amplituda rytmu, skok, dzień wdrożenia, szum,
 * wyskoki; średnia krocząca / wykładnicze / obie, okno wsteczne / wyśrodkowane, szereg dzienny / godzinowy.
 *
 * Szereg z `generateSeries` ze strumienia kroków lekcji: przy ustawieniach domyślnych to te same dane co w krokach.
 * Pozostałe wahanie i przejście przez skok liczone z części przewidywalnej (dokładne), poziomy — z danych.
 */
import { NO_VALUE, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { AxisTick, Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import type { WindowAlign } from '../../stats/describe';
import { DAILY_PATTERN, DEFAULT_SERIES, SERIES_PRESETS, WEEKLY_PATTERN, seriesExpected, type SeriesConfig } from '../../world';
import {
  ALPHA_DEMO,
  ALPHA_SLIDER,
  AMPLITUDE,
  DAYS,
  HOURS,
  LEVEL,
  SANDBOX_WINDOW_MAX,
  SERIES_CFG,
  SHARE_90,
  SPIKE_SIZE,
  STEP_AT,
  STEP_SIZE,
  WEEK,
  WINDOW_GOOD,
  daysTo90,
  drawDaily,
  futurePoints,
  RANGE_PLACES,
  rhythmRange,
  roundTo,
  shownRange,
  round2,
  smoothEW,
  smoothMA,
  transitionMA,
} from './model';
import { CAM, DAY_CHART, ROW, dni, dniDop, fitDomain, godzin, timeScene, type Chart, type LegendItem } from './scene';

export type Method = 'srednia' | 'wykladnicze' | 'obie';

export interface SandboxState {
  hourly: boolean;
  window: number;
  alpha: number;
  amplitude: number;
  step: number;
  stepDay: number;
  noise: number;
  spikes: number;
  method: Method;
  align: WindowAlign;
  showTruth: boolean;
  /** Pomiary (dwa miejsca po przecinku) i część przewidywalna. */
  values: Float64Array;
  expected: Float64Array;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Ustawienia generatora dla bieżących suwaków. */
export function sandboxConfig(s: Pick<SandboxState, 'hourly' | 'amplitude' | 'step' | 'stepDay' | 'noise' | 'spikes'>): Partial<SeriesConfig> {
  const common = { stepSize: s.step, noiseSd: s.noise, spikeCount: s.spikes, spikeSize: SPIKE_SIZE };
  if (!s.hourly) return { ...SERIES_CFG, ...common, weeklyAmplitude: s.amplitude, stepAt: s.stepDay };
  return { ...DEFAULT_SERIES, ...SERIES_PRESETS.hourly, ...common, points: DAYS * HOURS, weeklyAmplitude: 0, dailyAmplitude: s.amplitude, stepAt: s.stepDay * HOURS };
}

const unitWord = (s: SandboxState, n: number, digits = 0): string => (s.hourly ? godzin(n, digits) : dni(n, digits));
/** Dopełniacz: „z 1 dnia”, „z 7 dni”, „z 1 godziny”, „z 24 godzin”. */
const unitGen = (s: SandboxState, n: number): string => (s.hourly ? fmtCountCase(n, 'godziny', 'godzin') : dniDop(n, 0));
const pointName = (s: SandboxState): string => (s.hourly ? 'godzina' : 'dzień');
const period = (s: SandboxState): number => (s.hourly ? HOURS : WEEK);
const pattern = (s: SandboxState): readonly number[] => (s.hourly ? DAILY_PATTERN : WEEKLY_PATTERN);
const stepIndex = (s: SandboxState): number => (s.hourly ? s.stepDay * HOURS : s.stepDay);

const rangeOf = (s: SandboxState, which: 'ma' | 'ew'): { hi: number; lo: number } =>
  rhythmRange(pattern(s), s.amplitude, (xs) => (which === 'ma' ? smoothMA(xs, s.window) : smoothEW(xs, s.alpha)));

function rangeFormula(s: SandboxState, which: 'ma' | 'ew'): LiveFormula {
  const r = rangeOf(s, which);
  const hi = roundTo(LEVEL + r.hi, RANGE_PLACES);
  const lo = roundTo(LEVEL + r.lo, RANGE_PLACES);
  const tag = which === 'ma' || s.method !== 'obie' ? 'wygladzona' : 'wygladzona-2';
  return {
    result: { label: `wahanie rytmu, które zostaje (${which === 'ma' ? 'średnia krocząca' : 'wygładzanie wykładnicze'})`, value: roundTo(hi - lo, RANGE_PLACES), text: fmtFixed(roundTo(hi - lo, RANGE_PLACES), RANGE_PLACES), tag },
    expr: [{ label: 'najwyższa wartość w okresie', value: hi, text: fmtFixed(hi, RANGE_PLACES), tag }, '−', { label: 'najniższa wartość w okresie', value: lo, text: fmtFixed(lo, RANGE_PLACES), tag }],
  };
}

/** Poziom przed i po skoku w linii wygładzonej danych (indeksy punktów albo null, gdy poza szeregiem). */
function levels(s: SandboxState, which: 'ma' | 'ew'): { before: number | null; after: number | null; bi: number; ai: number } {
  const n = s.values.length;
  const at = stepIndex(s);
  if (which === 'ma') {
    const xs = smoothMA(s.values, s.window, s.align);
    const f = futurePoints(s.window, s.align);
    const bi = at - 1 - f;
    const ai = at + s.window - 1 - f;
    const ok = (i: number): boolean => i >= 0 && i < n && Number.isFinite(xs[i]);
    return { before: ok(bi) ? xs[bi] : null, after: ok(ai) ? xs[ai] : null, bi, ai };
  }
  const xs = smoothEW(s.values, s.alpha);
  return { before: at >= 1 ? xs[at - 1] : null, after: xs[n - 1], bi: at - 1, ai: n - 1 };
}

function hourTicks(c: Chart): AxisTick[] {
  const span = c.xDomain[1] - c.xDomain[0];
  const out: AxisTick[] = [];
  for (let d = 0; d * HOURS <= c.xDomain[1]; d += WEEK) out.push({ t: (d * HOURS - c.xDomain[0]) / span, label: fmtInt(d) });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'metoda',
      label: 'Wygładzanie',
      kind: 'choice',
      default: 'srednia',
      options: [
        { value: 'srednia', label: 'średnia krocząca' },
        { value: 'wykladnicze', label: 'wykładnicze' },
        { value: 'obie', label: 'obie' },
      ],
    },
    { id: 'okno', label: 'Długość okna (punkty)', kind: 'slider', default: WINDOW_GOOD, min: 1, max: SANDBOX_WINDOW_MAX, step: 1, format: (v) => fmtInt(v) },
    {
      id: 'wyrownanie',
      label: 'Okno',
      kind: 'choice',
      default: 'trailing',
      options: [
        { value: 'trailing', label: 'wsteczne' },
        { value: 'centered', label: 'wyśrodkowane' },
      ],
    },
    { id: 'alfa', label: 'Współczynnik wygładzania', kind: 'slider', default: ALPHA_DEMO, min: ALPHA_SLIDER.min, max: ALPHA_SLIDER.max, step: ALPHA_SLIDER.step, format: (v) => fmtNum(v, 2) },
    { id: 'amplituda', label: 'Amplituda rytmu', help: 'Mnożnik rytmu tygodniowego (szereg dzienny) albo dobowego (godzinowy).', kind: 'slider', default: AMPLITUDE, min: 0, max: 2, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'skok', label: 'Skok po wdrożeniu', kind: 'slider', default: STEP_SIZE, min: -4, max: 4, step: 0.2, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'dzien', label: 'Dzień wdrożenia', kind: 'slider', default: STEP_AT, min: WEEK, max: DAYS - WEEK, step: 1, format: (v) => fmtInt(v) },
    { id: 'szum', label: 'Szum', kind: 'slider', default: SERIES_CFG.noiseSd, min: 0, max: 1.5, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'wyskoki', label: 'Liczba wyskoków', kind: 'slider', default: 0, min: 0, max: 5, step: 1, format: (v) => fmtInt(v) },
    { id: 'prawda', label: 'Pokaż część przewidywalną', kind: 'toggle', default: false },
    {
      id: 'szereg',
      label: 'Szereg',
      kind: 'choice',
      default: 'dzienny',
      options: [
        { value: 'dzienny', label: 'dzienny' },
        { value: 'godzinowy', label: 'godzinowy' },
      ],
    },
  ],
  intro: `Sprawdź trzy rzeczy. Które okna usuwają rytm tygodniowy do zera, a które przy szeregu godzinowym usuwają dobę? Jak okno wyśrodkowane zmienia dzień, w którym linia zaczyna spadać? Jak daleko od wdrożenia odsuwa się „poziom po”, gdy zmniejszasz współczynnik wygładzania?`,
  init(env) {
    const p = env.params;
    const m = p.metoda;
    const s = {
      hourly: p.szereg === 'godzinowy',
      window: Math.round(num(p.okno, WINDOW_GOOD)),
      alpha: round2(num(p.alfa, ALPHA_DEMO)),
      amplitude: num(p.amplituda, AMPLITUDE),
      step: num(p.skok, STEP_SIZE),
      stepDay: Math.round(num(p.dzien, STEP_AT)),
      noise: num(p.szum, SERIES_CFG.noiseSd),
      spikes: Math.round(num(p.wyskoki, 0)),
      method: (m === 'wykladnicze' || m === 'obie' ? m : 'srednia') as Method,
      align: (p.wyrownanie === 'centered' ? 'centered' : 'trailing') as WindowAlign,
      showTruth: p.prawda === true,
    };
    const cfg = sandboxConfig(s);
    return { ...s, values: drawDaily(env, cfg), expected: seriesExpected(cfg) };
  },
  view(s): SceneSpec {
    const n = s.values.length;
    const ma = smoothMA(s.values, s.window, s.align);
    const ew = smoothEW(s.values, s.alpha);
    const chart: Chart = { ...DAY_CHART, xDomain: [-0.5, n - 0.5], yDomain: fitDomain([s.values, s.expected]) };
    const legend: LegendItem[] = [{ key: 'surowe', text: 'pomiar', tags: ['surowe'] }];
    const maText = `średnia krocząca z ${unitGen(s, s.window)}${s.align === 'centered' ? ' (wyśrodkowana)' : ''}`;
    const ewText = `wykładnicze, współczynnik ${fmtNum(s.alpha, 2)}`;
    const maShort = `średnia z ${unitGen(s, s.window)}`;
    const ewShort = `wykładnicze ${fmtNum(s.alpha, 2)}`;
    if (s.method !== 'wykladnicze') legend.push({ key: 'wygladzona', text: maShort, color: 'accent', tags: ['wygladzona'] });
    if (s.method === 'wykladnicze') legend.push({ key: 'wygladzona', text: ewShort, color: 'accent', tags: ['wygladzona'] });
    if (s.method === 'obie') legend.push({ key: 'wygladzona-2', text: `${ewShort} (przerywana)`, color: 'orange', tags: ['wygladzona-2'] });
    return timeScene({
      chart,
      cam: CAM,
      rows: ROW,
      title: s.hourly ? `czas klatki co godzinę, ${dni(n / HOURS, 0)}` : `czas klatki dzień po dniu, ${dni(n, 0)}`,
      legend,
      raw: s.values,
      dots: s.hourly ? false : {},
      truth: { xs: s.expected, opacity: s.showTruth ? 1 : 0 },
      smooth: { xs: s.method === 'wykladnicze' ? ew : ma },
      smooth2: s.method === 'obie' ? { xs: ew } : null,
      bands: s.hourly ? 0 : 1,
      buildDay: stepIndex(s),
      weekLabels: s.hourly ? 0 : 1,
      ticks: s.hourly ? hourTicks(chart) : undefined,
      xTitle: s.hourly ? 'dzień (kreska co tydzień)' : undefined,
      caption: `Cienka linia: pomiary. Gruba: ${s.method === 'wykladnicze' ? ewText : maText}.${s.method === 'obie' ? ` Pomarańczowa przerywana: ${ewText}.` : ''}${s.hourly ? '' : ' Szare pasy: weekendy.'}`,
    });
  },
  formulas(s) {
    const out: LiveFormula[] = [];
    if (s.method !== 'wykladnicze') out.push(rangeFormula(s, 'ma'));
    if (s.method !== 'srednia') out.push(rangeFormula(s, 'ew'));
    return out;
  },
  readouts(s): Readout[] {
    const out: Readout[] = [];
    const add = (which: 'ma' | 'ew'): void => {
      const name = which === 'ma' ? 'średnia krocząca' : 'wykładnicze';
      const r = rangeOf(s, which);
      const w = shownRange(r);
      out.push({ label: `pozostałe wahanie rytmu (${name}, część przewidywalna)`, text: `${fmtFixed(w, 2)} ms`, value: w, strong: true });
      if (s.step === 0) out.push({ label: `przejście przez skok (${name})`, text: `${NO_VALUE} (skok ustawiony na 0)` });
      else if (which === 'ma') {
        const t = transitionMA(s.window, s.align, stepIndex(s));
        const span = t.first === t.last ? `${pointName(s)} ${fmtInt(t.first)}` : `${pointName(s)} ${fmtInt(t.first)}–${fmtInt(t.last)}`;
        out.push({ label: 'przejście przez skok (średnia krocząca)', text: `${unitWord(s, t.days)}: ${span}${t.last >= s.values.length ? ' (koniec poza szeregiem)' : ''}` });
      } else {
        const d = daysTo90(s.alpha);
        out.push({ label: `${fmtInt(SHARE_90 * 100)}% skoku widać po (wykładnicze)`, text: unitWord(s, d, 1), value: round1(d) });
      }
      const l = levels(s, which);
      out.push({
        label: `poziom przed i po w linii (${name})`,
        text:
          l.before === null || l.after === null
            ? `${NO_VALUE} (okno wychodzi poza szereg)`
            : `${fmtFixed(l.before, 2)} ms (${pointName(s)} ${fmtInt(l.bi)}) → ${fmtFixed(l.after, 2)} ms (${pointName(s)} ${fmtInt(l.ai)})`,
      });
    };
    if (s.method !== 'wykladnicze') add('ma');
    if (s.method !== 'srednia') add('ew');
    if (s.align === 'centered' && s.method !== 'wykladnicze') {
      out.push({ label: 'okno wyśrodkowane zagląda w przyszłość o', text: unitWord(s, futurePoints(s.window, 'centered')), value: futurePoints(s.window, 'centered') });
    }
    out.push({ label: 'pełny okres rytmu', text: unitWord(s, period(s)), value: period(s) });
    return out;
  },
};

const round1 = (x: number): number => Math.round(x * 10) / 10;
