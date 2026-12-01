/**
 * Pułapki 10.1 (sceny płaskie): końcówka trendu z niepełnego okna, rytm mnożący się z ruchem, skok rozmazany przez okno.
 */
import { fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Trap } from '../../engine/types';
import {
  DAY_H, HALF, HOURS, LOW_H, PEAK_H, T0, T1, TRAP_GROWTH, TRUTH, decompose, drawSeries, eveningResid, maxAbsResid, multiplicativeRate, partialTrend, truthParts,
} from './model';
import { F_TRAP, flatScene } from './scene';

const maxEndError = (p: readonly number[], truth: readonly number[]): number => {
  let m = 0;
  for (let t = 0; t < HOURS; t++) if (t < T0 || t > T1) m = Math.max(m, Math.abs(p[t] - truth[t]));
  return m;
};
/** Bez szumu: o ile końcówki „dociągnięte” odstają od prawdy (kotwica niezależna od ziarna). */
export const PARTIAL_ERR_TRUTH = maxEndError(partialTrend(TRUTH.expected), TRUTH.trend);
const onlyEdges = (xs: readonly number[], end: boolean): number[] => xs.map((v, t) => ((end ? t >= T1 : t <= T0) ? v : NaN));

interface S1 { y: number[] }
const demo1: Demo<S1> = {
  params: [{ id: 'dociagnij', label: 'Dociągnij trend do końców', kind: 'toggle', default: false }],
  init: (env) => ({ y: drawSeries(env) }),
  view: (s, env) => {
    const d = decompose(s.y), on = Boolean(env.params.dociagnij), p = partialTrend(s.y);
    return flatScene({
      f: F_TRAP, caption: on ? 'Pomarańczowe końcówki: średnia z niepełnego okna. Faluje, choć prawda rośnie równo.' : 'Trend wyśrodkowany istnieje tylko tam, gdzie okno mieści się w danych.',
      panels: [{ domain: [80, 140], ticks: 3, title: 'trend [sesje/h]', lines: [
        { key: 'prawda', values: TRUTH.trend, color: 'muted', dashed: true, width: 2 },
        { key: 'trend', values: d.trend, color: 'accent', width: 3 },
        { key: 'pocz', values: onlyEdges(p, false), color: 'orange', width: 3, opacity: on ? 1 : 0 },
        { key: 'koniec', values: onlyEdges(p, true), color: 'orange', width: 3, opacity: on ? 1 : 0 },
      ] }],
      labels: (g) => [
        { key: 'l1', pos: [g.x0 + 0.3, g.top(0) - 0.4, 0.2], text: 'przerywana: prawda z generatora', anchor: 'left', style: 'muted' },
        { key: 'l2', pos: [g.x0 + 0.3, g.top(0) - 1.2, 0.2], text: on ? `w tym losowaniu (z szumem) końcówki odstają od prawdy nawet o ${fmtFixed(maxEndError(p, TRUTH.trend), 1)} sesji/h` : `trendu brak w pierwszych i ostatnich ${fmtFixed(HALF / DAY_H, 1)} dnia`, anchor: 'left', color: on ? 'orange' : 'accent' },
      ],
    });
  },
};

