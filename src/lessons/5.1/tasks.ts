/**
 * Lekcja 5.1 — pięć zadań ze specyfikacji:
 *   1 dobierz metodę (rozjazd populacji z operatem w pięciu sytuacjach), 2 liczbowe (odsetek po odfiltrowaniu botów),
 *   3 predykcja na scenie (próba 5 000 wierszy), 4 znajdź błąd, 5 wybór (jakie dane pokażą kierunek przesunięcia).
 * Liczby w treściach pochodzą z prawdy dnia (truthCounts — tryb dokładny, bez losowania).
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CameraSpec, Demo, LiveFormula, Task } from '../../engine/types';
import {
  BIG_N,
  BOTS,
  GUESS_HIT,
  GUESS_NEAR,
  LAST_MONTH_RATE,
  SAMPLE_N,
  STREAM_SAMPLE,
  STREAM_TASK,
  dayCounts,
  stepNo,
  drawDay,
  drawSample,
  rates,
  realRows,
  sampleCrashes,
  truthCounts,
  type Day,
} from './model';
import { pct, rateChart, wierszy } from './scene';

const T = truthCounts();
const TR = rates(T);

// ───────────────────────────── zadanie 1: dobierz metodę ─────────────────────────────

const z1: Task = {
  kind: 'dobierz-metode',
  id: '5.1-z1',
  title: 'Populacja i operat w pięciu sytuacjach',
  prompt: 'W każdej sytuacji jest pytanie o populację i tabela, z której liczysz (operat). Dobierz, jak operat ma się do populacji.',
  options: [
    { id: 'A', label: 'operat pokrywa populację' },
    { id: 'B', label: 'niedopokrycie' },
    { id: 'C', label: 'nadpokrycie' },
    { id: 'D', label: 'wielokrotne wpisy (ten sam element kilka razy)' },
    { id: 'E', label: 'niedopokrycie i nadpokrycie naraz' },
  ],
  scenarios: [
    {
      id: '1',
      text: 'Średni czas klatki w Arenie w tym tygodniu. Tabela `klatki` jest zapisywana tylko u graczy, którzy zgodzili się na rozszerzoną telemetrię.',
      correct: 'B',
      why: 'Gracze bez zgody grali w Arenie, ale ich klatek w tabeli nie ma. Część populacji wypada z operatu — to niedopokrycie. A zgodę dają raczej określeni gracze, więc braki nie muszą być przypadkowe.',
    },
    {
      id: '2',
      text: 'Odsetek awarii w sesjach graczy. Tabela `sesje` zawiera sesje graczy i nocne testy automatyczne.',
      correct: 'C',
      why: 'Testy automatyczne nie są graczami, a siedzą w tabeli. Operat ma elementy spoza populacji — nadpokrycie. Pomaga filtr po znaczniku testu.',
    },
    {
      id: '3',
      text: 'Ilu użytkowników odwiedziło Taras. Tabela `wejscia_strefa` ma wiersz na każde wejście do strefy.',
      correct: 'D',
      why: 'Każdy odwiedzający jest w tabeli, ale tyle razy, ile razy wszedł. Policzenie wierszy zawyży liczbę użytkowników — trzeba policzyć różne identyfikatory (`COUNT(DISTINCT uzytkownik)`).',
    },
    {
      id: '4',
      text: 'Długość sesji rozpoczętych w poniedziałek. Zapytanie bierze sesje ZAKOŃCZONE w poniedziałek.',
      correct: 'E',
      why: 'Sesja rozpoczęta w niedzielę przed północą, a zakończona w poniedziałek, wchodzi, choć do populacji nie należy (nadpokrycie). Sesja rozpoczęta w poniedziałek i trwająca po północy wypada, choć należy (niedopokrycie). Oba problemy dotyczą sesji przecinających północ, czyli zwykle długich: jedne niesłusznie wchodzą, drugie niesłusznie wypadają. Czy średnia się przesunie, zależy od tego, czy w niedzielę wieczorem gra się tak samo jak w poniedziałek. Operat i tak nie jest populacją.',
    },
    {
      id: '5',
      text: 'Czas klatki w Warsztacie w tym tygodniu. Pełna tabela `klatki`; wszyscy mają automatyczną aktualizację do buildu v1.5, który wysyła telemetrię od zeszłego tygodnia.',
      correct: 'A',
      why: 'Wszyscy gracze tego tygodnia mają klienta z telemetrią, a tabela jest pełna. Każda sesja z Warsztatu jest w operacie raz i nic spoza populacji tam nie trafia.',
    },
  ],
  hints: [
    'Przy każdej sytuacji zadaj trzy pytania: kogo z populacji nie ma na liście? czego jest na liście za dużo? kto jest na liście kilka razy?',
    'W sytuacji z poniedziałkiem narysuj oś czasu z północą po obu stronach dnia i dwie sesje, które ją przecinają: jedną na początku dnia, drugą na końcu.',
    'Pełne uzasadnienie: (1) brak graczy bez zgody → niedopokrycie; (2) testy automatyczne w tabeli sesji graczy → nadpokrycie; (3) każde wejście to osobny wiersz, odwiedzający jest kilka razy → wielokrotne wpisy; (4) wchodzą sesje z niedzieli, wypadają sesje trwające po północy → oba naraz; (5) wszyscy mają telemetrię, tabela pełna → operat pokrywa populację.',
  ],
  explanation: 'Za każdym razem porównujemy dwie listy: to, o co pytamy (populacja), i to, z czego liczymy (operat). Brak elementów to niedopokrycie, nadmiar — nadpokrycie, powtórzenia — wielokrotne wpisy. Sytuacja z Tarasem kusi odpowiedzią „operat pokrywa populację”, bo wszyscy odwiedzający są w tabeli; ale wiersz tabeli to wejście, a jednostką pytania jest użytkownik.',
  samples: { correct: { 1: 'B', 2: 'C', 3: 'D', 4: 'E', 5: 'A' }, wrong: { 1: 'B', 2: 'C', 3: 'A', 4: 'B', 5: 'A' } },
};

// ───────────────────────────── zadanie 2: liczbowe ─────────────────────────────

export const Z2_ANSWER = (100 * T.realCrash) / (T.rows - T.bots);

const z2: Task = {
  kind: 'liczbowe',
  id: '5.1-z2',
  title: 'Odsetek po odfiltrowaniu botów',
  prompt: `W tabeli \`sesje\` jest ${wierszy(T.rows)}. ${fmtInt(T.realCrash)} z nich to sesje graczy z awarią, a ${fmtInt(T.bots)} to wiersze botów testowych, bez awarii. **Jaki jest odsetek awarii wśród sesji graczy, czyli po odfiltrowaniu botów?** Podaj w procentach z dwoma miejscami po przecinku.`,
  answer: Z2_ANSWER,
  tolerance: 0.05,
  unit: '%',
  answerText: pct(Z2_ANSWER / 100),
  mistakes: [
    { value: (100 * T.realCrash) / T.rows, message: 'To dzielenie przez wszystkie wiersze tabeli, razem z botami. Boty nie są sesjami graczy — czy należą do mianownika?' },
    { value: (100 * T.realCrash) / (T.rows + T.bots), message: 'Boty trzeba z mianownika usunąć, a nie dodać ich drugi raz.' },
    { value: (100 * T.bots) / T.rows, message: 'To odsetek botów w tabeli. Pytanie dotyczy awarii.' },
  ],
  solution: [
    'odsetek awarii wśród sesji graczy = sesje z awarią / sesje graczy',
    `sesje graczy = wszystkie wiersze − wiersze botów = ${fmtInt(T.rows)} − ${fmtInt(T.bots)} = ${fmtInt(T.rows - T.bots)}`,
    `odsetek = ${fmtInt(T.realCrash)} / ${fmtInt(T.rows - T.bots)} = ${pct(Z2_ANSWER / 100)}`,
  ],
  hints: [
    'Boty nie są sesjami graczy. Czy należą do mianownika?',
    `Mianownik to ${fmtInt(T.rows)} − ${fmtInt(T.bots)}. Licznik się nie zmienia, bo boty nie mają awarii.`,
    `Mianownik: ${fmtInt(T.rows)} − ${fmtInt(T.bots)} = ${fmtInt(T.rows - T.bots)}. Odsetek: ${fmtInt(T.realCrash)} / ${fmtInt(T.rows - T.bots)} = ${fmtNum(Z2_ANSWER / 100, 4)}, czyli ${pct(Z2_ANSWER / 100)}.`,
  ],
  explanation: `Filtr \`WHERE NOT czy_test\` usuwa nadpokrycie: boty wypadają z mianownika, licznik zostaje. Wynik ${pct(Z2_ANSWER / 100)} opisuje sesje klienta z telemetrią. To wciąż nie jest odsetek w całej Stacji (${pct(TR.pop)}), bo sesji starego klienta w tabeli nie ma.`,
  samples: { correct: fmtNum(Z2_ANSWER, 2), wrong: fmtNum((100 * T.realCrash) / T.rows, 2) },
};

// ───────────────────────────── zadanie 3: predykcja na scenie ─────────────────────────────

export const Z3_ID = '5.1-z3';

export interface Z3State extends Day {
  /** Awarie i liczebności dwóch prób z całej tabeli (z botami). */
  small: { n: number; k: number };
  big: { n: number; k: number };
}

