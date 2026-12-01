/**
 * Lekcja 2.3 — pięć zadań ze specyfikacji:
 *   1 liczbowe (główne), 2 wybór wielokrotny, 3 manipulacja (suwak położenia prostokąta),
 *   4 znajdź błąd, 5 studium (dwa liczbowe i wybór).
 * Wszystkie liczby w treściach i kluczach są liczone ze stałych poniżej (dane zadań) albo z model.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Demo, LiveFormula, Readout, Task } from '../../engine/types';
import { CLIP_COLS, C_DATA, C_MAX, DAY, ERR_H, layoutAt, layoutCounts } from './model';
import { CAM_TASK, buildScene, sesji, sz } from './scene';

/** Szansa zaokrąglona do 4 miejsc (usuwa szum zapisu dwójkowego: 0,06 + 0,22 − 0,03). */
const r4 = (x: number): number => Math.round(x * 10_000) / 10_000;

// ───────────────────────────── zadanie 1: liczbowe ─────────────────────────────

/** Tydzień: błąd 6%, przycięcie 22%, oba 3%. */
export const Z1 = { err: 0.06, clip: 0.22, both: 0.03 };
export const Z1_ANSWER = r4(Z1.err + Z1.clip - Z1.both);

// ───────────────────────────── zadanie 2: wybór ─────────────────────────────

const A = DAY.clips / DAY.sessions;
const B = DAY.errors / DAY.sessions;
const Z2_PROD = r4(A * B);

// ───────────────────────────── zadanie 3: manipulacja ─────────────────────────────

/** Cel: szansa „lub” = 0,35 (700 sesji). */
export const Z3_TARGET = 0.35;
export const Z3_TARGET_N = Math.round(Z3_TARGET * DAY.sessions);
/** Potrzebna część wspólna i położenie prostokąta (rachunek do podpowiedzi). */
const Z3_BOTH = DAY.clips + DAY.errors - Z3_TARGET_N;
const Z3_COLS_IN = Z3_BOTH / ERR_H;
export const Z3_C = CLIP_COLS - Z3_COLS_IN;

export interface Z3State {
  c: number;
  /** Dla KAŻDEGO położenia prostokąta (0…C_MAX): sesje „lub” i część wspólna. */
  unionByC: number[];
  bothByC: number[];
}

