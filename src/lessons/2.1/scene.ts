/**
 * Lekcja 2.1 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Układ sceny głównej (kamera przestrzenna):
 *   z przodu, na podłodze — kolejka awatarów, Tunel i dwie wieże (przycięcie / gładko),
 *   z tyłu, nad nimi — „ekran" z wykresem: częstość przycięć do tej pory w funkcji liczby wejść.
 * Oś liczby wejść jest logarytmiczna (1 … 10 000), więc ten sam wykres jest czytelny po 10 wejściach
 * i po 10 000. Wieże zagęszczają skalę: powyżej 300 wejść jedna kulka to 10, a potem 100 wejść.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, logScale } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, LineSeries, LiveFormula, Vec3 } from '../../engine/types';
import { frequencyStandardError } from '../../stats/prob';
import { LONG_RUN, MILESTONES, FUNNEL_AT, chartPoints, countHits } from './model';

// ───────────────────────────── drobne narzędzia ─────────────────────────────

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;
export const ease = (p: number): number => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
export const lerp3 = (a: Vec3, b: Vec3, p: number): Vec3 => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];

/** Odmiany używane w wielu miejscach lekcji. */
export const wejsc = (n: number): string => fmtCount(n, 'wejście', 'wejścia', 'wejść');
/** Dopełniacz: „do 400 wejść”, „z 1 wejścia”. */
export const wejscGen = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'wejścia' : 'wejść'}`;
/** Miejscownik: „po 400 wejściach”, „przy 1 wejściu”. */
export const wejscLoc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'wejściu' : 'wejściach'}`;
export const przyciec = (n: number): string => fmtCount(n, 'przycięcie', 'przycięcia', 'przycięć');
/** „1,9 raza”, ale „2 razy”: ułamek bierze dopełniacz liczby pojedynczej, liczba całkowita — mnogiej. */
export function krotnie(x: number, digits = 1): string {
  const text = fmtNum(x, digits);
  return `${text} ${text.includes(',') ? 'raza' : 'razy'}`;
}
export const swiatow = (n: number): string => fmtCount(n, 'świat', 'światy', 'światów');
/** „2”, „2 i 4”, „2, 3 i 4”. */
export function lista(values: readonly number[]): string {
  const t = values.map((v) => fmtInt(v));
  return t.length <= 1 ? t.join('') : `${t.slice(0, -1).join(', ')} i ${t[t.length - 1]}`;
}
/** Porównanie dwóch szerokości słowami: „1,9 raza mniej niż”, „tyle samo co”, „1,2 raza więcej niż”. */
export function mniejNiz(ratio: number): string {
  if (fmtNum(ratio, 1) === fmtNum(1, 1)) return 'tyle samo co';
  return ratio > 1 ? `${krotnie(ratio)} mniej niż` : `${krotnie(1 / ratio)} więcej niż`;
}

// ───────────────────────────── typowy rozrzut częstości (wzór słowny) ─────────────────────────────

/** Wzór słowny na typowy rozrzut częstości — w tekstach zawsze w tym brzmieniu. */
export const SE_WORDS = 'pierwiastek z (szansa × (1 − szansa) / liczba wejść)';

/** Ten sam wzór z podstawionymi liczbami i wynikiem: „pierwiastek z (0,3 × 0,7 / 100) = 0,046”. */
export function seCalc(chance: number, n: number, digits?: number): string {
  const se = frequencyStandardError(chance, n);
  return `pierwiastek z (${fmtNum(chance)} × ${fmtNum(1 - chance)} / ${fmtInt(n)}) = ${fmtFixed(se, digits ?? seDigits(se))}`;
}

/** Miejsca po przecinku dla typowego rozrzutu: 3, a dla bardzo małych wartości 4 (inaczej zostałaby jedna cyfra znacząca). */
export function seDigits(se: number): number {
  return se < 0.01 ? 4 : 3;
}

/** Żywy wzór: typowy rozrzut częstości = pierwiastek z (szansa × (1 − szansa) / liczba wejść). */
export function seFormula(chance: number, n: number, label: string, note?: string): LiveFormula {
  const se = frequencyStandardError(chance, n);
  return {
    result: { label, value: se, text: fmtFixed(se, seDigits(se)) },
    expr: [
      'pierwiastek z (',
      { label: 'szansa', value: chance, text: fmtNum(chance), tag: 'szansa' },
      '×',
      '(',
      '1',
      '−',
      { label: 'szansa', value: chance, text: fmtNum(chance), tag: 'szansa' },
      ')',
      '/',
      { label: 'liczba wejść', value: n, text: fmtInt(n) },
      ')',
    ],
    ...(note ? { note } : {}),
  };
}

