/**
 * Lekcja 6.13 — cztery zadania ze specyfikacji: 1 wybór wielokrotny (dlaczego Poisson jest za wąski),
 * 2 liczbowe (błąd standardowy z metody delta), 3 predykcja na scenie (600 graczy, ile ze 100 przedziałów
 * Poissona obejmie prawdę), 4 znajdź błąd (raport przycięć na sesję). Liczby w treściach: stałe z model.ts.
 */
import { fmtCount, fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { Demo, PredictTask, Readout, SceneSpec, Task } from '../../engine/types';
import {
  ANCHOR,
  HOURS_SIGMA,
  LEVEL,
  PLAYERS,
  SHAPE,
  TOP_K,
  WEEKS,
  Z2,
  Z2_ANSWER,
  Z2_DEN,
  Z2_NO_HOURS,
  Z2_NO_SQRT,
  Z2_SQRT,
  Z2_TOTAL,
  Z3_FAR,
  Z3_HIT,
  Z3_PLAYERS,
  Z4,
  coverage,
  hitCount,
  stepNo,
  type Coverage,
} from './model';
import { coverageScene, graczy, sesji, tygodni } from './scene';

const krok = (id: Parameters<typeof stepNo>[0]): string => fmtInt(stepNo(id));
/** Zadanie 1: liczby z treści (jak w pytaniu lekcji). */
const Z1 = { errors: 150, players: PLAYERS } as const;

// ───────────────────────────── zadanie 3: predykcja na scenie ─────────────────────────────

const STREAM_Z3 = 61;

const z3Demo: Demo<Coverage> = {
  params: [],
  intro: `${tygodni(WEEKS)} po ${graczy(Z3_PLAYERS)}; w każdym przedział z Poissona.`,
  init(env) {
    return coverage(env.seed, () => env.rng(STREAM_Z3), 'bledy', Z3_PLAYERS, SHAPE, HOURS_SIGMA, 0);
  },
  view(c): SceneSpec {
    return coverageScene({
      weeks: c.weeks,
      total: WEEKS,
      truth: c.truth,
      bands: [{ method: 'poisson', title: `Poisson przy ${fmtInt(Z3_PLAYERS)} graczach` }],
      domain: [0.25, 0.5],
      caption: 'Każda pionowa kreska to przedział z jednego tygodnia. Grube objęły prawdziwe tempo (przerywana), cienkie z lampką — chybiły.',
      empty: 'brak tygodni',
    });
  },
  readouts(c): Readout[] {
    const h = hitCount(c, 'poisson');
    return [{ label: 'przedziały, które objęły prawdę', text: `${fmtInt(h)} z ${fmtInt(c.weeks.length)}`, tag: 'trafienie', strong: true }];
  },
};

const z3: PredictTask = {
  kind: 'predykcja',
  id: '6.13-z3',
  title: `${krotnie(Z3_PLAYERS / PLAYERS, 0)} więcej graczy`,
  prompt: `Gracze tak samo zróżnicowani jak w lekcji, ale w tygodniu gra ich ${fmtInt(Z3_PLAYERS)} zamiast ${fmtInt(PLAYERS)}. Generator robi ${tygodni(WEEKS)}, a raport w każdym liczy przedział z Poissona.\n\n**Ile ze ${fmtInt(WEEKS)} przedziałów obejmie prawdziwe tempo?**`,
  input: { type: 'number', min: 0, max: WEEKS, step: 1, format: (v) => `${fmtInt(v)} na ${fmtInt(WEEKS)}` },
  hints: [
    'Więcej graczy to więcej błędów, więc przedział Poissona się zwęży. Ale prawdziwy rozrzut tempa też maleje. Co maleje szybciej?',
    'Przedział Poissona kurczy się jak pierwiastek z liczby błędów. Prawdziwy rozrzut tempa kurczy się jak pierwiastek z liczby graczy. Liczba błędów rośnie w tym samym tempie co liczba graczy.',
    `Gdy graczy jest ${krotnie(Z3_PLAYERS / PLAYERS, 0)} więcej, błędów też jest ok. ${krotnie(Z3_PLAYERS / PLAYERS, 0)} więcej: przedział Poissona zwęża się ok. pierwiastek z ${fmtInt(Z3_PLAYERS / PLAYERS)} razy i prawdziwy rozrzut tak samo. Iloraz szerokości się nie zmienia — przedział zostaje ok. ${krotnie(ANCHOR.widthRatio, 1)} za wąski, więc trafia tak samo rzadko jak przy ${fmtInt(PLAYERS)} graczach: ok. ${fmtInt(ANCHOR.poisson)} na ${fmtInt(WEEKS)}.`,
  ],
  explanation: `Ok. ${fmtInt(ANCHOR.poisson600)} na ${fmtInt(WEEKS)} — tyle samo co przy ${fmtInt(PLAYERS)} graczach. Przedział Poissona kurczy się jak pierwiastek z liczby błędów, a prawdziwy rozrzut tempa jak pierwiastek z liczby graczy; oba w tym samym tempie, więc przedział zostaje ok. ${krotnie(ANCHOR.widthRatio, 1)} za wąski i chybia tak samo często. Więcej danych nie naprawia złego założenia.`,
  reveal(answer, state) {
    const c = state as Coverage;
    const h = hitCount(c, 'poisson');
    const v = Number(answer);
    const verdict = v >= Z3_HIT[0] && v <= Z3_HIT[1] ? 'trafione' : v >= Z3_FAR || v < Z3_HIT[0] - 10 ? 'daleko' : 'blisko';
    const note =
      v >= Z3_HIT[1] + 3
        ? ' Typowa myśl „więcej danych, więc lepiej” pomija, że przedział Poissona zwęża się razem z prawdziwym rozrzutem — błąd w założeniu zostaje.'
        : verdict === 'trafione' && (h < Z3_HIT[0] || h > Z3_HIT[1])
          ? ' Typ zgodny z rachunkiem; w tym pokazie los wypadł dalej od średniej.'
          : '';
    return {
      truthText: `${fmtInt(h)} na ${fmtInt(WEEKS)}`,
      verdict,
      comment: `W tym pokazie przedział Poissona objął prawdę w ${fmtInt(h)} ${h === 1 ? 'tygodniu' : 'tygodniach'} na ${fmtInt(WEEKS)}; średnio ok. ${fmtInt(ANCHOR.poisson600)} przy ${fmtInt(Z3_PLAYERS)} graczach i ok. ${fmtInt(ANCHOR.poisson)} przy ${fmtInt(PLAYERS)}.${note}`,
    };
  },
  demo: z3Demo,
  samples: { correct: ANCHOR.poisson600, wrong: LEVEL },
};

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'wybor',
    id: '6.13-z1',
    title: 'Dlaczego Poisson jest za wąski',
    multiple: true,
    prompt: `Tydzień: ${fmtCount(Z1.errors, 'błąd', 'błędy', 'błędów')} klienta od ${graczy(Z1.players)}. **Dlaczego przedział z Poissona dla tempa błędów jest tu za wąski?** Zaznacz wszystkie trafne powody.`,
    options: [
      {
        id: 'a',
        text: 'Błędy jednego gracza mają wspólną przyczynę (sprzęt, konfiguracja), więc kolejny błąd tego gracza niesie mniej nowej informacji.',
        correct: true,
        why: 'Tak: Poisson liczy każdy błąd jak osobne losowanie. Dziesiąty błąd tego samego gracza mówi głównie o nim, a nie o buildzie.',
      },
      {
        id: 'b',
        text: `${TOP_K === 5 ? 'Pięciu' : fmtInt(TOP_K)} graczy daje połowę błędów — w innym tygodniu mogłoby ich nie być wśród ${fmtInt(Z1.players)}.`,
        correct: true,
        why: 'Tak: wynik tygodnia zależy od tego, którzy gracze akurat zagrali. Tę niepewność wyznacza liczba graczy, nie liczba błędów.',
      },
      {
        id: 'c',
        text: 'Czas gry też się losuje: inny tydzień to inne godziny w mianowniku.',
        correct: false,
        why: `Kusi, bo suma godzin naprawdę zmienia się z tygodnia na tydzień. Ale gdyby wszyscy gracze mieli to samo tempo i niezależne błędy, przedział z Poissona liczony dla tej sumy godzin, jaka wypadła, trafiałby w prawdę w ${fmtInt(LEVEL)}% tygodni — przy każdej sumie, więc i ogólnie. Losowe godziny szkodzą dopiero razem z różnym tempem graczy, a to opisuje drugi powód (kilku graczy niesie połowę błędów).`,
      },
      {
        id: 'd',
        text: `${fmtInt(Z1.errors)} to za mało zdarzeń dla Poissona.`,
        correct: false,
        why: 'Kusi, bo „małe liczby” kojarzą się z niepewnymi przedziałami. Ale przy kilkudziesięciu i więcej zdarzeniach przedział dokładny z lekcji 6.6 jest bardzo dobry — pod warunkiem, że jego założenia są spełnione. Problem leży w założeniach, nie w liczbie zdarzeń.',
      },
      {
        id: 'e',
        text: 'Bo błędy na godzinę nie są liczbą całkowitą.',
        correct: false,
        why: 'Kusi, bo Poisson liczy zdarzenia, a tempo ma przecinek. Ale przedział dla tempa powstaje z przedziału dla liczby błędów podzielonego przez czas obserwacji (lekcja 6.6) — ułamek nie jest tu przeszkodą.',
      },
    ],
    hints: [
      'Przypomnij sobie założenie przedziału z Poissona: co musi być prawdą o każdym błędzie i o czasie obserwacji?',
      `Na scenie w kroku ${krok('kto')} kropki skupiają się u kilku graczy, a wielu ma zero. W kroku ${krok('bootstrap')} bootstrap losuje graczy razem z ich godzinami. Które z powodów opisują te dwie rzeczy?`,
      'Trafne są dwa pierwsze: błędy jednego gracza nie są niezależne, a kilku graczy niesie dużą część błędów i mogłoby ich zabraknąć. Losowa suma godzin sama nie szkodzi — przy wspólnym tempie Poisson trzyma poziom dla każdej sumy. Liczba zdarzeń wystarcza, a ułamkowe tempo nie jest problemem.',
    ],
    explanation: `Przedział z Poissona zakłada niezależne błędy ze wspólnym tempem. Losowa suma godzin bez różnic w tempie by mu nie zaszkodziła; szkodzą zależne błędy i różne tempo graczy. Tu wskaźnik rozproszenia wychodzi zwykle ok. ${fmtFixed(ANCHOR.dispersion, 1)} zamiast ${fmtInt(1)}, a w ${fmtCount(WEEKS, 'tygodniu', 'tygodniach', 'tygodniach')} z generatora przedział Poissona obejmuje prawdę ok. ${fmtInt(ANCHOR.poisson)} razy zamiast ${fmtInt(LEVEL)}.`,
    samples: { correct: ['a', 'b'], wrong: ['a', 'c'] },
  },
  {
    kind: 'liczbowe',
    id: '6.13-z2',
    title: 'Błąd standardowy z reszt',
    prompt: `${graczy(Z2.n)}, średnio ${fmtFixed(Z2.meanH, 1)} h gry na gracza. Odchylenie reszt „błędy − tempo × godziny” po graczach wynosi ${fmtFixed(Z2.sd, 1)}.\n\n**Jaki jest błąd standardowy tempa błędów (na godzinę)?**`,
    answer: Z2_ANSWER,
    tolerance: 0.002,
    answerText: `ok. ${fmtFixed(Z2_ANSWER, 3)} błędu na godzinę`,
    mistakes: [
      { value: Z2_NO_HOURS, tolerance: 0.01, message: 'Podzieliłeś odchylenie reszt tylko przez pierwiastek z liczby graczy. Wtedy wychodzi niepewność „błędów na gracza”; żeby dostać „na godzinę”, trzeba jeszcze podzielić przez średnie godziny na gracza.' },
      { value: Z2_NO_SQRT, tolerance: 0.01, message: 'Zapomniałeś pierwiastka z liczby graczy: to on sprawia, że więcej graczy daje mniejszą niepewność.' },
      { value: Z2_TOTAL, tolerance: 0.002, message: 'Podzieliłeś przez łączne godziny wszystkich graczy (średnie godziny × liczba graczy). We wzorze stoi pierwiastek z liczby graczy, nie sama liczba.' },
    ],
    solution: [
      'błąd standardowy tempa = odchylenie reszt / (średnie godziny na gracza × pierwiastek z liczby graczy)',
      `pierwiastek z ${fmtInt(Z2.n)} ≈ ${fmtFixed(Z2_SQRT, 2)}; mianownik = ${fmtFixed(Z2.meanH, 1)} × ${fmtFixed(Z2_SQRT, 2)} = ${fmtFixed(Z2_DEN, 1)}`,
      `błąd standardowy = ${fmtFixed(Z2.sd, 1)} / ${fmtFixed(Z2_DEN, 1)} ≈ ${fmtFixed(Z2_ANSWER, 3)} błędu na godzinę`,
    ],
    hints: [
      `Wzór z kroku ${krok('delta')}: odchylenie reszt dzielimy przez dwie rzeczy naraz — jedną związaną z godzinami, drugą z liczbą graczy.`,
      `Pierwiastek z ${fmtInt(Z2.n)} to ok. ${fmtFixed(Z2_SQRT, 2)}. Pomnóż go przez średnie godziny na gracza — to mianownik.`,
      `${fmtFixed(Z2.meanH, 1)} × ${fmtFixed(Z2_SQRT, 2)} = ${fmtFixed(Z2_DEN, 1)}; ${fmtFixed(Z2.sd, 1)} / ${fmtFixed(Z2_DEN, 1)} ≈ ${fmtFixed(Z2_ANSWER, 3)}. Błąd standardowy tempa to ok. ${fmtFixed(Z2_ANSWER, 3)} błędu na godzinę.`,
    ],
    explanation: `Reszty mówią, o ile błędów gracz odbiega od wspólnego tempa. Ich odchylenie podzielone przez pierwiastek z liczby graczy to niepewność średniej reszty na gracza; podzielone jeszcze przez średnie godziny na gracza — niepewność tempa na godzinę: ${fmtFixed(Z2.sd, 1)} / (${fmtFixed(Z2.meanH, 1)} × ${fmtFixed(Z2_SQRT, 2)}) ≈ ${fmtFixed(Z2_ANSWER, 3)}. Przedział ${fmtInt(LEVEL)}% to tempo ± ok. dwa takie błędy standardowe.`,
    samples: { correct: fmtFixed(Z2_ANSWER, 3), wrong: fmtFixed(Z2_NO_SQRT, 2) },
  },
  z3,
  {
    kind: 'znajdz-blad',
    id: '6.13-z4',
    title: 'Raport przycięć na sesję',
    prompt: 'Analityk napisał fragment raportu. **Zaznacz zdania, w których rozumowanie się psuje** (może być więcej niż jedno).',
    context: `Dane: ${sesji(Z4.sessions)} od ${graczy(Z4.players)} z jednego tygodnia; ${fmtCount(Z4.clips, 'przycięcie', 'przycięcia', 'przycięć')} obrazu. Gracze mają różną liczbę sesji.`,
    segments: [
      { id: 's1', text: `Przycięć na sesję: ${fmtInt(Z4.clips)} / ${fmtInt(Z4.sessions)} = ${fmtFixed(Z4.clips / Z4.sessions, 2)}.`, isError: false, why: 'Dobrze: to iloraz sum — wszystkie przycięcia przez wszystkie sesje.' },
      {
        id: 's2',
        text: 'Liczba sesji jest stała, więc losowy jest tylko licznik.',
        isError: true,
        why: 'W innym tygodniu ci sami gracze zagraliby inną liczbę sesji, a inni gracze — jeszcze inną, więc mianownik też się losuje. Samo to jeszcze by nie szkodziło; szkodzi dlatego, że gracze mają różne tempo przycięć: kto akurat trafi do tygodnia z wieloma sesjami, ten przesuwa i licznik, i mianownik naraz. Tę niepewność widać dopiero, gdy jednostką jest gracz.',
      },
      {
        id: 's3',
        text: 'Przedział bootstrapowy liczę, losując sesje ze zwracaniem.',
        isError: true,
        why: 'Sesje jednego gracza są do siebie podobne (ten sam sprzęt). Losować trzeba graczy, każdego ze wszystkimi jego sesjami i przycięciami (lekcja 6.9).',
      },
      {
        id: 's4',
        text: `Metodą delta liczę resztę każdego gracza: jego przycięcia − ${fmtFixed(Z4.clips / Z4.sessions, 2)} × jego sesje, a odchylenie reszt dzielę przez (średnią liczbę sesji na gracza × pierwiastek z ${fmtInt(Z4.players)}).`,
        isError: false,
        why: `Dobrze: to wzór z kroku ${krok('delta')} — jednostką jest gracz, a reszty łączą licznik z mianownikiem.`,
      },
    ],
    correctReasoning: `Iloraz ${fmtInt(Z4.clips)} / ${fmtInt(Z4.sessions)} = ${fmtFixed(Z4.clips / Z4.sessions, 2)} jest dobry. Niepewność liczymy po graczach: albo bootstrap, który losuje ${fmtInt(Z4.players)} graczy ze zwracaniem i dzieli sumę ich przycięć przez sumę ich sesji, albo metoda delta z reszt „przycięcia − iloraz × sesje” gracza. Obie uwzględniają, że i licznik, i mianownik są losowe.`,
    hints: [
      'Przy każdym zdaniu zapytaj: co się zmieni w innym tygodniu i kto jest jednostką, którą losujemy?',
      'Jedno zdanie zakłada stały mianownik, jedno losuje złą jednostkę. Pierwsze zdanie to tylko arytmetyka.',
      'Błędne są zdania drugie i trzecie. Drugie: liczba sesji też jest losowa. Trzecie: losować trzeba graczy z ich sesjami, nie pojedyncze sesje. Pierwsze i czwarte są poprawne.',
    ],
    explanation: 'Metryka „na sesję” to iloraz dwóch losowych sum od tych samych graczy. Jednostką niepewności jest gracz — on niesie i licznik, i mianownik.',
    samples: { correct: ['s2', 's3'], wrong: ['s3'] },
  },
];

/** Do testów. */
export const _z3 = { demo: z3Demo };
