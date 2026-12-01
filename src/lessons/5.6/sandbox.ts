/**
 * Lekcja 5.6 — piaskownica: poziom losowania, szansa i metryka do panelu. Odczyty: metryka w pełnych danych,
 * w próbie, rozjazd i (po akcji) rozrzut ze 100 prób. Populacja ta sama co w krokach (ziarno lekcji).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { ActorSpec, Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  FUNNEL_CHANCE,
  LEVELS,
  P_SLIDER,
  METRIC_IDS,
  P_MAIN,
  P_SANDBOX_TRY,
  STREAM_SAMPLE,
  STREAM_TRIALS,
  TRAJ,
  TRIALS,
  avgOf,
  drawSample,
  frameTrial,
  fullSample,
  funnelSteps,
  metricValue,
  metricsOf,
  populationFor,
  positionLogs,
  spread,
  trajectoryMean,
  type Level,
  type Metrics,
  type MetricId,
  type Population,
  type Sample,
} from './model';
import { CAM_MAIN, GRID, GRID_BOTTOM, LEVEL_GEN, SCENE_SESSIONS, SCENE_USERS, gridActors, gridItems, label, panelActors, pct1, pct2, sesji, stripActors, uzytkownikow, type Readline } from './scene';

export const METRIC_NAMES: Record<MetricId, string> = {
  lejek: 'lejek (Galeria → Warsztat)',
  'sesje-na-uzytkownika': 'sesji na użytkownika',
  powroty: 'powroty następnego dnia',
  bledy: 'błędy wśród zdarzeń',
  klatka: 'średni czas klatki',
  trajektoria: 'długość drogi w sesji',
};

/** Nazwa metryki z jednostką w nawiasie (ms, m). */
const titleOf = (id: MetricId): string => (UNIT[id] === 'ms' || UNIT[id] === 'm' ? `${METRIC_NAMES[id]} (${UNIT[id]})` : METRIC_NAMES[id]);

/** Format wartości metryki (te same miejsca dla pełnych danych i próby). */
export function metricText(id: MetricId, v: number): string {
  if (!Number.isFinite(v)) return 'brak danych';
  switch (id) {
    case 'lejek':
    case 'powroty':
      return pct1(v);
    case 'bledy':
      return pct2(v);
    case 'sesje-na-uzytkownika':
      return fmtFixed(v, 2);
    case 'klatka':
      return `${fmtFixed(v, 2)} ms`;
    case 'trajektoria':
      return `${fmtFixed(v, 1)} m`;
  }
}

export interface SandboxState {
  level: Level;
  p: number;
  metric: MetricId;
  pop: Population;
  smp: Sample;
  full: number;
  value: number;
  trials: number[] | null;
}

const asLevel = (v: unknown): Level => (LEVELS.includes(v as Level) ? (v as Level) : 'zdarzenia');
const asMetric = (v: unknown): MetricId => (METRIC_IDS.includes(v as MetricId) ? (v as MetricId) : 'lejek');
const asP = (v: unknown): number => (typeof v === 'number' && v > 0 && v <= 1 ? v : P_MAIN);

const fullCache = new WeakMap<Population, Metrics>();
function fullMetrics(pop: Population): Metrics {
  let m = fullCache.get(pop);
  if (!m) {
    m = metricsOf(pop, fullSample(pop));
    fullCache.set(pop, m);
  }
  return m;
}

function valueOf(env: Env, pop: Population, smp: Sample, metric: MetricId, seedStream: number): number {
  if (metric === 'trajektoria') return trajectoryMean(positionLogs(env), smp, env.rng(seedStream));
  return metricValue(metricsOf(pop, smp), metric);
}

function init(env: Env): SandboxState {
  const level = asLevel(env.params.poziom);
  const p = asP(env.params.szansa);
  const metric = asMetric(env.params.metryka);
  const pop = populationFor(env);
  const smp = drawSample(pop, level, p, env.rng(STREAM_SAMPLE + 10));
  const full = metric === 'trajektoria' ? trajectoryMean(positionLogs(env), fullSample(pop), env.rng(STREAM_SAMPLE + 11)) : metricValue(fullMetrics(pop), metric);
  return { level, p, metric, pop, smp, full, value: valueOf(env, pop, smp, metric, STREAM_SAMPLE + 11), trials: null };
}

