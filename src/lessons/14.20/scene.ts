/**
 * 14.20 — budowa scen: „las segmentów” (wiersz = segment, kropka = efekt, wąsy = przedział 95%) i „chmura przekrojów”
 * (kropka = przekrój po fakcie), tabele w rogu i w pasie u dołu, pomocniki zapisu liczb.
 * Kolory: niebieski = wynik surowy, pomarańczowy = ściągnięty albo wyróżniony, accent = efekt ogólny i prawda.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, Color, LabelItem, OverlaySpec, SceneSpec, Vec3 } from '../../engine/types';
import { BH_ROWS, SE_HI, SE_LO, WINNERS, WINNER_P, Z95, type Section, type SegAnalysis, type SegRow } from './model';

// ───────────────────────────── zapis liczb (jedna wielkość = jedna liczba miejsc) ─────────────────────────────
export const f1 = (v: number): string => fmtFixed(v, 1);
/** Efekty segmentów, różnice, końce przedziałów, ściągnięte nadwyżki. */
export const f2 = (v: number): string => fmtFixed(v, 2);
/** Błędy, wagi, rozrzut prawdziwych efektów i efekt ogólny. */
export const f3 = (v: number): string => fmtFixed(v, 3);
/** Wartości p przekrojów i progi Benjaminiego–Hochberga. */
export const f5 = (v: number): string => fmtFixed(v, 5);
export const fThr = (v: number): string => fmtNum(v, 6);
export const range2 = (lo: number, hi: number): string => `${f2(lo)} do ${f2(hi)}`;

// ───────────────────────────── las segmentów ─────────────────────────────
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 22 };
const XMIN = -1, XMAX = 5, XL = -3, XR = 9;
export const xOf = (m: number): number => XL + (Math.min(XMAX + 0.2, Math.max(XMIN - 0.2, m)) - XMIN) * ((XR - XL) / (XMAX - XMIN));
export interface Layout { y: (slot: number) => number; axisY: number; slots: number }
/** Kroki i piaskownica (obszar ok. 684 × 631 px): osiem wierszy nad pasem tabeli. */
export const BIG: Layout = { y: (i) => 8.9 - 1.15 * i, axisY: -0.4, slots: 8 };
/** Pułapki i zadania (obszar niższy): cztery wiersze. */
export const SMALL: Layout = { y: (i) => 4.4 - 1.3 * i, axisY: -0.8, slots: 4 };
export const SLOT_DIFF = 7;

export interface ForestRow {
  key: string; slot: number; label: string; effect: number; lower: number; upper: number; color: Color; info: string;
  /** Efekt ściągnięty: kropka stoi tu, a szary ślad i wąsy zostają na wyniku surowym (`effect`). */
  shrunk?: number; ghostOpacity?: number; truth?: number; appear?: number; whisker?: Color; whiskerOpacity?: number; tag?: string; glow?: boolean;
}
export interface Forest {
  layout?: Layout; rows: ForestRow[]; overall?: { effect: number; label: string }; mean?: number;
  bracket?: { from: number; to: number; opacity?: number }; overlays?: OverlaySpec[]; fade?: number; caption: string;
}

const AX_TICKS: AxisTick[] = Array.from({ length: XMAX - XMIN + 1 }, (_, i) => ({ t: i / (XMAX - XMIN), label: fmtInt(XMIN + i) }));
export const rowLabel = (r: Pick<SegRow, 'label' | 'n'>): string => `${r.label} · ${fmtInt(r.n)}`;

