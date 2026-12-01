/**
 * Lekcja 4.12 — zadania: dlaczego nie ta sama sól (wybór), część wspólna przy różnych solach (liczbowe),
 * próba dzienna (predykcja na siatce), cztery zapytania BigQuery (znajdź błąd), narzędzie do zadania (dobierz metodę).
 */
import { fmtCount, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import { DAY_1, DAY_2, MOD_BASE, N_BIG, N_PLAYERS, PCT, PCT_WIDE, countOf, mask, day1, day2, expectedOverlap, overlap, telemetry, wide } from './model';
import { gridScene } from './scene';

const share = (pct: number): string => fmtNum(pct / MOD_BASE, 2);

// ───────────── 1. wybór ─────────────

const z1: ChoiceTask = {
  kind: 'wybor', id: '4.12-z1', title: 'Dlaczego nie ten sam skrót',
  prompt: 'Dlaczego nie wolno użyć tego samego skrótu (tej samej soli) do próby telemetrii i do grupy eksperymentu?',
  options: [
    { id: 'te-same', correct: true, text: `Ten sam skrót daje ten sam wynik dla tego samego gracza, więc obie grupy to ci sami gracze (a próba ${PCT}% zawiera się w ${PCT_WIDE}%). Grupy nie są od siebie niezależne i efektu eksperymentu nie da się oddzielić od efektu próby.`,
      why: `Tak. Przy tej samej soli i tym samym progu część wspólna to cała grupa (${fmtInt(countOf(telemetry()))} z ${fmtInt(countOf(telemetry()))}), a przy progu ${PCT_WIDE}% mniejsza próba w całości siedzi w większej (${fmtInt(overlap(telemetry(), wide()))} z ${fmtInt(countOf(telemetry()))}).` },
    { id: 'zuzycie', correct: false, text: 'Skrót „zużywa się” po pierwszym losowaniu i drugie wychodzi mniej losowe.',
      why: 'Kusi, bo tak działa generator ze stanem: każda liczba przesuwa stan. Ale skrót nie ma stanu — drugie losowanie to dokładnie ten sam rachunek, więc wychodzi dokładnie to samo, a nie „mniej losowo”.' },
    { id: 'kolizje', correct: false, text: 'Przy dwóch losowaniach skróty zaczną się powtarzać (kolizje).',
      why: 'Kusi, bo kolizje skrótów istnieją. Ale liczba różnych skrótów zależy od liczby graczy i rozmiaru skrótu, a nie od tego, ile razy ich użyjemy.' },
    { id: 'mniejsza', correct: false, text: `Druga grupa wyjdzie mniejsza niż ${PCT}%, bo część miejsc jest już zajęta.`,
      why: 'Kusi obraz „miejsca zajętego przez pierwszą grupę”. Ale skrót niczego nie rezerwuje: druga grupa wychodzi dokładnie tak samo liczna — to ci sami gracze.' },
  ],
  hints: [
    'Zastanów się, co dostaje gracz w drugim rachunku, jeśli klucz i sól się nie zmieniły.',
    'Skrót nie ma stanu: ten sam gracz i ta sama sól dają ten sam skrót, więc tę samą resztę.',
    'Obie grupy składają się z tych samych graczy, więc eksperyment w całości siedzi w próbie telemetrii i nie da się porównać go z resztą graczy w próbie.',
  ],
  explanation: 'Ta sama sól powtarza to samo losowanie. Niezależne grupy wymagają różnych soli.',
  samples: { correct: ['te-same'], wrong: ['zuzycie'] },
};

// ───────────── 2. liczbowe ─────────────

const Z2 = { n: N_BIG, pA: 10, pB: 20 } as const;
const Z2_ANSWER = expectedOverlap(Z2.n, Z2.pA, Z2.pB);
const z2: NumericTask = {
  kind: 'liczbowe', id: '4.12-z2', title: 'Część wspólna dwóch grup',
  prompt: `Stacja ma ${fmtInt(Z2.n)} graczy. Próba telemetrii to ${Z2.pA}% graczy (sól \`'telemetria'\`), grupa eksperymentu ${Z2.pB}% (sól \`'samouczek'\`). Ilu graczy spodziewasz się w obu grupach naraz?`,
  answer: Z2_ANSWER, tolerance: 0, answerText: fmtCount(Z2_ANSWER, 'gracz', 'graczy', 'graczy'),
  mistakes: [
    { value: (Z2.n * Z2.pA) / MOD_BASE, message: 'Tak byłoby przy tej samej soli: mniejsza grupa w całości w większej. Tu sole są różne.' },
    { value: (Z2.n * (Z2.pA + Z2.pB)) / MOD_BASE, message: 'To suma obu grup. Pytanie dotyczy graczy, którzy są w obu naraz.' },
    { value: (Z2.n * Z2.pB) / MOD_BASE, message: 'To wielkość większej grupy. Część wspólna musi być mniejsza od każdej z grup.' },
  ],
  hints: [
    'Przy różnych solach przydziały są niezależne: szansa bycia w obu grupach to iloczyn szans.',
    `${share(Z2.pA)} × ${share(Z2.pB)} = ${fmtNum((Z2.pA * Z2.pB) / MOD_BASE ** 2, 2)}`,
    `część wspólna = liczba graczy × szansa A × szansa B = ${fmtInt(Z2.n)} × ${share(Z2.pA)} × ${share(Z2.pB)} = ${fmtInt(Z2_ANSWER)}`,
  ],
  solution: [
    'Różne sole, więc przydziały do grup są niezależne.',
    `spodziewana część wspólna = liczba graczy × szansa A × szansa B = ${fmtInt(Z2.n)} × ${share(Z2.pA)} × ${share(Z2.pB)} = ${fmtInt(Z2_ANSWER)}`,
  ],
  explanation: `Niezależne losowania: ${fmtInt(Z2.n)} × ${share(Z2.pA)} × ${share(Z2.pB)} = ${fmtInt(Z2_ANSWER)}. W prawdziwych danych wyjdzie liczba bliska tej, a nie dokładnie ta.`,
  samples: { correct: fmtInt(Z2_ANSWER), wrong: fmtInt((Z2.n * Z2.pA) / MOD_BASE) },
};

// ───────────── 3. predykcja: próba dzienna ─────────────

export const Z3_ID = '4.12-z3';
const Z3_HIT = [15, 35] as const, Z3_NEAR = [5, 60] as const;
interface DayState { d1: number; d2: number; ab: number }
const dayDemo: Demo<DayState> = {
  params: [],
  init: () => ({ d1: countOf(day1()), d2: countOf(day2()), ab: overlap(day1(), day2()) }),
  view: (s, env): SceneSpec => {
    const answered = env.answers[Z3_ID] !== undefined;
    return answered
      ? gridScene({ key: 'z3-oba', a: day1(), b: day2(), nameA: `dzień ${DAY_1}`, nameB: `dzień ${DAY_2}` },
        [{ key: 'a', text: `dzień ${DAY_1}: ${fmtInt(s.d1)}`, color: 'blue' }, { key: 'b', text: `dzień ${DAY_2}: ${fmtInt(s.d2)}`, color: 'orange' }, { key: 'ab', text: `oba dni: ${fmtInt(s.ab)}`, color: 'accent' }],
        'Niebieskie: tylko pierwszy dzień. Pomarańczowe: tylko drugi. Fioletowe: oba dni.')
      : gridScene({ key: 'z3-dzien', a: day1(), nameA: `dzień ${DAY_1}` }, [{ key: 'a', text: `dzień ${DAY_1}: ${fmtInt(s.d1)}`, color: 'blue' }],
        `Próba dnia ${DAY_1} (sól = numer dnia). Drugi dzień zapali się po odpowiedzi.`);
  },
  intro: 'Siatka 10 000 graczy z próbą pierwszego dnia.',
};
/** Od tylu graczy odpowiedź wygląda na „ta sama sól” (cała próba dnia to ok. 500); poniżej — zwykłe przeszacowanie. */
export const Z3_SAME = (0.8 * N_PLAYERS * PCT) / MOD_BASE;
const z3: PredictTask = {
  kind: 'predykcja', id: Z3_ID, title: 'Próba dzienna',
  prompt: `Próba dzienna ${PCT}%: gracz jest w próbie, gdy skrót(gracz, sól) modulo ${MOD_BASE} < ${PCT}, a sól to numer dnia (${DAY_1}, potem ${DAY_2}). **Ilu z ${fmtInt(N_PLAYERS)} graczy będzie w próbie oba kolejne dni?**`,
  input: { type: 'number', min: 0, max: 500, step: 1, format: (v) => fmtCount(v, 'gracz', 'graczy', 'graczy') },
  hints: [
    'Sól zmienia się z dnia na dzień. Co to mówi o związku między próbami dwóch dni?',
    'Różne sole to niezależne losowania: szansa bycia w próbie oba dni to iloczyn szans.',
    `${fmtInt(N_PLAYERS)} × ${share(PCT)} × ${share(PCT)} = ${fmtNum(expectedOverlap(N_PLAYERS, PCT, PCT), 1)}; prawdziwa liczba waha się wokół tego o kilka.`,
  ],
  explanation: `Różne sole to niezależne losowania, więc oba dni trafi ok. ${fmtInt(N_PLAYERS)} × ${share(PCT)} × ${share(PCT)} = ${fmtNum(expectedOverlap(N_PLAYERS, PCT, PCT), 1)} graczy.`,
  demo: dayDemo,
  reveal: (answer, state) => {
    const g = Number(answer), s = state as DayState, e = expectedOverlap(N_PLAYERS, PCT, PCT);
    const verdict = g >= Z3_HIT[0] && g <= Z3_HIT[1] ? 'trafione' : g >= Z3_NEAR[0] && g <= Z3_NEAR[1] ? 'blisko' : 'daleko';
    const base = `Różne sole to niezależne losowania: powtórzy się ok. ${fmtInt(N_PLAYERS)} × ${share(PCT)} × ${share(PCT)} = ${fmtNum(e, 1)} graczy, tu ${fmtInt(s.ab)}.`;
    const comment = g < Z3_NEAR[0] ? `Inna sól nie znaczy „nikt się nie powtórzy” — znaczy „powtórzy się tylu, ilu przy niezależnym losowaniu”. ${base}`
      : g >= Z3_SAME ? `Tak byłoby przy tej samej soli (ta sama próba). ${base}`
        : g > Z3_NEAR[1] ? `Za dużo. Różne sole to niezależne losowania, więc szansa bycia w próbie oba dni to iloczyn szans: ${share(PCT)} × ${share(PCT)}. ${base}` : base;
    return { truthText: fmtCount(s.ab, 'gracz', 'graczy', 'graczy'), verdict, comment };
  },
  samples: { correct: overlap(day1(), day2()), wrong: 0 },
};

// ───────────── 4. znajdź błąd ─────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '4.12-z4', title: 'Cztery zapytania o próbę 5%',
  prompt: 'Które zapytania nie dają stałej próby 5% graczy? Zaznacz wszystkie błędne.',
  context: 'Tabela `projekt.stacja.gracze` ma jeden wiersz na gracza; `gracz_nr` to liczba całkowita nadawana przez cztery węzły co 4. Analitycy napisali cztery zapytania wybierające stałą próbę 5% graczy.',
  segments: [
    { id: 'a', text: '(a) WHERE MOD(FARM_FINGERPRINT(CAST(gracz_nr AS STRING)), 100) < 5', isError: true,
      why: `Błąd: \`FARM_FINGERPRINT\` zwraca liczbę ze znakiem, a \`MOD\` zachowuje znak. Wszystkie ujemne reszty spełniają warunek — próba ma ok. ${fmtNum(50 + PCT / 2, 1)}% graczy.` },
    { id: 'b', text: '(b) WHERE MOD(gracz_nr, 100) < 5', isError: true,
      why: `Błąd: wynik zależy od sposobu nadawania numerów. Przy numeracji co 4 reszty to tylko 0, 4, …, 96, a warunek łapie 0 i 4 — próba ma ${fmtPct(countOf(mask(N_PLAYERS, PCT, 1, 'reszta', 4)) / N_PLAYERS, 1)} graczy.` },
    { id: 'c', text: "(c) WHERE MOD(ABS(FARM_FINGERPRINT(CONCAT('telemetria-2026:', CAST(gracz_nr AS STRING)))), 100) < 5", isError: false,
      why: 'Poprawne: skrót z solą (napis przed numerem), reszta z liczby nieujemnej. `ABS` zawodzi tylko dla jednej z 2^64 wartości skrótu (najmniejszej liczby INT64).' },
    { id: 'd', text: '(d) CREATE VIEW proba AS SELECT * FROM `projekt.stacja.gracze` WHERE RAND() * 100 < 5', isError: true,
      why: 'Błąd: widok liczy się przy każdym zapytaniu, więc `RAND()` losuje od nowa — za każdym razem inni gracze i inna ich liczba (lekcja 5.21).' },
  ],
  correctReasoning: 'Stała próba to skrót z solą i reszta z liczby nieujemnej: `MOD(ABS(FARM_FINGERPRINT(CONCAT(sól, id))), 100) < 5`. Reszta ze skrótu ze znakiem łapie ujemne reszty, reszta z samego identyfikatora zależy od numeracji, a `RAND()` w widoku losuje przy każdym odczycie.',
  hints: [
    'Dla każdego zapytania zapytaj: czy da ok. 5% i czy za każdym razem tych samych graczy?',
    'Dwa zapytania psuje liczba albo znak reszty, jedno — moment, w którym odbywa się losowanie.',
    'Błędne: (a) ujemne reszty, (b) reszty z numeracji co 4, (d) `RAND()` w widoku. Poprawne: (c).',
  ],
  explanation: 'Błędne są (a), (b) i (d); poprawne jest (c): skrót z solą i reszta z liczby nieujemnej.',
  samples: { correct: ['a', 'b', 'd'], wrong: ['a', 'c'] },
};

