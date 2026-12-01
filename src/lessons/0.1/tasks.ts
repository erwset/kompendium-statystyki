/**
 * Lekcja 0.1 — pięć zadań ze specyfikacji: 1 studium (trzy wzory do przetłumaczenia + rachunek),
 * 2 liczbowe (Σ z zakresem), 3 predykcja na scenie (11. sesja), 4 znajdź błąd, 5 kolejność.
 * Dane zadań są stałe (model.ts: Z1D, Z2, Z3, Z4_ROWS) — nie zależą od ziarna. Klucze i typowe pomyłki
 * liczone z tych samych stałych.
 */
import { fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, LiveFormula, Task } from '../../engine/types';
import { sum } from '../../stats/describe';
import { MU, N, SYM, Z1D, Z2, Z3, Z4_ROWS, meanOf, round1, stepNo, sumDeviations, sumRange, total, xSub } from './model';
import { AREA_TASK, LABEL_X, axesActors, axisTop, barItems, chartCam, hLine, lineLabels, ms1, ms2, ppuOf, sesji, valueLabels } from './scene';

const KROK_CZYTANIE = fmtInt(stepNo('czytanie'));

// ───────────────────────────── zadanie 1d ─────────────────────────────

const D = sumDeviations(Z1D);
const D_SUM = total(Z1D);
/** Pomyłka „Σxᵢ − x̄” (zgubiony nawias) i „różnice bez znaku”. */
const D_NOPAREN = D_SUM - D.mean;
const D_ABS = sum(D.dev.map(Math.abs));
const listMs = (xs: readonly number[]): string => xs.map((v) => fmtNum(v, 1)).join('; ');
const devText = D.dev.map((d) => fmtSigned(d)).join('; ');
/** „−3 − 1 + 1 + 3” — różnice ze znakami jako jedno działanie. */
const devSum = D.dev.map((d, k) => (k === 0 ? fmtNum(d, 1) : `${d < 0 ? '−' : '+'} ${fmtNum(Math.abs(d), 1)}`)).join(' ');

// ───────────────────────────── zadanie 2 ─────────────────────────────

const Z2_RANGE = Z2.x.slice(Z2.from - 1, Z2.to);
const Z2_ANSWER = round1(sum(Z2_RANGE));
const Z2_ALL = round1(sum(Z2.x));
const Z2_SHIFT = round1(sum(Z2.x.slice(Z2.from - 2, Z2.to - 1)));
const Z2_ENDS = round1(Z2.x[Z2.from - 1] + Z2.x[Z2.to - 1]);
const Z2_SYM = `${sumRange(Z2.from, Z2.to)} ${SYM.xi}`;
const z2Terms = Z2_RANGE.map((v) => ms1(v));
const z2Names = Z2_RANGE.map((_, k) => xSub(Z2.from + k));

// ───────────────────────────── zadanie 3: predykcja na scenie ─────────────────────────────

const Z3_N = Z3.x.length;
const Z3_SUM = total(Z3.x);
const Z3_MEAN = Z3_SUM / Z3_N;
const Z3_NEW_SUM = round1(Z3_SUM + Z3.add);
const Z3_TRUTH = Z3_NEW_SUM / (Z3_N + 1);
const Z3_WRONG = (Z3_MEAN + Z3.add) / 2;

interface Z3State {
  x: number[];
}

