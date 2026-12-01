/**
 * Lekcja 2.3 — budowa obrazu. Czyste funkcje: układ kwadratu → kawałki SceneSpec.
 *
 * Scena płaska, widok z góry (kamera ortograficzna nad podłogą, „góra" ekranu to −z):
 *   - kwadrat 50 × 40 płaskich klocków-sesji; pomarańczowy = przycięcie (pas z lewej), niebieski = bez przycięcia,
 *     lampka = błąd (prostokąt 8 × 20); część wspólna ma obwódkę w kolorze `accent`;
 *   - z prawej pionowy pasek: długość = pole liczonego zdarzenia (pełna wysokość kwadratu = 1),
 *     część pomarańczowa = sesje zdarzenia z przycięciem, niebieska = bez przycięcia;
 *   - podpisy: tytuł nad kwadratem, legenda pod nim, liczby przy szczycie paska.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { COLS, DAY, ERR_H, ERR_ROW0, ROWS, blockIndex, categoryOf, isClip, type Category, type Counts, type Layout } from './model';

// ───────────────────────────── odmiany ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const klockow = (n: number): string => fmtCount(n, 'klocek', 'klocki', 'klocków');
/** Szansa jako ułamek z dwoma miejscami („0,30”) — wszystkie szanse w lekcji są wielokrotnościami 0,01. */
export const sz = (x: number): string => fmtFixed(x, 2);

// ───────────────────────────── geometria ─────────────────────────────

/** Odstęp klocków i lewy górny róg kwadratu (x w prawo, z w dół ekranu). */
export const SQ = { pitch: 0.32, x0: -10.6, z0: -6.4 };
export const SQ_W = COLS * SQ.pitch;
export const SQ_H = ROWS * SQ.pitch;
export const SQ_CX = SQ.x0 + SQ_W / 2;
/** Pasek wyniku z prawej strony kwadratu. */
export const BAR = { x0: SQ.x0 + SQ_W + 0.6, w: 0.8 };
/** Podpisy przy pasku zaczynają się tu (kotwica z lewej). */
export const BAR_LABEL_X = BAR.x0 + BAR.w + 0.15;
/** Pasy podpisów (z). */
export const ROW = { title: SQ.z0 - 0.9, legend: SQ.z0 + SQ_H + 1.0 };

/** Kamery: kroki i piaskownica, pułapki, zadania (obszary 684×631, 667×450, 624×470). */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 30, 0], target: [0, 0, 0], viewHeight: 20, viewWidth: 22.5 };
export const CAM_TRAP: CameraSpec = { ...CAM, viewHeight: 15.5, viewWidth: 23 };
export const CAM_TASK: CameraSpec = { ...CAM, viewHeight: 16, viewWidth: 23 };

/** Najmniejsza średnica lampki: przy tysiącach wąskich klocków domyślna byłaby niewidoczna. */
export const GLOW_MIN = 0.2;

export const blockCenter = (col: number, row: number): Vec3 => [SQ.x0 + (col + 0.5) * SQ.pitch, 0.04, SQ.z0 + (row + 0.5) * SQ.pitch];
const BLOCK_SIZE: Vec3 = [SQ.pitch * 0.86, 0.08, SQ.pitch * 0.86];

// ───────────────────────────── zdarzenia i etykiety ─────────────────────────────

/** Zdarzenia, które scena umie wyróżnić (etykiety logiczne klocków i składników wzorów). */
export type EventTag = 'przyciecie' | 'blad' | 'oba' | 'lub' | 'zadne' | 'nie-przyciecie' | 'jedno';

export function inEvent(ev: EventTag, k: Category): boolean {
  switch (ev) {
    case 'przyciecie':
      return k === 'oba' || k === 'przyciecie';
    case 'blad':
      return k === 'oba' || k === 'blad';
    case 'oba':
      return k === 'oba';
    case 'lub':
      return k !== 'zadne';
    case 'zadne':
      return k === 'zadne';
    case 'nie-przyciecie':
      return k === 'blad' || k === 'zadne';
    case 'jedno':
      return k === 'przyciecie' || k === 'blad';
  }
}

const ALL_EVENTS: EventTag[] = ['przyciecie', 'blad', 'oba', 'lub', 'zadne', 'nie-przyciecie', 'jedno'];

/** Co już widać na klockach: nic (szare), samo przycięcie (kolory), przycięcie i błąd (kolory i lampki). */
export type Reveal = 'nic' | 'przyciecie' | 'oba';

