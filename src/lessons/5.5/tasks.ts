/**
 * Lekcja 5.5 — zadania:
 *   1. Studium „dlaczego 5% z 10 000 to nie zawsze 500”: oczekiwana liczebność, rozrzut, 471 i 430.
 *   2. Predykcja na scenie: pas 95% przy kluczu „użytkownik”.
 *   3. Dobierz metodę: cztery schematy do czterech sytuacji.
 *   4. Liczbowe: sampler 2% na 40 000 sesjach — trzy rozrzuty poniżej oczekiwanej.
 *   5. Znajdź błąd: „4,86%, czyli o 2,8% za mało”.
 * Wszystkie liczby liczone ze stałych model.ts.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, Demo, Env, LabelItem, Task } from '../../engine/types';
import {
  ALARM_COUNT,
  AXIS,
  FIND_COUNT,
  LEVEL,
  N_SESSIONS,
  RATE,
  SESSION_BAND,
  STREAM_TASK,
  USER_BAND,
  USER_GROUPS,
  YESTERDAY,
  Z1_SD_TOL,
  Z3,
  Z4,
  Z2_BAND,
  Z2_GROUPS,
  Z2_SESSIONS,
  sumSquares,
  totalUsers,
  countIn,
  expected,
  sdCount,
  sdUsers,
  shown,
  simulateDays,
  simulateUserDays,
  stepNo,
  tailBeyond,
} from './model';
import { CAM_TASK, dni, flatHist, label, sesji } from './scene';

const E = expected(N_SESSIONS, RATE);
const SD = shown(sdCount(N_SESSIONS, RATE), 1);
const SD_EXACT = sdCount(N_SESSIONS, RATE);
const SD_USER = shown(sdUsers(USER_GROUPS, RATE), 1);
const D471 = shown((E - YESTERDAY) / SD, 2);
const D430 = shown((E - ALARM_COUNT) / SD, 1);
const T471 = tailBeyond(N_SESSIONS, RATE, E - YESTERDAY);
const T430 = tailBeyond(N_SESSIONS, RATE, E - ALARM_COUNT);
/** „raz na 700 dni” — zaokrąglone do setek. */
const ONCE_430 = Math.round(1 / T430 / 100) * 100;
const ONCE_471 = Math.round(1 / T471);
const INNER = N_SESSIONS * RATE * (1 - RATE);
const p3 = (x: number): string => fmtNum(x, 3);

// zadanie 4
const Z4_E = Z4.N * Z4.p;
const Z4_INNER = Z4.N * Z4.p * (1 - Z4.p);
const Z4_SD = Math.sqrt(Z4_INNER);
const Z4_ANS = Z4_E - Z4.k * Z4_SD;
const Z4_ALT = Z4_E - Z4.k * Math.sqrt(Z4_E);

// zadanie 5
const F_SHARE = FIND_COUNT / N_SESSIONS;
const F_REL = (RATE - F_SHARE) / RATE;
const F_DIST = shown((E - FIND_COUNT) / SD, 2);

// zadanie 2: każdy użytkownik ma tyle samo sesji
const Z2_USERS = totalUsers(Z2_GROUPS);
const Z2_SS = sumSquares(Z2_GROUPS);
const Z2_SD = shown(sdUsers(Z2_GROUPS, RATE), 1);
/** Odchylenie granic zakresu od pasu (większa z dwóch odległości). */
const bandMiss = (lo: number, hi: number, b: readonly [number, number]): number => Math.max(Math.abs(lo - b[0]), Math.abs(hi - b[1]));

// ───────────────────────────── zadanie 2: scena ─────────────────────────────

interface KeyState {
  user: Int32Array;
  session: Int32Array;
}

