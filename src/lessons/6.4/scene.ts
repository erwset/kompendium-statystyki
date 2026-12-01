/**
 * Lekcja 6.4 — budowa obrazu. Czyste funkcje: dane → SceneSpec.
 *
 * Trzy tarcze obok siebie na podłodze (A, B, C), każda to wycinek podłogi Areny PATCH × PATCH m wokół usterki,
 * z przerywanymi pierścieniami co RING m wokół prawdziwego środka. Jednostka sceny = 1 m.
 *   - strzał z jednego dnia: pomarańczowa kulka (krok 1),
 *   - wiele dni: kratki CELL × CELL m, nad każdą słupek o wysokości proporcjonalnej do liczby trafień,
 *   - pionowy pręt w środku pierścieni = prawda, pomarańczowy pręt = środek grupy strzałów,
 *   - niebieskie kulki na środkowej tarczy = zdarzenia jednego dnia.
 * Zestaw aktorów jest zawsze ten sam (puste listy, gdy czegoś nie ma) — przejścia między krokami są płynne.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, LiveFormula, SceneSpec, Vec3 } from '../../engine/types';
import { CELL, ESTS, PATCH, RING, shown, type Est, type Score } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const zdarzen = (n: number): string => fmtCount(n, 'zdarzenie', 'zdarzenia', 'zdarzeń');
export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
/** Metry z dwoma miejscami: „0,37 m”. */
export const m = (x: number, d = 2): string => `${fmtFixed(x, d)} m`;
/** „przy 10 zdarzeniach”, „przy 1 zdarzeniu”. */
export const przyZdarzeniach = (n: number): string => (n === 1 ? `${fmtInt(n)} zdarzeniu` : `${fmtInt(n)} zdarzeniach`);

export const NAME: Record<Est, string> = { A: 'średnia', B: 'mediana', C: 'pół na pół' };
/** Pełny opis przepisu. */
export const RECIPE: Record<Est, string> = {
  A: 'średnia współrzędnych',
  B: 'mediana każdej współrzędnej osobno',
  C: 'pół na pół: średnia i środek Areny',
};
export const title = (e: Est): string => `${e}: ${NAME[e]}`;

// ───────────────────────────── układ ─────────────────────────────

/** Środki tarcz na osi x sceny. */
export const TX: Record<Est, number> = { A: -5, B: 0, C: 5 };
const HALF = PATCH / 2;
/** Najwyższy słupek (m sceny) i najwyższa wysokość jednego trafienia. */
export const H_MAX = 2.2;
const UNIT_MAX = 0.12;
const ROD_H = 1.3;

export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [0, 8.4, 12.6], target: [0, 0.4, 0.5], fov: 40, viewWidth: 15.8 };
export const CAM_TOP: CameraSpec = { mode: 'ortho', position: [0, 30, 0.6], target: [0, 0, 0.6], viewHeight: 8.6, viewWidth: 15.6 };

const NCELL = Math.round(PATCH / CELL);

/** Numer kratki (−1 poza wycinkiem). */
export function cellOf(dx: number, dz: number): number {
  const ix = Math.floor((dx + HALF) / CELL + 1e-9);
  const iz = Math.floor((dz + HALF) / CELL + 1e-9);
  if (ix < 0 || ix >= NCELL || iz < 0 || iz >= NCELL) return -1;
  return iz * NCELL + ix;
}

/** Liczba trafień w każdą kratkę z pierwszych `count` strzałów. */
export function cellCounts(shots: Float64Array, count: number): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    const c = cellOf(shots[2 * i], shots[2 * i + 1]);
    if (c >= 0) out.set(c, (out.get(c) ?? 0) + 1);
  }
  return out;
}

/** Ile strzałów leży poza wycinkiem. */
export function outsideCount(shots: Float64Array, count: number): number {
  let k = 0;
  for (let i = 0; i < count; i++) if (cellOf(shots[2 * i], shots[2 * i + 1]) < 0) k++;
  return k;
}

/** Najwyższy słupek na kilku tarczach. */
export function peakOf(shots: Partial<Record<Est, Float64Array>>, count: number): number {
  let p = 1;
  for (const e of ESTS) {
    const s = shots[e];
    if (!s) continue;
    for (const v of cellCounts(s, count).values()) p = Math.max(p, v);
  }
  return p;
}

const unitFor = (peak: number): number => Math.min(UNIT_MAX, H_MAX / Math.max(1, peak));

const cellTextCache = new Map<string, string>();
/** „x 3,9…4,0, z −7,1…−7,0 m” — opis kratki (pamięć podręczna: klatki animacji nie formatują liczb od nowa). */
function cellText(c: number, x: number, z: number, truth: [number, number]): string {
  const key = `${truth[0]}|${truth[1]}|${c}`;
  let t = cellTextCache.get(key);
  if (t === undefined) {
    t = `x ${fmtFixed(truth[0] + x - CELL / 2, 1)}…${fmtFixed(truth[0] + x + CELL / 2, 1)}, z ${fmtFixed(truth[1] + z - CELL / 2, 1)}…${fmtFixed(truth[1] + z + CELL / 2, 1)} m`;
    cellTextCache.set(key, t);
  }
  return t;
}

