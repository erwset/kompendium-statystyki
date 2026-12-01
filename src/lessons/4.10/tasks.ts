/**
 * Lekcja 4.10 — zadania: liczbowe (pamięć 1 000 generatorów), kolejność ataku, predykcja na scenie (ile wyników do 25%),
 * wybór wielokrotny o Mersenne Twisterze. Liczby z model.ts; krzywa z predykcji to ta sama krzywa co w kroku 4.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import { BATCH_LAMPS, BYTES_PER_WORD, CURVE_BATCHES, LEVEL_NEAR, LEVEL_QUARTER, MEM_BYTES, PCG_BYTES, STATE_LAMPS, WORDS, WORD_BITS, firstBatchAtLeast, lampCurve, resultsBefore } from './model';
import { PERIOD, nextIdsText, nextResultsText, resultsText, warmScene, type Note } from './scene';

const n = fmtInt;

// ───────────────────────────── 1. liczbowe: pamięć ─────────────────────────────

export const BOTS = 1000;
export const MEM_RATIO = MEM_BYTES / PCG_BYTES;
const z1: NumericTask = {
  kind: 'liczbowe', id: '4.10-z1', title: 'Pamięć na generatory botów',
  prompt: `Symulator ma ${n(BOTS)} botów i każdy ma własny generator. Stan Mersenne Twistera to ${n(WORDS)} słowa po ${n(WORD_BITS)} lampki (bajt to 8 lampek). Stan PCG32 zajmuje ${n(PCG_BYTES)} bajtów. **Ile razy więcej pamięci zajmą stany Mersenne Twistera niż stany PCG32?**`,
  answer: MEM_RATIO, tolerance: 0.5, unit: 'razy', answerText: `${n(MEM_RATIO)} razy`,
  mistakes: [
    { value: WORDS / PCG_BYTES, message: 'Porównałeś liczbę słów z liczbą bajtów. Słowo ma kilka bajtów, więc pamięć stanu to więcej niż liczba słów.' },
    { value: BATCH_LAMPS / PCG_BYTES, message: 'Porównałeś lampki z bajtami. Bajt to kilka lampek, więc liczbę lampek trzeba najpierw zamienić na bajty.' },
    { value: BOTS * MEM_BYTES, message: 'To pamięć stanów Mersenne Twistera dla wszystkich botów, a pytanie dotyczy ilorazu dwóch pamięci.' },
  ],
  hints: [
    'Policz najpierw, ile bajtów zajmuje stan jednego generatora Mersenne Twister. Potem porównaj z drugim generatorem.',
    `Słowo ma ${n(WORD_BITS)} lampki, czyli ${n(BYTES_PER_WORD)} bajty. Słów jest ${n(WORDS)}. Liczba botów występuje przy obu generatorach.`,
    `pamięć jednego MT = ${n(WORDS)} × ${n(BYTES_PER_WORD)} = ${n(MEM_BYTES)} B; iloraz = ${n(MEM_BYTES)} / ${n(PCG_BYTES)} = ${n(MEM_RATIO)}. Cała pamięć: ${n(BOTS)} × ${n(MEM_BYTES)} B = ${n(BOTS * MEM_BYTES)} B wobec ${n(BOTS * PCG_BYTES)} B, więc liczba botów się skraca.`,
  ],
  solution: [
    `pamięć stanu jednego MT = liczba słów × bajty w słowie = ${n(WORDS)} × ${n(BYTES_PER_WORD)} = ${n(MEM_BYTES)} B`,
    `iloraz = pamięć MT / pamięć PCG32 = ${n(MEM_BYTES)} / ${n(PCG_BYTES)} = ${n(MEM_RATIO)}`,
    `Dla ${n(BOTS)} botów: ${n(BOTS * MEM_BYTES)} B wobec ${n(BOTS * PCG_BYTES)} B, ten sam iloraz.`,
  ],
  explanation: `Stany Mersenne Twistera zajmą ${n(MEM_RATIO)} razy więcej pamięci niż stany PCG32, niezależnie od liczby botów. Dla ${n(BOTS)} botów to ${n(BOTS * MEM_BYTES)} B (ok. ${fmtNum((BOTS * MEM_BYTES) / 1e6, 1)} MB) wobec ${n(BOTS * PCG_BYTES)} B. Ciężki stan to pierwsza wada Mersenne Twistera.`,
  samples: { correct: n(MEM_RATIO), wrong: n(WORDS / PCG_BYTES) },
};

// ───────────────────────────── 2. kolejność: atak testera ─────────────────────────────

const z2: OrderTask = {
  kind: 'kolejnosc', id: '4.10-z2', title: 'Atak testera krok po kroku',
  prompt: 'Ułóż w kolejności atak testera, który z zebranych identyfikatorów przewiduje następne.',
  items: [
    { id: 'zbierz', text: `Zbierz ${nextIdsText(WORDS)}.`, why: 'Kolejnych, bo luka psuje kolejność słów stanu, a nowe słowo powstaje z konkretnych sąsiadów, nie z dowolnych.' },
    { id: 'odwroc', text: 'Każdy identyfikator przepuść przez odwrócenie wygładzania.', why: 'Identyfikator to nie słowo stanu, tylko słowo po wygładzaniu. Dopiero po cofnięciu czterech kroków dostajemy lampki stanu.' },
    { id: 'tablica', text: `Ułóż odzyskane słowa w tablicę ${n(WORDS)} słów stanu, w kolejności zbierania.`, why: 'Generator ma dokładnie tyle słów stanu. Kolejność zbierania to kolejność słów w tablicy.' },
    { id: 'przekrec', text: 'Wykonaj przekręcenie tablicy.', why: `Po ${n(WORDS)} wynikach cały stan się odnawia, więc kolejne słowa powstają dopiero z przekręcenia.` },
    { id: 'wygladz', text: 'Wygładź kolejne słowa nowej tablicy: to przewidziane identyfikatory.', why: 'Generator oddaje wyniki, wygładzając słowa po kolei. Napastnik robi to samo.' },
    { id: 'porownaj', text: 'Porównaj je z identyfikatorami, które dopiero powstaną.', why: 'Zgodność z późniejszymi identyfikatorami to dowód, że stan odtworzono dobrze.' },
  ],
  hints: [
    'Najpierw trzeba mieć dane, na końcu sprawdzić, czy atak się udał. W środku odzyskujemy stan i liczymy dalej jak generator.',
    'Identyfikator nie jest jeszcze słowem stanu. Przekręcenie robi się dopiero na pełnej tablicy.',
    `zbierz ${resultsText(WORDS)} → odwróć wygładzanie → ułóż w tablicę → przekręć → wygładź kolejne słowa → porównaj`,
  ],
  explanation: 'Atak odtwarza stan z wyników i liczy dalej tak jak sam generator. Dlatego Mersenne Twister nie nadaje się do identyfikatorów, których nikt nie powinien zgadnąć.',
  samples: {
    correct: ['zbierz', 'odwroc', 'tablica', 'przekrec', 'wygladz', 'porownaj'],
    wrong: ['zbierz', 'tablica', 'odwroc', 'przekrec', 'wygladz', 'porownaj'],
  },
};

// ───────────────────────────── 3. predykcja: ile wyników do 25% ─────────────────────────────

const FIRST_QUARTER = (): number => firstBatchAtLeast(lampCurve().shares, LEVEL_QUARTER)!;
const quarterDemo: Demo<{ show: boolean }> = {
  params: [{ id: 'show', label: 'Pokaż krzywą', help: 'Włącz dopiero po odpowiedzi.', kind: 'toggle', default: false }],
  init: (env) => ({ show: env.params.show === true }),
  view: ({ show }) => {
    const run = lampCurve();
    const b = FIRST_QUARTER();
    const notes: Note[] = [{ text: 'start: jedna zapalona lampka', style: 'title' }];
    if (show) notes.push({ text: `${fmtPct(LEVEL_QUARTER)} po raz pierwszy w paczce ${n(b)}`, style: 'value', color: 'accent' }, { text: `czyli po ${n(resultsBefore(b))} wynikach`, style: 'muted' });
    return warmScene({
      wide: false, xMax: CURVE_BATCHES, shares: run.shares, upto: show ? CURVE_BATCHES : 1, pops: null, color: 'orange',
      levels: [{ pct: LEVEL_QUARTER * 100, label: fmtPct(LEVEL_QUARTER) }], notes, xTitle: `numer paczki (każda to ${resultsText(WORDS)})`,
      caption: show ? 'Krzywa: udział jedynek w kolejnych paczkach.' : 'Linia pokazuje próg. Krzywą narysujemy po Twojej odpowiedzi.',
    });
  },
  intro: 'Najpierw odpowiedz na oko, potem włącz przełącznik i sprawdź.',
};
const z3: PredictTask = {
  kind: 'predykcja', id: '4.10-z3', title: 'Ile wyników do 25%',
  prompt: `Stan Mersenne Twistera ustawiono na jedną zapaloną lampkę, reszta to zera. Wyniki liczymy w paczkach po ${n(WORDS)}. Udział jedynek to odsetek zapalonych lampek we wszystkich wynikach paczki; przy dobrze wymieszanym stanie wynosi ok. 50%. **Po ilu wynikach udział jedynek w paczce przekroczy ${fmtPct(LEVEL_QUARTER)}?** Wpisz liczbę wyników.`,
  input: { type: 'number', min: 0, max: 1_000_000, step: 1000, unit: 'wyników', format: (v) => `${n(v)} wyników` },
  hints: [
    'Każde przekręcenie rozlewa zapalone lampki tylko na kilka sąsiednich słów. Zacznij od tego, ile lampek świeci na początku, a ile powinno.',
    `Jedna paczka to jedno przekręcenie, czyli ${resultsText(WORDS)}. Zapalonych lampek przybywa mniej więcej wykładniczo, ale na początku bardzo wolno, więc do ćwiartki trzeba kilkuset przekręceń.`,
    `Do ćwiartki potrzeba kilkuset paczek, a każda to ${resultsText(WORDS)}: setki paczek × ${n(WORDS)} to setki tysięcy wyników. Dokładną liczbę pokaże krzywa na scenie.`,
  ],
  explanation: `Każde przekręcenie rozlewa zapalone lampki tylko na kilka słów, więc do wyrównania ${n(STATE_LAMPS)} lampek stanu potrzeba kilkuset przekręceń. Wolne wychodzenie z zer to druga wada Mersenne Twistera.`,
  demo: quarterDemo,
  reveal: (answer) => {
    const g = Number(answer);
    const b = FIRST_QUARTER();
    const truth = resultsBefore(b);
    const verdict = g >= 120_000 && g <= 260_000 ? 'trafione' : g >= 60_000 && g <= 500_000 ? 'blisko' : 'daleko';
    const base = `Udział ${fmtPct(LEVEL_QUARTER)} przekracza pierwszy raz paczka ${n(b)}: ${n(b - 1)} pełnych paczek × ${resultsText(WORDS)} = ${n(truth)} wyników (do ${fmtPct(LEVEL_NEAR)} trzeba dopiero ${n(resultsBefore(firstBatchAtLeast(lampCurve().shares, LEVEL_NEAR)!))}). `;
    const tail = verdict === 'daleko'
      ? g < 60_000
        ? 'Tak mało wyników to najwyżej kilkadziesiąt przekręceń. Przy tylu przekręceniach zapalone lampki dotarły tylko do kilku słów.'
        : 'Aż tyle nie trzeba: po takiej liczbie wyników stan jest już dawno wyrównany.'
      : 'Każde przekręcenie rozlewa zapalone lampki tylko na kilka słów, więc potrzeba kilkuset przekręceń.';
    return { truthText: `po ok. ${n(truth)} wynikach (paczka ${n(b)})`, verdict, comment: base + tail };
  },
  samples: { correct: 179_000, wrong: 600 },
};

// ───────────────────────────── 4. wybór: zdania o Mersenne Twisterze ─────────────────────────────

const z4: ChoiceTask = {
  kind: 'wybor', id: '4.10-z4', title: 'Co prawda o Mersenne Twisterze', multiple: true,
  prompt: 'Które zdania o Mersenne Twisterze są prawdziwe? Zaznacz wszystkie.',
  options: [
    { id: 'a', text: `Z ${n(WORDS)} kolejnych wyników 32-bitowych da się przewidzieć wszystkie następne.`, correct: true, why: `Każdy wynik to słowo stanu po odwracalnym wygładzaniu, więc ${nextResultsText(WORDS)} to cały stan.` },
    { id: 'b', text: `Okres ${PERIOD} oznacza, że jego liczby przejdą wszystkie testy losowości.`, correct: false, why: 'Kusi, bo okres jest gigantyczny. Ale okres mówi tylko, kiedy ciąg się powtórzy. Mersenne Twister oblewa dwa testy liniowości w zestawie BigCrush (lekcja 4.19), bo jego stan zmienia się samymi XOR i przesunięciami.' },
    { id: 'c', text: 'Wygładzanie wyjścia ukrywa stan generatora.', correct: false, why: 'Kusi, bo liczby po wygładzaniu wyglądają na wymieszane. Ale każdy z czterech kroków da się cofnąć, więc z wyniku wraca słowo stanu.' },
    { id: 'd', text: '`random.randrange(10)` w Pythonie korzysta z tego generatora.', correct: true, why: 'Cały moduł `random` czerpie liczby z jednego Mersenne Twistera, więc `randrange`, `shuffle` i `getrandbits` biorą je z tego samego stanu.' },
    { id: 'e', text: 'Do symulacji Monte Carlo z zapisanym ziarnem nadaje się dobrze.', correct: true, why: 'Kusi odpowiedź „nie” po krokach o przewidywalności i rozgrzewaniu. Ale w symulacji nikt nie zgaduje liczb, a zwykłe sianie (`seed`) daje od razu dobrze wymieszany stan. Dziś numpy domyślnie bierze PCG64, głównie z powodu szybkości, małego stanu i strumieni, a nie jakości Mersenne Twistera.' },
  ],
  hints: [
    'Dla każdego zdania zapytaj, czy dotyczy tego, co generator robi do wewnątrz (stan, wygładzanie), czy tego, do czego jest użyty.',
    'Okres, wygładzanie i przewidywalność to trzy osobne sprawy. Zdanie o okresie mówi o powtarzaniu się ciągu, nie o jakości liczb ani o odgadnięciu stanu.',
    `Prawdziwe są trzy zdania: o ${n(WORDS)} wynikach (stan odtwarzalny), o \`randrange\` (ten sam generator w Pythonie) i o Monte Carlo (przewidywalność nie szkodzi symulacji). Fałszywe: o okresie jako gwarancji i o ukrywaniu stanu.`,
  ],
  explanation: `Mersenne Twister ma ogromny okres i dobrą równomierność, ale stan odtwarza się z ${n(WORDS)} wyników. Do symulacji to nie przeszkadza, do identyfikatorów i tokenów jest zły.`,
  samples: { correct: ['a', 'd', 'e'], wrong: ['b', 'c'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
