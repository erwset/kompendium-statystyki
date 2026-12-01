/**
 * Lekcja 1.10 — budowa obrazu. Czyste funkcje: liczby → kawałki SceneSpec.
 *
 * Wykres leży na podłodze: w prawo (oś x sceny) obiekty w kadrze, w głąb (oś z sceny, „w górę” na ekranie
 * przy kamerze z góry) czas klatki. Sesja = kulka leżąca na płaszczyźnie. Środek chmury: dwie przerywane linie
 * w kolorze `accent` (w części 1 `accent` = średnia). Prostokąty od środka do punktów: niebieskie, gdy pole
 * dodatnie (obie kolumny po tej samej stronie średniej), pomarańczowe, gdy ujemne.
 * „Góra gęstości”: słupki siatki BINS × BINS nad płaszczyzną.
 */
import { lerp, lerp3, mixBlocks, mixLabels } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import { axisTicks, niceTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, LiveFormula, PlaneSpec, SceneSpec } from '../../engine/types';
import { BINS, shownQuot, shownR, type PairStats } from './model';

// ───────────────────────────── teksty ─────────────────────────────

/** „1 sesja”, „3 sesje”, „200 sesji”. */
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Dwa miejsca po przecinku (korelacje, wyniki z). */
export const f2 = (x: number): string => fmtFixed(x, 2);
/** Trzy miejsca (korelacje w pułapkach i zadaniu z botem). */
export const f3 = (x: number): string => fmtFixed(x, 3);
/** Liczba do dwóch miejsc bez zbędnych zer. */
export const num = (x: number, d = 2): string => fmtNum(x, d);
/** „0,70”, a dla NaN — „brak (jedna kolumna stała)”. */
export const rText = (r: number, d = 2): string => (Number.isFinite(r) ? fmtFixed(r, d) : 'nie da się policzyć');

// ───────────────────────────── wykres na podłodze ─────────────────────────────

export interface Plot {
  /** Środek wykresu na podłodze i jego wymiary (jednostki sceny). */
  cx: number;
  cz: number;
  w: number;
  h: number;
  /** Zakresy osi w jednostkach danych. */
  xd: [number, number];
  yd: [number, number];
  xTitle: string;
  yTitle: string;
}

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
/** Położenie wartości x na podłodze (wartości spoza zakresu przyklejone do brzegu). */
export const px = (p: Plot, x: number): number => p.cx - p.w / 2 + clamp01((x - p.xd[0]) / (p.xd[1] - p.xd[0])) * p.w;
/** Położenie wartości y (większa wartość — dalej w głąb, czyli wyżej na ekranie przy kamerze z góry). */
export const pz = (p: Plot, y: number): number => p.cz + p.h / 2 - clamp01((y - p.yd[0]) / (p.yd[1] - p.yd[0])) * p.h;

/** Główny wykres kroków: 13 × 13 jednostek, przesunięty w lewo — z prawej zostaje miejsce na tabelę i wagę. */
export const MAIN = { cx: -3.3, cz: 0, w: 13, h: 13 };
export const X_TITLE = 'obiekty w kadrze (setki)';
export const Y_TITLE = 'czas klatki (ms)';

export const plotOf = (xd: [number, number], yd: [number, number], xTitle = X_TITLE, yTitle = Y_TITLE, frame: { cx: number; cz: number; w: number; h: number } = MAIN): Plot => ({
  ...frame,
  xd,
  yd,
  xTitle,
  yTitle,
});

/** Kamera z góry (perspektywiczna, patrzy pionowo w dół — przejazd do widoku 3D jest wtedy płynny). */
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0, 50, 0.6], target: [0, 0, 0.6], fov: 26, viewWidth: 24, orbit: false };
/** Kamera w perspektywie na „górę” (krok 7). */
export const CAM_3D: CameraSpec = { mode: 'persp', position: [MAIN.cx + 4, 18, 21], target: [MAIN.cx, 1.2, 0.8], fov: 30, viewWidth: 19.5, orbit: true };
/** Kamera płaska z góry (pułapki, zadania). */
export const flatCam = (cx: number, cz: number, viewWidth: number, viewHeight: number): CameraSpec => ({ mode: 'ortho', position: [cx, 30, cz], target: [cx, 0, cz], viewHeight, viewWidth });

export function floorActor(p: Plot, id = 'plansza'): PlaneSpec {
  return { kind: 'plane', id, center: [p.cx, -0.02, p.cz], size: [p.w + 0.6, p.h + 0.6], normal: 'y', color: 'floor' };
}

