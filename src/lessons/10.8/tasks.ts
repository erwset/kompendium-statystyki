// Lekcja 10.8 — zadania: znajdź błąd, dwa liczbowe, dobierz metodę, predykcja na profilu dobowym.
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { WEEKLY_PATTERN, WEEKLY_RHYTHM } from '../../world';
import {
  CH_FULLDAYS, CH_REPORT, COMPLETE_TARGET, HOLIDAY_FACTOR, IMMEDIATE, NAIVE_SHARE, PAT_AFTER, PAT_BEFORE, PAT_SHIFT, SHARE_NEXT, UTC_CUT, ZONE,
  Z1_AFTER, Z1_AFTER_PAT, Z1_BEFORE, Z1_BEFORE_PAT, chHoliday, completenessAfter, dayPassed, eveningShare, shareVerdict, stepNo,
} from './model';
import { CAM_TASK, fmtCh, zoneScene } from './scene';

const ms = (v: number): string => fmtNum(v, 3);
const P = WEEKLY_PATTERN;
/** Średni dzień weekendu / średni dzień pn–pt (scenariusz b zadania 4: przed = 5 dni roboczych). */
const WEEKEND_VS_WORKWEEK = ((WEEKLY_RHYTHM[5] + WEEKLY_RHYTHM[6]) / 2) / (WEEKLY_RHYTHM.slice(0, 5).reduce((a, b) => a + b, 0) / 5);

const z1: FindErrorTask = {
  kind: 'znajdz-blad', id: '10.8-z1', title: 'Raport z niepełnym czwartkiem',
  prompt: 'Wskaż wszystkie błędne fragmenty wniosku.',
  context: `Build 1.7 wszedł we wtorek o 00:00. Raport w czwartek o 15:00: „Średni czas klatki w Arenie: przed (sob–pn) ${fmtFixed(Z1_BEFORE, 1)} ms, po (wt–czw) ${fmtFixed(Z1_AFTER, 1)} ms; poprawa o ${fmtFixed(Z1_BEFORE - Z1_AFTER, 1)} ms”. Czas klatki ma [[rytm tygodniowy]]: pn–czw ${fmtSigned(P[0])} ms, pt ${fmtNum(P[4])}, sob i nd ${fmtSigned(P[5])} ms względem średniej tygodnia, a w ciągu doby najdłuższą klatkę mają wieczory.`,
  segments: [
    { id: 's1', text: 'Przed: sobota–poniedziałek, po: wtorek–czwartek — po trzy dni, więc okna są porównywalne.', isError: true,
      why: `Ta sama liczba dni to nie ten sam skład: „przed” ma sobotę i niedzielę z wolniejszą klatką. Rytm w oknie przed: (${ms(P[5])} + ${ms(P[6])} − ${ms(-P[0])}) / 3 = ${ms(Z1_BEFORE_PAT)} ms, w oknie po ${ms(Z1_AFTER_PAT)} ms. Sam kalendarz daje ${ms(Z1_BEFORE_PAT - Z1_AFTER_PAT)} ms „poprawy”.` },
    { id: 's2', text: 'Czwartek liczę do 15:00 — to aktualne dane.', isError: true,
      why: 'Czwartek do 15:00 to [[niepełny dzień]]: brakuje wieczoru, gdy klatka jest najdłuższa, więc średnia czwartku wychodzi zaniżona.' },
    { id: 's3', text: 'Czas klatki to średnia z sesji, więc spóźnione dane nie mają znaczenia.', isError: true,
      why: `Spóźniają się sesje klientów bez sieci, często na słabszym sprzęcie z dłuższą klatką. Brakujące od ${fmtPct(1 - completenessAfter(10))} do ${fmtPct(1 - IMMEDIATE)} sesji świeżych dni nie jest losowe, więc średnia jest przesunięta (braki nielosowe wracają w części 14).` },
    { id: 's4', text: 'Daty liczę w czasie lokalnym graczy z Europy.', isError: false,
      why: 'Dobrze: doba w czasie graczy, więc wieczór nie przecieka do następnej doby UTC.' },
  ],
  correctReasoning: `Pełne tygodnie: wt–pn przed i wt–pn po, tylko pełne dni, odczyt dopiero wtedy, gdy kompletność przekroczy ${fmtPct(COMPLETE_TARGET)}. W pełnym tygodniu rytm tygodniowy się znosi. Tu sam kalendarz tłumaczy całą różnicę: ${ms(Z1_BEFORE_PAT - Z1_AFTER_PAT)} ms.`,
  hints: ['Jakie dni tygodnia są w każdym oknie porównania?', 'Której części doby brakuje czwartkowi o 15:00? A których sesji brakuje świeżym dniom?', 'Błędne są trzy fragmenty: skład dni, niepełny czwartek i spóźnione sesje. Poprawka: pełne tygodnie wt–pn, tylko pełne dni, odczyt po dojściu danych.'],
  explanation: `Trzy błędy okien porównania naraz: skład dni (sam kalendarz daje ${ms(Z1_BEFORE_PAT - Z1_AFTER_PAT)} ms), niepełny czwartek i nielosowo spóźnione sesje. Poprawny jest tylko wybór strefy czasowej.`,
  samples: { correct: ['s1', 's2', 's3'], wrong: ['s4'] },
};

