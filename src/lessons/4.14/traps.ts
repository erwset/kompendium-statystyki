/**
 * Lekcja 4.14 — pułapki. Pokazy: macierz z symulacji obok rachunku dokładnego (kamera płaska, bez rzędu stref).
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { ARENA, DIGITS, HOL, KEY_BITS, KEY_SMALL, N, PCT_DIGITS, TARAS, TRIALS, exactMatrix, factorial, maxDeviation, nameOf, pathCount, tieChance } from './model';
import { type MatrixState, deviationReadouts, flatScene, matrixState } from './sandbox';
import { cellClass } from './scene';

const f4 = (v: number): string => fmtFixed(v, DIGITS);
const pct = (v: number): string => fmtPct(v, PCT_DIGITS);
const NAIVE = exactMatrix('naive', N), COMP = exactMatrix('comparator', N), COMP3 = exactMatrix('comparator', 3), KEYS = exactMatrix('keyk', N, KEY_SMALL);
const first = (m: readonly number[], e: number, n = N): number => m[e * n];
const namesWhere = (cls: 'nad' | 'pod'): string[] => Array.from({ length: N }, (_, e) => e).filter((e) => cellClass(first(KEYS, e), N) === cls).map(nameOf);
const KEYS_UP = namesWhere('nad').length, KEYS_DOWN = namesWhere('pod').length;
const countWord = (n: number, one: string, few: string, many: string): string => `${fmtInt(n)} ${plural(n, one, few, many)}`;

const naiveDemo: Demo<MatrixState> = {
  params: [{ id: 'naiwne', label: 'tasowanie naiwne', help: 'wyłączone — Fisher–Yates', kind: 'toggle', default: false }],
  init: (env) => matrixState(env, env.params.naiwne === true ? 'naive' : 'fy', N, KEY_SMALL, TRIALS),
  view: (s) => flatScene(s, s.method === 'naive' ? 'Tasowanie naiwne: ukośny pas pomarańczowych komórek.' : 'Fisher–Yates: wszystkie komórki przy 1/6.'),
  readouts: (s) => deviationReadouts(s),
};

const comparatorDemo: Demo<MatrixState> = {
  params: [{ id: 'trzy', label: 'tylko 3 strefy', kind: 'toggle', default: false }],
  init: (env) => matrixState(env, 'comparator', env.params.trzy === true ? 3 : N, KEY_SMALL, TRIALS),
  view: (s) => flatScene(s, 'Sortowanie przez scalanie z losową odpowiedzią zamiast porównania.'),
  readouts: (s) => [
    { label: `${nameOf(HOL)} na miejscu 1 (dokładnie)`, text: f4(first(s.exact, HOL, s.n)), value: first(s.exact, HOL, s.n), strong: true, tag: 'obciazenie' },
    ...deviationReadouts(s),
  ],
};

const keyDemo: Demo<MatrixState> = {
  params: [
    { id: 'k', label: 'zakres klucza k (klucz od 0 do k − 1)', kind: 'slider', default: KEY_SMALL, min: 2, max: 1000, step: 1, scale: 'log', values: [2, 3, 5, 10, 20, 50, 100, 200, 500, 1000], format: (v) => fmtInt(v) },
    { id: 'pelny', label: `klucz ${KEY_BITS}-bitowy`, kind: 'toggle', default: false },
  ],
  init: (env) => matrixState(env, env.params.pelny === true ? 'key32' : 'keyk', N, Number(env.params.k), TRIALS),
  view: (s) => flatScene(s, s.method === 'key32' ? `Klucz ${KEY_BITS}-bitowy: remisów praktycznie nie ma.` : `Klucz od 0 do ${fmtInt(s.k - 1)}; przy remisie zostaje kolejność z listy.`),
  readouts: (s) => [
    { label: `${nameOf(HOL)} na miejscu 1 (dokładnie)`, text: f4(first(s.exact, HOL)), value: first(s.exact, HOL), strong: true },
    { label: `${nameOf(ARENA)} na miejscu 1 (dokładnie)`, text: f4(first(s.exact, ARENA)), value: first(s.exact, ARENA) },
    { label: 'szansa, że jakieś dwa klucze są równe', text: s.method === 'key32' ? 'praktycznie 0' : pct(tieChance(N, s.k)), ...(s.method === 'key32' ? {} : { value: tieChance(N, s.k) }) },
    ...deviationReadouts(s),
  ],
};

export const traps: Trap[] = [
  {
    id: 'losowe-miejsce', title: 'Każda strefa trafiła w losowe miejsce',
    claim: '„W pętli każda pozycja jest zamieniana z losową — bardziej losowo się nie da.”',
    body: `Liczy się nie to, czy każdy krok jest losowy, tylko czy wszystkie ${fmtInt(factorial(N))} ułożeń są równie prawdopodobne. Tasowanie naiwne ma ${fmtInt(pathCount('naive', N)!)} równie prawdopodobnych ścieżek, a ${fmtInt(pathCount('naive', N)!)} / ${fmtInt(factorial(N))} = ${fmtNum(pathCount('naive', N)! / factorial(N), 1)} — ułożenia nie mogą dostać po tyle samo ścieżek. Skutek: ${nameOf(1)} jest na miejscu 1 w ${pct(first(NAIVE, 1))} przebiegów zamiast ${pct(1 / N)}. Tasowanie tasuje też etykiety w [[test permutacyjny|teście permutacyjnym]] (lekcja 7.1) — tam taki błąd psuje wynik testu.`,
    watch: `Włącz „tasowanie naiwne”: równa niebieska macierz zamienia się w ukośny pas pomarańczowych komórek, a największe odchylenie (dokładnie) rośnie z ${f4(maxDeviation(exactMatrix('fy', N), N))} do ${f4(maxDeviation(NAIVE, N))}.`,
    demo: naiveDemo,
    fix: { lessonId: '2.8', text: 'Liczenie możliwości' },
  },
  {
    id: 'losowe-porownanie', title: 'Sortowanie z losowym porównaniem',
    claim: '„Daję sortowaniu porównanie, które odpowiada losowo, i sortowanie samo pomiesza.”',
    body: `Wynik zależy od algorytmu sortowania. Przy sortowaniu przez scalanie lista dzieli się na połowy (${nameOf(0)}, ${nameOf(1)}, ${nameOf(2)} oraz ${nameOf(3)}, ${nameOf(4)}, ${nameOf(5)}), a na miejsce 1 trafia pierwszy element jednej z posortowanych połówek — o wszystkim decydują losowe odpowiedzi pół na pół, a nie liczba ułożeń. Wychodzi: ${nameOf(HOL)} i ${nameOf(TARAS)} są pierwsze w ${pct(first(COMP, HOL))} przebiegów, pozostałe strefy w ${pct(first(COMP, 1))}. Inna przeglądarka sortuje inaczej, więc ma inne obciążenie. To ten sam problem co z liczbą z zakresu: ścieżki nie rozkładają się po równo na wyniki.`,
    watch: `Patrz na kolumnę 1: ${nameOf(HOL)} i ${nameOf(TARAS)} po ${f4(first(COMP, HOL))}, reszta po ${f4(first(COMP, 1))}. Włącz „tylko 3 strefy”: ${nameOf(HOL)} jest pierwszy w ${pct(first(COMP3, HOL, 3))} przebiegów, a nie w 1/3.`,
    demo: comparatorDemo,
    fix: { lessonId: '4.13', text: 'Liczba z zakresu bez obciążenia' },
  },
  {
    id: 'maly-klucz', title: 'Losowy klucz z małego zakresu',
    claim: `„Daję każdej strefie losową cyfrę od 0 do ${fmtInt(KEY_SMALL - 1)} i sortuję — to wystarczy.”`,
    body: `Przy remisie sortowanie zostawia kolejność z listy, więc strefy z początku listy częściej wygrywają: z kluczem od 0 do ${fmtInt(KEY_SMALL - 1)} ${nameOf(HOL)} jest pierwszy w ${pct(first(KEYS, HOL))} przebiegów, ${nameOf(ARENA)} w ${pct(first(KEYS, ARENA))}. Remis to [[kolizja]] kluczy, a przy ${fmtInt(N)} strefach i ${fmtInt(KEY_SMALL)} wartościach jakaś kolizja zdarza się w ${pct(tieChance(N, KEY_SMALL))} przebiegów (paradoks urodzin). Klucz ${KEY_BITS}-bitowy ma ich tak mało, że obciążenia nie da się zmierzyć.`,
    watch: `Przy k = ${fmtInt(KEY_SMALL)} w kolumnie 1 (rachunek dokładny) ${countWord(KEYS_UP, 'górny wiersz jest pomarańczowy', 'górne wiersze są pomarańczowe', 'górnych wierszy jest pomarańczowych')} (${fmtList(namesWhere('nad'))}), a ${countWord(KEYS_DOWN, 'dolny bladopomarańczowy', 'dolne bladopomarańczowe', 'dolnych bladopomarańczowych')} (${fmtList(namesWhere('pod'))}). Przesuń k do 1 000: prawie równo. Włącz klucz ${KEY_BITS}-bitowy: równo.`,
    demo: keyDemo,
    fix: { lessonId: '2.15', text: 'Kolizje i paradoks urodzin' },
  },
];
