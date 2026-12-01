import { fmtInt, fmtPct, NO_VALUE } from '../../engine/format';
import type { Color, Demo, Readout } from '../../engine/types';
import {
  HITS, HOL_HITS, HOL_SESSIONS, MACHINE_MAX_SESSIONS, SMOOTH, THRESHOLD, WORLDS,
  type Machine, barDensity, runMachine, summary,
} from './model';
import { F3, LAY_SAND, PCT1, chart, dataMark, meanMark, momentsFormulas, thrMark, yMaxFor } from './scene';

type Note = 'off' | 'on' | 'hol' | 'toomany';
export interface SbState {
  hits: number;
  smooth: number;
  thr: number;
  hol: boolean;
  machine: Machine | null;
  note: Note;
}

const HOL_A = 1 + HOL_HITS;
const HOL_B = 1 + HOL_SESSIONS - HOL_HITS;
const priorOf = (hol: boolean): { a: number; b: number } => (hol ? { a: HOL_A, b: HOL_B } : { a: 1, b: 1 });

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'przyciecia', label: 'Przycięcia', kind: 'slider', default: HITS, min: 0, max: 200, step: 1, format: fmtInt },
    { id: 'gladkie', label: 'Sesje gładkie', kind: 'slider', default: SMOOTH, min: 0, max: 800, step: 1, format: fmtInt },
    { id: 'prog', label: 'Próg', kind: 'slider', default: THRESHOLD, min: 0, max: 1, step: 0.01, format: (v) => fmtPct(v) },
    { id: 'hol', label: 'Start z Holu zamiast płaskiego', help: `Krzywa startuje tak, jakby w Holu było już ${fmtInt(HOL_HITS)} przycięć w ${fmtInt(HOL_SESSIONS)} sesjach (beta(${fmtInt(HOL_A)}, ${fmtInt(HOL_B)})). To tylko pokaz, że start ma znaczenie, gdy danych jest mało; więcej w lekcji 6.12.`, kind: 'toggle', default: false },
    { id: 'maszyna', label: 'Pokaż maszynę światów', help: `Histogram światów, w których było dokładnie tyle przycięć w tylu sesjach, ile ustawiono. Działa przy płaskim starcie i do ${fmtInt(MACHINE_MAX_SESSIONS)} sesji łącznie.`, kind: 'toggle', default: false },
    { id: 'swiaty', label: 'Liczba światów w maszynie', kind: 'slider', scale: 'log', default: WORLDS, values: [10_000, 20_000, 50_000, 100_000, 200_000], format: fmtInt },
  ],
  init: (env) => {
    const hits = Number(env.params.przyciecia), smooth = Number(env.params.gladkie);
    const hol = env.params.hol === true, on = env.params.maszyna === true;
    const note: Note = !on ? 'off' : hol ? 'hol' : hits + smooth > MACHINE_MAX_SESSIONS ? 'toomany' : 'on';
    return {
      hits, smooth, thr: Number(env.params.prog), hol, note,
      machine: note === 'on' ? runMachine(env, Number(env.params.swiaty), hits + smooth, hits) : null,
    };
  },
  view: (s) => {
    const p = priorOf(s.hol);
    const a = p.a + s.hits, b = p.b + s.smooth;
    const sm = summary(a, b, s.thr);
    const dens = s.machine ? barDensity(s.machine) : null;
    const marks = [meanMark(sm.mean), thrMark(s.thr)];
    if (s.hits + s.smooth > 0) marks.splice(1, 0, dataMark(s.hits / (s.hits + s.smooth), `dane: ${fmtPct(s.hits / (s.hits + s.smooth), 1)}`));
    return chart({
      lay: LAY_SAND, yMax: yMaxFor(Math.max(sm.peak, ...(dens ?? [0]))), yTitle: 'wysokość krzywej',
      bars: dens ? { heights: dens, colors: dens.map(() => 'blue' as Color) } : undefined,
      curve: { a, b }, fill: { a, b, thr: s.thr }, marks,
      caption: s.hol ? 'Krzywa ze startem z Holu: dane Tarasu dokładają się do wcześniejszej wiedzy.' : 'Krzywa beta z płaskim startem: a = 1 + przycięcia, b = 1 + sesje gładkie.',
    });
  },
  formulas: (s) => {
    const p = priorOf(s.hol);
    return momentsFormulas(p.a + s.hits, p.b + s.smooth, false);
  },
  readouts: (s) => {
    const p = priorOf(s.hol);
    const a = p.a + s.hits, b = p.b + s.smooth;
    const sm = summary(a, b, s.thr);
    const out: Readout[] = [
      { label: 'a', text: fmtInt(a), value: a },
      { label: 'b', text: fmtInt(b), value: b },
      { label: 'średnia', text: F3(sm.mean), value: sm.mean, tag: 'srednia' },
      sm.mode === null ? { label: 'szczyt', text: NO_VALUE } : { label: 'szczyt', text: F3(sm.mode), value: sm.mode },
      { label: 'odchylenie', text: F3(sm.sd), value: sm.sd },
      { label: `szansa poniżej progu ${fmtPct(s.thr)}`, text: F3(sm.below), value: sm.below, tag: 'pole', strong: true },
      { label: 'środkowe 90% pola', text: `${PCT1(sm.lo)} – ${PCT1(sm.hi)}` },
    ];
    if (s.machine) {
      out.push({ label: 'światy zachowane przez maszynę', text: `${fmtInt(s.machine.keptN)} z ${fmtInt(s.machine.worlds)}` });
      out.push({ label: 'średnia ich odsetków', text: s.machine.keptN > 0 ? F3(s.machine.keptMean) : NO_VALUE, ...(s.machine.keptN > 0 ? { value: s.machine.keptMean } : {}) });
    } else if (s.note === 'hol') out.push({ label: 'maszyna', text: 'działa tylko przy starcie płaskim' });
    else if (s.note === 'toomany') out.push({ label: 'maszyna', text: `działa do ${fmtInt(MACHINE_MAX_SESSIONS)} sesji łącznie` });
    return out;
  },
  intro: `Zmieniaj liczbę przycięć i sesji gładkich: im więcej sesji, tym węższa krzywa przy tym samym odsetku z danych. Przełącznik „Start z Holu” pokazuje, że start krzywej ma znaczenie, gdy danych jest mało. Maszyna światów rysuje histogram (słupki) pod krzywą; zmień ziarno (pole „Ziarno” pod sceną), żeby zobaczyć, jak losowo wypada.`,
};

