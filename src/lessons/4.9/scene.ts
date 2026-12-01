/**
 * Lekcja 4.9 — sceny płaskie (kamera ortograficzna z góry) i pomocniki tekstów. Kolory części 4: niebieski = zwykły przebieg,
 * pomarańczowy = ryzyko albo wada, accent = bieżący podkrok.
 *   • lampki: stan xoshiro256** (cztery rzędy po 64) + xorshift32 dla skali, podkroki z nawiasami XOR,
 *   • oś czasu w skali logarytmicznej (sekundy) i oś spodziewanej liczby par,
 *   • pierścień okresu: osiem kawałków (schemat) albo punkty startu całej farmy z powiększeniem najbliższej pary.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, FormulaTerm, LabelItem, LineSeries, LiveFormula, SceneSpec, Vec3 } from '../../engine/types';
import { bigToBits, toBits } from '../../stats/generators';
import {
  DAY_S, FARM_RATE, GENS, MACHINES, MUL_A, MUL_B, PIECE, RATE, RING_ARC, RING_PIECES, ROT_A, ROT_S3, SHIFT_T, SUBSTEPS, TICK_STEP, UNIVERSE_YEARS, WORDS, WORD_BITS, XS32_BITS,
  YEAR_S, exhaustLog10, exhaustYearsLog10, finite, log10Period, overlapPairs, pairsLog10, type FarmSim, type GenKey, type Stage,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };

// ───────────────────────────── teksty liczb ─────────────────────────────
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
/** Wykładnik małymi cyframi: 19 → „¹⁹”, −19 → „⁻¹⁹”. */
export const sup = (e: number): string => String(Math.trunc(e)).split('').map((c) => SUP[c]).join('');
export const pow10 = (e: number): string => `10${sup(e)}`;
/** 2 do potęgi k: „2¹²⁸”. */
export const pow2 = (k: number): string => `2${sup(k)}`;
/** Liczba z logarytmu dziesiętnego: „1,845 × 10¹⁹” (zera na końcu mantysy pomijamy; sama potęga dziesięciu bez „1 ×”). */
export function sci(lg: number, digits: number = 1): string {
  let e = Math.floor(lg + 1e-12);
  let m = 10 ** (lg - e);
  if (Math.round(m * 10 ** digits) / 10 ** digits >= 10) { m = 1; e += 1; }
  const text = fmtNum(m, digits);
  return text === '1' ? pow10(e) : `${text} × ${pow10(e)}`;
}
/** Zwykła liczba (do 99 999) albo zapis z potęgą dziesięciu. */
export const bigText = (x: number, digits: number = 2): string => (x < 100_000 ? fmtInt(x) : sci(Math.log10(x), digits));
/** Okres: dokładna liczba dla najkrótszego, reszta w zapisie z potęgą (cztery cyfry znaczące). */
export const periodText = (log2: number): string => (log2 <= 32 ? fmtInt(2 ** log2 - 1) : sci(log10Period(log2), 3));
/** Czas (log10 sekund) po ludzku: sekundy (do 10 000 s, jak w wzorach), godziny, dni, lata, a dalej „a × 10ᵇ lat”. */
export function fmtTime(lgSeconds: number): string {
  const s = 10 ** lgSeconds;
  if (s < 10_000) return `${fmtNum(s, s < 100 ? 1 : 0)} s`;
  if (s < DAY_S) return `${fmtNum(s / 3600, 1)} godz.`;
  if (s < YEAR_S) return fmtCountCase(s / DAY_S, 'dzień', 'dni', 'dnia', 1);
  const lgY = lgSeconds - Math.log10(YEAR_S);
  const y = 10 ** lgY;
  if (y < 10) {
    const t = fmtNum(y, 1);
    return t.includes(',') ? `${t} roku` : `${t} ${plural(Math.round(y), 'rok', 'lata', 'lat')}`;
  }
  if (y < 1000) return `${fmtInt(y)} ${plural(Math.round(y), 'rok', 'lata', 'lat')}`;
  return `${sci(lgY, 1)} lat`;
}
/** Liczba par: „0”, „4,7”, „0,012” (dwie cyfry znaczące) albo zapis z potęgą dziesięciu. */
export function fmtPairs(lg: number): string {
  if (lg === -Infinity) return '0';
  if (lg < -2 || lg >= 3) return sci(lg, 1);
  const v = 10 ** lg;
  return fmtNum(v, Math.max(0, 1 - Math.floor(lg + 1e-12)));
}
export const RISK_LOG10 = -2; // od 0,01 pary w górę: ryzyko
export const universeLog10 = Math.log10(UNIVERSE_YEARS * YEAR_S);
/** Znaczniki osi: nazwa, czas i kolor generatora. */
export const GEN_COLOR: Record<GenKey, Color> = { xs32: 'orange', xs64: 'orange', xor128: 'blue', xos256: 'blue', mt: 'blue' };
export const genYears = (k: GenKey): number => exhaustYearsLog10(GENS[k].log2);
export const genTimeText = (k: GenKey): string => fmtTime(exhaustLog10(GENS[k].log2));
export const universeText = (): string => `${sci(Math.log10(UNIVERSE_YEARS), 2)} lat`;
/** Czas wyczerpania okresu xorshift64 przez całą farmę ciągnącą jeden ciąg: „ok. 213,5 dnia (ok. 7 miesięcy)”. */
export const FARM_XS64_LG = exhaustLog10(GENS.xs64.log2, FARM_RATE);
export const FARM_XS64_MONTHS = Math.round(10 ** FARM_XS64_LG / (YEAR_S / 12));
export const farmXs64Text = `ok. ${fmtTime(FARM_XS64_LG)} (ok. ${FARM_XS64_MONTHS} ${plural(FARM_XS64_MONTHS, 'miesiąc', 'miesiące', 'miesięcy')})`;

