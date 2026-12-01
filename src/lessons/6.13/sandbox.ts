/**
 * Lekcja 6.13 — piaskownica: trzy rodzaje ilorazu (błędy na godzinę, przycięcia na sesję, godziny na sesję),
 * liczba graczy, kształt mnożnika tempa (duży = gracze podobni), rozrzut czasu gry. Odczyty: tempo, trzy
 * przedziały, wskaźnik rozproszenia, średnia ilorazów graczy obok ilorazu sum, wzór metody delta;
 * akcja „100 tygodni” liczy pokrycie trzech metod.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  HOURS_SIGMA,
  KIND_RATE,
  STREAM_DATA,
  PLAYERS,
  SHAPE,
  WEEKS,
  Z95,
  analyze,
  bootOf,
  covers,
  deltaShown,
  dispersionShown,
  drawKind,
  isCount,
  orderByDen,
  weekResult,
  type Boot,
  type DataKind,
  type Iv,
  type Week,
  type WeekResult,
} from './model';
import { MAX_COLS, bledow, bottom, compose, godz, graczy, ivText, players, rate, razy, sesji, tygodni, zLosowan } from './scene';

const STREAM_SAND = 51;
const STREAM_SAND_BOOT = 52;
const STREAM_SAND_WEEKS = 53;
/** Losowań bootstrapu w piaskownicy i w każdym tygodniu akcji. */
const SAND_B = 2000;
const SAND_WEEK_B = 200;

export const N_VALUES = [10, 20, 30, 60, 100, 200, 300, 600, 1000];
export const SHAPE_VALUES = [0.3, 0.5, 1, 2, 5, 10, 20, 50];

export interface SandState {
  kind: DataKind;
  n: number;
  shape: number;
  sigma: number;
  week: Week;
  /** Pokazani gracze (najwyżej 60 pierwszych). */
  shownWeek: Week;
  boot: Boot;
  weeks: WeekResult[];
}

const pick = (v: unknown, list: readonly number[], fallback: number): number => (typeof v === 'number' && list.includes(v) ? v : fallback);

export const KIND_TEXT: Record<DataKind, { axis: string; domain: [number, number]; count: (n: number) => string; den: (x: number) => string; denWord: string; label: string }> = {
  bledy: { axis: 'błędy na godzinę gry', domain: [0.1, 0.7], count: bledow, den: (x) => godz(x), denWord: 'od najkrótszego czasu gry', label: 'błędy na godzinę (gracze)' },
  przyciecia: {
    axis: 'przycięcia na sesję',
    domain: [0.15, 1.15],
    count: (n) => fmtCount(n, 'przycięcie', 'przycięcia', 'przycięć'),
    den: sesji,
    denWord: 'od najmniejszej liczby sesji',
    label: 'przycięcia na sesję (gracze z wieloma sesjami)',
  },
  czas: { axis: 'godziny gry na sesję', domain: [0.2, 1.4], count: (x) => godz(x, 2), den: sesji, denWord: 'od najmniejszej liczby sesji', label: 'czas gry na sesję (gracze)' },
};

const cache = new Map<string, SandState>();

function settings(p: Record<string, unknown>): Pick<SandState, 'kind' | 'n' | 'shape' | 'sigma'> {
  const kind: DataKind = p.kind === 'przyciecia' || p.kind === 'czas' ? p.kind : 'bledy';
  const sig = typeof p.sigma === 'number' && p.sigma >= 0 && p.sigma <= 1.5 ? Math.round(p.sigma * 10) / 10 : HOURS_SIGMA;
  return { kind, n: pick(p.n, N_VALUES, PLAYERS), shape: pick(p.shape, SHAPE_VALUES, SHAPE), sigma: sig };
}

export function sandIntervals(s: SandState): { poisson: Iv | null; boot: Iv; delta: Iv } {
  const a = analyze(s.week, isCount(s.kind));
  const d = deltaShown(a);
  return { poisson: a.poisson, boot: s.boot, delta: { lo: d.lo, hi: d.hi } };
}

