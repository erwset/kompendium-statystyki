/**
 * Lekcja 3.14 — piaskownica: kształt (0,3–4), mediana (1–60 dni), liczba użytkowników (100–10 000, log), dzień kontrolny,
 * wiek do pytania warunkowego; przełączniki „wykładniczy o tej samej medianie”, „mieszanka turystów i stałych” (pułapka 1),
 * „okno obserwacji 30 dni” (pułapka 2). Pula liczb z tego samego strumienia co kroki, więc przy ustawieniach z kroków
 * (kształt 0,5, mediana 10, 1 000 osób) dane są te same.
 * Przy mieszance model to wzór mieszanki, a suwaki kształtu i mediany nie działają (napisane w podpisie sceny).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  COLS,
  DAYS,
  HAZ_DAYS,
  LIFE_DAYS,
  MEDIAN0,
  MEDIAN_SLIDER,
  MIX,
  NEXT,
  ROWS,
  SB,
  SHAPE0,
  SHAPE_SLIDER,
  STREAM_MAIN,
  WIN,
  chance,
  crossing,
  departedStats,
  drawPool,
  hazData,
  hazard,
  lifeOf,
  meanDays,
  meanOfTimes,
  mixHazard,
  mixQuantile,
  mixSurv,
  mixTimesOf,
  round,
  shapeFrom,
  surv,
  survData,
  timesOf,
  type Life,
} from './model';
import { type Look, type Mark, SURV_X, dni, dniach, hazTop, n1, osobGen, p4, pct1, sceneOf, term } from './scene';

export interface SandboxState {
  pool: Float64Array;
  n: number;
  shape: number;
  median: number;
  day: number;
  age: number;
  ref: boolean;
  mix: boolean;
  win: boolean;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const timesOfS = (s: SandboxState): Float64Array => (s.mix ? mixTimesOf(s.pool, s.n) : timesOf(s.pool, s.shape, s.median, s.n));
const medianOfS = (s: SandboxState): number => (s.mix ? mixQuantile(0.5) : s.median);
const survOfS = (s: SandboxState) => (t: number): number => (s.mix ? mixSurv(t) : surv(t, s.shape, s.median));
const hazOfS = (s: SandboxState) => (d: number): number => (s.mix ? mixHazard(d) : hazard(d, s.shape, s.median));
const chanceS = (s: SandboxState, from: number, span: number): number => (s.mix ? 1 - mixSurv(from + span) / mixSurv(from) : chance(from, span, s.shape, s.median));
const meanOfS = (s: SandboxState): number => (s.mix ? (MIX.tourist + MIX.regular) / 2 : meanDays(s.shape, s.median));
const hazMaxS = (s: SandboxState): number => Math.max(...Array.from({ length: HAZ_DAYS }, (_, k) => hazOfS(s)(k + 1)));

/** Dwa punkty do kształtu z danych: dzień mediany (zostaje 50%) i dzień, w którym zostaje ok. 25%. */
function twoPoints(s: SandboxState): [number, number] {
  const t1 = Math.max(1, Math.round(medianOfS(s)));
  const t2 = s.mix ? Math.round(mixQuantile(0.75)) : Math.round(s.median * Math.pow(2, 1 / s.shape));
  return [t1, Math.max(t1 + 1, t2)];
}

const NA = 'brak danych (poza oknem obserwacji)';

function view(s: SandboxState): SceneSpec {
  const times = timesOfS(s);
  const life = lifeOf(times);
  const f = survOfS(s);
  const win = s.win ? WIN : null;
  const gday = win ? Math.min(s.day, WIN) : s.day;
  const marks: Mark[] = [{ key: 'kontrola', day: s.day, text: `dzień ${fmtInt(s.day)}: ${pct1(f(s.day))}`, row: 0 }];
  if (!s.mix) marks.push({ key: 'mediana', day: s.median, text: `mediana ${dni(s.median)}`, row: 1, y: 0.5 });
  const look: Look = {
    title: `Dzień ${fmtInt(gday)}: zostało ${fmtInt(life.remain[gday])} z ${fmtInt(life.n)}`,
    legend: life.n > COLS * ROWS ? `siatka: pierwsze ${fmtInt(COLS * ROWS)} z ${fmtInt(life.n)} osób · niebieski: są · szary: odeszli` : s.mix ? 'bledszy niebieski: turyści · niebieski: stali · szary: już odeszli' : 'niebieski: są · szary: już odeszli · pod siatką: krzywa przetrwania · po prawej: ryzyko dnia',
    caption: s.mix ? 'Mieszanka: krzywa modelu to wzór mieszanki; suwaki „Kształt” i „Mediana” nie działają.' : s.win ? `Okno obserwacji ${dni(WIN)}: dane urwane w dniu ${fmtInt(WIN)}, dalej nie wiemy.` : 'Zmieniaj kształt, medianę i liczbę użytkowników; porównaj dane z krzywą modelu.',
    grid: { times, day: gday, groups: s.mix },
    surv: { ...SURV_X, times, upTo: DAYS, window: win, model: f, ref: s.ref ? (t: number) => surv(t, 1, medianOfS(s)) : null, marks },
    haz: { times, upTo: win ?? HAZ_DAYS, model: hazOfS(s), top: hazTop(hazMaxS(s)) },
  };
  return sceneOf(look);
}

