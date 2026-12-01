/**
 * Lekcja 7.12 — zadania. Liczby z model.ts (Galeria z prawdy świata: 13,8 ms i 3,0 ms), przeliczone w Pythonie.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  BUILD_NEW, FPS_DROP, G_A, G_DIFF, G_DROP, G_MARGIN, G_MEAN, G_N, G_SD, G_SE, MARGIN, NAIVE, SD, Z90, Z95, Z_POW80, Z_POW90,
  analyzeStudy, powerNonInf, r2, sampleSizeExact, seExact,
} from './model';
import { L_TASK, fmtMargin, range2 } from './scene';
import { simInit, simScene, type SimState } from './sandbox';

const f3 = (v: number): string => fmtNum(v, 3);
const M = fmtMargin(MARGIN), GM = fmtMargin(G_MARGIN);
const G_RAW = G_DROP * G_MEAN;
const G_EXACT = (1 / (1 - G_DROP) - 1) * G_MEAN;
const nOf = (z1: number, z2: number): number => (2 * (z1 + z2) ** 2 * G_SD ** 2) / G_MARGIN ** 2;
export const G_NEED = Math.round(sampleSizeExact(Z_POW80, G_SD, G_MARGIN));
const G_NEED_EQ = Math.round(sampleSizeExact(Z_POW90, G_SD, G_MARGIN));
const G_NEED_TWO = Math.round(nOf(Z95, Z_POW80));
const G_NEED_NO2 = Math.round(G_NEED / 2);
const gg = `${fmtInt(G_N)} + ${fmtInt(G_N)}`;

const z1a: NumericTask = {
  kind: 'liczbowe', id: '7.12-z1-margines', title: 'Margines w milisekundach', unit: 'ms',
  prompt: `Wymaganie: „spadek FPS nie większy niż ${fmtPct(G_DROP)}”. Średni czas klatki w Galerii to ${fmtFixed(G_MEAN, 1)} ms. **Jaki margines w milisekundach czasu klatki?** Podaj dwa miejsca po przecinku.`,
  answer: G_MARGIN, tolerance: 0.01, answerText: `${GM} ms`,
  mistakes: [
    { value: G_DROP, tolerance: 0.005, message: 'To sam dopuszczalny spadek jako ułamek. Trzeba go jeszcze przeliczyć na milisekundy czasu klatki.' },
    { value: G_DROP * 100, tolerance: 0.05, message: 'To procenty, a nie milisekundy. Margines ma być w tej samej jednostce co różnica czasu klatki.' },
  ],
  hints: [
    'Margines liczymy w czasie klatki, bo w czasie klatki mierzymy różnicę.',
    `Dla małych procentów spadek FPS o ${fmtPct(G_DROP)} to mniej więcej wzrost czasu klatki o ${fmtPct(G_DROP)}.`,
    `margines = ${fmtNum(G_DROP, 2)} × ${fmtFixed(G_MEAN, 1)} = ${f3(G_RAW)} ≈ ${GM} ms`,
  ],
  solution: [
    `margines = dopuszczalny spadek FPS × średni czas klatki = ${fmtNum(G_DROP, 2)} × ${fmtFixed(G_MEAN, 1)} = ${f3(G_RAW)} ≈ ${GM} ms`,
    `Dokładniej: 1 / ${fmtNum(1 - G_DROP, 2)} = ${fmtFixed(1 / (1 - G_DROP), 4)}, czyli wzrost o ${fmtPct(1 / (1 - G_DROP) - 1, 2)}, więc margines = ${fmtFixed(G_MEAN, 1)} / ${fmtNum(1 - G_DROP, 2)} − ${fmtFixed(G_MEAN, 1)} = ${f3(G_EXACT)} ms. Przy tak małym procencie różnica nie ma znaczenia.`,
  ],
  explanation: 'Margines pochodzi z wymagania produktu, a nie z danych. Liczymy go w czasie klatki, bo czasy klatek się uśrednia, a FPS nie.',
  samples: { correct: fmtNum(G_MARGIN, 2), wrong: fmtNum(G_DROP * 100) },
};

const z1b: ChoiceTask = {
  kind: 'wybor', id: '7.12-z1-odczyt', title: 'Co wolno ogłosić',
  prompt: `Wynik ${gg} sesji: różnica ${fmtNum(G_DIFF, 2)} ms (po − przed), 90% przedział ${range2(G_A.lo90, G_A.hi90)} ms. Plan mówił: „nie gorzej niż ${fmtPct(G_DROP)}”, margines ${GM} ms. **Co wolno ogłosić?**`,
  options: [
    { id: 'a', text: `„Nie gorzej niż ${fmtPct(G_DROP)}” wykazane.`, correct: true,
      why: `Górny koniec 90% przedziału ${fmtNum(G_A.hi90, 2)} ms leży poniżej marginesu ${GM} ms, a o to pytał plan.` },
    { id: 'b', text: 'Build jest równoważny ze starym.', correct: false,
      why: `Kusi, bo dolny koniec ${fmtNum(G_A.lo90, 2)} też leży powyżej −${GM}, więc liczby by to przepuściły. Ale plan pytał jednostronnie. Wybór pytania należy do planu, nie do wyniku: zmiana pytania po obejrzeniu danych to ta sama pułapka co margines dopasowany do przedziału.` },
    { id: 'c', text: 'Brak różnicy między buildami.', correct: false,
      why: 'Kusi, bo zero leży w przedziale. Ale to odpowiedź na inne pytanie („czy różne?”), a „nieistotne” nie znaczy „brak różnicy”.' },
    { id: 'd', text: 'Build pogorszył wydajność.', correct: false,
      why: 'Kusi, bo różnica wyszła dodatnia. Ale przedział obejmuje zero, więc dane nie wykazują żadnego pogorszenia: dodatni wynik mieści się w przypadkowym rozrzucie.' },
  ],
  hints: [
    'Sprawdź, o co pytał plan: o jedną stronę czy o obie.',
    `Dla „nie gorzej niż” liczy się tylko górny koniec 90% przedziału.`,
    `Górny koniec ${fmtNum(G_A.hi90, 2)} < margines ${GM}, więc „nie gorzej niż” wykazane. O równoważność plan nie pytał.`,
  ],
  explanation: `Odczyt: górny koniec ${fmtNum(G_A.hi90, 2)} ms < ${GM} ms. Sprawdzenie liczb: błąd standardowy = ${fmtFixed(G_SD, 1)} × √(2 / ${fmtInt(G_N)}) = ${f3(G_SE)}, połowa 90% przedziału = ${f3(Z90)} × ${f3(G_SE)} = ${fmtFixed(G_A.hw90, 2)}, więc ${fmtNum(G_DIFF, 2)} ± ${fmtFixed(G_A.hw90, 2)}.`,
  samples: { correct: ['a'], wrong: ['b'] },
};

const z1c: NumericTask = {
  kind: 'liczbowe', id: '7.12-z1-liczebnosc', title: 'Ile sesji było potrzebne',
  prompt: `Odchylenie sesji w Galerii: ${fmtFixed(G_SD, 1)} ms, margines ${GM} ms. **Ile sesji na grupę trzeba, żeby przy prawdziwej różnicy 0 wykazać „nie gorzej niż” z mocą 80%?** Mnożniki: ${f3(Z90)} (5% w jednym ogonie) i ${f3(Z_POW80)} (moc 80%).`,
  answer: G_NEED, tolerance: 45, answerText: `ok. ${fmtInt(G_NEED)} sesji na grupę`,
  mistakes: [
    { value: G_NEED_NO2, message: 'Brakuje mnożnika 2 z przodu: różnica dwóch średnich ma wariancję z obu grup.' },
    { value: G_NEED_TWO, message: `To wynik z mnożnikiem dwustronnym ${f3(Z95)}. Test „nie gorzej niż” jest jednostronny.` },
    { value: G_NEED_EQ, message: `To liczebność dla równoważności (mnożnik mocy ${f3(Z_POW90)}). Plan pytał tylko o „nie gorzej niż”.` },
  ],
  hints: [
    'To analiza mocy z lekcji 7.7, tylko w miejscu efektu stoi margines.',
    `Suma mnożników: ${f3(Z90)} + ${f3(Z_POW80)} = ${f3(Z90 + Z_POW80)}.`,
    `2 × ${f3(Z90 + Z_POW80)}² × ${fmtFixed(G_SD, 1)}² / ${GM}² = 2 × ${fmtNum((Z90 + Z_POW80) ** 2, 4)} × ${fmtNum(G_SD ** 2, 2)} / ${fmtNum(G_MARGIN ** 2, 4)} = ${fmtInt(G_NEED)}`,
  ],
  solution: [
    `sesji na grupę = 2 × (${f3(Z90)} + ${f3(Z_POW80)})² × odchylenie² / margines²`,
    `= 2 × ${fmtNum((Z90 + Z_POW80) ** 2, 4)} × ${fmtNum(G_SD ** 2, 2)} / ${fmtNum(G_MARGIN ** 2, 4)} = ${fmtInt(G_NEED)}`,
  ],
  explanation: `Badanie ${gg} miało więc zapas. Z marginesem liczonym dokładniej (${f3(G_EXACT)} ms) wychodzi ok. ${fmtInt(Math.round((2 * (Z90 + Z_POW80) ** 2 * G_SD ** 2) / G_EXACT ** 2))}, prawie to samo.`,
  samples: { correct: fmtInt(G_NEED), wrong: fmtInt(G_NEED_EQ) },
};

const z1: CaseStudyTask = {
  kind: 'studium', id: '7.12-z1', title: 'Oświetlenie w Galerii: margines i odczyt',
  intro: `Build 1.7 zmienia oświetlenie w Galerii. Średni czas klatki w Galerii to ${fmtFixed(G_MEAN, 1)} ms, odchylenie sesji ${fmtFixed(G_SD, 1)} ms. Wymaganie produktu: „spadek FPS nie większy niż ${fmtPct(G_DROP)}”.`,
  prompt: 'Ustal margines, odczytaj wynik i sprawdź, ile danych było potrzebne.',
  hints: ['Najpierw margines z wymagania.', 'Potem odczyt górnego końca 90% przedziału.', 'Na końcu analiza mocy z marginesem w miejscu efektu.'],
  explanation: 'Plan „nie gorzej niż”: margines z produktu, jednostronny odczyt z 90% przedziału, liczebność z analizy mocy.',
  stages: [z1a, z1b, z1c],
};

const z2: MethodTask = {
  kind: 'dobierz-metode', id: '7.12-z2', title: 'Który test',
  prompt: 'Do każdego pytania dobierz test, który na nie odpowiada.',
  options: [{ id: 'roznica', label: 'zwykły test różnicy' }, { id: 'nie', label: 'test „nie gorzej niż”' }, { id: 'rown', label: 'test równoważności (TOST)' }],
  scenarios: [
    { id: 'a', text: 'Czy nowy shader zmienił czas klatki (w którąkolwiek stronę)?', correct: 'roznica', why: 'Pytanie o jakąkolwiek zmianę, bez marginesu: zwykły test dwustronny.' },
    { id: 'b', text: 'Kompresja tekstur ma zmniejszyć rozmiar pobierania; wydajność ma się nie pogorszyć o więcej niż 1%.', correct: 'nie', why: 'Liczy się tylko jedna strona (pogorszenie) i jest margines: „nie gorzej niż”.' },
    { id: 'c', text: 'Nowa wersja serwera ma dawać ten sam czas odpowiedzi co stara (±5 ms), bo klient synchronizuje się pod ten czas.', correct: 'rown', why: 'Szkodzi zmiana w obie strony, a margines jest podany: równoważność.' },
    { id: 'd', text: 'Czy optymalizacja przyspieszyła Arenę?', correct: 'roznica', why: 'Chcemy wykryć poprawę, a nie wykluczyć zmianę: zwykły test różnicy (7.4: dwustronnie, chyba że plan z góry mówi inaczej).' },
  ],
  hints: [
    'Najpierw zapytaj: chcemy coś wykryć czy coś wykluczyć?',
    'Wykluczenie wymaga marginesu. Potem: czy szkodzi zmiana w jedną stronę, czy w obie?',
    'a i d: wykryć zmianę → zwykły test. b: wykluczyć pogorszenie → „nie gorzej niż”. c: wykluczyć zmianę w obie strony → równoważność.',
  ],
  explanation: 'Zwykły test wykrywa zmianę. „Nie gorzej niż” wyklucza pogorszenie większe od marginesu. Równoważność wyklucza zmianę większą od marginesu w obie strony.',
  samples: { correct: { a: 'roznica', b: 'nie', c: 'rown', d: 'roznica' }, wrong: { a: 'roznica', b: 'rown', c: 'nie', d: 'roznica' } },
};

export const Z3_OPTIONS = [40, 400, 4000, 40000] as const;
const Z3_POWER = Z3_OPTIONS.map((n) => powerNonInf(0, seExact(n), MARGIN));
const Z3_HW = Z3_OPTIONS.map((n) => r2(Z90 * seExact(n)));
/** Najmniejsza liczebność z listy, przy której moc przekracza 50%. */
const Z3_TRUE = Z3_OPTIONS[Z3_POWER.findIndex((p) => p > 0.5)];
const z3Demo: Demo<SimState> = {
  params: [{ id: 'n', label: 'Sesji na grupę', kind: 'choice', default: '40', options: Z3_OPTIONS.map((n) => ({ value: String(n), label: fmtInt(n) })) }],
  init: (env) => simInit(env, { truth: 0, n: Number(env.params.n), sd: SD, margin: MARGIN, mode: 'nie', fit: false }),
  view: (s) => simScene(s, L_TASK, 'Jedno badanie przy prawdziwej różnicy 0. Gruby odcinek: 90% przedział.'),
};
export const PREDICT_N = '7.12-z3';
const z3: PredictTask = {
  kind: 'predykcja', id: PREDICT_N, title: 'Od ilu sesji „nie gorzej niż” działa',
  prompt: `Prawdziwa różnica 0, odchylenie ${fmtFixed(SD, 2)} ms, margines ${M} ms. **Przy ilu sesjach na grupę test „nie gorzej niż” zacznie wykazywać bezpieczeństwo w większości badań?** Na scenie możesz obejrzeć jedno badanie przy każdej liczbie sesji.`,
  input: { type: 'choice', options: Z3_OPTIONS.map((n) => ({ id: String(n), text: fmtInt(n) })) },
  hints: [
    'Bezpieczeństwo wychodzi, gdy górny koniec 90% przedziału zejdzie poniżej marginesu.',
    `Połowa 90% przedziału maleje jak 1 / √(liczba sesji): dziesięć razy więcej sesji to przedział ok. ${krotnie(Math.sqrt(10))} węższy.`,
    `Połowa 90% przedziału: ${Z3_OPTIONS.map((n, i) => `${fmtInt(n)} → ${fmtFixed(Z3_HW[i], 2)} ms`).join(', ')}. Przy prawdziwym zerze górny koniec ląduje pod marginesem w ponad połowie badań, gdy połowa przedziału jest mniejsza od ${M} ms.`,
  ],
  explanation: `Moc „nie gorzej niż” przy prawdziwej różnicy 0: ${Z3_OPTIONS.map((n, i) => `${fmtInt(n)} → ${fmtPct(Z3_POWER[i])}`).join(', ')}. Ponad połowę przekracza dopiero przy ${fmtInt(Z3_TRUE)}.`,
  demo: z3Demo,
  reveal: (answer) => {
    const i = Z3_OPTIONS.findIndex((n) => String(n) === String(answer));
    const truthText = `${fmtInt(Z3_TRUE)} sesji (moc ${fmtPct(Z3_POWER[Z3_OPTIONS.indexOf(Z3_TRUE)])})`;
    if (Z3_OPTIONS[i] === Z3_TRUE) return { truthText, verdict: 'trafione', comment: `Tak: połowa 90% przedziału (${fmtFixed(Z3_HW[i], 2)} ms) jest już mniejsza od marginesu.` };
    if (i >= 0 && Z3_OPTIONS[i] > Z3_TRUE) return { truthText, verdict: 'blisko', comment: `Przy ${fmtInt(Z3_OPTIONS[i])} moc to ${fmtPct(Z3_POWER[i])}, ale większość badań wykazuje bezpieczeństwo już przy ${fmtInt(Z3_TRUE)}.` };
    const k = Math.max(0, i);
    return { truthText, verdict: 'daleko', comment: `Przy ${fmtInt(Z3_OPTIONS[k])} moc to tylko ${fmtPct(Z3_POWER[k])}: przedział ±${fmtFixed(Z3_HW[k], 2)} ms jest wciąż szerszy niż margines.` };
  },
  samples: { correct: String(Z3_TRUE), wrong: String(Z3_OPTIONS[1]) },
};

