/**
 * 14.7 Analiza kohort. Kroki na stałej tabeli (bez losowania): 10 kohort po 2 000 graczy, dziś = dzień 10,
 * kohorta 4 słabsza (× 0,75), dzień kalendarza 8 zły (× 0,5). Ziarno zmienia tylko piaskownicę.
 */
import { ease, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtNum } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean } from '../../stats/describe';
import {
  BAD_DAY, BASE_CURVE, COHORT_SIZE, type ColumnGuess, DEFAULT_SEED_X, type ExamplePlayer, MAX_AGE, TODAY, WEAK_COHORT,
  calendarDays, cellIndex, columnVerdict, dayEffect, diagonalCells, pickPlayer, rowEffect, rowIndices, stepGrid, stepNo,
} from './model';
import { type Chart, type Frame, cellKey, indexChart, retentionChart, tableScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; player: ExamplePlayer | null }

const G = stepGrid();
const COHORTS = G.world.cohorts;
const R = (c: number, d: number): number => G.retention[c - 1][d];
const A = (c: number, d: number): number => G.active[c - 1][d];
export const retNum = (r: number): string => fmtNum(r * 100, 2);
const pct = (r: number): string => `${retNum(r)}%`;
export const idxNum = (v: number): string => fmtNum(v, 3);
/** Kohorta, której d1 wypada w złym dniu. */
export const LATE_COHORT = BAD_DAY - 1;
const lastAge = (c: number): number => Math.min(MAX_AGE, TODAY - c);
const ages = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const DIAG = diagonalCells(G, BAD_DAY);
const ROW_W = ages(1, lastAge(WEAK_COHORT));
const keysOf = (cells: Array<{ cohort: number; age: number }>): Set<string> => new Set(cells.map((x) => cellKey(x.cohort, x.age)));
const ROW_W_CELLS = ROW_W.map((age) => ({ cohort: WEAK_COHORT, age }));
const ORANGE_COL = keysOf([{ cohort: WEAK_COHORT, age: 1 }, { cohort: LATE_COHORT, age: 1 }]);
const ORANGE_ROW = keysOf([...ROW_W_CELLS, { cohort: LATE_COHORT, age: 1 }]);
const ORANGE_ALL = keysOf([...ROW_W_CELLS, ...DIAG]);
const ratio = (c: number, d: number): number => cellIndex(G, c, d);
const ROW_W_PURE = ROW_W.filter((d) => WEAK_COHORT + d !== BAD_DAY);
const DIAG_PURE = DIAG.filter((x) => x.cohort !== WEAK_COHORT);
const BOTH_AGE = BAD_DAY - WEAK_COHORT;
const ROW_FACTOR = ratio(WEAK_COHORT, ROW_W_PURE[0]);
const DAY_FACTOR = ratio(DIAG_PURE[0].cohort, DIAG_PURE[0].age);

const rowFrame = (c: number): Frame => ({ c0: c, c1: c, d0: 0, d1: lastAge(c) });
const FRAMES: Record<number, Frame | null> = {
  1: { c0: WEAK_COHORT, c1: WEAK_COHORT, d0: 1, d1: 1 }, 2: rowFrame(LATE_COHORT), 3: rowFrame(1),
  4: { c0: 1, c1: TODAY - 1, d0: 1, d1: 1 }, 5: rowFrame(WEAK_COHORT), 6: null, 7: { c0: WEAK_COHORT, c1: WEAK_COHORT, d0: BOTH_AGE, d1: BOTH_AGE }, 8: rowFrame(LATE_COHORT),
};
const ORANGE: Record<number, Set<string>> = { 4: ORANGE_COL, 5: ORANGE_ROW, 6: ORANGE_ALL, 7: ORANGE_ALL, 8: ORANGE_ALL };

const basePts = (to = MAX_AGE): Array<[number, number]> => ages(1, to).map((d) => [d, BASE_CURVE[d]]);
const rowPts = (c: number): Array<[number, number]> => ages(1, lastAge(c)).map((d) => [d, R(c, d)]);
const BASE_LINE = { key: 'zwykla', pts: basePts(), color: 'neutral' as const, dashed: true };
const BASE_LEGEND = { text: 'zwykła krzywa', color: 'neutral' as const };

const ROW_EFFECTS: Array<[number, number]> = ages(1, COHORTS).map((c) => [c, rowEffect(G, c)] as [number, number]).filter(([, v]) => Number.isFinite(v));
const DAY_EFFECTS: Array<[number, number]> = calendarDays(G).map((d) => [d, dayEffect(G, d)]);

