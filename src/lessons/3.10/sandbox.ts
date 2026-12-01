/**
 * Lekcja 3.10 — piaskownica: tempo (0,2…10 / min), czas już przeczekany (0…300 s), próg alarmu ciszy (10…600 s),
 * oś pionowa krzywej „dłużej niż t” (liniowa / logarytmiczna), ziarno.
 * Doba przerw: 1 440 × tempo przerw z jednej puli liczb (strumień STREAM_SB), więc suwaki zmieniają wynik płynnie.
 * Góra: histogram przerw (18 koszyków od 0 do 6 średnich) z obrysem reszty czekania po przeczekanym czasie.
 * Dół: odsetek przerw dłuższych niż t, z progiem alarmu.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { DAY_MIN, LN2_SHOWN, RATE0, RATE_SLIDER, SB, SEC, STREAM_SB, ALARM, WAIT, binCounts, countAbove, drawUniforms, gapsOf, meanOf, pdfExp, residual, round, sfExp, summary, survivalPoints } from './model';
import { type Box, STEP_LAYOUT, histActors, histTop, p5, przerw, przerwGen, rateText, s1, sek, survActors, term } from './scene';

export interface SandboxState {
  rate: number;
  wait: number;
  thr: number;
  log: boolean;
  u: Float64Array;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const HIST: Box = { x0: -9.3, x1: 10.4, y0: 1.2, h: 5.2 };
const SURV: Box = { x0: -9.3, x1: 10.4, y0: -8.1, h: 5.0 };
const NB = 18;

/** Przerwy jednej doby przy tempie z suwaka. */
export const sbGaps = (s: SandboxState): Float64Array => gapsOf(s.u, meanOf(s.rate), Math.round(DAY_MIN * s.rate));
const span = (s: SandboxState): number => 6 * meanOf(s.rate);

