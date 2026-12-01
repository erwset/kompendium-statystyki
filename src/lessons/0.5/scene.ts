/**
 * Lekcja 0.5 — budowa obrazu. Czyste funkcje: dane → kawałki SceneSpec. Wszystkie sceny płaskie.
 *
 * Układ wykresu (`Frame`): słupki histogramu stoją na linii y0, pod nimi pas „dywanika” (każda sesja to cienka
 * kreska w swoim położeniu), a pod dywanikiem oś długości sesji z podziałką. Oś pionowa (liczba sesji) z lewej.
 * Słupek koszyka to dwa klocki jeden na drugim: sesje do 60 min (klucz …-n) i dłuższe (…-t) — dzięki temu
 * „ogon” można pokolorować dokładnie, także gdy koszyk logarytmiczny przecina granicę 60 min.
 * Klucze klocków dywanika (`s<numer sesji>`) są stałe — przy zmianie skali kreski jadą do nowych położeń.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale, logScale } from '../../engine/scales';
import type { ActorSpec, AxisTick, BlockItem, CameraSpec, LabelItem, LineSeries, LiveFormula } from '../../engine/types';
import { LADDER, LIN, TAIL_MIN, binTotal, reading, type Bins } from './model';

// ───────────────────────────── odmiany i formaty ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
/** Dopełniacz: „z 1 sesji”, „z 2 000 sesji”. */
export const sesjiDop = (n: number): string => `${fmtInt(n)} sesji`;
export const minut = (x: number, digits = 1): string => `${fmtNum(x, digits)} min`;
/** Długość jako „4 h 17 min” (poniżej godziny — „47 min”). */
export function hm(minutes: number): string {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total - h * 60;
  return h === 0 ? `${fmtInt(m)} min` : `${fmtInt(h)} h ${fmtInt(m)} min`;
}
/** Wartość na osi: do 3 cyfr znaczących, bez zbędnych zer („0,501”, „25,1”, „316”). */
export const axisValue = (v: number): string => fmtNum(v, Math.max(0, 2 - Math.floor(Math.log10(Math.abs(v)) + 1e-12)));
/** Podpis kreski osi logarytmicznej („0,1”, „1”, „1 000”). */
export const tickText = (v: number): string => fmtNum(v, 3);
/** Krawędź koszyka do opisu: do 3 cyfr znaczących. */
export const edgeText = (v: number): string => axisValue(v);

// ───────────────────────────── kamera i ramki ─────────────────────────────

/** Kamera kroków i piaskownicy (obszar ok. 684 × 631 px). */
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 21.6, viewWidth: 23.4 };
/** Kamera pułapek (ok. 667 × 450 px) i zadań (ok. 624 × 470 px). */
export const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.6, viewWidth: 22.4 };

export interface Frame {
  /** Lewy i prawy koniec osi. */
  x0: number;
  x1: number;
  /** Podstawa słupków i wysokość najwyższego słupka. */
  y0: number;
  h: number;
  /** Pas dywanika [dół, góra]. */
  rug: [number, number];
  /** Wysokość osi poziomej. */
  axisY: number;
}

/** Wykres kroków 1–7 (górna część sceny; pod nim miejsce na drabinkę i linijkę). */
export const MAIN: Frame = { x0: -9.3, x1: 10.4, y0: -0.4, h: 8.4, rug: [-1.15, -0.55], axisY: -1.3 };
/** Krok 8: dwa wykresy jeden nad drugim. */
export const TOP: Frame = { x0: -9.3, x1: 10.4, y0: 4.7, h: 3.6, rug: [3.95, 4.55], axisY: 3.8 };
export const BOTTOM: Frame = { x0: -9.3, x1: 10.4, y0: -5.6, h: 3.6, rug: [-6.35, -5.75], axisY: -6.5 };
/** Pułapki i zadania: jeden wykres na całą scenę. */
export const FLAT: Frame = { x0: -8.6, x1: 9.8, y0: -3.2, h: 7.6, rug: [-3.95, -3.35], axisY: -4.1 };
/** Pas tytułu nad wykresem kroków. */
export const TITLE_Y = 10.05;

/** Położenie x wartości v na osi wykresu. */
export function xOf(frame: Frame, bins: Pick<Bins, 'scale' | 'domain'>): (v: number) => number {
  return bins.scale === 'lin' ? linearScale(bins.domain, [frame.x0, frame.x1]) : logScale(bins.domain, [frame.x0, frame.x1]);
}

// ───────────────────────────── histogram ─────────────────────────────

export interface BarOptions {
  /** Ogon (koszyki powyżej 60 min) na pomarańczowo. */
  tail: boolean;
  /** Prefiks kluczy (słupki liniowe i logarytmiczne się nie mylą). */
  prefix: string;
  opacity?: number;
  /** Jednostka w opisie koszyka (domyślnie minuty). */
  unit?: string;
  /** Dodatkowe etykiety koszyka k (łączą słupki ze składnikami wzorów). */
  tags?: (k: number) => string[];
}

