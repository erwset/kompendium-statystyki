/**
 * Pułapki 14.19: (1) oś kalendarza zawyża późny efekt, (2) prosta z pierwszych dni przy efekcie oswajania się.
 * Pokazy liczą na segmencie bazowym jak kroki (ten sam świat i ziarno), scena niższa (SMALL).
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  type Analysis, type Fit, type Settings, DEFAULT_FIT_DAYS, LEARN_NOVELTY, PROBE_DAY, SEGMENT, WEEK1, WEEK4, WEEK4_TRUTH, analyze, evenMixTruth, fitCurve, shown, trendAt, trendLine, weekStat,
} from './model';
import { L_EXPO, L_TRUTH, SMALL, XT, type Week, m2, plotScene, rangeText, xOf, yOf } from './scene';

const EVEN_DAYS = PROBE_DAY;
const EVEN = evenMixTruth(SEGMENT, EVEN_DAYS);

// ───────────── pułapka 1: oś kalendarza ─────────────
interface AxisState { a: Analysis }
const axisDemo: Demo<AxisState> = {
  params: [{ id: 'kalendarz', label: 'Oś kalendarza', help: 'Te same dane po dniu kalendarza testu zamiast po dniu ekspozycji.', kind: 'toggle', default: false }],
  init: (env) => ({ a: analyze(env, SEGMENT) }),
  view: (d, env) => {
    const cal = Boolean(env.params.kalendarz), w = weekStat(cal ? d.a.calendar : d.a.exposure, WEEK4);
    const weeks: Week[] = Number.isFinite(w.mean) ? [{ range: WEEK4, value: w.mean, label: `tydzień 4: ${m2(w.mean)}`, tag: 'tydzien4', lift: 4.6 - w.mean }] : [];
    return plotScene({
      chart: SMALL, xTitle: cal ? 'dzień kalendarza testu' : XT, analysis: d.a, weeks,
      expo: cal ? undefined : { to: 35 }, cal: cal ? { to: 35, whiskers: true } : null, legend: [cal ? { text: 'szare: dzień kalendarza testu', color: 'neutral' } : L_EXPO],
      caption: cal ? 'Po kalendarzu ten sam test wygląda tak, jakby efekt słabł wolniej.' : 'Po dniu ekspozycji efekt opada do poziomu trwałego.',
    });
  },
  readouts: (d): Readout[] => [
    { label: 'tydzień 4 po dniu ekspozycji', text: `${m2(weekStat(d.a.exposure, WEEK4).mean)} min`, tag: 'tydzien4', value: shown(weekStat(d.a.exposure, WEEK4).mean) },
    { label: 'tydzień 4 po dniu kalendarza', text: `${m2(weekStat(d.a.calendar, WEEK4).mean)} min`, value: shown(weekStat(d.a.calendar, WEEK4).mean), strong: true },
    { label: 'prawda dla tygodnia 4 po ekspozycji', text: `${m2(WEEK4_TRUTH)} min` },
  ],
  intro: 'Przełącznik „Oś kalendarza” przestawia te same dane z dnia ekspozycji na dzień kalendarza testu.',
};

// ───────────── pułapka 2: efekt oswajania się ─────────────
interface LearnState { s: Settings; a: Analysis; fit: Fit; line: { intercept: number; slope: number } }
const learnSettings = (env: Env): Settings => ({ ...SEGMENT, novelty: Number(env.params.novelty) });
const LEGEND = [{ text: 'szara: trend z dni 0–6', color: 'neutral' as const }, { text: 'pomarańczowa: krzywa', color: 'orange' as const }, L_TRUTH];
const learnDemo: Demo<LearnState> = {
  params: [{ id: 'novelty', label: 'Dodatek nowości', help: 'Ujemny = efekt oswajania się: zmiana na początku przeszkadza, potem gracze się do niej przyzwyczajają.', kind: 'slider', default: LEARN_NOVELTY, min: -4, max: 8, step: 0.5, format: (v) => `${fmtFixed(v, 1)} min` }],
  init: (env) => {
    const s = learnSettings(env), a = analyze(env, s);
    return { s, a, fit: fitCurve(env, s, a, DEFAULT_FIT_DAYS), line: trendLine(a.exposure, WEEK1[0], WEEK1[1]) };
  },
  view: (d): SceneSpec => plotScene({
    chart: SMALL, xTitle: XT, analysis: d.a, expo: { to: 35 }, fit: d.fit, truth: true, legend: LEGEND,
    extra: [{ kind: 'lines', id: 'trend', series: [{ key: 'prosta', points: [[xOf(SMALL, 0), yOf(SMALL, trendAt(d.line, 0)), 0.11], [xOf(SMALL, SMALL.xMax), yOf(SMALL, trendAt(d.line, SMALL.xMax)), 0.11]], color: 'neutral', width: 3, dashed: true }] }],
    caption: 'Szara przerywana: prosta przedłużona z dni 0–6. Pomarańczowa: krzywa z poziomem trwałym. Linia prawdy: to, co naprawdę się dzieje.',
  }),
  readouts: (d): Readout[] => [
    { label: 'prawdziwy efekt w dniu 0', text: `${m2(d.a.truth[0])} min` },
    { label: `prawdziwy efekt w dniu ${PROBE_DAY}`, text: `${m2(d.a.truth[PROBE_DAY])} min` },
    { label: `prosta z dni ${rangeText(WEEK1)} w dniu ${PROBE_DAY}`, text: `${m2(trendAt(d.line, PROBE_DAY))} min`, strong: true },
    { label: `krzywa w dniu ${PROBE_DAY}`, text: `${m2(d.fit.longRun + d.fit.novelty * Math.pow(0.5, PROBE_DAY / d.fit.halfLife))} min` },
  ],
  intro: 'Suwak „Dodatek nowości” stoi na wartości ujemnej: to efekt oswajania się.',
};

export const traps: Trap[] = [
  {
    id: '14.19-t1', title: 'Wykres po kalendarzu',
    claim: '„Wykres po kalendarzu pokazuje, że efekt słabnie powoli: po miesiącu wciąż ponad 2 minuty.”',
    body: `Dzień kalendarza to nie czas, w którym zmienia się efekt. W każdym dniu testu dochodzą gracze, którzy dopiero poznają nową mapę, więc kalendarz miesza [[dzień ekspozycji|dni ekspozycji]]: obok graczy z dużym dniem ekspozycji leżą gracze z dnia 0, u których efekt jest największy. To zawyża późny efekt. Przykład: gdyby w ${fmtNum(EVEN_DAYS)}. dniu testu gracze byli rozłożeni równo po dniach ekspozycji 0–${EVEN_DAYS - 1}, średni efekt wyniósłby ${m2(EVEN)} zamiast ${m2(WEEK4_TRUTH)} dla graczy w 4. tygodniu ekspozycji. W pokazie po kalendarzu tydzień 4 wychodzi wyżej niż po ekspozycji, bo cały czas przybywają nowi gracze. Poprawnie: ułóż wyniki po dniu ekspozycji (krok 2) i dopiero z tej osi czytaj, co zostaje.`,
    watch: 'Włącz „Oś kalendarza” i porównaj pomarańczowy pas tygodnia 4 z pasem na osi ekspozycji. Te same dane, inna oś, inny wniosek.',
    demo: axisDemo, fix: { lessonId: '14.7', text: 'Kohorty: wiek kontra kalendarz' },
  },
  {
    id: '14.19-t2', title: 'Efekt rośnie, więc będzie jeszcze lepiej',
    claim: '„Efekt rośnie z dniami: gracze dopiero się uczą, więc będzie jeszcze lepiej.”',
    body: `Trend z pierwszych dni nie trwa w nieskończoność. [[efekt oswajania się|Efekt oswajania się]] (primacy effect) też ma koniec: gracze oswajają się z nową mapą, efekt rośnie do poziomu trwałego i staje. Przedłużenie prostej z pierwszych dni wylatuje ponad ten poziom i zawyża skutek. W pokazie dodatek nowości jest ujemny (zmiana na początku przeszkadza): prawdziwy efekt rośnie od ${m2(SEGMENT.sustained + LEARN_NOVELTY)} w dniu 0 do ${m2(SEGMENT.sustained)} i zatrzymuje się, a szara prosta z dni ${WEEK1[0]}–${WEEK1[1]} leci dalej w górę. Poprawnie: dopasuj krzywą z poziomem trwałym zamiast prostej i potwierdź poziom grupą wstrzymaną.`,
    watch: `Suwak „Dodatek nowości” stoi na ${fmtFixed(LEARN_NOVELTY, 1)} min. Patrz, jak niebieskie kropki dochodzą do linii prawdy i zatrzymują się, a szara prosta ucieka w górę. Przesuń suwak na dodatnią wartość: efekt zaczyna wysoko i opada.`,
    demo: learnDemo, fix: { lessonId: '14.8', text: 'Przedłużanie krzywej poza dane' },
  },
];
