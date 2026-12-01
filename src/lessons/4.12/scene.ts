/**
 * Lekcja 4.12 — sceny (płaskie, kamera z przodu): siatka 100 × 100 graczy, dwa serwery z kolejkami,
 * maszynka skrótu z tarczą reszt, taśma generatora licznikowego, słupki liczebności (piaskownica).
 * Elementy niezależne od klatki animacji są liczone raz (pamięć podręczna w module).
 */
import { clamp01 } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, SceneSpec, Vec3 } from '../../engine/types';
import { formatHex } from '../../stats/generators';
import {
  FAR, GRID_SIDE, KEY, MOD_BASE, PCT, QUEUE_PLAYERS, FOCUS, TAPE, TRACE_1, counterAt, drawFor,
  type HashTrace, type Servers,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 12.5 };

export const hex = (x: number): string => `0x${formatHex(x, 32).toUpperCase()}`;
export const fmtUnit = (u: number): string => fmtFixed(u, 4);

// ───────────── pomocnik: przygaszanie aktorów (klatki animacji) ─────────────

export function fadeActors(actors: readonly ActorSpec[], k: number): ActorSpec[] {
  return actors.map((a): ActorSpec => {
    switch (a.kind) {
      case 'blocks': return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
      case 'labels': return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
      case 'lines': return { ...a, series: a.series.map((s) => ({ ...s, opacity: (s.opacity ?? 1) * k })) };
      case 'axis': return { ...a, opacity: (a.opacity ?? 1) * k };
      default: return a;
    }
  });
}

// ───────────── siatka graczy ─────────────

const GAP = 0.095, CELL = 0.078, BIG = 0.094, X0 = -((GRID_SIDE - 1) * GAP) / 2, Y_TOP = 4.35, Y_COUNT = 5.05;
const cellPos = (i: number): Vec3 => [X0 + (i % GRID_SIDE) * GAP, Y_TOP - Math.floor(i / GRID_SIDE) * GAP, 0];

export interface GridGroups {
  /** Klucz pamięci podręcznej (konfiguracja grup). */
  key: string;
  a: Uint8Array;
  b?: Uint8Array;
  /** Kolor samej grupy A (domyślnie niebieski) i samej B (domyślnie pomarańczowy). */
  colorA?: Color;
  colorB?: Color;
  nameA: string;
  nameB?: string;
}
export interface Counter { key: string; text: string; color: Color }

const itemsCache = new Map<string, BlockItem[]>();
function mutedItems(n: number): BlockItem[] {
  const k = `muted|${n}`;
  let items = itemsCache.get(k);
  if (!items) {
    items = Array.from({ length: n }, (_, i) => ({ key: i, pos: cellPos(i), size: [CELL, CELL, 0.02] as Vec3, color: 'muted' as Color, info: `gracz ${fmtInt(i + 1)}: poza grupami` }));
    itemsCache.set(k, items);
  }
  return items;
}
function groupItems(g: GridGroups): BlockItem[] {
  let items = itemsCache.get(g.key);
  if (!items) {
    const muted = mutedItems(g.a.length);
    items = muted.map((m, i) => {
      const inA = g.a[i] === 1, inB = g.b?.[i] === 1;
      if (!inA && !inB) return m;
      const both = inA && inB;
      const color: Color = both ? 'accent' : inA ? (g.colorA ?? 'blue') : (g.colorB ?? 'orange');
      const where = both ? `${g.nameA} i ${g.nameB}` : inA ? g.nameA : g.nameB!;
      const s = both ? BIG : CELL;
      return { key: i, pos: m.pos, size: [s, s, both ? 0.04 : 0.02] as Vec3, color, tags: [both ? 'obie' : inA ? 'grupa-a' : 'grupa-b'], info: `gracz ${fmtInt(i + 1)}: ${where}` };
    });
    // sceny piaskownicy i pułapek wymieniają się (limit); siatki kroków lekcji (klucze „l-…”) zostają na stałe
    if (itemsCache.size > 30) for (const k of [...itemsCache.keys()]) if (!k.startsWith('l-') && !k.startsWith('muted')) itemsCache.delete(k);
    itemsCache.set(g.key, items);
  }
  return items;
}

