/**
 * Lekcja 1.14 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena główna [3D]: dwa panele obok siebie — lewy „przed”, prawy „po”. W każdym oś czasu klatki 10–30 ms
 * i histogram z klocków-sesji (sześciany w koszykach 0,5 ms). Klocki „przed” niebieskie, „po” pomarańczowe.
 * Klasa sprzętu nie ma koloru: niesie ją położenie w głąb — słaby sprzęt na warstwie tylnej (z = −3),
 * mocny na przedniej (z = +3); złożone warstwy stoją na z = 0. Średnie: trójkąty `accent` pod osią.
 * Od kroku „Skład” tabela w rogu; w kroku „Rozkład zmiany” zamiast tabeli dwa słupki i klamra nad panelami.
 *
 * Sceny płaskie (zadania): dwie belki — przed i po — z dwoma słupkami klas (wysokość = udział)
 * i trójkątem średniej całości; widać, że średnia całości to punkt równowagi ważony udziałami.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, FormulaTerm, LabelItem, LineSeries, LiveFormula, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { AXIS, cellTruth, digitsOf, periodOf, type Compare, type Data } from './model';

// ───────────────────────────── odmiana i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Średnia warstwy (0,1 ms, zawsze jedno miejsce). */
export const f1 = (x: number): string => fmtFixed(x, 1);
/** Średnia całości: tyle miejsc, ile trzeba (od jednego do trzech), żeby zapis był dokładny. */
export const fm = (x: number): string => fmtFixed(x, digitsOf(x));
/** Liczba porównania: wspólna liczba miejsc dla wszystkich średnich całości i zmian (np. „17,80” obok „18,15”). */
export const fc = (c: Compare, x: number): string => fmtFixed(x, c.dec);
export const sc = (c: Compare, x: number): string => fmtSigned(x, c.dec);
/** Udział jako liczba: 0,2 / 0,35. */
export const fw = (x: number): string => fmtNum(x, 2);
export const pct = (x: number): string => fmtPct(x);
export const signed = (x: number, d?: number): string => fmtSigned(x, d);
/** „1 punktu procentowego”, „11,1 punktu procentowego”, „15 punktów procentowych”. */
export const pp = (x: number, d = 1): string => {
  const t = fmtNum(x, d);
  return t.includes(',') ? `${t} punktu procentowego` : fmtCount(Number(x.toFixed(d)), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');
};

// ───────────────────────────── składniki wzorów (wspólne dla kroków i piaskownicy) ─────────────────────────────

export const T = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const per = (p: 0 | 1): string => (p === 0 ? 'przed' : 'po');
const cls = (weak: boolean): string => (weak ? 'slaby' : 'mocny');

export function share(c: Compare, p: 0 | 1, weak: boolean): FormulaTerm {
  const w = p === 0 ? c.wB : c.wA;
  return T(`udział ${weak ? 'słabego' : 'mocnego'} ${per(p)}`, weak ? w : 1 - w, fw(weak ? w : 1 - w), `${per(p)}-${cls(weak)}`);
}
export function meanT(c: Compare, p: 0 | 1, weak: boolean): FormulaTerm {
  const m = p === 0 ? (weak ? c.mBw : c.mBs) : weak ? c.mAw : c.mAs;
  return T(`średnia ${weak ? 'słabego' : 'mocnego'} ${per(p)}`, m, f1(m), `${per(p)}-${cls(weak)}`);
}
export function overallFormula(c: Compare, p: 0 | 1): LiveFormula {
  const v = p === 0 ? c.before : c.after;
  return {
    result: T(`średnia całości ${per(p)}`, v, fc(c, v), per(p)),
    expr: [share(c, p, true), '×', meanT(c, p, true), '+', share(c, p, false), '×', meanT(c, p, false)],
  };
}
export function totalFormula(c: Compare): LiveFormula {
  return {
    result: T('zmiana średniej całości', c.total, sc(c, c.total)),
    expr: [T('średnia całości po', c.after, fc(c, c.after), 'po'), '−', T('średnia całości przed', c.before, fc(c, c.before), 'przed')],
  };
}
export function fixedFormula(c: Compare): LiveFormula {
  return {
    result: T('średnia po przy składzie przed', c.fixedMix, fc(c, c.fixedMix), 'staly'),
    expr: [share(c, 0, true), '×', meanT(c, 1, true), '+', share(c, 0, false), '×', meanT(c, 1, false)],
  };
}

// ───────────────────────────── geometria sceny głównej ─────────────────────────────

export const PANEL = { w: 12, gap: 2 };
export const BINS = Math.round((AXIS.max - AXIS.min) / AXIS.bin);
export const BIN_W = PANEL.w / BINS;
export const CUBE = 0.27;
export const LAYER_Z = { weak: -3, strong: 3 };
/** Najwyższy stos (jednostki sceny) — przy tysiącach sesji klocki się spłaszczają. */
const MAX_STACK_H = 5.4;
const PERIOD_KEY = ['przed', 'po'] as const;

export const panelX0 = (p: 0 | 1): number => (p === 0 ? -(PANEL.gap / 2 + PANEL.w) : PANEL.gap / 2);
export const xOfMs = (p: 0 | 1, ms: number): number => panelX0(p) + ((ms - AXIS.min) / (AXIS.max - AXIS.min)) * PANEL.w;
export const binOf = (ms: number): number => Math.min(BINS - 1, Math.max(0, Math.floor((ms - AXIS.min) / AXIS.bin + 1e-9)));

/** Wysokości stosów w koszykach: [okres][warstwa: 0 = słaby, 1 = mocny, 2 = razem][koszyk]. */
export function stackCounts(d: Data): number[][][] {
  const out = [0, 1].map(() => [0, 1, 2].map(() => new Array<number>(BINS).fill(0)));
  for (let i = 0; i < d.ms.length; i++) {
    const p = periodOf(d, i);
    const b = binOf(d.ms[i]);
    out[p][d.weak[i] ? 0 : 1][b]++;
    out[p][2][b]++;
  }
  return out;
}

/** Pionowa podziałka klocków: 0,3 (sześciany), mniej przy wysokich stosach (piaskownica). */
export function yPitch(counts: number[][][]): number {
  const top = Math.max(1, ...counts.flatMap((p) => p[2]));
  return Math.min(BIN_W, MAX_STACK_H / top);
}

const layerZ = (weak: boolean, split: boolean): number => (!split ? 0 : weak ? LAYER_Z.weak : LAYER_Z.strong);

/** Klocki-sesje: stały klucz = numer sesji; stosy w kolejności numerów sesji. */
export function sessionBlocks(d: Data, split: boolean, pitch: number): BlockItem[] {
  const fill = [0, 1].map(() => [0, 1, 2].map(() => new Array<number>(BINS).fill(0)));
  const out: BlockItem[] = [];
  for (let i = 0; i < d.ms.length; i++) {
    const p = periodOf(d, i);
    const w = d.weak[i] === 1;
    const b = binOf(d.ms[i]);
    const layer = split ? (w ? 0 : 1) : 2;
    const k = fill[p][layer][b]++;
    const x = panelX0(p) + (b + 0.5) * BIN_W;
    const cls = w ? 'slaby' : 'mocny';
    out.push({
      key: i,
      pos: [x, (k + 0.5) * pitch, layerZ(w, split)],
      size: [CUBE, pitch * 0.9, CUBE],
      color: p === 0 ? 'blue' : 'orange',
      tags: [PERIOD_KEY[p], cls, `${PERIOD_KEY[p]}-${cls}`],
      info: `sesja ${fmtInt(i + 1)}: ${p === 0 ? 'przed wdrożeniem' : 'po wdrożeniu'}, ${w ? 'słaby' : 'mocny'} sprzęt, ${fmtFixed(d.ms[i], 1)} ms`,
    });
  }
  return out;
}

const TICKS = [10, 15, 20, 25, 30];

/** Oś panelu na warstwie (podpisy kresek tylko na osi przedniej). */
function axisActor(p: 0 | 1, weak: boolean, split: boolean, opacity = 1): AxisSpec {
  const z = layerZ(weak, split);
  const x0 = panelX0(p);
  return {
    kind: 'axis',
    id: `os-${PERIOD_KEY[p]}-${weak ? 'slaby' : 'mocny'}`,
    from: [x0, 0, z],
    to: [x0 + PANEL.w, 0, z],
    ticks: TICKS.map((v) => ({ t: (v - AXIS.min) / (AXIS.max - AXIS.min), ...(weak ? {} : { label: fmtInt(v) }) })),
    opacity,
  };
}

/** Trójkąt średniej pod osią. */
const TRI = { top: -1.3, bottom: -1.72, half: 0.22, label: -1.82 };
function triangle(key: string, x: number, z: number, tags: string[]): LineSeries {
  return {
    key,
    points: [
      [x, TRI.top, z + 0.05],
      [x + TRI.half, TRI.bottom, z + 0.05],
      [x - TRI.half, TRI.bottom, z + 0.05],
      [x, TRI.top, z + 0.05],
    ],
    color: 'accent',
    width: 3,
    tags,
  };
}

export const CAM_FRONT: CameraSpec = { mode: 'persp', position: [0, 5, 36], target: [0, 1.9, 0], fov: 34, viewWidth: 28.6, orbit: false };
export const CAM_OBLIQUE: CameraSpec = { mode: 'persp', position: [7.5, 17, 27], target: [0, 1.2, 0], fov: 34, viewWidth: 29.2, orbit: true };

export interface MainOptions {
  data: Data;
  cmp: Compare;
  /** Warstwy rozsunięte w głąb. */
  split: boolean;
  /** Trójkąty średniej całości (kroki 1–2) albo średnich warstw. */
  means: 'calosc' | 'warstwy';
  /** Liczby nad warstwami (skład). */
  counts: boolean;
  table: 'brak' | 'sklad' | 'staly';
  waterfall: boolean;
  camera: CameraSpec;
  caption: string;
  /** Nazwy okresów w tytułach paneli. */
  titles?: [string, string];
}

export const PANEL_TITLES: [string, string] = ['przed wdrożeniem', 'po wdrożeniu'];

/** Wysokość tytułów paneli: nad najwyższym stosem złożonego histogramu. */
export function titleY(counts: number[][][], pitch: number): number {
  return Math.max(...counts.flatMap((p) => p[2])) * pitch + 1.6;
}

export function mainScene(o: MainOptions): SceneSpec {
  const { data, cmp } = o;
  const counts = stackCounts(data);
  const pitch = yPitch(counts);
  const tY = titleY(counts, pitch);
  const titles = o.titles ?? PANEL_TITLES;
  const actors: ActorSpec[] = [];
  for (const p of [0, 1] as const) for (const w of [true, false]) actors.push(axisActor(p, w, o.split));
  actors.push({ kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(data, o.split, pitch) });

  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const overall = [cmp.before, cmp.after];
  const n = [cmp.nB, cmp.nA];
  const zBack = o.split ? LAYER_Z.weak : 0;
  for (const p of [0, 1] as const) {
    const key = PERIOD_KEY[p];
    const cx = panelX0(p) + PANEL.w / 2;
    labels.push({ key: `tytul-${key}`, pos: [cx, tY, zBack], text: `${titles[p]}: ${sesji(n[p])}`, style: 'title', keepLit: true, tags: [key] });
    if (o.means === 'calosc') {
      const x = xOfMs(p, overall[p]);
      series.push(triangle(`sr-${key}`, x, 0, [key]));
      labels.push({ key: `sr-${key}`, pos: [x, TRI.label, 0.05], text: `średnia ${fc(cmp, overall[p])} ms`, style: 'value', color: 'accent', anchor: 'top', tags: [key] });
      continue;
    }
    const layers = [
      { weak: true, m: p === 0 ? cmp.mBw : cmp.mAw, empty: p === 0 ? cmp.empty.Bw : cmp.empty.Aw, k: p === 0 ? cmp.kB : cmp.kA, share: p === 0 ? cmp.wB : cmp.wA },
      { weak: false, m: p === 0 ? cmp.mBs : cmp.mAs, empty: p === 0 ? cmp.empty.Bs : cmp.empty.As, k: n[p] - (p === 0 ? cmp.kB : cmp.kA), share: 1 - (p === 0 ? cmp.wB : cmp.wA) },
    ];
    for (const L of layers) {
      const cls = L.weak ? 'slaby' : 'mocny';
      const z = layerZ(L.weak, o.split);
      const tag = `${key}-${cls}`;
      if (!L.empty) {
        const x = xOfMs(p, L.m);
        series.push(triangle(`sr-${tag}`, x, z, [tag]));
        labels.push({ key: `sr-${tag}`, pos: [x, TRI.label, z + 0.05], text: `${L.weak ? 'słaby' : 'mocny'} ${f1(L.m)}`, style: 'muted', anchor: 'top', tags: [tag] });
      }
      if (o.counts && o.split) {
        const top = Math.max(...counts[p][L.weak ? 0 : 1]) * pitch;
        const xm = xOfMs(p, L.empty ? cellTruth({ impW: 0, impS: 0 }, 0, L.weak) : L.m);
        const x = Math.min(panelX0(p) + PANEL.w - 2.6, Math.max(panelX0(p) + 2.6, xm));
        labels.push({ key: `ile-${tag}`, pos: [x, (o.split ? top : 0) + 0.45, z], text: `${fmtInt(L.k)} z ${fmtInt(n[p])} (${pct(L.share)})`, style: 'normal', anchor: 'bottom', tags: [tag] });
      }
    }
  }
  actors.push({ kind: 'lines', id: 'srednie', series });
  if (o.waterfall) actors.push(...waterfall(cmp, tY));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const overlays: OverlaySpec[] = o.table === 'brak' ? [] : [compositionTable(cmp, o.table === 'staly')];
  return { camera: o.camera, actors, ...(overlays.length ? { overlays } : {}), caption: o.caption };
}

// ───────────────────────────── tabela składu ─────────────────────────────

export function compositionTable(c: Compare, withFixed: boolean): OverlaySpec {
  const cell = (k: number, w: number, m: number, empty: boolean): string => `${fmtInt(k)} (${pct(w)}), ${empty ? '—' : `${f1(m)} ms`}`;
  const rows: Array<{ header: string; cells: Array<{ text: string; tag?: string; strong?: boolean }> }> = [
    { header: 'słaby', cells: [{ text: cell(c.kB, c.wB, c.mBw, c.empty.Bw), tag: 'przed-slaby' }, { text: cell(c.kA, c.wA, c.mAw, c.empty.Aw), tag: 'po-slaby' }] },
    { header: 'mocny', cells: [{ text: cell(c.nB - c.kB, 1 - c.wB, c.mBs, c.empty.Bs), tag: 'przed-mocny' }, { text: cell(c.nA - c.kA, 1 - c.wA, c.mAs, c.empty.As), tag: 'po-mocny' }] },
    { header: 'razem', cells: [{ text: `${fmtInt(c.nB)}, ${fc(c, c.before)} ms`, tag: 'przed', strong: true }, { text: `${fmtInt(c.nA)}, ${fc(c, c.after)} ms`, tag: 'po', strong: true }] },
  ];
  if (withFixed) rows.push({ header: 'po przy składzie przed', cells: [{ text: '—' }, { text: `${fc(c, c.fixedMix)} ms`, tag: 'staly', strong: true }] });
  return { kind: 'table', id: 'sklad', title: 'Sesje (udział), średnia', placement: 'corner', columns: ['przed', 'po'], rows };
}

// ───────────────────────────── rozkład zmiany: dwa słupki i klamra ─────────────────────────────

const WF = { scale: 0.62, w: 0.55 };

export function waterfall(c: Compare, tY: number): ActorSpec[] {
  const y0 = tY + 2.2;
  const yc = y0 + c.comp * WF.scale;
  const yt = y0 + c.total * WF.scale;
  const bar = (key: string, x: number, a: number, b: number, color: BlockItem['color'], tag: string, info: string): BlockItem => ({
    key,
    pos: [x, (a + b) / 2, 0],
    size: [WF.w, Math.max(0.02, Math.abs(b - a)), WF.w],
    color,
    tags: [tag],
    info,
  });
  const bx = [-0.45, 0.25];
  const xr = 0.95;
  return [
    {
      kind: 'blocks',
      id: 'rozklad',
      shape: 'box',
      items: [
        bar('sklad', bx[0], y0, yc, 'accent', 'efekt-skladu', `efekt składu: ${signed(c.comp, 1)} ms`),
        bar('wewnatrz', bx[1], yc, yt, 'neutral', 'wewnatrz', `zmiana wewnątrz warstw: ${signed(c.within, 1)} ms`),
      ],
    },
    {
      kind: 'lines',
      id: 'klamra',
      series: [
        { key: 'zero', points: [[-1.1, y0, 0], [xr, y0, 0]], color: 'ink', width: 1.5, dashed: true },
        { key: 'klamra', points: [[xr - 0.2, y0, 0], [xr, y0, 0], [xr, yt, 0], [xr - 0.2, yt, 0]], color: 'ink', width: 2.5, tags: ['razem'] },
      ],
    },
    {
      kind: 'labels',
      id: 'rozklad-podpisy',
      items: [
        { key: 'sklad', pos: [bx[0] - WF.w / 2 - 0.1, (y0 + yc) / 2, 0], text: `efekt składu ${signed(c.comp, 1)} ms`, style: 'normal', anchor: 'right', tags: ['efekt-skladu'] },
        { key: 'wewnatrz', pos: [xr + 0.15, yc, 0], text: `wewnątrz warstw ${signed(c.within, 1)} ms`, style: 'normal', anchor: 'left', tags: ['wewnatrz'] },
        { key: 'razem', pos: [xr + 0.15, (y0 + yt) / 2, 0], text: `razem ${signed(c.total, 1)} ms`, style: 'value', anchor: 'left', tags: ['razem'] },
      ],
    },
  ];
}

// ───────────────────────────── sceny płaskie: dwie belki (zadania) ─────────────────────────────

export const FLAT_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0.2, 0], viewHeight: 12.6, viewWidth: 21.5 };
const BEAM = { x0: -8.5, x1: 8.5, hMax: 2.6, w: 0.7 };
const bx = (ms: number): number => BEAM.x0 + ((ms - AXIS.min) / (AXIS.max - AXIS.min)) * (BEAM.x1 - BEAM.x0);

