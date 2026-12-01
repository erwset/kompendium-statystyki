/**
 * LEKCJA 3.14 „Rozkład Weibulla” — odejścia nowych użytkowników, ryzyko zmienne w czasie, krzywa przetrwania.
 *
 * Układ plików: model.ts (stałe, losowanie, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + pula liczb z generatora (v) + kształt i mediana tej fazy (suwaki w kroku 3, poza nim wartości z pytania).
 * Czasy odejścia, tablica trwania, siatka, słupki — wszystko liczone z puli v. Liczby ze wzoru: bez dopisku;
 * liczby z losowania z dopiskiem „w tym losowaniu”.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  C_NEW,
  C_OLD,
  DAYS,
  DAY_OLD,
  DAY_Q,
  DEFAULT_SEED,
  E_Q,
  G_NEW,
  G_OLD,
  GOGLE,
  H1,
  H10,
  HAZ_DAYS,
  H_CONST,
  KEEP1,
  KEEP_Q,
  MEAN_MULT,
  MEAN_SHOWN,
  MEDIAN0,
  MEDIAN_SLIDER,
  N0,
  NEXT,
  N_Q,
  N_Q_EXP,
  P_END,
  P_OLD,
  P_OLD_NEXT,
  P_Q_EXP,
  P_Q,
  SHAPE0,
  SHAPE_EXP,
  SHAPE_SLIDER,
  STEP_ORDER,
  STREAM_MAIN,
  drawPool,
  hazard,
  lifeOf,
  meanOfTimes,
  round,
  shapeFrom,
  stepNo,
  surv,
  timesOf,
  trendOf,
  type Life,
  type StepId,
} from './model';
import { type Look, type Mark, SURV_X, dni, dniach, hazTop, osob, osobGen, p3, p4, pct1, sceneOf, term } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  pool: Float64Array;
  shape: number;
  median: number;
}

export const PREDICT_Q = '3.14-p-miesiac';
export const PREDICT_OLD = '3.14-p-wiek';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const sliderShape = (env: Env): number => round(clamp(num(env.params.ksztalt, SHAPE0), SHAPE_SLIDER.min, SHAPE_SLIDER.max), 2);
export const sliderMedian = (env: Env): number => Math.round(clamp(num(env.params.mediana, MEDIAN0), MEDIAN_SLIDER.min, MEDIAN_SLIDER.max));

function setup(env: Env): State {
  return { phase: 'pytanie', pool: drawPool(env, N0, STREAM_MAIN), shape: SHAPE_EXP, median: MEDIAN0 };
}

const timesOfState = (s: State): Float64Array => timesOf(s.pool, s.shape, s.median);
export const lifeOfState = (s: State): Life => lifeOf(timesOfState(s));
const krok = (id: StepId): string => fmtInt(stepNo(id));
const hazMax = (shape: number, median: number): number => Math.max(...Array.from({ length: HAZ_DAYS }, (_, k) => hazard(k + 1, shape, median)));

// ───────────────────────────── obraz ─────────────────────────────

/** Dzień pokazany na siatce w stanie spoczynkowym każdej fazy. */
const GRID_DAY: Record<Phase, number> = { pytanie: 0, maszyna: DAYS, ryzyko: MEDIAN0, rodzina: DAY_OLD, odpowiedz: DAY_Q, wiek: DAY_OLD, ksztalt: DAY_OLD };

const LEGEND_EARLY = 'niebieski: są · szary: już odeszli · pod siatką: odsetek obecnych · po prawej: ryzyko dnia';
const LEGEND_PLAIN = 'niebieski: są · szary: już odeszli · pod siatką: krzywa przetrwania · po prawej: ryzyko dnia';

function marksOf(s: State): Mark[] {
  const f = (t: number): number => surv(t, s.shape, s.median);
  switch (s.phase) {
    case 'rodzina':
      return [{ key: 'mediana', day: s.median, text: `mediana ${dni(s.median)}`, row: 0, y: 0.5 }];
    case 'odpowiedz':
      return [
        { key: 'dzien30', day: DAY_Q, text: `dzień ${fmtInt(DAY_Q)}: ${pct1(P_Q)}`, row: 0, tag: 'dzien30' },
        { key: 'mediana', day: MEDIAN0, text: `mediana ${dni(MEDIAN0)}`, row: 1, y: 0.5 },
      ];
    case 'wiek':
      return [
        { key: 'dzien40', day: DAY_OLD, text: `dzień ${fmtInt(DAY_OLD)}: ${pct1(P_OLD)}`, row: 0 },
        { key: 'dzien50', day: DAY_OLD + NEXT, text: `dzień ${fmtInt(DAY_OLD + NEXT)}: ${pct1(P_OLD_NEXT)}`, row: 1, y: f(DAY_OLD + NEXT) },
      ];
    case 'ksztalt':
      return [
        { key: 'dzien40', day: DAY_OLD, text: `${dni(DAY_OLD)}: ${pct1(surv(DAY_OLD, SHAPE0, MEDIAN0))}`, row: 0 },
        { key: 'mediana', day: MEDIAN0, text: `${dni(MEDIAN0)}: ${pct1(0.5)}`, row: 1, y: 0.5 },
      ];
    default:
      return [];
  }
}

