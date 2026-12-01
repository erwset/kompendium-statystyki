/**
 * Lekcja 2.4 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Układ sceny głównej: 1000 klocków-sesji leży na podłodze w kwadracie 12 × 12 jednostek, w siatce
 * 50 kolumn × 20 rzędów. Każda grupa sprzętu zajmuje pas kolumn o szerokości proporcjonalnej do jej
 * liczebności (100 sesji = 5 kolumn = 0,1 szerokości), a w pasie sesje z awarią stoją z przodu,
 * rząd po rzędzie. Z góry ten sam układ jest kwadratem jednostkowym: szerokość pasa = udział grupy,
 * zapełnienie pasa = szansa awarii w grupie, pole pomarańczowego prostokąta = szansa „i”.
 * Przód kwadratu (z = +6) to dół obrazu z góry; zapełnienie rośnie od przodu w głąb (w stronę −z).
 */
import { clamp01, ease, lerp, lerp3, lerpCamera, mixBlocks, phase } from '../../engine/anim';
import { fmtCount, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, PlaneSpec } from '../../engine/types';
import { HW_WEAK } from '../../world';
import type { Counts, World } from './model';

// ───────────────────────────── drobne narzędzia ─────────────────────────────

// wspólne pomocniki animacji silnika (wcześniej własne kopie)
export { clamp01, ease, lerp, lerp3, lerpCamera, mixBlocks, phase };

/** Szansa jako ułamek dziesiętny: do trzech miejsc, bez zbędnych zer (0,09; 0,027; 0,3). */
export const p3 = (x: number): string => fmtNum(x, 3);
/** Procent bez miejsc po przecinku. */
export const pct = (x: number): string => fmtPct(x);
/** „1 sesja”, „2 sesje”, „5 sesji”. */
export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** „1,9 raza”, „2 razy”, „1 raz” — wspólny pomocnik silnika (własna kopia mówiła „1 razy”). */
export { krotnie } from '../../engine/format';

// ───────────────────────────── kwadrat na podłodze ─────────────────────────────

/** Kwadrat na podłodze: bok, lewa krawędź, tylna krawędź, siatka komórek. */
export const SQ = { L: 12, x0: -6, z0: -6, cols: 50, rows: 20 };
export const CELL_W = SQ.L / SQ.cols;
export const CELL_D = SQ.L / SQ.rows;
/** Przednia krawędź kwadratu (dół obrazu z góry). */
export const FRONT = SQ.z0 + SQ.L;
/** x dla ułamka szerokości kwadratu (0 = lewa krawędź, 1 = prawa). */
export const xAt = (u: number): number => SQ.x0 + u * SQ.L;
/** z dla ułamka wysokości kwadratu liczonego od przodu (0 = przód, 1 = tył). */
export const zAt = (v: number): number => FRONT - v * SQ.L;

/** Miejsce klocka w siatce: [kolumna, rząd]; rząd 0 to przód. */
export type Slot = [number, number];

const H_LOW = 0.22;
const H_CRASH = 0.8;
const H_FLAT = 0.05;
/** O tyle klocek zapadnięty leży pod podłogą (licząc od jego wierzchu). */
const SINK_GAP = 0.3;
const SUNK_OPACITY = 0.22;

/** Kolumny zajmowane przez grupę n sesji (pełne rzędy siatki). */
export const colsFor = (n: number): number => Math.ceil(n / SQ.rows);

/**
 * Wypełnia pas kolumn [col0, col0 + cols) rząd po rzędzie od przodu, klockami w podanej kolejności.
 */
function fillRows(order: number[], col0: number, cols: number, out: Slot[]): void {
  order.forEach((i, k) => {
    out[i] = [col0 + (k % cols), Math.floor(k / cols)];
  });
}

/** Wypełnia prostokąt [col0, col0 + cols) × [row0, row0 + rows) kolumna po kolumnie od lewej. */
function fillCols(order: number[], col0: number, row0: number, rows: number, out: Slot[]): void {
  order.forEach((i, k) => {
    out[i] = [col0 + Math.floor(k / rows), row0 + (k % rows)];
  });
}

