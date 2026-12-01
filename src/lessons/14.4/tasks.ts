import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  DEFAULT_SEED_144, DIGITS, FULL, MNAR, N_STRONG, N_WEAK, T3_CRASH_LOSS, T3_EXPECTED, TRUTH, WORLD, WORLD_CFG, Z2_RATE_STRONG, Z2_RATE_WEAK,
  drawHalfCrashObserved, summarize, verdictHalf, type Summary,
} from './model';
import { laneScene } from './scene';

const ms = (x: number): string => `${fmtFixed(x, DIGITS)} ms`;
const c = (x: number): string => fmtNum(x, 1);
const GW = FULL.sumVisWeak / N_WEAK, GS = FULL.sumVisStrong / N_STRONG;
const [S_WEAK_OK, S_WEAK_CRASH, S_STRONG_OK, S_STRONG_CRASH] = WORLD.sizes;
const [M_WEAK_OK, M_WEAK_CRASH, M_STRONG_OK, M_STRONG_CRASH] = WORLD_CFG.means;

// ── 1. trzy historie → mechanizmy ──
const z1: MethodTask = {
  kind: 'dobierz-metode', id: '14.4-z1', title: 'Dopasuj historie do mechanizmów',
  prompt: 'Do każdej historii dobierz [[mechanizm braków]]: od czego zależy, czy wartość zniknie?',
  options: [
    { id: 'mcar', label: 'braki zupełnie losowe (MCAR)' },
    { id: 'mar', label: 'braki zależne od widocznych danych (MAR)' },
    { id: 'mnar', label: 'braki zależne od brakującej wartości (MNAR)' },
  ],
  scenarios: [
    { id: 'a', text: 'Przez cały tydzień serwer logów odrzucał losowo część paczek, o każdej porze tak samo często.', correct: 'mcar', why: 'Odrzucenie paczki nie zależy od sesji: ani od pory, ani od sprzętu, ani od wartości. Pełne wiersze są losową próbą.' },
    { id: 'b', text: 'Starsze wersje klienta nie wysyłają czasu ładowania. Kolumna `build` jest w tabeli.', correct: 'mar', why: 'Brak wyjaśnia widoczna kolumna `build`. W każdej wersji klienta braki są takie same dla wszystkich sesji.' },
    { id: 'c', text: 'Niezadowoleni gracze rzadziej wypełniają ankietę o zadowoleniu.', correct: 'mnar', why: 'Niezadowolenie, czyli sama brakująca odpowiedź, powoduje brak. Wśród odpowiedzi zostają zadowoleni.' },
    { id: 'd', text: 'Sesje dłuższe niż 4 godziny są ucinane i nie mają czasu zakończenia.', correct: 'mnar', why: 'Brakuje właśnie długich czasów: o braku decyduje sama nieznana wartość.' },
  ],
  hints: [
    'Czy brak da się przewidzieć z kolumny, którą widzisz w tabeli?',
    'Czy przyczyną braku jest sama nieznana wartość (niezadowolenie, długość sesji)?',
    'Historia a — brak nie zależy od niczego; b — zależy od widocznego buildu; c i d — od samej brakującej wartości.',
  ],
  explanation: 'Pytaj, co decyduje o zniknięciu wartości. Nic — braki zupełnie losowe. Widoczna kolumna — braki zależne od widocznych danych, które da się wyrównać. Sama nieznana wartość — braki zależne od brakującej wartości, których dane same nie naprawią.',
  samples: { correct: { a: 'mcar', b: 'mar', c: 'mnar', d: 'mnar' }, wrong: { a: 'mcar', b: 'mcar', c: 'mar', d: 'mnar' } },
};

