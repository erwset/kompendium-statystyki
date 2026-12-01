/**
 * LEKCJA 0.2 „Rodzaje danych" — czy wolno to uśrednić? (docs/specs/0.2.md)
 *
 * Układ plików: model.ts (stałe, generator tabeli, obliczenia), scene.ts (karty, szafka, osie, tarcza, rzut),
 * lesson.ts (stan, dziewięć kroków, obraz, animacja kroku 4), sandbox/traps/tasks/sheet, glossary.ts.
 *
 * Stan = faza + surowa tabela 10 sesji + kod klasy „mocny" (suwak kroku 5). Wszystko, co widać, liczone
 * z tabeli albo ze stałych model.ts.
 */
import { phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtInt, fmtNum, fmtPct, krotnie, plural } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, Env, FormulaTerm, FormulaToken, LabelItem, Lesson, LineSeries, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import { ZONES, zoneAt } from '../../world';
import {
  BUILD_NAMES,
  BUILD_TEXT,
  CARD_VALUES,
  CLASS_CODES,
  CLASS_NAMES,
  CLOCK_PAIR,
  COLUMNS,
  GAP_OPPOSITE,
  GAP_OTHER,
  GAP_PAIR,
  HOUR_A,
  HOUR_B,
  KINDS,
  KIND_NAME,
  NUMBERINGS,
  ORIGIN_SHIFT,
  OPS,
  PREVIEW_ROWS,
  ROT,
  ROWS,
  RULES,
  STEP_KINDS,
  STEP_ORDER,
  STRONG_SLIDER,
  TZ_SHIFT,
  ZONE_CODES,
  ZONE_NAMES,
  angleGap,
  arrowMean,
  avg,
  classCodes,
  countOf,
  drawTable,
  fmtClock,
  kindsDone,
  meanPosT,
  middleClasses,
  modes,
  nearestZones,
  rotate,
  total,
  zoneCodes,
  type ColId,
  type Numbering,
  type StepId,
  type Table,
} from './model';
import {
  CAM,
  LEFT,
  arrow,
  arrowsBetween,
  cardActors,
  deg,
  dialCircle,
  drawerActors,
  fmtPosT,
  lab,
  mapActors,
  niceDomain,
  onDial,
  onMap,
  przyciec,
  sesji,
  stripBlocks,
  stripPiece,
  tenths,
  type CardText,
  type MapFrame,
  type Strip,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  t: Table;
  /** Kod klasy „mocny" (suwak kroku 5; w pozostałych krokach — kod pierwotny). */
  strong: number;
}

export const PREDICT_ZONE = '0.2-p-strefa';

function setup(env: Env): State {
  return { phase: 'pytanie', t: drawTable(env, ROWS), strong: CLASS_CODES[2] };
}

const strongOf = (env: Env): number => {
  const v = env.params.strong;
  return typeof v === 'number' ? v : CLASS_CODES[2];
};

// ───────────────────────────── liczby z tabeli ─────────────────────────────

export const NB_NAME: Record<Numbering, string> = { stacja: 'kolejność Stacji', alfabet: 'alfabetycznie', wielkosc: 'według wielkości' };

/** Średni czas klatki (ms), średnia liczba przycięć itd. — wszystko z surowej tabeli. */
export function stats(t: Table, strong: number = CLASS_CODES[2]) {
  const n = t.zone.length;
  const codes = classCodes(strong);
  return {
    n,
    frameSum: total(t.frameT) / 10,
    frame: total(t.frameT) / 10 / n,
    stutSum: total(t.stutters),
    stut: avg(t.stutters),
    crashN: total(t.crash),
    crash: avg(t.crash),
    retN: total(t.ret),
    ret: avg(t.ret),
    zone: Object.fromEntries(NUMBERINGS.map((nb) => [nb, avg(zoneCodes(t, nb))])) as Record<Numbering, number>,
    zoneSum: Object.fromEntries(NUMBERINGS.map((nb) => [nb, total(zoneCodes(t, nb))])) as Record<Numbering, number>,
    hwCount: [0, 1, 2].map((c) => countOf(t.hw, c)),
    hwSum: total(t.hw.map((h) => codes[h])),
    hw: avg(t.hw.map((h) => codes[h])),
    yawSum: total(t.yaw),
    yaw: avg(t.yaw),
    rotSum: total(rotate(t.yaw, ROT)),
    rot: avg(rotate(t.yaw, ROT)),
    arrows: arrowMean(t.yaw),
    startMean: avg(t.start),
    pos: meanPosT(t.posT),
  };
}

/** Plain mean of rotated angles, back in the old notation. */
const backFromRot = (rot: number): number => (rot - ROT < 0 ? rot - ROT + 360 : rot - ROT);

/** „Warsztat" albo „między Holem a Galerią" (remis). */
function nearestText(mean: number, nb: Numbering): string {
  const zs = nearestZones(mean, nb);
  return zs.length === 1 ? ZONE_NAMES[zs[0]] : `remis: ${zs.map((z) => ZONE_NAMES[z]).join(' i ')}`;
}
/** Dominanta strefy startu słowami. */
function zoneModeText(t: Table): string {
  const m = modes(t.zone);
  const n = t.zone.length;
  return m.values.length === 1
    ? `${ZONE_NAMES[m.values[0]]}, ${fmtInt(m.count)} z ${fmtInt(n)}`
    : `remis: ${m.values.map((z) => ZONE_NAMES[z]).join(' i ')}, po ${fmtInt(m.count)} z ${fmtInt(n)}`;
}
function middleText(hw: readonly number[]): string {
  const m = middleClasses(hw);
  return m.length === 1 ? `„${CLASS_NAMES[m[0]]}”` : `między „${CLASS_NAMES[m[0]]}” a „${CLASS_NAMES[m[1]]}”`;
}

// ───────────────────────────── teksty kart i tabeli ─────────────────────────────

function colValues(t: Table, col: ColId, rows: number[]): string[] {
  switch (col) {
    case 'czas_klatki_ms':
      return rows.map((i) => tenths(t.frameT[i]));
    case 'liczba_przyciec':
      return rows.map((i) => fmtInt(t.stutters[i]));
    case 'awaria':
      return rows.map((i) => fmtInt(t.crash[i]));
    case 'powrot':
      return rows.map((i) => fmtInt(t.ret[i]));
    case 'strefa_startu':
      return rows.map((i) => fmtInt(ZONE_CODES.stacja[t.zone[i]]));
    case 'klasa_sprzetu':
      return rows.map((i) => fmtInt(t.hw[i]));
    case 'build':
      return rows.map((i) => BUILD_NAMES[t.build[i]]);
    case 'czas_startu':
      return rows.map((i) => fmtClock(t.start[i]));
    case 'pozycja_konca':
      return rows.map((i) => fmtPosT(t.posT[i]));
    case 'kierunek_patrzenia_deg':
      return rows.map((i) => fmtInt(t.yaw[i]));
  }
}

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

function cardTexts(t: Table): CardText[] {
  return COLUMNS.map(({ id }) => ({
    col: id,
    // pozycja to trzy liczby — na karcie mieści się jedna wartość
    values: colValues(t, id, range(id === 'pozycja_konca' ? 1 : CARD_VALUES)).join('; '),
  }));
}

/** Wynik `AVG()` każdej kolumny (null — BigQuery odmówi: tekst albo znacznik czasu). */
function avgText(t: Table, col: ColId): string | null {
  const s = stats(t);
  switch (col) {
    case 'czas_klatki_ms':
      return fmtNum(s.frame, 2);
    case 'liczba_przyciec':
      return fmtNum(s.stut, 2);
    case 'awaria':
      return fmtNum(s.crash, 2);
    case 'powrot':
      return fmtNum(s.ret, 2);
    case 'strefa_startu':
      return fmtNum(s.zone.stacja, 2);
    case 'klasa_sprzetu':
      return fmtNum(s.hw, 2);
    case 'build':
    case 'czas_startu':
      return null;
    case 'pozycja_konca':
      return `(${s.pos.map((v) => fmtNum(v / 10, 2)).join('; ')})`;
    case 'kierunek_patrzenia_deg':
      return fmtNum(s.yaw, 2);
  }
}