/**
 * Układ „według sprzętu”: pas słabego sprzętu z lewej, mocnego z prawej. `sorted` — sesje z awarią
 * na przodzie pasa; bez tego sesje stoją w kolejności z tabeli (awarie rozsiane).
 */
export function hardwareSlots(w: World, sorted: boolean): Slot[] {
  const weak: number[] = [];
  const strong: number[] = [];
  for (let i = 0; i < w.hardware.length; i++) (w.hardware[i] === HW_WEAK ? weak : strong).push(i);
  const order = (list: number[]): number[] => (sorted ? [...list.filter((i) => w.crash[i]), ...list.filter((i) => !w.crash[i])] : list);
  const out: Slot[] = new Array(w.hardware.length);
  const wc = colsFor(weak.length);
  fillRows(order(weak), 0, Math.max(wc, 1), out);
  fillRows(order(strong), wc, Math.max(SQ.cols - wc, 1), out);
  return out;
}

/**
 * Układ „lejek” w trzech stopniach (`depth`):
 *   1 — z lewej pas sesji, które weszły do Galerii, z prawej reszta,
 *   2 — w pasie Galerii z przodu te, które dotarły do Warsztatu,
 *   3 — w prostokącie Warsztatu z lewej te, które ukończyły zadanie.
 * Przy liczbach domyślnych (600 / 300 / 120) każdy etap to dokładny prostokąt: 30 kolumn, 10 rzędów, 12 kolumn.
 */
export function funnelSlots(w: World, depth: 1 | 2 | 3): Slot[] {
  const n = w.hardware.length;
  const all = Array.from({ length: n }, (_, i) => i);
  const inGallery = all.filter((i) => w.gallery[i]);
  const outside = all.filter((i) => !w.gallery[i]);
  const gc = colsFor(inGallery.length);
  const out: Slot[] = new Array(n);
  fillRows(outside, gc, Math.max(SQ.cols - gc, 1), out);
  if (depth === 1) {
    fillRows(inGallery, 0, Math.max(gc, 1), out);
    return out;
  }
  const inWorkshop = inGallery.filter((i) => w.workshop[i]);
  const galleryOnly = inGallery.filter((i) => !w.workshop[i]);
  const wr = Math.ceil(inWorkshop.length / Math.max(gc, 1));
  if (depth === 2) {
    fillRows([...inWorkshop, ...galleryOnly], 0, Math.max(gc, 1), out);
    return out;
  }
  const done = inWorkshop.filter((i) => w.task[i]);
  const notDone = inWorkshop.filter((i) => !w.task[i]);
  fillCols([...done, ...notDone], 0, 0, Math.max(wr, 1), out);
  // sesje tylko z Galerii: rzędy za Warsztatem, rząd po rzędzie
  galleryOnly.forEach((i, k) => {
    out[i] = [k % Math.max(gc, 1), wr + Math.floor(k / Math.max(gc, 1))];
  });
  return out;
}

/** Środek komórki siatki na podłodze. */
export function slotXZ(s: Slot): [number, number] {
  return [SQ.x0 + (s[0] + 0.5) * CELL_W, FRONT - (s[1] + 0.5) * CELL_D];
}

export type Paint = 'neutral' | 'crash' | 'funnel';

export interface BlockOptions {
  paint: Paint;
  /** 0 — wysokości przestrzenne (awaria wyższa), 1 — płasko (widok z góry). */
  flat: number;
  /** Zapadnięcie pod podłogę, 0…1, dla sesji numer i. */
  sink?: (i: number) => number;
  /** Lampka nad sesją numer i. */
  glow?: (i: number) => boolean;
}

const HW_NAME = (weak: boolean): string => (weak ? 'słaby' : 'mocny');

/** Etykiety logiczne sesji: łączą klocek ze składnikami wzorów. */
export function hardwareTags(w: World, i: number): string[] {
  const weak = w.hardware[i] === HW_WEAK;
  const crash = w.crash[i] === 1;
  const hw = weak ? 'slaby' : 'mocny';
  const cr = crash ? 'awaria' : 'bez-awarii';
  const tags = ['wszystkie', hw, cr, `${cr}-${hw}`];
  if (crash || weak) tags.push('awaria-lub-slaby');
  return tags;
}

