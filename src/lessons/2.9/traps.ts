/**
 * Lekcja 2.9 — pułapki („kiedy to kłamie”), każda z pokazem na płaskiej belce (rzut prostokątny):
 *   1. wartość oczekiwana to typowa sesja — znacznik najczęstszej wartości obok punktu równowagi,
 *   2. średnia z możliwych wartości — przełącznik „równe masy”,
 *   3. rzadka skrajność się nie liczy — odrzucenie serii, słupki wkładów i dzienny plan pojemności.
 * Wszystkie liczby z tabeli szans lekcji (stałe w model.ts), bez losowania.
 */
import { fmtInt, fmtList, fmtPct, fmtSigned, fmtFixed } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { DAY_SESSIONS, EXTREME_INDEX, TABLE, VALUES, contributions, dailyPlan, equalMasses, expected, modeValues, plainMean, tiltDeg, withoutIndex, type Table } from './model';
import { FLAT, beamScene, bledow, ev, evBledu, evLabel, expectedFormula, massSize, modeLabel, pose, pr, probLabels, term, xOf } from './scene';

const AXIS = VALUES[VALUES.length - 1];
const X3 = VALUES[EXTREME_INDEX];
const E = expected(TABLE);
const DROP = withoutIndex(TABLE, EXTREME_INDEX);
const E_DROP = expected(DROP);
const EQUAL = equalMasses(TABLE);
const MODE = modeValues(TABLE)[0];
const MODE_P = TABLE.probs[TABLE.values.indexOf(MODE)];
const C = contributions(TABLE);
const PLAN = dailyPlan(TABLE);
const PLAN_DROP = dailyPlan(DROP);

const flag = (v: unknown): boolean => v === true;

interface TableState {
  table: Table;
  on: boolean;
}

/** Belka z masami, podpora w równowadze; masy, które zniknęły z tabeli, nie są rysowane. */
function trapScene(t: Table, caption: string, opts: { mode?: boolean; contrib?: boolean } = {}): SceneSpec {
  const e = expected(t);
  const labels: LabelItem[] = [...probLabels(t, e, 0, AXIS), evLabel(xOf(e, AXIS), `wartość oczekiwana: ${ev(e)}`)];
  if (opts.mode) {
    const v = modeValues(t)[0];
    const p = t.probs[t.values.indexOf(v)];
    labels.push(modeLabel(pose(e, tiltDeg(t, e), AXIS), v, AXIS, massSize(p, AXIS)[1], p));
  }
  return beamScene({
    table: t,
    axisMax: AXIS,
    support: e,
    masses: true,
    contrib: opts.contrib,
    massInfo: (k) => `${bledow(t.values[k])} w sesji: szansa ${pr(t.probs[k])}`,
    axisTitle: 'liczba błędów w sesji',
    supportInfo: `podpora w punkcie ${ev(e)}`,
    labels,
    camera: FLAT,
    caption,
  });
}

// ───────────────────────────── 1. wartość oczekiwana to typowa sesja ─────────────────────────────

const typicalDemo: Demo<TableState> = {
  params: [{ id: 'bez-serii', label: `Usuń stos przy ${fmtInt(X3)}`, kind: 'toggle', default: false }],
  intro: 'Dwa podpisy na jednej belce: najczęstsza wartość nad lewym blokiem i wartość oczekiwana pod podporą. Usuń stos z seriami i zobacz, który z nich się rusza.',
  init: (env) => {
    const on = flag(env.params['bez-serii']);
    return { on, table: on ? DROP : TABLE };
  },
  view: (s) =>
    trapScene(s.table, s.on ? `Bez sesji z serią: pozostałe szanse podzielone przez ${pr(1 - TABLE.probs[EXTREME_INDEX])}, żeby znów dawały 1. Podpora pojechała w lewo, najczęstsza wartość stoi w miejscu.` : 'Cała tabela szans. Najczęstsza wartość i wartość oczekiwana stoją w różnych miejscach belki.', { mode: true }),
  readouts: (s): Readout[] => [
    { label: 'wartość oczekiwana', text: ev(expected(s.table)), value: expected(s.table), tag: 'podpora', strong: true },
    { label: 'najczęstsza wartość', text: fmtInt(modeValues(s.table)[0]), value: modeValues(s.table)[0], tag: 'najczestsza' },
  ],
  formulas: (s): LiveFormula[] => [expectedFormula(s.table)],
};

