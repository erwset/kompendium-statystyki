/**
 * Lekcja 8.A6 — piaskownica: liczba wejść, wartość odniesienia, wynik i poprawka na ciągłość;
 * odczyty: z, p z dzwonu, p dokładne, różnica, wejścia × wartość odniesienia (z ostrzeżeniem poniżej progu 10)
 * i rzeczywisty odsetek fałszywych alarmów testu z (suma dwumianowa, „w górę” i „w dół” osobno);
 * akcja „1 000 tygodni” losuje tygodnie z szansą równą wartości odniesienia i rysuje histogram pod dzwonem.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { flatCamera, nullActors, nullFrame, type Band } from '../../engine/testCard';
import type { BlockItem, Demo, Env, Readout } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { MIN_EXPECTED, CUTS, ENTRIES, REF, SANDBOX_WEEKS, alarmSide, alphaZ, centre, drawWeek, exactIn, spread, worldIn, zResult, zScore } from './model';
import { bellActors, discreteNull, pText, pct1 } from './scene';

const STREAM_SANDBOX_WEEKS = 6;
const CHUNK = 100;
const BAND: Band = { x0: -8.6, x1: 8.6, y0: -4.6, y1: 5.2 };
const SPEC = discreteNull('liczba zdarzeń wśród prób', 'zdarzenia');

interface Settings {
  n: number;
  k: number;
  clipped: boolean;
  p0: number;
  cont: boolean;
}

interface Weeks {
  done: number;
  /** Liczba tygodni dla każdej liczby zdarzeń od `lo` do `hi`. */
  counts: number[];
  alarms: number;
  outside: number;
}

interface SandboxState {
  s: Settings;
  r: TestResult;
  weeks: Weeks | null;
}

const percentFormat = (v: number): string => `${fmtNum(v * 100, 1)}%`;

function settings(env: Env): Settings {
  const q = env.params;
  const n = Math.max(1, Math.round(Number(q.n)));
  const kRaw = Math.max(0, Math.round(Number(q.k)));
  return { n, k: Math.min(kRaw, n), clipped: kRaw > n, p0: Number(q.p0), cont: q.cont === true };
}

const emptyWeeks = (r: TestResult): Weeks => {
  const w = worldIn(r);
  return { done: 0, counts: new Array<number>(w.hi - w.lo + 1).fill(0), alarms: 0, outside: 0 };
};

/** Ostrzeżenie przy małej liczbie oczekiwanych zdarzeń albo „nie-zdarzeń”. */
const expectedText = (x: number): string => (x < MIN_EXPECTED ? `${fmtNum(x, 1)}: poniżej ${fmtInt(MIN_EXPECTED)}, dzwon może kłamać` : `${fmtNum(x, 1)}: dość`);