/** Obraz fazy; `day` i `hot` — dzień na siatce i klocki świecące (animacja), `upTo` — do którego dnia schodki i słupki z danych. */
function look(s: State, day: number = GRID_DAY[s.phase], hot: [number, number] | null = s.phase === 'wiek' ? [DAY_OLD, DAY_OLD + NEXT] : null, upTo: number = s.phase === 'pytanie' ? 0 : DAYS): Look {
  const times = timesOfState(s);
  const life = lifeOf(times);
  const ph = s.phase;
  const model = ph !== 'pytanie' && ph !== 'ryzyko';
  const f = (t: number): number => surv(t, s.shape, s.median);
  const left = life.remain[day];
  const base = { grid: { times, day, hot }, haz: { times, upTo, model: model ? (d: number) => hazard(d, s.shape, s.median) : null, top: hazTop(hazMax(s.shape, s.median)), marks: ph === 'ryzyko' ? [{ day: 1, text: 'dzień 1' }, { day: MEDIAN0, text: `dzień ${fmtInt(MEDIAN0)}` }] : [] } };
  const surv_ = { ...SURV_X, times, upTo, dataOpacity: ph === 'pytanie' ? 0 : 1, model: model ? f : null, ref: ph === 'odpowiedz' || ph === 'wiek' || ph === 'ksztalt' ? (t: number) => surv(t, SHAPE_EXP, s.median) : null, marks: marksOf(s) };
  const title = day === 0 ? `Dzień 0: ${fmtInt(N0)} nowych użytkowników` : `Dzień ${fmtInt(day)}: zostało ${fmtInt(left)} z ${fmtInt(life.n)}`;
  switch (ph) {
    case 'pytanie':
      return { ...base, surv: surv_, title, legend: LEGEND_EARLY, caption: 'Wszyscy użytkownicy są jeszcze na miejscu. Odejścia pojawią się w pierwszym kroku.' };
    case 'maszyna':
      return { ...base, surv: surv_, title, legend: 'niebieski: są · pomarańczowy: odchodzą w tym dniu · szary: już odeszli', caption: 'Siatka: po jednym klocku na osobę. Krzywa: odsetek obecnych. Słupki: ryzyko odejścia w danym dniu.' };
    case 'ryzyko':
      return { ...base, surv: surv_, title, legend: LEGEND_EARLY, caption: 'Słupki po prawej: jaki ułamek obecnych odchodzi w danym dniu. Na początku jest ich dużo, potem coraz mniej.' };
    case 'wiek':
      return {
        ...base,
        surv: surv_,
        title: `Dzień ${fmtInt(DAY_OLD)}: zostało ${fmtInt(left)}, do dnia ${fmtInt(DAY_OLD + NEXT)} odejdzie ${fmtInt(left - life.remain[DAY_OLD + NEXT])}`,
        legend: `niebieski: zostają · pomarańczowy: odejdą w kolejnych ${fmtInt(NEXT)} dniach · szary: już odeszli`,
        caption: `Pomarańczowe klocki to ci z obecnych w dniu ${fmtInt(DAY_OLD)}, którzy odejdą do dnia ${fmtInt(DAY_OLD + NEXT)}. Linie na krzywej pokazują oba dni.`,
      };
    default:
      return {
        ...base,
        surv: surv_,
        title,
        legend: LEGEND_PLAIN,
        caption: ph === 'rodzina' ? 'Schodki z danych i krzywa modelu. Zmieniaj kształt i medianę.' : 'Schodki z danych, krzywa modelu i przerywana krzywa wykładnicza z tą samą medianą.',
      };
  }
}

function view(s: State): SceneSpec {
  return sceneOf(look(s));
}

// ───────────────────────────── animacja ─────────────────────────────

/** Krok 1: dzień po dniu klocki gasną (w dniu odejścia świecą), schodki i słupki dorastają do bieżącego dnia. */
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const day = Math.min(DAYS - 1, Math.floor(t * DAYS));
  return sceneOf(look(next, day, [day - 1, day], day));
}

// ───────────────────────────── liczby kroków ─────────────────────────────

const REM = (s: State, d: number): number => lifeOfState(s).remain[d];
const dataPct = (n: number, of: number): string => p3(round(n / of, 3));
/** Ten sam ułamek z danych i w procentach: „0,196 (19,6%)”. */
const dataPctBoth = (n: number, of: number): string => `${dataPct(n, of)} (${pct1(round(n / of, 3))})`;

// ───────────────────────────── predykcje ─────────────────────────────

