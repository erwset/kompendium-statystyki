/**
 * Lekcja 6.3 — piaskownica: populacja (sześć rodzajów danych), liczebność próby (dla klatek jednej sesji:
 * liczba klatek), liczba średnich (1 000 / 10 000). Odczyty: ogony obok 2,5%, odchylenie średnich obok wzoru
 * „odchylenie / pierwiastek z n”, przesunięcie mediany średnich względem prawdy.
 */
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout } from '../../engine/types';
import { BELL_TAIL, MEANS, MEANS_FEW, N_RULE, N_VALUES, POPS, meanStats, roundTo, simulate, tailsOf, truthOf, type PopId, type Sim } from './model';
import { L_STEPS, POP_NAME, UNIT, botTitle, p1, unitName, popMarks, scene, srednich, tailFormula, val } from './scene';

export interface SbState {
  sim: Sim;
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isFlag = (pop: PopId): boolean => pop === 'przyciecie' || pop === 'awaria';

/** Odchylenie populacji pokazane we wzorze: tak/nie — trzy miejsca, reszta — dwa. */
const sdDigits = (pop: PopId): number => (isFlag(pop) ? 3 : 2);

export function sbFormulas(s: SbState): LiveFormula[] {
  const { pop, n } = s.sim;
  const out: LiveFormula[] = [];
  const t = truthOf(pop, n);
  if (Number.isFinite(t.sd)) {
    const d = sdDigits(pop);
    const sd = roundTo(t.sd, d);
    const root = Number.isInteger(Math.sqrt(n)) ? Math.sqrt(n) : roundTo(Math.sqrt(n), 3);
    const rootText = Number.isInteger(Math.sqrt(n)) ? fmtInt(root) : fmtFixed(root, 3);
    out.push({
      result: { label: pop === 'jedna' ? 'szerokość dzwonu „ze wzoru”' : 'szerokość dzwonu (błąd standardowy)', value: sd / root, text: fmtFixed(sd / root, d + 1), tag: 'dzwon' },
      expr: [{ label: pop === 'jedna' ? 'odchylenie pojedynczej klatki' : 'odchylenie populacji', value: sd, text: fmtFixed(sd, d) }, '/', { label: 'pierwiastek z liczebności', value: root, text: rootText }],
    });
    out.push(tailFormula(s.sim, 'right'), tailFormula(s.sim, 'left'));
  }
  return out;
}

export function sbReadouts(s: SbState): Readout[] {
  const { pop, n } = s.sim;
  const t = truthOf(pop, n);
  const st = meanStats(s.sim);
  const d = isFlag(pop) ? 4 : 2;
  const fmt = (x: number): string => (isFlag(pop) ? fmtFixed(x, 4) : `${fmtFixed(x, 2)} ${UNIT[pop]}`);
  const out: Readout[] = [];
  if (Number.isFinite(t.se)) {
    const T = tailsOf(s.sim);
    out.push(
      { label: `prawy ogon (w dzwonie ${p1(BELL_TAIL)})`, text: p1(T.right / T.count), value: T.right / T.count, tag: 'ogon-prawy', strong: true },
      { label: `lewy ogon (w dzwonie ${p1(BELL_TAIL)})`, text: p1(T.left / T.count), value: T.left / T.count, tag: 'ogon-lewy', strong: true },
      { label: 'odchylenie średnich z symulacji', text: fmt(st.sd), value: roundTo(st.sd, d), tag: 'srednie' },
      { label: 'wzór: odchylenie / pierwiastek z n', text: fmt(t.se), value: roundTo(t.se, d), tag: 'dzwon' },
    );
  } else {
    out.push(
      { label: 'odchylenie średnich z symulacji', text: fmt(st.sd), value: roundTo(st.sd, d), tag: 'srednie' },
      { label: 'wzór: odchylenie / pierwiastek z n', text: 'rozrzut nieskończony — wzór nie istnieje' },
    );
  }
  const shift = st.median - t.mean;
  out.push({ label: 'mediana średnich minus prawda', text: isFlag(pop) ? fmtSigned(shift, 4) : `${fmtSigned(shift, 2)} ${UNIT[pop]}`, value: roundTo(shift, d) });
  const noise = Math.sqrt((BELL_TAIL * (1 - BELL_TAIL)) / s.sim.means.length);
  out.push({ label: 'szum odsetka w ogonie (typowo ±)', text: `${fmtFixed(noise * 100, 2)} punktu procentowego` });
  return out;
}

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'pop', label: 'Dane', kind: 'choice', default: 'sesja', options: POPS.map((p) => ({ value: p, label: POP_NAME[p] })) },
    { id: 'n', label: 'Liczebność próby (dla klatek jednej sesji: liczba klatek)', kind: 'slider', default: N_RULE, values: [...N_VALUES], scale: 'log', format: (v) => fmtInt(v) },
    {
      id: 'ile',
      label: 'Liczba średnich',
      kind: 'choice',
      default: String(MEANS_FEW),
      options: [
        { value: String(MEANS_FEW), label: `${fmtInt(MEANS_FEW)} (szybko)` },
        { value: String(MEANS), label: `${fmtInt(MEANS)} (dokładniej, wolniej przy dużych próbach)` },
      ],
    },
  ],
  intro: `Wybierz dane i liczebność. Pomarańczowy histogram to średnie z prób, cienka linia — dzwon, jaki obiecuje twierdzenie. Odczyty ogonów porównuj z ${p1(BELL_TAIL)}. Spróbuj: czas sesji przy ${fmtInt(N_RULE)} i przy ${fmtInt(200)}; awaria przy ${fmtInt(100)} i ${fmtInt(1000)}; zawieszenia (Pareto) — wzór nie istnieje; klatki jednej sesji — odchylenie średnich nie maleje.`,
  init(env: Env) {
    const pop = POPS.includes(env.params.pop as PopId) ? (env.params.pop as PopId) : 'sesja';
    const v = num(env.params.n, N_RULE);
    const n = N_VALUES.includes(v) ? v : N_RULE;
    const count = env.params.ile === String(MEANS) ? MEANS : MEANS_FEW;
    return { sim: simulate(env.seed, pop, n, count) };
  },
  view: (s) =>
    scene(L_STEPS, {
      top: { pop: s.sim.pop, marks: popMarks(s.sim.pop) },
      bot: { sim: s.sim, bell: 1, tails: 1, title: botTitle(s.sim.pop, s.sim.n), truthText: `prawdziwa średnia: ${val(s.sim.pop, truthOf(s.sim.pop, 1).mean)}` },
      caption: `${POP_NAME[s.sim.pop]}: ${srednich(s.sim.means.length)} z prób po ${unitName(s.sim.pop, s.sim.n)}${s.sim.pop === 'jedna' ? ' jednej sesji' : ''}.`,
    }),
  readouts: sbReadouts,
  formulas: sbFormulas,
};