export const sandbox: Demo<SandboxState> = {
  intro: `Na starcie te same liczby co w krokach: ${fmtInt(CUTS)} przycięć na ${fmtInt(ENTRIES)} wejść, wartość odniesienia ${fmtPct(REF)}. Zmniejsz wartość odniesienia albo liczbę wejść i patrz, jak słupki tracą symetrię, a odczyty z ostrzegają, gdy któryś z dwóch iloczynów spada poniżej ${fmtInt(MIN_EXPECTED)}. Rzeczywisty odsetek fałszywych alarmów testu z liczymy dokładnie, ze słupków. Akcja „${fmtInt(SANDBOX_WEEKS)} tygodni” losuje tygodnie z szansą równą wartości odniesienia i rysuje histogram na słupkach. „Wynik” powyżej liczby wejść jest przycinany do liczby wejść. Ziarno zmienisz w polu „Ziarno” pod sceną.`,
  params: [
    { id: 'n', label: 'liczba wejść (sesji)', kind: 'slider', default: ENTRIES, min: 20, max: 5000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'p0', label: 'wartość odniesienia', kind: 'slider', default: REF, min: 0.002, max: 0.5, step: 0.001, scale: 'log', format: percentFormat },
    { id: 'k', label: 'wynik (liczba zdarzeń)', kind: 'slider', default: CUTS, min: 0, max: 5000, step: 1, format: (v) => fmtInt(v), help: 'Nie więcej niż liczba wejść (większa wartość jest przycinana).' },
    { id: 'cont', label: 'poprawka na ciągłość', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settings(env);
    return { s, r: zResult(s.k, s.n, s.p0), weeks: null };
  },
  view: (st) => {
    const { s, r } = st;
    const f = nullFrame(SPEC, r, BAND);
    const actors = [...nullActors(SPEC, r, BAND), ...bellActors(SPEC, r, BAND)];
    const w = worldIn(r);
    const bw = Math.min(0.8, ((BAND.x1 - BAND.x0) / (w.hi - w.lo + 1)) * 0.8) * 0.6;
    const items: BlockItem[] = Array.from({ length: w.hi - w.lo + 1 }, (_, i) => {
      const c = st.weeks ? st.weeks.counts[i] : 0;
      const hh = Math.max(f.h(st.weeks && st.weeks.done > 0 ? c / st.weeks.done : 0), 0.001);
      return { key: `t${i}`, pos: [f.x(w.lo + i), f.axisY + hh / 2, 0.04], size: [bw, hh, 0.03], color: 'orange', opacity: c > 0 ? 0.65 : 0, tags: ['tygodnie'] };
    });
    actors.push({ kind: 'blocks', id: 'tygodnie', shape: 'box', items });
    actors.push({
      kind: 'labels',
      id: 'pias-opisy',
      items: [{ key: 'tygodnie', pos: [BAND.x1, BAND.y1 - 0.95, 0], text: `${fmtInt(st.weeks?.done ?? 0)} tygodni (szansa ${percentFormat(s.p0)})`, style: 'value', color: 'orange', anchor: 'right', opacity: st.weeks ? 1 : 0, tags: ['tygodnie'] }],
    });
    return {
      camera: flatCamera(23.4, 13, [0, 0.3, 0]),
      actors,
      caption: `Słupki: świat bez efektu przy wartości odniesienia ${percentFormat(s.p0)}; szary dzwon: skrót; zapalone słupki składają się na wartość p dokładną.`,
    };
  },
  readouts: (st) => {
    const { s, r } = st;
    const zo = zScore(s.k, s.n, s.p0, { continuity: s.cont });
    const a = alphaZ(s.n, s.p0, s.cont);
    const diff = s.k / s.n - s.p0;
    const out: Readout[] = [
      { label: 'zdarzenia / wejścia', text: `${fmtInt(s.k)} / ${fmtInt(s.n)} = ${fmtPct(s.k / s.n, 1)}`, value: s.k / s.n },
      { label: s.cont ? 'z (z poprawką na ciągłość)' : 'z', text: fmtFixed(zo.z, 2), value: zo.z, strong: true },
      { label: 'p z dzwonu', text: pText(zo.p), value: zo.p, strong: true },
      { label: 'p dokładne (słupki nie wyższe)', text: pText(exactIn(r)), value: exactIn(r), strong: true },
      { label: 'różnica (punkty procentowe)', text: fmtFixed(diff * 100, 1), value: diff * 100 },
      { label: 'dzwon: środek i odchylenie', text: `${fmtNum(centre(s.n, s.p0), 1)} i ${fmtFixed(spread(s.n, s.p0), 2)}` },
      { label: 'wejścia × wartość odniesienia', text: expectedText(s.n * s.p0), value: s.n * s.p0 },
      { label: 'wejścia × (1 − wartość odniesienia)', text: expectedText(s.n * (1 - s.p0)), value: s.n * (1 - s.p0) },
      { label: 'rzeczywisty odsetek fałszywych alarmów testu z', text: `${pct1(a.up + a.down)} (w górę ${pct1(a.up)}, w dół ${pct1(a.down)})`, value: a.up + a.down, strong: true },
    ];
    if (s.clipped) out.push({ label: 'uwaga', text: `wynik przycięty do liczby wejść (${fmtInt(s.n)})` });
    if (st.weeks && st.weeks.done > 0) {
      out.push({ label: `tygodnie z alarmem testu z (z ${fmtInt(st.weeks.done)})`, text: pct1(st.weeks.alarms / st.weeks.done), value: st.weeks.alarms / st.weeks.done, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'tygodnie',
      label: `${fmtInt(SANDBOX_WEEKS)} tygodni`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX_WEEKS);
        const w = worldIn(st.r);
        let acc = emptyWeeks(st.r);
        for (let i = 0; i < SANDBOX_WEEKS; i++) {
          const x = drawWeek(rng, st.s.n, st.s.p0);
          const counts = acc.counts.slice();
          const inside = x >= w.lo && x <= w.hi;
          if (inside) counts[x - w.lo]++;
          acc = { done: acc.done + 1, counts, alarms: acc.alarms + (alarmSide(x, st.s.n, st.s.p0, st.s.cont) !== 0 ? 1 : 0), outside: acc.outside + (inside ? 0 : 1) };
          if ((i + 1) % CHUNK === 0 && i + 1 < SANDBOX_WEEKS) yield { ...st, weeks: acc };
        }
        return { ...st, weeks: acc };
      },
      progress: (st) => (st.weeks ? st.weeks.done / SANDBOX_WEEKS : 0),
    },
  ],
};
