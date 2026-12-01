/**
 * Lekcja 8.H8 — zadania: trzy stałe (policz R̄ ręcznie, znajdź błąd, złam niezależność) i predykcja „tylko kąty poziome”.
 * Liczby z danych zadań liczone tu z tych samych stałych co w kroku.
 */
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, PredictTask, Readout, Task } from '../../engine/types';
import { rayleighTest } from '../../stats/circular';
import { ALPHA, CLAIM1, DEMO_YAW, DF, N, REF1, SAMPLE_GAP_S, STREAM_TASK3, T3_REF, T3_SAMPLES, T3_THRESHOLD, T3_WORLDS, Z1_VECTORS, countUp, summarize, summarizeFlat, t3Rates, type Vec } from './model';
import { LESSON, PLAN_CAM, S, barsActors, planActors } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2);
const f3 = (x: number): string => fmtFixed(x, 3);
const comp = (v: readonly number[]): string => `(${v.map((x) => (x < 0 ? `−${fmtInt(-x)}` : fmtInt(x))).join('; ')})`;

// ───────────────────────────── stałe 1: policz R̄ ręcznie ─────────────────────────────

const Z1 = summarize(Z1_VECTORS);
const z1Groups: Array<{ vec: Vec; text: string }> = [
  { vec: [0, 0, -1], text: 'dokładnie na wprost' },
  { vec: [0, 1, 0], text: 'w górę' },
  { vec: [-1, 0, 0], text: 'w lewo' },
  { vec: [1, 0, 0], text: 'w prawo' },
];
const z1Count = (v: Vec): number => Z1_VECTORS.filter((u) => u[0] === v[0] && u[1] === v[1] && u[2] === v[2]).length;
const z1Sum = (k: number): string => (Z1.sum[k] < 0 ? `−${fmtInt(-Z1.sum[k])}` : fmtInt(Z1.sum[k]));
const z1AbsSum = Z1.sum.reduce((a, x) => a + Math.abs(x), 0);
const z1Result = { ...rayleighTest(Z1_VECTORS), df: DF };