export interface AxisOpts {
  idPrefix?: string;
  opacity?: number;
  xCount?: number;
  yCount?: number;
  /** Bez tytułów (małe wykresy). */
  bare?: boolean;
  xFmt?: (v: number) => string;
  yFmt?: (v: number) => string;
}

export function axesActors(p: Plot, o: AxisOpts = {}): AxisSpec[] {
  const pre = o.idPrefix ?? 'os';
  const x0 = p.cx - p.w / 2;
  const x1 = p.cx + p.w / 2;
  const z0 = p.cz + p.h / 2;
  const z1 = p.cz - p.h / 2;
  const op = o.opacity ?? 1;
  return [
    {
      kind: 'axis',
      id: `${pre}-x`,
      from: [x0, 0, z0],
      to: [x1, 0, z0],
      ticks: axisTicks(p.xd, o.xCount ?? 6, o.xFmt ?? ((v) => fmtNum(v))),
      tickDir: [0, 0, 1],
      grid: { dir: [0, 0, -1], length: p.h },
      ...(o.bare ? {} : { title: p.xTitle }),
      opacity: op,
    },
    {
      kind: 'axis',
      id: `${pre}-y`,
      from: [x0, 0, z0],
      to: [x0, 0, z1],
      ticks: axisTicks(p.yd, o.yCount ?? 6, o.yFmt ?? ((v) => fmtNum(v))),
      tickDir: [-1, 0, 0],
      grid: { dir: [1, 0, 0], length: p.w },
      ...(o.bare ? {} : { title: p.yTitle }),
      opacity: op,
    },
  ];
}

/**
 * Tytuły osi jako zwykłe podpisy, odsunięte dalej od osi niż tytuły silnika — w widoku 3D tytuł silnika
 * (odsunięty o ułamek wysokości kadru) wchodzi w perspektywie na podpisy kresek.
 */
export function axisTitleLabels(p: Plot, opacity = 1): LabelItem[] {
  return [
    { key: 'tytul-x', pos: [p.cx, 0.05, p.cz + p.h / 2 + 2], text: p.xTitle, anchor: 'top', style: 'muted', opacity },
    { key: 'tytul-y', pos: [p.cx - p.w / 2, 0.05, p.cz - p.h / 2 - 0.6], text: p.yTitle, anchor: 'bottom', style: 'muted', opacity },
  ];
}

export const BALL = 0.4;

export interface PointLook {
  color?: (i: number) => Color;
  opacity?: number;
  size?: number;
  info?: (i: number) => string;
  tags?: (i: number) => string[];
}

export function pointItems(p: Plot, xs: ArrayLike<number>, ys: ArrayLike<number>, keyPre: string, look: PointLook = {}): BlockItem[] {
  const size = look.size ?? BALL;
  return Array.from({ length: xs.length }, (_, i) => ({
    key: `${keyPre}${i}`,
    pos: [px(p, xs[i]), size / 2, pz(p, ys[i])],
    size,
    color: look.color?.(i) ?? 'neutral',
    ...(look.opacity !== undefined ? { opacity: look.opacity } : {}),
    tags: look.tags?.(i) ?? ['sesje'],
    ...(look.info ? { info: look.info(i) } : {}),
  }));
}

export const ballsActor = (items: BlockItem[], id = 'kulki'): ActorSpec => ({ kind: 'blocks', id, shape: 'sphere', items });

/** Dwie przerywane linie średnich (środek chmury). */
export function meanLines(p: Plot, mx: number, my: number, opacity = 1, id = 'srodek'): ActorSpec {
  const x = px(p, mx);
  const z = pz(p, my);
  const s = (key: string, a: [number, number], b: [number, number]): LineSeries => ({
    key,
    points: [
      [a[0], 0.03, a[1]],
      [b[0], 0.03, b[1]],
    ],
    color: 'accent',
    dashed: true,
    width: 2.5,
    opacity,
    tags: ['srodek'],
  });
  return {
    kind: 'lines',
    id,
    series: [s('sr-x', [x, p.cz + p.h / 2], [x, p.cz - p.h / 2]), s('sr-y', [p.cx - p.w / 2, z], [p.cx + p.w / 2, z])],
  };
}

/** Kolor pola: dodatnie niebieskie, ujemne pomarańczowe, zerowe neutralne. */
export const areaColor = (a: number): Color => (a > 1e-12 ? 'blue' : a < -1e-12 ? 'orange' : 'neutral');
export const areaTag = (a: number): string => (a > 1e-12 ? 'dodatnie' : a < -1e-12 ? 'ujemne' : 'zerowe');

/**
 * Prostokąty od środka chmury do punktów — po jednym aktorze `plane` na sesję (id `${pre}-i`).
 * `grow(i)` 0…1 — jaka część prostokąta jest już rozpięta (animacja kroku 3).
 */
