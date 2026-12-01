import { fmtInt, fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, Task } from '../../engine/types';
import { BASE_CURVE, COHORT_SIZE, MAX_AGE, TASK_WORLD, diagonalCells, makeWorld, truthGrid } from './model';
import { SHOCK_PARAMS } from './sandbox';
import { cellKey, tableScene } from './scene';

const pctNum = (r: number): string => fmtNum(r * 100, 2);

// ── Zadanie 1: tabela z dniem 8 jako „dziś”, kohorta 3 słabsza, dzień kalendarza 7 zły ──
const TG = truthGrid(TASK_WORLD);
const T_WEAK = TASK_WORLD.cohortFactor.findIndex((f) => f !== 1) + 1;
const T_BAD = TASK_WORLD.badDay;
const tr = (c: number, d: number): number => TG.retention[c - 1][d];
const T_FACTOR = tr(T_WEAK, 1) / BASE_CURVE[1];
const T_DAY_FACTOR = TASK_WORLD.badFactor;
const T_BOTH = T_BAD - T_WEAK;
const tableLines = Array.from({ length: TASK_WORLD.cohorts }, (_, i) => {
  const c = i + 1, cells: string[] = [];
  for (let d = 0; d <= MAX_AGE; d++) {
    const r = tr(c, d);
    if (!Number.isFinite(r)) break;
    cells.push(d >= 1 && c + d === T_BAD ? `**${pctNum(r)}**` : pctNum(r));
  }
  return `start ${c}: ${cells.join(' · ')}`;
}).join('\n\n');
const LOW_D1 = T_BAD - 1; // kohorta, której d1 wypada w złym dniu

const z1: ChoiceTask = {
  kind: 'wybor', id: '14.7-z1', title: 'Gorsza kohorta czy zły dzień', multiple: true,
  prompt: `Tabela kohort, retencja w % (dziś = dzień ${TASK_WORLD.today}; kolejne liczby to d0, d1, d2, …; pogrubione to podejrzane doły):

${tableLines}

**Co się stało?** Zaznacz wszystkie trafne odpowiedzi.`,
  options: [
    { id: 'kohorta', text: `Kohorta ${T_WEAK} jest słabsza (× ${fmtNum(T_FACTOR, 2)} w każdym dniu).`, correct: true,
      why: `Cały wiersz ${T_WEAK} jest niżej: ${pctNum(tr(T_WEAK, 1))} / ${pctNum(BASE_CURVE[1])} = ${pctNum(tr(T_WEAK, 2))} / ${pctNum(BASE_CURVE[2])} = ${fmtNum(T_FACTOR, 2)}. To efekt kohorty.` },
    { id: 'dzien', text: `W dniu kalendarza ${T_BAD} coś obniżyło aktywność wszystkich o połowę.`, correct: true,
      why: `Wszystkie pogrubione komórki mają dzień startu + dzień od startu = ${T_BAD} i są o połowę niższe, niż wynikałoby z ich wiersza (${T_WEAK}/d${T_BOTH}: ${pctNum(tr(T_WEAK, T_BOTH))} to połowa z ${pctNum(BASE_CURVE[T_BOTH] * T_FACTOR)}, bo kohorta ${T_WEAK} ma i tak × ${fmtNum(T_FACTOR, 2)}). To efekt kalendarza.` },
    { id: 'k-d1', text: `Kohorta ${LOW_D1} jest najsłabsza.`, correct: false,
      why: `Kusi, bo ma najniższą retencję d1 (${pctNum(tr(LOW_D1, 1))}%). Ale ${LOW_D1}/d1 to dzień ${LOW_D1} + 1 = ${LOW_D1 + 1}, a w d2 ta kohorta ma ${pctNum(tr(LOW_D1, 2))}% — wraca do normy.` },
    { id: 'dzien5', text: 'W dniu 5 była awaria.', correct: false,
      why: `Kusi, bo komórka 2/d5 ma tylko ${pctNum(tr(2, 5))}%. Ale 2 + 5 = ${T_BAD}: to ten sam ukos co pozostałe doły. Komórki dnia 5 (1/d4, 2/d3, 3/d2, 4/d1) są zwykłe, poza komórką słabszej kohorty ${T_WEAK}.` },
    { id: 'k1', text: 'Kohorta 1 słabnie pod koniec.', correct: false,
      why: `Kusi, bo 1/d6 ma tylko ${pctNum(tr(1, 6))}%. Ale 1/d7 ma znów ${pctNum(tr(1, 7))}%, a 1 + 6 = ${T_BAD}: to dzień kalendarza, nie zmęczenie kohorty.` },
  ],
  hints: [
    'Policz dzień kalendarza każdej podejrzanej komórki: dzień startu + dzień od startu.',
    `Wszystkie pogrubione komórki leżą na dniu ${T_BAD}. Sprawdź jeszcze, czy któryś wiersz jest niższy także poza nimi.`,
    `Wiersz ${T_WEAK} jest niższy w każdej komórce: ${pctNum(tr(T_WEAK, 1))} / ${pctNum(BASE_CURVE[1])} = ${pctNum(tr(T_WEAK, 2))} / ${pctNum(BASE_CURVE[2])} = ${fmtNum(T_FACTOR, 2)}, a jego komórka na przekątnej ma oba efekty: ${pctNum(BASE_CURVE[T_BOTH])} × ${fmtNum(T_FACTOR, 2)} × ${fmtNum(T_DAY_FACTOR, 2)} = ${pctNum(tr(T_WEAK, T_BOTH))}.`,
  ],
  explanation: `Dwa zaburzenia: [[efekt kohorty]] (wiersz ${T_WEAK} niżej w każdym dniu) i [[efekt kalendarza]] (przekątna dnia ${T_BAD} o połowę niżej we wszystkich kohortach). Komórka ${T_WEAK}/d${T_BOTH} ma oba naraz, bo efekty się mnożą.`,
  samples: { correct: ['kohorta', 'dzien'], wrong: ['k-d1', 'dzien'] },
};

