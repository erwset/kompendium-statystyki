import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, NumericTask, Task } from '../../engine/types';
import {
  AREA, CLUSTERS, CLUSTER_LAYOUT, N_CLUSTERED, N_SCATTER, PER_CLUSTER, RADIUS, RANGE_M, SD_MS, VAR_SHOWN,
  clusterIccShown, naiveSpread, routeFromIcc, spreadTheory,
} from './model';

const ICC = clusterIccShown(RANGE_M, RADIUS);
const DEFAULT = routeFromIcc(CLUSTERS, PER_CLUSTER, ICC);

// ───────────────────────────── 1. wybór: który zestaw ─────────────────────────────

const z1: ChoiceTask = {
  kind: 'wybor', id: '5.19-z1', title: `${fmtInt(N_CLUSTERED)} punktów skupionych czy ${fmtInt(N_SCATTER)} rozproszonych`,
  prompt: `Który zestaw da mniejszy błąd oszacowania średniego czasu klatki na podłodze Areny, jeśli [[zasięg korelacji]] wynosi ${fmtNum(RANGE_M)} m?`,
  options: [
    { id: 'grupki', text: `${fmtInt(N_CLUSTERED)} punktów w ${fmtInt(CLUSTERS)} grupkach o promieniu ${fmtNum(RADIUS)} m`, correct: false,
      why: `Kusi, bo punktów jest ${fmtInt(N_CLUSTERED / N_SCATTER)} razy więcej. Ale w grupce stoją one na tym samym „pagórku” pola i mówią to samo: efektywna liczebność to ${fmtInt(N_CLUSTERED)} / ${fmtFixed(DEFAULT.deffShown, 1)} = ${fmtFixed(DEFAULT.neff, 1)} niezależnych pomiarów.` },
    { id: 'rozrzucone', text: `${fmtInt(N_SCATTER)} punktów rozrzuconych losowo`, correct: true,
      why: `Każdy punkt trafia w losowe miejsce całej podłogi, więc rozrzucone punkty opisują różne miejsca, a nie ten sam pagórek: efektywna liczebność to ok. ${fmtInt(N_SCATTER)}, wobec ${fmtFixed(DEFAULT.neff, 1)} dla grupek.` },
    { id: 'tak-samo', text: 'Oba zestawy tak samo', correct: false,
      why: 'Kusi, bo oba zestawy mierzą ten sam teren. Ale mierzą go w różnej liczbie niezależnych miejsc, więc ich błędy różnią się wielokrotnie.' },
    { id: 'tylko-liczba', text: 'Zależy tylko od liczby punktów', correct: false,
      why: 'Kusi, bo ze wzorem na błąd standardowy dokładność rośnie z pierwiastkiem liczby punktów. Ale ten wzór zakłada punkty niezależne: liczba punktów liczy się w pełni tylko wtedy, gdy punkty opisują różne miejsca, a nie jeden pagórek.' },
  ],
  hints: [
    'Zastanów się, ile różnych miejsc podłogi opisuje każdy zestaw.',
    'Punkty jednej grupki stoją w odległości dużo mniejszej niż zasięg korelacji, więc powtarzają jedną informację.',
    `Grupki: korelacja wewnątrz grupki ${fmtFixed(ICC, 2)}, efekt schematu 1 + ${fmtInt(PER_CLUSTER - 1)} × ${fmtFixed(ICC, 2)} = ${fmtFixed(DEFAULT.deff, 1)}, efektywna liczebność ${fmtInt(N_CLUSTERED)} / ${fmtFixed(DEFAULT.deffShown, 1)} = ${fmtFixed(DEFAULT.neff, 1)}. Rozrzucone: ok. ${fmtInt(N_SCATTER)}.`,
  ],
  explanation: `Dokładność zależy od liczby niezależnych miejsc: rozrzucone punkty to ok. ${fmtInt(N_SCATTER)} takich miejsc, a ${fmtInt(N_CLUSTERED)} punktów w ${fmtInt(CLUSTERS)} grupkach — ok. ${fmtFixed(DEFAULT.neff, 0)}. Typowy rozrzut błędu wynosi ${fmtFixed(spreadTheory(CLUSTER_LAYOUT, RANGE_M, SD_MS), 2)} ms dla grupek i ${fmtFixed(naiveSpread(RANGE_M, SD_MS, N_SCATTER), 2)} ms dla rozrzuconych.`,
  samples: { correct: ['rozrzucone'], wrong: ['grupki'] },
};

// ───────────────────────────── 2. liczebność z rozrzutu ─────────────────────────────

