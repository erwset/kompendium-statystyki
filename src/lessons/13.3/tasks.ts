/** Lekcja 13.3 — zadania. */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { gammaDist } from '../../stats/dist';
import { AXIS_DRAFT, CI_HI, CI_LO, DIFF, GAMMA_SHAPE, LOAD_DIFF, LOAD_MARGIN, N_GROUP, RATE_BEFORE, RATE_HOLD, SD_HOLD, SE_ONE, Z_CI, lookShrink, overlapOf, trueShrink } from './model';
import { CAM_TASK, TASK_RECT, barsChart, fmtRate, fmtSe, scene, whiskChart } from './scene';

// ── zadanie 1: obcięta oś w nowym przebraniu ──
export const Z1 = { before: 20.4, after: 19.1, start: 18, top: 21 } as const;
const Z1_LOOK = lookShrink(Z1.after, Z1.before, Z1.start) * 100, Z1_TRUE = trueShrink(Z1.after, Z1.before) * 100;
const Z1_RATIO = ((Z1.after - Z1.start) / (Z1.before - Z1.start)) * 100;
const hA = fmtNum(Z1.after - Z1.start, 1), hB = fmtNum(Z1.before - Z1.start, 1);
const z1Demo: Demo<Record<string, never>> = {
  params: [], init: () => ({}),
  view: () => scene(barsChart(TASK_RECT, { start: Z1.start, top: Z1.top, values: [Z1.before, Z1.after], names: ['przed', 'po'], axisTitle: 'średni czas klatki [ms]' }), `Wykres z raportu: słupki średniego czasu klatki, oś od ${fmtNum(Z1.start)} ms.`, CAM_TASK),
};
const z1: NumericTask = {
  kind: 'liczbowe', id: '13.3-z1', title: 'Jak wygląda obcięta oś', unit: '%',
  prompt: `Raport ma słupki średniego czasu klatki: ${fmtRate(Z1.before)} ms przed i ${fmtRate(Z1.after)} ms po; oś zaczyna się od ${fmtNum(Z1.start)} ms. **O ile procent krótszy wygląda słupek „po”?** Podaj z jednym miejscem po przecinku.`,
  answer: Z1_LOOK, tolerance: 0.3, answerText: `${fmtFixed(Z1_LOOK, 1)}%`,
  mistakes: [
    { value: Z1_TRUE, message: 'To prawdziwy spadek, policzony z wartości. Pytanie jest o to, jak spadek wygląda na rysunku z uciętą osią.' },
    { value: Z1_RATIO, message: 'To stosunek wysokości słupków na rysunku. Pytanie jest o to, o ile słupek jest krótszy: od jedynki odejmij ten stosunek.' },
  ],
  hints: [
    'Na rysunku widać tylko część słupka nad początkiem osi.',
    `Wysokości na rysunku: przed ${fmtRate(Z1.before)} − ${fmtNum(Z1.start)} = ${hB}, po ${fmtRate(Z1.after)} − ${fmtNum(Z1.start)} = ${hA}.`,
    `wygląda na = 1 − ${hA} / ${hB} = ${fmtFixed(Z1_LOOK / 100, 3)}, czyli ${fmtFixed(Z1_LOOK, 1)}%`,
  ],
  solution: [
    'wygląda na = 1 − (wartość mniejsza − początek osi) / (wartość większa − początek osi)',
    `= 1 − (${fmtRate(Z1.after)} − ${fmtNum(Z1.start)}) / (${fmtRate(Z1.before)} − ${fmtNum(Z1.start)}) = 1 − ${hA} / ${hB} = ${fmtFixed(Z1_LOOK / 100, 3)}, czyli ${fmtFixed(Z1_LOOK, 1)}%`,
    `Prawdziwy spadek to tylko (${fmtRate(Z1.before)} − ${fmtRate(Z1.after)}) / ${fmtRate(Z1.before)}, czyli ${fmtFixed(Z1_TRUE, 1)}%.`,
  ],
  explanation: `Rysunek z osią od ${fmtNum(Z1.start)} ms mówi „ponad połowa mniej”, a liczby mówią kilka procent. Słupki zawsze od zera.`,
  demo: z1Demo,
  samples: { correct: fmtFixed(Z1_LOOK, 1), wrong: fmtFixed(Z1_TRUE, 1) },
};