// ── Zadanie 2: wskaźnik komórki ──
const Z2_COHORT = 5, Z2_AGE = 3, Z2_ACTIVE = 250;
const Z2_RET = Z2_ACTIVE / COHORT_SIZE, Z2_BASE = BASE_CURVE[Z2_AGE], Z2_ANS = Z2_RET / Z2_BASE;
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.7-z2', title: 'Wskaźnik komórki',
  prompt: `Kohorta ${Z2_COHORT} (${fmtInt(COHORT_SIZE)} graczy) w dniu od startu ${Z2_AGE} ma ${fmtInt(Z2_ACTIVE)} aktywnych. Zwykła retencja d${Z2_AGE} wynosi ${pctNum(Z2_BASE)}%. **Ile wynosi wskaźnik tej komórki?**`,
  answer: Z2_ANS, tolerance: 0.01, answerText: fmtNum(Z2_ANS, 2),
  mistakes: [
    { value: Z2_RET, tolerance: 0.001, message: 'To retencja komórki jako ułamek. Trzeba ją jeszcze podzielić przez zwykłą retencję.' },
    { value: Z2_BASE / Z2_RET, tolerance: 0.01, message: 'Dzielenie odwrócone: zwykła retencja przez retencję komórki. Wskaźnik to retencja komórki / zwykła retencja.' },
    { value: Z2_RET * 100, tolerance: 0.05, message: 'To retencja komórki w procentach, a nie wskaźnik. Porównaj ją ze zwykłą retencją.' },
  ],
  hints: ['Najpierw policz retencję komórki: aktywni / gracze kohorty.', `Retencja komórki = ${fmtInt(Z2_ACTIVE)} / ${fmtInt(COHORT_SIZE)} = ${pctNum(Z2_RET)}%.`,
    `wskaźnik = ${pctNum(Z2_RET)} / ${pctNum(Z2_BASE)} = ${fmtNum(Z2_ANS, 2)}`],
  solution: [`retencja komórki = ${fmtInt(Z2_ACTIVE)} / ${fmtInt(COHORT_SIZE)} = ${pctNum(Z2_RET)}%`, `wskaźnik komórki = retencja komórki / zwykła retencja = ${pctNum(Z2_RET)} / ${pctNum(Z2_BASE)} = ${fmtNum(Z2_ANS, 2)}`],
  explanation: `Wskaźnik ${fmtNum(Z2_ANS, 2)} znaczy: aktywnych o połowę mniej niż zwykle w tym wieku. Czy to wina kohorty, czy dnia, rozstrzygną wiersz ${Z2_COHORT} i przekątna dnia ${Z2_COHORT + Z2_AGE}.`,
  samples: { correct: fmtNum(Z2_ANS, 2), wrong: pctNum(Z2_RET) },
};

