/**
 * LEKCJA 8.H3 „Funkcja K Ripleya z kopertą Monte Carlo” — karta testu na wspólnym szablonie (src/engine/testCard,
 * docs/KARTA-TESTU.md). Specyfikacja: docs/specs/8.H3.md. „Miara” karty to L(r) − r przy r = 1 m; świat bez efektu
 * pokazuje własny wykres (koperta z 99 rozsiań przy każdym promieniu), a dolny pas szablonu — jeden przekrój tej
 * koperty: histogram L(1) − 1 z 999 rozsiań (odpowiednik symulacyjny).
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtRuns, krotnie, verbFor } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardState, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { ActorSpec, LabelItem, LiveFormula, ParamDef, PredictTask } from '../../engine/types';
import {
  BALL_1,
  DATA_CURVE,
  DATA_ROWS,
  DEFAULT_SEED_H3,
  ENVELOPE_SIMS,
  EXAMPLE_EVENT,
  N,
  NORTH_SPLIT,
  NN_DATA,
  POINTS,
  RADII,
  R_FOCUS,
  R_MAX,
  SIDE,
  SIM_RESAMPLES,
  STREAM_ENVELOPE,
  TABLE_GAPS,
  VOLUME,
  WARSZTAT,
  densityOf,
  dist3,
  drawEnvelope,
  lAtFocusDraw,
  lessonData,
  neighboursIn,
  nnSimMean,
  outsideShare,
  readCurve,
  ripleyTest,
  rowAt,
  weightExample,
  type Data,
  type Envelope,
  type KRow,
} from './model';
import { STEP_DOMAIN, STEP_LEFT, STEP_NOTE_Y, STEP_PLOT, STEP_PROJ, STEP_SCALE, STEP_TITLE_Y, chartActors, zoneActors } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data, Envelope>;

const rd = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const dims = (): string => SIDE.map((v) => fmtInt(v)).join(' × ');
const sasiadow = (n: number): string => fmtCount(n, 'sąsiad', 'sąsiedzi', 'sąsiadów');
/** Najbliższy promień z siatki (suwak daje wartości z siatki; brak wartości → promień z przykładu). */
const snap = (v: number): number => (Number.isFinite(v) ? RADII.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : R_FOCUS);
const rOf = (c: C): number => snap(Number(c.env.params.r));
const stepNo = (id: string): number => STEP_IDS.indexOf(id) + 1;
const STEP_IDS = ['dane', 'kula', 'prostowanie', 'koperta', 'odczyt', 'przekroj', 'zalozenia', 'odpowiedz'];

/** Rachunek jednego promienia z liczbami pokazanymi (każdy wynik z pokazanych składników — tekst i wzór się zgadzają). */
interface Chain {
  r: number;
  row: KRow;
  sumW: number;
  avg: number;
  dens: number;
  K: number;
  ball: number;
  vol: number;
  chance: number;
  ratio: number;
  L: number;
  lmr: number;
}
function chain(r: number): Chain {
  const row = rowAt(DATA_ROWS, r);
  const sumW = rd(row.sumW, 2);
  const avg = rd(sumW / N, 2);
  const dens = rd(densityOf(N), 3);
  const K = rd(avg / dens, 2);
  const ball = rd(BALL_1, 3);
  const vol = rd(ball * r * r * r, 2);
  const ratio = rd(K / ball, 3);
  const L = rd(Math.cbrt(ratio), 3);
  return { r, row, sumW, avg, dens, K, ball, vol, chance: rd(dens * vol, 2), ratio, L, lmr: rd(L - r, 3) };
}
const FOCUS = chain(R_FOCUS);

/** Para do przykładu wagi: przycięcie nr 7 i jego najdalszy sąsiad w kuli o promieniu z przykładu (pokazuje, że i bliskie pary mają wagę ponad 1). */
const farthestInBall = neighboursIn(POINTS, EXAMPLE_EVENT, R_FOCUS).reduce((a, b) => (dist3(POINTS[EXAMPLE_EVENT], POINTS[b]) > dist3(POINTS[EXAMPLE_EVENT], POINTS[a]) ? b : a));
const WEIGHT = weightExample(POINTS, EXAMPLE_EVENT, farthestInBall);
const minTableGap = Math.min(...TABLE_GAPS);
const R_SIM = NN_DATA / nnSimMean();

// ───────────────────────────── scena ─────────────────────────────

interface Look {
  /** Krycie bryły Warsztatu (0 — schowana). */
  zone: number;
  /** Promień kuli wokół przycięcia nr 7 (0 — brak). */
  sphere: number;
  /** Krycie wykresu, liczba widocznych punktów krzywej, liczba widocznych krzywych z rozsiań, krycie pasa i kolor punktów. */
  chart: number;
  reveal: number;
  sims: number;
  band: number;
  marks: boolean;
  /** Koperta (z rozsiań) — z kroku „koperta”. */
  env: Envelope | null;
}

function look(c: C): Look {
  const plotted = c.reached('prostowanie');
  const env = c.extra;
  const withEnv = c.reached('koperta') && env !== null;
  return {
    zone: plotted ? 0 : 1,
    sphere: c.reached('kula') && !plotted ? rOf(c) : 0,
    chart: plotted ? 1 : 0,
    reveal: plotted ? RADII.length : 0,
    sims: withEnv ? env.curves.length : 0,
    band: withEnv ? 1 : 0,
    marks: c.reached('przekroj'),
    env: withEnv ? env : null,
  };
}

