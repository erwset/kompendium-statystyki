/**
 * Lekcja 7.1 — siedem zadań z rozdz. 4.4 planu, w podanych rodzajach:
 *   1 kolejność, 2 liczbowe, 3 predykcja, 4 manipulacja, 5 znajdź błąd, 6 dobierz metodę, 7 studium.
 * Liczby w treściach pochodzą ze stałych poniżej, z opisu świata (src/world) i z funkcji src/stats.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, plural } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LineSeries, LiveFormula, Readout, Task } from '../../engine/types';
import { mean } from '../../stats/describe';
import { pValueFromCount, permutationDiffs, tieTolerance } from '../../stats/permutation';
import type { Rng } from '../../stats/rng';
import { CONFOUND_PRESETS, DEFAULT_BEFORE_AFTER, beforeAfterTruth, generateBeforeAfter, withConfounds } from '../../world';
import { ALPHA, BUILDS, MIDDLE, PERCENTILE, PER_GROUP, middleRange, normalQuantile, shownValue, stepNo } from './model';
import { experimentBlocks, histActors, histBlocks, makeBins, niceHalf, sesji, tasowan, type HistFrame } from './scene';

const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15, viewWidth: 22 };

// ───────────────────────────── zadanie 2: liczbowe ─────────────────────────────

export const Z2_EXTREME = 12;
export const Z2_RESAMPLES = 999;
export const Z2_ANSWER = pValueFromCount(Z2_EXTREME, Z2_RESAMPLES);

// ───────────────────────────── zadanie 3: predykcja ─────────────────────────────

/** Ile razy więcej sesji w drugim porównaniu. */
export const Z3_FACTOR = 4;
export const Z3_SMALL = PER_GROUP;
export const Z3_LARGE = PER_GROUP * Z3_FACTOR;
/** Tasowań w każdym z dwóch histogramów. */
export const Z3_RESAMPLES = 4000;
/** Szerokość histogramu mierzymy jak w kroku 5: środkowe 95% różnic. */
const Z3_MIDDLE = MIDDLE;
/** Id zadania o szerokości histogramu (krok 5 odsyła do niego numerem). */
export const WIDTH_TASK = '7.1-z3';
const STREAM_Z3 = 400;

export interface WidthState {
  small: Float64Array;
  large: Float64Array;
  /** Rozrzut czasów klatki wszystkich sesji w każdym porównaniu (odchylenie standardowe, ms). */
  sdSmall: number;
  sdLarge: number;
}

/** Odchylenie standardowe wszystkich wartości (dzielenie przez liczbę wartości) — „rozrzut sesji”. */
function spread(values: ArrayLike<number>): number {
  const m = mean(values);
  let ss = 0;
  for (let i = 0; i < values.length; i++) ss += (values[i] - m) * (values[i] - m);
  return Math.sqrt(ss / values.length);
}

/** Iloraz szerokości przewidziany z rozrzutów (pokazanych z dwoma miejscami): 2 × rozrzut przy 40 / rozrzut przy 160. */
export function predictedRatio(s: WidthState): { a: number; b: number; ratio: number } {
  const a = shownValue(s.sdSmall, 2);
  const b = shownValue(s.sdLarge, 2);
  return { a, b, ratio: (Math.sqrt(Z3_FACTOR) * a) / b };
}

/** Szerokość środkowych 95% różnic z tasowań. */
export function middleWidth(diffs: ArrayLike<number>): number {
  const r = middleRange(diffs, Z3_MIDDLE);
  return r.hi - r.lo;
}

function shuffleDiffsFor(perGroup: number, dataRng: Rng, shuffleRng: Rng): { diffs: Float64Array; sd: number } {
  const d = generateBeforeAfter({ sessionsPerGroup: perGroup }, dataRng);
  return { diffs: permutationDiffs(d.frameMs.subarray(0, perGroup), d.frameMs.subarray(perGroup), { rng: shuffleRng, resamples: Z3_RESAMPLES }), sd: spread(d.frameMs) };
}

// Histogramy rozsunięte tak, żeby tytuł dolnego (podniesiony nad klamrę, titleLift) nie wchodził na podpisy osi górnego.
const Z3_TOP: HistFrame = { x0: -8.6, x1: 8.6, y0: 1.8, z: 0, maxHeight: 3.6, maxStack: 9 };
const Z3_BOTTOM: HistFrame = { x0: -8.6, x1: 8.6, y0: -5.3, z: 0, maxHeight: 3.6, maxStack: 9 };

/** Klamra „środkowe 95%” nad histogramem i podpis z szerokością. */
function widthBracket(frame: HistFrame, half: number, diffs: ArrayLike<number>, key: string): { lines: LineSeries[]; labels: LabelItem[] } {
  const r = middleRange(diffs, Z3_MIDDLE);
  const x = linearScale([-half, half], [frame.x0, frame.x1]);
  const y = frame.y0 + frame.maxHeight + 0.35;
  const w = shownValue(r.hi, 2) - shownValue(r.lo, 2);
  return {
    lines: [
      { key: `${key}-k`, points: [[x(r.lo), y, 0.3], [x(r.hi), y, 0.3]], color: 'accent', width: 3.5, tags: [key] },
      { key: `${key}-l`, points: [[x(r.lo), y - 0.2, 0.3], [x(r.lo), y + 0.2, 0.3]], color: 'accent', width: 2, tags: [key] },
      { key: `${key}-p`, points: [[x(r.hi), y - 0.2, 0.3], [x(r.hi), y + 0.2, 0.3]], color: 'accent', width: 2, tags: [key] },
    ],
    labels: [{ key, pos: [(x(r.lo) + x(r.hi)) / 2, y + 0.3, 0.3], text: `środkowe ${fmtInt(Z3_MIDDLE)}%: ${fmtFixed(shownValue(w, 2), 2)} ms`, style: 'value', color: 'accent', anchor: 'bottom', tags: [key] }],
  };
}

