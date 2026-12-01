/** Lekcja 13.S2 — zadania: studium (błąd shaderów na słabym sprzęcie), wagi, predykcja na tablicy, dobór metody, znajdź błąd. */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { chi2Sf } from '../../stats/dist';
import { BASE_RATE, BROKEN_LOSS, CRASH, DAY_N, PROPOSAL, WEEK_N, Z, marginOf, needOf, rowOf } from './model';
import { taskTableScene } from './scene';

const z2 = fmtNum(Z, 2);
// ───────────── zadanie 1: studium — błąd shaderów na słabym sprzęcie ─────────────
export const WEAK_SHARE = 0.25, WEAK_N = WEEK_N * WEAK_SHARE, SHADER = 0.02, SH_REQ = 0.5, SH_RATE2 = 0.15, SH_SEEN = 2480;
const n1 = WEAK_N * BASE_RATE;
export const E1 = 100 * Z * Math.sqrt(((SHADER * (1 - SHADER)) / n1) * (1 - BASE_RATE));            // 0,90 (z poprawką)
export const E1_NO_FPC = 100 * Z * Math.sqrt((SHADER * (1 - SHADER)) / n1);                        // 0,93
export const E1_WRONG = 100 * Z * Math.sqrt((SHADER * (1 - SHADER)) / (WEEK_N * BASE_RATE));        // 0,46
const n0 = (Z * Z * SHADER * (1 - SHADER)) / (SH_REQ / 100) ** 2, nF = n0 / (1 + n0 / WEAK_N);
/** Liczby pokazane w rachunku: poprawka liczona z pokazanej (zaokrąglonej) liczebności bez poprawki. */
export const N0_SHOWN = Math.round(n0), NF_SHOWN = Math.round(N0_SHOWN / (1 + N0_SHOWN / WEAK_N));   // 3 012 → 2 570
export const E2 = (100 * nF) / WEAK_N, E2_NO_FPC = (100 * n0) / WEAK_N;                              // 14,7 / 17,2
const exp3 = WEAK_N * SH_RATE2, out3 = WEAK_N - exp3, d3 = exp3 - SH_SEEN;
export const E3_IN = d3 ** 2 / exp3, E3 = E3_IN + d3 ** 2 / out3;                                    // 8,01 + 1,41 = 9,42
export const E3_P = chi2Sf(E3, 1), MORE_RATE = 0.2;                                                 // 0,002

