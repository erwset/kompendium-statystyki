/**
 * LEKCJA 2.6 „Co najmniej raz” — szansa, że zdarzenie zajdzie choć raz w serii niezależnych powtórzeń.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe (Tunel 0,3; błąd 0,001; 5 000 sesji dziennie), rachunki i losowanie dni,
 *   scene.ts   — wykres, kwadrat dwóch wejść, pasek przetrwania, kalendarz, złożenie sceny,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + n z suwaka kroku 5 + surowe wyniki losowania roku (liczba sesji z błędem w każdym z 365 dni).
 * Wszystko poza kalendarzem to rachunek bez losowania.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import { ease, lerp, phase } from '../../engine/anim';
import type { BlockItem, Env, FormulaTerm, LabelItem, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  APPROX_LIMIT,
  DAY_NONE,
  DAY_SESSIONS,
  ENTRIES_TEN,
  ENTRIES_THREE,
  ENTRIES_TWO,
  GUESS_HIT,
  GUESS_NEAR,
  N_HALF,
  N_HIGH,
  N_MAX,
  N_STEP_DEFAULT,
  N_STEP_VALUES,
  ONE_IN,
  P_CLIP,
  P_ERR,
  STEP_ORDER,
  STREAM_YEAR,
  TESTER_N,
  T_HALF,
  T_HIGH,
  YEAR_DAYS,
  YEAR_TYPICAL,
  YEAR_TYPICAL_SHARE,
  atLeast,
  drawDays,
  none,
  roundTo,
  stepNo,
  zeroDays,
  type StepId,
} from './model';
import {
  CAL_YEAR,
  CAM,
  CHART_STEPS,
  P4,
  P5,
  SURV,
  assemble,
  calendarBlocks,
  calendarCols,
  curveSeries,
  dni,
  fadd,
  fp,
  ft,
  legendLabel,
  markerParts,
  pair,
  rowY,
  sesjachLoc,
  sesji,
  squareBlocks,
  squareLabels,
  survX,
  survivalBlocks,
  thresholdParts,
  titleLabel,
  wejsc,
  wejsciachLoc,
  xOf,
  yOf,
  type Piece,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Liczba sesji z suwaka kroku 5 (w innych krokach nieużywana). */
  n: number;
  /** Rok: liczba sesji z błędem w każdym dniu (po DAY_SESSIONS sesji). */
  days: number[];
}

export const PREDICT_HALF = '2.6-p-polowa';

function setup(env: Env): State {
  return { phase: 'pytanie', n: N_STEP_DEFAULT, days: drawDays(env.rng(STREAM_YEAR), YEAR_DAYS, P_ERR, DAY_SESSIONS) };
}