export function funnelTags(w: World, i: number): string[] {
  const tags = ['wszystkie'];
  if (!w.gallery[i]) tags.push('poza-galeria');
  else {
    tags.push('galeria');
    if (!w.workshop[i]) tags.push('tylko-galeria');
    else {
      tags.push('warsztat');
      tags.push(w.task[i] ? 'zadanie' : 'warsztat-bez-zadania');
    }
  }
  return tags;
}

function funnelText(w: World, i: number): string {
  if (!w.gallery[i]) return 'nie weszła do Galerii';
  if (!w.workshop[i]) return 'weszła do Galerii, nie dotarła do Warsztatu';
  return w.task[i] ? 'Galeria → Warsztat → ukończyła zadanie' : 'Galeria → Warsztat, zadania nie ukończyła';
}

function funnelColor(w: World, i: number): Color {
  if (!w.gallery[i]) return 'neutral';
  if (!w.workshop[i]) return 'blueSoft';
  // ukończone zadanie: pomarańczowy („wyróżniony”); fiolet przy niebieskim zlewa się przy deuteranopii
  return w.task[i] ? 'orange' : 'blue';
}

/** Klocki wszystkich sesji w podanych miejscach siatki. */
export function sessionBlocks(w: World, slots: Slot[], o: BlockOptions): BlockItem[] {
  const out: BlockItem[] = [];
  for (let i = 0; i < w.hardware.length; i++) {
    const weak = w.hardware[i] === HW_WEAK;
    const crash = w.crash[i] === 1;
    const tall = o.paint === 'crash' && crash ? H_CRASH : H_LOW;
    const h = lerp(tall, H_FLAT, o.flat);
    const s = clamp01(o.sink?.(i) ?? 0);
    const [x, z] = slotXZ(slots[i]);
    let color: Color;
    let tags: string[];
    let info: string;
    if (o.paint === 'funnel') {
      color = funnelColor(w, i);
      tags = funnelTags(w, i);
      info = `sesja ${fmtInt(i + 1)}: ${funnelText(w, i)}`;
    } else {
      color = o.paint === 'neutral' ? 'neutral' : crash ? 'orange' : 'blue';
      tags = hardwareTags(w, i);
      info = o.paint === 'neutral' ? `sesja ${fmtInt(i + 1)}: ${HW_NAME(weak)} sprzęt` : `sesja ${fmtInt(i + 1)}: ${HW_NAME(weak)} sprzęt, ${crash ? 'awaria' : 'bez awarii'}`;
    }
    const item: BlockItem = {
      key: `s${i}`,
      pos: [x, lerp(h / 2, -h / 2 - SINK_GAP, s), z],
      size: [CELL_W * 0.78, h, CELL_D * 0.82],
      color,
      tags,
      info,
    };
    if (s > 0) item.opacity = lerp(1, SUNK_OPACITY, s);
    if (o.glow?.(i)) item.glow = true;
    out.push(item);
  }
  return out;
}

// ───────────────────────────── stałe elementy sceny ─────────────────────────────

export function floorActor(): ActorSpec {
  return { kind: 'plane', id: 'podloga', center: [0, -0.01, 0], size: [SQ.L + 0.8, SQ.L + 0.8], normal: 'y', color: 'floor', opacity: 0.85 };
}

/** Kreska między pasami grup (granica na ułamku `u` szerokości). */
export function boundaryActor(u: number, opacity = 1): ActorSpec {
  return {
    kind: 'lines',
    id: 'granica',
    series: [
      {
        key: 'granica',
        points: [
          [xAt(u), 0.02, SQ.z0],
          [xAt(u), 0.02, FRONT],
        ],
        color: 'ink',
        width: 1.5,
        opacity: 0.6 * opacity,
      },
    ],
  };
}

/** Prostokąt na podłodze (ułamki kwadratu): u0…u1 w poprzek, v0…v1 od przodu w głąb. */
export function floorRect(id: string, u0: number, u1: number, v0: number, v1: number, color: Color, opacity: number, tags?: string[], outline = false): PlaneSpec {
  const x0 = xAt(u0);
  const x1 = xAt(u1);
  const z0 = zAt(v0);
  const z1 = zAt(v1);
  return {
    kind: 'plane',
    id,
    center: [(x0 + x1) / 2, 0.005, (z0 + z1) / 2],
    size: [Math.max(Math.abs(x1 - x0), 1e-4), Math.max(Math.abs(z1 - z0), 1e-4)],
    normal: 'y',
    color,
    opacity,
    ...(tags ? { tags } : {}),
    ...(outline ? { outline: true } : {}),
  };
}

