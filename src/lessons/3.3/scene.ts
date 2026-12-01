/**
 * Lekcja 3.3 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Scena płaska (kamera ortograficzna):
 *   - góra: TAŚMA SESJI jednego testera — klocki zapalają się kolejno (niebieski = sesja bez błędu,
 *     pomarańczowy = błąd), po każdym błędzie krótka kreska kończy odcinek; licznik nad taśmą;
 *   - dół: HISTOGRAM liczby sesji (oś 1…100, koszyki co 1 do 40, dalej co 5, słupek zbiorczy „> 100”),
 *     obrys `ink` ze wzoru, znaczniki `accent` (mediana, średnia, 90. percentyl, budżet).
 * Wysokość słupka to liczba testerów na jedną wartość (w koszyku co 5 — średnio), więc pole słupka = liczba testerów.
 * `histActors` rysuje taki histogram w dowolnym prostokącie — korzystają z niego piaskownica, pułapki i zadania.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, verbFor } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, LiveFormula, SceneSpec, Vec3 } from '../../engine/types';
import { type Bins, countBins, expectedBins, meanOf, round, sdOf } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const testerow = (n: number): string => fmtCount(n, 'tester', 'testerów', 'testerów');
export const bledow = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
/** „do pierwszego błędu” albo „do zebrania 3 błędów”. */
/** Dopełniacz: „zebrania 3 błędów”, „1 błędu”. */
export const bledowGen = (n: number): string => fmtCountCase(n, 'błędu', 'błędów');
export const doBledu = (k: number): string => (k === 1 ? 'do pierwszego błędu' : `do zebrania ${bledowGen(k)}`);
/** Szansa z czterema miejscami (zaokrąglenie „połówka w górę”). */
export const prob4 = (x: number): string => fmtFixed(round(x, 4), 4);
/** Średnia i odchylenie z jednym miejscem po przecinku. */
export const one = (x: number): string => fmtFixed(round(x, 1), 1);

// ───────────────────────────── układ ─────────────────────────────

/** Kamera kroków i piaskownicy (obszar ok. 684 × 631 px). */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.4, viewWidth: 23.2 };

/** Prostokąt histogramu: wartości od 0,5 do max + 0,5 między x0 a x1; wysokość h od y0. */
export interface Box {
  x0: number;
  x1: number;
  y0: number;
  h: number;
  /** Odstęp słupka zbiorczego od końca osi. */
  gap: number;
}
export const STEP_BOX: Box = { x0: -9.7, x1: 8.3, y0: -8, h: 10.4, gap: 1.3 };

/** Taśma: 3 rzędy po 51 sesji. */
export const TAPE = { x0: -10.4, y0: 9.4, pitch: 0.42, size: 0.34, cols: 51, rows: 3 };
export const TAPE_CAP = TAPE.cols * TAPE.rows;

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

// ───────────────────────────── histogram ─────────────────────────────

export interface Marker {
  key: string;
  value: number;
  text: string;
  /** Rząd podpisu nad wykresem (0 najniżej). */
  row: number;
  dashed?: boolean;
  tag?: string;
}

export interface HistSpec {
  box: Box;
  bins: Bins;
  values: ArrayLike<number>;
  /** Obrys ze wzoru: liczba testerów i parametry (null = bez obrysu). */
  model: { n: number; k: number; p: number } | null;
  /** Skala: liczba testerów na jedną wartość, która sięga pełnej wysokości. */
  top: number;
  markers: Marker[];
  /** Klocki powyżej budżetu pomarańczowe. */
  budget?: number | null;
  /** Prefiks kluczy i id (gdy na scenie są dwa histogramy). */
  id?: string;
}

/** Przeliczenia współrzędnych histogramu. */
export function histGeom(box: Box, bins: Bins) {
  const unit = (box.x1 - box.x0) / bins.max;
  const x = (v: number): number => box.x0 + (v - 0.5) * unit;
  const overX0 = box.x1 + box.gap;
  const overX1 = overX0 + bins.overW * unit;
  return { unit, x, overX0, overX1, overC: (overX0 + overX1) / 2 };
}

/** Największa wysokość (testerów na jedną wartość) w koszykach zwykłych: z danych i z modelu. */
export function densityPeak(values: ArrayLike<number>, bins: Bins, model: { n: number; k: number; p: number } | null): number {
  const c = countBins(values, bins).counts;
  let m = 0;
  c.forEach((v, i) => (m = Math.max(m, v / (bins.hi[i] - bins.lo[i] + 1))));
  if (model) {
    const e = expectedBins(model.n, model.k, model.p, bins).counts;
    e.forEach((v, i) => (m = Math.max(m, v / (bins.hi[i] - bins.lo[i] + 1))));
  }
  return Math.max(1, m * 1.08);
}