const STRIP = { x0: 4.2, x1: 10.8, y0: -5.4, step: 1.6, noteX: 10, axisTitle: '', ticks: 3 };
/** Jednostka metryki do tytułu (wartości w panelu i na kreskach bez jednostki). */
const UNIT: Record<MetricId, string> = { lejek: '%', 'sesje-na-uzytkownika': '', powroty: '%', bledy: '%', klatka: 'ms', trajektoria: 'm' };
const isPct = (id: MetricId): boolean => UNIT[id] === '%';
/** Wartość metryki bez jednostki (ms, m) — procenty zostają z „%”. */
const bare = (id: MetricId, v: number): string => metricText(id, v).replace(/ (ms|m)$/, '');

function view(s: SandboxState): SceneSpec {
  const full = fullMetrics(s.pop);
  const m = metricsOf(s.pop, s.smp);
  const lines: Readline[] =
    s.metric === 'lejek'
      ? []
      : [{ key: 'metryka', title: titleOf(s.metric), text: `pełne ${bare(s.metric, s.full)} · próba ${bare(s.metric, s.value)}` }];
  const rows = s.trials ? [{ key: 'proby', title: `${fmtInt(s.trials.length)} prób`, values: s.trials, note: '' }] : [];
  const actors: ActorSpec[] = [
    ...gridActors(gridItems(s.pop, s.smp)),
    ...panelActors({ full: funnelSteps(full), sample: funnelSteps(m), lines, noFunnel: s.metric !== 'lejek' }),
    ...stripActors(rows, s.full, { ...STRIP, axisTitle: titleOf(s.metric), tickScale: isPct(s.metric) ? 100 : 1, tickUnit: isPct(s.metric) ? '%' : '' }, (v) => metricText(s.metric, v)),
    {
      kind: 'labels',
      id: 'podpisy',
      items: [
        label('tytul', [(GRID.x0 + GRID.x1) / 2, 10.35, 0], `fragment dnia: ${uzytkownikow(SCENE_USERS)}, ${sesji(SCENE_SESSIONS)}`, { style: 'title', keepLit: true }),
        label('poziom', [(GRID.x0 + GRID.x1) / 2, GRID_BOTTOM - 0.7, 0], `losowanie: ${fmtPct(s.p)} ${LEVEL_GEN[s.level]}`, { style: 'value', color: 'orange', keepLit: true }),
      ],
    },
  ];
  return {
    camera: CAM_MAIN,
    actors,
    caption: `Próba ${fmtPct(s.p)} ${LEVEL_GEN[s.level]}: pomarańczowe — zachowane, blade — odrzucone. Panel: ${METRIC_NAMES[s.metric]}, pełne dane obok próby.`,
  };
}

/** Różnica dwóch odsetków albo rozrzut odsetka: w punktach procentowych, nie w procentach. */
const ppDigits = (id: MetricId): number => (id === 'bledy' ? 2 : 1);
export function diffText(id: MetricId, d: number): string {
  if (!Number.isFinite(d)) return 'brak danych';
  if (isPct(id)) return `${fmtSigned(d * 100, ppDigits(id))} punktu procentowego`;
  return `${d < 0 ? '−' : '+'}${metricText(id, Math.abs(d))}`;
}
export function spreadText(id: MetricId, sd: number): string {
  if (!Number.isFinite(sd)) return 'brak danych';
  return isPct(id) ? `${fmtFixed(sd * 100, ppDigits(id))} punktu procentowego` : metricText(id, sd);
}

function readouts(s: SandboxState): Readout[] {
  const diff = s.value - s.full;
  const out: Readout[] = [
    { label: 'w pełnych danych', text: metricText(s.metric, s.full) },
    { label: 'w próbie', text: metricText(s.metric, s.value), strong: true },
    { label: 'rozjazd (próba − pełne)', text: diffText(s.metric, diff) },
  ];
  if (s.trials) {
    out.push({ label: `średnia ze ${fmtInt(s.trials.length)} prób`, text: metricText(s.metric, avgOf(s.trials)) });
    out.push({ label: `rozrzut ze ${fmtInt(s.trials.length)} prób`, text: spreadText(s.metric, spread(s.trials)) });
  }
  return out;
}