/** Wartość suwaka n, dociągnięta do najbliższej dozwolonej. */
function sliderN(env: Env): number {
  const v = env.params.n;
  if (typeof v !== 'number' || !Number.isFinite(v)) return N_STEP_DEFAULT;
  let best = N_STEP_VALUES[0];
  for (const x of N_STEP_VALUES) if (Math.abs(x - v) < Math.abs(best - v)) best = x;
  return best;
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
const P = fp(P_ERR);
const Q = fp(1 - P_ERR);
const PC = ft(P_CLIP);
const QC = ft(1 - P_CLIP);
const ADD_TAG = 'dodawanie';

/** Rok: dni bez błędu i z błędem. */
export const blueDays = (s: State): number => zeroDays(s.days);

// ───────────────────────────── liczby pokazane ─────────────────────────────

/** Para z krzywej błędu przy n sesjach (cztery miejsca). */
const errPair = (n: number) => pair(none(P_ERR, n), P4);
/** Para dla całego dnia (pięć miejsc). */
const DAY = pair(DAY_NONE, P5);
/** Średnia liczba dni bez błędu w roku z pokazanej szansy: 365 × 0,00672. */
const YEAR_EXPECTED = YEAR_DAYS * DAY.none;
/** Co ile dni średnio dzień bez błędu: 1 / 0,00672. */
const EVERY_DAYS = 1 / DAY.none;
/** Dodawanie: n × p (dokładnie, bez zbędnych zer). */
const addText = (n: number): string => fadd(n * P_ERR);

// ───────────────────────────── obraz ─────────────────────────────

const CHART_TITLE_Y = 8.7;
const CHART_LEGEND_Y = -9.3;
const LEGEND_FULL = `niebieska: ani razu · pomarańczowa: co najmniej raz · szara przerywana: n × ${P}`;
const LEGEND_TWO = 'niebieska: ani razu · pomarańczowa: co najmniej raz';

function marker(n: number, withLine: boolean, opacity = 1) {
  const pr = errPair(n);
  return markerParts(CHART_STEPS, { n, ...pr, add: withLine ? { value: n * P_ERR, text: addText(n) } : null }, opacity);
}

/** Wykres kroków: krzywe, opcjonalnie prosta dodawania, kreska w n. */
function chartView(o: { n: number | null; line: boolean; title: string; caption: string; extraSeries?: LineSeries[]; extraLabels?: LabelItem[]; extraDots?: BlockItem[]; curves?: boolean }): SceneSpec {
  const curves = o.curves ?? true;
  const m = o.n !== null ? marker(o.n, o.line) : { series: [], dots: [], labels: [] };
  return assemble({
    camera: CAM,
    frame: CHART_STEPS,
    series: [...curveSeries(CHART_STEPS, { p: P_ERR, none: curves, least: curves, line: o.line }), ...m.series, ...(o.extraSeries ?? [])],
    dots: [...m.dots, ...(o.extraDots ?? [])],
    labels: [titleLabel(o.title, CHART_TITLE_Y), ...(curves ? [legendLabel(o.line ? LEGEND_FULL : LEGEND_TWO, CHART_LEGEND_Y)] : []), ...m.labels, ...(o.extraLabels ?? [])],
    caption: o.caption,
  });
}

/** Krok 6: progi 50% i 95%, miejsca przecięcia krzywej (accent) i prostej (szare). */
function inverseView(): SceneSpec {
  const f = CHART_STEPS;
  const t1 = thresholdParts(f, T_HALF, 'pol', fmtPct(T_HALF));
  const t2 = thresholdParts(f, T_HIGH, 'wys', fmtPct(T_HIGH));
  const vline = (key: string, n: number, v: number): LineSeries => ({ key, points: [[xOf(f, n), f.y0, 0.07], [xOf(f, n), yOf(f, v), 0.07]], color: 'accent', width: 2.5, tags: ['n'] });
  const dot = (key: string, n: number, v: number, color: 'accent' | 'neutral', info: string): BlockItem => ({ key, pos: [xOf(f, n), yOf(f, v), 0.12], size: 0.32, color, tags: [color === 'accent' ? 'n' : ADD_TAG], info });
  const lab = (key: string, n: number, v: number, text: string, below: boolean): LabelItem => ({
    key,
    pos: [xOf(f, n) + (below ? 0.2 : -0.2), yOf(f, v) + (below ? -0.45 : 0.45), 0.1],
    text,
    style: below ? 'value' : 'muted',
    color: below ? 'accent' : 'neutral',
    anchor: below ? 'left' : 'right',
    tags: [below ? 'n' : ADD_TAG],
    keepLit: true,
  });
  const nAdd = (v: number): number => v / P_ERR;
  return chartView({
    n: null,
    line: true,
    title: `ile sesji, żeby szansa co najmniej jednego błędu przekroczyła próg`,
    caption: `Pozioma kreska ${fmtPct(T_HALF)}: krzywa przecina ją przy ${fmtInt(N_HALF)} sesjach, prosta dodawania przy ${fmtInt(nAdd(T_HALF))}. Kreska ${fmtPct(T_HIGH)}: ${fmtInt(N_HIGH)} kontra ${fmtInt(nAdd(T_HIGH))}.`,
    extraSeries: [t1.series, t2.series, vline('m-pol', N_HALF, T_HALF), vline('m-wys', N_HIGH, T_HIGH)],
    extraLabels: [
      t1.label,
      t2.label,
      lab('l-pol', N_HALF, T_HALF, fmtInt(N_HALF), true),
      lab('l-wys', N_HIGH, T_HIGH, fmtInt(N_HIGH), true),
      lab('l-pol-dod', nAdd(T_HALF), T_HALF, fmtInt(nAdd(T_HALF)), false),
      lab('l-wys-dod', nAdd(T_HIGH), T_HIGH, fmtInt(nAdd(T_HIGH)), false),
    ],
    extraDots: [
      dot('d-pol', N_HALF, T_HALF, 'accent', `${fmtInt(N_HALF)} sesji: krzywa przekracza ${fmtPct(T_HALF)}`),
      dot('d-wys', N_HIGH, T_HIGH, 'accent', `${fmtInt(N_HIGH)} sesji: krzywa przekracza ${fmtPct(T_HIGH)}`),
      dot('d-pol-dod', nAdd(T_HALF), T_HALF, 'neutral', `${fmtInt(nAdd(T_HALF))} sesji: prosta dodawania przecina ${fmtPct(T_HALF)}`),
      dot('d-wys-dod', nAdd(T_HIGH), T_HIGH, 'neutral', `${fmtInt(nAdd(T_HIGH))} sesji: prosta dodawania przecina ${fmtPct(T_HIGH)}`),
    ],
  });
}

// kwadrat (krok 2)
const SQ_TITLE_Y = 8.4;
const SQ_LEGEND_Y = -7.3;
function squareView(opacity = 1): SceneSpec {
  return assemble({
    camera: CAM,
    frame: null,
    blocks: squareBlocks(opacity),
    labels: [
      ...squareLabels(opacity),
      titleLabel(`${wejsc(ENTRIES_TWO)} do Tunelu: pole = szansa`, SQ_TITLE_Y, opacity),
      legendLabel('pomarańczowy kształt L: przycięcie co najmniej raz · niebieski: oba wejścia gładko', SQ_LEGEND_Y, opacity),
    ],
    caption: `Kwadrat jednostkowy dwóch wejść. Kształt L ma pole ${ft(atLeast(P_CLIP, ENTRIES_TWO))}, niebieski kwadrat ${ft(none(P_CLIP, ENTRIES_TWO))}.`,
  });
}

// pasek przetrwania (kroki 3–4)
const SURV_TITLE_Y = 8.4;
const cutOf = (k: number): number => P_CLIP * (1 - P_CLIP) ** (k - 1);
const survAfter = (k: number): number => (1 - P_CLIP) ** k;

/** Kawałki 1…m, każdy w swoim rzędzie (krok 3) albo wszystkie w rzędzie 1 (krok 4). */
function piecesFor(m: number, ownRows: boolean): Piece[] {
  return Array.from({ length: m }, (_, i) => ({ k: i + 1, from: survAfter(i + 1), to: survAfter(i), y: rowY(ownRows ? i + 1 : 1) }));
}

/** Klamra pod kawałkami: od końca paska do 1 — razem ścięte = co najmniej raz. */
function bracket(m: number, y: number, opacity = 1): { series: LineSeries; label: LabelItem } {
  const a = survX(survAfter(m));
  const b = survX(1);
  return {
    series: { key: 'klamra', points: [[a, y + 0.3, 0.05], [a, y, 0.05], [b, y, 0.05], [b, y + 0.3, 0.05]], color: 'accent', width: 2.5, opacity, tags: ['co-najmniej'] },
    label: {
      key: 'klamra',
      pos: [(a + b) / 2, y - 0.5, 0.1],
      text: m <= ENTRIES_THREE ? `razem ścięte: ${Array.from({ length: m }, (_, i) => ft(cutOf(i + 1))).join(' + ')} = ${ft(1 - survAfter(m))}` : `razem ścięte, czyli co najmniej raz: ${ft(1 - roundTo(survAfter(m), 3))}`,
      style: 'value',
      color: 'accent',
      tags: ['co-najmniej'],
      opacity,
      keepLit: true,
    },
  };
}

function survLabels(m: number, ownRows: boolean, shownPieces: number, opacity = 1): LabelItem[] {
  const len = survAfter(shownPieces);
  const out: LabelItem[] = [
    { key: 'pasek', pos: [SURV.x0 - 0.1, SURV.y + 0.95, 0.1], text: `jeszcze bez przycięcia: ${ownRows ? ft(len) : fmtFixed(len, 3)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['ani-razu'], opacity, keepLit: true },
    { key: 'tor', pos: [SURV.x0 + SURV.w + 0.1, SURV.y + 0.95, 0.1], text: 'cała długość = 1', style: 'muted', anchor: 'right', opacity, keepLit: true },
  ];
  if (ownRows) {
    for (let k = 1; k <= Math.min(m, shownPieces); k++) {
      out.push({ key: `cut-${k}`, pos: [survX(survAfter(k)) - 0.2, rowY(k), 0.1], text: `wejście nr ${fmtInt(k)}: ${ft(cutOf(k))}`, style: 'value', color: 'orange', anchor: 'right', tags: [`cut-${k}`], opacity, keepLit: true });
    }
  } else {
    out.push({ key: 'cut-wiersz', pos: [SURV.x0 - 0.1, rowY(1) + 0.95, 0.1], text: `ścięte przy ${wejsciachLoc(m)}, kolejne kawałki na zmianę jaśniejsze`, style: 'muted', anchor: 'left', opacity, keepLit: true });
  }
  return out;
}

function survivalView(m: number, ownRows: boolean): SceneSpec {
  const br = bracket(m, rowY(ownRows ? m : 1) - 1.1);
  return assemble({
    camera: CAM,
    frame: null,
    blocks: survivalBlocks(survAfter(m), piecesFor(m, ownRows)),
    series: [br.series],
    labels: [titleLabel(`pasek przetrwania: ${wejsc(m)} do Tunelu`, SURV_TITLE_Y), ...survLabels(m, ownRows, m), br.label],
    caption: ownRows
      ? `Pasek „jeszcze bez przycięcia” po ${wejsciachLoc(m)}: ${ft(survAfter(m))}. Pod nim ścięte kawałki, każdy przy swoim wejściu.`
      : `Po ${wejsciachLoc(m)} z paska zostaje ${fmtFixed(survAfter(m), 3)}. Ścięte kawałki leżą w jednym rzędzie.`,
  });
}

// kalendarz (krok 7)
const CAL_TITLE_Y = 4.4;
const CAL_COUNT_Y = -1.0;
const CAL_LEGEND_Y = -2.4;
function calendarLabels(s: State, opacity = 1): LabelItem[] {
  const blue = blueDays(s);
  const x1 = CAL_YEAR.x0 + calendarCols(CAL_YEAR, YEAR_DAYS) * CAL_YEAR.pitch;
  return [
    titleLabel(`rok: ${dni(YEAR_DAYS)}, każdy po ${sesji(DAY_SESSIONS)}`, CAL_TITLE_Y, opacity),
    { key: 'cal-bez', pos: [CAL_YEAR.x0, CAL_COUNT_Y, 0.1], text: `bez błędu: ${dni(blue)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['bez-bledu'], opacity, keepLit: true },
    { key: 'cal-z', pos: [x1, CAL_COUNT_Y, 0.1], text: `z błędem: ${dni(YEAR_DAYS - blue)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['z-bledem'], opacity, keepLit: true },
    legendLabel('klocek = dzień · pomarańczowy: co najmniej jeden błąd · niebieski: dzień bez błędu', CAL_LEGEND_Y, opacity),
  ];
}
function calendarView(s: State): SceneSpec {
  const blue = blueDays(s);
  return assemble({
    camera: CAM,
    frame: null,
    blocks: calendarBlocks(CAL_YEAR, YEAR_DAYS, s.days),
    labels: calendarLabels(s),
    caption: `Rok z symulacji: ${dni(blue)} bez błędu, ${dni(YEAR_DAYS - blue)} z co najmniej jednym błędem.`,
  });
}

function view(s: State, _env: Env): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
    case 'zgadnij':
      return chartView({ n: null, line: false, curves: false, title: 'szansa co najmniej jednego błędu a liczba sesji', caption: 'Pusty wykres: oś pozioma to liczba sesji, oś pionowa to szansa.' });
    case 'dwa':
      return squareView();
    case 'trzy':
      return survivalView(ENTRIES_THREE, true);
    case 'regula':
      return survivalView(ENTRIES_TEN, false);
    case 'krzywa': {
      const pr = errPair(s.n);
      return chartView({ n: s.n, line: true, title: `rzadki błąd: szansa ${P} w każdej sesji`, caption: `Przy ${sesjachLoc(s.n)}: co najmniej raz ${pr.leastText}, dodawanie ${addText(s.n)}.` });
    }
    case 'odwrocone':
      return inverseView();
    case 'rok':
      return calendarView(s);
    case 'odpowiedz': {
      const pr = errPair(TESTER_N);
      return chartView({ n: TESTER_N, line: false, title: `przegląd ${sesji(TESTER_N)} po poprawce`, caption: `Przy ${sesjachLoc(TESTER_N)} szansa, że błąd nie pokaże się ani razu, to ${pr.noneText}.` });
    }
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Obraz z wszystkimi kryciami pomnożonymi przez f (znikający obraz poprzedniego kroku). */
function fade(spec: SceneSpec, f: number): SceneSpec {
  return {
    ...spec,
    actors: spec.actors.map((a) => {
      switch (a.kind) {
        case 'blocks':
          return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * f })) };
        case 'lines':
          return { ...a, series: a.series.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * f })) };
        case 'labels':
          return { ...a, items: a.items.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * f })) };
        default:
          return { ...a, opacity: (a.opacity ?? 1) * f };
      }
    }),
  };
}

/** Dokłada do obrazu klocki, linie i podpisy (podpis o tym samym kluczu zastępuje stary). */
function overlay(base: SceneSpec, add: { blocks?: BlockItem[]; series?: LineSeries[]; labels?: LabelItem[] }, caption: string): SceneSpec {
  const keys = new Set((add.labels ?? []).map((l) => l.key));
  return {
    ...base,
    caption,
    actors: base.actors.map((a) => {
      if (a.kind === 'blocks' && a.id === 'klocki') return { ...a, items: [...a.items, ...(add.blocks ?? [])] };
      if (a.kind === 'lines') return { ...a, series: [...a.series, ...(add.series ?? [])] };
      if (a.kind === 'labels') return { ...a, items: [...a.items.filter((l) => !keys.has(l.key)), ...(add.labels ?? [])] };
      return a;
    }),
  };
}

/** Obraz stanu sprzed kroku — liczony raz na stan (klatka animacji ma być szybka). */
const viewCache = new WeakMap<State, SceneSpec>();
function cachedView(s: State, env: Env): SceneSpec {
  let v = viewCache.get(s);
  if (!v) {
    v = view(s, env);
    viewCache.set(s, v);
  }
  return v;
}

/**
 * Krok 3: kwadrat gaśnie, pojawia się pasek długości 1. Przy każdym z trzech wejść pasek kurczy się do 0,7
 * poprzedniej długości, a odcięty kawałek (pomarańczowy) zjeżdża do własnego rzędu.
 */
function survivalFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const IN = 0.15;
  const a = phase(t, 0, IN);
  const span = (1 - IN) / ENTRIES_THREE;
  let len = 1;
  let done = 0;
  const pieces: Piece[] = [];
  for (let k = 1; k <= ENTRIES_THREE; k++) {
    const u = phase(t, IN + (k - 1) * span, IN + k * span);
    if (u <= 0) break;
    const shrink = ease(phase(u, 0, 0.45));
    const drop = ease(phase(u, 0.5, 1));
    const before = survAfter(k - 1);
    const after = survAfter(k);
    len = lerp(before, after, shrink);
    pieces.push({ k, from: len, to: before, y: lerp(SURV.y, rowY(k), drop) });
    if (drop >= 1) done = k;
  }
  const base = fade(cachedView(prev, env), 1 - a);
  return overlay(
    base,
    { blocks: survivalBlocks(len, pieces, a), labels: [titleLabel(`pasek przetrwania: ${wejsc(ENTRIES_THREE)} do Tunelu`, SURV_TITLE_Y, a), ...survLabels(ENTRIES_THREE, true, done, a)] },
    'Pasek „jeszcze bez przycięcia” kurczy się przy każdym wejściu; ścięty kawałek zjeżdża w dół.',
  );
}

/** Krok 7: wykres gaśnie, dni kalendarza zapalają się po kolei kolorami z symulacji. */
function calendarFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const a = phase(t, 0, 0.15);
  const filled = Math.floor(phase(t, 0.15, 0.95) * YEAR_DAYS);
  const base = fade(cachedView(prev, env), 1 - a);
  const labels = calendarLabels(next, a).filter((l) => l.key === 'tytul' || l.key === 'legenda');
  return overlay(base, { blocks: calendarBlocks(CAL_YEAR, YEAR_DAYS, next.days, filled, a), labels }, 'Dni roku zapalają się po kolei: pomarańczowy — był błąd, niebieski — dzień bez błędu.');
}

// ───────────────────────────── wzory ─────────────────────────────

const pTerm = (label: string, v: number, text: string, tag?: string): FormulaTerm => ({ label, value: v, text, ...(tag ? { tag } : {}) });
const intTerm = (label: string, v: number, tag?: string): FormulaTerm => pTerm(label, v, fmtInt(v), tag);

/** „ani razu = (1 − p) do potęgi n” z d miejscami. */
function noneFormula(label: string, p: number, pLabel: string, n: number, nLabel: string, d: number, tag = 'ani-razu'): LiveFormula {
  const pr = pair(none(p, n), d);
  return { result: pTerm(label, none(p, n), pr.noneText, tag), expr: ['(', '1', '−', pTerm(pLabel, p, fp(p)), ')', 'do potęgi', intTerm(nLabel, n)] };
}
/** „co najmniej raz = 1 − (1 − p) do potęgi n” z d miejscami. */
function leastFormula(label: string, p: number, pLabel: string, n: number, nLabel: string, d: number, tag = 'co-najmniej'): LiveFormula {
  const pr = pair(none(p, n), d);
  return { result: pTerm(label, atLeast(p, n), pr.leastText, tag), expr: ['1', '−', '(', '1', '−', pTerm(pLabel, p, fp(p)), ')', 'do potęgi', intTerm(nLabel, n)] };
}

// ───────────────────────────── predykcja ─────────────────────────────

const ADD_HALF = Math.round(T_HALF / P_ERR);

const predictHalf: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_HALF,
  title: 'ile sesji do połowy',
  prompt: `Błąd krytyczny trafia średnio 1 sesję na ${fmtInt(ONE_IN)}, niezależnie od innych sesji. **Ile sesji trzeba, żeby szansa co najmniej jednego błędu przekroczyła ${fmtPct(T_HALF)}?** Wpisz liczbę sesji.`,
  input: { type: 'number', min: 1, max: N_MAX, step: 1, unit: 'sesji', format: (v) => sesji(v) },
  hints: [
    'Zastanów się, czy każda kolejna sesja dokłada do szansy „co najmniej jeden błąd” tyle samo, co pierwsza.',
    'Łatwiej policzyć szansę, że błędu nie będzie ani razu: wtedy każda sesja po kolei musi przejść bez błędu.',
    `Przy każdej sesji szansa „wciąż bez błędu” mnoży się przez ${Q}. Szukasz liczby sesji, przy której ten iloczyn spadnie poniżej połowy.`,
  ],
  explanation: `Szanse kolejnych sesji się nie dodają. Szansa „ani razu” to ${Q} pomnożone przez siebie tyle razy, ile jest sesji, i spada poniżej połowy dopiero przy ${sesjachLoc(N_HALF)}. Dzielenie ${fmtNum(T_HALF)} / ${P} = ${fmtInt(ADD_HALF)} zakłada dodawanie, które przy takim n już zawyża.`,
  reveal(answer) {
    const a = Math.round(Number(answer));
    const miss = Math.abs(a - N_HALF);
    const verdict = miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
    const at = (n: number): string => errPair(Math.max(1, Math.min(N_MAX, n))).leastText;
    let comment: string;
    if (miss <= GUESS_HIT) comment = `Tak. Przy ${sesjachLoc(N_HALF)} szansa co najmniej jednego błędu to ${at(N_HALF)}, a przy ${sesjachLoc(N_HALF - 1)} jeszcze ${at(N_HALF - 1)}.`;
    else if (Math.abs(a - ADD_HALF) <= GUESS_HIT / 2)
      comment = `${fmtInt(ADD_HALF)} to ${fmtInt(ADD_HALF)} × ${P} = ${fmtNum(T_HALF)}, czyli dodawanie szans. Przy ${sesjachLoc(ADD_HALF)} szansa co najmniej jednego błędu wynosi dopiero ${at(ADD_HALF)}: dodawanie liczy kilka razy przypadki, w których błąd trafił dwie albo więcej sesji. Połowę krzywa przekracza przy ${sesjachLoc(N_HALF)}.`;
    else if (a < N_HALF) comment = `Za mało: przy ${sesjachLoc(a)} szansa co najmniej jednego błędu to ${at(a)}, jeszcze poniżej połowy. Krzywa przekracza ${fmtPct(T_HALF)} przy ${sesjachLoc(N_HALF)}.`;
    else comment = `Za dużo: połowę przekracza już ${sesji(N_HALF)}. Przy ${sesjachLoc(a)} szansa to ${at(a)}.`;
    return { truthText: sesji(N_HALF), verdict, comment };
  },
  revealAt: 'odwrocone',
  samples: { correct: N_HALF, wrong: ADD_HALF },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'zgadnij',
    title: 'Zgadnij, zanim policzysz',
    what: `Rysujemy pusty wykres, na którym pojawi się odpowiedź. Oś pozioma to liczba sesji, od 0 do ${fmtInt(N_MAX)}. Oś pionowa to szansa, od 0 do 1. Twój typ zostaje zapisany — zestawimy go z rachunkiem w kroku ${krok('odwrocone')}.`,
    why: 'Typ zapisany przed rachunkiem pokaże, ile warta jest intuicja „szanse sesji się dodają”. Zanim wykres się zapełni, rozbierzemy rachunek na prostszym przykładzie: dwóch wejściach do Tunelu.',
    predict: predictHalf,
    apply: (s) => ({ ...s, phase: 'zgadnij' }),
  },
  {
    id: 'dwa',
    title: 'Dwa wejścia do Tunelu',
    what: `Rozgrzewka z lekcji 2.1: przy wejściu do Tunelu obraz przycina się z szansą ${PC}, a kolejne wejścia są [[niezależność|niezależne]] (independent). Awatar wchodzi dwa razy. Rysujemy [[kwadrat jednostkowy]]: pionowy pomarańczowy pas z lewej to przycięcie przy wejściu 1 (szerokość ${PC}), poziomy pas u góry — przycięcie przy wejściu 2 (wysokość ${PC}). Razem tworzą kształt litery L: przycięcie [[co najmniej raz]] (at least once). Niebieski kwadrat w prawym dolnym rogu to oba wejścia gładko.`,
    why: `Pole L można policzyć z [[reguła dodawania|reguły dodawania]] (lekcja 2.3): dwa pasy minus ich [[część wspólna]], a część wspólna to iloczyn, bo wejścia są niezależne (lekcja 2.4). Ta sama liczba wychodzi krócej przez „nie”: 1 minus pole niebieskiego kwadratu, czyli [[zdarzenie przeciwne|zdarzenia przeciwnego]]. Przy trzecim wejściu reguła dodawania puchnie, a droga przez „nie” zostaje krótka — to zobaczymy w następnym kroku.`,
    formulas: () => [
      {
        result: pTerm('szansa przycięcia co najmniej raz', atLeast(P_CLIP, ENTRIES_TWO), ft(atLeast(P_CLIP, ENTRIES_TWO)), 'co-najmniej'),
        expr: [pTerm('przycięcie przy wejściu 1', P_CLIP, PC), '+', pTerm('przycięcie przy wejściu 2', P_CLIP, PC), '−', pTerm('przy wejściu 1', P_CLIP, PC, 'oba'), '×', pTerm('przy wejściu 2', P_CLIP, PC, 'oba')],
        note: 'Reguła dodawania: część wspólna (lewy górny róg) jest w obu pasach, więc odejmujemy ją raz.',
      },
      {
        result: pTerm('szansa przycięcia co najmniej raz', atLeast(P_CLIP, ENTRIES_TWO), ft(atLeast(P_CLIP, ENTRIES_TWO)), 'co-najmniej'),
        expr: ['1', '−', pTerm('gładko przy wejściu 1', 1 - P_CLIP, QC, 'ani-razu'), '×', pTerm('gładko przy wejściu 2', 1 - P_CLIP, QC, 'ani-razu')],
        note: `Droga przez „nie”: ${QC} × ${QC} = ${ft(none(P_CLIP, ENTRIES_TWO))} to pole niebieskiego kwadratu, oba wejścia gładko.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'dwa' }),
  },
  {
    id: 'trzy',
    title: 'Trzy wejścia: pasek przetrwania',
    what: `Pasek u góry to szansa, że awatar jeszcze ani razu się nie przyciął. Przed pierwszym wejściem ma długość 1. Przy każdym wejściu ${PC} tego, co zostało, odpada jako przycięcie: kawałek robi się pomarańczowy i zjeżdża w dół, a pasek kurczy się do ${QC} poprzedniej długości: 1 → ${ft(survAfter(1))} → ${ft(survAfter(2))} → ${ft(survAfter(3))}. Ścięte kawałki to ${ft(cutOf(1))}; ${ft(cutOf(2))} i ${ft(cutOf(3))}, razem ${ft(1 - survAfter(3))} — dokładnie tyle, ile paskowi brakuje do 1.`,
    why: `Przy każdym wejściu „przetrwanie” mnoży się przez tę samą liczbę ${QC}, więc po trzech wejściach zostaje ${QC} × ${QC} × ${QC}. Dodawanie dałoby ${PC} + ${PC} + ${PC} = ${ft(ENTRIES_THREE * P_CLIP)} — za dużo, bo liczy kilka razy awatary przycięte przy dwóch albo trzech wejściach. Ścięte kawałki na siebie nie nachodzą: drugi to ${PC} z tego, co przetrwało pierwsze wejście, a nie z całości. W następnym kroku zapiszemy to jednym wzorem dla dowolnej liczby wejść.`,
    formulas: () => [
      {
        result: pTerm(`szansa braku przycięcia w ${fmtInt(ENTRIES_THREE)} wejściach`, none(P_CLIP, ENTRIES_THREE), ft(none(P_CLIP, ENTRIES_THREE)), 'ani-razu'),
        expr: [pTerm('gładko przy wejściu 1', 1 - P_CLIP, QC), '×', pTerm('gładko przy wejściu 2', 1 - P_CLIP, QC), '×', pTerm('gładko przy wejściu 3', 1 - P_CLIP, QC)],
      },
      {
        result: pTerm('szansa przycięcia co najmniej raz', atLeast(P_CLIP, ENTRIES_THREE), ft(atLeast(P_CLIP, ENTRIES_THREE)), 'co-najmniej'),
        expr: ['1', '−', pTerm('szansa braku przycięcia', none(P_CLIP, ENTRIES_THREE), ft(none(P_CLIP, ENTRIES_THREE)), 'ani-razu')],
      },
      {
        result: pTerm('ścięte kawałki razem', atLeast(P_CLIP, ENTRIES_THREE), ft(atLeast(P_CLIP, ENTRIES_THREE)), 'co-najmniej'),
        expr: [pTerm('przy wejściu nr 1', cutOf(1), ft(cutOf(1)), 'cut-1'), '+', pTerm('przy wejściu nr 2', cutOf(2), ft(cutOf(2)), 'cut-2'), '+', pTerm('przy wejściu nr 3', cutOf(3), ft(cutOf(3)), 'cut-3')],
        note: `Kawałek przy wejściu nr k to ${PC} z tego, co zostało: ${PC} × ${QC} = ${ft(cutOf(2))}, ${PC} × ${QC} × ${QC} = ${ft(cutOf(3))}.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'trzy' }),
    animate: { duration: 6, frame: survivalFrame, lead: 'Kładziemy pasek długości 1: szansa, że awatar jeszcze ani razu się nie przyciął. Przy każdym wejściu odcinamy z niego część przycięć.' },
  },
  {
    id: 'regula',
    title: 'Reguła ogólna',
    what: `Zapisujemy jednym wzorem to, co pasek robił przy każdym wejściu: szansa co najmniej raz w n powtórzeniach = 1 − (1 − szansa w jednym powtórzeniu) do potęgi n. Sprawdzamy na ${wejsciachLoc(ENTRIES_TEN)}: pasek przetrwania kurczy się do ${fmtFixed(survAfter(ENTRIES_TEN), 3)}, a ścięte kawałki składają się w pomarańczowy rząd ${fmtFixed(1 - roundTo(survAfter(ENTRIES_TEN), 3), 3)}.`,
    why: 'Jedna linijka zastępuje wypisywanie wszystkich przypadków (przycięcie przy pierwszym wejściu, przy drugim, przy pierwszym i trzecim…). Działa pod dwoma warunkami: powtórzenia są niezależne i szansa w każdym jest taka sama. Teraz przenosimy wzór na rzadki błąd w sesjach.',
    formulas: () => [
      noneFormula(`szansa braku przycięcia w ${fmtInt(ENTRIES_TEN)} wejściach`, P_CLIP, 'szansa przycięcia przy jednym wejściu', ENTRIES_TEN, 'liczba wejść', 3),
      leastFormula('szansa przycięcia co najmniej raz', P_CLIP, 'szansa przycięcia przy jednym wejściu', ENTRIES_TEN, 'liczba wejść', 3),
    ],
    apply: (s) => ({ ...s, phase: 'regula' }),
  },
  {
    id: 'krzywa',
    title: 'Rzadki błąd na krzywej',
    what: (s) => {
      const pr = errPair(s.n);
      return `Zmieniamy przykład na błąd krytyczny z szansą ${P} na sesję. Przy tak małej szansie pasek przetrwania kurczyłby się niewidocznie, więc zamiast paska rysujemy wykres. Niebieska krzywa „ani razu” = ${Q} do potęgi n spada od 1, pomarańczowa „co najmniej raz” rośnie od 0; w każdym punkcie dają razem 1. Szara przerywana prosta to dodawanie: n × ${P}. Suwakiem przesuwasz pionową kreskę. Teraz ${sesji(s.n)}: co najmniej raz ${pr.leastText}, dodawanie ${addText(s.n)}.`;
    },
    why: (s) => {
      const pr = errPair(s.n);
      const add = s.n * P_ERR;
      const diff = fmtFixed(roundTo(add, P4) - pr.least, P4);
      const term = `[[przybliżenie rzadkiego zdarzenia]] (rare event approximation): gdy liczba sesji razy szansa jest mała, do ok. ${fmtNum(APPROX_LIMIT)}, dodawanie szans jest niegroźnym skrótem`;
      const end = `Następny krok odpowie na pytanie z kroku ${krok('zgadnij')}.`;
      if (add <= APPROX_LIMIT + 1e-12) return `Przy ${sesjachLoc(s.n)} n × p = ${addText(s.n)}, więc prosta i krzywa prawie się pokrywają: różnica ${diff}. To ${term}. Przesuń suwak dalej: prosta ucieka w górę i przy ${sesjachLoc(ONE_IN)} dochodzi do 1, a krzywa nie dojdzie nigdy. ${end}`;
      if (add <= 1) return `Przy ${sesjachLoc(s.n)} n × p = ${addText(s.n)}, więcej niż ${fmtNum(APPROX_LIMIT)}, i dodawanie zawyża już o ${diff}. Działa tylko ${term}. Dalej rozjazd rośnie, bo dodawanie liczy kilka razy przypadki, w których błąd trafił dwie albo więcej sesji. ${end}`;
      return `Przy ${sesjachLoc(s.n)} dodawanie daje ${addText(s.n)} — więcej niż 1, a szansy większej niż 1 nie ma. Krzywa „co najmniej raz” tylko zbliża się do 1. Dodawanie działa wyłącznie jako ${term}. ${end}`;
    },
    formulas: (s) => {
      const pr = errPair(s.n);
      const addV = roundTo(s.n * P_ERR, P4);
      return [
        leastFormula('szansa co najmniej jednego błędu', P_ERR, 'szansa błędu w jednej sesji', s.n, 'liczba sesji', P4),
        { result: pTerm('dodawanie szans', s.n * P_ERR, addText(s.n), ADD_TAG), expr: [intTerm('liczba sesji', s.n), '×', pTerm('szansa błędu w jednej sesji', P_ERR, P)] },
        {
          result: pTerm('o tyle dodawanie zawyża', addV - pr.least, fmtFixed(addV - pr.least, P4), ADD_TAG),
          expr: [pTerm('dodawanie szans', addV, fmtFixed(addV, P4), ADD_TAG), '−', pTerm('co najmniej raz', pr.least, pr.leastText, 'co-najmniej')],
        },
      ];
    },
    controls: ['n'],
    apply: (s, env) => ({ ...s, phase: 'krzywa', n: sliderN(env) }),
  },
  {
    id: 'odwrocone',
    title: 'Odwrócone pytanie',
    what: () => {
      const below = errPair(N_HALF - 1);
      return `Wracamy do pytania z kroku ${krok('zgadnij')}. Idziemy po krzywej sesja po sesji, aż szansa co najmniej jednego błędu przekroczy próg. ${fmtPct(T_HALF)} przekracza dopiero przy ${sesjachLoc(N_HALF)} (przy ${sesjachLoc(N_HALF - 1)} jest ${below.leastText}), a ${fmtPct(T_HIGH)} — przy ${sesjachLoc(N_HIGH)}. Dzielenie progu przez ${P} dałoby ${fmtInt(T_HALF / P_ERR)} i ${fmtInt(T_HIGH / P_ERR)}: tam te same progi przecina szara prosta dodawania.`;
    },
    why: `Pytanie „ile sesji, żeby zobaczyć błąd choć raz” liczymy z krzywej — przejściem po n albo suwakiem — a nie z dzielenia progu przez szansę. Dzielenie zakłada, że szanse sesji się dodają, a to prawda tylko przy małym n × p. Teraz wracamy do szefa: cały dzień to ${sesji(DAY_SESSIONS)}.`,
    formulas: () => [
      leastFormula(`szansa przy ${fmtInt(N_HALF)} sesjach`, P_ERR, 'szansa błędu w jednej sesji', N_HALF, 'liczba sesji', P4),
      leastFormula(`szansa przy ${fmtInt(N_HALF - 1)} sesjach`, P_ERR, 'szansa błędu w jednej sesji', N_HALF - 1, 'liczba sesji', P4),
      leastFormula(`szansa przy ${fmtInt(N_HIGH)} sesjach`, P_ERR, 'szansa błędu w jednej sesji', N_HIGH, 'liczba sesji', P5),
      leastFormula(`szansa przy ${fmtInt(N_HIGH - 1)} sesjach`, P_ERR, 'szansa błędu w jednej sesji', N_HIGH - 1, 'liczba sesji', P5),
    ],
    apply: (s) => ({ ...s, phase: 'odwrocone' }),
  },
  {
    id: 'rok',
    title: 'Rok w kalendarzu',
    what: (s) => {
      const blue = blueDays(s);
      const sim =
        blue === 0
          ? 'W tej symulacji nie wyszedł ani jeden dzień bez błędu.'
          : `W tej symulacji ${verbFor(blue, 'wyszedł', 'wyszły', 'wyszło')} ${dni(blue)} bez błędu.`;
      return `Każdy klocek to jeden dzień: ${sesji(DAY_SESSIONS)}, każda z błędem z szansą ${P}. Pomarańczowy: był co najmniej jeden błąd. Niebieski: dzień bez błędu. Z rachunku szansa dnia bez błędu to ${DAY.noneText}, więc w roku średnio ${fmtInt(YEAR_DAYS)} × ${DAY.noneText} = ${fmtFixed(YEAR_EXPECTED, 2)} dnia bez błędu. ${sim}`;
    },
    why: (s) => {
      const blue = blueDays(s);
      const [lo, hi] = YEAR_TYPICAL;
      const typical = `zwykle od ${fmtInt(lo)} do ${fmtInt(hi)} (tak wychodzi w ${fmtPct(YEAR_TYPICAL_SHARE)} lat)`;
      const odd = blue > hi ? ` Ten rok wypadł nietypowo hojnie — ${dni(blue)} to więcej niż zwykle.` : '';
      return `Liczba z rachunku i obraz roku mówią to samo: dzień bez błędu to rzadkość. Ile dokładnie niebieskich klocków wyjdzie, zależy od losowania — ${typical}.${odd} W następnym kroku zbieramy odpowiedź dla szefa i patrzymy na drugą stronę tej samej reguły.`;
    },
    formulas: (s) => {
      const blue = blueDays(s);
      return [
        noneFormula('szansa dnia bez błędu', P_ERR, 'szansa błędu w jednej sesji', DAY_SESSIONS, 'sesje jednego dnia', P5),
        { result: pTerm('dni bez błędu w roku (średnio)', YEAR_DAYS * DAY_NONE, fmtFixed(YEAR_EXPECTED, 2), 'bez-bledu'), expr: [intTerm('dni w roku', YEAR_DAYS), '×', pTerm('szansa dnia bez błędu', DAY.none, DAY.noneText)] },
        { result: intTerm('dni bez błędu w symulacji', blue, 'bez-bledu'), expr: [intTerm('dni w roku', YEAR_DAYS), '−', intTerm('dni z błędem', YEAR_DAYS - blue, 'z-bledem')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'rok' }),
    animate: { duration: 5, frame: calendarFrame, lead: `Losujemy rok: ${dni(YEAR_DAYS)} po ${sesji(DAY_SESSIONS)}, każda z błędem z szansą ${P}. Klocki-dni zapalają się po kolei.` },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź i druga strona medalu',
    what: () => {
      const t = errPair(TESTER_N);
      return `Odpowiedź dla szefa: szansa dnia bez błędu to ${DAY.noneText}, czyli ${fmtPct(DAY.none, 2)}. Dzień bez błędu zdarza się średnio raz na ${dni(Math.round(EVERY_DAYS))}, a co najmniej jeden błąd pojawi się z szansą ${DAY.leastText}. Druga strona: stawiamy kreskę przy ${sesjachLoc(TESTER_N)}. Tester, który po poprawce przejrzał ${sesji(TESTER_N)} i nie zobaczył błędu, przy błędzie 1 na ${fmtInt(ONE_IN)} miał ${t.noneText} szansy, że nic nie zobaczy.`;
    },
    why: () => {
      const t = errPair(TESTER_N);
      return `Ta sama reguła odpowiada na dwa pytania: „czy zobaczę błąd” i „czy brak błędu to dowód”. ${sesji(TESTER_N)} bez błędu nic nie dowodzi: taki przegląd przegapiłby istniejący błąd w ${fmtPct(t.none)} przypadków. Ile sesji bez błędu trzeba, żeby brak coś znaczył, mówi reguła trzech (lekcja 5.10).`;
    },
    formulas: () => [
      { result: pTerm('co ile dni średnio dzień bez błędu', 1 / DAY_NONE, fmtInt(EVERY_DAYS)), expr: ['1', '/', pTerm('szansa dnia bez błędu', DAY.none, DAY.noneText, 'ani-razu')] },
      { result: pTerm('szansa co najmniej jednego błędu w ciągu dnia', 1 - DAY_NONE, DAY.leastText, 'co-najmniej'), expr: ['1', '−', pTerm('szansa dnia bez błędu', DAY.none, DAY.noneText, 'ani-razu')] },
      noneFormula(`szansa, że ${fmtInt(TESTER_N)} sesji przejdzie bez błędu`, P_ERR, 'szansa błędu w jednej sesji', TESTER_N, 'przejrzane sesje', P4),
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.6: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno domyślne: rok z typową liczbą dni bez błędu (test „przebieg domyślny”). */
export const DEFAULT_SEED_2_6 = 1;

const lesson: Lesson<State> = {
  id: '2.6',
  title: 'Czy będzie dzień bez błędu?',
  part: 2,
  level: 'rdzeń',
  requires: ['2.3', '2.4'],
  defaultSeed: DEFAULT_SEED_2_6,
  question: `Błąd krytyczny trafia średnio **1 sesję na ${fmtInt(ONE_IN)}**. Dziennie Stacja ma **${sesji(DAY_SESSIONS)}**. Szef pyta: „Jaka jest szansa, że jutro minie dzień bez ani jednego błędu?” Ktoś liczy: ${fmtInt(DAY_SESSIONS)} × ${P} = ${fmtNum(DAY_SESSIONS * P_ERR)}, czyli ${fmtPct(DAY_SESSIONS * P_ERR)} — i się gubi, bo szansa nie może przekroczyć 100%.`,
  params: [{ id: 'n', label: 'Liczba sesji', kind: 'slider', default: N_STEP_DEFAULT, values: [...N_STEP_VALUES], scale: 'log', format: (v) => sesji(v) }],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