// ── zadanie 2: co pokazują wąsy ──
const CI1 = Z_CI * SE_ONE;
const G = gammaDist(GAMMA_SHAPE, RATE_HOLD / GAMMA_SHAPE), P_LO = G.quantile(0.025), P_HI = G.quantile(0.975);
const z2: ChoiceTask = {
  kind: 'wybor', id: '13.3-z2', title: 'Co pokazują wąsy',
  prompt: `Na wykresie grupa ${fmtInt(N_GROUP)} graczy ma średnią ${fmtRate(RATE_HOLD)} przycięcia na godzinę i wąsy ±${fmtFixed(CI1, 2)}. Rozrzut między graczami to ${fmtRate(SD_HOLD)}. **Co pokazują wąsy?**`,
  options: [
    { id: 'ci', text: `przedział 95% dla średniej (${fmtFixed(Z_CI, 2)} × ${fmtRate(SD_HOLD)} / √${fmtInt(N_GROUP)})`, correct: true, why: `Tak: ${fmtFixed(Z_CI, 2)} × ${fmtSe(SE_ONE)} = ${fmtFixed(CI1, 2)}. To niepewność średniej, nie rozrzut graczy.` },
    { id: 'sd', text: 'odchylenie standardowe graczy', correct: false, why: `Kusi, bo to najczęstszy domyślny wąs w programach do wykresów. Ale odchylenie to rozrzut graczy, więc wąs miałby ±${fmtRate(SD_HOLD)}.` },
    { id: 'se', text: 'błąd standardowy średniej', correct: false, why: `Kusi, bo to też niepewność średniej i liczba jest blisko. Ale błąd standardowy to ${fmtRate(SD_HOLD)} / √${fmtInt(N_GROUP)} = ${fmtSe(SE_ONE)}, prawie dwa razy mniej niż wąs.` },
    { id: 'gracze', text: 'przedział, w którym jest 95% graczy', correct: false, why: `Kusi, bo „95%” brzmi podobnie. Ale taki przedział dotyczy pojedynczych graczy, nie średniej — przy tym rozkładzie sięga od ok. ${fmtFixed(P_LO, 1)} do ok. ${fmtFixed(P_HI, 0)} przycięć na godzinę ([[przedział predykcji]], lekcja 6.14).` },
  ],
  hints: [
    'Porównaj długość wąsa z rozrzutem graczy: jest dużo krótszy, więc nie opisuje pojedynczych graczy.',
    `Błąd standardowy średniej = rozrzut / √liczba graczy = ${fmtRate(SD_HOLD)} / √${fmtInt(N_GROUP)} = ${fmtSe(SE_ONE)}.`,
    `${fmtFixed(Z_CI, 2)} × ${fmtSe(SE_ONE)} = ${fmtFixed(CI1, 2)} — to długość wąsa, więc to przedział 95% dla średniej.`,
  ],
  explanation: `Trzy możliwe wąsy różnią się kilkadziesiąt razy: ±${fmtRate(SD_HOLD)}, ±${fmtSe(SE_ONE)}, ±${fmtFixed(CI1, 2)}. Dlatego każdy [[słupek błędu]] musi mieć podpis, co pokazuje.`,
  samples: { correct: ['ci'], wrong: ['se'] },
};

