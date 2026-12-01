/**
 * Lekcja 2.11 — pułapki: „wysokość to szansa”, „równe szerokości, równe szanse”,
 * „nierówne koszyki liczone jak równe”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec, Trap } from '../../engine/types';
import { EVENT, MS_PER_S, NEXT_EVENT, PEAK_MS, POINT, STREAM_TRAPS, UNEQUAL_EDGES, AXIS, area, binsFromEdges, countIn, drawFrames, height, roundTo, type Bins } from './model';
import { CAM_TRAP, TRAP, areaItems, bandLabel, barItems, barValue, curveSeries, f3, f4, klatek, label, ms, plotScene, rangeMs, vline, xScale, yFmt, yOf, yTitle, type Unit } from './scene';

const H20 = height(POINT);

// ───────────────────────────── 1. wysokość to szansa ─────────────────────────────

interface UnitState {
  unit: Unit;
}

/** Wysokość przy 20 ms w jednostce: cztery miejsca na ms, jedno na s (ta sama liczba cyfr znaczących). */
const h20In = (u: Unit): number => (u === 'ms' ? roundTo(H20, 4) : roundTo(H20 * MS_PER_S, 1));
const h20Text = (u: Unit): string => fmtNum(h20In(u), u === 'ms' ? 4 : 1);
/** „Gdyby to była szansa”: wysokość jako odsetek. */
const asPct = (u: Unit): string => fmtPct(h20In(u), u === 'ms' ? 2 : 0);
const pointText = (u: Unit): string => (u === 'ms' ? ms(POINT) : `${fmtNum(POINT / MS_PER_S, 3)} s`);
const DENS_TOP_MS = 0.11;

const unitDemo: Demo<UnitState> = {
  params: [
    {
      id: 'jednostka',
      label: 'Jednostka czasu',
      kind: 'choice',
      default: 'ms',
      options: [
        { value: 'ms', label: 'milisekundy' },
        { value: 's', label: 'sekundy' },
      ],
    },
  ],
  init: (env: Env) => ({ unit: env.params.jednostka === 's' ? 's' : 'ms' }),
  view(s): SceneSpec {
    const u = s.unit;
    const sc = u === 's' ? MS_PER_S : 1;
    const top = DENS_TOP_MS * sc;
    const yH = yOf(TRAP, top, H20 * sc);
    return plotScene({
      camera: CAM_TRAP,
      f: TRAP,
      dom: AXIS,
      unit: u,
      axisY: { top, title: yTitle('gestosc', u), fmt: yFmt('gestosc') },
      curve: [curveSeries(TRAP, AXIS, top, sc)],
      marks: [vline('punkt', TRAP, AXIS, POINT, 'accent', { dashed: true, upTo: yH, tag: 'punkt' })],
      labels: [
        label('wysokosc', xScale(TRAP, AXIS)(POINT) + 0.25, TRAP.y0 + yH + 0.4, `${h20Text(u)} na 1 ${u}`, { anchor: 'left', color: 'accent', tags: ['punkt'] }),
        bandLabel(TRAP, 'szansa', 'right', 2, `gdyby to była szansa: ${asPct(u)}`),
      ],
      caption: `Ta sama krzywa czasów klatki w ${u === 'ms' ? 'milisekundach' : 'sekundach'}. Kształt się nie zmienia, zmienia się podziałka osi pionowej.`,
    });
  },
  readouts: (s): Readout[] => [
    { label: `wysokość krzywej przy ${pointText(s.unit)} (na 1 ${s.unit})`, text: h20Text(s.unit), value: h20In(s.unit), tag: 'punkt', strong: true },
    { label: 'ta wysokość jako odsetek', text: asPct(s.unit), value: h20In(s.unit) },
  ],
};

const trapHeight: Trap = {
  id: '2.11-p1-wysokosc',
  title: 'Wysokość to szansa',
  claim: `„Krzywa przy ${ms(POINT)} ma wysokość ${fmtNum(H20, 2)}, więc ${fmtPct(H20)} klatek trwa ${ms(POINT)}.”`,
  body: `Wysokość krzywej to gęstość: szansa *na jednostkę osi*, a nie szansa. Ta sama krzywa narysowana w sekundach ma przy ${pointText('s')} wysokość ${h20Text('s')} — gdyby to była szansa, wyszłoby ${asPct('s')}. Szansę daje dopiero pole nad przedziałem: dla wąskiego okna ok. wysokość × szerokość, na przykład ${f4(roundTo(H20, 4))} × ${fmtInt(1)} = ${f4(roundTo(H20, 4))} dla okna ${ms(1)} wokół ${ms(POINT)}. A „dokładnie ${ms(POINT)}” ma szansę zero.`,
  watch: 'Przełącz jednostkę na sekundy i patrz na podpis przy przerywanej kresce: kształt krzywej stoi, a liczba skacze tysiąc razy. Szansa nie może zależeć od tego, w jakiej jednostce zapisano czas.',
  demo: unitDemo,
  fix: { lessonId: '1.8', text: 'Dystrybuanta: szansę „poniżej x” czyta się wprost z wykresu, bez liczenia pól.' },
};

