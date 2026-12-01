/**
 * SZABLON KARTY TESTU — układ sceny kroków i drobne pomocniki rysowania.
 *
 * Scena płaska, kamera ortograficzna; układ liczony w PIKSELACH obszaru kroków (SCENE_AREA.kroki, 684 × 631)
 * i przeliczany na jednostki przez pixels.ts. Nakładka „karta testu” (placement 'corner': 10 px od góry i od prawej)
 * ma zarezerwowany prostokąt CARD_RESERVED_PX (prawa górna kolumna); żaden pas na niego nie wchodzi:
 *   TOP    — lewa kolumna, góra: dane / kluczowy obraz karty (autor),
 *   MIDDLE — lewa kolumna, pod TOP (autor, np. trójkąt szumów, mozaika, schodki),
 *   BOTTOM — pod nakładką, na całą szerokość: świat bez efektu i histogram symulacji (szablon).
 * Rozmiar nakładki szacuje cardBox.ts (estimateTableSize) — test karty sprawdza, że mieści się w rezerwie.
 */
import { fmtNum } from '../format';
import { frameBounds, SCENE_AREA, unitsPerPixel, type PixelArea } from '../pixels';
import { axisTicks, linearScale } from '../scales';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, Color, LabelItem, Vec3 } from '../types';

export interface Band {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export const CARD_CAMERA: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 13, viewWidth: 23.4 };

/** Obszar, dla którego liczony jest układ kroków karty. */
export const CARD_AREA: PixelArea = SCENE_AREA.kroki;
/** Odstęp nakładki od krawędzi sceny (scene.css: .stage-overlays top/right 10 px). */
export const CARD_MARGIN_PX = 10;
/** Rezerwa na nakładkę „karta testu” (px). Nakładka nie może być większa (test: estimateTableSize). */
export const CARD_RESERVED_PX = { w: 290, h: 330 };

/** Prostokąt nakładki w pikselach obszaru (od lewej / od góry). */
export function cardRectPx(area: PixelArea = CARD_AREA): { x0: number; y0: number; x1: number; y1: number } {
  return { x0: area.W - CARD_MARGIN_PX - CARD_RESERVED_PX.w, y0: CARD_MARGIN_PX, x1: area.W - CARD_MARGIN_PX, y1: CARD_MARGIN_PX + CARD_RESERVED_PX.h };
}

/** Pas z granic w pikselach (od lewej i od góry kadru) dla kamery i obszaru. */
export function bandFromPx(left: number, right: number, top: number, bottom: number, cam: CameraSpec = CARD_CAMERA, area: PixelArea = CARD_AREA): Band {
  const b = frameBounds(cam, area);
  const u = unitsPerPixel(cam, area);
  return { x0: b.left + left * u, x1: b.left + right * u, y0: b.top - bottom * u, y1: b.top - top * u };
}

const CARD_X0 = cardRectPx().x0;
const CARD_Y1 = cardRectPx().y1;

/**
 * Pasy sceny kroków (jednostki sceny). MIDDLE zaczyna się pod tytułem osi pasa TOP (oś TOP: 0,9 jednostki nad jego dołem).
 * TOP i MIDDLE kończą się 16 px przed nakładką; BOTTOM zaczyna się 12 px pod nią
 * i kończy tak, żeby podpisy kresek i tytuł osi zmieściły się nad dolną krawędzią.
 */
export const BANDS: { top: Band; middle: Band; bottom: Band } = {
  top: bandFromPx(14, CARD_X0 - 16, 40, 196),
  middle: bandFromPx(14, CARD_X0 - 16, 240, CARD_Y1 - 4),
  bottom: bandFromPx(24, CARD_AREA.W - 24, CARD_Y1 + 12, CARD_AREA.H - 39),
};

/** Kamera płaska dla scen pułapek, zadań i piaskownicy (mniejszy kadr). */
export function flatCamera(viewWidth: number, viewHeight: number, center: Vec3 = [0, 0, 0]): CameraSpec {
  return { mode: 'ortho', position: [center[0], center[1], 20], target: center, viewHeight, viewWidth };
}

/** Pozioma oś wartości w pasie: aktor osi z okrągłymi kreskami. */
export function valueAxis(id: string, domain: [number, number], x0: number, x1: number, y: number, title: string, format: (v: number) => string = (v) => fmtNum(v), ticks = 6): AxisSpec {
  return { kind: 'axis', id, from: [x0, y, 0], to: [x1, y, 0], ticks: axisTicks(domain, ticks, format), title };
}

export interface DotRowsOptions {
  /** Przedrostek kluczy i id aktorów. */
  id: string;
  groups: Array<{ values: ArrayLike<number>; color: Color; name: string }>;
  domain: [number, number];
  band: Band;
  axisTitle: string;
  /** Bok klocka (domyślnie 0,26). */
  block?: number;
  format?: (v: number) => string;
}

/**
 * Rzędy klocków-sesji (wykres kropkowy) jeden nad drugim, nad wspólną osią wartości.
 * Klucz klocka `<id><grupa>-<numer>` jest stały między krokami. Zwraca aktorów oraz położenia rzędów (do znaczników autora).
 */
export function dotRows(o: DotRowsOptions): { actors: ActorSpec[]; x: (v: number) => number; rowBase: number[]; rowTop: number[]; axisY: number } {
  const block = o.block ?? 0.26;
  const axisY = o.band.y0 + 0.9;
  const x = linearScale(o.domain, [o.band.x0, o.band.x1]);
  const rows = o.groups.length;
  const span = (o.band.y1 - axisY - 0.5) / rows;
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const rowBase: number[] = [];
  const rowTop: number[] = [];
  const pitch = block * 1.06;
  o.groups.forEach((g, gi) => {
    const base = axisY + 0.35 + (rows - 1 - gi) * span;
    rowBase.push(base);
    const counts = new Map<number, number>();
    let tallest = 1;
    const cols: number[] = [];
    for (let i = 0; i < g.values.length; i++) {
      const c = Math.round((x(g.values[i]) - o.band.x0) / pitch);
      cols.push(c);
      const n = (counts.get(c) ?? 0) + 1;
      counts.set(c, n);
      tallest = Math.max(tallest, n);
    }
    const rise = Math.min(pitch, (span - 0.75) / tallest);
    const size = Math.min(block, rise / 1.04);
    const rank = new Map<number, number>();
    for (let i = 0; i < g.values.length; i++) {
      const r = rank.get(cols[i]) ?? 0;
      rank.set(cols[i], r + 1);
      items.push({ key: `${o.id}${gi}-${i}`, pos: [x(g.values[i]), base + size / 2 + r * rise, 0], size, color: g.color, tags: [`${o.id}${gi}`] });
    }
    rowTop.push(base + size + (tallest - 1) * rise);
    labels.push({ key: `${o.id}name${gi}`, pos: [o.band.x0, base + span - 0.55, 0], text: g.name, style: 'title', anchor: 'left', color: g.color, keepLit: true });
  });
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: `${o.id}-blocks`, shape: 'box', items },
    valueAxis(`${o.id}-axis`, o.domain, o.band.x0, o.band.x1, axisY, o.axisTitle, o.format),
    { kind: 'labels', id: `${o.id}-names`, items: labels },
  ];
  return { actors, x, rowBase, rowTop, axisY };
}
