/**
 * Lekcja 8.G4 — zadania: trzy stałe (fabryki szablonu karty) + predykcja i dobór metody.
 * Liczby z danych zadań liczone tutaj z tych samych stałych (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, PredictTask, Task } from '../../engine/types';
import { kendallTest, mannKendall } from '../../stats/htest';
import {
  ALPHA,
  AR_BLOCK,
  AR_DAYS,
  AR_THRESHOLD,
  AR_WORLDS,
  DIGITS_P,
  DIGITS_SLOPE,
  OUTAGE_WEEK,
  PHI_VALUES,
  STREAM_AR,
  WEEKS,
  arWorlds,
  countVerdict,
  mkStats,
  pairsOf,
  senLine,
  sheetLine,
} from './model';
import { chart } from './scene';

const s1 = (v: number): string => fmtFixed(v, 1);

// ───────────────────────────── stałe 1: policz S ręcznie ─────────────────────────────

export const Z1 = [3.4, 3.6, 3.5, 3.8, 3.9, 3.7, 4.0];
const z1Pairs = pairsOf(Z1);
const z1 = mkStats(Z1);
const z1Down = z1Pairs.filter((p) => p.sign < 0);
const z1Adjacent = Z1.slice(1).reduce((acc, v, i) => acc + Math.sign(v - Z1[i]), 0);
const z1Exact = kendallTest(Z1.map((_, i) => i + 1), Z1, { method: 'exact' }).pValue;
const n1 = Z1.length;

const byHand = byHandTask({
  id: '8.G4-z1',
  title: 'Policz S ręcznie',
  prompt: `Mediany czasu ładowania z ${fmtInt(n1)} kolejnych tygodni (s): ${Z1.map(s1).join('; ')}. **Policz S**: pary „późniejszy większy” minus pary „późniejszy mniejszy”.`,
  result: mannKendall(Z1),
  digits: 0,
  tolerance: 0,
  solution: [
    `Par jest ${fmtInt(n1)} × ${fmtInt(n1 - 1)} / 2 = ${fmtInt(z1Pairs.length)}.`,
    `W dół: ${z1Down.map((p) => `${s1(Z1[p.i])} → ${s1(Z1[p.j])}`).join(', ')} — ${fmtInt(z1.down)} pary; w górę pozostałe ${fmtInt(z1Pairs.length)} − ${fmtInt(z1.down)} = ${fmtInt(z1.up)}.`,
    `S = ${fmtInt(z1.up)} − ${fmtInt(z1.down)} = ${fmtInt(z1.S)}.`,
  ],
  mistakes: [
    { value: z1.up, message: 'To same pary w górę. S odejmuje od nich pary w dół.' },
    { value: z1Adjacent, message: 'To porównanie tylko sąsiednich tygodni. Każdy tydzień porównaj z KAŻDYM późniejszym.' },
    { value: z1.up - 2 * z1.down, message: 'Pary w dół policzone podwójnie: każdą parę liczymy raz, od wcześniejszego do późniejszego tygodnia.' },
  ],
  hints: [
    'Każdy tydzień porównaj z każdym późniejszym, nie tylko z następnym.',
    `Pary w dół są tylko ${fmtInt(z1.down)}; resztę par stanowią pary w górę.`,
    `S = ${fmtInt(z1.up)} − ${fmtInt(z1.down)}.`,
  ],
  explanation: `Dalej jak w karcie: wariancja S = ${fmtInt(n1)} × ${fmtInt(n1 - 1)} × ${fmtInt(2 * n1 + 5)} / 18 = ${fmtFixed(z1.variance, 1)}, rozrzut ${fmtFixed(z1.sd, 2)}, z = (${fmtInt(z1.S)} − 1) / ${fmtFixed(z1.sd, 2)} = ${fmtFixed(z1.z, 2)}, p = ${fmtFixed(z1.p, DIGITS_P)} (dokładny rozkład przy ${fmtInt(n1)} punktach: ${fmtFixed(z1Exact, 3)}). Nachylenie Sena: ${fmtFixed(senLine(Z1).slope, DIGITS_SLOPE)} s na tydzień.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const all = sheetLine(WEEKS);
const main = mkStats(WEEKS);
const mainSen = senLine(WEEKS).slope;

const findError = findErrorTask({
  id: '8.G4-z2',
  context: `Notatka analityka o czasie ładowania Tarasu (${fmtInt(WEEKS.length)} tygodniowych median, awaria w tygodniu ${fmtInt(OUTAGE_WEEK)}).`,
  segments: [
    {
      text: `Linia trendu ${fmtFixed(all.slope, DIGITS_SLOPE)} s na tydzień, p = ${fmtFixed(all.p, 2)} — brak trendu.`,
      isError: true,
      why: `Prostą przekręciła jedna awaria. Test na parach daje p = ${fmtFixed(main.p, DIGITS_P)}.`,
    },
    { text: 'Liczyłem na medianach tygodniowych, nie na pojedynczych ładowaniach.', isError: false, why: 'Dobrze: jeden punkt na tydzień, a mediana nie reaguje na pojedyncze bardzo długie ładowania.' },
    {
      text: `Trend istotny, więc ładowanie wydłuża się o ${fmtFixed(mainSen, DIGITS_SLOPE)} s co tydzień, równo od ${fmtInt(WEEKS.length)} tygodni.`,
      isError: true,
      why: 'Test nie odróżnia równego wzrostu od skoków (pułapka 1). Równość tempa trzeba obejrzeć na wykresie.',
    },
    { text: 'Podałem nachylenie Sena zamiast nachylenia prostej.', isError: false, why: 'Dobrze: mediana nachyleń par nie daje się przekręcić awarii.' },
  ],
  correctReasoning: `Prosta z arkusza nie nadaje się przy awarii; test Manna–Kendalla daje S = ${fmtInt(main.S)}, p = ${fmtFixed(main.p, DIGITS_P)}. Nachylenie Sena ${fmtFixed(mainSen, DIGITS_SLOPE)} s na tydzień to tempo „typowej pary”, a nie dowód równego wzrostu.`,
  hints: ['Co może przekręcić prostą w tym szeregu?', 'O co pyta test na parach: o kierunek czy o kształt?', 'Błędne są zdania o płaskiej linii trendu i o równym tempie.'],
  explanation: 'Dwa typowe skróty: zaufanie prostej, którą przekręciła jedna awaria, i czytanie „trend istotny” jako „rośnie równo”.',
});

// ───────────────────────────── stałe 3: złam niezależność ─────────────────────────────

const arMemo = new Map<number, { alarm: number[]; block: number[] }>();
function arFor(env: Env): { alarm: number[]; block: number[] } {
  let w = arMemo.get(env.seed);
  if (!w) {
    w = arWorlds(env.rng(STREAM_AR));
    arMemo.set(env.seed, w);
  }
  return w;
}

const phiText = (v: number): string => fmtNum(v, 2);

const breakAssumption = breakAssumptionTask({
  id: '8.G4-z3',
  title: 'Złam niezależność',
  prompt: `${fmtInt(AR_DAYS)} dni czasu ładowania **bez żadnego trendu**. Dzienny szum ma pamięć: dobry dzień ciągnie następny (pamięć 0 — dni niezależne, ${phiText(PHI_VALUES[PHI_VALUES.length - 1])} — bardzo długie fale). Znajdź **najmniejszą** pamięć szumu, przy której test Manna–Kendalla daje fałszywy alarm w ponad ${fmtPct(AR_THRESHOLD)} szeregów.`,
  param: { id: 'phi', label: 'pamięć szumu', values: PHI_VALUES, format: phiText, help: 'Korelacja szumu dwóch sąsiednich dni.' },
  rates: (env) => arFor(env).alarm,
  threshold: AR_THRESHOLD,
  pick: 'smallest',
  expected: 0.5,
  worlds: AR_WORLDS,
  rateName: 'fałszywe alarmy',
  readouts: (value, env) => {
    const k = PHI_VALUES.indexOf(value);
    const b = arFor(env).block[k];
    return [{ label: `na średnich z ${fmtInt(AR_BLOCK)}-dniowych bloków`, text: fmtPct(b, 1), value: b }];
  },
  hints: [
    `Przy pamięci 0 odsetek jest bliski nominalnym ${fmtPct(ALPHA)}.`,
    'Pamięć tworzy długie fale, które w krótkim oknie wyglądają jak wzrost albo spadek.',
    `Przejście przez próg leży między ${phiText(PHI_VALUES[1])} a ${phiText(PHI_VALUES[2])}.`,
  ],
  explanation: `Test liczy każdą parę dni tak, jakby dni były niezależne, a przy pamięci ${fmtInt(AR_DAYS)} dni niesie dużo mniej informacji. Średnie z ${fmtInt(AR_BLOCK)}-dniowych bloków (odczyt pod słupkiem) zbijają fałszywe alarmy, ale ${fmtInt(AR_DAYS / AR_BLOCK)} bloków to mało punktów, więc test robi się ostrożny i słaby (zob. 8.G2).`,
});

// ───────────────────────────── predykcja: awaria w pierwszym tygodniu ─────────────────────────────

const P_WEEKS = 20;
const P_LEVEL = 3.2;
const P_STEP = 0.03;
const P_SPIKE = 6;
const P_TRUTH = P_WEEKS - 1;
const pSeries = Array.from({ length: P_WEEKS }, (_, t) => (t === 0 ? P_SPIKE : P_LEVEL + P_STEP * t));

const predictFirst: PredictTask = {
  kind: 'predykcja',
  id: '8.G4-z4',
  title: 'Awaria w pierwszym tygodniu',
  prompt: `Szereg ${fmtInt(P_WEEKS)} tygodni rośnie równo, ale w tygodniu 1 była awaria — to najwyższa wartość całego szeregu. **Ile par „w dół” dokłada awaria?**`,
  input: { type: 'number', min: 0, max: 200, step: 1, format: (v) => fmtInt(v) },
  hints: ['Z iloma tygodniami tydzień 1 tworzy parę?', 'Wszystkie te tygodnie są późniejsze i mniejsze od awarii.', `${fmtInt(P_WEEKS)} − 1 = ${fmtInt(P_TRUTH)}.`],
  explanation: `Tydzień 1 tworzy parę z każdym z ${fmtInt(P_TRUTH)} późniejszych tygodni i każda z nich jest „w dół”. Reszta par rośnie, więc S = ${fmtInt(mkStats(pSeries).S)} zamiast ${fmtInt((P_WEEKS * (P_WEEKS - 1)) / 2)}.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = countVerdict(a, P_TRUTH);
    return {
      truthText: fmtInt(P_TRUTH),
      verdict,
      comment: a === 1 ? 'Jedna para to tylko sąsiad. Awaria tworzy parę z każdym późniejszym tygodniem.' : `Awaria na samym początku jest większa od wszystkich ${fmtInt(P_TRUTH)} późniejszych tygodni — tyle par w dół.`,
    };
  },
  demo: {
    params: [],
    init: () => ({ xs: pSeries }),
    view: (s: { xs: number[] }) => ({
      camera: flatCamera(18, 11, [0, 0, 0]),
      actors: chart({ id: 'z4', values: s.xs, band: { x0: -5.6, x1: 8.2, y0: -3.2, y1: 3.4 }, domain: [3, 6.2], yTitle: 'czas ładowania (s)', xTitle: 'tydzień', pairs: { shown: Infinity } }).actors,
      caption: 'Pomarańczowe odcinki: pary awarii z późniejszymi tygodniami.',
    }),
  },
  samples: { correct: P_TRUTH, wrong: 1 },
};

// ───────────────────────────── dobór metody ─────────────────────────────

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.G4-z5',
  title: 'Który test do którego pytania?',
  prompt: 'Dobierz test do każdego pytania.',
  options: [
    { id: 'mk', label: 'Mann–Kendall + nachylenie Sena' },
    { id: 'serie', label: 'test serii (zob. 8.G1)' },
    { id: 'ljung', label: 'Ljung–Box (zob. 8.G2)' },
    { id: 'zmiana', label: 'test punktu zmiany (zob. 8.G6)' },
  ],
  scenarios: [
    { id: 'a', text: 'Czy p95 czasu klatki rośnie z miesiąca na miesiąc (12 miesięcy, jeden miesiąc z awarią)?', correct: 'mk', why: 'Pytanie o kierunek w czasie, a jedna awaria nie może przekręcić odpowiedzi — pary i mediana nachyleń.' },
    { id: 'b', text: 'Czy kolejność przycięć i gładkich wejść w ciągu wieczoru jest losowa?', correct: 'serie', why: 'Dwa rodzaje zdarzeń i pytanie o samą kolejność: liczba serii.' },
    { id: 'c', text: 'Czy sąsiednie minuty FPS są ze sobą powiązane?', correct: 'ljung', why: 'Pytanie o pamięć szeregu (autokorelację), nie o kierunek.' },
    { id: 'd', text: 'Czy i kiedy poziom czasu klatki skoczył po cichym wdrożeniu?', correct: 'zmiana', why: 'Pytanie o datę jednej zmiany poziomu; Mann–Kendall powie najwyżej „rośnie”, nie „kiedy”.' },
  ],
  hints: ['Czy pytanie dotyczy kierunku, kolejności zdarzeń, pamięci czy daty?', 'Trend to kierunek: późniejsze bywa większe.', 'Kierunek → Mann–Kendall; losowa kolejność zdarzeń → test serii; pamięć sąsiadów → Ljung–Box; data skoku → punkt zmiany.'],
  explanation: 'Każda karta G odpowiada na inne pytanie o kolejność: „czy losowa”, „czy pamięta”, „czy rośnie”, „czy i kiedy skoczyło”.',
  samples: { correct: { a: 'mk', b: 'serie', c: 'ljung', d: 'zmiana' }, wrong: { a: 'zmiana', b: 'mk', c: 'mk', d: 'mk' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictFirst, method];
export const TASK_ORDER = ['8.G4-z1', '8.G4-z2', '8.G4-z3', '8.G4-z4', '8.G4-z5'];
