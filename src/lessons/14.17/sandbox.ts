/**
 * Piaskownica 14.17: nagranie z suwaków (liczba klatek, prawdziwy kształt i skala ogona), próg, pytanie, ogon (Pareto / wykładniczy / dzwon),
 * metoda (przekroczenia progu / maksima z bloków) i akcja „Powtórz nagrania”. Przy ustawieniach domyślnych to samo nagranie co w krokach.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  ASK_MS, BLOCK, MIN_BLOCKS, MIN_EXC, N_FRAMES, PER, REQUIRED, SIGMA_TRUE, STUTTER_FLOOR, STREAM_BLOCKS, STREAM_BOOT, STREAM_REC, STREAM_REPS, THRESHOLD, XI_TRUE,
  bellOf, bellPerMillion, blockFit, countAbove, expPerMillion, expSigma, fitTail, generate, gevPerMillion, intervalOf, levelOf, longest, perMillion, topRank, truePerMillion,
  type BlockResult, type Boot, type Recording, type TailFit,
} from './model';
import { NO_LAYERS, perText, sceneOf, type Layers, type SceneData } from './scene';

export interface SandboxState {
  rec: Recording;
  fit: TailFit | null;
  boot: Boot | null;
  gev: BlockResult | null;
  reps: { values: number[]; truth: number; total: number } | null;
}
interface Options { n: number; xi: number; sigma: number; threshold: number; ask: number; block: number; tail: string; method: string }

export function optionsOf(env: Env): Options {
  const p = env.params;
  return { n: Number(p.n), xi: Number(p.xi), sigma: Number(p.sigma), threshold: Number(p.threshold), ask: Number(p.ask), block: Number(p.block), tail: String(p.tail), method: String(p.method) };
}

const fx = (x: number, d = 1): string => fmtFixed(x, d);
const cnt = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');
const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const REPS_MIN = 30, REPS_MAX = 200;
export const repCount = (count: number): number => Math.max(REPS_MIN, Math.min(REPS_MAX, Math.round(60_000 / Math.max(count, 1))));

function init(env: Env): SandboxState {
  const o = optionsOf(env), rec = generate(o.n, env.rng(STREAM_REC), o.xi, o.sigma), fit = fitTail(rec, o.threshold);
  return { rec, fit, boot: fit ? intervalOf(rec, fit, o.ask, env.rng(STREAM_BOOT)) : null, gev: blockFit(rec, o.block, env.rng(STREAM_BLOCKS)), reps: null };
}

function rowsOf(s: SandboxState, o: Options): Array<[string, string]> {
  const rows: Array<[string, string]> = [['próg', `${fmtInt(o.threshold)} ms`], ['przekroczeń', fmtInt(countAbove(s.rec, o.threshold))]];
  if (o.method === 'bloki') {
    if (s.gev) rows.push(['bloków', `${fmtInt(s.gev.blocks)} po ${fmtInt(s.gev.size)}`], ['raz na milion', `${fx(s.gev.level, 1)} ms`], [`na milion ponad ${fmtInt(o.ask)} ms`, fx(gevPerMillion(s.gev, o.ask), 1)]);
    else rows.push(['maksima z bloków', 'za mało bloków']);
    return rows;
  }
  if (!s.fit) { rows.push(['model ogona', 'za mało przekroczeń']); return rows; }
  rows.push(['kształt ξ', fx(s.fit.xi, 3)], ['skala σ', `${fx(s.fit.sigma, 2)} ms`], [`na milion ponad ${fmtInt(o.ask)} ms`, fx(perMillion(s.fit, o.ask), 1)]);
  if (s.boot) rows.push(['przedział 95%', `${fx(s.boot.lower, 1)} – ${fx(s.boot.upper, 1)}`]);
  return rows;
}

function view(s: SandboxState, env: Env): SceneSpec {
  const o = optionsOf(env), prog = o.method === 'prog';
  const data: SceneData = {
    rec: s.rec, threshold: o.threshold, ask: o.ask, fit: s.fit, excess: null, boot: prog ? s.boot : null,
    expSigma: s.fit ? expSigma(s.rec, o.threshold) : null, bell: bellOf(s.rec), truth: { xi: o.xi, sigma: o.sigma }, gev: s.gev, reps: s.reps, rows: rowsOf(s, o),
  };
  const layers: Layers = {
    ...NO_LAYERS, split: true, emp: true, thr: prog, model: true, band: prog, ask: true, truth: true, gev: !prog, reps: s.reps !== null,
    alt: prog && (o.tail === 'wykladniczy' || o.tail === 'dzwon') ? o.tail : null,
  };
  return sceneOf(data, layers, s.reps ? 'Histogram oszacowań z powtórzonych nagrań. Linia prawdy to wartość świata.' : 'Kropki: nagranie. Pomarańczowa krzywa: model. Cienka krzywa to prawda świata, znana tylko w piaskownicy.');
}

function readouts(s: SandboxState, env: Env): Readout[] {
  const o = optionsOf(env), rec = s.rec, n200 = countAbove(rec, o.ask), truth = truePerMillion(o.xi, o.sigma, o.ask);
  const out: Readout[] = [];
  if (o.method === 'bloki') {
    if (s.gev) out.push(
      { label: 'bloków', text: `${fmtInt(s.gev.blocks)} po ${fmtInt(s.gev.size)} klatek` },
      { label: 'poziom raz na milion klatek, z maksimów bloków', text: `${fx(s.gev.level, 1)} ms`, value: s.gev.level },
      { label: `klatek ponad ${fmtInt(o.ask)} ms na milion, z maksimów bloków`, text: fx(gevPerMillion(s.gev, o.ask), 1), value: gevPerMillion(s.gev, o.ask), strong: true });
    else out.push({ label: 'maksima z bloków', text: `za mało bloków (najmniej ${MIN_BLOCKS}): zmniejsz blok albo zwiększ nagranie` });
    const lv = s.fit ? levelOf(s.fit, PER) : null;
    out.push({ label: 'poziom raz na milion klatek, z progu', text: lv ? `${fx(lv.level, 1)} ms` : '— (za mało przekroczeń)' });
  } else if (s.fit) {
    const f = s.fit;
    out.push(
      { label: 'przekroczeń progu', text: `${fmtInt(f.count)} (${fx(f.rate * 100, 2)}% klatek)` },
      { label: 'kształt ξ', text: fx(f.xi, 3), value: f.xi },
      { label: 'skala σ', text: `${fx(f.sigma, 2)} ms`, value: f.sigma },
      { label: `klatek ponad ${fmtInt(o.ask)} ms na milion, z modelu`, text: fx(perMillion(f, o.ask), 1), value: perMillion(f, o.ask), strong: true });
    if (s.boot) out.push({ label: `przedział 95% (${s.boot.method === 'bootstrap' ? 'bootstrap' : 'przybliżenie normalne dla dużej liczby przekroczeń'})`, text: `od ${fx(s.boot.lower, 1)} do ${fx(s.boot.upper, 1)}` });
    for (const N of [1000, 10_000]) {
      const lv = levelOf(f, N), emp = topRank(rec, Math.round(rec.n / N));
      out.push({ label: `raz na ${fmtInt(N)} klatek: model | w nagraniu`, text: `${lv ? `${fx(lv.level, 1)} ms` : 'poniżej progu'} | ${emp === null ? '—' : `${fx(emp, 1)} ms`}` });
    }
    if (o.tail !== 'pareto') out.push({ label: o.tail === 'dzwon' ? 'dzwon: klatek na milion' : 'ogon wykładniczy: klatek na milion', text: perText(o.tail === 'dzwon' ? bellPerMillion(bellOf(rec), o.ask) : expPerMillion(f, expSigma(rec, f.threshold), o.ask)) });
  } else out.push({ label: 'model ogona', text: `za mało przekroczeń progu (najmniej ${MIN_EXC}): obniż próg albo zwiększ nagranie` });
  out.push(
    { label: `w nagraniu ponad ${fmtInt(o.ask)} ms`, text: `${cnt(n200)}, czyli ${fmtNum((n200 * PER) / rec.n, 1)} na milion` },
    { label: 'prawda świata na milion', text: fx(truth, truth < 10 ? 2 : 1), value: truth },
    { label: 'najdłuższa klatka', text: `${fx(longest(rec), 1)} ms`, value: longest(rec) });
  if (s.reps) {
    const v = s.reps.values, below = v.filter((x) => x <= REQUIRED).length;
    out.push({ label: 'powtórzone nagrania', text: `${fmtInt(v.length)} z ${fmtInt(s.reps.total)}` },
      { label: 'mediana oszacowań', text: fx(median(v), 1), value: median(v) },
      { label: `oszacowań nie większych niż ${fmtInt(REQUIRED)}`, text: `${fmtInt(below)} z ${fmtInt(v.length)}` });
  }
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'threshold', label: 'Próg', help: 'Od jakiego czasu klatki liczymy nadwyżki.', kind: 'slider', default: THRESHOLD, min: 30, max: 120, step: 5, format: (v) => `${fmtInt(v)} ms` },
    { id: 'n', label: 'Liczba klatek w nagraniu', kind: 'slider', default: N_FRAMES, values: [10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'xi', label: 'Prawdziwy kształt ξ', help: 'Kształt ogona w świecie, z którego losujemy nagranie. 0 to ogon wykładniczy.', kind: 'slider', default: XI_TRUE, min: 0, max: 0.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'sigma', label: 'Prawdziwa skala σ', help: `Skala nadwyżek ponad ${STUTTER_FLOOR} ms w tym świecie.`, kind: 'slider', default: SIGMA_TRUE, min: 5, max: 30, step: 1, format: (v) => `${fmtInt(v)} ms` },
    { id: 'ask', label: 'Czas z pytania', help: 'O jakie klatki pyta wydawca.', kind: 'slider', default: ASK_MS, min: 100, max: 400, step: 10, format: (v) => `${fmtInt(v)} ms` },
    { id: 'block', label: 'Wielkość bloku', help: 'Tylko dla maksimów z bloków.', kind: 'slider', default: BLOCK, values: [100, 200, 500, 1000, 2000, 5000, 10_000], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'tail', label: 'Ogon', help: 'Którą krzywą pokazać obok pomarańczowej (metoda „przekroczenia progu”).', kind: 'choice', default: 'pareto', options: [
      { value: 'pareto', label: 'tylko uogólniony Pareto' }, { value: 'wykladniczy', label: 'wykładniczy' }, { value: 'dzwon', label: 'dzwon' }] },
    { id: 'method', label: 'Metoda', kind: 'choice', default: 'prog', options: [{ value: 'prog', label: 'przekroczenia progu' }, { value: 'bloki', label: 'maksima z bloków' }] },
  ],
  init, view, readouts,
  actions: [{
    id: 'powtorz', label: 'Powtórz nagrania',
    *run(s, env) {
      const o = optionsOf(env), total = repCount(s.fit ? s.fit.count : 100), r = env.rng(STREAM_REPS), values: number[] = [], truth = truePerMillion(o.xi, o.sigma, o.ask);
      for (let i = 0; i < total; i++) {
        const rec = generate(o.n, r.fork(), o.xi, o.sigma), blockRng = r.fork();
        if (o.method === 'bloki') { const g = blockFit(rec, o.block, blockRng); values.push(g ? gevPerMillion(g, o.ask) : 0); }
        else { const f = fitTail(rec, o.threshold); values.push(f ? perMillion(f, o.ask) : 0); }
        if ((i + 1) % 10 === 0 && i + 1 < total) yield { ...s, reps: { values: [...values], truth, total } };
      }
      return { ...s, reps: { values, truth, total } };
    },
    progress: (s) => (s.reps ? s.reps.values.length / s.reps.total : 0),
  }],
  intro: `Ustaw nagranie i patrz, jak model ogona odpowiada na pytanie wydawcy. „Powtórz nagrania” losuje kolejne nagrania z tego samego świata (${fmtInt(REPS_MAX)}, a przy bardzo dużym nagraniu mniej, najmniej ${fmtInt(REPS_MIN)}) i rysuje histogram oszacowań z linią prawdy. Pole „Ziarno” pod sceną to nowe nagranie.`,
};
