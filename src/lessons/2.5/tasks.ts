/**
 * Lekcja 2.5 — pięć zadań ze specyfikacji: 1 studium (dwa etapy liczbowe i wybór), 2 manipulacja,
 * 3 liczbowe (rachunek od tyłu), 4 wybór, 5 znajdź błąd. Klucze i liczby w treściach są liczone
 * z tych samych stałych funkcjami z model.ts.
 */
import { fmtCount, fmtInt, fmtList } from '../../engine/format';
import type { Demo, LiveFormula, Readout, Task } from '../../engine/types';
import type { PerHardware } from '../../world';
import { CHANCES, HW_NAMES, SESSIONS, SHARES_NOW, overall, paths, round2, simpleMean } from './model';
import { HW_ID, f2, f4, pct0, pct2, weightChart } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
/** „0,20 × 0,30 + 0,50 × 0,12 + …” */
const sumText = (s: readonly number[], c: readonly number[]): string => [0, 1, 2].map((k) => `${f2(s[k])} × ${f2(c[k])}`).join(' + ');
const pathsText = (s: readonly number[], c: readonly number[]): string => paths(s, c).map(f4).join(' + ');
/** Pełny rachunek: „0,20 × 0,30 + … , czyli ścieżki 0,0600 + … = 0,1350”. */
const fullCalc = (s: readonly number[], c: readonly number[]): string => `${sumText(s, c)}, czyli ścieżki ${pathsText(s, c)} = ${f4(overall(s, c))}`;

// ───────────────────────────── zadanie 1: studium ─────────────────────────────

/** Inny tydzień (specyfikacja): skład 20 / 50 / 30, szanse 30% / 12% / 5%, potem skład 10 / 40 / 50. */
export const Z1 = { shares: [0.2, 0.5, 0.3] as PerHardware, chances: [0.3, 0.12, 0.05] as PerHardware, after: [0.1, 0.4, 0.5] as PerHardware };
const Z1_A = overall(Z1.shares, Z1.chances);
const Z1_B = overall(Z1.after, Z1.chances);
const Z1_SIMPLE = simpleMean(Z1.chances);
const Z1_P = paths(Z1.shares, Z1.chances);
/** Pominięta grupa średnia (dwie ścieżki zamiast trzech). */
const Z1_SKIP_MID = Z1_P[0] + Z1_P[2];
const Z1_SKIP_STRONG = Z1_P[0] + Z1_P[1];
const TOL = 0.002;

// ───────────────────────────── zadanie 2: manipulacja ─────────────────────────────

/** Suwak udziału słabego sprzętu; średni stały, mocny = reszta. */
export const Z2 = { min: 0, max: 0.55, step: 0.05, mid: SHARES_NOW[1], target: 0.18 };
export const Z2_SETTINGS: number[] = Array.from({ length: Math.round((Z2.max - Z2.min) / Z2.step) + 1 }, (_, j) => round2(Z2.min + j * Z2.step));
const z2Shares = (w: number): PerHardware => [w, Z2.mid, round2(1 - Z2.mid - w)];
/** Wynik w setnych częściach procenta (liczba całkowita, bez błędów zaokrąglenia): 0,1815 → 1815. */
export const z2Bp = (w: number): number => {
  const s = z2Shares(w).map((x) => Math.round(x * 100));
  const c = CHANCES.map((x) => Math.round(x * 100));
  return s[0] * c[0] + s[1] * c[1] + s[2] * c[2];
};
const Z2_TARGET_BP = Math.round(Z2.target * 10000);
export const Z2_ANSWER = Z2_SETTINGS.find((w) => z2Bp(w) >= Z2_TARGET_BP)!;
const Z2_BELOW = Z2_SETTINGS[Z2_SETTINGS.indexOf(Z2_ANSWER) - 1];
/** Ile dodaje jeden krok suwaka (słaby zamiast mocnego). */
const Z2_PER_STEP = Z2.step * (CHANCES[0] - CHANCES[2]);
const Z2_START = SHARES_NOW[0];
const Z2_NEED = Z2.target - overall(SHARES_NOW);
/** Ile kroków suwaka od składu z lekcji do odpowiedzi. */
const Z2_STEPS = Math.round((Z2_ANSWER - Z2_START) / Z2.step);