// ── 2. średnia z pełnych przy 50% / 20% braków ──
const VIS_W = N_WEAK * (1 - Z2_RATE_WEAK), VIS_S = N_STRONG * (1 - Z2_RATE_STRONG);
const Z2_SUM = VIS_W * GW + VIS_S * GS, Z2 = Z2_SUM / (VIS_W + VIS_S);
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.4-z2', title: 'Średnia z pełnych wierszy', unit: 'ms',
  prompt: `Świat z kroku 1: ${fmtInt(N_WEAK)} sesji na słabym sprzęcie (średnio ${c(GW)} ms) i ${fmtInt(N_STRONG)} na mocnym (średnio ${c(GS)} ms). Braki zależą od sprzętu: brakuje ${fmtPct(Z2_RATE_WEAK)} sesji słabych i ${fmtPct(Z2_RATE_STRONG)} mocnych, a wewnątrz grup braki są losowe. **Ile wynosi średnia z pełnych wierszy?**`,
  answer: Z2, tolerance: 0.05, answerText: `${fmtNum(Z2, 2)} ms`,
  mistakes: [
    { value: TRUTH, tolerance: 0.05, message: 'To prawda dla wszystkich sesji. Braki zmieniają skład widocznych sesji, więc średnia z pełnych wierszy jest inna.' },
    { value: (GW + GS) / 2, tolerance: 0.05, message: 'To zwykła średnia dwóch grup. Grupy mają różne liczby widocznych sesji, więc trzeba je zważyć.' },
  ],
  hints: [
    'Ile sesji każdej grupy zostaje w danych?',
    `Zostaje ${fmtInt(VIS_W)} słabych i ${fmtInt(VIS_S)} mocnych.`,
    `(${fmtInt(VIS_W)} × ${c(GW)} + ${fmtInt(VIS_S)} × ${c(GS)}) / ${fmtInt(VIS_W + VIS_S)} = ${fmtInt(Z2_SUM)} / ${fmtInt(VIS_W + VIS_S)} = ${fmtNum(Z2, 2)} ms`,
  ],
  solution: [
    `widoczne słabe = ${fmtInt(N_WEAK)} × (1 − ${fmtNum(Z2_RATE_WEAK)}) = ${fmtInt(VIS_W)}; widoczne mocne = ${fmtInt(N_STRONG)} × (1 − ${fmtNum(Z2_RATE_STRONG)}) = ${fmtInt(VIS_S)}`,
    `średnia z pełnych wierszy = suma widocznych / liczba widocznych = (${fmtInt(VIS_W)} × ${c(GW)} + ${fmtInt(VIS_S)} × ${c(GS)}) / ${fmtInt(VIS_W + VIS_S)} = ${fmtInt(Z2_SUM)} / ${fmtInt(VIS_W + VIS_S)} = ${fmtNum(Z2, 2)} ms`,
  ],
  explanation: `Wolne sesje słabe to ${fmtPct(VIS_W / (VIS_W + VIS_S))} widocznych zamiast ${fmtPct(N_WEAK / (N_WEAK + N_STRONG))} wszystkich, więc średnia z pełnych wierszy jest zaniżona względem prawdy (${ms(TRUTH)}).`,
  samples: { correct: fmtNum(Z2, 2), wrong: fmtNum(TRUTH, 1) },
};

