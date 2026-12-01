/**
 * Lekcja 3.8 — pułapki (sceny płaskie, obszar ok. 667 × 450 px):
 *   1. „dwa jednostajne opóźnienia dają jednostajne” — suwak liczby składników 1 → 2 → 3 → 12:
 *      histogram sumy płaski → trójkąt → dzwon;
 *   2. „średni FPS przeliczę na średni czas klatki” — FPS z 30–120 (płaski) i czas klatki = 1000 / FPS (opadający),
 *      znaczniki 1000 / 75 = 13,3 ms i średnia 15,4 ms.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CameraSpec, Demo, LiveFormula, Readout, Trap } from '../../engine/types';
import { normalPdf } from '../../stats/prob';
import { CYCLE, FPS, MS_PER_S, FRAME_OF_MEAN, FPS_MEAN, MEAN_FRAME, N_SUM, SQRT12, STREAM_TRAP_FPS, STREAM_TRAP_SUM, SUM_K, binCounts, countBetween, dataStats, drawUniforms, round, sdChain } from './model';
import { type Box, barsOf, chartActors, frame, term, yTicksFor } from './scene';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.5, viewWidth: 23 };
const TOP = { left: -11, titleY: 7.05, legendY: 6.4 };
const KMAX = SUM_K[SUM_K.length - 1];
const K = fmtInt(MS_PER_S);

// ───────────────────────────── 1. suma jednostajnych ─────────────────────────────

export interface SumState {
  k: number;
  u: Float64Array;
}
const SUM_BOX: Box = { x0: -9.0, x1: 10.6, y0: -5.4, h: 9.2 };
const SUM_BINS = 20;
/** Skrajne pasy: dziesiąta część zakresu przy każdym końcu. */
const EDGE = 0.1;

const sumCache = new WeakMap<Float64Array, Map<number, Float64Array>>();
export function sums(s: SumState): Float64Array {
  let m = sumCache.get(s.u);
  if (!m) sumCache.set(s.u, (m = new Map()));
  let v = m.get(s.k);
  if (!v) {
    v = new Float64Array(N_SUM);
    for (let i = 0; i < N_SUM; i++) {
      let x = 0;
      for (let j = 0; j < s.k; j++) x += CYCLE * s.u[i * KMAX + j];
      v[i] = x;
    }
    m.set(s.k, v);
  }
  return v;
}
export const edgeShare = (s: SumState): number => {
  const v = sums(s);
  const span = s.k * CYCLE;
  return (N_SUM - countBetween(v, EDGE * span, (1 - EDGE) * span)) / N_SUM;
};

