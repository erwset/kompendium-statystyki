/**
 * Lekcja 3.11 — pułapki (sceny płaskie, obszar ok. 667 × 450 px; dane z tej samej puli liczb co kroki):
 *   1. „pięć kroków to pięć razy jeden krok” — przełącznik „5 × jedna przerwa / suma 5 przerw”: dwa histogramy o tej
 *      samej średniej, pierwszy płaski z długim ogonem, drugi z garbem;
 *   2. „kształt z danych to liczba etapów” — przełącznik „tempo różne u graczy”: histogram szerszy, odczyt kształtu 2,0,
 *      krzywa Erlanga nie pasuje, gamma z odczytanym kształtem pasuje.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { CameraSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  EXP0,
  K0,
  MEAN0,
  MIX,
  N,
  NB,
  P_EXP,
  P_WIN,
  POOL,
  RATE0,
  STREAM_MAIN,
  TRAP_SPAN,
  WINDOW,
  binCounts,
  completion,
  countAbove,
  drawUniforms,
  erlangOf,
  fitFromMoments,
  gammaOf,
  mixStats,
  round,
  summary,
  timesOneGap,
} from './model';
import { type Box, histActors, histTop, label, p4, rateText, term, type Curve } from './scene';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.5, viewWidth: 23 };
const LEFT = -11;
const TITLE_Y = 7.05;
const LEGEND_Y = 6.4;
const BOX: Box = { x0: -8.5, x1: 10.4, y0: -5.7, h: 9.2 };
const BW = TRAP_SPAN / NB;
const TAIL = Math.round(WINDOW / BW);
const GAP_SD = 1 / RATE0;

function frame(h: ReturnType<typeof histActors>, title: string, legend: string, caption: string, counter?: string): SceneSpec {
  const labels: LabelItem[] = [
    ...h.labels,
    label('tytul', [LEFT, TITLE_Y, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, LEGEND_Y, 0], legend, { style: 'muted', anchor: 'left' }),
  ];
  if (counter) labels.push(label('licznik', [11, TITLE_Y, 0], counter, { style: 'value', color: 'orange', anchor: 'right', tags: ['ogon'] }));
  return { camera: CAM, actors: [...h.actors, { kind: 'labels', id: 'podpisy', items: labels }], caption };
}

const minTxt = (x: number): string => `${fmtFixed(x, 2)} min`;

// ───────────────────────────── 1. pięć razy jedna przerwa ─────────────────────────────

export interface SumState {
  sum: boolean;
  u: Float64Array;
}

/** Dane pułapki 1: suma k przerw albo k razy pierwsza przerwa każdego gracza. */
export const sumData = (s: SumState): Float64Array => (s.sum ? completion(s.u, N, K0, RATE0) : timesOneGap(s.u, N, K0, RATE0));

/** Szansa czasu dłuższego niż okno: Erlang (lustro Poissona) albo wykładniczy o średniej zadania. */
export const sumChance = (sum: boolean): number => (sum ? P_WIN : P_EXP);

function sumView(s: SumState): SceneSpec {
  const xs = sumData(s);
  const counts = binCounts(xs, BW, NB);
  const curves: Curve[] = [{ key: 'model', n: N, pdf: (x) => (s.sum ? erlangOf(K0, RATE0).pdf(x) : EXP0.pdf(x)), color: 'ink' }];
  const beyond = countAbove(xs, TRAP_SPAN);
  const h = histActors(BOX, {
    span: TRAP_SPAN,
    counts,
    orangeFrom: TAIL,
    curves,
    vline: { x: WINDOW, text: `${fmtInt(WINDOW)} min` },
    markers: [{ key: 'srednia', value: MEAN0, text: `średnia ${minTxt(MEAN0)}`, row: 0 }],
    top: histTop(counts, TRAP_SPAN, curves),
    xTitle: 'czas zadania (min)',
    yTitle: 'liczba graczy',
  });
  return frame(
    h,
    s.sum ? `Suma ${fmtInt(K0)} niezależnych przerw` : `${fmtInt(K0)} × jedna przerwa`,
    `słupki: czasy ${fmtInt(N)} graczy · linia: ${s.sum ? 'Erlang' : 'wykładniczy'} · pomarańczowe: ponad ${fmtInt(WINDOW)} min`,
    s.sum ? 'Krótkie i długie przerwy się wyrównują: garb, mały rozrzut, krótki ogon.' : 'Jedna przerwa pomnożona przez pięć: najwięcej czasów tuż przy zerze i długi ogon przy tej samej średniej.',
    beyond > 0 ? `dłuższych niż oś: ${fmtInt(beyond)}` : undefined,
  );
}