// ── Zadanie 3: dzień kalendarza ──
const Z3_COHORT = 6, Z3_AGE = 9;
const z3: NumericTask = {
  kind: 'liczbowe', id: '14.7-z3', title: 'Dzień kalendarza komórki',
  prompt: `W którym dniu kalendarza wypada komórka: kohorta z dnia ${Z3_COHORT}, dzień od startu ${Z3_AGE}?`,
  answer: Z3_COHORT + Z3_AGE, tolerance: 0, answerText: `dzień ${Z3_COHORT + Z3_AGE}`,
  mistakes: [{ value: Z3_AGE - Z3_COHORT, message: 'To różnica. Dzień od startu dodajemy do dnia startu, bo liczymy go od pierwszej sesji naprzód.' }],
  hints: ['Dzień od startu liczymy od dnia pierwszej sesji.', 'Do dnia startu dodaj liczbę dni, które od niego minęły.', `${Z3_COHORT} + ${Z3_AGE} = ${Z3_COHORT + Z3_AGE}`],
  solution: [`dzień kalendarza = dzień startu + dzień od startu = ${Z3_COHORT} + ${Z3_AGE} = ${Z3_COHORT + Z3_AGE}`],
  explanation: `Wszystkie komórki z dniem kalendarza ${Z3_COHORT + Z3_AGE} leżą na jednej [[przekątna tabeli kohort|przekątnej]]; tam szukamy efektu tego dnia.`,
  samples: { correct: String(Z3_COHORT + Z3_AGE), wrong: String(Z3_AGE - Z3_COHORT) },
};

// ── Zadanie 4: manipulacja ──
const M_CAL = 5, M_COH = 8, M_LIMIT = 0.8, EPS = 1e-9;
interface MState { weak: number; weakF: number; bad: number; badF: number }
const mDemo: Demo<MState> = {
  params: SHOCK_PARAMS,
  init: (env) => ({ weak: Number(env.params.kohorta), weakF: Number(env.params.mnoznikKohorty), bad: Number(env.params.dzien), badF: Number(env.params.mnoznikDnia) }),
  view: (s) => {
    const g = truthGrid(makeWorld({ weakCohort: s.weak, weakFactor: s.weakF, badDay: s.bad, badFactor: s.badF }));
    return tableScene({
      grid: g, mode: 'retention', retText: pctNum, idxText: (v) => fmtNum(v, 2), small: true,
      orange: new Set(diagonalCells(g, s.bad).map((x) => cellKey(x.cohort, x.age))),
      frame: { c0: s.weak, c1: s.weak, d0: 0, d1: Math.min(MAX_AGE, g.world.today - s.weak) },
      caption: `Ramka: słabsza kohorta ${s.weak}. Pomarańczowe: komórki złego dnia ${s.bad}.`,
    });
  },
};
const z4: ManipulationTask = {
  kind: 'manipulacja', id: '14.7-z4', title: 'Ułóż dwa doły',
  prompt: `Ustaw zaburzenia tak, żeby w kolumnie d1 kohorta ${M_CAL} miała dół, który jest efektem kalendarza, a kohorta ${M_COH} — efektem kohorty. Dół liczy się, gdy mnożnik wynosi najwyżej ${fmtNum(M_LIMIT, 2)}.`,
  demo: mDemo,
  check: (state) => {
    const s = state as MState;
    const calOk = s.bad === M_CAL + 1 && s.badF <= M_LIMIT + EPS, cohOk = s.weak === M_COH && s.weakF <= M_LIMIT + EPS;
    const cal = s.bad === M_CAL + 1 ? (calOk ? `trafia w komórkę ${M_CAL}/d1` : 'trafia w dobrą komórkę, ale mnożnik jest za słaby') : `komórka ${M_CAL}/d1 leży w innym dniu`;
    const coh = s.weak === M_COH ? (cohOk ? `obniża cały wiersz ${M_COH}` : 'dobry wiersz, ale mnożnik jest za słaby') : `to nie wiersz ${M_COH}`;
    return { ok: calOk && cohOk, status: `Zły dzień: ${s.bad} (× ${fmtNum(s.badF, 2)}) — ${cal}; słabsza kohorta: ${s.weak} (× ${fmtNum(s.weakF, 2)}) — ${coh}.` };
  },
  hints: ['Efekt kalendarza trafia w komórkę przez jej dzień kalendarza; efekt kohorty — przez jej wiersz.', `Komórka ${M_CAL}/d1 przypada na dzień startu + 1.`,
    `Zły dzień = ${M_CAL} + 1 = ${M_CAL + 1} z mnożnikiem najwyżej ${fmtNum(M_LIMIT, 2)}; słabsza kohorta = ${M_COH} z mnożnikiem najwyżej ${fmtNum(M_LIMIT, 2)}.`],
  explanation: `Dzień kalendarza komórki ${M_CAL}/d1 to ${M_CAL} + 1 = ${M_CAL + 1}, więc zły dzień ${M_CAL + 1} obniża ją razem z całą przekątną. Słabsza kohorta ${M_COH} ma niżej cały wiersz, więc także d1.`,
  samples: { correct: { kohorta: M_COH, mnoznikKohorty: 0.75, dzien: M_CAL + 1, mnoznikDnia: 0.5 }, wrong: { kohorta: M_CAL, mnoznikKohorty: 0.75, dzien: M_COH + 1, mnoznikDnia: 0.5 } },
};