function columns(e: Est, shots: Float64Array, count: number, unit: number, truth: [number, number]): BlockItem[] {
  const out: BlockItem[] = [];
  const w = CELL * 0.92;
  for (const [c, k] of cellCounts(shots, count)) {
    const ix = c % NCELL;
    const iz = Math.floor(c / NCELL);
    const x = -HALF + (ix + 0.5) * CELL;
    const z = -HALF + (iz + 0.5) * CELL;
    const h = k * unit;
    out.push({
      key: `${e}${c}`,
      pos: [TX[e] + x, h / 2, z],
      size: [w, h, w],
      color: 'orange',
      tags: [e],
      info: `${e}: ${dni(k)} w kratce ${cellText(c, x, z, truth)}`,
    });
  }
  return out;
}

function ring(e: Est, r: number): LineSeries {
  const pts: Vec3[] = [];
  for (let k = 0; k <= 64; k++) {
    const a = (2 * Math.PI * k) / 64;
    pts.push([TX[e] + r * Math.cos(a), 0.01, r * Math.sin(a)]);
  }
  return { key: `${e}-r${r}`, points: pts, color: 'ink', width: 1.3, dashed: true, opacity: 0.7, tags: ['prawda'] };
}

// ───────────────────────────── scena tarcz ─────────────────────────────

export interface TargetsOptions {
  /** Strzały przepisów względem prawdy. */
  shots: Record<Est, Float64Array>;
  /** Ile pierwszych strzałów pokazać jako słupki (0 — bez słupków). */
  count: number;
  /** Skala słupków: najwyższy słupek (domyślnie z `count`). */
  peak?: number;
  /** Pierwszy strzał jako kulka (krok 1); krycie. */
  single?: number;
  /** Zdarzenia jednego dnia na środkowej tarczy (względem prawdy). */
  events?: Float64Array | null;
  /** Pomarańczowe pręty środka grupy. */
  centers?: Record<Est, Score> | null;
  /** Odczyty pod tarczami; krycie. */
  readouts?: Record<Est, Score> | null;
  readoutOpacity?: number;
  /** Czy pod tarczą stoi też błąd łączny (od kroku, w którym pada ten termin). */
  withRmse?: boolean;
  /** Czy pokazać prawdę (pierścienie i pręt). */
  truth: boolean;
  /** Prawdziwy środek usterki (x, z) — do opisów po najechaniu. */
  truthXZ: [number, number];
  /** Wyróżnione tarcze (pozostałe przygasają). */
  emphasize?: Est[];
  /** Inne nazwy przepisów w tytułach tarcz (piaskownica: C z inną wagą). */
  names?: Partial<Record<Est, string>>;
  caption: string;
  camera?: CameraSpec;
}

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