/** Osie kwadratu jednostkowego w widoku z góry: przód (udział sesji) i prawa krawędź (szansa awarii w grupie). */
export function squareAxes(weakShare: number): AxisSpec[] {
  return [
    {
      kind: 'axis',
      id: 'os-udzial',
      from: [SQ.x0, 0.02, FRONT],
      to: [SQ.x0 + SQ.L, 0.02, FRONT],
      ticks: shareTicks(weakShare),
      tickDir: [0, 0, 1],
      title: 'udział sesji z danym sprzętem (szerokość pasa)',
    },
    {
      kind: 'axis',
      id: 'os-awarie',
      from: [SQ.x0 + SQ.L, 0.02, FRONT],
      to: [SQ.x0 + SQ.L, 0.02, SQ.z0],
      ticks: axisTicks([0, 1], 5, (v) => fmtNum(v, 1)),
      tickDir: [1, 0, 0],
      title: 'szansa awarii w grupie',
    },
  ];
}

/**
 * Podpisy kwadratu z góry: tytuły pasów przy tylnej krawędzi (wewnątrz) i pola pomarańczowych
 * prostokątów. Pole wąskiego lewego pasa stoi z lewej strony kwadratu; niskiego prostokąta — tuż nad nim.
 */
export function squareLabels(c: Counts): LabelItem[] {
  const u = c.weak / c.n;
  const out: LabelItem[] = [
    { key: 'tytul-slaby', pos: [xAt(u / 2), 0.03, SQ.z0 + 0.2], text: `słaby: ${sesji(c.weak)}`, style: 'title', anchor: 'top', tags: ['slaby'] },
    { key: 'tytul-mocny', pos: [xAt(u + (1 - u) / 2), 0.03, SQ.z0 + 0.2], text: `mocny: ${sesji(c.strong)}`, style: 'title', anchor: 'top', tags: ['mocny'] },
  ];
  const vW = c.weak > 0 ? c.crashWeak / c.weak : 0;
  const vS = c.strong > 0 ? c.crashStrong / c.strong : 0;
  const narrowWeak = u * SQ.L < 2.4;
  const lowW = vW * SQ.L < 0.5;
  out.push({
    key: 'pole-slaby',
    pos: narrowWeak ? [SQ.x0 - 0.2, 0.03, zAt(vW / 2)] : [xAt(u / 2), 0.03, lowW ? zAt(vW) - 0.05 : zAt(vW / 2)],
    text: p3(c.crashWeak / c.n),
    style: 'value',
    color: 'orange',
    anchor: narrowWeak ? 'right' : lowW ? 'bottom' : 'center',
    tags: ['awaria-slaby'],
  });
  const lowS = vS * SQ.L < 0.5;
  out.push({
    key: 'pole-mocny',
    pos: [xAt(u + (1 - u) / 2), 0.03, lowS ? zAt(vS) - 0.05 : zAt(vS / 2)],
    text: p3(c.crashStrong / c.n),
    style: 'value',
    color: 'orange',
    anchor: lowS ? 'bottom' : 'center',
    tags: ['awaria-mocny'],
  });
  return out;
}

// ───────────────────────────── kamery ─────────────────────────────

/** Widok przestrzenny: podłoga z klockami z przodu i z góry. */
export const CAM_3D: CameraSpec = { mode: 'persp', position: [0, 18, 16], target: [0, -0.5, 0.8], fov: 40, viewWidth: 21 };
/** Widok z góry: kwadrat jednostkowy (kamera perspektywiczna prosto w dół — przejście z widoku 3D jest płynne). */
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0.3, 32, 0.5], target: [0.3, 0, 0.5], fov: 30, viewWidth: 17.6 };

// ───────────────────────────── kwadrat jednostkowy na płasko (pułapki, zadania) ─────────────────────────────