export interface BeamRow {
  key: 'przed' | 'po';
  y: number;
  title: string;
  w: number;
  mW: number;
  mS: number;
  overall: number;
}

/** Jedna belka: oś, dwa słupki klas (wysokość = udział), trójkąt średniej całości. */
export function beamRow(r: BeamRow): ActorSpec[] {
  const color = r.key === 'przed' ? 'blue' : 'orange';
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const cls = [
    { name: 'słaby', key: 'slaby', m: r.mW, share: r.w },
    { name: 'mocny', key: 'mocny', m: r.mS, share: 1 - r.w },
  ];
  for (const c of cls) {
    const h = Math.max(0.02, c.share * BEAM.hMax);
    items.push({ key: `${r.key}-${c.key}`, pos: [bx(c.m), r.y + h / 2, 0], size: [BEAM.w, h, 0.3], color, opacity: c.share > 0 ? 1 : 0.25, tags: [`${r.key}-${c.key}`], info: `${c.name} sprzęt: udział ${pct(c.share)}, ${f1(c.m)} ms` });
    labels.push({ key: `${r.key}-${c.key}`, pos: [bx(c.m), r.y + h + 0.32, 0], text: `${c.name}: ${pct(c.share)}, ${f1(c.m)} ms`, style: 'muted', tags: [`${r.key}-${c.key}`] });
  }
  const xm = bx(r.overall);
  labels.push({ key: `${r.key}-tytul`, pos: [BEAM.x0 - 0.3, r.y + BEAM.hMax + 1.1, 0], text: r.title, style: 'title', anchor: 'left', keepLit: true });
  labels.push({ key: `${r.key}-sr`, pos: [xm, r.y - 1.25, 0], text: `razem ${fm(r.overall)} ms`, style: 'value', color: 'accent', anchor: 'top', tags: [r.key] });
  return [
    { kind: 'axis', id: `os-${r.key}`, from: [BEAM.x0, r.y, 0], to: [BEAM.x1, r.y, 0], ticks: TICKS.map((v) => ({ t: (v - AXIS.min) / (AXIS.max - AXIS.min), label: fmtInt(v) })) },
    { kind: 'blocks', id: `belka-${r.key}`, shape: 'box', items },
    {
      kind: 'lines',
      id: `sr-${r.key}`,
      series: [
        {
          key: 'tri',
          points: [
            [xm, r.y - 0.78, 0.2],
            [xm + 0.22, r.y - 1.18, 0.2],
            [xm - 0.22, r.y - 1.18, 0.2],
            [xm, r.y - 0.78, 0.2],
          ] as Vec3[],
          color: 'accent',
          width: 3,
          tags: [r.key],
        },
      ],
    },
    { kind: 'labels', id: `podpisy-${r.key}`, items: labels },
  ];
}

export const BEAM_Y = { przed: 1.3, po: -5 };
