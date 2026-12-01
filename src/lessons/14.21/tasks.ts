import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, plural } from '../../engine/format';
import type { CaseStudyTask, MethodTask, NumericTask, Task } from '../../engine/types';
import { HAND_CLICKS_A, HAND_CLICKS_B, HAND_N, HORIZON, RATES, RATE_A, RATE_B, REF, REPS, equalSplitLoss, posterior, probBBest, stepNo } from './model';
import { repsDemo } from './sandbox';

/** Kliknięcia z ułamkiem: „24 kliknięcia”, „18,3 kliknięcia” (forma według liczby pokazanej). */
const clicksF = (x: number, d = 1): string => `${fmtNum(x, d)} ${plural(Math.round(x * 10 ** d) / 10 ** d, 'kliknięcie', 'kliknięcia', 'kliknięć', 'kliknięcia')}`;
const HALF = HORIZON / 2, DIFF = RATE_B - RATE_A, EQ = equalSplitLoss(HORIZON, RATES), BANDIT = Math.round(REF.regretMean);
const HAND_A = posterior(HAND_CLICKS_A, HAND_N), HAND_B = posterior(HAND_CLICKS_B, HAND_N);
const P_B = probBBest(HAND_A, HAND_B);

// ───────────── zadanie 1: strata przy równym podziale i przy bandycie ─────────────
const z1a: NumericTask = {
  kind: 'liczbowe', id: '14.21-z1a', title: 'Cena równego podziału', unit: 'kliknięć',
  prompt: `Odsetki kliknięć wynoszą ${fmtPct(RATE_A)} (A) i ${fmtPct(RATE_B)} (B), test obejmuje ${fmtInt(HORIZON)} graczy i dzieli ich po równo. **Ile kliknięć traci test A/B przez pokazywanie gorszego wariantu?**`,
  answer: EQ, tolerance: 0.5, answerText: `${fmtNum(EQ, 0)} kliknięć`,
  mistakes: [
    { value: HORIZON * DIFF, message: 'To różnica odsetków razy wszystkich graczy. Gorszy wariant ogląda tylko połowa graczy.' },
    { value: HALF * RATE_A, message: 'To kliknięcia, które gracze w A naprawdę zrobili. Strata to kliknięcia, które B dałby w ich miejsce ponad to, co zrobili.' },
  ],
  hints: ['Strata to gracze w gorszym wariancie razy różnica odsetków.', 'W gorszym wariancie jest połowa graczy, czyli tyle, ile zostaje po podzieleniu wszystkich przez dwa.',
    `strata = ${fmtInt(HALF)} × ${fmtFixed(DIFF, 2)} = ${fmtNum(EQ, 0)} kliknięć`],
  solution: ['strata = liczba graczy w gorszym wariancie × różnica odsetków', `liczba graczy w gorszym wariancie = ${fmtInt(HORIZON)} / 2 = ${fmtInt(HALF)}, różnica odsetków = ${fmtFixed(RATE_B, 2)} − ${fmtFixed(RATE_A, 2)} = ${fmtFixed(DIFF, 2)}`, `strata = ${fmtInt(HALF)} × ${fmtFixed(DIFF, 2)} = ${fmtNum(EQ, 0)} kliknięć`],
  explanation: `Każdy z ${fmtInt(HALF)} graczy w wariancie A dał średnio o ${fmtFixed(DIFF, 2)} kliknięcia mniej, niż dałoby B. Strata nie zależy od losowania: to rachunek na prawdziwych odsetkach.`,
  samples: { correct: fmtNum(EQ, 0), wrong: fmtNum(HORIZON * DIFF, 0) },
};
const z1b: NumericTask = {
  kind: 'liczbowe', id: '14.21-z1b', title: 'Strata bandyty', unit: 'kliknięć',
  prompt: `Na scenie naciśnij „Powtórz ${fmtInt(REPS)} razy”: bandyta z losowaniem Thompsona puszcza ${fmtInt(HORIZON)} graczy ${fmtInt(REPS)} razy od początku. **Ile wynosi jego średnia strata?** Odczytaj ją po zakończeniu obliczeń.`,
  answer: BANDIT, tolerance: 8, answerText: `ok. ${fmtNum(BANDIT, 0)} kliknięć (zwykle od ${fmtNum(REF.regretP10, 0)} do ${fmtNum(REF.regretP90, 0)} w jednym teście)`,
  mistakes: [
    { value: EQ, message: 'To strata równego podziału. Bandyta przesuwa graczy do lepszego wariantu, więc traci wyraźnie mniej.' },
    { value: 0, message: 'Bandyta nie wie z góry, który wariant jest lepszy, więc na początku pokazuje oba. Strata zerowa jest niemożliwa.' },
  ],
  hints: ['Strata bandyty jest wyraźnie mniejsza niż przy równym podziale, ale większa od zera.', 'Szukaj odczytu „strata: Thompson” i bierz średnią z powtórzeń, a nie wynik jednego przebiegu.',
    `Średnio w wielu powtórzeniach A dostaje ok. ${fmtInt(REF.pullsA)} graczy: strata = ${fmtInt(REF.pullsA)} × ${fmtFixed(DIFF, 2)} = ${clicksF(REF.pullsA * DIFF)}.`],
  solution: ['strata = liczba graczy w gorszym wariancie × różnica odsetków', `W powtórzeniach A dostaje średnio ok. ${fmtInt(REF.pullsA)} graczy zamiast ${fmtInt(HALF)}.`, `strata = ${fmtInt(REF.pullsA)} × ${fmtFixed(DIFF, 2)} = ${clicksF(REF.pullsA * DIFF)}`],
  explanation: `Średnia strata bandyty to ok. ${fmtPct(BANDIT / EQ)} straty równego podziału. W pojedynczym teście wychodzi różnie, bo pechowy początek potrafi zatrzymać wariant gorszy na dłużej.`,
  demo: repsDemo,
  samples: { correct: fmtNum(BANDIT, 0), wrong: fmtNum(EQ, 0) },
};
const ratio = EQ / BANDIT;
const z1c: NumericTask = {
  kind: 'liczbowe', id: '14.21-z1c', title: 'Ile razy mniej',
  prompt: `Równy podział traci ${fmtNum(EQ, 0)} kliknięć, a bandyta średnio ${fmtNum(BANDIT, 0)}. **Ile razy mniej traci bandyta?**`,
  answer: ratio, tolerance: 0.2, answerText: `${krotnie(ratio, 1)} (${fmtNum(EQ, 0)} / ${fmtNum(BANDIT, 0)})`,
  mistakes: [
    { value: 1 / ratio, message: 'To odwrotny iloraz: ile wynosi strata bandyty w stosunku do równego podziału. Pytanie jest o to, ile razy bandyta traci mniej.' },
    { value: EQ - BANDIT, message: 'To różnica strat w kliknięciach. Pytanie dotyczy ilorazu: ile razy jedna strata mieści się w drugiej.' },
  ],
  hints: ['Porównujemy dwie straty ilorazem, nie różnicą.', 'Dzielimy większą stratę przez mniejszą.', `${fmtNum(EQ, 0)} / ${fmtNum(BANDIT, 0)} = ${fmtNum(ratio, 1)}`],
  solution: [`ile razy mniej = strata równego podziału / strata bandyty = ${fmtNum(EQ, 0)} / ${fmtNum(BANDIT, 0)} = ${fmtNum(ratio, 1)}`],
  explanation: `Bandyta traci ${krotnie(ratio, 1)} mniej kliknięć. Ale to tylko jedna strona rachunku: w kroku ${stepNo('powtorzenia')} widać, że płaci za to słabszą wiedzą o gorszym wariancie.`,
  samples: { correct: fmtNum(ratio, 2), wrong: fmtNum(1 / ratio, 2) },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '14.21-z1', title: 'Porównaj stratę przy równym podziale i przy bandycie',
  intro: `W Holu testujemy zaproszenia A (${fmtPct(RATE_A)} kliknięć) i B (${fmtPct(RATE_B)}) na ${fmtInt(HORIZON)} nowych graczach. Trzy etapy: strata równego podziału, strata bandyty i porównanie.`,
  prompt: 'Policz stratę równego podziału, zmierz stratę bandyty i porównaj obie.',
  hints: ['Strata to gracze w gorszym wariancie razy różnica odsetków.', 'Bandyta przesuwa graczy do lepszego wariantu, więc gorszy dostaje ich mniej.', `Równy podział: ${fmtNum(EQ, 0)}, bandyta: ok. ${fmtNum(BANDIT, 0)}.`],
  explanation: 'Równy podział traci tyle, ile wynika z połowy graczy w gorszym wariancie. Bandyta traci kilka razy mniej, bo gorszy wariant dostaje coraz mniej graczy.',
  stages: [z1a, z1b, z1c],
};