// ───────────── 5. dobierz metodę ─────────────

const z5: MethodTask = {
  kind: 'dobierz-metode', id: '4.12-z5', title: 'Które narzędzie',
  prompt: 'Do każdej sytuacji dobierz narzędzie: skrót z solą, generator licznikowy albo zwykły generator ze stanem z zapisanym ziarnem.',
  options: [
    { id: 'skrot', label: 'skrót z solą' },
    { id: 'licznik', label: 'generator licznikowy' },
    { id: 'stan', label: 'generator ze stanem i zapisanym ziarnem' },
  ],
  scenarios: [
    { id: 'i', text: 'Stała próba graczy liczona niezależnie przez 40 serwerów i przez nocne zapytanie w BigQuery.', correct: 'skrot',
      why: 'Przydział ma zależeć tylko od gracza, a nie od kolejności czy maszyny: skrót identyfikatora z solą próby. BigQuery ma do tego `FARM_FINGERPRINT`.' },
    { id: 'ii', text: 'Symulacja miliona sesji w jednym procesie, którą trzeba umieć powtórzyć.', correct: 'stan',
      why: 'Jeden proces czyta liczby po kolei, więc wystarczy zwykły generator (na przykład PCG z lekcji 4.11) i zapisane ziarno.' },
    { id: 'iii', text: 'Tysiąc botów w równoległych procesach; każdy potrzebuje swojej liczby numer n i nie może czekać na innych.', correct: 'licznik',
      why: 'Liczba numer n = skrót(numer bota, n): każdy bot liczy swoją liczbę od razu, bez wspólnego stanu.' },
    { id: 'iv', text: 'Losowy kolor znacznika na mapie, stały dla każdej strefy przy każdym odświeżeniu.', correct: 'skrot',
      why: 'Kolor ma zależeć tylko od strefy: skrót nazwy strefy z solą „kolory”. Generator ze stanem dawałby inny kolor przy innej kolejności rysowania.' },
  ],
  hints: [
    'Dla każdej sytuacji zapytaj: czy wynik ma zależeć tylko od klucza (gracz, bot, strefa), czy liczby są czytane po kolei w jednym miejscu?',
    'Generator licznikowy to skrót z numerem losowania: przydaje się, gdy jeden klucz potrzebuje wielu liczb.',
    'Próba graczy i kolor strefy: skrót z solą. Boty: generator licznikowy. Symulacja w jednym procesie: generator ze stanem.',
  ],
  explanation: 'Skrót z solą — jedna liczba przypięta do klucza; generator licznikowy — wiele liczb na klucz bez stanu; generator ze stanem — ciąg czytany po kolei w jednym miejscu.',
  samples: { correct: { i: 'skrot', ii: 'stan', iii: 'licznik', iv: 'skrot' }, wrong: { i: 'stan', ii: 'stan', iii: 'licznik', iv: 'skrot' } },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
