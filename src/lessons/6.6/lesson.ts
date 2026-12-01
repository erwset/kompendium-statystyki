/**
 * LEKCJA 6.6 „Jeden przepis, cztery liczby — gdzie się psuje?” — przedziały dla średniej (mnożnik t), odsetka
 * (Wilson), różnicy dwóch grup (błąd standardowy różnicy) i tempa zdarzeń (przedział dokładny z Poissona).
 *
 * Układ plików lekcji:
 *   model.ts   — populacja Areny, próby, przedziały „jak na ekranie”, dokładne pokrycie odsetka,
 *   scene.ts   — stos przedziałów, pasy czterech miar, wykres pokrycia,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje (ten plik),
 *   sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe losowania: populacja, 100 prób po 10 sesji (średnia i odchylenie każdej),
 * 100 liczb awarii w próbach po 200 sesji przy prawdziwym 1,5%. Odsetek, różnica i tempo w krokach są stałe.
 */
import { ease, lerp } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, plural, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  POP_N,
  AXIS_DIFF,
  AXIS_FRAME,
  AXIS_MEAN,
  AXIS_PROP,
  AXIS_PROP_STRIP,
  AXIS_RATE,
  COUNT,
  COVERAGE_T,
  COVERAGE_Z,
  COV_WALD_STEP,
  COV_WILSON_STEP,
  DEFAULT_SEED_6_6,
  DIFF,
  DIFF_DF,
  DIFF_IV,
  ERROR_HOURS,
  LEVEL,
  NEW_IV,
  N_LARGE,
  N_MEAN,
  SIM_N,
  OLD_IV,
  PROP,
  PROP_WALD,
  PROP_WILSON,
  RATE,
  RATE_EXACT,
  RATE_NAIVE,
  STEP_ORDER,
  T_DIFF,
  T_MEAN,
  T_ONE,
  T_TABLE_N,
  Z95,
  coveringCounts,
  covers,
  drawCounts,
  drawSamples,
  meanIv,
  population,
  roundTo,
  tOf,
  waldIv,
  type MeanIv,
  type Population,
  type Samples,
  type StepId,
} from './model';
import {
  CAM_STEPS,
  L_STACK,
  band,
  bledow,
  drawHours,
  drawStack,
  drawStripRow,
  f1,
  f2,
  f3,
  finish,
  axis,
  godzin,
  godzinach,
  lvl,
  ms,
  newPic,
  ofCount,
  pc,
  przedzialy,
  rootText,
  rowY,
  sesjach,
  sesji,
  sesjiGen,
  stripTitle,
  term,
  vline,
  zZe,
  awarii,
  STRIP_X,
  type Pic,
  type StackLook,
  type StackRow,
} from './scene';
import { sessionFramesTruth } from '../../world';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  pop: Population;
  /** 100 prób po 10 sesji. */
  samples: Samples;
  /** Liczby awarii w 100 próbach po 200 sesji przy prawdziwym odsetku 1,5%. */
  counts: Int32Array;
}

export const PREDICT_MEAN = '6.6-p-srednia';
export const PREDICT_WALD = '6.6-p-naiwny';

function setup(env: Env): State {
  return { phase: 'pytanie', pop: population(env), samples: drawSamples(env, N_MEAN), counts: drawCounts(env, PROP.n, PROP.pTrue) };
}

const obejmuje = (k: number): string => verbFor(k, 'obejmuje', 'obejmują', 'obejmuje');
const pct1 = (x: number): string => fmtPct(x, 1);
const nazGodz = (x: number): string => `${f3(x)} ${plural(x, 'błędu', 'błędu', 'błędu', 'błędu')} na godzinę`;

// ───────────────────────────── liczby pokazywane ─────────────────────────────

export const firstIv = (s: State, mult: number): MeanIv => meanIv(s.samples.means[0], s.samples.sds[0], N_MEAN, mult);
const ivK = (s: State, k: number, mult: number): MeanIv => meanIv(s.samples.means[k], s.samples.sds[k], N_MEAN, mult);

/** Trafienia prób dla średniej z danym mnożnikiem. */
export function meanHits(s: State, mult: number): number {
  let h = 0;
  for (let k = 0; k < COUNT; k++) if (covers(ivK(s, k, mult), s.pop.truth)) h++;
  return h;
}

/** Trafienia naiwnych przedziałów odsetka (prawda 1,5%, w procentach). */
export function waldHits(s: State): number {
  let h = 0;
  for (let k = 0; k < COUNT; k++) if (covers(waldIv(s.counts[k], PROP.n, Z95), 100 * PROP.pTrue)) h++;
  return h;
}

/** Średnie odchylenie prób chybionych i trafionych (1,96). */
function sdSplit(s: State): { miss: number; hit: number; misses: number } {
  let sm = 0;
  let sh = 0;
  let nm = 0;
  for (let k = 0; k < COUNT; k++) {
    if (covers(ivK(s, k, Z95), s.pop.truth)) sh += s.samples.sds[k];
    else {
      sm += s.samples.sds[k];
      nm++;
    }
  }
  return { miss: nm ? sm / nm : NaN, hit: nm < COUNT ? sh / (COUNT - nm) : NaN, misses: nm };
}

const WALD_K = coveringCounts(PROP.n, PROP.pTrue, 'wald', Z95);
const WALD_K_LO = WALD_K[0];
const WALD_K_HI = WALD_K[WALD_K.length - 1];

// ───────────────────────────── wzory ─────────────────────────────

function meanFormulas(iv: MeanIv, multLabel: string, withSe: boolean): LiveFormula[] {
  const out: LiveFormula[] = [];
  if (withSe) out.push({ result: term('błąd standardowy (ms)', iv.se, f3(iv.se), 'blad'), expr: [term('odchylenie w próbie', iv.s, f2(iv.s)), '/', term(`pierwiastek z ${fmtInt(N_MEAN)}`, iv.root, rootText(iv.root))] });
  const mt = (v: number): string => (Number.isInteger(v * 100) ? f2(v) : f3(v));
  out.push(
    { result: term('połowa szerokości (ms)', iv.half, f2(iv.half), 'przedzial'), expr: [term(multLabel, iv.mult, mt(iv.mult)), '×', term('błąd standardowy', iv.se, f3(iv.se), 'blad')] },
    { result: term('dolny koniec (ms)', iv.lo, f2(iv.lo), 'przedzial'), expr: [term('średnia z próby', iv.est, f2(iv.est), 'oszacowanie'), '−', term('połowa szerokości', iv.half, f2(iv.half), 'przedzial')] },
    { result: term('górny koniec (ms)', iv.hi, f2(iv.hi), 'przedzial'), expr: [term('średnia z próby', iv.est, f2(iv.est), 'oszacowanie'), '+', term('połowa szerokości', iv.half, f2(iv.half), 'przedzial')] },
  );
  return out;
}

const hitFormula = (hits: number, label: string): LiveFormula => ({
  result: term(`odsetek trafień ${label}`, hits / COUNT, fmtPct(hits / COUNT), 'trafienia'),
  expr: [term('przedziały obejmujące prawdę', hits, fmtInt(hits), 'trafienia'), '/', term('wszystkie przedziały', COUNT, fmtInt(COUNT))],
});

const W = PROP_WALD;
const WI = PROP_WILSON;
const P_TXT = fmtFixed(PROP.k / PROP.n, 3);
const Q_TXT = fmtFixed(1 - PROP.k / PROP.n, 3);

