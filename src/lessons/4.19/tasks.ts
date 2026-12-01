/**
 * Lekcja 4.19 — zadania: dobierz test do wady, chi-kwadrat stref, predykcja „ile przekroczeń na 100”,
 * znajdź błąd w raporcie, co wiemy po BigCrush.
 */
import { fmtInt, fmtList, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { chi2QuantileUpper } from '../../stats/dist';
import { ZONES } from '../../world';
import { ALPHA, BIAS, BINS, EXPECTED_FAILS, N_BIG, N_CHI, TESTS, Z3_ALPHA, Z3_EXPECTED, Z3_HI, Z3_LO, Z3_THRESHOLD, failsBetween, hundredPcgStats, hundredVerdict } from './model';
import { FLAT, fmtStat } from './scene';

// ───────────── 1: dobierz test do wady ─────────────
const RICH = BIAS.rows.filter((r) => r.sources === BIAS.rows[0].sources).length;
const z1: MethodTask = {
  kind: 'dobierz-metode', id: '4.19-z1', title: 'Który test wykryje wadę',
  prompt: 'Dopasuj wadę generatora do testu, który ją wykryje.',
  options: [
    { id: 'chi', label: 'chi-kwadrat równomierności' },
    { id: 'serie', label: 'test serii' },
    { id: 'trojki', label: 'test par i trójek' },
    { id: 'korelacja', label: 'korelacja kolejnych wyników' },
    { id: 'urodziny', label: 'test odstępów urodzinowych' },
  ],
  scenarios: [
    { id: 'modulo', text: `Strefy z \`bajt % ${BINS}\`: punkty 0–${RICH - 1} wypadają o ${fmtPct(BIAS.maxRatio - 1)} częściej niż ${RICH}–${BINS - 1}.`, correct: 'chi', why: `Wada siedzi w samych liczebnościach, więc wystarczy chi-kwadrat równomierności, ale z dużą liczbą losowań, np. ${fmtInt(N_BIG)}: przy małej różnica ginie w zwykłym wahaniu.` },
    { id: 'lampka', text: 'Najniższa lampka zmienia się co krok: 0, 1, 0, 1…', correct: 'serie', why: 'Zer i jedynek jest po równo, więc histogram tego nie widzi. Widać to w liczbie zmian: serii jest prawie tyle, ile liczb.' },
    { id: 'plaszczyzny', text: 'Trójki kolejnych liczb leżą na 15 płaszczyznach.', correct: 'trojki', why: 'Płaszczyzny omijają całe kratki sześcianu, więc chi-kwadrat dla kratek trójek wystrzeliwuje; pojedyncze liczby i pary tego nie zdradzają.' },
    { id: 'trzykrotnosc', text: 'Każda liczba to w przybliżeniu trzykrotność poprzedniej z zawinięciem.', correct: 'korelacja', why: 'Następna liczba zależy wprost od poprzedniej, więc korelacja par (liczba, następna) jest wyraźnie różna od zera.' },
    { id: 'porzadne', text: 'Generator o małym zakresie z pełnym okresem: w krótkim fragmencie żadna wartość się nie powtarza, odstępy są „za porządne”.', correct: 'urodziny', why: 'U doskonałego generatora odstępy między posortowanymi „urodzinami” czasem się powtarzają (paradoks urodzin). Za mało powtórek zdradza zbyt regularny ciąg.' },
  ],
  hints: [
    'Przy każdej wadzie zapytaj: czy widać ją w samych liczebnościach, czy dopiero w kolejności albo w zależności między liczbami?',
    'Wada w liczebnościach: chi-kwadrat. Zmiany co krok: serie. Zależność następnej od poprzedniej: korelacja.',
    'modulo → chi-kwadrat; lampka 0, 1, 0, 1 → serie; płaszczyzny → trójki; trzykrotność → korelacja; brak powtórek → odstępy urodzinowe.',
  ],
  explanation: 'Każdy test patrzy na jedną regularność: liczebności, kolejność wartości, zależność następnej od poprzedniej, położenie trójek albo powtórki odstępów. Wadę łapie ten test, który patrzy w jej miejsce.',
  samples: { correct: { modulo: 'chi', lampka: 'serie', plaszczyzny: 'trojki', trzykrotnosc: 'korelacja', porzadne: 'urodziny' }, wrong: { modulo: 'chi', lampka: 'chi', plaszczyzny: 'korelacja', trzykrotnosc: 'korelacja', porzadne: 'urodziny' } },
};

// ───────────── 2: chi-kwadrat stref ─────────────
export const Z2 = [112, 95, 101, 88, 104, 100] as const;
const Z2_TOTAL = Z2.reduce((a, b) => a + b, 0), Z2_E = Z2_TOTAL / Z2.length;
const Z2_D = Z2.map((c) => c - Z2_E), Z2_SQ = Z2_D.map((d) => d * d), Z2_SS = Z2_SQ.reduce((a, b) => a + b, 0);
export const Z2_ANSWER = Z2_SS / Z2_E;
const Z2_DF = Z2.length - 1, Z2_THRESHOLD = chi2QuantileUpper(ALPHA, Z2_DF);
const z2: NumericTask = {
  kind: 'liczbowe', id: '4.19-z2', title: 'Chi-kwadrat sześciu stref',
  prompt: `${fmtInt(Z2_TOTAL)} botów rozdzielono na ${Z2.length} stref (${fmtList(ZONES.map((z) => z.name))}): ${fmtList(Z2.map((c) => fmtInt(c)))}. Policz statystykę chi-kwadrat równomierności.`,
  answer: Z2_ANSWER, tolerance: 0.01, answerText: fmtStat(Z2_ANSWER),
  mistakes: [
    { value: Z2_ANSWER / Z2.length, message: 'Wynik podzielono jeszcze przez liczbę stref. Statystyka to sama suma (obserwowane − oczekiwane)² / oczekiwane po strefach.' },
    { value: Z2_D.reduce((a, d) => a + Math.abs(d), 0), message: 'To suma odchyleń bez podnoszenia do kwadratu (i bez dzielenia). Każde odchylenie trzeba podnieść do kwadratu i podzielić przez oczekiwane.' },
    { value: Z2_SS, message: 'To suma kwadratów odchyleń. Brakuje dzielenia przez oczekiwane w strefie.' },
  ],
  hints: [
    `Najpierw oczekiwane w każdej strefie = ${fmtInt(Z2_TOTAL)} / ${Z2.length}.`,
    `Odchylenia od ${fmtInt(Z2_E)}: ${fmtList(Z2_D.map((d) => (d === 0 ? '0' : fmtSigned(d, 0))))}. Podnieś je do kwadratu, zsumuj i podziel przez ${fmtInt(Z2_E)}.`,
    `(${Z2_SQ.map((v) => fmtInt(v)).join(' + ')}) / ${fmtInt(Z2_E)} = ${fmtInt(Z2_SS)} / ${fmtInt(Z2_E)} = ${fmtStat(Z2_ANSWER)}`,
  ],
  solution: [
    `oczekiwane = ${fmtInt(Z2_TOTAL)} / ${Z2.length} = ${fmtInt(Z2_E)}`,
    `statystyka chi-kwadrat = suma po strefach (obserwowane − oczekiwane)² / oczekiwane = (${Z2_SQ.map((v) => fmtInt(v)).join(' + ')}) / ${fmtInt(Z2_E)} = ${fmtInt(Z2_SS)} / ${fmtInt(Z2_E)} = ${fmtStat(Z2_ANSWER)}`,
  ],
  explanation: `Próg dla ${Z2_DF} stopni swobody (strefy − 1) to ${fmtStat(Z2_THRESHOLD)}, a doskonały generator daje średnio ${Z2_DF}. Wynik ${fmtStat(Z2_ANSWER)} jest zwyczajny: nic podejrzanego.`,
  samples: { correct: fmtNum(Z2_ANSWER, 2), wrong: fmtNum(Z2_SS) },
};

// ───────────── 3: predykcja — ile przekroczeń na 100 ─────────────
interface HState { stats: number[] }
const overOf = (s: HState): number => s.stats.filter((v) => v > Z3_THRESHOLD).length;
const hundredDemo: Demo<HState> = {
  params: [],
  init: (env) => ({ stats: hundredPcgStats(env) }),
  view: () => ({
    camera: FLAT,
    actors: [
      { kind: 'axis', id: 'z3-os', from: [-9, -3, 0], to: [9, -3, 0], ticks: [0, 10, 20, 30].map((v) => ({ t: v / 30, label: String(v) })), title: 'statystyka chi-kwadrat' },
      { kind: 'lines', id: 'z3-prog', series: [{ key: 'p', points: [[-9 + (Z3_THRESHOLD / 30) * 18, -3, 0], [-9 + (Z3_THRESHOLD / 30) * 18, 4, 0]], color: 'accent', width: 3 }] },
      { kind: 'labels', id: 'z3-podpisy', items: [
        { key: 'p', pos: [-9 + (Z3_THRESHOLD / 30) * 18, 4.5, 0], text: `próg ${fmtStat(Z3_THRESHOLD)}`, color: 'accent', anchor: 'left' },
        { key: 't', pos: [-9, 5.6, 0], text: `${fmtInt(TESTS)} razy chi-kwadrat na PCG32, po ${fmtInt(N_CHI)} nowych liczb`, anchor: 'left' },
      ] },
    ],
    caption: `Wyniki pokażemy po odpowiedzi. Kreska: próg, który doskonały generator przekracza w ${fmtPct(Z3_ALPHA)} przebiegów.`,
  }),
};
const z3Calc = `${fmtInt(TESTS)} × ${fmtNum(Z3_ALPHA)} = ${fmtNum(Z3_EXPECTED)}`;
const z3Range = `od ${fmtInt(Z3_LO)} do ${fmtInt(Z3_HI)}`;
const z3: PredictTask = {
  kind: 'predykcja', id: '4.19-z3', title: 'Ile przekroczeń na sto',
  prompt: `Puszczamy chi-kwadrat równomierności ${fmtInt(TESTS)} razy na PCG32, za każdym razem na ${fmtInt(N_CHI)} nowych liczb. **Ile razy statystyka przekroczy próg ${fmtStat(Z3_THRESHOLD)}, który doskonały generator przekracza w ${fmtPct(Z3_ALPHA)} przebiegów?**`,
  input: { type: 'number', min: 0, max: TESTS, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'PCG32 zachowuje się w tym teście jak doskonały generator. Pytanie dotyczy tego, jak często doskonały generator przekracza ten próg.',
    `Każdy z ${fmtInt(TESTS)} przebiegów przekracza próg niezależnie, z tą samą szansą. To inny próg niż w kroku o bateriach.`,
    `${z3Calc}; w jednej setce zwykle ${z3Range}.`,
  ],
  explanation: `Próg ${fmtStat(Z3_THRESHOLD)} ustawiono tak, żeby doskonały generator przekraczał go w ${fmtPct(Z3_ALPHA)} przebiegów: średnio ${z3Calc} na ${fmtInt(TESTS)}, a w jednej setce zwykle ${z3Range} (w ${fmtPct(failsBetween(Z3_LO, Z3_HI, Z3_ALPHA))} setek). Surowszy próg rzadziej myli doskonały generator z wadliwym, ale też słabiej wykrywa wady.`,
  reveal: (answer, state) => {
    const g = Number(answer), truth = overOf(state as HState), v = hundredVerdict(g), tt = `${fmtInt(truth)} na ${fmtInt(TESTS)} w tym losowaniu (średnio ${fmtNum(Z3_EXPECTED)})`;
    if (v === 'trafione') return { truthText: tt, verdict: v, comment: `Dobrze: rachunek ${z3Calc}, a pojedyncza setka zwykle daje ${z3Range}, nawet jeśli to losowanie wypadło inaczej.` };
    if (Math.abs(g - EXPECTED_FAILS) <= 1) return { truthText: tt, verdict: v, comment: `To rachunek dla progu ${fmtPct(ALPHA)} z kroku o bateriach. Ten próg (${fmtStat(Z3_THRESHOLD)}) jest wyższy: doskonały generator przekracza go tylko w ${fmtPct(Z3_ALPHA)} przebiegów, więc średnio ${z3Calc}.` };
    return { truthText: tt, verdict: v, comment: `Każdy przebieg przekracza próg z szansą ${fmtPct(Z3_ALPHA)}, więc średnio ${z3Calc} na ${fmtInt(TESTS)}.` };
  },
  demo: hundredDemo,
  samples: { correct: Z3_EXPECTED, wrong: EXPECTED_FAILS },
};

// ───────────── 4: znajdź błąd ─────────────
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '4.19-z4', title: 'Raport z badania generatora',
  prompt: 'Zaznacz zdania raportu, które zawierają błąd.',
  context: 'Raport z badania generatora ziaren do symulatora Stacji.',
  segments: [
    { id: 'a', text: `Na ${fmtInt(TESTS)} testów z progiem ${fmtPct(ALPHA)} generator oblał 4, więc jest wadliwy.`, isError: true, why: `Doskonały generator przekracza taki próg średnio w ${fmtNum(EXPECTED_FAILS)} testach na ${fmtInt(TESTS)}. Cztery przekroczenia to norma, nie wada.` },
    { id: 'b', text: 'Chi-kwadrat równomierności wyszedł 0,0, więc generator jest idealny.', isError: true, why: 'Tak równe liczebności doskonały generator daje praktycznie nigdy. To ślad regularności, np. pełnego obiegu małego zakresu.' },
    { id: 'c', text: 'RANDU przechodzi chi-kwadrat równomierności, ale oblewa test trójek.', isError: false, why: 'Pojedyncze liczby RANDU wypełniają koszyki równo; wada siedzi w trójkach, które leżą na płaszczyznach.' },
    { id: 'd', text: 'PCG32 przeszedł BigCrush, więc użyjemy go do tokenów logowania.', isError: true, why: 'Testy nie badają przewidywalności. PCG32 nie jest kryptograficzny (lekcja 4.20).' },
  ],
  correctReasoning: 'Wynik testu czytamy w odniesieniu do generatora doskonałego, z poprawką na liczbę testów: kilka przekroczeń na sto to norma, a statystyka bliska 0 jest równie podejrzana jak bardzo duża. Bezpieczeństwo to osobne pytanie, na które baterie nie odpowiadają.',
  hints: [
    'Przy każdym zdaniu zapytaj: co dałby tu generator doskonały?',
    `Doskonały generator też przekracza próg ${fmtPct(ALPHA)}, a idealnie równych liczebności nie daje prawie nigdy.`,
    'Błędne są trzy zdania: o czterech przekroczeniach, o statystyce 0,0 i o tokenach logowania.',
  ],
  explanation: 'Zdania a, b i d mylą wynik testu z werdyktem: a i b zapominają, co daje generator doskonały, d myli losowy wygląd z bezpieczeństwem. Zdanie c jest poprawne.',
  samples: { correct: ['a', 'b', 'd'], wrong: ['a', 'c'] },
};