function dataSurv(s: SandboxState, life: Life): string {
  return s.win && s.day > WIN ? NA : pct1(survData(life, s.day));
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'ksztalt', label: 'Kształt', kind: 'slider', default: SHAPE0, min: SHAPE_SLIDER.min, max: SHAPE_SLIDER.max, step: SHAPE_SLIDER.step, format: (v) => fmtFixed(v, 2) },
    { id: 'mediana', label: 'Mediana (dni)', kind: 'slider', default: MEDIAN0, min: MEDIAN_SLIDER.min, max: MEDIAN_SLIDER.max, step: MEDIAN_SLIDER.step, format: (v) => dni(v) },
    { id: 'n', label: 'Liczba użytkowników', kind: 'slider', default: SB.n.def, min: SB.n.min, max: SB.n.max, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'dzien', label: 'Dzień kontrolny', kind: 'slider', default: SB.day.def, min: SB.day.min, max: SB.day.max, step: SB.day.step, format: (v) => dni(v) },
    { id: 'wiek', label: 'Wiek użytkownika (dni)', kind: 'slider', default: SB.age.def, min: SB.age.min, max: SB.age.max, step: SB.age.step, format: (v) => dni(v) },
    { id: 'wykladniczy', label: 'Pokaż wykładniczy o tej samej medianie', kind: 'toggle', default: false },
    { id: 'mieszanka', label: 'Mieszanka turystów i stałych', kind: 'toggle', default: false },
    { id: 'okno', label: `Okno obserwacji ${dni(WIN)}`, kind: 'toggle', default: false },
  ],
  intro: `Czas do odejścia z krzywą przetrwania. Sprawdź cztery rzeczy: jak kształt zmienia słupki ryzyka (poniżej 1, równy 1, powyżej 1); czy „połowa co ${fmtInt(MEDIAN0)} dni” zgadza się z krzywą wykładniczą (włącz ją); jak „Wiek użytkownika” zmienia szansę odejścia w kolejnych ${dniach(NEXT)}; co robią przełączniki mieszanki i okna obserwacji.`,
  init(env) {
    return {
      pool: drawPool(env, SB.n.max, STREAM_MAIN),
      n: Math.round(clamp(num(env.params.n, SB.n.def), SB.n.min, SB.n.max)),
      shape: round(clamp(num(env.params.ksztalt, SHAPE0), SHAPE_SLIDER.min, SHAPE_SLIDER.max), 2),
      median: Math.round(clamp(num(env.params.mediana, MEDIAN0), MEDIAN_SLIDER.min, MEDIAN_SLIDER.max)),
      day: Math.round(clamp(num(env.params.dzien, SB.day.def), SB.day.min, SB.day.max)),
      age: Math.round(clamp(num(env.params.wiek, SB.age.def), SB.age.min, SB.age.max)),
      ref: env.params.wykladniczy === true,
      mix: env.params.mieszanka === true,
      win: env.params.okno === true,
    };
  },
  view,
  readouts(s): Readout[] {
    const times = timesOfS(s);
    const life = lifeOf(times);
    const f = survOfS(s);
    const h = hazData(life, s.day);
    const pw = s.win ? WIN : undefined;
    const out: Readout[] = [
      { label: `odsetek pozostałych w dniu ${fmtInt(s.day)} — wzór`, text: pct1(f(s.day)), value: round(f(s.day), 3), tag: 'model', strong: true },
      s.win && s.day > WIN ? { label: `odsetek pozostałych w dniu ${fmtInt(s.day)} — dane`, text: NA, tag: 'dane' } : { label: `odsetek pozostałych w dniu ${fmtInt(s.day)} — dane`, text: dataSurv(s, life), value: round(survData(life, s.day), 3), tag: 'dane', strong: true },
      { label: `ryzyko dnia ${fmtInt(s.day)} — wzór`, text: pct1(hazOfS(s)(s.day)), value: round(hazOfS(s)(s.day), 3), tag: 'model' },
      { label: `ryzyko dnia ${fmtInt(s.day)} — dane`, text: s.win && s.day > WIN ? NA : h === null ? 'brak (nikogo nie było)' : `${pct1(h)} (${fmtInt(life.left[s.day])} z ${fmtInt(life.remain[s.day - 1])})`, tag: 'ryzyko' },
      { label: `szansa odejścia w kolejnych ${dniach(NEXT)} przy wieku ${dni(s.age)} — wzór`, text: pct1(chanceS(s, s.age, NEXT)), value: round(chanceS(s, s.age, NEXT), 3), tag: 'model', strong: true },
    ];
    const a0 = life.remain[s.age];
    const a1 = life.remain[s.age + NEXT];
    out.push({
      label: `szansa odejścia w kolejnych ${dniach(NEXT)} przy wieku ${dni(s.age)} — dane`,
      text: s.win && s.age + NEXT > WIN ? NA : a0 > 0 ? `${pct1(1 - a1 / a0)} (${fmtInt(a0 - a1)} z ${fmtInt(a0)})` : 'brak (nikogo w tym wieku)',
      tag: 'dane',
      strong: true,
    });
    out.push({ label: 'mediana — wzór', text: `${n1(medianOfS(s))} dnia`, tag: 'mediana' });
    const cross = crossing(life, 0.5, pw);
    out.push({ label: 'mediana z krzywej przetrwania — dane', text: cross === null ? 'brak (krzywa nie spada do 50%)' : `${n1(cross)} dnia`, tag: 'dane', strong: s.win });
    if (s.win) {
      const d = departedStats(times, WIN);
      out.push({ label: `mediana tylko z odeszłych w oknie — dane (z ${osobGen(d.n)})`, text: d.n ? `${n1(d.median)} dnia` : 'brak odeszłych', tag: 'dane', strong: true });
      out.push({ label: 'średnia — wzór', text: `${n1(meanOfS(s))} dnia`, tag: 'srednia' });
      out.push({ label: 'średnia tylko z odeszłych w oknie — dane', text: d.n ? `${n1(d.mean)} dnia` : 'brak odeszłych', tag: 'dane', strong: true });
    } else {
      out.push({ label: 'średnia — wzór', text: `${n1(meanOfS(s))} dnia`, tag: 'srednia' });
      out.push({ label: 'średnia — dane', text: `${n1(meanOfTimes(times))} dnia`, tag: 'dane' });
    }
    const [t1, t2] = twoPoints(s);
    out.push({ label: 'kształt — wzór', text: s.mix ? 'nie dotyczy (mieszanka)' : fmtFixed(s.shape, 2), tag: 'model' });
    if (t2 > LIFE_DAYS) {
      out.push({ label: 'kształt z dwóch punktów danych', text: `brak (drugi punkt poza ${fmtInt(LIFE_DAYS)} dniami)`, tag: 'dane' });
    } else {
      const s1 = survData(life, t1);
      const s2 = survData(life, t2);
      const sh = shapeFrom(t1, s1, t2, s2);
      out.push({
        label: `kształt z dwóch punktów danych (dzień ${fmtInt(t1)}: ${pct1(s1)}, dzień ${fmtInt(t2)}: ${pct1(s2)})`,
        text: s.win && t2 > WIN ? NA : sh === null ? 'brak (za mało danych w drugim punkcie)' : fmtFixed(sh, 2),
        tag: 'dane',
      });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    if (s.mix) return [];
    const S = surv(s.day, s.shape, s.median);
    const out: LiveFormula[] = [
      {
        result: term(`odsetek pozostałych w dniu ${fmtInt(s.day)}`, round(S, 3), fmtFixed(S, 3), 'model'),
        expr: ['0,5 do potęgi ((', term('t (dni)', s.day, fmtInt(s.day)), '/', term('mediana (dni)', s.median, fmtInt(s.median), 'mediana'), ') do potęgi', term('kształt', s.shape, fmtFixed(s.shape, 2)), ')'],
      },
    ];
    const sa = round(surv(s.age, s.shape, s.median), 4);
    const sb = round(surv(s.age + NEXT, s.shape, s.median), 4);
    if (sa >= 0.001) {
      const c = round(1 - sb / sa, 4);
      out.push({
        result: term(`szansa odejścia w kolejnych ${dniach(NEXT)} przy wieku ${dni(s.age)}`, c, p4(c), 'model'),
        expr: ['1', '−', term(`pozostali po ${dniach(s.age + NEXT)}`, sb, p4(sb)), '/', term(`pozostali po ${dniach(s.age)}`, sa, p4(sa))],
      });
    }
    return out;
  },
};
