/** Pułapki 9.6: klasy sprzętu wpisane jako 0 / 1 / 2 oraz „jedno nachylenie dla wszystkich”. */
import { fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { HARDWARE_SHARES } from '../../world';
import {
  ARENA_MS, CLASS_ROWS, DEFAULT_GEN, OBJ_MAX, OBJ_MIN, ORDINAL_CODES, STRONG, WEAK, classPredictions, drawMain, fitModel, meanOf, objects, predictAt, truthLines,
  type Coding, type Data,
} from './model';
import { L_SMALL, chartScene, columnsScene, domainOf, f1, f2, plot, xOf, yOf, type Col, type DrawnLine } from './scene';

const NAME = ['słaby', 'średni', 'mocny'];
const r1 = (x: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 * (1 + Number.EPSILON))) / 10;
const TAG = ['slaby', 'sredni', 'mocny'];
const COLOR = ['orange', 'neutral', 'blue'] as const;

// ───────────── 1. numery klas 0 / 1 / 2 ─────────────

const codingOf = (v: unknown): Coding => (v === 'inna' || v === 'dwie' ? v : 'wg-sprzetu');
/** Klasy w kolejności numerów (dla „inna kolejność” średni jest pierwszy). */
const orderOf = (c: Coding): number[] => (c === 'inna' ? [1, 0, 2] : [0, 1, 2]);

const ordinalDemo: Demo<Record<string, never>> = {
  params: [{ id: 'kodowanie', label: 'kodowanie klasy sprzętu', kind: 'choice', default: 'wg-sprzetu', options: [
    { value: 'wg-sprzetu', label: 'jedna kolumna: słaby 0, średni 1, mocny 2' },
    { value: 'inna', label: 'jedna kolumna: średni 0, słaby 1, mocny 2' },
    { value: 'dwie', label: 'dwie kolumny 0/1 (słaby, mocny)' },
  ] }],
  init: () => ({}),
  view: (_s, env) => {
    const coding = codingOf(env.params.kodowanie), pred = classPredictions(coding), order = orderOf(coding);
    const cols: Col[] = order.map((h) => {
      const values = CLASS_ROWS.filter((r) => r.hw === h).map((r) => r.ms);
      const code = coding === 'dwie' ? '' : `kod ${ORDINAL_CODES[coding][h]}, `;
      return { label: NAME[h], sub: `${code}przewiduje ${f1(pred[h])}`, color: COLOR[h], tag: TAG[h], values, mean: meanOf(values) };
    });
    return columnsScene(cols, {
      p: plot(12, 28, L_SMALL), marks: order.map((h) => pred[h]), markLine: coding !== 'dwie',
      caption: 'Kulki to sesje Areny, szare kreski to prawdziwe średnie klas (liczba obok kreski), pomarańczowe znaczniki to przewidywania modelu.',
    });
  },
  readouts: (_s, env) => {
    const coding = codingOf(env.params.kodowanie), pred = classPredictions(coding);
    const errs = [0, 1, 2].map((h) => pred[h] - ARENA_MS[h]);
    return [
      ...orderOf(coding).map((h) => ({ label: `${NAME[h]} sprzęt: przewidywanie (średnia ${f1(ARENA_MS[h])} ms)`, text: `${f1(pred[h])} ms`, value: pred[h], tag: TAG[h] })),
      { label: 'największy błąd przewidywania', text: `${f1(Math.max(...errs.map(Math.abs)))} ms`, value: Math.max(...errs.map(Math.abs)), strong: true },
    ];
  },
  intro: 'Przełączaj kodowanie klas. Przy jednej kolumnie 0/1/2 prosta musi przejść przez trzy średnie, a przy dwóch kolumnach 0/1 każda klasa dostaje własną.',
};

const ordinal = classPredictions('wg-sprzetu');

// ───────────── 2. jedno nachylenie dla wszystkich ─────────────

