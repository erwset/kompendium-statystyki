/**
 * Lekcja 6.7 — piaskownica: liczebność próby (20–2 000, skala log), percentyl (50…99,9), poziom ufności (90/95/99%),
 * populacja (czas klatki Areny / długość sesji z długim ogonem / zawieszenie klienta Pareto). Szereg jednej próby
 * z kreskami granic, pasek wartości, u dołu rozkład dwumianowy liczby pomiarów poniżej prawdy; akcja „100 prób”
 * zamienia go na stos stu przedziałów z licznikiem trafień (brak górnej granicy — półprosta do końca osi).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import { normalQuantile } from '../../stats/dist';
import { percentileSorted } from '../../stats/describe';
import { AXIS_MS, POP_KINDS, POP_N, P_MAIN, stepNo, STREAM_SB, approxRanks, binomRow, coversTruth, drawFrom, minN, minNRaw, ranksOf, roundTo, sbTruth, trialOf, valueAt, type PopKind, type Trial } from './model';
import { L_STEPS, f2, ms, sesjiGen, measureGen, measureName, ofCount, truthGen, scene, sesji, stripDomain, type HistLook, type Layout, type StripLook } from './scene';

export const SB_N_VALUES: readonly number[] = [20, 30, 50, 72, 100, 200, 368, 500, 1000, 2000];
export const SB_PCTS: readonly number[] = [50, 75, 90, 95, 99, 99.9];
export const SB_LEVELS: readonly number[] = [90, 95, 99];
export const SB_TRIALS = 100;

export const POP_TEXT: Record<PopKind, string> = { arena: 'czas klatki Areny', dlugosc: 'długość sesji (długi ogon)', pareto: 'zawieszenie klienta (Pareto)' };
export const UNIT: Record<PopKind, string> = { arena: 'ms', dlugosc: 'min', pareto: 's' };
const VALUE_TITLE: Record<PopKind, string> = { arena: 'czas klatki (ms)', dlugosc: 'długość (min)', pareto: 'zawieszenie (s)' };

export interface SbState {
  kind: PopKind;
  n: number;
  pct: number;
  level: number;
  sorted: Float64Array;
  /** Kolejność wyświetlania = posortowana; klucze klocków = numery w szeregu. */
  truth: number;
  trials: Trial[] | null;
}

/** Długość sesji (min) z jednym miejscem — tak jak dane; czas klatki i zawieszenie z dwoma. */
const valText = (kind: PopKind, v: number): string => (kind === 'dlugosc' ? fmtFixed(v, 1) : f2(v));

const zOf = (level: number): number => roundTo(normalQuantile(1 - (1 - level / 100) / 2), 2);
const tailOf = (level: number): number => (1 - level / 100) / 2;
const pick = (v: unknown, allowed: readonly number[], d: number): number => (allowed.includes(Number(v)) ? Number(v) : d);

export function sbInit(env: Env): SbState {
  const kind: PopKind = POP_KINDS.includes(env.params.populacja as PopKind) ? (env.params.populacja as PopKind) : 'arena';
  const n = pick(env.params.n, SB_N_VALUES, 200);
  const pct = pick(env.params.percentyl, SB_PCTS, 95);
  const level = pick(env.params.poziom, SB_LEVELS, 95);
  const sorted = drawFrom(kind, n, env.rng(STREAM_SB).fork()).sort();
  return { kind, n, pct, level, sorted, truth: sbTruth(kind, pct), trials: null };
}

/** Oś wartości szeregu: czas klatki 10–32 ms; długie ogony od 0 do ok. 1,3 × większy z (p99, prawda). */
function valueDomain(s: SbState): [number, number] {
  if (s.kind === 'arena') return AXIS_MS;
  const top = Math.max(sbTruth(s.kind, 99), s.truth) * 1.3;
  return [0, Math.ceil(top / 10) * 10];
}

/** Zakres osi histogramu: n × p ± 4,5 odchylenia, w granicach 0…n, co najmniej 12 liczb. */
function histDomainSb(n: number, pct: number): [number, number] {
  const p = pct / 100;
  const sd = Math.sqrt(n * p * (1 - p));
  let b = Math.min(n, Math.ceil(n * p + 4.5 * sd + 1));
  let a = Math.max(0, Math.floor(n * p - 4.5 * sd - 1));
  if (b - a < 12) {
    b = Math.min(n, a + 12);
    a = Math.max(0, b - 12);
  }
  return [a, b];
}