/** Siatka: wiersze 0…rowsLit − 1 w kolorach grup, reszta wyszarzona (rowsLit = 100 → cała). */
export function gridActors(g: GridGroups | null, counters: readonly Counter[], n: number, rowsLit = GRID_SIDE): ActorSpec[] {
  const muted = mutedItems(n);
  let items = muted;
  if (g) {
    const lit = groupItems(g), cut = Math.max(0, Math.min(n, Math.round(rowsLit) * GRID_SIDE));
    items = cut >= n ? lit : cut <= 0 ? muted : lit.slice(0, cut).concat(muted.slice(cut));
  }
  const xs = counters.length === 1 ? [0] : counters.length === 2 ? [-2.4, 2.4] : [-4, 0, 4];
  return [
    { kind: 'blocks', id: 'siatka', shape: 'box', items },
    { kind: 'labels', id: 'licznik', items: counters.map((c, i) => ({ key: c.key, pos: [xs[i], Y_COUNT, 0.1] as Vec3, text: c.text, style: 'value' as const, color: c.color, tags: [c.key === 'ab' ? 'obie' : c.key === 'b' ? 'grupa-b' : 'grupa-a'] })) },
  ];
}
export const gridScene = (g: GridGroups | null, counters: readonly Counter[], caption: string, n = GRID_SIDE * GRID_SIDE): SceneSpec =>
  ({ camera: CAM, actors: gridActors(g, counters, n), caption });

// ───────────── krok 1: dwa serwery ─────────────

const SRV_X = [-3.3, 3.3], ROW_Y0 = 3.7, ROW_DY = 1.1;
export function serversScene(s: Servers, withDraws: boolean): SceneSpec {
  const blocks: BlockItem[] = [], labels: LabelItem[] = [];
  ([['A', s.queueA], ['B', s.queueB]] as const).forEach(([name, queue], c) => {
    const x = SRV_X[c];
    labels.push({ key: `t${name}`, pos: [x, 5, 0], text: `serwer ${name}`, style: 'title', keepLit: true });
    queue.forEach((p, i) => {
      const y = ROW_Y0 - i * ROW_DY, rem = s.draws[i], hit = withDraws && rem < PCT;
      blocks.push({ key: `${name}${p}`, pos: [x - 2.3, y, 0], size: [0.55, 0.55, 0.1], color: withDraws ? (hit ? 'blue' : 'muted') : 'neutral', tags: p === FOCUS ? ['gracz-17'] : undefined,
        info: withDraws ? `serwer ${name}: gracz ${p} dostaje liczbę numer ${i + 1}, reszta ${rem}` : `serwer ${name}: gracz ${p} czeka na liczbę numer ${i + 1}` });
      labels.push({ key: `${name}${p}`, pos: [x - 1.85, y, 0], anchor: 'left', style: p === FOCUS ? 'value' : 'normal', color: p === FOCUS ? 'accent' : undefined, tags: p === FOCUS ? ['gracz-17'] : undefined,
        text: withDraws ? `nr ${i + 1} · gracz ${p} · reszta ${rem}` : `nr ${i + 1} · gracz ${p}` });
    });
  });
  labels.push({ key: 'leg', pos: [0, -5.2, 0], text: withDraws ? `niebieski: reszta poniżej ${PCT} (w próbie)` : 'oba serwery: generator PCG, to samo ziarno', style: 'muted' });
  const a = drawFor(s.queueA, s.draws, FOCUS), b = drawFor(s.queueB, s.draws, FOCUS);
  return {
    camera: CAM,
    actors: [{ kind: 'blocks', id: 'kolejki', shape: 'box', items: blocks }, { kind: 'labels', id: 'kolejki-podpisy', items: labels }],
    emphasize: withDraws ? ['gracz-17'] : undefined,
    caption: withDraws
      ? `Gracz ${FOCUS}: na A liczba numer ${a.pos} (reszta ${a.rem}), na B numer ${b.pos} (reszta ${b.rem}).`
      : `Te same ${QUEUE_PLAYERS.length} osób w dwóch kolejkach, w innej kolejności.`,
  };
}

