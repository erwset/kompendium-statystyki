/**
 * 14.25 — zadania: studium „połącz sześć testów i oceń spójność” (waga, efekt stały, I², wniosek), raport z samych istotnych testów,
 * predykcja na scenie (jak często test Q ogłasza niespójność) i znajdź błąd w podsumowaniu analityka.
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Readout, SceneSpec, Task } from '../../engine/types';
import {
  ALPHA, BASE, FE_SHOWN, K, Q_REPS, S_Z3, S_Z3_TAU, SIG_IDX, SUB, TESTS, WORLD_TAU, Z95, cap, drawQSample, type QSample,
} from './model';
import { F_SMALL, f1, f2, f4, fI2, forestScene, fe, qHistogram, rowLayout, type FRow } from './scene';

const A = BASE, F = A.fixed, R = A.random, df = A.df;
const efSig = (i: number): string => `${TESTS[i].label}: ${fmtSigned(TESTS[i].effect, 1)} (błąd ${f2(TESTS[i].se)})`;
const TABLE = TESTS.map((_, i) => efSig(i)).join('; ');

/** Scena zadań liczbowych: sześć testów bez wyniku połączonego. */
const tableDemo: Demo<Record<string, never>> = {
  params: [], init: () => ({}),
  view: (): SceneSpec => {
    const lay = rowLayout(F_SMALL, K);
    const rows: FRow[] = TESTS.map((t, i) => ({ key: t.id, slot: i, label: `${t.label} · ${fmtInt(t.n)}`, effect: t.effect, lo: t.effect - Z95 * t.se, hi: t.effect + Z95 * t.se, size: Math.min(0.42, lay.pitch * 0.8), color: 'blue', info: `${t.label}: ${fe(t.effect)} min` }));
    return forestScene({ frame: F_SMALL, pitch: lay.pitch, rows, caption: 'Sześć testów tej samej zmiany: kwadrat to efekt, wąsy to przedział 95%.' });
  },
};