export function sbScene(s: SbState, L: Layout = L_STEPS): SceneSpec {
  const fx = (v: number): string => valText(s.kind, v);
  const r = ranksOf(s.n, s.pct, s.level / 100);
  const est = percentileSorted(s.sorted, s.pct);
  const lo = valueAt(s.sorted, r.lo);
  const hi = valueAt(s.sorted, r.hi);
  const u = UNIT[s.kind];
  const place = Math.min(s.n, Math.floor(1 + ((s.n - 1) * s.pct) / 100 + 1e-9));
  const marks: Array<{ rank: number; text: string; row: 0 | 1 | 2 }> = [{ rank: place, text: fmtInt(place), row: 1 }];
  if (!Number.isNaN(r.lo)) marks.push({ rank: r.lo, text: fmtInt(r.lo), row: 0 });
  if (!Number.isNaN(r.hi)) marks.push({ rank: r.hi, text: fmtInt(r.hi), row: 2 });
  const labels: StripLook['labels'] = [{ key: 'oszacowanie', value: est, text: `z próby ${fx(est)}` }, { key: 'prawda', value: s.truth, text: `prawda ${fx(s.truth)}`, color: 'ink' }];
  if (!Number.isNaN(lo)) labels.push({ key: 'dolna', value: lo, text: `dolna ${fx(lo)}` });
  if (!Number.isNaN(hi)) labels.push({ key: 'gorna', value: hi, text: `górna ${fx(hi)}` });
  const strip: StripLook = {
    domain: stripDomain([est, s.truth, lo, Number.isNaN(hi) ? s.sorted[s.n - 1] : hi], s.kind === 'arena' ? 0.5 : 1),
    title: `${measureName(s.pct)} (${u})`,
    est,
    lo: Number.isNaN(lo) ? null : lo,
    hi: Number.isNaN(hi) ? null : hi,
    truth: s.truth,
    labels,
  };
  const dom = histDomainSb(s.n, s.pct);
  const hist: HistLook = {
    domain: dom,
    title: `ile z ${fmtInt(s.n)} pomiarów leży poniżej ${truthGen(s.pct)}`,
    pmf: binomRow(s.n, s.pct, dom[0], dom[1]),
    middle: Number.isNaN(r.lo) ? null : [r.lo, Number.isNaN(r.hi) ? s.n : r.hi - 1],
    machine: null,
  };
  const hits = s.trials ? s.trials.filter((t) => coversTruth(t, s.truth)).length : 0;
  const tDom = s.trials ? stripDomain([s.truth, ...s.trials.flatMap((t) => [t.lo, t.hi])], s.kind === 'arena' ? 0.5 : 1) : null;
  return scene(L, {
    series: { values: s.sorted, keys: Int32Array.from(s.sorted, (_, i) => i), domain: valueDomain(s), axisTitle: 'numer pomiaru w szeregu (od najmniejszego)', marks, lamps: [r.lo, r.hi].filter((k) => !Number.isNaN(k)), truth: { value: s.truth, text: '' }, unit: u, valueTitle: VALUE_TITLE[s.kind] },
    strip,
    hist: s.trials ? null : hist,
    stack: s.trials && tDom ? { rows: s.trials, domain: tDom, truth: s.truth, truthText: `prawda ${fx(s.truth)} ${u}`, axisTitle: VALUE_TITLE[s.kind], counter: `obejmuje prawdę: ${ofCount(hits, s.trials.length)}` } : null,
    caption: s.trials
      ? `${POP_TEXT[s.kind]}: ${fmtCount(s.trials.length, 'przedział', 'przedziały', 'przedziałów')} ${fmtInt(s.level)}% dla ${measureGen(s.pct)} z prób po ${sesji(s.n)}. Grube z lampką chybiają.`
      : `${POP_TEXT[s.kind]}: jedna próba (${sesji(s.n)}). U dołu: rozkład liczby pomiarów poniżej prawdy, zacienione ogony.`,
  });
}

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: 200, values: [...SB_N_VALUES], scale: 'log', format: (v) => sesji(v) },
    { id: 'percentyl', label: 'Percentyl', kind: 'choice', default: '95', options: SB_PCTS.map((p) => ({ value: String(p), label: measureName(p) })) },
    { id: 'poziom', label: 'Poziom ufności', kind: 'slider', default: 95, values: [...SB_LEVELS], format: (v) => `${fmtInt(v)}%` },
    { id: 'populacja', label: 'Populacja', kind: 'choice', default: 'arena', options: POP_KINDS.map((k) => ({ value: k, label: POP_TEXT[k] })) },
  ],
  intro: `Zmień percentyl i patrz, kiedy znika górna granica (strzałka „?”). Przesuń liczebność i sprawdź progi z kroku ${fmtInt(stepNo('ile'))}. „${fmtInt(SB_TRIALS)} prób” pokazuje, jak często przedziały obejmują prawdę. Przełącz populację na zawieszenia Pareto: przedział mediany działa tak samo dobrze, bo metoda nie patrzy na kształt danych.\n\nPiaskownica losuje nowe próby z rozkładu Areny bez ograniczenia do jednego tygodnia: prawdziwe p95 to tu ${ms(sbTruth('arena', P_MAIN), 2)}. W krokach prawdę liczyliśmy z tygodnia ${sesjiGen(POP_N)}, więc wychodziła trochę inna, a próba w piaskownicy to nowe losowanie.`,
  init: sbInit,
  view: (s) => sbScene(s),
  readouts(s): Readout[] {
    const fx = (v: number): string => valText(s.kind, v);
    const r = ranksOf(s.n, s.pct, s.level / 100);
    const a = approxRanks(s.n, s.pct, zOf(s.level));
    const u = UNIT[s.kind];
    const lo = valueAt(s.sorted, r.lo);
    const hi = valueAt(s.sorted, r.hi);
    const tail = tailOf(s.level);
    const out: Readout[] = [
      { label: 'numery granic (dokładnie)', text: `${Number.isNaN(r.lo) ? 'brak' : fmtInt(r.lo)} i ${Number.isNaN(r.hi) ? 'brak' : fmtInt(r.hi)}`, tag: 'granice', strong: true },
      { label: 'numery z przybliżenia', text: `ok. ${fmtInt(a.lo)} i ${fmtInt(a.hi)}${a.hi > s.n ? ' (poza szeregiem)' : ''}` },
      { label: `granice (${u})`, text: Number.isNaN(lo) ? 'brak' : Number.isNaN(hi) ? `od ${fx(lo)} w górę` : `${fx(lo)}–${fx(hi)}`, tag: 'przedzial', strong: true },
      { label: `${measureName(s.pct)} z próby (${u})`, text: fx(percentileSorted(s.sorted, s.pct)), value: percentileSorted(s.sorted, s.pct) },
      { label: `prawda (${u})`, text: fx(s.truth), value: s.truth },
      Number.isNaN(r.coverage) ? { label: 'pokrycie metody', text: 'brak — przedział bez górnej granicy' } : { label: 'pokrycie metody (z rozkładu dwumianowego)', text: fmtPct(r.coverage, 1), value: r.coverage },
      { label: `najmniejsza liczebność z górną granicą = log(${fmtNum(tail, 3)}) / log(${fmtNum(s.pct / 100, 3)}) = ${fmtFixed(minNRaw(s.pct, tail), 1)} → w górę`, text: sesji(minN(s.pct, tail)), value: minN(s.pct, tail) },
    ];
    if (s.trials) {
      const hits = s.trials.filter((t) => coversTruth(t, s.truth)).length;
      out.push({ label: 'przedziały obejmujące prawdę', text: ofCount(hits, s.trials.length), tag: 'trafienia', strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'proby',
      label: `${fmtInt(SB_TRIALS)} prób`,
      *run(s, env) {
        const root = env.rng(STREAM_SB + 10);
        const trials: Trial[] = [];
        while (trials.length < SB_TRIALS) {
          trials.push(trialOf(drawFrom(s.kind, s.n, root.fork()).sort(), s.pct, s.level / 100));
          if (trials.length % 20 === 0 && trials.length < SB_TRIALS) yield { ...s, trials: trials.slice() };
        }
        return { ...s, trials };
      },
      progress: (s) => (s.trials ? s.trials.length / SB_TRIALS : 0),
    },
  ],
};
