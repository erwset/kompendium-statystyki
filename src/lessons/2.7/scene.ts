/**
 * Lekcja 2.7 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena główna (kamera przestrzenna, widok z góry i z przodu):
 *   - siatka 50 × 40 klocków-sesji na podłodze; sesja z problemem ma wystający pomarańczowy rdzeń,
 *     więc 20 chorych widać wśród 2000 także bez kolorów;
 *   - lampka (BlockItem.glow) świeci nad klockiem z alarmem — nad rdzeniem, gdy sesja jest chora;
 *   - po zawężeniu świata klocki bez alarmu zapadają się pod podłogę, a klocki z alarmem zbierają się
 *     w dwie grupy o tej samej podziałce: prawdziwe alarmy (z lewej) i fałszywe (z prawej). Pole grupy
 *     jest więc proporcjonalne do liczby klocków — widać, że fałszywych jest kilka razy więcej.
 * Podpisy stoją w trzech pasach: tytuł nad siatką, podpisy grup nad grupami, liczby przy przedniej krawędzi.
 */
import { fmtCount, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, Vec3 } from '../../engine/types';
import type { Counts } from './model';

// ───────────────────────────── drobne narzędzia ─────────────────────────────

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;
export const ease = (p: number): number => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
export const lerp3 = (a: Vec3, b: Vec3, p: number): Vec3 => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];

