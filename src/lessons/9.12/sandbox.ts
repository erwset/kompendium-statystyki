/**
 * Piaskownica 9.12: metoda (lokalna regresja / krzywa sklejana / obie), szerokość wygładzania, stopień lokalnego dopasowania,
 * liczba węzłów, liczba próbek, szum i wysokość garbu, prawda, prosta z 9.1 i okno przy wybranym metrze.
 * Domyślne ustawienia dają te same próbki i tę samą krzywą co kroki lekcji (ten sam strumień STREAM_DATA).
 */
import { fmtFixed, fmtInt, NO_VALUE } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  BUMP, KNOTS0, KNOTS_MAX, N, NOISE_SD, SPAN0, SPAN_MAX, SPAN_MIN, SPAN_STEP, STREAM_DATA, X_ASK, X_MAX, ZONE_HI, ZONE_LO,
  drawTunnel, loessCurve, mseOf, olsLine, peakOf, splineCurve, windowCount, type Tunnel,
} from './model';
import { chartFor, plotScene, windowAt } from './scene';

interface Sand { data: Tunnel; bump: number }

const num = (env: Env, id: string, def: number): number => Number(env.params[id] ?? def);
const on = (env: Env, id: string): boolean => env.params[id] === true;
const methodOf = (env: Env): string => String(env.params.metoda ?? 'lokalna');
const degreeOf = (env: Env): 0 | 1 => (String(env.params.stopien ?? '1') === '0' ? 0 : 1);
const knotsOf = (env: Env): number => Math.round(num(env, 'wezly', KNOTS0));
const f1 = (v: number): string => fmtFixed(v, 1);
const showsLocal = (env: Env): boolean => methodOf(env) !== 'sklejana';
const showsSpline = (env: Env): boolean => methodOf(env) !== 'lokalna';

function view(d: Sand, env: Env): SceneSpec {
  const span = num(env, 'szerokosc', SPAN0), deg = degreeOf(env), x0 = Math.round(num(env, 'metr', X_ASK));
  const parts: string[] = [];
  if (showsLocal(env)) parts.push(`pomarańczowa ${showsSpline(env) ? 'ciągła ' : ''}krzywa: lokalna regresja (stopień ${deg})`);
  if (showsSpline(env)) parts.push(`${showsLocal(env) ? 'przerywane' : 'na przemian pomarańczowe i blade pomarańczowe'} kawałki: krzywa sklejana`);
  if (on(env, 'prosta')) parts.push('blada pomarańczowa linia: prosta z lekcji 9.1');
  if (on(env, 'prawda')) parts.push('przerywana kreska: prawda (tylko w symulacji)');
  if (on(env, 'okno') && showsLocal(env)) parts.push('pas: okno przy wybranym metrze');
  return plotScene({
    chart: chartFor(d.data.y), data: d.data, ols: on(env, 'prosta') ? olsLine(d.data) : null,
    loess: showsLocal(env) ? { values: loessCurve(d.data, span, deg) } : null,
    spline: showsSpline(env) ? { fit: splineCurve(d.data, knotsOf(env)), dashed: showsLocal(env) } : null,
    truth: on(env, 'prawda') ? d.bump : null,
    window: on(env, 'okno') && showsLocal(env) ? windowAt(d.data, x0, span, {}, deg) : null,
    caption: `${parts.length ? parts.join('; ') : 'Same próbki'}.`.replace(/^./, (c) => c.toUpperCase()),
  });
}