const CHARTS: Record<number, Chart> = {
  3: retentionChart([{ key: 'glowna', pts: rowPts(1), color: 'blue' }, BASE_LINE], [{ text: 'kohorta 1', color: 'blue' }, BASE_LEGEND]),
  4: retentionChart([
    { key: 'glowna', pts: ages(1, TODAY - 1).map((c) => [c, R(c, 1)]), color: 'blue' },
    { key: 'zwykla', pts: [[1, BASE_CURVE[1]], [TODAY - 1, BASE_CURVE[1]]], color: 'neutral', dashed: true },
  ], [{ text: 'kolumna d1', color: 'blue' }, { text: 'zwykle w d1', color: 'neutral' }], 'dzień startu', [1, TODAY - 1]),
  5: retentionChart([{ key: 'glowna', pts: rowPts(WEAK_COHORT), color: 'orange' }, BASE_LINE], [{ text: `kohorta ${WEAK_COHORT}`, color: 'orange' }, BASE_LEGEND]),
  6: retentionChart([{ key: 'glowna', pts: [...DIAG].sort((a, b) => a.age - b.age).map((x) => [x.age, R(x.cohort, x.age)]), color: 'orange' }, BASE_LINE],
    [{ text: `dzień kalendarza ${BAD_DAY}`, color: 'orange' }, BASE_LEGEND]),
  7: indexChart(ROW_EFFECTS, DAY_EFFECTS, COHORTS, 1.2),
  8: retentionChart([{ key: 'glowna', pts: rowPts(WEAK_COHORT), color: 'orange' }, { key: 'druga', pts: rowPts(LATE_COHORT), color: 'blue' }, BASE_LINE],
    [{ text: `kohorta ${WEAK_COHORT}`, color: 'orange' }, { text: `kohorta ${LATE_COHORT}`, color: 'blue' }, BASE_LEGEND]),
};

const CAPTIONS: Record<number, string> = {
  0: 'Pusta tabela: wiersz = dzień startu kohorty, kolumna = dzień od startu.',
  1: 'Niebieski tym mocniejszy, im wyższa retencja. Ramka: komórka z przykładu.',
  2: 'Pytajniki to komórki z przyszłości: ich dzień kalendarza jeszcze nie nadszedł.',
  3: 'Ramka: wiersz kohorty 1. Wykres: jej krzywa retencji i zwykła krzywa.',
  4: 'Ramka: kolumna d1. Pomarańczowe: dwa doły z panelu.',
  5: `Ramka: wiersz kohorty ${WEAK_COHORT}. Niżej jest cały wiersz, nie jedna komórka.`,
  6: `Pomarańczowy ukos: komórki dnia kalendarza ${BAD_DAY}.`,
  7: 'Komórki pokazują wskaźnik: retencja / zwykła retencja. Wykres: typowy wskaźnik wiersza i dnia kalendarza.',
  8: `Ramka: wiersz kohorty ${LATE_COHORT} — dół tylko w komórce na ukosie.`,
};

function sceneAt(ph: number, anim?: { lit: number; frameOpacity: number }): SceneSpec {
  let orange = ORANGE[ph];
  if (anim) orange = keysOf([...ROW_W_CELLS, ...DIAG.slice(0, anim.lit)]);
  return tableScene({
    grid: G, mode: ph === 0 ? 'empty' : ph === 7 ? 'index' : 'retention', orange,
    frame: anim ? FRAMES[5] : FRAMES[ph] ?? null, frameOpacity: anim?.frameOpacity, showFuture: ph === 2,
    retText: retNum, idxText: idxNum, chart: CHARTS[ph] ?? null, caption: CAPTIONS[ph],
  });
}

const setup = (_env: Env): State => ({ phase: 0, player: null });
const view = (s: State): SceneSpec => sceneAt(s.phase);

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const ratioFormula = (c: number, d: number): LiveFormula => ({
  result: term(`wskaźnik ${c}/d${d}`, ratio(c, d), idxNum(ratio(c, d)), 'dol'),
  expr: [term(`retencja ${c}/d${d} [%]`, R(c, d) * 100, retNum(R(c, d)), 'retencja'), '/', term(`zwykła retencja d${d} [%]`, BASE_CURVE[d] * 100, retNum(BASE_CURVE[d]))],
});

