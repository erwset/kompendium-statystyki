import { clamp01, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LiveFormula, OverlaySpec, Vec3 } from '../../engine/types';
import {
  A, ANALOG_BUILD, ANALOG_MS, B, C, CRITERIA, GPU_PCT, NOISE_MS, PRE_HI, PRE_LO, PRIOR_WORK, RUNG_TEXT, TOTAL, TUNNEL_MS, share,
  type CritStatus, type Rung, type Stage,
} from './model';

// Układ: lewa połowa — klocki 1 000 wdrożeń (25 kolumn × 40 wierszy), prawa — skala pewności i kryteria.
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 22.2, viewWidth: 24 };
const COLS = 25, PITCH = 0.42, GX0 = -11.3, GY0 = 8.9, GRID_CX = GX0 + ((COLS - 1) * PITCH) / 2;

/** Napisy liczb używane w całej lekcji. */
export const pct1 = (x: number): string => fmtPct(x, 1);
export const ms = (x: number): string => `${fmtNum(x, 2)} ms`;
export const msAbs = (x: number): string => fmtNum(Math.abs(x), 2);
export const counterText = (s: Stage): string => `działa: ${fmtInt(s.work)} z ${fmtInt(s.work + s.not)} = ${pct1(share(s))}`;

/** Szansa po sprawdzianie jako wzór: działające / (działające + niedziałające). */
export function shareFormula(st: Stage, label: string): LiveFormula {
  const w = { label: 'działające', value: st.work, text: fmtInt(st.work), tag: 'dziala' };
  return { result: { label, value: share(st), text: pct1(share(st)), tag: 'dziala' },
    expr: [w, '/', '(', w, '+', { label: 'niedziałające', value: st.not, text: fmtInt(st.not), tag: 'nie-dziala' }, ')'] };
}

const alive = (i: number, s: Stage, prior: number): boolean => (i < prior ? i < s.work : i - prior < s.not);
const GRID_CACHE = new WeakMap<readonly number[], Map<string, BlockItem[]>>();
/** Klocki: rdzeń `orange` = build działa, `blue` = nie działa; odpadłe w sprawdzianie przygasają (`muted`). */
export function gridItems(slots: readonly number[], s: Stage, from?: Stage, p = 1, prior = PRIOR_WORK): BlockItem[] {
  const key = `${prior}/${s.work}/${s.not}`;
  let cache = GRID_CACHE.get(slots);
  if (!cache) { cache = new Map(); GRID_CACHE.set(slots, cache); }
  if (p >= 1 && cache.has(key)) return cache.get(key)!;
  const items: BlockItem[] = [];
  for (let i = 0; i < TOTAL; i++) {
    const works = i < prior, now = alive(i, s, prior), before = from ? alive(i, from, prior) : now;
    const base: Color = works ? 'orange' : 'blue';
    let color: Color = now ? base : 'muted', opacity = now ? 1 : 0.45;
    if (before && !now && p < 1) { color = base; opacity = lerp(1, 0.45, p); }
    items.push({
      key: i, pos: [GX0 + (slots[i] % COLS) * PITCH, GY0 - Math.floor(slots[i] / COLS) * PITCH, 0], size: [0.34, 0.34, 0.1], color, opacity,
      tags: [works ? 'dziala' : 'nie-dziala'], info: `wdrożenie ${i + 1}: ${works ? 'działa' : 'nie działa'}${now ? '' : ', odpadło w sprawdzianie'}`,
    });
  }
  if (p >= 1) cache.set(key, items);
  return items;
}
export function gridActors(slots: readonly number[], s: Stage, counter: string, opts: { from?: Stage; p?: number; legend?: number; muted?: boolean; prior?: number } = {}): ActorSpec[] {
  const legend = opts.legend ?? 1, y = -8.5;
  const items: LabelItem[] = [
    { key: 'licznik', pos: [GRID_CX, 9.9, 0.2], text: counter, style: 'value', color: 'orange', tags: ['dziala'] },
    { key: 'l-dziala', pos: [GX0 + 0.3, y, 0.2], text: 'działa', style: 'muted', anchor: 'left', opacity: legend },
    { key: 'l-nie', pos: [GX0 + 3.0, y, 0.2], text: 'nie działa', style: 'muted', anchor: 'left', opacity: legend },
    { key: 'l-odpadl', pos: [GX0 + 6.5, y, 0.2], text: 'odpadło', style: 'muted', anchor: 'left', opacity: legend * (opts.muted ? 1 : 0) },
  ];
  const swatch = (k: string, x: number, color: Color, op: number): BlockItem => ({ key: k, pos: [x, y, 0], size: [0.34, 0.34, 0.1], color, opacity: op });
  return [
    { kind: 'blocks', id: 'klocki', shape: 'box', items: gridItems(slots, s, opts.from, opts.p ?? 1, opts.prior) },
    { kind: 'blocks', id: 'legenda-klocki', shape: 'box', items: [swatch('d', GX0, 'orange', legend), swatch('n', GX0 + 2.7, 'blue', legend), swatch('o', GX0 + 6.2, 'muted', legend * (opts.muted ? 0.45 : 0))] },
    { kind: 'labels', id: 'klocki-podpisy', items },
  ];
}