function waldFormulas(): LiveFormula[] {
  return [
    { result: term('odsetek (%)', W.est, f2(W.est), 'oszacowanie'), expr: [term('na procenty', 100, '100'), '×', term('awarie', PROP.k, fmtInt(PROP.k)), '/', term('sesje', PROP.n, fmtInt(PROP.n))] },
    {
      result: term('błąd standardowy (punkty procentowe)', W.sePp, fmtFixed(W.sePp, 4), 'blad'),
      expr: [term('na punkty procentowe', 100, '100'), '×', 'pierwiastek z (', term('odsetek', PROP.k / PROP.n, P_TXT), '×', term('(1 − odsetek)', 1 - PROP.k / PROP.n, Q_TXT), '/', term('sesje', PROP.n, fmtInt(PROP.n)), ')'],
    },
    { result: term('połowa szerokości (punkty procentowe)', W.half, f2(W.half), 'przedzial'), expr: [term('mnożnik', W.z, f2(W.z)), '×', term('błąd standardowy', W.sePp, fmtFixed(W.sePp, 4), 'blad')] },
    { result: term('dolny koniec (%)', W.lo, f2(W.lo), 'przedzial'), expr: [term('odsetek', W.est, f2(W.est), 'oszacowanie'), '−', term('połowa szerokości', W.half, f2(W.half), 'przedzial')] },
  ];
}

function wilsonFormulas(): LiveFormula[] {
  return [
    { result: term('środek (%)', WI.center, f3(WI.center), 'wilson'), expr: [term('na procenty', 100, '100'), '×', '(', term('awarie', PROP.k, fmtInt(PROP.k)), '+', term(`${f2(Z95)}² / 2`, WI.a, f2(WI.a)), ')', '/', '(', term('sesje', PROP.n, fmtInt(PROP.n)), '+', term(`${f2(Z95)}²`, WI.b, f2(WI.b)), ')'] },
    { result: term('mnożnik połowy', WI.factor, fmtFixed(WI.factor, 6)), expr: [term('mnożnik', WI.z, f2(WI.z)), '/', '(', term('sesje', PROP.n, fmtInt(PROP.n)), '+', term(`${f2(Z95)}²`, WI.b, f2(WI.b)), ')'] },
    {
      result: term('pierwiastek', WI.root, fmtFixed(WI.root, 4)),
      expr: ['pierwiastek z (', term('awarie', PROP.k, fmtInt(PROP.k)), '×', term('sesje bez awarii', PROP.n - PROP.k, fmtInt(PROP.n - PROP.k)), '/', term('sesje', PROP.n, fmtInt(PROP.n)), '+', term(`${f2(Z95)}² / 4`, WI.c, f2(WI.c)), ')'],
    },
    { result: term('połowa szerokości (punkty procentowe)', WI.half, f3(WI.half), 'wilson'), expr: [term('na punkty procentowe', 100, '100'), '×', term('mnożnik połowy', WI.factor, fmtFixed(WI.factor, 6)), '×', term('pierwiastek', WI.root, fmtFixed(WI.root, 4))] },
    { result: term('dolny koniec (%)', WI.lo, f3(WI.lo), 'wilson'), expr: [term('środek', WI.center, f3(WI.center), 'wilson'), '−', term('połowa szerokości', WI.half, f3(WI.half), 'wilson')] },
    { result: term('górny koniec (%)', WI.hi, f3(WI.hi), 'wilson'), expr: [term('środek', WI.center, f3(WI.center), 'wilson'), '+', term('połowa szerokości', WI.half, f3(WI.half), 'wilson')] },
  ];
}

const D = DIFF_IV;
function diffFormulas(): LiveFormula[] {
  return [
    { result: term('błąd standardowy jednej średniej (ms)', D.se1, f2(D.se1), 'pas-roznica'), expr: [term('odchylenie', DIFF.sd, f2(DIFF.sd)), '/', term(`pierwiastek z ${fmtInt(DIFF.n)}`, D.root, rootText(D.root))] },
    {
      result: term('błąd standardowy różnicy (ms)', D.sed, f2(D.sed), 'roznica'),
      expr: ['pierwiastek z (', term('błąd starego', D.se1, f2(D.se1)), '×', term('błąd starego', D.se1, f2(D.se1)), '+', term('błąd nowego', D.se2, f2(D.se2)), '×', term('błąd nowego', D.se2, f2(D.se2)), ')'],
    },
    { result: term('połowa szerokości (ms)', D.half, f2(D.half), 'roznica'), expr: [term(`mnożnik t (${fmtCount(DIFF_DF, 'stopień', 'stopnie', 'stopni')})`, D.mult, f3(D.mult)), '×', term('błąd standardowy różnicy', D.sed, f2(D.sed), 'roznica')] },
    { result: term('dolny koniec (ms)', D.lo, f2(D.lo), 'roznica'), expr: [term('różnica', D.est, f2(D.est)), '−', term('połowa szerokości', D.half, f2(D.half), 'roznica')] },
    { result: term('górny koniec (ms)', D.hi, f2(D.hi), 'roznica'), expr: [term('różnica', D.est, f2(D.est)), '+', term('połowa szerokości', D.half, f2(D.half), 'roznica')] },
  ];
}

const RN = RATE_NAIVE;
const RE = RATE_EXACT;
function rateFormulas(): LiveFormula[] {
  return [
    { result: term('tempo (błędy na godzinę)', RN.est, f3(RN.est), 'oszacowanie'), expr: [term('błędy', RATE.k, fmtInt(RATE.k)), '/', term('godziny gry', RATE.hours, fmtInt(RATE.hours))] },
    { result: term('połowa naiwna', RN.half, f3(RN.half), 'naiwny'), expr: [term('mnożnik', RN.z, f2(RN.z)), '×', term(`pierwiastek z ${fmtInt(RATE.k)}`, RN.rootK, f2(RN.rootK)), '/', term('godziny gry', RATE.hours, fmtInt(RATE.hours))] },
    { result: term('dolna granica dokładna', RE.lo, f3(RE.lo), 'dokladny'), expr: [term('najmniejsza liczba błędów', RE.kLo, f2(RE.kLo)), '/', term('godziny gry', RATE.hours, fmtInt(RATE.hours))] },
    { result: term('górna granica dokładna', RE.hi, f3(RE.hi), 'dokladny'), expr: [term('największa liczba błędów', RE.kHi, f2(RE.kHi)), '/', term('godziny gry', RATE.hours, fmtInt(RATE.hours))] },
  ];
}

/** Krok 1: cztery oszacowania z raportu; średnia liczona z sesji pierwszej próby. */
function estimateFormulas(s: State): LiveFormula[] {
  const xs = Array.from(s.samples.first);
  const sum = roundTo(xs.reduce((a, b) => a + b, 0), 1);
  const m = roundTo(sum / N_MEAN, 2);
  return [
    { result: term('średni czas klatki (ms)', m, f2(m), 'oszacowanie'), expr: [term(`suma czasów ${sesjiGen(N_MEAN)}`, sum, f1(sum)), '/', term('liczba sesji', N_MEAN, fmtInt(N_MEAN))] },
    { result: term('odsetek sesji z awarią (%)', W.est, f2(W.est)), expr: [term('na procenty', 100, '100'), '×', term('awarie', PROP.k, fmtInt(PROP.k)), '/', term('sesje', PROP.n, fmtInt(PROP.n))] },
    { result: term('różnica stary − nowy (ms)', D.est, f2(D.est)), expr: [term('średnia starego', DIFF.oldMean, f2(DIFF.oldMean)), '−', term('średnia nowego', DIFF.newMean, f2(DIFF.newMean))] },
    { result: term('tempo błędów (na godzinę)', RN.est, f3(RN.est)), expr: [term('błędy', RATE.k, fmtInt(RATE.k)), '/', term('godziny gry', RATE.hours, fmtInt(RATE.hours))] },
  ];
}

