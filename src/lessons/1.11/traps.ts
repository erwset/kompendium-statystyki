/**
 * Lekcja 1.11 — pułapki („kiedy to kłamie”), każda z pokazem na płasko:
 *   1. „Spearman zawsze lepszy, bo odporny” — dwa zbiory 20 sesji o tej samej kolejności: klatka rośnie o włos
 *      albo o 30 ms; Spearman w obu = 1,
 *   2. „Kendall 0,71 to słabszy związek niż Spearman 0,89” — suwak siły przy prostej; paski: prawda (bez losowania).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { BlockItem, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { kendallTauB, pearson, ranks, spearman } from '../../stats/describe';
import { CURVATURE, N_BIG, STRENGTH, STREAM_TRAP2, drawPairs, truth, type PairOpts } from './model';
import { CORR_KEYS, CORR_NAME, TRAP_LAYOUT, TRAP_VIEW, at, barValues, numTicks, pairsScene, r2, sesji, titleLabel, xAxis, yAxis, type Chart } from './scene';

// ───────────────────────────── 1. o włos czy o 30 ms ─────────────────────────────

export const TRAP1_N = 20;
export const TRAP1_START_MS = 15;
/** Wzrost klatki od pierwszej do ostatniej sesji: zbiór A, zbiór B. */
export const TRAP1_RISE: [number, number] = [1, 30];
/** Obiekty w kadrze (tys.): co pół tysiąca. */
export const TRAP1_X: readonly number[] = Array.from({ length: TRAP1_N }, (_, i) => 0.5 * (i + 1));
const yOf = (rise: number): number[] => TRAP1_X.map((_, i) => TRAP1_START_MS + rise * (i / (TRAP1_N - 1)) ** 2);
export const TRAP1_Y: [number[], number[]] = [yOf(TRAP1_RISE[0]), yOf(TRAP1_RISE[1])];
const NAMES = ['zbiór A', 'zbiór B'];

const T1_CHARTS: [Chart, Chart] = [
  { x0: -8.4, x1: -1.8, y0: -1.6, y1: 4.4, dx: [0, 10], dy: [10, 50] },
  { x0: 3.0, x1: 9.6, y0: -1.6, y1: 4.4, dx: [0, 10], dy: [10, 50] },
];

const twinDemo: Demo<Record<string, never>> = {
  params: [],
  intro: `Dwa zbiory po ${fmtInt(TRAP1_N)} sesji w Arenie. Kolejność jest ta sama: w obu każda następna sesja ma więcej obiektów i dłuższą klatkę. Różni je tylko to, o ile klatka rośnie.`,
  init: () => ({}),
  view(): SceneSpec {
    const blocks: BlockItem[] = [];
    const labels: LabelItem[] = [titleLabel(`Ta sama kolejność ${fmtInt(TRAP1_N)} sesji, inna skala wzrostu`, TRAP_LAYOUT.titleY)];
    const axes = T1_CHARTS.flatMap((c, k) => {
      const y = TRAP1_Y[k];
      y.forEach((v, i) => blocks.push({ key: `${k}-${i}`, pos: at(c, TRAP1_X[i], v), size: 0.26, color: k === 0 ? 'blue' : 'orange', tags: [`zbior-${k}`], info: `${NAMES[k]}, sesja ${fmtInt(i + 1)}: ${fmtNum(TRAP1_X[i], 1)} tys. obiektów, ${fmtFixed(v, 2)} ms` }));
      const mid = (c.x0 + c.x1) / 2;
      labels.push(
        { key: `nazwa-${k}`, pos: [mid, -4.0, 0.5], text: `${NAMES[k]}: wzrost o ${fmtNum(TRAP1_RISE[k], 1)} ms`, style: 'title', color: k === 0 ? 'blue' : 'orange', tags: [`zbior-${k}`], keepLit: true },
        { key: `sp-${k}`, pos: [mid, -4.8, 0.5], text: `Spearman ${r2(spearman(TRAP1_X, y))}, Pearson ${r2(pearson(TRAP1_X, y))}`, tags: [`zbior-${k}`] },
      );
      return [yAxis(c, `y-${k}`, 'czas klatki (ms)', numTicks(c.dy, 4)), xAxis(c, `x-${k}`, 'obiekty w kadrze (tys.)', numTicks(c.dx, 5))];
    });
    return {
      camera: TRAP_VIEW.cam,
      actors: [...axes, { kind: 'blocks', id: 'sesje', shape: 'sphere', items: blocks }, { kind: 'labels', id: 'podpisy', items: labels }],
      caption: 'Oba wykresy mają tę samą skalę pionową. Kolejność sesji jest identyczna, więc rangi też.',
    };
  },
  formulas(): LiveFormula[] {
    return TRAP1_Y.map((y, k) => {
      const first = y[0];
      const last = y[y.length - 1];
      return {
        result: { label: `wzrost klatki, ${NAMES[k]} (ms)`, value: last - first, text: fmtNum(last - first, 1), tag: `zbior-${k}` },
        expr: [{ label: 'klatka ostatniej sesji', value: last, text: fmtNum(last, 1), tag: `zbior-${k}` }, '−', { label: 'klatka pierwszej sesji', value: first, text: fmtNum(first, 1), tag: `zbior-${k}` }],
      };
    });
  },
  readouts(): Readout[] {
    return TRAP1_Y.flatMap((y, k) => [
      { label: `Spearman, ${NAMES[k]}`, text: r2(spearman(TRAP1_X, y)), value: spearman(TRAP1_X, y), tag: `zbior-${k}`, strong: true },
      { label: `Kendall, ${NAMES[k]}`, text: r2(kendallTauB(TRAP1_X, y)), value: kendallTauB(TRAP1_X, y), tag: `zbior-${k}` },
    ]);
  },
};

