/**
 * Lekcja 1.2 — piaskownica: percentyl p, liczba pomiarów, zestaw z lekcji albo generator, przepis
 * (interpolacja / najbliższe miejsce / PERCENTILE.EXC). Odczyty: miejsce, dwie sąsiednie wartości, ułamek,
 * wynik i liczba pomiarów za percentylem. Akcja „200 powtórzeń” losuje z generatora i pokazuje dwie chmury
 * (mediany i wybrany percentyl) jak w kroku 8.
 */
import { fmtCount, fmtInt, fmtNum, NO_VALUE } from '../../engine/format';
import type { Demo, FormulaTerm, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { sortedCopy } from '../../stats/describe';
import {
  FRAMES,
  METHODS,
  P_MAIN,
  P_MED,
  REPEATS,
  STREAM_SB,
  STREAM_SB_REPEAT,
  countAbove,
  drawFrames,
  expectedBehind,
  frameTruth,
  readPercentile,
  repeatOnce,
  type Clouds,
  type Method,
} from './model';
import { STEPS_VIEW, axes, barItems, chartOf, cloudsScene, ladder, markActors, ms, ord, pName, pomiarow, titleLabel, yMaxFor, type BarSpec } from './scene';

export const METHOD_TEXT: Record<Method, string> = {
  interp: 'interpolacja (numpy, PERCENTILE_CONT)',
  nearest: 'najbliższe miejsce',
  exc: 'PERCENTILE.EXC (Excel)',
};
export const N_VALUES = [10, 20, 50, 100, 200, 500, 1000, 2000];
/** Powtórzeń liczonych między kolejnymi obrazami akcji. */
const CHUNK = 20;

export interface SandboxState {
  p: number;
  n: number;
  source: 'lekcja' | 'generator';
  method: Method;
  /** Pomiary w kolejności zapisu. */
  values: Float64Array;
  clouds: Clouds | null;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const isMethod = (v: unknown): v is Method => typeof v === 'string' && (METHODS as readonly string[]).includes(v);
const V = STEPS_VIEW;

const term = (label: string, value: number, digits = 2, tag?: string): FormulaTerm => ({ label, value, text: fmtNum(value, digits), ...(tag ? { tag } : {}) });
const digitsOf = (s: SandboxState): number => (s.source === 'lekcja' ? 0 : 1);

function formulas(s: SandboxState): LiveFormula[] {
  const sorted = sortedCopy(s.values);
  const n = sorted.length;
  const r = readPercentile(sorted, s.p, s.method);
  const count: FormulaTerm = { label: 'liczba pomiarów', value: n, text: fmtInt(n), tag: 'pomiary' };
  const pT = term('p', s.p, 0);
  const out: LiveFormula[] = [];
  const pF = term('p / 100', s.p / 100, 2);
  if (s.method === 'interp') out.push({ result: term(`miejsce ${pName(s.p)}`, r.place), expr: ['1', '+', '(', count, '−', '1', ')', '×', pF] });
  if (s.method === 'exc') {
    out.push({
      result: term(`miejsce ${pName(s.p)}`, r.place),
      expr: ['(', count, '+', '1', ')', '×', pF],
      ...(Number.isFinite(r.value) ? {} : { note: `Miejsce wypada poza szeregiem (od 1 do ${fmtInt(n)}), więc PERCENTILE.EXC nie daje wyniku: Excel pokazuje błąd \`#NUM!\`.` }),
    });
  }
  if (s.method === 'nearest') {
    out.push({
      result: term(`miejsce ${pName(s.p)}`, r.place, 0),
      expr: ['sufit z (', count, '×', pT, '/', '100', ')'],
      note: `„Sufit” to zaokrąglenie w górę do liczby całkowitej. Wynik to po prostu ${ord(r.left)} pomiar: ${ms(r.value, digitsOf(s))}, bez interpolacji.`,
    });
  }
  if (s.method !== 'nearest' && Number.isFinite(r.value)) {
    const lo = term(`${ord(r.left)} pomiar`, r.lo, digitsOf(s), `m${r.left}`);
    out.push({ result: term(pName(s.p), r.value, 3, 'wynik'), expr: [lo, '+', term('ułamek miejsca', r.frac, 2, 'drabinka'), '×', '(', term(`${ord(Math.min(n, r.left + 1))} pomiar`, r.hi, digitsOf(s), `m${Math.min(n, r.left + 1)}`), '−', lo, ')'] });
  }
  out.push({ result: term(`pomiary za ${pName(s.p)} z definicji`, expectedBehind(n, s.p), 2, 'za'), expr: [count, '×', '(', '100', '−', pT, ')', '/', '100'] });
  return out;
}

function barsScene(s: SandboxState): SceneSpec {
  const sorted = sortedCopy(s.values);
  const n = sorted.length;
  const r = readPercentile(sorted, s.p, s.method);
  const ok = Number.isFinite(r.value);
  const chart = chartOf(V.frame, n, yMaxFor(sorted));
  const d = digitsOf(s);
  const bars: BarSpec[] = Array.from(sorted, (v, k) => {
    const behind = ok && v > r.value;
    return { key: `s${k}`, place: k + 1, value: v, color: behind ? 'orange' : 'blue', tags: ['pomiary', `m${k + 1}`, behind ? 'za' : 'przed'], info: `miejsce ${fmtInt(k + 1)} w szeregu: ${ms(v, d)}` };
  });
  const m = markActors(chart, V, ok ? [{ key: 'wynik', value: r.value, label: `${pName(s.p)} = ${ms(r.value)}`, tags: ['wynik'] }] : []);
  const lad = ok ? ladder(chart, V, r) : { lines: [], dots: [], labels: [] };
  const title = s.source === 'lekcja' ? `zestaw z lekcji: ${pomiarow(n)}, w szeregu` : `${pomiarow(n)} z generatora, w szeregu`;
  return {
    camera: V.cam,
    actors: [
      ...axes(chart, 'miejsce w szeregu'),
      { kind: 'blocks', id: 'pomiary', shape: 'box', items: barItems(chart, bars) },
      { kind: 'lines', id: 'miary', series: m.lines },
      { kind: 'lines', id: 'drabinka', series: lad.lines },
      { kind: 'blocks', id: 'drabinka-kropka', shape: 'sphere', items: lad.dots },
      { kind: 'labels', id: 'podpisy', items: [titleLabel(chart, title), ...m.labels, ...lad.labels] },
    ],
    caption: ok
      ? `Przepis: ${METHOD_TEXT[s.method]}. Pomarańczowe słupki stoją za percentylem. Przycisk „${fmtInt(REPEATS)} powtórzeń” losuje nowe pomiary z generatora.`
      : `Przepis ${METHOD_TEXT[s.method]} nie daje wyniku: miejsce ${fmtNum(r.place, 2)} wypada poza szeregiem.`,
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'p', label: 'Percentyl p', kind: 'slider', default: P_MAIN, min: 1, max: 99, step: 1, format: (v) => pName(v) },
    { id: 'n', label: 'Liczba pomiarów (generator)', kind: 'slider', default: FRAMES.length, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v), help: 'Działa przy źródle „generator” i w akcji powtórzeń. Zestaw z lekcji ma zawsze tyle samo pomiarów.' },
    {
      id: 'zrodlo',
      label: 'Skąd pomiary',
      kind: 'choice',
      default: 'lekcja',
      options: [
        { value: 'lekcja', label: `zestaw z lekcji (${pomiarow(FRAMES.length)})` },
        { value: 'generator', label: 'generator świata (długi ogon)' },
      ],
    },
    { id: 'metoda', label: 'Przepis na percentyl', kind: 'choice', default: 'interp', options: METHODS.map((m) => ({ value: m, label: METHOD_TEXT[m] })) },
  ],
  intro: `Ustawiasz p, liczbę pomiarów i przepis, scena liczy percentyl. Sprawdź trzy rzeczy: przy zestawie z lekcji przepisy prawie się zgadzają przy medianie, a rozjeżdżają przy ${pName(P_MAIN)} i wyżej; przy przepisie PERCENTILE.EXC i ${fmtInt(N_VALUES[0])} pomiarach z generatora ${pName(99)} wypada za ostatnim pomiarem; ustaw ${pName(99)} i porównaj chmury z przycisku „${fmtInt(REPEATS)} powtórzeń” przy ${fmtInt(N_VALUES[1])} i przy ${fmtInt(N_VALUES[N_VALUES.length - 1])} pomiarach: przy ${fmtInt(N_VALUES[N_VALUES.length - 1])} chmura ${pName(99)} jest dużo węższa.`,
  init(env) {
    const source = env.params.zrodlo === 'generator' ? 'generator' : 'lekcja';
    const n = num(env.params.n, FRAMES.length);
    const values = source === 'lekcja' ? Float64Array.from(FRAMES) : drawFrames(env.rng(STREAM_SB), n);
    return { p: num(env.params.p, P_MAIN), n, source, method: isMethod(env.params.metoda) ? env.params.metoda : 'interp', values, clouds: null };
  },
  view(s) {
    if (s.clouds) return cloudsScene(V, s.clouds, { truthMed: frameTruth(P_MED), truthHigh: frameTruth(s.p) });
    return barsScene(s);
  },
  readouts(s): Readout[] {
    const sorted = sortedCopy(s.values);
    const n = sorted.length;
    const r = readPercentile(sorted, s.p, s.method);
    const d = digitsOf(s);
    const ok = Number.isFinite(r.value);
    const out: Readout[] = [{ label: 'miejsce w szeregu', text: fmtNum(r.place, 2), value: r.place }];
    if (ok) {
      if (s.method === 'nearest') out.push({ label: `wartość z miejsca ${fmtInt(r.left)}`, text: `${ms(r.lo, d)} (bez interpolacji)`, tag: `m${r.left}` });
      else
        out.push(
          { label: 'dwie sąsiednie wartości', text: `${ms(r.lo, d)} i ${ms(r.hi, d)}`, tag: `m${r.left}` },
          { label: 'ułamek miejsca', text: fmtNum(r.frac, 2), value: r.frac, tag: 'drabinka' },
        );
      out.push(
        { label: `${pName(s.p)} (${METHOD_TEXT[s.method]})`, text: fmtNum(r.value, 3), value: r.value, tag: 'wynik', strong: true },
      );
      const behind = countAbove(sorted, r.value);
      out.push({ label: 'za percentylem stoi', text: `${fmtCount(behind, 'pomiar', 'pomiary', 'pomiarów')} (z definicji ${fmtNum(expectedBehind(n, s.p), 2)})`, tag: 'za' });
    } else {
      out.push({ label: `${pName(s.p)} (${METHOD_TEXT[s.method]})`, text: `${NO_VALUE} (miejsce poza szeregiem od 1 do ${fmtInt(n)})`, strong: true });
    }
    if (s.clouds) out.push({ label: 'powtórzenia', text: `${fmtInt(s.clouds.medians.length)} z ${fmtInt(REPEATS)}` });
    return out;
  },
  formulas,
  actions: [
    {
      id: 'powtorzenia',
      label: `${fmtInt(REPEATS)} powtórzeń`,
      *run(start, env) {
        const rng = env.rng(STREAM_SB_REPEAT);
        const medians: number[] = [];
        const highs: number[] = [];
        const make = (): Clouds => ({ n: start.n, p: start.p, method: start.method, medians: Float64Array.from(medians), highs: Float64Array.from(highs) });
        for (let r = 0; r < REPEATS; r++) {
          const [m, h] = repeatOnce(rng.fork(), start.n, start.p, start.method);
          medians.push(m);
          highs.push(h);
          if ((r + 1) % CHUNK === 0 && r + 1 < REPEATS) yield { ...start, clouds: make() };
        }
        return { ...start, clouds: make() };
      },
      progress: (s) => (s.clouds ? s.clouds.medians.length / REPEATS : 0),
    },
  ],
};
