/**
 * Lekcja 0.3 — pięć zadań ze specyfikacji:
 *   1 dobierz metodę (jednostka dla pięciu pytań), 2 predykcja (tester z długimi sesjami),
 *   3 liczbowe (suma po złączeniu), 4 znajdź błąd (raport z danych lekcji), 5 kolejność (algorytm).
 * Liczby zadania 4 pochodzą ze świata przebiegu domyślnego (DEFAULT_WORLD), reszta — ze stałych Z2 i Z3.
 */
import { fmtInt, fmtNum, fmtPct, krotnie, plural } from '../../engine/format';
import type { BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Task } from '../../engine/types';
import { DEFAULT_WORLD, INTERVAL, Z2, Z3, guessVerdict, sessionRows, totals } from './model';
import { everyText, graczy, probek, sesji } from './scene';

const share = (a: number, b: number): number => (b > 0 ? a / b : NaN);

// ───────────────────────────── zadanie 2: predykcja ─────────────────────────────

const Z2_TESTER = Z2.testerSessions * Z2.testerMin * Z2.perMin;
const Z2_AFTER = { arena: Z2.arenaSamples + Z2_TESTER, all: Z2.samples + Z2_TESTER };
const Z2_TRUTH = Z2_AFTER.arena / Z2_AFTER.all;
const Z2_BEFORE = Z2.arenaSamples / Z2.samples;
const Z2_USERS_AFTER = (Z2.arenaPlayers + 1) / (Z2.players + 1);

interface Z2State {
  before: { arena: number; all: number };
  after: { arena: number; all: number };
  players: { before: [number, number]; after: [number, number] };
}

const TASK_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15, viewWidth: 22 };
const BX0 = -9.4;
const BW = 18.8;

function bar(key: string, y: number, a: number, all: number, tag: string): BlockItem[] {
  const wa = (a / all) * BW;
  return [
    { key: `${key}-a`, pos: [BX0 + wa / 2, y, 0], size: [wa, 0.7, 0.2], color: 'orange', tags: [tag] },
    ...(a < all ? [{ key: `${key}-b`, pos: [BX0 + wa + (BW - wa) / 2, y, 0] as [number, number, number], size: [BW - wa, 0.7, 0.2] as [number, number, number], color: 'blue' as const }] : []),
  ];
}

function barLabels(key: string, y: number, title: string, value: string, tag: string): LabelItem[] {
  return [
    { key: `${key}-t`, pos: [BX0 - 0.1, y + 0.8, 0.3], text: title, style: 'title', anchor: 'left', tags: [tag] },
    { key: `${key}-v`, pos: [BX0 + BW + 0.1, y + 0.8, 0.3], text: value, style: 'value', color: 'orange', anchor: 'right', tags: [tag] },
  ];
}

const z2Demo: Demo<Z2State> = {
  params: [],
  init: () => ({
    before: { arena: Z2.arenaSamples, all: Z2.samples },
    after: Z2_AFTER,
    players: { before: [Z2.arenaPlayers, Z2.players], after: [Z2.arenaPlayers + 1, Z2.players + 1] },
  }),
  view(s) {
    const rows: Array<[string, number, number, number, string, string]> = [
      ['pb', 5, s.before.arena, s.before.all, `próbki bez testera: ${fmtInt(s.before.arena)} z ${fmtInt(s.before.all)}`, 'probki'],
      ['pa', 1.6, s.after.arena, s.after.all, `próbki z testerem: ${fmtInt(s.after.arena)} z ${fmtInt(s.after.all)}`, 'probki'],
      ['gb', -2, s.players.before[0], s.players.before[1], `gracze bez testera: ${fmtInt(s.players.before[0])} z ${fmtInt(s.players.before[1])}`, 'gracze'],
      ['ga', -5.4, s.players.after[0], s.players.after[1], `gracze z testerem: ${fmtInt(s.players.after[0])} z ${fmtInt(s.players.after[1])}`, 'gracze'],
    ];
    return {
      camera: TASK_CAM,
      actors: [
        { kind: 'blocks', id: 'paski', shape: 'box', items: rows.flatMap(([k, y, a, all, , tag]) => bar(k, y, a, all, tag)) },
        { kind: 'labels', id: 'podpisy', items: rows.flatMap(([k, y, a, all, title, tag]) => barLabels(k, y, title, fmtPct(a / all), tag)) },
      ],
      caption: 'Pomarańczowa część paska: Arena. Tester dokłada dużo próbek, ale tylko jednego gracza.',
    };
  },
  formulas(s): LiveFormula[] {
    const v = s.after.arena / s.after.all;
    return [
      {
        result: { label: 'odsetek próbek w Arenie z testerem', value: v, text: fmtPct(v), tag: 'probki' },
        expr: [
          '(',
          { label: 'próbki w Arenie bez testera', value: s.before.arena, text: fmtInt(s.before.arena) },
          '+',
          { label: 'próbki testera', value: Z2_TESTER, text: fmtInt(Z2_TESTER) },
          ')',
          '/',
          '(',
          { label: 'wszystkie próbki bez testera', value: s.before.all, text: fmtInt(s.before.all) },
          '+',
          { label: 'próbki testera', value: Z2_TESTER, text: fmtInt(Z2_TESTER) },
          ')',
        ],
      },
    ];
  },
};