/** Największa liczba wartości w jednym koszyku (co najmniej 1, żeby nie dzielić przez zero). */
export const peakCount = (b: Bins): number => Math.max(1, ...b.low.map((_, k) => binTotal(b, k)));

/** Klocki słupków: dolny (do 60 min) i górny (dłuższe), wysokość proporcjonalna do liczby sesji. */
export function barItems(frame: Frame, b: Bins, o: BarOptions): BlockItem[] {
  const x = xOf(frame, b);
  const peak = peakCount(b);
  const unit = o.unit ?? 'min';
  const out: BlockItem[] = [];
  for (let k = 0; k < b.low.length; k++) {
    const total = binTotal(b, k);
    if (total === 0) continue;
    const xl = x(b.edges[k]);
    const xr = x(b.edges[k + 1]);
    const w = Math.max(0.02, (xr - xl) * 0.9);
    const info = `koszyk ${edgeText(b.edges[k])}–${edgeText(b.edges[k + 1])} ${unit}: ${sesji(total)}`;
    const hLow = (b.low[k] / peak) * frame.h;
    const hHigh = (b.high[k] / peak) * frame.h;
    const extra = o.tags?.(k) ?? [];
    if (b.low[k] > 0) {
      out.push({ key: `${o.prefix}-${k}-n`, pos: [(xl + xr) / 2, frame.y0 + hLow / 2, 0], size: [w, hLow, 0.2], color: 'blue', opacity: o.opacity, tags: ['slupki', 'krotkie', ...extra], info });
    }
    if (b.high[k] > 0) {
      out.push({
        key: `${o.prefix}-${k}-t`,
        pos: [(xl + xr) / 2, frame.y0 + hLow + hHigh / 2, 0],
        size: [w, hHigh, 0.2],
        color: o.tail ? 'orange' : 'blue',
        opacity: o.opacity,
        tags: [...(o.tail ? ['slupki', 'ogon'] : ['slupki', 'krotkie']), ...extra],
        info,
      });
    }
  }
  return out;
}

/** Dywanik: każda sesja to cienka kreska w swoim położeniu. Wartości ≤ 0 na osi logarytmicznej nie mają miejsca. */
export function rugItems(frame: Frame, b: Pick<Bins, 'scale' | 'domain'>, values: ArrayLike<number>, tail: boolean, describe: (i: number) => string): BlockItem[] {
  const x = xOf(frame, b);
  const out: BlockItem[] = [];
  const mid = (frame.rug[0] + frame.rug[1]) / 2;
  const h = frame.rug[1] - frame.rug[0];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (b.scale === 'log' && !(v > 0)) continue;
    const isTail = tail && v > TAIL_MIN;
    out.push({ key: `s${i}`, pos: [x(v), mid, 0.1], size: [0.035, h, 0.05], color: isTail ? 'orange' : 'blue', opacity: 0.45, tags: ['dywanik', isTail ? 'ogon' : 'krotkie'], info: describe(i) });
  }
  return out;
}

/** Kreski osi logarytmicznej: potęgi dziesiątki z podpisem, 2, 3 i 5 × potęga bez podpisu. */
export function logTicks(domain: [number, number], format: (v: number) => string = tickText): AxisTick[] {
  const [a, b] = domain;
  const decades = Math.log10(b) - Math.log10(a);
  const major = axisTicks(domain, Math.max(2, Math.ceil(decades)), format, 'log');
  const minor: AxisTick[] = [];
  for (let e = Math.floor(Math.log10(a)) - 1; e <= Math.ceil(Math.log10(b)); e++) {
    for (const m of [2, 3, 5]) {
      const v = m * 10 ** e;
      if (v > a && v < b) minor.push({ t: (Math.log10(v) - Math.log10(a)) / decades });
    }
  }
  return [...major, ...minor];
}

/** Ile razy kolejna podpisana kreska osi logarytmicznej jest większa od poprzedniej (z samych kresek). */
export function tickRatio(domain: [number, number]): number {
  const vals = axisTicks(domain, Math.max(2, Math.ceil(Math.log10(domain[1] / domain[0]))), (v) => String(v), 'log').map((t) => Number(t.label));
  return vals.length >= 2 ? vals[1] / vals[0] : 10;
}

/** Tytuł osi logarytmicznej liczony z kresek (PISANIE-LEKCJI, wskazówka 18). */
export const logAxisTitle = (what: string, domain: [number, number]): string => `${what}, skala logarytmiczna: kreska = poprzednia × ${fmtInt(tickRatio(domain))}`;

