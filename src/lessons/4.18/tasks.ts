import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { radicalInverse, radicalInverseDigits } from '../../stats/sequences';
import { Rng } from '../../stats/rng';
import { makeEnv } from '../../engine/env';
import type { Vec3 } from '../../world';
import { ARENA, CONV_N, DEFAULT_OPTIONS, DEFAULT_SEED_X, FORK, HALTON_BASES, N_PROBES, RADIUS, SEGMENT_POINTS, probesNom, TYPICAL, TYPICAL_RANGE, verdictTypical, coverage, layout, layoutData, stepNo, volumePerProbe, world, type Coverage } from './model';
import { hallScene } from './scene';

const SPACING = 1.5;       // m: najmniejszy dozwolony odstęp w scenariuszu (i)
const TUNNEL_CELLS = 3;    // kratki 3 × 3 × 3 w scenariuszu (iii)
const unscrambled = (m: 'halton' | 'sobol'): Coverage => coverage(layout(m, new Rng(1), DEFAULT_OPTIONS), ARENA);
const HALTON_GAP = unscrambled('halton').minGap!, SOBOL_GAP = unscrambled('sobol').minGap!;
const HALTON_HOLE = unscrambled('halton').hole, SOBOL_HOLE = unscrambled('sobol').hole;

// ───────────────────────────── 1. dobierz metodę ─────────────────────────────

const z1: MethodTask = {
  kind: 'dobierz-metode', id: '4.18-z1', title: 'Którą metodę rozmieszczenia wybrać',
  prompt: 'Do każdego zadania dobierz jedno rozmieszczenie punktów. Liczy się cel, nie to, które rozmieszczenie wygląda najrówniej.',
  options: [
    { id: 'losowe', label: 'losowe' },
    { id: 'drganie', label: 'z drganiem' },
    { id: 'ciag', label: 'Halton lub Sobol' },
    { id: 'poisson', label: 'dysk Poissona' },
  ],
  scenarios: [
    {
      id: 'mapa', correct: 'poisson',
      text: `${probesNom(N_PROBES)} do mapy czasu klatki w Arenie; sondy nie mogą stać bliżej niż ${fmtNum(SPACING, 1)} m, bo zakłócają się.`,
      why: `Wymagany odstęp to właśnie definicja dysku Poissona: kandydata bliższego niż ${fmtNum(SPACING, 1)} m od postawionej sondy odrzucamy. Losowe i z drganiem mogą postawić dwie sondy tuż obok siebie, a Halton i Sobol przy ${fmtInt(N_PROBES)} punktach mają najmniejszy odstęp ${fmtNum(HALTON_GAP, 2)} m i ${fmtNum(SOBOL_GAP, 2)} m, więc wymogu nie spełniają.`,
    },
    {
      id: 'srednia', correct: 'ciag',
      text: `Oszacować średni czas klatki po objętości Warsztatu z ${fmtInt(CONV_N[2])} punktów pomiaru wirtualnej kamery, jak najdokładniej.`,
      why: 'Do średniej po objętości liczy się tempo zbiegania, a ciągi o niskiej rozbieżności zbiegają szybciej niż losowe punkty i niż siatka z drganiem przy tej samej liczbie punktów. Jeśli raport wymaga niepewności wyniku, bierzemy wersję przemieszaną i liczymy kilka powtórzeń.',
    },
    {
      id: 'tunel', correct: 'drganie',
      text: `Szybko, bez specjalnych tablic i bibliotek, ${fmtInt(TUNNEL_CELLS ** 3)} punktów w Tunelu tak, żeby żaden fragment nie został pusty.`,
      why: `${fmtInt(TUNNEL_CELLS ** 3)} = ${TUNNEL_CELLS} × ${TUNNEL_CELLS} × ${TUNNEL_CELLS}: dzielimy Tunel na ${fmtCount(TUNNEL_CELLS ** 3, 'kratkę', 'kratki', 'kratek')} i w każdej losujemy jeden punkt, więc żadna kratka nie jest pusta z konstrukcji, a kod to trzy pętle i losowa liczba. Losowe punkty mogą zostawić dziury, a dysk Poissona wymaga dobrania promienia i pętli z odrzucaniem, czyli więcej pracy, niż pozwala „szybko, bez bibliotek”.`,
    },
    {
      id: 'gracze', correct: 'losowe',
      text: 'Test, który ma udawać ruch prawdziwych graczy; skupiska są tu cechą, nie wadą.',
      why: 'Prawdziwi gracze też zbijają się w skupiska i zostawiają puste miejsca, więc równe rozmieszczenie byłoby nierealne. Zwykłe losowanie robi to samo. W praktyce lepsze od niego są trajektorie ze świata.',
    },
  ],
  hints: [
    'Zacznij od celu każdego zadania: mapa z odstępem, średnia po objętości, brak pustych miejsc, udawanie ruchu graczy.',
    'Odstęp zadany z góry daje dysk Poissona; najdokładniejsza średnia po objętości z wielu punktów to ciąg o niskiej rozbieżności; „żaden fragment pusty przy zadanej liczbie punktów” daje podział na kratki; skupiska chciane to zwykłe losowanie.',
    `Mapa → dysk Poissona. Średnia po objętości → Sobol albo Halton (przemieszany, jeśli potrzebna niepewność). Tunel → z drganiem (${TUNNEL_CELLS} × ${TUNNEL_CELLS} × ${TUNNEL_CELLS} kratki). Ruch graczy → losowe.`,
  ],
  explanation: 'Nie ma jednego najlepszego rozmieszczenia: wybór zależy od celu. Dla mapy liczy się pokrycie i odstęp, dla średniej tempo zbiegania, dla prostoty gwarancja kratek, a dla realizmu zwykła losowość.',
  samples: { correct: { mapa: 'poisson', srednia: 'ciag', tunel: 'drganie', gracze: 'losowe' }, wrong: { mapa: 'losowe', srednia: 'losowe', tunel: 'losowe', gracze: 'losowe' } },
};

