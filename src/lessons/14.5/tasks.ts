import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Env, FindErrorTask, ManipulationTask, NumericTask, Task } from '../../engine/types';
import { DEFAULT_SEED_145, M_STEPS, N_MISSING, WEEKS, coverageOf, rubinExample, STREAM_TASK3 } from './model';
import { P_DELTA, makeSimDemo, type SimState } from './sandbox';

// ───────────── zadanie 1: studium — porównaj przedziały po trzech metodach ─────────────
const S1 = {
  n: 2000, missing: 400,
  cc: { est: 8.2, lo: 8.05, hi: 8.35 }, mean: { est: 8.2, lo: 8.08, hi: 8.32 }, model: { est: 8.6, lo: 8.47, hi: 8.73 }, mi: { est: 8.6, lo: 8.42, hi: 8.78 },
};
type Iv = { est: number; lo: number; hi: number };
const s1 = (i: Iv): string => `${fmtNum(i.est, 1)} s [${fmtNum(i.lo, 2)}; ${fmtNum(i.hi, 2)}]`;
const width = (i: Iv): number => Number((i.hi - i.lo).toFixed(2));
const W_MI = width(S1.mi), W_MODEL = width(S1.model);
const WIDER = (W_MI / W_MODEL - 1) * 100;
const SEEN = S1.n - S1.missing;

