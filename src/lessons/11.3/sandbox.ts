import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, ParamDef } from '../../engine/types';
import {
  ALPHA, type AssignKind, type Balance, type Hist, N_SMALL, SPLITS, STREAM_SALT, STREAM_SPLITS, STREAM_ALARM_SMALL, STREAM_WEEK, ULTRA_DIFF, ULTRA_MS, WEEKS,
  WEAK_SHARE, type Week, type WorldOpts, alarmTruth, assignOf, balance, biasTruth, drawTwoWeeks, drawWeekExact, frameTest, histOf, newSalt, simulateWeek, splitDiffs, typicalImbalance,
} from './model';
import { CAM, imbalanceFormula, pctText, sceneOf } from './scene';

export const KIND_LABEL: Record<Exclude<AssignKind, 'pierwsi'>, string> = {
  losowy: 'losowo (skrót identyfikatora)', kalendarz: 'kalendarz: pn–śr kontra cz–nd', tygodnie: 'kalendarz pełnymi tygodniami: tydzień 1 kontra tydzień 2',
};
const N_VALUES = [200, 500, 1000, 2000, 5000];
export interface SB {
  kind: AssignKind; n: number; o: WorldOpts; week: Week; salt: number; bal: Balance; test: { diff: number; p: number };
  diffs: number[]; hist: Hist | null; weeks: number[];
}
export const sandboxParams: ParamDef[] = [
  { id: 'kind', label: 'Przydział', kind: 'choice', default: 'losowy', options: (Object.keys(KIND_LABEL) as Array<keyof typeof KIND_LABEL>).map((value) => ({ value, label: KIND_LABEL[value] })) },
  { id: 'n', label: 'Liczba sesji', kind: 'slider', default: N_SMALL, min: N_VALUES[0], max: N_VALUES[N_VALUES.length - 1], values: N_VALUES, format: (v) => fmtInt(v) },
  { id: 'ultraDiff', label: 'Udział ultra: weekend − dzień roboczy (punkty procentowe)', kind: 'slider', default: ULTRA_DIFF * 100, min: 0, max: 40, step: 5, format: (v) => fmtInt(v) },
  { id: 'ultraMs', label: 'Wpływ ultra na klatkę', kind: 'slider', default: ULTRA_MS, min: 0, max: 6, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
  { id: 'effect', label: 'Prawdziwy efekt oświetlenia', kind: 'slider', default: 0, min: -2, max: 2, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
];
const optsOf = (env: Env): WorldOpts => ({ ultraDiff: Number(env.params.ultraDiff ?? ULTRA_DIFF * 100) / 100, ultraMs: Number(env.params.ultraMs ?? ULTRA_MS), effect: Number(env.params.effect ?? 0) });
const kindOf = (env: Env): AssignKind => (String(env.params.kind ?? 'losowy') as AssignKind);
const nOf = (env: Env): number => Number(env.params.n ?? N_SMALL);
const weakFlags = (w: Week): number[] => w.hw.map((h) => (h === 0 ? 1 : 0));

function init(env: Env): SB {
  const kind = kindOf(env), n = nOf(env), o = optsOf(env);
  const week = kind === 'tygodnie' ? drawTwoWeeks(n, env.rng(STREAM_WEEK), o) : drawWeekExact(n, env.rng(STREAM_WEEK), o);
  const salt = newSalt(env.rng(STREAM_SALT)), g = assignOf(kind, week, salt);
  return { kind, n, o, week, salt, bal: balance(week, g), test: frameTest(week.frame, g, o.effect), diffs: [], hist: null, weeks: [] };
}
export const pLabel = (p: number): string => (p < ALPHA ? `${fmtP(p)} (poniżej ${fmtNum(ALPHA)})` : fmtP(p));

export const sandbox: Demo<SB> = {
  params: sandboxParams,
  init,
  view: (s) => {
    const grid = s.n === N_SMALL && s.kind !== 'tygodnie';
    const done = s.weeks.length, h = s.weeks.reduce((a, b) => a + b, 0);
    return sceneOf({
      cam: CAM,
      grid: grid ? { week: s.week, colors: assignOf(s.kind, s.week, s.salt).map((k) => (k === 1 ? 'orange' : 'blue')), showUltra: true, marks: true } : null,
      gridTitle: `Tydzień w Arenie: ${fmtInt(N_SMALL)} sesji`,
      board: { rows: [{ key: 'weak', pair: s.bal.weak }, { key: 'fresh', pair: s.bal.fresh }, { key: 'ultra', pair: s.bal.ultra }], x: grid ? 1.2 : -5, title: `tablica równowagi (${fmtInt(s.n)} sesji)` },
      hists: s.hist ? { a: s.hist, b: null, grow: 1, labelA: `${fmtInt(s.diffs.length)} losowych podziałów`, labelB: '', axisTitle: 'różnica odsetka słabego sprzętu: nowe − stare (punkty procentowe)' } : null,
      bars: !s.hist && done > 0 ? { title: `tygodnie z p < ${fmtNum(ALPHA)} (na ${WEEKS})`, alpha: ALPHA,
        items: [{ key: 'w', label: KIND_LABEL[s.kind as keyof typeof KIND_LABEL] ?? '', share: h / WEEKS, text: `${h} / ${done}`, truth: `rachunek ${fmtPct(alarmTruth(s.kind, s.n, s.o))}` }] } : null,
      caption: grid ? 'Niebieski = stare oświetlenie, pomarańczowy = nowe; wyższy klocek = ultra.' : `Siatka sesji jest tylko przy ${fmtInt(N_SMALL)} sesjach w jednym tygodniu; tablica liczy ze wszystkich.`,
    });
  },
  formulas: (s) => {
    const p = s.bal.n[0] + s.bal.n[1] > 0 ? s.week.hw.filter((h) => h === 0).length / s.week.hw.length : 0;
    return [imbalanceFormula(Math.round(p * 1000) / 1000, s.bal.n[0], s.bal.n[1], 'słaby sprzęt', 3)];
  },
  readouts: (s) => {
    const bias = biasTruth(s.kind, s.o);
    const out = [
      { label: 'różnica średnich czasu klatki (nowe − stare)', text: `${fmtSigned(s.test.diff, 2)} ms`, value: s.test.diff, strong: true },
      { label: 'wartość p (test Welcha)', text: pLabel(s.test.p), value: s.test.p },
      { label: 'rachunek: pozorny efekt + prawdziwy efekt', text: `${fmtSigned(bias, 2)} ms`, value: bias },
      { label: 'typowa nierównowaga słabego sprzętu (wzór)', text: `±${fmtFixed(100 * typicalImbalance(WEAK_SHARE, s.bal.n[0], s.bal.n[1]), 1)} punktu procentowego`, value: 100 * typicalImbalance(WEAK_SHARE, s.bal.n[0], s.bal.n[1]) },
      { label: 'ultra w grupach: stare / nowe', text: `${pctText(s.bal.ultra[0])} / ${pctText(s.bal.ultra[1])}` },
    ];
    if (s.weeks.length > 0) {
      const h = s.weeks.reduce((a, b) => a + b, 0);
      out.push({ label: `tygodnie z p < ${fmtNum(ALPHA)}`, text: `${h} / ${s.weeks.length} (rachunek ${fmtPct(alarmTruth(s.kind, s.n, s.o))})`, value: h });
    }
    return out;
  },
  actions: [
    {
      id: 'podzialy', label: `${fmtInt(SPLITS)} podziałów`,
      *run(s, env) {
        const rng = env.rng(STREAM_SPLITS), v = weakFlags(s.week);
        let diffs: number[] = [];
        while (diffs.length < SPLITS) {
          diffs = [...diffs, ...splitDiffs(v, 100, rng)];
          const next = { ...s, diffs, hist: histOf(v, diffs), weeks: [] };
          if (diffs.length < SPLITS) yield next; else return next;
        }
        return s;
      },
      progress: (s) => s.diffs.length / SPLITS,
    },
    {
      id: 'tygodnie', label: `${fmtInt(WEEKS)} tygodni`,
      *run(s, env) {
        const rng = env.rng(STREAM_ALARM_SMALL);
        let weeks: number[] = [];
        while (weeks.length < WEEKS) {
          const add: number[] = [];
          for (let k = 0; k < 5; k++) add.push(simulateWeek(s.n, rng, s.o, [s.kind])[0] < ALPHA ? 1 : 0);
          weeks = [...weeks, ...add];
          const next = { ...s, weeks, hist: null, diffs: [] };
          if (weeks.length < WEEKS) yield next; else return next;
        }
        return s;
      },
      progress: (s) => s.weeks.length / WEEKS,
    },
  ],
  intro: `Wybierz przydział i liczbę sesji. Tablica pokazuje udziały cech w grupach, odczyty — różnicę średnich i wartość p. Przy kalendarzu zwiększ liczbę sesji: różnica udziału ultra stoi w miejscu, a wartość p zwykle maleje. Akcja „${fmtInt(WEEKS)} tygodni” powtarza cały tydzień i liczy tygodnie z p < ${fmtNum(ALPHA)}; przy zerowym prawdziwym efekcie każdy taki tydzień to fałszywy alarm.`,
};
