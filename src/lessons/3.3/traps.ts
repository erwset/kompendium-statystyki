/**
 * Lekcja 3.3 — pułapki (sceny płaskie, obszar ok. 667 × 450 px):
 *   1. „średnio 20, więc 20 wystarczy” — suwak budżetu na histogramie 500 testerów z kroków;
 *      klocki ponad budżetem pomarańczowe, odczyt „nie wystarczyło”;
 *   2. „po 30 sesjach bez błędu teraz już blisko” — 2000 testerów; przełącznik zostawia tych, którzy przeszli
 *      30 sesji bez błędu, i odejmuje od ich wyników 30; reszta czekania nakłada się na ten sam obrys.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CameraSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { mean } from '../../stats/describe';
import { AXIS_MAX, N_TESTERS, P0, PLAN, Q90, STREAK, STREAM_MAIN, STREAM_TRAP2, T2_TESTERS, cdfTrials, countAtMost, drawTesters, quantileTrials, round, stepBins, stepNo, totalsOf } from './model';
import { type Box, densityPeak, enoughFormula, enoughText, histActors, sesji, term, testerow } from './scene';

const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.5, viewWidth: 23 };
const BOX: Box = { x0: -9.6, x1: 8.4, y0: -5, h: 8.2, gap: 1.3 };
const BINS = stepBins();
const sesjiGen = (n: number): string => `${fmtInt(n)} sesji`;

function scene(actors: SceneSpec['actors'], labels: LabelItem[], axisTitle: string, caption: string): SceneSpec {
  return {
    camera: FLAT,
    actors: [...actors.map((a) => (a.kind === 'axis' && a.id === 'os-x' ? { ...a, title: axisTitle } : a)), { kind: 'labels', id: 'podpisy', items: labels }],
    caption,
  };
}

// ───────────────────────────── 1. budżet równy średniej ─────────────────────────────

export interface BudgetState {
  budget: number;
  values: Int32Array;
}

const budgetDemo: Demo<BudgetState> = {
  params: [{ id: 'budzet', label: 'Budżet sesji na testera', kind: 'slider', default: PLAN, min: 1, max: AXIS_MAX, step: 1, format: (v) => fmtInt(v) }],
  intro: `Histogram tych samych ${testerow(N_TESTERS)} co w krokach, szansa błędu ${fmtPct(P0)}. Suwak ustawia budżet sesji; klocki na prawo od niego to testerzy, którym budżet nie wystarczył.`,
  init(env) {
    const b = env.params.budzet;
    const budget = typeof b === 'number' && Number.isFinite(b) ? Math.round(Math.min(AXIS_MAX, Math.max(1, b))) : PLAN;
    return { budget, values: totalsOf(drawTesters(env, N_TESTERS, STREAM_MAIN), P0, 1) };
  },
  view(s) {
    const model = { n: N_TESTERS, k: 1, p: P0 };
    const q90 = quantileTrials(1, P0, Q90);
    const h = histActors({
      box: BOX,
      bins: BINS,
      values: s.values,
      model,
      top: densityPeak(s.values, BINS, model),
      budget: s.budget,
      markers: [
        { key: 'budzet', value: s.budget + 0.5, text: `budżet ${fmtInt(s.budget)}`, row: 0, dashed: true, tag: 'ponad' },
        { key: 'q90', value: q90, text: `${fmtInt(Q90 * 100)}. percentyl ${fmtInt(q90)}`, row: 1 },
      ],
    });
    const fail = 1 - cdfTrials(1, P0, s.budget);
    const labels: LabelItem[] = [
      ...h.labels,
      { key: 'tytul', pos: [-10.6, 7, 0], text: `${testerow(N_TESTERS)}: sesje do pierwszego błędu`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'odczyt', pos: [11.1, 7, 0], text: `nie wystarczyło: ${fmtPct(fail, 1)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['ponad'] },
      { key: 'legenda', pos: [-10.6, 6.3, 0], text: 'klocki: dane; obrys: wzór; odczyt nie wystarczyło: ze wzoru', style: 'muted', anchor: 'left' },
    ];
    return scene(h.actors, labels, 'liczba sesji do pierwszego błędu', 'Pomarańczowe: testerzy, którym budżet nie wystarczył. Kreska przerywana: budżet.');
  },
  readouts(s): Readout[] {
    const ok = cdfTrials(1, P0, s.budget);
    const c = countAtMost(s.values, s.budget);
    return [
      { label: 'nie wystarczyło — ze wzoru', text: fmtPct(1 - ok, 1), value: 1 - ok, tag: 'ponad', strong: true },
      { label: 'nie wystarczyło — w tym losowaniu', text: `${fmtInt(N_TESTERS - c)} z ${fmtInt(N_TESTERS)} (${fmtPct((N_TESTERS - c) / N_TESTERS, 1)})`, tag: 'ponad' },
      { label: 'wystarczyło — ze wzoru', text: fmtPct(ok, 1), value: ok, tag: 'dane' },
    ];
  },
  formulas(s): LiveFormula[] {
    const f = enoughFormula(P0, s.budget, 'dane');
    return [f, { result: term('część testerów, którym budżet nie wystarczył', 1 - f.result.value, fmtFixed(1 - f.result.value, 4), 'ponad'), expr: ['1', '−', term(f.result.label, f.result.value, f.result.text, 'dane')] }];
  },
};

// ───────────────────────────── 2. po długiej serii bez błędu ─────────────────────────────

export interface StreakState {
  only: boolean;
  all: Int32Array;
}

/** Wyniki pokazane na histogramie: wszystkie albo „ile jeszcze” u tych, którzy przeszli STREAK sesji bez błędu. */
export function streakValues(s: StreakState): number[] {
  const all = Array.from(s.all);
  return s.only ? all.filter((v) => v > STREAK).map((v) => v - STREAK) : all;
}