export function histActors(o: HistSpec): { actors: ActorSpec[]; labels: LabelItem[] } {
  const { box, bins } = o;
  const g = histGeom(box, bins);
  const id = o.id ?? '';
  const yOf = (dens: number): number => box.y0 + Math.min(box.h, (box.h * dens) / o.top);
  const { counts, over } = countBins(o.values, bins);
  const items: BlockItem[] = [];
  const bar = (key: string, a: number, b: number, dens: number, color: 'blue' | 'orange', info: string): void => {
    const top = yOf(dens);
    if (top - box.y0 < 1e-6) return;
    const xa = g.x(a) - g.unit / 2;
    const xb = g.x(b) + g.unit / 2;
    items.push({ key, pos: [(xa + xb) / 2, (box.y0 + top) / 2, 0], size: [Math.max(0.02, (xb - xa) * 0.92), top - box.y0, 0.3], color, tags: [color === 'orange' ? 'ponad' : 'dane'], info });
  };
  const b = o.budget ?? null;
  bins.lo.forEach((lo, i) => {
    const hi = bins.hi[i];
    const c = counts[i];
    if (c === 0) return;
    const w = hi - lo + 1;
    const info = `${lo === hi ? sesji(lo) : `${fmtInt(lo)}–${fmtInt(hi)} sesji`}: ${testerow(c)}`;
    if (b === null || hi <= b) bar(`${id}b${i}`, lo, hi, c / w, 'blue', info);
    else if (lo > b) bar(`${id}b${i}o`, lo, hi, c / w, 'orange', info);
    else {
      bar(`${id}b${i}`, lo, b, c / w, 'blue', info);
      bar(`${id}b${i}o`, b + 1, hi, c / w, 'orange', info);
    }
  });
  if (over > 0) {
    const top = yOf(over / bins.overW);
    items.push({ key: `${id}over`, pos: [g.overC, (box.y0 + top) / 2, 0], size: [(g.overX1 - g.overX0) * 0.92, top - box.y0, 0.3], color: b !== null ? 'orange' : 'blue', tags: [b !== null ? 'ponad' : 'dane'], info: `więcej niż ${sesji(bins.max)}: ${testerow(over)}` });
  }
  const series: LineSeries[] = [];
  if (o.model) {
    const e = expectedBins(o.model.n, o.model.k, o.model.p, bins);
    const pts: Vec3[] = [[g.x(bins.lo[0]) - g.unit / 2, box.y0, 0.5]];
    e.counts.forEach((c, i) => {
      const y = yOf(c / (bins.hi[i] - bins.lo[i] + 1));
      pts.push([g.x(bins.lo[i]) - g.unit / 2, y, 0.5], [g.x(bins.hi[i]) + g.unit / 2, y, 0.5]);
    });
    pts.push([g.x(bins.max) + g.unit / 2, box.y0, 0.5]);
    series.push({ key: `${id}model`, points: pts, color: 'ink', width: 2, tags: ['model'] });
    const yo = yOf(e.over / bins.overW);
    series.push({ key: `${id}model-over`, points: [[g.overX0, box.y0, 0.5], [g.overX0, yo, 0.5], [g.overX1, yo, 0.5], [g.overX1, box.y0, 0.5]], color: 'ink', width: 2, tags: ['model'] });
  }
  const labels: LabelItem[] = [];
  const markerTop = box.y0 + box.h + 0.5;
  const ROW = 0.8;
  for (const m of o.markers) {
    const x = m.value > bins.max ? g.overC : g.x(m.value);
    const y = markerTop + m.row * ROW;
    series.push({ key: `${id}m-${m.key}`, points: [[x, box.y0, 0.6], [x, y - 0.25, 0.6]], color: 'accent', width: 2.5, dashed: m.dashed, tags: [m.tag ?? m.key] });
    const right = x > box.x0 + (box.x1 - box.x0) * 0.62;
    labels.push(label(`${id}m-${m.key}`, [right ? x + 0.1 : x - 0.1, y, 0], m.text, { style: 'value', color: 'accent', anchor: right ? 'right' : 'left', tags: [m.tag ?? m.key] }));
  }
  labels.push(label(`${id}over-t`, [g.overC, box.y0 - 0.41, 0], `> ${fmtInt(bins.max)}`, { style: 'muted', anchor: 'top' }));
  labels.push(label(`${id}over-n`, [g.overC, box.y0 - 1.05, 0], fmtInt(over), { style: 'muted', anchor: 'top' }));
  // krótka oś (do 20): co druga liczba od 1 (równe odstępy); długa oś (1–100, 1–200): dziesiąte części
  const tickVals = bins.max <= 20
    ? Array.from({ length: Math.ceil(bins.max / 2) }, (_, i) => 1 + 2 * i)
    : [1, ...[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((f) => Math.round(f * bins.max))].filter((v, i, a) => a.indexOf(v) === i);
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${id}slupki`, shape: 'box', items },
    { kind: 'lines', id: `${id}linie`, series },
    {
      kind: 'axis',
      id: `${id}os-x`,
      from: [box.x0, box.y0, 0],
      to: [box.x1, box.y0, 0],
      ticks: tickVals.map((v) => ({ t: (v - 0.5) / bins.max, label: fmtInt(v) })),
    },
    { kind: 'axis', id: `${id}os-y`, from: [box.x0 - 0.25, box.y0, 0], to: [box.x0 - 0.25, box.y0 + box.h, 0], ticks: axisTicks([0, o.top], 4, fmtInt), tickDir: [-1, 0, 0] },
  ];
  return { actors, labels };
}

// ───────────────────────────── taśma ─────────────────────────────

export interface TapeLook {
  /** Czekania testera (sesje do 1., 2., … błędu). */
  waits: number[];
  /** Ile sesji już zapalonych. */
  lit: number;
  /** Kreski na końcach odcinków (krok 5). */
  segments: boolean;
}

export const tapePos = (s: number): Vec3 => {
  const i = Math.min(TAPE_CAP, s) - 1;
  return [TAPE.x0 + (i % TAPE.cols) * TAPE.pitch, TAPE.y0 - Math.floor(i / TAPE.cols) * TAPE.pitch, 0];
};

function tapeActors(t: TapeLook | null): { blocks: BlockItem[]; lines: LineSeries[] } {
  const blocks: BlockItem[] = [];
  const lines: LineSeries[] = [];
  if (!t) return { blocks, lines };
  const ends = new Set<number>();
  let acc = 0;
  for (const w of t.waits) ends.add((acc += w));
  const n = Math.min(t.lit, TAPE_CAP);
  for (let s = 1; s <= n; s++) {
    const err = ends.has(s);
    blocks.push({ key: s, pos: tapePos(s), size: TAPE.size, color: err ? 'orange' : 'blue', tags: [err ? 'blad' : 'bez-bledu'], info: `sesja ${fmtInt(s)}: ${err ? 'błąd' : 'bez błędu'}` });
    if (t.segments && err) {
      const [x, y] = tapePos(s);
      lines.push({ key: `kon-${s}`, points: [[x + TAPE.pitch / 2, y - 0.24, 0.3], [x + TAPE.pitch / 2, y + 0.24, 0.3]], color: 'ink', width: 2 });
    }
  }
  return { blocks, lines };
}

// ───────────────────────────── cała scena kroków ─────────────────────────────

export interface Look {
  hist: HistSpec;
  tape: TapeLook | null;
  /** Licznik nad taśmą. */
  counter: string;
  title: string;
  /** Klocek spadający z taśmy na histogram: wartość i postęp spadania 0…1. */
  falling?: { value: number; fall: number } | null;
  caption: string;
  /** Gotowy histogram (klatki animacji liczą go raz). */
  histCache?: ReturnType<typeof histActors>;
}

export function sceneOf(o: Look): SceneSpec {
  const h = o.histCache ?? histActors(o.hist);
  const tp = tapeActors(o.tape);
  const fall: BlockItem[] = [];
  if (o.falling) {
    const g = histGeom(o.hist.box, o.hist.bins);
    const v = o.falling.value;
    const x = v > o.hist.bins.max ? g.overC : g.x(v);
    const from = o.tape ? tapePos(Math.min(o.tape.lit, TAPE_CAP)) : ([x, 8, 0] as Vec3);
    const to: Vec3 = [x, o.hist.box.y0 + 0.3, 0.4];
    const f = o.falling.fall;
    fall.push({ key: 'spada', pos: [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f, 0.4], size: 0.34, color: 'orange', tags: ['blad'], info: `wynik testera: ${sesji(v)}` });
  }
  const labels: LabelItem[] = [...h.labels];
  if (o.counter) labels.push(label('licznik', [TAPE.x0 - 0.2, 10.15, 0], o.counter, { anchor: 'left', keepLit: true }));
  if (o.tape) labels.push(label('legenda-tasmy', [TAPE.x0 - 0.2, 7.85, 0], 'taśma: niebieski klocek — sesja bez błędu, pomarańczowy — sesja z błędem', { style: 'muted', anchor: 'left' }));
  labels.push(label('tytul', [TAPE.x0 - 0.2, 6.6, 0], o.title, { style: 'title', anchor: 'left', keepLit: true }));
  labels.push(
    label('legenda', [TAPE.x0 - 0.2, 5.95, 0], o.hist.model ? 'klocki: dane z tego losowania; obrys: wzór' : 'wysokość słupka: liczba testerów z takim wynikiem', { style: 'muted', anchor: 'left' }),
  );
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'tasma', shape: 'box', items: tp.blocks },
    { kind: 'lines', id: 'tasma-kreski', series: tp.lines },
    { kind: 'blocks', id: 'spada', shape: 'box', items: fall },
    ...h.actors,
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, caption: o.caption };
}

/** Tytuł osi x histogramu w krokach. */
export const axisTitle = (k: number): string => (k === 1 ? 'liczba sesji do pierwszego błędu (łącznie z sesją z błędem)' : `liczba sesji do zebrania ${bledowGen(k)}`);

/**
 * Przenikanie dwóch obrazów (krok 5): klocki i podpisy jadą (mixBlocks/mixLabels robi to wywołujący),
 * tu — linie: stare gasną, nowe się pojawiają.
 */
export function fadeLines(a: LineSeries[], b: LineSeries[], q: number): LineSeries[] {
  return [...a.map((s) => ({ ...s, key: `${s.key}~`, opacity: (s.opacity ?? 1) * (1 - q) })), ...b.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * q }))];
}

// ───────────────────────────── wzory (kroki i piaskownica) ─────────────────────────────

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

/** Szansa p na ekranie: dwa miejsca (suwak idzie co 0,01). */
export const pText = (p: number): string => fmtFixed(p, 2);

/** withK = false: wersja dla jednego błędu bez symbolu k (krok 3 — k pojawia się dopiero w kroku 5). */
export function meanFormula(k: number, p: number, withK = true): LiveFormula {
  return {
    result: term('średnia liczba sesji', meanOf(k, p), fmtNum(round(meanOf(k, p), 1), 1), 'srednia'),
    expr: [withK ? term('liczba potrzebnych błędów k', k, fmtInt(k)) : '1', '/', term('szansa błędu w sesji p', p, pText(p))],
  };
}

export function sdFormula(k: number, p: number, withK = true): LiveFormula {
  const inner: LiveFormula['expr'] = withK ? [term('liczba potrzebnych błędów k', k, fmtInt(k)), '×', '(', '1', '−', term('szansa błędu p', p, pText(p)), ')'] : ['1', '−', term('szansa błędu p', p, pText(p))];
  return {
    result: term('odchylenie standardowe', sdOf(k, p), one(sdOf(k, p))),
    expr: ['pierwiastek z (', ...inner, ')', '/', term('szansa błędu p', p, pText(p))],
  };
}

/** Szansa, że n sesji wystarczy na pierwszy błąd: 1 − (1 − p) do potęgi n (z zaokrągloną potęgą na ekranie). */
export function enoughFormula(p: number, n: number, tag?: string): LiveFormula {
  const none = round((1 - p) ** n, 4);
  return {
    result: term(`szansa, że ${sesji(n)} ${verbFor(n, 'wystarczy', 'wystarczą', 'wystarczy')}`, 1 - none, fmtFixed(1 - none, 4), tag),
    expr: ['1', '−', term(`szansa, że ${sesji(n)} ${verbFor(n, 'minie', 'miną', 'minie')} bez błędu (${fmtNum(1 - p)} do potęgi ${fmtInt(n)})`, none, fmtFixed(none, 4))],
  };
}

/** Ten sam rachunek jako tekst: „1 − 0,4877 = 0,5123”. */
export function enoughText(p: number, n: number): string {
  const none = round((1 - p) ** n, 4);
  return `1 − ${fmtFixed(none, 4)} = ${fmtFixed(1 - none, 4)}`;
}

