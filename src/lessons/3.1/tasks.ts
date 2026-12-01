/**
 * Lekcja 3.1 — sześć zadań ze specyfikacji:
 *   1 liczbowe (odchylenie z odsetka), 2 manipulacja (odchylenie 0,40 — dwa rozwiązania),
 *   3 dobierz metodę (dopasuj rozkład do opisu — zadanie stałe części 3),
 *   4 manipulacja (dopasuj p do kolumny powrotów — zadanie stałe części 3), 5 znajdź błąd, 6 wybór.
 * Klucze liczone z tych samych funkcji co lekcja (theorySd = rozkład zero-jedynkowy ze src/stats).
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LineSeries, Task, Vec3 } from '../../engine/types';
import { CRASH_CHANCE, DEFAULT_SESSIONS, generateSessions } from '../../world';
import { DEFAULT_SEED, FRAME_LIMIT_MS, P_SLIDER, STREAM_TASK_RETURN, stepNo, theorySd, theoryVar } from './model';
import { sesji } from './scene';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.3, viewWidth: 23 };
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
/** Wartość suwaka p na siatce co 0,01 (bez błędów sumowania ułamków). */
const onGrid = (p: number): number => Math.round(Math.min(1, Math.max(0, p)) * 100) / 100;
/** Wszystkie ustawienia suwaka p (0, 0,01, …, 1). */
export const P_SETTINGS: number[] = Array.from({ length: 101 }, (_, k) => k / 100);
const krokNr = (id: Parameters<typeof stepNo>[0]): string => fmtInt(stepNo(id));

// ───────────────────────────── zadanie 1: liczbowe ─────────────────────────────

export const Z1 = { entries: 400, clips: 120 };
const Z1_P = Z1.clips / Z1.entries;
const Z1_VAR = theoryVar(Z1_P);
const Z1_SD = theorySd(Z1_P);
/** Typowy rozrzut odsetka z 400 wejść — pomyłka „to już błąd standardowy” (zapowiedź 6.2). */
const Z1_SE = Math.sqrt(Z1_VAR / Z1.entries);

// ───────────────────────────── zadanie 2: odchylenie 0,40 ─────────────────────────────

export const Z2_TARGET = 0.4;
export const Z2_TOL = 0.003;
export const z2Hit = (p: number): boolean => Math.abs(theorySd(onGrid(p)) - Z2_TARGET) < Z2_TOL;
/** Rozwiązania na siatce suwaka (przy obecnych stałych: 0,2 i 0,8). */
export const Z2_ANSWERS = P_SETTINGS.filter(z2Hit);
const Z2_VAR = Z2_TARGET * Z2_TARGET;

interface CurveState {
  p: number;
}

const C2 = { x0: -8, len: 16, y0: -5.5, h: 10, max: 0.5 };
const c2x = (p: number): number => C2.x0 + C2.len * p;
const c2y = (sd: number): number => C2.y0 + (C2.h * sd) / C2.max;