function sceneOf(_c: C, lk: Look): ActorSpec[] {
  const inBall = new Set(lk.sphere > 0 ? neighboursIn(POINTS, EXAMPLE_EVENT, lk.sphere) : []);
  const actors = zoneActors({
    id: 'warsztat',
    box: WARSZTAT,
    proj: STEP_PROJ,
    scale: STEP_SCALE,
    points: POINTS,
    highlight: inBall,
    sphere: lk.sphere > 0 ? { index: EXAMPLE_EVENT, r: lk.sphere } : undefined,
    fade: lk.zone,
    info: (i) => `przycięcie ${fmtInt(i + 1)}: wysokość ${fmtFixed(POINTS[i][1], 1)} m`,
  });
  const ex = STEP_PROJ(POINTS[EXAMPLE_EVENT]);
  const ball = lk.sphere > 0;
  const zoneNote = ball ? `kula r = ${fmtNum(lk.sphere, 2)} m wokół przycięcia nr ${fmtInt(EXAMPLE_EVENT + 1)}: ${sasiadow(inBall.size)}` : `szary odczyt (8.H2): R względem symulacji ${fmtFixed(R_SIM, 2)}`;
  const zoneLabels: LabelItem[] = [
    { key: 'tytul', pos: [STEP_LEFT, STEP_TITLE_Y, 0], text: `Warsztat ${dims()} m: ${fmtCount(N, 'przycięcie', 'przycięcia', 'przycięć')}`, style: 'title', anchor: 'left', keepLit: true, opacity: lk.zone },
    { key: 'notka', pos: [STEP_LEFT, STEP_NOTE_Y, 0], text: zoneNote, style: 'muted', anchor: 'left', keepLit: true, opacity: lk.zone },
    { key: 'nr', pos: [ex[0] - 0.35, ex[1], 0], text: `nr ${fmtInt(EXAMPLE_EVENT + 1)}`, style: 'normal', anchor: 'right', opacity: ball ? lk.zone : 0 },
  ];
  actors.push({ kind: 'labels', id: 'warsztat-podpisy', items: zoneLabels });

  const above = RADII.map((_, k) => lk.env !== null && DATA_CURVE[k] > lk.env.upper[k]);
  const chart = chartActors({
    id: 'wykres',
    plot: STEP_PLOT,
    domain: STEP_DOMAIN,
    curve: DATA_CURVE,
    reveal: lk.reveal,
    band: lk.env && lk.band > 0 ? { lower: lk.env.lower, upper: lk.env.upper, opacity: 0.7 * lk.band } : null,
    sims: lk.env ? { curves: lk.env.curves, shown: lk.sims } : null,
    above,
    marker: lk.marks ? R_FOCUS : null,
    fade: lk.chart,
  });
  actors.push(...chart.actors);
  const peak = readCurve(DATA_CURVE, { lower: RADII.map(() => -Infinity), upper: RADII.map(() => Infinity) });
  const withBand = lk.env !== null && lk.band > 0.5;
  const chartLabels: LabelItem[] = [
    { key: 'tytul', pos: [STEP_LEFT, STEP_TITLE_Y, 0], text: `L(r) − r: ${fmtCount(N, 'przycięcie', 'przycięcia', 'przycięć')} w Warsztacie`, style: 'title', anchor: 'left', keepLit: true, opacity: lk.chart },
    { key: 'notka', pos: [STEP_LEFT, STEP_NOTE_Y, 0], text: withBand ? `krzywa — dane; pas — koperta z ${fmtInt(ENVELOPE_SIMS)} rozsiań` : 'krzywa — dane; linia przerywana — przypadek', style: 'muted', anchor: 'left', keepLit: true, opacity: lk.chart },
    { key: 'szczyt', pos: [chart.x(peak.peakR), chart.y(peak.peakValue) + 0.55, 0], text: `${fmtFixed(peak.peakValue, 2)} m`, style: 'value', color: 'accent', anchor: 'center', opacity: lk.chart * Math.min(1, Math.max(0, lk.reveal - RADII.indexOf(peak.peakR))) },
    { key: 'przekroj', pos: [chart.x(R_FOCUS), STEP_PLOT.y1 + 0.35, 0], text: `r = ${fmtNum(R_FOCUS, 0)} m`, style: 'muted', color: 'accent', anchor: 'center', opacity: lk.marks ? lk.chart : 0 },
  ];
  actors.push({ kind: 'labels', id: 'wykres-podpisy', items: chartLabels });
  return actors;
}

const SPHERE_CAPTION = 'Pomarańczowe kulki — sąsiedzi w kuli; przerywany obrys — część kuli poza ścianami Warsztatu.';

// ───────────────────────────── wzory ─────────────────────────────

function ballFormulas(c: C): LiveFormula[] {
  const ch = chain(rOf(c));
  return [
    formula(term('średnia liczba sąsiadów w kuli', ch.avg, 2), [term('suma wag uporządkowanych par', ch.sumW, 2), '/', term('liczba przycięć', N, 0)]),
    formula(term('gęstość pozostałych przycięć [1/m³]', ch.dens, 3), [term('liczba przycięć − 1', N - 1, 0), '/', term('objętość Warsztatu [m³]', VOLUME, 0)]),
    formula(term('K(r) [m³]', ch.K, 2), [term('średnia liczba sąsiadów w kuli', ch.avg, 2), '/', term('gęstość', ch.dens, 3)]),
    formula(term('sąsiedzi przy przypadku', ch.chance, 2), [term('gęstość', ch.dens, 3), '×', term('objętość kuli [m³]', ch.vol, 2)]),
  ];
}