// ───────────────────────────── teksty wspólne ─────────────────────────────

const tableQuestion = (s: State, withRecipe: boolean): OverlaySpec => {
  const iv = firstIv(s, Z95);
  const cols = ['dane', 'oszacowanie', ...(withRecipe ? ['przepis z lekcji 6.5'] : [])];
  const rec = withRecipe ? [{ text: `± ${f2(Z95)} × błąd standardowy` }] : [];
  return {
    kind: 'table',
    id: 'tabela',
    title: `Cztery przedziały ${lvl(LEVEL)} do raportu`,
    placement: 'full',
    columns: ['', ...cols],
    rows: [
      { header: 'średni czas klatki', cells: [{ text: `${sesji(N_MEAN)} pierwszego dnia` }, { text: ms(iv.est), tag: 'oszacowanie' }, ...rec] },
      { header: 'odsetek sesji z awarią', cells: [{ text: `${awarii(PROP.k)} na ${sesjiGen(PROP.n)}` }, { text: pc(W.est) }, ...rec] },
      { header: 'różnica stary − nowy', cells: [{ text: `po ${sesjiGen(DIFF.n)}` }, { text: ms(D.est) }, ...rec] },
      { header: 'tempo błędów klienta', cells: [{ text: `${bledow(RATE.k)} w ${godzinach(RATE.hours)}` }, { text: `${f3(RN.est)} na godzinę` }, ...rec] },
    ],
  };
};

const range = (lo: string, hi: string, unit: string): string => `od ${lo} do ${hi}${unit === '%' ? '%' : ` ${unit}`}`;
const rateRange = (lo: number, hi: number): string => `od ${f3(lo)} do ${f3(hi)} na godzinę`;
const dots = (lo: string, hi: string): string => `${lo} … ${hi}`;

function answerTable(s: State): OverlaySpec {
  const t = firstIv(s, T_MEAN);
  return {
    kind: 'table',
    id: 'tabela',
    title: `Raport: cztery przedziały ${lvl(LEVEL)}`,
    placement: 'full',
    columns: ['', 'metoda', 'przedział'],
    rows: [
      { header: `średnia z ${sesjiGen(N_MEAN)}`, cells: [{ text: `mnożnik t (${fmtInt(N_MEAN - 1)} stopni swobody)` }, { text: range(f2(t.lo), f2(t.hi), 'ms'), strong: true }] },
      { header: 'odsetek awarii', cells: [{ text: 'Wilson' }, { text: range(f2(WI.lo), f2(WI.hi), '%'), strong: true }] },
      { header: 'różnica stary − nowy', cells: [{ text: 'błąd standardowy różnicy, mnożnik t' }, { text: range(f2(D.lo), f2(D.hi), 'ms'), strong: true }] },
      { header: 'tempo błędów', cells: [{ text: 'dokładny (Poisson)' }, { text: rateRange(RE.lo, RE.hi), strong: true }] },
    ],
  };
}

// ───────────────────────────── obraz: stos ─────────────────────────────

const meanTruth = (s: State): StackLook['truth'] => ({ value: s.pop.truth, text: `prawdziwa średnia: ${ms(s.pop.truth)}` });

function meanRows(s: State, mult: number, color: 'neutral' | 'orange', ghost: number | null): StackRow[] {
  const out: StackRow[] = [];
  for (let k = 0; k < COUNT; k++) {
    const iv = ivK(s, k, mult);
    const g = ghost === null ? null : ivK(s, k, ghost);
    out.push({ key: `w${k}`, iv, hit: covers(iv, s.pop.truth), color, ghost: g, info: `próba ${fmtInt(k + 1)}: ${f2(iv.est)} ± ${mult === Z95 ? f2(mult) : f3(mult)} × ${f3(iv.se)} = ${f2(iv.est)} ± ${f2(iv.half)}, czyli ${dots(f2(iv.lo), f2(iv.hi))} ms` });
  }
  return out;
}

function waldRows(s: State): StackRow[] {
  const out: StackRow[] = [];
  for (let k = 0; k < COUNT; k++) {
    const iv = waldIv(s.counts[k], PROP.n, Z95);
    out.push({ key: `w${k}`, iv, hit: covers(iv, 100 * PROP.pTrue), color: 'neutral', info: `próba ${fmtInt(k + 1)}: ${awarii(s.counts[k])} na ${fmtInt(PROP.n)}, przedział ${dots(f2(iv.lo), f2(iv.hi))}%` });
  }
  return out;
}

const fmtMs = (v: number): string => fmtInt(v);
const fmtP = (v: number): string => `${fmtNum(v, 1)}%`;

function tTable(): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    placement: 'bottom',
    columns: ['', ...T_TABLE_N.map((n) => sesji(n))],
    rows: [
      { header: 'stopnie swobody', cells: T_TABLE_N.map((n) => ({ text: fmtInt(n - 1) })) },
      { header: `mnożnik t (${lvl(LEVEL)})`, cells: T_TABLE_N.map((n) => ({ text: f3(tOf(LEVEL, n - 1)), strong: n === N_MEAN })) },
    ],
  };
}

function stackLookOf(s: State, ph: Phase): StackLook {
  if (ph === 'naiwny') {
    const h = waldHits(s);
    return {
      domain: AXIS_PROP,
      fmt: fmtP,
      axisTitle: `odsetek sesji z awarią w próbie ${sesjiGen(PROP.n)}`,
      truth: { value: 100 * PROP.pTrue, text: `prawdziwy odsetek: ${pc(100 * PROP.pTrue, 1)}` },
      rows: waldRows(s),
      total: COUNT,
      counter: `naiwny łapie: ${ofCount(h, COUNT)}`,
      legend: [`szare odcinki: przedział naiwny (± ${f2(Z95)} × błąd standardowy z wyniku)`, 'cienki — obejmuje prawdę; gruby z lampką — chybia'],
      caption: caption(ph),
    };
  }
  const t = ph === 'mnoznik';
  const hz = meanHits(s, Z95);
  const ht = meanHits(s, T_MEAN);
  return {
    domain: AXIS_MEAN,
    fmt: fmtMs,
    axisTitle: `średni czas klatki w próbie ${sesjiGen(N_MEAN)} (ms)`,
    truth: meanTruth(s),
    rows: t ? meanRows(s, T_MEAN, 'orange', Z95) : meanRows(s, Z95, 'neutral', null),
    total: COUNT,
    counter: t ? `z mnożnikiem t: ${ofCount(ht, COUNT)}, z ${f2(Z95)}: ${ofCount(hz, COUNT)}` : `łapie: ${ofCount(hz, COUNT)}`,
    legend: t ? null : [`szare odcinki: średnia ± ${f2(Z95)} × błąd standardowy`, 'cienki — obejmuje prawdę; gruby z lampką — chybia'],
    overlays: t ? [tTable()] : undefined,
    caption: caption(ph),
  };
}

// ───────────────────────────── obraz: pasy ─────────────────────────────

const Y = {
  mean: { title: 10.0, a: 9.1, b: 8.4, axis: 7.6 },
  prop: { title: 5.9, a: 5.0, b: 4.3, axis: 3.5 },
  diff: { title: 1.8, a: 0.95, b: 0.3, axis: -0.5, d: -1.9, daxis: -2.7 },
  rate: { title: -4.4, a: -5.3, b: -6.0, axis: -6.8, hours: -8.6, note: -9.75 },
};

