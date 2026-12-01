/**
 * Lekcja 8.B12 — zadania: (1) p Fishera ręcznie dla 6 + 6 sesji, (2) złam założenie: rzeczywisty odsetek alarmów,
 * (3) znajdź błąd w notatce, (4) kolejność kroków testu, (5) co liczy test Fishera.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, ManipulationTask, OrderTask, Task } from '../../engine/types';
import { choose } from '../../stats/prob';
import { ALPHA, GROUP_SIZES, MIN_EXPECTED, NULL_CHANCE, TASK_THRESHOLD, allSplits, allTables, chiP, effectOf, falseAlarms, fisher, lessonData, minExpected, type Data } from './model';
import { pctText, rateScene } from './scene';

// ───────────────────────────── 1: policz ręcznie ─────────────────────────────

export const T1: Data = { kBefore: 0, nBefore: 6, kAfter: 4, nAfter: 6 };
const r1 = fisher(T1);
const rows1 = allTables(T1);
const K1 = T1.kBefore + T1.kAfter;
const N1 = T1.nBefore + T1.nAfter;
const S1 = allSplits(T1);
const obs1 = rows1.find((r) => r.k === T1.kBefore)!;
const mirror1 = rows1[rows1.length - 1];
const tail1 = rows1.filter((r) => r.tail);
const tailWays1 = tail1.reduce((a, r) => a + r.ways, 0);
const middle1 = rows1.filter((r) => !r.tail);

const byHand = byHandTask({
  id: '8.B12-z1',
  title: 'p Fishera ręcznie',
  prompt: `Po ${fmtInt(T1.nBefore)} sesji testowych na każdej wersji: przed ${fmtCount(T1.kBefore, 'awaria', 'awarie', 'awarii')}, po ${fmtInt(T1.kAfter)}. Policz dwustronne p testu Fishera (cztery miejsca po przecinku).`,
  result: r1,
  answer: r1.pValue,
  digits: 4,
  tolerance: 0.001,
  solution: [
    `Sumy: ${fmtCount(K1, 'awaria', 'awarie', 'awarii')} i ${fmtInt(N1 - K1)} bez awarii; wszystkie podziały ${fmtInt(N1)} sesji na ${fmtInt(T1.nBefore)} + ${fmtInt(T1.nAfter)}: ${fmtInt(S1)}.`,
    `Tabela zaobserwowana (${fmtCount(obs1.k, 'awaria', 'awarie', 'awarii')} przed): wybór ${fmtInt(obs1.k)} z ${fmtInt(K1)} × wybór ${fmtInt(T1.nBefore - obs1.k)} z ${fmtInt(N1 - K1)} = ${fmtInt(choose(K1, obs1.k))} × ${fmtInt(choose(N1 - K1, T1.nBefore - obs1.k))} = ${fmtInt(obs1.ways)}.`,
    `Tabela lustrzana (${fmtCount(mirror1.k, 'awaria', 'awarie', 'awarii')} przed): ${fmtInt(choose(K1, mirror1.k))} × ${fmtInt(choose(N1 - K1, T1.nBefore - mirror1.k))} = ${fmtInt(mirror1.ways)}. Pozostałe (${fmtList(middle1.map((r) => fmtInt(r.k)))} awarie przed) mają ${fmtList(middle1.map((r) => fmtInt(r.ways)))} podziałów — są bardziej prawdopodobne.`,
    `p = (${tail1.map((r) => fmtInt(r.ways)).join(' + ')}) / ${fmtInt(S1)} = ${fmtInt(tailWays1)} / ${fmtInt(S1)} = ${fmtFixed(r1.pValue, 4)}.`,
  ],
  mistakes: [
    { value: fisher(T1, 'less').pValue, message: 'To tylko jedna strona: brakuje tabeli lustrzanej, tak samo mało prawdopodobnej.' },
    { value: 1 / S1, message: 'Policzony jeden podział sesji, a tabelę daje wiele podziałów — trzeba je zliczyć liczbą kombinacji.' },
    { value: chiP(T1), message: 'To krzywa chi-kwadrat bez poprawki — przybliżenie, a nie test Fishera.' },
  ],
  hints: [
    `Wszystkich podziałów ${fmtInt(N1)} sesji na ${fmtInt(T1.nBefore)} + ${fmtInt(T1.nAfter)} jest ${fmtInt(S1)}.`,
    `Podziałów dających ${fmtInt(obs1.k)} awarii w grupie przed: wybór ${fmtInt(T1.nBefore)} sesji spośród ${fmtInt(N1 - K1)} bez awarii. Tabela lustrzana jest tak samo prawdopodobna.`,
    `${fmtInt(obs1.ways)} + ${fmtInt(mirror1.ways)} = ${fmtInt(tailWays1)}; p = ${fmtInt(tailWays1)} / ${fmtInt(S1)} = ${fmtFixed(r1.pValue, 4)}.`,
  ],
  explanation: `Do ogona wchodzą tylko tabele skrajne: zaobserwowana i lustrzana, po ${fmtInt(obs1.ways)} podziałów. Różnica ${fmtInt(T1.kBefore)} do ${fmtInt(T1.kAfter)} awarii wygląda wyraźnie, a jednak p przekracza ${fmtPct(ALPHA)} — przy ${fmtInt(T1.nBefore)} sesjach na grupę to za mało, żeby rozstrzygnąć.`,
});

// ───────────────────────────── 2: złam założenie ─────────────────────────────

const rateAt = (n: number): number => falseAlarms('fisher', n, n);
const ANSWER2 = Math.min(...GROUP_SIZES.filter((n) => rateAt(n) >= TASK_THRESHOLD));
const valueOf = (v: unknown): number => (GROUP_SIZES.includes(Number(v)) ? Number(v) : GROUP_SIZES[0]);

const breakAssumption: ManipulationTask = {
  kind: 'manipulacja',
  id: '8.B12-z2',
  title: 'Złam założenie: losowa liczba awarii',
  prompt: `Fisher zakłada stałą liczbę awarii, a w telemetrii jest ona losowa. Świat bez efektu: ${fmtPct(NULL_CHANCE)} awarii w obu grupach. Znajdź najmniejszą liczbę sesji na grupę, przy której rzeczywisty odsetek fałszywych alarmów Fishera sięga co najmniej ${fmtPct(TASK_THRESHOLD)}.`,
  hints: [
    'Przy małych liczbach jest mało możliwych tabel, więc i mało możliwych wartości p.',
    `Przy ${fmtInt(GROUP_SIZES[0])} sesjach na grupę odsetek wynosi ok. ${fmtPct(rateAt(GROUP_SIZES[0]))}.`,
    `Sprawdź ${fmtInt(GROUP_SIZES[1])} sesji na grupę.`,
  ],
  explanation: `Przy ${fmtInt(GROUP_SIZES[0])} sesjach ${pctText(rateAt(GROUP_SIZES[0]))}, przy ${fmtInt(GROUP_SIZES[1])} — ${pctText(rateAt(GROUP_SIZES[1]))}. Nawet przy ${fmtInt(GROUP_SIZES[3])} sesjach Fisher alarmuje w ${pctText(rateAt(GROUP_SIZES[3]))}, nie w ${fmtPct(ALPHA)} — dlatego bywa za słaby.`,
  demo: {
    params: [{ id: 'n', label: 'sesje na grupę', kind: 'slider', default: GROUP_SIZES[0], values: GROUP_SIZES, format: (v) => fmtInt(v) }],
    intro: 'Odsetek liczony dokładnie: wszystkie pary wyników obu grup, każda ze swoją szansą — bez losowania.',
    init: (env) => ({ n: valueOf(env.params.n) }),
    view: (s: { n: number }) =>
      rateScene([{ key: 'fisher', label: 'Fisher', value: rateAt(s.n), color: rateAt(s.n) >= TASK_THRESHOLD ? 'orange' : 'blue' }], `fałszywe alarmy przy ${fmtInt(s.n)} + ${fmtInt(s.n)} sesjach (kreska: ${fmtPct(TASK_THRESHOLD)})`, 'Słupek: rzeczywisty odsetek fałszywych alarmów Fishera.', TASK_THRESHOLD),
    readouts: (s: { n: number }) => [{ label: 'rzeczywisty odsetek fałszywych alarmów Fishera', text: pctText(rateAt(s.n)), value: rateAt(s.n), strong: true }],
  },
  check: (state) => {
    const n = (state as { n: number }).n;
    const head = `Przy ${fmtInt(n)} + ${fmtInt(n)} sesjach: ${pctText(rateAt(n))} —`;
    if (rateAt(n) < TASK_THRESHOLD) return { ok: false, status: `${head} poniżej ${fmtPct(TASK_THRESHOLD)}.` };
    if (n === ANSWER2) return { ok: true, status: `${head} co najmniej ${fmtPct(TASK_THRESHOLD)} i to najmniejsza taka liczebność.` };
    return { ok: false, status: `${head} co najmniej ${fmtPct(TASK_THRESHOLD)}, ale mniejsza liczebność też to daje.` };
  },
  samples: { correct: { n: ANSWER2 }, wrong: { n: GROUP_SIZES.find((n) => n !== ANSWER2)! } },
};

// ───────────────────────────── 3: znajdź błąd ─────────────────────────────

const D = lessonData();
const E = effectOf(D);
const ciText = `od ${fmtSigned(100 * E.lower, 0)} do ${fmtSigned(100 * E.upper, 0)} punktów procentowych`;

const findError = findErrorTask({
  id: '8.B12-z3',
  context: `Notatka analityka po sesjach testowych nowej fizyki w Tunelu (${fmtInt(D.nBefore)} + ${fmtInt(D.nAfter)} sesji).`,
  segments: [
    { text: `${fmtInt(D.nBefore)} + ${fmtInt(D.nAfter)} sesji testowych, ${fmtInt(D.kBefore)} i ${fmtInt(D.kAfter)} awarii; najmniejsza liczebność oczekiwana ${fmtFixed(minExpected(D), 1)} — liczę Fishera.`, isError: false, why: `Dobrze: przy liczebnościach oczekiwanych poniżej ${fmtInt(MIN_EXPECTED)} krzywa chi-kwadrat zawodzi, a Fisher liczy dokładnie.` },
    { text: `Fisher p = ${fmtP(fisher(D).pValue)}, więc nowa fizyka nie zwiększa awarii.`, isError: true, why: `Brak dowodu to nie dowód braku: przedział różnicy sięga ${ciText}, więc wzrost jest całkiem możliwy.` },
    { text: `Ale jednostronnie wychodzi ${fmtP(fisher(D, 'less').pValue)} — piszę jednostronnie.`, isError: true, why: 'Stronę wybiera się przed danymi; wybór po obejrzeniu tabeli podwaja fałszywe alarmy.' },
    { text: `W raporcie podaję też ryzyko względne ${fmtFixed(E.rr, 1)} z szerokim przedziałem.`, isError: false, why: 'Dobrze: wielkość efektu z niepewnością mówi więcej niż samo p.' },
  ],
  correctReasoning: `Fisher p = ${fmtP(fisher(D).pValue)} dwustronnie, ze stroną ustaloną przed danymi: dane sugerują wzrost awarii, ale go nie rozstrzygają; różnica ${ciText}. Potrzeba więcej sesji testowych.`,
  hints: [`Co znaczy p większe niż ${fmtPct(ALPHA)}?`, 'Kiedy wybiera się stronę testu?', 'Popraw dwa zdania: wniosek z p i wybór strony.'],
  explanation: '„Nieistotne” nie znaczy „brak efektu”, a strona dobrana do danych nie jest testem jednostronnym — to dwa najczęstsze błędy w raportach z małych prób.',
});

// ───────────────────────────── 4: kolejność ─────────────────────────────

const order: OrderTask = {
  kind: 'kolejnosc',
  id: '8.B12-z4',
  title: 'Kroki testu Fishera',
  prompt: 'Ułóż kroki testu Fishera w kolejności.',
  items: [
    { id: 'a', text: 'Zapisz tabelę 2 × 2 z liczbami sesji (awaria / bez awarii, przed / po).', why: 'Bez tabeli nie ma czego testować.' },
    { id: 'b', text: 'Ustal sumy wierszy i kolumn.', why: 'Sumy wyznaczają, które tabele są możliwe w świecie bez efektu.' },
    { id: 'c', text: 'Wypisz wszystkie tabele o tych sumach.', why: 'Jedna liczba (awarie w grupie przed) wyznacza tabelę — przeglądamy jej możliwe wartości.' },
    { id: 'd', text: 'Policz szansę każdej tabeli z liczby kombinacji.', why: 'Szansa = podziały dające tabelę / wszystkie podziały.' },
    { id: 'e', text: 'Zsumuj szanse tabel nie bardziej prawdopodobnych niż zaobserwowana.', why: 'Ta suma to wartość p.' },
    { id: 'f', text: 'Podaj różnicę odsetków z przedziałem.', why: 'Wielkość efektu na końcu, obok p.' },
  ],
  hints: ['Bez sum nie wiadomo, które tabele są możliwe.', 'Szanse liczysz przed sumowaniem.', 'Wielkość efektu idzie na koniec, obok p.'],
  explanation: 'Tabela → sumy → wszystkie tabele → szanse → ogon (p) → wielkość efektu.',
  samples: { correct: ['a', 'b', 'c', 'd', 'e', 'f'], wrong: ['a', 'c', 'b', 'd', 'e', 'f'] },
};

// ───────────────────────────── 5: wybór ─────────────────────────────

const obsProb = allTables(D).find((r) => r.k === D.kBefore)!.prob;
const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.B12-z5',
  title: 'Co liczy test Fishera?',
  prompt: 'Co dokładnie liczy test Fishera?',
  options: [
    { id: 'a', text: 'Odsetek wszystkich podziałów sesji na grupy (przy tej samej liczbie awarii), które dają tabelę co najmniej tak nietypową jak zaobserwowana.', correct: true, why: 'Tak: to test permutacyjny z tasowaniem etykiet, policzony bez losowania.' },
    { id: 'b', text: 'Szansę, że build nic nie zmienił.', correct: false, why: 'Kusi, bo tak brzmi zdroworozsądkowe pytanie. Ale wartość p liczy się w świecie, w którym zmiany nie ma — nie mówi, jak prawdopodobny jest ten świat.' },
    { id: 'c', text: 'Wartość krzywej chi-kwadrat poprawionej dla małych liczb.', correct: false, why: 'Kusi, bo Fishera stosuje się tam, gdzie chi-kwadrat zawodzi. Ale nie ma tu żadnej krzywej — są tylko zliczone podziały sesji.' },
    { id: 'd', text: 'Szansę zaobserwowanej tabeli.', correct: false, why: `Kusi, bo to pierwsza liczba w rachunku. Ale ${fmtFixed(obsProb, 3)} to tylko jeden słupek; p dodaje wszystkie słupki ogona.` },
  ],
  hints: ['Skąd się biorą słupki w dolnym pasie?', 'Co robiło tasowanie etykiet w lekcji o teście permutacyjnym?', 'Wartość p to suma słupków ogona.'],
  explanation: 'Fisher przegląda wszystkie podziały sesji na grupy o tych samych sumach i liczy, jaka ich część daje tabelę nie bardziej prawdopodobną niż zaobserwowana.',
  samples: { correct: ['a'], wrong: ['d'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [order, choice];
export const TASK_ORDER = ['8.B12-z1', '8.B12-z2', '8.B12-z3', '8.B12-z4', '8.B12-z5'];
