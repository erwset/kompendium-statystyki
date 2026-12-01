/** Lekcja 13.2 — zadania. */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, OrderTask, Task } from '../../engine/types';
import { MDE_MULT, SD_PLAYERS, SRM_P, THRESHOLD, WEEKS_MAX, Z_CI, decide, minPlayersForWidth, perGroup, planNumbers, rnd } from './model';
import { CAM_TASK, DECISION_NAME, fmtWeeks, fmtWidth, scene, topActors } from './scene';

// ── 1. liczbowe: MDE z rozrzutu i liczebności ──
export const Z1_SD = 4, Z1_N = 800;
export const Z1_SE = Z1_SD * Math.sqrt(2 / Z1_N);           // 0,2
export const Z1_MDE = rnd(MDE_MULT * Z1_SE, 2);             // 0,56
const z1: NumericTask = {
  kind: 'liczbowe', id: '13.2-z1', title: 'Najmniejszy wykrywalny efekt',
  prompt: `Rozrzut przycięć na godzinę między graczami: ${fmtFixed(Z1_SD, 1)}. Na grupę ${fmtInt(Z1_N)} graczy. Ile wynosi najmniejszy wykrywalny efekt (moc 80%, dwustronnie 5%, mnożnik ${fmtFixed(MDE_MULT, 2)})?`,
  answer: Z1_MDE, tolerance: 0.01, answerText: `${fmtFixed(Z1_MDE, 2)} przycięcia na godzinę`,
  mistakes: [
    { value: rnd(Z_CI * Z1_SE, 3), tolerance: 0.015, message: `To ${fmtFixed(Z_CI, 2)} × błąd — zabrakło części na moc (${fmtFixed(MDE_MULT - Z_CI, 2)}). Albo zgubiona dwójka pod pierwiastkiem.` },
    { value: rnd(MDE_MULT * Z1_SD, 1), message: 'Mnożnik pomnożony przez rozrzut graczy. Potrzebny jest błąd różnicy średnich, a nie rozrzut pojedynczych graczy.' },
  ],
  hints: [
    'Najpierw policz błąd różnicy średnich dwóch grup.',
    `błąd różnicy = rozrzut × √(2 / gracze w grupie) = ${fmtFixed(Z1_SD, 1)} × √(2 / ${fmtInt(Z1_N)}) = ${fmtFixed(Z1_SE, 3)}`,
    `najmniejszy wykrywalny efekt = ${fmtFixed(MDE_MULT, 2)} × ${fmtFixed(Z1_SE, 3)} = ${fmtFixed(Z1_MDE, 2)}`,
  ],
  solution: [
    `błąd różnicy = rozrzut × √(2 / gracze w grupie) = ${fmtFixed(Z1_SD, 1)} × √(2 / ${fmtInt(Z1_N)}) = ${fmtFixed(Z1_SD, 1)} × ${fmtFixed(Math.sqrt(2 / Z1_N), 2)} = ${fmtFixed(Z1_SE, 3)}`,
    `najmniejszy wykrywalny efekt = (${fmtFixed(Z_CI, 2)} + ${fmtFixed(MDE_MULT - Z_CI, 2)}) × błąd = ${fmtFixed(MDE_MULT, 2)} × ${fmtFixed(Z1_SE, 3)} = ${fmtFixed(Z1_MDE, 2)}`,
  ],
  explanation: `Mnożnik składa się z dwóch części: ${fmtFixed(Z_CI, 2)} odpowiada za próg istotności (dwustronnie 5%), ${fmtFixed(MDE_MULT - Z_CI, 2)} — za moc 80%. Mnoży się go przez błąd różnicy, nie przez rozrzut graczy.`,
  samples: { correct: fmtNum(Z1_MDE, 2), wrong: fmtNum(rnd(Z_CI * Z1_SE, 2), 2) },
};