const STRIPS: Record<'wilson' | 'roznica' | 'tempo' | 'odpowiedz', number> = { wilson: 2, roznica: 3, tempo: 4, odpowiedz: 4 };

function drawMeanStrip(p: Pic, s: State): void {
  const tag = 'pas-srednia';
  const z = firstIv(s, Z95);
  const t = firstIv(s, T_MEAN);
  stripTitle(p, 'tytul-srednia', Y.mean.title, `Średnia z ${sesjiGen(N_MEAN)}: czas klatki (ms)`, tag);
  drawStripRow(p, AXIS_MEAN, { key: 'sr-a', label: `± ${f2(Z95)}`, iv: z, color: 'neutral', text: dots(f2(z.lo), f2(z.hi)), info: `± ${f2(Z95)}: ${dots(f2(z.lo), f2(z.hi))} ms`, y: Y.mean.a }, tag);
  drawStripRow(p, AXIS_MEAN, { key: 'sr-b', label: `t, ${fmtInt(N_MEAN - 1)} stopni`, iv: t, color: 'orange', text: dots(f2(t.lo), f2(t.hi)), info: `mnożnik t: ${dots(f2(t.lo), f2(t.hi))} ms`, y: Y.mean.b }, tag);
  vline(p, 'prawda-srednia', AXIS_MEAN, s.pop.truth, Y.mean.axis, Y.mean.a + 0.45, tag, { text: `prawda: ${ms(s.pop.truth)}`, y: Y.mean.title });
  p.axes.push(axis('os-srednia', Y.mean.axis, STRIP_X, AXIS_MEAN, fmtMs, 7));
}

function drawPropStrip(p: Pic): void {
  const tag = 'pas-odsetek';
  stripTitle(p, 'tytul-odsetek', Y.prop.title, `Odsetek sesji z awarią: ${fmtInt(PROP.k)} na ${fmtInt(PROP.n)} (%)`, tag);
  drawStripRow(p, AXIS_PROP_STRIP, { key: 'od-a', label: 'naiwny', iv: W, color: 'neutral', text: `${dots(f2(W.lo), f2(W.hi))}%`, info: `przedział naiwny: ${dots(f2(W.lo), f2(W.hi))}%`, y: Y.prop.a }, tag);
  drawStripRow(p, AXIS_PROP_STRIP, { key: 'od-b', label: 'Wilson', iv: WI, color: 'orange', text: `${dots(f2(WI.lo), f2(WI.hi))}%`, info: `przedział Wilsona: ${dots(f2(WI.lo), f2(WI.hi))}%`, y: Y.prop.b }, tag);
  const x = (v: number): number => STRIP_X[0] + ((v - AXIS_PROP_STRIP[0]) / (AXIS_PROP_STRIP[1] - AXIS_PROP_STRIP[0])) * (STRIP_X[1] - STRIP_X[0]);
  p.bg.push({ key: 'pod-zerem', pos: [(x(AXIS_PROP_STRIP[0]) + x(0)) / 2, (Y.prop.axis + Y.prop.a + 0.4) / 2, -0.04], size: [x(0) - x(AXIS_PROP_STRIP[0]), Y.prop.a + 0.4 - Y.prop.axis, 0.02], color: 'grid', opacity: 0.6, tags: [tag], info: 'poniżej 0% — odsetek nie może tu leżeć' });
  p.axes.push(axis('os-odsetek', Y.prop.axis, STRIP_X, AXIS_PROP_STRIP, fmtP, 8));
}

function drawDiffStrip(p: Pic): void {
  const tag = 'pas-roznica';
  stripTitle(p, 'tytul-roznica', Y.diff.title, `Stary i nowy build po ${sesjiGen(DIFF.n)}; różnica stary − nowy (ms)`, tag);
  band(p, 'wspolne', AXIS_FRAME, OLD_IV.lo, NEW_IV.hi, Y.diff.b - 0.3, Y.diff.a + 0.3, tag);
  drawStripRow(p, AXIS_FRAME, { key: 'ro-a', label: 'stary', iv: OLD_IV, color: 'neutral', text: dots(f2(OLD_IV.lo), f2(OLD_IV.hi)), info: `stary build: ${dots(f2(OLD_IV.lo), f2(OLD_IV.hi))} ms`, y: Y.diff.a }, tag);
  drawStripRow(p, AXIS_FRAME, { key: 'ro-b', label: 'nowy', iv: NEW_IV, color: 'neutral', text: dots(f2(NEW_IV.lo), f2(NEW_IV.hi)), info: `nowy build: ${dots(f2(NEW_IV.lo), f2(NEW_IV.hi))} ms`, y: Y.diff.b }, tag);
  p.axes.push(axis('os-czas', Y.diff.axis, STRIP_X, AXIS_FRAME, fmtMs, 8));
  drawStripRow(p, AXIS_DIFF, { key: 'ro-d', label: 'różnica', iv: D, color: 'orange', text: dots(f2(D.lo), f2(D.hi)), info: `przedział różnicy: ${dots(f2(D.lo), f2(D.hi))} ms`, y: Y.diff.d }, tag);
  vline(p, 'zero', AXIS_DIFF, 0, Y.diff.daxis, Y.diff.d + 0.5, tag);
  p.axes.push(axis('os-roznica', Y.diff.daxis, STRIP_X, AXIS_DIFF, fmtMs, 6));
}

function drawRateStrip(p: Pic): void {
  const tag = 'pas-tempo';
  stripTitle(p, 'tytul-tempo', Y.rate.title, `Tempo: ${bledow(RATE.k)} w ${godzinach(RATE.hours)} (błędy na godzinę)`, tag);
  drawStripRow(p, AXIS_RATE, { key: 'te-a', label: 'naiwny', iv: RN, color: 'neutral', text: dots(f3(RN.lo), f3(RN.hi)), info: `przedział naiwny: ${dots(f3(RN.lo), f3(RN.hi))} na godzinę`, y: Y.rate.a }, tag);
  drawStripRow(p, AXIS_RATE, { key: 'te-b', label: 'dokładny', iv: RE, color: 'orange', text: dots(f3(RE.lo), f3(RE.hi)), info: `przedział dokładny: ${dots(f3(RE.lo), f3(RE.hi))} na godzinę`, y: Y.rate.b }, tag);
  p.axes.push(axis('os-tempo', Y.rate.axis, STRIP_X, AXIS_RATE, (v) => fmtNum(v, 1), 7));
  drawHours(p, RATE.hours, ERROR_HOURS, Y.rate.hours, tag);
  p.labels.push({ key: 'godziny', pos: [-11.4, Y.rate.note, 0.2], text: `szare kreski: ${godzin(RATE.hours)} gry; niebieskie kropki: ${bledow(RATE.k)}`, anchor: 'left', style: 'muted', tags: [tag] });
}

function stripsScene(s: State, ph: 'wilson' | 'roznica' | 'tempo' | 'odpowiedz'): SceneSpec {
  const p = newPic();
  const k = STRIPS[ph];
  drawMeanStrip(p, s);
  drawPropStrip(p);
  if (k >= 3) drawDiffStrip(p);
  if (k >= 4) drawRateStrip(p);
  const emph = ph === 'wilson' ? 'pas-odsetek' : ph === 'roznica' ? 'pas-roznica' : ph === 'tempo' ? 'pas-tempo' : null;
  return finish(CAM_STEPS, p, caption(ph), { ...(emph ? { emphasize: [emph] } : {}), ...(ph === 'odpowiedz' ? { overlays: [answerTable(s)] } : {}) });
}

const MIX_TRUTH = sessionFramesTruth().mean;