/**
 * Mieszanka dwóch układów klocków w chwili p ∈ [0, 1]: wspólne klucze jadą po prostej,
 * klocki tylko ze „skąd" gasną, tylko z „dokąd" — pojawiają się. Dla klatek Step.animate.
 */
export function mixBlocks(from: BlockItem[], to: BlockItem[], p: number): BlockItem[] {
  if (p <= 0) return from;
  if (p >= 1) return to;
  const target = new Map<string | number, BlockItem>();
  for (const it of to) target.set(it.key, it);
  const seen = new Set<string | number>();
  const out: BlockItem[] = [];
  const size3 = (s: Vec3 | number): Vec3 => (typeof s === 'number' ? [s, s, s] : s);
  for (const a of from) {
    const b = target.get(a.key);
    if (b) {
      seen.add(a.key);
      out.push({ ...b, pos: lerp3(a.pos, b.pos, p), size: lerp3(size3(a.size), size3(b.size), p), opacity: lerp(a.opacity ?? 1, b.opacity ?? 1, p) });
    } else {
      out.push({ ...a, opacity: (a.opacity ?? 1) * (1 - p) });
    }
  }
  for (const b of to) if (!seen.has(b.key)) out.push({ ...b, opacity: (b.opacity ?? 1) * p });
  return out;
}

// ───────────────────────────── wykres ─────────────────────────────

/** Prostokąt wykresu w scenie i zakresy obu osi. */
export interface ChartFrame {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z: number;
  /** Zakres osi poziomej: liczba wejść (skala logarytmiczna). */
  nDomain: [number, number];
  /** Zakres osi pionowej: częstość. */
  fDomain: [number, number];
}

/** Wykres nad wieżami: cała oś częstości 0…1, wejścia 1…10 000. */
export const CHART_MAIN: ChartFrame = { x0: -8.4, x1: 8.8, y0: 7, y1: 16, z: -3, nDomain: [1, LONG_RUN], fDomain: [0, 1] };
/** Wykres powiększony (krok 5): sam środek osi częstości, od 30 wejść. */
export const CHART_ZOOM: ChartFrame = { x0: -8.4, x1: 8.8, y0: 1.6, y1: 16, z: -3, nDomain: [30, LONG_RUN], fDomain: [0.1, 0.5] };

export function lerpFrame(a: ChartFrame, b: ChartFrame, p: number): ChartFrame {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const logLerp = (u: number, v: number): number => Math.exp(lerp(Math.log(u), Math.log(v), p));
  return {
    x0: lerp(a.x0, b.x0, p),
    x1: lerp(a.x1, b.x1, p),
    y0: lerp(a.y0, b.y0, p),
    y1: lerp(a.y1, b.y1, p),
    z: lerp(a.z, b.z, p),
    nDomain: [logLerp(a.nDomain[0], b.nDomain[0]), logLerp(a.nDomain[1], b.nDomain[1])],
    fDomain: [lerp(a.fDomain[0], b.fDomain[0], p), lerp(a.fDomain[1], b.fDomain[1], p)],
  };
}

/** Położenie punktu (liczba wejść, częstość) na wykresie; częstość spoza zakresu ląduje na krawędzi ramki. */
export function chartPos(frame: ChartFrame, n: number, f: number, lift = 0): Vec3 {
  const x = logScale(frame.nDomain, [frame.x0, frame.x1])(n);
  const y = linearScale(frame.fDomain, [frame.y0, frame.y1])(f);
  return [x, Math.min(frame.y1, Math.max(frame.y0, y)), frame.z + lift];
}

/** Liczby wejść, przy których linie mają punkt (wspólne dla wszystkich wykresów lekcji). */
export const POINTS: number[] = chartPoints(1, LONG_RUN, [...MILESTONES, ...FUNNEL_AT]);