// ───────────────────────────── zadanie 1: studium ─────────────────────────────
const W16 = A.weights[K - 1], SE16 = TESTS[K - 1].se;
const s1a: NumericTask = {
  kind: 'liczbowe', id: '14.25-z1a', title: `Waga testu z builda ${TESTS[K - 1].id}`,
  prompt: `${cap(TESTS[K - 1].label)} ma błąd ${f2(SE16)}. **Ile wynosi jego waga w średniej ważonej odwrotnością wariancji?** Podaj dwa miejsca po przecinku.`,
  answer: W16, tolerance: 0.05, answerText: f2(W16),
  mistakes: [
    { value: 1 / SE16, tolerance: 0.02, message: 'To 1 / błąd. Błąd trzeba jeszcze podnieść do kwadratu, zanim policzysz 1 podzielone przez niego.' },
    { value: SE16 ** 2, tolerance: 0.02, message: 'To sam kwadrat błędu (wariancja). Waga to jego odwrotność: 1 podzielone przez ten kwadrat.' },
  ],
  hints: ['Waga ma być tym większa, im mniejszy jest błąd testu.', `Błąd podnosisz do kwadratu: ${f2(SE16)}² = ${f4(SE16 ** 2)}.`, `waga = 1 / błąd² = 1 / ${f2(SE16)}² = 1 / ${f4(SE16 ** 2)} = ${f2(W16)}`],
  solution: [`waga = 1 / błąd² = 1 / ${f2(SE16)}² = 1 / ${f4(SE16 ** 2)} = ${f2(W16)}`],
  explanation: `Test z błędem ${f2(SE16)} jest dokładniejszy niż wiele pozostałych, więc dostaje wagę ${f2(W16)}.`,
  demo: tableDemo,
  samples: { correct: f2(W16), wrong: f2(1 / SE16) },
};
const s1b: NumericTask = {
  kind: 'liczbowe', id: '14.25-z1b', title: 'Efekt stały', unit: 'min',
  prompt: `Suma wag wszystkich ${K === 6 ? 'sześciu' : fmtInt(K)} testów wynosi ${f2(A.sumW)}, a suma (waga × efekt) wynosi ${f2(A.sumWY)}. **Ile wynosi efekt stały?** Podaj dwa miejsca po przecinku.`,
  answer: F.est, tolerance: 0.01, answerText: `${f2(F.est)} min`,
  mistakes: [
    { value: A.mean, tolerance: 0.02, message: 'To zwykła średnia efektów, w której każdy test liczy się tak samo. Efekt stały to średnia ważona.' },
    { value: A.sumWY, tolerance: 0.2, message: 'To sama suma (waga × efekt). Brakuje dzielenia przez sumę wag.' },
  ],
  hints: ['Efekt stały to średnia, w której efekt każdego testu liczy się z jego wagą.', 'Licznik to suma (waga × efekt), mianownik to suma wag.', `efekt stały = suma (waga × efekt) / suma wag = ${f2(A.sumWY)} / ${f2(A.sumW)} = ${f2(F.est)}`],
  solution: [`efekt stały = suma (waga × efekt) / suma wag = ${f2(A.sumWY)} / ${f2(A.sumW)} = ${f2(F.est)} min`],
  explanation: `Duże testy dały małe efekty, więc ważona średnia (${f2(F.est)} min) jest niższa niż zwykła (${f2(A.mean)} min).`,
  demo: tableDemo,
  samples: { correct: f2(F.est), wrong: f2(A.mean) },
};
const s1c: NumericTask = {
  kind: 'liczbowe', id: '14.25-z1c', title: 'I²', unit: '%',
  prompt: `Q Cochrana wynosi ${f2(A.q)}, a w tabeli jest ${K === 6 ? 'sześć' : fmtInt(K)} testów. **Ile wynosi I² w procentach?** Podaj liczbę całkowitą.`,
  answer: Math.round(A.iSq * 100), tolerance: 1, answerText: fI2(A.iSq),
  mistakes: [
    { value: (A.q / df - 1) * 100, tolerance: 1, message: 'Nadwyżkę Q ponad oczekiwane dzielisz przez oczekiwane Q. W I² dzielimy przez samo Q.' },
    { value: Math.round(A.iSq * 100) / 100, tolerance: 0.01, message: 'To ten sam wynik zapisany jako ułamek. Pytanie prosi o procenty: pomnóż przez 100.' },
    { value: (A.q - df) , tolerance: 0.1, message: 'To sama nadwyżka Q ponad oczekiwane. Brakuje dzielenia przez Q i zapisu w procentach.' },
  ],
  hints: ['I² mówi, jaką część rozrzutu wyników tworzą prawdziwe różnice, a nie szum.', 'Szum dałby średnio Q równe liczbie testów − 1. I² porównuje nadwyżkę Q ponad tę liczbę z całym Q.', `I² = (Q − (liczba testów − 1)) / Q = (${f2(A.q)} − ${fmtInt(df)}) / ${f2(A.q)} = ${f2(A.q - df)} / ${f2(A.q)} = ${fI2(A.iSq)}`],
  solution: [`oczekiwane Q przy spójnych testach = liczba testów − 1 = ${fmtInt(K)} − 1 = ${fmtInt(df)}`, `I² = (Q − ${fmtInt(df)}) / Q = ${f2(A.q - df)} / ${f2(A.q)} = ${fI2(A.iSq)}`],
  explanation: `Około połowy widocznego rozrzutu to prawdziwe różnice między buildami (I² = ${fI2(A.iSq)}), a reszta to szum.`,
  samples: { correct: fI2(A.iSq), wrong: `${fmtFixed((A.q / df - 1) * 100, 0)}%` },
};
const OPT_RE = `Efekt dodatni, ale testy częściowo niespójne: podać efekty losowe ${f2(R.est)} (od ${f2(R.lower)} do ${f2(R.upper)}) i przedział dla następnego buildu (od ${f2(A.predLower)} do ${f2(A.predUpper)})`;
const s1d: ChoiceTask = {
  kind: 'wybor', id: '14.25-z1d', title: 'Wniosek dla zarządu',
  prompt: `Wyniki: efekt stały ${f2(F.est)} (od ${f2(F.lower)} do ${f2(F.upper)}), Q = ${f2(A.q)} (p = ${fmtP(A.pQ)}), I² = ${fI2(A.iSq)}, τ = ${f2(A.tau)} min, efekty losowe ${f2(R.est)} (od ${f2(R.lower)} do ${f2(R.upper)}). **Który wniosek najlepiej opisuje stan wiedzy?**`,
  options: [
    { id: 'losowe', correct: true, text: OPT_RE, why: `Tak: efekt jest dodatni (przedział nie obejmuje zera), ale testy nie są w pełni spójne (I² = ${fI2(A.iSq)}), więc podajemy średni efekt w rodzinie buildów i osobno przedział dla następnego buildu.` },
    { id: 'niepewny', correct: false, text: `Efekt niepewny, bo tylko ${fmtInt(SIG_IDX.length)} z ${fmtInt(K)} testów jest istotnych`, why: `Kusi, bo liczba istotnych testów wygląda jak miara pewności. Ale pojedyncze testy były za małe, żeby wykryć efekt rzędu ${f2(F.est)}, a połączony przedział leży daleko od zera.` },
    { id: 'srednia', correct: false, text: `Efekt ${f2(A.mean)}, bo tyle wynosi średnia wyników testów`, why: `Kusi, bo zwykła średnia jest najprostsza. Ale daje równy głos testom małym i dużym, więc zawyża wynik (dokładne testy dały mniej) i nie mówi nic o niepewności.` },
  ],
  hints: ['Wniosek ma opisywać zarazem wielkość efektu, jego pewność i spójność testów.', `Przedział nie obejmuje zera, ale I² = ${fI2(A.iSq)} sugeruje różnice między buildami. Zwykła średnia ignoruje wagi i niepewność.`, `Trzeba podać efekty losowe ${f2(R.est)} (od ${f2(R.lower)} do ${f2(R.upper)}) z uwagą o niespójności i przedziałem dla następnego buildu.`],
  explanation: 'Metaanaliza daje jedną liczbę z niepewnością i mówi, czy ta liczba ma sens: tu ma, ale z zastrzeżeniem o różnicach między buildami.',
  samples: { correct: ['losowe'], wrong: ['srednia'] },
};
const study1: Task = {
  kind: 'studium', id: '14.25-z1', title: 'Połącz sześć testów i oceń spójność',
  intro: `Nowy system dobierania meczów testowano na ${K === 6 ? 'sześciu' : fmtInt(K)} buildach. Efekt to dodatkowe minuty gry na gracza w tygodniu, a błąd to typowy rozrzut wyniku testu. Wyniki: ${TABLE}.`,
  prompt: 'Przejdź cztery etapy: waga jednego testu, efekt stały, I² i wniosek dla zarządu.',
  hints: ['Zacznij od wag: dokładniejszy test waży więcej.', 'Każde zadanie ma własne podpowiedzi.', `Wynik: waga ${f2(W16)}, efekt stały ${f2(F.est)}, I² ${fI2(A.iSq)}, wniosek: efekty losowe z uwagą o niespójności.`],
  explanation: `Połączony efekt to ${f2(F.est)} (stały) albo ${f2(R.est)} (losowe), testy są częściowo niespójne (I² = ${fI2(A.iSq)}), a przedział dla następnego buildu jest znacznie szerszy niż przedział średniej.`,
  stages: [s1a, s1b, s1c, s1d],
};