function caption(ph: Phase): string {
  switch (ph) {
    case 'pytanie':
    case 'przepis':
      return 'Cztery liczby z raportu nowego buildu Areny.';
    case 'srednia':
      return `Każdy odcinek to przedział z jednej próby ${sesjiGen(N_MEAN)}. Przerywana linia: prawdziwa średnia Areny (z wygenerowanej populacji ${fmtInt(POP_N)} sesji; prawda całej mieszanki Areny to ${ms(MIX_TRUTH)}).`;
    case 'mnoznik':
      return `Pomarańczowe odcinki: mnożnik t; szare pod spodem: ${f2(Z95)}. Tabela: mnożniki t dla różnych liczebności.`;
    case 'naiwny':
      return `Każdy szary odcinek to przedział naiwny z jednej próby ${sesjiGen(PROP.n)}. Przerywana linia: prawdziwy odsetek.`;
    case 'wilson':
      return 'Pas odsetka: szary — przedział naiwny, pomarańczowy — Wilsona. Szare tło: poniżej 0%.';
    case 'roznica':
      return 'Pas różnicy: szare — osobne przedziały buildów (część wspólna w tle), pomarańczowy — przedział różnicy; przerywana linia: zero.';
    case 'tempo':
      return 'Pas tempa: szary — przedział naiwny, pomarańczowy — dokładny.';
    default:
      return 'Cztery przedziały do raportu.';
  }
}

const lookCache = new WeakMap<State, StackLook>();
function lookOf(s: State): StackLook {
  let look = lookCache.get(s);
  if (!look) lookCache.set(s, (look = stackLookOf(s, s.phase)));
  return look;
}

function sceneOf(s: State): SceneSpec {
  const ph = s.phase;
  if (ph === 'pytanie' || ph === 'przepis') return finish(CAM_STEPS, newPic(), caption(ph), { overlays: [tableQuestion(s, ph === 'przepis')] });
  if (ph === 'srednia' || ph === 'mnoznik' || ph === 'naiwny') {
    const look = lookOf(s);
    const p = newPic();
    drawStack(p, L_STACK, look);
    return finish(CAM_STEPS, p, look.caption, look.overlays ? { overlays: look.overlays } : {});
  }
  return stripsScene(s, ph);
}

const memo = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let hit = memo.get(s);
  if (!hit) memo.set(s, (hit = sceneOf(s)));
  return hit;
}

/** Przedziały spadają na stos jeden po drugim: pierwsze 10 powoli, reszta szybko. Wiersze liczone raz na stan. */
const SLOW = 10;
function stackFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const look = lookOf(next);
  const f = t < 0.5 ? 1 + (SLOW - 1) * (t / 0.5) : SLOW + (COUNT - SLOW) * ((t - 0.5) / 0.5);
  const placed = Math.min(COUNT, Math.floor(f));
  const frac = f - placed;
  const L = L_STACK;
  const rows: StackRow[] = look.rows.slice(0, placed);
  if (placed < COUNT) rows.push({ ...look.rows[placed], y: lerp(L.stack[1] + 0.6, rowY(L, placed, COUNT), ease(frac)), opacity: Math.min(1, frac * 3) });
  let hits = 0;
  for (let j = 0; j < placed; j++) if (look.rows[j].hit) hits++;
  const p = newPic();
  const label = next.phase === 'naiwny' ? 'naiwny łapie' : 'łapie';
  drawStack(p, L, { ...look, rows, counter: `${label}: ${ofCount(hits, placed)}` });
  return finish(CAM_STEPS, p, look.caption);
}

// ───────────────────────────── predykcje ─────────────────────────────

const EXP_Z = Math.round(COVERAGE_Z[N_MEAN] * COUNT);

const predictMean: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MEAN,
  title: `Ile ze ${fmtInt(COUNT)} przedziałów z ${sesjiGen(N_MEAN)}`,
  prompt: `Policzymy przedział „średnia ± ${f2(Z95)} × błąd standardowy” dla ${fmtInt(COUNT)} różnych prób po ${sesjiGen(N_MEAN)} Areny.\n\n**Ile ${zZe(COUNT)} ${fmtInt(COUNT)} takich przedziałów obejmie prawdziwą średnią?**`,
  input: { type: 'number', min: 0, max: COUNT, step: 1, format: (v) => przedzialy(v) },
  hints: [
    `Mnożnik ${f2(Z95)} zakłada, że błąd standardowy znamy dokładnie. Czy z ${sesjiGen(N_MEAN)} znamy go dokładnie?`,
    'Odchylenie z małej próby samo się waha. Co się dzieje z przedziałem, gdy wyjdzie za małe?',
    `Za małe odchylenie daje za krótki przedział, który częściej chybia. Dlatego przy ${sesjach(N_MEAN)} wychodzi zwykle trochę mniej niż ${fmtInt(LEVEL)} na ${fmtInt(COUNT)} — symulacja wielu tysięcy prób daje ok. ${fmtInt(EXP_Z)}.`,
  ],
  explanation: `Ok. ${fmtInt(EXP_Z)} na ${fmtInt(COUNT)}: przy ${sesjach(N_MEAN)} metoda z ${f2(Z95)} obejmuje prawdę średnio w ok. ${pct1(COVERAGE_Z[N_MEAN])} prób, a nie w ${lvl(LEVEL)}.`,
  reveal(answer, state) {
    const s = state as State;
    const h = meanHits(s, Z95);
    const a = Math.round(Number(answer));
    const truthText = `${ofCount(h, COUNT)} w tym losowaniu; metoda: ok. ${pct1(COVERAGE_Z[N_MEAN])}`;
    const facts = `Przy ${sesjach(N_MEAN)} przedział z ${f2(Z95)} obejmuje prawdę średnio w ok. ${pct1(COVERAGE_Z[N_MEAN])} prób (symulacja ${fmtInt(SIM_N)} prób); w tym losowaniu ${fmtInt(h)} na ${fmtInt(COUNT)}.`;
    if (a >= 87 && a <= 94) return { truthText, verdict: 'trafione', comment: `Tak. ${facts}` };
    if (a >= LEVEL && a <= LEVEL + 2) return { truthText, verdict: 'daleko', comment: `${fmtInt(LEVEL)} to obietnica przepisu, ale ona zakłada znany błąd standardowy. Odchylenie z ${sesjiGen(N_MEAN)} samo się waha, a za krótkie przedziały chybiają częściej. ${facts}` };
    return { truthText, verdict: a >= 82 && a < 100 ? 'blisko' : 'daleko', comment: a === COUNT ? `Przedział nigdy nie łapie zawsze — nawet dobra metoda chybia w ok. ${fmtInt(COUNT - LEVEL)} próbach na ${fmtInt(COUNT)}. ${facts}` : `Przepis celuje w ${fmtInt(LEVEL)} na ${fmtInt(COUNT)}, a przy małej próbie trochę mniej. ${facts}` };
  },
  samples: { correct: EXP_Z, wrong: LEVEL },
};

