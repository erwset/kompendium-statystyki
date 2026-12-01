import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, MethodTask, NumericTask, Task } from '../../engine/types';
import { A, ALPHA, B, C, RUNG_TEXT, SCEN, TASK_CHECKS, TASK_PRIOR, TOTAL, share, stages } from './model';
import { SENT_A_OLD, SENT_B_OLD, SENT_C_OLD, WEEKS_TXT, ciA, ciC, msAbs, pct1 } from './scene';

const c2 = (x: number): string => fmtFixed(x, 2), f1 = (x: number): string => fmtFixed(x, 1);

// ── 1. znajdź błąd: trzy zbyt mocne zdania ──
const z1: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.17-z1', title: 'Które zdania raportu są za mocne',
  prompt: 'Raport kwartalny ma cztery zdania. **Zaznacz te, które mówią więcej, niż pozwalają dowody.**',
  context: `Za zdaniem o buildzie stoi przerwany szereg bez losowego przydziału: skok ${c2(A.effect)} ms, przedział od ${c2(A.lo)} do ${c2(A.hi)} ms. Za zdaniem o cieniach stoi porównanie graczy, którzy sami włączyli wysokie cienie (p = ${fmtNum(B.p)}). Za zdaniem o dźwięku stoi test z losowym przydziałem: ${fmtSigned(C.diff, 2)} ms, przedział od ${fmtSigned(C.lo, 2)} do ${fmtSigned(C.hi, 2)} ms. Wszystkie analizy objęły tylko pełne tygodnie.`,
  segments: [
    { id: 's1', text: SENT_A_OLD, isError: true, why: '„Przyspieszył” podane jako fakt, bez przedziału, metody i założenia. Analiza bez losowego przydziału daje najwyżej „sugeruje”.' },
    { id: 's2', text: SENT_B_OLD, isError: true, why: 'Porównanie obserwacyjne z wyborem gracza: „powodują” jest nieuprawnione, a p nie usuwa zmiennej zakłócającej. Szczebel „zgodne z”.' },
    { id: 's3', text: SENT_C_OLD, isError: true, why: `Brak istotnej różnicy to nie brak wpływu: przedział sięga ${fmtSigned(C.hi, 2)} ms.` },
    { id: 's4', text: 'Wszystkie analizy liczono na pełnych tygodniach.', isError: false, why: 'To opis danych, nie wniosek przyczynowy, i zgadza się z kontekstem.' },
  ],
  correctReasoning: `Zdanie o buildzie powinno brzmieć „sugeruje” i mieć przedział (${ciA}), metodę i założenie. Zdanie o cieniach stać najwyżej na „zgodne z”, z drugim wyjaśnieniem: cienie włączają ci, którzy i tak grają dłużej. Zdanie o dźwięku powinno mówić „nie wykryto” i podać przedział (${ciC}). Zdanie o pełnych tygodniach jest w porządku.`,
  hints: [
    'Przy każdym zdaniu zapytaj, skąd pochodzi wynik: z eksperymentu, z metody z zastępstwem świata bez zmiany czy z porównania obserwacyjnego.',
    'Zdanie o cieniach stoi na porównaniu obserwacyjnym. Na który szczebel skali je stać?',
    'Pełny wniosek ma efekt, przedział, metodę, założenie i ograniczenie. Zdanie o buildzie nie ma przedziału ani metody, zdanie o cieniach twierdzi przyczynę z porównania, zdanie o dźwięku myli „nie wykryto” z „nie ma”. Zdanie o tygodniach tylko opisuje dane.',
  ],
  explanation: 'Trzy pierwsze zdania brzmią jak „wykazano”, choć dowody pozwalają odpowiednio na „sugeruje”, „zgodne z” i „nie wykryto, w granicach przedziału”.',
  samples: { correct: ['s1', 's2', 's3'], wrong: ['s1', 's2'] },
};

