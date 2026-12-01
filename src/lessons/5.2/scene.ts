/**
 * Lekcja 5.2 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec.
 *
 * Scena główna [3D]: cztery tarcze jedna za drugą wzdłuż głębi (oś z) — próby po 25, 100, 400 i 1 600 sesji,
 * od przodu do tyłu. Tarcza to płaszczyzna: w poziomie oszacowanie czasu klatki (15–25 ms), w pionie
 * oszacowanie odsetka awarii (0–30%). Pierścienie (ink) otaczają prawdę; pomarańczowa kulka = jedna próba.
 * Przez prawdę biegnie przerywana linia (ink) wzdłuż z, przez środki chmur — pomarańczowa.
 * Zestaw aktorów i klucze są stałe między krokami (puste listy, gdy czegoś nie ma).
 *
 * Sceny płaskie (piaskownica, pułapki, zadania): jedna tarcza widziana z przodu albo pas z osią czasu klatki.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { ActorSpec, AxisSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { BETA, BIG, CLASS_CRASH, CLASS_MS, CLASS_NAMES, DAILY, P7, SHARES_ALL, SHARES_BETA, SIMS, SIZES, TRUTH, meanAbsError, seMean, type Cloud, type Source } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** „przy 100 sesjach”, „przy 1 sesji”. */
export const sesjach = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
/** „z 100 sesji”, „po 1 600 sesji” (dopełniacz). */
export const sesjiDop = (n: number): string => `${fmtInt(n)} sesji`;
export const prob = (n: number): string => fmtCount(n, 'próba', 'próby', 'prób');
export const strzalow = (n: number): string => fmtCount(n, 'strzał', 'strzały', 'strzałów');
export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
/** Milisekundy: „20,05 ms”. */
export const ms = (x: number, d = 2): string => `${fmtFixed(x, d)} ms`;
/** Odsetek: „15,2%”. */
export const pct = (f: number, d = 1): string => fmtPct(f, d);
/** Punkty procentowe ze znakiem: „−4,05 punktu procentowego” (zawsze z miejscami po przecinku, więc „punktu”). */
export const pkt = (points: number, d = 2): string => `${fmtSigned(points, d)} punktu procentowego`;
/** Punkty procentowe bez znaku: „3,6 punktu procentowego” (d ≥ 1, więc zawsze „punktu”). */
export const ppt = (points: number, d = 1): string => `${fmtFixed(points, Math.max(1, d))} punktu procentowego`;
/** Różnica w ms ze znakiem: „−1,95 ms”. */
export const msSigned = (x: number, d = 2): string => `${fmtSigned(x, d)} ms`;
/** Skład sprzętu „25% / 45% / 30%” — ostatni udział jako dopełnienie do 100%. */
export function shareText(sh: readonly number[]): string {
  const a = Math.round(sh[0] * 100);
  const b = Math.round(sh[1] * 100);
  return `${a}% / ${b}% / ${100 - a - b}%`;
}
export const SOURCE_NAME: Record<Source, string> = { stacja: 'cała Stacja', beta: 'kanał beta' };

// ───────────────────────────── teksty wspólne: krok 7 i zadanie 1 ─────────────────────────────

const round2 = (x: number): number => Math.round(x * 100) / 100;
/** Przesunięcie oszacowania czasu klatki w kanale beta (ms), z liczb pokazanych z dwoma miejscami. */
export const SHIFT_MS = round2(BETA.ms) - round2(TRUTH.ms);
const BETA_SD = round2(BETA.sd);
/** Średnia odległość od prawdy bez losowania: beta przy DAILY sesjach (do treści predykcji). */
export const MAD_BETA_DAILY = meanAbsError(BETA.ms - TRUTH.ms, seMean(BETA.sd, DAILY));
/** Błąd standardowy oszacowania z BIG sesji beta. */
export const SE_BETA_BIG = BETA_SD / Math.sqrt(BIG);