export function tagsFor(k: Category, reveal: Reveal): string[] {
  if (reveal === 'nic') return ['sesje'];
  if (reveal === 'przyciecie') return ['sesje', k === 'oba' || k === 'przyciecie' ? 'przyciecie' : 'nie-przyciecie'];
  return ['sesje', ...ALL_EVENTS.filter((ev) => inEvent(ev, k))];
}

const CAT_TEXT: Record<Category, string> = {
  oba: 'przycięcie i błąd',
  przyciecie: 'przycięcie, bez błędu',
  blad: 'błąd, bez przycięcia',
  zadne: 'bez przycięcia i bez błędu',
};

export function infoText(k: Category, reveal: Reveal, session: number): string {
  const head = session >= 0 ? `sesja ${fmtInt(session + 1)}` : 'sesja';
  if (reveal === 'nic') return head;
  if (reveal === 'przyciecie') return `${head}: ${k === 'oba' || k === 'przyciecie' ? 'przycięcie' : 'bez przycięcia'}`;
  return `${head}: ${CAT_TEXT[k]}`;
}

// ───────────────────────────── klocki kwadratu ─────────────────────────────

export interface SquareOptions {
  reveal: Reveal;
  /** Numer sesji dla klocka (numer klocka w kolejności kolumnami) — do opisu po najechaniu. */
  sessionOf?: (block: number) => number;
  /** Kolor klocka zamiast domyślnego (np. część wspólna w animacji). */
  color?: (k: Category, col: number, row: number) => Color | undefined;
  /** Krycie klocka (domyślnie 1). */
  opacity?: (k: Category, col: number, row: number) => number;
}

function baseColor(k: Category, reveal: Reveal): Color {
  if (reveal === 'nic') return 'neutral';
  return k === 'oba' || k === 'przyciecie' ? 'orange' : 'blue';
}

const CATS: Category[] = ['oba', 'przyciecie', 'blad', 'zadne'];
const REVEALS: Reveal[] = ['nic', 'przyciecie', 'oba'];
/** Etykiety, opisy bez numeru sesji i położenia klocków — liczone raz (klatka animacji ma być szybka). */
const TAGS = Object.fromEntries(REVEALS.map((r) => [r, Object.fromEntries(CATS.map((k) => [k, tagsFor(k, r)]))])) as Record<Reveal, Record<Category, string[]>>;
const INFO = Object.fromEntries(REVEALS.map((r) => [r, Object.fromEntries(CATS.map((k) => [k, infoText(k, r, -1)]))])) as Record<Reveal, Record<Category, string>>;
const POS: Vec3[] = Array.from({ length: COLS * ROWS }, (_, b) => blockCenter(Math.floor(b / ROWS), b % ROWS));

/** Pamięć podręczna klocków bez opisu (klatki animacji i pokazy nie potrzebują numerów sesji). */
const plainCache = new Map<string, BlockItem[]>();

export function squareItems(L: Layout, o: SquareOptions): BlockItem[] {
  const plain = !o.sessionOf && !o.color && !o.opacity;
  const key = `${L.clip}|${L.c}|${L.w}|${o.reveal}`;
  if (plain) {
    const hit = plainCache.get(key);
    if (hit) return hit;
  }
  const out: BlockItem[] = [];
  const tagsOf = TAGS[o.reveal];
  const infoOf = INFO[o.reveal];
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const k = categoryOf(L, col, row);
      const b = blockIndex(col, row);
      const op = o.opacity?.(k, col, row);
      out.push({
        key: b,
        pos: POS[b],
        size: BLOCK_SIZE,
        color: o.color?.(k, col, row) ?? baseColor(k, o.reveal),
        ...(op !== undefined && op !== 1 ? { opacity: op } : {}),
        tags: tagsOf[k],
        glow: o.reveal === 'oba' && (k === 'oba' || k === 'blad'),
        info: o.sessionOf ? infoText(k, o.reveal, o.sessionOf(b)) : infoOf[k],
      });
    }
  }
  if (plain) {
    if (plainCache.size > 400) plainCache.clear();
    plainCache.set(key, out);
  }
  return out;
}

export function squareActor(items: BlockItem[]): ActorSpec {
  return { kind: 'blocks', id: 'sesje', shape: 'box', items, glowMinSize: GLOW_MIN };
}

/** Tło kwadratu (pole 1) — widać je, gdy klocki są przygaszone. */
export function squareFloor(): ActorSpec {
  return { kind: 'plane', id: 'tlo', center: [SQ_CX, 0, SQ.z0 + SQ_H / 2], size: [SQ_W + 0.3, SQ_H + 0.3], normal: 'y', color: 'floor', opacity: 0.7 };
}