const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 14, viewWidth: 19.6 };

export function z3Rates(s: Z3State): { pop: number; table: number; small: number; big: number } {
  const r = rates(dayCounts(s, BOTS));
  return { pop: r.pop, table: r.table, small: s.small.k / s.small.n, big: s.big.k / s.big.n };
}

const pctPoints = (v: number): string => `${fmtNum(v, 1)}%`;

const z3Demo: Demo<Z3State> = {
  params: [],
  init(env) {
    const day = drawDay(env);
    const real = realRows(day);
    const rows = real.length + BOTS;
    // mała próba = ta sama funkcja i strumień co w kroku „proba” (te same wiersze); duża — osobny strumień
    const a = drawSample(rows, SAMPLE_N, env.rng(STREAM_SAMPLE).fork());
    const b = drawSample(rows, BIG_N, env.rng(STREAM_TASK).fork());
    return { ...day, small: { n: a.length, k: sampleCrashes(day, real, a) }, big: { n: b.length, k: sampleCrashes(day, real, b) } };
  },
  view(s, env) {
    const r = z3Rates(s);
    const actors = rateChart(
      [
        { key: 'tabela', title: 'cała tabela (spis pełny)', rate: r.table, color: 'blue', tags: ['operat'] },
        { key: 'mala', title: `próba ${fmtInt(s.small.n)} wierszy (z kroku ${stepNo('proba')})`, rate: r.small, color: 'orange', tags: ['proba'] },
        { key: 'duza', title: `próba ${fmtInt(s.big.n)} wierszy`, rate: r.big, color: 'orange', tags: ['proba'] },
      ],
      r.pop,
      { x0: -8.4, x1: 8.4, top: 4.1, pitch: 2.5, max: 0.3 },
    );
    const guess = env.answers[Z3_ID];
    if (typeof guess === 'number') {
      const x = -8.4 + (Math.min(Math.max(guess / 100, 0), 0.3) / 0.3) * 16.8;
      actors.push(
        { kind: 'lines', id: 'typ', series: [{ key: 'typ', points: [[x, 4.9, 0.3], [x, -1.3, 0.3]], color: 'accent', width: 3, tags: ['typ'] }] },
        { kind: 'labels', id: 'typ-podpis', items: [{ key: 'typ', pos: [x, 5.05, 0.3], text: `Twój typ: ${pctPoints(guess)}`, style: 'value', color: 'accent', anchor: 'bottom', tags: ['typ'] }] },
      );
    }
    return { camera: CAM_TASK, actors, caption: 'Obie próby losowane z całej tabeli. Przerywana kreska: prawda w Stacji; pionowa kreska w kolorze akcentu: Twój typ.' };
  },
  formulas(s): LiveFormula[] {
    return [
      {
        result: { label: `odsetek w próbie ${fmtInt(s.big.n)} wierszy`, value: s.big.k / s.big.n, text: pct(s.big.k / s.big.n), tag: 'proba' },
        expr: [{ label: 'awarie w próbie', value: s.big.k, text: fmtInt(s.big.k) }, '/', { label: 'wylosowane wiersze', value: s.big.n, text: fmtInt(s.big.n) }],
      },
    ];
  },
};