const z2: NumericTask = {
  kind: 'liczbowe', id: '10.8-z2', title: 'Sam kalendarz w czasie klatki', unit: 'ms',
  prompt: `Czas klatki ma rytm tygodniowy: pn–czw ${fmtSigned(P[0])} ms, pt ${fmtNum(P[4])}, sob i nd ${fmtSigned(P[5])} ms względem średniej tygodnia. Okno przed = pn–czw, okno po = pt–nd. O ile średnia okna po różni się od średniej okna przed, gdy build nic nie zmienił? Podaj z dwoma miejscami po przecinku.`,
  answer: PAT_SHIFT, tolerance: 0.02, answerText: `${fmtSigned(PAT_SHIFT, 2)} ms`,
  mistakes: [
    { value: PAT_AFTER, message: 'To średnia rytmu w samym oknie po. Okno przed też odbiega od średniej tygodnia.' },
    { value: P[5] - P[0], message: 'To różnica dwóch dni (sobota − poniedziałek), a nie średnich okien.' },
  ],
  hints: ['Policz średnią rytmu w każdym oknie osobno.', `Średnia rytmu w oknie po: ${ms(PAT_AFTER)} ms; w oknie przed: ${ms(PAT_BEFORE)} ms.`,
    `różnica = ${ms(PAT_AFTER)} − (${ms(PAT_BEFORE)}) = ${ms(PAT_SHIFT)} ms`],
  solution: [
    `średnia rytmu po = (${fmtNum(P[4])} + ${fmtNum(P[5])} + ${fmtNum(P[6])}) / 3 = ${ms(PAT_AFTER)} ms`,
    `średnia rytmu przed = ${ms(PAT_BEFORE)} ms (wszystkie cztery dni mają ${fmtNum(P[0])})`,
    `różnica = średnia po − średnia przed = ${ms(PAT_AFTER)} − (${ms(PAT_BEFORE)}) = ${ms(PAT_SHIFT)} ms`,
  ],
  explanation: 'Okno złożone z innych dni tygodnia niż okno porównawcze mierzy kalendarz. W pełnych tygodniach rytm daje 0.',
  samples: { correct: fmtNum(PAT_SHIFT, 2), wrong: fmtNum(PAT_AFTER, 2) },
};