const parallelDemo: Demo<{ d: Data }> = {
  params: [
    { id: 'inter', label: 'model z interakcją (wyłącz: proste równoległe)', kind: 'toggle', default: false },
    { id: 'x', label: 'przewidywanie dla słabego sprzętu przy (setki obiektów)', kind: 'slider', default: OBJ_MAX, min: OBJ_MIN, max: OBJ_MAX, step: 0.5, format: (v) => `${f1(v)} (${fmtInt(objects(v))} obiektów)` },
  ],
  init: (env) => ({ d: drawMain(env) }),
  view: (s, env) => {
    const m = fitModel(s.d, { inter: env.params.inter === true, ref: STRONG, centered: false }), x = Number(env.params.x);
    const tw = truthLines(DEFAULT_GEN)[WEAK], truth = tw.intercept + tw.slope * x, pred = predictAt(m, WEAK, x);
    const lines: DrawnLine[] = [STRONG, WEAK].map((h) => ({ h, line: { slope: m.opts.inter ? m.bx + (h === WEAK ? m.xd[WEAK] : 0) : m.bx, intercept: predictAt(m, h, 0) } }));
    const [lo, hi] = domainOf(s.d.ms, [truth, pred]), p = plot(lo, hi, L_SMALL);
    const sc = chartScene({ d: s.d, p, lines, names: (h) => NAME[h], caption: 'Pełne proste to model. Znacznik „prawda” to czas klatki z generatora (tylko w symulacji), znacznik „model” to przewidywanie dla słabego sprzętu.' });
    const top = L_SMALL.top;
    sc.actors.push(
      { kind: 'blocks', id: 'znaczniki', shape: 'box', items: [
        { key: 'prawda', pos: [xOf(x), yOf(p, truth), 0.5], size: [0.5, 0.14, 0.14], color: 'ink', tags: ['prawda'] },
        { key: 'model', pos: [xOf(x), yOf(p, pred), 0.5], size: [0.5, 0.14, 0.14], color: 'accent', tags: ['model'] },
      ] },
      { kind: 'labels', id: 'legenda', items: [
        { key: 'm', pos: [xOf(0.15), top - 0.35, 0.5], text: `model: ${f1(pred)} ms`, style: 'value', color: 'accent', anchor: 'left', tags: ['model'] },
        { key: 'p', pos: [xOf(0.15), top - 0.95, 0.5], text: `prawda: ${f1(truth)} ms (tylko w symulacji)`, style: 'normal', color: 'ink', anchor: 'left', tags: ['prawda'] },
      ] },
    );
    return sc;
  },
  readouts: (s, env) => {
    const m = fitModel(s.d, { inter: env.params.inter === true, ref: STRONG, centered: false }), x = Number(env.params.x);
    const tw = truthLines(DEFAULT_GEN)[WEAK], truth = tw.intercept + tw.slope * x, pred = predictAt(m, WEAK, x);
    const diff = r1(r1(pred) - r1(truth)); // różnica z pokazanych liczb (jedno miejsce), żeby zgadzała się z odczytami obok
    return [
      { label: `przewidywanie modelu dla słabego przy ${fmtInt(objects(x))} obiektach`, text: `${f1(pred)} ms`, value: pred, tag: 'model', strong: true },
      { label: 'prawda generatora (tylko w symulacji)', text: `${f1(truth)} ms`, value: truth, tag: 'prawda' },
      { label: 'przewidywanie − prawda', text: `${fmtSigned(diff, 1)} ms`, value: diff },
      { label: 'nachylenie, którego używa model dla słabego', text: `${f2(m.bx + m.xd[WEAK])} ms na 100 obiektów`, value: m.bx + m.xd[WEAK] },
    ];
  },
  intro: 'Przełącz model i porównaj znacznik „model” ze znacznikiem „prawda” przy największej liczbie obiektów (ostatnie pozycje suwaka).',
};

const truthAtMax = ((): number => { const t = truthLines(DEFAULT_GEN)[WEAK]; return t.intercept + t.slope * OBJ_MAX; })();

export const traps: Trap[] = [
  {
    id: '9.6-t1', title: 'Klasa sprzętu jako 0, 1, 2',
    claim: 'Wpiszę klasę sprzętu jako jedną kolumnę: słaby 0, średni 1, mocny 2.',
    body: `Kusi, bo to jedna liczba zamiast dwóch kolumn. Ale taka kolumna wymusza równe kroki: przejście ze słabego na średni kosztuje w modelu tyle samo co ze średniego na mocny, a kolejność klas staje się częścią modelu. Średnie Areny to ${f1(ARENA_MS[WEAK])} / ${f1(ARENA_MS[1])} / ${f1(ARENA_MS[STRONG])} ms, a prosta przez nie przewiduje ${f1(ordinal[WEAK])} / ${f1(ordinal[1])} / ${f1(ordinal[STRONG])} ms: nie trafia w żadną średnią. Prosta jest liczona z wagami udziałów klas w świecie Stacji (${fmtPct(HARDWARE_SHARES[WEAK])} / ${fmtPct(HARDWARE_SHARES[1])} / ${fmtPct(HARDWARE_SHARES[STRONG])}). Gdy kategorie nie mają naturalnej kolejności, jak strefy (Hol, Galeria, Arena), numery są dowolne, a zamiana numerów zmienia wynik. Dwie kolumny 0/1 nie zakładają niczego o odstępach: każda klasa dostaje własną średnią.`,
    watch: 'Przełącz na „inna kolejność”: te same trzy klasy, inne numery, zupełnie inne przewidywania. Przy dwóch kolumnach 0/1 pomarańczowe znaczniki leżą dokładnie na szarych kreskach.',
    demo: ordinalDemo,
    fix: { lessonId: '0.2', text: 'Kategoria a kolejność' },
  },
  {
    id: '9.6-t2', title: 'Jedno nachylenie dla wszystkich',
    claim: 'Model bez interakcji daje średni koszt obiektów, dobry dla wszystkich.',
    body: `Kusi, bo wspólne nachylenie leży między nachyleniami obu sprzętów. Ale to nie jest efekt żadnej grupy: liczba zależy od składu danych (przy większym udziale słabych sesji wyszłaby inna). Do tego proste równoległe zaniżają koszt obiektów na słabym sprzęcie przy dużych scenach. W tej symulacji prawdziwy czas klatki słabego sprzętu przy ${fmtInt(objects(OBJ_MAX))} obiektach to ${f1(truthAtMax)} ms. Model równoległy przewiduje mniej, model z interakcją jest blisko prawdy. Dla zespołu to różnica między „scena się zmieści” a „słabe karty zaczną ciąć”.`,
    watch: 'Przełącz model i patrz na znacznik „model” przy największej liczbie obiektów: bez interakcji leży wyraźnie poniżej znacznika „prawda”, z interakcją tuż obok niego.',
    demo: parallelDemo,
    fix: { lessonId: '8.D5', text: 'Interakcja czynników' },
  },
];