// ───────────────────────────── 2. równe szerokości, równe szanse ─────────────────────────────

interface TwinState {
  frames: Float64Array;
}

const twinRow = (r: [number, number], s: TwinState): string => `${rangeMs(r[0], r[1])}: pole ${f3(area(r[0], r[1]))}, klatek ${fmtInt(countIn(s.frames, r[0], r[1]))}`;

const twinDemo: Demo<TwinState> = {
  params: [],
  init: (env) => ({ frames: drawFrames(env, STREAM_TRAPS) }),
  view(s): SceneSpec {
    return plotScene({
      camera: CAM_TRAP,
      f: TRAP,
      dom: AXIS,
      axisY: { top: DENS_TOP_MS, title: yTitle('gestosc'), fmt: yFmt('gestosc') },
      area: [...areaItems(TRAP, AXIS, DENS_TOP_MS, EVENT[0], EVENT[1], 'orangeSoft', 'l', 1, 'lewy'), ...areaItems(TRAP, AXIS, DENS_TOP_MS, NEXT_EVENT[0], NEXT_EVENT[1], 'blueSoft', 'r', 1, 'prawy')],
      curve: [curveSeries(TRAP, AXIS, DENS_TOP_MS)],
      marks: [vline('szczyt', TRAP, AXIS, PEAK_MS, 'accent', { dashed: true, upTo: yOf(TRAP, DENS_TOP_MS, height(PEAK_MS)), tag: 'szczyt' })],
      labels: [
        bandLabel(TRAP, 'lewy', 'left', 1, twinRow(EVENT, s), { color: 'orange', tags: ['lewy'] }),
        bandLabel(TRAP, 'prawy', 'right', 2, twinRow(NEXT_EVENT, s), { color: 'blue', tags: ['prawy'] }),
      ],
      caption: `Dwa przedziały po ${ms(EVENT[1] - EVENT[0])}: pomarańczowe pole z lewej strony ${ms(POINT)}, niebieskie z prawej. Przerywana kreska stoi w szczycie krzywej (${ms(PEAK_MS, 1)}).`,
    });
  },
  readouts(s): Readout[] {
    const k1 = countIn(s.frames, EVENT[0], EVENT[1]);
    const k2 = countIn(s.frames, NEXT_EVENT[0], NEXT_EVENT[1]);
    return [
      { label: `pole ${rangeMs(EVENT[0], EVENT[1])}`, text: f3(area(EVENT[0], EVENT[1])), value: roundTo(area(EVENT[0], EVENT[1]), 3), tag: 'lewy', strong: true },
      { label: `pole ${rangeMs(NEXT_EVENT[0], NEXT_EVENT[1])}`, text: f3(area(NEXT_EVENT[0], NEXT_EVENT[1])), value: roundTo(area(NEXT_EVENT[0], NEXT_EVENT[1]), 3), tag: 'prawy', strong: true },
      { label: `klatki ${rangeMs(EVENT[0], EVENT[1])} (z ${klatek(s.frames.length)})`, text: fmtInt(k1), value: k1, tag: 'lewy' },
      { label: `klatki ${rangeMs(NEXT_EVENT[0], NEXT_EVENT[1])}`, text: fmtInt(k2), value: k2, tag: 'prawy' },
    ];
  },
};

const A1 = area(EVENT[0], EVENT[1]);
const A2 = area(NEXT_EVENT[0], NEXT_EVENT[1]);

const trapEqual: Trap = {
  id: '2.11-p2-rowne',
  title: 'Równe szerokości, równe szanse',
  claim: `„${rangeMs(EVENT[0], EVENT[1])} i ${rangeMs(NEXT_EVENT[0], NEXT_EVENT[1])} to po ${ms(EVENT[1] - EVENT[0])}, więc klatek jest w nich tyle samo.”`,
  body: `Szansa to pole, a pole zależy od szerokości *i* od wysokości krzywej nad przedziałem. Krzywa czasów klatki nie jest symetryczna: rośnie stromo do szczytu przy ok. ${ms(PEAK_MS, 1)}, a w prawo opada powoli, długim ogonem. Nad ${rangeMs(EVENT[0], EVENT[1])} stoi więc wyżej niż nad ${rangeMs(NEXT_EVENT[0], NEXT_EVENT[1])}: pola wynoszą ${f3(A1)} i ${f3(A2)}, czyli w pierwszym przedziale jest ok. ${krotnie(A1 / A2, 2)} więcej klatek. Równe szerokości dają równe szanse tylko tam, gdzie krzywa jest płaska.`,
  watch: 'Porównaj wysokość krzywej nad pomarańczowym i niebieskim polem, a potem liczby klatek z danych w podpisach — różnica jest w danych, nie tylko w rachunku.',
  demo: twinDemo,
  fix: { lessonId: '3.12', text: 'Rozkład czasów z długim prawym ogonem: skąd ta niesymetria i jak ją opisać.' },
};

// ───────────────────────────── 3. nierówne koszyki ─────────────────────────────