// ── skala pewności (prawa góra) ──
const RAIL_X = 2.2, RUNG_Y: Record<Rung, number> = { wykazano: 8.6, sugeruje: 6.2, zgodne: 3.8 };
const RUNG_DESC: Record<Rung, string> = { wykazano: 'losowy przydział, plan z góry', sugeruje: 'zastępstwo + sprawdziany', zgodne: 'porównanie, naiwne przed/po' };
const MARK_X = [1.5, 2.2, 2.9];
export interface Marker { key: string; text: string; rung: Rung }
export function ladderActors(markers: readonly Marker[], title: string, desc: number, opacity = 1): ActorSpec[] {
  const rungs = Object.entries(RUNG_Y) as Array<[Rung, number]>;
  const labels: LabelItem[] = [{ key: 'tytul', pos: [0.6, 10.3, 0.2], text: title, style: 'title', anchor: 'left', opacity }];
  for (const [r, y] of rungs) {
    labels.push({ key: r, pos: [3.6, y, 0.2], text: RUNG_TEXT[r], style: 'value', anchor: 'left', opacity });
    labels.push({ key: `${r}-opis`, pos: [3.6, y - 0.75, 0.2], text: RUNG_DESC[r], style: 'muted', anchor: 'left', opacity: opacity * desc });
  }
  const marks: BlockItem[] = [], markLabels: LabelItem[] = [];
  markers.forEach((m, i) => {
    const x = MARK_X[i % MARK_X.length], y = RUNG_Y[m.rung];
    marks.push({ key: m.key, pos: [x, y, 0.1], size: [0.36, 0.36, 0.1], color: 'accent', opacity, tags: ['znacznik'], info: `zdanie ${m.text}: ${RUNG_TEXT[m.rung]}` });
    markLabels.push({ key: m.key, pos: [x, y + 0.6, 0.2], text: m.text, style: 'value', color: 'accent', opacity, tags: ['znacznik'] });
  });
  return [
    { kind: 'lines', id: 'drabina', series: [
      { key: 'szyna', points: [[RAIL_X - 1.2, 2.9, 0], [RAIL_X - 1.2, 9.5, 0]], color: 'grid', width: 2, opacity },
      ...rungs.map(([r, y]) => ({ key: r, points: [[RAIL_X - 1.2, y, 0], [RAIL_X + 1.2, y, 0]] as Vec3[], color: 'ink' as Color, width: 3, opacity })),
    ] },
    { kind: 'blocks', id: 'znaczniki', shape: 'box', items: marks },
    { kind: 'labels', id: 'szczeble', items: labels },
    { kind: 'labels', id: 'znaczniki-podpisy', items: markLabels },
  ];
}