const sumDemo: Demo<SumState> = {
  params: [{ id: 'skladniki', label: `Liczba składników (opóźnień po 0–${fmtInt(CYCLE)} ms)`, kind: 'slider', default: 1, values: SUM_K, format: (v) => fmtInt(v) }],
  intro: `Każdy składnik to opóźnienie jednostajne od 0 do ${fmtInt(CYCLE)} ms (np. spóźnienie zapisu, czekanie na paczkę wysyłki). Histogram pokazuje ${fmtInt(N_SUM)} sum.`,
  init: (env) => {
    const raw = typeof env.params.skladniki === 'number' ? env.params.skladniki : 1;
    const k = SUM_K.reduce((b, x) => (Math.abs(x - raw) < Math.abs(b - raw) ? x : b), SUM_K[0]);
    return { k, u: drawUniforms(env, N_SUM * KMAX, STREAM_TRAP_SUM) };
  },
  view(s) {
    const span = s.k * CYCLE;
    const v = sums(s);
    const scale = SUM_BINS / (N_SUM * span);
    const counts = binCounts(v, 0, span, SUM_BINS);
    const mean = span / 2;
    const sd = (Math.sqrt(s.k) * CYCLE) / SQRT12;
    const model: Array<[number, number]> =
      s.k === 1
        ? [[0, 0], [0, 1 / CYCLE], [CYCLE, 1 / CYCLE], [CYCLE, 0]]
        : s.k === 2
          ? [[0, 0], [CYCLE, 1 / CYCLE], [2 * CYCLE, 0]]
          : Array.from({ length: 81 }, (_, i) => [(span * i) / 80, normalPdf((span * i) / 80, mean, sd)] as [number, number]);
    const peak = Math.max(...model.map((p) => p[1]));
    const top = 1.3 * Math.max(peak, Math.max(...counts) * scale);
    const ch = chartActors({
      id: 's-',
      box: SUM_BOX,
      visible: true,
      domain: [0, span],
      top,
      bars: barsOf(counts, 0, span, scale, (_i, c, a, b) => `${fmtInt(a)}–${fmtInt(b)} ms: ${fmtInt(c)}`),
      lines: [{ key: 'model', points: model, color: s.k <= 2 ? 'ink' : 'muted', width: 2.5, dashed: s.k > 2, tags: ['model'] }],
      markers: [{ key: 'srednia', value: mean, text: `środek ${fmtInt(mean)} ms`, row: 0 }],
      xTicks: Array.from({ length: 5 }, (_, i) => (span * i) / 4),
      yTicks: yTicksFor(top, 4),
      yFmt: (x) => fmtNum(x, 5),
      xTitle: s.k === 1 ? 'opóźnienie (ms)' : `suma ${fmtInt(s.k)} opóźnień (ms)`,
      yTitle: 'gęstość (na ms)',
    });
    const shape = s.k === 1 ? 'płaski prostokąt' : s.k === 2 ? 'trójkąt ze szczytem w środku' : 'coraz bardziej dzwon';
    const legend = s.k <= 2 ? 'słupki: symulacja · obrys: kształt dokładny' : 'słupki: symulacja · przerywana: dzwon o tej samej średniej i odchyleniu';
    return frame(CAM, ch.actors, ch.labels, `Suma ${fmtInt(s.k)} ${s.k === 1 ? 'opóźnienia' : 'opóźnień'}: ${shape}`, legend, 'Słupki: sumy z symulacji. Kreska: środek zakresu.', TOP);
  },
  readouts(s): Readout[] {
    const st = dataStats(sums(s));
    const e = edgeShare(s);
    const sd = sdChain(CYCLE, s.k).sum;
    return [
      { label: 'zakres sumy (ms)', text: `0–${fmtInt(s.k * CYCLE)}` },
      { label: 'odchylenie — z danych (ms)', text: fmtFixed(st.sd, 1), value: round(st.sd, 1) },
      { label: 'odchylenie — ze wzoru (ms)', text: fmtFixed(sd, 1), value: round(sd, 1) },
      { label: `część sum w skrajnych pasach (po ${fmtInt(EDGE * 100)}% zakresu z każdej strony) — z danych`, text: fmtFixed(e, 3), value: round(e, 3), strong: true },
      { label: 'to samo, gdyby suma była jednostajna', text: fmtFixed(2 * EDGE, 3), value: 2 * EDGE, strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const { sd1, rk, sum } = sdChain(CYCLE, s.k);
    return [
      { result: term('średnia sumy (ms)', (s.k * CYCLE) / 2, fmtInt((s.k * CYCLE) / 2), 'srednia'), expr: [term('liczba składników', s.k, fmtInt(s.k)), '×', term('średnia jednego (ms)', CYCLE / 2, fmtInt(CYCLE / 2))] },
      { result: term('odchylenie sumy (ms)', sum, fmtFixed(sum, 1)), expr: [term('pierwiastek z liczby składników', rk, fmtFixed(rk, 3)), '×', term('odchylenie jednego (ms)', sd1, fmtFixed(sd1, 2))], note: 'Zakres rośnie jak liczba składników, a odchylenie tylko jak pierwiastek z niej — dlatego brzegi pustoszeją.' },
    ];
  },
};

// ───────────────────────────── 2. FPS i czas klatki ─────────────────────────────

export interface FpsState {
  fps: Float64Array;
  frame: Float64Array;
}
const LEFT: Box = { x0: -9.0, x1: -1.2, y0: -5.4, h: 9.0 };
const RIGHT: Box = { x0: 2.6, x1: 10.6, y0: -5.4, h: 9.0 };
const FT = { lo: 8, hi: 34, bins: 13 };

const fpsDemo: Demo<FpsState> = {
  params: [],
  intro: `${fmtInt(FPS.n)} użytkowników ustawiło ogranicznik klatek losowo między ${fmtInt(FPS.lo)} a ${fmtInt(FPS.hi)} FPS. Z lewej FPS, z prawej czas klatki = ${K} / FPS tych samych użytkowników.`,
  init(env) {
    const u = drawUniforms(env, FPS.n, STREAM_TRAP_FPS);
    const fps = u.map((x) => FPS.lo + (FPS.hi - FPS.lo) * x);
    return { fps, frame: fps.map((f) => 1000 / f) };
  },
  view(s) {
    const fpsBins = (FPS.hi - FPS.lo) / 10;
    const c1 = binCounts(s.fps, FPS.lo, FPS.hi, fpsBins);
    const c2 = binCounts(s.frame, FT.lo, FT.hi, FT.bins);
    const top1 = 1.3 * Math.max(...c1);
    const top2 = 1.25 * Math.max(...c2);
    const mf = dataStats(s.frame).mean;
    const a = chartActors({
      id: 'f1-',
      box: LEFT,
      visible: true,
      domain: [FPS.lo, FPS.hi],
      top: top1,
      bars: barsOf(c1, FPS.lo, FPS.hi, 1, (_i, c, x0, x1) => `${fmtInt(x0)}–${fmtInt(x1)} FPS: ${fmtInt(c)}`),
      markers: [{ key: 'srednia', value: FPS_MEAN, text: `średnio ${fmtInt(FPS_MEAN)} FPS`, row: 0 }],
      xTicks: [30, 60, 90, 120],
      yTicks: yTicksFor(top1, 4),
      yFmt: fmtInt,
      xTitle: 'FPS',
      yTitle: 'użytkownicy',
    });
    const b = chartActors({
      id: 'f2-',
      box: RIGHT,
      visible: true,
      domain: [FT.lo, FT.hi],
      top: top2,
      bars: barsOf(c2, FT.lo, FT.hi, 1, (_i, c, x0, x1) => `${fmtInt(x0)}–${fmtInt(x1)} ms: ${fmtInt(c)}`, () => 'blue'),
      markers: [
        { key: 'zly', value: FRAME_OF_MEAN, text: `${K} / ${fmtInt(FPS_MEAN)} = ${fmtFixed(FRAME_OF_MEAN, 1)} ms`, row: 0, color: 'orange', dashed: true, tag: 'zly' },
        { key: 'srednia', value: MEAN_FRAME, text: `średnia ${fmtFixed(MEAN_FRAME, 1)} ms`, row: 1 },
      ],
      xTicks: [10, 15, 20, 25, 30],
      yTicks: yTicksFor(top2, 4),
      yFmt: fmtInt,
      xTitle: 'czas klatki (ms)',
      yTitle: 'użytkownicy',
    });
    return frame(CAM, [...a.actors, ...b.actors], [...a.labels, ...b.labels], 'FPS równo rozłożony, czas klatki — nie', `w tym losowaniu średni czas klatki ${fmtFixed(mf, 1)} ms · pomarańczowa kreska: czas klatki średniego FPS`, 'Z lewej FPS (płaski), z prawej czas klatki tych samych użytkowników (dużo krótkich, ogon długich).', TOP);
  },
  readouts(s): Readout[] {
    const mFps = dataStats(s.fps).mean;
    const mFrame = dataStats(s.frame).mean;
    return [
      { label: 'średni FPS — z danych', text: fmtFixed(mFps, 1), value: round(mFps, 1) },
      { label: `${K} / średni FPS (ms)`, text: fmtFixed(1000 / mFps, 1), value: round(1000 / mFps, 1), tag: 'zly' },
      { label: 'średni czas klatki — z danych (ms)', text: fmtFixed(mFrame, 1), value: round(mFrame, 1), strong: true, tag: 'srednia' },
      { label: 'średni czas klatki — ze wzoru (ms)', text: fmtFixed(MEAN_FRAME, 1), value: round(MEAN_FRAME, 1), strong: true },
    ];
  },
  formulas(): LiveFormula[] {
    const ln = round(Math.log(FPS.hi / FPS.lo), 3);
    return [
      { result: term('czas klatki średniego FPS (ms)', MS_PER_S / FPS_MEAN, fmtFixed(1000 / FPS_MEAN, 1), 'zly'), expr: [term('milisekund w sekundzie', MS_PER_S, K), '/', term('średni FPS', FPS_MEAN, fmtInt(FPS_MEAN))], note: 'To NIE jest średni czas klatki.' },
      {
        result: term('średni czas klatki (ms)', (1000 * ln) / (FPS.hi - FPS.lo), fmtFixed((1000 * ln) / (FPS.hi - FPS.lo), 1), 'srednia'),
        expr: [term('milisekund w sekundzie', MS_PER_S, K), '×', term(`ln(${fmtInt(FPS.hi)} / ${fmtInt(FPS.lo)})`, ln, fmtFixed(ln, 3)), '/', term('szerokość zakresu FPS', FPS.hi - FPS.lo, fmtInt(FPS.hi - FPS.lo))],
        note: `ln — logarytm naturalny, przycisk ln na kalkulatorze: ln(${fmtNum(FPS.hi / FPS.lo, 0)}) = ${fmtFixed(ln, 3)}.`,
      },
    ];
  },
};

/** Pułapka 1, treść: odchylenie sumy dwóch opóźnień z tych samych zaokrągleń co wzór pod sceną. */
const SD2 = sdChain(CYCLE, 2);

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'suma',
    title: 'Dwa jednostajne opóźnienia dają jednostajne',
    claim: `„Spóźnienie zapisu 0–${fmtInt(CYCLE)} ms plus wysyłka paczkami co ${fmtInt(CYCLE)} ms — razem 0–${fmtInt(2 * CYCLE)} ms, równo rozłożone.”`,
    body: `Zakres się zgadza, kształt nie. Suma dwóch niezależnych opóźnień jednostajnych to trójkąt ze szczytem w środku, w ${fmtInt(CYCLE)} ms: wynik bliski 0 wymaga, żeby OBA opóźnienia były krótkie, a wynik ze środka da się złożyć na wiele sposobów (krótkie + długie, średnie + średnie, długie + krótkie). Wartości przy 0 i ${fmtInt(2 * CYCLE)} ms są rzadkie. Każdy kolejny składnik zaokrągla kształt w stronę dzwonu, a odchylenie rośnie tylko jak pierwiastek z liczby składników: przy dwóch to ${fmtFixed(SD2.rk, 3)} × ${fmtFixed(SD2.sd1, 2)} = ${fmtFixed(SD2.sum, 1)} ms, a nie dwa razy więcej.\n\nPercentyle sumy licz z symulacji albo z danych, nie ze wzoru dla jednego składnika. Dlaczego suma wielu składników daje dzwon — lekcja 3.9, a ogólnie centralne twierdzenie graniczne — lekcja 6.3.`,
    watch: `Przesuwaj suwak: ${SUM_K.map(fmtInt).join(' → ')}. Patrz, jak słupki przy brzegach zakresu znikają, a odczyt „część sum w skrajnych pasach” spada daleko poniżej wartości dla rozkładu jednostajnego.`,
    demo: sumDemo,
    fix: { lessonId: '3.9', text: 'Rozkład normalny: suma wielu drobnych wpływów' },
  },
  {
    id: 'fps',
    title: 'Średni FPS przeliczony na średni czas klatki',
    claim: `„FPS losowo między ${fmtInt(FPS.lo)} a ${fmtInt(FPS.hi)}, średnio ${fmtInt(FPS_MEAN)}, więc średni czas klatki to ${K} / ${fmtInt(FPS_MEAN)} = ${fmtFixed(FRAME_OF_MEAN, 1)} ms.”`,
    body: `FPS jest jednostajny, ale czas klatki = ${K} / FPS już nie: zakres od ${fmtInt(FPS.lo)} do ${fmtInt(FPS_MEAN)} FPS (połowa użytkowników) daje czasy od ${fmtFixed(1000 / FPS_MEAN, 1)} do ${fmtFixed(1000 / FPS.lo, 1)} ms, a druga połowa mieści się między ${fmtFixed(1000 / FPS.hi, 1)} a ${fmtFixed(1000 / FPS_MEAN, 1)} ms. Dużo krótkich czasów i długi ogon w prawo. Średnia z ogonem jest większa: ${K} × ln(${fmtInt(FPS.hi)} / ${fmtInt(FPS.lo)}) / ${fmtInt(FPS.hi - FPS.lo)} ≈ ${fmtFixed(MEAN_FRAME, 1)} ms, a nie ${fmtFixed(FRAME_OF_MEAN, 1)} ms.\n\nPrzekształcenie zmienia rozkład, więc średnią licz na tej skali, o którą pytasz: chcesz średni czas klatki — uśredniaj czasy klatek, nie FPS.`,
    watch: 'Porównaj kształty: z lewej płasko, z prawej stromo w dół. Na prawym wykresie pomarańczowa kreska (czas klatki średniego FPS) stoi na lewo od średniej z danych.',
    demo: fpsDemo,
    fix: { lessonId: '12.8', text: 'Uśredniaj czasy klatek, nie FPS' },
  },
];