export const PREDICT_COLUMN = '14.7-p-kolumna';
const GUESS_COMMENT: Record<ColumnGuess, string> = {
  nie: `Dobrze. Kolumna porównuje kohorty w tym samym wieku, ale każda jej komórka przypada na inny dzień kalendarza: ${WEAK_COHORT}/d1 to dzień ${WEAK_COHORT + 1}, a ${LATE_COHORT}/d1 — dzień ${LATE_COHORT + 1}.`,
  obie: `Kusi, bo oba doły stoją w tej samej kolumnie. Ale komórka ${WEAK_COHORT}/d1 to dzień ${WEAK_COHORT + 1}, a ${LATE_COHORT}/d1 — dzień ${LATE_COHORT + 1}. Każdy dół może pochodzić od graczy albo od złego dnia, a kolumna tego nie rozdzieli.`,
  k4: `Trop dobry — wiersz ${WEAK_COHORT} to potwierdzi. Ale z samej kolumny tego nie wiadomo: równie dobrze dzień ${WEAK_COHORT + 1} mógł być zły dla wszystkich.`,
  k7: `Z jednej kolumny tego nie wiadomo. Komórka ${LATE_COHORT}/d1 przypada na dzień ${LATE_COHORT + 1}: trzeba sprawdzić, co tego dnia działo się w innych kohortach.`,
};
const predictColumn: PredictTask = {
  kind: 'predykcja', id: PREDICT_COLUMN, title: 'dwa doły w jednej kolumnie',
  prompt: `Kolumna d1 to liczby z panelu: retencja dnia 1 każdej kohorty. Kohorty ${WEAK_COHORT} i ${LATE_COHORT} mają w niej doły. **Która z nich to gorsi gracze?**`,
  input: { type: 'choice', options: [
    { id: 'k4', text: `kohorta ${WEAK_COHORT}` }, { id: 'k7', text: `kohorta ${LATE_COHORT}` },
    { id: 'obie', text: 'obie' }, { id: 'nie', text: 'nie da się powiedzieć z jednej kolumny' },
  ] },
  hints: ['Zastanów się, co poza wiekiem gracza różni komórki jednej kolumny.', 'Każda komórka kolumny d1 przypada na inny dzień kalendarza: dzień startu + 1.',
    `Komórka ${WEAK_COHORT}/d1 to dzień ${WEAK_COHORT + 1}, a ${LATE_COHORT}/d1 — dzień ${LATE_COHORT + 1}. Dół może być winą graczy albo dnia, a sama kolumna tego nie rozstrzyga.`],
  explanation: 'Kolumna porównuje kohorty w tym samym wieku, ale w różnych dniach kalendarza, więc miesza dwa wyjaśnienia: słabszą kohortę i zły dzień.',
  reveal: (answer) => {
    const g = String(answer) as ColumnGuess;
    return { truthText: 'z jednej kolumny nie da się tego rozstrzygnąć', verdict: columnVerdict(g), comment: GUESS_COMMENT[g] ?? GUESS_COMMENT.obie };
  },
  samples: { correct: 'nie', wrong: 'obie' },
};

function playerText(p: ExamplePlayer | null): string {
  if (!p) return '';
  const cells = fmtList(p.days.map((day) => `${p.cohort}/d${day - p.cohort}`));
  return p.days.length === 1
    ? `Na przykład gracz nr ${fmtInt(p.id)} (wylosowany z listy) zaczął w dniu ${p.cohort} i grał tylko tego dnia, więc liczy się tylko w komórce ${cells}.`
    : `Na przykład gracz nr ${fmtInt(p.id)} (wylosowany z listy) zaczął w dniu ${p.cohort} i grał w dniach ${fmtList(p.days.map((d) => fmtInt(d)))}, więc liczy się w komórkach ${cells}.`;
}

const listRet = (cells: Array<[number, number]>): string => cells.map(([c, d]) => retNum(R(c, d))).join(', ');
const rowMean1 = mean(rowIndices(G, 1));

