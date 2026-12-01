// 13.1 — zadania.
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, krotnie } from '../../engine/format';
import type { CaseStudyTask, FindErrorTask, MethodTask, NumericTask, OrderTask, PredictTask, ChoiceTask, Task } from '../../engine/types';
import { mean, sum } from '../../stats/describe';
import { DEFAULT_CONFIG, DUR_BEFORE, RATE_BEFORE, RATE_RATIO, STREAM_DATA, breakEvenDur, drawPair, metricsOf, ratioVerdict } from './model';
import { WIDE_LAYOUT, sceneOf } from './scene';

// ─── 1. przycięcia na godzinę z trzech sesji ───
export const Z1 = [{ min: 10, cuts: 1 }, { min: 30, cuts: 2 }, { min: 20, cuts: 0 }] as const;
const z1Cuts = sum(Z1.map((s) => s.cuts)), z1Min = sum(Z1.map((s) => s.min));
export const Z1_ANSWER = z1Cuts / (z1Min / 60);
const z1Rates = Z1.map((s) => s.cuts / (s.min / 60));
const sessionsText = Z1.map((s) => `${fmtInt(s.min)} min i ${fmtCount(s.cuts, 'przycięcie', 'przycięcia', 'przycięć')}`).join('; ');
const z1: NumericTask = {
  kind: 'liczbowe', id: '13.1-z1', title: 'Przycięcia na godzinę z trzech sesji', unit: 'na godzinę',
  prompt: `Trzy sesje gracza na słabym sprzęcie: ${sessionsText}. Ile przycięć przypada na godzinę gry (suma przycięć / suma godzin)?`,
  answer: Z1_ANSWER, tolerance: 0.05, answerText: `${fmtFixed(Z1_ANSWER, 1)} na godzinę`,
  mistakes: [
    { value: mean(z1Rates), message: 'To średnia z temp poszczególnych sesji: każda sesja dostała równą wagę, a krótka sesja liczy się wtedy tyle co długa. Pytanie każe ważyć czasem: suma przycięć przez sumę godzin.' },
    { value: z1Cuts / Z1.length, message: 'To przycięcia na sesję. Mianownikiem ma być czas gry, nie liczba sesji.' },
    { value: Z1.filter((s) => s.cuts > 0).length / Z1.length, message: 'To odsetek sesji z co najmniej jednym przycięciem — inna metryka.' },
    { value: z1Cuts / z1Min, tolerance: 0.01, message: 'To przycięcia na minutę. Zamień minuty na godziny.' },
  ],
  hints: ['Policz osobno sumę przycięć i sumę czasu gry.', `Razem ${fmtCount(z1Cuts, 'przycięcie', 'przycięcia', 'przycięć')} w ${fmtInt(z1Min)} min.`, `${fmtInt(z1Min)} min = ${fmtInt(z1Min / 60)} h, więc ${fmtInt(z1Cuts)} / ${fmtInt(z1Min / 60)} = ${fmtFixed(Z1_ANSWER, 1)} na godzinę.`],
  solution: [
    `suma przycięć = ${Z1.map((s) => fmtInt(s.cuts)).join(' + ')} = ${fmtInt(z1Cuts)}`,
    `suma czasu = ${Z1.map((s) => fmtInt(s.min)).join(' + ')} = ${fmtInt(z1Min)} min = ${fmtInt(z1Min / 60)} h`,
    `przycięcia na godzinę = ${fmtInt(z1Cuts)} / ${fmtInt(z1Min / 60)} = ${fmtFixed(Z1_ANSWER, 1)}`,
  ],
  explanation: 'Tempo całości to suma zdarzeń przez sumę czasu obserwacji. Średnia temp sesji daje krótkim sesjom za duży głos.',
  samples: { correct: fmtFixed(Z1_ANSWER, 1), wrong: fmtFixed(mean(z1Rates), 2) },
};