// ───────────────────────────── 2. Kendall a Spearman ─────────────────────────────

export const TRAP2_STRENGTH = 0.7;

interface ScaleState {
  opts: PairOpts;
  x: Float64Array;
  y: Float64Array;
}

const TRUTH_NOTE = { pearson: ' (prawda)', spearman: ' (prawda)', kendall: ' (prawda)' };

const scaleDemo: Demo<ScaleState> = {
  params: [{ id: 'sila', label: 'Siła zależności (prosta)', kind: 'slider', default: TRAP2_STRENGTH, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) }],
  intro: `Zależność po prostej, ${sesji(N_BIG)} z ziarna pod sceną. Paski pokazują prawdę tego świata (bez losowania). Przesuwaj siłę i patrz na pasek Kendalla i pasek Spearmana.`,
  init(env) {
    const v = env.params.sila;
    const strength = Math.min(0.95, Math.max(0, typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 20) / 20 : TRAP2_STRENGTH));
    const opts: PairOpts = { shape: 'linear', strength, curvature: CURVATURE, n: N_BIG };
    const d = drawPairs(env.rng(STREAM_TRAP2), opts);
    return { opts, x: d.x, y: d.y };
  },
  view(s): SceneSpec {
    const t = truth(s.opts);
    return pairsScene(
      TRAP_LAYOUT,
      s.x,
      s.y,
      {
        u: false,
        ranks: true,
        bars: barValues({ pearson: t.pearson, spearman: t.spearman, kendall: t.kendall }, r2, {}, TRUTH_NOTE),
        counter: null,
        title: `Prosta, siła ${fmtFixed(s.opts.strength, 2)}: prawda trzech korelacji`,
        caption: 'Z lewej wartości, z prawej rangi jednej próby. Paski: prawdziwe korelacje świata przy tej sile.',
      },
      ranks(s.x),
      ranks(s.y),
    );
  },
  formulas(s): LiveFormula[] {
    const t = truth(s.opts);
    const K = Math.round(t.kendall * 100) / 100;
    const S = Math.round(t.spearman * 100) / 100;
    const P = Math.round(t.pearson * 100) / 100;
    if (S === 0) return [];
    return [
      {
        result: { label: 'Kendall jako część Spearmana', value: K / S, text: fmtFixed(K / S, 2) },
        expr: [{ label: 'Kendall (prawda)', value: K, text: r2(K), tag: 'kendall' }, '/', { label: 'Spearman (prawda)', value: S, text: r2(S), tag: 'spearman' }],
        note: `Przy tej samej zależności (siła ${fmtFixed(s.opts.strength, 2)}, Pearson ${r2(P)}) obie liczby mówią to samo, tylko w innych jednostkach.`,
      },
    ];
  },
  readouts(s): Readout[] {
    const t = truth(s.opts);
    const data = { pearson: pearson(s.x, s.y), spearman: spearman(s.x, s.y), kendall: kendallTauB(s.x, s.y) };
    return CORR_KEYS.flatMap((k) => [
      { label: `${CORR_NAME[k]}: prawda`, text: r2(t[k]), value: t[k], tag: k, strong: k !== 'pearson' },
      { label: `${CORR_NAME[k]}: z tej próby`, text: r2(data[k]), value: data[k], tag: k },
    ]);
  },
};

