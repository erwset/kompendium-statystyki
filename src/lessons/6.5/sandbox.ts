/**
 * Lekcja 6.5 — piaskownica: poziom ufności, liczebność (10–400, skala log), liczba przedziałów (20 / 100 / 1 000),
 * populacja (czas klatki w Arenie / długość sesji z długim ogonem). Akcja „Nowe tygodnie” losuje nową paczkę.
 * Odczyty: trafienia, pokrycie, średnia połowa szerokości, mnożnik; wzór przedziału dla najnowszego tygodnia
 * (każdy odcinek ma swój rachunek w podpowiedzi po najechaniu).
 */
import { fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import { AXIS_DUR, AXIS_NARROW, COUNT, COVERAGE_DUR_30, DUR_N, LEVEL, LEVELS, N_REPORT, SB_COUNTS, SB_N_VALUES, drawWeeks, intervalOf, population, summarize, zOf, type PopKind, type Population, type Weeks } from './model';
import { L_STEPS, avgHalfFormula, f2, f3, hitFormula, ivFormulas, lvl, ofCount, przedzialy, scene, sesjach, sesji, sesjiGen, stackRows, type Layout } from './scene';

export interface SbState {
  kind: PopKind;
  n: number;
  level: number;
  count: number;
  /** Numer paczki tygodni (akcja „Nowe tygodnie”). */
  batch: number;
  pop: Population;
  weeks: Weeks;
}

export const POP_TEXT: Record<PopKind, string> = { arena: 'czas klatki w Arenie', dlugosc: 'długość sesji (długi ogon)' };
export const unitOf = (k: PopKind): string => (k === 'arena' ? 'ms' : 'min');

export function sbState(env: Env, kind: PopKind, n: number, level: number, count: number, batch = 0): SbState {
  return { kind, n, level, count, batch, pop: population(env, kind), weeks: drawWeeks(env, kind, n, count, batch) };
}

export function sbSummary(s: SbState) {
  return summarize(s.weeks, s.count, zOf(s.level), s.pop.truth);
}

export function sbScene(s: SbState, L: Layout = L_STEPS): SceneSpec {
  const z = zOf(s.level);
  const sum = sbSummary(s);
  const u = unitOf(s.kind);
  return scene(L, {
    domain: s.kind === 'arena' ? AXIS_NARROW : AXIS_DUR,
    axisTitle: s.kind === 'arena' ? 'średni czas klatki (ms)' : 'średnia długość sesji (min)',
    truth: { value: s.pop.truth, text: `prawda: ${f2(s.pop.truth)} ${u}` },
    rows: stackRows(s.weeks, s.count, z, s.pop.truth, u),
    total: s.count,
    counter: `łapie: ${ofCount(sum.hits, s.count)}`,
    caption: `${POP_TEXT[s.kind]}: ${przedzialy(s.count)} ${lvl(s.level)} z tygodni po ${sesjiGen(s.n)}. Najedź na odcinek, żeby zobaczyć jego rachunek.`,
  });
}

const num = (v: unknown, allowed: readonly number[], d: number): number => (allowed.includes(Number(v)) ? Number(v) : d);

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'poziom', label: 'Poziom ufności', kind: 'slider', default: LEVEL, values: [...LEVELS], format: (v) => lvl(v) },
    { id: 'n', label: 'Liczba sesji w tygodniu', kind: 'slider', default: N_REPORT, values: [...SB_N_VALUES], scale: 'log', format: (v) => sesji(v) },
    { id: 'ile', label: 'Liczba przedziałów', kind: 'choice', default: String(COUNT), options: SB_COUNTS.map((c) => ({ value: String(c), label: przedzialy(c) })) },
    {
      id: 'populacja',
      label: 'Populacja',
      kind: 'choice',
      default: 'arena',
      options: [
        { value: 'arena', label: POP_TEXT.arena },
        { value: 'dlugosc', label: POP_TEXT.dlugosc },
      ],
    },
  ],
  intro: `Każdy odcinek to przedział z jednego tygodnia. Zmień poziom ufności i patrz na licznik trafień, potem liczbę sesji i patrz na długość odcinków. Przełącz populację na długość sesji: przy ${sesjach(DUR_N)} z długim ogonem pokrycie spada do ok. ${fmtPct(COVERAGE_DUR_30)} (lekcja 6.3). „Nowe tygodnie” losuje następną paczkę.`,
  init(env) {
    const kind: PopKind = env.params.populacja === 'dlugosc' ? 'dlugosc' : 'arena';
    return sbState(env, kind, num(env.params.n, SB_N_VALUES, N_REPORT), num(env.params.poziom, LEVELS, LEVEL), num(env.params.ile, SB_COUNTS, COUNT));
  },
  view: (s) => sbScene(s),
  readouts(s): Readout[] {
    const sum = sbSummary(s);
    const z = zOf(s.level);
    return [
      { label: 'przedziały obejmujące prawdę', text: ofCount(sum.hits, s.count), tag: 'trafienia', strong: true },
      { label: 'pokrycie w tym losowaniu', text: fmtPct(sum.hits / s.count, 1), value: sum.hits / s.count, tag: 'trafienia' },
      { label: 'średnia połowa szerokości', text: `${f3(sum.avgHalf)} ${unitOf(s.kind)}`, value: sum.avgHalf, tag: 'przedzial', strong: true },
      { label: 'mnożnik przedziału', text: f2(z), value: z },
    ];
  },
  formulas(s) {
    const sum = sbSummary(s);
    const u = unitOf(s.kind);
    const last = intervalOf(s.weeks, s.count - 1, zOf(s.level));
    const f = ivFormulas(last, s.n, true, u);
    f[0] = { ...f[0], note: `Najnowszy tydzień (nr ${fmtInt(s.count)}, na górze); średnia z próby ${f2(last.m)} ${u}.` };
    return [...f.slice(0, 2), hitFormula(sum.hits, s.count), avgHalfFormula(sum.halfSum100, s.count, u)];
  },
  actions: [
    {
      id: 'nowe',
      label: 'Nowe tygodnie',
      *run(s, env) {
        return sbState(env, s.kind, s.n, s.level, s.count, s.batch + 1);
      },
    },
  ],
};