export function targetsScene(o: TargetsOptions): SceneSpec {
  const unit = unitFor(o.peak ?? peakOf(o.shots, o.count));
  const rings: LineSeries[] = [];
  const rods: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const balls: BlockItem[] = [];
  const top = o.camera?.mode === 'ortho';
  for (const e of ESTS) {
    if (o.truth) {
      for (let r = RING; r <= HALF + 1e-9; r += RING) rings.push(ring(e, r));
      rods.push({ key: `${e}-prawda`, points: [[TX[e], 0, 0], [TX[e], ROD_H, 0]], color: 'ink', width: 3, tags: ['prawda'] });
    }
    if (o.centers && cellOf(o.centers[e].cx, o.centers[e].cz) >= 0) {
      const c = o.centers[e];
      rods.push({ key: `${e}-srodek`, points: [[TX[e] + c.cx, 0, c.cz], [TX[e] + c.cx, ROD_H + 0.25, c.cz]], color: 'orange', width: 4, tags: [e, `srodek-${e}`] });
    }
    if (o.single !== undefined && o.single > 0) {
      const dx = o.shots[e][0];
      const dz = o.shots[e][1];
      balls.push({
        key: `s${e}`,
        pos: [TX[e] + dx, 0.13, dz],
        size: 0.26,
        color: 'orange',
        opacity: o.single,
        tags: [e],
        info: `strzał ${e} (${NAME[e]}): x ${fmtFixed(o.truthXZ[0] + dx, 2)}, z ${fmtFixed(o.truthXZ[1] + dz, 2)} m — ${m(Math.hypot(dx, dz))} od usterki`,
      });
    }
    labels.push(label(`tytul-${e}`, top ? [TX[e], 0, -HALF - 0.45] : [TX[e], H_MAX + 0.3, -HALF], o.names?.[e] ? `${e}: ${o.names[e]}` : title(e), { style: 'title', anchor: 'bottom', tags: [e], keepLit: true }));
    if (o.readouts) {
      const s = o.readouts[e];
      const op = o.readoutOpacity ?? 1;
      const rows: Array<[string, string]> = o.truth
        ? [
            ['obc', `obciążenie ${m(s.bias)}`],
            ['roz', `rozrzut ${m(s.spread)}`],
            ...(o.withRmse === false ? [] : [['lacz', `błąd łączny ${m(s.rmse)}`] as [string, string]]),
          ]
        : [['roz', `rozrzut ${m(s.spread)}`]];
      rows.forEach(([k, text], i) => {
        const pos: Vec3 = top ? [TX[e], 0, HALF + 0.35 + i * 0.55] : [TX[e], -0.25 - i * 0.6, HALF + 0.2];
        labels.push(label(`${k}-${e}`, pos, text, { anchor: 'top', opacity: op, tags: [e], style: k === 'lacz' ? 'value' : 'normal', color: k === 'lacz' ? 'orange' : 'ink' }));
      });
    }
  }
  const events: BlockItem[] = [];
  if (o.events) {
    for (let i = 0; i < o.events.length / 2; i++) {
      const dx = o.events[2 * i];
      const dz = o.events[2 * i + 1];
      if (cellOf(dx, dz) < 0) continue;
      events.push({ key: `z${i}`, pos: [TX.B + dx, 0.08, dz], size: 0.16, color: 'blue', tags: ['zdarzenia'], info: `zdarzenie ${fmtInt(i + 1)}: x ${fmtFixed(o.truthXZ[0] + dx, 2)}, z ${fmtFixed(o.truthXZ[1] + dz, 2)} m` });
    }
  }
  const actors: ActorSpec[] = [
    ...ESTS.map((e): ActorSpec => ({ kind: 'plane', id: `podloga-${e}`, center: [TX[e], -0.01, 0], size: [PATCH, PATCH], normal: 'y', color: 'floor', opacity: 0.85, outline: true, tags: [e] })),
    { kind: 'lines', id: 'pierscienie', series: rings },
    ...ESTS.map((e): ActorSpec => ({ kind: 'blocks', id: `slupki-${e}`, shape: 'box', items: o.count > 0 ? columns(e, o.shots[e], o.count, unit, o.truthXZ) : [] })),
    { kind: 'blocks', id: 'strzaly', shape: 'sphere', items: balls },
    { kind: 'blocks', id: 'zdarzenia', shape: 'sphere', items: events },
    { kind: 'lines', id: 'prety', series: rods },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: o.camera ?? CAM_MAIN, actors, caption: o.caption, ...(o.emphasize ? { emphasize: o.emphasize } : {}) };
}

// ───────────────────────────── wzory wspólne (kroki, piaskownica, pułapki) ─────────────────────────────

export const t2 = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value, text: fmtFixed(value, 2), ...(tag ? { tag } : {}) });

export function biasFormula(e: Est, sc: Score): LiveFormula {
  return {
    result: { label: `obciążenie ${e} (m)`, value: sc.bias, text: fmtFixed(sc.bias, 2), tag: `srodek-${e}` },
    expr: ['pierwiastek z (', t2('różnica x', sc.dx, `srodek-${e}`), '×', t2('różnica x', sc.dx, `srodek-${e}`), '+', t2('różnica z', sc.dz, `srodek-${e}`), '×', t2('różnica z', sc.dz, `srodek-${e}`), ')'],
    note: 'Różnica = środek grupy strzałów − prawdziwy środek usterki, osobno w x i w z.',
  };
}

export function spreadFormula(e: Est, sc: Score): LiveFormula {
  return {
    result: { label: `rozrzut ${e} (m)`, value: Math.sqrt(shown(sc.sumSq, 2) / sc.count), text: fmtFixed(sc.spread, 2), tag: e },
    expr: ['pierwiastek z (', t2('suma kwadratów odległości strzałów od środka grupy (m²)', shown(sc.sumSq, 2), e), '/', { label: 'liczba dni', value: sc.count, text: fmtInt(sc.count) }, ')'],
  };
}

export function rmseFormula(e: Est, sc: Score, name = NAME[e]): LiveFormula {
  return {
    result: { label: `błąd łączny ${e}: ${name} (m)`, value: Math.sqrt(sc.bias * sc.bias + sc.spread * sc.spread), text: fmtFixed(sc.rmse, 2), tag: e },
    expr: ['pierwiastek z (', t2('obciążenie', sc.bias, `srodek-${e}`), '×', t2('obciążenie', sc.bias, `srodek-${e}`), '+', t2('rozrzut', sc.spread, e), '×', t2('rozrzut', sc.spread, e), ')'],
  };
}

/** „√(0,51² + 0,27²) = √(0,2601 + 0,0729) = √0,3330 = 0,58” — z liczb pokazanych. */
export function rmseChain(sc: Score): string {
  const b2 = sc.bias * sc.bias;
  const s2 = sc.spread * sc.spread;
  return `√(${fmtFixed(sc.bias, 2)}² + ${fmtFixed(sc.spread, 2)}²) = √(${fmtFixed(b2, 4)} + ${fmtFixed(s2, 4)}) = √${fmtFixed(b2 + s2, 4)} = ${m(sc.rmse)}`;
}