/** Obwódka części wspólnej (prostokąt w kolorze `accent`); przy braku części wspólnej — pusta. */
export function overlapOutline(L: Layout, show: boolean, opacity = 1): ActorSpec {
  const series: LineSeries[] = [];
  if (show && L.w > 0) {
    let c0 = -1;
    let c1 = -1;
    for (let col = L.c; col < L.c + L.w; col++) {
      if (isClip(L, col, ERR_ROW0) && isClip(L, col, ERR_ROW0 + ERR_H - 1)) {
        if (c0 < 0) c0 = col;
        c1 = col + 1;
      }
    }
    if (c0 >= 0) {
      const x0 = SQ.x0 + c0 * SQ.pitch;
      const x1 = SQ.x0 + c1 * SQ.pitch;
      const z0 = SQ.z0 + ERR_ROW0 * SQ.pitch;
      const z1 = SQ.z0 + (ERR_ROW0 + ERR_H) * SQ.pitch;
      const y = 0.12;
      series.push({
        key: 'oba',
        points: [
          [x0, y, z0],
          [x1, y, z0],
          [x1, y, z1],
          [x0, y, z1],
          [x0, y, z0],
        ],
        color: 'accent',
        width: 3,
        opacity,
        tags: ['oba'],
      });
    }
  }
  return { kind: 'lines', id: 'obwodka', series };
}

// ───────────────────────────── pasek wyniku ─────────────────────────────

export interface BarSegment {
  key: string;
  n: number;
  color: Color;
  tags: string[];
  opacity?: number;
  info?: string;
}

/** Długość paska dla n sesji: pełna wysokość kwadratu = wszystkie sesje dnia. */
export const barLen = (n: number, all: number = DAY.sessions): number => (n / all) * SQ_H;
const BAR_BASE = SQ.z0 + SQ_H;

/** Segmenty paska ułożone od dołu, jeden na drugim (stałe klucze). */
export function barItems(segments: BarSegment[], all: number = DAY.sessions): BlockItem[] {
  const out: BlockItem[] = [];
  let acc = 0;
  for (const s of segments) {
    const len = barLen(s.n, all);
    out.push({
      key: s.key,
      pos: [BAR.x0 + BAR.w / 2, 0.05, BAR_BASE - barLen(acc, all) - len / 2],
      size: [BAR.w, 0.1, Math.max(len, 0.0001)],
      color: s.color,
      opacity: s.n > 0 ? (s.opacity ?? 1) : 0,
      tags: s.tags,
      ...(s.info ? { info: s.info } : {}),
    });
    acc += s.n;
  }
  return out;
}

/** Szczyt paska (z) dla n sesji. */
export const barTop = (n: number, all: number = DAY.sessions): number => BAR_BASE - barLen(n, all);

/** Tło paska: pełna długość = pole 1. */
export function barTrack(): ActorSpec {
  return { kind: 'plane', id: 'tor', center: [BAR.x0 + BAR.w / 2, 0, SQ.z0 + SQ_H / 2], size: [BAR.w + 0.12, SQ_H], normal: 'y', color: 'floor', opacity: 0.9 };
}

/** Segmenty paska dla zdarzenia: część z przycięciem (pomarańczowa) i bez przycięcia (niebieska). */
export function eventSegments(ev: EventTag | 'wszystkie', c: Counts): BarSegment[] {
  const parts: Record<EventTag | 'wszystkie', [number, number]> = {
    wszystkie: [0, c.all],
    przyciecie: [c.clip, 0],
    blad: [c.both, c.err - c.both],
    oba: [c.both, 0],
    lub: [c.clip, c.err - c.both],
    zadne: [0, c.none],
    'nie-przyciecie': [0, c.all - c.clip],
    jedno: [c.clip - c.both, c.err - c.both],
  };
  const [a, b] = parts[ev];
  const tags = ev === 'wszystkie' ? ['sesje'] : [ev];
  return [
    { key: 'pasek-a', n: a, color: 'orange', tags, info: `${sesji(a)} z przycięciem` },
    { key: 'pasek-b', n: b, color: ev === 'wszystkie' ? 'neutral' : 'blue', tags, info: `${sesji(b)} bez przycięcia` },
  ];
}

export const eventTotal = (segments: BarSegment[]): number => segments.reduce((s, x) => s + x.n, 0);

