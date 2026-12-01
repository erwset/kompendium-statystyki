/**
 * Lekcja 2.10 — piaskownica: dwa składniki o dowolnych średnich, odchyleniach i korelacji; suma albo różnica.
 * Odczyty: odchylenie z rachunku i z losowania, rozbicie wariancji na trzy pola.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { A, B, K_SLIDER, SB, STREAM_SB, comboSd, comboVar, combine, components, drawNoise, roundK, sampleStats, sdSpread, sharedPart, type Noise, type Part, type SampleStats } from './model';
import { CAM_MAIN, HG, PPU_MAIN, SC, histActors, ms, msFast, msn, num, scatterActors, sqGeom, squaresActors, term, wejsc } from './scene';

interface SbState {
  p1: Part;
  p2: Part;
  k: number;
  sign: 1 | -1;
  noise: Noise;
  a: Float64Array;
  b: Float64Array;
  c: Float64Array;
  st: SampleStats;
}

const numParam = (env: Env, id: string, def: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
};

function init(env: Env): SbState {
  const p1 = { mu: numParam(env, 'muA', A.mu), sd: numParam(env, 'sdA', A.sd) };
  const p2 = { mu: numParam(env, 'muB', B.mu), sd: numParam(env, 'sdB', B.sd) };
  const k = roundK(numParam(env, 'k', 0));
  const n = numParam(env, 'n', SB.n[1]);
  const sign: 1 | -1 = env.params.op === 'roznica' ? -1 : 1;
  const noise = drawNoise(env, STREAM_SB, n);
  const { a, b } = components(noise, k, p1, p2);
  return { p1, p2, k, sign, noise, a, b, c: combine(a, b, sign), st: sampleStats(a, b, sign) };
}

const meanOf = (s: SbState): number => (s.sign === 1 ? s.p1.mu + s.p2.mu : s.p2.mu - s.p1.mu);
const what = (s: SbState): string => (s.sign === 1 ? 'suma' : 'różnica');
const whatGen = (s: SbState): string => (s.sign === 1 ? 'sumy' : 'różnicy');

/** Krok koszyka: ok. 60 koszyków na osi, zaokrąglony do 1, 2 lub 5 × potęga dziesiątki. */
function binStep(span: number): number {
  const raw = span / 60;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/** Zakres osi: średnia ± 4 odchylenia (przy korelacji ±1 — największe możliwe), do pełnych koszyków. */
function histDomain(s: SbState): { domain: [number, number]; binW: number } {
  const half = 4 * (s.p1.sd + s.p2.sd);
  const m = meanOf(s);
  const binW = binStep(2 * half);
  return { domain: [Math.floor((m - half) / binW) * binW, Math.ceil((m + half) / binW) * binW], binW };
}

const axisDomain = (p: Part): [number, number] => {
  const step = p.sd <= 5 ? 5 : 10;
  return [Math.floor((p.mu - 3.8 * p.sd) / step) * step, Math.ceil((p.mu + 3.8 * p.sd) / step) * step];
};

function view(s: SbState): SceneSpec {
  const h = histDomain(s);
  const sdT = comboSd(s.p1.sd, s.p2.sd, s.k, s.sign);
  const m = meanOf(s);
  const geom = sqGeom(s.p1.sd, s.p2.sd, PPU_MAIN);
  const n = s.a.length;
  return {
    camera: CAM_MAIN,
    actors: [
      ...scatterActors(s.a, s.b, SC, axisDomain(s.p1), axisDomain(s.p2), {
        id: 'roz',
        titleX: 'składnik A [ms]',
        titleY: 'składnik B [ms]',
        maxDots: SB.maxDots,
        infoOf: (i) => `wejście ${fmtInt(i + 1)}: składnik A ${msFast(s.a[i])}, składnik B ${msFast(s.b[i])}`,
        brackets: { muX: s.p1.mu, sdX: s.p1.sd, muY: s.p2.mu, sdY: s.p2.sd },
      }),
      ...histActors(s.c, HG, h.domain, { id: 'hist', title: s.sign === 1 ? 'suma [ms]' : 'składnik B − składnik A [ms]', binW: h.binW, mean: m, band: sdT, label: `${num(m)} ± ${num(sdT)} ms`, ppu: PPU_MAIN }),
      ...squaresActors({ s1: s.p1.sd, s2: s.p2.sd, k: s.k, sign: s.sign, shared: true, result: 'plane', geom, names: ['składnik A', 'składnik B'] }),
    ],
    caption: `${wejsc(n)}${n > SB.maxDots ? ` (na wykresie rozrzutu pierwsze ${fmtInt(SB.maxDots)})` : ''}. Z prawej ${what(s)} składników z pasem ± jedno odchylenie z rachunku. Na dole wariancje jako pola: niebieskie — składnik A, pomarańczowe — składnik B, pas — wkład wspólny (szary, gdy odejmowany); bok fioletowego kwadratu to odchylenie ${whatGen(s)}.`,
  };
}

function formulas(s: SbState): LiveFormula[] {
  const v = comboVar(s.p1.sd, s.p2.sd, s.k, s.sign);
  const m = meanOf(s);
  const t1 = term('średnia A', s.p1.mu, fmtInt(s.p1.mu), 'zasoby');
  const t2 = term('średnia B', s.p2.mu, fmtInt(s.p2.mu), 'shadery');
  return [
    { result: term(`średnia ${whatGen(s)}`, m, fmtInt(m), 'suma'), expr: s.sign === 1 ? [t1, '+', t2] : [t2, '−', t1] },
    {
      result: term(`wariancja ${whatGen(s)}`, v, num(v), 'wynik'),
      expr: [
        term('wariancja A', s.p1.sd ** 2, fmtInt(s.p1.sd ** 2), 'zasoby'),
        '+',
        term('wariancja B', s.p2.sd ** 2, fmtInt(s.p2.sd ** 2), 'shadery'),
        s.sign === 1 ? '+' : '−',
        '2',
        '×',
        term('odchylenie A', s.p1.sd, fmtInt(s.p1.sd), 'zasoby'),
        '×',
        term('odchylenie B', s.p2.sd, fmtInt(s.p2.sd), 'shadery'),
        '×',
        term('korelacja', s.k, num(s.k), 'wspolny'),
      ],
    },
    { result: term(`odchylenie ${whatGen(s)}`, Math.sqrt(v), num(Math.sqrt(v)), 'wynik'), expr: ['pierwiastek z (', term(`wariancja ${whatGen(s)}`, v, num(v), 'wynik'), ')'] },
  ];
}

function readouts(s: SbState): Readout[] {
  const sdT = comboSd(s.p1.sd, s.p2.sd, s.k, s.sign);
  const sh = s.sign * sharedPart(s.p1.sd, s.p2.sd, s.k);
  const n = s.a.length;
  return [
    { label: `odchylenie ${whatGen(s)} z rachunku`, text: ms(sdT), value: Number(sdT.toFixed(1)), tag: 'wynik', strong: true },
    { label: `odchylenie ${whatGen(s)} z losowania (${wejsc(n)})`, text: ms(s.st.sdC), value: Number(s.st.sdC.toFixed(1)), tag: 'suma' },
    { label: 'typowy rozrzut wyniku z losowania', text: `±${fmtFixed(sdSpread(sdT, n), 2)} ms` },
    { label: 'pole niebieskie: wariancja A', text: fmtInt(s.p1.sd ** 2), value: s.p1.sd ** 2, tag: 'zasoby' },
    { label: 'pole pomarańczowe: wariancja B', text: fmtInt(s.p2.sd ** 2), value: s.p2.sd ** 2, tag: 'shadery' },
    { label: 'pas: wkład wspólny', text: num(sh), value: Number(sh.toFixed(1)), tag: 'wspolny' },
    { label: 'korelacja z danych', text: fmtFixed(s.st.corr, 2), value: Number(s.st.corr.toFixed(2)) },
  ];
}

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'muA', label: 'Średnia składnika A (ms)', kind: 'slider', default: A.mu, min: SB.mu.min, max: SB.mu.max, step: SB.mu.step, format: (v) => msn(v, 0) },
    { id: 'sdA', label: 'Odchylenie składnika A (ms)', kind: 'slider', default: A.sd, min: SB.sd.min, max: SB.sd.max, step: SB.sd.step, format: (v) => msn(v, 0) },
    { id: 'muB', label: 'Średnia składnika B (ms)', kind: 'slider', default: B.mu, min: SB.mu.min, max: SB.mu.max, step: SB.mu.step, format: (v) => msn(v, 0) },
    { id: 'sdB', label: 'Odchylenie składnika B (ms)', kind: 'slider', default: B.sd, min: SB.sd.min, max: SB.sd.max, step: SB.sd.step, format: (v) => msn(v, 0) },
    { id: 'k', label: 'Korelacja', kind: 'slider', default: 0, min: K_SLIDER.min, max: K_SLIDER.max, step: K_SLIDER.step, format: (v) => num(roundK(v)) },
    { id: 'n', label: 'Liczba wejść', kind: 'slider', default: SB.n[1], values: SB.n, min: SB.n[0], max: SB.n[SB.n.length - 1], scale: 'log', format: (v) => fmtInt(v) },
    {
      id: 'op',
      label: 'Działanie',
      kind: 'choice',
      default: 'suma',
      options: [
        { value: 'suma', label: 'suma' },
        { value: 'roznica', label: 'różnica (składnik B − składnik A)' },
      ],
    },
  ],
  init,
  view: (s) => view(s),
  formulas: (s) => formulas(s),
  readouts: (s) => readouts(s),
  intro: `Ustaw dwa składniki czasu wejścia i ich korelację. Sprawdź: średnie dodają się zawsze, a odchylenie sumy zależy od korelacji. Przełącz na różnicę i zobacz, kiedy rozrzut maleje, a kiedy nie. Odchylenie z losowania porównuj z rachunkiem przy ${fmtInt(SB.n[0])} i przy ${fmtInt(SB.n[SB.n.length - 1])} wejściach.`,
};