// ───────────────────────────── pomocniki sceny ─────────────────────────────
const label = (key: string, x: number, y: number, text: string, style: LabelItem['style'] = 'normal', color?: Color, anchor: LabelItem['anchor'] = 'center', tags?: string[]): LabelItem => ({
  key, pos: [x, y, 0.3], text, style, ...(color ? { color } : {}), anchor, ...(tags ? { tags } : {}),
});
const seg = (key: string, pts: Array<[number, number]>, color: Color, width = 2, extra: Partial<LineSeries> = {}): LineSeries => ({
  key, points: pts.map(([x, y]) => [x, y, 0.1] as Vec3), color, width, ...extra,
});

// ───────────────────────────── lampki xoshiro256** ─────────────────────────────
const ROW_Y = [5, 3.6, 2.2, 0.8, -0.6], T_ROW = 4;
const X0 = -9, DX = 0.24, XS_Y = -4.6, HEAD_Y = 7.6;
const X_MID = X0 + ((WORD_BITS - 1) * DX) / 2;
export const SUBSTEP_TEXT: string[] = [
  `wyjście = obróć(s1 × ${MUL_A}, ${ROT_A}) × ${MUL_B}`,
  `t = s1 przesunięte w lewo o ${SHIFT_T}`,
  's2 = s2 XOR s0',
  's3 = s3 XOR s1',
  's1 = s1 XOR s2',
  's0 = s0 XOR s3',
  's2 = s2 XOR t',
  `s3 = s3 obrócone o ${ROT_S3}`,
];
export interface LampOpts { header: string; substep?: number; caption: string }
/** Obraz lampek po `substep` podkrokach (1–8) albo bez podświetlenia (substep undefined). */
export function lampScene(stage: Stage, xs32: number, o: LampOpts): SceneSpec {
  const sub = o.substep === undefined ? undefined : SUBSTEPS[o.substep - 1];
  const active = new Set(sub?.rows ?? []);
  const items: BlockItem[] = [];
  const row = (r: number, bits: number[], keyPrefix: string, on: Color, off: Color, y: number, count: number): void => {
    bits.forEach((b, i) => {
      items.push({ key: `${keyPrefix}-${i}`, pos: [X0 + i * DX, y, 0], size: [0.2, 0.2, 0.1], color: b ? on : off, opacity: b ? 1 : 0.45,
        info: `${keyPrefix === 'x' ? 'xorshift32' : keyPrefix === 't' ? 't' : `s${r}`}, lampka ${count - 1 - i}: ${b}` });
    });
  };
  for (let r = 0; r < WORDS; r++) row(r, bigToBits(stage.s[r], WORD_BITS), `w${r}`, active.has(r) ? 'accent' : 'blue', 'blueSoft', ROW_Y[r], WORD_BITS);
  if (sub && stage.t !== null) row(T_ROW, bigToBits(stage.t, WORD_BITS), 't', active.has(T_ROW) ? 'accent' : 'blue', 'blueSoft', ROW_Y[T_ROW], WORD_BITS);
  row(0, toBits(xs32, XS32_BITS), 'x', 'orange', 'orangeSoft', XS_Y, XS32_BITS);

  const labels: LabelItem[] = [label('naglowek', X_MID, HEAD_Y, o.header, 'title', undefined, 'center', undefined)];
  for (let r = 0; r < WORDS; r++) labels.push(label(`n${r}`, X0 + WORD_BITS * DX + 0.2, ROW_Y[r], `s${r}`, 'muted', undefined, 'left'));
  if (sub) {
    const n = sub.note;
    labels.push(label('uwaga', X0 + WORD_BITS * DX + 0.2, ROW_Y[n.row], n.text, 'normal', 'accent', 'left', undefined));
    if (n.row < WORDS) labels.splice(1 + n.row, 1);
  }
  labels.push(label('xs-opis', X0, XS_Y + 0.9, `xorshift32 (lekcja 4.8): cały stan to ${fmtInt(XS32_BITS)} lampki`, 'muted', 'orange', 'left'));

  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'lampki', shape: 'box', items },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  if (sub && sub.from !== undefined && sub.to !== undefined) {
    const xb = X0 - 0.45, yf = ROW_Y[sub.from], yt = ROW_Y[sub.to], d = 0.35 + 0.18 * Math.abs(sub.to - sub.from), s = yt > yf ? -1 : 1;
    actors.push({ kind: 'lines', id: 'laczniki', series: [seg('xor', [[xb, yf], [xb - d, yf], [xb - d, yt], [xb, yt], [xb - 0.22, yt + 0.16 * s], [xb, yt], [xb - 0.22, yt - 0.16 * s]], 'accent', 3)] });
  }
  return { camera: CAM, actors, caption: o.caption };
}

