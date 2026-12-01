import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  ALPHA, BASE_OPTS, N_BIG, STREAM_ALARM_BIG, STREAM_ALARM_SMALL, STREAM_BIG, WEEKS, type Week,
  alarmRuns, alarmTruth, assignOf, balance, biasTruth, daysWord, DAYS_AFTER, DAYS_BEFORE, drawWeekExact, hits, seTruth, shown, stepNo, typicalImbalance, weeksVerdict,
} from './model';
import { CAM_TASK, sceneOf } from './scene';

const BEFORE = daysWord(DAYS_BEFORE), AFTER = daysWord(DAYS_AFTER);

// ── zadanie 1: wybór wielokrotny ──
const z1: ChoiceTask = {
  kind: 'wybor', id: '11.3-z1', title: 'Kiedy kalendarz jest jak losowanie', multiple: true,
  prompt: `Co musiałoby być prawdą, żeby porównanie ${BEFORE} (stare oświetlenie) z ${AFTER} (nowe) było tak dobre jak losowanie? Zaznacz wszystkie poprawne odpowiedzi.`,
  options: [
    { id: 'gracze', text: 'W obu okresach grają tacy sami gracze, także pod względem cech, których nie zapisujemy.', correct: true, why: 'Tak. Losowanie daje to z założenia; przy kalendarzu trzeba tego bronić, a cech niezapisanych nie da się sprawdzić w danych.' },
    { id: 'nic-innego', text: 'Poza oświetleniem w tych dniach nic innego się nie zmienia, łącznie z rytmem tygodnia.', correct: true, why: 'Tak. Każda inna zmiana w tych samych dniach (sterowniki, wydarzenia, weekend) wchodzi do różnicy razem z oświetleniem.' },
    { id: 'data', text: 'Data zmiany nie została wybrana z powodu wartości metryki.', correct: true, why: 'Tak. Zmiana wprowadzona po wyjątkowo złym tygodniu „poprawi” wynik sama, bo zły tydzień rzadko się powtarza.' },
    { id: 'liczebnosc', text: `W obu okresach jest co najmniej ${fmtInt(N_BIG / 2)} sesji.`, correct: false, why: 'Kusi, bo liczebność kojarzy się z pewnością. Ale przechylenie składu nie maleje z liczbą sesji; przy stałym przechyleniu więcej sesji daje więcej fałszywych alarmów.' },
    { id: 'sprzet', text: 'Rozkład sprzętu jest taki sam w obu okresach.', correct: false, why: 'Kusi, bo to łatwo sprawdzić. Ale to tylko jedna cecha; ultra albo staż graczy mogą być przechylone mimo równego sprzętu.' },
    { id: 'istotny', text: 'Wynik testu jest istotny statystycznie.', correct: false, why: 'Kusi, bo istotność brzmi jak potwierdzenie. Ale test mówi tylko, że różnica jest większa niż szum; nic nie mówi o tym, jak powstały grupy.' },
  ],
  hints: [
    'Pomyśl, co losowanie załatwia samo, a czego przy kalendarzu trzeba bronić.',
    'Liczba sesji i wynik testu nie mówią nic o tym, jak powstały grupy. Jedna zmierzona cecha nie mówi nic o niezmierzonych.',
    'Poprawne są trzy warunki: tacy sami gracze (także w cechach niezapisanych), nic innego się nie zmienia, data zmiany niezależna od metryki.',
  ],
  explanation: 'Kalendarz udaje losowanie tylko wtedy, gdy dzień tygodnia nie wiąże się ani z tym, kto gra, ani z niczym innym, co wpływa na metrykę. Tych warunków nie da się w pełni sprawdzić, więc trzeba ich bronić osobno.',
  samples: { correct: ['gracze', 'nic-innego', 'data'], wrong: ['gracze', 'sprzet'] },
};