const z3: Task = {
  kind: 'predykcja',
  id: Z3_ID,
  title: 'Większa próba z tej samej tabeli',
  prompt: `W krokach lekcji próba ${fmtInt(SAMPLE_N)} wierszy z tabeli \`sesje\` dawała wyniki rozrzucone wokół jednej wartości. **Losujemy z tej samej tabeli ${fmtInt(BIG_N)} wierszy zamiast ${fmtInt(SAMPLE_N)}. Gdzie wyląduje odsetek awarii?** Ustaw suwak.`,
  input: { type: 'slider', min: 10, max: 20, step: 0.1, format: pctPoints },
  hints: [
    'Z jakiego zbioru losujemy: ze Stacji czy z tabeli?',
    'Wyniki prób skupiają się wokół wyniku zbioru, z którego losujemy. Większa próba skupia się ciaśniej, ale wokół tego samego środka.',
    `Środek to wynik całej tabeli: ${fmtInt(T.realCrash)} / ${fmtInt(T.rows)} = ${pct(TR.table)}.`,
  ],
  explanation: `Większa próba przybliża wynik do operatu, nie do Stacji. Rozrzut maleje, ale środek zostaje przy ${pct(TR.table)}; prawda w Stacji (${pct(TR.pop)}) jest dla każdej próby z tej tabeli tak samo daleko. Dlaczego „więcej danych” nie pomaga na przesunięcie — lekcja 5.2.`,
  demo: z3Demo,
  reveal(answer, state) {
    const s = state as Z3State;
    const r = z3Rates(s);
    const g = Number(answer);
    const miss = Math.abs(g - r.table * 100);
    // nazwana pomyłka (typ bliżej prawdy w Stacji niż wyniku tabeli) zawsze „daleko” — sprawdzana przed progami
    const towardPop = Math.abs(g - r.pop * 100) < miss;
    const verdict = towardPop ? 'daleko' : miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
    const truthText = `${pct(r.big)} (próba ${fmtInt(s.big.n)} wierszy); wynik całej tabeli ${pct(r.table)}`;
    const base = `Próba ${fmtInt(s.small.n)} wierszy z kroku ${stepNo('proba')} dała ${pct(r.small)}, nowa próba ${fmtInt(s.big.n)} wierszy — ${pct(r.big)}. Obie losowane z tabeli, więc obie krążą wokół jej wyniku.`;
    if (towardPop)
      return { truthText, verdict, comment: `${base} Typ przy ${pct(r.pop)} zakłada, że większa próba zbliża do Stacji. Zbliża do tabeli: braków starego klienta i botów nie ubywa, gdy losujemy więcej.` };
    return { truthText, verdict, comment: `${base} Większa próba skupia się ciaśniej, ale wokół tego samego środka. Do prawdy w Stacji (${pct(r.pop)}) nie podchodzi.` };
  },
  samples: { correct: Math.round(TR.table * 1000) / 10, wrong: Math.round(TR.pop * 100) },
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const z4: Task = {
  kind: 'znajdz-blad',
  id: '5.1-z4',
  title: 'Wniosek z całej tabeli',
  prompt: 'Analityk napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
  context: `Analityk policzył odsetek awarii w tabeli \`sesje\` z wczoraj i porównał go z raportem sprzed miesiąca.`,
  segments: [
    { id: 's1', text: `Policzyliśmy odsetek awarii na wszystkich ${fmtInt(T.rows)} wierszach tabeli`, isError: false, why: 'To prawda i to dobrze opisany rachunek: zbiór, z którego liczono, jest nazwany.' },
    { id: 's2', text: 'to nie jest próba, więc wynik nie ma błędu', isError: true, why: 'Brak losowania usuwa tylko rozrzut losowania. Wynik nadal może być przesunięty, bo tabela nie pokrywa Stacji: braki starego klienta i boty zostają.' },
    { id: 's3', text: `wynik ${fmtPct(TR.table, 1)} opisuje wszystkie wczorajsze sesje Stacji`, isError: true, why: 'Opisuje tabelę, czyli operat. W Stacji były też sesje bez telemetrii, a w tabeli są boty.' },
    {
      id: 's4',
      text: `a różnica wobec zeszłego miesiąca (${fmtPct(LAST_MONTH_RATE)}) oznacza poprawę stabilności`,
      isError: true,
      why: 'Spadek może wynikać ze zmiany operatu, a nie ze zmiany w Stacji: przybyło sesji starego klienta albo botów. Porównywać wolno tylko wyniki z tym samym operatem.',
    },
  ],
  correctReasoning: `Nazwij operat: wiersze tabeli \`sesje\`, razem z botami. Sprawdź jego skład wobec populacji: kogo brakuje (stary klient, głównie słaby sprzęt), czego jest za dużo (boty). Wynik podaj jako opis operatu, a porównuj tylko z wynikami policzonymi na tym samym operacie (ten sam filtr, ten sam skład klientów).`,
  hints: [
    'Które zdanie mówi o tym, co policzono, a które o tym, co z tego wynika?',
    'Brak losowania usuwa jeden rodzaj błędu. Jaki rodzaj zostaje? I czy tabela sprzed miesiąca miała ten sam skład?',
    'Błędne są trzy ostatnie fragmenty: „nie ma błędu” myli brak losowania z brakiem przesunięcia; „wszystkie sesje Stacji” myli operat z populacją; „poprawa stabilności” ignoruje możliwą zmianę operatu.',
  ],
  explanation: 'Pierwszy fragment opisuje rachunek i jest w porządku. Trzy kolejne przeskakują od tabeli do Stacji: zakładają brak błędu, utożsamiają operat z populacją i porównują wyniki z różnych operatów.',
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s2'] },
};

// ───────────────────────────── zadanie 5: wybór ─────────────────────────────

const z5: Task = {
  kind: 'wybor',
  id: '5.1-z5',
  title: 'Które dane pokażą kierunek przesunięcia',
  prompt: `Po odfiltrowaniu botów odsetek awarii w tabeli wynosi ${fmtPct(TR.real, 1)}. **Które dodatkowe dane pozwolą ocenić, w którą stronę ten wynik jest przesunięty względem całej Stacji?**`,
  options: [
    {
      id: 'a',
      text: 'liczba sesji starego klienta w podziale na sprzęt, z logów serwera logowania',
      correct: true,
      why: 'Logi serwera logowania widzą wszystkie sesje, także bez telemetrii. Skład brakujących według sprzętu, razem z odsetkiem awarii w każdej klasie z tabeli, mówi, w którą stronę i mniej więcej o ile przesunięty jest wynik — pod warunkiem, że stary klient na danym sprzęcie psuje się tak samo często jak nowy.',
    },
    {
      id: 'b',
      text: 'więcej wierszy z tej samej tabeli',
      correct: false,
      why: 'Kusi, bo więcej danych zwykle znaczy dokładniej. Ale więcej wierszy z tej samej tabeli dokłada tylko operat: rozrzut maleje, a luki zostają tam, gdzie były.',
    },
    {
      id: 'c',
      text: 'odsetek awarii z tej samej tabeli w zeszłym tygodniu',
      correct: false,
      why: 'Kusi, bo daje punkt odniesienia. Ale to ten sam operat z tymi samymi lukami: porównanie powie, czy coś się zmieniło w tabeli, nie — o ile tabela różni się od Stacji.',
    },
    {
      id: 'd',
      text: 'lista identyfikatorów botów testowych',
      correct: false,
      why: 'Kusi, bo dotyczy jakości tabeli. Ale boty to nadpokrycie, które filtr już usunął. Brakujących sesji ta lista nie pokaże.',
    },
  ],
  hints: [
    'Przesunięcie bierze się z tego, kogo w tabeli brakuje. Które dane coś mówią o brakujących?',
    'Dane z tej samej tabeli opisują tylko to, co w niej jest. Potrzebne jest źródło, które widzi także sesje bez telemetrii.',
    'Logi serwera logowania widzą każdą sesję. Z nich: ile sesji starego klienta było na słabym, średnim i mocnym sprzęcie. Z tabeli: odsetek awarii w każdej klasie. Jeśli brakuje głównie klasy, która psuje się najczęściej, wynik z tabeli jest za niski.',
  ],
  explanation: 'Kierunek przesunięcia zależy od tego, czym brakujący różnią się od reszty. Odpowiedzi nie da tabela sama o sobie — potrzebne jest źródło spoza operatu. Jak potem poprawić wynik, pokażą lekcja 5.9 (wagi) i lekcja 11.11 (wyrównanie składu).',
  samples: { correct: ['a'], wrong: ['b'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