const predictQ: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_Q,
  title: 'ilu zostanie po miesiącu',
  prompt: `Z ${fmtInt(N0)} nowych użytkowników połowa przestaje przychodzić w ciągu ${dni(MEDIAN0)}; kształt krzywej to ${fmtFixed(SHAPE0, 2)} (pierwszego dnia odchodzi wielu, potem coraz mniej).\n\n**Ilu z ${fmtInt(N0)} zostanie po ${dniach(DAY_Q)}?** Wpisz liczbę osób.`,
  input: { type: 'number', min: 0, max: N0, step: 1, unit: 'osób', format: (v) => osob(v) },
  hints: [
    `Użyj wzoru z kroku ${krok('rodzina')}. Rachunek „co ${fmtInt(MEDIAN0)} dni połowa” zakłada stałe ryzyko — a czy tu jest stałe?`,
    `${dni(DAY_Q)} to ${fmtNum(DAY_Q / MEDIAN0)} mediany: ${fmtInt(DAY_Q)} / ${fmtInt(MEDIAN0)} = ${fmtNum(DAY_Q / MEDIAN0)}. Podnieś to do potęgi kształtu ${fmtFixed(SHAPE0, 2)} (to pierwiastek kwadratowy): ${fmtFixed(E_Q, 3)}.`,
    `0,5 do potęgi ((${fmtInt(DAY_Q)} / ${fmtInt(MEDIAN0)}) do potęgi ${fmtFixed(SHAPE0, 2)}) = 0,5 do potęgi ${fmtFixed(E_Q, 3)} = ${p3(round(P_Q, 3))}. ${fmtInt(N0)} × ${p3(round(P_Q, 3))} = ${fmtInt(N_Q)} osób.`,
  ],
  explanation: `Ze wzoru: 0,5 do potęgi ${fmtFixed(E_Q, 3)} = ${p3(round(P_Q, 3))}, czyli ok. ${osob(N_Q)}. Rachunek „co ${fmtInt(MEDIAN0)} dni połowa” daje ${fmtInt(N_Q_EXP)} — tyle zostałoby tylko przy stałym ryzyku.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const rem = REM(s, DAY_Q);
    const truthText = `ze wzoru ${osob(N_Q)}; w tym losowaniu ${osob(rem)}`;
    const data = ` W tym losowaniu zostało ${osob(rem)}.`;
    const dev = g - N_Q;
    if (Math.abs(dev) <= 20) return { truthText, verdict: 'trafione', comment: `Trafione: ${fmtInt(N0)} × ${p3(round(P_Q, 3))} = ${fmtInt(N_Q)}.${data}` };
    if (Math.abs(g - N_Q_EXP) <= 40)
      return {
        truthText,
        verdict: 'daleko',
        comment: `To rachunek zespołu: ${fmtInt(N0)} × 0,5 × 0,5 × 0,5 = ${fmtInt(N_Q_EXP)}. Działa tylko przy stałym ryzyku. Tu ryzyko maleje: kto przetrwał pierwsze dni, odchodzi wolniej, więc zostaje ${krotnie(N_Q / N_Q_EXP)} więcej: ${fmtInt(N_Q)}.${data}`,
      };
    if (Math.abs(dev) <= 70) return { truthText, verdict: 'blisko', comment: `Kierunek dobry, rachunek trochę nieprecyzyjny: 0,5 do potęgi ${fmtFixed(E_Q, 3)} = ${p3(round(P_Q, 3))}, czyli ${fmtInt(N_Q)} osób.${data}` };
    return {
      truthText,
      verdict: 'daleko',
      comment: dev > 0 ? `Za dużo: po ${dniach(DAY_Q)} (to trzy mediany) zostaje ${p3(round(P_Q, 3))} z ${fmtInt(N0)}, czyli ${fmtInt(N_Q)}.${data}` : `Za mało: ryzyko maleje, więc zostaje więcej niż przy stałym ryzyku (${fmtInt(N_Q_EXP)}). Ze wzoru ${fmtInt(N_Q)}.${data}`,
    };
  },
  samples: { correct: N_Q, wrong: N_Q_EXP },
};

/** Szansa odejścia w kolejnych 10 dniach przy stażu 40 dni, policzona z pokazanych liczb (0,2123 / 0,25). */
const C_OLD_PCT = 100 * C_OLD;
const predictOld: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_OLD,
  title: 'kto już został',
  prompt: `U nowych użytkowników połowa odchodzi w ciągu ${dni(MEDIAN0)}. Teraz bierzemy tych, którzy są z nami już ${dni(DAY_OLD)} i nie odeszli.\n\n**Jaki odsetek z nich odejdzie w ciągu kolejnych ${dni(NEXT)}?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 60, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Czy ktoś, kto jest od dawna, odchodzi z tą samą szansą co nowy? Spójrz na słupki ryzyka dnia: w dalszych dniach są niższe niż na początku.',
    `Policz, jaki odsetek nowych zostaje po ${dniach(DAY_OLD)} (wzór z kroku ${krok('rodzina')}: ${p3(P_OLD)}) i po ${dniach(DAY_OLD + NEXT)}. Potem porównaj oba.`,
    `szansa odejścia w kolejnych ${fmtInt(NEXT)} dniach = 1 − pozostali po ${fmtInt(DAY_OLD + NEXT)} dniach / pozostali po ${fmtInt(DAY_OLD)} dniach = 1 − ${p4(round(P_OLD_NEXT, 4))} / ${p3(P_OLD)} = ${p4(round(C_OLD, 4))}, czyli ok. ${fmtFixed(C_OLD_PCT, 1)}%.`,
  ],
  explanation: `Staż zmienia szansę: 1 − ${p4(round(P_OLD_NEXT, 4))} / ${p3(P_OLD)} = ${p4(round(C_OLD, 4))}, czyli ok. ${fmtFixed(C_OLD_PCT, 1)}% wobec ${fmtInt(100 * C_NEW)}% u nowych. Przy stałym ryzyku byłoby znowu ${fmtInt(100 * C_NEW)}%.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Number(answer);
    const life = lifeOfState(s);
    const n40 = life.remain[DAY_OLD];
    const n50 = life.remain[DAY_OLD + NEXT];
    const data = n40 > 0 ? ` W tym losowaniu: z ${osobGen(n40)} obecnych w dniu ${fmtInt(DAY_OLD)} do dnia ${fmtInt(DAY_OLD + NEXT)} odeszło ${fmtInt(n40 - n50)}, czyli ${fmtFixed((100 * (n40 - n50)) / n40, 1)}%.` : '';
    const truthText = `ze wzoru ${fmtFixed(C_OLD_PCT, 1)}%${n40 > 0 ? `; w tym losowaniu ${fmtFixed((100 * (n40 - n50)) / n40, 1)}%` : ''}`;
    if (Math.abs(g - C_OLD_PCT) <= 2.5) return { truthText, verdict: 'trafione', comment: `Trafione: ${fmtFixed(C_OLD_PCT, 1)}%. Ktoś ze stażem ${dni(DAY_OLD)} odchodzi rzadziej niż nowy.${data}` };
    if (Math.abs(g - 100 * C_NEW) <= 6)
      return { truthText, verdict: 'daleko', comment: `${fmtInt(100 * C_NEW)}% to szansa nowego użytkownika. „Jak u nowych” zakłada brak pamięci (lekcja 3.10), a tu ryzyko zależy od wieku: kto przetrwał ${dni(DAY_OLD)}, odchodzi znacznie rzadziej. Ze wzoru ${fmtFixed(C_OLD_PCT, 1)}%.${data}` };
    if (Math.abs(g - C_OLD_PCT) <= 8) return { truthText, verdict: 'blisko', comment: `Dobry kierunek, rachunek niedokładny: 1 − ${p4(round(P_OLD_NEXT, 4))} / ${p3(P_OLD)} = ${p4(round(C_OLD, 4))}, czyli ${fmtFixed(C_OLD_PCT, 1)}%.${data}` };
    return { truthText, verdict: 'daleko', comment: `${g < C_OLD_PCT ? 'Za mało' : 'Za dużo'}: ze wzoru 1 − ${p4(round(P_OLD_NEXT, 4))} / ${p3(P_OLD)} = ${p4(round(C_OLD, 4))}, czyli ${fmtFixed(C_OLD_PCT, 1)}%.${data}` };
  },
  samples: { correct: Math.round(C_OLD_PCT), wrong: 100 * C_NEW },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: codzienne losowanie odejść',
    what: (s) => {
      const rem = REM(s, DAY_Q);
      return `Na siatce stoi ${fmtInt(N0)} nowych użytkowników Stacji, jeden klocek na osobę. Każdego dnia każdy, kto jeszcze jest, odchodzi z tą samą szansą ${pct1(H_CONST)}: klocek świeci wtedy na pomarańczowo i gaśnie. Po jednym dniu zostaje ${p3(KEEP1)} obecnych, po dwóch dniach ${p3(KEEP1)} z ${p3(KEEP1)} i tak dalej:\n\nzostało po d dniach = ${p3(KEEP1)} do potęgi d (d to liczba dni).\n\nPo ${fmtCountCase(DAY_Q, 'dniu', 'dniach')} zostaje ${p3(KEEP1)} do potęgi ${fmtInt(DAY_Q)} = ${p3(KEEP_Q)}, czyli ok. ${osob(Math.round(N0 * KEEP_Q))}; w tym losowaniu: ${fmtInt(rem)}. Krzywa pod siatką to odsetek obecnych, a słupki po prawej pokazują, jaki ułamek obecnych odchodzi w danym dniu.`;
    },
    why: () =>
      `Każde czekanie z poprzednich lekcji to „codziennie ta sama szansa”: w dniach to [[rozkład geometryczny]] z lekcji 3.3, w czasie ciągłym [[rozkład wykładniczy]] z lekcji 3.10. Tutaj połowa odchodzi co ${dni(MEDIAN0)}, bo ${p3(KEEP1)} do potęgi ${fmtInt(MEDIAN0)} = ${p3(Math.pow(KEEP1, MEDIAN0))}. W kroku ${krok('ryzyko')} pozwolimy tej szansie zmieniać się z dniem.`,
    formulas: (s) => {
      const rem = REM(s, DAY_Q);
      return [
        { result: term(`ułamek obecnych po ${dniach(DAY_Q)} (wzór)`, KEEP_Q, p3(KEEP_Q), 'model'), expr: [term('ułamek zostający po jednym dniu', KEEP1, p3(KEEP1)), 'do potęgi', term('liczba dni', DAY_Q, fmtInt(DAY_Q))] },
        { result: term('szansa odejścia w ciągu dnia', H_CONST, p3(H_CONST), 'model'), expr: ['1', '−', term('ułamek zostający po jednym dniu', KEEP1, p3(KEEP1))] },
        { result: term(`ułamek obecnych po ${dniach(DAY_Q)} w tym losowaniu`, round(rem / N0, 3), dataPct(rem, N0), 'dane'), expr: [term(`obecni po ${dniach(DAY_Q)}`, rem, fmtInt(rem), 'dane'), '/', term('wszyscy użytkownicy', N0, fmtInt(N0))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'maszyna', shape: SHAPE_EXP, median: MEDIAN0 }),
    animate: { duration: 10, frame: machineFrame, lead: 'Puszczamy dzień po dniu: klocki gasną, krzywa opada, a słupki rosną.' },
  },
  {
    id: 'ryzyko',
    title: 'Ryzyko, które maleje',
    what: (s) => {
      const life = lifeOfState(s);
      const l1 = life.left[1];
      const l10 = life.left[10];
      const a10 = life.remain[9];
      return `Teraz ryzyko nie jest stałe: tak odchodzą nowi użytkownicy Stacji (mediana czasu do odejścia ${dni(MEDIAN0)}, jak w pytaniu). Te same klocki, inne dane. Na siatce widać dzień ${fmtInt(MEDIAN0)}. Słupki po prawej to [[ryzyko chwilowe]] (hazard rate), czyli ryzyko dnia:\n\nryzyko dnia = odeszli w tym dniu / obecni na początku dnia.\n\nDzień 1: ${fmtInt(l1)} / ${fmtInt(N0)} = ${dataPctBoth(l1, N0)}. Dzień ${fmtInt(MEDIAN0)}: ${fmtInt(l10)} / ${fmtInt(a10)} = ${dataPctBoth(l10, a10)}. To wyniki tego losowania; w całej populacji pierwszego dnia odchodzi ok. ${pct1(H1)}, a dziesiątego ok. ${pct1(H10)}.`;
    },
    why: () => `Zamiast jednej liczby „szansa odejścia” mamy krzywą ryzyka w czasie. Tu maleje: kto przetrwał pierwsze dni, odchodzi rzadziej. Jak taki kształt zapisać jednym wzorem i opisać jedną krzywą — krok ${krok('rodzina')}.`,
    formulas: (s) => {
      const life = lifeOfState(s);
      const l1 = life.left[1];
      const l10 = life.left[10];
      const a10 = life.remain[9];
      return [
        { result: term('ryzyko dnia 1 w tym losowaniu', round(l1 / N0, 3), dataPct(l1, N0), 'ryzyko'), expr: [term('odeszli w dniu 1', l1, fmtInt(l1), 'ryzyko'), '/', term('obecni na początku dnia 1', N0, fmtInt(N0))] },
        { result: term(`ryzyko dnia ${fmtInt(MEDIAN0)} w tym losowaniu`, round(l10 / a10, 3), dataPct(l10, a10), 'ryzyko'), expr: [term(`odeszli w dniu ${fmtInt(MEDIAN0)}`, l10, fmtInt(l10), 'ryzyko'), '/', term(`obecni na początku dnia ${fmtInt(MEDIAN0)}`, a10, fmtInt(a10))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'ryzyko', shape: SHAPE0, median: MEDIAN0 }),
  },
  {
    id: 'rodzina',
    title: 'Krzywa przetrwania i rodzina Weibulla',
    controls: ['ksztalt', 'mediana'],
    what: (s) => {
      const k = s.shape;
      const m = s.median;
      const e = Math.pow(DAY_OLD / m, k);
      const S = surv(DAY_OLD, k, m);
      const rem = REM(s, DAY_OLD);
      const trend = { maleje: 'ryzyko maleje z czasem, jak u nowych użytkowników', stałe: 'ryzyko jest stałe, to rozkład wykładniczy z lekcji 3.10', rośnie: 'ryzyko rośnie z czasem, jak przy zużyciu' }[trendOf(k)];
      return `Odsetek użytkowników, którzy po t dniach (t to czas w dniach) jeszcze są, to [[krzywa przetrwania]] (survival curve): zaczyna od 100% i opada. Dla czasu do odejścia opisuje ją [[rozkład Weibulla]] (Weibull distribution):\n\nodsetek pozostałych po t dniach = 0,5 do potęgi ((t / mediana) do potęgi kształt).\n\nDla t = ${fmtInt(DAY_OLD)}, mediany ${fmtInt(m)} i kształtu ${fmtFixed(k, 2)}: 0,5 do potęgi ((${fmtInt(DAY_OLD)} / ${fmtInt(m)}) do potęgi ${fmtFixed(k, 2)}) = 0,5 do potęgi ${fmtFixed(e, 3)} = ${p3(S)}; w tym losowaniu zostało ${fmtInt(rem)} z ${fmtInt(N0)}. Teraz ${trend}.\n\nSuwak „Kształt” ([[parametr kształtu]] z lekcji 3.11) decyduje o ryzyku: mniejszy niż 1 — maleje, równy 1 — stałe, większy niż 1 — rośnie. Przy zużyciu rośnie: gogle VR w salonie Stacji (mediana ${fmtInt(GOGLE.median)} godzin pracy, kształt ${fmtInt(GOGLE.shape)}): z gogli po ${fmtInt(GOGLE.median)} godzinach pracy w następnych ${fmtInt(GOGLE.next)} godzinach psuje się ${fmtInt(100 * G_OLD)}%, a z nowych w pierwszych ${fmtInt(GOGLE.next)} godzinach ${pct1(G_NEW)}. Suwak „Mediana” zastępuje [[parametr skali]]: łatwiej ją odczytać, bo to dzień, w którym krzywa przecina 50%.`;
    },
    why: () => `Jeden wzór, trzy zachowania ryzyka: wystarczy zmienić kształt. Mediana tylko rozciąga krzywą w czasie, nie zmienia jej wyglądu. Słupki ryzyka po prawej pokazują, jak to wygląda dzień po dniu. W kroku ${krok('odpowiedz')} wracamy do kształtu ${fmtFixed(SHAPE0, 2)} i mediany ${fmtInt(MEDIAN0)} z pytania.`,
    formulas: (s) => {
      const rem = REM(s, DAY_OLD);
      const S = surv(DAY_OLD, s.shape, s.median);
      return [
        {
          result: term(`odsetek pozostałych po ${dniach(DAY_OLD)} (wzór)`, S, p3(S), 'model'),
          expr: ['0,5 do potęgi ((', term('t (dni)', DAY_OLD, fmtInt(DAY_OLD)), '/', term('mediana (dni)', s.median, fmtInt(s.median), 'mediana'), ') do potęgi', term('kształt', s.shape, fmtFixed(s.shape, 2)), ')'],
        },
        { result: term(`odsetek pozostałych po ${dniach(DAY_OLD)} w tym losowaniu`, round(rem / N0, 3), dataPct(rem, N0), 'dane'), expr: [term(`obecni po ${dniach(DAY_OLD)}`, rem, fmtInt(rem), 'dane'), '/', term('wszyscy użytkownicy', N0, fmtInt(N0))] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'rodzina', shape: sliderShape(env), median: sliderMedian(env) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na pytanie zespołu',
    predict: predictQ,
    what: (s) => {
      const rem = REM(s, DAY_Q);
      return `Wracamy do pytania: mediana ${dni(MEDIAN0)}, kształt ${fmtFixed(SHAPE0, 2)}. Wzór z kroku ${krok('rodzina')} dla t = ${fmtInt(DAY_Q)}:\n\nodsetek po ${dniach(DAY_Q)} = 0,5 do potęgi ((${fmtInt(DAY_Q)} / ${fmtInt(MEDIAN0)}) do potęgi ${fmtFixed(SHAPE0, 2)}) = 0,5 do potęgi ${fmtFixed(E_Q, 3)} = ${p3(round(P_Q, 3))}.\n\nTo ${fmtInt(N0)} × ${p3(round(P_Q, 3))} = ${fmtInt(N_Q)} osób; w tym losowaniu zostało ${fmtInt(rem)}. Rachunek zespołu, ${fmtInt(N0)} × 0,5 × 0,5 × 0,5 = ${fmtInt(N_Q_EXP)}, daje ${krotnie(N_Q / N_Q_EXP)} za mało: przerywana krzywa to wzór wykładniczy z tą samą medianą i leży pod schodkami. Tyle, ile rachunek zespołu dawał po ${dniach(DAY_Q)} (${p3(P_Q_EXP)}), zostaje tu dopiero po ${dniach(DAYS)}: 0,5 do potęgi ((${fmtInt(DAYS)} / ${fmtInt(MEDIAN0)}) do potęgi ${fmtFixed(SHAPE0, 2)}) = 0,5 do potęgi ${fmtInt(Math.sqrt(DAYS / MEDIAN0))} = ${p3(P_END)}.`;
    },
    why: () => `„Połowa co ${fmtInt(MEDIAN0)} dni” działa tylko przy stałym ryzyku: wtedy po każdych ${fmtInt(MEDIAN0)} dniach zostaje połowa tych, którzy byli. Tutaj ryzyko maleje, więc ci, którzy przetrwali pierwsze dni, odchodzą wolniej i krzywa leży wyżej. Czy to znaczy, że poszczególne osoby się przyzwyczajają? Pytanie wraca w pułapce 1. Najpierw sprawdzimy, jak ryzyko zależy od wieku użytkownika (krok ${krok('wiek')}).`,
    formulas: (s) => {
      const rem = REM(s, DAY_Q);
      const pq = round(P_Q, 3);
      return [
        { result: term(`odsetek pozostałych po ${dniach(DAY_Q)} (wzór)`, pq, p3(pq), 'dzien30'), expr: ['0,5 do potęgi ((', term('t (dni)', DAY_Q, fmtInt(DAY_Q)), '/', term('mediana (dni)', MEDIAN0, fmtInt(MEDIAN0), 'mediana'), ') do potęgi', term('kształt', SHAPE0, fmtFixed(SHAPE0, 2)), ')'] },
        { result: term(`osoby po ${dniach(DAY_Q)} (wzór)`, N_Q, fmtInt(N_Q), 'dzien30'), expr: [term('wszyscy użytkownicy', N0, fmtInt(N0)), '×', term('odsetek pozostałych', pq, p3(pq), 'dzien30')] },
        { result: term('osoby po rachunku zespołu', N_Q_EXP, fmtInt(N_Q_EXP), 'wykladniczy'), expr: [term('wszyscy użytkownicy', N0, fmtInt(N0)), '×', '0,5', '×', '0,5', '×', '0,5'] },
        { result: term(`odsetek pozostałych po ${dniach(DAY_Q)} w tym losowaniu`, round(rem / N0, 3), dataPct(rem, N0), 'dane'), expr: [term(`obecni po ${dniach(DAY_Q)}`, rem, fmtInt(rem), 'dane'), '/', term('wszyscy użytkownicy', N0, fmtInt(N0))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', shape: SHAPE0, median: MEDIAN0 }),
  },
  {
    id: 'wiek',
    title: 'Kto już został, ten zostaje',
    predict: predictOld,
    what: (s) => {
      const life = lifeOfState(s);
      const n40 = life.remain[DAY_OLD];
      const n50 = life.remain[DAY_OLD + NEXT];
      const mean = meanOfTimes(timesOfState(s));
      return `Bierzemy tylko tych, którzy są z nami ${dni(DAY_OLD)}, i patrzymy, kto z nich odejdzie w kolejnych ${dniach(NEXT)} (pomarańczowe klocki). To [[prawdopodobieństwo warunkowe|szansa warunkowa]] z lekcji 2.4: pod warunkiem, że ktoś już przetrwał ${dni(DAY_OLD)}.\n\nszansa odejścia w kolejnych ${fmtInt(NEXT)} dniach = 1 − pozostali po ${fmtInt(DAY_OLD + NEXT)} dniach / pozostali po ${fmtInt(DAY_OLD)} dniach = 1 − ${p4(round(P_OLD_NEXT, 4))} / ${p3(P_OLD)} = ${p4(round(C_OLD, 4))}, czyli ok. ${fmtFixed(C_OLD_PCT, 1)}%.\n\nNowy użytkownik w ciągu ${dni(NEXT)} odchodzi z szansą ${fmtInt(100 * C_NEW)}%. W tym losowaniu z ${osobGen(n40)} obecnych w dniu ${fmtInt(DAY_OLD)} do dnia ${fmtInt(DAY_OLD + NEXT)} odeszło ${fmtInt(n40 - n50)}. Przy kształcie ${fmtInt(SHAPE_EXP)} byłoby znowu ${fmtInt(100 * C_NEW)}%: rozkład wykładniczy ma [[brak pamięci]].\n\nŚredni czas do odejścia: średnia = mediana × mnożnik kształtu = ${fmtInt(MEDIAN0)} × ${fmtFixed(MEAN_MULT, 2)} = ${fmtFixed(MEAN_SHOWN, 1)} dnia (przy kształcie ${fmtFixed(SHAPE0, 2)} mnożnik to ${fmtFixed(MEAN_MULT, 2)}). Długie pobyty ciągną średnią w górę, więc jest kilka razy większa od mediany. W tym losowaniu: ${fmtFixed(mean, 1)} dnia.`;
    },
    why: () => `Ryzyko zależy od wieku użytkownika: nowy odchodzi w ${dni(NEXT)} z szansą ${fmtInt(100 * C_NEW)}%, a ten ze stażem ${dni(DAY_OLD)} z szansą ok. ${fmtFixed(C_OLD_PCT, 1)}%. Kampanie przeciw odejściom warto więc kierować w pierwsze dni, a średniego czasu do odejścia nie traktować jak czasu typowego użytkownika. W kroku ${krok('ksztalt')}: jak kształt odczytać z danych.`,
    formulas: (s) => {
      const life = lifeOfState(s);
      const n40 = life.remain[DAY_OLD];
      const n50 = life.remain[DAY_OLD + NEXT];
      const out: LiveFormula[] = [
        { result: term(`szansa odejścia w kolejnych ${dniach(NEXT)} (wzór)`, round(C_OLD, 4), p4(round(C_OLD, 4)), 'dzien50'), expr: ['1', '−', term(`pozostali po ${dniach(DAY_OLD + NEXT)}`, round(P_OLD_NEXT, 4), p4(round(P_OLD_NEXT, 4)), 'dzien50'), '/', term(`pozostali po ${dniach(DAY_OLD)}`, P_OLD, p3(P_OLD), 'dzien40')] },
      ];
      if (n40 > 0) out.push({ result: term('ta szansa w tym losowaniu', round(1 - n50 / n40, 3), p3(round(1 - n50 / n40, 3)), 'dane'), expr: ['1', '−', term(`obecni w dniu ${fmtInt(DAY_OLD + NEXT)}`, n50, fmtInt(n50), 'dane'), '/', term(`obecni w dniu ${fmtInt(DAY_OLD)}`, n40, fmtInt(n40), 'dane')] });
      out.push({ result: term('średni czas do odejścia (dni)', MEAN_SHOWN, fmtFixed(MEAN_SHOWN, 1), 'model'), expr: [term('mediana (dni)', MEDIAN0, fmtInt(MEDIAN0), 'mediana'), '×', term('mnożnik kształtu', MEAN_MULT, fmtFixed(MEAN_MULT, 2))] });
      return out;
    },
    apply: (s) => ({ ...s, phase: 'wiek', shape: SHAPE0, median: MEDIAN0 }),
  },
  {
    id: 'ksztalt',
    title: 'Jak rozpoznać i oszacować kształt',
    what: (s) => {
      const life = lifeOfState(s);
      const s1 = life.remain[MEDIAN0] / N0;
      const s2 = life.remain[DAY_OLD] / N0;
      const sh = shapeFrom(MEDIAN0, s1, DAY_OLD, s2);
      const data = sh === null ? '' : ` W tym losowaniu po ${dniach(MEDIAN0)} zostało ${pct1(s1)}, po ${dniach(DAY_OLD)} ${pct1(s2)}, więc kształt z danych wynosi ${fmtFixed(sh, 2)}.`;
      return `Kształt da się odczytać z dwóch punktów krzywej. Algorytm: odczytaj dzień i odsetek pozostałych w dwóch punktach (t₁ i odsetek₁, t₂ i odsetek₂); dla każdego odsetka policz ln(1 / odsetek) ([[logarytm naturalny]] z lekcji 3.12, przycisk ln na kalkulatorze); podziel drugi wynik przez pierwszy; weź ln z ilorazu i podziel przez ln(t₂ / t₁):\n\nkształt = ln(ln(1 / odsetek₂) / ln(1 / odsetek₁)) / ln(t₂ / t₁).\n\nZ naszej krzywej: ${pct1(0.5)} po ${dniach(MEDIAN0)} i ${pct1(P_OLD)} po ${dniach(DAY_OLD)}. Iloraz ln(1 / ${fmtFixed(P_OLD, 2)}) / ln(1 / ${fmtFixed(0.5, 1)}) = ${fmtFixed(Math.log(1 / P_OLD), 3)} / ${fmtFixed(Math.LN2, 3)} = ${fmtInt(2)}, a ln ${fmtInt(2)} / ln ${fmtInt(DAY_OLD / MEDIAN0)} = ${fmtFixed(Math.LN2, 3)} / ${fmtFixed(Math.log(DAY_OLD / MEDIAN0), 3)} = ${fmtFixed(SHAPE0, 1)}.${data}\n\nZ danych słupki ryzyka dnia mówią to samo bez rachunku: maleją (kształt poniżej 1), stoją (równy 1) albo rosną (powyżej 1). W telemetrii: odejścia nowych użytkowników, czas do porzucenia samouczka, zużycie gogli i baterii kontrolerów, czas działania serwera do restartu. Pokrewne: [[rozkład wykładniczy]] (kształt 1, lekcja 3.10), [[rozkład gamma]] (też uogólnia wykładniczy, ale przez etapy, lekcja 3.11), [[rozkład logarytmiczno-normalny]] (podobny kształt, inny mechanizm, lekcja 3.12), krzywa Kaplana–Meiera (część 8) i retencja (lekcja 12.10).`;
    },
    why: () => `Odpowiedzi na pytanie lekcji: po ${dniach(DAY_Q)} zostaje ok. ${osob(N_Q)}, nie ${fmtInt(N_Q_EXP)}, a użytkownik ze stażem ${dni(DAY_OLD)} odejdzie w najbliższych ${dniach(NEXT)} z szansą ok. ${fmtFixed(C_OLD_PCT, 1)}%, a nie ${fmtInt(100 * C_NEW)}% jak nowy. Zanim użyjesz rachunku „połowa co t dni”, sprawdź, czy słupki ryzyka dnia stoją w miejscu.`,
    formulas: (s) => {
      const life = lifeOfState(s);
      const s1 = life.remain[MEDIAN0] / N0;
      const s2 = life.remain[DAY_OLD] / N0;
      const sh = shapeFrom(MEDIAN0, s1, DAY_OLD, s2);
      const ln4 = round(Math.log(DAY_OLD / MEDIAN0), 3);
      const out: LiveFormula[] = [
        { result: term('iloraz logarytmów (model)', 2, fmtInt(2)), expr: [term(`ln(1 / ${fmtFixed(P_OLD, 2)})`, round(Math.log(1 / P_OLD), 3), fmtFixed(Math.log(1 / P_OLD), 3), 'dzien40'), '/', term(`ln(1 / ${fmtFixed(0.5, 1)})`, round(Math.LN2, 3), fmtFixed(Math.LN2, 3), 'mediana')] },
        { result: term('kształt (model)', SHAPE0, fmtFixed(SHAPE0, 1), 'model'), expr: [term('ln 2', round(Math.LN2, 3), fmtFixed(Math.LN2, 3)), '/', term('ln(t₂ / t₁)', ln4, fmtFixed(ln4, 3))] },
      ];
      if (sh !== null) {
        const a = round(Math.log(1 / s2), 3);
        const b = round(Math.log(1 / s1), 3);
        out.push({ result: term('kształt z danych (w tym losowaniu)', round(sh, 2), fmtFixed(sh, 2), 'dane'), expr: ['ln (', term('ln(1 / odsetek₂)', a, fmtFixed(a, 3), 'dane'), '/', term('ln(1 / odsetek₁)', b, fmtFixed(b, 3), 'dane'), ') /', term('ln(t₂ / t₁)', ln4, fmtFixed(ln4, 3))] });
      }
      return out;
    },
    apply: (s) => ({ ...s, phase: 'ksztalt', shape: SHAPE0, median: MEDIAN0 }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.14: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.14',
  title: `Połowa odchodzi w ${dni(MEDIAN0)} — ilu zostanie po miesiącu?`,
  part: 3,
  level: 'pogłębienie',
  requires: ['3.10'],
  defaultSeed: DEFAULT_SEED,
  question: `Z ${fmtInt(N0)} nowych użytkowników Stacji połowa przestaje przychodzić w ciągu ${dni(MEDIAN0)} (to [[mediana]] czasu do odejścia). Zespół planuje kampanię na ${fmtInt(DAY_Q)}. dzień i liczy: „co ${fmtInt(MEDIAN0)} dni odchodzi połowa, więc po ${dniach(DAY_Q)} zostanie ${fmtInt(N0)} × 0,5 × 0,5 × 0,5 = ${fmtInt(N_Q_EXP)} osób”. Ile zostanie naprawdę? I czy użytkownik, który jest z nami już ${dni(DAY_OLD)}, odejdzie w najbliższych ${dniach(NEXT)} z tą samą szansą co nowy?`,
  params: [
    { id: 'ksztalt', label: 'Kształt', kind: 'slider', default: SHAPE0, min: SHAPE_SLIDER.min, max: SHAPE_SLIDER.max, step: SHAPE_SLIDER.step, format: (v) => fmtFixed(v, 2) },
    { id: 'mediana', label: 'Mediana (dni)', kind: 'slider', default: MEDIAN0, min: MEDIAN_SLIDER.min, max: MEDIAN_SLIDER.max, step: MEDIAN_SLIDER.step, format: (v) => dni(v) },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