// ── zadanie 2: liczbowe ──
export const Z2_TOTAL = 400, Z2_P = 0.2;
const half = Z2_TOTAL / 2, Z2 = 100 * typicalImbalance(Z2_P, half, half);
const z2: NumericTask = {
  kind: 'liczbowe', id: '11.3-z2', title: 'Nierównowaga z samego losu', unit: '%',
  prompt: `${fmtInt(Z2_TOTAL)} sesji dzielimy losowo ${fmtInt(half)} / ${fmtInt(half)}. Nowi gracze to ${fmtPct(Z2_P)} wszystkich sesji. Jak dużą typową (jedno odchylenie) różnicę odsetka nowych graczy między grupami daje samo losowanie? Podaj w punktach procentowych.`,
  answer: Z2, tolerance: 0.15, answerText: `${fmtFixed(Z2, 1)} punktu procentowego`,
  mistakes: [
    { value: 100 * Z2_P * (1 - Z2_P) * (2 / half), tolerance: 0.05, message: 'Zabrakło pierwiastka na końcu.' },
    { value: 100 * typicalImbalance(Z2_P, Z2_TOTAL, Infinity), tolerance: 0.1, message: 'Wszystkie sesje potraktowane jak jedna grupa. We wzorze są dwie grupy: 1 / liczba w pierwszej + 1 / liczba w drugiej.' },
    { value: 100 * Math.sqrt((Z2_P * (1 - Z2_P)) / half), tolerance: 0.1, message: 'To rozrzut odsetka w jednej grupie. Różnica dwóch grup ma oba składniki: 1 / liczba w pierwszej + 1 / liczba w drugiej.' },
  ],
  hints: [
    `Użyj wzoru na typową nierównowagę z kroku ${stepNo('nierownowaga')}.`,
    `${fmtNum(Z2_P)} × (1 − ${fmtNum(Z2_P)}) = ${fmtNum(Z2_P * (1 - Z2_P))}, a 1 / ${fmtInt(half)} + 1 / ${fmtInt(half)} = ${fmtNum(2 / half)}.`,
    `${fmtNum(Z2_P * (1 - Z2_P))} × ${fmtNum(2 / half)} = ${fmtNum(Z2_P * (1 - Z2_P) * 2 / half, 4)}; pierwiastek z ${fmtNum(Z2_P * (1 - Z2_P) * 2 / half, 4)} = ${fmtNum(Z2 / 100, 2)}, czyli ${fmtFixed(Z2, 1)} punktu procentowego.`,
  ],
  solution: [
    `typowa nierównowaga = pierwiastek z (odsetek × (1 − odsetek) × (1 / liczba w pierwszej grupie + 1 / liczba w drugiej grupie))`,
    `= pierwiastek z (${fmtNum(Z2_P)} × (1 − ${fmtNum(Z2_P)}) × (1 / ${fmtInt(half)} + 1 / ${fmtInt(half)}))`,
    `${fmtNum(Z2_P)} × ${fmtNum(1 - Z2_P)} = ${fmtNum(Z2_P * (1 - Z2_P))}; ${fmtNum(Z2_P * (1 - Z2_P))} × ${fmtNum(2 / half)} = ${fmtNum(Z2_P * (1 - Z2_P) * 2 / half, 4)}`,
    `pierwiastek z ${fmtNum(Z2_P * (1 - Z2_P) * 2 / half, 4)} = ${fmtNum(Z2 / 100, 2)}, czyli ${fmtFixed(Z2, 1)} punktu procentowego`,
  ],
  explanation: `Sam los przechyla udział nowych typowo o ${fmtFixed(Z2, 1)} punktu procentowego w jedną albo w drugą stronę. Ten szum test uwzględnia; przechylenia od kalendarza — nie.`,
  samples: { correct: fmtFixed(Z2, 1), wrong: fmtFixed(100 * Math.sqrt((Z2_P * (1 - Z2_P)) / half), 2) },
};