/**
 * Łamana „częstość do tej pory" dla pierwszych `upTo` wejść. Liczba punktów jest zawsze ta sama
 * (ostatni punkt powtórzony), dzięki czemu w animacji silnik nie buduje geometrii od nowa co klatkę.
 */
export function runningLine(frame: ChartFrame, entries: ArrayLike<number>, upTo: number, points: readonly number[] = POINTS): Vec3[] {
  const limit = Math.min(entries.length, Math.floor(upTo));
  const out: Vec3[] = [];
  let hits = 0;
  let i = 0;
  const lo = frame.nDomain[0] * (1 - 1e-9);
  const add = (n: number): void => {
    for (; i < n; i++) hits += entries[i];
    if (n >= lo) out.push(chartPos(frame, n, hits / n, 0.04));
  };
  let last = 0;
  for (const n of points) {
    if (n > limit) break;
    add(n);
    last = n;
  }
  if (limit > last && limit >= 1) add(limit);
  if (out.length === 0) return out;
  const tail = out[out.length - 1];
  while (out.length < points.length + 1) out.push(tail);
  return out;
}

/** Kreski osi liczby wejść i wartości, przy których stoją. */
function entryTicks(nDomain: [number, number]): { ticks: AxisTick[]; values: number[] } {
  const values: number[] = [];
  const ticks = axisTicks(
    nDomain,
    5,
    (v) => {
      values.push(v);
      return fmtInt(v);
    },
    'log',
  );
  return { ticks, values };
}

/**
 * Ile razy więcej wejść oznacza każda następna kreska osi liczby wejść — albo null, gdy kreski
 * nie idą w równych krotnościach (np. 20, 50, 100, 200…).
 */
export function tickFactor(nDomain: [number, number]): number | null {
  const v = entryTicks(nDomain).values;
  if (v.length < 2) return null;
  const k = v[1] / v[0];
  return v.every((x, i) => i === 0 || Math.abs(x / v[i - 1] - k) < 1e-9) ? k : null;
}

/** Tytuł osi liczby wejść: mówi, co znaczy odstęp między kreskami — policzone z samych kresek. */
export function entryAxisTitle(nDomain: [number, number]): string {
  const k = tickFactor(nDomain);
  return k === null ? 'liczba wejść do tej pory (skala logarytmiczna)' : `liczba wejść do tej pory (każda kreska: ${fmtInt(k)} razy więcej)`;
}

export interface ChartParts {
  series: LineSeries[];
  labels: LabelItem[];
  /** Kropki na wykresie (kule). */
  dots: BlockItem[];
}

export interface ChartOptions {
  /** Prawdziwa szansa — pozioma linia przerywana (pomijana, gdy leży poza osią). */
  chance: number;
  chanceLabel?: string;
  nTitle?: string;
  fTitle?: string;
  /** Liczba miejsc po przecinku w podpisach osi częstości. */
  fDigits?: number;
  /** Krycie tła wykresu (w animacji: pojawianie się / znikanie). */
  opacity?: number;
}

/** Tło, osie i linia prawdziwej szansy + przekazane linie, podpisy i kropki. Identyfikatory aktorów są stałe. */
export function chartActors(frame: ChartFrame, parts: ChartParts, opts: ChartOptions): ActorSpec[] {
  const w = frame.x1 - frame.x0;
  const hgt = frame.y1 - frame.y0;
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  if (opts.chance >= frame.fDomain[0] && opts.chance <= frame.fDomain[1]) {
    const y = linearScale(frame.fDomain, [frame.y0, frame.y1])(opts.chance);
    series.push({
      key: 'szansa',
      points: [
        [frame.x0, y, frame.z + 0.02],
        [frame.x1, y, frame.z + 0.02],
      ],
      color: 'ink',
      width: 1.5,
      dashed: true,
      tags: ['szansa'],
    });
    labels.push({
      key: 'szansa',
      pos: [frame.x1 + 0.15, y, frame.z + 0.02],
      text: opts.chanceLabel ?? `szansa ${fmtPct(opts.chance)}`,
      style: 'muted',
      anchor: 'left',
      tags: ['szansa'],
    });
  }
  const digits = opts.fDigits ?? 1;
  return [
    {
      kind: 'plane',
      id: 'ekran',
      center: [(frame.x0 + frame.x1) / 2, (frame.y0 + frame.y1) / 2, frame.z - 0.06],
      size: [w, hgt],
      normal: 'z',
      color: 'floor',
      opacity: 0.55 * (opts.opacity ?? 1),
    },
    {
      kind: 'axis',
      id: 'os-wejsc',
      from: [frame.x0, frame.y0, frame.z],
      to: [frame.x1, frame.y0, frame.z],
      ticks: entryTicks(frame.nDomain).ticks,
      title: opts.nTitle ?? entryAxisTitle(frame.nDomain),
    },
    {
      kind: 'axis',
      id: 'os-czestosci',
      from: [frame.x0, frame.y0, frame.z],
      to: [frame.x0, frame.y1, frame.z],
      ticks: axisTicks(frame.fDomain, 5, (v) => fmtFixed(v, digits)),
      // krótko: tytuł stoi nad osią, wyśrodkowany na lewej krawędzi wykresu — dłuższy wychodzi poza kadr
      // („do tej pory” mówi już tytuł osi poziomej)
      title: opts.fTitle ?? 'częstość przycięć',
      tickDir: [-1, 0, 0],
      grid: { dir: [1, 0, 0], length: w },
    },
    { kind: 'lines', id: 'linie', series: [...series, ...parts.series] },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: parts.dots },
    { kind: 'labels', id: 'wykres-podpisy', items: [...labels, ...parts.labels] },
  ];
}