export const sandbox: Demo<SandState> = {
  params: [
    {
      id: 'kind',
      label: 'Dane',
      kind: 'choice',
      default: 'bledy',
      options: (['bledy', 'przyciecia', 'czas'] as DataKind[]).map((k) => ({ value: k, label: KIND_TEXT[k].label })),
    },
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: PLAYERS, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    {
      id: 'shape',
      label: 'Zróżnicowanie graczy (kształt mnożnika; duży = wszyscy podobni)',
      kind: 'slider',
      default: SHAPE,
      values: SHAPE_VALUES,
      scale: 'log',
      format: (v) => fmtFixed(v, v < 1 ? 1 : 0),
    },
    { id: 'sigma', label: 'Rozrzut czasu gry (w skali log)', kind: 'slider', default: HOURS_SIGMA, min: 0, max: 1.5, step: 0.1, format: (v) => fmtFixed(v, 1) },
  ],
  intro: `Zmieniaj dane i suwaki: szary pasek to przedział z Poissona, pomarańczowe — bootstrap po graczach (${zLosowan(SAND_B)}) i metoda delta. Akcja „${tygodni(WEEKS)}” sprawdza, jak często każdy z nich obejmuje prawdziwe tempo. Przy kształcie ${fmtInt(SHAPE_VALUES[SHAPE_VALUES.length - 1])} gracze są prawie jednakowi.`,
  init(env) {
    const set = settings(env.params);
    const key = `${env.seed}|${JSON.stringify(set)}`;
    const hit = cache.get(key);
    if (hit) return hit;
    // błędy: ten sam strumień co w krokach — przy ustawieniach domyślnych ci sami gracze
    const week = drawKind(set.kind, env.rng(set.kind === 'bledy' ? STREAM_DATA : STREAM_SAND), set.n, set.shape, set.sigma);
    const m = Math.min(MAX_COLS, set.n);
    const shownWeek: Week = { num: week.num.slice(0, m), den: week.den.slice(0, m) };
    const st: SandState = { ...set, week, shownWeek, boot: bootOf(week, env.rng(STREAM_SAND_BOOT), SAND_B), weeks: [] };
    if (cache.size > 40) cache.clear();
    cache.set(key, st);
    return st;
  },
  actions: [
    {
      id: 'tygodnie',
      label: tygodni(WEEKS),
      *run(s, env) {
        const parent = env.rng(STREAM_SAND_WEEKS);
        let weeks: WeekResult[] = [];
        for (let k = 0; k < WEEKS; k++) {
          weeks = [...weeks, weekResult(parent.fork(), s.kind, s.n, s.shape, s.sigma, SAND_WEEK_B)];
          if (k < WEEKS - 1) yield { ...s, weeks };
        }
        return { ...s, weeks };
      },
      progress: (s) => s.weeks.length / WEEKS,
    },
  ],
  view(s): SceneSpec {
    const kt = KIND_TEXT[s.kind];
    const a = analyze(s.week, isCount(s.kind));
    const iv = sandIntervals(s);
    const m = s.shownWeek.num.length;
    const top = players({
      week: s.shownWeek,
      order: orderByDen(s.shownWeek),
      R: a.R,
      mode: 'kropki',
      unit: { count: kt.count, den: kt.den, who: 'gracz' },
      countTitle: { bledy: 'błędy', przyciecia: 'przycięcia', czas: 'godziny' }[s.kind],
      title: s.kind === 'czas' ? 'kropka = godzina gry, słupek = oczekiwane' : 'kropki: zdarzenia, słupek: oczekiwane',
      note: s.n > m ? `pierwszych ${fmtInt(m)} z ${graczy(s.n)}, ${kt.denWord} →` : `gracze ${kt.denWord} →`,
    });
    const bt = bottom({
      domain: kt.domain,
      axisTitle: kt.axis,
      rows: {
        poisson: { iv: iv.poisson, text: iv.poisson ? `Poisson: ${ivText(iv.poisson)}` : 'Poisson: nie dotyczy (licznik to godziny)' },
        boot: { iv: iv.boot, text: `bootstrap po graczach: ${ivText(iv.boot)}` },
        delta: { iv: iv.delta, text: `metoda delta: ${ivText(iv.delta)}` },
      },
      truth: { value: KIND_RATE[s.kind], text: `prawdziwe tempo ${rate(KIND_RATE[s.kind], s.kind === 'bledy' ? 3 : 2)}` },
      prev: null,
      hist: { values: s.boot.dist, count: s.boot.dist.length },
      digits: 2,
    });
    const caption =
      s.weeks.length > 0
        ? `${tygodni(s.weeks.length)} z generatora, przedział objął prawdę: ${isCount(s.kind) ? `Poisson ${razy(s.weeks.filter((w) => covers(w.poisson, KIND_RATE[s.kind])).length)}, ` : ''}metoda delta ${razy(s.weeks.filter((w) => covers(w.delta, KIND_RATE[s.kind])).length)}, bootstrap ${razy(s.weeks.filter((w) => covers(w.boot, KIND_RATE[s.kind])).length)}.`
        : 'Na górze gracze (kolumny), na dole trzy przedziały tego samego ilorazu i histogram bootstrapu.';
    return compose({
      slupki: top.slupki,
      kropki: top.kropki,
      hist: bt.hist,
      osPion: top.osPion,
      osDol: bt.osDol,
      lines: [...top.lines, ...(bt.lines ?? [])],
      labels: [...top.labels, ...(bt.labels ?? [])],
      caption,
    });
  },
  formulas(s): LiveFormula[] {
    const a = analyze(s.week, isCount(s.kind));
    const d = deltaShown(a);
    return [
      {
        result: { label: 'mianownik', value: d.den, text: fmtFixed(d.den, 2) },
        expr: [{ label: 'średni mianownik na gracza', value: d.meanH, text: fmtFixed(d.meanH, 3) }, '×', { label: 'pierwiastek z liczby graczy', value: Math.sqrt(a.n), text: fmtFixed(d.sqrtN, 2) }],
      },
      {
        result: { label: 'błąd standardowy tempa (metoda delta)', value: d.se, text: fmtFixed(d.se, 3), tag: 'delta' },
        expr: [{ label: 'odchylenie reszt', value: a.residSd, text: fmtFixed(d.sd, 2) }, '/', { label: 'mianownik', value: d.den, text: fmtFixed(d.den, 2) }],
        note: `Przedział: tempo ± ${fmtFixed(Z95, 2)} × błąd standardowy.`,
      },
    ];
  },
  readouts(s): Readout[] {
    const a = analyze(s.week, isCount(s.kind));
    const iv = sandIntervals(s);
    const disp = dispersionShown(a);
    const truth = KIND_RATE[s.kind];
    const out: Readout[] = [
      { label: 'tempo = suma licznika / suma mianownika', text: rate(a.R), value: a.R, strong: true },
      { label: 'średnia ilorazów graczy', text: rate(a.meanOfRatios), value: a.meanOfRatios },
      { label: 'mediana ilorazów graczy', text: rate(a.medianOfRatios), value: a.medianOfRatios },
      { label: 'przedział z Poissona', text: iv.poisson ? ivText(iv.poisson) : 'nie dotyczy', tag: 'poisson' },
      { label: 'przedział z bootstrapu po graczach', text: ivText(iv.boot), tag: 'bootstrap' },
      { label: 'przedział z metody delta', text: ivText(iv.delta), tag: 'delta' },
      disp === null ? { label: 'wskaźnik rozproszenia', text: 'nie dotyczy' } : { label: 'wskaźnik rozproszenia (≈ 1 przy wspólnym tempie)', text: fmtFixed(disp, 2), value: disp },
    ];
    if (iv.poisson && iv.poisson.hi > iv.poisson.lo) {
      const q = (iv.delta.hi - iv.delta.lo) / (iv.poisson.hi - iv.poisson.lo);
      out.push({ label: 'szerokość delty / szerokość Poissona', text: fmtFixed(q, 2), value: q });
    }
    if (s.weeks.length > 0) {
      for (const [m, name] of [['poisson', 'Poisson: objął'], ['delta', 'metoda delta: objęła'], ['boot', 'bootstrap po graczach: objął']] as const) {
        if (m === 'poisson' && !isCount(s.kind)) continue;
        const h = s.weeks.filter((w) => covers(w[m], truth)).length;
        out.push({ label: `${name} prawdę`, text: `${fmtInt(h)} z ${fmtInt(s.weeks.length)}`, tag: m === 'boot' ? 'bootstrap' : m });
      }
    }
    return out;
  },
};