// ── zadanie 3: predykcja na scenie ──
const BIAS = biasTruth('kalendarz', BASE_OPTS), SE_BIG = seTruth('kalendarz', N_BIG, BASE_OPTS), ALARM_BIG = alarmTruth('kalendarz', N_BIG, BASE_OPTS);
const ms2 = (x: number): string => fmtFixed(x, 2);
const zText = fmtFixed(shown(ms2(BIAS)) / shown(ms2(SE_BIG)), 1);
const taskDemo: Demo<{ week: Week }> = {
  params: [],
  init: (env) => ({ week: drawWeekExact(N_BIG, env.rng(STREAM_BIG), BASE_OPTS) }),
  view: (s) => {
    const b = balance(s.week, assignOf('kalendarz', s.week, 0));
    return sceneOf({
      cam: CAM_TASK, grid: null, hists: null, bars: null,
      board: { rows: [{ key: 'weak', pair: b.weak }, { key: 'fresh', pair: b.fresh }, { key: 'ultra', pair: b.ultra }], x: -5, title: `kalendarz, ${fmtInt(N_BIG)} sesji, efekt oświetlenia 0` },
      caption: `Niebieski = ${BEFORE} (stare), pomarańczowy = ${AFTER} (nowe).`,
    });
  },
};
const z3: PredictTask = {
  kind: 'predykcja', id: '11.3-z3', title: 'Ile tygodni z alarmem',
  prompt: `Przydział kalendarzem, ${fmtInt(N_BIG)} sesji w tygodniu, oświetlenie nic nie zmienia. Tablica pokazuje skład grup jednego tygodnia. **W ilu tygodniach na ${WEEKS} test Welcha wskaże p < ${fmtNum(ALPHA)}?**`,
  input: { type: 'number', min: 0, max: WEEKS, step: 1, format: (v) => `${fmtInt(v)} na ${WEEKS}` },
  hints: [
    'Zacznij od pytania, czy grupy kalendarza różnią się tylko przypadkiem.',
    `Pozorny efekt wynosi +${ms2(BIAS)} ms, a błąd różnicy średnich przy ${fmtInt(N_BIG)} sesjach ok. ${ms2(SE_BIG)} ms.`,
    `pozorny efekt / błąd różnicy = ${ms2(BIAS)} / ${ms2(SE_BIG)} = ${zText}. Test przekracza próg w ok. ${fmtPct(ALARM_BIG)} tygodni.`,
  ],
  explanation: `${fmtPct(ALPHA)} fałszywych alarmów test obiecuje tylko wtedy, gdy grupy różnią się wyłącznie przypadkiem. Przy kalendarzu różnią się składem.`,
  demo: taskDemo,
  reveal: (answer, _state, env) => {
    const c = hits(alarmRuns(env.seed, () => env.rng(STREAM_ALARM_SMALL), () => env.rng(STREAM_ALARM_BIG))[1].kalendarz);
    const g = Number(answer), verdict = weeksVerdict(g);
    return {
      truthText: `${c} na ${WEEKS} w tej symulacji (rachunek bez losowania: ${fmtPct(ALARM_BIG)})`,
      verdict,
      comment: Math.abs(g - ALPHA * WEEKS) <= 3
        ? `${fmtPct(ALPHA)} obiecuje test tylko wtedy, gdy grupy różnią się wyłącznie przypadkiem. Przy kalendarzu różnią się składem, więc pozorny efekt +${ms2(BIAS)} ms wychodzi „istotny” w większości tygodni.`
        : verdict === 'trafione' ? 'Dobrze: stałe przechylenie składu przy małym szumie daje fałszywy alarm w większości tygodni.'
          : `Pozorny efekt +${ms2(BIAS)} ms to ${zText} błędu różnicy; taki sygnał test wykrywa w ok. ${fmtPct(ALARM_BIG)} tygodni.`,
    };
  },
  samples: { correct: Math.round(100 * ALARM_BIG), wrong: ALPHA * WEEKS },
};

// ── zadanie 4: znajdź błąd ──
const Z4_SESSIONS = 3000, Z4_WEAK: [number, number] = [0.25, 0.26];
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.3-z4', title: 'Samouczek w Holu',
  context: `Nowy samouczek w Holu: tydzień 1 bez samouczka, tydzień 2 z samouczkiem; po ${fmtInt(Z4_SESSIONS)} sesji w każdym tygodniu.`,
  prompt: 'Analityk uzasadnia, że porównanie tygodni jest wiarygodne. Zaznacz zdania z błędem.',
  segments: [
    { id: 's1', text: 'Porównujemy pełne tygodnie, więc rytm tygodnia się znosi.', isError: false, why: 'Dobrze: każdy tydzień ma te same dni, więc różnice między dniami nie przechylają porównania.' },
    { id: 's2', text: `W tygodniu 2 zaczęła się kampania reklamowa, ale przy ${fmtInt(Z4_SESSIONS)} sesjach przypadkowe różnice składu są pomijalne.`, isError: true, why: 'Błąd: kampania zmienia skład graczy systematycznie, a nie przypadkiem. Liczba sesji zmniejsza tylko szum, przechylenia nie zmniejsza.' },
    { id: 's3', text: `Odsetek słabego sprzętu jest w obu tygodniach taki sam (${fmtPct(Z4_WEAK[0])} i ${fmtPct(Z4_WEAK[1])}), więc grupy są porównywalne.`, isError: true, why: 'Błąd: równowaga jednej zmierzonej cechy nie gwarantuje równowagi cech niezmierzonych, np. stażu czy nastawienia graczy przyciągniętych kampanią.' },
    { id: 's4', text: 'Gdybyśmy chcieli mieć pewność co do składu, trzeba by losowo pokazywać samouczek połowie nowych graczy.', isError: false, why: 'Dobrze: losowy przydział w tym samym czasie wyrównuje skład, także pod względem cech, których nie znamy.' },
  ],
  hints: [
    'Co zmienia kampania reklamowa i czy to przypadek?',
    'Czy jedna zmierzona cecha wystarczy, żeby uznać grupy za porównywalne?',
    'Błędne są zdania o kampanii (to przechylenie, nie szum) i o sprzęcie (jedna cecha nie mówi nic o pozostałych).',
  ],
  correctReasoning: 'Pełne tygodnie usuwają rytm tygodnia, ale kampania w tygodniu 2 zmienia skład graczy systematycznie; liczba sesji tego nie naprawia, a równy odsetek słabego sprzętu nie mówi nic o cechach niezmierzonych. Pewność co do składu daje losowe pokazywanie samouczka połowie nowych graczy w tym samym czasie.',
  explanation: 'Przechylenie składu to nie szum: nie maleje z liczbą sesji i nie widać go w jednej sprawdzonej cesze.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