export interface AxesOptions {
  /** Id aktorów (różne dla wykresu liniowego i logarytmicznego, żeby mogły się przenikać). */
  id: string;
  title: string;
  opacity?: number;
  /** Tytuł osi pionowej (pusty — bez tytułu). */
  yTitle?: string;
  /** Formatowanie podpisów kresek osi liniowej. */
  linTick?: number;
}

/** Oś pozioma pod dywanikiem i oś pionowa liczby sesji. */
export function axisActors(frame: Frame, b: Bins, o: AxesOptions): ActorSpec[] {
  const peak = peakCount(b);
  const ticks =
    b.scale === 'lin' ? axisTicks(b.domain, Math.min(8, Math.max(2, Math.round(b.domain[1] / (o.linTick ?? LIN.tick)))), (v) => fmtInt(v)) : logTicks(b.domain);
  const op = o.opacity ?? 1;
  return [
    { kind: 'axis', id: `os-x-${o.id}`, from: [frame.x0, frame.axisY, 0], to: [frame.x1, frame.axisY, 0], ticks, title: o.title, opacity: op },
    {
      kind: 'axis',
      id: `os-y-${o.id}`,
      from: [frame.x0, frame.y0, 0],
      to: [frame.x0, frame.y0 + frame.h, 0],
      ticks: axisTicks([0, peak], 3, (v) => fmtInt(v)),
      tickDir: [-1, 0, 0],
      ...(o.yTitle ? { title: o.yTitle } : {}),
      opacity: op,
    },
  ];
}

// ───────────────────────────── znacznik odczytu ─────────────────────────────

/** Pionowa linia znacznika od osi do góry wykresu i kropka na osi. */
export function markerLine(frame: Frame, x: number, key = 'znacznik'): LineSeries {
  return { key, points: [[x, frame.axisY, 0.4], [x, frame.y0 + frame.h + 0.1, 0.4]], color: 'accent', width: 3, tags: ['znacznik'] };
}

export function markerDot(x: number, y: number, key = 'znacznik'): BlockItem {
  return { key, pos: [x, y, 0.5], size: 0.32, color: 'accent', tags: ['znacznik'] };
}

/** Podpis znacznika nad wykresem, odsunięty od brzegów (żeby nie wchodził na tytuł osi pionowej). */
export function markerLabel(frame: Frame, x: number, text: string, key = 'znacznik'): LabelItem {
  const xl = Math.min(frame.x1 - 1.6, Math.max(frame.x0 + 3.2, x));
  return { key, pos: [xl, frame.y0 + frame.h + 0.25, 0.5], text, style: 'value', color: 'accent', anchor: 'bottom', tags: ['znacznik'], keepLit: true };
}

// ───────────────────────────── drabinka i linijka (dolna część sceny kroków) ─────────────────────────────

/** Dolny pas sceny kroków: drabinka dekad i linijka jednego odcinka. */
export const LOWER = { x0: -7.6, x1: 7.6, y: -7.6, title: -3.95 };

/** Drabinka 1 → 10 → 100 → 1 000: równe odcinki, nad każdym „× 10”. */
export function ladderActors(opacity = 1): ActorSpec[] {
  const n = LADDER.length - 1;
  const step = (LOWER.x1 - LOWER.x0) / n;
  const labels: LabelItem[] = [];
  for (let i = 0; i < n; i++) {
    labels.push({
      key: `szczebel-${i}`,
      pos: [LOWER.x0 + (i + 0.5) * step, LOWER.y + 0.55, 0],
      text: `× ${fmtInt(LADDER[i + 1] / LADDER[i])}`,
      style: 'value',
      color: 'accent',
      anchor: 'bottom',
      tags: ['drabinka'],
      opacity,
    });
  }
  const lines: LineSeries[] = [];
  for (let i = 0; i < n; i++) {
    const a = LOWER.x0 + i * step + 0.15;
    const b = LOWER.x0 + (i + 1) * step - 0.15;
    lines.push({ key: `szczebel-${i}`, points: [[a, LOWER.y + 0.35, 0.2], [b, LOWER.y + 0.35, 0.2]], color: 'accent', width: 3, opacity, tags: ['drabinka'] });
  }
  return [
    {
      kind: 'axis',
      id: 'drabinka',
      from: [LOWER.x0, LOWER.y, 0],
      to: [LOWER.x1, LOWER.y, 0],
      ticks: LADDER.map((v, i) => ({ t: i / n, label: tickText(v) })),
      title: 'minuty — każdy odcinek to „razy 10”',
      opacity,
    },
    { kind: 'lines', id: 'drabinka-linie', series: lines },
    { kind: 'labels', id: 'drabinka-podpisy', items: [...labels, { key: 'drabinka-tytul', pos: [0, LOWER.title, 0], text: 'Drabinka: równe odcinki, równe mnożenie', style: 'title', tags: ['drabinka'], opacity }] },
  ];
}