// ── 2. manipulacja: najmniejsza liczba tygodni, przy której nierozstrzygnięty jest niemożliwy ──
const NEED = minPlayersForWidth(SD_PLAYERS, THRESHOLD);     // 769 graczy na grupę
const WEEK_GRID = Array.from({ length: WEEKS_MAX }, (_, i) => i + 1);
export const Z2_WEEKS = WEEK_GRID.find((w) => perGroup(w) >= NEED)!;   // 2
interface Z2State { weeks: number }
const z2Demo: Demo<Z2State> = {
  params: [{ id: 'weeks', label: 'liczba tygodni', kind: 'slider', default: 1, min: 1, max: WEEKS_MAX, step: 1, format: (v) => fmtWeeks(v) }],
  init: (env) => ({ weeks: Number.isFinite(Number(env.params.weeks)) ? Number(env.params.weeks) : 1 }),
  view: (s) => {
    const plan = planNumbers(SD_PLAYERS, s.weeks);
    return scene(topActors({ plan, bands: 1, threshold: true }), `Rozrzut ${fmtFixed(SD_PLAYERS, 1)}, próg ${fmtFixed(THRESHOLD, 1)}; ${fmtWeeks(s.weeks)}, ${fmtInt(plan.n)} graczy na grupę.`, CAM_TASK);
  },
  readouts: (s) => {
    const plan = planNumbers(SD_PLAYERS, s.weeks);
    return [{ label: 'pełna szerokość przedziału', text: fmtWidth(plan.widthShown), value: plan.widthShown }, { label: 'gracze w grupie', text: fmtInt(plan.n), value: plan.n }];
  },
};
const z2: ManipulationTask = {
  kind: 'manipulacja', id: '13.2-z2', title: 'Kiedy nierozstrzygnięty znika',
  prompt: `Plan z rozrzutem ${fmtFixed(SD_PLAYERS, 1)} i progiem ważności ${fmtFixed(THRESHOLD, 1)}. **Ustaw najmniejszą liczbę tygodni, przy której wynik nierozstrzygnięty jest niemożliwy.**`,
  demo: z2Demo,
  check: (state) => {
    const w = (state as Z2State).weeks, n = perGroup(w), plan = planNumbers(SD_PLAYERS, w);
    const width = `szerokość ${fmtWidth(plan.widthShown)}`;
    if (n < NEED) return { ok: false, status: `${width} — nierozstrzygnięty możliwy.` };
    if (w > Z2_WEEKS) return { ok: false, status: `${width} — nierozstrzygnięty niemożliwy, ale da się krócej.` };
    return { ok: true, status: `${width} — nierozstrzygnięty niemożliwy, a krócej się nie da.` };
  },
  hints: [
    '„Nierozstrzygnięty” wymaga przedziału szerszego od progu: musi naraz zawierać 0 i sięgać poniżej minus progu.',
    `Warunek: 2 × ${fmtFixed(Z_CI, 2)} × ${fmtFixed(SD_PLAYERS, 1)} × √(2 / gracze w grupie) < ${fmtFixed(THRESHOLD, 1)}. Sprawdź tygodnie po kolei, od najkrótszego.`,
    `Warunek daje ponad ${fmtInt(NEED - 1)} graczy na grupę; ${fmtWeeks(1)} to ${fmtInt(perGroup(1))} graczy, ${fmtWeeks(Z2_WEEKS)} — ${fmtInt(perGroup(Z2_WEEKS))}.`,
  ],
  explanation: `Szerokość spada poniżej progu dopiero przy ${fmtInt(perGroup(Z2_WEEKS))} graczach na grupę, czyli po ${fmtCountCase(Z2_WEEKS, 'tygodniu', 'tygodniach')}. To nie to samo co „najmniejszy wykrywalny efekt < próg”: ten warunek spełnia już ${fmtWeeks(1)} (${fmtFixed(planNumbers(SD_PLAYERS, 1).mdeShown, 2)} < ${fmtFixed(THRESHOLD, 1)}), bo mnożnik MDE (${fmtFixed(MDE_MULT, 2)}) jest mniejszy niż mnożnik pełnej szerokości (2 × ${fmtFixed(Z_CI, 2)}).`,
  samples: { correct: { weeks: Z2_WEEKS }, wrong: { weeks: 1 } },
};