export interface Z2State {
  weak: number;
  /** Wynik (w setnych procenta) dla KAŻDEGO ustawienia suwaka. */
  bp: number[];
}

const settingIndex = (w: number): number => {
  let best = 0;
  Z2_SETTINGS.forEach((v, j) => {
    if (Math.abs(v - w) < Math.abs(Z2_SETTINGS[best] - w)) best = j;
  });
  return best;
};

const z2Demo: Demo<Z2State> = {
  params: [{ id: 'slaby', label: 'Udział słabego sprzętu', kind: 'slider', default: SHARES_NOW[0], min: Z2.min, max: Z2.max, step: Z2.step, format: (v) => pct0(v) }],
  intro: `Średni sprzęt ma stałe ${pct0(Z2.mid)} sesji, mocny dostaje resztę. Szanse awarii w grupach jak w lekcji.`,
  init(env) {
    return { weak: Z2_SETTINGS[settingIndex(num(env.params.slaby, SHARES_NOW[0]))], bp: Z2_SETTINGS.map(z2Bp) };
  },
  view(s) {
    const sh = z2Shares(s.weak);
    return weightChart({
      weights: sh,
      chances: CHANCES,
      result: overall(sh),
      resultLabel: 'ogólnie',
      refs: [{ key: 'cel', value: Z2.target, text: `cel: co najmniej ${pct0(Z2.target)}`, tag: 'cel' }],
      title: `skład: ${fmtList([0, 1, 2].map((k) => `${HW_NAMES[k]} ${pct0(sh[k])}`))}`,
    });
  },
  readouts(s): Readout[] {
    const r = overall(z2Shares(s.weak));
    return [
      { label: 'ogólny odsetek awarii', text: pct2(r), value: r, tag: 'wynik', strong: true },
      { label: 'cel', text: `co najmniej ${pct0(Z2.target)}`, tag: 'cel' },
    ];
  },
  formulas(s): LiveFormula[] {
    const sh = z2Shares(s.weak);
    const expr: LiveFormula['expr'] = [];
    [0, 1, 2].forEach((k) => {
      if (k > 0) expr.push('+');
      expr.push({ label: `udział: ${HW_NAMES[k]}`, value: sh[k], text: f2(sh[k]), tag: HW_ID[k] }, '×', { label: `szansa awarii: ${HW_NAMES[k]}`, value: CHANCES[k], text: f2(CHANCES[k]), tag: `awaria-${HW_ID[k]}` });
    });
    return [{ result: { label: 'ogólny odsetek awarii', value: overall(sh), text: f4(overall(sh)), tag: 'wynik' }, expr, note: `Ścieżki: ${pathsText(sh, CHANCES)} = ${f4(overall(sh))}.` }];
  },
};

// ───────────────────────────── zadanie 3: rachunek od tyłu ─────────────────────────────

const Z3_TOTAL = overall(SHARES_NOW);
const Z3_P = paths(SHARES_NOW, CHANCES);
const Z3_KNOWN = Z3_P[0] + Z3_P[1];
const Z3_PATH = Z3_TOTAL - Z3_KNOWN;
const Z3_ANSWER = Z3_PATH / SHARES_NOW[2];
/** Pomyłka: ogólny odsetek wzięty za średnią prostą: 3 × ogólny − dwie znane szanse. */
const Z3_AS_SIMPLE = 3 * Z3_TOTAL - CHANCES[0] - CHANCES[1];
/** Pomyłka: ogólny podzielony przez udział bez odjęcia ścieżek. */
const Z3_NO_SUBTRACT = Z3_TOTAL / SHARES_NOW[2];

// ───────────────────────────── zadanie 4 i 5 ─────────────────────────────