const COV_W = Math.round(COV_WALD_STEP * COUNT);
const predictWald: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WALD,
  title: 'Ile przedziałów naiwnych obejmie prawdę',
  prompt: `Prawdziwy odsetek awarii to ${pc(100 * PROP.pTrue, 1)}. Losujemy ${fmtInt(COUNT)} prób po ${sesjiGen(PROP.n)} i w każdej liczymy przedział „odsetek ± ${f2(Z95)} × błąd standardowy odsetka” (wzór z lekcji 6.2).\n\n**Ile ${zZe(COUNT)} ${fmtInt(COUNT)} przedziałów obejmie prawdziwy odsetek?**`,
  input: { type: 'number', min: 0, max: COUNT, step: 1, format: (v) => przedzialy(v) },
  hints: [
    `Przy ${pc(100 * PROP.pTrue, 1)} i ${sesjach(PROP.n)} awarii jest średnio ${fmtInt(PROP.n * PROP.pTrue)}. Jak wygląda przedział, gdy w próbie wypadnie 0 albo 1 awaria?`,
    'Przy 0 awarii błąd standardowy liczony z wyniku to 0, a przy 1 awarii jest bardzo mały. Czy taki przedział sięga prawdziwego odsetka?',
    `Naiwny przedział obejmuje ${pc(100 * PROP.pTrue, 1)} tylko przy liczbie awarii od ${fmtInt(WALD_K_LO)} do ${fmtInt(WALD_K_HI)}. Szansa takiej liczby w rozkładzie dwumianowym to ok. ${pct1(COV_WALD_STEP)}, więc na ${fmtInt(COUNT)} prób trafi ok. ${fmtInt(COV_W)}.`,
  ],
  explanation: `Ok. ${fmtInt(COV_W)} na ${fmtInt(COUNT)}: dokładne pokrycie tej metody przy ${pc(100 * PROP.pTrue, 1)} i ${sesjach(PROP.n)} to ${pct1(COV_WALD_STEP)}.`,
  reveal(answer, state) {
    const s = state as State;
    const h = waldHits(s);
    const a = Math.round(Number(answer));
    const truthText = `${ofCount(h, COUNT)} w tym losowaniu; dokładnie: ${pct1(COV_WALD_STEP)}`;
    const facts = `Dokładne pokrycie (suma dwumianowa, bez losowania): ${pct1(COV_WALD_STEP)}; w tym losowaniu ${fmtInt(h)} na ${fmtInt(COUNT)}.`;
    if (a >= 74 && a <= 86) return { truthText, verdict: 'trafione', comment: `Tak. ${facts}` };
    if (a >= 90) return { truthText, verdict: 'daleko', comment: `${fmtInt(LEVEL)} to obietnica metody tylko wtedy, gdy rozkład liczby awarii jest dzwonem. Przy średnio ${fmtInt(PROP.n * PROP.pTrue)} awariach jest krzywy, a przy 0 albo 1 awarii przedział nie sięga prawdy. ${facts}` };
    return { truthText, verdict: a >= 68 ? 'blisko' : 'daleko', comment: `Przedział chybia głównie przy bardzo małej liczbie awarii — to ok. ${pct1(1 - COV_WALD_STEP)} prób, a nie połowa. ${facts}` };
  },
  samples: { correct: COV_W, wrong: LEVEL },
};

// ───────────────────────────── kroki ─────────────────────────────

const H = (h: number): string => `${fmtInt(h)} na ${fmtInt(COUNT)}`;
const kList = (from: number, to: number): string => fmtList(Array.from({ length: to - from + 1 }, (_, i) => fmtInt(from + i)));

