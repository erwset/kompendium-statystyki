/**
 * Lekcja 8.A1 — zadania: trzy stałe (policz z ręcznie, znajdź błąd w notatce, złam założenie) + predykcja.
 * Liczby liczone z tych samych stałych co karta (żadnych wyników na sztywno).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { byHandTask, findErrorTask, formula, term, type FixedTasks } from '../../engine/testCard';
import type { Demo, LiveFormula, ManipulationTask, PredictTask, Readout, Task } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import { zTest } from '../../stats/htest';
import { ALPHA, LEVEL, N, N_MORE, REFERENCE_MS, SESSIONS, SIGMA, Z_TWO, alarmRate, meanOf, zFromSummary } from './model';
import { FLAT_CAM, SE0, alarmScene, narrowScene } from './scene';

const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;
const ROOT_N = Math.sqrt(N);

// ───────────────────────────── stałe 1: policz z ręcznie ─────────────────────────────

const Z1 = [14.0, 13.0, 12.5, 14.5];
const z1 = zTest(Z1, REFERENCE_MS, SIGMA);
const z1Mean = meanOf(Z1);
const z1Sum = Z1.reduce((a, b) => a + b, 0);
const z1Diff = z1Mean - REFERENCE_MS;
const z1Se = SIGMA / Math.sqrt(Z1.length);

const byHand = byHandTask({
  id: '8.A1-z1',
  prompt: `${fmtCount(Z1.length, 'sesja', 'sesje', 'sesji')} Holu po poprawce: ${Z1.map((v) => fmtFixed(v, 1)).join('; ')} ms. Znane odchylenie ${ms(SIGMA)}, wartość odniesienia ${ms(REFERENCE_MS)}. Ile wynosi z?`,
  result: z1,
  digits: 2,
  tolerance: 0.01,
  solution: [
    `Średnia = suma / liczba sesji = ${fmtFixed(z1Sum, 1)} / ${fmtInt(Z1.length)} = ${fmtFixed(z1Mean, 1)} ms; różnica od normy = ${fmtFixed(z1Mean, 1)} − ${fmtFixed(REFERENCE_MS, 1)} = ${fmtFixed(z1Diff, 1)} ms.`,
    `Błąd standardowy = znane odchylenie / pierwiastek z liczby sesji = ${fmtFixed(SIGMA, 1)} / ${fmtFixed(Math.sqrt(Z1.length), 0)} = ${fmtFixed(z1Se, 2)} ms.`,
    `z = różnica / błąd standardowy = ${fmtFixed(z1Diff, 1)} / ${fmtFixed(z1Se, 2)} = ${fmtFixed(z1.statistic, 2)}.`,
  ],
  mistakes: [
    { value: z1Diff / SIGMA, tolerance: 0.02, message: 'To różnica podzielona przez odchylenie pojedynczych sesji. Średnia z kilku sesji waha się mniej — trzeba dzielić przez błąd standardowy, czyli przez odchylenie podzielone przez pierwiastek z liczby sesji.' },
    { value: z1Diff / (SIGMA / Z1.length), tolerance: 0.02, message: 'Odchylenie trzeba podzielić przez pierwiastek z liczby sesji, a nie przez samą liczbę sesji.' },
  ],
  hints: [
    'Najpierw policz średnią, potem błąd standardowy; dopiero na końcu z.',
    `Błąd standardowy to znane odchylenie podzielone przez pierwiastek z liczby sesji; pierwiastek z ${fmtInt(Z1.length)} to ${fmtFixed(Math.sqrt(Z1.length), 0)}.`,
    `błąd standardowy = ${fmtFixed(SIGMA, 1)} / ${fmtFixed(Math.sqrt(Z1.length), 0)} = ${fmtFixed(z1Se, 2)}; z = ${fmtFixed(z1Diff, 1)} / ${fmtFixed(z1Se, 2)} = ${fmtFixed(z1.statistic, 2)}`,
  ],
  explanation: `Wartość p dwustronna wynosi ${fmtP(z1.pValue)}: ta sama różnica ${ms(z1Diff)} co w lekcji, ale przy ${fmtCountCase(Z1.length, 'sesji', 'sesjach')} nieprzekonująca. Liczba sesji wchodzi do z przez pierwiastek: mniej sesji, szerszy dzwon średnich, mniejsze z.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const R = zFromSummary(meanOf(SESSIONS), N, SIGMA, REFERENCE_MS, false);
const M = meanOf(SESSIONS);

const findError = findErrorTask({
  id: '8.A1-z2',
  context: 'Notatka analityka po poprawce oświetlenia w Holu (średni sprzęt).',
  segments: [
    { text: `Średnia ${fmtInt(N)} sesji ${ms(M)}, norma ${ms(REFERENCE_MS)}, znane odchylenie ${ms(SIGMA)}.`, isError: false, why: 'Dobrze: to dane wejściowe testu z — średnia, wartość odniesienia i rozrzut znany z zewnątrz.' },
    {
      text: `z = (${fmtFixed(M, 1)} − ${fmtFixed(REFERENCE_MS, 1)}) / ${fmtFixed(SIGMA, 1)} = ${fmtFixed((M - REFERENCE_MS) / SIGMA, 2)}, więc różnica jest nieistotna.`,
      isError: true,
      why: `Dzielimy przez odchylenie pojedynczych sesji zamiast przez błąd standardowy. Średnia z ${fmtInt(N)} sesji waha się mniej: ${fmtFixed(SIGMA, 1)} / ${fmtFixed(ROOT_N, 0)} = ${fmtFixed(R.se, 2)} ms, więc z = ${fmtFixed(R.z, 2)}.`,
    },
    {
      text: `Wyszło p = ${fmtP(R.p)}, więc z szansą ${fmtPct(1 - R.p, 1)} Hol zwolnił.`,
      isError: true,
      why: `Wartość p nie jest szansą hipotezy. Mówi tylko, jak często świat bez efektu (Hol niezmieniony) dałby wynik co najmniej tak skrajny jak ten: w ${fmtPct(R.p, 1)} światów.`,
    },
    { text: `Przedział ${fmtFixed(R.lo, 2)} … ${fmtFixed(R.hi, 2)} ms nie zawiera ${fmtFixed(REFERENCE_MS, 1)}, co zgadza się z p < ${fmtNum(ALPHA, 2)}.`, isError: false, why: `Dobrze: przedział ${fmtPct(LEVEL)} i test dwustronny na poziomie ${fmtPct(ALPHA)} zawsze dają ten sam wniosek, bo oba liczą ten sam błąd standardowy.` },
  ],
  correctReasoning: `z = (${fmtFixed(M, 1)} − ${fmtFixed(REFERENCE_MS, 1)}) / ${fmtFixed(R.se, 2)} = ${fmtFixed(R.z, 2)}, p = ${fmtP(R.p)} to szansa wyniku przy niezmienionym Holu, a nie szansa, że Hol zwolnił; pierwsze i ostatnie zdanie są poprawne.`,
  hints: ['Czym dzielimy różnicę w z: odchyleniem sesji czy czymś mniejszym?', 'Co dokładnie mówi wartość p: o hipotezie czy o danych?', 'Błędne są drugie i trzecie zdanie.'],
  explanation: 'Dwa typowe skróty: dzielenie przez odchylenie sesji zamiast przez błąd standardowy oraz czytanie wartości p jak szansy, że zmiana zadziałała.',
});

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

const SD_VALUES = Array.from({ length: 21 }, (_, i) => (10 + i) / 10);
const THRESHOLD = 0.2;
const rateAt = (sd: number): number => alarmRate(SE0, sd / ROOT_N);
const ANSWER_SD = SD_VALUES.find((sd) => rateAt(sd) > THRESHOLD) ?? NaN;
const tenth = (v: number): number => Math.round(v * 10) / 10;

interface SdState {
  sd: number;
}

const breakDemo: Demo<SdState> = {
  params: [{ id: 'sd', label: 'prawdziwe odchylenie po poprawce (ms)', kind: 'slider', default: SD_VALUES[0], min: SD_VALUES[0], max: SD_VALUES[SD_VALUES.length - 1], step: 0.1, format: (v) => fmtFixed(v, 1) }],
  intro: `Test dzieli przez historyczne ${ms(SIGMA)} (granice alarmu stoją w miejscu), a prawdziwe odchylenie po poprawce ustawiasz suwakiem. Pomarańczowy dzwon to prawdziwe średnie w świecie bez efektu; pola poza granicami to fałszywe alarmy.`,
  init: (env) => ({ sd: tenth(Number(env.params.sd)) }),
  view: (s) => ({
    camera: FLAT_CAM,
    actors: alarmScene({
      seTest: SE0,
      seTrue: s.sd / ROOT_N,
      rate: rateAt(s.sd),
      curveLabel: `dzwon średnich naprawdę: szerokość ${ms(s.sd / ROOT_N, 2)}`,
      limitLabel: `granice alarmu testu: ${fmtFixed(REFERENCE_MS, 1)} ± ${fmtFixed(Z_TWO * SE0, 2)} ms`,
    }),
    caption: 'Granice alarmu liczone z odchylenia historycznego; dzwon pokazuje, jak naprawdę wypadają średnie.',
  }),
  readouts: (s): Readout[] => [
    { label: 'prawdziwe odchylenie', text: ms(s.sd), value: s.sd },
    { label: 'fałszywe alarmy', text: fmtPct(rateAt(s.sd), 1), value: rateAt(s.sd), strong: true },
    { label: 'tyle powinno być', text: fmtPct(ALPHA), value: ALPHA },
  ],
  formulas: (s): LiveFormula[] => [
    formula(term('granice alarmu testu', Z_TWO * SE0, 2), [term('granica odrzucenia', Z_TWO, 2), '×', term('błąd standardowy w teście', SE0, 2)]),
    formula(term('prawdziwy błąd standardowy', s.sd / ROOT_N, 2), [term('prawdziwe odchylenie', s.sd, 1), '/', term('pierwiastek z liczby sesji', ROOT_N, 0)]),
  ],
};

const breakAssumption: ManipulationTask = {
  kind: 'manipulacja',
  id: '8.A1-z3',
  title: 'Złam założenie: rozrzut po poprawce',
  prompt: `Test z dla średniej z ${fmtCount(N, 'sesja', 'sesje', 'sesji')} dzieli przez historyczne ${ms(SIGMA)}. Znajdź **najmniejsze** prawdziwe odchylenie po poprawce, przy którym fałszywe alarmy w świecie bez efektu przekraczają ${fmtPct(THRESHOLD)}.`,
  hints: [
    `Przy odchyleniu zgodnym z testem fałszywych alarmów jest dokładnie ${fmtPct(ALPHA)}.`,
    'Im większe prawdziwe odchylenie, tym szerszy dzwon średnich w stosunku do granic, które test zostawia w miejscu.',
    `granica w jednostkach prawdziwego dzwonu = ${fmtFixed(Z_TWO, 2)} × ${fmtFixed(SIGMA, 1)} / ${fmtFixed(ANSWER_SD, 1)} = ${fmtFixed((Z_TWO * SIGMA) / ANSWER_SD, 2)}; alarmy = 2 × ${fmtFixed(normalSf((Z_TWO * SIGMA) / ANSWER_SD), 4)} = ${fmtPct(rateAt(ANSWER_SD), 1)}`,
  ],
  explanation: `Odsetek liczymy wzorem: alarmy = 2 × szansa dzwonu powyżej (granica × odchylenie w teście / prawdziwe odchylenie). Przy ${ms(ANSWER_SD)} wychodzi ${fmtPct(rateAt(ANSWER_SD), 1)}, a przy ${ms(tenth(ANSWER_SD - 0.1))} tylko ${fmtPct(rateAt(tenth(ANSWER_SD - 0.1)), 1)}. Znane odchylenie trzeba sprawdzać po każdej zmianie, która mogła je ruszyć.`,
  demo: breakDemo,
  check: (state) => {
    const s = state as SdState;
    const rate = rateAt(s.sd);
    const head = `Przy odchyleniu ${ms(s.sd)}: fałszywe alarmy ${fmtPct(rate, 1)}`;
    if (!(rate > THRESHOLD)) return { ok: false, status: `${head} — za mało, próg to ${fmtPct(THRESHOLD)}.` };
    if (tenth(s.sd) === tenth(ANSWER_SD)) return { ok: true, status: `${head} — ponad ${fmtPct(THRESHOLD)} i to najmniejsze takie odchylenie.` };
    return { ok: false, status: `${head} — już ponad ${fmtPct(THRESHOLD)}, ale da się mniej.` };
  },
  samples: { correct: { sd: ANSWER_SD }, wrong: { sd: tenth(ANSWER_SD - 0.3) } },
};

// ───────────────────────────── predykcja: czterokrotnie więcej sesji ─────────────────────────────

const Z_MORE = (M - REFERENCE_MS) / (SIGMA / Math.sqrt(N_MORE));
const Z_MISTAKE = (M - REFERENCE_MS) / (SIGMA / Math.sqrt(N)) * (N_MORE / N);

interface MoreState {
  more: boolean;
}

const moreDemo: Demo<MoreState> = {
  params: [{ id: 'wiecej', label: `pokaż ${fmtInt(N_MORE)} sesji zamiast ${fmtInt(N)}`, kind: 'toggle', default: false }],
  intro: `Dzwon średnich w świecie bez efektu: norma (przerywana) i nasza średnia. Najpierw odpowiedz; potem włącz przełącznik i zobacz, jak zmienia się dzwon przy ${fmtCountCase(N_MORE, 'sesji', 'sesjach')}.`,
  init: (env) => ({ more: env.params.wiecej === true }),
  view: (s) => ({ camera: FLAT_CAM, actors: narrowScene(s.more ? N_MORE : N, M), caption: `Dzwon średnich z ${fmtCount(s.more ? N_MORE : N, 'sesja', 'sesje', 'sesji')}.` }),
};

const predictMore: PredictTask = {
  kind: 'predykcja',
  id: '8.A1-z4',
  title: 'Cztery razy więcej sesji',
  prompt: `Ta sama średnia ${ms(M)}, ale ${fmtCount(N_MORE, 'sesja', 'sesje', 'sesji')} zamiast ${fmtInt(N)}. Norma ${ms(REFERENCE_MS)} i znane odchylenie ${ms(SIGMA)} bez zmian. Ile wyniesie z?`,
  input: { type: 'number', min: 0, max: 12, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Więcej sesji zwęża dzwon średnich, a różnica od normy zostaje ta sama.',
    `Błąd standardowy to znane odchylenie podzielone przez pierwiastek z liczby sesji; pierwiastek z ${fmtInt(N_MORE)} to ${fmtFixed(Math.sqrt(N_MORE), 0)}.`,
    `błąd standardowy = ${fmtFixed(SIGMA, 1)} / ${fmtFixed(Math.sqrt(N_MORE), 0)} = ${fmtFixed(SIGMA / Math.sqrt(N_MORE), 2)} ms; z = ${fmtFixed(M - REFERENCE_MS, 1)} / ${fmtFixed(SIGMA / Math.sqrt(N_MORE), 2)} = ${fmtFixed(Z_MORE, 2)}`,
  ],
  explanation: `Błąd standardowy maleje jak 1 / pierwiastek z liczby sesji: ${krotnie(N_MORE / N, 0)} więcej sesji to tylko ${krotnie(Math.sqrt(N_MORE / N), 0)} węższy dzwon, więc z rośnie ${krotnie(Math.sqrt(N_MORE / N), 0)}.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    if (Math.abs(a - Z_MISTAKE) <= 0.05) {
      return { truthText: fmtFixed(Z_MORE, 2), verdict: 'daleko', comment: `To ${fmtFixed(Z_MISTAKE, 2)}: ${krotnie(N_MORE / N, 0)} więcej sesji nie daje ${krotnie(N_MORE / N, 0)} większego z. Błąd standardowy maleje jak 1 / pierwiastek z liczby sesji, więc z rośnie ${krotnie(Math.sqrt(N_MORE / N), 0)}.` };
    }
    const off = Math.abs(a - Z_MORE);
    const verdict = off <= 0.1 ? 'trafione' : off <= 0.4 ? 'blisko' : 'daleko';
    return { truthText: fmtFixed(Z_MORE, 2), verdict, comment: `Dzwon średnich zwęził się ${krotnie(Math.sqrt(N_MORE / N), 0)}, więc ta sama różnica ${ms(M - REFERENCE_MS)} mieści ${fmtFixed(Z_MORE, 2)} jego szerokości.` };
  },
  demo: moreDemo,
  samples: { correct: Math.round(Z_MORE * 100) / 100, wrong: Math.round(Z_MISTAKE * 100) / 100 },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictMore];
export const TASK_ORDER = ['8.A1-z1', '8.A1-z2', '8.A1-z3', '8.A1-z4'];
export { rateAt, ANSWER_SD, THRESHOLD, SD_VALUES, Z_MORE, Z_MISTAKE, z1 };
