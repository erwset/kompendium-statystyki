/**
 * Lekcja 5.11 — sceny płaskie: wykres 28 dni (zapisane niebieskie, odtworzone pomarańczowe, prawda przerywana,
 * pionowa kreska zmiany), słupki godzin z limitem i dwa pasy sesji. Niebieski = to, co jest w tabeli; pomarańczowy =
 * wynik naszej pracy z wag (wyjątek części 5, opisany podpisami na wykresie).
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { CRASHES, DAYS, HOURLY, HOURS, NIGHT_HOUR, OTHERS, PCT_DIGITS, PEAK_HOUR, HOURLY_LIMIT, type Kept, hourText } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 22 };
/** Oś pionowa ≥ ok. 95 px od lewej krawędzi (tytuł osi ~175 px, wyśrodkowany nad osią). */
export const AX = -7.6;
const X1 = 10.4;
const W = X1 - AX;
const Y0 = -2.5;
const H = 7;

/** Skala osi pionowej wykresu dziennego: nominalna, a gdy dane ją przekraczają — najbliższa „okrągła” większa. */
export function axisMaxFor(values: readonly number[], nominal: number): number {
  const top = Math.max(...values) * 1.05;
  if (!(top > nominal)) return nominal;
  const mag = 10 ** Math.floor(Math.log10(top));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((m) => m * mag).find((v) => v >= top) ?? 10 * mag;
}

const yOf = (v: number, max: number): number => Y0 + Math.min(Math.max(v / max, 0), 1) * H;
export const dayX = (d: number): number => AX + ((d - 0.5) / DAYS) * W;
const timeX = (days: number): number => AX + (days / DAYS) * W;
const hourX = (h: number): number => AX + ((h + 0.5) / HOURS) * W;

// ───────────────────────────── wykres 28 dni ─────────────────────────────

export interface DailyOpts {
  axisMax: number;
  axisTitle: string;
  /** Wartości dzienne (liczba przycięć) kolejnych dni 1–28; brak = seria niewidoczna. */
  saved?: readonly number[];
  restored?: readonly number[];
  truth?: readonly number[];
  truthOpacity?: number;
  /** Pionowa kreska zmiany: chwila w dniach od początku okresu i podpis. */
  marker?: { at: number; text: string };
  names?: { saved?: string; restored?: string; truth?: string };
  /** Podpis wartości jednego dnia (nad punktem serii odtworzonej albo, gdy jej nie ma, zapisanej). */
  callout?: { day: number; text: string };
  overlays?: OverlaySpec[];
  caption?: string;
}

