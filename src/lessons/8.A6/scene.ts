/**
 * Lekcja 8.A6 — kluczowy obraz karty (scena autora na szablonie karty testu):
 *   TOP    — wejścia jako siatka kropek (pomarańczowa = zdarzenie, niebieska = gładko) i odczyt „102 z 400 = 25,5%”;
 *            w kroku o przypadku rzadkim: słupki i dzwon dla błędu ładowania sceny (norma 1%, 200 sesji),
 *   MIDDLE — linijka odsetków: norma, wynik i kreski co jeden błąd standardowy (ile błędów dzieli wynik od normy),
 *   BOTTOM — słupki dwumianowe rysuje szablon (nullDist: discreteNull); tu dochodzi szary dzwon na tych słupkach.
 * Ta sama geometria (discreteNull + bellActors) służy piaskownicy i pułapkom.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { unitsPerPixel } from '../../engine/pixels';
import { linearScale } from '../../engine/scales';
import { BANDS, CARD_AREA, CARD_CAMERA, flatCamera, normalPdf, nullFrame, valueAxis, type Band, type CardCtx, type DiscreteNull } from '../../engine/testCard';
import type { TestResult } from '../../stats/htest';
import type { ActorSpec, BlockItem, LabelItem, LineSeries } from '../../engine/types';
import { REF, RARE_K, RARE_N, RARE_P0, alarmSide, alphaZ, centre, exactExtreme, exactIn, pmfAt, spread, worldIn, zResult, zScore, type Data, type World } from './model';

/** Stan własny autora: czy górne pasy pokazują przypadek rzadki (tylko krok o rzadkim zdarzeniu). */
export interface Extra {
  rare: boolean;
}
export type Ctx = CardCtx<Data, Extra>;

/** Jednostek sceny na piksel (kadr kroków) i przelicznik pikseli na jednostki. */
export const U = unitsPerPixel(CARD_CAMERA, CARD_AREA);
export const px = (n: number): number => n * U;

/** Wartość p z czterema miejscami (różnice 0,0495 / 0,0496 / 0,0562 mają być widoczne). */
export const pText = (p: number): string => (p < 0.0001 ? '< 0,0001' : fmtFixed(p, 4));
/** Odsetek z jednym miejscem. */
export const pct1 = (x: number): string => fmtPct(x, 1);

// ───────────────────────────── świat bez efektu: słupki (szablon) i dzwon (autor) ─────────────────────────────

/** Rozkład dwumianowy w liczbach zdarzeń; opis świata bierze z `TestResult.details.world`. Reguła ogonów: „słupki nie wyższe”. */
export function discreteNull(axisTitle: string, statLabel: string): DiscreteNull {
  return {
    kind: 'discrete',
    name: (r) => `rozkład dwumianowy (${fmtInt(worldIn(r).n)}; ${fmtNum(worldIn(r).p0, 3)})`,
    short: (r) => `słupki (${fmtInt(worldIn(r).n)}; ${fmtNum(worldIn(r).p0, 3)})`,
    axisTitle,
    statLabel,
    digits: 0,
    showFrom: 'dane',
    observed: (r) => worldIn(r).k,
    pmf: (r) => {
      const w = worldIn(r);
      return Array.from({ length: w.hi - w.lo + 1 }, (_, i) => ({ x: w.lo + i, p: pmfAt(w.lo + i, w.n, w.p0) }));
    },
    extreme: (x, r) => exactExtreme(x, worldIn(r).k, worldIn(r).n, worldIn(r).p0),
  };
}

export const MAIN_NULL = discreteNull('liczba przycięć', 'przycięcia');
export const RARE_NULL = discreteNull('liczba błędów ładowania sceny', 'błędy');

/** Wynik przypadku rzadkiego do rysowania: etykieta „p” to p testu dokładnego (pole zaciemnionych słupków). */
export const RARE_DRAW: TestResult = (() => {
  const r = zResult(RARE_K, RARE_N, RARE_P0);
  return { ...r, pValue: exactIn(r) };
})();

