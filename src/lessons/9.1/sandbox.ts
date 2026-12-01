/**
 * Piaskownica 9.1: pięć sesji / Tunel / 200 sesji z generatora; prosta z suwaków, kwadraty, miska,
 * przesunięcie mierzone w środku chmury, przycisk „zjedź na dno”.
 * Zakresy suwaków są szersze niż w krokach, bo przy 200 sesjach nachylenie sięga ok. 3,8 (siła 0,95).
 */
import { lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, Readout, SceneSpec } from '../../engine/types';
import { mean } from '../../stats/describe';
import { DEFAULT_PAIR } from '../../world';
import { N_BIG, TUNEL_X, TUNEL_Y, X5, Y5, bowl, drawBig, fit, r2, sse, trueIntercept, trueSlope, type Fit } from './model';
import { BOWL5, CAM_3D, CAM_FRONT, CH5, CH_BIG, CH_TUNEL, axes, bowlActors, cross, dots, lineSeries, segments, squares, type BowlBox } from './scene';

export const SB_SLOPE = { min: -1, max: 4.5 }, SB_ICPT = { min: -4, max: 24 };
const SB_BOWL: BowlBox = { ...BOWL5, aDom: [SB_ICPT.min, SB_ICPT.max], bDom: [SB_SLOPE.min, SB_SLOPE.max] };

export interface SandboxState {
  set: string; x: number[]; y: number[]; a: number; b: number; centered: boolean;
  fit: Fit; grid: Float64Array[] | null; cap: number; squares: boolean; strength: number;
}

const CHARTS = { piec: CH5, tunel: CH_TUNEL, duze: CH_BIG } as const;
const chartOf = (set: string) => CHARTS[set as keyof typeof CHARTS] ?? CH5;