const SURVIVE = round((1 - P0) ** STREAK, 4);

const streakDemo: Demo<StreakState> = {
  params: [{ id: 'tylko', label: `tylko ci, którzy przeszli ${sesjiGen(STREAK)} bez błędu`, kind: 'toggle', default: false }],
  intro: `${testerow(T2_TESTERS)}, szansa błędu ${fmtPct(P0)}. Przełącznik zostawia tylko tych, którzy przeszli ${sesjiGen(STREAK)} bez błędu, i od ich wyników odejmuje ${fmtInt(STREAK)}: zostaje, ile musieli jeszcze czekać.`,
  init(env) {
    return { only: env.params.tylko === true, all: totalsOf(drawTesters(env, T2_TESTERS, STREAM_TRAP2), P0, 1) };
  },
  view(s) {
    const values = streakValues(s);
    const model = { n: values.length, k: 1, p: P0 };
    const h = histActors({ box: BOX, bins: BINS, values, model, top: densityPeak(values, BINS, model), markers: [{ key: 'srednia', value: 1 / P0, text: `średnia ze wzoru ${fmtInt(1 / P0)}`, row: 0 }] });
    const labels: LabelItem[] = [
      ...h.labels,
      { key: 'tytul', pos: [-10.6, 7, 0], text: s.only ? `${testerow(values.length)} po ${fmtInt(STREAK)} sesjach bez błędu: ile jeszcze` : `${testerow(values.length)}: sesje do pierwszego błędu`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'legenda', pos: [-10.6, 6.3, 0], text: `klocki: dane; obrys: ten sam wzór co na starcie, dla ${fmtInt(values.length)} testerów`, style: 'muted', anchor: 'left' },
    ];
    return scene(h.actors, labels, s.only ? `liczba sesji do pierwszego błędu, licząc od sesji ${fmtInt(STREAK + 1)}` : 'liczba sesji do pierwszego błędu', s.only ? 'Klocki: ile jeszcze czekali ci, którzy przeszli długą serię bez błędu. Obrys: czekanie od zera.' : 'Klocki: wszyscy testerzy. Obrys: wzór.');
  },
  readouts(s): Readout[] {
    const values = streakValues(s);
    const m = values.length > 0 ? mean(values) : 0;
    const left = Array.from(s.all).filter((v) => v > STREAK).length;
    return [
      { label: `przeszło ${sesjiGen(STREAK)} bez błędu`, text: `${fmtInt(left)} z ${fmtInt(T2_TESTERS)} (${fmtPct(left / T2_TESTERS, 1)})` },
      { label: s.only ? 'średnio jeszcze — w tym losowaniu' : 'średnia — w tym losowaniu', text: fmtFixed(m, 1), value: round(m, 1), strong: true },
      { label: 'średnia ze wzoru (1 / p)', text: fmtFixed(1 / P0, 1), value: 1 / P0, tag: 'srednia' },
    ];
  },
  formulas(): LiveFormula[] {
    return [
      {
        result: term(`oczekiwana liczba testerów po ${fmtInt(STREAK)} sesjach bez błędu`, T2_TESTERS * SURVIVE, fmtNum(round(T2_TESTERS * SURVIVE, 1), 1)),
        expr: [term('liczba testerów', T2_TESTERS, fmtInt(T2_TESTERS)), '×', term(`szansa, że ${sesji(STREAK)} minie bez błędu (${fmtNum(1 - P0)} do potęgi ${fmtInt(STREAK)})`, SURVIVE, fmtFixed(SURVIVE, 4))],
        note: 'Od ich wyników odejmujemy serię bez błędu: zostaje czekanie od teraz.',
      },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const OK = cdfTrials(1, P0, PLAN);
const Q90_1 = quantileTrials(1, P0, Q90);

export const traps: Trap[] = [
  {
    id: 'srednio-wystarczy',
    title: `Średnio ${fmtInt(PLAN)}, więc ${fmtInt(PLAN)} wystarczy`,
    claim: `„Błąd wychodzi średnio co ${sesjiGen(PLAN)}, więc daję testerowi ${sesjiGen(PLAN)} i błąd się pokaże.”`,
    body: `Rozkład czekania ma długi ogon w prawo: większość testerów kończy wcześnie, a nieliczni czekają po kilkadziesiąt sesji i podnoszą średnią. W ${fmtInt(PLAN)} sesjach błąd pojawia się tylko u ${fmtPct(OK)} testerów (${enoughText(P0, PLAN)}), więc mniej więcej co trzeci plan się nie domknie.\n\nDo planu potrzebny jest percentyl, nie średnia: ${fmtPct(Q90)} testerów znajdzie błąd w ${fmtInt(Q90_1)} sesjach. Ile powtórzeń zaplanować przy innych celach, liczy lekcja 5.20.`,
    watch: `Przesuwaj suwak budżetu i patrz na odczyt „nie wystarczyło — ze wzoru”. Znajdź najmniejszy budżet, przy którym spada poniżej ${fmtPct(1 - Q90)}: to ${fmtInt(Q90 * 100)}. percentyl z kroku ${fmtInt(stepNo('srednia'))}.`,
    demo: budgetDemo,
    fix: { lessonId: '1.2', text: 'Mediana i percentyle: plan na percentyl' },
  },
  {
    id: 'seria-bez-bledu',
    title: 'Po długiej serii bez błędu',
    claim: `„Tester przeszedł już ${sesjiGen(STREAK)} bez błędu — teraz błąd musi zaraz wyjść.”`,
    body: `Sesje są niezależne: maszyna nie wie, ile sesji już minęło. Szansa błędu w następnej sesji to dalej ${fmtPct(P0)}. Testerzy, którzy przeszli ${sesjiGen(STREAK)} bez błędu, czekają dalej średnio tyle samo co na starcie — ${sesjiGen(PLAN)}. To [[złudzenie gracza]] z lekcji 2.1 w wersji „czekania”.\n\nDługa seria bez błędu nie przybliża błędu. Jeśli coś mówi, to najwyżej tyle, że prawdziwa szansa błędu może być mniejsza, niż zakładasz.`,
    watch: `Włącz przełącznik. Histogram „ile jeszcze” układa się wzdłuż tego samego obrysu co na starcie: słupki maleją w prawo tak samo powoli (sąsiednie bywają w danych zamienione), a średnia z danych leży w pobliżu ${fmtInt(PLAN)}, a nie bliżej zera.`,
    demo: streakDemo,
    fix: { lessonId: '3.10', text: 'Rozkład wykładniczy: tam ta własność dostanie nazwę' },
  },
];