const z2Demo: Demo<CurveState> = {
  params: [{ id: 'p', label: 'Parametr p (odsetek jedynek)', kind: 'slider', default: 0.5, min: P_SLIDER.min, max: P_SLIDER.max, step: P_SLIDER.step, format: (v) => fmtNum(v) }],
  intro: `Krzywa: odchylenie kolumny tak/nie dla każdego p. Pozioma przerywana kreska: cel ${fmtFixed(Z2_TARGET, 2)}.`,
  init: (env) => ({ p: onGrid(num(env.params.p, 0.5)) }),
  view(s) {
    const pts: Vec3[] = P_SETTINGS.map((p) => [c2x(p), c2y(theorySd(p)), 0.2]);
    const sd = theorySd(s.p);
    const series: LineSeries[] = [
      { key: 'krzywa', points: pts, color: 'ink', width: 2.5, tags: ['krzywa'] },
      { key: 'cel', points: [[C2.x0, c2y(Z2_TARGET), 0.1], [C2.x0 + C2.len, c2y(Z2_TARGET), 0.1]], color: 'accent', width: 2, dashed: true, tags: ['cel'] },
    ];
    const labels: LabelItem[] = [
      { key: 'odczyt', pos: [0, 7, 0], text: `p = ${fmtNum(s.p)}: odchylenie ${fmtFixed(sd, 3)}`, style: 'value', color: 'accent', tags: ['krzywa'] },
      { key: 'cel', pos: [C2.x0 + C2.len + 0.15, c2y(Z2_TARGET), 0], text: `cel ${fmtFixed(Z2_TARGET, 2)}`, style: 'muted', anchor: 'left', tags: ['cel'] },
    ];
    const actors: ActorSpec[] = [
      { kind: 'lines', id: 'linie', series },
      { kind: 'blocks', id: 'kropka', shape: 'sphere', items: [{ key: 'kropka', pos: [c2x(s.p), c2y(sd), 0.4], size: 0.45, color: 'accent', tags: ['krzywa'] }] },
      { kind: 'axis', id: 'os-p', from: [C2.x0, C2.y0, 0], to: [C2.x0 + C2.len, C2.y0, 0], ticks: [0, 0.25, 0.5, 0.75, 1].map((v) => ({ t: v, label: fmtNum(v) })), title: 'parametr p' },
      {
        kind: 'axis',
        id: 'os-odch',
        from: [C2.x0, C2.y0, 0],
        to: [C2.x0, C2.y0 + C2.h, 0],
        ticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5].map((v) => ({ t: v / C2.max, label: fmtNum(v) })),
        tickDir: [-1, 0, 0],
        grid: { dir: [1, 0, 0], length: C2.len },
      },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: CAM, actors, caption: 'Kropka: odchylenie przy p z suwaka. Przerywana kreska: cel.' };
  },
};

// ───────────────────────────── zadanie 4: dopasuj p do danych ─────────────────────────────

export const Z4 = { sessions: 1000, cols: 40, chance: DEFAULT_SESSIONS.returnChanceIfArena, tol: 0.01 };
const Z4_EXAMPLE = 260;
/** Odstęp poziomych linii pomocniczych na wykresie zadania 4. */
const Z4_GRID = 0.25;

export interface FitState {
  p: number;
  returned: Uint8Array;
}

/** Kolumna „powrót następnego dnia” z generatora Stacji (każda sesja losowana osobno). */
export function drawReturns(env: Parameters<Demo<FitState>['init']>[0]): Uint8Array {
  return generateSessions(
    { sessions: Z4.sessions, mode: 'random', returnChanceIfArena: Z4.chance, returnChanceIfNoArena: Z4.chance },
    env.rng(STREAM_TASK_RETURN),
  ).returned;
}

const onesIn = (a: ArrayLike<number>): number => {
  let k = 0;
  for (let i = 0; i < a.length; i++) k += a[i];
  return k;
};

/** Czy p pasuje do danych: |p − odsetek| ≤ 0,01, porównane na liczbach całkowitych (tysięcznych). */
export const z4Fits = (p: number, ones: number, n: number = Z4.sessions): boolean => Math.abs(Math.round(onGrid(p) * n) - ones) <= Math.round(Z4.tol * n);

const Z4_DEFAULT_ONES = onesIn(drawReturns(makeEnv(DEFAULT_SEED, {})));

const B4 = { x0: 4.2, len: 5, y0: -6.2, h: 11.4, bw: 1.3 };
const G4 = { x0: -11, y0: 6.6, pitch: 0.31 };