interface S2 { y: number[]; mult: boolean; log: boolean }
const demo2: Demo<S2> = {
  params: [
    { id: 'mnozy', label: 'Rytm mnoży się z ruchem', kind: 'toggle', default: true },
    { id: 'log', label: 'Rozkładaj logarytm', kind: 'toggle', default: false },
  ],
  init: (env: Env) => {
    const mult = Boolean(env.params.mnozy), log = Boolean(env.params.log), raw = mult ? multiplicativeRate(TRAP_GROWTH) : TRUTH.expected;
    return { y: log ? raw.map((v) => Math.log(v)) : [...raw], mult, log };
  },
  view: (s) => {
    const d = decompose(s.y), [first, last] = eveningResid(d), m = maxAbsResid(d);
    const fmt = (v: number): string => (s.log ? fmtFixed(v, 2) : fmtFixed(v, 1));
    return flatScene({
      f: F_TRAP, caption: s.log ? 'Reszta rozkładu logarytmu: składniki są mnożnikami.' : 'Reszta rozkładu dodającego. Bez szumu, więc każdy wzór to błąd rozkładu.',
      panels: [{ domain: s.log ? [-0.5, 0.5] : [-120, 120], ticks: 4, zero: true, title: s.log ? 'reszta logarytmu' : 'reszta [sesje/h]', fmt: s.log ? (v) => fmtFixed(v, 2) : fmtInt, lines: [{ key: 'reszta', values: d.resid, color: 'neutral', width: 1.5 }] }],
      labels: (g) => [
        { key: 'max', pos: [g.x0 + 0.3, g.top(0) - 0.4, 0.2], text: `największa reszta (bez znaku): ${fmt(m)}`, anchor: 'left', style: 'value' },
        { key: 'ev', pos: [g.x0 + 0.3, g.top(0) - 1.3, 0.2], text: `o ${PEAK_H}:00 średnio: pierwszy tydzień okna ${s.log ? fmtFixed(first, 3) : fmtSigned(first, 1)}, ostatni ${s.log ? fmtFixed(last, 3) : fmtSigned(last, 1)}`, anchor: 'left', style: 'muted' },
      ],
    });
  },
};
const T2_ADD = decompose(multiplicativeRate(TRAP_GROWTH)), T2_LOG = decompose(multiplicativeRate(TRAP_GROWTH).map(Math.log));
const [T2_FIRST, T2_LAST] = eveningResid(T2_ADD);
const T2_EVENING_X = Math.exp(T2_LOG.daily[PEAK_H]), T2_NIGHT_X = Math.exp(T2_LOG.daily[LOW_H]);
export const T2_PEAK_TO_NIGHT = T2_EVENING_X / T2_NIGHT_X;
/** Wieczór względem zwykłej (arytmetycznej) średniej mnożników godzin doby. */
export const T2_EVENING_VS_MEAN = T2_EVENING_X / (Array.from({ length: DAY_H }, (_, h) => Math.exp(T2_LOG.daily[h])).reduce((a, b) => a + b, 0) / DAY_H);

export const STEP_DAY = 14, STEP_SIZE = -15;
interface S3 { y: number[]; truthTrend: number[]; size: number }
const demo3: Demo<S3> = {
  params: [{ id: 'skok', label: 'Skok po wdrożeniu [sesje/h]', kind: 'slider', default: STEP_SIZE, min: -30, max: 30, step: 5, format: (v) => fmtSigned(v, 0) }],
  init: (env) => {
    const size = Number(env.params.skok), tp = truthParts(undefined, undefined, undefined, { at: STEP_DAY * DAY_H, size });
    return { y: tp.expected, truthTrend: tp.trend, size };
  },
  view: (s) => {
    const d = decompose(s.y), at = STEP_DAY * DAY_H, drop = d.trend[at] - TRUTH.trend[at], m = maxAbsResid(d);
    return flatScene({
      f: F_TRAP, marks: [{ key: 'wdrozenie', hour: at, color: 'orange' }],
      caption: 'Pomarańczowa kreska: wdrożenie. Okno tygodnia zamienia skok w rampę, a w reszcie zostawia zygzak.',
      panels: [
        { domain: [70, 150], ticks: 4, title: 'trend [sesje/h]', lines: [{ key: 'prawda', values: s.truthTrend, color: 'muted', dashed: true, width: 2 }, { key: 'trend', values: d.trend, color: 'accent', width: 3 }] },
        { domain: [-12, 12], ticks: 4, zero: true, title: 'reszta', lines: [{ key: 'reszta', values: d.resid, color: 'neutral', width: 2 }] },
      ],
      labels: (g) => [
        { key: 'drop', pos: [g.x0 + 0.3, g.top(0) - 0.4, 0.2], text: `w dniu wdrożenia trend zmienił się o ${fmtSigned(drop, 1)} (skok: ${fmtSigned(s.size, 0)})`, anchor: 'left', style: 'value', color: 'accent' },
        { key: 'zyg', pos: [g.x0 + 0.3, g.top(1) - 0.4, 0.2], text: `zygzak w reszcie do ${fmtFixed(m, 1)} sesji/h`, anchor: 'left', style: 'muted' },
      ],
    });
  },
};
const T3 = decompose(truthParts(undefined, undefined, undefined, { at: STEP_DAY * DAY_H, size: STEP_SIZE }).expected);
const T3_DROP = T3.trend[STEP_DAY * DAY_H] - TRUTH.trend[STEP_DAY * DAY_H], T3_ZIG = maxAbsResid(T3);