// ── 2. studium: przepisz trzy zdania ──
const ruleHints = (second: string): [string, string, string] => [
  'Najpierw ustal rodzaj dowodu, potem szukaj zdania, które ma właściwy szczebel.',
  second,
  'Poprawna wersja ma właściwe słowo ze skali, liczbę z jednostką, przedział (o ile jest), metodę i założenie albo drugie wyjaśnienie.',
];
const stA: ChoiceTask = {
  kind: 'wybor', id: '11.17-z2a', title: 'Zdanie A', prompt: `Przepisz: „${SENT_A_OLD}” (przerwany szereg, ${fmtInt(A.checks)} sprawdzianów przeszło, bez losowego przydziału).`,
  options: [
    { id: 'wyk', text: `Wykazano, że build ${A.build} skrócił czas klatki o ${msAbs(A.effect)} ms (p = ${fmtNum(A.pFake, 3)}).`, correct: false, why: `Kusi, bo są liczby i wartość p. Ale bez losowego przydziału nie ma „wykazano”, a p = ${fmtNum(A.pFake, 3)} pochodzi z testu fałszywych dat i nie mówi o sile efektu.` },
    { id: 'ok', text: `Przerwany szereg sugeruje, że build ${A.build} skrócił czas klatki w Arenie o ok. ${msAbs(A.effect)} ms (${ciA}), przy założeniu, że bez niego trend sprzed wdrożenia trwałby dalej; sprawdziany (fałszywe daty, Hol, metryki placebo) nie wskazały innej przyczyny; wynik dotyczy ${WEEKS_TXT} tygodni po wdrożeniu.`, correct: true, why: 'Szczebel „sugeruje”, efekt w ms, przedział, metoda, założenie, wynik sprawdzianów i ograniczenie.' },
    { id: 'naiwne', text: `Czas klatki po buildzie ${A.build} spadł o ${msAbs(A.naive)} ms.`, correct: false, why: 'Kusi, bo to prawda o danych. Ale to naiwne przed/po (lekcja 11.2): miesza efekt buildu z trendem, który i tak spadał.' },
    { id: 'mogl', text: `Build ${A.build} mógł mieć wpływ na czas klatki.`, correct: false, why: 'Kusi, bo brzmi ostrożnie. Ale jest za słabe jak na metodę z przedłużoną linią i sprawdziany, i nie mówi ani ile, ani skąd to wiemy.' },
  ],
  hints: ruleHints('Odrzuć wersje, które mówią „wykazano” bez losowego przydziału.'),
  explanation: 'Metoda z zastępstwem świata bez zmiany i sprawdziany, które przeszły, bez losowego przydziału: szczebel „sugeruje”.',
  samples: { correct: ['ok'], wrong: ['wyk'] },
};
const stB: ChoiceTask = {
  kind: 'wybor', id: '11.17-z2b', title: 'Zdanie B', prompt: `Przepisz: „${SENT_B_OLD}” (gracze sami włączali wysokie cienie).`,
  options: [
    { id: 'wydl', text: `Cienie wydłużają sesje o ${fmtNum(B.diffMin, 1)} min (p = ${fmtNum(B.p)}).`, correct: false, why: `Kusi, bo wartość p jest poniżej ${fmtNum(ALPHA)}. Ale porównanie z wyborem gracza nie pozwala na „wydłużają”; p mówi tylko o przypadku.` },
    { id: 'brak', text: 'Cienie nie mają wpływu na długość sesji.', correct: false, why: 'Kusi, bo skoro nie wiadomo, to może nic. Ale to inna nieuprawniona teza: dane o niej nic nie mówią.' },
    { id: 'zapal', text: 'Cienie wydłużają sesje u zapaleńców.', correct: false, why: 'Kusi, bo brzmi jak ostrożne zawężenie. Ale takiej analizy nikt nie zrobił, a „wydłużają” wciąż twierdzi przyczynę.' },
    { id: 'ok', text: `Gracze, którzy sami włączyli wysokie cienie, grają średnio o ${fmtNum(B.diffMin, 1)} min dłużej; to porównanie obserwacyjne, więc różnica jest zgodna z tym, że cienie wybierają głównie gracze, którzy i tak grają dłużej.`, correct: true, why: 'Opis różnicy bez słowa o przyczynie, nazwana metoda i drugie wyjaśnienie: szczebel „zgodne z”.' },
  ],
  hints: ruleHints('Odrzuć wersje, które mówią „wykazano” albo „nie ma” bez eksperymentu.'),
  explanation: 'Porównanie obserwacyjne z wyborem gracza: najwyżej „zgodne z”, z drugim wyjaśnieniem podanym wprost.',
  samples: { correct: ['ok'], wrong: ['wydl'] },
};
const stC: ChoiceTask = {
  kind: 'wybor', id: '11.17-z2c', title: 'Zdanie C', prompt: `Przepisz: „${SENT_C_OLD}” (losowy przydział 50/50, ${fmtSigned(C.diff, 2)} ms, ${ciC}).`,
  options: [
    { id: 'nie-ma', text: 'Dźwięk nie ma wpływu na wydajność.', correct: false, why: `Kusi, bo różnica nie jest istotna. Ale „nie wykryto” to nie „nie ma”: przedział dopuszcza wpływ do ${c2(C.hi)} ms.` },
    { id: 'ok', text: `W teście z losowym przydziałem nie wykryto wpływu dźwięku na czas klatki (${fmtSigned(C.diff, 2)} ms; ${ciC}); przedział 95% wyklucza wpływ większy niż ok. ${c2(C.hi)} ms.`, correct: true, why: 'Metoda, wynik z przedziałem i granica tego, co wykluczono.' },
    { id: 'pogarsza', text: `Dźwięk pogarsza wydajność o ${c2(C.diff)} ms.`, correct: false, why: 'Kusi, bo liczba pochodzi z danych. Ale przedział obejmuje zero, więc nawet kierunek jest niepewny.' },
    { id: 'nieudany', text: 'Wynik nieistotny, więc test był nieudany.', correct: false, why: 'Kusi, bo nie ma „efektu”. Ale test odpowiedział na pytanie: przedział wykluczył duży wpływ, a to użyteczna wiadomość.' },
  ],
  hints: ruleHints('Eksperyment był, ale „nie wykryto” to nie „nie ma”. Przedział mówi, jak duży efekt mógł się schować.'),
  explanation: 'Eksperyment pozwala mówić mocno, ale o braku efektu tylko w granicach przedziału.',
  samples: { correct: ['ok'], wrong: ['nie-ma'] },
};
const z2: Task = {
  kind: 'studium', id: '11.17-z2', title: 'Przepisz trzy zdania',
  prompt: 'Dla każdego zdania raportu wybierz wersję, która ma właściwy szczebel skali i części pełnego wniosku.',
  intro: 'Te same trzy zdania co w pytaniu lekcji. Każdy etap to jedno zdanie i cztery wersje do wyboru.',
  stages: [stA, stB, stC],
  hints: ruleHints('Odrzuć wersje, które mówią „wykazano” bez losowego przydziału albo „nie ma” bez przedziału.'),
  explanation: `A — ${RUNG_TEXT.sugeruje}, B — ${RUNG_TEXT.zgodne}, C — „nie wykryto” z przedziałem.`,
};

