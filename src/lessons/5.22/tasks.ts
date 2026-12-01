/**
 * Lekcja 5.22 — zadania. Dane zadań to stałe ze specyfikacji (nie zależą od ziarna); wyniki liczone funkcjami modelu.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, NumericTask, Task } from '../../engine/types';
import { SPLIT_BASE, SPLIT_SIZES, Z, estimate, exactZeroBound, ruleOfThreeBound, seEvents, seGroups, splitSumSq } from './model';

// ── 1. Studium: 184 błędy w próbie 2% ──
export const Z1_K = 184, Z1_P = 0.02;
const z1Root = Math.sqrt(Z1_K * (1 - Z1_P));
export const Z1_EST = estimate(Z1_K, Z1_P);
export const Z1_SE = seEvents(Z1_K, Z1_P);
export const Z1_LOW = Z1_EST - Z * Z1_SE;
const Z1_NO_FPC = Math.sqrt(Z1_K) / Z1_P;
const P1 = fmtNum(Z1_P, 2), Q1 = fmtNum(1 - Z1_P, 2);
/** „są 184 zdarzenia”, „są 184 błędy” — odmiana przy stałej Z1_K. */
const IS1 = verbFor(Z1_K, 'jest', 'są', 'jest');
const EV1 = fmtCount(Z1_K, 'zdarzenie', 'zdarzenia', 'zdarzeń');
const ERR1 = fmtCount(Z1_K, 'błąd', 'błędy', 'błędów');

