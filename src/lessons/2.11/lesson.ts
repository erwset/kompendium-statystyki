/**
 * LEKCJA 2.11 „Wielkości ciągłe: gęstość” — od histogramu do krzywej gęstości (docs/specs/2.11.md).
 *
 * Układ plików lekcji:
 *   model.ts   — stałe przebiegu, losowanie klatek, koszyki, pola pod krzywą,
 *   scene.ts   — budowa obrazu: osie, słupki, krzywa, zacieniowane pole, podpisy,
 *   lesson.ts  — stan, siedem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan to faza + surowe czasy klatek. Liczby we wzorach, podpisy i teksty są liczone z tej tablicy
 * albo z krzywej (bez losowania) i stałych z model.ts.
 */
import { lerp, mixBlocks, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { BlockItem, Env, FormulaTerm, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AXIS,
  COARSE,
  EVENT,
  FINE,
  FINEST,
  HALF_WINDOWS,
  MS_PER_S,
  N_FRAMES,
  POINT,
  STEP_ORDER,
  STREAM_STEPS,
  ZOOM,
  alignedBins,
  area,
  binIndex,
  centeredBins,
  countIn,
  drawFrames,
  fracSd,
  height,
  roundTo,
  stepNo,
  type Bins,
  type StepId,
} from './model';
import {
  CAM_MAIN,
  MAIN,
  actorOf,
  areaItems,
  bandLabel,
  barItems,
  curveSeries,
  f3,
  f4,
  fracText,
  klatek,
  label,
  ms,
  plotScene,
  rangeMs,
  replaceActor,
  vline,
  xScale,
  yFmt,
  yOf,
  yTitle,
  type YAxisLook,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Czasy klatek (ms) z generatora — jedyne losowe dane lekcji. */
  frames: Float64Array;
}

/** Id predykcji z kroku 3. */
export const PREDICT_NARROW = '2.11-p-wezsze';

function setup(env: Env): State {
  return { phase: 'pytanie', frames: drawFrames(env, STREAM_STEPS) };
}

// ───────────────────────────── podziałki osi pionowej ─────────────────────────────

/** Szczyt osi „część klatek” — ta sama wysokość w „liczbie klatek” to FRAC_TOP × liczba klatek. */
export const FRAC_TOP = 0.42;
/** Szczyt osi gęstości (na 1 ms). */
export const DENS_TOP = 0.11;

const countAxis = (n: number): YAxisLook => ({ top: FRAC_TOP * n, title: yTitle('liczebnosc'), fmt: yFmt('liczebnosc') });
const fracAxis: YAxisLook = { top: FRAC_TOP, title: yTitle('czesc'), fmt: yFmt('czesc') };
const densAxis: YAxisLook = { top: DENS_TOP, title: yTitle('gestosc'), fmt: yFmt('gestosc') };

// ───────────────────────────── liczby kroków ─────────────────────────────

const H20 = height(POINT);
/** Wysokość krzywej przy 20 ms z czterema miejscami — składnik wzorów kroków 6–7. */
const H20_4 = roundTo(H20, 4);
const EVENT_AREA = area(EVENT[0], EVENT[1]);
const cdf4 = (x: number): number => roundTo(area(0, x), 4);
/** Krok 5: ile typowych rozrzutów częstości uznajemy za zwykłe wahanie losowania (jak „19 z 20” w lekcji 2.12). */
const SPREADS = 2;

/** Koszyki kroków 1–2: od lewego brzegu osi co 5 ms. */
const coarse = (s: State): Bins => alignedBins(s.frames, COARSE);
/** Indeks koszyka 15–20 ms w siatce kroków 1–2. */
const eventBin = (b: Bins): number => b.edges.indexOf(EVENT[0]);
/** Koszyk ze środkiem w 20 ms przy szerokości w. */
const centerBin = (b: Bins): number => binIndex(b, POINT);
/** Część klatek w koszyku przy 20 ms dla każdej szerokości z WIDTHS. */
function centerFracs(s: State): number[] {
  return [COARSE, FINE, FINEST].map((w) => {
    const b = centeredBins(s.frames, w);
    return b.counts[centerBin(b)] / b.n;
  });
}
/** Koszyk przy 20 ms jako przedział. */
function centerRange(w: number): [number, number] {
  return [POINT - w / 2, POINT + w / 2];
}
const inBins = (b: Bins): number => b.counts.reduce((a, c) => a + c, 0);
const outside = (b: Bins): number => b.n - inBins(b);
/** Klatki trwające dokładnie 20 ms. */
const exactlyAt = (s: State): number => {
  let c = 0;
  for (let i = 0; i < s.frames.length; i++) if (s.frames[i] === POINT) c++;
  return c;
};

// ───────────────────────────── słupki ─────────────────────────────

type BarMode = 'liczebnosc' | 'czesc' | 'gestosc';

function valueOf(b: Bins, k: number, mode: BarMode): number {
  const frac = b.counts[k] / b.n;
  if (mode === 'liczebnosc') return b.counts[k];
  if (mode === 'czesc') return frac;
  return frac / (b.edges[k + 1] - b.edges[k]);
}
const topOf = (mode: BarMode, n: number): number => (mode === 'liczebnosc' ? FRAC_TOP * n : mode === 'czesc' ? FRAC_TOP : DENS_TOP);

/** Słupki z wyróżnieniem (pomarańczowe) koszyków spełniających `hot`. */
function bars(b: Bins, prefix: string, value: (k: number) => number, top: number, hot: (k: number) => boolean, opacity?: number): BlockItem[] {
  return barItems(b, MAIN, AXIS, top, value, {
    color: (k) => (hot(k) ? 'orange' : 'blue'),
    opacity,
    tags: (k) => (hot(k) ? ['slupki', 'wyrozniony'] : ['slupki']),
  }, prefix);
}

const coarseBars = (s: State, mode: BarMode): BlockItem[] => {
  const b = coarse(s);
  const ev = eventBin(b);
  return bars(b, `b${COARSE}-`, (k) => valueOf(b, k, mode), topOf(mode, b.n), (k) => k === ev);
};

function centeredBars(s: State, w: number, mode: BarMode, opacity?: number): BlockItem[] {
  const b = centeredBins(s.frames, w);
  const c = centerBin(b);
  return bars(b, `b${w}-`, (k) => valueOf(b, k, mode), topOf(mode, b.n), (k) => k === c, opacity);
}

/** Klatka „podziału”: wąskie słupki zaczynają z wysokością koszyka-rodzica i dochodzą do własnej. */
function splitBars(s: State, wFrom: number, wTo: number, q: number, mode: BarMode): BlockItem[] {
  const pb = centeredBins(s.frames, wFrom);
  const cb = centeredBins(s.frames, wTo);
  const c = centerBin(cb);
  return bars(
    cb,
    `b${wTo}-`,
    (k) => {
      const mid = (cb.edges[k] + cb.edges[k + 1]) / 2;
      const pk = Math.floor((mid - pb.edges[0]) / wFrom);
      const own = valueOf(cb, k, mode);
      return pk >= 0 && pk < pb.counts.length ? lerp(valueOf(pb, pk, mode), own, q) : own;
    },
    topOf(mode, cb.n),
    (k) => k === c,
  );
}

/** Liczby nad słupkami kroków 1–2. */
function coarseLabels(s: State, mode: 'liczebnosc' | 'czesc'): LabelItem[] {
  const b = coarse(s);
  const x = xScale(MAIN, AXIS);
  const top = topOf(mode, b.n);
  const out: LabelItem[] = [];
  b.counts.forEach((c, k) => {
    if (c <= 0) return;
    const v = valueOf(b, k, mode);
    out.push(label(`n${k}`, x((b.edges[k] + b.edges[k + 1]) / 2), MAIN.y0 + yOf(MAIN, top, v) + 0.15, mode === 'liczebnosc' ? fmtInt(c) : fracText(c, b.n), { style: 'muted', anchor: 'bottom', tags: ['slupki'] }));
  });
  return out;
}

/** Podpis nad pomarańczowym słupkiem przy 20 ms (kroki 3–4). */
function centerLabel(s: State, w: number, mode: BarMode): LabelItem {
  const b = centeredBins(s.frames, w);
  const c = centerBin(b);
  const v = valueOf(b, c, mode);
  const x = xScale(MAIN, AXIS)(POINT);
  const text = `${rangeMs(b.edges[c], b.edges[c + 1])}: ${f4(v)}`;
  return label('srodek', x, MAIN.y0 + yOf(MAIN, topOf(mode, b.n), v) + 0.15, text, { color: 'orange', anchor: 'bottom', tags: ['wyrozniony'] });
}

const widthLabel = (w: number): LabelItem => bandLabel(MAIN, 'szerokosc', 'left', 1, `koszyki po ${ms(w)}`);
const curveLabel = (): LabelItem => bandLabel(MAIN, 'krzywa', 'right', 1, `krzywa przy ${ms(POINT)}: ${f4(H20)} na ms`, { tags: ['krzywa'] });

// ───────────────────────────── obraz dla dowolnego stanu ─────────────────────────────

/** Zoom kroku 6: oś pozioma i okno ±hw wokół 20 ms. */
function zoomScene(s: State, dom: [number, number], hw: number, extra: { bars?: BlockItem[]; area?: BlockItem[]; caption?: string } = {}): SceneSpec {
  const a = area(POINT - hw, POINT + hw);
  const k = countIn(s.frames, POINT - hw, POINT + hw);
  const x = xScale(MAIN, dom)(POINT);
  return plotScene({
    camera: CAM_MAIN,
    f: MAIN,
    dom,
    axisY: null,
    axisG: densAxis,
    bars: extra.bars,
    area: [...(extra.area ?? []), ...areaItems(MAIN, dom, DENS_TOP, POINT - hw, POINT + hw, 'orangeSoft', 'w', 1, 'okno')],
    curve: [curveSeries(MAIN, dom, DENS_TOP)],
    marks: [vline('punkt', MAIN, dom, POINT, 'accent', { dashed: true, tag: 'punkt' })],
    labels: [
      label('pole-okna', x, MAIN.y0 + yOf(MAIN, DENS_TOP, H20) + 0.6, `pole ≈ ${f4(a)}`, { color: 'orange', anchor: 'bottom', tags: ['okno'] }),
      bandLabel(MAIN, 'okno', 'left', 1, `okno ${rangeMs(POINT - hw, POINT + hw)}`, { tags: ['okno'] }),
      bandLabel(MAIN, 'dane', 'right', 1, `klatek w oknie: ${fmtInt(k)}`),
      bandLabel(MAIN, 'dokladnie', 'right', 2, `dokładnie ${ms(POINT)}: ${klatek(exactlyAt(s))}`),
    ],
    caption: extra.caption ?? `Powiększenie okolic ${ms(POINT)}. Zacieniowany pasek to pole pod krzywą nad oknem ${rangeMs(POINT - hw, POINT + hw)}.`,
  });
}

/** Obraz stanu z pamięcią podręczną (klatki animacji wołają view wiele razy dla tych samych stanów). */
const viewCache = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let spec = viewCache.get(s);
  if (!spec) {
    spec = buildView(s);
    viewCache.set(s, spec);
  }
  return spec;
}