// ── 3. awaria gubi log w połowie przypadków ──
interface HalfState { observed: readonly number[]; sm: Summary }
const halfDemo: Demo<HalfState> = {
  params: [],
  init: (env) => { const observed = drawHalfCrashObserved(env); return { observed, sm: summarize(WORLD.values, WORLD.weak, observed) }; },
  view: (s) => laneScene({ rows: WORLD, observed: s.observed, showTruth: true, markers: { truth: TRUTH }, caption: 'Blade klocki: sesje z awarią, które zgubiły log.' }),
};
const HALF_DEFAULT = halfDemo.init(makeEnv(DEFAULT_SEED_144, {})).sm.cc;
const LOST_W = S_WEAK_CRASH * T3_CRASH_LOSS, LOST_S = S_STRONG_CRASH * T3_CRASH_LOSS;
const KEEP_W = S_WEAK_CRASH - LOST_W, KEEP_S = S_STRONG_CRASH - LOST_S;
const T3_SUM = S_WEAK_OK * M_WEAK_OK + KEEP_W * M_WEAK_CRASH + S_STRONG_OK * M_STRONG_OK + KEEP_S * M_STRONG_CRASH;
const T3_COUNT = S_WEAK_OK + KEEP_W + S_STRONG_OK + KEEP_S;
export const PREDICT_HALF = '14.4-z3';
const z3: PredictTask = {
  kind: 'predykcja', id: PREDICT_HALF, title: 'Połowa awarii bez logu',
  prompt: 'Świat z lekcji, braki zależne od wartości, ale sesja z awarią gubi log tylko w połowie przypadków (losowo). Blade klocki na scenie to sesje, które zgubiły log. **Ile wyniesie średnia z pełnych wierszy?**',
  input: { type: 'number', min: 0, max: 40, step: 0.1, unit: 'ms', format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'Ile sesji z awarią zostaje w danych, a ile znika?',
    `Średnio znika połowa awarii: ${c(LOST_W)} słabych i ${c(LOST_S)} mocnych. Sesje bez awarii zostają wszystkie.`,
    `W oczekiwaniu: (${fmtInt(S_WEAK_OK)} × ${c(M_WEAK_OK)} + ${c(KEEP_W)} × ${c(M_WEAK_CRASH)} + ${fmtInt(S_STRONG_OK)} × ${c(M_STRONG_OK)} + ${c(KEEP_S)} × ${c(M_STRONG_CRASH)}) / ${c(T3_COUNT)} = ${c(T3_SUM)} / ${c(T3_COUNT)} = ${ms(T3_SUM / T3_COUNT)}. Na scenie liczba z losowania jest bliska tej.`,
  ],
  explanation: `Średnia z pełnych wierszy leży między prawdą (${ms(TRUTH)}) a wynikiem przy wszystkich zgubionych awariach (${ms(MNAR.cc)}). Obciążenie rośnie z liczbą zgubionych awarii, a z samych danych nie wiadomo, ile ich zginęło.`,
  demo: halfDemo,
  reveal: (answer, state) => {
    const truth = (state as HalfState).sm.cc, g = Number(answer), verdict = verdictHalf(g, truth);
    return {
      truthText: `${ms(truth)} w tym losowaniu (w oczekiwaniu ${ms(T3_EXPECTED)})`, verdict,
      comment: `${verdict === 'trafione' ? 'Dobrze. ' : Math.abs(g - TRUTH) < Math.abs(g - truth) ? 'Połowa awarii zostaje, ale druga połowa znika i średnia spada. ' : Math.abs(g - MNAR.cc) < Math.abs(g - truth) ? 'Ginie tylko połowa awarii, więc spadek jest mniejszy niż przy wszystkich zgubionych. ' : ''}`
        + `Obciążenie (w oczekiwaniu ${ms(TRUTH - T3_EXPECTED)}) rośnie z liczbą zgubionych awarii, a z samych danych nie wiadomo, ile ich zginęło.`,
    };
  },
  samples: { correct: Math.round(HALF_DEFAULT * 10) / 10, wrong: TRUTH },
};