export function answerReveal(answer: unknown, truth: number): { truthText: string; verdict: 'trafione' | 'blisko' | 'daleko'; comment: string } {
  const a = Number(answer);
  const miss = Math.abs(a - truth);
  const verdict = miss <= P7.hit ? 'trafione' : miss <= P7.near ? 'blisko' : 'daleko';
  const naive = MAD_BETA_DAILY / Math.sqrt(BIG / DAILY);
  const shift = ms(Math.abs(SHIFT_MS));
  const comment =
    verdict !== 'trafione' && Math.abs(a - naive) <= P7.hit
      ? `Podzieliłeś całość przez pierwiastek z ${fmtInt(BIG / DAILY)} — tak maleje tylko błąd losowy. Przesunięcie ${shift} zostaje przy każdej liczebności.`
      : verdict === 'trafione'
        ? `Trafione: przy ${sesjach(BIG)} z beta typowy błąd losowy jest mały (${ms(SE_BETA_BIG)}), więc średnia odległość od prawdy to prawie samo przesunięcie ${shift}.`
        : `Przesunięcie ${shift} nie zależy od liczebności, a typowy błąd losowy przy ${sesjach(BIG)} to tylko ${ms(SE_BETA_BIG)} — średnia odległość od prawdy to prawie samo przesunięcie.`;
  return { truthText: `${ms(truth)} — średnio z ${prob(SIMS)} po ${sesjiDop(BIG)} z beta`, verdict, comment };
}

export const ANSWER_HINTS: [string, string, string] = [
  'Z czego składa się błąd oszacowania? Która część zależy od liczebności próby?',
  `Przesunięcie ${msSigned(SHIFT_MS)} nie zależy od liczebności. Typowy błąd losowy (błąd standardowy) spada z ${ms(seMean(BETA_SD, DAILY))} przy ${sesjach(DAILY)} do ${ms(SE_BETA_BIG)} przy ${sesjach(BIG)}.`,
  `Przy ${sesjach(BIG)}: błąd standardowy = ${fmtFixed(BETA_SD, 2)} / ${fmtFixed(Math.sqrt(BIG), 2)} = ${fmtFixed(SE_BETA_BIG, 2)} ms, a przesunięcie ${ms(Math.abs(SHIFT_MS))} — ponad ${krotnie(Math.floor(Math.abs(SHIFT_MS) / SE_BETA_BIG))} więcej. Średnia odległość od prawdy to więc prawie samo przesunięcie: ok. ${ms(Math.abs(SHIFT_MS))}, tyle co przy ${sesjach(DAILY)}.`,
];
/** „z całej Stacji”, „z kanału beta”. */
export const SOURCE_FROM: Record<Source, string> = { stacja: 'z całej Stacji', beta: 'z kanału beta' };

// ───────────────────────────── układ tarcz ─────────────────────────────

/** Środek osi czasu klatki (ms) i skala: 1 ms = 0,6 jednostki; 1 punkt procentowy = 0,2 jednostki. */
const MS_MID = 20;
const PER_MS = 0.6;
const PER_PT = 0.2;
export const MS_DOMAIN: [number, number] = [15, 25];
export const PCT_DOMAIN: [number, number] = [0, 0.3];
export const xOf = (v: number): number => (v - MS_MID) * PER_MS;
export const yOf = (f: number): number => f * 100 * PER_PT;
export const DIAL = { w: (MS_DOMAIN[1] - MS_DOMAIN[0]) * PER_MS, h: yOf(PCT_DOMAIN[1]) };
/** Głębokość tarcz: od przodu (25 sesji) do tyłu (1 600). */
export const DIAL_Z = [7.5, 2.5, -2.5, -7.5];
const TX = xOf(TRUTH.ms);
const TY = yOf(TRUTH.crash);
const SHOT = 0.17;
const RINGS = [0.6, 1.2, 1.8];