// ── zadanie 3: predykcja p przy nakładających się przedziałach ──
export const Z3_EFFECT = -0.55;
const OV3 = overlapOf(Z3_EFFECT);
/** Trafione: w granicach dokładności odczytu z suwaka (krok 0,005) wokół prawdziwego p ≈ 0,0139: na suwaku 0,010–0,020. */
export const P_TOL = 0.0065;
export function pVerdict(guess: number): 'trafione' | 'blisko' | 'daleko' {
  if (guess >= 0.05) return 'daleko';            // „nakładają się, więc nieistotne” — nazwana pomyłka
  return Math.abs(guess - OV3.p) <= P_TOL ? 'trafione' : 'blisko';
}
const z3: PredictTask = {
  kind: 'predykcja', id: '13.3-z3', title: 'Nakładają się — a p?',
  prompt: `Pokaz nakładania: efekt ${fmtFixed(Z3_EFFECT, 2)}, po ${fmtInt(N_GROUP)} graczy w grupie, rozrzut ${fmtNum(SD_HOLD)}. Przedziały 95% grup na scenie zachodzą na siebie. **Jaka będzie wartość p dla różnicy?**`,
  input: { type: 'slider', min: 0, max: 0.5, step: 0.005, format: (v) => fmtFixed(v, 3) },
  hints: [
    'O różnicy rozstrzyga przedział różnicy, nie zachodzenie przedziałów grup.',
    `Błąd różnicy = ${fmtNum(SD_HOLD)} × √(2 / ${fmtInt(N_GROUP)}) = ${fmtSe(OV3.se)}; ile takich błędów mieści się w różnicy?`,
    `${fmtFixed(-Z3_EFFECT, 2)} / ${fmtSe(OV3.se)} = ${fmtFixed(-Z3_EFFECT / OV3.se, 2)} błędu; szansa na wynik co najmniej tak daleki od zera w obie strony to ok. ${fmtP(OV3.p)}.`,
  ],
  explanation: 'Przedziały grup zachodzą, a mimo to różnica jest istotna: przedział różnicy jest węższy niż suma dwóch przedziałów grup.',
  demo: { params: [], init: () => ({}), view: () => scene(whiskChart(TASK_RECT, { effect: Z3_EFFECT, n: N_GROUP, kind: 'ci', names: ['build 1.6', 'ze zmianą'] }), 'Dwie grupy z przedziałami 95%; pomarańczowy pas: część wspólna.', CAM_TASK) },
  reveal: (answer) => {
    const g = Number(answer), verdict = pVerdict(g);
    return { truthText: fmtP(OV3.p), verdict,
      comment: verdict === 'daleko' ? 'To intuicja „nakładają się, więc nieistotne”. Przedział różnicy (lekcja 7.6) nie obejmuje zera, więc p jest poniżej 0,05.'
        : verdict === 'blisko' ? (g > OV3.p ? 'Dobry kierunek: różnica jest istotna. Rachunek daje jednak mniejsze p, bo różnica to prawie dwa i pół błędu.' : 'Dobry kierunek, ale p jest większe: różnica to niecałe dwa i pół błędu, a nie trzy czy cztery.')
          : 'Tak. Nakładanie się przedziałów grup nie znaczy, że różnicy nie ma (lekcja 7.6).' };
  },
  samples: { correct: 0.015, wrong: 0.2 },
};

// ── zadanie 4: wykres do pytania ──
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '13.3-z4', title: 'Wykres do pytania',
  prompt: 'Dobierz do każdego pytania decydenta wykres, który na nie odpowiada.',
  options: [
    { id: 'efekt', label: 'wykres różnicy z przedziałem i progiem' },
    { id: 'punkty', label: 'punkty jednostek z pudełkiem' },
    { id: 'linia', label: 'linia dzienna z pełną historią i datami wdrożeń' },
    { id: 'slupki', label: 'słupki od zera' },
  ],
  scenarios: [
    { id: 'a', text: 'Czy efekt przekracza próg ważności?', correct: 'efekt', why: 'Decyzja zależy od położenia przedziału różnicy względem zera i progu; ten wykres pokazuje oba naraz.' },
    { id: 'b', text: 'Czy poprawa objęła wszystkich graczy, czy tylko najgorszych?', correct: 'punkty', why: 'Odpowiedź leży w rozkładzie: czy przesunęła się mediana i dolna część pudełka, czy tylko górny ogon.' },
    { id: 'c', text: 'Czy spadek zaczął się w dniu wdrożenia, czy wcześniej?', correct: 'linia', why: 'Trzeba widzieć okres przed zmianą i datę wdrożenia; okno zaczęte w dniu wdrożenia ukryłoby wcześniejszy trend.' },
    { id: 'd', text: 'Jaki udział czasu gry ma każda strefa?', correct: 'slupki', why: 'Udziały porównuje się długościami, a długość słupka koduje wartość tylko od zera.' },
  ],
  hints: [
    'Najpierw ustal, czy pytanie dotyczy różnicy, rozkładu, czasu czy udziałów.',
    'Rozkład pokazują punkty z pudełkiem, czas — linia, udziały — słupki.',
    'a → różnica z przedziałem i progiem; b → punkty z pudełkiem; c → linia dzienna z pełną historią; d → słupki od zera.',
  ],
  explanation: 'Wykres dobiera się do pytania decyzyjnego: każdy z czterech pokazuje dokładnie tę jedną rzecz, od której zależy odpowiedź.',
  samples: { correct: { a: 'efekt', b: 'punkty', c: 'linia', d: 'slupki' }, wrong: { a: 'slupki', b: 'punkty', c: 'linia', d: 'efekt' } },
};