const S_DEF = truth({ shape: 'curved', strength: STRENGTH, curvature: CURVATURE, n: N_BIG });
const T_07 = truth({ shape: 'linear', strength: TRAP2_STRENGTH, curvature: CURVATURE, n: N_BIG });

export const traps: Trap[] = [
  {
    id: 'spearman-zawsze',
    title: 'Rangi zapominają, o ile',
    claim: '„Spearman jest zawsze lepszy od Pearsona, bo jest odporny. Od dziś raportuję tylko jego.”',
    body: `Kusi, bo w tej lekcji Spearman wygrywa: widzi zależność, którą Pearson zaniża. Ale żadna korelacja nie mówi, o ile rośnie klatka, a rangi zapominają nawet, jak daleko od siebie leżą wartości. W pokazie dwa zbiory po ${fmtInt(TRAP1_N)} sesji mają tę samą kolejność. W zbiorze A klatka rośnie od ${fmtInt(TRAP1_START_MS)} do ${fmtInt(TRAP1_START_MS + TRAP1_RISE[0])} ms, w zbiorze B od ${fmtInt(TRAP1_START_MS)} do ${fmtInt(TRAP1_START_MS + TRAP1_RISE[1])} ms. Spearman w obu wynosi ${r2(spearman(TRAP1_X, TRAP1_Y[0]))}, Pearson w obu ${r2(pearson(TRAP1_X, TRAP1_Y[0]))}, a znaczenie praktyczne jest zupełnie inne: milisekunda to szum, ${fmtInt(TRAP1_RISE[1])} ms to spadek płynności, który gracz poczuje.\n\nKorelacja, rangowa czy Pearsona, mówi, CZY klatka rośnie z liczbą obiektów, a nie O ILE. Do „o ile” potrzebne jest nachylenie: ile milisekund dokłada każdy tysiąc obiektów. Dlatego obok Spearmana podawaj nachylenie albo wykres, a nie samą korelację.`,
    watch: 'Porównaj oba wykresy w tej samej skali pionowej, a potem oba podpisy „Spearman”. Sprawdź we wzorach, o ile rośnie klatka w każdym zbiorze.',
    demo: twinDemo,
    fix: { lessonId: '9.1', text: 'Regresja liniowa: o ile rośnie klatka z każdym tysiącem obiektów' },
  },
  {
    id: 'kendall-slabszy',
    title: 'Kendall i Spearman mają różne skale',
    claim: `„Kendall wyszedł ${r2(S_DEF.kendall)}, a Spearman ${r2(S_DEF.spearman)}. Kendall pokazuje więc słabszy związek.”`,
    body: `Kusi, bo obie nazywają się „korelacja rangowa” i obie biegną od −1 do 1. Ale to różne skale. Kendall to różnica odsetków par zgodnych i niezgodnych. Spearman to korelacja z lekcji 1.10 policzona na rangach. Przy tej samej zależności Kendall jest zwykle wyraźnie niższy: przy prostej o sile ${fmtFixed(TRAP2_STRENGTH, 2)} prawda to Kendall ${r2(T_07.kendall)} i Spearman ${r2(T_07.spearman)} — jeden świat, dwie liczby.\n\nPorównuj Kendalla z Kendallem, Spearmana ze Spearmanem, a w raporcie zawsze pisz, którą korelację podajesz.`,
    watch: 'Przesuń suwak siły od zera do końca. Pasek Kendalla nigdy nie wychodzi poza pasek Spearmana, choć opisują tę samą zależność.',
    demo: scaleDemo,
    fix: { lessonId: '8.F2', text: 'Testy korelacji Spearmana i Kendalla' },
  },
];