function keyView(s: KeyState): ReturnType<Demo<KeyState>['view']> {
  const box = { x0: -9.6, x1: 9.6, y0: -4.6, height: 8.4 };
  const bins = (AXIS[1] - AXIS[0]) / 10;
  let peak = 1;
  for (const v of [s.session]) {
    const c = new Uint32Array(bins);
    for (const x of v) {
      const k = Math.floor((x - AXIS[0]) / 10);
      if (k >= 0 && k < bins) c[k]++;
    }
    for (const x of c) peak = Math.max(peak, x);
  }
  const x = (v: number): number => box.x0 + ((v - AXIS[0]) / (AXIS[1] - AXIS[0])) * (box.x1 - box.x0);
  const band = (id: string, b: [number, number], op: number): ActorSpec => ({
    kind: 'plane',
    id,
    center: [(x(b[0]) + x(b[1] + 1)) / 2, box.y0 + box.height / 2, -0.2],
    size: [x(b[1] + 1) - x(b[0]), box.height + 0.3],
    normal: 'z',
    color: 'accent',
    opacity: op,
  });
  const labels: LabelItem[] = [
    label('t', [box.x0, 6.4, 0], `pomarańczowe: klucz użytkownik (każdy po ${fmtInt(Z2_SESSIONS)} sesji), ${fmtInt(s.user.length)} losowań`, { style: 'title', anchor: 'left', keepLit: true }),
    label('s', [box.x0, 5.5, 0], 'szare: klucz sesja', { style: 'muted', anchor: 'left' }),
    label('u', [box.x1, 5.5, 0], `pas ${fmtPct(LEVEL)} po użytkownikach: ${fmtInt(Z2_BAND[0])}–${fmtInt(Z2_BAND[1])}`, { style: 'muted', anchor: 'right' }),
  ];
  return {
    camera: CAM_TASK,
    actors: [
      band('pas-u', Z2_BAND, 0.1),
      band('pas-s', SESSION_BAND, 0.2),
      { kind: 'blocks', id: 'sesja', shape: 'box', items: flatHist('s', s.session, AXIS, bins, box, 'muted', peak, 'sesja', 0.5) },
      { kind: 'blocks', id: 'uzytkownik', shape: 'box', items: flatHist('u', s.user, AXIS, bins, box, 'orange', peak, 'uzytkownik') },
      { kind: 'axis', id: 'os', from: [box.x0, box.y0 - 0.05, 0], to: [box.x1, box.y0 - 0.05, 0], ticks: [300, 400, 500, 600, 700].map((v) => ({ t: (v - AXIS[0]) / (AXIS[1] - AXIS[0]), label: fmtInt(v) })), title: 'liczba sesji w próbie' },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: `Ten sam próg ${fmtPct(RATE)}, ale do próby wchodzą całe kolumny użytkowników — po ${fmtInt(Z2_SESSIONS)} sesji naraz.`,
  };
}

const keyDemo: Demo<KeyState> = {
  params: [],
  init: (env: Env) => {
    const r = env.rng(STREAM_TASK);
    return { user: simulateUserDays(1000, Z2_GROUPS, RATE, r.fork()), session: simulateDays(1000, N_SESSIONS, RATE, r.fork()) };
  },
  view: keyView,
  formulas: () => [
    {
      result: { label: 'typowy rozrzut po użytkownikach', value: Z2_SD, text: fmtFixed(Z2_SD, 1) },
      expr: ['pierwiastek z (', { label: 'szansa', value: RATE, text: p3(RATE) }, '×', { label: '(1 − szansa)', value: 1 - RATE, text: p3(1 - RATE) }, '×', { label: 'suma kwadratów sesji na użytkownika', value: Z2_SS, text: fmtInt(Z2_SS) }, ')'],
      note: `Po sesjach: ${fmtFixed(SD, 1)}. Stosunek: ${fmtFixed(Z2_SD, 1)} / ${fmtFixed(SD, 1)} = ${fmtFixed(Z2_SD / SD, 1)}.`,
    },
  ],
};

// ───────────────────────────── lista ─────────────────────────────

const big = USER_GROUPS[USER_GROUPS.length - 1];

export const tasks: Task[] = [
  {
    kind: 'studium',
    id: '5.5-z1',
    title: `Dlaczego ${fmtPct(RATE)} z ${fmtInt(N_SESSIONS)} to nie zawsze ${fmtInt(E)}`,
    intro: `Sampler zapisuje pełną telemetrię dla ${fmtPct(RATE)} sesji: każda sesja przy starcie losuje osobno. Wczoraj było ${sesji(N_SESSIONS)}. Zespół pyta, ile sesji powinno być w tabeli i kiedy podnosić alarm.`,
    prompt: 'Przejdź etapy po kolei.',
    hints: ['Etapy mają własne podpowiedzi.', 'Najpierw średnio ile, potem o ile typowo dzień się odchyla.', 'Ocena wyniku = odległość od oczekiwanej podzielona przez rozrzut.'],
    explanation: `Oczekiwana liczba to ${fmtInt(E)}, rozrzut ${fmtFixed(SD, 1)}. Wynik ${fmtInt(YESTERDAY)} leży ${fmtNum(D471, 2)} rozrzutu poniżej — zwykły dzień. Wynik ${fmtInt(ALARM_COUNT)} leży ${fmtNum(D430, 1)} rozrzutu poniżej — powód do sprawdzenia samplera.`,
    stages: [
      {
        kind: 'liczbowe',
        id: '5.5-z1a',
        title: 'Ile średnio',
        prompt: `Ile sesji **średnio** trafia do próby przy ${sesji(N_SESSIONS)} i szansie ${fmtPct(RATE)}?`,
        answer: E,
        tolerance: 0.5,
        answerText: sesji(E),
        mistakes: [
          { value: N_SESSIONS * RATE * 10, tolerance: 1, message: `Szansa ${fmtPct(RATE)} to ${p3(RATE)} jako ułamek — sprawdź przecinek.` },
          { value: N_SESSIONS * RATE / 10, tolerance: 0.5, message: 'Za mało o rząd wielkości: przecinek w szansie przesunął się w drugą stronę.' },
        ],
        solution: [`oczekiwana liczba = liczba sesji × szansa`, `= ${fmtInt(N_SESSIONS)} × ${p3(RATE)} = ${fmtInt(E)}`],
        hints: ['Każda sesja wnosi średnio tyle, ile wynosi jej szansa.', `Pomnóż liczbę sesji przez szansę zapisaną jako ułamek (${fmtPct(RATE)} = ${p3(RATE)}).`, `${fmtInt(N_SESSIONS)} × ${p3(RATE)} = ${fmtInt(E)}.`],
        explanation: `Średnio ${sesji(E)}. To średnia z wielu dni, nie obietnica na każdy dzień.`,
        samples: { correct: fmtInt(E), wrong: fmtInt(N_SESSIONS * RATE * 10) },
      },
      {
        kind: 'liczbowe',
        id: '5.5-z1b',
        title: 'Rozrzut',
        prompt: 'O ile typowo liczba w próbie odchyla się od średniej? Podaj **rozrzut** (odchylenie standardowe liczby sesji w próbie) z jednym miejscem po przecinku.',
        answer: SD_EXACT,
        tolerance: Z1_SD_TOL,
        answerText: fmtFixed(SD, 1),
        mistakes: [
          { value: INNER, tolerance: 1, message: 'To liczba pod pierwiastkiem. Rozrzut to jej pierwiastek.' },
          { value: Math.sqrt(E), tolerance: 0.1, message: 'Pominięty czynnik (1 − szansa). Przy małej szansie różnica jest niewielka, ale tu wychodzi poza tolerancję.' },
          { value: shown(Math.sqrt(N_SESSIONS * RATE * 0.5), 1), tolerance: 0.1, message: 'W miejscu (1 − szansa) stoi coś innego niż 1 minus szansa.' },
        ],
        solution: [
          'rozrzut = pierwiastek z (liczba sesji × szansa × (1 − szansa))',
          `= pierwiastek z (${fmtInt(N_SESSIONS)} × ${p3(RATE)} × ${p3(1 - RATE)})`,
          `= pierwiastek z ${fmtNum(INNER, 2)} = ${fmtFixed(SD, 1)}`,
        ],
        hints: [
          'Liczba sesji w próbie to liczba sukcesów w wielu niezależnych próbach — wzór na rozrzut rozkładu dwumianowego z lekcji 3.2.',
          `Podstaw: liczba prób ${fmtInt(N_SESSIONS)}, szansa ${p3(RATE)}, (1 − szansa) = ${p3(1 - RATE)}. Wszystko pod jeden pierwiastek.`,
          `${fmtInt(N_SESSIONS)} × ${p3(RATE)} × ${p3(1 - RATE)} = ${fmtNum(INNER, 2)}; pierwiastek z ${fmtNum(INNER, 2)} = ${fmtFixed(SD, 1)}.`,
        ],
        explanation: `Rozrzut ${fmtFixed(SD, 1)}: typowy dzień leży kilkanaście–dwadzieścia kilka sesji od ${fmtInt(E)}, a ${fmtPct(LEVEL)} dni mieści się od ${fmtInt(SESSION_BAND[0])} do ${fmtInt(SESSION_BAND[1])}.`,
        samples: { correct: fmtFixed(SD, 1), wrong: fmtInt(INNER) },
      },
      {
        kind: 'wybor',
        id: '5.5-z1c',
        title: `Czy ${fmtInt(YESTERDAY)} to alarm`,
        prompt: `Wczoraj w tabeli było ${sesji(YESTERDAY)}. **Czy to powód do alarmu?**`,
        options: [
          { id: 'a', text: `Tak — brakuje ${fmtInt(E - YESTERDAY)} sesji, czyli ${fmtPct((E - YESTERDAY) / E, 1)} próby.`, correct: false, why: `Kusi, bo ${fmtPct((E - YESTERDAY) / E, 1)} brzmi jak dużo. Ale brak trzeba porównać z tym, jak bardzo liczba skacze w zdrowym samplerze, a nie z samą liczbą ${fmtInt(E)}.` },
          { id: 'b', text: `Nie — to ${fmtNum(D471, 2)} rozrzutu poniżej oczekiwanej; taki lub dalszy wynik zdarza się mniej więcej raz na ${dni(ONCE_471)}.`, correct: true, why: `(${fmtInt(E)} − ${fmtInt(YESTERDAY)}) / ${fmtFixed(SD, 1)} = ${fmtNum(D471, 2)}. Wynik co najmniej tak daleki w którąkolwiek stronę ma szansę ${fmtPct(T471)}.` },
          { id: 'c', text: `Tak — każdy wynik poniżej ${fmtInt(E)} znaczy, że sampler gubi sesje.`, correct: false, why: `Kusi, bo ${fmtInt(E)} to „ustawiona” wartość. Ale w zdrowym samplerze mniej więcej połowa dni wypada poniżej ${fmtInt(E)}.` },
          { id: 'd', text: 'Nie da się tego ocenić bez danych z wielu dni.', correct: false, why: 'Kusi, bo jeden dzień to mało. Ale rozrzut liczby w próbie znamy z rachunku: liczba sesji i szansa wystarczą.' },
        ],
        samples: { correct: ['b'], wrong: ['a'] },
        hints: ['Ile wynosi odległość od oczekiwanej, gdy mierzysz ją rozrzutem, a nie sesjami?', `Odległość w sesjach to ${fmtInt(E - YESTERDAY)}. Podziel ją przez rozrzut z poprzedniego etapu.`, `(${fmtInt(E)} − ${fmtInt(YESTERDAY)}) / ${fmtFixed(SD, 1)} = ${fmtNum(D471, 2)} rozrzutu — wewnątrz pasu od ${fmtInt(SESSION_BAND[0])} do ${fmtInt(SESSION_BAND[1])}.`],
        explanation: `${fmtInt(YESTERDAY)} leży w pasie ${fmtPct(LEVEL)} dni. Zdrowy sampler daje taki odchył mniej więcej raz na ${dni(ONCE_471)}.`,
      },
      {
        kind: 'wybor',
        id: '5.5-z1d',
        title: `A ${fmtInt(ALARM_COUNT)}?`,
        prompt: `Następnego dnia w tabeli jest ${sesji(ALARM_COUNT)}. **Czy teraz jest powód do alarmu?**`,
        options: [
          { id: 'a', text: `Tak — ${fmtNum(D430, 1)} rozrzutu poniżej oczekiwanej, poza pasem ${fmtInt(SESSION_BAND[0])}–${fmtInt(SESSION_BAND[1])}.`, correct: true, why: `(${fmtInt(E)} − ${fmtInt(ALARM_COUNT)}) / ${fmtFixed(SD, 1)} = ${fmtNum(D430, 1)}. Zdrowy sampler daje tak daleki wynik w którąkolwiek stronę mniej więcej raz na ${dni(ONCE_430)}.` },
          { id: 'b', text: `Nie — to nadal ${fmtPct(ALARM_COUNT / N_SESSIONS, 1)} sesji, prawie ${fmtPct(RATE)}.`, correct: false, why: 'Kusi, bo odsetek wygląda podobnie. Ale przy tylu sesjach odsetek powinien trzymać się dużo bliżej szansy — liczy się odległość w rozrzutach.' },
          { id: 'c', text: `Nie — wczoraj ${fmtInt(YESTERDAY)} też było poniżej, a sampler był zdrowy.`, correct: false, why: `Kusi, bo poprzedni wynik okazał się zwykły. Ale ${fmtInt(ALARM_COUNT)} leży ${krotnie(D430 / D471)} dalej od oczekiwanej, a szansa rośnie bardzo szybko wraz z odległością.` },
          { id: 'd', text: 'Nie — próba procentowa nie ma żadnej stałej liczby, więc każdy wynik jest dozwolony.', correct: false, why: 'Kusi, bo liczba rzeczywiście jest losowa. Ale losowa nie znaczy dowolna: rozkład dwumianowy mówi, jak rzadkie są wyniki daleko od średniej.' },
        ],
        samples: { correct: ['a'], wrong: ['b'] },
        hints: ['Policz to samo co w poprzednim etapie, dla nowej liczby.', `Odległość w sesjach: ${fmtInt(E - ALARM_COUNT)}. Podziel przez ten sam rozrzut.`, `(${fmtInt(E)} − ${fmtInt(ALARM_COUNT)}) / ${fmtFixed(SD, 1)} = ${fmtNum(D430, 1)} rozrzutu — dużo poza pasem.`],
        explanation: `Przy ${fmtNum(D430, 1)} rozrzutu warto sprawdzić sampler: zdrowy daje taki wynik mniej więcej raz na ${dni(ONCE_430)}. Systematyczną kontrolę pokazuje lekcja 5.23.`,
      },
    ],
  },
  {
    kind: 'predykcja',
    id: '5.5-z2',
    title: 'Pas przy kluczu „użytkownik”, gdy każdy ma tyle samo sesji',
    prompt: `Wyobraź sobie, że każdy z ${fmtInt(Z2_USERS)} użytkowników ma dokładnie ${fmtInt(Z2_SESSIONS)} sesji (razem ${sesji(Z2_USERS * Z2_SESSIONS)}). Klucz skrótu: użytkownik, szansa ${fmtPct(RATE)} — do próby wchodzi użytkownik razem ze wszystkimi swoimi sesjami. Powtarzamy losowanie wiele razy.\n\n**W jakim zakresie zmieści się ${fmtPct(LEVEL)} wyników liczby sesji w próbie?**`,
    input: { type: 'range', min: AXIS[0], max: AXIS[1], step: 1, format: (v) => fmtInt(v) },
    demo: keyDemo,
    hints: [
      `Co się dzieje z liczbą sesji w próbie, gdy każdy wylosowany użytkownik wnosi od razu ${fmtInt(Z2_SESSIONS)} sesji?`,
      `Średnio dalej wychodzi ${fmtInt(E)}. Ale rozrzut zależy teraz od sumy kwadratów liczby sesji użytkowników: ${fmtInt(Z2_USERS)} × ${fmtInt(Z2_SESSIONS)} × ${fmtInt(Z2_SESSIONS)} = ${fmtInt(Z2_SS)} zamiast ${fmtInt(N_SESSIONS)}.`,
      `rozrzut = pierwiastek z (${p3(RATE)} × ${p3(1 - RATE)} × ${fmtInt(Z2_SS)}) = ${fmtFixed(Z2_SD, 1)}. Dwa rozrzuty: 2 × ${fmtFixed(Z2_SD, 1)} = ${fmtFixed(2 * Z2_SD, 1)}, czyli mniej więcej od ${fmtInt(E - 2 * Z2_SD)} do ${fmtInt(E + 2 * Z2_SD)}.`,
    ],
    explanation: `Pas sięga od ${fmtInt(Z2_BAND[0])} do ${fmtInt(Z2_BAND[1])} (rachunek dokładny: ${fmtInt(Z2_SESSIONS)} × pas liczby wylosowanych użytkowników z ${fmtInt(Z2_USERS)}). Typowy rozrzut jest ${krotnie(Z2_SD / SD)} większy niż przy kluczu „sesja”, bo każdy wylosowany użytkownik przesuwa wynik od razu o ${fmtInt(Z2_SESSIONS)}. W prawdziwej Stacji (krok ${stepNo('uzytkownik')}) użytkownicy mają od 1 do ${fmtCountCase(big.sessions, 'sesji', 'sesji')}, więc rozrzut jest jeszcze większy: ${fmtFixed(SD_USER, 1)}.`,
    reveal(answer, state) {
      const s = state as KeyState;
      const [lo, hi] = Array.isArray(answer) ? [Math.min(answer[0], answer[1]), Math.max(answer[0], answer[1])] : [Number(answer), Number(answer)];
      const miss = bandMiss(lo, hi, Z2_BAND);
      // nazwane pomyłki (pas z klucza „sesja” i pas z kroku 7) zawsze „daleko” — sprawdzane przed progami
      const sessionLike = bandMiss(lo, hi, SESSION_BAND) < miss;
      const step7Like = !sessionLike && bandMiss(lo, hi, USER_BAND) < miss;
      const verdict = sessionLike || step7Like ? 'daleko' : miss <= 30 ? 'trafione' : miss <= 80 ? 'blisko' : 'daleko';
      const inside = countIn(s.user, lo, hi);
      const note = sessionLike
        ? ` To pas z klucza „sesja” — typowa pomyłka („przecież nadal ${fmtPct(RATE)}”). Szansa ta sama, ale wchodzą całe kolumny.`
        : step7Like
          ? ` To pas z kroku ${stepNo('uzytkownik')}, gdzie użytkownicy mają od 1 do ${fmtCountCase(big.sessions, 'sesji', 'sesji')}. Tu każdy ma dokładnie ${fmtInt(Z2_SESSIONS)}, więc suma kwadratów i rozrzut są mniejsze.`
          : verdict === 'trafione'
          ? ' Dobrze: szerokość pasu oddaje grudkowatość próby.'
          : hi - lo < USER_BAND[1] - USER_BAND[0]
            ? ` Zakres za wąski: każdy wylosowany użytkownik to od razu ${fmtInt(Z2_SESSIONS)} sesji, więc wynik skacze mocniej niż przy kluczu „sesja”.`
            : ' Zakres za szeroki albo przesunięty.';
      return {
        truthText: `${fmtPct(LEVEL)} wyników: od ${fmtInt(Z2_BAND[0])} do ${fmtInt(Z2_BAND[1])}`,
        verdict,
        comment: `W Twoim zakresie leży ${fmtInt(inside)} z ${fmtInt(s.user.length)} losowań na scenie (${fmtPct(inside / s.user.length)}).${note}`,
      };
    },
    samples: { correct: [Z2_BAND[0], Z2_BAND[1]], wrong: [USER_BAND[0], USER_BAND[1]] },
  },
  {
    kind: 'dobierz-metode',
    id: '5.5-z3',
    title: 'Dobierz schemat próbkowania',
    prompt: 'Do każdej sytuacji dobierz schemat. Ten sam schemat może pasować do kilku sytuacji.',
    options: [
      { id: 'procent', label: 'procentowe w kliencie (losowa liczba)' },
      { id: 'stala', label: 'stała liczba w nocnym zapytaniu' },
      { id: 'skrot-sesji', label: 'skrót identyfikatora sesji' },
      { id: 'skrot-uzytkownika', label: 'skrót identyfikatora użytkownika' },
    ],
    scenarios: [
      { id: 's1', text: `Klient przy starcie sesji ma zdecydować, czy zapisywać pozycje co ${fmtInt(Z3.posMs)} ms, a serwer ma zapisać zdarzenia dokładnie tych samych sesji.`, correct: 'skrot-sesji', why: 'Decyzja zapada od razu, a skrót identyfikatora sesji daje ten sam wynik w kliencie i na serwerze — tabele da się złączyć.' },
      { id: 's2', text: `Analityk potrzebuje dokładnie ${fmtInt(Z3.recordings)} nagrań z wczoraj do ręcznego oznaczenia.`, correct: 'stala', why: `Dzień jest zamknięty, cała lista znana: \`ORDER BY RAND() LIMIT ${fmtInt(Z3.recordings)}\` daje dokładnie tyle.` },
      { id: 's3', text: 'Badamy powroty tych samych graczy przez miesiąc.', correct: 'skrot-uzytkownika', why: 'Użytkownik jest w próbie każdego dnia albo wcale — da się śledzić jego kolejne sesje.' },
      { id: 's4', text: `Moduł bez dostępu do identyfikatora (zrzut pamięci przy przycięciu) ma zapisać ${fmtPct(Z3.dumpRate)} przypadków.`, correct: 'procent', why: 'Nie ma czego wrzucić do skrótu; zostaje losowa liczba w chwili zdarzenia.' },
    ],
    samples: { correct: { s1: 'skrot-sesji', s2: 'stala', s3: 'skrot-uzytkownika', s4: 'procent' }, wrong: { s1: 'procent', s2: 'stala', s3: 'skrot-sesji', s4: 'procent' } },
    hints: [
      'Przy każdej sytuacji zapytaj: kiedy zapada decyzja, czy znamy wtedy całą listę i czy różne systemy muszą się zgadzać.',
      'Stała liczba wymaga całej listy. Spójność między systemami daje skrót. Śledzenie osoby w czasie — skrót jej identyfikatora.',
      'Pozycje i zdarzenia tych samych sesji → skrót sesji; dokładnie tyle nagrań z zamkniętego dnia → stała liczba; ci sami gracze przez miesiąc → skrót użytkownika; brak identyfikatora → procentowe w kliencie.',
    ],
    explanation: 'Schemat wybiera się po tym, gdzie i kiedy zapada decyzja, czy liczba ma być stała i czy decyzja ma się zgadzać między systemami i dniami.',
  },
  {
    kind: 'liczbowe',
    id: '5.5-z4',
    title: 'Trzy rozrzuty w dół',
    prompt: `Sampler ${fmtPct(Z4.p)} działa na ${sesji(Z4.N)} dziennie. **Do jakiej liczby sesji w próbie (od dołu) trzeba spaść, żeby być ${fmtInt(Z4.k)} rozrzuty poniżej oczekiwanej?** Podaj liczbę sesji.`,
    answer: Z4_ANS,
    tolerance: Z4.tol,
    answerText: sesji(Z4_ANS),
    mistakes: [
      { value: Z4_E - Z4_SD, tolerance: 1, message: 'To jeden rozrzut poniżej oczekiwanej, a pytanie jest o trzy.' },
      { value: Z4_E - 2 * Z4_SD, tolerance: 1, message: 'To dwa rozrzuty poniżej oczekiwanej, a pytanie jest o trzy.' },
      { value: Z4_E + Z4.k * Z4_SD, tolerance: 1, message: 'Zła strona: to trzy rozrzuty powyżej oczekiwanej.' },
      { value: Z4_ANS / Z4.N, tolerance: 0.0005, message: 'Wynik jest w odsetku sesji, a pytanie jest o liczbę sesji w próbie — nie mieszaj liczebności z udziałem.' },
      { value: (Z4_ANS / Z4.N) * 100, tolerance: 0.01, message: 'To odsetek w procentach, a pytanie jest o liczbę sesji w próbie.' },
    ],
    solution: [
      `oczekiwana = liczba sesji × szansa = ${fmtInt(Z4.N)} × ${p3(Z4.p)} = ${fmtInt(Z4_E)}`,
      `rozrzut = pierwiastek z (${fmtInt(Z4.N)} × ${p3(Z4.p)} × ${p3(1 - Z4.p)}) = pierwiastek z ${fmtInt(Z4_INNER)} = ${fmtInt(Z4_SD)}`,
      `granica = oczekiwana − ${fmtInt(Z4.k)} × rozrzut = ${fmtInt(Z4_E)} − ${fmtInt(Z4.k)} × ${fmtInt(Z4_SD)} = ${fmtInt(Z4_ANS)}`,
      `Bez czynnika (1 − szansa): ${fmtInt(Z4_E)} − ${fmtInt(Z4.k)} × pierwiastek z ${fmtInt(Z4_E)} = ${fmtNum(Z4_ALT, 1)} — przy szansie ${fmtPct(Z4.p)} różnica jest pomijalna.`,
    ],
    hints: [
      'Potrzebne są dwie liczby: oczekiwana liczba sesji w próbie i rozrzut tej liczby.',
      `Oczekiwana: ${fmtInt(Z4.N)} × ${p3(Z4.p)}. Rozrzut: pierwiastek z (liczba sesji × szansa × (1 − szansa)). Potem odejmij trzy rozrzuty.`,
      `${fmtInt(Z4.N)} × ${p3(Z4.p)} = ${fmtInt(Z4_E)}; ${fmtInt(Z4.N)} × ${p3(Z4.p)} × ${p3(1 - Z4.p)} = ${fmtInt(Z4_INNER)}, pierwiastek z ${fmtInt(Z4_INNER)} = ${fmtInt(Z4_SD)}; ${fmtInt(Z4_E)} − ${fmtInt(Z4.k * Z4_SD)} = ${fmtInt(Z4_ANS)}.`,
    ],
    explanation: `Granica to ${sesji(Z4_ANS)}: oczekiwana ${fmtInt(Z4_E)} minus ${fmtInt(Z4.k)} × ${fmtInt(Z4_SD)}. Wariant bez (1 − szansa) daje ${fmtNum(Z4_ALT, 1)} i też mieści się w tolerancji: przy małej szansie czynnik ${p3(1 - Z4.p)} prawie nic nie zmienia.`,
    samples: { correct: fmtInt(Z4_ANS), wrong: fmtInt(Z4_E - Z4_SD) },
  },
  {
    kind: 'znajdz-blad',
    id: '5.5-z5',
    title: 'Sampler „gubi co którąś sesję”',
    context: `Sampler ma zapisywać ${fmtPct(RATE)} sesji, każda sesja decyduje osobno. Wczoraj było ${sesji(N_SESSIONS)}.`,
    prompt: 'Wskaż błędne fragmenty wniosku.',
    segments: [
      { id: 's1', text: `Sampler ma zapisywać ${fmtPct(RATE)} sesji.`, isError: false, why: 'To założenie samplera, poprawne.' },
      { id: 's2', text: `Wczoraj zapisał ${fmtInt(FIND_COUNT)} z ${fmtInt(N_SESSIONS)}.`, isError: false, why: 'To odczyt z tabeli.' },
      { id: 's3', text: `To ${fmtPct(F_SHARE, 2)}, czyli o ${fmtPct(F_REL, 1)} za mało.`, isError: true, why: `Rachunek względny jest poprawny, ale „za mało” zakłada, że powinno wyjść dokładnie ${fmtInt(E)}. Odchyłkę trzeba porównać z rozrzutem: (${fmtInt(E)} − ${fmtInt(FIND_COUNT)}) / ${fmtFixed(SD, 1)} = ${fmtNum(F_DIST, 2)} rozrzutu — zwykły dzień.` },
      { id: 's4', text: `Więc gubi co ${fmtInt(Math.round(1 / F_REL))}. sesję i trzeba go naprawić.`, isError: true, why: 'Wniosek o stałej utracie z jednego dnia, który mieści się w zwykłym rozrzucie. Żadnej sesji nie musiało zginąć.' },
    ],
    correctReasoning: `Oczekiwana liczba to ${fmtInt(E)}, rozrzut ${fmtFixed(SD, 1)}. (${fmtInt(E)} − ${fmtInt(FIND_COUNT)}) / ${fmtFixed(SD, 1)} = ${fmtNum(F_DIST, 2)} rozrzutu — wynik leży w pasie od ${fmtInt(SESSION_BAND[0])} do ${fmtInt(SESSION_BAND[1])}. To zwykły dzień zdrowego samplera.`,
    samples: { correct: ['s3', 's4'], wrong: ['s4'] },
    hints: [
      'Który fragment zakłada, że stała szansa daje stałą liczbę?',
      'Odchyłkę od oczekiwanej mierz w rozrzutach, nie w procentach oczekiwanej.',
      `(${fmtInt(E)} − ${fmtInt(FIND_COUNT)}) / ${fmtFixed(SD, 1)} = ${fmtNum(F_DIST, 2)} — mniej niż jeden rozrzut. Fragmenty 3 i 4 robią z tego awarię.`,
    ],
    explanation: `Błędne są fragmenty 3 i 4. ${fmtInt(FIND_COUNT)} leży ${fmtNum(F_DIST, 2)} rozrzutu od ${fmtInt(E)} — taki wynik zdrowy sampler daje bardzo często.`,
  },
];