// ───────────────────────────── zadanie 3: liczbowe ─────────────────────────────

const Z3_TRUE = Z3.reduce((a, s) => a + s.min, 0);
const Z3_EVENTS = Z3.reduce((a, s) => a + s.events, 0);
const Z3_ANSWER = Z3.reduce((a, s) => a + s.min * s.events, 0);
const Z3_ALL = Z3_TRUE * Z3_EVENTS;
const z3Products = Z3.map((s) => `${fmtInt(s.min)} × ${fmtInt(s.events)}`).join(' + ');
const z3Each = Z3.map((s) => `${fmtInt(s.min)} × ${fmtInt(s.events)} = ${fmtInt(s.min * s.events)}`).join(', ');
const minWord = (n: number): string => `${fmtInt(n)} min`;

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const Z4_T = totals(DEFAULT_WORLD, INTERVAL);
const Z4_ROWS = sessionRows(DEFAULT_WORLD, INTERVAL);
const Z4_PRESENT = Z4_ROWS.filter((r) => r.errors > 0).length;
const Z4_ERR_BIASED = Math.round((Z4_T.errors / Z4_PRESENT) * 10) / 10;
const Z4_ERR_TRUE = Math.round((Z4_T.errors / Z4_T.sessions) * 10) / 10;
const Z4_PCT = fmtPct(share(Z4_T.arenaSamples, Z4_T.samples));
const bleduNa = (x: number): string => `${fmtNum(x, 1)} ${plural(x, 'błąd', 'błędy', 'błędów', 'błędu')}`;

// ───────────────────────────── lista zadań ─────────────────────────────

const UNIT_OPTIONS = [
  { id: 'probka', label: 'próbka pozycji' },
  { id: 'zdarzenie', label: 'zdarzenie z logu' },
  { id: 'sesja', label: 'sesja' },
  { id: 'gracz', label: 'gracz' },
  { id: 'dzien', label: 'dzień' },
];

