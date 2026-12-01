/**
 * LEKCJA 1.16 „Opis danych w czasie” — szereg czasowy, rytm tygodniowy i dobowy, średnia krocząca,
 * wygładzanie wykładnicze.
 *
 * Układ plików: model.ts (stałe i obliczenia), scene.ts (wykres), lesson.ts (stan, kroki, animacje — ten plik),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane (szereg dzienny z logu, liczba sesji co godzinę) + ustawienia suwaków z kroków.
 * Liczby o „pozostałym wahaniu” i „przejściu przez skok” idą z części przewidywalnej (dokładne przy każdym
 * ziarnie), liczby z danych — z bieżącego szeregu.
 */
import { lerp } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, FormulaToken, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA_DEMO,
  ALPHA_HIGH,
  ALPHA_LOW,
  ALPHA_SLIDER,
  AMPLITUDE,
  BUILD,
  DAYS,
  EXAMPLE_DAY,
  EXPECTED,
  LOG_PLACES,
  RANGE_PLACES,
  HOURS,
  LEVEL,
  LOW_HOUR,
  PEAK_HOUR,
  SHARE_90,
  STEP_AT,
  STEP_ORDER,
  STEP_SIZE,
  WEEK,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  WEEKS,
  WINDOW_DEMO,
  WINDOW_GOOD,
  WINDOW_SLIDER,
  WINDOW_TWO,
  WINDOW_WIDE,
  dailyProfile,
  daysTo90,
  drawDaily,
  drawHourly,
  hourlyTruth,
  logShown,
  roundTo,
  shareMA,
  round2,
  shownRange,
  smoothEW,
  smoothMA,

  transitionMA,
  truthAt,
  weekdayOf,
  weekendGap,
  weekendsHigher,
  weeklyRangeEW,
  weeklyRangeMA,
  windowMeanShown,
  type StepId,
} from './model';
import { CAM, DAY_CHART, HOUR_CHART, ROW, chartActors, dni, dniDop, dniMsc, godzin, legendRow, ms, pt, WEEK_SUM_TEXT, rowLabel, series, timeScene, type LegendItem, type Smooth } from './scene';
import { WEEKLY_PATTERN } from '../../world';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Średni czas klatki w Arenie, dzień po dniu (z logu: dwa miejsca po przecinku). */
  daily: Float64Array;
  /** Liczba sesji w każdej godzinie dwóch tygodni. */
  hourly: Uint32Array;
  /** Okno średniej kroczącej z kroku 4 (poza nim — okno 7). */
  window: number;
  /** Współczynnik wygładzania z kroku 6. */
  alpha: number;
  /** Krok 2: czy pokazać część przewidywalną. */
  showTruth: boolean;
}

export const PREDICT_WINDOW = '1.16-p-okno';

function setup(env: Env): State {
  return { phase: 'pytanie', daily: drawDaily(env), hourly: drawHourly(env), window: WINDOW_GOOD, alpha: ALPHA_DEMO, showTruth: false };
}

const numParam = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

const dzien = (d: number): string => `dzień ${fmtInt(d)}`;
/** Wahanie, które zostaje po wygładzeniu rytmu (z części przewidywalnej), dwa miejsca. */
const rangeMA = (k: number): number => shownRange(weeklyRangeMA(k));
const rangeEW = (a: number): number => shownRange(weeklyRangeEW(a));
const ALPHA_TEXT = (a: number): string => fmtNum(a, 2);

// ───────────────────────────── wzory ─────────────────────────────

/** Średnia krocząca w dniu t z k dni, rozpisana na wszystkie wartości (małe okna). */
function windowFormula(xs: ArrayLike<number>, t: number, k: number, label: string): LiveFormula {
  const w = windowMeanShown(xs, t, k);
  const expr: FormulaToken[] = ['('];
  w.values.forEach((v, j) => {
    if (j > 0) expr.push('+');
    expr.push({ label: `${WEEKDAYS[weekdayOf(w.days[j])]}, ${dzien(w.days[j])}`, value: v, text: fmtFixed(v, 2), tag: 'wyrozniony' });
  });
  expr.push(')', '/', { label: 'długość okna', value: k, text: fmtInt(k), tag: 'okno' });
  return { result: { label, value: w.mean, text: fmtFixed(w.mean, 2), tag: 'wygladzona' }, expr };
}

/** Średnia krocząca w dniu t z k dni: suma / k (okno dowolnej długości). */
function windowSumFormula(xs: ArrayLike<number>, t: number, k: number, label: string): LiveFormula {
  const w = windowMeanShown(xs, t, k);
  return {
    result: { label, value: w.mean, text: fmtFixed(w.mean, 2), tag: 'wygladzona' },
    expr: [
      { label: k === 1 ? `wartość z dnia ${fmtInt(t)}` : `suma wartości z dni ${fmtInt(t - k + 1)}–${fmtInt(t)}`, value: w.sum, text: fmtFixed(w.sum, 2), tag: 'okno' },
      '/',
      { label: 'długość okna', value: k, text: fmtInt(k), tag: 'okno' },
    ],
  };
}

/** Pozostałe wahanie: najwyższa − najniższa wartość linii wygładzonej w tygodniu (część przewidywalna). */
function rangeFormula(r: { hi: number; lo: number }, what: string): LiveFormula {
  const hi = roundTo(LEVEL + r.hi, RANGE_PLACES);
  const lo = roundTo(LEVEL + r.lo, RANGE_PLACES);
  const d = roundTo(hi - lo, RANGE_PLACES);
  return {
    result: { label: `wahanie, które zostaje po ${what}`, value: d, text: fmtFixed(d, RANGE_PLACES), tag: 'wygladzona' },
    expr: [{ label: 'najwyższa wartość w tygodniu', value: hi, text: fmtFixed(hi, RANGE_PLACES), tag: 'wygladzona' }, '−', { label: 'najniższa wartość w tygodniu', value: lo, text: fmtFixed(lo, RANGE_PLACES), tag: 'wygladzona' }],
    note: `Liczone z części przewidywalnej (bez szumu), w tygodniu daleko od wdrożenia — dlatego wynik nie zależy od losowania. W tekście zaokrąglamy go do setnych: ${fmtFixed(shownRange(r), 2)} ms.`,
  };
}