/** Tabela `sesje` przy pytaniu: wiersze = kolumny, kolumny = pierwsze sesje i AVG z całej tabeli. */
function sessionTable(t: Table): OverlaySpec {
  const n = t.zone.length;
  const rows = range(PREVIEW_ROWS);
  const s = stats(t);
  const out: Array<{ header: string; cells: Array<{ text: string; tag?: string; strong?: boolean }> }> = [];
  for (const { id } of COLUMNS) {
    if (id === 'pozycja_konca') {
      ['x', 'y', 'z'].forEach((axis, k) =>
        out.push({
          header: `${id} (${axis})`,
          cells: [...rows.map((i) => ({ text: tenths(t.posT[i][k]) })), { text: fmtNum(s.pos[k] / 10, 2), strong: true }],
        }),
      );
      continue;
    }
    const a = avgText(t, id);
    out.push({ header: id, cells: [...colValues(t, id, rows).map((text) => ({ text, tag: `kol-${id}` })), { text: a ?? 'błąd', strong: true }] });
  }
  return {
    kind: 'table',
    id: 'sesje',
    title: `Tabela sesje: pierwsze wiersze (${fmtInt(PREVIEW_ROWS)} z ${fmtInt(n)}) i AVG() z całej tabeli`,
    placement: 'full',
    columns: [...rows.map((i) => `sesja ${fmtInt(i + 1)}`), `AVG()`],
    rows: out,
  };
}

// ───────────────────────────── pracownia (środek sceny) ─────────────────────────────

interface Piece {
  actors: ActorSpec[];
}

function reportPiece(t: Table): Piece {
  const labels: LabelItem[] = [lab('rap-t', LEFT, 5.9, 'Raport: AVG() każdej kolumny', { style: 'title' })];
  COLUMNS.forEach(({ id }, k) => {
    const a = avgText(t, id);
    const x = k < 5 ? LEFT : 0.2;
    const y = 5.15 - 0.72 * (k % 5);
    labels.push(lab(`rap-${id}`, x, y, a === null ? `AVG(${id}) → błąd` : `AVG(${id}) = ${a}`, { style: 'normal', tags: [`kol-${id}`] }));
  });
  return { actors: [{ kind: 'labels', id: 'raport', items: labels }] };
}

const X0 = -5.4;
const X1 = 10.6;

function numbersPiece(t: Table): Piece {
  const s = stats(t);
  const ms = t.frameT.map((v) => v / 10);
  const dom = niceDomain(Math.min(...ms), Math.max(...ms), 5);
  const frame = (unit: 'ms' | 's', y: number, maxH: number): Strip => ({
    id: unit,
    y,
    x0: X0,
    x1: X1,
    domain: unit === 'ms' ? dom : [dom[0] / 1000, dom[1] / 1000],
    ticks: unit === 'ms' ? axisTicks(dom, 4, (v) => fmtNum(v)) : axisTicks([dom[0] / 1000, dom[1] / 1000], 4, (v) => fmtNum(v, 3)),
    items: ms.map((v, i) => ({ key: `${unit}-${i}`, value: unit === 'ms' ? v : v / 1000, color: 'blue', tags: ['czas-klatki'], info: `sesja ${fmtInt(i + 1)}: ${fmtNum(v, 1)} ms` })),
    maxH,
  });
  const maxS = Math.max(4, ...t.stutters);
  const stut: Strip = {
    id: 'prz',
    y: -1.0,
    x0: X0,
    x1: X1,
    domain: [0, maxS],
    ticks: maxS <= 8 ? range(maxS + 1).map((v) => ({ t: v / maxS, label: fmtInt(v) })) : axisTicks([0, maxS], 5, fmtInt),
    items: t.stutters.map((v, i) => ({ key: `prz-${i}`, value: v, color: 'blue', tags: ['przyciecia'], info: `sesja ${fmtInt(i + 1)}: ${przyciec(v, 0)}` })),
    maxH: 1.3,
  };
  return {
    actors: [
      ...stripPiece('p-ms', frame('ms', 4.3, 1.5), 'czas klatki (ms)', `średnia ${fmtNum(s.frame, 2)} ms`, s.frame, 1, ['czas-klatki']),
      ...stripPiece('p-s', frame('s', 1.7, 1.25), 'ten sam czas w sekundach', `średnia ${fmtNum(s.frame / 1000, 5)} s`, s.frame / 1000, 1, ['czas-klatki']),
      ...stripPiece('p-prz', stut, 'liczba przycięć', `średnia ${fmtNum(s.stut, 2)}`, s.stut, 1, ['przyciecia']),
    ],
  };
}

const SQ = { x0: -5.0, step: 1.45, size: 0.9 };
function yesNoPiece(t: Table): Piece {
  const s = stats(t);
  const rows: Array<{ id: string; y: number; title: string; vals: number[]; yes: number[]; mean: number; tag: string }> = [
    { id: 'aw', y: 4.4, title: 'awaria (tak = 1)', vals: t.crash, yes: t.crash, mean: s.crash, tag: 'awaria' },
    { id: 'aw0', y: 2.2, title: 'awaria (tak = 0)', vals: t.crash.map((v) => 1 - v), yes: t.crash, mean: 1 - s.crash, tag: 'awaria-odwrotnie' },
    { id: 'pw', y: 0.0, title: 'powrot (tak = 1)', vals: t.ret, yes: t.ret, mean: s.ret, tag: 'powrot' },
  ];
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (const r of rows) {
    r.vals.forEach((v, i) => {
      const x = SQ.x0 + i * SQ.step;
      blocks.push({ key: `${r.id}-${i}`, pos: [x, r.y, 0.1], size: [SQ.size, SQ.size, 0.1], color: r.yes[i] ? 'orange' : 'blue', tags: [r.tag], info: `sesja ${fmtInt(i + 1)}: ${r.yes[i] ? 'tak' : 'nie'}` });
      labels.push({ key: `${r.id}-v${i}`, pos: [x, r.y, 0.3], text: fmtInt(v), style: 'normal', tags: [r.tag] });
    });
    labels.push(lab(`${r.id}-t`, LEFT, r.y + 0.33, r.title, { style: 'normal' }));
    labels.push(lab(`${r.id}-w`, LEFT, r.y - 0.33, `średnia ${fmtNum(r.mean, 2)} = ${fmtPct(r.mean)}`, { color: 'accent', tags: [r.tag] }));
  }
  return {
    actors: [
      { kind: 'blocks', id: 'tn-klocki', shape: 'box', items: blocks },
      { kind: 'labels', id: 'tn-podpisy', items: labels },
    ],
  };
}

const ZONE_Y: Record<Numbering, number> = { stacja: 4.5, alfabet: 1.8, wielkosc: -0.9 };
const ZX = { x0: -3.6, x1: 9.4 };

function zoneStrip(t: Table, nb: Numbering): Strip {
  const codes = ZONE_CODES[nb];
  const byCode = ZONES.map((_, z) => z).sort((a, b) => codes[a] - codes[b]);
  return {
    id: nb,
    y: ZONE_Y[nb],
    x0: ZX.x0,
    x1: ZX.x1,
    domain: [1, ZONES.length],
    ticks: byCode.map((z) => ({ t: (codes[z] - 1) / (ZONES.length - 1), label: `${fmtInt(codes[z])} ${ZONE_NAMES[z]}` })),
    items: t.zone.map((z, i) => ({ key: `z-${i}`, value: codes[z], color: 'blue', tags: [`strefa-${ZONES[z].id}`], info: `sesja ${fmtInt(i + 1)}: ${ZONE_NAMES[z]}` })),
    maxH: 1.5,
  };
}

/** Pasek jednej numeracji stref; klocki mają klucze `z-i` (ta sama sesja na każdym pasku). */
function zonePiece(t: Table, nb: Numbering, opacity = 1, blocksFrom?: BlockItem[], p = 1): ActorSpec[] {
  const s = stats(t);
  const strip = zoneStrip(t, nb);
  const near = nearestZones(s.zone[nb], nb).map((z) => ZONE_NAMES[z]).join(' / ');
  const actors = stripPiece(`z-${nb}`, strip, NB_NAME[nb], `${fmtNum(s.zone[nb], 2)} → ${near}`, s.zone[nb], opacity, [`numeracja-${nb}`]);
  if (blocksFrom) {
    const target = (actors.find((a) => a.id === `z-${nb}-klocki`) as { items: BlockItem[] }).items;
    const mixed = target.map((b) => {
      const a = blocksFrom.find((q) => q.key === b.key)!;
      return { ...b, pos: [a.pos[0] + (b.pos[0] - a.pos[0]) * p, a.pos[1] + (b.pos[1] - a.pos[1]) * p, 0.1] as Vec3, opacity: Math.min(1, p * 3) };
    });
    return actors.map((a) => (a.kind === 'blocks' && a.id === `z-${nb}-klocki` ? { ...a, items: mixed } : a));
  }
  return actors;
}