/** Kropki pierwszych wejść: pomarańczowa podnosi linię (przycięcie), niebieska ją opuszcza (gładko). */
export function entryDots(frame: ChartFrame, entries: ArrayLike<number>, upTo: number, max = 30): BlockItem[] {
  const n = Math.min(entries.length, upTo);
  if (n > max) return [];
  const out: BlockItem[] = [];
  let hits = 0;
  for (let i = 0; i < n; i++) {
    hits += entries[i];
    const f = hits / (i + 1);
    if (i + 1 < frame.nDomain[0]) continue;
    out.push({
      key: `k${i}`,
      pos: chartPos(frame, i + 1, f, 0.1),
      size: 0.3,
      color: entries[i] ? 'orange' : 'blue',
      tags: ['czestosc', 'wszystkie', entries[i] ? 'przyciecie' : 'gladko'],
      info: `po ${wejscLoc(i + 1)}: ${przyciec(hits)}, częstość ${fmtFixed(f, 2)}`,
    });
  }
  return out;
}

// ───────────────────────────── kolejka, Tunel, wieże ─────────────────────────────

export const LANE_Z = 1.6;
/** Tunel: prostopadłościan między kolejką a wieżami. */
export const TUNNEL = { x0: -3.6, x1: -1.0, height: 1.5, depth: 1.5 };
/** Kolejka: awatary czekające na wejście (na lewo od Tunelu). */
export const QUEUE = { headX: -4.3, gap: 0.6, size: 0.5, length: 10 };
/** Środki podstaw wież. */
export const TOWER_HIT: Vec3 = [2.3, 0, LANE_Z];
export const TOWER_OK: Vec3 = [6.1, 0, LANE_Z];
/** Najwięcej kulek w obu wieżach razem; powyżej zmienia się skala. */
export const MAX_SPHERES = 300;

/** Ile wejść oznacza jedna kulka przy danej liczbie wejść. */
export function towerUnit(n: number): number {
  let unit = 1;
  while (n / unit > MAX_SPHERES) unit *= 10;
  return unit;
}

interface Lattice {
  /** Kulek w jednym rzędzie warstwy (warstwa to g × g kulek). */
  g: number;
  /** Odstęp między środkami kulek. */
  d: number;
}

function lattice(spheres: number): Lattice {
  if (spheres <= 12) return { g: 1, d: 0.46 };
  if (spheres <= 48) return { g: 2, d: 0.4 };
  if (spheres <= 108) return { g: 3, d: 0.34 };
  return { g: 4, d: 0.28 };
}

function towerSlot(base: Vec3, slot: number, lat: Lattice): Vec3 {
  const perLayer = lat.g * lat.g;
  const layer = Math.floor(slot / perLayer);
  const r = slot % perLayer;
  const col = r % lat.g;
  const row = Math.floor(r / lat.g);
  return [base[0] + (col - (lat.g - 1) / 2) * lat.d, lat.d / 2 + layer * lat.d, base[2] + (row - (lat.g - 1) / 2) * lat.d];
}