// ───────────────────────────── osie ─────────────────────────────
interface AxisFrame { x0: number; x1: number; y: number; lo: number; hi: number }
const xOf = (a: AxisFrame, v: number): number => a.x0 + ((Math.min(a.hi, Math.max(a.lo, v)) - a.lo) / (a.hi - a.lo)) * (a.x1 - a.x0);
const axisActor = (a: AxisFrame, ticks: number[], title: string): ActorSpec => ({
  kind: 'axis', id: 'os', from: [a.x0, a.y, 0], to: [a.x1, a.y, 0], tickDir: [0, -1, 0], title,
  ticks: ticks.map((v) => ({ t: (v - a.lo) / (a.hi - a.lo), label: pow10(v) })),
});
export interface Marker { key: string; lg: number; color: Color; text: string; level: number; anchor: 'left' | 'right' | 'center' }
function markerActors(a: AxisFrame, ms: Marker[], extra: ActorSpec[] = []): ActorSpec[] {
  const blocks: BlockItem[] = ms.map((m) => ({ key: m.key, pos: [xOf(a, m.lg), a.y, 0.2], size: [0.34, 0.34, 0.1], color: m.color, tags: [m.key], info: m.text }));
  const stems = ms.map((m) => seg(`st-${m.key}`, [[xOf(a, m.lg), a.y], [xOf(a, m.lg), m.level - 0.35]], m.color, 2, { opacity: 0.55, tags: [m.key] }));
  const labels = ms.map((m) => label(`p-${m.key}`, xOf(a, m.lg), m.level, m.text, 'value', m.color, m.anchor, [m.key]));
  return [...extra, { kind: 'lines', id: 'laczniki', series: stems }, { kind: 'blocks', id: 'znaczniki', shape: 'box', items: blocks }, { kind: 'labels', id: 'podpisy', items: labels }];
}