/** Odmiany. */
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const klockow = (n: number): string => fmtCount(n, 'klocek', 'klocki', 'klocków');
export const alarmow = (n: number): string => fmtCount(n, 'alarm', 'alarmy', 'alarmów');
/** Dopełniacz: „z 1 alarmu", „wśród 23 alarmów". */
export const alarmowDop = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'alarmu' : 'alarmów'}`;
/** „1,9 raza", ale „2 razy" (ułamek bierze dopełniacz liczby pojedynczej). */
export function krotnie(x: number, digits = 1): string {
  const text = fmtNum(x, digits);
  return `${text} ${text.includes(',') ? 'raza' : 'razy'}`;
}
/** Procent z punktów procentowych (typ użytkownika w kroku 1 to liczba 0…100). */
export const pctPoints = (v: number): string => fmtPct(v / 100);

// ───────────────────────────── układy klocków ─────────────────────────────

/** Obszar siatki na podłodze (szerokość × głębokość) i jej środek w osi z. */
export const GRID = { w: 21, d: 16.8, z: 0 };

export interface Placement {
  /** Środek podstawy klocka na podłodze (y = 0). */
  at: Vec3;
  /** Podziałka układu (odstęp między środkami sąsiednich klocków). */
  pitch: number;
}

/** Siatka wszystkich n sesji: sesja i w kolumnie i mod kolumny, rzędy od tyłu do przodu. */
export function gridLayout(n: number, area: { w: number; d: number; z: number } = GRID): (i: number) => Placement {
  const cols = Math.max(1, Math.round(Math.sqrt((n * area.w) / area.d)));
  const rows = Math.max(1, Math.ceil(n / cols));
  const pitch = Math.min(area.w / cols, area.d / rows);
  return (i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    return { at: [(c - (cols - 1) / 2) * pitch, 0, area.z + (r - (rows - 1) / 2) * pitch], pitch };
  };
}

/** Dwie grupy klocków (np. prawdziwe alarmy i fałszywe): ta sama podziałka, grupy po obu stronach osi x = 0. */
export const GROUPS = { gap: 0.8, top: -1.6, w: 8.6, d: 8.4, maxPitch: 0.62 };

export interface GroupPacking {
  pitch: number;
  /** Liczba kolumn w każdej grupie. */
  cols: number[];
}

/**
 * Największa podziałka (co 0,005, najwyżej `maxPitch`), przy której każda grupa mieści się w prostokącie
 * w × d. Grupa jest możliwie kwadratowa: kolumn tyle, ile pierwiastek z liczby klocków (w górę).
 */
export function packGroups(sizes: readonly number[], box: { w: number; d: number; maxPitch: number } = GROUPS): GroupPacking {
  for (let k = Math.round(box.maxPitch / 0.005); k >= 1; k--) {
    const pitch = k * 0.005;
    const maxCols = Math.max(1, Math.floor(box.w / pitch + 1e-9));
    const cols = sizes.map((s) => Math.min(maxCols, Math.max(1, Math.ceil(Math.sqrt(s)))));
    if (sizes.every((s, g) => Math.ceil(s / cols[g]) * pitch <= box.d + 1e-9)) return { pitch, cols };
  }
  return { pitch: 0.005, cols: sizes.map(() => 1) };
}

/**
 * Położenia klocków w dwóch grupach. Grupa 0 stoi z lewej (dosunięta do środka), grupa 1 z prawej;
 * obie zaczynają się od tej samej linii z tyłu, kolejne rzędy rosną do przodu.
 */
export function groupLayout(groups: readonly (readonly number[])[], box = GROUPS): { place: Map<number, Placement>; packing: GroupPacking } {
  const packing = packGroups(
    groups.map((g) => g.length),
    box,
  );
  const { pitch } = packing;
  const place = new Map<number, Placement>();
  groups.forEach((members, g) => {
    const cols = packing.cols[g];
    members.forEach((i, k) => {
      const col = k % cols;
      const row = Math.floor(k / cols);
      const x = g === 0 ? -box.gap - pitch / 2 - (cols - 1 - col) * pitch : box.gap + pitch / 2 + col * pitch;
      place.set(i, { at: [x, 0, box.top + pitch / 2 + row * pitch], pitch });
    });
  });
  return { place, packing };
}

// ───────────────────────────── klocki-sesje ─────────────────────────────

/** Co widać na klocku. */
export interface SessionLook {
  /** Czy problem jest już „rozdany" (rdzenie i kolory). */
  reveal: boolean;
  /** Czy nad sesją świeci lampka. */
  lit(i: number): boolean;
  /** Etykiety logiczne sesji (łączą klocki ze składnikami wzorów). */
  tags(i: number): string[];
  /** Opis po najechaniu. */
  info(i: number): string;
  /** Podniesienie klocka nad podłogę (animacja zapadania się / wyrastania). */
  lift?(i: number): number;
  /** Krycie klocka. */
  opacity?(i: number): number;
}

/** Proporcje klocka względem podziałki. */
const SHELL = 0.76;
const CORE_W = 0.56;
const CORE_H = 2.3;

/**
 * Klocki wybranych sesji: skorupa (aktor 'sesje') i — dla sesji z problemem po „rozdaniu" — rdzeń
 * (aktor 'rdzenie'), który wystaje ponad skorupę. Lampka sesji z problemem świeci nad rdzeniem.
 */
export function sessionItems(
  indices: Iterable<number>,
  place: (i: number) => Placement,
  problem: ArrayLike<number>,
  look: SessionLook,
): { shells: BlockItem[]; cores: BlockItem[] } {
  const shells: BlockItem[] = [];
  const cores: BlockItem[] = [];
  for (const i of indices) {
    const { at, pitch } = place(i);
    const s = pitch * SHELL;
    const sick = look.reveal && problem[i] === 1;
    const lift = look.lift?.(i) ?? 0;
    const opacity = look.opacity?.(i) ?? 1;
    const tags = look.tags(i);
    const info = look.info(i);
    const lit = look.lit(i);
    shells.push({
      key: i,
      pos: [at[0], s / 2 + lift, at[2]],
      size: s,
      color: !look.reveal ? 'neutral' : sick ? 'orangeSoft' : 'blueSoft',
      opacity,
      tags,
      glow: lit && !sick,
      info,
    });
    if (sick) {
      const h = s * CORE_H;
      const w = pitch * CORE_W;
      cores.push({ key: i, pos: [at[0], h / 2 + lift, at[2]], size: [w, h, w], color: 'orange', opacity, tags, glow: lit, info });
    }
  }
  return { shells, cores };
}

/**
 * Najmniejsza średnica lampki nad rdzeniem. Domyślna lampka (ok. 0,24 szerokości rdzenia) jest żółta na
 * pomarańczowym i w przeglądarce prawie jej nie widać — przy kroku „skaner na chorych" nie dało się odróżnić
 * rdzenia z alarmem od przeoczonego. Większa kula wystaje poza rdzeń i świeci na tle podłogi.
 */
export const CORE_GLOW_MIN = 0.3;

/** Aktory klocków: zawsze dwa, o stałych id (silnik animuje przejścia po kluczach). */
export function sessionActors(items: { shells: BlockItem[]; cores: BlockItem[] }): ActorSpec[] {
  return [
    { kind: 'blocks', id: 'sesje', shape: 'box', items: items.shells },
    { kind: 'blocks', id: 'rdzenie', shape: 'box', items: items.cores, glowMinSize: CORE_GLOW_MIN },
  ];
}

/** Etykiety sesji według tego, co już wiadomo (`alarm` — wynik pierwszego sprawdzenia, jeśli już był). */
export function sessionTags(sick: boolean | null, alarm: boolean | null, alarm2: boolean | null = null): string[] {
  const tags = ['sesje'];
  if (sick !== null) tags.push(sick ? 'problem' : 'zdrowe');
  if (alarm !== null) {
    if (alarm) tags.push('alarm', sick ? 'alarm-prawdziwy' : 'alarm-falszywy');
    else tags.push('cisza', sick ? 'przeoczony' : 'cisza-zdrowa');
  }
  if (alarm2 !== null && alarm) {
    if (alarm2) tags.push('alarm2', sick ? 'alarm2-prawdziwy' : 'alarm2-falszywy');
    else tags.push('bez-drugiego');
  }
  return tags;
}

/** Opis sesji po najechaniu, z tym, co już wiadomo. */
export function sessionInfo(i: number, sick: boolean | null, alarm: boolean | null, alarm2: boolean | null = null): string {
  const parts = [`sesja ${fmtInt(i + 1)}`];
  if (sick !== null) parts.push(sick ? 'prawdziwy problem z wydajnością' : 'bez problemu');
  if (alarm !== null) parts.push(alarm ? (sick ? 'prawdziwy alarm' : 'fałszywy alarm') : sick ? 'problem przeoczony, bez alarmu' : 'bez alarmu');
  if (alarm2 !== null && alarm) parts.push(alarm2 ? 'drugi alarm też' : 'drugie sprawdzenie bez alarmu');
  return parts.length === 1 ? parts[0] : `${parts[0]}: ${parts.slice(1).join(', ')}`;
}

// ───────────────────────────── podłoga, skaner, kamera ─────────────────────────────

export function floorActor(opacity = 1): ActorSpec {
  return { kind: 'plane', id: 'podloga', center: [0, 0, GRID.z], size: [GRID.w + 1.4, GRID.d + 1.4], normal: 'y', color: 'floor', opacity };
}

/** Skaner przejeżdża od lewej do prawej krawędzi sceny. */
export const SCAN = { from: -11.4, to: 11.4, height: 1.3 };

/** Płaszczyzna skanera w położeniu x (prostopadła do osi x, sięga przez całą głębokość siatki). */
export function scannerActor(x: number, opacity = 0.24): ActorSpec {
  return {
    kind: 'plane',
    id: 'skaner',
    center: [x, SCAN.height / 2, GRID.z],
    size: [GRID.d + 1.2, SCAN.height],
    normal: 'x',
    color: 'accent',
    opacity,
    outline: true,
    tags: ['skaner'],
  };
}

/** Kamera kroków i piaskownicy: z przodu i z góry, cała siatka w kadrze. */
export const CAM_MAIN: CameraSpec = { mode: 'persp', position: [0, 36, 15], target: [0, 0, 0.5], fov: 28, viewWidth: 24.2 };

/** Pasy podpisów sceny głównej (współrzędna z). */
export const ROW = {
  /** Tytuł nad siatką (z tyłu). */
  title: -9.25,
  /**
   * Podpisy grup — nad grupami. Rdzenie są wysokie i w kamerze z przodu-z góry zachodzą do tyłu,
   * więc podpis stoi dalej niż sam brzeg grupy (przy 0,55 wchodził na rdzenie pierwszego rzędu).
   */
  group: GROUPS.top - 1.15,
  /** Liczby przy przedniej krawędzi. */
  bottom: 9.45,
};

/** Trzy miejsca na podpisy w jednym pasie (x). */
export const SLOTS: readonly number[] = [-7, 0, 7];

// ───────────────────────────── panele: drzewo i tabela ─────────────────────────────

export interface Rates {
  rate: number;
  sens: number;
  fpr: number;
}

/** Ta sama tabela 2×2 jako drzewo częstości naturalnych: wszystkie → problem / brak → alarm / brak alarmu. */
export function treeOverlay(c: Counts, r: Rates, placement: 'corner' | 'full', title = 'Te same liczby jako drzewo'): OverlaySpec {
  return {
    kind: 'tree',
    id: 'drzewo',
    title,
    placement,
    root: {
      label: 'wszystkie sesje',
      value: fmtInt(c.all),
      tag: 'sesje',
      children: [
        {
          label: 'z problemem',
          value: fmtInt(c.sick),
          edge: `× ${fmtNum(r.rate, 3)}`,
          tag: 'problem',
          color: 'orange',
          children: [
            { label: 'alarm', value: fmtInt(c.tp), edge: `× ${fmtNum(r.sens, 3)}`, tag: 'alarm-prawdziwy', color: 'orange' },
            { label: 'bez alarmu', value: fmtInt(c.fn), edge: `× ${fmtNum(1 - r.sens, 3)}`, tag: 'przeoczony', color: 'neutral' },
          ],
        },
        {
          label: 'bez problemu',
          value: fmtInt(c.healthy),
          edge: `× ${fmtNum(1 - r.rate, 3)}`,
          tag: 'zdrowe',
          color: 'blue',
          children: [
            { label: 'alarm', value: fmtInt(c.fp), edge: `× ${fmtNum(r.fpr, 3)}`, tag: 'alarm-falszywy', color: 'blue' },
            { label: 'bez alarmu', value: fmtInt(c.tn), edge: `× ${fmtNum(1 - r.fpr, 3)}`, tag: 'cisza-zdrowa', color: 'neutral' },
          ],
        },
      ],
    },
  };
}

/** Tabela 2×2: wiersze — problem jest / nie ma; kolumny — alarm / brak alarmu / razem. */
export function tableOverlay(c: Counts, placement: 'corner' | 'full', title = 'Te same liczby jako tabela 2×2'): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title,
    placement,
    columns: ['alarm', 'bez alarmu', 'razem'],
    rows: [
      {
        header: 'problem',
        cells: [
          { text: fmtInt(c.tp), tag: 'alarm-prawdziwy' },
          { text: fmtInt(c.fn), tag: 'przeoczony' },
          { text: fmtInt(c.sick), tag: 'problem', strong: true },
        ],
      },
      {
        header: 'bez problemu',
        cells: [
          { text: fmtInt(c.fp), tag: 'alarm-falszywy' },
          { text: fmtInt(c.tn), tag: 'cisza-zdrowa' },
          { text: fmtInt(c.healthy), tag: 'zdrowe', strong: true },
        ],
      },
      {
        header: 'razem',
        cells: [
          { text: fmtInt(c.alarms), tag: 'alarm', strong: true },
          { text: fmtInt(c.quiet), tag: 'cisza', strong: true },
          { text: fmtInt(c.all), tag: 'sesje', strong: true },
        ],
      },
    ],
  };
}

// ───────────────────────────── sceny płaskie (pułapki, zadania) ─────────────────────────────

/** Kamera płaska pułapek i zadań. */
export const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 13.4, viewWidth: 22.5 };

/** Szerokość pasków w scenach płaskich i ich lewa krawędź. */
export const BAR = { x0: -8.6, w: 17.2, h: 0.8 };

/**
 * Poziomy pasek podzielony na dwie części: z lewej `a` (kolor `ca`), z prawej `b` (kolor `cb`).
 * Szerokości proporcjonalne do udziałów a / (a + b).
 */
export function splitBar(key: string, y: number, a: number, b: number, ca: Color, cb: Color, tagsA: string[], tagsB: string[], infoA: string, infoB: string): BlockItem[] {
  const all = a + b;
  if (all <= 0) return [];
  const wa = (a / all) * BAR.w;
  const out: BlockItem[] = [];
  if (a > 0) out.push({ key: `${key}-a`, pos: [BAR.x0 + wa / 2, y, 0], size: [wa, BAR.h, 0.3], color: ca, tags: tagsA, info: infoA });
  if (b > 0) out.push({ key: `${key}-b`, pos: [BAR.x0 + wa + (BAR.w - wa) / 2, y, 0], size: [BAR.w - wa, BAR.h, 0.3], color: cb, tags: tagsB, info: infoB });
  return out;
}

/** Podpisy przy pasku: tytuł nad paskiem z lewej, wynik nad paskiem z prawej. */
export function barLabels(key: string, y: number, title: string, value: string, tags: string[], valueColor: Color = 'orange'): LabelItem[] {
  return [
    { key: `${key}-t`, pos: [BAR.x0 - 0.1, y + 0.85, 0], text: title, style: 'title', anchor: 'left', tags },
    { key: `${key}-v`, pos: [BAR.x0 + BAR.w + 0.1, y + 0.85, 0], text: value, style: 'value', color: valueColor, anchor: 'right', tags },
  ];
}
