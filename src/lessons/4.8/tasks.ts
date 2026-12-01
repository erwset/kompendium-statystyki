/**
 * Lekcja 4.8 — zadania: liczbowe (ile kroków do wymieszania), predykcja na scenie (ta sama zmiana na innych stanach),
 * wybór wielokrotny (co naprawia start botów) i kolejność (jeden krok xorshift32).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { ChoiceTask, Demo, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import {
  ARENA_P, AV_ALL, BOTS, D_FIVE, MIX_K, PAIRS, SHIFTS, STATS_FIVE, STATS_SPLIT, WORD, avTrace, stepNo,
} from './model';
import { diagramScene } from './scene';

const n = fmtInt;
const f2 = (v: number): string => fmtFixed(v, 2);

// ───────────────────────────── z1: ile kroków ─────────────────────────────

const LAMP_DEMO = 31;
const demoLamp: Demo<{ lamp: number }> = {
  params: [{ id: 'lamp', label: 'Która lampka ziarna się różni', kind: 'slider', default: LAMP_DEMO, min: 0, max: WORD - 1, step: 1, format: (v) => n(v) }],
  init: (env) => ({ lamp: Math.min(WORD - 1, Math.max(0, Math.round(Number(env.params.lamp ?? LAMP_DEMO)))) }),
  view: (s) => diagramScene({ mode: 'states', a: avTrace(s.lamp) }, AV_ALL.counts[0].length, `Diagram lawiny dla zmienionej lampki ${n(s.lamp)}: kolejne kroki xorshift32 i liczba różnych lampek.`),
  intro: 'Suwak zmienia lampkę, którą różnią się dwa ziarna. Zadanie dotyczy średniej po wszystkich lampkach, nie jednego przykładu.',
};
const firstAtLeast = (counts: number[], v: number): number => counts.findIndex((c) => c >= v);
/** Próg zadania: 40% lampek słowa (inny niż w kroku 5, żeby trzeba było przeliczyć). */
export const Z1_SHARE = 0.4;
export const Z1_LAMPS = Z1_SHARE * WORD;
export const Z1_K = firstAtLeast(AV_ALL.mean, Z1_LAMPS);
const K_LAMP31 = firstAtLeast(AV_ALL.counts[LAMP_DEMO], Z1_LAMPS);
const mAt = (k: number): string => f2(AV_ALL.mean[k]);
const kroki = (k: number): string => fmtCount(k, 'krok', 'kroki', 'kroków');
const pctText = fmtPct(Z1_SHARE);