const TIME_AX: AxisFrame = { x0: -9.4, x1: 9.4, y: -3.5, lo: 0, hi: 78 };
/** Oś czasu w sekundach (skala logarytmiczna): wiek wszechświata i czas wyczerpania okresu każdego generatora (tempo 10⁹ na sekundę). */
export function timeScene(): SceneSpec {
  const ms: Marker[] = [
    { key: 'xs32', lg: exhaustLog10(GENS.xs32.log2), color: 'orange', text: `xorshift32: ${genTimeText('xs32')}`, level: 5.0, anchor: 'left' },
    { key: 'xs64', lg: exhaustLog10(GENS.xs64.log2), color: 'orange', text: `xorshift64: ${genTimeText('xs64')}`, level: 3.7, anchor: 'left' },
    { key: 'wszechswiat', lg: universeLog10, color: 'ink', text: `wiek wszechświata: ${universeText()}`, level: 2.4, anchor: 'left' },
    { key: 'xor128', lg: exhaustLog10(GENS.xor128.log2), color: 'blue', text: `xoroshiro128+: ${genTimeText('xor128')}`, level: 1.1, anchor: 'left' },
    { key: 'xos256', lg: exhaustLog10(GENS.xos256.log2), color: 'blue', text: `xoshiro256**: ${genTimeText('xos256')}`, level: -0.2, anchor: 'right' },
  ];
  const ticks = Array.from({ length: Math.floor(TIME_AX.hi / TICK_STEP) + 1 }, (_, i) => i * TICK_STEP);
  return {
    camera: CAM, actors: [axisActor(TIME_AX, ticks, `czas w sekundach (każda kreska to ${pow10(TICK_STEP)} razy więcej)`), ...markerActors(TIME_AX, ms)],
    caption: 'Oś logarytmiczna. Pomarańczowe: okresy, które da się zużyć (xorshift32 na jednej maszynie, xorshift64 przy całej farmie). Niebieskie: dłuższe niż wiek wszechświata nawet dla całej farmy.',
  };
}

const PAIR_AX: AxisFrame = { x0: -9.4, x1: 9.4, y: -3.5, lo: -60, hi: 2 };
/** Oś spodziewanej liczby nakładających się par (log) dla trzech generatorów o okresie ≥ 2⁶⁴; pole ryzyka od 0,01 w górę. */
export function pairsScene(): SceneSpec {
  const mk = (k: GenKey, level: number, anchor: Marker['anchor']): Marker => {
    const lg = pairsLog10(MACHINES, Math.log10(PIECE), GENS[k].log2);
    return { key: k, lg, color: lg >= RISK_LOG10 ? 'orange' : 'blue', text: `${GENS[k].name}: ${fmtPairs(lg)}`, level, anchor };
  };
  const ms = [mk('xos256', 5.0, 'left'), mk('xor128', 3.0, 'left'), mk('xs64', 1.0, 'right')];
  const x = xOf(PAIR_AX, RISK_LOG10);
  const risk: ActorSpec[] = [{ kind: 'plane', id: 'ryzyko', center: [(x + PAIR_AX.x1) / 2, -0.9, -0.1], size: [PAIR_AX.x1 - x, 5.2], normal: 'z', color: 'orangeSoft', opacity: 0.45 }];
  const ticks = Array.from({ length: 7 }, (_, i) => -60 + i * TICK_STEP);
  return {
    camera: CAM, actors: [axisActor(PAIR_AX, ticks, 'spodziewana liczba nakładających się par (skala logarytmiczna)'), ...markerActors(PAIR_AX, ms, risk)],
    caption: `Pomarańczowe pole: od ${fmtNum(10 ** RISK_LOG10, 2)} pary w górę. xorshift32 pominięty: jego kawałek jest dłuższy niż cały okres.`,
  };
}

// ───────────────────────────── pierścienie ─────────────────────────────
const arcPoints = (cx: number, cy: number, r: number, from: number, len: number, n: number): Array<[number, number]> =>
  Array.from({ length: n }, (_, i) => {
    const th = 2 * Math.PI * (from + (len * i) / (n - 1));
    return [cx + r * Math.sin(th), cy + r * Math.cos(th)] as [number, number];
  });
const circle = (cx: number, cy: number, r: number): Array<[number, number]> => arcPoints(cx, cy, r, 0, 1, 97);
const hitSet = (starts: readonly number[], arc: number): Set<number> => new Set(overlapPairs(starts, arc).flat());