// ───────────── zadanie 2: bandyta czy test A/B ─────────────
const z2: MethodTask = {
  kind: 'dobierz-metode', id: '14.21-z2', title: 'Bandyta czy test A/B',
  prompt: 'Do każdej sytuacji dobierz metodę: **bandyta** (przydział zmienia się w trakcie) albo **test A/B** (równy podział do końca).',
  options: [{ id: 'bandyta', label: 'bandyta' }, { id: 'ab', label: 'test A/B' }],
  scenarios: [
    { id: 'baner', text: 'Trzy wersje baneru świątecznej kampanii, która trwa 5 dni. Kliknięcie widać od razu.', correct: 'bandyta', why: 'Liczy się zysk w trakcie krótkiej kampanii, a wniosek na przyszłość jest zbędny, bo po świętach baner zniknie.' },
    { id: 'samouczek', text: 'Nowy samouczek: decyzja zostanie na lata, a trzeba pilnować metryki zabezpieczającej (awarie).', correct: 'ab', why: 'Potrzebny jest dokładny efekt i kontrola szkody. Bandyta przesuwa graczy według jednej metryki i zostawia mało graczy w wariancie, który mógłby zwiększać liczbę awarii.' },
    { id: 'miniaturki', text: 'Wybór jednej z 8 miniaturek mapy pokazywanej w lobby. Kliknięcie widać od razu.', correct: 'bandyta', why: 'Wiele wariantów i szybka informacja zwrotna. Bandyta szybko przestaje pokazywać słabe miniaturki, a dokładny rozmiar efektu nie jest potrzebny.' },
    { id: 'powrot', text: 'Zmiana, której skutek widać dopiero po 7 dniach (powrót gracza).', correct: 'ab', why: 'Bandyta potrzebuje szybkiej informacji zwrotnej. Gdy wynik przychodzi po tygodniu, przydziela na ślepo, a równy podział bez problemu poczeka na wynik.' },
  ],
  hints: ['Zastanów się, czy celem jest zysk teraz, czy wiedza na potem.', 'Sprawdź, czy wynik widać od razu, bo bandyta uczy się z każdego gracza.', 'Sprawdź, czy trzeba pilnować innych metryk niż ta, która steruje przydziałem.'],
  explanation: 'Bandyta pasuje, gdy celem jest zysk w trakcie, a wynik widać od razu. Test A/B pasuje, gdy celem jest wiedza o efekcie albo trzeba pilnować metryk zabezpieczających i wynik przychodzi z opóźnieniem.',
  samples: { correct: { baner: 'bandyta', samouczek: 'ab', miniaturki: 'bandyta', powrot: 'ab' }, wrong: { baner: 'ab', samouczek: 'bandyta', miniaturki: 'ab', powrot: 'bandyta' } },
};