function lineOf(s: SandboxState): { a: number; b: number } { return { a: s.a, b: s.b }; }

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'zestaw', label: 'Dane', kind: 'choice', default: 'piec', options: [
      { value: 'piec', label: `${fmtInt(X5.length)} sesji z lekcji 1.10` }, { value: 'tunel', label: `Tunel, ${fmtInt(TUNEL_X.length)} pomiary` }, { value: 'duze', label: `${fmtInt(N_BIG)} sesji z generatora` }] },
    { id: 'sila', label: `siła zależności (tylko ${fmtInt(N_BIG)} sesji)`, kind: 'slider', default: DEFAULT_PAIR.strength, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'nachylenie', label: 'nachylenie (ms na 100 obiektów)', kind: 'slider', default: 0, min: SB_SLOPE.min, max: SB_SLOPE.max, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'przesuniecie', label: 'przesunięcie (ms)', kind: 'slider', default: mean(Y5), min: SB_ICPT.min, max: SB_ICPT.max, step: 0.05, format: (v) => `${fmtFixed(v, 2)} ms` },
    { id: 'kwadraty', label: 'kwadraty odstępów', kind: 'toggle', default: true },
    { id: 'miska', label: 'widok: wykres + miska', kind: 'toggle', default: false },
    { id: 'srodek', label: 'przesunięcie mierzone w środku chmury', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const set = String(env.params.zestaw ?? 'piec'), strength = r2(Number(env.params.sila ?? DEFAULT_PAIR.strength));
    const data = set === 'duze' ? drawBig(env, strength) : set === 'tunel' ? { x: [...TUNEL_X], y: [...TUNEL_Y] } : { x: [...X5], y: [...Y5] };
    const centered = Boolean(env.params.srodek), b = r2(Number(env.params.nachylenie ?? 0)), slider = r2(Number(env.params.przesuniecie ?? mean(Y5)));
    const a = centered ? slider - b * mean(data.x) : slider;
    const f = fit(data.x, data.y);
    const showBowl = Boolean(env.params.miska);
    return {
      set, ...data, a, b, centered, fit: f, squares: Boolean(env.params.kwadraty ?? true), strength,
      grid: showBowl ? bowl(data.x, data.y, SB_BOWL.aDom, SB_BOWL.bDom, centered) : null,
      cap: set === 'duze' ? 4 * f.sse : 60,
    };
  },
  view: (s): SceneSpec => {
    const c = chartOf(s.set), { a, b } = lineOf(s), v = sse(s.x, s.y, a, b), big = s.set === 'duze', mx = mean(s.x);
    const tunel = s.set === 'tunel';
    const actors: ActorSpec[] = [...(tunel ? axes(c, 'awatary w kadrze') : axes(c)), dots(c, s.x, s.y, big ? { size: 0.16, opacity: () => 0.75 } : tunel ? { info: (k) => `pomiar ${k + 1}: ${fmtInt(s.x[k])} awatarów, ${fmtNum(s.y[k])} ms` } : {})];
    const series = [lineSeries(c, a, b, 'p', 'orange')];
    if (big) series.push(lineSeries(c, trueIntercept(s.strength), trueSlope(s.strength), 'prawda', 'ink', { dashed: true, width: 2, tags: ['prawda'] }));
    actors.push({ kind: 'lines', id: 'prosta', series });
    if (!big) {
      actors.push(segments(c, s.x, s.y, a, b));
      if (s.squares) actors.push(...squares(c, s.x, s.y, a, b));
    }
    if (s.centered) actors.push(...cross(c, mx, mean(s.y)));
    const labels: LabelItem[] = [{ key: 'sse', pos: [c.x0 + c.w - 0.1, c.y0 + c.h - 0.4, 0], text: `suma kwadratów ${fmtFixed(v, 2)}`, style: 'value', color: 'orange', anchor: 'right' }];
    if (big) labels.push({ key: 'prawda', pos: [c.x0 + c.w - 0.1, c.y0 + c.h - 1.05, 0], text: 'przerywana: prawda, tylko w symulacji', style: 'muted', anchor: 'right' });
    else if (s.squares) labels.push({ key: 'legenda', pos: [c.x0 + c.w - 0.1, c.y0 + c.h - 1.05, 0], text: 'kwadrat: pole w ms²', style: 'muted', anchor: 'right' });
    actors.push({ kind: 'labels', id: 'podpisy', items: labels });
    if (s.grid) {
      const capText = big ? `sufit: 4 × suma na dnie = ${fmtInt(s.cap)}` : `wyżej niż ${fmtInt(s.cap)}`;
      actors.push(...bowlActors(SB_BOWL, s.grid, s.cap, capText, { a: s.centered ? a + b * mx : a, b, v }));
    }
    return { camera: s.grid ? CAM_3D : CAM_FRONT, actors, caption: s.centered ? 'Suwak przesunięcia (i ta oś miski) to teraz przewidywanie przy średnim x, w krzyżyku.' : 'Prosta z suwaków; liczba w rogu to jej suma kwadratów odstępów.' };
  },
  readouts: (s): Readout[] => {
    const v = sse(s.x, s.y, s.a, s.b), worse = v / s.fit.sse - 1;
    const out: Readout[] = [
      { label: 'suma kwadratów tej prostej', text: fmtFixed(v, 2), value: v, tag: 'kwadrat', strong: true },
      { label: 'suma kwadratów na dnie', text: fmtFixed(s.fit.sse, 2), value: s.fit.sse },
      { label: 'o ile gorsza od dna', text: fmtPct(worse, 1), value: worse },
      { label: 'nachylenie z rachunku', text: `${fmtFixed(s.fit.slope, 2)} ${s.set === 'tunel' ? 'ms na awatara' : 'ms na 100 obiektów'}`, value: s.fit.slope },
      { label: 'przesunięcie z rachunku', text: `${fmtFixed(s.fit.intercept, 2)} ms`, value: s.fit.intercept },
    ];
    if (s.set === 'duze') out.push({ label: 'prawdziwe nachylenie (tylko w symulacji)', text: fmtFixed(trueSlope(s.strength), 2), value: trueSlope(s.strength) });
    return out;
  },
  actions: [{
    id: 'dno', label: 'zjedź na dno',
    *run(s) {
      const n = 24;
      for (let k = 1; k < n; k++) yield { ...s, a: lerp(s.a, s.fit.intercept, k / n), b: lerp(s.b, s.fit.slope, k / n) };
      return { ...s, a: s.fit.intercept, b: s.fit.slope };
    },
  }],
  intro: `Wybierz dane i ustaw prostą suwakami; odczyt mówi, o ile procent jest gorsza od najlepszej. Włącz „widok: wykres + miska”, żeby zobaczyć, gdzie Twoja prosta leży na misce. Przełącznik „przesunięcie mierzone w środku chmury” zmienia znaczenie suwaka przesunięcia: dolina przestaje być pochyła i suwaki przestają od siebie zależeć. Przy ${fmtInt(N_BIG)} sesjach suwak siły zmienia chmurę; przerywana prosta to prawda generatora. Tunel: oś pozioma to awatary w kadrze, nie setki obiektów (suwak nachylenia liczy wtedy ms na awatara).`,
};