const widthDemo: Demo<WidthState> = {
  params: [],
  intro: `Dwa porównania w tej samej Arenie: ${fmtInt(Z3_SMALL)} + ${fmtInt(Z3_SMALL)} sesji (u góry) i ${fmtInt(Z3_LARGE)} + ${fmtInt(Z3_LARGE)} sesji (na dole). Dla każdego ${tasowan(Z3_RESAMPLES)} i histogram różnic. Oba histogramy mają tę samą oś.`,
  init(env) {
    const small = shuffleDiffsFor(Z3_SMALL, env.rng(STREAM_Z3), env.rng(STREAM_Z3 + 1));
    const large = shuffleDiffsFor(Z3_LARGE, env.rng(STREAM_Z3 + 2), env.rng(STREAM_Z3 + 3));
    return { small: small.diffs, large: large.diffs, sdSmall: small.sd, sdLarge: large.sd };
  },
  view(s) {
    const r = middleRange(s.small, 99.8);
    const half = niceHalf(Math.max(Math.abs(r.lo), Math.abs(r.hi)));
    const bins = makeBins(half, null);
    // Jedna skala klocka dla obu histogramów, dobrana do WYŻSZEGO z nich (dolny, węższy, ma wyższy szczyt) — inaczej
    // dolny stos wchodził na klamrę i podpis „środkowe 95%”.
    const unit = Math.max(
      histBlocks({ diffs: s.small, count: s.small.length, bins, frame: Z3_TOP }).unit,
      histBlocks({ diffs: s.large, count: s.large.length, bins, frame: Z3_BOTTOM }).unit,
    );
    const top = histBlocks({ diffs: s.small, count: s.small.length, bins, frame: Z3_TOP, prefix: 'a', unit });
    const bottom = histBlocks({ diffs: s.large, count: s.large.length, bins, frame: Z3_BOTTOM, prefix: 'b', unit });
    const bTop = widthBracket(Z3_TOP, half, s.small, 'szer-mala');
    const bBottom = widthBracket(Z3_BOTTOM, half, s.large, 'szer-duza');
    const rename = (actors: ActorSpec[], suffix: string): ActorSpec[] => actors.map((a) => ({ ...a, id: `${a.id}-${suffix}` }) as ActorSpec);
    return {
      camera: FLAT,
      actors: [
        // tytuł i jednostka wyżej niż zwykle: niżej stoi podpis klamry „środkowe 95%”
        ...rename(histActors(Z3_TOP, bins, top.items, { title: `${fmtInt(Z3_SMALL)} + ${fmtInt(Z3_SMALL)} sesji`, unitText: `1 klocek = ${tasowan(top.unit)}`, titleLift: 1.85 }), 'gora'),
        ...rename(histActors(Z3_BOTTOM, bins, bottom.items, { title: `${fmtInt(Z3_LARGE)} + ${fmtInt(Z3_LARGE)} sesji`, unitText: `1 klocek = ${tasowan(top.unit)}`, titleLift: 1.85 }), 'dol'),
        { kind: 'lines', id: 'klamry', series: [...bTop.lines, ...bBottom.lines] },
        { kind: 'labels', id: 'klamry-podpisy', items: [...bTop.labels, ...bBottom.labels] },
      ],
      caption: `Fioletowe klamry: środkowe ${fmtInt(Z3_MIDDLE)}% różnic z tasowań. Oba histogramy narysowano w tej samej skali.`,
    };
  },
  formulas(s): LiveFormula[] {
    const a = shownValue(middleWidth(s.small), 2);
    const b = shownValue(middleWidth(s.large), 2);
    return [
      {
        result: { label: 'ile razy węższy histogram', value: a / b, text: fmtNum(a / b, 2) },
        expr: [
          { label: `szerokość przy ${fmtInt(Z3_SMALL)} sesjach na grupę (ms)`, value: a, text: fmtFixed(a, 2), tag: 'szer-mala' },
          '/',
          { label: `szerokość przy ${fmtInt(Z3_LARGE)} sesjach na grupę (ms)`, value: b, text: fmtFixed(b, 2), tag: 'szer-duza' },
        ],
        note: (() => {
          const pr = predictedRatio(s);
          return `Rachunek bez losowania: typowa różnica z tasowań = rozrzut sesji × pierwiastek z (1 / sesje przed + 1 / sesje po). ${fmtInt(Z3_FACTOR)} razy więcej sesji to ${fmtInt(Z3_FACTOR)} razy mniejsze ułamki pod pierwiastkiem, a pierwiastek z ${fmtInt(Z3_FACTOR)} to ${fmtNum(Math.sqrt(Z3_FACTOR))}. Rozrzut sesji wyszedł tu ${fmtFixed(pr.a, 2)} ms w małym porównaniu i ${fmtFixed(pr.b, 2)} ms w dużym, więc rachunek daje ${fmtNum(Math.sqrt(Z3_FACTOR))} × ${fmtFixed(pr.a, 2)} / ${fmtFixed(pr.b, 2)} = ${fmtNum(pr.ratio, 2)}. Przy równych rozrzutach wyszłoby dokładnie ${fmtNum(Math.sqrt(Z3_FACTOR))}.`;
        })(),
      },
    ];
  },
};

// ───────────────────────────── zadanie 4: manipulacja ─────────────────────────────

/** Eksperymentów na jedno ustawienie i tasowań w każdym eksperymencie. */
export const POWER_EXPERIMENTS = 100;
export const POWER_RESAMPLES = 400;
/** Ile wykryć na 100 trzeba. */
export const POWER_NEED = 80;
/** Suwak: o ile build skraca klatkę, od 0 do 4 ms co 0,1 ms. */
export const POWER_SLIDER = { min: 0, max: 4, step: 0.1 };
const POWER_SETTINGS = Math.round((POWER_SLIDER.max - POWER_SLIDER.min) / POWER_SLIDER.step) + 1;
const STREAM_POWER_DATA = 1000;
const STREAM_POWER_SHUFFLE = 2000;

export const powerSetting = (j: number): number => shownValue(POWER_SLIDER.min + j * POWER_SLIDER.step, 1);
export const powerIndex = (improvement: number): number => Math.max(0, Math.min(POWER_SETTINGS - 1, Math.round((improvement - POWER_SLIDER.min) / POWER_SLIDER.step)));

export interface PowerState {
  improvement: number;
  /** Liczba wykryć (p < 0,05) dla KAŻDEGO ustawienia suwaka: detected[j] przy poprawie powerSetting(j). */
  detected: number[];
  /** Wartości p 100 eksperymentów przy bieżącym ustawieniu. */
  pValues: Float64Array;
}

/**
 * Wspólne liczby losowe: dla każdego eksperymentu JEDNE dane (efekt 0) i JEDNE tasowania. Ustawienie suwaka
 * tylko przesuwa wartości „po” o −poprawa. Wtedy dla tasowania r różnica zmienia się liniowo:
 *   różnica(poprawa) = różnica(0) + poprawa × (2 × liczba sesji „po” wylosowanych do „przed” − liczba „po”) / liczba sesji w grupie
 * (przy równych grupach), a różnica prawdziwa = różnica(0) − poprawa. Liczymy więc raz, a każde ustawienie to
 * proste przeliczenie — i porównanie ustawień jest uczciwe, bo różnią się tylko efektem, nie losem.
 */
export function powerTable(env: { rng(stream?: number): Rng }, improvement: number): PowerState {
  const detected = new Array<number>(POWER_SETTINGS).fill(0);
  const current = powerIndex(improvement);
  const pValues = new Float64Array(POWER_EXPERIMENTS);
  const n = PER_GROUP;
  const d0 = new Float64Array(POWER_RESAMPLES);
  const kb = new Int32Array(POWER_RESAMPLES);
  const order = new Int32Array(2 * n);
  for (let e = 0; e < POWER_EXPERIMENTS; e++) {
    const data = generateBeforeAfter({ buildEffectMs: 0 }, env.rng(STREAM_POWER_DATA + e));
    const v = data.frameMs;
    let total = 0;
    for (let i = 0; i < v.length; i++) total += v[i];
    const meanB = mean(v.subarray(0, n));
    const meanA = mean(v.subarray(n));
    const rng = env.rng(STREAM_POWER_SHUFFLE + e);
    for (let r = 0; r < POWER_RESAMPLES; r++) {
      drawBefore(order, n, rng);
      let sumB = 0;
      let movedAfter = 0;
      for (let i = 0; i < n; i++) {
        sumB += v[order[i]];
        if (order[i] >= n) movedAfter++;
      }
      d0[r] = (total - sumB) / n - sumB / n;
      kb[r] = movedAfter;
    }
    for (let j = 0; j < POWER_SETTINGS; j++) {
      const imp = powerSetting(j);
      const obs = meanA - imp - meanB;
      const tol = tieTolerance(obs, Math.max(Math.abs(meanA - imp), Math.abs(meanB)));
      const thr = Math.abs(obs) - tol;
      let extreme = 0;
      for (let r = 0; r < POWER_RESAMPLES; r++) if (Math.abs(d0[r] + (imp * (2 * kb[r] - n)) / n) >= thr) extreme++;
      const p = pValueFromCount(extreme, POWER_RESAMPLES);
      if (p < ALPHA) detected[j] += 1;
      if (j === current) pValues[e] = p;
    }
  }
  return { improvement: powerSetting(current), detected, pValues };
}