// ───────────── maszynka skrótu ─────────────

const CH_X = -1.6, BOX: Vec3 = [2.4, 0.8, 0.1], VAL_X = -0.2;
const ROWS_Y = [4.9, 3.7, 2.5, 1.3, 0.3] as const;
const DIAL: Vec3 = [3.3, -3.1, 0], DIAL_R = 1.55, AX_FROM: Vec3 = [-5.6, -2.3, 0], AX_TO: Vec3 = [-0.8, -2.3, 0];
const dialPoint = (k: number, r: number): Vec3 => {
  const ang = Math.PI / 2 - (2 * Math.PI * k) / MOD_BASE;
  return [DIAL[0] + r * Math.cos(ang), DIAL[1] + r * Math.sin(ang), 0];
};

/** Maszynka dla rozpisanego skrótu. reveal 0…1 — elementy łańcucha pojawiają się po kolei; tail — oś ułamka i tarcza reszt. */
export function machineActors(t: HashTrace, reveal: number, tail: boolean): ActorSpec[] {
  const op = (e: number): number => clamp01(reveal * 5 - e);
  const blocks: BlockItem[] = [
    { key: 'gracz', pos: [CH_X, ROWS_Y[0], 0], size: BOX, color: 'accent', opacity: op(0), info: `klucz: gracz ${t.key}` },
    { key: 'mix1', pos: [CH_X, ROWS_Y[1], 0], size: BOX, color: 'neutral', opacity: op(1), info: 'pierwsze wymieszanie klucza' },
    { key: 'sol', pos: [-5.1, ROWS_Y[2], 0], size: [1.6, 0.8, 0.1], color: 'orange', opacity: op(2), info: `sól ${t.salt}` },
    { key: 'xor', pos: [CH_X, ROWS_Y[2], 0], size: BOX, color: 'neutral', opacity: op(2), info: 'XOR z solą' },
    { key: 'mix2', pos: [CH_X, ROWS_Y[3], 0], size: BOX, color: 'neutral', opacity: op(3), info: 'drugie wymieszanie' },
  ];
  const labels: LabelItem[] = [
    { key: 'gracz', pos: [CH_X, ROWS_Y[0], 0.1], text: `gracz ${t.key}`, opacity: op(0) },
    { key: 'mix1', pos: [CH_X, ROWS_Y[1], 0.1], text: 'wymieszaj', opacity: op(1) },
    { key: 'v1', pos: [VAL_X, ROWS_Y[1], 0.1], text: fmtInt(t.mixed), anchor: 'left', style: 'value', opacity: op(1) },
    { key: 'sol', pos: [-5.1, ROWS_Y[2], 0.1], text: `sól ${t.salt}`, opacity: op(2) },
    { key: 'xor', pos: [CH_X, ROWS_Y[2], 0.1], text: 'XOR sól', opacity: op(2) },
    { key: 'v2', pos: [VAL_X, ROWS_Y[2], 0.1], text: fmtInt(t.xored), anchor: 'left', style: 'value', opacity: op(2) },
    { key: 'mix2', pos: [CH_X, ROWS_Y[3], 0.1], text: 'wymieszaj', opacity: op(3) },
    { key: 'v3', pos: [VAL_X, ROWS_Y[3], 0.1], text: `skrót ${fmtInt(t.hash)}`, anchor: 'left', style: 'value', color: 'accent', tags: ['skrot'], opacity: op(3) },
    { key: 'hex', pos: [VAL_X, ROWS_Y[4], 0.1], text: `szesnastkowo ${hex(t.hash)}`, anchor: 'left', style: 'muted', opacity: op(4) },
  ];
  const arrows = [
    { key: 'a1', points: [[CH_X, ROWS_Y[0] - 0.4, 0], [CH_X, ROWS_Y[1] + 0.4, 0]] as Vec3[], color: 'ink' as Color, opacity: op(1) },
    { key: 'a2', points: [[CH_X, ROWS_Y[1] - 0.4, 0], [CH_X, ROWS_Y[2] + 0.4, 0]] as Vec3[], color: 'ink' as Color, opacity: op(2) },
    { key: 'a3', points: [[-4.3, ROWS_Y[2], 0], [CH_X - 1.2, ROWS_Y[2], 0]] as Vec3[], color: 'orange' as Color, opacity: op(2) },
    { key: 'a4', points: [[CH_X, ROWS_Y[2] - 0.4, 0], [CH_X, ROWS_Y[3] + 0.4, 0]] as Vec3[], color: 'ink' as Color, opacity: op(3) },
  ];
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'maszynka', shape: 'box', items: blocks },
    { kind: 'lines', id: 'strzalki', series: arrows },
    { kind: 'labels', id: 'maszynka-podpisy', items: labels },
  ];
  if (!tail) return actors;
  const ux = AX_FROM[0] + (AX_TO[0] - AX_FROM[0]) * t.unit;
  const dial: BlockItem[] = Array.from({ length: MOD_BASE }, (_, k) => ({
    key: k, pos: dialPoint(k, DIAL_R), size: k < PCT ? 0.17 : 0.11, color: k < PCT ? 'blue' : 'muted', tags: k < PCT ? ['proba'] : undefined, info: `reszta ${k}${k < PCT ? ': w próbie' : ''}`,
  }));
  actors.push(
    { kind: 'axis', id: 'os-ulamka', from: AX_FROM, to: AX_TO, ticks: [{ t: 0, label: '0' }, { t: 0.5, label: fmtNum(0.5) }, { t: 1, label: '1' }], title: 'ułamek = skrót / 2^32' },
    { kind: 'blocks', id: 'ulamek', shape: 'sphere', items: [{ key: 'u', pos: [ux, AX_FROM[1], 0.1], size: 0.28, color: 'accent', info: `ułamek ${fmtUnit(t.unit)}` }] },
    { kind: 'blocks', id: 'tarcza', shape: 'box', items: dial },
    { kind: 'lines', id: 'wskazowka', series: [{ key: 'w', points: [DIAL, dialPoint(t.rem, DIAL_R * 0.85)], color: 'accent', width: 3 }] },
    { kind: 'labels', id: 'dol-podpisy', items: [
      { key: 'u', pos: [ux, AX_FROM[1] + 0.45, 0.1], text: fmtUnit(t.unit), style: 'value', color: 'accent' },
      { key: 'd0', pos: [DIAL[0], DIAL[1] + DIAL_R + 0.35, 0], text: '0', style: 'muted' },
      { key: 'd25', pos: [DIAL[0] + DIAL_R + 0.4, DIAL[1], 0], text: '25', style: 'muted' },
      { key: 'd50', pos: [DIAL[0], DIAL[1] - DIAL_R - 0.35, 0], text: '50', style: 'muted' },
      { key: 'd75', pos: [DIAL[0] - DIAL_R - 0.4, DIAL[1], 0], text: '75', style: 'muted' },
      { key: 'r', pos: [DIAL[0], DIAL[1] - DIAL_R - 0.95, 0], text: `reszta z ${MOD_BASE}: ${t.rem}`, style: 'value', color: 'accent' },
    ] },
  );
  return actors;
}
export const machineScene = (t: HashTrace, tail: boolean): SceneSpec => ({
  camera: CAM, actors: machineActors(t, 1, tail),
  caption: tail
    ? `Niebieskie kreski tarczy: reszty 0–${PCT - 1}, czyli próba. Wskazówka gracza ${t.key} stoi na ${t.rem}.`
    : `Gracz ${t.key} i sól ${t.salt} przechodzą przez dwa wymieszania.`,
});
export const MACHINE_1 = (tail: boolean): SceneSpec => machineScene(TRACE_1, tail);