function zonesPiece(t: Table): Piece {
  return { actors: NUMBERINGS.flatMap((nb) => zonePiece(t, nb)) };
}

function classPiece(t: Table, strong: number): Piece {
  const s = stats(t, strong);
  const codes = classCodes(strong);
  const strip: Strip = {
    id: 'kl',
    y: 4.4,
    x0: -3.6,
    x1: 9.4,
    domain: [0, STRONG_SLIDER.max],
    ticks: range(STRONG_SLIDER.max + 1).map((v) => ({ t: v / STRONG_SLIDER.max, label: fmtInt(v) })),
    items: t.hw.map((h, i) => ({ key: `kl-${i}`, value: codes[h], color: 'blue', tags: [`klasa-${h}`], info: `sesja ${fmtInt(i + 1)}: ${CLASS_NAMES[h]}` })),
    maxH: 1.5,
  };
  const actors = stripPiece('kl', strip, 'kody klas sprzętu', `średnia kodów ${fmtNum(s.hw, 2)}`, s.hw, 1, ['srednia-kodow']);
  // podpis z legendą kodów między tytułem a średnią
  const legend = lab('kl-legenda', LEFT, 4.4 + 0.33, CLASS_NAMES.map((n, k) => `${n} ${fmtInt(codes[k])}`).join(', '));
  const fixed = actors.map((a) => {
    if (a.kind !== 'labels') return a;
    return {
      ...a,
      items: [
        { ...a.items[0], pos: [LEFT, 4.4 + 0.99, 0.3] as Vec3 },
        legend,
        { ...a.items[1], pos: [LEFT, 4.4 - 0.33, 0.3] as Vec3 },
      ],
    };
  });
  const sorted = range(t.hw.length).sort((a, b) => t.hw[a] - t.hw[b] || a - b);
  const mid = middleClasses(t.hw);
  const n = t.hw.length;
  const midPos = n % 2 === 1 ? [(n - 1) / 2] : [n / 2 - 1, n / 2];
  const rowY = 1.4;
  const sq: BlockItem[] = sorted.map((i, k) => ({
    key: `sz-${i}`,
    pos: [-3.2 + k * 1.4, rowY, 0.1],
    size: [0.9, 0.9, 0.1],
    color: midPos.includes(k) ? 'accent' : 'blueSoft',
    tags: midPos.includes(k) ? ['srodkowa'] : [],
    info: `sesja ${fmtInt(i + 1)}: ${CLASS_NAMES[t.hw[i]]}`,
  }));
  const sqLabels: LabelItem[] = sorted.map((i, k) => ({ key: `sz-v${i}`, pos: [-3.2 + k * 1.4, rowY, 0.3], text: fmtInt(codes[t.hw[i]]), style: 'normal' }));
  const labels: LabelItem[] = [
    ...sqLabels,
    lab('sz-t', LEFT, rowY + 0.33, 'sesje w szeregu', { style: 'normal' }),
    lab('sz-w', LEFT, rowY - 0.33, `środek: ${mid.map((m) => CLASS_NAMES[m]).join(' / ')}`, { color: 'accent', tags: ['srodkowa'] }),
    lab('bd-t', LEFT, -1.3 + 0.33, 'build', { style: 'normal' }),
    lab('bd-w', LEFT, -1.3 - 0.33, 'kolejność wydań'),
    lab('bd-1', -3.6, -1.3 + 0.33, `jako tekst: „${BUILD_TEXT.newer}” < „${BUILD_TEXT.older}” (znak po znaku)`, { style: 'normal' }),
    lab('bd-2', -3.6, -1.3 - 0.33, `według daty wydania: ${BUILD_TEXT.older} przed ${BUILD_TEXT.newer}`, { style: 'normal', color: 'accent' }),
  ];
  return {
    actors: [
      ...fixed,
      { kind: 'blocks', id: 'sz-klocki', shape: 'box', items: sq },
      { kind: 'labels', id: 'sz-podpisy', items: labels },
    ],
  };
}

function timePiece(t: Table): Piece {
  const s = stats(t);
  const ticks = [0, 6, 12, 18, 24].map((h) => ({ t: h / 25, label: `${String(h).padStart(2, '0')}:00` }));
  const mk = (id: string, y: number, shift: number): Strip => ({
    id,
    y,
    x0: -3.8,
    x1: 10.4,
    domain: [0, 25],
    ticks,
    items: t.start.map((m, i) => ({ key: `${id}-${i}`, value: m / 60 + shift, color: 'blue', tags: ['start'], info: `sesja ${fmtInt(i + 1)}: ${fmtClock(m + shift * 60)}` })),
    maxH: 1.2,
  });
  const a = mk('utc', 4.4, 0);
  const b = mk('utc1', 1.5, TZ_SHIFT);
  const ba = stripBlocks(a).at;
  const bb = stripBlocks(b).at;
  const arrows = arrowsBetween(
    'czas',
    ba,
    bb,
    t.start.map((_, i) => [`utc-${i}`, `utc1-${i}`]),
    4.4,
    1.5 + 1.25,
  ).map((l) => ({ ...l, points: [[l.points[0][0], 4.35, 0], [l.points[1][0], l.points[1][1], 0]] as Vec3[] }));
  const ratioA = HOUR_B / HOUR_A;
  const ratioB = (HOUR_B + TZ_SHIFT) / (HOUR_A + TZ_SHIFT);
  return {
    actors: [
      ...stripPiece('c-utc', a, 'start (UTC)', `średnia ${fmtClock(s.startMean)}`, s.startMean / 60, 1, ['srednia-start']),
      ...stripPiece('c-utc1', b, `start (UTC+${fmtInt(TZ_SHIFT)})`, `średnia ${fmtClock(s.startMean + TZ_SHIFT * 60)}`, s.startMean / 60 + TZ_SHIFT, 1, ['srednia-start']),
      { kind: 'lines', id: 'c-strzalki', series: arrows },
      {
        kind: 'labels',
        id: 'c-iloraz',
        items: [
          lab('il-t', LEFT, -1.3 + 0.33, 'iloraz godzin', { style: 'normal' }),
          lab('il-w', LEFT, -1.3 - 0.33, 'zależy od zera'),
          lab('il-1', -3.6, -1.3 + 0.33, `UTC: ${fmtInt(HOUR_B)} / ${fmtInt(HOUR_A)} = ${fmtNum(ratioA, 2)}`, { style: 'normal' }),
          lab('il-2', -3.6, -1.3 - 0.33, `UTC+${fmtInt(TZ_SHIFT)}: ${fmtInt(HOUR_B + TZ_SHIFT)} / ${fmtInt(HOUR_A + TZ_SHIFT)} ≈ ${fmtNum(ratioB, 2)}`, { style: 'normal', color: 'accent' }),
        ],
      },
    ],
  };
}

export const MAP: MapFrame = { cx: -4.6, cy: 1.8, s: 0.37 };