const z3Demo: Demo<Z3State> = {
  params: [],
  init: () => ({ x: [...Z3.x, Z3.add] }),
  view(s) {
    const n = s.x.length;
    const top = axisTop(Math.max(...s.x));
    const cam = chartCam(top, AREA_TASK);
    const m = Z3_TRUTH;
    return {
      camera: cam,
      actors: [
        ...axesActors({ n, topMs: top }),
        { kind: 'blocks', id: 'slupki', shape: 'box', items: barItems(s.x, { color: (i) => (i === n ? 'orange' : 'blue') }) },
        { kind: 'lines', id: 'linie', series: [hLine('stara', Z3_MEAN, 'muted', { width: 1.5 }), hLine('srednia', m, 'accent', { tags: ['srednia'] })] },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            ...valueLabels(s.x, (i) => i === n, () => 'orange'),
            ...lineLabels(
              [
                { key: 'l-nowa', text: `nowa: ${ms2(m)} ms`, ms: m, color: 'accent', style: 'normal', tags: ['srednia'] },
                { key: 'l-stara', text: `stara: ${ms2(Z3_MEAN)} ms`, ms: Z3_MEAN, color: 'ink', style: 'muted', tags: [] },
              ],
              LABEL_X.plain,
              ppuOf(cam, AREA_TASK),
            ),
          ],
        },
      ],
      caption: `Pomarańczowy słupek: ${fmtInt(n)}. sesja. Cienka przygaszona linia — średnia przed jej dołożeniem, linia w kolorze wyniku — po.`,
    };
  },
  formulas(): LiveFormula[] {
    return [
      {
        result: { label: 'nowa średnia', value: Z3_TRUTH, text: ms2(Z3_TRUTH), tag: 'srednia' },
        expr: [
          '(',
          { label: 'stara suma', value: Z3_SUM, text: ms1(Z3_SUM), tag: 'sesje' },
          '+',
          { label: 'nowa sesja', value: Z3.add, text: ms1(Z3.add), tag: `x${Z3_N + 1}` },
          ')',
          '/',
          '(',
          { label: 'stara liczba sesji', value: Z3_N, text: fmtInt(Z3_N), tag: 'n' },
          '+',
          '1',
          ')',
        ],
        note: `Stara suma = stara średnia × liczba sesji = ${ms2(Z3_MEAN)} × ${fmtInt(Z3_N)} = ${ms1(Z3_SUM)}.`,
      },
    ];
  },
};

// ───────────────────────────── zadanie 4 ─────────────────────────────