// ── 3. kolejność pól planu ──
const z3: OrderTask = {
  kind: 'kolejnosc', id: '13.2-z3', title: 'Kolejność pól planu',
  prompt: 'Ułóż pola planu analizy w kolejności, w jakiej się je ustala.',
  items: [
    { id: 'pytanie', text: 'pytanie decyzyjne', why: 'Wszystko inne służy jednej decyzji; bez niej nie wiadomo, który wynik jest „dobry”.' },
    { id: 'metryka', text: 'metryka główna z definicją', why: 'Metryka wynika z pytania: to liczba, od której zależy decyzja.' },
    { id: 'jednostka', text: 'jednostka losowania i analizy', why: 'Metryka musi być policzona na jednostce, którą losujemy do grup — od niej zależy błąd.' },
    { id: 'porownanie', text: 'porównanie i test', why: 'Znając metrykę i jednostkę, wybieramy, z czym porównujemy i jaki przedział liczymy.' },
    { id: 'prog', text: 'próg ważności', why: 'Próg to decyzja biznesowa o tym, jaki efekt się opłaca; musi być przed liczebnością, bo liczebność dobiera się do progu.' },
    { id: 'liczebnosc', text: 'liczebność i okno z MDE', why: 'Liczebność dobieramy tak, żeby MDE i szerokość przedziału były mniejsze od progu.' },
    { id: 'regula', text: 'reguła decyzji', why: 'Reguła łączy przedział z progiem i zerem — potrzebuje obu, więc przychodzi po nich.' },
    { id: 'sprawdziany', text: 'zabezpieczenia i sprawdziany z kryterium porażki', why: 'Na końcu: co może unieważnić wynik albo zatrzymać wydanie mimo dobrej metryki głównej.' },
  ],
  hints: [
    'Zacznij od tego, czemu służy cała analiza.',
    'Próg ważności idzie przed liczebnością: liczebność dobiera się do progu.',
    'pytanie → metryka → jednostka → porównanie i test → próg → liczebność → reguła decyzji → sprawdziany.',
  ],
  explanation: 'Każde pole korzysta z poprzednich: metryka z pytania, błąd z jednostki, liczebność z progu, reguła z progu i przedziału. Sprawdziany zamykają plan.',
  samples: { correct: ['pytanie', 'metryka', 'jednostka', 'porownanie', 'prog', 'liczebnosc', 'regula', 'sprawdziany'], wrong: ['pytanie', 'metryka', 'jednostka', 'porownanie', 'liczebnosc', 'prog', 'regula', 'sprawdziany'] },
};

// ── 4. znajdź błąd w planie dla Tarasu ──
export const Z4_THR = 0.3, Z4_MDE = 0.5, Z4_P = 0.05;
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.2-z4', title: 'Plan dla oświetlenia Tarasu',
  prompt: 'Wskaż fragmenty planu, które są błędne.',
  context: 'Zespół testuje nowe oświetlenie Tarasu z grupą wstrzymaną. Oto ich plan analizy.',
  segments: [
    { id: 's1', text: 'Metryka główna: czas klatki sesji w Tarasie; jednostka: gracz.', isError: false, why: 'Metryka i jednostka są nazwane, a jednostka zgadza się z losowaniem graczy.' },
    { id: 's2', text: `Liczbę dni ustalimy w trakcie: zatrzymamy test, gdy p spadnie poniżej ${fmtNum(Z4_P)}.`, isError: true, why: 'To podglądanie: każde codzienne sprawdzenie to nowa szansa na fałszywy alarm. Liczebność i okno muszą być ustalone z góry (zob. 7.10).' },
    { id: 's3', text: `Próg ważności: ${fmtNum(Z4_THR)} ms; przy obecnej liczebności MDE wynosi ${fmtNum(Z4_MDE)} ms.`, isError: true, why: 'MDE jest większy od progu: efekt równy progowi test przeoczy w ponad połowie przypadków (zob. 7.7). Trzeba więcej danych albo uczciwie nazwać, czego test nie wykryje.' },
    { id: 's4', text: `Jeśli proporcja grup odbiegnie od 50/50 z p < ${fmtNum(SRM_P, 3)}, analizę wstrzymujemy.`, isError: false, why: 'Sprawdzian proporcji z kryterium porażki zapisanym z góry — tak ma być (zob. 5.23).' },
    { id: 's5', text: 'Sprawdziany dobierzemy po zobaczeniu wyniku.', isError: true, why: 'Sprawdzian wybrany po wyniku zwykle przechodzi, bo wybiera się taki, który przejdzie (zob. 11.14).' },
  ],
  correctReasoning: `Plan ma ustalić przed startem liczebność i okno, mieć MDE mniejszy od progu (tu ${fmtNum(Z4_MDE)} ms > ${fmtNum(Z4_THR)} ms — trzeba dłużej zbierać) i zapisać sprawdziany razem z tym, co oznacza ich porażka. Metryka z jednostką i sprawdzian proporcji są w porządku.`,
  hints: ['Co musi być ustalone przed startem testu?', 'Porównaj najmniejszy wykrywalny efekt z progiem ważności.', 'Błędne: zatrzymanie „gdy p spadnie”, MDE większy od progu i sprawdziany po wyniku.'],
  explanation: 'Trzy błędy: liczebność ustalana w trakcie (podglądanie), MDE większy od progu (test przeoczy ważny efekt) i sprawdziany po wyniku.',
  samples: { correct: ['s2', 's3', 's5'], wrong: ['s2', 's5'] },
};