/** Aktorzy lasu segmentów (bez nakładek); `fade` ściemnia całość (przejścia między scenami). */
export function forestActors(f: Forest): ActorSpec[] {
  const L = f.layout ?? BIG, fade = f.fade ?? 1, top = L.y(0) + 0.6, bottom = L.y(L.slots - 1) - 0.6;
  const rows = f.rows.map((r) => ({ ...r, a: (r.appear ?? 1) * fade }));
  const vline = (key: string, m: number, color: Color, dashed: boolean, width: number, tag?: string) => ({ key, points: [[xOf(m), bottom, 0], [xOf(m), top, 0]] as Vec3[], color, width, dashed, opacity: fade, tags: tag ? [tag] : undefined });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [XL, L.axisY, 0], to: [XR, L.axisY, 0], ticks: AX_TICKS, tickDir: [0, -1, 0], title: 'dodatkowe minuty (B − A)', opacity: fade },
    { kind: 'lines', id: 'linie', series: [vline('zero', 0, 'ink', true, 1.5), ...(f.overall ? [vline('ogolny', f.overall.effect, 'accent', false, 2.5, 'ogolny')] : []), ...(f.mean !== undefined ? [vline('srednia', f.mean, 'neutral', true, 2)] : [])] },
    { kind: 'labels', id: 'oznaczenia', items: [
      { key: 'zero', pos: [xOf(0), top + 0.15, 0.3], text: 'bez efektu', style: 'muted', opacity: fade },
      ...(f.overall ? [{ key: 'ogolny', pos: [xOf(f.overall.effect) + 0.1, top + 0.15, 0.3], text: f.overall.label, style: 'value', color: 'accent', anchor: 'left', opacity: fade, tags: ['ogolny'] } as LabelItem] : []),
    ] },
    { kind: 'lines', id: 'wasy', series: rows.map((r) => ({
      key: r.key, points: [[xOf(r.effect + (r.lower - r.effect) * (r.appear ?? 1)), L.y(r.slot), 0.1], [xOf(r.effect + (r.upper - r.effect) * (r.appear ?? 1)), L.y(r.slot), 0.1]] as Vec3[],
      color: r.whisker ?? r.color, width: 2, opacity: (r.whiskerOpacity ?? 0.75) * fade, tags: r.tag ? [r.tag] : undefined,
    })) },
  ];
  const truths = rows.filter((r) => r.truth !== undefined);
  if (truths.length > 0) actors.push({ kind: 'lines', id: 'prawda', series: truths.map((r) => ({ key: r.key, points: [[xOf(r.truth!), L.y(r.slot) - 0.32, 0.2], [xOf(r.truth!), L.y(r.slot) + 0.32, 0.2]] as Vec3[], color: 'accent' as Color, width: 3, opacity: fade, tags: ['prawda'] })) });
  const ghosts = rows.filter((r) => r.shrunk !== undefined);
  if (ghosts.length > 0) actors.push(
    { kind: 'blocks', id: 'slady', shape: 'sphere', items: ghosts.map((r): BlockItem => ({ key: r.key, pos: [xOf(r.effect), L.y(r.slot), 0.05], size: 0.3, color: 'muted', opacity: 0.8 * (r.ghostOpacity ?? 1) * fade, info: `${r.info} — przed ściąganiem` })) },
    { kind: 'lines', id: 'kreski', series: ghosts.map((r) => ({ key: r.key, points: [[xOf(r.effect), L.y(r.slot), 0.05], [xOf(r.shrunk!), L.y(r.slot), 0.05]] as Vec3[], color: 'muted' as Color, width: 1, opacity: (r.ghostOpacity ?? 1) * fade })) },
  );
  actors.push(
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: rows.map((r): BlockItem => ({ key: r.key, pos: [xOf(r.shrunk ?? r.effect), L.y(r.slot), 0.15], size: 0.36, color: r.color, opacity: r.a, glow: r.glow, tags: r.tag ? [r.tag] : undefined, info: r.info })) },
    { kind: 'labels', id: 'etykiety', items: rows.map((r): LabelItem => ({ key: r.key, pos: [XL - 0.4, L.y(r.slot), 0.3], text: r.label, style: 'normal', anchor: 'right', opacity: r.a })) },
  );
  if (f.bracket) {
    const x = XR + 0.45, ya = L.y(f.bracket.from), yb = L.y(f.bracket.to), o = f.bracket.opacity ?? fade;
    actors.push({ kind: 'lines', id: 'klamra', series: [{ key: 'k', points: [[x - 0.2, ya, 0.2], [x, ya, 0.2], [x, yb, 0.2], [x - 0.2, yb, 0.2]] as Vec3[], color: 'ink', width: 2, opacity: o }] });
  }
  return actors;
}
export const forestScene = (f: Forest): SceneSpec => ({ camera: CAM, actors: forestActors(f), overlays: f.overlays, caption: f.caption });