const z1: NumericTask = {
  kind: 'liczbowe', id: '4.8-z1', title: 'Ile kroków do wystarczającego wymieszania',
  prompt: `Mieszanie uznajemy za wystarczające, gdy po zmianie jednej lampki stanu średnio co najmniej ${pctText} lampek słowa się różni. Po ilu krokach xorshift32 to następuje? Słowo ma ${fmtCount(WORD, 'lampkę', 'lampki', 'lampek')}, a średnie po kolejnych krokach podaje krok ${n(stepNo('mieszanie'))}. Na scenie widać diagram lawiny dla jednej zmienionej lampki; suwak „Która lampka ziarna się różni” pokazuje inne. Podaj liczbę kroków.`,
  answer: Z1_K, tolerance: 0.5, unit: plural(Z1_K, 'krok', 'kroki', 'kroków'), answerText: kroki(Z1_K),
  mistakes: [
    { value: K_LAMP31, tolerance: 0.4, message: `To jeden przykład z diagramu: lampka ${n(LAMP_DEMO)} dochodzi do progu dopiero po ${kroki(K_LAMP31)}. Liczy się średnia po wszystkich lampkach.` },
    { value: MIX_K, tolerance: 0.4, message: `Tyle kroków potrzeba, by średnia zbliżyła się do połowy słowa (krok ${n(stepNo('mieszanie'))}). Tu próg to ${pctText} z ${fmtCountCase(WORD, 'lampki', 'lampek')}.` },
    { value: Math.ceil(Z1_LAMPS), tolerance: 0.4, message: 'To liczba lampek, a pytanie dotyczy kroków.' },
  ],
  hints: [
    `Zamień ${pctText} na liczbę lampek z ${n(WORD)} i porównuj ze średnią po wszystkich lampkach, nie z jednym przykładem.`,
    `${pctText} z ${fmtCountCase(WORD, 'lampki', 'lampek')} to ${fmtNum(Z1_SHARE, 1)} × ${n(WORD)} = ${fmtNum(Z1_LAMPS, 1)}.`,
    `Średnie po krokach ${n(Z1_K - 1)} i ${n(Z1_K)} to ${mAt(Z1_K - 1)} i ${mAt(Z1_K)}: ${mAt(Z1_K - 1)} < ${fmtNum(Z1_LAMPS, 1)} ≤ ${mAt(Z1_K)}, więc ${kroki(Z1_K)}.`,
  ],
  solution: [
    `próg w lampkach = udział × liczba lampek słowa = ${fmtNum(Z1_SHARE, 1)} × ${n(WORD)} = ${fmtNum(Z1_LAMPS, 1)}`,
    `średnio po ${kroki(Z1_K - 1)} = suma po ${n(WORD)} lampkach / liczba lampek = ${n(AV_ALL.sum[Z1_K - 1])} / ${n(WORD)} = ${mAt(Z1_K - 1)}, to mniej niż ${fmtNum(Z1_LAMPS, 1)}`,
    `średnio po ${kroki(Z1_K)} = ${n(AV_ALL.sum[Z1_K])} / ${n(WORD)} = ${mAt(Z1_K)}, to co najmniej ${fmtNum(Z1_LAMPS, 1)}`,
    `Pierwszy krok, po którym średnia sięga progu: ${n(Z1_K)}.`,
  ],
  explanation: `Średnie po kolejnych krokach rosną powoli. Pojedyncza lampka może dojść do progu wcześniej albo później (lampka ${n(LAMP_DEMO)} po ${kroki(K_LAMP31)}), dlatego liczymy średnią po wszystkich.`,
  demo: demoLamp,
  samples: { correct: n(Z1_K), wrong: n(MIX_K) },
};

// ───────────────────────────── z2: predykcja ─────────────────────────────

const BASES = [123456789, 987654321] as const;
const demoSame: Demo<{ show: boolean }> = {
  params: [{ id: 'show', label: 'Pokaż diagramy obu par', help: 'Włącz dopiero po odpowiedzi.', kind: 'toggle', default: false }],
  init: (env) => ({ show: env.params.show === true }),
  view: (s) => diagramScene({ mode: 'diff', a: avTrace(0, BASES[0]), b: avTrace(0, BASES[1]) }, s.show ? AV_ALL.counts[0].length : 1,
    `Wiersz A: stan ${n(BASES[0])} i ten sam stan z odwróconą lampką 0. Wiersz B: stan ${n(BASES[1])} i ten sam stan z odwróconą lampką 0.`),
  intro: 'Najpierw odpowiedz na oko, potem włącz przełącznik i sprawdź.',
};
const PATTERN = AV_ALL.counts[0].slice(0, 6);
const z2: PredictTask = {
  kind: 'predykcja', id: '4.8-z2', title: 'Ta sama zmiana na innych stanach',
  prompt: `Bierzemy dwa zupełnie inne stany, ${n(BASES[0])} i ${n(BASES[1])}, i w każdym zmieniamy lampkę 0. Każdą z dwóch par (stan i stan ze zmienioną lampką) puszczamy przez xorshift32. **Czy diagramy lawiny obu par będą takie same?**`,
  input: { type: 'choice', options: [{ id: 'same', text: 'tak, identyczne' }, { id: 'podobne', text: 'podobne, ale nie identyczne' }, { id: 'rozne', text: 'zupełnie różne' }] },
  hints: [
    'Pomyśl, co pojedynczy podkrok robi z różnicą dwóch stanów, a co z samymi stanami.',
    'Przesunięcie i XOR działają na różnicy tak samo, jakiekolwiek są same stany: różnica po kroku wynika wyłącznie z różnicy przed krokiem.',
    `Różnica po kroku jest funkcją samej różnicy, więc para różniąca się lampką 0 daje zawsze te same liczby różnych lampek: ${PATTERN.map(n).join(', ')}, …`,
  ],
  explanation: 'Przesunięcie i XOR działają na różnicy niezależnie od stanu, dlatego diagramy różnic obu par są identyczne. Dzięki temu xorshift da się badać „na różnicach”, a jego słabości wykrywają testy liniowości (lekcja 4.19).',
  reveal: (answer) => {
    const a = String(answer), verdict = a === 'same' ? 'trafione' : a === 'podobne' ? 'blisko' : 'daleko';
    const comment = a === 'same' ? `Dobrze: oba diagramy to ${PATTERN.map(n).join(', ')}, … lampek. Różnica zależy tylko od zmienionej lampki.`
      : a === 'podobne' ? 'Intuicja jest bliska, ale są identyczne co do lampki: różnica po kroku zależy wyłącznie od różnicy przed krokiem.'
      : 'Stany są zupełnie różne, ale różnica dwóch stanów przechodzi przez krok niezależnie od nich: oba diagramy różnic są identyczne.';
    return { truthText: 'identyczne', verdict, comment };
  },
  demo: demoSame,
  samples: { correct: 'same', wrong: 'rozne' },
};