// ───────────── 5: co wiemy po BigCrush ─────────────
const z5: ChoiceTask = {
  kind: 'wybor', id: '4.19-z5', title: 'Co wiemy po BigCrush', multiple: true,
  prompt: 'Generator przeszedł całą baterię BigCrush. **Co z tego wiemy?** Zaznacz wszystkie prawdziwe zdania.',
  options: [
    { id: 'a', text: 'W testowanych regularnościach nie odróżnia się od doskonałego przy użytej ilości danych.', correct: true, why: 'Dokładnie to mówi wynik baterii: tyle danych i te testy nie znalazły różnicy.' },
    { id: 'b', text: 'Nie ma żadnej wady.', correct: false, why: 'Kusi, bo „106 testów” brzmi jak wszystko. Ale wady spoza baterii albo widoczne dopiero przy większej ilości danych mogą istnieć; PractRand sprawdza dalej, aż do terabajtów.' },
    { id: 'c', text: 'Da się go bezpiecznie użyć do tokenów.', correct: false, why: 'Kusi, bo „przeszedł wszystko”. Ale testy nie badają przewidywalności: ktoś, kto widział część wyników, może odtworzyć następne.' },
    { id: 'd', text: 'Nadaje się do symulacji Monte Carlo.', correct: true, why: 'Do tego służą baterie: symulacji potrzeba liczb, które statystycznie zachowują się jak losowe.' },
    { id: 'e', text: `Każdy jego test wyszedł poniżej progu ${fmtPct(ALPHA)}.`, correct: false, why: `Kusi, bo „przeszedł”. Ale przy ponad 100 statystykach kilka przekroczeń ${fmtPct(ALPHA)} to norma, a porażką bateria nazywa dopiero wynik skrajny.` },
  ],
  hints: [
    'Oddziel to, co bateria sprawdza (wygląd liczb), od tego, czego nie sprawdza.',
    'Bateria nie bada przewidywalności i ma skończoną listę testów oraz skończoną ilość danych.',
    'Prawdziwe są dwa zdania: o nieodróżnialności w testowanych regularnościach i o symulacjach Monte Carlo.',
  ],
  explanation: 'BigCrush mówi, że w swoich testach i przy swojej ilości danych generator wygląda jak doskonały. To wystarcza do symulacji, ale nie wyklucza wad spoza baterii i nic nie mówi o bezpieczeństwie.',
  samples: { correct: ['a', 'd'], wrong: ['a', 'b', 'd'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
