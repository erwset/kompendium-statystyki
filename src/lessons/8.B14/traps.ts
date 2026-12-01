/**
 * Lekcja 8.B14 — pułapki: (1) „rozrzut porównuję ilorazem wariancji” (test F a sesje z przycięciami),
 * (2) „Levene to Levene — wszystko jedno, od czego odległość” (czasy ładowania z długim ogonem).
 * Oba pokazy: jeden świat bez efektu na scenie i akcja „1 000 światów” z trzema słupkami alarmów.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { dotRows, flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, LineSeries, Readout, Trap } from '../../engine/types';
import { median } from '../../stats/describe';
import { fTestVariances, leveneTest } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import {
  ALPHA, LOAD_MEDIAN_S, LOAD_SIGMAS, STREAM_LOAD, STREAM_STUTTER, STUTTER_FACTOR, STUTTER_PERCENTS, WORLD_MEAN, WORLD_N, WORLD_SD,
  addAlarms, alarmsOf, emptyRates, loadingGroup, loadingTime, meanOf, ratesOf, stutterValue, type Rates,
} from './model';
import { alarmBars, dataBand, domainOf } from './scene';

const WORLDS = 1000;
const CHUNK = 50;
const STREAM_T1_WORLDS = 7;
const STREAM_T2_WORLDS = 8;
const CAM = flatCamera(23.4, 15.8, [0, 0, 0]);
const DATA_BAND = { x0: -10.6, x1: 10.6, y0: 1.2, y1: 7.2 };
const BAR_BAND = { x0: -10.6, x1: 10.6, y0: -7.5, y1: -0.4 };

interface TrapState {
  before: number[];
  after: number[];
  /** Odsetki alarmów po „1 000 światów” (liczone z `done` światów). */
  worlds: { done: number; counts: Rates } | null;
}

const ratesOfState = (st: TrapState): Rates | null => (st.worlds ? ratesOf(st.worlds.counts, Math.max(1, st.worlds.done)) : null);

/** Odczyty jednego świata (trzy wartości p) i — po akcji — odsetki alarmów. */
function readoutsOf(st: TrapState): Readout[] {
  const f = fTestVariances(st.before, st.after);
  const out: Readout[] = [
    { label: 'wartość p testu F (ten świat)', text: fmtP(f.pValue), value: f.pValue },
    { label: 'wartość p Levene’a (ten świat)', text: fmtP(leveneTest([st.before, st.after], 'mean').pValue) },
    { label: 'wartość p Browna–Forsythe’a (ten świat)', text: fmtP(leveneTest([st.before, st.after], 'median').pValue) },
  ];
  const r = ratesOfState(st);
  if (r) {
    out.push({ label: 'alarmy testu F w światach', text: fmtPct(r.f, 1), value: r.f, strong: true });
    out.push({ label: 'alarmy Levene’a w światach', text: fmtPct(r.lev, 1), value: r.lev, strong: true });
    out.push({ label: 'alarmy Browna–Forsythe’a w światach', text: fmtPct(r.bf, 1), value: r.bf, strong: true });
  }
  return out;
}

/** Wspólna akcja: `WORLDS` światów bez efektu, `draw` losuje jedną parę grup. */
function worldsAction(stream: number, draw: (env: Env, rng: Rng) => { before: number[]; after: number[] }): NonNullable<Demo<TrapState>['actions']>[number] {
  return {
    id: 'swiaty',
    label: `${fmtInt(WORLDS)} światów bez efektu`,
    run: function* (st, env) {
      const rng = env.rng(stream);
      const counts = emptyRates();
      for (let i = 0; i < WORLDS; i++) {
        const d = draw(env, rng);
        addAlarms(counts, alarmsOf(d.before, d.after));
        if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: { done: i + 1, counts: { ...counts } } };
      }
      return { ...st, worlds: { done: WORLDS, counts } };
    },
    progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
  };
}

// ───────────────────────────── pułapka 1: sesje z przycięciami ─────────────────────────────

const shareOf = (env: Env): number => Number(env.params.share) / 100;

/** Dwie grupy po `WORLD_N` sesji z jednego dzwonu; los przycięcia (liczba z [0, 1)) wypada niezależnie od udziału. */
function stutterPair(share: number, rng: Rng): { before: number[]; after: number[] } {
  const xs: number[] = [];
  for (let i = 0; i < WORLD_N * 2; i++) {
    const z = rng.normal();
    xs.push(stutterValue(WORLD_MEAN + WORLD_SD * z, rng.float(), share));
  }
  return { before: xs.slice(0, WORLD_N), after: xs.slice(WORLD_N) };
}

