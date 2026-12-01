/**
 * Lekcja 6.2 — piaskownica: liczebność próby, miara (średni czas klatki / odsetek przycięć), populacja
 * (cała Arena / tylko mocny sprzęt). Akcje: „nowa próba” (następna próba i jej szacunek błędu) i
 * „1 000 prób” (histogram wyników narasta porcjami). Odczyty: błąd ze wzoru, z symulacji i z jednej próby.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Color, Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { N_BASE, N_VALUES, TRIALS, drawTrials, population, roundTo, seFormula, seProp, shownSd, spreadOf, trialIdx, type PopKind, type Population, type Trials } from './model';
import { L_STEPS, PROP_TOP_TITLE, f2, f3, maxBin, ms, pct, scene, sesji, type Layout, type Look, type Mode } from './scene';

export interface SbState {
  n: number;
  mode: Mode;
  kind: PopKind;
  pop: Population;
  trials: Trials;
  /** Numer pokazanej próby (od 0). */
  k: number;
  /** Ile wyników z prób jest już na histogramie (0 … TRIALS). */
  shown: number;
}

export const POP_TEXT: Record<PopKind, string> = { arena: 'cała Arena (trzy klasy sprzętu)', mocny: 'tylko mocny sprzęt' };

export function sbState(env: Env, n: number, mode: Mode, kind: PopKind, shown = 0, k = 0): SbState {
  return { n, mode, kind, pop: population(env, kind), trials: drawTrials(env, kind, n), k, shown };
}

const results = (s: SbState): Float64Array => (s.mode === 'mean' ? s.trials.means : s.trials.props);

/** Błąd z jednej próby (na pokazanych liczbach). */
export function oneSample(s: SbState): { center: number; sd: number; se: number } {
  if (s.mode === 'mean') {
    const sd = roundTo(s.trials.sds[s.k], 2);
    return { center: s.trials.means[s.k], sd, se: sd / Math.sqrt(s.n) };
  }
  const p = s.trials.props[s.k];
  return { center: p, sd: Math.sqrt(p * (1 - p)), se: seProp(p, s.n) };
}

/** Błąd ze wzoru (prawda o populacji). */
export function fromFormula(s: SbState): number {
  return s.mode === 'mean' ? seFormula(shownSd(s.pop).sd, s.n) : seProp(s.pop.p, s.n);
}

const fmtSe = (s: Pick<SbState, 'mode'>, x: number): string => (s.mode === 'mean' ? ms(x, 3) : f3(x));

/** Obraz piaskownicy (także dla pułapki 1 i zadań, w innym układzie). */
export function sbLook(s: SbState): Look {
  const idx = trialIdx(s.trials, s.k);
  const vals = results(s);
  const one = oneSample(s);
  const mean = s.mode === 'mean';
  const xs = Array.from(idx, (i) => (mean ? s.pop.frame[i] : s.pop.clip[i]));
  const sim = s.shown >= TRIALS ? spreadOf(vals, mean ? 1 : 3) : null;
  const color = (i: number): Color => (mean ? 'blue' : xs[i] ? 'orange' : 'blue');
  return {
    mode: s.mode,
    dots: { xs, color, info: (i) => `sesja ${fmtInt(idx[i] + 1)}: ${mean ? ms(xs[i]) : xs[i] ? 'przycięcie' : 'gładko'}` },
    sample: mean
      ? { mean: one.center, meanText: `średnia z próby: ${ms(one.center)}`, sd: s.trials.sds[s.k], sdText: `rozrzut sesji: ± ${ms(s.trials.sds[s.k])}` }
      : { mean: one.center, meanText: `odsetek w próbie: ${pct(one.center)}`, sd: one.sd, sdText: `rozrzut tak/nie: ± ${f2(one.sd)}` },
    hist: s.shown > 0 ? { values: vals, count: s.shown, color: 'orange', scaleMax: maxBin(s.mode, vals), tag: 'wyniki' } : null,
    truth: mean ? { value: s.pop.mean, text: `prawdziwa średnia: ${ms(s.pop.mean)}` } : { value: s.pop.p, text: `prawdziwy odsetek: ${pct(s.pop.p)}` },
    sim: sim ? { center: sim.center, half: sim.sd, text: `z ${fmtInt(TRIALS)} prób: ± ${fmtSe(s, sim.sd)}` } : null,
    est: { center: one.center, half: one.se, text: `z jednej próby: ± ${fmtSe(s, one.se)}` },
    topTitle: mean ? 'średni czas klatki sesji (ms)' : PROP_TOP_TITLE,
    botTitle: mean ? 'średnia z próby (ms)' : 'odsetek przycięć w próbie',
    caption: `${POP_TEXT[s.kind]}, próba ${fmtInt(s.k + 1)} z ${fmtInt(TRIALS)}, ${sesji(s.n)} w próbie. ${s.shown > 0 ? `Na dole wyniki ${fmtInt(s.shown)} prób.` : `Kliknij „${fmtInt(TRIALS)} prób”, żeby zobaczyć histogram.`}`,
  };
}

export const sbScene = (s: SbState, L: Layout = L_STEPS): SceneSpec => scene(L, sbLook(s));

