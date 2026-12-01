import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, NumericTask, Task } from '../../engine/types';
import { EFFECT, F_RULE, N, ODD_SHARE, WORLD0, expected, rnd } from './model';

// ─── zadanie 1: iloraz na innym przykładzie (czułość myszy) ───
export const Z1 = { shareA: 0.7, teleA: 18, shareB: 0.2, teleB: 16 } as const;
const z1Dt = Z1.teleA - Z1.teleB, z1Ds = rnd(Z1.shareA - Z1.shareB, 2), z1Answer = z1Dt / z1Ds;
const z1: NumericTask = {
  kind: 'liczbowe', id: '11.16-z1', title: 'Czułość myszy z losowego przydziału', unit: 'teleportów',
  prompt: `Domyślną czułość myszy przydzielono losowo. W grupie A (domyślnie wysoka czułość) ${fmtPct(Z1.shareA)} graczy gra z wysoką czułością i robi średnio ${fmtNum(Z1.teleA)} teleportów na sesję. W grupie B ${fmtPct(Z1.shareB)} gra z wysoką czułością i robi średnio ${fmtNum(Z1.teleB)} teleportów. Ile teleportów dodaje wysoka czułość graczowi, któremu domyślne ustawienie ją zmieniło?`,
  answer: z1Answer, tolerance: 0.05, answerText: `${fmtNum(z1Answer)} teleporty`,
  mistakes: [
    { value: z1Dt, message: 'To różnica teleportów między grupami, czyli wpływ samego przydziału. Przydział zmienił czułość tylko u części graczy, więc ta różnica jest za mała na jednego gracza.' },
    { value: z1Dt / Z1.shareA, message: 'Dzielisz przez odsetek z wysoką czułością w jednej grupie. Do przeliczenia potrzebna jest różnica odsetków między grupami.' },
    { value: z1Dt * z1Ds, message: 'Różnica odsetków ma stać w mianowniku: mnożenie jeszcze bardziej pomniejsza wynik.' },
  ],
  hints: [
    'Policz dwie różnice między grupami: różnicę średnich liczby teleportów i różnicę odsetków graczy z wysoką czułością.',
    `Teleportów jest o ${fmtNum(z1Dt)} więcej w grupie A, a odsetek z wysoką czułością różni się o ${fmtNum(z1Ds * 100)} punktów procentowych. Co z tymi dwiema liczbami zrobić, żeby dostać efekt na jednego gracza?`,
    `efekt = (średnia w A − średnia w B) / (odsetek z wysoką w A − odsetek z wysoką w B) = (${fmtNum(Z1.teleA)} − ${fmtNum(Z1.teleB)}) / (${fmtFixed(Z1.shareA, 2)} − ${fmtFixed(Z1.shareB, 2)}) = ${fmtNum(z1Dt)} / ${fmtFixed(z1Ds, 2)} = ${fmtNum(z1Answer)} teleporty`,
  ],
  solution: [
    'efekt = (średnia w A − średnia w B) / (odsetek z wysoką w A − odsetek z wysoką w B)',
    `efekt = (${fmtNum(Z1.teleA)} − ${fmtNum(Z1.teleB)}) / (${fmtFixed(Z1.shareA, 2)} − ${fmtFixed(Z1.shareB, 2)}) = ${fmtNum(z1Dt)} / ${fmtFixed(z1Ds, 2)} = ${fmtNum(z1Answer)} teleporty`,
  ],
  explanation: `Losowy przydział zmienił czułość tylko u części graczy (${fmtNum(z1Ds * 100)} punktów procentowych), więc różnica teleportów między grupami jest rozcieńczona. Dzielimy przez tę część, żeby dostać efekt na jednego gracza, któremu ustawienie się zmieniło.`,
  samples: { correct: fmtNum(z1Answer), wrong: fmtNum(z1Dt) },
};