const stage1: NumericTask = {
  kind: 'liczbowe', id: '13.S2-z1-e1', title: 'dokładność przy 5%', unit: 'pkt proc.',
  prompt: `**Jaka jest dokładność (połowa przedziału 95%, w punktach procentowych) przy ${fmtPct(BASE_RATE)} sesji słabego sprzętu?** Policz z poprawką na skończoną populację, jak w lekcji.`,
  answer: E1, tolerance: 0.03, answerText: `${fmtFixed(E1, 2)} pkt proc. (bez poprawki ${fmtFixed(E1_NO_FPC, 2)})`,
  mistakes: [{ value: E1_WRONG, message: `To dokładność dla całej próby ${fmtInt(WEEK_N * BASE_RATE)} sesji. Błąd shaderów dotyczy tylko słabego sprzętu, więc liczbą w mianowniku są sesje słabego sprzętu w próbie.` }],
  hints: [
    'Najpierw policz, ile sesji słabego sprzętu trafi do próby.',
    `${fmtInt(WEAK_N)} × ${fmtNum(BASE_RATE, 2)} = ${fmtInt(n1)} sesji słabego sprzętu w próbie.`,
    `dokładność = ${z2} × √(${fmtNum(SHADER, 2)} × ${fmtNum(1 - SHADER, 2)} / ${fmtInt(n1)}) × √(1 − ${fmtNum(BASE_RATE, 2)}) × 100 = ${fmtFixed(E1, 2)} pkt proc.`,
  ],
  solution: [
    `sesje w próbie = ${fmtInt(WEAK_N)} × ${fmtNum(BASE_RATE, 2)} = ${fmtInt(n1)}`,
    `dokładność = ${z2} × √(odsetek × (1 − odsetek) / liczba) × √(1 − częstość) = ${z2} × √(${fmtNum(SHADER, 2)} × ${fmtNum(1 - SHADER, 2)} / ${fmtInt(n1)}) × √(1 − ${fmtNum(BASE_RATE, 2)}) = ${fmtFixed(E1 / 100, 4)}, czyli ${fmtFixed(E1, 2)} pkt proc.`,
  ],
  explanation: `Wymóg to ±${fmtNum(SH_REQ, 1)} punktu, a przy ${fmtPct(BASE_RATE)} wychodzi prawie dwa razy więcej. Rzadki odsetek w podgrupie potrzebuje większej częstości niż odsetek awarii całej Stacji.`,
  samples: { correct: fmtNum(E1, 2), wrong: fmtNum(E1_WRONG, 2) },
};
const stage2: NumericTask = {
  kind: 'liczbowe', id: '13.S2-z1-e2', title: 'potrzebna częstość', unit: '%',
  prompt: `**Jaką częstość próbkowania (w %) trzeba ustawić dla słabego sprzętu, żeby dokładność wynosiła ±${fmtNum(SH_REQ, 1)} punktu?** Uwzględnij poprawkę na skończoną populację (${fmtInt(WEAK_N)} sesji).`,
  answer: E2, tolerance: 0.2, answerText: `${fmtFixed(E2, 1)}%`,
  mistakes: [{ value: E2_NO_FPC, message: 'To częstość bez poprawki na skończoną populację. Przy tak dużej części populacji w próbie poprawka wyraźnie zmniejsza potrzebną liczbę.' }],
  hints: [
    'Najpierw policz liczebność jak dla nieskończonej populacji, potem ją popraw.',
    `bez poprawki: ${z2}² × ${fmtNum(SHADER, 2)} × ${fmtNum(1 - SHADER, 2)} / ${fmtNum(SH_REQ / 100, 3)}² = ${fmtInt(N0_SHOWN)} sesji.`,
    `z poprawką: ${fmtInt(N0_SHOWN)} / (1 + ${fmtInt(N0_SHOWN)} / ${fmtInt(WEAK_N)}) = ${fmtInt(NF_SHOWN)}; ${fmtInt(NF_SHOWN)} / ${fmtInt(WEAK_N)} = ${fmtFixed((100 * NF_SHOWN) / WEAK_N, 1)}%.`,
  ],
  solution: [
    `potrzebna liczba = ${z2}² × odsetek × (1 − odsetek) / dokładność² = ${z2}² × ${fmtNum(SHADER, 2)} × ${fmtNum(1 - SHADER, 2)} / ${fmtNum(SH_REQ / 100, 3)}² = ${fmtInt(N0_SHOWN)}`,
    `z poprawką = liczba / (1 + liczba / populacja) = ${fmtInt(N0_SHOWN)} / (1 + ${fmtInt(N0_SHOWN)} / ${fmtInt(WEAK_N)}) = ${fmtInt(NF_SHOWN)}`,
    `częstość = ${fmtInt(NF_SHOWN)} / ${fmtInt(WEAK_N)} = ${fmtFixed((100 * NF_SHOWN) / WEAK_N, 1)}%`,
  ],
  explanation: `Słaby sprzęt potrzebuje ok. ${fmtFixed(E2, 1)}% swoich sesji, czyli ${krotnie(E2 / (BASE_RATE * 100))} więcej niż ${fmtPct(BASE_RATE)}. Częstość można ustawić osobno dla tej grupy (z wagą przy rekordzie).`,
  samples: { correct: fmtFixed(E2, 1), wrong: fmtFixed(E2_NO_FPC, 1) },
};
const stage3: NumericTask = {
  kind: 'liczbowe', id: '13.S2-z1-e3', title: 'chi-kwadrat liczebności',
  prompt: `Ustawiono ${fmtPct(SH_RATE2)} dla słabego sprzętu. Oczekiwano ${fmtInt(exp3)} sesji w próbie, przyszło ${fmtInt(SH_SEEN)}. **Ile wynosi chi-kwadrat kontroli liczebności?** Pamiętaj o obu kategoriach: w próbie i poza próbą.`,
  answer: E3, tolerance: 0.02, answerText: fmtFixed(E3, 2),
  mistakes: [{ value: E3_IN, message: 'To tylko składnik „w próbie”. Sesje spoza próby też odbiegają od oczekiwań i dokładają swój składnik.' }],
  hints: [
    'Chi-kwadrat to suma po kategoriach: (obserwowane − oczekiwane)² / oczekiwane.',
    `Poza próbą oczekiwano ${fmtInt(out3)} sesji, a jest ${fmtInt(WEAK_N - SH_SEEN)}; różnica w obu kategoriach wynosi ${fmtInt(d3)}.`,
    `${fmtInt(d3)}² / ${fmtInt(exp3)} + ${fmtInt(d3)}² / ${fmtInt(out3)} = ${fmtFixed(E3_IN, 2)} + ${fmtFixed(E3 - E3_IN, 2)} = ${fmtFixed(E3, 2)}`,
  ],
  solution: [
    `w próbie: (${fmtInt(SH_SEEN)} − ${fmtInt(exp3)})² / ${fmtInt(exp3)} = ${fmtFixed(E3_IN, 2)}`,
    `poza próbą: (${fmtInt(WEAK_N - SH_SEEN)} − ${fmtInt(out3)})² / ${fmtInt(out3)} = ${fmtFixed(E3 - E3_IN, 2)}`,
    `chi-kwadrat = ${fmtFixed(E3_IN, 2)} + ${fmtFixed(E3 - E3_IN, 2)} = ${fmtFixed(E3, 2)}`,
  ],
  explanation: `Przy jednym stopniu swobody ${fmtFixed(E3, 2)} daje wartość p ok. ${fmtFixed(E3_P, 3)}: tyle sesji nie zginęło przypadkiem.`,
  samples: { correct: fmtFixed(E3, 2), wrong: fmtFixed(E3_IN, 2) },
};
const stage4: ChoiceTask = {
  kind: 'wybor', id: '13.S2-z1-e4', title: 'co sprawdzić najpierw',
  prompt: `Kontrola liczebności daje p = ${fmtFixed(E3_P, 3)} (brakuje ${fmtFixed((100 * d3) / exp3, 1)}% oczekiwanych sesji). **Co sprawdzić najpierw?**`,
  options: [
    { id: 'serwer', text: 'czy sampler gubi sesje, które kończą się błędem przed pierwszą wysyłką; porównać z licznikami serwera', correct: true, why: 'Brak sesji zależny od wyniku (błąd przed wysyłką) jest najgroźniejszy: zaniża właśnie mierzony odsetek błędów. Liczniki serwera widzą wszystkie sesje, więc pokażą, których brakuje.' },
    { id: 'nic', text: `nic, ${fmtFixed((100 * d3) / exp3, 1)}% różnicy to drobiazg`, correct: false, why: `Kusi, bo różnica wygląda na małą. Ale p = ${fmtFixed(E3_P, 3)} przy stałej kontroli to sygnał, a brakujące sesje mogą być właśnie tymi z błędem.` },
    { id: 'wiecej', text: `zwiększyć częstość do ${fmtPct(MORE_RATE)}`, correct: false, why: 'Kusi, bo większa próba daje większą dokładność. Ale usterka zostaje: gubione sesje dalej będą gubione, tylko w większej próbie.' },
    { id: 'wagi', text: `przeliczyć wynik z wagą 1 / ${fmtNum(SH_RATE2, 2)}`, correct: false, why: 'Kusi, bo wagi naprawiają nierówne szanse. Ale nie naprawią utraty zależnej od wyniku: zgubionych sesji z błędem w danych po prostu nie ma.' },
  ],
  hints: ['Pomyśl, które sesje najłatwiej zgubić i czy to zależy od mierzonego błędu.', 'Wagi i większa próba nie odzyskają rekordów, których nie ma.', 'Najpierw ustal, kogo brakuje: porównanie z licznikami serwera pokaże, czy giną sesje z błędem.'],
  explanation: 'Gdy próba traci rekordy, pierwsze pytanie brzmi: czy utrata zależy od tego, co mierzymy. Sesja, która pada przed pierwszą wysyłką, to dokładnie sesja z błędem shaderów.',
  samples: { correct: ['serwer'], wrong: ['wagi'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '13.S2-z1', title: 'Studium: błąd shaderów na słabym sprzęcie',
  intro: `Nowa metryka: odsetek sesji z błędem shaderów na słabym sprzęcie (ok. ${fmtPct(SHADER)}). Słaby sprzęt to ${fmtPct(WEAK_SHARE)} z ${fmtInt(WEEK_N)} sesji tygodniowo (${fmtInt(WEAK_N)}). Raport tygodniowy ma mieć dokładność ±${fmtNum(SH_REQ, 1)} punktu procentowego.`,
  prompt: 'Przeprowadź projekt samplera dla tej metryki: dokładność, potrzebna częstość, kontrola, reakcja na alarm.',
  hints: ['Liczebność liczymy w podgrupie, której dotyczy metryka.', 'Poprawka na skończoną populację: liczba / (1 + liczba / populacja).', 'Chi-kwadrat sumuje obie kategorie; po alarmie najpierw szukamy utraty zależnej od wyniku.'],
  explanation: 'To ta sama analiza co w lekcji: wymóg → dokładność → potrzebna częstość → kontrola liczebności → diagnoza utraty.',
  stages: [stage1, stage2, stage3, stage4],
};

// ───────────── zadanie 2: odsetek z próby ważonej ─────────────
export const Z2_T = 490, Z2_C = 3476, Z2_W = 1 / BASE_RATE;
export const Z2 = (100 * Z2_T) / (Z2_T + Z2_W * Z2_C), Z2_RAW = (100 * Z2_T) / (Z2_T + Z2_C);
const z2Task: NumericTask = {
  kind: 'liczbowe', id: '13.S2-z2', title: 'odsetek z próby ważonej', unit: '%',
  prompt: `Sesje z awarią w Tunelu zapisujemy w 100%, pozostałe w ${fmtPct(BASE_RATE)}. W próbie innego tygodnia: ${fmtInt(Z2_T)} sesji z awarią w Tunelu i ${fmtInt(Z2_C)} pozostałych. **Ile wynosi odsetek sesji z awarią w Tunelu w całej Stacji (w %)?**`,
  answer: Z2, tolerance: 0.01, answerText: `${fmtFixed(Z2, 2)}%`,
  mistakes: [{ value: Z2_RAW, tolerance: 0.1, message: 'To udział w próbie bez wag. Pozostałe sesje trafiły do próby z małą szansą, więc każda z nich reprezentuje wiele sesji Stacji.' }],
  hints: ['waga = 1 / szansa wylosowania.', `Każda sesja bez awarii w Tunelu reprezentuje ${fmtInt(Z2_W)} sesji Stacji.`, `${fmtInt(Z2_T)} / (${fmtInt(Z2_T)} + ${fmtInt(Z2_W)} × ${fmtInt(Z2_C)}) = ${fmtInt(Z2_T)} / ${fmtInt(Z2_T + Z2_W * Z2_C)} = ${fmtFixed(Z2, 2)}%`],
  solution: [
    `suma wag = ${fmtInt(Z2_T)} × 1 + ${fmtInt(Z2_C)} × ${fmtInt(Z2_W)} = ${fmtInt(Z2_T + Z2_W * Z2_C)}`,
    `odsetek = suma wag ze zdarzeniem / suma wszystkich wag = ${fmtInt(Z2_T)} / ${fmtInt(Z2_T + Z2_W * Z2_C)} = ${fmtFixed(Z2, 2)}%`,
  ],
  explanation: `Bez wag wyszłoby ${fmtFixed(Z2_RAW, 1)}%, prawie ${fmtInt(Math.round(Z2_RAW / Z2))} razy za dużo. Suma wag odtwarza liczbę sesji całego tygodnia.`,
  samples: { correct: fmtFixed(Z2, 2), wrong: fmtFixed(Z2_RAW, 1) },
};

// ───────────── zadanie 3: predykcja na tablicy wymagań ─────────────
const NEED_DAY = needOf('dzien', PROPOSAL);
export const Z3_TRUE = 100 * NEED_DAY.rate;
export function dayVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - Z3_TRUE);
  if (d <= 1) return 'trafione';
  if (Math.abs(g - 2 * BASE_RATE * 100) <= 1 || Math.abs(g - 30) <= 1) return 'daleko';   // „dwa razy dokładniej = dwa razy więcej”, 30%
  return d <= 4 ? 'blisko' : 'daleko';
}
const z3: PredictTask = {
  kind: 'predykcja', id: '13.S2-z3', title: 'częstość dla dziennego odsetka',
  prompt: `Dzienny odsetek awarii wynosi ok. ${fmtPct(CRASH)}, a dzień ma ${fmtInt(DAY_N)} sesji. Przy ${fmtPct(BASE_RATE)} sesji (${fmtInt(BASE_RATE * DAY_N)}) dokładność to ±${fmtFixed(marginOf('dzien', PROPOSAL), 2)} punktu procentowego. **Jaką częstość próbkowania sesji (w %) trzeba ustawić, żeby dzienny odsetek awarii mieścił się w wymogu ±${fmtNum(rowOf('dzien').req, 1)} punktu procentowego?** Losowanie sesji, z poprawką na skończoną populację (${fmtInt(DAY_N)} sesji dziennie).`,
  input: { type: 'number', min: 0, max: 50, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Ile razy dokładniej trzeba mierzyć? Jak liczebność zależy od dokładności?',
    `Dwa razy węższy wymóg (±${fmtNum(rowOf('dzien').req, 1)} zamiast ok. ±${fmtInt(marginOf('dzien', PROPOSAL))} punktów) wymaga ok. cztery razy więcej sesji, bo dokładność stoi w mianowniku do kwadratu.`,
    `${z2}² × ${fmtNum(CRASH, 2)} × ${fmtNum(1 - CRASH, 2)} / ${fmtNum(rowOf('dzien').req / 100, 3)}² = ${fmtInt(Math.round(NEED_DAY.n0))}; z poprawką ${fmtInt(Math.round(NEED_DAY.n))} z ${fmtInt(DAY_N)}.`,
  ],
  explanation: `Potrzeba ${fmtInt(Math.round(NEED_DAY.n))} sesji dziennie z ${fmtInt(DAY_N)}, czyli ${fmtFixed(Z3_TRUE, 1)}%.`,
  demo: { params: [], init: () => ({}), view: () => taskTableScene(PROPOSAL, `Pełna telemetria dla ${fmtPct(BASE_RATE)} sesji, losowanie sesji.`) },
  reveal: (answer) => {
    const g = Number(answer), v = dayVerdict(g);
    const base = `Bez poprawki potrzeba ${fmtInt(Math.round(NEED_DAY.n0))} sesji, ${krotnie(NEED_DAY.n0 / (BASE_RATE * DAY_N))} więcej niż ${fmtInt(BASE_RATE * DAY_N)}: dokładność stoi w mianowniku do kwadratu. Poprawka na skończoną populację obniża to do ${fmtInt(Math.round(NEED_DAY.n))}.`;
    const comment = Math.abs(g - 2 * BASE_RATE * 100) <= 1 ? `„Dwa razy dokładniej = dwa razy więcej” nie działa. ${base}` : v === 'trafione' ? `Dobrze. ${base}` : base;
    return { truthText: `${fmtFixed(Z3_TRUE, 1)}%`, verdict: v, comment };
  },
  samples: { correct: Math.round(Z3_TRUE * 10) / 10, wrong: 2 * BASE_RATE * 100 },
};