/** Kamera główna: z przodu-z prawej, ok. 30° w bok i 20° z góry. */
const MAIN_TARGET: Vec3 = [-0.9, 3.1, 0];
const MAIN_DIST = 29;
const YAW = (30 * Math.PI) / 180;
const PITCH = (20 * Math.PI) / 180;
export const CAM_MAIN: CameraSpec = {
  mode: 'persp',
  position: [
    MAIN_TARGET[0] + MAIN_DIST * Math.cos(PITCH) * Math.sin(YAW),
    MAIN_TARGET[1] + MAIN_DIST * Math.sin(PITCH),
    MAIN_TARGET[2] + MAIN_DIST * Math.cos(PITCH) * Math.cos(YAW),
  ],
  target: MAIN_TARGET,
  fov: 34,
  viewWidth: 17,
};
/** Widok z boku: patrzymy wzdłuż osi x — pionowo awarie, w poziomie liczebność (z przodu z lewej). */
export const CAM_SIDE: CameraSpec = { mode: 'persp', position: [32, 3.4, 0], target: [0, 3.4, 0], fov: 34, viewWidth: 22 };

function ringSeries(z: number, r: number, key: string): LineSeries {
  const pts: Vec3[] = [];
  for (let k = 0; k <= 48; k++) {
    const a = (2 * Math.PI * k) / 48;
    pts.push([TX + r * Math.cos(a), TY + r * Math.sin(a), z + 0.02]);
  }
  return { key, points: pts, color: 'ink', width: 1.2, opacity: 0.55, tags: ['prawda'] };
}
const RING_SERIES: LineSeries[] = DIAL_Z.flatMap((z, k) => RINGS.map((r, j) => ringSeries(z, r, `r${k}-${j}`)));

/** Kulki jednej tarczy (pamięć podręczna po tablicy strzałów — klatki animacji nie formatują od nowa). */
const shotCache = new WeakMap<Float64Array, BlockItem[]>();
export function shotItems(source: Source, k: number, c: Cloud, z = DIAL_Z[k]): BlockItem[] {
  const hit = shotCache.get(c.ms);
  if (hit && hit[0]?.pos[2] === z + 0.06) return hit;
  const out: BlockItem[] = [];
  const what = `${sesji(c.n)} ${SOURCE_FROM[source]}`;
  for (let i = 0; i < c.ms.length; i++) {
    const f = c.crashes[i] / c.n;
    out.push({
      key: `${source}-${k}-${i}`,
      pos: [xOf(c.ms[i]), yOf(f), z + 0.06],
      size: SHOT,
      color: 'orange',
      tags: ['strzaly', `n${k}`],
      info: `próba ${i + 1}: ${what} — czas klatki ${ms(c.ms[i])}, awarie ${pct(f, 2)}`,
    });
  }
  shotCache.set(c.ms, out);
  return out;
}

/** Punkty środków chmur (dla pomarańczowej linii). */
export interface Center {
  k: number;
  cx: number;
  cy: number;
}

export interface DialsOptions {
  shots: BlockItem[];
  /** Środki chmur na tarczach, przez które biegnie pomarańczowa linia (puste — bez linii). */
  centers: Center[];
  centersOpacity?: number;
  title: string;
  camera: CameraSpec;
  /** Krycie osi widoku głównego i osi widoku z boku (przejazd kamery). */
  mainAxes: number;
  sideAxes: number;
  caption: string;
  overlays?: OverlaySpec[];
  emphasize?: string[];
  labelOpacity?: number;
}

const ticksMs = [15, 20, 25];
const ticksPct = [0, 0.15, 0.3];

function mainAxes(opacity: number): AxisSpec[] {
  const z = DIAL_Z[0] + 0.05;
  const x0 = -DIAL.w / 2;
  return [
    {
      kind: 'axis',
      id: 'os-x',
      from: [x0, 0, z],
      to: [DIAL.w / 2, 0, z],
      ticks: ticksMs.map((v) => ({ t: (v - MS_DOMAIN[0]) / (MS_DOMAIN[1] - MS_DOMAIN[0]), label: fmtInt(v) })),
      title: 'czas klatki (ms)',
      opacity,
    },
    {
      kind: 'axis',
      id: 'os-y',
      from: [x0, 0, z],
      to: [x0, DIAL.h, z],
      ticks: ticksPct.map((v) => ({ t: v / PCT_DOMAIN[1], label: fmtPct(v) })),
      tickDir: [-1, 0, 0],
      title: 'odsetek awarii',
      opacity,
    },
  ];
}

