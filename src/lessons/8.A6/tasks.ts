/**
 * Lekcja 8.A6 — zadania: trzy stałe (fabryki szablonu karty) + wybór (test dokładny kontra test z).
 * Liczby z danych zadań liczone tutaj z tych samych funkcji (żadnych wyników na sztywno).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Demo, ManipulationTask, Task } from '../../engine/types';
import { proportionZTest } from '../../stats/htest';
import {
  ALPHA, CUTS, ENTRIES, HAND_K, HAND_N, MIN_EXPECTED, NOTE_K, NOTE_N, NOTE_P0, REF, SCAN_N_VALUES, SCAN_P0, Z_CRIT,
  alphaZ, canAlarmDown, exactP, minNForDown, zScore,
} from './model';
import { pText, pct1 } from './scene';

const refPct = fmtPct(REF);
const refNum = fmtNum(REF, 1);
const smoothNum = fmtNum(1 - REF, 1);
const alphaTxt = fmtFixed(ALPHA, 2);
const scanPct = fmtPct(SCAN_P0);
const sessionsW = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const errorsW = (k: number): string => fmtCount(k, 'błąd', 'błędy', 'błędów');
/** „przy 300 sesjach” — miejscownik po „w/przy”. */
const sessionsAt = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
const entriesW = (n: number): string => fmtCount(n, 'wejście', 'wejścia', 'wejść');
const minE = fmtInt(MIN_EXPECTED);

// ───────────────────────────── stałe 1: z ręcznie ─────────────────────────────

const hand = proportionZTest(HAND_K, HAND_N, REF);
const handShare = HAND_K / HAND_N;
const handZ = zScore(HAND_K, HAND_N, REF);
const handUnder = (REF * (1 - REF)) / HAND_N;
const handOwn = zScore(HAND_K, HAND_N, REF, { seFromResult: true });
/** Pomyłka: brak dzielenia przez liczbę wejść pod pierwiastkiem. */
const handNoN = (handShare - REF) / Math.sqrt(REF * (1 - REF));
/** Pomyłka: brak pierwiastka (błąd standardowy = sama liczba pod kreską). */
const handNoRoot = (handShare - REF) / handUnder;