function readouts(d: Sand, env: Env): Readout[] {
  const span = num(env, 'szerokosc', SPAN0), deg = degreeOf(env), x0 = Math.round(num(env, 'metr', X_ASK)), n = d.data.x.length, out: Readout[] = [];
  if (showsLocal(env)) {
    const lc = loessCurve(d.data, span, deg), pk = peakOf(lc);
    out.push(
      { label: `lokalna regresja przy ${fmtInt(x0)} m`, text: `${f1(lc[x0])} ms`, value: lc[x0], tag: 'krzywa', strong: true },
      { label: 'punkty w oknie', text: fmtInt(windowCount(span, n, deg)), value: windowCount(span, n, deg), tag: 'okno' },
      { label: `wierzchołek w strefie ${fmtInt(ZONE_LO)}–${fmtInt(ZONE_HI)} m (lokalna regresja)`, text: `${f1(pk.y)} ms przy ${fmtInt(pk.x)} m`, value: pk.y, tag: 'krzywa' },
      { label: 'średni kwadrat odległości od prawdy, lokalna regresja (tylko w symulacji)', text: `${fmtFixed(mseOf(lc, d.bump), 2)} ms²`, value: mseOf(lc, d.bump) },
    );
  } else out.push({ label: 'punkty w oknie', text: NO_VALUE, tag: 'okno' });
  if (showsSpline(env)) {
    const sp = splineCurve(d.data, knotsOf(env)).grid, pk = peakOf(sp);
    out.push(
      { label: `krzywa sklejana przy ${fmtInt(x0)} m`, text: `${f1(sp[x0])} ms`, value: sp[x0], tag: 'krzywa', strong: true },
      { label: `wierzchołek w strefie ${fmtInt(ZONE_LO)}–${fmtInt(ZONE_HI)} m (krzywa sklejana)`, text: `${f1(pk.y)} ms przy ${fmtInt(pk.x)} m`, value: pk.y, tag: 'krzywa' },
      { label: 'średni kwadrat odległości od prawdy, krzywa sklejana (tylko w symulacji)', text: `${fmtFixed(mseOf(sp, d.bump), 2)} ms²`, value: mseOf(sp, d.bump) },
    );
  }
  return out;
}

export const sandbox: Demo<Sand> = {
  params: [
    { id: 'metoda', label: 'metoda', kind: 'choice', default: 'lokalna', options: [{ value: 'lokalna', label: 'lokalna regresja' }, { value: 'sklejana', label: 'krzywa sklejana' }, { value: 'obie', label: 'obie' }] },
    { id: 'szerokosc', label: 'szerokość wygładzania', kind: 'slider', default: SPAN0, min: SPAN_MIN, max: SPAN_MAX, step: SPAN_STEP, format: (v) => fmtFixed(v, 2), help: 'Udział próbek w oknie lokalnej regresji.' },
    { id: 'stopien', label: 'stopień lokalnego dopasowania', kind: 'choice', default: '1', options: [{ value: '0', label: '0 (lokalna średnia)' }, { value: '1', label: '1 (lokalna prosta)' }] },
    { id: 'wezly', label: 'liczba węzłów', kind: 'slider', default: KNOTS0, min: 0, max: KNOTS_MAX, step: 1, format: (v) => fmtInt(v), help: 'Węzły krzywej sklejanej, rozłożone równo.' },
    { id: 'n', label: 'liczba próbek', kind: 'slider', default: N, min: 60, max: 2000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'szum', label: 'szum', kind: 'slider', default: NOISE_SD, min: 0.5, max: 4, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms`, help: 'Odchylenie standardowe szumu czasu klatki.' },
    { id: 'garb', label: 'wysokość garbu', kind: 'slider', default: BUMP, min: 0, max: 10, step: 0.5, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'prawda', label: 'pokaż prawdę (tylko w symulacji)', kind: 'toggle', default: false },
    { id: 'prosta', label: 'prosta z lekcji 9.1', kind: 'toggle', default: false },
    { id: 'okno', label: 'okno przy wybranym metrze', kind: 'toggle', default: false, help: 'Działa przy lokalnej regresji.' },
    { id: 'metr', label: 'wybrany metr', kind: 'slider', default: X_ASK, min: 0, max: X_MAX, step: 1, format: (v) => `${fmtInt(v)} m` },
  ],
  init: (env) => {
    const bump = num(env, 'garb', BUMP);
    return { data: drawTunnel(env.rng(STREAM_DATA), Math.round(num(env, 'n', N)), { sd: num(env, 'szum', NOISE_SD), bump }), bump };
  },
  view, readouts,
  intro: `Zmieniaj metodę, szerokość wygładzania, liczbę węzłów, szum i wysokość garbu. Ustawienia domyślne dają te same próbki i tę samą krzywą co kroki lekcji. Czas klatki nie spada poniżej 1 ms, a oś pionowa rozszerza się, gdy szum albo garb wychodzą poza zakres. Okno działa przy lokalnej regresji. Inne próbki: pole „Ziarno” pod sceną.`,
};
