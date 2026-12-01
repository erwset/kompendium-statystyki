/** Lekcja 13.4 — sceny: mapa katalogu, pas notatki, wodospad, histogram pułapki 1. */
import { phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec } from '../../engine/types';
import { histogram } from '../../stats/describe';
import { getEntry } from '../registry';
import {
  BUILD, CATALOG, ERR_PER_SESSION_AFTER, ERR_PER_SESSION_BEFORE, FAMILIES, MIX_MS, NAIVE_MS, NOTE_EVENTS_MLN, NOTE_P,
  type FamilyId, type NoteSentence, type Pitfall, DROP_PER_SESSION, TREND_MS, byFamily, familyOf, leftForBuild, lessonsOf,
} from './model';

/** Tytuł lekcji ze spisu: „lekcja 12.1 (Pseudoreplikacja)”. */
export const lessonLabel = (id: string): string => `lekcja ${id} (${getEntry(id)?.title ?? 'w planie'})`;
export const ms2 = (x: number): string => `${fmtFixed(x, 2)} ms`;

// ───────────────────────────── notatka ─────────────────────────────

export const NOTE: readonly NoteSentence[] = [
  { id: 'n1', text: `Po buildzie ${BUILD} błędy klienta w Tunelu spadły o ${fmtPct(DROP_PER_SESSION)} (z ${fmtFixed(ERR_PER_SESSION_BEFORE, 2)} do ${fmtFixed(ERR_PER_SESSION_AFTER, 2)} na sesję).`, cards: ['C5'], foundAt: 'cd' },
  { id: 'n2', text: `p < ${fmtNum(NOTE_P, 4)} z testu na ${fmtNum(NOTE_EVENTS_MLN, 1)} mln zdarzeń.`, cards: ['A1'], foundAt: 'ab' },
  { id: 'n3', text: 'Porównałem środę–piątek po wdrożeniu z całym tygodniem przed.', cards: ['D3'], foundAt: 'cd' },
  { id: 'n4', text: 'Mapa błędów pokazuje nowe gorące miejsce przy wejściu do Tunelu.', cards: ['E10', 'C7'], foundAt: 'efg' },
  { id: 'n5', text: 'Build rozwiązał problem.', cards: ['G4'], foundAt: 'efg' },
];
export const NOTE_ERRORS = NOTE.filter((n) => n.cards.length > 0).length;
export const noteText = (): string => NOTE.map((n) => n.text).join(' ');
/** Krótka nazwa błędu zdania (rodzina: nazwa karty). */
export const noteVerdict = (n: NoteSentence): string => n.cards.map((c) => { const p = CATALOG.find((q) => q.id === c)!; return `${p.family}: ${p.name}`; }).join(' + ');

// ───────────────────────────── mapa katalogu ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 14, viewHeight: 12.9 };
const COL_X = (c: number): number => -6 + 2 * c;
const ROW_Y = (r: number): number => 5 - 0.55 * r;
const CARD: [number, number, number] = [1.85, 0.42, 0.1];

export interface MapLook {
  /** Karty pomarańczowe (pasują / znalezione). */
  lit?: ReadonlySet<string>;
  /** Karty przygaszone (odfiltrowane). */
  dim?: ReadonlySet<string>;
  /** Karta wybrana (niebieska z obwódką). */
  selected?: string | null;
  /** Rodziny, których pytanie jest bieżące (nagłówek `accent`). */
  accent?: ReadonlySet<FamilyId>;
}

function cardPos(p: Pitfall): [number, number] {
  const c = FAMILIES.findIndex((f) => f.id === p.family), r = byFamily(p.family).indexOf(p);
  return [COL_X(c), ROW_Y(r)];
}