export function rectActors(p: Plot, xs: ArrayLike<number>, ys: ArrayLike<number>, mx: number, my: number, o: { pre?: string; opacity?: number; grow?: (i: number) => number } = {}): PlaneSpec[] {
  const pre = o.pre ?? 'pole';
  const cx = px(p, mx);
  const cz = pz(p, my);
  return Array.from({ length: xs.length }, (_, i) => {
    const g = o.grow ? clamp01(o.grow(i)) : 1;
    const x = lerp(cx, px(p, xs[i]), g);
    const z = lerp(cz, pz(p, ys[i]), g);
    const a = (xs[i] - mx) * (ys[i] - my);
    return {
      kind: 'plane',
      id: `${pre}-${i}`,
      center: [(cx + x) / 2, 0.01, (cz + z) / 2],
      size: [Math.max(0.03, Math.abs(x - cx)), Math.max(0.03, Math.abs(z - cz))],
      normal: 'y',
      color: areaColor(a),
      opacity: (o.opacity ?? 0.35) * (g > 0 ? 1 : 0),
      outline: true,
      tags: [`pole-${i}`, areaTag(a)],
    };
  });
}

/**
 * Podpis przy punkcie, po zewnętrznej stronie (od środka chmury): w prawo od punktu, gdy x ≥ średnia,
 * i odsunięty w stronę, w którą punkt odstaje w y.
 */
export function sideLabel(p: Plot, key: string, x: number, y: number, mx: number, my: number, text: string, extra: Partial<LabelItem> = {}): LabelItem {
  const right = x >= mx - 1e-12;
  const dz = y > my + 1e-12 ? -0.3 : y < my - 1e-12 ? 0.3 : 0;
  return { key, pos: [px(p, x) + (right ? 0.32 : -0.32), 0.05, pz(p, y) + dz], text, anchor: right ? 'left' : 'right', style: 'value', ...extra };
}

// ───────────────────────────── waga (krok 4) ─────────────────────────────

/** Szalki wagi z prawej strony wykresu: kolumny pól dodatnich i ujemnych. */
export const SCALE_X = { pos: 6.4, neg: 10.2 };
export const SCALE_BASE_Z = MAIN.cz + MAIN.h / 2;
export const SCALE_W = 1.6;
/** Wysokość kolumny wagi na jednostkę pola. */
export const SCALE_K = 1 / 3;

/**
 * Kawałki wagi: każdy niezerowy prostokąt staje się płaskim klockiem w swojej kolumnie (pole × SCALE_K długości).
 * `at` — prostokąty na wykresie (gdy podane, kawałki leżą dokładnie na nich: punkt startowy animacji).
 */
export function pileItems(areas: readonly number[], k: number = SCALE_K, at?: PlaneSpec[], opacity = 0.8): BlockItem[] {
  const out: BlockItem[] = [];
  let pos = 0;
  let neg = 0;
  areas.forEach((a, i) => {
    if (Math.abs(a) < 1e-12) return;
    const len = Math.abs(a) * k;
    const base = a > 0 ? pos : neg;
    if (a > 0) pos += len;
    else neg += len;
    const r = at?.[i];
    out.push({
      key: `w-${i}`,
      pos: r ? [r.center[0], 0.03, r.center[2]] : [a > 0 ? SCALE_X.pos : SCALE_X.neg, 0.03, SCALE_BASE_Z - base - len / 2],
      size: r ? [r.size[0], 0.04, r.size[1]] : [SCALE_W, 0.04, Math.max(0.03, len - 0.04)],
      color: areaColor(a),
      opacity: r ? 0 : opacity,
      tags: [`pole-${i}`, areaTag(a)],
    });
  });
  return out;
}

export const pileActor = (items: BlockItem[]): ActorSpec => ({ kind: 'blocks', id: 'waga', shape: 'box', items });

// ───────────────────────────── góra gęstości ─────────────────────────────

/** Wysokość słupka = udział sesji w koszyku × BAR_K. */
export const BAR_K = 25;