/** Dwa pierścienie okresu: osiem kawałków w losowych miejscach (schemat, kawałki powiększone) i po skokach (równo). */
export function ringsScene(random: readonly number[], jumps: readonly number[]): SceneSpec {
  const R = 3.5, cy = 0.2, cL = -5.4, cR = 5.4;
  const hits = hitSet(random, RING_ARC), hitsJ = hitSet(jumps, RING_ARC);
  const series: LineSeries[] = [seg('baza-l', circle(cL, cy, R + 0.11), 'grid', 2), seg('baza-p', circle(cR, cy, R + 0.11), 'grid', 2)];
  random.forEach((s, i) => series.push(seg(`l${i}`, arcPoints(cL, cy, R + (i % 2) * 0.22, s, RING_ARC, 10), hits.has(i) ? 'orange' : 'blue', 7)));
  jumps.forEach((s, i) => series.push(seg(`p${i}`, arcPoints(cR, cy, R + (i % 2) * 0.22, s, RING_ARC, 10), hitsJ.has(i) ? 'orange' : 'blue', 7)));
  const pairs = (xs: readonly number[]): string => `pary nakładające się: ${fmtInt(overlapPairs(xs, RING_ARC).length)}`;
  const labels: LabelItem[] = [
    label('t-l', cL, cy + R + 1.4, 'losowe ziarna', 'title'), label('t-p', cR, cy + R + 1.4, 'po skokach', 'title'),
    label('c-l', cL, cy - R - 1.3, pairs(random), 'value', hits.size > 0 ? 'orange' : 'blue'), label('c-p', cR, cy - R - 1.3, pairs(jumps), 'value', hitsJ.size > 0 ? 'orange' : 'blue'),
    label('o-l', cL, cy, 'okres', 'muted'), label('o-p', cR, cy, 'okres', 'muted'),
  ];
  return {
    camera: CAM, actors: [{ kind: 'lines', id: 'pierscienie', series }, { kind: 'labels', id: 'podpisy', items: labels }],
    caption: `Schemat: ${fmtInt(RING_PIECES)} kawałków, każdy powiększony do ${fmtInt(RING_ARC * 100)}% pierścienia, żeby było go widać. Przy zwykłej skali kawałki są niewidocznie małe.`,
  };
}