export function mapActors(look: MapLook): ActorSpec[] {
  const lit = look.lit ?? new Set<string>(), dim = look.dim ?? new Set<string>(), acc = look.accent ?? new Set<FamilyId>();
  const cards: BlockItem[] = [], names: LabelItem[] = [], frame: BlockItem[] = [];
  for (const p of CATALOG) {
    const [x, y] = cardPos(p), sel = look.selected === p.id;
    const color: Color = sel ? 'blue' : lit.has(p.id) ? 'orange' : 'neutral';
    const op = dim.has(p.id) && !sel ? 0.25 : 1;
    cards.push({ key: p.id, pos: [x, y, 0], size: CARD, color, opacity: op, tags: [`rodzina-${p.family}`], info: `${p.name} (wyjaśnia: ${lessonLabel(p.owner)})` });
    names.push({ key: p.id, pos: [x, y, 0.2], text: p.short, style: 'normal', color: sel || lit.has(p.id) ? 'ink' : dim.has(p.id) ? 'muted' : 'ink', opacity: op < 1 ? 0.5 : 1 });
    if (sel) frame.push({ key: 'ramka', pos: [x, y, -0.06], size: [CARD[0] + 0.16, CARD[1] + 0.14, 0.05], color: 'accent' });
  }
  const heads: LabelItem[] = FAMILIES.flatMap((f, c) => [
    { key: `${f.id}-litera`, pos: [COL_X(c), 6, 0.2], text: f.id, style: 'title', color: acc.has(f.id) ? 'accent' : 'ink' },
    { key: `${f.id}-slowo`, pos: [COL_X(c), 5.55, 0.2], text: f.head, style: 'muted', color: acc.has(f.id) ? 'accent' : 'muted' },
  ] as LabelItem[]);
  return [
    { kind: 'blocks', id: 'wybor', shape: 'box', items: frame },
    { kind: 'blocks', id: 'karty', shape: 'box', items: cards },
    { kind: 'labels', id: 'nazwy', items: names },
    { kind: 'labels', id: 'naglowki', items: heads },
  ];
}

export const mapScene = (look: MapLook, overlays: OverlaySpec[] = [], caption?: string, extra: ActorSpec[] = []): SceneSpec =>
  ({ camera: CAM, actors: [...mapActors(look), ...extra], overlays, caption });

/** Pas notatki u dołu: zdania i znalezione do danego kroku błędy. */
export function noteBand(found: ReadonlySet<string>, current: ReadonlySet<string>, checked: string): OverlaySpec {
  return {
    kind: 'table', id: 'notatka', placement: 'bottom', title: `Notatka analityka; sprawdzone rodziny: ${checked}`,
    columns: ['zdanie', 'błąd'],
    rows: NOTE.map((n) => ({
      header: n.text,
      cells: [{ text: found.has(n.id) ? noteVerdict(n) : '…', tag: found.has(n.id) ? 'blad' : undefined, strong: current.has(n.id) }],
    })),
  };
}

/** Panel szczegółów karty. */
export function detailPanel(p: Pitfall): OverlaySpec {
  const also = p.also.map(lessonLabel);
  return {
    kind: 'table', id: 'szczegoly', placement: 'bottom', title: `${p.family}. ${p.name}`,
    columns: [''],
    rows: [
      { header: 'kusząca myśl', cells: [{ text: `„${p.claim}”` }] },
      { header: 'objaw', cells: [{ text: p.symptom }] },
      { header: 'pytanie', cells: [{ text: familyOf(p.family).question }] },
      { header: 'wyjaśnia', cells: [{ text: lessonLabel(p.owner), strong: true }] },
      { header: 'pojawia się też w', cells: [{ text: also.length ? also.join('; ') : '—' }] },
    ],
  };
}
export const lessonsText = (p: Pitfall): string => lessonsOf(p).join(', ');

// ───────────────────────────── wodospad (13.S1) ─────────────────────────────

const ZERO_X = 6.2, K = 4.8, BAR_H = 0.4;
const xOf = (msv: number): number => ZERO_X + msv * K;
export interface FallRow { key: string; name: string; from: number; to: number; color: Color }

/** Wiersze wodospadu: naiwny wynik, trzy składniki (pozorne przygaszone po poprawce), co zostaje dla buildu. */
export function fallRows(fixMix: boolean, fixTrend: boolean): FallRow[] {
  const left = leftForBuild(fixMix, fixTrend);
  return [
    { key: 'naiwnie', name: 'naiwnie przed/po', from: 0, to: NAIVE_MS, color: 'orange' },
    { key: 'trend', name: fixTrend ? 'trend (odjęty)' : 'trend', from: 0, to: TREND_MS, color: fixTrend ? 'muted' : 'orangeSoft' },
    { key: 'sklad', name: fixMix ? 'skład (wyrównany)' : 'skład', from: TREND_MS, to: TREND_MS + MIX_MS, color: fixMix ? 'muted' : 'orangeSoft' },
    { key: 'build', name: 'build naprawdę', from: TREND_MS + MIX_MS, to: NAIVE_MS, color: 'blue' },
    { key: 'zostaje', name: 'przypisane buildowi', from: 0, to: left, color: 'accent' },
  ];
}