// ── 3. liczbowe: łączenie dwóch sprawdzianów ──
const TS = stages(TASK_PRIOR, TASK_CHECKS), [t0, t1, t2] = TS, [ca, cb] = TASK_CHECKS;
const ANS = share(t2) * 100;
const lineOf = (from: typeof t0, to: typeof t0, c: typeof ca): string =>
  `${fmtInt(from.work)} × ${fmtNum(c.sens)} = ${fmtInt(to.work)} i ${fmtInt(from.not)} × ${fmtNum(c.fa)} = ${fmtInt(to.not)}`;
const z3: NumericTask = {
  kind: 'liczbowe', id: '11.17-z3', title: 'Dwa niezależne sprawdziany', unit: '%',
  prompt: `Przekonanie przed danymi: ${fmtInt(TASK_PRIOR)} z ${fmtInt(TOTAL)} wdrożeń działa. Sprawdzian A: czułość ${fmtNum(ca.sens)}, fałszywe alarmy ${fmtNum(ca.fa)}. Sprawdzian B (niezależny): czułość ${fmtNum(cb.sens)}, fałszywe alarmy ${fmtNum(cb.fa)}. Oba przeszły. **Ile wynosi szansa, że wdrożenie działa (w procentach)?**`,
  answer: ANS, tolerance: 0.2, answerText: pct1(share(t2)),
  mistakes: [
    { value: share(t1) * 100, message: 'To szansa po samym sprawdzianie A. Sprawdzian B też przeszedł i trzeba go doliczyć.' },
    { value: ca.sens * cb.sens * 100, message: 'To iloczyn samych czułości, czyli szansa, że działające wdrożenie przejdzie oba sprawdziany, a nie szansa, że wdrożenie działa.' },
    { value: ((ca.sens * cb.sens) / (ca.sens * cb.sens + ca.fa * cb.fa)) * 100, message: `Pominięte przekonanie przed danymi: liczysz tak, jakby działających i niedziałających wdrożeń było po równo. Zacznij od ${fmtInt(TASK_PRIOR)} i ${fmtInt(TOTAL - TASK_PRIOR)} klocków.` },
    { value: (TASK_PRIOR / TOTAL) * 100, message: 'To przekonanie przed danymi. Sprawdziany przeszły, więc trzeba je zaktualizować.' },
  ],
  hints: [
    'Licz osobno klocki działających i niedziałających wdrożeń.',
    `Po sprawdzianie A: ${lineOf(t0, t1, ca)}.`,
    `Po sprawdzianie B: ${lineOf(t1, t2, cb)}; szansa = ${fmtInt(t2.work)} / ${fmtInt(t2.work + t2.not)} = ${pct1(share(t2))}.`,
  ],
  solution: [
    `działające po A = działające przed × czułość; niedziałające po A = niedziałające przed × odsetek fałszywych alarmów: ${lineOf(t0, t1, ca)}`,
    `po B: ${lineOf(t1, t2, cb)}`,
    `szansa = działające / wszystkie, które przeszły = ${fmtInt(t2.work)} / ${fmtInt(t2.work + t2.not)} = ${pct1(share(t2))}`,
  ],
  explanation: 'Dwa niezależne sprawdziany, każdy średnio mocny, podnoszą szansę z niecałej jednej trzeciej do ponad czterech piątych.',
  samples: { correct: fmtFixed(ANS, 1), wrong: fmtFixed(share(t1) * 100, 1) },
};