// ── kryteria Bradforda Hilla (prawy dół) ──
const CRIT_TEXT: Record<string, string> = {
  sila: `siła: ${fmtFixed(A.effect, 2)} ms przy szumie dnia ${fmtNum(NOISE_MS)} ms`,
  spojnosc: `spójność: Tunel, pół cząsteczek: ${ms(TUNNEL_MS)}`,
  swoistosc: 'swoistość: Hol bez cząsteczek bez skoku',
  kolejnosc: 'kolejność w czasie: skok w dniu wdrożenia',
  gradient: 'gradient (dawka): brak danych',
  mechanizm: `mechanizm: renderer cząsteczek ${fmtPct(GPU_PCT)} krócej`,
  zgodnosc: `zgodność: testy wydajności ${fmtFixed(PRE_LO, 1)}…${fmtFixed(PRE_HI, 1)} ms`,
  eksperyment: 'eksperyment: brak, wymuszona aktualizacja',
  analogia: `analogia: build ${ANALOG_BUILD}, ${ms(ANALOG_MS)}`,
};
const CRIT_COLOR: Record<CritStatus, Color> = { ok: 'accent', brak: 'neutral', przeczy: 'orangeSoft' };
export function criteriaActors(opacity: number): ActorSpec[] {
  const y0 = 0.6, dy = 1.05, x = 0.6;
  const fields: BlockItem[] = CRITERIA.map((c, i) => ({
    key: c.id, pos: [x, y0 - i * dy, 0], size: [0.7, 0.7, 0.1], color: CRIT_COLOR[c.status], opacity,
    tags: [`kryterium-${c.status}`], info: `${c.name}: ${c.status === 'ok' ? 'spełnione' : c.status === 'brak' ? 'brak danych' : 'przeczy'}`,
  }));
  const ly = y0 - CRITERIA.length * dy;
  fields.push({ key: 'l-ok', pos: [x, ly, 0], size: [0.4, 0.4, 0.1], color: 'accent', opacity }, { key: 'l-brak', pos: [x + 3.6, ly, 0], size: [0.4, 0.4, 0.1], color: 'neutral', opacity });
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [0.3, y0 + 1.0, 0.2], text: 'kryteria Bradforda Hilla dla zdania A', style: 'title', anchor: 'left', opacity },
    ...CRITERIA.map((c, i): LabelItem => ({ key: c.id, pos: [x + 0.5, y0 - i * dy, 0.2], text: CRIT_TEXT[c.id], anchor: 'left', opacity, tags: [`kryterium-${c.status}`] })),
    { key: 'l-ok', pos: [x + 0.4, ly, 0.2], text: 'spełnione', style: 'muted', anchor: 'left', opacity },
    { key: 'l-brak', pos: [x + 4.0, ly, 0.2], text: 'brak danych', style: 'muted', anchor: 'left', opacity },
  ];
  return [{ kind: 'blocks', id: 'kryteria', shape: 'box', items: fields }, { kind: 'labels', id: 'kryteria-podpisy', items: labels }];
}