// ── 4. znajdź błąd ──
const Z4_MISSING = 0.12, Z4_WEAK = 0.25, Z4_STRONG = 0.06;
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.4-z4', title: 'Czy poprawka wystarczy',
  prompt: 'Zaznacz zdania z błędem w rozumowaniu.',
  context: `Czas ładowania: braki w ${fmtPct(Z4_MISSING)} sesji.`,
  segments: [
    { id: 's1', text: 'Odsetek braków jest taki sam w każdym dniu tygodnia, więc braki są zupełnie losowe.', isError: true, why: 'Sprawdzono jedną kolumnę. To wyklucza tylko zależność od dnia tygodnia, nie od sprzętu ani od samej wartości.' },
    { id: 's2', text: `Braki: ${fmtPct(Z4_WEAK)} na słabym sprzęcie, ${fmtPct(Z4_STRONG)} na mocnym.`, isError: false, why: 'To obserwacja z danych: odsetek braków w grupach widocznej kolumny.' },
    { id: 's3', text: 'Dlatego średnią liczymy osobno w grupach sprzętu i ważymy pełnym składem.', isError: false, why: 'To właściwa naprawa, gdy braki zależą od widocznej kolumny.' },
    { id: 's4', text: 'Po tej poprawce wynik jest na pewno bez obciążenia.', isError: true, why: 'Poprawka usuwa tylko część zależną od sprzętu. Jeśli brak zależy też od samego czasu ładowania, obciążenie zostaje i dane tego nie pokażą.' },
  ],
  hints: [
    'Które zdanie wyciąga wniosek z jednej sprawdzonej kolumny?',
    'Drugi błąd dotyczy tego, co naprawa przez skład potrafi usunąć, a czego nie.',
    'Błędne są zdanie pierwsze (jedna kolumna nie dowodzi losowości) i ostatnie (poprawka nie usuwa zależności od samej wartości).',
  ],
  explanation: 'Równy odsetek braków w jednej kolumnie nie dowodzi, że braki są zupełnie losowe, a naprawa przez skład usuwa tylko zależność od widocznej kolumny.',
  correctReasoning: `Odsetek braków zależy od sprzętu (${fmtPct(Z4_WEAK)} kontra ${fmtPct(Z4_STRONG)}), więc braki nie są zupełnie losowe. Ważenie pełnym składem sprzętu usuwa tę część obciążenia. Czy brak zależy też od samego czasu ładowania, tego dane nie powiedzą; wynik po poprawce to najlepsze, co dają same dane, a nie gwarancja.`,
  samples: { correct: ['s1', 's4'], wrong: ['s2'] },
};

// ── 5. które sprawdzenie ──
const z5: ChoiceTask = {
  kind: 'wybor', id: '14.4-z5', title: 'Co może obalić „zupełnie losowe”',
  prompt: 'Które sprawdzenie może pokazać, że braki **nie** są zupełnie losowe?',
  options: [
    { id: 'grupy', text: 'Porównanie odsetka braków w grupach widocznej kolumny (sprzęt, build, strefa).', correct: true, why: 'Przy brakach zupełnie losowych odsetek jest taki sam w każdej grupie, poza rozrzutem losowania. Wyraźna różnica obala tę możliwość.' },
    { id: 'prawda', text: 'Porównanie średniej z pełnych wierszy z prawdziwą średnią.', correct: false, why: 'Kusi, bo to rozstrzygałoby sprawę. Ale prawdziwej średniej nie znamy: znamy ją tylko w symulacji.' },
    { id: 'wyzsze', text: 'Test, czy brakujące wartości są wyższe niż widoczne.', correct: false, why: 'Kusi, bo to wprost pytanie o zależność od wartości. Ale brakujących wartości nie widzimy, więc nie ma czego testować.' },
    { id: 'piec', text: 'Sprawdzenie, czy odsetek braków jest poniżej 5%.', correct: false, why: 'Kusi, bo mało braków brzmi bezpiecznie. Ale odsetek nic nie mówi o mechanizmie: kilka procent braków zależnych od wartości też przesuwa średnią.' },
  ],
  hints: [
    'Sprawdzenie musi korzystać tylko z tego, co widać w tabeli.',
    'Prawdziwej średniej ani brakujących wartości analityk nie zna.',
    'Zostaje porównanie odsetka braków w grupach widocznej kolumny: różne odsetki = braki nie są zupełnie losowe.',
  ],
  explanation: 'Z widocznych danych da się sprawdzić tylko, czy brak zależy od widocznych kolumn. To wystarczy, żeby odrzucić braki zupełnie losowe, ale nie wystarczy, żeby wykluczyć zależność od samej wartości.',
  samples: { correct: ['grupy'], wrong: ['prawda'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