// ───────────────────────────── 2. odwrotność rodnikowa ─────────────────────────────

const INDEX = 11, BASE = 2;
const digits = radicalInverseDigits(INDEX, BASE);
const binary = [...digits.digits].reverse().join('');
const ANSWER = radicalInverse(INDEX, BASE);
const unreversed = parseInt(binary, 2) / 2 ** binary.length;       // cyfry nieodwrócone: 0,1011

const z2: NumericTask = {
  kind: 'liczbowe', id: '4.18-z2', title: `Punkt numer ${INDEX} ciągu Haltona`,
  prompt: `Współrzędne punktu ciągu Haltona liczymy z [[odwrotność rodnikowa|odwrotności rodnikowej]] jego numeru. **Ile wynosi pierwsza współrzędna (baza ${BASE}) punktu numer ${INDEX}?** Wpisz ułamek dziesiętny.`,
  answer: ANSWER, tolerance: 0.0001, answerText: fmtNum(ANSWER, 4),
  mistakes: [
    { value: unreversed, message: 'Cyfry zostały przepisane za przecinek bez odwrócenia. Odbicie lustrzane zmienia kolejność cyfr.' },
    { value: INDEX, message: 'To sam numer punktu. Współrzędna musi leżeć między 0 a 1.' },
    { value: radicalInverse(INDEX, HALTON_BASES[1]), message: `To odwrotność rodnikowa w złej bazie. Pierwsza współrzędna używa bazy ${BASE}, bo Halton bierze kolejne liczby pierwsze od ${HALTON_BASES[0]}.` },
  ],
  hints: [
    'Zapisz numer w systemie dwójkowym i zastanów się, co znaczy „odbicie cyfr za przecinek”.',
    `${INDEX} w zapisie dwójkowym to ${binary}; po odbiciu cyfr za przecinek dostajemy 0,${digits.digits.join('')}.`,
    `${digits.digits.map((d, k) => `${d} / ${fmtInt(BASE ** (k + 1))}`).join(' + ')} = ${fmtNum(ANSWER, 4)}`,
  ],
  solution: [
    `Numer ${INDEX} zapisany dwójkowo: ${binary}.`,
    `Odbijamy cyfry za przecinek: 0,${digits.digits.join('')} (najmłodsza cyfra staje się pierwszą po przecinku).`,
    `Wagi kolejnych miejsc po przecinku to ${digits.digits.map((_, k) => `1 / ${fmtInt(BASE ** (k + 1))}`).join(', ')}: ${digits.digits.map((d, k) => `${d} / ${fmtInt(BASE ** (k + 1))}`).join(' + ')} = ${fmtNum(ANSWER, 4)}.`,
  ],
  explanation: 'Odwrotność rodnikowa rozkłada numer na cyfry w danej bazie i ustawia je w odwrotnej kolejności za przecinkiem: najmłodsza cyfra dostaje największą wagę. Dzięki temu kolejne numery trafiają daleko od poprzednich.',
  samples: { correct: fmtNum(ANSWER, 4), wrong: fmtNum(unreversed, 4) },
};