export function dailyScene(o: DailyOpts): SceneSpec {
  const max = o.axisMax;
  const points = (vals: readonly number[]): Vec3[] => vals.map((v, i) => [dayX(i + 1), yOf(v, max), 0.2]);
  const series: Array<{ key: string; points: Vec3[]; color: 'blue' | 'orange' | 'ink' | 'accent'; width: number; dashed?: boolean; opacity?: number; tags?: string[] }> = [];
  if (o.truth) series.push({ key: 'prawda', points: points(o.truth), color: 'ink', width: 2, dashed: true, opacity: o.truthOpacity ?? 1, tags: ['prawda'] });
  if (o.saved) series.push({ key: 'zapisane', points: points(o.saved), color: 'blue', width: 3, tags: ['zapisane'] });
  if (o.restored) series.push({ key: 'odtworzone', points: points(o.restored), color: 'orange', width: 3, tags: ['odtworzone'] });
  if (o.marker) {
    const x = timeX(o.marker.at);
    series.push({ key: 'zmiana', points: [[x, Y0, 0.3], [x, Y0 + H + 1.3, 0.3]], color: 'accent', width: 2, tags: ['zmiana'] });
  }
  const labels: LabelItem[] = [];
  const last = (vals: readonly number[]): number => yOf(vals[vals.length - 1], max);
  // podpisy serii przy prawym brzegu nad ostatnim punktem; gdy serie leżą blisko siebie, wyższy podpis jest przesunięty w górę
  const ends: Array<{ key: string; text: string; color: 'blue' | 'orange'; y: number }> = [];
  if (o.saved && o.names?.saved) ends.push({ key: 'zapisane', text: o.names.saved, color: 'blue', y: last(o.saved) });
  if (o.restored && o.names?.restored) ends.push({ key: 'odtworzone', text: o.names.restored, color: 'orange', y: last(o.restored) });
  ends.sort((a, b) => a.y - b.y);
  let prev = -Infinity;
  for (const e of ends) {
    const y = Math.max(e.y + 0.5, prev + 0.75);
    prev = y;
    labels.push({ key: e.key, pos: [X1, y, 0.3], text: e.text, color: e.color, anchor: 'right', tags: [e.key] });
  }
  if (o.truth && o.names?.truth && o.truth[0] <= max * 0.98) {
    labels.push({ key: 'prawda', pos: [AX + 0.15, yOf(o.truth[0], max) + 0.5, 0.3], text: o.names.truth, color: 'ink', anchor: 'left', opacity: o.truthOpacity ?? 1, tags: ['prawda'] });
  }
  if (o.marker) {
    const x = timeX(o.marker.at);
    labels.push({ key: 'zmiana', pos: [x, Y0 + H + 1.75, 0.3], text: o.marker.text, color: 'accent', anchor: x > 0 ? 'right' : 'left', keepLit: true, tags: ['zmiana'] });
  }
  if (o.callout) {
    const vals = (o.restored ?? o.saved) as readonly number[];
    labels.push({ key: 'dzien', pos: [dayX(o.callout.day), yOf(vals[o.callout.day - 1], max) + 0.2, 0.3], text: o.callout.text, style: 'value', anchor: 'bottom', keepLit: true });
  }
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [AX, Y0, 0], to: [AX, Y0 + H, 0], ticks: axisTicks([0, max], 4, fmtInt), tickDir: [-1, 0, 0], title: o.axisTitle },
    { kind: 'axis', id: 'os-x', from: [AX, Y0, 0], to: [X1, Y0, 0], ticks: [1, 7, 14, 21, 28].map((d) => ({ t: (d - 0.5) / DAYS, label: String(d) })), tickDir: [0, -1, 0], title: 'dzień listopada' },
    { kind: 'lines', id: 'serie', series },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, overlays: o.overlays, caption: o.caption };
}

// ───────────────────────────── godziny z limitem ─────────────────────────────

const HOUR_MAX = 7_000;

export function hourlyScene(): SceneSpec {
  const peak = HOURLY[PEAK_HOUR];
  const night = HOURLY[NIGHT_HOUR];
  const hgt = (v: number): number => Math.max(0.001, (v / HOUR_MAX) * H);
  const items = HOURLY.flatMap((h) => [
    { key: `z${h.hour}`, pos: [hourX(h.hour) - 0.17, Y0 + hgt(h.saved) / 2, 0] as Vec3, size: [0.3, hgt(h.saved), 0.2] as Vec3, color: 'blue' as const, tags: ['zapisane'], info: `${hourText(h.hour)}: zapisano ${fmtInt(h.saved)}` },
    { key: `o${h.hour}`, pos: [hourX(h.hour) + 0.17, Y0 + hgt(h.restored) / 2, 0] as Vec3, size: [0.3, hgt(h.restored), 0.2] as Vec3, color: 'orange' as const, tags: ['odtworzone'], info: `${hourText(h.hour)}: odtworzono ${fmtInt(h.restored)} (przyszło ${fmtInt(h.traffic)})` },
  ]);
  const yLimit = Y0 + hgt(HOURLY_LIMIT);
  const row = (h: typeof peak): { header: string; cells: Array<{ text: string; tag?: string; strong?: boolean }> } => ({
    header: `godzina ${hourText(h.hour)}`,
    cells: [
      { text: fmtInt(h.traffic) },
      { text: fmtInt(h.saved), tag: 'zapisane' },
      { text: fmtNum(1 / h.weight, 2) },
      { text: fmtNum(h.weight, 2) },
      { text: fmtInt(h.restored), tag: 'odtworzone', strong: true },
    ],
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [AX, Y0, 0], to: [AX, Y0 + H, 0], ticks: axisTicks([0, HOUR_MAX], 4, fmtInt), tickDir: [-1, 0, 0], title: 'przycięcia na godzinę' },
    { kind: 'axis', id: 'os-x', from: [AX, Y0, 0], to: [X1, Y0, 0], ticks: [0, 4, 8, 12, 16, 20].map((h) => ({ t: (h + 0.5) / HOURS, label: hourText(h) })), tickDir: [0, -1, 0], title: 'godzina doby' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'lines', id: 'serie', series: [{ key: 'limit', points: [[AX, yLimit, 0.3], [X1, yLimit, 0.3]], color: 'accent', width: 2, dashed: true, tags: ['limit'] }] },
    { kind: 'labels', id: 'podpisy', items: [{ key: 'limit', pos: [AX + 0.2, yLimit + 0.45, 0.3], text: `limit zapisu: ${fmtInt(HOURLY_LIMIT)} na godzinę`, color: 'accent', anchor: 'left', tags: ['limit'] }] },
  ];
  return {
    camera: CAM,
    actors,
    overlays: [{ kind: 'table', id: 'godziny', title: 'dwie godziny z wykresu', columns: ['przyszło', 'zapisano', 'szansa', 'waga', 'odtworzone'], rows: [row(night), row(peak)] }],
    caption: 'Niebieski słupek to zapisane przycięcia godziny, pomarańczowy to odtworzone z wag.',
  };
}