const stutterDemo: Demo<TrapState> = {
  intro: `Świat bez efektu: obie grupy po ${fmtInt(WORLD_N)} sesji z tego samego dzwonu (średnia ${fmtNum(WORLD_MEAN, 1)} ms, odchylenie ${fmtNum(WORLD_SD, 1)} ms), więc rozrzuty są naprawdę równe. Suwak dokłada sesje z przycięciami (czas razy ${fmtNum(STUTTER_FACTOR, 1)}). Na scenie jeden świat; „${fmtInt(WORLDS)} światów” pokazuje, jak często każdy test ogłasza alarm.`,
  params: [{ id: 'share', label: 'udział sesji z przycięciami (%)', kind: 'slider', default: STUTTER_PERCENTS[0], values: STUTTER_PERCENTS, format: (v) => fmtNum(v, 1) }],
  init: (env) => ({ ...stutterPair(shareOf(env), env.rng(STREAM_STUTTER)), worlds: null }),
  view: (st) => {
    const actors = dataBand({ before: st.before, after: st.after, marks: true, spread: true, segments: 0, domain: domainOf(st.before, st.after), band: DATA_BAND, id: 'p1' });
    actors.push(...alarmBars('p1', ratesOfState(st), st.worlds?.done ?? 0, BAR_BAND, `słupki alarmów pojawią się po „${fmtInt(WORLDS)} światów bez efektu”`));
    return { camera: CAM, actors, caption: 'Jeden świat bez efektu (góra) i odsetki fałszywych alarmów trzech testów (dół).' };
  },
  readouts: readoutsOf,
  actions: [worldsAction(STREAM_T1_WORLDS, (env, rng) => stutterPair(shareOf(env), rng))],
};

// ───────────────────────────── pułapka 2: czasy ładowania ─────────────────────────────

const LOAD_DOMAIN: [number, number] = [0, 20];
const skewedOf = (env: Env): boolean => env.params.ogon === true;
const sigmaOf = (env: Env): number => (LOAD_SIGMAS.includes(Number(env.params.sigma)) ? Number(env.params.sigma) : LOAD_SIGMAS[0]);

const loadDemo: Demo<TrapState> = {
  intro: `Czasy ładowania sesji, mediana ${fmtNum(LOAD_MEDIAN_S, 0)} s; przed i po z tego samego rozkładu, po ${fmtInt(WORLD_N)} sesji. Przełącznik zamienia długi prawy ogon (log-normalny) na dzwon o tej samej medianie. Na scenie jeden świat z kreską średniej (ciągła) i mediany (przerywana); „${fmtInt(WORLDS)} światów” pokazuje odsetki alarmów.`,
  params: [
    { id: 'ogon', label: 'długi prawy ogon (log-normalny)', kind: 'toggle', default: true },
    { id: 'sigma', label: 'rozrzut w skali logarytmu', kind: 'slider', default: LOAD_SIGMAS[LOAD_SIGMAS.length - 1], values: LOAD_SIGMAS, format: (v) => fmtNum(v, 1) },
  ],
  init: (env) => {
    const rng = env.rng(STREAM_LOAD);
    const [s, skewed] = [sigmaOf(env), skewedOf(env)];
    return { before: loadingGroup(WORLD_N, s, skewed, rng), after: loadingGroup(WORLD_N, s, skewed, rng), worlds: null };
  },
  view: (st) => {
    const clamp = (xs: number[]): number[] => xs.map((v) => Math.min(v, LOAD_DOMAIN[1]));
    const rows = dotRows({
      id: 'p2',
      groups: [{ values: clamp(st.before), color: 'blue', name: 'przed' }, { values: clamp(st.after), color: 'orange', name: 'po' }],
      domain: LOAD_DOMAIN,
      band: DATA_BAND,
      axisTitle: 'czas ładowania sesji (s)',
    });
    const series: LineSeries[] = [];
    [st.before, st.after].forEach((g, gi) => {
      const top = rows.rowTop[gi] + 0.25;
      const base = rows.rowBase[gi] - 0.1;
      series.push({ key: `srednia${gi}`, points: [[rows.x(Math.min(meanOf(g), LOAD_DOMAIN[1])), base, 0.05], [rows.x(Math.min(meanOf(g), LOAD_DOMAIN[1])), top, 0.05]], color: 'ink', width: 3 });
      series.push({ key: `mediana${gi}`, points: [[rows.x(median(g)), base, 0.05], [rows.x(median(g)), top, 0.05]], color: 'ink', width: 3, dashed: true });
    });
    const legend: LabelItem = { key: 'legenda', pos: [DATA_BAND.x1, DATA_BAND.y1 + 0.2, 0], text: 'ciągła kreska: średnia, przerywana: mediana', style: 'muted', anchor: 'right' };
    const actors = [...rows.actors, { kind: 'lines' as const, id: 'p2-marks', series }, { kind: 'labels' as const, id: 'p2-legend', items: [legend] }];
    actors.push(...alarmBars('p2', ratesOfState(st), st.worlds?.done ?? 0, BAR_BAND, `słupki alarmów pojawią się po „${fmtInt(WORLDS)} światów bez efektu”`));
    return { camera: CAM, actors, caption: 'Jeden świat bez efektu (góra) i odsetki fałszywych alarmów trzech testów (dół).' };
  },
  readouts: (st) => [
    { label: 'średnia przed i po', text: `${fmtFixed(meanOf(st.before), 2)} i ${fmtFixed(meanOf(st.after), 2)} s` },
    { label: 'mediana przed i po', text: `${fmtFixed(median(st.before), 2)} i ${fmtFixed(median(st.after), 2)} s` },
    ...readoutsOf(st),
  ],
  actions: [
    worldsAction(STREAM_T2_WORLDS, (env, rng) => {
      const [s, skewed] = [sigmaOf(env), skewedOf(env)];
      const draw = (): number[] => Array.from({ length: WORLD_N }, () => loadingTime(rng.normal(), s, skewed));
      return { before: draw(), after: draw() };
    }),
  ],
};