/** Suma rytmu w tygodniu: 2 × 0,8 + 0 − 4 × 0,4 = 0. */
function weekSumFormula(): LiveFormula {
  const groups: Array<{ v: number; n: number; days: string[] }> = [];
  WEEKLY_PATTERN.forEach((p, i) => {
    const v = AMPLITUDE * p;
    const g = groups.find((x) => Math.abs(x.v - v) < 1e-12);
    if (g) (g.n += 1), g.days.push(WEEKDAYS_SHORT[i]);
    else groups.push({ v, n: 1, days: [WEEKDAYS_SHORT[i]] });
  });
  // dodatnie najpierw, ujemne jako odejmowanie (bez nawiasów): 2 × 0,8 + 0 − 4 × 0,4
  groups.sort((a, b) => Math.sign(b.v) - Math.sign(a.v));
  const expr: FormulaToken[] = [];
  let total = 0;
  groups.forEach((g, j) => {
    if (j > 0) expr.push(g.v < 0 ? '−' : '+');
    const name = g.n === 1 ? g.days[0] : `${g.days[0]}–${g.days[g.days.length - 1]}`;
    if (g.n > 1) expr.push({ label: `liczba dni ${name}`, value: g.n, text: fmtInt(g.n) }, '×');
    expr.push({ label: g.v < 0 ? `spadek ${name}` : `rytm ${name}`, value: Math.abs(g.v), text: fmtNum(Math.abs(g.v), 2), tag: 'prawda' });
    total += g.n * g.v;
  });
  return { result: { label: 'suma rytmu w tygodniu', value: round2(total), text: fmtNum(round2(total), 2), tag: 'prawda' }, expr };
}

/** Wygładzanie wykładnicze w dniu t: współczynnik × dziś + (1 − współczynnik) × wygładzona wczoraj. */
function ewFormula(xs: ArrayLike<number>, a: number, t: number): LiveFormula {
  const s = smoothEW(xs, a);
  const yesterday = round2(s[t - 1]);
  const today = round2(xs[t]);
  const p1 = a * today;
  const p2 = (1 - a) * yesterday;
  // iloczyny liczb z dwoma miejscami mają najwyżej cztery — wynik pokazujemy dokładnie, bez zaokrąglania
  const v = Math.round((p1 + p2) * 1e4) / 1e4;
  return {
    result: { label: `wartość wygładzona, ${dzien(t)}`, value: v, text: fmtNum(v, 4), tag: 'wygladzona' },
    expr: [
      { label: 'współczynnik', value: a, text: ALPHA_TEXT(a) },
      '×',
      { label: `pomiar, ${dzien(t)}`, value: today, text: fmtFixed(today, 2), tag: 'wyrozniony' },
      '+',
      { label: '(1 − współczynnik)', value: round2(1 - a), text: ALPHA_TEXT(1 - a) },
      '×',
      { label: `wartość wygładzona, ${dzien(t - 1)}`, value: yesterday, text: fmtFixed(yesterday, 2), tag: 'wygladzona' },
    ],
    note: `Po kolei: ${ALPHA_TEXT(a)} × ${fmtFixed(today, 2)} = ${fmtNum(p1, 4)}; ${ALPHA_TEXT(1 - a)} × ${fmtFixed(yesterday, 2)} = ${fmtNum(p2, 4)}; ${fmtNum(p1, 4)} + ${fmtNum(p2, 4)} = ${fmtNum(v, 4)}. Wczorajszą wartość bierzemy zaokrągloną do setnych, jak na ekranie.`,
  };
}

/** Dni do 90% zmiany = logarytm z 0,1 / logarytm z (1 − współczynnik). */
function days90Formula(a: number): LiveFormula {
  const top = logShown(1 - SHARE_90);
  const bottom = logShown(1 - a);
  return {
    result: { label: `dni, po których widać ${fmtInt(SHARE_90 * 100)}% skoku`, value: daysTo90(a), text: fmtNum(daysTo90(a), 1) },
    expr: [
      { label: `logarytm z ${fmtNum(1 - SHARE_90, 2)}`, value: top, text: fmtFixed(top, LOG_PLACES) },
      '/',
      { label: 'logarytm z (1 − współczynnik)', value: bottom, text: fmtFixed(bottom, LOG_PLACES) },
    ],
    note: `Każdego dnia linia odrabia ułamek „współczynnik” tego, co jej brakuje do nowego poziomu, więc brakująca część mnoży się co dzień przez ${ALPHA_TEXT(1 - a)}. Pytamy, po ilu dniach zostanie z niej ${fmtNum(1 - SHARE_90, 2)} — logarytm zamienia to „po ilu mnożeniach” na dzielenie.`,
  };
}

/** Zmiana poziomu w linii wygładzonej: po − przed (z pokazanych liczb). */
function changeFormula(before: number, after: number, label: string, labels: [string, string]): LiveFormula {
  const b = round2(before);
  const a = round2(after);
  const d = round2(a - b);
  return {
    result: { label, value: d, text: fmtFixed(d, 2), tag: 'wygladzona' },
    expr: [{ label: labels[1], value: a, text: fmtFixed(a, 2), tag: 'wygladzona' }, '−', { label: labels[0], value: b, text: fmtFixed(b, 2), tag: 'wygladzona' }],
  };
}

// ───────────────────────────── obraz ─────────────────────────────

const LEG_RAW: LegendItem = { key: 'surowe', text: 'pomiar dzienny', tags: ['surowe'] };
const legMA = (k: number): LegendItem => ({ key: 'wygladzona', text: `średnia krocząca z ${dniDop(k, 0)}`, color: 'accent', tags: ['wygladzona'] });
const LEG_TRUTH: LegendItem = { key: 'prawda', text: 'część przewidywalna (przerywana)', color: 'muted', tags: ['prawda'] };