/** Podpisy przy szczycie paska: liczba sesji i pole (ułamek całości). */
export function barLabels(n: number, tags: string[], all: number = DAY.sessions, color: Color = 'ink', digits = 2): LabelItem[] {
  const top = barTop(n, all);
  return [
    { key: 'pasek-n', pos: [BAR_LABEL_X, 0.1, top + 0.35], text: sesji(n), style: 'value', color, anchor: 'left', tags, keepLit: true },
    { key: 'pasek-pole', pos: [BAR_LABEL_X, 0.1, top + 1.05], text: `pole ${fmtFixed(n / all, digits)}`, style: 'normal', anchor: 'left', tags, keepLit: true },
  ];
}

// ───────────────────────────── podpisy ─────────────────────────────

export function titleLabel(text: string, z: number = ROW.title): LabelItem {
  return { key: 'tytul', pos: [SQ_CX, 0.1, z], text, style: 'title', keepLit: true };
}

export function legendLabel(text: string): LabelItem {
  return { key: 'legenda', pos: [SQ.x0, 0.1, ROW.legend], text, style: 'muted', anchor: 'left', keepLit: true };
}

/** Podpis nad paskiem: co pokazuje. */
export function barHeader(text = 'pole zdarzenia'): LabelItem {
  return { key: 'pasek-tytul', pos: [BAR.x0 + BAR.w / 2, 0.1, ROW.title], text, style: 'muted', keepLit: true };
}

export function labelsActor(items: LabelItem[]): ActorSpec {
  return { kind: 'labels', id: 'podpisy', items };
}

// ───────────────────────────── cała scena ─────────────────────────────

export const LEGEND: Record<Reveal, string> = {
  nic: 'jeden klocek = jedna sesja; położenie klocka nic nie znaczy',
  przyciecie: 'pomarańczowy: przycięcie · niebieski: bez przycięcia',
  oba: 'pomarańczowy: przycięcie · lampka: błąd · obwódka: oba problemy',
};

export const DAY_TITLE = `cały dzień: ${sesji(DAY.sessions)} = pole 1`;

export interface BuildOptions {
  L: Layout;
  reveal: Reveal;
  sessionOf?: (block: number) => number;
  /** Kolor klocka zamiast domyślnego (np. migająca część wspólna). */
  color?: (k: Category, col: number, row: number) => Color | undefined;
  emphasize: string[] | null;
  segments: BarSegment[];
  /** Ile sesji podpisać przy szczycie paska (bez podpisu: null). */
  barN: number | null;
  barTags: string[];
  title: string;
  caption: string;
  extraLabels?: LabelItem[];
  camera?: CameraSpec;
  /** Legenda pod kwadratem (domyślnie według `reveal`; null — bez legendy, np. gdy kadr jest niski). */
  legend?: string | null;
  /** Obwódka części wspólnej (domyślnie, gdy widać błędy). */
  outline?: boolean;
  /** Ile sesji to pełna długość paska (domyślnie cały dzień) i podpis nad paskiem. */
  barAll?: number;
  barHeader?: string;
  /** Miejsca po przecinku w podpisie „pole …” (domyślnie 2). */
  barDigits?: number;
  /** Dodatkowi aktorzy (np. znaczniki na pasku). */
  extraActors?: ActorSpec[];
}

/** Kwadrat, obwódka, pasek i podpisy — wspólny obraz kroków, piaskownicy, pułapek i zadań. */
export function buildScene(o: BuildOptions): SceneSpec {
  const items = squareItems(o.L, { reveal: o.reveal, ...(o.sessionOf ? { sessionOf: o.sessionOf } : {}), ...(o.color ? { color: o.color } : {}) });
  const legend = o.legend === undefined ? LEGEND[o.reveal] : o.legend;
  const labels: LabelItem[] = [titleLabel(o.title), ...(legend ? [legendLabel(legend)] : []), barHeader(o.barHeader), ...(o.barN !== null ? barLabels(o.barN, o.barTags, o.barAll, 'ink', o.barDigits) : []), ...(o.extraLabels ?? [])];
  return {
    camera: o.camera ?? CAM,
    actors: [
      squareFloor(),
      barTrack(),
      squareActor(items),
      overlapOutline(o.L, o.outline ?? o.reveal === 'oba'),
      { kind: 'blocks', id: 'pasek', shape: 'box', items: barItems(o.segments, o.barAll) },
      ...(o.extraActors ?? []),
      labelsActor(labels),
    ],
    ...(o.emphasize ? { emphasize: o.emphasize } : {}),
    caption: o.caption,
  };
}