// ─── 2. predykcja na scenie: sesje słabego sprzętu po 8 min ───
export const Z2_DUR = 8;
const R6 = DEFAULT_CONFIG.rateWeakAfter;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const PS_BEFORE = r3((RATE_BEFORE[0] * DUR_BEFORE) / 60), PS_Z2 = r3((R6 * Z2_DUR) / 60);
export const Z2_TRUTH = PS_Z2 / PS_BEFORE;
const z2Cfg = { ...DEFAULT_CONFIG, durWeakAfter: Z2_DUR };
const z2: PredictTask = {
  kind: 'predykcja', id: '13.1-z2', title: 'Ile razy więcej przycięć na sesję',
  prompt: `Na scenie: build 1.6 z tempem przycięć słabego sprzętu ${fmtNum(R6)} na godzinę (przed: ${fmtNum(RATE_BEFORE[0])}), a sesje słabego sprzętu po buildzie 1.6 trwają ${fmtInt(Z2_DUR)} min (przed: ${fmtInt(DUR_BEFORE)}). **Ile razy wzrosną przycięcia na sesję słabego sprzętu względem przed?**`,
  input: { type: 'number', min: 0, max: 4, step: 0.1, format: (v) => krotnie(v) },
  hints: ['Przycięcia na sesję zależą od tempa i od długości sesji.', `Przycięcia na sesję = tempo × długość / 60. Przed: ${fmtNum(RATE_BEFORE[0])} × ${fmtInt(DUR_BEFORE)} / 60 = ${fmtFixed(PS_BEFORE, 3)}.`, `Po: ${fmtNum(R6)} × ${fmtInt(Z2_DUR)} / 60 = ${fmtFixed(PS_Z2, 3)}; ${fmtFixed(PS_Z2, 3)} / ${fmtFixed(PS_BEFORE, 3)} = ${fmtFixed(Z2_TRUTH, 1)}.`],
  explanation: `Im bardziej zmiana skraca sesje, tym bardziej „na sesję” zaniża skutek. Przy ${fmtFixed(breakEvenDur(R6), 1)} min wzrost na sesję znika całkiem, choć tempo na godzinę jest ${krotnie(RATE_RATIO)} wyższe.`,
  reveal: (answer) => {
    const a = Number(answer), verdict = ratioVerdict(a, Z2_TRUTH, RATE_RATIO);
    return {
      truthText: krotnie(Z2_TRUTH), verdict,
      comment: Math.abs(a - RATE_RATIO) < 0.15 ? 'To wzrost tempa na godzinę. Na sesję wychodzi dużo mniej, bo sesja trwa krócej.' : `Przy ${fmtFixed(breakEvenDur(R6), 1)} min wzrost na sesję znika całkiem — mianownik „sesja” chowa skutek.`,
    };
  },
  demo: {
    params: [],
    init: (env) => { const p = drawPair(z2Cfg, env.rng(STREAM_DATA)); return { before: metricsOf(p.przed), after: metricsOf(p.po) }; },
    view: (s: { before: ReturnType<typeof metricsOf>; after: ReturnType<typeof metricsOf> }) => sceneOf({ layout: WIDE_LAYOUT, board: s, emphasize: ['m4', 'm6'], caption: 'Sesje słabego sprzętu po buildzie 1.6 trwają tu krócej niż w lekcji.' }),
  },
  samples: { correct: Math.round(Z2_TRUTH * 10) / 10, wrong: RATE_RATIO },
};