const steps: Array<Step<State>> = [
  {
    id: 'przepis',
    title: 'Jeden przepis',
    what: `Tabela zbiera cztery liczby z raportu. Do każdej chcemy przedział ${lvl(LEVEL)}. Przepis z lekcji 6.5: przedział = oszacowanie ± mnożnik × [[błąd standardowy]], z mnożnikiem ${f2(Z95)}.\n\nPrzepis ma dwa ciche założenia. Pierwsze: wyniki z wielu prób układają się w dzwon (lekcja 6.3). Drugie: błąd standardowy znamy dokładnie, a nie tylko szacujemy z tej samej próby.`,
    why: 'W każdym z czterech przypadków sprawdzimy, które założenie pęka i czym je zastąpić. Zaczynamy od średniej z małej próby.',
    formulas: (s) => estimateFormulas(s),
    apply: (s) => ({ ...s, phase: 'przepis' }),
  },
  {
    id: 'srednia',
    title: `Średnia z ${sesjiGen(N_MEAN)}`,
    predict: predictMean,
    what: (s) => {
      const iv = firstIv(s, Z95);
      const h = meanHits(s, Z95);
      return `Pierwszy dzień: ${sesji(N_MEAN)}, średnia ${ms(iv.est)}, odchylenie w próbie ${ms(iv.s)}. Błąd standardowy jak w lekcji 6.2: ${f2(iv.s)} / ${rootText(iv.root)} = ${ms(iv.se, 3)}. Połowa szerokości: ${f2(Z95)} × ${f3(iv.se)} = ${ms(iv.half)}, więc przedział ${range(f2(iv.lo), f2(iv.hi), 'ms')}.\n\nTen sam przepis powtarzamy dla ${fmtInt(COUNT)} prób po ${sesjiGen(N_MEAN)} (szary stos). Prawdę ${obejmuje(h)} ${ofCount(h, COUNT)} przedziałów.`;
    },
    why: (s) => {
      const h = meanHits(s, Z95);
      const sp = sdSplit(s);
      const split =
        sp.misses === 0 || sp.misses === COUNT
          ? ''
          : sp.miss < sp.hit
            ? ` W tym losowaniu próby chybione miały średnio odchylenie ${ms(sp.miss)}, a trafione ${ms(sp.hit)}.`
            : ` W tym losowaniu chybione próby nie miały mniejszego odchylenia (${ms(sp.miss)} wobec ${ms(sp.hit)}) — tu zawiodły głównie średnie dalekie od prawdy; w wielu losowaniach przeważa jednak za małe odchylenie.`;
      return `Przepis obiecuje ${fmtInt(LEVEL)} na ${fmtInt(COUNT)}. Przy ${sesjach(N_MEAN)} metoda z ${f2(Z95)} obejmuje prawdę średnio w ok. ${pct1(COVERAGE_Z[N_MEAN])} prób (symulacja ${fmtInt(SIM_N)} prób), w tym losowaniu ${H(h)}. Pęka drugie założenie: odchylenie z ${sesjiGen(N_MEAN)} samo się waha (lekcja 6.2, piąty krok), a gdy wyjdzie za małe, przedział jest za krótki.${split} Następny krok zmienia mnożnik.`;
    },
    formulas: (s) => [...meanFormulas(firstIv(s, Z95), 'mnożnik', true), hitFormula(meanHits(s, Z95), `z ${f2(Z95)}`)],
    apply: (s) => ({ ...s, phase: 'srednia' }),
    animate: { duration: 9, lead: `Liczymy przedział z ${f2(Z95)} dla kolejnych prób po ${sesjiGen(N_MEAN)}; każdy spada na stos.`, frame: stackFrame },
  },
  {
    id: 'mnoznik',
    title: 'Mnożnik z rozkładu t',
    what: (s) => {
      const iv = firstIv(s, T_MEAN);
      const ht = meanHits(s, T_MEAN);
      const hz = meanHits(s, Z95);
      return `Zamiast ${f2(Z95)} bierzemy mnożnik z rozkładu t (Student's t distribution, lekcja 3.16). To dzwon o grubszych ogonach — tym grubszych, im mniej danych. Który wariant wziąć, mówi liczba [[stopnie swobody|stopni swobody]] (degrees of freedom): liczebność − 1 = ${fmtInt(N_MEAN)} − 1 = ${fmtInt(N_MEAN - 1)}. Dla ${fmtInt(N_MEAN - 1)} stopni mnożnik wynosi ${f3(T_MEAN)}. Pierwsza próba: ${f3(T_MEAN)} × ${f3(iv.se)} = ${ms(iv.half)}, przedział ${range(f2(iv.lo), f2(iv.hi), 'ms')}.\n\nTe same ${fmtInt(COUNT)} prób z nowym mnożnikiem: pomarańczowe odcinki, pod nimi szare z ${f2(Z95)}. Prawdę ${obejmuje(ht)} ${ofCount(ht, COUNT)} przedziałów zamiast ${fmtInt(hz)}. Tabela u dołu: mnożnik t przy różnych liczebnościach.`;
    },
    why: (s) => {
      const ht = meanHits(s, T_MEAN);
      return `Mnożnik t to kara za to, że rozrzut szacujemy z tej samej małej próby. Z nim metoda obejmuje prawdę średnio w ok. ${pct1(COVERAGE_T[N_MEAN])} prób po ${sesjiGen(N_MEAN)} (symulacja), w tym losowaniu ${H(ht)}. Kara szybko maleje: przy ${sesjach(N_LARGE)} mnożnik to ${f3(tOf(LEVEL, N_LARGE - 1))}, a sam ${f2(Z95)} obejmuje prawdę już w ok. ${pct1(COVERAGE_Z[N_LARGE])} prób. Następny krok: odsetek, gdzie pęka pierwsze założenie.`;
    },
    formulas: (s) => [
      { result: term('stopnie swobody', N_MEAN - 1, fmtInt(N_MEAN - 1)), expr: [term('liczebność', N_MEAN, fmtInt(N_MEAN)), '−', term('jeden', 1, '1')] },
      ...meanFormulas(firstIv(s, T_MEAN), `mnożnik t (${fmtCount(N_MEAN - 1, 'stopień', 'stopnie', 'stopni')})`, false),
      hitFormula(meanHits(s, T_MEAN), 'z mnożnikiem t'),
    ],
    apply: (s) => ({ ...s, phase: 'mnoznik' }),
  },
  {
    id: 'naiwny',
    title: 'Odsetek: przepis naiwny',
    predict: predictWald,
    what: (s) => {
      const h = waldHits(s);
      return `Odsetek sesji z awarią: ${fmtInt(PROP.k)} / ${fmtInt(PROP.n)} = ${pc(W.est)}. Błąd standardowy odsetka z lekcji 6.2 liczymy z samego wyniku: 100 × pierwiastek z (${P_TXT} × ${Q_TXT} / ${fmtInt(PROP.n)}), czyli ${fmtFixed(W.sePp, 4)} punktu procentowego. Połowa szerokości: ${f2(Z95)} × ${fmtFixed(W.sePp, 4)} = ${f2(W.half)} punktu procentowego, przedział ${range(f2(W.lo), f2(W.hi), '%')}.\n\nTo [[przedział naiwny]] (Wald interval). Dolna granica wychodzi poniżej zera, a przy 0 awarii błąd standardowy to 0 i przedział ma zerową szerokość (od 0 do 0%). Szary stos: ${fmtInt(COUNT)} prób po ${sesjiGen(PROP.n)} przy prawdziwym odsetku ${pc(100 * PROP.pTrue, 1)}. Prawdę ${obejmuje(h)} ${ofCount(h, COUNT)} przedziałów.`;
    },
    why: `Pokrycie da się tu policzyć bez losowania. Naiwny przedział obejmuje ${pc(100 * PROP.pTrue, 1)} tylko wtedy, gdy awarii jest od ${fmtInt(WALD_K_LO)} do ${fmtInt(WALD_K_HI)}: przy ${kList(0, WALD_K_LO - 1)} kończy się poniżej prawdy, przy ${fmtInt(WALD_K_HI + 1)} i więcej zaczyna się powyżej. Szansa takiej liczby awarii to [[pokrycie]] metody: ${pct1(COV_WALD_STEP)}, a nie ${lvl(LEVEL)}. Pęka pierwsze założenie: przy rzadkich zdarzeniach rozkład liczby awarii jest krzywy (lekcja 6.3, szósty krok), a błąd standardowy liczony z wyniku jest zawodny — przy 1 awarii wychodzi za mały. Następny krok liczy błąd standardowy inaczej.`,
    formulas: (s) => [...waldFormulas(), hitFormula(waldHits(s), 'przedziału naiwnego')],
    apply: (s) => ({ ...s, phase: 'naiwny' }),
    animate: { duration: 9, lead: `Losujemy próby po ${sesjiGen(PROP.n)} i dla każdej liczymy odsetek ± ${f2(Z95)} × błąd standardowy; każdy przedział spada na stos.`, frame: stackFrame },
  },
  {
    id: 'wilson',
    title: 'Odsetek: Wilson',
    what: `Zamiast budować przedział wokół ${pc(W.est)}, pytamy: dla jakich prawdziwych odsetków ${awarii(PROP.k)} na ${fmtInt(PROP.n)} nie byłyby zaskakujące? Błąd standardowy liczymy wtedy przy kandydacie, a nie przy wyniku. Rachunek prowadzi do wzoru ze stałymi wziętymi z mnożnika: ${f2(Z95)} × ${f2(Z95)} = ${f2(WI.b)}, połowa tego to ${f2(WI.a)}, ćwiartka ${f2(WI.c)}.\n\nŚrodek: ${fmtInt(PROP.k)} + ${f2(WI.a)} = ${f2(PROP.k + WI.a)} i ${fmtInt(PROP.n)} + ${f2(WI.b)} = ${f2(PROP.n + WI.b)}, więc ${f2(PROP.k + WI.a)} / ${f2(PROP.n + WI.b)} = ${f3(WI.center)}%. Połowa szerokości: ${f2(Z95)} / ${f2(PROP.n + WI.b)} = ${fmtFixed(WI.factor, 6)}; ${fmtInt(PROP.k)} × ${fmtInt(PROP.n - PROP.k)} / ${fmtInt(PROP.n)} = ${f3(WI.inner)}; ${f3(WI.inner)} + ${f2(WI.c)} = ${f3(WI.sum)}; pierwiastek z ${f3(WI.sum)} to ${fmtFixed(WI.root, 4)}; 100 × ${fmtFixed(WI.factor, 6)} × ${fmtFixed(WI.root, 4)} = ${f3(WI.half)} punktu procentowego. Przedział: ${f3(WI.center)} − ${f3(WI.half)} = ${f3(WI.lo)}% do ${f3(WI.center)} + ${f3(WI.half)} = ${f3(WI.hi)}%, w zaokrągleniu ${range(f2(WI.lo), f2(WI.hi), '%')}. To [[przedział Wilsona]] (Wilson score interval).`,
    why: `Pokrycie przy prawdziwym ${pc(100 * PROP.pTrue, 1)} i ${sesjach(PROP.n)}: ${pct1(COV_WILSON_STEP)} (naiwny: ${pct1(COV_WALD_STEP)}). Przedział Wilsona nigdy nie wychodzi poza 0–100%, a przy rzadkich zdarzeniach obejmuje prawdę dużo częściej niż naiwny, choć też nie zawsze dokładnie w ${lvl(LEVEL)} prób. Jest przesunięty w górę względem ${pc(W.est)}: przy ${fmtCountCase(PROP.k, 'awarii', 'awariach')} „trochę więcej” jest bardziej możliwe niż „trochę mniej”, bo poniżej zera zejść się nie da. Następny krok: różnica dwóch buildów.`,
    formulas: () => wilsonFormulas(),
    apply: (s) => ({ ...s, phase: 'wilson' }),
  },
  {
    id: 'roznica',
    title: 'Różnica dwóch buildów',
    what: `Stary build: ${ms(DIFF.oldMean, 1)}, nowy: ${ms(DIFF.newMean, 1)}, po ${sesjiGen(DIFF.n)}, odchylenie ${ms(DIFF.sd, 1)} w obu. Różnica: ${f2(DIFF.oldMean)} − ${f2(DIFF.newMean)} = ${ms(D.est)}. Błąd standardowy jednej średniej: ${f2(DIFF.sd)} / ${rootText(D.root)} = ${ms(D.se1)}.\n\n[[błąd standardowy różnicy|Błąd standardowy różnicy]] (standard error of the difference): ${f2(D.se1)} × ${f2(D.se1)} + ${f2(D.se2)} × ${f2(D.se2)} = ${f3(D.se1 * D.se1 + D.se2 * D.se2)}, a pierwiastek z tego to ${ms(D.sed)}. [[wariancja sumy|Wariancje]] niezależnych grup dodają się także przy odejmowaniu (lekcja 2.10). Mnożnik t przy ${fmtInt(DIFF.n)} + ${fmtInt(DIFF.n)} − 2 = ${fmtInt(DIFF_DF)} stopniach swobody: ${f3(T_DIFF)}. Połowa: ${f3(T_DIFF)} × ${f2(D.sed)} = ${ms(D.half)}; przedział różnicy ${range(f2(D.lo), f2(D.hi), 'ms')} — nie obejmuje zera.\n\nOsobne przedziały buildów (mnożnik ${f3(T_ONE)} przy ${fmtInt(DIFF.n - 1)} stopniach, błąd ${f2(DIFF.sd)} / ${rootText(OLD_IV.root)} = ${ms(OLD_IV.se)}, połowa ${f3(T_ONE)} × ${f2(OLD_IV.se)} = ${ms(OLD_IV.half)}): stary ${range(f2(OLD_IV.lo), f2(OLD_IV.hi), 'ms')}, nowy ${range(f2(NEW_IV.lo), f2(NEW_IV.hi), 'ms')}. Nakładają się na odcinku ${range(f2(OLD_IV.lo), f2(NEW_IV.hi), 'ms')}.`,
    why: `O różnicy mówi przedział różnicy, a nie to, czy wąsy dwóch przedziałów zachodzą na siebie. Błędy składają się jak boki trójkąta prostokątnego: ${f2(D.sed)} to mniej niż ${f2(D.se1)} + ${f2(D.se2)}, więc różnica jest pewniejsza, niż sugeruje rysunek. Przedział ${range(f2(D.lo), f2(D.hi), 'ms')} nie obejmuje zera: tak duża różnica jest mało zgodna z brakiem różnicy. Czy to build ją spowodował — o tym część 11. Następny krok: tempo błędów.`,
    formulas: () => diffFormulas(),
    apply: (s) => ({ ...s, phase: 'roznica' }),
  },
  {
    id: 'tempo',
    title: 'Tempo błędów',
    what: `${bledow(RATE.k)} w ${godzinach(RATE.hours)} gry: [[tempo]] = ${fmtInt(RATE.k)} / ${fmtInt(RATE.hours)} = ${nazGodz(RN.est)}. Naiwnie: liczba zdarzeń z rozkładu Poissona waha się o pierwiastek z samej siebie (lekcja 3.5); pierwiastek z ${fmtInt(RATE.k)} to ${f2(RN.rootK)}, więc połowa szerokości: ${f2(Z95)} × ${f2(RN.rootK)} / ${fmtInt(RATE.hours)} = ${f3(RN.half)}, przedział ${rateRange(RN.lo, RN.hi)}.\n\nDokładnie: szukamy najmniejszej i największej średniej liczby błędów w ${godzinach(RATE.hours)}, przy której wynik ${fmtInt(RATE.k)} nie leży w skrajnych ${fmtNum((100 - LEVEL) / 2, 1)}% rozkładu Poissona. Wychodzi ${range(f2(RE.kLo), f2(RE.kHi), 'błędów')}. Tempo = liczba / [[czas obserwacji]] (exposure): ${f2(RE.kLo)} / ${fmtInt(RATE.hours)} = ${f3(RE.lo)} i ${f2(RE.kHi)} / ${fmtInt(RATE.hours)} = ${f3(RE.hi)} na godzinę. To [[przedział dokładny dla tempa]] (exact Poisson interval).`,
    why: `Przy małej liczbie zdarzeń przedział dokładny jest niesymetryczny: w dół sięga o ${f3(RN.est)} − ${f3(RE.lo)} = ${f3(RN.est - RE.lo)}, w górę o ${f3(RE.hi)} − ${f3(RN.est)} = ${f3(RE.hi - RN.est)}. Liczba zdarzeń nie zejdzie poniżej zera, a w górę może uciec daleko. Naiwny jest symetryczny i z góry za krótki. Założenie: błędy pojawiają się niezależnie; gdy jeden gracz generuje ich serie, oba przedziały są za wąskie (lekcja 6.13). Zostaje zebrać cztery przedziały w raport.`,
    formulas: () => rateFormulas(),
    apply: (s) => ({ ...s, phase: 'tempo' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const t = firstIv(s, T_MEAN);
      return `Cztery przedziały ${lvl(LEVEL)} do raportu: średnia z mnożnikiem t ${range(f2(t.lo), f2(t.hi), 'ms')}; odsetek awarii (Wilson) ${range(f2(WI.lo), f2(WI.hi), '%')}; różnica stary − nowy ${range(f2(D.lo), f2(D.hi), 'ms')}; tempo błędów (dokładny) ${rateRange(RE.lo, RE.hi)}.\n\nReguła: „± ${f2(Z95)} × błąd standardowy” — tylko dla dużych prób i odsetków daleko od 0 i 100%. Mała próba: mnożnik t. Rzadkie zdarzenia: Wilson. Dwie grupy: przedział różnicy. Zliczenia w czasie: przedział dokładny.`;
    },
    why: `Odpowiedź na pytanie lekcji: przepis z lekcji 6.5 wystarcza tylko wtedy, gdy trzymają oba ciche założenia — dzwon i znany błąd standardowy. Przy różnicy z dwóch prób po ${sesjiGen(DIFF.n)} prawie trzyma (mnożnik ${f3(T_DIFF)} zamiast ${f2(Z95)}); przy ${sesjach(N_MEAN)}, ${fmtInt(PROP.k)} awariach i ${fmtInt(RATE.k)} błędach trzeba innej metody. Pułapki pokazują trzy najczęstsze skróty myślowe.`,
    formulas: (s) => meanFormulas(firstIv(s, T_MEAN), `mnożnik t (${fmtCount(N_MEAN - 1, 'stopień', 'stopnie', 'stopni')})`, false).slice(1),
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.6: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '6.6',
  title: 'Jeden przepis, cztery liczby — gdzie się psuje?',
  part: 6,
  level: 'rdzeń',
  requires: ['6.5'],
  defaultSeed: DEFAULT_SEED_6_6,
  question: `Nowy build Areny, pierwszy tydzień. W raporcie mają stanąć cztery przedziały ${lvl(LEVEL)}: (1) średni czas klatki z ${sesjiGen(N_MEAN)} pierwszego dnia; (2) odsetek sesji z awarią — ${awarii(PROP.k)} na ${fmtInt(PROP.n)}; (3) różnica średniego czasu klatki stary − nowy build: ${f1(DIFF.oldMean)} − ${f1(DIFF.newMean)} = ${f1(DIFF.oldMean - DIFF.newMean)} ms (po ${sesjiGen(DIFF.n)}); (4) tempo błędów klienta: ${bledow(RATE.k)} w ${godzinach(RATE.hours)} gry. Czy przepis z lekcji 6.5 „oszacowanie ± ${f2(Z95)} × błąd standardowy” wystarczy do wszystkich czterech?`,
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