// ───────────────────────────── z3: wybór ─────────────────────────────

const SEED_BIG = 1_000_000;
const z3: ChoiceTask = {
  kind: 'wybor', id: '4.8-z3', title: 'Co naprawi start botów', multiple: true,
  prompt: `Które zmiany naprawią start botów z ziarnami 1–${n(BOTS)}? Zaznacz wszystkie poprawne.`,
  options: [
    { id: 'a', text: `Dać botom ziarna ${n(SEED_BIG)}, ${n(SEED_BIG + 1)}, … zamiast 1, 2, …`, correct: false, why: 'Kusi, bo liczby są większe. Ale sąsiednie ziarna nadal różnią się kilkoma najniższymi lampkami, a lawina jest tak samo powolna, więc sąsiednie boty dalej dostają powiązane liczby.' },
    { id: 'b', text: 'Przepuścić numer bota przez funkcję mieszającą (np. SplitMix64) i dopiero wynik dać jako ziarno.', correct: true, why: `Mieszanie z mnożeniem rozrzuca sąsiednie numery po całym słowie, więc ziarna sąsiednich botów nie mają wspólnego wzoru lampek. Wtedy taką samą najwyższą lampkę ma ${n(STATS_SPLIT.same)} z ${n(PAIRS)} par, czyli mniej więcej połowa, jak przy niezależnych botach.` },
    { id: 'c', text: `Odrzucić pierwsze ${n(D_FIVE)} liczb każdego bota.`, correct: false, why: `Kusi, bo po ${n(D_FIVE)} krokach lawina jest pełna, a odsetek botów w Arenie wraca do ok. ${fmtPct(ARENA_P)}. Ale liczby sąsiednich botów różnią się zawsze tym samym wzorem lampek: ${n(STATS_FIVE.same)} z ${n(PAIRS)} par ma taką samą najwyższą lampkę.` },
    { id: 'd', text: 'Wziąć generator o dłuższym okresie, xorshift64.', correct: false, why: 'Kusi, bo to „lepszy generator”. Ale xorshift64 też tylko przesuwa i nakłada XOR, a ziarno z małym numerem zapala w nim tylko lampki przy dole 64-lampkowego słowa, więc pierwsza liczba jest jeszcze bliżej zera.' },
    { id: 'e', text: 'Użyć ziarna 0 dla bota numer 0, żeby numerować po kolei.', correct: false, why: 'Kusi, bo „po kolei”. Ale zero to martwy stan: XOR samych zer daje zero, więc generator stoi w miejscu i zwraca same zera.' },
  ],
  hints: [
    'Szukasz zmiany, która przerywa powiązanie między ziarnami sąsiednich botów, a nie tylko przesuwa je w inne miejsce.',
    'Xorshift (także 64-lampkowy) tylko przesuwa i nakłada XOR: różnica ziaren przechodzi przez niego tym samym wzorem. Potrzebne jest działanie, które różnicę rozrzuca.',
    'Jedyna poprawna zmiana to wymieszanie numeru bota funkcją z mnożeniem (SplitMix64) przed użyciem go jako ziarna.',
  ],
  explanation: 'Naprawia tylko mieszanie ziarna funkcją z mnożeniem: inne numery, odrzucanie liczb, dłuższy okres i ziarno 0 nie usuwają powiązania sąsiednich ziaren albo je pogarszają.',
  samples: { correct: ['b'], wrong: ['a', 'c'] },
};