function positionPiece(t: Table): Piece {
  const s = stats(t);
  const pts: BlockItem[] = t.posT.map((p, i) => ({ key: `pk-${i}`, pos: onMap(MAP, p[0] / 10, p[2] / 10, 0.2), size: 0.3, color: 'blue', tags: ['koniec'], info: `sesja ${fmtInt(i + 1)}: ${fmtPosT(p)}` }));
  pts.push({ key: 'srednia', pos: onMap(MAP, s.pos[0] / 10, s.pos[2] / 10, 0.3), size: 0.46, color: 'accent', tags: ['srednia-poz'], info: `średnia pozycja ${fmtMeanPos(s.pos)}` });
  const cross = (key: string, x: number, z: number): LineSeries[] => {
    const c = onMap(MAP, x, z, 0.25);
    return [
      { key: `${key}-a`, points: [[c[0] - 0.3, c[1], 0.25], [c[0] + 0.3, c[1], 0.25]], color: 'ink', width: 2 },
      { key: `${key}-b`, points: [[c[0], c[1] - 0.3, 0.25], [c[0], c[1] + 0.3, 0.25]], color: 'ink', width: 2 },
    ];
  };
  const newMean = s.pos.map((v, k) => v - ORIGIN_SHIFT[k] * 10) as Vec3;
  const where = positionWhere(t);
  const o0 = onMap(MAP, 0, 0);
  const o1 = onMap(MAP, ORIGIN_SHIFT[0], ORIGIN_SHIFT[2]);
  const R = 0.6;
  return {
    actors: [
      ...mapActors('mapa', MAP),
      { kind: 'blocks', id: 'pk-punkty', shape: 'sphere', items: pts },
      { kind: 'lines', id: 'pk-krzyze', series: [...cross('o0', 0, 0), ...cross('o1', ORIGIN_SHIFT[0], ORIGIN_SHIFT[2])] },
      {
        kind: 'labels',
        id: 'pk-podpisy',
        items: [
          lab('o0', o0[0] + 0.35, o0[1] - 0.35, '0', { style: 'normal' }),
          lab('o1', o1[0] + 0.35, o1[1] - 0.35, 'nowe 0', { style: 'normal' }),
          lab('pk-l1', R, 5.2, '● koniec sesji', { style: 'normal', color: 'blue' }),
          lab('pk-l2', R, 4.5, '● średnia pozycja', { style: 'normal', color: 'accent', tags: ['srednia-poz'] }),
          lab('pk-l3', R, 3.8, '+ początek układu: stary 0 i nowe 0', { style: 'normal' }),
          lab('pk-m1', R, 2.6, `średnia pozycja = ${fmtMeanPos(s.pos)}`, { style: 'normal', tags: ['srednia-poz'] }),
          lab('pk-m2', R, 1.9, `w nowym układzie = ${fmtMeanPos(newMean)}`, { style: 'normal' }),
          lab('pk-m3', R, 0.8, where.zone === null ? 'średnia wypada poza strefami' : `średnia wypada w strefie ${where.zone}`, { style: 'normal', color: 'accent' }),
          lab('pk-m4', R, 0.1, `sesji, które skończyły się w tym miejscu: ${fmtInt(where.endedThere)}`),
        ],
      },
    ],
  };
}

/** Średnia pozycja (dziesiąte części metra) z dwoma miejscami — tak jak we wzorach. */
const fmtMeanPos = (p: Vec3): string => `(${p.map((v) => fmtNum(v / 10, 2)).join('; ')})`;

/** Gdzie wypada średnia pozycja: nazwa strefy (albo null) i ile sesji skończyło się w tej strefie. */
export function positionWhere(t: Table): { zone: string | null; endedThere: number } {
  const m = meanPosT(t.posT).map((v) => v / 10) as Vec3;
  const z = zoneAt(m);
  if (!z) return { zone: null, endedThere: 0 };
  return { zone: z.name, endedThere: t.posT.filter((p) => zoneAt([p[0] / 10, p[1] / 10, p[2] / 10])?.id === z.id).length };
}

/** Dopisek do rozjazdu zwykłej średniej i średniej strzałek (stopnie, 0…180). */
export function gapComment(gap: number): string {
  if (gap > GAP_OPPOSITE) return ', czyli wskazuje prawie odwrotnie niż strzałki';
  if (gap > GAP_OTHER) return ', czyli wskazuje zupełnie inny kierunek niż strzałki';
  return '';
}

const DIALS = { r: 2.5, a: [-5.4, 2.3] as [number, number], b: [5.6, 2.3] as [number, number] };

function dialPiece(t: Table): Piece {
  const s = stats(t);
  const back = backFromRot(s.rot);
  const lines: LineSeries[] = [dialCircle('tarcza-a', DIALS.a, DIALS.r), dialCircle('tarcza-b', DIALS.b, DIALS.r)];
  const labels: LabelItem[] = [];
  for (const [side, c, zero] of [['a', DIALS.a, 0], ['b', DIALS.b, ROT]] as Array<[string, [number, number], number]>) {
    t.yaw.forEach((y, i) => lines.push(arrow(`${side}-k${i}`, c, DIALS.r * 0.82, y, 'blue', 1.6, ['kierunki'])));
    [0, 90, 180, 270].forEach((v) => {
      const p = onDial(c, DIALS.r + 0.5, v - zero);
      labels.push({ key: `${side}-tick-${v}`, pos: [p[0], p[1], 0.3], text: `${fmtInt(v)}°`, style: 'muted' });
    });
    if (s.arrows.deg !== null) lines.push(arrow(`${side}-strzalki`, c, DIALS.r * 0.95, s.arrows.deg, 'accent', 4, ['srednia-strzalek']));
  }
  lines.push(arrow('a-zwykla', DIALS.a, DIALS.r, s.yaw, 'orange', 3, ['zwykla-srednia'], true));
  lines.push(arrow('b-zwykla', DIALS.b, DIALS.r, back, 'orange', 3, ['zwykla-srednia-obrot'], true));
  const arrowsText = s.arrows.deg === null ? 'średnia strzałek: brak (znoszą się)' : `średnia strzałek: ${deg(s.arrows.deg, 0)}`;
  labels.push(
    { key: 'a-l1', pos: [DIALS.a[0], -1.35, 0.3], text: `zwykła średnia: ${deg(s.yaw)}`, style: 'normal', color: 'orange', tags: ['zwykla-srednia'] },
    { key: 'a-l2', pos: [DIALS.a[0], -2.0, 0.3], text: arrowsText, style: 'normal', color: 'accent', tags: ['srednia-strzalek'] },
    { key: 'b-l1', pos: [DIALS.b[0], -1.35, 0.3], text: `po obrocie zera: ${deg(s.rot)} = ${deg(back)} w starym zapisie`, style: 'muted', color: 'orange', tags: ['zwykla-srednia-obrot'] },
    { key: 'b-l2', pos: [DIALS.b[0], -2.0, 0.3], text: arrowsText, style: 'normal', color: 'accent', tags: ['srednia-strzalek'] },
  );
  return {
    actors: [
      { kind: 'lines', id: 'k-linie', series: lines },
      { kind: 'labels', id: 'k-podpisy', items: labels },
    ],
  };
}

function rulesTable(placement: 'full' | 'corner'): OverlaySpec {
  return {
    kind: 'table',
    id: 'karta',
    title: 'Karta dozwolonych działań (✓ wolno, ✗ nie, uwaga — wolno z zastrzeżeniem)',
    placement,
    columns: [...OPS],
    rows: KINDS.map((k) => ({ header: KIND_NAME[k], cells: RULES[k].map((r) => ({ text: r.short, tag: `rodzaj-${k}`, strong: r.mark === 'tak' })) })),
  };
}

/** Raport z pytania z ocenami. */
export function reportRows(t: Table): Array<{ col: ColId; text: string; value: number; verdict: string }> {
  const s = stats(t);
  return [
    { col: 'czas_klatki_ms', text: `${fmtNum(s.frame, 2)} ms`, value: s.frame, verdict: 'sens: typowy czas klatki' },
    { col: 'liczba_przyciec', text: fmtNum(s.stut, 2), value: s.stut, verdict: `sens: ${fmtCount(s.stutSum, 'przycięcie', 'przycięcia', 'przycięć')} na ${sesji(s.n)}` },
    { col: 'awaria', text: fmtNum(s.crash, 2), value: s.crash, verdict: `sens: ${fmtPct(s.crash)} sesji z awarią` },
    { col: 'strefa_startu', text: fmtNum(s.zone.stacja, 2), value: s.zone.stacja, verdict: 'artefakt numeracji stref' },
    { col: 'klasa_sprzetu', text: fmtNum(s.hw, 2), value: s.hw, verdict: 'uwaga: zależy od kodów' },
    { col: 'kierunek_patrzenia_deg', text: deg(s.yaw), value: s.yaw, verdict: 'artefakt: kąty leżą na kole' },
  ];
}

function reportTable(t: Table): OverlaySpec {
  return {
    kind: 'table',
    id: 'raport',
    title: 'Raport z pytania — ocena',
    placement: 'full',
    columns: ['AVG()', 'ocena'],
    rows: reportRows(t).map((r) => ({ header: r.col, cells: [{ text: r.text, tag: `kol-${r.col}` }, { text: r.verdict, strong: r.verdict.startsWith('sens') }] })),
  };
}

// ───────────────────────────── obraz ─────────────────────────────