// ─── 3. dobierz metodę ───
const z3: MethodTask = {
  kind: 'dobierz-metode', id: '13.1-z3', title: 'Która metryka do którego pytania',
  prompt: 'Do każdego pytania dobierz metrykę, która na nie odpowiada.',
  options: [
    { id: 'tempo', label: 'suma przycięć / suma godzin gry' },
    { id: 'gracze', label: 'odsetek graczy z co najmniej jednym przycięciem w tygodniu' },
    { id: 'klasy', label: 'średni czas klatki po klatkach (łączny czas / liczba klatek), osobno w klasach sprzętu' },
    { id: 'mediana', label: 'mediana długości sesji' },
  ],
  scenarios: [
    { id: 'a', text: '„Czy po poprawce słaby sprzęt widzi rzadziej przycięcia?”', correct: 'tempo', why: 'Pytanie o częstość zdarzeń: liczymy przycięcia na czas, w którym mogły wystąpić, więc zmiana długości sesji nie zafałszuje wyniku.' },
    { id: 'b', text: '„Ilu graczy w ogóle zetknęło się z przycięciem?”', correct: 'gracze', why: 'Pytanie liczy ludzi, nie zdarzenia: jednostką jest gracz, a miarą — czy miał choć jedno przycięcie.' },
    { id: 'c', text: '„Czy renderer Areny jest szybszy, niezależnie od tego, kto gra?”', correct: 'klasy', why: 'Osobno w klasach sprzętu zmiana składu graczy nie przesuwa wyniku; zostaje sama szybkość renderowania.' },
    { id: 'd', text: '„Czy gracze po buildzie 1.6 krócej zostają w grze?”', correct: 'mediana', why: 'Długość sesji ma długi ogon (lekcja 1.3): kilka bardzo długich sesji ciągnie średnią, a mediana opisuje typową sesję.' },
  ],
  hints: ['Przy każdym pytaniu ustal najpierw, co jest jednostką: zdarzenie, gracz, klatka czy sesja.', 'Pytanie (b) liczy ludzi, a (c) chce wyniku bez wpływu składu sprzętu.', '(a) suma przycięć / suma godzin; (b) odsetek graczy; (c) czas klatki w klasach; (d) mediana długości sesji.'],
  explanation: 'Ta sama tabela daje cztery różne metryki — wybór wynika z pytania, nie z dostępnych kolumn.',
  samples: { correct: { a: 'tempo', b: 'gracze', c: 'klasy', d: 'mediana' }, wrong: { a: 'gracze', b: 'tempo', c: 'klasy', d: 'mediana' } },
};

// ─── 4. znajdź błąd w karcie metryki ───
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.1-z4', title: 'Karta metryki z raportu',
  prompt: 'Wskaż błędne pola karty metryki.',
  context: 'Analityk zapisał kartę metryki do raportu o buildzie 1.6 w Arenie.',
  segments: [
    { id: 's1', text: 'Metryka: średni FPS = AVG(fps) z tabeli klatek, gdzie fps = 1000 / czas_klatki_ms każdej klatki.', isError: true, why: 'To średnia [[chwilowy fps|chwilowych FPS]] po klatkach. Zawyża średni FPS, bo szybkie klatki są liczniejsze i „głosują” częściej. [[średni fps|Średni FPS]] = liczba klatek / czas (lekcja 12.8).' },
    { id: 's2', text: 'Okno: od wdrożenia (środa) do wczoraj (piątek).', isError: true, why: 'Niepełny tydzień: brak weekendu, więc rytm tygodnia miesza się z efektem buildu (lekcja 10.8).' },
    { id: 's3', text: 'Bez sesji z listy botów i kont testowych.', isError: false, why: 'Dobrze: ruch testowy nie jest ruchem graczy (lekcja 12.11).' },
    { id: 's4', text: 'Okres „po” = sesje od daty wdrożenia.', isError: true, why: 'Część sesji po dacie wdrożenia idzie jeszcze na starym kliencie; okres wyznacza wersja z rekordu (lekcja 12.11).' },
    { id: 's5', text: 'Jednostka: sesja, wynik osobno dla klas sprzętu.', isError: false, why: 'Dobrze: jednostka podana wprost, a podział na klasy chroni przed efektem składu.' },
  ],
  correctReasoning: 'Poprawna karta: średni FPS jako liczba klatek / czas gry, okno z pełnych tygodni, okres z wersji klienta zapisanej w rekordzie, bez ruchu testowego, jednostka i klasy sprzętu podane wprost.',
  hints: ['Sprawdź po kolei pola karty: co, jednostka, mianownik, okno, filtry.', 'Pomyśl, co o średnim FPS mówi lekcja 12.8, o oknie lekcja 10.8, a o wersji klienta lekcja 12.11.', 'Błędne: AVG(fps), okno środa–piątek, okres z daty wdrożenia. Poprawki: klatki / czas, pełne tygodnie, wersja z rekordu.'],
  explanation: 'Trzy pola karty są błędne: miara (średnia z FPS), okno (niepełny tydzień) i podział na okresy (data zamiast wersji klienta).',
  samples: { correct: ['s1', 's2', 's4'], wrong: ['s1', 's3'] },
};