const sumDemo: Demo<SumState> = {
  params: [{ id: 'suma', label: 'Suma pięciu przerw zamiast pięciu razy jedna przerwa', kind: 'toggle', default: false }],
  intro: `Dwa sposoby na „zadanie to ${fmtInt(K0)} przerw”, obie ze średnią ${fmtFixed(MEAN0, 2)} min. Przełącz i porównaj kształt, rozrzut i ogon powyżej ${fmtInt(WINDOW)} min.`,
  init: (env) => ({ sum: env.params.suma === true, u: drawUniforms(env, N * POOL, STREAM_MAIN) }),
  view: sumView,
  readouts(s): Readout[] {
    const xs = sumData(s);
    const d = summary(xs);
    const sd = s.sum ? Math.sqrt(K0) * GAP_SD : K0 * GAP_SD;
    const over = countAbove(xs, WINDOW);
    return [
      { label: 'średnia — dane', text: minTxt(d.mean), value: round(d.mean, 2), tag: 'srednia' },
      { label: 'odchylenie — wzór', text: minTxt(sd), value: round(sd, 2) },
      { label: 'odchylenie — dane', text: minTxt(d.sd), value: round(d.sd, 2), tag: 'dane' },
      { label: `szansa dłużej niż ${fmtInt(WINDOW)} min — wzór`, text: s.sum ? p4(P_WIN) : fmtFixed(P_EXP, 3), value: s.sum ? round(P_WIN, 4) : round(P_EXP, 3), tag: 'ogon', strong: true },
      { label: `szansa dłużej niż ${fmtInt(WINDOW)} min — dane (${fmtInt(over)} z ${fmtInt(N)})`, text: p4(over / N), value: round(over / N, 4), tag: 'ogon', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const gap = round(GAP_SD, 2);
    if (!s.sum) {
      const sd = round(K0 * gap, 2);
      const e = round(P_EXP, 3);
      return [
        { result: term('odchylenie czasu zadania (min)', sd, fmtFixed(sd, 2)), expr: [term('liczba interakcji', K0, fmtInt(K0)), '×', term('odchylenie jednej przerwy (min)', gap, fmtFixed(gap, 2))], note: 'pięć razy ta sama przerwa: rozrzut też razy pięć' },
        { result: term(`szansa ponad ${fmtInt(WINDOW)} min`, e, fmtFixed(e, 3), 'ogon'), expr: ['e do potęgi (', term('minus próg (min)', -WINDOW, `−${fmtInt(WINDOW)}`), '/', term('średnia (min)', MEAN0, fmtFixed(MEAN0, 2), 'srednia'), ')'] },
      ];
    }
    const root = round(Math.sqrt(K0), 3);
    const sd = round(root * gap, 2);
    return [
      { result: term('odchylenie czasu zadania (min)', sd, fmtFixed(sd, 2)), expr: [term('pierwiastek z liczby interakcji', root, fmtFixed(root, 3)), '×', term('odchylenie jednej przerwy (min)', gap, fmtFixed(gap, 2))], note: 'wariancje niezależnych przerw się dodają' },
      { result: term(`szansa ponad ${fmtInt(WINDOW)} min`, round(P_WIN, 4), p4(P_WIN), 'ogon'), expr: ['szansa Poissona ze średnią', term('średnia liczba interakcji w oknie', RATE0 * WINDOW, fmtInt(RATE0 * WINDOW)), 'dla 0 do', term('liczba interakcji do celu − 1', K0 - 1, fmtInt(K0 - 1)), 'interakcji'], note: 'lustro Poissona z kroku 3' },
    ];
  },
};

// ───────────────────────────── 2. kształt to liczba etapów ─────────────────────────────

export interface MixState {
  mix: boolean;
  u: Float64Array;
}

export const mixData = (s: MixState): Float64Array => completion(s.u, N, K0, RATE0, s.mix);

function mixView(s: MixState): SceneSpec {
  const xs = mixData(s);
  const d = summary(xs);
  const fit = fitFromMoments(d.mean, d.sd);
  const counts = binCounts(xs, BW, NB);
  const g = gammaOf(fit.shape, fit.scale);
  const curves: Curve[] = [
    { key: 'erlang', n: N, pdf: (x) => erlangOf(K0, RATE0).pdf(x), color: 'ink' },
    { key: 'gamma', n: N, pdf: (x) => g.pdf(x), color: 'muted', dashed: true },
  ];
  const beyond = countAbove(xs, TRAP_SPAN);
  const h = histActors(BOX, {
    span: TRAP_SPAN,
    counts,
    curves,
    markers: [{ key: 'srednia', value: d.mean, text: `średnia ${minTxt(d.mean)}`, row: 0 }],
    top: histTop(counts, TRAP_SPAN, curves),
    xTitle: 'czas zadania (min)',
    yTitle: 'liczba graczy',
  });
  return frame(
    h,
    s.mix ? 'Gracze o różnym tempie' : 'Gracze o jednakowym tempie',
    'słupki: dane · ciągła: Erlang z kroków · przerywana: gamma z odczytanym kształtem',
    s.mix ? 'Rozrzut jest szerszy, niż daje Erlang dla pięciu etapów; gamma o mniejszym kształcie pasuje lepiej, ale nie idealnie.' : 'Dane leżą na krzywej Erlanga; odczytany kształt wypada blisko liczby etapów.',
    beyond > 0 ? `dłuższych niż oś: ${fmtInt(beyond)}` : undefined,
  );
}

const MIXS = mixStats(K0, RATE0);
const MIX_SHAPE = (MIXS.mean / MIXS.sd) ** 2;
const SLOW = RATE0 * MIX.low;
const FAST = RATE0 * MIX.high;

const mixDemo: Demo<MixState> = {
  params: [{ id: 'mieszane', label: 'Tempo różne u graczy', kind: 'toggle', default: false }],
  intro: `Zadanie ma zawsze ${fmtInt(K0)} etapów, a średnie tempo to ${rateText(RATE0)} na minutę. Włącz przełącznik: połowa graczy dostaje tempo ${rateText(SLOW)}, połowa ${rateText(FAST)}. Patrz na średnią i na odczytany kształt.`,
  init: (env) => ({ mix: env.params.mieszane === true, u: drawUniforms(env, N * POOL, STREAM_MAIN) }),
  view: mixView,
  readouts(s): Readout[] {
    const d = summary(mixData(s));
    const fit = fitFromMoments(d.mean, d.sd);
    const out: Readout[] = [
      { label: 'średni czas — dane', text: minTxt(d.mean), value: round(d.mean, 2), tag: 'srednia' },
      { label: 'odchylenie — dane', text: minTxt(d.sd), value: round(d.sd, 2), tag: 'dane' },
      { label: 'kształt odczytany z danych = (średnia / odchylenie)²', text: fmtFixed(fit.shape, 2), value: round(fit.shape, 2), tag: 'ogon', strong: true },
      { label: 'liczba etapów zadania (naprawdę)', text: fmtInt(K0) },
    ];
    return out;
  },
  formulas(s): LiveFormula[] {
    if (!s.mix) {
      return [{ result: term('średni czas zadania (min)', MEAN0, fmtFixed(MEAN0, 2), 'srednia'), expr: [term('liczba interakcji do celu', K0, fmtInt(K0)), '/', term('tempo (interakcji na minutę)', RATE0, rateText(RATE0))] }];
    }
    const slowMean = K0 / SLOW;
    const fastMean = K0 / FAST;
    const m = round(0.5 * round(slowMean, 3) + 0.5 * round(fastMean, 3), 2);
    return [
      {
        result: term('średni czas zadania (min)', m, fmtFixed(m, 2), 'srednia'),
        expr: [term('udział wolnych graczy', 0.5, '0,5'), '×', term('czas wolnego gracza (min)', slowMean, fmtFixed(slowMean, 3)), '+', term('udział szybkich graczy', 0.5, '0,5'), '×', term('czas szybkiego gracza (min)', fastMean, fmtFixed(fastMean, 3))],
        note: `Nie ${fmtInt(K0)} / ${rateText(RATE0)}: średnia z mieszanki tempa nie jest czasem przy średnim tempie.`,
      },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const ONE_GAP_S = fmtInt(60 / RATE0);
const SD_SUM = Math.sqrt(K0) * GAP_SD;
const SD_ONE = K0 * GAP_SD;

export const traps: Trap[] = [
  {
    id: 'piec-krokow',
    title: 'Pięć kroków to pięć razy jeden krok',
    claim: `„Jedna interakcja to średnio ${ONE_GAP_S} s, więc zadanie z ${fmtInt(K0)} interakcji to ${fmtInt(K0)} × czas jednej przerwy.”`,
    body: `Średnia się zgadza: ${fmtInt(K0)} × ${fmtFixed(GAP_SD, 2)} min = ${fmtFixed(MEAN0, 2)} min. Ale ${fmtInt(K0)} razy jedna i ta sama przerwa ma odchylenie ${fmtInt(K0)} × ${fmtFixed(GAP_SD, 2)} = ${fmtFixed(SD_ONE, 2)} min, a suma ${fmtInt(K0)} niezależnych przerw — tylko ${fmtFixed(SD_SUM, 2)} min, bo krótkie i długie przerwy się wyrównują (wariancje się dodają, lekcja 2.10). Szansa czasu dłuższego niż ${fmtInt(WINDOW)} min: ${fmtFixed(P_EXP, 3)} zamiast ${p4(P_WIN)}, czyli ${fmtPct(round(P_EXP, 2))} zamiast ${fmtPct(round(P_WIN, 2))}.\n\nPierwszy kształt ma najwyższe słupki tuż przy zerze i długi ogon, drugi ma garb. Wzór „liczba etapów × czas jednego” działa dla średniej, ale zgubi rozrzut i ogon.`,
    watch: `Przełącz i porównaj odczyty „odchylenie” i „szansa dłużej niż ${fmtInt(WINDOW)} min” w obu ustawieniach. Średnia z danych wyjdzie podobna, rozrzut i ogon — bardzo różne.`,
    demo: sumDemo,
    fix: { lessonId: '2.10', text: 'Wariancja sumy: dlaczego suma niezależnych składników rozrzuca się mniej' },
  },
  {
    id: 'ksztalt-etapy',
    title: 'Kształt z danych to liczba etapów',
    claim: `„Wyszło mi (średnia / odchylenie)² = ${fmtFixed(MIX_SHAPE, 1)}, więc zadanie ma dwa kroki.”`,
    body: `Kształt odczytany z danych to dopasowanie krzywej, nie dowód mechanizmu. Gdy gracze mają różne tempo (tu połowa ${rateText(SLOW)} na minutę, połowa ${rateText(FAST)}; średnie tempo dalej ${rateText(RATE0)}), rozrzut rośnie: odchylenie ${fmtFixed(MIXS.sd, 2)} min, średnia ${fmtFixed(MIXS.mean, 2)} min zamiast ${fmtFixed(MEAN0, 2)} min, a odczytany kształt (${fmtFixed(MIXS.mean, 2)} / ${fmtFixed(MIXS.sd, 2)})² = ${fmtFixed(MIX_SHAPE, 1)} — choć etapów jest ${fmtInt(K0)}. Krzywa Erlanga dla ${fmtInt(K0)} etapów nie pasuje wcale, a gamma z kształtem ${fmtFixed(MIX_SHAPE, 1)} pasuje dużo lepiej, choć nie idealnie: w danych jest mniej bardzo krótkich czasów i wyższy garb. Sam odczytany kształt tego nie zdradzi, widać to dopiero na histogramie.\n\nTa sama krzywa może mieć kilka mechanizmów. Zanim policzysz „liczbę etapów” z danych, sprawdź, czy wszyscy gracze naprawdę mają to samo tempo.`,
    watch: 'Włącz przełącznik. Zobacz, jak zmienia się średnia, odchylenie i odczytany kształt, i która krzywa pasuje do słupków.',
    demo: mixDemo,
    fix: { lessonId: '3.17', text: 'Mieszanki: krzywa jako ważona suma grup' },
  },
];