// ───────────────────────────── farma: punkty startu na pierścieniu ─────────────────────────────
export interface FarmView {
  sim: FarmSim;
  mode: 'los' | 'skok';
  /** false: punkty bez oceny nakładania i bez powiększenia (scena zadania przed odpowiedzią). */
  reveal: boolean;
  /** Przy każdym punkcie nazwa generatora albo okres w tytule pierścienia. */
  title: string;
  /** Środek i promień pierścienia oraz położenie pola powiększenia. */
  layout: { cx: number; cy: number; R: number; zoomX: number; zoomY: number };
  /** Axis: dodatkowe aktory (oś czasu w piaskownicy). */
  extra?: ActorSpec[];
  extraLabels?: LabelItem[];
}
const ZOOM_W = 8.4, ZOOM_WINDOW = 3.6;
export function farmScene(v: FarmView): SceneSpec {
  const { sim, mode, reveal, layout: L } = v;
  const dots: BlockItem[] = sim.shown.map((p, i) => {
    const th = 2 * Math.PI * p.at, hit = reveal && p.hit;
    return { key: `d${i}`, pos: [L.cx + L.R * Math.sin(th), L.cy + L.R * Math.cos(th), 0.1], size: hit ? 0.42 : 0.17, color: hit ? 'orange' : reveal ? 'blue' : 'neutral', opacity: hit ? 1 : 0.8,
      ...(hit ? { glow: true } : {}), info: `maszyna ${i + 1}${hit ? ': kawałek nakłada się na cudzy' : ''}` };
  });
  const labels: LabelItem[] = [label('t-pierscien', L.cx, L.cy + L.R + 1.0, v.title, 'title'), label('o-pierscien', L.cx, L.cy, 'pierścień okresu', 'muted')];
  const actors: ActorSpec[] = [
    ...(v.extra ?? []),
    { kind: 'lines', id: 'pierscien', series: [seg('baza', circle(L.cx, L.cy, L.R - 0.12), 'grid', 2)] },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: dots },
  ];
  const zoomBlocks: BlockItem[] = [];
  if (reveal) {
    const r = sim.gapRatio, zx = L.zoomX, unit = ZOOM_W / ZOOM_WINDOW;
    labels.push(label('t-zoom', zx + ZOOM_W / 2, L.zoomY + 2.3, 'powiększenie najbliższej pary', 'title'));
    if (sim.n < 2) labels.push(label('z-info', zx + ZOOM_W / 2, L.zoomY, `${fmtInt(sim.n)} maszyna: nie ma z kim się nakładać`, 'muted'));
    else if (r <= ZOOM_WINDOW - 1) {
      const bar = (key: string, x: number, y: number): BlockItem => ({ key, pos: [zx + (x + 0.5) * unit, y, 0], size: [unit, 0.5, 0.1], color: 'blue', opacity: 0.9 });
      zoomBlocks.push(bar('zA', 0, L.zoomY + 0.8), bar('zB', r, L.zoomY - 0.2));
      if (r < 1) zoomBlocks.push({ key: 'zN', pos: [zx + ((r + 1) / 2) * unit, L.zoomY + 0.3, 0.05], size: [(1 - r) * unit, 1.9, 0.1], color: 'orange', opacity: 0.75 });
      labels.push(label('z-a', zx, L.zoomY + 1.5, 'kawałek maszyny A', 'muted', undefined, 'left'), label('z-b', zx + ZOOM_W, L.zoomY - 1.0, 'kawałek maszyny B', 'muted', undefined, 'right'));
      labels.push(label('z-info', zx + ZOOM_W / 2, L.zoomY - 1.9, `odstęp początków: ${fmtNum(r, 2)} długości kawałka`, 'value', r < 1 ? 'orange' : 'blue'));
    } else labels.push(label('z-info', zx + ZOOM_W / 2, L.zoomY, `odstęp początków: ${r > 1e6 ? sci(Math.log10(r), 1) : fmtNum(r, 1)}`, 'value', 'blue'), label('z-info2', zx + ZOOM_W / 2, L.zoomY - 0.9, 'długości kawałka (poza polem powiększenia)', 'muted'));
  }
  if (zoomBlocks.length > 0) actors.push({ kind: 'blocks', id: 'zoom', shape: 'box', items: zoomBlocks });
  labels.push(...(v.extraLabels ?? []));
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const hit = sim.shown.filter((p) => p.hit).length;
  return {
    camera: CAM, actors,
    caption: !reveal ? `Punkty to miejsca startu ${fmtInt(sim.n)} maszyn na pierścieniu okresu (schemat).`
      : `Schemat: punkty to miejsca startu${sim.shown.length < sim.n ? ` (pokazano ${fmtInt(sim.shown.length)} z ${fmtInt(sim.n)} maszyn)` : ''}; ${hit > 0 ? 'pomarańczowe maszyny mają kawałek nałożony na cudzy' : sim.pairs > 0 ? 'nakładające się maszyny nie weszły do pokazanej próbki' : mode === 'skok' ? 'po skokach kawałki leżą obok siebie' : 'żaden kawałek nie nakłada się na cudzy'}.`,
  };
}

// ───────────────────────────── piaskownica: oś czasu + pierścień ─────────────────────────────
export const SANDBOX_AXIS: AxisFrame = { x0: -9.4, x1: 9.4, y: 3.2, lo: -2, hi: 80 };
export interface SandboxMark { key: string; lg: number; color: Color; text: string; level: number }
/** Oś czasu piaskownicy: czas pracy (accent), wiek wszechświata (ink) i czas wyczerpania okresu wybranego generatora na jednej maszynie. */
export function sandboxAxis(marks: SandboxMark[]): { extra: ActorSpec[]; labels: LabelItem[] } {
  const a = SANDBOX_AXIS;
  const ticks = Array.from({ length: Math.floor(a.hi / TICK_STEP) + 1 }, (_, i) => i * TICK_STEP);
  const stems = marks.map((m) => seg(`st-${m.key}`, [[xOf(a, m.lg), a.y], [xOf(a, m.lg), m.level - 0.4]], m.color, 2, { opacity: 0.55, tags: [m.key] }));
  const blocks: BlockItem[] = marks.map((m) => ({ key: m.key, pos: [xOf(a, m.lg), a.y, 0.2], size: [0.34, 0.34, 0.1], color: m.color, tags: [m.key], info: m.text }));
  const labels = marks.map((m) => {
    const x = xOf(a, m.lg);
    return label(`p-${m.key}`, x, m.level, m.text, 'value', m.color, x < -3 ? 'left' : x > 3 ? 'right' : 'center', [m.key]);
  });
  return { extra: [axisActor(a, ticks, `czas w sekundach (każda kreska to ${pow10(TICK_STEP)} razy więcej)`), { kind: 'lines', id: 'laczniki', series: stems }, { kind: 'blocks', id: 'znaczniki', shape: 'box', items: blocks }], labels };
}