export const traps: Trap[] = [
  {
    id: 'koncowka', title: 'Końcówka trendu', claim: '„W ostatnich dniach trend przyspieszył.”',
    body: `Kusi, bo koniec linii trendu wygląda na stromy. Ale średnia wyśrodkowana nie istnieje w ostatnich ${fmtFixed(HALF / DAY_H, 1)} dnia: potrzebuje ${HALF} godzin „z przyszłości”. Kto dociągnie końcówkę średnią z niepełnego okna, dostaje falę od rytmu: okno nie obejmuje już pełnego tygodnia. Na danych bez szumu taka końcówka odstaje od prawdy nawet o ${fmtFixed(PARTIAL_ERR_TRUTH, 1)} sesji/h, choć prawda rośnie równo.`,
    watch: 'Włącz „Dociągnij trend do końców” i porównaj pomarańczowe końcówki z przerywaną prawdą.',
    demo: demo1 as Demo<unknown>,
    fix: { lessonId: '10.5', text: 'prognoza z pasem niepewności' },
  },
  {
    id: 'mnoznik', title: 'Rytm, który rośnie z ruchem', claim: '„Rytm jest stały, więc odejmuję go jako stałą liczbę sesji.”',
    body: `Kusi, bo przepis z kroków działa. Ale gdy ruch rośnie (tu o ${fmtPct(TRAP_GROWTH)} dziennie), wieczorny szczyt rośnie razem z nim: rytm jest mnożnikiem, nie dodatkiem. Rozkład dodający bierze średni szczyt, więc reszta ma wzór: o ${PEAK_H}:00 w pierwszym tygodniu okna średnio ${fmtSigned(T2_FIRST, 1)}, w ostatnim ${fmtSigned(T2_LAST, 1)} sesji/h. Rozkład logarytmu zamienia mnożenie w dodawanie: szereg = trend × rytm × reszta, a reszta znika (największa ${fmtFixed(maxAbsResid(T2_LOG), 3)} w skali logarytmu). To [[rozkład multiplikatywny]] (multiplicative decomposition); składniki czyta się jako mnożniki: o ${PEAK_H}:00 mnożnik ×${fmtFixed(T2_EVENING_X, 1)}, o ${LOW_H}:00 ×${fmtFixed(T2_NIGHT_X, 2)}, więc wieczorem ruchu jest ${fmtInt(T2_PEAK_TO_NIGHT)} razy więcej niż w nocy. (Mnożniki są względem średniej geometrycznej godzin, nie zwykłej średniej; zwykłą średnią godzinę wieczór przebija ok. ${fmtFixed(T2_EVENING_VS_MEAN, 1)} raza).`,
    watch: 'Przy włączonym „Rytm mnoży się z ruchem” obejrzyj wzór reszty, potem włącz „Rozkładaj logarytm”.',
    demo: demo2 as Demo<unknown>,
    fix: { lessonId: '3.20', text: 'przekształcenie logarytmiczne' },
  },
  {
    id: 'skok', title: 'Skok w trendzie', claim: `„Wdrożenie w dniu ${STEP_DAY} widać w trendzie, więc trend pokazuje datę.”`,
    body: `Kusi, bo trend „schodzi” w okolicy wdrożenia. Ale średnia z tygodnia wokół każdej godziny rozmazuje skok na rampę od ${fmtFixed(HALF / DAY_H, 1)} dnia przed do ${fmtFixed(HALF / DAY_H, 1)} dnia po wdrożeniu. Przy skoku ${fmtSigned(STEP_SIZE, 0)} trend w samym dniu wdrożenia zmienia się o ${fmtSigned(T3_DROP, 1)}, mniej więcej w połowie drogi, a w reszcie powstaje zygzak do ${fmtFixed(T3_ZIG, 1)} sesji/h tuż przed i po. Rozkład nie wie o wdrożeniach.`,
    watch: 'Przesuwaj suwak „Skok po wdrożeniu” i patrz, jak szeroka jest rampa trendu.',
    demo: demo3 as Demo<unknown>,
    fix: { lessonId: '10.7', text: 'wykrywanie punktu zmiany' },
  },
];