// ───────────────────────────── z4: kolejność ─────────────────────────────

const z4: OrderTask = {
  kind: 'kolejnosc', id: '4.8-z4', title: 'Jeden krok xorshift32',
  prompt: 'Ułóż w kolejności jeden krok xorshift32 (przesunięcia: w lewo, w prawo, w lewo).',
  items: [
    { id: 'stan', text: `Weź bieżący stan (słowo o szerokości ${n(WORD)} lampek).`, why: 'Wszystkie podkroki działają na całym słowie naraz, od stanu, który został po poprzednim kroku.' },
    { id: 'lewo13', text: `Przesuń stan w lewo o ${n(SHIFTS[0])}, obetnij do ${n(WORD)} lampek i zrób XOR ze stanem.`, why: `Przesunięcie w lewo przenosi niskie lampki w górę słowa, a XOR dopisuje ich kopię. Obcinamy od razu: w Pythonie lampki ponad ${n(WORD)} nie wypadają, a następne przesunięcie w prawo sprowadziłoby je z powrotem do słowa (pułapka z lekcji 4.7).` },
    { id: 'prawo17', text: `Przesuń wynik w prawo o ${n(SHIFTS[1])} i zrób z nim XOR.`, why: 'Przesunięcie w prawo przenosi wysokie lampki w dół słowa; bez niego dół nigdy nie dostawałby nic z góry.' },
    { id: 'lewo5', text: `Przesuń wynik w lewo o ${n(SHIFTS[2])}, obetnij do ${n(WORD)} lampek i zrób z nim XOR.`, why: `Ostatnie przemieszanie w górę słowa; obcięcie znowu trzyma szerokość ${n(WORD)} lampek. Po trzech podkrokach stan jest gotowy.` },
    { id: 'zapisz', text: 'Zapisz wynik jako nowy stan i oddaj go jako liczbę.', why: 'Następny krok zacznie od tego stanu, a wyjściem generatora jest właśnie nowy stan.' },
  ],
  hints: [
    'Najpierw bierzemy stan, na końcu go zapisujemy. W środku są trzy podkroki z przesunięciami.',
    `Przesunięcia idą kolejno: w lewo o ${n(SHIFTS[0])}, w prawo o ${n(SHIFTS[1])}, w lewo o ${n(SHIFTS[2])}. Obcięcie do ${n(WORD)} lampek idzie od razu po każdym przesunięciu w lewo, przed XOR.`,
    `stan → w lewo o ${n(SHIFTS[0])}, obcięcie i XOR → w prawo o ${n(SHIFTS[1])} i XOR → w lewo o ${n(SHIFTS[2])}, obcięcie i XOR → zapis i wyjście`,
  ],
  explanation: 'Trzy podkroki „stan XOR przesunięty stan” z przesunięciami w obie strony mieszają lampki w górę i w dół słowa; obcięcie po każdym przesunięciu w lewo pilnuje szerokości, a zapis daje następny stan i wyjście.',
  samples: {
    correct: ['stan', 'lewo13', 'prawo17', 'lewo5', 'zapisz'],
    wrong: ['stan', 'prawo17', 'lewo13', 'lewo5', 'zapisz'],
  },
};

export const tasks: Task[] = [z1, z2, z3, z4];