// ── 5. wybór: decyzja według reguły ──
export const Z5 = { est: -0.6, lo: -0.95, hi: -0.25 } as const;
export const Z5_DECISION = decide(Z5.lo, Z5.hi, THRESHOLD);   // 'za-mala'
const f2 = (v: number): string => fmtNum(v, 2);
const z5: ChoiceTask = {
  kind: 'wybor', id: '13.2-z5', title: 'Decyzja według reguły',
  prompt: `Próg ważności ${fmtFixed(THRESHOLD, 1)}. Wynik testu: różnica ${f2(Z5.est)}, przedział 95% od ${f2(Z5.lo)} do ${f2(Z5.hi)}. Jaka decyzja według reguły?`,
  options: [
    { id: 'za-mala', text: `${DECISION_NAME['za-mala']} — poprawa jest pewna, ale nawet dolna granica nie sięga progu, więc nie wydajemy`, correct: true, why: `Górna granica ${f2(Z5.hi)} < 0, więc poprawa jest pewna; dolna ${f2(Z5.lo)} > −${fmtFixed(THRESHOLD, 1)}, więc nawet optymistyczny koniec nie sięga progu.` },
    { id: 'wydajemy', text: 'wydajemy, bo przedział nie zawiera zera', correct: false, why: 'Kusi, bo wynik jest istotny. Ale reguła pyta też o próg: dolna granica musi leżeć poniżej minus progu.' },
    { id: 'nierozstrz', text: `nierozstrzygnięty, bo przedział zawiera −${fmtFixed(THRESHOLD, 1)}`, correct: false, why: `Kusi, bo −${fmtFixed(THRESHOLD, 1)} wydaje się blisko. Ale przedział go nie zawiera: ${f2(Z5.lo)} > −${fmtFixed(THRESHOLD, 1)}. Poza tym nierozstrzygnięty wymaga, żeby przedział zawierał też zero.` },
    { id: 'brak', text: `brak ważnej poprawy, bo ${f2(Z5.est)} jest mniejsze od ${fmtNum(THRESHOLD)}`, correct: false, why: 'Kusi, bo wniosek („nie wydajemy”) jest ten sam. Ale nazwa jest błędna: górna granica jest poniżej zera, więc poprawa jest pewna — tylko za mała.' },
  ],
  hints: ['Reguła zadaje dwa pytania o granice przedziału.', `Czy górna granica (${f2(Z5.hi)}) jest poniżej zera?`, `Górna ${f2(Z5.hi)} < 0 — tak; dolna ${f2(Z5.lo)} < −${fmtFixed(THRESHOLD, 1)} — nie. Tak i nie → za mała.`],
  explanation: 'Dwa pytania: górna granica < 0? (tak) dolna granica < −próg? (nie). To „za mała”: poprawa pewna, ale mniejsza, niż wymaga koszt.',
  samples: { correct: ['za-mala'], wrong: ['wydajemy'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