/** 64 słupki nad wykresem; `grow` 0…1 — animacja wyrastania. */
export function barItems(p: Plot, counts: readonly number[], n: number, grow = 1, opacity = 0.75): BlockItem[] {
  const cw = p.w / BINS;
  const ch = p.h / BINS;
  const out: BlockItem[] = [];
  for (let j = 0; j < BINS; j++) {
    for (let i = 0; i < BINS; i++) {
      const c = counts[j * BINS + i];
      const h = Math.max(0.02, (n > 0 ? c / n : 0) * BAR_K * grow);
      out.push({
        key: `g-${i}-${j}`,
        pos: [p.cx - p.w / 2 + (i + 0.5) * cw, h / 2, p.cz + p.h / 2 - (j + 0.5) * ch],
        size: [cw * 0.86, h, ch * 0.86],
        color: 'blueSoft',
        opacity: c > 0 ? opacity * (grow > 0 ? 1 : 0) : 0,
        tags: ['gora'],
        info: fmtCount(c, 'sesja w koszyku', 'sesje w koszyku', 'sesji w koszyku'),
      });
    }
  }
  return out;
}

export const barsActor = (items: BlockItem[]): ActorSpec => ({ kind: 'blocks', id: 'gora', shape: 'box', items });

// ───────────────────────────── przenikanie obrazów ─────────────────────────────

function fadeActor(a: ActorSpec, k: number): ActorSpec {
  switch (a.kind) {
    case 'blocks':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'lines':
      return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * k })) };
    case 'labels':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'axis':
    case 'plane':
      return { ...a, opacity: (a.opacity ?? 1) * k };
  }
}

function mixLines(a: LineSeries[], b: LineSeries[], p: number): LineSeries[] {
  const from = new Map(a.map((s) => [s.key, s]));
  const out: LineSeries[] = [];
  const seen = new Set<string | number>();
  for (const s of b) {
    const f = from.get(s.key);
    seen.add(s.key);
    if (f && f.points.length === s.points.length) out.push({ ...s, points: s.points.map((pt, i) => lerp3(f.points[i], pt, p)), opacity: lerp(f.opacity ?? 1, s.opacity ?? 1, p) });
    else out.push({ ...s, opacity: (s.opacity ?? 1) * p });
  }
  for (const s of a) if (!seen.has(s.key)) out.push({ ...s, opacity: (s.opacity ?? 1) * (1 - p) });
  return out;
}

/**
 * Obraz pośredni między `a` i `b` w chwili p: wspólne klocki, linie, podpisy i prostokąty jadą po prostej,
 * osie podmieniają się w połowie (gasną i zapalają się), reszta gaśnie albo się pojawia. Kamera z `b`,
 * chyba że podano `camera`.
 */
export function crossfade(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const fromMap = new Map(a.actors.map((x) => [`${x.kind}:${x.id}`, x]));
  const actors: ActorSpec[] = [];
  const seen = new Set<string>();
  for (const y of b.actors) {
    const id = `${y.kind}:${y.id}`;
    const x = fromMap.get(id);
    seen.add(id);
    if (!x) actors.push(fadeActor(y, p));
    else if (x.kind === 'blocks' && y.kind === 'blocks') actors.push({ ...y, items: mixBlocks(x.items, y.items, p) });
    else if (x.kind === 'labels' && y.kind === 'labels') actors.push({ ...y, items: mixLabels(x.items, y.items, p) });
    else if (x.kind === 'lines' && y.kind === 'lines') actors.push({ ...y, series: mixLines(x.series, y.series, p) });
    else if (x.kind === 'plane' && y.kind === 'plane')
      actors.push({ ...y, center: lerp3(x.center, y.center, p), size: [lerp(x.size[0], y.size[0], p), lerp(x.size[1], y.size[1], p)], opacity: lerp(x.opacity ?? 1, y.opacity ?? 1, p) });
    else actors.push(p < 0.5 ? fadeActor(x, 1 - 2 * p) : fadeActor(y, 2 * p - 1));
  }
  for (const x of a.actors) if (!seen.has(`${x.kind}:${x.id}`)) actors.push(fadeActor(x, 1 - p));
  return { ...b, actors, ...(p < 0.5 && a.overlays ? { overlays: a.overlays } : {}) };
}

/** Pamięć podręczna obrazów stanów (animacje liczą view raz na stan, nie w każdej klatce). */
export function cachedView<S extends object, E>(fn: (s: S, env: E) => SceneSpec): (s: S, env: E) => SceneSpec {
  const memo = new WeakMap<S, { env: E; spec: SceneSpec }>();
  return (s, env) => {
    const hit = memo.get(s);
    if (hit && hit.env === env) return hit.spec;
    const spec = fn(s, env);
    memo.set(s, { env, spec });
    return spec;
  };
}

// ───────────────────────────── wspólne wzory i zakresy ─────────────────────────────

/** „1 setka”, „2 setki”, „5 setek”; ułamek — „1,5 setki”. */
export const setek = (x: number): string => `${fmtNum(x, 2)} ${plural(x, 'setka', 'setki', 'setek', 'setki')}`;