function buildView(s: State): SceneSpec {
  const n = s.frames.length;
  const x = xScale(MAIN, AXIS);
  switch (s.phase) {
    case 'pytanie':
      return plotScene({
        camera: CAM_MAIN,
        f: MAIN,
        dom: AXIS,
        axisY: null,
        axisG: { ...densAxis, title: 'wysokość krzywej' },
        curve: [curveSeries(MAIN, AXIS, DENS_TOP)],
        marks: [vline('punkt', MAIN, AXIS, POINT, 'accent', { dashed: true, upTo: yOf(MAIN, DENS_TOP, H20), tag: 'punkt' })],
        labels: [label('wysokosc', x(POINT) + 0.25, MAIN.y0 + yOf(MAIN, DENS_TOP, H20) + 0.5, `przy ${ms(POINT)}: ${fmtNum(H20, 2)}`, { anchor: 'left', color: 'accent', tags: ['punkt'] })],
        caption: `Gładka krzywa czasów klatki z narzędzia profilującego. Przerywana kreska stoi przy ${ms(POINT)}.`,
      });
    case 'koszyki':
    case 'czesci': {
      const mode = s.phase === 'koszyki' ? 'liczebnosc' : 'czesc';
      const b = coarse(s);
      const out = outside(b);
      return plotScene({
        camera: CAM_MAIN,
        f: MAIN,
        dom: AXIS,
        axisY: mode === 'liczebnosc' ? countAxis(n) : fracAxis,
        bars: coarseBars(s, mode),
        labels: [
          ...coarseLabels(s, mode),
          bandLabel(MAIN, 'wszystkie', 'left', 1, `wszystkie klatki: ${fmtInt(n)}`),
          bandLabel(MAIN, 'poza', 'right', 1, mode === 'liczebnosc' ? `poza osią: ${klatek(out)}` : `poza osią: ${fracText(out, n)}`, { tags: ['poza'] }),
        ],
        caption:
          mode === 'liczebnosc'
            ? `Koszyki po ${ms(COARSE)}. Wysokość słupka to liczba klatek w koszyku; pomarańczowy słupek to koszyk ${rangeMs(EVENT[0], EVENT[1])}.`
            : `Te same słupki, inna podziałka: wysokość to część wszystkich klatek, która wpadła do koszyka.`,
      });
    }
    case 'wezsze':
      return plotScene({
        camera: CAM_MAIN,
        f: MAIN,
        dom: AXIS,
        axisY: fracAxis,
        bars: centeredBars(s, FINEST, 'czesc'),
        labels: [centerLabel(s, FINEST, 'czesc'), widthLabel(FINEST)],
        caption: `Koszyki po ${ms(FINEST)}, oś pionowa bez zmian: część klatek. Słupki są niskie, bo każdy wąski koszyk łapie mało klatek.`,
      });
    case 'gestosc':
      return plotScene({
        camera: CAM_MAIN,
        f: MAIN,
        dom: AXIS,
        axisY: null,
        axisG: densAxis,
        bars: centeredBars(s, FINEST, 'gestosc'),
        curve: [curveSeries(MAIN, AXIS, DENS_TOP)],
        labels: [widthLabel(FINEST), curveLabel()],
        caption: `Słupki podzielone przez szerokość koszyka: wysokość to część klatek na 1 ms. Gładka linia to krzywa gęstości.`,
      });
    case 'pole': {
      const b = alignedBins(s.frames, FINE);
      const k = countIn(s.frames, EVENT[0], EVENT[1]);
      return plotScene({
        camera: CAM_MAIN,
        f: MAIN,
        dom: AXIS,
        axisY: null,
        axisG: densAxis,
        area: areaItems(MAIN, AXIS, DENS_TOP, EVENT[0], EVENT[1], 'orangeSoft', 'p'),
        bars: bars(b, `c${FINE}-`, (j) => valueOf(b, j, 'gestosc'), DENS_TOP, (j) => b.edges[j] >= EVENT[0] && b.edges[j + 1] <= EVENT[1], 0.85),
        curve: [curveSeries(MAIN, AXIS, DENS_TOP)],
        labels: [
          bandLabel(MAIN, 'pole', 'left', 1, `pole pod krzywą ${rangeMs(EVENT[0], EVENT[1])}: ${f3(EVENT_AREA)}`, { color: 'orange', tags: ['pole'] }),
          bandLabel(MAIN, 'dane', 'right', 2, `z danych: ${fmtInt(k)} / ${fmtInt(n)} = ${fracText(k, n)}`, { tags: ['wyrozniony'] }),
        ],
        caption: `Pomarańczowe słupki i zacieniowane pole pod krzywą: klatki od ${fmtInt(EVENT[0])} do ${ms(EVENT[1])}.`,
      });
    }
    case 'punkt':
      return zoomScene(s, ZOOM, HALF_WINDOWS[HALF_WINDOWS.length - 1]);
    case 'odpowiedz': {
      const top = yOf(MAIN, DENS_TOP, H20);
      return plotScene({
        camera: CAM_MAIN,
        f: MAIN,
        dom: AXIS,
        axisY: null,
        axisG: densAxis,
        area: areaItems(MAIN, AXIS, DENS_TOP, EVENT[0], EVENT[1], 'orangeSoft', 'p'),
        curve: [curveSeries(MAIN, AXIS, DENS_TOP)],
        marks: [vline('punkt', MAIN, AXIS, POINT, 'accent', { dashed: true, upTo: top, tag: 'punkt' })],
        labels: [
          label('wysokosc', x(POINT) + 0.25, MAIN.y0 + top + 0.5, `${f4(H20_4)} na ms = ${fmtNum(H20_4 * MS_PER_S, 1)} na s`, { anchor: 'left', color: 'accent', tags: ['punkt'] }),
          bandLabel(MAIN, 'dokladnie', 'left', 1, `dokładnie ${ms(POINT)}: szansa ${fmtInt(0)}`, { tags: ['punkt'] }),
          bandLabel(MAIN, 'pole', 'right', 2, `${rangeMs(EVENT[0], EVENT[1])}: pole ${f3(EVENT_AREA)}`, { color: 'orange', tags: ['pole'] }),
        ],
        caption: `Krzywa gęstości: przerywana kreska przy ${ms(POINT)} pokazuje wysokość, zacieniowane pole — szansę przedziału ${rangeMs(EVENT[0], EVENT[1])}.`,
      });
    }
  }
}