const Z4 = { before: 0.15, after: 0.12 };
const NOW = overall(SHARES_NOW);
const CRASH_NOW = paths(SHARES_NOW, CHANCES).map((p) => Math.round(p * SESSIONS));
const CRASH_ALL = CRASH_NOW[0] + CRASH_NOW[1] + CRASH_NOW[2];
const PCT = CHANCES.map((c) => fmtInt(c * 100));

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'studium',
    id: '2.5-z1',
    title: 'Inny tydzień, inny skład',
    prompt: 'Trzy etapy odblokowują się po kolei. Każdy korzysta z poprzedniego.',
    intro: `Dane z innego tygodnia. Skład sprzętu: słaby ${pct0(Z1.shares[0])}, średni ${pct0(Z1.shares[1])}, mocny ${pct0(Z1.shares[2])}. Szanse awarii w grupach: słaby ${pct0(Z1.chances[0])}, średni ${pct0(Z1.chances[1])}, mocny ${pct0(Z1.chances[2])}.`,
    stages: [
      {
        kind: 'liczbowe',
        id: '2.5-z1a',
        title: 'Ogólny odsetek',
        prompt: '**Jaki jest ogólny odsetek sesji z awarią w tym tygodniu?** Wpisz ułamek albo procent.',
        answer: Z1_A,
        tolerance: TOL,
        answerText: `${f4(Z1_A)} (czyli ${pct2(Z1_A)})`,
        mistakes: [
          { value: Z1_SIMPLE, message: 'To średnia prosta z trzech odsetków. Grupy mają różne udziały — każdy odsetek trzeba pomnożyć przez udział swojej grupy.' },
          { value: Z1_SKIP_MID, message: 'Wygląda na to, że jedna grupa wypadła z rachunku. Udziały w drzewie muszą dać razem 1.' },
          { value: Z1_SKIP_STRONG, message: 'Wygląda na to, że jedna grupa wypadła z rachunku. Udziały w drzewie muszą dać razem 1.' },
        ],
        solution: [
          'ogólny odsetek = suma po grupach (udział grupy × szansa awarii w grupie)',
          `= ${sumText(Z1.shares, Z1.chances)}`,
          `= ${pathsText(Z1.shares, Z1.chances)} = ${f4(Z1_A)}`,
        ],
        hints: [
          'Narysuj drzewo: od wszystkich sesji trzy gałęzie do grup, z każdej grupy gałąź do awarii.',
          'Każda ścieżka do awarii to udział grupy × szansa awarii w tej grupie. Policz trzy ścieżki i dodaj.',
          `${fullCalc(Z1.shares, Z1.chances)}.`,
        ],
        explanation: `Wynik ${pct2(Z1_A)} leży między najniższym a najwyższym odsetkiem grup, bliżej średniego sprzętu, bo ten ma największy udział. Średnia prosta dałaby ${pct2(Z1_SIMPLE)}.`,
        samples: { correct: f4(Z1_A), wrong: f4(Z1_SIMPLE) },
      },
      {
        kind: 'liczbowe',
        id: '2.5-z1b',
        title: 'Nowy skład',
        prompt: `Skład zmienia się na słaby ${pct0(Z1.after[0])}, średni ${pct0(Z1.after[1])}, mocny ${pct0(Z1.after[2])}. Szanse awarii w grupach zostają te same. **Jaki będzie ogólny odsetek awarii?**`,
        answer: Z1_B,
        tolerance: TOL,
        answerText: `${f4(Z1_B)} (czyli ${pct2(Z1_B)})`,
        mistakes: [
          { value: Z1_A, message: 'To wynik ze starym składem. Szanse w grupach są te same, ale wagi (udziały) trzeba wziąć nowe.' },
          { value: Z1_SIMPLE, message: 'To średnia prosta z trzech odsetków — ona w ogóle nie zależy od składu.' },
        ],
        solution: ['ogólny odsetek = suma po grupach (nowy udział grupy × ta sama szansa awarii)', `= ${sumText(Z1.after, Z1.chances)}`, `= ${pathsText(Z1.after, Z1.chances)} = ${f4(Z1_B)}`],
        hints: [
          'Drzewo jest to samo, zmieniają się tylko podpisy pierwszych gałęzi.',
          'Druga warstwa gałęzi zostaje: szanse awarii w grupach się nie zmieniły. Podstaw nowe udziały.',
          `${fullCalc(Z1.after, Z1.chances)}.`,
        ],
        explanation: `Spadek z ${pct2(Z1_A)} do ${pct2(Z1_B)} bierze się tylko z nowych wag: przybyło grupy o najniższym odsetku awarii.`,
        samples: { correct: f4(Z1_B), wrong: f4(Z1_A) },
      },
      {
        kind: 'wybor',
        id: '2.5-z1c',
        title: 'Co znaczy spadek',
        prompt: `**Co znaczy spadek ogólnego odsetka z ${pct2(Z1_A)} do ${pct2(Z1_B)}?**`,
        options: [
          { id: 'sklad', text: 'Zmienił się skład sprzętu; stabilność w każdej grupie jest bez zmian.', correct: true, why: `Szanse awarii w grupach (${fmtList(Z1.chances.map((c) => pct0(c)))}) są przed i po takie same. Zmieniły się tylko udziały, czyli wagi średniej ważonej.` },
          {
            id: 'build',
            text: 'Build poprawił stabilność gry.',
            correct: false,
            why: 'Kusi, bo liczba na dashboardzie spadła, a spadek awarii zwykle przypisujemy poprawkom. Ale poprawa stabilności musiałaby obniżyć szansę awarii przynajmniej w jednej grupie — a te liczby się nie ruszyły.',
          },
          {
            id: 'mocny',
            text: 'Mocny sprzęt stał się mniej awaryjny.',
            correct: false,
            why: `Kusi, bo mocnego sprzętu przybyło akurat wtedy, gdy wynik spadł. Ale jego szansa awarii nie drgnęła: ${pct0(Z1.chances[2])} przed i po. Przybyło jego sesji, nie ubyło jego awaryjności.`,
          },
        ],
        hints: [
          'Sprawdź, które liczby w danych się zmieniły, a które nie.',
          'Udziały grup są inne, szanse awarii w grupach — te same.',
          'Skoro żadna grupa nie stała się stabilniejsza, spadek wynika wyłącznie ze zmiany wag: to efekt składu.',
        ],
        explanation: 'Ogólny odsetek może się zmienić, choć żadna grupa się nie zmieniła. Zanim przypiszesz spadek poprawce, porównaj szanse w grupach.',
        samples: { correct: ['sklad'], wrong: ['build'] },
      },
    ],
    hints: [
      'Każdy etap ma własne podpowiedzi. Zacznij od drzewa z udziałami i szansami.',
      'Ogólny odsetek = suma po grupach (udział × szansa w grupie).',
      `Odpowiedzi: ${f4(Z1_A)}, potem ${f4(Z1_B)}, a spadek to efekt składu.`,
    ],
    explanation: 'To samo drzewo z innymi pierwszymi gałęziami daje inny wynik ogólny — i nie świadczy to o żadnej zmianie w grupach.',
  },
  {
    kind: 'manipulacja',
    id: '2.5-z2',
    title: 'Ile słabego sprzętu podbije awarie',
    prompt: `Średni sprzęt ma stałe ${pct0(Z2.mid)} sesji, mocny dostaje resztę; szanse awarii jak w lekcji. **Ustaw najmniejszy udział słabego sprzętu, przy którym ogólny odsetek awarii osiąga co najmniej ${pct0(Z2.target)}.** Suwak idzie co ${pct0(Z2.step)}.`,
    demo: z2Demo,
    hints: [
      `Przy składzie z lekcji (słaby ${pct0(Z2_START)}) wynik to ${pct2(overall(SHARES_NOW))}. Przesuń suwak o jeden stopień i sprawdź, o ile zmienił się wynik.`,
      `Każde ${fmtInt(Z2.step * 100)} punktów procentowych słabego sprzętu zamiast mocnego dodaje do wyniku ${f2(Z2.step)} × (${f2(CHANCES[0])} − ${f2(CHANCES[2])}) = ${f2(Z2_PER_STEP)}. Ile brakuje od ${f4(overall(SHARES_NOW))} do ${f2(Z2.target)}?`,
      `Brakuje ${f2(Z2.target)} − ${f4(overall(SHARES_NOW))} = ${f4(Z2_NEED)}. Jeden krok daje ${f2(Z2_PER_STEP)}, więc ${fmtCount(Z2_STEPS - 1, 'krok', 'kroki', 'kroków')} to za mało, a ${fmtInt(Z2_STEPS)} wystarczą. Udział: ${f2(Z2_START)} + ${fmtInt(Z2_STEPS)} × ${f2(Z2.step)} = ${f2(Z2_ANSWER)}. Sprawdzenie: ${fullCalc(z2Shares(Z2_ANSWER), CHANCES)}; przy ${f2(Z2_BELOW)} jest tylko ${f4(overall(z2Shares(Z2_BELOW)))}.`,
    ],
    explanation: `Najmniejszy udział to ${pct0(Z2_ANSWER)}: wynik ${pct2(overall(z2Shares(Z2_ANSWER)))}, a o krok niżej ${pct2(overall(z2Shares(Z2_BELOW)))}. Ten sam sprzęt i te same szanse w grupach dają raz ${pct2(overall(SHARES_NOW))}, raz ponad ${pct0(Z2.target)} — tylko przez skład.`,
    check(state) {
      const s = state as Z2State;
      const k = settingIndex(s.weak);
      const sh = z2Shares(Z2_SETTINGS[k]);
      const head = `Teraz ${pct2(s.bp[k] / 10000)} (słabe ${f2(sh[0])} × ${f2(CHANCES[0])} + średnie ${f2(sh[1])} × ${f2(CHANCES[1])} + mocne ${f2(sh[2])} × ${f2(CHANCES[2])})`;
      const enough = s.bp[k] >= Z2_TARGET_BP;
      const lowerOk = k > 0 && s.bp[k - 1] >= Z2_TARGET_BP;
      if (!enough) return { ok: false, status: `${head} — za mało, cel to co najmniej ${pct0(Z2.target)}. Zwiększ udział słabego sprzętu.` };
      if (lowerOk) return { ok: false, status: `${head}. Cel osiągnięty, ale wystarczy mniejszy udział słabego sprzętu. Cofnij suwak.` };
      return { ok: true, status: `${head}. To najmniejszy udział słabego sprzętu, przy którym wynik osiąga ${pct0(Z2.target)}.` };
    },
    samples: { correct: { slaby: Z2_ANSWER }, wrong: { slaby: Z2_BELOW } },
  },
  {
    kind: 'liczbowe',
    id: '2.5-z3',
    title: 'Rachunek od tyłu',
    prompt: `Ogólnie ${pct2(Z3_TOTAL)} sesji ma awarię. Słaby sprzęt (${pct0(SHARES_NOW[0])} sesji) ma awarię w ${pct0(CHANCES[0])} sesji, średni (${pct0(SHARES_NOW[1])}) — w ${pct0(CHANCES[1])}. Mocny stanowi ${pct0(SHARES_NOW[2])} sesji. **Jaka jest szansa awarii na mocnym sprzęcie?** Wpisz ułamek albo procent.`,
    answer: Z3_ANSWER,
    tolerance: TOL,
    answerText: `${f2(Z3_ANSWER)} (czyli ${pct0(Z3_ANSWER)})`,
    mistakes: [
      { value: Z3_PATH, message: 'To ścieżka „mocny sprzęt i awaria”: część WSZYSTKICH sesji. Pytanie dotyczy szansy wśród sesji na mocnym sprzęcie — trzeba jeszcze podzielić przez udział tej grupy.' },
      { value: Z3_AS_SIMPLE, message: 'Ten wynik wychodzi, gdy ogólny odsetek potraktować jak średnią prostą trzech odsetków. Ogólny odsetek to średnia ważona udziałami.' },
      { value: Z3_NO_SUBTRACT, message: 'Ogólny odsetek obejmuje awarie wszystkich trzech grup. Najpierw odejmij ścieżki słabego i średniego sprzętu.' },
    ],
    solution: [
      'suma trzech ścieżek = ogólny odsetek',
      `znane ścieżki = ${f2(SHARES_NOW[0])} × ${f2(CHANCES[0])} + ${f2(SHARES_NOW[1])} × ${f2(CHANCES[1])}, czyli ${f4(Z3_P[0])} + ${f4(Z3_P[1])} = ${f4(Z3_KNOWN)}`,
      `ścieżka mocnego = ${f4(Z3_TOTAL)} − ${f4(Z3_KNOWN)} = ${f4(Z3_PATH)}`,
      `szansa awarii na mocnym = ścieżka mocnego / udział mocnego = ${f4(Z3_PATH)} / ${f2(SHARES_NOW[2])} = ${f2(Z3_ANSWER)}`,
    ],
    hints: [
      'Ogólny odsetek to suma trzech ścieżek drzewa. Dwie znasz, trzecia jest niewiadoma.',
      `Znane ścieżki: ${f4(Z3_P[0])} i ${f4(Z3_P[1])}, razem ${f4(Z3_KNOWN)}. Reszta to ścieżka „mocny i awaria”.`,
      `${f4(Z3_TOTAL)} − ${f4(Z3_KNOWN)} = ${f4(Z3_PATH)}. Ścieżka to udział × szansa, więc szansa = ${f4(Z3_PATH)} / ${f2(SHARES_NOW[2])} = ${f2(Z3_ANSWER)}.`,
    ],
    explanation: 'Wzór na prawdopodobieństwo całkowite działa w obie strony: z ogólnego wyniku i reszty grup da się odtworzyć szansę w brakującej grupie. Uwaga na ostatni krok: ścieżka to część wszystkich sesji, a szansa w grupie to część sesji tej grupy.',
    samples: { correct: f2(Z3_ANSWER), wrong: f4(Z3_PATH) },
  },
  {
    kind: 'wybor',
    id: '2.5-z4',
    title: 'Co się na pewno stało',
    prompt: `Ogólny odsetek awarii spadł z ${pct0(Z4.before)} do ${pct0(Z4.after)}, a odsetki awarii w każdej klasie sprzętu są takie same jak przedtem. **Co się na pewno stało?**`,
    options: [
      { id: 'sklad', text: 'Przybyło sesji z klas mniej awaryjnych (albo ubyło z bardziej awaryjnych).', correct: true, why: 'Gdy szanse w grupach stoją, ogólny odsetek może się ruszyć tylko przez wagi. Spadek znaczy, że waga przesunęła się w stronę grup o niższym odsetku.' },
      {
        id: 'poprawa',
        text: 'Któraś klasa sprzętu się poprawiła.',
        correct: false,
        why: 'Kusi, bo coś musiało się zmienić, a poprawa jest najprostszym wyjaśnieniem. Ale treść mówi wprost, że odsetki w każdej klasie są takie same — poprawa w klasie zmieniłaby jej odsetek.',
      },
      {
        id: 'przypadek',
        text: 'To przypadek losowy.',
        correct: false,
        why: 'Kusi, bo każda liczba z danych trochę skacze. Przy identycznych odsetkach we wszystkich grupach zmiana ogólnej liczby ma jednak wyjaśnienie bez przypadku: wynika z samego składu, i to wyjaśnienie jest pewne.',
      },
      {
        id: 'blad',
        text: 'Dane są błędne — ogólny odsetek nie może się zmienić, skoro grupy się nie zmieniły.',
        correct: false,
        why: 'Kusi, bo wydaje się, że ogólna liczba jest „sumą” grup. Ale to suma ważona: udziały grup są jej częścią. Nie ma tu żadnej sprzeczności.',
      },
    ],
    hints: [
      'Ogólny odsetek to średnia ważona odsetków grup. Które składniki tej średniej mogły się zmienić?',
      'Odsetki grup są te same, więc zostają wagi — udziały grup.',
      'Średnia ważona spada przy stałych wartościach tylko wtedy, gdy rosną wagi niższych wartości. Musiało przybyć sesji z mniej awaryjnych klas.',
    ],
    explanation: 'Spadek przy stałych odsetkach w grupach to czysty efekt składu. Przypadek i błąd danych są możliwe zawsze, ale nie są potrzebne, żeby to wyjaśnić; zmiana składu jest konieczna.',
    samples: { correct: ['sklad'], wrong: ['poprawa'] },
  },
  {
    kind: 'znajdz-blad',
    id: '2.5-z5',
    title: 'Średnia awaryjność',
    prompt: 'Analityk napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Tydzień z lekcji: ${fmtInt(SESSIONS)} sesji. Słaby sprzęt: ${pct0(SHARES_NOW[0])} sesji, awaria w ${pct0(CHANCES[0])}. Średni: ${pct0(SHARES_NOW[1])}, awaria w ${pct0(CHANCES[1])}. Mocny: ${pct0(SHARES_NOW[2])}, awaria w ${pct0(CHANCES[2])}. Awarii było ${fmtInt(CRASH_ALL)}.`,
    segments: [
      {
        id: 's1',
        text: `Średnia awaryjność klas to (${PCT.join(' + ')}) / ${fmtInt(PCT.length)} = ${pct0(simpleMean())},`,
        isError: false,
        why: 'Sam rachunek się zgadza: to średnia prosta trzech odsetków. Kłopot zaczyna się dopiero przy tym, do czego analityk jej używa.',
      },
      { id: 's2', text: `więc ${pct0(simpleMean())} wszystkich sesji kończy się awarią.`, isError: true, why: `Średnia prosta nie ma wag: liczy słaby sprzęt tak, jakby miał tyle sesji co średni. Odsetek wszystkich sesji to średnia ważona: ${fullCalc(SHARES_NOW, CHANCES)} (${pct2(NOW)}).` },
      {
        id: 's3',
        text: 'Gdy przybędzie mocnego sprzętu, ten odsetek się nie zmieni, bo żadna klasa się nie zmieniła.',
        isError: true,
        why: 'Ogólny odsetek zależy od składu. Więcej mocnego sprzętu, który ma najniższą awaryjność, obniży go, choć żadna klasa się nie zmieni. To efekt składu.',
      },
      { id: 's4', text: `Awarie na słabym sprzęcie to ${fmtInt(CRASH_NOW[0])} z ${fmtInt(CRASH_ALL)}.`, isError: false, why: `To się zgadza: ${fmtInt(SESSIONS)} × ${f2(SHARES_NOW[0])} × ${f2(CHANCES[0])} = ${fmtInt(CRASH_NOW[0])} awarii, a wszystkich jest ${fmtInt(CRASH_ALL)}.` },
    ],
    correctReasoning: `Średnia prosta z trzech odsetków to ${pct0(simpleMean())}, ale odsetek wszystkich sesji to średnia ważona udziałami: ${fullCalc(SHARES_NOW, CHANCES)}. Gdy przybędzie mocnego sprzętu, ten odsetek spadnie, choć żadna klasa się nie zmieni. Awarie na słabym sprzęcie to ${fmtInt(CRASH_NOW[0])} z ${fmtInt(CRASH_ALL)}.`,
    hints: [
      'Rachunki w tekście mogą być poprawne, a wniosek z nich — błędny. Sprawdzaj, do czego każda liczba jest używana.',
      'Jaką wagę dostaje każda klasa w średniej prostej, a jaką powinna dostać przy liczeniu odsetka wszystkich sesji? I od czego zależy ogólny odsetek?',
      `Błędne są fragmenty drugi i trzeci. Drugi bierze średnią prostą (${pct2(simpleMean())}) za odsetek wszystkich sesji, który wynosi ${pct2(NOW)}. Trzeci zapomina, że ogólny odsetek zmienia się ze składem.`,
    ],
    explanation: 'Dwa błędy z pułapek tej lekcji naraz: średnia z odsetków zamiast średniej ważonej i przekonanie, że bez zmiany w grupach ogólna liczba stoi.',
    samples: { correct: ['s2', 's3'], wrong: ['s1', 's2'] },
  },
];