const TITLE_DAYS = `średni czas klatki w Arenie, ${dni(DAYS, 0)}`;
const inWindow = (from: number, to: number) => (d: number) => (d >= from && d <= to ? ('orange' as const) : null);

interface DayOpts {
  title?: string;
  legend: LegendItem[];
  bands?: number;
  smooth?: Smooth | null;
  smooth2?: Smooth | null;
  window?: { from: number; to: number } | null;
  truth?: boolean;
  weekLabels?: number;
  dots?: false | { highlight?: (d: number) => 'orange' | null; upTo?: number };
  extra?: LabelItem[];
  caption: string;
}

function dayScene(s: State, o: DayOpts): SceneSpec {
  return timeScene({
    chart: DAY_CHART,
    cam: CAM,
    rows: ROW,
    title: o.title ?? TITLE_DAYS,
    legend: o.legend,
    raw: s.daily,
    dots: o.dots ?? {},
    truth: { xs: EXPECTED, opacity: o.truth ? 1 : 0 },
    smooth: o.smooth ?? null,
    smooth2: o.smooth2 ?? null,
    window: o.window ?? null,
    bands: o.bands ?? 1,
    buildDay: STEP_AT,
    weekLabels: o.weekLabels ?? 1,
    extra: o.extra,
    caption: o.caption,
  });
}

/** Podpis wartości przy punkcie linii wygładzonej (nad nim). */
function valueLabel(key: string, day: number, v: number, text: string, anchor: 'bottom' | 'top' = 'bottom'): LabelItem {
  const p = pt(DAY_CHART, day, v, 0.15);
  return { key, pos: [p[0], p[1] + (anchor === 'bottom' ? 0.35 : -0.35), 0.15], text, style: 'value', color: 'accent', anchor, tags: ['wygladzona'] };
}

/** Wykres godzinowy z kroku 7: cienka linia na każdą dobę i gruba linia profilu. */
function hourScene(s: State): SceneSpec {
  const c = HOUR_CHART;
  const prof = dailyProfile(s.hourly);
  const lines = Array.from({ length: prof.days }, (_, d) =>
    series(`doba-${d}`, Array.from({ length: HOURS }, (_, h) => pt(c, h, s.hourly[d * HOURS + h], 0.03)), 'muted', 1, { tags: ['doby'] }),
  );
  lines.push(series('profil', prof.means.map((m, h) => pt(c, h, m, 0.08)), 'accent', 4, { tags: ['profil'] }));
  const dots: BlockItem[] = prof.means.map((m, h) => ({
    key: `d${h}`,
    pos: pt(c, h, m, 0.1),
    size: h === PEAK_HOUR || h === LOW_HOUR ? 0.32 : 0.2,
    color: h === PEAK_HOUR || h === LOW_HOUR ? 'orange' : 'accent',
    tags: h === PEAK_HOUR ? ['szczyt'] : h === LOW_HOUR ? ['dolek'] : ['profil'],
    info: `${fmtInt(h)}:00 — średnio ${fmtNum(m, 1)} sesji na godzinę`,
  }));
  const labels: LabelItem[] = [
    rowLabel('tytul', (c.x0 + c.x1) / 2, ROW.title, `liczba sesji w każdej godzinie, ${dni(prof.days, 0)}`, { style: 'title', keepLit: true }),
    ...legendRow(
      [
        { key: 'surowe', text: 'jedna doba', color: 'muted', tags: ['doby'] },
        { key: 'wygladzona', text: `profil dobowy: średnia z ${dniDop(prof.days, 0)}`, color: 'accent', tags: ['profil'] },
      ],
      c.x0,
      ROW.legend,
    ),
    { key: 'szczyt', pos: [pt(c, PEAK_HOUR, prof.means[PEAK_HOUR])[0], pt(c, PEAK_HOUR, prof.means[PEAK_HOUR])[1] + 0.9, 0.15], text: `${fmtInt(PEAK_HOUR)}:00 — ${fmtFixed(prof.means[PEAK_HOUR], 1)}`, style: 'value', color: 'accent', anchor: 'bottom', tags: ['szczyt'] },
    { key: 'dolek', pos: [pt(c, LOW_HOUR, prof.means[LOW_HOUR])[0], pt(c, LOW_HOUR, prof.means[LOW_HOUR])[1] + 2.2, 0.15], text: `${fmtInt(LOW_HOUR)}:00 — ${fmtFixed(prof.means[LOW_HOUR], 1)}`, style: 'value', color: 'accent', anchor: 'bottom', tags: ['dolek'] },
  ];
  const actors: ActorSpec[] = chartActors({
    chart: c,
    hours: true,
    xTitle: 'godzina doby',
    yTitle: 'sesje na godzinę',
    bands: 0,
    window: null,
    series: lines,
    dots,
    labels,
  });
  return { camera: CAM, actors, caption: `Każda cienka szara linia to jedna doba z ${dniDop(prof.days, 0)}. Gruba linia to średnia dla każdej godziny — profil dobowy.` };
}