/** Aktorzy wodospadu; `grow` 0…1 — kolejne wiersze rosną po sobie. */
export function fallActors(rows: FallRow[], grow = 1): ActorSpec[] {
  const yOf = (i: number): number => -1.5 - i * 0.98;
  const bars: BlockItem[] = [], labels: LabelItem[] = [];
  rows.forEach((r, i) => {
    const p = phase(grow, i / rows.length, (i + 1) / rows.length);
    const to = r.from + (r.to - r.from) * p, w = Math.max(0.001, Math.abs(to - r.from) * K);
    bars.push({ key: r.key, pos: [(xOf(r.from) + xOf(to)) / 2, yOf(i), 0], size: [w, BAR_H, 0.1], color: r.color, tags: [r.key], info: `${r.name}: ${ms2(r.to - r.from)}` });
    labels.push({ key: r.key, pos: [-6.8, yOf(i) + 0.43, 0.2], text: `${r.name}: ${ms2(r.to - r.from)}`, style: 'muted', anchor: 'left', opacity: p > 0 ? 1 : 0 });
  });
  const yEnd = yOf(rows.length - 1) - 0.35;
  labels.push({ key: 'zero', pos: [ZERO_X, yEnd - 0.25, 0.2], text: '0 ms', style: 'muted' });
  return [
    { kind: 'lines', id: 'zero', series: [{ key: 'zero', points: [[ZERO_X, -1.0, 0.1], [ZERO_X, yEnd, 0.1]], color: 'grid', width: 2 }] },
    { kind: 'blocks', id: 'wodospad', shape: 'box', items: bars },
    { kind: 'labels', id: 'wodospad-podpisy', items: labels },
  ];
}

export const TRAP_CAM: CameraSpec = { mode: 'ortho', position: [0, -3.4, 20], target: [0, -3.4, 0], viewWidth: 14, viewHeight: 9.45 };

// ───────────────────────────── histogram (pułapka 1) ─────────────────────────────

export const HIST_MAX_MS = 35, HIST_BINS = 35, HIST_Y_MAX = 600;
const HX0 = -5.6, HW = 12, HY0 = -3.2, HH = 6;
export const HIST_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewWidth: 14, viewHeight: 9.45 };

export function histScene(xs: readonly number[], meanMs: number, broken: boolean): SceneSpec {
  const h = histogram(xs, { min: 0, max: HIST_MAX_MS, bins: HIST_BINS }), bw = HW / HIST_BINS;
  const items: BlockItem[] = Array.from(h.counts, (c, i) => {
    const ht = Math.max(0.001, (Math.min(c, HIST_Y_MAX) / HIST_Y_MAX) * HH);
    return { key: `k${i}`, pos: [HX0 + (i + 0.5) * bw, HY0 + ht / 2, 0], size: [bw * 0.9, ht, 0.1], color: i === 0 && broken ? 'orange' : 'blue', info: `${fmtInt(i)}–${fmtInt(i + 1)} ms: ${fmtInt(c)} sesji` };
  });
  const mx = HX0 + (meanMs / HIST_MAX_MS) * HW;
  return {
    camera: HIST_CAM,
    actors: [
      { kind: 'axis', id: 'os-x', from: [HX0, HY0, 0], to: [HX0 + HW, HY0, 0], ticks: axisTicks([0, HIST_MAX_MS], 4, fmtInt), title: 'średni czas klatki sesji [ms]' },
      { kind: 'axis', id: 'os-y', from: [HX0, HY0, 0], to: [HX0, HY0 + HH, 0], ticks: axisTicks([0, HIST_Y_MAX], 3, fmtInt), tickDir: [-1, 0, 0], title: 'liczba sesji' },
      { kind: 'blocks', id: 'slupki', shape: 'box', items },
      { kind: 'lines', id: 'srednia', series: [{ key: 'm', points: [[mx, HY0, 0.2], [mx, HY0 + HH, 0.2]], color: 'orange', width: 3, tags: ['srednia'] }] },
      { kind: 'labels', id: 'podpisy', items: [{ key: 'm', pos: [mx + 0.15, HY0 + HH - 0.3, 0.2], text: `średnia ${fmtFixed(meanMs, 1)} ms`, style: 'value', color: 'orange', anchor: 'left' }] },
    ],
    caption: broken ? 'Połowa sesji zapisana w sekundach: słupek przy zerze.' : 'Arena, sesje zapisane w milisekundach.',
  };
}
