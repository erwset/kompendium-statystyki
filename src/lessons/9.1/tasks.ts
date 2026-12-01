/**
 * Zadania 9.1: dno ręcznie (Tunel, manipulacja z miską), przewidywanie z prostej (Taras),
 * szósta sesja w środku chmury (predykcja na scenie), co znaczy nachylenie (wybór), raport do poprawy (znajdź błąd).
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { mean } from '../../stats/describe';
import { DEFAULT_PAIR } from '../../world';
import {
  T1_ICPT, T1_SLOPE, T1_TOL, TARAS_AT, TARAS_X, TARAS_Y, TUNEL_X, TUNEL_Y, UNIT, X5, Y5, bowl, fit, r2, sse, t1Grid, t1Ok, trueIntercept, trueSlope,
} from './model';
import { BOWL5, CAM_3D_FLAT, CAM_FRONT, CH5, CH_TUNEL, axes, bowlActors, dots, lineSeries, segments, squares, sx, sy, type BowlBox } from './scene';

const list = (xs: readonly number[]): string => fmtList(xs.map((v) => fmtNum(v)));

// ───────────── 1. dno ręcznie (Tunel) ─────────────

const T1 = t1Grid();
const TFIT = fit(TUNEL_X, TUNEL_Y), TMX = mean(TUNEL_X), TMY = mean(TUNEL_Y);
const T1_BOWL: BowlBox = { ...BOWL5, aDom: [T1_ICPT.min, T1_ICPT.max], bDom: [T1_SLOPE.min, T1_SLOPE.max] };
const T1_GRID = bowl(TUNEL_X, TUNEL_Y, T1_BOWL.aDom, T1_BOWL.bDom);
const T1_CAP = 30;
const tunelTitle = 'awatary w kadrze';

interface T1State { a: number; b: number; i: number; j: number; v: number; min: number }
const t1Demo: Demo<T1State> = {
  params: [
    { id: 'nachylenie', label: 'nachylenie (ms na awatara)', kind: 'slider', default: 0, min: T1_SLOPE.min, max: T1_SLOPE.max, step: T1_SLOPE.step, format: (v) => fmtFixed(v, 2) },
    { id: 'przesuniecie', label: 'przesunięcie (ms)', kind: 'slider', default: TMY, min: T1_ICPT.min, max: T1_ICPT.max, step: T1_ICPT.step, format: (v) => `${fmtFixed(v, 2)} ms` },
  ],
  init: (env) => {
    const i = Math.round((Number(env.params.nachylenie ?? 0) - T1_SLOPE.min) / T1_SLOPE.step);
    const j = Math.round((Number(env.params.przesuniecie ?? TMY) - T1_ICPT.min) / T1_ICPT.step);
    return { a: r2(T1_ICPT.min + j * T1_ICPT.step), b: r2(T1_SLOPE.min + i * T1_SLOPE.step), i, j, v: T1.sums[i][j], min: T1.min };
  },
  view: (s) => {
    const c = CH_TUNEL, v = sse(TUNEL_X, TUNEL_Y, s.a, s.b);
    const actors: ActorSpec[] = [
      ...axes(c, tunelTitle, undefined, 1), dots(c, TUNEL_X, TUNEL_Y, { info: (k) => `pomiar ${k + 1}: ${fmtInt(TUNEL_X[k])} awatarów, ${fmtNum(TUNEL_Y[k])} ms` }),
      { kind: 'lines', id: 'prosta', series: [lineSeries(c, s.a, s.b, 'p', 'orange')] },
      segments(c, TUNEL_X, TUNEL_Y, s.a, s.b), ...squares(c, TUNEL_X, TUNEL_Y, s.a, s.b),
      ...bowlActors(T1_BOWL, T1_GRID, T1_CAP, `wyżej niż ${fmtInt(T1_CAP)}`, { a: s.a, b: s.b, v }),
    ];
    return { camera: CAM_3D_FLAT, actors, caption: 'Z przodu prosta i kwadraty, z tyłu miska z kulką bieżącego ustawienia.' };
  },
  readouts: (s) => [{ label: 'suma kwadratów odstępów teraz', text: fmtFixed(s.v / 10000, 2), value: s.v / 10000, strong: true }],
  intro: 'Ustaw nachylenie i przesunięcie. Odczyt pokazuje sumę kwadratów bieżącej prostej.',
};
const t1: ManipulationTask = {
  kind: 'manipulacja', id: '9.1-z1', title: 'Znajdź dno ręcznie',
  prompt: `Tunel, ${fmtInt(TUNEL_X.length)} pomiary: awatary w kadrze ${list(TUNEL_X)}; czas klatki ${list(TUNEL_Y)} ms (w tej samej kolejności). **Ustaw suwaki tak, żeby suma kwadratów odstępów była najwyżej o ${fmtInt(T1_TOL)}% większa od najmniejszej możliwej.**`,
  demo: t1Demo,
  check: (state) => {
    const s = state as T1State, ok = t1Ok(s.v, s.min), now = fmtFixed(s.v / 10000, 2);
    return ok
      ? { ok, status: `Suma teraz ${now} — jesteś na dnie (najwyżej ${fmtInt(T1_TOL)}% nad najmniejszą możliwą).` }
      : { ok, status: `Suma teraz ${now} — dno jest niżej (to ${fmtPct(s.v / s.min - 1, 1)} powyżej dna).` };
  },
  hints: [
    `Najpierw ustaw nachylenie, potem dopasuj przesunięcie tak, żeby prosta szła przez środek chmury (${fmtNum(TMX)}; ${fmtNum(TMY)}).`,
    `Środek chmury to (${fmtNum(TMX)}; ${fmtNum(TMY)}), więc przesunięcie = ${fmtNum(TMY)} − ${fmtNum(TMX)} × nachylenie. Zostaje znaleźć nachylenie.`,
    `nachylenie = suma iloczynów odchyleń / suma kwadratów odchyleń x = ${fmtNum(TFIT.sxy)} / ${fmtNum(TFIT.sxx)} = ${fmtFixed(TFIT.slope, 2)}; przesunięcie = ${fmtNum(TMY)} − ${fmtFixed(TFIT.slope, 2)} × ${fmtNum(TMX)} = ${fmtFixed(TFIT.intercept, 2)}.`,
  ],
  explanation: `Dno: nachylenie ${fmtNum(TFIT.sxy)} / ${fmtNum(TFIT.sxx)} = ${fmtFixed(TFIT.slope, 2)}, przesunięcie ${fmtNum(TMY)} − ${fmtFixed(TFIT.slope, 2)} × ${fmtNum(TMX)} = ${fmtFixed(TFIT.intercept, 2)}, suma na dnie ${fmtFixed(TFIT.sse, 2)}. Warunek spełniają tylko trzy ustawienia: nachylenie ${fmtFixed(TFIT.slope, 2)} i przesunięcie o krok suwaka wokół ${fmtFixed(TFIT.intercept, 2)}. Dolina jest wąska i pochyła, więc po zmianie nachylenia zawsze trzeba poprawić przesunięcie.`,
  samples: { correct: { nachylenie: r2(TFIT.slope), przesuniecie: r2(TFIT.intercept) }, wrong: { nachylenie: r2(TFIT.slope), przesuniecie: r2(TFIT.intercept + 0.1) } },
};

// ───────────── 2. przewidywanie z prostej (Taras) ─────────────

const AF = fit(TARAS_X, TARAS_Y), AMX = mean(TARAS_X), AMY = mean(TARAS_Y);
const ADX = TARAS_X.map((v) => v - AMX), ADY = TARAS_Y.map((v) => v - AMY);
const A_ANS = AF.intercept + AF.slope * TARAS_AT;
const t2: NumericTask = {
  kind: 'liczbowe', id: '9.1-z2', title: 'Przewidywanie na Tarasie', unit: 'ms',
  prompt: `Taras, ${fmtInt(TARAS_X.length)} sesje: obiekty w kadrze (setki) ${list(TARAS_X)}; czas klatki ${list(TARAS_Y)} ms (w tej samej kolejności). **Ile ms przewiduje prosta regresji dla ${fmtInt(TARAS_AT * UNIT)} obiektów?**`,
  answer: A_ANS, tolerance: 0.05, answerText: `${fmtNum(A_ANS, 2)} ms`,
  mistakes: [
    { value: AF.slope, message: 'To nachylenie. Przewidywanie = przesunięcie + nachylenie × x.' },
    { value: AMY, message: 'To średni czas klatki — pomija obiekty w kadrze.' },
    { value: AF.slope * TARAS_AT, message: 'To samo nachylenie × x, bez przesunięcia.' },
  ],
  hints: [
    'Policz średnie obu kolumn i odchylenia od nich.',
    `Średnie: ${fmtNum(AMX)} i ${fmtNum(AMY)}. Nachylenie = ${fmtNum(AF.sxy)} / ${fmtNum(AF.sxx)} = ${fmtNum(AF.slope, 2)}, przesunięcie = ${fmtNum(AMY)} − ${fmtNum(AF.slope, 2)} × ${fmtNum(AMX)} = ${fmtNum(AF.intercept, 2)}.`,
    `przewidywanie = ${fmtNum(AF.intercept, 2)} + ${fmtNum(AF.slope, 2)} × ${fmtNum(TARAS_AT)} = ${fmtNum(A_ANS, 2)} ms`,
  ],
  solution: [
    `Średnie: obiekty ${fmtNum(AMX)}, czas ${fmtNum(AMY)} ms. Odchylenia x: ${list(ADX)}; odchylenia y: ${list(ADY)}.`,
    `Suma iloczynów odchyleń = ${fmtNum(AF.sxy)}, suma kwadratów odchyleń x = ${fmtNum(AF.sxx)}; nachylenie = ${fmtNum(AF.sxy)} / ${fmtNum(AF.sxx)} = ${fmtNum(AF.slope, 2)}.`,
    `przesunięcie = ${fmtNum(AMY)} − ${fmtNum(AF.slope, 2)} × ${fmtNum(AMX)} = ${fmtNum(AF.intercept, 2)}`,
    `przewidywanie = ${fmtNum(AF.intercept, 2)} + ${fmtNum(AF.slope, 2)} × ${fmtNum(TARAS_AT)} = ${fmtNum(A_ANS, 2)} ms`,
  ],
  explanation: `Prosta ${fmtNum(AF.intercept, 2)} + ${fmtNum(AF.slope, 2)} × x; dla ${fmtInt(TARAS_AT * UNIT)} obiektów (x = ${fmtNum(TARAS_AT)}) daje ${fmtNum(A_ANS, 2)} ms. Szybciej: środek chmury (${fmtNum(AMX)}; ${fmtNum(AMY)}) plus nachylenie razy ${fmtNum(TARAS_AT - AMX)} setki.`,
  demo: { params: [], init: () => ({}), view: () => ({ camera: CAM_FRONT, actors: [...axes(CH_TUNEL), dots(CH_TUNEL, TARAS_X, TARAS_Y)], caption: 'Cztery sesje z Tarasu.' }) },
  samples: { correct: fmtNum(A_ANS, 2), wrong: fmtNum(AMY) },
};

// ───────────── 3. szósta sesja w środku chmury ─────────────

const F5 = fit(X5, Y5), MX = mean(X5), MY = mean(Y5);
interface T3State { x6: number }
const slope6 = (x6: number): number => fit([...X5, x6], [...Y5, MY]).slope;
const t3Demo: Demo<T3State> = {
  params: [{ id: 'x6', label: 'położenie nowej sesji (setki obiektów)', kind: 'slider', default: MX, min: 1, max: 9, step: 0.5, format: (v) => fmtNum(v, 1) }],
  init: (env) => ({ x6: Number(env.params.x6 ?? MX) }),
  view: (s) => {
    const c = CH5, f6 = fit([...X5, s.x6], [...Y5, MY]);
    return {
      camera: CAM_FRONT,
      actors: [
        ...axes(c), dots(c, X5, Y5),
        { kind: 'blocks', id: 'nowa', shape: 'sphere', items: [{ key: 'n', pos: [sx(c, s.x6), sy(c, MY), 0.1], size: 0.38, color: 'accent', tags: ['nowa'], info: `nowa sesja: ${fmtInt(s.x6 * UNIT)} obiektów, ${fmtNum(MY)} ms` }] },
        { kind: 'lines', id: 'prosta', series: [lineSeries(c, F5.intercept, F5.slope, 'stara', 'orangeSoft', { width: 2 }), lineSeries(c, f6.intercept, f6.slope, 'nowa', 'orange')] },
        { kind: 'labels', id: 'podpisy', items: [{ key: 'n', pos: [c.x0 + 0.3, c.y0 + c.h - 0.4, 0], text: `nachylenie: ${fmtFixed(F5.slope, 2)} → ${fmtFixed(f6.slope, 2)}`, style: 'value', color: 'orange', anchor: 'left' }] },
      ],
      caption: 'Jasna prosta: pięć sesji; wyraźna: z nową sesją (kulka wyróżniona).',
    };
  },
  readouts: (s) => [
    { label: 'nachylenie z pięciu sesji', text: fmtFixed(F5.slope, 2), value: F5.slope },
    { label: 'nachylenie z sześciu sesji', text: fmtFixed(slope6(s.x6), 2), value: slope6(s.x6), strong: true },
  ],
  intro: 'Przesuń nową sesję w bok: daleko od środka chmury ta sama sesja przechyla prostą.',
};
const t3: PredictTask = {
  kind: 'predykcja', id: '9.1-z3', title: 'Szósta sesja w środku chmury',
  prompt: `Pięć sesji z kroków, prosta ${fmtFixed(F5.intercept, 2)} + ${fmtFixed(F5.slope, 2)} × x. Dokładamy szóstą sesję dokładnie w środku chmury: ${fmtInt(MX * UNIT)} obiektów, ${fmtNum(MY)} ms. **Co stanie się z nachyleniem?**`,
  input: { type: 'choice', options: [
    { id: 'wzrosnie', text: 'wzrośnie' }, { id: 'spadnie', text: 'spadnie' }, { id: 'bez', text: 'nie zmieni się' }, { id: 'ziarno', text: 'zależy od ziarna' }] },
  hints: [
    'Nachylenie liczymy z odchyleń od środka chmury.',
    'Ile wynoszą odchylenia x i y sesji, która leży dokładnie w środku chmury?',
    `Odchylenia nowej sesji to 0 i 0: dokłada 0 do sumy iloczynów i 0 do sumy kwadratów x, a średnie się nie zmieniają. Nachylenie zostaje ${fmtNum(F5.sxy)} / ${fmtNum(F5.sxx)} = ${fmtFixed(F5.slope, 2)}.`,
  ],
  explanation: `Sesja w środku chmury ma odchylenia 0 i 0, więc nie zmienia ani sumy iloczynów (${fmtNum(F5.sxy)}), ani sumy kwadratów x (${fmtNum(F5.sxx)}). Nachylenie zostaje ${fmtFixed(F5.slope, 2)}, przesunięcie ${fmtFixed(F5.intercept, 2)}. Ta sama sesja daleko od środka przechyliłaby prostą — przesuń ją suwakiem (więcej w lekcji 9.5).`,
  demo: t3Demo,
  reveal: (answer, state) => {
    const d = slope6((state as T3State).x6) - F5.slope;
    const truth = d > 1e-9 ? 'wzrosnie' : d < -1e-9 ? 'spadnie' : 'bez';
    const label: Record<string, string> = { wzrosnie: 'wzrośnie', spadnie: 'spadnie', bez: 'nie zmieni się' };
    const comment: Record<string, string> = {
      wzrosnie: 'Kusi, bo nowa sesja dokłada danych. Ale liczy się jej odchylenie od środka chmury, a ono wynosi zero.',
      spadnie: 'Kusi, bo nowa sesja leży niżej niż ostatnie. Ale liczy się jej odchylenie od środka chmury, a ono wynosi zero.',
      bez: 'Tak: odchylenia 0 i 0 nie dokładają nic do żadnej z sum.',
      ziarno: 'Tu nic nie jest losowane: pięć sesji i nowa sesja to stałe liczby, więc wynik jest jeden.',
    };
    return { truthText: `nachylenie ${label[truth]}: ${fmtFixed(F5.slope, 2)} → ${fmtFixed(slope6((state as T3State).x6), 2)}`, verdict: answer === truth ? 'trafione' : 'daleko', comment: comment[String(answer)] ?? comment.ziarno };
  },
  samples: { correct: 'bez', wrong: 'spadnie' },
};

// ───────────── 4. co znaczy nachylenie ─────────────

const t4: ChoiceTask = {
  kind: 'wybor', id: '9.1-z4', title: 'Co mówi ta prosta',
  prompt: `Prosta: czas klatki = ${fmtFixed(F5.intercept, 2)} + ${fmtFixed(F5.slope, 2)} × obiekty (setki), z pięciu sesji z kroków (od ${fmtInt(X5[0] * UNIT)} do ${fmtInt(X5[X5.length - 1] * UNIT)} obiektów). **Które zdanie jest poprawne?**`,
  options: [
    { id: 'srednio', text: `Sesje ze 100 obiektami więcej mają w tych danych średnio o ${fmtFixed(F5.slope, 2)} ms dłuższą klatkę.`, correct: true, why: 'Tak: nachylenie porównuje sesje, które różnią się liczbą obiektów, i mówi o przeciętnej różnicy w tych danych.' },
    { id: 'kazda', text: `Każda sesja zwolni o ${fmtFixed(F5.slope, 2)} ms, jeśli dodamy jej 100 obiektów.`, correct: false, why: 'Kusi, bo tak brzmi nachylenie. Ale prosta porównuje różne sesje, a nie mówi, co się stanie po zmianie w jednej z nich — to pytanie o przyczynę (lekcje 9.4 i 11.1).' },
    { id: 'pusta', text: `Pusta Arena (0 obiektów) renderuje się w ${fmtFixed(F5.intercept, 2)} ms.`, correct: false, why: 'Kusi, bo to przesunięcie, czyli przewidywanie przy x = 0. Ale przy zerze obiektów nie było żadnych danych — to przedłużenie prostej poza dane (pułapka 2).' },
    { id: 'zawsze', text: 'Nachylenie zawsze równa się korelacji.', correct: false, why: `Kusi, bo tu oba wynoszą ${fmtFixed(F5.slope, 2)}. Ale nachylenie = korelacja × odchylenie y / odchylenie x; równość zachodzi tylko przy równych odchyleniach x i y.` },
  ],
  hints: [
    'Czym różni się „sesje z większą liczbą obiektów” od „gdy dodamy obiekty”?',
    `Gdzie leżą dane na osi x? Najmniej obiektów miała sesja z ${fmtInt(X5[0] * UNIT)} obiektami.`,
    'Poprawne jest tylko zdanie o przeciętnej różnicy między sesjami w tych danych. Zdanie o „każdej sesji” mówi o przyczynie, zdanie o pustej Arenie wychodzi poza dane, a równość z korelacją jest tu przypadkiem równych odchyleń.',
  ],
  explanation: 'Nachylenie opisuje, jak różnią się przeciętnie sesje o różnej liczbie obiektów, w zakresie, w którym były dane.',
  samples: { correct: ['srednio'], wrong: ['kazda'] },
};

// ───────────── 5. raport do poprawy ─────────────

const TS = trueSlope(DEFAULT_PAIR.strength), TI = trueIntercept(DEFAULT_PAIR.strength), FAR = 25;
const t5: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.1-z5', title: `Raport po ${fmtInt(DEFAULT_PAIR.n)} sesjach`,
  prompt: 'Wskaż wszystkie błędne fragmenty raportu.',
  context: `Raport analityka po ${fmtInt(DEFAULT_PAIR.n)} sesjach w Arenie (obiekty w kadrze od ok. ${fmtInt(DEFAULT_PAIR.xMean - 3 * DEFAULT_PAIR.xSd)} do ok. ${fmtInt(DEFAULT_PAIR.xMean + 3 * DEFAULT_PAIR.xSd)}).`,
  segments: [
    { id: 's1', text: `Dopasowałem prostą metodą najmniejszych kwadratów: ${fmtNum(TS)} ms na 100 obiektów.`, isError: false, why: 'Dobrze: to właściwa metoda i liczba w jednostkach, o które pytał grafik.' },
    { id: 's2', text: 'Wybrałem prostą, bo przechodziła przez najwięcej punktów.', isError: true, why: 'Błąd: kryterium to suma kwadratów odstępów, a nie liczba trafionych punktów. Najlepsza prosta może nie trafić w żaden punkt.' },
    { id: 's3', text: `Dla planowanej sceny z ${fmtInt(FAR * UNIT)} obiektami przewiduję ${fmtNum(TI)} + ${fmtNum(TS)} × ${fmtNum(FAR)} = ${fmtNum(TI + TS * FAR)} ms.`, isError: true, why: `Błąd: dane sięgały ok. ${fmtInt(DEFAULT_PAIR.xMean + 3 * DEFAULT_PAIR.xSd)} obiektów. Przedłużanie prostej daleko poza dane nic nie gwarantuje (pułapka 2).` },
    { id: 's4', text: `Żeby przewidzieć liczbę obiektów z czasu klatki, odwróciłem wzór: obiekty = (czas − ${fmtNum(TI)}) / ${fmtNum(TS)}.`, isError: true, why: 'Błąd: przewidywanie obiektów z czasu to inna prosta (minimalizuje odstępy poziome) — trzeba ją dopasować osobno (pułapka 1).' },
    { id: 's5', text: `Prosta przechodzi przez środek chmury: ok. ${fmtInt(DEFAULT_PAIR.xMean)} obiektów i ${fmtNum(DEFAULT_PAIR.yMean)} ms.`, isError: false, why: 'Dobrze: prosta regresji zawsze przechodzi przez punkt (średnia x; średnia y).' },
  ],
  correctReasoning: `Prosta z najmniejszą sumą kwadratów (${fmtNum(TS)} ms na 100 obiektów) przechodzi przez środek chmury i opisuje związek tylko w zakresie danych. Do przewidywania obiektów z czasu trzeba dopasować osobną prostą, a sceny z ${fmtInt(FAR * UNIT)} obiektami ta prosta nie obejmuje.`,
  hints: [
    'Co mierzy jakość prostej w metodzie najmniejszych kwadratów?',
    'Gdzie były dane na osi obiektów? Którą odległość minimalizuje prosta?',
    'Błędne są trzy fragmenty: kryterium „najwięcej punktów”, przewidywanie daleko poza danymi i odwrócenie wzoru zamiast osobnej prostej.',
  ],
  explanation: 'Metoda i środek chmury są w porządku. Kryterium „najwięcej punktów”, przedłużanie prostej poza dane i odwracanie wzoru to trzy osobne błędy.',
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s2'] },
};

export const tasks: Task[] = [t1, t2, t3, t4, t5];