// ───────────── taśma generatora licznikowego ─────────────

const TAPE_Y = [3.6, 2.3, 1.0, -0.3], FAR_Y = -2.7, KEY_POS: Vec3 = [-4.8, 0.4, 0];
export function tapeScene(): SceneSpec {
  const rows = [...TAPE.map((n, i) => ({ n, y: TAPE_Y[i] })), { n: FAR, y: FAR_Y }];
  return {
    camera: CAM,
    actors: [
      { kind: 'blocks', id: 'tasma', shape: 'box', items: [
        { key: 'klucz', pos: KEY_POS, size: [1.9, 0.9, 0.1], color: 'accent', info: `klucz ${KEY}` },
        ...rows.map((r) => ({ key: `n${r.n}`, pos: [-1.3, r.y, 0] as Vec3, size: [2.6, 0.8, 0.1] as Vec3, color: (r.n === FAR ? 'orange' : 'neutral') as Color, info: `liczba numer ${fmtInt(r.n)} = skrót(${KEY}, ${fmtInt(r.n)})` })),
      ] },
      { kind: 'lines', id: 'tasma-strzalki', series: rows.map((r) => ({ key: `n${r.n}`, points: [[KEY_POS[0] + 0.95, KEY_POS[1], 0], [-2.6, r.y, 0]] as Vec3[], color: (r.n === FAR ? 'orange' : 'ink') as Color })) },
      { kind: 'labels', id: 'tasma-podpisy', items: [
        { key: 'klucz', pos: [KEY_POS[0], KEY_POS[1], 0.1], text: `klucz ${KEY}` },
        ...rows.map((r) => ({ key: `n${r.n}`, pos: [-1.3, r.y, 0.1] as Vec3, text: `numer ${fmtInt(r.n)}` })),
        ...rows.map((r) => ({ key: `v${r.n}`, pos: [0.4, r.y, 0.1] as Vec3, text: fmtInt(counterAt(r.n)), anchor: 'left' as const, style: 'value' as const, color: (r.n === FAR ? 'orange' : undefined) as Color | undefined })),
        { key: 'kropki', pos: [-1.3, (TAPE_Y[3] + FAR_Y) / 2, 0.1], text: '…', style: 'muted' },
        { key: 'opis', pos: [0, -4.6, 0], text: `każda liczba osobno: skrót(${KEY}, numer)`, style: 'muted' },
      ] },
    ],
    caption: `Liczba numer ${fmtInt(FAR)} wychodzi z klucza i numeru od razu, bez poprzednich.`,
  };
}