/** Szary dzwon o tym samym środku i odchyleniu co słupki; `progress` 0…1 — jak daleko od lewej jest już narysowany. */
export function bellActors(spec: DiscreteNull, r: TestResult, band: Band, progress = 1, opacity = 1, id = 'dzwon'): ActorSpec[] {
  const w = worldIn(r);
  const f = nullFrame(spec, r, band);
  const mu = centre(w.n, w.p0);
  const sd = spread(w.n, w.p0);
  const [d0, d1] = f.domain;
  const cut = d0 + (d1 - d0) * progress;
  const points = Array.from({ length: 161 }, (_, i) => {
    const v = Math.min(d0 + ((d1 - d0) * i) / 160, cut);
    return [f.x(v), f.axisY + f.h(normalPdf((v - mu) / sd) / sd), 0.03] as [number, number, number];
  });
  const series: LineSeries[] = [{ key: 'bell', points, color: 'neutral', width: 3, opacity }];
  return [{ kind: 'lines', id, series }];
}

/** Podpisy dzwonu przy górnej krawędzi pasa (po prawej, w wierszu tytułu): środek i odchylenie; opcjonalnie wiersz z p z dzwonu. */
export function bellLabels(w: World, band: Band, opacity: number, pBell?: number): ActorSpec {
  const items: LabelItem[] = [
    { key: 'opis', pos: [band.x1, band.y1, 0], text: `dzwon: środek ${fmtNum(centre(w.n, w.p0), 2)}, odchylenie ${fmtFixed(spread(w.n, w.p0), 2)}`, style: 'muted', color: 'neutral', anchor: 'right', opacity, tags: ['dzwon'] },
    { key: 'p', pos: [band.x1, band.y1 - px(26), 0], text: `dzwon: p = ${pText(pBell ?? 0)}`, style: 'muted', color: 'neutral', anchor: 'right', opacity: pBell === undefined ? 0 : opacity, tags: ['dzwon'] },
  ];
  return { kind: 'labels', id: 'dzwon-opisy', items };
}

// ───────────────────────────── TOP: siatka wejść ─────────────────────────────

const COLS = 20;
const PITCH = 7.5;
const DOT = 6;

/** Siatka kropek: pomarańczowa = zdarzenie, niebieska = gładko; z prawej odczyt i legenda. */
export function gridActors(flags: readonly number[], eventName: string, ref: number): ActorSpec[] {
  const b = BANDS.top;
  const n = flags.length;
  const k = flags.reduce((a, c) => a + c, 0);
  const items: BlockItem[] = flags.map((f, i) => ({
    key: `w${i}`,
    pos: [b.x0 + px(4 + (i % COLS) * PITCH), b.y1 - px(8 + Math.floor(i / COLS) * PITCH), 0],
    size: px(DOT),
    color: f === 1 ? 'orange' : 'blue',
    tags: [f === 1 ? 'zdarzenie' : 'gladko'],
  }));
  const x = b.x0 + px(COLS * PITCH + 18);
  const y = (row: number): number => b.y1 - px(14 + row * 28);
  const labels: LabelItem[] = [
    { key: 'odczyt', pos: [x, y(0), 0], text: `${fmtInt(k)} z ${fmtInt(n)} = ${fmtNum((k / n) * 100, 1)}%`, style: 'value', anchor: 'left', tags: ['zdarzenie'] },
    { key: 'norma', pos: [x, y(1), 0], text: `norma: ${fmtNum(ref * 100, 1)}%`, style: 'normal', anchor: 'left' },
    { key: 'leg1', pos: [x, y(2.4), 0], text: `pomarańczowy: ${eventName}`, style: 'normal', color: 'orange', anchor: 'left', tags: ['zdarzenie'] },
    { key: 'leg2', pos: [x, y(3.4), 0], text: 'niebieski: gładko', style: 'normal', color: 'blue', anchor: 'left', tags: ['gladko'] },
  ];
  return [
    { kind: 'blocks', id: 'wejscia', shape: 'box', items },
    { kind: 'labels', id: 'wejscia-opisy', items: labels },
  ];
}

// ───────────────────────────── TOP w kroku o rzadkim zdarzeniu: słupki i dzwon ─────────────────────────────