const Z2_SPREAD = 0.52, Z2_SQ = Z2_SPREAD * Z2_SPREAD, Z2 = VAR_SHOWN / Z2_SQ;
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.19-z2', title: 'Ilu niezależnym pomiarom odpowiada rozmieszczenie', unit: 'pomiarów',
  prompt: `Zmienność pola na podłodze wynosi ${fmtFixed(VAR_SHOWN, 1)} ms², a rozrzut błędu oszacowania z pewnego rozmieszczenia punktów — ${fmtFixed(Z2_SPREAD, 2)} ms. Ilu niezależnym pomiarom odpowiada to rozmieszczenie? ([[efektywna liczebność]])`,
  answer: Z2, tolerance: 1, answerText: `${fmtFixed(Z2, 1)} pomiarów`,
  mistakes: [{ value: VAR_SHOWN / Z2_SPREAD, message: 'To zmienność podzielona przez rozrzut, bez podniesienia rozrzutu do kwadratu. We wzorze na błąd rozrzut stoi w kwadracie.' }],
  hints: [
    'Szukasz liczby niezależnych punktów, które dałyby taki sam rozrzut błędu.',
    'Dla niezależnych punktów: rozrzut błędu² = zmienność pola / liczba punktów. Odwróć to równanie.',
    `efektywna liczebność = zmienność pola / rozrzut błędu² = ${fmtFixed(VAR_SHOWN, 1)} / ${fmtFixed(Z2_SPREAD, 2)}² = ${fmtFixed(VAR_SHOWN, 1)} / ${fmtFixed(Z2_SQ, 4)} = ${fmtFixed(Z2, 1)}`,
  ],
  solution: [`rozrzut błędu² = ${fmtFixed(Z2_SPREAD, 2)} × ${fmtFixed(Z2_SPREAD, 2)} = ${fmtFixed(Z2_SQ, 4)}`, `efektywna liczebność = zmienność pola / rozrzut błędu² = ${fmtFixed(VAR_SHOWN, 1)} / ${fmtFixed(Z2_SQ, 4)} = ${fmtFixed(Z2, 1)}`],
  explanation: 'Ten rachunek działa dla każdego rozmieszczenia: wystarczy zmierzyć rozrzut błędu (na powtórzeniach albo z modelu) i znać zmienność pola.',
  samples: { correct: fmtFixed(Z2, 1), wrong: fmtFixed(VAR_SHOWN / Z2_SPREAD, 1) },
};

// ───────────────────────────── 3. liczebność z korelacji ─────────────────────────────