// ─── 5. studium: nowe drzwi w Tunelu ───
export const Z5_PLAYERS = [{ name: 'A', n: 8, sec: 20 }, { name: 'B', n: 1, sec: 60 }, { name: 'C', n: 1, sec: 50 }] as const;
export const Z5_ANSWER = mean(Z5_PLAYERS.map((p) => p.sec));
const z5Passes = sum(Z5_PLAYERS.map((p) => p.n)), z5Total = sum(Z5_PLAYERS.map((p) => p.n * p.sec));
const z5Stage1: ChoiceTask = {
  kind: 'wybor', id: '13.1-z5-1', title: 'Pytanie decyzyjne',
  prompt: 'Które pytanie jest pytaniem decyzyjnym?',
  options: [
    { id: 'drzwi', text: '„Czy zostawić nowe drzwi, czy wrócić do starego układu — rozstrzyga czas przejścia typowego gracza.”', correct: true, why: 'Każda odpowiedź prowadzi do innego działania, a pytanie mówi, czym je rozstrzygnąć.' },
    { id: 'ile', text: '„Ile trwa przejście?”', correct: false, why: 'Kusi, bo jest konkretne i mierzalne. Ale żadna odpowiedź nie mówi, co zrobić z drzwiami.' },
    { id: 'cos', text: '„Czy coś się zmieniło w Tunelu?”', correct: false, why: 'Kusi, bo obejmuje wszystko. Ale jest za szerokie: zawsze coś się zmieni, a nie wiadomo, co rozstrzyga.' },
    { id: 'ladne', text: '„Czy nowe drzwi są ładniejsze?”', correct: false, why: 'Kusi, bo dotyczy drzwi. Ale wyglądu nie zmierzy telemetria ruchu.' },
  ],
  hints: ['Pytanie decyzyjne łączy każdą odpowiedź z innym działaniem.', 'Szukaj pytania, w którym pada działanie i to, co je rozstrzyga.', 'Tylko pytanie o drzwi wskazuje działanie (zostawić albo wrócić) i miarę (czas przejścia typowego gracza).'],
  explanation: 'Pytanie decyzyjne wskazuje działanie i miarę, która je rozstrzyga.',
  samples: { correct: ['drzwi'], wrong: ['ile'] },
};
const z5Stage2: NumericTask = {
  kind: 'liczbowe', id: '13.1-z5-2', title: 'Czas przejścia typowego gracza', unit: 's',
  prompt: `${fmtList(Z5_PLAYERS.map((p) => (p.n === 1 ? `gracz ${p.name} przeszedł raz w ${fmtInt(p.sec)} s` : `gracz ${p.name} przeszedł ${fmtInt(p.n)} razy po ${fmtInt(p.sec)} s`)))}. Ile wynosi średni czas przejścia **typowego gracza** (najpierw średnia każdego gracza, potem średnia graczy)?`.replace(/^g/, 'G'),
  answer: Z5_ANSWER, tolerance: 0.1, answerText: `${fmtFixed(Z5_ANSWER, 1)} s`,
  mistakes: [{ value: z5Total / z5Passes, message: 'To średnia po przejściach: gracz, który krąży, dostał tyle głosów, ile razy przeszedł. Pytanie każe najpierw uśrednić każdego gracza.' }],
  hints: ['Najpierw jedna liczba na gracza, dopiero potem średnia.', `Średnie graczy: ${fmtList(Z5_PLAYERS.map((p) => `${p.name} — ${fmtInt(p.sec)} s`))}.`, `(${Z5_PLAYERS.map((p) => fmtInt(p.sec)).join(' + ')}) / ${Z5_PLAYERS.length} = ${fmtInt(sum(Z5_PLAYERS.map((p) => p.sec)))} / ${Z5_PLAYERS.length} = ${fmtFixed(Z5_ANSWER, 1)} s`],
  solution: [`średnia gracza = suma jego czasów / liczba jego przejść: ${fmtList(Z5_PLAYERS.map((p) => `${p.name} — ${fmtInt(p.sec)} s`))}`, `średnia graczy = ${fmtInt(sum(Z5_PLAYERS.map((p) => p.sec)))} / ${Z5_PLAYERS.length} = ${fmtFixed(Z5_ANSWER, 1)} s`],
  explanation: `Jednostką jest gracz, więc każdy ma jeden głos. Średnia po przejściach (${fmtInt(z5Total)} / ${fmtInt(z5Passes)} = ${fmtNum(z5Total / z5Passes, 1)} s) mówi głównie o graczu A.`,
  samples: { correct: fmtFixed(Z5_ANSWER, 1), wrong: fmtNum(z5Total / z5Passes, 1) },
};
const z5Stage3: OrderTask = {
  kind: 'kolejnosc', id: '13.1-z5-3', title: 'Pola karty metryki po kolei',
  prompt: 'Ułóż pola karty metryki dla nowych drzwi w kolejności, w jakiej je ustalamy.',
  items: [
    { id: 'pytanie', text: 'pytanie decyzyjne: zostawić drzwi czy wrócić', why: 'Od decyzji zależy wszystko dalej: kogo i co mierzymy.' },
    { id: 'co', text: 'co liczymy: czas od wyjścia z Holu do wejścia do Areny', why: 'Zdarzenie musi mieć jasny początek i koniec, inaczej dwie osoby zmierzą co innego.' },
    { id: 'jednostka', text: 'jednostka: gracz', why: 'Decyzja dotyczy typowego gracza, nie przejścia — gracz, który krąży, nie może przeważyć.' },
    { id: 'agregacja', text: 'mianownik i agregacja: średnia gracza, potem średnia graczy', why: 'Wynika z jednostki: każdy gracz dostaje jeden głos.' },
    { id: 'okno', text: 'okno: 2 + 2 pełne tygodnie, wersja z rekordu', why: 'Pełne tygodnie usuwają rytm tygodnia, a wersja z rekordu — mieszanie klientów.' },
    { id: 'filtry', text: 'filtry: bez ruchu testowego, tylko przejścia bez teleportu', why: 'Na końcu wycinamy wiersze, które nie są tym, co zdefiniowaliśmy w polu „co liczymy”.' },
  ],
  hints: ['Zacznij od tego, czemu ma służyć liczba.', 'Po decyzji: co mierzymy, potem na kim, potem jak uśredniamy.', 'pytanie → co → jednostka → agregacja → okno → filtry.'],
  explanation: 'Karta idzie od decyzji do szczegółów: każde pole wynika z poprzedniego.',
  samples: { correct: ['pytanie', 'co', 'jednostka', 'agregacja', 'okno', 'filtry'], wrong: ['co', 'pytanie', 'jednostka', 'agregacja', 'okno', 'filtry'] },
};
const z5: CaseStudyTask = {
  kind: 'studium', id: '13.1-z5', title: 'Nowe drzwi w Tunelu',
  intro: 'Nowe drzwi w Tunelu mają skrócić przejście z Holu do Areny. Producent pyta: „Czy gracze szybciej docierają do Areny?”.',
  prompt: 'Zamień pytanie producenta w kartę metryki: pytanie decyzyjne, liczba, kolejność pól.',
  hints: ['Zacznij od decyzji.', 'Jednostką jest gracz.', 'Karta: pytanie, co, jednostka, agregacja, okno, filtry.'],
  explanation: 'Ten sam przepis co w lekcji: decyzja → co liczymy → jednostka → agregacja → okno → filtry.',
  stages: [z5Stage1, z5Stage2, z5Stage3],
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