// ───────────── zadanie 4: dobierz metodę ─────────────
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '13.S2-z4', title: 'który strumień samplera',
  prompt: 'Do każdej potrzeby dobierz sposób zapisu danych.',
  options: [
    { id: 'gracze', label: `pełna telemetria dla ${fmtPct(BASE_RATE)} graczy (skrót z solą)` },
    { id: 'licznik', label: 'lekki licznik dla 100% sesji' },
    { id: 'rzadkie', label: '100% sesji z rzadkim zdarzeniem, waga zapisana w rekordzie' },
    { id: 'sesje', label: `${fmtPct(BASE_RATE)} sesji losowanych niezależnie` },
  ],
  scenarios: [
    { id: 'a', text: 'retencja D7 i lejki gracza', correct: 'gracze', why: 'Retencja i lejki potrzebują wszystkich sesji gracza; skrót identyfikatora gracza daje stałą decyzję na wszystkie jego sesje.' },
    { id: 'b', text: 'p99 czasu ładowania dziennie', correct: 'licznik', why: 'Czas ładowania to jedna liczba na sesję, więc można ją zapisać dla wszystkich; p99 z próby jest za mało dokładne.' },
    { id: 'c', text: 'pozycje graczy w ostatniej minucie przed awarią w Tunelu', correct: 'rzadkie', why: 'Takich sesji jest mało, a pozycje to ciężka telemetria: bierzemy wszystkie i zapisujemy szansę wylosowania przy rekordzie.' },
    { id: 'd', text: 'mapa gęstości ruchu w Arenie raz w tygodniu', correct: 'gracze', why: `Tysiące tras z ${fmtPct(BASE_RATE)} graczy wystarczą. ${fmtPct(BASE_RATE)} sesji losowanych niezależnie też dałoby dobrą mapę, ale rozbija dane gracza i wymaga osobnego strumienia; strumień graczy już istnieje.` },
  ],
  hints: ['Zapytaj przy każdej potrzebie: ile liczb na sesję i czy potrzebny jest cały gracz.', 'Jedna liczba na sesję mieści się w liczniku; rzadkie zdarzenie bierzemy w całości.', 'a: gracze; b: licznik; c: rzadkie z wagą; d: gracze (sesje niezależnie też by wystarczyły, ale rozbijają gracza).'],
  explanation: 'Trzy strumienie samplera odpowiadają trzem rodzajom potrzeb: liczba na sesję, cały gracz, rzadkie zdarzenie. Niezależne losowanie sesji nie jest potrzebne żadnej z nich.',
  samples: { correct: { a: 'gracze', b: 'licznik', c: 'rzadkie', d: 'gracze' }, wrong: { a: 'sesje', b: 'gracze', c: 'rzadkie', d: 'gracze' } },
};

