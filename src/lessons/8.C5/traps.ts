/**
 * Lekcja 8.C5 — pułapki: (1) „dwa odsetki, więc test dwóch odsetków”, (2) „policzę po sesjach, będzie więcej danych”.
 * Liczby w tekstach liczone z tych samych funkcji co pokazy.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, LabelItem, Readout, Trap } from '../../engine/types';
import {
  LESSON_CELLS, N_PLAYERS, OVERLAP_VALUES, SESSIONS_DEFAULT, SESSION_VALUES,
  changeOf, changes, exactP, expectedOverlap, groupsNumbers, replicated, total, withOverlap, yesAfter, yesBefore, type Cells,
} from './model';
import { changeStack, marginBars, pEq, pShow, pWord } from './scene';

const X0 = -10.3;
const X1 = 10.3;
const pairP = (t: Cells): number => exactP(t.gone, t.fresh);
const verdict = (pPairs: number, pGroups: number): string =>
  pPairs < 0.77 * pGroups ? 'test dwóch odsetków jest zbyt ostrożny: widzi mniej, niż jest' : pPairs > 1.3 * pGroups ? 'test dwóch odsetków jest zbyt pochopny: widzi więcej, niż jest' : 'oba testy dają podobne p';

// ───────────────────────────── pułapka 1: dwa odsetki ─────────────────────────────

interface OverlapState {
  both: number;
  t: Cells;
}

const BOTH_NOW = LESSON_CELLS.both;
const BOTH_NONE = OVERLAP_VALUES[0];
const BOTH_MAX = OVERLAP_VALUES[OVERLAP_VALUES.length - 1];
const GROUPS_P = groupsNumbers(LESSON_CELLS).p;
const EXPECT = expectedOverlap();
const nearExpect = OVERLAP_VALUES.reduce((best, v) => (Math.abs(v - EXPECT) < Math.abs(best - EXPECT) ? v : best), OVERLAP_VALUES[0]);

const overlapDemo: Demo<OverlapState> = {
  intro: `Brzegi tabeli są stałe (${fmtInt(yesBefore(LESSON_CELLS))} graczy z awarią przed i ${fmtInt(yesAfter(LESSON_CELLS))} po, z ${fmtInt(N_PLAYERS)}). Suwak mówi, ilu z nich miało awarię w obu tygodniach; reszta tabeli dopasowuje się do brzegów.`,
  params: [{ id: 'obie', label: 'gracze z awarią w obu tygodniach', kind: 'slider', default: BOTH_NOW, values: OVERLAP_VALUES, format: (v) => fmtInt(v) }],
  init: (env) => {
    const both = Number(env.params.obie);
    return { both, t: withOverlap(both) };
  },
  view: (s) => {
    const pp = pairP(s.t);
    const pg = groupsNumbers(s.t).p;
    const labels: LabelItem[] = [
      { key: 'pairs', pos: [X0, -0.7, 0], text: `test dla par (McNemar): ${pEq(pp)}`, style: 'value', color: 'accent', anchor: 'left' },
      { key: 'groups', pos: [X0, -1.7, 0], text: `test dwóch odsetków (zły tu): p = ${fmtP(pg)}`, style: 'value', color: 'muted', anchor: 'left' },
      { key: 'verdict', pos: [X0, -2.9, 0], text: verdict(pp, pg), style: 'normal', anchor: 'left' },
    ];
    return {
      camera: flatCamera(22, 12, [0, 0, 0]),
      actors: [...marginBars('p1m', X0, X1, 5.3, s.t), ...changeStack('p1s', X0, X1, 2.2, s.t.gone, s.t.fresh), { kind: 'labels', id: 'p1-opis', items: labels }],
      caption: 'Góra: odsetki przed i po (stałe). Środek: ilu graczy zmieniło stan. Dół: wartość p obu testów.',
    };
  },
  readouts: (s): Readout[] => {
    const pg = groupsNumbers(s.t).p;
    return [
      { label: 'awaria w obu tygodniach', text: fmtInt(s.t.both), value: s.t.both },
      { label: 'tak → nie', text: fmtInt(s.t.gone), value: s.t.gone, tag: 'zmiana' },
      { label: 'nie → tak', text: fmtInt(s.t.fresh), value: s.t.fresh, tag: 'zmiana' },
      { label: 'wartość p McNemara (dokładnie)', text: pShow(pairP(s.t)), value: pairP(s.t), strong: true },
      { label: 'wartość p testu dwóch odsetków', text: fmtP(pg), value: pg },
      { label: 'ocena testu dwóch odsetków', text: verdict(pairP(s.t), pg) },
    ];
  },
};

// ───────────────────────────── pułapka 2: sesje zamiast graczy ─────────────────────────────

interface SessionState {
  bySessions: boolean;
  k: number;
  t: Cells;
}

const sessionsTable = (bySessions: boolean, k: number): Cells => (bySessions ? replicated(LESSON_CELLS, k) : LESSON_CELLS);
const half = (t: Cells): number => 100 * (changeOf(t).upper - changeOf(t).delta);
const K_NOW = SESSIONS_DEFAULT;

const sessionDemo: Demo<SessionState> = {
  intro: `Każdy z ${fmtInt(N_PLAYERS)} graczy ma tyle sesji, ile ustawisz suwakiem „sesji na gracza”, i w skrajnym przypadku każda sesja gracza daje ten sam wynik. Przełącznik „licz po sesjach” zamienia jednostkę testu z gracza na sesję.`,
  params: [
    { id: 'sesje', label: 'licz po sesjach', kind: 'toggle', default: false },
    { id: 'k', label: 'sesji na gracza', kind: 'slider', default: K_NOW, values: SESSION_VALUES, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const bySessions = env.params.sesje === true;
    const k = Number(env.params.k);
    return { bySessions, k, t: sessionsTable(bySessions, k) };
  },
  view: (s) => {
    const n = total(s.t);
    const labels: LabelItem[] = [
      { key: 'unit', pos: [X0, 4.6, 0], text: s.bySessions ? `liczone: ${fmtInt(n)} sesji` : `liczone: ${fmtInt(n)} graczy`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'truth', pos: [X0, 3.8, 0], text: `niezależnych jednostek naprawdę: ${fmtInt(total(LESSON_CELLS))} graczy`, style: 'muted', anchor: 'left', keepLit: true },
      { key: 'p', pos: [X0, -0.7, 0], text: `test McNemara: ${pEq(pairP(s.t))}`, style: 'value', color: 'accent', anchor: 'left' },
      { key: 'iv', pos: [X0, -1.7, 0], text: `przedział zmiany: ${fmtSigned(100 * changeOf(s.t).delta, 1)} ± ${fmtFixed(half(s.t), 1)} pkt`, style: 'value', anchor: 'left' },
    ];
    return {
      camera: flatCamera(22, 12, [0, 0, 0]),
      actors: [...changeStack('p2s', X0, X1, 1.6, s.t.gone, s.t.fresh), { kind: 'labels', id: 'p2-opis', items: labels }],
      caption: 'Udział zmian w obie strony się nie zmienia; zmienia się tylko liczba „jednostek” i przez to p.',
    };
  },
  readouts: (s): Readout[] => [
    { label: 'jednostek w teście', text: fmtInt(total(s.t)), value: total(s.t) },
    { label: 'pary niezgodne', text: fmtInt(changes(s.t)), value: changes(s.t) },
    { label: 'wartość p McNemara (dokładnie)', text: pShow(pairP(s.t)), value: pairP(s.t), strong: true },
    { label: 'zmiana odsetka z przedziałem', text: `${fmtSigned(100 * changeOf(s.t).delta, 1)} ± ${fmtFixed(half(s.t), 1)} pkt`, value: changeOf(s.t).delta, tag: 'przedzial' },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.C5-t1',
    title: 'Dwa odsetki, więc test dwóch odsetków',
    claim: `„${fmtPct(yesBefore(LESSON_CELLS) / N_PLAYERS)} kontra ${fmtPct(yesAfter(LESSON_CELLS) / N_PLAYERS)}: to dwa odsetki, więc biorę test dwóch odsetków z 8.B10.”`,
    body: `Test dwóch odsetków zakłada dwie osobne grupy graczy. Tu gracze są ci sami, a ich skłonność do awarii łączy oba tygodnie. Brzegi tabeli (${fmtInt(yesBefore(LESSON_CELLS))} i ${fmtInt(yesAfter(LESSON_CELLS))} z ${fmtInt(N_PLAYERS)}) niczego o tym nie mówią, więc test grup daje zawsze to samo p = ${fmtP(GROUPS_P)}. Test McNemara patrzy na pola tabeli: przy tych samych brzegach liczba graczy z awarią w obu tygodniach wyznacza, ilu graczy zmieniło stan w każdą stronę, a test liczy tylko te zmiany. Przy ${fmtInt(BOTH_NOW)} takich graczach (nasze dane) p = ${pWord(pairP(withOverlap(BOTH_NOW)))}: test grup jest zbyt ostrożny, bo ten sam gracz jest podobny do siebie w obu tygodniach. Gdyby awarie przechodziły z gracza na gracza (${fmtInt(BOTH_NONE)} graczy z awarią w obu tygodniach), p McNemara wynosiłoby ${pWord(pairP(withOverlap(BOTH_NONE)))}, a test grup dalej pokazywałby ${fmtP(GROUPS_P)}: byłby zbyt pochopny. Gdy tygodnie są niezależne, awarię w obu tygodniach ma średnio ${fmtInt(yesBefore(LESSON_CELLS))} × ${fmtInt(yesAfter(LESSON_CELLS))} / ${fmtInt(N_PLAYERS)} = ${fmtFixed(EXPECT, 2)} graczy, a oba testy dają podobne p (przy ${fmtInt(nearExpect)} takich graczach: ${pWord(pairP(withOverlap(nearExpect)))} i ${fmtP(GROUPS_P)}). Błędny test może się mylić w obie strony, a odsetki ${fmtPct(yesBefore(LESSON_CELLS) / N_PLAYERS)} i ${fmtPct(yesAfter(LESSON_CELLS) / N_PLAYERS)} tego nie zdradzają.`,
    watch: `Przesuwaj suwak „gracze z awarią w obu tygodniach”: p testu dwóch odsetków stoi w miejscu (${fmtP(GROUPS_P)}), a p McNemara spada od ${pWord(pairP(withOverlap(BOTH_NONE)))} przy ${fmtInt(BOTH_NONE)} do ${pWord(pairP(withOverlap(BOTH_NOW)))} przy ${fmtInt(BOTH_NOW)} i ${pWord(pairP(withOverlap(BOTH_MAX)))} przy ${fmtInt(BOTH_MAX)}.`,
    demo: overlapDemo,
    fix: { lessonId: '8.C0', text: 'Dane sparowane: dlaczego pary wymagają innych testów niż grupy.' },
  },
  {
    id: '8.C5-t2',
    title: 'Policzę po sesjach, będzie więcej danych',
    claim: `„${fmtInt(N_PLAYERS)} graczy to mało, ale każdy ma po kilka sesji przed i po. Policzę po sesjach, to p wyjdzie mniejsze i pewniejsze.”`,
    body: `Jednostką tego porównania jest gracz, bo to on ma stałą skłonność do awarii. Kolejne sesje tego samego gracza powtarzają tę samą informację, nie są niezależnymi parami. Tu skrajny przypadek: każda sesja gracza daje ten sam wynik. Policzone po ${fmtInt(K_NOW)} sesjach na gracza, zmian jest ${fmtInt(K_NOW)} razy więcej (${fmtInt(changes(LESSON_CELLS))} → ${fmtInt(changes(sessionsTable(true, K_NOW)))}), a p spada z ${pWord(pairP(LESSON_CELLS))} do ${pWord(pairP(sessionsTable(true, K_NOW)))} bez jednej nowej informacji. Przedział zmiany zwęża się z ± ${fmtFixed(half(LESSON_CELLS), 1)} do ± ${fmtFixed(half(sessionsTable(true, K_NOW)), 1)} pkt, choć wiemy o tych samych ${fmtInt(N_PLAYERS)} graczach. Przy słabszej zależności sesji skutek jest mniejszy, ale kierunek ten sam: fałszywa pewność. Gdy trzeba użyć wszystkich sesji, potrzebny jest model, który zna gracza jako grupę (zob. 9.11).`,
    watch: `Włącz przełącznik „licz po sesjach” i przesuwaj suwak „sesji na gracza”: udział zmian w obie strony stoi w miejscu, a p spada z ${pWord(pairP(LESSON_CELLS))} do ${pWord(pairP(sessionsTable(true, SESSION_VALUES[SESSION_VALUES.length - 1])))}.`,
    demo: sessionDemo,
    fix: { lessonId: '12.1', text: 'Pseudoreplikacja: sesje jednego gracza to nie niezależne obserwacje.' },
  },
];