const NA = analyzeStudy(NAIVE);
const P_N = fmtNum(r2(NA.pTwo), 2);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '7.12-z4', title: 'Raport z wdrożenia',
  prompt: 'Wskaż błędne fragmenty raportu.',
  context: `Raport z wdrożenia buildu ${BUILD_NEW} w Arenie (czas klatki, po − przed).`,
  segments: [
    { id: 's1', text: `Przed badaniem ustaliliśmy margines: +${M} ms (${fmtPct(FPS_DROP)} FPS).`, isError: false, why: 'Dobrze: margines z wymagania produktu, ustalony z góry.' },
    { id: 's2', text: `Zebraliśmy ${fmtInt(NAIVE.n)} sesji na grupę.`, isError: false, why: 'Sam fakt jest poprawny, choć to za mało, żeby wykazać „nie gorzej niż”.' },
    { id: 's3', text: `Test różnicy: p = ${P_N}, więc wykazaliśmy, że build nie pogarsza wydajności.`, isError: true, why: 'Brak istotnej różnicy to nie dowód braku pogorszenia; zwykły test na to pytanie nie odpowiada.' },
    { id: 's4', text: `90% przedział ${range2(NA.lo90, NA.hi90)} ms przekracza margines, więc bezpieczeństwa nie wykazano.`, isError: false, why: 'Dobrze: górny koniec 90% przedziału leży ponad marginesem.' },
    { id: 's5', text: 'Skoro przedział przekracza margines, build pogarsza wydajność.', isError: true, why: 'Przedział obejmuje też zero i poprawę: wynik jest nierozstrzygnięty, a nie „gorzej”.' },
  ],
  correctReasoning: `Margines +${M} ms ustalony z góry. Przy ${fmtInt(NAIVE.n)} sesjach na grupę 90% przedział ${range2(NA.lo90, NA.hi90)} ms przekracza margines, więc „nie gorzej niż” nie wykazano. Zero też leży w przedziale, więc pogorszenia również nie wykazano: wynik nierozstrzygnięty, potrzeba więcej danych.`,
  hints: [
    'Są dwa błędy. Jeden myli „nie wykazano różnicy” z „wykazano brak różnicy”.',
    'Drugi myli „nie wykazano bezpieczeństwa” z „wykazano szkodę”.',
    's3: p zwykłego testu nie mówi nic o marginesie. s5: przedział obejmuje zero, więc pogorszenie też nie jest wykazane.',
  ],
  explanation: 'Gdy przedział przekracza margines i obejmuje zero, wynik jest nierozstrzygnięty: ani bezpieczeństwa, ani pogorszenia nie wykazano.',
  samples: { correct: ['s3', 's5'], wrong: ['s3', 's4'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