// ───────────────────────────── tabele segmentów ─────────────────────────────
export function segTable(a: SegAnalysis, mode: 'wynik' | 'sciaganie'): OverlaySpec {
  const wynik = mode === 'wynik';
  return {
    kind: 'table', id: 'tabela', placement: 'bottom',
    columns: wynik ? ['graczy w grupie', 'efekt B − A', 'błąd', 'przedział 95%', 'p'] : ['graczy w grupie', 'efekt B − A', 'błąd', 'waga', 'ściągnięty'],
    rows: a.rows.map((r) => ({
      header: r.label,
      cells: wynik
        ? [{ text: fmtInt(r.n) }, { text: f2(r.effect), tag: 'surowo' }, { text: f3(r.se) }, { text: range2(r.lower, r.upper) }, { text: fmtP(r.p) }]
        : [{ text: fmtInt(r.n) }, { text: f2(r.effect), tag: 'surowo' }, { text: f3(r.se) }, { text: f3(r.weight) }, { text: f2(r.shrunk), tag: 'sciagniety', strong: true }],
    })),
  };
}
export const overallTable = (n: number, o: SegAnalysis['overall'], p: number): OverlaySpec => ({
  kind: 'table', id: 'tabela', placement: 'bottom', columns: ['graczy w grupie', 'efekt B − A', 'błąd', 'przedział 95%', 'p'],
  rows: [{ header: 'wszyscy', cells: [{ text: fmtInt(n) }, { text: f3(o.effect), tag: 'ogolny', strong: true }, { text: f3(o.se) }, { text: range2(o.lower, o.upper) }, { text: fmtP(p) }] }],
});

// ───────────────────────────── chmura przekrojów ─────────────────────────────
const CX0 = -7.6, CX1 = 3.6, XC_MIN = -3.5, XC_MAX = 4.5, CY_TOP = 8.2, CY_BOT = -7.2, SE_AXIS_LO = SE_LO - 0.05, SE_AXIS_HI = SE_HI + 0.05;
export const cloudX = (m: number): number => CX0 + ((Math.min(XC_MAX, Math.max(XC_MIN, m)) - XC_MIN) / (XC_MAX - XC_MIN)) * (CX1 - CX0);
export const cloudY = (se: number): number => CY_TOP - ((se - SE_AXIS_LO) / (SE_AXIS_HI - SE_AXIS_LO)) * (CY_TOP - CY_BOT);
/** Chmura w niższym obszarze (pułapki, zadania): kadr wyższy i przesunięty w lewo, żeby mieścić osie. */
export const CAM_TALL: CameraSpec = { mode: 'ortho', position: [-2.5, 0, 20], target: [-2.5, 0, 0], viewHeight: 22, viewWidth: 22 };
export interface Cloud {
  sections: readonly Section[]; color: (i: number) => Color; glow?: (i: number) => boolean; tag?: (i: number) => string | undefined;
  camera?: CameraSpec;
  /** Dla których przekrojów rysować odcinek do prawdy (domyślnie: wygrane w pokazanym teście). */
  truthFor?: (i: number) => boolean;
  truth?: boolean; appear?: (i: number) => number; fade?: number; overlays?: OverlaySpec[]; caption: string;
}
const CLOUD_X_TICKS: AxisTick[] = Array.from({ length: XC_MAX - XC_MIN + 1 }, (_, i) => ({ t: i / (XC_MAX - XC_MIN), label: fmtInt(XC_MIN + i) }));
const CLOUD_Y_TICKS: AxisTick[] = [0.7, 0.8, 0.9, 1.0].map((se) => ({ t: (CY_TOP - cloudY(se)) / (CY_TOP - CY_BOT), label: fmtFixed(se, 1) }));