const G3 = 10, M3 = 50, ICC3 = 0.8, N3 = G3 * M3, DEFF3 = 1 + (M3 - 1) * ICC3, NEFF3 = N3 / DEFF3;
const z3: NumericTask = {
  kind: 'liczbowe', id: '5.19-z3', title: 'Efektywna liczebność z grupek', unit: 'pomiarów',
  prompt: `${fmtInt(G3)} grupek po ${fmtInt(M3)} punktów, [[korelacja wewnątrzgrupowa]] w grupce wynosi ${fmtFixed(ICC3, 1)}. Jaka jest efektywna liczebność?`,
  answer: NEFF3, tolerance: 0.3, answerText: `${fmtFixed(NEFF3, 1)} pomiarów`,
  mistakes: [
    { value: N3, tolerance: 1, message: 'To liczba punktów, jakby były niezależne. Punkty jednej grupki powtarzają się, więc niezależnych jest dużo mniej.' },
    { value: G3, tolerance: 0.3, message: 'Tyle jest grupek. Prawda jest trochę wyżej, bo punkty w grupce nie są idealnie takie same.' },
    { value: DEFF3, tolerance: 0.5, message: 'To efekt schematu. Efektywna liczebność to liczba punktów podzielona przez niego.' },
  ],
  hints: [
    'Najpierw policz, ile razy grupkowanie zwiększa wariancję (efekt schematu), potem podziel liczbę punktów.',
    'efekt schematu = 1 + (punktów w grupce − 1) × korelacja wewnątrz grupki; liczba wszystkich punktów to grupki razy punkty w grupce.',
    `efekt schematu = 1 + ${fmtInt(M3 - 1)} × ${fmtFixed(ICC3, 1)} = ${fmtFixed(DEFF3, 1)}; efektywna liczebność = ${fmtInt(N3)} / ${fmtFixed(DEFF3, 1)} = ${fmtFixed(NEFF3, 1)}`,
  ],
  solution: [`efekt schematu = 1 + (punktów w grupce − 1) × korelacja = 1 + ${fmtInt(M3 - 1)} × ${fmtFixed(ICC3, 1)} = ${fmtFixed(DEFF3, 1)}`, `efektywna liczebność = punkty / efekt schematu = ${fmtInt(N3)} / ${fmtFixed(DEFF3, 1)} = ${fmtFixed(NEFF3, 1)}`],
  explanation: `${fmtInt(N3)} punktów w ${fmtInt(G3)} grupkach to ok. ${fmtFixed(NEFF3, 0)} niezależnych pomiarów, o ${fmtFixed(NEFF3 - G3, 1)} więcej niż grupek. Granica to liczba grupek / korelacja = ${fmtInt(G3)} / ${fmtFixed(ICC3, 1)} = ${fmtFixed(G3 / ICC3, 1)}.`,
  samples: { correct: fmtFixed(NEFF3, 1), wrong: fmtInt(N3) },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const NAIVE_SHOWN = Number(naiveSpread(RANGE_M, SD_MS, N_CLUSTERED).toFixed(2)), TRUE_SPREAD = spreadTheory(CLUSTER_LAYOUT, RANGE_M, SD_MS), DIFF_SEEN = 0.5;
const COVERED = (CLUSTERS * Math.PI * RADIUS * RADIUS) / AREA;
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.19-z4', title: 'Nowy build przyspieszył Arenę?',
  prompt: 'Zaznacz fragmenty wniosku analityka, które są błędne.',
  context: `Analityk porównuje czas klatki w Arenie przed i po nowym buildzie. W obu zestawach punkty pochodzą z pozycji graczy, którzy stali w ${fmtInt(CLUSTERS)} grupkach. Zasięg korelacji pola to ${fmtNum(RANGE_M)} m.`,
  segments: [
    { id: 's1', text: `Mamy ${fmtInt(N_CLUSTERED)} pomiarów czasu klatki z pozycji graczy w Arenie`, isError: false, why: 'To opis danych i nie ma w nim błędu.' },
    { id: 's2', text: `błąd standardowy średniej to ${fmtFixed(NAIVE_SHOWN, 2)} ms`, isError: true, why: `To błąd naiwny: liczy punkty jak niezależne. Punkty w grupkach się powtarzają, więc niezależnych jest ok. ${fmtFixed(routeFromIcc(CLUSTERS, PER_CLUSTER, ICC).neff, 0)}, a prawdziwy błąd to ok. ${fmtFixed(TRUE_SPREAD, 1)} ms.` },
    { id: 's3', text: `więc nowy build, który dał średnią o ${fmtFixed(DIFF_SEEN, 1)} ms niższą na podobnych ${fmtInt(N_CLUSTERED)} pomiarach, na pewno przyspieszył Arenę`, isError: true, why: `Wniosek wyciągnięty z błędu naiwnego. Prawdziwy typowy rozrzut różnicy dwóch takich zestawów to ok. ${fmtFixed(Math.SQRT2 * TRUE_SPREAD, 1)} ms, więc różnica ${fmtFixed(DIFF_SEEN, 1)} ms mieści się w szumie.` },
    { id: 's4', text: 'pomiary stoją gęsto, więc dobrze pokrywają podłogę', isError: true, why: `Gęsto nie znaczy wszędzie: ${fmtInt(CLUSTERS)} grupek o promieniu ${fmtNum(RADIUS)} m zajmuje najwyżej ${fmtInt(CLUSTERS)} × 3,1416 × ${fmtNum(RADIUS)}² = ${fmtFixed(COVERED * AREA, 1)} m² z ${fmtInt(AREA)} m², czyli ok. ${fmtPct(COVERED, 0)} podłogi.` },
  ],
  correctReasoning: `Punkty w grupkach powtarzają informację, więc błąd trzeba liczyć na grupkach: efektywna liczebność to ok. ${fmtFixed(routeFromIcc(CLUSTERS, PER_CLUSTER, ICC).neff, 0)}, a nie ${fmtInt(N_CLUSTERED)}. Przy takim błędzie różnica ${fmtFixed(DIFF_SEEN, 1)} ms niczego nie dowodzi, a grupki pokrywają niewielką część podłogi.`,
  hints: [
    'Szukaj zdań, które traktują punkty jako niezależne albo mylą liczbę punktów z pokryciem podłogi.',
    'Błąd standardowy ze wzoru odchylenie / √liczba punktów dotyczy punktów niezależnych. Czy punkty w grupkach są niezależne?',
    'Błędne są trzy zdania: o błędzie standardowym, o wniosku „na pewno” i o gęstym pokryciu podłogi.',
  ],
  explanation: 'Gęsta chmura w grupkach niesie niewiele niezależnych informacji. Wnioski o różnicy dwóch builów wymagają błędu liczonego na grupkach.',
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