// ───────────── słupki liczebności (piaskownica bez siatki) ─────────────

export function barsScene(c: { a: number; b: number; ab: number }, n: number, caption: string): SceneSpec {
  const top = Math.max(c.a, c.b, 1), H = 7, Y0 = -4;
  const bars = [{ k: 'a', v: c.a, x: -3.2, color: 'blue' as Color, name: 'grupa A' }, { k: 'b', v: c.b, x: 0, color: 'orange' as Color, name: 'grupa B' }, { k: 'ab', v: c.ab, x: 3.2, color: 'accent' as Color, name: 'obie' }];
  return {
    camera: CAM,
    actors: [
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars.map((b) => {
        const h = Math.max(0.02, (b.v / top) * H);
        return { key: b.k, pos: [b.x, Y0 + h / 2, 0] as Vec3, size: [1.8, h, 0.2] as Vec3, color: b.color, tags: [b.k === 'ab' ? 'obie' : b.k === 'b' ? 'grupa-b' : 'grupa-a'], info: `${b.name}: ${fmtInt(b.v)} z ${fmtInt(n)}` };
      }) },
      { kind: 'labels', id: 'slupki-podpisy', items: [
        ...bars.map((b) => ({ key: `v${b.k}`, pos: [b.x, Y0 + Math.max(0.02, (b.v / top) * H) + 0.35, 0] as Vec3, text: fmtInt(b.v), style: 'value' as const, color: b.color })),
        ...bars.map((b) => ({ key: `n${b.k}`, pos: [b.x, Y0 - 0.45, 0] as Vec3, text: b.name })),
      ] },
    ],
    caption,
  };
}