export function sbReadouts(s: SbState): Readout[] {
  const f = fromFormula(s);
  const one = oneSample(s);
  const out: Readout[] = [
    { label: 'błąd standardowy ze wzoru', text: fmtSe(s, f), value: f, tag: 'blad-wzor', strong: true },
    { label: `z jednej próby (próba ${fmtInt(s.k + 1)})`, text: fmtSe(s, one.se), value: one.se, tag: 'blad-proba', strong: true },
  ];
  if (s.shown >= TRIALS) {
    const sim = spreadOf(results(s), s.mode === 'mean' ? 1 : 3);
    out.push({ label: `z symulacji: odchylenie ${fmtInt(TRIALS)} wyników`, text: fmtSe(s, sim.sd), value: sim.sd, tag: 'blad-symulacja', strong: true });
  }
  return out;
}

export function sbFormulas(s: SbState): LiveFormula[] {
  const rootN = { label: 'pierwiastek z liczebności', value: Math.sqrt(s.n), text: fmtInt(Math.sqrt(s.n)), tag: 'proba' };
  const one = oneSample(s);
  if (s.mode === 'mean') {
    const sd = shownSd(s.pop).sd;
    return [
      { result: { label: 'ze wzoru (ms)', value: sd / Math.sqrt(s.n), text: f3(sd / Math.sqrt(s.n)), tag: 'blad-wzor' }, expr: [{ label: 'odchylenie populacji', value: sd, text: f2(sd), tag: 'rozrzut' }, '/', rootN] },
      { result: { label: 'z jednej próby (ms)', value: one.se, text: f3(one.se), tag: 'blad-proba' }, expr: [{ label: 'odchylenie w próbie', value: one.sd, text: f2(one.sd), tag: 'rozrzut' }, '/', rootN] },
    ];
  }
  const p = s.pop.p;
  const q = roundTo(1 - p, 2);
  const pq = s.trials.props[s.k];
  const qq = 1 - pq;
  const nTerm = { label: 'liczebność', value: s.n, text: fmtInt(s.n), tag: 'proba' };
  return [
    {
      result: { label: 'ze wzoru', value: seProp(p, s.n), text: f3(seProp(p, s.n)), tag: 'blad-wzor' },
      expr: ['pierwiastek z (', { label: 'prawdziwy odsetek', value: p, text: f2(p) }, '×', '(', { label: '1 − odsetek', value: q, text: f2(q) }, ')', '/', nTerm, ')'],
    },
    {
      result: { label: 'z jednej próby', value: Math.sqrt((roundTo(pq, 4) * roundTo(qq, 4)) / s.n), text: f3(Math.sqrt((roundTo(pq, 4) * roundTo(qq, 4)) / s.n)), tag: 'blad-proba' },
      expr: ['pierwiastek z (', { label: 'odsetek w próbie', value: roundTo(pq, 4), text: fmtFixed(pq, 4) }, '×', '(', { label: '1 − odsetek', value: roundTo(qq, 4), text: fmtFixed(qq, 4) }, ')', '/', nTerm, ')'],
    },
  ];
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'n', label: 'Liczebność próby', kind: 'slider', default: N_BASE, values: [...N_VALUES], scale: 'log', format: (v) => sesji(v) },
    {
      id: 'mode',
      label: 'Miara',
      kind: 'choice',
      default: 'mean',
      options: [
        { value: 'mean', label: 'średni czas klatki' },
        { value: 'prop', label: 'odsetek sesji z przycięciem' },
      ],
    },
    {
      id: 'kind',
      label: 'Populacja',
      kind: 'choice',
      default: 'arena',
      options: [
        { value: 'arena', label: POP_TEXT.arena },
        { value: 'mocny', label: `${POP_TEXT.mocny} (mniejszy rozrzut)` },
      ],
    },
  ],
  intro: `Pomarańczowy odcinek na dole to błąd standardowy policzony z samej próby z góry. Klikaj „nowa próba” i patrz, jak skacze. Potem „${fmtInt(TRIALS)} prób”: odcinek „z ${fmtInt(TRIALS)} prób” pokazuje prawdziwą szerokość histogramu. Zmień liczebność ${sesji(N_BASE)} → ${sesji(N_BASE * 4)} i sprawdź, ile razy kurczą się odcinki; przełącz populację na mocny sprzęt.`,
  init(env) {
    const v = num(env.params.n, N_BASE);
    const n = N_VALUES.includes(v) ? v : N_BASE;
    return sbState(env, n, env.params.mode === 'prop' ? 'prop' : 'mean', env.params.kind === 'mocny' ? 'mocny' : 'arena');
  },
  view: (s) => sbScene(s),
  readouts: sbReadouts,
  formulas: sbFormulas,
  actions: [
    {
      id: 'nowa',
      label: 'Nowa próba',
      *run(s) {
        return { ...s, k: (s.k + 1) % TRIALS };
      },
    },
    {
      id: 'tysiac',
      label: `${fmtInt(TRIALS)} prób`,
      *run(s) {
        let cur = { ...s, shown: 0 };
        while (cur.shown < TRIALS) {
          cur = { ...cur, shown: Math.min(TRIALS, cur.shown + 50) };
          if (cur.shown < TRIALS) yield cur;
        }
        return cur;
      },
      progress: (s) => s.shown / TRIALS,
    },
  ],
};