const SIDE_Z: [number, number] = [9.6, -9.6];
function sideAxes(opacity: number): AxisSpec[] {
  return [
    {
      kind: 'axis',
      id: 'os-n',
      from: [0, -0.05, SIDE_Z[0]],
      to: [0, -0.05, SIDE_Z[1]],
      ticks: DIAL_Z.map((z, k) => ({ t: (SIDE_Z[0] - z) / (SIDE_Z[0] - SIDE_Z[1]), label: fmtInt(SIZES[k]) })),
      title: 'liczebność próby (sesje)',
      opacity,
    },
    {
      kind: 'axis',
      id: 'os-y-bok',
      from: [0, 0, SIDE_Z[0]],
      to: [0, DIAL.h, SIDE_Z[0]],
      ticks: ticksPct.map((v) => ({ t: v / PCT_DOMAIN[1], label: fmtPct(v) })),
      tickDir: [-1, 0, 0],
      opacity,
    },
  ];
}

/** Tytuły tarcz i podpis trybu. */
export function dialLabels(title: string, opacity = 1): LabelItem[] {
  const out: LabelItem[] = SIZES.map((n, k) => ({
    key: `tarcza-${k}`,
    pos: [DIAL.w / 2, DIAL.h + 0.3, DIAL_Z[k]] as Vec3,
    text: sesji(n),
    style: 'title' as const,
    anchor: 'bottom' as const,
    tags: [`n${k}`],
    keepLit: true,
  }));
  out.push({ key: 'tryb', pos: [0, DIAL.h + 2.4, 0], text: title, style: 'value', color: 'orange', anchor: 'bottom', keepLit: true, opacity });
  return out;
}

export function dialsScene(o: DialsOptions): SceneSpec {
  const lines: LineSeries[] = [
    ...RING_SERIES,
    { key: 'prawda', points: [[TX, TY, SIDE_Z[0]], [TX, TY, SIDE_Z[1]]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] },
  ];
  if (o.centers.length > 1) {
    lines.push({
      key: 'srodki',
      points: o.centers.map((c) => [xOf(c.cx), yOf(c.cy), DIAL_Z[c.k] + 0.08] as Vec3),
      color: 'orange',
      width: 3,
      opacity: o.centersOpacity ?? 1,
      tags: ['srodki'],
    });
  }
  const actors: ActorSpec[] = [
    ...DIAL_Z.map((z, k): ActorSpec => ({ kind: 'plane', id: `tarcza-${k}`, center: [0, DIAL.h / 2, z], size: [DIAL.w, DIAL.h], normal: 'z', color: 'floor', opacity: 0.5, outline: true, tags: [`n${k}`] })),
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'blocks', id: 'strzaly', shape: 'sphere', items: o.shots },
    ...mainAxes(o.mainAxes),
    ...sideAxes(o.sideAxes),
    { kind: 'labels', id: 'podpisy', items: dialLabels(o.title, o.labelOpacity ?? 1) },
  ];
  return {
    camera: o.camera,
    actors,
    caption: o.caption,
    ...(o.overlays ? { overlays: o.overlays } : {}),
    ...(o.emphasize ? { emphasize: o.emphasize } : {}),
  };
}

/** Tabela składu sprzętu (krok 5). */
export function compositionTable(): OverlaySpec {
  const pc = (v: number): string => fmtPct(v);
  return {
    kind: 'table',
    id: 'sklad',
    title: 'Skład sprzętu i klasy',
    placement: 'corner-left',
    columns: [...CLASS_NAMES],
    rows: [
      { header: 'cała Stacja', cells: SHARES_ALL.map((v) => ({ text: pc(v), tag: 'stacja' })) },
      { header: 'kanał beta', cells: SHARES_BETA.map((v) => ({ text: pc(v), tag: 'beta', strong: true })) },
      { header: 'czas klatki klasy', cells: CLASS_MS.map((v) => ({ text: `${fmtInt(v)} ms` })) },
      { header: 'awarie w klasie', cells: CLASS_CRASH.map((v) => ({ text: pc(v) })) },
    ],
  };
}