export const Z3_OBS = 2590, Z3_C = Math.round(completenessAfter(10) * 10000) / 10000;
const z3: NumericTask = {
  kind: 'liczbowe', id: '10.8-z3', title: 'Ile miała niedziela naprawdę',
  prompt: `Innego tygodnia, w poniedziałek o 10:00, w bazie jest ${fmtInt(Z3_OBS)} sesji z niedzieli. Kompletność doby odczytanej 10 godzin po jej końcu wynosi ${fmtPct(Z3_C, 2)} (jak w kroku ${stepNo('spoznione')}). Ile sesji miała ta niedziela naprawdę (szacunek)?`,
  answer: Z3_OBS / Z3_C, tolerance: 3, answerText: fmtInt(Z3_OBS / Z3_C),
  mistakes: [
    { value: Z3_OBS * Z3_C, message: 'Mnożysz zamiast dzielić: obserwowane to część całości, więc całość jest większa.' },
    { value: Z3_OBS * (2 - Z3_C), message: 'Dopisane sesje liczysz od obserwowanych, a brakująca część dotyczy całości.' },
  ],
  hints: ['obserwowane = całość × kompletność', 'Odwróć: całość = obserwowane / kompletność.', `szacunek = ${fmtInt(Z3_OBS)} / ${fmtNum(Z3_C, 4)} = ${fmtInt(Z3_OBS / Z3_C)}`],
  solution: [`szacunek = obserwowane / kompletność = ${fmtInt(Z3_OBS)} / ${fmtNum(Z3_C, 4)} = ${fmtInt(Z3_OBS / Z3_C)}`],
  explanation: 'Kompletność mówi, jaka część całości już jest w bazie, więc dzielimy przez nią. Taka poprawka działa od razu, bez czekania.',
  samples: { correct: fmtInt(Z3_OBS / Z3_C).replace(/\s/g, ''), wrong: fmtInt(Z3_OBS * Z3_C).replace(/\s/g, '') },
};

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '10.8-z4', title: 'Która reguła okna',
  prompt: 'Do każdej sytuacji dobierz regułę, która usuwa błąd okna porównania.',
  options: [
    { id: 'pelne-dni', label: 'tylko pełne dni' },
    { id: 'tygodnie', label: 'pełne tygodnie / te same dni tygodnia' },
    { id: 'kompletnosc', label: 'poczekaj na kompletność albo przelicz' },
    { id: 'strefa', label: 'doba w czasie graczy' },
    { id: 'swieto', label: 'wyłącz święto / porównaj z grupą bez święta' },
  ],
  scenarios: [
    { id: 'a', text: 'Raport o 9:00 z „dzisiejszymi” danymi.', correct: 'pelne-dni', why: `O 9:00 minęło dopiero ${fmtPct(dayPassed(9, 0))} sesji doby; w kroku 2 jeden taki dzień zmienił wynik z ${fmtCh(CH_FULLDAYS)} na ${fmtCh(CH_REPORT)}.` },
    { id: 'b', text: 'Przed = 5 dni roboczych, po = weekend.', correct: 'tygodnie', why: `Weekend ma średnio o ${fmtPct(WEEKEND_VS_WORKWEEK - 1)} więcej sesji niż średni dzień od poniedziałku do piątku: sam kalendarz udaje efekt.` },
    { id: 'c', text: 'Wczorajsza liczba błędów z klientów mobilnych jest o 30% niższa niż zwykle.', correct: 'kompletnosc', why: `Wczorajsza doba rano ma w bazie ok. ${fmtPct(completenessAfter(10))} danych przy ${fmtPct(1 - IMMEDIATE)} spóźnionych; klienci mobilni bez sieci spóźniają się częściej, więc braków może być dużo więcej.` },
    { id: 'd', text: 'Serwer w USA, doby liczone w UTC, wdrożenie o 00:00 UTC.', correct: 'strefa', why: `Dla graczy z UTC−${fmtInt(-ZONE)} od ${fmtInt(UTC_CUT)}:00 zaczyna się następna doba UTC: ${fmtPct(SHARE_NEXT, 1)} sesji trafia do złej doby, a wdrożenie wypada w środku ich wieczoru.` },
    { id: 'e', text: 'Okno po zawiera Boże Ciało w Polsce.', correct: 'swieto', why: `Jeden dzień wolny z ruchem × ${fmtNum(HOLIDAY_FACTOR)} dał w kroku 6 tygodniowi ${fmtCh(chHoliday(true))}: tyle, ile cały pierwotny raport.` },
  ],
  hints: ['Do każdej sytuacji zadaj pytanie: czego brakuje albo co jest nadmiarem w oknie?', 'Godzina raportu → dni; skład dni → tygodnie; braki z opóźnienia → kompletność.', 'a — pełne dni, b — pełne tygodnie, c — kompletność, d — doba graczy, e — święto.'],
  explanation: 'Każdy z pięciu błędów okna porównania ma własną regułę; razem tworzą listę kontrolną z kroku 7.',
  samples: { correct: { a: 'pelne-dni', b: 'tygodnie', c: 'kompletnosc', d: 'strefa', e: 'swieto' }, wrong: { a: 'pelne-dni', b: 'pelne-dni', c: 'pelne-dni', d: 'pelne-dni', e: 'pelne-dni' } },
};

const TRUTH_SHARE = eveningShare(UTC_CUT);
const z5: PredictTask = {
  kind: 'predykcja', id: '10.8-z5', title: 'Ile sesji przechodzi do następnej doby UTC',
  prompt: `Gracze z UTC−${fmtInt(-ZONE)}. Na scenie: ich profil dobowy, a kreska to granica doby UTC. **Jaka część ich dziennych sesji trafia w bazie liczonej w UTC do następnej doby?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: ['Która godzina lokalna to 00:00 UTC?', `Do następnej doby trafiają godziny od ${fmtInt(UTC_CUT)}:00 do północy — ale to godziny wieczornego szczytu.`, 'Zsumuj wysokości słupków od kreski do końca doby i podziel przez sumę wszystkich słupków.'],
  explanation: `Pięć godzin to ${fmtPct(NAIVE_SHARE)} doby, ale wieczorem ruch jest największy: te godziny niosą ${fmtPct(TRUTH_SHARE)} sesji.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = shareVerdict(g);
    const naive = Math.abs(g - 100 * NAIVE_SHARE) < Math.abs(g - 100 * TRUTH_SHARE);
    return {
      truthText: fmtPct(TRUTH_SHARE),
      verdict,
      comment: verdict === 'trafione' ? 'Dobrze: wieczorny szczyt waży więcej niż jego liczba godzin.'
        : naive ? `To wynik dla równie ruchliwych godzin (5 / 24). Wieczór niesie dużo więcej niż ${fmtPct(NAIVE_SHARE)} sesji.`
          : 'Patrz na wysokość słupków za kreską, a nie tylko na liczbę godzin.',
    };
  },
  demo: { params: [], init: () => ({}), view: () => zoneScene({ fromDay: 10, nDays: 1, utc: true, showBand: true, cam: CAM_TASK, caption: 'Profil dobowy graczy (czas lokalny). Godziny za kreską baza liczy już do następnej doby UTC.' }) },
  samples: { correct: Math.round(100 * TRUTH_SHARE), wrong: Math.round(100 * NAIVE_SHARE) },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
