/**
 * Lekcja 8.B1 — pułapki: (1) miara wybrana po wyniku, (2) „tasowanie nie ma założeń”, (3) 3 + 3 sesje i „różnicy nie ma”.
 */
import { fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { choose } from '../../stats/prob';
import {
  AFTER,
  ALPHA,

  MEASURES,
  PICK_MEASURES,
  PICK_N,
  PICK_REF,
  PICK_SHUFFLES,
  PICK_WORLDS,
  SPREAD_EQUAL,
  SPREAD_N_AFTER,
  SPREAD_N_BEFORE,
  SPREAD_RATIOS,
  SPREAD_REF,
  SPREAD_SHUFFLES,
  detailsOf,
  exactTest,
  gammaSession,
  minExactP,
  pickPs,
  pickWorld,
  randomSubsets,
  spreadRates,
} from './model';
import { DATA_BAND, DEMO_CAM } from './sandbox';
import { dataBand, histActors } from './scene';

/** Pas histogramu w kadrze pułapek (niższy kadr niż w piaskownicy). */
const HIST_BAND = { x0: -10, x1: 10, y0: -5.2, y1: 0.4 };

const pct1 = (x: number): string => fmtPct(x, 1);

// ───────────────────────────── pułapka 1: miara wybrana po wyniku ─────────────────────────────

interface PickState {
  before: number[];
  after: number[];
  ps: number[];
  worlds: { done: number; median: number; min: number } | null;
}

const MED_IDX = PICK_MEASURES.indexOf('mediana');
const STREAM_SUBS = 42;

const pickDemo: Demo<PickState> = {
  intro: `Świat bez efektu: ${fmtInt(PICK_N)} + ${fmtInt(PICK_N)} sesji z tego samego rozkładu czasu klatki (z długim prawym ogonem). Na górze jeden taki świat; akcja puszcza ${fmtInt(PICK_WORLDS)} światów, w każdym ${fmtInt(PICK_SHUFFLES)} tasowań dla trzech miar.`,
  params: [],
  init: (env) => {
    const rng = env.rng(41);
    const x = Array.from({ length: 2 * PICK_N }, () => Math.round(gammaSession(rng) * 10) / 10);
    return { before: x.slice(0, PICK_N), after: x.slice(PICK_N), ps: pickPs(x, randomSubsets(env.rng(STREAM_SUBS), 2 * PICK_N, PICK_N, PICK_SHUFFLES)), worlds: null };
  },
  view: (s) => {
    const w = s.worlds;
    const labels: LabelItem[] = w
      ? [
          { key: 'med', pos: [HIST_BAND.x0, HIST_BAND.y1 - 1.2, 0], text: `${fmtInt(w.done)} światów — alarmy samej mediany: ${pct1(w.median / w.done)}`, style: 'value', anchor: 'left' },
          { key: 'min', pos: [HIST_BAND.x0, HIST_BAND.y1 - 2.4, 0], text: `alarmy „najmniejszego p z trzech miar”: ${pct1(w.min / w.done)}`, style: 'value', color: 'accent', anchor: 'left' },
        ]
      : [{ key: 'med', pos: [HIST_BAND.x0, HIST_BAND.y1 - 1.2, 0], text: 'Puść światy, żeby zobaczyć odsetki alarmów.', style: 'muted', anchor: 'left' }];
    return {
      camera: DEMO_CAM,
      actors: [...dataBand(s.before, s.after, 'mediana', { marks: 1, brace: 1, band: DATA_BAND, id: 'p1' }), { kind: 'labels', id: 'p1-worlds', items: labels }],
      caption: 'Jeden świat bez efektu: różnica bierze się wyłącznie z losu.',
    };
  },
  readouts: (s) => {
    const out: Readout[] = PICK_MEASURES.map((m, i) => ({ label: `p: ${MEASURES[m].name} (ten świat)`, text: fmtP(s.ps[i]), value: s.ps[i] }));
    if (s.worlds) {
      out.push({ label: 'fałszywe alarmy: mediana', text: pct1(s.worlds.median / s.worlds.done), value: s.worlds.median / s.worlds.done });
      out.push({ label: 'fałszywe alarmy: najmniejsze p z trzech', text: pct1(s.worlds.min / s.worlds.done), value: s.worlds.min / s.worlds.done, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(PICK_WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(43);
        const subs = randomSubsets(env.rng(STREAM_SUBS), 2 * PICK_N, PICK_N, PICK_SHUFFLES);
        let w = { done: 0, median: 0, min: 0 };
        for (let i = 0; i < PICK_WORLDS; i++) {
          const ps = pickWorld(rng, subs);
          w = { done: w.done + 1, median: w.median + (ps[MED_IDX] < ALPHA ? 1 : 0), min: w.min + (Math.min(...ps) < ALPHA ? 1 : 0) };
          if ((i + 1) % 20 === 0 && i + 1 < PICK_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / PICK_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: różne rozrzuty ─────────────────────────────

interface SpreadState {
  ratio: number;
  equal: boolean;
  before: number[];
  after: number[];
  rate: number | null;
}

const SPREAD_BASE_MS = 20;
const SPREAD_DEMO_WORLDS = 1_000;

const spreadDemo: Demo<SpreadState> = {
  intro: `Świat bez efektu, miara średnia: „przed” z odchyleniem 1 ms, „po” z odchyleniem większym o wybrany czynnik. Akcja puszcza ${fmtInt(SPREAD_DEMO_WORLDS)} światów po ${fmtInt(SPREAD_SHUFFLES)} tasowań.`,
  params: [
    { id: 'ratio', label: 'rozrzut „po” / rozrzut „przed”', kind: 'slider', default: SPREAD_RATIOS[SPREAD_RATIOS.length - 1], values: SPREAD_RATIOS, format: (v) => fmtNum(v, 1) },
    { id: 'rowne', label: `równe grupy ${fmtInt(SPREAD_EQUAL)} + ${fmtInt(SPREAD_EQUAL)} (zamiast ${fmtInt(SPREAD_N_BEFORE)} + ${fmtInt(SPREAD_N_AFTER)})`, kind: 'toggle', default: false },
  ],
  init: (env) => {
    const ratio = Number(env.params.ratio);
    const equal = env.params.rowne === true;
    const nB = equal ? SPREAD_EQUAL : SPREAD_N_BEFORE;
    const nA = equal ? SPREAD_EQUAL : SPREAD_N_AFTER;
    const rng = env.rng(51);
    const one = (sd: number): number => Math.round((SPREAD_BASE_MS + sd * rng.normal()) * 10) / 10;
    return { ratio, equal, before: Array.from({ length: nB }, () => one(1)), after: Array.from({ length: nA }, () => one(ratio)), rate: null };
  },
  view: (s) => {
    const labels: LabelItem[] =
      s.rate === null
        ? [{ key: 'rate', pos: [HIST_BAND.x0, HIST_BAND.y1 - 1.2, 0], text: 'Puść światy, żeby zobaczyć odsetek fałszywych alarmów.', style: 'muted', anchor: 'left' }]
        : [{ key: 'rate', pos: [HIST_BAND.x0, HIST_BAND.y1 - 1.2, 0], text: `fałszywe alarmy: ${pct1(s.rate)} (nominalnie ${fmtPct(ALPHA)})`, style: 'value', color: s.rate > 2 * ALPHA ? 'accent' : 'ink', anchor: 'left' }];
    return {
      camera: DEMO_CAM,
      actors: [...dataBand(s.before, s.after, 'srednia', { marks: 1, brace: 1, band: DATA_BAND, id: 'p2' }), { kind: 'labels', id: 'p2-rate', items: labels }],
      caption: `Jeden świat bez efektu: ${fmtInt(s.before.length)} + ${fmtInt(s.after.length)} sesji, ta sama średnia, różny rozrzut.`,
    };
  },
  readouts: (s) => (s.rate === null ? [] : [{ label: 'rzeczywisty odsetek fałszywych alarmów', text: pct1(s.rate), value: s.rate, strong: true }]),
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(SPREAD_DEMO_WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        yield s;
        const rates = s.equal ? spreadRates(env.rng(52), SPREAD_EQUAL, SPREAD_EQUAL, SPREAD_DEMO_WORLDS) : spreadRates(env.rng(52), SPREAD_N_BEFORE, SPREAD_N_AFTER, SPREAD_DEMO_WORLDS);
        return { ...s, rate: rates[SPREAD_RATIOS.indexOf(s.ratio)] };
      },
      progress: (s) => (s.rate === null ? 0 : 1),
    },
  ],
};

// ───────────────────────────── pułapka 3: za małe grupy ─────────────────────────────

const SMALL_BEFORE = [21.0, 21.5, 22.1, 22.8, 24.6, 20.6];
const SMALL_AFTER = AFTER.slice(0, SMALL_BEFORE.length);
const SMALL_N = [3, 4, 5, 6];

interface SmallState {
  n: number;
}

const smallOf = (n: number): { before: number[]; after: number[] } => ({ before: SMALL_BEFORE.slice(0, n), after: SMALL_AFTER.slice(0, n) });

const smallDemo: Demo<SmallState> = {
  intro: 'Każda sesja „po” jest szybsza od każdej „przed” — bardziej skrajnie się nie da. Zmieniaj liczbę sesji w grupie i patrz na najmniejsze możliwe p.',
  params: [{ id: 'n', label: 'sesji w każdej grupie', kind: 'slider', default: SMALL_N[0], values: SMALL_N, format: (v) => fmtInt(v) }],
  init: (env) => ({ n: Number(env.params.n) }),
  view: (s) => {
    const d = smallOf(s.n);
    const r = exactTest(d.before, d.after, 'srednia');
    return {
      camera: DEMO_CAM,
      actors: [...dataBand(d.before, d.after, 'srednia', { marks: 1, brace: 1, band: DATA_BAND, id: 'p3' }), ...histActors(detailsOf(r).diffs, r.statistic, HIST_BAND, 'p3h')],
      caption: 'Na dole: różnice średnich ze wszystkich podziałów; skrajne słupki w kolorze wyniku.',
    };
  },
  readouts: (s) => {
    const d = smallOf(s.n);
    const r = exactTest(d.before, d.after, 'srednia');
    const minP = minExactP(s.n, s.n);
    return [
      { label: 'liczba podziałów', text: fmtInt(choose(2 * s.n, s.n)) },
      { label: 'wartość p (średnia)', text: fmtP(r.pValue), value: r.pValue, strong: true },
      { label: 'najmniejsze możliwe p', text: fmtP(minP), value: minP },
    ];
  },
};

const m3 = SMALL_N[0];
/** p dla mediany przy tych samych danych: remisy podziałów podnoszą je ponad najmniejsze możliwe. */
const medianP = (n: number): number => exactTest(smallOf(n).before, smallOf(n).after, 'mediana').pValue;

export const traps: Trap[] = [
  {
    id: '8.B1-t1',
    title: 'Miarę wybiorę po wyniku',
    claim: '„Sprawdzę średnią, medianę i 90. percentyl — wezmę tę, która wyjdzie istotna. Każda miara jest uprawniona.”',
    body: `Każda miara z osobna jest uprawniona, ale trzy miary to trzy szanse na fałszywy alarm (zob. 7.9). Po wybraniu „najlepszej” wynik nie znaczy już ${fmtPct(ALPHA)}. W symulacji przygotowanej do lekcji (wiele tysięcy światów bez efektu) sama mediana alarmuje w ok. ${pct1(PICK_REF.median)} światów, a „najmniejsze p z trzech miar” — w ok. ${pct1(PICK_REF.minOfThree)}.`,
    watch: `Puść ${fmtInt(PICK_WORLDS)} światów i porównaj dwa odsetki. Odsetek dla „najmniejszego p” jest wyraźnie wyższy niż dla samej mediany.`,
    demo: pickDemo,
    fix: { lessonId: '13.2', text: 'Plan analizy: miara i strona zapisane przed danymi.' },
  },
  {
    id: '8.B1-t2',
    title: 'Tasowanie nie ma założeń',
    claim: '„Test permutacyjny nie zakłada dzwonu, więc różne rozrzuty mi nie przeszkadzają.”',
    body: `Tasowanie zakłada [[wymienialność]]: bez efektu obie grupy mają ten sam rozkład, także rozrzut. Gdy mała grupa ma większy rozrzut, tasowanie przenosi jej rozrzut do dużej grupy i zaniża zmienność różnicy. Przy ${fmtInt(SPREAD_N_BEFORE)} + ${fmtInt(SPREAD_N_AFTER)} sesjach i rozrzucie ${fmtNum(SPREAD_RATIOS[3], 1)} razy większym w małej grupie [[rzeczywisty odsetek fałszywych alarmów]] wynosi ok. ${fmtPct(SPREAD_REF.unequal[3])} zamiast ${fmtPct(ALPHA)}; przy równych grupach ${fmtInt(SPREAD_EQUAL)} + ${fmtInt(SPREAD_EQUAL)} — ok. ${fmtPct(SPREAD_REF.equal[3])}.`,
    watch: 'Przy domyślnych ustawieniach puść światy, potem włącz równe grupy i puść jeszcze raz.',
    demo: spreadDemo,
    fix: { lessonId: '8.B3', text: 'Test t Welcha: szum liczony osobno dla każdej grupy.' },
  },
  {
    id: '8.B1-t3',
    title: 'Test nic nie wykazał, więc różnicy nie ma',
    claim: `„${fmtInt(m3)} sesje przed, ${fmtInt(m3)} po, test permutacyjny nic nie wykazał — różnicy nie ma.”`,
    body: `Z ${fmtInt(choose(2 * m3, m3))} możliwych podziałów najbardziej skrajne są dwa (wszystkie szybkie sesje w jednej grupie albo w drugiej), więc najmniejsze możliwe p = 2 / ${fmtInt(choose(2 * m3, m3))} = ${fmtP(minExactP(m3, m3))}. Test **nie może** dać p poniżej ${fmtPct(ALPHA)}, choćby różnica była ogromna — brak alarmu nic tu nie mówi ([[moc testu]]). Pokaz liczy średnią. Przy medianie jest jeszcze gorzej: remisy podziałów podnoszą p (${fmtInt(SMALL_N[0])} + ${fmtInt(SMALL_N[0])}: ${fmtP(medianP(SMALL_N[0]))}; ${fmtInt(SMALL_N[1])} + ${fmtInt(SMALL_N[1])}: ${fmtP(medianP(SMALL_N[1]))}), więc dla mediany dopiero ${fmtInt(SMALL_N[2])} + ${fmtInt(SMALL_N[2])} schodzi poniżej ${fmtPct(ALPHA)}.`,
    watch: `Przesuwaj liczbę sesji: ${SMALL_N.slice(0, 3).map((n) => fmtP(minExactP(n, n))).join(' → ')} — dopiero od ${fmtInt(SMALL_N[1])} sesji w grupie test w ogóle może zejść poniżej ${fmtPct(ALPHA)}.`,
    demo: smallDemo,
    fix: { lessonId: '7.3', text: 'Moc testu: ile sesji potrzeba, żeby zobaczyć różnicę.' },
  },
];