// ───────────── zadanie 5: znajdź błąd ─────────────
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.S2-z5', title: 'specyfikacja samplera',
  prompt: 'Wskaż fragmenty specyfikacji, które są błędne.',
  context: 'Specyfikacja samplera.',
  segments: [
    { id: 's1', text: `Losujemy ${fmtPct(BASE_RATE)} sesji: \`RAND() < ${String(BASE_RATE)}\` przy starcie sesji.`, isError: true, why: 'Retencja i lejki wymagają całych graczy, a `RAND()` daje decyzję bez powtarzalności. Potrzebny skrót identyfikatora gracza z solą (lekcja 5.5).' },
    { id: 's2', text: 'Sesje z awarią w Tunelu zapisujemy zawsze.', isError: false, why: 'Dobrze: to nadpróbkowanie rzadkich sesji; wymaga tylko zapisu wagi.' },
    { id: 's3', text: `W rekordzie nie zapisujemy szansy wylosowania, bo wiadomo, że ${fmtPct(BASE_RATE)}.`, isError: true, why: 'Sesje z awarią w Tunelu mają szansę 1, reszta inną. Bez zapisu wagi przy rekordzie nie da się jej odtworzyć (lekcja 5.11).' },
    { id: 's4', text: `Codziennie porównujemy liczbę graczy w próbie z ${fmtPct(BASE_RATE)} graczy z logów logowania.`, isError: false, why: 'Dobrze, ale nie wystarcza: liczebność słabo wykrywa usterkę gubiącą małą grupę.' },
    { id: 's5', text: 'Skład próby sprawdzamy raz na kwartał.', isError: true, why: 'Usterka gubiąca małą grupę wychodzi w składzie, a nie w liczebności, więc kontrola składu musi być stała, najlepiej codzienna (lekcja 5.23).' },
  ],
  correctReasoning: 'Losujemy graczy skrótem identyfikatora z solą; sesje z awarią w Tunelu zapisujemy zawsze; szansę wylosowania zapisujemy w każdym rekordzie; codziennie sprawdzamy liczebność i skład próby (nowi gracze, sprzęt, platforma) względem logów logowania.',
  hints: ['Czego wymaga retencja?', 'Co musi być w rekordzie, żeby policzyć wagę?', `Jak szybko kontrola wykryje utratę ${fmtPct(BROKEN_LOSS)} nowych graczy?`],
  explanation: 'Błędne są: losowanie sesji przez `RAND()`, brak szansy wylosowania w rekordzie i rzadka kontrola składu.',
  samples: { correct: ['s1', 's3', 's5'], wrong: ['s1', 's4'] },
};

export const tasks: Task[] = [z1, z2Task, z3, z4, z5];