// ── zadanie 5: znajdź błędy w szkicu raportu ──
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.3-z5', title: 'Pierwszy szkic raportu',
  prompt: 'Wskaż zdania, których nie wolno zostawić w raporcie dla producenta.',
  context: `Test: losowy podział graczy na słabym sprzęcie w Arenie, dwa tygodnie, po ${fmtInt(N_GROUP)} graczy w grupie. Wynik: ${fmtRate(RATE_HOLD + DIFF)} przycięcia na godzinę z buildem 1.7 wobec ${fmtRate(RATE_HOLD)} z buildem 1.6.`,
  segments: [
    { id: 's1', text: `Build 1.7 obniżył przycięcia prawie do zera (wykres: oś od ${fmtNum(AXIS_DRAFT, 1)}).`, isError: true, why: `Obcięta oś: słupek buildu 1.7 wygląda na prawie zerowy, a prawdziwy spadek to ${fmtPct(-DIFF / RATE_HOLD, 0)}.` },
    { id: 's2', text: `Różnica ${fmtNum(DIFF, 1)} na godzinę (95%: ${fmtFixed(CI_LO, 1)} … ${fmtFixed(CI_HI, 1)}), losowy podział 50/50.`, isError: false, why: 'Efekt z jednostką, przedziałem i metodą — dokładnie to, co powinno być w części 2.' },
    { id: 's3', text: 'Słupki na wykresie pokazują niepewność.', isError: true, why: `Bez podpisu, jaka niepewność; w tym szkicu wąsy to odchylenie ±${fmtRate(SD_HOLD)} — rozrzut graczy, nie niepewność średniej.` },
    { id: 's4', text: 'Od wydania buildu 1.6 przycięcia stale spadają.', isError: true, why: `Okno zaczyna się w najgorszym punkcie. Pełna historia: przed buildem 1.6 było ${fmtRate(RATE_BEFORE)} na godzinę.` },
    { id: 's5', text: `Ładowanie wydłużyło się o ${fmtNum(LOAD_DIFF)} s, w granicy ${fmtNum(LOAD_MARGIN)} s.`, isError: false, why: 'Zabezpieczenie podane z liczbą i z granicą z planu — to ograniczenie, które decydent powinien znać.' },
    { id: 's6', text: 'Wynik dotyczy wszystkich graczy Stacji.', isError: true, why: 'Test objął tylko słaby sprzęt w Arenie; uogólnienie na wszystkich graczy to brak ograniczeń w raporcie.' },
  ],
  correctReasoning: `„Build 1.7 zmniejsza przycięcia na słabym sprzęcie w Arenie o ${fmtNum(-DIFF, 1)} na godzinę (95%: ${fmtFixed(-CI_HI, 1)}–${fmtFixed(-CI_LO, 1)}), losowy podział 50/50, dwa tygodnie. Wykres: różnica z przedziałem i progiem, wąsy podpisane jako przedział 95%. Pełna historia: przed buildem 1.6 było ${fmtRate(RATE_BEFORE)}. Koszt: ładowanie +${fmtNum(LOAD_DIFF)} s w granicy ${fmtNum(LOAD_MARGIN)} s. Wynik dotyczy tylko słabego sprzętu w Arenie.”`,
  hints: [
    'Sprawdź każdy wykres: od czego zaczyna się oś, co pokazują wąsy, od kiedy biegnie czas.',
    'Kogo dotyczył test? Czy raport mówi o kimś więcej?',
    'Błędne: s1 (obcięta oś), s3 (wąsy bez podpisu), s4 (okno od najgorszego punktu), s6 (uogólnienie poza próbę).',
  ],
  explanation: 'Cztery zdania przekłamują bez jednej fałszywej liczby: obcięta oś, niepodpisane wąsy, okno dobrane pod tezę i uogólnienie poza test. Dwa pozostałe to wzorcowe części 2 i 4.',
  samples: { correct: ['s1', 's3', 's4', 's6'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
