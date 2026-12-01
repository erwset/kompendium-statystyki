/**
 * Lekcja 8.I1 — piaskownica: kohorta z generatora (te same ustawienia domyślne i strumień co w krokach),
 * trzy metody liczenia odsetka, przedział log-log albo zwykły, akcja „200 kohort”.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, Demo, Env, LabelItem, Readout, Vec3 } from '../../engine/types';
import { medianSurvival } from '../../stats/survival';
import {
  BATCH,
  COHORT_N,
  DAY,
  SCALE,
  SHAPE,
  STREAM_BATCH,
  STREAM_COHORT,
  WINDOW,
  drawCohortRaw,
  kmAt,
  naiveDropped,
  naiveLost,
  observe,
  pointAt,
  trueSurvival,
  type Survival,
} from './model';
import { SOLO_CURVE, SOLO_LIFE, curve, frameOf, lifelines } from './scene';

type Method = 'km' | 'lost' | 'drop';
interface Batch {
  done: number;
  km: number;
  lost: number;
  drop: number;
}
export interface SandboxState {
  obs: Survival;
  batch: Batch | null;
}

const MAX_LINES = 200;
const N_VALUES = [12, 50, 100, 400, 2000];
const METHOD_NAME: Record<Method, string> = { km: 'Kaplan–Meier', lost: 'urwany = odszedł', drop: 'wyrzuć urwanych' };

const settings = (env: Env) => ({
  n: Number(env.params.n),
  shape: Number(env.params.shape),
  scale: Number(env.params.scale),
  window: Number(env.params.window),
  loss: Number(env.params.loss),
  method: String(env.params.method) as Method,
  ci: String(env.params.ci) as 'log-log' | 'linear',
  day: Number(env.params.day),
});

const valueBy = (m: Method, s: Survival, day: number): number => (m === 'km' ? kmAt(s, day) : m === 'lost' ? naiveLost(s, day).value : naiveDropped(s, day).value);
const days = (n: number): string => `${fmtInt(n)} dni`;
/** Najdłuższa obserwacja w danych (dalej krzywa jest nieokreślona). */
export const maxObs = (s: Survival): number => s.times.reduce((m, t) => Math.max(m, t), 0);
/** Czy w dniu odczytu nikt nie jest już obserwowany (0 narażonych). */
export const noneAtRisk = (s: Survival, day: number): boolean => !s.times.some((t) => t >= day);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: COHORT_N, values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'shape', label: 'Kształt ryzyka', help: 'Poniżej 1 ryzyko odejścia maleje z czasem (jak w lekcji o krzywej przetrwania), powyżej 1 rośnie.', kind: 'slider', default: SHAPE, min: 0.5, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'scale', label: 'Skala', kind: 'slider', default: SCALE, min: 5, max: 30, step: 1, format: days },
    { id: 'window', label: 'Okno dołączeń (eksport na końcu)', kind: 'slider', default: WINDOW, min: 7, max: 60, step: 1, format: days },
    { id: 'loss', label: 'Odejścia z utratą logów', kind: 'slider', default: 0, min: 0, max: 0.5, step: 0.1, format: (v) => fmtPct(v) },
    { id: 'method', label: 'Metoda', kind: 'choice', default: 'km', options: (['km', 'lost', 'drop'] as Method[]).map((m) => ({ value: m, label: METHOD_NAME[m] })) },
    { id: 'ci', label: 'Przedział', kind: 'choice', default: 'log-log', options: [{ value: 'log-log', label: 'log-log' }, { value: 'linear', label: 'zwykły' }] },
    { id: 'day', label: 'Dzień odczytu', kind: 'slider', default: DAY, min: 1, max: 30, step: 1, format: (v) => `dzień ${fmtInt(v)}` },
  ],
  init: (env) => {
    const o = settings(env);
    const raw = drawCohortRaw(env.rng(STREAM_COHORT), o.n, o.shape, o.scale, o.window);
    return { obs: observe(raw, o.window, o.loss), batch: null };
  },
  view: (st, env) => {
    const o = settings(env);
    const f = frameOf(SOLO_LIFE, SOLO_CURVE, Math.max(30, o.window));
    const shown: Survival = { times: st.obs.times.slice(0, MAX_LINES), events: st.obs.events.slice(0, MAX_LINES) };
    const actors: ActorSpec[] = [
      ...lifelines(f, shown),
      ...curve(f, st.obs, { band: o.method === 'km', visible: o.method === 'km', ci: o.ci, mark: o.day, truth: (t) => trueSurvival(t, o.shape, o.scale) }),
    ];
    if (o.method !== 'km') {
      const pts = Array.from({ length: 241 }, (_, k) => (k / 240) * f.maxDay).map((d) => [f.x(d), f.yS(valueBy(o.method, st.obs, d)), 0.02] as Vec3);
      actors.push({ kind: 'lines', id: 'metoda', series: [{ key: 'm', points: pts, color: 'muted', width: 3 }] });
    }
    const v = valueBy(o.method, st.obs, o.day);
    const blank = o.method === 'km' && noneAtRisk(st.obs, o.day);
    const labels: LabelItem[] = [
      { key: 'v', pos: [f.x(o.day) + (o.day > f.maxDay / 2 ? -0.2 : 0.2), f.yS(blank ? kmAt(st.obs, maxObs(st.obs)) : v) + 0.35, 0.1], text: blank ? 'brak danych' : fmtPct(v, 1), style: 'value', color: o.method === 'km' ? 'blue' : 'muted', anchor: o.day > f.maxDay / 2 ? 'right' : 'left' },
    ];
    if (st.obs.times.length > MAX_LINES) labels.push({ key: 'ile', pos: [SOLO_LIFE.x0, SOLO_LIFE.y1 + 0.4, 0], text: `linie życia: ${fmtInt(MAX_LINES)} z ${fmtInt(st.obs.times.length)} graczy`, style: 'muted', anchor: 'left' });
    actors.push({ kind: 'labels', id: 'odczyt', items: labels });
    return { camera: flatCamera(20, 14), actors, caption: `Krzywa: ${METHOD_NAME[o.method]}; linia przerywana — prawdziwa krzywa z generatora.` };
  },
  readouts: (st, env) => {
    const o = settings(env);
    const v = valueBy(o.method, st.obs, o.day);
    const p = pointAt(st.obs, o.day, o.ci);
    const med = medianSurvival(st.obs.times, st.obs.events);
    const truth = trueSurvival(o.day, o.shape, o.scale);
    const medText = Number.isNaN(med.time) ? 'krzywa nie spada do połowy' : `${fmtFixed(med.time, 1)} dnia (${Number.isNaN(med.lower) ? '?' : fmtFixed(med.lower, 1)} – ${Number.isNaN(med.upper) ? 'nie wiadomo' : fmtFixed(med.upper, 1)})`;
    // Za najdłuższą obserwacją krzywa jest nieokreślona: zamiast liczby — „brak danych”.
    const blank = p.atRisk === 0;
    const kmBlank = `brak danych — nikt nie jest obserwowany tak długo (najdłuższa obserwacja: ${fmtFixed(maxObs(st.obs), 1)} dnia)`;
    const out: Readout[] = [
      o.method === 'km' && blank
        ? { label: `odsetek w dniu ${fmtInt(o.day)} (${METHOD_NAME[o.method]})`, text: kmBlank, strong: true }
        : { label: `odsetek w dniu ${fmtInt(o.day)} (${METHOD_NAME[o.method]})`, text: fmtPct(v, 1), value: v, strong: true },
      { label: 'przedział 95% (Kaplan–Meier)', text: blank ? '—' : `${fmtPct(p.lower, 1)} – ${fmtPct(p.upper, 1)}` },
      { label: 'narażeni', text: fmtInt(p.atRisk), value: p.atRisk },
      { label: 'urwani', text: fmtInt(st.obs.events.filter((e) => e === 0).length) },
      { label: 'mediana przetrwania (przedział)', text: medText },
      { label: 'prawda z generatora', text: fmtPct(truth, 1), value: truth },
    ];
    if (st.batch) {
      const b = st.batch;
      out.push({ label: `${fmtInt(b.done)} kohort: średnio Kaplan–Meier`, text: fmtPct(b.km, 1), value: b.km });
      out.push({ label: 'średnio „urwany = odszedł”', text: fmtPct(b.lost, 1), value: b.lost });
      out.push({ label: 'średnio „wyrzuć urwanych”', text: fmtPct(b.drop, 1), value: b.drop });
    }
    return out;
  },
  actions: [
    {
      id: 'kohorty',
      label: `${fmtInt(BATCH)} kohort`,
      run: function* (st, env) {
        const o = settings(env);
        const rng = env.rng(STREAM_BATCH);
        let km = 0;
        let lost = 0;
        let drop = 0;
        let cur = st;
        for (let b = 1; b <= BATCH; b++) {
          const s = observe(drawCohortRaw(rng, o.n, o.shape, o.scale, o.window), o.window, o.loss);
          km += kmAt(s, o.day);
          lost += naiveLost(s, o.day).value;
          drop += naiveDropped(s, o.day).value;
          cur = { ...st, batch: { done: b, km: km / b, lost: lost / b, drop: drop / b } };
          if (b % 20 === 0 && b < BATCH) yield cur;
        }
        return cur;
      },
      progress: (st) => (st.batch ? st.batch.done / BATCH : 0),
    },
  ],
  intro: `Ustawienia domyślne to kohorta z kroków. Zmieniaj liczbę graczy, kształt ryzyka i okno dołączeń, przełączaj metodę i patrz na prawdziwą krzywą (przerywana). Akcja „${fmtInt(BATCH)} kohort” uśrednia trzy metody na nowych losowaniach i zestawia je z prawdą.`,
};