/** Słupki dwumianowego (200; 0,01) z dzwonem wychodzącym poniżej zera; wynik zapalony, obok p z dzwonu i p dokładne. */
export function rareChart(): ActorSpec[] {
  const b = BANDS.top;
  const r = RARE_DRAW;
  const w = worldIn(r);
  const f = nullFrame(RARE_NULL, r, b);
  const pmf = RARE_NULL.pmf(r);
  const bw = Math.min(0.8, ((b.x1 - b.x0) / pmf.length) * 0.8);
  const bars: BlockItem[] = pmf.map((e, i) => {
    const hh = Math.max(f.h(e.p), 0.001);
    return { key: `r${i}`, pos: [f.x(e.x), f.axisY + hh / 2, 0], size: [bw, hh, 0.05], color: e.x === w.k ? 'accent' : 'blueSoft', tags: ['rzadki'] };
  });
  const top = f.axisY + f.h(pmfAt(w.k, w.n, w.p0)) + 0.4;
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [b.x0, b.y1, 0], text: RARE_NULL.name(r), style: 'title', anchor: 'left', tags: ['rzadki'], keepLit: true },
    { key: 'p-dzwon', pos: [b.x1, b.y1 - px(26), 0], text: `dzwon: p = ${pText(zScore(w.k, w.n, w.p0).p)}`, style: 'value', color: 'neutral', anchor: 'right', tags: ['rzadki'] },
    { key: 'p-dokl', pos: [b.x1, b.y1 - px(50), 0], text: `dokładnie: p = ${pText(r.pValue)}`, style: 'value', color: 'accent', anchor: 'right', tags: ['rzadki'] },
    { key: 'wynik', pos: [f.x(w.k), top, 0], text: `wynik: ${fmtInt(w.k)}`, style: 'normal', color: 'accent', anchor: 'center', tags: ['rzadki'] },
  ];
  return [
    { kind: 'blocks', id: 'rzadkie-slupki', shape: 'box', items: bars },
    { ...valueAxis('rzadkie-os', f.domain, b.x0, b.x1, f.axisY, RARE_NULL.axisTitle, (v) => fmtNum(v), 6), opacity: 1 },
    ...bellActors(RARE_NULL, r, b, 1, 1, 'rzadkie-dzwon'),
    { kind: 'labels', id: 'rzadkie-opisy', items: labels },
  ];
}

// ───────────────────────────── MIDDLE: linijka odsetków ─────────────────────────────

/**
 * Oś odsetków z normą, wynikiem i kreskami co jeden błąd standardowy. `se` — błąd standardowy w jednostkach odsetka (ułamek);
 * domyślnie z wartości odniesienia. Zakres osi zawsze liczony z błędu przy normie, więc oś stoi w miejscu przy zmianie `se`.
 */
export function rulerActors(w: World, op: number, o: { se?: number; band?: Band } = {}): ActorSpec[] {
  const b = o.band ?? BANDS.middle;
  // oś podniesiona o 10 px, żeby podpisy kresek nie dotknęły pasa BOTTOM; bez tytułu osi (kreski mają „%”, a tytuł zeszedłby pod pas)
  const axisY = b.y0 + 0.9 + px(10);
  const seNull = Math.sqrt((w.p0 * (1 - w.p0)) / w.n) * 100;
  const se = (o.se ?? seNull / 100) * 100;
  const p0 = w.p0 * 100;
  const ph = (w.k / w.n) * 100;
  // zakres wokół środka między normą a wynikiem: po obu stronach zostaje miejsce na podpisy (ok. 100 px)
  const mid = (p0 + ph) / 2;
  const half = Math.max(4.4 * seNull, 1.4 * Math.abs(p0 - ph));
  const dom: [number, number] = [mid - half, mid + half];
  const x = linearScale(dom, [b.x0, b.x1]);
  const axis = { ...valueAxis('linijka-os', dom, b.x0, b.x1, axisY, '', (v) => `${fmtNum(v)}%`, 5), opacity: op };
  const high = axisY + px(38);
  const series: LineSeries[] = [
    { key: 'norma', points: [[x(p0), axisY, 0.02], [x(p0), high, 0.02]], color: 'ink', width: 3, opacity: op },
    { key: 'wynik', points: [[x(ph), axisY, 0.02], [x(ph), high, 0.02]], color: 'accent', width: 3, opacity: op, tags: ['sygnal'] },
    { key: 'luka', points: [[x(ph), axisY + px(26), 0.02], [x(p0), axisY + px(26), 0.02]], color: 'accent', width: 4, opacity: op, tags: ['sygnal'] },
  ];
  for (let j = -4; j <= 4; j++) {
    const v = p0 + j * se;
    const inside = v >= dom[0] && v <= dom[1];
    series.push({ key: `se${j}`, points: [[x(v), axisY, 0.01], [x(v), axisY + px(11), 0.01]], color: 'muted', width: 2, opacity: inside ? op : 0, tags: ['szum'] });
  }
  const lowerIsRef = p0 < ph;
  const labels: LabelItem[] = [
    { key: 'norma', pos: [x(p0) + (lowerIsRef ? -px(6) : px(6)), axisY + px(46), 0], text: `norma ${fmtNum(p0, 1)}%`, style: 'value', anchor: lowerIsRef ? 'right' : 'left', opacity: op },
    { key: 'wynik', pos: [x(ph) + (lowerIsRef ? px(6) : -px(6)), axisY + px(46), 0], text: `wynik ${fmtNum(ph, 1)}%`, style: 'value', color: 'accent', anchor: lowerIsRef ? 'left' : 'right', opacity: op, tags: ['sygnal'] },
  ];
  return [axis, { kind: 'lines', id: 'linijka', series }, { kind: 'labels', id: 'linijka-opisy', items: labels }];
}

