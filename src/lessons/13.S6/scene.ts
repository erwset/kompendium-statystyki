/**
 * Lekcja 13.S6 — sceny płaskie (ortho). Kolory: `blue` = zgodne z dobrym generatorem, `orange` = odstępstwo,
 * `accent` = oczekiwanie / próg. Panele: doba (starty na godzinę), okienko tłoku (starty co 1 ms; sesje w tym samym
 * milisekundzie stoją jedna na drugiej), histogram 6 punktów, tablica par 6 × 6 z rzędem ostatnich bitów, bateria 20 testów
 * na osi logarytmicznej wartości p (kreski 0,05 i progu Holma 0,05 / 20).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec } from '../../engine/types';
import { ALPHA, EXP_RANDOM, K, RESTART_H, SEED_BITS, TESTS, sumOf, type Day } from './model';

const W = 24;
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: W, viewHeight: (W * 631) / 684 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 16, viewHeight: (16 * 450) / 667 };
export const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 16, viewHeight: (16 * 470) / 624 };

// ───────────── napisy ─────────────
const SUP: Record<string, string> = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
export const sup = (n: number): string => String(n).split('').map((c) => SUP[c] ?? c).join('');
/** „2,7 × 10⁻¹²” — liczba w zapisie naukowym z jednym miejscem po przecinku. */
export function fmtExp(x: number): string {
  let e = Math.floor(Math.log10(x)), m = x / 10 ** e;
  if (Math.round(m * 10) >= 100) { m /= 10; e += 1; }
  return `${fmtFixed(m, 1)} × 10${sup(e)}`;
}
export const pText = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${fmtP(p)}`);
export const hourText = (h: number): string => `${h}:00`;
export const STAGES = ['kolizje', 'zegar', 'histogram', 'pary', 'naprawa', 'bateria', 'odpowiedź'];
/** Nazwy 20 testów baterii (kolejność jak w model.ts). */
export const BATTERY_NAMES = [
  'równomierność, 10 przedziałów', 'równomierność, 100 przedziałów', 'równomierność, 1 000 przedziałów',
  'pary w kwadracie 8 × 8', 'pary w kwadracie 64 × 64', 'trójki w sześcianie 4 × 4 × 4', 'trójki w sześcianie 8 × 8 × 8',
  'trójki w sześcianie 16 × 16 × 16', 'serie powyżej i poniżej 0,5', 'odstępy między wynikami z przedziału od 0 do 0,1',
  'odstępy między wynikami z przedziału od 0,5 do 1', 'odstępy między wynikami z przedziału od 0,9 do 1', 'korelacja kolejnych wyników',
  'korelacja wyników co 2', 'korelacja wyników co 5', 'odstępy urodzinowe', 'równomierność punktów odrodzenia',
  'pary kolejnych odrodzeń 6 × 6', 'parzystość kolejnych odrodzeń', 'serie parzystości odrodzeń',
];

// ───────────── klocki pomocnicze ─────────────
const lbl = (key: string, x: number, y: number, text: string, o: Partial<LabelItem> = {}): LabelItem => ({ key, pos: [x, y, 0.3], text, style: 'normal', ...o });
const line = (key: string, pts: Array<[number, number]>, o: Partial<LineSeries> = {}): LineSeries => ({ key, points: pts.map(([x, y]) => [x, y, 0.2]), color: 'accent', width: 2, ...o });

function stageBar(stage: number): LabelItem[] {
  const ppu = 631 / CAM.viewHeight!;
  let x = -11.6;
  return STAGES.map((name, i) => {
    const text = `${i + 1} ${name}`, cur = i + 1 === stage;
    const it = lbl(`etap${i + 1}`, x, 10.3, text, { style: cur ? 'normal' : 'muted', color: cur ? 'accent' : 'muted', anchor: 'left', keepLit: true });
    x += (text.length * 7 + 22) / ppu;
    return it;
  });
}

/** Doba: starty sesji na godzinę; godzina restartu `orange`, gdy `rushHot`. */
export function timelineActors(id: string, d: Day, ox: number, oy: number, w: number, h: number, rushHot: boolean, note = true): ActorSpec[] {
  const top = Math.max(...d.hours), yMax = top > 0 ? niceMax(top) : 1, bw = w / 24;
  const blocks: BlockItem[] = d.hours.map((c, i) => {
    const bh = Math.max(0.001, (c / yMax) * h);
    return { key: `h${i}`, pos: [ox + (i + 0.5) * bw, oy + bh / 2, 0], size: [bw * 0.8, bh, 0.2], color: rushHot && i === RESTART_H ? 'orange' : 'blueSoft', info: `${hourText(i)}–${hourText(i + 1)}: ${fmtInt(c)} startów` };
  });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: `${id}-x`, from: [ox, oy, 0], to: [ox + w, oy, 0], ticks: [0, 4, 8, 12, 16, 20, 24].map((v) => ({ t: v / 24, label: hourText(v) })), title: 'godzina doby' },
    { kind: 'axis', id: `${id}-y`, from: [ox, oy, 0], to: [ox, oy + h, 0], ticks: axisTicks([0, yMax], 2, fmtInt), tickDir: [-1, 0, 0], title: 'starty na godzinę' },
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items: blocks },
  ];
  if (note) actors.push({ kind: 'labels', id: `${id}-opis`, items: [lbl('szczyt', ox + (RESTART_H + 1) * bw + 0.2, oy + (top / yMax) * h - 0.3, `${hourText(RESTART_H)}–${hourText(RESTART_H + 1)}: ${fmtInt(top)} startów`, { anchor: 'left', color: rushHot ? 'orange' : undefined })] });
  return actors;
}
function niceMax(v: number): number {
  const step = 10 ** Math.floor(Math.log10(Math.max(1, v))) / 2;
  return Math.ceil((v * 1.02) / step) * step;
}

/** Okienko tłoku: każda sesja to kreska w swojej milisekundzie; ta sama chwila → kreski jedna na drugiej. */
export function rushActors(id: string, d: Day, ox: number, oy: number, w: number, hMax: number): ActorSpec[] {
  const maxLv = Math.max(1, ...d.rushLevel.map((l) => l + 1));
  const dy = Math.min(0.32, hMax / maxLv), bw = Math.max(0.04, Math.min(0.12, (w / Math.max(1, d.rushMs)) * 0.8));
  const blocks: BlockItem[] = d.rushX.map((x, i) => ({
    key: i, pos: [ox + (x / Math.max(d.rushMs, 1e-9)) * w, oy + dy * (d.rushLevel[i] + 0.5), 0], size: [bw, dy * 0.85, 0.2],
    color: d.rushShared[i] ? 'orange' : 'blue', info: `start ${fmtFixed(x, 3)} ms po restarcie${d.rushShared[i] ? ', ziarno wspólne z inną sesją' : ''}`,
  }));
  return [
    { kind: 'axis', id: `${id}-x`, from: [ox, oy, 0], to: [ox + w, oy, 0], ticks: axisTicks([0, d.rushMs], 4, fmtInt), title: 'ms od restartu' },
    { kind: 'blocks', id: `${id}-starty`, shape: 'box', items: blocks },
  ];
}

/** Histogram 6 punktów odrodzenia z linią oczekiwanej liczebności. */
export function histActors(id: string, counts: readonly number[], ox: number, oy: number, w: number, h: number, withCounts: boolean): ActorSpec[] {
  const yMax = niceMax(Math.max(...counts)), e = sumOf(counts) / K, bw = w / K, ye = oy + (e / yMax) * h;
  const labels: LabelItem[] = [];
  const blocks: BlockItem[] = counts.map((c, i) => {
    const bh = Math.max(0.001, (c / yMax) * h), x = ox + (i + 0.5) * bw;
    labels.push(lbl(`p${i}`, x, oy - 0.45, withCounts ? `punkt ${i + 1}` : `${i + 1}`, { style: 'muted' }));
    if (withCounts) labels.push(lbl(`c${i}`, x, oy - 1.1, fmtInt(c), { style: 'muted', color: 'blue' }));
    return { key: `b${i}`, pos: [x, oy + bh / 2, 0], size: [bw * 0.6, bh, 0.2], color: 'blue', info: `punkt ${i + 1}: ${fmtInt(c)} odrodzeń` };
  });
  return [
    { kind: 'axis', id: `${id}-y`, from: [ox, oy, 0], to: [ox, oy + h, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'liczba odrodzeń' },
    { kind: 'lines', id: `${id}-dno`, series: [line('dno', [[ox, oy], [ox + w, oy]], { color: 'grid', width: 1 })] },
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items: blocks },
    { kind: 'lines', id: `${id}-ocz`, series: [line('e', [[ox, ye], [ox + w, ye]], { width: 3, tags: ['oczekiwane'] })] },
    { kind: 'labels', id: `${id}-podpisy`, items: withCounts ? [...labels, lbl('e', ox + w + 0.1, ye, `oczekiwane ${fmtFixed(e, 1)}`, { anchor: 'left', color: 'accent', style: 'muted' })] : labels },
  ];
}

/** Tablica par 6 × 6 (wiersz = poprzedni punkt, kolumna = następny). Puste komórki `orangeSoft` z kreską `orange`. */
export function pairActors(id: string, table: readonly number[], ox: number, oy: number, cell: number, withCounts: boolean, titles = true): ActorSpec[] {
  const max = Math.max(1, ...table), blocks: BlockItem[] = [], hatch: LineSeries[] = [], labels: LabelItem[] = [];
  for (let r = 0; r < K; r++) for (let c = 0; c < K; c++) {
    const v = table[r * K + c], x = ox + (c + 0.5) * cell, y = oy + (K - r - 0.5) * cell;
    blocks.push({ key: `k${r}-${c}`, pos: [x, y, 0], size: [cell * 0.94, cell * 0.94, 0.1], color: v === 0 ? 'orangeSoft' : 'blue', opacity: v === 0 ? 1 : 0.25 + (0.75 * v) / max, tags: [v === 0 ? 'puste' : 'pelne'], info: `po punkcie ${r + 1} punkt ${c + 1}: ${fmtInt(v)} par` });
    const hc = cell * 0.4;
    hatch.push(line(`x${r}-${c}`, [[x - hc, y - hc], [x + hc, y + hc]], { color: 'orange', width: 2, opacity: v === 0 ? 1 : 0, tags: ['puste'] }));
    if (withCounts) labels.push(lbl(`n${r}-${c}`, x, y, fmtInt(v), { style: 'muted', color: v === 0 ? 'orange' : 'ink' }));
  }
  for (let i = 0; i < K; i++) {
    labels.push(lbl(`r${i}`, ox - 0.15, oy + (K - i - 0.5) * cell, `${i + 1}`, { style: 'muted', anchor: 'right' }));
    labels.push(lbl(`c${i}`, ox + (i + 0.5) * cell, oy + K * cell + 0.35, `${i + 1}`, { style: 'muted' }));
  }
  if (titles) labels.push(
    lbl('tk', ox + (K * cell) / 2, oy + K * cell + 1.05, 'kolumna: następny punkt', { style: 'muted' }),
    lbl('tw', ox + (K * cell) / 2, oy - 0.5, 'wiersz: poprzedni punkt', { style: 'muted' }),
  );
  return [
    { kind: 'blocks', id: `${id}-komorki`, shape: 'box', items: blocks },
    { kind: 'lines', id: `${id}-kreski`, series: hatch },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

/** Rząd ostatnich bitów kolejnych wyjść: 0 `blue`, 1 `orange`. */
export function bitActors(id: string, bits: readonly number[], ox: number, y: number, size: number, title: string): ActorSpec[] {
  return [
    { kind: 'blocks', id: `${id}-bity`, shape: 'box', items: bits.map((b, i) => ({ key: `b${i}`, pos: [ox + (i + 0.5) * size, y, 0], size: [size * 0.85, size * 0.85, 0.1], color: b ? 'orange' : 'blue', opacity: 0.5, info: `wyjście ${i + 1}: ostatni bit ${b}` })) },
    { kind: 'labels', id: `${id}-bity-podpisy`, items: [lbl('t', ox, y + size * 0.6 + 0.35, title, { anchor: 'left', style: 'muted' }), ...bits.map((b, i) => lbl(`b${i}`, ox + (i + 0.5) * size, y, `${b}`, { style: 'muted' }))] },
  ];
}

const LOG0 = -3;
const pPos = (p: number): number => (Math.log10(Math.max(p, 10 ** LOG0)) - LOG0) / -LOG0;
export const HOLM_MIN = ALPHA / TESTS;
/** Bateria: 20 słupków od p = 0,001 do wartości p (oś logarytmiczna), kreska 0,05 i przerywana kreska Holma. */
export function batteryActors(id: string, ps: readonly number[], ox: number, oy: number, w: number, h: number, numbers: 'all' | 'some'): ActorSpec[] {
  const bw = w / TESTS, labels: LabelItem[] = [];
  const blocks: BlockItem[] = ps.map((p, i) => {
    const bh = Math.max(0.001, pPos(p) * h), x = ox + (i + 0.5) * bw;
    if (numbers === 'all' || (i + 1) % 5 === 0 || i === 0) labels.push(lbl(`n${i}`, x, oy - 0.4, `${i + 1}`, { style: 'muted' }));
    return { key: `t${i}`, pos: [x, oy + bh / 2, 0], size: [bw * 0.6, bh, 0.2], color: p < ALPHA ? 'orange' : 'blue', info: `test ${i + 1} (${BATTERY_NAMES[i]}): ${pText(p)}` };
  });
  const tick = (p: number, label: string): AxisTick => ({ t: pPos(p), label });
  return [
    { kind: 'axis', id: `${id}-y`, from: [ox, oy, 0], to: [ox, oy + h, 0], tickDir: [-1, 0, 0], title: 'wartość p',
      ticks: [tick(0.001, '0,001'), tick(HOLM_MIN, fmtNum(HOLM_MIN, 4)), tick(0.01, '0,01'), tick(ALPHA, fmtNum(ALPHA)), tick(0.1, '0,1'), tick(1, '1')] },
    { kind: 'blocks', id: `${id}-testy`, shape: 'box', items: blocks },
    { kind: 'lines', id: `${id}-progi`, series: [
      line('a', [[ox, oy + pPos(ALPHA) * h], [ox + w, oy + pPos(ALPHA) * h]], { width: 2, tags: ['prog'] }),
      line('h', [[ox, oy + pPos(HOLM_MIN) * h], [ox + w, oy + pPos(HOLM_MIN) * h]], { width: 2, dashed: true, tags: ['holm'] }),
    ] },
    { kind: 'labels', id: `${id}-numery`, items: labels },
  ];
}

// ───────────── sceny kroków ─────────────
export interface Look {
  stage: number;
  day: Day;            // dzień ze źródłem „zegar ms” i LCG mod 6
  fix: Day | null;     // dzień po naprawie
  ps: readonly number[] | null;
}
const counter = (key: string, y: number, text: string, color?: LabelItem['color'], style: LabelItem['style'] = 'normal'): LabelItem => lbl(key, -9, y, text, { anchor: 'left', color, style });

export function stepScene(l: Look): SceneSpec {
  const d = l.day, actors: ActorSpec[] = [];
  const bar = (items: LabelItem[]): void => { actors.push({ kind: 'labels', id: 'pasek', items: [...stageBar(l.stage), ...items] }); };
  if (l.stage <= 1) {
    actors.push(...timelineActors('doba', d, -9, -3, 18, 9, false));
    bar(l.stage === 1 ? [
      counter('obs', -6.6, `pary sesji z tym samym ziarnem w tym losowaniu: ${fmtInt(d.pairs)}`, 'orange', 'value'),
      counter('ocz', -7.8, `oczekiwane przy losowych ziarnach ${SEED_BITS}-bitowych: ${fmtFixed(EXP_RANDOM, 3)}`, 'accent'),
    ] : []);
    return { camera: CAM, actors, caption: l.stage === 0 ? 'Jeden dzień Stacji: starty sesji w każdej godzinie doby.' : 'Każdy słupek to starty sesji w jednej godzinie doby.' };
  }
  if (l.stage === 2) {
    actors.push(...timelineActors('doba', d, -9, 4, 18, 4.2, true, false), ...rushActors('tlok', d, -10, -5.5, 20, 3.4));
    const x0 = -9 + (RESTART_H * 18) / 24, x1 = -9 + ((RESTART_H + 1) * 18) / 24;
    actors.push({ kind: 'lines', id: 'zoom', series: [line('l', [[x0, 4], [-10, -1.8]], { color: 'muted', dashed: true, width: 1 }), line('r', [[x1, 4], [10, -1.8]], { color: 'muted', dashed: true, width: 1 })] });
    bar([
      counter('obs', -8.4, `pary w tłoku w tym losowaniu: ${fmtInt(d.rushPairs)}; oczekiwane z zegara: ${fmtFixed(pairsRush(d), 2)}`, 'orange'),
      counter('poza', -9.6, `poza tłokiem: ${fmtInt(d.pairs - d.rushPairs)}; pomarańczowe kreski dzielą ziarno z inną sesją`, undefined, 'muted'),
    ]);
    return { camera: CAM, actors, caption: `Tłok po restarcie o ${hourText(RESTART_H)}: ${fmtInt(d.rush)} startów w ${fmtInt(d.rushMs)} ms. Kreski jedna na drugiej to sesje z tej samej milisekundy.` };
  }
  if (l.stage === 3) {
    actors.push(...histActors('hist', d.counts, -8, -5.5, 13, 12, true));
    bar([]);
    return { camera: CAM, actors, caption: 'Ile razy gracze odrodzili się w każdym z 6 punktów. Kreska to liczebność oczekiwana przy równych szansach.' };
  }
  if (l.stage === 4 || l.stage === 5) {
    const t = l.stage === 4 ? d.table : l.fix!.table;
    actors.push(...pairActors('pary', t, -10, -5.5, 1.5, true));
    if (l.stage === 4) actors.push(...bitActors('lcg', d.bits, 0.6, 1.5, 0.6, `ostatni bit ${d.bits.length} kolejnych stanów LCG`));
    bar([]);
    return { camera: CAM, actors, emphasize: l.stage === 4 ? ['puste'] : undefined,
      caption: l.stage === 4 ? 'Tablica par: wiersz to punkt odrodzenia, kolumna to następny punkt tego samego gracza. Pomarańczowe komórki są puste.' : 'Ta sama tablica par po naprawie: ziarno ze skrótu identyfikatorów, punkty z górnych bitów SplitMix64.' };
  }
  actors.push(...batteryActors('bat', l.ps!, -9, -6.5, 19, 14, 'all'));
  bar([lbl('legenda', -9, -8.1, 'kreska ciągła: 0,05 (jeden test); przerywana: 0,05 / 20 (Holm, najmniejsze p)', { anchor: 'left', style: 'muted' })]);
  const spec: SceneSpec = { camera: CAM, actors, caption: 'Bateria 20 testów po naprawie. Każdy słupek sięga do wartości p swojego testu (skala logarytmiczna).' };
  return spec;
}
export const pairsRush = (d: Day): number => (d.rush * (d.rush - 1)) / 2 / d.ticks;
