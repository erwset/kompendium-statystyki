/**
 * Zadania 7.6. Liczby z funkcji modelu (dzwon, przedziały z pokazanych liczb), nie wpisane ręcznie.
 */
import { fmtFixed, fmtNum, fmtSigned } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ALPHA, BEFORE_MEAN, DIFF, H_MIN, MATERIAL, SE, groupIntervals, interval, pOf, zOf } from './model';
import { CAM_TASK, mainScene, range2 } from './scene';

const r1 = (lo: number, hi: number): string => `${fmtSigned(lo, 1)} … ${fmtSigned(hi, 1)}`;
const ivText = (level: number, d: number): string => {
  const c = interval(level, d);
  return `${r1(c.lo, c.hi)} ms`;
};
const Z95 = zOf(0.95);

// ───────────────────────────── z1: dobierz metodę ─────────────────────────────

const S_A = DIFF;
const S_B = -1.2;
const S_C = -3;
const z1: MethodTask = {
  kind: 'dobierz-metode', id: '7.6-z1', title: 'Odczytaj wynik testu z przedziałów',
  prompt: 'Każdy raport podaje przedziały dla zmiany czasu klatki (po − przed). Co wiadomo o wartości p dwustronnego testu „brak zmiany”? Dobierz odpowiedź do każdego raportu.',
  options: [
    { id: 'p01', label: 'p < 0,01' },
    { id: 'p0105', label: 'p między 0,01 a 0,05' },
    { id: 'p05', label: 'p ≥ 0,05' },
    { id: 'nie', label: 'nie da się rozstrzygnąć na poziomie 0,05' },
  ],
  scenarios: [
    { id: 'a', text: `95%: ${ivText(0.95, S_A)}; 99%: ${ivText(0.99, S_A)}`, correct: 'p0105', why: 'Górny koniec 95% przedziału jest poniżej zera, więc zero leży poza nim: p < 0,05. Górny koniec 99% przedziału jest powyżej zera, więc zero leży w środku: p > 0,01.' },
    { id: 'b', text: `95%: ${ivText(0.95, S_B)}; 99%: ${ivText(0.99, S_B)}`, correct: 'p05', why: 'Już 95% przedział sięga za zero (górny koniec dodatni), więc test na poziomie 0,05 nie odrzuca: p ≥ 0,05. Szerszy 99% niczego tu nie dodaje.' },
    { id: 'c', text: `95%: ${ivText(0.95, S_C)}; 99%: ${ivText(0.99, S_C)}`, correct: 'p01', why: 'Nawet szeroki 99% przedział kończy się poniżej zera (górny koniec ujemny), więc test na poziomie 0,01 odrzuca: p < 0,01.' },
    { id: 'd', text: `znany tylko 99%: ${ivText(0.99, S_A)}`, correct: 'nie', why: 'Zero leży w 99% przedziale, więc wiemy tylko, że p > 0,01. Węższy 95% mógłby zero omijać albo nie — bez niego nie wiadomo, czy p < 0,05.' },
  ],
  hints: [
    'Sprawdź, czy zero leży w każdym przedziale.',
    '99% przedział jest szerszy od 95%. Zero poza 95% znaczy p < 0,05; zero poza 99% znaczy p < 0,01.',
    'a: zero poza 95%, w 99% → między 0,01 a 0,05. b: zero w 95% → p ≥ 0,05. c: zero poza 99% (więc i poza 95%) → p < 0,01. d: zero w 99%, 95% nieznany → nie da się rozstrzygnąć.',
  ],
  explanation: 'O wyniku decyduje koniec przedziału bliższy zeru. Zero poza przedziałem na poziomie (1 − próg) ⇔ p < próg. Dwa przedziały dają dwa progi, więc zawężają p z obu stron.',
  samples: { correct: { a: 'p0105', b: 'p05', c: 'p01', d: 'nie' }, wrong: { a: 'p0105', b: 'p05', c: 'p01', d: 'p0105' } },
};

// ───────────────────────────── z2: predykcja na krzywej ─────────────────────────────