// ───────────────────────────── sceny płaskie ─────────────────────────────

/** Jedna tarcza z przodu (piaskownica, zadanie 1). */
export const CAM_FRONT: CameraSpec = { mode: 'ortho', position: [0, DIAL.h / 2 - 0.2, 30], target: [0, DIAL.h / 2 - 0.2, 0], viewHeight: 9.4, viewWidth: 10.4 };

export interface FrontOptions {
  shots: BlockItem[];
  /** Środek strzałów (pomarańczowy krzyżyk). */
  center: { cx: number; cy: number } | null;
  title: string;
  caption: string;
  camera?: CameraSpec;
}

function cross(key: string, x: number, y: number, r: number, color: 'orange' | 'ink', tags: string[]): LineSeries[] {
  return [
    { key: `${key}-h`, points: [[x - r, y, 0.2], [x + r, y, 0.2]], color, width: 3, tags },
    { key: `${key}-v`, points: [[x, y - r, 0.2], [x, y + r, 0.2]], color, width: 3, tags },
  ];
}

export function frontScene(o: FrontOptions): SceneSpec {
  const lines: LineSeries[] = RINGS.map((r, j) => ringSeries(0, r, `r-${j}`));
  lines.push(...cross('prawda', TX, TY, 0.35, 'ink', ['prawda']));
  if (o.center) lines.push(...cross('srodek', xOf(o.center.cx), yOf(o.center.cy), 0.35, 'orange', ['srodek']));
  const z = 0.05;
  const axes: AxisSpec[] = [
    {
      kind: 'axis',
      id: 'os-x',
      from: [-DIAL.w / 2, 0, z],
      to: [DIAL.w / 2, 0, z],
      ticks: ticksMs.map((v) => ({ t: (v - MS_DOMAIN[0]) / (MS_DOMAIN[1] - MS_DOMAIN[0]), label: fmtInt(v) })),
      title: 'oszacowanie czasu klatki (ms)',
    },
    {
      kind: 'axis',
      id: 'os-y',
      from: [-DIAL.w / 2, 0, z],
      to: [-DIAL.w / 2, DIAL.h, z],
      ticks: ticksPct.map((v) => ({ t: v / PCT_DOMAIN[1], label: fmtPct(v) })),
      tickDir: [-1, 0, 0],
      title: 'odsetek awarii',
    },
  ];
  return {
    camera: o.camera ?? CAM_FRONT,
    actors: [
      { kind: 'plane', id: 'tarcza', center: [0, DIAL.h / 2, 0], size: [DIAL.w, DIAL.h], normal: 'z', color: 'floor', opacity: 0.5, outline: true },
      { kind: 'lines', id: 'linie', series: lines },
      { kind: 'blocks', id: 'strzaly', shape: 'sphere', items: o.shots },
      ...axes,
      { kind: 'labels', id: 'podpisy', items: [{ key: 'tytul', pos: [0, DIAL.h + 0.75, 0], text: o.title, style: 'title', anchor: 'bottom', keepLit: true }] },
    ],
    caption: o.caption,
  };
}

/** Kulki tarczy płaskiej (bez głębi). */
export function frontShots(source: Source, c: Cloud, count = c.ms.length): BlockItem[] {
  return shotItems(source, 9, c, 0).slice(0, count);
}

/**
 * Pas: oś czasu klatki w poziomie, kolejne próby (albo dni) jedna nad drugą. Prawda — przerywana pionowa
 * linia (ink), środek wyników — pomarańczowa. Pułapki 2–3 i zadanie 1.
 */
export interface StripOptions {
  values: ArrayLike<number>;
  domain: [number, number];
  /** Opis wiersza po najechaniu, np. „dzień 3”. */
  rowName: (i: number) => string;
  title: string;
  caption: string;
  /** Zakres ± dookoła punktu (pułapka 1) — połowa szerokości w ms. */
  halfWidth?: number;
  /** Tytuł osi poziomej. */
  axisTitle?: string;
  cameraWidth?: number;
}

