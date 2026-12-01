/** Zadania 9.6: przewidywanie z tabeli współczynników, sens współczynnika „słaby”, dobór kodowania. */
import { fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, MethodTask, NumericTask, Task } from '../../engine/types';
import { MID, OBJ_MAX, OBJ_MIN, STRONG, WEAK, objects, stepNo } from './model';
import { L_SMALL, chartScene, plot, xOf, yOf, type DrawnLine } from './scene';

/** Tabela współczynników z zadań 1–2 (odniesienie: mocny sprzęt) i liczba obiektów (setki) z zadania 1. */
export const Z1 = { b0: 13, bx: 0.6, bw: 2.0, bi: 1.4, x: 7 } as const;
const n1 = (v: number): string => fmtNum(v, 1);
const full = Z1.b0 + Z1.bx * Z1.x + Z1.bw + Z1.bi * Z1.x;
const noInter = Z1.b0 + Z1.bx * Z1.x + Z1.bw;
const asStrong = Z1.b0 + Z1.bx * Z1.x;
const noWeak = Z1.b0 + Z1.bx * Z1.x + Z1.bi * Z1.x;
const gap0 = Z1.bw, gap5 = Z1.bw + Z1.bi * MID;

const z1demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () => {
    const lines: DrawnLine[] = [
      { h: STRONG, line: { intercept: Z1.b0, slope: Z1.bx } },
      { h: WEAK, line: { intercept: Z1.b0 + Z1.bw, slope: Z1.bx + Z1.bi } },
    ];
    const p = plot(8, 36, L_SMALL), sc = chartScene({ p, lines, names: (h) => (h === WEAK ? 'słaby' : 'mocny'), caption: 'Dwie proste z tabeli współczynników: niebieska to mocny sprzęt, pomarańczowa słaby. Pionowa kreska: sesja z liczbą obiektów z zadania.' });
    sc.actors.push(
      { kind: 'lines', id: 'kreska', series: [{ key: 'x', points: [[xOf(Z1.x), L_SMALL.bot, 0.1], [xOf(Z1.x), L_SMALL.top, 0.1]], color: 'ink', width: 1, opacity: 0.6, dashed: true }] },
      { kind: 'labels', id: 'podpis-kreski', items: [{ key: 'x', pos: [xOf(Z1.x), yOf(p, 33.5), 0.4], text: `${objects(Z1.x)} obiektów`, style: 'muted', anchor: 'left' }] },
    );
    return sc;
  },
};