/** Kwadrat w płaszczyźnie x–y (kamera ortograficzna z przodu): bok, lewy dolny róg. */
export const FLAT_SQ = { L: 8, x0: -4, y0: -4 };
export const fx = (u: number): number => FLAT_SQ.x0 + u * FLAT_SQ.L;
export const fy = (v: number): number => FLAT_SQ.y0 + v * FLAT_SQ.L;

/** Prostokąt (ułamki kwadratu) na płasko. `depth` — kolejność rysowania (większe z = bliżej widza). */
export function flatRect(id: string, u0: number, u1: number, v0: number, v1: number, color: Color, opacity: number, depth = 0, tags?: string[], outline = false): PlaneSpec {
  return {
    kind: 'plane',
    id,
    center: [(fx(u0) + fx(u1)) / 2, (fy(v0) + fy(v1)) / 2, depth],
    size: [Math.max(fx(u1) - fx(u0), 1e-4), Math.max(fy(v1) - fy(v0), 1e-4)],
    normal: 'z',
    color,
    opacity,
    ...(tags ? { tags } : {}),
    ...(outline ? { outline: true } : {}),
  };
}

/** Osie kwadratu na płasko: dół (udział sesji, kreski w podanych miejscach) i lewy bok (ułamek 0…1). */
export function flatAxes(bottomTicks: Array<{ t: number; label: string }>, bottomTitle: string, leftTitle: string): AxisSpec[] {
  return [
    { kind: 'axis', id: 'os-dol', from: [fx(0), fy(0), 0.05], to: [fx(1), fy(0), 0.05], ticks: bottomTicks, title: bottomTitle },
    {
      kind: 'axis',
      id: 'os-bok',
      from: [fx(0), fy(0), 0.05],
      to: [fx(0), fy(1), 0.05],
      ticks: axisTicks([0, 1], 5, (v) => fmtNum(v, 1)),
      tickDir: [-1, 0, 0],
      title: leftTitle,
    },
  ];
}

/** Kamera sceny płaskiej. Środek trochę w prawo, bo z prawej stoją podpisy i pasek awarii. */
export function flatCamera(centerX = 0.6, viewWidth = 16.2): CameraSpec {
  return { mode: 'ortho', position: [centerX, 0.15, 30], target: [centerX, 0.15, 0], viewHeight: 11.6, viewWidth };
}

/** Podpis tytułu pasa wewnątrz kwadratu, przy górnej krawędzi. */
export function stripTitle(key: string, u0: number, u1: number, text: string, tags: string[]): LabelItem {
  return { key, pos: [(fx(u0) + fx(u1)) / 2, fy(1) - 0.15, 0.2], text, style: 'title', anchor: 'top', tags };
}

/** Krawędź pasa słabego sprzętu i kreska podziałki dla niej: „0”, „0,1”, „1”. */
export function shareTicks(u: number): Array<{ t: number; label: string }> {
  // kreska granicy pasów jest ważniejsza niż „0” i „1”: gdy stoi przy końcu osi, koniec traci podpis
  const out: Array<{ t: number; label: string }> = [];
  if (u >= TICK_GAP) out.push({ t: 0, label: '0' });
  out.push({ t: u, label: fmtNum(u, 2) });
  if (u <= 1 - TICK_GAP) out.push({ t: 1, label: '1' });
  return out;
}

/** Najmniejszy odstęp (ułamek osi) między kreską granicy pasów a końcem osi, przy którym oba podpisy się mieszczą. */
const TICK_GAP = 0.1;

export interface FlatSquare {
  actors: ActorSpec[];
  labels: LabelItem[];
}

/**
 * Kwadrat jednostkowy świata dwóch klas sprzętu na płasko: pas słabego (szerokość u) i mocnego,
 * w każdym pomarańczowy prostokąt o wysokości równej szansie awarii w grupie. Pod spodem oś udziałów.
 * Podpis wysokości stoi tuż nad prostokątem; gdy prostokąt sięga prawie do góry — w jego środku.
 */