// ───────────────────────────── animacje kroków ─────────────────────────────

/** Krok 3: przesunięcie siatki, potem podziały 5 → 1 → 0,25 ms; oś „część klatek” stoi w miejscu. */
function narrowFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = view(next);
  let items: BlockItem[];
  let w = COARSE;
  if (t < 0.28) items = mixBlocks(coarseBars(next, 'czesc'), centeredBars(next, COARSE, 'czesc'), phase(t, 0.02, 0.25));
  else if (t < 0.64) {
    w = FINE;
    items = splitBars(next, COARSE, FINE, phase(t, 0.32, 0.6), 'czesc');
  } else {
    w = FINEST;
    items = splitBars(next, FINE, FINEST, phase(t, 0.68, 0.95), 'czesc');
  }
  let spec = replaceActor(base, { kind: 'blocks', id: 'slupki', shape: 'box', items });
  spec = replaceActor(spec, { kind: 'labels', id: 'podpisy', items: [widthLabel(w)] });
  return { ...spec, caption: 'Koszyki się zwężają, oś pionowa stoi w miejscu.' };
}

/** Krok 4: słupki „wstają” na osi gęstości, potem przegląd 5 → 1 → 0,25 ms na tej samej osi. */
function densityFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = view(next);
  const rise = phase(t, 0.02, 0.3);
  let items: BlockItem[];
  let w = FINEST;
  if (t < 0.34) {
    // ta sama wysokość w jednostkach sceny przechodzi z podziałki „część klatek” na podziałkę gęstości
    const b = centeredBins(next.frames, FINEST);
    const c = centerBin(b);
    items = bars(b, `b${FINEST}-`, (k) => lerp((valueOf(b, k, 'czesc') / FRAC_TOP) * DENS_TOP, valueOf(b, k, 'gestosc'), rise), DENS_TOP, (k) => k === c);
  } else if (t < 0.5) {
    w = COARSE;
    items = mixBlocks(centeredBars(next, FINEST, 'gestosc'), centeredBars(next, COARSE, 'gestosc'), phase(t, 0.36, 0.48));
  } else if (t < 0.74) {
    w = FINE;
    items = splitBars(next, COARSE, FINE, phase(t, 0.52, 0.72), 'gestosc');
  } else {
    items = splitBars(next, FINE, FINEST, phase(t, 0.76, 0.96), 'gestosc');
  }
  const fy = actorOf(base, 'os-g', 'axis')!;
  const old = actorOf(view(prev), 'os-y', 'axis')!; // z pamięci podręcznej view
  let spec = replaceActor(base, { kind: 'blocks', id: 'slupki', shape: 'box', items });
  // osie po kolei (stara gaśnie, potem nowa się pojawia), żeby podpisy kresek nie stały na sobie
  spec = replaceActor(spec, { ...old, opacity: 1 - phase(t, 0.02, 0.14) });
  spec = replaceActor(spec, { ...fy, opacity: phase(t, 0.16, 0.3) });
  spec = replaceActor(spec, { kind: 'lines', id: 'krzywa', series: [curveSeries(MAIN, AXIS, DENS_TOP, 1, phase(t, 0.4, 0.7))] });
  spec = replaceActor(spec, { kind: 'labels', id: 'podpisy', items: [widthLabel(w)] });
  return { ...spec, caption: t < 0.34 ? 'Każdy słupek dzielimy przez szerokość koszyka: oś pionowa zmienia podziałkę.' : 'Ta sama oś gęstości przy koszykach coraz węższych.' };
}