export const rateText = (r: number): string => {
  const e = Math.floor(Math.log10(r) + 1e-9), m = r / 10 ** e;
  return m === 1 ? pow10(e) : `${fmtFixed(m, 0)} × ${pow10(e)}`;
};

// ───────────────────────────── żywe wzory (kroki i piaskownica) ─────────────────────────────
/** Farma: liczba maszyn, tempo na maszynę (liczb na sekundę) i czas pracy w sekundach. */
export interface Farm { n: number; rate: number; secs: number }
export const DEFAULT_FARM: Farm = { n: MACHINES, rate: RATE, secs: DAY_S };
export const pieceLog10 = (f: Farm): number => Math.log10(f.rate * f.secs);
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const periodTerm = (k: GenKey): FormulaTerm => term(`okres ${GENS[k].name}`, finite(log10Period(GENS[k].log2)), periodText(GENS[k].log2), k);
const rateTerm = (rate: number, exact: boolean): FormulaTerm => term('tempo losowania (liczb na sekundę)', rate, exact ? fmtInt(rate) : rateText(rate));
/** Czas wyczerpania okresu: xorshift32 w sekundach (pełne liczby), pozostałe w latach. */
export function timeFormula(k: GenKey, farm: Farm = DEFAULT_FARM): LiveFormula {
  const g = GENS[k], lg = exhaustLog10(g.log2, farm.rate), name = `czas wyczerpania okresu ${g.name}`;
  if (g.log2 <= 32) return { result: term(name, finite(lg), fmtTime(lg), k), expr: [periodTerm(k), '/', rateTerm(farm.rate, true)] };
  return {
    result: term(name, finite(exhaustYearsLog10(g.log2, farm.rate)), fmtTime(lg), k),
    expr: [periodTerm(k), '/', rateTerm(farm.rate, false), '/', term('sekundy w roku', YEAR_S, fmtInt(YEAR_S))],
    note: 'Pierwsze dzielenie daje czas w sekundach, drugie zamienia sekundy na lata.',
  };
}
export const pieceFormula = (farm: Farm = DEFAULT_FARM): LiveFormula => ({
  result: term('długość kawałka na maszynę (liczb)', farm.rate * farm.secs, bigText(farm.rate * farm.secs), 'kawalek'),
  expr: [rateTerm(farm.rate, false), '×', term('czas pracy w sekundach', farm.secs, fmtInt(farm.secs))],
});
export function pairsFormula(k: GenKey, farm: Farm = DEFAULT_FARM): LiveFormula {
  const g = GENS[k], lg = pairsLog10(farm.n, pieceLog10(farm), g.log2), piece = bigText(farm.rate * farm.secs);
  return {
    result: term(`spodziewana liczba nakładających się par (${g.name})`, finite(lg), fmtPairs(lg), k),
    expr: [term('liczba maszyn', farm.n, fmtInt(farm.n)), '×', term('(liczba maszyn − 1)', farm.n - 1, `(${fmtInt(farm.n)} − 1)`), '×', term('długość kawałka', farm.rate * farm.secs, piece, 'kawalek'), '/', periodTerm(k)],
    note: `Różnych par maszyn jest ${fmtInt((farm.n * (farm.n - 1)) / 2)}, a każda nakłada się z szansą „2 × długość kawałka / okres”; wzór liczy je wszystkie naraz.`,
  };
}