const z1a: ChoiceTask = {
  kind: 'wybor', id: '14.5-z1a', title: 'Ten sam środek',
  prompt: 'Dlaczego pełne wiersze i wstawienie średniej dają ten sam środek?',
  options: [
    { id: 'powiela', text: 'Wstawienie średniej powiela średnią widocznych sesji, więc jej nie zmienia.', correct: true, why: 'Każda wstawiona wartość jest równa średniej widocznych, więc średnia wszystkich sesji wychodzi taka sama, niezależnie od mechanizmu braków.' },
    { id: 'przypadek', text: 'To przypadek tej próby.', correct: false, why: 'Kusi, bo dwie liczby bywają równe z przypadku. Ale tu nie ma przypadku: wstawiamy dokładnie średnią widocznych, więc środek zawsze się zgadza.' },
    { id: 'losowe', text: 'Bo braki są zupełnie losowe.', correct: false, why: 'Kusi, bo przy brakach zupełnie losowych średnia z pełnych wierszy jest dobra. Ale tu braki zależą od buildu, a środek zostaje ten sam przy każdym mechanizmie. To własność wstawiania średniej, nie braków.' },
  ],
  hints: ['Zastanów się, co dokładnie wstawiamy w puste miejsca.', 'Policz średnią po wstawieniu: do sumy widocznych dodajesz tyle średnich, ile jest braków.',
    `(${fmtInt(SEEN)} × ${fmtNum(S1.cc.est, 1)} + ${fmtInt(S1.missing)} × ${fmtNum(S1.cc.est, 1)}) / ${fmtInt(S1.n)} = ${fmtInt(SEEN * S1.cc.est + S1.missing * S1.cc.est)} / ${fmtInt(S1.n)} = ${fmtNum(S1.cc.est, 1)}`],
  explanation: 'Dodanie do sumy kilku kopii średniej nie zmienia średniej. Zmienia się tylko liczba sesji, a więc przedział.',
  samples: { correct: ['powiela'], wrong: ['przypadek'] },
};
const z1b: NumericTask = {
  kind: 'liczbowe', id: '14.5-z1b', title: 'O ile szerszy', unit: '%',
  prompt: 'O ile procent przedział wielokrotnego uzupełniania jest szerszy niż przedział wstawienia z modelu? Szerokość przedziału to różnica jego końców.',
  answer: WIDER, tolerance: 1, answerText: `${fmtNum(WIDER, 0)}%`,
  mistakes: [
    { value: ((W_MI - W_MODEL) / W_MI) * 100, message: 'Różnicę szerokości odnosisz do szerszego przedziału. Pytanie jest o to, o ile szerszy jest on od węższego.' },
    { value: (W_MI / W_MODEL) * 100, message: 'To iloraz szerokości jako odsetek. Pytanie dotyczy nadwyżki ponad szerokość węższego przedziału.' },
    { value: (W_MODEL / W_MI) * 100, message: 'To szerokość węższego przedziału jako odsetek szerszego, czyli odwrotny iloraz.' },
  ],
  hints: ['Najpierw policz szerokość każdego przedziału: górny koniec minus dolny.', `Szerokości to ${fmtNum(W_MODEL, 2)} s i ${fmtNum(W_MI, 2)} s.`,
    `${fmtNum(S1.mi.hi, 2)} − ${fmtNum(S1.mi.lo, 2)} = ${fmtNum(W_MI, 2)}, ${fmtNum(S1.model.hi, 2)} − ${fmtNum(S1.model.lo, 2)} = ${fmtNum(W_MODEL, 2)}; ${fmtNum(W_MI, 2)} / ${fmtNum(W_MODEL, 2)} = ${fmtNum(W_MI / W_MODEL, 2)}, czyli o ${fmtNum(WIDER, 0)}% więcej`],
  solution: [`szerokość z wielokrotnego uzupełniania = ${fmtNum(S1.mi.hi, 2)} − ${fmtNum(S1.mi.lo, 2)} = ${fmtNum(W_MI, 2)} s`, `szerokość z modelu = ${fmtNum(S1.model.hi, 2)} − ${fmtNum(S1.model.lo, 2)} = ${fmtNum(W_MODEL, 2)} s`,
    `${fmtNum(W_MI, 2)} / ${fmtNum(W_MODEL, 2)} = ${fmtNum(W_MI / W_MODEL, 2)}, czyli przedział jest szerszy o ${fmtNum(WIDER, 0)}%`],
  explanation: 'Szerszy przedział to cena za uczciwość: dolicza rozrzut między wersjami, czyli niewiedzę o brakujących wartościach.',
  samples: { correct: fmtNum(WIDER, 0), wrong: fmtNum(((W_MI - W_MODEL) / W_MI) * 100, 1) },
};
const z1c: ChoiceTask = {
  kind: 'wybor', id: '14.5-z1c', title: 'Który przedział do raportu',
  prompt: 'Który przedział podać w raporcie?',
  options: [
    { id: 'mi', text: 'Wielokrotne uzupełnianie, z dopiskiem o założeniu: braki zależą tylko od buildu.', correct: true, why: 'Środek jest poprawiony, a niepewność uwzględnia rozrzut w wersji i między wersjami. Dopisek mówi, od czego zależy wynik.' },
    { id: 'srednia', text: 'Wstawienie średniej, bo jest najwęższy, więc najdokładniejszy.', correct: false, why: `Kusi, bo wąski przedział wygląda na precyzyjny. Ale jest wąski, bo ${fmtInt(S1.missing)} wstawionych wartości udaje pomiary, a środek został za niski.` },
    { id: 'model', text: 'Wstawienie z modelu: ten sam środek, a węższy.', correct: false, why: 'Kusi, bo środek jest dobry, a węższy przedział brzmi lepiej. Ale wstawione wartości leżą na średnich grup i nie niosą niepewności, więc pokrycie takich przedziałów jest poniżej 95%.' },
    { id: 'pelne', text: 'Pełne wiersze, bo nic nie wymyślamy.', correct: false, why: 'Kusi, bo nie wstawiamy żadnych domysłów. Ale braki zależą od buildu, więc środek z pełnych wierszy jest przesunięty.' },
  ],
  hints: [`Który przedział uwzględnia, że ${fmtInt(S1.missing)} wartości to tylko domysł?`, 'Dwa przedziały mają ten sam środek. Różnią się sposobem liczenia niepewności.',
    `Wielokrotne uzupełnianie liczy niepewność z rozrzutu w wersji i między wersjami, więc jest o ${fmtNum(WIDER, 0)}% szersze niż z modelu. Przy wyniku trzeba dopisać założenie o brakach.`],
  explanation: 'Raport z braków zawiera środek, uczciwy przedział i założenie o mechanizmie braków.',
  samples: { correct: ['mi'], wrong: ['srednia'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '14.5-z1', title: 'Porównaj przedziały po trzech metodach',
  prompt: 'Trzy etapy: środek, szerokość przedziałów i wybór do raportu.',
  intro: `Czas ładowania Areny, ${fmtInt(S1.n)} sesji, w ${fmtInt(S1.missing)} brakuje czasu, a braki zależą od buildu (stary build 1.4 rzadziej raportuje). Wyniki: pełne wiersze ${s1(S1.cc)}; wstawienie średniej ${s1(S1.mean)}; wstawienie z modelu (build) ${s1(S1.model)}; wielokrotne uzupełnianie ${s1(S1.mi)}.`,
  stages: [z1a, z1b, z1c],
  hints: ['Porównaj środki i szerokości przedziałów czterech metod.', 'Środek mówi o obciążeniu, szerokość o uczciwości niepewności.', 'Środki: dwie metody dają inny środek niż dwie pozostałe; szerokość rośnie od wstawienia średniej do wielokrotnego uzupełniania.'],
  explanation: 'Wstawienie średniej nie zmienia środka i zwęża przedział. Wstawienie z modelu poprawia środek, ale zostawia przedział za wąski. Wielokrotne uzupełnianie poprawia środek i daje uczciwy przedział.',
};

// ───────────── zadanie 2: reguły Rubina ─────────────
const Z2 = { estimates: [20.1, 20.5, 20.3, 20.7], se: 0.2 };
const E2 = rubinExample(Z2.estimates, Z2.se), M2 = Z2.estimates.length, F2 = 1 + 1 / M2;
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.5-z2', title: 'Łączna niepewność',
  prompt: `Wielokrotne uzupełnianie dało ${fmtNum(M2)} wersje danych. Średni czas klatki w wersjach: ${Z2.estimates.slice(0, -1).map((v) => fmtNum(v, 1)).join('; ')} i ${fmtNum(Z2.estimates[M2 - 1], 1)} ms. Rozrzut w każdej wersji (błąd standardowy do kwadratu) wynosi ${fmtNum(E2.within, 2)}. **Ile wynosi łączna niepewność (kwadrat łącznego błędu standardowego) według [[reguły Rubina|reguł Rubina]]?**`,
  answer: E2.total, tolerance: 0.002, answerText: fmtFixed(E2.total, 4),
  mistakes: [
    { value: E2.within, tolerance: 0.001, message: 'To tylko rozrzut w wersji. Brakuje drugiej części: różnic między wersjami.' },
    { value: E2.within + E2.sumSquares / M2, tolerance: 0.001, message: 'Rozrzut między wersjami liczysz przez liczbę wersji i nie powiększasz go. Rozrzut próby dzieli się przez liczbę wersji − 1, a potem mnoży przez (1 + 1 / liczba wersji).' },
    { value: E2.within + F2 * (E2.sumSquares / M2), tolerance: 0.001, message: 'Czynnik jest, ale rozrzut między wersjami dzielisz przez liczbę wersji zamiast przez liczbę wersji − 1.' },
    { value: E2.within + E2.between, tolerance: 0.001, message: 'Brakuje czynnika (1 + 1 / liczba wersji): wersji jest skończenie wiele, więc rozrzut między nimi trzeba lekko powiększyć.' },
  ],
  hints: ['Najpierw policz rozrzut między wersjami, tak jak rozrzut próby.', `Rozrzut między wersjami wynosi ${fmtFixed(E2.between, 4)}.`,
    `${fmtNum(E2.within, 2)} + ${fmtNum(F2, 2)} × ${fmtNum(E2.sumSquares, 1)} / ${fmtNum(M2 - 1)} = ${fmtFixed(E2.total, 4)}`],
  solution: [
    `suma wyników = ${Z2.estimates.map((v) => fmtNum(v, 1)).join(' + ')} = ${fmtNum(Z2.estimates.reduce((a, b) => a + b, 0), 1)}, więc średnia = ${fmtNum(Z2.estimates.reduce((a, b) => a + b, 0), 1)} / ${fmtNum(M2)} = ${fmtNum(E2.mean, 1)}`,
    `odchylenia od średniej: ${E2.deviations.map((d) => fmtNum(d, 1)).join('; ')}, suma ich kwadratów = ${E2.deviations.map((d) => fmtNum(d * d, 2)).join(' + ')} = ${fmtNum(E2.sumSquares, 1)}`,
    `rozrzut między wersjami = ${fmtNum(E2.sumSquares, 1)} / ${fmtNum(M2 - 1)} = ${fmtFixed(E2.between, 4)}`,
    `niepewność = rozrzut w wersji + (1 + 1 / ${fmtNum(M2)}) × rozrzut między wersjami = ${fmtNum(E2.within, 2)} + ${fmtNum(F2, 2)} × ${fmtNum(E2.sumSquares, 1)} / ${fmtNum(M2 - 1)} = ${fmtFixed(E2.total, 4)}`,
  ],
  explanation: 'Łączna niepewność to rozrzut w wersji plus lekko powiększony rozrzut między wersjami. Pierwsza część to szum pomiaru, druga to niewiedza o brakach.',
  samples: { correct: fmtFixed(E2.total, 4), wrong: fmtNum(E2.within, 2) },
};

// ───────────── zadanie 3: manipulacja — δ przy braku zależnym od wartości ─────────────
const NEED = 90;
const demo3 = makeSimDemo({
  params: [P_DELTA], fixed: { mechanism: 'MNAR' }, compact: true, eager: true, stream: STREAM_TASK3,
  intro: `Awarie nie zapisują logu: wolniejsze sesje giną częściej. Przy każdym ustawieniu suwaka „Brakujące gorsze o” status pokazuje, w ilu z ${fmtInt(WEEKS)} tygodni przedział objął prawdę.`,
});
/** Pokrycie po przesunięciu o delta w 100 tygodniach ziarna domyślnego: najlepsze ustawienia i cały przedział spełniający warunek. */
let best3: { best: number; lo: number; hi: number; hits: number } | null = null;
function search3(): { best: number; lo: number; hi: number; hits: number } {
  if (best3) return best3;
  const env = makeEnv(DEFAULT_SEED_145, { delta: 0 }), d = demo3.init(env), ok: number[] = [];
  let best = P_DELTA.min!, hits = -1;
  for (let v = P_DELTA.min!; v <= P_DELTA.max! + 1e-9; v += P_DELTA.step!) {
    const h = coverageOf(d.weeks!, d.truth, v).hits.shifted;
    if (h > hits) { hits = h; best = v; }
    if (h >= NEED) ok.push(v);
  }
  return (best3 = { best, lo: Math.min(...ok), hi: Math.max(...ok), hits });
}
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '14.5-z3', title: 'Dobierz przesunięcie przy brakach zależnych od wartości',
  prompt: `W piaskownicy braki zależą od samej wartości (awarie bez logu). Ustaw suwak „Brakujące gorsze o” tak, żeby przedział wielokrotnego uzupełniania objął prawdę w co najmniej ${fmtInt(NEED)} z ${fmtInt(WEEKS)} tygodni.`,
  demo: demo3,
  get hints(): [string, string, string] {
    const w = search3();
    return ['Brakujące sesje są gorsze, niż przewiduje model, więc przedział trzeba przesunąć w górę.', 'Szukaj w okolicy kilku milisekund. Patrz na status i wracaj do ustawień, przy których pokrycie rośnie.',
      `Warunek spełnia przesunięcie od ${fmtNum(w.lo, 1)} do ${fmtNum(w.hi, 1)} ms (w tym losowaniu); najlepsze wypada przy ${fmtNum(w.best, 1)} ms.`];
  },
  explanation: 'Wszystkie wersje danych są zaniżone tak samo, więc dopiero przesunięcie przywraca pokrycie. W praktyce nie znamy prawdziwego przesunięcia, dlatego raportuje się wynik dla kilku wartości, a nie jedno „poprawione”.',
  check: (state, _env: Env) => {
    const d = state as SimState, hits = coverageOf(d.weeks!, d.truth, d.delta).hits.shifted;
    return { ok: hits >= NEED, status: `pokrycie teraz ${fmtInt(hits)} / ${fmtInt(d.weeks!.length)}${hits >= NEED ? ': warunek spełniony.' : `, potrzeba co najmniej ${fmtInt(NEED)}.`}` };
  },
  get samples() { const w = search3(); return { correct: { delta: w.best }, wrong: { delta: 0 } }; },
};