interface UnequalState {
  frames: Float64Array;
  mode: 'liczebnosc' | 'gestosc';
}

const UNEQ_DOM: [number, number] = [UNEQUAL_EDGES[0], AXIS[1]];
const binName = (b: Bins, k: number): string => rangeMs(b.edges[k], b.edges[k + 1]);

/** Indeksy wszystkich najwyższych słupków (remisy obsłużone). */
function tallest(values: number[]): number[] {
  const m = Math.max(...values);
  return values.map((v, k) => (v === m ? k : -1)).filter((k) => k >= 0);
}

const unequalDemo: Demo<UnequalState> = {
  params: [
    {
      id: 'os',
      label: 'Oś pionowa',
      kind: 'choice',
      default: 'liczebnosc',
      options: [
        { value: 'liczebnosc', label: 'liczebność' },
        { value: 'gestosc', label: 'gęstość' },
      ],
    },
  ],
  init: (env) => ({ frames: drawFrames(env, STREAM_TRAPS), mode: env.params.os === 'gestosc' ? 'gestosc' : 'liczebnosc' }),
  view(s): SceneSpec {
    const b = binsFromEdges(s.frames, UNEQUAL_EDGES);
    const vals = b.counts.map((_, k) => barValue(b, k, s.mode));
    const top = s.mode === 'liczebnosc' ? Math.ceil((Math.max(...vals) * 1.15) / 500) * 500 : 0.1;
    const best = tallest(vals);
    return plotScene({
      camera: CAM_TRAP,
      f: TRAP,
      dom: UNEQ_DOM,
      axisY: { top, title: yTitle(s.mode, 'ms', true), fmt: yFmt(s.mode) },
      bars: barItems(b, TRAP, UNEQ_DOM, top, (k) => vals[k], { color: (k) => (best.includes(k) ? 'orange' : 'blue') }, 'u', 0.97),
      curve: s.mode === 'gestosc' ? [curveSeries(TRAP, UNEQ_DOM, top, 1, 0.6)] : [],
      labels: [bandLabel(TRAP, 'najwyzszy', 'left', 1, `najwyższy słupek: ${best.map((k) => binName(b, k)).join(', ')}`, { color: 'orange' })],
      caption: s.mode === 'liczebnosc' ? 'Koszyki z narzędzia mają różne szerokości. Wysokość słupka to liczba klatek w koszyku.' : 'Te same koszyki, wysokość = część klatek / szerokość koszyka. Słaba linia to krzywa gęstości.',
    });
  },
  readouts(s): Readout[] {
    const b = binsFromEdges(s.frames, UNEQUAL_EDGES);
    return b.counts.map((c, k) => {
      const v = barValue(b, k, s.mode);
      const text = s.mode === 'liczebnosc' ? fmtInt(c) : fmtFixed(v, 4);
      return { label: `koszyk ${binName(b, k)} (${ms(b.edges[k + 1] - b.edges[k])} szerokości)`, text, value: s.mode === 'liczebnosc' ? c : roundTo(v, 4) };
    });
  },
};

const E = UNEQUAL_EDGES;
const wide = [E[E.length - 2], E[E.length - 1]];
const mid1 = [E[2], E[3]];
const mid2 = [E[3], E[4]];

const trapUnequal: Trap = {
  id: '2.11-p3-nierowne',
  title: 'Nierówne koszyki liczone jak równe',
  claim: `„Narzędzie dało koszyki ${E.slice(0, -1).map((e, k) => rangeMs(e, E[k + 1])).join(', ')}. Najwyższy słupek jest w ${rangeMs(wide[0], wide[1])}, więc tam jest najwięcej typowych klatek.”`,
  body: `Szeroki koszyk zbiera dużo klatek tylko dlatego, że jest szeroki. Koszyk ${rangeMs(wide[0], wide[1])} ma ${ms(wide[1] - wide[0])} szerokości i ok. ${f3(area(wide[0], wide[1]))} wszystkich klatek, a wąskie ${rangeMs(mid1[0], mid1[1])} i ${rangeMs(mid2[0], mid2[1])} — po ${ms(mid1[1] - mid1[0])} i ok. ${f3(area(mid1[0], mid1[1]))} oraz ${f3(area(mid2[0], mid2[1]))}. Przy nierównych koszykach porównuje się gęstości: część klatek / szerokość. Wtedy wąskie koszyki wygrywają: ok. ${f3(area(mid1[0], mid1[1]) / (mid1[1] - mid1[0]))} na ms kontra ${f3(area(wide[0], wide[1]) / (wide[1] - wide[0]))} na ms. Na wykresie gęstości pole słupka, a nie jego wysokość, mówi, ile w nim klatek.`,
  watch: 'Przełącz oś z liczebności na gęstość i patrz, który słupek jest pomarańczowy (najwyższy). W gęstości słupki obrysowują krzywą; w liczebności — nie.',
  demo: unequalDemo,
  fix: { lessonId: '0.4', text: 'Histogram: szerokość koszyka i porównywanie słupków.' },
};

export const traps: Trap[] = [trapHeight, trapEqual, trapUnequal];