function view(s: State): SceneSpec {
  const ma = (k: number, upTo?: number): Smooth => ({ xs: smoothMA(s.daily, k), upTo });
  switch (s.phase) {
    case 'pytanie':
      return dayScene(s, { legend: [LEG_RAW], bands: 0, weekLabels: 0, caption: `Średni czas klatki w Arenie dzień po dniu. Pionowa przerywana kreska: wdrożenie buildu ${BUILD}.` });
    case 'linia':
      return dayScene(s, { legend: [LEG_RAW], bands: 0, caption: `Każda kropka to jeden dzień, linia łączy je w kolejności czasu. Kreska przerywana: wdrożenie buildu ${BUILD} w dniu ${fmtInt(STEP_AT)}.` });
    case 'rytm':
      return dayScene(s, {
        legend: [LEG_RAW, ...(s.showTruth ? [LEG_TRUTH] : [])],
        truth: s.showTruth,
        caption: s.showTruth
          ? 'Szare pasy: soboty i niedziele. Przerywane schodki: część przewidywalna z generatora, bez szumu.'
          : 'Szare pasy: soboty i niedziele. Przełącznik pod kartą pokazuje część przewidywalną.',
      });
    case 'okno3': {
      const from = EXAMPLE_DAY - WINDOW_DEMO + 1;
      return dayScene(s, {
        legend: [LEG_RAW, legMA(WINDOW_DEMO)],
        smooth: ma(WINDOW_DEMO),
        window: { from, to: EXAMPLE_DAY },
        dots: { highlight: inWindow(from, EXAMPLE_DAY) },
        caption: `Prostokąt: okno z ${dniDop(WINDOW_DEMO, 0)} kończące się w sobotę (dzień ${fmtInt(EXAMPLE_DAY)}). Pomarańczowe kropki to dni, które wchodzą do średniej. Gruba linia: średnia krocząca.`,
      });
    }
    case 'okno': {
      const t = STEP_AT - 1;
      const from = t - s.window + 1;
      return dayScene(s, {
        legend: [LEG_RAW, legMA(s.window)],
        smooth: ma(s.window),
        window: { from, to: t },
        dots: { highlight: inWindow(from, t) },
        caption: `Okno z ${dniDop(s.window, 0)} kończące się dzień przed wdrożeniem. Suwak pod kartą zmienia długość okna.`,
      });
    }
    case 'cena':
      return dayScene(s, {
        legend: [LEG_RAW, legMA(WINDOW_GOOD), { key: 'wygladzona-2', text: `z ${dniDop(WINDOW_WIDE, 0)} (pomarańczowa, przerywana)`, color: 'orange', tags: ['wygladzona-2'] }],
        smooth: ma(WINDOW_GOOD),
        smooth2: ma(WINDOW_WIDE),
        caption: `Gruba ciągła linia: średnia krocząca z ${dniDop(WINDOW_GOOD, 0)}. Pomarańczowa przerywana: z ${dniDop(WINDOW_WIDE, 0)}. Obie zaczynają spadać w dniu wdrożenia, ale kończą w innym miejscu.`,
      });
    case 'wykladnicze':
      return dayScene(s, {
        legend: [LEG_RAW, { key: 'wygladzona', text: `wygładzanie wykładnicze, współczynnik ${ALPHA_TEXT(s.alpha)}`, color: 'accent', tags: ['wygladzona'] }],
        smooth: { xs: smoothEW(s.daily, s.alpha) },
        dots: { highlight: (d) => (d === STEP_AT ? 'orange' : null) },
        caption: `Gruba linia: wygładzanie wykładnicze ze współczynnikiem ${ALPHA_TEXT(s.alpha)}. Pomarańczowa kropka: dzień ${fmtInt(STEP_AT)} z przykładu we wzorze.`,
      });
    case 'doba':
      return hourScene(s);
    case 'odpowiedz': {
      const m = smoothMA(s.daily, WINDOW_GOOD);
      const before = STEP_AT - 1;
      const after = STEP_AT + WINDOW_GOOD - 1;
      return dayScene(s, {
        legend: [LEG_RAW, legMA(WINDOW_GOOD)],
        smooth: { xs: m },
        extra: [valueLabel('przed', before, m[before], ms(m[before])), valueLabel('po', after, m[after], ms(m[after]), 'top')],
        caption: `Średnia krocząca z ${dniDop(WINDOW_GOOD, 0)}: płasko przed wdrożeniem, zjazd przez tydzień po nim, płasko dalej. Liczby przy linii: poziom w dniach ${fmtInt(before)} i ${fmtInt(after)}.`,
      });
    }
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 3: okno sunie dzień po dniu, a linia średniej dopisuje kolejne punkty. */
function windowFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const k = WINDOW_DEMO;
  const d = Math.min(DAYS - 1, Math.floor(lerp(k - 1, DAYS, t)));
  return dayScene(next, {
    legend: [LEG_RAW, legMA(k)],
    smooth: { xs: smoothMA(next.daily, k), upTo: d },
    window: { from: d - k + 1, to: d },
    dots: { highlight: inWindow(d - k + 1, d) },
    caption: `Okno obejmuje dni ${fmtInt(d - k + 1)}–${fmtInt(d)}. Ich średnia to kolejny punkt grubej linii.`,
  });
}

/** Krok 6: linia wygładzania wykładniczego rośnie dzień po dniu. */
function ewFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const d = Math.min(DAYS - 1, Math.floor(lerp(0, DAYS, t)));
  return dayScene(next, {
    legend: [LEG_RAW, { key: 'wygladzona', text: `wygładzanie wykładnicze, współczynnik ${ALPHA_TEXT(next.alpha)}`, color: 'accent', tags: ['wygladzona'] }],
    smooth: { xs: smoothEW(next.daily, next.alpha), upTo: d },
    dots: { highlight: (x) => (x === d ? 'orange' : null) },
    caption: `Dzień ${fmtInt(d)}: nowa wartość wygładzona powstaje z dzisiejszego pomiaru i wczorajszej wartości wygładzonej.`,
  });
}

// ───────────────────────────── predykcja (krok 4) ─────────────────────────────