// ───────────── zadanie 4: znajdź błąd ─────────────
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.5-z4', title: 'Raport z uzupełnionych braków',
  prompt: 'Zaznacz fragmenty raportu, które są błędne.',
  context: `Analityk raportuje średni czas klatki z tygodnia, w którym w ${fmtInt(N_MISSING)} sesjach brakuje czasu klatki, a braki zależą od klasy sprzętu.`,
  segments: [
    { id: 's1', text: 'Braki w czasie klatki uzupełniliśmy średnią z widocznych sesji.', isError: true, why: 'Wstawienie średniej zaniża rozrzut i nie naprawia obciążenia, gdy braki zależą od sprzętu: środek zostaje taki, jaki dały pełne wiersze.' },
    { id: 's2', text: 'Model uzupełniania używa klasy sprzętu, bo od niej zależą braki.', isError: false, why: 'Model musi znać kolumnę, od której zależą braki, żeby wstawić słabym sesjom wyższe czasy niż mocnym.' },
    { id: 's3', text: `Zrobiliśmy ${fmtInt(M_STEPS)} wersji i połączyliśmy je regułami Rubina.`, isError: false, why: 'Wersje różnią się w miejscach braków, a reguły Rubina dodają ten rozrzut do niepewności.' },
    { id: 's4', text: 'Dzięki temu wynik jest wolny od obciążenia niezależnie od przyczyny braków.', isError: true, why: 'Metoda usuwa obciążenie tylko wtedy, gdy braki zależą od widocznych kolumn. Gdy zależą od samej wartości, wszystkie wersje są zaniżone tak samo i potrzebna jest analiza wrażliwości na braki.' },
  ],
  correctReasoning: 'Wstawienie średniej nie poprawia środka i zaniża rozrzut, więc do braków zależnych od sprzętu trzeba modelu ze sprzętem. Wersje połączone regułami Rubina dają uczciwą niepewność. Wynik jest wolny od obciążenia tylko przy brakach zależnych od widocznych kolumn; przy brakach zależnych od samej wartości trzeba pokazać wrażliwość wyniku.',
  hints: ['Dwa fragmenty są błędne; jeden z nich wyciąga zbyt daleko idący wniosek.', 'Zwróć uwagę na słowo „niezależnie” w ostatnim zdaniu.', 'Błędne są pierwszy i ostatni fragment: wstawienie średniej oraz twierdzenie o wolności od obciążenia przy każdej przyczynie braków.'],
  explanation: 'Dobre są dwa środkowe fragmenty: model ze sprzętem i wielokrotne uzupełnianie z regułami Rubina. Błędne: wstawienie średniej i przekonanie, że wielokrotne uzupełnianie rozwiązuje każde braki.',
  samples: { correct: ['s1', 's4'], wrong: ['s2', 's3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
