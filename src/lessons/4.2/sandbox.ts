/**
 * Lekcja 4.2 — piaskownica: ziarno z suwaków po dwie cyfry, liczba cyfr 2 / 4 / 6, taśma ciągu albo graf (2 cyfry).
 */
import { fmtCountCase, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, LabelItem, Params, SceneSpec } from '../../engine/types';
import type { CycleInfo } from '../../stats/generators';
import { BIG, DIGIT_CHOICES, DIGITS, SEED0, SMALL, digitStats, graphLayout, meanPlaces, orbit, pad, stateCount, trace } from './model';
import { CALC_FULL, CAM_STEPS, GRAPH_STEPS, calcActors, graphActors, stanow, tapeActors, tapeCells, yesNo } from './scene';

export interface SandboxState {
  digits: number;
  seed: number;
  orbit: CycleInfo;
  graph: boolean;
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Ziarno z suwaków: 2 cyfry — ostatnie dwie; 4 — pierwsze i ostatnie; 6 — pierwsze, środkowe i ostatnie. */
export function seedFrom(p: Params, digits: number): number {
  const hi = Math.round(num(p.gora, Math.floor(SEED0 / 100)));
  const mid = Math.round(num(p.srodek, 0));
  const lo = Math.round(num(p.dol, SEED0 % 100));
  if (digits === SMALL) return lo;
  if (digits === DIGITS) return hi * 100 + lo;
  return hi * 10_000 + mid * 100 + lo;
}

export const digitsFrom = (p: Params): number => {
  const d = Number(p.cyfry);
  return (DIGIT_CHOICES as readonly number[]).includes(d) ? d : DIGITS;
};

const TOP = 3.0;
const atDigits = (d: number): string => fmtCountCase(d, 'cyfrze', 'cyfrach');

function view(s: SandboxState): SceneSpec {
  if (s.digits === SMALL && s.graph) {
    const st = digitStats(SMALL);
    return {
      camera: CAM_STEPS,
      actors: [
        ...graphActors(graphLayout(SMALL), st.graph.next, st.zero, GRAPH_STEPS, new Set(s.orbit.sequence)),
        { kind: 'labels', id: 'podpisy', items: [{ key: 'tytul', pos: [0, 10, 0.3], text: `graf przejść; ziarno ${pad(s.seed, s.digits)} i jego droga wyróżnione`, style: 'title', keepLit: true }] },
      ],
      emphasize: ['moje'],
      caption: 'Klocki w kolorze wyróżnienia: droga Twojego ziarna aż do pętli.',
    };
  }
  const { cells, skipped } = tapeCells(s.orbit);
  const items: LabelItem[] = [{ key: 'tytul', pos: [0, 10, 0.3], text: `ziarno ${pad(s.seed, s.digits)}: pierwszy krok i cały ciąg`, style: 'title', keepLit: true }];
  return {
    camera: CAM_STEPS,
    actors: [...calcActors(trace(s.seed, s.digits), s.digits, CALC_FULL), ...tapeActors(cells, skipped, { digits: s.digits, top: TOP }), { kind: 'labels', id: 'podpisy', items }],
    caption: 'Niebieskie klocki: dobieg. Pomarańczowe: pętla i powtórka, od której ciąg się kręci.',
  };
}

export const sandbox: Demo<SandboxState> = {
  intro: `Ustaw ziarno suwakami po dwie cyfry i porównaj dobieg i pętlę. Przy ${atDigits(SMALL)} włącz graf: zobaczysz, którędy Twoje ziarno spływa do pętli. Przy ${atDigits(BIG)} ciąg bywa długi — taśma pokazuje wtedy początek i koniec.`,
  params: [
    { id: 'cyfry', label: 'Liczba cyfr stanu', kind: 'choice', default: String(DIGITS), options: DIGIT_CHOICES.map((d) => ({ value: String(d), label: `${fmtInt(d)} (${fmtInt(stateCount(d))} stanów)` })) },
    { id: 'gora', label: 'Pierwsze dwie cyfry', help: `Przy ${atDigits(SMALL)} nieużywane.`, kind: 'slider', default: Math.floor(SEED0 / 100), min: 0, max: 99, step: 1, format: (v) => pad(v, 2) },
    { id: 'srodek', label: 'Środkowe dwie cyfry', help: `Tylko przy ${atDigits(BIG)}.`, kind: 'slider', default: 0, min: 0, max: 99, step: 1, format: (v) => pad(v, 2) },
    { id: 'dol', label: 'Ostatnie dwie cyfry', kind: 'slider', default: SEED0 % 100, min: 0, max: 99, step: 1, format: (v) => pad(v, 2) },
    { id: 'graf', label: 'Podświetl w grafie moje ziarno', help: `Tylko przy ${atDigits(SMALL)}.`, kind: 'toggle', default: false },
  ],
  init(env: Env): SandboxState {
    const digits = digitsFrom(env.params);
    const seed = seedFrom(env.params, digits);
    return { digits, seed, orbit: orbit(seed, digits), graph: env.params.graf === true };
  },
  view: (s) => view(s),
  formulas(s) {
    const n = s.orbit.sequence.length;
    const c = s.orbit.cycleLength ?? 0;
    return [
      {
        result: { label: 'liczba różnych stanów', value: n, text: fmtInt(n), tag: 'tasma' },
        expr: [{ label: 'dobieg', value: s.orbit.tailLength, text: fmtInt(s.orbit.tailLength), tag: 'dobieg' }, '+', { label: 'długość pętli', value: c, text: fmtInt(c), tag: 'petla' }],
      },
    ];
  },
  readouts(s) {
    const st = digitStats(s.digits);
    const zero = st.zero[s.seed] === 1;
    return [
      { label: 'ziarno', text: pad(s.seed, s.digits) },
      { label: 'dobieg', text: stanow(s.orbit.tailLength), tag: 'dobieg' },
      { label: 'długość pętli', text: fmtInt(s.orbit.cycleLength ?? 0), value: s.orbit.cycleLength ?? 0, tag: 'petla' },
      { label: 'kończy w zerze', text: yesNo(zero), strong: zero },
      { label: `średnio przy ${fmtCountCase(s.digits, 'cyfrze', 'cyfrach')} (wszystkie ziarna)`, text: `${fmtNum(st.mean, meanPlaces(s.digits))} z ${fmtInt(st.count)}`, tag: 'srednia' },
    ];
  },
};