const ACTIVE: Partial<Record<Phase, ColId[]>> = {
  liczby: ['czas_klatki_ms', 'liczba_przyciec'],
  taknie: ['awaria', 'powrot'],
  kategoria: ['strefa_startu'],
  porzadek: ['klasa_sprzetu', 'build'],
  czas: ['czas_startu'],
  pozycja: ['pozycja_konca'],
  kierunek: ['kierunek_patrzenia_deg'],
};

const CAPTION: Record<Phase, string> = {
  pytanie: 'Tabela sesje: wiersze to kolumny tabeli, kolumny — pierwsze sesje; ostatnia kolumna to AVG() z całej tabeli.',
  kartoteka: 'Na górze karty kolumn, na dole szafka z szufladami rodzajów (jeszcze wygaszone). Na środku raport z AVG() każdej kolumny.',
  liczby: 'Klocek to jedna sesja, kreska — średnia. Oś sekund stoi pod osią milisekund: klocki są w tych samych miejscach.',
  taknie: 'Pomarańczowe pola to „tak”, niebieskie — „nie”. Środkowy rząd: ta sama awaria zapisana odwrotnie.',
  kategoria: 'Trzy numeracje tych samych stref. Klocki to te same sesje; kreska to średnia numerów.',
  porzadek: 'Na osi kody klas (suwak zmienia kod klasy mocny). Niżej sesje ustawione od najsłabszej; wyróżnione pola to środek szeregu.',
  czas: 'Starty sesji w UTC i w UTC+1: każdy klocek przesuwa się o tyle samo.',
  pozycja: 'Rzut Stacji z góry, północ na górze. Kropki to końce sesji, większa kropka to średnia pozycja.',
  kierunek: 'Z lewej zero na północy, z prawej zero obrócone. Cienkie strzałki: kierunki patrzenia; przerywana: zwykła średnia liczb; gruba: średnia strzałek.',
  karta: 'Karta dozwolonych działań i ocena raportu z pytania.',
};

function workshop(s: State): Piece {
  switch (s.phase) {
    case 'pytanie':
    case 'karta':
      return { actors: [] };
    case 'kartoteka':
      return reportPiece(s.t);
    case 'liczby':
      return numbersPiece(s.t);
    case 'taknie':
      return yesNoPiece(s.t);
    case 'kategoria':
      return zonesPiece(s.t);
    case 'porzadek':
      return classPiece(s.t, s.strong);
    case 'czas':
      return timePiece(s.t);
    case 'pozycja':
      return positionPiece(s.t);
    case 'kierunek':
      return dialPiece(s.t);
  }
}

function frameActors(s: State): ActorSpec[] {
  if (s.phase === 'pytanie') return [];
  const filed = kindsDone(s.phase);
  const active = ACTIVE[s.phase] ?? [];
  return [...cardActors(cardTexts(s.t), filed, active), ...drawerActors(filed, STEP_KINDS[s.phase as StepId] ?? [])];
}

function view(s: State): SceneSpec {
  const spec: SceneSpec = { camera: CAM, actors: [...frameActors(s), ...workshop(s).actors], caption: CAPTION[s.phase] };
  if (s.phase === 'pytanie') spec.overlays = [sessionTable(s.t)];
  if (s.phase === 'karta') spec.overlays = [rulesTable('full'), reportTable(s.t)];
  return spec;
}

// ───────────────────────────── animacja kroku 4 ─────────────────────────────

/** Zgasza wszystkie elementy aktora (do znikania pracowni poprzedniego kroku). */
function fade(a: ActorSpec, k: number): ActorSpec {
  switch (a.kind) {
    case 'blocks':
      return { ...a, items: a.items.map((b) => ({ ...b, opacity: (b.opacity ?? 1) * k })) };
    case 'labels':
      return { ...a, items: a.items.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * k })) };
    case 'lines':
      return { ...a, series: a.series.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * k })) };
    case 'axis':
    case 'plane':
      return { ...a, opacity: (a.opacity ?? 1) * k };
  }
}

/** Numeracje pokazują się po kolei; klocki każdej nowej numeracji zjeżdżają z poprzedniego paska. */
function zonesFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  void env;
  const old = workshop(prev).actors.map((a) => fade(a, 1 - phaseOf(t, 0, 0.15)));
  const stage = [phaseOf(t, 0.05, 0.3), phaseOf(t, 0.35, 0.62), phaseOf(t, 0.68, 0.95)];
  const pieces: ActorSpec[] = [];
  let from: BlockItem[] | undefined;
  NUMBERINGS.forEach((nb, k) => {
    const p = stage[k];
    const piece = zonePiece(next.t, nb, p, k === 0 ? undefined : from, p);
    pieces.push(...piece);
    from = stripBlocks(zoneStrip(next.t, nb)).blocks;
  });
  return { camera: CAM, actors: [...frameActors(next), ...old, ...pieces], caption: 'Te same sesje, kolejne numeracje stref.' };
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const nTerm = (n: number): FormulaTerm => term('liczba sesji', n, fmtInt(n));

function meanFormula(result: string, sumLabel: string, sum: number, sumText: string, n: number, mean: number, digits: number, tag?: string): LiveFormula {
  return { result: term(result, mean, fmtNum(mean, digits), tag), expr: [term(sumLabel, sum, sumText, tag), '/', nTerm(n)] };
}

/** „4 × 1 + 2 × 2 + …" — rozpisana suma numerów stref (najliczniejsze strefy najpierw). */
function zoneSumText(t: Table, nb: Numbering): string {
  const parts = ZONES.map((_, z) => ({ z, c: countOf(t.zone, z) }))
    .filter((q) => q.c > 0)
    .sort((a, b) => b.c - a.c || ZONE_CODES[nb][a.z] - ZONE_CODES[nb][b.z]);
  return `${parts.map((q) => `${fmtInt(q.c)} × ${fmtInt(ZONE_CODES[nb][q.z])}`).join(' + ')} = ${fmtInt(total(zoneCodes(t, nb)))}`;
}

// ───────────────────────────── predykcja (krok 4) ─────────────────────────────