const byHand = byHandTask({
  id: '8.H8-z1',
  prompt: `Wśród ${fmtInt(Z1.n)} graczy ${z1Groups.map((g) => `${fmtCount(z1Count(g.vec), 'gracz', 'graczy', 'graczy')} patrzy ${g.text} ${comp(g.vec)}`).join(', ')}. Kierunek każdego to strzałka długości 1 zapisana jako (w prawo; w górę; do widza). Policz R̄, czyli średnią długość wypadkowej.`,
  result: z1Result,
  answer: Z1.rbar,
  digits: 2,
  tolerance: 0.01,
  solution: [
    `Suma strzałek, składowa po składowej: w prawo = ${z1Sum(0)}, w górę = ${z1Sum(1)}, do widza = ${z1Sum(2)}, czyli ${comp(Z1.sum)}.`,
    `Długość sumy = pierwiastek z (${fmtInt(Z1.sum[0] ** 2)} + ${fmtInt(Z1.sum[1] ** 2)} + ${fmtInt(Z1.sum[2] ** 2)}) = pierwiastek z ${fmtInt(Z1.length ** 2)} = ${f2(Z1.length)}.`,
    `R̄ = długość sumy / liczba graczy = ${f2(Z1.length)} / ${fmtInt(Z1.n)} = ${f2(Z1.rbar)}.`,
  ],
  mistakes: [
    { value: z1AbsSum / Z1.n, message: 'To suma wartości bezwzględnych składowych podzielona przez liczbę graczy. Długość strzałki to pierwiastek z sumy kwadratów składowych, a nie suma składowych.' },
    { value: z1Count(z1Groups[0].vec) / Z1.n, message: 'To odsetek graczy patrzących na wprost. R̄ to długość sumy wszystkich strzałek podzielona przez liczbę graczy.' },
    { value: Z1.length, message: 'Brakuje dzielenia przez liczbę graczy: to długość samej sumy, a nie średnia.' },
  ],
  hints: [
    'Dodaj składowe strzałek osobno: najpierw wszystkie „w prawo”, potem „w górę”, potem „do widza”.',
    `Suma strzałek to ${comp(Z1.sum)}; strzałki w lewo i w prawo się znoszą.`,
    `R̄ = pierwiastek z (${fmtInt(Z1.sum[0] ** 2)} + ${fmtInt(Z1.sum[1] ** 2)} + ${fmtInt(Z1.sum[2] ** 2)}) / ${fmtInt(Z1.n)} = pierwiastek z ${fmtInt(Z1.length ** 2)} / ${fmtInt(Z1.n)} = ${f2(Z1.length)} / ${fmtInt(Z1.n)} = ${f2(Z1.rbar)}.`,
  ],
  explanation: `Miara = 3 × liczba graczy × R̄² = 3 × ${fmtInt(Z1.n)} × ${fmtFixed(Z1.rbar ** 2, 4)} = ${f2(Z1.stat)}, a p = ${f2(Z1.p)}. Przy ${fmtInt(Z1.n)} graczach nawet R̄ = ${f2(Z1.rbar)} to za mało, żeby uznać zwrot za wyróżniony.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const findError = findErrorTask({
  id: '8.H8-z2',
  context: 'Notatka analityka po sprawdzeniu, czy gracze wchodzący do Areny patrzą na tablicę wyników.',
  segments: [
    {
      text: 'Średni kierunek liczyłem jako średnią kątów poziomych i średnią kątów pionowych.',
      isError: true,
      why: `Kąty to punkty na kole, a nie liczby na prostej: średnia z ${fmtInt(DEMO_YAW)}° i −${fmtInt(DEMO_YAW)}° wychodzi 0°, choć obaj gracze patrzą do tyłu. Kierunki dodaje się jako strzałki i bierze kierunek sumy.`,
    },
    { text: 'Każdy gracz dał jeden kierunek: chwilę przekroczenia wejścia.', isError: false, why: 'Dobrze: jeden gracz to jedna strzałka, więc strzałki są niezależne. Kilka próbek jednego gracza łamałoby to założenie.' },
    {
      text: `R̄ = ${f2(CLAIM1.rbar)}, więc kierunki są przypadkowe; tablica nie działa.`,
      isError: true,
      why: `Małe R̄ znaczy tylko, że strzałki się znoszą. Dwa przeciwne zwroty (na tablicę i do tyłu) dają małe R̄, choć obie grupy są silnie skupione: test Rayleigha wykrywa je w mniej niż ${fmtPct(REF1.rayleighBelow, 1)} światów, a po podwojeniu kątów poziomych (dane osiowe) w ok. ${fmtPct(REF1.doubled, 0)}. Trzeba obejrzeć strzałki.`,
    },
    { text: 'Obok p podałem R̄ i średni kierunek.', isError: false, why: 'Dobrze: p mówi, czy zwrot jest wyróżniony, R̄ mówi, jak silnie, a średni kierunek mówi, dokąd.' },
  ],
  correctReasoning: 'Średni kierunek liczy się ze strzałek, a nie z kątów; małe R̄ nie dowodzi braku kierunku, bo dwa przeciwne zwroty się znoszą. Zdania o jednym kierunku na gracza i o raportowaniu p z R̄ są poprawne.',
  hints: [
    `Przypomnij sobie dwóch graczy, którzy patrzą do tyłu: ${fmtInt(DEMO_YAW)}° w lewo i ${fmtInt(DEMO_YAW)}° w prawo.`,
    'O jaką alternatywę pyta test Rayleigha: o jeden wyróżniony zwrot czy o dowolne odstępstwo od przypadku?',
    'Błędne są pierwsze i trzecie zdanie.',
  ],
  explanation: 'Dwa typowe skróty: liczenie średniej kątów jak zwykłej średniej oraz czytanie małego R̄ jako braku preferencji.',
});

// ───────────────────────────── stałe 3: kilka próbek z jednego gracza ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.H8-z3',
  prompt: `Gracze patrzą w zupełnie losowe strony, ale z każdego gracza bierzemy kilka próbek co ${fmtFixed(SAMPLE_GAP_S, 1)} s; razem zawsze jest ${fmtInt(N)} kierunków (suwak „próbek na gracza”: przy ${fmtInt(T3_SAMPLES[1])} próbkach to ${fmtInt(N / T3_SAMPLES[1])} graczy). Próbki jednego gracza to prawie ten sam kierunek. Znajdź **najmniejszą** liczbę próbek na gracza, przy której test Rayleigha fałszywie ogłasza wyróżniony zwrot w ponad połowie światów (poziom nominalny to ${fmtPct(ALPHA, 0)}).`,
  param: { id: 'k', label: 'próbek na gracza', values: T3_SAMPLES, format: (v) => fmtInt(v) },
  rates: (env: Env) => t3Rates(env.rng(STREAM_TASK3)),
  threshold: T3_THRESHOLD,
  pick: 'smallest',
  expected: 5,
  worlds: T3_WORLDS,
  rateName: 'fałszywe alarmy testu Rayleigha',
  readouts: (value: number): Readout[] => [{ label: 'graczy', text: fmtInt(N / value) }],
  hints: [
    `Przy ${fmtInt(T3_SAMPLES[0])} próbce na gracza wszystko jest uczciwe: odsetek jest bliski poziomowi nominalnemu ${fmtPct(ALPHA, 0)}.`,
    `${fmtInt(T3_SAMPLES[4])} próbek od ${fmtInt(N / T3_SAMPLES[4])} graczy to w praktyce ${fmtCount(N / T3_SAMPLES[4], 'strzałka', 'strzałki', 'strzałek')} o długości ${fmtInt(T3_SAMPLES[4])}.`,
    `Przejście przez próg leży między ${fmtInt(T3_SAMPLES[1])} a ${fmtInt(T3_SAMPLES[2])} próbkami na gracza.`,
  ],
  explanation: `Próbki jednego gracza to jeden kierunek powtórzony, a test liczy je jak osobnych graczy, więc suma jest wielokrotnie za duża i R̄ rośnie bez żadnego efektu (offline ${T3_REF.map((v) => fmtPct(v, 0)).join(' / ')} dla kolejnych ustawień). Jednostką analizy jest gracz: z kilku próbek jednego gracza trzeba zrobić jeden kierunek.`,
});

// ───────────────────────────── predykcja: tylko kąty poziome ─────────────────────────────

const FLAT = summarizeFlat(LESSON.vectors);
const PANEL = { x0: 2.6, x1: 9.8, y0: -4.2, y1: 3.8 };

const predictFlat: PredictTask = {
  kind: 'predykcja',
  id: '8.H8-z4',
  title: 'Tylko kąty poziome',
  prompt: `R̄ z pełnych kierunków (dwa kąty, sfera) wyszło ${f3(S.rbar)}. Policz to samo tylko z kątów poziomych, czyli rzutuj kierunki na podłogę i zapomnij o tym, jak wysoko kto patrzy. **Czy R̄ będzie większe, mniejsze, czy podobne?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'wieksze', text: 'większe' },
      { id: 'mniejsze', text: 'mniejsze' },
      { id: 'podobne', text: 'podobne' },
    ],
  },
  hints: [
    'Tablica wisi nad poziomem oczu. Co to znaczy dla kierunków, w które patrzą gracze?',
    'Część skupienia siedzi w pionie: wielu graczy patrzy w górę. Co rzut na podłogę robi z tą częścią?',
    `R̄ z pełnych kierunków to ${f3(S.rbar)}; policz je jeszcze raz tylko z kątów poziomych (wersja 2D) i porównaj.`,
  ],
  explanation: `Rzut na podłogę wyrzuca składową pionową. Tablica wisi w górze i ${fmtInt(countUp(LESSON.vectors))} z ${fmtInt(S.n)} graczy patrzy w górę, więc część skupienia leżała w pionie i po rzucie przestaje się liczyć.`,
  reveal: (answer) => {
    const a = String(answer);
    const less = FLAT.rbar < S.rbar;
    const truth = `${f3(FLAT.rbar)} zamiast ${f3(S.rbar)}`;
    const tail = `Wersja 2D daje też p = ${fmtP(FLAT.p)} zamiast ${fmtP(S.p)}${FLAT.p > ALPHA ? `, czyli powyżej progu ${fmtPct(ALPHA, 0)}` : ''}. Rzutując kierunki 3D na podłogę, możesz zgubić efekt.`;
    if (a === 'mniejsze' && less) return { truthText: truth, verdict: 'trafione' as const, comment: `Tak: część skupienia była w pionie (tablica wisi w górze), a rzut ją wyrzucił. ${tail}` };
    if (a === 'podobne') return { truthText: truth, verdict: 'blisko' as const, comment: `Różnica wygląda na niewielką (${f3(S.rbar - FLAT.rbar)}), ale zmienia wniosek. ${tail}` };
    return { truthText: truth, verdict: 'daleko' as const, comment: `Mniej wymiarów nie znaczy mniej rozrzutu: rzut zabiera składową pionową, w której kierunki były zgodne. ${tail}` };
  },
  demo: {
    params: [],
    init: () => ({ flat: FLAT, full: S }),
    view: () => ({
      camera: PLAN_CAM,
      actors: [
        ...planActors('z4', { vs: LESSON.vectors, at: { cx: -5.2, cy: 0.2, r: 3.6 }, front: 'na wprost (tablica)', back: 'do tyłu' }),
        ...barsActors(
          [
            { key: 'p3', name: 'pełne (3D)', value: S.rbar, text: f3(S.rbar), color: 'blue' },
            { key: 'p2', name: 'poziom (2D)', value: FLAT.rbar, text: f3(FLAT.rbar), color: 'orange' },
          ],
          PANEL,
          'R̄ w dwóch wersjach',
        ),
      ],
      caption: 'Widok z góry: kierunki rzucone na podłogę (każdy znów wydłużony do długości 1); słupki: R̄ z pełnych kierunków i z samych kątów poziomych.',
    }),
    readouts: () => [
      { label: 'R̄ z pełnych kierunków (3D)', text: f3(S.rbar), value: S.rbar },
      { label: 'R̄ z kątów poziomych (2D)', text: f3(FLAT.rbar), value: FLAT.rbar, strong: true },
      { label: 'p w 3D', text: fmtP(S.p), value: S.p },
      { label: 'p w 2D', text: fmtP(FLAT.p), value: FLAT.p },
    ],
  },
  samples: { correct: 'mniejsze', wrong: 'wieksze' },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictFlat];
export const TASK_ORDER = ['8.H8-z1', '8.H8-z2', '8.H8-z3', '8.H8-z4'];