const Z4_MEAN = meanOf(Z3.x);

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'studium',
    id: '0.1-z1',
    title: 'Przetłumacz trzy wzory',
    prompt: `Trzy zapisy z dokumentacji metryk. Każdy przeczytaj od środka, jak w kroku ${KROK_CZYTANIE}, i wybierz tłumaczenie na słowa. Na końcu policz trzeci wzór na liczbach.`,
    intro: `Wszystkie wzory dotyczą sesji z logu: ${SYM.xi} to czas klatki sesji numer i, n — liczba sesji w logu.`,
    stages: [
      {
        kind: 'wybor',
        id: '0.1-z1a',
        title: `Wzór 1: ${SYM.xbar} = (1/n) · ${sumRange(1, 'n')} ${SYM.xi}`,
        prompt: `Co mówi zapis \`${SYM.xbar} = (1/n) · ${sumRange(1, 'n')} ${SYM.xi}\`?`,
        options: [
          { id: 'dobrze', text: 'średnia z x = suma wszystkich x od pierwszej do n-tej sesji / liczba sesji', correct: true, why: `Od środka: ${SYM.xi} to jedna sesja, zakres od 1 do n obejmuje wszystkie, Σ każe je dodać, 1/n — podzielić przez ich liczbę, a ${SYM.xbar} nazywa wynik.` },
          { id: 'od-lewej', text: 'x razy n podzielone przez sumę', correct: false, why: 'Kusi, bo tak się czyta zdanie: od lewej do prawej, znak po znaku. Ale wzór czyta się od środka: najpierw to, co jest jedną liczbą, potem działanie na nich wszystkich. Kreska nad x nie jest osobnym „x”, a 1/n to dzielenie przez n, nie mnożenie.' },
          { id: 'bez-sigmy', text: 'wartość sesji numer i podzielona przez n', correct: false, why: `Kusi, bo ${SYM.xi} i n stoją we wzorze najbardziej na widoku. Ale przed ${SYM.xi} stoi Σ z zakresem od 1 do n — każe przejść przez wszystkie sesje, a nie wziąć jedną.` },
          { id: 'szczyt', text: 'największa wartość x podzielona przez n', correct: false, why: 'Kusi, bo kreska nad literą wygląda jak „szczyt” albo „górna granica”. Ale w statystyce kreska nad literą to umówiony znak „średnia z” — z największą wartością nie ma nic wspólnego.' },
        ],
        hints: [
          'Zacznij od środka: co jest jedną liczbą i po czym biegnie zakres pod Σ i nad nią?',
          `${SYM.xi} to czas jednej sesji; zakres od i = 1 do n to wszystkie sesje; Σ każe je dodać. Co robi 1/n?`,
          `Pełne czytanie: (1) ${SYM.xi} — jedna sesja, (2) i od 1 do n — wszystkie sesje, (3) Σ — dodaj, (4) 1/n — podziel przez liczbę sesji, (5) ${SYM.xbar} — średnia z x. Razem: średnia z x = suma wszystkich x / liczba sesji.`,
        ],
        explanation: 'To definicja średniej. W symbolach jest krótsza, ale mówi dokładnie to samo co wzór słowny z lekcji.',
        samples: { correct: ['dobrze'], wrong: ['bez-sigmy'] },
      },
      {
        kind: 'wybor',
        id: '0.1-z1b',
        title: `Wzór 2: ${SYM.phat} = k / n`,
        prompt: `Zapis \`${SYM.phat} = k / n\`, gdzie k to liczba sesji z przycięciem, a n — liczba sesji w logu. Co mówi?`,
        options: [
          { id: 'dobrze', text: 'oszacowanie szansy przycięcia z naszych sesji = sesje z przycięciem / wszystkie sesje', correct: true, why: `Daszek nad p to „oszacowanie z naszych danych”, a k / n to część sesji z przycięciem w logu. Prawdziwej szansy nie znamy — ${SYM.phat} ją przybliża.` },
          { id: 'prawda', text: 'prawdziwa szansa przycięcia w całej Stacji', correct: false, why: 'Kusi, bo k / n to konkretna, policzona liczba. Ale policzona tylko z sesji, które trafiły do logu. Daszek ostrzega właśnie przed takim odczytem: inny log dałby inną liczbę.' },
          { id: 'indeks', text: 'szansa przycięcia w sesji numer k', correct: false, why: 'Kusi, bo litera k często bywa numerem. Ale tu k nie stoi w indeksie (małą literą przy innej literze) — jest zwykłą liczbą w liczniku: ile sesji miało przycięcie.' },
          { id: 'max', text: 'największa możliwa szansa przycięcia', correct: false, why: 'Kusi, bo daszek wygląda jak strzałka w górę albo szczyt. Ale daszek to umówiony znak „oszacowanie”, a nie „maksimum”.' },
        ],
        hints: [
          `Najpierw ustal, co znaczy sam daszek. Lekcja wprowadziła go w kroku ${fmtInt(stepNo('daszek'))}.`,
          'Daszek = „oszacowanie z naszych danych”. A k / n to dzielenie liczby sesji z przycięciem przez liczbę wszystkich sesji w logu.',
          `Od środka: k — sesje z przycięciem, n — wszystkie sesje w logu, k / n — jaka część sesji miała przycięcie, ${SYM.phat} — oszacowanie szansy przycięcia. Razem: oszacowanie szansy przycięcia z naszych sesji = sesje z przycięciem / wszystkie sesje.`,
        ],
        explanation: `${SYM.phat} to częstość z naszych danych, użyta jako oszacowanie nieznanej szansy. Lekcja 2.1 pokazuje, jak ta częstość zbliża się do prawdziwej szansy przy coraz większej liczbie sesji.`,
        samples: { correct: ['dobrze'], wrong: ['prawda'] },
      },
      {
        kind: 'wybor',
        id: '0.1-z1c',
        title: `Wzór 3: ${sumRange(1, 'n')} (${SYM.xi} − ${SYM.xbar})`,
        prompt: `Co mówi zapis \`${sumRange(1, 'n')} (${SYM.xi} − ${SYM.xbar})\`?`,
        options: [
          { id: 'dobrze', text: 'dodaj, o ile każda sesja różni się od średniej (ze znakiem)', correct: true, why: `Od środka: ${SYM.xi} − ${SYM.xbar} to różnica jednej sesji od średniej (ujemna, gdy sesja jest poniżej). Nawias stoi pod Σ, więc różnicę liczymy dla każdej sesji i dopiero potem dodajemy.` },
          { id: 'bez-nawiasu', text: 'suma wszystkich x minus średnia', correct: false, why: `Kusi, bo pierwsze, co rzuca się w oczy, to Σ i ${SYM.xi}, a ${SYM.xbar} stoi na końcu. Ale nawias obejmuje całą różnicę: Σ dotyczy różnic, nie samych ${SYM.xi}. „Suma minus średnia” zapisuje się bez nawiasu: Σ${SYM.xi} − ${SYM.xbar}.` },
          { id: 'powyzej', text: 'liczba sesji powyżej średniej', correct: false, why: 'Kusi, bo różnica „sesja − średnia” kojarzy się z pytaniem, czy sesja jest powyżej. Ale Σ dodaje wartości różnic, a nie zlicza, ile z nich jest dodatnich.' },
          { id: 'kolejne', text: 'średnia różnica między kolejnymi sesjami', correct: false, why: `Kusi, bo w nawiasie stoi różnica. Ale odejmujemy ${SYM.xbar} — jedną liczbę, tę samą dla każdej sesji — a nie poprzednią sesję. Nie ma też dzielenia przez n, więc to nie jest żadna średnia.` },
        ],
        hints: [
          'Zacznij od tego, co stoi w nawiasie: co to jest dla jednej sesji?',
          `W nawiasie: ${SYM.xi} − ${SYM.xbar}, czyli o ile sesja numer i różni się od średniej. Σ stoi przed nawiasem — co każe zrobić z tymi różnicami?`,
          `Od środka: (1) ${SYM.xi} − ${SYM.xbar} — różnica jednej sesji od średniej, ze znakiem; (2) i od 1 do n — dla każdej sesji; (3) Σ — dodaj te różnice. Razem: suma różnic od średniej.`,
        ],
        explanation: 'Nawias pod Σ mówi: „najpierw policz to dla każdej sesji, potem dodaj”. Ten wzór policzysz w następnym etapie — wynik zaskakuje.',
        samples: { correct: ['dobrze'], wrong: ['bez-nawiasu'] },
      },
      {
        kind: 'liczbowe',
        id: '0.1-z1d',
        title: 'Policz wzór 3',
        prompt: `Czasy klatki ${fmtInt(Z1D.length)} sesji: ${listMs(Z1D)} ms. **Ile wynosi ${sumRange(1, 'n')} (${SYM.xi} − ${SYM.xbar})?**`,
        answer: D.total,
        tolerance: 0.01,
        answerText: fmtNum(D.total, 2),
        unit: 'ms',
        mistakes: [
          { value: D_NOPAREN, message: `To wynik „suma wszystkich x minus średnia” — nawias zgubiony. Σ dotyczy całej różnicy: najpierw różnica dla każdej sesji, potem suma.` },
          { value: D_ABS, message: 'Tu różnice są dodane bez znaku. Wzór każe dodać je ze znakiem: sesja poniżej średniej daje różnicę ujemną.' },
        ],
        solution: [
          `${SYM.xbar} = suma / liczba = ${fmtNum(D_SUM, 1)} / ${fmtInt(Z1D.length)} = ${fmtNum(D.mean, 2)}`,
          `różnice ${SYM.xi} − ${SYM.xbar}: ${devText}`,
          `suma różnic = ${devSum} = ${fmtNum(D.total, 2)}`,
        ],
        hints: [
          `Najpierw policz ${SYM.xbar}, potem różnicę dla każdej sesji.`,
          `${SYM.xbar} = ${fmtNum(D.mean, 2)}; różnice: ${devText}.`,
          `${devSum} = ${fmtNum(D.total, 2)} — i tak będzie zawsze: różnice powyżej i poniżej średniej się znoszą. Dlatego w lekcji 1.4 różnice podnosimy do kwadratu.`,
        ],
        explanation: `Suma różnic od średniej wynosi zawsze ${fmtNum(D.total, 2)}: średnia to dokładnie ten punkt, w którym nadwyżki i niedobory się równoważą. Żeby zmierzyć rozrzut, trzeba pozbyć się znaków — lekcja 1.4 robi to kwadratem.`,
        samples: { correct: fmtNum(D.total, 2), wrong: fmtNum(D_NOPAREN, 1) },
      },
    ],
    hints: [
      'Każdy etap ma własne podpowiedzi. Czytaj od środka: co jest jedną liczbą, po czym biegnie zakres, jakie działanie, jak nazywa się wynik.',
      'Kreska nad literą = „średnia z”, daszek = „oszacowanie z naszych danych”, nawias pod Σ = „najpierw dla każdej, potem dodaj”.',
      `Odpowiedzi: (a) średnia = suma / liczba; (b) oszacowanie szansy przycięcia = sesje z przycięciem / wszystkie; (c) suma różnic od średniej; (d) ${fmtNum(D.total, 2)}.`,
    ],
    explanation: 'Trzy wzory, jeden sposób czytania: od środka na zewnątrz. Każdy symbol to skrót jednego kroku, który znasz z kodu.',
  },
  {
    kind: 'liczbowe',
    id: '0.1-z2',
    title: 'Suma z zakresem',
    prompt: `Czasy klatki: ${Z2.x.map((v, k) => `${xSub(k + 1)} = ${ms1(v)}`).join('; ')} ms. **Ile wynosi ${Z2_SYM}?**`,
    answer: Z2_ANSWER,
    tolerance: 0.05,
    answerText: `${fmtNum(Z2_ANSWER, 1)} ms`,
    unit: 'ms',
    mistakes: [
      { value: Z2_ALL, message: 'To suma wszystkich czterech wartości. Liczby pod Σ i nad nią mówią, od której do której sesji dodawać.' },
      { value: Z2_SHIFT, message: 'Zakres jest przesunięty o jeden: dodane są sesje o numerach mniejszych o 1. Indeks to numer sesji, a nie pozycja liczona od zera.' },
      { value: Z2_ENDS, message: 'Dodane są tylko dwie sesje — te z końców zakresu. Zakres obejmuje też wszystkie sesje pomiędzy.' },
    ],
    solution: [`zakres: od i = ${fmtInt(Z2.from)} do ${fmtInt(Z2.to)}, czyli ${z2Names.join(', ')}`, `${Z2_SYM} = ${z2Names.join(' + ')} = ${z2Terms.join(' + ')} = ${fmtNum(Z2_ANSWER, 1)}`],
    hints: [
      'Liczby pod Σ i nad nią mówią, od której do której sesji dodajesz.',
      `Od i = ${fmtInt(Z2.from)} do ${fmtInt(Z2.to)}, czyli ${z2Names.join(', ')}.`,
      `${z2Terms.join(' + ')} = ${fmtNum(Z2_ANSWER, 1)}.`,
    ],
    explanation: `Zakres pod Σ i nad nią to zakres pętli: od ${fmtInt(Z2.from)} do ${fmtInt(Z2.to)} włącznie. W Pythonie to \`sum(x[${fmtInt(Z2.from - 1)}:${fmtInt(Z2.to)}])\` — przesunięte o jeden, bo Python liczy od zera.`,
    samples: { correct: fmtNum(Z2_ANSWER, 1), wrong: fmtNum(Z2_ALL, 1) },
  },
  {
    kind: 'predykcja',
    id: '0.1-z3',
    title: 'Jedenasta sesja',
    prompt: `${sesji(Z3_N)} ma średnią ${ms2(Z3_MEAN)} ms. Dochodzi ${fmtInt(Z3_N + 1)}. sesja z czasem klatki ${ms1(Z3.add)} ms. **Ile wyniesie nowa średnia?**`,
    input: { type: 'number', min: 0, max: 100, step: 0.1, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
    demo: z3Demo,
    hints: [
      'Średnia sama się nie dodaje. Wróć do sumy: ile wynosi suma czasów starych sesji?',
      `Stara suma = średnia × liczba sesji = ${ms2(Z3_MEAN)} × ${fmtInt(Z3_N)} = ${ms1(Z3_SUM)}. Teraz dołóż nową sesję i podziel przez nową liczbę sesji.`,
      `nowa średnia = (stara suma + nowa sesja) / (stara liczba + 1) = (${ms1(Z3_SUM)} + ${ms1(Z3.add)}) / ${fmtInt(Z3_N + 1)} = ${ms1(Z3_NEW_SUM)} / ${fmtInt(Z3_N + 1)} = ${ms2(Z3_TRUTH)}.`,
    ],
    explanation: `Nowa sesja waży tyle co jedna z ${fmtInt(Z3_N + 1)}, a nie tyle co ${fmtInt(Z3_N)} starych razem. Dlatego średnia przesuwa się o ${ms2(Z3_TRUTH - Z3_MEAN)} ms, a nie do połowy drogi.`,
    reveal(answer) {
      const g = Number(answer);
      const miss = Math.abs(g - Z3_TRUTH);
      const verdict = miss <= Z3.hit + 1e-9 ? 'trafione' : miss <= Z3.near + 1e-9 ? 'blisko' : 'daleko';
      const comment =
        verdict === 'trafione'
          ? `Tak: (${ms1(Z3_SUM)} + ${ms1(Z3.add)}) / ${fmtInt(Z3_N + 1)} = ${ms2(Z3_TRUTH)}.`
          : Math.abs(g - Z3_WRONG) <= Z3.hit
            ? `To średnia ze starej średniej i nowej sesji: (${ms2(Z3_MEAN)} + ${ms1(Z3.add)}) / 2. Tak liczona nowa sesja waży tyle co ${fmtInt(Z3_N)} starych. Policz przez sumę: stara suma + nowa sesja, podzielone przez ${fmtInt(Z3_N + 1)}.`
            : `Policz przez sumę: stara suma = ${ms2(Z3_MEAN)} × ${fmtInt(Z3_N)} = ${ms1(Z3_SUM)}, dołóż nową sesję i podziel przez ${fmtInt(Z3_N + 1)}.`;
      return { truthText: `${ms2(Z3_TRUTH)} ms`, verdict, comment };
    },
    samples: { correct: Z3_TRUTH, wrong: Z3_WRONG },
  },
  {
    kind: 'znajdz-blad',
    id: '0.1-z4',
    title: 'Średni czas klatki z dokumentacji',
    prompt: 'Analityk liczy metrykę z dokumentacji. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Dokumentacja: \`${SYM.xbar} = (1/n) · ${sumRange(1, 'n')} ${SYM.xi}\`, gdzie ${SYM.xi} to średni czas klatki i-tej sesji. W logu jest ${sesji(N)} z Areny; surowa tabela ma osobny wiersz na każdą sekundę gry.`,
    segments: [
      { id: 's1', text: `Mam ${sesji(N)}, więc n = ${fmtInt(N)}.`, isError: false, why: 'Dobrze: n to liczba wartości we wzorze, a wartością jest jedna sesja.' },
      {
        id: 's2',
        text: `Tabela ma wiersz na każdą sekundę gry, razem ${fmtInt(Z4_ROWS)} wierszy, więc dodaję wszystkie ${fmtInt(Z4_ROWS)} wartości i dzielę przez n = ${fmtInt(N)}.`,
        isError: true,
        why: `Σ biegnie po sesjach (i to numer sesji), a nie po wierszach. Tu licznik dodaje ${fmtInt(Z4_ROWS)} wierszy, a mianownik liczy ${sesji(N)} — licznik i mianownik liczą różne rzeczy. Najpierw trzeba zwinąć wiersze do jednej liczby na sesję.`,
      },
      { id: 's3', text: `${xSub(3)} to wartość trzeciej sesji w logu.`, isError: false, why: 'Dobrze: indeks to numer w kolejności zapisu.' },
      {
        id: 's4',
        text: `Wyszło ${ms2(Z4_MEAN)} ms, więc prawdziwy czas klatki Areny to dokładnie ${ms2(Z4_MEAN)} ms.`,
        isError: true,
        why: `To oszacowanie z ${sesjiN()} — inne sesje dałyby inną liczbę. Prawdziwa średnia całej Areny (μ) jest nieznana; tu, w świecie Stacji, wynosi ${fmtNum(MU, 2)} ms.`,
      },
      { id: 's5', text: `Zapiszę to jako ${SYM.muhat} = ${ms2(Z4_MEAN)} ms.`, isError: false, why: 'Dobrze: daszek uczciwie mówi, że to oszacowanie z naszych danych.' },
    ],
    correctReasoning: `Najpierw jedna liczba na sesję (średni czas klatki każdej sesji z jej wierszy), potem ${SYM.xbar} = suma ${sesjiN()} / ${fmtInt(N)}. Wynik, np. ${ms2(Z4_MEAN)} ms, podajemy jako oszacowanie: ${SYM.muhat} = ${ms2(Z4_MEAN)} ms.`,
    hints: [
      `Wróć do kroku ${KROK_CZYTANIE}: czytanie od środka zaczyna się od pytania, czym jest jedno ${SYM.xi}.`,
      'Sprawdź, czy licznik i mianownik liczą te same rzeczy. I czy wynik z jednego logu może być „dokładnie” prawdą o całej Arenie.',
      `Błędne są fragmenty drugi i czwarty. Drugi dodaje ${fmtInt(Z4_ROWS)} wierszy, a dzieli przez ${fmtInt(N)} sesji — ${SYM.xi} to jedna liczba na sesję. Czwarty bierze oszacowanie za prawdę; inne ${sesji(N)} dałoby inny wynik.`,
    ],
    explanation: `Dwa najczęstsze potknięcia przy czytaniu wzoru: zła jednostka pod Σ (wiersze zamiast sesji — o tym lekcja 0.3) i daszek wzięty za prawdę.`,
    samples: { correct: ['s2', 's4'], wrong: ['s2'] },
  },
  {
    kind: 'kolejnosc',
    id: '0.1-z5',
    title: 'Wykonaj wzór krok po kroku',
    prompt: `Ułóż kroki wykonania \`${SYM.xbar} = (1/n) · ${sumRange(1, 'n')} ${SYM.xi}\` w kolejności.`,
    items: [
      { id: 'jedno', text: `Ustal, czym jest jedno ${SYM.xi}: czas klatki jednej sesji.`, why: 'Bez tego nie wiadomo, co dodawać — wiersze, sesje czy graczy.' },
      { id: 'zakres', text: 'Odczytaj zakres indeksu: od i = 1 do n, czyli wszystkie sesje.', why: 'Zakres mówi, które wartości wchodzą do sumy — tu wszystkie.' },
      { id: 'dodaj', text: `Dodaj wszystkie ${SYM.xi} z zakresu.`, why: 'To robi Σ: pętla po zakresie.' },
      { id: 'podziel', text: 'Podziel sumę przez n.', why: '1/n · to dzielenie przez liczbę sesji — dopiero po dodaniu.' },
      { id: 'nazwij', text: `Nazwij wynik: średnia z x (${SYM.xbar}); gdy ma przybliżać całą Arenę — ${SYM.muhat}.`, why: 'Nazwa mówi, czym jest liczba i czy to tylko oszacowanie.' },
    ],
    hints: [
      `Wróć do kroku ${KROK_CZYTANIE}: kolejność czytania od środka na zewnątrz.`,
      `Zanim cokolwiek dodasz, musisz wiedzieć, czym jest jedno ${SYM.xi} i które wartości wchodzą do sumy.`,
      `Pełna kolejność: jedno ${SYM.xi} (czas klatki sesji) → zakres od 1 do n → dodaj → podziel przez n → nazwij wynik. Przykład z lekcji: ${fmtInt(N)} czasów sesji → wszystkie ${fmtInt(N)} → suma → suma / ${fmtInt(N)} → ${SYM.xbar}, a jako oszacowanie całej Areny ${SYM.muhat}.`,
    ],
    explanation: 'Ta sama kolejność działa dla każdego wzoru: najpierw co jest jedną liczbą, potem zakres, działanie i nazwa wyniku.',
    samples: { correct: ['jedno', 'zakres', 'dodaj', 'podziel', 'nazwij'], wrong: ['dodaj', 'jedno', 'zakres', 'podziel', 'nazwij'] },
  },
];

function sesjiN(): string {
  return `${fmtInt(N)} sesji`;
}