export const traps: Trap[] = [
  {
    id: '8.B14-t1',
    title: 'Rozrzut porównuję ilorazem wariancji',
    claim: '„Rozrzut porównuje się ilorazem wariancji — to najprostszy wzór i zwykle daje najmniejsze p.”',
    body: `Rozkład F opisuje iloraz wariancji tylko wtedy, gdy dane pochodzą z dzwonu. Wariancja podnosi odchyłki do kwadratu, więc jedna sesja z przycięciem rozdyma ją bardziej niż cokolwiek innego — a iloraz skacze, choć buildy są identyczne. Dla porównania: Levene i Brown–Forsythe liczą średnią odległość, w której sesja z przycięciem waży tyle, ile wynosi jej odległość (a nie jej kwadrat), więc zostają w pobliżu nominalnych ${fmtPct(ALPHA)}. Przy małym udziale przycięć sesja z przycięciem trafia się tylko w części światów — i to one dają alarmy testu F. Ta sama wrażliwość dotyczy testu chi-kwadrat dla wariancji (zob. 8.A8), a pojedyncze sesje z przycięciami to wartości odstające (zob. 1.6).`,
    watch: `Zostaw udział ${fmtNum(STUTTER_PERCENTS[0], 1)} i puść światy: wszystkie trzy testy są blisko ${fmtPct(ALPHA)}. Potem ustaw ${fmtNum(STUTTER_PERCENTS[2], 1)} oraz ${fmtNum(STUTTER_PERCENTS[3], 1)} i puść światy jeszcze raz: słupek testu F rośnie wielokrotnie, pozostałe dwa prawie stoją.`,
    demo: stutterDemo,
    fix: { lessonId: '7.11', text: 'Założenia testów i skutki ich złamania' },
  },
  {
    id: '8.B14-t2',
    title: 'Levene to Levene — wszystko jedno, od czego odległość',
    claim: '„Test Levene’a ze średnią i z medianą to w gruncie rzeczy to samo — wszystko jedno, od czego liczę odległość.”',
    body: `Przy symetrycznych danych średnia i mediana grupy leżą w tym samym miejscu, więc wyniki są identyczne (tak było w krokach). Czasy ładowania mają długi prawy ogon (log-normalny, mediana ${fmtNum(LOAD_MEDIAN_S, 0)} s): średnia grupy ucieka w ogon, a ile ogona złapała dana próba, jest losowe. Odległości od takiej średniej są zawyżone w sposób zależny od próby, więc test Levene’a alarmuje wyraźnie częściej niż obiecane ${fmtPct(ALPHA)} — choć przed i po pochodzą z tego samego rozkładu. Mediana w ogon nie ucieka i Brown–Forsythe zostaje blisko ${fmtPct(ALPHA)}. Więcej o średniej i medianie przy skośności (zob. 1.3) i o rozkładzie log-normalnym (zob. 3.12).`,
    watch: 'Zostaw włączony długi ogon i puść światy: słupek Levene’a jest wyraźnie wyższy niż Browna–Forsythe’a. Potem wyłącz ogon (dzwon) i puść światy ponownie: trzy słupki zbliżają się do progu.',
    demo: loadDemo,
    fix: { lessonId: '1.3', text: 'Średnia a mediana przy skośnych danych' },
  },
];
