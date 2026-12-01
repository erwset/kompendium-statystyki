/**
 * Lekcja 1.1 — budowa obrazu: belka z klockami-sesjami, punkt podparcia, odchylenia i ślad średniej bieżącej.
 * Czyste funkcje: opis wyglądu (BeamLook) → SceneSpec.
 *
 * Układ (jednostki sceny):
 *   - oś długości sesji leży na y = 0 od x = −10 do x = 10 (0…D minut); przy osi 0–25 minuta to 0,8 jednostki,
 *     czyli dokładnie szerokość klocka — sesje różniące się o minutę stoją obok siebie;
 *   - belka to gruba linia na wysokości BEAM_Y, obracana wokół punktu podparcia (przechył symboliczny);
 *     klocki jadą razem z belką, same się nie obracają (pozycja = punkt na nachylonej linii + pół klocka w górę);
 *   - punkt podparcia = trójkąt z linii od osi do belki + mały walec (kolor accent = średnia);
 *   - w głąb sceny (−z) rośnie ślad średniej bieżącej: po k-tej sesji kulka na głębokości k.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { stackLevels } from './model';

// ───────────────────────────── odmiany i liczby ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Dopełniacz: „z 1 sesji”, „z 10 sesji” (ta sama forma przy każdej liczbie). */
export const sesjiDop = (n: number): string => `${fmtInt(n)} sesji`;
/** Miejscownik: „po 1 sesji”, „po 10 sesjach”. */
export const sesjachMsc = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'sesji' : 'sesjach'}`;
/** Minuty: do dwóch miejsc, bez zbędnych zer („12 min”, „21,82 min”). */
export const minTxt = (v: number): string => `${fmtNum(v, 2)} min`;
/** Długość sesji na klocku: do jednego miejsca. */
export const valTxt = (v: number): string => fmtNum(v, 1);

// ───────────────────────────── układ ─────────────────────────────

export const AX = { x0: -10, x1: 10 };
export const BEAM_Y = 4;
export const BLOCK = 0.8;
const BEAM_HALF = 0.06;
const TRAIL_DEPTH = 11;
const DEV_ROW0 = 1.55;
const DEV_ROW = 0.42;

export const xOf = (v: number, D: number): number => AX.x0 + (v / D) * (AX.x1 - AX.x0);

/** Kamera kroków i piaskownicy: z przodu, lekko z góry i z prawej; belka czytelna, ślad widoczny w perspektywie. */
export const CAM_FRONT: CameraSpec = { mode: 'persp', position: [6, 12, 22], target: [0.4, 3.4, -4], fov: 34, viewWidth: 23.5 };
/** Widok śladu z góry: numer sesji rośnie w górę ekranu, średnia w prawo. */
export const CAM_TOP: CameraSpec = { mode: 'persp', position: [0, 36, -5.2], target: [0, 0, -5.2], fov: 34, viewWidth: 23.5 };
/** Kamera płaska (pułapki, zadania). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 3.2, 30], target: [0, 3.2, 0], viewHeight: 13, viewWidth: 23 };

// ───────────────────────────── opis wyglądu ─────────────────────────────

export interface BeamLook {
  /** Długości sesji na belce (min), w kolejności zapisu. */
  values: number[];
  /** Długość osi (min). */
  D: number;
  /** Położenie punktu podparcia (min) i jego krycie (0 = brak podparcia). */
  fulcrum: number;
  fulcrumOpacity: number;
  /** Przechył belki w stopniach (dodatni = lewy koniec w dół). */
  tilt: number;
  /** Krycie dwóch podpórek na końcach belki (przed pojawieniem się punktu podparcia). */
  posts: number;
  /** Wyróżnione (pomarańczowe) klocki. */
  orange?: (i: number) => boolean;
  /** Dodatkowe etykiety klocka (np. 'krotsze'). */
  tagsOf?: (i: number) => string[];
  /** Klocek w trakcie spadania: podniesienie nad miejsce na belce i krycie. */
  drop?: (i: number) => { dy: number; opacity: number };
  /** Podpisy wartości nad klockami (gdy klocki stoją obok siebie, nie piętrowo). */
  showValues: boolean;
  /** Rozmiar klocka (domyślnie 0,8). */
  size?: number;
  /** Ślad średniej bieżącej: średnie po 1…n sesjach, liczba widocznych kulek i liczba punktów linii (stała). */
  trail?: { means: number[]; count: number; cap: number; labels: 'last' | 'all' | 'none' };
  /** Odcinki odchyleń od średniej (krok 4). */
  deviations?: { opacity: number };
  /** Podpis pod osią (np. „10 sesji z Holu”). */
  footer?: string;
  /** Podpis przy podparciu. */
  fulcrumText?: string;
  /** Typ użytkownika: znacznik przy osi. */
  guess?: { value: number; text: string };
  /** Licznik nad belką. */
  counter?: { text: string; opacity: number };
  /** Własny podpis nad klockiem (np. „brak” zamiast długości); undefined = podpis zwykły. */
  labelOf?: (i: number) => string | undefined;
  /** Widok z góry: kreski osi odstają w stronę dołu ekranu (+z), podpisów wartości nad klockami nie ma. */
  topView?: boolean;
  camera: CameraSpec;
  caption: string;
  emphasize?: string[];
}

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** Punkt na belce nad wartością v (przed przechyłem: x(v)), po obrocie wokół podparcia. */
export function beamPoint(v: number, l: Pick<BeamLook, 'D' | 'fulcrum' | 'tilt'>): Vec3 {
  const xf = xOf(l.fulcrum, l.D);
  const u = xOf(v, l.D) - xf;
  const a = rad(-l.tilt);
  return [xf + u * Math.cos(a), BEAM_Y + u * Math.sin(a), 0];
}

/** Klocki-sesje na belce (położenia piętrowe liczone przed przechyłem). */
export function blockItems(l: BeamLook): BlockItem[] {
  const size = l.size ?? BLOCK;
  const xs = l.values.map((v) => xOf(v, l.D));
  const levels = stackLevels(xs, size);
  return l.values.map((v, i) => {
    const p = beamPoint(v, l);
    const d = l.drop?.(i) ?? { dy: 0, opacity: 1 };
    const orange = l.orange?.(i) ?? false;
    return {
      key: i,
      pos: [p[0], p[1] + BEAM_HALF + size / 2 + levels[i] * size + d.dy, 0],
      size,
      color: (orange ? 'orange' : 'blue') as Color,
      opacity: d.opacity,
      tags: ['sesje', `s${i + 1}`, ...(l.tagsOf?.(i) ?? [])],
      info: `sesja ${fmtInt(i + 1)}: ${minTxt(v)}`,
    };
  });
}

function beamSeries(l: BeamLook): LineSeries[] {
  const left = beamPoint(-0.4 * (l.D / 20), l);
  const right = beamPoint(l.D + 0.4 * (l.D / 20), l);
  const xf = xOf(l.fulcrum, l.D);
  const out: LineSeries[] = [
    { key: 'belka', points: [left, right], color: 'ink', width: 7, tags: ['belka'] },
    {
      key: 'podparcie',
      points: [
        [xf - 0.55, 0, 0.05],
        [xf, BEAM_Y - BEAM_HALF, 0.05],
        [xf + 0.55, 0, 0.05],
        [xf - 0.55, 0, 0.05],
      ],
      color: 'accent',
      width: 3,
      opacity: l.fulcrumOpacity,
      tags: ['srednia'],
    },
    {
      key: 'podporka-l',
      points: [
        [left[0], 0, 0],
        [left[0], left[1], 0],
      ],
      color: 'muted',
      width: 3,
      opacity: l.posts,
    },
    {
      key: 'podporka-p',
      points: [
        [right[0], 0, 0],
        [right[0], right[1], 0],
      ],
      color: 'muted',
      width: 3,
      opacity: l.posts,
    },
  ];
  return out;
}

/** Ślad: punkty od 1 do cap; niewidoczne zbiegają się w ostatnim widocznym (stała liczba punktów linii). */
function trailParts(l: BeamLook): { series: LineSeries[]; dots: BlockItem[]; labels: LabelItem[] } {
  const t = l.trail;
  if (!t) return { series: [], dots: [], labels: [] };
  const dz = Math.min(1, TRAIL_DEPTH / Math.max(1, t.cap));
  const shown = Math.max(0, Math.min(t.count, t.means.length));
  const pt = (k: number): Vec3 => [xOf(t.means[k - 1], l.D), BEAM_Y, -k * dz];
  const points: Vec3[] = [];
  for (let k = 1; k <= t.cap; k++) points.push(shown >= 1 ? pt(Math.min(k, Math.max(1, Math.floor(shown)))) : [xOf(l.fulcrum, l.D), BEAM_Y, -dz]);
  const dots: BlockItem[] = [];
  const labels: LabelItem[] = [];
  const full = Math.floor(shown);
  for (let k = 1; k <= full; k++) {
    dots.push({ key: k, pos: pt(k), size: 0.32, color: 'accent', tags: ['slad', `slad-${k}`], info: `średnia po ${sesjachMsc(k)}: ${minTxt(t.means[k - 1])}` });
    if (t.labels === 'all' || (t.labels === 'last' && k === full)) {
      labels.push({
        key: `slad-${k}`,
        pos: [pt(k)[0] + 0.35, BEAM_Y, -k * dz],
        text: t.labels === 'all' ? `${fmtInt(k)}: ${fmtFixed(t.means[k - 1], 2)}` : `po ${sesjachMsc(k)}: ${minTxt(t.means[k - 1])}`,
        style: t.labels === 'all' ? 'muted' : 'normal',
        color: 'accent',
        anchor: 'left',
        tags: [`slad-${k}`],
      });
    }
  }
  return { series: shown >= 1 ? [{ key: 'slad', points, color: 'accent', width: 2, opacity: 0.8, tags: ['slad'] }] : [], dots, labels };
}

/** Krok 4: od każdego klocka do podparcia odcinek ze znakiem, w osobnym wierszu nad belką. */
function deviationParts(l: BeamLook, m: number): { series: LineSeries[]; labels: LabelItem[] } {
  const dv = l.deviations;
  if (!dv) return { series: [], labels: [] };
  const order = l.values.map((_v, i) => i).sort((a, b) => l.values[a] - l.values[b] || a - b);
  const xm = xOf(m, l.D);
  const top = BEAM_Y + DEV_ROW0 + (order.length - 1) * DEV_ROW;
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  order.forEach((i, j) => {
    const v = l.values[i];
    const d = v - m;
    const y = BEAM_Y + DEV_ROW0 + j * DEV_ROW;
    const x = xOf(v, l.D);
    const sign = d < -1e-9 ? 'lewe' : d > 1e-9 ? 'prawe' : 'zero';
    if (sign !== 'zero') {
      series.push({
        key: `odch-${i}`,
        points: [
          [x, y, 0.1],
          [xm, y, 0.1],
        ],
        color: d < 0 ? 'orange' : 'blue',
        width: 3,
        opacity: dv.opacity,
        tags: [`s${i + 1}`, 'odchylenia', sign],
      });
    }
    labels.push({
      key: `odch-${i}`,
      pos: [sign === 'zero' ? x : x + (d < 0 ? -0.12 : 0.12), y, 0.1],
      text: sign === 'zero' ? '0' : fmtSigned(d, 0),
      style: 'muted',
      color: d < 0 ? 'orange' : d > 0 ? 'blue' : 'ink',
      anchor: sign === 'zero' ? 'bottom' : d < 0 ? 'right' : 'left',
      tags: [`s${i + 1}`, sign],
      opacity: dv.opacity,
    });
  });
  series.push({
    key: 'odch-os',
    points: [
      [xm, BEAM_Y, 0.08],
      [xm, top + 0.3, 0.08],
    ],
    color: 'accent',
    width: 2,
    dashed: true,
    opacity: dv.opacity,
    tags: ['srednia'],
  });
  const neg = l.values.filter((v) => v < m - 1e-9);
  const pos = l.values.filter((v) => v > m + 1e-9);
  const sumNeg = neg.reduce((a, v) => a + (v - m), 0);
  const sumPos = pos.reduce((a, v) => a + (v - m), 0);
  labels.push(
    { key: 'odch-lewe', pos: [xm - 0.3, top + 0.75, 0.1], text: `lewe razem: ${fmtSigned(sumNeg, 0)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['lewe'], opacity: dv.opacity },
    { key: 'odch-prawe', pos: [xm + 0.3, top + 0.75, 0.1], text: `prawe razem: ${fmtSigned(sumPos, 0)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['prawe'], opacity: dv.opacity },
  );
  return { series, labels };
}

/** Cały obraz belki. */
export function beamScene(l: BeamLook): SceneSpec {
  const size = l.size ?? BLOCK;
  const blocks = blockItems(l);
  const m = l.values.length > 0 ? l.values.reduce((a, v) => a + v, 0) / l.values.length : 0;
  const trail = trailParts(l);
  const dev = deviationParts(l, m);
  const xf = xOf(l.fulcrum, l.D);
  const labels: LabelItem[] = [];
  const levels = stackLevels(
    l.values.map((v) => xOf(v, l.D)),
    size,
  );
  const stacked = levels.some((k) => k > 0);
  l.values.forEach((v, i) => {
    const orange = l.orange?.(i) ?? false;
    const plain = l.showValues && !stacked;
    if ((!plain && !orange) || l.topView) return;
    const b = blocks[i];
    const top = b.pos[1] + size / 2;
    const d = l.drop?.(i) ?? { dy: 0, opacity: 1 };
    labels.push({
      key: `v-${i}`,
      pos: [b.pos[0], top + 0.12, 0],
      text: l.labelOf?.(i) ?? (orange && !plain ? minTxt(v) : valTxt(v)),
      style: orange ? 'value' : 'muted',
      color: orange ? 'orange' : 'ink',
      anchor: 'bottom',
      tags: [`s${i + 1}`],
      opacity: d.opacity,
    });
  });
  if (l.fulcrumOpacity > 0.05 && l.fulcrumText) {
    labels.push({ key: 'podparcie', pos: [xf + 0.45, BEAM_Y * 0.42, 0.1], text: l.fulcrumText, style: 'value', color: 'accent', anchor: 'left', tags: ['srednia'], opacity: l.fulcrumOpacity });
  }
  const guessLines: LineSeries[] = [];
  if (l.guess) {
    const xg = xOf(l.guess.value, l.D);
    guessLines.push({
      key: 'typ',
      points: [
        [xg, 0, 0.15],
        [xg, 0.9, 0.15],
      ],
      color: 'ink',
      width: 2,
      dashed: true,
      tags: ['typ'],
    });
    labels.push({ key: 'typ', pos: [xg, 0.95, 0.15], text: l.guess.text, style: 'muted', anchor: xg > xf ? 'left' : 'right', tags: ['typ'] });
  }
  if (l.footer) labels.push({ key: 'stopka', pos: [0, -3.1, 0], text: l.footer, style: 'title', tags: ['sesje'] });
  if (l.counter) labels.push({ key: 'licznik', pos: [0, BEAM_Y + 4.6, 0], text: l.counter.text, style: 'value', color: 'accent', tags: ['krotsze'], opacity: l.counter.opacity, keepLit: true });
  labels.push(...trail.labels, ...dev.labels);

  const axisLen = l.D;
  const actors: ActorSpec[] = [
    {
      kind: 'axis',
      id: 'os',
      from: [AX.x0, 0, 0],
      to: [AX.x1, 0, 0],
      ticks: axisTicks([0, axisLen], 5, (v) => fmtInt(v)),
      ...(l.topView ? { tickDir: [0, 0, 1] as Vec3 } : {}),
      title: 'długość sesji (min)',
    },
    { kind: 'lines', id: 'linie', series: [...beamSeries(l), ...guessLines, ...dev.series, ...trail.series] },
    { kind: 'blocks', id: 'klocki', shape: 'box', items: blocks },
    {
      kind: 'blocks',
      id: 'walec',
      shape: 'cylinder',
      items: [{ key: 'walec', pos: [xf, BEAM_Y - BEAM_HALF, 0], size: [0.45, 0.25, 0.45], color: 'accent', opacity: l.fulcrumOpacity, tags: ['srednia'], info: 'punkt podparcia' }],
    },
    { kind: 'blocks', id: 'slad', shape: 'sphere', items: trail.dots },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: l.camera, actors, caption: l.caption, ...(l.emphasize ? { emphasize: l.emphasize } : {}) };
}