const z4Demo: Demo<FitState> = {
  params: [{ id: 'p', label: 'Parametr p modelu', kind: 'slider', default: 0.5, min: P_SLIDER.min, max: P_SLIDER.max, step: P_SLIDER.step, format: (v) => fmtNum(v) }],
  intro: `${sesji(Z4.sessions)}, kolumna „powrót następnego dnia” (pomarańczowy = wrócił). Ile jest jedynek, nie mówimy. Obrys z prawej to model z suwaka p.`,
  init: (env) => ({ p: onGrid(num(env.params.p, 0.5)), returned: drawReturns(env) }),
  view(s) {
    const k = onesIn(s.returned);
    const share = k / s.returned.length;
    const by = (x: number): number => B4.y0 + B4.h * x;
    const bx = (v: number): number => B4.x0 + B4.len * v;
    const grid: BlockItem[] = [];
    for (let i = 0; i < s.returned.length; i++) {
      grid.push({ key: i, pos: [G4.x0 + G4.pitch * (0.5 + (i % Z4.cols)), G4.y0 - G4.pitch * (0.5 + Math.floor(i / Z4.cols)), 0], size: G4.pitch * 0.8, color: s.returned[i] ? 'orange' : 'blue' });
    }
    const bars: BlockItem[] = [];
    if (share < 1) bars.push({ key: 'zera', pos: [bx(0), by((1 - share) / 2), 0], size: [B4.bw, B4.h * (1 - share), 0.3], color: 'blue', tags: ['dane'] });
    if (share > 0) bars.push({ key: 'jedynki', pos: [bx(1), by(share / 2), 0], size: [B4.bw, B4.h * share, 0.3], color: 'orange', tags: ['dane'] });
    const w = B4.bw / 2 + 0.15;
    const outline = (key: string, x: number, top: number): LineSeries => ({ key, points: [[x - w, B4.y0, 0.5], [x + w, B4.y0, 0.5], [x + w, top, 0.5], [x - w, top, 0.5], [x - w, B4.y0, 0.5]], color: 'ink', width: 2.5, tags: ['model'] });
    const actors: ActorSpec[] = [
      { kind: 'blocks', id: 'siatka', shape: 'box', items: grid },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
      { kind: 'lines', id: 'model', series: [outline('model-0', bx(0), by(1 - s.p)), outline('model-1', bx(1), by(s.p))] },
      { kind: 'axis', id: 'os-x', from: [bx(0), B4.y0, 0], to: [bx(1), B4.y0, 0], ticks: [{ t: 0, label: '0' }, { t: 1, label: '1' }], title: 'wartość w kolumnie' },
      { kind: 'axis', id: 'os-y', from: [3, B4.y0, 0], to: [3, B4.y0 + B4.h, 0], ticks: [0, 1, 2, 3, 4].map((j) => ({ t: j * Z4_GRID, label: fmtNum(j * Z4_GRID) })), tickDir: [-1, 0, 0], grid: { dir: [1, 0, 0], length: 7.4 } },
      {
        kind: 'labels',
        id: 'podpisy',
        items: [
          { key: 'tytul', pos: [-4.8, 7.5, 0], text: `powrót następnego dnia: ${sesji(Z4.sessions)}`, style: 'title', keepLit: true },
          { key: 'model', pos: [6.7, 7.5, 0], text: `obrys: p = ${fmtNum(s.p)}`, style: 'value', tags: ['model'] },
        ],
      },
    ];
    return { camera: CAM, actors, caption: `Klocki i pełne słupki: dane. Obrys: model z parametrem p. Poziome linie co ${fmtNum(Z4_GRID)} pomagają odczytać wysokość.` };
  },
};

// ───────────────────────────── zadanie 5 i 6: liczby ─────────────────────────────

const WEAK = CRASH_CHANCE[0];
const STRONG = CRASH_CHANCE[2];
const sd2 = (p: number): string => fmtFixed(theorySd(p), 2);
const Z5_RATIO = Number(sd2(WEAK).replace(',', '.')) / Number(sd2(STRONG).replace(',', '.'));