export function cloudActors(c: Cloud): ActorSpec[] {
  const fade = c.fade ?? 1, ap = c.appear ?? (() => 1), sec = c.sections;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x2', from: [CX0, CY_BOT - 0.4, 0], to: [CX1, CY_BOT - 0.4, 0], ticks: CLOUD_X_TICKS, tickDir: [0, -1, 0], title: 'nadwyżka względem efektu ogólnego [min]', opacity: fade },
    { kind: 'axis', id: 'os-y2', from: [CX0 - 0.3, CY_BOT, 0], to: [CX0 - 0.3, CY_TOP, 0], ticks: CLOUD_Y_TICKS, tickDir: [-1, 0, 0], title: 'błąd przekroju [min]', opacity: fade },
    { kind: 'lines', id: 'lejek', series: [
      { key: 'zero', points: [[cloudX(0), CY_BOT, 0], [cloudX(0), CY_TOP, 0]] as Vec3[], color: 'ink' as Color, width: 1.5, dashed: true, opacity: fade },
      ...[-1, 1].map((sign) => ({ key: sign < 0 ? 'lewa' : 'prawa', points: [[cloudX(sign * Z95 * SE_AXIS_LO), cloudY(SE_AXIS_LO), 0.02], [cloudX(sign * Z95 * SE_AXIS_HI), cloudY(SE_AXIS_HI), 0.02]] as Vec3[], color: 'ink' as Color, width: 1.5, dashed: true, opacity: fade, tags: ['granica'] })),
    ] },
    { kind: 'blocks', id: 'przekroje', shape: 'sphere', items: sec.map((s, i): BlockItem => {
      const a = ap(i), tag = c.tag?.(i);
      return { key: `s${i}`, pos: [cloudX(s.excess), cloudY(s.se) + (1 - a) * 3, 0.1], size: 0.17, color: c.color(i), opacity: a * fade, glow: c.glow?.(i), tags: tag ? [tag] : undefined, info: `przekrój ${fmtInt(i + 1)}: nadwyżka ${f1(s.excess)} min, błąd ${f2(s.se)} min` };
    }) },
  ];
  if (c.truth) {
    const won = sec.map((_, i) => i).filter(c.truthFor ?? ((i) => sec[i].excess / sec[i].se > Z95));
    actors.push(
      { kind: 'lines', id: 'prawda', series: won.map((i) => ({ key: `s${i}`, points: [[cloudX(sec[i].excess), cloudY(sec[i].se), 0.2], [cloudX(sec[i].truth), cloudY(sec[i].se), 0.2]] as Vec3[], color: 'accent' as Color, width: 2, opacity: fade, tags: ['prawda'] })) },
      { kind: 'blocks', id: 'prawda-znaczniki', shape: 'box', items: won.map((i): BlockItem => ({ key: `s${i}`, pos: [cloudX(sec[i].truth), cloudY(sec[i].se), 0.2], size: [0.1, 0.4, 0.1], color: 'accent', opacity: fade, tags: ['prawda'], info: `prawdziwa nadwyżka: ${f1(sec[i].truth)} min` })) },
    );
  }
  return actors;
}
export const cloudScene = (c: Cloud): SceneSpec => ({ camera: c.camera ?? CAM, actors: cloudActors(c), overlays: c.overlays, caption: c.caption });

/** Tabela dwunastu „wygranych” (wąska, żeby zostawić miejsce chmurze): lista z nadwyżką, błędem i p albo progi Benjaminiego–Hochberga. */
export function winnersTable(mode: 'lista' | 'bh'): OverlaySpec {
  return {
    kind: 'table', id: 'tabela', placement: 'corner', title: mode === 'lista' ? 'wygrane przekroje' : 'próg Benjaminiego–Hochberga',
    columns: mode === 'lista' ? ['nadwyżka', 'błąd', 'p'] : ['p', 'próg'],
    rows: WINNERS.map((w, i) => ({
      header: `${fmtInt(i + 1)}.`,
      cells: mode === 'lista'
        ? [{ text: f1(w.excess), tag: `p${i + 1}` }, { text: f2(w.se) }, { text: f5(WINNER_P[i]) }]
        : [{ text: f5(WINNER_P[i]), tag: `p${i + 1}`, strong: BH_ROWS[i].pass }, { text: fThr(BH_ROWS[i].threshold), strong: BH_ROWS[i].pass }],
    })),
  };
}