const z1a: NumericTask = {
  kind: 'liczbowe', id: '5.22-z1a', title: 'Oszacowanie liczby',
  prompt: `W podpróbce ${fmtPct(Z1_P)} zdarzeń ${IS1} ${EV1} \`render_error\`. Każde zdarzenie trafiło do niej z szansą ${P1}. Ile błędów renderowania było w całej bazie (oszacowanie)?`,
  answer: Z1_EST, tolerance: 1, answerText: fmtInt(Z1_EST),
  mistakes: [{ value: Z1_K * Z1_P, tolerance: 0.01, message: 'Liczba w próbie została pomnożona przez szansę. Próba jest mniejsza od bazy, więc trzeba przez szansę podzielić.' }],
  hints: ['Jedno zdarzenie w próbie zastępuje wiele zdarzeń bazy. Ile?', `Każde zdarzenie próby to 1 / ${P1} = ${fmtInt(1 / Z1_P)} zdarzeń bazy.`, `oszacowanie = liczba w próbie / szansa = ${fmtInt(Z1_K)} / ${P1} = ${fmtInt(Z1_EST)}`],
  solution: [`oszacowanie liczby = liczba w próbie / szansa wylosowania = ${fmtInt(Z1_K)} / ${P1} = ${fmtInt(Z1_EST)}`],
  explanation: `To [[oszacowanie horvitza–thompsona]]: każde zdarzenie próby liczy się ${fmtInt(1 / Z1_P)} razy.`,
  samples: { correct: fmtInt(Z1_EST), wrong: fmtNum(Z1_K * Z1_P, 2) },
};
const z1b: NumericTask = {
  kind: 'liczbowe', id: '5.22-z1b', title: 'Błąd standardowy oszacowania',
  prompt: `Te same dane: ${EV1} w podpróbce, szansa ${P1}, losowano pojedyncze zdarzenia. Ile wynosi błąd standardowy oszacowania liczby błędów w całej bazie?`,
  answer: Z1_SE, tolerance: 5, answerText: fmtFixed(Z1_SE, 1),
  mistakes: [
    { value: z1Root, tolerance: 0.5, message: `To rozrzut liczby w próbie. Oszacowanie dla bazy jest ${fmtInt(1 / Z1_P)} razy większe, więc jego rozrzut też: brakuje dzielenia przez szansę.` },
    { value: Z1_NO_FPC, tolerance: 1.5, message: 'Prawie. Pominięty został czynnik (1 − szansa) pod pierwiastkiem.' },
  ],
  hints: [`Najpierw rozrzut samej liczby w próbie: √(${fmtInt(Z1_K)} × ${Q1}).`, `Każda jednostka z próby to ${fmtInt(1 / Z1_P)} w bazie, więc rozrzut też trzeba przeskalować.`,
    `√(${fmtInt(Z1_K)} × ${Q1}) = ${fmtFixed(z1Root, 3)}; ${fmtFixed(z1Root, 3)} / ${P1} = ${fmtFixed(Z1_SE, 1)}`],
  solution: [`błąd standardowy = √(liczba w próbie × (1 − szansa)) / szansa = √(${fmtInt(Z1_K)} × ${Q1}) / ${P1}`, `${fmtFixed(z1Root, 3)} / ${P1} = ${fmtFixed(Z1_SE, 1)}`],
  explanation: `Bez czynnika (1 − szansa) wyszłoby √(${fmtInt(Z1_K)}) / ${P1} ≈ ${fmtInt(Math.round(Z1_NO_FPC))}. Przy małej szansie różnica jest drobna, bo 1 − ${P1} = ${Q1} to prawie 1; przy szansie 50% byłaby duża.`,
  samples: { correct: fmtInt(Math.round(Z1_SE)), wrong: fmtFixed(z1Root, 1) },
};
const z1c: NumericTask = {
  kind: 'liczbowe', id: '5.22-z1c', title: 'Dolna granica zakresu',
  prompt: `Oszacowanie to ${fmtInt(Z1_EST)}, błąd standardowy ${fmtFixed(Z1_SE, 1)}. Zakres oszacowania to oszacowanie ± 2 błędy standardowe. Ile wynosi jego dolna granica?`,
  answer: Z1_LOW, tolerance: 15, answerText: fmtInt(Math.round(Z1_LOW)),
  mistakes: [
    { value: Z1_EST - Z1_SE, tolerance: 15, message: 'Odjęty został jeden błąd standardowy. Dokładność to dwa błędy standardowe.' },
    { value: Z1_EST - Z * z1Root, tolerance: 15, message: 'Odjęty został rozrzut liczby w próbie, a nie oszacowania dla bazy.' },
  ],
  hints: ['Zakres to oszacowanie minus i plus dokładność.', `Dokładność = 2 × ${fmtFixed(Z1_SE, 1)} = ${fmtInt(Math.round(Z * Z1_SE))}.`,
    `dolna granica = ${fmtInt(Z1_EST)} − ${fmtInt(Math.round(Z * Z1_SE))} = ${fmtInt(Math.round(Z1_EST - Math.round(Z * Z1_SE)))}`],
  solution: [`dokładność = 2 × ${fmtFixed(Z1_SE, 1)} = ${fmtInt(Math.round(Z * Z1_SE))}`, `dolna granica = ${fmtInt(Z1_EST)} − ${fmtInt(Math.round(Z * Z1_SE))} = ${fmtInt(Math.round(Z1_EST - Math.round(Z * Z1_SE)))}`],
  explanation: `Zakres od ${fmtInt(Math.round(Z1_LOW))} do ${fmtInt(Math.round(Z1_EST + Z * Z1_SE))} obejmuje prawdę w ok. 95% podpróbek.`,
  samples: { correct: fmtInt(Math.round(Z1_LOW)), wrong: fmtInt(Math.round(Z1_EST - Z1_SE)) },
};
const z1d: ChoiceTask = {
  kind: 'wybor', id: '5.22-z1d', title: 'Próba sesji',
  prompt: `Okazuje się, że podpróbkę losowano po sesjach: ${fmtPct(Z1_P)} sesji ze wszystkimi ich zdarzeniami. W próbie ${IS1} nadal ${ERR1}. Jaki będzie zakres oszacowania w porównaniu z policzonym?`,
  options: [
    { id: 'wezszy', text: 'węższy', correct: false, why: 'Kusi, bo sesji w próbie jest mniej niż zdarzeń i wygląda to na „porządniejszą” próbę. Ale mniej niezależnych jednostek to większa niepewność, nie mniejsza.' },
    { id: 'taki', text: 'taki sam', correct: false, why: `Kusi, bo liczba w próbie (${fmtInt(Z1_K)}) i szansa się nie zmieniły. Ale błędy jednej sesji wchodzą do próby razem, więc oszacowanie skacze bardziej niż przy losowaniu pojedynczych zdarzeń.` },
    { id: 'szerszy', text: 'szerszy', correct: true, why: 'Błędy skupiają się w sesjach, a losowano sesje: niezależne są sesje, nie zdarzenia, więc błąd standardowy rośnie.' },
  ],
  hints: ['Co jest teraz jednostką losowania?', 'Sesja z kilkoma błędami wchodzi do próby cała albo wcale.', `Przy rozkładzie ${SPLIT_BASE.map((c, i) => `${fmtInt(c)} × ${fmtInt(SPLIT_SIZES[i])}`).join(', ')} błąd standardowy to √(${fmtInt((1 - Z1_P) / Z1_P ** 2)} × ${fmtInt(splitSumSq(SPLIT_BASE))}) ≈ ${fmtInt(Math.round(seGroups(splitSumSq(SPLIT_BASE), Z1_P)))} zamiast ${fmtInt(Math.round(Z1_SE))}.`],
  explanation: 'Gdy losowano grupy, a zdarzenia skupiają się w grupach, błąd standardowy liczy się z sum po grupach i jest większy.',
  samples: { correct: ['szerszy'], wrong: ['taki'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '5.22-z1', title: 'Zakres dla liczby błędów w całej bazie',
  prompt: 'Przejdź od liczby w próbie do zdania dla zarządu: oszacowanie, błąd standardowy, zakres i wpływ schematu losowania.',
  intro: `Analiza za październik była robiona na podpróbce: każde zdarzenie wybrane skrótem \`event_id\` z szansą ${P1}. W podpróbce ${IS1} ${EV1} \`render_error\`.`,
  stages: [z1a, z1b, z1c, z1d],
  hints: ['Najpierw oszacowanie, potem jego błąd standardowy.', 'Zakres = oszacowanie ± 2 błędy standardowe.', 'Na końcu zastanów się, co było jednostką losowania.'],
  explanation: `Wynik: ok. ${fmtInt(Z1_EST)} błędów, zakres od ${fmtInt(Math.round(Z1_LOW))} do ${fmtInt(Math.round(Z1_EST + Z * Z1_SE))} przy próbie zdarzeń; przy próbie sesji szerszy.`,
};

// ── 2. Dokładność przy 3% ──
const Z2_K = 57, Z2_P = 0.03;
const Z2_SE = seEvents(Z2_K, Z2_P), Z2_ACC = Z * Z2_SE, P2 = fmtNum(Z2_P, 2), Q2 = fmtNum(1 - Z2_P, 2);
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.22-z2', title: 'Dokładność dla przycięć',
  prompt: `Podpróbka ${fmtPct(Z2_P)} zdarzeń zawiera ${fmtInt(Z2_K)} przycięć w Tunelu. Jaka jest dokładność (± 2 błędy standardowe) oszacowania liczby przycięć w Tunelu w całej bazie?`,
  answer: Z2_ACC, tolerance: 5, answerText: `± ${fmtFixed(Z2_ACC, 1)}`,
  mistakes: [
    { value: Z2_SE, tolerance: 5, message: 'To jeden błąd standardowy. Dokładność to dwa.' },
    { value: Z * Math.sqrt(Z2_K * (1 - Z2_P)), tolerance: 1, message: 'To dokładność liczby w próbie. Brakuje dzielenia przez szansę wylosowania.' },
  ],
  hints: ['Dokładność to dwa błędy standardowe oszacowania.', `Błąd standardowy = √(${fmtInt(Z2_K)} × ${Q2}) / ${P2}.`,
    `√(${fmtInt(Z2_K)} × ${Q2}) / ${P2} = ${fmtFixed(Z2_SE, 2)}; dokładność = 2 × ${fmtFixed(Z2_SE, 2)} = ${fmtFixed(Z2_ACC, 1)}`],
  solution: [`oszacowanie = ${fmtInt(Z2_K)} / ${P2} = ${fmtInt(estimate(Z2_K, Z2_P))}`, `błąd standardowy = √(${fmtInt(Z2_K)} × ${Q2}) / ${P2} = ${fmtFixed(Z2_SE, 2)}`, `dokładność = 2 × ${fmtFixed(Z2_SE, 2)} = ${fmtFixed(Z2_ACC, 1)}`],
  explanation: `Oszacowanie ${fmtInt(estimate(Z2_K, Z2_P))} przycięć z zakresem od ok. ${fmtInt(Math.round(estimate(Z2_K, Z2_P) - Z2_ACC))} do ${fmtInt(Math.round(estimate(Z2_K, Z2_P) + Z2_ACC))}: przy ${fmtInt(Z2_K)} zdarzeniach w próbie niepewność to ok. ${fmtPct(Z2_ACC / estimate(Z2_K, Z2_P))} oszacowania.`,
  samples: { correct: fmtNum(Z2_ACC, 1), wrong: fmtNum(Z2_SE, 1) },
};

// ── 3. Zero w próbie ──
const z3: NumericTask = {
  kind: 'liczbowe', id: '5.22-z3', title: 'Zero w podpróbce',
  prompt: `Typ \`shader_crash\` nie pojawił się ani razu w podpróbce ${fmtPct(Z1_P)} zdarzeń. Poniżej ilu zdarzeń w całej bazie najpewniej jest jego liczba (reguła trzech)?`,
  answer: ruleOfThreeBound(Z1_P), tolerance: 3, answerText: `${fmtInt(ruleOfThreeBound(Z1_P))} (dokładnie ${fmtInt(exactZeroBound(Z1_P))})`,
  mistakes: [
    { value: 0, tolerance: 0.5, message: `Zero w próbie nie znaczy zero w bazie: rzadkie zdarzenie łatwo przegapić przy szansie ${fmtPct(Z1_P)}.` },
    { value: 1 / Z1_P, tolerance: 3, message: 'To jedno zdarzenie przeskalowane wagą. Reguła trzech ma w liczniku 3, nie 1.' },
  ],
  hints: ['Reguła trzech z lekcji 5.10: przy zerze w próbie granica to 3 podzielone przez…', `…szansę wylosowania zdarzenia, czyli ${P1}.`, `3 / ${P1} = ${fmtInt(ruleOfThreeBound(Z1_P))}`],
  solution: [`granica = 3 / szansa = 3 / ${P1} = ${fmtInt(ruleOfThreeBound(Z1_P))}`, `Dokładnie: ${Q1} do potęgi liczby zdarzeń spada do 5% przy ${fmtInt(exactZeroBound(Z1_P))}.`],
  explanation: `Gdyby zdarzeń było ${fmtInt(ruleOfThreeBound(Z1_P))} albo więcej, zero w próbie zdarzałoby się w mniej niż 5% podpróbek.`,
  samples: { correct: fmtInt(ruleOfThreeBound(Z1_P)), wrong: fmtInt(1 / Z1_P) },
};

// ── 4. Szkic czy skalowanie ──
const z4: ChoiceTask = {
  kind: 'wybor', id: '5.22-z4', title: 'Szkic czy skalowanie', multiple: true,
  prompt: 'Którą liczbę policzysz szkicem na pełnej tabeli, a którą przeskalujesz z podpróbki? Zaznacz wszystkie poprawne pary.',
  options: [
    { id: 'zdarzenia', text: 'liczba zdarzeń `render_error` — skalowanie z podpróbki', correct: true, why: 'Liczba zdarzeń to suma: każde zdarzenie próby zastępuje 50 zdarzeń bazy.' },
    { id: 'hll', text: 'liczba unikalnych graczy z błędem — szkic HyperLogLog na całości', correct: true, why: 'Unikalnych nie da się skalować; HyperLogLog liczy ich na pełnej tabeli w małej pamięci.' },
    { id: 'kwantyle', text: 'p99 czasu klatki — szkic kwantyli na całości', correct: true, why: 'Skrajny percentyl z podpróbki opiera się na kilku wartościach, a szkic kwantyli na pełnej tabeli widzi wszystkie i odtwarza go z małym błędem kompresji.' },
    { id: 'unikalni50', text: 'liczba unikalnych graczy — skalowanie z podpróbki × 50', correct: false, why: 'Kusi, bo „to też liczba”. Ale gracz z wieloma zdarzeniami trafia do podpróbki prawie na pewno i liczy się 50 razy, więc wynik jest za duży (lekcja 5.21).' },
    { id: 'srednia-hll', text: 'średni czas klatki — szkic HyperLogLog', correct: false, why: 'Kusi, bo to szkic „do dużych tabel”. Ale HyperLogLog liczy unikalne identyfikatory, nie średnie; średnią da się zwyczajnie policzyć albo oszacować z podpróbki.' },
  ],
  hints: ['Zapytaj przy każdej liczbie: czy to suma, którą każdy wiersz próby reprezentuje 50 razy?', 'Unikalnych i skrajnych percentyli nie skaluje się z podpróbki.', 'Poprawne: skalowanie liczby zdarzeń, HyperLogLog dla unikalnych, szkic kwantyli dla p99.'],
  explanation: 'Sumy i liczby zdarzeń skalujemy wagą. Unikalnych i skrajne percentyle liczymy szkicem na pełnej tabeli.',
  samples: { correct: ['zdarzenia', 'hll', 'kwantyle'], wrong: ['zdarzenia', 'unikalni50'] },
};

// ── 5. Znajdź błąd ──
const Z5_DISTINCT = 83, Z5_W = 50;
const z5SeS = seGroups(splitSumSq(SPLIT_BASE), Z1_P);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.22-z5', title: 'Raport z podpróbki sesji',
  prompt: 'Które fragmenty raportu są błędne? Zaznacz wszystkie.',
  context: `Podpróbka to ${fmtPct(Z1_P)} sesji ze wszystkimi ich zdarzeniami. Szkic \`APPROX_COUNT_DISTINCT(uzytkownik)\` policzony na tej podpróbce dał ${fmtInt(Z5_DISTINCT)}.`,
  segments: [
    { id: 's1', text: `W podpróbce ${fmtPct(Z1_P)} sesji ${IS1} ${ERR1} renderowania,`, isError: false, why: 'To odczyt z próby.' },
    { id: 's2', text: `więc w miesiącu było ok. ${fmtInt(Z1_EST)};`, isError: false, why: `Oszacowanie ${fmtInt(Z1_K)} / ${P1} jest poprawne także przy próbie sesji: każda sesja ma szansę ${P1}.` },
    { id: 's3', text: `błąd standardowy to √(${fmtInt(Z1_K)}) / ${P1} = ${fmtInt(Math.round(Z1_NO_FPC))}, więc jesteśmy pewni wyniku co do ± ${fmtInt(Math.round((Z * Z1_NO_FPC) / 100) * 100)},`, isError: true,
      why: `Losowano sesje, a błędy skupiają się w sesjach. Błąd standardowy liczy się z sumy kwadratów błędów w sesjach: przy rozkładzie z lekcji ok. ${fmtInt(Math.round(z5SeS))}, czyli dokładność ok. ± ${fmtInt(Math.round((Z * z5SeS) / 10) * 10)}.` },
    { id: 's4', text: `a unikalnych graczy z błędem jest ${fmtInt(Z5_DISTINCT)} × ${fmtInt(Z5_W)} = ${fmtInt(Z5_DISTINCT * Z5_W)}.`, isError: true,
      why: 'Liczby unikalnych nie skaluje się wagą: gracz z błędami w kilku sesjach trafia do podpróbki sesji łatwiej, a i tak liczy się 50 razy. Szkic liczymy na pełnej tabeli.' },
  ],
  correctReasoning: `${ERR1} w próbie sesji ${verbFor(Z1_K, 'daje', 'dają', 'daje')} oszacowanie ${fmtInt(Z1_EST)}. Błąd standardowy liczymy z sum po sesjach (ok. ${fmtInt(Math.round(z5SeS))}), więc zakres to ok. ± ${fmtInt(Math.round((Z * z5SeS) / 10) * 10)}. Unikalnych graczy liczymy \`APPROX_COUNT_DISTINCT(uzytkownik)\` na pełnej tabeli.`,
  hints: ['Sprawdź każdą liczbę: skąd pochodzi i czy pasuje do schematu losowania.', 'Dwa fragmenty są błędne: jeden o niepewności, jeden o unikalnych.', 'Błędne: błąd standardowy liczony po zdarzeniach przy próbie sesji oraz skalowanie liczby unikalnych.'],
  explanation: 'Oszacowanie liczby jest dobre, ale jego niepewność trzeba liczyć po sesjach, a unikalnych nie skaluje się z podpróbki.',
  samples: { correct: ['s3', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