/**
 * Jedno tasowanie: na pierwsze `nBefore` miejsc tablicy `order` trafiają numery sesji nowej grupy „przed”.
 * To dokładnie ten sam przerwany Fisher–Yates i to samo zużycie generatora co w src/stats/permutation.ts
 * (drawSplit, którego moduł nie eksportuje; shuffledLabels robi to samo, ale przy każdym wywołaniu buduje układ
 * od nowa — przy 40 000 tasowań za wolno). Zgodność z shuffledLabels sprawdza tests/lessons/7.1.test.ts.
 */
export function drawBefore(order: Int32Array, nBefore: number, rng: Rng): void {
  const last = order.length - 1;
  for (let i = 0; i <= last; i++) order[i] = i;
  for (let i = 0; i < nBefore; i++) {
    const j = rng.int(i, last);
    const picked = order[j];
    order[j] = order[i];
    order[i] = picked;
  }
}

export interface PowerCheck {
  count: number;
  enough: boolean;
  /** Najmniejsze ustawienie poniżej bieżącego, które też daje co najmniej 80 wykryć (albo null). */
  smaller: number | null;
}

export function checkPower(s: PowerState): PowerCheck {
  const j = powerIndex(s.improvement);
  const count = s.detected[j];
  let smaller: number | null = null;
  for (let k = 0; k < j; k++) {
    if (s.detected[k] >= POWER_NEED) {
      smaller = powerSetting(k);
      break;
    }
  }
  return { count, enough: count >= POWER_NEED, smaller };
}

const P_GRID = { x0: -7.6, y0: 4.4, z: 0, pitch: 0.86 };
const BAR = { x: 5.2, y0: -4.0, height: 8.4, width: 1.6 };

const powerDemo: Demo<PowerState> = {
  params: [
    {
      id: 'improvement',
      label: 'O ile build naprawdę skraca klatkę (ms)',
      kind: 'slider',
      default: POWER_SLIDER.min,
      min: POWER_SLIDER.min,
      max: POWER_SLIDER.max,
      step: POWER_SLIDER.step,
      format: (v) => `${fmtNum(v, 1)} ms`,
    },
  ],
  intro: `${fmtInt(POWER_EXPERIMENTS)} eksperymentów, w każdym ${fmtInt(PER_GROUP)} sesji przed i ${fmtInt(PER_GROUP)} po, test z ${tasowan(POWER_RESAMPLES)}. Klocek to jeden eksperyment; fioletowy — test wykrył efekt (p < ${fmtNum(ALPHA)}). Dane i tasowania są przy każdym ustawieniu suwaka te same — zmienia się tylko efekt.`,
  init(env) {
    const imp = typeof env.params.improvement === 'number' ? env.params.improvement : POWER_SLIDER.min;
    return powerTable(env, imp);
  },
  view(s) {
    const c = checkPower(s);
    const y = linearScale([0, POWER_EXPERIMENTS], [BAR.y0, BAR.y0 + BAR.height]);
    const bar: BlockItem[] = [];
    if (c.count > 0) {
      bar.push({ key: 'slupek', pos: [BAR.x, (BAR.y0 + y(c.count)) / 2, 0], size: [BAR.width, y(c.count) - BAR.y0, 0.3], color: 'accent', tags: ['wykryte'], info: `wykryte: ${fmtInt(c.count)} z ${fmtInt(POWER_EXPERIMENTS)}` });
    }
    const actors: ActorSpec[] = [
      { kind: 'blocks', id: 'eksperymenty', shape: 'box', items: experimentBlocks(s.pValues, POWER_EXPERIMENTS, ALPHA, P_GRID, 'x') },
      { kind: 'plane', id: 'slupek-tlo', center: [BAR.x, BAR.y0 + BAR.height / 2, -0.3], size: [BAR.width + 0.2, BAR.height], normal: 'z', color: 'floor', opacity: 0.6, outline: true },
      { kind: 'blocks', id: 'slupek', shape: 'box', items: bar },
      {
        kind: 'axis',
        id: 'os-wykryc',
        from: [BAR.x + BAR.width / 2 + 0.25, BAR.y0, 0],
        to: [BAR.x + BAR.width / 2 + 0.25, BAR.y0 + BAR.height, 0],
        ticks: axisTicks([0, POWER_EXPERIMENTS], 5, fmtInt),
        tickDir: [1, 0, 0],
      },
      {
        kind: 'lines',
        id: 'prog',
        series: [{ key: 'prog', points: [[BAR.x - BAR.width / 2 - 0.3, y(POWER_NEED), 0.3], [BAR.x + BAR.width / 2 + 0.3, y(POWER_NEED), 0.3]], color: 'ink', width: 2.5, dashed: true, tags: ['prog'] }],
      },
      {
        kind: 'labels',
        id: 'podpisy',
        items: [
          { key: 'tytul', pos: [P_GRID.x0 - 0.45, P_GRID.y0 + 1.2, 0], text: `poprawa ${fmtNum(s.improvement, 1)} ms: ${fmtInt(c.count)} wykryć na ${fmtInt(POWER_EXPERIMENTS)}`, style: 'title', anchor: 'left', tags: ['wykryte'] },
          { key: 'prog', pos: [BAR.x - BAR.width / 2 - 0.4, y(POWER_NEED), 0.3], text: `cel: ${fmtInt(POWER_NEED)}`, style: 'muted', anchor: 'right', tags: ['prog'] },
          { key: 'slupek', pos: [BAR.x, BAR.y0 + BAR.height + 0.3, 0], text: 'wykryte', style: 'muted', anchor: 'bottom', tags: ['wykryte'] },
        ],
      },
    ];
    return { camera: FLAT, actors, caption: `Fioletowy klocek: eksperyment, w którym test wykrył efekt. Słupek z prawej: ile takich na ${fmtInt(POWER_EXPERIMENTS)}; przerywana kreska — cel ${fmtInt(POWER_NEED)}.` };
  },
  readouts(s): Readout[] {
    const c = checkPower(s);
    return [
      { label: `wykryte (p < ${fmtNum(ALPHA)})`, text: `${fmtInt(c.count)} z ${fmtInt(POWER_EXPERIMENTS)}`, tag: 'wykryte', strong: true },
      { label: 'odsetek wykryć (moc testu)', text: fmtPct(c.count / POWER_EXPERIMENTS), value: c.count / POWER_EXPERIMENTS, tag: 'wykryte' },
    ];
  },
};

/**
 * Rachunek dla orientacji w podpowiedzi 3 zadania 4 — każda liczba taka, jak stoi w tekście, a wynik liczony
 * z tych pokazanych liczb (pokazane składniki dają pokazany wynik).
 */