// ───────────────────────────── dwa pasy sesji ─────────────────────────────

const LX = -9;
const LEN = 17;

/** Pas niebieski = wszystkie sesje, pomarańczowy = sesje w tabeli (przy `weighted` ich szerokość to wiersze × waga). */
export function lanesScene(k: Kept, weighted: boolean, shareText: string, caption: string): SceneSpec {
  const len = (n: number): number => Math.max(0.02, (n / OTHERS) * LEN);
  const lanes = [
    { id: 'awaria', y: 2.4, title: `sesje z awarią: ${fmtInt(CRASHES)}`, all: CRASHES, rows: k.crash, w: k.wCrash },
    { id: 'bez', y: -0.6, title: `sesje bez awarii: ${fmtInt(OTHERS)}`, all: OTHERS, rows: k.others, w: k.wOthers },
  ];
  const actors: ActorSpec[] = [
    {
      kind: 'blocks', id: 'pasy', shape: 'box',
      items: lanes.flatMap((l) => {
        const shown = weighted ? l.rows * l.w : l.rows;
        return [
          { key: `wszystkie-${l.id}`, pos: [LX + len(l.all) / 2, l.y, 0] as Vec3, size: [len(l.all), 1.1, 0.2] as Vec3, color: 'blue' as const, opacity: 0.55, tags: ['wszystkie'], info: `${l.title}` },
          { key: `tabela-${l.id}`, pos: [LX + len(shown) / 2, l.y, 0.1] as Vec3, size: [len(shown), 0.7, 0.2] as Vec3, color: 'orange' as const, tags: ['tabela'], info: `${fmtInt(l.rows)} wierszy w tabeli` },
        ];
      }),
    },
    {
      kind: 'labels', id: 'podpisy',
      items: [
        ...lanes.flatMap((l): LabelItem[] => [
          { key: `t-${l.id}`, pos: [LX, l.y + 0.95, 0.3], text: l.title, style: 'title', anchor: 'left', keepLit: true },
          { key: `w-${l.id}`, pos: [LX, l.y - 0.95, 0.3], text: weighted ? `z wag: ${fmtInt(Math.round(l.rows * l.w))}` : `w tabeli: ${fmtInt(l.rows)}`, color: 'orange', anchor: 'left', tags: ['tabela'] },
        ]),
        { key: 'udzial', pos: [0, -3.4, 0.3], text: shareText, style: 'value', anchor: 'center', tags: ['tabela'] },
      ],
    },
  ];
  return { camera: CAM, actors, caption };
}

/** Odsetek awarii z dwoma miejscami po przecinku. */
export const pct = (x: number): string => fmtPct(x, PCT_DIGITS);