const predictWindow: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WINDOW,
  title: 'okno, które usuwa rytm',
  prompt: '**Jaka najmniejsza długość okna całkiem usunie rytm tygodniowy?** Wpisz liczbę dni. Linia średniej kroczącej ma wtedy stać płasko wszędzie tam, gdzie nie było wdrożenia.',
  input: { type: 'number', min: WINDOW_SLIDER.min, max: WINDOW_SLIDER.max, step: 1, unit: 'dni', format: (v) => dni(v, 0) },
  hints: [
    'Okno krótsze niż tydzień raz łapie weekend, raz nie. Ile dni musi mieć okno, żeby zawsze łapało tyle samo dni każdego rodzaju?',
    'Rytm powtarza się co tydzień, a suma rytmu w tygodniu wynosi 0. Okno, które zawsze obejmuje całe tygodnie, nie widzi rytmu.',
    `${dni(WEEK, 0)} pod rząd to zawsze dokładnie jeden poniedziałek, jeden wtorek, …, jedna niedziela. Suma rytmu w nich: ${WEEK_SUM_TEXT}. Krótszego takiego okna nie ma.`,
  ],
  explanation: 'Okno musi być pełnym okresem rytmu albo jego wielokrotnością. Najkrótsze takie okno to jeden tydzień.',
  reveal(answer) {
    const g = Math.round(Number(answer));
    const r = rangeMA(g);
    const truth = `${dni(WINDOW_GOOD, 0)} (wahanie przy tym oknie: ${fmtFixed(rangeMA(WINDOW_GOOD), 2)} ms)`;
    if (g === WINDOW_GOOD) return { truthText: truth, verdict: 'trafione', comment: `Tak: ${dni(WINDOW_GOOD, 0)} to jeden pełny tydzień, więc każde okno zawiera każdy dzień tygodnia dokładnie raz.` };
    if (g % WEEK === 0) {
      return {
        truthText: truth,
        verdict: 'blisko',
        comment: `Okno z ${dniDop(g, 0)} też usuwa rytm — to ${fmtInt(g / WEEK)} pełne tygodnie. Ale nie jest najmniejsze, a za każdy dzień okna płaci się rozmyciem zmiany: skok rozłoży się na ${dni(g, 0)} zamiast ${dni(WINDOW_GOOD, 0)}. Następny krok to pokazuje.`,
      };
    }
    const tip = g === 5 ? ` Dni roboczych jest wprawdzie ${fmtInt(5)}, ale okno sunie po kalendarzu: raz obejmuje weekend, raz nie.` : g > WEEK ? ' Duże okno to nie to samo co pełne tygodnie: nadmiarowe dni raz są weekendem, raz nie.' : '';
    return { truthText: truth, verdict: 'daleko', comment: `Przy oknie z ${dniDop(g, 0)} zostaje wahanie ${fmtFixed(r, 2)} ms (z części przewidywalnej).${tip} Rytm znika dopiero wtedy, gdy okno ma pełne tygodnie.` };
  },
  samples: { correct: WINDOW_GOOD, wrong: 5 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'linia',
    title: 'Linia w czasie',
    what: (s) =>
      `Rysujemy ${dni(s.daily.length, 0)} średniego czasu klatki w Arenie: każda kropka to jeden dzień, kropki leżą w kolejności czasu i łączy je linia. Kreska przerywana w dniu ${fmtInt(STEP_AT)} to wdrożenie buildu ${BUILD}. Pomiary ułożone w kolejności czasu, zwykle w równych odstępach, to [[szereg czasowy]] (time series).`,
    why: () =>
      `Histogram z lekcji 0.4 pokazałby te same ${fmtInt(DAYS)} ${plural(DAYS, 'liczbę', 'liczby', 'liczb')}, ale bez kolejności — nie dałoby się powiedzieć, co było przed wdrożeniem, a co po nim. W szeregu kolejność jest informacją. Linia skacze jednak tak, że gołym okiem trudno ocenić, czy po dniu ${fmtInt(STEP_AT)} jest niżej. Najpierw sprawdzimy, skąd te skoki.`,
    apply: (s) => ({ ...s, phase: 'linia' }),
  },
  {
    id: 'rytm',
    title: 'Rytm tygodniowy',
    what: (s) => {
      const n = weekendsHigher(s.daily);
      return `Szare pasy zaznaczają soboty i niedziele. W ${fmtInt(n)} z ${fmtInt(WEEKS)} tygodni średnia weekendu jest wyższa niż średnia dni od poniedziałku do czwartku. Przełącznik pod kartą pokazuje część przewidywalną z generatora: przed wdrożeniem ${fmtFixed(truthAt(0, false), 1)} ms od poniedziałku do czwartku, ${fmtFixed(truthAt(4, false), 1)} w piątek i ${fmtFixed(truthAt(5, false), 1)} w weekend. Wzór, który powtarza się co ${dni(WEEK, 0)}, to [[rytm tygodniowy]] (weekly seasonality).`;
    },
    why: () =>
      `Duża część skoków na wykresie to kalendarz, a nie zmiany w grze: w weekend sesji jest więcej i klatka trwa dłużej. Żeby zobaczyć wdrożenie, trzeba ten rytm usunąć, nie gubiąc samej zmiany. Pierwszy pomysł: zastąpić każdy dzień średnią z nim i jego sąsiadami.`,
    formulas: (s) => {
      const g = weekendGap(s.daily);
      const we = round2(g.weekend);
      const wd = round2(g.workdays);
      const tw = truthAt(5, false);
      const tw0 = truthAt(0, false);
      return [
        {
          result: { label: 'różnica weekend − dni pn–czw (dane przed wdrożeniem)', value: round2(we - wd), text: fmtFixed(round2(we - wd), 2), tag: 'surowe' },
          expr: [{ label: 'średnia sobót i niedziel', value: we, text: fmtFixed(we, 2), tag: 'surowe' }, '−', { label: 'średnia dni pn–czw', value: wd, text: fmtFixed(wd, 2), tag: 'surowe' }],
        },
        {
          result: { label: 'ta sama różnica w części przewidywalnej', value: round2(tw - tw0), text: fmtFixed(tw - tw0, 1), tag: 'prawda' },
          expr: [{ label: 'weekend', value: tw, text: fmtFixed(tw, 1), tag: 'prawda' }, '−', { label: 'pn–czw', value: tw0, text: fmtFixed(tw0, 1), tag: 'prawda' }],
        },
      ];
    },
    controls: ['prawda'],
    apply: (s, env) => ({ ...s, phase: 'rytm', showTruth: env.params.prawda !== false }),
  },
  {
    id: 'okno3',
    title: `Średnia krocząca z ${dniDop(WINDOW_DEMO, 0)}`,
    what: () => {
      const vals = [EXAMPLE_DAY - 2, EXAMPLE_DAY - 1, EXAMPLE_DAY].map((d) => truthAt(weekdayOf(d), false));
      const sum = vals.reduce((a, b) => a + b, 0);
      return `Prostokąt obejmuje ${dni(WINDOW_DEMO, 0)}: bieżący i dwa poprzednie. Liczymy średnią z dni w prostokącie, stawiamy kropkę i przesuwamy prostokąt o jeden dzień. Gruba linia łączy te średnie — to [[średnia krocząca]] (moving average), a prostokąt to jej [[okno]] (window). Dla soboty: (czwartek + piątek + sobota) / ${fmtInt(WINDOW_DEMO)}; w części przewidywalnej (${vals.map((v) => fmtFixed(v, 1)).join(' + ')}) / ${fmtInt(WINDOW_DEMO)} = ${fmtFixed(sum, 1)} / ${fmtInt(WINDOW_DEMO)} = ${fmtFixed(sum / WINDOW_DEMO, 2)}. Pierwsza średnia jest w dniu ${fmtInt(WINDOW_DEMO - 1)}, bo wcześniej okno nie ma pełnych ${dni(WINDOW_DEMO, 0)}.`;
    },
    why: () =>
      `Uśrednianie sąsiadów tłumi [[szum]]: przypadkowe wahnięcia w górę i w dół częściowo się znoszą. Rytm jednak zostaje. Okno z ${dniDop(WINDOW_DEMO, 0)} raz łapie dwa dni weekendu, raz jeden, raz żaden, więc linia dalej faluje — o ${fmtFixed(rangeMA(WINDOW_DEMO), 2)} ms w części przewidywalnej (bez okna: ${fmtFixed(rangeMA(1), 2)} ms). Okno trzeba dopasować do rytmu. Jak — to pytanie następnego kroku.`,
    formulas: (s) => [windowFormula(s.daily, EXAMPLE_DAY, WINDOW_DEMO, `średnia krocząca, sobota (${dzien(EXAMPLE_DAY)})`), rangeFormula(weeklyRangeMA(WINDOW_DEMO), `oknie z ${dniDop(WINDOW_DEMO, 0)}`)],
    apply: (s) => ({ ...s, phase: 'okno3' }),
    animate: { duration: 6, frame: windowFrame, lead: `Prostokąt obejmujący ${dni(WINDOW_DEMO, 0)} rusza od początku szeregu.` },
  },
  {
    id: 'okno',
    title: 'Jakie okno',
    what: (s) => {
      const k = s.window;
      const r = rangeMA(k);
      const head = `Długość okna: ${dni(k, 0)} (suwak pod kartą). Prostokąt pokazuje okno kończące się dzień przed wdrożeniem.`;
      if (r < 1e-9) {
        return `${head} Linia przed wdrożeniem stoi płasko: każde ${dni(k, 0)} pod rząd to ${k === WEEK ? 'dokładnie jeden pełny tydzień' : `dokładnie ${fmtInt(k / WEEK)} pełne tygodnie`}, a suma rytmu w tygodniu wynosi 0. Rytm nie zmienia więc średniej z okna.`;
      }
      return `${head} Linia dalej faluje: w części przewidywalnej zostaje wahanie ${fmtFixed(r, 2)} ms. Okno z ${dniDop(k, 0)} nie składa się z pełnych tygodni, więc raz obejmuje więcej dni weekendu, raz mniej.`;
    },
    why: () =>
      `Okno ma być pełnym okresem rytmu albo jego wielokrotnością (${fmtInt(WINDOW_GOOD)}, ${fmtInt(WINDOW_TWO)}, ${fmtInt(3 * WEEK)}, ${fmtInt(WINDOW_WIDE)} dni), a nie po prostu „dużą liczbą”: przy ${fmtInt(10)} dniach zostaje ${fmtFixed(rangeMA(10), 2)} ms wahania, przy ${fmtInt(5)} — ${fmtFixed(rangeMA(5), 2)} ms. Najkrótsze okno bez wahania ma ${dni(WINDOW_GOOD, 0)}. Następny krok pokazuje, czemu najkrótsze jest najlepsze.`,
    formulas: (s) => [weekSumFormula(), windowSumFormula(s.daily, STEP_AT - 1, s.window, `średnia krocząca z ${dniDop(s.window, 0)}, ${dzien(STEP_AT - 1)}`), rangeFormula(weeklyRangeMA(s.window), `oknie z ${dniDop(s.window, 0)}`)],
    predict: predictWindow,
    controls: ['okno'],
    apply: (s, env) => ({ ...s, phase: 'okno', window: Math.round(numParam(env, 'okno', WINDOW_GOOD)) }),
  },
  {
    id: 'cena',
    title: 'Cena szerokiego okna',
    what: () => {
      const a = transitionMA(WINDOW_GOOD);
      const b = transitionMA(WINDOW_WIDE);
      return `Dwie średnie kroczące obok siebie: z ${dniDop(WINDOW_GOOD, 0)} i z ${dniDop(WINDOW_WIDE, 0)}. Obie usuwają rytm. Przy oknie ${fmtInt(WINDOW_GOOD)} skok o ${fmtNum(STEP_SIZE, 1)} ms rozkłada się na ${dni(a.days, 0)}, od dnia ${fmtInt(a.first)} do ${fmtInt(a.last)}: w części przewidywalnej linia schodzi z ${fmtFixed(LEVEL, 1)} ms w dniu ${fmtInt(a.first - 1)} do ${fmtFixed(LEVEL + STEP_SIZE, 1)} ms w dniu ${fmtInt(a.last)}. Przy oknie ${fmtInt(WINDOW_WIDE)} — na ${dni(b.days, 0)}, aż do dnia ${fmtInt(b.last)}.`;
    },
    why: () =>
      `Zmiana rozmywa się na tyle dni, ile ma okno: w dniu ${fmtInt(STEP_AT + WEEK)} okno ${fmtInt(WINDOW_WIDE)} dni zawiera jeszcze ${dni(WINDOW_WIDE - WEEK - 1, 0)} sprzed wdrożenia. Przy oknie ${fmtInt(WINDOW_WIDE)} nagły skok wygląda jak powolny spadek przez cztery tygodnie — dla szefa to inna historia. Okno ${fmtInt(WINDOW_GOOD)} to najkrótsze okno, które usuwa rytm, więc rozmywa najmniej. Następny krok pokazuje metodę, która nie ma okna wcale.`,
    formulas: (s) => {
      const m = smoothMA(s.daily, WINDOW_GOOD);
      const step = Math.abs(STEP_SIZE);
      const per = (k: number, d: number): LiveFormula => ({
        result: { label: `zjazd linii na dzień przy oknie ${fmtInt(k)}`, value: step / k, text: fmtFixed(step / k, d), tag: k === WINDOW_GOOD ? 'wygladzona' : 'wygladzona-2' },
        expr: [{ label: 'wielkość skoku', value: step, text: fmtNum(step, 2) }, '/', { label: 'długość okna', value: k, text: fmtInt(k) }],
      });
      return [
        per(WINDOW_GOOD, 2),
        per(WINDOW_WIDE, 3),
        changeFormula(m[STEP_AT - 1], m[STEP_AT + WINDOW_GOOD - 1], `zmiana w danych, okno ${fmtInt(WINDOW_GOOD)}`, [dzien(STEP_AT - 1), dzien(STEP_AT + WINDOW_GOOD - 1)]),
      ];
    },
    apply: (s) => ({ ...s, phase: 'cena' }),
  },
  {
    id: 'wykladnicze',
    title: 'Wygładzanie wykładnicze',
    what: (s) =>
      `Druga metoda nie ma okna. Każdy dzień liczymy jednym wzorem: wartość wygładzona dziś = współczynnik × pomiar dziś + (1 − współczynnik) × wartość wygładzona wczoraj. Linia startuje od pierwszego pomiaru. To [[wygładzanie wykładnicze]] (exponential smoothing). Współczynnik ustawiasz suwakiem pod kartą — teraz ${ALPHA_TEXT(s.alpha)}. Przy nim zostaje wahanie ${fmtFixed(rangeEW(s.alpha), 2)} ms, a ${fmtInt(SHARE_90 * 100)}% skoku widać po ${dniMsc(daysTo90(s.alpha))}.`,
    why: (s) =>
      `Wczorajsza wartość wygładzona zawiera przedwczorajszą, ta — jeszcze wcześniejszą, i tak dalej. Dzisiejszy wynik to więc [[średnia ważona]] wszystkich dotychczasowych dni, z wagą malejącą wstecz: dziś ${ALPHA_TEXT(s.alpha)}, wczoraj ${fmtNum(s.alpha * (1 - s.alpha), 4)}, przedwczoraj ${fmtNum(s.alpha * (1 - s.alpha) ** 2, 4)}. Metoda nie wie, że tydzień ma ${dni(WEEK, 0)}, więc rytmu nie usuwa do zera. Za gładkość płaci opóźnieniem: przy współczynniku ${ALPHA_TEXT(ALPHA_LOW)} zostaje ${fmtFixed(rangeEW(ALPHA_LOW), 2)} ms wahania, ale ${fmtInt(SHARE_90 * 100)}% skoku widać dopiero po ${dniMsc(daysTo90(ALPHA_LOW))}; przy ${ALPHA_TEXT(ALPHA_HIGH)} — ${fmtFixed(rangeEW(ALPHA_HIGH), 2)} ms i ${dni(daysTo90(ALPHA_HIGH))}. ${
        s.alpha > shareMA(WINDOW_GOOD, 1)
          ? `Za to rusza od razu: w dniu zmiany linia pokazuje ${ALPHA_TEXT(s.alpha)} skoku, a średnia krocząca z ${dniDop(WINDOW_GOOD, 0)} tylko 1/${fmtInt(WINDOW_GOOD)} ≈ ${fmtNum(shareMA(WINDOW_GOOD, 1), 2)}.`
          : `Przy tak małym współczynniku rusza nawet wolniej niż średnia krocząca z ${dniDop(WINDOW_GOOD, 0)}: w dniu zmiany pokazuje ${ALPHA_TEXT(s.alpha)} skoku, a średnia 1/${fmtInt(WINDOW_GOOD)} ≈ ${fmtNum(shareMA(WINDOW_GOOD, 1), 2)}.`
      }`,
    formulas: (s) => [ewFormula(s.daily, s.alpha, STEP_AT), rangeFormula(weeklyRangeEW(s.alpha), `wygładzaniu ze współczynnikiem ${ALPHA_TEXT(s.alpha)}`), days90Formula(s.alpha)],
    controls: ['alfa'],
    apply: (s, env) => ({ ...s, phase: 'wykladnicze', alpha: round2(numParam(env, 'alfa', ALPHA_DEMO)) }),
    animate: { duration: 5, frame: ewFrame, lead: 'Linia wygładzona rośnie dzień po dniu od pierwszego pomiaru.' },
  },
  {
    id: 'doba',
    title: 'Rytm dobowy',
    what: (s) => {
      const p = dailyProfile(s.hourly);
      return `Nowy wykres: liczba sesji w każdej godzinie przez ${dni(p.days, 0)}. Każda cienka linia to jedna doba — nad ranem garstka sesji na godzinę, wieczorem setki. Wzór, który powtarza się co ${godzin(HOURS, 0)}, to [[rytm dobowy]] (daily seasonality). Gruba linia to średnia z ${dniDop(p.days, 0)} dla każdej godziny doby: [[profil dobowy]] (daily profile). O ${fmtInt(PEAK_HOUR)}:00 wychodzi ${fmtFixed(p.means[PEAK_HOUR], 1)}, o ${fmtInt(LOW_HOUR)}:00 — ${fmtFixed(p.means[LOW_HOUR], 1)} sesji na godzinę.`;
    },
    why: (s) => {
      const p = dailyProfile(s.hourly);
      return `To ten sam pomysł co okno ${dni(WEEK, 0)}, tylko okres ma ${godzin(HOURS, 0)}: średnia krocząca z ${fmtCountCase(HOURS, 'godziny', 'godzin')} usuwa dobę, a średnia „po godzinie doby” pokazuje sam rytm. ${dni(p.days, 0)} to dokładnie ${fmtInt(p.days / WEEK)} pełne tygodnie, więc każda godzina ma tyle samo weekendów i rytm tygodnia się znosi. Generator ma średnio ${fmtNum(hourlyTruth(PEAK_HOUR), 1)} sesji o ${fmtInt(PEAK_HOUR)}:00 i ${fmtNum(hourlyTruth(LOW_HOUR), 1)} o ${fmtInt(LOW_HOUR)}:00 — profil z ${dniDop(p.days, 0)} trafia blisko, ale nie co do sesji.`;
    },
    formulas: (s) => {
      const p = dailyProfile(s.hourly);
      const f = (h: number, tag: string): LiveFormula => ({
        result: { label: `profil dobowy, ${fmtInt(h)}:00`, value: p.means[h], text: fmtFixed(p.means[h], 1), tag },
        expr: [{ label: `suma sesji o ${fmtInt(h)}:00 we wszystkich dniach`, value: p.sums[h], text: fmtInt(p.sums[h]), tag }, '/', { label: 'liczba dni', value: p.days, text: fmtInt(p.days) }],
      });
      return [f(PEAK_HOUR, 'szczyt'), f(LOW_HOUR, 'dolek')];
    },
    apply: (s) => ({ ...s, phase: 'doba' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const m = smoothMA(s.daily, WINDOW_GOOD);
      const b = STEP_AT - 1;
      const a = STEP_AT + WINDOW_GOOD - 1;
      return `Wykres dzienny wygładzamy średnią kroczącą z ${dniDop(WINDOW_GOOD, 0)}. Rytm tygodnia znika całkowicie, szum maleje, a wdrożenie widać jako zjazd z ${ms(m[b])} ms w dniu ${fmtInt(b)} na ${ms(m[a])} ms w dniu ${fmtInt(a)} — w tygodniu po dniu ${fmtInt(STEP_AT)}. W części przewidywalnej to zjazd z ${fmtFixed(LEVEL, 1)} na ${fmtFixed(LEVEL + STEP_SIZE, 1)} ms.`;
    },
    why: () =>
      `Szersze okno ukryłoby datę zmiany, a wygładzanie wykładnicze zostawiłoby falowanie albo spóźniłoby się o tygodnie. Średnia krocząca tylko opisuje dane. Czy zmiana jest prawdziwa, a nie przypadkowa, i ile wynosi razem z niepewnością — to lekcje 7.1 i 11.7.`,
    formulas: (s) => {
      const m = smoothMA(s.daily, WINDOW_GOOD);
      const b = STEP_AT - 1;
      const a = STEP_AT + WINDOW_GOOD - 1;
      return [
        windowSumFormula(s.daily, b, WINDOW_GOOD, `poziom przed: średnia krocząca, ${dzien(b)}`),
        windowSumFormula(s.daily, a, WINDOW_GOOD, `poziom po: średnia krocząca, ${dzien(a)}`),
        changeFormula(windowMeanShown(s.daily, b, WINDOW_GOOD).mean, windowMeanShown(s.daily, a, WINDOW_GOOD).mean, 'zmiana po wdrożeniu', ['poziom przed', 'poziom po']),
      ].map((f, i) => (i === 2 ? { ...f, note: `Część przewidywalna: ${fmtNum(STEP_SIZE, 1)} ms. Różnica bierze się z szumu w obu tygodniach (dokładnie ${ms(m[a] - m[b])} ms bez zaokrągleń).` } : f));
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.16: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem (tests/lessons/1.16.test.ts, „przebieg domyślny”): weekend wyżej w każdym tygodniu,
 * zmiana średniej kroczącej 7 dni blisko −1,8 ms, wszystkie dni w zakresie osi, profil dobowy typowy.
 */
export const DEFAULT_SEED_1_16 = 13;

const lesson: Lesson<State> = {
  id: '1.16',
  title: 'Jak wygładzić wykres, żeby zostało to, co ważne?',
  part: 1,
  level: 'rdzeń',
  requires: ['0.4', '1.1', '1.13'],
  defaultSeed: DEFAULT_SEED_1_16,
  question: () =>
    `Pulpit pokazuje średni dzienny czas klatki w Arenie przez ${fmtInt(WEEKS)} tygodni. Linia skacze w górę w każdy weekend, a w połowie okresu — w dniu ${fmtInt(STEP_AT)} — wdrożono build ${BUILD}. Szef prosi: „wygładź ten wykres, żeby było widać, czy po wdrożeniu coś się zmieniło”. **Jak wygładzić, żeby zniknął rytm tygodnia, a nie zniknęła zmiana?**`,
  params: [
    { id: 'prawda', label: 'Pokaż część przewidywalną', help: 'Przerywane schodki: wartość z generatora bez szumu.', kind: 'toggle', default: true },
    {
      id: 'okno',
      label: 'Długość okna',
      help: 'Z ilu ostatnich dni liczymy średnią kroczącą.',
      kind: 'slider',
      default: WINDOW_GOOD,
      min: WINDOW_SLIDER.min,
      max: WINDOW_SLIDER.max,
      step: WINDOW_SLIDER.step,
      format: (v) => dni(v, 0),
    },
    {
      id: 'alfa',
      label: 'Współczynnik wygładzania',
      help: 'Waga dzisiejszego pomiaru. Mniejszy — gładziej, ale później.',
      kind: 'slider',
      default: ALPHA_DEMO,
      min: ALPHA_SLIDER.min,
      max: ALPHA_SLIDER.max,
      step: ALPHA_SLIDER.step,
      format: (v) => ALPHA_TEXT(v),
    },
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

/** Do testów i innych plików lekcji. */
export { view as lessonView };