// ── nakładki u dołu (kroki 6–7) ──
/** Liczba tygodni po wdrożeniu w dopełniaczu („trzech tygodni”). */
export const WEEKS_TXT = A.weeks === 3 ? 'trzech' : fmtInt(A.weeks);
export const SENT_A_OLD =`Build ${A.build} przyspieszył Arenę o ${msAbs(A.effect)} ms.`;
export const SENT_B_OLD = `Nowe cienie powodują dłuższe sesje (p = ${fmtNum(B.p)}).`;
export const SENT_C_OLD = 'Dźwięk przestrzenny nie ma wpływu na wydajność.';
export const ciA = `95%: ${fmtNum(-A.hi, 1)}–${fmtNum(-A.lo, 1)} ms`;
export const ciC = `95%: ${fmtSigned(C.lo, 2)}…${fmtSigned(C.hi, 2)} ms`;
export const SENT_B_NEW = `Gracze, którzy sami włączyli wysokie cienie, grają średnio o ${fmtNum(B.diffMin, 1)} min dłużej; to porównanie obserwacyjne, więc wynik jest zgodny także z tym, że cienie włączają głównie zapaleńcy (analiza błędu konfiguracji cieni z lekcji 11.16 sugeruje efekt przeciwny, ok. ${fmtNum(B.ivMin)} min).`;
export const SENT_C_NEW = `W teście z losowym przydziałem nie wykryto wpływu dźwięku na czas klatki: ${fmtSigned(C.diff, 2)} ms (${ciC}); przedział 95% wyklucza wpływ większy niż ${fmtFixed(C.hi, 2)} ms, mniejszego nie wykluczamy.`;
export const PARTS_A: ReadonlyArray<[string, string]> = [
  ['1. efekt', `skrócił czas klatki w Arenie o ok. ${msAbs(A.effect)} ms`],
  ['2. przedział', ciA],
  ['3. metoda', 'przerwany szereg z rytmem tygodnia, poprawka na autokorelację'],
  ['4. założenie', 'bez buildu trend sprzed wdrożenia trwałby dalej'],
  ['5. ograniczenie', `wynik dotyczy ${A.weeks === 3 ? 'trzech' : fmtInt(A.weeks)} tygodni po wdrożeniu`],
];
export const SENT_A_NEW = `Przerwany szereg z rytmem tygodnia (z poprawką na autokorelację) sugeruje, że build ${A.build} skrócił czas klatki w Arenie o ok. ${msAbs(A.effect)} ms (${ciA}); zakładamy, że bez buildu trend sprzed wdrożenia trwałby dalej; fałszywe daty, Hol i metryki placebo nie wskazują innej przyczyny; wynik dotyczy ${A.weeks === 3 ? 'trzech' : fmtInt(A.weeks)} tygodni po wdrożeniu.`;
export function partsOverlay(): OverlaySpec {
  return {
    kind: 'table', id: 'wniosek', placement: 'bottom', title: 'Zdanie A przed przepisaniem i jego pięć części po przepisaniu (szczebel „sugeruje”)', columns: ['fragment'],
    rows: [{ header: 'było', cells: [{ text: SENT_A_OLD }] }, ...PARTS_A.map(([h, t]) => ({ header: h, cells: [{ text: t, strong: true }] }))],
  };
}
export function rewriteOverlay(): OverlaySpec {
  return {
    kind: 'table', id: 'wniosek', placement: 'bottom', title: 'Zdania B i C przed i po przepisaniu', columns: ['było', 'po przepisaniu'],
    rows: [
      { header: 'B', cells: [{ text: SENT_B_OLD }, { text: SENT_B_NEW, strong: true }] },
      { header: 'C', cells: [{ text: SENT_C_OLD }, { text: SENT_C_NEW, strong: true }] },
    ],
  };
}

// ── tryb wzoru w piaskownicy: pasek szansy po każdym etapie ──
export function barActors(shares: readonly number[], names: readonly string[]): ActorSpec[] {
  const W = 10, x0 = -11.4, items: BlockItem[] = [], labels: LabelItem[] = [];
  shares.forEach((p, i) => {
    const y = 7.6 - i * 3.2, a = clamp01(p) * W, b = W - a;
    if (a > 0.001) items.push({ key: `a${i}`, pos: [x0 + a / 2, y, 0], size: [a, 0.9, 0.1], color: 'orange', tags: ['dziala'] });
    if (b > 0.001) items.push({ key: `b${i}`, pos: [x0 + a + b / 2, y, 0], size: [b, 0.9, 0.1], color: 'blue', tags: ['nie-dziala'] });
    labels.push({ key: `n${i}`, pos: [x0, y + 1.05, 0.2], text: names[i], anchor: 'left' });
    labels.push({ key: `v${i}`, pos: [x0 + W, y + 1.05, 0.2], text: pct1(p), style: 'value', color: 'orange', anchor: 'right', tags: ['dziala'] });
  });
  return [{ kind: 'blocks', id: 'paski', shape: 'box', items }, { kind: 'labels', id: 'paski-podpisy', items: labels }];
}
