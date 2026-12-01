/**
 * Lekcja 2.8 — cztery zadania ze specyfikacji:
 *   1 liczbowe (8 sesji na 4 i 4), 2 liczbowe (trasy przez strefy), 3 manipulacja (trójkąt Pascala), 4 dobierz metodę.
 * Klucze i pomyłki liczone tymi samymi funkcjami co lekcja (silnia, wybory po kolei, „n po k” na BigInt).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, verbFor } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, LabelItem, LiveFormula, Readout, Task } from '../../engine/types';
import { CHECKS_EXP, Z1, Z2_ZONES, Z3, Z4_GROUPS, argMaxAll, factorial, falling, fallingFactors, fmtBig, fmtCountShort, fmtSci, nChooseK, pascalRow, pow10, splitsBig } from './model';
import { binBox, binWalls, bottomLabel, frameFor, pascalGeo, pascalNumbers, pegItems, scene, titleLabel } from './scene';

const mul = (xs: readonly number[]): string => xs.map(fmtInt).join(' × ');
const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

// ───────────────────────────── zadanie 1 ─────────────────────────────

const Z1_ORDERED = falling(Z1.n, Z1.k);
const Z1_IN = factorial(Z1.k);
const Z1_ANSWER = nChooseK(Z1.n, Z1.k);

// ───────────────────────────── zadanie 2 ─────────────────────────────

const Z2_N = Z2_ZONES.length;
const Z2_ANSWER = factorial(Z2_N);

// ───────────────────────────── zadanie 3 ─────────────────────────────

/** Największa liczba w rzędzie r trójkąta (koszyk środkowy). */
const biggest = (r: number): number => Math.max(...pascalRow(r));
const Z3_ROWS = Array.from({ length: Z3.max - Z3.min + 1 }, (_, i) => Z3.min + i);
/** Najmniejsza liczba rzędów, przy której największy koszyk ma ponad Z3.limit dróg. */
export const Z3_ANSWER = Z3_ROWS.find((r) => biggest(r) > Z3.limit)!;
const Z3_PREV = Z3_ANSWER - 1;
const Z3_HALF = Math.floor(Z3_ANSWER / 2);
const Z3_LEFT = nChooseK(Z3_PREV, Z3_HALF - 1);
const Z3_RIGHT = nChooseK(Z3_PREV, Z3_HALF);

interface Z3State {
  rows: number;
}

const FZ = frameFor(SCENE_AREA.zadania);
const Z3_DEPTH = 18;

const z3Demo: Demo<Z3State> = {
  params: [{ id: 'rows', label: 'Liczba rzędów kołków', kind: 'slider', default: Z3.min + 5, min: Z3.min, max: Z3.max, step: 1, format: fmtInt }],
  intro: 'Suwak zmienia liczbę rzędów kołków. Liczby pod koszykami mówią, iloma drogami kulka do nich wpada.',
  init: (env) => ({ rows: Math.round(num(env.params.rows, Z3.min + 5)) }),
  view(s) {
    const g = pascalGeo(FZ.area, s.rows, { top: 46, bottom: 70 });
    const row = pascalRow(s.rows);
    const tops = argMaxAll(row);
    const labels: LabelItem[] = [
      titleLabel(FZ, `${fmtCount(s.rows, 'rząd', 'rzędy', 'rzędów')} kołków`),
      ...pascalNumbers(FZ, g, Z3_DEPTH, tops[0], pascalRow).map((l) => (tops.some((j) => l.key === `b-${j}`) ? { ...l, color: 'orange' as const, tags: ['koszyk-k'] } : l)),
      bottomLabel(FZ, `największy koszyk: ${fmtInt(row[tops[0]])}`, { tags: ['koszyk-k'] }),
    ];
    return scene(FZ, {
      pegs: pegItems(FZ, g),
      paths: binWalls(FZ, g, Z3_DEPTH),
      frames: tops.map((j, i) => binBox(FZ, g, Z3_DEPTH, j, `ramka-${i}`)),
      labels,
      caption: 'Liczba przy kołku = suma dwóch liczb nad nim. Największy koszyk w ramce.',
    });
  },
  readouts(s): Readout[] {
    const b = biggest(s.rows);
    return [{ label: 'największy koszyk', text: fmtCount(b, 'droga', 'drogi', 'dróg'), value: b, tag: 'koszyk-k', strong: true }];
  },
  formulas(s): LiveFormula[] {
    if (s.rows < 2) return [];
    const row = pascalRow(s.rows);
    const j = argMaxAll(row)[0];
    const above = pascalRow(s.rows - 1);
    return [
      {
        result: { label: 'drogi do największego koszyka', value: row[j], text: fmtInt(row[j]), tag: 'koszyk-k' },
        expr: [{ label: 'liczba nad nim z lewej', value: above[j - 1], text: fmtInt(above[j - 1]) }, '+', { label: 'liczba nad nim z prawej', value: above[j], text: fmtInt(above[j]) }],
      },
    ];
  },
};