const z1: NumericTask = {
  kind: 'liczbowe', id: '9.6-z1', title: 'Przewidywanie dla słabego sprzętu', unit: 'ms',
  prompt: `Model z interakcją, kategoria odniesienia: mocny sprzęt. Tabela współczynników: przesunięcie ${n1(Z1.b0)} ms; obiekty (setki) ${n1(Z1.bx)}; słaby ${n1(Z1.bw)}; obiekty × słaby ${n1(Z1.bi)}. Kolumna „słaby” to 1 dla słabego sprzętu i 0 dla mocnego, a „obiekty × słaby” to liczba obiektów razy ta kolumna. **Ile milisekund przewiduje model dla sesji na słabym sprzęcie z ${fmtNum(objects(Z1.x))} obiektami?**`,
  answer: full, tolerance: 0.05, answerText: `${n1(full)} ms`,
  mistakes: [
    { value: noInter, message: 'Pominięta kolumna interakcji: dla słabego sprzętu nachylenie to współczynnik obiektów plus współczynnik interakcji, a nie sam pierwszy.' },
    { value: asStrong, message: 'To przewidywanie dla mocnego sprzętu. Dla słabego kolumny „słaby” i „obiekty × słaby” mają być włączone.' },
    { value: noWeak, message: 'Pominięty współczynnik „słaby”: słaby sprzęt ma też własne przesunięcie.' },
  ],
  hints: [
    'Najpierw ustal, jakie wartości mają kolumny dla słabego sprzętu: „słaby” i „obiekty × słaby”.',
    `Wstaw: ${n1(Z1.b0)} + ${n1(Z1.bx)} × ${fmtNum(Z1.x)} + ${n1(Z1.bw)} × 1 + ${n1(Z1.bi)} × ${fmtNum(Z1.x)} × 1. Policz każdy składnik osobno.`,
    `${n1(Z1.b0)} + ${n1(Z1.bx * Z1.x)} + ${n1(Z1.bw)} + ${n1(Z1.bi * Z1.x)} = ${n1(full)}`,
  ],
  solution: [
    'przewidywanie = przesunięcie + współczynnik obiektów × obiekty + współczynnik „słaby” × słaby + współczynnik interakcji × obiekty × słaby',
    `przewidywanie = ${n1(Z1.b0)} + ${n1(Z1.bx)} × ${fmtNum(Z1.x)} + ${n1(Z1.bw)} × 1 + ${n1(Z1.bi)} × ${fmtNum(Z1.x)} × 1`,
    `${n1(Z1.b0)} + ${n1(Z1.bx * Z1.x)} + ${n1(Z1.bw)} + ${n1(Z1.bi * Z1.x)} = ${n1(full)} ms`,
    `Sprawdzenie: nachylenie słabego to ${n1(Z1.bx)} + ${n1(Z1.bi)} = ${n1(Z1.bx + Z1.bi)}, jego przesunięcie ${n1(Z1.b0)} + ${n1(Z1.bw)} = ${n1(Z1.b0 + Z1.bw)}, więc ${n1(Z1.b0 + Z1.bw)} + ${n1(Z1.bx + Z1.bi)} × ${fmtNum(Z1.x)} = ${n1(full)}.`,
  ],
  explanation: 'Dla słabego sprzętu obie kolumny 0/1 są włączone, więc jego prosta ma własne przesunięcie i własne nachylenie.',
  demo: z1demo,
  samples: { correct: fmtNum(full), wrong: fmtNum(noInter) },
};

const z2: ChoiceTask = {
  kind: 'wybor', id: '9.6-z2', title: 'Co znaczy współczynnik „słaby”',
  prompt: `W modelu z interakcją (odniesienie: mocny sprzęt) współczynnik „słaby” wynosi ${n1(Z1.bw)} ms, współczynnik obiektów ${n1(Z1.bx)}, a współczynnik interakcji ${n1(Z1.bi)}. **Co znaczy współczynnik „słaby”?**`,
  options: [
    { id: 'zero', correct: true, text: `Przy 0 obiektów słaby sprzęt miałby klatkę o ${n1(gap0)} ms dłuższą, ale to punkt poza danymi. Przy 500 obiektach różnica wynosi ${n1(gap5)} ms.`,
      why: `Tak: przy interakcji współczynnik kategorii to różnica w punkcie, gdzie kolumna liczbowa jest równa zero. Różnica sprzętów to ${n1(Z1.bw)} + ${n1(Z1.bi)} × obiekty (setki), więc przy 500 obiektach ${n1(Z1.bw)} + ${n1(Z1.bi)} × ${fmtNum(MID)} = ${n1(gap5)}.` },
    { id: 'srednio', correct: false, text: `Słaby sprzęt ma klatkę średnio o ${n1(Z1.bw)} ms dłuższą.`,
      why: `Kusi, bo tak czytaliśmy kolumnę 0/1 w kroku ${stepNo('kategoria')}: współczynnik to różnica średnich. Ale przy interakcji różnica zależy od liczby obiektów, a ten współczynnik opisuje ją tylko przy zerze obiektów.` },
    { id: 'malo', correct: false, text: `Różnica między sprzętami jest nieistotna, bo ${n1(Z1.bw)} ms to mało.`,
      why: 'Kusi, bo liczba jest mała. Ale to różnica w miejscu, w którym nie ma danych, więc nie mówi nic o tym, czy różnica jest istotna ani jak duża jest w prawdziwych sesjach.' },
    { id: 'nachylenie', correct: false, text: `Słaby sprzęt traci ${n1(Z1.bw)} ms na każde 100 obiektów.`,
      why: 'Kusi, bo ta sama liczba pojawia się jako nachylenie słabego sprzętu. Ale współczynnik „słaby” to przesunięcie, a nie nachylenie: o nachyleniu mówią współczynnik obiektów i współczynnik interakcji razem.' },
  ],
  hints: [
    'Wstaw do modelu obiekty = 0 i sprawdź, co zostaje z różnicy sprzętów.',
    `Czy w danych są sesje z zerem obiektów? Najmniej obiektów w danych to około ${fmtNum(objects(OBJ_MIN))}, najwięcej ${fmtNum(objects(OBJ_MAX))}.`,
    `Różnica sprzętów = współczynnik „słaby” + współczynnik interakcji × obiekty (setki). Przy 0: ${n1(Z1.bw)} + ${n1(Z1.bi)} × 0 = ${n1(gap0)}, ale to punkt poza danymi. Przy ${fmtNum(MID)}: ${n1(Z1.bw)} + ${n1(Z1.bi)} × ${fmtNum(MID)} = ${n1(gap5)}.`,
  ],
  explanation: 'Współczynnik kategorii przy interakcji to różnica w punkcie zero kolumny liczbowej. Gdy zero leży poza danymi, warto przesunąć je tam, gdzie dane są.',
  samples: { correct: ['zero'], wrong: ['srednio'] },
};