const z3Demo: Demo<Z3State> = {
  params: [{ id: 'c', label: 'Położenie prostokąta błędu', kind: 'slider', default: C_DATA, min: 0, max: C_MAX, step: 1, format: (v) => `kolumna ${fmtInt(v)}` }],
  intro: `Przycięć jest ${fmtInt(DAY.clips)}, błędów ${fmtInt(DAY.errors)}. Suwak przesuwa prostokąt błędów; pasek z prawej pokazuje pole „przycięcie lub błąd”.`,
  init(env) {
    const v = env.params.c;
    const c = typeof v === 'number' ? Math.min(C_MAX, Math.max(0, Math.round(v))) : C_DATA;
    const unionByC: number[] = [];
    const bothByC: number[] = [];
    for (let k = 0; k <= C_MAX; k++) {
      const n = layoutCounts(layoutAt(k));
      unionByC.push(n.union);
      bothByC.push(n.both);
    }
    return { c, unionByC, bothByC };
  },
  view(s) {
    const L = layoutAt(s.c);
    const n = layoutCounts(L);
    return buildScene({
      L,
      reveal: 'oba',
      camera: CAM_TASK,
      emphasize: ['lub'],
      segments: [
        { key: 'pasek-a', n: n.clip, color: 'orange', tags: ['lub'] },
        { key: 'pasek-b', n: n.err - n.both, color: 'blue', tags: ['lub'] },
        { key: 'pasek-granica', n: 0, color: 'accent', tags: ['oba'] },
      ],
      barN: n.union,
      barTags: ['lub'],
      title: `cel: szansa „lub” = ${sz(Z3_TARGET)}`,
      caption: `Prostokąt błędu od kolumny ${fmtInt(s.c)}. Wyróżnione: sesje z przycięciem lub błędem.`,
    });
  },
  readouts(s): Readout[] {
    const u = s.unionByC[s.c];
    const b = s.bothByC[s.c];
    return [
      { label: 'szansa „lub”', text: sz(u / DAY.sessions), value: u / DAY.sessions, tag: 'lub', strong: true },
      { label: 'część wspólna', text: sesji(b), tag: 'oba' },
    ];
  },
  formulas(s): LiveFormula[] {
    const u = s.unionByC[s.c];
    const b = s.bothByC[s.c];
    const t = (label: string, n: number, tag: string) => ({ label, value: n / DAY.sessions, text: sz(n / DAY.sessions), tag });
    return [{ result: t('szansa (przycięcie lub błąd)', u, 'lub'), expr: [t('szansa przycięcia', DAY.clips, 'przyciecie'), '+', t('szansa błędu', DAY.errors, 'blad'), '−', t('szansa obu', b, 'oba')] }];
  },
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

/** Trzy problemy: błąd 8%, przycięcie 30%, awaria 3% (w procentach). */
export const Z4 = { err: 8, clip: 30, crash: 3 };
const Z4_SUM = Z4.err + Z4.clip + Z4.crash;
const Z4_MAX = Math.max(Z4.err, Z4.clip, Z4.crash);

// ───────────────────────────── zadanie 5: studium ─────────────────────────────

export const Z5 = { sessions: 4000, clip: 1000, err: 400, both: 150 };
const Z5_UNION = Z5.clip + Z5.err - Z5.both;
export const Z5A = Z5_UNION / Z5.sessions;
export const Z5B = (Z5_UNION - Z5.both) / Z5.sessions;
const Z5_BOTH = Z5.both / Z5.sessions;
const Z5_PA = Z5.clip / Z5.sessions;
const Z5_PB = Z5.err / Z5.sessions;
const Z5_PROD = Z5_PA * Z5_PB;

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '2.3-z1',
    title: 'Raport tygodniowy',
    prompt: `W tygodniu błąd miało **${fmtPct(Z1.err)}** sesji, przycięcie **${fmtPct(Z1.clip)}**, a oba problemy naraz **${fmtPct(Z1.both)}**.\n\n**Jaka część sesji miała błąd lub przycięcie?** Wpisz ułamek albo procent.`,
    answer: Z1_ANSWER,
    tolerance: 0.005,
    answerText: `${sz(Z1_ANSWER)} (czyli ${fmtPct(Z1_ANSWER)})`,
    mistakes: [
      { value: r4(Z1.err + Z1.clip), message: 'To suma dwóch szans. Sesje z oboma problemami są w niej policzone dwa razy.' },
      { value: Math.max(Z1.err, Z1.clip), message: 'To szansa samego przycięcia — dolna granica. Sesje z błędem bez przycięcia też należą do zdarzenia „lub”.' },
      { value: r4(Z1.err * Z1.clip), tolerance: 0.002, message: 'Iloczyn szans mówiłby coś najwyżej o „i”, i to tylko dla zdarzeń niezależnych. Pytanie jest o „lub”.' },
      { value: r4(1 - Z1_ANSWER), message: 'To szansa sesji bez żadnego problemu — zdarzenie przeciwne do tego, o które pytamy.' },
    ],
    solution: [
      `szansa (błąd lub przycięcie) = szansa błędu + szansa przycięcia − szansa obu`,
      `= ${sz(Z1.err)} + ${sz(Z1.clip)} − ${sz(Z1.both)} = ${sz(Z1_ANSWER)}, czyli ${fmtPct(Z1_ANSWER)} sesji`,
    ],
    hints: [
      'Wyobraź sobie pas przycięć i prostokąt błędów na kwadracie. Które sesje policzysz dwa razy, gdy dodasz obie szanse?',
      'Sesje z oboma problemami są i wśród błędów, i wśród przycięć. Po dodaniu dwóch szans odejmij część wspólną jeden raz.',
      `Dodaj: ${sz(Z1.err)} + ${sz(Z1.clip)} = ${sz(Z1.err + Z1.clip)}. Część wspólna siedzi w obu liczbach, więc odejmij ją raz: ${sz(Z1.err + Z1.clip)} − ${sz(Z1.both)} = ${sz(Z1_ANSWER)}. Odpowiedź: ${sz(Z1_ANSWER)}, czyli ${fmtPct(Z1_ANSWER)} sesji.`,
    ],
    explanation: `Reguła dodawania: ${sz(Z1.err)} + ${sz(Z1.clip)} − ${sz(Z1.both)} = ${sz(Z1_ANSWER)}. Bez odejmowania wyszłoby ${sz(Z1.err + Z1.clip)} — o całą część wspólną za dużo.`,
    samples: { correct: sz(Z1_ANSWER), wrong: sz(Z1.err + Z1.clip) },
  },
  {
    kind: 'wybor',
    id: '2.3-z2',
    title: 'Co wiadomo na pewno',
    multiple: true,
    prompt: `Raport podaje tylko dwie liczby: przycięcie **${fmtPct(A)}** sesji, błąd **${fmtPct(B)}**. Części wspólnej nie podaje.\n\n**Które zdania są na pewno prawdziwe?** Zaznacz wszystkie.`,
    options: [
      { id: 'min-lub', text: `Co najmniej ${fmtPct(A)} sesji miało jakiś problem.`, correct: true, why: `Każda sesja z przycięciem ma jakiś problem, więc „lub” nie może być mniejsze niż większa z dwóch szans: ${fmtPct(A)}.` },
      { id: 'max-lub', text: `Najwyżej ${fmtPct(A + B)} sesji miało jakiś problem.`, correct: true, why: `Granica sumy: szansa „lub” nigdy nie przekracza ${sz(A)} + ${sz(B)} = ${sz(A + B)}. Równość zachodzi tylko dla zdarzeń rozłącznych.` },
      { id: 'max-oba', text: `Najwyżej ${fmtPct(B)} sesji miało oba problemy.`, correct: true, why: `Część wspólna mieści się w mniejszym zdarzeniu: sesji z oboma problemami nie może być więcej niż sesji z błędem (${fmtPct(B)}).` },
      { id: 'min-czyste', text: `Co najmniej ${fmtPct(1 - A - B)} sesji było czystych.`, correct: true, why: `Czyste = 1 − szansa „lub”, a „lub” wynosi najwyżej ${sz(A + B)}. Zatem czystych jest co najmniej 1 − ${sz(A + B)} = ${sz(1 - A - B)}.` },
      { id: 'iloczyn', text: `Dokładnie ${fmtPct(Z2_PROD, 1)} sesji miało oba problemy.`, correct: false, why: `Kusi, bo ${sz(A)} × ${sz(B)} = ${fmtFixed(Z2_PROD, 3)} to szybki rachunek. Ale iloczyn daje szansę obu tylko wtedy, gdy problemy są niezależne, a raport nic o tym nie mówi. Przy innym ułożeniu sesji część wspólna jest inna.` },
      { id: 'suma', text: `Dokładnie ${fmtPct(A + B)} sesji miało jakiś problem.`, correct: false, why: 'Kusi, bo dodanie dwóch odsetków wygląda naturalnie. Ale suma jest dokładna tylko wtedy, gdy żadna sesja nie ma obu problemów. Gdy jakieś sesje mają oba, suma liczy je dwa razy.' },
    ],
    hints: [
      'Wyobraź sobie prostokąt błędów, który możesz położyć w dowolnym miejscu kwadratu. Zdanie jest pewne, gdy zgadza się przy każdym położeniu.',
      'Sprawdź dwa skrajne położenia: prostokąt całkiem poza pasem przycięć (nic wspólnego) i prostokąt cały w pasie (każdy błąd ma też przycięcie).',
      `Poza pasem: oba 0, „lub” ${sz(A)} + ${sz(B)} = ${sz(A + B)}, czyste ${sz(1 - A - B)}. Cały w pasie: oba ${sz(B)}, „lub” ${sz(A)}, czyste ${sz(1 - A)}. Zawsze prawdziwe: „lub” od ${sz(A)} do ${sz(A + B)}, oba najwyżej ${sz(B)}, czyste co najmniej ${sz(1 - A - B)}. Zdania z „dokładnie” podają jedną wartość z przedziału, więc nie są pewne.`,
    ],
    explanation: `Z dwóch odsetków wynikają tylko przedziały: „lub” od ${fmtPct(A)} do ${fmtPct(A + B)}, „oba” od 0 do ${fmtPct(B)}, czyste od ${fmtPct(1 - A - B)} do ${fmtPct(1 - A)}. Konkretną wartość daje dopiero zmierzona część wspólna.`,
    samples: { correct: ['min-lub', 'max-lub', 'max-oba', 'min-czyste'], wrong: ['max-lub', 'iloczyn'] },
  },
  {
    kind: 'manipulacja',
    id: '2.3-z3',
    title: 'Ustaw część wspólną',
    prompt: `Przycięcie ma ${fmtPct(A)} sesji, błąd ${fmtPct(B)}. **Ustaw prostokąt błędu tak, żeby szansa „przycięcie lub błąd” wynosiła dokładnie ${sz(Z3_TARGET)}.**`,
    demo: z3Demo,
    hints: [
      'Ile musi wynosić część wspólna, żeby z reguły dodawania wyszła szansa z treści?',
      `Zapisz regułę dodawania z niewiadomą: ${sz(A)} + ${sz(B)} − szansa obu = ${sz(Z3_TARGET)}. Policz szansę obu, a potem zamień ją na sesje i kolumny.`,
      `szansa obu = ${sz(A)} + ${sz(B)} − ${sz(Z3_TARGET)} = ${sz(A + B - Z3_TARGET)}, czyli ${sesji(Z3_BOTH)}. Prostokąt ma ${fmtInt(ERR_H)} rzędów, więc w pasie ${verbFor(Z3_COLS_IN, 'musi', 'muszą', 'musi')} leżeć ${fmtCount(Z3_COLS_IN, 'kolumna', 'kolumny', 'kolumn')} prostokąta. Pas kończy się na kolumnie ${fmtInt(CLIP_COLS - 1)}, więc prostokąt zaczyna się od kolumny ${fmtInt(CLIP_COLS)} − ${fmtInt(Z3_COLS_IN)} = ${fmtInt(Z3_C)}.`,
    ],
    explanation: `Szansa „lub” zależy tylko od części wspólnej: ${sz(A)} + ${sz(B)} − ${sz(A + B - Z3_TARGET)} = ${sz(Z3_TARGET)}. Takie pole daje jedno położenie prostokąta — od kolumny ${fmtInt(Z3_C)}. Im głębiej prostokąt wchodzi w pas, tym mniejsza szansa „lub”.`,
    check(state) {
      const s = state as Z3State;
      const u = s.unionByC[s.c];
      const b = s.bothByC[s.c];
      const head = `lub = ${sz(u / DAY.sessions)}, wspólne = ${sesji(b)}`;
      if (u === Z3_TARGET_N) return { ok: true, status: `${head}. Dokładnie tyle, ile trzeba.` };
      if (u > Z3_TARGET_N) return { ok: false, status: `${head}. Za dużo: część wspólna jest za mała — przesuń prostokąt głębiej w pas przycięć.` };
      return { ok: false, status: `${head}. Za mało: część wspólna jest za duża — wysuń prostokąt trochę z pasa.` };
    },
    samples: { correct: { c: Z3_C }, wrong: { c: C_DATA } },
  },
  {
    kind: 'znajdz-blad',
    id: '2.3-z4',
    title: 'Trzy problemy naraz',
    prompt: 'Analityk napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Dzienny raport: błąd ${fmtInt(Z4.err)}%, przycięcie ${fmtInt(Z4.clip)}%, awaria ${fmtInt(Z4.crash)}% sesji. Raport nie podaje, ile sesji miało kilka problemów naraz.`,
    segments: [
      { id: 's1', text: `Co najmniej ${fmtInt(Z4_MAX)}% sesji miało jakiś problem,`, isError: false, why: `Prawda: sesje z przycięciem same dają ${fmtInt(Z4_MAX)}%, a każda z nich ma jakiś problem.` },
      {
        id: 's2',
        text: `a razem ${fmtInt(Z4.err)} + ${fmtInt(Z4.clip)} + ${fmtInt(Z4.crash)} = ${fmtInt(Z4_SUM)}% sesji miało problem,`,
        isError: true,
        why: `Dodawanie liczy wielokrotnie sesje z dwoma albo trzema problemami. ${fmtInt(Z4_SUM)}% to tylko górna granica (granica sumy), a nie wynik.`,
      },
      {
        id: 's3',
        text: `więc ${fmtInt(100 - Z4_SUM)}% sesji było czystych.`,
        isError: true,
        why: `To dolna granica, a nie wynik: czystych było od ${fmtInt(100 - Z4_SUM)}% do ${fmtInt(100 - Z4_MAX)}%. Górny koniec wychodzi, gdy wszystkie błędy i awarie trafiły w sesje z przycięciem.`,
      },
      { id: 's4', text: 'Żeby podać dokładne liczby, potrzebuję z logu liczby sesji z kilkoma problemami naraz.', isError: false, why: 'Słusznie: bez części wspólnych dokładnej odpowiedzi nie ma, trzeba je zmierzyć.' },
    ],
    correctReasoning: `Bez części wspólnych wolno podać tylko przedziały: jakiś problem miało od ${fmtInt(Z4_MAX)}% do ${fmtInt(Z4_SUM)}% sesji, czystych było od ${fmtInt(100 - Z4_SUM)}% do ${fmtInt(100 - Z4_MAX)}%. Dokładne liczby wymagają zliczenia w logu sesji z dwoma i trzema problemami.`,
    hints: [
      'Dla każdego zdania zapytaj: czy jest prawdziwe przy każdym możliwym nakładaniu się trzech problemów?',
      'Pomyśl o dwóch skrajnościach: problemy w zupełnie różnych sesjach i problemy skupione w tych samych sesjach.',
      `Problemy w różnych sesjach: jakiś problem ${fmtInt(Z4.err)} + ${fmtInt(Z4.clip)} + ${fmtInt(Z4.crash)} = ${fmtInt(Z4_SUM)}%, czystych ${fmtInt(100 - Z4_SUM)}%. Błędy i awarie w całości w sesjach z przycięciem: jakiś problem ${fmtInt(Z4_MAX)}%, czystych ${fmtInt(100 - Z4_MAX)}%. Pierwsze i ostatnie zdanie są prawdziwe zawsze; drugie i trzecie podają skrajny przypadek jako wynik.`,
    ],
    explanation: 'Dodawanie odsetków daje granicę sumy, a nie wynik. Bez zmierzonych części wspólnych uczciwa odpowiedź to przedział.',
    samples: { correct: ['s2', 's3'], wrong: ['s2'] },
  },
  {
    kind: 'studium',
    id: '2.3-z5',
    title: 'Drugi tydzień',
    prompt: 'Trzy etapy odblokowują się po kolei. Każdy korzysta z tych samych danych.',
    intro: `Raport z kolejnego tygodnia: ${sesji(Z5.sessions)}, przycięcie w ${fmtInt(Z5.clip)}, błąd w ${fmtInt(Z5.err)}, oba problemy w ${fmtInt(Z5.both)}.`,
    stages: [
      {
        kind: 'liczbowe',
        id: '2.3-z5a',
        title: 'Błąd lub przycięcie',
        prompt: '**Jaka część sesji miała błąd lub przycięcie?** Wpisz ułamek albo procent.',
        answer: Z5A,
        tolerance: 0.005,
        answerText: `${fmtFixed(Z5A, 4)} (czyli ${fmtPct(Z5A, 2)})`,
        mistakes: [
          { value: (Z5.clip + Z5.err) / Z5.sessions, message: 'Przycięcia i błędy dodane bez odejmowania: sesje z oboma problemami policzone dwa razy.' },
          { value: Z5_UNION, tolerance: 0.5, message: 'To liczba sesji. Pytanie jest o część wszystkich sesji.' },
        ],
        solution: [
          'szansa (lub) = (sesje z przycięciem + sesje z błędem − sesje z oboma) / wszystkie sesje',
          `= (${fmtInt(Z5.clip)} + ${fmtInt(Z5.err)} − ${fmtInt(Z5.both)}) / ${fmtInt(Z5.sessions)} = ${fmtInt(Z5_UNION)} / ${fmtInt(Z5.sessions)} = ${fmtFixed(Z5A, 4)}`,
        ],
        hints: [
          'Najpierw policz sesje „lub” — każdą raz — a potem podziel przez wszystkie sesje.',
          'Sesje z oboma problemami są i wśród przycięć, i wśród błędów. Odejmij je raz.',
          `${fmtInt(Z5.clip)} + ${fmtInt(Z5.err)} − ${fmtInt(Z5.both)} = ${fmtInt(Z5_UNION)} sesji. ${fmtInt(Z5_UNION)} / ${fmtInt(Z5.sessions)} = ${fmtFixed(Z5A, 4)}.`,
        ],
        explanation: `Reguła dodawania na liczbach sesji: ${fmtInt(Z5_UNION)} różnych sesji z problemem, czyli ${fmtFixed(Z5A, 4)} wszystkich.`,
        samples: { correct: fmtFixed(Z5A, 4), wrong: fmtFixed((Z5.clip + Z5.err) / Z5.sessions, 2) },
      },
      {
        kind: 'liczbowe',
        id: '2.3-z5b',
        title: 'Dokładnie jeden problem',
        prompt: '**Jaka część sesji miała dokładnie jeden z dwóch problemów** (przycięcie albo błąd, ale nie oba)?',
        answer: Z5B,
        tolerance: 0.006,
        answerText: `${fmtFixed(Z5B, 3)} (czyli ${fmtPct(Z5B, 1)})`,
        mistakes: [
          { value: Z5A, message: 'To szansa „lub”: razem z sesjami, które miały oba problemy. Te trzeba jeszcze odjąć.' },
          { value: Z5_BOTH, message: 'To szansa obu problemów — dokładnie te sesje mają zostać wyłączone.' },
        ],
        solution: [
          'szansa (dokładnie jeden) = szansa (lub) − szansa obu',
          `= ${fmtFixed(Z5A, 4)} − ${fmtFixed(Z5_BOTH, 4)} = ${fmtFixed(Z5B, 4)}`,
        ],
        hints: [
          'Zacznij od zdarzenia „lub” z poprzedniego etapu. Które sesje w nim są, a nie powinny?',
          '„Lub” zawiera sesje z jednym problemem i sesje z oboma. Odejmij te drugie.',
          `szansa obu = ${fmtInt(Z5.both)} / ${fmtInt(Z5.sessions)} = ${fmtFixed(Z5_BOTH, 4)}. ${fmtFixed(Z5A, 4)} − ${fmtFixed(Z5_BOTH, 4)} = ${fmtFixed(Z5B, 4)}.`,
        ],
        explanation: `Na liczbach sesji: ${fmtInt(Z5_UNION)} − ${fmtInt(Z5.both)} = ${fmtInt(Z5_UNION - Z5.both)} sesji z dokładnie jednym problemem, czyli ${fmtFixed(Z5B, 3)}.`,
        samples: { correct: fmtFixed(Z5B, 3), wrong: fmtFixed(Z5A, 4) },
      },
      {
        kind: 'wybor',
        id: '2.3-z5c',
        title: 'Czy problemy są niezależne',
        prompt: '**Czy w tych danych błąd i przycięcie mogą być niezależne?**',
        options: [
          {
            id: 'nie',
            text: 'Nie: oba problemy ma wyraźnie więcej sesji, niż wychodzi z iloczynu szans.',
            correct: true,
            why: `Gdyby były niezależne, szansa obu wynosiłaby ${fmtFixed(Z5_PA, 2)} × ${fmtFixed(Z5_PB, 2)} = ${fmtFixed(Z5_PROD, 3)}, czyli ${sesji(Z5_PROD * Z5.sessions)}. W danych jest ${fmtInt(Z5.both)} (${fmtFixed(Z5_BOTH, 4)}).`,
          },
          {
            id: 'tak',
            text: 'Tak: dwa problemy mogą trafić tę samą sesję przypadkiem.',
            correct: false,
            why: 'Kusi, bo wspólne sesje zdarzają się także wtedy, gdy problemy nie mają ze sobą związku. Ale wtedy ich liczba byłaby bliska iloczynowi szans razy liczba sesji — porównaj ją z danymi.',
          },
          {
            id: 'nie-wiadomo',
            text: 'Nie da się tego ocenić, bo część wspólną trzeba zmierzyć.',
            correct: false,
            why: 'Kusi, bo lekcja powtarza, że „i” trzeba zmierzyć. Ale tu je zmierzono: raport podaje sesje z oboma problemami, więc można je porównać z iloczynem.',
          },
        ],
        hints: [
          'Jak wyglądałaby część wspólna w świecie, w którym problemy nie mają ze sobą związku?',
          'W takim świecie szansa obu to iloczyn szans. Policz go i porównaj z danymi.',
          `${fmtFixed(Z5_PA, 2)} × ${fmtFixed(Z5_PB, 2)} = ${fmtFixed(Z5_PROD, 3)}, czyli ${fmtInt(Z5_PROD * Z5.sessions)} sesji. Danych: ${fmtInt(Z5.both)}, czyli ${krotnie(Z5.both / (Z5_PROD * Z5.sessions))} więcej. Nie są niezależne.`,
        ],
        explanation: 'Iloczyn szans to część wspólna w świecie bez związku między problemami. Gdy zmierzona część wspólna wyraźnie od niego odstaje, problemy są powiązane. Dokładniej o niezależności mówi lekcja 2.4.',
        samples: { correct: ['nie'], wrong: ['tak'] },
      },
    ],
    hints: [
      'Każdy etap ma własne podpowiedzi. Idź po kolei.',
      'Wszystko wynika z czterech liczb: wszystkie sesje, przycięcia, błędy i sesje z oboma problemami.',
      `Odpowiedzi: ${fmtFixed(Z5A, 4)}, ${fmtFixed(Z5B, 3)}, problemy nie są niezależne.`,
    ],
    explanation: '„Lub”, „dokładnie jedno” i „oba” to trzy różne pola na tym samym kwadracie. Wszystkie trzy wynikają z części wspólnej, a tę trzeba zmierzyć.',
  },
];