// ───────────── zadanie 3: przekonanie i przydział Thompsona ─────────────
const stage = (id: string, title: string, prompt: string, answer: number, extra: Partial<NumericTask> & Pick<NumericTask, 'hints' | 'solution' | 'explanation' | 'answerText' | 'samples'>): NumericTask =>
  ({ kind: 'liczbowe', id, title, prompt, answer, tolerance: 0.5, ...extra });
const givenText = `Po ${fmtInt(2 * HAND_N)} graczach: A ma ${fmtInt(HAND_CLICKS_A)} kliknięć na ${fmtInt(HAND_N)} graczy, B ma ${fmtInt(HAND_CLICKS_B)} na ${fmtInt(HAND_N)}. Przekonanie wstępne to beta(1, 1).`;
const z3a = stage('14.21-z3a', 'Pierwszy parametr przekonania o B', `${givenText} **Ile wynosi pierwszy parametr przekonania o B?** (Przekonanie o B to beta(pierwszy parametr, drugi parametr).)`, HAND_B.a, {
  mistakes: [{ value: HAND_CLICKS_B, tolerance: 0.2, message: 'To same kliknięcia B. Do pierwszego parametru dochodzi jeszcze 1 z przekonania wstępnego.' }, { value: HAND_B.b, tolerance: 0.2, message: 'To drugi parametr (brak kliknięć). Pierwszy zawiera kliknięcia.' }],
  hints: ['W rozkładzie beta pierwszy parametr rośnie z kliknięciami.', 'Pierwszy parametr = 1 z przekonania wstępnego + liczba kliknięć B.', `pierwszy parametr = 1 + ${fmtInt(HAND_CLICKS_B)} = ${fmtInt(HAND_B.a)}`],
  solution: [`pierwszy parametr = 1 + kliknięcia B = 1 + ${fmtInt(HAND_CLICKS_B)} = ${fmtInt(HAND_B.a)}`], answerText: fmtInt(HAND_B.a),
  explanation: 'Przekonanie wstępne beta(1, 1) to jakby jedno wyobrażone kliknięcie i jeden wyobrażony brak kliknięcia. Dopiero do nich dodajemy prawdziwe dane.',
  samples: { correct: fmtInt(HAND_B.a), wrong: fmtInt(HAND_CLICKS_B) },
});
const z3b = stage('14.21-z3b', 'Drugi parametr przekonania o B', `${givenText} **Ile wynosi drugi parametr przekonania o B?**`, HAND_B.b, {
  mistakes: [{ value: HAND_N - HAND_CLICKS_B, tolerance: 0.2, message: 'To same braki kliknięć B. Dochodzi jeszcze 1 z przekonania wstępnego.' }, { value: HAND_B.a, tolerance: 0.2, message: 'To pierwszy parametr (kliknięcia). Drugi zawiera braki kliknięć.' }],
  hints: ['Drugi parametr rośnie z liczbą graczy, którzy nie kliknęli.', 'Braków kliknięć B jest tyle, ile graczy w B minus kliknięcia.', `drugi parametr = 1 + (${fmtInt(HAND_N)} − ${fmtInt(HAND_CLICKS_B)}) = 1 + ${fmtInt(HAND_N - HAND_CLICKS_B)} = ${fmtInt(HAND_B.b)}`],
  solution: [`drugi parametr = 1 + braki kliknięć B = 1 + (${fmtInt(HAND_N)} − ${fmtInt(HAND_CLICKS_B)}) = ${fmtInt(HAND_B.b)}`], answerText: fmtInt(HAND_B.b),
  explanation: 'Obie liczby razem opisują przekonanie: pierwszy parametr o kliknięciach, drugi o ich braku.',
  samples: { correct: fmtInt(HAND_B.b), wrong: fmtInt(HAND_N - HAND_CLICKS_B) },
});
const z3c: NumericTask = {
  kind: 'liczbowe', id: '14.21-z3c', title: 'Kto dostaje kolejnych graczy', unit: '%',
  prompt: `${givenText} Z tych przekonań wynika, że szansa, że B jest najlepszy, wynosi ${fmtFixed(P_B, 2)} (lekcja 7.13). **Jaka część kolejnych graczy pójdzie do B według losowania Thompsona?** Podaj w procentach.`,
  answer: Math.round(P_B * 1000) / 10, tolerance: 1, answerText: `ok. ${fmtPct(P_B)}`,
  mistakes: [
    { value: 100, tolerance: 2, message: 'To wybór zachłanny: zawsze wariant, który wygląda lepiej. Thompson zostawia wariantowi A graczy, bo po tak małej próbie A może być lepszy.' },
    { value: (100 * HAND_CLICKS_B) / (HAND_CLICKS_A + HAND_CLICKS_B), tolerance: 1, message: 'To udział B wśród wszystkich kliknięć. Przydział zależy od szansy, że B jest najlepszy, a nie od udziału w kliknięciach.' },
  ],
  hints: ['Thompson nie wybiera za każdym razem wariantu, który ma więcej kliknięć.', 'Wariant dostaje tyle graczy, ile wynosi szansa, że jest najlepszy.', `Udział B wśród kolejnych graczy = szansa, że B jest najlepszy = ${fmtFixed(P_B, 2)}, czyli ok. ${fmtPct(P_B)}.`],
  solution: ['udział graczy w B = szansa, że B jest najlepszy', `udział graczy w B = ${fmtFixed(P_B, 2)}, czyli ok. ${fmtPct(P_B)}`],
  explanation: `B wygrywa losowanie Thompsona dokładnie z szansą, że B jest najlepszy: ok. ${fmtPct(P_B)}. Pozostałe ok. ${fmtPct(1 - P_B)} graczy dostaje A, bo po ${fmtInt(2 * HAND_N)} graczach nie wiemy jeszcze, który jest lepszy.`,
  samples: { correct: fmtNum(Math.round(P_B * 100), 0), wrong: '100' },
};
const z3: CaseStudyTask = {
  kind: 'studium', id: '14.21-z3', title: `Przekonanie i przydział po ${fmtInt(2 * HAND_N)} graczach`,
  intro: `${givenText} Policzysz przekonanie o B, a potem zobaczysz, ilu graczy dostanie B.`,
  prompt: 'Z danych policz przekonanie o B i oceń, jaka część kolejnych graczy trafi do B.',
  hints: ['Parametry rosną z kliknięciami i ich brakiem.', 'Thompson daje wariantowi tyle graczy, ile wynosi szansa, że jest najlepszy.', `beta(${fmtInt(HAND_B.a)}, ${fmtInt(HAND_B.b)}) i ok. ${fmtPct(P_B)}.`],
  explanation: 'Przekonanie to dane dopisane do przekonania wstępnego, a przydział w kolejnym kroku wynika z szansy, że wariant jest najlepszy.',
  stages: [z3a, z3b, z3c],
};

export const tasks: Task[] = [z1, z2, z3];