const predictZone: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ZONE,
  title: 'co mówi średnia numerów stref',
  prompt:
    'Kolumna `strefa_startu` zapisuje strefy numerami. Raport z pytania podaje jej średnią — liczbę gdzieś między najmniejszym a największym numerem strefy. **Co ta średnia mówi o sesjach?**',
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'Typowa sesja startuje w strefie, której numer leży najbliżej średniej.' },
      { id: 'b', text: 'Nic — numery stref to nazwy, a nie wielkości.' },
      { id: 'c', text: 'Połowa sesji startuje w strefach o numerach nie większych niż średnia.' },
    ],
  },
  hints: [
    'Zapytaj, kto wybrał numery stref i czy mógł je wybrać inaczej.',
    'Ponumeruj strefy alfabetycznie. Czy sesje się zmieniły? A ich średnia?',
    'Średnia numerów zależy od tego, jak rozdano numery. Jeśli inna, równie poprawna numeracja daje inną średnią, to średnia nie opisuje sesji.',
  ],
  explanation: 'Numer strefy to etykieta. Zmiana numeracji nie zmienia ani jednej sesji, a zmienia średnią — więc średnia opisuje numerację, nie dane.',
  reveal(answer, state) {
    const s = state as State;
    const st = stats(s.t);
    const jumps = NUMBERINGS.map((nb) => fmtNum(st.zone[nb], 2)).join(' → ');
    const near = NUMBERINGS.map((nb) => nearestText(st.zone[nb], nb)).join(', ');
    const hit = answer === 'b';
    return {
      truthText: 'nic — średnia zależy od numeracji',
      verdict: hit ? 'trafione' : 'daleko',
      comment: hit
        ? `Tak. Trzy równie poprawne numeracje dają trzy średnie: ${jumps}, a najbliższa strefa to kolejno: ${near}.`
        : `Średnia zmienia się razem z numeracją: ${jumps}, a „najbliższa strefa” to kolejno: ${near}. Sesje są przez cały czas te same. Dlatego średnia numerów niczego o nich nie mówi.`,
    };
  },
  samples: { correct: 'b', wrong: 'a' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'kartoteka',
    title: 'Kartoteka kolumn',
    what: (s) =>
      `Rozkładamy tabelę \`sesje\` na karty: jedna karta to jedna kolumna, z nazwą i pierwszymi wartościami. Każda kolumna ma jakąś wartość w każdym z ${fmtInt(s.t.zone.length)} wierszy — taką kolumnę nazywamy [[zmienna|zmienną]] (variable). Pod kartami stoi szafka z ${fmtInt(KINDS.length)} szufladami: tyle rodzajów zmiennych rozpoznamy. Na środku leży raport z pytania: \`AVG()\` każdej kolumny.`,
    why: () =>
      'Zanim cokolwiek policzysz, trzeba wiedzieć, czym jest liczba w kolumnie: pomiarem, licznikiem, etykietą czy kątem. Ten sam `AVG()` raz daje sens, raz bzdurę, a przy kolumnie z tekstem albo czasem w ogóle odmawia. W kolejnych krokach karty trafiają do szuflad, a każda szuflada dostaje swój wiersz karty dozwolonych działań.',
    apply: (s) => ({ ...s, phase: 'kartoteka' }),
  },
  {
    id: 'liczby',
    title: 'Liczby: ciągła i zliczenie',
    what: (s) => {
      const st = stats(s.t);
      const frac = !Number.isInteger(st.stut) ? ` Żadna sesja nie ma ${przyciec(st.stut)}, a średnia i tak ma sens: ${fmtCount(st.stutSum, 'przycięcie', 'przycięcia', 'przycięć')} na ${sesji(st.n)}.` : '';
      return `Do szuflad trafiają \`czas_klatki_ms\` — [[zmienna ciągła]] (continuous), czyli pomiar, który może przyjąć dowolną wartość z przedziału — i \`liczba_przyciec\` — [[zliczenie]] (count), liczba całkowita mówiąca, ile razy coś się zdarzyło. Średni czas klatki wynosi ${fmtNum(st.frame, 2)} ms.\n\nPod osią milisekund ta sama kolumna zapisana w sekundach: ${fmtNum(st.frame, 2)} ms = ${fmtNum(st.frame / 1000, 5)} s. To pierwszy **[[sprawdzian przekodowania]]** (invariance check): zapisujemy kolumnę inaczej, ale równie poprawnie, i patrzymy, czy wynik działania zmienia znaczenie. Tu nie zmienia: klatka ${krotnie(2, 0)} dłuższa zostaje ${krotnie(2, 0)} dłuższa w obu zapisach.${frac}`;
    },
    why: () =>
      `To wzorzec „wszystko wolno”: porównać, uporządkować, odjąć, podzielić i uśrednić. Z nim porównamy resztę kolumn. Przy zliczeniu uważaj na długość sesji: dłuższa sesja ma więcej okazji do przycięcia, więc porównuje się raczej tempo (przycięcia na minutę) — to rozwija lekcja 1.12. Najczęstszej wartości czasu klatki nie odczytasz wprost: przy pomiarach z miejscem po przecinku każda wartość zdarza się zwykle raz, więc trzeba je najpierw zebrać w koszyki (lekcja 0.4).`,
    formulas: (s) => {
      const st = stats(s.t);
      return [
        meanFormula('średni czas klatki (ms)', 'suma czasów klatki', st.frameSum, fmtNum(st.frameSum, 1), st.n, st.frame, 2, 'czas-klatki'),
        { result: term('średni czas klatki (s)', st.frame / 1000, fmtNum(st.frame / 1000, 5), 'czas-klatki'), expr: [term('średni czas klatki (ms)', st.frame, fmtNum(st.frame, 2), 'czas-klatki'), '/', term('milisekund w sekundzie', 1000, fmtInt(1000))] },
        meanFormula('średnia liczba przycięć', 'suma przycięć', st.stutSum, fmtInt(st.stutSum), st.n, st.stut, 1, 'przyciecia'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'liczby' }),
  },
  {
    id: 'taknie',
    title: 'Tak/nie: średnia to odsetek',
    what: (s) => {
      const st = stats(s.t);
      return `Do szuflady trafiają \`awaria\` i \`powrot\`. Każda ma dwie wartości: 1 znaczy „tak”, 0 — „nie”. To [[zmienna tak/nie]] (binary). Sesje z „tak” świecą na pomarańczowo. Średnia z kolumny \`awaria\` to liczba jedynek podzielona przez liczbę sesji: ${fmtInt(st.crashN)} / ${fmtInt(st.n)} = ${fmtNum(st.crash, 2)}, czyli ${fmtPct(st.crash)} sesji z awarią. Taka liczba ma nazwę: [[odsetek]] (proportion).\n\nSprawdzian przekodowania: środkowy rząd to ta sama kolumna zapisana odwrotnie (tak = 0). Średnia wynosi ${fmtNum(1 - st.crash, 2)} — to samo zdanie od drugiej strony: ${fmtPct(1 - st.crash)} sesji bez awarii. Znaczenie zostaje.`;
    },
    why: () =>
      'Odsetek jest średnią z zer i jedynek, więc w kompendium będziemy go liczyć tymi samymi narzędziami co średnie. Kolejność i różnica nie mają tu sensu: „tak” nie jest większe od „nie”, jest inne — numery 1 i 0 to tylko wygodny zapis. Następny krok pokaże kolumnę, w której numery też są zapisem, ale średnia przestaje cokolwiek znaczyć.',
    formulas: (s) => {
      const st = stats(s.t);
      return [
        meanFormula('średnia z kolumny awaria', 'liczba jedynek', st.crashN, fmtInt(st.crashN), st.n, st.crash, 2, 'awaria'),
        meanFormula('średnia przy zapisie tak = 0', 'liczba sesji bez awarii', st.n - st.crashN, fmtInt(st.n - st.crashN), st.n, 1 - st.crash, 2, 'awaria-odwrotnie'),
        meanFormula('średnia z kolumny powrot', 'liczba jedynek', st.retN, fmtInt(st.retN), st.n, st.ret, 2, 'powrot'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'taknie' }),
  },
  {
    id: 'kategoria',
    title: 'Kategoria: numery to etykiety',
    what: (s) => {
      const st = stats(s.t);
      const list = ZONES.map((z, k) => `${z.name} ${fmtInt(ZONE_CODES.stacja[k])}`).join(', ');
      const near = NUMBERINGS.map((nb) => nearestText(st.zone[nb], nb));
      const nearSentence = new Set(near).size > 1 ? `„Najbliższa strefa” zmienia się: ${near.join(', ')}.` : `Tym razem „najbliższa strefa” wychodzi ta sama (${near[0]}), ale to przypadek — inne numery dałyby inną.`;
      return `Do szuflady trafia \`strefa_startu\`. Numery stref to kolejność z opisu Stacji: ${list}. Na górnej osi stoją sesje według numeru strefy startu. Potem numerujemy strefy inaczej, równie poprawnie: alfabetycznie i według wielkości. Dane się nie zmieniają, a średnia numerów skacze: ${NUMBERINGS.map((nb) => fmtNum(st.zone[nb], 2)).join(' → ')}. ${nearSentence}\n\nCo się nie zmienia: liczby sesji w każdej strefie i [[dominanta]] (mode), czyli wartość, która występuje najczęściej — ${zoneModeText(s.t)}. Taka kolumna to [[zmienna kategoryczna]] (categorical, nominal): nazwy grup bez kolejności, nawet gdy zapisano je numerami.`;
    },
    why: () =>
      'Każda numeracja jest równie poprawna, a każda daje inną średnią — więc średnia mówi o numeracji, nie o sesjach. To jest cały sprawdzian przekodowania: zapisz kolumnę inaczej, równie poprawnie; jeśli wynik działania zmienia znaczenie, działanie jest niedozwolone. Przy kategorii przeżywają tylko „równe?” i najczęstsza wartość. Od teraz każde działanie przepuszczamy przez ten test.',
    formulas: (s) => {
      const st = stats(s.t);
      return NUMBERINGS.map((nb) => ({
        ...meanFormula(`średnia numerów (${NB_NAME[nb]})`, 'suma numerów', st.zoneSum[nb], fmtInt(st.zoneSum[nb]), st.n, st.zone[nb], 2, `numeracja-${nb}`),
        note: `suma numerów: ${zoneSumText(s.t, nb)}. Najbliżej średniej: ${nearestText(st.zone[nb], nb)}.`,
      }));
    },
    predict: predictZone,
    apply: (s) => ({ ...s, phase: 'kategoria' }),
    animate: { duration: 6, frame: zonesFrame, lead: 'Te same sesje, te same strefy — zmieniamy tylko numerację stref. Patrz na kreskę średniej.' },
  },
  {
    id: 'porzadek',
    title: 'Kolejność bez odległości',
    what: (s) => {
      const st = stats(s.t, s.strong);
      const lo = stats(s.t, STRONG_SLIDER.min).hw;
      const hi = stats(s.t, STRONG_SLIDER.max).hw;
      const strongN = st.hwCount[2];
      const move =
        strongN > 0
          ? `Średnia kodów zależy od tego kodu: przy ${fmtInt(STRONG_SLIDER.min)} wynosi ${fmtNum(lo, 2)}, przy ${fmtInt(STRONG_SLIDER.max)} — ${fmtNum(hi, 2)}; teraz ${fmtNum(st.hw, 2)}.`
          : `W tych ${fmtInt(st.n)} sesjach nie ma klasy „mocny”, więc tym razem średnia stoi w miejscu (${fmtNum(st.hw, 2)}) — przy innych sesjach by skakała.`;
      return `Do szuflady trafiają \`klasa_sprzetu\` (${CLASS_NAMES.join(' < ')}) i \`build\`. Klasy zapisano kodami ${CLASS_CODES.map(fmtInt).join(', ')}. Suwak zmienia kod klasy „mocny” od ${fmtInt(STRONG_SLIDER.min)} do ${fmtInt(STRONG_SLIDER.max)}; teraz ${fmtInt(s.strong)}. ${move} Klasa środkowa — gdy ustawisz sesje od najsłabszej do najmocniejszej — przy każdym kodzie to ${middleText(s.t.hw)}.\n\nTaka kolumna to [[zmienna porządkowa]] (ordinal): grupy z kolejnością, ale bez znanych odstępów. Przy \`build\` uwaga na napisy: tekst „${BUILD_TEXT.newer}” sortuje się przed „${BUILD_TEXT.older}”, bo porównanie idzie znak po znaku. Kolejność wersji bierz z daty wydania, nie z napisu.`;
    },
    why: () =>
      'Kolejność wolno porównywać i wolno brać wartość środkową — obie przeżywają każdą zmianę kodów, która zachowuje kolejność. Średnia zakłada, że krok „słaby → średni” jest taki sam jak „średni → mocny”, a tego dane nie mówią. Oceny w ankietach, jakość grafiki, klasy sprzętu: w telemetrii to częste kolumny i najczęściej źle uśredniane. Zamiast średniej podaj, ile sesji jest w każdej klasie, albo klasę środkową (więcej o wartości środkowej w lekcji 1.2).',
    formulas: (s) => {
      const st = stats(s.t, s.strong);
      const codes = classCodes(s.strong);
      const expr: FormulaToken[] = ['('];
      CLASS_NAMES.forEach((name, k) => {
        if (k > 0) expr.push('+');
        expr.push(term(`liczba sesji: ${name}`, st.hwCount[k], fmtInt(st.hwCount[k]), `klasa-${k}`), '×', term(`kod: ${name}`, codes[k], fmtInt(codes[k])));
      });
      expr.push(')', '/', nTerm(st.n));
      return [{ result: term('średnia kodów klas', st.hw, fmtNum(st.hw, 2), 'srednia-kodow'), expr, note: `Klasa środkowa: ${middleText(s.t.hw)} — przy każdym kodzie ta sama.` }];
    },
    controls: ['strong'],
    apply: (s, env) => ({ ...s, phase: 'porzadek', strong: strongOf(env) }),
  },
  {
    id: 'czas',
    title: 'Czas: różnice tak, ilorazy nie',
    what: (s) => {
      const st = stats(s.t);
      const a = s.t.start[0];
      const b = a + s.t.minutes[0];
      return `Do szuflady trafia \`czas_startu\` — [[znacznik czasu]] (timestamp): chwila na osi czasu, której zero (strefa czasowa, początek liczenia) jest umowne. Wszystkie starty są z jednego dnia, zapisane w UTC. Różnica dwóch znaczników to czas trwania: sesja 1 zaczęła się o ${fmtClock(a)}, skończyła o ${fmtClock(b)}, trwała ${fmtCount(b - a, 'minutę', 'minuty', 'minut')}.\n\nSprawdzian: przechodzimy na UTC+${fmtInt(TZ_SHIFT)}. Wszystkie starty przesuwają się o tyle samo (dolna oś), więc różnice zostają. Iloraz nie: „start o ${fmtInt(HOUR_B)}:00 jest ${krotnie(HOUR_B / HOUR_A)} późniejszy niż o ${fmtInt(HOUR_A)}:00” (${fmtInt(HOUR_B)} / ${fmtInt(HOUR_A)} = ${fmtNum(HOUR_B / HOUR_A, 2)}) po zmianie strefy daje ${fmtInt(HOUR_B + TZ_SHIFT)} / ${fmtInt(HOUR_A + TZ_SHIFT)} ≈ ${fmtNum((HOUR_B + TZ_SHIFT) / (HOUR_A + TZ_SHIFT), 2)}. Średnia chwila startu przesuwa się razem z zapisem (${fmtClock(st.startMean)} → ${fmtClock(st.startMean + TZ_SHIFT * 60)}) — wolno ją liczyć, choć rzadko się przydaje.`;
    },
    why: () =>
      'Czas trwania (koniec − start) jest już zmienną ciągłą — wolno z nim wszystko. Każda analiza przed/po zaczyna się od działań na znacznikach czasu: odejmujemy, porządkujemy, wybieramy przedział. Nie dzielimy znaczników i nie dodajemy ich do siebie, bo wynik zależy od wyboru zera. Najczęstszej chwili też nie ma: dwa starty co do sekundy prawie się nie zdarzają.',
    formulas: (s) => {
      const a = s.t.start[0];
      const b = a + s.t.minutes[0];
      return [
        { result: term('czas trwania sesji 1 (minuty)', b - a, fmtInt(b - a)), expr: [term('koniec', b, fmtClock(b)), '−', term('start', a, fmtClock(a))] },
        { result: term('iloraz godzin w UTC', HOUR_B / HOUR_A, fmtNum(HOUR_B / HOUR_A, 2)), expr: [term('późniejsza godzina', HOUR_B, fmtInt(HOUR_B)), '/', term('wcześniejsza godzina', HOUR_A, fmtInt(HOUR_A))] },
        {
          result: term(`iloraz godzin w UTC+${fmtInt(TZ_SHIFT)}`, (HOUR_B + TZ_SHIFT) / (HOUR_A + TZ_SHIFT), fmtNum((HOUR_B + TZ_SHIFT) / (HOUR_A + TZ_SHIFT), 2)),
          expr: [term('późniejsza godzina', HOUR_B + TZ_SHIFT, fmtInt(HOUR_B + TZ_SHIFT)), '/', term('wcześniejsza godzina', HOUR_A + TZ_SHIFT, fmtInt(HOUR_A + TZ_SHIFT))],
          note: 'Te same dwie chwile, inny iloraz — więc iloraz znaczników nic nie znaczy.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'czas' }),
  },
  {
    id: 'pozycja',
    title: 'Pozycja 3D: średnia z ostrzeżeniem',
    what: (s) => {
      const st = stats(s.t);
      const w = positionWhere(s.t);
      const place =
        w.zone === null
          ? 'poza wszystkimi strefami — tam, gdzie żadna sesja nie mogła się skończyć'
          : w.endedThere === 0
            ? `w strefie ${w.zone}, w której nie skończyła się żadna z tych sesji`
            : `w strefie ${w.zone}; ${plural(w.endedThere, 'skończyła', 'skończyły', 'skończyło')} się tam ${fmtCount(w.endedThere, 'sesja', 'sesje', 'sesji')}, ale sama średnia to punkt, w którym nikt nie musiał stać`;
      return `Do szuflady trafia \`pozycja_konca\`: trzy liczby (x, y, z) mówiące, gdzie sesja się skończyła; y to wysokość podłogi. Na rzucie Stacji z góry każda kropka to koniec jednej sesji. Średnia pozycja to trzy osobne średnie: (średnia z x, średnia z y, średnia z z) = ${fmtMeanPos(st.pos)}. Wypada ${place}.\n\nSprawdzian: przesuwamy początek układu współrzędnych do punktu ${fmtPosT(ORIGIN_SHIFT.map((v) => v * 10) as Vec3)}. Wszystkie punkty i średnia przesuwają się o to samo, więc średnia wskazuje to samo miejsce na podłodze. Odległość dwóch punktów też się nie zmienia.`;
    },
    why: () =>
      'Pozycja to trzy liczby, które mają sens tylko razem. „Większej” pozycji nie ma, więc kolejność odpada. Średnia pozycja to poprawny rachunek, ale może wypaść tam, gdzie nikt nie stał — o tym pułapka 3. Jak opisać chmurę punktów lepiej niż jednym punktem, pokazuje lekcja 1.15.',
    formulas: (s) => {
      const st = stats(s.t);
      const n = st.n;
      const sums = [0, 1, 2].map((k) => total(s.t.posT.map((p) => p[k])) / 10);
      const out: LiveFormula[] = ['x', 'y', 'z'].map((axis, k) => meanFormula(`średnia z ${axis}`, `suma ${axis}`, sums[k], fmtNum(sums[k], 1), n, st.pos[k] / 10, 2, 'srednia-poz'));
      const newX = st.pos[0] / 10 - ORIGIN_SHIFT[0];
      out.push({
        result: term('średnia z x w nowym układzie', newX, fmtNum(newX, 2)),
        expr: [term('średnia z x', st.pos[0] / 10, fmtNum(st.pos[0] / 10, 2), 'srednia-poz'), '−', term('x nowego początku', ORIGIN_SHIFT[0], fmtNum(ORIGIN_SHIFT[0]))],
        note: 'Każdy punkt przesuwa się o to samo, więc średnia też — wskazuje to samo miejsce.',
      });
      return out;
    },
    apply: (s) => ({ ...s, phase: 'pozycja' }),
  },
  {
    id: 'kierunek',
    title: 'Kierunek: koło, nie oś',
    what: (s) => {
      const st = stats(s.t);
      const back = backFromRot(st.rot);
      const am = st.arrows.deg;
      const gapText =
        am === null
          ? 'Strzałki się znoszą, więc kierunku średniego nie ma.'
          : `Średnia strzałek — dodaj strzałki jedna za drugą i odczytaj kierunek wypadkowej — wskazuje ${deg(am, 0)}. Zwykła średnia rozjeżdża się z nią o ${deg(angleGap(st.yaw, am), 0)}${gapComment(angleGap(st.yaw, am))}.`;
      const rotText =
        Math.abs(back - st.yaw) > 1e-9
          ? `Zwykła średnia nowych liczb to ${deg(st.rot)}, czyli w starym zapisie ${deg(back)} — inny kierunek niż ${deg(st.yaw)}, choć strzałki są te same.`
          : `Tym razem zwykła średnia wyszła ta sama (${deg(back)}), bo przy tym obrocie żaden kąt nie przeszedł przez zero — inny obrót by to zmienił.`;
      return `Do szuflady trafia \`kierunek_patrzenia_deg\`. Na lewej tarczy ${fmtCount(st.n, 'strzałka', 'strzałki', 'strzałek')} — kierunki patrzenia, 0° to północ. Zwykła średnia liczb wynosi ${deg(st.yaw)} (pomarańczowa przerywana strzałka). ${gapText}\n\nSprawdzian: na prawej tarczy te same kierunki, ale „zero” obrócone o ${deg(ROT, 0)}. ${rotText} Średnia strzałek nie drgnęła. To samo dzieje się z godziną doby: ${CLOCK_PAIR.map((h) => fmtClock(h * 60)).join(' i ')} dają zwykłą średnią ${fmtClock(((CLOCK_PAIR[0] + CLOCK_PAIR[1]) / 2) * 60)}, choć obie są blisko północy. Takie wartości to [[dane kołowe]] (circular data).`;
    },
    why: () =>
      `Kierunek patrzenia, kierunek ruchu i pora dnia to codzienne kolumny telemetrii 3D. Na kole po 359° wraca 0°, więc zwykła średnia zależy od tego, gdzie postawisz zero. Różnicę kątów wolno liczyć, ale po kole: od ${deg(GAP_PAIR[0], 0)} do ${deg(GAP_PAIR[1], 0)} jest ${deg(angleGap(GAP_PAIR[0], GAP_PAIR[1]), 0)}, nie ${deg(GAP_PAIR[0] - GAP_PAIR[1], 0)}. Kierunek średni bierz ze strzałek; metodę rozwija lekcja 12.9.`,
    formulas: (s) => {
      const st = stats(s.t);
      const back = backFromRot(st.rot);
      const backExpr: FormulaToken[] = [term('zwykła średnia po obrocie', st.rot, fmtNum(st.rot, 1), 'zwykla-srednia-obrot'), '−', term('obrót zera', ROT, fmtInt(ROT))];
      if (st.rot - ROT < 0) backExpr.push('+', term('pełny obrót', 360, fmtInt(360)));
      return [
        meanFormula('zwykła średnia kątów', 'suma kątów', st.yawSum, fmtInt(st.yawSum), st.n, st.yaw, 1, 'zwykla-srednia'),
        meanFormula('zwykła średnia po obrocie zera', 'suma kątów w nowym zapisie', st.rotSum, fmtInt(st.rotSum), st.n, st.rot, 1, 'zwykla-srednia-obrot'),
        { result: term('ta średnia w starym zapisie', back, fmtNum(back, 1), 'zwykla-srednia-obrot'), expr: backExpr, note: 'Dwie zwykłe średnie dla tych samych strzałek — działanie nie przeżywa sprawdzianu.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 'kierunek' }),
  },
  {
    id: 'karta',
    title: 'Karta dozwolonych działań — odpowiedź',
    what: () =>
      `Pełna karta dozwolonych działań: ${fmtCount(KINDS.length, 'rodzaj', 'rodzaje', 'rodzajów')} zmiennych, ${fmtCount(OPS.length, 'działanie', 'działania', 'działań')}. Pod nią raport z pytania z oceną każdej liczby. Zastrzeżenia z karty słowami: najczęstszą wartość pomiaru i kierunku odczytasz dopiero po zebraniu w koszyki; średnia kodów porządkowych zakłada równe odstępy; średnia chwila to punkt na osi czasu; średnia pozycja może wypaść poza strefy; różnicę kątów licz po kole.`,
    why: (s) => {
      const st = stats(s.t);
      return `Sens mają ${fmtNum(st.frame, 2)} ms, ${przyciec(st.stut, 2)} na sesję i ${fmtNum(st.crash, 2)} (= ${fmtPct(st.crash)} sesji z awarią). ${fmtNum(st.zone.stacja, 2)} (strefa) i ${deg(st.yaw)} (kierunek) to wyniki kodowania, nie danych. ${fmtNum(st.hw, 2)} (klasa) — tylko „uwaga”: zależy od kodów; lepiej podać, ile sesji jest w każdej klasie, albo klasę środkową (${middleText(s.t.hw)}). Kartę masz też w ściądze.`;
    },
    apply: (s) => ({ ...s, phase: 'karta' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 0.2: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (kryteria: tests/lessons/0.2.test.ts, „przebieg domyślny"). */
export const DEFAULT_SEED_0_2 = 5;

const lesson: Lesson<State> = {
  id: '0.2',
  title: 'Czy wolno to uśrednić?',
  part: 0,
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_0_2,
  question: (s) => {
    const st = stats(s.t);
    return `Tabela \`sesje\` ma ${fmtCount(COLUMNS.length, 'kolumnę', 'kolumny', 'kolumn')}. Ktoś puścił \`AVG()\` po każdej i wkleił wyniki do raportu: średni czas klatki ${fmtNum(st.frame, 2)} ms, średnio ${przyciec(st.stut, 2)}, średnia awaria ${fmtNum(st.crash, 2)}, średnia strefa startu ${fmtNum(st.zone.stacja, 2)}, średnia klasa sprzętu ${fmtNum(st.hw, 2)}, średni kierunek patrzenia ${deg(st.yaw)}. Które z tych liczb coś znaczą, a które są przypadkowym wynikiem tego, jak zakodowano kolumnę?`;
  },
  params: [
    {
      id: 'strong',
      label: 'Kod klasy „mocny”',
      help: `Kody klas słaby i średni zostają ${CLASS_CODES[0]} i ${CLASS_CODES[1]}. Każdy kod większy od ${CLASS_CODES[1]} zachowuje kolejność klas.`,
      kind: 'slider',
      default: CLASS_CODES[2],
      min: STRONG_SLIDER.min,
      max: STRONG_SLIDER.max,
      step: STRONG_SLIDER.step,
      format: (v) => fmtInt(v),
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