function view(s: SandboxState): SceneSpec {
  const g = sbGaps(s);
  const mean = meanOf(s.rate);
  const bw = span(s) / NB;
  const counts = binCounts(g, bw, NB);
  const m = countAbove(g, s.wait);
  const resid = binCounts(g, bw, NB, s.wait).map((c) => (m > 0 ? (c * g.length) / m : 0));
  const model = { n: g.length, pdf: (x: number) => pdfExp(x, mean) };
  const xFmt = (v: number): string => fmtNum(v, 1);
  const h = histActors(HIST, {
    bw,
    nb: NB,
    counts,
    model,
    resid: m > 0 ? { heights: resid, opacity: 1 } : null,
    vline: s.wait > 0 && s.wait <= span(s) ? { x: s.wait, text: `${fmtInt(s.wait)} s` } : null,
    markers: [
      { key: 'mediana', value: mean * LN2_SHOWN, text: `mediana ${sek(mean * LN2_SHOWN)}`, row: 0 },
      { key: 'srednia', value: mean, text: `średnia ${sek(mean)}`, row: 1 },
    ],
    top: histTop(counts, model, bw, m >= 30 ? resid : []),
    xTitle: 'długość przerwy (s)',
    yTitle: 'liczba przerw',
    xFmt,
  });
  const sv = survActors(SURV, {
    tMax: span(s),
    log: s.log,
    data: survivalPoints(g, span(s), span(s) / 36),
    mean,
    thr: { t: s.thr, text: `${fmtInt(s.thr)} s: ${fmtPct(sfExp(s.thr, mean), 1)}` },
    xTitle: 't (s)',
  });
  const L = STEP_LAYOUT;
  const labels: LabelItem[] = [
    ...h.labels,
    ...sv.labels,
    { key: 'tytul', pos: [L.left, L.titleY, 0], text: `Doba: ${przerw(g.length)}, tempo ${rateText(s.rate)} / min`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'legenda', pos: [L.left, L.legendY, 0], text: `obrys przerywany: reszta czekania po ${fmtInt(s.wait)} s (udziały) · dół: odsetek dłuższych niż t`, style: 'muted', anchor: 'left' },
  ];
  const caption = s.thr > span(s) ? `Próg ${fmtInt(s.thr)} s leży poza wykresem (oś do ${fmtNum(span(s), 1)} s).` : 'Góra: przerwy tej doby i krzywa ze wzoru. Dół: odsetek przerw dłuższych niż t; kreska — próg alarmu ciszy.';
  return { camera: L.cam, actors: [...h.actors, ...sv.actors, { kind: 'labels', id: 'podpisy', items: labels }], caption };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'tempo', label: 'Tempo (błędów na minutę)', kind: 'slider', default: RATE0, min: RATE_SLIDER.min, max: RATE_SLIDER.max, step: RATE_SLIDER.step, format: (v) => rateText(v) },
    { id: 'czekanie', label: 'Czas już przeczekany (s)', kind: 'slider', default: WAIT, min: SB.wait.min, max: SB.wait.max, step: SB.wait.step, format: (v) => `${fmtInt(v)} s` },
    { id: 'prog', label: 'Próg alarmu ciszy (s)', kind: 'slider', default: ALARM, min: SB.thr.min, max: SB.thr.max, step: SB.thr.step, format: (v) => `${fmtInt(v)} s` },
    { id: 'log', label: 'Oś pionowa logarytmiczna', kind: 'toggle', default: false },
  ],
  intro: `Doba błędów przy wybranym tempie. Sprawdź trzy rzeczy: czy po dowolnie długim czekaniu obrys reszty dalej pokrywa się ze słupkami; jak próg alarmu ciszy przekłada się na liczbę fałszywych alarmów na dobę; czy odchylenie z danych trzyma się średniej przy każdym tempie. Nowa doba — inne losowanie niż w krokach.`,
  init(env) {
    return {
      rate: round(clamp(num(env.params.tempo, RATE0), RATE_SLIDER.min, RATE_SLIDER.max), 1),
      wait: Math.round(clamp(num(env.params.czekanie, WAIT), SB.wait.min, SB.wait.max)),
      thr: Math.round(clamp(num(env.params.prog, ALARM), SB.thr.min, SB.thr.max)),
      log: env.params.log === true,
      u: drawUniforms(env, SB.pool, STREAM_SB),
    };
  },
  view,
  readouts(s): Readout[] {
    const g = sbGaps(s);
    const d = summary(g);
    const mean = meanOf(s.rate);
    const r = residual(g, s.wait);
    const nDay = g.length;
    // ta sama średnia (jedno miejsce) i szansa (pięć miejsc) co we wzorze pod sceną
    const fp = nDay * round(sfExp(s.thr, round(mean, 1)), 5);
    const x = countAbove(g, s.thr);
    const out: Readout[] = [
      { label: 'średnia przerwa — wzór', text: s1(mean), value: round(mean, 1), tag: 'srednia' },
      { label: 'średnia przerwa — dane', text: s1(d.mean), value: round(d.mean, 1), tag: 'dane' },
      { label: `mediana — wzór (średnia × ${fmtFixed(LN2_SHOWN, 3)})`, text: s1(mean * LN2_SHOWN), value: round(mean * LN2_SHOWN, 1), tag: 'mediana' },
      { label: 'mediana — dane', text: s1(d.median), value: round(d.median, 1) },
      { label: 'odchylenie — wzór (= średnia)', text: s1(mean), value: round(mean, 1) },
      { label: 'odchylenie — dane', text: s1(d.sd), value: round(d.sd, 1) },
    ];
    if (r.n > 0) out.push({ label: `średnie dalsze czekanie po ${fmtInt(s.wait)} s — dane (z ${przerwGen(r.n)})`, text: s1(r.excess / r.n), value: round(r.excess / r.n, 1), tag: 'reszta', strong: true });
    else out.push({ label: `średnie dalsze czekanie po ${fmtInt(s.wait)} s — dane`, text: `brak przerw dłuższych niż ${fmtInt(s.wait)} s`, tag: 'reszta', strong: true });
    out.push(
      { label: `fałszywe alarmy ciszy na dobę (próg ${fmtInt(s.thr)} s) — wzór`, text: fmtFixed(fp, 1), value: round(fp, 1), tag: 'ogon', strong: true },
      { label: `fałszywe alarmy ciszy na dobę (próg ${fmtInt(s.thr)} s) — dane`, text: fmtInt(x), value: x, tag: 'ogon', strong: true },
    );
    return out;
  },
  formulas(s): LiveFormula[] {
    const mean = round(meanOf(s.rate), 1);
    const nDay = Math.round(DAY_MIN * s.rate);
    const p = round(sfExp(s.thr, mean), 5);
    return [
      { result: term('średnia przerwa (s)', mean, fmtNum(mean, 1), 'srednia'), expr: [term('sekund w minucie', SEC, fmtInt(SEC)), '/', term('tempo', s.rate, rateText(s.rate))] },
      { result: term(`szansa ciszy dłuższej niż ${fmtInt(s.thr)} s`, p, p5(p), 'ogon'), expr: ['e do potęgi (', term('minus próg (s)', -s.thr, `−${fmtInt(s.thr)}`), '/', term('średnia przerwa (s)', mean, fmtNum(mean, 1), 'srednia'), ')'] },
      { result: term('fałszywe alarmy na dobę (wzór)', round(nDay * p, 1), fmtFixed(nDay * p, 1), 'ogon'), expr: [term('przerwy w dobie', nDay, fmtInt(nDay)), '×', term('szansa ciszy dłuższej niż próg', p, p5(p), 'ogon')] },
    ];
  },
};