const SD_SESSION = shownValue(beforeAfterTruth({}).sdBefore, 2);
const ROOT_TWO_GROUPS = shownValue(Math.sqrt(2 / PER_GROUP), 3);
const SE_DIFF = shownValue(SD_SESSION * ROOT_TWO_GROUPS, 2);
/** Ile „typowych różnic” musi mieć efekt, żeby test przy progu ALPHA łapał go w POWER_NEED% eksperymentów. */
const Z_ALPHA = shownValue(normalQuantile(1 - ALPHA / 2), 2);
const Z_POWER = shownValue(normalQuantile(POWER_NEED / POWER_EXPERIMENTS), 2);
const Z_SUM = shownValue(Z_ALPHA + Z_POWER, 2);
export const POWER_GUESS = shownValue(Z_SUM * SE_DIFF, 2);

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

const Z5_P = 0.03;

// ───────────────────────────── zadanie 6: dobierz metodę ─────────────────────────────

const Z6_SESSIONS = 30;
const Z6_MINUTES = 15;
const Z6_POINTS = 2 * Z6_SESSIONS * Z6_MINUTES * 60;
const Z6_PLAYERS = 200;
const Z6_DAYS = 14;

// ───────────────────────────── zadanie 7: studium ─────────────────────────────

const TREND = CONFOUND_PRESETS.trend.trendMsPerDay ?? 0;
const TREND_PART = beforeAfterTruth(withConfounds({ buildEffectMs: 0 }, { trend: true })).parts.trend;
const DAYS_APART = TREND_PART / TREND;
/** Różnica z raportu w studium (efekt z opisu świata). */
const Z7_DIFF = DEFAULT_BEFORE_AFTER.buildEffectMs;
const Z7_P = 0.02;
/** Etap „co sprawdzić”: sprawdziany do wyboru (podpowiedź liczy z nich, ile jest dobrych). */
const Z7_CHECKS = [
  { id: 'falszywa', text: 'Test z fałszywą datą: podziel sam tydzień „przed” na dwie połowy i porównaj je tym samym testem.', correct: true, why: 'Jeśli „efekt” wychodzi tam, gdzie żadnego wdrożenia nie było, to winny jest trend, nie build (lekcja 11.14).' },
  { id: 'trend', text: 'Przedłuż trend z okresu „przed” i porównaj „po” z tym przedłużeniem, a nie ze średnią „przed”.', correct: true, why: 'To przerwany szereg czasowy (lekcja 11.7): świat bez zmiany to przedłużony trend.' },
  { id: 'kontrolna', text: 'Sprawdź strefę albo metrykę, której build nie dotyczył: czy tam też czas klatki spadł?', correct: true, why: 'Grupa bez zmiany pokazuje, co działo się „i tak” (lekcje 11.8 i 11.14).' },
  { id: 'sklad', text: 'Porównaj skład sprzętu przed i po.', correct: true, why: 'Zmiana składu to inne zagrożenie z tej samej listy (lekcja 11.4) — warto je wykluczyć przy okazji.' },
  { id: 'wiecej', text: `Powtórz test z ${tasowan(100_000)}, żeby wynik był pewniejszy.`, correct: false, why: 'Kusi, bo więcej tasowań to dokładniejsza wartość p. Ale tasowania mierzą dokładniej to samo — nie naprawią złamanego założenia o wymienialności.' },
  { id: 'mediana', text: `Przelicz test na medianie i ${fmtInt(PERCENTILE)}. percentylu i podaj tę miarę, która da najmniejsze p.`, correct: false, why: 'Kusi, bo każda miara jest „poprawna”. Ale wybór miary po fakcie to szukanie istotności — a trend przesuwa wszystkie miary tak samo.' },
];
const Z7_GOOD = Z7_CHECKS.filter((o) => o.correct).length;

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'kolejnosc',
    id: '7.1-z1',
    title: 'Kroki testu permutacyjnego',
    prompt: 'Ułóż kroki testu permutacyjnego w kolejności, w jakiej należy je wykonać w prawdziwej analizie. Przy każdym zastanów się, czemu musi stać właśnie tam.',
    items: [
      { id: 'pytanie', text: 'Ustal pytanie i miarę, zanim spojrzysz w dane (np. „czy średni czas klatki się zmienił, w dowolną stronę”).', why: 'Wybór strony albo miary po obejrzeniu danych podnosi liczbę fałszywych alarmów.' },
      { id: 'roznica', text: 'Policz prawdziwą różnicę: miara „po” − miara „przed”.', why: 'To liczba, którą będziemy porównywać ze światem bez efektu.' },
      { id: 'tasuj', text: 'Przydziel etykiety na ślepo: losowo wybierz tyle sesji „przed”, ile było naprawdę; reszta to „po”.', why: 'Jeden równie możliwy świat sceptyka, w którym etykiety nic nie znaczą.' },
      { id: 'zapisz', text: 'Policz różnicę miar dla tego przydziału i odłóż ją na histogram.', why: 'Jedna różnica, którą daje sam przypadek.' },
      { id: 'powtorz', text: `Powtórz dwa poprzednie kroki wiele razy, np. ${fmtInt(10_000)}.`, why: 'Dopiero wiele różnic pokazuje, co przypadek daje zwyczajnie, a co rzadko.' },
      { id: 'policz', text: 'Policz tasowania z różnicą co najmniej tak skrajną jak prawdziwa.', why: 'To licznik wartości p: ile światów bez efektu dorównało naszym danym.' },
      { id: 'p', text: 'wartość p = (liczba skrajnych + 1) / (liczba tasowań + 1).', why: '„+1” to prawdziwy podział — też jeden z możliwych; dzięki niemu p nigdy nie jest zerem.' },
    ],
    hints: [
      'Zacznij od tego, co trzeba postanowić, zanim cokolwiek policzysz. Skończ na liczbie, którą wpisuje się do raportu.',
      'Środek to pętla: przydziel etykiety na ślepo → policz różnicę → powtórz. Prawdziwą różnicę liczy się raz, przed pętlą — to punkt odniesienia dla wszystkich tasowań. (W lekcji stronę i miarę omawialiśmy dopiero po policzeniu p, żeby pokazać, co od nich zależy; w prawdziwej analizie ustala się je na samym początku.)',
      'Kolejność: pytanie i miara → prawdziwa różnica → przydział na ślepo → różnica dla przydziału → powtórz → policz skrajne → wartość p.',
    ],
    explanation: 'Ten sam przepis działa dla każdej miary i każdej pary grup. Zmienia się tylko to, co tasujemy (sesje, użytkowników, dni) i jaką miarę liczymy.',
    samples: { correct: ['pytanie', 'roznica', 'tasuj', 'zapisz', 'powtorz', 'policz', 'p'], wrong: ['roznica', 'pytanie', 'tasuj', 'zapisz', 'powtorz', 'policz', 'p'] },
  },
  {
    kind: 'liczbowe',
    id: '7.1-z2',
    title: 'Wartość p z liczby tasowań',
    prompt: `Test permutacyjny zrobił ${tasowan(Z2_RESAMPLES)}. W ${fmtInt(Z2_EXTREME)} z nich różnica wyszła co najmniej tak skrajna jak prawdziwa.\n\n**Ile wynosi wartość p?** Wpisz ułamek dziesiętny albo samo dzielenie.`,
    answer: Z2_ANSWER,
    tolerance: 0.0005,
    answerText: `${fmtFixed(Z2_ANSWER, 3)} (czyli ${fmtInt(Z2_EXTREME + 1)}/${fmtInt(Z2_RESAMPLES + 1)})`,
    unit: '',
    mistakes: [
      { value: Z2_EXTREME / Z2_RESAMPLES, tolerance: 0.0002, message: 'Brakuje jedynek: prawdziwy podział też jest jednym z możliwych przydziałów etykiet, więc dolicza się go i w liczniku, i w mianowniku.' },
    ],
    solution: [
      'wartość p = (liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1)',
      `= (${fmtInt(Z2_EXTREME)} + 1) / (${fmtInt(Z2_RESAMPLES)} + 1)`,
      `= ${fmtInt(Z2_EXTREME + 1)} / ${fmtInt(Z2_RESAMPLES + 1)}`,
      `= ${fmtFixed(Z2_ANSWER, 3)}`,
    ],
    hints: [
      `Przypomnij sobie wzór z kroku ${fmtInt(stepNo('p'))}. Co jest w liczniku, a co w mianowniku — i skąd tam jedynki?`,
      `W liczniku: ${fmtInt(Z2_EXTREME)} skrajnych tasowań plus prawdziwy podział. W mianowniku: ${fmtInt(Z2_RESAMPLES)} tasowań plus prawdziwy podział.`,
      `wartość p = (${fmtInt(Z2_EXTREME)} + 1) / (${fmtInt(Z2_RESAMPLES)} + 1) = ${fmtInt(Z2_EXTREME + 1)} / ${fmtInt(Z2_RESAMPLES + 1)} = ${fmtFixed(Z2_ANSWER, 3)}.`,
    ],
    explanation: `Najczęstszy błąd: ${fmtInt(Z2_EXTREME)} / ${fmtInt(Z2_RESAMPLES)} = ${fmtFixed(Z2_EXTREME / Z2_RESAMPLES, 4)}. Różnica jest mała, ale zasada ważna: prawdziwy podział też jest jednym z możliwych przydziałów etykiet, więc liczy się i w liczniku, i w mianowniku. Przy zerze skrajnych tasowań widać to najlepiej: 0 / ${fmtInt(Z2_RESAMPLES)} dałoby „p = 0”, a uczciwie wychodzi 1 / ${fmtInt(Z2_RESAMPLES + 1)} = ${fmtFixed(1 / (Z2_RESAMPLES + 1), 3)}.`,
    samples: { correct: `${Z2_EXTREME + 1}/${Z2_RESAMPLES + 1}`, wrong: `${Z2_EXTREME}/${Z2_RESAMPLES}` },
  },
  {
    kind: 'predykcja',
    id: WIDTH_TASK,
    title: `${fmtInt(Z3_FACTOR)} razy więcej sesji`,
    prompt: `Porównanie z lekcji miało ${fmtInt(Z3_SMALL)} sesji przed i ${fmtInt(Z3_SMALL)} po. Zbierasz dane jeszcze raz, w tej samej Arenie, ale ${fmtInt(Z3_FACTOR)} razy dłużej: ${fmtInt(Z3_LARGE)} sesji przed i ${fmtInt(Z3_LARGE)} po.\n\n**Jak zmieni się szerokość histogramu różnic z tasowań?**`,
    input: {
      type: 'choice',
      options: [
        { id: 'cztery', text: `będzie mniej więcej ${fmtInt(Z3_FACTOR)} razy węższy` },
        { id: 'dwa', text: `będzie mniej więcej ${fmtNum(Math.sqrt(Z3_FACTOR))} razy węższy` },
        { id: 'bez-zmian', text: 'zostanie mniej więcej taki sam' },
        { id: 'szerszy', text: 'będzie szerszy, bo więcej sesji to więcej możliwych przydziałów' },
      ],
    },
    demo: widthDemo,
    hints: [
      'Szerokość histogramu tasowań to „jak bardzo średnia z wylosowanej grupy skacze”. Przypomnij sobie lejek z lekcji 2.1: czy rozrzut częstości malał tak szybko, jak przybywało wejść, czy wolniej?',
      'Rozrzut średniej maleje jak 1 / pierwiastek z liczby sesji, a nie jak 1 / liczba sesji. Rozrzut pojedynczych sesji się nie zmienia — to ta sama Arena.',
      `typowa różnica z tasowań = rozrzut sesji × pierwiastek z (1 / sesje przed + 1 / sesje po). Przy ${fmtInt(Z3_SMALL)}: pierwiastek z (1/${fmtInt(Z3_SMALL)} + 1/${fmtInt(Z3_SMALL)}) = ${fmtFixed(Math.sqrt(2 / Z3_SMALL), 3)}. Przy ${fmtInt(Z3_LARGE)}: pierwiastek z (1/${fmtInt(Z3_LARGE)} + 1/${fmtInt(Z3_LARGE)}) = ${fmtFixed(Math.sqrt(2 / Z3_LARGE), 3)}. Iloraz: ${fmtFixed(Math.sqrt(2 / Z3_SMALL), 3)} / ${fmtFixed(Math.sqrt(2 / Z3_LARGE), 3)} = ${fmtNum(Math.sqrt(Z3_FACTOR))}.`,
    ],
    explanation: `${fmtInt(Z3_FACTOR)} razy więcej sesji daje histogram tasowań około ${fmtNum(Math.sqrt(Z3_FACTOR))} razy węższy, bo rozrzut średniej maleje jak pierwiastek z liczby sesji. Węższy histogram to czulszy test: ta sama prawdziwa różnica ląduje dalej w ogonie. Za połowę szerokości płaci się czterokrotnym czasem zbierania danych — o tym, ile danych potrzeba, jest lekcja 7.7.`,
    reveal(answer, state) {
      const s = state as WidthState;
      const a = middleWidth(s.small);
      const b = middleWidth(s.large);
      const ratio = shownValue(a, 2) / shownValue(b, 2);
      const pr = predictedRatio(s);
      const root = Math.sqrt(Z3_FACTOR);
      // rozrzuty sesji prawie równe (rachunek z nich daje pierwiastek z dokładnością do pokazanej cyfry) — wtedy odchylenie robi los tasowań
      const sameSpread = Math.abs(shownValue(pr.ratio, 2) - root) < 0.05;
      const spreadText = sameSpread
        ? ', prawie tyle samo, więc odchylenie od tej liczby robi głównie los tasowań'
        : ` — z tymi rozrzutami rachunek daje ${fmtNum(pr.ratio, 2)} zamiast ${fmtNum(root)}`;
      const why: Record<string, string> = {
        cztery: ` Kusi, bo danych jest ${fmtInt(Z3_FACTOR)} razy więcej. Ale rozrzut średniej maleje wolniej niż przybywa danych — jak pierwiastek.`,
        dwa: '',
        'bez-zmian': ' Kusi, bo pojedyncze sesje rozrzucają się tak samo. Ale histogram tasowań pokazuje rozrzut ŚREDNICH grup, a średnia z większej grupy skacze mniej.',
        szerszy: ' Kusi, bo podziałów jest więcej. Ale liczba podziałów nie mówi, jak daleko od zera lądują różnice — każda średnia z większej grupy jest stabilniejsza.',
      };
      return {
        truthText: `około ${fmtNum(Math.sqrt(Z3_FACTOR))} razy węższy (w tym losowaniu ${fmtNum(ratio, 2)})`,
        verdict: answer === 'dwa' ? 'trafione' : answer === 'cztery' ? 'blisko' : 'daleko',
        comment: `Środkowe ${fmtInt(Z3_MIDDLE)}% różnic z tasowań: przy ${fmtInt(Z3_SMALL)} sesjach na grupę ${fmtFixed(shownValue(a, 2), 2)} ms, przy ${fmtInt(Z3_LARGE)} — ${fmtFixed(shownValue(b, 2), 2)} ms. Iloraz: ${fmtFixed(shownValue(a, 2), 2)} / ${fmtFixed(shownValue(b, 2), 2)} = ${fmtNum(ratio, 2)}. Rachunek bez losowania daje pierwiastek z ${fmtInt(Z3_FACTOR)} = ${fmtNum(Math.sqrt(Z3_FACTOR))}, o ile rozrzut sesji jest w obu porównaniach taki sam. Rozrzut sesji wyszedł tu ${fmtFixed(pr.a, 2)} ms i ${fmtFixed(pr.b, 2)} ms${spreadText}.${why[String(answer)] ?? ''}`,
      };
    },
    samples: { correct: 'dwa', wrong: 'cztery' },
  },
  {
    kind: 'manipulacja',
    id: '7.1-z4',
    title: `Najmniejszy efekt wykrywany w ${fmtInt(POWER_NEED)} na ${fmtInt(POWER_EXPERIMENTS)}`,
    prompt: `Masz ${fmtInt(PER_GROUP)} sesji przed i ${fmtInt(PER_GROUP)} po. Jak duża musi być poprawa, żeby test permutacyjny ją zauważył (p < ${fmtNum(ALPHA)}) w co najmniej ${fmtInt(POWER_NEED)} na ${fmtInt(POWER_EXPERIMENTS)} eksperymentów?\n\n**Znajdź najmniejszą poprawę na suwaku, która daje co najmniej ${fmtInt(POWER_NEED)} wykryć.** Suwak zmienia poprawę co ${fmtNum(POWER_SLIDER.step, 1)} ms. Zadanie jest zaliczone dopiero wtedy, gdy żadne mniejsze ustawienie nie spełnia warunku.`,
    demo: powerDemo,
    hints: [
      'Przesuwaj suwak w prawo i patrz na słupek: kiedy przekroczy przerywaną kreskę?',
      'Gdy słupek przekroczy kreskę, cofaj suwak po jednym stopniu, dopóki nadal jest nad nią. Dane i tasowania są przy każdym ustawieniu te same, więc w okolicy celu liczba wykryć tylko rośnie razem z poprawą. (Na początku suwaka, przy poprawie poniżej mniej więcej 1 ms, liczba wykryć może spaść o kilka: znikają wtedy fałszywe alarmy w przeciwną stronę.)',
      `Rachunek dla orientacji. Typowa różnica średnich między powtórzeniami eksperymentu = rozrzut sesji × pierwiastek z (1/${fmtInt(PER_GROUP)} + 1/${fmtInt(PER_GROUP)}) = ${fmtFixed(SD_SESSION, 2)} × ${fmtFixed(ROOT_TWO_GROUPS, 3)} = ${fmtFixed(SE_DIFF, 2)} ms. Żeby przy progu ${fmtNum(ALPHA)} test łapał efekt w ${fmtInt(POWER_NEED)}% eksperymentów, efekt musi mieć około ${fmtFixed(Z_ALPHA, 2)} + ${fmtFixed(Z_POWER, 2)} = ${fmtFixed(Z_SUM, 2)} takich różnic: ${fmtFixed(Z_SUM, 2)} × ${fmtFixed(SE_DIFF, 2)} = ${fmtFixed(POWER_GUESS, 2)} ms. (${fmtFixed(Z_ALPHA, 2)} to odległość progu od zera, ${fmtFixed(Z_POWER, 2)} — zapas, żeby ${fmtInt(POWER_NEED)}% wyników leżało za progiem; skąd te liczby, wyjaśni lekcja 7.3.) Wynik na suwaku wypada w okolicy tej liczby; dokładny zależy od losu.`,
    ],
    explanation: `Efekt z pytania lekcji (${fmtNum(Math.abs(DEFAULT_BEFORE_AFTER.buildEffectMs), 1)} ms) jest mniejszy od tej granicy: przy ${fmtInt(PER_GROUP)} sesjach na grupę test wykrywa go tylko w części eksperymentów. To się nazywa [[moc testu]] (statistical power). Brak istotnego wyniku nie znaczy więc „build nic nie dał” — może znaczyć „za mało sesji”. Jak zaplanować liczbę sesji, mówi lekcja 7.7.`,
    check(state) {
      const s = state as PowerState;
      const c = checkPower(s);
      const now = `Przy poprawie ${fmtNum(s.improvement, 1)} ms test wykrył efekt w **${fmtInt(c.count)} z ${fmtInt(POWER_EXPERIMENTS)}** eksperymentów`;
      if (s.improvement === 0 && !c.enough) {
        // przy zerowej poprawie nie ma czego wykrywać: każde p < 0,05 to fałszywy alarm
        return { ok: false, status: `Przy poprawie ${fmtNum(0, 1)} ms efektu nie ma, a test dał p < ${fmtNum(ALPHA)} w **${fmtInt(c.count)} z ${fmtInt(POWER_EXPERIMENTS)}** eksperymentów — to fałszywe alarmy. Zwiększ poprawę.` };
      }
      if (!c.enough) {
        const next = c.smaller === null ? 'Zwiększ poprawę.' : `Ale przy mniejszej poprawie (${fmtNum(c.smaller, 1)} ms) warunek był już spełniony — szukaj niżej.`;
        return { ok: false, status: `${now} — za mało, potrzeba co najmniej ${fmtInt(POWER_NEED)}. ${next}` };
      }
      if (c.smaller !== null) return { ok: false, status: `${now}. Warunek jest spełniony, ale wystarczy mniejsza poprawa — zejdź suwakiem niżej.` };
      return { ok: true, status: `${now}, a żadne mniejsze ustawienie nie daje ${fmtInt(POWER_NEED)}. To najmniejszy efekt wykrywany w ${fmtInt(POWER_NEED)} na ${fmtInt(POWER_EXPERIMENTS)} eksperymentów.` };
    },
    samples: { correct: { improvement: 2.7 }, wrong: { improvement: 4 } },
  },
  {
    kind: 'znajdz-blad',
    id: '7.1-z5',
    title: `„Na ${fmtPct(1 - Z5_P)} build poprawił”`,
    prompt: 'Analityk napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Porównanie ${fmtInt(PER_GROUP)} sesji przed i ${fmtInt(PER_GROUP)} po wdrożeniu buildu ${BUILDS[1]}, pełne tygodnie po obu stronach, bez zmian w składzie sprzętu. Test permutacyjny różnicy średnich, ${tasowan(10_000)}.`,
    segments: [
      { id: 's1', text: `Test permutacyjny dał wartość p = ${fmtNum(Z5_P)},`, isError: false, why: 'To odczyt wyniku, bez interpretacji.' },
      {
        id: 's2',
        text: `czyli gdyby build nic nie zmieniał, różnica co najmniej tak duża zdarzałaby się w około ${fmtPct(Z5_P)} przypadków.`,
        isError: false,
        why: 'Dokładnie to mówi wartość p: jak często sam przypadek daje taki lub bardziej skrajny wynik.',
      },
      {
        id: 's3',
        text: `Zatem na ${fmtPct(1 - Z5_P)} build poprawił wydajność,`,
        isError: true,
        why: `Wartość p to szansa danych przy założeniu braku efektu, a nie szansa braku efektu przy tych danych. Odwrócenie kierunku to błąd z lekcji 2.7: ${fmtPct(1 - Z5_P)} nie jest szansą, że build działa.`,
      },
      {
        id: 's4',
        text: `a szansa, że wynik jest przypadkowy, wynosi tylko ${fmtPct(Z5_P)}.`,
        isError: true,
        why: 'To ta sama pomyłka w drugą stronę. „Szansa, że to przypadek” wymagałaby wiedzy, jak często buildy w ogóle coś zmieniają — test jej nie ma.',
      },
      {
        id: 's5',
        text: 'Obok wartości p podam różnicę w milisekundach i jej przedział.',
        isError: false,
        why: 'Słusznie: wartość p nie mówi, jak duża jest zmiana.',
      },
    ],
    correctReasoning: `Wartość p = ${fmtNum(Z5_P)} znaczy: gdyby build nic nie zmieniał, taka lub większa różnica zdarzałaby się w około ${fmtPct(Z5_P)} przypadków. To argument przeciw „samemu przypadkowi”, ale nie szansa, że build działa. Do raportu: różnica w ms, jej przedział, wartość p i warunki porównania (pełne tygodnie, ten sam skład sprzętu).`,
    hints: [
      'Przy każdym fragmencie zapytaj: czy mówi o tym, jak częste byłyby takie dane, gdyby efektu nie było — czy o tym, na ile coś jest prawdą? Wartość p odpowiada tylko na pierwsze pytanie.',
      'Wartość p liczy szansę DANYCH przy założeniu, że efektu nie ma. Który fragment liczy szansę EFEKTU przy danych?',
      `Błędne są fragmenty trzeci i czwarty. Trzeci zamienia 1 − p na „szansę, że build działa”, czwarty — p na „szansę, że to przypadek”. Oba odwracają kierunek warunku, jak „szansa alarmu przy problemie” i „szansa problemu przy alarmie” w lekcji 2.7.`,
    ],
    explanation: 'Wartość p to odpowiedź na pytanie „jak dziwne byłyby te dane, gdyby nic się nie zmieniło”. Pytanie „jak pewne jest, że coś się zmieniło” wymaga innej maszynerii (lekcja 7.13) albo przynajmniej przedziału dla wielkości zmiany.',
    samples: { correct: ['s3', 's4'], wrong: ['s3'] },
  },
  {
    kind: 'dobierz-metode',
    id: '7.1-z6',
    title: 'Co tasować',
    prompt: 'Do każdego scenariusza dobierz jednostkę tasowania: to, co było naprawdę niezależne i co naprawdę trafiało do grupy „przed” albo „po”.',
    options: [
      { id: 'probki', label: 'pojedyncze próbki' },
      { id: 'sesje', label: 'sesje' },
      { id: 'uzytkownicy', label: 'użytkownicy' },
      { id: 'dni', label: 'dni' },
    ],
    scenarios: [
      {
        id: 'pozycje',
        text: `Z ${sesji(Z6_SESSIONS)} przed i ${fmtInt(Z6_SESSIONS)} po wdrożeniu nowej mapy masz próbki pozycji awatara co sekundę, po ${fmtInt(Z6_MINUTES)} minut z sesji — razem ${fmtInt(Z6_POINTS)} punktów. Pytanie: czy po zmianie użytkownicy stoją dalej od wejścia do Areny?`,
        correct: 'sesje',
        why: 'Próbki z jednej sesji to ten sam użytkownik w tej samej rozgrywce — są do siebie podobne. Do „przed” albo „po” trafiała cała sesja, więc tasujemy sesje (najlepiej po zsumowaniu każdej do jednej liczby).',
      },
      {
        id: 'gracze',
        text: `${fmtInt(Z6_PLAYERS)} użytkowników rozegrało po kilka sesji. Każdy grał albo tylko na starym buildzie, albo tylko na nowym — nikt nie ma sesji po obu stronach. Jedni grają dużo, inni mało. Pytanie: czy po zmianie spadł czas klatki?`,
        correct: 'uzytkownicy',
        why: 'Sesje jednego użytkownika dzielą sprzęt i styl gry, więc nie są niezależne, a do grupy trafiał użytkownik razem ze wszystkimi swoimi sesjami. Tasujemy użytkowników. (Gdyby każdy użytkownik miał sesje po obu stronach, lepsze byłoby porównanie w parach — lekcja 11.13.)',
      },
      {
        id: 'serwer',
        text: `Zmiana dotyczy konfiguracji serwera i włączano ją na całe doby: ${fmtInt(Z6_DAYS)} dni ze starą i ${fmtInt(Z6_DAYS)} z nową, na zmianę. W każdej dobie wszystkie sesje dzielą to samo obciążenie serwera.`,
        correct: 'dni',
        why: `O grupie decydował dzień, a sesje z jednego dnia dzielą obciążenie serwera. Niezależnych jednostek jest ${fmtInt(2 * Z6_DAYS)}, nie tysiące sesji — tasujemy dni.`,
      },
    ],
    hints: [
      'Zapytaj przy każdym scenariuszu: co dostawało etykietę „przed” albo „po” — pojedyncza próbka, sesja, użytkownik czy cały dzień?',
      'Próbki z jednej sesji, sesje jednego użytkownika, sesje z jednego dnia „mówią to samo”. Tasuje się jednostki, które naprawdę przydzielono do grup.',
      'Próbki pozycji → sesje (sesję przydzielono w całości). Użytkownicy z wieloma sesjami → użytkownicy. Zmiana włączana na całe doby → dni.',
    ],
    explanation: 'Tasowanie zbyt drobnych jednostek (próbek zamiast sesji, sesji zamiast dni) daje za wąski histogram i fałszywe alarmy — to pułapka „fałszywa liczebność”. Dobra reguła: tasuj na poziomie, na którym zapadała decyzja „przed” czy „po”.',
    samples: { correct: { pozycje: 'sesje', gracze: 'uzytkownicy', serwer: 'dni' }, wrong: { pozycje: 'probki', gracze: 'uzytkownicy', serwer: 'dni' } },
  },
  {
    kind: 'studium',
    id: '7.1-z7',
    title: 'Wynik istotny, ale w danych widać trend',
    prompt: 'Trzy etapy: co sprawdzić, ile może wyjaśnić sam trend, jak napisać wniosek.',
    intro: `Raport: tydzień przed i tydzień po wdrożeniu buildu ${BUILDS[1]}, różnica średnich ${fmtSigned(Z7_DIFF, 1)} ms, test permutacyjny p = ${fmtNum(Z7_P)}. Na wykresie dziennym widać jednak, że czas klatki spadał już przez cały tydzień przed wdrożeniem — mniej więcej o ${fmtNum(Math.abs(TREND))} ms dziennie.`,
    hints: [
      'Każdy etap ma własne podpowiedzi. Zacznij od pytania: co jeszcze, poza buildem, mogło dać tę różnicę?',
      'Trend to jedno z zagrożeń z listy w lekcji 11.4. Policz, ile różnicy daje sam trend przy oknach tygodniowych.',
      `Sam trend daje ${fmtNum(TREND)} × ${fmtInt(DAYS_APART)} = ${fmtNum(TREND_PART)} ms — prawie całą różnicę. Wniosek musi to uwzględnić.`,
    ],
    explanation: 'Istotny wynik testu permutacyjnego mówi tylko, że etykiety „przed/po” nie są wymienne. Czy to zasługa buildu, rozstrzygają sprawdziany z części 11: przedłużenie trendu, fałszywa data, metryka kontrolna, grupa bez zmiany.',
    stages: [
      {
        kind: 'wybor',
        id: '7.1-z7-a',
        title: 'Co sprawdzić',
        multiple: true,
        prompt: '**Zaznacz wszystkie sprawdziany, które warto zrobić, zanim ogłosisz sukces.**',
        options: Z7_CHECKS,
        hints: [
          'Szukaj sprawdzianów, które odróżniają „build” od „trendu”. Te, które tylko dopracowują ten sam test, nic tu nie zmienią.',
          `${fmtInt(Z7_GOOD)} z ${fmtInt(Z7_CHECKS.length)} odpowiedzi to sprawdziany z części 11. ${fmtInt(Z7_CHECKS.length - Z7_GOOD)} ${plural(Z7_CHECKS.length - Z7_GOOD, 'pozostała tylko powtarza', 'pozostałe tylko powtarzają', 'pozostałych tylko powtarza')} test w innej postaci.`,
          'Poprawne: fałszywa data, przedłużenie trendu, metryka lub strefa kontrolna, skład sprzętu. Błędne: więcej tasowań, wybór miary po fakcie.',
        ],
        explanation: 'Lista zagrożeń z lekcji 11.4 to gotowa lista kontrolna: dla każdego zagrożenia jest sprawdzian, który je wyklucza albo potwierdza.',
        samples: { correct: ['falszywa', 'trend', 'kontrolna', 'sklad'], wrong: ['falszywa', 'wiecej'] },
      },
      {
        kind: 'liczbowe',
        id: '7.1-z7-b',
        title: 'Ile daje sam trend',
        prompt: `Czas klatki spada o ${fmtNum(Math.abs(TREND))} ms dziennie. Obie grupy to pełne tygodnie, więc środek tygodnia „po” leży ${fmtInt(DAYS_APART)} dni później niż środek tygodnia „przed”.\n\n**Jaką różnicę średnich (po − przed, w ms) da sam trend, nawet przy zerowym efekcie buildu?**`,
        answer: TREND_PART,
        tolerance: 0.05,
        answerText: `${fmtFixed(TREND_PART, 2)} ms`,
        unit: 'ms',
        mistakes: [
          { value: -TREND_PART, message: 'Liczba się zgadza, znak nie: czas klatki spada, więc „po” jest niżej niż „przed” i różnica po − przed wychodzi ujemna.' },
          { value: TREND, message: 'To zmiana z jednego dnia. Środki tygodni „przed” i „po” dzieli więcej dni — pomnóż przez cały odstęp.' },
        ],
        solution: [
          'różnica z trendu = zmiana na dzień × odstęp między środkami okien (w dniach)',
          `= ${fmtNum(TREND)} × ${fmtInt(DAYS_APART)}`,
          `= ${fmtNum(TREND_PART)} ms`,
        ],
        hints: [
          'Ile dni dzieli przeciętną sesję „po” od przeciętnej sesji „przed”?',
          `Odstęp to ${fmtInt(DAYS_APART)} dni, a każdy dzień obniża czas klatki o ${fmtNum(Math.abs(TREND))} ms. Pamiętaj o znaku: spadek to różnica ujemna.`,
          `różnica z trendu = ${fmtNum(TREND)} × ${fmtInt(DAYS_APART)} = ${fmtNum(TREND_PART)} ms. Raport pokazuje ${fmtSigned(Z7_DIFF, 1)} ms, więc trend tłumaczy prawie całą różnicę.`,
        ],
        explanation: `Sam trend daje ${fmtNum(TREND_PART)} ms z ${fmtSigned(Z7_DIFF, 1)} ms różnicy. Na build zostaje około ${fmtNum(Z7_DIFF - TREND_PART, 2)} ms — w granicach przypadku.`,
        samples: { correct: fmtNum(TREND_PART), wrong: fmtNum(TREND) },
      },
      {
        kind: 'wybor',
        id: '7.1-z7-c',
        title: 'Jak napisać wniosek',
        prompt: '**Które zdanie najlepiej nadaje się do raportu?**',
        options: [
          {
            id: 'zgodne',
            // bez własnego cudzysłowu: silnik sam bierze tekst opcji w „…” w informacji zwrotnej
            text: `Różnica ${fmtSigned(Z7_DIFF, 1)} ms jest zgodna z samym trendem sprzed wdrożenia. Bez porównania z przedłużonym trendem albo grupą kontrolną nie da się jej przypisać buildowi.`,
            correct: true,
            why: 'Opisuje, co wiadomo, i mówi, czego brakuje do wniosku przyczynowego. Tak pisze się wnioski z porównań w czasie (lekcja 11.17).',
          },
          {
            id: 'sukces',
            text: `Build przyspieszył Arenę o ${fmtNum(Math.abs(Z7_DIFF), 1)} ms (p = ${fmtNum(Z7_P)}).`,
            correct: false,
            why: 'Kusi, bo liczby są poprawnie policzone. Ale test pokazał tylko, że grupy się różnią — trend tłumaczy prawie całą różnicę.',
          },
          {
            id: 'nic',
            text: 'Build nic nie dał — to tylko trend.',
            correct: false,
            why: 'Kusi, bo trend tłumaczy prawie wszystko. Ale to też za mocne: build mógł coś dać, a dane tego nie rozstrzygają. Brak dowodu to nie dowód braku (lekcja 7.12).',
          },
          {
            id: 'odejmij',
            text: `Po odjęciu trendu build poprawił o ${fmtNum(Math.abs(Z7_DIFF - TREND_PART), 2)} ms.`,
            correct: false,
            why: 'Kusi, bo odejmowanie trendu to dobry kierunek (lekcja 11.7). Ale nachylenie trendu też jest oszacowane z danych z niepewnością; bez przedziału ta liczba jest zgadywaniem.',
          },
        ],
        hints: [
          'Szukaj zdania, które nie mówi więcej, niż pokazują dane — ani w stronę sukcesu, ani porażki.',
          'Dwa zdania przesądzają (sukces albo porażka), jedno podaje liczbę bez niepewności.',
          'Najlepsze jest zdanie o zgodności z trendem i o brakującym sprawdzianie.',
        ],
        explanation: 'Dobry wniosek z porównania w czasie mówi, z czym dane są zgodne, i nazywa sprawdzian, który by to rozstrzygnął.',
        samples: { correct: ['zgodne'], wrong: ['sukces'] },
      },
    ],
  },
];