export interface RulerOptions {
  lo: number;
  hi: number;
  title: string;
  /** Kreski pośrednie z podpisem wartości i — nad osią — procentem drogi. */
  minor?: Array<{ v: number; pos: number }>;
  /** Znacznik w ułamku drogi `p` z podpisem. */
  marker?: { p: number; text: string };
  /** Typ użytkownika (ułamek drogi) — kreska przerywana. */
  guess?: { p: number; text: string };
  /** Kreska porównawcza w ułamku drogi (np. „55 = średnia z końców”). */
  compare?: { p: number; text: string };
}

/** Linijka jednego odcinka osi logarytmicznej (od dolnej do górnej kreski), rozciągnięta na całą szerokość. */
export function rulerActors(o: RulerOptions): ActorSpec[] {
  const x = (p: number): number => LOWER.x0 + p * (LOWER.x1 - LOWER.x0);
  const ticks: AxisTick[] = [
    { t: 0, label: axisValue(o.lo) },
    { t: 1, label: axisValue(o.hi) },
    ...(o.minor ?? []).map((m) => ({ t: m.pos, label: axisValue(m.v) })),
  ];
  const labels: LabelItem[] = [{ key: 'linijka-tytul', pos: [0, LOWER.title, 0], text: o.title, style: 'title', keepLit: true }];
  for (const m of o.minor ?? []) {
    labels.push({ key: `linijka-${m.v}`, pos: [x(m.pos), LOWER.y + 0.3, 0], text: fmtPct(m.pos), style: 'muted', anchor: 'bottom', tags: ['kreski'] });
  }
  const lines: LineSeries[] = [];
  const dots: BlockItem[] = [];
  if (o.marker) {
    const xm = x(o.marker.p);
    lines.push({ key: 'linijka-znacznik', points: [[xm, LOWER.y, 0.4], [xm, LOWER.y + 1.7, 0.4]], color: 'accent', width: 3, tags: ['znacznik'] });
    dots.push(markerDot(xm, LOWER.y, 'linijka-znacznik'));
    labels.push({ key: 'linijka-znacznik', pos: [xm, LOWER.y + 1.85, 0.4], text: o.marker.text, style: 'value', color: 'accent', anchor: 'bottom', tags: ['znacznik'], keepLit: true });
  }
  if (o.guess) {
    const xg = x(o.guess.p);
    lines.push({ key: 'linijka-typ', points: [[xg, LOWER.y - 0.1, 0.3], [xg, LOWER.y + 1.2, 0.3]], color: 'ink', width: 2, dashed: true, tags: ['typ'] });
    labels.push({ key: 'linijka-typ', pos: [xg, LOWER.y + 2.3, 0.3], text: o.guess.text, style: 'muted', anchor: 'bottom', tags: ['typ'] });
  }
  if (o.compare) {
    const xc = x(o.compare.p);
    lines.push({ key: 'linijka-porownanie', points: [[xc, LOWER.y - 0.1, 0.3], [xc, LOWER.y + 1.0, 0.3]], color: 'ink', width: 2, dashed: true, tags: ['porownanie'] });
    labels.push({ key: 'linijka-porownanie', pos: [xc, LOWER.y + 1.15, 0.3], text: o.compare.text, style: 'muted', anchor: 'bottom', tags: ['porownanie'] });
  }
  return [
    { kind: 'axis', id: 'linijka', from: [LOWER.x0, LOWER.y, 0], to: [LOWER.x1, LOWER.y, 0], ticks },
    { kind: 'lines', id: 'linijka-linie', series: lines },
    { kind: 'blocks', id: 'linijka-kropka', shape: 'sphere', items: dots },
    { kind: 'labels', id: 'linijka-podpisy', items: labels },
  ];
}

export const frac2 = (f: number): string => fmtFixed(f, 2);

/** Odczyt: wartość = dolna kreska × 10 do potęgi ułamek drogi (liczby z karty; wynik z pokazanych liczb). */
export function readingFormulas(v: number, unit = 'min'): LiveFormula[] {
  const r = reading(v);
  return [
    {
      result: { label: 'mnożnik od dolnej kreski', value: r.factor, text: fmtFixed(r.factor, 2), tag: 'znacznik' },
      expr: ['10', 'do potęgi', { label: 'ułamek drogi', value: r.frac, text: fmtFixed(r.frac, 2), tag: 'znacznik' }],
    },
    {
      result: { label: `wartość pod znacznikiem (${unit})`, value: r.shown, text: fmtFixed(r.shown, r.digits), tag: 'znacznik' },
      expr: [{ label: 'dolna kreska', value: r.lower, text: tickText(r.lower) }, '×', { label: 'mnożnik', value: r.factor, text: fmtFixed(r.factor, 2), tag: 'znacznik' }],
    },
  ];
}