export function queuePos(slot: number): Vec3 {
  return [QUEUE.headX - slot * QUEUE.gap, QUEUE.size / 2, LANE_Z];
}

const HIT_TAGS = ['wszystkie', 'przyciecie'];
const OK_TAGS = ['wszystkie', 'gladko'];

/**
 * Kulki obu wież dla pierwszych `shown` wejść. Do 300 wejść: jedna kulka = jedno wejście (klucz = numer
 * wejścia, więc awatar z kolejki płynnie trafia na wieżę). Powyżej: jedna kulka = 10 albo 100 wejść,
 * ostatnia — niepełna — jest mniejsza.
 */
export function towerItems(entries: ArrayLike<number>, shown: number, layoutFor: number = shown): BlockItem[] {
  const n = Math.min(entries.length, shown);
  const unit = towerUnit(Math.max(n, layoutFor));
  const out: BlockItem[] = [];
  if (unit === 1) {
    const lat = lattice(Math.max(n, layoutFor));
    let hit = 0;
    let ok = 0;
    for (let i = 0; i < n; i++) {
      const isHit = entries[i] === 1;
      out.push({
        key: `e${i}`,
        pos: towerSlot(isHit ? TOWER_HIT : TOWER_OK, isHit ? hit++ : ok++, lat),
        size: lat.d * 0.94,
        color: isHit ? 'orange' : 'blue',
        tags: isHit ? HIT_TAGS : OK_TAGS,
        info: `wejście ${fmtInt(i + 1)}: ${isHit ? 'przycięcie' : 'gładko'}`,
      });
    }
    return out;
  }
  const hits = countHits(entries, n);
  const lat = lattice(Math.ceil(n / unit));
  const stack = (count: number, base: Vec3, prefix: string, color: Color, tags: string[], what: string): void => {
    const full = Math.floor(count / unit);
    const rest = count - full * unit;
    for (let j = 0; j < full; j++) {
      out.push({ key: `${prefix}${unit}-${j}`, pos: towerSlot(base, j, lat), size: lat.d * 0.94, color, tags, info: `${wejsc(unit)} ${what}` });
    }
    if (rest > 0) {
      const scale = Math.max(0.45, Math.cbrt(rest / unit));
      out.push({ key: `${prefix}${unit}-${full}`, pos: towerSlot(base, full, lat), size: lat.d * 0.94 * scale, color, tags, info: `${wejsc(rest)} ${what} (niepełna kulka)` });
    }
  };
  stack(hits, TOWER_HIT, 'p', 'orange', HIT_TAGS, 'z przycięciem');
  stack(n - hits, TOWER_OK, 'g', 'blue', OK_TAGS, 'gładko');
  return out;
}

/** Położenie i rozmiar kulki wejścia numer i na wieży (skala „jedna kulka = jedno wejście"). */
export function towerPlace(entries: ArrayLike<number>, i: number, layoutFor: number): { pos: Vec3; size: number } {
  const lat = lattice(layoutFor);
  let slot = 0;
  for (let j = 0; j < i; j++) if (entries[j] === entries[i]) slot += 1;
  return { pos: towerSlot(entries[i] === 1 ? TOWER_HIT : TOWER_OK, slot, lat), size: lat.d * 0.94 };
}

/** Awatary czekające w kolejce: wejścia o numerach first, first+1, … (jeszcze bez wyniku). */
export function queueItems(first: number, shift = 0, opacity = 1): BlockItem[] {
  const out: BlockItem[] = [];
  const start = Math.max(0, Math.ceil(shift - 0.001));
  for (let j = start; j <= start + QUEUE.length; j++) {
    const slot = j - shift;
    if (slot < -0.001 || slot >= QUEUE.length) continue;
    out.push({
      key: `e${first + j}`,
      pos: queuePos(slot),
      size: QUEUE.size,
      color: 'neutral',
      opacity: opacity * clamp01(QUEUE.length - slot),
      tags: ['kolejka'],
      info: `wejście ${fmtInt(first + j + 1)}: czeka w kolejce, wyniku jeszcze nie ma`,
    });
  }
  return out;
}

export function floorActor(opacity = 1): ActorSpec {
  return { kind: 'plane', id: 'podloga', center: [0.2, 0, 1.6], size: [21.4, 7], normal: 'y', color: 'floor', opacity };
}