// ───────────────────────────── 3. predykcja na scenie ─────────────────────────────

interface PairState { pts: Vec3[]; cov: Coverage }
const pairDemo: Demo<PairState> = {
  params: [],
  init: (env) => layoutData(layout('losowe', world(env, FORK.zadanie), DEFAULT_OPTIONS), ARENA),
  view: (s, env) => hallScene({
    size: ARENA, pts: s.pts, cov: env.answers['4.18-z3'] === undefined ? null : s.cov,
    caption: env.answers['4.18-z3'] === undefined ? 'Nowe losowanie: sondy bez żadnych oznaczeń.' : 'Pomarańczowa kreska łączy najbliższą parę.',
  }),
};
const SAMPLE_GAP = layoutData(layout('losowe', world(makeEnv(DEFAULT_SEED_X, {}), FORK.zadanie), DEFAULT_OPTIONS), ARENA).cov.minGap!;
const PAIRS = (N_PROBES * (N_PROBES - 1)) / 2;
const SIDE = Math.cbrt(volumePerProbe(ARENA, N_PROBES));

const z3: PredictTask = {
  kind: 'predykcja', id: '4.18-z3', title: 'Najbliższa para losowych sond',
  prompt: `Nowe losowanie: ${probesNom(N_PROBES)} rozstawionych losowo w Arenie (to inne punkty niż w kroku 1). **Jak blisko siebie stanie najbliższa para sond?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 3, step: 0.05, format: (v) => `${fmtNum(v, 2)} m` },
  demo: pairDemo,
  hints: [
    'Wśród wielu par sond któraś prawie zawsze stoi bardzo blisko siebie.',
    `Sond jest ${fmtInt(N_PROBES)}, więc par jest ${fmtInt(N_PROBES)} × ${fmtInt(N_PROBES - 1)} / 2 = ${fmtInt(PAIRS)}: to mnóstwo okazji do przypadkowego zbliżenia.`,
    `Bok sześcianu przypadającego na sondę to ok. ${fmtNum(SIDE, 1)} m, ale to odległość dla siatki. Najbliższa para losowych sond stoi wielokrotnie bliżej: zwykle kilkadziesiąt centymetrów (ok. ${fmtNum(TYPICAL.losoweGap, 2)} m średnio z wielu losowań).`,
  ],
  explanation: `Par sond jest ${fmtInt(N_PROBES)} × ${fmtInt(N_PROBES - 1)} / 2 = ${fmtInt(PAIRS)}; wśród tylu par któraś prawie zawsze wypada bardzo blisko, to [[paradoks urodzin]] w przestrzeni. Dysk Poissona usuwa tę wadę z definicji.`,
  reveal: (answer, state) => {
    const truth = (state as PairState).cov.minGap!, g = Number(answer);
    const named = Math.abs(g - SIDE) <= 0.3;   // „bok sześcianu przypadającego na sondę”
    const tv = verdictTypical(g, truth, 0.15, 0.4, TYPICAL_RANGE.gap), verdict = named ? 'daleko' : tv.verdict;
    return {
      truthText: `${fmtFixed(truth, 2)} m`, verdict,
      comment: `${verdict === 'trafione' && tv.typicalOnly ? `Twój typ zgadza się z typowym wynikiem; to losowanie wypadło ${fmtFixed(truth, 2)} m. ` : ''}W tym losowaniu najbliższa para stoi ${fmtFixed(truth, 2)} m od siebie, a średnio z wielu losowań ok. ${fmtNum(TYPICAL.losoweGap, 2)} m. Bok sześcianu na sondę (ok. ${fmtNum(SIDE, 1)} m) opisuje siatkę, a losowych par jest ${fmtInt(PAIRS)}, więc któraś prawie zawsze wypada tuż obok siebie.`,
    };
  },
  samples: { correct: Math.round(SAMPLE_GAP * 20) / 20, wrong: Math.round(SIDE * 20) / 20 },
};

// ───────────────────────────── 4. wybór ─────────────────────────────

const z4: ChoiceTask = {
  kind: 'wybor', id: '4.18-z4', title: 'Prawdziwe zdania o rozmieszczeniach', multiple: true,
  prompt: 'Które zdania o ciągach o niskiej rozbieżności i rozmieszczeniu sond są prawdziwe? Zaznacz wszystkie prawdziwe.',
  options: [
    { id: 'a', correct: true, text: 'Każdy kolejny punkt ciągu Haltona wpada w jedną z największych luk między dotychczasowymi punktami (osobno na każdej osi).',
      why: `Tak: na odcinku od 0 do 1 punkty ${SEGMENT_POINTS.slice(0, 4).map((x) => fmtNum(x, 3)).join('; ')}… zawsze lądują w największej luce. W bazach ${HALTON_BASES[1]} i ${HALTON_BASES[2]} jest tak samo, tylko największych luk bywa kilka naraz.` },
    { id: 'b', correct: true, text: 'Oszacowanie z punktów Sobola zbiega szybciej niż z punktów losowych.',
      why: `Tak: błąd losowych punktów maleje jak 1 / pierwiastek z liczby punktów, a u Sobola szybciej; przy kilku tysiącach punktów jest kilka razy mniejszy (krok ${stepNo('zbieganie')}).` },
    { id: 'c', correct: false, text: 'Wzór na błąd z próby losowej poprawnie opisuje błąd oszacowania z ciągu Sobola.',
      why: 'Kusi, bo to też punkty w hali. Ale ciąg nie jest losowy: jego błąd jest zwykle 2–4 razy mniejszy niż daje wzór, a żeby go ocenić, trzeba przemieszania i kilku powtórzeń (pułapka 2).' },
    { id: 'd', correct: false, text: 'Punkty Haltona nie mogą się zgrać z niczym regularnym w hali.',
      why: 'Kusi, bo to nie jest siatka. Ale ciąg jest deterministyczny, a przy dużych bazach (wyższe wymiary) jego punkty układają się w ukośne pasy, więc regularny wzór hali nadal może się z nim zgrać.' },
    { id: 'e', correct: true, text: `Przy ${fmtInt(N_PROBES)} sondach dysk Poissona o promieniu ${fmtNum(RADIUS, 1)} m daje średnio (z wielu losowań) najmniejszą największą dziurę z pięciu rozmieszczeń.`,
      why: `Tak: ok. ${fmtNum(TYPICAL.poissonHole, 1)} m, wobec ${fmtNum(SOBOL_HOLE, 1)} m u Sobola, ${fmtNum(HALTON_HOLE, 1)} m u Haltona i ok. ${fmtNum(TYPICAL.losoweHole, 1)} m przy losowych sondach.` },
  ],
  hints: [
    'Sprawdź każde zdanie osobno: które opisuje sposób działania metody, a które przenosi własność z innej metody?',
    'Ciągi o niskiej rozbieżności nie są losowe, więc wzory dla punktów losowych do nich nie pasują. A „nie są siatką” nie znaczy „nie mogą się z niczym zgrać”.',
    'Prawdziwe: a, b, e. Fałszywe: c (wzór dla losowych zawyża błąd ciągu) i d (ciąg jest deterministyczny i ma własne wady).',
  ],
  explanation: 'Ciągi o niskiej rozbieżności są lepsze w pokryciu i w szacowaniu średniej, ale nie są losowe: nie mają zwykłego błędu losowego, a zgrać się z regularnością mogą. Dysk Poissona ma najmniejszą dziurę, bo wymusza odstęp.',
  samples: { correct: ['a', 'b', 'e'], wrong: ['c'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