/** Krok 6: zoom na okolice 20 ms, potem okno ±0,5 → ±0,005 ms zwęża się do kreski. */
function zoomFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const z = phase(t, 0.02, 0.3);
  const dom: [number, number] = [lerp(AXIS[0], ZOOM[0], z), lerp(AXIS[1], ZOOM[1], z)];
  const first = HALF_WINDOWS[0];
  const last = HALF_WINDOWS[HALF_WINDOWS.length - 1];
  const hw = first * (last / first) ** phase(t, 0.34, 0.97);
  const b = alignedBins(next.frames, FINE);
  const fade = 1 - z;
  const old = fade > 0.01 ? barItems(b, MAIN, dom, DENS_TOP, (j) => valueOf(b, j, 'gestosc'), { color: (j) => (b.edges[j] >= EVENT[0] && b.edges[j + 1] <= EVENT[1] ? 'orange' : 'blue'), opacity: 0.85 * fade }, `c${FINE}-`) : [];
  const oldArea = fade > 0.01 ? areaItems(MAIN, dom, DENS_TOP, EVENT[0], EVENT[1], 'orangeSoft', 'p', 1, 'pole', fade) : [];
  const spec = zoomScene(next, dom, hw, { bars: old, area: oldArea, caption: 'Powiększamy okolice punktu i zwężamy okno wokół niego.' });
  return z < 1 ? replaceActor(spec, { kind: 'labels', id: 'podpisy', items: [] }) : spec;
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (lbl: string, value: number, text: string, tag?: string): FormulaTerm => ({ label: lbl, value, text, ...(tag ? { tag } : {}) });

/** Wzór „suma składników = wynik” z listy składników. */
function sumFormula(result: FormulaTerm, terms: FormulaTerm[], note?: string): LiveFormula {
  const expr: LiveFormula['expr'] = [];
  terms.forEach((t, i) => {
    if (i > 0) expr.push('+');
    expr.push(t);
  });
  return { result, expr, ...(note ? { note } : {}) };
}

function fracFormula(k: number, n: number, range: [number, number], tag = 'wyrozniony'): LiveFormula {
  return {
    result: term(`część klatek w koszyku ${rangeMs(range[0], range[1])}`, k / n, fracText(k, n), tag),
    expr: [term('klatki w koszyku', k, fmtInt(k), tag), '/', term('wszystkie klatki', n, fmtInt(n))],
  };
}

function densFormula(frac: number, w: number, range: [number, number]): LiveFormula {
  return {
    result: term(`gęstość w koszyku ${rangeMs(range[0], range[1])} (na 1 ms)`, frac / w, f4(frac / w), 'wyrozniony'),
    expr: [term('część klatek w koszyku', frac, f4(frac), 'wyrozniony'), '/', term('szerokość koszyka (ms)', w, fmtNum(w, 2))],
  };
}