export function tunnelActor(opacity = 1): ActorSpec {
  return {
    kind: 'blocks',
    id: 'tunel',
    shape: 'box',
    items: [
      {
        key: 'tunel',
        pos: [(TUNNEL.x0 + TUNNEL.x1) / 2, TUNNEL.height / 2, LANE_Z],
        size: [TUNNEL.x1 - TUNNEL.x0, TUNNEL.height, TUNNEL.depth],
        color: 'neutral',
        opacity: 0.42 * opacity,
        info: 'Tunel: przy wejściu doczytują się zasoby i czasem obraz się przycina',
      },
    ],
  };
}

/** Podpisy pod wieżami: liczba przycięć, liczba gładkich, razem; przy zagęszczonej skali — ile wejść znaczy kulka. */
export function towerLabels(hits: number, n: number, opts: { tunnel?: boolean; unit?: number } = {}): LabelItem[] {
  const unit = opts.unit ?? towerUnit(n);
  // podpisy wież odsunięte trochę na zewnątrz: przy 10 000 wejść oba są długie i inaczej nachodzą na siebie
  const out: LabelItem[] = [
    { key: 'wieza-p', pos: [TOWER_HIT[0] - 0.35, 0.02, LANE_Z + 1.9], text: `przycięcie: ${fmtInt(hits)}`, style: 'value', color: 'orange', tags: ['przyciecie'] },
    { key: 'wieza-g', pos: [TOWER_OK[0] + 0.35, 0.02, LANE_Z + 1.9], text: `gładko: ${fmtInt(n - hits)}`, style: 'value', color: 'blue', tags: ['gladko'] },
    { key: 'razem', pos: [(TOWER_HIT[0] + TOWER_OK[0]) / 2, -0.8, LANE_Z + 1.9], text: unit > 1 ? `razem: ${wejsc(n)} (1 kulka = ${wejsc(unit)})` : `razem: ${wejsc(n)}`, style: 'normal', tags: ['wszystkie'] },
  ];
  if (opts.tunnel !== false) {
    out.push({ key: 'tunel', pos: [(TUNNEL.x0 + TUNNEL.x1) / 2, TUNNEL.height + 0.15, LANE_Z], text: 'Tunel', style: 'title', anchor: 'bottom' });
    out.push({ key: 'kolejka', pos: [QUEUE.headX - 2.7, 0.02, LANE_Z + 1.9], text: 'kolejka do wejścia', style: 'muted' });
  }
  return out;
}

// ───────────────────────────── dziesiątki (krok 3) ─────────────────────────────

export const TENS_LAYOUT = { x0: -8.7, pitch: 0.6, size: 0.4, rise: 0.42 };

/** Położenie wejścia numer i w układzie „kolumna = dziesiątka": przycięcia na dole kolumny. */
export function tensPositions(entries: ArrayLike<number>, total: number, size: number): Vec3[] {
  const out: Vec3[] = [];
  for (let start = 0; start + size <= total; start += size) {
    let hits = 0;
    for (let i = start; i < start + size; i++) hits += entries[i];
    let hitRank = 0;
    let okRank = 0;
    const col = start / size;
    for (let i = start; i < start + size; i++) {
      const slot = entries[i] ? hitRank++ : hits + okRank++;
      out.push([TENS_LAYOUT.x0 + col * TENS_LAYOUT.pitch, TENS_LAYOUT.size / 2 + slot * TENS_LAYOUT.rise, LANE_Z]);
    }
  }
  return out;
}

// ───────────────────────────── kamery ─────────────────────────────

/** Scena główna: wieże z przodu, wykres nad nimi. */
export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [0.2, 9, 28.6], target: [0.2, 7.6, 0], fov: 40, viewWidth: 22.5 };
/** Krok 5: sam wykres, na wprost. */
export const CAM_CHART: CameraSpec = { mode: 'persp', position: [0.2, 9, 26], target: [0.2, 8.8, -3], fov: 40, viewWidth: 23.8 };
/** Krok 6: plan Stacji z góry. */
export const CAM_STATION: CameraSpec = { mode: 'persp', position: [0, 30, 16], target: [0, 0, 0.5], fov: 40, viewWidth: 23.5 };