const byHand = byHandTask({
  id: '8.A6-z1',
  title: 'Policz z ręcznie',
  prompt: `${entriesW(HAND_N)} do Tunelu z ${fmtInt(HAND_N)} różnych sesji, ${fmtCount(HAND_K, 'przycięcie', 'przycięcia', 'przycięć')}. Wartość odniesienia: szansa przycięcia ${refPct}. Ile wynosi z? Podaj z dwoma miejscami po przecinku.`,
  result: hand,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `odsetek = przycięcia / wejścia = ${fmtInt(HAND_K)} / ${fmtInt(HAND_N)} = ${fmtFixed(handShare, 2)}`,
    `błąd standardowy = √(wartość odniesienia × (1 − wartość odniesienia) / wejścia) = √(${refNum} × ${smoothNum} / ${fmtInt(HAND_N)}) = √${fmtFixed(handUnder, 5)} = ${fmtFixed(handZ.se, 4)}`,
    `z = (odsetek − wartość odniesienia) / błąd standardowy = (${fmtFixed(handShare, 2)} − ${fmtFixed(REF, 2)}) / ${fmtFixed(handZ.se, 4)} = ${fmtFixed(handShare - REF, 2)} / ${fmtFixed(handZ.se, 4)} = ${fmtFixed(hand.statistic, 2)}`,
  ],
  mistakes: [
    { value: handOwn.z, tolerance: 0.02, message: 'Błąd standardowy policzony z wyniku, a nie z wartości odniesienia. Test pyta o świat bez efektu, więc pod pierwiastek idzie wartość odniesienia.' },
    { value: handNoN, tolerance: 0.02, message: 'Pod pierwiastkiem brakuje dzielenia przez liczbę wejść. Z dużej próby błąd standardowy jest dużo mniejszy.' },
    { value: handNoRoot, tolerance: 0.5, message: 'Brakuje pierwiastka: błąd standardowy to pierwiastek z liczby pod kreską, a nie sama ta liczba.' },
  ],
  hints: [
    'Pod pierwiastek idzie wartość odniesienia, a nie odsetek z wyniku.',
    `Pod pierwiastkiem: ${refNum} × ${smoothNum} / ${fmtInt(HAND_N)} = ${fmtFixed(handUnder, 5)}; z tego pierwiastek to błąd standardowy.`,
    `z = (${fmtFixed(handShare, 2)} − ${fmtFixed(REF, 2)}) / ${fmtFixed(handZ.se, 4)} = ${fmtFixed(handShare - REF, 2)} / ${fmtFixed(handZ.se, 4)} = ${fmtFixed(hand.statistic, 2)}`,
  ],
  explanation: `Wartość p z dzwonu = ${pText(handZ.p)}, test dokładny ${pText(exactP(HAND_K, HAND_N, REF))}. Spodziewamy się ${fmtInt(HAND_N)} × ${refNum} = ${fmtInt(HAND_N * REF)} przycięć i ${fmtInt(HAND_N)} × ${smoothNum} = ${fmtInt(HAND_N * (1 - REF))} gładkich wejść, oba co najmniej ${minE}, więc dzwon jest tu w porządku. Wartość p leży powyżej ${alphaTxt}: przy tej liczbie wejść to za mało na alarm.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const note = zScore(NOTE_K, NOTE_N, NOTE_P0);
const noteZero = zScore(0, NOTE_N, NOTE_P0);
const noteAlpha = alphaZ(NOTE_N, NOTE_P0);
const noteExpected = NOTE_N * NOTE_P0;

const findError = findErrorTask({
  id: '8.A6-z2',
  context: 'Notatka analityka po sprawdzeniu rzadkiego błędu ładowania sceny.',
  segments: [
    { text: `Błąd ładowania sceny: norma ${fmtPct(NOTE_P0, 1)}, ${sessionsW(NOTE_N)}, ${errorsW(NOTE_K)}.`, isError: false, why: 'Dobrze: dane i norma podane wprost.' },
    {
      text: `Przy ${fmtInt(NOTE_N)} sesjach używamy testu z: z = ${fmtFixed(note.z, 2)}, p = ${pText(note.p)}, istotne.`,
      isError: true,
      why: `Błąd: spodziewamy się ${fmtInt(NOTE_N)} × ${fmtFixed(NOTE_P0, 3)} = ${fmtNum(noteExpected, 1)} błędu, a dzwon chce co najmniej ${minE}. Test dokładny daje p = ${pText(exactP(NOTE_K, NOTE_N, NOTE_P0))}, bez alarmu, a test z przy tej normie i liczebności ogłasza fałszywy alarm w ${pct1(noteAlpha.up + noteAlpha.down)} przypadków, wyłącznie w górę.`,
    },
    { text: 'Błąd standardowy policzyłem z wartości odniesienia.', isError: false, why: 'Dobrze: test pyta o świat bez efektu, więc rozrzut bierze się z normy.' },
    {
      text: `Gdyby błędów było ${fmtInt(0)}, test pokazałby istotny spadek.`,
      isError: true,
      why: `Błąd: przy ${sessionsAt(NOTE_N)} ${fmtInt(0)} błędów daje z = ${fmtFixed(noteZero.z, 2)} (p = ${pText(noteZero.p)}). Spadku nie da się tym testem wykazać; ${fmtInt(0)} błędów dałoby z ≤ −${fmtFixed(Z_CRIT, 2)} dopiero od ${sessionsW(minNForDown(NOTE_P0))}.`,
    },
  ],
  correctReasoning: `Przy normie ${fmtPct(NOTE_P0, 1)} i ${sessionsAt(NOTE_N)} spodziewamy się ${fmtNum(noteExpected, 1)} błędu, więc dzwon nie wystarcza: trzeba testu dokładnego (p = ${pText(exactP(NOTE_K, NOTE_N, NOTE_P0))}, bez alarmu). Spadku nie wykryje ani ten test, ani dzwon, bo nawet ${fmtInt(0)} błędów daje z = ${fmtFixed(noteZero.z, 2)}.`,
  hints: [
    'Policz, ile błędów spodziewamy się przy tej normie i tej liczbie sesji.',
    `Policz z także dla zera błędów i porównaj z granicą ±${fmtFixed(Z_CRIT, 2)}.`,
    `Poprawki: spodziewane ${fmtInt(NOTE_N)} × ${fmtFixed(NOTE_P0, 3)} = ${fmtNum(noteExpected, 1)} błędu to za mało na dzwon (test dokładny: p = ${pText(exactP(NOTE_K, NOTE_N, NOTE_P0))}); ${fmtInt(0)} błędów daje z = ${fmtFixed(noteZero.z, 2)}, więc spadku nie widać.`,
  ],
  explanation: 'Dwa typowe błędy przy rzadkich zdarzeniach: ufanie dzwonowi mimo kilku spodziewanych zdarzeń i oczekiwanie, że zero zdarzeń musi dać „istotny spadek”.',
});

// ───────────────────────────── stałe 3: rzadkie zdarzenie, liczba sesji ─────────────────────────────

const FIRST_DOWN = minNForDown(SCAN_P0);
const ANSWER_DOWN = SCAN_N_VALUES.find((n) => canAlarmDown(n, SCAN_P0)) ?? SCAN_N_VALUES[SCAN_N_VALUES.length - 1];
const BELOW = [...SCAN_N_VALUES].reverse().find((n) => n < ANSWER_DOWN) ?? SCAN_N_VALUES[0];
const SQRT_N = (Z_CRIT * Math.sqrt(SCAN_P0 * (1 - SCAN_P0))) / SCAN_P0;
const RULE_N = Math.round(MIN_EXPECTED / SCAN_P0);

const breakBase = breakAssumptionTask({
  id: '8.A6-z3',
  title: 'Złam założenie: rzadkie zdarzenie',
  prompt: `Świat bez efektu: błąd ładowania sceny zdarza się w ${scanPct} sesji, norma jest prawdziwa. Suwak ustawia liczbę sesji, a słupek pokazuje rzeczywisty odsetek fałszywych alarmów testu z **w dół** (ogłoszenia spadku, którego nie ma), liczony dokładnie ze słupków. Znajdź **najmniejszą** liczbę sesji z suwaka, przy której test z w ogóle może ogłosić spadek.`,
  intro: 'Odsetki liczone dokładnie ze słupków dwumianowych, bez losowania. Odsetek zerowy znaczy, że test z nie może ogłosić spadku przy żadnym wyniku.',
  param: { id: 'sesje', label: 'liczba sesji', values: SCAN_N_VALUES, format: (v) => fmtInt(v) },
  rates: () => SCAN_N_VALUES.map((n) => alphaZ(n, SCAN_P0).down),
  threshold: 0,
  pick: 'smallest',
  expected: ANSWER_DOWN,
  worlds: 0,
  rateName: 'fałszywe alarmy testu z w dół',
  readouts: (value) => {
    const a = alphaZ(value, SCAN_P0);
    return [
      { label: 'fałszywe alarmy w górę', text: pct1(a.up), value: a.up },
      { label: 'z przy zerze błędów', text: fmtFixed(zScore(0, value, SCAN_P0).z, 2), value: zScore(0, value, SCAN_P0).z },
    ];
  },
  hints: [
    'Najbardziej skrajny wynik w dół to zero błędów: jeśli on nie wystarcza do alarmu, żaden inny nie wystarczy.',
    `Policz z dla zera błędów: z = (0 − ${fmtFixed(SCAN_P0, 2)}) / √(${fmtFixed(SCAN_P0, 2)} × ${fmtFixed(1 - SCAN_P0, 2)} / liczba sesji) i porównaj z −${fmtFixed(Z_CRIT, 2)}.`,
    `z ≤ −${fmtFixed(Z_CRIT, 2)} wymaga, żeby √(liczba sesji) ≥ ${fmtFixed(Z_CRIT, 2)} × √(${fmtFixed(SCAN_P0, 2)} × ${fmtFixed(1 - SCAN_P0, 2)}) / ${fmtFixed(SCAN_P0, 2)} = ${fmtFixed(SQRT_N, 2)}, czyli liczba sesji ≥ ${fmtInt(FIRST_DOWN)}; suwak ma kroki co ${fmtInt(SCAN_N_VALUES[1] - SCAN_N_VALUES[0])}.`,
  ],
  explanation: `Zero błędów daje z ≤ −${fmtFixed(Z_CRIT, 2)} dopiero od ${sessionsW(FIRST_DOWN)}; pierwsze ustawienie suwaka od tego miejsca to ${fmtInt(ANSWER_DOWN)}. Przy ${sessionsAt(BELOW)} z dla zera błędów wynosi ${fmtFixed(zScore(0, BELOW, SCAN_P0).z, 2)}, więc spadku nie da się wykazać. Reguła ${minE} / ${minE} wymaga tu ${fmtInt(RULE_N)} sesji. Dla porównania: ${sessionsW(200)} — ${pct1(alphaZ(200, SCAN_P0).up)} w górę i ${pct1(alphaZ(200, SCAN_P0).down)} w dół; ${sessionsW(ANSWER_DOWN)} — ${pct1(alphaZ(ANSWER_DOWN, SCAN_P0).up)} w górę i ${pct1(alphaZ(ANSWER_DOWN, SCAN_P0).down)} w dół.`,
});

const breakDemo = breakBase.demo as Demo<unknown>;
/** Etykieta szablonu mówi o „światach”; tu odsetek jest liczony dokładnie, bez losowania. */
const breakAssumption: ManipulationTask = {
  ...breakBase,
  demo: {
    ...breakDemo,
    view: (s, env) => {
      const v = breakDemo.view(s, env);
      return {
        ...v,
        actors: v.actors.map((a) =>
          a.kind === 'labels' && a.id === 'break-labels' ? { ...a, items: a.items.map((it) => (it.key === 'name' ? { ...it, text: 'fałszywe alarmy testu z w dół (z rachunku)' } : it)) } : a,
        ),
      };
    },
  },
};

// ───────────────────────────── wybór: test dokładny kontra test z ─────────────────────────────

const mainZ = zScore(CUTS, ENTRIES, REF);
const mainExact = exactP(CUTS, ENTRIES, REF);

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.A6-z4',
  title: 'Test dokładny kontra test z',
  prompt: `${entriesW(ENTRIES)} z ${fmtInt(ENTRIES)} różnych sesji, ${fmtCount(CUTS, 'przycięcie', 'przycięcia', 'przycięć')}, norma ${refPct}. **Co da test dokładny w porównaniu z testem z?**`,
  options: [
    { id: 'a', text: 'praktycznie to samo', correct: true, why: `Tak: dzwon daje p = ${pText(mainZ.p)}, test dokładny ${pText(mainExact)}. Spodziewamy się ${fmtInt(ENTRIES * REF)} przycięć i ${fmtInt(ENTRIES * (1 - REF))} gładkich wejść, więc słupki prawie pokrywają dzwon.` },
    { id: 'b', text: 'wyraźnie mniejsze p, bo jest dokładny', correct: false, why: 'Kusi, bo „dokładny” brzmi jak „mocniejszy”. Ale dokładny znaczy tylko, że liczy wprost ze słupków, bez przybliżenia dzwonem. Nic w nim nie obniża wartości p.' },
    { id: 'c', text: 'wyraźnie większe p', correct: false, why: 'Kusi, bo test dokładny bywa ostrożniejszy od dzwonu. Ale ta ostrożność widoczna jest przy zdarzeniach, których spodziewamy się kilka, a nie wiele; tu liczby są duże.' },
    { id: 'd', text: `testu dokładnego nie da się policzyć dla ${fmtInt(ENTRIES)} wejść`, correct: false, why: `Kusi, bo ręcznie nikt nie doda ${fmtInt(ENTRIES + 1)} słupków. Ale komputer sumuje je w ułamku sekundy; tak właśnie powstaje p dokładne w tej lekcji.` },
  ],
  hints: [
    'Porównaj, ile przycięć i ile gładkich wejść spodziewamy się przy tej normie.',
    `Jeśli obu jest dużo (co najmniej ${minE}), słupki prawie pokrywają dzwon.`,
    `${fmtInt(ENTRIES)} × ${refNum} = ${fmtInt(ENTRIES * REF)} i ${fmtInt(ENTRIES)} × ${smoothNum} = ${fmtInt(ENTRIES * (1 - REF))}: oba znacznie ponad ${minE}, więc oba testy dają prawie to samo.`,
  ],
  explanation: `Różnica między testem z a testem dokładnym zależy od liczby spodziewanych zdarzeń, nie od liczby wierszy. Przy ${fmtInt(ENTRIES * REF)} i ${fmtInt(ENTRIES * (1 - REF))} oczekiwanych zdarzeniach oba dają p ≈ ${alphaTxt}, a przy rzadkich zdarzeniach rozchodzą się.`,
  samples: { correct: ['a'], wrong: ['b'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [choice];
export const TASK_ORDER = ['8.A6-z1', '8.A6-z2', '8.A6-z3', '8.A6-z4'];