/** Pole pod krzywą nad 15–20 ms jako różnica pól „na lewo od”. */
function eventAreaFormula(): LiveFormula {
  const a = cdf4(EVENT[1]);
  const b = cdf4(EVENT[0]);
  return {
    result: term(`pole pod krzywą ${rangeMs(EVENT[0], EVENT[1])}`, roundTo(a - b, 4), f4(roundTo(a - b, 4)), 'pole'),
    expr: [term(`pole na lewo od ${ms(EVENT[1])}`, a, f4(a)), '−', term(`pole na lewo od ${ms(EVENT[0])}`, b, f4(b))],
    note: `Pole na lewo od ${ms(EVENT[1])} to połowa całego pola, bo ${ms(EVENT[1])} to [[mediana]] czasu klatki: połowa klatek jest krótsza.`,
  };
}

/** Pole wąskiego okna ≈ wysokość × szerokość. */
function windowFormula(hw: number): LiveFormula {
  const w = 2 * hw;
  return {
    result: term(`pole okna ${rangeMs(POINT - hw, POINT + hw)}`, H20_4 * w, fmtNum(H20_4 * w, 6), 'okno'),
    expr: [term(`wysokość krzywej przy ${ms(POINT)} (na 1 ms)`, H20_4, f4(H20_4), 'krzywa'), '×', term('szerokość okna (ms)', w, fmtNum(w, 3), 'okno')],
  };
}

// ───────────────────────────── predykcja (krok 3) ─────────────────────────────

const RATIO = COARSE / FINE;
const CENTER_AREA = area(POINT - COARSE / 2, POINT + COARSE / 2);