export const STRIP = { w: 16, h: 7.4, y0: -3.6 };
export const CAM_STRIP: CameraSpec = { mode: 'ortho', position: [0, 0.3, 30], target: [0, 0.3, 0], viewHeight: 11.2, viewWidth: 19.6 };

export function stripScene(o: StripOptions): SceneSpec {
  const n = o.values.length;
  const sx = (v: number): number => -STRIP.w / 2 + ((v - o.domain[0]) / (o.domain[1] - o.domain[0])) * STRIP.w;
  const rowY = (i: number): number => STRIP.y0 + 0.5 + (n <= 1 ? STRIP.h / 2 - 0.5 : (i * (STRIP.h - 1)) / (n - 1));
  const items: BlockItem[] = [];
  const bars: BlockItem[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = o.values[i];
    sum += v;
    const x = Math.min(STRIP.w / 2 + 0.3, Math.max(-STRIP.w / 2 - 0.3, sx(v)));
    items.push({ key: `p${i}`, pos: [x, rowY(i), 0.1], size: 0.3, color: 'orange', tags: ['strzaly'], info: `${o.rowName(i)}: ${ms(v)}` });
    if (o.halfWidth !== undefined) {
      const a = sx(v - o.halfWidth);
      const b = sx(v + o.halfWidth);
      bars.push({ key: `z${i}`, pos: [(a + b) / 2, rowY(i), 0], size: [Math.max(0.04, b - a), 0.16, 0.05], color: 'orangeSoft', tags: ['zakres'], info: `${o.rowName(i)}: od ${ms(v - o.halfWidth)} do ${ms(v + o.halfWidth)}` });
    }
  }
  const center = n > 0 ? sum / n : TRUTH.ms;
  const top = STRIP.y0 + STRIP.h;
  const lines: LineSeries[] = [
    { key: 'prawda', points: [[sx(TRUTH.ms), STRIP.y0, 0.2], [sx(TRUTH.ms), top, 0.2]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] },
  ];
  if (n > 1) lines.push({ key: 'srodek', points: [[sx(center), STRIP.y0, 0.15], [sx(center), top, 0.15]], color: 'orange', width: 3, tags: ['srodek'] });
  const span = o.domain[1] - o.domain[0];
  const step = span > 6 ? 2 : 1;
  const ticks: number[] = [];
  for (let v = Math.ceil(o.domain[0]); v <= o.domain[1] + 1e-9; v += step) ticks.push(v);
  return {
    camera: { ...CAM_STRIP, ...(o.cameraWidth ? { viewWidth: o.cameraWidth } : {}) },
    actors: [
      { kind: 'plane', id: 'tlo', center: [0, STRIP.y0 + STRIP.h / 2, -0.1], size: [STRIP.w, STRIP.h], normal: 'z', color: 'floor', opacity: 0.6 },
      { kind: 'blocks', id: 'zakresy', shape: 'box', items: bars },
      { kind: 'blocks', id: 'strzaly', shape: 'sphere', items },
      { kind: 'lines', id: 'linie', series: lines },
      {
        kind: 'axis',
        id: 'os-x',
        from: [-STRIP.w / 2, STRIP.y0, 0],
        to: [STRIP.w / 2, STRIP.y0, 0],
        ticks: ticks.map((v) => ({ t: (v - o.domain[0]) / span, label: fmtInt(v) })),
        title: o.axisTitle ?? 'oszacowanie średniego czasu klatki (ms)',
      },
      {
        kind: 'labels',
        id: 'podpisy',
        items: [
          { key: 'tytul', pos: [-STRIP.w / 2, top + 1.5, 0], text: o.title, style: 'title', anchor: 'left', keepLit: true },
          { key: 'prawda', pos: [sx(TRUTH.ms), top + 0.2, 0], text: `prawda ${ms(TRUTH.ms)}`, style: 'normal', anchor: 'bottom', tags: ['prawda'] },
        ],
      },
    ],
    caption: o.caption,
  };
}