const steps: Array<Step<State>> = [
  {
    id: 'tabela', title: 'Od listy graczy do tabeli',
    what: (s) => `Każdy gracz ma dzień pierwszej sesji i dni, w których grał. Gracze, którzy zaczęli tego samego dnia, tworzą kohortę (cohort). Grupujemy ich po dniu startu (wiersz) i po dniu od startu (kolumna; d0 to dzień pierwszej sesji). W komórce zapisujemy retencję: odsetek graczy kohorty aktywnych w tym dniu od startu. Tak powstaje [[tabela kohort]] (cohort table).

${playerText(s.player)} Cała kohorta ${WEAK_COHORT} w d1 ma ${fmtInt(A(WEAK_COHORT, 1))} aktywnych z ${fmtInt(COHORT_SIZE)} graczy, więc retencja = ${fmtInt(A(WEAK_COHORT, 1))} / ${fmtInt(COHORT_SIZE)} = ${pct(R(WEAK_COHORT, 1))}.`,
    why: `Jedna tabela pokazuje naraz, kim jest gracz (kohorta, wiersz) i ile dni minęło od jego startu (kolumna). W kroku ${stepNo('trojkat')} zobaczymy, czemu ma kształt trójkąta.`,
    formulas: () => [{
      result: term(`retencja ${WEAK_COHORT}/d1`, R(WEAK_COHORT, 1), pct(R(WEAK_COHORT, 1)), 'retencja'),
      expr: [term('aktywni w d1', A(WEAK_COHORT, 1), fmtInt(A(WEAK_COHORT, 1))), '/', term('gracze kohorty', COHORT_SIZE, fmtInt(COHORT_SIZE))],
    }],
    apply: (s, env) => ({ ...s, phase: 1, player: pickPlayer(env) }),
  },
  {
    id: 'trojkat', title: 'Trójkąt',
    what: `Dziś jest dzień ${TODAY}. Komórkę widać tylko wtedy, gdy jej dzień już minął: dzień startu + dzień od startu ≤ ${TODAY}. Kohorta ${LATE_COHORT} ma więc tylko d0–d${lastAge(LATE_COHORT)} (${LATE_COHORT} + ${lastAge(LATE_COHORT)} = ${LATE_COHORT + lastAge(LATE_COHORT)}), a kohorta ${COHORTS} — tylko d0. Pytajniki to komórki, których jeszcze nie widać.`,
    why: 'Puste komórki to nie zera, tylko przyszłość: młoda kohorta jeszcze nie dojrzała (dojrzałość kohorty z lekcji 12.10). W dalekich kolumnach stoją więc tylko najstarsze kohorty.',
    formulas: () => [{
      result: term(`dzień kalendarza ${LATE_COHORT}/d${lastAge(LATE_COHORT)}`, LATE_COHORT + lastAge(LATE_COHORT), fmtInt(LATE_COHORT + lastAge(LATE_COHORT))),
      expr: [term('dzień startu', LATE_COHORT, fmtInt(LATE_COHORT)), '+', term('dzień od startu', lastAge(LATE_COHORT), fmtInt(lastAge(LATE_COHORT)))],
    }],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'wiersz', title: 'Czytanie po wierszu',
    what: `Ramka obejmuje wiersz kohorty 1: ${ages(0, MAX_AGE - 1).map((d) => retNum(R(1, d))).join(' → ')}% — to historia jednej kohorty, jej krzywa retencji. W d${MAX_AGE} stoi nagle ${pct(R(1, MAX_AGE))}, choć kohorty 2 i 3 mają tam ${pct(R(2, MAX_AGE))}. Wrócimy do tego w kroku ${stepNo('przekatna')}.

W każdej kolumnie najczęściej powtarza się ta sama wartość: ${ages(1, MAX_AGE).map((d) => retNum(BASE_CURVE[d])).join(', ')}%. To zwykła krzywa (przerywana linia na wykresie).`,
    why: 'Tak wygląda zwykłe wygasanie: najwięcej graczy odpada po pierwszym dniu, potem coraz mniej. Z tą krzywą porównujemy resztę tabeli.',
    formulas: () => [{
      result: term('retencja 1/d1', R(1, 1), pct(R(1, 1)), 'retencja'),
      expr: [term('aktywni w d1', A(1, 1), fmtInt(A(1, 1))), '/', term('gracze kohorty', COHORT_SIZE, fmtInt(COHORT_SIZE))],
    }],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'kolumna', title: 'Czytanie po kolumnie', predict: predictColumn,
    what: `Ramka obejmuje kolumnę d1: ${listRet(ages(1, TODAY - 1).map((c) => [c, 1]))}%. Kolumna porównuje kohorty w tym samym wieku: każdą dzień po jej starcie. Ale każda z tych komórek przypada na inny dzień kalendarza: ${WEAK_COHORT}/d1 to dzień ${WEAK_COHORT + 1}, a ${LATE_COHORT}/d1 — dzień ${LATE_COHORT + 1}.`,
    why: `Dół w kolumnie ma dwa możliwe wyjaśnienia: słabszą kohortę albo zły dzień. Kolumna ich nie rozdziela, więc w kroku ${stepNo('kohorta4')} czytamy wiersz, a w kroku ${stepNo('przekatna')} — ukos.`,
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'kohorta4', title: `Wiersz kohorty ${WEAK_COHORT}`,
    what: `Ramka obejmuje wiersz kohorty ${WEAK_COHORT}. Wszystkie jego komórki d1–d${lastAge(WEAK_COHORT)} są niższe od zwykłych. Poza d${BOTH_AGE} każda to ${idxNum(ROW_FACTOR)} × zwykła retencja: ${fmtList(ROW_W_PURE.map((d) => `${retNum(R(WEAK_COHORT, d))} zamiast ${retNum(BASE_CURVE[d])}`))}. Na przykład w d2: ${idxNum(ROW_FACTOR)} × ${retNum(BASE_CURVE[2])} = ${retNum(R(WEAK_COHORT, 2))}. Komórka d${BOTH_AGE} (${pct(R(WEAK_COHORT, BOTH_AGE))}) jest jeszcze niższa — wyjaśni ją krok ${stepNo('przekatna')}. Tak wygląda [[efekt kohorty]] (cohort effect).`,
    why: 'Gorsi gracze są gorsi każdego dnia, więc dół ciągnie się wzdłuż całego wiersza. To pasuje do słów działu pozyskania o kampanii.',
    formulas: () => [{
      result: term(`retencja ${WEAK_COHORT}/d2 [%]`, R(WEAK_COHORT, 2) * 100, retNum(R(WEAK_COHORT, 2)), 'dol'),
      expr: [term(`mnożnik kohorty ${WEAK_COHORT}`, ROW_FACTOR, idxNum(ROW_FACTOR)), '×', term('zwykła retencja d2 [%]', BASE_CURVE[2] * 100, retNum(BASE_CURVE[2]))],
    }],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'przekatna', title: 'Ukos: jeden dzień kalendarza',
    what: `Dzień kalendarza komórki = dzień startu + dzień od startu, na przykład dla ${LATE_COHORT}/d1: ${LATE_COHORT} + 1 = ${LATE_COHORT + 1}. Komórki ${fmtList(DIAG.map((x) => `${x.cohort}/d${x.age}`))} leżą na jednym ukosie — to [[przekątna tabeli kohort]] (cohort diagonal) dnia ${BAD_DAY}. Poza komórką ${WEAK_COHORT}/d${BOTH_AGE} wszystkie są o połowę niższe od zwykłych: ${fmtList(DIAG_PURE.map((x) => `${retNum(R(x.cohort, x.age))} zamiast ${retNum(BASE_CURVE[x.age])}`))}. Komórka ${WEAK_COHORT}/d${BOTH_AGE} ma oba zaburzenia: ${retNum(BASE_CURVE[BOTH_AGE])} × ${idxNum(ROW_FACTOR)} × ${idxNum(DAY_FACTOR)} = ${retNum(R(WEAK_COHORT, BOTH_AGE))}. Tak wygląda [[efekt kalendarza]] (calendar effect).`,
    why: `Zły dzień uderza we wszystkich graczy naraz, niezależnie od ich wieku, więc dół biegnie ukośnie. Dół kohorty ${LATE_COHORT} w d1 leży właśnie na tym ukosie.`,
    formulas: () => [{
      result: term(`dzień kalendarza ${LATE_COHORT}/d1`, LATE_COHORT + 1, fmtInt(LATE_COHORT + 1), 'dol'),
      expr: [term('dzień startu', LATE_COHORT, fmtInt(LATE_COHORT)), '+', term('dzień od startu', 1, '1')],
    }],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: {
      duration: 2.4, lead: `Zapalamy po kolei komórki, w których dzień startu + dzień od startu daje dzień ${BAD_DAY}.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const n = DIAG.length;
        let lit = 0;
        for (let i = 0; i < n; i++) if (phase(t, (i / n) * 0.85, (i / n) * 0.85 + 0.15) > 0.5) lit = i + 1;
        return sceneAt(6, { lit, frameOpacity: 1 - ease(t) });
      },
    },
  },
  {
    id: 'wskazniki', title: 'Rachunek wskaźników',
    what: `Komórki pokazują teraz wskaźnik komórki = retencja komórki / zwykła retencja w tym dniu od startu. 1 znaczy „jak zwykle”, ${idxNum(DAY_FACTOR)} — „o połowę mniej”. Wiersz ${WEAK_COHORT} poza ukosem ma wszędzie ${idxNum(ROW_FACTOR)}, ukos dnia ${BAD_DAY} poza wierszem ${WEAK_COHORT} — wszędzie ${idxNum(DAY_FACTOR)}. Komórka ${WEAK_COHORT}/d${BOTH_AGE}: ${idxNum(ROW_FACTOR)} × ${idxNum(DAY_FACTOR)} = ${idxNum(ratio(WEAK_COHORT, BOTH_AGE))}, więc efekty się mnożą.

Typowy wskaźnik to [[mediana]] komórek: wiersza ${WEAK_COHORT} — ${idxNum(rowEffect(G, WEAK_COHORT))}, dnia ${BAD_DAY} — ${idxNum(dayEffect(G, BAD_DAY))}, pozostałych wierszy i dni — 1. Średnia dałaby kohorcie 1 tylko ${fmtFixed(rowMean1, 2)}, bo jedna jej komórka leży na ukosie; mediana nie słucha jednej odstającej komórki.`,
    why: 'Liczby zastępują oko i pokazują, że oba efekty działają naraz i się mnożą. Na wykresie niebieski dołek jest tylko przy jednej kohorcie, a pomarańczowy — tylko przy jednym dniu kalendarza.',
    formulas: () => [ratioFormula(WEAK_COHORT, 1), ratioFormula(LATE_COHORT, 1), ratioFormula(WEAK_COHORT, BOTH_AGE), {
      result: term(`wskaźnik ${WEAK_COHORT}/d${BOTH_AGE}`, ROW_FACTOR * DAY_FACTOR, idxNum(ROW_FACTOR * DAY_FACTOR), 'dol'),
      expr: [term(`efekt kohorty ${WEAK_COHORT}`, ROW_FACTOR, idxNum(ROW_FACTOR)), '×', term(`efekt dnia ${BAD_DAY}`, DAY_FACTOR, idxNum(DAY_FACTOR))],
    }],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Dół kohorty ${LATE_COHORT} w d1 (${pct(R(LATE_COHORT, 1))}) to dzień ${BAD_DAY}, czyli awaria. Ta sama kohorta w d2 i d3 wraca do normy: ${retNum(R(LATE_COHORT, 2))} i ${pct(R(LATE_COHORT, 3))}. Dół kohorty ${WEAK_COHORT} to gracze z kampanii: niżej w każdym dniu, wskaźnik ${idxNum(ROW_FACTOR)}.

Raport: „kampania z dnia ${WEAK_COHORT} — retencja o ${fmtNum((1 - ROW_FACTOR) * 100, 1)}% niższa we wszystkich dniach; awaria dnia ${BAD_DAY} — połowa aktywności tego dnia we wszystkich kohortach”.`,
    why: `Dwa doły, dwie przyczyny, dwa różne działania: kampanię ocenia dział pozyskania, awarię — administratorzy serwerów. Kto wierzy samej kolumnie d1, obwinia graczy z dnia ${LATE_COHORT}.`,
    formulas: () => [ratioFormula(LATE_COHORT, 2), ratioFormula(WEAK_COHORT, 2)],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.7', title: 'Retencja spadła — przyszli gorsi gracze czy zdarzył się zły dzień?', part: 14, level: 'rdzeń', requires: ['12.10'], defaultSeed: DEFAULT_SEED_X,
  question: `Dziś jest dzień ${TODAY}. Codziennie od dnia 1 dołącza ${fmtInt(COHORT_SIZE)} nowych graczy. Panel „retencja dnia 1” (odsetek graczy aktywnych dzień po pierwszej sesji) pokazuje dwa doły: **${pct(R(WEAK_COHORT, 1))}** u graczy z dnia ${WEAK_COHORT} i **${pct(R(LATE_COHORT, 1))}** u graczy z dnia ${LATE_COHORT}, przy zwykłych ${pct(BASE_CURVE[1])}. Dział pozyskania mówi „kampania z dnia ${WEAK_COHORT} przyprowadziła słabych graczy”, administratorzy wspominają o awarii serwera w dniu ${BAD_DAY}. Który dół jest winą graczy, a który kalendarza?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