// ───────────────────────────── zadanie 4 ─────────────────────────────

/** Czas sprawdzenia wszystkich przydziałów g + g (s) przy 10^CHECKS_EXP sprawdzeń na sekundę. */
const Z4_SECONDS = (g: number): number => Number(splitsBig(g)) / 10 ** CHECKS_EXP;
const z4Count = (g: number): string => fmtCountShort(splitsBig(g));
const [G_SMALL, G_MID, G_BIG, G_DAYS] = Z4_GROUPS;

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '2.8-z1',
    title: `${fmtInt(Z1.n)} sesji na ${fmtInt(Z1.k)} i ${fmtInt(Z1.n - Z1.k)}`,
    prompt: `W Arenie masz ${fmtInt(Z1.n)} sesji. Test permutacyjny przydziela im etykiety: ${fmtInt(Z1.k)} sesje dostają „przed”, ${fmtInt(Z1.n - Z1.k)} — „po”.\n\n**Na ile sposobów można podzielić te ${fmtInt(Z1.n)} sesji na ${fmtInt(Z1.k)} „przed” i ${fmtInt(Z1.n - Z1.k)} „po”?**`,
    answer: Z1_ANSWER,
    tolerance: 0,
    answerText: fmtInt(Z1_ANSWER),
    mistakes: [
      { value: Z1_ORDERED, message: 'To liczba wyborów po kolei: ten sam zbiór sesji „po” policzony raz dla każdej kolejności wskazania. Przydział nie pamięta kolejności.' },
      { value: 2 ** Z1.n, message: 'To wszystkie podziały na dwie grupy dowolnej wielkości (każda sesja ma dwie możliwe etykiety). Tu grupy muszą mieć dokładnie zadane liczebności.' },
      { value: Z1_ANSWER / 2, message: 'Podzieliłeś jeszcze przez dwa, jakby zamiana „przed” z „po” dawała ten sam przydział. Etykiety się różnią, więc to dwa różne przydziały.' },
    ],
    solution: [
      `wybory po kolei = ${mul(fallingFactors(Z1.n, Z1.k))} = ${fmtInt(Z1_ORDERED)}`,
      `przestawienia w grupie „po” = ${mul(fallingFactors(Z1.k, Z1.k))} = ${fmtInt(Z1_IN)}`,
      `liczba przydziałów = wybory po kolei / przestawienia w grupie = ${fmtInt(Z1_ORDERED)} / ${fmtInt(Z1_IN)} = ${fmtInt(Z1_ANSWER)}`,
    ],
    hints: [
      'Wystarczy wybrać, które sesje będą „po” — reszta automatycznie dostaje „przed”. Zacznij od wyboru po kolei, a potem zapytaj, czy kolejność wskazania zmienia przydział.',
      `Po kolei: ${mul(fallingFactors(Z1.n, Z1.k))} = ${fmtInt(Z1_ORDERED)}. Ile razy w tej liczbie siedzi ten sam zbiór ${fmtInt(Z1.k)} sesji?`,
      `wybory po kolei = ${mul(fallingFactors(Z1.n, Z1.k))} = ${fmtInt(Z1_ORDERED)}; każdy zbiór ${fmtInt(Z1.k)} sesji da się wskazać na ${mul(fallingFactors(Z1.k, Z1.k))} = ${fmtCount(Z1_IN, 'sposób', 'sposoby', 'sposobów')}; liczba przydziałów = ${fmtInt(Z1_ORDERED)} / ${fmtInt(Z1_IN)} = ${fmtInt(Z1_ANSWER)}.`,
    ],
    explanation: `To „${fmtInt(Z1.n)} po ${fmtInt(Z1.k)}” = ${fmtInt(Z1_ANSWER)}: tyle przydziałów sprawdza dokładny test permutacyjny przy ${fmtInt(Z1.k)} + ${fmtInt(Z1.n - Z1.k)} sesjach. To samo daje rząd ${fmtInt(Z1.n)} trójkąta Pascala: środkowa liczba w ${fmtList(pascalRow(Z1.n).map(fmtInt))}.`,
    samples: { correct: String(Z1_ANSWER), wrong: String(Z1_ORDERED) },
  },
  {
    kind: 'liczbowe',
    id: '2.8-z2',
    title: 'Trasy przez strefy',
    prompt: `Awatar ma zwiedzić ${fmtInt(Z2_N)} stref Stacji — ${fmtList(Z2_ZONES)} (bez Tunelu) — każdą dokładnie raz, w dowolnej kolejności.\n\n**Ile jest różnych tras?** Trasa to kolejność odwiedzin stref.`,
    answer: Z2_ANSWER,
    tolerance: 0,
    answerText: fmtInt(Z2_ANSWER),
    mistakes: [
      { value: Z2_N * Z2_N, message: 'Pomnożyłeś liczbę stref przez siebie. Ale po pierwszej strefie zostaje mniej kandydatów na drugą — każda strefa jest odwiedzana tylko raz.' },
      { value: Z2_N, message: 'To liczba stref, a nie tras. Każda strefa może być pierwsza, a potem trzeba jeszcze ustawić pozostałe.' },
      { value: Z2_N ** Z2_N, message: 'To liczba tras, w których strefy mogą się powtarzać (na każde miejsce wszystkie strefy). Tu każda strefa jest dokładnie raz.' },
      { value: (Z2_N * (Z2_N + 1)) / 2, message: 'Dodałeś liczby kandydatów zamiast je mnożyć. Każdy wybór na pierwsze miejsce otwiera osobną gałąź z tyloma samymi możliwościami dalej — dlatego się mnoży.' },
    ],
    solution: [`trasy = ustawienia ${fmtInt(Z2_N)} stref = ${mul(fallingFactors(Z2_N, Z2_N))} = ${fmtInt(Z2_ANSWER)}`],
    hints: [
      'Tu kolejność ma znaczenie: Hol → Arena to inna trasa niż Arena → Hol.',
      `Na pierwszą strefę ${fmtInt(Z2_N)} możliwości, na drugą ${verbFor(Z2_N - 1, 'zostaje', 'zostają', 'zostaje')} ${fmtInt(Z2_N - 1)}, na trzecią ${fmtInt(Z2_N - 2)}…`,
      `${mul(fallingFactors(Z2_N, Z2_N))} = ${fmtInt(Z2_ANSWER)}.`,
    ],
    explanation: `Trasa to ustawienie stref w kolejce, więc liczba tras to silnia: ${fmtInt(Z2_N)} silnia = ${mul(fallingFactors(Z2_N, Z2_N))} = ${fmtInt(Z2_ANSWER)}. Gdyby doszedł Tunel, byłoby ich już ${fmtInt(factorial(Z2_N + 1))}.`,
    samples: { correct: String(Z2_ANSWER), wrong: String(Z2_N * Z2_N) },
  },
  {
    kind: 'manipulacja',
    id: '2.8-z3',
    title: `Ponad ${fmtInt(Z3.limit)} dróg`,
    prompt: `Kulka spada przez rzędy kołków jak w kroku z trójkątem Pascala.\n\n**Ustaw najmniejszą liczbę rzędów, przy której do największego koszyka prowadzi ponad ${fmtInt(Z3.limit)} dróg.**`,
    demo: z3Demo,
    hints: [
      'Liczba pod koszykiem to suma dwóch liczb nad nim. Dodawaj rząd po rzędzie i patrz na największą liczbę.',
      `Rząd ${fmtInt(Z3_PREV)} ma największą liczbę ${fmtInt(biggest(Z3_PREV))}. Wystarczy jeszcze jeden rząd?`,
      `W rzędzie ${fmtInt(Z3_PREV)} środkowe liczby to ${fmtInt(Z3_LEFT)} i ${fmtInt(Z3_RIGHT)}. Rząd ${fmtInt(Z3_ANSWER)}: ${fmtInt(Z3_LEFT)} + ${fmtInt(Z3_RIGHT)} = ${fmtInt(Z3_LEFT + Z3_RIGHT)}, ponad ${fmtInt(Z3.limit)}. Przy ${fmtInt(Z3_PREV)} rzędach było ${fmtInt(biggest(Z3_PREV))}, za mało. Odpowiedź: ${fmtInt(Z3_ANSWER)}.`,
    ],
    explanation: `Największy koszyk rośnie szybko: przy ${fmtCountCase(Z3_PREV, 'rzędzie', 'rzędach')} ${fmtInt(biggest(Z3_PREV))}, przy ${fmtInt(Z3_ANSWER)} już ${fmtInt(biggest(Z3_ANSWER))}, przy ${fmtInt(Z3.max)} — ${fmtInt(biggest(Z3.max))}. To liczby „n po połowę n”: tyle jest przydziałów przy grupach po równo.`,
    check(state) {
      const s = state as Z3State;
      const b = biggest(s.rows);
      const head = `Przy ${fmtCountCase(s.rows, 'rzędzie', 'rzędach')} największy koszyk: **${fmtCount(b, 'droga', 'drogi', 'dróg')}**`;
      if (b <= Z3.limit) return { ok: false, status: `${head} — nie więcej niż ${fmtInt(Z3.limit)}. Dodaj rzędy.` };
      if (biggest(s.rows - 1) > Z3.limit) return { ok: false, status: `${head} — ponad ${fmtInt(Z3.limit)}, ale przy mniejszej liczbie rzędów też już jest ponad ${fmtInt(Z3.limit)}. Szukaj niżej.` };
      return { ok: true, status: `${head} — ponad ${fmtInt(Z3.limit)}, a rząd wcześniej było jeszcze ${fmtInt(biggest(s.rows - 1))}. To najmniejsza taka liczba rzędów.` };
    },
    samples: { correct: { rows: Z3_ANSWER }, wrong: { rows: Z3_PREV } },
  },
  {
    kind: 'dobierz-metode',
    id: '2.8-z4',
    title: 'Wypisać czy losować',
    prompt: `Test permutacyjny może sprawdzić wszystkie przydziały etykiet (test dokładny) albo losową próbkę kilku tysięcy. Przyjmij, że komputer sprawdza ok. ${pow10(CHECKS_EXP)} przydziałów na sekundę. **Dobierz metodę do każdego porównania.**`,
    options: [
      { id: 'wypisz', label: 'wypisz wszystkie przydziały (test dokładny)' },
      { id: 'losuj', label: 'losuj przydziały' },
    ],
    scenarios: [
      {
        id: 'male',
        text: `${fmtInt(G_SMALL)} sesje przed wdrożeniem i ${fmtInt(G_SMALL)} po.`,
        correct: 'wypisz',
        why: `Przydziałów jest ${z4Count(G_SMALL)} — można sprawdzić każdy, a wynik jest dokładny, bez szumu losowania.`,
      },
      {
        id: 'srednie',
        text: `${fmtInt(G_MID)} sesji przed i ${fmtInt(G_MID)} po.`,
        correct: 'wypisz',
        why: `Przydziałów jest ${z4Count(G_MID)}. Brzmi dużo, ale przy ${pow10(CHECKS_EXP)} na sekundę to ok. ${fmtFixed(Z4_SECONDS(G_MID), 1)} s — komputer wypisze wszystkie.`,
      },
      {
        id: 'duze',
        text: `${fmtInt(G_BIG)} sesji przed i ${fmtInt(G_BIG)} po.`,
        correct: 'losuj',
        why: `Przydziałów jest ok. ${fmtSci(splitsBig(G_BIG), 1)} — nawet przy miliardzie na sekundę trwałoby to miliony lat. Kilka tysięcy losowych przydziałów wystarcza.`,
      },
      {
        id: 'dni',
        text: `${fmtInt(G_DAYS)} dni przed wdrożeniem i ${fmtInt(G_DAYS)} dni po (jedna liczba na dzień).`,
        correct: 'losuj',
        why: `Przydziałów jest ok. ${fmtSci(splitsBig(G_DAYS), 1)} — liczba z ponad stu cyframi. Tylko losowanie.`,
      },
    ],
    hints: [
      'Policz dla każdego porównania liczbę przydziałów: przy g sesjach w każdej grupie to „(2 × g) po g”. Porównaj ją z tym, ile komputer sprawdzi w rozsądnym czasie.',
      `Przy ${fmtInt(G_SMALL)} + ${fmtInt(G_SMALL)} to ${z4Count(G_SMALL)}. Każde kilka sesji więcej mnoży tę liczbę wielokrotnie.`,
      `${fmtInt(G_SMALL)} + ${fmtInt(G_SMALL)}: ${z4Count(G_SMALL)} → wypisz. ${fmtInt(G_MID)} + ${fmtInt(G_MID)}: ${fmtBig(splitsBig(G_MID))} / ${pow10(CHECKS_EXP)} na sekundę ≈ ${fmtFixed(Z4_SECONDS(G_MID), 1)} s → wypisz. ${fmtInt(G_BIG)} + ${fmtInt(G_BIG)}: ok. ${fmtSci(splitsBig(G_BIG), 1)} → losuj. ${fmtInt(G_DAYS)} + ${fmtInt(G_DAYS)}: ok. ${fmtSci(splitsBig(G_DAYS), 1)} → losuj.`,
    ],
    explanation: 'Granica nie leży „przy kilkunastu sesjach”, tylko tam, gdzie liczba przydziałów przerasta możliwości komputera. Do kilku milionów przydziałów test dokładny jest wygodniejszy: daje wynik bez szumu losowania. Dalej zostaje losowanie, a jego szum zmniejsza się, gdy losujemy więcej przydziałów.',
    samples: { correct: { male: 'wypisz', srednie: 'wypisz', duze: 'losuj', dni: 'losuj' }, wrong: { male: 'losuj', srednie: 'losuj', duze: 'losuj', dni: 'losuj' } },
  },
];
