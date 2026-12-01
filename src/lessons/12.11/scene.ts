/** Lekcja 12.11 — sceny: tablica raportu (sześć kafelków) i zmienny wykres pod nią. */
import { fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, ColorRole, SceneSpec, Vec3 } from '../../engine/types';
import {
  type Data, type Fixes, type Report, HW_NAMES, N, PEAK_TRUE, TRUE_EFFECT, WEEK, durationBins, dupSample, missingByHw, report, shownShare, truthOf,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export interface Region { x0: number; x1: number; y0: number; y1: number }
export const R_MAIN: Region = { x0: -10.4, x1: 10.4, y0: -9.7, y1: 3.6 };
export const R_LEFT: Region = { x0: -10.6, x1: -2.2, y0: -9.4, y1: 3.4 };
export const R_RIGHT: Region = { x0: -1.4, x1: 10.6, y0: -9.4, y1: 3.4 };

export const fmtHour = (h: number): string => `${h}:00`;
export const fmtHours = (hs: readonly number[]): string => fmtList(hs.map(fmtHour));
export const fmtMs = (x: number): string => `${fmtFixed(x, 2)} ms`;
export const fmtCrash = (x: number): string => fmtPct(x, 2);
export const fmtSplit = (c: number, t: number): string => `${fmtInt(c)} / ${fmtInt(t)}`;
const two = (n: number): string => String(n).padStart(2, '0');
export function fmtClock(hour: number, plusSec = 0): string {
  const s = Math.floor(hour * 3600) + plusSec;
  return `${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

// ───────────── kafelki raportu ─────────────
export interface Tile { key: string; title: string; value: string; truth: string; fixed: boolean }

export function tilesOf(d: Data, f: Fixes): Tile[] {
  const r = report(d, f), t = truthOf(d);
  return [
    { key: 'sesje', title: 'sesje', value: fmtInt(r.sessions), truth: `prawda: ${fmtInt(t.sessions)}`, fixed: f.dedup && f.test },
    { key: 'awarie', title: 'awarie', value: fmtCrash(r.crashRate), truth: `prawda: ${fmtCrash(t.crashRate)}`, fixed: f.dedup && f.test },
    { key: 'klatka', title: 'czas klatki w Arenie', value: fmtMs(r.frameMean), truth: `prawda: ${fmtMs(t.frameMean)}`, fixed: f.strata },
    { key: 'profil', title: 'profil godzinowy', value: `szczyt ${fmtHours(r.peakHours)}`, truth: `prawda: ${fmtHour(PEAK_TRUE)}`, fixed: f.server && f.test },
    { key: 'efekt', title: 'efekt buildu 1.7', value: fmtMs(r.effect), truth: `prawda: ${fmtMs(TRUE_EFFECT)}`, fixed: f.version },
    { key: 'podzial', title: 'podział testu A/B', value: r.srmHold ? 'wstrzymany (SRM)' : fmtSplit(r.control, r.treatment), truth: 'zamiar: 50 / 50', fixed: f.srm },
  ];
}

const TILE_W = 7, TILE_H = 2.6;
export function tileActors(d: Data, f: Fixes, showTruth = true, cols = [-7.25, 0, 7.25], rows = [8.55, 5.65]): ActorSpec[] {
  const tiles = tilesOf(d, f), r = report(d, f);
  const planes: ActorSpec[] = [];
  const labels: Array<{ key: string; pos: Vec3; text: string; style: 'value' | 'muted'; color?: ColorRole; anchor: 'left'; tags: string[] }> = [];
  let mini: ActorSpec | null = null;
  tiles.forEach((t, k) => {
    const cx = cols[k % 3], cy = rows[Math.floor(k / 3)], x = cx - TILE_W / 2 + 0.2;
    planes.push({ kind: 'plane', id: `kafel-${t.key}`, center: [cx, cy, -0.1], size: [TILE_W, TILE_H], normal: 'z', color: 'grid', opacity: 0.25, tags: [t.key] });
    labels.push(
      { key: `${t.key}-t`, pos: [x, cy + 0.85, 0.2], text: t.title, style: 'muted', anchor: 'left', tags: [t.key] },
      { key: `${t.key}-v`, pos: [x, cy + 0.05, 0.2], text: t.value, style: 'value', color: t.fixed ? 'accent' : 'blue', anchor: 'left', tags: [t.key] },
    );
    if (showTruth) labels.push({ key: `${t.key}-p`, pos: [x, cy - 0.8, 0.2], text: t.truth, style: 'muted', anchor: 'left', tags: [t.key] });
    if (t.key === 'profil') {
      const top = Math.max(...r.hourly), xa = cx + 0.7, xb = cx + TILE_W / 2 - 0.25;
      mini = { kind: 'lines', id: 'mini-profil', series: [{ key: 'p', color: t.fixed ? 'accent' : 'blue', width: 2, tags: ['profil'],
        points: r.hourly.map((v, h): Vec3 => [xa + ((h + 0.5) / 24) * (xb - xa), cy - 1.0 + (v / top) * 1.9, 0.1]) }] };
    }
  });
  return [...planes, ...(mini ? [mini] : []), { kind: 'labels', id: 'kafle', items: labels }];
}

// ───────────── słupki (wodospad, braki, podział, kompletność) ─────────────
export interface Bar { key: string; label: string; value: number; text: string; color: ColorRole; opacity?: number; tags?: string[] }
export interface RefLine { value: number; text: string; color: ColorRole }

export function barsActors(id: string, bars: Bar[], max: number, R: Region, ref?: RefLine): ActorSpec[] {
  const slot = (R.x1 - R.x0) / bars.length, bw = Math.min(slot * 0.55, 2.4), base = R.y0 + 0.7, top = R.y1 - 0.7;
  const yOf = (v: number): number => base + Math.max(0, Math.min(1, v / max)) * (top - base);
  const cx = (k: number): number => R.x0 + (k + 0.5) * slot;
  const actors: ActorSpec[] = [
    { kind: 'lines', id: `${id}-baza`, series: [{ key: 'b', points: [[R.x0, base, 0], [R.x1, base, 0]], color: 'grid', width: 1 }] },
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items: bars.map((b, k) => {
      const h = Math.max(0.001, yOf(b.value) - base);
      return { key: b.key, pos: [cx(k), base + h / 2, 0], size: [bw, h, 0.2], color: b.color, opacity: b.opacity, tags: b.tags, info: `${b.label}: ${b.text}` };
    }) },
  ];
  const items: Array<{ key: string; pos: Vec3; text: string; style: 'normal' | 'muted'; color?: ColorRole; anchor?: 'left' }> = bars.flatMap((b, k) => [
    { key: `${b.key}-w`, pos: [cx(k), yOf(b.value) + 0.35, 0.3] as Vec3, text: b.text, style: 'normal' as const, color: b.color === 'muted' ? undefined : b.color },
    { key: `${b.key}-n`, pos: [cx(k), base - 0.4, 0.3] as Vec3, text: b.label, style: 'muted' as const },
  ]);
  if (ref) {
    const y = yOf(ref.value);
    actors.push({ kind: 'lines', id: `${id}-ref`, series: [{ key: 'r', points: [[R.x0, y, 0.25], [R.x1, y, 0.25]], color: ref.color, width: 2, dashed: true }] });
    if (ref.text) items.push({ key: 'ref', pos: [R.x0, y + 0.35, 0.3], text: ref.text, style: 'muted', color: ref.color, anchor: 'left' });
  }
  actors.push({ kind: 'labels', id: `${id}-podpisy`, items });
  return actors;
}

/** Wodospad odsetka awarii: surowo → bez kopii → bez ruchu testowego → prawda (`upTo` = ile słupków naprawy). */
export function waterfallBars(d: Data, upTo: 1 | 2): Bar[] {
  const t = truthOf(d), base = { strata: false, server: false, version: false, srm: false };
  const raw = report(d, { ...base, dedup: false, test: false }).crashRate;
  const dd = report(d, { ...base, dedup: true, test: false }).crashRate;
  const both = report(d, { ...base, dedup: true, test: true }).crashRate;
  const bars: Bar[] = [
    { key: 'surowo', label: 'surowo', value: raw, text: fmtCrash(raw), color: 'blue' },
    { key: 'kopie', label: '− kopie', value: dd, text: fmtCrash(dd), color: 'accent' },
  ];
  if (upTo === 2) bars.push({ key: 'testy', label: '− testy', value: both, text: fmtCrash(both), color: 'accent' });
  bars.push({ key: 'prawda', label: 'prawda', value: t.crashRate, text: fmtCrash(t.crashRate), color: 'accent', opacity: 0.45 });
  return bars;
}
export const waterfallMax = (bars: Bar[]): number => Math.max(0.2, ...bars.map((b) => b.value)) * 1.05;

export function missingBars(d: Data): { bars: Bar[]; overall: number } {
  const m = missingByHw(d);
  return { overall: m.totalEmpty / N, bars: m.rows.map((r, k) => ({ key: `hw${k}`, label: HW_NAMES[k], value: m.empty[k] / r, text: fmtPct(m.empty[k] / r, 1), color: 'orange' as ColorRole })) };
}

// ───────────── fragment tabeli z kopiami ─────────────
export function dupTableActors(d: Data, COLS = [-1.2, 3.4, 7.4], y0 = 2.9, dy = 0.72, keyMode = true, sums = true): ActorSpec[] {
  const rows = dupSample(d);
  const items: Array<{ key: string; pos: Vec3; text: string; style: 'title' | 'normal'; color?: ColorRole; anchor: 'left'; tags?: string[] }> = [
    ...['sesja_id', 'czas_serwera', 'awaria'].map((h, c) => ({ key: `h${c}`, pos: [COLS[c], y0, 0.2] as Vec3, text: h, style: 'title' as const, anchor: 'left' as const })),
  ];
  rows.forEach((r, k) => {
    const y = y0 - (k + 1) * dy, copy = r.copy > 0, color: ColorRole = copy && keyMode ? 'muted' : 'blue', tags = [copy ? 'kopia' : 'oryginal'];
    const cells = [`s-${(r.id + 1).toString(36).padStart(3, "0")}${copy ? ' (kopia)' : ''}`, fmtClock(r.hour, 7 * r.copy), r.crash ? 'tak' : 'nie'];
    cells.forEach((text, c) => items.push({ key: `r${k}-${c}`, pos: [COLS[c], y, 0.2], text, style: 'normal', color, anchor: 'left', tags }));
  });
  const r = report(d, { dedup: false, test: false, server: false, strata: false, version: false, srm: false });
  const distinct = report(d, { dedup: true, test: false, server: false, strata: false, version: false, srm: false }).sessions;
  const yb = y0 - (rows.length + 1.6) * dy;
  if (sums) items.push(
    { key: 'suma1', pos: [COLS[0], yb, 0.2], text: `wiersze: ${fmtInt(r.sessions)}`, style: 'normal', anchor: 'left' },
    { key: 'suma2', pos: [COLS[0], yb - dy, 0.2], text: `różne sesja_id: ${fmtInt(distinct)}`, style: 'normal', color: 'accent', anchor: 'left' },
  );
  return [{ kind: 'labels', id: 'tabela', items }];
}

// ───────────── histogram długości sesji ─────────────
const BIN = 2, MAXMIN = 70;
export function durationActors(d: Data, R: Region): ActorSpec[] {
  const { real, test } = durationBins(d, { dedup: true, test: false, server: false, strata: false, version: false, srm: false }, BIN, MAXMIN);
  const nb = real.length, w = (R.x1 - R.x0) / nb, base = R.y0 + 1.9, top = R.y1 - 0.8;
  const max = Math.max(...real.map((v, k) => v + test[k]));
  const hOf = (v: number): number => (v / max) * (top - base);
  const xOf = (minutes: number): number => R.x0 + (minutes / MAXMIN) * (R.x1 - R.x0);
  const blocks = real.flatMap((v, k) => {
    const hr = Math.max(0.001, hOf(v)), ht = hOf(test[k]), x = R.x0 + (k + 0.5) * w;
    const out = [{ key: `r${k}`, pos: [x, base + hr / 2, 0] as Vec3, size: [w * 0.9, hr, 0.2] as Vec3, color: 'blue' as ColorRole, tags: ['gracze'] }];
    out.push({ key: `t${k}`, pos: [x, base + hr + Math.max(0.001, ht) / 2, 0], size: [w * 0.9, Math.max(0.001, ht), 0.2], color: 'orange', tags: ['testowy'] });
    return out;
  });
  const botBin = Math.floor(d.botDur.reduce((a, b) => a + b, 0) / Math.max(1, d.botDur.length) / BIN);
  const botTop = base + hOf(real[Math.min(botBin, nb - 1)] + test[Math.min(botBin, nb - 1)]);
  return [
    { kind: 'blocks', id: 'histogram', shape: 'box', items: blocks },
    { kind: 'axis', id: 'os-dlugosc', from: [R.x0, base, 0], to: [R.x1, base, 0], ticks: axisTicks([0, MAXMIN], 7, (v) => fmtInt(v)), title: 'długość sesji [min]' },
    { kind: 'labels', id: 'histogram-podpisy', items: [
      ...(d.botDur.length > 0 ? [{ key: 'boty', pos: [xOf((botBin + 0.5) * BIN), botTop + 0.45, 0.3] as Vec3, text: `boty: ${fmtInt(d.botDur.length)}`, style: 'muted' as const, color: 'orange' as ColorRole }] : []),
      { key: 'testerzy', pos: [xOf(4), R.y1 - 0.25, 0.3], text: `testerzy: ${fmtInt(d.testerDur.length)} (giną wśród krótkich sesji)`, style: 'muted', color: 'orange', anchor: 'left' },
    ] },
  ];
}

// ───────────── wykres liniowy (profil godzinowy, adopcja) ─────────────
export function profileActors(d: Data, R: Region): ActorSpec[] {
  const base0 = { dedup: true, test: true, strata: false, version: false, srm: false };
  const cl = report(d, { ...base0, server: false }).hourly, sv = report(d, { ...base0, server: true }).hourly;
  const xa = R.x0 + 2.4, xb = R.x1, base = R.y0 + 2.2, top = R.y1 - 0.7;
  const max = Math.ceil(Math.max(...cl, ...sv) * 50) / 50;
  const pt = (v: number, h: number): Vec3 => [xa + ((h + 0.5) / 24) * (xb - xa), base + (v / max) * (top - base), 0.1];
  return [
    { kind: 'axis', id: 'os-godz', from: [xa, base, 0], to: [xb, base, 0], ticks: [0, 3, 6, 9, 12, 15, 18, 21].map((h) => ({ t: h / 24, label: fmtHour(h) })), title: 'godzina rozpoczęcia sesji' },
    { kind: 'axis', id: 'os-udzial', from: [xa, base, 0], to: [xa, top, 0], ticks: axisTicks([0, max], 4, (v) => fmtPct(v, 0)), tickDir: [-1, 0, 0], title: 'udział sesji' },
    { kind: 'lines', id: 'profile', series: [
      { key: 'klient', points: cl.map(pt), color: 'blue', width: 2.5, tags: ['klient'] },
      { key: 'serwer', points: sv.map(pt), color: 'accent', width: 2.5, tags: ['serwer'] },
    ] },
    { kind: 'labels', id: 'profile-legenda', items: [
      { key: 'k', pos: [xa + 0.4, top - 0.1, 0.3], text: 'według czasu klienta', style: 'normal', color: 'blue', anchor: 'left', tags: ['klient'] },
      { key: 's', pos: [xa + 0.4, top - 0.8, 0.3], text: 'według czasu serwera', style: 'normal', color: 'accent', anchor: 'left', tags: ['serwer'] },
    ] },
  ];
}

export function adoptionActors(dayShare: readonly number[], R: Region): ActorSpec[] {
  const xa = R.x0 + 2.4, xb = R.x1, base = R.y0 + 2.2, top = R.y1 - 0.8, slot = (xb - xa) / WEEK;
  const pt = (v: number, k: number): Vec3 => [xa + (k + 0.5) * slot, base + v * (top - base), 0.1];
  const m = shownShare(dayShare.reduce((a, b) => a + b, 0) / WEEK), ym = base + m * (top - base);
  return [
    { kind: 'axis', id: 'os-dni', from: [xa, base, 0], to: [xb, base, 0], ticks: dayShare.map((_, k) => ({ t: (k + 0.5) / WEEK, label: `dzień ${k + 1}` })), title: 'dzień od wdrożenia (1 = dzień wdrożenia)' },
    { kind: 'axis', id: 'os-adopcja', from: [xa, base, 0], to: [xa, top, 0], ticks: axisTicks([0, 1], 4, (v) => fmtPct(v, 0)), tickDir: [-1, 0, 0], title: 'sesje na wersji 1.7' },
    { kind: 'lines', id: 'adopcja', series: [
      { key: 'a', points: dayShare.map(pt), color: 'blue', width: 2.5, tags: ['adopcja'] },
      { key: 'm', points: [[xa, ym, 0.2], [xb, ym, 0.2]], color: 'accent', width: 2, dashed: true, tags: ['srednia'] },
    ] },
    { kind: 'blocks', id: 'adopcja-punkty', shape: 'sphere', items: dayShare.map((v, k) => ({ key: `d${k}`, pos: pt(v, k), size: [0.3, 0.3, 0.3], color: 'blue', tags: ['adopcja'], info: `dzień ${k + 1}: ${fmtPct(v, 1)}` })) },
    { kind: 'labels', id: 'adopcja-podpisy', items: [
      ...dayShare.map((v, k) => ({ key: `d${k}`, pos: [pt(v, k)[0], pt(v, k)[1] - 0.5, 0.3] as Vec3, text: fmtPct(v, 0), style: 'normal' as const, color: 'blue' as ColorRole })),
      { key: 'm', pos: [xa + 0.2, ym + 0.35, 0.3], text: `średnio ${fmtPct(m, 1)}`, style: 'normal', color: 'accent', anchor: 'left', tags: ['srednia'] },
    ] },
  ];
}

// ───────────── całe sceny ─────────────
export const LEGEND = 'Niebieski = liczba, jaka jest w danych; fioletowy = po sprawdzeniu albo prawda; pomarańczowy = wiersze problematyczne.';

export function frame(d: Data, f: Fixes, below: ActorSpec[], caption: string, showTruth = true): SceneSpec {
  return { camera: CAM, actors: [...tileActors(d, f, showTruth), ...below], caption };
}

export const CHECKLIST = [
  'kompletność okna (czy dane doszły, pełne dni)',
  'duplikaty — usuń po kluczu',
  'ruch testowy — flaga i lista kont',
  'wersja z rekordu, nie z daty',
  'czas serwera do kalendarza i okien',
  'braki w każdej kolumnie i w grupach',
  'proporcje próby (SRM)',
  'wartości niemożliwe i odstające',
] as const;

export function checklistActors(R: Region): ActorSpec[] {
  const dy = (R.y1 - R.y0 - 0.6) / CHECKLIST.length;
  return [{ kind: 'labels', id: 'lista', items: CHECKLIST.map((t, k) => ({
    key: `l${k}`, pos: [R.x0 + 0.4, R.y1 - 0.4 - k * dy, 0.2] as Vec3, text: `${k + 1}. ${t}`, style: 'normal' as const, color: 'accent' as ColorRole, anchor: 'left' as const,
  })) }];
}

export type { Report };