const CI95 = interval(0.95);
export const Z2_TOL = 0.2;
const curveDemo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () => mainScene({
    cam: CAM_TASK, upper: false, d: DIFF, se: SE, ci: null, ciLabel: '', dotLabel: '', bell: null, lower: true, curve: 'plain', marker: null, alpha: ALPHA, band: false,
    caption: 'Krzywa wartości p dla wyniku z raportu. Linia progu leży na 0,05.',
  }),
};
const z2: PredictTask = {
  kind: 'predykcja', id: '7.6-z2', title: 'Końce przedziału z krzywej',
  prompt: 'Na scenie krzywa wartości p, bez podpisanych końców przedziału. **Gdzie kończy się 95% przedział?** Zaznacz zakres na osi.',
  input: { type: 'range', min: -5, max: 1, step: 0.1, unit: 'ms', format: (v) => `${fmtFixed(v, 1)} ms` },
  hints: [
    'Przedział to wszystkie wartości h, których test nie odrzuca.',
    'Test na poziomie 0,05 nie odrzuca h, gdy p(h) ≥ 0,05: szukaj miejsc, gdzie krzywa przecina linię progu.',
    `Krzywa przecina próg w odległości ${fmtNum(Z95)} × błąd standardowy od wierzchołka: ${fmtNum(DIFF)} − ${fmtFixed(CI95.hi - DIFF, 2)} i ${fmtNum(DIFF)} + ${fmtFixed(CI95.hi - DIFF, 2)}.`,
  ],
  explanation: `Końce przedziału leżą tam, gdzie krzywa przecina linię progu 0,05: w ${fmtFixed(CI95.lo, 2)} i w ${fmtFixed(CI95.hi, 2)} ms. Kawałek krzywej nad progiem to przedział.`,
  demo: curveDemo,
  reveal: (answer) => {
    const [a, b] = Array.isArray(answer) ? [Math.min(answer[0], answer[1]), Math.max(answer[0], answer[1])] : [Number(answer), Number(answer)];
    const truthText = `${range2(CI95.lo, CI95.hi)} ms`;
    const dl = Math.abs(a - CI95.lo);
    const dh = Math.abs(b - CI95.hi);
    if (dl <= Z2_TOL + 1e-9 && dh <= Z2_TOL + 1e-9) return { truthText, verdict: 'trafione', comment: 'Oba końce leżą tam, gdzie krzywa przecina próg 0,05.' };
    if (a > DIFF || b < DIFF) return { truthText, verdict: 'daleko', comment: 'Przedział musi obejmować wierzchołek krzywej: wartość równa wynikowi pasuje do danych najlepiej.' };
    if (dl <= 0.5 && dh <= 0.5) return { truthText, verdict: 'blisko', comment: 'Dobry pomysł, niedokładny odczyt. Końce leżą dokładnie w miejscach, gdzie krzywa przecina linię 0,05.' };
    return { truthText, verdict: 'daleko', comment: 'Szukaj przecięć krzywej z poziomą linią progu 0,05, a nie miejsc, gdzie krzywa dotyka zera.' };
  },
  samples: { correct: [Math.round(CI95.lo * 10) / 10, Math.round(CI95.hi * 10) / 10], wrong: [H_MIN + 0.5, 0.5] },
};

// ───────────────────────────── z3: liczbowe ─────────────────────────────

const Z3_D = -1.2;
const Z3_SE = 0.5;
const z3Hi = Math.round((Z3_D + Z95 * Z3_SE) * 100) / 100;
const z3Lo = Math.round((Z3_D - Z95 * Z3_SE) * 100) / 100;
const z3NoSe = Math.round((Z3_D + Z95) * 100) / 100;
const z3P = pOf(0, Z3_D, Z3_SE);
const z3: NumericTask = {
  kind: 'liczbowe', id: '7.6-z3', title: 'Górny koniec przedziału', unit: 'ms',
  prompt: `Różnica ${fmtNum(Z3_D)} ms, błąd standardowy różnicy ${fmtNum(Z3_SE)} ms. Jaka jest górna granica 95% przedziału? Mnożnik przedziału 95%: ${fmtNum(Z95)}.`,
  answer: z3Hi, tolerance: 0.01, answerText: `${fmtSigned(z3Hi, 2)} ms`,
  mistakes: [
    { value: z3Lo, message: 'To dolna granica: odjęto zamiast dodać. Górna granica leży po prawej stronie wyniku.' },
    { value: z3NoSe, message: 'Dodano sam mnożnik. Mnożnik trzeba najpierw pomnożyć przez błąd standardowy różnicy.' },
  ],
  hints: [
    'Przedział = różnica ± mnożnik × błąd standardowy różnicy.',
    `Połowa szerokości = ${fmtNum(Z95)} × ${fmtNum(Z3_SE)} = ${fmtNum(Z95 * Z3_SE, 2)} ms.`,
    `górna granica = ${fmtNum(Z3_D)} + ${fmtNum(Z95)} × ${fmtNum(Z3_SE)} = ${fmtNum(Z3_D)} + ${fmtNum(Z95 * Z3_SE, 2)} = ${fmtSigned(z3Hi, 2)} ms`,
  ],
  solution: [
    'górna granica = różnica + mnożnik × błąd standardowy różnicy',
    `górna granica = ${fmtNum(Z3_D)} + ${fmtNum(Z95)} × ${fmtNum(Z3_SE)} = ${fmtSigned(z3Hi, 2)} ms`,
  ],
  explanation: `Górna granica ${fmtSigned(z3Hi, 2)} ms jest ujemna, więc zero leży poza przedziałem: p < 0,05 bez liczenia testu (dokładnie z dzwonu p = ${fmtFixed(z3P, 3)}).`,
  samples: { correct: fmtNum(z3Hi, 2), wrong: fmtNum(z3Lo, 2) },
};

// ───────────────────────────── z4: wybór ─────────────────────────────