const predictNarrow: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NARROW,
  title: 'węższy koszyk',
  prompt: `Koszyk przy ${ms(POINT)} zwęża się z ${ms(COARSE)} do ${ms(FINE)}. Oś pionowa nadal pokazuje część klatek. **Co się stanie z wysokością słupka przy ${ms(POINT)}?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'Zostanie mniej więcej taka sama.' },
      { id: 'b', text: 'Wzrośnie.' },
      { id: 'c', text: `Spadnie, mniej więcej ${krotnie(RATIO)}.` },
    ],
  },
  hints: [
    `Wysokość słupka to część klatek, które wpadły do koszyka. Ile klatek zmieści koszyk ${krotnie(RATIO)} węższy?`,
    `Koszyk ${rangeMs(POINT - COARSE / 2, POINT + COARSE / 2)} dzieli się na ${fmtCount(RATIO, 'koszyk', 'koszyki', 'koszyków')} po ${ms(FINE)}. Klatki z szerokiego koszyka rozkładają się między nie.`,
    `Krzywa jest w tym miejscu prawie płaska, więc wąskie koszyki dostają mniej więcej po równo. Środkowy łapie ok. 1 / ${fmtInt(RATIO)} klatek szerokiego: ${f3(CENTER_AREA)} / ${fmtInt(RATIO)} = ${f3(CENTER_AREA / RATIO)} zamiast ${f3(CENTER_AREA)}. Słupek spada mniej więcej ${krotnie(RATIO)}.`,
  ],
  explanation: 'Część klatek w koszyku zależy od jego szerokości: węższy koszyk łapie mniej klatek. Dlatego wysokość słupka w histogramie części mówi tyle samo o koszyku, co o danych.',
  reveal(answer, state) {
    const s = state as State;
    const [f5, f1] = centerFracs(s);
    const truthText = `${f4(f5)} przy ${ms(COARSE)}, ${f4(f1)} przy ${ms(FINE)} — ${krotnie(f5 / f1)} mniej`;
    if (answer === 'c') return { truthText, verdict: 'trafione', comment: `Tak: koszyk ${krotnie(RATIO)} węższy łapie mniej więcej ${krotnie(RATIO)} mniej klatek, więc słupek opada. Stąd problem: wysokość zależy od szerokości koszyka.` };
    if (answer === 'a')
      return { truthText, verdict: 'daleko', comment: 'To najczęstsza odpowiedź: wydaje się, że wysokość opisuje klatki, a nie koszyk. Ale słupek liczy klatki w koszyku, a węższy koszyk łapie ich mniej. W następnym kroku zbudujemy wysokość, która od szerokości nie zależy.' };
    return { truthText, verdict: 'daleko', comment: 'Węższy koszyk nie zbiera więcej klatek — zbiera tylko te z węższego kawałka osi. Słupek opada, a nie rośnie.' };
  },
  samples: { correct: 'c', wrong: 'a' },
};

// ───────────────────────────── kroki ─────────────────────────────

const krok = (id: StepId): string => fmtInt(stepNo(id));

const steps: Array<Step<State>> = [
  {
    id: 'koszyki',
    title: `${klatek(N_FRAMES)} w koszykach`,
    what: (s) => {
      const b = coarse(s);
      const ev = eventBin(b);
      const top = Math.max(...b.counts);
      const tops = b.counts.map((c, k) => (c === top ? k : -1)).filter((k) => k >= 0);
      const where = fmtList(tops.map((k) => rangeMs(b.edges[k], b.edges[k + 1])));
      const out = outside(b);
      const tail =
        out === 0
          ? ' Żadna klatka nie wypadła poza oś.'
          : ` Poza osią ${verbFor(out, 'została', 'zostały', 'zostało')} ${klatek(out)} z długiego ogona — liczymy je osobno.`;
      const best =
        tops.length === 1 && tops[0] === ev
          ? `Najwyższy jest pomarańczowy słupek ${where}: ${klatek(top)}.`
          : `Najwyższy słupek to ${tops.length === 1 ? 'koszyk' : 'koszyki'} ${where}: ${klatek(top)}. Pomarańczowy koszyk ${rangeMs(EVENT[0], EVENT[1])} ma ${klatek(b.counts[ev])}.`;
      return `Na scenie ${klatek(b.n)} z Areny na średnim sprzęcie. Tniemy oś czasu na [[koszyk|koszyki]] (bins) po ${ms(COARSE)}, od ${ms(AXIS[0])} do ${ms(AXIS[1])}, i liczymy klatki w każdym — jak w histogramie z lekcji 0.4. ${best}${tail}`;
    },
    why: (s) =>
      `Punkt wyjścia znany z lekcji 0.4: [[histogram]] (histogram) mówi, ile klatek wpadło do każdego koszyka. Wysokość słupka to liczba klatek. Zależy ona jednak od tego, ile klatek zebraliśmy: przy ${klatek(2 * s.frames.length)} każdy słupek byłby mniej więcej ${krotnie(2)} wyższy. Dlatego w następnym kroku przechodzimy z liczby klatek na część wszystkich.`,
    formulas: (s) => {
      const b = coarse(s);
      return [
        sumFormula(
          term('klatki w koszykach na osi', inBins(b), fmtInt(inBins(b)), 'slupki'),
          b.counts.map((c, k) => term(`koszyk ${rangeMs(b.edges[k], b.edges[k + 1])}`, c, fmtInt(c), k === eventBin(b) ? 'wyrozniony' : 'slupki')),
          'Najedź na składnik: podświetlą się słupki, które liczy.',
        ),
        {
          result: term('wszystkie klatki', b.n, fmtInt(b.n)),
          expr: [term('klatki w koszykach na osi', inBins(b), fmtInt(inBins(b)), 'slupki'), '+', term('klatki poza osią', outside(b), fmtInt(outside(b)), 'poza')],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'koszyki' }),
  },
  {
    id: 'czesci',
    title: 'Z liczebności na części',
    what: (s) => {
      const b = coarse(s);
      const k = b.counts[eventBin(b)];
      return `Każdy słupek dzielimy przez liczbę wszystkich klatek, ${fmtInt(b.n)}. Kształt zostaje, zmienia się podziałka osi pionowej: teraz to część klatek. Pomarańczowy słupek: ${fmtInt(k)} / ${fmtInt(b.n)} = ${fracText(k, b.n)}. Części wszystkich koszyków razem z klatkami poza osią dają 1.`;
    },
    why: (s) => {
      const b = coarse(s);
      const k = b.counts[eventBin(b)];
      return `Część klatek w koszyku to [[częstość]] (relative frequency) — szacunek szansy z lekcji 2.1: losowa klatka trwa od ${fmtInt(EVENT[0])} do ${ms(EVENT[1])} z szansą mniej więcej ${fracText(k, b.n)}. Rachunek bez losowania daje ${f3(EVENT_AREA)}; skąd ta liczba, pokaże krok ${krok('pole')}. Taka wysokość nie zależy już od liczby klatek. Zależy jednak od czegoś innego — od szerokości koszyka. To sprawdzimy teraz.`;
    },
    formulas: (s) => {
      const b = coarse(s);
      const ev = eventBin(b);
      const out = outside(b);
      return [
        fracFormula(b.counts[ev], b.n, EVENT),
        sumFormula(term('wszystkie części razem', 1, fmtNum(1)), [
          ...b.counts.map((c, k) => term(`koszyk ${rangeMs(b.edges[k], b.edges[k + 1])}`, c / b.n, fracText(c, b.n), k === ev ? 'wyrozniony' : 'slupki')),
          term('poza osią', out / b.n, fracText(out, b.n), 'poza'),
        ]),
      ];
    },
    apply: (s) => ({ ...s, phase: 'czesci' }),
  },
  {
    id: 'wezsze',
    title: 'Węższe koszyki',
    predict: predictNarrow,
    what: (s) => {
      const fr = centerFracs(s);
      const shift = POINT - COARSE / 2 - EVENT[0];
      return `Najpierw przesunęliśmy siatkę o ${ms(Math.abs(shift))}, żeby jeden koszyk miał środek dokładnie w ${ms(POINT)} — wtedy przy każdej szerokości mówimy o tym samym miejscu osi. Potem zwężaliśmy koszyki: ${ms(COARSE)}, ${ms(FINE)}, ${ms(FINEST)}. Każdy słupek rozpadał się na węższe, a te opadały. Pomarańczowy słupek przy ${ms(POINT)}: ${f4(fr[0])}, potem ${f4(fr[1])}, w końcu ${f4(fr[2])} wszystkich klatek.`;
    },
    why: (s) => {
      const [f5, f1] = centerFracs(s);
      return `Węższy koszyk łapie mniej klatek, więc część klatek w koszyku spada razem z szerokością: koszyk ${krotnie(RATIO)} węższy ma tu ${krotnie(f5 / f1)} mniej klatek. Taka wysokość mówi więc tyle samo o koszyku, co o klatkach — dwóch histogramów o różnych koszykach nie da się nią porównać. Potrzebna jest wysokość, która od szerokości koszyka nie zależy. Zbudujemy ją w następnym kroku.`;
    },
    formulas: (s) => {
      const fr = centerFracs(s);
      const out = [COARSE, FINE, FINEST].map((w, i) => {
        const b = centeredBins(s.frames, w);
        return fracFormula(b.counts[centerBin(b)], b.n, centerRange(w), i === 2 ? 'wyrozniony' : undefined);
      });
      return [
        ...out,
        {
          result: term(`ile razy niższy słupek przy ${ms(FINE)}`, fr[0] / fr[1], fmtNum(fr[0] / fr[1], 1)),
          expr: [term(`część przy ${ms(COARSE)}`, fr[0], f4(fr[0])), '/', term(`część przy ${ms(FINE)}`, fr[1], f4(fr[1]))],
          note: `Koszyk jest ${krotnie(RATIO)} węższy.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'wezsze' }),
    animate: {
      duration: 6,
      frame: (prev, next, t) => narrowFrame(prev, next, t),
      lead: `Przesuwamy siatkę tak, żeby jeden koszyk miał środek w ${ms(POINT)}, a potem zwężamy koszyki: do ${ms(FINE)}, a potem do ${ms(FINEST)}. Oś pionowa stoi w miejscu.`,
    },
  },
  {
    id: 'gestosc',
    title: 'Dzielimy przez szerokość: gęstość',
    what: (s) => {
      const fr = centerFracs(s);
      return `Każdą część klatek dzielimy przez szerokość jej koszyka w milisekundach. Słupek przy ${ms(POINT)}: przy ${ms(COARSE)} — ${f4(fr[0])} / ${fmtInt(COARSE)} = ${f4(fr[0] / COARSE)}, przy ${ms(FINE)} — ${f4(fr[1])} / ${fmtInt(FINE)} = ${f4(fr[1] / FINE)}, przy ${ms(FINEST)} — ${f4(fr[2])} / ${fmtNum(FINEST)} = ${f4(fr[2] / FINEST)} na ms. Przy każdej szerokości słupki stoją teraz mniej więcej na tej samej wysokości. Im węższe koszyki, tym dokładniej obrysowują gładką krzywą — tę z narzędzia profilującego.`;
    },
    why: () =>
      `Ta wysokość to [[gęstość prawdopodobieństwa]] (probability density): jaka część klatek przypada na 1 ms szerokości osi w danym miejscu. Nie zależy od szerokości koszyka, więc można ją czytać i porównywać między histogramami. Gładka krzywa to gęstość, jaką dałoby bardzo wiele klatek w bardzo wąskich koszykach. Przy ${ms(POINT)} ma wysokość ${f4(H20)} na ms. Gęstość nie jest jednak szansą — jak z niej wrócić do szansy, pokaże następny krok.`,
    formulas: (s) => {
      const fr = centerFracs(s);
      return [COARSE, FINE, FINEST].map((w, i) => ({
        ...densFormula(fr[i], w, centerRange(w)),
        ...(i === 2 ? { note: `Krzywa gęstości w tym miejscu: ${f4(H20)} na ms.` } : {}),
      }));
    },
    apply: (s) => ({ ...s, phase: 'gestosc' }),
    animate: {
      duration: 6.5,
      frame: (prev, next, t) => densityFrame(prev, next, t),
      lead: `Dzielimy każdy słupek przez szerokość jego koszyka. Oś pionowa zmienia podziałkę, a potem jeszcze raz przechodzimy przez koszyki ${ms(COARSE)}, ${ms(FINE)} i ${ms(FINEST)}.`,
    },
  },
  {
    id: 'pole',
    title: 'Szansa to pole',
    what: (s) => {
      const b = alignedBins(s.frames, FINE);
      const n = s.frames.length;
      const k = countIn(s.frames, EVENT[0], EVENT[1]);
      const inside = b.counts.filter((_, j) => b.edges[j] >= EVENT[0] && b.edges[j + 1] <= EVENT[1]).length;
      return `Wracamy do koszyków po ${ms(FINE)} na osi gęstości i zaznaczamy przedział ${rangeMs(EVENT[0], EVENT[1])}: słupki są pomarańczowe, a pod krzywą stoi zacieniowane pole. Słupek ma wysokość równą gęstości i szerokość ${ms(FINE)}, więc jego powierzchnia = gęstość × szerokość = część klatek w koszyku. Suma ${fmtCount(inside, 'słupka', 'słupków', 'słupków')} daje ${fracText(k, n)} — tyle samo co ${fmtInt(k)} / ${fmtInt(n)} z kroku ${krok('czesci')}. Pole pod gładką krzywą nad tym przedziałem wynosi ${f3(EVENT_AREA)}.`;
    },
    why: (s) => {
      const n = s.frames.length;
      const k = countIn(s.frames, EVENT[0], EVENT[1]);
      const d = Math.abs(k / n - EVENT_AREA);
      // typowy rozrzut częstości zaokrąglony jak w tekście, żeby „2 × … = …” zgadzało się co do cyfry
      const sd1 = roundTo(fracSd(EVENT_AREA, n), 4);
      const sd2 = SPREADS * sd1;
      const two = `${fmtInt(SPREADS)} typowe rozrzuty częstości przy ${klatek(n)} (${fmtInt(SPREADS)} × ${f4(sd1)} = ${f4(sd2)})`;
      const diff =
        d <= sd2
          ? `różnica ${f4(d)} jest mniejsza niż ${two}, czyli zwykła dla losowania`
          : `różnica ${f4(d)} jest większa niż ${two} — losowanie raz na jakiś czas tak wypada`;
      return `Mnożenie przez szerokość cofa dzielenie z kroku ${krok('gestosc')}: z gęstości wracamy do części klatek, czyli do szansy. Na wykresie gęstości szansa przedziału to więc **pole** pod krzywą nad tym przedziałem, a nie wysokość. Pole pod całą krzywą wynosi 1, bo wszystkie klatki razem to całość. Z danych wyszło ${fracText(k, n)}, z krzywej ${f4(EVENT_AREA)}: ${diff}. Skoro szansa to pole, co z pojedynczym punktem, takim jak ${ms(POINT)}? To sprawdzi następny krok.`;
    },
    formulas: (s) => {
      const b = alignedBins(s.frames, FINE);
      const n = s.frames.length;
      const expr: LiveFormula['expr'] = [];
      let sum = 0;
      b.counts.forEach((c, j) => {
        if (!(b.edges[j] >= EVENT[0] && b.edges[j + 1] <= EVENT[1])) return;
        if (expr.length > 0) expr.push('+');
        sum += c;
        expr.push(term(`gęstość ${rangeMs(b.edges[j], b.edges[j + 1])}`, c / n / FINE, fracText(c, n), 'wyrozniony'), '×', term('szerokość (ms)', FINE, fmtNum(FINE)));
      });
      return [
        {
          result: term(`szansa (${rangeMs(EVENT[0], EVENT[1])}) z koszyków`, sum / n, fracText(sum, n), 'wyrozniony'),
          expr,
          note: 'Każdy iloczyn to powierzchnia jednego pomarańczowego słupka, czyli część klatek w jego koszyku.',
        },
        eventAreaFormula(),
      ];
    },
    apply: (s) => ({ ...s, phase: 'pole' }),
  },
  {
    id: 'punkt',
    title: 'Punkt ma pole zero',
    what: (s) => {
      const [a1, a2, a3] = HALF_WINDOWS.map((hw) => H20_4 * 2 * hw);
      const k = countIn(s.frames, POINT - HALF_WINDOWS[2], POINT + HALF_WINDOWS[2]);
      const w = HALF_WINDOWS.map((hw) => ms(2 * hw));
      return `Oś pokazuje teraz tylko ${rangeMs(ZOOM[0], ZOOM[1])}. Krzywa jest tu prawie płaska, na wysokości ok. ${f4(H20_4)} na ms. Okno wokół ${ms(POINT)} zwężało się za każdym razem ${krotnie(HALF_WINDOWS[0] / HALF_WINDOWS[1])}: ${fmtList(w)}. Pole nad nim, czyli wysokość × szerokość, malało tak samo: ${fmtNum(a1, 6)}, ${fmtNum(a2, 6)}, ${fmtNum(a3, 6)} — zacieniowany pasek zrobił się kreską. W ostatnim oknie ${verbFor(k, 'leży', 'leżą', 'leży')} ${klatek(k)} z danych, a klatek trwających dokładnie ${ms(POINT)} jest ${fmtInt(exactlyAt(s))}.`;
    },
    why: () =>
      `Okno można zwężać bez końca, a pole za każdym razem maleje tyle samo razy co szerokość. Dla samego punktu ${ms(POINT)}, o szerokości zero, zostaje pole zero. Czas klatki to [[zmienna ciągła]] (continuous random variable): może przyjąć każdą wartość z przedziału, więc „dokładnie ${fmtFixed(POINT, 3)}… ms” ma szansę zero. Dlatego pytamy zawsze o przedziały. W logach „${fmtFixed(POINT, 1)} ms” to zapis z dokładnością do ${ms(2 * HALF_WINDOWS[1])}, czyli w praktyce przedział ${rangeMs(POINT - HALF_WINDOWS[1], POINT + HALF_WINDOWS[1])} — z szansą ok. ${fmtPct(area(POINT - HALF_WINDOWS[1], POINT + HALF_WINDOWS[1]), 1)}.`,
    formulas: (s) => {
      const n = s.frames.length;
      const fs = HALF_WINDOWS.map((hw) => windowFormula(hw));
      const exact = HALF_WINDOWS.map((hw) => f4(area(POINT - hw, POINT + hw)));
      const data = HALF_WINDOWS.map((hw) => fracText(countIn(s.frames, POINT - hw, POINT + hw), n));
      fs[fs.length - 1] = { ...fs[fs.length - 1], note: `Pola policzone dokładnie z krzywej: ${fmtList(exact)}. Z danych (klatki w oknie / wszystkie): ${fmtList(data)}.` };
      return fs;
    },
    apply: (s) => ({ ...s, phase: 'punkt' }),
    animate: {
      duration: 6,
      frame: (prev, next, t) => zoomFrame(prev, next, t),
      lead: `Powiększamy okolice ${ms(POINT)} i zwężamy okno wokół tego punktu.`,
    },
  },
  {
    id: 'odpowiedz',
    title: `Odpowiedź: jak czytać ${fmtNum(H20, 2)}`,
    what: () => {
      const a1 = area(POINT - HALF_WINDOWS[0], POINT + HALF_WINDOWS[0]);
      return `Wysokość ${fmtNum(H20, 2)} przy ${ms(POINT)} znaczy: ok. ${fmtPct(H20)} klatek przypada na każdą 1 ms szerokości wokół ${ms(POINT)}. Kolega powinien był powiedzieć: ok. ${fmtPct(a1)} klatek trwa od ${fmtNum(POINT - HALF_WINDOWS[0], 3)} do ${ms(POINT + HALF_WINDOWS[0])}. Ta sama krzywa narysowana w sekundach ma przy ${fmtNum(POINT / MS_PER_S, 3)} s wysokość ok. ${fmtNum(H20_4 * MS_PER_S, 1)}: sekunda to ${fmtInt(MS_PER_S)} ms, więc na 1 s szerokości przypada ${fmtInt(MS_PER_S)} razy więcej. Szansą ${fmtNum(H20_4 * MS_PER_S, 1)} być nie może, gęstością — owszem.\n\nOdpowiedzi na pytanie: dokładnie ${ms(POINT)} — szansa 0; od ${fmtInt(EVENT[0])} do ${ms(EVENT[1])} — pole ${f3(EVENT_AREA)}, czyli ok. ${fmtPct(EVENT_AREA, 1)} klatek.`;
    },
    why: () =>
      `Reguła do zapamiętania: szansa = pole pod krzywą nad przedziałem, wysokość = szansa na jednostkę osi. Wysokość zmienia się razem z jednostką i może przekraczać 1; pole — nigdy. Z samej wysokości szansę dostaniesz tylko dla wąskiego przedziału: szansa ≈ wysokość × szerokość. Tak będziemy czytać wszystkie rozkłady ciągłe w części 3.`,
    formulas: () => [
      {
        result: term('wysokość przy tej samej klatce, na 1 s', H20_4 * MS_PER_S, fmtNum(H20_4 * MS_PER_S, 1), 'punkt'),
        expr: [term(`wysokość przy ${ms(POINT)} (na 1 ms)`, H20_4, f4(H20_4), 'punkt'), '×', term('milisekundy w sekundzie', MS_PER_S, fmtInt(MS_PER_S))],
      },
      eventAreaFormula(),
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.11: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem (przegląd ziaren 1–40): wszystkie liczby z losowania w krokach, pułapce 2 i zadaniu 5
 * leżą w granicach 1 σ od rachunku, a w oknie ±0,005 ms jest co najmniej jedna klatka
 * (tests/lessons/2.11.test.ts, „przebieg domyślny”).
 */
export const DEFAULT_SEED_2_11 = 31;

const lesson: Lesson<State> = {
  id: '2.11',
  title: `Jaka jest szansa klatki dokładnie ${fmtInt(POINT)} ms?`,
  part: 2,
  level: 'rdzeń',
  requires: ['0.4', '2.9'],
  defaultSeed: DEFAULT_SEED_2_11,
  question: () =>
    `Czas klatki w Arenie na średnim sprzęcie. Wykres z narzędzia profilującego pokazuje gładką krzywą, która przy ${ms(POINT)} ma wysokość **${fmtNum(H20, 2)}**. Kolega mówi: „${fmtPct(H20)} klatek trwa ${ms(POINT)}”. Jaka jest naprawdę szansa, że losowa klatka trwa **dokładnie** ${ms(POINT)}, a jaka — że trwa **od ${fmtInt(EVENT[0])} do ${ms(EVENT[1])}**?`,
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów: wartości słupków i stałe kroków. */
export const _test = { valueOf, centerFracs, coarse, H20_4 };