function formulas(s: SandboxState): LiveFormula[] {
  const m = metricsOf(s.pop, s.smp);
  const t = (label: string, n: number) => ({ label, value: n, text: fmtInt(n) });
  const res = (label: string) => ({ label, value: s.value, text: metricText(s.metric, s.value) });
  if (!Number.isFinite(s.value)) return [];
  switch (s.metric) {
    case 'lejek':
      return [{ result: res('przejście Galeria → Warsztat w próbie'), expr: [t('sesje z Galerią i Warsztatem w próbie', m.gw), '/', t('sesje z Galerią w próbie', m.g)] }];
    case 'sesje-na-uzytkownika':
      return [{ result: res('sesji na użytkownika w próbie'), expr: [t('sesje w próbie', m.sessions), '/', t('użytkownicy z sesją w próbie', m.users)] }];
    case 'powroty':
      return [{ result: res('powroty w próbie'), expr: [t('użytkownicy widoczni dziś i jutro', m.back), '/', t('użytkownicy widoczni dziś', m.users)] }];
    case 'bledy':
      return [{ result: res('odsetek błędów w próbie'), expr: [t('błędy w próbie', m.err), '/', t('zdarzenia w próbie', m.ev)] }];
    case 'klatka':
      return [{ result: res('średni czas klatki w próbie'), expr: [{ label: 'suma czasów klatki w próbie (ms)', value: m.frameSum, text: fmtInt(m.frameSum) }, '/', t('zdarzenia z czasem klatki w próbie', m.frameN)] }];
    case 'trajektoria':
      return [];
  }
}

function* runTrials(s: SandboxState, env: Env): Generator<SandboxState, SandboxState, void> {
  const rng = env.rng(STREAM_TRIALS + 10);
  const out: number[] = [];
  const logs = s.metric === 'trajektoria' ? positionLogs(env) : null;
  for (let i = 0; i < TRIALS; i++) {
    if (s.metric === 'klatka') out.push(frameTrial(s.pop, s.level, s.p, rng));
    else {
      const smp = drawSample(s.pop, s.level, s.p, rng);
      out.push(logs ? trajectoryMean(logs, smp, rng) : metricValue(metricsOf(s.pop, smp), s.metric as Exclude<MetricId, 'trajektoria'>));
    }
    if ((i + 1) % 5 === 0 && i + 1 < TRIALS) yield { ...s, trials: out.slice() };
  }
  return { ...s, trials: out };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'poziom',
      label: 'Poziom losowania',
      kind: 'choice',
      default: 'zdarzenia',
      options: LEVELS.map((lv) => ({ value: lv, label: lv === 'uzytkownicy' ? 'użytkownicy' : lv })),
    },
    { id: 'szansa', label: 'Szansa zachowania', kind: 'slider', default: P_MAIN, min: P_SLIDER.min, max: P_SLIDER.max, step: P_SLIDER.step, format: (v) => fmtPct(v) },
    { id: 'metryka', label: 'Metryka w panelu', kind: 'choice', default: 'lejek', options: METRIC_IDS.map((id) => ({ value: id, label: METRIC_NAMES[id] })) },
  ],
  init,
  view,
  readouts,
  formulas,
  actions: [{ id: 'proby', label: `${fmtInt(TRIALS)} prób`, run: runTrials, progress: (s) => (s.trials ? s.trials.length / TRIALS : 0) }],
  intro: `Wybierz poziom, szansę i metrykę. Sprawdź: przy szansie ${fmtPct(P_SANDBOX_TRY)} lejek z próby zdarzeń wychodzi ok. ${fmtNum(P_SANDBOX_TRY, 2)} × ${fmtPct(FUNNEL_CHANCE[1])} = ${fmtPct(P_SANDBOX_TRY * FUNNEL_CHANCE[1])} — błąd mniejszy niż przy ${fmtPct(P_MAIN)}, ale nadal jest. Zobacz też „sesji na użytkownika” z próby zdarzeń: wychodzi prawie dobrze, bo sesja znika z próby dopiero, gdy wypadną wszystkie jej zdarzenia (kilkadziesiąt). Przy szansie ${fmtPct(P_SLIDER.min)} to już nie działa. Długość drogi liczymy dla ${fmtInt(TRAJ.sessions)} sesji z zapisem pozycji co ${fmtInt(TRAJ.every)} s; przy losowaniu zdarzeń każda próbka pozycji losuje osobno. Przycisk „${fmtInt(TRIALS)} prób” pokazuje rozrzut wyniku.`,
};