const z3: MethodTask = {
  kind: 'dobierz-metode', id: '9.6-z3', title: 'Jak zakodować sprzęt',
  prompt: 'Do każdego pytania zespołu dobierz, jak zapisać kategorię (sprzęt albo build) w modelu.',
  options: [
    { id: 'jedna', label: 'jedna prosta (bez sprzętu)' },
    { id: 'rownolegle', label: 'kolumna 0/1: proste równoległe' },
    { id: 'interakcja', label: 'kolumna 0/1 i interakcja: osobne nachylenia' },
    { id: 'dwie-kolumny', label: 'dwie kolumny 0/1 (trzy klasy), bez interakcji' },
  ],
  scenarios: [
    { id: 'a', correct: 'rownolegle', text: 'Po buildzie 1.5 sesje mają krótszą klatkę. Chcemy jednej liczby: o ile milisekund krócej, przy założeniu, że zysk jest taki sam przy każdej liczbie obiektów, a obiekty liczymy jako osobną kolumnę.',
      why: 'Kolumna 0/1 „nowy build” przesuwa całą prostą, a nachylenie obiektów zostaje wspólne. Współczynnik tej kolumny to szukany zysk.' },
    { id: 'b', correct: 'interakcja', text: 'Czy duże sceny spowalniają słabe karty bardziej niż mocne, czyli czy każda setka obiektów kosztuje słaby sprzęt więcej?',
      why: 'Pytanie, czy wpływ obiektów zależy od sprzętu, to pytanie o różnicę nachyleń, czyli o kolumnę interakcji.' },
    { id: 'c', correct: 'dwie-kolumny', text: 'Średnie czasu klatki trzech klas sprzętu.',
      why: 'Trzy klasy to dwie kolumny 0/1 z jedną klasą jako odniesieniem; przewidywania modelu są wtedy po prostu średnimi klas.' },
    { id: 'd', correct: 'jedna', text: 'Jaki jest ogólny związek obiektów z czasem klatki w całej populacji (do prognozy obciążenia)?',
      why: 'Do prognozy dla całej populacji wystarcza jedna prosta, z zastrzeżeniem, że jej nachylenie zależy od składu sprzętu w danych.' },
  ],
  hints: [
    'Zapytaj najpierw, czy w pytaniu w ogóle występuje podział na sprzęty, czy chodzi o jedną ogólną liczbę.',
    'Pytanie o to, czy efekt zmienia się z liczbą obiektów, wymaga osobnych nachyleń. Pytanie o same średnie klas liczb obiektów nie zawiera.',
    'a: kolumna 0/1 (proste równoległe); b: kolumna 0/1 i interakcja; c: dwie kolumny 0/1; d: jedna prosta.',
  ],
  explanation: 'Kolumna 0/1 przesuwa prostą, interakcja zmienia jej nachylenie, a kolumn jest tyle, ile klas bez klasy odniesienia.',
  samples: { correct: { a: 'rownolegle', b: 'interakcja', c: 'dwie-kolumny', d: 'jedna' }, wrong: { a: 'jedna', b: 'rownolegle', c: 'jedna', d: 'interakcja' } },
};

export const tasks: Task[] = [z1, z2, z3];