// ── 4. dobierz szczebel ──
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '11.17-z4', title: 'Który szczebel skali',
  prompt: 'Do każdej analizy dobierz najwyższy szczebel skali pewności, na jaki pozwala.',
  options: [{ id: 'zgodne', label: RUNG_TEXT.zgodne }, { id: 'sugeruje', label: RUNG_TEXT.sugeruje }, { id: 'wykazano', label: RUNG_TEXT.wykazano }],
  scenarios: [
    { id: 'a', text: `Losowy przydział 50/50 według skrótu identyfikatora, plan zapisany z góry, efekt ${f1(SCEN.a.eff)} ms (od ${f1(SCEN.a.lo)} do ${f1(SCEN.a.hi)} ms), powtórzony w drugim tygodniu.`, correct: 'wykazano', why: 'Losowy przydział z planem z góry i powtórzenie na innych danych: najwyższy szczebel.' },
    { id: 'b', text: `Różnica w różnicach z Holem, luka przed wdrożeniem stała, grupa placebo bez zmian, efekt ${f1(SCEN.b.eff)} ms (od ${f1(SCEN.b.lo)} do ${f1(SCEN.b.hi)} ms).`, correct: 'sugeruje', why: 'Zastępstwo świata bez zmiany i sprawdziany, które przeszły, ale bez losowego przydziału.' },
    { id: 'c', text: `Średnia z dwóch tygodni przed i dwóch po, p = ${fmtNum(SCEN.c.p, 3)}.`, correct: 'zgodne', why: 'Naiwne przed/po: mała wartość p nie wyklucza trendu ani innych zmian w tym samym czasie.' },
    { id: 'd', text: 'Korelacja między liczbą przycięć a odejściem graczy w jednym miesiącu.', correct: 'zgodne', why: 'Porównanie obserwacyjne bez zastępstwa świata bez zmiany: możliwa wspólna przyczyna i odwrócona przyczyna.' },
  ],
  hints: [
    'Szczebel zależy od rodzaju dowodu, nie od wartości p.',
    'Szukaj losowego przydziału; jeśli go nie ma, szukaj zastępstwa świata bez zmiany i sprawdzianów.',
    `a — losowy przydział z planem i powtórzenie: ${RUNG_TEXT.wykazano}; b — różnica w różnicach ze sprawdzianami: ${RUNG_TEXT.sugeruje}; c i d — naiwne przed/po i korelacja: ${RUNG_TEXT.zgodne}.`,
  ],
  explanation: 'O szczeblu decyduje to, czym zastąpiono świat bez zmiany i czy przydział był losowy.',
  samples: { correct: { a: 'wykazano', b: 'sugeruje', c: 'zgodne', d: 'zgodne' }, wrong: { a: 'sugeruje', b: 'sugeruje', c: 'wykazano', d: 'zgodne' } },
};

export const tasks: Task[] = [z1, z2, z3, z4];