// ───────────────────────────── zadanie 2: raport z samych istotnych ─────────────────────────────
const SI = SIG_IDX, W = SI.map((i) => A.weights[i]), SUMW = W.reduce((a, b) => a + b, 0);
const SUMWY = SI.reduce((s, i, j) => s + W[j] * TESTS[i].effect, 0);
const listSig = fmtList(SI.map((i) => `z builda ${TESTS[i].id} (efekt ${fmtNum(TESTS[i].effect, 1)}, błąd ${f2(TESTS[i].se)})`));
const s2a: NumericTask = {
  kind: 'liczbowe', id: '14.25-z2a', title: 'Efekt stały z testów istotnych', unit: 'min',
  prompt: `Raport kwartalny zawiera tylko testy ${listSig}. **Ile wynosi ich efekt stały?** Podaj dwa miejsca po przecinku.`,
  answer: SUB.fixed.est, tolerance: 0.02, answerText: `${f2(SUB.fixed.est)} min`,
  mistakes: [{ value: SUB.mean, tolerance: 0.02, message: 'To zwykła średnia trzech efektów. Efekt stały waży każdy test jego dokładnością.' }],
  hints: [`Policz wagi (1 / błąd²) trzech testów.`, `Wagi: ${W.map(f2).join('; ')}, ich suma ${f2(SUMW)}. Suma (waga × efekt) wynosi ${f2(SUMWY)}.`,
    `suma (waga × efekt) = ${SI.map((i, j) => `${f2(W[j])} × ${fmtNum(TESTS[i].effect, 1)}`).join(' + ')} = ${SI.map((i, j) => f2(W[j] * TESTS[i].effect)).join(' + ')} = ${f2(SUMWY)}; efekt stały = ${f2(SUMWY)} / ${f2(SUMW)} = ${f2(SUB.fixed.est)}`],
  solution: [`wagi = 1 / błąd²: ${W.map(f2).join('; ')}; suma wag = ${f2(SUMW)}`, `suma (waga × efekt) = ${f2(SUMWY)}`, `efekt stały = ${f2(SUMWY)} / ${f2(SUMW)} = ${f2(SUB.fixed.est)} min`],
  explanation: `Trzy „udane” testy dają ${f2(SUB.fixed.est)} min, a niespójność znika (I² = ${fI2(SUB.iSq)}). To tylko część obrazu.`,
  demo: tableDemo,
  samples: { correct: f2(SUB.fixed.est), wrong: f2(SUB.mean) },
};
const RATIO = SUB.fixed.est / FE_SHOWN;
const s2b: NumericTask = {
  kind: 'liczbowe', id: '14.25-z2b', title: 'Ile razy więcej', unit: 'razy',
  prompt: `Efekt stały z samych testów istotnych to ${f2(SUB.fixed.est)} min, a efekt stały ze wszystkich ${K === 6 ? 'sześciu' : fmtInt(K)} testów to ${f2(FE_SHOWN)} min. **Ile razy większy jest wynik raportu?** Podaj jedno miejsce po przecinku.`,
  answer: RATIO, tolerance: 0.1, answerText: `${fmtFixed(RATIO, 1)} raza (dokładnie ${f2(RATIO)})`,
  mistakes: [{ value: FE_SHOWN / SUB.fixed.est, tolerance: 0.05, message: 'Dzielisz w odwrotną stronę. Pytanie dotyczy tego, ile razy raport przewyższa wynik ze wszystkich testów.' }],
  hints: ['Porównujemy dwa wyniki: raportowy i pełny.', 'Dzielisz wynik raportu przez wynik ze wszystkich testów.', `${f2(SUB.fixed.est)} / ${f2(FE_SHOWN)} = ${f2(RATIO)}`],
  solution: [`ile razy = efekt z testów istotnych / efekt ze wszystkich = ${f2(SUB.fixed.est)} / ${f2(FE_SHOWN)} = ${f2(RATIO)}`],
  explanation: `Raport z samych udanych testów przesadza ${krotnie(RATIO, 1)}. Gdyby wszystkie testy trafiały do raportu, nie byłoby tej przesady.`,
  samples: { correct: f1(RATIO), wrong: f2(FE_SHOWN / SUB.fixed.est) },
};
const study2: Task = {
  kind: 'studium', id: '14.25-z2', title: 'Raport z samych udanych testów',
  intro: `W raporcie kwartalnym znalazły się tylko testy istotne. Policz, co z nich wynika, i porównaj z wynikiem ze wszystkich testów (${f2(FE_SHOWN)} min).`,
  prompt: 'Dwa etapy: efekt stały raportu i jego przesada.',
  hints: ['Najpierw wagi trzech testów, potem średnia ważona.', 'Drugi etap porównuje wynik raportu z wynikiem ze wszystkich testów.', `Wynik: ${f2(SUB.fixed.est)} min, czyli ${krotnie(RATIO, 1)} więcej niż ${f2(FE_SHOWN)} min.`],
  explanation: `Raport z samych istotnych testów podaje ${f2(SUB.fixed.est)} min, czyli ${krotnie(RATIO, 1)} więcej niż wynik ze wszystkich testów.`,
  stages: [s2a, s2b],
};