// ── Zadanie 5: znajdź błąd ──
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.7-z5', title: 'Raport z tabeli kohort',
  prompt: 'Analityk opisał tabelę kohort z ostatniego miesiąca. Zaznacz zdania z błędem.',
  context: 'Tabela: wiersz = dzień pierwszej sesji, kolumna = dzień od startu, w komórce retencja.',
  segments: [
    { id: 's1', text: 'Tabelę zbudowaliśmy po dniu pierwszej sesji i dniu od startu.', isError: false, why: 'Tak buduje się tabelę kohort: wiersz to dzień startu, kolumna to dzień od startu.' },
    { id: 's2', text: 'Komórki prawego dolnego rogu są puste, więc retencja nowych kohort to 0%.', isError: true, why: 'Puste komórki to dni, które jeszcze nie nadeszły (trójkąt tabeli), a nie zera. Retencji nowych kohort w tych dniach jeszcze nie znamy.' },
    { id: 's3', text: 'Kohorta z dnia 12 ma niską retencję tylko w d2 — sprawdziliśmy dzień kalendarza 14 i wszystkie kohorty mają tam dół.', isError: false, why: 'Dobrze: 12 + 2 = 14, a dół na całej przekątnej dnia 14 to efekt kalendarza, nie słabsza kohorta.' },
    { id: 's4', text: 'Średnia kolumny d7 z tego miesiąca jest niższa niż z zeszłego, więc gracze odchodzą szybciej.', isError: true, why: 'Średnia kolumny miesza skład kohort (kampanie, święta) i dni kalendarza. Spadek może wynikać z jednej dużej, słabszej kohorty, choć pozostałe zachowują się tak samo.' },
  ],
  hints: ['Sprawdź każde zdanie: czy pusta komórka, wiersz, kolumna i przekątna są czytane zgodnie z tym, co znaczą.', 'Jedno błędne zdanie dotyczy kształtu tabeli, drugie — średniej z kolumny.',
    'Błędne są zdania o pustych komórkach (to przyszłość, nie zera) i o średniej kolumny d7 (miesza skład kohort).'],
  explanation: 'Puste komórki to przyszłość, nie zera; średnia kolumny zależy od składu kohort. Poprawne zdania budują tabelę i sprawdzają przekątną.',
  correctReasoning: 'Tabela kohort: wiersz = dzień startu, kolumna = dzień od startu. Puste komórki prawego dolnego rogu to dni, które jeszcze nie nadeszły. Dół jednej kohorty w jednym dniu sprawdzamy na przekątnej tego dnia kalendarza. Spadku średniej kolumny nie czytamy jako pogorszenia produktu, dopóki nie sprawdzimy składu kohort i wierszy z osobna.',
  samples: { correct: ['s2', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