export const Z6 = [
  { id: 'awaria', what: 'awaria w sesji na mocnym sprzęcie', p: STRONG },
  { id: 'powrot', what: 'powrót następnego dnia', p: Z4.chance },
  { id: 'galeria', what: 'wejście do Galerii', p: DEFAULT_SESSIONS.galleryChance },
  { id: 'ukonczenie', what: 'ukończenie samouczka', p: 0.95 },
];
const Z6_BEST = Z6.reduce((a, b) => (theorySd(b.p) > theorySd(a.p) ? b : a));
const z6Calc = (p: number): string => `pierwiastek z (${fmtFixed(p, 2)} × ${fmtFixed(1 - p, 2)}) = pierwiastek z ${fmtFixed(theoryVar(p), 4)} ≈ ${fmtFixed(theorySd(p), 3)}`;

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '3.1-z1',
    title: 'Przycięcia w Tunelu',
    prompt: `W ${fmtInt(Z1.entries)} wejściach do Tunelu przycięcie było ${fmtInt(Z1.clips)} razy. Kolumna \`przyciecie\` ma 1 przy wejściu z przycięciem i 0 przy gładkim.\n\n**Podaj odchylenie standardowe tej kolumny** (dzielenie przez liczbę wierszy, jak \`STDDEV_POP\`). Wynik z dokładnością do trzech miejsc po przecinku.`,
    answer: Z1_SD,
    tolerance: 0.005,
    answerText: fmtFixed(Z1_SD, 3),
    mistakes: [
      { value: Z1_VAR, tolerance: 0.005, message: 'To wariancja — średni kwadrat odległości od średniej. Odchylenie standardowe to jeszcze pierwiastek z niej.' },
      { value: Z1_P, tolerance: 0.005, message: 'To średnia kolumny, czyli odsetek przycięć. Pytanie dotyczy rozrzutu wokół niej.' },
      { value: Z1_SE, tolerance: 0.002, message: `To typowy rozrzut samego odsetka z ${fmtInt(Z1.entries)} wejść (podzieliłeś jeszcze przez liczbę wejść). Pytanie dotyczy rozrzutu pojedynczych wierszy — dzielenie przez liczbę wierszy już jest w wariancji.` },
    ],
    solution: [
      `odsetek = liczba przycięć / liczba wejść = ${fmtInt(Z1.clips)} / ${fmtInt(Z1.entries)} = ${fmtFixed(Z1_P, 2)}`,
      `wariancja = odsetek × (1 − odsetek) = ${fmtFixed(Z1_P, 2)} × ${fmtFixed(1 - Z1_P, 2)} = ${fmtFixed(Z1_VAR, 2)}`,
      `odchylenie standardowe = pierwiastek z wariancji = pierwiastek z ${fmtFixed(Z1_VAR, 2)} ≈ ${fmtFixed(Z1_SD, 3)}`,
    ],
    hints: [
      'Nie potrzebujesz listy wszystkich wierszy. Zacznij od średniej kolumny — co mówi średnia z zer i jedynek?',
      `Średnia to odsetek przycięć: ${fmtInt(Z1.clips)} / ${fmtInt(Z1.entries)} = ${fmtFixed(Z1_P, 2)}. Wariancja kolumny tak/nie = odsetek × (1 − odsetek) = ${fmtFixed(Z1_VAR, 2)}.`,
      `odsetek = ${fmtInt(Z1.clips)} / ${fmtInt(Z1.entries)} = ${fmtFixed(Z1_P, 2)}. wariancja = ${fmtFixed(Z1_P, 2)} × ${fmtFixed(1 - Z1_P, 2)} = ${fmtFixed(Z1_VAR, 2)}. odchylenie = pierwiastek z ${fmtFixed(Z1_VAR, 2)} ≈ ${fmtFixed(Z1_SD, 3)}.`,
    ],
    explanation: `Do odchylenia kolumny tak/nie wystarczy odsetek: ${fmtFixed(Z1_P, 2)} → wariancja ${fmtFixed(Z1_VAR, 2)} → odchylenie ${fmtFixed(Z1_SD, 3)}. Liczba wejść (${fmtInt(Z1.entries)}) potrzebna jest tylko do policzenia odsetka.`,
    samples: { correct: fmtFixed(Z1_SD, 3), wrong: fmtFixed(Z1_VAR, 2) },
  },
  {
    kind: 'manipulacja',
    id: '3.1-z2',
    title: `Odchylenie ${fmtFixed(Z2_TARGET, 2)}`,
    prompt: `**Ustaw p tak, żeby odchylenie kolumny tak/nie wynosiło ${fmtFixed(Z2_TARGET, 2)}.** Suwak idzie co ${fmtNum(P_SLIDER.step)}.`,
    demo: z2Demo,
    hints: [
      'Rozrzut kolumny tak/nie zależy tylko od p. Patrz, gdzie krzywa przecina przerywaną kreskę.',
      `odchylenie = ${fmtFixed(Z2_TARGET, 2)} znaczy wariancja = ${fmtFixed(Z2_TARGET, 2)} × ${fmtFixed(Z2_TARGET, 2)} = ${fmtFixed(Z2_VAR, 2)}. Szukasz p, dla którego p × (1 − p) = ${fmtFixed(Z2_VAR, 2)}.`,
      `${Z2_ANSWERS.map((p) => `${fmtNum(p)} × ${fmtNum(1 - p)} = ${fmtFixed(p * (1 - p), 2)}`).join(', a także ')}. Pierwiastek z ${fmtFixed(Z2_VAR, 2)} = ${fmtFixed(Z2_TARGET, 2)}. Krzywa jest symetryczna, więc rozwiązania są dwa: p = ${Z2_ANSWERS.map((p) => fmtNum(p)).join(' albo p = ')}.`,
    ],
    explanation: `Wariancja ${fmtFixed(Z2_VAR, 2)} wychodzi przy p = ${Z2_ANSWERS.map((p) => fmtNum(p)).join(' i przy p = ')}: zamiana zer z jedynkami nie zmienia rozrzutu. Kto szuka tylko po jednej stronie ${fmtNum(0.5)}, znajdzie połowę odpowiedzi.`,
    check(state) {
      const s = state as CurveState;
      const sd = theorySd(s.p);
      const head = `Przy p = ${fmtNum(s.p)} odchylenie wynosi ${fmtFixed(sd, 3)}`;
      if (z2Hit(s.p)) return { ok: true, status: `${head} — trafione. Jest jeszcze drugie takie p — znajdziesz?` };
      return { ok: false, status: `${head} — ${sd < Z2_TARGET ? 'za mało' : 'za dużo'}, cel to ${fmtFixed(Z2_TARGET, 2)}.` };
    },
    samples: { correct: { p: Z2_ANSWERS[0] }, wrong: { p: 0.5 } },
  },
  {
    kind: 'dobierz-metode',
    id: '3.1-z3',
    title: 'Który opis to kolumna tak/nie',
    prompt: '**Do każdej wielkości z telemetrii dobierz opis.** Rozkład zero-jedynkowy pasuje tylko tam, gdzie wiersz może mieć jedną z dwóch wartości.',
    options: [
      { id: 'zj', label: 'rozkład zero-jedynkowy' },
      { id: 'zliczenie', label: 'nie: to zliczenie' },
      { id: 'ciagla', label: 'nie: to wielkość ciągła' },
      { id: 'kategorie', label: 'nie: więcej niż dwie kategorie' },
    ],
    scenarios: [
      { id: 'awaria', text: 'Czy sesja skończyła się awarią.', correct: 'zj', why: 'Każda sesja ma jedną z dwóch odpowiedzi: tak albo nie.' },
      { id: 'awarie-dzien', text: 'Liczba awarii w ciągu dnia.', correct: 'zliczenie', why: 'Wynik to liczba 0, 1, 2, 3… — suma wielu kolumn tak/nie, nie jedna z nich (lekcja 3.2).' },
      { id: 'klatka', text: 'Czas klatki w milisekundach.', correct: 'ciagla', why: 'Czas może przyjąć dowolną wartość z przedziału, także z ułamkiem milisekundy.' },
      { id: 'strefa', text: 'Strefa startowa sesji.', correct: 'kategorie', why: 'Sesja startuje w jednej z kilku stref — więcej niż dwie wartości (lekcja 3.7).' },
      { id: 'powrot', text: 'Czy użytkownik wrócił następnego dnia.', correct: 'zj', why: 'Wrócił albo nie: dwie wartości.' },
      { id: 'prog', text: `Czy czas klatki przekroczył ${fmtInt(FRAME_LIMIT_MS)} ms.`, correct: 'zj', why: 'Próg zamienia liczbę na tak/nie: każda klatka jest powyżej progu albo nie.' },
    ],
    hints: [
      'Dla każdej wielkości zapytaj: ile różnych wartości może mieć jeden wiersz?',
      'Dwie wartości → zero-jedynkowy. Liczby całkowite od 0 w górę → zliczenie. Dowolna liczba z przedziału → wielkość ciągła. Kilka nazw → kategorie.',
      `Zero-jedynkowe: awaria w sesji, powrót następnego dnia, przekroczenie ${fmtInt(FRAME_LIMIT_MS)} ms. Zliczenie: liczba awarii w ciągu dnia. Ciągła: czas klatki. Kategorie: strefa startowa.`,
    ],
    explanation: `Rozpoznanie kolumny tak/nie to pytanie o liczbę możliwych wartości. Ten sam czas klatki jest wielkością ciągłą, ale „czy przekroczył ${fmtInt(FRAME_LIMIT_MS)} ms” — już kolumną tak/nie.`,
    samples: {
      correct: { awaria: 'zj', 'awarie-dzien': 'zliczenie', klatka: 'ciagla', strefa: 'kategorie', powrot: 'zj', prog: 'zj' },
      wrong: { awaria: 'zj', 'awarie-dzien': 'zj', klatka: 'ciagla', strefa: 'kategorie', powrot: 'zj', prog: 'ciagla' },
    },
  },
  {
    kind: 'manipulacja',
    id: '3.1-z4',
    title: 'Dopasuj model do powrotów',
    prompt: `Siatka pokazuje ${sesji(Z4.sessions)} i kolumnę „powrót następnego dnia”. **Ustaw p tak, żeby obrys modelu pasował do danych:** p ma się różnić od odsetka powrotów w danych najwyżej o ${fmtNum(Z4.tol)}.`,
    demo: z4Demo,
    hints: [
      'Wysokość słupka nad 1 to odsetek jedynek w danych. Obrys nad 1 ma wysokość p — podnoś albo opuszczaj go, aż zrówna się z pełnym słupkiem.',
      `Szybkie oszacowanie: policz pomarańczowe klocki w jednym rzędzie siatki (${fmtInt(Z4.cols)} sesji) i podziel przez ${fmtInt(Z4.cols)}. Potem dopracuj suwakiem — status mówi, w którą stronę.`,
      `p = liczba jedynek / ${fmtInt(Z4.sessions)}. Na przykład ${fmtInt(Z4_EXAMPLE)} jedynek dałoby p = ${fmtInt(Z4_EXAMPLE)} / ${fmtInt(Z4.sessions)} = ${fmtFixed(Z4_EXAMPLE / Z4.sessions, 2)}. Każde p, które różni się od tego odsetka najwyżej o ${fmtNum(Z4.tol)}, przechodzi.`,
    ],
    explanation: `Tak wygląda [[dopasowanie rozkładu]] dla kolumny tak/nie: jedyny parametr to odsetek jedynek. W świecie Stacji szansa powrotu wynosi ${fmtPct(Z4.chance)}, ale dane z jednego losowania dają odsetek trochę inny — model dopasowujemy do danych, nie do prawdy, której nie znamy.`,
    check(state) {
      const s = state as FitState;
      const k = onesIn(s.returned);
      const diff = Math.round(s.p * s.returned.length) - k;
      if (z4Fits(s.p, k, s.returned.length)) return { ok: true, status: `Obrys z p = ${fmtNum(s.p)} pasuje do danych: różnica z odsetkiem powrotów jest nie większa niż ${fmtNum(Z4.tol)}.` };
      return { ok: false, status: `Przy p = ${fmtNum(s.p)} obrys nad 1 jest ${diff > 0 ? 'wyższy' : 'niższy'} niż słupek danych — ${diff > 0 ? 'zmniejsz' : 'zwiększ'} p.` };
    },
    samples: { correct: { p: onGrid(Z4_DEFAULT_ONES / Z4.sessions) }, wrong: { p: 1 } },
  },
  {
    kind: 'znajdz-blad',
    id: '3.1-z5',
    title: 'Mniej przewidywalne awarie',
    prompt: 'Analityk napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje.**',
    context: `Odsetek awarii w sesji: słaby sprzęt ${fmtPct(WEAK)}, mocny ${fmtPct(STRONG)}.`,
    segments: [
      {
        id: 's1',
        text: `Odchylenie standardowe awarii na słabym sprzęcie wynosi ${sd2(WEAK)}, na mocnym ${sd2(STRONG)},`,
        isError: false,
        why: `Rachunek jest poprawny: ${z6Calc(WEAK)} i ${z6Calc(STRONG)}.`,
      },
      {
        id: 's2',
        text: `czyli awarie na słabym są ${krotnie(Z5_RATIO)} mniej przewidywalne,`,
        isError: true,
        why: `Odchylenie kolumny tak/nie wynika z odsetka — to ta sama informacja co ${fmtPct(WEAK)} kontra ${fmtPct(STRONG)}, inaczej przeliczona. Nie mówi nic o przewidywalności ponad sam odsetek.`,
      },
      {
        id: 's3',
        text: 'więc trzeba zbadać dodatkową przyczynę niestabilności słabego sprzętu.',
        isError: true,
        why: 'Nie ma „dodatkowej” zmienności do wyjaśnienia: przy tych odsetkach żadna kolumna 0/1 nie może mieć innego odchylenia. Do zbadania jest co najwyżej to, dlaczego odsetki się różnią.',
      },
    ],
    correctReasoning: `Porównujemy odsetki: ${fmtPct(WEAK)} kontra ${fmtPct(STRONG)} — awarie na słabym sprzęcie zdarzają się ${krotnie(WEAK / STRONG)} częściej. Odchylenia ${sd2(WEAK)} i ${sd2(STRONG)} są wymuszone przez te odsetki i nic nie dokładają.`,
    hints: [
      'Sprawdź najpierw rachunek. Potem zapytaj: skąd się wzięło każde z tych odchyleń?',
      `Odchylenie kolumny tak/nie = pierwiastek z (odsetek × (1 − odsetek)). Jeśli znasz odsetek, znasz odchylenie — czy porównanie odchyleń może powiedzieć coś nowego?`,
      `${z6Calc(WEAK)}; ${z6Calc(STRONG)} — pierwszy fragment jest dobry. Drugi i trzeci traktują odchylenie jak osobną miarę niestabilności, a ono wynika wprost z odsetków. Błędne są fragmenty drugi i trzeci.`,
    ],
    explanation: `To prostowanie intuicji z kroku ${krokNr('najwiekszy')}: duże odchylenie kolumny tak/nie znaczy tylko, że odsetek leży bliżej ${fmtNum(0.5)}.`,
    samples: { correct: ['s2', 's3'], wrong: ['s1'] },
  },
  {
    kind: 'wybor',
    id: '3.1-z6',
    title: 'Największy rozrzut',
    prompt: `Cztery kolumny tak/nie z telemetrii i ich odsetki jedynek. **Która kolumna ma największe odchylenie standardowe?**`,
    options: Z6.map((c) => {
      const correct = c.id === Z6_BEST.id;
      const head = `${c.what}: ${fmtPct(c.p)}`;
      let why: string;
      if (correct) why = `Tak: ${z6Calc(c.p)}. Ten odsetek leży najbliżej ${fmtNum(0.5)}, a tam krzywa odchylenia ma szczyt.`;
      else if (c.p === Math.max(...Z6.map((x) => x.p))) why = `Kusi, bo ta kolumna ma najwięcej jedynek. Ale prawie każdy wiersz to 1, więc wiersze prawie się nie różnią: ${z6Calc(c.p)}.`;
      else if (c.p === Math.min(...Z6.map((x) => x.p))) why = `Kusi, bo najrzadsze zdarzenie wydaje się najbardziej „losowe”. Ale prawie każdy wiersz to 0: ${z6Calc(c.p)}.`;
      else why = `Kusi, bo ten odsetek nie jest skrajny. Ale ${z6Calc(c.p)} — jest kolumna jeszcze bliżej pół na pół.`;
      return { id: c.id, text: head, correct, why };
    }),
    hints: [
      `Odchylenie kolumny tak/nie zależy tylko od odsetka. Gdzie krzywa z kroku ${krokNr('najwiekszy')} jest najwyżej?`,
      `Najwyżej przy ${fmtNum(0.5)}. Która kolumna ma odsetek najbliżej ${fmtNum(0.5)}? Pamiętaj, że p i 1 − p dają to samo odchylenie.`,
      `${Z6.map((c) => `${fmtPct(c.p)}: ${z6Calc(c.p)}`).join('; ')}. Największe: ${fmtPct(Z6_BEST.p)}.`,
    ],
    explanation: `Największe odchylenie ma kolumna, której odsetek leży najbliżej ${fmtNum(0.5)}: ${fmtPct(Z6_BEST.p)}. Ani liczba jedynek, ani rzadkość zdarzenia nie decydują o rozrzucie — tylko odległość odsetka od ${fmtNum(0.5)}.`,
    samples: { correct: [Z6_BEST.id], wrong: ['ukonczenie'] },
  },
];