const z4: ChoiceTask = {
  kind: 'wybor', id: '7.6-z4', title: 'Co wolno wyczytać z 90% przedziału',
  prompt: 'Raport: 90% przedział dla zmiany czasu ładowania −0,30 … −0,02 s. Który wniosek wolno wyciągnąć?',
  options: [
    { id: 'a', text: 'Test jednostronny „czy spadło” na poziomie 0,05 odrzuca brak zmiany.', correct: true, why: '90% przedział zostawia po 5% dzwonu z każdej strony. Zero leży poza nim po stronie „wzrost”, więc test jednostronny w stronę spadku ma p < 0,05.' },
    { id: 'b', text: 'Test dwustronny na poziomie 0,05 odrzuca brak zmiany.', correct: false, why: 'Kusi, bo zero leży poza przedziałem. Ale 90% przedział odpowiada testowi dwustronnemu na poziomie 0,10, nie 0,05. Do testu dwustronnego na 0,05 potrzebny jest 95% przedział.' },
    { id: 'c', text: 'Jest 90% szans, że spadek wynosi od 0,02 do 0,30 s.', correct: false, why: 'Kusi, bo tak brzmi naturalnie. Ale 90% to cecha metody: w 90% powtórzeń taki przepis łapie prawdę. O tym jednym przedziale nie mówi szansy (lekcja 6.5).' },
    { id: 'd', text: 'Spadek na pewno przekracza 0,02 s.', correct: false, why: 'Kusi, bo 0,02 to koniec przedziału. Ale przedział to zbiór wartości zgodnych z danymi, a nie gwarancja: wartości tuż poza nim są tylko mniej zgodne.' },
  ],
  hints: [
    'Przypomnij sobie, ile dzwonu zostaje za każdym końcem 90% przedziału.',
    '90% przedział zostawia 5% z jednej i 5% z drugiej strony. Test dwustronny liczy obie strony razem.',
    'Zero poza 90% przedziałem ⇔ p jednostronne < 0,05 w stronę wyniku ⇔ p dwustronne < 0,10. Wybierz zdanie o teście jednostronnym.',
  ],
  explanation: '90% przedział = zbiór wartości, których nie odrzuca test jednostronny na poziomie 0,05 z każdej strony. Zero leży poza nim, więc test „czy spadło” odrzuca brak zmiany.',
  samples: { correct: ['a'], wrong: ['b'] },
};

// ───────────────────────────── z5: znajdź błąd ─────────────────────────────

const g = groupIntervals(DIFF);
const iv1 = (iv: readonly [number, number]): string => `${fmtFixed(iv[0], 1)} … ${fmtFixed(iv[1], 1)}`;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '7.6-z5', title: 'Wniosek z dwóch wąsów',
  context: `Wykres z dwoma 95% przedziałami średniego czasu klatki: przed ${iv1(g.before)} ms (średnia ${fmtNum(BEFORE_MEAN)}), po ${iv1(g.after)} ms. Z tych samych danych 95% przedział dla różnicy: ${r1(CI95.lo, CI95.hi)} ms. Próg ważności: ${fmtNum(MATERIAL)} ms.`,
  prompt: 'Analityk pisze wniosek. Zaznacz błędne fragmenty.',
  segments: [
    { id: 's1', text: 'Przedziały średnich nachodzą na siebie, więc zmiana nie jest istotna.', isError: true, why: 'Nakładanie się przedziałów grup nie rozstrzyga: błąd standardowy różnicy jest mniejszy niż suma błędów grup.' },
    { id: 's2', text: 'Żeby rozstrzygnąć, trzeba przedziału dla różnicy.', isError: false, why: 'Tak: o różnicy mówi przedział różnicy, policzony z błędem standardowym różnicy.' },
    { id: 's3', text: `Przedział różnicy ${r1(CI95.lo, CI95.hi)} nie zawiera zera, więc p < 0,05.`, isError: false, why: 'Tak: zero poza 95% przedziałem ⇔ dwustronny test na poziomie 0,05 odrzuca brak zmiany.' },
    { id: 's4', text: `Skoro p < 0,05, poprawa wynosi co najmniej ${fmtNum(MATERIAL)} ms.`, isError: true, why: `Istotność nie mówi o wielkości. Przedział sięga do ${fmtSigned(CI95.hi, 1)} ms, więc zgodna z danymi jest też poprawa mniejsza niż próg ważności.` },
  ],
  correctReasoning: `Przedziały grup nachodzą na siebie, ale to nic nie rozstrzyga. Przedział różnicy ${r1(CI95.lo, CI95.hi)} ms nie zawiera zera, więc p < 0,05. Ten sam przedział sięga jednak od dużej poprawy do poprawy mniejszej niż ${fmtNum(MATERIAL)} ms, więc nie wiadomo, czy zmiana jest dość duża, żeby się liczyła.`,
  hints: [
    'Dwa fragmenty są błędne.',
    'Jeden błąd dotyczy dwóch wąsów, drugi — tego, co mówi samo p.',
    `s1: przedziały grup nie rozstrzygają o różnicy. s4: przedział sięga do ${fmtSigned(CI95.hi, 1)} ms, czyli bliżej zera niż ${fmtNum(MATERIAL)} ms.`,
  ],
  explanation: 'Błędne są s1 (nakładanie się przedziałów grup nie znaczy „brak różnicy”) i s4 (p < 0,05 nie mówi, jak duża jest poprawa).',
  samples: { correct: ['s1', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