// ───────────────────────────── zadanie 3: predykcja, jak często Q się „odzywa” ─────────────────────────────
interface QState { tau: number; sample: QSample }
const rateOf = (s: QSample): number => (100 * s.rejects) / s.qs.length;
export const qDemo: Demo<QState> = {
  params: [{ id: 'tau', label: 'τ: rozrzut prawdziwych efektów', help: '0: wszystkie buildy mają ten sam prawdziwy efekt.', kind: 'slider', default: 0, min: 0, max: 1.5, step: 0.1, format: (v) => fmtNum(v, 1) }],
  init: (env) => {
    const tau = Number(env.params.tau);
    return { tau, sample: drawQSample(tau, env.rng(tau === 0 ? S_Z3 : S_Z3_TAU), Q_REPS) };
  },
  view: (d): SceneSpec => qHistogram(d.sample, `Słupki zliczają archiwa o danym Q. Pomarańczowe: Q powyżej progu, czyli p poniżej ${fmtNum(ALPHA)}. Suwak τ zmienia świat.`),
  readouts: (d): Readout[] => [
    { label: 'τ', text: `${fmtNum(d.tau, 1)} min`, value: d.tau },
    { label: `archiwa z p poniżej ${fmtNum(ALPHA)}`, text: `${fmtInt(d.sample.rejects)} z ${fmtInt(d.sample.qs.length)} (${fmtFixed(rateOf(d.sample), 1)}%)`, strong: true },
    { label: 'tyle, ile wynosi poziom istotności', text: fmtPct(ALPHA) },
  ],
  intro: `Każde z ${fmtInt(Q_REPS)} archiwów ma ${K === 6 ? 'sześć' : fmtInt(K)} testów. Ustaw τ = ${fmtNum(WORLD_TAU, 1)}, żeby zobaczyć świat z różnymi buildami.`,
};
const z3: PredictTask = {
  kind: 'predykcja', id: '14.25-z3', title: 'Jak często test Q ogłasza niespójność',
  prompt: `W świecie, w którym wszystkie buildy mają ten sam prawdziwy efekt (τ = 0), losujemy ${fmtInt(Q_REPS)} archiwów, każde z ${K === 6 ? 'sześcioma' : fmtInt(K)} testami, i w każdym robimy test Q. **W jakiej części archiwów test Q da p poniżej ${fmtNum(ALPHA)}?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [`Pomyśl, co znaczy poziom ${fmtNum(ALPHA)} w teście: jak często test ogłasza różnicę, gdy jej naprawdę nie ma.`, 'Gdy testy są naprawdę spójne, test Q myli się tak samo często jak każdy test na tym poziomie. Przy kilku testach jego moc do wykrycia różnic jest mała.',
    `przy τ = 0 odsetek wynosi około ${fmtPct(ALPHA)}; przy τ = ${fmtNum(WORLD_TAU, 1)} wzrasta, ale nie do 100%, bo test Q ma słabą moc przy ${K === 6 ? 'sześciu' : fmtInt(K)} testach`],
  explanation: `Przy prawdziwej spójności test Q ogłasza niespójność w około ${fmtPct(ALPHA)} archiwów (tyle wynosi poziom istotności). Przy τ = ${fmtNum(WORLD_TAU, 1)} buildy naprawdę się różnią, a Q wykrywa to tylko w mniej więcej jednej trzeciej archiwów: brak istotności Q nie dowodzi spójności.`,
  reveal(answer, _state, env) {
    const g = Number(answer), r0 = rateOf(drawQSample(0, env.rng(S_Z3), Q_REPS)), r4 = rateOf(drawQSample(WORLD_TAU, env.rng(S_Z3_TAU), Q_REPS)), target = ALPHA * 100;
    const truthText = `${fmtFixed(r0, 1)}% (nominalnie ${fmtPct(ALPHA)}); przy τ = ${fmtNum(WORLD_TAU, 1)}: ${fmtFixed(r4, 1)}%, a nie 100%`;
    if (g === 0) return { truthText, verdict: 'daleko', comment: `Przy jednym efekcie Q nie jest „zawsze małe”: test Q jak każdy test na poziomie ${fmtNum(ALPHA)} myli się w kilku przypadkach na sto.` };
    if (g >= 45 && g <= 55) return { truthText, verdict: 'daleko', comment: 'Połowa archiwów to zdecydowanie za dużo: przy prawdziwej spójności test Q myli się tak rzadko, jak mówi poziom istotności.' };
    const note = ` Przy τ = ${fmtNum(WORLD_TAU, 1)} odsetek wzrasta do ${fmtFixed(r4, 1)}%, nie do 100%: Q ma słabą moc przy ${K === 6 ? 'sześciu' : fmtInt(K)} testach, więc patrzymy na I² i τ, a nie tylko na p.`;
    if (Math.abs(g - target) <= 3) return { truthText, verdict: 'trafione', comment: `Tak: poziom istotności jest szansą fałszywego alarmu.${note}` };
    if (Math.abs(g - target) <= 10) return { truthText, verdict: 'blisko', comment: `Dobry kierunek, ale przy prawdziwej spójności fałszywy alarm zdarza się w ${fmtPct(ALPHA)} przypadków.${note}` };
    return { truthText, verdict: 'daleko', comment: `Przy prawdziwej spójności test Q ogłasza niespójność w ${fmtPct(ALPHA)} archiwów.${note}` };
  },
  demo: qDemo,
  samples: { correct: 5, wrong: 50 },
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.25-z4', title: 'Znajdź błąd w podsumowaniu analityka',
  prompt: 'Analityk podsumował metaanalizę pięcioma zdaniami. **Zaznacz zdania z błędem: wniosek mocniejszy, niż pozwalają dane, albo błędny krok analizy.**',
  context: `Tabela: ${TABLE}. Wyniki: efekt stały ${f2(F.est)} (od ${f2(F.lower)} do ${f2(F.upper)}), Q = ${f2(A.q)}, I² = ${fI2(A.iSq)}, τ = ${f2(A.tau)} min.`,
  segments: [
    { id: 's1', text: `Połączyłem ${K === 6 ? '6' : fmtInt(K)} testów średnią ważoną odwrotnością wariancji: ${f2(F.est)} (od ${f2(F.lower)} do ${f2(F.upper)}).`, isError: false, why: 'To poprawny wynik modelu efektu stałego z jego przedziałem.' },
    { id: 's2', text: `Q = ${f1(A.q)}, p = ${fmtP(A.pQ)} > ${fmtNum(ALPHA)}, więc testy są spójne i model efektu stałego jest właściwy.`, isError: true, why: `Nieistotne Q przy ${K === 6 ? 'sześciu' : fmtInt(K)} testach to słaby dowód spójności, bo test Q ma małą moc. I² = ${fI2(A.iSq)} i τ = ${f2(A.tau)} min wskazują na prawdziwe różnice między buildami.` },
    { id: 's3', text: `Wynik builda ${TESTS[K - 2].id} (${fmtSigned(TESTS[K - 2].effect, 1)}) jest odstający, usunąłem go.`, isError: true, why: `Usuwanie niewygodnych wyników to ręczna szuflada. Wynik builda ${TESTS[K - 2].id} mieści się w przedziale dla następnego buildu (od ${f2(A.predLower)} do ${f2(A.predUpper)}), czyli build może tyle dać.` },
    { id: 's4', text: `Następny build da co najmniej ${fmtSigned(R.lower, 2)} minuty.`, isError: true, why: `To dolny koniec przedziału średniej w rodzinie buildów. Dla pojedynczego buildu przedział jest szerszy: od ${f2(A.predLower)} do ${f2(A.predUpper)}.` },
    { id: 's5', text: 'Do archiwum wpisujemy każdy test, także nieistotne.', isError: false, why: 'Tak: pominięte testy to efekt szuflady, który zawyża wynik i ukrywa niespójność.' },
  ],
  correctReasoning: `Połączenie ważone jest poprawne. Nieistotne Q nie dowodzi spójności (I² = ${fI2(A.iSq)}), usuwanie testu bez powodu merytorycznego to szuflada, a dla następnego buildu obowiązuje przedział od ${f2(A.predLower)} do ${f2(A.predUpper)}, nie dolny koniec przedziału średniej.`,
  hints: ['Szukaj zdań, które z wyniku wyciągają wniosek mocniejszy, niż dane pozwalają.', 'Przyjrzyj się zdaniu o teście Q: czy brak istotności dowodzi spójności?', 'Błędne są trzy zdania: o teście Q, o usunięciu jednego testu i o następnym buildzie.'],
  explanation: 'Trzy wnioski są nadinterpretacją: brak istotności Q wzięty za dowód spójności, ręczna szuflada i przedział średniej wzięty za przedział pojedynczego buildu.',
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [study1, study2, z3, z4];