/** Korelacja z danych: suma iloczynów wyników z (dwa miejsca) / liczba sesji. */
export function corrFormula(st: PairStats, note?: string): LiveFormula {
  const r = shownR(st);
  return {
    result: { label: 'korelacja z danych', value: r, text: f2(r), tag: 'korelacja' },
    expr: [{ label: 'suma iloczynów wyników z', value: st.sumZ, text: fmtFixed(st.sumZ, 2), tag: 'sesje' }, '/', { label: 'liczba sesji', value: st.n, text: fmtInt(st.n), tag: 'sesje' }],
    ...(note ? { note } : {}),
  };
}

/** Kowariancja z danych: suma pól (dwa miejsca) / liczba sesji. */
export function covFormula(st: PairStats, unit: string): LiveFormula {
  const c = shownQuot(st.sumAreas, st.n, 2);
  return {
    result: { label: `kowariancja (${unit})`, value: c, text: fmtFixed(c, 2), tag: 'sesje' },
    expr: [{ label: 'suma pól ze znakiem', value: st.sumAreas, text: fmtFixed(st.sumAreas, 2), tag: 'sesje' }, '/', { label: 'liczba sesji', value: st.n, text: fmtInt(st.n), tag: 'sesje' }],
  };
}

/** Zakres osi obejmujący wszystkie wartości, z brzegami na „okrągłych” liczbach. */
export function niceDomain(lo: number, hi: number, count = 5): [number, number] {
  if (!(hi > lo)) return [lo - 1, lo + 1];
  const ticks = niceTicks(lo, hi, count);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : hi - lo;
  return [Math.floor(lo / step + 1e-9) * step, Math.ceil(hi / step - 1e-9) * step];
}

// ───────────────────────────── sceny płaskie (pułapki, zadania) ─────────────────────────────

/** Wykres płaski: 12 × 8 jednostek, z prawej miejsce na podpisy. */
export const FLAT = { cx: -2, cz: 0, w: 12, h: 8 };
export const FLAT_CAM = flatCam(0, 0.5, 21.5, 13);

/** Podpis nad wykresem płaskim. */
export const flatTopLabel = (key: string, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({
  key,
  pos: [FLAT.cx, 0.05, FLAT.cz - FLAT.h / 2 - 0.25],
  text,
  anchor: 'bottom',
  style: 'value',
  ...extra,
});

/** Podpis z prawej strony wykresu płaskiego, w wierszu k (0 — u góry). */
export const flatSideLabel = (key: string, k: number, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({
  key,
  pos: [FLAT.cx + FLAT.w / 2 + 0.4, 0.05, FLAT.cz - FLAT.h / 2 + 0.5 + k * 0.9],
  text,
  anchor: 'left',
  style: 'normal',
  ...extra,
});

/** Pułapka 3 i zadanie 4: sesje bez związku, bot i prostokąty od środka chmury (x w sztukach obiektów). */
export function botScene(pair: { x: ArrayLike<number>; y: ArrayLike<number> }, r: number, caption: string): SceneSpec {
  const xs = Array.from(pair.x);
  const ys = Array.from(pair.y);
  const last = xs.length - 1;
  const mx = xs.reduce((a, v) => a + v, 0) / xs.length;
  const my = ys.reduce((a, v) => a + v, 0) / ys.length;
  const p = plotOf(niceDomain(0, Math.max(...xs)), niceDomain(0, Math.max(...ys)), 'obiekty w kadrze', Y_TITLE, FLAT);
  return {
    camera: FLAT_CAM,
    actors: [
      floorActor(p),
      ...axesActors(p, { xCount: 5, yCount: 4, xFmt: (v) => fmtInt(v) }),
      ...rectActors(p, xs, ys, mx, my, { opacity: 0.3 }),
      meanLines(p, mx, my),
      ballsActor(
        pointItems(p, xs, ys, 'b', {
          color: (i) => (i === last ? 'highlight' : 'neutral'),
          tags: (i) => (i === last ? ['bot', `pole-${i}`] : ['sesje', `pole-${i}`]),
          info: (i) => `${i === last ? 'bot: ' : ''}${fmtInt(xs[i])} obiektów, ${fmtFixed(ys[i], 1)} ms`,
        }),
      ),
      {
        kind: 'labels',
        id: 'podpisy',
        items: [
          flatSideLabel('r', 0, `korelacja: ${rText(r, 3)}`, { style: 'value', tags: ['korelacja'] }),
          { key: 'bot', pos: [px(p, xs[last]), 0.05, pz(p, ys[last]) - 0.35], text: 'bot', anchor: 'bottom', style: 'normal', tags: ['bot'] },
        ],
      },
    ],
    caption,
  };
}