// ─── zadanie 2: który przypadek jest instrumentem ───
const z2: ChoiceTask = {
  kind: 'wybor', id: '11.16-z2', title: 'Co może być instrumentem',
  prompt: 'Który z tych przypadków może służyć jako instrument dla pytania „czy czat głosowy wydłuża sesje”?',
  options: [
    { id: 'sluchawki', text: 'gracze, którzy kupili słuchawki z mikrofonem', correct: false, why: 'Kusi, bo słuchawki wiążą się z czatem. Ale kupno słuchawek to wybór gracza, a decydują się na nie zapaleńcy, którzy i tak grają dłużej. Instrument ma działać jak los, a nie jak wybór.' },
    { id: 'awaria', text: 'awaria serwerów czatu w sobotni wieczór', correct: false, why: 'Kusi, bo awaria jest przypadkowa. Ale sobotni wieczór sam zmienia długość sesji, więc ten przypadek działa na sesje drogą obok czatu.' },
    { id: 'serwery', text: 'przez dwa tygodnie czat był domyślnie włączony tylko na serwerach o nieparzystym numerze, a gracze trafiają na serwery losowo', correct: true, why: 'Tak: o domyślnym ustawieniu zdecydował numer serwera, a gracze trafiają na serwery losowo, więc to los. Jeśli serwery o nieparzystych numerach nie różnią się niczym poza domyślnym czatem, numer serwera nie ma innej drogi do długości sesji.' },
    { id: 'region', text: 'gracze z regionu, w którym czat jest popularniejszy', correct: false, why: 'Kusi, bo region wiąże się z czatem. Ale region wpływa na sesje wieloma drogami (pora dnia, łącze, sprzęt), a nie tylko przez czat.' },
  ],
  hints: [
    'Instrument ma działać jak los. Pytaj, kto albo co zdecydowało o czacie.',
    'Odrzuć przypadki, w których o czacie decyduje wybór gracza, i te, w których samo zdarzenie zmienia długość sesji obok czatu.',
    'Zostaje jedyny przypadek, w którym o domyślnym czacie zdecydował numer serwera, a gracze trafiają na serwery losowo.',
  ],
  explanation: 'Dobry instrument zmienia szansę na czat, nie wynika z wyboru gracza i nie ma innej drogi do długości sesji. Spełnia to tylko domyślne ustawienie wyznaczone numerem serwera przy losowym trafianiu na serwery.',
  samples: { correct: ['serwery'], wrong: ['sluchawki'] },
};

// ─── zadanie 3: znajdź błąd w opisie instrumentu ───
const E = expected(WORLD0);
const z3: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.16-z3', title: 'Opis instrumentu',
  prompt: 'Które fragmenty opisu są błędne?',
  context: `Instrument: losowe domyślne wysokie cienie u ${fmtPct(ODD_SHARE)} z ${fmtInt(N)} graczy.`,
  segments: [
    { id: 's1', text: `Odsetek z wysokimi cieniami: ${fmtPct(E.shareEven)} kontra ${fmtPct(E.shareOdd)}, więc instrument jest silny.`, isError: false, why: `Dobrze: różnica ${fmtNum(E.dShare * 100)} punktów procentowych przy ${fmtInt(N)} graczach to silny instrument, F pierwszego etapu wychodzi daleko powyżej ${fmtNum(F_RULE)}.` },
    { id: 's2', text: 'Domyślna zmiana obejmowała też nowy, dłuższy samouczek graficzny, ale to nieistotne.', isError: true, why: 'Samouczek też wpływa na czas sesji, a idzie drogą obok cieni. To łamie warunek (b): iloraz przypisze wpływ samouczka cieniom.' },
    { id: 's3', text: `Wynik ${fmtFixed(EFFECT, 0)} min dotyczy wszystkich graczy, także zapaleńców.`, isError: true, why: 'Wynik dotyczy graczy, którym domyślne ustawienie zmieniło cienie. Zapaleńcy mają wysokie cienie zawsze, więc instrument ich nie przestawia.' },
    { id: 's4', text: 'Bez instrumentu porównanie graczy z wysokimi i niskimi cieniami dałoby wynik zniekształcony przez zapaleńców.', isError: false, why: 'Dobrze: zapaleńcy wybierają wysokie cienie i grają dłużej, więc proste porównanie miesza ich wpływ z wpływem cieni.' },
  ],
  correctReasoning: `Odsetki ${fmtPct(E.shareEven)} i ${fmtPct(E.shareOdd)} pokazują silny instrument. Samouczek zmienia sesje obok cieni, więc instrument nie spełnia warunku (b). Iloraz przesunąłby się o wpływ samouczka podzielony przez różnicę odsetków (${fmtFixed(E.dShare, 2)}), tu o ${krotnie(1 / E.dShare, 0)} tyle, ile wynosi wpływ samouczka. Wynik ${fmtFixed(EFFECT, 0)} min dotyczy tylko graczy, którym domyślne ustawienie zmieniło cienie, a nie zapaleńców.`,
  hints: ['Czy ten sam błąd konfiguracji zmienił tylko cienie?', 'Kogo właściwie przestawia domyślne ustawienie: wszystkich graczy czy tylko niektórych?', 'Błędne: samouczek jako „nieistotny” (s2) i wynik przypisany wszystkim graczom (s3).'],
  explanation: 'Dwa warunki zawodzą: zmiana poza cieniami łamie warunek (b), a wynik dotyczy tylko graczy przestawionych przez instrument.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3];