// ───────────────────────────── 2. średnia z możliwych wartości ─────────────────────────────

const equalDemo: Demo<TableState> = {
  params: [{ id: 'rowne', label: 'Równe masy', kind: 'toggle', default: false }],
  intro: `Przełącznik daje każdej wartości tę samą masę ${pr(EQUAL.probs[0])} — tak liczy średnia z samych wartości.`,
  init: (env) => {
    const on = flag(env.params.rowne);
    return { on, table: on ? EQUAL : TABLE };
  },
  view: (s) => trapScene(s.table, s.on ? `Każdy blok waży ${pr(EQUAL.probs[0])}: podpora stoi w środku samych wartości.` : 'Prawdziwe masy: wysokość bloku to szansa danej liczby błędów.'),
  readouts: (s): Readout[] => [{ label: s.on ? 'punkt równowagi przy równych masach' : 'wartość oczekiwana', text: ev(expected(s.table)), value: expected(s.table), tag: 'podpora', strong: true }],
  formulas: (s): LiveFormula[] => [expectedFormula(s.table, s.on ? 'punkt równowagi przy równych masach' : 'wartość oczekiwana')],
};

// ───────────────────────────── 3. rzadka skrajność się nie liczy ─────────────────────────────

const rareDemo: Demo<TableState> = {
  params: [{ id: 'odrzuc', label: `Odrzuć sesje z serią (${fmtPct(TABLE.probs[EXTREME_INDEX])})`, kind: 'toggle', default: false }],
  intro: 'Słupki przed belką to wkłady: wartość × szansa. Odrzuć sesje z serią i porównaj wartość oczekiwaną oraz dzienny plan pojemności.',
  init: (env) => {
    const on = flag(env.params.odrzuc);
    return { on, table: on ? DROP : TABLE };
  },
  view: (s) =>
    trapScene(s.table, s.on ? 'Bez sesji z serią znika cały słupek wkładu przy serii, a podpora jedzie w lewo.' : `Trzy niezerowe wkłady mają tę samą wysokość: seria w ${fmtPct(TABLE.probs[EXTREME_INDEX])} sesji wnosi tyle samo co pozostałe.`, { contrib: true }),
  readouts: (s): Readout[] => {
    const e = expected(s.table);
    const plan = dailyPlan(s.table);
    return [
      { label: 'wartość oczekiwana', text: ev(e), value: e, tag: 'podpora', strong: true },
      { label: `oczekiwane błędy dziennie (${fmtInt(DAY_SESSIONS)} sesji)`, text: fmtInt(plan), value: Math.round(plan) },
      { label: 'zmiana względem pełnej tabeli', text: fmtPct(e / E - 1) === fmtPct(0) ? fmtPct(0) : `${fmtSigned((e / E - 1) * 100, 0)}%` },
    ];
  },
  formulas: (s): LiveFormula[] => {
    const e = expected(s.table);
    return [
      expectedFormula(s.table),
      {
        result: term('oczekiwane błędy dziennie', dailyPlan(s.table), fmtInt(dailyPlan(s.table))),
        expr: [term('sesje dziennie', DAY_SESSIONS, fmtInt(DAY_SESSIONS)), '×', term('wartość oczekiwana', e, fmtFixed(e, Math.round(DAY_SESSIONS * Number(e.toFixed(2))) === Math.round(DAY_SESSIONS * e) ? 2 : 4), 'podpora')],
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'typowa-sesja',
    title: 'Wartość oczekiwana to typowa sesja',
    claim: `„Średnio ${evBledu(E)}, więc typowa sesja ma prawie jeden błąd.”`,
    body: `${fmtPct(MODE_P)} sesji nie ma żadnego błędu — najczęstsza wartość to ${fmtInt(MODE)}. Wartość oczekiwana ${ev(E)} wychodzi z sumy: wkłady ${C.map((x) => ev(x)).join('; ')} dodają się do ${ev(E)}, a ${fmtPct(C[EXTREME_INDEX] / E)} z tego daje ${fmtPct(TABLE.probs[EXTREME_INDEX])} sesji z serią. Wartość oczekiwana mówi, ile błędów przypada na sesję w sumie wielu sesji, a nie jak wygląda pojedyncza sesja. Gdy usuniesz serie, wartość oczekiwana spada do ${ev(E_DROP)}, a najczęstsza wartość się nie zmienia — opisują coś innego.`,
    watch: `Przełącz „usuń stos przy ${fmtInt(X3)}” i patrz na dwa podpisy: wartość oczekiwana jedzie w lewo, najczęstsza wartość stoi w miejscu.`,
    demo: typicalDemo,
    fix: { lessonId: '1.3', text: 'Średnia, mediana i najczęstsza wartość: którą podać jako „typową sesję”' },
  },
  {
    id: 'srednia-z-wartosci',
    title: 'Średnia z możliwych wartości',
    claim: `„Wartości są ${fmtList(VALUES.map((v) => fmtInt(v)))}, więc średnio (${VALUES.map((v) => fmtInt(v)).join(' + ')}) / ${fmtInt(VALUES.length)} = ${ev(plainMean(VALUES))}.”`,
    body: `Taki rachunek daje każdej wartości tę samą masę ${pr(EQUAL.probs[0])}, a szanse są różne: ${fmtList(TABLE.values.map((v, k) => `${pr(TABLE.probs[k])} przy ${fmtInt(v)}`))}. Na belce równe masy przesuwają podporę do ${ev(expected(EQUAL))}, prawdziwe — do ${ev(E)}. Każdą wartość trzeba pomnożyć przez jej szansę: wartość oczekiwana to średnia ważona (weighted mean), w której wagami są szanse.`,
    watch: 'Włącz „równe masy”: bloki wyrównują się, podpora skacze w prawo. Wyłącz — wraca.',
    demo: equalDemo,
    fix: { lessonId: '1.13', text: 'Średnia ważona: gdy grupy mają różny udział' },
  },
  {
    id: 'rzadka-skrajnosc',
    title: 'Rzadka skrajność się nie liczy',
    claim: `„Sesje z serią ${bledow(X3)} to tylko ${fmtPct(TABLE.probs[EXTREME_INDEX])} — odrzucę je jako odstające.”`,
    body: `Te ${fmtPct(TABLE.probs[EXTREME_INDEX])} sesji daje wkład ${fmtInt(X3)} × ${pr(TABLE.probs[EXTREME_INDEX])} = ${ev(C[EXTREME_INDEX])}, czyli ${fmtPct(C[EXTREME_INDEX] / E)} wartości oczekiwanej. Bez nich wychodzi ${ev(E_DROP)} zamiast ${ev(E)} (${fmtSigned((E_DROP / E - 1) * 100, 0)}%, a nie ${fmtSigned(-(C[EXTREME_INDEX] / E) * 100, 0)}%, bo po odrzuceniu pozostałe szanse dzielimy przez ${pr(1 - TABLE.probs[EXTREME_INDEX])}, żeby znów dawały 1), a plan pojemności spada z ${fmtInt(PLAN)} do ${fmtInt(PLAN_DROP)} błędów dziennie. Seria to prawdziwe zachowanie systemu przy awarii modułu sieci, a nie błąd pomiaru. Odrzucić wolno tylko to, co nie powinno było trafić do danych.`,
    watch: 'Przełącz „odrzuć sesje z serią” i patrz na słupki wkładów przed belką oraz na odczyt dziennej liczby błędów.',
    demo: rareDemo,
    fix: { lessonId: '1.6', text: 'Wartości odstające: usunąć czy zostawić' },
  },
];