const lFormulas = (): LiveFormula[] => [
  formula(term('K(r) / objętość kuli o promieniu 1 m', FOCUS.ratio, 3), [term('K(1 m) [m³]', FOCUS.K, 2), '/', term('objętość kuli o promieniu 1 m [m³]', FOCUS.ball, 3)]),
  formula(term('L(r) [m]', FOCUS.L, 3), [term('pierwiastek sześcienny z (K / objętość kuli)', FOCUS.L, 3)]),
  formula(term('L(r) − r [m]', FOCUS.lmr, 3), [term('L(r) [m]', FOCUS.L, 3), '−', term('promień r [m]', R_FOCUS, 2)]),
];

const simPFormula = (c: C): LiveFormula[] =>
  c.sim ? [formula(term('wartość p z symulacji', c.sim.pValue, 3, 'symulacja'), [term('(rozsiania co najmniej tak skrajne + 1)', c.sim.extreme + 1, 0), '/', term('(rozsiania + 1)', c.sim.values.length + 1, 0)])] : [];

// ───────────────────────────── odczyt koperty ─────────────────────────────

const readOf = (c: C) => (c.extra ? readCurve(DATA_CURVE, c.extra) : null);
const insideRadii = (c: C): number[] => {
  const r = readOf(c);
  return r ? RADII.filter((x) => !r.above.includes(x) && !r.below.includes(x)) : [];
};
const radiiIn = (runs: Array<[number, number]>): number => RADII.filter((r) => runs.some(([a, b]) => r >= a - 1e-9 && r <= b + 1e-9)).length;
/** „promienie od 0,25 do 1,75 m i 3 m” / „promień 3 m” / „żaden promień”. */
const zakres = (runs: Array<[number, number]>): string => {
  const n = radiiIn(runs);
  if (n === 0) return 'żaden promień';
  return `${n === 1 ? 'promień' : 'promienie'} ${fmtRuns(runs, { fmt: (v) => fmtNum(v, 2) })} m`;
};
const runsOf = (list: number[]): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  let open = false;
  for (const r of RADII) {
    if (!list.includes(r)) {
      open = false;
      continue;
    }
    if (open) out[out.length - 1][1] = r;
    else out.push([r, r]);
    open = true;
  }
  return out;
};

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_CHANCE = '8.H3-p-przypadek';
const BALL_TEXT = fmtFixed(BALL_1, 2);
const predictChance: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_CHANCE,
  title: 'Ile sąsiadów dałby przypadek?',
  prompt: `Rozsiejmy ${fmtInt(N)} przycięć czysto losowo po całym Warsztacie (${fmtInt(VOLUME)} m³). Ile sąsiadów będzie miało średnio jedno przycięcie w kuli o promieniu ${fmtNum(R_FOCUS)} m (objętość takiej kuli to ${BALL_TEXT} m³)? Wpisz liczbę sąsiadów.`,
  input: { type: 'number', min: 0, max: 30, step: 0.1, unit: 'sąsiadów' },
  hints: [
    'Liczba sąsiadów zależy od tego, jak gęsto leżą przycięcia, a nie tylko od wielkości kuli.',
    'Kula zajmuje niewielką część Warsztatu; sąsiadów będzie tyle, ile zmieści się w niej przy tej gęstości.',
    `sąsiedzi = gęstość × objętość kuli = ${fmtFixed(FOCUS.dens, 3)} × ${fmtFixed(FOCUS.vol, 2)} = ${fmtFixed(FOCUS.chance, 2)}.`,
  ],
  explanation: `Przy czystym przypadku sąsiadów w kuli jest tyle, ile przypada na jej objętość: gęstość × objętość kuli. Gęstość to ${fmtFixed(FOCUS.dens, 3)} przycięcia na m³, więc kula ${fmtNum(R_FOCUS)} m (${BALL_TEXT} m³) zawiera średnio ${fmtFixed(FOCUS.chance, 2)} sąsiada. Funkcja K dzieli liczbę sąsiadów przez gęstość, więc przy przypadku wychodzi z niej sama objętość kuli.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const truthText = `${fmtFixed(FOCUS.chance, 2)} sąsiada (gęstość × objętość kuli)`;
    if (Math.abs(a - FOCUS.chance) <= 0.35) return { truthText, verdict: 'trafione', comment: 'Tak: kula jest mała wobec Warsztatu, więc przypadek daje w niej jednego, najwyżej dwóch sąsiadów.' };
    if (Math.abs(a - BALL_1) <= 0.4) return { truthText, verdict: 'daleko', comment: `To objętość kuli w m³ (${BALL_TEXT}), a nie liczba sąsiadów. Liczbę sąsiadów dostajemy, mnożąc objętość przez gęstość (przycięć na m³).` };
    if (Math.abs(a - FOCUS.dens) <= 0.15) return { truthText, verdict: 'daleko', comment: `To gęstość (przycięć na m³). Trzeba ją jeszcze pomnożyć przez objętość kuli (${BALL_TEXT} m³).` };
    if (Math.abs(a - FOCUS.chance) <= 0.9) return { truthText, verdict: 'blisko', comment: 'Dobry kierunek: gęstość razy objętość kuli. Rachunek wyszedł trochę inaczej.' };
    return { truthText, verdict: 'daleko', comment: 'Przy czystym przypadku sąsiadów w małej kuli jest niewielu: tyle, ile przypada na jej objętość przy tej gęstości.' };
  },
  samples: { correct: rd(FOCUS.chance, 1), wrong: rd(BALL_1, 1) },
};

export const PREDICT_RANGE = '8.H3-p-zakres';
const STEP_R = RADII[1] - RADII[0];
/** Ile przycięć leży w północnej połowie Warsztatu (z poniżej środka bryły; dane stałe). */
export const NORTH_COUNT = POINTS.filter((p) => p[2] < NORTH_SPLIT).length;
/** Przy ilu promieniach krzywa danych leży nad zerem (dane stałe). */
const ABOVE_ZERO = DATA_CURVE.filter((v) => v > 0).length;
const predictRange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RANGE,
  title: 'Gdzie krzywa wyjdzie nad pas?',
  prompt: `Zaznacz zakres promieni (od … do …), przy których krzywa danych wyjdzie nad pas przypadku. Pas zbudujemy z ${fmtInt(ENVELOPE_SIMS)} losowych rozsiań ${fmtInt(N)} punktów w tej samej bryle.`,
  input: { type: 'range', min: RADII[0], max: R_MAX, step: STEP_R, unit: 'm', format: (v) => `${fmtNum(v, 2)} m` },
  hints: [
    'Pas przypadku ma przy każdym promieniu kilkadziesiąt centymetrów szerokości. Pytanie, przy jakich promieniach dane go przekraczają.',
    `Skupiska przy stołach mają rozmiar rzędu ${fmtNum(R_FOCUS)} m, a stoły dzieli kilka metrów; kula o dużym promieniu łapie już kilka skupisk naraz.`,
    'Krzywa jest wysoko przy małych i średnich promieniach, a przy dużych opada do zera i pod nie; pas ma wszędzie kilkadziesiąt centymetrów szerokości.',
  ],
  explanation: 'Koperta ma te same ściany i tyle samo punktów co dane, więc pokazuje, jak wysoko sięga sam przypadek przy każdym promieniu. Dane wychodzą nad pas przy małych i średnich promieniach, a przy dużych wracają do pasa: skupianie jest lokalne, nie dotyczy skali całej sali.',
  reveal: (answer, state) => {
    const ext = (state as CardState<Data, Envelope>).extra;
    const run = ext ? readCurve(DATA_CURVE, ext).mainRun : null;
    const pair = Array.isArray(answer) ? [...answer].sort((x, y) => x - y) : [NaN, NaN];
    if (!run) return { truthText: 'żaden promień', verdict: 'daleko', comment: 'W tym losowaniu krzywa nie wyszła nad pas przy żadnym promieniu.' };
    const truthText = `od ${fmtNum(run[0], 2)} do ${fmtNum(run[1], 2)} m`;
    const ea = Math.abs(pair[0] - run[0]);
    const eb = Math.abs(pair[1] - run[1]);
    if (ea <= STEP_R + 1e-9 && eb <= STEP_R + 1e-9) return { truthText, verdict: 'trafione', comment: 'Tak: nad pasem są małe i średnie promienie; od pewnej odległości krzywa wraca do pasa.' };
    if (pair[1] >= R_MAX - STEP_R - 1e-9 && eb > STEP_R) return { truthText, verdict: 'daleko', comment: 'To odpowiedź „przy wszystkich promieniach — przecież są skupiska”. Skupiska są, ale mają skalę stołów: przy dużych promieniach kula łapie wiele skupisk i niczym się nie wyróżnia od przypadku.' };
    if (pair[1] - pair[0] <= STEP_R + 1e-9 && pair[1] < run[1] - STEP_R) return { truthText, verdict: 'daleko', comment: 'To zakres „tylko przy najmniejszym promieniu”. Skupianie nie kończy się na najbliższych sąsiadach: krzywa trzyma się nad pasem dopóki kula obejmuje jedno skupisko.' };
    if (ea <= 2 * STEP_R + 1e-9 && eb <= 2 * STEP_R + 1e-9) return { truthText, verdict: 'blisko', comment: 'Dobry kierunek; skraj zakresu wypadł trochę inaczej. Zakres nad pasem czyta się z wykresu przy każdym promieniu osobno.' };
    return { truthText, verdict: 'daleko', comment: 'Zakres nad pasem zależy od tego, jak wysoko sięga przypadek przy każdym promieniu — to pokaże wykres.' };
  },
  samples: { correct: [RADII[0], 1.75], wrong: [RADII[0], R_MAX] },
};

// ───────────────────────────── świat bez efektu (jeden przekrój koperty) ─────────────────────────────

const nullDist: ContinuousNull = {
  kind: 'continuous',
  name: () => `L(1) − 1 z ${fmtInt(SIM_RESAMPLES)} rozsiań w tej samej bryle`,
  short: () => 'rozsiania w bryle',
  axisTitle: 'L(1) − 1 [m]',
  statLabel: 'L − r',
  tails: 'greater',
  digits: 2,
  showFrom: 'przekroj',
  domain: () => [-0.3, 0.8],
  pdf: () => 0,
};

// ───────────────────────────── kroki ─────────────────────────────

const ex = EXAMPLE_EVENT;
const steps: Array<CardStep<Data, Envelope>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: () => {
      const ys = POINTS.map((p) => p[1]);
      return `W Warsztacie (${dims()} = ${fmtInt(VOLUME)} m³) zapisano w ciągu dnia ${fmtCount(N, 'przycięcie', 'przycięcia', 'przycięć')} obrazu z pozycją gracza. Każda niebieska kulka to jedno przycięcie, a cienki słupek łączy ją z podłogą, żeby było widać wysokość (od ${fmtNum(Math.min(...ys), 1)} do ${fmtNum(Math.max(...ys), 1)} m). Szare prostokąty to cztery stoły z interaktywnymi obiektami. Odruchowy odczyt (szary): [[test najbliższego sąsiada]] z lekcji 8.H2 mówi „skupione”: średnia odległość do najbliższego sąsiada to ${fmtFixed(NN_DATA, 3)} m, w symulacji w tej samej bryle ${fmtFixed(nnSimMean(), 3)} m, więc R względem symulacji = ${fmtFixed(NN_DATA, 3)} / ${fmtFixed(nnSimMean(), 3)} = ${fmtFixed(R_SIM, 2)}.`;
    },
    why: () => `Najbliższy sąsiad patrzy tylko na jedną, najmniejszą skalę (ok. ${fmtNum(NN_DATA, 1)} m): mówi „skupione”, ale nie mówi, w jakiej skali. Zespół wydajności pyta właśnie o skalę: czy przycięcia zbijają się wokół pojedynczych stołów (ok. ${fmtNum(R_FOCUS)} m), czy cała północna połowa sali jest „cięższa” (kilka metrów)? Od tego zależy poprawka: optymalizacja jednego obiektu albo całej sceny. Potrzebna miara z promieniem jako suwakiem, czyli osobna liczba dla każdej skali.`,
    formulas: () => [formula(term('R względem symulacji', rd(NN_DATA, 3) / rd(nnSimMean(), 3), 2), [term('średnia odległość z danych [m]', NN_DATA, 3), '/', term('średnia z rozsiań [m]', nnSimMean(), 3)])],
    caption: 'Niebieskie kulki — przycięcia; szare prostokąty — stoły (tylko orientacja).',
  },
  {
    id: 'kula',
    stage: 'miara',
    title: 'Sąsiedzi w kuli',
    predict: predictChance,
    controls: ['r'],
    what: (c) => {
      const r = rOf(c);
      const ch = chain(r);
      const nb = neighboursIn(POINTS, ex, r).length;
      const out = outsideShare(POINTS[ex], r);
      const w = WEIGHT;
      const dd = w.delta.map((v) => fmtNum(v, 1));
      const sd = SIDE.map((v) => fmtInt(v));
      const parts = [0, 1, 2].map((k) => fmtNum(SIDE[k] - w.delta[k], 1));
      const outText = out > 0 ? `ta kula wystaje poza bryłę w ${fmtPct(out)} swojej objętości (przerywany obrys)` : 'ta kula mieści się jeszcze w całości w Warsztacie, ale przy większym promieniu (suwak) zacznie wystawać';
      const first = `Wybieramy przycięcie nr ${fmtInt(ex + 1)} (przy stole) i rysujemy wokół niego kulę o promieniu r = ${fmtNum(r, 2)} m (suwak „promień r”). Sąsiedzi w środku świecą na pomarańczowo: jest ich ${fmtInt(nb)}. To samo robimy dla każdego przycięcia; po uśrednieniu (z wagami brzegowymi, o nich niżej) na jedno przycięcie przypada ${fmtFixed(ch.avg, 2)} sąsiada.`;
      const second = `Kula przy ścianie wystaje poza Warsztat, a za ścianą nie ma kto być sąsiadem; ${outText}. Bez poprawki ściany zaniżałyby liczbę sąsiadów, więc pary liczymy z wagami ([[poprawka brzegowa]], edge correction). Poprawka przesunięciowa patrzy na każdą parę osobno. Pyta: gdyby parę o takim samym przesunięciu położyć w losowym miejscu Warsztatu, jak często oba jej końce zmieściłyby się w środku? Ta część to część wspólna Warsztatu i jego kopii przesuniętej o wektor między przycięciami, podzielona przez objętość Warsztatu. Waga to odwrotność: waga = objętość Warsztatu / część wspólna. Im dłuższe przesunięcie, tym rzadziej para się mieści i tym większa waga, nawet gdy ta konkretna kula leży z dala od ścian. Przykład: przycięcie nr ${fmtInt(ex + 1)} i jego najdalszy sąsiad w kuli ${fmtNum(R_FOCUS)} m, nr ${fmtInt(farthestInBall + 1)}, różnią się o ${dd[0]}, ${dd[1]} i ${dd[2]} m, więc część wspólna = (${sd[0]} − ${dd[0]}) × (${sd[1]} − ${dd[1]}) × (${sd[2]} − ${dd[2]}) = ${parts[0]} × ${parts[1]} × ${parts[2]} = ${fmtFixed(rd(w.overlap, 1), 1)} m³, a waga = ${fmtInt(VOLUME)} / ${fmtFixed(rd(w.overlap, 1), 1)} = ${fmtFixed(rd(VOLUME / rd(w.overlap, 1), 2), 2)}.`;
      const third = `Średnia liczba sąsiadów = suma wag uporządkowanych par / liczba przycięć = ${fmtFixed(ch.sumW, 2)} / ${fmtInt(N)} = ${fmtFixed(ch.avg, 2)} (każda para liczy się dwa razy, raz dla każdego końca). Gęstość pozostałych przycięć = (liczba przycięć − 1) / objętość = ${fmtInt(N - 1)} / ${fmtInt(VOLUME)} = ${fmtFixed(ch.dens, 3)} na m³. [[funkcja K Ripleya]] (Ripley's K function) to średnia liczba sąsiadów w kuli podzielona przez gęstość: K(r) = ${fmtFixed(ch.avg, 2)} / ${fmtFixed(ch.dens, 3)} = ${fmtFixed(ch.K, 2)} m³. Przy czystym przypadku K(r) to po prostu objętość kuli = ${fmtFixed(ch.ball, 3)} × r × r × r = ${fmtFixed(ch.ball, 3)} × ${fmtNum(r, 2)} × ${fmtNum(r, 2)} × ${fmtNum(r, 2)} = ${fmtFixed(ch.vol, 2)} m³, czyli ${fmtFixed(ch.dens, 3)} × ${fmtFixed(ch.vol, 2)} = ${fmtFixed(ch.chance, 2)} sąsiada na przycięcie.`;
      return `${first}\n\n${second}\n\n${third}`;
    },
    why: 'Zamiast jednego, najbliższego sąsiada liczymy towarzystwo w każdej skali: im większa kula, tym więcej sąsiadów, więc samo „dużo sąsiadów” nic nie znaczy. Znaczy dopiero porównanie z przypadkiem w tej samej skali, a przy przypadku K(r) jest po prostu objętością kuli. Ta różnica jest miarą — w następnym kroku sprowadzimy ją do metrów.',
    formulas: ballFormulas,
    animate: {
      duration: 3.5,
      lead: `Wokół przycięcia nr ${fmtInt(ex + 1)} rośnie kula; sąsiedzi w środku zapalają się na pomarańczowo.`,
      frame: (prev, next, t) => {
        const r = rOf(next) * ease(t);
        return sceneOf(prev, { ...look(next), sphere: r });
      },
    },
    caption: SPHERE_CAPTION,
  },
  {
    id: 'prostowanie',
    stage: 'miara',
    title: 'Prostowanie: L(r) − r',
    what: () => {
      const ch = FOCUS;
      const lo = DATA_ROWS[0];
      const last = DATA_ROWS[DATA_ROWS.length - 1];
      const peak = readCurve(DATA_CURVE, { lower: RADII.map(() => -Infinity), upper: RADII.map(() => Infinity) });
      return `Ten sam rachunek robimy dla każdego z ${fmtCount(RADII.length, 'promienia', 'promieni', 'promieni')}: od ${fmtNum(RADII[0], 2)} do ${fmtNum(R_MAX)} m co ${fmtNum(RADII[1] - RADII[0], 2)} m. Żeby porównanie z przypadkiem było czytelne, przeliczamy K na [[funkcja L|funkcję L]] (L function): L(r) = pierwiastek sześcienny z (K(r) / ${fmtFixed(ch.ball, 3)}). Przy czystym przypadku K(r) = ${fmtFixed(ch.ball, 3)} × r × r × r, więc L(r) = r — rysujemy więc L(r) − r: zero (linia przerywana) to przypadek, nad zerem skupianie, pod zerem odstępy, wszystko w metrach. Dla r = ${fmtNum(R_FOCUS)} m: K / objętość kuli = ${fmtFixed(ch.K, 2)} / ${fmtFixed(ch.ball, 3)} = ${fmtFixed(ch.ratio, 3)}, L = pierwiastek sześcienny z ${fmtFixed(ch.ratio, 3)} = ${fmtFixed(ch.L, 3)}, L − r = ${fmtFixed(ch.L, 3)} − ${fmtNum(R_FOCUS, 2)} = ${fmtFixed(ch.lmr, 3)} m, czyli ok. ${fmtFixed(ch.lmr, 2)} m. Krzywa rysuje się punkt po punkcie: przy r = ${fmtNum(lo.r, 2)} m jest ${fmtFixed(lo.lMinusR, 2)} m, szczyt ${fmtFixed(peak.peakValue, 2)} m przy r = ${fmtNum(peak.peakR, 2)} m, przy r = ${fmtNum(last.r)} m już ${fmtFixed(last.lMinusR, 2)} m (pod zerem).`;
    },
    why: () => `Na tej skali czytamy wprost: nad zerem skupianie, pod zerem odstępy, w metrach, a nie w m³, których nikt nie czuje. Krzywa leży nad zerem przy ${fmtInt(ABOVE_ZERO)} z ${fmtInt(RADII.length)} promieni, ale nie wiemy jeszcze, ile z tego to skupianie, a ile zwykły szum losowania. To pokaże krok ${fmtInt(stepNo('koperta'))}.`,
    formulas: lFormulas,
    animate: {
      duration: 4.5,
      lead: 'Warsztat gaśnie, a na jego miejscu rysuje się krzywa: punkt po punkcie, od najmniejszego promienia.',
      frame: (prev, next, t) => {
        const lk = look(next);
        return sceneOf(prev, { ...lk, zone: 1 - phase(t, 0, 0.25), sphere: look(prev).sphere, chart: phase(t, 0.2, 0.35), reveal: RADII.length * phase(t, 0.3, 1) });
      },
    },
    caption: 'Niebieska krzywa — L(r) − r z danych; linia przerywana — zero, czyli przypadek.',
  },
  {
    id: 'koperta',
    stage: 'swiat',
    title: 'Świat bez efektu: koperta',
    predict: predictRange,
    what: () =>
      `Sprawdzamy, co zrobiłby sam przypadek. ${fmtInt(ENVELOPE_SIMS)} razy rozsiewamy ${fmtInt(N)} punktów losowo w tej samej bryle Warsztatu (te same ściany, ta sama liczba punktów) i dla każdego rozsiania liczymy L(r) − r dokładnie tak jak dla danych: to cienkie szare krzywe. Przy każdym promieniu bierzemy najmniejszą i największą z ${fmtInt(ENVELOPE_SIMS)} wartości. Pas między nimi to [[koperta Monte Carlo]] (simulation envelope), policzona [[metoda monte carlo|metodą Monte Carlo]]. Krzywa danych poza pasem oznacza promień, przy którym dane różnią się od losowania.`,
    why: 'Koperta ma te same ściany i tyle samo punktów co dane, więc porównanie jest uczciwe bez żadnych wzorów. W następnym kroku odczytamy z niej skalę.',
    formulas: () => [],
    apply: (c) => drawEnvelope(N, ENVELOPE_SIMS, c.env.rng(STREAM_ENVELOPE)),
    animate: {
      duration: 5,
      lead: 'Rozsiewamy punkty losowo w tej samej bryle i dokładamy kolejne szare krzywe; potem z całej chmury powstaje pas.',
      frame: (prev, next, t) => {
        const env = next.extra;
        if (!env) return sceneOf(prev, look(prev));
        return sceneOf(prev, { ...look(next), env, sims: Math.max(1, Math.round(env.curves.length * phase(t, 0, 0.8))), band: phase(t, 0.75, 0.95), marks: false });
      },
    },
    caption: 'Szare krzywe — rozsiania; niebieski pas — koperta; pomarańczowe punkty — dane nad kopertą.',
  },
  {
    id: 'odczyt',
    stage: 'efekt',
    title: 'Odczyt skali',
    what: (c) => {
      const r = readOf(c)!;
      const inside = insideRadii(c);
      const gap = fmtNum(minTableGap, 1);
      const pod = r.below.length > 0 ? ` Pod pasem przy dużym promieniu (${zakres(r.belowRuns)}) to druga strona skupiania: prawie wszystkie przycięcia siedzą w skupiskach przy stołach oddalonych o ${gap} m i więcej, a między nimi jest pusto. Liczba wszystkich par jest stała, więc nadwyżkę par bliskich „spłaca” niedobór par na odległość kilku metrów. To nie dowód, że przycięcia się odpychają, ale też nie przypadek.` : '';
      const main = r.mainRun ? ` Zakres wyjścia nad pas sięga do ${fmtNum(r.mainRun[1], 2)} m, a najbliższe stoły dzieli ${gap} m: to skala pojedynczych stołów, nie całej sali.` : '';
      return `Nad kopertą: ${zakres(r.aboveRuns)}. W kopercie: ${zakres(runsOf(inside))}. Pod kopertą: ${zakres(r.belowRuns)}.${pod} Szczyt krzywej to ${fmtFixed(r.peakValue, 2)} m przy r = ${fmtNum(r.peakR, 2)} m.${main} Wielkość efektu przy r = ${fmtNum(R_FOCUS)} m: przeciętne przycięcie ma ${fmtFixed(FOCUS.avg, 2)} sąsiada zamiast ${fmtFixed(FOCUS.chance, 2)} przy przypadku. Stosunek = ${fmtFixed(FOCUS.avg, 2)} / ${fmtFixed(FOCUS.chance, 2)} = ${fmtNum(rd(FOCUS.avg / FOCUS.chance, 1), 1)}: tyle razy więcej sąsiadów niż przy przypadku.`;
    },
    why: 'Skalę mówi zakres promieni, przy których krzywa wychodzi nad pas, a nie sam szczyt (pułapka 2). Każdy promień warto zapytać, czy wybraliśmy go przed policzeniem krzywej: inaczej to kolejny test (pułapka 1).',
    formulas: () => [formula(term('stosunek do przypadku', rd(FOCUS.avg / FOCUS.chance, 1), 1), [term('sąsiedzi w kuli 1 m w danych', FOCUS.avg, 2), '/', term('sąsiedzi przy przypadku', FOCUS.chance, 2)])],
    emphasize: () => ['krzywa', 'koperta'],
  },
  {
    id: 'przekroj',
    stage: 'symulacja',
    title: 'Jeden promień pod lupą',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Koperta to pas z histogramów, po jednym dla każdego promienia, ściśnięty do wartości najmniejszej i największej. Jeden z nich możemy obejrzeć w całości: dla r = ${fmtNum(R_FOCUS)} m (przerywany znacznik na wykresie) rozsiewamy punkty ${fmtInt(sim.values.length)} razy i za każdym razem liczymy L(1) − 1 (dolny pas). Dane dają ${fmtFixed(sim.observed, 2)} m; co najmniej tyle wyszło w ${fmtInt(sim.extreme)} z ${fmtCount(sim.values.length, 'rozsiania', 'rozsiań', 'rozsiań')}, więc wartość p = (rozsiania co najmniej tak skrajne + 1) / (rozsiania + 1) = ${fmtInt(sim.extreme + 1)} / ${fmtInt(sim.values.length + 1)} = ${fmtFixed(sim.pValue, 3)}. To test przy jednym, z góry wybranym promieniu. Gdy patrzymy na ${fmtCount(RADII.length, 'promień', 'promienie', 'promieni')} naraz, szansa, że któryś wyjdzie poza pas przypadkiem, jest wielokrotnie większa niż przy jednym (pułapka 1).`;
    },
    why: (c) => {
      const sim = c.sim;
      if (!sim) return '';
      let hi = -Infinity;
      let lo = Infinity;
      for (const v of sim.values) {
        if (v > hi) hi = v;
        if (v < lo) lo = v;
      }
      return `Przy r = ${fmtNum(R_FOCUS)} m rozsiania dały L − r od ${fmtFixed(lo, 2)} do ${fmtFixed(hi, 2)} m, a dane ${fmtFixed(sim.observed, 2)} m leżą daleko za ich końcem. Koperta robi z takiej chmury pas i zgadza się z tym histogramem: nad pasem znaczy „rzadkie przy przypadku”. Wartość p mówi o jednym promieniu; skala wymaga całej krzywej.`;
    },
    formulas: simPFormula,
    emphasize: () => ['przekroj', 'symulacja'],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia', why: 'Krzywa i koperta są uczciwe tylko wtedy, gdy założenia stoją. Co je psuje, pokazują pułapki i zadanie 3.' },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const r = readOf(c)!;
      const inside = insideRadii(c);
      const hi = r.mainRun ? r.mainRun[1] : NaN;
      const far = Number.isFinite(hi) ? inside.filter((x) => x > hi) : [];
      const farText = far.length > 0 ? `w skali kilku metrów (${zakres(runsOf(far))}) krzywa mieści się w kopercie: nie widać sygnału, że cała północna połowa jest „cięższa”. To brak dowodu, nie dowód braku: umiarkowaną przewagę połowy krzywa zwykle przeocza (zadanie 3); wprost: w północnej połowie ${verbFor(NORTH_COUNT, 'leży', 'leżą', 'leży')} ${fmtInt(NORTH_COUNT)} z ${fmtCountCase(N, 'przycięcia', 'przycięć')}` : 'w większej skali krzywa nie daje już rozstrzygnięcia';
      const lead = r.mainRun ? `Przycięcia skupiają się w skali do ok. ${fmtNum(hi, 2)} m, czyli wokół pojedynczych stołów; ${farText}.` : 'W tym losowaniu nie widać skupiania w żadnej skali.';
      return `${lead} Wielkość efektu: przy r = ${fmtNum(R_FOCUS)} m przeciętne przycięcie ma ${fmtFixed(FOCUS.avg, 2)} sąsiada zamiast ${fmtFixed(FOCUS.chance, 2)}, czyli ${krotnie(FOCUS.avg / FOCUS.chance)} więcej. Decyzja: optymalizować obiekty na stołach, nie całą scenę. Test mówi o skali, nie o przyczynie: skupiska mogą być jedną sesją — to pytanie o [[jednostka analizy|jednostkę analizy]] (zob. 0.3)${far.length > 0 ? '' : ' — a brak sygnału w dużej skali to brak dowodu, nie dowód braku'}.`;
    },
    why: (c) => {
      const run = readOf(c)?.mainRun;
      return `Odpowiedź łączy skalę (${run ? `do ok. ${fmtNum(run[1], 2)} m` : 'brak sygnału'}), siłę (kilka razy więcej sąsiadów niż przy przypadku) i decyzję, a uczciwie mówi, czego krzywa nie rozstrzyga.`;
    },
    formulas: (c) => [...simPFormula(c)],
    emphasize: () => ['krzywa', 'koperta'],
  },
];

const params: ParamDef[] = [{ id: 'r', label: 'promień r [m]', kind: 'slider', default: R_FOCUS, min: RADII[0], max: R_MAX, step: RADII[1] - RADII[0], format: (v) => fmtNum(v, 2) }];

export default buildTestCard<Data, Envelope>({
  id: '8.H3',
  title: 'Przycięcia przy stołach — do jakiej odległości się skupiają?',
  cardName: 'funkcja K Ripleya',
  level: 'pogłębienie',
  requires: ['8.H2', '3.6'],
  defaultSeed: DEFAULT_SEED_H3,
  question: `W Warsztacie (${dims()} m) zapisano w ciągu dnia **${fmtCount(N, 'przycięcie', 'przycięcia', 'przycięć')}** obrazu z pozycją gracza. [[test najbliższego sąsiada|Test najbliższego sąsiada]] (8.H2) mówi „skupione” (R względem symulacji ${fmtFixed(R_SIM, 2)}). Zespół wydajności chce wiedzieć, w jakiej skali: czy przycięcia zbijają się wokół pojedynczych stołów z interaktywnymi obiektami (ok. ${fmtNum(R_FOCUS)} m), czy cała północna połowa sali jest „cięższa” (kilka metrów)? Od tego zależy poprawka: optymalizacja jednego obiektu albo całej sceny.`,
  data: () => lessonData(),
  test: ripleyTest,
  params,
  card: {
    pytanie: 'w jakiej skali?',
    dane: () => `${fmtInt(N)} przycięć, ${fmtInt(VOLUME)} m³`,
    miara: { value: (c) => `L − r = ${fmtFixed(c.result.statistic, 2)} (${fmtNum(R_FOCUS)} m)`, at: 'prostowanie' },
    swiat: { value: () => `koperta, ${fmtInt(ENVELOPE_SIMS)} rozsiań`, at: 'koperta' },
    p: { value: (c) => (c.sim ? `p ≈ ${fmtP(c.sim.pValue)}, r = ${fmtNum(R_FOCUS)} m` : '…'), at: 'przekroj' },
    efekt: { value: () => `${fmtFixed(FOCUS.avg, 2)} zamiast ${fmtFixed(FOCUS.chance, 2)}`, at: 'odczyt' },
    symulacja: { value: (c) => (c.sim ? `${fmtInt(c.sim.values.length)} rozsiań` : '…'), at: 'przekroj' },
  },
  nullDist,
  simulation: {
    kind: 'permutation',
    name: 'rozsiania w bryle Warsztatu',
    resamples: SIM_RESAMPLES,
    draw: drawPerData((d: Data) => lAtFocusDraw(d.points.length)),
    observed: (_d, r) => r.statistic,
    tails: 'greater',
    axis: { domain: [-0.3, 0.8], title: 'L(1) − 1 z rozsiania [m]' },
    lead: 'Rozsiewamy punkty losowo w tej samej bryle i liczymy L(1) − 1 od nowa — patrz, jak rośnie histogram i gdzie leżą dane.',
    unit: ['rozsianie', 'rozsiania', 'rozsiań'],
  },
  assumptions: [
    { short: 'stała intensywność', text: 'w całej bryle jedna stała intensywność — nierówny ruch (np. więcej graczy w północnej połowie) też udaje skupianie, zwłaszcza w dużej skali (zadanie 3);' },
    { short: 'zdarzenia niezależne', text: 'przycięcia są niezależne — kopie jednego zapisu albo kilka przycięć jednej sesji udają skupisko (zob. 8.H2, zadanie 3);' },
    { short: 'promienie z góry', text: 'promienie wybrane przed policzeniem krzywej — każdy promień obejrzany po fakcie to kolejny test (pułapka 1).' },
  ],
  steps,
  scene: (c) => sceneOf(c, look(c)),
  caption: 'Lewa kolumna — Warsztat, potem wykres L(r) − r; dolny pas — przekrój przy jednym promieniu.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