export function flatHardwareSquare(u: number, rW: number, rS: number, titles: [string, string]): FlatSquare {
  const actors: ActorSpec[] = [
    flatRect('pas-slaby', 0, u, 0, 1, 'blueSoft', 0.35, 0, ['slaby'], true),
    flatRect('pas-mocny', u, 1, 0, 1, 'blueSoft', 0.35, 0, ['mocny'], true),
    flatRect('pole-slaby', 0, u, 0, rW, 'orange', 0.85, 0.02, ['awaria-slaby'], true),
    flatRect('pole-mocny', u, 1, 0, rS, 'orange', 0.85, 0.02, ['awaria-mocny'], true),
    { kind: 'axis', id: 'os-dol', from: [fx(0), fy(0), 0.05], to: [fx(1), fy(0), 0.05], ticks: shareTicks(u), title: 'udział sesji z danym sprzętem (szerokość pasa)' },
  ];
  const fill = (key: string, u0: number, u1: number, r: number, tag: string): LabelItem => {
    const high = r * FLAT_SQ.L > 6.6;
    return {
      key,
      pos: [(fx(u0) + fx(u1)) / 2, high ? fy(r / 2) : fy(r) + 0.06, 0.2],
      text: p3(r),
      style: 'value',
      color: 'orange',
      anchor: high ? 'center' : 'bottom',
      tags: [tag],
    };
  };
  const labels: LabelItem[] = [
    stripTitle('tytul-slaby', 0, u, titles[0], ['slaby']),
    stripTitle('tytul-mocny', u, 1, titles[1], ['mocny']),
    fill('wys-slaby', 0, u, rW, 'awaria-slaby'),
    fill('wys-mocny', u, 1, rS, 'awaria-mocny'),
  ];
  return { actors, labels };
}

/** Słupek „wszystkie awarie” z prawej strony kwadratu, podzielony na część słabego i mocnego sprzętu. */
export const BAR = { x0: 4.5, x1: 5.2 };
/** Wysokość podpisu części słupka: środek części, ale nie bliżej końców niż 0,07 wysokości. */
const barLabelAt = (v: number): number => Math.min(0.93, Math.max(0.07, v));

export function crashBar(weakPart: number, strongPart: number, pctD: (x: number) => string = pct, texts?: { weak: string; strong: string }): FlatSquare {
  const all = weakPart + strongPart;
  if (!(all > 0)) {
    return {
      actors: [],
      labels: [{ key: 'slupek-tytul', pos: [(BAR.x0 + BAR.x1) / 2, fy(0.5), 0.2], text: 'awarii nie ma', style: 'muted' }],
    };
  }
  const sW = weakPart / all;
  const rect = (id: string, v0: number, v1: number, color: Color, tags: string[]): PlaneSpec => ({
    kind: 'plane',
    id,
    center: [(BAR.x0 + BAR.x1) / 2, (fy(v0) + fy(v1)) / 2, 0.02],
    size: [BAR.x1 - BAR.x0, Math.max(fy(v1) - fy(v0), 1e-4)],
    normal: 'z',
    color,
    opacity: 0.9,
    tags,
    outline: true,
  });
  return {
    actors: [rect('slupek-slaby', 0, sW, 'orangeSoft', ['awaria-slaby']), rect('slupek-mocny', sW, 1, 'orange', ['awaria-mocny'])],
    labels: [
      { key: 'slupek-tytul', pos: [(BAR.x0 + BAR.x1) / 2, fy(1) + 0.15, 0.2], text: 'wszystkie awarie', style: 'title', anchor: 'bottom', tags: ['awaria'] },
      // podpis w połowie swojej części słupka, ale nie przy samym końcu (tam stoi tytuł albo oś)
      { key: 'slupek-slaby', pos: [BAR.x1 + 0.15, fy(barLabelAt(sW / 2)), 0.2], text: `na słabym: ${texts?.weak ?? pctD(sW)}`, style: 'value', anchor: 'left', tags: ['awaria-slaby'] },
      { key: 'slupek-mocny', pos: [BAR.x1 + 0.15, fy(barLabelAt(sW + (1 - sW) / 2)), 0.2], text: `na mocnym: ${texts?.strong ?? pctD(strongPart / all)}`, style: 'value', anchor: 'left', tags: ['awaria-mocny'] },
    ],
  };
}