// ───────────────────────────── całość sceny autora ─────────────────────────────

/** Aktorzy autora w krokach: siatka lub słupki rzadkie, linijka (od kroku „miara”), dzwon (od kroku „dzwon”; `bell` — postęp rysowania). */
export function authorActors(c: Ctx, bell: number = c.reached('dzwon') ? 1 : 0): ActorSpec[] {
  const w = worldIn(c.result);
  const bottom: ActorSpec[] = [...bellActors(MAIN_NULL, c.result, BANDS.bottom, bell, bell > 0 ? 1 : 0), bellLabels(w, BANDS.bottom, bell >= 1 ? 1 : 0)];
  if (c.extra?.rare === true) return [...rareChart(), ...rulerActors(worldIn(RARE_DRAW), 1), ...bottom];
  return [...gridActors(c.data.entries, 'przycięcie', REF), ...rulerActors(w, c.reached('miara') ? 1 : 0), ...bottom];
}

// ───────────────────────────── pułapki: słupki z zaznaczonym alarmem testu z ─────────────────────────────

export const TRAP_CAMERA = flatCamera(20, 13.5, [0, 0.3, 0]);
export const TRAP_BAND: Band = { x0: -8.9, x1: 8.9, y0: -5.4, y1: 5.2 };

/**
 * Słupki dwumianowe (n prób, szansa p0) z dzwonem; słupek jest zapalony (`accent`), gdy test z przy takim wyniku alarmuje.
 * Wiersz z rzeczywistym odsetkiem fałszywych alarmów „w górę / w dół” liczony sumą dwumianową.
 */
export function alarmActors(n: number, p0: number, band: Band = TRAP_BAND, continuity = false): ActorSpec[] {
  const spec = discreteNull('liczba zdarzeń wśród prób', 'zdarzenia');
  const r = zResult(Math.round(n * p0), n, p0);
  const f = nullFrame(spec, r, band);
  const pmf = spec.pmf(r);
  const bw = Math.min(0.8, ((band.x1 - band.x0) / pmf.length) * 0.8);
  const bars: BlockItem[] = pmf.map((e, i) => {
    const hh = Math.max(f.h(e.p), 0.001);
    const alarm = alarmSide(e.x, n, p0, continuity) !== 0;
    return { key: `a${i}`, pos: [f.x(e.x), f.axisY + hh / 2, 0], size: [bw, hh, 0.05], color: alarm ? 'accent' : 'blueSoft', tags: alarm ? ['alarm'] : [] };
  });
  const a = alphaZ(n, p0, continuity);
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [band.x0, band.y1, 0], text: spec.name(r), style: 'title', anchor: 'left', keepLit: true },
    { key: 'alarmy', pos: [band.x0, band.y1 - px(28), 0], text: `fałszywy alarm: w górę ${pct1(a.up)}, w dół ${pct1(a.down)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['alarm'] },
    { key: 'oczekiwane', pos: [band.x0, band.y1 - px(54), 0], text: `oczekiwane zdarzenia: ${fmtNum(n * p0, 1)}`, style: 'muted', anchor: 'left' },
  ];
  return [
    { kind: 'blocks', id: 'alarm-slupki', shape: 'box', items: bars },
    valueAxis('alarm-os', f.domain, band.x0, band.x1, f.axisY, spec.axisTitle, (v) => fmtNum(v), 6),
    ...bellActors(spec, r, band, 1, 1, 'alarm-dzwon'),
    { kind: 'labels', id: 'alarm-opisy', items: labels },
  ];
}