export const tasks: Task[] = [
  {
    kind: 'dobierz-metode',
    id: '0.3-z1',
    title: 'Jednostka dla pięciu pytań',
    prompt: 'Do każdego pytania dobierz **jednostkę analizy**: co w tym pytaniu jest jedną obserwacją. Tabele z hurtowni masz wszystkie — próbek, zdarzeń, sesji, graczy, dni.',
    options: UNIT_OPTIONS,
    scenarios: [
      {
        id: 'a',
        text: '„Jaki odsetek graczy wraca następnego dnia?”',
        correct: 'gracz',
        why: 'Pytanie liczy graczy: w mianowniku są gracze, w liczniku ci, którzy wrócili. Liczone po sesjach dałoby złą liczbę — gracz z pięcioma sesjami liczyłby się pięć razy.',
      },
      {
        id: 'b',
        text: '„Jaka część wejść do Tunelu kończy się przycięciem?”',
        correct: 'zdarzenie',
        why: 'Jedną obserwacją jest wejście do Tunelu — zdarzenie z logu. Mianownik to wszystkie wejścia, licznik to wejścia z przycięciem.',
      },
      {
        id: 'c',
        text: '„Czy build 1.5 skrócił typową sesję?”',
        correct: 'sesja',
        why: 'Pytanie dotyczy długości sesji, więc każda sesja to jedna obserwacja z jedną długością. Próbki pozycji ważyłyby długie sesje więcej niż krótkie.',
      },
      {
        id: 'd',
        text: '„Jaką część czasu gry spędza się w Arenie?”',
        correct: 'probka',
        why: 'Każda próbka pozycji to równy kawałek czasu gry, więc odsetek próbek w Arenie to odsetek czasu. Liczone po sesjach dałoby co innego: krótka i długa sesja ważyłyby tyle samo.',
      },
      {
        id: 'e',
        text: '„Czy w weekend gra więcej osób niż w dni robocze?”',
        correct: 'dzien',
        why: 'Porównujemy dni: dla każdego dnia liczba aktywnych graczy, potem dni weekendowe z roboczymi. Obserwacji jest tyle, ile dni.',
      },
    ],
    hints: [
      'W każdym pytaniu znajdź słowo, którego odsetek albo średnią chcesz: „graczy”, „wejść”, „sesję”, „czasu”, „osób w dniu”.',
      'Dwa pytania są podchwytliwe. W pytaniu o czas gry jedną obserwacją jest równy kawałek czasu. W pytaniu o weekend porównujesz dni, a dla każdego dnia liczysz graczy.',
      'a — gracz (mianownik: gracze), b — zdarzenie z logu (każde wejście do Tunelu), c — sesja (długość ma sesja), d — próbka pozycji (każda to równy kawałek czasu), e — dzień (liczba aktywnych graczy na dzień).',
    ],
    explanation: 'Jednostka siedzi w pytaniu: „odsetek graczy” — gracz, „część wejść” — wejście, „typowa sesja” — sesja, „część czasu” — równy kawałek czasu, czyli próbka, „w weekend więcej osób” — dzień. Najczęstsze pomyłki to sesja zamiast gracza (gracz z wieloma sesjami liczy się wiele razy) i sesja zamiast próbki w pytaniu o czas (krótka i długa sesja ważą tyle samo).',
    samples: { correct: { a: 'gracz', b: 'zdarzenie', c: 'sesja', d: 'probka', e: 'dzien' }, wrong: { a: 'sesja', b: 'zdarzenie', c: 'sesja', d: 'sesja', e: 'dzien' } },
  },
  {
    kind: 'predykcja',
    id: '0.3-z2',
    title: 'Tester z długimi sesjami',
    prompt: `Dane: ${graczy(Z2.players)}, ${probek(Z2.samples)}, z tego ${fmtInt(Z2.arenaSamples)} w Arenie (${fmtPct(Z2_BEFORE)}); w Arenie był${Z2.arenaPlayers === 1 ? '' : 'o'} ${fmtInt(Z2.arenaPlayers)} z ${fmtInt(Z2.players)} graczy.\n\nDo danych trafia tester: ${sesji(Z2.testerSessions)} po ${fmtInt(Z2.testerMin)} min, w całości w Arenie, zapis ${everyText(INTERVAL)}.\n\n**Ile wyniesie odsetek próbek w Arenie?**`,
    input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => fmtPct(v / 100) },
    demo: z2Demo,
    hints: [
      'Najpierw policz, ile próbek dokłada tester. Ile próbek daje jedna minuta przy tym zapisie?',
      `Tester dokłada ${fmtInt(Z2.testerSessions)} × ${fmtInt(Z2.testerMin)} min × ${fmtInt(Z2.perMin)} próbek na minutę. Wszystkie jego próbki leżą w Arenie — dodaj je i do licznika, i do mianownika.`,
      `próbki testera = ${fmtInt(Z2.testerSessions)} × ${fmtInt(Z2.testerMin)} × ${fmtInt(Z2.perMin)} = ${fmtInt(Z2_TESTER)}. odsetek próbek w Arenie = (${fmtInt(Z2.arenaSamples)} + ${fmtInt(Z2_TESTER)}) / (${fmtInt(Z2.samples)} + ${fmtInt(Z2_TESTER)}) = ${fmtInt(Z2_AFTER.arena)} / ${fmtInt(Z2_AFTER.all)} = ${fmtNum(Z2_TRUTH, 2)}, czyli ${fmtPct(Z2_TRUTH)}.`,
    ],
    explanation: `Jeden gracz z długimi sesjami powiększył tabelę próbek ${krotnie(Z2_AFTER.all / Z2.samples)} i przestawił odsetek z ${fmtPct(Z2_BEFORE)} na ${fmtPct(Z2_TRUTH)}. Odsetek graczy ledwo drgnął: z ${fmtInt(Z2.arenaPlayers)} / ${fmtInt(Z2.players)} na ${fmtInt(Z2.arenaPlayers + 1)} / ${fmtInt(Z2.players + 1)}. Dlatego testerów i boty odfiltrowuje się przed analizą (lekcja 12.11).`,
    reveal(answer, state) {
      const s = state as Z2State;
      const truth = s.after.arena / s.after.all;
      const g = Math.round(Number(answer));
      const verdict = guessVerdict(g, truth);
      const comment =
        verdict === 'trafione'
          ? `Tak: tester dokłada ${fmtInt(Z2_TESTER)} próbek, a wszyscy pozostali gracze razem mieli ${fmtInt(Z2.samples)}. W tabeli próbek gracz waży tyle, ile minut zagrał.`
          : g < Math.round(truth * 100)
            ? `Za nisko. Myśl „to tylko jeden gracz” jest prawdziwa dla odsetka graczy (${fmtPct(Z2_USERS_AFTER)}), ale tabela próbek liczy minuty: tester dokłada ${fmtInt(Z2_TESTER)} próbek, a wszyscy pozostali razem mieli ${fmtInt(Z2.samples)}.`
            : `Za wysoko. Tester dokłada ${fmtInt(Z2_TESTER)} próbek w Arenie, ale pozostałe ${fmtInt(Z2.samples - Z2.arenaSamples)} próbek poza Areną zostaje w mianowniku.`;
      return { truthText: `${fmtPct(truth)} (${fmtInt(s.after.arena)} z ${fmtInt(s.after.all)})`, verdict, comment };
    },
    samples: { correct: Math.round(Z2_TRUTH * 100), wrong: Math.round(Z2_BEFORE * 100) + 2 },
  },
  {
    kind: 'liczbowe',
    id: '0.3-z3',
    title: 'Suma po złączeniu',
    prompt: `Trzy sesje: ${Z3.map((s) => `${fmtInt(s.min)} min z ${zdarzeniami(s.events)}`).join(', ')}. Ktoś złączył tabelę sesji z tabelą zdarzeń (\`JOIN\` po numerze sesji) i policzył \`SUM(dlugosc_min)\`.\n\n**Ile minut wyszło?**`,
    answer: Z3_ANSWER,
    tolerance: 0.5,
    unit: 'min',
    answerText: minWord(Z3_ANSWER),
    mistakes: [
      { value: Z3_TRUE, message: 'To prawdziwy łączny czas gry — suma bez powielenia. Po złączeniu wiersz sesji nie występuje raz: policz, ile razy pojawia się każda sesja.' },
      { value: Z3_ALL, message: 'Każdą sesję pomnożyłeś przez wszystkie zdarzenia naraz. Wiersz sesji powtarza się tylko przy jej własnych zdarzeniach, nie przy zdarzeniach innych sesji.' },
    ],
    solution: [
      'Po złączeniu każda sesja występuje tyle razy, ile ma zdarzeń: ' + Z3.map((s) => `${fmtInt(s.min)}-minutowa ${fmtInt(s.events)} ${plural(s.events, 'raz', 'razy', 'razy')}`).join(', ') + '.',
      `Każda sesja osobno: ${z3Each}.`,
      `SUM(dlugosc_min) = ${z3Products} = ${fmtInt(Z3_ANSWER)}`,
      `Prawdziwy łączny czas: ${Z3.map((s) => fmtInt(s.min)).join(' + ')} = ${fmtInt(Z3_TRUE)} min, więc wynik jest ${krotnie(Z3_ANSWER / Z3_TRUE)} za duży.`,
    ],
    hints: [
      'Ile razy wiersz każdej sesji pojawi się po złączeniu?',
      `Tyle razy, ile sesja ma zdarzeń: ${Z3.map((s) => fmtInt(s.events)).join(', ')}. Każde pojawienie się dodaje do sumy całą długość sesji.`,
      `Każda sesja osobno: ${z3Each}. Razem SUM(dlugosc_min) = ${z3Products} = ${fmtInt(Z3_ANSWER)}. Prawda to ${Z3.map((s) => fmtInt(s.min)).join(' + ')} = ${fmtInt(Z3_TRUE)}.`,
    ],
    explanation: `Złączenie dało ${minWord(Z3_ANSWER)} zamiast ${minWord(Z3_TRUE)} — ${krotnie(Z3_ANSWER / Z3_TRUE)} za dużo. Co gorsza, najwięcej doliczyła sesja z największą liczbą zdarzeń, więc błąd zależy od tego, kto ile klikał. Poprawnie: najpierw zwiń zdarzenia do sesji (jeden wiersz na sesję), potem złącz.`,
    samples: { correct: String(Z3_ANSWER), wrong: String(Z3_TRUE) },
  },
  {
    kind: 'znajdz-blad',
    id: '0.3-z4',
    title: 'Raport o Arenie',
    prompt: 'Kolega napisał raport z danych z lekcji. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Trzy dni, zapis pozycji ${everyText(INTERVAL)}: ${probek(Z4_T.samples)} od ${graczy(Z4_T.users)} w ${fmtInt(Z4_T.sessions)} sesjach; tabela zdarzeń z logu ma ${fmtInt(Z4_T.events)} wierszy, w tym ${bledow(Z4_T.errors)}.`,
    segments: [
      {
        id: 's1',
        text: `Z ${fmtInt(Z4_T.samples)} próbek pozycji wynika, że Arenę odwiedza ${Z4_PCT} graczy.`,
        isError: true,
        why: `${Z4_PCT} to odsetek próbek, czyli część czasu gry spędzana w Arenie. O graczach mówi tabela zwinięta do graczy.`,
      },
      {
        id: 's2',
        text: 'Przy tak dużej liczbie obserwacji wynik jest pewny co do punktu procentowego.',
        isError: true,
        why: `Pytanie o graczy ma tyle obserwacji, ilu jest graczy: ${fmtInt(Z4_T.users)}. Liczbę próbek ustawia odstęp zapisu, a próbki jednej sesji mówią prawie to samo.`,
      },
      { id: 's3', text: `Arenę odwiedziło ${fmtInt(Z4_T.arenaUsers)} z ${fmtInt(Z4_T.users)} graczy.`, isError: false, why: 'Dobrze: tabela zwinięta do graczy, reguła „choć jedna sesja w Arenie”, mianownik — gracze.' },
      {
        id: 's4',
        text: `Średnio ${bleduNa(Z4_ERR_BIASED)} na sesję (z tabeli błędów zgrupowanej po sesjach).`,
        isError: true,
        why: `Tabela błędów zgrupowana po sesjach ma tylko ${fmtInt(Z4_PRESENT)} sesji z błędem — pozostałe ${fmtInt(Z4_T.sessions - Z4_PRESENT)} nie mają w niej wiersza, choć ich liczba błędów to 0.`,
      },
      { id: 's5', text: `Gracze spędzają w Arenie ok. ${Z4_PCT} czasu gry.`, isError: false, why: 'Dobrze: każda próbka to równy kawałek czasu, więc odsetek próbek to odsetek czasu.' },
    ],
    correctReasoning: `Każda liczba z właściwą jednostką i mianownikiem. Czas: ${fmtInt(Z4_T.arenaSamples)} / ${fmtInt(Z4_T.samples)} próbek = ${Z4_PCT} czasu gry w Arenie. Gracze: ${fmtInt(Z4_T.arenaUsers)} z ${fmtInt(Z4_T.users)}, a to pytanie ma ${fmtInt(Z4_T.users)} obserwacji. Błędy: ${fmtInt(Z4_T.errors)} / ${fmtInt(Z4_T.sessions)} sesji = ${bleduNa(Z4_ERR_TRUE)} na sesję.`,
    hints: [
      'Przy każdej liczbie zapytaj: czego to odsetek albo średnia — próbek, sesji czy graczy? I co stoi w mianowniku?',
      'Dwa fragmenty mylą próbki z graczami. Jeden liczy średnią z tabeli, w której brakuje części sesji.',
      `Błędne: s1 (odsetek próbek to część czasu, nie graczy), s2 (graczy jest ${fmtInt(Z4_T.users)}, nie ${fmtInt(Z4_T.samples)}), s4 (${fmtInt(Z4_T.errors)} błędów podzielone przez ${fmtInt(Z4_PRESENT)} sesji z błędem zamiast przez wszystkie ${fmtInt(Z4_T.sessions)}). Dobre: s3 i s5.`,
    ],
    explanation: 'Raport miesza trzy jednostki: próbkę (czas), gracza i sesję. Ta sama tabela daje poprawną odpowiedź na pytanie o czas (s5) i złą na pytanie o graczy (s1). Średnia z tabeli, w której brakuje wierszy z zerem, jest zawyżona (s4).',
    samples: { correct: ['s1', 's2', 's4'], wrong: ['s1', 's3'] },
  },
  {
    kind: 'kolejnosc',
    id: '0.3-z5',
    title: 'Odsetek graczy z tabeli próbek',
    prompt: 'Masz tylko tabelę próbek pozycji (gracz, sesja, czas, strefa). **Ułóż kroki odpowiedzi na pytanie „jaki odsetek graczy był w Arenie”.**',
    items: [
      { id: 'jednostka', text: 'Ustal jednostkę z pytania: gracz.', why: 'Od jednostki zależy, do czego zwijasz tabelę i co stanie w mianowniku.' },
      { id: 'sesje', text: 'Dla każdej sesji sprawdź, czy któraś jej próbka leży w Arenie.', why: 'Pierwsze zwinięcie: z próbek do sesji, z regułą „któryś”.' },
      { id: 'gracze', text: 'Dla każdego gracza sprawdź, czy któraś jego sesja była w Arenie.', why: 'Drugie zwinięcie: z sesji do graczy, ta sama reguła. Teraz jeden wiersz = jeden gracz.' },
      { id: 'dziel', text: 'Podziel liczbę graczy z Areną przez liczbę wszystkich graczy.', why: 'Miarę liczymy dopiero na tabeli zwiniętej do jednostki.' },
      { id: 'n', text: 'Podaj wynik razem z n = liczba graczy.', why: 'n mówi, ile obserwacji ma odpowiedź — liczba graczy, nie wierszy tabeli próbek.' },
    ],
    hints: [
      'Zacznij od pytania, nie od tabeli. Na końcu musi stać liczba z mianownikiem.',
      'Zwijasz dwa razy: najpierw do sesji, potem do graczy. Dzielenie przychodzi dopiero po obu.',
      '1. jednostka: gracz; 2. sesja → czy któraś próbka w Arenie; 3. gracz → czy któraś sesja w Arenie; 4. gracze z Areną / wszyscy gracze; 5. wynik z n = liczba graczy.',
    ],
    explanation:
      'W SQL to dwa poziomy `GROUP BY`: `WITH s AS (SELECT uzytkownik, sesja, LOGICAL_OR(strefa = \'arena\') AS arena FROM probki_pozycji GROUP BY uzytkownik, sesja), g AS (SELECT uzytkownik, LOGICAL_OR(arena) AS arena FROM s GROUP BY uzytkownik) SELECT AVG(IF(arena, 1, 0)) AS odsetek, COUNT(*) AS n FROM g`. Pierwszy `GROUP BY` zwija próbki do sesji, drugi — sesje do graczy; średnia z zer i jedynek to odsetek.',
    samples: { correct: ['jednostka', 'sesje', 'gracze', 'dziel', 'n'], wrong: ['jednostka', 'dziel', 'sesje', 'gracze', 'n'] },
  },
];

function zdarzeniami(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'zdarzeniem' : 'zdarzeniami'}`;
}

function bledow(n: number): string {
  return `${fmtInt(n)} ${plural(n, 'błąd', 'błędy', 'błędów')}`;
}
